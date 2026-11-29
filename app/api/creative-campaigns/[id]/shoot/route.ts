/**
 * 📸 อ้างอิงถ่ายงาน — คลิป/รูปบนกระดานแคมเปญ จัดเป็นอัลบัมตามกรอบ (หน้า /tasks/shoot)
 *
 * GET   /api/creative-campaigns/[id]/shoot          → { campaign, albums, marks, hidden, can_edit }
 * POST  /api/creative-campaigns/[id]/shoot          { item_key, done: boolean } → ติ๊ก/ยกเลิก "ถ่ายแล้ว" (ทั้งทีมเห็น)
 * PATCH /api/creative-campaigns/[id]/shoot          { hidden: string[] }        → ซ่อนอัลบัมที่ไม่ใช้ถ่าย (key อัลบัม)
 *
 * สิทธิ์: ดู/ติ๊ก = tasks.view (คนออกไปถ่ายต้องติ๊กได้) · ซ่อนอัลบัม = tasks.edit
 *   + เช็กการมองเห็นแคมเปญ (ส่วนตัว/แชร์เฉพาะคน) แบบเดียวกับรายการแคมเปญ — แอดมิน/ผู้จัดการเห็นหมด
 * ตรรกะจัดอัลบัม = lib/campaign-shoot · ติ๊กแล้วเก็บที่ erp_campaign_shoot_marks · ทุกการเปลี่ยน = audit log
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { userLabelMap } from "@/lib/creative-tasks-server";
import { buildShootAlbums, type ShootScene } from "@/lib/campaign-shoot";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Camp = { id: string; name: string; visibility: string | null; owner_id: string | null; created_by: string | null; shared_user_ids: string[] | null; shoot_hidden_albums: string[] | null; is_active: boolean | null };

/** โหลดแคมเปญ + เช็กว่าคนนี้เห็นแคมเปญนี้ไหม (กติกาเดียวกับ GET /api/creative-campaigns) */
async function loadVisible(request: NextRequest, admin: Admin, id: string): Promise<{ camp: Camp; me: string | null; meName: string | null } | NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const me = user?.id ?? null;
  const { data } = await admin.from("erp_creative_campaigns")
    .select("id, name, visibility, owner_id, created_by, shared_user_ids, shoot_hidden_albums, is_active").eq("id", id).maybeSingle();
  const camp = data as Camp | null;
  if (!camp || camp.is_active === false) return NextResponse.json({ error: "ไม่พบแคมเปญ" }, { status: 404 });
  const vis = camp.visibility ?? "team";
  if (vis !== "team") {
    const { data: prof } = me ? await admin.from("user_profiles").select("role").eq("id", me).maybeSingle() : { data: null };
    const isManager = ["admin", "manager"].includes((prof as { role?: string } | null)?.role ?? "");
    const allowed = isManager || (me && (camp.owner_id === me || camp.created_by === me || (camp.shared_user_ids ?? []).includes(me)));
    if (!allowed) return NextResponse.json({ error: "แคมเปญนี้เป็นแบบส่วนตัว คุณไม่มีสิทธิ์ดู" }, { status: 403 });
  }
  const meName = me ? ((await userLabelMap(admin, [me])).get(me) ?? user?.email ?? null) : null;
  return { camp, me, meName };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const v = await loadVisible(request, admin, id); if (v instanceof NextResponse) return v;
  const [{ data: sk }, { data: marks }] = await Promise.all([
    admin.from("erp_canvas_sketches").select("scene, updated_at").eq("entity_type", "creative_campaign").eq("entity_id", id).maybeSingle(),
    admin.from("erp_campaign_shoot_marks").select("item_key, done_by_name, done_at").eq("campaign_id", id),
  ]);
  const albums = buildShootAlbums((sk?.scene ?? null) as ShootScene);
  const canEdit = await apiCan(request, "tasks.edit");
  return NextResponse.json({
    data: {
      campaign: { id: v.camp.id, name: v.camp.name },
      board_updated_at: sk?.updated_at ?? null,
      albums,
      marks: Object.fromEntries((marks ?? []).map((m) => [m.item_key as string, { by: (m.done_by_name as string) ?? null, at: m.done_at as string }])),
      hidden: v.camp.shoot_hidden_albums ?? [],
      can_edit: canEdit,
    },
    error: null,
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  let body: { item_key?: string; done?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const itemKey = String(body.item_key ?? "").trim();
  if (!itemKey || itemKey.length > 100) return NextResponse.json({ error: "ต้องระบุชิ้นที่จะติ๊ก" }, { status: 400 });
  const admin = supabaseAdmin();
  const v = await loadVisible(request, admin, id); if (v instanceof NextResponse) return v;
  if (body.done) {
    const { error } = await admin.from("erp_campaign_shoot_marks")
      .upsert({ campaign_id: id, item_key: itemKey, done_by: v.me, done_by_name: v.meName, done_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  } else {
    const { error } = await admin.from("erp_campaign_shoot_marks").delete().eq("campaign_id", id).eq("item_key", itemKey);
    if (error) return NextResponse.json({ error: "ยกเลิกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
  await writeAudit(admin, {
    action: body.done ? "shoot_mark_done" : "shoot_mark_undo", entityType: "creative_campaign", entityId: id,
    actorId: v.me, actorName: v.meName, metadata: { item_key: itemKey, campaign: v.camp.name },
  });
  return NextResponse.json({ data: { item_key: itemKey, done: !!body.done, by: body.done ? v.meName : null }, error: null });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  let body: { hidden?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!Array.isArray(body.hidden)) return NextResponse.json({ error: "ต้องส่งรายการอัลบัมที่ซ่อน" }, { status: 400 });
  const hidden = [...new Set(body.hidden.map((x) => String(x ?? "").trim()).filter((x) => x && x.length <= 100))].slice(0, 100);
  const admin = supabaseAdmin();
  const v = await loadVisible(request, admin, id); if (v instanceof NextResponse) return v;
  const before = { shoot_hidden_albums: v.camp.shoot_hidden_albums ?? [] };
  const { error } = await admin.from("erp_creative_campaigns").update({ shoot_hidden_albums: hidden }).eq("id", id);
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  await writeAudit(admin, {
    action: "update", entityType: "creative_campaign", entityId: id, actorId: v.me, actorName: v.meName,
    metadata: { what: "shoot_hidden_albums", changes: auditDiff(before, { shoot_hidden_albums: hidden }) },
  });
  return NextResponse.json({ data: { hidden }, error: null });
}
