/**
 * 🚦 ระดับต่อแอป AI (สเปกภาคผนวก 2 · ChatGPT เริ่มที่ "อ่าน + ร่าง") — lib/ai-connect + lib/mcp/tool-access
 * + ทุก writeAudit ในเครื่องมือ MCP ต้องบอกว่ามาจากแอปไหน (สเปกข้อ 9)
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CLIENT_POLICIES, clientPolicyOf, effectiveMode, normalizeSettings, serverInstructions } from "@/lib/ai-connect";
import { DRAFT_TOOLS, READ_OPS, UNDO_ACTIONS_LIMITED, blockedTools, policyAllows, toolAccess } from "@/lib/mcp/tool-access";
import { ALL_TOOLS } from "@/lib/mcp/erp-tools-server";

type Tool = { name: string; annotations?: { readOnlyHint?: boolean }; inputSchema: { properties?: Record<string, { enum?: unknown[] }> } };
const tools = ALL_TOOLS as unknown as Tool[];
const byName = new Map(tools.map((t) => [t.name, t]));
const all = () => true;

describe("ตั้งค่าระดับต่อแอป", () => {
  it("ค่าเริ่มต้น: ChatGPT = อ่าน + ร่าง · ตัวอื่นเต็ม (พฤติกรรมเดิม)", () => {
    expect(DEFAULT_CLIENT_POLICIES.chatgpt).toBe("draft");
    for (const c of ["claude_code", "codex", "claude_app", "other"] as const) expect(DEFAULT_CLIENT_POLICIES[c]).toBe("full");
    const s = normalizeSettings(null);
    expect(s.clients.chatgpt).toBe("draft");
    expect(clientPolicyOf(s, null)).toBe("full");
  });
  it("อ่านค่าที่เก็บ · ค่าแปลก/แอปไม่รู้จักถูกทิ้ง · roles/users เดิมไม่หาย", () => {
    const s = normalizeSettings({ roles: { staff: "read" }, users: { u1: { mode: "direct" } }, clients: { chatgpt: "full", codex: "boss", robot: "off" } });
    expect(s.clients.chatgpt).toBe("full");
    expect(s.clients.codex).toBe("full");
    expect((s.clients as Record<string, string>).robot).toBeUndefined();
    expect(s.roles.staff).toBe("read");
    expect(s.users.u1.mode).toBe("direct");
  });
  it("ระดับจริง = ต่ำสุดของคน กับ แอป", () => {
    const s = normalizeSettings({ clients: { codex: "read", other: "off" } });
    expect(effectiveMode(s, { id: "a", role: "admin" }, all, "write", "chatgpt")).toBe("draft");
    expect(effectiveMode(s, { id: "a", role: "admin" }, all, "write", "claude_app")).toBe("direct");
    expect(effectiveMode(s, { id: "a", role: "staff" }, all, "write", "chatgpt")).toBe("draft");
    expect(effectiveMode(s, { id: "a", role: "viewer" }, all, "write", "chatgpt")).toBe("read");
    expect(effectiveMode(s, { id: "a", role: "admin" }, all, "write", "codex")).toBe("read");
    expect(effectiveMode(s, { id: "a", role: "admin" }, all, "write", "other")).toBe("off");
    expect(effectiveMode(s, { id: "a", role: "admin" }, all)).toBe("direct");   // หน้าเว็บของผู้ใช้เอง (ไม่ส่งแอป) = ไม่ตัด
  });
  it("คำสั่งเซิร์ฟเวอร์บอกวิธีรับมือเมื่อถูกจำกัด และย่อหน้าแรก (512 ตัวอักษร) บอกให้เรียก whoami", () => {
    const ins = serverInstructions();
    expect(ins).toContain("blocked_by_client_policy");
    expect(ins.slice(0, 512)).toContain("whoami");
    expect(ins).not.toMatch(/\bClaude\b/);
  });
});

describe("เครื่องมือ: อ่าน / ร่าง / เขียนจริง", () => {
  it("รายการร่างและ op ที่อ่านได้ ชี้ไปเครื่องมือ/op ที่มีอยู่จริง", () => {
    for (const n of Object.keys(DRAFT_TOOLS)) expect(byName.has(n), `DRAFT_TOOLS.${n}`).toBe(true);
    for (const [n, ops] of Object.entries(READ_OPS)) {
      const e = byName.get(n)?.inputSchema.properties?.op?.enum ?? [];
      for (const op of ops) expect(e, `${n} op=${op}`).toContain(op);
    }
  });
  it("ร่างต้องไม่ใช่เครื่องมือที่ประกาศว่าอ่านอย่างเดียว (กันจัดกลุ่มผิด)", () => {
    for (const n of Object.keys(DRAFT_TOOLS)) expect(byName.get(n)?.annotations?.readOnlyHint, n).not.toBe(true);
  });
  it("ตัวอย่างสำคัญ", () => {
    const acc = (n: string, a: Record<string, unknown> = {}) => toolAccess(byName.get(n), a);
    expect(acc("find_products")).toBe("read");
    expect(acc("list_tasks")).toBe("read");
    expect(acc("save_product_text")).toBe("draft");
    expect(acc("prepare_listing")).toBe("draft");
    expect(acc("publish_listing")).toBe("write");
    expect(acc("update_listed_product")).toBe("write");
    expect(acc("create_task")).toBe("write");
    expect(acc("manage_product_images", { op: "list" })).toBe("read");
    expect(acc("manage_product_images", { op: "add" })).toBe("write");
    expect(acc("listed_stock", { op: "view" })).toBe("read");
    expect(acc("listed_stock", { op: "set" })).toBe("write");
    expect(toolAccess(undefined)).toBe("write");
    expect(toolAccess({ name: "brand_new_tool" })).toBe("write");   // เครื่องมือใหม่ที่ยังไม่จัดกลุ่ม = เขียน (ปลอดภัยไว้ก่อน)
  });
  it("ตาราง อนุญาต/ปฏิเสธ", () => {
    expect(policyAllows("full", "write")).toBe(true);
    expect(policyAllows("draft", "read")).toBe(true);
    expect(policyAllows("draft", "draft")).toBe(true);
    expect(policyAllows("draft", "write")).toBe(false);
    expect(policyAllows("read", "draft")).toBe(false);
    expect(policyAllows("read", "read")).toBe(true);
    expect(policyAllows("off", "read")).toBe(false);
  });
  it("อ่าน + ร่าง: ปิดงานจริงทั้งหมด แต่ยังอ่าน/ร่างได้", () => {
    const blocked = blockedTools(tools, "draft").map((b) => b.name);
    expect(blocked).toContain("publish_listing");
    expect(blocked).toContain("create_task");
    expect(blocked).not.toContain("save_product_text");
    expect(blocked).not.toContain("whoami");
    expect(blockedTools(tools, "full")).toEqual([]);
    expect(blockedTools(tools, "read").map((b) => b.name)).toContain("save_product_text");
  });
  it("ย้อนของแอปที่ถูกจำกัด ไม่รวมงานจริง (ส่งขึ้นร้าน/สต๊อก/สร้างงาน)", () => {
    for (const a of ["ai_connect.listing_publish", "ai_connect.stock_set", "ai_connect.task_create", "update"]) expect(UNDO_ACTIONS_LIMITED).not.toContain(a);
  });
});

describe("ทุก writeAudit ในเครื่องมือ MCP บอกว่ามาจากแอปไหน (สเปกข้อ 9)", () => {
  it("มี viaLabel(...) หรือ ai_client ในทุกจุด", () => {
    const dir = path.resolve(__dirname, "../mcp");
    const bad: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const s = readFileSync(path.join(dir, f), "utf8");
      let i = 0;
      while ((i = s.indexOf("writeAudit(", i)) >= 0) {
        let d = 0, j = i + 10;
        for (; j < s.length; j++) { if (s[j] === "(") d++; else if (s[j] === ")") { d--; if (d === 0) break; } }
        const call = s.slice(i, j);
        // เขียนย่อ "via," ได้ ถ้าไฟล์นั้นประกาศ const via = viaLabel(...) ไว้ก่อนจุดนี้
        const short = /[{,]\s*via\s*[,}]/.test(call) && /const via = viaLabel\(/.test(s.slice(0, i));
        if (!short && !/viaLabel\(|ai_client/.test(call)) bad.push(`${f}:${s.slice(0, i).split("\n").length}`);
        i = j;
      }
    }
    expect(bad, `เพิ่ม via: viaLabel(ctx.token.client) ใน metadata ที่: ${bad.join(", ")}`).toEqual([]);
  });
});
