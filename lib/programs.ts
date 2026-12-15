/**
 * โปรแกรมให้ดาวน์โหลด + ส่งให้พนักงาน (ตรรกะล้วน · ใช้ได้ทั้งหน้าจอและ API · มีเทสต์)
 *   หน้าแอดมิน /admin/downloads · หน้าพนักงาน /my-programs · API /api/admin/programs* · /api/my-programs
 *   ตาราง erp_programs (รายการโปรแกรม) · erp_program_sends (ส่งให้ใคร เปิดดูหรือยัง)
 *   "เชื่อมบัญชีแล้ว" = audit_logs action desktop_link (metadata.app = desktop_app) — บันทึกโดย /api/desktop-link อยู่แล้ว
 * คู่มือ: docs/downloads-page.md
 */

export type ProgramKind = "download" | "nas";

export type Program = {
  id: string;
  kind: ProgramKind;
  name: string;
  name_en: string | null;
  description: string | null;
  description_en: string | null;
  url: string | null;
  nas_path: string | null;
  platform: string | null;
  version: string | null;
  updated_on: string | null;
  howto: string | null;
  howto_en: string | null;
  howto_url: string | null;
  desktop_app: string | null;
  verified: boolean;
  sort_order: number;
  hidden: boolean;
  deleted_at: string | null;
  updated_at?: string | null;
};

/** ช่องที่แอดมินแก้ได้ (ตอนสร้าง = ช่องเดียวกัน) */
export const PROGRAM_EDIT_FIELDS = [
  "kind", "name", "name_en", "description", "description_en", "url", "nas_path", "platform", "version",
  "updated_on", "howto", "howto_en", "howto_url", "desktop_app", "verified", "sort_order", "hidden",
] as const;
export type ProgramPatch = Partial<Pick<Program, (typeof PROGRAM_EDIT_FIELDS)[number]>>;

const txt = (v: unknown, max = 500): string | null => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

/** ลิงก์ดาวน์โหลด/วิธีใช้: ยอมเฉพาะ path ในเว็บ ERP (/…) หรือ https:// — กันลิงก์ javascript: */
export function safeLink(v: unknown): string | null {
  const s = txt(v, 1000);
  if (!s) return null;
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  return /^https:\/\/[^\s]+$/i.test(s) ? s : null;
}

/** ทำความสะอาดค่าที่ส่งมาแก้ — คืนเฉพาะช่องที่ส่งมา + error ภาษาคน (ไทย|อังกฤษ) */
export function cleanProgramPatch(raw: Record<string, unknown>, opts: { creating?: boolean } = {}): { patch: ProgramPatch; error: string | null } {
  const p: ProgramPatch = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(raw, k);
  if (has("kind") || opts.creating) p.kind = raw.kind === "nas" ? "nas" : "download";
  if (has("name") || opts.creating) {
    const n = txt(raw.name, 120);
    if (!n) return { patch: p, error: "ต้องใส่ชื่อโปรแกรม|Program name is required" };
    p.name = n;
  }
  for (const k of ["name_en", "platform", "version", "desktop_app"] as const) if (has(k)) p[k] = txt(raw[k], 120);
  for (const k of ["description", "description_en"] as const) if (has(k)) p[k] = txt(raw[k], 500);
  for (const k of ["howto", "howto_en"] as const) if (has(k)) p[k] = txt(raw[k], 3000);
  if (has("nas_path")) p.nas_path = txt(raw.nas_path, 400)?.replace(/^"(.*)"$/, "$1") ?? null;
  if (has("url")) {
    if (txt(raw.url) && !safeLink(raw.url)) return { patch: p, error: "ลิงก์ดาวน์โหลดต้องขึ้นต้นด้วย / หรือ https://|Download link must start with / or https://" };
    p.url = safeLink(raw.url);
  }
  if (has("howto_url")) {
    if (txt(raw.howto_url) && !safeLink(raw.howto_url)) return { patch: p, error: "ลิงก์วิธีใช้ต้องขึ้นต้นด้วย / หรือ https://|How-to link must start with / or https://" };
    p.howto_url = safeLink(raw.howto_url);
  }
  if (has("updated_on")) {
    const d = txt(raw.updated_on, 10);
    p.updated_on = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  }
  if (has("verified")) p.verified = raw.verified === true;
  if (has("hidden")) p.hidden = raw.hidden === true;
  if (has("sort_order")) { const n = Number(raw.sort_order); p.sort_order = Number.isFinite(n) ? Math.round(n) : 100; }
  const kind = p.kind;
  if (opts.creating) {
    if (kind === "download" && !p.url) return { patch: p, error: "โปรแกรมดาวน์โหลดต้องมีลิงก์ไฟล์|A download needs a file link" };
    if (kind === "nas" && !p.nas_path) return { patch: p, error: "โปรแกรมบน NAS ต้องมีที่อยู่โฟลเดอร์|A NAS program needs a folder path" };
  }
  return { patch: p, error: null };
}

// ── สถานะผู้รับ (แบบ B) ───────────────────────────────────────────────

export type RecipientStatus = "sent" | "opened" | "linked";

export const RECIPIENT_STATUS_LABEL: Record<RecipientStatus, { th: string; en: string; tone: string }> = {
  sent: { th: "ยังไม่เปิด", en: "Not opened", tone: "bg-slate-100 text-slate-600" },
  opened: { th: "เปิดลิงก์แล้ว", en: "Opened", tone: "bg-amber-50 text-amber-700" },
  linked: { th: "เชื่อมบัญชีแล้ว", en: "Linked", tone: "bg-emerald-50 text-emerald-700" },
};

export type SendRow = { id: string; program_id: string; user_id: string; sent_at: string; opened_at: string | null; reminded_at: string | null; remind_count: number; line_sent: boolean };

export type Recipient = {
  user_id: string;
  status: RecipientStatus;
  last_sent_at: string;
  opened_at: string | null;
  reminded_at: string | null;
  sends: number;
  /** ส่งเตือนอีกครั้งได้ไหม (ยังไม่จบ) */
  pending: boolean;
};

/**
 * รวมการส่งหลายครั้งต่อคน → สถานะเดียว
 *   linked = เชื่อมบัญชีในโปรแกรมแล้ว (เฉพาะโปรแกรมที่มี desktop_app)
 *   opened = เปิดการแจ้งเตือน/หน้าโปรแกรมของฉันแล้ว
 *   "จบแล้ว" (ไม่ต้องเตือน) = linked · หรือโปรแกรมที่ไม่มีการเชื่อมบัญชี แล้วเปิดดูแล้ว
 */
export function recipientsOf(sends: SendRow[], linkedUserIds: Set<string>, hasDesktopApp: boolean): Recipient[] {
  const by = new Map<string, SendRow[]>();
  for (const s of sends) by.set(s.user_id, [...(by.get(s.user_id) ?? []), s]);
  const out: Recipient[] = [];
  for (const [uid, rows] of by) {
    const last = rows.reduce((a, b) => (a.sent_at > b.sent_at ? a : b));
    const opened = rows.map((r) => r.opened_at).filter(Boolean).sort().pop() ?? null;
    const reminded = rows.map((r) => r.reminded_at).filter(Boolean).sort().pop() ?? null;
    const linked = hasDesktopApp && linkedUserIds.has(uid);
    const status: RecipientStatus = linked ? "linked" : opened ? "opened" : "sent";
    out.push({
      user_id: uid, status, last_sent_at: last.sent_at, opened_at: opened, reminded_at: reminded,
      sends: rows.length + rows.reduce((n, r) => n + (r.remind_count || 0), 0),
      pending: hasDesktopApp ? !linked : !opened,
    });
  }
  const rank: Record<RecipientStatus, number> = { sent: 0, opened: 1, linked: 2 };
  return out.sort((a, b) => rank[a.status] - rank[b.status] || b.last_sent_at.localeCompare(a.last_sent_at));
}

// ── ข้อความที่พนักงานได้รับ ─────────────────────────────────────────────

export const PROGRAM_SENT_EVENT = "program_sent";

/** หน้าที่พนักงานกดเปิด (เปิดแล้วนับเป็น "เปิดลิงก์แล้ว") */
export const myProgramLink = (programId: string) => `/my-programs?open=${encodeURIComponent(programId)}`;

export function programTitle(p: Pick<Program, "name">, remind = false): string {
  return remind ? `เตือนอีกครั้ง: ติดตั้งโปรแกรม ${p.name}` : `มีโปรแกรมให้ติดตั้ง: ${p.name}`;
}

/** ข้อความ LINE / เนื้อหาแจ้งเตือน (ภาษาไทย — ข้อความส่งออกนอกระบบตามภาษาที่ตั้งไว้ §46 4.2 ข้อ 5) */
export function programMessage(p: Pick<Program, "name" | "kind" | "nas_path" | "howto">, note: string | null, link: string | null, remind = false): string {
  const lines = [programTitle(p, remind)];
  if (note?.trim()) lines.push("", note.trim());
  if (p.kind === "nas" && p.nas_path) lines.push("", `ที่อยู่: ${p.nas_path}`);
  if (p.howto?.trim()) lines.push("", "วิธีใช้:", p.howto.trim());
  if (link) lines.push("", `เปิดดู: ${link}`);
  return lines.join("\n");
}

/** ตัดซ้ำ + เฉพาะ uuid */
export function uniqIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.map((x) => String(x ?? "").trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
}

/** ส่งได้สูงสุดกี่คนต่อครั้ง (กันกดผิดส่งทั้งบริษัท + โควตา LINE) */
export const MAX_RECIPIENTS = 200;
