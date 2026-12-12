/**
 * PATCH /api/payroll/board/avatar  { employee_id, avatar_config | null }
 * แต่งตัวละครจิบิให้พนักงานจากผังพนักงาน — สิทธิ์ employees.edit (พนักงานธรรมดาแต่งของตัวเองที่หน้าโปรไฟล์)
 *   null = กลับเป็นตัวละครอัตโนมัติ (หน้าสุ่มคงที่ + ชุดแผนก)
 *   ถ้าพนักงานคนนี้มีบัญชีผู้ใช้ → เขียน user_profiles.avatar_config ด้วย (ตัวเดียวกับหน้าโปรไฟล์ · เก็บค่า use_as_photo/prev_photo เดิมไว้)
 *   ลง audit ทุกครั้ง · ตอบค่าเดิมกลับ (before) ให้หน้าจอย้อนกลับได้
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardPayroll } from "@/lib/payroll-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { normalizeAvatar } from "@/lib/avatar-parts";
import { loadApprovedAvatarParts } from "@/lib/avatar-parts-server";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest) {
  const denied = await guardPayroll(req, "employees.edit"); if (denied) return denied;
  const body = await req.json().catch(() => ({})) as { employee_id?: unknown; avatar_config?: unknown };
  const empId = typeof body.employee_id === "string" ? body.employee_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(empId)) return NextResponse.json({ data: null, error: "พนักงานไม่ถูกต้อง" }, { status: 400 });
  if (body.avatar_config === undefined) return NextResponse.json({ data: null, error: "ไม่มีข้อมูลตัวละคร" }, { status: 400 });
  const a = supabaseAdmin();
  const { data: emp } = await a.from("employees").select("id, nickname, employee_code, avatar_config").eq("id", empId).maybeSingle();
  if (!emp) return NextResponse.json({ data: null, error: "ไม่พบพนักงาน" }, { status: 404 });
  const before = (emp as { avatar_config?: unknown }).avatar_config ?? null;
  const next = body.avatar_config === null ? null : normalizeAvatar(body.avatar_config, await loadApprovedAvatarParts(a));
  const { error } = await a.from("employees").update({ avatar_config: next }).eq("id", empId);
  if (error) return NextResponse.json({ data: null, error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  // บัญชีผู้ใช้ที่ผูกกับพนักงานคนนี้ → ตัวเดียวกัน
  const { data: users } = await a.from("user_profiles").select("id, avatar_config").eq("employee_id", empId);
  for (const u of (users ?? []) as { id: string; avatar_config: Record<string, unknown> | null }[]) {
    const keep = u.avatar_config ? { use_as_photo: u.avatar_config.use_as_photo === true, prev_photo: u.avatar_config.prev_photo ?? null } : { use_as_photo: false, prev_photo: null };
    await a.from("user_profiles").update({ avatar_config: next ? { ...next, ...keep } : null }).eq("id", u.id);
  }
  const e = emp as { nickname?: string | null; employee_code?: string | null };
  await writeAuditFor(req, a, {
    action: next ? "update" : "delete", entityType: "employees", entityId: empId,
    metadata: { what: "avatar_config", name: e.nickname || e.employee_code, linked_users: (users ?? []).length, changes: auditDiff({ avatar_config: before }, { avatar_config: next }) },
  });
  return NextResponse.json({ data: { avatar_config: next, before, linked_users: (users ?? []).length }, error: null });
}
