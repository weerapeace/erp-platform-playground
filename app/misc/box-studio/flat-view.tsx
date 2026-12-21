"use client";

/**
 * 📦 Box Studio — แผงกลาง: แบบคลี่ SVG (ข้อมูลจาก generateParts ชุดเดียวกับ 3D/ไฟล์ผลิต)
 *   แท็บ: ตัวกล่อง · ชิ้นอื่น (ราง แผ่นกั้น A/B/C · ฝา ลิ้นชัก แผ่นใส แผ่นกั้นไขว้) · ผังช่อง (ทรงลาด = ลากแผ่นกั้นลงร่อง · ถาดช่องตาราง = ลากเส้นแบ่งช่อง)
 *   ช่องเจาะ (หน้าต่าง · รูสายผ้า) = เส้นตัดด้านใน วาดสีพื้นทับ
 *   ซูม (ลูกกลิ้ง/ปุ่ม) · เลื่อน (ลากพื้นที่ว่าง) · จัดพอดีจอ · เปิดปิดชั้นเส้น · มิติ · ชื่อแผง · แนวลอน
 *   คลิกแผง = เลือกแผงเดียวกันใน 3D · คลิกเส้นพับ = เห็นแกนพับใน 3D · ลากจุดจับ (ผูกกับ W / D / F / H) ปัดทีละ 1 มม.
 *   ชื่อ/สัญลักษณ์อ่านได้แม้พิมพ์ขาวดำ: ตัด = เส้นทึบหนา · พับ = เส้นประ · กาว = ลายขีด
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { isKit, paramOf, polyBounds, round, templateOf, toDisplay, type BoxDoc, type BodyGeo, type Generated, type Part, type Pt } from "@/lib/box-studio";
import { layoutParts } from "@/lib/box-studio-export";
import { materialLook, type MaterialLook } from "@/lib/box-texture";
import { TopView } from "./top-view";
import { GridTopView } from "./grid-top-view";
import { crossDividerLines } from "@/lib/box-templates/divider";

export type Layers = { cut: boolean; crease: boolean; glue: boolean; dims: boolean; labels: boolean; flute: boolean };
export const DEFAULT_LAYERS_VIEW: Layers = { cut: true, crease: true, glue: true, dims: true, labels: true, flute: false };
export type Selection = { panel?: string | null; crease?: string | null };
/** จุดที่ต้องชี้บนแบบ (จากรายการตรวจก่อนส่งร้าน) */
export type FlatMarker = { part: string; at: Pt | null; n: number } | null;

/** เส้นปรุ (ม่วงประ) · ตัดครึ่ง (ส้มจุด) · เส้นตัดเพิ่ม (แดง) ของชิ้น */
function PartLines({ part, k }: { part: Part; k: number }) {
  if (!part.lines?.length) return null;
  return <>{part.lines.map((l, i) => <line key={i} x1={l.a[0]} y1={l.a[1]} x2={l.b[0]} y2={l.b[1]} pointerEvents="none"
    stroke={l.kind === "perf" ? "#c026d3" : l.kind === "half" ? "#ea580c" : "#cf392c"} strokeWidth={1.4 / k}
    strokeDasharray={l.kind === "perf" ? `${4 / k} ${2 / k}` : l.kind === "half" ? `${1.2 / k} ${2 / k}` : undefined} />)}</>;
}
function MarkerDot({ at, k }: { at: Pt; k: number }) {
  return <g pointerEvents="none"><circle cx={at[0]} cy={at[1]} r={14 / k} fill="none" stroke="#e11d48" strokeWidth={2.5 / k}>
    <animate attributeName="r" values={`${10 / k};${22 / k};${10 / k}`} dur="1.2s" repeatCount="indefinite" /></circle>
    <circle cx={at[0]} cy={at[1]} r={3 / k} fill="#e11d48" /></g>;
}
type View = { k: number; x: number; y: number };

const ptsAttr = (pts: Pt[], ox = 0, oy = 0) => pts.map(([x, y]) => `${round(x + ox, 3)},${round(y + oy, 3)}`).join(" ");
const centroid = (pts: Pt[]): Pt => { const b = polyBounds(pts); return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]; };

export function FlatView({ doc, g, stale, sel, onSelect, onParam, onPositions, onGrid, readOnly, lostIdx, marker = null, scaleLock = false }: {
  doc: BoxDoc; g: Generated; stale: boolean; sel: Selection; onSelect: (s: Selection) => void;
  /** scaleFrom = กล่องตอนเริ่มลาก → สเกลทั้งกล่องตามสัดส่วน (Shift+ลาก หรือเปิดล็อกสัดส่วน) */
  onParam: (k: string, v: number, scaleFrom?: BoxDoc) => void;
  scaleLock?: boolean;
  onPositions: (pos: number[]) => void;
  onGrid: (patch: { gridX?: number[]; gridZ?: number[] }) => void;
  readOnly: boolean;
  lostIdx: number[];
  marker?: FlatMarker;
}) {
  const t = useT();
  const [tab, setTab] = useState<"body" | "parts" | "top">("body");
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS_VIEW);
  const u = doc.displayUnit;
  const L = (n: number) => `${toDisplay(n, u)}`;

  const kit = isKit(doc.templateId);
  const isCross = doc.templateId === "cross-divider";
  const hasTop = !kit || doc.templateId === "grid-tray" || isCross;
  const crossLines = useMemo(() => (isCross ? crossDividerLines(doc) : null), [isCross, doc]);
  const tabs = [
    { k: "body" as const, th: doc.templateId === "drawer-box" ? "ปลอกนอก" : "ตัวกล่อง", en: doc.templateId === "drawer-box" ? "Sleeve" : "Body" },
    { k: "parts" as const, th: "ชิ้นอื่น", en: "Other parts" },
    ...(hasTop ? [{ k: "top" as const, th: "ผังช่อง (มุมบน)", en: kit ? "Grid plan (top)" : "Slot plan (top)" }] : []),
  ];
  useEffect(() => { if (tab === "top" && !hasTop) setTab("body"); }, [tab, hasTop]);
  // ชี้จุดจากรายการตรวจ: สลับไปแท็บที่มีชิ้นนั้น
  useEffect(() => { if (marker) setTab(marker.part === g.body.code ? "body" : "parts"); }, [marker, g.body.code]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-2 py-1.5">
        {tabs.map((x) => (
          <button key={x.k} type="button" onClick={() => setTab(x.k)} className={`rounded-md px-2.5 py-1 text-xs ${tab === x.k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{t(x.th, x.en)}</button>
        ))}
        {tab !== "top" && <div className="ml-auto flex flex-wrap items-center gap-1">
          {([["cut", t("ตัด", "Cut")], ["crease", t("พับ", "Crease")], ["glue", t("กาว", "Glue")], ["dims", t("มิติ", "Dims")], ["labels", t("ชื่อ", "Names")], ["flute", t("ลอน", "Flute")]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setLayers((l) => ({ ...l, [k]: !l[k] }))} aria-pressed={layers[k]}
              className={`rounded border px-1.5 py-0.5 text-[11px] ${layers[k] ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-400 line-through"}`}>{label}</button>
          ))}
        </div>}
      </div>
      {stale && <div className="flex items-center gap-1.5 bg-amber-50 px-3 py-1 text-[11px] text-amber-800"><Icon value="i:alert-triangle" /> {t("ภาพก่อนแก้ — ค่าที่กรอกยังผิด แก้ตามรายการข้อผิดพลาดด้านล่าง", "Showing the last valid design — fix the errors listed below")}</div>}
      <div className="relative min-h-0 flex-1">
        {tab === "body" && <PanZoom key="body" w={g.body.w} h={g.body.h} pad={30}>
          {(k) => <BodySvg part={g.body} geo={g.geo} g={g} doc={doc} layers={layers} sel={sel} onSelect={onSelect} onParam={readOnly || stale ? undefined : onParam} scaleLock={scaleLock} k={k} L={L} marker={marker} />}
        </PanZoom>}
        {tab === "parts" && <OtherParts g={g} doc={doc} layers={layers} sel={sel} onSelect={onSelect} L={L} marker={marker} />}
        {tab === "top" && hasTop && (kit
          ? <GridTopView doc={doc} readOnly={readOnly || stale} onGrid={onGrid} {...(crossLines ?? {})} />
          : <TopView doc={doc} g={g} readOnly={readOnly || stale} onPositions={onPositions} lostIdx={lostIdx} />)}
      </div>
      <div className="flex flex-wrap gap-3 border-t border-slate-100 px-3 py-1 text-[11px] text-slate-500">
        <span className="flex items-center gap-1"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="#cf392c" strokeWidth="2" /></svg>{t("ตัด", "Cut")}</span>
        <span className="flex items-center gap-1"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="#1164bb" strokeWidth="1.5" strokeDasharray="4 2" /></svg>{t("พับ", "Crease")}</span>
        {g.parts.some((p) => p.lines?.some((l) => l.kind === "perf")) && <span className="flex items-center gap-1"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="#c026d3" strokeWidth="1.5" strokeDasharray="4 2" /></svg>{t("ปรุ", "Perf")}</span>}
        {g.parts.some((p) => p.lines?.some((l) => l.kind === "half")) && <span className="flex items-center gap-1"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="#ea580c" strokeWidth="1.5" strokeDasharray="1 2" /></svg>{t("ตัดครึ่ง", "Half-cut")}</span>}
        <span className="flex items-center gap-1"><svg width="14" height="10"><rect width="14" height="10" fill="url(#bs-glue-legend)" stroke="#3b8a2a" strokeWidth="1" /><defs><pattern id="bs-glue-legend" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#d8efc9" /><line x1="0" y1="0" x2="0" y2="4" stroke="#3b8a2a" strokeWidth="1" /></pattern></defs></svg>{t("ปีกกาว", "Glue flap")}</span>
        {(() => { const lk = materialLook(doc.material, doc.parameters.t); return <span className="flex items-center gap-1" title={t("ลายผิววัสดุ (ภาพประกอบ ไม่ใช่สีพิมพ์จริง)", "Material look (illustration, not print colour)")}><span className="inline-block h-2.5 w-3.5 rounded-sm border" style={{ background: lk.flute ? `repeating-linear-gradient(90deg, ${lk.face} 0 3px, ${lk.line} 3px 4px)` : lk.face, borderColor: lk.line }} />{t(lk.th, lk.en)}</span>; })()}
        <span className="ml-auto">{t("หน่วย", "Unit")}: {u === "mm" ? t("มม.", "mm") : t("ซม.", "cm")} · {t("ลากพื้นว่าง = เลื่อน · ลูกกลิ้ง = ซูม", "Drag = pan · wheel = zoom")}</span>
      </div>
    </div>
  );
}

/** กรอบซูม/เลื่อน (ใช้ร่วมทุกแท็บ) — children รับค่าซูม k ไว้ปรับขนาดตัวหนังสือ */
export function PanZoom({ w, h, pad = 20, children }: { w: number; h: number; pad?: number; children: (k: number) => React.ReactNode }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 600, h: 400 });
  const [view, setView] = useState<View | null>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const fit = useCallback((): View => {
    const k = Math.min((box.w - 2 * pad) / Math.max(w, 1), (box.h - 2 * pad) / Math.max(h, 1));
    return { k: Math.max(k, 0.05), x: (box.w - w * k) / 2, y: (box.h - h * k) / 2 };
  }, [box, w, h, pad]);
  useEffect(() => {
    const el = host.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth || 600, h: el.clientHeight || 400 }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => { setView(null); }, [w, h]);
  const v = view ?? fit();
  const zoom = (f: number, cx = box.w / 2, cy = box.h / 2) => setView({ k: v.k * f, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
  useEffect(() => {
    const el = host.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); const f = e.deltaY < 0 ? 1.15 : 1 / 1.15; setView((cur) => { const c = cur ?? fit(); const cx = e.clientX - r.left, cy = e.clientY - r.top; return { k: c.k * f, x: cx - (cx - c.x) * f, y: cy - (cy - c.y) * f }; }); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fit]);
  return (
    <div ref={host} className="absolute inset-0 touch-none overflow-hidden bg-[#fbfaf7]"
      onPointerDown={(e) => { if ((e.target as Element).closest("[data-hit]")) return; drag.current = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; setView({ k: v.k, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }); }}
      onPointerUp={() => { drag.current = null; }}>
      <svg width={box.w} height={box.h} className="block select-none">
        <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`}>{children(v.k)}</g>
      </svg>
      <div className="absolute bottom-2 right-2 flex gap-1 rounded-lg border border-slate-200 bg-white/90 p-1 shadow-sm">
        <button type="button" onClick={() => zoom(1.25)} className="rounded px-1.5 py-0.5 hover:bg-slate-100" aria-label={t("ซูมเข้า", "Zoom in")}><Icon value="i:zoom-in" /></button>
        <button type="button" onClick={() => zoom(0.8)} className="rounded px-1.5 py-0.5 hover:bg-slate-100" aria-label={t("ซูมออก", "Zoom out")}><Icon value="i:zoom-out" /></button>
        <button type="button" onClick={() => setView(null)} className="rounded px-1.5 py-0.5 text-[11px] hover:bg-slate-100">{t("พอดีจอ", "Fit")}</button>
      </div>
    </div>
  );
}

/** ลายผิววัสดุบนแบบคลี่ (lib/box-texture) — ลูกฟูกเห็นแนวลอนจาง ๆ · กระดาษแข็งเห็นเม็ดเนื้อกระดาษ · หน่วย มม. ของแบบ */
function matFill(doc: BoxDoc): { look: MaterialLook; fill: string } {
  return { look: materialLook(doc.material, doc.parameters.t), fill: "url(#bs-mat)" };
}
function MatPattern({ look }: { look: MaterialLook }) {
  const p = look.pitch || 4;
  return <pattern id="bs-mat" width={p} height={p} patternUnits="userSpaceOnUse"><rect width={p} height={p} fill={look.face} />
    {look.flute ? <line x1={p / 2} y1="0" x2={p / 2} y2={p} stroke={look.line} strokeOpacity="0.45" strokeWidth={Math.max(0.3, p * 0.12)} />
      : <circle cx={p * 0.3} cy={p * 0.6} r="0.25" fill={look.line} fillOpacity="0.6" />}</pattern>;
}

function GlueDefs({ look }: { look?: MaterialLook }) {
  return <defs>{look && <MatPattern look={look} />}<pattern id="bs-glue" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#d8efc9" /><line x1="0" y1="0" x2="0" y2="6" stroke="#5aa845" strokeWidth="1.2" /></pattern>
    <marker id="bs-arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="#64748b" /></marker></defs>;
}

function Dim({ a, b, off, label, k, vertical }: { a: Pt; b: Pt; off: number; label: string; k: number; vertical?: boolean }) {
  const fs = Math.max(4, 11 / k);
  const [x1, y1] = vertical ? [a[0] + off, a[1]] : [a[0], a[1] + off];
  const [x2, y2] = vertical ? [b[0] + off, b[1]] : [b[0], b[1] + off];
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  return (
    <g pointerEvents="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#64748b" strokeWidth={0.7 / k} markerStart="url(#bs-arr)" markerEnd="url(#bs-arr)" />
      <line x1={a[0]} y1={a[1]} x2={x1} y2={y1} stroke="#cbd5e1" strokeWidth={0.5 / k} />
      <line x1={b[0]} y1={b[1]} x2={x2} y2={y2} stroke="#cbd5e1" strokeWidth={0.5 / k} />
      <text x={mx} y={my} dy={vertical ? 0 : -3 / k} fontSize={fs} textAnchor="middle" fill="#334155" paintOrder="stroke" stroke="#fbfaf7" strokeWidth={3 / k}
        transform={vertical ? `rotate(-90 ${mx} ${my})` : undefined}>{label}</text>
    </g>
  );
}

function BodySvg({ part, geo, g, doc, layers, sel, onSelect, onParam, scaleLock, k, L, marker }: {
  part: Part; geo: BodyGeo; g: Generated; doc: BoxDoc; layers: Layers; sel: Selection; onSelect: (s: Selection) => void;
  onParam?: (key: string, v: number, scaleFrom?: BoxDoc) => void; scaleLock?: boolean; k: number; L: (n: number) => string; marker: FlatMarker;
}) {
  const t = useT();
  const p = doc.parameters;
  const { x0, x1, y0, y1 } = geo;
  const kit = isKit(doc.templateId);
  const tpl = templateOf(doc.templateId);
  const fs = Math.max(4, 12 / k);
  const svgRef = useRef<SVGGElement>(null);
  const mat = matFill(doc);
  const handleDrag = (key: string, axis: "x" | "y", dir: 1 | -1) => (e: React.PointerEvent) => {
    if (!onParam) return;
    e.stopPropagation();
    const start = { cx: e.clientX, cy: e.clientY, v: paramOf(p, key) };
    const base = scaleLock || e.shiftKey ? doc : undefined;
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = ((axis === "x" ? ev.clientX - start.cx : ev.clientY - start.cy) / k) * dir;
      onParam(key, Math.max(1, Math.round(start.v + d)), base);
    };
    const up = () => { el.removeEventListener("pointermove", move as EventListener); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
  };
  const handle = (x: number, y: number, keyName: string, axis: "x" | "y", dir: 1 | -1) => (
    <g key={`h-${keyName}`} data-hit onPointerDown={handleDrag(keyName, axis, dir)} style={{ cursor: axis === "x" ? "ew-resize" : "ns-resize" }}>
      <circle cx={x} cy={y} r={7 / k} fill="#fff" stroke="#4f46e5" strokeWidth={1.6 / k} />
      <text x={x} y={y} dy={3.5 / k} fontSize={Math.max(3, 9 / k)} textAnchor="middle" fill="#4f46e5" pointerEvents="none">{keyName}</text>
      <title>{t(`ลากเพื่อแก้ ${keyName} · Shift+ลาก = สเกลทั้งกล่องตามสัดส่วน`, `Drag to change ${keyName} · Shift+drag = scale the whole box`)}</title>
    </g>
  );
  return (
    <g ref={svgRef}>
      <GlueDefs look={mat.look} />
      {part.panels.map((pn) => {
        const isFlap = pn.id.startsWith("flap");
        const on = sel.panel === pn.id;
        return <polygon key={pn.id} data-hit points={ptsAttr(pn.poly)} onClick={() => onSelect({ panel: on ? null : pn.id, crease: null })}
          fill={on ? "#c7d2fe" : isFlap && layers.glue ? "url(#bs-glue)" : mat.fill} fillOpacity={on ? 0.9 : 1} stroke="none" style={{ cursor: "pointer" }}>
          <title>{t(pn.th, pn.en)}</title>
        </polygon>;
      })}
      {layers.cut && <polygon points={ptsAttr(part.outline)} fill="none" stroke="#cf392c" strokeWidth={1.6 / k} strokeLinejoin="round" pointerEvents="none" />}
      {(part.holes ?? []).map((h, i) => <polygon key={`hole-${i}`} points={ptsAttr(h)} fill="#fbfaf7" stroke={layers.cut ? "#cf392c" : "#d6d3d1"} strokeWidth={1.6 / k} pointerEvents="none" />)}
      <PartLines part={part} k={k} />
      {marker && marker.part === part.code && marker.at && <MarkerDot at={marker.at} k={k} />}
      {layers.crease && part.creases.map((c) => {
        const on = sel.crease === c.id;
        return (
          <g key={c.id} data-hit onClick={() => onSelect({ crease: on ? null : c.id, panel: null })} style={{ cursor: "pointer" }}>
            <line x1={c.a[0]} y1={c.a[1]} x2={c.b[0]} y2={c.b[1]} stroke="transparent" strokeWidth={10 / k} />
            <line x1={c.a[0]} y1={c.a[1]} x2={c.b[0]} y2={c.b[1]} stroke={on ? "#7c3aed" : "#1164bb"} strokeWidth={(on ? 3 : 1.2) / k} strokeDasharray={`${6 / k} ${3 / k}`} />
          </g>
        );
      })}
      {layers.labels && part.panels.map((pn) => {
        const [cx, cy] = centroid(pn.poly);
        const flap = pn.id.startsWith("flap");
        return <text key={pn.id} x={cx} y={cy} fontSize={flap ? fs * 0.7 : fs} textAnchor="middle" fill="#57534e" pointerEvents="none"
          transform={flap ? `rotate(-90 ${cx} ${cy})` : undefined}>{t(pn.th, pn.en)}</text>;
      })}
      {layers.flute && <g pointerEvents="none"><line x1={(x0 + x1) / 2} y1={y0 + 20} x2={(x0 + x1) / 2} y2={y1 - 20} stroke="#94a3b8" strokeWidth={1.2 / k} markerStart="url(#bs-arr)" markerEnd="url(#bs-arr)" />
        <text x={(x0 + x1) / 2 + 6 / k} y={y0 + 34} fontSize={fs * 0.8} fill="#64748b">{t("ลอน", "flute")}</text></g>}
      {layers.dims && kit && tpl.dims?.(doc, g).map((d, i) => (
        <Dim key={`d${i}`} a={d.a} b={d.b} off={d.outer ? 22 / k + 6 + d.off : d.off} label={`${d.label ? d.label + " " : ""}${L(d.value)}`} k={k} vertical={d.vertical} />
      ))}
      {onParam && kit && tpl.handles?.(doc, g).map((h) => handle(h.at[0], h.at[1], h.key, h.axis, h.dir))}
      {layers.dims && !kit && <>
        <Dim a={[0, y1 + p.F]} b={[part.w, y1 + p.F]} off={22 / k + 6} label={`${L(part.w)}`} k={k} />
        <Dim a={[part.w, 0]} b={[part.w, part.h]} off={22 / k + 6} label={`${L(part.h)}`} k={k} vertical />
        <Dim a={[x0, y0]} b={[x1, y0]} off={14} label={`W ${L(p.W)}`} k={k} />
        <Dim a={[x1, y0]} b={[x1, y1]} off={-14} label={`D ${L(p.D)}`} k={k} vertical />
        <Dim a={[x0, 0]} b={[x0, y0]} off={-p.G - 10} label={`H ${L(p.H)}`} k={k} vertical />
        <Dim a={[x0, y1]} b={[x0, y1 + p.F]} off={-p.G - 10} label={`F ${L(p.F)}`} k={k} vertical />
        <Dim a={[0, y0]} b={[0, y0 + p.L]} off={-10} label={`L ${L(p.L)}`} k={k} vertical />
        <Dim a={[x1, y1 + p.F * 0.5]} b={[x1 + p.G, y1 + p.F * 0.5]} off={0} label={`G ${L(p.G)}`} k={k} />
      </>}
      {onParam && !kit && <>
        {handle(x1, (y0 + y1) / 2, "W", "x", 1)}
        {handle((x0 + x1) / 2, y1, "D", "y", 1)}
        {handle((x0 + x1) / 2 + 20, y1 + p.F, "F", "y", 1)}
        {handle((x0 + x1) / 2 + 20, 0, "H", "y", -1)}
      </>}
    </g>
  );
}

function OtherParts({ g, doc, layers, sel, onSelect, L, marker }: { g: Generated; doc: BoxDoc; layers: Layers; sel: Selection; onSelect: (s: Selection) => void; L: (n: number) => string; marker: FlatMarker }) {
  const t = useT();
  const others = g.parts.filter((p) => p.code !== "body");
  const lay = useMemo(() => layoutParts(others, () => 1, 40, 520), [others]);
  if (!others.length) return <div className="flex h-full items-center justify-center p-6 text-sm text-slate-400">{t("ไม่มีชิ้นอื่น (ปิดชิ้นเสริม/ฝา/แผ่นกั้นอยู่)", "No other parts (extras, lid and dividers are off)")}</div>;
  return (
    <PanZoom w={lay.w} h={lay.h + 30} pad={30}>
      {(k) => (
        <g>
          <GlueDefs look={matFill(doc).look} />
          {lay.placed.map((pl) => {
            const pt = pl.part;
            const on = sel.panel === pt.code || pt.panels.some((x) => x.id === sel.panel);
            const fs = Math.max(4, 11 / k);
            return (
              <g key={pt.code} transform={`translate(${pl.x} ${pl.y + 24})`}>
                <polygon data-hit points={ptsAttr(pt.outline)} fill={on ? "#c7d2fe" : pt.material ? "#f6ecdc" : "url(#bs-mat)"} onClick={() => onSelect({ panel: on ? null : pt.code, crease: null })} style={{ cursor: "pointer" }} />
                {layers.cut && <polygon points={ptsAttr(pt.outline)} fill="none" stroke={pt.material ? "#0e7490" : "#cf392c"} strokeWidth={1.4 / k} strokeDasharray={pt.material ? `${5 / k} ${2 / k}` : undefined} pointerEvents="none" />}
                {(pt.holes ?? []).map((h, i) => <polygon key={i} points={ptsAttr(h)} fill="#fbfaf7" stroke="#cf392c" strokeWidth={1.4 / k} pointerEvents="none" />)}
                {layers.crease && pt.creases.map((c) => <line key={c.id} x1={c.a[0]} y1={c.a[1]} x2={c.b[0]} y2={c.b[1]} stroke="#1164bb" strokeWidth={1.2 / k} strokeDasharray={`${6 / k} ${3 / k}`} pointerEvents="none" />)}
                <PartLines part={pt} k={k} />
                {marker && marker.part === pt.code && marker.at && <MarkerDot at={marker.at} k={k} />}
                {layers.labels && <text x={0} y={-8} fontSize={fs} fill="#334155" pointerEvents="none">{t(pt.th, pt.en)}{pt.material ? ` (${t(pt.material.th, pt.material.en)})` : ""} · ×{pt.perSet}{pt.used !== undefined ? ` (${t("ใช้", "use")} ${pt.used})` : ""}</text>}
                {layers.dims && <text x={pt.w} y={-8} fontSize={fs * 0.9} textAnchor="end" fill="#64748b" pointerEvents="none">{L(pt.w)} × {L(pt.h)}{pt.code === "divider" && g.divider?.approx ? ` (${t("ประมาณ", "approx.")})` : ""}</text>}
                {layers.flute && <text x={pt.w / 2} y={pt.h / 2} fontSize={fs * 0.8} textAnchor="middle" fill="#64748b" pointerEvents="none">{t("ลอน", "flute")}: {t(pt.flute.th, pt.flute.en)}</text>}
              </g>
            );
          })}
        </g>
      )}
    </PanZoom>
  );
}
