/**
 * ใบเช็กเวลาทำงาน + OT รายคน (ปฏิทิน A4 คนละแผ่น) — ส่วนข้อมูล · pure มีเทสต์ (เจ้าของเลือกแบบ A 2027-01-02)
 *   API = /api/payroll/time-card · ตัวสร้างใบ = lib/payroll-timecard-print · หน้าพิมพ์ = app/print/payroll-timecard
 *   เวลาเข้า/บ่าย/ออก มาจากไฟล์สแกนที่นำเข้า (attendance_import_rows) · สาย/ขาด/ลา/OT มาจากรายการที่ใช้คิดเงินเดือนจริง
 *   ⚠️ attendance_entries.late_minutes รวม "มาสาย" กับ "ออกก่อน" ไว้ช่องเดียว → แยกด้วยรายการตอนนำเข้า (manual_payloads)
 *   ห้ามใส่จำนวนเงิน
 */
import { attendanceRuleConfigFromContract, classifyScans, minutesFromTime, normalizeScanTimes, type AttendanceImportContract } from "@/lib/payroll-attendance-import";
import { isAttendanceScanExempt, shouldShowInAttendanceGrid } from "@/lib/payroll-attendance-rules";

type Row = Record<string, unknown>;
export const TIMECARD_HOURS_PER_DAY = 8;
/** สถานะรายการที่นับ — ชุดเดียวกับตารางเข้างาน (attendance-grid) */
const COUNTED = new Set(["approved", "review", "draft"]);
const counted = (r: Row) => COUNTED.has(String(r.status ?? "approved"));
const SCHEDULES: Record<string, number[]> = { office_5d: [1, 2, 3, 4, 5], part_time_weekend: [0, 6] };
const SIX_DAYS = [1, 2, 3, 4, 5, 6];

export type TimecardDay = {
  in?: string; noon?: string; out?: string;
  /** ช่องที่ฝ่ายบุคคลแก้/เติมเวลาเอง (ไม่ได้มาจากเครื่องสแกน) */
  edited?: ("in" | "noon" | "out")[];
  /** นาที */
  late?: number; early?: number; lateOrEarly?: number;
  /** ชั่วโมง */
  absence?: number; leave?: number; ot?: number;
  leaveType?: string;
  /** นอกช่วงสัญญา */
  outside?: boolean;
};
export type TimecardWarnKind = "absent_scanned" | "absent_partial_scanned" | "no_record" | "over_day";
export type TimecardWarning = { date: string; kind: TimecardWarnKind };
export type TimecardPerson = { id: string; code: string; name: string; nickname: string; days: Record<string, TimecardDay>; warnings: TimecardWarning[] };
export type TimecardData = {
  period: { id: string; period_name: string; start_date: string; end_date: string };
  holidays: { date: string; name: string }[];
  people: TimecardPerson[];
};

const num = (v: unknown) => Number(v) || 0;
const day10 = (v: unknown) => String(v ?? "").slice(0, 10);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** แถวสแกนที่ใช้ของแต่ละคน-วัน: นำเข้าซ้ำหลายรอบ → เอาแถวที่ยืนยันแล้วก่อน แล้วค่อยเอาที่ใหม่กว่า */
export function pickScanRows(rows: Row[]): Map<string, Row> {
  const out = new Map<string, Row>();
  const rank = (r: Row) => (r.status === "committed" ? "1" : "0") + String(r.updated_at ?? "");
  for (const r of rows) {
    if (!r.employee_id) continue;
    const k = `${String(r.employee_id)}::${day10(r.work_date)}`;
    const cur = out.get(k);
    if (!cur || rank(r) > rank(cur)) out.set(k, r);
  }
  return out;
}

/** แถวสแกน → เวลาเข้า/บ่าย/ออก + ช่องไหนแก้ด้วยมือ */
export function scanTimes(row: Row | undefined, contract: AttendanceImportContract = {}): Pick<TimecardDay, "in" | "noon" | "out" | "edited"> {
  if (!row) return {};
  const result = (row.result_payload ?? {}) as Row;
  const edit = result.manual_edit as Row | undefined;
  const raw = normalizeScanTimes(list(row.raw_scans));
  const before = edit ? normalizeScanTimes(list(edit.before)) : raw;
  const changed = raw.join() !== before.join();
  // ผลที่เก็บไว้คิดจากเวลาก่อนแก้ → ถ้าแก้เวลาแล้วต้องแยกใหม่ด้วยกติกาเดียวกับตอนนำเข้า
  const s = changed ? classifyScans(raw, attendanceRuleConfigFromContract(contract))
    : { morningIn: result.morningIn as string | undefined, noonIn: result.noonIn as string | undefined, finalOut: result.finalOut as string | undefined };
  const out: TimecardDay = {};
  if (s.morningIn) out.in = s.morningIn;
  if (s.noonIn) out.noon = s.noonIn;
  if (s.finalOut) out.out = s.finalOut;
  const scanned = new Set(before);
  const edited = (["in", "noon", "out"] as const).filter((k) => out[k] && !scanned.has(out[k] as string));
  if (changed && edited.length) out.edited = [...edited];
  return out;
}

/** นาทีรวมในรายการเงินเดือน → แยกมาสาย/ออกก่อน · ยอดไม่ตรงกับตอนนำเข้า (มีคนแก้ทีหลัง) = ไม่เดา คืนเป็นยอดรวม */
export function splitLate(total: number, row: Row | undefined): Pick<TimecardDay, "late" | "early" | "lateOrEarly"> {
  if (total <= 0) return {};
  const items = list(row?.manual_payloads) as Row[];
  const early = items.filter((p) => p.entry_type === "early_leave").reduce((a, p) => a + num(p.minutes), 0);
  const late = items.filter((p) => p.entry_type === "late").reduce((a, p) => a + num(p.minutes), 0);
  if (!early) return { late: total };
  if (late + early === total) return { ...(late ? { late } : {}), early };
  if (early === total) return { early };
  if (late === total) return { late };
  return { lateOrEarly: total };
}

export function timecardDates(start: string, end: string): { iso: string; day: number; dow: number }[] {
  const out: { iso: string; day: number; dow: number }[] = [];
  const e = new Date(`${day10(end)}T00:00:00Z`);
  for (const d = new Date(`${day10(start)}T00:00:00Z`); d <= e && out.length < 62; d.setUTCDate(d.getUTCDate() + 1))
    out.push({ iso: d.toISOString().slice(0, 10), day: d.getUTCDate(), dow: d.getUTCDay() });
  return out;
}

export function buildTimecards(input: {
  period: TimecardData["period"]; holidays: Row[]; employees: Row[]; contracts: Map<string, Row>;
  attendance: Row[]; leaves: Row[]; overtime: Row[]; scans: Row[];
  /** วันนี้ (เวลาไทย) — วันในอนาคตยังไม่เตือนว่าไม่มีข้อมูล */
  today: string;
}): TimecardData {
  const { period, contracts } = input;
  const dates = timecardDates(period.start_date, period.end_date);
  const holidays = input.holidays.map((h) => ({ date: day10(h.holiday_date ?? h.date), name: String(h.holiday_name ?? "") })).filter((h) => h.date);
  const holidaySet = new Set(holidays.map((h) => h.date));
  const scans = pickScanRows(input.scans);
  const sums = new Map<string, { late: number; absence: number; leave: number; ot: number; leaveTypes: string[] }>();
  const at = (emp: unknown, date: unknown) => {
    const k = `${String(emp)}::${day10(date)}`;
    let s = sums.get(k);
    if (!s) { s = { late: 0, absence: 0, leave: 0, ot: 0, leaveTypes: [] }; sums.set(k, s); }
    return s;
  };
  for (const r of input.attendance) if (counted(r)) { const s = at(r.employee_id, r.work_date); s.late += num(r.late_minutes); s.absence += num(r.absence_hours); }
  for (const r of input.leaves) if (counted(r)) { const s = at(r.employee_id, r.leave_date); s.leave += num(r.hours) || num(r.days) * TIMECARD_HOURS_PER_DAY; s.leaveTypes.push(String(r.leave_type ?? "")); }
  for (const r of input.overtime) if (counted(r)) at(r.employee_id, r.work_date).ot += num(r.hours);

  const people: TimecardPerson[] = [];
  for (const e of input.employees) {
    const id = String(e.id);
    const contract = contracts.get(id);
    const own = dates.map((d) => ({ d, k: `${id}::${d.iso}` }));
    const hasAny = own.some(({ k }) => { const s = sums.get(k); return !!s && (s.late || s.absence || s.leave || s.ot); });
    // งานเหมา/คนไม่มีสัญญาในงวด ไม่ต้องลงเวลา → ออกใบเฉพาะเมื่อมีรายการจริง (เช่น OT)
    if (!hasAny && !(contract && shouldShowInAttendanceGrid(contract))) continue;
    const clock = !!contract && shouldShowInAttendanceGrid(contract) && !isAttendanceScanExempt(contract);
    const schedule = SCHEDULES[String(contract?.work_schedule_id)] ?? SIX_DAYS;
    const from = day10(contract?.start_date), to = day10(contract?.end_date);
    const days: Record<string, TimecardDay> = {};
    const warnings: TimecardWarning[] = [];
    for (const { d, k } of own) {
      const s = sums.get(k), row = scans.get(k);
      const cell: TimecardDay = { ...scanTimes(row, (contract ?? {}) as AttendanceImportContract), ...splitLate(s?.late ?? 0, row) };
      if (s?.absence) cell.absence = s.absence;
      if (s?.leave) { cell.leave = s.leave; cell.leaveType = s.leaveTypes[0]; }
      if (s?.ot) cell.ot = s.ot;
      const outside = (!!from && d.iso < from) || (!!to && d.iso > to);
      if (outside) cell.outside = true;
      if (Object.keys(cell).length) days[d.iso] = cell;

      const scanned = [cell.in, cell.noon, cell.out].filter(Boolean).length;
      const workday = !!contract && !outside && schedule.includes(d.dow) && !holidaySet.has(d.iso);
      const off = (cell.absence ?? 0) + (cell.leave ?? 0);
      const first = minutesFromTime(cell.in), last = minutesFromTime(cell.out);
      if ((cell.absence ?? 0) >= TIMECARD_HOURS_PER_DAY && scanned) warnings.push({ date: d.iso, kind: "absent_scanned" });
      else if (cell.absence && scanned === 3 && first !== null && first <= 8 * 60 + 30 && last !== null && last >= 16 * 60 + 30) warnings.push({ date: d.iso, kind: "absent_partial_scanned" });
      else if (off + (s?.late ?? 0) / 60 > TIMECARD_HOURS_PER_DAY + 0.01) warnings.push({ date: d.iso, kind: "over_day" });
      else if (clock && workday && d.iso < input.today && !scanned && !off && !s?.late) warnings.push({ date: d.iso, kind: "no_record" });
    }
    people.push({
      id, code: String(e.employee_code ?? ""), name: `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim(), nickname: String(e.nickname ?? ""),
      days, warnings,
    });
  }
  people.sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  return { period, holidays, people };
}

export type TimecardTotals = { ot: number; late: number; lateDays: number; early: number; earlyDays: number; lateOrEarly: number; absence: number; leave: number };
export function timecardTotals(p: TimecardPerson): TimecardTotals {
  const t: TimecardTotals = { ot: 0, late: 0, lateDays: 0, early: 0, earlyDays: 0, lateOrEarly: 0, absence: 0, leave: 0 };
  for (const d of Object.values(p.days)) {
    t.ot += d.ot ?? 0; t.absence += d.absence ?? 0; t.leave += d.leave ?? 0;
    t.lateOrEarly += d.lateOrEarly ?? 0;
    if (d.late) { t.late += d.late; t.lateDays++; }
    if (d.early) { t.early += d.early; t.earlyDays++; }
  }
  return t;
}
