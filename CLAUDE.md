# Bill Tracker (bill.toysuncle.art): Next.js + Vercel + Neon + Google Drive + Google Sheet

Hướng dẫn cài: `DEPLOY.md`. Push nhánh `main` có thể làm Vercel cập nhật bản LIVE: hỏi Sếp trước khi push.

## Việc đang dở
- [Bot ghi sổ HKD + ThinkUp] ĐÃ CHẠY THẬT 21/12. Ảnh và chữ nhắn RIÊNG Bot Đơn Toys Uncle; nhóm chỉ để báo. Thiết kế: `docs/2026-12-21-so-hkd-design.md`; hướng dẫn cho mọi người: `docs/huong-dan-nhom-chi-phi.txt` (CHƯA gửi).
  - Đọc ảnh: máy nhà (`scripts/bot-may-nha.ts`, `claude -p` Sonnet 5.5 high, gói Max, không công cụ). Tác vụ Windows `ToysUncle Bot doc bill` chạy ẩn từ worktree `TU_Bill_Collect/_wt_so_hkd` (ĐỪNG xoá worktree; gộp về repo chính thì đổi đường dẫn tác vụ). Cần `TU_Bill_Collect/vercel-env.txt` + `vercel-env-bot.txt` (đừng xoá). Log: `TU_Bill_Collect/bot-may-nha.log`. Máy chỉ canh Drive, không hỏi DB liên tục (Neon). Vercel không đọc ảnh trừ khi `BOT_AI=openrouter`.
  - Đã thử thật: tin chữ, xoá, ảnh đơn Shopee (#4 HKD 1.297.800, 2 dòng đúng, ảnh Drive không công khai). CHƯA: đăng ký nhóm HKD (chủ gõ `@Bot Đơn Toys Uncle nhóm hkd`), sửa/chuyển, ảnh gửi sau khi cài máy nhà (luồng Vercel -> Drive -> máy nhà liền mạch), người khác nhắn bot.
  - Chờ Sếp: có cho code lấy ngày từ mã đơn Shopee khi ảnh không có ngày không (hay bị 'Cần xem lại'). Web đọc bill (process-images, read-madon, ship-quocte) vẫn hỏng vì khoá OpenRouter 401.
  - Khi duyệt chị Tuyền: hỏi mã 'Người chi' trong Sheet (dòng cũ có TM, HA, Haroo; bot ghi tên in hoa không dấu).
  - Ảnh bill ThinkUp cũ "ai có link": Sếp bảo KHOAN GỠ (21/12).
  - Đợt 2 (màn web hai ngăn HKD|ThinkUp) chưa bắt đầu.
  - Chủ Zalo 67f13053761b9f45c60a; nhóm ThinkUp zgr-3361dfde128cfbd2a29d. Lùi: deleteWebhook + Vercel rollback + tắt tác vụ. Python máy này lỗi chứng chỉ khi gọi bill.toysuncle.art: dùng curl. Thư mục gốc còn main cũ + CLAUDE.md, docs/ chưa commit: xoá 2 thứ đó (đã có trong origin/main) rồi pull.
