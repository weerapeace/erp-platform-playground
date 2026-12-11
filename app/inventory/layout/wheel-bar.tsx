"use client";
/**
 * แถบเครื่องมือชั้นวาง/ของติดล้อ (หน้าดูผังปกติ · 2026-12-11 · เจ้าของเลือก "ชั้นติดล้อ · ข้อเสนอ 1-5")
 * โผล่ใต้ภาพตอนเลือกชิ้นที่ติดล้อ: หมุนซ้าย/ขวา 15° (Shift+กด = 1°) · ย้อน · กลับจุดจอด · ตั้งตรงนี้เป็นจุดจอด
 * ลาก = เลื่อน · กดค้างแล้วลากวน = หมุนทีละ 15° (กด Shift ค้างระหว่างหมุน = อิสระ) — ตัวลาก/หมุนใช้ของโหมดจัดผัง
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

export function WheelBar({ label, ang, hasHome, home, canUndo, onTurn, onUndo, onHome, onSetHome, onClose }: {
  label: string;
  /** มุมเอียงตอนนี้ (0–89°) */
  ang: number;
  hasHome: boolean;
  /** อยู่ที่จุดจอดแล้ว */
  home: boolean;
  canUndo: boolean;
  onTurn: (deg: number) => void;
  onUndo: () => void;
  onHome: () => void;
  onSetHome: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const btn = "inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="flex w-[calc(100vw-3rem)] max-w-md flex-col gap-1.5 rounded-xl border border-amber-200 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm">
      <div className="flex min-w-0 items-center gap-1.5">
      <span className="min-w-0 flex-1 truncate font-medium text-amber-700">{t("ติดล้อ", "On wheels")}: {label}{ang ? ` · ${ang > 0 ? t(`ขวา ${ang}°`, `right ${ang}°`) : t(`ซ้าย ${-ang}°`, `left ${-ang}°`)}` : ""}</span>
      <span className="hidden shrink-0 text-[11px] text-slate-500 md:inline">{t("ลาก = เลื่อน · กดค้างลากวน = หมุน", "Drag = move · hold & circle = turn")}</span>
      <button type="button" className={`${btn} w-8 shrink-0 px-0`} onClick={onClose} title={t("ปิด", "Close")} aria-label={t("ปิด", "Close")}><Icon name="x" /></button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={btn} onClick={(e) => onTurn(e.shiftKey ? -1 : -15)} title={t("หมุนซ้าย 15° (Shift = 1°)", "Turn left 15° (Shift = 1°)")} aria-label={t("หมุนซ้าย", "Turn left")}>
        <span className="inline-flex -scale-x-100"><Icon name="refresh" /></span>{t("ซ้าย 15°", "Left 15°")}
      </button>
      <button type="button" className={btn} onClick={(e) => onTurn(e.shiftKey ? 1 : 15)} title={t("หมุนขวา 15° (Shift = 1°)", "Turn right 15° (Shift = 1°)")} aria-label={t("หมุนขวา", "Turn right")}>
        <Icon name="refresh" />{t("ขวา 15°", "Right 15°")}
      </button>
      <button type="button" className={btn} onClick={onUndo} disabled={!canUndo} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อน", "Undo")}>
        <Icon name="arrow-back-up" />
      </button>
      {hasHome ? (
        <button type="button" onClick={onHome} disabled={home}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-white hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-500">
          <Icon name="home" />{home ? t("อยู่จุดจอด", "At home") : t("กลับจุดจอด", "Back home")}
        </button>
      ) : null}
      <button type="button" className={btn} onClick={onSetHome} disabled={hasHome && home} title={t("จำตำแหน่ง+ทิศตอนนี้เป็นจุดจอดประจำ", "Remember this spot and angle as the home spot")}>
        <Icon name="map-pin" />{t("ตั้งเป็นจุดจอด", "Set as home")}
      </button>
      </div>
    </div>
  );
}
