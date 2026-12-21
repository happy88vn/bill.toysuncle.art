// Tab S1a: A ngay, B giao dich, C so tien. Du lieu tu dong 11, "Tong cong" o cot B, duoi la khoi ky ten.
// Ma dong cua bot nam o cot Z. So dong trong file nay la so dong tren Sheet (bat dau tu 1).

export const S1A_FIRST_ROW = 11;

const norm = (v: unknown) => String(v ?? '').normalize('NFC').trim().toLowerCase();

export function findS1aLayout(grid: any[][]): { totalRow: number } {
  const header = [0, 1, 2].map(c => `${norm(grid[8]?.[c])} ${norm(grid[9]?.[c])}`);
  if (!header[0].includes('ngày tháng') || !header[1].includes('giao dịch') || !header[2].includes('số tiền')) {
    throw new Error('Tab S1a lệch mẫu: tiêu đề dòng 9-10 không còn là Ngày tháng / Giao dịch / Số tiền');
  }
  const totals = grid.flatMap((r, i) =>
    i >= S1A_FIRST_ROW && norm(r?.[1]) === 'tổng cộng' && !norm(r?.[0]) && !norm(r?.[25]) ? [i + 1] : []);
  if (totals.length !== 1) throw new Error('Tab S1a lệch mẫu: không xác định được ô Tổng cộng ở cột B');
  return { totalRow: totals[0] };
}

/** Dong se ghi: ngay sau dong du lieu cuoi; het cho thi chen truoc Tong cong. */
export function planS1aRow(grid: any[][]): { row: number; insert: boolean; totalRow: number } {
  const { totalRow } = findS1aLayout(grid);
  let row: number = S1A_FIRST_ROW;
  for (let r = S1A_FIRST_ROW; r < totalRow; r++) {
    if ([0, 1, 2, 25].some(c => norm(grid[r - 1]?.[c]))) row = r + 1;
  }
  return row < totalRow ? { row, insert: false, totalRow } : { row: totalRow, insert: true, totalRow: totalRow + 1 };
}

export const sumFormula = (totalRow: number) => `=SUM(C${S1A_FIRST_ROW}:C${totalRow - 1})`;

export function yearRevenue(grid: any[][], year: string): number {
  const { totalRow } = findS1aLayout(grid);
  let sum = 0;
  for (let r = S1A_FIRST_ROW; r < totalRow; r++) {
    const row = grid[r - 1] || [];
    if (String(row[0] ?? '').endsWith(year)) sum += Number(row[2]) || 0;
  }
  return sum;
}
