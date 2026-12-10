/**
 * 🛡 ประวัติการเรียกเครื่องมือของ AI ภายนอก (แท็บ "ประวัติการเรียก" หน้า /admin/mcp · สิทธิ์ ai_connect.manage)
 *   GET ?page=0&size=50&client=&user=&tool=&result=all|ok|blocked|error&from=YYYY-MM-DD&to=YYYY-MM-DD
 *     → { rows[], total, people[], tools[] }
 *   อ่านจากแถว audit_logs ที่ประตู /api/mcp เขียนไว้ทุกครั้ง (entity_type='erp_api_tokens' · action='ai_connect.tool'
 *   · lib/mcp/erp-tools-server.ts) — อ่านอย่างเดียว ไม่ลบประวัติ
 *   ความเร็ว: กรอง entity_type + created_at ก่อน (index idx_audit_logs_entity_type_created) · ทีละหน้า (สูงสุด 100)
 *   · metadata แถวละ ~200 ไบต์ (ไม่ใช่ก้อนใหญ่) จึงดึงทั้งก้อนครั้งเดียวได้ ไม่ select หลาย path
 *   แอป: กรองด้วย metadata.via (แถวก่อน 2026-12-07 ไม่มี metadata.client แต่มี via ทุกแถว)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { viaLabel } from "@/lib/ai-connect-server";
import { AI_CONNECT_CLIENTS, type AiConnectClient } from "@/lib/ai-connect";
import { CLAUDE_TOOL_INFO } from "@/lib/assistant-capabilities";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const TOOL = /^[a-z0-9_]{1,64}$/;

export type CallResult = "ok" | "blocked" | "error";
export type CallRow = {
  id: string; at: string; user_id: string | null; user_name: string;
  client: AiConnectClient; token: string | null; tool: string; tool_label: string;
  target: string | null; args: Record<string, unknown>; mode: string | null; access: string | null; result: CallResult;
};

/** แปลง via (ป้ายภาษาคน) กลับเป็นรหัสแอป — แถวเก่าไม่มี metadata.client */
const VIA_TO_CLIENT: Record<string, AiConnectClient> = Object.fromEntries(AI_CONNECT_CLIENTS.map((c) => [viaLabel(c.key), c.key]));

/** "สินค้า/เป้าหมาย" ที่อ่านง่ายจาก args ย่อ (ประตูจดเฉพาะช่องสั้น ๆ ไว้ใน metadata.args) */
function targetOf(args: Record<string, unknown>): string | null {
  const pick = (v: unknown): string | null => {
    if (v == null || v === "") return null;
    if (Array.isArray(v)) { const s = v.map(String).filter(Boolean); return s.length ? (s.length > 3 ? `${s.slice(0, 3).join(", ")} +${s.length - 3}` : s.join(", ")) : null; }
    if (typeof v === "object") return null;
    return String(v).slice(0, 80);
  };
  for (const k of ["code", "target", "skus", "sheet", "album", "task", "quotation", "po", "customer", "supplier", "job", "title", "page", "id", "department", "query", "search"]) {
    const v = pick(args[k]); if (v) return v;
  }
  return null;
}

/** "YYYY-MM-DD" เวลาไทย → ISO (to = ถึงสิ้นวันนั้น · ใช้ < วันถัดไป) */
const bkk = (ymd: string, addDays = 0) => new Date(Date.parse(`${ymd}T00:00:00+07:00`) + addDays * 86_400_000).toISOString();

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const page = Math.max(0, Math.min(10_000, Number(sp.get("page")) || 0));
  const size = Math.max(10, Math.min(100, Number(sp.get("size")) || 50));
  const client = sp.get("client") ?? "";
  const user = sp.get("user") ?? "";
  const tool = sp.get("tool") ?? "";
  const result = sp.get("result") ?? "all";
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";

  const admin = supabaseAdmin();
  let q = admin.from("audit_logs").select("id, actor_user_id, metadata, created_at", { count: "exact" })
    .eq("entity_type", "erp_api_tokens").eq("action", "ai_connect.tool");
  if (YMD.test(from)) q = q.gte("created_at", bkk(from));
  if (YMD.test(to)) q = q.lt("created_at", bkk(to, 1));
  if (AI_CONNECT_CLIENTS.some((c) => c.key === client)) q = q.eq("metadata->>via", viaLabel(client as AiConnectClient));
  if (UUID.test(user)) q = q.eq("actor_user_id", user);
  if (TOOL.test(tool)) q = q.eq("metadata->>tool", tool);
  if (result === "blocked") q = q.in("metadata->>blocked", ["client_policy", "admin"]);   // admin = แอดมินปิดเครื่องมือรายตัว (แท็บเครื่องมือ)
  else if (result === "ok") q = q.eq("metadata->>ok", "true");
  else if (result === "error") q = q.eq("metadata->>ok", "false").is("metadata->>blocked", null);

  const [{ data, count, error }, { data: owners }] = await Promise.all([
    q.order("created_at", { ascending: false }).range(page * size, page * size + size - 1),
    // คนที่เคยเชื่อม AI (เจ้าของรหัส) — ตัวเลือก "คน" ในตัวกรอง
    admin.from("erp_api_tokens").select("user_id").limit(1000),
  ]);
  if (error) {
    console.error("[ai-connect/calls]", error.message);
    return NextResponse.json({ error: "โหลดประวัติไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }

  const ids = [...new Set(((owners ?? []) as { user_id: string | null }[]).map((o) => o.user_id).filter((x): x is string => !!x))];
  const { data: profs } = ids.length
    ? await admin.from("user_profiles").select("id, display_name, username").in("id", ids)
    : { data: [] as { id: string; display_name: string | null; username: string | null }[] };
  const nameOf = new Map(((profs ?? []) as { id: string; display_name: string | null; username: string | null }[]).map((p) => [p.id, p.display_name || p.username || "—"]));

  const rows: CallRow[] = ((data ?? []) as { id: string; actor_user_id: string | null; metadata: Record<string, unknown> | null; created_at: string }[]).map((r) => {
    const m = r.metadata ?? {};
    const args = (m.args && typeof m.args === "object" ? m.args : {}) as Record<string, unknown>;
    const toolName = String(m.tool ?? "");
    const cl = (typeof m.client === "string" && AI_CONNECT_CLIENTS.some((c) => c.key === m.client) ? m.client : VIA_TO_CLIENT[String(m.via ?? "")] ?? "other") as AiConnectClient;
    return {
      id: r.id, at: r.created_at, user_id: r.actor_user_id,
      user_name: (r.actor_user_id && nameOf.get(r.actor_user_id)) || String(m.actor ?? "—"),
      client: cl, token: typeof m.token === "string" ? m.token : null,
      tool: toolName, tool_label: CLAUDE_TOOL_INFO[toolName]?.label ?? toolName,
      target: targetOf(args), args,
      mode: typeof m.mode === "string" ? m.mode : null, access: typeof m.access === "string" ? m.access : null,
      result: m.blocked ? "blocked" : m.ok === false ? "error" : "ok",
    };
  });

  const people = ids.map((id) => ({ id, name: nameOf.get(id) ?? "—" })).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const tools = Object.entries(CLAUDE_TOOL_INFO).map(([name, info]) => ({ name, label: info.label })).sort((a, b) => a.label.localeCompare(b.label, "th"));
  return NextResponse.json({ data: { rows, total: count ?? 0, page, size, people, tools }, error: null });
}
