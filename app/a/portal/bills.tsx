"use client";
// พอร์ทัลลูกค้า — หน้าส่วน "ยอดค้างชำระ" · หลังบ้าน lib/customer-portal/bills-server.ts · กติกา lib/customer-portal/bills-shared.ts
// เจ้าของเลือก 2026-12-03: แบบ A (เฉพาะใบที่วางบิลแล้ว) + แท็บชำระแล้ว 90 วัน + ปุ่มสอบถามบิลทางแชต + เรียงใกล้/เลยกำหนดก่อน
// มือถือก่อน (เปิดจากไลน์) · จอกว้างแสดงเป็นแถวตาราง · อ่านอย่างเดียว (ไม่มีปุ่มบันทึกใด ๆ)
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ComingSoon } from "./coming-soon";
import { isNotReady, type PortalSectionProps } from "./types";
import { Box } from "../liff-parts";
import {
  PORTAL_BILL_PAID_DAYS, askBillText, dueLabel, fmtBaht, fmtThaiDate,
  type PortalBill, type PortalBillLine, type PortalBillState, type PortalBillsData,
} from "@/lib/customer-portal/bills-shared";

type Tab = "open" | "overdue" | "paid";

const BADGE: Record<PortalBillState, string> = {
  overdue: "bg-rose-50 text-rose-700 border-rose-200",
  soon: "bg-amber-50 text-amber-800 border-amber-200",
  open: "bg-slate-50 text-slate-600 border-slate-200",
  paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export function BillsSection({ data, readOnly, call }: PortalSectionProps) {
  const [tab, setTab] = useState<Tab>("open");
  const [openId, setOpenId] = useState<string | null>(null);
  if (isNotReady(data)) return <ComingSoon icon="receipt" label="ยอดค้างชำระ" />;
  const d = data as PortalBillsData;
  const list = tab === "paid" ? d.paid : tab === "overdue" ? d.open.filter((b) => b.state === "overdue") : d.open;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">ยอดค้างทั้งหมด</div>
          <div className="mt-0.5 text-xl font-semibold text-slate-900">{fmtBaht(d.total_due)}</div>
          <div className="text-[11px] text-slate-400">{d.open.length} ใบ</div>
        </div>
        <div className={`rounded-2xl border p-3 ${d.overdue_count ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white"}`}>
          <div className={`text-xs ${d.overdue_count ? "text-rose-700" : "text-slate-500"}`}>เลยกำหนดแล้ว</div>
          <div className={`mt-0.5 text-xl font-semibold ${d.overdue_count ? "text-rose-700" : "text-slate-900"}`}>{fmtBaht(d.overdue_due)}</div>
          <div className={`text-[11px] ${d.overdue_count ? "text-rose-600" : "text-slate-400"}`}>{d.overdue_count} ใบ</div>
        </div>
      </div>

      <ScrollTabs
        ariaLabel="กรองใบวางบิล"
        activeKey={tab}
        onChange={(k) => { setTab(k as Tab); setOpenId(null); }}
        items={[
          { key: "open", label: "ค้างชำระ", count: d.open.length },
          { key: "overdue", label: "เลยกำหนด", count: d.overdue_count || null },
          { key: "paid", label: `ชำระแล้ว ${PORTAL_BILL_PAID_DAYS} วัน`, count: d.paid.length || null },
        ]}
      />

      {list.length === 0 ? (
        <Box tone="muted"
          title={tab === "paid" ? "ยังไม่มีบิลที่ชำระในช่วงนี้" : tab === "overdue" ? "ไม่มีบิลเลยกำหนด" : "ไม่มียอดค้างชำระ"}
          body={tab === "open" ? "ใบวางบิลที่ส่งให้ร้านแล้วจะแสดงที่นี่ หากยอดไม่ตรงพิมพ์ถามในแชตได้เลย" : "ดูแท็บอื่นได้ด้านบน"} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="hidden grid-cols-[1.2fr_1fr_1fr_1fr_auto] gap-2 border-b border-slate-100 px-4 py-2 text-xs text-slate-500 sm:grid">
            <span>เลขที่ใบวางบิล</span><span>วันที่วางบิล</span><span>{tab === "paid" ? "วันที่ชำระ" : "ครบกำหนด"}</span><span className="text-right">{tab === "paid" ? "ยอดบิล" : "ยอดที่ต้องชำระ"}</span><span className="w-24" />
          </div>
          {list.map((b) => (
            <BillRow key={b.id} b={b} open={openId === b.id} onToggle={() => setOpenId(openId === b.id ? null : b.id)}
              chatBase={readOnly ? null : d.chat_base} call={call} />
          ))}
        </div>
      )}
      <p className="px-1 text-[11px] text-slate-400">ยอดที่ต้องชำระ = ยอดบิลหักภาษี ณ ที่จ่ายแล้ว · ข้อมูล ณ {fmtThaiDate(d.today)}</p>
    </div>
  );
}

function BillRow({ b, open, onToggle, chatBase, call }: {
  b: PortalBill; open: boolean; onToggle: () => void; chatBase: string | null; call: PortalSectionProps["call"];
}) {
  const paid = b.state === "paid";
  const amount = paid ? b.grand_total - b.wht_amount : b.amount_due;
  const badge = <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] ${BADGE[b.state]}`}>{dueLabel(b)}</span>;
  return (
    <div className="border-t border-slate-100 first:border-t-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full px-4 py-3 text-left hover:bg-slate-50">
        {/* มือถือ */}
        <div className="sm:hidden">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">{b.bill_number}</span>
            <span className="font-semibold text-slate-900">{fmtBaht(amount)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>{paid ? `ชำระ ${fmtThaiDate(b.paid_date)}` : `ครบ ${fmtThaiDate(b.due_date)}`}</span>
            {badge}
          </div>
        </div>
        {/* จอกว้าง */}
        <div className="hidden grid-cols-[1.2fr_1fr_1fr_1fr_auto] items-center gap-2 text-sm sm:grid">
          <span className="font-semibold text-slate-900">{b.bill_number}</span>
          <span className="text-slate-600">{fmtThaiDate(b.bill_date)}</span>
          <span className="text-slate-600">{fmtThaiDate(paid ? b.paid_date : b.due_date)}</span>
          <span className="text-right font-semibold text-slate-900">{fmtBaht(amount)}</span>
          <span className="w-24 text-right">{badge}</span>
        </div>
      </button>
      {open && <BillDetail b={b} chatBase={chatBase} call={call} />}
    </div>
  );
}

function BillDetail({ b, chatBase, call }: { b: PortalBill; chatBase: string | null; call: PortalSectionProps["call"] }) {
  const [state, setState] = useState<{ lines?: PortalBillLine[]; err?: string } | null>(null);
  useEffect(() => {
    let alive = true;
    call("get_lines", { bill_id: b.id })
      .then((r) => { if (alive) setState({ lines: (r as { lines?: PortalBillLine[] })?.lines ?? [] }); })
      .catch((e: unknown) => { if (alive) setState({ err: e instanceof Error ? e.message : "โหลดรายการไม่สำเร็จ" }); });
    return () => { alive = false; };
  }, [b.id, call]);
  return (
    <div className="space-y-2 bg-slate-50 px-4 pb-4 pt-2 text-sm">
      <div className="text-xs font-medium text-slate-500">ใบวางบิลนี้ประกอบด้วย</div>
      {!state ? (
        <div className="h-10 animate-pulse rounded-lg bg-slate-200/70" />
      ) : state.err ? (
        <div className="text-rose-700">{state.err}</div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {state.lines!.map((l, i) => (
            <div key={i} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 truncate text-slate-700">{l.doc_no} <span className="text-xs text-slate-400">· {fmtThaiDate(l.bill_date)}</span></span>
              <span className="shrink-0 text-slate-900">{fmtBaht(l.total_amount)}</span>
            </div>
          ))}
          {b.wht_amount > 0 && (
            <div className="flex justify-between px-3 py-2 text-slate-500"><span>หักภาษี ณ ที่จ่าย</span><span>−{fmtBaht(b.wht_amount)}</span></div>
          )}
          <div className="flex justify-between px-3 py-2 font-semibold text-slate-900">
            <span>{b.state === "paid" ? "ยอดที่ชำระ" : "ยอดที่ต้องชำระ"}</span>
            <span>{fmtBaht(b.state === "paid" ? b.grand_total - b.wht_amount : b.amount_due)}</span>
          </div>
        </div>
      )}
      {/* ที่ว่างสำหรับปุ่มดาวน์โหลด PDF (เจ้าของยังไม่เลือก — เพิ่มที่นี่ได้ภายหลัง) */}
      {chatBase && (
        <a href={`${chatBase}${encodeURIComponent(askBillText(b.bill_number))}`}
          className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-700">
          <Icon name="message-circle" size={16} /> สอบถามบิลนี้ทางแชต
        </a>
      )}
    </div>
  );
}
