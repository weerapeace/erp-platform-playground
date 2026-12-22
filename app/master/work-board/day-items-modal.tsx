"use client";

/**
 * DayItemsModal — ป๊อป "รายการของวันที่กด" ในปฏิทินบอร์ดจ่ายงาน (BoardCalendar · ใช้ที่โกดัง QC + บอร์ดจ่ายงาน)
 *   เจ้าของเลือก 2026-12-22 (widget แบบ A + ข้อเสนอ 1-5): การ์ดมีรูป · การ์ดตัวเลขกดกรอง · เลื่อนวันก่อน/ถัดไป · พิมพ์รายการของวัน
 *   ดูอย่างเดียว — กดการ์ด = ปิดป๊อปนี้แล้วเปิดรายละเอียดงานของหน้านั้น (กันป๊อปซ้อนป๊อป แบบเดียวกับ ScheduleBoard)
 * ของกลาง: ERPModal · StatFilterCards · HoverImage · พิมพ์ = /print/calendar-day (ListPrintPanel)
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { StatFilterCards, type StatFilterCard } from "@/components/stat-filter-cards";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { deptColor } from "@/lib/dept-color";
import { saveCalendarDayPrint, type CalendarDayState } from "@/lib/calendar-day-print";

export type DayItem = {
  key: string; sku: string | null; name: string | null; moNo: string; sub: string; qty: number; img: string | null;
  desk: string | null; lot?: string; state: CalendarDayState;
};
type Filter = "all" | CalendarDayState;

export function DayItemsModal({ day, today, title, items, hidden, hereLabel, showLate, onDay, onPick, onClose }: {
  /** วันที่เปิดอยู่ YYYY-MM-DD */
  day: string;
  today: string;
  title: string;
  items: DayItem[];
  /** จำนวนใบของวันนี้ที่ตัวกรองปฏิทินซ่อนไว้ */
  hidden: number;
  /** มี = หน้าแผนก (เช่น "อยู่ QC") → แยกใบที่มาถึงแล้ว / ยังไม่ถึง */
  hereLabel?: string;
  showLate: boolean;
  /** เลื่อนวัน −1 / +1 */
  onDay: (step: 1 | -1) => void;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");
  const sum = (l: DayItem[]) => l.reduce((s, i) => s + (i.qty || 0), 0);
  const of = (s: CalendarDayState) => items.filter((i) => i.state === s);
  const shown = filter === "all" ? items : of(filter);
  const pcs = t("ชิ้น", "pcs");
  const stateLabel = (s: CalendarDayState) => s === "shipped" ? t("ส่งแล้ว", "Shipped")
    : s === "here" ? (hereLabel ?? "") : hereLabel ? t("ยังไม่ถึง", "Not here yet") : t("ยังไม่ส่ง", "Not shipped");
  const card = (s: CalendarDayState, tone: StatFilterCard["tone"], icon: string, keep: boolean): StatFilterCard =>
    ({ key: s, label: stateLabel(s), value: of(s).length, hint: `${fmt(sum(of(s)))} ${pcs}`, tone, icon: <Icon name={icon} />, keep });
  const cards: StatFilterCard[] = [
    { key: "all", label: t("ทั้งหมด", "All"), value: items.length, hint: `${fmt(sum(items))} ${pcs}`, icon: <Icon name="layout-grid" /> },
    ...(hereLabel ? [card("here", "success", "circle-check", true)] : []),
    card("todo", "warning", "clock", true),
    card("shipped", "neutral", "truck", false),
  ];
  // ไม่มีอะไรให้แยก (เช่น ปฏิทินงานภายในของบอร์ด) = ไม่ต้องมีแถวการ์ดกรอง
  const showCards = items.length > 0 && (!!hereLabel || of("shipped").length > 0);
  const late = showLate && day < today;

  const step = (n: 1 | -1) => { setFilter("all"); onDay(n); };
  const print = () => {
    const ok = saveCalendarDayPrint({
      title, subtitle: filter === "all" ? "" : stateLabel(filter),
      rows: shown.map((i) => ({ sku: i.sku ?? "", name: i.name ?? "", mo: i.moNo, lot: i.lot ?? "", desk: i.desk ?? "", status: showCards ? stateLabel(i.state) : "", qty: i.qty, img: i.img })),
    });
    if (!ok) { toast.error(t("เตรียมใบพิมพ์ไม่ได้ เพราะที่เก็บของเบราว์เซอร์เต็มหรือถูกปิด", "Couldn't prepare the print page. Browser storage is full or blocked.")); return; }
    window.open("/print/calendar-day", "_blank");
  };
  const navBtn = "inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 sm:px-3 text-sm text-slate-600 hover:bg-slate-50";

  return (
    <ERPModal open onClose={onClose} size="lg" defaultExpanded={false} storageKey="board-cal-day" title={title}
      description={`${items.length} ${t("ใบ", "docs")} · ${fmt(sum(items))} ${pcs}`}
      footer={<>
        <button type="button" onClick={print} disabled={shown.length === 0} className={`${navBtn} mr-auto disabled:opacity-50`}><Icon name="printer" />{t("พิมพ์", "Print")}<span className="hidden sm:inline">{t("รายการ", " list")}</span></button>
        <button type="button" onClick={() => step(-1)} className={navBtn}><Icon name="chevron-left" />{t("วันก่อน", "Previous")}</button>
        <button type="button" onClick={() => step(1)} className={navBtn}>{t("วันถัดไป", "Next")}<Icon name="chevron-right" /></button>
      </>}>
      {showCards && <StatFilterCards cards={cards} value={filter} onChange={(k) => setFilter(k as Filter)} tinted className="mb-3" />}
      {shown.length === 0
        ? <p className="py-8 text-center text-sm text-slate-400">{items.length ? t("ไม่มีรายการในกลุ่มนี้", "Nothing in this group") : t("ไม่มีรายการของวันนี้", "Nothing on this day")}</p>
        : <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {shown.map((i) => (
              <div key={i.key} role="button" tabIndex={0} onClick={() => onPick(i.key)}
                onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPick(i.key); } }}
                style={i.desk ? { borderLeftWidth: 3, borderLeftColor: deptColor(i.desk).dot } : undefined}
                className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5 hover:border-indigo-300 hover:bg-indigo-50 ${i.state === "shipped" ? "opacity-60" : ""}`}>
                <HoverImage url={i.img} size={56} previewSize={320} rounded="rounded-lg" className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-800">{i.sku ?? "—"}</div>
                  {i.name && <div className="truncate text-xs text-slate-600">{i.name}</div>}
                  <div className="truncate text-[11px] text-slate-500">{[i.sub, i.desk && !i.sub.includes(i.desk) ? i.desk : ""].filter(Boolean).join(" · ")}</div>
                  <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                    {showCards && <span className={`rounded px-1.5 py-0.5 ${i.state === "here" ? "bg-teal-100 text-teal-800" : i.state === "shipped" ? "bg-slate-200 text-slate-600" : "bg-amber-100 text-amber-800"}`}>{stateLabel(i.state)}</span>}
                    {late && i.state !== "shipped" && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-700">{t("เลยนัด", "Overdue")}</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right"><div className="text-lg font-semibold tabular-nums text-indigo-700">{fmt(i.qty)}</div><div className="text-[11px] text-slate-500">{pcs}</div></div>
              </div>
            ))}
          </div>}
      {hidden > 0 && <p className="mt-3 text-xs text-slate-500">{t(`มีอีก ${hidden} ใบที่ตัวกรองของปฏิทินซ่อนไว้`, `${hidden} more hidden by the calendar filters`)}</p>}
    </ERPModal>
  );
}
