"use client";

/**
 * PayrollPeriodPicker — ตัวเลือกงวดเงินเดือน (ของกลาง ใช้ทุกหน้าใน Payroll + แถบบน)
 *   งวดเดือนนี้/เดือนก่อนอยู่บน · งวดเก่า (ล็อก/จ่ายแล้ว/เก่ากว่า 2 เดือน) พับไว้ในแถวเดียว กดกางเข้าไปดูได้เหมือนเดิม
 *   อ่าน/เปลี่ยนงวดผ่าน usePayrollPeriod เอง ไม่ต้องส่งค่า · กติกาแบ่งกลุ่มอยู่ที่ lib/payroll-period-pick
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Popover } from "@/components/popover";
import { usePayrollPeriod } from "@/components/payroll/payroll-period-context";
import { bangkokToday, isCurrentPeriod, payrollPeriodStatusLabel, splitPeriods, type PayrollPeriod } from "@/lib/payroll-period-pick";

export function PayrollPeriodPicker({ size = "field", className = "w-[260px] max-w-full" }: {
  /** field = ช่องในหน้า · bar = ตัวเล็กในแถบบน */
  size?: "field" | "bar";
  /** ความกว้างปุ่ม */
  className?: string;
}) {
  const t = useT();
  const { periods, periodId, selectedPeriod, setPeriodId, loading } = usePayrollPeriod();
  const [showOld, setShowOld] = useState(false);
  const today = bangkokToday();
  const { active, old } = splitPeriods(periods, today);
  const empty = loading ? t("กำลังโหลด...", "Loading...") : t("เลือกงวด", "Choose period");

  const row = (p: PayrollPeriod, close: () => void) => {
    const on = p.id === periodId;
    return (
      <button key={p.id} type="button" aria-current={on ? "true" : undefined} onClick={() => { setPeriodId(p.id); close(); }}
        className={`flex min-h-[40px] w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm ${on ? "bg-emerald-50 font-semibold text-emerald-700" : "text-slate-700 hover:bg-slate-50"}`}>
        <span className="min-w-0 flex-1 truncate">{p.period_name}</span>
        <span className="shrink-0 text-xs font-normal text-slate-500">
          {isCurrentPeriod(p, today) ? `${t("เดือนนี้", "This month")} · ` : ""}{payrollPeriodStatusLabel(p.status)}
        </span>
      </button>
    );
  };

  return (
    <Popover width={300} panelClassName="w-[300px] p-1.5"
      trigger={(toggle, open) => (
        <button type="button" disabled={!periods.length} aria-haspopup="true" aria-expanded={open}
          aria-label={`${t("งวดเงินเดือน", "Payroll period")}: ${selectedPeriod?.period_name ?? empty}`}
          onClick={() => { setShowOld(selectedPeriod ? old.some((p) => p.id === selectedPeriod.id) : false); toggle(); }}
          className={`flex items-center gap-2 text-left disabled:opacity-50 ${size === "bar" ? "h-7 text-xs font-semibold text-slate-700" : "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"} ${className}`}>
          <span className="min-w-0 flex-1 truncate">{selectedPeriod?.period_name ?? empty}</span>
          {selectedPeriod && <span className="shrink-0 text-xs font-normal text-slate-500">{payrollPeriodStatusLabel(selectedPeriod.status)}</span>}
          <Icon value="i:chevron-down" className="shrink-0 text-slate-400" />
        </button>
      )}>
      {(close) => (
        <div>
          {active.map((p) => row(p, close))}
          {old.length > 0 && (
            <>
              <button type="button" aria-expanded={showOld} onClick={() => setShowOld((v) => !v)}
                className={`flex min-h-[40px] w-full items-center gap-2 px-2.5 py-2 text-left text-sm text-slate-500 hover:bg-slate-50 ${active.length ? "mt-1 border-t border-slate-100" : ""}`}>
                <span className="flex-1">{t("งวดเก่า", "Older periods")} ({old.length})</span>
                <Icon value={showOld ? "i:chevron-up" : "i:chevron-down"} className="text-slate-400" />
              </button>
              {showOld && old.map((p) => row(p, close))}
            </>
          )}
        </div>
      )}
    </Popover>
  );
}
