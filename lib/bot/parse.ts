// Doc chu cua nguoi gui bang quy tac co dinh (KHONG dung AI cho tien).

export type Book = 'HKD' | 'TU' | 'THU'; // THU = doanh thu HKD (tab S1a)

export type Money =
  | { kind: 'ok'; amount: number }
  | { kind: 'none'; bare: boolean } // bare: co so tran duoi 1.000 (khong coi la tien)
  | { kind: 'ambiguous'; why: string };

const L = '\\p{L}';
// Mot so + don vi. Khong dinh chu o hai dau (bo qua "3d", "1kg", "A4", "1.75mm").
const TOKEN = new RegExp(
  `(?<![${L}\\d.,/])(\\d+(?:[.,]\\d+)*)(?:\\s?(triệu|trieu|tr)(?:(\\d{1,3})(k)?)?|\\s?(nghìn|ngàn|nghin|ngan|k)|\\s?(đồng|vnđ|vnd|đ))?(?![${L}\\d])(?![.,]\\d)`,
  'giu',
);

/** "1.350" -> 1350 (phan cach nghin); "1,5" -> 1.5 (thap phan). */
function num(s: string): number {
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  return Number(s.replace(',', '.'));
}

export function parseMoney(input: string): Money {
  const text = input.normalize('NFC').toLowerCase();
  if (/\d\s*(k|tr|triệu|đ)?\s*(-|–|~|đến|tới)\s*\d/u.test(text)) return { kind: 'ambiguous', why: 'đang ghi một khoảng' };
  if (/(^|\s)(dưới|trên|tầm|khoảng|chừng|hơn|gần)\s*\d/u.test(text)) return { kind: 'ambiguous', why: 'số tiền ước chừng' };

  const amounts: number[] = [];
  let bare = false;
  for (const m of text.matchAll(TOKEN)) {
    const [, raw, million, tail, tailK, thousand, dong] = m;
    let value: number;
    if (million) {
      value = num(raw) * 1e6;
      if (tail) value += tailK ? Number(tail) * 1000 : Number(tail) * 10 ** (6 - tail.length);
    } else if (thousand) {
      value = num(raw) * 1000;
    } else {
      value = num(raw);
      if (!dong && value < 1000) { bare = true; continue; }
    }
    value = Math.round(value);
    if (/[-−–—]\s*$/.test(text.slice(0, m.index))) return { kind: 'ambiguous', why: 'số tiền âm' };
    if (value > 0 && value < 1e11) amounts.push(value);
  }
  if (amounts.length > 1) return { kind: 'ambiguous', why: 'có hai số tiền' };
  if (amounts.length === 1) return { kind: 'ok', amount: amounts[0] };
  return { kind: 'none', bare };
}

/** Hom nay theo gio Viet Nam, dd/mm/yyyy (may chu Vercel chay UTC). */
export function vnToday(now: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(now);
}

/** dd/mm/yyyy -> so ngay; null neu ngay khong ton tai. */
export function dayNumber(date: string): number | null {
  const m = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCDate() !== d || t.getUTCMonth() !== mo - 1) return null;
  return t.getTime() / 86400000;
}

export interface TextEntry {
  book: Book | null;
  date: string;
  dateExplicit: boolean;
  desc: string;
  money: Money;
}

// Khong nhan 'tu' (de nham voi "tu", "tủ").
const PREFIX: Record<string, Book> = { hkd: 'HKD', tup: 'TU', thu: 'THU' };

/** Tien to chon so o dau chu hoac caption. */
export function stripPrefix(input: string): { book: Book | null; rest: string } {
  const text = input.normalize('NFC').trim();
  const p = text.match(/^(hkd|tup|thu)(?:\s*:\s*|\s+|$)/i);
  return p ? { book: PREFIX[p[1].toLowerCase()], rest: text.slice(p[0].length) } : { book: null, rest: text };
}

export function parseText(input: string, today: string): TextEntry {
  const stripped = stripPrefix(input);
  const book = stripped.book;
  let text = stripped.rest;

  let date = today;
  let dateExplicit = false;
  let badDate = false;
  const d = text.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?=\s|$)/);
  if (d) {
    text = text.slice(d[0].length).trim();
    dateExplicit = true;
    let year = Number(d[3] || today.slice(-4));
    const make = () => `${d[1].padStart(2, '0')}/${d[2].padStart(2, '0')}/${year}`;
    if (!d[3] && (dayNumber(make()) ?? 0) > dayNumber(today)!) year -= 1;
    date = make();
    badDate = dayNumber(date) === null;
  }

  const money: Money = badDate ? { kind: 'ambiguous', why: 'ngày không tồn tại' } : parseMoney(text);
  const desc = money.kind === 'ok'
    ? text.replace(TOKEN, (tok) => (parseMoney(tok).kind === 'ok' ? '' : tok)).replace(/\s+/g, ' ').replace(/^[\s,:-]+|[\s,:-]+$/g, '')
    : text;
  return { book, date, dateExplicit, desc, money };
}

export type Command =
  | { cmd: 'edit'; id: number; amount: number | null }
  | { cmd: 'delete' | 'move' | 'approve'; id: number }
  | { cmd: 'book'; book: Book };

export function parseCommand(input: string): Command | null {
  const text = input.normalize('NFC').trim().toLowerCase();
  const answer: Record<string, Book> = { '1': 'HKD', '2': 'TU', '3': 'THU', ...PREFIX };
  if (Object.prototype.hasOwnProperty.call(answer, text)) return { cmd: 'book', book: answer[text] };
  const edit = text.match(/^(?:sửa|sủa|sua)\s+#?(\d{1,9})\s+(.+)$/u);
  if (edit) {
    const money = parseMoney(edit[2]);
    return { cmd: 'edit', id: Number(edit[1]), amount: money.kind === 'ok' ? money.amount : null };
  }
  const one = text.match(/^(xoá|xóa|xoa|chuyển|chuyen|duyệt|duyet)\s+#?(\d{1,9})$/u);
  if (one) {
    const cmd = one[1].startsWith('x') ? 'delete' : one[1].startsWith('c') ? 'move' : 'approve';
    return { cmd, id: Number(one[2]) };
  }
  return null;
}

export function formatVnd(n: number): string {
  return `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
}

export function reportLine(book: Book, id: number, who: string, date: string, what: string, amount: number): string {
  const label = book === 'TU' ? 'ThinkUp' : book === 'THU' ? 'HKD doanh thu' : 'HKD';
  return `[${label}] #${id} ${who}, ${date.slice(0, 5) || '??/??'}, ${what || 'không rõ'}, ${formatVnd(amount)}`;
}
