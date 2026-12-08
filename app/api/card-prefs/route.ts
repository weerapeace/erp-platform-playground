/**
 * ตัวตั้งค่าการ์ดต่อผู้ใช้ (ของกลาง lib/card-prefs · components/card-prefs) — ตาราง card_prefs
 *   GET ?scope=cashflow_board          → { data: { prefs } }        (ค่าของคนที่ล็อกอินเท่านั้น)
 *   PUT { scope, prefs }               → บันทึกทับ · audit card_prefs.save (changes: auditDiff ค่าเดิม→ค่าใหม่)
 * สิทธิ์ตาม scope (CARD_PREF_SCOPES) — scope ที่ไม่รู้จัก = 400
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { CARD_PREF_SCOPES, cleanCardPrefs, flattenCardPrefs } from "@/lib/card-prefs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function userId(request: NextRequest): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.id ?? null; }
  catch { return null; }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const scope = new URL(request.url).searchParams.get("scope") ?? "";
  const def = CARD_PREF_SCOPES[scope];
  if (!def) return NextResponse.json({ data: null, error: "ไม่รู้จักหน้านี้" }, { status: 400 });
  const denied = await guardApi(request, def.permission); if (denied) return denied;
  const uid = await userId(request);
  if (!uid) return NextResponse.json({ data: null, error: "ต้องล็อกอินก่อน" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("card_prefs").select("prefs, updated_at").eq("user_id", uid).eq("scope", scope).maybeSingle();
  if (error) return NextResponse.json({ data: null, error: "โหลดค่าการ์ดไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ data: { prefs: cleanCardPrefs((data as { prefs?: unknown } | null)?.prefs), updatedAt: (data as { updated_at?: string } | null)?.updated_at ?? null }, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  let body: { scope?: string; prefs?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const scope = String(body.scope ?? "");
  const def = CARD_PREF_SCOPES[scope];
  if (!def) return NextResponse.json({ error: "ไม่รู้จักหน้านี้" }, { status: 400 });
  const denied = await guardApi(request, def.permission); if (denied) return denied;
  const uid = await userId(request);
  if (!uid) return NextResponse.json({ error: "ต้องล็อกอินก่อน" }, { status: 401 });

  const admin = supabaseAdmin();
  const prefs = cleanCardPrefs(body.prefs);
  const { data: beforeRow } = await admin.from("card_prefs").select("prefs").eq("user_id", uid).eq("scope", scope).maybeSingle();
  const before = cleanCardPrefs((beforeRow as { prefs?: unknown } | null)?.prefs);
  const { error } = await admin.from("card_prefs")
    .upsert({ user_id: uid, scope, prefs, updated_at: new Date().toISOString() }, { onConflict: "user_id,scope" });
  if (error) return NextResponse.json({ error: "บันทึกค่าการ์ดไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });

  // ช่องที่หายไป (รีเซ็ต) ใส่เป็น null ให้ประวัติเห็นว่า "ค่าเดิม → ล้าง"
  const fb = flattenCardPrefs(before), fa = flattenCardPrefs(prefs);
  for (const k of Object.keys(fb)) if (!(k in fa)) fa[k] = null;
  await writeAuditFor(request, admin, {
    action: "card_prefs.save", entityType: "card_prefs", entityId: null,
    metadata: { scope, scopeLabel: def.label, changes: auditDiff(fb, fa) },
  });
  return NextResponse.json({ data: { prefs, previous: before }, error: null });
}
