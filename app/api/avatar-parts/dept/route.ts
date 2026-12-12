/**
 * /api/avatar-parts/dept — ชุดตั้งต้นตัวละครตามแผนก (ตาราง avatar_dept_looks)
 *   GET              mine (แผนก+เพศ+ชุดของฉัน) + looks (ทุกแผนก) · ?scope=manage = + รายชื่อแผนก/จำนวนคน (สิทธิ์ avatar.parts.manage)
 *   PATCH (json)     { department_id, look } บันทึก · { department_id, look: null } ล้างค่า — สิทธิ์ avatar.parts.manage · ลง audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { genderFromEmployee, normalizeDeptLook } from "@/lib/avatar-parts";
import { loadApprovedAvatarParts } from "@/lib/avatar-parts-server";

async function who(request: NextRequest) {
  const client = supabaseFromRequest(request);
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data: can } = await client.rpc("erp_can", { p_permission: "avatar.parts.manage" });
  return { id: user.id, email: user.email ?? "", manage: can === true, admin: supabaseAdmin() };
}
const err = (msg: string, status = 400) => NextResponse.json({ data: null, error: msg }, { status });

export async function GET(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  const { admin } = me;
  const [{ data: looksRows }, { data: prof }] = await Promise.all([
    admin.from("avatar_dept_looks").select("department_id,look,updated_by_name,updated_at"),
    admin.from("user_profiles").select("employee_id").eq("id", me.id).maybeSingle(),
  ]);
  const looks: Record<string, unknown> = {};
  for (const r of (looksRows ?? []) as { department_id: string; look: unknown }[]) looks[r.department_id] = r.look;
  let mine: { department_id: string | null; gender: "f" | "m" | null } = { department_id: null, gender: null };
  const empId = (prof as { employee_id?: string | null } | null)?.employee_id;
  if (empId) {
    const { data: emp } = await admin.from("employees").select("department_id,gender").eq("id", empId).maybeSingle();
    const e = emp as { department_id?: string | null; gender?: string | null } | null;
    mine = { department_id: e?.department_id ?? null, gender: genderFromEmployee(e?.gender) };
  }
  const out: Record<string, unknown> = { mine, looks, can_manage: me.manage };
  if (request.nextUrl.searchParams.get("scope") === "manage") {
    if (!me.manage) return err("ไม่มีสิทธิ์ตั้งชุดตามแผนก (avatar.parts.manage)", 403);
    const [{ data: depts }, { data: emps }] = await Promise.all([
      admin.from("departments").select("id,name,status,display_order").order("display_order", { ascending: true, nullsFirst: false }).order("name"),
      admin.from("employees").select("department_id").not("department_id", "is", null),
    ]);
    const count: Record<string, number> = {};
    for (const e of (emps ?? []) as { department_id: string }[]) count[e.department_id] = (count[e.department_id] ?? 0) + 1;
    const meta: Record<string, { updated_by_name: string | null; updated_at: string }> = {};
    for (const r of (looksRows ?? []) as { department_id: string; updated_by_name: string | null; updated_at: string }[]) meta[r.department_id] = { updated_by_name: r.updated_by_name, updated_at: r.updated_at };
    out.departments = ((depts ?? []) as { id: string; name: string; status: string | null }[])
      .filter((d) => d.status !== "inactive" || looks[d.id])
      .map((d) => ({ id: d.id, name: d.name, people: count[d.id] ?? 0, ...meta[d.id] }));
  }
  return NextResponse.json({ data: out, error: null });
}

export async function PATCH(request: NextRequest) {
  const me = await who(request);
  if (!me) return err("กรุณาเข้าสู่ระบบ", 401);
  if (!me.manage) return err("ไม่มีสิทธิ์ตั้งชุดตามแผนก (avatar.parts.manage)", 403);
  const body = await request.json().catch(() => ({})) as { department_id?: unknown; look?: unknown };
  const deptId = typeof body.department_id === "string" ? body.department_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(deptId)) return err("แผนกไม่ถูกต้อง");
  const { admin } = me;
  const { data: dept } = await admin.from("departments").select("id,name").eq("id", deptId).maybeSingle();
  if (!dept) return err("ไม่พบแผนกนี้", 404);
  const { data: before } = await admin.from("avatar_dept_looks").select("look").eq("department_id", deptId).maybeSingle();
  const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", me.id).maybeSingle();
  const name = (prof as { display_name?: string | null } | null)?.display_name || me.email;
  let next: unknown = null;
  if (body.look === null) {
    const { error } = await admin.from("avatar_dept_looks").delete().eq("department_id", deptId);
    if (error) return err("ล้างค่าไม่สำเร็จ", 500);
  } else {
    next = normalizeDeptLook(body.look, await loadApprovedAvatarParts(admin));
    const { error } = await admin.from("avatar_dept_looks").upsert({ department_id: deptId, look: next, updated_by: me.id, updated_by_name: name, updated_at: new Date().toISOString() });
    if (error) return err("บันทึกไม่สำเร็จ", 500);
  }
  await writeAuditFor(request, admin, {
    action: body.look === null ? "delete" : "update", entityType: "avatar_dept_looks", entityId: deptId,
    metadata: { name: (dept as { name: string }).name, changes: auditDiff({ look: (before as { look?: unknown } | null)?.look ?? null }, { look: next }) },
  });
  return NextResponse.json({ data: { look: next, before: (before as { look?: unknown } | null)?.look ?? null }, error: null });
}
