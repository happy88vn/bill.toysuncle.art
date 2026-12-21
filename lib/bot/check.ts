// Chot tien cua bill bang code. Truot chot nao thi co ly do -> "Can xem lai".
import { MappedBill, shopeeDate } from '../bill-lines';
import { dayNumber, parseMoney } from './parse';

/** Ket qua lan doc thu hai (doc lap, chi lay tong va thong tin bill). */
export interface SecondRead {
  TongThanhToan?: string | number;
  LoaiTien?: string;
  NoiBan?: string;
  Ngay?: string;
  SoHoaDon?: string;
}

export function reconcile(input: {
  lines: MappedBill; second: SecondRead; caption: string; today: string; rateSource: string;
}): { reasons: string[]; amount: number; date: string; seller: string } {
  const { lines, second, caption, today, rateSource } = input;
  const reasons: string[] = [];
  const amount = lines.items.reduce((sum, i) => sum + Math.round(Number(i.vnd) || 0), 0);
  const currencies = [...lines.items.map(i => i.loaiTien), second.LoaiTien || 'VND'];
  const foreign = currencies.find(c => c.toUpperCase() !== 'VND');
  const total2 = String(second.LoaiTien || 'VND').toUpperCase() === 'VND'
    ? Number(String(second.TongThanhToan ?? '').replace(/\D/g, '')) || 0
    : 0;

  if (!(amount > 0)) reasons.push('tổng không dương');
  if (foreign) {
    reasons.push(`ngoại tệ ${foreign}`);
    if (rateSource === 'fallback') reasons.push('đang dùng tỷ giá dự phòng');
    if (lines.missingRate) reasons.push('không có tỷ giá');
  } else {
    if (lines.ratioOutOfRange) reasons.push('tỉ lệ thực trả / giá niêm yết bất thường');
    if (lines.paidTotal > 0 && lines.paidTotal !== total2) reasons.push('hai lần đọc tổng không khớp');
    else if (Math.abs(amount - total2) > 1000) {
      reasons.push(lines.paidTotal > 0 ? 'hai lần đọc tổng không khớp' : 'các dòng cộng không khớp tổng');
    }
    const note = parseMoney(caption);
    if (note.kind === 'ok' && Math.abs(note.amount - amount) > 1000) reasons.push('số tiền trong chữ kèm không khớp bill');
  }

  const date = lines.items.find(i => i.ngayChi)?.ngayChi || '';
  // Don Shopee khong in ngay: lan doc 2 de trong thi theo ngay da chot o cac dong.
  const hasCode = [second.SoHoaDon, ...lines.items.map(i => i.chungTuChi)].some(c => shopeeDate(c));
  const secondDay = String(second.Ngay ?? '').trim() || (hasCode ? date : '');
  const days = [...lines.items.map(i => i.ngayChi), secondDay].map(v => dayNumber(String(v ?? '').trim()));
  const valid = days.filter((day): day is number => day !== null);
  if (!date || valid.length !== days.length) reasons.push('không đọc được ngày');
  if (new Set(valid).size > 1) reasons.push('ngày giữa các dòng hoặc hai lần đọc không khớp');
  const now = dayNumber(today)!;
  if (valid.some(day => day > now)) reasons.push('ngày ở tương lai');
  if (valid.some(day => now - day > 60)) reasons.push('ngày quá 60 ngày');
  return { reasons, amount, date, seller: String(second.NoiBan || '').trim() };
}

/** Chia `total` theo ti le cac so cu; dong cuoi lay phan du de tong khop tuyet doi. */
export function scaleAmounts(current: number[], total: number): number[] {
  const sum = current.reduce((a, b) => a + b, 0);
  let used = 0;
  return current.map((v, i) => {
    if (i === current.length - 1) return total - used;
    const share = sum ? Math.round((v * total) / sum) : 0;
    used += share;
    return share;
  });
}
