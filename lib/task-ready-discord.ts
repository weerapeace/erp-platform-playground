/**
 * 💬 เตือน Discord "งานพร้อมลงร้าน" ทุกเช้า — ตรรกะล้วน (ไม่มี "use client" · เทสต์ import ได้) · [CH-d2bbd1]
 *   เจ้าของเลือก 2026-12-03: ห้องใหม่ (เลือกเองในหน้า /admin/discord) · แท็กคนรับผิดชอบงาน (ถ้าผูก Discord) · 09:00 ทุกวัน
 *   ข้อ 1 ปุ่ม "ลง [ร้าน] ↗" พาไปตัวจัดการลงสินค้าตรงร้านนั้น + ปุ่มเปิดงาน · ข้อ 2 บอกร้านที่ลงแล้ว/ยังไม่ลง + "เตือนวันที่ N"
 *   ข้อ 3 วันที่ลงครบ ส่ง "ลงครบทุกร้านแล้ว" 1 ครั้งแล้วหยุด
 * "พร้อมลง" = ข้อเช็กความพร้อมของงาน (lib/task-readiness ตัวเดียวกับแถบบนการ์ดงาน) ผ่านครบทุกข้อ ยกเว้น "ลงครบทุก Platform"
 *   + ยังมีร้านที่เลือกในงานที่ยังไม่ลง (กฎร้านเดียวกับแถบ Platform ในลิ้นชักงาน) · งานปิดแล้วไม่เตือน
 * ค่าตั้ง: china_app_settings skey = TASK_READY_DISCORD_KEY · ตัวส่งจริง = lib/task-ready-discord-server (/api/cron/task-ready-discord)
 * เทสต์: lib/__tests__/task-ready-discord.test.ts
 */

export const TASK_READY_DISCORD_KEY = "task_ready_discord_alert";
/** ข้อความสูงสุดต่อวัน (เกิน = ข้อความสรุปข้อความเดียว) */
export const TASK_READY_MAX_MESSAGES = 10;

/** งานที่กำลังเตือนอยู่: first = วันแรกที่เตือน · sent = วันล่าสุดที่ส่ง · days = เตือนมาแล้วกี่วัน */
export type TaskReadyTrack = { first: string; sent: string; days: number };
export type TaskReadyLast = { at: string; ready: number; done: number; error: string | null };
export type TaskReadyDiscordSettings = {
  enabled: boolean;
  channel_id: string | null;
  channel_name: string | null;
  tracking: Record<string, TaskReadyTrack>;
  last: TaskReadyLast | null;
  updated_at: string | null;
  updated_by: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const SNOWFLAKE = /^\d{15,25}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function cleanTaskReadyDiscordSettings(v: unknown): TaskReadyDiscordSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const ch = str(o.channel_id);
  const okCh = !!ch && SNOWFLAKE.test(ch);
  const tracking: Record<string, TaskReadyTrack> = {};
  const tr = (o.tracking && typeof o.tracking === "object" ? o.tracking : {}) as Record<string, unknown>;
  for (const [id, raw] of Object.entries(tr)) {
    const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const first = str(t.first), sent = str(t.sent);
    if (first && DAY.test(first) && sent && DAY.test(sent)) tracking[id] = { first, sent, days: Math.max(1, Number(t.days) || 1) };
  }
  const l = (o.last && typeof o.last === "object" ? o.last : null) as Record<string, unknown> | null;
  return {
    enabled: o.enabled === true && okCh,
    channel_id: okCh ? ch : null,
    channel_name: str(o.channel_name)?.slice(0, 100) ?? null,
    tracking,
    last: l && str(l.at) ? { at: str(l.at)!, ready: Number(l.ready) || 0, done: Number(l.done) || 0, error: str(l.error) } : null,
    updated_at: str(o.updated_at),
    updated_by: str(o.updated_by),
  };
}

/** วันที่เวลาไทย (YYYY-MM-DD) */
export const thaiDay = (now = new Date()): string => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export type ShopState = { code: string; name: string; listed: boolean; /** ลิงก์ตัวจัดการลงสินค้าตรงร้านนี้ (ร้านที่ยังไม่ลง) */ url: string | null };
export type ReadyTask = {
  task_id: string; task_no: string | null; title: string;
  product_code: string; product_name: string; brand: string | null;
  image_url: string | null; task_url: string;
  /** ชื่อคนรับผิดชอบ + Discord id ของคนที่ผูกบัญชีแล้ว (ใช้แท็ก) */
  people: string[]; mention_ids: string[];
  shops: ShopState[];
};

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const NO_MENTION = { parse: [] as string[] };

/** ร้านที่ยังไม่ลง = ยังต้องเตือน · ลงครบ = หยุด */
export const pendingShops = (t: Pick<ReadyTask, "shops">) => t.shops.filter((s) => !s.listed);

/** ทำรายการติดตามของวันนี้: งานที่ยังพร้อม+ยังไม่ครบ → เตือน (นับวัน) · งานที่ติดตามอยู่แล้วลงครบ → แจ้งครบ 1 ครั้ง · ที่เหลือ (ไม่พร้อมแล้ว/ปิดงาน) → เลิกติดตามเงียบ ๆ */
export function planTaskReadyDay(prev: Record<string, TaskReadyTrack>, ready: ReadyTask[], allListed: ReadyTask[], today: string) {
  const next: Record<string, TaskReadyTrack> = {};
  const remind: { task: ReadyTask; day: number }[] = [];
  for (const t of ready) {
    const p = prev[t.task_id];
    if (p?.sent === today) { next[t.task_id] = p; continue; }   // วันนี้ส่งไปแล้ว (ตัวตั้งเวลายิงซ้ำ) — ไม่ส่งซ้ำ
    const day = (p?.days ?? 0) + 1;
    next[t.task_id] = { first: p?.first ?? today, sent: today, days: day };
    remind.push({ task: t, day });
  }
  const done = allListed.filter((t) => !!prev[t.task_id]);
  return { next, remind, done };
}

function linkButtons(t: ReadyTask) {
  const buttons = pendingShops(t).filter((s) => s.url).map((s) => ({ type: 2, style: 5, label: cut(`ลง ${s.name}`, 80), url: s.url! }));
  buttons.push({ type: 2, style: 5, label: "เปิดงาน", url: t.task_url });
  const rows: { type: number; components: typeof buttons }[] = [];
  for (let i = 0; i < buttons.length && rows.length < 5; i += 5) rows.push({ type: 1, components: buttons.slice(i, i + 5) });
  return rows;
}

/** ข้อความเตือน 1 งาน: แท็กคนรับผิดชอบ + การ์ด (รูปสินค้า · ร้านที่ลงแล้ว/ยังไม่ลง) + ปุ่มลงแต่ละร้าน */
export function taskReadyMessage(t: ReadyTask, day: number, opts: { test?: boolean } = {}) {
  const listed = t.shops.filter((s) => s.listed).map((s) => `${s.name} ✓`);
  const pending = pendingShops(t).map((s) => s.name);
  const lines = [
    [t.task_no ? `งาน ${t.task_no}` : null, t.brand, t.people.length ? `คนรับผิดชอบ: ${t.people.slice(0, 4).join(", ")}` : "ยังไม่มีคนรับผิดชอบ"].filter(Boolean).join(" · "),
    listed.length ? `ลงแล้ว: ${listed.join(" · ")}` : null,
    pending.length ? `ยังไม่ลง: ${pending.join(" · ")}` : null,
  ].filter(Boolean) as string[];
  const mentions = opts.test ? [] : t.mention_ids;
  return {
    ...(mentions.length ? { content: mentions.map((id) => `<@${id}>`).join(" ") } : {}),
    embeds: [{
      author: { name: `${opts.test ? "🧪 ทดสอบ · " : ""}พร้อมลงแล้ว · เตือนวันที่ ${day}` },
      title: cut(`${t.product_code} · ${t.product_name}`, 256),
      url: t.task_url,
      description: cut(lines.join("\n"), 2000),
      color: 0x23a55a,
      ...(t.image_url ? { thumbnail: { url: t.image_url } } : {}),
    }],
    components: linkButtons(t),
    allowed_mentions: mentions.length ? { parse: [] as string[], users: mentions } : NO_MENTION,
  };
}

/** แจ้งครั้งเดียวเมื่อลงครบทุกร้านแล้ว (หยุดเตือน) — ไม่แท็กใคร */
export function taskDoneMessage(t: ReadyTask, days: number) {
  return {
    embeds: [{
      author: { name: "ลงครบทุกร้านแล้ว" },
      title: cut(`${t.product_code} · ${t.product_name}`, 256),
      url: t.task_url,
      description: cut([`ลงแล้ว: ${t.shops.map((s) => s.name).join(" · ")}`, days ? `หยุดเตือนแล้ว (เตือนไป ${days} วัน)` : "หยุดเตือนแล้ว"].join("\n"), 2000),
      color: 0x5865f2,
      ...(t.image_url ? { thumbnail: { url: t.image_url } } : {}),
    }],
    allowed_mentions: NO_MENTION,
  };
}

/** งานเกินโควตาต่อวัน → ข้อความสรุปข้อความเดียว */
export function taskReadyOverflowMessage(rest: ReadyTask[], boardUrl: string) {
  return {
    embeds: [{
      author: { name: "พร้อมลงแล้ว" },
      title: `และอีก ${rest.length} งาน`,
      url: boardUrl,
      description: cut(rest.slice(0, 15).map((t) => `• ${t.product_code} — ยังไม่ลง ${pendingShops(t).map((s) => s.name).join(", ")}`).join("\n"), 2000),
      color: 0x23a55a,
    }],
    allowed_mentions: NO_MENTION,
  };
}
