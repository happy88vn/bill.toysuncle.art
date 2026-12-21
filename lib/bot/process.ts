// Nhan ban tin Zalo -> ghi BotEntry -> xu ly. Moi nac chay lai duoc.
import { createHash } from 'crypto';
import { mapLineItems } from '../bill-lines';
import { reconcile } from './check';
import { Deps, downloadPhoto, driveImage, readLines, readTotal, sendMessage, uploadImage } from './external';
import { billItems, deleteRows, editAmount, moveRows, writeExpense, writeRevenue } from './ledger';
import { Book, dayNumber, formatVnd, parseCommand, parseMoney, parseText, reportLine, stripPrefix, vnToday } from './parse';
import { yearRevenue } from './s1a';
import type { Entry, NewEntry } from './store';

const STALE_MS = 3 * 60 * 1000;
const DEFAULT_GROUP_TU = 'zgr-3361dfde128cfbd2a29d';
const OPEN = ['NEW', 'ASK', 'WRITING'];
const BILL = ['IMAGE', 'SPEND'];
const DEAD = ['VOID', 'DUP', 'ERROR', 'GUEST'];
const HELP = 'Mình chưa hiểu. Gửi ảnh bill, hoặc gõ khoản chi kèm số tiền (vd: keo dán 50k). Sửa: sửa 17 60k, xoá 17, chuyển 17.';

/** Tin bao khong duoc lam hong viec ghi so. */
async function tell(d: Deps, chatId: string, text: string): Promise<boolean> {
  try { await sendMessage(d, chatId, text); return true; }
  catch (e: any) { console.error('Zalo send:', e?.message); return false; }
}

async function userOf(d: Deps, id: string): Promise<{ name: string; ok: boolean } | null> {
  const raw = await d.store.getConfig(`bot.user.${id}`);
  return raw ? JSON.parse(raw) : null;
}

/** Cac muc cua nguoi nay dang cho chon so. */
async function waiting(d: Deps, senderId: string, beforeId: number): Promise<Entry[]> {
  const list = await d.store.list({ senderId, status: ['NEW', 'ASK'] });
  return list.filter(e => BILL.includes(e.kind) && !e.book && e.id < beforeId);
}

/** Anh gui trong 3 phut truoc do cua cung nguoi. */
async function recentImage(d: Deps, senderId: string, at: Date, beforeId = Infinity): Promise<Entry | undefined> {
  const list = await d.store.list({ senderId });
  return list.reverse().find(e => e.kind === 'IMAGE' && e.id < beforeId && !DEAD.includes(e.status)
    && at.getTime() - e.createdAt.getTime() <= STALE_MS);
}

async function classify(d: Deps, senderId: string, text: string): Promise<Partial<NewEntry> & { kind: string }> {
  const cmd = parseCommand(text);
  if (cmd && cmd.cmd !== 'book') return { kind: 'CMD' };
  if (cmd && (await waiting(d, senderId, Infinity)).length) return { kind: 'CMD' };
  if (await recentImage(d, senderId, d.now())) return { kind: 'NOTE' };
  const today = vnToday(d.now());
  const p = parseText(text, today);
  if (p.money.kind !== 'ok') return { kind: 'MSG' };
  if (p.book === 'THU' && senderId !== d.ownerId) return { kind: 'MSG' };
  const old = dayNumber(today)! - dayNumber(p.date)! > 60;
  return { kind: 'SPEND', book: p.book, date: p.date, amount: p.money.amount, content: p.desc, reason: old && p.book !== 'THU' ? 'ngày quá 60 ngày' : null };
}

/** Luu ban tin roi tra ve viec can chay nen (null = bo qua). */
export async function receive(payload: any, d: Deps): Promise<(() => Promise<void>) | null> {
  const update = payload?.result?.event_name ? payload.result : payload;
  const m = update?.message;
  if (!m?.chat?.id || !m?.from?.id || !m?.message_id) return null;
  const chatId = String(m.chat.id);
  const senderId = String(m.from.id);
  const owner = !!d.ownerId && senderId === d.ownerId;
  const text = String(m.text || '').normalize('NFC').trim();

  if (m.chat.chat_type === 'GROUP') {
    const group = text.match(/nhóm\s+(hkd|thinkup)\s*$/i);
    return async () => {
      if (owner && group) {
        const book = group[1].toLowerCase() === 'hkd' ? 'HKD' : 'TU';
        await d.store.setConfig(`bot.group.${book}`, chatId);
        await tell(d, chatId, `Đã đăng ký nhóm này để báo sổ ${book === 'HKD' ? 'HKD' : 'ThinkUp'}.`);
      }
      await sweep(d);
    };
  }

  const user = owner ? null : await userOf(d, senderId);
  const approved = owner || !!user?.ok;
  const base = {
    zaloMsgId: `${chatId}:${m.message_id}`, chatId, senderId, status: 'NEW', content: text,
    senderName: user?.name || String(m.from.display_name || senderId),
  };

  if (!approved) {
    const e = await d.store.create({ ...base, kind: 'MSG', status: 'GUEST' });
    if (!e) return null;
    return async () => {
      if (!user) {
        const name = text && text.length <= 30 && parseMoney(text).kind === 'none' ? text : base.senderName;
        await d.store.setConfig(`bot.user.${senderId}`, JSON.stringify({ name, ok: false }));
        await tell(d, d.ownerId, `${name} muốn dùng bot. Đồng ý thì trả lời: duyệt ${e.id}`);
      }
      await tell(d, chatId, 'Đang chờ chủ duyệt. Được duyệt rồi bạn gửi lại bill/khoản chi nhé.');
      await sweep(d);
    };
  }

  let data: NewEntry;
  let refusedThu = false;
  if (m.photo_url) {
    const p = stripPrefix(String(m.caption || ''));
    refusedThu = p.book === 'THU' && !owner;
    data = { ...base, kind: 'IMAGE', photoUrl: String(m.photo_url), content: p.rest, book: refusedThu ? null : p.book };
  } else {
    data = { ...base, ...(await classify(d, senderId, text)) };
  }
  const entry = await d.store.create(data);
  if (!entry) return null;

  return async () => {
    if (refusedThu) await tell(d, chatId, 'Chỉ chủ ghi được doanh thu, mục này sẽ hỏi lại sổ.');
    if (BILL.includes(entry.kind) && !entry.book) await ask(d, entry);
    await processEntry(d, entry.id);
    await sweep(d);
  };
}

async function ask(d: Deps, e: Entry): Promise<void> {
  const before = (await waiting(d, e.senderId, e.id)).length;
  const what = e.kind === 'IMAGE' ? 'Đã nhận ảnh' : `${e.content || 'khoản chi'} ${formatVnd(e.amount!)}`;
  const options = `1 = chi HKD, 2 = chi ThinkUp${e.senderId === d.ownerId ? ', 3 = doanh thu HKD (S1a)' : ''}`;
  await tell(d, e.chatId, before
    ? `#${e.id} ${what}. Trả lời một lần cho cả ${before + 1} mục đang chờ.`
    : `#${e.id} ${what}. Ghi sổ nào? ${options}`);
}

/** Lam lai muc ket qua 3 phut (goi khi co tin moi va tu cron hang ngay). */
export async function sweep(d: Deps): Promise<void> {
  const cutoff = d.now().getTime() - STALE_MS;
  const stuck = (await d.store.list({ status: OPEN }))
    .filter(e => (e.status !== 'ASK' || e.book) && e.updatedAt.getTime() <= cutoff)
    .slice(0, 3); // moi luot chi co 60 giay
  for (const e of stuck) await processEntry(d, e.id);
}

async function giveUp(d: Deps, e: Entry, why: string): Promise<void> {
  await d.store.update(e.id, { status: 'ERROR', lockedAt: null });
  const text = `#${e.id} của ${e.senderName}: thử 3 lần vẫn lỗi (${why}). Kiểm trên Sheet có mã BOT${e.id} chưa rồi ghi tay.`;
  await tell(d, e.chatId, text);
  if (e.senderId !== d.ownerId) await tell(d, d.ownerId, text);
}

export async function processEntry(d: Deps, id: number): Promise<void> {
  const at = d.now();
  const e = await d.store.claim(id, at, new Date(at.getTime() - STALE_MS));
  if (!e) return;
  if (!OPEN.includes(e.status)) { await d.store.update(id, { lockedAt: null }); return; }
  if (e.attempts > 3) return giveUp(d, e, 'quá số lần thử');
  try {
    await advance(d, e);
    await d.store.update(id, { lockedAt: null, attempts: 0 });
  } catch (error: any) {
    const why = String(error?.message || error).slice(0, 150);
    console.error(`BotEntry #${id}:`, why);
    // Da len Sheet roi thi loi phia sau khong duoc bao la "chua ghi".
    if ((await d.store.get(id))?.status === 'WRITTEN') { await d.store.update(id, { lockedAt: null }); return; }
    if (e.attempts >= 3) return giveUp(d, e, why);
    await d.store.update(id, { lockedAt: null });
    await tell(d, e.chatId, `Chưa ghi được #${id}: ${why}. Sẽ thử lại khi có tin mới.`);
    return;
  }
  // Cau tra loi chon so co the den dung luc muc nay dang doc anh.
  const after = await d.store.get(id);
  if (after?.status === 'ASK' && after.book) await processEntry(d, id);
}

async function advance(d: Deps, e: Entry): Promise<void> {
  if (!BILL.includes(e.kind)) {
    if (e.kind === 'CMD') await command(d, e);
    else if (e.kind === 'NOTE') await attach(d, e);
    else await tell(d, e.chatId, HELP);
    await d.store.update(e.id, { status: 'DONE' });
    return;
  }
  if (e.status === 'NEW') {
    if (e.kind === 'IMAGE' && !(await readImage(d, e))) return;
    await d.store.update(e.id, { status: 'ASK' });
  }
  const now = (await d.store.get(e.id))!;
  if (!now.book || !['ASK', 'WRITING'].includes(now.status)) return;
  await write(d, now);
}

/** Tai, luu va doc anh. false = muc da dung (trung hoac khong luu duoc anh). */
async function readImage(d: Deps, e: Entry): Promise<boolean> {
  const today = vnToday(e.createdAt);
  let image: { bytes: Buffer; mime: string };
  if (e.driveFileId) image = await driveImage(d, e.driveFileId);
  else {
    try {
      image = await downloadPhoto(d, e.photoUrl!);
      const sha = createHash('sha256').update(image.bytes).digest('hex');
      await d.store.update(e.id, { imageSha: sha }); // ghi ngay de anh gui doi cung luc thay nhau
      const same = (await d.store.list({ imageSha: sha })).find(o => o.id < e.id && !DEAD.includes(o.status));
      if (same) {
        await d.store.update(e.id, { status: 'DUP' });
        await tell(d, e.chatId, `Ảnh này đã có ở #${same.id}, không ghi thêm.`);
        return false;
      }
      const ext = image.mime.split('/')[1] || 'jpg';
      const driveFileId = await uploadImage(d, image.bytes, image.mime, `BOT${e.id}.${ext}`, today);
      await d.store.update(e.id, { driveFileId });
    } catch (error: any) {
      const why = String(error?.message || error).slice(0, 150);
      await d.store.update(e.id, { status: 'ERROR' });
      await tell(d, e.chatId, `Chưa lưu được ảnh #${e.id} (${why}). Bạn gửi lại ảnh giúp mình.`);
      await tell(d, d.ownerId, `Không lưu được ảnh #${e.id} của ${e.senderName}: ${why}`);
      return false;
    }
  }
  const [lines, second, rates] = await Promise.all([readLines(d, image, e.content), readTotal(d, image), d.rates()]);
  const fresh = (await d.store.get(e.id))!; // chu giai thich co the vua den
  const mapped = mapLineItems(lines, rates.rates);
  const r = reconcile({ lines: mapped, second, caption: fresh.content, today, rateSource: rates.source });
  await d.store.update(e.id, {
    amount: r.amount, date: r.date, seller: r.seller, reason: r.reasons.join('; ') || null,
    raw: JSON.stringify({ items: mapped.items, second }),
  });
  return true;
}

async function suspectDuplicate(d: Deps, e: Entry): Promise<Entry | undefined> {
  const day = dayNumber(e.date || '');
  const seller = (s: string | null) => (s || '').trim().toLowerCase();
  return (await d.store.list({ amount: e.amount!, status: ['WRITING', 'WRITTEN'] })).find(o => {
    if (o.id === e.id) return false;
    const other = dayNumber(o.date || '');
    if (o.book === e.book && day !== null && other !== null && Math.abs(day - other) <= 3) return true;
    return !!seller(e.seller) && seller(o.seller) === seller(e.seller) && o.date === e.date;
  });
}

async function write(d: Deps, e: Entry): Promise<void> {
  const retry = e.status === 'WRITING';
  let reason = e.reason;
  if (!retry) {
    const dup = await suspectDuplicate(d, e);
    if (dup) reason = [reason, `có thể trùng #${dup.id}`].filter(Boolean).join('; ');
  }
  // S1a khong co cot trang thai: anh doc chua chac thi khong dua vao so thue.
  if (e.book === 'THU' && e.kind === 'IMAGE' && reason) {
    await d.store.update(e.id, { status: 'VOID', reason });
    await tell(d, e.chatId, `#${e.id} CHƯA ghi vào S1a vì: ${reason}. Nếu đúng là doanh thu, gõ: thu <nội dung> <số tiền>`);
    return;
  }
  const entry = await d.store.update(e.id, { status: 'WRITING', reason });
  let grid: any[][] | null = null;
  if (entry.book === 'THU') grid = await writeRevenue(d, entry, retry);
  else await writeExpense(d, entry, retry);
  await d.store.update(e.id, { status: 'WRITTEN' });
  await report(d, entry);
  if (grid) {
    const total = yearRevenue(grid, entry.date!.slice(-4));
    if (total >= d.revenueAlert) await tell(d, d.ownerId, `Doanh thu HKD năm ${entry.date!.slice(-4)} đã ${formatVnd(total)} (mốc nhắc ${formatVnd(d.revenueAlert)}).`);
  }
}

const groupOf = async (d: Deps, book: string) => (book === 'TU'
  ? (await d.store.getConfig('bot.group.TU')) || DEFAULT_GROUP_TU
  : d.store.getConfig('bot.group.HKD'));

async function report(d: Deps, e: Entry): Promise<void> {
  const what = e.seller || e.content || billItems(e)[0]?.dienGiai || '';
  const line = reportLine(e.book as Book, e.id, e.senderName, e.date || '', what, e.amount!);
  let note = '';
  if (e.reason) {
    note = `\nCần xem lại: ${e.reason}`;
    if (e.reason.includes('ngoại tệ')) note += `\nGửi số VND thực trả: sửa ${e.id} <số>${billItems(e).length > 1 ? ' (bill nhiều dòng thì sửa trên Sheet)' : ''}`;
  }
  const group = await groupOf(d, e.book!);
  if (group && !(await tell(d, group, e.reason ? `${line} (cần xem lại)` : line))) note += '\n(Chưa báo được vào nhóm.)';
  await tell(d, e.chatId, `Đã ghi ${line}${note}`);
}

/** Chu gui sau anh: giai thich cho anh, so tien (neu co) chi de doi chieu. */
async function attach(d: Deps, note: Entry): Promise<void> {
  const image = await recentImage(d, note.senderId, note.createdAt, note.id);
  if (!image) { await tell(d, note.chatId, HELP); return; }
  const { book, rest } = stripPrefix(note.content);
  const money = parseMoney(rest);
  const differs = money.kind === 'ok' && image.amount !== null && Math.abs(money.amount - image.amount) > 1000;
  if (image.status === 'WRITING' || image.status === 'WRITTEN') {
    await tell(d, note.chatId, `#${image.id} đã ghi rồi nên chữ này không thêm vào Sheet${differs ? `. Số bạn ghi khác bill: nếu cần thì sửa ${image.id} <số>` : ''}.`);
    return;
  }
  const allowed = book === 'THU' && note.senderId !== d.ownerId ? null : book;
  await d.store.update(image.id, {
    content: [image.content, rest].filter(Boolean).join(' '),
    book: image.book || allowed,
    ...(differs ? { reason: [image.reason, 'số tiền trong chữ kèm không khớp bill'].filter(Boolean).join('; ') } : {}),
  });
  await tell(d, note.chatId, `Đã gắn chữ vào ảnh #${image.id}, không tạo khoản mới.`);
  if (image.status === 'ASK' && (image.book || allowed)) await processEntry(d, image.id);
}

async function command(d: Deps, e: Entry): Promise<void> {
  const cmd = parseCommand(e.content)!;
  const owner = e.senderId === d.ownerId;
  const reply = (text: string) => tell(d, e.chatId, text);

  if (cmd.cmd === 'book') {
    if (cmd.book === 'THU' && !owner) { await reply('Chỉ chủ ghi được doanh thu. Trả lời 1 hoặc 2.'); return; }
    for (const pending of await waiting(d, e.senderId, e.id)) {
      await d.store.update(pending.id, { book: cmd.book });
      if ((await d.store.get(pending.id))!.status === 'ASK') await processEntry(d, pending.id);
    }
    return;
  }

  const target = await d.store.get(cmd.id);
  if (cmd.cmd === 'approve') {
    const user = target && (await userOf(d, target.senderId));
    if (!owner) await reply('Chỉ chủ duyệt được.');
    else if (!target || !user) await reply(`Không thấy người chờ duyệt ở mã ${cmd.id}.`);
    else {
      await d.store.setConfig(`bot.user.${target.senderId}`, JSON.stringify({ ...user, ok: true }));
      await reply(`Đã duyệt ${user.name}.`);
      await tell(d, target.chatId, 'Bạn đã được duyệt. Gửi ảnh bill hoặc gõ khoản chi (vd: keo dán 50k).');
    }
    return;
  }

  if (!target || !BILL.includes(target.kind) || target.status === 'VOID' || target.status === 'DUP') {
    await reply(`Không có mục #${cmd.id}.`);
    return;
  }
  if (!owner && target.senderId !== e.senderId) { await reply(`#${cmd.id} không phải mục của bạn.`); return; }
  if (target.lockedAt && d.now().getTime() - target.lockedAt.getTime() < STALE_MS) {
    await reply(`#${cmd.id} đang xử lý, thử lại sau 1 phút.`);
    return;
  }
  // WRITING/ERROR: co the da len Sheet -> thao tac tren Sheet.
  const onSheet = !!target.book && ['WRITING', 'WRITTEN', 'ERROR'].includes(target.status);

  if (cmd.cmd === 'edit') {
    if (!cmd.amount) { await reply(`Ghi rõ số tiền, ví dụ: sửa ${cmd.id} 60k`); return; }
    let result: 'ok' | 'missing' | 'multi' = billItems(target).length > 1 ? 'multi' : 'ok';
    if (result === 'ok' && onSheet) result = await editAmount(d, target, cmd.amount);
    if (result === 'multi') await reply(`#${cmd.id} tách nhiều dòng, bạn sửa số tiền trực tiếp trên Sheet.`);
    else if (result === 'missing') await reply(`Không thấy dòng BOT${cmd.id} trên Sheet (có thể đã xoá).`);
    else {
      await d.store.update(target.id, { amount: cmd.amount, ...(onSheet ? {} : { reason: null }) });
      await reply(`Đã sửa #${cmd.id}: ${formatVnd(cmd.amount)}`);
    }
    return;
  }

  if (cmd.cmd === 'delete') {
    const count = onSheet ? await deleteRows(d, target) : 0;
    await d.store.update(target.id, { status: 'VOID' });
    await reply(onSheet && !count ? `#${cmd.id}: không còn dòng nào trên Sheet, đã đánh dấu xoá.` : `Đã xoá #${cmd.id}.`);
    return;
  }

  // chuyen: luu so dich vao lenh de chay lai khong bi lat nguoc
  if (!target.book) { await reply(`#${cmd.id} chưa chọn sổ, trả lời 1 hoặc 2.`); return; }
  if (target.book === 'THU') { await reply(`#${cmd.id} là doanh thu S1a, không chuyển được. Muốn bỏ: xoá ${cmd.id}`); return; }
  const dest = e.book || (target.book === 'TU' ? 'HKD' : 'TU');
  await d.store.update(e.id, { book: dest });
  const label = dest === 'TU' ? 'ThinkUp' : 'HKD';
  if (target.book !== dest) {
    if (onSheet && !(await moveRows(d, target, dest))) {
      await reply(`Không thấy dòng BOT${cmd.id} trên Sheet (có thể đã xoá), không chuyển.`);
      return;
    }
    await d.store.update(target.id, { book: dest });
    const group = await groupOf(d, dest);
    if (onSheet && group) await tell(d, group, `${reportLine(dest as Book, target.id, target.senderName, target.date || '', target.seller || target.content, target.amount!)} (chuyển sang)`);
  }
  await reply(`Đã chuyển #${cmd.id} sang ${label}.`);
}
