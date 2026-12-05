"use client";
/**
 * 🧵 ไฟล์ปัก — รายการชิ้นตามลำดับปัก (รอบ 4 ข้อ 6 · แบบแถบซ้ายของโปรแกรม Tajima)
 *   ลากหูจับ = เปลี่ยนลำดับปัก (ใช้ลากจัดลำดับกลาง useDragReorder) → settings.sequence · "เรียงอัตโนมัติ" = ล้างลำดับที่ตั้ง
 *   คลิกแถว = เลือกชิ้น (ไฮไลต์ในภาพ + แผงตั้งค่ารายชิ้น) · ติ๊กช่อง / Ctrl·Shift+คลิก = เลือกหลายชิ้น (2026-12-04) · ป้าย "ขอบ" = ชิ้นนี้มีฝีเก็บขอบ
 *   ชุด R (2026-12-05): รูปย่อของชิ้น · ชื่อเดาจากรูปทรง+ตำแหน่ง (lib/embroidery-ready) · ดับเบิลคลิกชื่อ = ตั้งชื่อเอง (ย้อนกลับได้)
 *     · ชิ้นเล็กสีเดียวกันที่ติดกัน พับเป็นกลุ่ม (กด ▸ กาง) · ชี้แถว = ไฮไลต์ชิ้นบนกระดาน (onHover)
 */
import { Fragment, memo, useMemo, useState } from "react";
import { DragHandle, useDragReorder } from "@/components/sortable-list";
import { Icon } from "@/components/icon";
import { STITCH_TYPES, type EmbPlan, type PieceInfo } from "@/lib/embroidery";
import { guessPieceNames, isDefaultPieceName, pieceLabel, sequenceGroups } from "@/lib/embroidery-ready";
import { fmtNum } from "./shared";

/** รูปย่อของชิ้น (SVG เล็ก · ลดจุดให้เบา) */
const PieceThumb = memo(function PieceThumb({ p, size = 22 }: { p: PieceInfo; size?: number }) {
  const d = useMemo(() => {
    const b = p.box, s = Math.max(b.w, b.h, 0.01);
    const sc = (size - 4) / s, ox = (size - b.w * sc) / 2 - b.x * sc, oy = (size - b.h * sc) / 2 - b.y * sc;
    let out = "";
    for (const r of p.rings) {
      if (r.length < 3) continue;
      const step = Math.max(1, Math.floor(r.length / 48));
      for (let i = 0; i < r.length; i += step) out += `${i ? "L" : "M"}${(r[i][0] * sc + ox).toFixed(1)} ${(r[i][1] * sc + oy).toFixed(1)}`;
      out += "Z";
    }
    return out;
  }, [p.box, p.rings, size]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 rounded border border-slate-200 bg-white" aria-hidden>
      <path d={d} fill={p.type === "skip" ? "#cbd5e1" : p.color} fillRule="evenodd" stroke={p.type === "run" || p.type === "run3" ? p.color : "none"} strokeWidth={1} />
    </svg>
  );
});

export function SequenceList({ plan, custom, selectedIds, onSelect, onSelectMany, onReorder, onAuto, onOptimize, optimizing, canEdit, fill, headerExtra, onHover, onRename }: {
  plan: EmbPlan; custom: boolean; selectedIds: string[]; canEdit: boolean;
  /** additive = เพิ่ม/เอาออกจากที่เลือกไว้ (ติ๊ก หรือ Ctrl/Shift+คลิก) */ onSelect: (id: string, additive: boolean) => void; onReorder: (from: number, to: number) => void; onAuto: () => void;
  /** คลิกหัวกลุ่ม = เลือกทั้งกลุ่ม */ onSelectMany?: (ids: string[]) => void;
  /** B3 ลดการตัดด้าย (หาลำดับใหม่) */ onOptimize?: () => void; optimizing?: boolean;
  /** เต็มความสูงกล่องแม่ (แผงซ้ายหน้าแก้ลาย) — รายการเลื่อนในตัว */ fill?: boolean; headerExtra?: React.ReactNode;
  /** ชี้แถว → ไฮไลต์ชิ้นบนกระดาน (null = เลิกชี้) */ onHover?: (ids: string[] | null) => void;
  /** ตั้งชื่อชิ้น (ว่าง = กลับเป็นชื่อเดา) */ onRename?: (id: string, name: string) => void;
}) {
  const { rowProps, handleProps, rowCls } = useDragReorder(onReorder);
  const items = plan.pieces;
  const picked = new Set(selectedIds);
  const guessed = useMemo(() => guessPieceNames(plan), [plan]);
  const groups = useMemo(() => sequenceGroups(items), [items]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<{ id: string; v: string } | null>(null);
  const groupAt = new Map(groups.map((g) => [g.from, g]));
  const typeTh = (p: PieceInfo) => STITCH_TYPES.find((t) => t.key === p.type)?.th;

  const commitRename = () => {
    if (!renaming || !onRename) { setRenaming(null); return; }
    const p = items.find((x) => x.id === renaming.id);
    const v = renaming.v.trim();
    if (p && v !== (isDefaultPieceName(p.name) ? "" : p.name)) onRename(renaming.id, v);
    setRenaming(null);
  };

  const row = (p: PieceInfo, i: number, nested: boolean) => (
    <div key={p.id} {...rowProps(i)} onClick={(e) => onSelect(p.id, e.ctrlKey || e.metaKey || e.shiftKey)}
      onMouseEnter={() => onHover?.([p.id])}
      className={`flex cursor-pointer items-center gap-1.5 py-1 pr-2 text-xs ${nested ? "pl-6" : "pl-2"} ${picked.has(p.id) ? "bg-indigo-50 text-indigo-800" : "text-slate-700 hover:bg-slate-50"} ${rowCls(i)}`}>
      {canEdit && <DragHandle {...handleProps(i)} title="ลากเพื่อเปลี่ยนลำดับปัก" />}
      {canEdit && <input type="checkbox" checked={picked.has(p.id)} onClick={(e) => e.stopPropagation()} onChange={() => onSelect(p.id, true)} className="h-3 w-3 shrink-0" aria-label={`เลือก ${pieceLabel(p, guessed)}`} />}
      <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{i + 1}</span>
      <PieceThumb p={p} />
      {renaming?.id === p.id ? (
        <input autoFocus value={renaming.v} placeholder={guessed[p.id]} onClick={(e) => e.stopPropagation()}
          onChange={(e) => setRenaming({ id: p.id, v: e.target.value })} onBlur={commitRename}
          onKeyDown={(e) => { if (e.key === "Enter") commitRename(); else if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }}
          className="h-6 min-w-0 flex-1 rounded border border-indigo-300 px-1 text-xs focus:outline-none" aria-label="ชื่อชิ้น" />
      ) : (
        <span className={`min-w-0 flex-1 truncate ${isDefaultPieceName(p.name) ? "" : "font-medium"}`}
          title={canEdit && onRename ? "ดับเบิลคลิกเพื่อตั้งชื่อ" : undefined}
          onDoubleClick={canEdit && onRename ? (e) => { e.stopPropagation(); setRenaming({ id: p.id, v: isDefaultPieceName(p.name) ? "" : p.name }); } : undefined}>
          {pieceLabel(p, guessed)}
        </span>
      )}
      <span className={`shrink-0 text-[10px] ${p.type === "skip" ? "text-slate-300" : p.warn ? "text-amber-600" : "text-slate-400"}`}>
        {typeTh(p)}{p.edged ? " +ขอบ" : ""}{p.type !== "skip" ? ` · ${fmtNum(p.stitches)}` : ""}
      </span>
    </div>
  );

  const body: React.ReactNode[] = [];
  for (let i = 0; i < items.length; i++) {
    const g = groupAt.get(i);
    if (!g) { body.push(row(items[i], i, false)); continue; }
    const list = items.slice(g.from, g.to + 1), ids = list.map((p) => p.id), key = ids[0];
    const isOpen = open.has(key);
    const allPicked = ids.every((id) => picked.has(id));
    const names = new Set(list.map((p) => pieceLabel(p, guessed).replace(/(บน|ล่าง|ซ้าย|ขวา)+$/, "")));
    const label = names.size === 1 ? [...names][0] : "กลุ่มชิ้นเล็ก";
    body.push(
      <Fragment key={`g${key}`}>
        <div onClick={() => (onSelectMany ? onSelectMany(ids) : onSelect(ids[0], false))} onMouseEnter={() => onHover?.(ids)}
          className={`flex cursor-pointer items-center gap-1.5 py-1 pl-2 pr-2 text-xs ${allPicked ? "bg-indigo-50 text-indigo-800" : "text-slate-700 hover:bg-slate-50"}`}>
          <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; }); }}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label={isOpen ? "พับกลุ่ม" : "กางกลุ่ม"} aria-expanded={isOpen}>
            <Icon value={isOpen ? "i:chevron-down" : "i:chevron-right"} size={14} />
          </button>
          <span className="shrink-0 tabular-nums text-slate-400">{g.from + 1}–{g.to + 1}</span>
          <span className="flex shrink-0 -space-x-2">{list.slice(0, 3).map((p) => <PieceThumb key={p.id} p={p} />)}</span>
          <span className="min-w-0 flex-1 truncate">{label} <span className="text-slate-400">{list.length} ชิ้น</span></span>
          <span className="shrink-0 text-[10px] text-slate-400">{typeTh(list[0])} · {fmtNum(list.reduce((s, p) => s + p.stitches, 0))}</span>
        </div>
        {isOpen && list.map((p, k) => row(p, g.from + k, true))}
      </Fragment>,
    );
    i = g.to;
  }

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
      <div className={fill ? "min-h-0 flex-1 overflow-auto py-1" : "max-h-[52vh] overflow-auto py-1"} onMouseLeave={() => onHover?.(null)}>
        {body}
        {!items.length && <p className="px-3 py-4 text-center text-xs text-slate-400">ยังไม่มีชิ้นที่ปัก</p>}
      </div>
    </section>
  );
}
