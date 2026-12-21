// Moi loi goi ra ngoai (Zalo, Sheets, Drive, OpenRouter) di qua `deps.fetch` de test bang ban gia.
import { SYSTEM_PROMPT, parseAiJson } from '../bill-lines';
import type { SecondRead } from './check';
import type { Store } from './store';

export interface Picture { bytes: Buffer; mime: string }

/** Ai doc anh. Vercel khong co: anh cho may nha doc bang goi Claude. */
export interface Reader {
  lines: (image: Picture, note: string) => Promise<any[]>;
  total: (image: Picture) => Promise<SecondRead>;
}

export interface Deps {
  reader?: Reader;
  fetch: typeof fetch;
  store: Store;
  now: () => Date;
  botToken: string;
  ownerId: string;
  aiKey: string;
  aiModel: string;
  aiCheckModel: string;
  driveFolderId: string;
  tuSheetId: string;
  hkdSheetId: string;
  revenueAlert: number;
  sheetsToken: () => Promise<string>;
  driveToken: () => Promise<string>;
  rates: () => Promise<{ rates: Record<string, number>; source: string }>;
}

async function call(d: Deps, what: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await d.fetch(url, { signal: AbortSignal.timeout(45000), ...init });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${what} lỗi ${res.status}: ${text.slice(0, 150)}`);
  }
  return res;
}

// ===== Zalo Bot =====
export async function sendMessage(d: Deps, chatId: string, text: string): Promise<void> {
  const res = await call(d, 'Zalo', `https://bot-api.zapps.me/bot${d.botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 2000) }),
  });
  const body = await res.json().catch(() => null);
  if (body && body.ok === false) throw new Error(`Zalo từ chối tin: ${String(body.description || '').slice(0, 150)}`);
}

const zaloPhotoHost = (url: string) => {
  const u = new URL(url);
  return u.protocol === 'https:' && u.hostname.endsWith('.zdn.vn');
};

export async function downloadPhoto(d: Deps, url: string): Promise<{ bytes: Buffer; mime: string }> {
  if (!zaloPhotoHost(url)) throw new Error('Link ảnh không thuộc Zalo (zdn.vn)');
  const res = await call(d, 'Tải ảnh', url);
  if (res.url && !zaloPhotoHost(res.url)) throw new Error('Link ảnh chuyển hướng ra ngoài Zalo');
  const mime = (res.headers.get('content-type') || '').split(';')[0];
  if (!mime.startsWith('image/')) throw new Error('File tải về không phải ảnh');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 10 * 1024 * 1024) throw new Error('Ảnh quá 10MB');
  return { bytes, mime };
}

// ===== Drive (KHONG mo quyen "ai co link") =====
const DRIVE = 'https://www.googleapis.com/drive/v3/files';

export async function uploadImage(d: Deps, bytes: Buffer, mime: string, name: string, date: string): Promise<string> {
  if (!d.driveFolderId) throw new Error('Thiếu GOOGLE_DRIVE_PARENT_FOLDER_ID');
  const auth = { Authorization: `Bearer ${await d.driveToken()}` };
  const folderName = `${date.slice(3, 5)}_${date.slice(6)}`;
  const q = `name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false and '${d.driveFolderId}' in parents`;
  const found = await (await call(d, 'Drive', `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&supportsAllDrives=true`, { headers: auth })).json();
  let folderId: string | undefined = found.files?.[0]?.id;
  if (!folderId) {
    const made = await call(d, 'Drive', `${DRIVE}?supportsAllDrives=true`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder', parents: [d.driveFolderId] }),
    });
    folderId = (await made.json()).id;
  }
  const boundary = 'bot-bill-boundary-314159';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folderId] })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await call(d, 'Drive', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const id = (await res.json()).id;
  if (!id) throw new Error('Drive không trả mã file');
  return id;
}

export async function driveImage(d: Deps, fileId: string): Promise<{ bytes: Buffer; mime: string }> {
  const res = await call(d, 'Drive', `${DRIVE}/${fileId}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${await d.driveToken()}` },
  });
  return { bytes: Buffer.from(await res.arrayBuffer()), mime: res.headers.get('content-type') || 'image/jpeg' };
}

// ===== AI doc bill: hai lan doc doc lap =====
async function askAi(d: Deps, model: string, system: string, text: string, image: { bytes: Buffer; mime: string }) {
  const res = await call(d, 'AI', 'https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${d.aiKey}`, 'X-Title': 'Toys Uncle Bill Bot' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: [
          { type: 'text', text },
          { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.bytes.toString('base64')}` } },
        ] },
      ],
      max_tokens: 8000,
      reasoning: { effort: 'low' },
    }),
  });
  const choice = (await res.json())?.choices?.[0];
  const content: string = choice?.message?.content || '';
  if (!content.trim()) throw new Error('AI không trả về kết quả');
  return parseAiJson(content, choice?.finish_reason || '');
}

export const linesText = (note: string) => (note
  ? `Ghi chú từ người dùng: "${note}"\n\nHãy phân tích hình ảnh kết hợp với ghi chú trên để trích xuất dữ liệu tài chính. Trả về JSON Array.`
  : 'Hãy phân tích hình ảnh này để trích xuất dữ liệu tài chính. Trả về JSON Array.');
export const asLines = (out: any): any[] => (Array.isArray(out) ? out : [out]);
export const asTotal = (out: any): SecondRead => (Array.isArray(out) ? out[0] : out) || {};

export async function readLines(d: Deps, image: Picture, note: string): Promise<any[]> {
  return asLines(await askAi(d, d.aiModel, SYSTEM_PROMPT, linesText(note), image));
}

export const CHECK_PROMPT = `Đọc ảnh hoá đơn/biên lai/chuyển khoản. Chỉ trả về MỘT object JSON thô:
{"TongThanhToan": "số tiền thực trả cuối cùng của cả hoá đơn (VND ghi số nguyên, không dấu chấm)", "LoaiTien": "mã ISO 3 chữ", "NoiBan": "tên cửa hàng/người nhận", "Ngay": "DD/MM/YYYY", "SoHoaDon": ""}
Không thấy thì để "". TUYỆT ĐỐI KHÔNG bịa, KHÔNG suy ngày từ mã đơn hàng.`;

export async function readTotal(d: Deps, image: Picture): Promise<SecondRead> {
  return asTotal(await askAi(d, d.aiCheckModel, CHECK_PROMPT, 'Trả về object JSON.', image));
}

export const openRouterReader = (d: Deps): Reader => ({
  lines: (image, note) => readLines(d, image, note),
  total: image => readTotal(d, image),
});

// ===== Google Sheets =====
async function sheets(d: Deps, path: string, method = 'GET', body?: unknown): Promise<any> {
  const res = await call(d, 'Google Sheets', `https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    method,
    headers: { Authorization: `Bearer ${await d.sheetsToken()}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.json();
}

export type ValueMode = 'RAW' | 'USER_ENTERED';

export async function sheetTabs(d: Deps, id: string): Promise<{ sheetId: number; title: string; gridProperties?: { columnCount?: number } }[]> {
  const meta = await sheets(d, `${id}?fields=sheets(properties(sheetId,title,gridProperties(columnCount)))`);
  return (meta.sheets || []).map((s: any) => s.properties);
}

export async function getValues(d: Deps, id: string, range: string, render = 'UNFORMATTED_VALUE'): Promise<any[][]> {
  const data = await sheets(d, `${id}/values/${encodeURIComponent(range)}?valueRenderOption=${render}&dateTimeRenderOption=FORMATTED_STRING`);
  return data.values || [];
}

export async function putValues(d: Deps, id: string, range: string, values: any[][], mode: ValueMode): Promise<void> {
  await sheets(d, `${id}/values/${encodeURIComponent(range)}?valueInputOption=${mode}`, 'PUT', { values });
}

export async function appendValues(d: Deps, id: string, tab: string, values: any[][], mode: ValueMode): Promise<void> {
  await sheets(d, `${id}/values/${encodeURIComponent(tab)}:append?valueInputOption=${mode}`, 'POST', { values });
}

export async function setCells(d: Deps, id: string, data: { range: string; values: any[][] }[]): Promise<void> {
  await sheets(d, `${id}/values:batchUpdate`, 'POST', { valueInputOption: 'RAW', data });
}

export async function batchUpdate(d: Deps, id: string, requests: unknown[]): Promise<void> {
  await sheets(d, `${id}:batchUpdate`, 'POST', { requests });
}
