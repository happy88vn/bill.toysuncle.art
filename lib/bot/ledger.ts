// Ghi/sua/xoa tren Google Sheet. Bot chi THEM dong; sua/xoa theo ma dong BOT<id>, khong theo so dong.
import { buildSheetRow, SHEET_HEADER, SHEET_TAB } from '../sheet-row';
import type { Entry } from './store';
import { appendValues, batchUpdate, Deps, getValues, putValues, setCells, sheetTabs } from './external';
import { findS1aLayout, planS1aRow, sumFormula } from './s1a';

const S1A = 'S1a';
const ID_COL = 17;     // cot R (19 cot)
const S1A_ID_COL = 25; // cot Z

const sheetOf = (d: Deps, book: string) => (book === 'TU' ? d.tuSheetId : d.hkdSheetId);
const isMine = (cell: unknown, id: number) => new RegExp(`^BOT${id}(-\\d+)?$`).test(String(cell ?? '').trim());
/** Chan cong thuc chen vao khi ghi USER_ENTERED. */
const safe = (v: string) => (/^[=+@]|^-(?!\d)/.test(v) ? `'${v}` : v);

async function gidOf(d: Deps, sheetId: string, title: string): Promise<number> {
  const tab = (await sheetTabs(d, sheetId)).find(t => t.title === title);
  if (!tab) throw new Error(`Không tìm thấy tab ${title}`);
  return tab.sheetId;
}

/** Cac dong cua muc #id tren so `book` (row = so dong tren Sheet). */
export async function findRows(d: Deps, book: string, id: number): Promise<{ row: number; values: any[] }[]> {
  const thu = book === 'THU';
  const grid = await getValues(d, sheetOf(d, book), thu ? `${S1A}!A1:Z` : `${SHEET_TAB}!A1:S`);
  return grid
    .map((values, i) => ({ row: i + 1, values }))
    .filter(r => isMine(r.values[thu ? S1A_ID_COL : ID_COL], id));
}

/** Tab chi phi HKD: chua co thi tao kem tieu de + cot T. Khong bao gio dung tieu de tab ThinkUp. */
async function ensureHkdTab(d: Deps): Promise<void> {
  const tabs = await sheetTabs(d, d.hkdSheetId);
  if (!tabs.some(t => t.title === SHEET_TAB)) {
    await batchUpdate(d, d.hkdSheetId, [{ addSheet: { properties: { title: SHEET_TAB } } }]);
  }
  const header = (await getValues(d, d.hkdSheetId, `${SHEET_TAB}!A1:T1`))[0] || [];
  if (!header.some(Boolean)) {
    await putValues(d, d.hkdSheetId, `${SHEET_TAB}!A1:T1`, [[...SHEET_HEADER, 'Có hoá đơn']], 'RAW');
  } else if (!header[19]) {
    await putValues(d, d.hkdSheetId, `${SHEET_TAB}!T1`, [['Có hoá đơn']], 'RAW');
  }
}

/** HKD ghi RAW (ngay giu dang chu), so phai la so that. ThinkUp ghi USER_ENTERED nhu web. */
async function appendRows(d: Deps, book: string, rows: any[][]): Promise<void> {
  if (book === 'TU') {
    await appendValues(d, d.tuSheetId, SHEET_TAB, rows.map(r => r.map((v, i) => (
      i === 2 ? (v ? `'${String(v).replace(/^'/, '')}` : '') : typeof v === 'string' && i !== 15 ? safe(v) : v
    ))), 'USER_ENTERED');
    return;
  }
  await ensureHkdTab(d);
  await appendValues(d, d.hkdSheetId, SHEET_TAB, rows.map(r => r.map((v, i) => {
    if (i === 2) return String(v).replace(/^'/, '');
    return [5, 6, 8, 9].includes(i) && /^-?\d+(\.\d+)?$/.test(String(v)) ? Number(v) : v;
  })), 'RAW');
}

export const billItems = (e: Entry): any[] => (e.raw ? JSON.parse(e.raw).items : []);

function expenseRows(e: Entry): string[][] {
  const items = billItems(e);
  const common = {
    nguoiChi: e.senderName.toUpperCase(),
    linkChungTu: e.driveFileId ? `https://drive.google.com/file/d/${e.driveFileId}/view` : '',
    trangThai: e.reason ? `Cần xem lại: ${e.reason}` : 'Chờ duyệt',
  };
  if (!items.length) {
    const date = e.date || '';
    return [buildSheetRow({
      ...common, ngayChi: date, phanBo: date ? `T${date.slice(3)}` : '', chungTuChi: 'Không có',
      dienGiai: e.content, vnd: String(e.amount), maChiPhi: 'NY', recordId: `BOT${e.id}`,
    })];
  }
  return items.map((item, j) => {
    const single = items.length === 1;
    // Nguoi gui da sua tien truoc khi ghi -> lay so moi.
    const vnd = single ? String(e.amount) : item.vnd;
    const qty = Number(item.soLuongHang) || 0;
    const donGia = vnd !== item.vnd ? String(qty > 0 ? Math.round(Number(vnd) / qty) : vnd) : item.donGia;
    const name = item.dienGiai || '';
    return buildSheetRow({
      ...common, ...item, vnd, donGia,
      dienGiai: e.content ? `${name} (${e.content})`.trim() : name,
      nguoiChi: common.nguoiChi,
      recordId: single ? `BOT${e.id}` : `BOT${e.id}-${j + 1}`,
    });
  });
}

/** Ghi chi phi. `retry` = muc dang ket o WRITING -> tim ma dong truoc khi them. */
export async function writeExpense(d: Deps, e: Entry, retry: boolean): Promise<void> {
  const book = e.book!;
  if (book === 'HKD') await ensureHkdTab(d);
  if (retry && (await findRows(d, book, e.id)).length) return;
  await appendRows(d, book, expenseRows(e));
}

const s1aGridOf = (d: Deps) => getValues(d, d.hkdSheetId, `${S1A}!A1:Z`);

/** Dat lai cong thuc Tong cong roi doc lai de kiem. */
async function resetSum(d: Deps): Promise<void> {
  const { totalRow } = findS1aLayout(await s1aGridOf(d));
  const formula = sumFormula(totalRow);
  await putValues(d, d.hkdSheetId, `${S1A}!C${totalRow}`, [[formula]], 'USER_ENTERED');
  const back = (await getValues(d, d.hkdSheetId, `${S1A}!C${totalRow}`, 'FORMULA'))[0]?.[0];
  if (String(back).replace(/\s/g, '') !== formula) {
    throw new Error(`Tab S1a: công thức Tổng cộng ở C${totalRow} không đặt được, hãy kiểm tay`);
  }
}

async function withS1aLock<T>(d: Deps, run: () => Promise<T>): Promise<T> {
  for (let i = 0; !(await d.store.lock('s1a', new Date(d.now().getTime() - 180000))); i++) {
    if (i === 5) throw new Error('Tab S1a đang có lượt ghi khác');
    await new Promise(r => setTimeout(r, 1000));
  }
  try { return await run(); } finally { await d.store.unlock('s1a'); }
}

/** Ghi doanh thu vao S1a. Tra ve bang sau khi ghi de tinh doanh thu nam. */
export async function writeRevenue(d: Deps, e: Entry, retry: boolean): Promise<any[][]> {
  return withS1aLock(d, async () => {
    const tab = (await sheetTabs(d, d.hkdSheetId)).find(t => t.title === S1A);
    if (!tab) throw new Error('Tab S1a lệch mẫu: không thấy tab S1a');
    const grid = await s1aGridOf(d);
    findS1aLayout(grid); // lech mau thi dung truoc khi dong vao bat cu o nao
    const columns = tab.gridProperties?.columnCount ?? 26;
    if (columns < 26) {
      await batchUpdate(d, d.hkdSheetId, [{ appendDimension: { sheetId: tab.sheetId, dimension: 'COLUMNS', length: 26 - columns } }]);
    }
    if (!(retry && grid.some(r => isMine(r[S1A_ID_COL], e.id)))) {
      const plan = planS1aRow(grid);
      if (plan.insert) {
        await batchUpdate(d, d.hkdSheetId, [{
          insertDimension: { range: { sheetId: tab.sheetId, dimension: 'ROWS', startIndex: plan.row - 1, endIndex: plan.row }, inheritFromBefore: true },
        }]);
      }
      await setCells(d, d.hkdSheetId, [
        { range: `${S1A}!A${plan.row}:C${plan.row}`, values: [[e.date, e.content, e.amount]] },
        { range: `${S1A}!Z${plan.row}`, values: [[`BOT${e.id}`]] },
      ]);
    }
    await resetSum(d);
    return s1aGridOf(d);
  });
}

/** Sua so tien: chi ghi o tien va o trang thai cua dung dong. */
export async function editAmount(d: Deps, e: Entry, amount: number): Promise<'ok' | 'missing' | 'multi'> {
  const rows = await findRows(d, e.book!, e.id);
  if (!rows.length) return 'missing';
  if (rows.length > 1) return 'multi';
  const { row, values } = rows[0];
  if (e.book === 'THU') {
    await setCells(d, d.hkdSheetId, [{ range: `${S1A}!C${row}`, values: [[amount]] }]);
    await withS1aLock(d, () => resetSum(d));
    return 'ok';
  }
  const data = [{ range: `${SHEET_TAB}!F${row}`, values: [[amount]] as any[][] }];
  if (String(values[16] ?? '').startsWith('Cần xem lại')) data.push({ range: `${SHEET_TAB}!Q${row}`, values: [['Chờ duyệt']] });
  await setCells(d, sheetOf(d, e.book!), data);
  return 'ok';
}

async function deleteExpenseRows(d: Deps, book: string, rows: { row: number }[]): Promise<void> {
  if (!rows.length) return;
  const gid = await gidOf(d, sheetOf(d, book), SHEET_TAB);
  await batchUpdate(d, sheetOf(d, book), [...rows].sort((a, b) => b.row - a.row).map(r => ({
    deleteDimension: { range: { sheetId: gid, dimension: 'ROWS', startIndex: r.row - 1, endIndex: r.row } },
  })));
}

/** Xoa moi dong cua muc. Tren S1a chi xoa noi dung o (giu khung bang). Tra ve so dong da xoa. */
export async function deleteRows(d: Deps, e: Entry): Promise<number> {
  const rows = await findRows(d, e.book!, e.id);
  if (e.book !== 'THU') await deleteExpenseRows(d, e.book!, rows);
  else if (rows.length) {
    await setCells(d, d.hkdSheetId, rows.flatMap(r => [
      { range: `${S1A}!A${r.row}:C${r.row}`, values: [['', '', '']] },
      { range: `${S1A}!Z${r.row}`, values: [['']] },
    ]));
    await withS1aLock(d, () => resetSum(d));
  }
  return rows.length;
}

/** Chuyen chi phi sang so kia: chep dong dang co tren Sheet (giu cho chu da sua) roi xoa o so cu. */
export async function moveRows(d: Deps, e: Entry, dest: string): Promise<boolean> {
  const source = await findRows(d, e.book!, e.id);
  if (dest === 'HKD') await ensureHkdTab(d);
  if (!(await findRows(d, dest, e.id)).length) {
    if (!source.length) return false;
    await appendRows(d, dest, source.map(r => Array.from({ length: 19 }, (_, i) => r.values[i] ?? '')));
  }
  await deleteExpenseRows(d, e.book!, source);
  return true;
}
