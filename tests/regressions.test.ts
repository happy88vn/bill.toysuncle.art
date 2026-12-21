import test from 'node:test';
import assert from 'node:assert/strict';
import { receive, sweep } from '../lib/bot/process';
import { appendValues, putValues } from '../lib/bot/external';
import { parseMoney, vnToday } from '../lib/bot/parse';
import { reconcile } from '../lib/bot/check';
import { mapLineItems } from '../lib/bill-lines';
import { SHEET_TAB } from '../lib/sheet-row';
import { world, update, OWNER, TU_ID, HKD_ID } from './fakes';

type World = ReturnType<typeof world>;
const photo = 'https://test.zdn.vn/bill';
const queue = (w: World, m: Parameters<typeof update>[1]) => receive(update(OWNER, m), w.deps);
const send = async (w: World, text: string) => (await queue(w, { text }))!();
const rows = (w: World) => [...w.chi(TU_ID), ...w.chi(HKD_ID)].filter(r => /^BOT/.test(r[17]));

test('1. Xoá đồng thời hai dòng liền kề, giữ đúng dòng tiếp theo', async () => {
  const w = world();
  for (const text of ['tup a 10k', 'tup b 20k', 'tup c 30k']) await send(w, text);
  await Promise.all([send(w, 'xoá 1'), send(w, 'xoá 2')]);
  assert.deepEqual(rows(w).map(r => r[17]), ['BOT3']);
});

test('2. Diễn giải Tổng cộng không phải chân S1a', async () => {
  const w = world();
  await send(w, 'thu Tổng cộng đơn A 100k');
  await send(w, 'thu Tổng cộng 200k');
  assert.deepEqual(w.s1a().slice(10, 12).map(r => r[2]), [100000, 200000]);
  assert.equal(w.s1a()[17][2], '=SUM(C11:C17)');
});

test('2. S1a chèn, ghi cả mã và SUM bằng một batch', async () => {
  const w = world();
  w.s1a()[16] = ['20/12/2026', 'cũ', 1];
  await send(w, 'thu đơn B 20k');
  assert.deepEqual(w.calls.filter(c => /^(POST|PUT) sheets/.test(c)),
    ['POST sheets.googleapis.com/v4/spreadsheets/hkd-sheet:batchUpdate ']);
  assert.equal(w.s1a()[17][25], 'BOT1');
  assert.equal(w.s1a()[18][2], '=SUM(C11:C18)');
});

test('3. Webhook sau ghi trước khi webhook đầu tải xong cùng ảnh', async () => {
  const w = world();
  const first = await queue(w, { photo, caption: 'hkd' });
  const second = await queue(w, { photo, caption: 'tup' });
  await second!();
  await first!();
  assert.deepEqual(rows(w).map(r => r[17]), ['BOT2']);
  assert.equal(w.store.entries[0].status, 'DUP');
});

test('4. Mất phản hồi sau khi thêm ở đích, không tính hai lần, thử lại giữ sửa tay', async () => {
  const w = world();
  await send(w, 'tup giấy 50k');
  rows(w)[0][4] = 'đã sửa tay';
  const fetch = w.deps.fetch;
  w.deps.fetch = async (url, init) => {
    const res = await fetch(url, init);
    if (String(url).includes(':append')) throw Error('mất phản hồi');
    return res;
  };
  await send(w, 'chuyển 1');
  assert.equal(rows(w).reduce((sum, r) => sum + Number(r[5]), 0), 50000);
  w.deps.fetch = fetch;
  w.later(4);
  await sweep(w.deps);
  assert.equal(rows(w).length, 1);
  assert.equal(w.chi(HKD_ID)[1][4], 'đã sửa tay');
  assert.equal(w.store.entries[0].book, 'HKD');
});

test('5. Hai câu trả lời không đổi sổ giữa lúc ghi', async () => {
  const w = world();
  await send(w, 'keo 50k');
  const one = await queue(w, { text: '1' });
  const two = await queue(w, { text: '2' });
  // Ép lần đọc danh sách thứ hai trả về muộn, sau khi lượt đầu đã ghi Sheet.
  let reads = 0;
  const list = w.store.list;
  w.store.list = async q => {
    const snapshot = await list(q);
    if (q.senderId === OWNER && q.status?.includes('ASK') && ++reads === 2) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return snapshot;
  };
  await Promise.all([one!(), two!()]);
  assert.equal(rows(w).length, 1);
  assert.equal(w.store.entries[0].book, 'HKD');
  assert.equal(w.chi(HKD_ID)[1][17], 'BOT1');
});

test('4. Ngắt sau xoá nguồn, lệnh xen giữa không huỷ bản đang chuyển', async () => {
  const w = world();
  await send(w, 'tup giấy 50k');
  rows(w)[0][4] = 'mô tả chủ sửa';
  const fetch = w.deps.fetch;
  w.deps.fetch = async (url, init) => {
    const res = await fetch(url, init);
    if (String(url).includes('tu-sheet:batchUpdate')) throw Error('ngắt sau xoá');
    return res;
  };
  await send(w, 'chuyển 1');
  assert.equal(rows(w).length, 0);
  w.deps.fetch = fetch;
  await send(w, 'xoá 1');
  assert.match(w.sent.at(-1)!.text, /đang chuyển/);
  w.later(4);
  await sweep(w.deps);
  assert.equal(w.store.entries[0].status, 'WRITTEN');
  assert.equal(rows(w).length, 1);
  assert.equal(w.chi(HKD_ID)[1][4], 'mô tả chủ sửa');
});

test('Khoá hết hạn không cho phép lượt cũ nhả khoá của lượt mới', async () => {
  const w = world();
  const take = (token: string) => w.store.lock('ledger', token, new Date(+w.deps.now() - 180000));
  assert.ok(await take('first'));
  assert.ok(!await take('second'));
  w.later(4);
  assert.ok(await take('second'));
  await w.store.unlock('ledger', 'first');
  assert.ok(!await take('third'));
});

test('6. Mất lượt chạy nền trước khi hỏi, cron hỏi đúng một lần', async () => {
  const w = world();
  await queue(w, { photo });
  for (let i = 0; i < 2; i++) { w.later(4); await sweep(w.deps); }
  assert.equal(w.sent.filter(m => m.text.includes('1 = chi HKD')).length, 1);
  assert.ok(w.calls.findIndex(c => c.includes('sendMessage')) < w.calls.findIndex(c => c.includes('openrouter')));
  await send(w, '2');
  assert.equal(rows(w).length, 1);
});

test('6. Hỏi lỗi thì tin kế tiếp của người khác kích hoạt hỏi lại', async () => {
  const w = world();
  const fetch = w.deps.fetch;
  w.deps.fetch = (url, init) => String(url).includes('sendMessage') ? Promise.reject(Error('offline')) : fetch(url, init);
  await send(w, 'giấy 30k');
  w.deps.fetch = fetch;
  w.later(4);
  await (await receive(update('khac', { text: 'alo' }), w.deps))!();
  assert.equal(w.said('chat-' + OWNER).filter(t => t.includes('1 = chi HKD')).length, 1);
});

test('7. Không biến tiền âm thành dương', () => {
  for (const text of ['-50k', 'phí −50k', 'trả - 1tr']) assert.equal(parseMoney(text).kind, 'ambiguous');
});

test('7. Đối soát ngày mọi dòng và lần đọc độc lập', () => {
  const w = world();
  for (const [other, second] of [['19/12/2026', '20/12/2026'], ['20/12/2026', '19/12/2026'],
    ['25/12/2026', '20/12/2026']]) {
    const lines = mapLineItems([...w.ai.lines, { NgayChi: other, SoTienGoc: '0' }], {});
    const r = reconcile({ lines, second: { ...w.ai.second, Ngay: second }, caption: '', today: '21/12/2026', rateSource: 'vcb' });
    assert.match(r.reasons.join(' '), /ngày/i);
  }
});

test('7b. Không thấy ngày thì lấy ngày gửi, không bắt xem lại', async () => {
  const w = world();
  w.ai.lines.forEach((l: any) => { l.NgayChi = ''; l.NgayNhanHang = ''; l.PhanBo = ''; l.ChungTuMuaHang = ''; });
  w.ai.second.Ngay = '';
  const sent = vnToday(w.deps.now());
  await (await queue(w, { photo, caption: 'tup' }))!();
  const row = rows(w)[0];
  assert.equal(row[0], sent);
  assert.equal(row[1], `T${sent.slice(3)}`);
  assert.equal(row[16], 'Chờ duyệt');
});

test('9. Bổ sung giải thích sau ghi theo mã, không đè ô sửa tay, không nhân đôi khi thử lại', async () => {
  const w = world();
  await (await queue(w, { photo, caption: 'tup' }))!();
  const row = rows(w)[0];
  row[4] = 'đã sửa';
  const before = [...row];
  w.chi(TU_ID).splice(2, 0, ['chèn tay']);
  w.later(2);
  await send(w, 'dùng cho xưởng 257200đ');
  before[4] += ' (dùng cho xưởng 257200đ)';
  assert.deepEqual(row, before);
  w.store.entries[1].status = 'NEW';
  w.later(4);
  await sweep(w.deps);
  assert.deepEqual(row, before);
  assert.equal(rows(w).length, 1);
});

test('10. Append theo bảng trong range, bỏ dữ liệu ngoài range', async () => {
  const w = world();
  const grid = w.chi(TU_ID);
  grid.push([], [], ['ngoài']);
  await appendValues(w.deps, TU_ID, SHEET_TAB + '!B1:C2', [['mới']], 'RAW');
  assert.equal(grid[2][1], 'mới');
  assert.equal(grid[4][0], 'ngoài');
  await appendValues(w.deps, TU_ID, SHEET_TAB + '!B1:C1', [['tiếp']], 'RAW');
  assert.equal(grid[3][1], 'tiếp');
});

test('10. USER_ENTERED theo locale, RAW trên ThinkUp giữ nguyên cả hai ngày', async () => {
  const w = world();
  await putValues(w.deps, HKD_ID, 'S1a!D1:E1', [['05/12/2026', "'05/12/2026"]], 'USER_ENTERED');
  assert.equal(w.s1a()[0][3], Date.UTC(2026, 4, 12) / 86400000 + 25569);
  assert.equal(w.s1a()[0][4], '05/12/2026');
  w.locales[HKD_ID] = 'vi_VN';
  await putValues(w.deps, HKD_ID, 'S1a!D2', [['05/12/2026']], 'USER_ENTERED');
  assert.equal(w.s1a()[1][3], Date.UTC(2026, 11, 5) / 86400000 + 25569);
  w.ai.lines[0].NgayChi = '05/12/2026';
  w.ai.lines[0].NgayNhanHang = '06/12/2026';
  w.ai.second.Ngay = '05/12/2026';
  await (await queue(w, { photo, caption: 'tup' }))!();
  assert.equal(rows(w)[0][0], '05/12/2026');
  assert.equal(rows(w)[0][10], '06/12/2026');
  assert.ok(w.calls.some(c => c.includes('tu-sheet/') && c.endsWith(':append RAW')));
});

test('10. Ghi ThinkUp theo bảng A:S, không bám vào bảng phụ ở Z', async () => {
  const w = world();
  await putValues(w.deps, TU_ID, SHEET_TAB + '!Z9', [['ghi chú']], 'RAW');
  await send(w, 'tup 05/12 giấy 50k');
  assert.equal(w.chi(TU_ID)[2][17], 'BOT1');
  assert.equal(w.chi(TU_ID)[8][25], 'ghi chú');
});

test('9. Chỉ gắn ghi chú vào ảnh mới của đúng người, giữ nguyên tiền và SUM S1a', async () => {
  const w = world();
  await (await queue(w, { photo, caption: 'tup' }))!();
  w.ai.lines[0].TongThanhToan = w.ai.second.TongThanhToan = '200000';
  await (await queue(w, { photo: photo + '2', caption: 'thu bán hàng' }))!();
  await w.store.setConfig('bot.user.khac', JSON.stringify({ ok: true, name: 'Khác' }));
  await (await receive(update('khac', { text: 'của người khác' }), w.deps))!();
  await send(w, 'đợt hai');
  assert.equal(w.chi(TU_ID)[2][4], 'Ổ cắm WIFI');
  assert.deepEqual(w.s1a()[10].slice(1, 3), ['bán hàng (đợt hai)', 200000]);
  assert.equal(w.s1a()[17][2], '=SUM(C11:C17)');
});
