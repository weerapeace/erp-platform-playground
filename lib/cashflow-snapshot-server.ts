/**
 * แผน vs จริง — ฝั่งเซิร์ฟเวอร์: จดแผนวันนี้ลงตาราง cashflow_forecast_snapshots + อ่านกลับเป็นรายสัปดาห์
 * ตัวคิดล้วนอยู่ lib/cashflow-snapshot · เรียกจาก cron /api/cron/cashflow-alert (ทุกเช้า) และ GET /api/cashflow/plan-vs-actual
 * (ถ้าวันนี้ยังไม่ได้จด เช่น cron พลาด → จดตอนมีคนเปิดดู)
 * ไม่เก็บชื่อคู่ค้า/เลขเอกสาร — เก็บแค่ยอดรวมรายวัน + id รายการค้างของแถวล่าสุด
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { addDaysISO, todayISO, type CashflowEvent } from "@/lib/cashflow";
import { loadCashflow } from "@/lib/cashflow-server";
import { buildSnapshot, mondayOf, planVsActualWeeks, type SnapshotOpenKeys, type SnapshotRow } from "@/lib/cashflow-snapshot";

type Admin = ReturnType<typeof supabaseAdmin>;
const TABLE = "cashflow_forecast_snapshots";
/** ดึงรายการค้างล่วงหน้าไกลพอ ให้รายการที่ถูกเลื่อนวันไม่หลุดชุด (หลุด = ดูเหมือนจ่ายแล้ว) */
const KEY_RANGE_DAYS = 730;
/** วันเครดิตตั้งต้นที่ใช้เดา — ค่าเดียวกับ cron เตือนเงินต่ำ */
const GUESS_DAYS = 30;

/** รายการค้างชุดเต็มสำหรับจด (ใช้ร่วมกับ cron ได้ ถ้ามีอยู่แล้วส่งเข้ามาเลย) */
export async function loadSnapshotEvents(db: Admin): Promise<CashflowEvent[]> {
  const from = todayISO();
  const cf = await loadCashflow(db, { from, to: addDaysISO(from, KEY_RANGE_DAYS), incomeBasis: "both", customerDefaultDays: GUESS_DAYS, supplierDefaultDays: GUESS_DAYS, rmbRateParam: 0 });
  return cf.events;
}

/** จดแผนของวันนี้ (จดซ้ำในวันเดียวกัน = ทับแถวเดิม เทียบกับรอบก่อนวันนี้เหมือนเดิม) */
export async function takeCashflowSnapshot(db: Admin, events?: CashflowEvent[]): Promise<{ snapDate: string; settled: boolean; eventCount: number }> {
  const today = todayISO();
  const evs = events ?? await loadSnapshotEvents(db);
  const { data: prev, error: prevErr } = await db.from(TABLE).select("snap_date, open_keys")
    .lt("snap_date", today).not("open_keys", "is", null).order("snap_date", { ascending: false }).limit(1).maybeSingle();
  if (prevErr) throw new Error(prevErr.message);
  const prevRow = prev as { snap_date: string; open_keys: SnapshotOpenKeys } | null;
  const snap = buildSnapshot(evs, today, prevRow?.open_keys ?? null);
  const { error } = await db.from(TABLE).upsert({
    snap_date: today, prev_snap_date: prevRow?.snap_date ?? null,
    planned: snap.planned, settled: snap.settled, open_keys: snap.openKeys,
    event_count: snap.eventCount, updated_at: new Date().toISOString(),
  }, { onConflict: "snap_date" });
  if (error) throw new Error(error.message);
  // แถวเก่ากว่ารอบก่อนไม่ต้องใช้ open_keys แล้ว — ล้างให้ตารางเล็ก (เก็บของรอบก่อนไว้ เผื่อจดซ้ำวันนี้)
  if (prevRow) await db.from(TABLE).update({ open_keys: null }).lt("snap_date", prevRow.snap_date).not("open_keys", "is", null);
  return { snapDate: today, settled: snap.settled !== null, eventCount: snap.eventCount };
}

/** อ่านแผน vs จริงรายสัปดาห์ของบริษัทหนึ่ง (all / none / id) — วันนี้ยังไม่ได้จด = จดก่อน */
export async function loadPlanVsActual(db: Admin, company: string, weeks: number) {
  const today = todayISO();
  const { count } = await db.from(TABLE).select("snap_date", { count: "exact", head: true }).eq("snap_date", today);
  if (!count) await takeCashflowSnapshot(db);
  const since = addDaysISO(mondayOf(today), -7 * weeks);
  const [{ data, error }, first] = await Promise.all([
    db.from(TABLE).select("snap_date, prev_snap_date, planned, settled").gte("snap_date", since).order("snap_date").limit(500),
    db.from(TABLE).select("snap_date").order("snap_date").limit(1).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SnapshotRow[];
  return {
    weeks: planVsActualWeeks(rows, company, today, weeks),
    firstSnapDate: (first.data as { snap_date?: string } | null)?.snap_date ?? null,
    today,
  };
}
