import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  authServerMetadata, base64url, checkAuthorizeShape, clientKindOf, isAccessTokenShape, isAllowedRedirect, isRefreshTokenShape,
  protectedResourceMetadata, readAuthorizeParams, redirectMatches, requestOrigin, resourceMetadataUrl, resourceOk, scopeOf, scopeString, withParams,
} from "@/lib/ai-connect-oauth";

const O = "https://erp.example.com";

describe("ลิงก์ส่งกลับ (กันเว็บอื่นเอาหน้าอนุญาตไปหลอก)", () => {
  it("รับลิงก์ของแอป Claude + localhost เท่านั้น", () => {
    expect(isAllowedRedirect("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirect("http://localhost:53682/callback")).toBe(true);
    expect(isAllowedRedirect("http://127.0.0.1/callback")).toBe(true);
    expect(isAllowedRedirect("https://claude.ai/api/mcp/auth_callback/x")).toBe(false);
    expect(isAllowedRedirect("https://evil.example/cb")).toBe(false);
    expect(isAllowedRedirect("https://localhost/cb")).toBe(false);
    expect(isAllowedRedirect("http://localhost.evil.com/cb")).toBe(false);
    expect(isAllowedRedirect("http://user@localhost/cb")).toBe(false);
    expect(isAllowedRedirect("javascript:alert(1)")).toBe(false);
  });
  it("ตอนขออนุญาต ต้องตรงกับที่ลงทะเบียน (localhost ไม่สน port)", () => {
    const reg = ["https://claude.ai/api/mcp/auth_callback", "http://localhost/callback"];
    expect(redirectMatches(reg, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectMatches(reg, "http://localhost:6123/callback")).toBe(true);
    expect(redirectMatches(reg, "http://localhost:6123/other")).toBe(false);
    expect(redirectMatches(reg, "http://127.0.0.1:6123/callback")).toBe(false);
    expect(redirectMatches(reg, "https://claude.com/api/mcp/auth_callback")).toBe(false);
  });
});

describe("แยกชนิดแอป", () => {
  it("ลิงก์ Claude = แอป Claude · ชื่อ codex = Codex · ชื่อ claude + localhost = Claude Code", () => {
    expect(clientKindOf("Claude", ["https://claude.ai/api/mcp/auth_callback"])).toBe("claude_app");
    expect(clientKindOf("codex-mcp-client", ["http://127.0.0.1/cb"])).toBe("codex");
    expect(clientKindOf("Claude Code (erp)", ["http://localhost/callback"])).toBe("claude_code");
    expect(clientKindOf("Inspector", ["http://localhost/cb"])).toBe("other");
  });
});

describe("รูปแบบกุญแจ + PKCE + คำขอ", () => {
  it("กุญแจ erp_oat_ / erp_ort_", () => {
    expect(isAccessTokenShape(`erp_oat_${"a".repeat(40)}`)).toBe(true);
    expect(isAccessTokenShape(`erp_pat_${"a".repeat(32)}`)).toBe(false);
    expect(isRefreshTokenShape(`erp_ort_${"B".repeat(48)}`)).toBe(true);
    expect(isRefreshTokenShape(`erp_ort_${"B".repeat(47)}`)).toBe(false);
  });
  it("base64url ตรงกับตัวอย่าง RFC 7636", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(base64url(new Uint8Array(createHash("sha256").update(verifier).digest()))).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
  it("ต้องเป็น code + S256", () => {
    const base = readAuthorizeParams((k) => ({ response_type: "code", code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256" } as Record<string, string>)[k]);
    expect(checkAuthorizeShape(base)).toBeNull();
    expect(checkAuthorizeShape({ ...base, code_challenge_method: "plain" })?.error).toBe("invalid_request");
    expect(checkAuthorizeShape({ ...base, code_challenge: "" })?.error).toBe("invalid_request");
    expect(checkAuthorizeShape({ ...base, response_type: "token" })?.error).toBe("unsupported_response_type");
  });
  it("resource ต้องเป็นเว็บนี้", () => {
    expect(resourceOk("", O)).toBe(true);
    expect(resourceOk(`${O}/api/mcp`, O)).toBe(true);
    expect(resourceOk("https://other.example/api/mcp", O)).toBe(false);
  });
  it("ต่อพารามิเตอร์ท้ายลิงก์ส่งกลับ เก็บ query เดิม ข้ามค่าว่าง", () => {
    const u = new URL(withParams("http://localhost:1/cb?x=1", { code: "c", state: "", iss: O }));
    expect(u.searchParams.get("x")).toBe("1");
    expect(u.searchParams.get("code")).toBe("c");
    expect(u.searchParams.has("state")).toBe(false);
  });
  it("ติ๊กดูอย่างเดียว = read", () => {
    expect(scopeOf(true)).toBe("read");
    expect(scopeString(scopeOf(false))).toBe("erp");
  });
});

describe("ข้อมูลประตู (แอป Claude อ่าน)", () => {
  it("resource = ลิงก์ /api/mcp ตรงตัว · ประตูล็อกอินอันแรก = เว็บนี้", () => {
    const r = protectedResourceMetadata(O);
    expect(r.resource).toBe(`${O}/api/mcp`);
    expect(r.authorization_servers[0]).toBe(O);
    expect(resourceMetadataUrl(O)).toBe(`${O}/.well-known/oauth-protected-resource`);
  });
  it("ประตูล็อกอิน: PKCE S256 · public client · มีที่ลงทะเบียน", () => {
    const m = authServerMetadata(O);
    expect(m.issuer).toBe(O);
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    expect(m.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(m.registration_endpoint).toBe(`${O}/api/oauth/register`);
    expect(m.authorization_endpoint).toBe(`${O}/auth/authorize`);
  });
  it("โดเมนจาก x-forwarded-host ก่อน", () => {
    expect(requestOrigin(new Request("http://internal:3000/x", { headers: { "x-forwarded-host": "erp.example.com", "x-forwarded-proto": "https" } }))).toBe(O);
    expect(requestOrigin(new Request("https://a.test/x"))).toBe("https://a.test");
  });
});
