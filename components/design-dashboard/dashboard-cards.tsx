"use client";
// Design Dashboard: การ์ดใบงาน — แกลเลอรี (รูปเต็มใบ) / บอร์ด (ลากเปลี่ยนสถานะ · การ์ดเล็ก หรือ แถวย่อ) — แยกจาก index.tsx (Y1)
import type { DragEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import type { StatusMeta } from "@/lib/design-sheets-meta";
import type { BrandTheme } from "@/lib/brand-theme";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { BrandSlot } from "@/components/brand-theme/slots";
import { SheetHoverWrap, type SheetHoverPref } from "./sheet-hover";
import { CardDeadline, CoverPreview, DueFrameTag, NoPickVeil, PickBadge, deadlineLabel, deadlineTone, dueFrameBorder, safeColor, sheetCoverUrl, sheetDueFrame, sheetIsOwn } from "./dashboard-helpers";
import { RecordChecklistChip } from "@/components/record-tasks";
import { DESIGN_WAITING } from "@/lib/design-sheet-waiting";
import { prefetchDesignSheet } from "@/components/design-sheet-detail/prefetch";
import type { ChecklistSummary } from "@/lib/record-tasks";
import { BrandStrip } from "@/components/brand-strip";
import { useLongPress } from "@/lib/use-long-press";

/** ⏳ แถบรออะไรอยู่บนการ์ด (กดติ๊ก/เพิ่มได้เลย) — ไม่มีรายการ = ไม่โชว์ */
function WaitingChip({ sheet, canEdit, onWaitingChange }: { sheet: DesignSheetListItem; canEdit: boolean; onWaitingChange?: (id: string, s: ChecklistSummary) => void }) {
  return (
    <RecordChecklistChip moduleKey={DESIGN_WAITING.moduleKey} recordType={DESIGN_WAITING.recordType} recordId={sheet.id}
      summary={sheet.waiting_items} canEdit={canEdit} onChange={(s) => onWaitingChange?.(sheet.id, s)} />
  );
}

export type SheetCardProps = {
  sheet: DesignSheetListItem;
  statusInfo: Map<string, { label: string; color: string }>;
  statusMeta: StatusMeta;
  pickedIds: Set<string>;
  pickMode: boolean;
  canPick: (sheet: DesignSheetListItem) => boolean;
  togglePicked: (id: string) => void;
  openDetail: (id: string | null) => void;
  hoverPref: SheetHoverPref;
  hoverOn: boolean;
  brandTheme: BrandTheme;
  /** ติ๊ก/เพิ่ม "รออะไรอยู่" จากการ์ดได้ไหม (สิทธิ์แก้ใบงาน) */
  canEditWaiting: boolean;
  /** ติ๊กบนการ์ดแล้ว → อัปเดตสรุปของใบนั้นในรายการ */
  onWaitingChange?: (id: string, s: ChecklistSummary) => void;
  /** แถบสีแบรนด์ด้านซ้ายการ์ด (ของกลาง components/brand-strip) — เปิด/ปิดต่อคน */
  brandStrip: boolean;
  /** มือถือ: กดค้างที่การ์ด = เปลี่ยนสถานะเร็ว (ไม่ส่ง = ปิด · ไม่มีสิทธิ์แก้ / จอคอม / โหมดเลือก) */
  onLongPress?: (sheet: DesignSheetListItem) => void;
  /** จอคอม: คลิกขวาที่การ์ด = เมนูคำสั่ง (ของกลาง components/context-menu) · Shift+คลิกขวา = เมนูเบราว์เซอร์ */
  onCardMenu?: (sheet: DesignSheetListItem, e: ReactMouseEvent) => void;
  /** กดป้าย "ยังไม่นัดวัน / เลยวันนัด" แล้วตั้งวันส่งได้เลย (ไม่ส่ง = ป้ายกดไม่ได้ · ไม่มีสิทธิ์แก้) */
  onSetDeadline?: (sheet: DesignSheetListItem, day: string) => void;
};
export type BoardCardProps = SheetCardProps & {
  draggingSheetId: string | null;
  movingSheetId: string | null;
  cardSize: "compact" | "row";
  isDesktop: boolean;
  handleCardDragStart: (event: DragEvent<HTMLDivElement>, sheet: DesignSheetListItem) => void;
  setDraggingSheetId: (id: string | null) => void;
  setDropTargetStatus: (key: string | null) => void;
  /** ช่องที่โชว์บนการ์ด + ลำดับ (ของกลาง card-layout · null = ค่าเดิม BOARD_CARD_DEFAULT) */
  cardFields?: string[] | null;
  /** ขนาดรูปปก s/m/l (จำต่อคน) */
  imgSize?: CardImgSize;
};

// ⚙️ ตั้งค่าการ์ดบอร์ด (เจ้าของขอ 2026-11-23) — เลือกช่อง/เรียงด้วยของกลาง CardLayoutEditor (scope "design-dashboard-card")
export type CardImgSize = "s" | "m" | "l";
export const BOARD_CARD_SCOPE = "design-dashboard-card";
export const BOARD_CARD_FIELDS: { key: string; label: string }[] = [
  { key: "cover", get label() { return tr("รูปปก", "Cover"); } },
  { key: "name", get label() { return tr("ชื่องาน", "Job name"); } },
  { key: "brand_dot", get label() { return tr("จุดสีแบรนด์", "Brand color dot"); } },
  { key: "code", get label() { return tr("รหัส DS", "DS code"); } },
  { key: "brand_name", get label() { return tr("ชื่อแบรนด์", "Brand name"); } },
  { key: "library", get label() { return tr("ป้าย Library", "Library badge"); } },
  { key: "note", get label() { return tr("ไอคอนโน้ต", "Note icon"); } },
  { key: "deadline", get label() { return tr("กำหนดส่ง", "Due date"); } },
  { key: "order_date", get label() { return tr("วันที่สั่ง", "Order date"); } },
  { key: "status", get label() { return tr("ป้ายสถานะ", "Status badge"); } },
  { key: "waiting", get label() { return tr("รออะไรอยู่ (เช็กลิสต์)", "Waiting for (checklist)"); } },
  { key: "tags", get label() { return tr("ป้าย ตีราคา / มีราคา / มี SKU / ใบเสนอราคา", "Badges: costed / priced / SKU / quotation"); } },
  { key: "excerpt", get label() { return tr("รายละเอียดงานย่อ", "Short details"); } },
];
/** ค่าเริ่มต้น = หน้าตาการ์ดแบบเดิมก่อนมีตัวตั้งค่า */
export const BOARD_CARD_DEFAULT = ["cover", "name", "brand_dot", "code", "library", "note", "deadline", "waiting", "tags"];
/** ช่องเล็กที่วางเรียงในบรรทัดเดียวกันได้ (ติดกันในลำดับ = รวมเป็นแถวเดียว) */
const INLINE_FIELDS = new Set(["brand_dot", "code", "brand_name", "library", "note", "deadline", "order_date", "status"]);
export const CARD_IMG_MIN_W: Record<CardImgSize, number> = { s: 110, m: 130, l: 170 };

// การ์ดแบบแกลเลอรี (รูปเต็มใบ) — ใช้ทั้งมุมมองแกลเลอรี และบอร์ดมือถือ (แท็บสถานะ)
export function GalleryCard({ sheet, statusInfo, statusMeta, pickedIds, pickMode, canPick, togglePicked, openDetail, hoverPref, hoverOn, brandTheme, canEditWaiting, onWaitingChange, brandStrip, onLongPress, onCardMenu, onSetDeadline }: SheetCardProps) {
  const t = useT();
  const brandColor = safeColor(sheet.brand_color);
  const coverUrl = sheetCoverUrl(sheet);
  const st = statusInfo.get(sheet.status);
  const picked = pickedIds.has(sheet.id);
  const frame = sheetDueFrame(sheet);
  const frameCls = dueFrameBorder(frame);
  const lp = useLongPress(() => onLongPress?.(sheet), { disabled: !onLongPress || pickMode });
  const activate = () => { if (lp.consumed()) return; if (pickMode) togglePicked(sheet.id); else openDetail(sheet.id); };
  const warm = () => { if (!pickMode) prefetchDesignSheet(sheet.id); };   // ⚡ ชี้การ์ด = โหลดใบงานไว้ก่อน
  return (
    <SheetHoverWrap key={sheet.id} sheet={sheet} pref={hoverPref} status={st} own={sheetIsOwn(sheet)} className="h-full"
      deadline={{ label: deadlineLabel(sheet, statusMeta), tone: deadlineTone(sheet, statusMeta) }}>
    <div
      role="button"
      tabIndex={0}
      onClick={activate}
      onPointerEnter={warm}
      {...lp.handlers} style={lp.style}
      onContextMenu={onCardMenu ? (e) => { if (e.shiftKey) return; e.preventDefault(); e.stopPropagation(); onCardMenu(sheet, e); } : undefined}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); } }}
      data-gg-task-card
      title={pickMode ? t("กดเพื่อเลือก/ยกเลิกเลือก", "Click to select/deselect") : hoverOn ? undefined : `${sheet.code} • ${sheet.name}`}
      className={`group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-lg border bg-white shadow-[3px_3px_0_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 ${picked ? "border-indigo-500 ring-2 ring-indigo-300" : frameCls ?? "border-slate-200 hover:border-amber-300"}`}
    >
      {pickMode && (canPick(sheet) ? <PickBadge checked={picked} /> : <NoPickVeil />)}
      {brandStrip && <BrandStrip color={brandColor} title={sheet.brand_name ?? undefined} />}
      <BrandSlot theme={brandTheme} id="task_corner" />
      {coverUrl ? (
        <CoverPreview off={hoverOn} url={sheet.cover_url}>
          {/* รูปเต็มใบ (object-contain) ไม่ crop — กรอบ 1:1 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            data-gg-cover
            src={coverUrl}
            alt={sheet.name}
            loading="lazy"
            decoding="async"
            className="aspect-square w-full bg-slate-50 object-contain"
          />
        </CoverPreview>
      ) : (
        <div data-gg-cover className="flex aspect-square w-full items-center justify-center" style={{ background: `linear-gradient(135deg, #ffffff 0%, ${brandColor}18 70%, #fef3c7 100%)` }}>
          <BrandSlot theme={brandTheme} id="task_placeholder" size="max-h-16" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1 p-2">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: brandColor }} />
          <span className="font-mono text-[10px] text-slate-400">{sheet.code}</span>
          {sheet.in_library && <span title={t("จัดการที่ Design Library", "Managed in Design Library")} className="shrink-0 rounded bg-indigo-50 px-1 text-[9px] font-semibold text-indigo-600">Library</span>}
        </div>
        <div className="line-clamp-2 text-xs font-semibold text-slate-800">{sheet.name}</div>
        {st && (
          <span className="inline-flex w-fit items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium" style={{ color: st.color, backgroundColor: `${st.color}1a` }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: st.color }} />
            {st.label}
          </span>
        )}
        <DueFrameTag frame={frame} onSetDate={onSetDeadline && !pickMode ? (d) => onSetDeadline(sheet, d) : undefined} />
        {!pickMode && <WaitingChip sheet={sheet} canEdit={canEditWaiting} onWaitingChange={onWaitingChange} />}
        <div className="mt-auto flex items-center justify-between gap-1.5 pt-0.5">
          <span className="truncate text-[10px] text-slate-400">{sheet.brand_name ?? t("ไม่ระบุ", "None")}</span>
          <CardDeadline tone={deadlineTone(sheet, statusMeta)} label={deadlineLabel(sheet, statusMeta)} />
        </div>
        {(sheet.has_cost || sheet.has_quote || sheet.parent_count > 0 || sheet.qt_open) && (
          <div className="flex flex-wrap gap-1 text-[9px] text-slate-400">
            {sheet.has_cost && <span className="rounded bg-violet-50 px-1 py-0.5 text-violet-600">{t("ตีราคา", "Costed")}</span>}
            {sheet.has_quote && <span className="rounded bg-indigo-50 px-1 py-0.5 text-indigo-600">{t("มีราคา", "Quoted")}</span>}
            {sheet.parent_count > 0 && <span className="rounded bg-emerald-50 px-1 py-0.5 text-emerald-600">{t("มี SKU", "Has SKU")}</span>}
            <QtOpenTag sheet={sheet} />
          </div>
        )}
      </div>
    </div>
    </SheetHoverWrap>
  );
}

/** 🧾 ป้ายใบเสนอราคา (ระบบขาย) ที่ยังเปิดอยู่ — เปิดซ้ำมากกว่า 1 ใบ = ป้ายส้มเตือน (ดู/ปิดใบเกินที่แท็บเสนอราคาในใบงาน) */
function QtOpenTag({ sheet }: { sheet: DesignSheetListItem }) {
  const t = useT();
  const q = sheet.qt_open;
  if (!q) return null;
  if (q.open > 1) return (
    <span className="rounded bg-amber-100 px-1 py-0.5 font-medium text-amber-700" title={t("ใบเสนอราคาที่ยังเปิดอยู่มากกว่า 1 ใบ — เปิดใบงาน แท็บเสนอราคา แล้วกด \"ไม่ผ่าน\" ใบที่ไม่ใช้", "More than one open quotation — open the job's Quotes tab and close the unused ones")}>
      ⚠️ {t(`ใบเสนอราคาซ้ำ ${q.open}`, `${q.open} open quotes`)}</span>
  );
  return (
    <span className={`rounded px-1 py-0.5 ${q.draft ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"}`}
      title={q.draft ? t("ใบเสนอราคา (ร่าง)", "Quotation (draft)") : t("ใบเสนอราคา (ส่งแล้ว)", "Quotation (sent)")}>
      🧾 {q.latest ?? t("ร่าง", "Draft")}</span>
  );
}

// การ์ดบนบอร์ด (ลากเปลี่ยนสถานะได้บนจอคอม) — 2 ขนาดตาม cardSize:
//   compact = รูปจัตุรัส + ชื่อ + เลขที่/กำหนดส่ง (ไม่มีกล่องโน้ตสูงคงที่แบบเดิม — โน้ตเป็น 📝 ชี้ดูได้)
//   row     = รูปจิ๋ว 40px ซ้าย + ชื่อ/เลขที่/กำหนดส่ง ขวา (เห็นงานเยอะสุดต่อจอ · ชี้รูปแล้วขยายได้)
export function BoardCard({ sheet, statusInfo, statusMeta, pickedIds, pickMode, canPick, togglePicked, openDetail, hoverPref, hoverOn, brandTheme, canEditWaiting, onWaitingChange, brandStrip, onLongPress, onCardMenu, onSetDeadline, draggingSheetId, movingSheetId, cardSize, isDesktop, handleCardDragStart, setDraggingSheetId, setDropTargetStatus, cardFields, imgSize = "m" }: BoardCardProps) {
  const t = useT();
  const brandColor = safeColor(sheet.brand_color);
  const coverUrl = sheetCoverUrl(sheet);
  const isDragging = draggingSheetId === sheet.id;
  const isMoving = movingSheetId === sheet.id;
  const picked = pickedIds.has(sheet.id);
  const row = cardSize === "row";
  const frame = sheetDueFrame(sheet);
  const frameCls = dueFrameBorder(frame);
  const frameTag = <DueFrameTag frame={frame} onSetDate={onSetDeadline && !pickMode && !isMoving ? (d) => onSetDeadline(sheet, d) : undefined} />;
  const lp = useLongPress(() => onLongPress?.(sheet), { disabled: !onLongPress || pickMode || isDesktop });
  const activate = () => { if (lp.consumed() || isMoving) return; if (pickMode) togglePicked(sheet.id); else openDetail(sheet.id); };
  const warm = () => { if (!pickMode && !isMoving) prefetchDesignSheet(sheet.id); };   // ⚡ ชี้การ์ด = โหลดใบงานไว้ก่อน
  const custom = !!cardFields && cardFields.length > 0;   // ตั้งเองแล้ว = ทำตามที่ตั้งทุกช่อง · ยังไม่ตั้ง = หน้าตาเดิม
  const fields = custom ? cardFields! : BOARD_CARD_DEFAULT;
  const has = (k: string) => fields.includes(k);
  const rowBox = imgSize === "s" ? "h-8 w-8" : imgSize === "l" ? "h-14 w-14" : "h-10 w-10";
  const tileBox = imgSize === "s" ? "h-16 w-full" : imgSize === "l" ? "aspect-[4/5] w-full" : "aspect-square w-full";
  const cover = !has("cover") ? null : coverUrl ? (
    <CoverPreview off={hoverOn} url={sheet.cover_url}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img data-gg-cover src={coverUrl} alt={sheet.name} loading="lazy" decoding="async"
        className={row ? `${rowBox} shrink-0 rounded border border-slate-100 bg-slate-50 object-contain` : `mb-1.5 ${tileBox} rounded-md border border-slate-100 bg-slate-50 object-contain`} />
    </CoverPreview>
  ) : (
    <div data-gg-cover className={row ? `flex ${rowBox} shrink-0 items-center justify-center overflow-hidden rounded border border-slate-100` : `mb-1.5 flex ${tileBox} items-center justify-center overflow-hidden rounded-md border border-slate-100`}
      style={{ background: `linear-gradient(135deg, #ffffff 0%, ${brandColor}18 70%, #fef3c7 100%)` }}>
      <BrandSlot theme={brandTheme} id="task_placeholder" size={row ? "max-h-6" : "max-h-10"} />
    </div>
  );
  const noteIcon = sheet.note ? <span className="shrink-0 cursor-help text-[11px]" title={`📝 ${sheet.note}`}>📝</span> : null;
  const tags = (sheet.has_cost || sheet.has_quote || sheet.parent_count > 0 || sheet.qt_open) && (
    <div className="mt-1 flex flex-wrap gap-1 text-[9px]">
      {sheet.has_cost && <span className="rounded bg-violet-50 px-1 py-0.5 text-violet-600">{t("ตีราคา", "Costed")}</span>}
      {sheet.has_quote && <span className="rounded bg-indigo-50 px-1 py-0.5 text-indigo-600">{t("มีราคา", "Quoted")}</span>}
      {sheet.parent_count > 0 && <span className="rounded bg-emerald-50 px-1 py-0.5 text-emerald-600">{t("มี SKU", "Has SKU")}</span>}
      <QtOpenTag sheet={sheet} />
    </div>
  );
  // ตั้งค่าการ์ดเอง: วางทีละช่องตามลำดับที่เลือก · ช่องเล็กที่ติดกันรวมเป็นแถวเดียว
  const inlineEl = (k: string) => {
    switch (k) {
      case "brand_dot": return <span key={k} className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: brandColor }} />;
      case "code": return <span key={k} className="min-w-0 truncate font-mono text-[10px] text-slate-400">{sheet.code}</span>;
      case "brand_name": return sheet.brand_name ? <span key={k} className="min-w-0 truncate text-[10px] text-slate-500">{sheet.brand_name}</span> : null;
      case "library": return sheet.in_library ? <span key={k} title={t("จัดการที่ Design Library", "Managed in Design Library")} className="shrink-0 rounded bg-indigo-50 px-1 text-[9px] font-semibold text-indigo-600">Library</span> : null;
      case "note": return sheet.note ? <span key={k} className="shrink-0 cursor-help text-[11px]" title={`📝 ${sheet.note}`}>📝</span> : null;
      case "deadline": return <span key={k} className="ml-auto shrink-0"><CardDeadline tone={deadlineTone(sheet, statusMeta)} label={deadlineLabel(sheet, statusMeta)} /></span>;
      case "order_date": return sheet.order_date ? <span key={k} className="shrink-0 text-[10px] text-slate-400" title={t("วันที่สั่ง", "Order date")}>{t("สั่ง", "Ord")} {new Date(`${String(sheet.order_date).slice(0, 10)}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}</span> : null;
      case "status": { const st = statusInfo.get(sheet.status); return <span key={k} className="shrink-0 rounded px-1 text-[9px] font-semibold" style={{ color: safeColor(st?.color), backgroundColor: `${safeColor(st?.color)}18` }}>{st?.label ?? sheet.status}</span>; }
      default: return null;
    }
  };
  const customBody = () => {
    const out: ReactNode[] = [];
    let group: string[] = [];
    const flush = () => {
      if (!group.length) return;
      const els = group.map(inlineEl).filter(Boolean);
      if (els.length) out.push(<div key={`g-${group[0]}`} className={`${out.length ? "mt-1" : ""} flex items-center gap-1 whitespace-nowrap`}>{els}</div>);
      group = [];
    };
    for (const k of fields) {
      if (k === "cover") continue;
      if (INLINE_FIELDS.has(k)) { group.push(k); continue; }
      flush();
      if (k === "name") out.push(<div key={k} className={`${out.length ? "mt-1" : ""} ${row ? "truncate" : "line-clamp-2 leading-snug"} text-xs font-semibold text-slate-800`}>{sheet.name}</div>);
      else if (k === "waiting" && !pickMode) out.push(<WaitingChip key={k} sheet={sheet} canEdit={canEditWaiting} onWaitingChange={onWaitingChange} />);
      else if (k === "tags" && tags) out.push(<div key={k}>{tags}</div>);
      else if (k === "excerpt" && sheet.detail_excerpt) out.push(<div key={k} className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500">{sheet.detail_excerpt}</div>);
    }
    flush();
    if (frame) out.push(<div key="due-frame">{frameTag}</div>);
    return out;
  };
  return (
    <SheetHoverWrap key={sheet.id} sheet={sheet} pref={hoverPref} status={statusInfo.get(sheet.status)} own={sheetIsOwn(sheet)} off={!!draggingSheetId || isMoving}
      deadline={{ label: deadlineLabel(sheet, statusMeta), tone: deadlineTone(sheet, statusMeta) }}>
    <div
      role="button"
      tabIndex={0}
      onClick={activate}
      onPointerEnter={warm}
      {...lp.handlers} style={lp.style}
      onContextMenu={onCardMenu ? (e) => { if (e.shiftKey) return; e.preventDefault(); e.stopPropagation(); onCardMenu(sheet, e); } : undefined}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); } }}
      data-gg-task-card
      draggable={isDesktop && !movingSheetId && !pickMode}   /* ทัชลากไม่ได้ → เปลี่ยนสถานะผ่านป๊อปอัปรายละเอียดแทน */
      onDragStart={(event) => handleCardDragStart(event, sheet)}
      onDragEnd={() => { setDraggingSheetId(null); setDropTargetStatus(null); }}
      aria-busy={isMoving}
      title={pickMode ? t("กดเพื่อเลือก/ยกเลิกเลือก", "Click to select/deselect") : hoverOn && isDesktop ? undefined : isDesktop ? `${sheet.code} • ${sheet.name} — ${t("ลากเพื่อเปลี่ยนสถานะ หรือกดเพื่อเปิด", "drag to change status or click to open")}` : onLongPress ? t("แตะเพื่อเปิด · กดค้างเพื่อดูคำสั่ง", "Tap to open · press and hold for commands") : t("แตะเพื่อเปิด (เปลี่ยนสถานะได้ในป๊อปอัป)", "Tap to open (change status in the popup)")}
      className={`relative overflow-hidden rounded-lg border bg-white shadow-[2px_2px_0_rgba(15,23,42,0.06)] transition hover:-translate-y-0.5 ${row ? "flex items-center gap-2 p-1.5" : "block p-1.5"} ${brandStrip ? "pl-2.5" : ""} ${picked ? "border-indigo-500 ring-2 ring-indigo-300" : frameCls ?? "border-slate-200 hover:border-amber-300"} ${isDragging ? "opacity-45" : ""} ${isMoving ? "pointer-events-none opacity-60" : pickMode || !isDesktop ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`}
    >
      {pickMode && (canPick(sheet) ? <PickBadge checked={picked} /> : <NoPickVeil />)}
      {brandStrip && <BrandStrip color={brandColor} title={sheet.brand_name ?? undefined} />}
      <BrandSlot theme={brandTheme} id="task_corner" />
      {cover}
      {custom ? (
        row ? <div className="min-w-0 flex-1">{customBody()}</div> : <>{customBody()}</>
      ) : row ? (
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-slate-800">{sheet.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: brandColor }} />
            <span className="truncate font-mono text-[10px] text-slate-400">{sheet.code}</span>
            {sheet.in_library && <span title={t("จัดการที่ Design Library", "Managed in Design Library")} className="shrink-0 rounded bg-indigo-50 px-1 text-[9px] font-semibold text-indigo-600">Library</span>}
            <span className="ml-auto flex shrink-0 items-center gap-1">{noteIcon}<CardDeadline tone={deadlineTone(sheet, statusMeta)} label={deadlineLabel(sheet, statusMeta)} /></span>
          </div>
          {frameTag}
          {!pickMode && <WaitingChip sheet={sheet} canEdit={canEditWaiting} onWaitingChange={onWaitingChange} />}
          {!isDesktop && tags}
        </div>
      ) : (
        <>
          <div className="line-clamp-2 text-xs font-semibold leading-snug text-slate-800">{sheet.name}</div>
          <div className="mt-1 flex items-center gap-1 whitespace-nowrap">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: brandColor }} />
            <span className="min-w-0 truncate font-mono text-[10px] text-slate-400">{sheet.code}</span>
            {sheet.in_library && <span title={t("จัดการที่ Design Library", "Managed in Design Library")} className="shrink-0 rounded bg-indigo-50 px-1 text-[9px] font-semibold text-indigo-600">Library</span>}
            <span className="ml-auto flex shrink-0 items-center gap-1">{noteIcon}<CardDeadline tone={deadlineTone(sheet, statusMeta)} label={deadlineLabel(sheet, statusMeta)} /></span>
          </div>
          {frameTag}
          {!pickMode && <WaitingChip sheet={sheet} canEdit={canEditWaiting} onWaitingChange={onWaitingChange} />}
          {tags}
        </>
      )}
    </div>
    </SheetHoverWrap>
  );
}
