/**
 * 🔑 คำขอสิทธิ์ — ของกลาง (ล้วน ๆ ไม่มี React/ฐานข้อมูล · ใช้ได้ทั้งจอ เซิร์ฟเวอร์ และเทสต์) · เจ้าของสั่ง 2026-12-17
 *
 * ไหล: พนักงานเจอ "ไม่มีสิทธิ์" → กด "ขอสิทธิ์" → แอดมินได้กระดิ่ง → กด อนุญาต / ไม่อนุญาต
 *   - จุดเจอ 1: ข้อความ 401/403 จาก API ที่บอกชื่อสิทธิ์ในวงเล็บ เช่น "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption)"
 *       → apiFetch (lib/api) จับเอง → แจ้งมุมจอพร้อมปุ่ม "ขอสิทธิ์" (components/permission-request · PermissionRequestListener)
 *   - จุดเจอ 2: กล่อง "ไม่มีสิทธิ์เข้าหน้านี้" กลาง (AccessDenied) → ปุ่ม "ขอสิทธิ์" (ไม่รู้ชื่อสิทธิ์ = เซิร์ฟเวอร์หาเองจากเมนูของหน้านั้น)
 *   - อนุญาต = ให้สิทธิ์รายคน (erp_user_permissions grant) เฉพาะคนที่ขอ · ย้อนกลับได้ · ลงประวัติ (audit)
 * API: /api/permission-requests · ตาราง erp_permission_requests · หน้าแอดมิน: /admin/role-board แท็บ "คำขอสิทธิ์"
 * ⚠️ ใช้กับสิทธิ์ในทะเบียน erp_permissions เท่านั้น — "ใครใช้ได้" ของศูนย์ AI ที่เสียเงิน (/admin/paid-services) เป็นอีกระบบ
 */

export type PermissionRequestStatus = "pending" | "approved" | "denied" | "cancelled";
export type PermissionDecision = "approve" | "deny" | "undo";

export type PermissionRequestRow = {
  id: string;
  user_id: string;
  user_name: string;
  user_role: string | null;
  permission_key: string;
  permission_label: string | null;
  reason: string | null;
  page_url: string | null;
  status: PermissionRequestStatus;
  decided_by_name: string | null;
  decided_at: string | null;
  created_at: string;
};

/** ผลตอนกดขอ (POST) */
export type PermissionAskResult =
  | { ok: true; state: "sent" | "duplicate" | "already"; id?: string; permission_key: string; permission_label: string | null }
  | { ok: false; state: "unknown"; error: string };

/** ชื่อเหตุการณ์ที่ apiFetch ยิงเมื่อเจอข้อความ "ไม่มีสิทธิ์" ที่บอกชื่อสิทธิ์ */
export const PERMISSION_NEEDED_EVENT = "erp:permission-needed";
export type PermissionNeededDetail = { key: string; message: string };

/** ประเภทกระดิ่ง (erp_notifications.event_type) + กฎคนรับ (erp_notification_rules · ไม่มีกฎ = แอดมินทุกคน) */
export const PERMISSION_REQUEST_EVENT = "permission.request";
export const PERMISSION_DECIDED_EVENT = "permission.decided";

/** ลิงก์ในกระดิ่งของแอดมิน → เปิดหน้ารวมคำขอ + ป๊อปคำขอใบนั้น */
export const permissionRequestLink = (id?: string | null): string =>
  `/admin/role-board?mode=requests${id ? `&req=${encodeURIComponent(id)}` : ""}`;

const KEY_RE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i;
/** ชื่อสิทธิ์หน้าตาถูกไหม (เช่น ai.caption · products.cost.view) */
export const isPermissionKey = (v: unknown): v is string => typeof v === "string" && v.length <= 80 && KEY_RE.test(v);

/**
 * ดึงชื่อสิทธิ์จากข้อความ "ไม่มีสิทธิ์" — หาในวงเล็บก่อน "(ai.caption)" แล้วค่อยหาคำที่หน้าตาเป็นชื่อสิทธิ์ท้ายประโยค
 * คืน null ถ้าไม่เจอ (ห้ามเดา — ขอผิดสิทธิ์ = แอดมินให้สิทธิ์ผิดตัว)
 */
export function extractPermissionKey(text: unknown): string | null {
  if (typeof text !== "string" || !text) return null;
  for (const m of text.matchAll(/\(([^()\s]{3,80})\)/g)) if (isPermissionKey(m[1])) return m[1];
  const m2 = text.match(/สิทธิ์\s+([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)/i);
  return m2 && isPermissionKey(m2[1]) ? m2[1] : null;
}

/** ข้อความนี้เป็นเรื่อง "ไม่มีสิทธิ์" ไหม (กันจับชื่อในวงเล็บของ error อื่น) */
export function looksLikePermissionDenied(status: number, text: unknown): boolean {
  if (status !== 401 && status !== 403) return false;
  return typeof text === "string" && /สิทธิ์|permission|not allowed|forbidden/i.test(text);
}

/** ป้ายสถานะ 2 ภาษา (เรียกตอน render) */
export function statusLabel(s: PermissionRequestStatus, t: (th: string, en: string) => string): string {
  return s === "pending" ? t("รอตอบ", "Pending")
    : s === "approved" ? t("อนุญาตแล้ว", "Approved")
    : s === "denied" ? t("ไม่อนุญาต", "Denied")
    : t("ยกเลิก", "Cancelled");
}

/**
 * หาสิทธิ์ของหน้าจากเมนู (ตอน AccessDenied ไม่บอกชื่อสิทธิ์) — เลือกเมนูที่ลิงก์ยาวที่สุดที่เป็นต้นทางของหน้านั้น
 *   /admin/mcp?x=1 → เมนู /admin/mcp · /tasks/samples/abc → เมนู /tasks/samples (ถ้าไม่มีค่อย /tasks)
 */
export function resolvePagePermission(pageUrl: string | null | undefined, menus: { href: string | null; permission_key: string | null }[]): string | null {
  if (!pageUrl) return null;
  let path = pageUrl;
  try { path = new URL(pageUrl, "https://x.local").pathname; } catch { /* ใช้ตามที่ส่งมา */ }
  path = path.replace(/\/+$/, "") || "/";
  let best: { len: number; key: string } | null = null;
  for (const m of menus) {
    const href = (m.href ?? "").split("?")[0].replace(/\/+$/, "");
    if (!href || !isPermissionKey(m.permission_key)) continue;
    if (path === href || path.startsWith(`${href}/`)) {
      if (!best || href.length > best.len) best = { len: href.length, key: m.permission_key };
    }
  }
  return best?.key ?? null;
}

/** ตัดข้อความเหตุผล/ลิงก์ให้สั้น (กันยัดยาว) */
export const cleanReason = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim().slice(0, 300) : "";
  return s || null;
};
export const cleanPageUrl = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.startsWith("/") ? s.slice(0, 300) : null;
};
