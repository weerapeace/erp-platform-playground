"use client";

/**
 * คลัง 3D — ปูพื้นสี + คำอธิบายสี (2026-12-09 · เจ้าของเลือก เติมทั้งห้อง + ลากสี่เหลี่ยม · ข้อเสนอ 3-5)
 *   PaintBrushBar = แถบลอยล่างภาพตอนใช้ถังสี: เลือกสี (ของกลาง ColorInput) · ชื่อโซน · ผูกโซนสต๊อก (สีตามแถบโซน)
 *   PaintLegend   = คำอธิบายสีมุมภาพ: ชื่อโซน · พื้นที่ ตร.ม. · กดแถว = ไฮไลต์ · กดตา = ซ่อน/โชว์
 * ไม่ยิง API เอง — บันทึก/ย้อนกลับอยู่ที่ warehouse-view.tsx · คู่มือ docs/warehouse-layout-3d.md
 */
import { Icon } from "@/components/icon";
import { ColorInput, type ColorSwatch } from "@/components/color-picker";
import { PAINT_SWATCHES, stockZoneColor, type PaintLegendRow, type WhStockZone } from "@/lib/warehouse-layout";

export type PaintBrush = { label: string; color: string; warehouse_id: string | null };

const SW: ColorSwatch[] = PAINT_SWATCHES.map((c) => ({ color: c, label: c }));

export function PaintBrushBar({ brush, onChange, stockZones, zoneColors }: {
  brush: PaintBrush; onChange: (b: PaintBrush) => void; stockZones: WhStockZone[]; zoneColors: Record<string, string>;
}) {
  return (
    <div className="flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto rounded-xl border border-emerald-200 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm md:flex-wrap md:justify-center">
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-emerald-700"><Icon value="i:paint" /><span className="hidden md:inline">ปูพื้นสี</span></span>
      <div className="flex shrink-0 items-center gap-1">
        {PAINT_SWATCHES.slice(0, 5).map((c) => (
          <button key={c} type="button" onClick={() => onChange({ ...brush, color: c, warehouse_id: null })} aria-label={`สี ${c}`} aria-pressed={brush.color === c && !brush.warehouse_id}
            className={`h-6 w-6 rounded-full border ${brush.color === c && !brush.warehouse_id ? "border-slate-800 ring-2 ring-slate-800/30" : "border-slate-300"}`} style={{ background: c }} />
        ))}
        <span className="w-10 md:w-24"><ColorInput value={brush.color} allowText={false} swatches={SW} onChange={(v) => onChange({ ...brush, color: v, warehouse_id: null })} /></span>
      </div>
      <input value={brush.label} maxLength={40} onChange={(e) => onChange({ ...brush, label: e.target.value })} placeholder="ชื่อโซน เช่น พื้นที่รับของ"
        aria-label="ชื่อโซนสี" className="h-8 w-28 shrink-0 rounded-lg border md:w-36 border-slate-200 bg-white px-2 text-xs" />
      {stockZones.length > 0 && (
        <select value={brush.warehouse_id ?? ""} aria-label="ผูกโซนสต๊อก" className="h-8 max-w-[7rem] shrink-0 rounded-lg border md:max-w-[9rem] border-slate-200 bg-white px-1 text-xs"
          onChange={(e) => {
            const z = stockZones.find((v) => v.id === e.target.value);
            onChange(z ? { label: z.name || z.code, color: stockZoneColor(z, zoneColors), warehouse_id: z.id } : { ...brush, warehouse_id: null });
          }}>
          <option value="">ไม่ผูกโซนสต๊อก</option>
          {stockZones.map((z) => <option key={z.id} value={z.id}>{z.code} {z.name}</option>)}
        </select>
      )}
      <span className="hidden text-slate-500 md:inline">แตะในห้อง = เติมทั้งห้อง · ลาก = สี่เหลี่ยม</span>
    </div>
  );
}

export function PaintLegend({ rows, hidden, focus, onToggle, onFocus }: {
  rows: PaintLegendRow[]; hidden: string[]; focus: string | null; onToggle: (key: string) => void; onFocus: (key: string | null) => void;
}) {
  if (!rows.length) return null;
  return (
    <div className="pointer-events-auto w-48 rounded-xl border border-slate-200 bg-white/95 p-1.5 text-xs text-slate-700 shadow-sm">
      <div className="px-1 pb-1 font-medium text-slate-500">โซนสี</div>
      {rows.map((r) => {
        const off = hidden.includes(r.key);
        return (
          <div key={r.key} className={`flex items-center gap-1 rounded-lg ${focus === r.key ? "bg-blue-50" : ""}`}>
            <button type="button" onClick={() => onFocus(focus === r.key ? null : r.key)} title="ไฮไลต์ + เปิดแก้โซนนี้ (โหมดจัดผัง)" aria-pressed={focus === r.key}
              className={`flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-left ${off ? "opacity-40" : ""}`}>
              <span className="h-3 w-3 shrink-0 rounded-sm border border-black/10" style={{ background: r.color }} />
              <span className="min-w-0 flex-1 truncate">{r.label || "ไม่มีชื่อ"}</span>
              <span className="shrink-0 tabular-nums text-slate-500">{r.area.toLocaleString("th-TH")} ตร.ม.</span>
            </button>
            <button type="button" onClick={() => onToggle(r.key)} aria-label={off ? "โชว์โซนนี้" : "ซ่อนโซนนี้"} title={off ? "โชว์" : "ซ่อน"}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100"><Icon value={off ? "i:eye-off" : "i:eye"} /></button>
          </div>
        );
      })}
    </div>
  );
}
