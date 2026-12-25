/**
 * 🎀 ตัวละครขยับได้ — รายการ / สร้างตัวละครใหม่
 * GET  /api/mascot-studio        → { data: ตัวละครทั้งหมด (ใช้งาน + ถังขยะ · doc เล็ก ส่งมาเลย) }
 * POST /api/mascot-studio        → { id?, name, name_en?, note?, doc | copy_of } สร้าง (id = จองจากหน้าจอเพราะอัปภาพก่อน · copy_of = ทำสำเนา) · บันทึกเป็นเวอร์ชัน 1
 * สิทธิ์ view: mascot.view · เขียน: mascot.edit · audit ทุกการเขียน · ตรรกะ lib/mascot/rig
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { MASCOT_EDIT, MASCOT_VIEW, type MascotDoc } from "@/lib/mascot/rig";
import { bad, cleanMeta, COLS, readDoc, UUID } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, MASCOT_VIEW); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("mascot_characters").select(COLS)
    .order("updated_at", { ascending: false }).limit(1000);
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, MASCOT_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanMeta(body, false);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();

  let doc: MascotDoc | null = null;
  let copyFrom: string | null = null;
  if (typeof body.copy_of === "string" && UUID.test(body.copy_of)) {
    const { data: src } = await admin.from("mascot_characters").select("id, name, doc").eq("id", body.copy_of).maybeSingle();
    if (!src) return bad("ไม่พบตัวละครต้นฉบับ", 404);
    const c = readDoc(src.doc);
    if (c.ok) doc = { ...c.doc, pub: null }; // สำเนา = ตัวใหม่ ยังไม่เคยส่งขึ้นเว็บ
    copyFrom = src.name as string;
  } else if (body.doc !== undefined) {
    const c = readDoc(body.doc);
    if (!c.ok) return bad(c.error);
    doc = { ...c.doc, pub: null };
  }

  if (!doc) return bad("ยังไม่มีภาพตัวละคร");

  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("mascot_characters").insert({
    ...(typeof body.id === "string" && UUID.test(body.id) ? { id: body.id.toLowerCase() } : {}), name: meta.patch.name, name_en: meta.patch.name_en ?? null, note: meta.patch.note ?? null, doc, version: 1, created_by: actor.name, updated_by: actor.name,
  }).select(COLS).single();
  if (error) return bad(friendlyDbError(error.message));
  await admin.from("mascot_character_versions").insert({
    character_id: data.id, version: 1, label: copyFrom ? `สำเนาจาก ${copyFrom}` : "สร้าง", doc, created_by: actor.name,
  });
  await writeAuditFor(request, admin, {
    action: "create", entityType: "mascot_characters", entityId: data.id,
    metadata: { name: data.name, builtin: doc.builtin, ...(copyFrom ? { copy_of: copyFrom } : {}) },
  });
  return NextResponse.json({ data: data, error: null });
}
