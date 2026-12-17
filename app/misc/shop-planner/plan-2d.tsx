"use client";

/**
 * 🛋️ แอปจัดร้าน — ผัง 2D มองจากบน (SVG หน่วย = ซม. ตรง ๆ → สเกลเป๊ะ)
 *   ลากชิ้นย้าย (ปัดทีละ 5 ซม. · ชิดผนังอัตโนมัติ) · แตะว่าง = ยกเลิกเลือก · ลากพื้นที่ว่าง = เลื่อนผัง
 *   ลูกกลิ้ง = ซูม (เจ้าของขอ 2026-12-02 · ในกรอบผังเท่านั้น) · ปุ่ม + − พอดีจอ · ผนังที่เอาออก (openWalls) ไม่วาด
 *   ขอบเข้มของชิ้น = ด้านหน้า (หันเข้าร้าน) · ชิ้นติดเพดาน/ติดผนังสูง = เส้นประโปร่ง
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { Icon } from "@/components/icon";
import { footprint, itemBox, openingSpan, placeInRoom, wallGaps, type PlanData, type PlanItem } from "@/lib/shop-planner";

import { sketch, makeWalls, type Tool } from "@/lib/shop-sketch";
import { useT } from "@/components/i18n";
type View = { x: number; y: number; w: number; h: number };

export function Plan2D({ tool="select", onBuild, data, selectedId, warnIds, readOnly, onSelect, onDragStart, onMove, onDragEnd, height }: {
  tool?: Tool;
  onBuild?: (items:PlanItem[])=>void;
  data: PlanData;
  selectedId: string | null;
  warnIds: Set<string>;
  readOnly?: boolean;
  onSelect: (id: string | null) => void;
  onDragStart: () => void;
  onMove: (id: string, x: number, y: number) => void;
  onDragEnd: () => void;
  height: number | string;
}) {
  const { room } = data;
  const svgRef = useRef<SVGSVGElement>(null);
  const pad = Math.max(60, Math.max(room.w, room.d) * 0.08);
  const fit = useCallback((): View => ({ x: -pad, y: -pad, w: room.w + pad * 2, h: room.d + pad * 2 }), [room.w, room.d, pad]);
  const [view, setView] = useState<View>(fit);
  useEffect(() => { setView(fit()); }, [fit]);
  const [pxPerCm, setPx] = useState(1);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const upd = () => { const r = el.getBoundingClientRect(); setPx(Math.min(r.width / view.w, r.height / view.h) || 1); };
    upd();
    const ro = new ResizeObserver(upd); ro.observe(el);
    return () => ro.disconnect();
  }, [view.w, view.h]);

  const toCm = (e: { clientX: number; clientY: number }) => {
    const el = svgRef.current!;
    const pt = el.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = el.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const t=useT();
  const drawing=useRef<{id:number;start:{x:number;y:number}}|null>(null);
  const [preview,setPreview]=useState<ReturnType<typeof sketch>|null>(null);
  const cancel=()=>{drawing.current=null;setPreview(null)};
  useEffect(()=>{
    cancel();
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")cancel()};
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[tool,readOnly]);
  const drag = useRef<{ mode: "item"; id: string; dx: number; dy: number; moved: boolean } | { mode: "pan"; sx: number; sy: number; v: View; moved: boolean } | null>(null);

  const onDown = (e: RPE<SVGSVGElement>) => {
    if (!readOnly && tool!=="select") {
      if(!e.isPrimary || e.button!==0 || drawing.current)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drawing.current={id:e.pointerId,start:toCm(e)};
      return;
    }
    const target = (e.target as Element).closest("[data-item]");
    const p = toCm(e);
    if (target && !readOnly) {
      const id = target.getAttribute("data-item")!;
      const it = data.items.find((i) => i.id === id);
      if (!it) return;
      onSelect(id);
      drag.current = { mode: "item", id, dx: p.x - it.x, dy: p.y - it.y, moved: false };
    } else {
      if (target) onSelect(target.getAttribute("data-item"));
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, v: view, moved: false };
    }
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const onMoveEv = (e: RPE<SVGSVGElement>) => {
    if(drawing.current){
      if(drawing.current.id===e.pointerId)setPreview(sketch(tool,drawing.current.start,toCm(e),room));
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.mode === "item") {
      const p = toCm(e);
      const it = data.items.find((i) => i.id === d.id);
      if (!it) return;
      if (!d.moved) { d.moved = true; onDragStart(); }
      const next = placeInRoom({ ...it, x: p.x - d.dx, y: p.y - d.dy }, room, e.altKey ? 1 : 5, e.altKey ? 0 : 8);
      onMove(d.id, next.x, next.y);
    } else {
      const dx = (e.clientX - d.sx) / pxPerCm, dy = (e.clientY - d.sy) / pxPerCm;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      setView({ ...d.v, x: d.v.x - dx, y: d.v.y - dy });
    }
  };
  const onUp = (e:RPE<SVGSVGElement>) => {
    if(drawing.current){
      if(drawing.current.id!==e.pointerId)return;
      const {parts}=sketch(tool,drawing.current.start,toCm(e),room);
      cancel();
      if(!readOnly && e.type==="pointerup")onBuild?.(makeWalls(parts,room.h));
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.mode === "item" && d.moved) onDragEnd();
    if (d.mode === "pan" && !d.moved) onSelect(null);
  };

  const zoom = useCallback((f: number, cx?: number, cy?: number) => {
    setView((v) => {
      const w = Math.min(Math.max(v.w * f, 80), (room.w + pad * 2) * 4);
      const k = w / v.w, h = v.h * k;
      const ox = cx ?? v.x + v.w / 2, oy = cy ?? v.y + v.h / 2;
      return { x: ox - (ox - v.x) * k, y: oy - (oy - v.y) * k, w, h };
    });
  }, [room.w, pad]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toCm(e);
      zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom]);

  const fs = 11 / pxPerCm;   // ตัวหนังสือ ~11px ทุกระดับซูม
  const sel = data.items.find((i) => i.id === selectedId) ?? null;
  const sorted = useMemo(() => [...data.items].sort((a, b) => (a.elev >= 60 ? 1 : 0) - (b.elev >= 60 ? 1 : 0)), [data.items]);
  const wallT = 12;
  const open = useMemo(() => new Set(data.openWalls ?? []), [data.openWalls]);

  const gridLines = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let x = 50; x < room.w; x += 50) out.push({ x1: x, y1: 0, x2: x, y2: room.d, major: x % 100 === 0 });
    for (let y = 50; y < room.d; y += 50) out.push({ x1: 0, y1: y, x2: room.w, y2: y, major: y % 100 === 0 });
    return out;
  }, [room.w, room.d]);

  return (
    <div className="relative w-full select-none" style={{ height }}>
      <svg ref={svgRef} style={{cursor:tool==="select"?undefined:"crosshair"}} onLostPointerCapture={cancel} className="h-full w-full touch-none" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet"
        onPointerDown={onDown} onPointerMove={onMoveEv} onPointerUp={onUp} onPointerCancel={onUp} role="img" aria-label="ผังร้านมองจากด้านบน">
        <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#f1f5f9" />
        {!open.has("n") && <rect x={-wallT} y={-wallT} width={room.w + wallT * 2} height={wallT} fill="#475569" />}
        {!open.has("s") && <rect x={-wallT} y={room.d} width={room.w + wallT * 2} height={wallT} fill="#475569" />}
        {!open.has("w") && <rect x={-wallT} y={-wallT} width={wallT} height={room.d + wallT * 2} fill="#475569" />}
        {!open.has("e") && <rect x={room.w} y={-wallT} width={wallT} height={room.d + wallT * 2} fill="#475569" />}
        <rect x={0} y={0} width={room.w} height={room.d} fill="#fbfaf7" stroke="#cbd5e1" strokeWidth={1 / pxPerCm} strokeDasharray={`${6 / pxPerCm} ${4 / pxPerCm}`} />
        {gridLines.map((g, i) => <line key={i} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={g.major ? "#d6d3cc" : "#ebe8e1"} strokeWidth={g.major ? 1.2 / pxPerCm : 0.8 / pxPerCm} />)}
        {data.openings.filter((o) => !open.has(o.wall)).map((o) => {
          const s = openingSpan(o, room);
          const horiz = o.wall === "n" || o.wall === "s";
          const len = horiz ? s.x2 - s.x1 : s.y2 - s.y1;
          if (o.kind === "window") {
            return <g key={o.id}>
              <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#bae6fd" strokeWidth={wallT} />
              <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#0284c7" strokeWidth={2 / pxPerCm} />
            </g>;
          }
          // ประตู: ช่องว่างบนผนัง + เส้นวงบานเปิดเข้าร้าน
          const inward = o.wall === "n" ? 1 : o.wall === "s" ? -1 : o.wall === "w" ? 1 : -1;
          const arc = horiz
            ? `M ${s.x1} ${s.y1} L ${s.x1} ${s.y1 + inward * len} A ${len} ${len} 0 0 ${inward > 0 ? 0 : 1} ${s.x2} ${s.y1}`
            : `M ${s.x1} ${s.y1} L ${s.x1 + inward * len} ${s.y1} A ${len} ${len} 0 0 ${inward > 0 ? 1 : 0} ${s.x1} ${s.y2}`;
          return <g key={o.id}>
            <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#fbfaf7" strokeWidth={wallT + 1} />
            <path d={arc} fill="none" stroke="#94a3b8" strokeWidth={1.2 / pxPerCm} strokeDasharray={`${4 / pxPerCm} ${3 / pxPerCm}`} />
            <text x={(s.x1 + s.x2) / 2 + (horiz ? 0 : inward * fs * 2.2)} y={(s.y1 + s.y2) / 2 + (horiz ? -inward * fs * 1.3 : fs / 3)} fontSize={fs} textAnchor="middle" fill="#64748b">ประตู {o.width}</text>
          </g>;
        })}
        {sorted.map((it) => <ItemShape key={it.id} it={it} px={pxPerCm} fs={fs} selected={it.id === selectedId} warn={warnIds.has(it.id)} readOnly={readOnly} />)}
        {sel && <SelectedDims it={sel} room={room} px={pxPerCm} fs={fs} />}
        <text x={0} y={-wallT - fs * 0.6} fontSize={fs} fill="#475569">{room.w} ซม.</text>
        <text x={-wallT - fs * 0.6} y={0} fontSize={fs} fill="#475569" transform={`rotate(-90 ${-wallT - fs * 0.6} 0)`} textAnchor="end">{room.d} ซม.</text>
        <text x={room.w / 2} y={room.d + wallT + fs * 1.4} fontSize={fs} fill="#94a3b8" textAnchor="middle">หน้าร้าน (ผนังล่าง)</text>
        {preview && <g pointerEvents="none">
          {preview.parts.map((p,i)=><rect key={i} x={p.x} y={p.y} width={p.w} height={p.d} stroke="#4338ca" fill="#818cf8" fillOpacity={0.75} strokeWidth={1.5/pxPerCm}/>)}
          <text x={room.w/2} y={room.d/2} textAnchor="middle" fontSize={18/pxPerCm} fontWeight="bold" stroke="white" strokeWidth={4/pxPerCm} paintOrder="stroke" fill="#4338ca">{preview.label} {t("ซม.","cm")}</text>
        </g>}
      </svg>
      <div className="absolute bottom-2 right-2 flex gap-1">
        <button type="button" onClick={() => zoom(1 / 1.25)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-700 shadow-sm hover:bg-slate-50" aria-label="ซูมเข้า"><Icon value="i:zoom-in" /></button>
        <button type="button" onClick={() => zoom(1.25)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-700 shadow-sm hover:bg-slate-50" aria-label="ซูมออก"><Icon value="i:zoom-out" /></button>
        <button type="button" onClick={() => setView(fit())} className="flex h-8 items-center justify-center rounded-lg border border-slate-200 bg-white/95 px-2 text-xs text-slate-700 shadow-sm hover:bg-slate-50">พอดีจอ</button>
      </div>
    </div>
  );
}

function ItemShape({ it, px, fs, selected, warn, readOnly }: { it: PlanItem; px: number; fs: number; selected: boolean; warn: boolean; readOnly?: boolean }) {
  const b = itemBox(it);
  const f = footprint(it);
  const high = it.elev >= 60;
  const front = it.rot === 0 ? [b.x1, b.y2, b.x2, b.y2] : it.rot === 90 ? [b.x1, b.y1, b.x1, b.y2] : it.rot === 180 ? [b.x1, b.y1, b.x2, b.y1] : [b.x2, b.y1, b.x2, b.y2];
  const showLabel = f.w * px > 46 && f.d * px > 16;
  const showSize = f.w * px > 70 && f.d * px > 30;
  const round = /^(column-round|hang-tree|plinth-round|pendant|fire-ext|trash-bin|plant)$/.test(it.cat);
  const stroke = warn ? "#e11d48" : selected ? "#4f46e5" : "#57534e";
  return (
    <g data-item={it.id} style={{ cursor: readOnly ? "pointer" : "move" }}>
      {round
        ? <ellipse cx={it.x} cy={it.y} rx={f.w / 2} ry={f.d / 2} fill={it.color} fillOpacity={high ? 0.35 : 0.85} stroke={stroke} strokeWidth={(selected || warn ? 2.5 : 1) / px} strokeDasharray={high ? `${4 / px} ${3 / px}` : undefined} />
        : <rect x={b.x1} y={b.y1} width={f.w} height={f.d} rx={Math.min(3, f.w / 6, f.d / 6)} fill={it.color} fillOpacity={high ? 0.35 : 0.85} stroke={stroke} strokeWidth={(selected || warn ? 2.5 : 1) / px} strokeDasharray={high ? `${4 / px} ${3 / px}` : undefined} />}
      {!round && !high && <line x1={front[0]} y1={front[1]} x2={front[2]} y2={front[3]} stroke="#1c1917" strokeWidth={3 / px} strokeLinecap="round" />}
      {showLabel && <text x={it.x} y={it.y + (showSize ? -fs * 0.15 : fs * 0.35)} fontSize={fs} textAnchor="middle" fill="#1c1917" pointerEvents="none">{it.name.length > 16 ? `${it.name.slice(0, 15)}…` : it.name}</text>}
      {showSize && <text x={it.x} y={it.y + fs * 1.05} fontSize={fs * 0.9} textAnchor="middle" fill="#57534e" pointerEvents="none">{it.w}×{it.d}</text>}
      {!!it.goods?.length && (
        <g pointerEvents="none">
          <circle cx={b.x2 - fs * 0.2} cy={b.y1 + fs * 0.2} r={fs * 0.95} fill="#7c3aed" />
          <text x={b.x2 - fs * 0.2} y={b.y1 + fs * 0.52} fontSize={fs * 0.85} textAnchor="middle" fill="#fff">{it.goods.length}</text>
        </g>
      )}
    </g>
  );
}

/** เส้นบอกระยะจากชิ้นที่เลือกถึงผนัง 4 ด้าน */
function SelectedDims({ it, room, px, fs }: { it: PlanItem; room: PlanData["room"]; px: number; fs: number }) {
  const b = itemBox(it);
  const g = wallGaps(it, room);
  const sw = 1 / px;
  const lines: { x1: number; y1: number; x2: number; y2: number; v: number; tx: number; ty: number }[] = [
    { x1: 0, y1: it.y, x2: b.x1, y2: it.y, v: g.w, tx: b.x1 / 2, ty: it.y - fs * 0.4 },
    { x1: b.x2, y1: it.y, x2: room.w, y2: it.y, v: g.e, tx: (b.x2 + room.w) / 2, ty: it.y - fs * 0.4 },
    { x1: it.x, y1: 0, x2: it.x, y2: b.y1, v: g.n, tx: it.x + fs * 0.4, ty: b.y1 / 2 },
    { x1: it.x, y1: b.y2, x2: it.x, y2: room.d, v: g.s, tx: it.x + fs * 0.4, ty: (b.y2 + room.d) / 2 },
  ];
  return (
    <g pointerEvents="none">
      {lines.filter((l) => l.v > 2).map((l, i) => (
        <g key={i}>
          <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#4f46e5" strokeWidth={sw} strokeDasharray={`${3 / px} ${2 / px}`} />
          <text x={l.tx} y={l.ty} fontSize={fs} fill="#4338ca" textAnchor={i < 2 ? "middle" : "start"} style={{ paintOrder: "stroke", stroke: "#fbfaf7", strokeWidth: 3 / px }}>{l.v}</text>
        </g>
      ))}
    </g>
  );
}
