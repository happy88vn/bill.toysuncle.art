import test from 'node:test';
import assert from 'node:assert/strict';

// Nạp route với các phụ thuộc giả trước khi chạy, không khởi tạo Prisma hoặc Google.
test('8. Web lưu dòng trước rồi mới báo lỗi dòng AI sai kiểu như main', async () => {
  const saved: any[] = [];
  const stub = (name: string, exports: object) => {
    require.cache[require.resolve(name)] = { loaded: true, exports } as NodeModule;
  };
  stub('../lib/prisma', { prisma: {
    extractedData: { create: async ({ data }: any) => { saved.push(data); return data; } },
    transaction: { update: async () => ({}) },
  } });
  stub('next-auth', { getServerSession: async () => ({}) });
  stub('../lib/auth', { authOptions: {} });
  stub('../lib/drive-files', { downloadDriveImage: async () => ({ base64: 'AA==', mime: 'image/jpeg' }) });
  const { POST } = require('../app/api/process-images/route');
  const content = JSON.stringify([
    { DienGiai: 'A', SoTienGoc: '100000', TongThanhToan: '150000' },
    { DienGiai: { toString: 1 }, SoTienGoc: '100000' },
  ]);
  const original = global.fetch;
  global.fetch = async url => String(url).includes('vietcombank')
    ? new Response('<ExrateList><Exrate CurrencyCode="USD" Transfer="25000"/></ExrateList>')
    : new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n');
  try {
    const result = await POST({ json: async () => ({ transactionId: 't', images: [{ driveLink: 'fake' }], recordIds: ['rec'] }) });
    assert.match(await result.text(), /error_image/);
    assert.deepEqual(saved.map(r => [r.recordId, r.dienGiai, r.vnd]), [['rec-1', 'A', '75000']]);
  } finally {
    global.fetch = original;
  }
});
