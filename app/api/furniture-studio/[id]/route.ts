/**
 * 🪑 Furniture Studio — แบบเดียว
 * GET    /api/furniture-studio/<id>   → { data: แบบเต็ม + versions (มี doc ของแต่ละเวอร์ชัน · สูงสุด 50 ล่าสุด) }
 * PATCH  /api/furniture-studio/<id>   → { doc?, label?, base_version?, name?, note?, is_active? }
 *          ส่ง doc = บันทึกแบบ → เวอร์ชันใหม่ (base_version ไม่ตรงของล่าสุด = มีคนบันทึกแทรก → 409 ไม่ทับ)
 *          is_active:false = ย้ายถังขยะ · true = กู้คืน
 * DELETE /api/furniture-studio/<id>   → ย้ายเข้าถังขยะ · ?hard=1 = ลบถาวร (เฉพาะของในถังขยะ · เก็บสำเนาไว้ใน audit)
 * สิทธิ์ view / edit · audit ทุกการเขียน (changes: จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { cleanDoc, docDiffText, FURNITURE_STUDIO_EDIT, FURNITURE_STUDIO_VIEW, type FurnDoc } from "@/lib/furniture-studio";
import { bad, cleanMeta, DESIGN_COLS, designRow, readDoc, UUID } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from("furniture_designs").select(DESIGN_COLS).eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, FURNITURE_STUDIO_VIEW); if (denied) return denied;
  const row = await load(ctx);
  if (!row) return bad("ไม่พบแบบนี้", 404);
  const { data: versions } = await supabaseAdmin().from("furniture_design_versions").select("id, version, label, doc, created_by, created_at")
    .eq("design_id", row.id as string).order("version", { ascending: false }).limit(50);
  return NextResponse.json({ data: { ...designRow(row), versions: (versions ?? []).map((v) => ({ ...v, doc: cleanDoc(v.doc) })) }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, FURNITURE_STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบแบบนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanMeta(body, true);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const out: Record<string, unknown> = { ...meta.patch, updated_at: now, updated_by: actor.name };
  if (meta.patch.is_active === true) out.deleted_at = null;
  if (meta.patch.is_active === false) out.deleted_at = now;

  let diff: string[] | null = null;
  let newVersion: number | null = null;
  let newDoc: FurnDoc | null = null;
  if (body.doc !== undefined) {
    const c = readDoc(body.doc);
    if (!c.ok) return bad(c.error);
    const cur = Number(before.version ?? 0);
    if (typeof body.base_version === "number" && body.base_version !== cur) {
      return bad(`มีคนบันทึกแบบนี้แทรก (เวอร์ชัน ${cur}) — เปิดแบบใหม่เพื่อดูของล่าสุดก่อน งานของคุณยังอยู่ในหน้าจอ`, 409);
    }
    newDoc = c.doc;
    diff = docDiffText(cleanDoc(before.doc), newDoc);
    newVersion = cur + 1;
    out.doc = newDoc;
    out.kind = newDoc.kind;
    out.version = newVersion;
  }
  const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 120) : null;

  let q = admin.from("furniture_designs").update(out).eq("id", before.id as string);
  if (newVersion !== null) q = q.eq("version", Number(before.version ?? 0));   // กันบันทึกชนกัน
  const { data, error } = await q.select(DESIGN_COLS).maybeSingle();
  if (error) return bad(friendlyDbError(error.message));
  if (!data) return bad("มีคนบันทึกแบบนี้แทรก — เปิดแบบใหม่เพื่อดูของล่าสุดก่อน", 409);
  if (newVersion !== null && newDoc) {
    await admin.from("furniture_design_versions").insert({ design_id: before.id, version: newVersion, label, doc: newDoc, created_by: actor.name });
  }

  const action = meta.patch.is_active === true && before.is_active === false ? "restore"
    : meta.patch.is_active === false && before.is_active ? "archive" : "update";
  await writeAuditFor(request, admin, {
    action, entityType: "furniture_designs", entityId: before.id as string,
    metadata: { name: data.name, ...auditChangeMeta(before, meta.patch), ...(diff ? { version: newVersion, doc_changes: diff, label } : {}) },
  });
  return NextResponse.json({ data: designRow(data as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, FURNITURE_STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบแบบนี้", 404);
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  const admin = supabaseAdmin();
  const name = before.name as string;
  if (hard) {
    if (before.is_active) return bad("ลบถาวรได้เฉพาะแบบที่อยู่ในถังขยะ — ย้ายเข้าถังขยะก่อน", 409);
    const { error } = await admin.from("furniture_designs").delete().eq("id", before.id as string);
    if (error) return bad(friendlyDbError(error.message));
    await writeAuditFor(request, admin, { action: "delete", entityType: "furniture_designs", entityId: before.id as string, metadata: { hard: true, name, snapshot: { name, note: before.note, version: before.version, doc: before.doc } } });
    return NextResponse.json({ id: before.id, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from("furniture_designs").update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", before.id as string);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action: "archive", entityType: "furniture_designs", entityId: before.id as string, metadata: { hard: false, name } });
  return NextResponse.json({ id: before.id, error: null });
}
