/**
 * Creative Campaigns API — แคมเปญที่ครอบงาน creative
 *
 * GET  /api/creative-campaigns?search=&status=&include_inactive=1&kind=campaign|plan
 *      kind: campaign = แคมเปญใหญ่ · plan = แผนโปรโมท (หน้าวางแผน) · ไม่ใส่ = ทั้งคู่ (ช่องเลือกแคมเปญในโพสต์/งานเลือกแผนได้)
 * POST /api/creative-campaigns  body = { name, brand_id?, objective?, status?, start_date?, end_date?, owner_id?, note? }
 *
 * ของกลาง: guardApi (tasks.view/tasks.create) + writeAudit → audit_logs
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "../master-v2/[entity]/route";
import { employeeLabelMap } from "@/lib/creative-tasks-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim();
  const includeInactive = searchParams.get("include_inactive") === "1";
  const kind = searchParams.get("kind");

  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const me = user?.id ?? "";
  // แอดมิน/ผู้จัดการ เห็นทุกแคมเปญ · คนอื่นเห็นเฉพาะ ทั้งทีม / ของตัวเอง / ที่แชร์ให้
  const { data: prof } = me ? await admin.from("user_profiles").select("role").eq("id", me).maybeSingle() : { data: null };
  const isManager = ["admin", "manager"].includes((prof as { role?: string } | null)?.role ?? "");

  let q = admin.from("erp_creative_campaigns")
    .select("id, name, kind, parent_id, brand_id, objective, status, start_date, end_date, owner_id, note, is_active, updated_at, visibility, category_id, brand:brands!brand_id(name, color), category:erp_campaign_categories!category_id(name_th, color, icon)", { count: "exact" })
    .order("updated_at", { ascending: false })
    .limit(500);
  if (!includeInactive) q = q.eq("is_active", true);
  if (search) q = q.ilike("name", `%${search}%`);
  if (status) q = q.eq("status", status);
  if (kind === "campaign" || kind === "plan") q = q.eq("kind", kind);
  if (!isManager && me) q = q.or(`visibility.eq.team,owner_id.eq.${me},created_by.eq.${me},shared_user_ids.cs.{${me}}`);

  const { data, error, count } = await q;
  if (error) return NextResponse.json({ data: [], total: 0, error: friendlyDbError(error.message) }, { status: 500 });

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const ownerMap = await employeeLabelMap(admin, rows.map((r) => r.owner_id as string | null));
  const items = rows.map((r) => {
    const b = (Array.isArray(r.brand) ? r.brand[0] : r.brand) as { name?: string; color?: string | null } | null;
    const cat = (Array.isArray(r.category) ? r.category[0] : r.category) as { name_th?: string; color?: string | null; icon?: string | null } | null;
    return {
      id: String(r.id), name: String(r.name), kind: r.kind === "plan" ? "plan" : "campaign", parent_id: (r.parent_id as string) ?? null,
      brand_id: (r.brand_id as string) ?? null, brand_label: b?.name ?? null, brand_color: b?.color ?? null,
      category_id: (r.category_id as string) ?? null, category_label: cat?.name_th ?? null, category_color: cat?.color ?? null, category_icon: cat?.icon ?? null,
      objective: (r.objective as string) ?? null, status: String(r.status ?? "active"),
      start_date: (r.start_date as string) ?? null, end_date: (r.end_date as string) ?? null,
      owner_id: (r.owner_id as string) ?? null, owner_label: ownerMap.get(String(r.owner_id)) ?? null,
      note: (r.note as string) ?? null, is_active: !!r.is_active, updated_at: String(r.updated_at),
      visibility: (r.visibility as string) ?? "team",
    };
  });
  return NextResponse.json({ data: items, total: count ?? items.length, error: null });
}

type CreateBody = {
  name?: string; brand_id?: string | null; objective?: string | null;
  status?: string; start_date?: string | null; end_date?: string | null;
  owner_id?: string | null; note?: string | null;
  visibility?: string; shared_user_ids?: string[];
  category_id?: string | null;   // หมวดแคมเปญ
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: CreateBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const name = (body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "กรุณาใส่ชื่อแคมเปญ" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: row, error } = await admin.from("erp_creative_campaigns").insert({
    name, brand_id: body.brand_id || null, category_id: body.category_id || null, objective: body.objective?.trim() || null,
    status: body.status || "active", start_date: body.start_date || null, end_date: body.end_date || null,
    owner_id: body.owner_id || null, note: body.note?.trim() || null, created_by: user?.id ?? null,
    visibility: ["private", "shared", "team"].includes(body.visibility ?? "") ? body.visibility : "team",
    shared_user_ids: Array.isArray(body.shared_user_ids) ? body.shared_user_ids.filter(Boolean) : [],
  }).select("id, name").single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });

  await writeAudit(admin, {
    action: "create", entityType: "creative_campaign", entityId: row.id,
    actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name },
  });
  return NextResponse.json({ id: row.id, name: row.name, error: null });
}
