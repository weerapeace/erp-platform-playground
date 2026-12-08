/**
 * ✅ "งานที่ปิดแล้ววันนี้" สำหรับทีวีโรงงาน (ของกลาง · ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์)
 *   ตัวดึงข้อมูล = lib/tv-done-today-server (loadDoneToday) → ส่งเข้า TvFeed.done
 *   ใช้ทำ: จำนวนปิดวันนี้ต่อแผนก · อันดับคนปิดงานวันนี้ · งานเสร็จล่าสุด N รายการ (พร้อมรูป)
 *
 * แหล่งข้อมูลตอนนี้ (ไม่แก้ฐานข้อมูล):
 *   - ผลิต          = ใบส่งงานช่าง wo_submissions (ใครส่ง · ทีม · SKU · จำนวน · เวลาที่บันทึก)
 *   - ทีมโปรดักชัน  = งาน WIP ที่จบแล้ว erp_creative_tasks.completed_at (ผู้รับผิดชอบ · รูปปก)
 * ⚠️ ไม่ส่งค่าแรง/ราคาใด ๆ ขึ้นทีวี · คู่มือ docs/tv-done-today.md
 */
import type { DeptKey } from "@/lib/dept-status";

/** งานปิด 1 ครั้ง */
export type TvDoneEvent = {
  id: string;
  dept: DeptKey;
  /** ทีมย่อยในแผนก (เช่น ทีมเย็บ) · ไม่มี = null */
  team: string | null;
  /** คนปิด (ชื่อที่โชว์) — หลายคนได้ (งาน WIP มีผู้รับผิดชอบหลายคน) */
  people: string[];
  code: string | null;
  title: string;
  sku: string | null;
  qty: number | null;
  /** เวลาที่ปิด (ISO) */
  at: string;
  /** R2 key รูป · ไม่มี = null (จอขึ้นไอคอน) */
  image: string | null;
};

export type TvDoneDept = { dept: DeptKey; docs: number; qty: number };
export type TvDonePerson = { name: string; docs: number; qty: number; depts: DeptKey[] };
export type TvDoneToday = {
  /** วันที่ (เวลาไทย) YYYY-MM-DD */
  day: string;
  byDept: TvDoneDept[];
  leaders: TvDonePerson[];
  recent: TvDoneEvent[];
  /** แผนกที่ระบบมีที่เก็บข้อมูลปิดงาน (แผนกอื่น = ยังนับไม่ได้ ไม่ใช่ "ปิด 0") */
  tracked: DeptKey[];
};

export const TV_DONE_TRACKED: DeptKey[] = ["production", "production-wip"];
export const TV_DONE_RECENT = 12;
export const TV_DONE_LEADERS = 10;

const BKK = 7 * 3600_000;
/** เริ่มวันนี้ (เวลาไทย) เป็น ISO UTC + วันที่ YYYY-MM-DD — กันกับดัก UTC+7 */
export function bkkDayStart(now: Date = new Date()): { day: string; startIso: string } {
  const b = new Date(now.getTime() + BKK);
  const startMs = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - BKK;
  return { day: b.toISOString().slice(0, 10), startIso: new Date(startMs).toISOString() };
}

/** รวมงานปิด → ยอดต่อแผนก + อันดับคน + ล่าสุด N (เรียงเวลาใหม่สุดก่อน) */
export function summarizeDone(events: TvDoneEvent[], day: string, opts: { recent?: number; leaders?: number } = {}): TvDoneToday {
  const byDept = new Map<DeptKey, TvDoneDept>();
  const people = new Map<string, TvDonePerson>();
  for (const e of events) {
    const d = byDept.get(e.dept) ?? { dept: e.dept, docs: 0, qty: 0 };
    d.docs++; d.qty += e.qty ?? 0;
    byDept.set(e.dept, d);
    // งานที่ทำหลายคน = นับให้ทุกคน (ใบละ 1) · ชิ้นแบ่งไม่ได้ → นับเต็มให้ทุกคน
    for (const raw of new Set(e.people.map((p) => p.trim()).filter(Boolean))) {
      const p = people.get(raw) ?? { name: raw, docs: 0, qty: 0, depts: [] };
      p.docs++; p.qty += e.qty ?? 0;
      if (!p.depts.includes(e.dept)) p.depts.push(e.dept);
      people.set(raw, p);
    }
  }
  const leaders = [...people.values()]
    .sort((a, b) => b.docs - a.docs || b.qty - a.qty || a.name.localeCompare(b.name, "th"))
    .slice(0, opts.leaders ?? TV_DONE_LEADERS);
  const recent = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, opts.recent ?? TV_DONE_RECENT);
  return { day, byDept: [...byDept.values()], leaders, recent, tracked: TV_DONE_TRACKED };
}

/** ยอดของแผนกเดียว (กล่องบนจอแผนก) · แผนกที่ยังไม่มีที่เก็บ = null (อย่าโชว์ 0) */
export function doneForDept(done: TvDoneToday | null | undefined, dept: DeptKey): TvDoneDept | null {
  if (!done || !done.tracked.includes(dept)) return null;
  return done.byDept.find((d) => d.dept === dept) ?? { dept, docs: 0, qty: 0 };
}
