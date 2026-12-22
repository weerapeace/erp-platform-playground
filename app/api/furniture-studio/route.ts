/**
 * 🪑 Furniture Studio — รายการแบบ / สร้างแบบใหม่
 * GET  /api/furniture-studio        → { data: แบบทั้งหมด (ใช้งาน + ถังขยะ · doc เล็ก ส่งมาเลย) }
 * POST /api/furniture-studio        → { name, note?, doc?, copy_of? } สร้างแบบ (copy_of = ทำสำเนา) · บันทึกเป็นเวอร์ชัน 1
 * สิทธิ์ view: furniture_studio.view · เขียน: furniture_studio.edit · audit ทุกการเขียน · สูตร lib/furniture-studio
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { defaultDoc, FURNITURE_STUDIO_EDIT, FURNITURE_STUDIO_VIEW, type FurnDoc } from "@/lib/furniture-studio";
import { bad, cleanMeta, DESIGN_COLS, designRow, readDoc, UUID } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, FURNITURE_STUDIO_VIEW); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("furniture_designs").select(DESIGN_COLS)
    .order("updated_at", { ascending: false }).limit(1000);
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({ data: (data ?? []).map((r) => designRow(r as Record<string, unknown>)), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, FURNITURE_STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanMeta(body, false);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();

  let doc: FurnDoc = defaultDoc("cabinet");
  let copyFrom: string | null = null;
  if (typeof body.copy_of === "string" && UUID.test(body.copy_of)) {
    const { data: src } = await admin.from("furniture_designs").select("id, name, doc").eq("id", body.copy_of).maybeSingle();
    if (!src) return bad("ไม่พบแบบต้นฉบับ", 404);
    const c = readDoc(src.doc);
    if (c.ok) doc = c.doc;
    copyFrom = src.name as string;
  } else if (body.doc !== undefined) {
    const c = readDoc(body.doc);
    if (!c.ok) return bad(c.error);
    doc = c.doc;
  }

  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("furniture_designs").insert({
    name: meta.patch.name, note: meta.patch.note ?? null, kind: doc.kind, doc, version: 1, created_by: actor.name, updated_by: actor.name,
  }).select(DESIGN_COLS).single();
  if (error) return bad(friendlyDbError(error.message));
  await admin.from("furniture_design_versions").insert({
    design_id: data.id, version: 1, label: copyFrom ? `สำเนาจาก ${copyFrom}` : "สร้างแบบ", doc, created_by: actor.name,
  });
  await writeAuditFor(request, admin, {
    action: "create", entityType: "furniture_designs", entityId: data.id,
    metadata: { name: data.name, kind: doc.kind, ...(copyFrom ? { copy_of: copyFrom } : {}) },
  });
  return NextResponse.json({ data: designRow(data as Record<string, unknown>), error: null });
}
