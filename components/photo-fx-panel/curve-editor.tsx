"use client";
/**
 * ตัวแก้เส้นโค้งแบบจุด (ส่วนหนึ่งของ PhotoFxPanel · รอบ 3 · เจ้าของเลือก 2026-12-14)
 *   - ช่อง RGB / แดง / เขียว / น้ำเงิน · ชุดเส้นสำเร็จรูป · กราฟแสงของรูปต้นฉบับเป็นพื้นหลัง
 *   - จับจุดลากได้ทุกจุด (รวมหัว-ท้าย) · คลิกบนเส้น = เพิ่มจุด · ดับเบิลคลิกจุด / ลากออกนอกกรอบ = ลบ
 *   - เลือกจุดแล้วพิมพ์ "เข้า / ออก" หรือกดลูกศร (Shift = 10) · นิ้วลากได้ หน้าไม่เลื่อนตาม
 *   ค่าที่ส่งออก = จุดของทุกช่อง (ช่องที่เป็นเส้นตรงตัดทิ้งที่ cleanFxFields)
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "@/components/i18n";
import { curveAt, type CurveChannel, type CurvePt } from "@/lib/photo-fx";

const COL: Record<CurveChannel, string> = { rgb: "#7c3aed", r: "#ef4444", g: "#16a34a", b: "#2563eb" };
const IDENT: CurvePt[] = [[0, 0], [255, 255]];
export type CurvePts = Partial<Record<CurveChannel, CurvePt[]>>;

/** ชุดเส้นสำเร็จรูป (ใช้กับช่องที่เลือก) */
const CURVE_PRESETS: { key: string; th: string; en: string; pts: CurvePt[] }[] = [
  { key: "con", th: "เพิ่มคอนทราสต์", en: "More contrast", pts: [[0, 0], [64, 44], [192, 212], [255, 255]] },
  { key: "fade", th: "ซีดแบบฟิล์ม", en: "Faded film", pts: [[0, 38], [128, 128], [255, 232]] },
  { key: "lift", th: "สว่างเงา", en: "Lift shadows", pts: [[0, 0], [60, 92], [255, 255]] },
  { key: "dark", th: "หม่นลง", en: "Darker mids", pts: [[0, 0], [128, 100], [255, 255]] },
];

export function CurveEditor({ value, onChange, hist }: {
  value: CurvePts;
  /** key = รวมการลากเป็นขั้นย้อนเดียว */
  onChange: (pts: CurvePts, key?: string) => void;
  /** กราฟแสง (จำนวนพิกเซลต่อช่อง) — ไม่มี = ไม่วาดพื้นหลัง */
  hist?: number[] | null;
}) {
  const t = useT();
  const [ch, setCh] = useState<CurveChannel>("rgb");
  const [sel, setSel] = useState<number>(-1);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<number>(-1);
  const pts = value[ch] && value[ch]!.length >= 2 ? value[ch]! : IDENT;
  const col = COL[ch];

  const write = (next: CurvePt[], key?: string) => onChange({ ...value, [ch]: next }, key);
  const toPt = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    const k = 280 / r.width;
    return [(e.clientX - r.left) * k - 12, 255 - ((e.clientY - r.top) * k - 12)];
  };
  const bounds = (arr: CurvePt[], i: number) => [i > 0 ? arr[i - 1][0] + 1 : 0, i < arr.length - 1 ? arr[i + 1][0] - 1 : 255] as const;
  const clampPt = (arr: CurvePt[], i: number, x: number, y: number): CurvePt => {
    const [lo, hi] = bounds(arr, i);
    return [Math.round(Math.max(lo, Math.min(hi, x))), Math.round(Math.max(0, Math.min(255, y)))];
  };

  const down = (e: PointerEvent<SVGSVGElement>) => {
    const [x, y] = toPt(e);
    let best = -1, bd = 22;
    pts.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } });
    if (best < 0) {
      // คลิกใกล้เส้น = เพิ่มจุด
      if (Math.abs(curveAt(pts, x) - y) > 40 || x <= 0 || x >= 255) return;
      const nq: CurvePt = [Math.round(x), Math.round(Math.max(0, Math.min(255, y)))];
      if (pts.some((q) => q[0] === nq[0])) return;
      const next = [...pts, nq].sort((a, b) => a[0] - b[0]);
      best = next.indexOf(nq);
      write(next, "fx-curve");
    }
    setSel(best);
    drag.current = best;
    svgRef.current?.setPointerCapture(e.pointerId);
    svgRef.current?.focus({ preventScroll: true });
    e.preventDefault();
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const i = drag.current;
    if (i < 0) return;
    const [x, y] = toPt(e);
    const end = i === 0 || i === pts.length - 1;
    if (!end && (y < -30 || y > 285 || x < -30 || x > 285)) {
      // ลากออกนอกกรอบ = ลบจุด
      drag.current = -1;
      setSel(-1);
      write(pts.filter((_, j) => j !== i), "fx-curve");
      return;
    }
    const next = pts.map((q, j) => (j === i ? clampPt(pts, i, x, y) : q));
    write(next, "fx-curve");
  };
  const up = () => { drag.current = -1; };
  const removeSel = () => {
    if (sel > 0 && sel < pts.length - 1) { write(pts.filter((_, j) => j !== sel)); setSel(-1); }
  };
  const key = (e: KeyboardEvent<SVGSVGElement>) => {
    if (sel < 0 || !pts[sel]) return;
    if (e.key === "Delete" || e.key === "Backspace") { removeSel(); e.preventDefault(); return; }
    const d = e.shiftKey ? 10 : 1;
    const q = pts[sel];
    const map: Record<string, [number, number]> = { ArrowUp: [0, d], ArrowDown: [0, -d], ArrowLeft: [-d, 0], ArrowRight: [d, 0] };
    const m = map[e.key];
    if (!m) return;
    e.preventDefault();
    write(pts.map((p, j) => (j === sel ? clampPt(pts, sel, q[0] + m[0], q[1] + m[1]) : p)), "fx-curve-key");
  };
  const setNum = (axis: 0 | 1, v: number) => {
    const q = pts[sel];
    if (!q || !Number.isFinite(v)) return;
    write(pts.map((p, j) => (j === sel ? clampPt(pts, sel, axis === 0 ? v : q[0], axis === 1 ? v : q[1]) : p)));
  };

  let path = "";
  for (let x = 0; x <= 255; x += 3) path += `${x ? "L" : "M"}${x} ${r1(255 - curveAt(pts, x))}`;
  path += `L255 ${r1(255 - curveAt(pts, 255))}`;
  const hmax = hist?.length ? Math.max(...hist) : 0;
  const q = pts[sel];
  const chName: Record<CurveChannel, [string, string]> = { rgb: ["RGB", "RGB"], r: ["แดง", "Red"], g: ["เขียว", "Green"], b: ["น้ำเงิน", "Blue"] };

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1">
        {(["rgb", "r", "g", "b"] as CurveChannel[]).map((c) => (
          <button key={c} type="button" onClick={() => { setCh(c); setSel(-1); }}
            className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] ${ch === c ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>
            {c !== "rgb" && <span className="h-2 w-2 rounded-full" style={{ background: COL[c] }} />}
            {t(...chName[c])}
            {c !== "rgb" && value[c] && <span className="h-1 w-1 rounded-full bg-violet-600" />}
          </button>
        ))}
      </div>
      <svg ref={svgRef} viewBox="-12 -12 280 280" tabIndex={0} role="application" aria-label={t("เส้นโค้ง — จับจุดลากเพื่อดัด", "Curve — drag points to bend")}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
        onDoubleClick={removeSel}
        className="mx-auto block aspect-square w-full max-w-[240px] cursor-crosshair select-none rounded outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
        style={{ touchAction: "none" }}>
        <rect x="0" y="0" width="255" height="255" fill="#f8fafc" stroke="#cbd5e1" />
        {hist && hmax > 0 && hist.map((v, i) => {
          const w = 256 / hist.length, h = (v / hmax) * 240;
          return <rect key={i} x={i * w} y={255 - h} width={Math.max(0.5, w - 0.5)} height={h} fill="#e2e8f0" />;
        })}
        {[64, 128, 192].map((g) => <g key={g}><line x1={g} y1="0" x2={g} y2="255" stroke="#e5e7eb" /><line x1="0" y1={g} x2="255" y2={g} stroke="#e5e7eb" /></g>)}
        <line x1="0" y1="255" x2="255" y2="0" stroke="#cbd5e1" strokeDasharray="4 4" />
        <path d={path} fill="none" stroke={col} strokeWidth="3" />
        {pts.map((p, i) => (
          <circle key={`${i}-${p[0]}`} cx={p[0]} cy={255 - p[1]} r="7" fill={i === sel ? col : "#fff"} stroke={col} strokeWidth="2.5" pointerEvents="none" />
        ))}
      </svg>
      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
        <span className="text-slate-400">{t("จุดที่เลือก", "Point")}</span>
        {t("เข้า", "In")}
        <input type="number" min={0} max={255} disabled={!q} value={q ? q[0] : ""} onChange={(e) => setNum(0, Number(e.target.value))} className="h-6 w-14 rounded border border-slate-200 px-1 text-[11px] disabled:bg-slate-50" />
        {t("ออก", "Out")}
        <input type="number" min={0} max={255} disabled={!q} value={q ? q[1] : ""} onChange={(e) => setNum(1, Number(e.target.value))} className="h-6 w-14 rounded border border-slate-200 px-1 text-[11px] disabled:bg-slate-50" />
      </div>
      <p className="text-[11px] leading-snug text-slate-500">
        {t("จับจุดลาก = ดัดเส้น · คลิกบนเส้น = เพิ่มจุด · ดับเบิลคลิกจุด / ลากออกนอกกรอบ = ลบ · เลือกจุดแล้วกดลูกศร = ขยับทีละ 1 (Shift = 10)",
          "Drag a point to bend · click the line to add · double-click or drag out to remove · arrow keys nudge by 1 (Shift = 10)")}
      </p>
      <div className="flex flex-wrap gap-1">
        {CURVE_PRESETS.map((p) => (
          <button key={p.key} type="button" onClick={() => { write(p.pts); setSel(-1); }} className="inline-flex h-6 items-center rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:border-violet-300">{t(p.th, p.en)}</button>
        ))}
        <button type="button" onClick={() => { write(IDENT); setSel(-1); }} className="inline-flex h-6 items-center rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-500 hover:border-violet-300">{t("รีเซ็ตเส้น", "Reset")}</button>
      </div>
    </div>
  );
}

const r1 = (n: number) => Math.round(n * 10) / 10;
