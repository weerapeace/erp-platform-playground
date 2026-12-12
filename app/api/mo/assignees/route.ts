/**
 * รายชื่อผู้รับงาน (สำหรับใบจ่ายงาน + ไอคอนพนักงานบนบอร์ด) — ช่าง (พนักงาน) + แผนก
 * GET /api/mo/assignees  → { craftsmen, departments, dept_wages }
 * POST /api/mo/assignees { name, nickname?, code?, department_id, is_subcontract? } → เพิ่มช่างใหม่จากหน้าบอร์ด (ช่างเหมาที่เพิ่งรับเข้ามา ไม่ต้องวิ่งไปหน้า HR)
 * PATCH  { id, name?, nickname? }  → แก้ชื่อช่างที่ "เพิ่มจากบอร์ด" (พิมพ์ผิด)
 * DELETE ?id=                       → ปิดใช้งานช่างที่ "เพิ่มจากบอร์ด" (เพิ่มผิด/ซ้ำ) — ไม่ลบ แค่ไม่ขึ้นให้เลือก
 *   ทั้งสองอย่างทำได้เฉพาะคนที่เพิ่มจากบอร์ด (craftsmen[].from_board) — พนักงานที่ HR สร้าง ต้องแก้ที่หน้าพนักงาน
 * อ่าน employees ผ่าน service role (ตาราง employees มี RLS เข้ม— ผู้ใช้บอร์ดทั่วไปอ่านไม่ได้)
 * ความเป็นส่วนตัว: ไม่ส่งเงินเดือนรายคนออกไป — ส่งเฉพาะ "ผลรวมค่าแรงต่อแผนก" (dept_wages)
 */
import { NextRequest, NextResponse } from "next/server";
import { loadAvatarWorld, resolvePersonChibi } from "@/lib/avatar-parts-server";
import type { PersonChibi } from "@/lib/avatar-parts";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { syncCompanyMenuForEmployees } from "@/lib/line-company-server";
import { nextEmployeeCode, bumpCode } from "@/lib/employee-code";
import { staffGroupOf, type StaffGroup } from "@/lib/staff-group";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type Assignee = { id: string; name: string; nickname?: string | null; code: string | null; department_id?: string | null; photo?: string | null;
  /** ตัวละครจิบิพร้อมวาด (ของกลาง avatar-maker) */
  chibi?: PersonChibi;
  /** เพิ่มจากหน้าบอร์ด → แก้ชื่อ/ปิดใช้งานจากบอร์ดได้ */
  from_board?: boolean;
  /** กลุ่มพนักงาน ช่างเหมา/ไทย/พม่า (lib/staff-group) — ใช้จัดกลุ่มชื่อในตัวเลือกคน · ส่งแค่กลุ่ม ไม่ส่งสัญชาติ/สัญญาดิบ */
  group?: StaffGroup };

/** id พนักงานที่ถูกเพิ่มจากหน้าบอร์ด (ดูจากประวัติการสร้าง) */
async function boardCreatedIds(admin: ReturnType<typeof supabaseAdmin>, onlyId?: string): Promise<Set<string>> {
  let q = admin.from("audit_logs").select("entity_id").eq("entity_type", "employees").eq("action", "create").eq("metadata->>from", "work-board").limit(2000);
  if (onlyId) q = q.eq("entity_id", onlyId);
  const { data } = await q;
  return new Set(((data ?? []) as { entity_id: string | null }[]).map((r) => String(r.entity_id ?? "")).filter(Boolean));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const fromBoard = await boardCreatedIds(admin);
  const [{ data: emps }, { data: deps }, { data: contracts }, world] = await Promise.all([
    admin.from("employees")
      .select("id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, resign_date, department_id, payroll_register_base_salary, profile_photo_key, nationality, is_subcontract, gender, avatar_config")
      .is("resign_date", null).limit(2000),
    admin.from("departments").select("id, code, name, status, manager_employee_id").limit(500),
    // สัญญาจ้างปัจจุบัน → แยก "ช่างเหมา" (contract_type = contractor)
    admin.from("employee_contracts").select("employee_id, contract_type").eq("is_current", true).limit(5000),
    loadAvatarWorld(admin),
  ]);
  const heads = new Set(((deps ?? []) as { manager_employee_id?: string | null }[]).map((d) => d.manager_employee_id).filter(Boolean) as string[]);
  const contractOf = new Map<string, string>();
  for (const c of (contracts ?? []) as { employee_id: string | null; contract_type: string | null }[]) {
    if (c.employee_id && c.contract_type && contractOf.get(c.employee_id) !== "contractor") contractOf.set(c.employee_id, c.contract_type);
  }

  const craftsmen: Assignee[] = (emps ?? []).map((e: Record<string, unknown>) => {
    const th = [e.first_name_th, e.last_name_th].filter(Boolean).join(" ").trim();
    const en = [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
    const nick = (e.nickname as string) || "";
    const name = [th || en, nick && `(${nick})`].filter(Boolean).join(" ") || (e.employee_code as string) || "—";
    const photoKey = (e.profile_photo_key as string) || "";
    return {
      id: String(e.id), name, nickname: nick || null, code: (e.employee_code as string) ?? null, department_id: (e.department_id as string) ?? null,
      photo: photoKey ? `/api/r2-image?key=${encodeURIComponent(photoKey)}` : null,
      group: staffGroupOf({ contractType: contractOf.get(String(e.id)) ?? null, isSubcontract: e.is_subcontract as boolean | null, nationality: e.nationality as string | null }),
      chibi: resolvePersonChibi(world, { id: String(e.id), avatar_config: e.avatar_config, department_id: (e.department_id as string) ?? null, gender: e.gender, head: heads.has(String(e.id)) }),
      ...(fromBoard.has(String(e.id)) ? { from_board: true } : {}),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "th"));

  // ผลรวมค่าแรง (เงินเดือน) ต่อแผนก — คิดฝั่ง server ไม่ส่งรายคนออกไป
  const dept_wages: Record<string, number> = {};
  for (const e of (emps ?? []) as Record<string, unknown>[]) {
    const d = e.department_id as string | null;
    if (!d) continue;
    dept_wages[d] = (dept_wages[d] ?? 0) + (Number(e.payroll_register_base_salary) || 0);
  }

  const departments: Assignee[] = (deps ?? [])
    .filter((d: Record<string, unknown>) => !d.status || d.status === "active")
    .map((d: Record<string, unknown>) => ({ id: String(d.id), name: (d.name as string) ?? "—", code: (d.code as string) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));

  return NextResponse.json({ craftsmen, departments, dept_wages, error: null }, { headers: { "Cache-Control": "private, max-age=30" } });
}

/**
 * เพิ่มช่างใหม่ (พนักงาน 1 คน) จากป๊อปเลือกช่างบนบอร์ดจ่ายงาน
 * - รหัสพนักงานเว้นว่างได้ → ระบบต่อเลขจากคนในแผนกเดียวกันให้ (เช่น ISG-CM-1017 → ISG-CM-1018)
 * - ช่างเหมา (แผนกมีคำว่า "เหมา") → ติ๊ก is_subcontract ให้อัตโนมัติ
 * สิทธิ์: work_board.dispatch (คนที่จ่ายงานได้ = เพิ่มช่างที่รับงานได้)
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "work_board.dispatch"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let b: { name?: string; nickname?: string; code?: string; department_id?: string; is_subcontract?: boolean };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const full = (b.name ?? "").trim().replace(/\s+/g, " ");
  if (!full) return NextResponse.json({ error: "ต้องใส่ชื่อช่าง" }, { status: 400 });
  const deptId = (b.department_id ?? "").trim() || null;
  const nickname = (b.nickname ?? "").trim() || null;
  const [firstName, ...rest] = full.split(" ");
  const lastName = rest.join(" ");

  const admin = supabaseAdmin();
  const dept = deptId ? (await admin.from("departments").select("id, name").eq("id", deptId).maybeSingle()).data as { id: string; name: string } | null : null;
  if (deptId && !dept) return NextResponse.json({ error: "ไม่พบแผนก/โต๊ะที่เลือก" }, { status: 400 });

  // รหัสพนักงาน: ใส่มาเองก็ใช้เลย · ไม่ใส่ = ต่อเลขจากคนในแผนกเดียวกัน (ของกลาง lib/employee-code — มีเทสต์)
  let code = (b.code ?? "").trim();
  if (!code) {
    // ไม่ได้ระบุแผนก → ไม่มีชุดรหัสให้อ้างอิง (ข้าม query ไปใช้ fallback เลย · .eq(col, null) ของ PostgREST ไม่แมตช์ค่าว่าง)
    if (deptId) {
      const { data: mates } = await admin.from("employees").select("employee_code").eq("department_id", deptId).limit(500);
      code = nextEmployeeCode((mates ?? []).map((m) => (m as { employee_code: string | null }).employee_code)) ?? "";
    }
    if (!code) {                                        // แผนกยังไม่มีใคร → ไล่เลขจากทั้งบริษัท
      const { count } = await admin.from("employees").select("id", { count: "exact", head: true });
      code = `EMP-${String((count ?? 0) + 1).padStart(4, "0")}`;
    }
  }
  // กันรหัสชนกัน (unique employee_code) — ขยับเลขจนกว่าจะว่าง
  for (let i = 0; i < 50; i++) {
    const { data: dup } = await admin.from("employees").select("id").eq("employee_code", code).maybeSingle();
    if (!dup) break;
    code = bumpCode(code);
  }

  const isSub = b.is_subcontract ?? /เหมา/.test(dept?.name ?? "");
  const { data, error } = await admin.from("employees").insert({
    employee_code: code,
    first_name: firstName, last_name: lastName,          // คอลัมน์บังคับ (NOT NULL)
    first_name_th: firstName, last_name_th: lastName,
    nickname, department_id: deptId, is_subcontract: isSub,
  }).select("id, employee_code, nickname, first_name_th, last_name_th, department_id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const row = data as Record<string, unknown>;
  const th = [row.first_name_th, row.last_name_th].filter(Boolean).join(" ").trim();
  const nick = (row.nickname as string) || "";
  const assignee: Assignee = {
    id: String(row.id), name: [th, nick && `(${nick})`].filter(Boolean).join(" ") || code,
    nickname: nick || null, code: (row.employee_code as string) ?? null,
    department_id: (row.department_id as string) ?? null, photo: null, from_board: true,
  };
  await writeAudit(admin, { action: "create", entityType: "employees", entityId: assignee.id,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { from: "work-board", code, department: dept?.name ?? null, is_subcontract: isSub } });
  return NextResponse.json({ data: assignee, error: null });
}

const NOT_BOARD = "พนักงานคนนี้ไม่ได้เพิ่มจากหน้าบอร์ด — แก้/ปิดใช้งานได้ที่หน้า “พนักงาน” (HR)";

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "work_board.dispatch"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let b: { id?: string; name?: string; nickname?: string | null };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const id = (b.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "ต้องระบุช่าง" }, { status: 400 });

  const admin = supabaseAdmin();
  if (!(await boardCreatedIds(admin, id)).has(id)) return NextResponse.json({ error: NOT_BOARD }, { status: 403 });
  const { data: cur } = await admin.from("employees").select("id, employee_code, first_name, last_name, first_name_th, last_name_th, nickname, department_id").eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบช่างคนนี้" }, { status: 404 });

  const patch: Record<string, unknown> = {};
  if (b.name !== undefined) {
    const full = String(b.name ?? "").trim().replace(/\s+/g, " ");
    if (!full) return NextResponse.json({ error: "ต้องใส่ชื่อช่าง" }, { status: 400 });
    const [firstName, ...rest] = full.split(" ");
    const lastName = rest.join(" ");
    Object.assign(patch, { first_name: firstName, last_name: lastName, first_name_th: firstName, last_name_th: lastName });
  }
  if (b.nickname !== undefined) patch.nickname = String(b.nickname ?? "").trim() || null;
  if (Object.keys(patch).length === 0) return NextResponse.json({ data: null, error: null });

  const { data, error } = await admin.from("employees").update(patch).eq("id", id)
    .select("id, employee_code, nickname, first_name_th, last_name_th, department_id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const row = data as Record<string, unknown>;
  const th = [row.first_name_th, row.last_name_th].filter(Boolean).join(" ").trim();
  const nick = (row.nickname as string) || "";
  const assignee: Assignee = {
    id: String(row.id), name: [th, nick && `(${nick})`].filter(Boolean).join(" ") || String(row.employee_code ?? ""),
    nickname: nick || null, code: (row.employee_code as string) ?? null, department_id: (row.department_id as string) ?? null, photo: null, from_board: true,
  };
  const c = cur as Record<string, unknown>;
  await writeAudit(admin, { action: "update", entityType: "employees", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { from: "work-board-edit", old: { first_name_th: c.first_name_th, last_name_th: c.last_name_th, nickname: c.nickname }, new: patch } });
  return NextResponse.json({ data: assignee, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "work_board.dispatch"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "ต้องระบุช่าง" }, { status: 400 });

  const admin = supabaseAdmin();
  if (!(await boardCreatedIds(admin, id)).has(id)) return NextResponse.json({ error: NOT_BOARD }, { status: 403 });
  const { data: cur } = await admin.from("employees").select("id, employee_code, first_name_th, last_name_th, nickname, employment_status").eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบช่างคนนี้" }, { status: 404 });

  // มีงานค้างอยู่ → ปิดไม่ได้ (ต้องรับงานคืน/ย้ายช่างก่อน)
  const OPEN = ["dispatched", "in_progress", "partial_return"];
  const [{ count: solo }, { count: team }] = await Promise.all([
    admin.from("mo_work_orders").select("id", { count: "exact", head: true }).eq("assignee_id", id).in("status", OPEN),
    admin.from("mo_work_orders").select("id", { count: "exact", head: true }).contains("assignees", [{ id }]).in("status", OPEN),
  ]);
  const open = Math.max(solo ?? 0, team ?? 0);
  if (open > 0) return NextResponse.json({ error: `ช่างคนนี้มีใบจ่ายงานค้างอยู่ ${open} ใบ — รับงานคืนหรือเปลี่ยนช่างในใบงานก่อน แล้วค่อยปิดใช้งาน` }, { status: 400 });

  const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);   // วันที่ตามเวลาไทย
  const { error } = await admin.from("employees").update({ employment_status: "inactive", resign_date: today }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const c = cur as Record<string, unknown>;
  await writeAudit(admin, { action: "deactivate", entityType: "employees", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { from: "work-board", code: c.employee_code, name: [c.first_name_th, c.last_name_th].filter(Boolean).join(" "), was: c.employment_status } });
  await syncCompanyMenuForEmployees(admin, [id]);   // ไลน์ถูกปลดผูกที่ฐานข้อมูลแล้ว → สลับเมนูไลน์บริษัท
  return NextResponse.json({ data: { id }, error: null });
}
