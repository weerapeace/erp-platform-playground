/**
 * แบบซิปและแบบสายที่ทีมบันทึกไว้ใช้ซ้ำ (หน้าแกะแพทเทิร์น)
 *   GET ?kind=zip|strap → { data: [{ id, kind, name, name_en, config }], ready } · ready=false = ยังไม่มีตาราง (หน้าจอซ่อนแท็บ)
 *   POST { kind, name, name_en, config } → เพิ่มแบบ
 *   สิทธิ์: ดู pattern_studio.view · เพิ่ม/แก้/ลบ pattern_studio.edit · audit pattern_own_part_* · ตาราง pattern_own_parts (RLS deny-all → service role)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { cleanOwn, type OwnKind } from "@/lib/bag-reverse-library";
import { PROJECT_PERM, loadProjectActor } from "@/lib/pattern-project-server";

export const dynamic = "force-dynamic";

const COLS = "id, kind, name, name_en, config", kindOf = (v: unknown): OwnKind | null => (v === "zip" || v === "strap" ? v : null);
const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PROJECT_PERM.view); if (denied) return denied;
  const kind = kindOf(new URL(request.url).searchParams.get("kind")); if (!kind) return NextResponse.json({ data: [], error: "ระบุชนิดก่อน" }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("pattern_own_parts").select(COLS).eq("kind", kind).eq("is_active", true).order("sort_order").order("created_at").limit(300);
  if (error) { if (error.code === "42P01" || error.code === "PGRST205") return NextResponse.json({ data: [], ready: false, error: null }); return NextResponse.json({ data: [], error: "โหลดแบบของเราไม่สำเร็จ" }, { status: 500 }); }
  const list = (data ?? []).flatMap((r) => { const config = cleanOwn(kind, r.config); return config ? [{ id: String(r.id), kind, name: String(r.name), name_en: (r.name_en as string | null) ?? "", config }] : []; });
  return NextResponse.json({ data: list, ready: true, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PROJECT_PERM.edit); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null, kind = kindOf(body?.kind), name = text(body?.name), config = kind ? cleanOwn(kind, body?.config) : null;
  if (!kind || !config) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  if (!name) return NextResponse.json({ error: "ตั้งชื่อก่อน" }, { status: 400 });
  const admin = supabaseAdmin(), who = await loadProjectActor(request, admin), name_en = text(body?.name_en) || null;
  const { data, error } = await admin.from("pattern_own_parts").insert({ kind, name, name_en, config, created_by: who.userId, updated_by: who.userId }).select("id").single();
  if (error) return NextResponse.json({ error: "บันทึกแบบไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "pattern_own_part_create", entityType: "pattern_own_part", entityId: String(data.id), actorId: who.userId, actorName: who.name, metadata: { kind, name, name_en, config } });
  return NextResponse.json({ data: { id: String(data.id), kind, name, name_en: name_en ?? "", config }, error: null });
}
