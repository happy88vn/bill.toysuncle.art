/** Tab S1a dung mau that: tieu de dong 9-10, du lieu tu dong 11, Tong cong o B18, duoi la khoi ky ten. */
export function s1aGrid(): any[][] {
  const g: any[][] = [['HỘ, CÁ NHÂN KINH DOANH'], [], [], ['SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ'], [], [], [], [],
    ['Ngày tháng', 'Giao dịch', 'Số tiền'], ['A', 'B', '1']];
  while (g.length < 17) g.push([]);
  g.push(['', 'Tổng cộng', ''], [], ['', '', 'Ngày ... tháng ... năm ...'], ['', '', 'NGƯỜI ĐẠI DIỆN']);
  return g;
}
