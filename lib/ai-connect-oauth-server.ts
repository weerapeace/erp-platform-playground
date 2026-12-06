/**
 * 🔑 ประตูล็อกอินของ ERP (OAuth 2.1) สำหรับแอป Claude / Claude Code / Codex — ฝั่งเซิร์ฟเวอร์
 *   ลงทะเบียนแอป (DCR) · ตรวจคำขออนุญาต · ออกรหัสอนุญาต · แลกกุญแจ (PKCE S256) · ต่ออายุ (หมุนกุญแจทุกครั้ง)
 *   การเชื่อมต่อ 1 ครั้ง = แถวหนึ่งใน erp_api_tokens (oauth_client_id มีค่า) → authenticateAiConnect ตัวเดิมตรวจกุญแจ erp_oat_
 * กติกา pure = lib/ai-connect-oauth.ts · เอกสาร docs/ai-connect.md
 */
import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { hashToken } from "@/lib/ai-connect-server";
import {
  ACCESS_PREFIX, ACCESS_TTL_SEC, CODE_TTL_SEC, MAX_OAUTH_PER_USER, PKCE_VERIFIER_RE, REFRESH_IDLE_DAYS, REFRESH_PREFIX,
  base64url, checkAuthorizeShape, clientKindOf, clientLabel, isAllowedRedirect, isRefreshTokenShape, redirectMatches,
  resourceOk, scopeString, type AuthorizeParams,
  requestOrigin,
} from "@/lib/ai-connect-oauth";
import type { AiConnectClient, AiConnectScope } from "@/lib/ai-connect";

type Admin = ReturnType<typeof supabaseAdmin>;
export { requestOrigin };

const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function randomB62(len: number): string {
  let s = "";
  while (s.length < len) {
    for (const b of randomBytes(len * 2)) {
      if (b < 248) s += B62[b % 62];   // ตัดช่วงท้ายทิ้ง → กระจายเท่ากัน
      if (s.length >= len) break;
    }
  }
  return s;
}
const CODE_PREFIX = "erp_oac_";
const CODE_RE = /^erp_oac_[A-Za-z0-9]{40}$/;

export type OAuthClient = { client_id: string; client_name: string; redirect_uris: string[]; kind: AiConnectClient };
export type OAuthError = { error: string; error_description: string };
const oerr = (error: string, error_description: string): OAuthError => ({ error, error_description });

// ── 1) ลงทะเบียนแอป (RFC 7591) ──
export async function registerClient(admin: Admin, body: Record<string, unknown>): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; err: OAuthError }> {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map((u) => String(u ?? "").trim()).filter(Boolean) : [];
  if (!uris.length || uris.length > 10) return { ok: false, err: oerr("invalid_redirect_uri", "ต้องระบุ redirect_uris 1-10 ลิงก์") };
  const bad = uris.find((u) => !isAllowedRedirect(u));
  if (bad) return { ok: false, err: oerr("invalid_redirect_uri", `ERP รับเฉพาะลิงก์ส่งกลับของ Claude / ChatGPT หรือ localhost — ไม่รับ ${bad.slice(0, 120)}`) };
  const grants = Array.isArray(body.grant_types) ? body.grant_types.map(String) : ["authorization_code", "refresh_token"];
  if (grants.some((g) => g !== "authorization_code" && g !== "refresh_token"))
    return { ok: false, err: oerr("invalid_client_metadata", "รองรับเฉพาะ authorization_code และ refresh_token") };
  const name = String(body.client_name ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || "MCP client";
  const kind = clientKindOf(name, uris);
  const client_id = `erpc_${randomB62(24)}`;
  const { error } = await admin.from("erp_oauth_clients").insert({ client_id, client_name: name, redirect_uris: uris, kind });
  if (error) return { ok: false, err: oerr("server_error", "ลงทะเบียนไม่สำเร็จ ลองใหม่อีกครั้ง") };
  return {
    ok: true,
    data: {
      client_id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
    },
  };
}

export async function loadClient(admin: Admin, clientId: string): Promise<OAuthClient | null> {
  if (!/^erpc_[A-Za-z0-9]{24}$/.test(clientId)) return null;
  const { data } = await admin.from("erp_oauth_clients").select("client_id, client_name, redirect_uris, kind").eq("client_id", clientId).maybeSingle();
  return (data as OAuthClient | null) ?? null;
}

// ── 2) ตรวจคำขออนุญาต (หน้า /auth/authorize) ──
//    redirectable=false → ห้ามส่งกลับ (แอป/ลิงก์ส่งกลับไม่ถูกต้อง) ให้โชว์ผิดพลาดบนหน้าแทน
export async function validateAuthorize(
  admin: Admin, p: AuthorizeParams, origin: string,
): Promise<{ ok: true; client: OAuthClient } | { ok: false; err: OAuthError; redirectable: boolean }> {
  const client = await loadClient(admin, p.client_id);
  if (!client) return { ok: false, redirectable: false, err: oerr("invalid_client", "ไม่รู้จักแอปนี้ — ลบ connector ในแอป Claude แล้วเพิ่มใหม่") };
  if (!p.redirect_uri || !redirectMatches(client.redirect_uris, p.redirect_uri))
    return { ok: false, redirectable: false, err: oerr("invalid_request", "ลิงก์ส่งกลับไม่ตรงกับที่แอปลงทะเบียนไว้") };
  const shape = checkAuthorizeShape(p);
  if (shape) return { ok: false, redirectable: true, err: oerr(shape.error, shape.description) };
  if (!resourceOk(p.resource, origin)) return { ok: false, redirectable: true, err: oerr("invalid_target", "resource ไม่ใช่ประตู ERP นี้") };
  return { ok: true, client };
}

export async function issueCode(
  admin: Admin, opt: { client: OAuthClient; userId: string; p: AuthorizeParams; scope: AiConnectScope },
): Promise<string> {
  const code = `${CODE_PREFIX}${randomB62(40)}`;
  const { error } = await admin.from("erp_oauth_codes").insert({
    code_hash: hashToken(code), client_id: opt.client.client_id, user_id: opt.userId, redirect_uri: opt.p.redirect_uri,
    code_challenge: opt.p.code_challenge, scope: opt.scope, resource: opt.p.resource || null,
    expires_at: new Date(Date.now() + CODE_TTL_SEC * 1000).toISOString(),
  });
  if (error) throw new Error("ออกรหัสอนุญาตไม่สำเร็จ ลองใหม่อีกครั้ง");
  return code;
}

// ── 3) แลกกุญแจ / ต่ออายุ ──
export type TokenResponse = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };
const newPair = () => ({ access: `${ACCESS_PREFIX}${randomB62(40)}`, refresh: `${REFRESH_PREFIX}${randomB62(48)}` });
const accessExpiry = () => new Date(Date.now() + ACCESS_TTL_SEC * 1000).toISOString();
const refreshExpiry = () => new Date(Date.now() + REFRESH_IDLE_DAYS * 86_400_000).toISOString();
const reply = (access: string, refresh: string, scope: AiConnectScope): TokenResponse =>
  ({ access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_SEC, refresh_token: refresh, scope: scopeString(scope) });

export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!PKCE_VERIFIER_RE.test(verifier)) return false;
  return base64url(new Uint8Array(createHash("sha256").update(verifier).digest())) === challenge;
}

export async function exchangeCode(
  admin: Admin, f: { code: string; client_id: string; redirect_uri: string; code_verifier: string },
): Promise<{ ok: true; data: TokenResponse } | { ok: false; err: OAuthError }> {
  if (!CODE_RE.test(f.code)) return { ok: false, err: oerr("invalid_grant", "รหัสอนุญาตไม่ถูกต้อง") };
  // ใช้ได้ครั้งเดียว: ประทับ used_at แบบมีเงื่อนไขในคำสั่งเดียว (สองคำขอแย่งกัน ได้แค่คำขอเดียว)
  const now = new Date().toISOString();
  const { data: row } = await admin.from("erp_oauth_codes").update({ used_at: now })
    .eq("code_hash", hashToken(f.code)).is("used_at", null).gt("expires_at", now)
    .select("client_id, user_id, redirect_uri, code_challenge, scope").maybeSingle();
  const c = row as { client_id: string; user_id: string; redirect_uri: string; code_challenge: string; scope: AiConnectScope } | null;
  if (!c) return { ok: false, err: oerr("invalid_grant", "รหัสอนุญาตหมดอายุหรือถูกใช้ไปแล้ว — กดเชื่อมต่อใหม่") };
  if (f.client_id && f.client_id !== c.client_id) return { ok: false, err: oerr("invalid_grant", "รหัสอนุญาตไม่ใช่ของแอปนี้") };
  if (f.redirect_uri !== c.redirect_uri) return { ok: false, err: oerr("invalid_grant", "redirect_uri ไม่ตรงกับตอนขออนุญาต") };
  if (!pkceMatches(f.code_verifier, c.code_challenge)) return { ok: false, err: oerr("invalid_grant", "PKCE ไม่ผ่าน") };

  const [client, { data: prof }] = await Promise.all([
    loadClient(admin, c.client_id),
    admin.from("user_profiles").select("display_name, username, active").eq("id", c.user_id).maybeSingle(),
  ]);
  const p = (prof ?? {}) as { display_name?: string | null; username?: string | null; active?: boolean | null };
  if (!client || !prof || p.active === false) return { ok: false, err: oerr("invalid_grant", "บัญชีหรือแอปนี้ใช้ไม่ได้แล้ว") };

  await makeRoom(admin, c.user_id);
  const pair = newPair();
  const d = new Date();
  const label = clientLabel(client.kind, client.client_name);
  const { data: ins, error } = await admin.from("erp_api_tokens").insert({
    user_id: c.user_id, name: `${label} — ${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`,
    client: client.kind, scope: c.scope, token_hash: hashToken(pair.access), token_hint: `ล็อกอิน · ${label}`,
    expires_at: accessExpiry(), oauth_client_id: client.client_id,
    refresh_hash: hashToken(pair.refresh), refresh_expires_at: refreshExpiry(),
  }).select("id").single();
  if (error || !ins) return { ok: false, err: oerr("server_error", "บันทึกการเชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง") };

  void admin.from("erp_oauth_clients").update({ last_used_at: now }).eq("client_id", client.client_id).then(() => undefined, () => undefined);
  void admin.from("erp_oauth_codes").delete().lt("expires_at", new Date(Date.now() - 86_400_000).toISOString()).then(() => undefined, () => undefined);
  await writeAudit(admin, {
    action: "ai_connect.oauth_grant", entityType: "erp_api_tokens", entityId: (ins as { id: string }).id,
    actorId: c.user_id, actorName: p.display_name || p.username || "ผู้ใช้",
    metadata: { client: client.kind, client_name: client.client_name, scope: c.scope },
  });
  return { ok: true, data: reply(pair.access, pair.refresh, c.scope) };
}

/** เกินจำนวนที่ให้ → ถอดการเชื่อมต่อที่หลุดแล้ว (ไม่ได้ใช้ 90 วัน) ก่อน แล้วค่อยถอดอันที่ไม่ได้ใช้นานสุด */
async function makeRoom(admin: Admin, userId: string): Promise<void> {
  const now = new Date().toISOString();
  await admin.from("erp_api_tokens").update({ revoked_at: now }).eq("user_id", userId)
    .not("oauth_client_id", "is", null).is("revoked_at", null).lt("refresh_expires_at", now);
  const { data } = await admin.from("erp_api_tokens").select("id, last_used_at, created_at").eq("user_id", userId)
    .not("oauth_client_id", "is", null).is("revoked_at", null);
  const rows = (data ?? []) as { id: string; last_used_at: string | null; created_at: string }[];
  if (rows.length < MAX_OAUTH_PER_USER) return;
  rows.sort((a, b) => Date.parse(a.last_used_at ?? a.created_at) - Date.parse(b.last_used_at ?? b.created_at));
  const drop = rows.slice(0, rows.length - MAX_OAUTH_PER_USER + 1).map((r) => r.id);
  await admin.from("erp_api_tokens").update({ revoked_at: now }).in("id", drop);
}

export async function refreshTokens(
  admin: Admin, f: { refresh_token: string; client_id: string },
): Promise<{ ok: true; data: TokenResponse } | { ok: false; err: OAuthError }> {
  if (!isRefreshTokenShape(f.refresh_token)) return { ok: false, err: oerr("invalid_grant", "กุญแจต่ออายุไม่ถูกต้อง") };
  const pair = newPair();
  const now = new Date().toISOString();
  // หมุนกุญแจในคำสั่งเดียว: ตัวเก่าใช้ไม่ได้ทันทีที่ได้ตัวใหม่
  let q = admin.from("erp_api_tokens").update({
    token_hash: hashToken(pair.access), expires_at: accessExpiry(),
    refresh_hash: hashToken(pair.refresh), refresh_expires_at: refreshExpiry(),
  }).eq("refresh_hash", hashToken(f.refresh_token)).is("revoked_at", null).gt("refresh_expires_at", now);
  if (f.client_id) q = q.eq("oauth_client_id", f.client_id);
  const { data } = await q.select("id, scope").maybeSingle();
  const row = data as { id: string; scope: AiConnectScope } | null;
  if (!row) return { ok: false, err: oerr("invalid_grant", "การเชื่อมต่อนี้หลุดหรือถูกเพิกถอนแล้ว — กดเชื่อมต่อใหม่ในแอป Claude") };
  return { ok: true, data: reply(pair.access, pair.refresh, row.scope) };
}
