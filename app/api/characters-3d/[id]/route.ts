/**
 * 🧍 ตัวละคร 3D — ลุคเดียว
 * PATCH  /api/characters-3d/<id>  → { name?, look?, thumb?, base_version?, is_active? }
 *          ส่ง look = บันทึกทับ (base_version ไม่ตรงของล่าสุด = มีคนบันทึกแทรก → 409 ไม่ทับ) · is_active:false = ถังขยะ · true = กู้คืน
 * DELETE /api/characters-3d/<id>?hard=1 → ลบถาวร (เฉพาะของในถังขยะ · เก็บสำเนาไว้ใน audit)
 * สิทธิ์ characters3d.edit · audit ทุกการเขียน (ลุคก่อนแก้เก็บไว้ใน audit → เอากลับได้)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { CHARACTERS_3D_EDIT, cleanLook, cleanLookName, cleanThumb, lookDiffCount } from "@/lib/characters-3d";
import { bad, LOOK_COLS, lookRow, UUID } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };
async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from("character3d_looks").select(LOOK_COLS).eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, CHARACTERS_3D_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบตัวละครนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) { const n = cleanLookName(body.name); if (!n) return bad("ตั้งชื่อก่อน"); patch.name = n; }
  const now = new Date().toISOString();
  if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
  const actor = await requestActor(supabaseFromRequest(request));
  const out: Record<string, unknown> = { ...patch, updated_at: now, updated_by: actor.name };
  if (patch.is_active !== undefined) out.deleted_at = patch.is_active ? null : now;

  const cur = Number(before.version ?? 0);
  let changed: { fields: number; before: unknown } | null = null;
  if (body.look !== undefined) {
    const look = cleanLook(body.look);
    if (!look) return bad("ข้อมูลตัวละครไม่ถูกต้อง");
    if (body.base_version !== cur) return bad("ตัวนี้ถูกบันทึกจากอีกหน้าจอแล้ว ใช้ \"บันทึกเป็นตัวใหม่\" เพื่อไม่ให้ทับกัน", 409);
    const old = cleanLook(before.look) ?? {};
    changed = { fields: lookDiffCount(old, look), before: old };
    out.look = look; out.version = cur + 1;
    const th = cleanThumb(body.thumb); if (th) out.thumb = th;
  }
  if (!Object.keys(patch).length && !changed) return bad("ไม่มีอะไรให้แก้");

  let q = supabaseAdmin().from("character3d_looks").update(out).eq("id", before.id as string);
  if (changed) q = q.eq("version", cur);   // กันบันทึกชนกัน
  const { data, error } = await q.select(LOOK_COLS).maybeSingle();
  if (error) return bad(friendlyDbError(error.message));
  if (!data) return bad("ตัวนี้ถูกบันทึกจากอีกหน้าจอแล้ว ใช้ \"บันทึกเป็นตัวใหม่\" เพื่อไม่ให้ทับกัน", 409);
  const action = patch.is_active === true && before.is_active === false ? "restore" : patch.is_active === false && before.is_active ? "archive" : "update";
  await writeAuditFor(request, supabaseAdmin(), {
    action, entityType: "character3d_looks", entityId: before.id as string,
    metadata: { name: data.name, ...auditChangeMeta(before, patch), ...(changed ? { version: cur + 1, changed_fields: changed.fields, look_before: changed.before } : {}) },
  });
  return NextResponse.json({ data: lookRow(data as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, CHARACTERS_3D_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบตัวละครนี้", 404);
  if (new URL(request.url).searchParams.get("hard") !== "1" || before.is_active) return bad("ลบถาวรได้เฉพาะตัวที่อยู่ในถังขยะ", 409);
  const admin = supabaseAdmin();
  const { error } = await admin.from("character3d_looks").delete().eq("id", before.id as string);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, {
    action: "delete", entityType: "character3d_looks", entityId: before.id as string,
    metadata: { hard: true, name: before.name, snapshot: { name: before.name, character: before.character_key, look: before.look } },
  });
  return NextResponse.json({ id: before.id, error: null });
}
