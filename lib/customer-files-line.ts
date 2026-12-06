/**
 * 📥 ไฟล์จากลูกค้า — ช่องทาง LINE (กลุ่มแชตลูกค้า · ไม่ใช่ LINE SHOPPING) · server เท่านั้น
 *   webhook กลาง (app/api/china-pay/line-webhook) ส่ง event "ในกลุ่ม/ห้อง" ของบอทไลน์บริษัท (company_bot) มาที่นี่
 *   ยกเว้นกลุ่มที่ใช้กับระบบอื่นอยู่แล้ว (line_config.groups — งานออกแบบ/คำสั่งซื้อ ฯลฯ)
 *   กติกาไลน์ (เช็ก 2026-12-06): บอทต้องเป็นสมาชิกกลุ่ม · ต้องเปิด "อนุญาตให้เข้าร่วมกลุ่ม" ใน OA Manager
 *     · ไฟล์ต้องดึงเร็ว (ไลน์เก็บเนื้อหาไว้ช่วงหนึ่งเท่านั้น) → ดึงทันทีใน after() + cron ลองซ้ำ · ตอบกลับ (reply) ฟรี ไม่กินโควตา
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { isLineMessageId, lineMemberName, lineReply } from "@/lib/line-intake";
import { lineBot, loadLineConfig, type LineConfig } from "@/lib/line-send";
import { resolveLineIdentity } from "@/lib/line-identity";
import { extOf, isNewJobText } from "@/lib/customer-files";
import {
  ensureCustomerFileGroup, finishCustomerFileBatch, loadCustomerFilesSettings, notifyUnlinkedGroup, processCustomerFile, queueCustomerFile,
  type CustomerFileFetcher,
} from "@/lib/customer-files-server";

type Admin = ReturnType<typeof supabaseAdmin>;
const s = (v: unknown) => String(v ?? "").trim();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type LineGroupEvent = {
  type?: string;
  replyToken?: string;
  timestamp?: number;
  source?: { type?: string; groupId?: string; roomId?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string; fileName?: string; fileSize?: number; contentProvider?: { type?: string } };
};

const groupIdOf = (e: LineGroupEvent) => s(e.source?.groupId || e.source?.roomId);

/** event ในกลุ่ม/ห้องที่เกี่ยวกับไฟล์ลูกค้า (ไฟล์ · รูป · ข้อความ (จำไว้ประกอบไฟล์) · บอทเข้า/ออกกลุ่ม) */
export function pickCustomerFileEvents(events: unknown[], busyGroups: string[]): LineGroupEvent[] {
  const busy = new Set(busyGroups.filter(Boolean));
  return (events as LineGroupEvent[]).filter((e) => {
    const t = e?.source?.type;
    if (t !== "group" && t !== "room") return false;
    const gid = groupIdOf(e);
    if (!/^[A-Za-z0-9]{10,80}$/.test(gid) || busy.has(gid)) return false;
    if (e.type === "join" || e.type === "leave") return true;
    if (e.type !== "message") return false;
    const mt = e.message?.type;
    if (mt === "image") return e.message?.contentProvider?.type !== "external";
    return mt === "file" || mt === "text";
  });
}

/** กลุ่มที่ระบบอื่นใช้อยู่ (ไม่ให้ไฟล์ในกลุ่มงานภายในหลุดเข้า "ไฟล์จากลูกค้า") */
export const lineBusyGroups = (cfg: LineConfig): string[] => Object.values((cfg.groups ?? {}) as Record<string, unknown>).map(s);

/** ดึงไฟล์จากไลน์ (ทุกชนิด) — ใช้ได้ทั้งตอนรับ webhook และตอน cron ลองใหม่ */
export function lineFileFetcher(token: string, maxBytes: number): CustomerFileFetcher {
  return async (item) => {
    if (!token || !isLineMessageId(item.external_message_id)) return null;
    try {
      const r = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(item.external_message_id)}/content`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(120_000) });
      if (!r.ok) return null;
      const len = Number(r.headers.get("content-length") || 0);
      if (len && len > maxBytes) return null;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > maxBytes) return null;
      return { bytes: buf, type: (r.headers.get("content-type") || "").split(";")[0].trim() };
    } catch { return null; }
  };
}

/** ตัวดึงไฟล์สำหรับ cron: หาโทเคนบอทจาก bot_key ของกลุ่ม */
export async function lineFetcherForGroup(admin: Admin, groupId: string | null, maxBytes: number): Promise<CustomerFileFetcher> {
  const cfg = await loadLineConfig(admin);
  let key = s(cfg.company_bot);
  if (groupId) {
    const { data } = await admin.from("customer_file_groups").select("bot_key").eq("id", groupId).maybeSingle();
    if (s(data?.bot_key)) key = s(data?.bot_key);
  }
  const bot = key ? lineBot(cfg, key) : null;
  return lineFileFetcher(bot?.token ?? "", maxBytes);
}

async function groupName(token: string, gid: string, isRoom: boolean): Promise<string | null> {
  if (isRoom) return null;
  try {
    const r = await fetch(`https://api.line.me/v2/bot/group/${encodeURIComponent(gid)}/summary`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    return s(((await r.json()) as { groupName?: string }).groupName) || null;
  } catch { return null; }
}

/** คนส่งเป็นทีมเรา (แอดมิน/พนักงานที่ผูกไลน์แล้ว) ไหม — อ่านไม่ได้ = ถือว่าลูกค้า (เก็บไว้ก่อน ดีกว่าไฟล์ลูกค้าหาย) */
async function isStaff(admin: Admin, userId: string | undefined, cache: Map<string, boolean>): Promise<boolean> {
  if (!userId) return false;
  if (cache.has(userId)) return cache.get(userId)!;
  let v = false;
  try { const id = await resolveLineIdentity(admin, userId); v = id.who === "admin" || id.who === "employee"; } catch { v = false; }
  cache.set(userId, v);
  return v;
}

/** รับ event กลุ่มลูกค้าของบอทไลน์บริษัท → จด log → เก็บไฟล์ → ส่งรัวจบ = ตอบ 1 ครั้ง + แจ้งทีม */
export async function handleCustomerFileEvents(admin: Admin, bot: { key: string; token: string }, events: LineGroupEvent[]): Promise<void> {
  if (!bot.token || events.length === 0) return;
  const st = await loadCustomerFilesSettings(admin);
  const staffCache = new Map<string, boolean>();
  const fetcher = lineFileFetcher(bot.token, st.max_mb * 1024 * 1024);
  const toFinish: { submissionId: string; itemId: string; replyToken?: string }[] = [];
  const now = () => new Date().toISOString();

  for (const e of events) {
    const gid = groupIdOf(e);
    const isRoom = e.source?.type === "room";
    if (e.type === "leave") {
      await admin.from("customer_file_groups").update({ active: false, updated_at: now() }).eq("channel", "line").eq("external_id", gid);
      continue;
    }
    const ensured = await ensureCustomerFileGroup(admin, { channel: "line", botKey: bot.key, externalId: gid, name: await groupName(bot.token, gid, isRoom) });
    if (!ensured) continue;
    const { group } = ensured;
    if (ensured.created && !group.partner_id) await notifyUnlinkedGroup(admin, group.name);
    if (e.type === "join") {
      if (!group.active) await admin.from("customer_file_groups").update({ active: true, updated_at: now() }).eq("id", group.id);
      continue;
    }
    if (!group.active || !st.enabled) continue;

    const m = e.message ?? {};
    const fromStaff = await isStaff(admin, e.source?.userId, staffCache);
    if (m.type === "text") {
      // ข้อความลูกค้า = จำไว้แนบกับไฟล์ที่ตามมา (ข้อความทีมเราไม่จำ)
      if (!fromStaff && s(m.text)) {
        const sender = await lineMemberName(bot.token, gid, e.source?.userId).catch(() => null);
        await admin.from("customer_file_groups").update({ last_text: s(m.text).slice(0, 1000), last_text_at: now(), last_text_sender: sender, updated_at: now() }).eq("id", group.id);
      }
      continue;
    }
    if (!isLineMessageId(m.id)) continue;

    // ข้อความลูกค้าก่อนหน้าในช่วงส่งรัว = คำขอที่มากับไฟล์
    const { data: g2 } = await admin.from("customer_file_groups").select("last_text, last_text_at").eq("id", group.id).maybeSingle();
    const recent = g2?.last_text_at && Date.now() - Date.parse(String(g2.last_text_at)) < st.burst_min * 60_000 ? s(g2.last_text) : "";
    const senderName = fromStaff ? null : await lineMemberName(bot.token, gid, e.source?.userId).catch(() => null);
    const name = m.type === "file" ? s(m.fileName) || null : null;
    const ext = m.type === "file" ? extOf(name) : "jpg";
    const q = await queueCustomerFile(admin, st, {
      channel: "line", group, externalMessageId: s(m.id), messageType: s(m.type), originalName: name, ext,
      mime: null, sizeBytes: typeof m.fileSize === "number" ? m.fileSize : null,
      senderRef: e.source?.userId ?? null, senderName, messageText: recent || null, replyToken: e.replyToken ?? null,
      fromStaff, forceNew: isNewJobText(recent),
    });
    if (!q || !q.keep) continue;
    if (recent && isNewJobText(recent)) await admin.from("customer_file_groups").update({ last_text: recent.replace(/^\s*(งานใหม่|new\s*job)\s*/i, "") || null }).eq("id", group.id);
    await processCustomerFile(admin, q.itemId, fetcher).catch((err) => console.error("[customer-files] process", err));
    if (q.submissionId) toFinish.push({ submissionId: q.submissionId, itemId: q.itemId, replyToken: e.replyToken });
  }

  if (toFinish.length === 0) return;
  // รอเงียบ 6 วิ (ลูกค้ามักส่งหลายไฟล์ติดกัน) แล้วสรุป 1 ครั้งต่ออัลบั้ม — ชิ้นล่าสุดของอัลบั้มเป็นคนสรุป
  await sleep(6000);
  const lastPer = new Map<string, { itemId: string; replyToken?: string }>();
  for (const f of toFinish) lastPer.set(f.submissionId, f);
  for (const [sid, f] of lastPer) {
    await finishCustomerFileBatch(admin, sid, f.itemId, f.replyToken ? (text) => lineReply(bot.token, f.replyToken, text) : null)
      .catch((err) => console.error("[customer-files] finish", err));
  }
}

