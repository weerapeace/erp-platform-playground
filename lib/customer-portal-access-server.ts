/**
 * พอร์ทัลลูกค้า — เข้าด้วยรหัสลูกค้า (server only) · กติกา lib/customer-portal-access.ts
 *   setPin      → พนักงานตั้ง/ตั้งใหม่ (ออกรหัสลูกค้าให้ครั้งแรก · สุ่มรหัสผ่าน · คืนรหัสผ่านครั้งเดียว · เครื่องที่จำไว้หลุดหมด)
 *   setEnabled  → ปิด/เปิดการเข้าใช้ (ปิด = หลุดทันที)
 *   loginWithCode → ตรวจรหัส + ล็อกเมื่อผิดเกิน + ลงประวัติ → คืน token สำหรับคุกกี้
 *   sessionPartner → อ่านคุกกี้ → ร้าน (เช็กกับฐานข้อมูลทุกครั้ง: เปิดอยู่ + รุ่นตรง)
 * รหัสผ่านเก็บแค่ scrypt hash + salt · token = HMAC-SHA256 (ไม่ต้องเก็บ session ในฐานข้อมูล)
 */
import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import {
  LOGIN_CODE_RE, LOGIN_FAIL_TEXT, PIN_LENGTH, afterFailedAttempt, isLocked, isPinShape, lockedText,
  normalizeLoginCode, normalizePin, sessionExpiry, type PortalAccessInfo, type PortalSessionPayload,
} from "@/lib/customer-portal-access";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET_FIELDS = ["pin_hash", "pin_salt"];

export class PortalLoginError extends Error {}

const secret = () => process.env.CUSTOMER_PORTAL_SECRET || process.env.APPROVAL_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
/** ตัวเลขสุ่มไม่เอียง (crypto.randomInt) */
const randomDigits = (n: number) => Array.from({ length: n }, () => String(crypto.randomInt(0, 10))).join("");
const hashPin = (pin: string, salt: string) => crypto.scryptSync(pin, salt, 32).toString("hex");
const sign = (body: string) => crypto.createHmac("sha256", secret()).update(`cportal|${body}`).digest("base64url");

export function makeSessionToken(p: PortalSessionPayload): string {
  if (!secret()) throw new Error("ยังไม่ได้ตั้งค่ากุญแจระบบ");
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${sign(body)}`;
}
export function readSessionToken(token: unknown, now = Date.now()): PortalSessionPayload | null {
  const s = t(token); const [body, sig, extra] = s.split(".");
  if (!body || !sig || extra !== undefined || !secret()) return null;
  const expect = sign(body);
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PortalSessionPayload;
    if (!UUID.test(t(p.p)) || !Number.isFinite(p.v) || !Number.isFinite(p.e) || p.e < now) return null;
    return p;
  } catch { return null; }
}

export const accessInfo = (r: Row | null): PortalAccessInfo | null => r ? {
  login_code: t(r.login_code), enabled: r.enabled !== false, has_pin: !!r.pin_hash, pin_set_at: (r.pin_set_at as string) ?? null,
  pin_set_by: (r.pin_set_by as string) ?? null, last_login_at: (r.last_login_at as string) ?? null, locked: isLocked(r.locked_until as string | null),
} : null;

export async function accessOfPartners(admin: Admin, ids: string[]): Promise<Map<string, PortalAccessInfo>> {
  const out = new Map<string, PortalAccessInfo>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from("customer_portal_access")
      .select("partner_id,login_code,enabled,pin_hash,pin_set_at,pin_set_by,last_login_at,locked_until").in("partner_id", ids.slice(i, i + 200));
    if (error) throw new Error("โหลดข้อมูลรหัสเข้าใช้ไม่สำเร็จ");
    for (const r of (data ?? []) as Row[]) { const a = accessInfo(r); if (a) out.set(t(r.partner_id), a); }
  }
  return out;
}

async function newLoginCode(admin: Admin): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = `C${randomDigits(5)}`;
    const { data } = await admin.from("customer_portal_access").select("partner_id").eq("login_code", code).maybeSingle();
    if (!data) return code;
  }
  throw new Error("ออกรหัสลูกค้าไม่สำเร็จ ลองใหม่อีกครั้ง");
}

type Actor = { actorId: string | null; actorName: string | null };

/** ตั้ง/ตั้งใหม่รหัสผ่าน → คืนรหัสผ่าน (ครั้งเดียว) · เครื่องที่จำไว้หลุดหมด (session_ver + 1) */
export async function setPin(admin: Admin, partnerId: string, actor: Actor): Promise<{ pin: string; access: PortalAccessInfo }> {
  if (!UUID.test(partnerId)) throw new PortalLoginError("เลือกร้านก่อน");
  const { data: p } = await admin.from("partners_v2").select("id,is_active").eq("id", partnerId).maybeSingle();
  if (!p || (p as Row).is_active === false) throw new PortalLoginError("ไม่พบร้านนี้ หรือร้านปิดใช้งานแล้ว");
  const { data: cur } = await admin.from("customer_portal_access").select("*").eq("partner_id", partnerId).maybeSingle();
  const before = cur as Row | null;
  const pin = randomDigits(PIN_LENGTH);
  const salt = crypto.randomBytes(16).toString("hex");
  const now = new Date().toISOString();
  const patch: Row = {
    pin_hash: hashPin(pin, salt), pin_salt: salt, enabled: true, failed_count: 0, locked_until: null,
    session_ver: Number(before?.session_ver ?? 0) + 1, pin_set_at: now, pin_set_by: actor.actorName, updated_at: now,
  };
  const res = before
    ? await admin.from("customer_portal_access").update(patch).eq("partner_id", partnerId).select("*").single()
    : await admin.from("customer_portal_access").insert({ ...patch, partner_id: partnerId, login_code: await newLoginCode(admin) }).select("*").single();
  if (res.error) throw new Error("ตั้งรหัสไม่สำเร็จ กรุณาลองใหม่");
  const after = res.data as Row;
  await writeAudit(admin, {
    action: before ? "update" : "create", entityType: "customer_portal_access", entityId: partnerId, actorId: actor.actorId, actorName: actor.actorName,
    metadata: { partner_id: partnerId, op: "set_pin", login_code: t(after.login_code), changes: auditDiff(before, after, { secret: SECRET_FIELDS }) },
  });
  return { pin, access: accessInfo(after)! };
}

/** ปิด/เปิดการเข้าใช้ — ปิด = เครื่องที่จำไว้หลุดทันที (session_ver + 1) */
export async function setEnabled(admin: Admin, partnerId: string, enabled: boolean, actor: Actor): Promise<PortalAccessInfo> {
  const { data: cur } = await admin.from("customer_portal_access").select("*").eq("partner_id", partnerId).maybeSingle();
  const before = cur as Row | null;
  if (!before) throw new PortalLoginError("ร้านนี้ยังไม่ได้ตั้งรหัส");
  const patch: Row = { enabled, updated_at: new Date().toISOString(), ...(enabled ? { failed_count: 0, locked_until: null } : { session_ver: Number(before.session_ver ?? 1) + 1 }) };
  const { data, error } = await admin.from("customer_portal_access").update(patch).eq("partner_id", partnerId).select("*").single();
  if (error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
  await writeAudit(admin, {
    action: "update", entityType: "customer_portal_access", entityId: partnerId, actorId: actor.actorId, actorName: actor.actorName,
    metadata: { partner_id: partnerId, op: enabled ? "enable" : "disable", changes: auditDiff(before, data as Row, { secret: SECRET_FIELDS }) },
  });
  return accessInfo(data as Row)!;
}

/** เข้าด้วยรหัส → token (ผู้เรียกใส่คุกกี้) · ผิด = นับ/ล็อก + ลงประวัติ */
export async function loginWithCode(admin: Admin, input: { code: unknown; pin: unknown; remember: unknown; ua?: string | null; ip?: string | null }): Promise<{ token: string; expires: number; remember: boolean; shop: string }> {
  const code = normalizeLoginCode(input.code); const pin = normalizePin(input.pin); const remember = input.remember === true;
  if (!LOGIN_CODE_RE.test(code) || !isPinShape(pin)) throw new PortalLoginError(LOGIN_FAIL_TEXT);
  const { data } = await admin.from("customer_portal_access").select("*, partners_v2(display_name,code,is_active)").eq("login_code", code).maybeSingle();
  const r = data as Row | null;
  const meta = { login_code: code, ua: input.ua?.slice(0, 200) ?? null, ip: input.ip ?? null };
  if (!r) {
    await writeAudit(admin, { action: "portal.login_failed", entityType: "customer_portal_access", metadata: { ...meta, reason: "unknown_code" } });
    throw new PortalLoginError(LOGIN_FAIL_TEXT);
  }
  const pid = t(r.partner_id);
  const partner = (Array.isArray(r.partners_v2) ? r.partners_v2[0] : r.partners_v2) as Row | null;
  if (isLocked(r.locked_until as string | null)) throw new PortalLoginError(lockedText(r.locked_until as string));
  if (r.enabled === false || !r.pin_hash || partner?.is_active === false) {
    await writeAudit(admin, { action: "portal.login_failed", entityType: "customer_portal_access", entityId: pid, metadata: { ...meta, reason: "disabled" } });
    throw new PortalLoginError("รหัสนี้ถูกปิดการเข้าใช้ ทักแชตไลน์บริษัทเพื่อขอเปิดใหม่");
  }
  const want = Buffer.from(t(r.pin_hash), "hex"); const got = Buffer.from(hashPin(pin, t(r.pin_salt)), "hex");
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) {
    const next = afterFailedAttempt(Number(r.failed_count ?? 0));
    await admin.from("customer_portal_access").update({ ...next, updated_at: new Date().toISOString() }).eq("partner_id", pid);
    await writeAudit(admin, { action: next.locked_until ? "portal.locked" : "portal.login_failed", entityType: "customer_portal_access", entityId: pid, metadata: { ...meta, reason: "wrong_pin" } });
    throw new PortalLoginError(next.locked_until ? lockedText(next.locked_until) : LOGIN_FAIL_TEXT);
  }
  const now = new Date().toISOString();
  await admin.from("customer_portal_access").update({ failed_count: 0, locked_until: null, last_login_at: now, updated_at: now }).eq("partner_id", pid);
  const shop = t(partner?.display_name) || t(partner?.code) || "ร้าน";
  await writeAudit(admin, { action: "portal.login", entityType: "partners_v2", entityId: pid, actorName: `${shop} (รหัสลูกค้า)`, metadata: { ...meta, remember } });
  const expires = sessionExpiry(remember);
  return { token: makeSessionToken({ p: pid, v: Number(r.session_ver ?? 1), e: expires }), expires, remember, shop };
}

/** คุกกี้ → ร้าน (null = ไม่ได้เข้า/หมดอายุ/ถูกปิด/ตั้งรหัสใหม่แล้ว) */
export async function sessionPartner(admin: Admin, token: unknown): Promise<{ partnerId: string; shop: string; loginCode: string } | null> {
  const p = readSessionToken(token);
  if (!p) return null;
  const { data } = await admin.from("customer_portal_access").select("login_code,enabled,session_ver,partners_v2(display_name,code,is_active)").eq("partner_id", p.p).maybeSingle();
  const r = data as Row | null;
  if (!r || r.enabled === false || Number(r.session_ver) !== p.v) return null;
  const partner = (Array.isArray(r.partners_v2) ? r.partners_v2[0] : r.partners_v2) as Row | null;
  if (!partner || partner.is_active === false) return null;
  return { partnerId: p.p, shop: t(partner.display_name) || t(partner.code) || "ร้าน", loginCode: t(r.login_code) };
}
