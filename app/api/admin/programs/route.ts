/**
 * /api/admin/programs — โปรแกรมให้ดาวน์โหลด (หน้า /admin/downloads) · สิทธิ์ admin.users
 *   GET  = รายการโปรแกรม (?trash=1 = ถังขยะ) + ผู้รับแต่ละโปรแกรม (ยังไม่เปิด / เปิดแล้ว / เชื่อมบัญชีแล้ว) + คนที่เชื่อมบัญชีเอง
 *   POST = เพิ่มโปรแกรม · audit create
 * คู่มือ docs/downloads-page.md
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { cleanProgramPatch, recipientsOf, type Program, type SendRow } from "@/lib/programs";
import { PROGRAM_COLS, linkedUsersByApp, peopleNames } from "@/lib/programs-server";
import { DESKTOP_APPS } from "@/lib/desktop-link";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const err = (msg: string, status: number) => NextResponse.json({ data: null, error: msg }, { status, headers: noStore });

export async function GET(request: Request) {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const admin = supabaseAdmin();
  try {
    let q = admin.from("erp_programs").select(PROGRAM_COLS).order("kind").order("sort_order").order("name");
    q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const programs = (data ?? []) as Program[];
    if (trash) return NextResponse.json({ data: { programs, desktop_apps: DESKTOP_APPS }, error: null }, { headers: noStore });

    const ids = programs.map((p) => p.id);
    const sends: SendRow[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data: s, error: se } = await admin.from("erp_program_sends").select("id, program_id, user_id, sent_at, opened_at, reminded_at, remind_count, line_sent").in("program_id", ids.slice(i, i + 100)).limit(5000);
      if (se) throw new Error(se.message);
      sends.push(...((s ?? []) as SendRow[]));
    }
    // เปิดการแจ้งเตือนในกระดิ่งแล้ว (อ่านแล้ว) = นับเป็นเปิดลิงก์แล้ว
    const unopened = sends.filter((s) => !s.opened_at);
    if (unopened.length) {
      const { data: n } = await admin.from("erp_notifications").select("user_id, entity_id, read_at").eq("entity_type", "erp_program").not("read_at", "is", null)
        .in("user_id", [...new Set(unopened.map((s) => s.user_id))].slice(0, 300)).limit(5000);
      const readAt = new Map<string, string>();
      for (const r of (n ?? []) as { user_id: string; entity_id: string; read_at: string }[]) readAt.set(`${r.entity_id}|${r.user_id}`, r.read_at);
      for (const s of unopened) { const at = readAt.get(`${s.program_id}|${s.user_id}`); if (at && at >= s.sent_at) s.opened_at = at; }
    }
    const apps = [...new Set(programs.map((p) => p.desktop_app).filter((a): a is string => !!a))];
    const linked = await linkedUsersByApp(admin, apps);
    const people = new Set<string>(sends.map((s) => s.user_id));
    for (const m of linked.values()) for (const uid of m.keys()) people.add(uid);
    const names = await peopleNames(admin, [...people]);

    const rows = programs.map((p) => {
      const lk = p.desktop_app ? linked.get(p.desktop_app) ?? new Map<string, string>() : new Map<string, string>();
      return {
        ...p,
        recipients: recipientsOf(sends.filter((s) => s.program_id === p.id), new Set(lk.keys()), !!p.desktop_app)
          .map((r) => ({ ...r, name: names.get(r.user_id) ?? "—" })),
        linked_users: [...lk.entries()].map(([uid, at]) => ({ user_id: uid, name: names.get(uid) ?? "—", at })),
      };
    });
    const { data: deps } = await admin.from("departments").select("id, name, name_en, status").order("display_order", { ascending: true, nullsFirst: false }).order("name");
    const departments = ((deps ?? []) as { id: string; name: string; name_en: string | null; status: string | null }[]).filter((d) => d.status !== "inactive" && d.status !== "hidden");
    return NextResponse.json({ data: { programs: rows, desktop_apps: DESKTOP_APPS, departments }, error: null }, { headers: noStore });
  } catch (e) {
    console.error("[programs] list", e);
    return err("โหลดรายการโปรแกรมไม่สำเร็จ ลองใหม่อีกครั้ง", 503);
  }
}

export async function POST(request: Request) {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const { patch, error } = cleanProgramPatch(body, { creating: true });
  if (error) return err(error.split("|")[0], 400);
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const { data, error: e } = await admin.from("erp_programs").insert({ ...patch, verified: patch.verified ?? true, created_by: user?.id ?? null }).select(PROGRAM_COLS).single();
  if (e || !data) return err("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  await writeAudit(admin, { action: "create", entityType: "erp_programs", entityId: (data as Program).id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name: (data as Program).name } });
  return NextResponse.json({ data, error: null }, { headers: noStore });
}
