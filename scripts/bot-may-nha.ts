// Chay nen tren may nha: canh anh moi bot vua luu len Drive, doc bang goi Claude, ghi so.
// Chi hoi DB khi co anh moi (Neon duoc ngu); Drive API mien phi.
import { appendFileSync, existsSync, readFileSync, statSync, renameSync } from 'fs';
import { createServer } from 'net';
import path from 'path';

function envDir(): string {
  let dir = path.resolve(__dirname, '..');
  while (!existsSync(path.join(dir, 'vercel-env-bot.txt'))) {
    const up = path.dirname(dir);
    if (up === dir) throw new Error('Khong thay vercel-env-bot.txt');
    dir = up;
  }
  return dir;
}

const home = envDir();
const logFile = path.join(home, 'bot-may-nha.log');
const log = (...parts: unknown[]) => {
  const line = parts.map(String).join(' ').replace(/postgres(ql)?:\/\/\S+/g, '***');
  if (existsSync(logFile) && statSync(logFile).size > 1_000_000) renameSync(logFile, `${logFile}.cu`);
  appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
};
console.log = log;
console.error = log;

for (const file of ['vercel-env.txt', 'vercel-env-bot.txt']) {
  for (const line of readFileSync(path.join(home, file), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}

async function main() {
  // Nap sau khi co bien moi truong (Prisma doc DATABASE_URL luc nap).
  const { botDeps } = await import('../lib/bot/deps');
  const { claudeReader } = await import('../lib/bot/claude-cli');
  const { readPending } = await import('../lib/bot/home');
  const { getDriveUserToken } = await import('../lib/google-auth');
  const { prisma } = await import('../lib/prisma');

  let cached = { token: '', until: 0 };
  const driveToken = async () => {
    if (Date.now() > cached.until) cached = { token: await getDriveUserToken(), until: Date.now() + 40 * 60_000 };
    return cached.token;
  };
  const d = { ...botDeps(), reader: claudeReader(), driveToken };
  const pending = new Map<number, number>();
  const seen = new Set<string>();
  let since = Date.now() - 10 * 60_000;
  let lastFullScan = 0;
  log('bat dau canh anh');

  for (;;) {
    try {
      // Quet ca DB luc khoi dong va 6 gio/lan, phong khi lo anh.
      if (Date.now() - lastFullScan > 6 * 3600_000) {
        for (const e of await d.store.list({ status: ['NEW', 'PROMPTED'] })) {
          if (e.kind === 'IMAGE' && !e.raw) pending.set(e.id, 0);
        }
        lastFullScan = Date.now();
        await prisma.$disconnect();
      }
      const q = `name contains 'BOT' and trashed=false and createdTime > '${new Date(since).toISOString()}'`;
      const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime)&pageSize=100`,
        { headers: { Authorization: `Bearer ${await driveToken()}` }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Drive loi ${res.status}`);
      for (const f of ((await res.json()) as any).files || []) {
        const id = Number(f.name.match(/^BOT(\d+)\./)?.[1]);
        if (!id || seen.has(f.id)) continue;
        seen.add(f.id);
        pending.set(id, 0);
        since = Math.max(since, Date.parse(f.createdTime) - 60_000);
        log('anh moi muc', id);
      }
      if (pending.size && Array.from(pending.values()).some(at => at <= Date.now())) {
        await readPending(d, pending);
        log('con cho', pending.size);
        await prisma.$disconnect();
      }
    } catch (e: any) {
      log('loi', String(e?.message || e).slice(0, 200));
    }
    await new Promise(resolve => setTimeout(resolve, 15_000));
  }
}

// Chi mot ban chay: giu mot cong noi bo.
createServer().once('error', () => process.exit(0)).listen(47615, '127.0.0.1', () => {
  main().catch(e => { log('dung', String(e?.message || e).slice(0, 300)); process.exit(1); });
});
