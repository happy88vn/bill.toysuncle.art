export const dynamic = 'force-dynamic';
export const maxDuration = 60;

import { botDeps } from '@/lib/bot/deps';
import { sweep } from '@/lib/bot/process';

/** Cron Vercel moi ngay: lam lai cac muc ket. Vercel gui Authorization: Bearer CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  await sweep(botDeps());
  return Response.json({ ok: true });
}
