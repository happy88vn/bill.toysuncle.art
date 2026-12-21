# Bill Tracker (bill.toysuncle.art): Next.js + Vercel + Neon + Google Drive + Google Sheet

Hướng dẫn cài: `DEPLOY.md`. Push nhánh `main` có thể làm Vercel cập nhật bản LIVE: hỏi Sếp trước khi push.

## Việc đang dở
- [Bot ghi sổ HKD + ThinkUp] Sếp chốt 21/12: MỌI thứ (ảnh, chữ) nhắn RIÊNG cho Bot Đơn Toys Uncle, 2 nhóm chỉ để báo. Thiết kế chốt: `docs/2026-12-21-so-hkd-design.md` (đọc trước); hướng dẫn cho mọi người: `docs/huong-dan-nhom-chi-phi.txt` (chỉ gửi khi bot chạy thật).
  - Đợt 1 (bot): BUILD XONG trên nhánh `so-hkd` (test `npx tsx --test tests/*.test.ts` 35/35, tsc, prisma validate, build đạt), CHƯA push, chưa thử với Sheet/Drive/Zalo/AI thật. Mã ở `lib/bot/`, `app/api/zalo/`. Đợt 2 (màn web hai ngăn) chưa bắt đầu.
  - Trước khi đưa lên (hỏi Sếp): env `ZALO_BOT_TOKEN`, `ZALO_WEBHOOK_SECRET`, `ZALO_OWNER_ID`, `CRON_SECRET` (tuỳ chọn `OPENROUTER_MODEL_CHECK`, `HKD_NGUONG_BAO`); xem lệnh SQL chỉ tạo bảng `BotEntry` rồi mới `npx prisma db push`; merge (thư mục gốc đang có `docs/` + `CLAUDE.md` chưa commit sẽ chặn merge); `setWebhook`; đăng ký nhóm HKD; thử thật S1a, chat_id riêng của chủ, thời gian AI đọc trong 60 giây.
  - Chưa làm: chữ giải thích đến sau khi ảnh đã ghi thì không thêm vào Sheet; bot không ghi `ChungTuMuaHang_Log`.
  - Chủ Zalo (ZALO_OWNER_ID): 67f13053761b9f45c60a. Nhóm ThinkUp: zgr-3361dfde128cfbd2a29d. Nhóm HKD: chưa có id (đăng ký bằng lệnh trong nhóm).
  - Đã thử thật: tin chữ và ảnh gửi riêng TỚI bot; trong nhóm chỉ tin @Bot tới. Service account đọc được Sheet HKD, chưa thử ghi. Chưa thử: người khác nhắn riêng bot.
  - Ảnh bill ThinkUp cũ trên Drive đang "ai có link đều xem": đã báo Sếp, chờ quyết.
