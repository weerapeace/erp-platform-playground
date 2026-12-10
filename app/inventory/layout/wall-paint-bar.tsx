"use client";

/**
 * คลัง 3D — แถบเครื่องมือทาสีผนัง (รอบ 4b · 2026-12-10 · เจ้าของเลือก "ทาสีผนัง · ข้อเสนอ 1-7")
 *   สี: สีเร็ว · เลือกเอง (ของกลาง ColorInput) · ชุดสีแบรนด์ (ของกลาง ColorFamilyPicker · ตั้งที่ /admin/color-families) · สีที่ใช้ในชั้นนี้
 *   ผิวผนัง · ด้านที่ทา · ทาแค่ไหน (ทั้งผนัง / สองสีบน-ล่าง / ทั้งห้อง) · ย้อนกลับ · ล้างสีทั้งชั้น · Alt+คลิก = ดูดสีจากผนัง
 * ไม่ยิง API เอง — บันทึก/ย้อนกลับอยู่ที่ warehouse-view.tsx (commit) · ข้อมูลสี lib/warehouse-paint.ts
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput, type ColorSwatch } from "@/components/color-picker";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { BASIC_PAINT, PAINT_FINISHES, SPLIT_H, type PaintFinish } from "@/lib/warehouse-paint";

export type WallBrush = {
  c: string; f: PaintFinish;
  /** สองสี: ครึ่งล่าง + ความสูงเส้นแบ่ง */ c2: string; sh: number;
  side: "clicked" | "both" | "outside";
  cover: "wall" | "half" | "room";
  /** กำลังตั้งสีครึ่งไหน (โหมดสองสี) */ target: "upper" | "lower";
  /** ยางลบสี: คลิก = ล้างสีด้านนั้น */ erase: boolean;
};
export const DEFAULT_WALL_BRUSH: WallBrush = { c: "#F5F0E6", f: "paint", c2: "#57534E", sh: 1.0, side: "clicked", cover: "wall", target: "upper", erase: false };

const SW: ColorSwatch[] = BASIC_PAINT.map((c) => ({ color: c, label: c }));
const chip = (on: boolean) => `inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 ${on ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;

export function WallPaintBar({ brush, onChange, used, onUndo, canUndo, onClear, hasPaint }: {
  brush: WallBrush; onChange: (b: WallBrush) => void; used: string[];
  onUndo: () => void; canUndo: boolean; onClear: () => void; hasPaint: boolean;
}) {
  const t = useT();
  const [brand, setBrand] = useState(false);
  const cur = brush.cover === "half" && brush.target === "lower" ? brush.c2 : brush.c;
  const setColor = (v: string) => onChange(brush.cover === "half" && brush.target === "lower" ? { ...brush, c2: v.toUpperCase(), erase: false } : { ...brush, c: v.toUpperCase(), erase: false });
  return (
    <div className="relative flex max-w-full flex-col gap-1 rounded-xl border border-violet-200 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm">
      {brand && (
        <div className="absolute bottom-full left-0 mb-1 w-72 max-w-[90vw] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <div className="mb-1 flex items-center justify-between font-medium">{t("ชุดสีแบรนด์", "Brand palette")}
            <button type="button" onClick={() => setBrand(false)} aria-label={t("ปิด", "Close")} className="rounded p-0.5 hover:bg-slate-100"><Icon name="x" /></button></div>
          <ColorFamilyPicker set="general" value={{ color: cur, th: cur, en: cur }} allowClear={false} onChange={(v) => { if (v) setColor(v.color); }} />
          <a href="/admin/color-families" target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline">{t("ตั้งชุดสี", "Edit palettes")} <Icon name="external-link" /></a>
        </div>
      )}
      {/* แถว 1: สี */}
      <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto md:flex-wrap">
        <span className="inline-flex shrink-0 items-center gap-1 font-medium text-violet-700"><Icon name="brush" /><span className="hidden md:inline">{t("ทาสีผนัง", "Paint walls")}</span></span>
        {brush.cover === "half" && (
          <span className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200">
            {(["upper", "lower"] as const).map((k) => (
              <button key={k} type="button" onClick={() => onChange({ ...brush, target: k })} aria-pressed={brush.target === k}
                className={`inline-flex h-7 items-center gap-1 px-2 ${brush.target === k ? "bg-violet-50 text-violet-700" : "bg-white"}`}>
                <span className="h-3.5 w-3.5 rounded-sm border border-slate-300" style={{ background: k === "upper" ? brush.c : brush.c2 }} />{k === "upper" ? t("บน", "Top") : t("ล่าง", "Bottom")}
              </button>
            ))}
          </span>
        )}
        {BASIC_PAINT.slice(0, 8).map((c) => (
          <button key={c} type="button" onClick={() => setColor(c)} aria-label={t(`สี ${c}`, `Colour ${c}`)} aria-pressed={cur === c && !brush.erase}
            className={`h-6 w-6 shrink-0 rounded-full border ${cur === c && !brush.erase ? "border-slate-800 ring-2 ring-slate-800/30" : "border-slate-300"}`} style={{ background: c }} />
        ))}
        <span className="w-10 shrink-0 md:w-24"><ColorInput value={cur} allowText={false} swatches={SW} onChange={setColor} /></span>
        <button type="button" onClick={() => setBrand((v) => !v)} aria-pressed={brand} className={chip(brand)}><Icon name="palette" />{t("สีแบรนด์", "Brand")}</button>
        {used.length > 0 && <span className="hidden shrink-0 text-slate-400 md:inline">{t("ใช้ในชั้นนี้", "On this floor")}</span>}
        {used.slice(0, 6).map((c) => (
          <button key={`u${c}`} type="button" onClick={() => setColor(c)} title={t("สีที่ใช้ในชั้นนี้", "Used on this floor")} aria-label={c}
            className={`h-5 w-5 shrink-0 rounded border ${cur === c ? "border-slate-800" : "border-slate-300"}`} style={{ background: c }} />
        ))}
      </div>
      {/* แถว 2: ผิว · ด้าน · ทาแค่ไหน · ย้อน/ล้าง */}
      <div className="flex flex-nowrap items-center gap-1 overflow-x-auto md:flex-wrap">
        {PAINT_FINISHES.map((x) => (
          <button key={x.key} type="button" onClick={() => onChange({ ...brush, f: x.key, erase: false })} aria-pressed={brush.f === x.key} className={chip(brush.f === x.key)}>{t(x.th, x.en)}</button>
        ))}
        <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />
        {([["clicked", "ด้านที่คลิก", "Clicked side"], ["both", "สองด้าน", "Both sides"], ["outside", "ด้านนอกตึก", "Outside"]] as const).map(([k, th, en]) => (
          <button key={k} type="button" onClick={() => onChange({ ...brush, side: k })} aria-pressed={brush.side === k} className={chip(brush.side === k)}>{t(th, en)}</button>
        ))}
        <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />
        {([["wall", "ทั้งผนัง", "Whole wall"], ["half", "สองสี บน/ล่าง", "Two-tone"], ["room", "ทั้งห้อง", "Whole room"]] as const).map(([k, th, en]) => (
          <button key={k} type="button" onClick={() => onChange({ ...brush, cover: k, target: "upper" })} aria-pressed={brush.cover === k} className={chip(brush.cover === k)}>{t(th, en)}</button>
        ))}
        {brush.cover === "half" && (
          <label className="inline-flex shrink-0 items-center gap-1 text-slate-500">{t("เส้นแบ่ง", "Split")}
            <input type="range" min={SPLIT_H[0]} max={SPLIT_H[1]} step={0.05} value={brush.sh} onChange={(e) => onChange({ ...brush, sh: Number(e.target.value) })} className="w-20" />
            <span className="w-10 tabular-nums">{brush.sh.toFixed(2)} {t("ม.", "m")}</span>
          </label>
        )}
        <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />
        <button type="button" onClick={() => onChange({ ...brush, erase: !brush.erase })} aria-pressed={brush.erase} className={chip(brush.erase)} title={t("คลิกผนัง = ล้างสีด้านนั้น", "Click a wall to remove its paint")}><Icon value="i:eraser" />{t("ล้างสี", "Remove")}</button>
        <button type="button" onClick={onUndo} disabled={!canUndo} className={`${chip(false)} disabled:opacity-40`} title="Ctrl+Z"><Icon name="arrow-back-up" />{t("ย้อน", "Undo")}</button>
        <button type="button" onClick={onClear} disabled={!hasPaint} className={`${chip(false)} disabled:opacity-40`}><Icon name="trash" />{t("ล้างทั้งชั้น", "Clear floor")}</button>
        <span className="hidden shrink-0 text-slate-400 lg:inline">{t("คลิกผนัง = ทา · Alt+คลิก = ดูดสี", "Click = paint · Alt+click = pick colour")}</span>
      </div>
    </div>
  );
}
