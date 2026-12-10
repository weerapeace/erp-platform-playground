/**
 * 🔌 ประตู ERP สำหรับ Claude Code / Codex / แอป Claude / ChatGPT (MCP · Streamable HTTP แบบไม่จำสถานะ — เหมาะกับ Vercel)
 *
 *   POST /api/mcp   Authorization: Bearer erp_pat_…   (รหัสส่วนตัวจากหน้า /account/ai-connect)
 *                   หรือ Bearer erp_oat_…              (ล็อกอินด้วยบัญชี ERP — แอป Claude/Claude Code/Codex · lib/ai-connect-oauth)
 *   ไม่มี/หมดอายุ → 401 + WWW-Authenticate resource_metadata (RFC 9728) → แอปพาไปล็อกอิน/ต่ออายุเอง
 *   body = JSON-RPC 2.0: initialize · notifications/* · ping · tools/list · tools/call · resources/list|read (กล่อง MCP Apps ui://erp/* — lib/mcp/app-resources)
 *   ตอบเป็น application/json ทีละข้อความ (ไม่ใช้ SSE · ไม่ออก session id)
 *   GET/DELETE = 405 (ไม่มีช่องรับข้อความจากเซิร์ฟเวอร์)
 *
 * เครื่องมือ + กติกาสิทธิ์ = lib/mcp/erp-tools-server · ตรวจรหัส = lib/ai-connect-server · เอกสาร docs/ai-connect.md
 * เขียนเองแบบเล็ก ๆ (ไม่พึ่ง SDK) เพราะต้องการแค่ tools · สเปก: modelcontextprotocol.io (basic/transports)
 */
import { NextRequest, NextResponse } from "next/server";
import { authenticateAiConnect } from "@/lib/ai-connect-server";
import { serverInstructions } from "@/lib/ai-connect";
import { requestOrigin, resourceMetadataUrl } from "@/lib/ai-connect-oauth";
import { ALL_TOOLS, runTool } from "@/lib/mcp/erp-tools-server";
import { mcpAppResources, readMcpAppResource, showsMcpApps, stripAppUi } from "@/lib/mcp/app-resources";
import { visibleTools } from "@/lib/mcp/tool-access";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST = "2025-06-18";
type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Reply = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

const ok = (id: Msg["id"], result: unknown): Reply => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: Msg["id"], code: number, message: string): Reply => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function unauthorized(request: Request, status: number, message: string) {
  // resource_metadata = บอกแอป Claude ว่าประตูล็อกอินอยู่ไหน (ต้องเป็น 401 เท่านั้น แอปถึงจะพาไปล็อกอิน)
  const meta = resourceMetadataUrl(requestOrigin(request));
  return NextResponse.json(fail(null, -32001, message), {
    status,
    headers: status === 401
      ? { "WWW-Authenticate": `Bearer resource_metadata="${meta}", error="invalid_token", error_description="${encodeURIComponent(message)}"` }
      : {},
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await authenticateAiConnect(request);
  if (!auth.ok) return unauthorized(request, auth.status, auth.message);
  const ctx = auth.ctx;

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json(fail(null, -32700, "Parse error"), { status: 400 }); }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as Msg[];
  if (!msgs.length || msgs.length > 20) return NextResponse.json(fail(null, -32600, "Invalid request"), { status: 400 });

  const replies: Reply[] = [];
  for (const m of msgs) {
    if (!m || typeof m !== "object" || typeof m.method !== "string") {
      if (m && "id" in m) replies.push(fail(m.id, -32600, "Invalid request"));
      continue;   // คำตอบจากไคลเอนต์ (response) — ไม่ต้องทำอะไร
    }
    const isNotification = !("id" in m) || m.id === undefined;
    if (isNotification) continue;   // notifications/initialized, notifications/cancelled …
    switch (m.method) {
      case "initialize": {
        const asked = String((m.params?.protocolVersion as string) ?? "");
        replies.push(ok(m.id, {
          protocolVersion: SUPPORTED.includes(asked) ? asked : LATEST,
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: { name: "erp", title: "ERP", version: "1.0.0" },
          instructions: serverInstructions(),
        }));
        break;
      }
      case "ping":
        replies.push(ok(m.id, {}));
        break;
      case "tools/list":
        // กล่องในแชตเฉพาะแอป Claude — ChatGPT/Claude Code/Codex ได้รายการเครื่องมือที่ไม่มีช่องกล่อง (ตอบเป็นข้อความธรรมดา)
        // + ซ่อนเครื่องมือที่แอดมินปิดรายตัว (/admin/mcp แท็บเครื่องมือ) — ถึงจะจำชื่อเดิมแล้วเรียก runTool ก็ปฏิเสธ blocked_by_admin
        replies.push(ok(m.id, { tools: visibleTools(showsMcpApps(ctx.token.client) ? ALL_TOOLS : stripAppUi(ALL_TOOLS), ctx.disabledTools) }));
        break;
      case "tools/call": {
        const name = String(m.params?.name ?? "");
        if (!name) { replies.push(fail(m.id, -32602, "Missing tool name")); break; }
        replies.push(ok(m.id, await runTool(ctx, name, m.params?.arguments)));
        break;
      }
      case "resources/list": replies.push(ok(m.id, { resources: showsMcpApps(ctx.token.client) ? mcpAppResources() : [] })); break;
      case "resources/templates/list": replies.push(ok(m.id, { resourceTemplates: [] })); break;
      case "resources/read": {
        const res = readMcpAppResource(String(m.params?.uri ?? ""), requestOrigin(request));
        replies.push(res ? ok(m.id, res) : fail(m.id, -32002, "Resource not found"));
        break;
      }
      case "prompts/list": replies.push(ok(m.id, { prompts: [] })); break;
      default:
        replies.push(fail(m.id, -32601, `Method not found: ${m.method}`));
    }
  }
  if (!replies.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(batch ? replies : replies[0], { headers: { "Cache-Control": "no-store" } });
}

const notAllowed = () => new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
