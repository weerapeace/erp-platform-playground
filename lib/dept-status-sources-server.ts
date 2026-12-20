/**
 * 📊 ตัวอ่านสถานะของแต่ละหน้าในเมนู (ใช้โดย lib/dept-status-server เท่านั้น)
 *   key = path ของหน้า (ไม่รวม ?query) ตรงกับ erp_menu_items.href → การ์ดของหน้านั้นมีตัวเลข
 *   แต่ละตัวคืน: counts (ตัวเลขต่อสถานะ) + rows (เฉพาะงานที่ยังเปิด — แถวละ คนทำ/สถานะ/กำหนด/เลยกี่วัน/คืบหน้า/ลิงก์)
 *   เพิ่มหน้าใหม่ = เพิ่ม 1 ตัวในนี้ · อ่านอย่างเดียว (ห้ามเขียนข้อมูลจากที่นี่)
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { NOT_PLATFORM_WH_OR } from "@/lib/platform-warehouse";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadMaterialReadiness, type ReadinessMo } from "@/lib/mo-material-readiness-server";
import { PO_STATUS_LABEL } from "@/lib/po-status";
import { SO_STATUS } from "@/lib/so-status";
import { openLink } from "@/lib/open-link";
import { PLATFORM_ORDER_STATUS_META, REPORT_ONLY_SOURCES, isPlatformOrderStatus, needsAction } from "@/lib/platform-order-status";
import { taskAssigneesMap } from "@/lib/creative-tasks-server";
import type { CanFn } from "@/lib/menu-pages-server";
import { bkkToday, daysOverdue, stageProgress, toneFromColor, workflowProgress, type StatusCard, type StatusCount, type StatusRow } from "@/lib/dept-status";

type Admin = ReturnType<typeof supabaseAdmin>;
export type SourceResult = Pick<StatusCard, "counts" | "rows"> & Partial<Pick<StatusCard, "ownerKind" | "bulkDue" | "note" | "inTotals">>;
export type StatusSource = { perm?: string; /** คำที่ผู้ใช้/AI อาจเรียกหน้านี้ (ใช้กับ list_page_items) */ aliases?: string[]; load: (ctx: { admin: Admin; can: CanFn }) => Promise<SourceResult> };

/** path ของหน้า (ตัด ?query และ / ท้าย) */
export const sourceKeyOf = (href: string) => (href.split("?")[0] || "/").replace(/\/+$/, "") || "/";


/** ใบงานออกแบบ (Design Dashboard) — Part B ของสเปก */
async function designSheets({ admin }: { admin: Admin }): Promise<SourceResult> {
  const [st, sh] = await Promise.all([
    admin.from("erp_workflow_states").select("state_key, label, is_terminal, color, sort_order").eq("entity_type", "design_sheet").order("sort_order"),
    admin.from("design_sheets").select("id, code, name, status, deadline, created_by, brand:brands!brand_id(name)").eq("is_active", true).limit(2000),
  ]);
  if (st.error) throw new Error(st.error.message);
  if (sh.error) throw new Error(sh.error.message);
  const states = (st.data ?? []) as { state_key: string; label: string; is_terminal: boolean; color: string | null }[];
  const open = states.filter((s) => !s.is_terminal);
  const byKey = new Map(states.map((s) => [s.state_key, s]));

  type Sheet = { id: string; code: string | null; name: string | null; status: string | null; deadline: string | null; created_by: string | null; brand: { name: string } | { name: string }[] | null };
  const sheets = (sh.data ?? []) as Sheet[];
  const openSheets = sheets.filter((s) => !s.status || !byKey.get(s.status)?.is_terminal);

  const creatorIds = [...new Set(openSheets.map((s) => s.created_by).filter((v): v is string => !!v))];
  const names = new Map<string, string>();
  if (creatorIds.length) {
    const { data } = await admin.from("user_profiles").select("id, display_name, username").in("id", creatorIds);
    for (const u of (data ?? []) as { id: string; display_name: string | null; username: string | null }[]) names.set(u.id, u.display_name || u.username || "");
  }

  const today = bkkToday();
  const rows: StatusRow[] = openSheets.map((s) => {
    const state = s.status ? byKey.get(s.status) : undefined;
    const brand = Array.isArray(s.brand) ? s.brand[0]?.name : s.brand?.name;
    return {
      id: s.id, code: s.code, title: s.name || "(ไม่มีชื่อ)",
      owner: s.created_by ? names.get(s.created_by) || null : null,
      status: state?.label ?? s.status ?? "ไม่ระบุ", statusKey: s.status ?? "",
      tone: toneFromColor(state?.color),
      due: s.deadline, daysOverdue: daysOverdue(s.deadline, today),
      progress: workflowProgress(s.status, states),
      href: `/master/design-dashboard/sheet/${s.id}`,
      brand: brand ?? null,
    };
  });
  const counts: StatusCount[] = open
    .map((s) => ({ key: s.state_key, label: s.label, n: openSheets.filter((x) => x.status === s.state_key).length, tone: toneFromColor(s.color) }))
    .filter((c) => c.n > 0);
  return {
    counts, rows, ownerKind: "creator",
    bulkDue: { api: "/api/design-sheets/{id}", field: "deadline" },
    note: "ใบงานยังไม่มีช่องคนทำ — คอลัมน์ 'คน' = ผู้สร้างใบงาน",
  };
}


// ── ผลิต (Part C) ─────────────────────────────────────────────

const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined);
/** รวมชื่อคนทำหลายคนให้สั้น: "โต๊ะโด่ง, โต๊ะเอ +2" */
export function joinOwners(names: (string | null | undefined)[]): string | null {
  const u = [...new Set(names.map((n) => (n ?? "").trim()).filter(Boolean))];
  if (!u.length) return null;
  return u.length <= 2 ? u.join(", ") : `${u.slice(0, 2).join(", ")} +${u.length - 2}`;
}

const MO_STATUS: Record<string, { label: string; tone: StatusCount["tone"] }> = {
  draft: { label: "ร่าง (ยังไม่ยืนยัน)", tone: "neutral" },
  confirmed: { label: "ยืนยันแล้ว / กำลังผลิต", tone: "info" },
};
/** คืบหน้าใบสั่งผลิต จากขั้นที่ติ๊กแล้ว: เบิกวัตถุดิบ · เตรียม · ตัด · รับของเสร็จ (ขั้นที่ข้ามนับว่าผ่าน) */
export function moProgress(m: { materials_issued?: boolean | null; prep_done?: boolean | null; cut_done?: boolean | null; finished_received?: boolean | null; skipped_stages?: Record<string, unknown> | null }): number {
  const sk = m.skipped_stages ?? {};
  const steps: [string, boolean | null | undefined][] = [["materials", m.materials_issued], ["prep", m.prep_done], ["cut", m.cut_done], ["finished", m.finished_received]];
  const done = steps.filter(([k, v]) => v || sk[k]).length;
  return done >= 4 ? 100 : Math.max(5, done * 25);
}

/** ใบสั่งผลิต (MO) ที่ยังไม่เสร็จ — คนทำ = ผู้รับงานจากใบจ่ายงานที่ยังเปิดอยู่ */
async function manufacturingOrders({ admin }: { admin: Admin }): Promise<SourceResult> {
  const [mo, wo] = await Promise.all([
    admin.from("manufacturing_orders")
      .select("id, mo_no, product_sku, product_name, qty, status, due_date, internal_due_date, materials_issued, prep_done, cut_done, finished_received, skipped_stages")
      .eq("is_active", true).in("status", Object.keys(MO_STATUS)).limit(3000),
    admin.from("mo_work_orders").select("mo_no, assignee_name, department_name").eq("is_active", true).eq("status", "dispatched").limit(5000),
  ]);
  if (mo.error) throw new Error(mo.error.message);
  if (wo.error) throw new Error(wo.error.message);
  const owners = new Map<string, string[]>();
  for (const w of (wo.data ?? []) as { mo_no: string | null; assignee_name: string | null; department_name: string | null }[]) {
    if (!w.mo_no) continue;
    const l = owners.get(w.mo_no) ?? []; l.push(w.assignee_name || w.department_name || ""); owners.set(w.mo_no, l);
  }
  type Mo = { id: string; mo_no: string | null; product_sku: string | null; product_name: string | null; qty: number | null; status: string; due_date: string | null; internal_due_date: string | null;
    materials_issued: boolean | null; prep_done: boolean | null; cut_done: boolean | null; finished_received: boolean | null; skipped_stages: Record<string, unknown> | null };
  const list = (mo.data ?? []) as Mo[];
  const today = bkkToday();
  const rows: StatusRow[] = list.map((m) => {
    const due = m.internal_due_date || m.due_date;   // กำหนดงานภายในก่อน ไม่มีค่อยใช้นัดส่งลูกค้า
    const st = MO_STATUS[m.status];
    return {
      id: m.id, code: m.mo_no, title: `${m.product_name || m.product_sku || "(ไม่มีชื่อ)"}${m.qty ? ` × ${m.qty}` : ""}`,
      owner: m.mo_no ? joinOwners(owners.get(m.mo_no) ?? []) : null, editDue: m.internal_due_date,
      status: st?.label ?? m.status, statusKey: m.status, tone: st?.tone ?? "neutral",
      due, daysOverdue: daysOverdue(due, today), progress: moProgress(m),
      href: `/master/work-board?mo=${m.id}`, brand: null, sku: m.product_sku, qty: m.qty ?? null,
    };
  });
  const counts: StatusCount[] = Object.entries(MO_STATUS).map(([key, v]) => ({ key, label: v.label, n: list.filter((m) => m.status === key).length, tone: v.tone })).filter((c) => c.n > 0);
  return {
    counts, rows, ownerKind: "assignee",
    bulkDue: { api: "/api/mo/set-due-date", method: "POST", idInBody: true, field: "internal_due_date", extra: { cascade: false }, perm: "products.edit" },
    note: "กำหนด = กำหนดส่งงานภายใน (ไม่มีจะใช้วันนัดส่งลูกค้า) · ปุ่มตั้งกำหนดส่งแก้เฉพาะกำหนดภายในของใบสั่งผลิต ไม่ไล่แก้ใบจ่ายงาน",
  };
}

const WO_STAGE: Record<string, string> = { cut: "ตัด/เตรียม", assemble: "ประกอบ/เย็บ" };
/** ใบจ่ายงาน (บอร์ดจ่ายงาน) ที่ยังอยู่กับช่าง/โต๊ะ — ใครทำอะไรอยู่ */
async function workOrders({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("mo_work_orders")
    .select("id, wo_no, mo_no, product_sku, product_name, stage, assignee_name, department_name, qty, received_qty, qc_pulled_qty, due_date")
    .eq("is_active", true).eq("status", "dispatched").limit(5000);
  if (error) throw new Error(error.message);
  type Wo = { id: string; wo_no: string | null; mo_no: string | null; product_sku: string | null; product_name: string | null; stage: string | null; assignee_name: string | null; department_name: string | null; qty: number | null; received_qty: number | null; qc_pulled_qty: number | null; due_date: string | null };
  const list = (data ?? []) as Wo[];
  const moNos = [...new Set(list.map((w) => w.mo_no).filter((v): v is string => !!v))];
  const moId = new Map<string, string>();
  for (let i = 0; i < moNos.length; i += 300) {
    const { data: m } = await admin.from("manufacturing_orders").select("id, mo_no").in("mo_no", moNos.slice(i, i + 300));
    for (const r of (m ?? []) as { id: string; mo_no: string }[]) moId.set(r.mo_no, r.id);
  }
  const today = bkkToday();
  const rows: StatusRow[] = list.map((w) => {
    const got = (w.received_qty ?? 0) + (w.qc_pulled_qty ?? 0);
    const stage = WO_STAGE[w.stage ?? ""] ?? w.stage ?? "งาน";
    const id = w.mo_no ? moId.get(w.mo_no) : undefined;
    return {
      id: w.id, code: w.wo_no, title: `${w.product_name || w.product_sku || "(ไม่มีชื่อ)"} · ${stage}`,
      owner: w.assignee_name || w.department_name || null,
      status: got > 0 ? "ส่งคืนบางส่วน" : "อยู่กับช่าง", statusKey: got > 0 ? "partial" : "dispatched", tone: got > 0 ? "warning" : "info",
      due: w.due_date, daysOverdue: daysOverdue(w.due_date, today),
      progress: w.qty ? Math.min(95, Math.max(5, Math.round((got / w.qty) * 100))) : null,
      href: id ? `/master/work-board?mo=${id}` : "/master/work-board", brand: null, sku: w.product_sku, qty: w.qty ?? null,
    };
  });
  const n = (k: string) => rows.filter((r) => r.statusKey === k).length;
  const counts: StatusCount[] = [
    { key: "dispatched", label: "อยู่กับช่าง", n: n("dispatched"), tone: "info" as const },
    { key: "partial", label: "ส่งคืนบางส่วน", n: n("partial"), tone: "warning" as const },
  ].filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee", bulkDue: { api: "/api/mo/work-orders/{id}", field: "due_date", perm: "work_board.dispatch" } };
}

/** ปฏิทินนัดส่ง (เหมือนหน้าแผนก QC) — ไม่ใช่หน้าในเมนู ใช้กับกล่องปฏิทินทีวีเท่านั้น (เจ้าของเลือก 2026-12-20)
 *  ข้อมูลชุดเดียวกับ BoardCalendar ในหน้า QC: customer = นัดส่งลูกค้า (ใบสั่งผลิต due_date · แบ่งงวด = ทีละงวดที่ยังไม่ส่ง)
 *  worker = ช่างนัดส่ง (ใบจ่ายงานที่อยู่กับช่าง due_date + ใบสั่งผลิตที่ยังไม่จ่าย internal_due_date)
 *  สี: อยู่ QC แล้ว (คิวรอตรวจ/ของบนชั้น QC) = qc · เลยนัด = late · อื่น ๆ = worker */
export const QC_DELIVERY_CAL_KEY = "/master/qc-warehouse/calendar";
async function qcDeliveryCalendar({ admin }: { admin: Admin }): Promise<SourceResult> {
  const [mo, wo, it] = await Promise.all([
    admin.from("manufacturing_orders").select("id, mo_no, product_sku, product_name, qty, due_date, internal_due_date").eq("is_active", true).not("status", "in", "(cancelled,done)").limit(1000),
    admin.from("mo_work_orders").select("id, wo_no, mo_no, product_sku, product_name, assignee_name, department_name, qty, received_qty, qc_pulled_qty, due_date, status").eq("is_active", true).neq("status", "cancelled").limit(5000),
    admin.from("qc_warehouse_items").select("mo_no").limit(5000),
  ]);
  if (mo.error) throw new Error(mo.error.message);
  if (wo.error) throw new Error(wo.error.message);
  type Mo = { id: string; mo_no: string; product_sku: string | null; product_name: string | null; qty: number | null; due_date: string | null; internal_due_date: string | null };
  type Wo = { id: string; wo_no: string | null; mo_no: string | null; product_sku: string | null; product_name: string | null; assignee_name: string | null; department_name: string | null; qty: number | null; received_qty: number | null; qc_pulled_qty: number | null; due_date: string | null; status: string | null };
  const mos = (mo.data ?? []) as Mo[];
  const wos = (wo.data ?? []) as Wo[];
  const atQc = new Set<string>([
    ...wos.filter((w) => (w.received_qty ?? 0) - (w.qc_pulled_qty ?? 0) > 0).map((w) => w.mo_no ?? ""),
    ...((it.data ?? []) as { mo_no: string | null }[]).map((i) => i.mo_no ?? ""),
  ].filter(Boolean));
  const moIds = mos.map((m) => m.id);
  const plans: { id: string; mo_id: string; due_date: string | null; qty: number | null }[] = [];
  for (let i = 0; i < moIds.length; i += 300) {
    const { data } = await admin.from("mo_delivery_plan").select("id, mo_id, due_date, qty").in("mo_id", moIds.slice(i, i + 300)).eq("shipped", false);
    plans.push(...((data ?? []) as typeof plans));
  }
  const plansByMo = new Map<string, typeof plans>();
  for (const p of plans) plansByMo.set(p.mo_id, [...(plansByMo.get(p.mo_id) ?? []), p]);
  const today = bkkToday();
  const mark = (moNo: string | null, late: boolean): StatusRow["calMark"] => (moNo && atQc.has(moNo) ? "qc" : late ? "late" : "worker");
  const rows: StatusRow[] = [];
  const base = (id: string, code: string | null, sku: string | null, name: string | null) => ({
    id, code, title: name || sku || "(ไม่มีชื่อ)", progress: null, href: "/master/qc-warehouse#qc-sec-cal", brand: null, sku,
  });
  // นัดส่งลูกค้า
  for (const m of mos) {
    const lots = plansByMo.get(m.id);
    const list = lots?.length ? lots.map((p) => ({ id: `qcc-p-${p.id}`, due: p.due_date, qty: p.qty })) : [{ id: `qcc-m-${m.id}`, due: m.due_date, qty: m.qty }];
    for (const x of list) {
      const od = daysOverdue(x.due, today);
      const cm = mark(m.mo_no, (od ?? -1) > 0);
      rows.push({ ...base(x.id, m.mo_no, m.product_sku, m.product_name), owner: null, due: x.due, daysOverdue: od, qty: x.qty ?? null,
        status: cm === "qc" ? "อยู่ QC แล้ว" : cm === "late" ? "เลยนัดส่ง" : "ยังไม่ถึง QC", statusKey: cm ?? "worker", tone: cm === "qc" ? "success" : cm === "late" ? "danger" : "warning",
        calMark: cm, calKind: "customer" });
    }
  }
  // ช่างนัดส่ง
  const dispatchedMo = new Set(wos.map((w) => w.mo_no ?? "").filter(Boolean));
  for (const w of wos) {
    if (w.status !== "dispatched") continue;
    const od = daysOverdue(w.due_date, today);
    const cm = mark(w.mo_no, (od ?? -1) > 0);
    rows.push({ ...base(`qcw-${w.id}`, w.wo_no || w.mo_no, w.product_sku, w.product_name), owner: w.assignee_name || w.department_name || null, due: w.due_date, daysOverdue: od, qty: w.qty ?? null,
      status: cm === "qc" ? "อยู่ QC แล้ว" : cm === "late" ? "เลยนัดช่าง" : "อยู่กับช่าง", statusKey: cm ?? "worker", tone: cm === "qc" ? "success" : cm === "late" ? "danger" : "warning",
      calMark: cm, calKind: "worker" });
  }
  for (const m of mos) {
    if (dispatchedMo.has(m.mo_no) || !m.internal_due_date) continue;
    const od = daysOverdue(m.internal_due_date, today);
    const cm = mark(m.mo_no, (od ?? -1) > 0);
    rows.push({ ...base(`qcw-m-${m.id}`, m.mo_no, m.product_sku, m.product_name), owner: null, due: m.internal_due_date, daysOverdue: od, qty: m.qty ?? null,
      status: cm === "late" ? "เลยนัดช่าง" : "ยังไม่จ่ายงาน", statusKey: cm ?? "worker", tone: cm === "late" ? "danger" : "warning", calMark: cm, calKind: "worker" });
  }
  const n = (k: string) => rows.filter((r) => r.calKind === "customer" && r.statusKey === k).length;
  const counts: StatusCount[] = [
    { key: "qc", label: "อยู่ QC แล้ว", n: n("qc"), tone: "success" as const },
    { key: "worker", label: "ยังไม่ถึง QC", n: n("worker"), tone: "warning" as const },
    { key: "late", label: "เลยนัดส่ง", n: n("late"), tone: "danger" as const },
  ].filter((c) => c.n > 0);
  return { counts, rows, inTotals: false, note: "นับตามนัดส่งลูกค้า · กล่องปฏิทินเลือกได้ว่าจะใช้วันนัดส่งลูกค้าหรือช่างนัดส่ง" };
}

const PT_STATUS: { key: string; label: string; tone: StatusCount["tone"] }[] = [
  { key: "new", label: "รอรับงาน", tone: "neutral" },
  { key: "doing", label: "กำลังทำ", tone: "info" },
  { key: "fix", label: "ส่งกลับแก้", tone: "danger" },
  { key: "review", label: "รออนุมัติ", tone: "warning" },
];
/** ตั๋วงานช่าง Pattern ที่ยังไม่จบ */
async function patternTickets({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("pattern_tickets")
    .select("id, ticket_no, title, sku_code, status, due_date, assignee_name, requester_name")
    .in("status", PT_STATUS.map((s) => s.key)).limit(2000);
  if (error) throw new Error(error.message);
  type Pt = { id: string; ticket_no: string | null; title: string | null; sku_code: string | null; status: string; due_date: string | null; assignee_name: string | null; requester_name: string | null };
  const list = (data ?? []) as Pt[];
  const today = bkkToday();
  const keys = PT_STATUS.map((s) => s.key);
  const rows: StatusRow[] = list.map((t) => {
    const st = PT_STATUS.find((s) => s.key === t.status);
    return {
      id: t.id, code: t.ticket_no, title: t.title || t.sku_code || "(ไม่มีชื่อ)",
      owner: t.assignee_name || null,
      status: st?.label ?? t.status, statusKey: t.status, tone: st?.tone ?? "neutral",
      due: t.due_date, daysOverdue: daysOverdue(t.due_date, today),
      progress: stageProgress(t.status, keys, []),
      href: "/design/pattern-tickets", brand: null, sku: t.sku_code,
    };
  });
  const counts = PT_STATUS.map((s) => ({ key: s.key, label: s.label, n: list.filter((t) => t.status === s.key).length, tone: s.tone })).filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee" };
}

/** โกดัง QC — งานที่ช่างส่งคืนแล้วรอตรวจ (คิว) + ของเสีย/กำลังซ่อมบนชั้น (เงื่อนไขคิวเดียวกับ /api/qc-warehouse) */
async function qcWarehouse({ admin }: { admin: Admin }): Promise<SourceResult> {
  const [wo, it] = await Promise.all([
    admin.from("mo_work_orders").select("id, wo_no, mo_no, product_sku, product_name, assignee_name, department_name, received_qty, qc_pulled_qty, due_date").eq("is_active", true).gt("received_qty", 0).limit(5000),
    admin.from("qc_warehouse_items").select("id, mo_no, sku, sku_name, worker, qty, status, reason, repair_by").in("status", ["defect", "repairing"]).limit(5000),
  ]);
  if (wo.error) throw new Error(wo.error.message);
  if (it.error) throw new Error(it.error.message);
  const today = bkkToday();
  type Wo = { id: string; wo_no: string | null; mo_no: string | null; product_sku: string | null; product_name: string | null; assignee_name: string | null; department_name: string | null; received_qty: number | null; qc_pulled_qty: number | null; due_date: string | null };
  const queue = ((wo.data ?? []) as Wo[]).filter((w) => (w.received_qty ?? 0) - (w.qc_pulled_qty ?? 0) > 0);
  const rows: StatusRow[] = queue.map((w) => {
    const left = (w.received_qty ?? 0) - (w.qc_pulled_qty ?? 0);
    return {
      id: w.id, code: w.wo_no, title: `${w.product_name || w.product_sku || "(ไม่มีชื่อ)"} · รอตรวจ ${left} ชิ้น`,
      owner: w.assignee_name || w.department_name || null,
      status: "รอตรวจ QC", statusKey: "queue", tone: "warning",
      due: w.due_date, daysOverdue: daysOverdue(w.due_date, today), progress: null,
      href: "/master/qc-warehouse", brand: null, sku: w.product_sku, qty: left,
    };
  });
  type It = { id: string; mo_no: string | null; sku: string | null; sku_name: string | null; worker: string | null; qty: number | null; status: string; reason: string | null; repair_by: string | null };
  for (const i of (it.data ?? []) as It[]) {
    const repairing = i.status === "repairing";
    rows.push({
      id: `qc-${i.id}`, code: i.mo_no, title: `${i.sku_name || i.sku || "(ไม่มีชื่อ)"} × ${i.qty ?? 0}${i.reason ? ` · ${i.reason}` : ""}`,
      owner: (repairing ? i.repair_by : i.worker) || i.worker || null,
      status: repairing ? "กำลังซ่อม" : "ของเสีย รอจัดการ", statusKey: i.status, tone: repairing ? "info" : "danger",
      due: null, daysOverdue: null, progress: null, href: "/master/qc-warehouse", brand: null, sku: i.sku, qty: i.qty ?? null,
    });
  }
  const n = (k: string) => rows.filter((r) => r.statusKey === k).length;
  const counts: StatusCount[] = [
    { key: "queue", label: "รอตรวจ QC", n: n("queue"), tone: "warning" as const },
    { key: "defect", label: "ของเสีย รอจัดการ", n: n("defect"), tone: "danger" as const },
    { key: "repairing", label: "กำลังซ่อม", n: n("repairing"), tone: "info" as const },
  ].filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee", note: "คิวรอตรวจ = ช่างส่งคืนแล้วแต่ยังไม่ดึงเข้าโกดัง QC · ของเสีย/ซ่อมไม่มีกำหนดส่ง" };
}

/** สถานะความพร้อมวัตถุดิบของใบสั่งผลิต 1 ใบ (ป้ายในหน้าสถานะ) */
export function readinessStatus(m: Pick<ReadinessMo, "state" | "blocked">): { key: string; label: string; tone: StatusCount["tone"] } {
  if (m.state === "ready") return { key: "ready", label: "พร้อมผลิต", tone: "success" };
  if (m.state === "no_bom") return { key: "no_bom", label: "ยังไม่มีสูตร (BOM)", tone: "muted" };
  if (m.blocked) return { key: "blocked", label: "ติดของหลัก", tone: "danger" };
  return m.state === "waiting" ? { key: "waiting", label: "รอของ", tone: "warning" } : { key: "preparing", label: "กำลังเตรียม", tone: "info" };
}

/** ความพร้อมวัตถุดิบ / ของขาด — ใช้ตัวคำนวณเดียวกับหน้า /master/material-readiness · แถว = ใบที่ยังไม่พร้อม */
async function materialReadiness({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { summary, mos } = await loadMaterialReadiness(admin);
  const today = bkkToday();
  const tagged = mos.map((m) => ({ m, st: readinessStatus(m) }));
  const rows: StatusRow[] = tagged.filter((x) => x.st.key !== "ready").map(({ m, st }) => ({
    id: m.id, code: m.mo_no, title: `${m.product_name || m.product_sku || "(ไม่มีชื่อ)"}${m.missing_count ? ` · ขาด ${m.missing_count} รายการ` : ""}`,
    owner: null, status: st.label, statusKey: st.key, tone: st.tone,
    due: m.due_date, daysOverdue: daysOverdue(m.due_date, today),
    progress: m.state === "no_bom" ? null : m.pct,
    href: "/master/material-readiness", brand: null, sku: m.product_sku, qty: m.qty ?? null,
  }));
  const order = ["blocked", "waiting", "preparing", "no_bom", "ready"];
  const counts: StatusCount[] = order.map((k) => {
    const hit = tagged.filter((x) => x.st.key === k);
    return { key: k, label: hit[0]?.st.label ?? k, n: hit.length, tone: hit[0]?.st.tone ?? "neutral" };
  }).filter((c) => c.n > 0);
  return {
    counts, rows, ownerKind: "assignee", inTotals: false,
    note: `วัตถุดิบที่ขาด ${summary.missing_items} รายการ (สั่งซื้อแล้ว ${summary.missing_ordered}) · ใบที่พร้อมผลิตแล้วไม่แสดงในรายการ`,
  };
}

// ── จัดซื้อ (Part D) ─────────────────────────────────────────

/** อายุเอกสาร (วัน) นับจากวันที่สร้าง ตามเวลาไทย */
export function ageDays(createdAt: string | null | undefined, today = bkkToday()): number | null {
  if (!createdAt) return null;
  const d = new Date(new Date(createdAt).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(d)) / 86_400_000));
}

/** ใบขอซื้อที่รออนุมัติ (หน้า สั่งซื้อ/ออก PO) — ยังไม่มีกำหนด → บอกอายุในชื่อแทน */
async function purchaseRequests({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("purchase_requests_v2")
    .select("id, pr_no, item_name, qty, uom, requester, seller_name, created_at")
    .eq("is_active", true).eq("status", "waiting").order("created_at").limit(2000);
  if (error) throw new Error(error.message);
  type Pr = { id: string; pr_no: string | null; item_name: string | null; qty: number | null; uom: string | null; requester: string | null; seller_name: string | null; created_at: string | null };
  const today = bkkToday();
  const rows: StatusRow[] = ((data ?? []) as Pr[]).map((p) => {
    const age = ageDays(p.created_at, today);
    return {
      id: p.id, code: p.pr_no, title: `${p.item_name || "(ไม่มีชื่อ)"}${p.qty ? ` × ${p.qty}${p.uom ? ` ${p.uom}` : ""}` : ""}${age !== null ? ` · ขอมา ${age} วัน` : ""}`,
      owner: p.requester || null, status: "รออนุมัติ", statusKey: "waiting", tone: "warning",
      due: null, daysOverdue: null, progress: null, href: "/purchasing/orders", brand: p.seller_name || null,
    };
  });
  return { counts: rows.length ? [{ key: "waiting", label: "รออนุมัติ", n: rows.length, tone: "warning" }] : [], rows, ownerKind: "assignee", note: "คน = ผู้ขอซื้อ · แบรนด์ = ร้านที่จะซื้อ · ใบขอซื้อไม่มีกำหนดส่ง" };
}

const PO_OPEN = ["draft", "purchase", "confirmed", "partial"];
const PO_TONE: Record<string, StatusCount["tone"]> = { draft: "neutral", purchase: "info", confirmed: "info", partial: "warning" };
type PoHead = { id: string; po_no: string | null; seller_name: string | null; status: string; requester: string | null; expected_date: string | null; payment_status: string | null };

/** ใบสั่งซื้อที่ยังเปิด + % รับของจากบรรทัด */
async function openPurchaseOrders(admin: Admin, statuses: string[]): Promise<{ list: PoHead[]; got: Map<string, { qty: number; rec: number }> }> {
  const { data, error } = await admin.from("purchase_orders_v2")
    .select("id, po_no, seller_name, status, requester, expected_date, payment_status")
    .eq("is_active", true).in("status", statuses).limit(3000);
  if (error) throw new Error(error.message);
  const list = (data ?? []) as PoHead[];
  const got = new Map<string, { qty: number; rec: number }>();
  const ids = list.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data: ln, error: le } = await admin.from("purchase_order_lines_v2").select("po_id, qty, qty_received, line_status").in("po_id", ids.slice(i, i + 200)).eq("is_active", true).limit(10000);
    if (le) throw new Error(le.message);
    for (const l of (ln ?? []) as { po_id: string; qty: number | null; qty_received: number | null; line_status: string | null }[]) {
      if (l.line_status === "cancelled") continue;
      const g = got.get(l.po_id) ?? { qty: 0, rec: 0 };
      g.qty += Number(l.qty) || 0; g.rec += Number(l.qty_received) || 0; got.set(l.po_id, g);
    }
  }
  return { list, got };
}

function poRows(list: PoHead[], got: Map<string, { qty: number; rec: number }>): StatusRow[] {
  const today = bkkToday();
  return list.map((p) => {
    const g = got.get(p.id);
    const pct = g && g.qty > 0 ? Math.round((g.rec / g.qty) * 100) : 0;
    return {
      id: p.id, code: p.po_no, title: p.seller_name || "(ไม่ระบุร้าน)",
      owner: p.requester || null, status: PO_STATUS_LABEL[p.status] ?? p.status, statusKey: p.status, tone: PO_TONE[p.status] ?? "neutral",
      due: p.expected_date, daysOverdue: daysOverdue(p.expected_date, today),
      progress: p.status === "draft" ? null : Math.min(99, Math.max(5, pct)),
      href: `/purchasing/po-list?open=${p.id}`, brand: null,
    };
  });
}
const poCounts = (rows: StatusRow[]): StatusCount[] => {
  const m = new Map<string, StatusCount>();
  for (const r of rows) { const c = m.get(r.status) ?? { key: r.statusKey, label: r.status, n: 0, tone: r.tone }; c.n++; m.set(r.status, c); }
  return [...m.values()];
};

/** รายการใบสั่งซื้อ (PO) ที่ยังไม่จบ — ร่าง / สั่งแล้ว / รับบางส่วน */
async function purchaseOrders({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { list, got } = await openPurchaseOrders(admin, PO_OPEN);
  const rows = poRows(list, got);
  return { counts: poCounts(rows), rows, ownerKind: "assignee", note: "คน = ผู้ขอซื้อ · กำหนด = วันที่คาดว่าของเข้า · คืบหน้า = จำนวนที่รับแล้ว / ที่สั่ง" };
}

/** รอของเข้า — ใบที่สั่งกับร้านแล้วแต่ยังรับไม่ครบ (มุมมองย่อยของรายการ PO → ไม่นับซ้ำในยอดรวม) */
async function poReceiving({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { list, got } = await openPurchaseOrders(admin, ["purchase", "confirmed", "partial"]);
  const rows = poRows(list, got);
  return { counts: poCounts(rows), rows, ownerKind: "assignee", inTotals: false, note: "ใบที่สั่งแล้วรอรับของ (นับรวมอยู่ในการ์ดรายการใบสั่งซื้อแล้ว)" };
}

/** คำสั่งซื้อจากไลน์ที่ AI อ่านแล้วรอคนตรวจ */
async function lineOrderCaptures({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("purchase_order_captures")
    .select("id, platform, shop_name, order_no, order_date, total_paid, currency, created_at")
    .eq("status", "pending").order("created_at").limit(1000);
  if (error) throw new Error(error.message);
  type C = { id: string; platform: string | null; shop_name: string | null; order_no: string | null; order_date: string | null; total_paid: number | null; currency: string | null; created_at: string | null };
  const today = bkkToday();
  const rows: StatusRow[] = ((data ?? []) as C[]).map((c) => {
    const age = ageDays(c.created_at, today);
    return {
      id: c.id, code: c.order_no, title: `${c.shop_name || c.platform || "(ไม่ระบุร้าน)"}${age !== null ? ` · ส่งมา ${age} วัน` : ""}`,
      owner: null, status: "รอตรวจ", statusKey: "pending", tone: "warning",
      due: null, daysOverdue: null, progress: null, href: `/purchasing/line-orders?open=${c.id}`, brand: c.platform || null,
    };
  });
  return { counts: rows.length ? [{ key: "pending", label: "รอตรวจ", n: rows.length, tone: "warning" }] : [], rows, ownerKind: "assignee" };
}

// ── สต๊อก / คลัง (Part D) ─────────────────────────────────────

const fmtQty = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");
async function warehouseNames(admin: Admin): Promise<Map<string, string>> {
  const { data } = await admin.from("erp_playground_warehouses").select("id, code, name");
  return new Map(((data ?? []) as { id: string; code: string | null; name: string | null }[]).map((w) => [w.id, w.name || w.code || ""]));
}

/** สต๊อกที่ต้องแก้ (ยอดคงเหลือกลาง erp_playground_stock_balances): ติดลบ · จองเกินของที่มี */
async function stockProblems({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("erp_playground_stock_balances")
    .select("product_id, warehouse_id, qty_on_hand, qty_reserved, location_code")
    .or("qty_on_hand.lt.0,qty_reserved.gt.0").limit(5000);
  if (error) throw new Error(error.message);
  type B = { product_id: string; warehouse_id: string; qty_on_hand: number | null; qty_reserved: number | null; location_code: string | null };
  const bad = ((data ?? []) as B[]).filter((b) => (Number(b.qty_on_hand) || 0) < 0 || (Number(b.qty_reserved) || 0) > (Number(b.qty_on_hand) || 0));
  const ids = [...new Set(bad.map((b) => b.product_id))];
  const sku = new Map<string, { code: string; name: string | null }>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data: sk } = await admin.from("skus_v2").select("id, code, name_th").in("id", ids.slice(i, i + 300));
    for (const r of (sk ?? []) as { id: string; code: string; name_th: string | null }[]) sku.set(r.id, { code: r.code, name: r.name_th });
  }
  const wh = await warehouseNames(admin);
  const rows: StatusRow[] = bad.map((b) => {
    const on = Number(b.qty_on_hand) || 0, res = Number(b.qty_reserved) || 0;
    const neg = on < 0;
    const k = sku.get(b.product_id);
    return {
      id: `${b.product_id}:${b.warehouse_id}`, code: k?.code ?? null,
      title: `${k?.name || k?.code || "(ไม่พบสินค้า)"} · คงเหลือ ${fmtQty(on)}${res ? ` · จอง ${fmtQty(res)}` : ""}`,
      owner: null, status: neg ? "สต๊อกติดลบ" : "จองเกินของที่มี", statusKey: neg ? "negative" : "over_reserved", tone: neg ? "danger" : "warning",
      due: null, daysOverdue: null, progress: null, href: "/inventory", brand: wh.get(b.warehouse_id) || null, sku: k?.code ?? null,
    };
  });
  const n = (k: string) => rows.filter((r) => r.statusKey === k).length;
  const counts: StatusCount[] = [
    { key: "negative", label: "สต๊อกติดลบ", n: n("negative"), tone: "danger" as const },
    { key: "over_reserved", label: "จองเกินของที่มี", n: n("over_reserved"), tone: "warning" as const },
  ].filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee", note: "นับต่อ สินค้า × คลัง · แบรนด์ = คลัง · ติดลบ = ตัดออกมากกว่าที่รับเข้า (มักเป็นวัตถุดิบที่ยังไม่ได้รับเข้าในระบบ)" };
}

/** รอบนับสต๊อกที่ยังเปิดอยู่ */
async function stockCounts({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("erp_stock_counts").select("id, count_no, warehouse_id, status, actor, created_at").eq("status", "counting").eq("is_trial", false).order("created_at").limit(500);   // รอบทดลองไม่นับ (lib/stock-count-trial)
  if (error) throw new Error(error.message);
  const wh = await warehouseNames(admin);
  const today = bkkToday();
  const rows: StatusRow[] = ((data ?? []) as { id: string; count_no: string | null; warehouse_id: string | null; actor: string | null; created_at: string | null }[]).map((c) => {
    const age = ageDays(c.created_at, today);
    return {
      id: c.id, code: c.count_no, title: `นับ${c.warehouse_id ? wh.get(c.warehouse_id) || "คลัง" : "คลัง"}${age !== null ? ` · เปิดมา ${age} วัน` : ""}`,
      owner: c.actor || null, status: "กำลังนับ (ยังไม่ปรับยอด)", statusKey: "counting", tone: "info",
      due: null, daysOverdue: null, progress: null, href: "/inventory/count", brand: null,
    };
  });
  return { counts: rows.length ? [{ key: "counting", label: "กำลังนับ (ยังไม่ปรับยอด)", n: rows.length, tone: "info" }] : [], rows, ownerKind: "creator" };
}

// ── งาน WIP / คอนเทนต์ (Part D + จอทีวี) ─────────────────────────

const TASK_STATUS: { key: string; label: string; tone: StatusCount["tone"] }[] = [
  { key: "blocked", label: "ติดปัญหา", tone: "danger" },
  { key: "revision", label: "ต้องแก้", tone: "danger" },
  { key: "need_review", label: "รอตรวจ", tone: "warning" },
  { key: "listing_done", label: "ลงร้านครบ", tone: "info" },
  { key: "details_done", label: "รายละเอียดครบ", tone: "info" },
  { key: "in_progress", label: "กำลังทำ", tone: "info" },
  { key: "ready", label: "พร้อมทำ", tone: "neutral" },
  { key: "backlog", label: "รอคิว", tone: "muted" },
];
/** ป้ายประเภทงาน (erp_creative_options kind=task_type · key → label) — อ่านไม่ได้ = ว่าง (โชว์ key แทน) */
async function taskTypeLabels(admin: Admin): Promise<Map<string, string>> {
  const { data } = await admin.from("erp_creative_options").select("key, label").eq("kind", "task_type");
  return new Map(((data ?? []) as { key: string; label: string | null }[]).map((o) => [o.key, o.label || o.key]));
}
/** งานสร้างสรรค์/สินค้าที่ยังไม่จบ (กระดาน WIP) — คนทำ = ผู้รับงาน (ตัวเดียวกับรายการงาน) · คืบหน้า = ความพร้อมสินค้า x/8 */
async function creativeTasks({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("erp_creative_tasks")
    .select("id, task_no, title, status, task_type, due_date, readiness_done, readiness_total, brand:brands!brand_id(name)")
    .eq("is_active", true).in("status", TASK_STATUS.map((s) => s.key)).limit(3000);
  if (error) throw new Error(error.message);
  type T = { id: string; task_no: string | null; title: string | null; status: string; task_type: string | null; due_date: string | null; readiness_done: number | null; readiness_total: number | null; brand: { name: string } | { name: string }[] | null };
  const list = (data ?? []) as T[];
  const [asg, typeLabels] = await Promise.all([taskAssigneesMap(admin, list.map((t) => t.id)), taskTypeLabels(admin)]);
  const today = bkkToday();
  const rows: StatusRow[] = list.map((t) => {
    const st = TASK_STATUS.find((s) => s.key === t.status)!;
    const due = t.due_date ? t.due_date.slice(0, 10) : null;
    return {
      id: t.id, code: t.task_no, title: t.title || "(ไม่มีชื่อ)",
      owner: joinOwners((asg.get(t.id) ?? []).map((a) => a.label)),
      status: st.label, statusKey: t.status, tone: st.tone,
      due, daysOverdue: daysOverdue(due, today),
      progress: t.readiness_total ? Math.round(((t.readiness_done ?? 0) / t.readiness_total) * 100) : null,
      href: `/tasks?task=${t.id}`, brand: one(t.brand)?.name ?? null,
      jobType: t.task_type ? { key: t.task_type, label: typeLabels.get(t.task_type) ?? t.task_type } : null,
    };
  });
  const counts = TASK_STATUS.map((s) => ({ key: s.key, label: s.label, n: list.filter((t) => t.status === s.key).length, tone: s.tone })).filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee", note: "คืบหน้า = ความพร้อมข้อมูลสินค้า (ผลตรวจล่าสุดบนการ์ด)" };
}

const POST_STATUS: Record<string, { label: string; tone: StatusCount["tone"] }> = {
  draft: { label: "ร่าง (ยังไม่โพสต์)", tone: "neutral" },
  ready: { label: "พร้อมโพสต์", tone: "info" },
  scheduled: { label: "ตั้งเวลาแล้ว", tone: "info" },
};
/** โพสต์ในปฏิทินคอนเทนต์ที่ยังไม่ได้โพสต์ — กำหนด = วันที่ตั้งจะโพสต์ (เลยวันแล้วยังไม่โพสต์ = เลยกำหนด) */
async function contentPosts({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("erp_creative_content")
    .select("id, content_no, title, status, scheduled_at, assignee_ids, created_by, brand:brands!brand_id(name)")
    .eq("is_active", true).eq("is_template", false).in("status", Object.keys(POST_STATUS)).or(NOT_PROPOSAL_OR).limit(3000);
  if (error) throw new Error(error.message);
  type P = { id: string; content_no: string | null; title: string | null; status: string; scheduled_at: string | null; assignee_ids: string[] | null; created_by: string | null; brand: { name: string } | { name: string }[] | null };
  const list = (data ?? []) as P[];
  const uids = [...new Set(list.flatMap((p) => (p.assignee_ids ?? []).length ? p.assignee_ids ?? [] : p.created_by ? [p.created_by] : []))];
  const names = new Map<string, string>();
  if (uids.length) {
    const { data: us } = await admin.from("user_profiles").select("id, display_name, username").in("id", uids.slice(0, 1000));
    for (const u of (us ?? []) as { id: string; display_name: string | null; username: string | null }[]) names.set(u.id, u.display_name || u.username || "");
  }
  const today = bkkToday();
  const rows: StatusRow[] = list.map((p) => {
    const st = POST_STATUS[p.status];
    const due = p.scheduled_at ? new Date(new Date(p.scheduled_at).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : null;
    const who = (p.assignee_ids ?? []).length ? p.assignee_ids ?? [] : p.created_by ? [p.created_by] : [];
    return {
      id: p.id, code: p.content_no, title: p.title || "(ไม่มีชื่อ)",
      owner: joinOwners(who.map((u) => names.get(u))),
      status: st.label, statusKey: p.status, tone: st.tone,
      due, daysOverdue: daysOverdue(due, today), progress: null,
      href: `/tasks/content-calendar?content=${p.id}`, brand: one(p.brand)?.name ?? null,
    };
  });
  const counts = Object.entries(POST_STATUS).map(([key, v]) => ({ key, label: v.label, n: list.filter((p) => p.status === key).length, tone: v.tone })).filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee", note: "กำหนด = วันที่ตั้งจะโพสต์ · คน = ผู้รับผิดชอบโพสต์ (ไม่มี = ผู้สร้าง)" };
}

// ── ขาย ──

const SO_OPEN = ["draft", "confirmed", "in_production", "ready", "shipped"];
const SO_TONE: Record<string, StatusCount["tone"]> = { draft: "neutral", confirmed: "info", in_production: "warning", ready: "success", shipped: "success" };

/** ใบสั่งขายที่ยังไม่จบ (ไม่นับยกเลิก/เสร็จสิ้น/ถูกรวมเข้าใบอื่น) · กำหนด = วันนัดส่งลูกค้า */
async function salesOrders({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("so_orders")
    .select("id, order_no, status, customer_name, sale_person_name, due_date, company_code")
    .in("status", SO_OPEN).is("merged_into_id", null).order("due_date", { nullsFirst: false }).limit(3000);
  if (error) throw new Error(error.message);
  type So = { id: string; order_no: string | null; status: string; customer_name: string | null; sale_person_name: string | null; due_date: string | null; company_code: string | null };
  const today = bkkToday();
  const list = (data ?? []) as So[];
  const rows: StatusRow[] = list.map((o) => ({
    id: o.id, code: o.order_no, title: o.customer_name || "(ไม่ระบุลูกค้า)",
    owner: o.sale_person_name || null, status: SO_STATUS[o.status]?.label ?? o.status, statusKey: o.status, tone: SO_TONE[o.status] ?? "neutral",
    due: o.due_date, daysOverdue: o.status === "shipped" ? null : daysOverdue(o.due_date, today),
    progress: stageProgress(o.status, SO_OPEN, [{ key: "completed", done: true }]),
    href: `/sales/orders?open=${o.id}`, brand: o.company_code || null, editDue: o.due_date,
  }));
  return {
    counts: statusCounts(list.map((o) => o.status), SO_OPEN, (k) => SO_STATUS[k]?.label ?? k, (k) => SO_TONE[k] ?? "neutral"),
    rows, ownerKind: "assignee",
    bulkDue: { api: "/api/so-orders/due", method: "POST", field: "due_date", items: { key: "items", idField: "order_id" }, perm: "so.create" },
    note: "คน = พนักงานขาย · แบรนด์ = บริษัทที่ออกบิล · กำหนด = วันนัดส่งลูกค้า (จัดส่งแล้วไม่นับเลยกำหนด)",
  };
}

const QT_OPEN = ["draft", "sent"];
const QT_LABEL: Record<string, string> = { draft: "ร่าง", sent: "ส่งให้ลูกค้าแล้ว" };

/** ใบเสนอราคาที่ยังรอผล · กำหนด = วันหมดอายุราคา */
async function quotations({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("erp_playground_quotations")
    .select("id, quote_number, status, customer_name, sale_person_name, valid_until, quote_date")
    .in("status", QT_OPEN).order("valid_until", { nullsFirst: false }).limit(3000);
  if (error) throw new Error(error.message);
  type Qt = { id: string; quote_number: string | null; status: string; customer_name: string | null; sale_person_name: string | null; valid_until: string | null; quote_date: string | null };
  const today = bkkToday();
  const list = (data ?? []) as Qt[];
  const rows: StatusRow[] = list.map((q) => {
    const age = ageDays(q.quote_date, today);
    return {
      id: q.id, code: q.quote_number, title: `${q.customer_name || "(ไม่ระบุลูกค้า)"}${age !== null ? ` · ออกมา ${age} วัน` : ""}`,
      owner: q.sale_person_name || null, status: QT_LABEL[q.status] ?? q.status, statusKey: q.status, tone: q.status === "sent" ? "info" : "neutral",
      due: q.valid_until, daysOverdue: daysOverdue(q.valid_until, today), progress: q.status === "sent" ? 50 : null,
      href: `/quotations?open=${q.id}`, brand: null,
    };
  });
  return {
    counts: statusCounts(list.map((q) => q.status), QT_OPEN, (k) => QT_LABEL[k] ?? k, (k) => (k === "sent" ? "info" : "neutral")),
    rows, ownerKind: "assignee", note: "คน = พนักงานขาย · กำหนด = วันหมดอายุราคา (เลยกำหนด = ราคาหมดอายุแล้ว ยังไม่ได้ปิดใบ)",
  };
}

/** ออเดอร์ร้านออนไลน์ที่ยังต้องจัดส่ง — กติกาเดียวกับศูนย์ร้านออนไลน์ (needsAction) · กำหนด = วันที่ร้านกำหนดให้ส่ง (ship by) */
async function platformOrdersToShip({ admin }: { admin: Admin }): Promise<SourceResult> {
  type Po = { id: string; order_no: string | null; platform_id: string | null; brand_id: string | null; customer_name: string | null; status: string; platform_status: string | null; source: string | null; ship_by_at: string | null; ordered_at: string | null };
  const list: Po[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await admin.from("platform_orders")
      .select("id, order_no, platform_id, brand_id, customer_name, status, platform_status, source, ship_by_at, ordered_at")
      .in("status", ["new", "confirmed", "packed"]).or(`source.is.null,${REPORT_ONLY_SOURCES.map((x) => `source.neq.${x}`).join(",")}`)
      .or(NOT_PLATFORM_WH_OR)   // ส่งจากคลัง Shopee ไม่ใช่งานส่งของเรา (2026-12-17)
      .order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    list.push(...((data ?? []) as Po[]));
    if ((data ?? []).length < 1000) break;
  }
  const open = list.filter((o) => needsAction(o));
  const [pfs, brands] = await Promise.all([admin.from("erp_platforms").select("id, code, name_th"), admin.from("brands").select("id, name")]);
  const pfName = new Map(((pfs.data ?? []) as { id: string; code: string; name_th: string | null }[]).map((x) => [x.id, x.name_th || x.code]));
  const brandName = new Map(((brands.data ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const today = bkkToday();
  const keys = ["new", "confirmed", "packed"] as const;
  const toneOf = (k: string): StatusCount["tone"] => (k === "packed" ? "warning" : k === "confirmed" ? "info" : "neutral");
  const label = (k: string) => (isPlatformOrderStatus(k) ? PLATFORM_ORDER_STATUS_META[k].short : k);
  const rows: StatusRow[] = open.map((o) => {
    const due = o.ship_by_at ? bkkDateOf(o.ship_by_at) : null;
    return {
      id: o.id, code: o.order_no, title: `${(o.platform_id && pfName.get(o.platform_id)) || "ร้านออนไลน์"} · ${o.customer_name || "(ไม่ระบุผู้ซื้อ)"}`,
      owner: null, status: label(o.status), statusKey: o.status, tone: toneOf(o.status),
      due, daysOverdue: daysOverdue(due, today), progress: o.status === "packed" ? 80 : o.status === "confirmed" ? 40 : null,
      href: `/master/platform-orders/${o.id}`, brand: (o.brand_id && brandName.get(o.brand_id)) || null,
    };
  });
  return {
    counts: statusCounts(open.map((o) => o.status), [...keys], label, toneOf),
    rows, note: "นับแบบเดียวกับศูนย์ร้านออนไลน์ (ไม่นับออเดอร์ที่ยังไม่จ่าย/พักไว้ และออเดอร์จากเมล) · กำหนด = วันที่ร้านให้ส่งภายใน",
  };
}

/** คำสั่งพิเศษ (สลัก/การ์ด) ที่ยังไม่ทำ */
async function orderInstructions({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("order_instructions")
    .select("id, order_no, platform, customer_name, engrave_text, note, status, created_by_name, created_at, is_trial")
    .is("deleted_at", null).neq("status", "done").order("created_at").limit(2000);
  if (error) throw new Error(error.message);
  type Oi = { id: string; order_no: string | null; platform: string | null; customer_name: string | null; engrave_text: string | null; note: string | null; status: string | null; created_by_name: string | null; created_at: string | null; is_trial: boolean | null };
  const today = bkkToday();
  const list = ((data ?? []) as Oi[]).filter((o) => !o.is_trial);
  const rows: StatusRow[] = list.map((o) => {
    const age = ageDays(o.created_at, today);
    const what = o.engrave_text ? `สลัก "${o.engrave_text}"` : o.note || "คำสั่งพิเศษ";
    return {
      id: o.id, code: o.order_no, title: `${o.platform ? `${o.platform} · ` : ""}${what}${age !== null ? ` · สั่งมา ${age} วัน` : ""}`,
      owner: o.created_by_name || null, status: "ยังไม่ทำ", statusKey: o.status ?? "todo", tone: "warning",
      due: null, daysOverdue: null, progress: null, href: `/order-ops/instructions?s=orders&open=${o.id}`, brand: null,
    };
  });
  return { counts: rows.length ? [{ key: "todo", label: "ยังไม่ทำ", n: rows.length, tone: "warning" }] : [], rows, ownerKind: "assignee", note: "คน = คนที่บันทึกคำสั่ง · คำสั่งพิเศษไม่มีกำหนดของตัวเอง (ไปตามออเดอร์)" };
}

// ── บัญชี / การเงิน (กติกา "ยังค้างจ่าย/ค้างเก็บ" ตรงกับกระดานเงินสด lib/cashflow-server) ──

const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
const numOf = (v: unknown) => Number(v) || 0;
/** วันที่ (YYYY-MM-DD) + n วัน */
function addDays(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** ใบวางบิล: ยังไม่วางบิล + วางบิลแล้วรอเก็บเงิน · กำหนด = วันครบชำระ */
async function billingNotes({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("erp_playground_billing_notes")
    .select("id, bill_number, status, customer_name, due_date, grand_total, amount_due")
    .in("status", ["draft", "issued"]).order("due_date", { nullsFirst: false }).limit(3000);
  if (error) throw new Error(error.message);
  type Bn = { id: string; bill_number: string | null; status: string; customer_name: string | null; due_date: string | null; grand_total: number | null; amount_due: number | null };
  const today = bkkToday();
  const LABEL: Record<string, string> = { draft: "ยังไม่วางบิล", issued: "วางบิลแล้ว รอเก็บเงิน" };
  const list = (data ?? []) as Bn[];
  const rows: StatusRow[] = list.map((b) => ({
    id: b.id, code: b.bill_number, title: `${b.customer_name || "(ไม่ระบุลูกค้า)"} · ${baht(numOf(b.amount_due) || numOf(b.grand_total))}`,
    owner: null, status: LABEL[b.status] ?? b.status, statusKey: b.status, tone: b.status === "issued" ? "info" : "neutral",
    due: b.due_date, daysOverdue: daysOverdue(b.due_date, today), progress: b.status === "issued" ? 50 : null,
    href: openLink("/billing-notes", b.id), brand: null,
  }));
  return {
    counts: statusCounts(list.map((b) => b.status), ["draft", "issued"], (k) => LABEL[k] ?? k, (k) => (k === "issued" ? "info" : "neutral")),
    rows, note: "กำหนด = วันครบชำระของลูกค้า · ยังไม่วางบิลแต่เลยกำหนด = ควรรีบวางบิล",
  };
}

/** งวดผ่อนเงินกู้ที่ยังไม่ได้ตัดว่าจ่าย (ตารางผ่อนที่ใช้งานอยู่) — เลยกำหนด + ครบภายใน 30 วัน */
async function loanInstallments({ admin }: { admin: Admin }): Promise<SourceResult> {
  const ver = await admin.from("loan_schedule_versions").select("id").eq("status", "active").limit(2000);
  if (ver.error) throw new Error(ver.error.message);
  const versions = (ver.data ?? []).map((v) => String(v.id));
  if (!versions.length) return { counts: [], rows: [] };
  const today = bkkToday();
  const [inst, con] = await Promise.all([
    admin.from("loan_installments").select("id, loan_contract_id, installment_no, due_date, total_due, total_paid")
      .in("schedule_version_id", versions).eq("is_active", true).or("payment_status.is.null,payment_status.neq.paid")
      .lte("due_date", addDays(today, 30)).order("due_date").limit(5000),
    admin.from("loan_contracts").select("id, loan_code, loan_name, lender_name, responsible").limit(2000),
  ]);
  if (inst.error) throw new Error(inst.error.message);
  type C = { id: string; loan_code: string | null; loan_name: string | null; lender_name: string | null; responsible: string | null };
  const cons = new Map(((con.data ?? []) as C[]).map((c) => [c.id, c]));
  type I = { id: string; loan_contract_id: string; installment_no: number | null; due_date: string | null; total_due: number | null; total_paid: number | null };
  const rows: StatusRow[] = [];
  for (const i of (inst.data ?? []) as I[]) {
    const left = numOf(i.total_due) - numOf(i.total_paid);
    if (left <= 0 || !i.due_date) continue;
    const c = cons.get(i.loan_contract_id);
    const late = i.due_date < today;
    rows.push({
      id: i.id, code: c?.loan_code ?? null, title: `${c?.loan_name || c?.lender_name || "สัญญาเงินกู้"} · งวด ${i.installment_no ?? "-"} · ${baht(left)}`,
      owner: c?.responsible || null, status: late ? "เลยกำหนด ยังไม่ตัดยอด" : "ครบใน 30 วัน", statusKey: late ? "overdue" : "soon", tone: late ? "danger" : "warning",
      due: i.due_date, daysOverdue: daysOverdue(i.due_date, today), progress: numOf(i.total_paid) > 0 ? Math.round((numOf(i.total_paid) / numOf(i.total_due)) * 100) : null,
      href: openLink("/loan-installments", i.id), brand: c?.lender_name || null,
    });
  }
  return {
    counts: statusCounts(rows.map((r) => r.statusKey), ["overdue", "soon"], (k) => (k === "overdue" ? "เลยกำหนด ยังไม่ตัดยอด" : "ครบใน 30 วัน"), (k) => (k === "overdue" ? "danger" : "warning")),
    rows, ownerKind: "assignee",
    note: "เฉพาะงวดที่ครบภายใน 30 วันหรือเลยมาแล้ว · เลยกำหนด = ยังไม่ได้ตัดว่าจ่ายในระบบ (ถ้าจ่ายแล้ว ไปกด \"ตัดยอดให้ตรง\" ที่กระดานเงินสด) · คน = ผู้รับผิดชอบสัญญา · แบรนด์ = ผู้ให้กู้",
  };
}

/** บัตรเครดิต/วงเงินหมุนเวียน: ยอดตามใบแจ้งยอดที่ยังไม่จ่าย */
async function debtCards({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("debt_cards")
    .select("id, card_name, lender_name, statement_balance, paid_amount, minimum_due, due_date, status")
    .eq("is_active", true).or("status.is.null,status.neq.paid").order("due_date", { nullsFirst: false }).limit(500);
  if (error) throw new Error(error.message);
  type D = { id: string; card_name: string | null; lender_name: string | null; statement_balance: number | null; paid_amount: number | null; minimum_due: number | null; due_date: string | null };
  const today = bkkToday();
  const rows: StatusRow[] = [];
  for (const k of (data ?? []) as D[]) {
    const left = Math.max(0, numOf(k.statement_balance) - numOf(k.paid_amount));
    if (left <= 0) continue;
    rows.push({
      id: k.id, code: null, title: `${k.card_name || "บัตรเครดิต"} · ค้าง ${baht(left)}${numOf(k.minimum_due) > 0 ? ` (ขั้นต่ำ ${baht(numOf(k.minimum_due))})` : ""}`,
      owner: null, status: "ยังไม่จ่าย", statusKey: "unpaid", tone: "warning",
      due: k.due_date, daysOverdue: daysOverdue(k.due_date, today), progress: numOf(k.paid_amount) > 0 ? Math.round((numOf(k.paid_amount) / numOf(k.statement_balance)) * 100) : null,
      href: openLink("/debt-cards", k.id), brand: k.lender_name || null,
    });
  }
  return {
    counts: rows.length ? [{ key: "unpaid", label: "ยังไม่จ่าย", n: rows.length, tone: "warning" }] : [], rows,
    note: "ยอดตามใบแจ้งยอดล่าสุด − ที่จ่ายแล้ว · เลยกำหนดนาน = อาจยังไม่ได้อัปเดตรอบบิลใหม่/บันทึกจ่าย · แบรนด์ = ธนาคาร",
  };
}

/** บิลโอนเงินจีนที่ยังไม่โอน (ไม่นับยกเลิก) */
async function chinaBills({ admin }: { admin: Admin }): Promise<SourceResult> {
  const { data, error } = await admin.from("china_bills")
    .select("id, supplier_id, amount_rmb, fee_rmb, bill_date, transfer_date, status, is_shipping")
    .eq("is_active", true).not("status", "in", "(โอนแล้ว,ยกเลิก)").order("bill_date").limit(2000);
  if (error) throw new Error(error.message);
  type B = { id: string; supplier_id: string | null; amount_rmb: number | null; fee_rmb: number | null; bill_date: string | null; transfer_date: string | null; status: string | null; is_shipping: boolean | null };
  const list = (data ?? []) as B[];
  const ids = [...new Set(list.map((b) => b.supplier_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ps } = await admin.from("partners_v2").select("id, display_name, name_th").in("id", ids.slice(0, 500));
    for (const p of (ps ?? []) as { id: string; display_name: string | null; name_th: string | null }[]) names.set(p.id, p.display_name || p.name_th || "");
  }
  const today = bkkToday();
  const rows: StatusRow[] = list.map((b) => {
    const age = ageDays(b.bill_date, today);
    return {
      id: b.id, code: null, title: `${b.is_shipping ? "ค่าขนส่งจีน · " : ""}${(b.supplier_id && names.get(b.supplier_id)) || "ร้านจีน"} · ¥${(numOf(b.amount_rmb) + numOf(b.fee_rmb)).toLocaleString("th-TH")}${age !== null ? ` · บิลมา ${age} วัน` : ""}`,
      owner: null, status: b.status || "รอโอน", statusKey: "waiting", tone: "warning",
      due: b.transfer_date, daysOverdue: daysOverdue(b.transfer_date, today), progress: null, href: "/app/china-pay", brand: null,
    };
  });
  return {
    counts: rows.length ? [{ key: "waiting", label: "รอโอน", n: rows.length, tone: "warning" }] : [], rows,
    note: "กำหนด = วันที่ตั้งใจจะโอน (ถ้าตั้งไว้) · ยอด = หยวนรวมค่าธรรมเนียม",
  };
}

/** นับตามสถานะ เรียงตามลำดับที่ให้ (ตัดสถานะที่ไม่มีงาน) */
function statusCounts(statuses: string[], order: string[], label: (k: string) => string, tone: (k: string) => StatusCount["tone"]): StatusCount[] {
  const n = new Map<string, number>();
  for (const st of statuses) n.set(st, (n.get(st) ?? 0) + 1);
  return order.filter((k) => n.get(k)).map((k) => ({ key: k, label: label(k), n: n.get(k)!, tone: tone(k) }));
}

/** ISO timestamp → วันที่ตามเวลาไทย (YYYY-MM-DD) */
function bkkDateOf(iso: string): string | null {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + 7 * 3_600_000).toISOString().slice(0, 10) : null;
}

export const STATUS_SOURCES: Record<string, StatusSource> = {
  "/master/design-dashboard": { perm: "products.view", aliases: ["design sheet", "ใบงานออกแบบ", "ออกแบบ"], load: designSheets },
  "/master/manufacturing-orders": { aliases: ["mo", "manufacturing order", "ใบสั่งผลิต"], load: manufacturingOrders },
  "/master/work-board": { aliases: ["work board", "work order", "wo", "บอร์ดจ่ายงาน", "จ่ายงาน", "ช่าง"], load: workOrders },
  "/design/pattern-tickets": { perm: "pattern.view", aliases: ["pattern", "แพทเทิร์น", "ตั๋วงาน"], load: patternTickets },
  "/master/qc-warehouse": { aliases: ["qc", "คิวซี", "ของเสีย", "ซ่อม"], load: qcWarehouse },
  // ไม่มีในเมนู (statusPagesFor ไม่เห็น) — ใช้กับกล่องปฏิทินทีวี: เลือกได้จากตัวแก้ทีวี (lib/tv-dashboard-server tvSourcePages)
  [QC_DELIVERY_CAL_KEY]: { aliases: ["ปฏิทินนัดส่ง qc", "qc delivery calendar"], load: qcDeliveryCalendar },
  "/purchasing/orders": { aliases: ["pr", "purchase request", "ใบขอซื้อ", "ขอซื้อ", "รออนุมัติ"], load: purchaseRequests },
  "/purchasing/po-list": { aliases: ["po", "purchase order", "ใบสั่งซื้อ"], load: purchaseOrders },
  "/purchasing/receive": { aliases: ["receive", "รับของ", "รับสินค้า", "ของเข้า"], load: poReceiving },
  "/purchasing/line-orders": { perm: "po.view", aliases: ["line order", "คำสั่งซื้อจากไลน์", "ซื้อจากไลน์"], load: lineOrderCaptures },
  "/inventory": { perm: "stock.view", aliases: ["stock", "สต๊อก", "สต็อก", "ติดลบ", "คลังสินค้า"], load: stockProblems },
  "/inventory/count": { perm: "stock.view", aliases: ["stock count", "นับสต๊อก", "นับสต็อก", "ตรวจนับ"], load: stockCounts },
  "/tasks": { perm: "tasks.view", aliases: ["task", "wip", "งาน wip", "งานทั้งหมด", "กระดานงาน"], load: creativeTasks },
  "/tasks/content-calendar": { perm: "tasks.view", aliases: ["content calendar", "ปฏิทินคอนเทนต์", "โพสต์", "คอนเทนต์"], load: contentPosts },
  "/master/material-readiness": { perm: "products.view", aliases: ["readiness", "material", "วัตถุดิบ", "ของขาด", "เตรียมของ"], load: materialReadiness },
  "/sales/orders": { perm: "so.view", aliases: ["sales order", "so", "ใบสั่งขาย", "ออเดอร์ลูกค้า"], load: salesOrders },
  "/quotations": { perm: "qt.view", aliases: ["quotation", "qt", "ใบเสนอราคา", "เสนอราคา"], load: quotations },
  "/master/platform-orders": { perm: "platform_orders.view", aliases: ["platform order", "ออเดอร์ร้าน", "ออเดอร์ออนไลน์", "ต้องจัดส่ง", "รอส่ง", "shopee", "lazada", "tiktok"], load: platformOrdersToShip },
  "/order-ops/instructions": { perm: "order_ops.view", aliases: ["instruction", "engrave", "คำสั่งพิเศษ", "สลัก", "การ์ด"], load: orderInstructions },
  "/billing-notes": { perm: "so.view", aliases: ["billing note", "วางบิล", "ใบวางบิล", "ลูกหนี้", "เก็บเงิน"], load: billingNotes },
  "/loan-installments": { perm: "loan_installments.view", aliases: ["loan", "installment", "งวดผ่อน", "ผ่อน", "เงินกู้"], load: loanInstallments },
  "/debt-cards": { perm: "loan_contracts.view", aliases: ["credit card", "บัตรเครดิต", "วงเงินหมุนเวียน"], load: debtCards },
  "/app/china-pay": { perm: "app.china_pay", aliases: ["china pay", "โอนเงินจีน", "บิลจีน", "รอโอน"], load: chinaBills },
};
