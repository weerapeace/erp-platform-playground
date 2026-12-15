/**
 * 💬 แจ้ง Discord ตามเหตุการณ์ — ตรรกะล้วน (ไม่มี "use client" · หน้าจอ/เซิร์ฟเวอร์/เทสต์ import ได้)
 *   เจ้าของขอ 2026-12-06 (สเปก "Discord notifications for the ERP") · เลือกหน้าตั้งค่าแบบตาราง + ข้อเสนอ 1 ส่งใหม่ · 2 ดูตัวอย่าง · 3 ใช้ห้องเดียวทุกเรื่อง · 5 สรุปรายวัน
 *   8 เหตุการณ์ (DISCORD_EVENTS) · ไม่แท็กใคร · ช่วงเวลาเงียบ (เก็บไว้ส่งรวมตอนจบ) · กันซ้ำด้วย dedupe_key · ส่งพลาดลองใหม่เอง
 *   ข้อ 2 (รูป Parent SKU) + ข้อ 8 (SAMPLE Images) ใช้ตัวส่งการ์ดรูปเดิม (lib/parent-photo-discord · lib/sample-discord) — ที่นี่คุมแค่ช่วงเงียบให้
 *   ตัวส่งจริง/คิว = lib/discord-events-server · ค่าตั้ง china_app_settings skey = DISCORD_EVENTS_KEY · เทสต์ lib/__tests__/discord-events.test.ts
 */

export const DISCORD_EVENTS_KEY = "discord_event_rules";

export type DiscordEventKey =
  | "task_created" | "parent_photo" | "desc_done" | "product_posted"
  | "calendar_due" | "calendar_posted" | "content_album" | "sample_images" | "tv_offline" | "customer_files" | "social_post_failed" | "flow_rule" | "task_review";

import { buildCardMessage, cardColor, cleanCard, type DiscordCardSpec } from "@/lib/discord-card";
import type { EvDoc } from "@/lib/doc-events";
import { toPlainText } from "@/lib/msg-format";

export type DiscordEventDef = {
  key: DiscordEventKey;
  no: number;
  label: string;
  where: string;
  /** "text" = ข้อความตามแม่แบบ (แก้ได้) · "card" = การ์ดรูปของระบบเดิม (แก้ข้อความไม่ได้) */
  kind: "text" | "card";
  /** ต่อกับระบบแล้วหรือยัง (false = ตั้งค่าไว้ก่อนได้ แต่ยังไม่มีอะไรส่งมา) */
  live: boolean;
  vars: { key: string; label: string }[];
  defaultTpl: string;
  /** ข้อความตัวอย่าง (ดูตัวอย่าง / ส่งทดสอบ) */
  sample: Record<string, string>;
};

const V = (key: string, label: string) => ({ key, label });

export const DISCORD_EVENTS: DiscordEventDef[] = [
  {
    key: "task_created", no: 1, label: "เพิ่มงานใน จัดการงาน", where: "WIP / Task Manager", kind: "text", live: true,
    vars: [V("task_no", "เลขงาน"), V("title", "ชื่องาน"), V("brand", "แบรนด์"), V("assignees", "ผู้รับผิดชอบ"), V("due", "กำหนดส่ง"), V("by", "คนเพิ่ม"), V("link", "ลิงก์")],
    defaultTpl: "🆕 งานใหม่ {task_no} {title}\nแบรนด์ {brand} · ผู้รับผิดชอบ {assignees} · กำหนดส่ง {due}\nเพิ่มโดย {by}\n🔗 {link}",
    sample: { task_no: "T-0412", title: "ปกสมุดลายแมว", brand: "Louis Montini", assignees: "Patty, Mint", due: "12 ธ.ค.", by: "Patty" },
  },
  {
    key: "parent_photo", no: 2, label: "อัปรูป Parent SKU ใน WIP", where: "WIP · รูปสินค้า", kind: "card", live: true,
    vars: [], defaultTpl: "", sample: {},
  },
  {
    key: "desc_done", no: 3, label: "ทำรายละเอียดสินค้าเสร็จ", where: "WIP · ทำรายละเอียดสินค้า", kind: "text", live: true,
    vars: [V("product", "รหัสสินค้า"), V("name", "ชื่อสินค้า"), V("task_no", "เลขงาน"), V("by", "คนทำ"), V("readiness", "ความพร้อม x/8"), V("link", "ลิงก์")],
    defaultTpl: "✅ ทำรายละเอียดเสร็จ {product} {name}\nงาน {task_no} · โดย {by} · ความพร้อม {readiness}\n🔗 {link}",
    sample: { product: "KCPB018", name: "กระเป๋าสตางค์หนังวัว", task_no: "T-0398", by: "Mint", readiness: "6/8" },
  },
  {
    key: "product_posted", no: 4, label: "ลงสินค้าแล้ว", where: "ลงสินค้าบนแพลตฟอร์ม", kind: "text", live: true,
    vars: [V("product", "รหัสสินค้า"), V("name", "ชื่อสินค้า"), V("platforms", "ร้าน"), V("by", "คนลง"), V("link", "ลิงก์")],
    defaultTpl: "🛍️ ลงสินค้าแล้ว {product} {name}\nร้าน {platforms} · โดย {by}\n🔗 {link}",
    sample: { product: "KCPB018", name: "กระเป๋าสตางค์หนังวัว", platforms: "Shopee, TikTok", by: "Patty" },
  },
  {
    key: "calendar_due", no: 5, label: "ปฏิทิน: ใกล้ถึงวัน", where: "ปฏิทินคอนเทนต์ · แผนงาน", kind: "text", live: true,
    vars: [V("item", "รายการ"), V("date", "วันที่"), V("days_left", "เหลือกี่วัน"), V("owner", "ผู้รับผิดชอบ"), V("link", "ลิงก์")],
    defaultTpl: "⏰ {item} — {days_left} ({date})\nผู้รับผิดชอบ {owner}\n🔗 {link}",
    sample: { item: "โพสต์ลดราคา 12.12", date: "12 ธ.ค.", days_left: "อีก 3 วัน", owner: "Mint" },
  },
  {
    key: "calendar_posted", no: 6, label: "ปฏิทิน: โพสต์แล้ว", where: "ปฏิทินคอนเทนต์", kind: "text", live: true,
    vars: [V("title", "ชื่อโพสต์"), V("platform", "ช่องทาง"), V("time", "เวลา"), V("link", "ลิงก์")],
    defaultTpl: "📣 โพสต์แล้ว {title}\n{platform} · {time}\n🔗 {link}",
    sample: { title: "รีวิวกระเป๋ารุ่นใหม่", platform: "Facebook", time: "10:30" },
  },
  {
    key: "content_album", no: 7, label: "Content: อัปอัลบั้ม", where: "คลังอัลบั้ม Content", kind: "text", live: true,
    vars: [V("album", "ชื่ออัลบั้ม"), V("brand", "แบรนด์"), V("count", "จำนวนรูป/วิดีโอ"), V("by", "คนอัป"), V("link", "ลิงก์")],
    defaultTpl: "🖼️ อัปอัลบั้ม {album} ({brand})\n{count} · อัปโดย {by}\n🔗 {link}",
    sample: { album: "KCPB018-1", brand: "Louis Montini", count: "12 รูป · 2 วิดีโอ", by: "Fah" },
  },
  {
    key: "sample_images", no: 8, label: "SAMPLE Images: เพิ่มอัลบั้ม/รูป", where: "เมนู SAMPLE Images", kind: "card", live: true,
    vars: [], defaultTpl: "", sample: {},
  },
  {
    // สเปก 7 ทีวีโรงงาน (2026-12-06): หน้าทีวีส่งสัญญาณทุก ~1 นาที · เงียบเกินเวลาที่ตั้ง (/admin/tv) → แจ้ง · ช่วงกลางคืนของทีวีไม่แจ้ง
    key: "tv_offline", no: 9, label: "ทีวีโรงงานหลุด / ข้อมูลไม่อัปเดต", where: "ทีวีโรงงาน (/admin/tv)", kind: "text", live: true,
    vars: [V("tv", "ชื่อทีวี"), V("last_seen", "เห็นล่าสุด"), V("minutes", "เงียบมากี่นาที"), V("link", "ลิงก์")],
    defaultTpl: "📺 ทีวีโรงงานหลุด: {tv}\nไม่ได้รับสัญญาณมา {minutes} (เห็นล่าสุด {last_seen}) — จอค้างหรือเน็ตหลุด ลองถอดปลั๊กกล่องแล้วเสียบใหม่\n🔗 {link}",
    sample: { tv: "ทีวีโรงงาน 1", last_seen: "6 ธ.ค. 14:32", minutes: "15 นาที" },
  },
  {
    // รอบ 6 คลังไฟล์ (2026-12-06): บอทในกลุ่มแชตลูกค้าเก็บไฟล์เข้าคลัง → แจ้ง 1 ครั้งต่ออัลบั้ม (lib/customer-files-server)
    key: "customer_files", no: 10, label: "ลูกค้าส่งไฟล์ในกลุ่มแชต", where: "คลังไฟล์ · ไฟล์จากลูกค้า", kind: "text", live: true,
    vars: [V("customer", "ลูกค้า"), V("count", "จำนวนไฟล์"), V("files", "ชื่อไฟล์"), V("sender", "คนส่ง"), V("text", "ข้อความที่ส่งมา"), V("link", "ลิงก์")],
    defaultTpl: "📥 {customer} ส่งไฟล์ {count} ไฟล์ ({sender})\n{files}\n💬 {text}\n🔗 {link}",
    sample: { customer: "ร้านสมใจ", count: "3", files: "logo-final.ai, ตัวอย่าง.jpg, mockup.psd", sender: "คุณแพร", text: "ทำแบบนี้ให้หน่อย สลักชื่อด้านหลัง" },
  },
  {
    // สเปกโพสต์ทุกแพลตฟอร์ม รอบ 1 (2026-12-07 ข้อเสนอ 2): คิวโพสต์ FB/IG ล้ม หรือการเชื่อมต่อเพจหมดอายุ (lib/social-publish/queue)
    key: "social_post_failed", no: 11, label: "โพสต์โซเชียลล้ม / การเชื่อมต่อหมดอายุ", where: "คิวโพสต์ Facebook / Instagram", kind: "text", live: true,
    vars: [V("title", "ชื่อโพสต์"), V("platform", "ช่องทาง"), V("reason", "สาเหตุ"), V("by", "คนตั้งคิว"), V("link", "ลิงก์")],
    defaultTpl: "⚠️ โพสต์ {platform} ไม่สำเร็จ: {title}\nสาเหตุ: {reason}\nตั้งคิวโดย {by}\n🔗 {link}",
    sample: { title: "รีวิวกระเป๋ารุ่นใหม่", platform: "Instagram", reason: "การเชื่อมต่อเพจหมดอายุ — เชื่อมต่อใหม่ที่หน้าบัญชีแพลตฟอร์ม", by: "Mint" },
  },
  {
    key: "flow_rule", no: 12, label: "กฎเส้นทางงาน (แจ้ง Discord)", where: "แดชบอร์ดผลิต · เส้นทางงาน › กฎ", kind: "text", live: true,
    vars: [V("rule", "ชื่อกฎ"), V("title", "เหตุการณ์"), V("body", "รายละเอียด"), V("link", "ลิงก์")],
    defaultTpl: "🔔 {title}\n{body}\nกฎ: {rule}\n🔗 {link}",
    sample: { rule: "ใบสั่งผลิตเกินกำหนด", title: "ใบสั่งผลิตเกินกำหนด 3 ใบ", body: "· MO2569-12-031 เกิน 4 วัน\n· MO2569-12-044 เกิน 2 วัน" },
  },
  {
    // การ์ดส่งตรวจมีปุ่ม อนุมัติ / ขอแก้ / เปิดในระบบ (หน้าตาคงที่ · lib/task-review-card-server) ส่งไปห้องนี้ · ข้อความด้านล่าง = ข้อความเตือนเมื่อรอนานเกินเวลา
    key: "task_review", no: 13, label: "ส่งตรวจงาน (ปุ่มอนุมัติ/ขอแก้) + เตือนรอนาน", where: "จัดการงาน · ปุ่มส่งงาน", kind: "text", live: true,
    vars: [V("task_no", "เลขงาน"), V("title", "ชื่องาน"), V("hours", "รอมากี่ชั่วโมง"), V("reviewers", "ผู้ตรวจ"), V("by", "คนส่ง"), V("link", "ลิงก์")],
    defaultTpl: "⏰ งาน {task_no} {title} รออนุมัติเกิน {hours} ชม.\nส่งโดย {by} · ผู้ตรวจ {reviewers}\n🔗 {link}",
    sample: { task_no: "CT-202612-0012", title: "เพิ่มสี MGN161-10", hours: "24", reviewers: "คุณเอ", by: "น้องฝน" },
  },
];

export const discordEventDef = (key: string): DiscordEventDef | undefined => DISCORD_EVENTS.find((e) => e.key === key);
export const isDiscordEventKey = (key: string): key is DiscordEventKey => DISCORD_EVENTS.some((e) => e.key === key);

export type DiscordEventRule = {
  enabled: boolean;
  channel_id: string | null;
  channel_name: string | null;
  /** แม่แบบข้อความ (null = ใช้ข้อความเดิมของระบบ) */
  template: string | null;
  /** ส่งทันทีแม้อยู่ในช่วงเวลาเงียบ */
  ignore_quiet: boolean;
  /** เก็บไว้ส่งเป็นสรุปวันละครั้ง (เวลา digest_time) แทนส่งทีละข้อความ */
  digest: boolean;
  /** ส่งแบบการ์ด (ตัวแก้การ์ดกลาง DiscordCardEditor) · null = ข้อความธรรมดา · บรรทัดแรกของข้อความ = หัวการ์ด */
  card?: DiscordCardSpec | null;
};

/** เอกสารที่เหตุการณ์นี้เกี่ยวข้อง (ตัวแก้การ์ดกลางใช้เลือกสี/ช่อง) — ไม่ผูกเอกสารจริง ปุ่มในการ์ดจึงมีแค่ "เปิดเอกสาร" */
const EVENT_DOC: Partial<Record<DiscordEventKey, EvDoc>> = {
  task_created: "task", desc_done: "task", product_posted: "task", task_review: "task", flow_rule: "task",
  calendar_due: "post", calendar_posted: "post", content_album: "post", social_post_failed: "post",
};
export const discordEventDoc = (key: DiscordEventKey): EvDoc => EVENT_DOC[key] ?? "task";
export type DiscordQuiet = { on: boolean; from: string; to: string; /** 0 = อาทิตย์ … 6 = เสาร์ (วันของ "เวลาเริ่ม") */ days: number[] };
export type DiscordEventSettings = {
  rules: Record<DiscordEventKey, DiscordEventRule>;
  quiet: DiscordQuiet;
  /** เตือนล่วงหน้ากี่วัน (0 = วันนั้น) — ใช้กับข้อ 5 */
  remind_days: number[];
  /** เวลาส่งสรุปรายวัน (HH:MM เวลาไทย) */
  digest_time: string;
  updated_at: string | null;
  updated_by: string | null;
};

export const DEFAULT_QUIET: DiscordQuiet = { on: true, from: "22:00", to: "07:00", days: [0, 1, 2, 3, 4, 5, 6] };
export const DEFAULT_REMIND_DAYS = [3, 0];
export const DEFAULT_DIGEST_TIME = "18:00";
export const TIME_ZONE = "Asia/Bangkok";
/** เวลาไทย = UTC+7 ตลอดปี (ไม่มีเวลาออมแสง) */
const TZ_OFFSET_MIN = 7 * 60;

const SNOWFLAKE = /^\d{15,25}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function cleanRule(v: unknown): DiscordEventRule {
  const o = obj(v);
  const ch = str(o.channel_id);
  const okCh = !!ch && SNOWFLAKE.test(ch);
  const tpl = typeof o.template === "string" && o.template.trim() ? o.template.slice(0, 1500) : null;
  return {
    enabled: o.enabled === true && okCh,
    channel_id: okCh ? ch : null,
    channel_name: okCh ? str(o.channel_name)?.slice(0, 100) ?? null : null,
    template: tpl,
    ignore_quiet: o.ignore_quiet === true,
    digest: o.digest === true,
    card: o.card ? cleanCard(o.card) ?? null : null,
  };
}

export function cleanQuiet(v: unknown): DiscordQuiet {
  const o = obj(v);
  if (!Object.keys(o).length) return { ...DEFAULT_QUIET, days: [...DEFAULT_QUIET.days] };
  const days = Array.isArray(o.days) ? [...new Set(o.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [...DEFAULT_QUIET.days];
  return {
    on: o.on !== false,
    from: typeof o.from === "string" && HHMM.test(o.from) ? o.from : DEFAULT_QUIET.from,
    to: typeof o.to === "string" && HHMM.test(o.to) ? o.to : DEFAULT_QUIET.to,
    days,
  };
}

export function cleanDiscordEventSettings(v: unknown): DiscordEventSettings {
  const o = obj(v);
  const r = obj(o.rules);
  const rules = Object.fromEntries(DISCORD_EVENTS.map((e) => [e.key, cleanRule(r[e.key])])) as Record<DiscordEventKey, DiscordEventRule>;
  const remind = Array.isArray(o.remind_days)
    ? [...new Set(o.remind_days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 30))].sort((a, b) => b - a)
    : [...DEFAULT_REMIND_DAYS];
  return {
    rules,
    quiet: cleanQuiet(o.quiet),
    remind_days: remind.length ? remind : [...DEFAULT_REMIND_DAYS],
    digest_time: typeof o.digest_time === "string" && HHMM.test(o.digest_time) ? o.digest_time : DEFAULT_DIGEST_TIME,
    updated_at: str(o.updated_at),
    updated_by: str(o.updated_by),
  };
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** เวลาไทยของ Date: นาทีของวัน + วันในสัปดาห์ */
export function bangkokClock(d: Date): { min: number; dow: number; ymd: string } {
  const t = new Date(d.getTime() + TZ_OFFSET_MIN * 60_000);
  return { min: t.getUTCHours() * 60 + t.getUTCMinutes(), dow: t.getUTCDay(), ymd: t.toISOString().slice(0, 10) };
}

/**
 * ตอนนี้อยู่ในช่วงเวลาเงียบไหม — days = วันของ "เวลาเริ่ม" (เช่น ติ๊กศุกร์ 22:00→07:00 = เงียบคืนศุกร์ถึงเช้าเสาร์)
 * from = to หรือปิด = ไม่เงียบ
 */
export function isQuietAt(q: DiscordQuiet, d: Date): boolean {
  if (!q.on || !q.days.length) return false;
  const f = toMin(q.from), t = toMin(q.to);
  if (f === t) return false;
  const { min, dow } = bangkokClock(d);
  if (f < t) return min >= f && min < t && q.days.includes(dow);
  if (min >= f) return q.days.includes(dow);                // ช่วงข้ามเที่ยงคืน: ก่อนเที่ยงคืน = วันนี้
  if (min < t) return q.days.includes((dow + 6) % 7);        // หลังเที่ยงคืน = นับเป็นวันก่อน
  return false;
}

/** จุดตัดสรุปรายวันล่าสุด (ISO) — ของที่สร้างก่อนเวลานี้ถึงคิวส่งสรุป */
export function lastDigestBoundary(digestTime: string, now: Date): string {
  const { min, ymd } = bangkokClock(now);
  const dt = toMin(HHMM.test(digestTime) ? digestTime : DEFAULT_DIGEST_TIME);
  const base = Date.parse(`${ymd}T00:00:00Z`) - TZ_OFFSET_MIN * 60_000;   // เที่ยงคืนเวลาไทยของวันนี้ (เป็น UTC)
  const today = base + dt * 60_000;
  return new Date(min >= dt ? today : today - 86400_000).toISOString();
}

/** รอบส่งใหม่เมื่อพลาด: 1 · 5 · 15 · 60 · 180 นาที แล้วเลิก (กด "ส่งใหม่" เองได้) */
export const RETRY_MINUTES = [1, 5, 15, 60, 180];
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;
export function nextRetryAt(attempts: number, now: Date): string | null {
  const m = RETRY_MINUTES[attempts - 1];
  return m == null ? null : new Date(now.getTime() + m * 60_000).toISOString();
}

export function templateOf(def: DiscordEventDef, rule: Pick<DiscordEventRule, "template"> | null | undefined): string {
  return rule?.template?.trim() ? rule.template : def.defaultTpl;
}

/** แทน {ตัวแปร} · ไม่มีค่า = "-" · ลบ @ กันแท็ก (เจ้าของ: ไม่แท็กใคร) */
export function renderDiscordTemplate(tpl: string, vars: Record<string, unknown>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    const s = Array.isArray(v) ? v.filter(Boolean).join(", ") : v == null || v === "" ? "" : String(v);
    return s.trim() ? s : "-";
  }).replace(/@(everyone|here)/gi, "@​$1").replace(/<@[!&]?\d+>/g, "").slice(0, 1900);
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const firstLine = (s: string) => s.split("\n").find((l) => l.trim() && !/^🔗/.test(l.trim()))?.trim() ?? s.trim();

export type OutboxItem = { id: string; event_key: string; vars: Record<string, unknown>; link: string | null; created_at: string };

/** 1 รายการ = ข้อความเต็มตามแม่แบบ · หลายรายการ (ช่วงเงียบ/สรุปรายวัน/ส่งพร้อมกัน) = ข้อความรวม 1 ข้อความ */
/** ข้อความ (แทนตัวแปรแล้ว) → หัว/เนื้อ/ช่อง ของการ์ด — อีโมจิของบอทในหัวการ์ดไม่ขึ้น → ย้ายไปต้นเนื้อหา */
export function eventCardParts(text: string, spec: DiscordCardSpec, vars: Record<string, unknown>): { title: string; body: string; fields: { name: string; value: string }[] } {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.trim());
  let title = i >= 0 ? lines[i].trim() : "";
  let body = (i >= 0 ? lines.slice(i + 1) : []).join("\n").trim();
  const appEmoji = /<a?:\w+:\d+>/g;
  const moved = title.match(appEmoji);
  if (moved) { title = title.replace(appEmoji, "").replace(/\s{2,}/g, " ").trim(); body = `${moved.join("")} ${body}`.trim(); }
  const fields = spec.fields.map((f) => ({ name: f.name, value: renderDiscordTemplate(f.value, vars) }));
  return { title: title.replace(/^#+\s*/, "").slice(0, 240), body, fields };
}

export function buildDiscordMessage(def: DiscordEventDef, rule: Pick<DiscordEventRule, "template" | "card"> | null, items: OutboxItem[], opts: { digest?: boolean; test?: boolean } = {}) {
  const tpl = templateOf(def, rule);
  const tag = opts.test ? "🧪 ทดสอบ · " : "";
  if (items.length === 1 && !opts.digest) {
    const it = items[0];
    // การ์ดที่ตัวแก้การ์ดกลางประกอบมาแล้ว (lib/discord-card · กฎแจ้งเตือน) — ส่งตามนั้นเลย
    const card = it.vars.card as { embeds?: unknown[]; content?: string; components?: unknown[]; flags?: number; allowed_mentions?: { parse?: unknown; users?: unknown } } | undefined;
    // V2 (รอบ 7) ไม่มี content/embeds → ดูจาก flags · แท็กคน: คงรายชื่อที่การ์ดอนุญาต (ห้าม @everyone เสมอ)
    if (card && typeof card === "object" && (Array.isArray(card.embeds) || typeof card.content === "string" || (typeof card.flags === "number" && Array.isArray(card.components)))) {
      const users = Array.isArray(card.allowed_mentions?.users) ? (card.allowed_mentions!.users as unknown[]).filter((u): u is string => typeof u === "string" && /^\d{5,25}$/.test(u)).slice(0, 20) : [];
      return { ...card, allowed_mentions: users.length ? { parse: [] as string[], users } : { parse: [] as string[] } };
    }
    if (rule?.card && def.kind === "text") {
      const vars = { ...it.vars, link: it.link ?? "" };
      const p = eventCardParts(renderDiscordTemplate(tpl, vars), rule.card, vars);
      return buildCardMessage({ spec: rule.card, ...p, color: cardColor(rule.card, null), open: it.link, test: opts.test });
    }
    return { content: cut(tag + renderDiscordTemplate(tpl, { ...it.vars, link: it.link ?? "" }), 2000), allowed_mentions: { parse: [] as string[] } };
  }
  const head = `${tag}${opts.digest ? "สรุปวันนี้ · " : ""}${def.label} ${items.length} รายการ`;
  const max = 15;
  const lines = items.slice(0, max).map((it) => {
    const line = firstLine(renderDiscordTemplate(tpl, { ...it.vars, link: "" }));
    return `• ${cut(line, 140)}${it.link ? ` — <${it.link}>` : ""}`;
  });
  if (items.length > max) lines.push(`…และอีก ${items.length - max} รายการ`);
  return { content: cut([`**${head}**`, ...lines].join("\n"), 2000), allowed_mentions: { parse: [] as string[] } };
}

/** สรุปที่ผู้ใช้อ่านในประวัติ (1 บรรทัด) */
export function outboxSummary(item: Pick<OutboxItem, "event_key" | "vars">, rule?: Pick<DiscordEventRule, "template"> | null): string {
  const def = discordEventDef(item.event_key);
  if (!def || def.kind === "card") return String(item.vars.summary ?? def?.label ?? item.event_key);
  return cut(firstLine(toPlainText(renderDiscordTemplate(templateOf(def, rule ?? null), { ...item.vars, link: "" })).replace(/\{i:[a-z0-9-]+\}\s?/g, "")), 160);
}
