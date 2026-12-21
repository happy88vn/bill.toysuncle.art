import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapLineItems, parseAiJson, SYSTEM_PROMPT } from '../lib/bill-lines';
import { reconcile } from '../lib/bot/check';

// Don Shopee that 21/12: don gia niem yet 309.000 canh mon, x3 va x2, thuc tra 1.297.800.
const line = (name: string, qty: string) => ({
  NgayChi: '21/12/2026', DienGiai: name, SoTienGoc: '309000', NhanSoLuong: qty, SoLuongHang: qty,
  TongThanhToan: '1297800', LoaiTien: 'VND',
});

test('don gia x so luong: code tu nhan, phan bo dung ti le', () => {
  const mapped = mapLineItems([line('MAGENTA', '3'), line('CORAL ORANGE', '2')], { VND: 1 });
  assert.deepEqual(mapped.items.map(i => i.vnd), ['778680', '519120']);
  assert.deepEqual(mapped.items.map(i => i.donGia), ['259560', '259560']);
  const r = reconcile({ lines: mapped, second: { TongThanhToan: '1297800', Ngay: '21/12/2026' }, caption: '', today: '21/12/2026', rateSource: 'vietcombank' });
  assert.equal(r.amount, 1297800);
  assert.deepEqual(r.reasons, []);
});

test('khong co NhanSoLuong thi giu nhu cu (tien ca dong)', () => {
  const old = [{ SoTienGoc: '150000', SoLuongHang: '2', TongThanhToan: '', LoaiTien: 'VND' }];
  assert.equal(mapLineItems(old, { VND: 1 }).items[0].vnd, '150000');
});

test('khong giam gia, khong thay dong tong: tien dong = don gia x so luong', () => {
  const one = [{ SoTienGoc: '50000', NhanSoLuong: '4', SoLuongHang: '4', TongThanhToan: '', LoaiTien: 'VND' }];
  assert.equal(mapLineItems(one, { VND: 1 }).items[0].vnd, '200000');
});

test('prompt yeu cau NhanSoLuong', () => assert.match(SYSTEM_PROMPT, /"NhanSoLuong"/));

test('cuu object JSON bi chen loi giai thich', () => {
  const raw = 'Thành tiền là 1.297.800đ.\n\n{"TongThanhToan": "1297800", "Ngay": "21/12/2026"}';
  assert.equal(parseAiJson(raw, '').TongThanhToan, '1297800');
});

test('mang bi cat cut van bao loi, khong nhat bua mot phan', () => {
  assert.throws(() => parseAiJson('[{"SoTienGoc":"1"},{"SoTienGoc":"2"', 'length'));
});

const shopee = (ngay: string, code = '261221FT3EF6JD') => mapLineItems(
  [{ NgayChi: ngay, ChungTuMuaHang: code, SoTienGoc: '100000', TongThanhToan: '100000', LoaiTien: 'VND' }], { VND: 1 });
const check = (lines: ReturnType<typeof shopee>, second: object) =>
  reconcile({ lines, second: { TongThanhToan: '100000', ...second }, caption: '', today: '25/12/2026', rateSource: 'vietcombank' });

test('don Shopee khong in ngay: code lay tu ma don, khong bi can xem lai', () => {
  const lines = shopee('');
  assert.equal(lines.items[0].ngayChi, '21/12/2026');
  assert.equal(lines.items[0].phanBo, 'T12/2026');
  assert.deepEqual(check(lines, { Ngay: '', SoHoaDon: '261221FT3EF6JD' }).reasons, []);
  assert.deepEqual(check(lines, { Ngay: '' }).reasons, []);
});

test('bill co in ngay thi lay ngay in, khong lay theo ma don', () => {
  const lines = shopee('23/12/2026');
  assert.equal(lines.items[0].ngayChi, '23/12/2026');
  assert.deepEqual(check(lines, { Ngay: '23/12/2026' }).reasons, []);
  assert.deepEqual(check(lines, { Ngay: '' }).reasons, []);
});

test('ma khong phai don Shopee thi khong bia ngay', () => {
  for (const code of ['12345678901234', '991399FT3EF6JD', 'FT26355123456', '']) {
    assert.equal(shopee('', code).items[0].ngayChi, null, code);
  }
});
