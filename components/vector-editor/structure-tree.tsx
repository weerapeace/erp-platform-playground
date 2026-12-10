"use client";
/**
 * Vector Editor — แผงเลเยอร์ (ต้นไม้ หน้า > เลเยอร์ > กลุ่ม > ชิ้น) · เซสชัน 1 (ดูอย่างเดียว) → เซสชัน 2 แก้ได้
 *   ไอคอนตามชนิด + สีพื้นต่อชนิด (แบบที่เจ้าของเลือก 2026-12-09: อาร์ตบอร์ด/เลเยอร์/กลุ่ม/เส้น/ข้อความ/รูป/เส้นตัด)
 *   เรียงแบบ Illustrator: บนสุด = อยู่หน้าสุด · ชิปสี spot (CutContour) · ชิปฟอนต์หาย/รูปหาย · จำนวนชิ้น/จุด
 *   ตา = ซ่อน/แสดง · Alt+คลิกตา = แสดงเฉพาะชิ้นนั้น (solo) · ลากผ่านตาหลายแถว = ซ่อน/แสดงทีละหลายชิ้น (สเปก 21.6)
 *   กุญแจ = ล็อก · Alt+คลิกกุญแจ = ล็อกทุกชิ้นยกเว้นชิ้นนั้น (สเปก 22.1)
 *   ดับเบิลคลิกชื่อ = เปลี่ยนชื่อ · ลากแถว = จัดลำดับ / ย้ายเข้าเลเยอร์-กลุ่มอื่น (สเปก 3)
 *   คลิกแถว = เลือกบนผ้าใบ · Ctrl/Shift+คลิก = เพิ่ม/เอาออก · เลือกบนผ้าใบ = แถวกางให้เห็นเอง (สเปก 3 "ต้นไม้ ↔ ผ้าใบ")
 *   ค้นชื่อ/ชนิด/สี spot/ข้อความ + กรองเฉพาะที่ซ่อน/ล็อก + "เลือกทั้งหมดที่เจอ" · แถวเยอะ = วาดเฉพาะที่เห็น
 *   ทุกการแก้ส่งออกไปให้หน้า (editor-view) ทำผ่านแกน Undo — แผงนี้ไม่แก้ฉากเอง
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx (แผง "เลเยอร์" PC · แท็บ "เลเยอร์" มือถือ) · import-panels (SpotChip)
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import type { VNodeType } from "@/lib/vector-editor/import-svg";
import type { SceneNode, VectorScene } from "@/lib/vector-editor/scene";

export const NODE_TYPE_TH: Record<VNodeType, string> = {
  artboard: "หน้า", layer: "เลเยอร์", group: "กลุ่ม", clip: "กลุ่มตัดขอบ", path: "เส้น", shape: "รูปทรง", text: "ข้อความ", image: "รูป", use: "สำเนาลิงก์",
};

/** สีชิปของสี spot ที่พบบ่อยในงานโรงงาน (ชื่ออื่น = ม่วง) */
export function spotTone(name: string): string {
  const n = name.toLowerCase();
  if (/cut|contour|kiss|die/.test(n)) return "border-rose-300 bg-rose-50 text-rose-700";
  if (/crease|fold|score|perf/.test(n)) return "border-sky-300 bg-sky-50 text-sky-700";
  if (/white|wht/.test(n)) return "border-slate-300 bg-white text-slate-600";
  if (/varnish|spot.?uv|gloss/.test(n)) return "border-amber-300 bg-amber-50 text-amber-700";
  return "border-violet-300 bg-violet-50 text-violet-700";
}
export function SpotChip({ name }: { name: string }) {
  return <span className={`inline-flex h-[18px] shrink-0 items-center rounded border px-1 text-[10px] leading-none ${spotTone(name)}`} title={`สี spot: ${name}`}>{name}</span>;
}

/** ชนิดไอคอนของแถว (เส้นที่เป็นสีตัด = "เส้นตัด") */
type Kind = "A" | "L" | "G" | "P" | "T" | "I" | "C";
const KIND_STYLE: Record<Kind, { bg: string; ink: string; icon: string; th: string }> = {
  A: { bg: "#EFEFEC", ink: "#4A4A46", icon: "crop", th: "อาร์ตบอร์ด" },
  L: { bg: "#EEF2FD", ink: "#1D3E9A", icon: "stack-2", th: "เลเยอร์" },
  G: { bg: "#F3EEE4", ink: "#6B4A12", icon: "folder", th: "กลุ่ม" },
  P: { bg: "#EAF3EC", ink: "#2E5A2E", icon: "vector-bezier", th: "เส้น" },
  T: { bg: "#F4ECF7", ink: "#6A2A7A", icon: "typography", th: "ข้อความ" },
  I: { bg: "#FBF0D9", ink: "#6E4300", icon: "photo", th: "รูป" },
  C: { bg: "#FBE6E6", ink: "#8A1F1F", icon: "scissors", th: "เส้นตัด" },
};
export function nodeKind(n: Pick<SceneNode, "type" | "spot">): Kind {
  if (n.type === "artboard") return "A";
  if (n.type === "layer") return "L";
  if (n.type === "group" || n.type === "clip" || n.type === "use") return "G";
  if (n.type === "text") return "T";
  if (n.type === "image") return "I";
  if (n.spot && /cut|contour|kiss|die/i.test(n.spot)) return "C";
  return "P";
}
export function KindIcon({ node, size = 22 }: { node: Pick<SceneNode, "type" | "spot">; size?: number }) {
  const k = KIND_STYLE[nodeKind(node)];
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[5px] text-[14px]" style={{ width: size, height: size, background: k.bg, color: k.ink }} title={node.type === "clip" ? "กลุ่มตัดขอบ" : k.th} aria-hidden>
      <Icon name={k.icon} />
    </span>
  );
}

type Filter = "all" | "hidden" | "locked";
type Row = { n: SceneNode; depth: number; open: boolean; hasKids: boolean };
type Paint = { flag: "hidden" | "locked"; on: boolean; vids: Set<string> };

type Props = {
  scene: VectorScene;
  rev: number;
  selection: string[];
  hover?: string | null;
  phone?: boolean;
  /** ชื่อฟอนต์ที่หาย (ยังไม่ได้เลือกฟอนต์แทน) */
  missingFonts: Set<string>;
  onFixFont?: (font: string) => void;
  onSelect: (vids: string[], mode: "set" | "toggle" | "add") => void;
  onHover?: (vid: string | null) => void;
  onSetFlag: (vids: string[], flag: "hidden" | "locked", on: boolean) => void;
  onSolo: (vid: string, flag: "hidden" | "locked") => void;
  onRename: (vid: string, name: string) => void;
  onMove: (vid: string, target: string, where: "before" | "after" | "inside") => void;
  readOnly?: boolean;
  /** คลิกขวาแถว = เมนูของชิ้น (startRename = เปิดช่องเปลี่ยนชื่อในแถว) */
  onContext?: (vid: string, at: { clientX: number; clientY: number }, startRename: () => void) => void;
};

export function StructureTree(p: Props) {
  const { scene, rev, selection } = p;
  const rowH = p.phone ? 44 : 30;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Set<string>>(() => initialOpen(scene));
  const [editing, setEditing] = useState<string | null>(null);
  const [paint, setPaint] = useState<Paint | null>(null);
  const [dropAt, setDropAt] = useState<{ vid: string; where: "before" | "after" | "inside" } | null>(null);
  const dragVid = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ top: 0, h: 400 });
  const query = q.trim().toLowerCase();
  const sel = useMemo(() => new Set(selection), [selection]);
  const searching = !!query || filter !== "all";

  useEffect(() => { setOpen(initialOpen(scene)); }, [scene]);

  // เลือกบนผ้าใบ → กางแถวแม่ให้เห็น
  const lastSel = useRef<string>("");
  useEffect(() => {
    const key = selection.join(",");
    if (!selection.length || key === lastSel.current) return;
    lastSel.current = key;
    const need: string[] = [];
    for (const v of selection) for (let n = scene.node(v)?.parent ?? null; n && n !== scene.root; n = n.parent) need.push(n.vid);
    setOpen((o) => (need.every((v) => o.has(v)) ? o : new Set([...o, ...need])));
  }, [selection, scene]);

  const rows = useMemo(() => {
    const matches = (n: SceneNode) => {
      if (filter === "hidden" && !n.hidden) return false;
      if (filter === "locked" && !n.locked) return false;
      if (!query) return true;
      return n.name.toLowerCase().includes(query) || (n.text ?? "").toLowerCase().includes(query) || (n.spot ?? "").toLowerCase().includes(query) || NODE_TYPE_TH[n.type].includes(query);
    };
    const out: Row[] = [];
    const walk = (n: SceneNode, depth: number): boolean => {
      const kids = n.children;
      if (searching) {
        const at = out.length;
        out.push({ n, depth, open: true, hasKids: kids.length > 0 });
        let any = false;
        for (let i = kids.length - 1; i >= 0; i--) if (walk(kids[i], depth + 1)) any = true;   // บนสุด = หน้าสุด
        const hit = matches(n);
        if (!hit && !any) { out.length = at; return false; }
        out[at].open = any;
        return true;
      }
      const isOpen = open.has(n.vid);
      out.push({ n, depth, open: isOpen, hasKids: kids.length > 0 });
      if (isOpen) for (let i = kids.length - 1; i >= 0; i--) walk(kids[i], depth + 1);
      return true;
    };
    const top = scene.root.children;
    for (let i = top.length - 1; i >= 0; i--) walk(top[i], 0);
    return { list: out, matches };
  }, [scene, rev, open, query, filter, searching]); // eslint-disable-line react-hooks/exhaustive-deps

  // เลื่อนไปหาแถวที่เลือก
  useEffect(() => {
    const el = scroller.current;
    if (!el || !selection.length) return;
    const i = rows.list.findIndex((r) => r.n.vid === selection[selection.length - 1]);
    if (i < 0) return;
    const top = i * rowH;
    if (top < el.scrollTop || top + rowH > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 3);
  }, [rows, selection, rowH]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const upd = () => setScroll({ top: el.scrollTop, h: el.clientHeight });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ลากผ่านตา/กุญแจหลายแถว → ปล่อยเมาส์ = ทำทีเดียว (Undo ครั้งเดียว)
  const paintRef = useRef<Paint | null>(null);
  paintRef.current = paint;
  const onSetFlag = p.onSetFlag;
  useEffect(() => {
    if (!paint) return;
    const up = () => { const cur = paintRef.current; if (cur) onSetFlag([...cur.vids], cur.flag, cur.on); setPaint(null); };
    window.addEventListener("pointerup", up, { once: true });
    return () => window.removeEventListener("pointerup", up);
  }, [!!paint, onSetFlag]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleOpen = (vid: string) => setOpen((o) => { const x = new Set(o); if (x.has(vid)) x.delete(vid); else x.add(vid); return x; });
  const found = searching ? rows.list.filter((r) => rows.matches(r.n) && r.n.type !== "layer" && r.n.type !== "artboard").map((r) => r.n.vid) : [];

  const first = Math.max(0, Math.floor(scroll.top / rowH) - 10);
  const last = Math.min(rows.list.length, Math.ceil((scroll.top + scroll.h) / rowH) + 10);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-1.5 p-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อชิ้น / ชนิด / สี / ข้อความ" aria-label="ค้นในไฟล์"
          className={`w-full rounded-md border border-[#E6E5E1] bg-[#FAFAF8] px-2.5 outline-none focus:border-blue-400 ${p.phone ? "h-10 text-sm" : "h-8 text-xs"}`} />
        <div className="flex items-center gap-1 text-[11px]">
          {(["all", "hidden", "locked"] as Filter[]).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)}
              className={`rounded-full border px-2 py-0.5 ${filter === f ? "border-[#2B55C8] bg-[#EEF2FD] text-[#1D3E9A]" : "border-[#E6E5E1] text-[#6B6B66] hover:bg-[#F6F6F4]"}`}>
              {f === "all" ? "ทั้งหมด" : f === "hidden" ? "ที่ซ่อน" : "ที่ล็อก"}
            </button>
          ))}
          {searching && found.length > 0 && (
            <button type="button" className="ml-auto text-[#2B55C8] hover:underline" onClick={() => p.onSelect(found, "set")}>เลือกทั้ง {found.length.toLocaleString()} ชิ้น</button>
          )}
        </div>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-2" role="tree" aria-label="เลเยอร์"
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, h: e.currentTarget.clientHeight })}
        onPointerLeave={() => p.onHover?.(null)}>
        {rows.list.length === 0 ? (
          <div className="px-3 py-4 text-center text-[12px] text-slate-500">{searching ? "ไม่พบชิ้นที่ค้น" : "ไฟล์นี้ไม่มีชิ้นงาน"}</div>
        ) : (
          <div style={{ height: rows.list.length * rowH, position: "relative" }}>
            {rows.list.slice(first, last).map((r, i) => (
              <TreeRow key={r.n.vid} row={r} rev={rev} top={(first + i) * rowH} h={rowH} selected={sel.has(r.n.vid)} hovered={p.hover === r.n.vid} editing={editing === r.n.vid}
                missingFont={!!r.n.font && p.missingFonts.has(r.n.font)} readOnly={!!p.readOnly}
                paintVal={paint && paint.vids.has(r.n.vid) ? paint : null}
                drop={dropAt?.vid === r.n.vid ? dropAt.where : null}
                onToggleOpen={() => toggleOpen(r.n.vid)}
                onClick={(e) => p.onSelect([r.n.vid], e.ctrlKey || e.metaKey || e.shiftKey ? "toggle" : "set")}
                onHover={(on) => p.onHover?.(on ? r.n.vid : null)}
                onStartRename={() => setEditing(r.n.vid)}
                onContext={p.onContext ? (at) => p.onContext!(r.n.vid, at, () => setEditing(r.n.vid)) : undefined}
                onRename={(name) => { setEditing(null); const t = name.trim(); if (t && t !== r.n.name) p.onRename(r.n.vid, t); }}
                onFlagDown={(flag, alt) => {
                  if (alt) { p.onSolo(r.n.vid, flag); return; }
                  const on = flag === "hidden" ? !r.n.hidden : !r.n.locked;
                  setPaint({ flag, on, vids: new Set([r.n.vid]) });
                }}
                onFlagEnter={(flag) => setPaint((cur) => (cur && cur.flag === flag && !cur.vids.has(r.n.vid) ? { ...cur, vids: new Set([...cur.vids, r.n.vid]) } : cur))}
                onFixFont={p.onFixFont}
                onDragStart={() => { dragVid.current = r.n.vid; }}
                onDragOver={(e) => {
                  const from = dragVid.current;
                  if (!from || from === r.n.vid || scene.isAncestor(from, r.n.vid)) { if (dropAt) setDropAt(null); return; }
                  e.preventDefault();
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  const y = (e.clientY - rect.top) / rect.height;
                  const canInside = r.n.type === "layer" || r.n.type === "group" || r.n.type === "clip";
                  let where: "before" | "after" | "inside" = canInside && y > 0.3 && y < 0.7 ? "inside" : y < 0.5 ? "before" : "after";
                  // ชิ้นธรรมดาวางข้างเลเยอร์ไม่ได้ (ต้องอยู่ในเลเยอร์) → เข้าไปในเลเยอร์นั้น
                  if (r.n.type === "layer" && scene.node(from)?.type !== "layer") where = "inside";
                  if (dropAt?.vid !== r.n.vid || dropAt.where !== where) setDropAt({ vid: r.n.vid, where });
                }}
                onDrop={(e) => { e.preventDefault(); const from = dragVid.current; const at = dropAt; dragVid.current = null; setDropAt(null); if (from && at) p.onMove(from, at.vid, at.where); }}
                onDragEnd={() => { dragVid.current = null; setDropAt(null); }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function initialOpen(scene: VectorScene): Set<string> {
  const s = new Set<string>();
  for (const l of scene.root.children) {
    s.add(l.vid);
    if (l.children.length <= 30) for (const g of l.children) if (g.children.length && g.children.length <= 12) s.add(g.vid);
  }
  return s;
}

type RowProps = {
  row: Row; rev: number; top: number; h: number; selected: boolean; hovered: boolean; editing: boolean; missingFont: boolean; readOnly: boolean;
  paintVal: { flag: "hidden" | "locked"; on: boolean } | null;
  drop: "before" | "after" | "inside" | null;
  onToggleOpen: () => void; onClick: (e: React.MouseEvent) => void; onHover: (on: boolean) => void;
  onStartRename: () => void; onRename: (name: string) => void;
  onContext?: (at: { clientX: number; clientY: number }) => void;
  onFlagDown: (flag: "hidden" | "locked", alt: boolean) => void; onFlagEnter: (flag: "hidden" | "locked") => void;
  onFixFont?: (font: string) => void;
  onDragStart: () => void; onDragOver: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void; onDragEnd: () => void;
};

const TreeRow = memo(function TreeRow(r: RowProps) {
  const { n, depth, open, hasKids } = r.row;
  const hidden = r.paintVal?.flag === "hidden" ? r.paintVal.on : n.hidden;
  const locked = r.paintVal?.flag === "locked" ? r.paintVal.on : n.locked;
  const dim = n.effHidden || hidden;
  const count = hasKids ? n.end - n.start : 0;
  const flagBtn = (flag: "hidden" | "locked") => {
    const on = flag === "hidden" ? hidden : locked;
    const inherited = flag === "hidden" ? n.effHidden && !n.hidden : n.effLocked && !n.locked;
    const label = flag === "hidden" ? (on ? "แสดง" : "ซ่อน") : on ? "ปลดล็อก" : "ล็อก";
    const tone = on ? "text-[#1C1C1B]" : inherited ? "text-[#CFCEC8]" : flag === "locked" ? "text-transparent group-hover:text-[#A8A7A1]" : "text-[#A8A7A1]";
    return (
      <button type="button" aria-label={`${label} ${n.name}`} disabled={r.readOnly}
        title={`${label} (Alt+คลิก = ${flag === "hidden" ? "แสดงเฉพาะชิ้นนี้" : "ล็อกทุกชิ้นยกเว้นชิ้นนี้"} · ลากผ่านหลายแถวได้)`}
        onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); r.onFlagDown(flag, e.altKey); }}
        onPointerEnter={(e) => { if (e.buttons & 1) r.onFlagEnter(flag); }}
        onClick={(e) => e.stopPropagation()}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-[14px] hover:bg-black/5 ${tone}`}>
        <Icon name={flag === "hidden" ? (on ? "eye-off" : "eye") : on ? "lock" : "lock-open"} />
      </button>
    );
  };
  return (
    <div role="treeitem" aria-selected={r.selected} aria-expanded={hasKids ? open : undefined} aria-level={depth + 1}
      draggable={!r.editing && !r.readOnly}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.vid); r.onDragStart(); }}
      onDragOver={r.onDragOver} onDrop={r.onDrop} onDragEnd={r.onDragEnd}
      onClick={r.onClick} onPointerEnter={() => r.onHover(true)}
      onContextMenu={r.onContext && !r.editing ? (e) => { if (e.shiftKey) return; e.preventDefault(); r.onContext!({ clientX: e.clientX, clientY: e.clientY }); } : undefined}
      className={`group absolute left-0 right-0 flex cursor-pointer items-center gap-1.5 rounded-md pr-1 text-[13px] ${r.selected ? "bg-[#EEF2FD]" : r.hovered ? "bg-[#F6F6F4]" : "hover:bg-[#F6F6F4]"} ${r.drop === "inside" ? "ring-2 ring-inset ring-[#2B55C8]" : ""}`}
      style={{ top: r.top, height: r.h, paddingLeft: 4 + depth * 12, boxShadow: r.drop === "before" ? "inset 0 2px 0 #2B55C8" : r.drop === "after" ? "inset 0 -2px 0 #2B55C8" : undefined }}>
      {hasKids ? (
        <button type="button" className="flex h-5 w-4 shrink-0 items-center justify-center text-[11px] text-[#8A8984]" onClick={(e) => { e.stopPropagation(); r.onToggleOpen(); }} aria-label={open ? "พับ" : "กาง"}>
          <Icon name={open ? "chevron-down" : "chevron-right"} />
        </button>
      ) : <span className="w-4 shrink-0" />}
      <span style={{ opacity: dim ? 0.45 : 1 }} className="flex"><KindIcon node={n} /></span>
      {r.editing ? (
        <input autoFocus defaultValue={n.name} className="h-6 min-w-0 flex-1 rounded border border-[#2B55C8] px-1 text-[13px] outline-none"
          onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") r.onRename(e.currentTarget.value); if (e.key === "Escape") r.onRename(n.name); }}
          onBlur={(e) => r.onRename(e.currentTarget.value)} aria-label="ชื่อใหม่" />
      ) : (
        <span className={`min-w-0 flex-1 truncate ${dim ? "text-[#A8A7A1]" : "text-[#1C1C1B]"} ${n.type === "layer" ? "font-medium" : ""}`} title={`${n.name} — ดับเบิลคลิกเพื่อเปลี่ยนชื่อ`}
          onDoubleClick={(e) => { e.stopPropagation(); if (!r.readOnly) r.onStartRename(); }}>{n.name}</span>
      )}
      {n.spot && <SpotChip name={n.spot} />}
      {r.missingFont && (
        <button type="button" className="inline-flex h-[18px] shrink-0 items-center rounded border border-amber-300 bg-amber-50 px-1 text-[10px] text-amber-800" title={`ฟอนต์ "${n.font}" ไม่มีในคลัง — กดเพื่อเลือกฟอนต์แทน`}
          onClick={(e) => { e.stopPropagation(); r.onFixFont?.(n.font!); }}>ฟอนต์หาย</button>
      )}
      {n.missingLink && <span className="inline-flex h-[18px] shrink-0 items-center rounded border border-rose-300 bg-rose-50 px-1 text-[10px] text-rose-700" title={`รูปลิงก์หาย: ${n.missingLink}`}>รูปหาย</span>}
      {count > 1 && <span className="shrink-0 text-[11px] tabular-nums text-[#A8A7A1]">{count.toLocaleString()}</span>}
      {!hasKids && n.nodes ? <span className="hidden shrink-0 text-[10px] tabular-nums text-[#A8A7A1] group-hover:inline" title="จำนวนจุดโหนด">{n.nodes.toLocaleString()} จุด</span> : null}
      {flagBtn("locked")}
      {flagBtn("hidden")}
    </div>
  );
});
