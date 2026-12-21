# Bill Tracker (bill.toysuncle.art): Next.js + Vercel + Neon + Google Drive + Google Sheet

Hướng dẫn cài: `DEPLOY.md`. Push nhánh `main` có thể làm Vercel cập nhật bản LIVE: hỏi Sếp trước khi push.

## Việc đang dở
- [Bot ghi sổ HKD + ThinkUp] ĐÃ CHẠY THẬT 21/12. Ảnh và chữ nhắn RIÊNG Bot Đơn Toys Uncle; nhóm chỉ để báo. Thiết kế: `docs/2026-12-21-so-hkd-design.md`; hướng dẫn cho mọi người: `docs/huong-dan-nhom-chi-phi.txt` (ĐÃ gửi 2 nhóm 21/12).
  - Đọc ảnh: máy nhà (`scripts/bot-may-nha.ts`, `claude -p` Sonnet 5.5 high, gói Max, không công cụ). Tác vụ Windows `ToysUncle Bot doc bill` chạy ẩn từ worktree `TU_Bill_Collect/_wt_so_hkd` (ĐỪNG xoá worktree; gộp về repo chính thì đổi đường dẫn tác vụ). Cần `TU_Bill_Collect/vercel-env.txt` + `vercel-env-bot.txt` (đừng xoá). Log: `TU_Bill_Collect/bot-may-nha.log`. Máy chỉ canh Drive, không hỏi DB liên tục (Neon). Vercel không đọc ảnh trừ khi `BOT_AI=openrouter`.
  - Đã thử thật 21/12: tin chữ, xoá, ảnh Shopee trọn đường Vercel -> Drive -> máy nhà (#6 719.100 đúng, ~30 giây), nhóm HKD đã đăng ký. CHƯA: sửa/chuyển, người khác nhắn bot, ThinkUp bằng ảnh. Dữ liệu thử đã xoá 21/12 (Sheet HKD trống, mục 4 và 6 = VOID; ảnh còn trên Drive).
  - Ngày: in trên bill > ngày nhận hàng > mã đơn Shopee (code) > lần đọc 2 > ngày gửi; không thấy ngày thì KHÔNG gắn Cần xem lại (Sếp chốt 21/12). Tin báo có dòng hàng + link đúng dòng. Sheet HKD: đã cấp quyền xem cho haroole90 (yahoo + gmail) và bichtuyen.nguyen (21/12). Đổi code bot thì phải khởi động lại tác vụ máy nhà. Web đọc bill (process-images, read-madon, ship-quocte) vẫn hỏng vì khoá OpenRouter 401.
  - Khi duyệt chị Tuyền: hỏi mã 'Người chi' trong Sheet (dòng cũ có TM, HA, Haroo; bot ghi tên in hoa không dấu).
  - Ảnh bill ThinkUp cũ "ai có link": Sếp bảo KHOAN GỠ (21/12).
  - Đợt 2 (màn web hai ngăn HKD|ThinkUp) chưa bắt đầu.
  - Chủ Zalo 67f13053761b9f45c60a; nhóm ThinkUp zgr-3361dfde128cfbd2a29d. Lùi: deleteWebhook + Vercel rollback + tắt tác vụ. Python máy này lỗi chứng chỉ khi gọi bill.toysuncle.art: dùng curl. Thư mục gốc còn main cũ + CLAUDE.md, docs/ chưa commit: xoá 2 thứ đó (đã có trong origin/main) rồi pull.
