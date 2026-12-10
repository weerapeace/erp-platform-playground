/**
 * 🔌 ประตู ERP ให้ Claude / Codex — ฝั่งเซิร์ฟเวอร์: รหัสส่วนตัว + ตรวจรหัส + การตั้งค่า
 * กติกา pure อยู่ใน lib/ai-connect.ts · เอกสาร docs/ai-connect.md
 *
 * ⚠️ ด่านเดิม (lib/api-auth guardApi) อ่าน Bearer เป็นการล็อกอิน Supabase จากเบราว์เซอร์ → ใช้กับรหัสส่วนตัวไม่ได้
 *    ประตู MCP ใช้ authenticateAiConnect() ตัวนี้แทน: รหัส → เจ้าของรหัส → สิทธิ์จริงของเขา (loadUserAccess · เช็กสดทุกครั้ง)
 */
import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { loadUserAccess, type CanFn } from "@/lib/menu-pages-server";
import { hitRateLimit } from "@/lib/rate-limit";
import {
  AI_CONNECT_SETTINGS_KEY, DEFAULT_TOKEN_DAYS, MAX_TOKENS_PER_USER, RATE_PER_MIN, TOKEN_PREFIX,
  clientPolicyOf, effectiveMode, isTokenShape, normalizeSettings, tokenHint, userLang,
  type AiConnectClient, type AiConnectClientPolicy, type AiConnectLang, type AiConnectMode, type AiConnectScope, type AiConnectSettings,
} from "@/lib/ai-connect";
import { isAccessTokenShape } from "@/lib/ai-connect-oauth";

type Admin = ReturnType<typeof supabaseAdmin>;

// ── การตั้งค่า (ui_config) ──
export async function loadAiConnectSettings(admin: Admin = supabaseAdmin()): Promise<AiConnectSettings> {
  const { data } = await admin.from("ui_config").select("value").eq("key", AI_CONNECT_SETTINGS_KEY).maybeSingle();
  return normalizeSettings((data as { value?: unknown } | null)?.value ?? null);
}
export async function saveAiConnectSettings(admin: Admin, s: AiConnectSettings): Promise<void> {
  const { error } = await admin.from("ui_config").upsert(
    { key: AI_CONNECT_SETTINGS_KEY, value: normalizeSettings(s), updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  if (error) throw new Error(`บันทึกการตั้งค่าไม่สำเร็จ: ${error.message}`);
}

// ── รหัสส่วนตัว ──
const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function generateToken(): string {
  const bytes = randomBytes(48);
  let s = "";
  for (let i = 0; s.length < 32 && i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 248) s += B62[b % 62];   // ตัดช่วงท้ายทิ้ง → กระจายเท่ากัน
  }
  while (s.length < 32) s += B62[randomBytes(1)[0] % 62];
  return `${TOKEN_PREFIX}${s}`;
}
export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export type TokenRow = {
  id: string; user_id: string; name: string; client: AiConnectClient; scope: AiConnectScope; token_hint: string;
  expires_at: string | null; last_used_at: string | null; use_count: number; created_at: string; revoked_at: string | null;
  /** มีค่า = การเชื่อมต่อแบบล็อกอิน (OAuth) · expires_at = อายุกุญแจใช้งาน 1 ชม. · refresh_expires_at = หลุดเองถ้าไม่ได้ใช้ 90 วัน */
  oauth_client_id: string | null; refresh_expires_at: string | null;
};
export const TOKEN_COLS = "id, user_id, name, client, scope, token_hint, expires_at, last_used_at, use_count, created_at, revoked_at, oauth_client_id, refresh_expires_at";

export async function createToken(
  admin: Admin, userId: string,
  opt: { name: string; client: AiConnectClient; scope: AiConnectScope; days?: number | null },
): Promise<{ token: string; row: TokenRow }> {
  const { count } = await admin.from("erp_api_tokens").select("id", { count: "exact", head: true })
    .eq("user_id", userId).is("revoked_at", null).is("oauth_client_id", null);   // การเชื่อมต่อแบบล็อกอินนับแยก (lib/ai-connect-oauth-server)
  if ((count ?? 0) >= MAX_TOKENS_PER_USER) throw new Error(`มีรหัสใช้งานอยู่ ${MAX_TOKENS_PER_USER} ตัวแล้ว — เพิกถอนตัวที่ไม่ใช้ก่อน`);
  const token = generateToken();
  const days = opt.days === null ? null : Math.max(1, Math.min(365, Math.round(opt.days ?? DEFAULT_TOKEN_DAYS)));
  const expires = days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString();
  const { data, error } = await admin.from("erp_api_tokens").insert({
    user_id: userId, name: opt.name.trim().slice(0, 60) || "รหัสใหม่", client: opt.client, scope: opt.scope,
    token_hash: hashToken(token), token_hint: tokenHint(token), expires_at: expires,
  }).select(TOKEN_COLS).single();
  if (error || !data) throw new Error(`สร้างรหัสไม่สำเร็จ: ${error?.message ?? "ไม่ทราบสาเหตุ"}`);
  return { token, row: data as unknown as TokenRow };
}

// ── ตรวจรหัสตอน AI เรียกประตู ──
export type AiConnectCtx = {
  admin: Admin;
  token: { id: string; name: string; client: AiConnectClient; scope: AiConnectScope };
  user: { id: string; name: string; role: string };
  can: CanFn; isAdmin: boolean;
  mode: AiConnectMode; lang: AiConnectLang;
  /** ระดับของแอป AI นี้ (ตั้งในหน้า /account/ai-connect › ตั้งค่าแอดมิน) — runTool ตัดเครื่องมือตามนี้ (lib/mcp/tool-access) */
  clientPolicy: AiConnectClientPolicy;
  /** เครื่องมือที่แอดมินปิดรายตัว (settings.disabledTools) — runTool ปฏิเสธ + tools/list ซ่อน (lib/mcp/tool-access) */
  disabledTools?: readonly string[];
};
export type AuthFail = { ok: false; status: 401 | 403 | 429 | 503; message: string };

export async function authenticateAiConnect(request: Request): Promise<{ ok: true; ctx: AiConnectCtx } | AuthFail> {
  const h = request.headers.get("authorization") ?? "";
  const token = h.replace(/^Bearer\s+/i, "").trim();
  // รับ 2 แบบ: รหัสส่วนตัว erp_pat_ (รอบ 1) · กุญแจจากการล็อกอิน erp_oat_ (รอบ 2 — แอป Claude/Claude Code/Codex · lib/ai-connect-oauth-server)
  const oauth = isAccessTokenShape(token);
  if (!token || (!oauth && !isTokenShape(token)))
    return { ok: false, status: 401, message: "ต้องเชื่อมต่อด้วยบัญชี ERP หรือใส่รหัสส่วนตัว (erp_pat_…) — ดูวิธีที่หน้า เชื่อมต่อ AI (/account/ai-connect)" };
  const admin = supabaseAdmin();
  const { data: row, error } = await admin.from("erp_api_tokens")
    .select("id, user_id, name, client, scope, expires_at, revoked_at, last_used_at, use_count")
    .eq("token_hash", hashToken(token)).maybeSingle();
  if (error) return { ok: false, status: 503, message: "ระบบตรวจรหัสใช้ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง" };
  const t = row as (TokenRow & { use_count: number }) | null;
  if (!t) return { ok: false, status: 401, message: oauth ? "กุญแจนี้ใช้ไม่ได้แล้ว — แอปจะต่ออายุเอง หรือกดเชื่อมต่อใหม่" : "รหัสนี้ไม่ถูกต้อง หรือถูกลบไปแล้ว" };
  if (t.revoked_at) return { ok: false, status: 401, message: oauth ? "การเชื่อมต่อนี้ถูกเพิกถอนแล้ว — กดเชื่อมต่อใหม่ในแอป AI ที่ใช้" : "รหัสนี้ถูกเพิกถอนแล้ว — สร้างรหัสใหม่ที่ /account/ai-connect" };
  // กุญแจล็อกอินหมดอายุทุก 1 ชม. → ตอบ 401 แล้วแอปต่ออายุเอง (ไม่ต้องให้ผู้ใช้ทำอะไร)
  if (t.expires_at && Date.parse(t.expires_at) < Date.now())
    return { ok: false, status: 401, message: oauth ? "กุญแจหมดอายุ — แอปจะต่ออายุเอง" : "รหัสนี้หมดอายุแล้ว — สร้างรหัสใหม่ที่ /account/ai-connect" };

  if (!(await hitRateLimit("ai_connect", t.id, RATE_PER_MIN, 60)))
    return { ok: false, status: 429, message: `เรียกถี่เกินไป (เกิน ${RATE_PER_MIN} ครั้ง/นาที) รอสักครู่แล้วลองใหม่` };

  let access: Awaited<ReturnType<typeof loadUserAccess>>;
  try { access = await loadUserAccess(t.user_id); }
  catch { return { ok: false, status: 503, message: "อ่านสิทธิ์ของเจ้าของรหัสไม่สำเร็จ ลองใหม่อีกครั้ง" }; }
  if (!access.active) return { ok: false, status: 403, message: "บัญชีเจ้าของรหัสถูกปิดใช้งานแล้ว" };

  const [{ data: prof }, settings] = await Promise.all([
    admin.from("user_profiles").select("display_name, username, role").eq("id", t.user_id).maybeSingle(),
    loadAiConnectSettings(admin),
  ]);
  const p = (prof ?? {}) as { display_name?: string | null; username?: string | null; role?: string | null };
  const role = p.role ?? "viewer";
  const clientPolicy = clientPolicyOf(settings, t.client);
  if (clientPolicy === "off") return { ok: false, status: 403, message: `ผู้ดูแลปิดการใช้ ${viaLabel(t.client)} กับ ERP ไว้ — เปิดได้ที่หน้า เชื่อมต่อ AI (/account/ai-connect) ส่วนตั้งค่าแอดมิน` };
  const mode = effectiveMode(settings, { id: t.user_id, role }, (k) => access.can(k), t.scope, t.client);
  if (mode === "off") return { ok: false, status: 403, message: "บัญชีนี้ยังไม่ได้เปิดให้ใช้ AI ภายนอก — ขอผู้ดูแลเปิดที่หน้า เชื่อมต่อ AI (/account/ai-connect)" };

  // จดว่าใช้ล่าสุดเมื่อไร (ไม่ถี่กว่า 1 นาที · ไม่ขวางคำขอ)
  if (!t.last_used_at || Date.now() - Date.parse(t.last_used_at) > 60_000) {
    void admin.from("erp_api_tokens").update({ last_used_at: new Date().toISOString(), use_count: (t.use_count ?? 0) + 1 }).eq("id", t.id)
      .then(() => undefined, () => undefined);
  }
  return {
    ok: true,
    ctx: {
      admin,
      token: { id: t.id, name: t.name, client: t.client, scope: t.scope },
      user: { id: t.user_id, name: p.display_name || p.username || "ผู้ใช้", role },
      can: access.can, isAdmin: access.isAdmin, mode, lang: userLang(settings, t.user_id), clientPolicy,
      disabledTools: settings.disabledTools,
    },
  };
}

/** ระดับ + ภาษา ของผู้ใช้ที่ล็อกอินผ่านเบราว์เซอร์ (หน้า /account/ai-connect) */
export async function myAiConnectState(userId: string): Promise<{ mode: AiConnectMode; lang: AiConnectLang; role: string; canManage: boolean; clients: Record<AiConnectClient, AiConnectClientPolicy> }> {
  const admin = supabaseAdmin();
  const [access, settings, { data: prof }] = await Promise.all([
    loadUserAccess(userId), loadAiConnectSettings(admin),
    admin.from("user_profiles").select("role").eq("id", userId).maybeSingle(),
  ]);
  const role = (prof as { role?: string } | null)?.role ?? "viewer";
  return {
    mode: access.active ? effectiveMode(settings, { id: userId, role }, (k) => access.can(k)) : "off",
    lang: userLang(settings, userId), role, canManage: access.can("ai_connect.manage"),
    clients: settings.clients,   // ระดับต่อแอปที่ผู้ดูแลตั้ง (ป้ายในแท็บวิธีเพิ่มแอป · ข้อเสนอ 3)
  };
}

/** ชื่อช่องทางตอนบันทึก/ลงประวัติ (claude_code → "Claude Code") */
export function viaLabel(client: AiConnectClient): string {
  return client === "claude_code" ? "Claude Code" : client === "codex" ? "Codex" : client === "claude_app" ? "แอป Claude" : client === "chatgpt" ? "ChatGPT" : "AI ภายนอก";
}

/** ผู้ใช้ที่ล็อกอินผ่านเบราว์เซอร์ + ชื่อ/ตำแหน่ง (ใช้เป็นผู้ตรวจร่าง / เจ้าของรหัส) · null = ยังไม่ล็อกอิน */
export async function browserPerson(request: Request): Promise<{ id: string; name: string; role: string } | null> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return null;
  const { data: prof } = await supabaseAdmin().from("user_profiles").select("display_name, username, role, active").eq("id", user.id).maybeSingle();
  const p = (prof ?? {}) as { display_name?: string | null; username?: string | null; role?: string | null; active?: boolean | null };
  if (p.active === false) return null;
  return { id: user.id, name: p.display_name || p.username || user.email || "ผู้ใช้", role: p.role ?? "viewer" };
}
