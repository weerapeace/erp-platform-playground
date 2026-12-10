/**
 * Vector Editor เซสชัน 11 — ลิงก์อนุมัติลูกค้า (server เท่านั้น)
 *   โทเคน = base64url("vap.<approvalId>.<exp>") + "." + HMAC — ไม่ต้องเก็บโทเคนใน DB · หมดอายุในตัว · ยกเลิกได้ด้วย cancelled_at
 *   รหัสเปิดดู (ถ้าตั้ง) เก็บเป็น hash (sha256 + secret) ไม่เก็บตัวจริง
 *   แบบเดียวกับ lib/approval-token (งานย่อย LINE) แต่คนละ prefix → โทเคนของสองระบบใช้แทนกันไม่ได้
 * ใช้ที่: app/api/vector-files/[id]/approvals · app/api/vector-approval/[token]
 */
import crypto from "node:crypto";
import { appBaseUrl } from "@/lib/app-url";

const SECRET = process.env.APPROVAL_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev-approval-secret";
const sig = (p: string) => crypto.createHmac("sha256", SECRET).update(p).digest("base64url").slice(0, 32);

export function signVectorApproval(id: string, expiresAt: Date): string {
  const p = `vap.${id}.${Math.floor(expiresAt.getTime() / 1000)}`;
  return `${Buffer.from(p).toString("base64url")}.${sig(p)}`;
}

/** โทเคน → รหัสลิงก์ (ถูกต้อง + ยังไม่หมดอายุ) · ไม่งั้น null */
export function verifyVectorApproval(token: string, nowMs = Date.now()): { id: string; exp: number } | null {
  try {
    const [b64, s] = String(token || "").split(".");
    if (!b64 || !s) return null;
    const p = Buffer.from(b64, "base64url").toString("utf8");
    if (sig(p) !== s) return null;
    const [pre, id, expStr] = p.split(".");
    const exp = Number(expStr);
    if (pre !== "vap" || !id || !Number.isFinite(exp) || exp * 1000 < nowMs) return null;
    return { id, exp };
  } catch { return null; }
}

export const vectorApprovalUrl = (token: string) => `${appBaseUrl()}/approve-design/${token}`;
export const hashPin = (pin: string) => crypto.createHash("sha256").update(`${SECRET}:vap-pin:${pin.trim()}`).digest("hex");
export const pinOk = (hash: string | null, pin: unknown) => !hash || (typeof pin === "string" && pin.trim() !== "" && hashPin(pin) === hash);

export const VECTOR_APPROVAL_SELECT = "id, file_id, version_id, mockup_version_id, title, note, status, customer_name, customer_comment, decided_at, expires_at, pin_hash, watermark, allow_download, view_count, last_viewed_at, sent_line_at, sent_line_by_name, cancelled_at, created_by_name, created_at";
