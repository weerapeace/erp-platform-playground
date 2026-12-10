/**
 * 🛡 ตั้งค่าเชื่อมต่อ AI (แอดมิน · สิทธิ์ ai_connect.manage)
 *   GET             → { settings, roles[], people[] (คนที่มีค่ารายคน + ทุกคนให้เลือก), tokens[] (ทุกคน),
 *                       clientStats (ต่อแอป: ใช้ล่าสุด · เรียกกี่ครั้ง 7 วัน · ถูกปฏิเสธกี่ครั้ง), blocked (เครื่องมือที่ปิดในแต่ละระดับ — นับจากโค้ดจริง) }
 *   PUT  { roles, users, clients } → บันทึก "ใครบันทึกได้แค่ไหน" ตามตำแหน่ง + ยกเว้นรายคน (+ ภาษา) + ระดับต่อแอป AI
 *   DELETE ?token=  → เพิกถอนรหัสของใครก็ได้
 * ทุกการแก้ลง audit (changes) · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { browserPerson, loadAiConnectSettings, saveAiConnectSettings, TOKEN_COLS } from "@/lib/ai-connect-server";
import { AI_CONNECT_CLIENTS, normalizeSettings, type AiConnectClient, type AiConnectClientPolicy } from "@/lib/ai-connect";
import { viaLabel } from "@/lib/ai-connect-server";
import { blockedTools } from "@/lib/mcp/tool-access";
import { CLAUDE_TOOL_INFO } from "@/lib/assistant-capabilities";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Admin = ReturnType<typeof supabaseAdmin>;
export type ClientStat = { last_used: string | null; calls_7d: number; blocked_7d: number };
export type BlockedTool = { name: string; label: string; partial: boolean };

/** ตัวเลขใต้แต่ละแอป (ข้อเสนอ 1) — จากแถว ai_connect.tool ของประตู /api/mcp (ใช้ index entity_type+created_at) */
async function clientStats(admin: Admin, tokens: { client: string; last_used_at: string | null }[]): Promise<Record<AiConnectClient, ClientStat>> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const base = () => admin.from("audit_logs").select("id", { count: "exact", head: true })
    .eq("entity_type", "erp_api_tokens").eq("action", "ai_connect.tool").gte("created_at", since);
  const [counts, { data: blockedRows }] = await Promise.all([
    Promise.all(AI_CONNECT_CLIENTS.map((c) => base().eq("metadata->>via", viaLabel(c.key)))),
    admin.from("audit_logs").select("client:metadata->>client")
      .eq("entity_type", "erp_api_tokens").eq("action", "ai_connect.tool").gte("created_at", since)
      .eq("metadata->>blocked", "client_policy").limit(1000),
  ]);
  const out = {} as Record<AiConnectClient, ClientStat>;
  AI_CONNECT_CLIENTS.forEach((c, i) => { out[c.key] = { last_used: null, calls_7d: counts[i].count ?? 0, blocked_7d: 0 }; });
  for (const r of (blockedRows ?? []) as { client: string | null }[]) { const k = (r.client ?? "other") as AiConnectClient; if (out[k]) out[k].blocked_7d++; }
  for (const t of tokens) {
    const s = out[t.client as AiConnectClient];
    if (s && t.last_used_at && (!s.last_used || t.last_used_at > s.last_used)) s.last_used = t.last_used_at;
  }
  return out;
}

/** รายชื่อเครื่องมือที่ถูกปิดในแต่ละระดับ (ข้อเสนอ 2) — ดึงจากโค้ดจริงทุกครั้ง ไม่จดมือ */
async function blockedByPolicy(): Promise<{ total: number } & Record<Exclude<AiConnectClientPolicy, "full">, BlockedTool[]>> {
  const { ALL_TOOLS } = await import("@/lib/mcp/erp-tools-server");   // โหลดเฉพาะตอน GET (PUT/DELETE ไม่ต้องลากเครื่องมือทั้งหมด)
  const named = (p: AiConnectClientPolicy) => blockedTools(ALL_TOOLS, p).map((b) => ({ ...b, label: CLAUDE_TOOL_INFO[b.name]?.label ?? b.name }));
  return { total: ALL_TOOLS.length, draft: named("draft"), read: named("read"), off: named("off") };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [settings, { data: roles }, { data: people }, { data: tokens }] = await Promise.all([
    loadAiConnectSettings(admin),
    admin.from("erp_roles").select("key, label").eq("active", true).order("key"),
    admin.from("user_profiles").select("id, display_name, username, role").eq("active", true).order("display_name"),
    admin.from("erp_api_tokens").select(TOKEN_COLS).order("created_at", { ascending: false }).limit(200),
  ]);
  const toks = (tokens ?? []) as unknown as { client: string; last_used_at: string | null }[];
  const [stats, blocked] = await Promise.all([clientStats(admin, toks).catch(() => null), blockedByPolicy()]);
  return NextResponse.json({ data: { settings, roles: roles ?? [], people: people ?? [], tokens: tokens ?? [], clientStats: stats, blocked }, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadAiConnectSettings(admin);
  // เครื่องมือที่ปิดรายตัวแก้ที่ /api/ai-connect/tools เท่านั้น — คงค่าเดิมไว้ (กันหน้าตั้งค่าที่เปิดค้างเขียนทับค่าเก่า)
  const next = normalizeSettings({ ...(body && typeof body === "object" ? body : {}), disabledTools: before.disabledTools });
  await saveAiConnectSettings(admin, next);
  const flat = (s: typeof next) => ({
    ...Object.fromEntries(Object.entries(s.roles).map(([k, v]) => [`role:${k}`, v])),
    ...Object.fromEntries(Object.entries(s.users).map(([k, v]) => [`user:${k}`, [v.mode ?? "", v.lang ?? ""].join("/")])),
    ...Object.fromEntries(Object.entries(s.clients).map(([k, v]) => [`client:${k}`, v])),
  });
  await writeAudit(admin, {
    action: "ai_connect.settings", entityType: "ui_config", entityId: null, actorId: me.id, actorName: me.name,
    metadata: { changes: auditDiff(flat(before), flat(next)) },
  });
  return NextResponse.json({ data: next, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("token") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "token ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("erp_api_tokens").select("id, user_id, name, revoked_at").eq("id", id).maybeSingle();
  const c = cur as { user_id: string; name: string; revoked_at: string | null } | null;
  if (!c) return NextResponse.json({ error: "ไม่พบรหัสนี้" }, { status: 404 });
  if (c.revoked_at) return NextResponse.json({ data: { already: true }, error: null });
  const { error } = await admin.from("erp_api_tokens").update({ revoked_at: new Date().toISOString(), revoked_by: me.id }).eq("id", id);
  if (error) return NextResponse.json({ error: "เพิกถอนไม่สำเร็จ ลองใหม่" }, { status: 500 });
  await writeAudit(admin, {
    action: "ai_connect.token_revoke", entityType: "erp_api_tokens", entityId: id, actorId: me.id, actorName: me.name,
    metadata: { name: c.name, owner: c.user_id, by_admin: true },
  });
  return NextResponse.json({ data: { revoked: true }, error: null });
}
