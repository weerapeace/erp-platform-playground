/**
 * 🧰 แอดมินปิดเครื่องมือ MCP รายตัว (/admin/mcp แท็บเครื่องมือ · ai_connect_settings.disabledTools)
 *   - ค่าเริ่ม = ไม่มีอะไรถูกปิด · whoami ปิดไม่ได้ · ชื่อแปลกถูกทิ้ง
 *   - ประตู runTool ปฏิเสธด้วย blocked_by_admin (ก่อนเรียกเครื่องมือจริง) + ลง audit blocked: "admin"
 *   - tools/list ซ่อนตัวที่ปิด
 */
import { describe, expect, it, vi } from "vitest";

const audits: { action: string; metadata?: Record<string, unknown> }[] = [];
vi.mock("@/lib/audit", async (orig) => ({
  ...(await orig<typeof import("@/lib/audit")>()),
  writeAudit: vi.fn(async (_admin: unknown, row: { action: string; metadata?: Record<string, unknown> }) => { audits.push(row); }),
}));

import { NEVER_DISABLE_TOOLS, normalizeDisabledTools, normalizeSettings } from "@/lib/ai-connect";
import { isToolDisabled, visibleTools } from "@/lib/mcp/tool-access";
import { ALL_TOOLS, runTool } from "@/lib/mcp/erp-tools-server";
import type { AiConnectCtx } from "@/lib/ai-connect-server";

const ctx = (disabledTools: string[], over: Partial<AiConnectCtx> = {}): AiConnectCtx => ({
  admin: {} as AiConnectCtx["admin"],
  token: { id: "t1", name: "test", client: "claude_code", scope: "write" },
  user: { id: "u1", name: "ทดสอบ", role: "admin" },
  can: () => true, isAdmin: true, mode: "direct", lang: "th", clientPolicy: "full",
  disabledTools, ...over,
});
const parse = (r: { content: { type: string; text?: string }[] }) => JSON.parse(r.content[0].text ?? "{}");

describe("ตั้งค่าเครื่องมือที่ปิด", () => {
  it("ค่าเริ่มต้น = ไม่มีอะไรถูกปิด (พฤติกรรมเดิม)", () => {
    expect(normalizeSettings(null).disabledTools).toEqual([]);
    expect(normalizeSettings({ clients: { chatgpt: "full" } }).disabledTools).toEqual([]);
  });
  it("ทิ้ง whoami · ชื่อแปลก · ตัวซ้ำ · ค่าไม่ใช่ข้อความ", () => {
    expect(NEVER_DISABLE_TOOLS).toContain("whoami");
    expect(normalizeDisabledTools(["publish_listing", "whoami", "publish_listing", "DROP TABLE", 5, "", "find_products"]))
      .toEqual(["find_products", "publish_listing"]);
    expect(normalizeDisabledTools("publish_listing")).toEqual([]);
    expect(isToolDisabled("whoami", ["whoami"])).toBe(false);
  });
  it("roles/users/clients เดิมไม่หายเมื่อมี disabledTools", () => {
    const s = normalizeSettings({ roles: { staff: "read" }, clients: { codex: "read" }, disabledTools: ["publish_listing"] });
    expect(s.roles.staff).toBe("read");
    expect(s.clients.codex).toBe("read");
    expect(s.disabledTools).toEqual(["publish_listing"]);
  });
});

describe("ประตู /api/mcp", () => {
  it("runTool ปฏิเสธเครื่องมือที่แอดมินปิด ด้วย blocked_by_admin + ลง audit", async () => {
    audits.length = 0;
    const res = await runTool(ctx(["publish_listing"]), "publish_listing", { code: "X" });
    expect(res.isError).toBe(true);
    const j = parse(res);
    expect(j.error).toBe("blocked_by_admin");
    expect(j.tool).toBe("publish_listing");
    expect(String(j.settings_link)).toContain("/admin/mcp");
    const a = audits.find((r) => r.action === "ai_connect.tool");
    expect(a?.metadata?.blocked).toBe("admin");
    expect(a?.metadata?.via).toBeTruthy();
  });
  it("ปิดชนะระดับแอป — แม้แอปเต็ม · เครื่องมืออ่านก็ปิดได้", async () => {
    const res = await runTool(ctx(["find_products"]), "find_products", { query: "a" });
    expect(parse(res).error).toBe("blocked_by_admin");
  });
  it("tools/list ซ่อนตัวที่ปิด · whoami อยู่เสมอ · ไม่ปิดอะไร = ครบทุกตัว", () => {
    const names = (l: readonly object[]) => l.map((t) => (t as { name: string }).name);
    expect(visibleTools(ALL_TOOLS, []).length).toBe(ALL_TOOLS.length);
    const v = names(visibleTools(ALL_TOOLS, ["publish_listing", "whoami"]));
    expect(v).not.toContain("publish_listing");
    expect(v).toContain("whoami");
    expect(v.length).toBe(ALL_TOOLS.length - 1);
  });
});
