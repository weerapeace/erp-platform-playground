"use client";

/**
 * ภาพรวมบนสุดของ drawer หนี้ (สเปกการเงิน 0.1 + 7.6 · เจ้าของเลือก 2026-12-08 ข้อ 4-5)
 *   1) การ์ดยอดใหญ่ + แถบความคืบหน้า  2) "ควรตรวจ" (จากป้ายสถานะจริง)  3) กล่อง "ในหน้ากระแสเงินสด"
 *   4) ข้อมูลสำคัญ + ป้ายต่อช่อง: มีในระบบ / คำนวณ / ควรเพิ่มช่องนี้ (ช่องว่าง = ชวนกรอก)
 * ตัวเลขทั้งหมดมาจาก /api/bank-debts (DebtItem) + แถวจริงของโมดูล — ไม่คำนวณยอดเอง
 * ใช้คู่กับ MasterRecordDrawer ผ่าน config.drawerTopSections (หน้า /bank-debts)
 */
import { Icon } from "@/components/icon";
import type { DebtItem } from "@/app/api/bank-debts/route";
import { CashflowBox } from "@/components/bank-debts/cashflow-box";

const THB = (n: number) => "฿" + n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
const thDate = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
};

/** สีแถบตามชนิดหนี้ (ตรงกับแถบ "หนี้อยู่ที่ไหนบ้าง") */
const BAR: Record<DebtItem["kind"], string> = { loan: "bg-[#1B2A5C]", od: "bg-teal-600", card: "bg-violet-600" };

/** ป้ายสถานะ → ประโยค "ควรตรวจ" (บอกว่าต้องทำอะไรต่อ) */
function checkLines(it: DebtItem): string[] {
  const out: string[] = [];
  for (const f of it.flags) {
    switch (f.key) {
      case "overdue": out.push(`ครบกำหนด ${thDate(it.next_due_date) || "งวดล่าสุด"} เลยมาแล้ว ถ้าจ่ายไปแล้วให้บันทึกจ่าย`); break;
      case "due_soon": out.push(`ใกล้ครบกำหนด ${thDate(it.next_due_date)} ยอด ${THB(it.next_due_amount)}`); break;
      case "no_schedule": out.push("ยังไม่มีตารางผ่อน งวดจึงยังไม่ไหลเข้าหน้ากระแสเงินสด — นำเข้าตารางผ่อนจากรูป/ไฟล์ได้ในกล่องด้านล่าง"); break;
      case "draft": out.push("สถานะยังเป็นร่าง กดยืนยันเมื่อตกลงเงื่อนไขกันเรียบร้อย"); break;
      case "bad_balance": out.push("ยอดคงเหลือติดลบ — ตรวจยอดยกมา / ใบเบิก / การจ่ายที่บันทึกซ้ำ"); break;
      case "near_limit": out.push("ใช้วงเงินเกิน 90% แล้ว"); break;
      case "expired": out.push(`วงเงินเลยวันต่ออายุ ${thDate(it.end_date)} แล้ว`); break;
      case "renew_soon": out.push(`วงเงินหมดอายุ ${thDate(it.end_date)} ต้องต่ออายุ`); break;
      case "negotiating": out.push("กำลังเจรจา / ปรับโครงสร้างอยู่ — ดูแผงเจรจาด้านล่าง"); break;
    }
  }
  if (it.rate == null && it.outstanding > 0) out.push("ยังไม่มีอัตราดอกเบี้ย ถ้ามีดอกต้องใส่ ไม่เช่นนั้นยอดต้องจ่ายจะต่ำกว่าจริง");
  // ข้อมูลที่ควรตรวจ (สเปก 7.7 · คำนวณที่ /api/bank-debts): ใบแจ้งยอดเก่า · รถไม่มียอดต่อเดือน · งวดค้างนาน · ดอก OD ไม่ตรง · ไม่มีบริษัท
  for (const c of it.checks ?? []) out.push(c.label);
  if (it.kind === "loan" && it.monthly_source === "interest" && it.monthly > 0 && it.rate)
    out.push(`ยอดต่อเดือน ${THB(it.monthly)} คิดจากดอกเบี้ย ${it.rate}%/ปี อย่างเดียว (น่าจะจ่ายแต่ดอก) — ให้เจ้าของยืนยัน หรือนำเข้าตารางผ่อน`);
  return out;
}

type Src = "db" | "calc";
type Fact = { label: string; value: string | null; src: Src };

/** ช่องสำคัญต่อชนิดหนี้ — value null = ยังไม่กรอก */
function factsOf(it: DebtItem, row: Record<string, unknown>): Fact[] {
  const s = (k: string) => { const v = row[k]; return v == null || String(v).trim() === "" ? null : String(v); };
  const n = (k: string) => { const v = row[k]; return v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v); };
  const rate = it.rate == null ? null : `${it.rate}% ต่อปี`;
  if (it.kind === "loan") {
    return [
      { label: "ดอกเบี้ย", value: rate, src: "db" },
      it.lump_sum
        ? { label: "ครบกำหนดคืน", value: thDate(s("lump_sum_due_date") ?? it.next_due_date) || null, src: "db" }
        : { label: "ต้องจ่ายต่อเดือน", value: it.monthly > 0 ? THB(it.monthly) : null, src: "calc" },
      { label: "งวดถัดไป", value: it.next_due_date ? `${thDate(it.next_due_date)} · ${THB(it.next_due_amount)}` : null, src: "calc" },
      { label: "วันสิ้นสุดสัญญา", value: thDate(it.end_date) || null, src: "db" },
      { label: "หลักประกัน", value: s("collateral"), src: "db" },
      { label: "ผู้ค้ำประกัน", value: s("guarantor"), src: "db" },
    ];
  }
  if (it.kind === "od") {
    const limit = it.limit ?? 0;
    const day = n("interest_charge_day");
    return [
      { label: "วงเงิน", value: limit > 0 ? THB(limit) : null, src: "db" },
      { label: "เหลือเบิกได้", value: limit > 0 ? THB(Math.max(0, limit - it.outstanding)) : null, src: "calc" },
      { label: "ดอกเบี้ย", value: rate, src: "db" },
      { label: "ดอกเบี้ยเดือนนี้ (ประมาณ)", value: it.monthly > 0 ? THB(it.monthly) : null, src: "calc" },
      { label: "วันหมดอายุวงเงิน", value: thDate(it.end_date) || null, src: "db" },
      { label: "วันตัดดอกเบี้ย", value: day ? `ทุกวันที่ ${day}` : null, src: "db" },
      { label: "หลักประกัน", value: s("collateral"), src: "db" },
    ];
  }
  const sday = n("statement_day");
  const fee = n("annual_fee");
  return [
    { label: "วงเงินบัตร", value: it.limit ? THB(it.limit) : null, src: "db" },
    { label: "ยอดขั้นต่ำที่ต้องจ่าย", value: it.monthly > 0 ? THB(it.monthly) : null, src: "db" },
    { label: "ครบกำหนดจ่าย", value: thDate(it.next_due_date) || null, src: "db" },
    { label: "วันตัดรอบบัญชี", value: sday ? `ทุกวันที่ ${sday}` : null, src: "db" },
    { label: "ดอกเบี้ย", value: rate, src: "db" },
    { label: "ค่าธรรมเนียมรายปี", value: fee != null ? THB(fee) : null, src: "db" },
  ];
}

function SrcChip({ f }: { f: Fact }) {
  if (f.value == null) return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">ควรเพิ่มช่องนี้</span>;
  if (f.src === "calc") return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">คำนวณ</span>;
  return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">มีในระบบ</span>;
}

export function DebtOverview({ item, row, onChanged }: {
  item: DebtItem | null | undefined;
  row: Record<string, unknown>;
  onChanged?: () => void | Promise<void>;
}) {
  if (!item) return <div className="text-xs text-slate-400">กำลังโหลดภาพรวมหนี้…</div>;
  const bigLabel = item.kind === "od" ? "ใช้ไปแล้ว" : item.kind === "card" ? "ยอดค้างรอบนี้" : item.lump_sum ? "ต้องคืนก้อนเดียว" : "คงเหลือ";
  const checks = checkLines(item);
  const facts = factsOf(item, row);
  const pct = item.progress == null ? null : Math.max(0, Math.min(100, item.progress));
  return (
    <div className="space-y-2">
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <div className="text-xs text-slate-500">{bigLabel}</div>
        <div className="text-2xl font-bold tabular-nums text-slate-900">{THB(item.outstanding)}</div>
        {pct != null && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full ${BAR[item.kind]}`} style={{ width: `${pct}%` }} />
          </div>
        )}
        {item.progress_label && <div className="mt-1 text-[11px] text-slate-500">{item.progress_label}</div>}
        {item.lump_sum && item.next_due_date && <div className="mt-1 text-[11px] text-slate-500">ครบกำหนด {thDate(item.next_due_date)}</div>}
      </div>

      {checks.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-900">
          <div className="flex items-center gap-1.5 text-sm font-semibold"><Icon name="alert-triangle" size={16} />ควรตรวจ</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs leading-relaxed">
            {checks.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </div>
      )}

      <CashflowBox
        status={item.cashflow ?? null}
        contractId={item.kind === "loan" ? item.id : undefined}
        contractLabel={String(row.loan_name ?? item.name ?? "")}
        principalHint={Number(row.contracted_principal ?? 0) || undefined}
        onChanged={onChanged}
      />

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="mb-1 text-xs font-semibold text-slate-500">ข้อมูลสำคัญ</div>
        {facts.map((f) => (
          <div key={f.label} className="flex items-center justify-between gap-3 border-t border-slate-100 py-1.5 text-sm first:border-t-0">
            <span className="min-w-0 truncate text-slate-600">{f.label}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className={`tabular-nums ${f.value == null ? "text-amber-700" : "text-slate-800"}`}>{f.value ?? "ยังไม่กรอก"}</span>
              <SrcChip f={f} />
            </span>
          </div>
        ))}
        <div className="mt-1 text-[11px] text-slate-400">ช่องที่ขึ้น "ควรเพิ่มช่องนี้" กด แก้ไข ด้านล่างเพื่อกรอก</div>
      </div>
    </div>
  );
}
