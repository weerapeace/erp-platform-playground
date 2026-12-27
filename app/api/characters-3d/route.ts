/**
 * 🧍 ตัวละคร 3D — ลุคที่บันทึกไว้
 * GET  /api/characters-3d  → { data: ลุคทั้งหมด (ใช้งาน + ถังขยะ) }
 * POST /api/characters-3d  → { character_key, name, look, thumb? } หรือ { copy_of, name } (ทำสำเนา)
 * สิทธิ์ ดู: characters3d.view · เขียน: characters3d.edit · audit ทุกการเขียน · กติกา lib/characters-3d
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { CHARACTERS_3D_EDIT, CHARACTERS_3D_VIEW, characterOf, cleanLook, cleanLookName, cleanThumb } from "@/lib/characters-3d";
import { bad, LOOK_COLS, lookRow, UUID } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, CHARACTERS_3D_VIEW); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("character3d_looks").select(LOOK_COLS).order("updated_at", { ascending: false }).limit(300);
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({ data: (data ?? []).map((r) => lookRow(r as Record<string, unknown>)), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, CHARACTERS_3D_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const name = cleanLookName(body.name);
  if (!name) return bad("ตั้งชื่อก่อน");
  const admin = supabaseAdmin();
  let from: { character_key: string; look: unknown; thumb: string | null } | null = null, copyOf: string | null = null;
  if (body.copy_of !== undefined) {
    if (typeof body.copy_of !== "string" || !UUID.test(body.copy_of)) return bad("ไม่พบตัวต้นฉบับ", 404);
    const { data: src } = await admin.from("character3d_looks").select("name, character_key, look, thumb").eq("id", body.copy_of).maybeSingle();
    if (!src) return bad("ไม่พบตัวต้นฉบับ", 404);
    from = { character_key: src.character_key as string, look: src.look, thumb: src.thumb as string | null };
    copyOf = src.name as string;
  } else {
    const c = characterOf(body.character_key);
    if (!c) return bad("ไม่รู้จักตัวละครนี้");
    from = { character_key: c.key, look: body.look, thumb: cleanThumb(body.thumb) };
  }
  const look = cleanLook(from.look);
  if (!look) return bad("ข้อมูลตัวละครไม่ถูกต้อง");
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("character3d_looks").insert({
    character_key: from.character_key, name, look, thumb: from.thumb, version: 1, created_by: actor.name, updated_by: actor.name,
  }).select(LOOK_COLS).single();
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, {
    action: "create", entityType: "character3d_looks", entityId: data.id,
    metadata: { name, character: from.character_key, ...(copyOf ? { copy_of: copyOf } : {}) },
  });
  return NextResponse.json({ data: lookRow(data as Record<string, unknown>), error: null });
}
