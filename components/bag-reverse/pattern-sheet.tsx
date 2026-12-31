"use client";
/** ฝั่งแพทเทิร์นของงานแกะ: ชิ้นที่เกี่ยวกับสิ่งที่เลือก เส้นตัด เส้นเย็บ เลขตะเข็บ และจุดดัด */
import { isBought } from "@/lib/bag-reverse-library";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { clamp, f1, lineLen, type BagModel, type BagSeam, type Handle, type PartId, type PieceDraw, type PieceId } from "@/lib/bag-reverse";
import { addonMarks, isAddon } from "@/lib/bag-reverse-addons";
import type { Pt } from "@/lib/pattern-shape";

export const HANDLE = "#2b8fd0", ACTIVE = "#ff7a1a", PIN = "#b42335";
const bounds = (p: PieceDraw) => { const x = p.cut.map((q) => q[0]), y = p.cut.map((q) => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
/** จุดที่ระยะ f (0-1) ของความยาวเส้น — เลขตะเข็บของคนละตะเข็บจึงไม่ทับกันแม้ใช้ขอบเดียวกัน */
export function alongLine(l: Pt[], f: number): Pt {
  let left = lineLen(l) * clamp(f, 0, 1);
  for (let i = 1; i < l.length; i++) { const d = lineLen([l[i - 1], l[i]]); if (d >= left && d > 0) { const k = left / d; return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k]; } left -= d; }
  return l[l.length - 1];
}
/** ตำแหน่งเลขของตะเข็บที่ n */
export const pinAt = (n: number) => 0.12 + ((n * 0.17) % 0.7);
/** ชิ้นที่จุดลากอยู่ */
export const gripPiece = (sel: PartId, h: Handle): PieceId => h.on ?? (sel === "TR" || isAddon(sel) ? "F" : sel);
/** จุดบนจอ → จุดบนชิ้น (ซม.) ที่แพทเทิร์นของชิ้นนั้น */
export function sheetPoint(g: Element, x: number, y: number): Pt | null {
  const svg = (g as SVGElement).ownerSVGElement, v = g.getAttribute("data-map")?.split(",").map(Number); if (!svg || !v) return null;
  const r = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.width / r.width; return [((x - r.left) * k - v[0]) / v[4] + v[2], v[3] - ((y - r.top) * k - v[1])];
}
/** ความกว้างข้อความโดยประมาณ (สระบน/ล่างของไทยไม่กินที่) */
const glyphs = (s: string) => s.replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, "").length;

export function PatternSheet({ m, sel, seam, sewing, canEdit, onPick, onSeam, onGrab }: {
  m: BagModel; sel: PartId | null; seam: BagSeam | null; sewing: boolean; canEdit: boolean;
  onPick: (id: PartId) => void; onSeam: (key: string) => void; onGrab: (e: PointerEvent, k: string, pxPerCm: number) => void;
}) {
  const t = useT(), box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(520);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setWidth(Math.max(280, el.clientWidth))); ro.observe(el); return () => ro.disconnect(); }, []);
  const st = m.get(), seams = m.seams();
  let ids = m.ids().filter((i) => !isBought(m.get().hw, i)), VW = 56;
  if (seam) ids = ids.filter((i) => seam.edges[i]);
  else if (isAddon(sel)) ids = m.handles(sel).slice(0, 1).map((h) => h.on!);
  else if (sel === "TR") ids = (["F", "FI"] as PieceId[]).filter(m.shown);
  else if (sel) { const mates = new Set(seams.filter((s) => s.edges[sel as PieceId]).flatMap((s) => Object.keys(s.edges))); ids = [sel as PieceId, ...ids.filter((i) => i !== sel && mates.has(i))]; }
  const list = ids.map((i) => m.piece(i));
  const onSheet = addonMarks(m); if (list.length && sel && !seam) { const b = bounds(list[0]); VW = clamp((b[2] - b[0]) * 1.35, 24, 56); }
  else if (seam) VW = Math.min(56, Math.max(34, ...list.map((p) => Math.min(56, p.w + 4))));
  if (width < 430) VW = Math.min(VW, 44);
  const px = width / VW, fs = Math.max(0.6, 13 / px), pin = Math.min(1.6, 12 / px), out: ReactNode[] = [];
  let x = 0.4, y = 0.4, rowH = 0;
  const press = (f: () => void) => ({ role: "button" as const, tabIndex: 0, onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); f(); }, onKeyDown: (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); f(); } } });
  for (const p of list) {
    const b = bounds(p), cw = b[2] - b[0], ch = b[3] - b[1], k = Math.min(1, (VW - 0.8) / cw), id = p.id, main = !seam && (sel === id || (isAddon(sel) && list.length === 1)), note = t(...p.allow), full = (main || !!seam) && ch > 5, bw = Math.max(cw * k, fs * 7.5, full ? glyphs(note) * fs * 0.55 : 0);
    if (x + bw > VW && x > 1) { x = 0.4; y += rowH + fs * 1.2; rowH = 0; }
    const x0 = x, top = y + fs * 2.9, PX = (v: number) => x0 + (v - b[0]) * k, PY = (v: number) => top + b[3] - v, d = (a: Pt[]) => a.map((q, i) => `${i ? "L" : "M"}${PX(q[0]).toFixed(2)} ${PY(q[1]).toFixed(2)}`).join(""), c = st.col;
    const fill = m.isLin(id) ? "url(#bagrev-lining)" : id === "BN" ? c.bind : c.body;
    out.push(
      <g key={id} data-part={id} data-map={[x0, top, b[0], b[3], k].join(",")} {...press(() => onPick(id))} aria-label={t(...m.name(id))} aria-pressed={main} className="cursor-pointer outline-none focus-visible:opacity-80">
        <text data-piece={id} x={x0} y={y + fs} fontSize={fs} fontWeight={600} className="fill-slate-800">{t(...m.name(id))}</text>
        <text x={x0} y={y + fs * 2.2} fontSize={fs * 0.93} className="fill-slate-500">{t("ตัด", "Cut")} {f1(cw)}×{f1(ch)}{m.count(id) > 1 ? ` ×${m.count(id)}` : ""}</text>
        <path d={`${d(p.cut)}Z`} fill="#fff" stroke={main ? HANDLE : "#334155"} strokeWidth={(main ? 2.6 : 1.2) / px} />
        <path d={`${d(p.cut)}Z`} fill={fill} fillOpacity={m.isLin(id) ? 1 : id === "BN" ? 0.6 : 0.16} />
        <path d={d(p.sew)} fill="none" stroke="#334155" strokeWidth={1 / px} strokeDasharray={`${5 / px} ${3 / px}`} />
        {ch > 7 && id !== "PB" && !/^[QW]/.test(id) && (() => { const gx = PX(-(p.plate ? Math.min(p.plate.wt, p.plate.wb) : p.w) / 2 + 0.9), g1 = PY(p.h * 0.3), g2 = PY(p.h * 0.62); return <path d={`M${gx} ${g1}V${g2}M${gx - 0.35} ${g2 + 0.6}L${gx} ${g2}L${gx + 0.35} ${g2 + 0.6}`} fill="none" stroke="#64748b" strokeWidth={1 / px} />; })()}
        {m.marks(id).map((q, i) => (q.as === "line" ? <path key={i} d={d(q.pts)} fill="none" stroke="#334155" strokeWidth={1.4 / px} strokeDasharray={`${2 / px} ${2 / px}`} /> : <path key={i} d={d(q.pts)} fill={q.as === "zip" ? c.zip : q.as === "label" ? c.label : "#64748b"} fillOpacity={q.as === "zip" ? 0.45 : q.as === "label" ? 0.75 : 0.5} stroke={q.as === "zip" ? "#334155" : "none"} strokeWidth={1 / px} />))}
        {id === "F" && m.shape === "wallet" && <path d={`M${PX(0)} ${PY(0)}V${PY(p.h)}`} stroke="#64748b" strokeWidth={1 / px} strokeDasharray={`${7 / px} ${3 / px} ${1.5 / px} ${3 / px}`} />}
        {onSheet.filter((q) => q.on === id).map((q) => <g key={q.id} data-part={q.id} data-map={[x0, top, b[0], b[3], k].join(",")} {...press(() => onPick(q.id))} aria-label={t(...m.name(q.id))} aria-pressed={sel === q.id}><title>{t(...m.name(q.id))}</title><path d={`${d(q.box)}Z`} fill="transparent" stroke={sel === q.id ? ACTIVE : "#64748b"} strokeWidth={(sel === q.id ? 2.4 : 1) / px} /></g>)}
        {full && <text x={x0} y={PY(b[1]) + fs * 1.5} fontSize={fs * 0.93} className="fill-slate-600">{note}</text>}
      </g>,
    );
    const marks = seam ? [seam] : sewing ? seams : [];
    for (const s of marks) {
      const e = s.edges[id]; if (!e) continue;
      const n = seams.findIndex((q) => q.key === s.key) + 1, ls = m.edge(id, e), l = ls[0], q = alongLine(l, pinAt(n));
      out.push(
        <g key={`${id}-${s.key}`} data-seam-at={s.key} {...press(() => onSeam(s.key))} aria-label={`${t("ตะเข็บ", "Seam")} ${n} ${t(...s.title)}`} className="cursor-pointer outline-none">
          {seam && ls.map((a, i) => <path key={i} d={d(a)} fill="none" stroke={ACTIVE} strokeWidth={5 / px} strokeLinejoin="round" />)}
          <circle data-pin={s.key} cx={PX(q[0])} cy={PY(q[1])} r={pin} fill={seam ? PIN : "#fff"} stroke={PIN} strokeWidth={1 / px} />
          <text x={PX(q[0])} y={PY(q[1]) + pin * 0.4} textAnchor="middle" fontSize={pin * 1.15} fill={seam ? "#fff" : PIN}>{n}</text>
        </g>,
      );
    }
    if (canEdit && !seam && !sewing && sel) for (const h of m.handles(sel)) if (gripPiece(sel, h) === id) out.push(
      <g key={`h-${h.k}`} data-grab={h.k} className="cursor-move" style={{ touchAction: "none" }} onPointerDown={(e) => onGrab(e, h.k, px)}>
        <title>{t(`ดึง${h.name[0]}`, `Drag ${h.name[1].toLowerCase()}`)}</title>
        <circle cx={PX(h.p[0])} cy={PY(h.p[1])} r={20 / px} fill="transparent" /><circle cx={PX(h.p[0])} cy={PY(h.p[1])} r={9 / px} fill="#fff" stroke={HANDLE} strokeWidth={3 / px} />
      </g>,
    );
    x += bw + fs * 1.2; rowH = Math.max(rowH, ch + fs * (full ? 4.4 : 3));
  }
  const VH = y + rowH + 1, dark = st.col.lining;
  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${VW} ${VH}`} style={{ aspectRatio: `${VW}/${VH}` }} className="block w-full select-none">
        <defs><pattern id="bagrev-lining" width="1.3" height="1.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.3" height="1.3" fill={dark} fillOpacity={0.3} /><rect width=".5" height="1.3" fill={dark} fillOpacity={0.7} /></pattern></defs>
        {out}
      </svg>
    </div>
  );
}
