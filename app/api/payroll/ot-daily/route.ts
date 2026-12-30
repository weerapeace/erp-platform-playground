/**
 * Payroll — ชั่วโมง OT รายวันรายคน (สำหรับใบพิมพ์ /print/payroll-ot)
 * GET /api/payroll/ot-daily?period_id=...
 * คืนเฉพาะชั่วโมง ไม่มีจำนวนเงิน (ใบนี้พนักงานเห็นของกันและกัน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardPayroll } from "@/lib/payroll-auth";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadPeriodContractMap } from "@/lib/payroll-period-contracts-db";
import type { OtDailyPerson } from "@/lib/payroll-ot-print";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;
/** สถานะรายการที่นับ — ชุดเดียวกับตารางเข้างาน (attendance-grid) */
const COUNTED = ["approved", "review", "draft"];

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

    const [ot, contracts, holRes] = await Promise.all([
      fetchAllPages<Row>((from, to) => a.from("overtime_entries").select("id, employee_id, work_date, hours, status")
        .eq("payroll_period_id", periodId).order("id").range(from, to), { strict: true }),
      loadPeriodContractMap(a, period as Row, { companyId: period.company_id as string | null }),
      a.from("payroll_period_holidays").select("*").eq("payroll_period_id", periodId),
    ]);

    const hours = new Map<string, Record<string, number>>();
    for (const r of ot) {
      if (!COUNTED.includes(String(r.status ?? "approved"))) continue;
      const h = Number(r.hours) || 0;
      if (h <= 0) continue;
      const id = String(r.employee_id), d = String(r.work_date).slice(0, 10);
      const cur = hours.get(id) ?? {};
      cur[d] = (cur[d] ?? 0) + h;
      hours.set(id, cur);
    }

    const ids = [...new Set([...hours.keys(), ...contracts.keys()])];
    const emps = ids.length
      ? await fetchAllPages<Row>((from, to) => a.from("employees").select("id, employee_code, first_name, last_name, nickname")
        .in("id", ids).order("id").range(from, to), { strict: true })
      : [];
    const people: OtDailyPerson[] = emps.map((e) => ({
      id: String(e.id),
      code: String(e.employee_code ?? ""),
      name: `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim(),
      nickname: String(e.nickname ?? ""),
      hours: hours.get(String(e.id)) ?? {},
    }));
    const holidays = ((holRes.data ?? []) as Row[]).map((h) => String(h.holiday_date ?? h.date ?? "").slice(0, 10)).filter(Boolean);
    return NextResponse.json({
      period: { id: period.id, period_name: period.period_name, start_date: period.start_date, end_date: period.end_date },
      holidays, people, error: null,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "โหลดข้อมูล OT ไม่ได้" }, { status: 500 });
  }
}
