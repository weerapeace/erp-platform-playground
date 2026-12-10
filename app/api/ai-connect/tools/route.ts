/**
 * 🧰 เครื่องมือ MCP ทุกตัว + ปิด/เปิดรายตัว (แอดมิน · สิทธิ์ ai_connect.manage) — แท็บ "เครื่องมือ" ของหน้า /admin/mcp
 *   GET                         → { tools[] (อ่านจากโค้ดจริง ALL_TOOLS ทุกครั้ง ไม่จดมือ), disabled[], clients[] }
 *   PATCH { tool, disabled }    → ปิด/เปิดตัวเดียว
 *   PATCH { disabled: string[] } → ตั้งรายการทั้งชุด (ปุ่ม "เปิดกลับทั้งหมด" / ย้อนกลับ)
 * เก็บใน ai_connect_settings.disabledTools · บังคับที่ประตู /api/mcp (runTool → blocked_by_admin · tools/list ซ่อน)
 * ห้ามปิด whoami (NEVER_DISABLE_TOOLS) · ทุกการเปลี่ยนลง audit (changes: auditDiff) · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { browserPerson, loadAiConnectSettings, saveAiConnectSettings } from "@/lib/ai-connect-server";
import { AI_CONNECT_CLIENTS, NEVER_DISABLE_TOOLS, normalizeDisabledTools, type AiConnectClientPolicy } from "@/lib/ai-connect";
import { DRAFT_TOOLS, READ_OPS, policyAllows, toolAccess, type ToolAccess } from "@/lib/mcp/tool-access";
import { CLAUDE_TOOL_INFO } from "@/lib/assistant-capabilities";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type McpToolRow = {
  name: string;
  /** ชื่อเรื่องอังกฤษจากโค้ด (ที่ AI เห็น) */
  title: string;
  /** คำอธิบายภาษาคนภาษาไทย (CLAUDE_TOOL_INFO) */
  label: string;
  example: string;
  access: ToolAccess;
  /** มี op ที่เป็นแค่การดู (เช่น manage_product_images op=list) */
  hasReadOps: boolean;
  /** เหตุผลที่นับเป็น "ร่าง" */
  draftReason: string | null;
  disabled: boolean;
  /** ห้ามปิด (whoami) */
  locked: boolean;
  /** แอป AI ที่ระดับปัจจุบันใช้เครื่องมือนี้ไม่ได้อยู่แล้ว (ป้ายบอก ไม่ใช่การตั้งค่าที่นี่) */
  blockedFor: string[];
};

type ToolDef = { name: string; title?: string; annotations?: { readOnlyHint?: boolean } };

async function toolDefs(): Promise<ToolDef[]> {
  const { ALL_TOOLS } = await import("@/lib/mcp/erp-tools-server");
  return ALL_TOOLS as unknown as ToolDef[];
}

function rows(defs: ToolDef[], disabled: string[], clients: Record<string, AiConnectClientPolicy>): McpToolRow[] {
  const off = new Set(disabled);
  return defs.map((d) => {
    const access = toolAccess(d);
    const info = CLAUDE_TOOL_INFO[d.name];
    return {
      name: d.name, title: d.title ?? d.name, label: info?.label ?? d.title ?? d.name, example: info?.example ?? "",
      access, hasReadOps: !!READ_OPS[d.name]?.length, draftReason: DRAFT_TOOLS[d.name] ?? null,
      disabled: off.has(d.name), locked: NEVER_DISABLE_TOOLS.includes(d.name),
      blockedFor: AI_CONNECT_CLIENTS.filter((c) => !policyAllows(clients[c.key] ?? "full", access)).map((c) => c.label),
    };
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const [settings, defs] = await Promise.all([loadAiConnectSettings(supabaseAdmin()), toolDefs()]);
  return NextResponse.json({ data: { tools: rows(defs, settings.disabledTools, settings.clients), disabled: settings.disabledTools }, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  let body: { tool?: unknown; disabled?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const defs = await toolDefs();
  const known = new Set(defs.map((d) => d.name));
  const admin = supabaseAdmin();
  const before = await loadAiConnectSettings(admin);
  let nextList: string[];
  if (typeof body.tool === "string") {
    const tool = body.tool;
    if (!known.has(tool)) return NextResponse.json({ error: "ไม่รู้จักเครื่องมือนี้" }, { status: 400 });
    if (NEVER_DISABLE_TOOLS.includes(tool)) return NextResponse.json({ error: `ปิด ${tool} ไม่ได้ — AI ต้องใช้ทุกแชต` }, { status: 400 });
    if (typeof body.disabled !== "boolean") return NextResponse.json({ error: "ต้องบอก disabled: true/false" }, { status: 400 });
    const set = new Set(before.disabledTools);
    if (body.disabled) set.add(tool); else set.delete(tool);
    nextList = [...set];
  } else if (Array.isArray(body.disabled)) {
    nextList = (body.disabled as unknown[]).filter((v): v is string => typeof v === "string" && known.has(v));
  } else {
    return NextResponse.json({ error: "ต้องส่ง { tool, disabled } หรือ { disabled: [...] }" }, { status: 400 });
  }
  // ชื่อที่ไม่มีในโค้ดแล้ว (เครื่องมือถูกถอด) ทิ้งไปด้วย
  const next = { ...before, disabledTools: normalizeDisabledTools(nextList).filter((n) => known.has(n)) };
  const flat = (l: string[]) => Object.fromEntries(defs.map((d) => [`tool:${d.name}`, l.includes(d.name) ? "ปิด" : "เปิด"]));
  const changes = auditDiff(flat(before.disabledTools), flat(next.disabledTools));
  if (changes.length) {
    await saveAiConnectSettings(admin, next);
    await writeAudit(admin, {
      action: "ai_connect.tools", entityType: "ui_config", entityId: null, actorId: me.id, actorName: me.name,
      metadata: { changes, disabled_count: next.disabledTools.length },
    });
  }
  return NextResponse.json({ data: { disabled: next.disabledTools }, error: null });
}
