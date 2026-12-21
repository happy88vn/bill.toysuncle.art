import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claudeArgs, resultText } from '../lib/bot/claude-cli';
import { readPending } from '../lib/bot/home';
import { openRouterReader } from '../lib/bot/external';
import { receive, sweep } from '../lib/bot/process';
import { OWNER, update, world } from './fakes';

const PHOTO = 'https://photo-stal-1.zdn.vn/bill.jpg';
async function send(w: ReturnType<typeof world>, from: string, m: Parameters<typeof update>[1]) {
  const run = await receive(update(from, m), w.deps);
  if (run) await run();
}

test('Vercel khong co reader: luu anh roi cho; may nha doc va ghi dung mot lan', async () => {
  const w = world();
  w.deps.reader = undefined;
  await send(w, OWNER, { photo: PHOTO, caption: 'hkd' });
  const e = w.store.entries[0];
  assert.ok(e.driveFileId);
  assert.equal(e.raw, null);
  assert.equal(w.ai.models.length, 0);
  assert.equal(e.attempts, 0);

  const pc = { ...w.deps, reader: openRouterReader(w.deps) };
  const pending = new Map([[e.id, 0]]);
  await readPending(pc, pending);
  assert.equal(w.store.entries[0].status, 'WRITTEN');
  assert.equal(pending.size, 0);
  assert.equal(w.uploads.length, 1);
  await readPending(pc, new Map([[e.id, 0]]));
  assert.equal(w.sent.filter(m => m.text.startsWith('Đã ghi')).length, 1);
});

test('anh cho may nha: cron khong dot luot thu, qua 10 phut bao chu dung mot lan', async () => {
  const w = world();
  w.deps.reader = undefined;
  await send(w, OWNER, { photo: PHOTO });
  w.later(4);
  await sweep(w.deps);
  assert.equal(w.sent.filter(m => m.text.includes('Máy nhà chưa đọc')).length, 0);
  w.later(10);
  await sweep(w.deps);
  w.later(10);
  await sweep(w.deps);
  assert.equal(w.sent.filter(m => m.text.includes('Máy nhà chưa đọc')).length, 1);
  assert.equal(w.store.entries[0].attempts, 0);
});

test('doc loi: gian 3 phut roi thu lai, khong nen ba luot lien', async () => {
  const w = world();
  w.deps.reader = undefined;
  await send(w, OWNER, { photo: PHOTO, caption: 'hkd' });
  const pc = { ...w.deps, reader: { lines: async () => { throw new Error('hong'); }, total: async () => ({}) } };
  const pending = new Map([[1, 0]]);
  await readPending(pc, pending);
  await readPending(pc, pending);
  assert.equal(w.store.entries[0].attempts, 1);
  assert.equal(pending.size, 1);
});

test('chu co ten rieng: Sheet ghi HAI, tin bao ghi Hải', async () => {
  const w = world();
  w.store.config.set(`bot.user.${OWNER}`, JSON.stringify({ name: 'Hải', ok: true }));
  await send(w, OWNER, { text: 'hkd keo dán 50k' });
  assert.equal(w.store.entries[0].senderName, 'Hải');
  assert.equal(w.sheets[w.deps.hkdSheetId]['DuLieuChiPhiTongQuat'].grid[1][12], 'HAI');
});

test('Claude chay khong cong cu; ket qua loi thi bao loi', () => {
  const args = claudeArgs('claude-sonnet-5-5', 'high', 'x');
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(args.includes('--safe-mode'));
  assert.equal(resultText('{"type":"result","subtype":"success","is_error":false,"result":"[1]"}\n'), '[1]');
  assert.throws(() => resultText('{"type":"result","subtype":"success","is_error":true,"result":"Credit"}'), /Credit/);
  assert.throws(() => resultText(''), /không trả về/);
});

test('tin bao ghi so co tung dong hang va link dung dong tren Sheet, ca tin nhom', async () => {
  const w = world();
  w.store.config.set('bot.group.HKD', 'nhom-hkd');
  await send(w, OWNER, { photo: PHOTO, caption: 'hkd' });
  const reply = w.sent.find(m => m.text.startsWith('Đã ghi'))!.text;
  assert.match(reply, /• Ổ cắm WIFI: 257\.200đ/);
  const link = /https:\/\/docs\.google\.com\/spreadsheets\/d\/hkd-sheet\/edit#gid=\d+&range=A2:S2/;
  assert.match(reply, link);
  assert.match(w.said('nhom-hkd')[0], link);
});
