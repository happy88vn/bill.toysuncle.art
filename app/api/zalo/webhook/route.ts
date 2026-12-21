export const dynamic = 'force-dynamic';
export const maxDuration = 60;

import { timingSafeEqual } from 'crypto';
import { waitUntil } from '@vercel/functions';
import { botDeps } from '@/lib/bot/deps';
import { receive } from '@/lib/bot/process';

function sameSecret(got: string, want: string): boolean {
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Webhook Zalo Bot: luu ban tin, tra 200 ngay, xu ly nen. */
export async function POST(request: Request) {
  const secret = process.env.ZALO_WEBHOOK_SECRET;
  if (!secret || !sameSecret(request.headers.get('x-bot-api-secret-token') || '', secret)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  const payload = await request.json().catch(() => null);
  // Loi luu DB -> 500 (khong nuot), de con thay trong log va Zalo co the gui lai.
  const run = await receive(payload, botDeps());
  if (run) waitUntil(run().catch((e) => console.error('zalo webhook:', e?.message)));
  return Response.json({ ok: true });
}
