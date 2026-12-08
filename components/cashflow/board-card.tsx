"use client";

/**
 * การ์ดของกระดานเงินสด (/cashflow/board) — ใช้ร่วมกันทุกมุมมอง (รายวัน · รายสัปดาห์ · กราฟ · ปฏิทิน)
 * แก้หน้าตาการ์ดที่นี่ที่เดียว ทุกมุมมองเปลี่ยนตาม
 * หน้าตา (สไตล์ · สี · ฟอนต์ · ขนาด · แอนิเมชัน) ตามที่ผู้ใช้ตั้งเอง — ของกลาง components/card-prefs (useCardLook · ครอบด้วย CardPrefsProvider ที่หน้า)
 */
import { CompanyTag } from "@/components/company-filter";
import { Icon } from "@/components/icon";
import { useCardLook } from "@/components/card-prefs";
import { CASHFLOW_SOURCE, THB, formatDayMonthTH, type CashflowEvent, type CashflowSource } from "@/lib/cashflow";
import type { CompanyRef } from "@/lib/company-filter";

/** การ์ด 1 ใบ หรือกองที่รวมของร้านเดียวกันไว้ */
export type BoardCard =
  | { kind: "single"; key: string; ev: CashflowEvent }
  | { kind: "group"; key: string; party: string; events: CashflowEvent[]; total: number; direction: "in" | "out"; movable: boolean; companyId: string | null };

export const shortTHB = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1_000_000) return `${s}${(a / 1_000_000).toFixed(2)}ล`;
  if (a >= 1_000) return `${s}${Math.round(a / 1_000)}k`;
  return `${s}${Math.round(a)}`;
};

/** ระดับเงินคงเหลือ — ติดลบ / ต่ำกว่าเงินกันขั้นต่ำ / ปกติ (ใช้ระบายสีทุกมุมมองให้ตรงกัน) */
export type BalanceTone = "neg" | "low" | "ok";
export const balanceTone = (bal: number, buffer: number): BalanceTone => (bal < 0 ? "neg" : bal < buffer ? "low" : "ok");
export const TONE_BG: Record<BalanceTone, string> = { neg: "bg-red-50", low: "bg-amber-50", ok: "" };
export const TONE_TEXT: Record<BalanceTone, string> = { neg: "text-red-600 font-semibold", low: "text-amber-700 font-semibold", ok: "text-blue-700" };

export function Card({ ev, companies, dragging, checked, movedFrom, showDate, onDragStart, onDragEnd, onToggleSelect, onOpenDetail }: {
  ev: CashflowEvent; dragging: boolean; checked: boolean; movedFrom: string | null;
  /** null = ไม่โชว์ป้ายบริษัท */
  companies: CompanyRef[] | null;
  /** โชว์วันที่บนการ์ด (มุมมองที่ 1 คอลัมน์มีหลายวัน) */
  showDate?: boolean;
  onDragStart: (ids: string[]) => void; onDragEnd: () => void;
  onToggleSelect: (id: string) => void; onOpenDetail: (id: string) => void;
}) {
  const meta = CASHFLOW_SOURCE[ev.source as CashflowSource];
  const locked = !ev.movable;
  const look = useCardLook(ev.source, meta?.color);
  return (
    <div
      draggable={!locked}
      // กดการ์ด = ดูรายละเอียด (เลื่อนวันจากในนั้นได้ — ใช้แทนการลากบนมือถือ) · Ctrl/⌘/Shift หรือติ๊กช่องมุม = เลือกไว้ลากหลายใบ
      onClick={(e) => {
        if (!locked && (e.ctrlKey || e.metaKey || e.shiftKey)) { onToggleSelect(ev.id); return; }
        onOpenDetail(ev.id);
      }}
      onDragStart={(e) => {
        if (locked) { e.preventDefault(); return; }
        e.stopPropagation();
        onDragStart([ev.id]);
        try { e.dataTransfer.setData("text/plain", ev.id); e.dataTransfer.effectAllowed = "move"; } catch { /* บางเบราว์เซอร์ไม่ยอมให้ตั้ง */ }
      }}
      onDragEnd={onDragEnd}
      title={locked
        ? `${meta.label} — กดดูรายละเอียด · เลื่อนวันไม่ได้`
        : `กดดูรายละเอียด/เลื่อนวัน · ลากไปวันอื่นได้${movedFrom ? ` · เดิมคือ ${formatDayMonthTH(movedFrom)}` : ""}`}
      style={movedFrom ? { ...look.style, borderStyle: "dashed" } : look.style}
      className={`group/card relative select-none ${look.className}
        ${locked ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}
        ${dragging ? "opacity-40" : ""}
        ${checked ? "outline outline-2 outline-offset-1 outline-blue-500" : movedFrom ? "outline outline-2 outline-offset-1 outline-blue-200" : ""}`}
    >
      {!locked && (
        <input
          type="checkbox" checked={checked} onChange={() => onToggleSelect(ev.id)}
          onClick={(e) => e.stopPropagation()}
          title="เลือกไว้ลากหลายใบพร้อมกัน"
          className={`absolute -top-1.5 -left-1.5 z-10 w-3.5 h-3.5 cursor-pointer accent-blue-600 transition-opacity
            ${checked ? "opacity-100" : "opacity-0 group-hover/card:opacity-100"}`}
        />
      )}
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[0.8em] px-2 py-0.5 rounded-full whitespace-nowrap font-medium inline-flex items-center gap-1" style={look.badgeStyle}>
          {meta.label}{locked && <Icon name="lock" size={10} />}
        </span>
        <span className="text-[1.3em] font-bold tabular-nums whitespace-nowrap" style={{ color: look.amountColor(ev.direction) }}>
          {ev.direction === "in" ? "+" : "−"}{THB(ev.amount)}
        </span>
      </div>
      <p className="text-[1em] font-semibold text-slate-800 mt-1 line-clamp-2 leading-snug">{ev.party}</p>
      <p className="text-[0.8em] text-slate-500 mt-1 flex items-center gap-1 flex-wrap">
        {companies && companies.length > 0 && <CompanyTag companies={companies} companyId={ev.companyId} />}
        <span>
          {showDate && <span className="text-slate-500">{formatDayMonthTH(ev.date)} · </span>}
          {ev.ref}{movedFrom && <span className="text-blue-600"> · เลื่อนจาก {formatDayMonthTH(movedFrom)}</span>}
        </span>
      </p>
    </div>
  );
}

/** กองการ์ดของร้านเดียวกันในวันเดียวกัน — ลากทั้งกองได้ กดเพื่อกางดูรายใบ */
export function GroupCard({ card, companies, open, dragging, selected, pending, originalDate, onToggle, onDragStart, onDragEnd, onToggleSelect, onOpenDetail }: {
  card: Extract<BoardCard, { kind: "group" }>;
  companies: CompanyRef[] | null;
  open: boolean; dragging: boolean;
  selected: Set<string>; pending: Record<string, string>;
  originalDate: (id: string) => string;
  onToggle: () => void;
  onDragStart: (ids: string[]) => void; onDragEnd: () => void;
  onToggleSelect: (id: string) => void; onOpenDetail: (id: string) => void;
}) {
  const ids = card.events.map((e) => e.id);
  const src = card.events[0]?.source ?? "";
  const look = useCardLook(src, CASHFLOW_SOURCE[src as CashflowSource]?.color);
  return (
    <div className="space-y-1.5">
      <div
        draggable={card.movable}
        onClick={onToggle}
        onDragStart={(e) => {
          if (!card.movable) { e.preventDefault(); return; }
          e.stopPropagation();
          onDragStart(ids);
          try { e.dataTransfer.effectAllowed = "move"; } catch { /* ไม่เป็นไร */ }
        }}
        onDragEnd={onDragEnd}
        title={card.movable ? "ลากทั้งกองไปวันอื่น · กดเพื่อกางดูรายใบ" : "ในกองมีใบที่เลื่อนไม่ได้ปนอยู่"}
        style={look.style}
        className={`select-none ${look.className}
          ${card.movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}
          ${dragging ? "opacity-40" : ""}`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[0.8em] px-2 py-0.5 rounded-full whitespace-nowrap font-medium inline-flex items-center gap-1" style={look.badgeStyle}>
            <Icon name="stack-2" size={11} /> {card.events.length} ใบ
          </span>
          <span className="text-[1.3em] font-bold tabular-nums whitespace-nowrap" style={{ color: look.amountColor(card.direction) }}>
            {card.direction === "in" ? "+" : "−"}{THB(card.total)}
          </span>
        </div>
        <p className="text-[1em] font-semibold text-slate-800 mt-1 line-clamp-2 leading-snug">{card.party}</p>
        <p className="text-[0.8em] text-slate-500 mt-1 flex items-center gap-1">
          {companies && companies.length > 0 && <CompanyTag companies={companies} companyId={card.companyId} />}
          <span>{open ? "▲ ซ่อนรายใบ" : "▼ กดดูรายใบ"}</span>
        </p>
      </div>

      {open && (
        <div className="pl-2 space-y-1.5 border-l-2 border-slate-200">
          {card.events.map((ev) => (
            <Card key={ev.id} ev={ev} companies={companies} dragging={false} checked={selected.has(ev.id)}
                  movedFrom={pending[ev.id] ? originalDate(ev.id) : null}
                  onDragStart={onDragStart} onDragEnd={onDragEnd}
                  onToggleSelect={onToggleSelect} onOpenDetail={onOpenDetail} />
          ))}
        </div>
      )}
    </div>
  );
}
