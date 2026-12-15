/**
 * โปรแกรมให้ดาวน์โหลด — ฝั่ง server (อ่าน/ส่ง/ติดตาม) · ตรรกะล้วนอยู่ lib/programs.ts · คู่มือ docs/downloads-page.md
 *   ส่งในระบบ = แถว erp_notifications (ศูนย์แจ้งเตือนกลาง · เคารพสวิตช์กระดิ่ง lib/bell-switch)
 *   ส่ง LINE = lib/line-send (บอทหลัก · DM รายคน) — ไลน์ของคน = user_profiles.line_user_id (ผูกเองที่ /account/line)
 *               ไม่มี → employees.line_user_id ของพนักงานที่ผูกกับบัญชีนั้น
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { bellAllowed } from "@/lib/bell-switch";
import { loadLineConfig, linePush, lineText, lineTokenFor } from "@/lib/line-send";
import { absoluteUrl } from "@/lib/app-url";
import { PROGRAM_SENT_EVENT, myProgramLink, programMessage, programTitle, type Program } from "@/lib/programs";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

export const PROGRAM_COLS = "id, kind, name, name_en, description, description_en, url, nas_path, platform, version, updated_on, howto, howto_en, howto_url, desktop_app, verified, sort_order, hidden, deleted_at, updated_at";

export async function loadProgram(admin: Admin, id: string): Promise<Program | null> {
  const { data, error } = await admin.from("erp_programs").select(PROGRAM_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Program | null) ?? null;
}

/** คนที่เชื่อมบัญชีในโปรแกรมแล้ว ต่อชื่อโปรแกรม (จาก audit desktop_link ที่ /api/desktop-link เขียนทุกครั้งที่กดอนุญาต) */
export async function linkedUsersByApp(admin: Admin, apps: string[]): Promise<Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, string>>();
  if (!apps.length) return out;
  const { data, error } = await admin.from("audit_logs").select("actor_user_id, metadata, created_at")
    .eq("action", "desktop_link").order("created_at", { ascending: false }).limit(5000);
  if (error) throw new Error(error.message);
  for (const r of (data ?? []) as Row[]) {
    const app = String((r.metadata as Row | null)?.app ?? "");
    const uid = String(r.actor_user_id ?? "");
    if (!apps.includes(app) || !uid) continue;
    const m = out.get(app) ?? new Map<string, string>();
    if (!m.has(uid)) m.set(uid, String(r.created_at ?? ""));   // เรียงใหม่สุดก่อน → เก็บครั้งล่าสุด
    out.set(app, m);
  }
  return out;
}

export type Person = { id: string; name: string; line: string | null };

/** ชื่อคน (โชว์ในการ์ด) */
export async function peopleNames(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from("user_profiles").select("id, display_name, username, email").in("id", ids.slice(i, i + 200));
    for (const p of (data ?? []) as Row[]) out.set(String(p.id), String(p.display_name || p.username || p.email || "—"));
  }
  return out;
}

/** ผู้รับ = คนที่เลือก + ทุกคนในแผนกที่เลือก (เฉพาะบัญชีที่ยังใช้งาน) พร้อมไลน์ของแต่ละคน */
export async function resolveRecipients(admin: Admin, userIds: string[], deptIds: string[]): Promise<Person[]> {
  const ids = new Set(userIds);
  if (deptIds.length) {
    const { data: emps, error } = await admin.from("employees").select("id").in("department_id", deptIds);
    if (error) throw new Error(error.message);
    const eids = ((emps ?? []) as Row[]).map((e) => String(e.id));
    for (let i = 0; i < eids.length; i += 200) {
      const { data } = await admin.from("user_profiles").select("id").in("employee_id", eids.slice(i, i + 200)).eq("active", true);
      for (const u of (data ?? []) as Row[]) ids.add(String(u.id));
    }
  }
  const all = [...ids];
  const out: Person[] = [];
  const needEmp = new Map<string, string>();   // employee_id → user id (ไม่มีไลน์ในโปรไฟล์)
  for (let i = 0; i < all.length; i += 200) {
    const { data, error } = await admin.from("user_profiles").select("id, display_name, username, email, line_user_id, employee_id, active").in("id", all.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const p of (data ?? []) as Row[]) {
      if (p.active === false) continue;
      const line = (p.line_user_id as string) || null;
      out.push({ id: String(p.id), name: String(p.display_name || p.username || p.email || "—"), line });
      if (!line && p.employee_id) needEmp.set(String(p.employee_id), String(p.id));
    }
  }
  const eids = [...needEmp.keys()];
  for (let i = 0; i < eids.length; i += 200) {
    const { data } = await admin.from("employees").select("id, line_user_id").in("id", eids.slice(i, i + 200)).not("line_user_id", "is", null);
    for (const e of (data ?? []) as Row[]) {
      const uid = needEmp.get(String(e.id));
      const person = out.find((x) => x.id === uid);
      if (person && e.line_user_id) person.line = String(e.line_user_id);
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "th"));
}

export type SendResult = { sent: number; inApp: number; line: number; lineFailed: number; lineError: string | null; lineReady: boolean };

/**
 * ส่งโปรแกรมให้คน — remind = เตือนซ้ำ (อัปเดตแถวการส่งเดิม ไม่สร้างใหม่)
 * คืนจำนวนที่ส่งได้ต่อช่องทาง · ช่องทางไหนพังไม่ทำให้ช่องทางอื่นล้ม
 */
export async function sendProgram(admin: Admin, opts: {
  program: Program; people: Person[]; note: string | null; channels: { app: boolean; line: boolean }; actorId: string | null; remind: boolean; batchId: string;
}): Promise<SendResult> {
  const { program, people, note, channels, remind } = opts;
  const link = myProgramLink(program.id);
  const now = new Date().toISOString();
  const res: SendResult = { sent: people.length, inApp: 0, line: 0, lineFailed: 0, lineError: null, lineReady: true };

  // 1) จดการส่ง (ติดตามสถานะ)
  const lineIds = new Set<string>();
  if (channels.line) {
    const cfg = await loadLineConfig(admin);
    if (!lineTokenFor(cfg)) { res.lineReady = false; res.lineError = "ยังไม่ได้ตั้งค่าบอท LINE"; }
    else {
      const text = programMessage(program, note, absoluteUrl(link), remind);
      for (const p of people) {
        if (!p.line) continue;
        const r = await linePush(cfg, { to: p.line, messages: [lineText(text)] });
        if (r.ok) { res.line++; lineIds.add(p.id); }
        else { res.lineFailed++; res.lineError = r.error; if (r.status === 429) break; }   // โควตาหมด = หยุด
      }
    }
  }

  const chans = [channels.app ? "app" : null, channels.line ? "line" : null].filter(Boolean) as string[];
  if (remind) {
    // เตือนซ้ำ: นับในแถวล่าสุดของแต่ละคน
    for (const p of people) {
      const { data } = await admin.from("erp_program_sends").select("id, remind_count").eq("program_id", program.id).eq("user_id", p.id).order("sent_at", { ascending: false }).limit(1);
      const row = (data?.[0] ?? null) as { id: string; remind_count: number } | null;
      if (row) await admin.from("erp_program_sends").update({ reminded_at: now, remind_count: (row.remind_count ?? 0) + 1, ...(lineIds.has(p.id) ? { line_sent: true } : {}) }).eq("id", row.id);
    }
  } else {
    const rows = people.map((p) => ({ program_id: program.id, batch_id: opts.batchId, user_id: p.id, sent_by: opts.actorId, message: note, channels: chans, line_sent: lineIds.has(p.id), sent_at: now }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin.from("erp_program_sends").insert(rows.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
  }

  // 2) แจ้งในระบบ (กระดิ่ง)
  if (channels.app && await bellAllowed(admin, PROGRAM_SENT_EVENT)) {
    const body = [note?.trim() || null, program.kind === "nas" && program.nas_path ? `ที่อยู่: ${program.nas_path}` : null].filter(Boolean).join(" · ") || null;
    const rows = people.map((p) => ({
      user_id: p.id, event_type: PROGRAM_SENT_EVENT, title: programTitle(program, remind), body, link_url: link,
      entity_type: "erp_program", entity_id: program.id, priority: "normal",
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin.from("erp_notifications").insert(rows.slice(i, i + 200));
      if (error) console.error("[programs] notify", error.message); else res.inApp += rows.slice(i, i + 200).length;
    }
  }
  return res;
}
