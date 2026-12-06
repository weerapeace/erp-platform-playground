/**
 * 🔑 ประตู ERP ให้ Claude — รอบ 2: ล็อกอินด้วยบัญชี ERP (OAuth 2.1) — กติกา pure (เทสต์ได้ · ห้ามใส่ "use client")
 *
 * แอป Claude (เว็บ/มือถือ/Desktop) · Claude Code · Codex · ChatGPT (Developer mode) เชื่อมต่อแบบนี้:
 *   1) เรียก /api/mcp ไม่มีกุญแจ → 401 + WWW-Authenticate: resource_metadata="<origin>/.well-known/oauth-protected-resource"
 *   2) อ่าน /.well-known/oauth-protected-resource → /.well-known/oauth-authorization-server
 *   3) ลงทะเบียนตัวเอง POST /api/oauth/register (รับเฉพาะลิงก์ส่งกลับของ Claude / ChatGPT หรือ localhost)
 *   4) เปิดหน้า /auth/authorize (หน้าอนุญาต — ยังไม่ล็อกอินพาไปหน้า login ก่อน) → ผู้ใช้กด "อนุญาต"
 *   5) แลกรหัส POST /api/oauth/token (PKCE S256 บังคับ) → กุญแจใช้งาน erp_oat_ (1 ชม.) + กุญแจต่ออายุ erp_ort_ (หมุนทุกครั้ง)
 * เอกสาร: docs/ai-connect.md · สเปก claude.com/docs/connectors/building/authentication
 */
import type { AiConnectClient, AiConnectScope } from "@/lib/ai-connect";

export const ACCESS_PREFIX = "erp_oat_";
export const REFRESH_PREFIX = "erp_ort_";
const ACCESS_RE = /^erp_oat_[A-Za-z0-9]{40}$/;
const REFRESH_RE = /^erp_ort_[A-Za-z0-9]{48}$/;
export const isAccessTokenShape = (v: string): boolean => ACCESS_RE.test(v);
export const isRefreshTokenShape = (v: string): boolean => REFRESH_RE.test(v);

/** กุญแจใช้งานอายุ 1 ชม. (แอปต่ออายุเองเงียบ ๆ) */
export const ACCESS_TTL_SEC = 3600;
/** ไม่ได้ใช้ 90 วัน หลุดเอง (ข้อเสนอ 3) — นับใหม่ทุกครั้งที่ต่ออายุ */
export const REFRESH_IDLE_DAYS = 90;
/** รหัสอนุญาตใช้ได้ครั้งเดียว ภายใน 10 นาที */
export const CODE_TTL_SEC = 600;
/** เชื่อมต่อแบบล็อกอินได้สูงสุดกี่ที่ต่อคน (เกิน = ถอดอันที่ไม่ได้ใช้นานสุดออก) */
export const MAX_OAUTH_PER_USER = 10;
/** scope เดียวที่ประกาศ — สิทธิ์จริงตัดสินที่ ERP (ระดับ + ติ๊ก "ดูอย่างเดียว" ตอนอนุญาต) */
export const OAUTH_SCOPE = "erp";

/** ลิงก์ส่งกลับของแอป Claude (เว็บ · มือถือ · Desktop ใช้ลิงก์เดียวกัน) */
export const CLAUDE_CALLBACKS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"] as const;

/**
 * ลิงก์ส่งกลับของ ChatGPT (Developer mode · "Add custom MCP server") — developers.openai.com/apps-sdk/build/auth
 *   • ลิงก์ตายตัว connector_platform_oauth_redirect = ใช้เมื่อประตูล็อกอินประกาศ authorization_response_iss_parameter_supported (RFC 9207 · เราส่ง iss ทุกครั้งอยู่แล้ว)
 *   • ลิงก์รายการเชื่อมต่อ /connector/oauth/{callback_id} = แบบสำรองที่ ChatGPT ใช้ถ้าประตูไม่รองรับ iss
 *     รับเฉพาะ https://chatgpt.com + รูปแบบรหัสเข้ม (ไม่ใช่ wildcard ทั้งโดเมน)
 */
export const CHATGPT_CALLBACKS = ["https://chatgpt.com/connector_platform_oauth_redirect"] as const;
const CHATGPT_CALLBACK_ID_RE = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,128}$/;
export const isChatgptCallback = (uri: string): boolean =>
  (CHATGPT_CALLBACKS as readonly string[]).includes(uri) || CHATGPT_CALLBACK_ID_RE.test(uri);

function parse(u: string): URL | null {
  try { return new URL(u); } catch { return null; }
}
const isLoopbackHost = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "[::1]";

/**
 * ลิงก์ส่งกลับที่ยอมรับตอนลงทะเบียน: ของ Claude / ChatGPT (ตรงตัว) หรือเครื่องตัวเอง http://localhost|127.0.0.1 (Claude Code/Codex)
 * ลิงก์อื่น = ไม่รับ (กันเว็บอื่นเอาหน้าอนุญาตของ ERP ไปหลอกขอสิทธิ์)
 */
export function isAllowedRedirect(uri: string): boolean {
  if ((CLAUDE_CALLBACKS as readonly string[]).includes(uri)) return true;
  if (isChatgptCallback(uri)) return true;
  const u = parse(uri);
  if (!u || u.hash || u.username || u.password) return false;
  return u.protocol === "http:" && isLoopbackHost(u.hostname);
}

/** ลิงก์ที่ส่งมาตอนขออนุญาต ตรงกับที่ลงทะเบียนไหม — ตรงตัวทุกตัวอักษร (localhost ไม่สนเลข port ตาม RFC 8252) */
export function redirectMatches(registered: readonly string[], given: string): boolean {
  if (registered.includes(given)) return true;
  const g = parse(given);
  if (!g || g.protocol !== "http:" || !isLoopbackHost(g.hostname)) return false;
  return registered.some((r) => {
    const x = parse(r);
    return !!x && x.protocol === "http:" && x.hostname === g.hostname && x.pathname === g.pathname && x.search === g.search;
  });
}

/** เดาว่าเป็นแอปอะไร (ไว้ติดป้ายในหน้าการเชื่อมต่อ/ประวัติ) */
export function clientKindOf(name: string, redirects: readonly string[]): AiConnectClient {
  const n = name.toLowerCase();
  if (redirects.some((r) => (CLAUDE_CALLBACKS as readonly string[]).includes(r))) return "claude_app";
  if (redirects.some(isChatgptCallback)) return "chatgpt";
  if (n.includes("codex") || n.includes("openai")) return "codex";
  if (n.includes("claude")) return "claude_code";
  return "other";
}
export function clientLabel(kind: AiConnectClient, name: string): string {
  if (kind === "claude_app") return "แอป Claude";
  if (kind === "claude_code") return "Claude Code";
  if (kind === "codex") return "Codex";
  if (kind === "chatgpt") return "ChatGPT";
  return name.slice(0, 40) || "แอปภายนอก";
}

/** PKCE S256: base64url(sha256(verifier)) — ให้ฝั่งเซิร์ฟเวอร์ส่งตัว sha256 เข้ามา (lib นี้ไม่พึ่ง node:crypto) */
export const PKCE_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
export const PKCE_CHALLENGE_RE = /^[A-Za-z0-9\-_]{43}$/;
export function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export type AuthorizeParams = {
  response_type: string; client_id: string; redirect_uri: string; state: string;
  code_challenge: string; code_challenge_method: string; scope: string; resource: string;
};
export const AUTHORIZE_KEYS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"] as const;
export function readAuthorizeParams(get: (k: string) => string | null | undefined): AuthorizeParams {
  const o = {} as Record<string, string>;
  for (const k of AUTHORIZE_KEYS) o[k] = String(get(k) ?? "").slice(0, 2000);
  return o as AuthorizeParams;
}

/** ตรวจคำขอที่ไม่ต้องรู้ข้อมูลในฐาน (รูปแบบ) — คืนข้อความผิดพลาด (ภาษาคน) หรือ null */
export function checkAuthorizeShape(p: AuthorizeParams): { error: string; description: string } | null {
  if (p.response_type !== "code") return { error: "unsupported_response_type", description: "รองรับเฉพาะ response_type=code" };
  if (!p.code_challenge || p.code_challenge_method !== "S256" || !PKCE_CHALLENGE_RE.test(p.code_challenge))
    return { error: "invalid_request", description: "ต้องมี PKCE แบบ S256" };
  return null;
}

/** resource (RFC 8707) ต้องชี้มาที่ประตู MCP ของเว็บนี้ (ว่าง = ได้) */
export function resourceOk(resource: string, origin: string): boolean {
  if (!resource) return true;
  const r = parse(resource);
  return !!r && r.origin === origin;
}

/** ต่อพารามิเตอร์ท้ายลิงก์ส่งกลับ (เก็บ query เดิม) */
export function withParams(uri: string, params: Record<string, string | undefined>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") u.searchParams.set(k, v);
  return u.toString();
}

/** scope ที่ตอบกลับ/เก็บ: ติ๊ก "ดูอย่างเดียว" = read */
export const scopeOf = (readOnly: boolean): AiConnectScope => (readOnly ? "read" : "write");
export const scopeString = (s: AiConnectScope): string => (s === "read" ? `${OAUTH_SCOPE}.read` : OAUTH_SCOPE);

/** ข้อมูลประตูล็อกอิน (RFC 8414) */
export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/auth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    // RFC 9207 — ทุกลิงก์ส่งกลับมี iss=<issuer> (app/api/oauth/authorize) · ChatGPT ใช้ลิงก์ส่งกลับตายตัวเมื่อเห็นช่องนี้
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [OAUTH_SCOPE],
    service_documentation: `${origin}/account/ai-connect`,
  };
}
/** ข้อมูลประตู MCP (RFC 9728) — resource ต้องตรงกับลิงก์ที่ผู้ใช้วางในแอป Claude ทุกตัวอักษร */
export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "ERP",
    resource_documentation: `${origin}/account/ai-connect`,
  };
}
export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource`;

/** โดเมนที่ผู้ใช้เรียกมาจริง (Vercel ส่ง x-forwarded-*) — ใช้ทำลิงก์ในข้อมูลประตู ให้ตรงกับลิงก์ที่วางในแอป Claude */
export function requestOrigin(request: Request): string {
  const h = request.headers;
  const host = (h.get("x-forwarded-host") ?? "").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  if (host) return `${proto || "https"}://${host}`;
  return new URL(request.url).origin;
}
