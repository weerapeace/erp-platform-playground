/**
 * Payroll — เวลาเข้า-ออก สาย ขาด ลา OT รายวันรายคน (สำหรับใบเช็กเวลา /print/payroll-timecard)
 * GET /api/payroll/time-card?period_id=...
 * ไม่มีจำนวนเงิน (ใบนี้แจกพนักงาน) · ตรรกะทั้งหมดอยู่ lib/payroll-timecard
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardPayroll } from "@/lib/payroll-auth";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadPeriodContractMap } from "@/lib/payroll-period-contracts-db";
import { buildTimecards, type TimecardData } from "@/lib/payroll-timecard";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;

export async function GET(req: NextRequest) {
  const denied = await guardPayroll(req);
  if (denied) return denied;
  const periodId = req.nextUrl.searchParams.get("period_id");
  if (!periodId) return NextResponse.json({ error: "ต้องระบุ period_id" }, { status: 400 });
  try {
    const a = supabaseAdmin();
    const { data: period, error } = await a.from("payroll_periods")
      .select("id, period_name, start_date, end_date, company_id").eq("id", periodId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!period) return NextResponse.json({ error: "ไม่พบงวดนี้" }, { status: 404 });

    const all = (table: string, cols: string) => fetchAllPages<Row>((from, to) => a.from(table).select(cols)
      .eq("payroll_period_id", periodId).order("id").range(from, to) as never, { strict: true });
    const [attendance, leaves, overtime, scans, contracts, holRes, profRes] = await Promise.all([
      all("attendance_entries", "id, employee_id, work_date, late_minutes, absence_hours, status"),
      all("leave_entries", "id, employee_id, leave_date, leave_type, days, hours, status"),
      all("overtime_entries", "id, employee_id, work_date, hours, status"),
      all("attendance_import_rows", "id, employee_id, work_date, raw_scans, result_payload, manual_payloads, status, updated_at"),
      loadPeriodContractMap(a, period as Row, { companyId: period.company_id as string | null }),
      a.from("payroll_period_holidays").select("holiday_date, holiday_name").eq("payroll_period_id", periodId),
      a.from("work_time_profiles").select("id, morning_check_in_cutoff, noon_check_in_cutoff, checkout_required_at, early_checkout_grace_minutes"),
    ]);
    if (holRes.error) throw new Error(holRes.error.message);
    if (profRes.error) throw new Error(profRes.error.message);
    const profiles = new Map(((profRes.data ?? []) as Row[]).map((p) => [String(p.id), p]));
    for (const c of contracts.values()) c.work_time_profiles = profiles.get(String(c.work_time_profile_id)) ?? null;

    const ids = [...new Set([...contracts.keys(), ...[...attendance, ...leaves, ...overtime].map((r) => String(r.employee_id))])];
    const employees = ids.length
      ? await fetchAllPages<Row>((from, to) => a.from("employees").select("id, employee_code, first_name, last_name, nickname")
        .in("id", ids).order("id").range(from, to), { strict: true })
      : [];
    const data: TimecardData = buildTimecards({
      period: { id: String(period.id), period_name: String(period.period_name), start_date: String(period.start_date), end_date: String(period.end_date) },
      holidays: (holRes.data ?? []) as Row[], employees, contracts, attendance, leaves, overtime, scans,
      today: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
    });
    return NextResponse.json({ ...data, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "โหลดข้อมูลเวลาเข้างานไม่ได้" }, { status: 500 });
  }
}
