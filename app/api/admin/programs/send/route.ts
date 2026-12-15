/**
 * /api/admin/programs/send — ส่งโปรแกรมให้พนักงาน · สิทธิ์ admin.users
 *   body { program_id, user_ids[], dept_ids[], message, channels: { app, line }, mode: "preview" | "send" | "remind" }
 *   preview = ไม่ส่ง · คืนรายชื่อผู้รับ + กี่คนผูก LINE + ข้อความที่จะได้รับ
 *   send    = จดการส่งทีละคน (erp_program_sends) + แจ้งในระบบ + LINE · audit program_send
 *   remind  = ส่งเตือนอีกครั้ง (คนที่เลือก) · audit program_remind
 * ⚠️ ส่งแล้วดึงกลับไม่ได้ — หน้าจอถามยืนยันก่อนเสมอ
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { absoluteUrl } from "@/lib/app-url";
import { MAX_RECIPIENTS, myProgramLink, programMessage, programTitle, uniqIds } from "@/lib/programs";
import { loadProgram, resolveRecipients, sendProgram } from "@/lib/programs-server";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const err = (msg: string, status: number) => NextResponse.json({ data: null, error: msg }, { status, headers: noStore });

export async function POST(request: Request) {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const mode = body.mode === "send" || body.mode === "remind" ? body.mode : "preview";
  const programId = uniqIds([body.program_id])[0];
  if (!programId) return err("ไม่พบโปรแกรม", 400);
  const admin = supabaseAdmin();
  const program = await loadProgram(admin, programId).catch(() => null);
  if (!program || program.deleted_at) return err("ไม่พบโปรแกรมนี้ (อาจถูกลบแล้ว)", 404);

  const userIds = uniqIds(body.user_ids);
  const deptIds = uniqIds(body.dept_ids);
  const note = String(body.message ?? "").trim().slice(0, 1000) || null;
  const ch = (body.channels ?? {}) as Record<string, unknown>;
  const channels = { app: ch.app !== false, line: ch.line === true };

  let people;
  try { people = await resolveRecipients(admin, userIds, mode === "remind" ? [] : deptIds); }
  catch (e) { console.error("[programs] recipients", e); return err("หาผู้รับไม่สำเร็จ ลองใหม่อีกครั้ง", 503); }

  if (mode === "preview") {
    return NextResponse.json({
      data: {
        recipients: people.map((p) => ({ id: p.id, name: p.name, has_line: !!p.line })),
        with_line: people.filter((p) => p.line).length,
        title: programTitle(program),
        message: programMessage(program, note, absoluteUrl(myProgramLink(program.id))),
        too_many: people.length > MAX_RECIPIENTS,
      },
      error: null,
    }, { headers: noStore });
  }

  if (!people.length) return err("ยังไม่มีผู้รับ — เลือกคนหรือแผนกก่อน", 400);
  if (people.length > MAX_RECIPIENTS) return err(`ส่งได้ครั้งละไม่เกิน ${MAX_RECIPIENTS} คน`, 400);
  if (!channels.app && !channels.line) return err("เลือกช่องทางอย่างน้อย 1 ช่อง", 400);

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const batchId = crypto.randomUUID();
  try {
    const r = await sendProgram(admin, { program, people, note, channels, actorId: user?.id ?? null, remind: mode === "remind", batchId });
    await writeAudit(admin, {
      action: mode === "remind" ? "program_remind" : "program_send", entityType: "erp_programs", entityId: program.id,
      actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { name: program.name, batch_id: batchId, recipients: people.map((p) => p.id), recipient_names: people.map((p) => p.name).slice(0, 50), dept_ids: deptIds, channels, message: note, in_app: r.inApp, line: r.line, line_failed: r.lineFailed, line_error: r.lineError },
    });
    return NextResponse.json({ data: r, error: null }, { headers: noStore });
  } catch (e) {
    console.error("[programs] send", e);
    return err("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
}
