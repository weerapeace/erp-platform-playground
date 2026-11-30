/**
 * 🔌 ประตู ERP ให้ Claude / Codex (MCP) — กติกากลาง (pure · เทสต์ได้ · ห้ามใส่ "use client")
 *
 * เจ้าของเลือก 2026-11-30: แบบ ข (ยืนยันในแชตแล้วบันทึกเลย) แต่บัญชีที่ตั้งเป็น "ร่าง" (เช่นพนักงาน) บันทึกได้แค่ร่าง
 *   ระดับ (mode): off = ใช้ไม่ได้ · read = อ่านอย่างเดียว · draft = บันทึกเป็นร่างให้หัวหน้าตรวจ · direct = บันทึกลงสินค้าเลย
 *   ตั้งตามตำแหน่ง (role) + ยกเว้นรายคน · แล้ว "ตัดลง" ตามสิทธิ์จริงของคนนั้นเสมอ (ไม่มี products.edit → อ่านอย่างเดียว)
 *   ภาษาที่คุยกับ AI รายคน (en = พนักงานต่างชาติ: AI คุยอังกฤษ + ใต้ช่องไทยมีคำแปลกลับ "Meaning:")
 * ใช้ที่: lib/ai-connect-server (ตรวจรหัส) · app/api/mcp (ประตู) · app/account/ai-connect (หน้าตั้งค่า) · docs/ai-connect.md
 */

export type AiConnectMode = "off" | "read" | "draft" | "direct";
/** ภาษาที่ผู้ใช้คุยกับ AI · en/my = อ่านไทยไม่ออก → AI แปลช่องไทยกลับให้ดู (Meaning:) · my = พม่า (เจ้าของขอ 2026-11-30) */
export type AiConnectLang = "th" | "en" | "my";
export const AI_CONNECT_LANGS: { key: AiConnectLang; label: string; hint: string }[] = [
  { key: "th", label: "ไทย", hint: "คุยภาษาไทย" },
  { key: "en", label: "English", hint: "คุยอังกฤษ · แปลไทยกลับเป็นอังกฤษให้ดู" },
  { key: "my", label: "မြန်မာ (พม่า)", hint: "คุยพม่า สลับอังกฤษได้ · แปลไทยกลับเป็นภาษาที่พิมพ์มา" },
];
/** คนนี้อ่านไทยไม่ออก (ต้องมีบรรทัด Meaning: ใต้ช่องไทย) */
export const readsThai = (lang: AiConnectLang): boolean => lang === "th";
/** ภาษาหน้าจอ/ข้อความระบบที่ใช้กับคนนี้ (พม่า → ใช้อังกฤษในข้อความระบบ) */
export const uiLang = (lang: AiConnectLang): "th" | "en" => (lang === "th" ? "th" : "en");
export type AiConnectClient = "claude_code" | "codex" | "claude_app" | "other";
export type AiConnectScope = "read" | "write";

export const AI_CONNECT_MODES: { key: AiConnectMode; th: string; en: string }[] = [
  { key: "direct", th: "บันทึกตรง", en: "Save directly" },
  { key: "draft", th: "ร่าง (หัวหน้าตรวจ)", en: "Draft (reviewed)" },
  { key: "read", th: "อ่านอย่างเดียว", en: "Read only" },
  { key: "off", th: "ปิด", en: "Off" },
];
export const AI_CONNECT_CLIENTS: { key: AiConnectClient; label: string }[] = [
  { key: "claude_code", label: "Claude Code" },
  { key: "codex", label: "Codex" },
  { key: "claude_app", label: "แอป Claude" },
  { key: "other", label: "อื่น ๆ" },
];

/** ui_config key ที่เก็บการตั้งค่า (ไม่ทำตารางใหม่) */
export const AI_CONNECT_SETTINGS_KEY = "ai_connect_settings";
export type AiConnectUserSetting = { mode?: AiConnectMode; lang?: AiConnectLang };
export type AiConnectSettings = { roles: Record<string, AiConnectMode>; users: Record<string, AiConnectUserSetting> };

/** ค่าเริ่มต้นตามที่เจ้าของเลือก — แอดมิน/ผู้จัดการ บันทึกตรง · ตำแหน่งอื่นที่แก้สินค้าได้ = ร่าง · ผู้ชม = อ่าน */
export const DEFAULT_ROLE_MODES: Record<string, AiConnectMode> = {
  admin: "direct", manager: "direct", staff: "draft", designer: "draft", PR_manager: "draft", viewer: "read",
};
/** ตำแหน่งที่ไม่ได้ตั้ง/ตำแหน่งใหม่ = ร่าง (ปลอดภัยไว้ก่อน) */
export const FALLBACK_MODE: AiConnectMode = "draft";

const MODE_SET = new Set<AiConnectMode>(["off", "read", "draft", "direct"]);
export const isMode = (v: unknown): v is AiConnectMode => typeof v === "string" && MODE_SET.has(v as AiConnectMode);
export const isLang = (v: unknown): v is AiConnectLang => v === "th" || v === "en" || v === "my";

export function normalizeSettings(raw: unknown): AiConnectSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as { roles?: unknown; users?: unknown };
  const roles: Record<string, AiConnectMode> = { ...DEFAULT_ROLE_MODES };
  if (r.roles && typeof r.roles === "object")
    for (const [k, v] of Object.entries(r.roles as Record<string, unknown>)) if (isMode(v)) roles[k] = v;
  const users: Record<string, AiConnectUserSetting> = {};
  if (r.users && typeof r.users === "object")
    for (const [id, v] of Object.entries(r.users as Record<string, unknown>)) {
      const o = (v && typeof v === "object" ? v : {}) as { mode?: unknown; lang?: unknown };
      const u: AiConnectUserSetting = {};
      if (isMode(o.mode)) u.mode = o.mode;
      if (isLang(o.lang)) u.lang = o.lang;
      if (u.mode || u.lang) users[id] = u;
    }
  return { roles, users };
}

const RANK: Record<AiConnectMode, number> = { off: 0, read: 1, draft: 2, direct: 3 };
const minMode = (a: AiConnectMode, b: AiConnectMode): AiConnectMode => (RANK[a] <= RANK[b] ? a : b);

/**
 * ระดับที่ใช้จริงของคนหนึ่ง = ค่ารายคน (ถ้ามี) ไม่งั้นตามตำแหน่ง → ตัดลงตามสิทธิ์จริง → ตัดลงตามขอบเขตรหัส
 *   ไม่มี products.view = ปิด · ไม่มี products.edit = อ่านอย่างเดียว · รหัสแบบ read = อ่านอย่างเดียว
 */
export function effectiveMode(
  settings: AiConnectSettings,
  user: { id: string; role: string | null | undefined },
  can: (key: string) => boolean,
  scope: AiConnectScope = "write",
): AiConnectMode {
  const set = settings.users[user.id]?.mode ?? settings.roles[user.role ?? ""] ?? FALLBACK_MODE;
  let m = set;
  if (!can("products.view")) m = "off";
  else if (!can("products.edit")) m = minMode(m, "read");
  if (scope === "read") m = minMode(m, "read");
  return m;
}
export const userLang = (settings: AiConnectSettings, userId: string): AiConnectLang => settings.users[userId]?.lang ?? "th";

// ── รหัสส่วนตัว ──
export const TOKEN_PREFIX = "erp_pat_";
const TOKEN_RE = /^erp_pat_[A-Za-z0-9]{32}$/;
export const isTokenShape = (v: string): boolean => TOKEN_RE.test(v);
/** ส่วนที่โชว์ให้จำได้ (ไม่ใช่ความลับ): erp_pat_AbCd…wXyZ */
export const tokenHint = (token: string): string => `${token.slice(0, 12)}…${token.slice(-4)}`;
export const TOKEN_DAYS_CHOICES = [30, 90, 180, 365] as const;
export const DEFAULT_TOKEN_DAYS = 90;
export const MAX_TOKENS_PER_USER = 10;
/** เรียกได้กี่ครั้งต่อนาทีต่อรหัส (กันลูปของ AI ยิงรัว) */
export const RATE_PER_MIN = 60;

// ── ช่องข้อความสินค้าที่ AI เขียนได้ (Parent SKU) ──
//    ห้ามมี platform_description / size_summary (ระบบคำนวณเองจากช่องเหล่านี้ — lib/parent-computed-sync)
export const AI_TEXT_FIELDS = [
  { key: "name_th", th: "ชื่อ (ไทย)", en: "Name (TH)", lang: "th", pair: "name_en", max: 300 },
  { key: "introduction", th: "แนะนำสินค้า (ไทย)", en: "Intro (TH)", lang: "th", pair: "introduction_en", max: 3000 },
  { key: "description", th: "รายละเอียด (ไทย)", en: "Description (TH)", lang: "th", pair: "english_description", max: 8000 },
  { key: "name_en", th: "ชื่อ (อังกฤษ)", en: "Name (EN)", lang: "en", pair: "name_th", max: 300 },
  { key: "introduction_en", th: "แนะนำสินค้า (อังกฤษ)", en: "Intro (EN)", lang: "en", pair: "introduction", max: 3000 },
  { key: "english_description", th: "รายละเอียด (อังกฤษ)", en: "Description (EN)", lang: "en", pair: "description", max: 8000 },
] as const;
export type AiTextField = (typeof AI_TEXT_FIELDS)[number]["key"];
export const AI_TEXT_KEYS: readonly AiTextField[] = AI_TEXT_FIELDS.map((f) => f.key);
const FIELD_BY_KEY = new Map(AI_TEXT_FIELDS.map((f) => [f.key as string, f]));
export const aiFieldLabel = (key: string, lang: AiConnectLang = "th"): string => {
  const f = FIELD_BY_KEY.get(key);
  return f ? (lang === "th" ? f.th : f.en) : key;
};

/**
 * ทำความสะอาดข้อความที่ AI ส่งมา: เอาเฉพาะช่องที่อนุญาต · ข้อความว่าง = ไม่แตะช่องนั้น · ตัดความยาวเกิน
 * คืน {patch, rejected} — rejected = ช่องที่ไม่รู้จัก (บอก AI ให้รู้ ไม่เงียบ)
 */
export function cleanTextPatch(raw: unknown): { patch: Partial<Record<AiTextField, string>>; rejected: string[] } {
  const patch: Partial<Record<AiTextField, string>> = {};
  const rejected: string[] = [];
  if (!raw || typeof raw !== "object") return { patch, rejected };
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const f = FIELD_BY_KEY.get(k);
    if (!f) { rejected.push(k); continue; }
    if (typeof v !== "string") continue;
    const s = v.replace(/\r\n/g, "\n").trim();
    if (!s) continue;
    patch[f.key] = s.slice(0, f.max);
  }
  return { patch, rejected };
}

/** คำแปลกลับ (Meaning:) — เก็บเฉพาะของช่องไทยที่อยู่ในร่าง */
export function cleanMeanings(raw: unknown, patch: Partial<Record<AiTextField, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const f = FIELD_BY_KEY.get(k);
    if (!f || f.lang !== "th" || !(k in patch) || typeof v !== "string" || !v.trim()) continue;
    out[k] = v.trim().slice(0, f.max);
  }
  return out;
}

/** ช่องที่ร่างไว้ แต่สินค้าถูกแก้ไปแล้วหลังร่าง (ค่าตอนนี้ ≠ ค่าตอนร่าง) — เตือนคนตรวจก่อนทับ */
export function staleFields(base: Record<string, unknown>, current: Record<string, unknown>, keys: string[]): string[] {
  const n = (v: unknown) => String(v ?? "").trim();
  return keys.filter((k) => k in base && n(base[k]) !== n(current[k]));
}

export type DraftStatus = "pending" | "applied" | "returned" | "discarded" | "superseded";
export const DRAFT_STATUS_LABEL: Record<DraftStatus, { th: string; en: string; tone: "warn" | "ok" | "info" | "muted" }> = {
  pending: { th: "รอตรวจ", en: "Waiting review", tone: "warn" },
  applied: { th: "ใช้แล้ว", en: "Applied", tone: "ok" },
  returned: { th: "ส่งกลับให้แก้", en: "Sent back", tone: "info" },
  discarded: { th: "ทิ้งแล้ว", en: "Discarded", tone: "muted" },
  superseded: { th: "มีร่างใหม่แทน", en: "Replaced", tone: "muted" },
};
/** ทิ้งร่างแล้วกู้คืนได้กี่วัน */
export const DRAFT_RESTORE_DAYS = 30;

/** คำสั่งที่ประตูส่งให้ AI ตอนเชื่อมต่อ (MCP initialize.instructions) — กติกาเดียวกันทุก AI */
export function serverInstructions(): string {
  return [
    "You are connected to the company ERP (product master data). Always call `whoami` first: it tells you the user's name, language and save mode.",
    "Writing product details: find_products → get_product (facts, brand card, owner writing rules) → get_product_images (look at the photos yourself) → write → show the user a preview → save_product_text only after the user clearly agrees.",
    "Preview format: one block per field, showing the old value → the new value. Let the user pick which fields to save.",
    "Thai is the main language of product text. Always write the Thai fields (name_th, introduction, description) and their English pairs (name_en, introduction_en, english_description) unless the user asks for fewer fields.",
    "Language: reply in the language the user writes in — they may switch languages within one chat (e.g. Burmese and English). If unclear, use whoami.lang (th = Thai, en = English, my = Burmese/Myanmar).",
    "If whoami.lang is 'en' or 'my' (the user cannot read Thai): under every Thai field show a line 'Meaning: <faithful back-translation of the Thai>' written in the language the user is currently using (English or Burmese). Send those back-translations in save_product_text.meanings.",
    "Never invent facts you cannot see in the photos or data (materials, sizes, weight). Ask the user instead.",
    "Never write platform_description or size_summary: the ERP computes them from the fields above.",
    "Save modes: 'direct' saves into the product (old values are kept in version history and can be undone in the ERP); 'draft' only creates a draft that a reviewer must approve; 'read' cannot save. The ERP decides the mode — tell the user which one applies after saving.",
    "If a draft was sent back (list_my_drafts shows review_note, possibly in Thai), translate the note for the user if needed and revise from that draft.",
  ].join("\n");
}
