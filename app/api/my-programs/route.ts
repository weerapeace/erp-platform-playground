/**
 * /api/my-programs — "โปรแกรมของฉัน" (ทุกคนที่ล็อกอิน) — โปรแกรมที่แอดมินส่งให้ตัวเอง
 *   GET  = รายการ (ไม่รวมที่ถูกซ่อน/ลบ) + เชื่อมบัญชีแล้วหรือยัง
 *   POST { program_id } = จดว่า "เปิดลิงก์แล้ว" (แถวการส่งที่ยังไม่เปิดของตัวเอง)
 * ดูได้เฉพาะของตัวเอง — user มาจาก token เท่านั้น
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { uniqIds, type Program } from "@/lib/programs";
import { PROGRAM_COLS, linkedUsersByApp } from "@/lib/programs-server";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

async function me(request: Request) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser().catch(() => ({ data: { user: null } }));
  return user;
}

export async function GET(request: Request) {
  const user = await me(request);
  if (!user) return NextResponse.json({ data: null, error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401, headers: noStore });
  const admin = supabaseAdmin();
  try {
    const { data: sends, error } = await admin.from("erp_program_sends").select("program_id, sent_at, opened_at, message")
      .eq("user_id", user.id).order("sent_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    const byProgram = new Map<string, { sent_at: string; opened_at: string | null; message: string | null }>();
    for (const s of (sends ?? []) as { program_id: string; sent_at: string; opened_at: string | null; message: string | null }[]) {
      const cur = byProgram.get(s.program_id);
      if (!cur) byProgram.set(s.program_id, { sent_at: s.sent_at, opened_at: s.opened_at, message: s.message });
      else if (!cur.opened_at && s.opened_at) cur.opened_at = s.opened_at;
    }
    const ids = [...byProgram.keys()];
    if (!ids.length) return NextResponse.json({ data: [], error: null }, { headers: noStore });
    const { data: progs, error: pe } = await admin.from("erp_programs").select(PROGRAM_COLS).in("id", ids).is("deleted_at", null).eq("hidden", false);
    if (pe) throw new Error(pe.message);
    const programs = (progs ?? []) as Program[];
    const apps = [...new Set(programs.map((p) => p.desktop_app).filter((a): a is string => !!a))];
    const linked = await linkedUsersByApp(admin, apps);
    const rows = programs.map((p) => ({
      ...p, ...byProgram.get(p.id)!,
      linked_at: p.desktop_app ? linked.get(p.desktop_app)?.get(user.id) ?? null : null,
    })).sort((a, b) => b.sent_at.localeCompare(a.sent_at));
    return NextResponse.json({ data: rows, error: null }, { headers: noStore });
  } catch (e) {
    console.error("[my-programs]", e);
    return NextResponse.json({ data: null, error: "โหลดไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 503, headers: noStore });
  }
}

export async function POST(request: Request) {
  const user = await me(request);
  if (!user) return NextResponse.json({ data: null, error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401, headers: noStore });
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const pid = uniqIds([body.program_id])[0];
  if (!pid) return NextResponse.json({ data: null, error: "ไม่พบโปรแกรม" }, { status: 400, headers: noStore });
  const { error } = await supabaseAdmin().from("erp_program_sends").update({ opened_at: new Date().toISOString() })
    .eq("user_id", user.id).eq("program_id", pid).is("opened_at", null);
  if (error) return NextResponse.json({ data: null, error: "บันทึกไม่สำเร็จ" }, { status: 500, headers: noStore });
  return NextResponse.json({ data: { ok: true }, error: null }, { headers: noStore });
}
