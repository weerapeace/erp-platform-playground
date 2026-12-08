/**
 * สี/ไอคอน/แบบแสดงผลต่อประเภท ของตารางต้องจ่าย/ต้องรับ (หน้ากระแสเงินสด) — ต่อผู้ใช้ · ตาราง cashflow_type_style
 *   GET               → { data: { styles } }                      (cashflow.view · ของคนที่ล็อกอินเท่านั้น)
 *   PUT { styles }    → แทนที่ทั้งชุดของฉัน ({} = คืนค่าเดิมทั้งหมด) · audit cashflow.type_style_save (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { cleanTypeStyleMap, flattenTypeStyle, type TypeStyleMap } from "@/lib/cashflow-type-style";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;

async function userId(request: NextRequest): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.id ?? null; }
  catch { return null; }
}

async function readMine(admin: Admin, uid: string): Promise<TypeStyleMap | null> {
  const { data, error } = await admin.from("cashflow_type_style").select("type_key, color, icon, mode").eq("user_id", uid);
  if (error) return null;
  const raw: Record<string, unknown> = {};
  for (const r of (data ?? []) as { type_key: string; color: string | null; icon: string | null; mode: string | null }[]) {
    raw[r.type_key] = { color: r.color ?? undefined, icon: r.icon ?? undefined, mode: r.mode ?? undefined };
  }
  return cleanTypeStyleMap(raw);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const uid = await userId(request);
  if (!uid) return NextResponse.json({ data: null, error: "ต้องล็อกอินก่อน" }, { status: 401 });
  const styles = await readMine(supabaseAdmin(), uid);
  if (!styles) return NextResponse.json({ data: null, error: "โหลดสีประเภทไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ data: { styles }, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const uid = await userId(request);
  if (!uid) return NextResponse.json({ error: "ต้องล็อกอินก่อน" }, { status: 401 });
  let body: { styles?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const next = cleanTypeStyleMap(body.styles);
  const admin = supabaseAdmin();
  const before = (await readMine(admin, uid)) ?? {};

  const now = new Date().toISOString();
  const rows = Object.entries(next).map(([type_key, v]) => ({ user_id: uid, type_key, color: v.color ?? null, icon: v.icon ?? null, mode: v.mode ?? null, updated_at: now }));
  const drop = Object.keys(before).filter((k) => !next[k]);
  if (rows.length) {
    const { error } = await admin.from("cashflow_type_style").upsert(rows, { onConflict: "user_id,type_key" });
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  if (drop.length) {
    // ค่าตกแต่งส่วนตัว (ไม่ใช่ข้อมูลธุรกิจ) — คืนค่าเดิม = ลบแถวของตัวเอง · ค่าเดิมอยู่ใน audit + ปุ่มย้อนกลับ
    const { error } = await admin.from("cashflow_type_style").delete().eq("user_id", uid).in("type_key", drop);
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  const fb = flattenTypeStyle(before), fa = flattenTypeStyle(next);
  for (const k of Object.keys(fb)) if (!(k in fa)) fa[k] = null;
  await writeAuditFor(request, admin, {
    action: "cashflow.type_style_save", entityType: "cashflow_type_style", entityId: null,
    metadata: { changes: auditDiff(fb, fa) },
  });
  return NextResponse.json({ data: { styles: next, previous: before }, error: null });
}
