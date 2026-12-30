import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi, apiCan } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { genderFromEmployee } from "@/lib/avatar-parts";
import { reqT } from "@/lib/lang-server";
import { autoLook, isPersonLook, isPersonPicKey, PERSON_PIC_PREFIX, rerollLook, type PersonLook, type WhPeopleResponse } from "@/lib/warehouse-people";

/**
 * พนักงานในผังคลัง 3D — คู่มือ docs/warehouse-layout-3d.md ("พนักงานประจำที่")
 * GET  (stock.view)        = พนักงานปัจจุบัน + แผนก + หน้าตาตัวละคร (ไม่ส่งเพศ/ข้อมูลส่วนตัวออกไป)
 * POST (stock.layout_edit) = เปลี่ยนหน้าตา { id, look: "<ตัว>" | "random" | null } · null = กลับไปใช้แบบอัตโนมัติ · ตอบค่าเดิมกลับไปด้วย (ปุ่มย้อนกลับ)
 * ใครนั่งไหน ไม่ได้เก็บที่นี่ — อยู่ในผัง (bin_cfg.who) · หน้าตาที่เลือก = ui_config "wh_people_looks" { looks } · รูปรอบตัวของตัวที่แต่งเอง = "wh_person_pic:<พนักงาน>" (/api/avatar-3d/around)
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

const KEY = "wh_people_looks";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Admin = ReturnType<typeof supabaseAdmin>;
type Looks = { looks: Record<string, PersonLook>; raw: Record<string, unknown> };
async function loadLooks(admin: Admin): Promise<Looks> {
  const { data, error } = await admin.from("ui_config").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  const raw = ((data as { value?: unknown } | null)?.value ?? {}) as Record<string, unknown>;
  return { raw, looks: Object.fromEntries(Object.entries((raw.looks ?? {}) as Record<string, unknown>).filter((e): e is [string, PersonLook] => UUID.test(e[0]) && isPersonLook(e[1]))) };
}
const genderOf = (g: unknown) => { const v = genderFromEmployee(g as string | null); return v === "f" || v === "m" ? v : null; };

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const t = reqT(request);
  try {
    const admin = supabaseAdmin();
    const [em, dp, cfg, canEdit, pics] = await Promise.all([
      admin.from("employees").select("id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, department_id, gender").eq("employment_status", "active").is("resign_date", null).limit(1000),
      admin.from("departments").select("id, name, name_en, status").order("display_order"),
      loadLooks(admin), apiCan(request, "stock.layout_edit"),
      admin.from("ui_config").select("key, value").like("key", `${PERSON_PIC_PREFIX}%`).limit(1000),
    ]);
    // ตัวละครที่เจ้าตัวแต่งไว้ (โหลดไม่ได้ = ใช้ตัวสุ่มไปก่อน)
    const own = new Map((pics.data ?? []).flatMap((r) => { const k = (r.value as { key?: unknown } | null)?.key; return isPersonPicKey(k) ? [[String(r.key).slice(PERSON_PIC_PREFIX.length), k] as const] : []; }));
    if (em.error) throw em.error; if (dp.error) throw dp.error;
    const join = (...v: unknown[]) => v.filter(Boolean).join(" ").trim();
    const out: WhPeopleResponse = {
      canEdit,
      departments: (dp.data ?? []).filter((d) => d.name && d.status !== "inactive").map((d) => ({ id: d.id, name: d.name, name_en: d.name_en ?? null })),
      people: (em.data ?? []).map((e) => {
        const nickname = String(e.nickname ?? "").trim() || null, picked = cfg.looks[e.id];
        return { id: e.id, name: join(e.first_name_th, e.last_name_th) || join(e.first_name, e.last_name) || nickname || String(e.employee_code ?? "—"), nickname, code: e.employee_code ?? null, department_id: e.department_id ?? null,
          look: picked ?? autoLook(e.id, genderOf(e.gender)), picked: !!picked, own: picked ? null : own.get(e.id) ?? null };
      }).sort((a, b) => (a.nickname || a.name).localeCompare(b.nickname || b.name, "th")),
    };
    return NextResponse.json(out);
  } catch (e) {
    console.error("[wh-people]", e);
    return NextResponse.json({ error: t("โหลดรายชื่อพนักงานไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the people list. Try again.") }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.layout_edit"); if (denied) return denied;
  const t = reqT(request);
  const body = (await request.json().catch(() => null)) as { id?: unknown; look?: unknown } | null;
  const id = String(body?.id ?? ""), ask = body?.look;
  if (!UUID.test(id) || !(ask === null || ask === "random" || isPersonLook(ask))) return NextResponse.json({ error: t("ข้อมูลไม่ถูกต้อง", "Invalid data") }, { status: 400 });
  try {
    const admin = supabaseAdmin();
    const [em, cfg] = await Promise.all([admin.from("employees").select("id, nickname, first_name_th, employee_code, gender").eq("id", id).maybeSingle(), loadLooks(admin)]);
    if (em.error) throw em.error;
    if (!em.data) return NextResponse.json({ error: t("ไม่พบพนักงานคนนี้", "Employee not found") }, { status: 404 });
    const g = genderOf(em.data.gender), auto = autoLook(id, g), prev = cfg.looks[id] ?? null;
    const next = ask === "random" ? rerollLook(prev ?? auto, g, Math.random()) : ask;
    const looks = { ...cfg.looks }; if (next) looks[id] = next; else delete looks[id];
    const { error } = await admin.from("ui_config").upsert({ key: KEY, value: { ...cfg.raw, looks }, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw error;
    await writeAuditFor(request, admin, { action: "update", entityType: "wh_people_look", entityId: id, metadata: { label: em.data.nickname || em.data.first_name_th || em.data.employee_code, changes: auditDiff({ look: prev }, { look: next }) } });
    return NextResponse.json({ look: next ?? auto, picked: !!next, prev });
  } catch (e) {
    console.error("[wh-people]", e);
    return NextResponse.json({ error: t("เปลี่ยนหน้าตาไม่ได้ ลองใหม่อีกครั้ง", "Couldn't change the look. Try again.") }, { status: 500 });
  }
}
