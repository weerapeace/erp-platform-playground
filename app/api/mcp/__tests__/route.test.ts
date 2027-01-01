import { beforeEach, describe, expect, it, vi } from "vitest";

// ตัวตรวจรหัส + เครื่องมือ = จำลอง (เทสต์เฉพาะ "ภาษา" ของประตู MCP: initialize / tools/list / tools/call / notification / 401)
const authMock = vi.fn();
const runToolMock = vi.fn();
vi.mock("@/lib/ai-connect-server", () => ({ authenticateAiConnect: (r: Request) => authMock(r) }));
vi.mock("@/lib/mcp/erp-tools-server", () => ({
  ALL_TOOLS: [{ name: "whoami", inputSchema: { type: "object" } }],
  runTool: (...a: unknown[]) => runToolMock(...a),
}));

import { POST, GET } from "@/app/api/mcp/route";

const req = (body: unknown, token = "erp_pat_x") => new Request("https://erp.test/api/mcp", {
  method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
  body: JSON.stringify(body),
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (body: unknown) => POST(req(body) as any);

describe("ประตู MCP /api/mcp", () => {
  beforeEach(() => {
    authMock.mockReset(); runToolMock.mockReset();
    authMock.mockResolvedValue({ ok: true, ctx: { user: { id: "u1" }, token: { client: "claude_app" } } });
  });

  it("ไม่มี/รหัสผิด → 401 + WWW-Authenticate", async () => {
    authMock.mockResolvedValue({ ok: false, status: 401, message: "รหัสนี้ไม่ถูกต้อง" });
    const r = await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toContain("Bearer");
    expect(r.headers.get("WWW-Authenticate")).toContain('resource_metadata="https://erp.test/.well-known/oauth-protected-resource"');
  });

  it("initialize ตอบเวอร์ชันที่ขอ (ถ้ารองรับ) + ความสามารถ tools + คำสั่ง", async () => {
    const r = await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    const j = await r.json();
    expect(j.result.protocolVersion).toBe("2025-06-18");
    expect(j.result.capabilities.tools).toBeDefined();
    expect(j.result.serverInfo.name).toBe("erp");
    expect(typeof j.result.instructions).toBe("string");
  });

  it("เวอร์ชันที่ไม่รู้จัก → ตอบเวอร์ชันล่าสุดที่รองรับ", async () => {
    const j = await (await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "1999-01-01" } })).json();
    expect(j.result.protocolVersion).toBe("2025-06-18");
  });

  it("notification อย่างเดียว → 202 ไม่มีเนื้อหา", async () => {
    const r = await call({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(r.status).toBe(202);
  });

  it("tools/list + tools/call ส่งต่อให้เครื่องมือ", async () => {
    const list = await (await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
    expect(list.result.tools[0].name).toBe("whoami");
    runToolMock.mockResolvedValue({ content: [{ type: "text", text: "hi" }] });
    const res = await (await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "whoami", arguments: {} } })).json();
    expect(res.id).toBe(3);
    expect(res.result.content[0].text).toBe("hi");
    expect(runToolMock).toHaveBeenCalledWith(expect.anything(), "whoami", {});
  });

  it("คำสั่งที่ไม่รู้จัก → JSON-RPC error -32601", async () => {
    const j = await (await call({ jsonrpc: "2.0", id: 4, method: "sampling/createMessage" })).json();
    expect(j.error.code).toBe(-32601);
  });

  it("GET = 405 (ไม่มีช่องรับข้อความจากเซิร์ฟเวอร์)", async () => {
    const r = await GET();
    expect(r.status).toBe(405);
  });
});
