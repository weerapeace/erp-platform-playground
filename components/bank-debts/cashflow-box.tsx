"use client";

/**
 * กล่อง "ในหน้ากระแสเงินสด" (สเปกการเงินข้อ 7.6) — โชว์ในทุก drawer หนี้ที่เปิดจากหน้า /bank-debts
 * บอกว่าก้อนนี้ถูกนับในหน้า /cashflow หรือยัง และเพราะอะไร + ปุ่มแก้ที่ต้นเหตุ
 * ข้อมูลมาจาก /api/bank-debts (DebtItem.cashflow — ตรรกะเดียวกับ lib/cashflow-server)
 */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import type { CashflowStatus } from "@/app/api/bank-debts/route";
import { ScheduleImportModal } from "@/components/bank-debts/schedule-import-modal";

const TONE: Record<CashflowStatus["tone"], string> = {
  good: "bg-emerald-50 border-emerald-200 text-emerald-800",
  warn: "bg-amber-50 border-amber-200 text-amber-800",
  bad: "bg-red-50 border-red-200 text-red-800",
  grey: "bg-slate-50 border-slate-200 text-slate-600",
};
const btn = "h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 bg-white hover:bg-slate-50";

export function CashflowBox({
  status, contractId, contractLabel, principalHint, onChanged,
}: {
  status: CashflowStatus | null;
  /** สัญญาเงินกู้ (ให้ปุ่ม "นำเข้าตารางผ่อน" ทำงานได้ในที่) */
  contractId?: string;
  contractLabel?: string;
  principalHint?: number;
  onChanged?: () => void | Promise<void>;
}) {
  const [importOpen, setImportOpen] = useState(false);
  if (!status) return <div className="text-xs text-slate-400">กำลังเช็กว่าก้อนนี้ถูกนับในหน้ากระแสเงินสดหรือยัง…</div>;
  return (
    <div className={`rounded-lg border px-3 py-2.5 text-sm ${TONE[status.tone]}`}>
      <div className="flex items-center gap-2 font-semibold">
        <Icon name="chart-line" />
        ในหน้ากระแสเงินสด: {status.title}
      </div>
      <div className="text-xs mt-1 leading-relaxed">{status.detail}</div>
      <div className="flex flex-wrap gap-2 mt-2">
        {status.fix === "import_schedule" && contractId && (
          <button type="button" onClick={() => setImportOpen(true)} className={`${btn} border-[#E8590C] text-[#E8590C]`}>
            <Icon name="upload" />นำเข้าตารางผ่อนจากรูป/ไฟล์
          </button>
        )}
        {status.fix === "import_statement" && (
          <Link href="/od-facilities" className={`${btn} border-slate-300 text-slate-700`}><Icon name="upload" />ไปนำเข้าสเตทเมนต์ OD</Link>
        )}
        <Link href="/cashflow" className={`${btn} border-slate-300 text-slate-700`}><Icon name="external-link" />เปิดหน้ากระแสเงินสด</Link>
      </div>
      {contractId && (
        <ScheduleImportModal
          open={importOpen} onClose={() => setImportOpen(false)}
          contractId={contractId} contractLabel={contractLabel} principalHint={principalHint}
          onSaved={onChanged}
        />
      )}
    </div>
  );
}
