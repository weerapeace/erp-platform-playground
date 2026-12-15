"use client";
/**
 * ตัดต่อชิ้น (เฉพาะแผนนี้ · เจ้าของขอ 2026-12-15)
 *   ชิ้นยาวเกินผ้า/อยากต่อผ้า → แบ่งชิ้นเป็นหลายส่วนบนกระดานวาง · แบบตัดจริงไม่เปลี่ยน
 *   เส้นตั้ง/นอน · ลากเส้นแดง หรือพิมพ์ ซม. · ดูดเข้าเส้นพับ/เส้นใน · เผื่อเย็บต่อ · ตัดได้หลายจุด · รวมกลับได้
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { MAX_SPLIT_CUTS, pieceLocal, polyBoxOf, sizeLabel, splitPiece, suggestSplit, type LayPiece, type LaySplit } from "@/lib/fabric-lay";
import { flattenShape, polyD, type Pt } from "@/lib/pattern-shape";

const SEAMS = [0.5, 1, 1.5, 2];
const COLORS = ["#6366f1", "#f59e0b", "#10b981", "#ec4899", "#0ea5e9"];
const r1 = (n: number) => Math.round(n * 10) / 10;

export function SplitModal({ open, piece, current, W, H, onApply, onMerge, onClose }: {
  open: boolean; piece: LayPiece | null; current: LaySplit | null; W: number; H: number;
  onApply: (s: LaySplit) => void; onMerge: () => void; onClose: () => void;
}) {
  const t = useT();
  const sew = useMemo(() => (piece ? flattenShape(piece.shape) : []), [piece]);
  const box = useMemo(() => polyBoxOf(sew), [sew]);
  const [dir, setDir] = useState<"v" | "h">("v");
  const [at, setAt] = useState<number[]>([]);
  const [seam, setSeam] = useState(1);
  const [snap, setSnap] = useState(true);
  const [txt, setTxt] = useState<string[]>([]);
  useEffect(() => {
    if (!open || !piece) return;
    const s = current ?? suggestSplit(piece, W, H) ?? { dir: (box.w >= box.h ? "v" : "h") as "v" | "h", at: [r1((box.w >= box.h ? box.w : box.h) / 2)], seam: 1 };
    setDir(s.dir); setAt(s.at); setSeam(s.seam || 1); setTxt(s.at.map(String));
  }, [open, piece, current, W, H, box.w, box.h]);
  const len = dir === "v" ? box.w : box.h;
  const parts = useMemo(() => (piece && at.length ? splitPiece(piece, { dir, at, seam }) : []), [piece, dir, at, seam]);
  const ok = parts.length > 1;
  const fits = (p: LayPiece) => { const L = pieceLocal(p, true); return (L.w <= W && L.h <= H) || (L.w <= H && L.h <= W); };
  // จุดดูด: เส้นพับ/เส้นในที่ตั้งฉากกับแนวตัด
  const snaps = useMemo(() => {
    const ax = dir === "v" ? 0 : 1, o = dir === "v" ? box.x : box.y, out: number[] = [];
    for (const l of piece?.inner ?? []) for (let i = 0; i + 1 < l.length; i++) if (Math.abs(l[i][ax] - l[i + 1][ax]) < 0.05) out.push(r1(l[i][ax] - o));
    return [...new Set(out)].filter((v) => v > 0.5 && v < len - 0.5);
  }, [piece, dir, box, len]);
  const setOne = (i: number, v: number, fromDrag = false) => {
    let x = Math.max(1, Math.min(len - 1, v));
    if (fromDrag && snap) { const s = snaps.find((q) => Math.abs(q - x) < Math.max(1, len / 60)); if (s != null) x = s; }
    x = r1(x);
    setAt((a) => a.map((q, k) => (k === i ? x : q)));
    setTxt((a) => a.map((q, k) => (k === i ? String(x) : q)));
  };
  const evenly = (n: number) => { const a = Array.from({ length: n - 1 }, (_, i) => r1((len * (i + 1)) / n)); setAt(a); setTxt(a.map(String)); };
  const changeDir = (d: "v" | "h") => { if (d === dir) return; setDir(d); const L = d === "v" ? box.w : box.h; const a = [r1(L / 2)]; setAt(a); setTxt(a.map(String)); };

  // ── ลากเส้นตัด ──
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const pad = Math.max(box.w, box.h) * 0.06 + 2;
  const toShape = (e: React.PointerEvent): Pt | null => {
    const sv = svgRef.current, m = sv?.getScreenCTM(); if (!sv || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const onMove = (e: React.PointerEvent) => {
    if (drag.current == null) return;
    const q = toShape(e); if (!q) return;
    setOne(drag.current, dir === "v" ? q[0] - box.x : q[1] - box.y, true);
  };
  const sw = Math.max(box.w, box.h) / 300;

  if (!piece) return null;
  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={`${t("ตัดต่อชิ้น", "Split piece to join")} · ${piece.name}`}
      description={t("แบ่งไว้วางบนผ้าเฉพาะแผนนี้ — แบบตัดจริงไม่เปลี่ยน · ใบตัดผ้าบอกว่าต้องเย็บต่อส่วนไหนกับส่วนไหน", "Only for placing in this plan — the real pattern is unchanged · the cut sheet shows which parts to sew together")}
      footer={<div className="flex w-full flex-wrap items-center gap-2">
        {current && <button type="button" onClick={onMerge} className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50">{t("รวมกลับเป็นชิ้นเดียว", "Merge back into one piece")}</button>}
        <span className="flex-1" />
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!ok} onClick={() => onApply({ dir, at: [...at].sort((a, b) => a - b), seam })} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">
          {t(`ตัดเป็น ${parts.length || 1} ส่วน`, `Split into ${parts.length || 1} parts`)}</button>
      </div>}>
      <div className="flex flex-col gap-3 md:flex-row">
        <div className="min-w-0 flex-1 rounded-lg bg-slate-800 p-2">
          <svg ref={svgRef} viewBox={`${box.x - pad} ${box.y - pad} ${box.w + pad * 2} ${box.h + pad * 2}`} className="max-h-[52vh] w-full touch-none select-none"
            onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
            {parts.length > 1 ? parts.map((p, i) => <path key={p.id} d={polyD(flattenShape(p.shape))} fill={COLORS[i % COLORS.length]} fillOpacity={0.35} stroke={COLORS[i % COLORS.length]} strokeWidth={sw * 2} />)
              : <path d={polyD(sew)} fill="#94a3b8" fillOpacity={0.3} stroke="#e2e8f0" strokeWidth={sw * 2} />}
            {(piece.inner ?? []).map((l, i) => <polyline key={i} points={l.map((q) => q.join(",")).join(" ")} fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={sw} strokeDasharray={`${sw * 5} ${sw * 3}`} />)}
            {at.map((v, i) => {
              const c = (dir === "v" ? box.x : box.y) + v;
              const [x1, y1, x2, y2] = dir === "v" ? [c, box.y - pad * 0.6, c, box.y + box.h + pad * 0.6] : [box.x - pad * 0.6, c, box.x + box.w + pad * 0.6, c];
              return <g key={i} style={{ cursor: dir === "v" ? "ew-resize" : "ns-resize" }} onPointerDown={(e) => { drag.current = i; (e.target as Element).setPointerCapture?.(e.pointerId); }}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={sw * 18} />
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ef4444" strokeWidth={sw * 3} strokeDasharray={`${sw * 8} ${sw * 5}`} />
              </g>;
            })}
          </svg>
          <div className="mt-1 text-center text-[11px] text-slate-300">{t("ลากเส้นแดงเพื่อเลื่อนจุดตัด", "Drag the red line to move the cut")}</div>
        </div>
        <div className="flex w-full shrink-0 flex-col gap-2.5 text-sm md:w-64">
          <div className="flex items-center gap-1.5">
            <span className="w-16 text-xs text-slate-500">{t("แนวตัด", "Cut line")}</span>
            {(["v", "h"] as const).map((d) => <button key={d} type="button" onClick={() => changeDir(d)} className={`h-8 flex-1 rounded-md border text-xs ${dir === d ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-700" : "border-slate-300 bg-white"}`}>{d === "v" ? t("ตั้ง (ซ้าย|ขวา)", "Vertical") : t("นอน (บน/ล่าง)", "Horizontal")}</button>)}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-slate-500">{t(`จุดตัด (ซม. จาก${dir === "v" ? "ขอบซ้าย" : "ขอบบน"} · ชิ้นยาว ${r1(len)})`, `Cut at (cm from the ${dir === "v" ? "left" : "top"} · length ${r1(len)})`)}</span>
            {at.map((v, i) => (
              <div key={i} className="flex items-center gap-1">
                <input inputMode="decimal" value={txt[i] ?? String(v)} onChange={(e) => setTxt((a) => a.map((q, k) => (k === i ? e.target.value : q)))}
                  onBlur={() => { const n = Number(txt[i]); if (Number.isFinite(n)) setOne(i, n); else setTxt((a) => a.map((q, k) => (k === i ? String(v) : q))); }}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} aria-label={t(`จุดตัดที่ ${i + 1}`, `Cut ${i + 1}`)} className="h-8 w-20 rounded-md border border-slate-300 px-2 text-right" />
                <span className="text-xs text-slate-500">{t("ซม.", "cm")}</span>
                {at.length > 1 && <button type="button" onClick={() => { setAt((a) => a.filter((_, k) => k !== i)); setTxt((a) => a.filter((_, k) => k !== i)); }} aria-label={t("ลบจุดตัดนี้", "Remove this cut")} className="ml-auto h-7 w-7 rounded text-slate-400 hover:bg-red-50 hover:text-red-600">×</button>}
              </div>
            ))}
            <div className="flex flex-wrap gap-1">
              {at.length < MAX_SPLIT_CUTS && <button type="button" onClick={() => evenly(at.length + 2)} className="h-7 rounded-md border border-slate-300 px-2 text-xs hover:bg-slate-50">{t("+ เพิ่มจุดตัด", "+ Add a cut")}</button>}
              <button type="button" onClick={() => evenly(at.length + 1)} className="h-7 rounded-md border border-slate-300 px-2 text-xs hover:bg-slate-50">{t("แบ่งเท่ากัน", "Even parts")}</button>
            </div>
          </div>
          {snaps.length > 0 && <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />{t("ลากแล้วดูดเข้าเส้นพับ/เส้นใน", "Snap to fold/inner lines when dragging")}</label>}
          <label className="flex items-center gap-1.5 text-xs text-slate-600">{t("เผื่อเย็บต่อ", "Joining seam")}
            <select value={seam} onChange={(e) => setSeam(Number(e.target.value))} className="h-8 rounded-md border border-slate-300 px-1">{SEAMS.map((s) => <option key={s} value={s}>{s}</option>)}</select>{t("ซม./ฝั่ง", "cm each side")}</label>
          <div className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
            {parts.length > 1 ? parts.map((p, i) => {
              const L = pieceLocal(p, true), f = fits(p);
              return <div key={p.id} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                <span>{t(`ส่วน ${i + 1}`, `Part ${i + 1}`)}</span><b className="ml-auto">{sizeLabel(L.w, L.h)}</b>
                <span className={f ? "text-green-700" : "text-red-600"}>{f ? "✓" : t("เกินผ้า", "too big")}</span></div>;
            }) : <span className="text-slate-500">{t("จุดตัดต้องอยู่ในชิ้น", "Put the cut inside the piece")}</span>}
          </div>
        </div>
      </div>
    </ERPModal>
  );
}
