/**
 * /api/color-dictionary — พจนานุกรมคำแปลสี/วัสดุ ("เจอคำนี้ให้แปลเป็นคำนี้")
 *   GET                              → ทุกคำที่ใช้อยู่ (ใช้แปลฝั่งหน้าเว็บ ไม่ต้องเรียก AI)
 *   GET    ?hidden=1                 → เฉพาะคำที่ซ่อนไว้ (ถังขยะ · กู้คืนได้)
 *   POST   { id?, th, en, note? }    → เพิ่ม/แก้ (มี id = แก้) · คำไทยเคยซ่อนไว้ = เปิดกลับ + อัปเดตคำแปล
 *   POST   { id, restore: true }     → กู้คำที่ซ่อนไว้
 *   DELETE ?id=                      → ซ่อน (is_active=false · ไม่ลบจริง · เจ้าของเลือก 2026-12-14 ข้อ 2)
 *
 * ทำไมต้องมี: ตัวแปลอัตโนมัติแปลชื่อสีเพี้ยนบ่อย (เจอจริง "น้ำตาล" → "Sugar" ที่ควรเป็น "Brown")
 * ปุ่มแปลสีจะใช้พจนานุกรมนี้ก่อน แล้วค่อยถาม AI เฉพาะคำที่ยังไม่มีในรายการ
 *
 * สิทธิ์: อ่าน = products.view (ทุกคนที่เห็นสินค้า) · แก้/ลบ = products.edit · ทุกการแก้ลง audit (metadata.changes)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditChangeMeta, writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = { id: string; th: string; en: string; note: string | null; is_active: boolean | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const hidden = new URL(request.url).searchParams.get("hidden") === "1";
  const { data, error } = await supabaseAdmin()
    .from("erp_color_dictionary").select("id, th, en, note, is_active")
    .eq("is_active", !hidden).order("th", { ascending: true });
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 400 });
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "products.edit")))
    return NextResponse.json({ error: "ต้องมีสิทธิ์แก้สินค้า (products.edit) จึงแก้พจนานุกรมได้" }, { status: 401 });
  let b: { id?: string; th?: string; en?: string; note?: string | null; restore?: boolean };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const now = new Date().toISOString();

  // กู้คำที่ซ่อนไว้
  if (b.restore && b.id) {
    const { data: old } = await admin.from("erp_color_dictionary").select("id, th, en, note, is_active").eq("id", b.id).maybeSingle<Row>();
    if (!old) return NextResponse.json({ error: "ไม่พบคำนี้" }, { status: 404 });
    const { error } = await admin.from("erp_color_dictionary").update({ is_active: true, updated_at: now, updated_by: user?.id ?? null }).eq("id", b.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin, {
      action: "update", entityType: "color_dictionary", entityId: b.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { th: old.th, en: old.en, restore: true, ...auditChangeMeta({ is_active: false }, { is_active: true }) },
    });
    return NextResponse.json({ data: { id: b.id }, error: null });
  }

  const th = (b.th ?? "").trim(), en = (b.en ?? "").trim();
  if (!th || !en) return NextResponse.json({ error: "ต้องกรอกทั้งคำไทยและคำอังกฤษ" }, { status: 400 });
  const row = { th, en, note: (b.note ?? null) || null, updated_at: now, updated_by: user?.id ?? null };

  // แก้รายการเดิม
  if (b.id) {
    const { data: old } = await admin.from("erp_color_dictionary").select("id, th, en, note, is_active").eq("id", b.id).maybeSingle<Row>();
    const res = await admin.from("erp_color_dictionary").update(row).eq("id", b.id).select("id").maybeSingle();
    if (res.error) {
      const dup = /duplicate|unique/i.test(res.error.message);
      return NextResponse.json({ error: dup ? `มีคำว่า "${th}" อยู่แล้ว — แก้ที่รายการเดิมได้เลย` : res.error.message }, { status: 400 });
    }
    await writeAudit(admin, { action: "update", entityType: "color_dictionary", entityId: b.id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { th, en, ...auditChangeMeta(old ? { th: old.th, en: old.en } : null, { th, en }) } });
    return NextResponse.json({ data: res.data, error: null });
  }

  // เพิ่มใหม่ — คำไทยนี้เคยมีแต่ซ่อนไว้ → เปิดกลับพร้อมคำแปลใหม่ (กันชน unique ของคำไทย)
  const { data: hiddenRow } = await admin.from("erp_color_dictionary").select("id, th, en, note, is_active")
    .ilike("th", th.replace(/[%_\\]/g, (c) => `\\${c}`)).eq("is_active", false).maybeSingle<Row>();
  if (hiddenRow) {
    const { error } = await admin.from("erp_color_dictionary").update({ ...row, is_active: true }).eq("id", hiddenRow.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin, {
      action: "update", entityType: "color_dictionary", entityId: hiddenRow.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { th, en, restore: true, ...auditChangeMeta({ is_active: false, en: hiddenRow.en }, { is_active: true, en }) },
    });
    return NextResponse.json({ data: { id: hiddenRow.id }, error: null });
  }
  const res = await admin.from("erp_color_dictionary").insert(row).select("id").maybeSingle();
  if (res.error) {
    const dup = /duplicate|unique/i.test(res.error.message);
    return NextResponse.json({ error: dup ? `มีคำว่า "${th}" อยู่แล้ว — แก้ที่รายการเดิมได้เลย` : res.error.message }, { status: 400 });
  }
  await writeAudit(admin, {
    action: "create", entityType: "color_dictionary", entityId: res.data?.id ?? null,
    actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { th, en },
  });
  return NextResponse.json({ data: res.data, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "products.edit")))
    return NextResponse.json({ error: "ต้องมีสิทธิ์แก้สินค้า (products.edit) จึงลบได้" }, { status: 401 });
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "ต้องระบุ id" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: old } = await admin.from("erp_color_dictionary").select("id, th, en, note, is_active").eq("id", id).maybeSingle<Row>();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const { error } = await admin.from("erp_color_dictionary").update({ is_active: false, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAudit(admin, {
    action: "delete", entityType: "color_dictionary", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { th: old?.th ?? null, en: old?.en ?? null, soft: true, ...auditChangeMeta({ is_active: true }, { is_active: false }) },
  });
  return NextResponse.json({ success: true, error: null });
}
