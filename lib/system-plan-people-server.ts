/**
 * 🧑 คนบนผังวางแผนระบบ — ฝั่งเซิร์ฟเวอร์ (อ่านอย่างเดียว · ไม่เขียนประวัติพนักงาน / avatar_config)
 *   loadPlanPeopleInfo  ชื่อ · รูป · ตัวละครจิบิ · แผนก ของกล่องคน (uid / eid) — ตัวละครยังไม่แต่ง = หน้าสุ่มคงที่ + ชุดแผนก ·
 *                       ช่วงเทศกาล = ชุดเทศกาลทับ (ของกลาง resolvePersonChibi = avatarForPerson + applySeason)
 *   findPlanPerson      ชื่อที่ผู้ช่วยได้ยิน → พนักงานจริง (ชื่อเล่น / ชื่อไทย / ชื่ออังกฤษ / รหัส) + บัญชีผู้ใช้ที่ผูกไว้
 *   ใช้ที่: app/api/system-plan/people · lib/mcp/erp-system-plan-tools-server
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadAvatarWorld, resolvePersonChibi } from "@/lib/avatar-parts-server";
import type { PersonChibi } from "@/lib/avatar-parts";
import { isPersonId } from "@/lib/flowchart";

type Admin = ReturnType<typeof supabaseAdmin>;
export type PlanPersonInfo = { id: string; uid: string | null; eid: string | null; name: string; nickname: string | null; code: string | null; photo: string | null; dept: string | null; dept_en: string | null; chibi?: PersonChibi; left?: boolean };
type Emp = { id: string; employee_code: string | null; nickname: string | null; first_name_th: string | null; last_name_th: string | null; first_name: string | null; last_name: string | null; department_id: string | null; gender: unknown; avatar_config: unknown; employment_status: string | null };
type Prof = { id: string; display_name: string | null; username: string | null; avatar_url: string | null; employee_id: string | null; avatar_config: unknown; active: boolean | null };
const EMP_COLS = "id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, department_id, gender, avatar_config, employment_status";
const PROF_COLS = "id, display_name, username, avatar_url, employee_id, avatar_config, active";
const fullName = (e: Emp) => [e.first_name_th || e.first_name, e.last_name_th || e.last_name].filter(Boolean).join(" ").trim();

/** ข้อมูลคนตาม key "u:<uid>" / "e:<eid>" (ทั้งสองแบบชี้คนเดียวกันได้) — ไม่มีข้อมูลอ่อนไหว (เงินเดือน/บัญชี) */
export async function loadPlanPeopleInfo(admin: Admin, ask: { uids: string[]; eids: string[] }): Promise<Record<string, PlanPersonInfo>> {
  const uids = [...new Set(ask.uids.filter(isPersonId).map((x) => x.toLowerCase()))].slice(0, 200);
  let eids = [...new Set(ask.eids.filter(isPersonId).map((x) => x.toLowerCase()))].slice(0, 200);
  if (!uids.length && !eids.length) return {};
  const profsA = uids.length ? ((await admin.from("user_profiles").select(PROF_COLS).in("id", uids)).data ?? []) as Prof[] : [];
  eids = [...new Set([...eids, ...profsA.map((p) => p.employee_id).filter(Boolean) as string[]])];
  const [emps, profsB, world] = await Promise.all([
    eids.length ? admin.from("employees").select(EMP_COLS).in("id", eids).then((r) => (r.data ?? []) as Emp[]) : Promise.resolve([] as Emp[]),
    eids.length ? admin.from("user_profiles").select(PROF_COLS).in("employee_id", eids).then((r) => (r.data ?? []) as Prof[]) : Promise.resolve([] as Prof[]),
    loadAvatarWorld(admin).catch(() => null),
  ]);
  const deptIds = [...new Set(emps.map((e) => e.department_id).filter(Boolean) as string[])];
  const depts = deptIds.length ? ((await admin.from("departments").select("id, name, name_en").in("id", deptIds)).data ?? []) as { id: string; name: string | null; name_en: string | null }[] : [];
  const deptBy = new Map(depts.map((d) => [d.id, d]));
  const empBy = new Map(emps.map((e) => [e.id, e]));
  const profs = new Map<string, Prof>(); for (const p of [...profsA, ...profsB]) profs.set(p.id, p);
  const profByEmp = new Map<string, Prof>(); for (const p of profs.values()) if (p.employee_id) profByEmp.set(p.employee_id, p);
  const out: Record<string, PlanPersonInfo> = {};
  const build = (e: Emp | undefined, p: Prof | undefined): PlanPersonInfo => {
    const d = e?.department_id ? deptBy.get(e.department_id) : undefined;
    let chibi: PersonChibi | undefined;
    if (world) {
      try {
        // ตัวละคร: ของพนักงาน (แต่งในผังพนักงาน) → ของบัญชี (แต่งในโปรไฟล์) → หน้าสุ่มคงที่ + ชุดแผนก
        chibi = resolvePersonChibi(world, { id: e?.id ?? p!.id, avatar_config: e?.avatar_config ?? p?.avatar_config ?? null, department_id: e?.department_id ?? null, gender: e?.gender });
      } catch { /* วาดไม่ได้ = รูป/ตัวอักษร */ }
    }
    const name = (e && fullName(e)) || p?.display_name || p?.username || e?.nickname || "—";
    return {
      id: e?.id ?? p!.id, uid: p?.id ?? null, eid: e?.id ?? null, name, nickname: e?.nickname?.trim() || null, code: e?.employee_code ?? null, photo: p?.avatar_url ?? null,
      dept: d?.name ?? null, dept_en: d?.name_en ?? null, ...(chibi ? { chibi } : {}),
      ...((e && e.employment_status && e.employment_status !== "active") || p?.active === false ? { left: true } : {}),
    };
  };
  for (const uid of uids) { const p = profs.get(uid); if (p) out[`u:${uid}`] = build(p.employee_id ? empBy.get(p.employee_id) : undefined, p); }
  for (const eid of ask.eids.filter(isPersonId).map((x) => x.toLowerCase())) { const e = empBy.get(eid); if (e) out[`e:${eid}`] = build(e, profByEmp.get(eid)); }
  return out;
}

/** ชื่อ → คนจริง (พนักงานที่ยังทำงานอยู่ก่อน แล้วค่อยบัญชีผู้ใช้) · หลายคนตรง = บอกตัวเลือก */
export async function findPlanPerson(admin: Admin, raw: string): Promise<{ uid: string | null; eid: string | null; name: string } | { error: string; candidates?: string[] }> {
  const q = raw.trim().replace(/^@/, "").replace(/^(คุณ|พี่|น้อง)\s*/, "").toLowerCase();
  if (!q) return { error: "No name given." };
  const [{ data: emps }, { data: ups }] = await Promise.all([
    admin.from("employees").select(EMP_COLS).eq("employment_status", "active").limit(2000),
    admin.from("user_profiles").select(PROF_COLS).limit(2000),
  ]);
  const profs = ((ups ?? []) as Prof[]).filter((p) => p.active !== false);
  const profByEmp = new Map(profs.filter((p) => p.employee_id).map((p) => [p.employee_id!, p]));
  type C = { uid: string | null; eid: string | null; name: string; keys: string[] };
  const list: C[] = ((emps ?? []) as Emp[]).map((e) => {
    const p = profByEmp.get(e.id);
    const label = e.nickname?.trim() ? `${e.nickname.trim()} (${fullName(e)})` : fullName(e);
    return { uid: p?.id ?? null, eid: e.id, name: e.nickname?.trim() || fullName(e) || label, keys: [e.nickname, e.first_name_th, e.first_name, fullName(e), [e.first_name, e.last_name].filter(Boolean).join(" "), e.employee_code, p?.display_name, p?.username].filter(Boolean).map((s) => String(s).toLowerCase().trim()) };
  });
  const linked = new Set(list.map((c) => c.uid).filter(Boolean));
  for (const p of profs) if (!linked.has(p.id)) list.push({ uid: p.id, eid: null, name: p.display_name || p.username || "—", keys: [p.display_name, p.username].filter(Boolean).map((s) => String(s).toLowerCase().trim()) });
  for (const test of [(k: string) => k === q, (k: string) => k.startsWith(q), (k: string) => k.includes(q)]) {
    const hit = list.filter((c) => c.keys.some(test));
    if (hit.length === 1) return { uid: hit[0].uid, eid: hit[0].eid, name: hit[0].name };
    if (hit.length > 1) return { error: `"${raw.trim()}" matches ${hit.length} people — ask the user which one.`, candidates: hit.slice(0, 8).map((c) => c.name) };
  }
  return { error: `No active employee or user named "${raw.trim()}".` };
}
