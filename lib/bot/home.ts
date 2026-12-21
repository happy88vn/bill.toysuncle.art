// Viec cua may nha: doc cac anh Vercel da luu ma chua ai doc.
import { Deps } from './external';
import { processEntry, waitingForReader } from './process';

const RETRY_MS = 3 * 60 * 1000;

/** `pending`: ma muc -> moc som nhat duoc thu (ms). Muc xong/bo thi bi go khoi danh sach. */
export async function readPending(d: Deps, pending: Map<number, number>): Promise<void> {
  for (const [id, notBefore] of Array.from(pending)) {
    if (notBefore > d.now().getTime()) continue;
    const before = await d.store.get(id);
    if (!before || before.raw || !['NEW', 'PROMPTED'].includes(before.status)) { pending.delete(id); continue; }
    if (!waitingForReader(before)) continue; // Vercel chua luu xong anh
    await processEntry(d, id);
    const after = await d.store.get(id);
    if (!after || !waitingForReader(after)) pending.delete(id);
    // Con khoa = ben khac dang lam, luot sau thu ngay. Da nha khoa = doc loi, gian ra.
    else if (!after.lockedAt) pending.set(id, d.now().getTime() + RETRY_MS);
  }
}
