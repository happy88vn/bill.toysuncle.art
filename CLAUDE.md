# Bill Tracker (bill.toysuncle.art): Next.js + Vercel + Neon + Google Drive + Google Sheet

Hướng dẫn cài: `DEPLOY.md`. Push nhánh `main` có thể làm Vercel cập nhật bản LIVE: hỏi Sếp trước khi push.

## Việc đang dở
- [Bot ghi sổ HKD + ThinkUp] Sếp chốt 21/12: MỌI thứ (ảnh, chữ) nhắn RIÊNG cho Bot Đơn Toys Uncle, 2 nhóm chỉ để báo. Thiết kế chốt: `docs/2026-12-21-so-hkd-design.md` (đọc trước); hướng dẫn cho mọi người: `docs/huong-dan-nhom-chi-phi.txt` (chỉ gửi khi bot chạy thật).
  - Đợt 1 (bot) XONG 21/12 tối ở worktree `E:/AI TOOL_TU_2026/TU_Bill_Collect/_wt_so_hkd` nhánh `so-hkd`: Codex sol soát ra 8 lỗi, Codex astra sửa 10 điểm; Claude kiểm lại 53/53 test, tsc, build đạt. CHƯA push, chưa thử thật (Zalo, Sheet, AI, Postgres).
  - LÊN THẬT, chỉ khi Sếp đồng ý: (1) env trên Vercel: ZALO_BOT_TOKEN (Studio_Hub/secrets/zalo_orderbot.json), ZALO_WEBHOOK_SECRET + CRON_SECRET (tự sinh), ZALO_OWNER_ID; máy không có vercel CLI, soạn file cho Sếp dán; (2) `prisma db push` sau khi xem SQL chỉ tạo BotEntry (DATABASE_URL ở TU_Bill_Collect/vercel-env.txt, không in); (3) dời CLAUDE.md + docs/ chưa commit ở thư mục gốc rồi merge `so-hkd` vào main, push; (4) setWebhook; chủ tag bot trong 2 nhóm (`nhóm hkd`, `nhóm thinkup`); (5) thử thật từng luồng, kiểm ảnh trên Drive không bị thừa quyền 'ai có link' từ thư mục cha; rồi mới gửi hướng dẫn cho chị Haroo, chị Tuyền. Lùi: deleteWebhook + Vercel rollback.
  - ĐÃ LÊN THẬT 21/12: push `so-hkd` vào origin/main, env đã dán, webhook nối (Zalo verify ok; sai mã 403, đúng mã 200, cron 200). Đối chiếu lần 1 (21/12): tin chữ ĐẠT (#1 HKD 100.000 'mua đèn hôm nay', Sheet khớp DB, ô tiền dạng số; S1a, ThinkUp không bị đụng). CHƯA thử: ảnh bill (+ quyền Drive), đăng ký 2 nhóm (AppConfig chưa có bot.group.*), xoá/sửa. Chờ Sếp trả lời: #1 thật hay thử; 'Người chi' ghi HAI như dòng cũ hay tên Zalo. Đạt hết mới gửi hướng dẫn cho chị Haroo, chị Tuyền, rồi xoá `TU_Bill_Collect/vercel-env-bot.txt`. Python máy này lỗi chứng chỉ khi gọi bill.toysuncle.art: dùng curl. Lùi: deleteWebhook + Vercel rollback. Thư mục gốc còn main cũ + CLAUDE.md, docs/ chưa commit: xoá 2 thứ đó (đã có trong origin/main) rồi pull.
  - Ảnh bill ThinkUp cũ "ai có link": Sếp bảo KHOAN GỠ (21/12).
  - Đợt 2 (màn web hai ngăn HKD|ThinkUp) chưa bắt đầu.
  - Chủ Zalo (ZALO_OWNER_ID): 67f13053761b9f45c60a. Nhóm ThinkUp: zgr-3361dfde128cfbd2a29d. Nhóm HKD: chưa có id (đăng ký bằng lệnh trong nhóm).
  - Đã thử thật: tin chữ và ảnh gửi riêng TỚI bot; trong nhóm chỉ tin @Bot tới. Service account đọc được Sheet HKD, chưa thử ghi. Chưa thử: người khác nhắn riêng bot.
  - Ảnh bill ThinkUp cũ trên Drive đang "ai có link đều xem": đã báo Sếp, chờ quyết.
