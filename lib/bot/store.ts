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
  status: string; // NEW | PROMPTED | ASK | WAITING | WRITING | WRITTEN | MOVING | DONE | VOID | DUP | ERROR | GUEST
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
  & Partial<Pick<Entry, 'book' | 'date' | 'amount' | 'photoUrl' | 'reason' | 'raw'>>;

export interface Store {
  create(data: NewEntry): Promise<Entry | null>; // null = tin trung
  get(id: number): Promise<Entry | null>;
  update(id: number, patch: Partial<Entry>): Promise<Entry>;
  list(q: { senderId?: string; status?: string[]; imageSha?: string; amount?: number }): Promise<Entry[]>;
  claim(id: number, at: Date, staleBefore: Date): Promise<Entry | null>; // khoa 1 muc, tang so lan thu
  getConfig(key: string): Promise<string | null>;
  setConfig(key: string, value: string): Promise<void>;
  lock(key: string, token: string, staleBefore: Date): Promise<boolean>;
  unlock(key: string, token: string): Promise<void>;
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
    async lock(key, token, staleBefore) {
      const count = await prisma.$executeRaw`
        INSERT INTO "AppConfig" ("key", "value", "updatedAt")
        VALUES (${'lock:' + key}, ${token}, NOW())
        ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = NOW()
        WHERE "AppConfig"."updatedAt" <= ${staleBefore}`;
      return count === 1;
    },
    async unlock(key, token) {
      await prisma.appConfig.deleteMany({ where: { key: `lock:${key}`, value: token } });
    },
  };
}
