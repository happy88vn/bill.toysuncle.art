// Ghi/sua/xoa tren Google Sheet. Bot chi THEM dong; sua/xoa theo ma dong BOT<id>, khong theo so dong.
import { buildSheetRow, SHEET_HEADER, SHEET_TAB } from '../sheet-row';
import type { Entry } from './store';
import { appendValues, batchUpdate, Deps, getValues, putValues, setCells, sheetTabs } from './external';
import { findS1aLayout, planS1aRow, sumFormula } from './s1a';

const S1A = 'S1a';
const ID_COL = 17;     // cot R (19 cot)
const EXPENSE_RANGE = `${SHEET_TAB}!A:S`;
const S1A_ID_COL = 25; // cot Z

const sheetOf = (d: Deps, book: string) => (book === 'TU' ? d.tuSheetId : d.hkdSheetId);
const isMine = (cell: unknown, id: number) => new RegExp(`^BOT${id}(-\\d+)?$`).test(String(cell ?? '').trim());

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

/** Link mo dung cac dong cua muc #id. Khong tim duoc thi tra link ca file (khong lam hong tin bao). */
export async function rowLink(d: Deps, book: string, id: number): Promise<string> {
  const base = `https://docs.google.com/spreadsheets/d/${sheetOf(d, book)}/edit`;
  try {
    const thu = book === 'THU';
    const gid = await gidOf(d, sheetOf(d, book), thu ? S1A : SHEET_TAB);
    const rows = (await findRows(d, book, id)).map(r => r.row);
    if (!rows.length) return `${base}#gid=${gid}`;
    return `${base}#gid=${gid}&range=A${Math.min(...rows)}:${thu ? 'C' : 'S'}${Math.max(...rows)}`;
  } catch (e: any) {
    console.error('rowLink:', e?.message);
    return base;
  }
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

export const billItems = (e: Entry): any[] => (e.raw ? JSON.parse(e.raw).items ?? [] : []);

// Cot 'Nguoi chi' trong Sheet ghi in hoa khong dau (HAI, HA, NGHI).
const sheetName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D').toUpperCase();

function expenseRows(e: Entry): string[][] {
  const items = billItems(e);
  const common = {
    nguoiChi: sheetName(e.senderName),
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
  // RAW cho ca hai so: giu ngay dd/mm/yyyy va ma chung tu, truyen so that.
  const rows = expenseRows(e).map(r => r.map((v, i) => {
    if (i === 2) return v.replace(/^'/, '');
    return [5, 6, 8, 9].includes(i) && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  }));
  await appendValues(d, sheetOf(d, book), EXPENSE_RANGE, rows, 'RAW');
}

const s1aGridOf = (d: Deps) => getValues(d, d.hkdSheetId, `${S1A}!A1:Z`);

function cells(sheetId: number, row: number, columnIndex: number, ...values: (string | number | { formulaValue: string })[]) {
  return { updateCells: {
    start: { sheetId, rowIndex: row - 1, columnIndex },
    fields: 'userEnteredValue',
    rows: [{ values: values.map(v => ({
      userEnteredValue: typeof v === 'number' ? { numberValue: v } : typeof v === 'string' ? { stringValue: v } : v,
    })) }],
  } };
}

/** Ghi thay doi va SUM trong cung mot batch nguyen tu, sau do doc lai. */
async function commitRevenue(d: Deps, gid: number, totalRow: number, requests: unknown[]) {
  const formula = sumFormula(totalRow);
  await batchUpdate(d, d.hkdSheetId, [...requests, cells(gid, totalRow, 2, { formulaValue: formula })]);
  const back = (await getValues(d, d.hkdSheetId, `${S1A}!C${totalRow}`, 'FORMULA'))[0]?.[0];
  if (String(back).replace(/\s/g, '') !== formula) {
    throw new Error(`Tab S1a: công thức Tổng cộng ở C${totalRow} không đặt được, hãy kiểm tay`);
  }
}

/** Ghi doanh thu vao S1a. Tra ve bang sau khi ghi de tinh doanh thu nam. */
export async function writeRevenue(d: Deps, e: Entry, retry: boolean): Promise<any[][]> {
  const tab = (await sheetTabs(d, d.hkdSheetId)).find(t => t.title === S1A);
  if (!tab) throw new Error('Tab S1a lệch mẫu: không thấy tab S1a');
  const { sheetId } = tab;
  const columns = tab.gridProperties?.columnCount ?? 26;
  const grid = await getValues(d, d.hkdSheetId, columns < 26 ? 'S1a!A1:C' : 'S1a!A1:Z');
  const requests: unknown[] = [];
  if (columns < 26) requests.push({ appendDimension: { sheetId, dimension: 'COLUMNS', length: 26 - columns } });
  if (retry && grid.some(r => isMine(r[S1A_ID_COL], e.id))) {
    await commitRevenue(d, sheetId, findS1aLayout(grid).totalRow, requests);
  } else {
    const { row, insert, totalRow } = planS1aRow(grid);
    if (insert) requests.push({
      insertDimension: { range: { sheetId, dimension: 'ROWS', startIndex: row - 1, endIndex: row }, inheritFromBefore: true },
    });
    requests.push(cells(sheetId, row, 0, e.date!, e.content, e.amount!), cells(sheetId, row, S1A_ID_COL, `BOT${e.id}`));
    await commitRevenue(d, sheetId, totalRow, requests);
  }
  return s1aGridOf(d);
}

/** Sua so tien: chi ghi o tien va o trang thai cua dung dong. */
export async function editAmount(d: Deps, e: Entry, amount: number): Promise<'ok' | 'missing' | 'multi'> {
  const rows = await findRows(d, e.book!, e.id);
  if (!rows.length) return 'missing';
  if (rows.length > 1) return 'multi';
  const { row, values } = rows[0];
  if (e.book === 'THU') {
    const gid = await gidOf(d, d.hkdSheetId, S1A);
    await commitRevenue(d, gid, findS1aLayout(await s1aGridOf(d)).totalRow, [cells(gid, row, 2, amount)]);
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
    const gid = await gidOf(d, d.hkdSheetId, S1A);
    await commitRevenue(d, gid, findS1aLayout(await s1aGridOf(d)).totalRow, rows.flatMap(r => [
      cells(gid, r.row, 0, '', '', ''), cells(gid, r.row, S1A_ID_COL, ''),
    ]));
  }
  return rows.length;
}

/** Hai file khong the batch chung. Giu ban khoi phuc tren muc goc den khi xac nhan so dich. */
export async function moveRows(d: Deps, e: Entry, dest: string): Promise<boolean> {
  const source = await findRows(d, e.book!, e.id);
  if (dest === 'HKD') await ensureHkdTab(d);
  const existing = await findRows(d, dest, e.id);
  const { movingRows = [], ...original } = JSON.parse(e.raw || '{}');
  const rows: any[][] = source.length ? source.map(r => r.values) : movingRows;
  if (!rows.length && !existing.length) return false;
  if (source.length) await d.store.update(e.id, {
    status: 'MOVING', raw: JSON.stringify({ ...original, movingRows: rows }),
  });
  await deleteExpenseRows(d, e.book!, source);
  const missing = rows.filter(r => !existing.some(o => o.values[ID_COL] === r[ID_COL]));
  if (missing.length) await appendValues(d, sheetOf(d, dest), EXPENSE_RANGE, missing, 'RAW');
  await d.store.update(e.id, { book: dest, status: 'WRITTEN', raw: Object.keys(original).length ? JSON.stringify(original) : null });
  return true;
}

export async function appendNote(d: Deps, e: Entry, text: string): Promise<boolean> {
  const rows = await findRows(d, e.book!, e.id);
  const thu = e.book === 'THU';
  const suffix = `(${text})`;
  const data = rows.flatMap(({ row, values }) => {
    const old = String(values[thu ? 1 : 4] ?? '');
    if (old.endsWith(suffix)) return []; // da ghi nhung mat phan hoi
    return [{ range: `${thu ? 'S1a!B' : SHEET_TAB + '!E'}${row}`, values: [[old ? `${old} ${suffix}` : suffix]] }];
  });
  if (data.length) await setCells(d, sheetOf(d, e.book!), data);
  return rows.length > 0;
}
