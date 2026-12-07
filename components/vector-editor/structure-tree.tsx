"use client";
/**
 * Vector Editor — ต้นไม้โครงสร้างไฟล์: หน้า (Artboard) > เลเยอร์ > กลุ่ม > ชิ้น · ไอคอนตามชนิด
 *   ชิปสี spot (เช่น CutContour) · ชิป "ฟอนต์หาย" · ชิป "รูปลิงก์หาย" · จำนวนชิ้น/จุดโหนด
 *   คลิกชิ้น = ไฮไลต์บนภาพ (onSelect(vid)) · พับ/กางได้ · ค้นชื่อได้ · กลุ่มใหญ่ (>200 ชิ้น) โชว์ทีละ 200
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx (แผงซ้ายบน PC · แท็บ "โครงสร้าง" บนมือถือ)
 */
import { memo, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import type { VNodeType, VTreeNode } from "@/lib/vector-editor/import-svg";

const TYPE_ICON: Record<VNodeType, string> = {
  artboard: "square-rounded", layer: "stack-2", group: "folders", clip: "crop",
  path: "vector-bezier", shape: "shape", text: "typography", image: "photo", use: "link",
};
export const NODE_TYPE_TH: Record<VNodeType, string> = {
  artboard: "หน้า", layer: "เลเยอร์", group: "กลุ่ม", clip: "กลุ่มตัดขอบ", path: "เส้น", shape: "รูปทรง", text: "ข้อความ", image: "รูป", use: "สำเนาลิงก์",
};
const PAGE_SIZE = 200;

/** สีชิปของสี spot ที่พบบ่อยในงานโรงงาน (ชื่ออื่น = เทา) */
export function spotTone(name: string): string {
  const n = name.toLowerCase();
  if (/cut|contour|kiss|die/.test(n)) return "border-rose-300 bg-rose-50 text-rose-700";
  if (/crease|fold|score|perf/.test(n)) return "border-sky-300 bg-sky-50 text-sky-700";
  if (/white|wht/.test(n)) return "border-slate-300 bg-white text-slate-600";
  if (/varnish|spot.?uv|gloss/.test(n)) return "border-amber-300 bg-amber-50 text-amber-700";
  return "border-violet-300 bg-violet-50 text-violet-700";
}

export function SpotChip({ name }: { name: string }) {
  return <span className={`inline-flex h-[18px] items-center rounded border px-1 text-[10px] leading-none ${spotTone(name)}`} title={`สี spot: ${name}`}>{name}</span>;
}

type Props = {
  root: VTreeNode;
  selected: string | null;
  onSelect: (vid: string | null) => void;
  /** ชื่อฟอนต์ที่หาย (ยังไม่ได้เลือกฟอนต์แทน) */
  missingFonts: Set<string>;
  onFixFont?: (font: string) => void;
};

export function StructureTree({ root, selected, onSelect, missingFonts, onFixFont }: Props) {
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const query = q.trim().toLowerCase();
  // ค้นหา: เก็บเฉพาะกิ่งที่มีชื่อตรง
  const shown = useMemo(() => (query ? filterTree(root, query) : root), [root, query]);
  const toggle = (vid: string) => setClosed((s) => { const n = new Set(s); if (n.has(vid)) n.delete(vid); else n.add(vid); return n; });

  return (
    <div className="flex min-h-0 flex-col">
      <div className="px-2 pb-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อชิ้น / เลเยอร์ / ข้อความ"
          className="h-8 w-full rounded-md border border-slate-300 px-2 text-[13px] outline-none focus:border-blue-400" />
      </div>
      <div className="min-h-0 flex-1 overflow-auto pb-2 text-[13px]" role="tree" aria-label="โครงสร้างไฟล์">
        {shown ? (shown.children ?? []).map((c) => (
          <TreeRow key={c.vid} node={c} depth={0} selected={selected} onSelect={onSelect} closed={query ? EMPTY : closed} toggle={toggle} missingFonts={missingFonts} onFixFont={onFixFont} />
        )) : <div className="px-3 py-4 text-center text-[12px] text-slate-500">ไม่พบชิ้นที่ค้น</div>}
      </div>
    </div>
  );
}
const EMPTY = new Set<string>();

function filterTree(n: VTreeNode, q: string): VTreeNode | null {
  const hit = n.name.toLowerCase().includes(q) || (n.text ?? "").toLowerCase().includes(q) || (n.spot ?? "").toLowerCase().includes(q);
  const kids = (n.children ?? []).map((c) => filterTree(c, q)).filter((c): c is VTreeNode => !!c);
  if (hit && n.type !== "artboard") return n;
  return kids.length ? { ...n, children: kids } : null;
}

type RowProps = {
  node: VTreeNode; depth: number; selected: string | null; onSelect: (vid: string | null) => void;
  closed: Set<string>; toggle: (vid: string) => void; missingFonts: Set<string>; onFixFont?: (font: string) => void;
};

const TreeRow = memo(function TreeRow({ node, depth, selected, onSelect, closed, toggle, missingFonts, onFixFont }: RowProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const kids = node.children ?? [];
  const open = kids.length > 0 && !closed.has(node.vid);
  const isSel = selected === node.vid;
  const fontMissing = !!node.font && missingFonts.has(node.font);
  const count = kids.length ? countLeaves(node) : 0;
  return (
    <div role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={isSel}>
      <div className={`group flex h-7 cursor-pointer items-center gap-1 pr-2 ${isSel ? "bg-blue-100 text-blue-900" : "hover:bg-slate-100"} ${node.type === "layer" ? "font-medium" : ""}`}
        style={{ paddingLeft: 4 + depth * 14 }} onClick={() => onSelect(isSel ? null : node.vid)}>
        {kids.length ? (
          <button type="button" className="flex h-5 w-4 items-center justify-center text-slate-400 hover:text-slate-700" onClick={(e) => { e.stopPropagation(); toggle(node.vid); }} aria-label={open ? "พับ" : "กาง"}>
            <Icon name={open ? "chevron-down" : "chevron-right"} />
          </button>
        ) : <span className="w-4" />}
        <span className={node.type === "layer" ? "text-indigo-600" : "text-slate-500"} title={NODE_TYPE_TH[node.type]}><Icon name={TYPE_ICON[node.type]} /></span>
        <span className={`min-w-0 flex-1 truncate ${node.named ? "" : "text-slate-600"}`} title={node.name}>{node.name}</span>
        {node.spot && <SpotChip name={node.spot} />}
        {fontMissing && (
          <button type="button" className="inline-flex h-[18px] items-center rounded border border-amber-300 bg-amber-50 px-1 text-[10px] text-amber-800" title={`ฟอนต์ "${node.font}" ไม่มีในคลัง — กดเพื่อเลือกฟอนต์แทน`}
            onClick={(e) => { e.stopPropagation(); onFixFont?.(node.font!); }}>ฟอนต์หาย</button>
        )}
        {node.missingLink && <span className="inline-flex h-[18px] items-center rounded border border-rose-300 bg-rose-50 px-1 text-[10px] text-rose-700" title={`รูปลิงก์หาย: ${node.missingLink}`}>รูปหาย</span>}
        {count > 0 && <span className="text-[11px] tabular-nums text-slate-400">{count}</span>}
        {!kids.length && node.nodes ? <span className="hidden text-[10px] tabular-nums text-slate-400 group-hover:inline" title="จำนวนจุดโหนด">{node.nodes} จุด</span> : null}
      </div>
      {open && (
        <div role="group">
          {kids.slice(0, limit).map((c) => (
            <TreeRow key={c.vid} node={c} depth={depth + 1} selected={selected} onSelect={onSelect} closed={closed} toggle={toggle} missingFonts={missingFonts} onFixFont={onFixFont} />
          ))}
          {kids.length > limit && (
            <button type="button" className="h-7 text-[12px] text-blue-600 hover:underline" style={{ paddingLeft: 22 + (depth + 1) * 14 }} onClick={() => setLimit((l) => l + PAGE_SIZE)}>
              แสดงเพิ่ม ({kids.length - limit} ชิ้น)
            </button>
          )}
        </div>
      )}
    </div>
  );
});

function countLeaves(n: VTreeNode): number {
  if (!n.children?.length) return 1;
  let c = 0;
  for (const k of n.children) c += countLeaves(k);
  return c;
}
