// Xuyen suot: payload webhook -> xu ly -> cac loi goi Sheets/Drive/Zalo/AI gia.
import test from 'node:test';
import assert from 'node:assert/strict';
import { receive, sweep } from '../lib/bot/process';
import { world, update, OWNER, TU_ID, HKD_ID } from './fakes';

type W = ReturnType<typeof world>;
const send = async (w: W, from: string, m: Parameters<typeof update>[1]) => {
  const run = await receive(update(from, m), w.deps);
  if (run) await run();
};
const approve = async (w: W, who = 'tuyen', name = 'Tuyền') => {
  await send(w, who, { text: name });
  await send(w, OWNER, { text: `duyệt ${w.store.entries.length}` });
};
const PHOTO = 'https://photo-stal-1.zdn.vn/bill1.jpg';
const PHOTO2 = 'https://photo-stal-1.zdn.vn/bill2.jpg';
const last = (a: string[]) => a[a.length - 1];
const TUP_GROUP = 'zgr-3361dfde128cfbd2a29d';

test('anh -> hoi so ngay -> tra 2 -> ghi ThinkUp, khong mo quyen Drive, bao nhom', async () => {
  const w = world();
  await approve(w);
  const from = w.calls.length;
  await send(w, 'tuyen', { photo: PHOTO });
  const mine = w.calls.slice(from);
  assert.ok(mine.findIndex(c => c.includes('sendMessage')) < mine.findIndex(c => c.includes('openrouter')), 'hoi so truoc khi AI doc');
  assert.match(last(w.said('chat-tuyen')), /1 = chi HKD, 2 = chi ThinkUp/);
  assert.doesNotMatch(last(w.said('chat-tuyen')), /3 = /);
  assert.equal(w.chi(TU_ID).length, 2, 'chua ghi truoc khi chon so');
  await send(w, 'tuyen', { text: '2' });
  const row = w.chi(TU_ID)[2];
  assert.equal(row[0], '20/12/2026');
  assert.equal(row[1], 'T12/2026');
  assert.equal(row[4], 'Ổ cắm WIFI');
  assert.equal(row[5], 257200);
  assert.equal(row[12], 'TUYEN');
  assert.equal(row[15], 'https://drive.google.com/file/d/file1/view');
  assert.equal(row[16], 'Chờ duyệt');
  assert.equal(row[17], 'BOT3');
  assert.deepEqual(w.chi(TU_ID)[1].slice(0, 2), ['cũ', 'cũ']);
  assert.ok(!w.calls.some(c => c.includes('permissions')));
  assert.deepEqual(w.ai.models.sort(), ['cheap', 'model']);
  assert.ok(w.said(TUP_GROUP).some(t => t.startsWith('[ThinkUp] #3 Tuyền, 20/12, Shopee, 257.200đ\nhttps://docs.google.com/spreadsheets/d/')));
});

test('tien to hkd: ghi thang, tao tab HKD kem cot T, ngay va so ghi RAW', async () => {
  const w = world();
  await approve(w);
  await send(w, OWNER, { text: '@Bot Đơn Toys Uncle nhóm hkd', group: 'zgr-hkd' });
  await send(w, 'tuyen', { text: 'hkd 05/12 keo dán 50k' });
  const grid = w.chi(HKD_ID);
  assert.equal(grid[0][0], 'Ngày chi');
  assert.equal(grid[0][19], 'Có hoá đơn');
  assert.equal(grid[1][0], '05/12/2026');
  assert.equal(grid[1][2], 'Không có');
  assert.equal(grid[1][4], 'keo dán');
  assert.strictEqual(grid[1][5], 50000);
  assert.ok(w.calls.some(c => /hkd-sheet\/values\/DuLieuChiPhiTongQuat!A:S:append RAW$/.test(c)));
  assert.ok(w.said('zgr-hkd').some(t => t.startsWith('[HKD] #3 Tuyền, 05/12, keo dán, 50.000đ\nhttps://docs.google.com/spreadsheets/d/')));
  assert.ok(!w.calls.some(c => c.includes('openrouter')), 'chu khong dung AI');
});

test('tin gui lai khong ghi doi', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { text: 'tup keo 50k', id: 'same' });
  await send(w, 'tuyen', { text: 'tup keo 50k', id: 'same' });
  assert.equal(w.chi(TU_ID).length, 3);
});

test('nguoi la khong ghi duoc, chu duoc bao ma duyet; nguoi thuong khong duyet duoc', async () => {
  const w = world();
  await send(w, 'la', { text: 'tup keo 50k' });
  await send(w, 'la', { photo: PHOTO });
  await send(w, 'la', { text: 'duyệt 1' });
  await send(w, 'la', { text: '2' });
  assert.equal(w.chi(TU_ID).length, 2);
  assert.equal(w.uploads.length, 0);
  assert.match(last(w.said('chat-la')), /chờ chủ duyệt/i);
  assert.equal(w.said(OWNER).filter(t => /duyệt 1/.test(t)).length, 1);
});

test('hai lan doc tong lech -> van ghi, Can xem lai va noi ro', async () => {
  const w = world();
  await approve(w);
  w.ai.second.TongThanhToan = '275200';
  await send(w, 'tuyen', { photo: PHOTO, caption: 'tup' });
  assert.match(w.chi(TU_ID)[2][16], /^Cần xem lại.*hai lần đọc/);
  assert.match(last(w.said('chat-tuyen')), /Cần xem lại/);
});

test('anh trung y het -> khong ghi dong moi', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { photo: PHOTO, caption: 'tup' });
  await send(w, 'tuyen', { photo: PHOTO, caption: 'hkd' });
  assert.equal(w.chi(TU_ID).length, 3);
  assert.equal(w.chi(HKD_ID).length, 0);
  assert.match(last(w.said('chat-tuyen')), /đã có ở #3/);
});

test('(1) chu trong 3 phut sau anh gan vao anh, ke ca co so tien, khong thanh khoan moi', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { photo: PHOTO });
  w.later(1);
  await send(w, 'tuyen', { text: 'tiền nhựa 500k' });
  await send(w, 'tuyen', { text: '2' });
  assert.equal(w.chi(TU_ID).length, 3);
  assert.equal(w.chi(TU_ID)[2][4], 'Ổ cắm WIFI (tiền nhựa 500k)');
  assert.match(w.chi(TU_ID)[2][16], /chữ kèm/);
  w.later(5);
  await send(w, 'tuyen', { text: 'tup ship 30k' });
  assert.equal(w.chi(TU_ID).length, 4, 'qua 3 phut thi la khoan moi');
});

test('(2) thu tu: lenh, roi tra loi 1/2 khi dang hoi, roi giai thich; hoi mot lan', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { text: '1' });
  assert.equal(w.chi(HKD_ID).length, 0);
  assert.match(last(w.said('chat-tuyen')), /không hiểu|chưa hiểu/i);
  await send(w, 'tuyen', { photo: PHOTO });
  w.ai.lines = [{ NgayChi: '10/12/2026', DienGiai: 'Keo', SoTienGoc: '10000', TongThanhToan: '10000' }];
  w.ai.second = { TongThanhToan: '10000', NoiBan: 'Tiệm' };
  await send(w, 'tuyen', { photo: PHOTO2 });
  assert.equal(w.said('chat-tuyen').filter(t => t.includes('1 = chi HKD')).length, 1);
  await send(w, 'tuyen', { text: '1' });
  assert.equal(w.chi(HKD_ID).length, 3);
  assert.equal(w.chi(HKD_ID)[2][4], 'Keo', 'tra loi 1 khong bi coi la giai thich');
});

test('(3) da ghi thi khong them lai dong chu da xoa; ket WRITING thi tim ma truoc khi them', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { text: 'tup keo 50k' });
  const e = w.store.entries[w.store.entries.length - 1];
  assert.equal(e.status, 'WRITTEN');
  w.chi(TU_ID).splice(2, 1);
  w.later(10);
  await sweep(w.deps);
  assert.equal(w.chi(TU_ID).length, 2);
  await send(w, 'tuyen', { text: 'tup bìa 70k' });
  const stuck = w.store.entries[w.store.entries.length - 1];
  stuck.status = 'WRITING';
  w.later(10);
  await sweep(w.deps);
  assert.equal(w.chi(TU_ID).length, 3, 'dong da co ma thi khong them');
  assert.equal(stuck.status, 'WRITTEN');
});

test('(4) sua chi ghi o so tien va trang thai; giu o chu sua tay; nguoi khac khong sua duoc; chuyen, xoa', async () => {
  const w = world();
  await approve(w);
  await approve(w, 'haroo', 'Haroo');
  await send(w, 'tuyen', { text: 'tup keo 50k' });
  const id = w.store.entries.length;
  w.chi(TU_ID).splice(1, 0, ['chèn tay']);
  const row = w.chi(TU_ID)[3];
  row[4] = 'keo chủ đã sửa';
  row[16] = 'Cần xem lại: gì đó';
  await send(w, 'haroo', { text: `sửa ${id} 10k` });
  assert.equal(row[5], 50000);
  const before = [...row];
  await send(w, 'tuyen', { text: `sửa ${id} 60k` });
  before[5] = 60000; before[16] = 'Chờ duyệt';
  assert.deepEqual(w.chi(TU_ID)[3], before);
  await send(w, OWNER, { text: `chuyển ${id}` });
  assert.equal(w.chi(TU_ID).length, 3);
  assert.equal(w.chi(HKD_ID)[1][4], 'keo chủ đã sửa');
  assert.equal(w.chi(HKD_ID)[1][5], 60000);
  assert.equal(w.chi(HKD_ID)[1][0], '21/12/2026');
  assert.equal(w.chi(HKD_ID)[1][17], `BOT${id}`);
  await send(w, 'tuyen', { text: `xoá ${id}` });
  assert.equal(w.chi(HKD_ID).length, 1);
  assert.equal(w.store.entries[id - 1].status, 'VOID');
  assert.equal(w.chi(TU_ID)[1][0], 'chèn tay');
});

test('(4) bill nhieu dong: ma BOT<id>-n, tu choi sua tien, xoa het cac dong', async () => {
  const w = world();
  await approve(w);
  w.ai.lines = [
    { NgayChi: '20/12/2026', DienGiai: 'A', SoTienGoc: '200000', TongThanhToan: '257200' },
    { NgayChi: '20/12/2026', DienGiai: 'B', SoTienGoc: '95000', TongThanhToan: '257200' },
  ];
  await send(w, 'tuyen', { photo: PHOTO, caption: 'tup' });
  assert.deepEqual(w.chi(TU_ID).slice(2).map(r => r[17]), ['BOT3-1', 'BOT3-2']);
  assert.equal(w.chi(TU_ID)[2][5] + w.chi(TU_ID)[3][5], 257200);
  await send(w, 'tuyen', { text: 'sửa 3 60k' });
  assert.match(last(w.said('chat-tuyen')), /trên Sheet/);
  assert.equal(w.chi(TU_ID)[2][5] + w.chi(TU_ID)[3][5], 257200);
  await send(w, 'tuyen', { text: 'xoá 3' });
  assert.equal(w.chi(TU_ID).length, 2);
});

test('(5) ngay hom nay theo gio Viet Nam', async () => {
  const w = world();
  await approve(w);
  w.later(15 * 60); // 18:00 UTC = 01:00 ngay 22 gio VN
  await send(w, 'tuyen', { text: 'tup keo 50k' });
  assert.equal(w.chi(TU_ID)[2][0], '22/12/2026');
});

test('(6) S1a het cho thi chen truoc Tong cong, dat lai cong thuc SUM va doc lai', async () => {
  const w = world();
  for (let i = 11; i <= 17; i++) w.s1a()[i - 1] = ['01/12/2026', `đơn ${i}`, 1000];
  await send(w, OWNER, { text: 'thu đơn chị Lan 1tr2' });
  const g = w.s1a();
  assert.deepEqual(g[17].slice(0, 3), ['21/12/2026', 'đơn chị Lan', 1200000]);
  assert.equal(g[17][25], 'BOT1');
  assert.equal(g[18][1], 'Tổng cộng');
  assert.equal(g[18][2], '=SUM(C11:C18)');
  assert.equal(g[21][2], 'NGƯỜI ĐẠI DIỆN');
  assert.ok(w.calls.some(c => /hkd-sheet:batchUpdate $/.test(c)));
});

test('(6) cong thuc SUM khong dat duoc thi bao chu, khong ghi dong thu hai', async () => {
  const w = world();
  w.fail.formula = true;
  await send(w, OWNER, { text: 'thu đơn C 100k' });
  assert.match(last(w.said(`chat-${OWNER}`)), /công thức/);
  w.later(4);
  await sweep(w.deps);
  assert.equal(w.s1a().filter(r => r[2] === 100000).length, 1);
});

test('nguoi thuong khong ghi doanh thu; S1a lech mau thi khong ghi va bao chu', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { text: 'thu đơn A 100k' });
  assert.equal(w.s1a()[10]?.[2] ?? '', '');
  w.s1a()[8] = ['Khác'];
  await send(w, OWNER, { text: 'thu đơn B 100k' });
  for (let i = 0; i < 2; i++) { w.later(4); await sweep(w.deps); }
  assert.equal(w.s1a()[10]?.[2] ?? '', '');
  assert.ok(w.said(`chat-${OWNER}`).some(t => /S1a lệch mẫu/.test(t)));
  assert.ok(w.said(`chat-${OWNER}`).some(t => /3 lần/.test(t)));
});

test('Sheets loi: tin cua nguoi khac lam lai muc ket, khong ghi doi', async () => {
  const w = world();
  await approve(w);
  w.fail.sheets = true;
  await send(w, 'tuyen', { text: 'tup keo 50k' });
  assert.match(last(w.said('chat-tuyen')), /chưa ghi được #3/i);
  w.fail.sheets = false;
  w.later(4);
  await send(w, 'nguoi-la', { text: 'alo' });
  w.later(4);
  await sweep(w.deps);
  assert.equal(w.chi(TU_ID).length, 3);
});

test('nghi trung: cung so, cung tong, lech ngay <= 3, nguoi khac gui', async () => {
  const w = world();
  await approve(w);
  await approve(w, 'haroo', 'Haroo');
  await send(w, 'tuyen', { text: 'tup 18/12 nhựa 500k' });
  await send(w, 'haroo', { text: 'tup 20/12 chuyển khoản 500k' });
  assert.equal(w.chi(TU_ID)[2][16], 'Chờ duyệt');
  assert.match(w.chi(TU_ID)[3][16], /Cần xem lại.*#5/);
});

test('khong luu duoc anh (host la hoac Drive loi) thi bao gui lai va bao chu', async () => {
  const w = world();
  await approve(w);
  await send(w, 'tuyen', { photo: 'https://evil.example.com/x.jpg' });
  assert.ok(!w.calls.some(c => c.includes('evil')));
  assert.match(last(w.said('chat-tuyen')), /gửi lại/);
  w.fail.drive = true;
  await send(w, 'tuyen', { photo: PHOTO });
  assert.match(last(w.said('chat-tuyen')), /gửi lại/);
  assert.equal(w.said(OWNER).filter(t => /ảnh/.test(t)).length, 2);
});

test('(4) bill nhieu dong CHUA ghi cung tu choi sua tien', async () => {
  const w = world();
  await approve(w);
  w.ai.lines = [
    { NgayChi: '20/12/2026', DienGiai: 'A', SoTienGoc: '200000', TongThanhToan: '257200' },
    { NgayChi: '20/12/2026', DienGiai: 'B', SoTienGoc: '95000', TongThanhToan: '257200' },
  ];
  await send(w, 'tuyen', { photo: PHOTO });
  await send(w, 'tuyen', { text: 'sửa 3 60k' });
  assert.match(last(w.said('chat-tuyen')), /trên Sheet/);
  assert.equal(w.store.entries[2].amount, 257200);
});

test('hai anh y het den cung luc chi ghi mot lan', async () => {
  const w = world();
  await approve(w);
  const a = await receive(update('tuyen', { photo: PHOTO, caption: 'tup' }), w.deps);
  const b = await receive(update('tuyen', { photo: PHOTO, caption: 'tup' }), w.deps);
  await Promise.all([a!(), b!()]);
  assert.equal(w.chi(TU_ID).length, 3);
});
