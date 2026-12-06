import { describe, expect, it } from "vitest";
import { showsMcpApps, stripAppUi } from "@/lib/mcp/app-resources";

describe("กล่องในแชต (MCP Apps) เฉพาะแอป Claude — ChatGPT ได้ข้อความธรรมดา", () => {
  it("เฉพาะ claude_app เห็นกล่อง", () => {
    expect(showsMcpApps("claude_app")).toBe(true);
    for (const c of ["chatgpt", "claude_code", "codex", "other"]) expect(showsMcpApps(c)).toBe(false);
  });
  it("ถอด _meta.ui ออก ไม่แตะช่องอื่น และไม่แก้ของเดิม", () => {
    const tools = [
      { name: "a", _meta: { ui: { resourceUri: "ui://erp/x" }, "ui/resourceUri": "ui://erp/x" } },
      { name: "b", _meta: { ui: { resourceUri: "ui://erp/y" }, keep: 1 } },
      { name: "c" },
    ];
    const out = stripAppUi(tools);
    expect(out[0]).toEqual({ name: "a" });
    expect(out[1]).toEqual({ name: "b", _meta: { keep: 1 } });
    expect(out[2]).toEqual({ name: "c" });
    expect(tools[0]._meta?.ui).toBeTruthy();
  });
});
