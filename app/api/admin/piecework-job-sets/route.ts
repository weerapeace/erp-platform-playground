/**
 * ชุดงานเหมา (หลายขั้น สแกนบาร์โค้ดเดียว) — /api/admin/piecework-job-sets
 *   GET              → ทุกชุด (รวมที่เก็บแล้ว)
 *   POST { name, name_en?, job_ids }                 → สร้าง (รหัส PJS-xxx ต่อเลขอัตโนมัติ)
 *   PATCH { id, name?, name_en?, job_ids?, is_active? } → แก้ / เก็บ / คืนกลับ
 *   DELETE ?id=      → เก็บ (soft: is_active=false — บาร์โค้ดที่พิมพ์ไปแล้วสแกนไม่ติด แต่คืนกลับได้)
 * ของกลาง: guardApi (GET=products.view · เขียน=production.piecework) + audit (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { pwNextCode } from "@/lib/piecework-scan";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Row = Record<string, unknown>;
export type PieceworkJobSet = { id: string; code: string; name: string; name_en: string | null; job_ids: string[]; is_active: boolean; sort_order: number };
const COLS = "id, code, name, name_en, job_ids, is_active, sort_order";
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const toSet = (r: Row): PieceworkJobSet => ({ id: String(r.id), code: String(r.code), name: String(r.name ?? ""), name_en: (r.name_en as string) ?? null,
  job_ids: ((r.job_ids as string[]) ?? []).map(String), is_active: r.is_active !== false, sort_order: Number(r.sort_order) || 0 });
const cleanIds = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter(isUuid))].slice(0, 20);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from("piecework_job_sets").select(COLS).order("is_active", { ascending: false }).order("sort_order").order("code");
  if (error) return NextResponse.json({ data: [], error: "โหลดชุดงานไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ data: ((data ?? []) as Row[]).map(toSet), error: null });
}

async function actor(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return { actorId: user?.id ?? null, actorName: user?.email ?? null };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "production.piecework"); if (denied) return denied;
  const b = await request.json().catch(() => ({})) as { name?: string; name_en?: string; job_ids?: unknown };
  const name = String(b.name ?? "").trim().slice(0, 80), jobIds = cleanIds(b.job_ids);
  if (!name) return NextResponse.json({ error: "ตั้งชื่อชุดงานก่อน" }, { status: 400 });
  if (jobIds.length < 2) return NextResponse.json({ error: "ชุดงานต้องมีอย่างน้อย 2 งาน" }, { status: 400 });
  const admin = supabaseAdmin(), a = await actor(request);
  const { data: codes } = await admin.from("piecework_job_sets").select("code");
  const code = pwNextCode(((codes ?? []) as Row[]).map((r) => String(r.code)), "PJS");
  const { data, error } = await admin.from("piecework_job_sets").insert({ code, name, name_en: String(b.name_en ?? "").trim() || null, job_ids: jobIds, created_by: a.actorId }).select(COLS).single();
  if (error) return NextResponse.json({ error: "บันทึกชุดงานไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "create", entityType: "piecework_job_set", entityId: String(data.id), ...a, metadata: { code, name, job_ids: jobIds } });
  return NextResponse.json({ data: toSet(data as Row), error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "production.piecework"); if (denied) return denied;
  const b = await request.json().catch(() => ({})) as { id?: string; name?: string; name_en?: string; job_ids?: unknown; is_active?: boolean };
  if (!isUuid(b.id)) return NextResponse.json({ error: "ต้องระบุชุดงาน" }, { status: 400 });
  const admin = supabaseAdmin(), a = await actor(request);
  const { data: cur } = await admin.from("piecework_job_sets").select(COLS).eq("id", b.id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบชุดงานนี้" }, { status: 404 });
  const patch: Row = { updated_at: new Date().toISOString() };
  if (typeof b.name === "string") { const n = b.name.trim().slice(0, 80); if (!n) return NextResponse.json({ error: "ชื่อชุดงานห้ามว่าง" }, { status: 400 }); patch.name = n; }
  if (typeof b.name_en === "string") patch.name_en = b.name_en.trim() || null;
  if (b.job_ids !== undefined) { const ids = cleanIds(b.job_ids); if (ids.length < 2) return NextResponse.json({ error: "ชุดงานต้องมีอย่างน้อย 2 งาน" }, { status: 400 }); patch.job_ids = ids; }
  if (typeof b.is_active === "boolean") patch.is_active = b.is_active;
  const { data, error } = await admin.from("piecework_job_sets").update(patch).eq("id", b.id).select(COLS).single();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "update", entityType: "piecework_job_set", entityId: b.id, ...a, metadata: { changes: auditDiff(cur as Row, patch) } });
  return NextResponse.json({ data: toSet(data as Row), error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "production.piecework"); if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "ต้องระบุชุดงาน" }, { status: 400 });
  const admin = supabaseAdmin(), a = await actor(request);
  const { error } = await admin.from("piecework_job_sets").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: "เก็บชุดงานไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "archive", entityType: "piecework_job_set", entityId: id, ...a, metadata: { changes: [{ field: "is_active", old: true, new: false }] } });
  return NextResponse.json({ ok: true, error: null });
}
