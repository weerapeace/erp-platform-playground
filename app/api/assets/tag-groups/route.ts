/**
 * /api/assets/tag-groups — กลุ่มแท็กของคลังไฟล์กลาง (เจ้าของตั้งเอง: ชื่อ · สี · ลำดับ)
 *
 * GET                                  → { data: AssetTagGroup[] }
 * POST { name, color? }                → สร้างกลุ่ม
 * POST { action: "restore", group, tag_ids } → ย้อนกลับการลบกลุ่ม (คืน id เดิม + แท็กที่เคยอยู่)
 * PATCH { id, name?, color?, sort_order? } → แก้กลุ่ม
 * PATCH { order: [id, ...] }           → จัดลำดับกลุ่มใหม่
 * DELETE ?id=                          → ลบกลุ่ม (แท็กข้างในไม่ถูกลบ → ไป "ยังไม่จัดกลุ่ม") · ตอบข้อมูลไว้ย้อนกลับ
 * กลุ่มของระบบ (is_system — แท็กที่ระบบตั้งจากที่มาของไฟล์) เปลี่ยนชื่อ/สีได้ แต่ลบไม่ได้
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { actorId } from "../shared";
import type { AssetTagGroup } from "../tags/route";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f-]{36}$/i;
const COLOR = /^#[0-9a-f]{6}$/i;
const COLS = "id, name, color, sort_order, is_system";

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("asset_tag_groups").select(COLS).order("sort_order").order("name");
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  return NextResponse.json({ data: (data ?? []) as AssetTagGroup[], error: null });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;
  let body: { action?: string; name?: string; color?: string; group?: AssetTagGroup; tag_ids?: string[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = await actorId(request);

  if (body.action === "restore") {
    const g = body.group;
    if (!g || !UUID.test(String(g.id)) || !String(g.name ?? "").trim()) return NextResponse.json({ error: "ข้อมูลย้อนกลับไม่ครบ" }, { status: 400 });
    const { error } = await admin.from("asset_tag_groups").upsert({ id: g.id, name: g.name, color: g.color, sort_order: g.sort_order ?? 0, is_system: !!g.is_system }, { onConflict: "id" });
    if (error) return NextResponse.json({ error: error.message.includes("duplicate") ? `มีกลุ่มชื่อ “${g.name}” อยู่แล้ว` : error.message }, { status: 400 });
    const ids = (body.tag_ids ?? []).filter((x) => UUID.test(String(x)));
    if (ids.length) await admin.from("asset_tags").update({ group_id: g.id }).in("id", ids).is("group_id", null);
    await writeAudit(admin, { action: "restore", entityType: "asset_tag_group", entityId: g.id, actorId: actor, metadata: { name: g.name, tags: ids.length } });
    return NextResponse.json({ data: { id: g.id }, error: null });
  }

  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "ต้องมีชื่อกลุ่ม" }, { status: 400 });
  const { data: last } = await admin.from("asset_tag_groups").select("sort_order").eq("is_system", false).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const sort = Math.min(Number((last as { sort_order?: number } | null)?.sort_order ?? 0) + 10, 89);   // ต่อท้ายกลุ่มของทีม (ก่อนกลุ่มระบบ 90)
  const { data, error } = await admin.from("asset_tag_groups")
    .insert({ name, color: COLOR.test(body.color ?? "") ? body.color : null, sort_order: sort }).select(COLS).maybeSingle();
  if (error) return NextResponse.json({ error: error.message.includes("duplicate") ? `มีกลุ่ม “${name}” อยู่แล้ว` : error.message }, { status: 400 });
  await writeAudit(admin, { action: "create", entityType: "asset_tag_group", entityId: (data as { id?: string } | null)?.id ?? null, actorId: actor, metadata: { name } });
  return NextResponse.json({ data, error: null });
}

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;
  let body: { id?: string; name?: string; color?: string | null; sort_order?: number; order?: string[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = await actorId(request);

  if (Array.isArray(body.order)) {
    const ids = body.order.filter((x) => UUID.test(String(x)));
    const { data: before } = await admin.from("asset_tag_groups").select("id, sort_order").in("id", ids);
    await Promise.all(ids.map((id, i) => admin.from("asset_tag_groups").update({ sort_order: (i + 1) * 10 }).eq("id", id)));
    await writeAudit(admin, { action: "update", entityType: "asset_tag_group", actorId: actor, metadata: { reorder: ids, before: before ?? [] } });
    return NextResponse.json({ data: { count: ids.length }, error: null });
  }

  const id = String(body.id ?? "");
  if (!UUID.test(id)) return NextResponse.json({ error: "ต้องระบุกลุ่ม" }, { status: 400 });
  const { data: cur } = await admin.from("asset_tag_groups").select(COLS).eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบกลุ่มนี้" }, { status: 404 });
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) { const n = String(body.name ?? "").trim(); if (!n) return NextResponse.json({ error: "ต้องมีชื่อกลุ่ม" }, { status: 400 }); patch.name = n; }
  if (body.color !== undefined) patch.color = COLOR.test(String(body.color ?? "")) ? body.color : null;
  if (body.sort_order !== undefined && Number.isFinite(Number(body.sort_order))) patch.sort_order = Number(body.sort_order);
  if (!Object.keys(patch).length) return NextResponse.json({ data: cur, error: null });
  const { data, error } = await admin.from("asset_tag_groups").update(patch).eq("id", id).select(COLS).maybeSingle();
  if (error) return NextResponse.json({ error: error.message.includes("duplicate") ? `มีกลุ่มชื่อนี้อยู่แล้ว` : error.message }, { status: 400 });
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  for (const k of Object.keys(patch)) changes[k] = { old: (cur as Record<string, unknown>)[k] ?? null, new: patch[k] };
  await writeAudit(admin, { action: "update", entityType: "asset_tag_group", entityId: id, actorId: actor, metadata: { changes } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim();
  if (!UUID.test(id)) return NextResponse.json({ error: "ต้องระบุกลุ่ม" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("asset_tag_groups").select(COLS).eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบกลุ่มนี้" }, { status: 404 });
  if ((cur as AssetTagGroup).is_system) return NextResponse.json({ error: "กลุ่มของระบบลบไม่ได้ (เปลี่ยนชื่อ/สีได้)" }, { status: 400 });
  const { data: tags } = await admin.from("asset_tags").select("id").eq("group_id", id);
  const tagIds = ((tags ?? []) as { id: string }[]).map((t) => t.id);
  const { error } = await admin.from("asset_tag_groups").delete().eq("id", id);   // แท็กข้างใน group_id → null (on delete set null)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, { action: "delete", entityType: "asset_tag_group", entityId: id, actorId: await actorId(request), metadata: { snapshot: cur, tag_ids: tagIds } });
  return NextResponse.json({ data: { id }, group: cur, tag_ids: tagIds, error: null });
}
