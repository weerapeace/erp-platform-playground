"use client";
/**
 * ✂️ มุมมอง "ขนาดจริง" ของแบบตัด (เจ้าของขอ 2026-12-10) — ทุกชิ้นสเกลเดียวกันเหมือนในไฟล์แพทเทิร์น
 *   ตาราง 5 ซม. + เลขไม้บรรทัดทุก 10 ซม. · เส้นทึบ = ขนาดสำเร็จ · เส้นประ = เส้นตัด (บวกเผื่อเย็บ) · รูเจาะ · เส้นใน (แดง)
 *   พื้นที่งาน = ของกลาง WorkStage (2026-12-14): ภาพอยู่กับที่ · Ctrl+ลูกกลิ้ง/ถ่างนิ้ว ซูม · Space ค้าง/ปุ่มกลางเมาส์ ลากเลื่อน · แผนที่ย่อ
 *     · Ctrl+1 / ปุ่ม 1:1 = ขนาดจริงบนจอ (หน่วยภาพ = ซม. → 96/2.54 px ต่อ ซม.) · จำระดับซูมต่อคน ("fabric-lay-scale")
 *   ชิ้นที่นำเข้าจากไฟล์ (มี piece.at) วางตามตำแหน่งในไฟล์ · ชิ้นอื่นเรียงต่อด้านล่างอัตโนมัติ
 *   กดชิ้น = แผงแก้ ชื่อ · ขนาด · จำนวน · วาง/ไม่วาง · หมุน 90°/พลิก · ลากมุมขวาล่าง = ยืดขนาด (ทีละ 0.1 ซม.) — ทุกการแก้ผ่าน onPatch ของหน้า (ย้อนกลับได้)
 * ใช้ที่: components/fabric-lay/pattern-editor (ปุ่มสลับ ตาราง | ภาพรวม | ขนาดจริง)
 */
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ToggleSwitch } from "@/components/toggle-switch";
import { WorkStage, useWorkStage } from "@/components/work-stage";
import { MAX_COUNT, layoutPieces, partLabel, resizePieceTo, turnPiece, type LayPiece } from "@/lib/fabric-lay";
import { polyD, shapeBox, type Pt } from "@/lib/pattern-shape";

const r1 = (n: number) => Math.round(n * 10) / 10;
/** px บนจอต่อ 1 ซม. ตอน "ขนาดจริง" (96 px ต่อนิ้ว) */
const PX_PER_CM = 96 / 2.54;

export function PieceScaleView({ pieces, codes, letters, ro, onPatch }: {
  pieces: LayPiece[]; codes: Map<string, string>; letters: Map<string, string>; ro: boolean;
  onPatch: (pid: string, patch: Partial<LayPiece>) => void;
}) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ pid: string; sx: number; sy: number; w0: number; h0: number; w: number; h: number } | null>(null);
  const { laid, W, H } = useMemo(() => layoutPieces(pieces), [pieces]);
  const sel = pieces.find((p) => p.id === selId) ?? null;
  const pad = 6, vbW = W + pad * 2, vbH = H + pad * 2 + 4;
  const sw = Math.max(vbW, vbH) / 700;
  const vb = `${-pad} ${-pad - 4} ${vbW} ${vbH}`;
  const ws = useWorkStage({ prefKey: "fabric-lay-scale", content: { w: vbW, h: vbH }, pad: 12, realScale: PX_PER_CM });

  const toWorld = (cx: number, cy: number): Pt => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const startResize = (e: RPointerEvent, p: LayPiece) => {
    if (ro) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const b = shapeBox(p.shape), [x, y] = toWorld(e.clientX, e.clientY);
    setDrag({ pid: p.id, sx: x, sy: y, w0: b.w, h0: b.h, w: b.w, h: b.h });
  };
  const moveResize = (e: RPointerEvent) => {
    if (!drag) return;
    const [x, y] = toWorld(e.clientX, e.clientY);
    setDrag({ ...drag, w: Math.max(0.5, r1(drag.w0 + x - drag.sx)), h: Math.max(0.5, r1(drag.h0 + y - drag.sy)) });
  };
  const endResize = () => {
    if (!drag) return;
    const p = pieces.find((q) => q.id === drag.pid);
    const r = p ? resizePieceTo(p, drag.w, drag.h) : null;
    if (r) onPatch(drag.pid, r);
    setDrag(null);
  };

  // เลขไม้บรรทัดทุก 10 ซม.
  const ticksX = Array.from({ length: Math.floor(W / 10) + 1 }, (_, i) => i * 10);
  const ticksY = Array.from({ length: Math.floor(H / 10) + 1 }, (_, i) => i * 10);
  const fs = Math.max(1.2, Math.min(3, Math.max(vbW, vbH) / 70));

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_240px]">
      <div className="relative">
        <WorkStage ws={ws} className="h-[56vh] rounded-xl border border-slate-200 lg:h-[64vh]" viewportClassName="bg-white"
          // กดพื้นว่างรอบภาพ = ยกเลิกเลือก (เหมือนกดพื้นตาราง)
          viewportProps={{ onPointerDown: (e) => { if (e.button === 0 && !(e.target as Element).closest("svg")) setSelId(null); } }}
          minimap={(
            <svg viewBox={vb} preserveAspectRatio="none" className="block h-full w-full">
              <rect x={0} y={0} width={W} height={H} fill="#f1f5f9" />
              {laid.map(({ p, ox, oy, L }) => <path key={p.id} d={polyD(L.sew)} transform={`translate(${ox} ${oy})`} fill="#c7d2fe" stroke="#4f46e5" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            </svg>
          )}>
          <svg ref={svgRef} viewBox={vb} width={vbW * ws.scale} height={vbH * ws.scale} style={{ touchAction: "pan-x pan-y pinch-zoom" }}
            className="block select-none" onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={() => setDrag(null)}
            onClick={(e) => { if (e.target === e.currentTarget) setSelId(null); }} role="img" aria-label={t("ชิ้นแบบตัดตามขนาดจริง", "Pattern pieces at real size")}>
            <defs>
              <pattern id="fl-grid5" width={5} height={5} patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="#e2e8f0" strokeWidth={sw * 0.8} /></pattern>
              <pattern id="fl-grid10" width={10} height={10} patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#cbd5e1" strokeWidth={sw} /></pattern>
            </defs>
            <rect x={0} y={0} width={W} height={H} fill="url(#fl-grid5)" pointerEvents="none" />
            <rect x={0} y={0} width={W} height={H} fill="url(#fl-grid10)" pointerEvents="none" />
            {ticksX.map((v) => <text key={`x${v}`} x={v} y={-1.2} fontSize={fs} textAnchor="middle" fill="#94a3b8" pointerEvents="none">{v}</text>)}
            {ticksY.map((v) => v > 0 && <text key={`y${v}`} x={-1.2} y={v} fontSize={fs} textAnchor="end" dominantBaseline="central" fill="#94a3b8" pointerEvents="none">{v}</text>)}
            <text x={W} y={-1.2 - fs} fontSize={fs} textAnchor="end" fill="#94a3b8" pointerEvents="none">{t("ซม.", "cm")}</text>
            {laid.map(({ p, ox, oy, L, sew }) => {
              const forced = p.fill?.kind === "plain" || p.fill?.kind === "group", lay = !forced && !p.skip, on = p.id === selId;
              const b = shapeBox(p.shape);
              const dw = drag?.pid === p.id ? drag : null;
              const sx = dw ? dw.w / b.w : 1, sy = dw ? dw.h / b.h : 1;
              // ระหว่างลากยืด: ย่อ/ขยายรอบมุมซ้ายบนของเส้นเย็บ
              const tf = dw ? `translate(${ox + sew.x} ${oy + sew.y}) scale(${sx} ${sy}) translate(${-sew.x} ${-sew.y})` : `translate(${ox} ${oy})`;
              const col = lay ? "#4f46e5" : "#94a3b8";
              const cx = ox + sew.x + (sew.w * sx) / 2, cy = oy + sew.y + (sew.h * sy) / 2;
              const lf = Math.max(fs, Math.min(sew.w, sew.h) * 0.3);
              return (
                <g key={p.id} opacity={lay ? 1 : 0.45} className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setSelId(p.id); }}>
                  <g transform={tf}>
                    {p.allow > 0 && <path d={polyD(L.cut)} fill="none" stroke="#94a3b8" strokeWidth={sw} strokeDasharray={`${sw * 4} ${sw * 3}`} vectorEffect="non-scaling-stroke" />}
                    <path d={polyD(L.sew) + L.holes.map((h) => polyD(h)).join("")} fillRule="evenodd" fill={on ? "#c7d2fe" : "#eef2ff"} stroke={col} strokeWidth={on ? 2.2 : 1.3} vectorEffect="non-scaling-stroke" />
                    {L.inner.map((ln, i) => <polyline key={i} points={ln.map((q) => q.join(",")).join(" ")} fill="none" stroke="#dc2626" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                  </g>
                  {Math.min(sew.w * sx, sew.h * sy) > lf * 1.2 && <text x={cx} y={cy} fontSize={Math.min(lf, Math.max(vbW, vbH) / 25)} textAnchor="middle" dominantBaseline="central" fill="#3730a3" fontWeight={700} pointerEvents="none">{letters.get(p.id) ?? ""}</text>}
                  <text x={cx} y={oy + sew.y + sew.h * sy + fs * 1.1} fontSize={fs} textAnchor="middle" fill={dw ? "#b45309" : "#475569"} fontWeight={dw ? 700 : 400} pointerEvents="none">
                    {r1(dw ? dw.w : b.w)}×{r1(dw ? dw.h : b.h)}
                  </text>
                  {on && !ro && (
                    <rect x={ox + sew.x + sew.w * sx - fs * 0.6} y={oy + sew.y + sew.h * sy - fs * 0.6} width={fs * 1.2} height={fs * 1.2} rx={fs * 0.2}
                      fill="#ffffff" stroke="#4f46e5" strokeWidth={sw * 1.5} className="cursor-nwse-resize" onPointerDown={(e) => startResize(e, p)} onClick={(e) => e.stopPropagation()}>
                      <title>{t("ลากเพื่อยืดขนาด", "Drag to resize")}</title>
                    </rect>
                  )}
                </g>
              );
            })}
          </svg>
        </WorkStage>
        <p className="mt-1 text-[11px] text-slate-500">
          {t("ตารางเล็ก 5 ซม. · ใหญ่ 10 ซม. · เส้นทึบ = ขนาดสำเร็จ · เส้นประ = เส้นตัด · แดง = เส้นใน · กดชิ้นเพื่อแก้", "Small grid 5 cm · large 10 cm · solid = finished size · dashed = cutting line · red = inner lines · click a piece to edit")}
          {!ro ? t(" · ลากมุมขวาล่าง = ยืด", " · drag the bottom-right corner to resize") : ""}
          {t(" · Ctrl+ลูกกลิ้ง = ซูม · Space ค้าง/ปุ่มกลางเมาส์ = ลากเลื่อน · Ctrl+1 = ขนาดจริงบนจอ", " · Ctrl+wheel = zoom · hold Space / middle mouse = pan · Ctrl+1 = real size on screen")}
        </p>
      </div>
      <PiecePanel key={sel ? `${sel.id}:${shapeBox(sel.shape).w}x${shapeBox(sel.shape).h}` : "none"} p={sel} code={sel ? codes.get(sel.id) ?? "" : ""} letter={sel ? letters.get(sel.id) ?? "" : ""} ro={ro} onPatch={(patch) => sel && onPatch(sel.id, patch)} onClose={() => setSelId(null)} />
    </div>
  );
}

/** แผงแก้ชิ้นที่เลือก — พิมพ์แล้วกด Enter / ออกจากช่อง = บันทึกลงแบบตัด (ยังไม่เซฟจนกดบันทึกของหน้า) */
function PiecePanel({ p, code, letter, ro, onPatch, onClose }: { p: LayPiece | null; code: string; letter: string; ro: boolean; onPatch: (patch: Partial<LayPiece>) => void; onClose: () => void }) {
  const t = useT();
  const b = p ? shapeBox(p.shape) : null;
  const [name, setName] = useState(p?.name ?? "");
  const [w, setW] = useState(b ? String(r1(b.w)) : ""), [h, setH] = useState(b ? String(r1(b.h)) : "");
  const [count, setCount] = useState(String(p?.count ?? 1));
  if (!p || !b) return <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">{t("กดที่ชิ้นบนภาพเพื่อแก้ขนาด / ชื่อ / จำนวน", "Click a piece on the picture to edit its size / name / quantity")}</div>;
  const forced = p.fill?.kind === "plain" || p.fill?.kind === "group", lay = !forced && !p.skip;
  const commitSize = () => {
    const r = resizePieceTo(p, Number(w), Number(h));
    if (r) onPatch(r); else { setW(String(r1(b.w))); setH(String(r1(b.h))); }
  };
  const inp = "h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm disabled:bg-slate-50";
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); };
  const turns = [["ccw", "i:rotate-2", t("หมุนทวนเข็ม 90°", "Rotate 90° counter-clockwise")], ["cw", "i:rotate-clockwise-2", t("หมุนตามเข็ม 90°", "Rotate 90° clockwise")], ["flip", "i:flip-vertical", t("พลิกซ้าย-ขวา", "Flip left-right")]] as const;
  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-indigo-600 px-1 text-xs font-bold text-white">{letter}</span>
        <span className="font-mono text-xs font-bold text-slate-500">{code}</span>
        <span className="flex-1" />
        <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="text-slate-400 hover:text-slate-600"><Icon name="x" /></button>
      </div>
      <label className="block"><span className="text-xs text-slate-500">{t("ส่วน / ชื่อชิ้น", "Part / piece name")}</span>
        <input disabled={ro} value={name} placeholder={partLabel(p.part)} onChange={(e) => setName(e.target.value.slice(0, 80))} onKeyDown={enter}
          onBlur={() => { if (name !== p.name) onPatch({ name }); }} className={inp} /></label>
      <div>
        <span className="text-xs text-slate-500">{t("ขนาดสำเร็จ (ซม.) กว้าง × ยาว", "Finished size (cm) width × length")}</span>
        <div className="mt-0.5 flex items-center gap-1.5">
          <input disabled={ro} type="number" min={0.5} max={500} step={0.1} value={w} onChange={(e) => setW(e.target.value)} onBlur={commitSize} onKeyDown={enter} aria-label={t("กว้าง", "Width")} className={inp} />
          <span className="text-slate-400">×</span>
          <input disabled={ro} type="number" min={0.5} max={500} step={0.1} value={h} onChange={(e) => setH(e.target.value)} onBlur={commitSize} onKeyDown={enter} aria-label={t("ยาว", "Length")} className={inp} />
        </div>
        {!ro && (
          <div className="mt-1.5 flex gap-1">
            {turns.map(([op, ic, label]) => (
              <button key={op} type="button" onClick={() => onPatch(turnPiece(p, op))} title={label} aria-label={label}
                className="inline-flex h-8 flex-1 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value={ic} size={16} /></button>
            ))}
          </div>
        )}
        {p.allow > 0 && <p className="mt-0.5 text-[11px] text-slate-400">{t(`เส้นตัด ≈ ${r1(b.w + p.allow * 2)} × ${r1(b.h + p.allow * 2)} (เผื่อเย็บ ${p.allow} ซม.)`, `Cutting line ≈ ${r1(b.w + p.allow * 2)} × ${r1(b.h + p.allow * 2)} (seam allowance ${p.allow} cm)`)}</p>}
      </div>
      <label className="block"><span className="text-xs text-slate-500">{t("จำนวนที่ตัด", "Quantity to cut")}</span>
        <input disabled={ro} type="number" min={1} max={MAX_COUNT} value={count} onChange={(e) => setCount(e.target.value)} onKeyDown={enter}
          onBlur={() => { const n = Math.max(1, Math.min(MAX_COUNT, Math.round(Number(count) || 1))); setCount(String(n)); if (n !== p.count) onPatch({ count: n }); }} className={inp} /></label>
      <ToggleSwitch on={lay} disabled={ro || forced} onChange={(v) => onPatch({ skip: v ? undefined : true })}
        title={forced ? t("ชิ้นสีพื้น (กลุ่มวัสดุ) ไม่ต้องวางบนผ้า", "Plain-colour piece (material group) — no need to place on the fabric") : t("วาง = ต้องวางบนผ้าลาย", "Place = must be placed on the patterned fabric")}
        label={<span className={`text-xs ${lay ? "text-indigo-700" : "text-slate-400"}`}>{forced ? t("สีพื้น · ไม่ต้องวาง", "Plain colour · not placed") : lay ? t("วางบนผ้า", "Place on fabric") : t("ไม่วาง", "Not placed")}</span>} />
      {p.note && <p className="rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{p.note}</p>}
      {!ro && <p className="text-[11px] text-slate-400">{t("แก้แล้วกด “บันทึก” ของหน้า · พลาด = ย้อนกลับ", "After editing press the page's “Save” · mistakes = undo")}</p>}
    </div>
  );
}
