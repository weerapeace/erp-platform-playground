/**
 * โกดัง QC — จัดการชั้น (เพิ่ม/แก้/ลบ)
 * POST   { name, kind, wh_holder_id?, capacity? }        → เพิ่มชั้น
 * PATCH  { id, name?, kind?, wh_holder_id?, capacity? }  → แก้ชั้น
 * DELETE ?id=...                                         → ลบชั้น (เฉพาะชั้นว่าง)
 * wh_holder_id = ชั้นวาง/ตู้ในผัง 3D ที่ชั้นนี้อยู่ (แตะในภาพ 3D หน้าโกดัง QC = กรองชั้นนี้) · capacity = ความจุ (รายการ) → สีความแน่น
 * ทุกการเปลี่ยนลงประวัติ (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { friendlyDbError } from "../../master-v2/[entity]/route";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const cleanKind = (v: unknown) => (v === "defect" ? "defect" : "store");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cleanHolder = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const cleanCap = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : null; };
const COLS = "id,name,kind,wh_holder_id,capacity";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.move"); if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "ใส่ชื่อชั้นก่อน" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: mx } = await admin.from("qc_shelves").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const row = { name, kind: cleanKind(body.kind), sort_order: Number(mx?.sort_order ?? 0) + 10, wh_holder_id: cleanHolder(body.wh_holder_id), capacity: cleanCap(body.capacity) };
  const { data, error } = await admin.from("qc_shelves").insert(row).select("id").single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  await writeAuditFor(request, admin, { action: "create", entityType: "qc_shelves", entityId: data?.id ?? null, metadata: { label: name, ...row } });
  return NextResponse.json({ error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.move"); if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const id = String(body.id ?? "");
  if (!id) return NextResponse.json({ error: "missing id" }, { status: 400 });
  const patch: Record<string, unknown> = {};
  if ("name" in body) patch.name = String(body.name ?? "").trim();
  if ("kind" in body) patch.kind = cleanKind(body.kind);
  if ("wh_holder_id" in body) patch.wh_holder_id = cleanHolder(body.wh_holder_id);
  if ("capacity" in body) patch.capacity = cleanCap(body.capacity);
  if (patch.name === "") return NextResponse.json({ error: "ใส่ชื่อชั้นก่อน" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: before } = await admin.from("qc_shelves").select(COLS).eq("id", id).maybeSingle();
  const { error } = await admin.from("qc_shelves").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  const changes = auditDiff(before as Record<string, unknown> | null, patch);
  if (changes.length) await writeAuditFor(request, admin, { action: "update", entityType: "qc_shelves", entityId: id, metadata: { label: String(before?.name ?? patch.name ?? ""), changes } });
  return NextResponse.json({ error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.move"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const admin = supabaseAdmin();
  const { count } = await admin.from("qc_warehouse_items").select("id", { count: "exact", head: true }).eq("shelf_id", id);
  if ((count ?? 0) > 0) return NextResponse.json({ error: "ย้ายของออกจากชั้นนี้ก่อนถึงจะลบได้" }, { status: 400 });
  const { data: before } = await admin.from("qc_shelves").select(COLS).eq("id", id).maybeSingle();
  const { error } = await admin.from("qc_shelves").delete().eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  await writeAuditFor(request, admin, { action: "delete", entityType: "qc_shelves", entityId: id, metadata: { label: String(before?.name ?? ""), before } });
  return NextResponse.json({ error: null });
}
