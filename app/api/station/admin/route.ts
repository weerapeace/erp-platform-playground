/**
 * จัดการเครื่อง "จุดจ่ายงาน" — /api/station/admin (สิทธิ์ production.piecework)
 *   GET → รายชื่อเครื่อง · POST { name } → สร้าง + คืนลิงก์ (โทเคนโชว์ครั้งเดียว)
 *   PATCH { id, name? , revoke?: boolean, restore?: boolean } → เปลี่ยนชื่อ / ยกเลิก / เปิดใช้คืน · DELETE ?id= → ลบ (เก็บไว้ deleted_at)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { absoluteUrl } from "@/lib/app-url";
import { STATION_COLS, hashStationToken, newStationToken } from "@/lib/dispatch-station-server";

export const dynamic = "force-dynamic";
const PERM = "production.piecework";
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

async function actorOf(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return { actorId: user?.id ?? null, actorName: user?.email ?? null };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("erp_dispatch_stations").select(STATION_COLS).is("deleted_at", null).order("created_at");
  if (error) return NextResponse.json({ data: [], error: "โหลดรายชื่อเครื่องไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const b = await request.json().catch(() => ({})) as { name?: string; id?: string; rotate?: boolean };
  const admin = supabaseAdmin(); const actor = await actorOf(request);
  const token = newStationToken();
  // rotate = ออกลิงก์ใหม่ให้เครื่องเดิม (ลิงก์เก่าใช้ไม่ได้)
  if (b.rotate && isUuid(b.id)) {
    const { error } = await admin.from("erp_dispatch_stations").update({ token_hash: hashStationToken(token), token_hint: token.slice(-4), revoked_at: null }).eq("id", b.id);
    if (error) return NextResponse.json({ error: "ออกลิงก์ใหม่ไม่สำเร็จ" }, { status: 400 });
    await writeAudit(admin, { action: "setting_change", entityType: "erp_dispatch_stations", entityId: b.id, ...actor, metadata: { rotate: true } });
    return NextResponse.json({ data: { id: b.id, url: absoluteUrl(`/station?k=${token}`) }, error: null });
  }
  const name = String(b.name ?? "").trim().slice(0, 80);
  if (!name) return NextResponse.json({ error: "ตั้งชื่อเครื่องก่อน เช่น แท็บเล็ตหน้าห้องเย็บ" }, { status: 400 });
  const { data, error } = await admin.from("erp_dispatch_stations").insert({ name, token_hash: hashStationToken(token), token_hint: token.slice(-4), created_by: actor.actorId }).select(STATION_COLS).single();
  if (error) return NextResponse.json({ error: "สร้างเครื่องไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "create", entityType: "erp_dispatch_stations", entityId: String(data.id), ...actor, metadata: { name } });
  return NextResponse.json({ data: { ...data, url: absoluteUrl(`/station?k=${token}`) }, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const b = await request.json().catch(() => ({})) as { id?: string; name?: string; revoke?: boolean; restore?: boolean };
  if (!isUuid(b.id)) return NextResponse.json({ error: "ไม่พบเครื่อง" }, { status: 400 });
  const admin = supabaseAdmin(); const actor = await actorOf(request);
  const { data: cur } = await admin.from("erp_dispatch_stations").select(STATION_COLS).eq("id", b.id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบเครื่อง" }, { status: 404 });
  const patch: Record<string, unknown> = {};
  if (typeof b.name === "string" && b.name.trim()) patch.name = b.name.trim().slice(0, 80);
  if (b.revoke) patch.revoked_at = new Date().toISOString();
  if (b.restore) { patch.revoked_at = null; patch.deleted_at = null; }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "ไม่มีอะไรเปลี่ยน" }, { status: 400 });
  const { error } = await admin.from("erp_dispatch_stations").update(patch).eq("id", b.id);
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "setting_change", entityType: "erp_dispatch_stations", entityId: b.id, ...actor, metadata: { changes: auditDiff(cur as Record<string, unknown>, patch) } });
  return NextResponse.json({ data: { ok: true }, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบเครื่อง" }, { status: 400 });
  const admin = supabaseAdmin(); const actor = await actorOf(request);
  const now = new Date().toISOString();
  const { error } = await admin.from("erp_dispatch_stations").update({ deleted_at: now, revoked_at: now }).eq("id", id);
  if (error) return NextResponse.json({ error: "ลบไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "delete", entityType: "erp_dispatch_stations", entityId: id, ...actor, metadata: { soft: true } });
  return NextResponse.json({ data: { ok: true }, error: null });
}
