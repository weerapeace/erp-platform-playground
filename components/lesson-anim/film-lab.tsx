"use client";

/**
 * 🎬 โหมด "วางแผนถ่ายหนัง" ของสตูดิโอจำลอง (เจ้าของเลือก 2026-12-16 · widget ข้อ 1–9)
 *   ผังห้องมุมบน (วาดผนัง · ประตู/หน้าต่าง · วัดระยะ · รูปแปลนวาดทับ) + กล้องหลายตัวพร้อมกัน + จอกล้อง 3D + ไทม์ไลน์ (จุดตั้ง · คนเดิน · กล้องวิ่งราง)
 *   ค่ากล้องวิดีโอ (fps · ชัตเตอร์องศา · T-stop · ND · ISO · สัดส่วนจอ) · ตรวจภาษาหนังอัตโนมัติ · ช็อตลิสต์ + สตอรี่บอร์ด (ภาพจากจอ 3D) + Excel
 *   แก้ได้ทุกช่อง · ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y) · ลบแล้วกดย้อนกลับได้ · บันทึกผ่านเมนูชุดที่บันทึกเดิม (ของฉัน/ทีม/ถังขยะ · table_id "studio:film")
 *   กติกา/ตัวคำนวณ = lib/film-plan.ts · จอ 3D = ./film-3d · คู่มือ docs/studio-sim.md
 *   ใช้ซ้ำ: StudioSetupsMenu (บันทึก) · ModelPicker (คลังโมเดล 3D) · exportTable (Excel) · printReportHtmlInNewWindow (พิมพ์) · useHistoryState/Slider/Chips/Section (./studio-ui)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import nextDynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { tr } from "@/lib/lang";
import { shortcutKey } from "@/lib/shortcut-key";
import { kelvinRgb, newId } from "@/lib/studio-light";
import {
  ANGLE_LIST, ASPECTS, DURATION_MAX, FILM_ISO, FILM_LIGHTS, FILM_SENSORS, FPS_LIST, LENS_LIST, LOOKS, MAX, ND_LIST, OUTFITS, PHONE_LENS, PROPS, PROP_GROUPS, RIGS, ROOM_PRESETS, SHOT_SIZES, TODS, T_LIST,
  axisPair, backRoom, camFov, camLetter, cleanPlan, defaultPlan, dist, exposure, filmChecks, keyFromObj, newActor, newCam, newFilmLight, newShot, nearestWall, openingSpan, planAt, rad, removeKey, roomPreset, setKey, shotRow, shotSize, snap, suggestNd, wrap,
  type ActorLook, type Aspect, type CamRig, type FilmActor, type FilmCam, type FilmCheck, type FilmLight, type FilmLightType, type FilmPlan, type FilmProp, type FilmSensor, type Pt, type PropKind, type RoomPreset, type TimeOfDay,
} from "@/lib/film-plan";
import { Chips, Section, Slider, useHistoryState } from "./studio-ui";
import { StudioSetupsMenu, type SetupKit } from "./studio-setups";
import { Film3D, webglOk, type FilmStage } from "./film-3d";

const ModelPicker = nextDynamic(() => import("@/components/model-library/picker").then((m) => m.ModelPicker), { ssr: false });

const LS_KEY = "erp.filmLab.last.v1";
const FILM_KIT: SetupKit = {
  table: "studio:film", link: "film", th: "แผนถ่าย", en: "plan", ens: "plans", En: "Plan", Ens: "Plans",
  clean: cleanPlan, sig: (v) => JSON.stringify(cleanPlan(v)),
  count: (c) => { const n = Array.isArray(c.cams) ? c.cams.length : 0; const s = Array.isArray(c.shots) ? c.shots.length : 0; return tr(`${n} กล้อง · ${s} ช็อต`, `${n} cam${n === 1 ? "" : "s"} · ${s} shot${s === 1 ? "" : "s"}`); },
  hintTh: "วางฉากให้พอใจแล้วกด", hintEn: "set up the scene, then press",
};
type Kind = "actor" | "prop" | "light" | "cam" | "wall" | "opening";
type Sel = { kind: Kind; id: string } | null;
type Tool = "select" | "wall" | "door" | "window" | "measure" | "trace";
const CAM_COLORS = ["#2563eb", "#d97706", "#7c3aed", "#059669", "#db2777", "#0891b2"];
const camColor = (p: FilmPlan, id: string) => CAM_COLORS[Math.max(0, p.cams.findIndex((c) => c.id === id)) % CAM_COLORS.length];
const kHex = (k: number) => { const [r, g, b] = kelvinRgb(k); return `rgb(${r},${g},${b})`; };
const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const inp = "h-7 min-w-0 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] text-slate-700";
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const selCls = "h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] text-slate-700";

function loadLast(): FilmPlan {
  try { const raw = localStorage.getItem(LS_KEY); if (raw) return cleanPlan(JSON.parse(raw)); } catch { /* ไม่มีของเดิม */ }
  return defaultPlan();
}
function findObj(p: FilmPlan, id: string): FilmActor | FilmProp | FilmLight | FilmCam | null {
  return p.actors.find((x) => x.id === id) ?? p.props.find((x) => x.id === id) ?? p.lights.find((x) => x.id === id) ?? p.cams.find((x) => x.id === id) ?? null;
}
function patchObj(p: FilmPlan, id: string, patch: Partial<FilmActor & FilmProp & FilmLight & FilmCam>): FilmPlan {
  const up = <T extends { id: string }>(xs: T[]) => (xs.some((x) => x.id === id) ? xs.map((x) => (x.id === id ? { ...x, ...patch } : x)) : xs);
  return { ...p, actors: up(p.actors), props: up(p.props), lights: up(p.lights), cams: up(p.cams) };
}
function useWide() {
  const [w, setW] = useState(true);
  useEffect(() => { const m = window.matchMedia("(min-width: 1024px)"); const f = () => setW(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

// ───────────────────────────────────────── ผังห้องมุมบน
function PlanSvg({ plan, view, sel, tool, camId, t, onSelect, onMove, onWallAdd, onOpening, onVertex, onTrace, onCamPick }: {
  plan: FilmPlan; view: FilmPlan; sel: Sel; tool: Tool; camId: string | null; t: number;
  onSelect: (s: Sel) => void;
  onMove: (id: string, patch: Partial<FilmActor & FilmProp & FilmLight & FilmCam>, key: string) => void;
  onWallAdd: (a: Pt, b: Pt) => void;
  onOpening: (wall: string, t: number) => void;
  onVertex: (ends: [string, "a" | "b"][], q: Pt, key: string) => void;
  onTrace: (x: number, y: number, key: string) => void;
  onCamPick: (id: string) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  type Drag = { mode: "move" | "aim" | "pan" | "turn" | "vertex" | "trace"; id: string; ends?: [string, "a" | "b"][]; off: Pt; key: string };
  const drag = useRef<Drag | null>(null);
  const [wallStart, setWallStart] = useState<Pt | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const [measure, setMeasure] = useState<{ a: Pt; b: Pt } | null>(null);
  // กรอบผัง: ตามผนัง/รูปแปลน (ไม่ขยับตามของที่ลาก กันผังกระตุก)
  const vb = useMemo(() => {
    const pts: Pt[] = plan.walls.flatMap((w) => [w.a, w.b]);
    if (plan.trace) pts.push({ x: plan.trace.x, y: plan.trace.y }, { x: plan.trace.x + plan.trace.w, y: plan.trace.y + plan.trace.w * 0.75 });
    if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 8, y: 6 });
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const x0 = Math.min(...xs) - 1.6, y0 = Math.min(...ys) - 1.6, x1 = Math.max(...xs) + 1.6, y1 = Math.max(...ys) + 1.6;
    return { x0, y0, w: x1 - x0, h: y1 - y0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(plan.walls), plan.trace?.x, plan.trace?.y, plan.trace?.w]);
  const at = (e: { clientX: number; clientY: number }): Pt => {
    const svg = ref.current; const m = svg?.getScreenCTM(); if (!svg || !m) return { x: 0, y: 0 };
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: q.x, y: q.y };
  };
  const snapPt = (q: Pt): Pt => {
    for (const w of plan.walls) for (const e of [w.a, w.b]) if (dist(e, q) < 0.2) return { ...e };
    return { x: snap(q.x), y: snap(q.y) };
  };
  // เลือกตอนกด (ไม่ใช่ตอนคลิก) — ระหว่างลาก ผังจับเมาส์ไว้ คลิกจึงไม่ถึงตัวของ
  const start = (mode: Drag["mode"], id: string, base: Pt, ends?: Drag["ends"], pick?: Sel) => (e: RPointerEvent) => {
    if (tool !== "select" && !(tool === "trace" && mode === "trace")) return;
    e.stopPropagation(); e.preventDefault();
    if (pick) { onSelect(pick); if (pick.kind === "cam") onCamPick(pick.id); }
    const q = at(e);
    drag.current = { mode, id, ends, off: { x: base.x - q.x, y: base.y - q.y }, key: `${mode}:${id}:${Date.now()}` };
    ref.current?.setPointerCapture(e.pointerId);
  };
  const onDown = (e: RPointerEvent) => {
    const q = at(e);
    if (tool === "select") { onSelect(null); return; }
    if (tool === "wall") {
      const s = snapPt(q);
      if (wallStart && dist(wallStart, s) > 0.1) { onWallAdd(wallStart, s); setWallStart(s); } else setWallStart(s);
      return;
    }
    if (tool === "door" || tool === "window") { const n = nearestWall(plan, q); if (n && n.d < 0.5) onOpening(n.wall.id, n.t); return; }
    if (tool === "measure") { const s = snapPt(q); setMeasure({ a: s, b: s }); drag.current = { mode: "move", id: "__measure", off: { x: 0, y: 0 }, key: "m" }; ref.current?.setPointerCapture(e.pointerId); return; }
    if (tool === "trace" && plan.trace) start("trace", "__trace", { x: plan.trace.x, y: plan.trace.y })(e);
  };
  const onMoveP = (e: RPointerEvent) => {
    const q = at(e);
    if (tool === "wall") setHover(snapPt(q));
    const d = drag.current; if (!d) return;
    if (d.id === "__measure") { setMeasure((m) => (m ? { ...m, b: snapPt(q) } : m)); return; }
    const p = { x: snap(q.x + d.off.x, 0.05), y: snap(q.y + d.off.y, 0.05) };
    if (d.mode === "move") onMove(d.id, p, d.key);
    else if (d.mode === "aim") onMove(d.id, { ax: p.x, ay: p.y }, d.key);
    else if (d.mode === "trace") onTrace(p.x, p.y, d.key);
    else if (d.mode === "vertex" && d.ends) onVertex(d.ends, snapPt(q), d.key);
    else if (d.mode === "pan" || d.mode === "turn") {
      const o = findObj(view, d.id); if (!o) return;
      const ang = Math.round((Math.atan2(q.y - o.y, q.x - o.x) * 180) / Math.PI);
      onMove(d.id, d.mode === "pan" ? { pan: ang } : { turn: ang }, d.key);
    }
  };
  const onUp = () => { drag.current = null; };
  useEffect(() => { if (tool !== "wall") { setWallStart(null); setHover(null); } if (tool !== "measure") setMeasure(null); }, [tool]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setWallStart(null); setMeasure(null); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  const isSel = (id: string) => sel?.id === id;
  const S = 1;   // หน่วย = เมตร
  const ax = axisPair(view);
  const cam = view.cams.find((c) => c.id === camId) ?? null;
  const dofE = cam ? exposure(view, cam) : null;
  const wedge = (x: number, y: number, ang: number, half: number, r0: number, r1: number) => {
    const a0 = rad(ang - half), a1 = rad(ang + half);
    const P = (a: number, r: number) => `${(x + Math.cos(a) * r).toFixed(3)} ${(y + Math.sin(a) * r).toFixed(3)}`;
    const big = half * 2 > 180 ? 1 : 0;
    return r0 > 0 ? `M${P(a0, r0)} L${P(a0, r1)} A${r1} ${r1} 0 ${big} 1 ${P(a1, r1)} L${P(a1, r0)} A${r0} ${r0} 0 ${big} 0 ${P(a0, r0)}Z` : `M${x} ${y} L${P(a0, r1)} A${r1} ${r1} 0 ${big} 1 ${P(a1, r1)}Z`;
  };
  const track = (id: string) => plan.tracks.find((x) => x.id === id);
  return (
    <svg ref={ref} viewBox={`${vb.x0} ${vb.y0} ${vb.w} ${vb.h}`} className={`block w-full touch-none select-none rounded-lg bg-[#fbfbfc] ${tool === "select" ? "" : "cursor-crosshair"}`} style={{ aspectRatio: `${vb.w} / ${vb.h}`, maxHeight: "62vh" }}
      onPointerDown={onDown} onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={() => setWallStart(null)} role="img" aria-label={tr("ผังห้องมุมบน", "Top-down floor plan")}>
      <defs>
        <pattern id="fgrid" width="0.5" height="0.5" patternUnits="userSpaceOnUse"><path d="M0.5 0H0V0.5" fill="none" stroke="#eceef2" strokeWidth="0.015" /></pattern>
      </defs>
      <rect x={vb.x0} y={vb.y0} width={vb.w} height={vb.h} fill="url(#fgrid)" />
      {plan.trace && <image href={plan.trace.src} x={plan.trace.x} y={plan.trace.y} width={plan.trace.w} opacity={plan.trace.opacity} preserveAspectRatio="xMinYMin meet" style={{ cursor: tool === "trace" ? "move" : undefined }} />}
      {plan.walls.length >= 3 && <polygon points={plan.walls.map((w) => `${w.a.x},${w.a.y}`).join(" ")} fill="#f7f1e8" opacity={0.8} />}
      {/* ของ (ใต้สุด) */}
      {view.props.map((o) => {
        const P = PROPS[o.kind]; const w = o.kind === "model" ? 0.45 : P.w, d = o.kind === "model" ? 0.45 : P.d;
        return (
          <g key={o.id} transform={`translate(${o.x} ${o.y}) rotate(${o.turn})`} onPointerDown={start("move", o.id, o, undefined, { kind: "prop", id: o.id })} style={{ cursor: tool === "select" ? "move" : undefined }}>
            <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={0.04} fill={o.color ?? P.color} fillOpacity={o.kind === "rug" ? 0.45 : 0.55} stroke={isSel(o.id) ? "#4f46e5" : "#64748b"} strokeWidth={isSel(o.id) ? 0.05 : 0.02} />
            <line x1={-w / 2 + 0.05} y1={d / 2 - 0.04} x2={w / 2 - 0.05} y2={d / 2 - 0.04} stroke="#334155" strokeWidth={0.02} opacity={0.5} />
            {w * d > 0.2 && <text y={0.07} fontSize={0.2} textAnchor="middle" fill="#334155" transform={`rotate(${-o.turn})`}>{o.name}</text>}
          </g>
        );
      })}
      {/* ผนัง + ประตู/หน้าต่าง */}
      {plan.walls.map((w) => (
        <line key={w.id} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke={isSel(w.id) ? "#4f46e5" : "#334155"} strokeWidth={0.14} strokeLinecap="square"
          onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); onSelect({ kind: "wall", id: w.id }); }} style={{ cursor: tool === "select" ? "pointer" : undefined }} />
      ))}
      {plan.openings.map((o) => {
        const sp = openingSpan(plan, o); if (!sp) return null;
        return (
          <g key={o.id} onPointerDown={(e) => { if (tool !== "select") return; e.stopPropagation(); onSelect({ kind: "opening", id: o.id }); }} style={{ cursor: "pointer" }}>
            <line x1={sp.a.x} y1={sp.a.y} x2={sp.b.x} y2={sp.b.y} stroke="#fbfbfc" strokeWidth={0.16} />
            {o.kind === "window"
              ? <><line x1={sp.a.x} y1={sp.a.y} x2={sp.b.x} y2={sp.b.y} stroke={isSel(o.id) ? "#4f46e5" : "#60a5fa"} strokeWidth={0.1} /><line x1={sp.a.x} y1={sp.a.y} x2={sp.b.x} y2={sp.b.y} stroke="#fff" strokeWidth={0.03} /></>
              : <path d={`M${sp.a.x} ${sp.a.y} L${sp.a.x + Math.cos(rad(sp.ang + 90)) * o.w} ${sp.a.y + Math.sin(rad(sp.ang + 90)) * o.w} A${o.w} ${o.w} 0 0 0 ${sp.b.x} ${sp.b.y}`} fill="none" stroke={isSel(o.id) ? "#4f46e5" : "#94a3b8"} strokeWidth={0.025} strokeDasharray="0.06 0.04" />}
          </g>
        );
      })}
      {tool === "select" && sel?.kind === "wall" && (() => { const w = plan.walls.find((x) => x.id === sel.id); if (!w) return null;
        return (["a", "b"] as const).map((end) => { const q = w[end]; const ends = plan.walls.flatMap((x) => (["a", "b"] as const).filter((e2) => dist(x[e2], q) < 1e-6).map((e2) => [x.id, e2] as [string, "a" | "b"]));
          return <circle key={end} cx={q.x} cy={q.y} r={0.14} fill="#fff" stroke="#4f46e5" strokeWidth={0.04} onPointerDown={start("vertex", w.id, q, ends)} style={{ cursor: "move" }} />; }); })()}
      {/* เส้น 180° */}
      {ax && (() => { const [A, B] = ax; const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, ext = 3;
        return <g pointerEvents="none"><line x1={A.x - ux * ext} y1={A.y - uy * ext} x2={B.x + ux * ext} y2={B.y + uy * ext} stroke="#ef4444" strokeWidth={0.025} strokeDasharray="0.15 0.1" /><text x={B.x + ux * 1.4} y={B.y + uy * 1.4 - 0.1} fontSize={0.2} fill="#dc2626" fontWeight={600}>180°</text></g>; })()}
      {/* กรวยมุมกล้อง + ระยะชัด */}
      {view.cams.map((c) => { const f = camFov(c, view.video); const on = c.id === camId; const col = camColor(view, c.id);
        return <path key={`cone${c.id}`} d={wedge(c.x, c.y, c.pan, f.h / 2, 0, on ? 6 : 3)} fill={col} fillOpacity={on ? 0.1 : 0.04} stroke={col} strokeOpacity={on ? 0.55 : 0.25} strokeWidth={0.02} pointerEvents="none" />; })}
      {cam && dofE?.dof && <path d={wedge(cam.x, cam.y, cam.pan, camFov(cam, view.video).h / 2, Math.max(0.3, dofE.dof.near), Math.min(14, dofE.dof.far === Infinity ? 14 : dofE.dof.far))} fill="#22c55e" fillOpacity={0.12} stroke="#16a34a" strokeOpacity={0.4} strokeWidth={0.015} pointerEvents="none" />}
      {/* เส้นทางเคลื่อนไหว */}
      {plan.tracks.map((tk) => tk.keys.length >= 2 && (
        <g key={`tk${tk.id}`} pointerEvents="none">
          <polyline points={tk.keys.map((k) => `${k.x},${k.y}`).join(" ")} fill="none" stroke="#7c3aed" strokeWidth={0.03} strokeDasharray="0.08 0.06" />
          {tk.keys.map((k, i) => <rect key={i} x={k.x - 0.06} y={k.y - 0.06} width={0.12} height={0.12} transform={`rotate(45 ${k.x} ${k.y})`} fill={Math.abs(k.t - t) < 0.05 ? "#7c3aed" : "#fff"} stroke="#7c3aed" strokeWidth={0.02} />)}
        </g>
      ))}
      {/* ไฟ */}
      {view.lights.map((l) => {
        const ang = (Math.atan2(l.ay - l.y, l.ax - l.x) * 180) / Math.PI;
        return (
          <g key={l.id}>
            <path d={wedge(l.x, l.y, ang, l.soft ? 35 : 18, 0, Math.min(2.2, Math.max(0.6, dist(l, { x: l.ax, y: l.ay }))))} fill={kHex(l.k)} fillOpacity={0.12 + l.power / 600} pointerEvents="none" />
            <g onPointerDown={start("move", l.id, l, undefined, { kind: "light", id: l.id })} style={{ cursor: tool === "select" ? "move" : undefined }}>
              <circle cx={l.x} cy={l.y} r={0.18} fill="#fef3c7" stroke={isSel(l.id) ? "#4f46e5" : "#d97706"} strokeWidth={isSel(l.id) ? 0.06 : 0.03} />
              <text x={l.x} y={l.y + 0.38} fontSize={0.17} textAnchor="middle" fill="#7a4a00">{l.name}</text>
            </g>
            {isSel(l.id) && tool === "select" && <rect x={l.ax - 0.09} y={l.ay - 0.09} width={0.18} height={0.18} transform={`rotate(45 ${l.ax} ${l.ay})`} fill="#fff" stroke="#d97706" strokeWidth={0.03} onPointerDown={start("aim", l.id, { x: l.ax, y: l.ay })} style={{ cursor: "crosshair" }} />}
          </g>
        );
      })}
      {/* นักแสดง */}
      {view.actors.map((a) => {
        const nx = Math.cos(rad(a.turn)), ny = Math.sin(rad(a.turn));
        return (
          <g key={a.id}>
            <g onPointerDown={start("move", a.id, a, undefined, { kind: "actor", id: a.id })} style={{ cursor: tool === "select" ? "move" : undefined }}>
              <circle cx={a.x} cy={a.y} r={0.22 * S} fill={a.outfit} fillOpacity={0.35} stroke={isSel(a.id) ? "#4f46e5" : "#1e293b"} strokeWidth={isSel(a.id) ? 0.06 : 0.03} />
              <line x1={a.x + nx * 0.12} y1={a.y + ny * 0.12} x2={a.x + nx * 0.3} y2={a.y + ny * 0.3} stroke="#1e293b" strokeWidth={0.05} strokeLinecap="round" />
              <text x={a.x} y={a.y + 0.45} fontSize={0.2} textAnchor="middle" fontWeight={600} fill="#0f172a">{a.name}{a.pose === "sit" ? ` · ${tr("นั่ง", "sit")}` : ""}</text>
            </g>
            {isSel(a.id) && tool === "select" && <circle cx={a.x + nx * 0.55} cy={a.y + ny * 0.55} r={0.08} fill="#fff" stroke="#4f46e5" strokeWidth={0.03} onPointerDown={start("turn", a.id, a)} style={{ cursor: "grab" }} />}
          </g>
        );
      })}
      {/* กล้อง */}
      {view.cams.map((c) => {
        const col = camColor(view, c.id), on = c.id === camId; const hx = c.x + Math.cos(rad(c.pan)) * 0.8, hy = c.y + Math.sin(rad(c.pan)) * 0.8;
        const moving = (track(c.id)?.keys.length ?? 0) >= 2;
        return (
          <g key={c.id}>
            <g onPointerDown={start("move", c.id, c, undefined, { kind: "cam", id: c.id })} style={{ cursor: tool === "select" ? "move" : undefined }}>
              <g transform={`translate(${c.x} ${c.y}) rotate(${c.pan})`}>
                <rect x={-0.22} y={-0.15} width={0.36} height={0.3} rx={0.05} fill={col} stroke={on || isSel(c.id) ? "#0f172a" : "#fff"} strokeWidth={on || isSel(c.id) ? 0.05 : 0.025} />
                <rect x={0.14} y={-0.08} width={0.12} height={0.16} fill={col} />
              </g>
              <text x={c.x} y={c.y + 0.07} fontSize={0.2} fontWeight={700} textAnchor="middle" fill="#fff" pointerEvents="none">{c.name}</text>
              {moving && <text x={c.x} y={c.y - 0.26} fontSize={0.14} textAnchor="middle" fill="#7c3aed">{RIGS[c.rig]()}</text>}
            </g>
            {(isSel(c.id) || on) && tool === "select" && !c.follow && <circle cx={hx} cy={hy} r={0.09} fill="#fff" stroke={col} strokeWidth={0.035} onPointerDown={start("pan", c.id, c)} style={{ cursor: "grab" }} />}
          </g>
        );
      })}
      {/* เครื่องมือวาด */}
      {tool === "wall" && wallStart && hover && <g pointerEvents="none"><line x1={wallStart.x} y1={wallStart.y} x2={hover.x} y2={hover.y} stroke="#4f46e5" strokeWidth={0.1} strokeOpacity={0.6} /><text x={(wallStart.x + hover.x) / 2} y={(wallStart.y + hover.y) / 2 - 0.15} fontSize={0.22} fill="#4338ca" textAnchor="middle">{fmt1(dist(wallStart, hover))} {tr("ม.", "m")}</text></g>}
      {tool === "wall" && hover && <circle cx={hover.x} cy={hover.y} r={0.08} fill="#4f46e5" pointerEvents="none" />}
      {measure && <g pointerEvents="none"><line x1={measure.a.x} y1={measure.a.y} x2={measure.b.x} y2={measure.b.y} stroke="#0891b2" strokeWidth={0.04} /><circle cx={measure.a.x} cy={measure.a.y} r={0.06} fill="#0891b2" /><circle cx={measure.b.x} cy={measure.b.y} r={0.06} fill="#0891b2" />
        <text x={(measure.a.x + measure.b.x) / 2} y={(measure.a.y + measure.b.y) / 2 - 0.15} fontSize={0.26} fontWeight={700} fill="#0e7490" textAnchor="middle">{fmt1(dist(measure.a, measure.b))} {tr("ม.", "m")}</text></g>}
    </svg>
  );
}

// ───────────────────────────────────────── หน้าหลัก
export function FilmLab({ openId }: { openId?: string | null }) {
  const toast = useToast();
  const wide = useWide();
  const { s: plan, change, undo, redo, canUndo, canRedo } = useHistoryState<FilmPlan>(() => (typeof window === "undefined" ? defaultPlan() : loadLast()));
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [camId, setCamId] = useState<string | null>(() => plan.cams[0]?.id ?? null);
  const [sel, setSel] = useState<Sel>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [tab, setTab] = useState<"detail" | "shots" | "checks" | "scene">("detail");
  const [mTab, setMTab] = useState<"plan" | "detail" | "shots" | "checks" | "scene">("plan");
  const [ok3d, setOk3d] = useState(true);
  const [pick, setPick] = useState(false);
  const [boarding, setBoarding] = useState(false);
  const stageRef = useRef<FilmStage | null>(null);
  useEffect(() => { setOk3d(webglOk()); }, []);
  useEffect(() => { const id = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(plan)); } catch { /* เต็ม */ } }, 400); return () => clearTimeout(id); }, [plan]);
  useEffect(() => { if (!plan.cams.some((c) => c.id === camId)) setCamId(plan.cams[0]?.id ?? null); }, [plan.cams, camId]);
  useEffect(() => { if (t > plan.duration) setT(plan.duration); }, [plan.duration, t]);
  // เล่นไทม์ไลน์
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      setT((v) => { const n = v + dt; if (n >= plan.duration) { setPlaying(false); return plan.duration; } return n; });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, plan.duration]);
  const view = useMemo(() => planAt(plan, t), [plan, t]);
  const checks = useMemo(() => filmChecks(plan), [plan]);
  const cam = view.cams.find((c) => c.id === camId) ?? null;
  const expo = cam ? exposure(view, cam) : null;
  const shotNow = cam ? shotSize(view, cam) : null;

  // ── แก้ของ: มีการเคลื่อนไหว (จุดตั้ง) อยู่แล้ว = ตั้งจุดที่เวลานี้ให้อัตโนมัติ · ไม่มี = แก้ค่าตั้งต้น
  const moveObj = useCallback((id: string, patch: Partial<FilmActor & FilmProp & FilmLight & FilmCam>, key?: string) => {
    change((p) => {
      const tk = p.tracks.find((x) => x.id === id);
      const animated = tk && ("x" in patch || "y" in patch || "pan" in patch || "lens" in patch || "power" in patch || "turn" in patch);
      if (animated) {
        const cur = findObj(planAt(p, t), id); if (!cur) return p;
        const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !["x", "y", "pan", "lens", "power", "turn"].includes(k)));
        return patchObj(setKey(p, id, keyFromObj({ ...cur, ...patch } as FilmActor, t)), id, rest);
      }
      return patchObj(p, id, patch);
    }, key);
  }, [change, t]);
  const center = (): Pt => {
    if (!plan.walls.length) return { x: 3, y: 2.5 };
    const xs = plan.walls.flatMap((w) => [w.a.x, w.b.x]), ys = plan.walls.flatMap((w) => [w.a.y, w.b.y]);
    return { x: snap((Math.min(...xs) + Math.max(...xs)) / 2), y: snap((Math.min(...ys) + Math.max(...ys)) / 2) };
  };
  const full = (n: number, m: number, what: string) => { if (n < m) return false; toast.error(tr(`ใส่${what}ได้สูงสุด ${m}`, `Up to ${m} ${what}`)); return true; };
  const addActor = (look: ActorLook) => { if (full(plan.actors.length, MAX.actors, tr("นักแสดง", "actors"))) return; const c = center(); const a = { ...newActor(plan.actors.length, c.x + (plan.actors.length % 3) * 0.6 - 0.6, c.y), look, h: LOOKS[look].h }; change((p) => ({ ...p, actors: [...p.actors, a] })); setSel({ kind: "actor", id: a.id }); };
  const addProp = (kind: PropKind, model?: FilmProp["model"]) => { if (full(plan.props.length, MAX.props, tr("ของ", "props"))) return; const c = center(); const o: FilmProp = { id: newId(), kind, name: model?.name || PROPS[kind].label(), x: c.x, y: c.y, turn: 0, model: model ?? null }; change((p) => ({ ...p, props: [...p.props, o] })); setSel({ kind: "prop", id: o.id }); };
  const addLight = (type: FilmLightType) => { if (full(plan.lights.length, MAX.lights, tr("ไฟ", "lights"))) return; const c = center(); const l = { ...newFilmLight(c.x - 1.5, c.y + 1.2), type, name: FILM_LIGHTS[type].label(), k: FILM_LIGHTS[type].k, ax: c.x, ay: c.y, soft: type !== "cob" }; change((p) => ({ ...p, lights: [...p.lights, l] })); setSel({ kind: "light", id: l.id }); };
  const addCam = (rig: CamRig = "tripod") => { if (full(plan.cams.length, MAX.cams, tr("กล้อง", "cameras"))) return; const c = center(); const used = new Set(plan.cams.map((x) => x.name)); let i = 0; while (used.has(camLetter(i))) i++; const k = { ...newCam(i, c.x, c.y + 1.8, -90), name: camLetter(i), rig }; change((p) => ({ ...p, cams: [...p.cams, k] })); setSel({ kind: "cam", id: k.id }); setCamId(k.id); };
  const removeSel = () => {
    if (!sel) return;
    const id = sel.id;
    change((p) => {
      if (sel.kind === "wall") return { ...p, walls: p.walls.filter((w) => w.id !== id), openings: p.openings.filter((o) => o.wall !== id) };
      if (sel.kind === "opening") return { ...p, openings: p.openings.filter((o) => o.id !== id) };
      const cams = p.cams.filter((c) => c.id !== id).map((c) => ({ ...c, follow: c.follow === id ? null : c.follow, focus: c.focus === id ? null : c.focus }));
      return { ...p, actors: p.actors.filter((x) => x.id !== id), props: p.props.filter((x) => x.id !== id), lights: p.lights.filter((x) => x.id !== id), cams, tracks: p.tracks.filter((x) => x.id !== id), shots: p.shots.filter((s) => s.cam !== id), axis: p.axis?.includes(id) ? null : p.axis };
    });
    setSel(null);
    toast.undo(tr("ลบแล้ว", "Deleted"), () => undo(), { label: tr("ย้อนกลับ", "Undo") });
  };
  const duplicateSel = () => {
    if (!sel || !["actor", "prop", "light", "cam"].includes(sel.kind)) return;
    const o = findObj(plan, sel.id); if (!o) return;
    const copy = { ...o, id: newId(), x: o.x + 0.5, y: o.y + 0.3 } as typeof o;
    change((p) => {
      if (sel.kind === "actor") return p.actors.length >= MAX.actors ? p : { ...p, actors: [...p.actors, copy as FilmActor] };
      if (sel.kind === "prop") return p.props.length >= MAX.props ? p : { ...p, props: [...p.props, copy as FilmProp] };
      if (sel.kind === "light") return p.lights.length >= MAX.lights ? p : { ...p, lights: [...p.lights, copy as FilmLight] };
      if (p.cams.length >= MAX.cams) return p;
      const used = new Set(p.cams.map((x) => x.name)); let i = 0; while (used.has(camLetter(i))) i++;
      return { ...p, cams: [...p.cams, { ...(copy as FilmCam), name: camLetter(i) }] };
    });
    setSel({ kind: sel.kind, id: copy.id });
  };
  const keyNow = () => {
    if (!sel || !["actor", "prop", "light", "cam"].includes(sel.kind)) { toast.error(tr("เลือกนักแสดง/กล้อง/ไฟในผังก่อน แล้วค่อยตั้งจุด", "Select an actor/camera/light first")); return; }
    const o = findObj(view, sel.id); if (!o) return;
    change((p) => setKey(p, sel.id, keyFromObj(o, Math.round(t * 10) / 10)));
    toast.success(tr(`ตั้งจุดที่ ${fmt1(t)} วิ — เลื่อนเวลาแล้วลากของไปตำแหน่งใหม่ ระบบจะตั้งจุดให้เอง`, `Key set at ${fmt1(t)} s — move the time, then drag to a new spot; keys are added automatically`));
  };
  const addShot = () => {
    if (!cam) return;
    if (plan.shots.length >= MAX.shots) { toast.error(tr(`เก็บช็อตได้สูงสุด ${MAX.shots}`, `Up to ${MAX.shots} shots`)); return; }
    change((p) => ({ ...p, shots: [...p.shots, newShot(cam.id, t)] }));
    toast.success(tr(`เก็บช็อตกล้อง ${cam.name} ที่ ${fmt1(t)} วิ แล้ว`, `Saved camera ${cam.name} at ${fmt1(t)} s`));
  };
  const setRoom = (k: RoomPreset) => {
    change((p) => ({ ...p, ...roomPreset(k), trace: k === "empty" ? p.trace : p.trace }));
    toast.undo(tr(`เปลี่ยนเป็น${ROOM_PRESETS[k]()}`, `Switched to ${ROOM_PRESETS[k]()}`), () => undo(), { label: tr("ย้อนกลับ", "Undo") });
  };
  // ── คีย์ลัด: Ctrl+Z/Y · Delete · Ctrl+D ทำซ้ำ · K ตั้งจุด · เว้นวรรค เล่น
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const key = shortcutKey(e);
      if (e.ctrlKey || e.metaKey) {
        if (key === "z" && !e.shiftKey) { e.preventDefault(); undo(); } else if (key === "y" || (key === "z" && e.shiftKey)) { e.preventDefault(); redo(); } else if (key === "d") { e.preventDefault(); duplicateSel(); }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") { if (sel) { e.preventDefault(); removeSel(); } }
      else if (key === "k") keyNow();
      else if (e.key === " ") { e.preventDefault(); setPlaying((v) => !v); }
      else if (key === "v") setTool("select"); else if (key === "w") setTool("wall"); else if (key === "m") setTool("measure");
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  // ── แตะจอกล้องเพื่อโฟกัส: หาคนที่อยู่ใกล้จุดแตะที่สุดตามแนวนอน
  const tapFocus = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cam) return;
    const r = e.currentTarget.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width * 2 - 1;
    const half = camFov(cam, view.video).h / 2;
    let best: FilmActor | null = null, bd = 0.35;
    for (const a of view.actors) {
      const off = wrap((Math.atan2(a.y - cam.y, a.x - cam.x) * 180) / Math.PI - cam.pan);
      if (Math.abs(off) > half) continue;
      const sx = Math.tan(rad(off)) / Math.tan(rad(half)), d = Math.abs(sx - fx);
      if (d < bd) { bd = d; best = a; }
    }
    if (best) { moveObj(cam.id, { focus: best.id }); toast.success(tr(`กล้อง ${cam.name} โฟกัสที่${best.name}`, `Camera ${cam.name} focused on ${best.name}`)); }
  };

  // ── ช็อตลิสต์ → สตอรี่บอร์ด (ภาพจากจอ 3D) + Excel
  const rows = plan.shots.map((s, i) => shotRow(plan, s, i));
  const printBoard = async () => {
    if (!plan.shots.length) { toast.error(tr("ยังไม่มีช็อต — กด \"+ เก็บช็อต\" ก่อน", "No shots yet — press \"+ Add shot\" first")); return; }
    setBoarding(true);
    try {
      const st = stageRef.current;
      const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
      const cells = plan.shots.map((s, i) => {
        const img = st ? st.snapshot(planAt(plan, s.t), s.cam, s.t, 520) : null; const r = rows[i];
        return `<td style="width:50%;padding:6px;vertical-align:top"><div style="border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;background:#0b0f17">${img ? `<img src="${img}" style="display:block;width:100%">` : `<div style="height:120px;color:#94a3b8;font:12px sans-serif;display:flex;align-items:center;justify-content:center">${esc(tr("ไม่มีภาพ (เครื่องนี้แสดง 3D ไม่ได้)", "No image (3D unavailable)"))}</div>`}</div>
          <div style="font:600 12px sans-serif;margin-top:4px">${r.no}. ${esc(r.name)} · ${esc(tr("กล้อง", "Cam"))} ${esc(r.cam)} · ${fmt1(r.t)} ${esc(tr("วิ", "s"))}</div>
          <div style="font:11px sans-serif;color:#475569">${esc(r.size)} · ${esc(r.lens)} · ${esc(r.rig)} · ${esc(r.move)}${r.who ? ` · ${esc(r.who)}` : ""}</div>
          ${r.note ? `<div style="font:11px sans-serif;color:#334155">${esc(r.note)}</div>` : ""}</td>`;
      });
      const pages: string[] = [];
      for (let i = 0; i < cells.length; i += 8) {
        const trs: string[] = [];
        for (let j = i; j < Math.min(i + 8, cells.length); j += 2) trs.push(`<tr>${cells[j]}${cells[j + 1] ?? "<td></td>"}</tr>`);
        pages.push(`<div style="page-break-after:always"><h2 style="font:700 16px sans-serif;margin:0 0 6px">${esc(tr("สตอรี่บอร์ด", "Storyboard"))} — ${esc(tr("วางแผนถ่ายหนัง", "Film planner"))} (${Math.floor(i / 8) + 1}/${Math.ceil(cells.length / 8)})</h2><div style="font:11px sans-serif;color:#64748b;margin-bottom:4px">${plan.video.fps} fps · ${esc(ASPECTS.find((a) => a.key === plan.video.aspect)?.label() ?? "")} · ${esc(FILM_SENSORS[plan.video.sensor].label())}</div><table style="width:100%;border-collapse:collapse">${trs.join("")}</table></div>`);
      }
      const { printReportHtmlInNewWindow } = await import("@/components/report");
      printReportHtmlInNewWindow(pages.join(""));
    } catch { toast.error(tr("เปิดหน้าพิมพ์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't open the print page — try again")); }
    setBoarding(false);
  };
  const exportShots = async () => {
    if (!rows.length) { toast.error(tr("ยังไม่มีช็อต", "No shots yet")); return; }
    try {
      const { exportTable } = await import("@/lib/export");
      const data = rows.map((r) => ({ ...r, t: fmt1(r.t) }));
      await exportTable({ format: "excel", filename: "film-shot-list", rows: data, context: { entityType: "film_shot_list", mode: "visible", totalRows: data.length },
        columns: [{ key: "no", header: "#" }, { key: "name", header: tr("ชื่อช็อต", "Shot") }, { key: "cam", header: tr("กล้อง", "Camera") }, { key: "t", header: tr("เวลา (วิ)", "Time (s)") }, { key: "size", header: tr("ขนาดภาพ", "Shot size") },
          { key: "lens", header: tr("เลนส์", "Lens") }, { key: "rig", header: tr("อุปกรณ์", "Rig") }, { key: "move", header: tr("การเคลื่อนกล้อง", "Movement") }, { key: "subject", header: tr("ตัวหลัก", "Subject") }, { key: "who", header: tr("ในเฟรม", "In frame") }, { key: "note", header: tr("โน้ต", "Note") }] });
    } catch { toast.error(tr("ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง", "Export failed — try again")); }
  };

  // ── รูปแปลนวาดทับ (ย่อเหลือ ~1000px เก็บในแผน)
  const fileRef = useRef<HTMLInputElement>(null);
  const onTraceFile = (f: File | undefined) => {
    if (!f || !/^image\/(png|jpeg|webp)$/.test(f.type)) { if (f) toast.error(tr("ใช้ได้เฉพาะรูป PNG / JPG / WEBP", "PNG / JPG / WEBP only")); return; }
    const img = new Image(); const url = URL.createObjectURL(f);
    img.onload = () => {
      const k = Math.min(1, 1000 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const src = c.toDataURL("image/jpeg", 0.7);
      if (src.length > 590_000) { toast.error(tr("รูปใหญ่เกินไป ลองรูปที่เล็กลง", "Image too large — try a smaller one")); return; }
      const b = plan.walls.length ? plan.walls.flatMap((w) => [w.a.x, w.b.x]) : [0, 8];
      change((p) => ({ ...p, trace: { src, x: Math.min(...b), y: 0, w: Math.max(4, Math.max(...b) - Math.min(...b)), opacity: 0.5 } }));
      setTool("trace");
      toast.success(tr("วางรูปแปลนแล้ว — ใส่ความกว้างจริง (ม.) ในแท็บ ฉาก แล้วใช้เครื่องมือ ผนัง วาดทับ", "Plan image placed — enter its real width (m) in the Scene tab, then draw walls over it"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast.error(tr("เปิดรูปไม่ได้", "Couldn't open the image")); };
    img.src = url;
  };

  // ───────── ชิ้นส่วนหน้าจอ
  const toolBtns = ([["select", tr("เลือก/ลาก (V)", "Select (V)"), "pointer"], ["wall", tr("ผนัง (W)", "Wall (W)"), "wall"], ["door", tr("ประตู", "Door"), "door"], ["window", tr("หน้าต่าง", "Window"), "square"], ["measure", tr("วัดระยะ (M)", "Measure (M)"), "ruler-measure"], ["trace", tr("ย้ายรูปแปลน", "Move plan image"), "photo"]] as [Tool, string, string][])
    .filter(([k]) => k !== "trace" || plan.trace);
  const toolHint: Record<Tool, string> = {
    select: tr("ลากของในผังได้ · จุดกลมเล็ก = หมุน/เล็ง · Delete ลบ · Ctrl+D ทำซ้ำ", "Drag items · small handles rotate/aim · Delete removes · Ctrl+D duplicates"),
    wall: tr("คลิกทีละจุดเพื่อวาดผนังต่อกัน · ดับเบิลคลิกหรือ Esc = จบเส้น · ดูดติดมุมเดิม", "Click point by point · double-click or Esc to finish · snaps to corners"),
    door: tr("คลิกบนผนังเพื่อใส่ประตู", "Click a wall to add a door"), window: tr("คลิกบนผนังเพื่อใส่หน้าต่าง", "Click a wall to add a window"),
    measure: tr("กดค้างแล้วลากเพื่อวัดระยะ", "Press and drag to measure"), trace: tr("ลากรูปแปลนให้ตรงตำแหน่ง", "Drag the plan image into place"),
  };
  const planBox = (
    <div className="rounded-xl border border-slate-200 bg-white p-2">
      <div className="mb-1.5 flex flex-wrap items-center gap-1">
        {toolBtns.map(([k, l, ic]) => (
          <button key={k} type="button" onClick={() => setTool(k)} title={l} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${tool === k ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon name={ic} /><span className="hidden sm:inline">{l}</span></button>
        ))}
        <span className="ml-auto text-[11px] text-slate-400">{tr("ตาราง 0.5 ม.", "Grid 0.5 m")}</span>
      </div>
      <PlanSvg plan={plan} view={view} sel={sel} tool={tool} camId={camId} t={t}
        onSelect={(s) => { setSel(s); if (s && !wide) setMTab("detail"); if (s && wide) setTab("detail"); }}
        onMove={(id, patch, key) => moveObj(id, patch, key)}
        onWallAdd={(a, b) => { if (plan.walls.length >= MAX.walls) { toast.error(tr(`ผนังได้สูงสุด ${MAX.walls} เส้น`, `Up to ${MAX.walls} walls`)); return; } change((p) => ({ ...p, walls: [...p.walls, { id: newId(), a, b }] })); }}
        onOpening={(wall, tt) => { if (plan.openings.length >= MAX.openings) return; const o = { id: newId(), wall, t: tt, w: tool === "door" ? 0.9 : 1.4, kind: tool === "door" ? "door" as const : "window" as const }; change((p) => ({ ...p, openings: [...p.openings, o] })); setSel({ kind: "opening", id: o.id }); }}
        onVertex={(ends, q, key) => change((p) => ({ ...p, walls: p.walls.map((w) => { const e = ends.filter(([id]) => id === w.id); return e.length ? { ...w, ...Object.fromEntries(e.map(([, end]) => [end, q])) } : w; }) }), key)}
        onTrace={(x, y, key) => change((p) => (p.trace ? { ...p, trace: { ...p.trace, x, y } } : p), key)}
        onCamPick={(id) => setCamId(id)} />
      <div className="mt-1 text-[11px] text-slate-500">{toolHint[tool]}</div>
    </div>
  );

  const camTabs = (
    <div className="flex flex-wrap items-center gap-1">
      {plan.cams.map((c) => (
        <button key={c.id} type="button" onClick={() => setCamId(c.id)} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${c.id === camId ? "border-slate-800 bg-slate-800 font-medium text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
          <span className="h-2 w-2 rounded-full" style={{ background: camColor(plan, c.id) }} />{tr("กล้อง", "Cam")} {c.name}
        </button>
      ))}
      <button type="button" onClick={() => addCam()} disabled={plan.cams.length >= MAX.cams} className="h-7 rounded-md border border-dashed border-slate-300 px-2 text-[12px] text-slate-600 hover:bg-slate-50 disabled:opacity-40">{tr("+ กล้อง", "+ Camera")}</button>
    </div>
  );
  const V = plan.video;
  const setVideo = (patch: Partial<FilmPlan["video"]>) => change((p) => ({ ...p, video: { ...p.video, ...patch } }));
  const videoBar = (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
      <select aria-label="fps" className={selCls} value={V.fps} onChange={(e) => setVideo({ fps: Number(e.target.value) })}>{FPS_LIST.map((f) => <option key={f} value={f}>{f} fps</option>)}</select>
      <select aria-label={tr("ชัตเตอร์", "Shutter")} className={selCls} value={V.angle} onChange={(e) => setVideo({ angle: Number(e.target.value) })}>{ANGLE_LIST.map((a) => <option key={a} value={a}>{tr("ชัตเตอร์", "Shutter")} {a}° ({`1/${Math.round((360 * V.fps) / a)}`})</option>)}</select>
      {V.sensor === "phone" ? <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-600">T1.8 ({tr("มือถือ", "phone")})</span>
        : <select aria-label="T-stop" className={selCls} value={V.tstop} onChange={(e) => setVideo({ tstop: Number(e.target.value) })}>{T_LIST.map((x) => <option key={x} value={x}>T{x}</option>)}</select>}
      <select aria-label="ND" className={selCls} value={V.nd} onChange={(e) => setVideo({ nd: Number(e.target.value) })}>{ND_LIST.map((x) => <option key={x} value={x}>{x ? `ND ${x.toFixed(1)}` : tr("ไม่ใส่ ND", "No ND")}</option>)}</select>
      <select aria-label="ISO" className={selCls} value={V.iso} onChange={(e) => setVideo({ iso: Number(e.target.value) })}>{FILM_ISO.map((x) => <option key={x} value={x}>ISO {x}</option>)}</select>
      <select aria-label={tr("ตัวกล้อง", "Body")} className={selCls} value={V.sensor} onChange={(e) => setVideo({ sensor: e.target.value as FilmSensor })}>{(Object.keys(FILM_SENSORS) as FilmSensor[]).map((k) => <option key={k} value={k}>{FILM_SENSORS[k].label()}</option>)}</select>
      <select aria-label={tr("สัดส่วนจอ", "Aspect")} className={selCls} value={V.aspect} onChange={(e) => setVideo({ aspect: e.target.value as Aspect })}>{ASPECTS.map((a) => <option key={a.key} value={a.key}>{a.label()}</option>)}</select>
      {expo && <span className={`rounded-md px-2 py-1 font-medium ${expo.tone === "ok" ? "bg-emerald-50 text-emerald-700" : expo.tone === "warn" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>{expo.label}</span>}
      {expo && expo.tone !== "ok" && cam && V.sensor !== "phone" && <button type="button" className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50" onClick={() => setVideo({ nd: suggestNd(view, cam) })}>{tr(`ใส่ ND ${suggestNd(view, cam).toFixed(1)}`, `Use ND ${suggestNd(view, cam).toFixed(1)}`)}</button>}
    </div>
  );
  const dofLine = cam && expo && (
    <div className="text-[12px] text-slate-500">
      {expo.dof ? tr(`ชัด ${fmt1(expo.dof.near)} – ${expo.dof.far === Infinity ? "∞" : fmt1(expo.dof.far)} ม.`, `Sharp ${fmt1(expo.dof.near)} – ${expo.dof.far === Infinity ? "∞" : fmt1(expo.dof.far)} m`) : tr("ยังไม่ได้เลือกจุดโฟกัส", "No focus point")}
      {" · "}{tr(`แสงที่ตัวหลัก ~${expo.lux} ลักซ์`, `~${expo.lux} lux on subject`)}
      {(() => { const b = backRoom(view, cam); return b != null ? ` · ${tr(`ถอยกล้องได้อีก ${fmt1(b)} ม.`, `${fmt1(b)} m room behind camera`)}` : ""; })()}
    </div>
  );
  const camBox = (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2">
      {camTabs}
      <div className="relative overflow-hidden rounded-lg bg-slate-900" onClick={tapFocus} title={tr("แตะคนในจอเพื่อโฟกัส", "Tap a person to focus")}>
        {ok3d ? <Film3D plan={view} camId={camId} t={t} stageRef={stageRef} onFail={() => { setOk3d(false); toast.error(tr("เครื่องนี้แสดงภาพ 3D ไม่ได้ — ยังใช้ผัง/ช็อตลิสต์/ตัวตรวจได้ตามปกติ", "3D isn't available on this device — plan, shot list and checks still work")); }} />
          : <div className="flex aspect-video items-center justify-center p-4 text-center text-[12px] text-slate-300">{tr("เครื่องนี้แสดงภาพ 3D ไม่ได้ — ใช้ผังด้านข้างวางกล้องได้ตามปกติ", "3D isn't available — use the plan to place cameras")}</div>}
        {cam && shotNow && (
          <div className="pointer-events-none absolute left-2 top-2 rounded bg-slate-900/70 px-2 py-0.5 text-[11px] text-white">
            {tr("กล้อง", "Cam")} {cam.name} · {Math.round(cam.lens)}mm · {SHOT_SIZES[shotNow.size]()}{shotNow.subject ? ` · ${shotNow.subject.name}` : ""}{cam.focus ? ` · ${tr("โฟกัส", "focus")} ${view.actors.find((a) => a.id === cam.focus)?.name ?? ""}` : ""}
          </div>
        )}
        <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-amber-300/90 px-1.5 py-0.5 text-[10px] text-amber-950">{tr("แตะคนเพื่อโฟกัส", "Tap a person to focus")}</div>
      </div>
      {videoBar}
      {dofLine}
    </div>
  );
  const animIds = plan.tracks.map((x) => x.id);
  const timeline = (
    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-2">
      <div className="flex items-center gap-2">
        <button type="button" className={btn} onClick={() => { if (!playing && t >= plan.duration) setT(0); setPlaying((v) => !v); }} aria-label={playing ? tr("หยุด", "Pause") : tr("เล่น", "Play")}><Icon name={playing ? "player-pause" : "player-play"} /></button>
        <input type="range" min={0} max={plan.duration} step={0.1} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} className="min-w-0 flex-1 accent-indigo-600" aria-label={tr("เวลา", "Time")} />
        <span className="w-16 text-right text-[12px] font-medium tabular-nums text-slate-700">{fmt1(t)} / {plan.duration} {tr("วิ", "s")}</span>
        <button type="button" className={btn} onClick={keyNow} title={tr("ตั้งจุดให้ของที่เลือก ณ เวลานี้ (K)", "Set a key for the selection at this time (K)")}>◆ {tr("ตั้งจุด", "Key")}</button>
      </div>
      {animIds.length > 0 ? animIds.map((id) => {
        const o = findObj(plan, id); const tk = plan.tracks.find((x) => x.id === id)!; if (!o) return null;
        const label = "pan" in o ? `${tr("กล้อง", "Cam")} ${o.name}` : o.name;
        return (
          <div key={id} className="flex items-center gap-2">
            <button type="button" onClick={() => setSel({ kind: "pan" in o ? "cam" : "power" in o ? "light" : "look" in o ? "actor" : "prop", id })} className="w-24 truncate text-left text-[11px] text-slate-600 hover:text-indigo-700">{label}</button>
            <div className="relative h-4 flex-1 rounded bg-slate-100">
              {tk.keys.length >= 2 && <div className="absolute top-1.5 h-1 rounded bg-indigo-200" style={{ left: `${(tk.keys[0].t / plan.duration) * 100}%`, width: `${((tk.keys[tk.keys.length - 1].t - tk.keys[0].t) / plan.duration) * 100}%` }} />}
              {tk.keys.map((k) => <button key={k.t} type="button" title={`${fmt1(k.t)} ${tr("วิ", "s")}`} onClick={() => { setPlaying(false); setT(k.t); }} className="absolute top-0.5 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-indigo-600" style={{ left: `${(k.t / plan.duration) * 100}%` }} />)}
              <div className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-0.5 bg-rose-500" style={{ left: `${(t / plan.duration) * 100}%` }} />
            </div>
          </div>
        );
      }) : <div className="text-[11px] text-slate-500">{tr("ยังไม่มีการเคลื่อนไหว — เลือกนักแสดง/กล้อง กด ◆ ตั้งจุด แล้วเลื่อนเวลา ลากไปที่ใหม่ (ระบบตั้งจุดให้เอง) · กดเล่นดูเป็นวิดีโอร่าง", "No movement yet — select an actor/camera, press ◆ Key, move the time and drag it somewhere new (keys are added automatically) · press play for an animatic")}</div>}
    </div>
  );

  // ── คลังของ (ซ้าย)
  const library = (
    <div className="space-y-2">
      <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{tr("นักแสดง", "Actors")}</div>
        <div className="flex flex-wrap gap-1">{(Object.keys(LOOKS) as ActorLook[]).map((k) => <button key={k} type="button" className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] hover:bg-slate-50" onClick={() => addActor(k)}>+ {LOOKS[k].label()}</button>)}</div>
      </div>
      <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{tr("กล้อง", "Cameras")}</div>
        <div className="flex flex-wrap gap-1">{(Object.keys(RIGS) as CamRig[]).map((k) => <button key={k} type="button" className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] hover:bg-slate-50" onClick={() => addCam(k)}>+ {RIGS[k]()}</button>)}</div>
      </div>
      <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{tr("ไฟ", "Lights")}</div>
        <div className="flex flex-wrap gap-1">{(Object.keys(FILM_LIGHTS) as FilmLightType[]).map((k) => <button key={k} type="button" className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] hover:bg-slate-50" onClick={() => addLight(k)}>+ {FILM_LIGHTS[k].label()}</button>)}</div>
      </div>
      {PROP_GROUPS.map((g) => (
        <div key={g.key}>
          <div className="mb-1 text-[11px] font-medium text-slate-500">{g.label()}</div>
          <div className="flex flex-wrap gap-1">{(Object.keys(PROPS) as PropKind[]).filter((k) => k !== "model" && PROPS[k].group === g.key).map((k) => <button key={k} type="button" className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] hover:bg-slate-50" onClick={() => addProp(k)}>{PROPS[k].label()}</button>)}</div>
        </div>
      ))}
      <button type="button" className="w-full rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-[12px] font-medium text-indigo-700 hover:bg-indigo-100" onClick={() => setPick(true)}>{tr("+ จากคลังโมเดล 3D", "+ From 3D model library")}</button>
    </div>
  );

  // ── แผงรายละเอียดของที่เลือก
  const selObj = sel ? findObj(plan, sel.id) : null;
  const selView = sel ? findObj(view, sel.id) : null;
  const selTrack = sel ? plan.tracks.find((x) => x.id === sel.id) : undefined;
  const nameInput = (o: { id: string; name: string }) => <input className={`${inp} w-full`} value={o.name} maxLength={40} onChange={(e) => moveObj(o.id, { name: e.target.value }, `name:${o.id}`)} aria-label={tr("ชื่อ", "Name")} />;
  const keysBox = sel && selTrack && (
    <div className="rounded-lg bg-violet-50 p-2 text-[12px]">
      <div className="mb-1 font-medium text-violet-800">{tr(`การเคลื่อนไหว ${selTrack.keys.length} จุด`, `${selTrack.keys.length} key${selTrack.keys.length === 1 ? "" : "s"}`)}</div>
      <div className="flex flex-wrap gap-1">
        {selTrack.keys.map((k) => (
          <span key={k.t} className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-white px-1.5 py-0.5">
            <button type="button" onClick={() => setT(k.t)}>◆ {fmt1(k.t)} {tr("วิ", "s")}</button>
            <button type="button" aria-label={tr("ลบจุด", "Remove key")} className="text-slate-400 hover:text-rose-600" onClick={() => change((p) => removeKey(p, sel.id, k.t))}><Icon name="x" /></button>
          </span>
        ))}
      </div>
      <button type="button" className="mt-1 text-[11px] text-violet-700 underline" onClick={() => { change((p) => ({ ...p, tracks: p.tracks.filter((x) => x.id !== sel.id) })); toast.undo(tr("เอาการเคลื่อนไหวออกแล้ว", "Movement removed"), () => undo(), { label: tr("ย้อนกลับ", "Undo") }); }}>{tr("เอาการเคลื่อนไหวออกทั้งหมด", "Remove all movement")}</button>
    </div>
  );
  const actionRow = sel && ["actor", "prop", "light", "cam"].includes(sel.kind) && (
    <div className="flex gap-1.5">
      <button type="button" className={`${btn} flex-1 justify-center`} onClick={duplicateSel}><Icon name="copy" /> {tr("ทำซ้ำ", "Duplicate")}</button>
      <button type="button" className={`${btn} flex-1 justify-center`} onClick={keyNow}>◆ {tr("ตั้งจุด", "Key")}</button>
      <button type="button" className={`${btn} flex-1 justify-center border-rose-200 text-rose-700 hover:bg-rose-50`} onClick={removeSel}><Icon name="trash" /> {tr("ลบ", "Delete")}</button>
    </div>
  );
  let detail: ReactNode = (
    <div className="space-y-2 text-[12px] text-slate-500">
      <p>{tr("แตะของในผังเพื่อดู/แก้ค่า หรือเพิ่มของจากคลังด้านซ้าย", "Tap anything on the plan to edit it, or add items from the library")}</p>
      <p>{tr(`ฉากนี้มี ${plan.actors.length} นักแสดง · ${plan.cams.length} กล้อง · ${plan.lights.length} ไฟ · ${plan.props.length} ของ`, `${plan.actors.length} actors · ${plan.cams.length} cameras · ${plan.lights.length} lights · ${plan.props.length} props`)}</p>
    </div>
  );
  if (sel?.kind === "actor" && selObj && "look" in selObj) {
    const a = selObj; const others = plan.actors.filter((x) => x.id !== a.id);
    detail = (
      <div className="space-y-2">
        {nameInput(a)}
        <Chips value={a.look} options={(Object.keys(LOOKS) as ActorLook[]).map((k) => [k, LOOKS[k].label()])} onPick={(v) => moveObj(a.id, { look: v, h: LOOKS[v].h })} />
        <div className="flex flex-wrap items-center gap-1">{OUTFITS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => moveObj(a.id, { outfit: c })} className={`h-6 w-6 rounded-full border-2 ${a.outfit === c ? "border-slate-800" : "border-white ring-1 ring-slate-200"}`} style={{ background: c }} />)}</div>
        <Chips value={a.skin} options={[["light", tr("ผิวขาว", "Light")], ["tan", tr("ผิวสองสี", "Tan")], ["deep", tr("ผิวเข้ม", "Deep")]]} onPick={(v) => moveObj(a.id, { skin: v })} />
        <Chips value={a.pose} options={[["stand", tr("ยืน", "Stand")], ["sit", tr("นั่ง", "Sit")]]} onPick={(v) => moveObj(a.id, { pose: v })} />
        <Slider label={tr("ส่วนสูง", "Height")} k={`h${a.id}`} value={a.h} min={0.8} max={2.1} step={0.01} fmt={(v) => `${v.toFixed(2)} ${tr("ม.", "m")}`} onChange={(v, k) => moveObj(a.id, { h: v }, k)} />
        <Slider label={tr("หันหน้า", "Facing")} k={`t${a.id}`} value={Math.round((selView as FilmActor)?.turn ?? a.turn)} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => moveObj(a.id, { turn: v }, k)} />
        {others.length > 0 && (
          <label className="flex items-center gap-2 text-[12px] text-slate-600">{tr("เส้น 180° กับ", "180° line with")}
            <select className={selCls} value={(() => { const ax = axisPair(plan); return ax && (ax[0].id === a.id || ax[1].id === a.id) ? (ax[0].id === a.id ? ax[1].id : ax[0].id) : ""; })()} onChange={(e) => change((p) => ({ ...p, axis: e.target.value ? [a.id, e.target.value] : null }))}>
              <option value="">—</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
        {keysBox}{actionRow}
      </div>
    );
  } else if (sel?.kind === "prop" && selObj && "kind" in selObj && !("pan" in selObj)) {
    const o = selObj as FilmProp;
    detail = (
      <div className="space-y-2">
        {nameInput(o)}
        <div className="text-[11px] text-slate-500">{PROPS[o.kind].label()}{o.model ? ` · ${o.model.name}` : ""}</div>
        {o.kind !== "model" && <div className="flex flex-wrap items-center gap-1">{["#7d8694", "#8a6a4a", "#d9cbb6", "#e8e6e1", "#2f4a6b", "#b5262b", "#2f6b4f", "#1c1c1c"].map((c) => <button key={c} type="button" aria-label={c} onClick={() => moveObj(o.id, { color: c })} className={`h-6 w-6 rounded-full border-2 ${(o.color ?? PROPS[o.kind].color) === c ? "border-slate-800" : "border-white ring-1 ring-slate-200"}`} style={{ background: c }} />)}</div>}
        <Slider label={tr("หมุน", "Rotate")} k={`r${o.id}`} value={Math.round(o.turn)} min={-180} max={180} step={5} fmt={(v) => `${v}°`} onChange={(v, k) => moveObj(o.id, { turn: v }, k)} />
        {o.model && <Slider label={tr("สูง", "Height")} k={`mh${o.id}`} value={o.model.h} min={1} max={600} step={1} fmt={(v) => `${v} ${tr("ซม.", "cm")}`} onChange={(v, k) => moveObj(o.id, { model: { ...o.model!, h: v } }, k)} />}
        {keysBox}{actionRow}
      </div>
    );
  } else if (sel?.kind === "light" && selObj && "power" in selObj) {
    const l = selObj as FilmLight;
    detail = (
      <div className="space-y-2">
        {nameInput(l)}
        <select className={`${selCls} w-full`} value={l.type} onChange={(e) => { const ty = e.target.value as FilmLightType; moveObj(l.id, { type: ty, k: FILM_LIGHTS[ty].k }); }}>{(Object.keys(FILM_LIGHTS) as FilmLightType[]).map((k) => <option key={k} value={k}>{FILM_LIGHTS[k].label()}</option>)}</select>
        <Chips value={l.soft ? "soft" : "hard"} options={[["soft", tr("นุ่ม (ซอฟต์บ็อกซ์)", "Soft (softbox)")], ["hard", tr("แข็ง (หน้าเปล่า)", "Hard (bare)")]]} onPick={(v) => moveObj(l.id, { soft: v === "soft" })} />
        <Slider label={tr("ความแรง", "Power")} k={`p${l.id}`} value={Math.round((selView as FilmLight)?.power ?? l.power)} min={0} max={100} step={1} fmt={(v) => `${v}%`} onChange={(v, k) => moveObj(l.id, { power: v }, k)} />
        <Slider label={tr("สีแสง", "Colour")} k={`k${l.id}`} value={l.k} min={2700} max={7500} step={100} fmt={(v) => `${v}K`} onChange={(v, k) => moveObj(l.id, { k: v }, k)} />
        <Slider label={tr("สูง", "Height")} k={`lh${l.id}`} value={l.h} min={0.3} max={4} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => moveObj(l.id, { h: v }, k)} />
        {plan.actors.length > 0 && <div className="flex flex-wrap items-center gap-1 text-[12px] text-slate-600">{tr("ส่องที่", "Aim at")} {plan.actors.map((a) => <button key={a.id} type="button" className="rounded-md border border-slate-200 px-2 py-0.5 hover:bg-slate-50" onClick={() => { const av = view.actors.find((x) => x.id === a.id) ?? a; moveObj(l.id, { ax: av.x, ay: av.y }); }}>{a.name}</button>)}</div>}
        <p className="text-[11px] text-slate-500">{tr("ลากจุดสี่เหลี่ยมในผังเพื่อเล็งไฟ", "Drag the diamond on the plan to aim")}</p>
        {keysBox}{actionRow}
      </div>
    );
  } else if (sel?.kind === "cam" && selObj && "pan" in selObj) {
    const c = selObj as FilmCam; const cv = (selView as FilmCam) ?? c; const r = shotSize(view, cv); const lensList = V.sensor === "phone" ? PHONE_LENS : LENS_LIST;
    detail = (
      <div className="space-y-2">
        <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: camColor(plan, c.id) }} />{nameInput(c)}</div>
        <div className="rounded-lg bg-slate-50 px-2 py-1.5 text-[12px] text-slate-700">{SHOT_SIZES[r.size]()}{r.subject ? ` · ${r.subject.name}` : ""}{r.inFrame.length ? ` · ${tr("ในเฟรม", "in frame")}: ${r.inFrame.map((a) => a.name).join(", ")}` : ` · ${tr("ไม่มีคนในเฟรม", "nobody in frame")}`}</div>
        <div className="flex flex-wrap gap-1">{lensList.map((x) => <button key={x} type="button" onClick={() => moveObj(c.id, { lens: x })} className={`rounded-full border px-2 py-0.5 text-[12px] ${Math.round(cv.lens) === x ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{x}mm</button>)}</div>
        <Slider label={tr("ซูม", "Zoom")} k={`ln${c.id}`} value={Math.round(cv.lens)} min={V.sensor === "phone" ? 13 : 14} max={V.sensor === "phone" ? 120 : 200} step={1} fmt={(v) => `${v}mm`} onChange={(v, k) => moveObj(c.id, { lens: v }, k)} />
        <Slider label={tr("สูง", "Height")} k={`ch${c.id}`} value={c.h} min={0.2} max={3.5} step={0.05} fmt={(v) => `${v.toFixed(2)} ${tr("ม.", "m")}`} onChange={(v, k) => moveObj(c.id, { h: v }, k)} />
        <Slider label={tr("ก้ม/เงย", "Tilt")} k={`tl${c.id}`} value={c.tilt} min={-45} max={45} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => moveObj(c.id, { tilt: v }, k)} />
        {!c.follow && <Slider label={tr("หัน", "Pan")} k={`pn${c.id}`} value={Math.round(cv.pan)} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => moveObj(c.id, { pan: v }, k)} />}
        <Chips value={c.rig} options={(Object.keys(RIGS) as CamRig[]).map((k) => [k, RIGS[k]()])} onPick={(v) => moveObj(c.id, { rig: v })} />
        <label className="flex items-center gap-2 text-[12px] text-slate-600">{tr("แพนตาม", "Follow")}
          <select className={selCls} value={c.follow ?? ""} onChange={(e) => moveObj(c.id, { follow: e.target.value || null })}><option value="">{tr("— ไม่ตาม", "— none")}</option>{plan.actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </label>
        <label className="flex items-center gap-2 text-[12px] text-slate-600">{tr("โฟกัส", "Focus")}
          <select className={selCls} value={c.focus ?? ""} onChange={(e) => moveObj(c.id, { focus: e.target.value || null })}><option value="">{tr("— อัตโนมัติ", "— auto")}</option>{plan.actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </label>
        <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={c.crossOk} onChange={(e) => moveObj(c.id, { crossOk: e.target.checked })} />{tr("ตั้งใจข้ามเส้น 180° (มีช็อตพาข้าม)", "Crossing the 180° line on purpose")}</label>
        <button type="button" className="w-full rounded-lg border border-indigo-200 bg-indigo-50 py-1.5 text-[12px] font-medium text-indigo-700 hover:bg-indigo-100" onClick={() => { setCamId(c.id); addShot(); }}>{tr("+ เก็บช็อตกล้องนี้ ณ เวลานี้", "+ Add shot from this camera now")}</button>
        {keysBox}{actionRow}
      </div>
    );
  } else if (sel?.kind === "wall") {
    const w = plan.walls.find((x) => x.id === sel.id);
    if (w) {
      const L = dist(w.a, w.b);
      detail = (
        <div className="space-y-2">
          <div className="text-[13px] font-medium text-slate-800">{tr("ผนัง", "Wall")}</div>
          <label className="flex items-center gap-2 text-[12px] text-slate-600">{tr("ยาว", "Length")}
            <input type="number" step={0.1} min={0.2} max={40} className={`${inp} w-20`} value={fmt1(L)} onChange={(e) => { const n = Number(e.target.value); if (!(n > 0.1)) return; const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L; change((p) => ({ ...p, walls: p.walls.map((x) => (x.id === w.id ? { ...x, b: { x: w.a.x + ux * n, y: w.a.y + uy * n } } : x)) }), `wl:${w.id}`); }} /> {tr("ม.", "m")}
          </label>
          <p className="text-[11px] text-slate-500">{tr("ลากจุดปลายผนังในผังเพื่อปรับ (มุมที่ต่อกันขยับตามกัน)", "Drag the wall ends on the plan (joined corners move together)")}</p>
          <button type="button" className={`${btn} w-full justify-center border-rose-200 text-rose-700 hover:bg-rose-50`} onClick={removeSel}><Icon name="trash" /> {tr("ลบผนัง (รวมประตู/หน้าต่างบนผนังนี้)", "Delete wall (and its doors/windows)")}</button>
        </div>
      );
    }
  } else if (sel?.kind === "opening") {
    const o = plan.openings.find((x) => x.id === sel.id);
    if (o) {
      const set = (patch: Partial<typeof o>, key?: string) => change((p) => ({ ...p, openings: p.openings.map((x) => (x.id === o.id ? { ...x, ...patch } : x)) }), key);
      detail = (
        <div className="space-y-2">
          <Chips value={o.kind} options={[["door", tr("ประตู", "Door")], ["window", tr("หน้าต่าง", "Window")]]} onPick={(v) => set({ kind: v })} />
          <Slider label={tr("กว้าง", "Width")} k={`ow${o.id}`} value={o.w} min={0.4} max={4} step={0.05} fmt={(v) => `${v.toFixed(2)} ${tr("ม.", "m")}`} onChange={(v, k) => set({ w: v }, k)} />
          <Slider label={tr("ตำแหน่ง", "Position")} k={`ot${o.id}`} value={o.t} min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v, k) => set({ t: v }, k)} />
          <button type="button" className={`${btn} w-full justify-center border-rose-200 text-rose-700 hover:bg-rose-50`} onClick={removeSel}><Icon name="trash" /> {tr("ลบ", "Delete")}</button>
        </div>
      );
    }
  }
  const detailPanel = <div className="space-y-2">{detail}</div>;

  const shotsPanel = (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="h-8 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[12px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40" disabled={!cam} onClick={addShot}>{tr(`+ เก็บช็อต (กล้อง ${cam?.name ?? "-"} · ${fmt1(t)} วิ)`, `+ Add shot (cam ${cam?.name ?? "-"} · ${fmt1(t)} s)`)}</button>
        <button type="button" className={btn} disabled={boarding} onClick={() => void printBoard()}><Icon name="print" /> {tr("พิมพ์สตอรี่บอร์ด", "Print storyboard")}</button>
        <button type="button" className={btn} onClick={() => void exportShots()}><Icon name="file-spreadsheet" /> Excel</button>
      </div>
      {rows.length === 0 && <p className="text-[12px] text-slate-500">{tr("ยังไม่มีช็อต — เลือกกล้อง เลื่อนเวลา แล้วกด + เก็บช็อต · ระบบบอกขนาดภาพ/ใครอยู่ในเฟรมให้เอง", "No shots yet — pick a camera, set the time, press + Add shot · shot size and who's in frame are filled in for you")}</p>}
      {plan.shots.map((s, i) => { const r = rows[i];
        const set = (patch: Partial<typeof s>, key?: string) => change((p) => ({ ...p, shots: p.shots.map((x) => (x.id === s.id ? { ...x, ...patch } : x)) }), key);
        const mv = (d: number) => change((p) => { const xs = p.shots.slice(); const j = i + d; if (j < 0 || j >= xs.length) return p; [xs[i], xs[j]] = [xs[j], xs[i]]; return { ...p, shots: xs }; });
        return (
          <div key={s.id} className="space-y-1 rounded-lg border border-slate-200 p-2">
            <div className="flex items-center gap-1.5">
              <span className="w-5 text-[12px] font-bold text-slate-700">{i + 1}</span>
              <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: camColor(plan, s.cam) }}>{r.cam}</span>
              <input className={`${inp} flex-1`} value={s.name} placeholder={tr("ชื่อช็อต เช่น มายด์เปิดประตู", "Shot name, e.g. Mind opens the door")} maxLength={60} onChange={(e) => set({ name: e.target.value }, `sn:${s.id}`)} />
            </div>
            <div className="text-[11px] text-slate-600">{r.size} · {r.lens} · {r.move} · {fmt1(r.t)} {tr("วิ", "s")}{r.who ? ` · ${r.who}` : ""}</div>
            <input className={`${inp} w-full`} value={s.note} placeholder={tr("โน้ต (บทพูด / แอ็กชัน)", "Note (dialogue / action)")} maxLength={300} onChange={(e) => set({ note: e.target.value }, `sno:${s.id}`)} />
            <div className="flex flex-wrap gap-1 text-[11px]">
              <button type="button" className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50" onClick={() => { setCamId(s.cam); setPlaying(false); setT(s.t); }}>{tr("ดูช็อตนี้", "View")}</button>
              <button type="button" className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50" onClick={() => set({ cam: camId ?? s.cam, t: Math.round(t * 10) / 10 })}>{tr("ใช้กล้อง/เวลาปัจจุบัน", "Use current cam/time")}</button>
              <button type="button" aria-label={tr("ขึ้น", "Up")} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50 disabled:opacity-30" disabled={i === 0} onClick={() => mv(-1)}><Icon name="chevron-up" /></button>
              <button type="button" aria-label={tr("ลง", "Down")} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50 disabled:opacity-30" disabled={i === plan.shots.length - 1} onClick={() => mv(1)}><Icon name="chevron-down" /></button>
              <button type="button" className="ml-auto rounded border border-rose-200 px-1.5 py-0.5 text-rose-700 hover:bg-rose-50" onClick={() => { change((p) => ({ ...p, shots: p.shots.filter((x) => x.id !== s.id) })); toast.undo(tr("ลบช็อตแล้ว", "Shot deleted"), () => undo(), { label: tr("ย้อนกลับ", "Undo") }); }}>{tr("ลบ", "Delete")}</button>
            </div>
          </div>
        ); })}
    </div>
  );
  const levelCls: Record<FilmCheck["level"], [string, string, string]> = { bad: ["border-rose-200 bg-rose-50", "bg-rose-600 text-white", tr("ปัญหา", "Issue")], warn: ["border-amber-200 bg-amber-50", "bg-amber-300 text-amber-950", tr("ระวัง", "Watch")], tip: ["border-slate-200 bg-slate-50", "bg-slate-200 text-slate-700", tr("แนะนำ", "Tip")] };
  const checksPanel = (
    <div className="space-y-1.5">
      <p className="text-[11px] text-slate-500">{tr("ตรวจเองทุกครั้งที่ขยับ: เส้น 180° · กฎ 30° · ช็อตครบทุกคน · ขาตั้งไฟ/กล้องติดเฟรม · คนเดินหลุดเฟรม · กล้องนอกห้อง · สีไฟ · แสง", "Checked on every change: 180° line · 30° rule · coverage · stands/cameras in frame · walking out of frame · camera outside room · colour · exposure")}</p>
      {checks.length === 0 && <div className="rounded-lg bg-emerald-50 p-2 text-[12px] text-emerald-700">{tr("ไม่พบปัญหา", "No issues found")}</div>}
      {checks.map((c) => { const [box, badge, label] = levelCls[c.level];
        return (
          <div key={c.id} className={`flex gap-2 rounded-lg border p-2 ${box}`}>
            <span className={`h-fit shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${badge}`}>{label}</span>
            <div className="min-w-0 flex-1">
              <button type="button" className="text-left text-[12px] font-medium text-slate-800 hover:underline" onClick={() => { if (!c.target) return; const o = findObj(plan, c.target); if (o) { const kind: Kind = "pan" in o ? "cam" : "power" in o ? "light" : "look" in o ? "actor" : "prop"; setSel({ kind, id: c.target }); if (kind === "cam") setCamId(c.target); if (wide) setTab("detail"); else setMTab("detail"); } }}>{c.title}</button>
              <div className="text-[11px] text-slate-600">{c.desc}</div>
              {c.fix === "crossOk" && c.target && <button type="button" className="mt-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-50" onClick={() => moveObj(c.target!, { crossOk: true })}>{tr("ตั้งใจข้าม", "Intended")}</button>}
            </div>
          </div>
        ); })}
    </div>
  );
  const scenePanel = (
    <div className="space-y-3">
      <Section title={tr("ห้อง", "Room")}>
        <select className={`${selCls} w-full`} value="" onChange={(e) => { if (e.target.value) setRoom(e.target.value as RoomPreset); }}>
          <option value="">{tr("เปลี่ยนเป็นห้องสำเร็จรูป…", "Switch to a ready-made room…")}</option>
          {(Object.keys(ROOM_PRESETS) as RoomPreset[]).map((k) => <option key={k} value={k}>{ROOM_PRESETS[k]()}</option>)}
        </select>
        <Slider label={tr("ฝ้าสูง", "Ceiling")} k="wallH" value={plan.wallH} min={2} max={6} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => change((p) => ({ ...p, wallH: v }), k)} />
        <div className="flex flex-wrap items-center gap-1 text-[12px] text-slate-600">{tr("สีผนัง", "Walls")} {["#ede6da", "#ffffff", "#d9dde3", "#c9b79c", "#8aa39b", "#2f3a4e", "#b9483a"].map((c) => <button key={c} type="button" aria-label={c} onClick={() => change((p) => ({ ...p, wallColor: c }))} className={`h-6 w-6 rounded-full border-2 ${plan.wallColor === c ? "border-slate-800" : "border-white ring-1 ring-slate-200"}`} style={{ background: c }} />)}</div>
        <Chips value={plan.floor} options={[["wood", tr("พื้นไม้", "Wood")], ["tile", tr("กระเบื้อง", "Tile")], ["concrete", tr("ปูน", "Concrete")], ["carpet", tr("พรม", "Carpet")]]} onPick={(v) => change((p) => ({ ...p, floor: v }))} />
      </Section>
      <Section title={tr("เวลา / แดด / ไฟห้อง", "Time / sun / room lights")}>
        <Chips value={plan.tod} options={(Object.keys(TODS) as TimeOfDay[]).map((k) => [k, TODS[k].label()])} onPick={(v) => change((p) => ({ ...p, tod: v }))} />
        {plan.tod !== "night" && <Slider label={tr("ทิศแดด", "Sun dir")} k="sunAz" value={plan.sunAz} min={-180} max={180} step={5} fmt={(v) => `${v}°`} onChange={(v, k) => change((p) => ({ ...p, sunAz: v }), k)} />}
        <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={plan.roomLights} onChange={(e) => change((p) => ({ ...p, roomLights: e.target.checked }))} />{tr("เปิดไฟห้อง (เพดาน)", "Room (ceiling) lights on")}</label>
      </Section>
      <Section title={tr("รูปแปลนสถานที่ (วาดผนังทับ)", "Location floor plan (trace)")} open={!!plan.trace}>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { onTraceFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className={`${btn} w-full justify-center`} onClick={() => fileRef.current?.click()}><Icon name="upload" /> {plan.trace ? tr("เปลี่ยนรูปแปลน", "Replace plan image") : tr("เลือกรูปแปลน / รูปถ่ายแปลน", "Choose a plan image")}</button>
        {plan.trace && <>
          <label className="flex items-center gap-2 text-[12px] text-slate-600">{tr("กว้างจริง", "Real width")}<input type="number" step={0.1} min={0.5} max={100} className={`${inp} w-20`} value={plan.trace.w} onChange={(e) => { const n = Number(e.target.value); if (n > 0.4) change((p) => (p.trace ? { ...p, trace: { ...p.trace, w: n } } : p), "trw"); }} />{tr("ม.", "m")}</label>
          <Slider label={tr("จาง", "Opacity")} k="tro" value={plan.trace.opacity} min={0.05} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v, k) => change((p) => (p.trace ? { ...p, trace: { ...p.trace, opacity: v } } : p), k)} />
          <button type="button" className="text-[12px] text-rose-700 underline" onClick={() => { change((p) => ({ ...p, trace: null })); toast.undo(tr("เอารูปแปลนออกแล้ว", "Plan image removed"), () => undo(), { label: tr("ย้อนกลับ", "Undo") }); }}>{tr("เอารูปแปลนออก", "Remove plan image")}</button>
        </>}
        <p className="text-[11px] text-slate-500">{tr("รูปเก็บไว้ในแผนนี้ (ย่อให้เล็ก) · ใช้เครื่องมือ \"ย้ายรูปแปลน\" ลากให้ตรง แล้ววาดผนังทับ", "The image is stored in this plan (downsized) · use \"Move plan image\" to align, then draw walls over it")}</p>
      </Section>
      <Section title={tr("ความยาวซีน", "Scene length")}>
        <Slider label={tr("ยาว", "Length")} k="dur" value={plan.duration} min={1} max={DURATION_MAX} step={1} fmt={(v) => `${v} ${tr("วิ", "s")}`} onChange={(v, k) => change((p) => ({ ...p, duration: v }), k)} />
      </Section>
    </div>
  );
  const rightTabs = ([["detail", tr("รายละเอียด", "Details")], ["shots", tr(`ช็อต ${plan.shots.length}`, `Shots ${plan.shots.length}`)], ["checks", tr(`ตรวจ ${checks.filter((c) => c.level !== "tip").length || ""}`, `Checks ${checks.filter((c) => c.level !== "tip").length || ""}`)], ["scene", tr("ฉาก", "Scene")]] as const);
  const panelOf = (k: string) => (k === "detail" ? detailPanel : k === "shots" ? shotsPanel : k === "checks" ? checksPanel : scenePanel);
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <StudioSetupsMenu s={plan} kit={FILM_KIT} openId={openId} onLoad={(v: FilmPlan, label: string) => { change(() => cleanPlan(v)); setT(0); setSel(null); toast.undo(tr(`เปิดแผน "${label}" แล้ว`, `Opened plan "${label}"`), () => undo(), { label: tr("ย้อนกลับ", "Undo") }); }} />
      <button type="button" onClick={undo} disabled={!canUndo} className={btn} title={tr("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")}><Icon name="arrow-back-up" /> {tr("ย้อน", "Undo")}</button>
      <button type="button" onClick={redo} disabled={!canRedo} className={btn} title={tr("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")}><Icon name="arrow-forward-up" /> {tr("ทำซ้ำ", "Redo")}</button>
      <button type="button" className={btn} onClick={() => { change(() => defaultPlan()); setT(0); setSel(null); toast.undo(tr("เริ่มฉากตัวอย่างใหม่", "Started a fresh sample scene"), () => undo(), { label: tr("ย้อนกลับ", "Undo") }); }}><Icon name="refresh" /> {tr("ฉากตัวอย่าง", "Sample scene")}</button>
    </div>
  );
  const picker = pick && <ModelPicker open={pick} onClose={() => setPick(false)} title={tr("เลือกของจากคลังโมเดล 3D", "Pick from the 3D model library")} placeLabel={tr("วางในฉาก", "Place in scene")}
    onPick={(m) => { setPick(false); addProp("model", { ref: m.model_ref, name: tr(m.name, m.name_en || m.name), h: Number(m.h) || 50 }); }} />;

  if (!wide) {
    // มือถือ: จอกล้อง + ไทม์ไลน์ อยู่บน · แท็บ ผัง / รายละเอียด / ช็อต / ตรวจ / ฉาก
    const mt = ([["plan", tr("ผัง", "Plan")], ...rightTabs] as [string, string][]);
    return (
      <div className="space-y-2">
        {toolbar}
        {camBox}
        {timeline}
        <div className="flex gap-1 overflow-x-auto" role="tablist">
          {mt.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={mTab === k} onClick={() => setMTab(k as typeof mTab)} className={`h-10 shrink-0 flex-1 whitespace-nowrap rounded-lg border px-3 text-[13px] ${mTab === k ? "border-slate-800 bg-slate-800 font-medium text-white" : "border-slate-200 bg-white text-slate-700"}`}>{l}</button>)}
        </div>
        {mTab === "plan" ? <>{planBox}<details className="rounded-xl border border-slate-200 bg-white p-2"><summary className="cursor-pointer text-[13px] font-medium text-slate-700">{tr("+ เพิ่มของ / นักแสดง / ไฟ / กล้อง", "+ Add props / actors / lights / cameras")}</summary><div className="pt-2">{library}</div></details></>
          : <div className="rounded-xl border border-slate-200 bg-white p-3">{panelOf(mTab)}</div>}
        {picker}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {toolbar}
      <div className="grid grid-cols-[210px_minmax(0,1fr)_340px] items-start gap-3">
        <aside className="sticky top-2 max-h-[calc(100vh-1rem)] overflow-auto rounded-xl border border-slate-200 bg-white p-2.5">
          <div className="mb-2 text-[13px] font-medium text-slate-800">{tr("คลังของ", "Library")}</div>
          {library}
          <p className="mt-2 text-[10px] leading-snug text-slate-400">{tr("นักแสดง/เฟอร์นิเจอร์เป็นรูปทรงที่ระบบสร้างเอง (ไม่ติดลิขสิทธิ์) · ของสวยขึ้นได้โดยอัปโหลดเข้าคลังโมเดล 3D กลาง", "Actors/furniture are built-in shapes (no licence issues) · upload nicer models to the central 3D library")}</p>
        </aside>
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {planBox}
            <div className="space-y-3">{camBox}{timeline}</div>
          </div>
        </div>
        <aside className="sticky top-2 max-h-[calc(100vh-1rem)] space-y-2 overflow-auto rounded-xl border border-slate-200 bg-white p-2.5">
          <div className="flex gap-1" role="tablist">
            {rightTabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-8 flex-1 rounded-lg border text-[12px] ${tab === k ? "border-slate-800 bg-slate-800 font-medium text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{l}</button>)}
          </div>
          {panelOf(tab)}
        </aside>
      </div>
      {picker}
    </div>
  );
}
