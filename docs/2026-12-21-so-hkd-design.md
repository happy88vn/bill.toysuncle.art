# Bot ghi sổ HKD Toys Uncle VN và ThinkUp: thiết kế chốt (21/12/2026)

Bản này thay mọi bản trước. Sếp đã chốt hướng (nhắn riêng cho bot).

## Mục đích
Hai sổ: **HKD** (Hộ Kinh Doanh Toys Uncle VN) và **ThinkUp** (công ty, vẫn ghi chi phí). Người mua: chủ (Sếp), chị Haroo, chị Tuyền. Đỡ nhập tay. Người sửa Sheet là quyết định cuối.
**Hỏng nếu:** sai tiền mà không báo, mất bill, ghi đôi, đè chỗ chủ đã sửa, đụng dữ liệu ThinkUp cũ, người lạ ghi được vào sổ.

## Luồng duy nhất: nhắn RIÊNG cho Bot Đơn Toys Uncle
Hai nhóm Zalo chỉ để bot báo đã ghi. Bot không xử lý lệnh chi phí gõ trong nhóm.

1. **Đăng ký:** người lạ nhắn gì đó (tên) -> bot trả "chờ chủ duyệt" và nhắn chủ; chủ trả `duyệt <mã>`. Chủ = biến `ZALO_OWNER_ID`. Người chưa duyệt không ghi được gì.
2. **Ảnh** (bill, ảnh đơn hàng, UNC), có thể kèm chữ: bot tải ảnh NGAY, lưu Drive riêng tư, đọc, rồi hỏi sổ.
3. **Chữ có số tiền** (khoản không bill): `[dd/mm] nội dung số_tiền`.
4. **Chữ gửi trong 3 phút sau ảnh** của cùng người (không phải lệnh, không phải trả lời chọn sổ): là giải thích cho ảnh mới nhất, KỂ CẢ khi có số tiền (số đó chỉ để đối chiếu), không tạo khoản mới.

**Thứ tự xét một tin chữ:** lệnh (`duyệt`, `sửa`, `xoá`, `chuyển`, `nhóm`) -> trả lời `1/2/3` khi bot đang hỏi người đó -> chữ sau ảnh trong 3 phút -> khoản có số tiền -> không hiểu thì hỏi lại.
5. **Hỏi sổ** một lần cho tất cả mục đang chờ của người đó: `1 = chi HKD, 2 = chi ThinkUp`; riêng chủ có thêm `3 = doanh thu HKD (S1a)`. Gõ sẵn tiền tố `hkd`, `tup`, `thu` ở đầu chữ hoặc caption thì khỏi hỏi (`thu` chỉ cho chủ). KHÔNG nhận `tu` (dễ nhầm với tủ, từ). Hỏi sổ NGAY khi nhận ảnh, không chờ AI đọc xong; có cả câu trả lời và kết quả đọc thì mới ghi.
6. **Báo lại:** trả lời riêng người gửi và gửi một dòng vào nhóm của sổ đó: `[HKD] #17 Tuyền, 15/01, Shopee, 257.200đ`.
7. **Sửa:** `sửa 17 60k`, `xoá 17`, `chuyển 17`. Người thường chỉ sửa mục của mình; chủ sửa được hết. `sửa` chỉ ghi đúng ô số tiền và ô trạng thái (đọc giá trị hiện tại từ Sheet), KHÔNG ghi đè cả dòng như `update-row` của web. Bill tách nhiều dòng thì từ chối sửa tiền, bảo sửa trên Sheet; `xoá`/`chuyển` thì làm trên mọi dòng của mục đó. `chuyển` giữ nguyên chỗ chủ đã sửa (đọc dòng trên Sheet rồi ghi sang).
8. **Đăng ký nhóm:** chủ gõ trong nhóm `@Bot Đơn Toys Uncle nhóm hkd` hoặc `... nhóm thinkup` -> lưu chat_id vào `AppConfig`. ThinkUp đã biết: `zgr-3361dfde128cfbd2a29d` (mặc định).

## Đọc tiền (không sai im lặng)
- **Chữ:** parser xác định, KHÔNG dùng AI. Nhận `50k`, `1.350k` (=1.350.000), `1tr25`, `1.250.000`, `1250000đ`. Loại: khoảng, "dưới/trên/tầm/khoảng", hai số tiền, không đơn vị mà dưới 1.000. Mơ hồ thì hỏi lại.
- **Ảnh:** AI đọc (OpenRouter, model theo env như web). Tổng tiền đọc hai lần độc lập. Chốt bằng code: tổng nguyên dương; tổng dòng trừ giảm cộng ship khớp tổng (lệch <= 1.000đ) khi bill có dòng; ngày hợp lệ, không tương lai, không quá 60 ngày; VND; hai lần đọc khớp; chữ kèm có số tiền thì phải khớp.
- Bill Shopee: "Thành tiền" là số thực trả, giá listing từng dòng được phân bổ theo tỉ lệ như web đang làm; chênh lệch do giảm giá hợp lệ không phải lỗi.
- Trượt chốt, ngoại tệ, hoặc nghi trùng (cùng nơi bán + ngày + tổng): vẫn ghi lên Sheet với "Trạng thái duyệt" = `Cần xem lại` và lý do, bot nói rõ. Nghi trùng còn gồm: cùng sổ, cùng tổng tiền, lệch ngày không quá 3 ngày, bất kể ai gửi (bill và UNC của cùng một đơn). Ảnh trùng y hệt (SHA-256) đã ghi rồi thì KHÔNG ghi dòng mới, chỉ báo "đã có ở #N".
- Mã cũ có hai chỗ sai im lặng (tỷ giá dự phòng ghi cứng; tỉ lệ ngoài 0,2-2 thì lặng lẽ dùng giá niêm yết): trong đường bot phải thành `Cần xem lại`.

## Sheet là sổ chính
- Mã dòng là `BOT<mã BotEntry>` (nhiều dòng thì `BOT17-1`, `-2`), không dùng `Date.now()`. "Người chi" lấy theo người gửi Zalo đã duyệt, không để AI đọc từ ảnh.
- Mọi phép tính ngày theo múi giờ `Asia/Ho_Chi_Minh`. Cả hai tab ghi ngày bằng `RAW` dạng chữ `dd/mm/yyyy` (file HKD locale en_US sẽ đảo ngày tháng nếu `USER_ENTERED`); tab ThinkUp ghi đúng kiểu web đang ghi.
- Tab chi phí HKD có thêm cột T `Có hoá đơn` (mặc định trống, chủ tự đánh dấu). KHÔNG đổi nghĩa cột nào của 19 cột cũ.
- Bot chỉ THÊM dòng. Chỉ sửa/xoá đúng dòng khi có lệnh, tìm theo mã dòng, không theo số dòng. Không vẽ lại cả bảng. Dòng chủ đã xoá thì không thêm lại.
- **ThinkUp:** Sheet `1AQuUFd1CtEC6nRS8tGBMRdmuZ6TuR_jLNEUmjXt135c`, tab `DuLieuChiPhiTongQuat`, 19 cột theo `lib/sheet-row.ts`, tách từng món và phân loại như web đang làm.
- **HKD chi phí:** file `14Z6O6rOvNHUmUjUOs0ECcgiVjh1ki2L9sCWqNTYLFKM`, tab `DuLieuChiPhiTongQuat` cùng 19 cột (chưa có thì tạo kèm tiêu đề).
- **HKD doanh thu:** cùng file, tab `S1a` (gid 1997659756), cột A ngày, B giao dịch, C số tiền. Dữ liệu từ dòng 11, ô "Tổng cộng" đang ở cột B dòng 18, dưới đó là khối ký tên. Ghi vào dòng trống trên "Tổng cộng"; hết chỗ thì CHÈN dòng trước nó; sau mỗi lần ghi, đặt lại `=SUM(C11:C<dòng ngay trên Tổng cộng>)` rồi đọc lại để kiểm (chèn dòng sát đáy vùng SUM thì vùng không tự giãn). Mã dòng ở cột Z (ngoài vùng in). Kiểm tiêu đề dòng 9-10 ("Ngày tháng", "Giao dịch", "Số tiền") và ô "Tổng cộng" trước khi ghi; lệch thì không ghi, báo chủ. Locale en_US: ngày ghi RAW dạng chữ `dd/mm/yyyy`, số tiền là số.
- Doanh thu năm từ 800 triệu thì báo chủ (mốc nhắc sớm, đặt bằng env `HKD_NGUONG_BAO`, mặc định 800000000).

## Máy móc
- `app/api/zalo/webhook/route.ts`: mở riêng trong `middleware.ts`; so header `X-Bot-Api-Secret-Token` với `ZALO_WEBHOOK_SECRET`, thiếu env hoặc sai thì 403.
- Bảng Prisma mới `BotEntry` (hộp thư đến): mã ngắn tự tăng, `zaloMsgId` duy nhất, người gửi, loại, sổ, trạng thái, ngày, nội dung, số tiền nguyên, sha ảnh, file Drive, lý do, bản đọc gốc, số lần thử. Ghi dòng này TRƯỚC mọi việc khác; tin trùng thì bỏ qua. Cấu hình người gửi/nhóm để trong `AppConfig`.
- Ảnh: trả 200 ngay, xử lý nền bằng `waitUntil` (`@vercel/functions`), `maxDuration = 60`. Mỗi nấc chạy lại được; mục kẹt quá 3 phút được làm lại khi có tin mới; hỏng 3 lần thì báo.
- Chống ghi đôi bằng trạng thái trong `BotEntry`: đặt `WRITING` -> gọi ghi Sheet -> đặt `WRITTEN`. Chỉ tìm mã dòng khi mục đang kẹt ở `WRITING`. Đã `WRITTEN` thì KHÔNG BAO GIỜ thêm lại, kể cả không còn thấy dòng (chủ đã xoá).
- Mục kẹt được quét khi có tin của BẤT KỲ ai, cộng một cron Vercel mỗi ngày (`vercel.json`). Lưu ảnh lên Drive hỏng thì báo người gửi gửi lại và báo chủ.
- Lần đọc tổng thứ hai dùng model rẻ khác (env `OPENROUTER_MODEL_CHECK`).
- Ảnh của bot lên Drive KHÔNG đặt quyền "ai có link" (đừng dùng đoạn permissions của `drive-upload`). Thư mục: trong `GOOGLE_DRIVE_PARENT_FOLDER_ID`, con `MM_YYYY` như web để `drive-image` xem được.
- Env mới: `ZALO_BOT_TOKEN`, `ZALO_WEBHOOK_SECRET`, `ZALO_OWNER_ID`.

## Zalo Bot API (đã đo 21/12)
`https://bot-api.zapps.me/bot<token>/<method>`, `sendMessage {chat_id, text}`. Bản tin polling thật: `{"event_name": "message.image.received", "message": {"chat": {"id", "chat_type": "PRIVATE"}, "from": {"id", "display_name"}, "message_id", "date", "message_type", "caption": "", "photo_url"}}`; tin chữ có `text`; trong nhóm `chat_type` = "GROUP" và text bắt đầu bằng "@Bot Đơn Toys Uncle". Webhook có thể bọc thêm `{"ok", "result": {...}}`: nhận cả hai dạng. Ảnh ở host `*.zdn.vn` (chỉ tải ảnh từ host này).

## Đợt
1. **Bot** (mọi mục trên). Test bằng Sheets/Drive/Zalo/AI giả, DB giả hoặc tạm; KHÔNG ghi vào Sheet, Drive, nhóm hay DB thật.
2. **Màn hình web** hai ngăn `HKD | ThinkUp` đọc từ Sheet, công cụ tải ảnh cũ chuyển vào "Công cụ khác" (mẫu: https://claude.ai/artifact/88MvKWFX8qCWRcPLXrYGiJ).

## Đưa lên và lùi
Chỉ khi chủ đồng ý: kiểm lệnh DB chỉ tạo bảng mới, đặt env trên Vercel, merge + push `main`, `setWebhook`, đăng ký nhóm, thử thật. Lùi: `deleteWebhook`, quay bản Vercel trước; bảng mới để yên.
