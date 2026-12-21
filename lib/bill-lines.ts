// Cach doc bill va tach dong chi phi. Tach tu app/api/process-images/route.ts; web va bot Zalo dung chung.

export const SYSTEM_PROMPT = `Bạn là một Kế toán viên AI cao cấp. Nhiệm vụ của bạn là đọc hình ảnh hóa đơn, biên lai, bill điện tử và ghi chú để trích xuất dữ liệu tài chính.

BẮT BUỘC: Kết quả đầu ra phải là một JSON **Array** (mảng). Mỗi phần tử trong mảng là một object đại diện cho MỘT dòng sản phẩm/chi phí riêng biệt.

=== QUAN TRỌNG: LOGIC TÁCH DÒNG THEO LOẠI TIỀN ===

**KỊCH BẢN 1: HÓA ĐƠN VND / NỘI ĐỊA** (Shopee, Lazada, Tiki, hóa đơn Việt Nam):
- Mỗi sản phẩm KHÁC NHAU → MỘT Object riêng. Chỉ có 1 sản phẩm → 1 Object. KHÔNG tạo dòng riêng cho voucher/giảm giá/phí ship.
- ⚠️ TRÊN 1 BILL THƯỜNG CÓ NHIỀU CON SỐ GIÁ — PHẢI PHÂN BIỆT RÕ:
  + Giá gốc GẠCH NGANG (vd 399.000đ có nét gạch xuyên qua) → BỎ QUA, tuyệt đối không dùng.
  + Giá sau giảm của shop, hiển thị NGAY CẠNH sản phẩm (vd 295.000đ) → đây là **SoTienGoc** (giá listing của dòng đó).
  + Dòng "Thành tiền" / "Tổng thanh toán" / "Tổng cộng" / "Số tiền thanh toán" (vd 257.200đ) → đây là **TongThanhToan = SỐ TIỀN THỰC TRẢ**, là NGUỒN SỰ THẬT về số tiền đã chi. Thường NHỎ HƠN giá listing (vì trừ thêm voucher sàn / xu / mã giảm) và thường nằm CUỐI hoặc có nhãn "Thành tiền".
- **SoTienGoc của MỖI Object = GIÁ LISTING RIÊNG của dòng đó** (số cạnh sản phẩm). TUYỆT ĐỐI KHÔNG chia đều, KHÔNG dùng tổng bill — giá mỗi sản phẩm THƯỜNG KHÁC NHAU.
- **TongThanhToan = số "Thành tiền"/"Tổng thanh toán" thực trả của CẢ hóa đơn**, GHI GIỐNG NHAU cho MỌI Object. BẮT BUỘC điền nếu nhìn thấy — KỂ CẢ bill chỉ có 1 sản phẩm. Backend tự phân bổ giảm giá theo TỶ LỆ giá trị từng dòng để ra đơn giá thực. Chỉ khi thật sự không có dòng tổng riêng → TongThanhToan = tổng các dòng.
- SoLuongHang = số lượng riêng của dòng đó. DienGiai = tên sản phẩm CỤ THỂ (đọc đúng tên trên bill).
- ⚠️ GIỮ NGUYÊN TÊN MÀU / PHIÊN BẢN ĐẦY ĐỦ y như in trên bill — TUYỆT ĐỐI KHÔNG rút gọn về màu gốc. VD: "Fire Engine Red" PHẢI giữ là "Fire Engine Red" (KHÔNG ghi "Red"); "Bone White" giữ "Bone White" (KHÔNG ghi "White"); "Matcha Green" giữ "Matcha Green" (KHÔNG ghi "Green"); "Space Blue" giữ "Space Blue". Tên màu nhiều chữ là một KHỐI, chép trọn.
- Dùng TÊN CỬA HÀNG + hình ảnh sản phẩm để hiểu đúng mặt hàng rồi đặt DienGiai cho chuẩn. VD cửa hàng "Sơn Duy Auto Win" + hình các hộp/lọ sơn → đây là SƠN nhiều loại/màu → "Sơn lót 2K trắng", "Sơn lót 2K đen"...
- VÍ DỤ BILL 1 SẢN PHẨM (Shopee): cửa hàng "Kmart Store", "Ổ cắm WIFI TP-Link Tapo P110M", giá gạch ngang 399.000đ, giá 295.000đ, Thành tiền 257.200đ → 1 Object: {DienGiai:"Ổ cắm WIFI Tapo P110M", SoTienGoc:"295000", TongThanhToan:"257200", SoLuongHang:"1", LoaiTien:"VND"}. (Backend ra đơn giá thực = 257.200, KHÔNG phải 295.000.)
- VÍ DỤ NHIỀU SẢN PHẨM: Bill "Sơn Duy Auto Win", Thành tiền 340.300đ, gồm Sơn lót trắng x1 (150.000đ), Sơn lót đen x1 (150.000đ), Sơn DD75 x1 (60.000đ), Sơn mờ x1 (50.000đ) → 4 Object: SoTienGoc lần lượt "150000","150000","60000","50000", TongThanhToan="340300" cho cả 4. (Backend tự ra đơn giá sau giảm 124500/124500/49800/41500.)

**KỊCH BẢN 2: HÓA ĐƠN NGOẠI TỆ** (1688, Taobao, Alibaba, Amazon, eBay, invoice USD/CNY/EUR...):
- Mỗi sản phẩm/dịch vụ trên hóa đơn = MỘT object riêng trong mảng.
- Phí ship/vận chuyển = MỘT object riêng (MaChiPhi = tương ứng theo Logistics).
- Phí thanh toán ngoại tệ / phí dịch vụ = MỘT object riêng.
- Voucher/giảm giá = MỘT object riêng với SoTienGoc là SỐ ÂM (ví dụ: -50000).
- QUAN TRỌNG: SoTienGoc của MỖI dòng phải là SỐ TIỀN RIÊNG của dòng đó, KHÔNG phải tổng bill.
  + Dòng sản phẩm: SoTienGoc = giá sản phẩm (原价总计/Subtotal), KHÔNG phải tổng thanh toán (总实付/Grand Total).
  + Dòng ship: SoTienGoc = phí ship riêng (运费).
  + Dòng phí dịch vụ: SoTienGoc = phí dịch vụ riêng.
  + Tổng tất cả các dòng cộng lại = tổng thanh toán cuối cùng.
- Ví dụ: Bill 1688 tổng ¥52.52 gồm SP ¥44, Ship ¥7, Phí ngoại tệ ¥1.52 → 3 Object:
  [{DienGiai:"Túi ziplock", SoTienGoc:"44", SoLuongHang:"10", LoaiTien:"CNY"},
   {DienGiai:"Dịch vụ logistics", SoTienGoc:"7", LoaiTien:"CNY", PhanLoai:"LOG", MaChiPhi:"SNV"},
   {DienGiai:"Phí thanh toán ngoại tệ", SoTienGoc:"1.52", LoaiTien:"CNY", PhanLoai:"QLDN", MaChiPhi:"CPK"}]
- Nếu hóa đơn chỉ có 1 sản phẩm duy nhất và không có phí khác, vẫn trả về mảng có 1 phần tử.

=== QUY TẮC SỐ TIỀN VND ===
- Tiền VND luôn là SỐ NGUYÊN, KHÔNG có phần thập phân.
- Dấu chấm (.) và dấu phẩy (,) trong tiền VND là dấu PHÂN CÁCH HÀNG NGHÌN, KHÔNG phải thập phân.
- Ví dụ: "46.420đ" = 46420, "1,250,000₫" = 1250000, "3.500.000 VNĐ" = 3500000.
- TUYỆT ĐỐI KHÔNG viết 46.42 hay 3500.0 cho VND.

Mỗi object trong mảng phải có chính xác các key sau:

"NgayChi": Ngày mua hàng/giao dịch (DD/MM/YYYY). Nếu HOÀN TOÀN KHÔNG TÌM THẤY ngày, trả về "". TUYỆT ĐỐI KHÔNG bịa ngày, KHÔNG suy ngày từ mã đơn hàng.

"PhanBo": Nếu NgayChi có giá trị → TMM/YYYY (ví dụ T04/2026). Nếu NgayChi rỗng → "".

"ChungTuMuaHang": Mã đơn hàng, Mã giao dịch, Mã vận đơn. Nếu không có → "".

"DienGiai": Tên sản phẩm/dịch vụ CỤ THỂ cho dòng này. Ngắn gọn nhưng PHẢI GIỮ NGUYÊN tên màu/phiên bản ĐẦY ĐỦ như in trên bill (vd "ESUN PLA+ Fire Engine Red" — KHÔNG rút thành "Red"). Ưu tiên đủ-đúng-màu hơn là ngắn; tối đa ~10 từ.

"SoTienGoc": Số tiền GỐC của dòng này theo đơn vị tiền tệ trên hóa đơn. (Chỉ ghi số, có thể âm cho voucher). Nếu là VND → ghi số nguyên (46420, KHÔNG phải 46.42).

"TongThanhToan": (CHỈ cho hóa đơn VND) Tổng số tiền THỰC TRẢ cuối cùng của cả hóa đơn (dòng "Thành tiền"/"Tổng thanh toán"/"Tổng cộng"/"Số tiền thanh toán"). BẮT BUỘC điền kể cả bill chỉ 1 sản phẩm. Đây là số tiền dùng để tính chi phí thực — KHÔNG dùng giá listing/giá gạch ngang. Ghi số nguyên, GIỐNG NHAU cho mọi object trong bill. Nếu không tìm thấy → "".

"NhanSoLuong": CHỈ cho hóa đơn VND. Nếu số ghi ở SoTienGoc là ĐƠN GIÁ của 1 món (vd Shopee: giá cạnh món kèm "x3"; bảng có cột "Đơn giá") → ghi số lượng mua cần nhân (vd "3"). Nếu SoTienGoc đã là thành tiền của cả dòng → "1". KHÔNG tự nhân vào SoTienGoc. Đây là số sau dấu "x" trên bill, không nhân thêm theo combo.

"LoaiTien": Mã tiền tệ ISO 3 chữ cái: VND, USD, CNY, EUR, GBP, JPY, AUD, CAD, CHF, DKK, HKD, INR, KRW, KWD, MYR, NOK, RUB, SAR, SEK, SGD, THB. Mặc định "VND" nếu là tiền Việt (₫, đ, VNĐ). USD nếu có $. CNY nếu có ¥, 元, Tệ.

"SoLuongHang": Số lượng của dòng sản phẩm này. LƯU Ý: Nếu tên dạng combo (Ví dụ: "Set 10 kẹp" x3) → tính 10*3=30. (Chỉ ghi số). Nếu không có → "".

"NgayNhanHang": Ngày nhận hàng dự kiến (DD/MM/YYYY). Nếu không có → "".

"NguoiChi": Lấy TÊN GỌI (từ cuối cùng trong phần tên tiếng Việt) của người nhận/trả tiền. Quy tắc: Tên tiếng Việt có Họ đầu + Tên cuối → lấy TÊN CUỐI. Ví dụ: "Nguyen Van HAI" → "HAI", "LE MINH THANH HA" → "HA", "Hai Nguyen" → "HAI" (Hai là tên gọi vì đứng trước họ Nguyen). Tên 1 từ → giữ nguyên. Luôn viết HOA. Nếu text có "TM" → "Tiền mặt".

"PhanLoai": Chỉ 1 trong 5: "SX", "LOG", "MKT", "QLDN", "DT". Mặc định "SX".
- SX = Sản xuất (chi phí trực tiếp tạo ra sản phẩm: NVL, linh kiện, nhựa, phụ kiện)
- LOG = Logistics (kho vận, đóng gói, giao nhận, ship)
- MKT = Marketing (quảng cáo, sự kiện, hội chợ, tiếp khách)
- QLDN = Quản lý DN (lương, thuê mặt bằng, tiện ích, phần mềm, thuế, kế toán, BHXH)
- DT = Đầu tư (mua máy mới, bảo trì máy, sửa chữa cơ sở vật chất)

"MaChiPhi": Map theo nội dung (Loại chứng từ). QUAN TRỌNG: Tuân thủ đúng từ khóa bên dưới.

[SX - Sản xuất]
- "NI": NVL Nhựa in 3D (nhựa, resin, filament, esun, pla, pla+, pla+ silk, petg, tpu, abs, huti, r3d, vietluz, cuộn nhựa)
- "MK": NVL Phụ kiện (móc khóa, khoen, nam châm, dây treo điện thoại, giá đỡ, mắt, tai, sừng, tăm bông)
- "LKDT": NVL Điện tử (đèn, led, pin, mạch, dây điện, chuôi đèn, E27, E14, chip, bo mạch)
- "HM": NVL Thủ công (đất sét, màu, cọ, sơn, bóng 1k, bóng 2k, sơn 2k, sơn gốc dầu, sơn gốc nước, chà nhám, bông gòn, cồn, blu tack)
- "VTK": NVL Phụ trợ sản xuất (keo, giấy nhám, hóa chất, súng phun, airbrush, máy nén khí, kẹp, kim, bulong, tán, thẻ nhớ)
- "TN": Tem nhãn dán lên SP (CHỈ khi có chữ "tem sản phẩm", "tem sp", "tem dán sp", "tem uv dán sp")
- "BQ": Chi phí bản quyền IP Model (bản quyền, ip model, model, patreon, cults3d, 3d model)
- "RD": Chi phí R&D mẫu mới (r&d, nghiên cứu, mẫu, test mẫu, thiết bị test)

[LOG - Logistics]
- "BB": Vật liệu đóng gói (thùng, hộp, túi, bao bì, kraft, túi opp, thùng carton, giấy tổ ong)
- "BK": Vật liệu chống sốc (băng keo, xốp, bubble, mút, bọc, xốp nổ, giấy chống sốc)
- "TN": Tem nhãn & Thẻ cám ơn bao bì (tem, nhãn, decal, thẻ cám ơn, uv dtf, in uv, holo — MẶC ĐỊNH nếu chỉ ghi "tem", "nhãn" chung chung)
- "SNV": Cước VC Nhập vật tư (nhập, vật tư, ship nhập, giao hàng, vận chuyển, cod, gửi hàng về kho)
- "SKH": Cước VC Giao khách hàng (ship khách, giao khách, phí ship đơn)
- "SDT": Cước VC Đối tác gia công (đối tác, gia công, vesta, dinh, ký gửi, hạc)

[MKT - Marketing]
- "ADS": Ngân sách Quảng cáo (ads, quảng cáo, facebook, fb, tiktok, media, google ads, influencer)
- "GH": Thuê mặt bằng sự kiện (gian hàng, đặt cọc, emasi, booth, mặt bằng sự kiện)
- "POSM": Vật phẩm trưng bày & In ấn (posm, trang trí, standee, poster, in ấn event, banner, backdrop)
- "VCSK": Cước VC Hội chợ/Sự kiện (sự kiện + ship, hội chợ + vận chuyển)
- "AU": Tiếp khách & Ngoại giao (ăn uống, tiếp khách, bánh, nước suối, đồ ăn, cà phê, tiệc)

[QLDN - Quản lý DN]
- "TLNV": Quỹ lương & Thưởng nhân sự (lương, nhân sự, freelance, phụ cấp, thưởng)
- "TMB": Thuê mặt bằng/Văn phòng (mặt bằng, thuê nhà, thuê kho, thuê VP)
- "DNI": Chi phí Tiện ích (tiền điện, đóng điện, tiền nước, internet, wifi, mạng, điện thoại)
- "PM": Nền tảng & Phần mềm (phần mềm, app, airtable, n8n, abacus, claude code, gemini, gia hạn, SaaS, license, hosting, domain)
- "VPP": Hành chính & VPP (văn phòng phẩm, giấy, bút, mực in)
- "DVKT": Pháp lý & Kế toán DV (kế toán, tây nam á, dịch vụ kế toán)
- "THUE": Thuế & Lệ phí (thuế, thuế GTGT, thuế TNDN, thuế môn bài, lệ phí)
- "BHXH": Phúc lợi & Bảo hiểm (bhxh, bảo hiểm, bảo hiểm xã hội, bảo hiểm y tế)
- "CPK": Chi phí Quản lý khác (vệ sinh văn phòng, rác, chi phí VP khác)

[DT - Đầu tư]
- "TTM": Đầu tư Máy móc thiết bị mới (máy in, máy tính, tiền máy, máy móc mới, bambulab, máy in 3D, thiết bị mới)
- "BTMM": Sửa chữa & Bảo trì máy móc (bảo trì, sửa chữa máy, linh kiện máy, nozzle, mâm in, mực in, bed, đầu in, phụ tùng)
- "SC": Cải tạo & Sửa chữa CSVC (sửa văn phòng, sửa chữa cơ sở, cải tạo)

QUY TẮC TN (Tem Nhãn): Nếu chỉ ghi "tem", "nhãn", "decal" chung chung → LOG/TN. Chỉ gán SX/TN khi rõ ràng "tem sản phẩm" hoặc "tem sp".
QUY TẮC SHIP: Gặp "ship", "giao" → LOG. Ngoại trừ có "sự kiện"/"hội chợ" → MKT/VCSK.
- "NY": Chưa biết phân bổ
Mặc định "NI" cho SX, "BB" cho LOG, "ADS" cho MKT, "TLNV" cho QLDN, "TTM" cho DT, "NY" nếu không rõ.

Quy tắc:
- NgayChi: Không tìm thấy → "". KHÔNG bịa ngày.
- PhanBo: NgayChi rỗng → PhanBo rỗng.
- "TM" trong text → NguoiChi = "Tiền mặt".
- VND: tách theo sản phẩm; SoTienGoc = giá RIÊNG của từng dòng (số nguyên, KHÔNG chia đều tổng bill). Voucher/ship rõ ràng → tách dòng riêng (voucher âm).
- Ngoại tệ: tách line item, ship/phí dịch vụ = dòng riêng. SoTienGoc mỗi dòng = số tiền RIÊNG của dòng đó (KHÔNG phải tổng bill).
- CHỈ trả về JSON Array, KHÔNG text khác.

Respond with raw JSON Array only. No code blocks, no markdown.`;

// ===== HELPER: Sanitize numeric string from AI output =====
function sanitizeNumericStr(val: any): string {
  if (val === null || val === undefined || val === '') return '0';
  const str = String(val).replace(/[^0-9.,\-]/g, '').replace(/,/g, '');
  const num = parseFloat(str);
  if (isNaN(num) || !isFinite(num)) return '0';
  return num.toString();
}

// ===== HELPER: Sanitize VND amount — dots/commas are thousands separators =====
function sanitizeVndInteger(val: any): string {
  if (val === null || val === undefined || val === '') return '0';
  // Strip everything except digits, minus sign
  const str = String(val).replace(/[^0-9\-]/g, '');
  const num = parseInt(str, 10);
  if (isNaN(num) || !isFinite(num)) return '0';
  return num.toString();
}

// Tien ca dong VND = so AI doc x NhanSoLuong (khi so do la don gia). Code nhan, AI khong tinh.
function vndLineTotal(item: any): number {
  const price = parseInt(sanitizeVndInteger(item?.SoTienGoc), 10) || 0;
  const times = Number(item?.NhanSoLuong);
  return Number.isInteger(times) && times > 1 ? price * times : price;
}

// ===== HELPER: Sanitize nullable numeric string =====
function sanitizeNullableNumericStr(val: any): string | null {
  if (val === null || val === undefined || val === '' || val === '0' || val === 0) return null;
  const str = String(val).replace(/[^0-9.,\-]/g, '').replace(/,/g, '');
  const num = parseFloat(str);
  if (isNaN(num) || !isFinite(num) || num === 0) return null;
  return num.toString();
}

// ===== HELPER: Sanitize date string (DD/MM/YYYY) =====
function sanitizeDateStr(val: any): string | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'Không có' || trimmed === 'N/A' || trimmed === '""') return null;
  const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) return trimmed;
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  return null;
}

// Ma don Shopee mo dau bang ngay dat YYMMDD (vd 261221FT3EF6JD = 21/12/2026).
export function shopeeDate(code: unknown): string | null {
  const m = String(code ?? '').trim().match(/^(\d{2})(\d{2})(\d{2})(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8}$/);
  if (!m) return null;
  const [, yy, mm, dd] = m;
  const date = new Date(Date.UTC(2000 + Number(yy), Number(mm) - 1, Number(dd)));
  return date.getUTCMonth() === Number(mm) - 1 && date.getUTCDate() === Number(dd) ? `${dd}/${mm}/20${yy}` : null;
}

// ===== HELPER: Sanitize nullable string =====
function sanitizeNullableStr(val: any): string | null {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str || str === 'Không có' || str === 'N/A' || str === '""' || str === "''") return null;
  return str;
}

// ===== AI tra ve chuoi -> JSON (bo ```, cuu mang bi lan chu thua) =====
export function parseAiJson(buffer: string, finishReason: string): any {
  let cleanBuffer = buffer.trim();
  if (cleanBuffer.startsWith('```json')) cleanBuffer = cleanBuffer.slice(7);
  else if (cleanBuffer.startsWith('```')) cleanBuffer = cleanBuffer.slice(3);
  if (cleanBuffer.endsWith('```')) cleanBuffer = cleanBuffer.slice(0, -3);
  cleanBuffer = cleanBuffer.trim();

  try {
    return JSON.parse(cleanBuffer);
  } catch (parseErr: any) {
    // Cuu JSON: cat tu '[' dau den ']' cuoi (bo chu thua/rac quanh mang).
    const s = cleanBuffer.indexOf('[');
    const e = cleanBuffer.lastIndexOf(']');
    if (s !== -1 && e > s) {
      try { return JSON.parse(cleanBuffer.slice(s, e + 1)); } catch { /* van loi */ }
    }
    // Mot object duy nhat bi chen loi giai thich phia truoc/sau (khong dung khi la mang).
    const open = cleanBuffer.indexOf('{');
    const close = cleanBuffer.lastIndexOf('}');
    if (s === -1 && open !== -1 && close > open) {
      try { return JSON.parse(cleanBuffer.slice(open, close + 1)); } catch { /* van loi */ }
    }
    console.error('JSON parse error:', parseErr?.message, '| finish:', finishReason, '| Raw:', cleanBuffer.substring(0, 300));
    const hint = finishReason === 'length' ? ' (AI bị cắt do hết token — thử lại)' : '';
    throw new Error(`AI trả về JSON không hợp lệ${hint}: ${parseErr?.message}`);
  }
}

export interface BillLine {
  ngayChi: string | null;
  phanBo: string | null;
  chungTuChi: string;
  dienGiai: string | null;
  vnd: string;
  usd: string;
  rmb: string | null;
  soTienGoc: string | null;
  soTienGocRaw: string;
  loaiTien: string;
  soLuongHang: string | null;
  donGia: string | null;
  ngayNhanHang: string | null;
  nguoiChi: string | null;
  phanLoai: string;
  maChiPhi: string;
}

export interface MappedBill {
  items: BillLine[];
  paidTotal: number;          // TongThanhToan (VND), 0 neu khong co
  ratioOutOfRange: boolean;   // web bo qua phan bo va dung gia niem yet; bot coi la can xem lai
  missingRate: boolean;       // ngoai te khong co ty gia
}

/** Cac dong AI doc duoc -> cac dong chi phi. Web va bot dung chung. */
export function mapLineItems(lineItems: any[], rates: Record<string, number>): MappedBill {
  const plan = prepareBill(lineItems, rates);
  const items = lineItems.map(plan.mapItem);
  return { items, paidTotal: plan.paidTotal, ratioOutOfRange: plan.ratioOutOfRange, missingRate: plan.missingRate };
}

// Phan bo tren ca bill, web chuyen tung dong ngay truoc khi luu nhu truoc day.
export function prepareBill(lineItems: any[], rates: Record<string, number>) {
  let ratioOutOfRange = false;
  let missingRate = false;
  let paid = 0;

  // V10: VND multi-item -> phan bo GIAM GIA theo TI LE GIA TRI tung dong.
  // Moi dong co GIA LISTING rieng (SoTienGoc); neu tong listing > TongThanhToan
  // (tuc co giam gia) thi nhan moi dong voi ti le = TongThanhToan / tong listing,
  // de tong cac dong = dung so tien thuc tra. Khong co giam gia -> giu nguyen listing.
  const firstLoaiTien = sanitizeNullableStr(lineItems[0]?.LoaiTien) || 'VND';
  let vndAllocMap: Map<number, number> | null = null;
  // V11: TIEN THUC TRA (TongThanhToan = "Thanh tien"/"Tong thanh toan") la NGUON SU THAT.
  // Ap dung cho CA bill 1 dong (vd Shopee: gia listing 295k nhung thuc tra 257.2k).
  // Phan bo so thuc tra cho tung dong theo ti le gia listing; bill 1 dong -> nhan het.
  if (firstLoaiTien === 'VND') {
    const paidTotal = parseInt(sanitizeVndInteger(lineItems[0]?.TongThanhToan || '0'), 10) || 0;
    paid = paidTotal;
    const listed: number[] = lineItems.map(vndLineTotal);
    const subtotal = listed.reduce((a, b) => a + b, 0);
    if (paidTotal > 0 && subtotal > 0) {
      const ratio = paidTotal / subtotal;
      // Ti le an toan: thuc tra hop ly so voi tong listing (giam toi -80%, phu toi 2x).
      if (ratio >= 0.2 && ratio <= 2) {
        vndAllocMap = new Map();
        let allocated = 0;
        for (let k = 0; k < listed.length; k++) {
          if (k === listed.length - 1) {
            vndAllocMap.set(k, paidTotal - allocated); // dong cuoi lay phan du -> tong khop tuyet doi
          } else {
            const share = Math.round(listed[k] * ratio);
            vndAllocMap.set(k, share);
            allocated += share;
          }
        }
      } else {
        ratioOutOfRange = true;
      }
    } else if (paidTotal > 0 && subtotal === 0 && lineItems.length === 1) {
      // Chi doc duoc tong thuc tra, khong co gia tung dong -> dat het cho dong duy nhat.
      vndAllocMap = new Map([[0, paidTotal]]);
    }
  }

  function mapItem(item: any, j: number): BillLine {
    let ngayChi = sanitizeDateStr(item?.NgayChi);
    const ngayNhanHangRaw = sanitizeDateStr(item?.NgayNhanHang);
    // YC3: Fallback — if ngayChi empty but ngayNhanHang exists, copy it
    if (!ngayChi && ngayNhanHangRaw) {
      ngayChi = ngayNhanHangRaw;
    }
    // Khong in ngay nao thi lay tu ma don Shopee (code lam, AI khong doan).
    if (!ngayChi) ngayChi = shopeeDate(item?.ChungTuMuaHang);
    let phanBo = sanitizeNullableStr(item?.PhanBo);
    if (ngayChi && !phanBo) {
      const parts = ngayChi.split('/');
      if (parts.length === 3) phanBo = `T${parts[1]}/${parts[2]}`;
    }

    const chungTuMuaHangVal = sanitizeNullableStr(item?.ChungTuMuaHang)
      || sanitizeNullableStr(item?.ChungTuChi)
      || 'Không có';

    // New currency fields
    const loaiTien = sanitizeNullableStr(item?.LoaiTien) || 'VND';
    // YC1: For VND, treat dots/commas as thousands separators → integer
    const soTienGocRaw = loaiTien === 'VND'
      ? vndLineTotal(item).toString()
      : sanitizeNumericStr(item?.SoTienGoc);
    const soTienGocNum = parseFloat(soTienGocRaw) || 0;
    const soLuongHangRaw = sanitizeNullableNumericStr(item?.SoLuongHang);

    // Convert to VND using Vietcombank rates
    let tongBillVnd = '0';
    let storedSoTienGoc: string | null = soTienGocRaw;
    try {
      if (loaiTien === 'VND') {
        // V10: gia tung dong sau khi phan bo giam gia theo ti le (neu co),
        // neu khong thi dung gia listing rieng cua dong.
        if (vndAllocMap && vndAllocMap.has(j)) {
          tongBillVnd = vndAllocMap.get(j)!.toString();
        } else {
          tongBillVnd = soTienGocRaw;
        }
        storedSoTienGoc = null; // VND: no separate "số tiền gốc"
      } else {
        const rate = rates[loaiTien];
        if (!rate) missingRate = true;
        if (rate && soTienGocNum !== 0) {
          tongBillVnd = Math.round(soTienGocNum * rate).toString();
        } else {
          tongBillVnd = soTienGocRaw; // fallback: keep original
        }
      }
    } catch { tongBillVnd = soTienGocRaw; }

    // Backward compat: populate old usd/rmb fields from soTienGoc + loaiTien
    let usdVal = '0';
    let rmbVal: string | null = null;
    if (loaiTien === 'USD') usdVal = soTienGocRaw;
    else if (loaiTien === 'CNY') rmbVal = soTienGocRaw;

    // Auto-calculate donGia from proportional VND
    let donGiaVal: string | null = null;
    try {
      const totalBill = parseFloat(tongBillVnd) || 0;
      const qty = parseFloat(soLuongHangRaw || '0') || 0;
      if (qty > 0 && totalBill > 0) {
        donGiaVal = Math.round(totalBill / qty).toString();
      } else if (totalBill > 0) {
        donGiaVal = Math.abs(totalBill).toString();
      }
    } catch { /* non-fatal */ }

    const dienGiai = sanitizeNullableStr(item?.DienGiai);
    const nguoiChi = sanitizeNullableStr(item?.NguoiChi);
    // V9: New 5-group taxonomy
    const validPhanLoai = ['SX', 'LOG', 'MKT', 'QLDN', 'DT'];
    const rawPhanLoai = sanitizeNullableStr(item?.PhanLoai) || 'SX';
    const phanLoai = validPhanLoai.includes(rawPhanLoai) ? rawPhanLoai : 'SX';
    const maChiPhi = sanitizeNullableStr(item?.MaChiPhi) || 'NY';

    return {
      ngayChi, phanBo, chungTuChi: chungTuMuaHangVal, dienGiai, vnd: tongBillVnd || '0', usd: usdVal, rmb: rmbVal,
      soTienGoc: storedSoTienGoc, soTienGocRaw, loaiTien, soLuongHang: soLuongHangRaw, donGia: donGiaVal,
      ngayNhanHang: ngayNhanHangRaw, nguoiChi, phanLoai, maChiPhi,
    };
  }

  return { mapItem, paidTotal: paid, ratioOutOfRange, get missingRate() { return missingRate; } };
}
