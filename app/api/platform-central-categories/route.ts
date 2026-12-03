/**
 * /api/platform-central-categories — หมวดกลาง (owner สร้างเอง) สำหรับจับคู่หมวดแพลตฟอร์ม
 *   GET → รายการ (active) · POST {name, name_en?} เพิ่ม · PATCH {id,name?,name_en?} แก้ (audit จากอะไรเป็นอะไร) · DELETE ?id= ลบ (+mapping)
 *   ลบแล้วย้อนกลับได้ (2026-12-03 ปรับ UX แอปช่องทางขาย ข้อ "ย้อนกลับได้ทุกการกระทำ"): DELETE ตอบสำเนา { restore: { category, mappings } }
 *   → POST { restore } ใส่กลับด้วย id เดิม (ของที่อ้างถึงหมวดนี้ไม่พัง) · ทั้งลบและกู้ลง audit
 *   name_en = ชื่ออังกฤษของหมวด (ป๊อปเพิ่ม Parent SKU โหมด EN · 2026-12-03)
 * guardApi products.platforms.view / manage_accounts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("platform_central_categories")
    .select("id, name, name_en, sort_order").eq("is_active", true).order("sort_order").order("name");
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.manage_accounts"); if (denied) return denied;
  let b: { name?: string; name_en?: string; restore?: { category?: Record<string, unknown>; mappings?: Record<string, unknown>[] } }; try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // ↩️ กู้หมวดที่เพิ่งลบ (ปุ่มย้อนกลับในแจ้งผล) — ใส่แถวเดิมกลับทั้ง id
  if (b.restore?.category && typeof b.restore.category.id === "string") {
    const admin = supabaseAdmin();
    const { error: e1 } = await admin.from("platform_central_categories").insert(b.restore.category);
    if (e1) return NextResponse.json({ error: /duplicate|unique/i.test(e1.message) ? "หมวดนี้กลับมาแล้ว" : "กู้หมวดไม่สำเร็จ" }, { status: 400 });
    const maps = (Array.isArray(b.restore.mappings) ? b.restore.mappings : []).filter((m) => m && m.central_category_id === b.restore!.category!.id);
    if (maps.length) await admin.from("platform_category_mappings").insert(maps);
    await writeAuditFor(request, admin, { action: "restore", entityType: "platform_central_category", entityId: String(b.restore.category.id), metadata: { name: b.restore.category.name, mappings: maps.length } });
    return NextResponse.json({ data: b.restore.category, error: null });
  }
  const name = String(b.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "ต้องมีชื่อหมวด" }, { status: 400 });
  const nameEn = String(b.name_en ?? "").trim() || null;
  const { data, error } = await supabaseAdmin().from("platform_central_categories").insert({ name, name_en: nameEn }).select("id, name, name_en, sort_order").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data, error: null });
}

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.manage_accounts"); if (denied) return denied;
  let b: { id?: string; name?: string; name_en?: string | null; sort_order?: number }; try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!b.id) return NextResponse.json({ error: "ต้องมี id" }, { status: 400 });
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (b.name != null) {
    const name = String(b.name).trim();
    if (!name) return NextResponse.json({ error: "ชื่อหมวดว่างไม่ได้" }, { status: 400 });
    patch.name = name;
  }
  if (b.name_en !== undefined) patch.name_en = String(b.name_en ?? "").trim() || null;   // ชื่ออังกฤษ (ว่าง = ล้าง)
  if (b.sort_order != null) patch.sort_order = b.sort_order;
  const admin = supabaseAdmin();
  const { data: before } = await admin.from("platform_central_categories").select("name, name_en, sort_order").eq("id", b.id).maybeSingle();
  const { error } = await admin.from("platform_central_categories").update(patch).eq("id", b.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAuditFor(request, admin, { action: "update", entityType: "platform_central_categories", entityId: b.id,
    metadata: { changes: auditDiff(before as Record<string, unknown> | null, patch) } });
  return NextResponse.json({ ok: true, error: null });
}

export async function DELETE(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.manage_accounts"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ต้องมี id" }, { status: 400 });
  const admin = supabaseAdmin();
  // เก็บสำเนาไว้ให้กดย้อนกลับได้ (POST { restore })
  const [{ data: category }, { data: mappings }] = await Promise.all([
    admin.from("platform_central_categories").select("*").eq("id", id).maybeSingle(),
    admin.from("platform_category_mappings").select("*").eq("central_category_id", id),
  ]);
  await admin.from("platform_category_mappings").delete().eq("central_category_id", id);   // ลบการจับคู่ของหมวดนี้ด้วย
  const { error } = await admin.from("platform_central_categories").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAuditFor(request, admin, { action: "delete", entityType: "platform_central_category", entityId: id, metadata: { name: (category as { name?: string } | null)?.name ?? null, mappings: (mappings ?? []).length, snapshot: { category, mappings } } });
  return NextResponse.json({ ok: true, error: null, restore: category ? { category, mappings: mappings ?? [] } : null });
}
