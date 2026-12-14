/**
 * บอทไลน์ Ref — กติกาล้วน (ไม่แตะฐานข้อมูล · ใช้ได้ทั้ง server และหน้าจอ) · เจ้าของเลือก 2026-12-14 ข้อ 1-5
 *
 * หัวหน้าแท็กบอทในกลุ่ม (ก่อนหรือพร้อมรูป) → รูปจากคนเดิมภายใน "ช่วงรวมรูป" = ชุดเดียว (รูปที่ไม่แท็ก = ไม่สน)
 *   → บอทถาม 2 ขั้นด้วยปุ่มตอบด่วน: รูปนี้คืออะไร (เปิดงานใหม่ / Ref ของงานที่มี / Ref คอนเทนต์ / ไม่ต้อง) → วันไหน (วันนี้/พรุ่งนี้/เลือกวัน)
 *   → สร้างของ แล้วตอบลิงก์ · ตอบด้วย reply เท่านั้น (ฟรี) ไม่ push · ไม่มีใครตอบ = ค้างใน "กล่องจากไลน์"
 * ค่าตั้งทั้งหมดอยู่ที่นี่ (normalizeRefBotSettings) — เก็บ china_app_settings skey REF_BOT_KEY · หน้าตั้งค่า = แท็บ "บอทไลน์ (Ref)" ในป๊อป Workflow
 * server: lib/line-ref-bot-server.ts · API: /api/creative-tasks/line-ref-bot · คู่มือ docs/line-ref-bot.md
 */

export const REF_BOT_KEY = "line_ref_bot";
/** โฟลเดอร์รูปใน R2 */
export const REF_BOT_FOLDER = "line-ref";

export type RefChoiceKey = "new_task" | "existing_task" | "content_ref" | "none";
/** ถามวันไหม: ask = ถาม (ขั้น 2) · today/tomorrow = ใช้ค่านี้เลยไม่ถาม · none = ไม่ใส่วัน */
export type RefDateMode = "ask" | "today" | "tomorrow" | "none";
export const REF_CHOICE_KEYS: RefChoiceKey[] = ["new_task", "existing_task", "content_ref", "none"];
export const REF_DATE_MODES: RefDateMode[] = ["ask", "today", "tomorrow", "none"];

export type RefChoice = { key: RefChoiceKey; on: boolean; label: string; label_en: string; date: RefDateMode; task_type: string | null };
export type RefBotTexts = {
  ask_kind: string; ask_task: string; ask_date: string; wait_photos: string;
  done_task: string; done_content: string; done_ref: string; dismissed: string; not_tagger: string; no_match: string;
};
export type RefBotSettings = {
  enabled: boolean;
  /** บอทที่ใช้ตอบ (key ใน line_config) · null = บอทที่ดูแลกลุ่มครีเอทีฟ */
  bot_key: string | null;
  groups: { id: string; name: string }[];
  /** ใครเรียกบอทได้: พนักงานทุกคนที่ผูกไลน์แล้ว / เฉพาะคนในรายชื่อ (ต้องผูกไลน์ด้วย) */
  callers: "linked_staff" | "listed";
  caller_ids: string[];
  /** ข้อ 2: เฉพาะคนที่แท็กกดปุ่มได้ */
  only_tagger: boolean;
  /** ข้อ 3: ช่วงรวมรูปเป็นชุดเดียว (นาที) */
  window_min: number;
  /** "Ref ของงานที่มี" เสนองานล่าสุดของคนแท็กกี่ใบ */
  recent_tasks: number;
  choices: RefChoice[];
  /** ข้อ 5: ข้อความที่บอทพูด (แก้ได้) — {n} จำนวนรูป · {name} ชื่อคนส่ง · {no} เลขงาน · {title} ชื่อ · {link} ลิงก์ · {date} วัน */
  texts: RefBotTexts;
};

export const DEFAULT_REF_TEXTS: RefBotTexts = {
  ask_kind: "ได้รับรูป {n} รูปจาก {name} 📷\nรูปชุดนี้ใช้ทำอะไรครับ?",
  ask_task: "แนบเป็น Ref ของงานไหนครับ? เลือกจากปุ่ม หรือพิมพ์ชื่องาน/เลขงานได้เลย",
  ask_date: "ต้องการวันไหนครับ?",
  wait_photos: "รับทราบครับ ส่งรูปตามมาได้เลย (ภายใน {min} นาที)",
  done_task: "✅ เปิดงานใหม่แล้ว {no} {title}\n{date}\n👉 {link}",
  done_content: "✅ ลงแผนคอนเทนต์แล้ว {no} {title}\n{date}\n👉 {link}",
  done_ref: "✅ แนบรูป {n} รูปเข้างาน {no} {title} แล้ว\n👉 {link}",
  dismissed: "รับทราบครับ ไม่ทำอะไรกับรูปชุดนี้",
  not_tagger: "ปุ่มนี้ให้ {name} (คนที่แท็ก) เป็นคนกดครับ",
  no_match: "ไม่เจองานที่ตรงกับ \"{q}\" ลองพิมพ์ใหม่ หรือเปิดในระบบ 👉 {link}",
};

const DEFAULT_CHOICES: RefChoice[] = [
  { key: "new_task", on: true, label: "เปิดงานใหม่", label_en: "New task", date: "ask", task_type: null },
  { key: "existing_task", on: true, label: "Ref ของงานที่มี", label_en: "Ref for a task", date: "none", task_type: null },
  { key: "content_ref", on: true, label: "Ref คอนเทนต์", label_en: "Content ref", date: "ask", task_type: null },
  { key: "none", on: true, label: "ไม่ต้อง", label_en: "Nothing", date: "none", task_type: null },
];

export const DEFAULT_REF_BOT: RefBotSettings = {
  enabled: false, bot_key: null, groups: [], callers: "linked_staff", caller_ids: [],
  only_tagger: true, window_min: 5, recent_tasks: 3, choices: DEFAULT_CHOICES, texts: DEFAULT_REF_TEXTS,
};

const s = (v: unknown) => String(v ?? "").trim();
const clamp = (n: unknown, lo: number, hi: number, d: number) => { const x = Math.round(Number(n)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** id กลุ่มไลน์ (C + ตัวอักษร) */
export const isLineGroupId = (v: unknown) => /^[A-Za-z0-9]{10,80}$/.test(s(v));

/** ทำความสะอาดค่าตั้งที่อ่านจาก DB / ส่งจากหน้าจอ — ค่าที่ขาด/ผิด = ค่าเริ่ม · ลำดับปุ่มตามที่จัด (ปุ่มที่หายเติมท้าย) */
export function normalizeRefBotSettings(raw: unknown): RefBotSettings {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const groups = (Array.isArray(r.groups) ? r.groups : []).flatMap((g) => {
    const o = (g ?? {}) as Record<string, unknown>; const id = s(o.id);
    if (!isLineGroupId(id) || seen.has(id)) return [];
    seen.add(id); return [{ id, name: s(o.name).slice(0, 80) }];
  }).slice(0, 20);
  const rawChoices = Array.isArray(r.choices) ? (r.choices as Record<string, unknown>[]) : [];
  const choices: RefChoice[] = [];
  for (const c of rawChoices) {
    const key = s(c?.key) as RefChoiceKey;
    if (!REF_CHOICE_KEYS.includes(key) || choices.some((x) => x.key === key)) continue;
    const d = DEFAULT_CHOICES.find((x) => x.key === key)!;
    const date = REF_DATE_MODES.includes(s(c.date) as RefDateMode) ? (s(c.date) as RefDateMode) : d.date;
    choices.push({
      key, on: c.on !== false,
      label: s(c.label).slice(0, 20) || d.label, label_en: s(c.label_en).slice(0, 20) || d.label_en,
      date: key === "existing_task" || key === "none" ? "none" : date,
      task_type: key === "new_task" ? s(c.task_type).slice(0, 60) || null : null,
    });
  }
  for (const d of DEFAULT_CHOICES) if (!choices.some((x) => x.key === d.key)) choices.push({ ...d });
  const tx = (r.texts && typeof r.texts === "object" ? r.texts : {}) as Record<string, unknown>;
  const texts = Object.fromEntries((Object.keys(DEFAULT_REF_TEXTS) as (keyof RefBotTexts)[]).map((k) => [k, s(tx[k]).slice(0, 500) || DEFAULT_REF_TEXTS[k]])) as RefBotTexts;
  return {
    enabled: r.enabled === true,
    bot_key: s(r.bot_key) || null,
    groups,
    callers: r.callers === "listed" ? "listed" : "linked_staff",
    caller_ids: [...new Set((Array.isArray(r.caller_ids) ? r.caller_ids : []).map(s).filter((x) => UUID.test(x)))].slice(0, 100),
    only_tagger: r.only_tagger !== false,
    window_min: clamp(r.window_min, 1, 30, 5),
    recent_tasks: clamp(r.recent_tasks, 1, 5, 3),
    choices, texts,
  };
}

/** ปุ่มที่เปิดใช้ ตามลำดับ */
export const activeChoices = (cfg: RefBotSettings) => cfg.choices.filter((c) => c.on);

/** เติมค่าลงข้อความ {key} — ไม่มีค่า = ว่าง · บรรทัดที่ว่างทั้งบรรทัดหลังเติมจะถูกตัดทิ้ง */
export function fillRefText(tpl: string, vals: Record<string, string | number | null | undefined>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => (vals[k] == null ? "" : String(vals[k])))
    .split("\n").map((l) => l.replace(/[ \t]+$/g, "")).filter((l) => l.trim() !== "").join("\n").trim();
}

// ---------------------------------------------------------------- แท็กบอท

type Mentionee = { index?: number; length?: number; type?: string; userId?: string; isSelf?: boolean };
export type RefTextMessage = { type?: string; text?: string; mention?: { mentionees?: Mentionee[] } };

/** ข้อความนี้แท็กบอทไหม (LINE ส่ง isSelf = true เมื่อแท็กบัญชีบอทเอง) */
export function mentionsBot(m: RefTextMessage | undefined): boolean {
  return !!m && m.type === "text" && (m.mention?.mentionees ?? []).some((x) => x?.isSelf === true);
}

/** ตัดชื่อที่แท็กบอทออกจากข้อความ (ที่เหลือ = บรีฟ) */
export function stripBotMention(m: RefTextMessage | undefined): string {
  const text = String(m?.text ?? "");
  const cuts = (m?.mention?.mentionees ?? []).filter((x) => x?.isSelf && Number.isFinite(x.index) && Number.isFinite(x.length))
    .sort((a, b) => Number(b.index) - Number(a.index));
  let out = text;
  for (const c of cuts) out = out.slice(0, Number(c.index)) + out.slice(Number(c.index) + Number(c.length));
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

// ---------------------------------------------------------------- ปุ่มตอบด่วน (postback)

export type RefPostback =
  | { batchId: string; op: "k"; value: RefChoiceKey }
  | { batchId: string; op: "t"; value: string }
  | { batchId: string; op: "d"; value: "today" | "tomorrow" | "pick" | "none" };

/** ข้อมูลปุ่ม: lrb|<batch>|<op>|<value> */
export const refPostbackData = (batchId: string, op: RefPostback["op"], value: string) => `lrb|${batchId}|${op}|${value}`;

export function parseRefPostback(data: unknown): RefPostback | null {
  const p = s(data).split("|");
  if (p.length !== 4 || p[0] !== "lrb" || !UUID.test(p[1])) return null;
  const [, batchId, op, value] = p;
  if (op === "k" && REF_CHOICE_KEYS.includes(value as RefChoiceKey)) return { batchId, op, value: value as RefChoiceKey };
  if (op === "t" && UUID.test(value)) return { batchId, op, value };
  if (op === "d" && ["today", "tomorrow", "pick", "none"].includes(value)) return { batchId, op, value: value as "today" | "tomorrow" | "pick" | "none" };
  return null;
}

/** ป้ายปุ่มไลน์ยาวได้ไม่เกิน 20 ตัว */
const qrLabel = (v: string) => (Array.from(v).length > 20 ? Array.from(v).slice(0, 19).join("") + "…" : v);
type QuickItem = Record<string, unknown>;
const postbackItem = (label: string, data: string): QuickItem =>
  ({ type: "action", action: { type: "postback", label: qrLabel(label), data, displayText: label.slice(0, 300) } });

/** ข้อความ + ปุ่มตอบด่วน (ไม่เกิน 13 ปุ่ม) */
export const quickText = (text: string, items: QuickItem[]) =>
  ({ type: "text", text: text.slice(0, 4900), ...(items.length ? { quickReply: { items: items.slice(0, 13) } } : {}) });

/** ขั้น 1: รูปนี้คืออะไร */
export function askKindMessage(cfg: RefBotSettings, batchId: string, n: number, name: string | null) {
  const items = activeChoices(cfg).map((c) => postbackItem(c.label, refPostbackData(batchId, "k", c.key)));
  return quickText(fillRefText(cfg.texts.ask_kind, { n, name: name || "คุณ" }), items);
}

/** ขั้น 2: วันไหน (เลือกวัน = ปฏิทินของไลน์ · วันที่กลับมาใน postback.params.date) */
export function askDateMessage(cfg: RefBotSettings, batchId: string, today: string) {
  return quickText(cfg.texts.ask_date, [
    postbackItem("วันนี้", refPostbackData(batchId, "d", "today")),
    postbackItem("พรุ่งนี้", refPostbackData(batchId, "d", "tomorrow")),
    { type: "action", action: { type: "datetimepicker", label: "เลือกวัน", data: refPostbackData(batchId, "d", "pick"), mode: "date", initial: today, min: today } },
    postbackItem("ไม่ระบุวัน", refPostbackData(batchId, "d", "none")),
  ]);
}

/** "Ref ของงานที่มี": ปุ่มงานล่าสุด (เลขงาน · ชื่อ) */
export function askTaskMessage(cfg: RefBotSettings, batchId: string, tasks: { id: string; task_no: string | null; title: string | null }[], text?: string) {
  const items = tasks.map((x) => postbackItem(`${s(x.task_no)} ${s(x.title)}`.trim() || "งาน", refPostbackData(batchId, "t", x.id)));
  return quickText(text ?? cfg.texts.ask_task, items);
}

// ---------------------------------------------------------------- วันที่ / ชื่อ

/** วันนี้ตามเวลาไทย (YYYY-MM-DD) — ไม่พึ่ง timezone ของเครื่อง */
export function bangkokDate(now = Date.now(), plusDays = 0): string {
  return new Date(now + 7 * 3600_000 + plusDays * 86400_000).toISOString().slice(0, 10);
}
export const isIsoDate = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(s(v)) && !Number.isNaN(Date.parse(s(v)));

/** วันจากคำตอบ/ค่าเริ่มของปุ่ม → YYYY-MM-DD หรือ null */
export function resolveRefDate(mode: RefDateMode | "pick", picked: string | null, now = Date.now()): string | null {
  if (mode === "today") return bangkokDate(now);
  if (mode === "tomorrow") return bangkokDate(now, 1);
  if (mode === "pick") return isIsoDate(picked) ? s(picked) : null;
  return null;
}

/** วันแบบอ่านง่าย 15/12/2026 */
export const fmtRefDate = (iso: string | null) => (iso && isIsoDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** ชื่องาน/แผน จากบรีฟ (บรรทัดแรก ≤ 80) · ไม่มีบรีฟ = "Ref จากไลน์ · ชื่อ · วันที่" */
export function refTitle(brief: string | null | undefined, sender: string | null, today: string): string {
  const first = s(brief).split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  if (first) return Array.from(first).length > 80 ? Array.from(first).slice(0, 79).join("") + "…" : first;
  return `Ref จากไลน์${sender ? ` · ${sender}` : ""} · ${fmtRefDate(today)}`;
}

/** ข้อความเช็กว่า "งานที่มี" ที่พิมพ์มาเป็นเลขงานไหม (เช่น T-2026-00012 / 12) */
export function taskQueryParts(q: string): { no: string | null; text: string } {
  const t = s(q).slice(0, 80);
  const m = t.match(/[A-Za-z]{1,4}-?\d{2,4}-?\d{1,6}/);
  return { no: m ? m[0] : /^\d{1,6}$/.test(t) ? t : null, text: t };
}

/** สรุปสถานะชุดเป็นภาษาคน (กล่องจากไลน์) */
export function refStepLabel(step: string, tr: (th: string, en: string) => string): string {
  if (step === "kind") return tr("รอเลือกว่าคืออะไร", "Waiting: what is this");
  if (step === "task") return tr("รอเลือกงาน", "Waiting: which task");
  if (step === "date") return tr("รอเลือกวัน", "Waiting: which date");
  return tr("กำลังรับรูป", "Collecting photos");
}
