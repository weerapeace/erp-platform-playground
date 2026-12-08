/**
 * แผน vs จริง ของหน้ากระแสเงินสด (ข้อเสนอ 4 · 2026-12-08) — ตัวคิดล้วน ไม่แตะฐานข้อมูล
 *
 * ทุกเช้า cron จด "แผน" 1 แถว (ตาราง cashflow_forecast_snapshots · lib/cashflow-snapshot-server)
 *  - planned = ยอดเข้า/ออกที่คาดไว้รายวันล่วงหน้า SNAPSHOT_HORIZON_DAYS วัน (+ ก้อนเลยกำหนด) แยกบริษัท
 *  - settled = ยอดที่ "หายไปจากรายการค้าง" ตั้งแต่รอบก่อน = จ่าย/รับแล้ว (หรือยกเลิก) → ใช้เป็น "จริง"
 *    ไม่นับรายการประมาณการ (เงินเดือนเดือนหน้า ฯลฯ) เพราะมันหายเองเมื่อมีเอกสารจริงมาแทน ไม่ใช่จ่ายแล้ว
 * แล้วหน้าเว็บเทียบเป็นรายสัปดาห์ด้วย planVsActualWeeks
 * ใช้ได้กับทุกแหล่ง (ใบซื้อ/ใบขาย/เงินกู้/บัตร/...) โดยไม่ต้องรู้ว่าแต่ละแหล่งบันทึก "จ่ายแล้ว" ที่ตารางไหน
 */
import { addDaysISO, type CashflowEvent } from "@/lib/cashflow";

export const SNAPSHOT_HORIZON_DAYS = 42;
/** บริษัทในตัวจด: all = ทั้งกลุ่ม · none = ยังไม่ระบุ · อื่น ๆ = id บริษัท (ตรงกับ lib/company-filter) */
export const SNAP_ALL = "all";
export const SNAP_NONE = "none";

/** [เงินเข้า, เงินออก] */
export type InOut = [number, number];
export type SnapshotPlanned = Record<string, Record<string, InOut>>;
export type SnapshotSettled = Record<string, InOut>;
/** id รายการ → [ยอดมีเครื่องหมาย (เข้า + / ออก −), บริษัท] */
export type SnapshotOpenKeys = Record<string, [number, string]>;

export type SnapshotRow = {
  snap_date: string;
  prev_snap_date: string | null;
  planned: SnapshotPlanned;
  settled: SnapshotSettled | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const coKey = (id: string | null | undefined) => (id ? String(id) : SNAP_NONE);

function add(map: Record<string, InOut>, key: string, dir: "in" | "out", amt: number) {
  const v = map[key] ?? [0, 0];
  if (dir === "in") v[0] = r2(v[0] + amt); else v[1] = r2(v[1] + amt);
  map[key] = v;
}

/**
 * จดแผนของวันนี้จากรายการค้างทั้งหมด (events ต้องเป็นชุดเต็ม ไม่ตัดตามวัน — ไม่งั้นรายการที่เลื่อนออกนอกช่วงจะดูเหมือนจ่ายแล้ว)
 * prevOpen = open_keys ของรอบก่อน (null = รอบแรก → settled = null)
 */
export function buildSnapshot(events: CashflowEvent[], today: string, prevOpen: SnapshotOpenKeys | null) {
  const end = addDaysISO(today, SNAPSHOT_HORIZON_DAYS - 1);
  const planned: SnapshotPlanned = { [SNAP_ALL]: {} };
  const openKeys: SnapshotOpenKeys = {};
  for (const e of events) {
    if (!(e.amount > 0)) continue;
    const co = coKey(e.companyId);
    if (e.date <= end) {
      const day = e.date < today ? "overdue" : e.date;
      add(planned[SNAP_ALL], day, e.direction, e.amount);
      add((planned[co] ??= {}), day, e.direction, e.amount);
    }
    if (e.certainty !== "estimate") {
      const signed = e.direction === "in" ? e.amount : -e.amount;
      const prev = openKeys[e.id];
      openKeys[e.id] = [r2((prev?.[0] ?? 0) + signed), co];
    }
  }
  let settled: SnapshotSettled | null = null;
  if (prevOpen) {
    settled = { [SNAP_ALL]: [0, 0] };
    for (const [id, [amt, co]] of Object.entries(prevOpen)) {
      const now = openKeys[id]?.[0] ?? 0;
      // ยอดค้างลดลง (ทิศเดิม) = ส่วนที่ปิดไป · ยอดเพิ่มขึ้น/เปลี่ยนทิศ = ไม่นับ (แก้เอกสาร ไม่ใช่เงินเคลื่อน)
      const gone = amt > 0 ? amt - Math.max(0, now) : -amt - Math.max(0, -now);
      if (!(gone > 0.005)) continue;
      const dir = amt > 0 ? "in" : "out";
      add(settled, SNAP_ALL, dir, gone);
      add(settled, co, dir, gone);
    }
  }
  return { planned, settled, openKeys, eventCount: events.length };
}

/** วันจันทร์ของสัปดาห์ที่วันนั้นอยู่ */
export function mondayOf(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();   // 0 = อาทิตย์
  return addDaysISO(iso, -((dow + 6) % 7));
}

export type PlanVsActualWeek = {
  weekStart: string;
  weekEnd: string;
  /** วันที่ของแผนที่ใช้เทียบ (แถวแรกในสัปดาห์) · null = ยังไม่มีแผนของสัปดาห์นี้ */
  planAsOf: string | null;
  plannedIn: number;
  plannedOut: number;
  /** null = ยังไม่มีข้อมูลจริงของสัปดาห์นี้ */
  actualIn: number | null;
  actualOut: number | null;
  /** สัปดาห์นี้ยังไม่จบ */
  partial: boolean;
};

/**
 * เทียบรายสัปดาห์ (จันทร์-อาทิตย์) ย้อนหลัง weeks สัปดาห์ถึงสัปดาห์นี้
 * แผน = แถวแรกของสัปดาห์ รวมยอดที่คาดว่าจะเข้า/ออกภายในสัปดาห์นั้น (ไม่รวมก้อนเลยกำหนด)
 * จริง = settled ของแถววันที่ (อังคาร..จันทร์ถัดไป) — ยอดที่ปิดเมื่อวาน ถูกเห็นตอนจดเช้าวันนี้
 */
export function planVsActualWeeks(rows: SnapshotRow[], company: string, today: string, weeks = 8): PlanVsActualWeek[] {
  const sorted = [...rows].sort((a, b) => a.snap_date.localeCompare(b.snap_date));
  const thisMon = mondayOf(today);
  const out: PlanVsActualWeek[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const ws = addDaysISO(thisMon, -7 * w), we = addDaysISO(ws, 6);
    const plan = sorted.find((r) => r.snap_date >= ws && r.snap_date <= we) ?? null;
    let pIn = 0, pOut = 0;
    if (plan) {
      for (const [day, [i, o]] of Object.entries(plan.planned[company] ?? {})) {
        if (day >= ws && day <= we) { pIn += i; pOut += o; }
      }
    }
    const actualRows = sorted.filter((r) => r.settled && r.prev_snap_date && r.snap_date > ws && r.snap_date <= addDaysISO(we, 1));
    const aIn = actualRows.length ? actualRows.reduce((s, r) => s + (r.settled?.[company]?.[0] ?? 0), 0) : null;
    const aOut = actualRows.length ? actualRows.reduce((s, r) => s + (r.settled?.[company]?.[1] ?? 0), 0) : null;
    out.push({
      weekStart: ws, weekEnd: we, planAsOf: plan?.snap_date ?? null,
      plannedIn: r2(pIn), plannedOut: r2(pOut),
      actualIn: aIn === null ? null : r2(aIn), actualOut: aOut === null ? null : r2(aOut),
      partial: today <= we,
    });
  }
  return out;
}
