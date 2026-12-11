/**
 * คลังโมเดล 3D กลาง (รอบ 1 · 2026-12-11)
 * GET  /api/models3d            → โมเดลที่ใช้งาน + ใช้ที่ไหน · ?trash=1 = ในถังขยะ
 * POST /api/models3d            → { models: [{ name, name_en?, category, model_ref, thumb_ref?, w, d, h, size_bytes?, tris?, set_id?, set_label?, source_file? }] } (สูงสุด 60)
 * สิทธิ์ ดู models3d.view · อัป models3d.upload · ราคา shop_planner.view/edit · audit ทุกการเขียน · กติกา lib/models3d.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { cleanModel3d, M3D_COLS, M3D_TABLE, M3D_UPLOAD, M3D_VIEW } from "@/lib/models3d";
import { bad, priceAccess, stripPrice, usesOf } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, M3D_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const admin = supabaseAdmin();
  let q = admin.from(M3D_TABLE).select(M3D_COLS).order("updated_at", { ascending: false }).limit(1000);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const [{ data, error }, price] = await Promise.all([q, priceAccess(request)]);
  if (error) return bad("โหลดคลังโมเดลไม่ได้ ลองใหม่อีกครั้ง", 500);
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const uses = await usesOf(admin, rows.map((r) => String(r.model_ref)));
  return NextResponse.json({ data: rows.map((r) => ({ ...stripPrice(r, price.view), uses: uses.get(String(r.model_ref)) ?? [] })), canPrice: price.view, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, M3D_UPLOAD); if (denied) return denied;
  let body: { models?: unknown };
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const list = Array.isArray(body.models) ? body.models : [];
  if (!list.length) return bad("ไม่มีโมเดลที่จะบันทึก");
  if (list.length > 60) return bad("บันทึกได้ครั้งละไม่เกิน 60 โมเดล");
  const price = await priceAccess(request);
  const actor = await requestActor(supabaseFromRequest(request));
  const rows: Record<string, unknown>[] = [];
  for (const raw of list) {
    const c = cleanModel3d((raw ?? {}) as Record<string, unknown>, false, price.edit);
    if (!c.ok) return bad(c.error);
    rows.push({ ...c.patch, created_by: actor.name, updated_by: actor.name });
  }
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(M3D_TABLE).insert(rows).select(M3D_COLS);
  if (error || !data) return bad("บันทึกโมเดลไม่ได้ ลองใหม่อีกครั้ง", 500);
  const saved = data as unknown as Record<string, unknown>[];
  await Promise.all(saved.map((m) => writeAuditFor(request, admin, { action: "create", entityType: M3D_TABLE, entityId: String(m.id), metadata: { name: m.name, category: m.category, set: m.set_label ?? null } })));
  return NextResponse.json({ data: saved.map((r) => ({ ...stripPrice(r, price.view), uses: [] })), error: null });
}
