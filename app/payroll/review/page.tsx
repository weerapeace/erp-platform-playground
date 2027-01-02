"use client";

/**
 * Payroll module — ตรวจสอบเงินเดือน (Phase 3) — อ่านอย่างเดียว
 * เลือกงวด → ดูยอดรวมทั้งงวด (จำนวนคน/รายได้/หัก/ปกส./ภาษี/สุทธิ) + รายคน ของรอบคำนวณล่าสุด
 * ยอดรวมคิดจากทั้งงวดที่ server (ไม่ใช่แค่หน้าปัจจุบัน)
 */
import { LoadingState } from "@/components/state-views";
import { useEffect, useState, useCallback, type MouseEvent as ReactMouseEvent } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { usePayrollPeriod } from "@/components/payroll/payroll-period-context";
import { PayrollPeriodPicker } from "@/components/payroll/payroll-period-picker";

type Run = { id: string; run_no: number; calculated_at: string | null };
type Totals = { count: number; gross_pay: number; total_deduction: number; social_security_employee: number; withholding_tax: number; net_pay: number };
type IssueCounts = { negative_net: number; high_deduction: number; missing_base: number; zero_work_days: number; has_recurring: number };
type Line = {
  id: string; employee_code: string; employee_name: string; base_salary: number; gross_pay: number;
  total_deduction: number; social_security_employee: number; withholding_tax: number; net_pay: number;
  attendance_days: number; attendance_hours: number; recurring_earning_amount: number; recurring_deduction_amount: number;
  late_deduction: number; absence_deduction: number; unpaid_leave_deduction: number; overtime_amount: number; other_deduction: number;
  allowance_amount?: number; bonus_amount?: number; commission_amount?: number; paid_minutes?: number | null;
  daily_wage_amount?: number; hourly_wage_amount?: number; piece_rate_amount?: number; contract_type?: string | null;
  daily_rate?: number | null; hourly_rate?: number | null;
  status: string; issue_flags?: string[];
};
// เงินประจำเพิ่ม/หัก ถูกเครื่องคำนวณรวมไว้ใน allowance_amount / other_deduction แล้ว (lib/payroll-calc-engine)
//   → ช่อง "พิเศษ" / "หักอื่น" ต้องลบส่วนประจำออก ไม่งั้นโชว์ซ้ำ 2 ช่อง (เจ้าของถาม 2026-11-30)
const oneTimeAllowance = (l: Line) => Math.max(Number(l.allowance_amount ?? 0) - Number(l.recurring_earning_amount ?? 0), 0);
const otherDedOnly = (l: Line) => Math.max(Number(l.other_deduction ?? 0) - Number(l.recurring_deduction_amount ?? 0), 0);
// เงินเพิ่มพิเศษ (ครั้งเดียว) = เบี้ยเลี้ยงครั้งเดียว/โบนัส/คอมมิชชั่น (ไม่รวมเงินประจำ)
const specialAmt = (l: Line) => oneTimeAllowance(l) + Number(l.bonus_amount ?? 0) + Number(l.commission_amount ?? 0);
// ค่าจ้างหลักของงวด: รายเดือน = เงินเดือน · รายวัน = วัน × ค่าแรง · รายชม. · ชิ้นงาน
const wageAmt = (l: Line) => Number(l.base_salary ?? 0) + Number(l.daily_wage_amount ?? 0) + Number(l.hourly_wage_amount ?? 0) + Number(l.piece_rate_amount ?? 0);
const wageKind = (l: Line): string => {
  if (Number(l.base_salary) > 0) return "";
  if (Number(l.daily_wage_amount) > 0) return "รายวัน";
  if (Number(l.hourly_wage_amount) > 0) return "รายชม.";
  if (Number(l.piece_rate_amount) > 0) return "ชิ้นงาน";
  return l.contract_type === "contractor" ? "ผู้รับเหมา" : "";
};
// ป้ายใต้ค่าจ้าง: "รายวัน · ฿400/วัน"
const wageBadge = (l: Line): string => {
  const k = wageKind(l);
  if (k === "รายวัน" && Number(l.daily_rate) > 0) return `รายวัน · ฿${Number(l.daily_rate).toLocaleString("th-TH")}/วัน`;
  if (k === "รายชม." && Number(l.hourly_rate) > 0) return `รายชม. · ฿${Number(l.hourly_rate).toLocaleString("th-TH")}/ชม.`;
  return k;
};
const wageLabel = (l: Line) => { const k = wageKind(l); return k && k !== "ผู้รับเหมา" ? `ค่าจ้าง${k}` : "เงินเดือน"; };
const wageTip = (l: Line) => {
  const k = wageKind(l);
  if (k === "รายวัน") return `ค่าจ้างรายวัน = ${l.attendance_days} วัน × ${Number(l.daily_rate) > 0 ? baht(l.daily_rate) : "ค่าแรง"}/วัน = ${baht(l.daily_wage_amount)}`;
  if (k === "รายชม.") return `ค่าจ้างรายชั่วโมง = ${l.attendance_hours} ชม. × ${Number(l.hourly_rate) > 0 ? baht(l.hourly_rate) : "ค่าแรง"}/ชม. = ${baht(l.hourly_wage_amount)}`;
  if (k === "ชิ้นงาน") return `ค่าจ้างตามชิ้นงาน ${baht(l.piece_rate_amount)}`;
  if (k === "ผู้รับเหมา") return "ผู้รับเหมา — ไม่มีเงินเดือน/ค่าจ้างรายวัน";
  return "เงินเดือนตามสัญญา (เข้า/ออกกลางงวด = ตัดตามสัดส่วนวัน)";
};
// สุทธิก่อนปัดเศษ = รายได้รวม − หักรวม (ค่าก่อนเครื่องปัดให้เหลือ 2 ตำแหน่ง)
const netBeforeRound = (l: Line) => Number(l.gross_pay) - Number(l.total_deduction);
type FilterMode = "all" | "negative" | "high_deduction" | "missing_base" | "zero_days" | "recurring";

const baht = (v: unknown) => v == null ? "—" : `฿${Number(v).toLocaleString("th-TH", { minimumFractionDigits: 2 })}`;
// สุทธิ (จ่ายจริง) — ปัดเศษเป็นจำนวนเต็มบาท ไม่มีทศนิยม
const bahtInt = (v: unknown) => v == null ? "—" : `฿${Math.round(Number(v)).toLocaleString("th-TH")}`;
// วันจ่ายจริงแบบ "X วัน Y ชม. Z นาที" (จาก paid_minutes) เหมือนหน้าข้อมูลคำนวณ
function paidDuration(totalMinutes?: number | null, hoursPerDay = 8): string {
  if (totalMinutes == null || Number.isNaN(totalMinutes)) return "—";
  const minutes = Math.max(Math.round(totalMinutes), 0);
  const dayMin = Math.max(Math.round(hoursPerDay * 60), 1);
  const days = Math.floor(minutes / dayMin), rem = minutes % dayMin;
  const hours = Math.floor(rem / 60), mins = rem % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days} วัน`);
  if (hours) parts.push(`${hours} ชม.`);
  if (mins) parts.push(`${mins} นาที`);
  return parts.length ? parts.join(" ") : "0 วัน";
}
// tooltip ที่มาของยอดแต่ละช่อง
const specialTip = (l: Line) => [
  oneTimeAllowance(l) ? `เบี้ยเลี้ยง ${baht(oneTimeAllowance(l))}` : "",
  Number(l.bonus_amount) ? `โบนัส ${baht(l.bonus_amount)}` : "",
  Number(l.commission_amount) ? `คอมมิชชั่น ${baht(l.commission_amount)}` : "",
].filter(Boolean).join(" + ") || "ไม่มีเงินเพิ่มพิเศษ";
const deductTip = (l: Line) => [
  Number(l.late_deduction) ? `มาสาย ${baht(l.late_deduction)}` : "",
  Number(l.absence_deduction) ? `ขาดงาน ${baht(l.absence_deduction)}` : "",
  Number(l.unpaid_leave_deduction) ? `ลาไม่รับเงิน ${baht(l.unpaid_leave_deduction)}` : "",
].filter(Boolean).join(" + ") || "ไม่มีหักสาย/ขาด/ลา";
const grossTip = (l: Line) => `${wageLabel(l)} ${baht(wageAmt(l))} + ประจำเพิ่ม ${baht(l.recurring_earning_amount)} + พิเศษ ${baht(specialAmt(l))} + OT ${baht(l.overtime_amount)} = ${baht(l.gross_pay)}`;
const totalDedTip = (l: Line) => `สาย/ขาด/ลา ${baht(Number(l.late_deduction)+Number(l.absence_deduction)+Number(l.unpaid_leave_deduction))} + ปกส. ${baht(l.social_security_employee)} + หักอื่น ${baht(otherDedOnly(l))} + ประจำหัก ${baht(l.recurring_deduction_amount)}`;
const recurringTip = (l: Line) => `เพิ่มประจำ ${baht(l.recurring_earning_amount)} − หักประจำ ${baht(l.recurring_deduction_amount)}`;
const STATUS_TH: Record<string, { th: string; cls: string }> = {
  draft: { th: "ร่าง", cls: "bg-slate-100 text-slate-600" },
  review: { th: "รอตรวจ", cls: "bg-amber-100 text-amber-700" },
  approved: { th: "อนุมัติ", cls: "bg-blue-100 text-blue-700" },
  locked: { th: "ล็อกแล้ว", cls: "bg-purple-100 text-purple-700" },
  paid: { th: "จ่ายแล้ว", cls: "bg-emerald-100 text-emerald-700" },
  cancelled: { th: "ยกเลิก", cls: "bg-red-100 text-red-700" },
  held: { th: "พักไว้", cls: "bg-orange-100 text-orange-700" },
};
const STATUS_LABEL: Record<string, string> = {
  draft: "ร่าง",
  review: "รอตรวจ",
  approved: "อนุมัติแล้ว",
  locked: "ล็อกงวดแล้ว",
  paid: "จ่ายแล้ว",
  cancelled: "ยกเลิก",
};
const TRANSITIONS: Record<string, string[]> = {
  draft: ["review", "cancelled"],
  review: ["approved", "draft", "cancelled"],
  approved: ["locked", "review", "cancelled"],
  locked: ["paid", "approved"],
  paid: [],
  cancelled: ["draft"],
};
const actionLabel = (from: string, to: string) => {
  if (to === "review") return from === "draft" ? "ส่งตรวจ" : "ถอยกลับรอตรวจ";
  if (to === "approved") return from === "locked" ? "ปลดล็อกกลับอนุมัติ" : "อนุมัติผลเงินเดือน";
  if (to === "locked") return "ล็อกงวด";
  if (to === "paid") return "ส่งไปจ่าย / จ่ายแล้ว";
  if (to === "draft") return "ส่งกลับไปแก้";
  if (to === "cancelled") return "ยกเลิกงวด";
  return to;
};
const actionClass = (to: string) => {
  if (to === "approved") return "bg-blue-600 hover:bg-blue-700";
  if (to === "locked") return "bg-purple-600 hover:bg-purple-700";
  if (to === "paid") return "bg-emerald-600 hover:bg-emerald-700";
  if (to === "cancelled") return "bg-red-600 hover:bg-red-700";
  if (to === "review") return "bg-amber-600 hover:bg-amber-700";
  return "bg-slate-600 hover:bg-slate-700";
};
const badge = (s: string) => {
  const m = STATUS_TH[s] ?? { th: s, cls: "bg-slate-100 text-slate-600" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${m.cls}`}>{m.th}</span>;
};

// คอลัมน์ตาราง (label/ที่มา tooltip/แนว/กว้างเริ่มต้น) — ลากปรับความกว้างได้
const COLS: { key: string; label: string; title: string; align: "left" | "right" | "center"; w: number }[] = [
  { key: "code",   label: "รหัส",          title: "รหัสพนักงาน", align: "left", w: 70 },
  { key: "name",   label: "พนักงาน",       title: "ชื่อ-นามสกุล (ชื่อเล่น)", align: "left", w: 180 },
  { key: "salary", label: "เงินเดือน",     title: "รายเดือน = เงินเดือนตามสัญญา · รายวัน = วันทำงาน × ค่าแรงต่อวัน (มีป้าย ‘รายวัน’) — ชี้ที่ตัวเลขเพื่อดูที่มา", align: "right", w: 105 },
  { key: "days",   label: "วันจ่ายจริง",   title: "เวลาทำงานที่จ่ายจริง (วัน/ชม./นาที) = วันทำงานฐาน − ขาด/ลา/สาย — เท่ากับหน้า ‘ข้อมูลคำนวณ’", align: "right", w: 140 },
  { key: "recur",  label: "ประจำ +/-",     title: "เงินเพิ่ม/หักประจำ (รายการประจำ) สุทธิ — ชี้ที่ตัวเลขเพื่อดูที่มา", align: "right", w: 100 },
  { key: "special",label: "พิเศษ",         title: "เงินเพิ่มพิเศษครั้งเดียว (เบี้ยเลี้ยง/โบนัส/คอมมิชชั่น) — ชี้ที่ตัวเลขเพื่อดูที่มา", align: "right", w: 95 },
  { key: "late",   label: "สาย/ขาด/ลา",    title: "หักจากมาสาย + ขาดงาน + ลาไม่รับเงิน — ชี้ที่ตัวเลขเพื่อดูที่มา", align: "right", w: 105 },
  { key: "ot",     label: "OT",            title: "ค่าล่วงเวลา (ชม. × อัตรา × ตัวคูณที่ตั้งไว้)", align: "right", w: 90 },
  { key: "gross",  label: "รายได้รวม",     title: "รายได้รวมก่อนหัก — ชี้ที่ตัวเลขเพื่อดูที่มา", align: "right", w: 110 },
  { key: "ded",    label: "หักรวม",        title: "ยอดหักทั้งหมด — ชี้ที่ตัวเลขเพื่อดูที่มา", align: "right", w: 110 },
  { key: "sso",    label: "ปกส.",          title: "ประกันสังคม (ฝั่งพนักงาน)", align: "right", w: 90 },
  { key: "tax",    label: "ภาษี",          title: "ภาษีหัก ณ ที่จ่าย (บริษัทออกให้ — ไม่หักจากสุทธิ)", align: "right", w: 90 },
  { key: "net",    label: "สุทธิ",         title: "จ่ายสุทธิ = รายได้รวม − หักรวม (ไม่รวมภาษี) ปัดเศษเป็นจำนวนเต็มบาท", align: "right", w: 110 },
  { key: "netraw", label: "สุทธิก่อนปัดเศษ", title: "สุทธิก่อนปัดเศษ = รายได้รวม − หักรวม (2 ตำแหน่ง)", align: "right", w: 125 },
  { key: "status", label: "สถานะ",         title: "สถานะรายการของงวด", align: "center", w: 90 },
];
// ตัวเลข + จุด ? บอกว่ามี tooltip ที่มา
const cls = (a: string) => a === "left" ? "text-left" : a === "center" ? "text-center" : "text-right";

export default function PayrollReviewPage() {
  const { periods, periodId, selectedPeriod: curPeriod, refreshPeriods } = usePayrollPeriod();
  const t = useT();
  const [runId, setRunId] = useState("");
  const [runs, setRuns] = useState<Run[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [periodStatus, setPeriodStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [issueCounts, setIssueCounts] = useState<IssueCounts | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [colW, setColW] = useState<number[]>(() => COLS.map((c) => c.w));   // ความกว้างคอลัมน์ (ลากปรับ)
  const startResize = (e: ReactMouseEvent, i: number) => {
    e.preventDefault();
    const startX = e.clientX, startW = colW[i];
    const onMove = (ev: MouseEvent) => setColW((w) => w.map((x, idx) => (idx === i ? Math.max(56, startW + (ev.clientX - startX)) : x)));
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
  };

  const load = useCallback(async (pid: string, rid?: string) => {
    if (!pid) return;
    setLoading(true); setErr(null);
    try {
      const url = `/api/payroll/period-summary?period_id=${encodeURIComponent(pid)}${rid ? `&run_id=${encodeURIComponent(rid)}` : ""}`;
      const j = await apiFetch(url).then((r) => r.json());
      if (j.error) { setErr(j.error); setTotals(null); setLines([]); }
      else {
        setTotals(j.totals); setIssueCounts(j.issue_counts ?? null); setLines(j.data as Line[]); setRuns(j.runs as Run[]);
        setRunId(j.run?.id ?? ""); setPeriodStatus(j.period_status ?? "");
      }
    } catch { setErr("โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (periodId) load(periodId); }, [periodId, load]);

  const shown = lines
    .filter((l) => q.trim() ? `${l.employee_code} ${l.employee_name}`.toLowerCase().includes(q.trim().toLowerCase()) : true)
    .filter((l) => {
      if (filterMode === "negative") return l.net_pay < 0;
      if (filterMode === "high_deduction") return l.gross_pay > 0 && l.total_deduction / l.gross_pay >= 0.5;
      if (filterMode === "missing_base") return l.base_salary <= 0 && l.gross_pay <= 0;
      if (filterMode === "zero_days") return l.attendance_days <= 0;
      if (filterMode === "recurring") return l.recurring_earning_amount > 0 || l.recurring_deduction_amount > 0;
      return true;
    });

  function exportCsv() {
    const head = ["รหัส", "พนักงาน", "เงินเดือน/ค่าจ้าง", "วันจ่ายจริง", "พิเศษ", "รายได้รวม", "หักรวม", "ปกส.", "ภาษี", "สุทธิ", "สุทธิก่อนปัดเศษ", "สถานะ"];
    const rows = shown.map((l) => [l.employee_code, l.employee_name, wageAmt(l), l.attendance_days, specialAmt(l), l.gross_pay, l.total_deduction, l.social_security_employee, l.withholding_tax, l.net_pay, netBeforeRound(l), l.status]);
    const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `payroll-${periods.find((p) => p.id === periodId)?.period_name ?? "review"}.csv`; a.click();
  }

  const currentStatus = periodStatus || curPeriod?.status || "";
  const nextStatuses = TRANSITIONS[currentStatus] ?? [];

  async function changeStatus(toStatus: string) {
    if (!periodId || !curPeriod) return;
    const fromLabel = STATUS_LABEL[currentStatus] ?? currentStatus;
    const toLabel = STATUS_LABEL[toStatus] ?? toStatus;
    const extra = toStatus === "locked"
      ? "\n\nหลังล็อกงวดแล้วจะแก้ตัวเลขเงินเดือนไม่ควรทำ เว้นแต่ปลดล็อกกลับมาแก้"
      : toStatus === "paid"
        ? "\n\nใช้เมื่อออกสลิปและเตรียมจ่าย/จ่ายจริงแล้ว"
        : "";
    if (!confirm(`ยืนยันเปลี่ยนสถานะงวด "${curPeriod.period_name}"\nจาก "${fromLabel}" เป็น "${toLabel}" ?${extra}`)) return;
    setBusyAction(toStatus); setErr(null); setActionMsg(null);
    try {
      const res = await apiFetch("/api/payroll/period-status", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period_id: periodId, to_status: toStatus }),
      });
      const j = await res.json();
      if (!res.ok || j.error) { setErr(j.error ?? `เปลี่ยนสถานะไม่สำเร็จ (HTTP ${res.status})`); return; }
      setPeriodStatus(toStatus);
      await refreshPeriods();
      setActionMsg(`เปลี่ยนสถานะเป็น "${toLabel}" แล้ว`);
      await load(periodId, runId || undefined);
    } catch { setErr("เปลี่ยนสถานะไม่สำเร็จ"); }
    finally { setBusyAction(null); }
  }

  async function generatePayslips() {
    if (!periodId || !curPeriod) return;
    if (!confirm(`ออกสลิปงวด "${curPeriod.period_name}" จากผลคำนวณล่าสุด?\n\nถ้ามีสลิปเดิม ระบบจะอัปเดต ไม่สร้างซ้ำ`)) return;
    setBusyAction("generate_payslips"); setErr(null); setActionMsg(null);
    try {
      const res = await apiFetch("/api/payroll/payslips/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period_id: periodId }),
      });
      const j = await res.json();
      if (!res.ok || j.error) { setErr(j.error ?? `ออกสลิปไม่สำเร็จ (HTTP ${res.status})`); return; }
      setActionMsg(`ออกสลิปสำเร็จ: ใหม่ ${j.data.created} · อัปเดต ${j.data.updated} · รวม ${j.data.total}`);
    } catch { setErr("ออกสลิปไม่สำเร็จ"); }
    finally { setBusyAction(null); }
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <h1 className="text-xl font-bold text-slate-800">✅ ตรวจสอบเงินเดือน</h1>
      <p className="text-sm text-slate-500 mb-4">เลือกงวดเพื่อดูผลคำนวณ ตรวจเคสเสี่ยง แล้วปิดงวดตามขั้นตอนก่อนออกสลิป/จ่ายเงินจริง</p>

      <div className="flex flex-wrap items-end gap-3 mb-5">
        <div>
          <label className="block text-xs text-slate-500 mb-1">งวด</label>
          <PayrollPeriodPicker />
        </div>
        {runs.length > 1 && (
          <div>
            <label className="block text-xs text-slate-500 mb-1">รอบคำนวณ</label>
            <select value={runId} onChange={(e) => { setRunId(e.target.value); load(periodId, e.target.value); }}
              className="h-10 px-3 border border-slate-300 rounded-lg text-sm">
              {runs.map((r) => <option key={r.id} value={r.id}>รอบที่ {r.run_no}{r.calculated_at ? ` · ${new Date(r.calculated_at).toLocaleDateString("th-TH")}` : ""}</option>)}
            </select>
          </div>
        )}
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs text-slate-500 mb-1">ค้นหาพนักงาน</label>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="รหัส / ชื่อ"
            className="h-10 w-full px-3 border border-slate-300 rounded-lg text-sm" />
        </div>
        <button onClick={exportCsv} disabled={!lines.length}
          className="h-10 px-4 border border-slate-300 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40">⬇ Export CSV</button>
        {/* ใบให้พนักงานเช็กชั่วโมง OT กันเอง — ไม่มีจำนวนเงิน */}
        <a href={`/print/payroll-ot?period_id=${encodeURIComponent(periodId)}`} target="_blank" rel="noopener"
          className={`h-10 px-4 border border-slate-300 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 ${periodId ? "" : "pointer-events-none opacity-40"}`}>
          <Icon value="i:printer" /> {t("พิมพ์ OT รายวัน", "Print daily OT")}
        </a>
        {/* ใบ A4 คนละแผ่น: ปฏิทินเวลาเข้า-ออก สาย ขาด ลา OT ให้พนักงานเช็กของตัวเอง */}
        <a href={`/print/payroll-timecard?period_id=${encodeURIComponent(periodId)}`} target="_blank" rel="noopener"
          className={`h-10 px-4 border border-slate-300 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 ${periodId ? "" : "pointer-events-none opacity-40"}`}>
          <Icon value="i:calendar" /> {t("ใบเช็กเวลารายคน", "Time check sheets")}
        </a>
        {curPeriod && <span className="h-10 flex items-center">{badge(periodStatus || curPeriod.status)}</span>}
      </div>

      {curPeriod && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-800">ขั้นตอนหลังตรวจเงินเดือน</div>
              <div className="text-xs text-slate-500 mt-0.5">อนุมัติเมื่อตรวจยอดแล้ว → ล็อกงวดเพื่อกันแก้พลาด → ออกสลิป → ส่งไปจ่าย</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {nextStatuses.map((to) => (
                <button key={to} onClick={() => changeStatus(to)} disabled={!!busyAction || (to === "approved" && !lines.length)}
                  className={`h-9 px-3 rounded-lg text-xs font-medium text-white disabled:opacity-40 ${actionClass(to)}`}>
                  {busyAction === to ? "กำลังทำ..." : actionLabel(currentStatus, to)}
                </button>
              ))}
              <button onClick={generatePayslips} disabled={!!busyAction || !lines.length || currentStatus === "cancelled"}
                className="h-9 px-3 rounded-lg text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-40">
                {busyAction === "generate_payslips" ? "กำลังออกสลิป..." : "ออกสลิป"}
              </button>
              <a href={`/payroll/payslips?period_id=${encodeURIComponent(periodId)}`}
                className="h-9 px-3 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center">ไปหน้าสลิป</a>
              <a href="/payroll/payments"
                className="h-9 px-3 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center">ไปหน้าจ่ายเงิน</a>
            </div>
          </div>
          {actionMsg && <div className="mt-3 rounded-lg bg-emerald-50 text-emerald-800 px-3 py-2 text-sm">{actionMsg}</div>}
        </div>
      )}

      {err && <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm mb-4">{err}</div>}

      {totals && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
          <Card label="จำนวนคน" value={totals.count.toLocaleString("th-TH")} cls="bg-slate-50 text-slate-700 border-slate-200" />
          <Card label="รายได้รวม" value={baht(totals.gross_pay)} cls="bg-blue-50 text-blue-700 border-blue-200" />
          <Card label="หักรวม" value={baht(totals.total_deduction)} cls="bg-amber-50 text-amber-700 border-amber-200" />
          <Card label="ประกันสังคม" value={baht(totals.social_security_employee)} cls="bg-slate-50 text-slate-700 border-slate-200" />
          <Card label="ภาษี" value={baht(totals.withholding_tax)} cls="bg-slate-50 text-slate-700 border-slate-200" />
          <Card label="จ่ายสุทธิ" value={baht(totals.net_pay)} cls="bg-emerald-50 text-emerald-700 border-emerald-200" />
        </div>
      )}

      {issueCounts && (
        <div className="flex flex-wrap gap-2 mb-4">
          <FilterChip active={filterMode === "all"} onClick={() => setFilterMode("all")} label={`ทั้งหมด ${lines.length}`} />
          <FilterChip active={filterMode === "negative"} onClick={() => setFilterMode("negative")} label={`สุทธิติดลบ ${issueCounts.negative_net}`} tone="red" />
          <FilterChip active={filterMode === "high_deduction"} onClick={() => setFilterMode("high_deduction")} label={`หักเกิน 50% ${issueCounts.high_deduction}`} tone="amber" />
          <FilterChip active={filterMode === "missing_base"} onClick={() => setFilterMode("missing_base")} label={`ไม่มีฐานเงิน ${issueCounts.missing_base}`} tone="slate" />
          <FilterChip active={filterMode === "zero_days"} onClick={() => setFilterMode("zero_days")} label={`วันจ่ายจริง 0 ${issueCounts.zero_work_days}`} tone="slate" />
          <FilterChip active={filterMode === "recurring"} onClick={() => setFilterMode("recurring")} label={`มีเงินประจำ ${issueCounts.has_recurring}`} tone="emerald" />
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200">
          <table className="text-sm" style={{ tableLayout: "fixed", width: colW.reduce((a, b) => a + b, 0) }}>
            <colgroup>{COLS.map((c, i) => <col key={c.key} style={{ width: `${colW[i]}px` }} />)}</colgroup>
            <thead className="sticky top-0 z-20 bg-slate-50 text-slate-500 text-xs">
              <tr>
                {COLS.map((c, i) => {
                  const frozen = i === 0 || i === 1;   // freeze รหัส + พนักงาน (ค้างซ้าย)
                  const stickyCls = i === 0 ? "sticky left-0 z-30" : i === 1 ? "sticky z-30" : "";
                  return (
                    <th key={c.key} title={c.title} style={i === 1 ? { left: colW[0] } : undefined}
                      className={`relative px-3 py-2 bg-slate-50 ${stickyCls} ${cls(c.align)} ${frozen ? "border-r border-slate-200" : ""}`}>
                      <span className="truncate">{c.label}</span>
                      {i < COLS.length - 1 && (
                        <span onMouseDown={(e) => startResize(e, i)} title="ลากปรับความกว้าง"
                          className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize select-none hover:bg-blue-300" />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.id} className="group border-t border-slate-100 hover:bg-slate-50">
                  <td className="sticky left-0 z-10 border-r border-slate-100 bg-white px-3 py-2 font-mono text-xs truncate group-hover:bg-slate-50">{l.employee_code}</td>
                  <td className="sticky z-10 border-r border-slate-100 bg-white px-3 py-1.5 group-hover:bg-slate-50" style={{ left: colW[0] }} title={l.employee_name}>
                    {(() => {
                      const m = l.employee_name.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
                      const name = m ? m[1] : l.employee_name;
                      const nick = m ? m[2] : "";
                      return <><div className="truncate">{name}</div>{nick && <div className="truncate text-xs text-slate-400">({nick})</div>}</>;
                    })()}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums" title={wageTip(l)}>
                    {wageKind(l) === "ผู้รับเหมา" ? <span className="text-slate-400">—</span> : baht(wageAmt(l))}
                    {wageKind(l) && <span className="block text-[10px] leading-tight text-slate-400 whitespace-nowrap">{wageBadge(l)}</span>}
                  </td>
                  <td className="px-3 py-2 text-right text-xs tabular-nums text-slate-600" title="เวลาทำงานที่จ่ายจริง = วันทำงานฐาน − ขาด/ลา/สาย (เท่าหน้าข้อมูลคำนวณ)">
                    {l.paid_minutes != null ? paidDuration(l.paid_minutes) : (l.attendance_days ? `${l.attendance_days} วัน` : "—")}
                    <sup className="ml-0.5 text-[9px] text-slate-300">?</sup>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums" title={recurringTip(l)}>
                    <span className="text-emerald-700">{l.recurring_earning_amount ? baht(l.recurring_earning_amount) : "—"}</span>
                    {l.recurring_deduction_amount ? <span className="block text-red-600">-{baht(l.recurring_deduction_amount).replace("฿", "")}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-emerald-700" title={specialTip(l)}>
                    {specialAmt(l) ? <>{baht(specialAmt(l))}<sup className="ml-0.5 text-[9px] text-slate-300">?</sup></> : "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-red-600" title={deductTip(l)}>
                    {(l.late_deduction + l.absence_deduction + l.unpaid_leave_deduction) ? <>{baht(l.late_deduction + l.absence_deduction + l.unpaid_leave_deduction)}<sup className="ml-0.5 text-[9px] text-red-300">?</sup></> : "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{l.overtime_amount ? baht(l.overtime_amount) : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums" title={grossTip(l)}>{baht(l.gross_pay)}<sup className="ml-0.5 text-[9px] text-slate-300">?</sup></td>
                  <td className="px-3 py-2 text-right tabular-nums text-amber-700" title={totalDedTip(l)}>{baht(l.total_deduction)}<sup className="ml-0.5 text-[9px] text-amber-300">?</sup></td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{baht(l.social_security_employee)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{baht(l.withholding_tax)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium" title={`สุทธิก่อนปัดเศษ ${baht(netBeforeRound(l))}`}>{bahtInt(l.net_pay)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{baht(netBeforeRound(l))}</td>
                  <td className="px-3 py-2 text-center">{badge(l.status)}</td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr><td colSpan={15} className="px-3 py-10 text-center text-slate-400 text-sm">
                  {lines.length === 0 ? "งวดนี้ยังไม่มีผลคำนวณ — ไปที่หน้า “คำนวณงวด” เพื่อคำนวณและบันทึก" : "ไม่พบพนักงานที่ค้นหา"}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Card({ label, value, cls }: { label: string; value: React.ReactNode; cls: string }) {
  return <div className={`rounded-xl border px-4 py-3 ${cls}`}><div className="text-lg font-bold tabular-nums truncate">{value}</div><div className="text-xs opacity-80">{label}</div></div>;
}

function FilterChip({ active, onClick, label, tone = "blue" }: { active: boolean; onClick: () => void; label: string; tone?: "blue" | "red" | "amber" | "slate" | "emerald" }) {
  const on = {
    blue: "border-blue-300 bg-blue-50 text-blue-700",
    red: "border-red-300 bg-red-50 text-red-700",
    amber: "border-amber-300 bg-amber-50 text-amber-700",
    slate: "border-slate-300 bg-slate-50 text-slate-700",
    emerald: "border-emerald-300 bg-emerald-50 text-emerald-700",
  }[tone];
  return <button onClick={onClick} className={`h-8 px-3 rounded-lg border text-xs font-medium ${active ? on : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>{label}</button>;
}
