"use client";
/**
 * จอทำงานของสตูดิโอขยับรูปวาด — รูปวาด (WebGL) + จุดข้อต่อให้จับลาก + เส้นกรรไกร · ซูม/เลื่อน = WorkStage กลาง
 *   โหมด move = ลากปลายกระดูกเปลี่ยนท่า · rig = ลากจุดข้อต่อให้ตรงรูป (ท่าพัก) · cut = วาดล้อมชิ้นที่จะตัด
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { useT } from "@/components/i18n";
import { WorkStage, useWorkStage } from "@/components/work-stage";
import { headTop, poseAt, sayAt } from "@/lib/puppet2d/anim";
import { PuppetGL } from "@/lib/puppet2d/gl";
import type { Srcs } from "@/lib/puppet2d/images";
import { REST, apply, worldMats } from "@/lib/puppet2d/rig";
import type { Pt, PuppetDoc } from "@/lib/puppet2d/types";
import { useClockTime, type Clock } from "./clock";

export type Mode = "move" | "rig" | "cut";
/** ที่ว่างรอบแผ่นงาน (ยกแขนแล้วไม่ตกขอบ) */
const PAD = { x: 0.32, top: 0.16, bottom: 0.03 };

export function Stage({ doc, srcs, clock, mode, showBones, selBone, hover, poly, canEdit, onSelBone, onDragStart, onDragBone, onDragRoot, onDragJoint, onDragEnd, onPoly }: {
  doc: PuppetDoc; srcs: Srcs; clock: Clock; mode: Mode; showBones: boolean; selBone: string | null; hover: string[]; poly: Pt[]; canEdit: boolean;
  onSelBone: (id: string | null) => void;
  onDragStart: () => void; onDragBone: (id: string, to: Pt) => void; onDragRoot: (dx: number, dy: number) => void; onDragJoint: (from: Pt, to: Pt) => void; onDragEnd: () => void;
  /** small = วาดเล็กเกินจนใช้ไม่ได้ (แตะเฉย ๆ ไม่นับ) */
  onPoly: (p: Pt[], done: boolean, small?: boolean) => void;
}) {
  const t = useT();
  const time = useClockTime(clock);
  const ox = doc.w * PAD.x, oy = doc.h * PAD.top, W = doc.w * (1 + PAD.x * 2), H = doc.h * (1 + PAD.top + PAD.bottom);
  const content = useMemo(() => ({ w: W, h: H }), [W, H]);
  const ws = useWorkStage({ prefKey: "puppet2d", content, pad: 8 });
  const k = ws.scale;
  const hostRef = useRef<HTMLDivElement>(null), cvRef = useRef<HTMLCanvasElement | null>(null), glRef = useRef<PuppetGL | null>(null), boxRef = useRef<HTMLDivElement>(null);
  const [glErr, setGlErr] = useState(false), [tick, setTick] = useState(0);
  const drag = useRef<{ id: number; kind: "bone" | "root" | "joint" | "lasso"; bone?: string; at: Pt; start: Pt; pts?: Pt[]; moved?: boolean } | null>(null);
  /** ตอนลากจุดจัดกระดูก: รูปอยู่ท่าพัก ไม่ต้องคิดน้ำหนักใหม่ทุกพิกเซล → วาดด้วยกระดูกก่อนลาก */
  const [frozen, setFrozen] = useState<PuppetDoc["bones"] | null>(null);

  useEffect(() => {
    const h = hostRef.current; if (!h) return;
    const c = document.createElement("canvas"); c.className = "h-full w-full"; h.appendChild(c); cvRef.current = c;   // ผืนใหม่ทุกครั้งที่เปิด: ผืนที่คืนการ์ดจอไปแล้วใช้ซ้ำไม่ได้
    try { const g = new PuppetGL(c); g.onRestore = () => setTick((n) => n + 1); glRef.current = g; setTick((n) => n + 1); } catch { setGlErr(true); }
    return () => { glRef.current?.dispose(); glRef.current = null; cvRef.current = null; c.remove(); };
  }, []);

  const rest = mode !== "move";
  const pose = rest ? REST : poseAt(doc, time);
  useEffect(() => {
    const g = glRef.current, c = cvRef.current; if (!g || !c || !(k > 0)) return;
    const q = Math.min(window.devicePixelRatio || 1, 2, 3000 / Math.max(W * k, H * k)), w = Math.max(1, Math.round(W * k * q)), h = Math.max(1, Math.round(H * k * q));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.draw(rest ? { ...doc, bones: frozen ?? doc.bones, faces: [], autoBlink: false } : doc, srcs, rest ? 0 : time, { x: -ox, y: -oy, scale: k * q }, pose);
  });
  useEffect(() => { glRef.current?.prune(doc); }, [doc]);
  void tick;

  const at = (e: { clientX: number; clientY: number }): Pt => { const r = boxRef.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / k - ox, y: (e.clientY - r.top) / k - oy }; };
  const begin = (e: RPE, d: Omit<NonNullable<typeof drag.current>, "id" | "start">) => {
    if (!canEdit || e.button !== 0 || ws.hand || ws.space || drag.current) return;
    e.stopPropagation(); e.preventDefault();
    try { boxRef.current!.setPointerCapture(e.pointerId); } catch { /* ไม่มี pointer จริง */ }
    drag.current = { ...d, id: e.pointerId, start: at(e) };
    if (d.kind === "joint") setFrozen(doc.bones);
    if (d.kind !== "lasso") onDragStart();
  };
  const move = (e: RPE) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const p = at(e);
    if (d.kind === "lasso") { const l = d.pts![d.pts!.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) * k > 1.5) { d.pts = [...d.pts!, p]; onPoly(d.pts, false); } return; }
    if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) * k < 3) return;
    d.moved = true;
    if (d.kind === "bone") onDragBone(d.bone!, p);
    else if (d.kind === "root") onDragRoot(p.x - d.start.x, p.y - d.start.y);
    else { const to = { x: Math.round(d.at.x + p.x - d.start.x), y: Math.round(d.at.y + p.y - d.start.y) }; onDragJoint(d.at, to); d.start = { x: d.start.x + to.x - d.at.x, y: d.start.y + to.y - d.at.y }; d.at = to; }
  };
  const end = (e: RPE) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    drag.current = null; setFrozen(null);
    if (d.kind === "lasso") onPoly(d.pts!.length > 5 ? d.pts! : [], true, d.pts!.length > 1 && d.pts!.length <= 5); else onDragEnd();
  };

  const mats = worldMats(doc.bones, pose), S = (p: Pt) => ({ x: (p.x + ox) * k, y: (p.y + oy) * k });
  const root = doc.bones.find((b) => !b.parent);
  const joints: { p: Pt; bone: string }[] = [];
  if (mode === "rig") for (const b of doc.bones) for (const p of [{ x: b.x, y: b.y }, { x: b.tx, y: b.ty }]) if (!joints.some((j) => Math.hypot(j.p.x - p.x, j.p.y - p.y) <= 1)) joints.push({ p, bone: b.id });
  const dotCls = canEdit ? "cursor-grab" : "", say = rest ? null : sayAt(doc.says, time, doc.dur), top = say ? S(headTop(doc, time)) : null;

  return (
    <WorkStage ws={ws} className="h-full" viewportClassName="bg-[var(--ui-page)]" viewportProps={{ onPointerDown: () => { if (mode !== "cut") onSelBone(null); } }}>
      <div ref={boxRef} className="relative select-none" style={{ width: W * k, height: H * k, touchAction: mode === "cut" ? "none" : undefined, cursor: mode === "cut" ? "crosshair" : undefined }}
        onPointerDown={(e) => { if (mode === "cut") { const p = at(e); begin(e, { kind: "lasso", at: p, pts: [p] }); } }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <div ref={hostRef} className="absolute inset-0" role="img" aria-label={t("ตัวละครที่กำลังขยับ", "The character being animated")} />
        {glErr && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-[var(--ui-text-2)]">{t("เบราว์เซอร์นี้วาดภาพขยับไม่ได้ ลองเปิดด้วย Chrome หรือ Edge รุ่นใหม่", "This browser can't draw the animation. Try a recent Chrome or Edge.")}</div>}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden={mode === "cut"}>
          {doc.layers.filter((l) => hover.includes(l.id)).map((l) => { const a = S({ x: l.left, y: l.top }); return <rect key={l.id} x={a.x} y={a.y} width={l.w * k} height={l.h * k} fill="none" stroke="#2563eb" strokeWidth={1.5} strokeDasharray="5 4" />; })}
          {(showBones || mode === "rig") && mode !== "cut" && doc.bones.map((b) => {
            const m = mats.get(b.id)!, p = S(apply(m, b.x, b.y)), q = S(apply(m, b.tx, b.ty)), on = selBone === b.id, c = b.kind === "sway" ? "#0d9488" : "#ea580c";
            return <g key={b.id}><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#fff" strokeWidth={on ? 8 : 5} strokeLinecap="round" opacity={0.85} /><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={c} strokeWidth={on ? 5 : 2.5} strokeLinecap="round" strokeDasharray={b.kind === "sway" ? "6 5" : undefined} /></g>;
          })}
          {poly.length > 1 && <polygon points={poly.map((p) => { const s = S(p); return `${s.x},${s.y}`; }).join(" ")} fill="rgba(37,99,235,.14)" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />}
        </svg>
        {say && top && <div className="pointer-events-none absolute z-10 w-max max-w-[240px] -translate-x-1/2 -translate-y-full rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-center text-[14px] font-semibold text-slate-800 shadow" style={{ left: Math.max(90, Math.min(W * k - 90, top.x)), top: Math.max(44, top.y - 6) }}>{t(say.th || say.en, say.en || say.th)}</div>}
        {mode === "move" && showBones && root && (() => { const p = S(apply(mats.get(root.id)!, root.x, root.y)); return (
          <button type="button" className={`absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center ${dotCls}`} style={{ left: p.x, top: p.y, touchAction: "none" }} title={t("ลาก = เลื่อนทั้งตัว", "Drag to move the whole figure")} aria-label={t("เลื่อนทั้งตัว", "Move the whole figure")}
            onPointerDown={(e) => { begin(e, { kind: "root", at: at(e) }); onSelBone("@"); }}><span className="h-4 w-4 rounded-sm border-2 border-white bg-blue-600 shadow" /></button>); })()}
        {mode === "move" && showBones && doc.bones.map((b) => { const p = S(apply(mats.get(b.id)!, b.tx, b.ty)), n = t(b.name, b.name_en || b.name); return (
          <button key={b.id} type="button" className={`absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center ${dotCls}`} style={{ left: p.x, top: p.y, touchAction: "none" }} title={`${n} · ${t("ลากเพื่อหมุน", "drag to rotate")}`} aria-label={n}
            onPointerDown={(e) => { begin(e, { kind: "bone", bone: b.id, at: at(e) }); onSelBone(b.id); }}>
            <span className={`rounded-full border-2 border-white shadow ${selBone === b.id ? "h-5 w-5" : "h-4 w-4"} ${b.kind === "sway" ? "bg-teal-600" : "bg-orange-600"}`} /></button>); })}
        {joints.map((j, i) => { const p = S(j.p); return (
          <button key={i} type="button" className={`absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center ${dotCls}`} style={{ left: p.x, top: p.y, touchAction: "none" }} aria-label={t("จุดข้อต่อ", "Joint")} title={t("ลากให้ตรงข้อต่อในรูป", "Drag onto the joint in the drawing")}
            onPointerDown={(e) => { begin(e, { kind: "joint", at: j.p }); onSelBone(j.bone); }}><span className="h-4 w-4 rounded-full border-[3px] border-orange-600 bg-white shadow" /></button>); })}
      </div>
    </WorkStage>
  );
}
