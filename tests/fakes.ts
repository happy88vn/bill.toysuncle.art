// Ban gia dung cau truc that: Zalo Bot API, Google Sheets v4, Drive v3, OpenRouter, CDN anh zdn.vn.
import { openRouterReader } from '../lib/bot/external';
import type { Deps } from '../lib/bot/external';
import type { Entry, Store } from '../lib/bot/store';
import { SHEET_HEADER } from '../lib/sheet-row';
import { s1aGrid } from './s1a-grid';

export const OWNER = 'owner-id';
export const TU_ID = 'tu-sheet';
export const HKD_ID = 'hkd-sheet';
const CHI = 'DuLieuChiPhiTongQuat';

export function memoryStore(now: () => Date): Store & { entries: Entry[]; config: Map<string, string> } {
  const entries: Entry[] = [];
  const config = new Map<string, string>();
  const locks = new Map<string, { token: string; at: Date }>();
  return {
    entries, config,
    async create(data) {
      if (entries.some(e => e.zaloMsgId === data.zaloMsgId)) return null;
      const e: Entry = {
        date: null, amount: null, photoUrl: null, imageSha: null, driveFileId: null, seller: null, reason: null,
        raw: null, book: null, attempts: 0, lockedAt: null,
        ...data, id: entries.length + 1, createdAt: now(), updatedAt: now(),
      };
      entries.push(e);
      return { ...e };
    },
    async get(id) { const e = entries.find(x => x.id === id); return e ? { ...e } : null; },
    async update(id, patch) {
      const e = entries.find(x => x.id === id)!;
      Object.assign(e, patch, { updatedAt: now() });
      return { ...e };
    },
    async list(q) {
      return entries
        .filter(e => (!q.senderId || e.senderId === q.senderId) && (!q.status || q.status.includes(e.status))
          && (!q.imageSha || e.imageSha === q.imageSha) && (q.amount === undefined || e.amount === q.amount))
        .map(e => ({ ...e }));
    },
    async claim(id, at, staleBefore) {
      const e = entries.find(x => x.id === id);
      if (!e || (e.lockedAt && e.lockedAt > staleBefore)) return null;
      Object.assign(e, { lockedAt: at, attempts: e.attempts + 1, updatedAt: at });
      return { ...e };
    },
    async getConfig(k) { return config.get(k) ?? null; },
    async setConfig(k, v) { config.set(k, v); },
    async lock(k, token, staleBefore) {
      const held = locks.get(k);
      if (held && held.at > staleBefore) return false;
      locks.set(k, { token, at: now() });
      return true;
    },
    async unlock(k, token) { if (locks.get(k)?.token === token) locks.delete(k); },
  };
}

type Tab = { gid: number; columns: number; grid: any[][] };

/** USER_ENTERED: bo dau ' (giu chu), chuoi so thanh so. RAW: giu nguyen. */
const enter = (v: any, mode: string, locale: string) => {
  if (mode !== 'USER_ENTERED' || typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  const date = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (date) {
    const [m, d] = locale === 'en_US' ? [+date[1], +date[2]] : [+date[2], +date[1]];
    const t = new Date(Date.UTC(+date[3], m - 1, d));
    if (t.getUTCMonth() === m - 1 && t.getUTCDate() === d) return t.getTime() / 86400000 + 25569;
  }
  return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
};
const lastRow = (g: any[][]) => {
  let n = g.length;
  while (n > 0 && !(g[n - 1] || []).some(c => c !== '' && c !== undefined && c !== null)) n--;
  return n;
};
const col = (s: string) => s.charCodeAt(0) - 65;

export function world() {
  let clock = new Date('2026-12-21T03:00:00Z');
  const now = () => new Date(clock);
  const locales: Record<string, string> = { [TU_ID]: 'en_US', [HKD_ID]: 'en_US' };
  const sheets: Record<string, Record<string, Tab>> = {
    [TU_ID]: { [CHI]: { gid: 1, columns: 26, grid: [[...SHEET_HEADER], ['cũ', 'cũ']] } },
    [HKD_ID]: { S1a: { gid: 1997659756, columns: 26, grid: s1aGrid() } },
  };
  const sent: { chat_id: string; text: string }[] = [];
  const uploads: string[] = [];
  const calls: string[] = [];
  const ai = {
    lines: [{ NgayChi: '20/12/2026', DienGiai: 'Ổ cắm WIFI', SoTienGoc: '295000', TongThanhToan: '257200', SoLuongHang: '1', LoaiTien: 'VND' }] as any[],
    second: { TongThanhToan: '257200', LoaiTien: 'VND', NoiBan: 'Shopee', Ngay: '20/12/2026' } as any,
    models: [] as string[],
  };
  const fail = { sheets: false, formula: false, drive: false };

  function range(tab: Tab, a1: string) {
    const m = a1.match(/^([A-Z])(\d*)(?::([A-Z])(\d*))?$/);
    if (!m) return { c0: 0, c1: 25, r0: 0, r1: tab.grid.length };
    const r0 = m[2] ? Number(m[2]) - 1 : 0;
    const r1 = m[4] ? Number(m[4]) : !m[3] && m[2] ? r0 + 1 : tab.grid.length;
    return { c0: col(m[1]), c1: m[3] ? col(m[3]) : col(m[1]), r0, r1 };
  }
  function write(tab: Tab, a1: string, values: any[][], mode: string, locale: string) {
    const { c0, r0 } = range(tab, a1);
    values.forEach((row, i) => row.forEach((v, j) => {
      if (c0 + j >= tab.columns) throw new Error('exceeds grid limits');
      if (fail.formula && String(v).startsWith('=')) return;
      while (tab.grid.length <= r0 + i) tab.grid.push([]);
      tab.grid[r0 + i][c0 + j] = enter(v, mode, locale);
    }));
  }
  const json = (body: any, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const image = (bytes: string) => new Response(Buffer.from(bytes), { headers: { 'Content-Type': 'image/jpeg' } });

  const fakeFetch = (async (input: any, init: any = {}) => {
    const url = new URL(String(input));
    const method = init.method || 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const mode = url.searchParams.get('valueInputOption') || body?.valueInputOption || '';
    calls.push(`${method} ${url.host}${decodeURIComponent(url.pathname)} ${mode}`);

    if (url.host === 'bot-api.zapps.me') {
      sent.push(body);
      return json({ ok: true, result: { message_id: `m${sent.length}` } });
    }
    if (url.host.endsWith('.zdn.vn')) return image(`anh:${url.pathname}`);
    if (url.host === 'openrouter.ai') {
      ai.models.push(body.model);
      const lineRead = body.messages[0].content.includes('Kế toán viên');
      return json({ choices: [{ message: { content: JSON.stringify(lineRead ? ai.lines : ai.second) }, finish_reason: 'stop' }] });
    }
    if (url.host === 'www.googleapis.com') {
      if (url.pathname === '/upload/drive/v3/files') {
        if (fail.drive) return json({ error: 'quota' }, 500);
        uploads.push(Buffer.from(init.body).toString());
        return json({ id: `file${uploads.length}` });
      }
      if (url.pathname === '/drive/v3/files' && method === 'GET') return json({ files: [] });
      if (url.pathname === '/drive/v3/files') return json({ id: 'folder-month' });
      return image('anh');
    }
    if (url.host === 'sheets.googleapis.com') {
      if (fail.sheets) return json({ error: { message: 'Sheets tạm lỗi' } }, 503);
      const path = decodeURIComponent(url.pathname).replace('/v4/spreadsheets/', '');
      const id = path.split(/[/:]/)[0];
      const book = sheets[id];
      if (!book) return json({ error: { message: 'not found' } }, 404);
      if (path === id && method === 'GET') {
        return json({ sheets: Object.entries(book).map(([title, t]) => ({ properties: { sheetId: t.gid, title, gridProperties: { columnCount: t.columns } } })) });
      }
      if (path === `${id}:batchUpdate`) {
        for (const r of body.requests) {
          if (r.updateCells) {
            const { start, rows } = r.updateCells;
            const tab = Object.values(book).find(x => x.gid === start.sheetId)!;
            const values = rows.map((row: any) => row.values.map(({ userEnteredValue: v }: any) =>
              v.numberValue ?? v.stringValue ?? v.formulaValue));
            write(tab, String.fromCharCode(65 + start.columnIndex) + (start.rowIndex + 1), values, 'RAW', locales[id]);
          }
          if (r.addSheet) book[r.addSheet.properties.title] = { gid: 77, columns: 26, grid: [] };
          const dim = r.insertDimension || r.deleteDimension;
          if (dim) {
            const t = Object.values(book).find(x => x.gid === dim.range.sheetId)!;
            const n = dim.range.endIndex - dim.range.startIndex;
            if (r.insertDimension) t.grid.splice(dim.range.startIndex, 0, ...Array.from({ length: n }, () => []));
            else t.grid.splice(dim.range.startIndex, n);
          }
          if (r.appendDimension) Object.values(book).find(x => x.gid === r.appendDimension.sheetId)!.columns += r.appendDimension.length;
        }
        return json({});
      }
      if (path === `${id}/values:batchUpdate`) {
        for (const d of body.data) {
          const [name, a1] = d.range.split('!');
          write(book[name], a1, d.values, mode, locales[id]);
        }
        return json({});
      }
      const rest = path.slice(`${id}/values/`.length);
      const append = rest.endsWith(':append');
      const [name, a1 = ''] = rest.replace(/:append$/, '').split('!');
      const tab = book[name];
      if (!tab) return json({ error: { message: `Unable to parse range: ${rest}` } }, 400);
      const { c0, c1, r0, r1 } = range(tab, a1);
      if (append) {
        // Tim bang trong vung yeu cau, ke ca khi vung chi chua tieu de.
        const occupied = (i: number) => tab.grid[i]?.slice(c0, c1 + 1).some(v => v != null && v !== '');
        let row = r0;
        for (let i = r0; i < r1; i++) if (occupied(i)) row = i + 1;
        if (row > r0) while (occupied(row)) row++;
        write(tab, String.fromCharCode(65 + c0) + (row + 1), body.values, mode, locales[id]);
        return json({});
      }
      if (method === 'PUT') { write(tab, a1, body.values, mode, locales[id]); return json({}); }
      const values = tab.grid.slice(r0, r1).map(row => Array.from({ length: c1 - c0 + 1 }, (_, j) => (row || [])[c0 + j] ?? ''));
      return json({ values: values.slice(0, lastRow(values)) });
    }
    throw new Error(`fetch khong duoc gia lap: ${url.href}`);
  }) as typeof fetch;

  const store = memoryStore(now);
  const deps: Deps = {
    fetch: fakeFetch, store, now,
    botToken: 'T', ownerId: OWNER, aiKey: 'K', aiModel: 'model', aiCheckModel: 'cheap', driveFolderId: 'root',
    tuSheetId: TU_ID, hkdSheetId: HKD_ID, revenueAlert: 800_000_000,
    sheetsToken: async () => 's', driveToken: async () => 'd',
    rates: async () => ({ rates: { VND: 1, CNY: 3500 }, source: 'vietcombank' }),
  };
  deps.reader = openRouterReader(deps);
  return {
    deps, store, sheets, sent, uploads, calls, ai, fail, locales,
    later: (minutes: number) => { clock = new Date(clock.getTime() + minutes * 60000); },
    chi: (id: string) => sheets[id][CHI]?.grid ?? [],
    s1a: () => sheets[HKD_ID].S1a.grid,
    said: (chat: string) => sent.filter(s => s.chat_id === chat).map(s => s.text),
  };
}

let seq = 0;
/** Ban tin webhook dung dang da do 21/12 (boc ok/result). */
export function update(from: string, m: { text?: string; photo?: string; caption?: string; group?: string; id?: string }) {
  const message: any = {
    chat: { id: m.group || `chat-${from}`, chat_type: m.group ? 'GROUP' : 'PRIVATE' },
    from: { id: from, display_name: from === OWNER ? 'Sếp' : from },
    message_id: m.id || `msg${++seq}`,
    date: 1766286000000,
  };
  if (m.photo) Object.assign(message, { message_type: 'CHAT_PHOTO', photo_url: m.photo, caption: m.caption || '' });
  else Object.assign(message, { message_type: 'CHAT_TEXT', text: m.text });
  return { ok: true, result: { event_name: m.photo ? 'message.image.received' : 'message.text.received', message } };
}
