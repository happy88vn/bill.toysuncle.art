// Noi cac phu thuoc that cho bot (chay tren Vercel).
import { getExchangeRates } from '@/lib/exchange-rate';
import { getDriveUserToken, getGoogleAccessToken } from '@/lib/google-auth';
import { prisma } from '@/lib/prisma';
import { Deps, openRouterReader } from './external';
import { prismaStore } from './store';

export function botDeps(): Deps {
  const deps: Deps = {
    // Next 14 co the cache fetch: doc Sheet phai luon lay so moi.
    fetch: (url, init) => fetch(url, { ...init, cache: 'no-store' }),
    store: prismaStore(prisma),
    now: () => new Date(),
    botToken: process.env.ZALO_BOT_TOKEN || '',
    ownerId: process.env.ZALO_OWNER_ID || '',
    aiKey: process.env.OPENROUTER_API_KEY || '',
    aiModel: process.env.OPENROUTER_MODEL || 'google/gemini-2.5-pro',
    aiCheckModel: process.env.OPENROUTER_MODEL_CHECK || 'google/gemini-2.5-flash',
    driveFolderId: process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID || '',
    tuSheetId: '1AQuUFd1CtEC6nRS8tGBMRdmuZ6TuR_jLNEUmjXt135c',
    hkdSheetId: '14Z6O6rOvNHUmUjUOs0ECcgiVjh1ki2L9sCWqNTYLFKM',
    revenueAlert: Number(process.env.HKD_NGUONG_BAO) || 800_000_000,
    sheetsToken: getGoogleAccessToken,
    driveToken: getDriveUserToken,
    rates: getExchangeRates,
  };
  // Mac dinh may nha doc anh (scripts/bot-may-nha.ts). Dat BOT_AI=openrouter de Vercel tu doc lai.
  if (process.env.BOT_AI === 'openrouter') deps.reader = openRouterReader(deps);
  return deps;
}
