/**
 * /api/puppet — สตูดิโอขยับรูปวาด · ตาราง erp_puppet_projects (docs/puppet2d.md)
 *   GET  ?trash=1 → รายการ (ไม่ส่ง doc) — tasks.view
 *   GET  ?pub=1 → ตัวที่ส่งขึ้นเว็บร้านแล้ว [{ name, ref }] (ช่องเลือกตัวละครในหน้าจัดการเว็บ) — tasks.view
 *   POST { id, name, doc, images, thumb } → สร้าง (id = uuid จากหน้าเว็บ) — tasks.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { PUPPETS, PUPPET_LIST, cleanPuppet, isUuid, puppetAudit } from "@/lib/puppet2d/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  if (request.nextUrl.searchParams.get("pub") === "1") {
    const { data, error } = await supabaseAdmin().from(PUPPETS).select("name, ref:doc->pub->>ref").is("deleted_at", null).not("doc->pub->>ref", "is", null).order("updated_at", { ascending: false }).limit(300);
    return error ? bad("โหลดรายการตัวละครไม่สำเร็จ กรุณาลองใหม่", 500) : NextResponse.json({ data: data ?? [], error: null });
  }
  let q = supabaseAdmin().from(PUPPETS).select(PUPPET_LIST);
  q = request.nextUrl.searchParams.get("trash") === "1" ? q.not("deleted_at", "is", null).order("deleted_at", { ascending: false }) : q.is("deleted_at", null).order("updated_at", { ascending: false });
  const { data, error } = await q.limit(300);
  if (error) return bad("โหลดรายการตัวละครไม่สำเร็จ กรุณาลองใหม่", 500);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (!isUuid(b?.id)) return bad("ข้อมูลไม่ถูกต้อง");
  const { row, error } = cleanPuppet(b); if (!row) return bad(error!);
  const actor = await requestActor(supabaseFromRequest(request)), admin = supabaseAdmin();
  const { data, error: e } = await admin.from(PUPPETS).insert({ id: b.id, ...row, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name }).select("id, rev").single();
  if (e?.code === "23505") return bad("งานนี้ถูกบันทึกจากที่อื่นไปแล้ว", 409);
  if (e || !data) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "create", entityType: PUPPETS, entityId: data.id, metadata: puppetAudit(row) });
  return NextResponse.json({ data, error: null });
}
