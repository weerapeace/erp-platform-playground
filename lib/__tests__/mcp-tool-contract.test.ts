/**
 * 🔒 สัญญาเครื่องมือ MCP (สเปกภาคผนวก 2 ข้อ 7: ชื่อและพารามิเตอร์คงที่ — ChatGPT / Claude ที่จำชื่อเดิมต้องไม่พัง)
 *
 *   ล้มเมื่อ: เครื่องมือในสัญญาหายไป/เปลี่ยนชื่อ · พารามิเตอร์หายไป/เปลี่ยนชื่อ · เพิ่มพารามิเตอร์ "บังคับ" ให้เครื่องมือเดิม · ตัดค่าที่เลือกได้ (enum) ออก
 *   ผ่านเสมอเมื่อ: เพิ่มเครื่องมือใหม่ · เพิ่มพารามิเตอร์ที่ไม่บังคับ · เพิ่มค่า enum
 *   ตั้งใจเปลี่ยนจริง (หรืออยากล็อกเครื่องมือใหม่) → `npm run mcp:contract` (เขียน lib/mcp/tool-contract.json ใหม่ แล้ว commit ไปด้วย)
 *
 * เอกสาร: docs/mcp-client-testing.md
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ALL_TOOLS } from "@/lib/mcp/erp-tools-server";

type Prop = { enum?: unknown[]; items?: { enum?: unknown[] } };
type Tool = { name: string; description?: string; inputSchema: { type?: string; properties?: Record<string, Prop>; required?: string[] } };
type Entry = { params: string[]; required: string[]; enums: Record<string, string[]> };
type Contract = { _note: string; tools: Record<string, Entry> };

const FILE = path.resolve(__dirname, "../mcp/tool-contract.json");
const tools = ALL_TOOLS as unknown as Tool[];

function entryOf(t: Tool): Entry {
  const props = t.inputSchema.properties ?? {};
  const enums: Record<string, string[]> = {};
  for (const [k, p] of Object.entries(props)) {
    const e = p.enum ?? p.items?.enum;
    if (Array.isArray(e)) enums[k] = e.map(String).sort();
  }
  return { params: Object.keys(props).sort(), required: [...(t.inputSchema.required ?? [])].sort(), enums };
}

function current(): Contract {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  return {
    _note: "สัญญาชื่อ+พารามิเตอร์เครื่องมือ MCP (ห้ามแก้มือ) — อัปเดตด้วย npm run mcp:contract · เทสต์ lib/__tests__/mcp-tool-contract.test.ts",
    tools: Object.fromEntries(sorted.map((t) => [t.name, entryOf(t)])),
  };
}

if (process.env.UPDATE_MCP_CONTRACT === "1") {
  writeFileSync(FILE, JSON.stringify(current(), null, 1) + "\n");
  console.info(`[mcp:contract] wrote ${tools.length} tools → lib/mcp/tool-contract.json`);
}

describe("สัญญาเครื่องมือ MCP — ชื่อ/พารามิเตอร์ต้องไม่เปลี่ยนเงียบ ๆ", () => {
  const saved: Contract = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { _note: "", tools: {} };
  const now = new Map(tools.map((t) => [t.name, t]));
  const fix = "ถ้าตั้งใจเปลี่ยน: รัน npm run mcp:contract แล้ว commit lib/mcp/tool-contract.json (และบอกผู้ใช้ให้กด Refresh แอป ERP ใน ChatGPT)";

  it("มีไฟล์สัญญา และล็อกไว้ไม่น้อยกว่า 60 เครื่องมือ", () => {
    expect(existsSync(FILE)).toBe(true);
    expect(Object.keys(saved.tools).length).toBeGreaterThanOrEqual(60);
  });

  it("เครื่องมือในสัญญายังอยู่ครบ (ไม่ถูกลบ/เปลี่ยนชื่อ)", () => {
    const missing = Object.keys(saved.tools).filter((n) => !now.has(n));
    expect(missing, `เครื่องมือหายไป: ${missing.join(", ")} — ${fix}`).toEqual([]);
  });

  it("พารามิเตอร์เดิมยังอยู่ · ไม่มีพารามิเตอร์บังคับใหม่ · ค่า enum เดิมยังเลือกได้", () => {
    const problems: string[] = [];
    for (const [name, old] of Object.entries(saved.tools)) {
      const t = now.get(name);
      if (!t) continue;
      const cur = entryOf(t);
      for (const p of old.params) if (!cur.params.includes(p)) problems.push(`${name}.${p} หายไป`);
      for (const r of cur.required) if (!old.required.includes(r)) problems.push(`${name}.${r} กลายเป็นบังคับ`);
      for (const [p, vals] of Object.entries(old.enums)) for (const v of vals) if (!(cur.enums[p] ?? []).includes(v)) problems.push(`${name}.${p}='${v}' ถูกตัดออก`);
    }
    expect(problems, `${problems.join(" · ")} — ${fix}`).toEqual([]);
  });

  it("ชื่อไม่ซ้ำ · รูปแบบชื่อที่ทั้ง ChatGPT และ Claude รับ · มีคำอธิบาย + inputSchema แบบ object", () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of tools) {
      expect(t.name, t.name).toMatch(/^[a-z][a-z0-9_]{1,63}$/);
      expect((t.description ?? "").length, `${t.name} ไม่มีคำอธิบาย`).toBeGreaterThan(20);
      expect(t.inputSchema.type, t.name).toBe("object");
      for (const r of t.inputSchema.required ?? []) expect(Object.keys(t.inputSchema.properties ?? {}), `${t.name}.${r}`).toContain(r);
    }
  });

  it("คำอธิบายเครื่องมือเป็นกลาง — ไม่สั่งงานผูกกับแอปใดแอปหนึ่ง", () => {
    const bad = tools.filter((t) => /\b(Claude|ChatGPT|GPT-\d|OpenAI|Anthropic)\b/.test(t.description ?? "")).map((t) => t.name);
    expect(bad, `คำอธิบายเอ่ยชื่อแอป AI: ${bad.join(", ")} — เขียนให้โมเดลไหนอ่านก็ได้`).toEqual([]);
  });

  it("เครื่องมือใหม่ที่ยังไม่อยู่ในสัญญา = ผ่าน (แค่แจ้งเตือนให้ล็อก)", () => {
    const fresh = tools.map((t) => t.name).filter((n) => !(n in saved.tools));
    if (fresh.length) console.info(`[mcp:contract] ยังไม่ล็อก ${fresh.length} เครื่องมือ: ${fresh.join(", ")} → npm run mcp:contract`);
    expect(true).toBe(true);
  });
});
