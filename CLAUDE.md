# Bill Tracker (bill.toysuncle.art): Next.js + Vercel + Neon + Google Drive + Google Sheet

Hướng dẫn cài: `DEPLOY.md`. Push nhánh `main` có thể làm Vercel cập nhật bản LIVE: hỏi Sếp trước khi push.

## Việc đang dở
- [Bot ghi sổ HKD + ThinkUp] Sếp chốt 21/12: MỌI thứ (ảnh, chữ) nhắn RIÊNG cho Bot Đơn Toys Uncle, 2 nhóm chỉ để báo. Thiết kế chốt: `docs/2026-12-21-so-hkd-design.md` (đọc trước); hướng dẫn cho mọi người: `docs/huong-dan-nhom-chi-phi.txt` (chỉ gửi khi bot chạy thật).
  - Đợt 1 (bot) XONG 21/12 tối ở worktree `E:/AI TOOL_TU_2026/TU_Bill_Collect/_wt_so_hkd` nhánh `so-hkd`: Codex sol soát ra 8 lỗi, Codex astra sửa 10 điểm; Claude kiểm lại 53/53 test, tsc, build đạt. CHƯA push, chưa thử thật (Zalo, Sheet, AI, Postgres).
  - LÊN THẬT, chỉ khi Sếp đồng ý: (1) env trên Vercel: ZALO_BOT_TOKEN (Studio_Hub/secrets/zalo_orderbot.json), ZALO_WEBHOOK_SECRET + CRON_SECRET (tự sinh), ZALO_OWNER_ID; máy không có vercel CLI, soạn file cho Sếp dán; (2) `prisma db push` sau khi xem SQL chỉ tạo BotEntry (DATABASE_URL ở TU_Bill_Collect/vercel-env.txt, không in); (3) dời CLAUDE.md + docs/ chưa commit ở thư mục gốc rồi merge `so-hkd` vào main, push; (4) setWebhook; chủ tag bot trong 2 nhóm (`nhóm hkd`, `nhóm thinkup`); (5) thử thật từng luồng, kiểm ảnh trên Drive không bị thừa quyền 'ai có link' từ thư mục cha; rồi mới gửi hướng dẫn cho chị Haroo, chị Tuyền. Lùi: deleteWebhook + Vercel rollback.
  - ĐANG LÊN THẬT (Sếp đồng ý 21/12): XONG `prisma db push` (chỉ thêm BotEntry); service account ghi được cả 2 Sheet; bot chưa có webhook, không ai polling. CHỜ Sếp dán `TU_Bill_Collect/vercel-env-bot.txt` (4 biến, đã soạn) vào Vercel. Sếp báo xong thì: ở worktree `git push origin so-hkd:main` (Vercel tự deploy) -> setWebhook `https://bill.toysuncle.art/api/zalo/webhook` (secret_token = ZALO_WEBHOOK_SECRET trong file đó) -> kiểm sai mã 403, đúng mã 200 -> bước (4) phần nhóm và (5). Sau đó xoá CLAUDE.md + docs/ chưa commit ở thư mục gốc (trùng bản trong nhánh) rồi pull.
  - Đợt 2 (màn web hai ngăn HKD|ThinkUp) chưa bắt đầu.
  - Chủ Zalo (ZALO_OWNER_ID): 67f13053761b9f45c60a. Nhóm ThinkUp: zgr-3361dfde128cfbd2a29d. Nhóm HKD: chưa có id (đăng ký bằng lệnh trong nhóm).
  - Đã thử thật: tin chữ và ảnh gửi riêng TỚI bot; trong nhóm chỉ tin @Bot tới. Service account đọc được Sheet HKD, chưa thử ghi. Chưa thử: người khác nhắn riêng bot.
  - Ảnh bill ThinkUp cũ trên Drive đang "ai có link đều xem": đã báo Sếp, chờ quyết.
