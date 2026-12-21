// Cong vao: ma bi mat cua webhook/cron, middleware chi mo dung hai duong nay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POST } from '../app/api/zalo/webhook/route';
import { GET } from '../app/api/zalo/cron/route';

const post = (secret?: string) => POST(new Request('http://x/api/zalo/webhook', {
  method: 'POST', body: '{}', headers: secret ? { 'X-Bot-Api-Secret-Token': secret } : {},
}));

test('webhook: thieu env hoac sai ma thi 403, dung ma thi 200', async () => {
  delete process.env.ZALO_WEBHOOK_SECRET;
  assert.equal((await post('abc')).status, 403);
  process.env.ZALO_WEBHOOK_SECRET = 'dung-ma';
  assert.equal((await post()).status, 403);
  assert.equal((await post('sai-ma!')).status, 403);
  assert.equal((await post('dung-ma')).status, 200);
});

test('cron: khong co CRON_SECRET hoac sai thi 403', async () => {
  delete process.env.CRON_SECRET;
  assert.equal((await GET(new Request('http://x', { headers: { authorization: 'Bearer undefined' } }))).status, 403);
});

test('middleware chi mo webhook va cron cua Zalo', () => {
  const source = readFileSync('middleware.ts', 'utf-8').match(/'(\/\(\(\?!.*)'/)![1].replace(/\\\\/g, '\\');
  const guarded = (path: string) => new RegExp(`^${source}$`).test(path);
  assert.equal(guarded('/api/zalo/webhook'), false);
  assert.equal(guarded('/api/zalo/cron'), false);
  assert.equal(guarded('/api/zalo/khac'), true);
  assert.equal(guarded('/api/google-sheets/sync'), true);
});
