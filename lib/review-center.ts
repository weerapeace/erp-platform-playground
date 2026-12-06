/**
 * หน้ารีวิวสินค้า (ทุกร้าน) — กติกาล้วน (ไม่มี I/O · ใช้ได้ทั้งหน้าเว็บและเซิร์ฟเวอร์ · เทสต์ lib/__tests__/review-center.test.ts)
 * เจ้าของเลือก 2026-12-01: แบบในตัวอย่าง + ข้อเสนอ 1 (แม่แบบ = ข้อความสำเร็จรูปของแชตรวม) · 2 (ตอบอัตโนมัติเริ่ม "ทดลอง")
 *   · 3 (AI สรุปปัญหาต่อรุ่น → กดจดเข้า "ปัญหาของสินค้า" เดิม) · 6 (ตอบหลายรีวิวพร้อมกัน)
 *
 *   - ร้านไหนอ่าน/ตอบได้แค่ไหน (REVIEW_PLATFORMS) — ตัวเลขจากคู่มือทางการ/ของจริง ดู docs/review-center.md
 *   - กฎตอบอัตโนมัติ (ค่าตั้ง ui_config review_settings) · เลือกกฎที่ตรงกับรีวิว · แผน "ร่าง/ส่ง" ในแต่ละรอบ
 *   - ตัวกรองรายการ · ประกอบข้อความตอบจากแม่แบบ · จัดกลุ่มปัญหาที่ AI อ่านได้ต่อรุ่น (Parent SKU)
 * ข้อมูล = marketing_reviews (ตารางเดิมของหน้าการตลาด) · server = lib/review-center-server.ts
 */
import { renderQuickReply } from "@/lib/chat/rules";

export type ReviewPlatform = "shopee" | "lazada" | "tiktok";

export type ReviewPlatformInfo = {
  key: ReviewPlatform;
  label: string;
  /** code ที่ PlatformIcon รู้จัก */
  platformCode: string;
  /** api = ดึงอัตโนมัติ · probe = ต้องกดลองดึง (ยังไม่ยืนยันสิทธิ์แอป) · none = ยังไม่มีทาง */
  read: "api" | "probe" | "none";
  /** ส่งคำตอบขึ้นร้านจากระบบได้ไหม */
  reply: boolean;
  /** ความยาวคำตอบสูงสุด */
  maxReply: number;
  /** ตอบได้ครั้งเดียว แก้/ลบไม่ได้ */
  replyOnce: boolean;
  note: string;
};

export const REVIEW_PLATFORMS: ReviewPlatformInfo[] = [
  { key: "shopee", label: "Shopee", platformCode: "shopee", read: "api", reply: true, maxReply: 500, replyOnce: true,
    note: "ดึงวันละ 2 รอบ (09:00 / 21:00) + กดดึงเอง · ตอบได้ครั้งเดียว แก้/ลบไม่ได้" },
  { key: "lazada", label: "Lazada", platformCode: "lazada", read: "probe", reply: false, maxReply: 500, replyOnce: true,
    note: "Lazada มีระบบรีวิวให้แอป แต่ยังไม่ได้ลองว่าแอปเรามีสิทธิ์ — กด \"ลองดึงรีวิว Lazada\" (อ่านอย่างเดียว) ก่อน" },
  { key: "tiktok", label: "TikTok", platformCode: "tiktok", read: "none", reply: false, maxReply: 500, replyOnce: true,
    note: "TikTok ยังไม่เปิดให้แอปร้านอ่าน/ตอบรีวิว — ตอบในแอป TikTok Seller ไปก่อน" },
];
export const reviewPlatformInfo = (p: string | null | undefined): ReviewPlatformInfo | null => REVIEW_PLATFORMS.find((x) => x.key === p) ?? null;
export const canReplyOn = (p: string | null | undefined): boolean => !!reviewPlatformInfo(p)?.reply;

export type ReviewReplySource = "manual" | "template" | "ai" | "auto" | "bulk";
export const REPLY_SOURCE_LABEL: Record<ReviewReplySource, string> = {
  manual: "พิมพ์เอง", template: "แม่แบบ", ai: "AI ร่าง", auto: "ตอบอัตโนมัติ", bulk: "ตอบหลายรายการ",
};
export const isReplySource = (v: unknown): v is ReviewReplySource => typeof v === "string" && v in REPLY_SOURCE_LABEL;
/** ป้าย "ตอบโดย" — null = ตอบจากที่อื่น (แอปร้าน / BigSeller / ตอบอัตโนมัติของร้าน) */
export const replySourceLabel = (v: string | null | undefined): string => (isReplySource(v) ? REPLY_SOURCE_LABEL[v] : "ตอบจากแอปร้าน/ที่อื่น");

/** ตอบได้ทีละไม่เกินกี่รีวิว (ปุ่มตอบหลายรายการ) */
export const BULK_REPLY_MAX = 50;

// ── กฎตอบอัตโนมัติ ─────────────────────────────────────────────

export type ReviewAutoMode = "off" | "trial" | "live";
export const AUTO_MODE_TEXT: Record<ReviewAutoMode, { label: string; hint: string }> = {
  off: { label: "ปิด", hint: "ไม่ร่าง ไม่ส่งอะไรเลย" },
  trial: { label: "ทดลอง", hint: "ระบบร่างคำตอบไว้ให้ดูก่อน ไม่ส่งถึงลูกค้า — กดส่งเองทีละอัน/หลายอัน" },
  live: { label: "ตอบจริง", hint: "ส่งขึ้นร้านทันทีหลังดึงรีวิวรอบใหม่ (ส่งแล้วแก้/ลบไม่ได้)" },
};
export type ReviewTextCond = "any" | "empty" | "has_text";
export const TEXT_COND_LABEL: Record<ReviewTextCond, string> = { any: "มี/ไม่มีข้อความก็ได้", empty: "ไม่มีข้อความ (ให้แค่ดาว)", has_text: "มีข้อความ" };

export type ReviewRule = {
  id: string;
  enabled: boolean;
  label: string;
  min: number;
  max: number;
  text: ReviewTextCond;
  /** แม่แบบจากข้อความสำเร็จรูปของแชตรวม (ข้อเสนอ 1) · ไม่มี/หาไม่เจอ = ใช้ body */
  template_id: string | null;
  body: string;
  /** ว่าง = ทุกร้าน */
  platforms: ReviewPlatform[];
  /** ว่าง = ทุกแบรนด์ */
  brand_ids: string[];
};
export type ReviewSettings = {
  mode: ReviewAutoMode;
  rules: ReviewRule[];
  /** ร่าง/ตอบเฉพาะรีวิวที่ไม่เก่ากว่ากี่วัน (กันไปตอบรีวิวเก่าทีเดียวหลายร้อยอัน) */
  max_age_days: number;
};

export const DEFAULT_THANKS = "ขอบคุณ{customer}มากค่ะ ที่ให้คะแนนและไว้วางใจ {brand} 🙏 หวังว่าจะได้ดูแลอีกนะคะ";
export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = {
  mode: "off",
  max_age_days: 7,
  rules: [
    { id: "r5", enabled: true, label: "5 ดาว → ขอบคุณ", min: 5, max: 5, text: "any", template_id: null, body: DEFAULT_THANKS, platforms: [], brand_ids: [] },
    { id: "r4", enabled: false, label: "4 ดาว → ขอบคุณ + ชวนบอกถ้ามีอะไรไม่ถูกใจ", min: 4, max: 4, text: "any", template_id: null,
      body: "ขอบคุณ{customer}มากค่ะ 🙏 ถ้ามีตรงไหนที่ยังไม่ถูกใจ ทักแชตร้านบอกได้เลยนะคะ {brand} ยินดีดูแลค่ะ", platforms: [], brand_ids: [] },
  ],
};

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const clampStar = (v: unknown, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : d; };
const PLATFORM_KEYS = REVIEW_PLATFORMS.map((p) => p.key) as string[];

/** อ่านค่าตั้งจาก DB/หน้าเว็บ → รูปที่ถูกต้องเสมอ (ช่องผิด = ค่าเริ่ม) */
export function cleanReviewSettings(raw: unknown): ReviewSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const mode: ReviewAutoMode = r.mode === "trial" || r.mode === "live" ? r.mode : "off";
  const age = Math.round(Number(r.max_age_days));
  const rules: ReviewRule[] = [];
  const seen = new Set<string>();
  const list = Array.isArray(r.rules) ? r.rules : DEFAULT_REVIEW_SETTINGS.rules;
  for (const [i, v] of list.slice(0, 30).entries()) {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    let id = String(o.id ?? "").trim().slice(0, 40) || `r${i + 1}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    const min = clampStar(o.min, 5), max = clampStar(o.max, 5);
    const text: ReviewTextCond = o.text === "empty" || o.text === "has_text" ? o.text : "any";
    rules.push({
      id, enabled: o.enabled !== false, label: String(o.label ?? "").trim().slice(0, 80),
      min: Math.min(min, max), max: Math.max(min, max), text,
      template_id: typeof o.template_id === "string" && o.template_id.trim() ? o.template_id.trim().slice(0, 60) : null,
      body: String(o.body ?? "").slice(0, 500),
      platforms: (Array.isArray(o.platforms) ? o.platforms : []).filter((p): p is ReviewPlatform => typeof p === "string" && PLATFORM_KEYS.includes(p)),
      brand_ids: (Array.isArray(o.brand_ids) ? o.brand_ids : []).filter(isUuid),
    });
  }
  return { mode, rules, max_age_days: Number.isFinite(age) && age >= 1 ? Math.min(age, 60) : DEFAULT_REVIEW_SETTINGS.max_age_days };
}

/** ข้อมูลรีวิวขั้นต่ำที่กฎต้องใช้ */
export type RuleReview = {
  id: string;
  platform: string;
  brand_id: string | null;
  rating: number | null;
  comment: string | null;
  reply: string | null;
  hidden?: boolean;
  draft_reply?: string | null;
  created_at_shop: string | null;
};

/** มีข้อความจริงไหม (ตัดช่องว่าง/ตัวเดียวทิ้ง) */
export const hasReviewText = (c: string | null | undefined): boolean => (c ?? "").replace(/\s+/g, "").length >= 2;

/** กฎตัวแรกที่ตรงกับรีวิวนี้ (เรียงตามลำดับในหน้าตั้งค่า) · ไม่มี = null */
export function ruleFor(rules: readonly ReviewRule[], r: RuleReview): ReviewRule | null {
  const star = Number(r.rating);
  if (!Number.isFinite(star) || star < 1) return null;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (star < rule.min || star > rule.max) continue;
    if (rule.text === "empty" && hasReviewText(r.comment)) continue;
    if (rule.text === "has_text" && !hasReviewText(r.comment)) continue;
    if (rule.platforms.length && !rule.platforms.includes(r.platform as ReviewPlatform)) continue;
    if (rule.brand_ids.length && (!r.brand_id || !rule.brand_ids.includes(r.brand_id))) continue;
    return rule;
  }
  return null;
}

export type AutoPlanItem = { id: string; rule_id: string; template_id: string | null; body: string };

/**
 * รอบนี้กฎจะทำอะไรกับรีวิวไหน (ยังไม่ประกอบข้อความ — server ใส่แม่แบบ/ชื่อแบรนด์ทีหลัง)
 *   - ข้ามรีวิวที่ตอบแล้ว · ซ่อนอยู่ · ร้านที่ส่งจากระบบไม่ได้ · เก่ากว่า max_age_days · มีร่างอยู่แล้ว (ไม่ทับร่างที่คนแก้ไว้)
 *   - โหมดปิด = ว่างเสมอ
 */
export function autoReplyPlan(s: ReviewSettings, reviews: readonly RuleReview[], nowMs: number): AutoPlanItem[] {
  if (s.mode === "off") return [];
  const oldest = nowMs - s.max_age_days * 86_400_000;
  const out: AutoPlanItem[] = [];
  for (const r of reviews) {
    if (r.reply || r.hidden || !canReplyOn(r.platform)) continue;
    if ((r.draft_reply ?? "").trim()) continue;
    const t = r.created_at_shop ? Date.parse(r.created_at_shop) : NaN;
    if (!Number.isFinite(t) || t < oldest) continue;
    const rule = ruleFor(s.rules, r);
    if (!rule) continue;
    out.push({ id: r.id, rule_id: rule.id, template_id: rule.template_id, body: rule.body });
  }
  return out;
}

/**
 * ประกอบคำตอบจากแม่แบบ — ตัวแปรเดียวกับข้อความสำเร็จรูปของแชต ({customer} {product} {sku} …) + {brand}
 * {customer} ในรีวิว = "คุณลูกค้า" เสมอ (ไม่ใส่ชื่อบัญชีผู้ซื้อในที่สาธารณะ) · ตัดให้ไม่เกินที่ร้านรับ
 */
export function renderReviewReply(body: string, vars: { brand?: string | null; product?: string | null; sku?: string | null }, max = 500): string {
  const withBrand = (body ?? "").replace(/\{brand\}/g, (vars.brand ?? "").trim() || "ร้านเรา");
  const text = renderQuickReply(withBrand, { customer: null, product: vars.product ?? null, sku: vars.sku ?? null }).trim();
  return text.length > max ? text.slice(0, max) : text;
}

/** ตรวจข้อความก่อนส่งขึ้นร้าน → ข้อความผิดภาษาคน หรือ null = ผ่าน */
export function replyProblem(text: string, platform: string | null | undefined): string | null {
  const info = reviewPlatformInfo(platform);
  if (!info) return "ไม่รู้จักร้านของรีวิวนี้";
  if (!info.reply) return `${info.label} ยังตอบรีวิวจากระบบไม่ได้ — ${info.note}`;
  const t = (text ?? "").trim();
  if (!t) return "พิมพ์คำตอบก่อนส่ง";
  if (t.length > info.maxReply) return `คำตอบยาวเกิน ${info.maxReply} ตัวอักษร (ตอนนี้ ${t.length})`;
  if (/\{\w+\}/.test(t)) return "ยังมีช่องตัวแปร {…} ที่ไม่ได้แทนค่า — แก้ข้อความก่อนส่ง";
  return null;
}

// ── ตัวกรองรายการ ─────────────────────────────────────────────

export type ReviewStatusFilter = "open" | "stars" | "low" | "draft" | "replied" | "all";
export const STATUS_FILTERS: { key: ReviewStatusFilter; label: string }[] = [
  { key: "open", label: "ยังไม่ตอบ" },
  { key: "stars", label: "ให้แค่ดาว" },
  { key: "low", label: "1–3 ดาว" },
  { key: "draft", label: "มีร่างรอส่ง" },
  { key: "replied", label: "ตอบแล้ว" },
  { key: "all", label: "ทั้งหมด" },
];
export type ReviewListRow = RuleReview & {
  item_id: string | null;
  order_sn: string | null;
  images: string[];
  reply_source: string | null;
  parent_id: string | null;
  parent_code: string | null;
  product: string | null;
  ai_tags: string[] | null;
};
export type ReviewFilter = { status: ReviewStatusFilter; platform: string; brand: string; parent: string; q: string; images: boolean; star: number };
export const EMPTY_FILTER: ReviewFilter = { status: "open", platform: "", brand: "", parent: "", q: "", images: false, star: 0 };

/**
 * ค้างตอบ = ยังไม่ตอบ · ไม่ซ่อน · มีข้อความ (เจ้าของเลือก 2026-12-06: รีวิวที่ให้แค่ดาวแยกไปชิป "ให้แค่ดาว" ยังกดดู/ตอบได้)
 * ตัวเดียวกับเลข "รีวิวรอตอบ" ในศูนย์ร้าน (lib/channel-portal-today-server)
 */
export function isOpenReview(r: Pick<RuleReview, "reply" | "hidden" | "comment">): boolean {
  return !r.reply && !r.hidden && hasReviewText(r.comment);
}
/** ยังไม่ตอบ แต่ลูกค้าให้แค่ดาว (ไม่มีข้อความ) */
export function isStarsOnlyOpen(r: Pick<RuleReview, "reply" | "hidden" | "comment">): boolean {
  return !r.reply && !r.hidden && !hasReviewText(r.comment);
}

export function matchReview(r: ReviewListRow, f: ReviewFilter): boolean {
  if (f.status === "open" && !isOpenReview(r)) return false;
  if (f.status === "stars" && !isStarsOnlyOpen(r)) return false;
  if (f.status === "low" && !(Number(r.rating) >= 1 && Number(r.rating) <= 3)) return false;
  if (f.status === "draft" && (r.reply || !(r.draft_reply ?? "").trim())) return false;
  if (f.status === "replied" && !r.reply) return false;
  if (f.platform && r.platform !== f.platform) return false;
  if (f.brand && r.brand_id !== f.brand) return false;
  if (f.parent && r.parent_id !== f.parent) return false;
  if (f.images && !r.images.length) return false;
  if (f.star && Number(r.rating) !== f.star) return false;
  const q = f.q.trim().toLowerCase();
  if (q) {
    const hay = [r.comment, r.product, r.parent_code, r.order_sn, r.reply, ...(r.ai_tags ?? [])].map((x) => (x ?? "").toLowerCase()).join(" ");
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

/** ตัวนับบนปุ่มกรอง */
export function statusCounts(rows: readonly ReviewListRow[]): Record<ReviewStatusFilter, number> {
  const c: Record<ReviewStatusFilter, number> = { open: 0, stars: 0, low: 0, draft: 0, replied: 0, all: rows.length };
  for (const r of rows) {
    if (isOpenReview(r)) c.open++;
    if (isStarsOnlyOpen(r)) c.stars++;
    if (Number(r.rating) >= 1 && Number(r.rating) <= 3) c.low++;
    if (!r.reply && (r.draft_reply ?? "").trim()) c.draft++;
    if (r.reply) c.replied++;
  }
  return c;
}

// ── ปัญหาที่ลูกค้าบ่นต่อรุ่น (ข้อเสนอ 3) ─────────────────────────────

/** ป้ายปัญหาจาก AI → รูปเดียวกัน (ตัดช่องว่าง/จุด · ยาวไม่เกิน 60) */
export function cleanTag(t: unknown): string {
  return String(t ?? "").replace(/\s+/g, " ").replace(/^[-•·\s]+|[.。\s]+$/g, "").trim().slice(0, 60);
}
export function cleanTags(raw: unknown): string[] {
  const out: string[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const t = cleanTag(v);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= 4) break;
  }
  return out;
}

export type IssueTagGroup = { text: string; review_ids: string[]; recorded: boolean; issue_id: string | null };
export type IssueParentGroup = {
  parent_id: string; parent_code: string; product: string | null;
  reviews: number; avg: number | null; low: number; tags: IssueTagGroup[];
};

/**
 * จัดกลุ่ม "ลูกค้าบ่นอะไร" ต่อรุ่น — รุ่นที่มีป้ายปัญหาเท่านั้น · ป้ายเรียงตามจำนวนครั้ง · รุ่นเรียงตามจำนวนรีวิวที่บ่น
 * recorded = ข้อความนี้จดเป็นปัญหาของสินค้าแล้ว (เทียบตัวพิมพ์เล็ก)
 */
export function groupIssues(
  rows: readonly Pick<ReviewListRow, "id" | "parent_id" | "parent_code" | "product" | "rating" | "ai_tags">[],
  recorded: ReadonlyMap<string, { id: string; text: string }[]> = new Map(),
): IssueParentGroup[] {
  const by = new Map<string, { g: IssueParentGroup; stars: number[]; tagMap: Map<string, IssueTagGroup> }>();
  for (const r of rows) {
    if (!r.parent_id) continue;
    let e = by.get(r.parent_id);
    if (!e) {
      e = { g: { parent_id: r.parent_id, parent_code: r.parent_code ?? "", product: r.product, reviews: 0, avg: null, low: 0, tags: [] }, stars: [], tagMap: new Map() };
      by.set(r.parent_id, e);
    }
    e.g.reviews++;
    const star = Number(r.rating);
    if (Number.isFinite(star) && star >= 1) { e.stars.push(star); if (star <= 3) e.g.low++; }
    for (const t of r.ai_tags ?? []) {
      const k = t.toLowerCase();
      const cur = e.tagMap.get(k) ?? { text: t, review_ids: [], recorded: false, issue_id: null };
      if (!cur.review_ids.includes(r.id)) cur.review_ids.push(r.id);
      e.tagMap.set(k, cur);
    }
  }
  const out: IssueParentGroup[] = [];
  for (const [pid, e] of by) {
    if (!e.tagMap.size) continue;
    const rec = recorded.get(pid) ?? [];
    e.g.avg = e.stars.length ? Math.round((e.stars.reduce((a, b) => a + b, 0) / e.stars.length) * 10) / 10 : null;
    e.g.tags = [...e.tagMap.values()].map((t) => {
      const hit = rec.find((x) => x.text.toLowerCase() === t.text.toLowerCase());
      return { ...t, recorded: !!hit, issue_id: hit?.id ?? null };
    }).sort((a, b) => b.review_ids.length - a.review_ids.length || a.text.localeCompare(b.text, "th"));
    out.push(e.g);
  }
  return out.sort((a, b) => b.tags.reduce((s, t) => s + t.review_ids.length, 0) - a.tags.reduce((s, t) => s + t.review_ids.length, 0) || a.parent_code.localeCompare(b.parent_code));
}

/** รีวิวที่ควรให้ AI อ่าน (ข้อ 3): มีข้อความ · ยังไม่เคยอ่าน · ≤ 4 ดาว (5 ดาวส่วนใหญ่ชม — ประหยัดค่า AI) */
export const needsAiTag = (r: { comment: string | null; rating: number | null; ai_tags?: unknown; ai_tagged_at?: string | null }): boolean =>
  hasReviewText(r.comment) && !r.ai_tagged_at && Number(r.rating) >= 1 && Number(r.rating) <= 4;

/** AI อ่านรอบละไม่เกินกี่รีวิว (คุมค่าใช้จ่าย/เวลา) */
export const AI_TAG_BATCH = 40;

// ── แม่แบบคำตอบเริ่มต้น (เจ้าของเลือก 2026-12-06 ข้อเสนอ 3) ─────────────
// เพิ่มลง "ข้อความสำเร็จรูป" ของแชต (ui_config chat_settings.quick_replies) ด้วยปุ่มในหน้ารีวิว · แก้/ลบที่ตั้งค่าหน้าแชท · ย้อนได้จากแจ้งผลมุมจอ
// ไม่เปิดตอบอัตโนมัติให้ · {customer} = "คุณลูกค้า" · {brand} = ชื่อแบรนด์ของร้าน
export const REVIEW_STARTER_TEMPLATES: { id: string; label: string; body: string; brand_id: null }[] = [
  {
    id: "rv_thanks", label: "รีวิว: ขอบคุณ (4–5 ดาว)", brand_id: null,
    body: "ขอบคุณ{customer}มากค่ะ ที่เลือกซื้อสินค้าจาก {brand} และสละเวลารีวิวให้ ดีใจที่ถูกใจนะคะ หวังว่าจะได้ดูแลกันอีกค่ะ",
  },
  {
    id: "rv_sorry", label: "รีวิว: ขอโทษ (1–3 ดาว)", brand_id: null,
    body: "ขออภัย{customer}เป็นอย่างสูงค่ะ ที่สินค้ายังไม่เป็นไปตามที่คาดหวัง {brand} รับเรื่องไว้ปรับปรุงแล้ว รบกวนทักแชทร้านพร้อมเลขคำสั่งซื้อ ทีมงานยินดีดูแลเปลี่ยนหรือแก้ไขให้ค่ะ",
  },
];
