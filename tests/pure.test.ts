import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, parseText, parseCommand, formatVnd, reportLine, vnToday } from '../lib/bot/parse';
import { reconcile, scaleAmounts } from '../lib/bot/check';
import { findS1aLayout, planS1aRow, sumFormula, yearRevenue } from '../lib/bot/s1a';
import { mapLineItems } from '../lib/bill-lines';
import { s1aGrid } from './s1a-grid';

const TODAY = '21/12/2026';

test('parseMoney nhan cac cach ghi tien', () => {
  const cases: [string, number][] = [
    ['keo dán 50k', 50000], ['1.350k', 1350000], ['nhựa 1tr25', 1250000], ['1.250.000', 1250000],
    ['1250000đ', 1250000], ['1,5tr', 1500000], ['1tr250k', 1250000], ['2 cuộn nhựa 500k', 500000],
    ['máy in 3d PLA 1kg 300k', 300000], ['ship 25.000đ', 25000], ['50 nghìn', 50000],
  ];
  for (const [text, amount] of cases) {
    const m = parseMoney(text);
    assert.equal(m.kind, 'ok', text);
    assert.equal(m.kind === 'ok' && m.amount, amount, text);
  }
});

test('parseMoney tu choi so mo ho, khong doan', () => {
  for (const text of ['50-60k', 'tầm 50k', 'khoảng 1tr', 'dưới 200k', 'trên 1tr', '50k với 20k', '50k đến 60k']) {
    assert.equal(parseMoney(text).kind, 'ambiguous', text);
  }
  for (const text of ['keo dán 50', 'tiền nhựa in đợt 2', 'Tuyền', 'in 3d', 'nhựa 1.75mm']) {
    assert.equal(parseMoney(text).kind, 'none', text);
  }
  assert.deepEqual(parseMoney('keo dán 50'), { kind: 'none', bare: true });
});

test('parseText: tien to so, ngay, noi dung', () => {
  const a = parseText('hkd 20/12 keo dán 50k', TODAY);
  assert.equal(a.book, 'HKD');
  assert.equal(a.date, '20/12/2026');
  assert.equal(a.desc, 'keo dán');
  assert.deepEqual(a.money, { kind: 'ok', amount: 50000 });
  const b = parseText('keo dán 50k', TODAY);
  assert.equal(b.book, null);
  assert.equal(b.date, TODAY);
  assert.equal(b.dateExplicit, false);
  assert.equal(parseText('tup ship 30k', TODAY).book, 'TU');
  // 'tu' de nham voi tu, tủ: khong phai tien to
  assert.equal(parseText('tu gỗ 30k', TODAY).book, null);
  assert.equal(parseText('thu đơn chị Lan 1tr2', TODAY).book, 'THU');
  // ngay lon hon hom nay = nam ngoai
  assert.equal(parseText('30/12 keo 50k', '05/01/2027').date, '30/12/2026');
  // ngay khong ton tai -> khong doan
  assert.equal(parseText('31/02 keo 50k', TODAY).money.kind, 'ambiguous');
});

test('parseCommand', () => {
  assert.deepEqual(parseCommand('sửa 17 60k'), { cmd: 'edit', id: 17, amount: 60000 });
  assert.deepEqual(parseCommand('Sửa #17 60'), { cmd: 'edit', id: 17, amount: null });
  assert.deepEqual(parseCommand('xoá 17'), { cmd: 'delete', id: 17 });
  assert.deepEqual(parseCommand('xóa 17'), { cmd: 'delete', id: 17 });
  assert.deepEqual(parseCommand('chuyển 17'), { cmd: 'move', id: 17 });
  assert.deepEqual(parseCommand('duyệt 5'), { cmd: 'approve', id: 5 });
  assert.deepEqual(parseCommand('2'), { cmd: 'book', book: 'TU' });
  assert.deepEqual(parseCommand('hkd'), { cmd: 'book', book: 'HKD' });
  assert.deepEqual(parseCommand('3'), { cmd: 'book', book: 'THU' });
  assert.equal(parseCommand('keo dán 50k'), null);
  assert.deepEqual(parseCommand('tup'), { cmd: 'book', book: 'TU' });
  assert.equal(parseCommand('tu'), null);
});

test('dinh dang tin bao va ngay Viet Nam', () => {
  assert.equal(formatVnd(257200), '257.200đ');
  assert.equal(reportLine('HKD', 17, 'Tuyền', '15/01/2027', 'Shopee', 257200), '[HKD] #17 Tuyền, 15/01, Shopee, 257.200đ');
  assert.equal(vnToday(new Date('2026-12-20T18:00:00Z')), '21/12/2026');
});

const read = (items: any[], tong: string, extra: any = {}) => ({
  lines: mapLineItems(items, { VND: 1, CNY: 3500 }),
  second: { TongThanhToan: tong, LoaiTien: 'VND', NoiBan: 'Shopee', Ngay: '20/12/2026', ...extra },
});
const shopee = [{ NgayChi: '20/12/2026', DienGiai: 'Ổ cắm', SoTienGoc: '295000', TongThanhToan: '257200', SoLuongHang: '1', LoaiTien: 'VND' }];

test('doi soat: bill Shopee giam gia hop le thi dat', () => {
  const r = reconcile({ ...read(shopee, '257200'), caption: '', today: TODAY, rateSource: 'vietcombank' });
  assert.deepEqual(r.reasons, []);
  assert.equal(r.amount, 257200);
  assert.equal(r.date, '20/12/2026');
  assert.equal(r.seller, 'Shopee');
});

test('doi soat: moi chot truot deu co ly do', () => {
  const run = (items: any[], tong: string, extra: any = {}, caption = '', rateSource = 'vietcombank') =>
    reconcile({ ...read(items, tong, extra), caption, today: TODAY, rateSource }).reasons.join('; ');
  assert.match(run(shopee, '275200'), /hai lần đọc/);
  assert.match(run(shopee, '257200', {}, 'tiền ổ cắm 200k'), /chữ kèm/);
  assert.match(run([{ ...shopee[0], NgayChi: '01/09/2026' }], '257200'), /60 ngày/);
  assert.match(run([{ ...shopee[0], NgayChi: '25/12/2026' }], '257200'), /tương lai/);
  assert.match(run([{ ...shopee[0], NgayChi: '' }], '257200'), /không đọc được ngày/);
  assert.match(run([{ ...shopee[0], LoaiTien: 'CNY', SoTienGoc: '44', TongThanhToan: '' }], '44', { LoaiTien: 'CNY' }), /ngoại tệ/);
  // ti le ngoai 0,2-2: web lang le dung gia niem yet, bot phai bao
  assert.match(run([{ ...shopee[0], SoTienGoc: '2000000' }], '257200'), /tỉ lệ/);
  assert.match(run([{ ...shopee[0], LoaiTien: 'CNY' }], '257200', { LoaiTien: 'CNY' }, '', 'fallback'), /tỷ giá dự phòng/);
  assert.match(run([{ ...shopee[0], SoTienGoc: '0', TongThanhToan: '' }], '0'), /tổng/);
  // khong co dong tong: cac dong phai khop lan doc thu hai, lech <= 1000
  const two = [{ NgayChi: '20/12/2026', SoTienGoc: '100000' }, { NgayChi: '20/12/2026', SoTienGoc: '50000' }];
  assert.equal(run(two, '150900'), '');
  assert.match(run(two, '152000'), /cộng không khớp/);
});

test('mapLineItems giu dung cach web: phan bo giam gia, dong cuoi lay phan du', () => {
  const items = ['150000', '150000', '60000', '50000'].map(v => ({ SoTienGoc: v, TongThanhToan: '340300', NgayChi: '20/12/2026' }));
  const out = mapLineItems(items, { VND: 1 });
  assert.deepEqual(out.items.map(i => i.vnd), ['124500', '124500', '49800', '41500']);
  assert.equal(out.items[0].phanBo, 'T12/2026');
  assert.equal(out.items[0].soTienGoc, null);
  assert.equal(out.items[0].chungTuChi, 'Không có');
  assert.equal(out.items[0].maChiPhi, 'NY');
  assert.equal(out.items[0].phanLoai, 'SX');
});

test('scaleAmounts chia lai dung tong', () => {
  assert.deepEqual(scaleAmounts([100000, 50000], 120000), [80000, 40000]);
  assert.deepEqual(scaleAmounts([0, 0], 100), [0, 100]);
  assert.deepEqual(scaleAmounts([7], 60000), [60000]);
});

test('S1a: tim Tong cong, ghi vao dong trong, het cho thi chen', () => {
  const g = s1aGrid();
  assert.deepEqual(findS1aLayout(g), { totalRow: 18 });
  assert.deepEqual(planS1aRow(g), { row: 11, insert: false, totalRow: 18 });
  g[10] = ['01/12/2026', 'a', 100];
  assert.deepEqual(planS1aRow(g), { row: 12, insert: false, totalRow: 18 });
  g[16] = ['02/12/2026', 'b', 200];
  assert.deepEqual(planS1aRow(g), { row: 18, insert: true, totalRow: 19 });
  assert.equal(sumFormula(19), '=SUM(C11:C18)');
  assert.equal(yearRevenue(g, '2026'), 300);
});

test('S1a: lech tieu de hoac mat Tong cong thi dung', () => {
  const g = s1aGrid();
  g[8] = ['Ngày tháng', 'Diễn giải khác', 'Số tiền'];
  assert.throws(() => findS1aLayout(g), /S1a/);
  const h = s1aGrid();
  h[17] = [];
  assert.throws(() => findS1aLayout(h), /Tổng cộng/);
});

test('doi soat: hai lan doc lech vai tram dong van la khong khop', () => {
  const r = reconcile({ ...read(shopee, '257700'), caption: '', today: TODAY, rateSource: 'vietcombank' });
  assert.match(r.reasons.join('; '), /hai lần đọc/);
});
