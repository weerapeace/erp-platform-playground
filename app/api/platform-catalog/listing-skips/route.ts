/**
 * "ไม่ลงร้านนี้" — ตั้ง/เอากลับ สินค้าในระบบที่ตั้งใจไม่ลงร้านใดร้านหนึ่ง (แท็บ "ยังไม่ลง" หน้าสินค้าบนร้าน · สเปก 6 ธ.ค. ส่วน 2 ข้อ 4)
 * POST   { platform_id, parent_sku_ids: string[] (≤500), reason?: string } → ตั้งไม่ลงร้านนี้ (ตั้งซ้ำ = ข้าม)
 * DELETE { platform_id, parent_sku_ids: string[] (≤500) }                  → เอากลับ (ใส่ deleted_at · ลบแบบเก็บไว้ ตั้งใหม่ได้)
 * สิทธิ์ products.platforms.edit · audit ทุกตัว · ไม่แตะอะไรบนร้านจริง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditMany } from "@/lib/audit";

export const dynamic = "force-dynamic";

const MAX = 500;
type Body = { platform_id?: unknown; parent_sku_ids?: unknown; reason?: unknown };

async function parse(request: NextRequest): Promise<{ platformId: string; ids: string[]; reason: string | null } | NextResponse> {
  let body: Body = {};
  try { body = await request.json() as Body; } catch { /* ไม่มี body */ }
  const platformId = String(body.platform_id ?? "").trim();
  const ids = Array.isArray(body.parent_sku_ids) ? [...new Set(body.parent_sku_ids.map((x) => String(x ?? "").trim()).filter(Boolean))] : [];
  if (!platformId) return NextResponse.json({ error: "ต้องระบุร้าน" }, { status: 400 });
  if (ids.length === 0) return NextResponse.json({ error: "ต้องเลือกสินค้าอย่างน้อย 1 ตัว" }, { status: 400 });
  if (ids.length > MAX) return NextResponse.json({ error: `ทำได้ครั้งละไม่เกิน ${MAX} ตัว` }, { status: 400 });
  const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 200) : null;
  return { platformId, ids, reason };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  const p = await parse(request); if (p instanceof NextResponse) return p;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const { data: live } = await admin.from("platform_listing_skips").select("parent_sku_id").eq("platform_id", p.platformId).in("parent_sku_id", p.ids).is("deleted_at", null);
  const already = new Set(((live ?? []) as { parent_sku_id: string }[]).map((r) => r.parent_sku_id));
  const add = p.ids.filter((id) => !already.has(id));
  if (add.length) {
    const { data, error } = await admin.from("platform_listing_skips")
      .insert(add.map((id) => ({ platform_id: p.platformId, parent_sku_id: id, reason: p.reason, created_by: user?.id ?? null }))).select("id, parent_sku_id");
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    await writeAuditMany(admin, ((data ?? []) as { id: string; parent_sku_id: string }[]).map((r) => ({
      action: "create", entityType: "platform_listing_skip", entityId: r.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { platform_id: p.platformId, parent_sku_id: r.parent_sku_id, reason: p.reason, changes: [{ field: "skipped", old: false, new: true }] },
    })));
  }
  return NextResponse.json({ ok: true, added: add.length, skipped: already.size, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  const p = await parse(request); if (p instanceof NextResponse) return p;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("platform_listing_skips")
    .update({ deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null })
    .eq("platform_id", p.platformId).in("parent_sku_id", p.ids).is("deleted_at", null).select("id, parent_sku_id, reason");
  if (error) return NextResponse.json({ error: "เอากลับไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const rows = (data ?? []) as { id: string; parent_sku_id: string; reason: string | null }[];
  await writeAuditMany(admin, rows.map((r) => ({
    action: "delete", entityType: "platform_listing_skip", entityId: r.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { platform_id: p.platformId, parent_sku_id: r.parent_sku_id, reason: r.reason, changes: [{ field: "skipped", old: true, new: false }] },
  })));
  return NextResponse.json({ ok: true, restored: rows.length, error: null });
}
