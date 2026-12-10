"use client";
// Design Dashboard: บอร์ดตามสถานะ (มือถือ = แท็บสถานะ · แท็บเล็ต = ชิปเลื่อนไปคอลัมน์ · จอคอม = คอลัมน์พอดีจอ ลากวางเปลี่ยนสถานะ) — แยกจาก index.tsx (Y1)
import { useRef, type Dispatch, type DragEvent, type ReactNode, type SetStateAction } from "react";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import { wfIconSlotId } from "@/lib/brand-theme";
import type { BrandTheme } from "@/lib/brand-theme";
import { BrandSlot } from "@/components/brand-theme/slots";
import { Icon } from "@/components/icon";
import type { BoardColumn, StatusColumn } from "./dashboard-helpers";
import { useT } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useSwipeNav } from "@/lib/use-swipe-nav";

const FOLD_W = 44;   // ความกว้างคอลัมน์ที่พับ (px)
const FOLD_DROP_W = 150;   // ระหว่างลากการ์ด: แถบที่พับกางเป็นช่องวางกว้างเท่านี้ (px) — เจ้าของเลือก 2026-12-10

export function StatusBoard({ boardColumns, cardSize, renderBoardCard, renderGalleryCard, isDesktop, isPhone, dropTargetStatus, handleColumnDragOver, handleColumnDragLeave, handleColumnDrop, brandTheme, foldedCols, autoFoldedCols, dragging = false, onToggleFold, expandedCols, setExpandedCols, phoneCol, setPhoneStatus, stickyTop = null, cardMinW = 130 }: {
  boardColumns: BoardColumn[];
  cardSize: "compact" | "row";
  renderBoardCard: (sheet: DesignSheetListItem) => ReactNode;
  renderGalleryCard: (sheet: DesignSheetListItem) => ReactNode;
  isDesktop: boolean;
  isPhone: boolean;
  dropTargetStatus: string | null;
  handleColumnDragOver: (event: DragEvent<HTMLDivElement>, column: StatusColumn) => void;
  handleColumnDragLeave: (event: DragEvent<HTMLDivElement>, column: StatusColumn) => void;
  handleColumnDrop: (event: DragEvent<HTMLDivElement>, column: StatusColumn) => void;
  brandTheme: BrandTheme;
  /** คอลัมน์ที่พับเป็นแถบแคบ (จำรายคน · จอคอม/แท็บเล็ต) */
  foldedCols: Set<string>;
  /** คอลัมน์ที่ระบบพับให้เพราะไม่มีงาน (ไม่ได้พับเอง) — lib/board-auto-fold */
  autoFoldedCols?: Set<string>;
  /** กำลังลากการ์ดอยู่ → แถบที่พับกางเป็นช่อง "วางที่นี่" */
  dragging?: boolean;
  onToggleFold: (key: string) => void;
  expandedCols: Set<string>;
  setExpandedCols: Dispatch<SetStateAction<Set<string>>>;
  phoneCol: BoardColumn | null;
  setPhoneStatus: (key: string) => void;
  /** หัวคอลัมน์ติดใต้หัวหน้าที่ติดบน (px · ของกลาง sticky-header) — null = ใต้แถบเมนูแอปตามเดิม */
  stickyTop?: number | null;
  /** ความกว้างขั้นต่ำการ์ดเล็ก (px) — ตามขนาดรูปที่ตั้ง */
  cardMinW?: number;
}) {
  const t = useT();
  const colRefs = useRef<Record<string, HTMLDivElement | null>>({});   // คอลัมน์สถานะ (โหมดแท็บเล็ต: กดชิปสถานะแล้วเลื่อนไปคอลัมน์นั้น)
  // มือถือ: ปัดซ้าย ← = สถานะถัดไป (ทางขวา) · ปัดขวา → = ก่อนหน้า (ของกลาง lib/use-swipe-nav)
  const phoneIdx = phoneCol ? boardColumns.findIndex((c) => c.key === phoneCol.key) : -1;
  const goPhone = (d: number) => { const c = boardColumns[phoneIdx + d]; if (c) setPhoneStatus(c.key); };
  const swipe = useSwipeNav({
    enabled: isPhone && boardColumns.length > 1,
    onNext: () => goPhone(1), onPrev: () => goPhone(-1),
    canNext: phoneIdx >= 0 && phoneIdx < boardColumns.length - 1, canPrev: phoneIdx > 0,
  });
  return (
    <>
      {isPhone ? (
        /* ── มือถือ: แท็บสถานะ (ชิปสีตามสถานะ · ScrollTabs เลื่อนตัวที่เลือกมาไว้กลาง) → การ์ดของสถานะที่เลือก
              ปัดซ้าย-ขวาตรงรายการ = สถานะถัดไป/ก่อนหน้า (ของกลาง useSwipeNav · เจ้าของสั่ง 2026-11-11) ── */
        <div>
          <ScrollTabs activeKey={phoneCol?.key} className="pb-1">
            {boardColumns.map((column) => {
              const on = phoneCol?.key === column.key;
              return (
                <button key={column.key} type="button" data-tab-key={column.key} onClick={() => setPhoneStatus(column.key)}
                  title={column.label} aria-label={`${column.label} ${column.sheets.length}`}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border ${on || column.sheets.length > 0 ? "px-3" : "px-2"} text-xs font-medium transition ${on ? "text-white" : "bg-white text-slate-700"}`}
                  style={on ? { backgroundColor: column.color, borderColor: column.color } : { borderColor: `${column.color}66` }}>
                  {!on && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: column.color }} />}
                  {/* สถานะที่ไม่มีงาน = ชิปแคบ (จุดสี + 0) เหมือนคอลัมน์พับบนจอคอม · แตะแล้วโชว์ชื่อเต็ม */}
                  {(on || column.sheets.length > 0) && <>{column.notForOwn && "⚠ "}{column.label}</>}
                  <span className={on ? "opacity-80" : "text-slate-400"}>{column.sheets.length}</span>
                </button>
              );
            })}
          </ScrollTabs>
          {/* จุดบอกตำแหน่งแท็บ (ปัดได้กี่หน้า อยู่หน้าไหน) */}
          {boardColumns.length > 1 && (
            <div className="mb-2 mt-1 flex items-center justify-center gap-1" aria-hidden>
              {boardColumns.map((c, i) => (
                <span key={c.key} className={`h-1.5 rounded-full transition-all ${i === phoneIdx ? "w-4" : "w-1.5 bg-slate-300"}`} style={i === phoneIdx ? { backgroundColor: c.color } : undefined} />
              ))}
            </div>
          )}
          {/* กรอบตัดขอบตอนรายการเลื่อนตามนิ้ว · สูงขั้นต่ำ = ปัดตรงที่ว่างได้แม้การ์ดน้อย */}
          <div className="-mx-3 overflow-hidden px-3">
            <div ref={swipe.ref} {...swipe.bind} style={swipe.style} className="min-h-[45vh]">
              {phoneCol && phoneCol.sheets.length > 0 ? (
                cardSize === "row"
                  ? <div className="space-y-1.5">{phoneCol.sheets.map(renderBoardCard)}</div>
                  : <div className="grid grid-cols-2 gap-2">{phoneCol.sheets.map(renderGalleryCard)}</div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-200 bg-white/70 p-6 text-center text-xs text-slate-400">{t("ไม่มีงานในสถานะนี้", "No jobs in this status")}</div>
              )}
            </div>
          </div>
        </div>
      ) : (
      <div className="px-1 pb-2">
        {/* แท็บเล็ต: ชิปสถานะด้านบน — กดแล้วเลื่อนไปคอลัมน์นั้น (คอลัมน์เรียงแนวนอน ปัดซ้าย-ขวาทีละสถานะ) */}
        {!isDesktop && (
          <div className="mb-2 flex gap-1 overflow-x-auto pb-1">
            {boardColumns.map((column) => (
              <button key={column.key} type="button"
                onClick={() => colRefs.current[column.key]?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border bg-white px-2.5 text-[11px] font-medium text-slate-700"
                style={{ borderColor: `${column.color}66` }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: column.color }} />
                {column.label} <span className="text-slate-400">{column.sheets.length}</span>
              </button>
            ))}
          </div>
        )}
        {/* จอคอม: เห็นครบทุกคอลัมน์พอดีจอ (minmax(0,1fr) = คอลัมน์หดพอดี ไม่ต้องเลื่อนแนวนอน) · gap-4 เว้นช่องไฟ
            แท็บเล็ต/มือถือ: แถวเลื่อนแนวนอน + snap ทีละคอลัมน์ (มือถือ 1 คอลัมน์/จอ · แท็บเล็ต ~2.5 คอลัมน์) */}
        <div className={isDesktop ? "grid gap-4" : "flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2"}
          style={isDesktop ? { gridTemplateColumns: boardColumns.map((c) => (foldedCols.has(c.key) ? `${dragging && !c.old && !c.notForOwn ? FOLD_DROP_W : FOLD_W}px` : "minmax(0, 1fr)")).join(" ") } : undefined}>
          {boardColumns.map((column, index) => {
            const isDropTarget = dropTargetStatus === column.key;
            const dropProps = {
              "data-gg-column-drop": true,
              "data-gg-drop-target": isDropTarget ? "true" : undefined,
              onDragOver: (event: DragEvent<HTMLDivElement>) => handleColumnDragOver(event, column),
              onDragEnter: (event: DragEvent<HTMLDivElement>) => handleColumnDragOver(event, column),
              onDragLeave: (event: DragEvent<HTMLDivElement>) => handleColumnDragLeave(event, column),
              onDrop: (event: DragEvent<HTMLDivElement>) => handleColumnDrop(event, column),
              ref: (el: HTMLDivElement | null) => { colRefs.current[column.key] = el; },
            };
            if (foldedCols.has(column.key) && dragging && !column.old && !column.notForOwn) {
              /* ── ระหว่างลากการ์ด: แถบที่พับกางเป็นช่องวางกว้าง "วางที่นี่" (วางแล้วคอลัมน์มีงาน = กางค้างเอง) ── */
              return (
                <div key={`${column.key}-${index}`} {...dropProps} data-gg-column-dropzone
                  className={`relative flex min-h-[220px] flex-col items-center justify-start gap-2 rounded-xl border-2 border-dashed px-2 py-3 text-center transition-colors ${isDesktop ? "" : "shrink-0 snap-start"} ${isDropTarget ? "bg-amber-50 ring-2 ring-amber-300 ring-offset-2" : "bg-white/80"}`}
                  style={{ borderColor: isDropTarget ? "#f59e0b" : `${column.color}88`, ...(isDesktop ? {} : { width: FOLD_DROP_W }) }}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: column.color }} />
                  <span className="text-xs font-semibold text-slate-700">{column.label}</span>
                  <span className="mt-6 inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: column.color }}>
                    <Icon value="i:chevron-down" className="text-[12px]" />{t("วางที่นี่", "Drop here")}
                  </span>
                </div>
              );
            }
            if (foldedCols.has(column.key)) {
              const auto = autoFoldedCols?.has(column.key) ?? false;
              /* ── คอลัมน์ที่พับ: แถบแคบ (สีสถานะ + จำนวน + ชื่อแนวตั้ง) · กด = กางกลับ · ลากการ์ดมาวางยังได้ ── */
              return (
                <div key={`${column.key}-${index}`} {...dropProps}
                  className={`relative rounded-xl transition-colors ${isDesktop ? "" : "shrink-0 snap-start"} ${isDropTarget ? "bg-amber-50/70 ring-2 ring-amber-300 ring-offset-2" : ""}`}
                  style={{ ...(isDropTarget ? {} : { background: `${column.color}12`, border: `1px solid ${column.color}26` }), ...(isDesktop ? {} : { width: FOLD_W }) }}>
                  <button type="button" data-gg-column-folded onClick={() => onToggleFold(column.key)}
                    title={auto ? t(`"${column.label}" ไม่มีงาน — ระบบพับให้ (กดเพื่อกางค้างไว้)`, `"${column.label}" has no jobs — folded automatically (click to keep it open)`) : t(`กางคอลัมน์ "${column.label}" (${column.sheets.length} งาน)`, `Expand "${column.label}" (${column.sheets.length} jobs)`)}
                    className={`${isDesktop ? `sticky ${stickyTop == null ? "top-16" : ""}` : ""} flex min-h-[220px] w-full flex-col items-center gap-2 rounded-xl px-1 py-2 text-slate-600 hover:bg-white/70`}
                    style={isDesktop && stickyTop != null ? { top: stickyTop + 8 } : undefined}>
                    <Icon value="i:chevron-down" className="-rotate-90 text-[13px] text-slate-400" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: column.color }} />
                    <span className="rounded-full bg-white px-1.5 text-[11px] font-semibold tabular-nums text-slate-700 shadow-sm">{column.sheets.length}</span>
                    <span className="whitespace-nowrap text-xs font-semibold text-slate-700" style={{ writingMode: "vertical-rl" }}>{column.notForOwn ? "⚠ " : ""}{column.label}</span>
                  </button>
                </div>
              );
            }
            const expanded = expandedCols.has(column.key);
            const limit = cardSize === "row" ? 12 : 9;   // โชว์กี่ใบก่อนกด "ดูอีก" (การ์ดเล็ก 9 = 3×3 พอดีคอลัมน์กว้าง)
            const shown = expanded ? column.sheets : column.sheets.slice(0, limit);
            const hiddenCount = Math.max(0, column.sheets.length - shown.length);
            return (
              <div
                key={`${column.key}-${index}`}
                {...dropProps}
                className={`relative rounded-xl p-2 transition-colors ${isDesktop ? "" : "shrink-0 snap-start"} ${isDropTarget ? "bg-amber-50/70 ring-2 ring-amber-300 ring-offset-2" : ""}`}
                style={{
                  ...(isDropTarget ? {} : { background: `${column.color}12`, border: `1px solid ${column.color}26` }),
                  ...(isPhone ? { width: "86%" } : isDesktop ? {} : { width: 300 }),
                }}
              >
                <div data-gg-column-header className={`${isDesktop ? `sticky z-10 ${stickyTop == null ? "top-16" : ""}` : ""} mb-3 rounded-lg border px-2 py-2 text-center shadow-sm`} style={{ borderColor: `${column.color}33`, background: `linear-gradient(180deg, #ffffff 0%, ${column.color}14 100%), #ffffff`, ...(isDesktop && stickyTop != null ? { top: stickyTop + 8 } : {}) }}>
                  <BrandSlot theme={brandTheme} id={wfIconSlotId(column.key)} w={96} size="w-7 h-7" className="absolute left-1 top-1" />
                  {/* พับคอลัมน์เป็นแถบแคบ (จำรายคน) · ซ่อนทั้งคอลัมน์ = เมนู มุมมอง → คอลัมน์ที่โชว์ */}
                  <button type="button" data-gg-column-fold onClick={() => onToggleFold(column.key)} title={t(`พับคอลัมน์ "${column.label}" ให้แคบ (กดแถบเพื่อกางกลับ)`, `Fold "${column.label}" into a narrow strip (click the strip to expand)`)}
                    aria-label={t(`พับคอลัมน์ ${column.label}`, `Fold column ${column.label}`)}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded text-slate-300 hover:bg-slate-100 hover:text-slate-600">
                    <Icon value="i:chevron-down" className="rotate-90 text-[13px]" />
                  </button>
                  <div data-gg-column-dot className="mx-auto mb-1 h-3 w-3 rounded-full shadow-[0_0_16px_rgba(245,158,11,0.65)]" style={{ backgroundColor: column.color }} />
                  <div className="truncate text-xs font-semibold text-slate-800" title={column.label}>{column.label}</div>
                  <div className="text-[11px] text-slate-400">{column.sheets.length} {t("งาน", "jobs")}</div>
                  {column.notForOwn && (
                    <div className="mt-1 rounded bg-amber-50 px-1.5 py-1 text-[10px] leading-snug text-amber-700" title={t("สถานะนี้ติ๊ก “เฉพาะงานลูกค้า” ไว้ — งานแบรนด์เราที่ค้างอยู่ตรงนี้ เปิดใบงานแล้วเปลี่ยนสถานะได้", "This status is marked “Customer jobs only” — open our-brand jobs stuck here to change their status")}>
                      ⚠ {t("ขั้นนี้ใช้กับงานลูกค้า — ย้ายงานออกได้", "This step is for customer jobs — move jobs out")}
                    </div>
                  )}
                </div>
                <div className="min-h-[128px] space-y-2">
                  {shown.length > 0 && (
                    /* ▦ การ์ดเล็ก = กริดในคอลัมน์ (การ์ด ~130px+ · คอลัมน์กว้างเรียงได้หลายใบ) · ☰ แถวย่อ = ซ้อนแถวละใบ */
                    /* (เคยลองแถวย่อแบ่ง 2 คอลัมน์ตอนคอลัมน์กว้าง — เจ้าของดูแล้วว่าดูยาก ให้เอาออก 2026-11-07) */
                    <div className={cardSize === "row" ? "space-y-1.5" : "grid gap-2"}
                      style={cardSize === "row" ? undefined : { gridTemplateColumns: `repeat(auto-fill, minmax(${cardMinW}px, 1fr))` }}>
                      {shown.map(renderBoardCard)}
                    </div>
                  )}
                  {shown.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-white/70 p-3 text-center text-xs text-slate-400">
                      {t("ไม่มีงานในสถานะนี้", "No jobs in this status")}
                    </div>
                  )}
                  {hiddenCount > 0 && (
                    <button type="button" onClick={() => setExpandedCols((s) => new Set(s).add(column.key))}
                      className="w-full rounded-lg border border-dashed border-slate-200 bg-white/70 p-2 text-center text-xs text-blue-600 hover:border-blue-300 hover:bg-blue-50">
                      ＋ {t(`ดูอีก ${hiddenCount.toLocaleString("th-TH")} งาน`, `Show ${hiddenCount.toLocaleString("th-TH")} more`)}
                    </button>
                  )}
                  {expanded && column.sheets.length > limit && (
                    <button type="button" onClick={() => setExpandedCols((s) => { const n = new Set(s); n.delete(column.key); return n; })}
                      className="w-full rounded-lg p-1.5 text-center text-[11px] text-slate-400 hover:text-slate-600">
                      {t("ย่อ", "Collapse")} ▲
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </>
  );
}
