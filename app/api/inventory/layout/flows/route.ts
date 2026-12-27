import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { fetchAllPages, type PageResult } from "@/lib/fetch-all";
import { genderFromEmployee } from "@/lib/avatar-parts";
import { loadAvatarWorld, resolvePersonChibi } from "@/lib/avatar-parts-server";
import { lookFor } from "@/lib/warehouse-flow-station";
import { isMirrorAxis, mirrorSteps } from "@/lib/warehouse-mirror";
import { cleanSteps, type FlowDeptLoad, type FlowPerson, type FlowResponse, type FlowStep, type WhFlow } from "@/lib/warehouse-flow";

/**
 * Workflow การผลิตบนผังคลัง 3D — คู่มือ docs/warehouse-flow.md
 * GET ?site=<id>      = เส้นทางจริง + ร่าง + ถังขยะ + งานค้างต่อแผนก + พนักงานปัจจุบัน (ชื่อ/แผนก/ตัวละคร) (สิทธิ์ stock.view)
 * GET ?versions=<id>  = ประวัติของเส้นทางนั้น
 * POST (สิทธิ์ stock.layout_edit) action:
 *   save {flow:{id,site_id,name,name_en,steps}, base}  ใหม่ = สร้าง · เดิม = แก้ (base = updated_at ที่เปิดมา · มีคนอื่นแก้ก่อน = 409 ไม่ทับ)
 *   create_draft {live_id, steps} · apply_draft {id} (จดของเดิมเป็นประวัติก่อน) · restore_version {id} (เหมือนกัน) · delete {id} · restore {id}
 *   mirror {site_id, floor_ids, axis} = พลิกตึก/ชั้นในผัง → จุดงานในเส้นทางจริง+ร่างพลิกตาม (ย้อน = เรียกซ้ำแกนเดิม)
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;
const TABLE = "erp_wh_flows";
const COLS = "id, site_id, kind, live_id, name, name_en, steps, sort, updated_at, updated_by_name";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class Bad extends Error { constructor(msg: string, public status = 400) { super(msg); } }
const toFlow = (r: Row): WhFlow => ({ ...(r as unknown as WhFlow), steps: cleanSteps(r.steps) });
function fail(e: unknown) {
  if (e instanceof Bad) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[wh-flows]", e);
  return NextResponse.json({ error: "ทำรายการไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
}
/** ข้อผิดพลาดจากฐานข้อมูล → ข้อความคน (ตารางยังไม่ถูกสร้าง = บอกตรง ๆ) */
function dbErr(error: { code?: string; message?: string }): Error {
  if (error.code === "42P01" || error.code === "PGRST205") return new Bad("ระบบ Workflow ยังไม่เปิดใช้ (ยังไม่ได้สร้างที่เก็บข้อมูล)", 503);
  return new Error(error.message ?? "db");
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  try {
    const admin = supabaseAdmin(), q = request.nextUrl.searchParams;
    const vid = q.get("versions");
    if (vid) {
      if (!UUID.test(vid)) throw new Bad("ไม่พบเส้นทางนี้", 404);
      const { data, error } = await admin.from(TABLE).select(COLS).eq("live_id", vid).eq("kind", "version").is("deleted_at", null).order("created_at", { ascending: false }).limit(50);
      if (error) throw dbErr(error);
      return NextResponse.json({ versions: (data ?? []).map((r) => toFlow(r as Row)) });
    }
    const site = q.get("site") ?? "";
    if (!UUID.test(site)) throw new Bad("ไม่ได้ระบุสาขา");
    const [fl, tr, dp, wo, canEdit, em, world] = await Promise.all([
      admin.from(TABLE).select(COLS).eq("site_id", site).in("kind", ["live", "draft"]).is("deleted_at", null).order("sort").order("created_at").limit(500),
      admin.from(TABLE).select(COLS).eq("site_id", site).in("kind", ["live", "draft"]).not("deleted_at", "is", null).order("deleted_at", { ascending: false }).limit(30),
      admin.from("departments").select("id, name, name_en, status, manager_employee_id").order("display_order"),
      // งานค้าง = ใบจ่ายงานที่ยังไม่ส่งคืนครบ
      fetchAllPages<Row>((a, z) => admin.from("mo_work_orders").select("id, mo_no, department_id, qty, received_qty").eq("is_active", true).eq("status", "dispatched").not("department_id", "is", null).order("id").range(a, z) as unknown as PromiseLike<PageResult<Row>>, { strict: true }),
      apiCan(request, "stock.layout_edit"),
      admin.from("employees").select("id, employee_code, nickname, first_name_th, last_name_th, first_name, last_name, department_id, gender, avatar_config").eq("employment_status", "active").is("resign_date", null).limit(1000),
      loadAvatarWorld(admin).catch(() => null),   // คลังตัวละครล่ม = ยังใช้ผังได้ (คนเป็นหมุด)
    ]);
    for (const x of [fl, tr, dp, em]) if (x.error) throw dbErr(x.error);
    // ใบสั่งผลิตที่ปิด/ยกเลิก/ลบไปแล้ว ไม่นับเป็นงานค้าง
    const nos = [...new Set(wo.map((w) => String(w.mo_no)))], open = new Set<string>();
    for (let i = 0; i < nos.length; i += 150) {
      const { data, error } = await admin.from("manufacturing_orders").select("mo_no, status").in("mo_no", nos.slice(i, i + 150)).eq("is_active", true);
      if (error) throw dbErr(error);
      for (const m of data ?? []) if (m.status !== "done" && m.status !== "cancelled") open.add(String(m.mo_no));
    }
    const by = new Map<string, FlowDeptLoad>();
    for (const w of wo) {
      const left = Number(w.qty ?? 0) - Number(w.received_qty ?? 0);
      if (!(left > 0) || !open.has(String(w.mo_no))) continue;
      const k = String(w.department_id), v = by.get(k) ?? { department_id: k, pieces: 0, orders: 0 };
      v.pieces += left; v.orders += 1; by.set(k, v);
    }
    const heads = new Set((dp.data ?? []).map((d) => d.manager_employee_id).filter(Boolean));
    const people: FlowPerson[] = ((em.data ?? []) as Row[]).map((e) => {
      const id = String(e.id), nick = String(e.nickname ?? "").trim(), full = [e.first_name_th, e.last_name_th].filter(Boolean).join(" ").trim() || [e.first_name, e.last_name].filter(Boolean).join(" ").trim();
      const department_id = (e.department_id as string) ?? null;
      return {
        id, name: full || nick || String(e.employee_code ?? "—"), nickname: nick || null, code: (e.employee_code as string) ?? null, department_id,
        chibi: world ? resolvePersonChibi(world, { id, avatar_config: e.avatar_config, department_id, gender: e.gender, head: heads.has(id) }) : null,
        // ตัว 3D ตอนนี้มีแต่ผู้หญิง (เจ้าของเลือกแบบ ก: ผู้ชาย = จิบิ 2D ไปก่อน) · ไม่ส่งเพศออกไปตรง ๆ
        look3d: genderFromEmployee(e.gender) === "f" ? lookFor(id) : null,
      };
    }).sort((a, b) => (a.nickname || a.name).localeCompare(b.nickname || b.name, "th"));
    const out: FlowResponse = {
      people,
      flows: (fl.data ?? []).map((r) => toFlow(r as Row)), trash: (tr.data ?? []).map((r) => toFlow(r as Row)), loads: [...by.values()], canEdit,
      departments: (dp.data ?? []).filter((d) => d.name && d.status !== "inactive").map((d) => ({ id: d.id, name: d.name, name_en: d.name_en ?? null })),
    };
    return NextResponse.json(out);
  } catch (e) { return fail(e); }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.layout_edit"); if (denied) return denied;
  try {
    const admin = supabaseAdmin(), body = ((await request.json().catch(() => null)) ?? {}) as Row, action = String(body.action ?? "");
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const actorId = user?.id ?? null, actorName = user?.email ?? null, by = String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? user?.email ?? "") || null;
    const read = async (id: unknown, trash = false): Promise<WhFlow> => {
      if (!UUID.test(String(id))) throw new Bad("ไม่พบเส้นทางนี้", 404);
      const q = admin.from(TABLE).select(COLS).eq("id", String(id));
      const { data, error } = await (trash ? q : q.is("deleted_at", null)).maybeSingle();
      if (error) throw dbErr(error);
      if (!data) throw new Bad("ไม่พบเส้นทางนี้ (อาจถูกลบไปแล้ว)", 404);
      return toFlow(data as Row);
    };
    const log = (act: string, f: Pick<WhFlow, "id" | "name">, before: Row | null, after: Row, extra: Row = {}) =>
      writeAudit(admin, { action: act, entityType: "wh_flow", entityId: f.id, actorId, actorName, metadata: { label: f.name, ...extra, changes: auditDiff(before, after) } });
    /** ขั้นทุกขั้นต้องอยู่ในชั้นของสาขานี้ */
    const checkFloors = async (siteId: string, steps: FlowStep[]) => {
      const ids = [...new Set(steps.map((s) => s.floor_id))]; if (!ids.length) return;
      const [f, b] = await Promise.all([admin.from("erp_wh_floors").select("id, building_id").in("id", ids).is("deleted_at", null), admin.from("erp_wh_buildings").select("id").eq("site_id", siteId).is("deleted_at", null)]);
      if (f.error || b.error) throw dbErr((f.error ?? b.error)!);
      const ok = new Set((b.data ?? []).map((x) => x.id));
      if ((f.data ?? []).filter((x) => ok.has(x.building_id)).length !== ids.length) throw new Bad("มีขั้นที่อยู่บนชั้นที่ถูกลบไปแล้ว — ย้ายขั้นนั้นไปชั้นอื่นก่อน");
    };
    const insert = async (row: Row): Promise<WhFlow> => {
      const { data, error } = await admin.from(TABLE).insert({ ...row, created_by: actorId, updated_by_name: by }).select(COLS).single();
      if (error) throw dbErr(error);
      return toFlow(data as Row);
    };
    /** แก้แบบกันทับกัน: updated_at ต้องยังเป็นค่าที่อ่านมา */
    const update = async (f: WhFlow, patch: Row): Promise<WhFlow> => {
      const { data, error } = await admin.from(TABLE).update({ ...patch, updated_by_name: by, updated_at: new Date().toISOString() }).eq("id", f.id).eq("updated_at", f.updated_at).select(COLS).maybeSingle();
      if (error) throw dbErr(error);
      if (!data) throw new Bad("มีคนอื่นแก้เส้นทางนี้ไปก่อนแล้ว — โหลดใหม่แล้วลองอีกครั้ง", 409);
      return toFlow(data as Row);
    };
    /** เปลี่ยนเส้นทางจริงทั้งชุด โดยจดชุดเดิมไว้ในประวัติก่อน */
    const replaceLive = async (live: WhFlow, steps: FlowStep[]): Promise<WhFlow> => {
      await checkFloors(live.site_id, steps);
      const ver = await insert({ site_id: live.site_id, kind: "version", live_id: live.id, name: live.name, name_en: live.name_en, steps: live.steps });
      try { return await update(live, { steps }); }
      catch (e) { await admin.from(TABLE).update({ deleted_at: new Date().toISOString() }).eq("id", ver.id); throw e; }
    };

    if (action === "save") {
      const v = (body.flow ?? {}) as Row, name = String(v.name ?? "").trim().slice(0, 80), name_en = String(v.name_en ?? "").trim().slice(0, 80), steps = cleanSteps(v.steps);
      if (!name) throw new Bad("ใส่ชื่อเส้นทางก่อน");
      if (Array.isArray(v.steps) && v.steps.length !== steps.length) throw new Bad("ข้อมูลขั้นตอนไม่ครบ หรือเกิน 30 ขั้น");
      if (!UUID.test(String(v.id)) || !UUID.test(String(v.site_id))) throw new Bad("ข้อมูลเส้นทางไม่ครบ");
      await checkFloors(String(v.site_id), steps);
      if (!body.base) {
        const flow = await insert({ id: v.id, site_id: v.site_id, kind: "live", name, name_en, steps });
        await log("create", flow, null, { name, name_en, steps });
        return NextResponse.json({ flow });
      }
      const old = await read(v.id);
      if (old.kind === "version") throw new Bad("ประวัติแก้ไม่ได้");
      if (old.site_id !== v.site_id) throw new Bad("เส้นทางนี้อยู่คนละสาขา");
      const flow = await update({ ...old, updated_at: String(body.base) }, { name, name_en, steps });
      await log("update", flow, { name: old.name, name_en: old.name_en, steps: old.steps }, { name, name_en, steps });
      return NextResponse.json({ flow });
    }
    if (action === "create_draft") {
      const live = await read(body.live_id); if (live.kind !== "live") throw new Bad("ทำร่างได้จากเส้นทางจริงเท่านั้น");
      const steps = Array.isArray(body.steps) ? cleanSteps(body.steps) : live.steps;
      await checkFloors(live.site_id, steps);
      const flow = await insert({ site_id: live.site_id, kind: "draft", live_id: live.id, name: live.name, name_en: live.name_en, steps });
      await log("create", flow, null, { steps }, { draft_of: live.id });
      return NextResponse.json({ flow });
    }
    if (action === "apply_draft" || action === "restore_version") {
      const src = await read(body.id);
      if (src.kind !== (action === "apply_draft" ? "draft" : "version") || !src.live_id) throw new Bad("ใช้รายการนี้ไม่ได้");
      const live = await read(src.live_id), flow = await replaceLive(live, src.steps);
      if (action === "apply_draft") { const { error } = await admin.from(TABLE).update({ deleted_at: new Date().toISOString() }).eq("id", src.id); if (error) console.error("[wh-flows] ปิดร่างไม่ได้", error); }
      await log(action, flow, { steps: live.steps }, { steps: flow.steps }, { from: src.id });
      return NextResponse.json({ flow });
    }
    if (action === "mirror") {
      const ids = (Array.isArray(body.floor_ids) ? body.floor_ids.map(String) : []).filter((x) => UUID.test(x)).slice(0, 60), axis = body.axis;
      if (!isMirrorAxis(axis) || !ids.length || !UUID.test(String(body.site_id))) throw new Bad("ข้อมูลการพลิกไม่ครบ");
      const [f, b, w] = await Promise.all([admin.from("erp_wh_floors").select("id, building_id").in("id", ids), admin.from("erp_wh_buildings").select("id, width, depth").eq("site_id", String(body.site_id)),
        admin.from(TABLE).select(COLS).eq("site_id", String(body.site_id)).in("kind", ["live", "draft"]).is("deleted_at", null).limit(500)]);
      for (const x of [f, b, w]) if (x.error) throw dbErr(x.error);
      const size = new Map((b.data ?? []).map((x) => [String(x.id), { width: Number(x.width), depth: Number(x.depth) }]));
      const floors = new Map((f.data ?? []).flatMap((x) => { const s = size.get(String(x.building_id)); return s ? [[String(x.id), s] as const] : []; }));
      const todo = (w.data ?? []).map((r) => toFlow(r as Row)).filter((x) => x.steps.some((s) => floors.has(s.floor_id))), done: { old: WhFlow; now: WhFlow }[] = [];
      try { for (const old of todo) done.push({ old, now: await update(old, { steps: mirrorSteps(old.steps, floors, axis) }) }); }
      catch (e) { for (const d of done) await update(d.now, { steps: d.old.steps }).catch((x) => console.error("[wh-flows] คืนจุดงานไม่ได้", x)); throw e; }   // ได้ทั้งหมดหรือไม่ได้เลย
      for (const d of done) await log("update", d.now, { steps: d.old.steps }, { steps: d.now.steps }, { mirror: axis });
      return NextResponse.json({ count: done.length });
    }
    if (action === "delete" || action === "restore") {
      const f = await read(body.id, action === "restore"), at = action === "delete" ? new Date().toISOString() : null;
      const { error } = await admin.from(TABLE).update({ deleted_at: at }).eq("id", f.id);
      if (error) throw dbErr(error);
      await log(action, f, null, { deleted_at: at });
      return NextResponse.json({ ok: true });
    }
    throw new Bad("ไม่รู้จักคำสั่งนี้");
  } catch (e) { return fail(e); }
}
