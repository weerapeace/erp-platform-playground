/**
 * 📊 ตัวอ่านสถานะของแต่ละหน้าในเมนู (ใช้โดย lib/dept-status-server เท่านั้น)
 *   key = path ของหน้า (ไม่รวม ?query) ตรงกับ erp_menu_items.href → การ์ดของหน้านั้นมีตัวเลข
 *   แต่ละตัวคืน: counts (ตัวเลขต่อสถานะ) + rows (เฉพาะงานที่ยังเปิด — แถวละ คนทำ/สถานะ/กำหนด/เลยกี่วัน/คืบหน้า/ลิงก์)
 *   เพิ่มหน้าใหม่ = เพิ่ม 1 ตัวในนี้ · อ่านอย่างเดียว (ห้ามเขียนข้อมูลจากที่นี่)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadMaterialReadiness, type ReadinessMo } from "@/lib/mo-material-readiness-server";
import type { CanFn } from "@/lib/menu-pages-server";
import { bkkToday, daysOverdue, stageProgress, toneFromColor, type StatusCard, type StatusCount, type StatusRow } from "@/lib/dept-status";

type Admin = ReturnType<typeof supabaseAdmin>;
export type SourceResult = Pick<StatusCard, "counts" | "rows"> & Partial<Pick<StatusCard, "ownerKind" | "bulkDue" | "note" | "inTotals">>;
export type StatusSource = { perm?: string; /** คำที่ผู้ใช้/AI อาจเรียกหน้านี้ (ใช้กับ list_page_items) */ aliases?: string[]; load: (ctx: { admin: Admin; can: CanFn }) => Promise<SourceResult> };

/** path ของหน้า (ตัด ?query และ / ท้าย) */
export const sourceKeyOf = (href: string) => (href.split("?")[0] || "/").replace(/\/+$/, "") || "/";

// สถานะที่ "จบดี" (นับ 100%) — ที่เหลือที่เป็นขั้นจบ = ยกเลิก/ปิดทิ้ง
const DONE_HINT = /(sku_created|done|complete|finished|closed|state_9|state_8)/;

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
  const openKeys = open.map((s) => s.state_key);
  const terminal = states.filter((s) => s.is_terminal).map((s) => ({ key: s.state_key, done: DONE_HINT.test(s.state_key) && s.state_key !== "cancelled" }));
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
      progress: s.status ? stageProgress(s.status, openKeys, terminal) : null,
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
      href: `/master/work-board?mo=${m.id}`, brand: null,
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
      href: id ? `/master/work-board?mo=${id}` : "/master/work-board", brand: null,
    };
  });
  const n = (k: string) => rows.filter((r) => r.statusKey === k).length;
  const counts: StatusCount[] = [
    { key: "dispatched", label: "อยู่กับช่าง", n: n("dispatched"), tone: "info" as const },
    { key: "partial", label: "ส่งคืนบางส่วน", n: n("partial"), tone: "warning" as const },
  ].filter((c) => c.n > 0);
  return { counts, rows, ownerKind: "assignee", bulkDue: { api: "/api/mo/work-orders/{id}", field: "due_date", perm: "work_board.dispatch" } };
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
      href: "/design/pattern-tickets", brand: null,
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
      href: "/master/qc-warehouse", brand: null,
    };
  });
  type It = { id: string; mo_no: string | null; sku: string | null; sku_name: string | null; worker: string | null; qty: number | null; status: string; reason: string | null; repair_by: string | null };
  for (const i of (it.data ?? []) as It[]) {
    const repairing = i.status === "repairing";
    rows.push({
      id: `qc-${i.id}`, code: i.mo_no, title: `${i.sku_name || i.sku || "(ไม่มีชื่อ)"} × ${i.qty ?? 0}${i.reason ? ` · ${i.reason}` : ""}`,
      owner: (repairing ? i.repair_by : i.worker) || i.worker || null,
      status: repairing ? "กำลังซ่อม" : "ของเสีย รอจัดการ", statusKey: i.status, tone: repairing ? "info" : "danger",
      due: null, daysOverdue: null, progress: null, href: "/master/qc-warehouse", brand: null,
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
    href: "/master/material-readiness", brand: null,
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

export const STATUS_SOURCES: Record<string, StatusSource> = {
  "/master/design-dashboard": { perm: "products.view", aliases: ["design sheet", "ใบงานออกแบบ", "ออกแบบ"], load: designSheets },
  "/master/manufacturing-orders": { aliases: ["mo", "manufacturing order", "ใบสั่งผลิต"], load: manufacturingOrders },
  "/master/work-board": { aliases: ["work board", "work order", "wo", "บอร์ดจ่ายงาน", "จ่ายงาน", "ช่าง"], load: workOrders },
  "/design/pattern-tickets": { perm: "pattern.view", aliases: ["pattern", "แพทเทิร์น", "ตั๋วงาน"], load: patternTickets },
  "/master/qc-warehouse": { aliases: ["qc", "คิวซี", "ของเสีย", "ซ่อม"], load: qcWarehouse },
  "/master/material-readiness": { perm: "products.view", aliases: ["readiness", "material", "วัตถุดิบ", "ของขาด", "เตรียมของ"], load: materialReadiness },
};
