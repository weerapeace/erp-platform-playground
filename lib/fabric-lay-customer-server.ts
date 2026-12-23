/**
 * ✂️ วางแบบบนผ้าลาย — โหมดลูกค้า (server only) · กติกา lib/fabric-lay-customer.ts
 *   createLink / issueCode / updateLink → พนักงาน (คืนรหัสครั้งเดียว · เก็บแค่ scrypt hash)
 *   loginLink   → ลูกค้าใส่รหัส (ใช้ได้ครั้งเดียว · ผิด 5 ครั้งล็อก 15 นาที) → token คุกกี้ (HMAC · หมดพร้อมลิงก์)
 *   sessionLink → อ่านคุกกี้ + เช็กฐานข้อมูลทุกครั้ง (เปิดอยู่ · ยังไม่หมดอายุ · รุ่นตรง)
 *   requestRenew → ลูกค้าขอรหัสใหม่ → กระดิ่ง (fabric_lay.customer_renew) + LINE (lib/fabric-lay-line-server)
 */
import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { ruleRecipients } from "@/lib/notify-recipients";
import { pushRenewLine } from "@/lib/fabric-lay-line-server";
import {
  CODE_LEN, GATE_KEY, GATE_SHOW, MAX_AI_QUOTA, MAX_SHARED_FABRICS, TOUR_KEY, afterFailed, cleanGate, cleanTour, isCodeShape, isCustomCodeShape, isExpired, isLocked, normalizeCode, pickRandom, resolveExpiry, saltWithLen, codeLenOf, type GateFabric, type GateSettings, type TourPage,
} from "@/lib/fabric-lay-customer";

type Admin = ReturnType<typeof supabaseAdmin>;
export type LinkRow = {
  id: string; slug: string; label: string; label_en: string | null; partner_id: string | null;
  code_hash: string | null; code_salt: string | null; code_custom: boolean; code_issued_at: string | null; code_used_at: string | null;
  expires_at: string; pattern_ids: string[]; fabric_ids: string[]; ai_quota: number; ai_used: number; session_ver: number;
  failed_count: number; locked_until: string | null; renew_requested_at: string | null; last_seen_at: string | null;
  note: string | null; is_active: boolean; deleted_at: string | null; created_by: string | null; created_at: string; updated_at: string;
};
export type Actor = { id: string | null; name: string | null };
export class LayUserError extends Error {}

/** ผู้ทำ (พนักงาน) จากคำขอ */
export async function actorOf(request: Request): Promise<Actor> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

export const RENEW_EVENT = "fabric_lay.customer_renew";
const SECRET_FIELDS = ["code_hash", "code_salt"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const secret = () => process.env.CUSTOMER_PORTAL_SECRET || process.env.APPROVAL_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const sign = (body: string) => crypto.createHmac("sha256", secret()).update(`laycust|${body}`).digest("base64url");
const hash = (code: string, salt: string) => crypto.scryptSync(code, salt, 32).toString("hex");
const digits = (n: number) => Array.from({ length: n }, () => String(crypto.randomInt(0, 10))).join("");
const SLUG_CH = "abcdefghijkmnpqrstuvwxyz23456789";
const newSlug = () => Array.from({ length: 10 }, () => SLUG_CH[crypto.randomInt(0, SLUG_CH.length)]).join("");
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;

/** ส่วนที่พนักงานเห็น (ไม่มีแฮชรหัส) */
export function staffView(r: LinkRow) {
  const { code_hash: _h, code_salt: _s, ...rest } = r;
  void _h; void _s;
  return rest;
}

function codeFor(input: { code?: unknown }): { code: string; custom: boolean } {
  const raw = input.code == null || input.code === "" ? null : normalizeCode(input.code);
  if (raw !== null) {
    if (!isCustomCodeShape(raw)) throw new LayUserError("รหัสที่ตั้งเองต้องเป็นอักษรอังกฤษ/ตัวเลข 4–12 ตัว");
    return { code: raw, custom: true };
  }
  return { code: digits(CODE_LEN), custom: false };
}
function cleanPatterns(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.map(String).filter((x) => UUID.test(x)))].slice(0, 50) : [];
}
function cleanFabricIds(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.map(String).filter((x) => UUID.test(x)))].slice(0, MAX_SHARED_FABRICS) : [];
}
function cleanQuota(v: unknown, fallback: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_AI_QUOTA, n)) : fallback;
}

export async function createLink(admin: Admin, input: Record<string, unknown>, actor: Actor): Promise<{ link: LinkRow; code: string }> {
  const label = txt(input.label, 120);
  if (!label) throw new LayUserError("ใส่ชื่อร้าน/ลูกค้าก่อน");
  const expires = resolveExpiry(input.expires);
  if (!expires) throw new LayUserError("เลือกอายุรหัส (1 ชม.–90 วัน)");
  const { code, custom } = codeFor(input);
  const salt = saltWithLen(crypto.randomBytes(16).toString("hex"), code);
  const now = new Date().toISOString();
  let row: LinkRow | null = null;
  for (let i = 0; i < 4 && !row; i++) {
    const { data, error } = await admin.from("fabric_lay_customer_links").insert({
      slug: newSlug(), label, label_en: txt(input.label_en, 120), partner_id: UUID.test(String(input.partner_id ?? "")) ? input.partner_id : null,
      code_hash: hash(code, salt), code_salt: salt, code_custom: custom, code_issued_at: now, expires_at: expires,
      pattern_ids: cleanPatterns(input.pattern_ids), fabric_ids: cleanFabricIds(input.fabric_ids), ai_quota: cleanQuota(input.ai_quota, 10), note: txt(input.note, 1000), created_by: actor.id,
    }).select("*").single();
    if (!error) row = data as LinkRow;
    else if (!/duplicate|unique/i.test(error.message)) throw new Error("สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่");
  }
  if (!row) throw new Error("สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่");
  await writeAudit(admin, { action: "create", entityType: "fabric_lay_customer_links", entityId: row.id, actorId: actor.id, actorName: actor.name, metadata: { label, expires_at: expires, custom_code: custom, ai_quota: row.ai_quota, patterns: row.pattern_ids.length } });
  return { link: row, code };
}

/** ออกรหัสใหม่ (ลิงก์เดิม · ผ้า/แผนอยู่ครบ) — ต่ออายุได้พร้อมกัน */
export async function issueCode(admin: Admin, id: string, input: Record<string, unknown>, actor: Actor): Promise<{ link: LinkRow; code: string }> {
  const { data: before } = await admin.from("fabric_lay_customer_links").select("*").eq("id", id).maybeSingle();
  if (!before) throw new LayUserError("ไม่พบลิงก์นี้");
  const b = before as LinkRow;
  const expires = input.expires ? resolveExpiry(input.expires) : (isExpired(b.expires_at) ? null : b.expires_at);
  if (!expires) throw new LayUserError("รหัสเดิมหมดอายุแล้ว — เลือกอายุรหัสใหม่");
  const { code, custom } = codeFor(input);
  const salt = saltWithLen(crypto.randomBytes(16).toString("hex"), code);
  const now = new Date().toISOString();
  const patch = { code_hash: hash(code, salt), code_salt: salt, code_custom: custom, code_issued_at: now, code_used_at: null, failed_count: 0, locked_until: null, renew_requested_at: null, expires_at: expires, is_active: true, deleted_at: null, updated_at: now };
  const { data, error } = await admin.from("fabric_lay_customer_links").update(patch).eq("id", id).select("*").single();
  if (error || !data) throw new Error("ออกรหัสใหม่ไม่สำเร็จ กรุณาลองใหม่");
  await writeAudit(admin, { action: "fabric_lay.customer_new_code", entityType: "fabric_lay_customer_links", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { label: b.label, custom_code: custom, changes: auditDiff(b as unknown as Record<string, unknown>, data as Record<string, unknown>, { secret: SECRET_FIELDS }) } });
  return { link: data as LinkRow, code };
}

export async function updateLink(admin: Admin, id: string, input: Record<string, unknown>, actor: Actor): Promise<LinkRow> {
  const { data: before } = await admin.from("fabric_lay_customer_links").select("*").eq("id", id).maybeSingle();
  if (!before) throw new LayUserError("ไม่พบลิงก์นี้");
  const b = before as LinkRow;
  const patch: Record<string, unknown> = {};
  if ("label" in input) { const l = txt(input.label, 120); if (!l) throw new LayUserError("ใส่ชื่อร้าน/ลูกค้าก่อน"); patch.label = l; }
  if ("label_en" in input) patch.label_en = txt(input.label_en, 120);
  if ("note" in input) patch.note = txt(input.note, 1000);
  if ("expires" in input) { const e = resolveExpiry(input.expires); if (!e) throw new LayUserError("อายุรหัสต้องอยู่ระหว่าง 1 ชม.–90 วัน"); patch.expires_at = e; }
  if ("pattern_ids" in input) patch.pattern_ids = cleanPatterns(input.pattern_ids);
  if ("fabric_ids" in input) patch.fabric_ids = cleanFabricIds(input.fabric_ids);
  if ("ai_quota" in input) patch.ai_quota = cleanQuota(input.ai_quota, b.ai_quota);
  if ("is_active" in input) {
    const on = input.is_active === true;
    patch.is_active = on; patch.deleted_at = on ? null : new Date().toISOString();
    if (!on) patch.session_ver = b.session_ver + 1;   // ปิด = หลุดทันที
  }
  if (!Object.keys(patch).length) throw new LayUserError("ไม่มีช่องที่ต้องแก้");
  patch.updated_at = new Date().toISOString();
  const { data, error } = await admin.from("fabric_lay_customer_links").update(patch).eq("id", id).select("*").single();
  if (error || !data) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
  await writeAudit(admin, { action: "is_active" in input ? (input.is_active ? "restore" : "delete") : "update", entityType: "fabric_lay_customer_links", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { label: b.label, changes: auditDiff(b as unknown as Record<string, unknown>, data as Record<string, unknown>, { secret: SECRET_FIELDS }) } });
  return data as LinkRow;
}

// ── ฝั่งลูกค้า ──
type Payload = { l: string; v: number; e: number };
export function makeToken(p: Payload): string {
  if (!secret()) throw new Error("ยังไม่ได้ตั้งค่ากุญแจระบบ");
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${sign(body)}`;
}
function readToken(token: unknown): Payload | null {
  const [body, sig, extra] = String(token ?? "").split(".");
  if (!body || !sig || extra !== undefined || !secret()) return null;
  const want = sign(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload; return UUID.test(p.l) && Number.isFinite(p.v) ? p : null; }
  catch { return null; }
}

async function bySlug(admin: Admin, slug: string): Promise<LinkRow | null> {
  if (!/^[a-z0-9]{10}$/.test(slug)) return null;
  const { data } = await admin.from("fabric_lay_customer_links").select("*").eq("slug", slug).maybeSingle();
  return (data as LinkRow | null) ?? null;
}

export type LayState =
  | { state: "none" }
  | { state: "off" | "expired" | "login"; label: string; renewRequested: boolean; codeLen?: number | null; locked?: string | null }
  | { state: "in"; link: LinkRow };

/** สถานะลิงก์ + คุกกี้ (ใช้ทั้งหน้าเปิดแรกและทุก API ของลูกค้า) */
export async function sessionLink(admin: Admin, slug: string, token: unknown): Promise<LayState> {
  const r = await bySlug(admin, slug);
  if (!r) return { state: "none" };
  const base = { label: r.label, renewRequested: !!r.renew_requested_at && (!r.code_issued_at || r.renew_requested_at > r.code_issued_at) };
  if (!r.is_active) return { state: "off", ...base };
  if (isExpired(r.expires_at)) return { state: "expired", ...base };
  const p = readToken(token);
  if (!p || p.l !== r.id || p.v !== r.session_ver) return { state: "login", ...base, codeLen: codeLenOf(r), locked: isLocked(r.locked_until) ? r.locked_until : null };
  if (!r.last_seen_at || Date.now() - Date.parse(r.last_seen_at) > 10 * 60e3) {
    void admin.from("fabric_lay_customer_links").update({ last_seen_at: new Date().toISOString() }).eq("id", r.id).then(() => {}, () => {});
  }
  return { state: "in", link: r };
}

/** จองการลองรหัส 1 ครั้ง (นับเป็นผิดไว้ก่อน · รหัสถูกค่อยล้าง) · null = ล็อกอยู่/แย่งกันจนจองไม่ได้ */
export async function claimTry(admin: Admin, r: Pick<LinkRow, "id" | "failed_count" | "locked_until">): Promise<ReturnType<typeof afterFailed> | null> {
  let seen = { failed_count: r.failed_count, locked_until: r.locked_until };
  for (let i = 0; i < 6; i++) {
    if (isLocked(seen.locked_until)) return null;
    const next = afterFailed(seen.failed_count);
    const q = admin.from("fabric_lay_customer_links").update({ ...next, updated_at: new Date().toISOString() }).eq("id", r.id).eq("failed_count", seen.failed_count);
    const { data, error } = await (seen.locked_until ? q.eq("locked_until", seen.locked_until) : q.is("locked_until", null)).select("id");
    if (error) throw new Error("เข้าใช้งานไม่สำเร็จ กรุณาลองใหม่");
    if (data?.length) return next;
    const { data: now } = await admin.from("fabric_lay_customer_links").select("failed_count, locked_until").eq("id", r.id).maybeSingle();
    if (!now) return null;
    seen = now as typeof seen;
  }
  return null;
}

export async function loginLink(admin: Admin, slug: string, input: { code: unknown; ua?: string | null; ip?: string | null }): Promise<{ token: string; expires: number; link: LinkRow }> {
  const r = await bySlug(admin, slug);
  const code = normalizeCode(input.code);
  const fail = "รหัสไม่ถูกต้อง หรือถูกใช้ไปแล้ว — ขอรหัสใหม่จากพนักงาน";
  if (!r || !r.is_active) throw new LayUserError("ลิงก์นี้ถูกปิดแล้ว ติดต่อพนักงานเพื่อขอลิงก์ใหม่");
  if (isExpired(r.expires_at)) throw new LayUserError("รหัสหมดอายุแล้ว — กดขอรหัสใหม่");
  if (isLocked(r.locked_until)) throw new LayUserError(`ใส่รหัสผิดหลายครั้ง ลองใหม่หลัง ${new Date(r.locked_until!).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" })} น.`);
  const meta = { label: r.label, ua: input.ua?.slice(0, 200) ?? null, ip: input.ip ?? null };
  // นับครั้งก่อนตรวจรหัส (จองแบบกันชนกัน) — ยิงพร้อมกันหลายคำขอก็เดาได้ไม่เกิน 5 ครั้ง
  const next = await claimTry(admin, r);
  if (!next) throw new LayUserError("ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่");
  const ok = isCodeShape(code) && !r.code_used_at && r.code_hash && r.code_salt
    && crypto.timingSafeEqual(Buffer.from(r.code_hash, "hex"), Buffer.from(hash(code, r.code_salt), "hex"));
  if (!ok) {
    await writeAudit(admin, { action: next.locked_until ? "fabric_lay.customer_locked" : "fabric_lay.customer_login_failed", entityType: "fabric_lay_customer_links", entityId: r.id, actorName: `${r.label} (ลูกค้า)`, metadata: { ...meta, used: !!r.code_used_at } });
    throw new LayUserError(next.locked_until ? "ใส่รหัสผิด 5 ครั้ง ล็อก 15 นาที" : fail);
  }
  const now = new Date().toISOString();
  // ใช้รหัสได้เครื่องเดียว: 2 เครื่องกดพร้อมกัน มีเครื่องเดียวที่เขียนสำเร็จ
  const { data: used, error: useErr } = await admin.from("fabric_lay_customer_links").update({ code_used_at: now, failed_count: 0, locked_until: null, last_seen_at: now, updated_at: now })
    .eq("id", r.id).is("code_used_at", null).eq("code_hash", r.code_hash!).select("id");
  if (useErr) throw new Error("เข้าใช้งานไม่สำเร็จ กรุณาลองใหม่");
  if (!used?.length) throw new LayUserError(fail);
  await writeAudit(admin, { action: "fabric_lay.customer_login", entityType: "fabric_lay_customer_links", entityId: r.id, actorName: `${r.label} (ลูกค้า)`, metadata: meta });
  const expires = Date.parse(r.expires_at);
  return { token: makeToken({ l: r.id, v: r.session_ver, e: expires }), expires, link: { ...r, code_used_at: now } };
}

export async function requestRenew(admin: Admin, slug: string): Promise<void> {
  const r = await bySlug(admin, slug);
  if (!r) throw new LayUserError("ไม่พบลิงก์นี้");
  const pending = !!r.renew_requested_at && (!r.code_issued_at || r.renew_requested_at > r.code_issued_at);
  const age = pending ? Date.now() - Date.parse(r.renew_requested_at!) : Infinity;
  if (age < 10 * 60e3) return;   // กันกดรัว
  const now = new Date().toISOString();
  // กดพร้อมกันหลายครั้ง มีครั้งเดียวที่เขียนสำเร็จ = แจ้งครั้งเดียว
  const q = admin.from("fabric_lay_customer_links").update({ renew_requested_at: now, updated_at: now }).eq("id", r.id);
  const { data: won, error } = await (r.renew_requested_at ? q.eq("renew_requested_at", r.renew_requested_at) : q.is("renew_requested_at", null)).select("id");
  if (error) throw new Error("ส่งคำขอไม่สำเร็จ กรุณาลองใหม่");
  if (!won?.length) return;
  const rc = await ruleRecipients(admin, RENEW_EVENT).catch(() => ({ ids: [] as string[], source: "off" as const }));
  const ids = rc.source === "off" ? [] : rc.ids;
  const bell = async () => {
    if (!ids.length) return;
    await admin.from("erp_notifications").insert(ids.map((uid) => ({
      user_id: uid, event_type: RENEW_EVENT, title: `ลูกค้าขอรหัสใหม่ · ${r.label}`, body: "วางแบบบนผ้า — กดออกรหัสใหม่แล้วส่งให้ลูกค้า",
      link_url: `/master/fabric-lay?tab=customers&open=${r.id}`, entity_type: "fabric_lay_customer_links", entity_id: r.id, priority: "normal",
    })));
  };
  // LINE มีโควตา: คำขอเดิมที่ยังไม่ออกรหัสให้ เตือนซ้ำได้ทุก 12 ชม. (กระดิ่งยังทุก 10 นาที)
  const [line] = await Promise.all([age >= 12 * 3600e3 ? pushRenewLine(admin, r, ids) : 0, bell().catch(() => {})]);
  await writeAudit(admin, { action: "fabric_lay.customer_renew", entityType: "fabric_lay_customer_links", entityId: r.id, actorName: `${r.label} (ลูกค้า)`, metadata: { label: r.label, line_sent: line } });
}

/** แจ้งพนักงานทางกระดิ่ง (ตั้งคนรับได้ที่กฎแจ้งเตือน · ไม่ตั้ง = แอดมิน) — ลูกค้าสร้างแผน / ได้รูป AI */
export const PLAN_EVENT = "fabric_lay.customer_plan";
export const AI_EVENT = "fabric_lay.customer_ai";
export async function notifyStaff(admin: Admin, link: LinkRow, event: string, title: string, body: string): Promise<void> {
  try {
    const rc = await ruleRecipients(admin, event);
    if (rc.source === "off" || !rc.ids.length) return;
    await admin.from("erp_notifications").insert(rc.ids.map((uid) => ({
      user_id: uid, event_type: event, title: `${title} · ${link.label}`, body,
      link_url: `/master/fabric-lay?tab=customers&work=${link.id}`, entity_type: "fabric_lay_customer_links", entity_id: link.id, priority: "normal",
    })));
  } catch { /* เงียบ */ }
}

/** หน้าวิธีใช้ (แก้ได้ที่แท็บลิงก์ลูกค้า) · ยังไม่ตั้ง = ค่าเริ่ม */
export async function loadTour(admin: Admin): Promise<TourPage[]> {
  const { data } = await admin.from("fabric_lay_settings").select("value").eq("key", TOUR_KEY).maybeSingle();
  return cleanTour((data?.value as { pages?: unknown } | null)?.pages);
}

/** ผ้าที่พนักงานเลือกให้โชว์หน้าใส่รหัส (ว่าง = ทุกผืนของร้าน) */
export async function loadGate(admin: Admin): Promise<GateSettings> {
  const { data, error } = await admin.from("fabric_lay_settings").select("value").eq("key", GATE_KEY).maybeSingle();
  if (error) throw new Error("โหลดค่าตั้งผ้าหน้าใส่รหัสไม่สำเร็จ");   // ห้ามถือว่า "ว่าง" — ว่างแปลว่าไม่ซ่อนผืนไหนเลย
  return cleanGate(data?.value);
}
/** แบบหน้า + สุ่มผ้าโชว์หน้าใส่รหัส — เฉพาะผ้าของร้าน (ไม่เอาผ้าที่เป็นของลูกค้า) · พัง = ไม่มีผ้า (หน้ายังใส่รหัสได้) */
export async function gateFabrics(admin: Admin): Promise<{ gate: GateFabric[]; gate_look: GateSettings["look"] }> {
  try {
    const [set, { data }] = await Promise.all([loadGate(admin),
      admin.from("fabric_lay_fabrics").select("id,image_key,width_cm,height_cm").eq("is_active", true).is("customer_link_id", null).not("image_key", "is", null).limit(1000)]);
    const rows = (data ?? []) as (GateFabric & { id: string })[];
    const pool = rows.filter((x) => !set.hidden_ids.includes(x.id));
    const gate = pickRandom(pool, GATE_SHOW).map((x) => ({ image_key: x.image_key, width_cm: Number(x.width_cm) || null, height_cm: Number(x.height_cm) || null }));
    return { gate, gate_look: set.look };
  } catch { return { gate: [], gate_look: "mix" }; }
}

/** ลงประวัติการกระทำของลูกค้า */
export const customerActor = (link: LinkRow) => ({ actorId: null, actorName: `${link.label} (ลูกค้า)` });

/** ชื่อคุกกี้ต่อลิงก์ (เครื่องเดียวเปิดหลายลิงก์ได้) */
export const layCookieName = (slug: string) => `lay_cs_${slug}`;

/** ใช้ในทุก API ของลูกค้า: คืนลิงก์ที่เข้าแล้ว หรือ null (หมดอายุ/ไม่ได้เข้า/ปิด) */
export async function layLinkFromRequest(admin: Admin, slug: string, cookieValue: string | undefined): Promise<LinkRow | null> {
  const s = await sessionLink(admin, slug, cookieValue);
  return s.state === "in" ? s.link : null;
}
