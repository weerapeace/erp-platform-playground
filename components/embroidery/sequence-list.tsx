"use client";
/**
 * 🧵 ไฟล์ปัก — รายการชิ้นตามลำดับปัก (รอบ 4 ข้อ 6 · แบบแถบซ้ายของโปรแกรม Tajima)
 *   ลากหูจับ = เปลี่ยนลำดับปัก (ใช้ลากจัดลำดับกลาง useDragReorder) → settings.sequence · "เรียงอัตโนมัติ" = ล้างลำดับที่ตั้ง
 *   คลิกแถว = เลือกชิ้น (ไฮไลต์ในภาพ + แผงตั้งค่ารายชิ้น) · ติ๊กช่อง / Ctrl·Shift+คลิก = เลือกหลายชิ้น (2026-12-04) · ป้าย "ขอบ" = ชิ้นนี้มีฝีเก็บขอบ
 */
import { DragHandle, useDragReorder } from "@/components/sortable-list";
import { STITCH_TYPES, type EmbPlan } from "@/lib/embroidery";
import { fmtNum } from "./shared";

export function SequenceList({ plan, custom, selectedIds, onSelect, onReorder, onAuto, onOptimize, optimizing, canEdit, fill, headerExtra }: {
  plan: EmbPlan; custom: boolean; selectedIds: string[]; canEdit: boolean;
  /** additive = เพิ่ม/เอาออกจากที่เลือกไว้ (ติ๊ก หรือ Ctrl/Shift+คลิก) */ onSelect: (id: string, additive: boolean) => void; onReorder: (from: number, to: number) => void; onAuto: () => void;
  /** B3 ลดการตัดด้าย (หาลำดับใหม่) */ onOptimize?: () => void; optimizing?: boolean;
  /** เต็มความสูงกล่องแม่ (แผงซ้ายหน้าแก้ลาย) — รายการเลื่อนในตัว */ fill?: boolean; headerExtra?: React.ReactNode;
}) {
  const { rowProps, handleProps, rowCls } = useDragReorder(onReorder);
  const items = plan.pieces;
  const picked = new Set(selectedIds);
  return (
    <section className={fill ? "flex h-full min-h-0 flex-col bg-white" : "rounded-xl border border-slate-200 bg-white"}>
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
        ลำดับปัก ({items.length})
        {custom ? <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">ตั้งเอง</span> : <span className="text-[10px] font-normal text-slate-400">อัตโนมัติ</span>}
        <span className="ml-auto flex items-center gap-2">
          {canEdit && onOptimize && items.length > 2 && <button type="button" disabled={optimizing} onClick={onOptimize} title={`หาลำดับปักที่ตัดด้ายน้อยที่สุด (ตอนนี้ ${plan.trims} ครั้ง) · ย้อนกลับได้`} className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 font-normal text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{optimizing ? "กำลังหา…" : "ลดตัดด้าย"}</button>}
          {custom && canEdit && <button type="button" onClick={onAuto} className="font-normal text-slate-500 underline">เรียงอัตโนมัติ</button>}
          {headerExtra}
        </span>
      </div>
      <div className={fill ? "min-h-0 flex-1 overflow-auto py-1" : "max-h-[52vh] overflow-auto py-1"}>
        {items.map((p, i) => (
          <div key={p.id} {...rowProps(i)} onClick={(e) => onSelect(p.id, e.ctrlKey || e.metaKey || e.shiftKey)}
            className={`flex cursor-pointer items-center gap-1.5 px-2 py-1 text-xs ${picked.has(p.id) ? "bg-indigo-50 text-indigo-800" : "text-slate-700 hover:bg-slate-50"} ${rowCls(i)}`}>
            {canEdit && <DragHandle {...handleProps(i)} title="ลากเพื่อเปลี่ยนลำดับปัก" />}
            {canEdit && <input type="checkbox" checked={picked.has(p.id)} onClick={(e) => e.stopPropagation()} onChange={() => onSelect(p.id, true)} className="h-3 w-3 shrink-0" aria-label={`เลือก ${p.name}`} />}
            <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{i + 1}</span>
            <span className="h-3 w-3 shrink-0 rounded-sm border border-black/10" style={{ background: p.color }} />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className={`shrink-0 text-[10px] ${p.type === "skip" ? "text-slate-300" : p.warn ? "text-amber-600" : "text-slate-400"}`}>
              {STITCH_TYPES.find((t) => t.key === p.type)?.th}{p.edged ? " +ขอบ" : ""}{p.type !== "skip" ? ` · ${fmtNum(p.stitches)}` : ""}
            </span>
          </div>
        ))}
        {!items.length && <p className="px-3 py-4 text-center text-xs text-slate-400">ยังไม่มีชิ้นที่ปัก</p>}
      </div>
    </section>
  );
}
