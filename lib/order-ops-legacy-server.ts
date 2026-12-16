// ============================================================
// ⭐ ตัวย้ายข้อมูลจากแอปเก่า → คำสั่งพิเศษ / รอสินค้า (สเปกข้อ 7.1) — ฝั่งเซิร์ฟเวอร์
//   planLegacyImport = ทดลองย้าย (ไม่เขียนอะไร) → นับเทียบ + จับคู่ออเดอร์ได้กี่ % รายเดือน + ตัวอย่าง
//   applyLegacyImport = ย้ายจริง (เพิ่มเฉพาะแถวใหม่ · กันซ้ำด้วย legacy_ref · รันซ้ำได้ ใช้ตอนวันสลับระบบ)
//   undoLegacyImport = ย้อน (ย้ายแถวจากแอปเก่าที่ยังไม่มีใครแก้ลงถังขยะ) · ย้ายจริงอีกรอบ = กู้แถวในถังกลับ
//   โหมดทดลอง (ui_config order_ops_trial_mode · ยังไม่ตั้ง = เปิด) — ปิดแล้วรายการใหม่ไม่ติดป้าย "ทดลอง"
//   สเปก 6 ธ.ค. 1.1: กันซ้ำกับคำสั่งที่สร้างในระบบนี้แล้ว (เลขออเดอร์+สินค้าเดียวกัน → ข้าม) · จดว่าใครย้ายเมื่อไร (ui_config order_ops_legacy_last)
//   สวิตช์ "รับเข้าสต๊อก ตัดสต๊อกจริง" (ui_config order_ops_stock_in_enabled · ยังไม่ตั้ง = ปิด · เจ้าของเลือก 2026-12-06)
//     หน้าที่มีปุ่มรับเข้าสต๊อก (หลังการขาย) ต้องเช็ก opsStockInEnabled ก่อนตัดสต๊อกจริง — ปิด = จดไว้อย่างเดียว
// ============================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LEGACY_APP_URL, LEGACY_IMPORT_BY, LEGACY_INS_PREFIX, LEGACY_REPAIR_PREFIX, LEGACY_RETURN_PREFIX, LEGACY_RR_URL, LEGACY_WAIT_PREFIX,
  mapLegacyInstructions, mapLegacyRepairs, mapLegacyReturns, mapLegacyWaitlist, thMonth,
  type LegacyInstruction, type LegacyRepair, type LegacyReturn, type LegacyWait, type MappedCase, type MappedInstruction, type MappedWait,
} from "./order-ops-legacy";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;

export const TRIAL_MODE_KEY = "order_ops_trial_mode";

/** โหมดทดลองของหน้าคำสั่งพิเศษ/หลังการขาย — ยังไม่ตั้ง = เปิด (ของเดิม) */
export async function opsTrialMode(admin: Admin): Promise<boolean> {
  const { data } = await admin.from("ui_config").select("value").eq("key", TRIAL_MODE_KEY).maybeSingle();
  const v = (data?.value ?? null) as { on?: unknown } | null;
  return v?.on !== false;
}
export async function setOpsTrialMode(admin: Admin, on: boolean): Promise<void> {
  const { error } = await admin.from("ui_config").upsert({ key: TRIAL_MODE_KEY, value: { on }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error("บันทึกการตั้งค่าไม่สำเร็จ");
}

export const STOCK_IN_KEY = "order_ops_stock_in_enabled";
/** รับเข้าสต๊อกตัดสต๊อกจริงไหม — ยังไม่ตั้ง = ปิด (สต๊อกหลักยังอยู่ Zort/BigSeller · กันนับซ้ำ) */
export async function opsStockInEnabled(admin: Admin): Promise<boolean> {
  const { data } = await admin.from("ui_config").select("value").eq("key", STOCK_IN_KEY).maybeSingle();
  return ((data?.value ?? null) as { on?: unknown } | null)?.on === true;
}
export async function setOpsStockInEnabled(admin: Admin, on: boolean): Promise<void> {
  const { error } = await admin.from("ui_config").upsert({ key: STOCK_IN_KEY, value: { on }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error("บันทึกการตั้งค่าไม่สำเร็จ");
}

export const CUT_AT_PACKED_KEY = "order_ops_cut_at_packed";
/** งานพิเศษ: ตัดออกจากงานค้างตั้งแต่ร้านแพ็กแล้ว (ไม่รอส่งแล้ว) — ยังไม่ตั้ง = เปิด (เจ้าของเลือก 2026-12-16 · ช่วงยังไม่ใช้หน้าแพ็กของในระบบ)
 *  ปิด = แพ็กแล้วยังนับค้าง + เตือน "แพ็กแล้ว งานยังไม่เสร็จ" (ใช้ตอนแพ็กด้วยระบบนี้จริง) · กติกาอยู่ที่ lib/order-ops-stage orderClosedForOps */
export async function opsCutAtPacked(admin: Admin): Promise<boolean> {
  const { data } = await admin.from("ui_config").select("value").eq("key", CUT_AT_PACKED_KEY).maybeSingle();
  return ((data?.value ?? null) as { on?: unknown } | null)?.on !== false;
}
export async function setOpsCutAtPacked(admin: Admin, on: boolean): Promise<void> {
  const { error } = await admin.from("ui_config").upsert({ key: CUT_AT_PACKED_KEY, value: { on }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error("บันทึกการตั้งค่าไม่สำเร็จ");
}

/** ย้าย/ย้อนครั้งล่าสุด — โชว์ "ย้ายแล้ว X รายการ เมื่อ … โดย …" ในหน้าตั้งค่าตลอด */
export const LEGACY_LAST_KEY = "order_ops_legacy_last";
export type LegacyLast = { kind: "import" | "undo"; at: string; by: string | null; count: number };
export async function setLegacyLast(admin: Admin, v: LegacyLast): Promise<void> {
  await admin.from("ui_config").upsert({ key: LEGACY_LAST_KEY, value: v, updated_at: v.at }, { onConflict: "key" });
}
async function legacyLast(admin: Admin): Promise<LegacyLast | null> {
  const { data } = await admin.from("ui_config").select("value").eq("key", LEGACY_LAST_KEY).maybeSingle();
  const v = (data?.value ?? null) as LegacyLast | null;
  return v && v.at ? v : null;
}

const chunks = <T,>(a: T[], n: number) => { const out: T[][] = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };

/** ดึงข้อมูลจากแอปเก่า (เปิดอ่านได้ไม่ต้องล็อกอิน) */
async function fetchLegacy(): Promise<{ ins: LegacyInstruction[]; wait: LegacyWait[] }> {
  const get = async (action: string) => {
    const r = await fetch(`${LEGACY_APP_URL}?action=${action}`, { cache: "no-store", signal: AbortSignal.timeout(25_000) });
    if (!r.ok) throw new Error(`ดึงข้อมูลจากแอปเก่าไม่สำเร็จ (${r.status})`);
    const j = (await r.json()) as unknown;
    const arr = Array.isArray(j) ? j : Array.isArray((j as Row)?.data) ? (j as Row).data : null;
    if (!Array.isArray(arr)) throw new Error("ข้อมูลจากแอปเก่าอ่านไม่ออก");
    return arr as Row[];
  };
  const [ins, wait] = await Promise.all([get("getAll"), get("getAllCa")]);
  return { ins: ins as LegacyInstruction[], wait: wait as LegacyWait[] };
}

/** แอปเก่าตัวที่ 2 (ซ่อม/คืน · สเปก 6 ธ.ค. 2.1) — ดึงไม่ได้ = บอกเป็นข้อผิดพลาด แต่คำสั่งพิเศษ/รอของยังย้ายได้ */
async function fetchLegacyRR(): Promise<{ repairs: LegacyRepair[]; returns: LegacyReturn[]; error: string | null }> {
  const get = async (action: string) => {
    const r = await fetch(`${LEGACY_RR_URL}?action=${action}`, { cache: "no-store", signal: AbortSignal.timeout(25_000) });
    if (!r.ok) throw new Error(`ดึงข้อมูลแอปซ่อม/คืนเก่าไม่สำเร็จ (${r.status})`);
    const j = (await r.json()) as unknown;
    const arr = Array.isArray(j) ? j : Array.isArray((j as Row)?.data) ? (j as Row).data : null;
    if (!Array.isArray(arr)) throw new Error("ข้อมูลจากแอปซ่อม/คืนเก่าอ่านไม่ออก");
    return arr as Row[];
  };
  try {
    const [repairs, returns] = await Promise.all([get("listRepairs"), get("listReturns")]);
    return { repairs: repairs as LegacyRepair[], returns: returns as LegacyReturn[], error: null };
  } catch (e) { return { repairs: [], returns: [], error: e instanceof Error ? e.message : "ดึงข้อมูลแอปซ่อม/คืนเก่าไม่สำเร็จ" }; }
}

type OrderLink = { id: string; platform: string | null; customer_name: string | null; sku: string | null };

/** จับคู่เลขออเดอร์ → ออเดอร์ในศูนย์ออเดอร์ (เลขออเดอร์ หรือเลขของร้าน) · ออเดอร์ 1 ชิ้น = เติม SKU ให้ */
async function linkOrders(admin: Admin, nos: string[]): Promise<Map<string, OrderLink>> {
  const out = new Map<string, OrderLink>();
  const uniq = [...new Set(nos.filter(Boolean))];
  const found: Row[] = [];
  for (const part of chunks(uniq, 150)) {
    const [a, b] = await Promise.all([
      admin.from("platform_orders").select("id, order_no, external_order_id, customer_name, platform_id, source").in("order_no", part),
      admin.from("platform_orders").select("id, order_no, external_order_id, customer_name, platform_id, source").in("external_order_id", part),
    ]);
    found.push(...((a.data ?? []) as Row[]), ...((b.data ?? []) as Row[]));
  }
  if (!found.length) return out;
  const platIds = [...new Set(found.map((o) => String(o.platform_id ?? "")).filter(Boolean))];
  const { data: plats } = platIds.length ? await admin.from("erp_platforms").select("id, code, name_th").in("id", platIds) : { data: [] };
  const platName = new Map(((plats ?? []) as Row[]).map((p) => [String(p.id), String(p.name_th || p.code || "")]));
  const itemsBy = new Map<string, string[]>();
  for (const part of chunks([...new Set(found.map((o) => String(o.id)))], 150)) {
    const { data } = await admin.from("platform_order_items").select("order_id, sku_code").in("order_id", part);
    for (const it of (data ?? []) as Row[]) { const k = String(it.order_id); itemsBy.set(k, [...(itemsBy.get(k) ?? []), String(it.sku_code ?? "")]); }
  }
  // ออเดอร์จากอีเมลซ้ำกับออเดอร์ร้าน → ใช้ของร้านก่อน
  for (const o of found.sort((x, y) => Number(x.source === "email") - Number(y.source === "email"))) {
    const link: OrderLink = { id: String(o.id), platform: platName.get(String(o.platform_id ?? "")) || null, customer_name: (o.customer_name as string) ?? null, sku: (itemsBy.get(String(o.id)) ?? []).length === 1 ? itemsBy.get(String(o.id))![0] || null : null };
    for (const k of [o.order_no, o.external_order_id]) if (k && !out.has(String(k))) out.set(String(k), link);
  }
  return out;
}

async function existingRefs(admin: Admin, table: string, refs: string[]): Promise<Map<string, { id: string; deleted: boolean; by: string | null }>> {
  const out = new Map<string, { id: string; deleted: boolean; by: string | null }>();
  for (const part of chunks(refs, 300)) {
    const { data } = await admin.from(table).select("id, legacy_ref, deleted_at, created_by_name").in("legacy_ref", part);
    for (const r of (data ?? []) as Row[]) out.set(String(r.legacy_ref), { id: String(r.id), deleted: !!r.deleted_at, by: (r.created_by_name as string) ?? null });
  }
  return out;
}

/** ตัวเลขทดลองย้ายของงานซ่อม / ของคืน */
export type LegacyCasePlan = { source: number; mapped: number; new: number; already: number; in_trash: number; linked: number; open: number; open_unlinked: number; conflict: number };

export type PlanItem = { ref: string; order_no: string; what: string; created_at: string | null; linked: boolean };
const planItem = (m: MappedInstruction & { link: OrderLink | null }): PlanItem => ({
  ref: m.legacy_ref, order_no: m.order_no, linked: !!m.link, created_at: m.created_at,
  what: [m.engrave ? `สลัก ${m.engrave_text ?? "(ไม่มีชื่อ)"}` : null, ...m.commands, m.note].filter(Boolean).join(" · ").slice(0, 140) || "-",
});
export type LegacyPlan = {
  source: { instructions: number; waitlist: number };
  cases: { error: string | null; repair: LegacyCasePlan; return: LegacyCasePlan; samples: { legacy_ref: string; kind: string; order_no: string; sku: string | null; status: string; linked: boolean; note: string | null }[] };
  instructions: { mapped: number; new: number; already: number; in_trash: number; linked: number; not_order: number; orders: number; multi_orders: number; clash: number };
  waitlist: { mapped: number; new: number; already: number; in_trash: number };
  /** รายการให้กดดู: จะเข้า (สูงสุด 300) · ข้ามเพราะมีในระบบนี้แล้ว · มีปัญหา (ช่องออเดอร์ไม่ใช่เลขออเดอร์) */
  lists: { incoming: PlanItem[]; clash: PlanItem[]; problems: PlanItem[] };
  /** แถวจากแอปเก่าที่อยู่ในระบบนี้ตอนนี้ */
  imported: { instructions: number; waitlist: number };
  last: LegacyLast | null;
  stock_in: boolean;
  cut_packed: boolean;
  by_month: { month: string; total: number; linked: number }[];
  not_order_samples: string[];
  samples: (MappedInstruction & { linked: boolean })[];
  range: { from: string | null; to: string | null };
  erp_now: { instructions: number; trial: number; waitlist: number };
  trial_mode: boolean;
};

type Refs = Map<string, { id: string; deleted: boolean; by: string | null }>;
/** งานซ่อม/ของคืนหลังจับคู่ · conflict = ของคืนที่ออเดอร์นี้มีใบรับคืนอยู่แล้วในระบบ (1 ใบ/ออเดอร์) → ไม่ย้ายซ้ำ */
type PreparedCase = MappedCase & { link: OrderLink | null; conflict: boolean };
type Prepared = {
  ins: (MappedInstruction & { link: OrderLink | null })[]; wait: MappedWait[]; insRefs: Refs; waitRefs: Refs; src: { ins: number; wait: number; repairs: number; returns: number };
  cases: PreparedCase[]; caseRefs: Refs; rrError: string | null;
  /** คำสั่งจากแอปเก่าที่ซ้ำกับคำสั่งที่คนสร้างในระบบนี้แล้ว (ออเดอร์+สินค้าเดียวกัน) → ข้าม (สเปก 1.1) */
  clash: Set<string>;
};

const OPEN_CASE = (c: MappedCase) => !["shipped_back", "closed", "cancelled"].includes(c.status);

async function prepare(admin: Admin): Promise<Prepared> {
  const [raw, rr] = await Promise.all([fetchLegacy(), fetchLegacyRR()]);
  const mapped = mapLegacyInstructions(raw.ins);
  const wait = mapLegacyWaitlist(raw.wait);
  const cases0 = [...mapLegacyRepairs(rr.repairs), ...mapLegacyReturns(rr.returns)];
  const links = await linkOrders(admin, [...mapped.filter((m) => m.order_ok).map((m) => m.order_no), ...cases0.filter((c) => c.order_ok).map((c) => c.order_no)]);
  const [insRefs, waitRefs, caseRefs] = await Promise.all([
    existingRefs(admin, "order_instructions", mapped.map((m) => m.legacy_ref)),
    existingRefs(admin, "order_waitlist", wait.map((w) => w.legacy_ref)),
    existingRefs(admin, "after_sales_cases", cases0.map((c) => c.legacy_ref)),
  ]);
  // ออเดอร์ที่มีใบของคืน (ไม่ได้มาจากแอปเก่า) อยู่แล้ว → ของคืนจากแอปเก่าของออเดอร์นั้นไม่ย้าย
  const retOrderIds = [...new Set(cases0.filter((c) => c.kind === "return" && c.order_ok).map((c) => links.get(c.order_no)?.id).filter((x): x is string => !!x))];
  const taken = new Set<string>();
  for (const part of chunks(retOrderIds, 200)) {
    const { data } = await admin.from("after_sales_cases").select("platform_order_id, legacy_ref").eq("kind", "return").is("deleted_at", null).in("platform_order_id", part);
    for (const r of (data ?? []) as Row[]) if (!String(r.legacy_ref ?? "").startsWith(LEGACY_RETURN_PREFIX)) taken.add(String(r.platform_order_id));
  }
  const usedRet = new Set<string>();
  const cases = cases0.map((c): PreparedCase => {
    const link = c.order_ok ? links.get(c.order_no) ?? null : null;
    if (c.kind !== "return" || !link) return { ...c, link, conflict: false };
    const conflict = taken.has(link.id) || usedRet.has(link.id);   // เลขต่างกันแต่ชี้ออเดอร์เดียวกัน = ใบแรกชนะ
    usedRet.add(link.id);
    return { ...c, link, conflict };
  });
  const ins = mapped.map((m) => ({ ...m, link: m.order_ok ? links.get(m.order_no) ?? null : null }));
  // คำสั่งที่คนสร้างในระบบนี้แล้ว (ไม่ใช่จากแอปเก่า · ไม่ใช่ทดลอง) ออเดอร์+สินค้าเดียวกัน → ไม่สร้างซ้ำ (สเปก 1.1)
  const made = new Map<string, (string | null)[]>();
  for (const part of chunks([...new Set(ins.filter((m) => m.order_ok).map((m) => m.order_no))], 200)) {
    const { data } = await admin.from("order_instructions").select("order_no, sku").in("order_no", part).is("legacy_ref", null).is("deleted_at", null).eq("is_trial", false);
    for (const r of (data ?? []) as Row[]) { const k = String(r.order_no); made.set(k, [...(made.get(k) ?? []), (r.sku as string) || null]); }
  }
  const clash = new Set(ins.filter((m) => !insRefs.has(m.legacy_ref) && (made.get(m.order_no) ?? []).some((sku) => !sku || !m.link?.sku || sku === m.link.sku)).map((m) => m.legacy_ref));
  return {
    ins, wait, insRefs, waitRefs, clash,
    src: { ins: raw.ins.length, wait: raw.wait.length, repairs: rr.repairs.length, returns: rr.returns.length },
    cases, caseRefs, rrError: rr.error,
  };
}

function casePlan(p: Prepared, kind: "repair" | "return"): LegacyCasePlan {
  const list = p.cases.filter((c) => c.kind === kind);
  return {
    source: kind === "repair" ? p.src.repairs : p.src.returns,
    mapped: list.length,
    new: list.filter((c) => !p.caseRefs.has(c.legacy_ref) && !c.conflict).length,
    already: list.filter((c) => p.caseRefs.get(c.legacy_ref)?.deleted === false).length,
    in_trash: list.filter((c) => p.caseRefs.get(c.legacy_ref)?.deleted === true).length,
    linked: list.filter((c) => c.link).length,
    open: list.filter(OPEN_CASE).length,
    open_unlinked: list.filter((c) => OPEN_CASE(c) && !c.link).length,
    conflict: list.filter((c) => c.conflict && !p.caseRefs.has(c.legacy_ref)).length,
  };
}

/** ทดลองย้าย — ไม่เขียนอะไรลงฐานข้อมูล */
export async function planLegacyImport(admin: Admin): Promise<LegacyPlan> {
  const p = await prepare(admin);
  const months = new Map<string, { total: number; linked: number }>();
  for (const m of p.ins) { const k = thMonth(m.created_at); const v = months.get(k) ?? { total: 0, linked: 0 }; v.total++; if (m.link) v.linked++; months.set(k, v); }
  const orderCount = new Map<string, number>();
  for (const m of p.ins) if (m.order_ok) orderCount.set(m.order_no, (orderCount.get(m.order_no) ?? 0) + 1);
  const times = p.ins.map((m) => m.created_at).filter((x): x is string => !!x).sort();
  const [a, b, c] = await Promise.all([
    admin.from("order_instructions").select("id", { count: "exact", head: true }).is("deleted_at", null),
    admin.from("order_instructions").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("is_trial", true),
    admin.from("order_waitlist").select("id", { count: "exact", head: true }).is("deleted_at", null),
  ]);
  const [d, e] = await Promise.all([
    admin.from("order_instructions").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("created_by_name", LEGACY_IMPORT_BY),
    admin.from("order_waitlist").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("created_by_name", LEGACY_IMPORT_BY),
  ]);
  return {
    source: { instructions: p.src.ins, waitlist: p.src.wait },
    cases: {
      error: p.rrError, repair: casePlan(p, "repair"), return: casePlan(p, "return"),
      samples: [...p.cases].sort((x, y) => (y.created_at ?? "").localeCompare(x.created_at ?? "")).slice(0, 6)
        .map((c) => ({ legacy_ref: c.legacy_ref, kind: c.kind, order_no: c.order_no, sku: c.sku, status: c.status, linked: !!c.link, note: c.note })),
    },
    instructions: {
      mapped: p.ins.length,
      new: p.ins.filter((m) => !p.insRefs.has(m.legacy_ref) && !p.clash.has(m.legacy_ref)).length,
      already: p.ins.filter((m) => p.insRefs.get(m.legacy_ref)?.deleted === false).length,
      in_trash: p.ins.filter((m) => p.insRefs.get(m.legacy_ref)?.deleted === true).length,
      linked: p.ins.filter((m) => m.link).length,
      not_order: p.ins.filter((m) => !m.order_ok).length,
      orders: orderCount.size,
      multi_orders: [...orderCount.values()].filter((n) => n > 1).length,
      clash: p.clash.size,
    },
    waitlist: {
      mapped: p.wait.length,
      new: p.wait.filter((w) => !p.waitRefs.has(w.legacy_ref)).length,
      already: p.wait.filter((w) => p.waitRefs.get(w.legacy_ref)?.deleted === false).length,
      in_trash: p.wait.filter((w) => p.waitRefs.get(w.legacy_ref)?.deleted === true).length,
    },
    by_month: [...months.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([month, v]) => ({ month, ...v })),
    not_order_samples: [...new Set(p.ins.filter((m) => !m.order_ok).map((m) => m.order_no))].slice(0, 8),
    samples: p.ins.slice(-6).reverse().map(({ link, ...m }) => ({ ...m, linked: !!link })),
    range: { from: times[0] ?? null, to: times[times.length - 1] ?? null },
    erp_now: { instructions: a.count ?? 0, trial: b.count ?? 0, waitlist: c.count ?? 0 },
    trial_mode: await opsTrialMode(admin),
    lists: {
      incoming: p.ins.filter((m) => (!p.insRefs.has(m.legacy_ref) && !p.clash.has(m.legacy_ref)) || p.insRefs.get(m.legacy_ref)?.deleted === true).slice(-300).reverse().map(planItem),
      clash: p.ins.filter((m) => p.clash.has(m.legacy_ref)).map(planItem),
      problems: p.ins.filter((m) => !m.order_ok).map(planItem),
    },
    imported: { instructions: d.count ?? 0, waitlist: e.count ?? 0 },
    last: await legacyLast(admin),
    stock_in: await opsStockInEnabled(admin),
    cut_packed: await opsCutAtPacked(admin),
  };
}

export type LegacyApplyResult = { added: { instructions: number; waitlist: number; cases: number }; restored: { instructions: number; waitlist: number; cases: number }; skipped: number; errors: string[] };

/** ย้ายจริง — เพิ่มเฉพาะแถวใหม่ · แถวจากแอปเก่าที่อยู่ในถังขยะ (ย้อนไว้) = กู้กลับ · แถวที่มีอยู่แล้ว = ไม่แตะ (ไม่ทับที่คนแก้) */
export async function applyLegacyImport(admin: Admin, actorId: string | null, opts?: { only?: "cases" }): Promise<LegacyApplyResult> {
  const p0 = await prepare(admin);
  // only=cases → ย้ายเฉพาะงานซ่อม/ของคืน (ไม่แตะคำสั่งพิเศษ/รอสินค้า)
  const p: typeof p0 = opts?.only === "cases" ? { ...p0, ins: [], wait: [], insRefs: new Map(), waitRefs: new Map() } : p0;
  const FALLBACK = new Date().toISOString();
  const res: LegacyApplyResult = { added: { instructions: 0, waitlist: 0, cases: 0 }, restored: { instructions: 0, waitlist: 0, cases: 0 }, skipped: 0, errors: [] };
  if (p.rrError) res.errors.push(`งานซ่อม/ของคืน: ${p.rrError}`);
  // updated_at = created_at → "ยังไม่มีใครแก้" (ตัวย้อนใช้แยกแถวที่คนแก้แล้ว)
  const by = { created_by: actorId, created_by_name: LEGACY_IMPORT_BY, is_trial: false };

  const insNew = p.ins.filter((m) => !p.insRefs.has(m.legacy_ref) && !p.clash.has(m.legacy_ref)).map(({ link, order_ok: _ok, ...m }) => ({
    ...by, ...m, created_at: m.created_at ?? FALLBACK, updated_at: m.created_at ?? FALLBACK,
    platform_order_id: link?.id ?? null, platform: link?.platform ?? null, customer_name: link?.customer_name ?? null, sku: link?.sku ?? null,
    done_by_name: m.status === "done" ? LEGACY_IMPORT_BY : null, last_printed_at: m.print_count ? m.created_at : null,
  }));
  for (const part of chunks(insNew, 200)) {
    const { data, error } = await admin.from("order_instructions").insert(part).select("id");
    if (error) res.errors.push(`คำสั่งพิเศษ: ${error.message}`); else res.added.instructions += data?.length ?? 0;
  }
  const waitNew = p.wait.filter((w) => !p.waitRefs.has(w.legacy_ref)).map((w) => ({ ...by, ...w, created_at: w.created_at ?? FALLBACK, updated_at: w.created_at ?? FALLBACK, informed_by_name: w.informed ? LEGACY_IMPORT_BY : null }));
  for (const part of chunks(waitNew, 200)) {
    const { data, error } = await admin.from("order_waitlist").insert(part).select("id");
    if (error) res.errors.push(`รอสินค้า: ${error.message}`); else res.added.waitlist += data?.length ?? 0;
  }
  // งานซ่อม / ของคืน (แอปเก่าตัวที่ 2) · after_sales_cases มี unique แบบมีเงื่อนไขบน legacy_ref → insert ธรรมดา (กรองแถวที่มีแล้วไว้ก่อน)
  const caseNew = p.cases.filter((c) => !p.caseRefs.has(c.legacy_ref) && !c.conflict).map(({ link, order_ok: _ok, conflict: _c, ...c }) => ({
    ...by, ...c, created_at: c.created_at ?? FALLBACK, updated_at: c.created_at ?? FALLBACK,
    platform_order_id: link?.id ?? null, platform: link?.platform ?? null, customer_name: link?.customer_name ?? null, sku: c.sku ?? link?.sku ?? null,
  }));
  for (const part of chunks(caseNew, 200)) {
    const { data, error } = await admin.from("after_sales_cases").insert(part).select("id");
    if (error) res.errors.push(`งานซ่อม/ของคืน: ${error.message}`); else res.added.cases += data?.length ?? 0;
  }
  // กู้แถวจากแอปเก่าที่เคยย้อนไว้ (อยู่ในถังขยะ)
  const restore = async (table: string, refs: Map<string, { id: string; deleted: boolean; by: string | null }>) => {
    const ids = [...refs.values()].filter((r) => r.deleted && r.by === LEGACY_IMPORT_BY).map((r) => r.id);
    let n = 0;
    for (const part of chunks(ids, 300)) { const { data } = await admin.from(table).update({ deleted_at: null }).in("id", part).select("id"); n += data?.length ?? 0; }
    return n;
  };
  res.restored.instructions = await restore("order_instructions", p.insRefs);
  res.restored.waitlist = await restore("order_waitlist", p.waitRefs);
  res.restored.cases = await restore("after_sales_cases", p.caseRefs);
  res.skipped = p.ins.length + p.wait.length + p.cases.length - insNew.length - waitNew.length - caseNew.length - res.restored.instructions - res.restored.waitlist - res.restored.cases;
  return res;
}

/** ย้อนการย้าย — แถวจากแอปเก่าที่ยังไม่มีใครแก้ (updated_at = created_at) → ถังขยะ · แถวที่มีคนแก้แล้วเก็บไว้ บอกจำนวน */
export async function undoLegacyImport(admin: Admin): Promise<{ removed: number; kept_edited: number }> {
  let removed = 0, kept = 0;
  const now = new Date().toISOString();
  for (const [table, prefix] of [["order_instructions", LEGACY_INS_PREFIX], ["order_waitlist", LEGACY_WAIT_PREFIX], ["after_sales_cases", LEGACY_REPAIR_PREFIX], ["after_sales_cases", LEGACY_RETURN_PREFIX]] as const) {
    const rows: Row[] = [];
    for (let from = 0; ; from += 1000) {
      const { data } = await admin.from(table).select("id, created_at, updated_at").like("legacy_ref", `${prefix}%`).eq("created_by_name", LEGACY_IMPORT_BY).is("deleted_at", null).order("id").range(from, from + 999);
      rows.push(...((data ?? []) as Row[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    const same = (r: Row) => Date.parse(String(r.updated_at)) === Date.parse(String(r.created_at));
    const ids = rows.filter(same).map((r) => String(r.id));
    kept += rows.length - ids.length;
    for (const part of chunks(ids, 300)) { const { data } = await admin.from(table).update({ deleted_at: now }).in("id", part).select("id"); removed += data?.length ?? 0; }
  }
  return { removed, kept_edited: kept };
}
