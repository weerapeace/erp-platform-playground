/**
 * 📧→📋 อีเมลเป็นงาน (ส่วนกติกา · pure ไม่แตะฐานข้อมูล) — เจ้าของสั่ง 2026-12-14
 *   เมลจากแพลตฟอร์ม (เช่น Shopee แจ้ง "หมวดหมู่ไม่ถูกต้อง") → ตรงกฎ → สร้างงาน (ประเภท "อื่น ๆ") + ครบกำหนด + แจ้งเตือน
 *   ตัวทำงานจริง = lib/mail-task-server · หน้าตั้งค่า = /tasks/mail-rules (components/mail-tasks) · คู่มือ docs/mail-tasks.md
 *   อ่านเมลผ่านการเชื่อม Gmail ของกลาง (lib/gmail-api · ตาราง gmail_connections · อ่านอย่างเดียว)
 */

export type MailPriority = "low" | "normal" | "high" | "urgent";

export type MailRuleAction = {
  /** สร้างงาน (ปิด = แจ้งเตือนอย่างเดียว) */
  task: boolean;
  task_type: string;
  assignee_ids: string[];
  /** ครบกำหนดภายใน N วันนับจากวันที่เมลเข้า (null = ไม่ตั้ง) */
  due_days: number | null;
  priority: MailPriority;
  /** ชื่องาน — ตัวแปร {platform} {subject} {sku} */
  title_tpl: string;
  /** แจ้งกระดิ่งเพิ่ม (นอกจากผู้รับผิดชอบที่ระบบแจ้งเองอยู่แล้ว) */
  notify_ids: string[];
  /** เมลเรื่องเดิมภายใน N วัน = เพิ่มโน้ตในงานเดิมแทนสร้างใหม่ (0 = สร้างใหม่ทุกฉบับ) */
  merge_days: number;
};

export type MailRule = {
  id: string;
  name: string;
  name_en: string;
  enabled: boolean;
  /** กล่องที่ใช้กฎนี้ (ว่าง = ทุกกล่องที่เลือกไว้) */
  boxes: string[];
  /** ผู้ส่งมีคำใดคำหนึ่ง (ว่าง = ใครก็ได้) */
  from_any: string[];
  /** หัวเรื่อง/เนื้อเมลมีคำใดคำหนึ่ง */
  words_any: string[];
  /** ยกเว้นถ้ามีคำเหล่านี้ */
  words_none: string[];
  act: MailRuleAction;
  /** คนตั้งกฎ = ผู้สร้างงานที่ระบบสร้าง */
  owner_id: string | null;
  updated_at: string;
  /** ลบแล้ว (อยู่ถังขยะ กู้ได้) */
  deleted_at: string | null;
};

export type MailTaskConfig = { boxes: string[]; rules: MailRule[] };

export type MailLogEntry = {
  id: string; box: string; at: string; from: string; subject: string;
  rule_id: string; rule_name: string; key: string; skus: string[];
  task_id?: string | null; task_no?: string | null; merged?: boolean; removed?: boolean; error?: string;
};

export type MailBoxRun = { at: string; ok: boolean; error?: string; last_ok_at: string | null; found: number; matched: number };
export type MailTaskState = { seen: string[]; log: MailLogEntry[]; runs: Record<string, MailBoxRun> };

export type MailInput = { id: string; from: string; subject: string; text: string; date: string | null };

export const MAIL_CONFIG_KEY = "mail_task_config";
export const MAIL_STATE_KEY = "mail_task_state";
export const SEEN_MAX = 1500;
export const LOG_MAX = 300;
export const PRIORITIES: MailPriority[] = ["low", "normal", "high", "urgent"];
export const DEFAULT_TITLE_TPL = "[{platform}] {subject}";

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const words = (v: unknown, max = 30): string[] => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>(); const out: string[] = [];
  for (const x of v) {
    const w = clip(x, 80);
    if (!w || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase()); out.push(w);
    if (out.length >= max) break;
  }
  return out;
};
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x.trim()))].slice(0, 20) : []);

/** อ่านกฎจากค่าในฐานข้อมูล/ที่ผู้ใช้ส่งมา (กันค่าพัง) — pure */
export function normalizeRule(raw: unknown, now = new Date().toISOString()): MailRule {
  const r = (raw ?? {}) as Record<string, unknown>;
  const a = (r.act ?? {}) as Record<string, unknown>;
  const due = a.due_days == null || a.due_days === "" ? null : Math.round(Number(a.due_days));
  const merge = Math.round(Number(a.merge_days ?? 14));
  return {
    id: clip(r.id, 60) || `r${Math.random().toString(36).slice(2, 10)}`,
    name: clip(r.name, 80) || "กฎใหม่",
    name_en: clip(r.name_en, 80),
    enabled: r.enabled === true,
    boxes: words(r.boxes, 10).map((b) => b.toLowerCase()).filter(isEmail),
    from_any: words(r.from_any),
    words_any: words(r.words_any),
    words_none: words(r.words_none),
    act: {
      task: a.task !== false,
      task_type: clip(a.task_type, 60) || "other",
      assignee_ids: ids(a.assignee_ids),
      due_days: due != null && Number.isFinite(due) ? Math.min(365, Math.max(0, due)) : null,
      priority: PRIORITIES.includes(a.priority as MailPriority) ? (a.priority as MailPriority) : "normal",
      title_tpl: clip(a.title_tpl, 200) || DEFAULT_TITLE_TPL,
      notify_ids: ids(a.notify_ids),
      merge_days: Number.isFinite(merge) ? Math.min(90, Math.max(0, merge)) : 14,
    },
    owner_id: typeof r.owner_id === "string" && r.owner_id ? r.owner_id : null,
    updated_at: clip(r.updated_at, 40) || now,
    deleted_at: typeof r.deleted_at === "string" && r.deleted_at ? r.deleted_at : null,
  };
}

/** กฎนี้บันทึกได้ไหม — คืนข้อความผิด (ไทย/อังกฤษ) หรือ null */
export function ruleError(r: MailRule): { th: string; en: string } | null {
  if (!r.words_any.length) return { th: "ใส่คำในหัวเรื่อง/เนื้อเมลอย่างน้อย 1 คำ (กันกฎจับทุกเมล)", en: "Add at least one subject/body word (so the rule doesn't catch every email)" };
  if (!r.act.task && !r.act.notify_ids.length) return { th: "เลือกอย่างน้อย 1 อย่าง: สร้างงาน หรือ แจ้งเตือนใคร", en: "Pick at least one action: create a task or notify someone" };
  return null;
}

/** กฎตั้งต้น 3 ตัว (ปิดไว้ ให้เจ้าของลองกับเมลเก่าแล้วกดเปิดเอง) — ข้อเสนอ 4 */
export function defaultRules(now = new Date().toISOString()): MailRule[] {
  const base = { enabled: false, boxes: [], from_any: ["shopee", "lazada", "tiktok"], owner_id: null, updated_at: now, deleted_at: null };
  const act = (due: number): MailRuleAction => ({ task: true, task_type: "other", assignee_ids: [], due_days: due, priority: "high", title_tpl: DEFAULT_TITLE_TPL, notify_ids: [], merge_days: 14 });
  return [
    { ...base, id: "tpl_category", name: "หมวดหมู่สินค้าไม่ถูกต้อง", name_en: "Wrong product category",
      words_any: ["หมวดหมู่ไม่ถูกต้อง", "หมวดหมู่ผิด", "หมวดหมู่สินค้าไม่ถูกต้อง", "wrong category", "incorrect category", "category is incorrect"],
      words_none: ["โปรโมชั่น", "โปรโมชัน", "promotion"], act: act(3) },
    { ...base, id: "tpl_suspended", name: "สินค้าถูกระงับ / ละเมิดนโยบาย", name_en: "Listing suspended / policy violation",
      words_any: ["ถูกระงับ", "ละเมิดนโยบาย", "ถูกลบออก", "suspended", "policy violation", "has been banned", "deactivated"],
      words_none: ["โปรโมชั่น", "โปรโมชัน", "promotion"], act: act(2) },
    { ...base, id: "tpl_fix_info", name: "ต้องแก้ไขข้อมูลสินค้า", name_en: "Product info needs fixing",
      words_any: ["แก้ไขข้อมูลสินค้า", "ปรับปรุงข้อมูลสินค้า", "กรุณาแก้ไขสินค้า", "update your listing", "revise your listing", "listing needs"],
      words_none: ["โปรโมชั่น", "โปรโมชัน", "promotion"], act: act(5) },
  ];
}

/** อ่านค่าตั้งทั้งก้อน — ยังไม่เคยบันทึก = กฎตั้งต้น — pure */
export function normalizeConfig(raw: unknown): MailTaskConfig {
  const v = (raw ?? null) as Record<string, unknown> | null;
  if (!v || !Array.isArray(v.rules)) return { boxes: [], rules: defaultRules() };
  const seen = new Set<string>();
  const rules = v.rules.map((r) => normalizeRule(r)).filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
  return { boxes: words(v.boxes, 10).map((b) => b.toLowerCase()).filter(isEmail), rules };
}

export function normalizeState(raw: unknown): MailTaskState {
  const v = (raw ?? {}) as Record<string, unknown>;
  return {
    seen: Array.isArray(v.seen) ? v.seen.filter((x): x is string => typeof x === "string").slice(-SEEN_MAX) : [],
    log: Array.isArray(v.log) ? (v.log as MailLogEntry[]).slice(0, LOG_MAX) : [],
    runs: v.runs && typeof v.runs === "object" ? (v.runs as Record<string, MailBoxRun>) : {},
  };
}

// ── จับคู่เมลกับกฎ ─────────────────────────────────────────────────────

/** ตัด HTML เหลือข้อความ (หยาบ ๆ พอค้นคำ) — pure */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
const has = (hay: string, w: string) => hay.includes(norm(w));

/** เมลนี้ตรงกฎไหม — pure */
export function matchRule(rule: MailRule, m: MailInput, box: string): boolean {
  if (!rule.enabled || rule.deleted_at) return false;
  if (rule.boxes.length && !rule.boxes.includes(box.toLowerCase())) return false;
  const from = norm(m.from);
  if (rule.from_any.length && !rule.from_any.some((w) => has(from, w))) return false;
  const body = norm(`${m.subject}\n${m.text}`);
  if (!rule.words_any.some((w) => has(body, w))) return false;
  if (rule.words_none.some((w) => has(body, w))) return false;
  return true;
}

/** กฎแรกที่ตรง (เรียงตามลำดับในรายการ) — pure */
export function firstMatch(rules: readonly MailRule[], m: MailInput, box: string): MailRule | null {
  return rules.find((r) => matchRule(r, m, box)) ?? null;
}

/** ชื่อแพลตฟอร์มจากผู้ส่ง — pure */
export function platformOf(from: string): string {
  const f = from.toLowerCase();
  if (f.includes("shopee")) return "Shopee";
  if (f.includes("lazada")) return "Lazada";
  if (f.includes("tiktok")) return "TikTok";
  if (f.includes("line")) return "LINE";
  const name = /^\s*"?([^"<@]+?)"?\s*</.exec(from)?.[1]?.trim();
  return name || (/@([\w.-]+)/.exec(from)?.[1] ?? "อีเมล");
}

/** รหัสที่หน้าตาเหมือน SKU ในเมล (ยังไม่เช็กกับ ERP) — pure */
export function skuCandidates(text: string, max = 40): string[] {
  const out = new Set<string>();
  const re = /(?<![A-Z0-9])([A-Z]{1,6}[0-9]{1,5}(?:-[0-9A-Z]{1,4})?)(?![A-Z0-9])/g;
  for (const m of text.toUpperCase().matchAll(re)) {
    out.add(m[1]);
    const base = m[1].split("-")[0];
    if (base !== m[1]) out.add(base);
    if (out.size >= max) break;
  }
  return [...out];
}

/** คีย์ "เรื่องเดียวกัน" สำหรับรวมงาน: กฎ + SKU (ถ้ามี) หรือหัวเรื่องที่ตัดตัวเลขออก — pure */
export function mergeKey(ruleId: string, skus: readonly string[], subject: string): string {
  if (skus.length) return `${ruleId}|sku:${[...skus].sort().join(",")}`;
  const s = norm(subject).replace(/^(re|fw|fwd)\s*:\s*/g, "").replace(/[0-9#]+/g, "").replace(/[^\p{L}\p{M} ]/gu, "").trim().slice(0, 80);
  return `${ruleId}|subj:${s}`;
}

/** ชื่องานจากแม่แบบ — pure */
export function taskTitle(tpl: string, vars: { platform: string; subject: string; sku: string }): string {
  const t = (tpl || DEFAULT_TITLE_TPL)
    .replace(/\{platform\}/g, vars.platform).replace(/\{subject\}/g, vars.subject).replace(/\{sku\}/g, vars.sku)
    .replace(/\s+/g, " ").replace(/\[\s*\]/g, "").trim();
  return (t || vars.subject || "งานจากอีเมล").slice(0, 200);
}

/** ลิงก์เปิดเมลต้นฉบับใน Gmail (เปิดด้วยบัญชีของกล่องนั้น) — pure */
export function gmailLink(box: string, messageId: string): string {
  return `https://mail.google.com/mail/u/${encodeURIComponent(box)}/#all/${encodeURIComponent(messageId)}`;
}

/** วันครบกำหนด (YYYY-MM-DD เวลาไทย) — pure */
export function dueDate(fromIso: string | null, days: number | null, nowMs = Date.now()): string | null {
  if (days == null) return null;
  const base = fromIso ? Date.parse(fromIso) : nowMs;
  const t = (Number.isFinite(base) ? base : nowMs) + 7 * 3600_000 + days * 86400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** คำค้น Gmail ของรอบนี้ — ทุกกฎที่เปิดมีผู้ส่ง = ค้นเฉพาะผู้ส่งพวกนั้น (ประหยัดการอ่านเมล) — pure */
export function gmailQuery(rules: readonly MailRule[], sinceSec: number): string {
  const live = rules.filter((r) => r.enabled && !r.deleted_at);
  const after = `after:${Math.max(0, Math.floor(sinceSec))}`;
  if (!live.length || live.some((r) => !r.from_any.length)) return after;
  const froms = [...new Set(live.flatMap((r) => r.from_any.map((w) => w.toLowerCase().replace(/[^\w.@-]/g, ""))).filter(Boolean))];
  return froms.length ? `{${froms.map((f) => `from:${f}`).join(" ")}} ${after}` : after;
}

/** กล่องที่ต้องตรวจ = กล่องที่เลือก ∪ กล่องที่กฎระบุ (เฉพาะกฎที่เปิด) — pure */
export function boxesToCheck(cfg: MailTaskConfig): string[] {
  const out = new Set(cfg.boxes);
  for (const r of cfg.rules) if (r.enabled && !r.deleted_at) r.boxes.forEach((b) => out.add(b));
  return [...out];
}
