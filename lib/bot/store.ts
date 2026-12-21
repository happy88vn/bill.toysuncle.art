// Hop thu den cua bot (bang BotEntry) + cau hinh nguoi/nhom trong AppConfig.
import type { PrismaClient } from '@prisma/client';

export interface Entry {
  id: number;
  zaloMsgId: string;
  chatId: string;
  senderId: string;
  senderName: string;
  kind: string;   // IMAGE | SPEND (chu co tien) | CMD | NOTE (chu giai thich anh) | MSG
  book: string | null;
  status: string; // NEW | ASK | WRITING | WRITTEN | DONE | VOID | DUP | ERROR | GUEST
  content: string;
  date: string | null;
  amount: number | null;
  photoUrl: string | null;
  imageSha: string | null;
  driveFileId: string | null;
  seller: string | null;
  reason: string | null;
  raw: string | null;
  attempts: number;
  lockedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewEntry = Pick<Entry, 'zaloMsgId' | 'chatId' | 'senderId' | 'senderName' | 'kind' | 'status' | 'content'>
  & Partial<Pick<Entry, 'book' | 'date' | 'amount' | 'photoUrl' | 'reason'>>;

export interface Store {
  create(data: NewEntry): Promise<Entry | null>; // null = tin trung
  get(id: number): Promise<Entry | null>;
  update(id: number, patch: Partial<Entry>): Promise<Entry>;
  list(q: { senderId?: string; status?: string[]; imageSha?: string; amount?: number }): Promise<Entry[]>;
  claim(id: number, at: Date, staleBefore: Date): Promise<Entry | null>; // khoa 1 muc, tang so lan thu
  getConfig(key: string): Promise<string | null>;
  setConfig(key: string, value: string): Promise<void>;
  lock(key: string, staleBefore: Date): Promise<boolean>;
  unlock(key: string): Promise<void>;
}

export function prismaStore(prisma: PrismaClient): Store {
  const duplicate = (e: any) => e?.code === 'P2002';
  return {
    async create(data) {
      try { return await prisma.botEntry.create({ data }); }
      catch (e) { if (duplicate(e)) return null; throw e; }
    },
    get: (id) => prisma.botEntry.findUnique({ where: { id } }),
    update: (id, patch) => prisma.botEntry.update({ where: { id }, data: patch }),
    list: ({ status, ...where }) => prisma.botEntry.findMany({
      where: { ...where, ...(status ? { status: { in: status } } : {}) },
      orderBy: { id: 'asc' },
    }),
    async claim(id, at, staleBefore) {
      const got = await prisma.botEntry.updateMany({
        where: { id, OR: [{ lockedAt: null }, { lockedAt: { lte: staleBefore } }] },
        data: { lockedAt: at, attempts: { increment: 1 } },
      });
      return got.count ? prisma.botEntry.findUnique({ where: { id } }) : null;
    },
    getConfig: async (key) => (await prisma.appConfig.findUnique({ where: { key } }))?.value ?? null,
    async setConfig(key, value) {
      await prisma.appConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
    },
    async lock(key, staleBefore) {
      await prisma.appConfig.deleteMany({ where: { key: `lock:${key}`, updatedAt: { lt: staleBefore } } });
      try { await prisma.appConfig.create({ data: { key: `lock:${key}`, value: '1' } }); return true; }
      catch (e) { if (duplicate(e)) return false; throw e; }
    },
    async unlock(key) {
      await prisma.appConfig.deleteMany({ where: { key: `lock:${key}` } });
    },
  };
}
