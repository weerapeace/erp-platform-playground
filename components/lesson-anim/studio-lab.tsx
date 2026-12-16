"use client";

/**
 * 🎬 สตูดิโอจำลองตัวเต็ม (Master Class) — จัดไฟหลายดวงแล้วดูผลบนจอกล้องทันที
 *   ผังบน (ลากไฟ/ตัวคุม/กล้องได้) · มองด้านข้าง (ลากความสูงไฟ) · จอกล้อง (ทิศเงา · นุ่ม/แข็ง · สว่าง/มืด · สีแสง · แววตา · แถบสะท้อนบนของเงา)
 *   ตัวเลขช่างไฟ: อัตราส่วนไฟ · ค่ารูรับแสงแนะนำ · รายการอุปกรณ์ · สูตรไฟสำเร็จรูป 16 สูตร พร้อมเหตุผล
 *   ย้อนกลับ/ทำซ้ำ (ปุ่ม + Ctrl+Z / Ctrl+Y) · จำชุดล่าสุดในเครื่อง (ของส่วนตัว ไม่ใช่การบันทึกจริง)
 *   กติกา/ตัวคำนวณแสง = lib/studio-light.ts · ใช้ที่ /misc/learn/studio และภาพสอน preset "studio-lab"
 *   เจ้าของเลือก 2026-11-28 (แบบ widget + ข้อ 1 มุมข้าง · 2 ตัวเลขช่างไฟ · 3 แววตา · 4 รายการอุปกรณ์ · 6 3D = รอบถัดไป)
 * คู่มือ docs/studio-sim.md
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { shortcutKey } from "@/lib/shortcut-key";
import { tr } from "@/lib/lang";
import { useToast } from "@/components/toast";
import { buildStudioPrintBody } from "./studio-print";
import { StudioSetupsMenu } from "./studio-setups";
import { soloResult, svgToCanvas, useCameraTools } from "./studio-tools";
import { Studio3D, webglAvailable } from "./studio-3d";
import { SAFE_ZONES } from "@/lib/promo-video/render";
import nextDynamic from "next/dynamic";
// ป๊อปอัปเลือกโมเดลกลาง (คลังโมเดล 3D กลาง · รอบ 2) — โหลดเมื่อกด
const ModelPicker = nextDynamic(() => import("@/components/model-library/picker").then((m) => m.ModelPicker), { ssr: false });
import { BackdropDefs, BackdropPicker, LightGlyph, ModPicker, TypePicker, backdropFill } from "./studio-glyphs";
import {
  BACKDROPS, BAG_COLORS, BAG_MATERIALS, BAG_SHAPES, CONTROLS, F_LIST, ISO_LIST, LIGHT_TYPES, MAX_ITEMS, POSES, RECIPES, SHUTTER_LIST, SKIES, SKIN, SUBJECTS, sunElevation,
  EXTRA_KINDS, MAX_EXTRAS, MAX_SHOTS, applyShot, captureShot, newId, shotInfo, shotLetter, type ExtraKind, type StudioExtra, type StudioShot,
  FRAMES, PHONE_F, SENSORS, fitDistance, frameRect, sensorOf, subjectScale, type FrameRatio, type SensorKind,
  applyRecipe, backdropOf, cameraResult, lightRgb, withCamera, RGB_PRESETS, type CameraResult, cleanSetup, computeStudio, defaultSetup, explain, fitMod, gearList, kelvinRgb, modSpec, newControl, newLight, planXZ, ratioText, shadeAt,
  type BagMaterial, type BagShape, type ControlKind, type LightType, type ModifierKey, type StudioControl, type StudioItem,
  type SkyKind, type StudioLight, type StudioRecipe, type StudioResult, type StudioSetup, type SubjectKind, type V3,
} from "@/lib/studio-light";

const LS_KEY = "erp.studioLab.last.v1";
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const css = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 255))).join(",")})`;
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const isLight = (i: StudioItem): i is StudioLight => i.kind === "light";
/** สีลำแสงในผัง: ตามสีไฟแต่เข้มพอเห็นบนพื้นสว่าง (3200K ส้ม · 5600K เหลืองเข้ม · 6500K ฟ้า) — สีจริงของไฟเกือบขาวจนกลืนพื้น */
const BEAM_STOPS: [number, [number, number, number]][] = [[2700, [234, 88, 12]], [3200, [249, 115, 22]], [4300, [245, 158, 11]], [5600, [234, 179, 8]], [6500, [56, 189, 248]], [7500, [59, 130, 246]]];
function beamColor(k: number): string {
  for (let i = 1; i < BEAM_STOPS.length; i++) {
    const [k1, c1] = BEAM_STOPS[i];
    if (k <= k1) { const [k0, c0] = BEAM_STOPS[i - 1]; const t = Math.max(0, (k - k0) / (k1 - k0)); return css(c0.map((v, j) => v + (c1[j] - v) * t)); }
  }
  return css(BEAM_STOPS[BEAM_STOPS.length - 1][1]);
}
/** สีลำแสงของไฟดวงนี้ (RGB = สีจริง) */
const beamCol = (l: StudioLight) => (l.color ? l.color : beamColor(l.k));
const BEAMS_KEY = "erp.studioLab.beams.v1";
const SPLIT_KEY = "erp.studioLab.split.v1";
/** จุดบนจอ → พิกัด viewBox ของ svg (ใช้ CTM — ถูกต้องเมื่อผังยืดเต็มกรอบแบบมีขอบว่าง) */
function svgPt(svg: SVGSVGElement, x: number, y: number): [number, number] {
  const m = svg.getScreenCTM(); if (!m) return [0, 0];
  const p = new DOMPoint(x, y).matrixTransform(m.inverse());
  return [p.x, p.y];
}
const PANEL_KEY = "erp.studioLab.panel.v1";
/** มุม → −180…180 */
const norm180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
/** ท่ากล้องวิดีโอ (เล่นตัวอย่าง 5 วิ — ไม่บันทึกลงชุดไฟ) */
type MoveKey = "orbit" | "push" | "slide" | "turn";
const MOVES = (): [MoveKey, string][] => [["orbit", tr("หมุนรอบตัว", "Orbit")], ["push", tr("ดันเข้า", "Push in")], ["slide", tr("เลื่อนข้าง", "Slide")], ["turn", tr("ตัวแบบหันหน้า", "Subject turns")]];
function moveAt(s: StudioSetup, m: MoveKey, t: number): StudioSetup {
  if (m === "orbit") return { ...s, camA: clamp(Math.round(s.camA - 45 + 90 * t), -90, 90) };
  if (m === "slide") return { ...s, camA: clamp(Math.round(s.camA - 15 + 30 * t), -90, 90) };
  if (m === "push") return { ...s, lens: clamp(Math.round(s.lens * (0.6 + t)), 24, 200) };
  return { ...s, pose: { ...s.pose, turn: Math.round(norm180(s.pose.turn - 60 + 120 * t)) } };
}
/** ชื่อกลุ่มสูตร (key ภาษาไทย) → อังกฤษ */
const GROUP_EN: Record<string, string> = { คน: "People", อารมณ์ภาพ: "Mood", สินค้า: "Product", กลางแจ้ง: "Outdoor" };
const fmtTime = (t: number) => `${Math.floor(t)}:${t % 1 ? "30" : "00"}`;

// ───────── ย้อนกลับ/ทำซ้ำ ─────────
function useHistoryState(init: () => StudioSetup) {
  const [s, setS] = useState<StudioSetup>(init);
  // ค่าปัจจุบันเก็บใน ref (ไม่ทำงานข้างเคียงใน setState — โหมด dev ของ React เรียกซ้ำ 2 รอบ)
  const cur = useRef<StudioSetup>(s);
  const past = useRef<StudioSetup[]>([]);
  const future = useRef<StudioSetup[]>([]);
  const lastKey = useRef<{ k: string; t: number } | null>(null);
  const commit = (n: StudioSetup) => { cur.current = n; setS(n); };
  /** key = รวมการเปลี่ยนต่อเนื่อง (ลากแถบ/ลากไฟ) เป็นก้าวเดียว */
  const change = useCallback((fn: (o: StudioSetup) => StudioSetup, key?: string) => {
    const o = cur.current, now = Date.now();
    const merge = key && lastKey.current?.k === key && now - lastKey.current.t < 900;
    if (!merge) { past.current.push(o); if (past.current.length > 80) past.current.shift(); future.current = []; }
    lastKey.current = key ? { k: key, t: now } : null;
    commit(fn(o));
  }, []);
  const undo = useCallback(() => { const p = past.current.pop(); if (!p) return; future.current.push(cur.current); lastKey.current = null; commit(p); }, []);
  const redo = useCallback(() => { const f = future.current.pop(); if (!f) return; past.current.push(cur.current); lastKey.current = null; commit(f); }, []);
  return { s, change, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}

// ───────── ชิ้นเล็ก ๆ ─────────
function Section({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[13px] font-medium text-slate-700">
        {title}<span className="text-slate-400 transition group-open:rotate-180"><Icon name="chevron-down" /></span>
      </summary>
      <div className="space-y-2 border-t border-slate-100 px-3 py-2.5">{children}</div>
    </details>
  );
}
function Slider({ label, value, min, max, step, fmt, onChange, k }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number, key: string) => void; k: string }) {
  return (
    <label className="flex items-center gap-2 text-[12px] text-slate-600">
      <span className="w-[68px] shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value), k)} className="min-w-0 flex-1 accent-indigo-600" aria-label={label} />
      <span className="w-14 shrink-0 text-right font-medium text-slate-700">{fmt(value)}</span>
    </label>
  );
}
function Chips<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onPick(k)}
          className={`rounded-full border px-2.5 py-1 text-[12px] ${value === k ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
      ))}
    </div>
  );
}
const sel = "h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[12px]";

// ───────── ผังบน ─────────
const PX = 42, CX = 150, CY = 128, CAM_D = 2.5;
function itemLabel(it: StudioItem) { return isLight(it) ? `${LIGHT_TYPES[it.type].label} · ${modSpec(it).label}` : CONTROLS[it.kind].label; }

function PlanView({ s, r, selId, beams, onSelect, onMove, onCam, onPower, onShot }: { s: StudioSetup; r: StudioResult; selId: string | null; beams: boolean; onSelect: (id: string) => void; onMove: (id: string, a: number, d: number) => void; onCam: (a: number) => void; onShot?: (id: string) => void; onPower?: (id: string, p: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<string | null>(null);
  // ปรับ % ที่ตัวไฟ (เจ้าของเลือก 2026-11-30): ลากวงแหวนขึ้น-ลง หรือหมุนล้อเมาส์บนไฟ
  const powDrag = useRef<{ id: string; y: number; p: number } | null>(null);
  const live = useRef({ s, onPower });
  live.current = { s, onPower };
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      const g = (e.target as Element | null)?.closest?.("[data-light]"); if (!g || !live.current.onPower) return;
      const id = g.getAttribute("data-light")!; const l = live.current.s.items.find((i) => i.id === id);
      if (!l || l.kind !== "light") return;
      e.preventDefault();
      live.current.onPower(id, clamp(Math.round((l.power - Math.sign(e.deltaY) * 5) / 5) * 5, 5, 100));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const aimPt = (l: StudioLight, x: number, y: number): [number, number] => (l.aim === "bg" && s.location !== "outdoor" ? [x + (CX - x) * 0.15, CY - Math.min(s.bgDist, 2.6) * PX] : [CX, CY]);
  const pt = (e: RPointerEvent) => { const [x, y] = svgPt(ref.current!, e.clientX, e.clientY); return [x - CX, y - CY] as const; };
  const xy = (a: number, d: number) => { const [x, z] = planXZ(a, d); return [CX + x * PX, CY + z * PX] as const; };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const pd = powDrag.current;
    if (pd) { const dy = svgPt(ref.current!, 0, pd.y)[1] - svgPt(ref.current!, 0, e.clientY)[1]; onPower?.(pd.id, clamp(Math.round((pd.p + dy) / 5) * 5, 5, 100)); return; }
    if (!drag.current) return;
    const [x, y] = pt(e);
    const a = Math.round((Math.atan2(x, y) * 180) / Math.PI);
    if (drag.current === "__cam") { onCam(clamp(a, -90, 90)); return; }
    onMove(drag.current, a, Math.round(clamp(Math.hypot(x, y) / PX, 0.4, 2.8) * 10) / 10);
  };
  const start = (id: string) => (e: RPointerEvent) => { e.stopPropagation(); drag.current = id; if (id !== "__cam") onSelect(id); ref.current?.setPointerCapture(e.pointerId); };
  const bgY = CY - Math.min(s.bgDist, 2.6) * PX;
  const [camX, camY] = xy(s.camA, CAM_D);
  const fov = (Math.atan(18 / s.lens) * 180) / Math.PI;
  const subjPerson = SUBJECTS[s.subject].person;
  const outdoor = s.location === "outdoor";
  return (
    <svg ref={ref} viewBox="0 0 300 260" className="block h-auto w-full lg:h-full touch-none select-none rounded-lg bg-slate-50" onPointerMove={move} onPointerUp={() => { drag.current = null; powDrag.current = null; }} onPointerCancel={() => { drag.current = null; powDrag.current = null; }}
      role="img" aria-label={tr("ผังสตูดิโอมองจากด้านบน ลากไฟ ตัวคุมแสง และกล้องได้", "Studio plan from above — drag lights, controls and the camera")}>
      <defs><pattern id="sl-grid" width={PX / 2} height={PX / 2} patternUnits="userSpaceOnUse"><path d={`M${PX / 2} 0H0V${PX / 2}`} fill="none" stroke="#E2E8F0" strokeWidth="0.6" /></pattern><BackdropDefs prefix="plbd" /></defs>
      <rect width="300" height="260" fill="url(#sl-grid)" />
      {outdoor ? <text x="18" y="16" fontSize="10" fill="#4D7C0F">{tr("กลางแจ้ง", "Outdoor")} · {SKIES[s.sun.sky].label} · {fmtTime(s.sun.time)}{tr(" น.", "")}</text> : <>
        <rect x="16" y={bgY - 3} width="268" height="6" fill={backdropFill(s.backdrop, "plbd", css(backdropOf(s).rgb.map((v) => Math.min(200, v))))} stroke="#94A3B8" strokeWidth="0.5" />
        <text x="18" y={bgY - 5} fontSize="10" fill="#94A3B8">{BACKDROPS[s.backdrop].label} · {tr(`ห่าง ${s.bgDist.toFixed(1)} ม.`, `${s.bgDist.toFixed(1)} m away`)}</text>
      </>}
      {outdoor && s.sun.sky !== "overcast" && (() => {
        const [sx, sy] = xy(s.sun.az, 2.9); const shade = s.sun.sky === "shade";
        return <g opacity={shade ? 0.45 : 1}><line x1={sx} y1={sy} x2={CX} y2={CY} stroke="#F59E0B" strokeWidth="1.2" strokeDasharray="4 3" /><circle cx={sx} cy={sy} r="9" fill="#FBBF24" stroke="#F59E0B" />{[0, 45, 90, 135, 180, 225, 270, 315].map((d) => <line key={d} x1={sx + Math.cos((d * Math.PI) / 180) * 12} y1={sy + Math.sin((d * Math.PI) / 180) * 12} x2={sx + Math.cos((d * Math.PI) / 180) * 15} y2={sy + Math.sin((d * Math.PI) / 180) * 15} stroke="#F59E0B" strokeWidth="1.5" />)}<text x={sx} y={sy + 26} fontSize="9" fill="#B45309" textAnchor="middle">{shade ? tr("ฝั่งฟ้าเปิด", "Open sky") : tr("แดด", "Sun")}</text></g>;
      })()}
      {/* มุมรับภาพกล้อง */}
      <g transform={`translate(${camX},${camY}) rotate(${-s.camA})`}>
        <polygon points={`0,0 ${-Math.tan((fov * Math.PI) / 180) * 120},-120 ${Math.tan((fov * Math.PI) / 180) * 120},-120`} fill="#94A3B8" opacity="0.13" />
      </g>
      {/* ลำแสง (แบบ B · เจ้าของเลือก 2026-11-29): ใกล้ไฟเข้ม ไกลจาง = แสงจางตามระยะ · ไฟที่เลือกเด่น ดวงอื่นจาง */}
      {beams && s.items.filter(isLight).map((l) => {
        const [x, y] = xy(l.a, l.d); const res = r.lights.find((q) => q.id === l.id);
        const [tx, ty] = aimPt(l, x, y);
        const sp = Math.min(70, modSpec(l).spread) * (Math.PI / 180); const ang = Math.atan2(ty - y, tx - x); const len = Math.hypot(tx - x, ty - y) + (l.aim === "bg" ? 20 : 70);
        const p1 = [x + Math.cos(ang - sp) * len, y + Math.sin(ang - sp) * len], p2 = [x + Math.cos(ang + sp) * len, y + Math.sin(ang + sp) * len];
        const on = l.id === selId, col = beamCol(l), gid = `plb${l.id}`;
        const a0 = res?.blocked ? 0.12 : 0.28 + (l.power / 100) * 0.32;
        return (
          <g key={`b${l.id}`} opacity={on ? 1 : 0.4}>
            <defs><radialGradient id={gid} cx={x} cy={y} r={len} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor={col} stopOpacity={a0} /><stop offset="0.55" stopColor={col} stopOpacity={a0 * 0.35} /><stop offset="1" stopColor={col} stopOpacity="0" /></radialGradient></defs>
            <polygon points={`${x},${y} ${p1.join(",")} ${p2.join(",")}`} fill={`url(#${gid})`} />
            <path d={`M${x} ${y} L${p1.join(" ")} M${x} ${y} L${p2.join(" ")}`} stroke={col} strokeOpacity={on ? 0.75 : 0.35} strokeWidth="1" strokeDasharray="3 2" fill="none" />
          </g>
        );
      })}
      {/* ตัวแบบ */}
      {subjPerson
        ? <g transform={`rotate(${-s.pose.turn} ${CX} ${CY})`}><ellipse cx={CX} cy={CY} rx="16" ry="11" fill="#CBD5E1" stroke="#64748B" /><g transform={`rotate(${-s.pose.head} ${CX} ${CY})`}><circle cx={CX} cy={CY} r="7" fill="#94A3B8" /><circle cx={CX} cy={CY + 8} r="2.5" fill="#64748B" /></g></g>
        : <g transform={`rotate(${-s.pose.turn} ${CX} ${CY})`}><rect x={CX - 14} y={CY - 7} width="28" height="14" rx="3" fill={s.bag.color} stroke="#475569" /><path d={`M${CX - 4} ${CY + 8} L${CX} ${CY + 12} L${CX + 4} ${CY + 8}`} fill="none" stroke="#475569" strokeWidth="1.2" /></g>}
      {/* คนเพิ่ม + พร็อพ (ลากได้) */}
      {(s.extras ?? []).map((e) => {
        const [x, y] = xy(e.a, e.d); const on = e.id === selId; const K = EXTRA_KINDS[e.kind];
        const w = Math.max(10, K.w * PX), h = Math.max(8, K.dep * PX);
        return (
          <g key={e.id} onPointerDown={start(e.id)} className="cursor-grab">
            <g transform={`rotate(${-e.turn} ${x} ${y})`}>
              {e.kind === "person"
                ? <><ellipse cx={x} cy={y} rx="14" ry="10" fill="#E2E8F0" stroke={on ? "#4F46E5" : "#64748B"} strokeWidth={on ? 2 : 1} /><circle cx={x} cy={y} r="6" fill="#94A3B8" /><path d={`M${x} ${y + 6} v5`} stroke="#64748B" strokeWidth="2" /></>
                : <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx="2" fill={e.kind === "sofa" ? "#CBD5E1" : e.kind === "stand" ? "#F8FAFC" : "#D6C3A5"} stroke={on ? "#4F46E5" : "#64748B"} strokeWidth={on ? 2 : 1} strokeDasharray={e.kind === "model" ? "3 2" : undefined} />}
            </g>
            <circle cx={x} cy={y} r="14" fill="transparent" />
            <text x={x} y={y + Math.max(h / 2, 10) + 10} fontSize="9" fill={on ? "#4F46E5" : "#64748B"} textAnchor="middle" pointerEvents="none">{e.name || K.label}</text>
          </g>
        );
      })}
      {/* กล้องของช็อตที่เก็บไว้ (A B C …) — กด = ย้ายกล้องไปมุมนั้น */}
      {(s.shots ?? []).map((sh, i) => {
        if (Math.abs(sh.camA - s.camA) < 1 && sh.lens === s.lens) return null;
        const [x, y] = xy(sh.camA, CAM_D + 0.35);
        return (
          <g key={sh.id} onPointerDown={(e) => e.stopPropagation()} onClick={() => onShot?.(sh.id)} className={onShot ? "cursor-pointer" : undefined} opacity="0.75">
            <title>{`${shotLetter(i)} · ${sh.name || tr("ช็อต", "Shot")} · ${sh.lens}mm`}</title>
            <circle cx={x} cy={y} r="9" fill="#FFFFFF" stroke="#6366F1" strokeDasharray="2 2" />
            <text x={x} y={y + 3.5} fontSize="10" fontWeight="700" fill="#4F46E5" textAnchor="middle">{shotLetter(i)}</text>
          </g>
        );
      })}
      {/* กล้อง */}
      <g transform={`translate(${camX},${camY}) rotate(${-s.camA})`} onPointerDown={start("__cam")} className="cursor-grab">
        <rect x="-13" y="-6" width="26" height="15" rx="3" fill="#475569" /><rect x="-5" y="-12" width="10" height="7" rx="1.5" fill="#475569" />
        <circle r="20" fill="transparent" />
      </g>
      <text x={camX + 16} y={camY + 14} fontSize="10" fill="#94A3B8">{tr("กล้อง", "Camera")} {s.lens}mm</text>
      {/* ไฟ + ตัวคุม */}
      {s.items.map((it) => {
        const [x, y] = xy(it.a, it.d); const on = it.id === selId;
        if (isLight(it)) {
          const [tx, ty] = aimPt(it, x, y); const lrot = (Math.atan2(ty - y, tx - x) * 180) / Math.PI;
          const C = 2 * Math.PI * 19, col = css(lightRgb(it));
          return (
            <g key={it.id} data-light={it.id}>
              {/* วงแหวน % ความแรง: ลากขึ้น-ลง = ปรับ */}
              <circle cx={x} cy={y} r="19" fill="none" stroke="#E2E8F0" strokeWidth="4" />
              <circle cx={x} cy={y} r="19" fill="none" stroke={it.color ?? "#F59E0B"} strokeWidth="4" strokeDasharray={`${(C * it.power) / 100} ${C}`} transform={`rotate(-90 ${x} ${y})`} />
              <circle cx={x} cy={y} r="19" fill="none" stroke="transparent" strokeWidth="9" className="cursor-ns-resize"
                onPointerDown={(e) => { e.stopPropagation(); onSelect(it.id); powDrag.current = { id: it.id, y: e.clientY, p: it.power }; ref.current?.setPointerCapture(e.pointerId); }} />
              <g onPointerDown={start(it.id)} className="cursor-grab">
                <g transform={`translate(${x},${y}) rotate(${lrot})`}>
                  <LightGlyph type={it.type} mod={it.mod} color={col} sel={on} view="top" s={30} />
                </g>
                <circle cx={x} cy={y} r="15" fill="transparent" />
              </g>
              <text x={x} y={y - 25} fontSize="9" fontWeight={on ? 600 : 400} fill={on ? "#4F46E5" : "#64748B"} textAnchor="middle" pointerEvents="none">{it.power}%{it.aim === "bg" ? tr(" · ส่องฉาก", " · bg") : ""}</text>
            </g>
          );
        }
        const rot = (Math.atan2(CY - y, CX - x) * 180) / Math.PI;
        const fill = it.kind === "refl-gold" ? "#E7B65A" : it.kind === "refl-silver" ? "#CBD5E1" : it.kind === "refl-white" || it.kind === "scrim" ? "#FFFFFF" : "#1F2937";
        return (
          <g key={it.id} onPointerDown={start(it.id)} className="cursor-grab">
            <g transform={`translate(${x},${y}) rotate(${rot})`}>
              {it.kind === "vflat" ? <path d="M-4 -16 L4 0 L-4 16" fill="none" stroke="#111827" strokeWidth="4" />
                : it.kind === "scrim" ? <rect x="-2.5" y={-PX * 0.6} width="5" height={PX * 1.2} fill="#FFFFFF" fillOpacity="0.7" stroke={on ? "#4F46E5" : "#94A3B8"} strokeWidth={on ? 2 : 1} strokeDasharray="3 2" />
                : <rect x="-3" y={it.kind === "flag" ? -13 : -15} width="6" height={it.kind === "flag" ? 26 : 30} fill={fill} stroke={on ? "#4F46E5" : "#64748B"} strokeWidth={on ? 2 : 1} />}
            </g>
            <circle cx={x} cy={y} r="16" fill="transparent" />
          </g>
        );
      })}
      {/* ป้ายบนลำแสงของไฟที่เลือก: แสงถึงตัวแบบเทียบไฟหลัก · แสงถึงฉากเทียบที่ตัวแบบ */}
      {beams && (() => {
        const l = s.items.find((i): i is StudioLight => i.id === selId && isLight(i)); if (!l) return null;
        const res = r.lights.find((q) => q.id === l.id); if (!res) return null;
        const keyE = Math.max(...r.lights.map((q) => q.e), 0.0001);
        const [x, y] = xy(l.a, l.d); const ang = Math.atan2(CY - y, CX - x);
        if (l.aim === "bg" && !outdoor) {
          const [tx, ty] = aimPt(l, x, y);
          const t = tr("ไฟส่องฉาก (ไม่โดนตัวแบบ)", "Background light (misses subject)");
          return <g pointerEvents="none"><rect x={clamp(tx, 70, 230) - t.length * 2.3 - 4} y={ty + 7} width={t.length * 4.6 + 8} height="13" rx="3" fill="#FFFFFF" fillOpacity="0.9" stroke="#F59E0B" strokeWidth="0.6" /><text x={clamp(tx, 70, 230)} y={ty + 16} fontSize="9" fill="#B45309" textAnchor="middle">{t}</text></g>;
        }
        const subjTxt = r.keyId === l.id ? tr("ถึงตัวแบบ 100% (ไฟหลัก)", "Reaches subject 100% (key)") : tr(`ถึงตัวแบบ ${Math.round((res.e / keyE) * 100)}% ของไฟหลัก`, `Reaches subject ${Math.round((res.e / keyE) * 100)}% of key`);
        const bgPct = res.e > 0 ? Math.round((res.bgE / res.e) * 100) : 0;
        const midX = CX + (x - CX) * 0.62, midY = CY + (y - CY) * 0.62;   // ค่อนไปทางไฟ ไม่ทับตัวแบบ
        // จุดที่แกนลำแสงชนฉากหลัง (ถ้าส่องไปทางฉาก)
        const dy = Math.sin(ang), hitT = dy < -0.05 ? (bgY - y) / dy : null;
        const hx = hitT !== null ? x + Math.cos(ang) * hitT : 0;
        const tag = (tx: number, ty: number, t: string, k: string) => (
          <g key={k}><rect x={tx - t.length * 2.3 - 4} y={ty - 9} width={t.length * 4.6 + 8} height="13" rx="3" fill="#FFFFFF" fillOpacity="0.9" stroke="#F59E0B" strokeWidth="0.6" /><text x={tx} y={ty} fontSize="9" fill="#B45309" textAnchor="middle">{t}</text></g>
        );
        return (
          <g pointerEvents="none">
            {tag(clamp(midX, 60, 240), clamp(midY - 10, 14, 250), subjTxt, "s")}
            {!outdoor && hitT !== null && hx > 16 && hx < 284 && tag(clamp(hx, 50, 250), bgY + 16, tr(`ถึงฉาก ${bgPct}% ของที่ตัวแบบ`, `Backdrop gets ${bgPct}% of subject`), "b")}
          </g>
        );
      })()}
    </svg>
  );
}

// ───────── มองด้านข้าง (ข้อ 1 · แบบใหม่ 2026-11-29) ─────────
// ฉากหลังอยู่ซ้าย · กล้องอยู่ขวา (หน้าตัวแบบ) · ไฟด้านหน้าตัวแบบอยู่ฝั่งกล้อง ไฟหลังตัวแบบอยู่ฝั่งฉาก
// ลากตัวไฟขึ้น/ลง = มุมสูง · ลากปุ่มกลมหน้าไฟ = เอียงหัวไฟ (feathering)
function SideView({ s, selId, beams, onHeight, onTilt }: { s: StudioSetup; selId: string | null; beams: boolean; onHeight: (id: string, h: number) => void; onTilt: (id: string, t: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: "h" | "t" } | null>(null);
  const SX = 150, SY = 76, FL = 150, P = 40;
  const person = SUBJECTS[s.subject].person;
  const aimY = person ? SY : FL - 0.5 * P;
  const BD = backdropOf(s);
  const outdoor = s.location === "outdoor";
  const lights = s.items.filter(isLight);
  const place = (l: { a: number; d: number; h: number }) => {
    const z = l.d * Math.cos((l.h * Math.PI) / 180) * Math.cos((l.a * Math.PI) / 180);
    return [SX + z * P, aimY - l.d * Math.sin((l.h * Math.PI) / 180) * P] as const;
  };
  const aimRot = (x: number, y: number, tilt: number) => {
    const base = (Math.atan2(aimY - y, SX - x) * 180) / Math.PI;
    return base + (Math.cos((base * Math.PI) / 180) >= 0 ? -tilt : tilt);
  };
  const local = (e: RPointerEvent) => svgPt(ref.current!, e.clientX, e.clientY) as readonly [number, number];
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const dg = drag.current; if (!dg) return;
    const l = lights.find((q) => q.id === dg.id); if (!l) return;
    const [px, py] = local(e);
    if (dg.mode === "h") {
      const up = (aimY - py) / P;
      onHeight(l.id, Math.round(clamp((Math.asin(clamp(up / Math.max(0.3, l.d), -1, 1)) * 180) / Math.PI, -40, 85)));
    } else {
      const [x, y] = place(l);
      const base = (Math.atan2(aimY - y, SX - x) * 180) / Math.PI, now = (Math.atan2(py - y, px - x) * 180) / Math.PI;
      let diff = ((now - base + 540) % 360) - 180;
      if (Math.cos((base * Math.PI) / 180) >= 0) diff = -diff;
      onTilt(l.id, Math.round(clamp(diff, -30, 30)));
    }
  };
  const bx = Math.max(10, SX - Math.min(s.bgDist, 3.4) * P), R = 14;
  const [camX, camY] = [Math.min(286, SX + 2.5 * Math.cos((s.camA * Math.PI) / 180) * P), clamp(SY + 8 - Math.sin((s.camH * Math.PI) / 180) * 40, 20, FL - 10)];
  const fill = backdropFill(s.backdrop, "sdbd", css(BD.rgb));
  return (
    <svg ref={ref} viewBox="0 0 300 170" className="block h-auto w-full lg:h-full touch-none select-none rounded-lg bg-slate-50" onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
      role="img" aria-label={tr("มองจากด้านข้าง ฉากหลังซ้าย กล้องขวา ลากไฟขึ้นลงเพื่อเปลี่ยนความสูง ลากปุ่มหน้าไฟเพื่อเอียงหัวไฟ", "Side view — background left, camera right. Drag a light up/down to change height, drag the handle to tilt it")}>
      <defs><BackdropDefs prefix="sdbd" /></defs>
      {outdoor && <><rect x="0" y="0" width="300" height={FL} fill={s.sun.sky === "overcast" ? "#CBD5E1" : "#DBEAFE"} />{s.sun.sky === "shade" && <path d={`M0 ${FL} V40 Q30 10 70 24 Q110 6 130 34 V${FL}Z`} fill="#4D7C0F" opacity="0.55" />}</>}
      {outdoor && s.sun.sky !== "overcast" && (() => {
        const el = sunElevation(s.sun.time), z = Math.cos((el * Math.PI) / 180) * Math.cos((s.sun.az * Math.PI) / 180);
        const x = clamp(SX + z * 120, 14, 286), y = clamp(aimY - Math.sin((el * Math.PI) / 180) * 120, 12, FL - 8);
        return <g opacity={s.sun.sky === "shade" ? 0.4 : 1}><line x1={x} y1={y} x2={SX} y2={aimY} stroke="#F59E0B" strokeDasharray="4 3" /><circle cx={x} cy={y} r="8" fill="#FBBF24" stroke="#F59E0B" /><text x={x} y={y - 12} fontSize="9" fill="#B45309" textAnchor="middle">{tr("แดด", "Sun")} {Math.round(el)}°</text></g>;
      })()}
      {/* ฉากหลัง: ฉากกระดาษ = โค้งต่อพื้น · ผนังลาย = ตั้งฉาก */}
      {!outdoor && (BD.cyc
        ? <path d={`M0 6 H${bx} V${FL - R} Q${bx} ${FL} ${bx + R} ${FL} H${bx + R + 46} V${FL + 4} H0 Z`} fill={fill} stroke="#94A3B8" strokeWidth="0.6" />
        : <rect x="0" y="6" width={bx} height={FL - 6} fill={fill} stroke="#94A3B8" strokeWidth="0.6" />)}
      {!outdoor && <text x="6" y="18" fontSize="9" fill={BD.rgb[0] + BD.rgb[1] > 300 ? "#475569" : "#F8FAFC"}>{BD.label}</text>}
      <line x1="0" y1={FL} x2="300" y2={FL} stroke={outdoor ? "#65A30D" : "#CBD5E1"} strokeWidth={outdoor ? 4 : 2} />
      {!outdoor && <text x={bx + 4} y="164" fontSize="9" fill="#94A3B8">{tr(`ห่างฉาก ${s.bgDist.toFixed(1)} ม.`, `${s.bgDist.toFixed(1)} m to backdrop`)}</text>}
      {/* ตัวแบบ (หันหน้าไปทางกล้อง = ขวา) */}
      {person ? (
        <g fill="#CBD5E1" stroke="#64748B"><circle cx={SX} cy={SY} r="10" /><path d={`M${SX - 9} ${SY + 12} q9 -4 18 0 l2 ${FL - SY - 12} h-22z`} /><path d={`M${SX + 9} ${SY - 2} l5 3 -5 2`} fill="#94A3B8" /></g>
      ) : (
        <g><rect x={SX - 26} y={FL - 0.38 * P} width="52" height="4" fill="#94A3B8" /><path d={`M${SX - 20} ${FL - 0.38 * P} V${FL} M${SX + 20} ${FL - 0.38 * P} V${FL}`} stroke="#94A3B8" strokeWidth="2" /><rect x={SX - 10} y={FL - 0.38 * P - 24} width="20" height="24" rx="2" fill={s.bag.color} /></g>
      )}
      {/* ตัวคุมแสง (รีเฟล็ก/V-flat/flag) — ดูตำแหน่งหน้า-หลัง */}
      {s.items.filter((i): i is StudioControl => !isLight(i)).map((c) => {
        const x = SX + c.d * Math.cos((c.a * Math.PI) / 180) * P;
        if (c.kind === "scrim") return <rect key={c.id} x={SX - 0.6 * P} y={aimY - 0.75 * P} width={1.2 * P} height="3" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="0.5" strokeDasharray="3 2" opacity="0.9" />;
        return <rect key={c.id} x={x - 1.5} y={FL - (c.kind === "flag" ? 1.3 : 1) * P} width="3" height={(c.kind === "flag" ? 0.9 : 1) * P} fill={c.kind === "vflat" || c.kind === "flag" ? "#1F2937" : c.kind === "refl-gold" ? "#E7B65A" : "#F8FAFC"} stroke="#94A3B8" strokeWidth="0.5" opacity="0.8" />;
      })}
      {/* กล้อง (หน้าตัวแบบ ฝั่งขวา) */}
      <g transform={`translate(${camX},${camY})`}><rect x="-4" y="-7" width="20" height="14" rx="2" fill="#475569" /><path d="M-4 0 h-9" stroke="#475569" strokeWidth="6" /><path d={`M6 7 L-2 ${FL - camY} M6 7 L14 ${FL - camY}`} stroke="#94A3B8" /></g>
      <text x={camX - 30} y={camY - 11} fontSize="9" fill="#94A3B8">{tr("กล้อง", "Camera")}</text>
      {lights.map((l) => {
        const [x, y] = place(l); const on = l.id === selId;
        const rot = aimRot(x, y, l.tilt ?? 0); const rr = (rot * Math.PI) / 180;
        const sp = (Math.min(60, modSpec(l).spread) * Math.PI) / 180; const len = Math.hypot(SX - x, aimY - y) + 30;
        const p1 = [x + Math.cos(rr - sp) * len, y + Math.sin(rr - sp) * len], p2 = [x + Math.cos(rr + sp) * len, y + Math.sin(rr + sp) * len];
        const hx = x + Math.cos(rr) * 34, hy = y + Math.sin(rr) * 34;
        const startDrag = (mode: "h" | "t") => (e: RPointerEvent) => { e.stopPropagation(); drag.current = { id: l.id, mode }; ref.current?.setPointerCapture(e.pointerId); };
        return (
          <g key={l.id} opacity={on ? 1 : 0.45}>
            {beams && <polygon points={`${x},${y} ${p1.join(",")} ${p2.join(",")}`} fill={beamCol(l)} opacity={on ? 0.28 : 0.12} />}
            <line x1={x} y1={y} x2={x} y2={FL} stroke="#94A3B8" strokeDasharray="2 3" />
            <g onPointerDown={startDrag("h")} className="cursor-ns-resize">
              <g transform={`translate(${x},${y}) rotate(${rot})`}><LightGlyph type={l.type} mod={l.mod} color={css(lightRgb(l))} sel={on} view="side" s={24} /></g>
              <circle cx={x} cy={y} r="16" fill="transparent" />
            </g>
            {on && l.type !== "window" && (
              <g onPointerDown={startDrag("t")} className="cursor-grab">
                <line x1={x} y1={y} x2={hx} y2={hy} stroke="#4F46E5" strokeWidth="1" strokeDasharray="2 2" />
                <circle cx={hx} cy={hy} r="5" fill="#fff" stroke="#4F46E5" strokeWidth="1.5" /><circle cx={hx} cy={hy} r="13" fill="transparent" />
              </g>
            )}
            {on && <text x={x} y={y - 22} fontSize="10" fontWeight="600" fill="#4F46E5" textAnchor="middle">{l.h > 0 ? tr(`สูง ${l.h}°`, `${l.h}° up`) : l.h < 0 ? tr(`ต่ำ ${-l.h}°`, `${-l.h}° down`) : tr("ระดับเดียวกัน", "Level")}{l.tilt ? ` · ${l.tilt > 0 ? tr("เงย", "up") : tr("ก้ม", "down")} ${Math.abs(l.tilt)}°` : ""}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// ───────── จอกล้อง ─────────
function CameraView({ s, r, dof = 0, dofSubj = 0 }: { s: StudioSetup; r: StudioResult; dof?: number; dofSubj?: number }) {
  const uid = useId().replace(/:/g, "");
  const g = (n: string) => `${n}${uid}`;
  const ex = r.exposure;
  const wb = r.wbRgb;
  const shade = (alb: readonly number[], n: V3) => { const c = shadeAt(r, n); return [0, 1, 2].map((j) => alb[j] * c[j] * ex * (255 / wb[j])); };
  const person = SUBJECTS[s.subject].person;
  const key = r.lights.find((l) => l.id === r.keyId);
  const kd: V3 = key ? key.dir : [0, 0.3, 1];
  const ratio = r.ratio ?? 1;
  const shadowK = clamp(1 - 1 / ratio, 0, 0.92);   // เงาเข้มแค่ไหน (ตามอัตราส่วนไฟ)
  const soft = key?.soft ?? 0.5;
  const zoom = (s.lens / 85) * subjectScale(s);   // ล็อกระยะกล้อง = ตัวแบบใหญ่/เล็กตามเลนส์

  // ไล่แสงแนวนอน (9 จุดรอบทรงกระบอก) + แนวตั้ง
  const hStops = (alb: readonly number[], ny = 0.12) => [-85, -64, -42, -21, 0, 21, 42, 64, 85].map((t, i) => {
    const tr = (t * Math.PI) / 180; return <stop key={i} offset={i / 8} stopColor={css(shade(alb, [Math.sin(tr), ny, Math.cos(tr)]))} />;
  });
  const lum = (n: V3) => { const c = shadeAt(r, n); return (c[0] + c[1] + c[2]) / 3; };
  const mid = Math.max(0.0001, lum([0, 0, 1]));
  const topDark = clamp(1 - lum([0, 0.75, 0.66]) / mid, 0, 0.8), botDark = clamp(1 - lum([0, -0.7, 0.7]) / mid, 0, 0.85);
  const vGrad = (id: string) => (
    <linearGradient id={g(id)} x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stopColor="#000" stopOpacity={topDark} /><stop offset="0.45" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity={botDark} />
    </linearGradient>
  );

  // ฉากหลัง
  const bd = backdropOf(s).rgb;
  const bgL = (ch: number) => bd[ch] * (r.bgE * (r.bgRgb[ch] / 255) + s.ambient * 0.05) * (255 / wb[ch]);
  const bgCss = css([0, 1, 2].map(bgL)), bgEdge = css([0, 1, 2].map((ch) => bgL(ch) * 0.55));
  const hot = r.lights.reduce((a, l) => a + l.bgE * l.dir[0], 0) / Math.max(0.0001, r.lights.reduce((a, l) => a + l.bgE, 0));

  // เงาตกบนฉาก/พื้น
  const wallShadow = clamp(shadowK * (1 - s.bgDist / 2.4), 0, 0.75);
  const sdx = -kd[0] * (20 + s.bgDist * 40), sdy = kd[1] * 18;
  const blur = 1 + soft * 9 + s.bgDist * 3;

  // ขอบสว่างจากไฟหลังตัวแบบ (rim)
  const rims = r.lights.filter((l) => l.dir[2] < -0.15 && l.e > 0.02).map((l) => ({ side: Math.sign(l.dir[0]) || 1, o: clamp(l.e * ex * 1.6, 0, 1), c: css(l.rgb) }));

  let body: ReactNode;
  // ท่าตัวแบบเทียบกล้อง: + = หันไปทางขวาของภาพ
  const yaw = norm180(s.pose.turn + (person ? s.pose.head : 0) - s.camA);
  const yr = (yaw * Math.PI) / 180;
  if (person) {
    const back = Math.abs(yaw) > 110;
    // ทิศไฟหลักเมื่อมองจากหน้าตัวแบบ (หน้าหัน → เงาจมูกเปลี่ยนตาม)
    const kdF: V3 = [kd[0] * Math.cos(yr) - kd[2] * Math.sin(yr), kd[1], kd[0] * Math.sin(yr) + kd[2] * Math.cos(yr)];
    const fx = Math.sin(yr) * 20, fy = -s.pose.nod * 0.6;
    const sc = (s.subject === "face" ? 1.6 : s.subject === "half" ? 0.95 : 0.5) * zoom;
    const cy = s.subject === "face" ? 150 : s.subject === "half" ? 118 : 92;
    const skin = SKIN[s.skin], cloth: [number, number, number] = [70, 82, 104];
    // เงาจมูก: ชี้ตรงข้ามไฟหลัก · ยาวตามมุมเฉียง/สูง · ขอบฟุ้งตามความนุ่ม
    const nl = 6 + 20 * Math.min(1, Math.hypot(kdF[0], kdF[1]));
    const nx = -kdF[0], ny = Math.max(0.15, kdF[1]) * 1.1; const nn = Math.hypot(nx, ny) || 1;
    const ndx = (nx / nn) * nl, ndy = (ny / nn) * nl;
    const ax = Math.abs(kdF[0]);
    const occ = clamp(clamp((ax - 0.28) / 0.3, 0, 1) * shadowK * 1.25, 0, 0.92);
    const tri = occ > 0.05 && ax < 0.8 && kdF[1] > 0.3 ? clamp(occ * 1.1, 0, 1) : 0;
    const eyeR = 4.2;
    const catch_ = r.lights.filter((l) => l.front && l.e > (key?.e ?? 0) * 0.12).map((l) => ({ l, x: l.dir[0] * eyeR * 0.55, y: -l.dir[1] * eyeR * 0.55, z: clamp(l.apparent * 1.6, 0.5, 2.6) }));
    const bounceCatch = r.bounce.filter((b) => b.e > 0.04 && b.dir[2] > 0.2);
    const eye = (ex0: number) => (
      <g key={ex0}>
        <ellipse cx={ex0} cy="-6" rx="6.5" ry="3.6" fill="#F4F1EC" opacity="0.9" />
        <circle cx={ex0} cy="-6" r={eyeR} fill="#3A2A20" /><circle cx={ex0} cy="-6" r="1.8" fill="#0B0B0B" />
        {catch_.map(({ l, x, y, z }, i) => {
          const cx = ex0 + x, cy2 = -6 + y; const o = clamp(l.e * ex * 2.5, 0.35, 1);
          switch (l.shape) {
            case "round": return <circle key={i} cx={cx} cy={cy2} r={z * 0.75} fill="#fff" opacity={o} />;
            case "ring": return <circle key={i} cx={cx} cy={cy2} r={z * 0.6} fill="none" stroke="#fff" strokeWidth="0.7" opacity={o} />;
            case "strip": return <rect key={i} x={cx - 0.35} y={cy2 - z * 0.9} width="0.7" height={z * 1.8} fill="#fff" opacity={o} />;
            case "window": return <g key={i} opacity={o}><rect x={cx - z * 0.6} y={cy2 - z * 0.6} width={z * 1.2} height={z * 1.2} fill="#fff" /><path d={`M${cx} ${cy2 - z * 0.6}V${cy2 + z * 0.6}M${cx - z * 0.6} ${cy2}H${cx + z * 0.6}`} stroke="#3A2A20" strokeWidth="0.25" /></g>;
            case "rect": return <rect key={i} x={cx - z * 0.5} y={cy2 - z * 0.65} width={z} height={z * 1.3} fill="#fff" opacity={o} />;
            default: return <circle key={i} cx={cx} cy={cy2} r="0.45" fill="#fff" opacity={o} />;
          }
        })}
        {bounceCatch.map((b, i) => <ellipse key={`b${i}`} cx={ex0 + b.dir[0] * 2} cy={-6 + 2.6} rx="1.2" ry="0.45" fill="#fff" opacity={clamp(b.e * ex * 3, 0.2, 0.7)} />)}
      </g>
    );
    const torso = s.subject !== "face";
    body = (
      <g transform={`translate(200,${cy}) scale(${sc})`}>
        <defs>
          <linearGradient id={g("skin")} x1="0" x2="1">{hStops(skin)}</linearGradient>
          <linearGradient id={g("cloth")} x1="0" x2="1">{hStops(cloth, 0.3)}</linearGradient>
          {vGrad("v")}
          <clipPath id={g("face")}><ellipse cx="0" cy="0" rx="34" ry="44" /></clipPath>
          <filter id={g("nb")} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation={0.6 + soft * 3.5} /></filter>
        </defs>
        {torso && <path d={`M-62 62 Q-58 40 -16 36 L16 36 Q58 40 62 62 L74 ${s.subject === "full" ? 300 : 170} L-74 ${s.subject === "full" ? 300 : 170} Z`} fill={`url(#${g("cloth")})`} />}
        {torso && <path d={`M-62 62 Q-58 40 -16 36 L16 36 Q58 40 62 62 L74 ${s.subject === "full" ? 300 : 170} L-74 ${s.subject === "full" ? 300 : 170} Z`} fill={`url(#${g("v")})`} />}
        <rect x="-11" y="26" width="22" height="16" fill={`url(#${g("skin")})`} />
        <rect x="-11" y="26" width="22" height="16" fill="#000" opacity={clamp(0.25 + kd[1] * 0.5, 0, 0.7) * shadowK} />
        <ellipse cx="0" cy="0" rx="34" ry="44" fill={`url(#${g("skin")})`} />
        <ellipse cx="0" cy="0" rx="34" ry="44" fill={`url(#${g("v")})`} />
        {back ? <ellipse cx="0" cy="-2" rx="35" ry="46" fill="#1F1A17" /> : <g transform={`translate(${fx} ${fy})`}>
        {/* เบ้าตา: ไฟสูง = ลึก */}
        {[-13, 13].map((x) => <ellipse key={x} cx={x} cy="-7" rx="9" ry="6" fill="#000" opacity={clamp(kd[1] * 0.45, 0, 0.4) * shadowK} filter={`url(#${g("nb")})`} />)}
        {/* แก้มฝั่งไกลไฟโดนจมูกบัง (ไฟเฉียงมาก = เงาครึ่งหน้า) · เหลือ "สามเหลี่ยมแสง" ใต้ตาเมื่อไฟสูงพอ = Rembrandt · 90° = Split */}
        {occ > 0.02 && (
          <g clipPath={`url(#${g("face")})`}><g transform={kdF[0] > 0 ? undefined : "scale(-1,1)"} filter={`url(#${g("nb")})`}>
            <path d="M1 -24 L-40 -24 L-40 48 L1 48 L1 12 L3 4 L1 -6 Z" fill="#000" opacity={occ} />
            {tri > 0 && <path d="M-3 6 L-19 4 L-6 21 Z" fill={css(shade(skin, [0, 0.1, 1]))} opacity={tri} />}
          </g></g>
        )}
        {/* เงาจมูก (Rembrandt/Loop/Butterfly เกิดจากตรงนี้) */}
        <path d={`M-1 4 L1 4 L${ndx * 0.4 + 2} 14 L${ndx} ${10 + ndy} L${ndx * 0.5 - 2} ${12 + ndy * 0.6} Z`} fill="#000" opacity={shadowK * 0.75} filter={`url(#${g("nb")})`} />
        <path d="M-2 -4 Q0 10 -4 13 Q0 15 4 13" fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="1.2" />
        <path d="M-9 25 Q0 29 9 25" fill="none" stroke="#7A3B30" strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
        {yaw > -65 && eye(-13)}{yaw < 65 && eye(13)}
        </g>}
        <path d="M-35 -6 Q-36 -48 0 -50 Q36 -48 35 -6 Q30 -34 0 -38 Q-30 -34 -35 -6" fill="#1F1A17" />
        {rims.map((m, i) => <path key={i} d={m.side > 0 ? "M30 -30 Q38 0 28 30" : "M-30 -30 Q-38 0 -28 30"} fill="none" stroke={m.c} strokeWidth="3" opacity={m.o} strokeLinecap="round" />)}
        {torso && rims.map((m, i) => <path key={`t${i}`} d={m.side > 0 ? "M18 37 Q60 42 64 70" : "M-18 37 Q-60 42 -64 70"} fill="none" stroke={m.c} strokeWidth="3" opacity={m.o} strokeLinecap="round" />)}
      </g>
    );
  } else {
    const alb = hex(s.bag.color); const gloss = BAG_MATERIALS[s.bag.material].gloss;
    const shape = s.bag.shape;
    const outline = shape === "tote" ? "M-62 -38 L62 -38 L74 52 Q74 58 68 58 L-68 58 Q-74 58 -74 52 Z" : shape === "cross" ? "M-66 -34 Q-66 -44 -56 -44 L56 -44 Q66 -44 66 -34 L66 48 Q66 58 56 58 L-56 58 Q-66 58 -66 48 Z" : "M0 -50 A54 54 0 1 1 -0.1 -50 Z";
    const half = shape === "round" ? 54 : 70, top = shape === "round" ? -50 : -42, h = shape === "round" ? 108 : 100;
    const zs = zoom * 0.95;
    // จุด/แถบสะท้อน = ภาพของตัวปรับแสงที่สะท้อนบนผิวเงา (ตำแหน่ง = เวกเตอร์กึ่งกลางระหว่างไฟกับกล้อง)
    const specs = gloss > 0 ? r.lights.map((l) => {
      const hv = [l.dir[0], l.dir[1], l.dir[2] + 1]; const hn = Math.hypot(hv[0], hv[1], hv[2]) || 1;
      if (hv[2] / hn < 0.25) return null;
      const x = (hv[0] / Math.hypot(hv[0], hv[2])) * half * 0.95;
      const big = l.apparent; const w = clamp(big * 18, 2.5, 34);
      const tall = l.shape === "strip" || l.shape === "rect" || l.shape === "window" ? clamp(big * 90, 10, h * 0.92) : clamp(big * 50, 3, h * 0.7);
      const y = -(hv[1] / hn) * h * 0.35 - tall / 2;
      return { x, y, w, tall, o: clamp(l.e * ex * 2.4, 0, 1) * gloss * (0.75 + 0.25 * (1 - alb[0] / 255)), soft: l.soft, c: css(l.rgb), round: l.shape === "round" || l.shape === "ring" };
    }).filter(Boolean) : [];
    const texture = s.bag.material === "fabric" ? clamp((1 - soft) * Math.abs(kd[0]) * 1.2, 0.05, 0.6) : s.bag.material === "matte" ? clamp((1 - soft) * Math.abs(kd[0]) * 0.6, 0.03, 0.3) : 0;
    body = (
      <g transform={`translate(200,168) scale(${zs * (0.6 + 0.4 * Math.abs(Math.cos(yr)))},${zs})`}>
        <defs>
          <linearGradient id={g("bag")} x1="0" x2="1">{hStops(alb, 0.15)}</linearGradient>
          {vGrad("v")}
          <clipPath id={g("clip")}><path d={outline} /></clipPath>
          <pattern id={g("tx")} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform={`rotate(${kd[0] > 0 ? 35 : -35})`}><path d="M0 2H4" stroke="#000" strokeWidth="1.1" /></pattern>
          <filter id={g("sb")} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={1.2} /></filter>
          <filter id={g("sb2")} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={3} /></filter>
        </defs>
        {shape === "tote" && <path d="M-34 -38 Q-34 -86 0 -86 Q34 -86 34 -38" fill="none" stroke={css(shade(alb, [0, 0.4, 0.9]))} strokeWidth="7" />}
        {shape === "round" && <path d="M-30 -40 Q0 -100 30 -40" fill="none" stroke={css(shade(alb, [0, 0.4, 0.9]))} strokeWidth="6" />}
        {shape === "cross" && <path d="M-60 -40 Q-90 -120 0 -130 Q90 -120 60 -40" fill="none" stroke={css(shade(alb, [0, 0.4, 0.9]).map((v) => v * 0.8))} strokeWidth="3" />}
        <path d={outline} fill={`url(#${g("bag")})`} />
        <g clipPath={`url(#${g("clip")})`}>
          <rect x={-half - 10} y={top - 10} width={half * 2 + 20} height={h + 20} fill={`url(#${g("v")})`} />
          {texture > 0 && <rect x={-half - 10} y={top - 10} width={half * 2 + 20} height={h + 20} fill={`url(#${g("tx")})`} opacity={texture} />}
          {shape === "cross" && <><path d="M-66 -44 L66 -44 L66 8 Q0 22 -66 8 Z" fill="#000" opacity="0.08" /><path d="M-66 8 Q0 22 66 8" fill="none" stroke="#000" strokeOpacity={0.25 + shadowK * 0.3} strokeWidth="2" /><rect x="-7" y="6" width="14" height="10" rx="2" fill="#C8A24A" /></>}
          {specs.map((p, i) => p && (p.round
            ? <ellipse key={i} cx={p.x} cy={p.y + p.tall / 2} rx={p.w / 2} ry={p.tall / 2} fill={p.c} opacity={p.o} filter={`url(#${g(p.soft > 0.5 ? "sb2" : "sb")})`} />
            : <rect key={i} x={p.x - p.w / 2} y={p.y} width={p.w} height={p.tall} rx={p.w / 3} fill={p.c} opacity={p.o} filter={`url(#${g(p.soft > 0.5 ? "sb2" : "sb")})`} />))}
          {rims.map((m, i) => <rect key={`r${i}`} x={m.side > 0 ? half - 5 : -half - 1} y={top} width="6" height={h} fill={m.c} opacity={m.o * 0.9} filter={`url(#${g("sb")})`} />)}
        </g>
        <path d={outline} fill="none" stroke="#000" strokeOpacity="0.25" strokeWidth="1" />
      </g>
    );
  }

  const floorY = person ? (s.subject === "full" ? 232 : null) : 222;
  const subjW = person ? 70 * zoom : 80 * zoom;
  const hintTop = `${r.lights.length} ${tr("ไฟ", r.lights.length === 1 ? "light" : "lights")} · ${s.wb === "auto" ? tr("WB อัตโนมัติ", "Auto WB") : `WB ${s.wb}K`} · ${r.fstop?.label ?? "-"} · ${s.lens}mm`;
  return (
    <svg viewBox="0 0 400 300" className="block h-auto w-full rounded-lg bg-black" role="img" aria-label={tr("จอกล้อง ภาพที่ถ่ายได้จากการจัดไฟตอนนี้", "Camera view — the picture this lighting produces")}>
      <defs>
        <radialGradient id={g("bg")} cx={0.5 + hot * 0.25} cy="0.45" r="0.8"><stop offset="0" stopColor={bgCss} /><stop offset="1" stopColor={bgEdge} /></radialGradient>
        <filter id={g("ws")} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={blur} /></filter>
        <filter id={g("fs")} x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation={1.5 + soft * 10} /></filter>
        <filter id={g("dof")} x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation={dof * 300} /></filter>
        <filter id={g("dofs")} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={dofSubj * 300} /></filter>
      </defs>
      <g filter={dof * 300 > 0.5 ? `url(#${g("dof")})` : undefined}>
      <rect width="400" height="300" fill={`url(#${g("bg")})`} />
      {s.location === "outdoor" && (
        <g>
          <rect width="400" height="300" fill={s.sun.sky === "overcast" ? "#B8C2CC" : "#8EC1EA"} opacity="0.55" style={{ mixBlendMode: "multiply" }} />
          <path d="M0 150 Q60 110 120 140 Q170 100 230 135 Q300 95 400 130 V300 H0Z" fill="#3F6212" opacity="0.65" style={{ mixBlendMode: "multiply" }} />
          <rect y="230" width="400" height="70" fill="#65A30D" opacity="0.5" style={{ mixBlendMode: "multiply" }} />
        </g>
      )}
      {s.location !== "outdoor" && BACKDROPS[s.backdrop].pattern && <><defs><BackdropDefs prefix={g("bd")} /></defs><rect width="400" height="300" fill={backdropFill(s.backdrop, g("bd"), "none")} opacity="0.75" style={{ mixBlendMode: "overlay" }} /></>}
      {floorY && <rect x="0" y={floorY - 14} width="400" height={300 - floorY + 14} fill="#000" opacity="0.12" />}
      {/* เงาบนฉากหลัง: ชิดฉาก = เงาเข้มชัด · ห่างฉาก = จาง/หลุดเฟรม */}
      {wallShadow > 0.02 && <ellipse cx={200 + sdx} cy={person ? 150 + sdy : 160 + sdy} rx={subjW * 0.9} ry={person ? 110 * zoom : 60 * zoom} fill="#000" opacity={wallShadow} filter={`url(#${g("ws")})`} />}
      </g>
      <g filter={dofSubj * 300 > 0.5 ? `url(#${g("dofs")})` : undefined}>
      {floorY && <ellipse cx={200 - kd[0] * 60 * zoom} cy={floorY} rx={(person ? 40 : 82) * zoom + soft * 26} ry={7 + Math.max(0, 1 - kd[1]) * 5} fill="#000" opacity={clamp(0.25 + shadowK * 0.6, 0, 0.85)} filter={`url(#${g("fs")})`} />}
      {body}
      </g>
      <text x="12" y="20" fontSize="12" fill="#F1F5F9" opacity="0.9">{hintTop}</text>
      <circle cx="384" cy="16" r="5" fill="#E24B4A" />
    </svg>
  );
}

// ───────── ตัวหลัก ─────────
function loadLast(initial?: StudioSetup): StudioSetup {
  if (initial) return cleanSetup(initial);
  try { const raw = localStorage.getItem(LS_KEY); if (raw) return cleanSetup(JSON.parse(raw)); } catch { /* ไม่มี/อ่านไม่ได้ */ }
  return defaultSetup();
}

const CAM_KEY = "erp.studioLab.cam.v1";
/** จอกล้อง: 3D (ค่าเริ่มต้น) · 2D (สำรอง — เครื่องไม่มีการ์ดจอ 3D / โหลดไม่ได้ / ผู้ใช้เลือกเอง) */
/** ระยะเป็นภาษาคน: ซม. / ม. / ไม่สิ้นสุด */
function fmtM(m: number) { return !Number.isFinite(m) || m > 99 ? tr("ไม่สิ้นสุด", "infinity") : m < 1 ? `${Math.round(m * 100)} ${tr("ซม.", "cm")}` : `${m.toFixed(m < 10 ? 2 : 1)} ${tr("ม.", "m")}`; }

/** กรอบภาพตามแพลตฟอร์ม + แถบที่ปุ่ม/แคปชั่นโซเชียลบัง (9:16) — วางทับจอกล้อง ไม่รับคลิก */
// แถบที่โดนบัง = ตัวเลขชุดเดียวกับสตูดิโอวิดีโอโปรโมท (SAFE_ZONES) · เอาค่าที่กว้างกว่าของ TikTok/Reels ให้ปลอดภัยทั้ง 2 แอป
const SAFE = (() => { const z = Object.values(SAFE_ZONES); return { top: Math.max(...z.map((x) => x.top)), bottom: Math.max(...z.map((x) => x.bottom)), right: Math.max(...z.map((x) => x.right)), rightFrom: Math.min(...z.map((x) => x.rightFrom)) }; })();
function FrameOverlay({ frame }: { frame?: FrameRatio }) {
  if (!frame || frame === "4:3") return null;
  const f = frameRect(frame);
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden rounded-lg" aria-hidden="true">
      <div className="absolute outline outline-1 outline-white/80" style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, boxShadow: "0 0 0 9999px rgba(10,14,22,0.6)" }}>
        {frame === "9:16" && (
          <>
            <div className="absolute inset-x-0 top-0 border-b border-dashed border-rose-400 bg-rose-500/25" style={{ height: pc(SAFE.top) }} />
            <div className="absolute inset-x-0 bottom-0 border-t border-dashed border-rose-400 bg-rose-500/25" style={{ height: pc(SAFE.bottom) }} />
            <div className="absolute right-0 border-l border-dashed border-rose-400 bg-rose-500/25" style={{ top: pc(SAFE.rightFrom), bottom: pc(SAFE.bottom), width: pc(SAFE.right) }} />
            <span className="absolute bottom-1 left-1 rounded bg-rose-700 px-1 text-[9px] leading-tight text-white">{tr("ปุ่ม/แคปชั่น IG·TikTok บัง", "IG/TikTok buttons & caption cover this")}</span>
          </>
        )}
      </div>
    </div>
  );
}

function CameraBox({ s, r, cam, onTurn, onSet, video }: { s: StudioSetup; r: StudioResult; cam: CameraResult; onTurn: (turn: number) => void; onSet: (p: Partial<StudioSetup>, key?: string) => void; video: ReactNode }) {
  // ปุ่มกลางเมาส์ลาก / สองนิ้วลาก = หมุนตัวแบบ (เจ้าของเลือก 2026-11-29)
  const wrapRef = useRef<HTMLDivElement>(null);
  const turnDrag = useRef<{ x: number; turn: number } | null>(null);
  const live = useRef({ turn: s.pose.turn, onTurn });
  live.current = { turn: s.pose.turn, onTurn };
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    let t0: { x: number; turn: number } | null = null;
    const mid = (e: TouchEvent) => (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const ts = (e: TouchEvent) => { if (e.touches.length === 2) { t0 = { x: mid(e), turn: live.current.turn }; e.preventDefault(); } };
    const tm = (e: TouchEvent) => { if (t0 && e.touches.length === 2) { e.preventDefault(); live.current.onTurn(Math.round(norm180(t0.turn + (mid(e) - t0.x) * 0.8))); } };
    const te = () => { t0 = null; };
    el.addEventListener("touchstart", ts, { passive: false }); el.addEventListener("touchmove", tm, { passive: false }); el.addEventListener("touchend", te);
    return () => { el.removeEventListener("touchstart", ts); el.removeEventListener("touchmove", tm); el.removeEventListener("touchend", te); };
  }, []);
  const pDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 1) return;
    e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ไม่เป็นไร */ }
    turnDrag.current = { x: e.clientX, turn: s.pose.turn };
  };
  const pMove = (e: RPointerEvent<HTMLDivElement>) => { const d = turnDrag.current; if (d) onTurn(Math.round(norm180(d.turn + (e.clientX - d.x) * 0.6))); };
  const pUp = () => { turnDrag.current = null; };
  // แตะจอเพื่อโฟกัส (เจ้าของเลือก 2026-12-16): แตะกลางภาพ (ตัวแบบ) = โฟกัสตัวแบบ · แตะข้าง ๆ (ฉากหลัง) = โฟกัสฉากหลัง
  const tapFocus = (e: RMouseEvent<HTMLDivElement>) => {
    const tg = e.target as HTMLElement;
    if (e.button !== 0 || tg.closest("button,a,input,[role=slider]") || tg.style.cursor === "crosshair") return;   // crosshair = ตัววัดแสงเปิดอยู่
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const half = clamp((SUBJECTS[s.subject].person ? 0.12 : 0.16) * subjectScale(s), 0.05, 0.45);
    const want = Math.abs(x - 0.5) <= half ? "subject" : "bg";
    if ((s.focus ?? "subject") !== want) onSet({ focus: want });
  };
  const [mode, setMode] = useState<"3d" | "2d">(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(CAM_KEY); } catch { /* อ่านไม่ได้ */ }
    return saved === "2d" || !webglAvailable() ? "2d" : "3d";
  });
  const [ready3d, setReady3d] = useState(false);
  const [failed, setFailed] = useState(false);
  const pick = (m: "3d" | "2d") => { setMode(m); try { localStorage.setItem(CAM_KEY, m); } catch { /* ไม่เป็นไร */ } };
  const show3d = mode === "3d" && !failed;
  const dof = cam.blur * 0.4;   // วงพร่ามัว → ความฟุ้งของภาพ
  // เครื่องมือใต้จอ: จำภาพ/เทียบ · เตือนแสง · ไฟเดี่ยว · วัดแสง (อ่านพิกเซลจากภาพที่วาดจริง)
  const cap3d = useRef<(() => HTMLCanvasElement | null) | null>(null);
  const capture = async () => {
    if (show3d && ready3d && cap3d.current) return cap3d.current();
    const svg = wrapRef.current?.querySelector<SVGSVGElement>('svg[viewBox="0 0 400 300"]');
    return svg ? svgToCanvas(svg) : null;
  };
  const tools = useCameraTools({ s, r, cam, capture, watch: [s, r, cam.blur, mode, ready3d] });
  const rv = tools.soloId ? soloResult(r, tools.soloId) : r;
  return (
    <div>
    <div ref={wrapRef} className={`relative cursor-crosshair ${turnDrag.current ? "cursor-grabbing" : ""}`} onClick={tapFocus} onPointerDown={pDown} onPointerMove={pMove} onPointerUp={pUp} onPointerCancel={pUp}
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }} onAuxClick={(e) => e.preventDefault()}>
      {(!show3d || !ready3d) && <CameraView s={s} r={rv} dof={dof} dofSubj={cam.blurSubj * 0.4} />}
      {show3d && (
        <div className={ready3d ? "" : "pointer-events-none absolute inset-0 opacity-0"}>
          <Studio3D s={s} r={rv} blur={dof} blurSubj={cam.blurSubj * 0.4} captureRef={cap3d} onReady={() => setReady3d(true)} onFail={() => { setFailed(true); setReady3d(false); }} />
        </div>
      )}
      {show3d && !ready3d && <span className="absolute bottom-2 left-2 rounded bg-black/55 px-2 py-0.5 text-[11px] text-white">{tr("กำลังโหลดภาพ 3D…", "Loading 3D view…")}</span>}
      {cam.noise > 0 && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full rounded-lg" style={{ mixBlendMode: "overlay", opacity: 0.25 + cam.noise * 0.5 }} aria-hidden="true">
          <filter id="sl-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" /><feColorMatrix type="saturate" values="0" /></filter>
          <rect width="100%" height="100%" filter="url(#sl-grain)" />
        </svg>
      )}
      <FrameOverlay frame={s.frame} />
      <span className="pointer-events-none absolute left-2 top-7 z-[6] rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-medium text-amber-950">{s.focus === "bg" ? tr("โฟกัส: ฉากหลัง", "Focus: background") : tr("โฟกัส: ตัวแบบ", "Focus: subject")}</span>
      {tools.overlay}
      <div className="absolute right-2 top-9 z-10">{video}</div>
      <div className="absolute right-2 top-2 flex overflow-hidden rounded-md border border-white/40 bg-black/45 text-[11px] font-medium text-white backdrop-blur-sm" role="group" aria-label={tr("แบบจอกล้อง", "Camera view type")}>
        {(["3d", "2d"] as const).map((m) => (
          <button key={m} type="button" onClick={() => pick(m)} disabled={m === "3d" && failed}
            className={`px-2 py-0.5 ${mode === m && !(m === "3d" && failed) || (m === "2d" && failed) ? "bg-white text-slate-900" : "hover:bg-white/20 disabled:opacity-40"}`}
            title={m === "3d" ? (failed ? tr("เครื่องนี้แสดง 3D ไม่ได้", "This device can't show 3D") : tr("ภาพ 3 มิติ — เงาเกิดจากรูปทรงจริง", "3D view — shadows come from real shapes")) : tr("ภาพลายเส้น — เบา เหมาะกับมือถือเครื่องเก่า", "Drawing view — light, good for older phones")}>
            {m.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      <span className="text-[11px] text-slate-500">{tr("กรอบภาพ", "Frame")}</span>
      {FRAMES.map((f) => (
        <button key={f.key} type="button" onClick={() => onSet({ frame: f.key })} className={`rounded-full border px-2 py-0.5 text-[11px] ${(s.frame ?? "4:3") === f.key ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{f.label}</button>
      ))}
    </div>
    <p className="mt-1 text-[11px] leading-snug text-slate-600">
      <Icon name="target" /> {tr("ชัด", "Sharp")} <b>{fmtM(cam.dof.near)} – {fmtM(cam.dof.far)}</b>
      {Number.isFinite(cam.dof.far) && cam.dof.far < 99 && <> ({tr("ระยะชัด", "depth")} {fmtM(cam.dof.far - cam.dof.near)})</>}
      {" · "}{tr("กล้องห่างตัวแบบ", "Camera to subject")} {fmtM(cam.dof.camDist)} · {sensorOf(s).label}
      <span className="text-slate-400"> · {tr("แตะในภาพเพื่อย้ายโฟกัส (กลาง = ตัวแบบ · ข้าง = ฉากหลัง)", "tap the image to move focus (centre = subject · sides = background)")}</span>
    </p>
    {tools.bar}
    </div>
  );
}

/** วาดเฉพาะในเบราว์เซอร์ — เลขทศนิยมของ Math.sin/cos ฝั่งเซิร์ฟเวอร์กับเบราว์เซอร์ต่างกันนิดหน่อย (hydration ไม่ตรง) + ต้องอ่านชุดล่าสุดจากเครื่อง */
export function StudioLab(props: { initial?: StudioSetup; variant?: "page" | "embed" }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <div className="h-[420px] animate-pulse rounded-xl bg-slate-100" aria-label={tr("กำลังเปิดสตูดิโอจำลอง", "Opening the studio simulator")} />;
  return <StudioLabInner {...props} />;
}

function StudioLabInner({ initial, variant = "page" }: { initial?: StudioSetup; variant?: "page" | "embed" }) {
  const recipes = useMemo(() => RECIPES.map((f) => f()), []);
  const { s, change, undo, redo, canUndo, canRedo } = useHistoryState(() => (variant === "page" || initial ? loadLast(initial) : defaultSetup()));
  const [selId, setSelId] = useState<string | null>(s.items[0]?.id ?? null);
  const [recipe, setRecipe] = useState<StudioRecipe | null>(null);
  const [view2, setView2] = useState<"plan" | "side">("plan");
  const [beams, setBeams] = useState(() => { try { return localStorage.getItem(BEAMS_KEY) !== "0"; } catch { return true; } });
  const toggleBeams = () => setBeams((b) => { try { localStorage.setItem(BEAMS_KEY, b ? "0" : "1"); } catch { /* ไม่เป็นไร */ } return !b; });
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  // ชุดไฟจากลิงก์ ?setup=<id> (หน้าเต็มเท่านั้น)
  const linkSetup = useMemo(() => { if (variant !== "page") return null; try { return new URLSearchParams(location.search).get("setup"); } catch { return null; } }, [variant]);
  const loadSetup = (n: StudioSetup, label: string) => {
    change(() => n); setRecipe(null); setSelId(n.items[0]?.id ?? null);
    toast.undo(tr(`เปิดชุดไฟ "${label}" แล้ว`, `Opened setup "${label}"`), () => undo(), { label: tr("ย้อนกลับ", "Undo") });
  };
  // กล้องคู่ผัง (เจ้าของเลือก 2026-11-30): สัดส่วนความกว้างจอกล้อง ลากเส้นแบ่งปรับได้
  const [split, setSplit] = useState(() => { try { const v = Number(localStorage.getItem(SPLIT_KEY)); return v >= 0.35 && v <= 0.72 ? v : 0.56; } catch { return 0.56; } });
  const rowRef = useRef<HTMLDivElement>(null);
  const splitDrag = (e: RPointerEvent<HTMLDivElement>) => {
    const row = rowRef.current; if (!row) return;
    e.preventDefault(); 
    const el = window; let last = split;
    const mv = (ev: PointerEvent) => { const b = row.getBoundingClientRect(); last = clamp((ev.clientX - b.left) / b.width, 0.35, 0.72); setSplit(last); };
    const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); try { localStorage.setItem(SPLIT_KEY, String(Math.round(last * 1000) / 1000)); } catch { /* ไม่เป็นไร */ } };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
  };
  // แผงเครื่องมือขวา พับได้ (จำในเครื่อง)
  const [panelOpen, setPanelOpen] = useState(() => { try { return localStorage.getItem(PANEL_KEY) !== "0"; } catch { return true; } });
  const togglePanel = () => setPanelOpen((v) => { try { localStorage.setItem(PANEL_KEY, v ? "0" : "1"); } catch { /* ไม่เป็นไร */ } return !v; });
  /** กลางแจ้ง = เอาไฟออกทั้งหมด (เหลือรีเฟล็ก/สกริม/V-flat/Flag) · ย้อนกลับได้ (เจ้าของเลือก 2026-11-30) */
  const setLocation = (v: StudioSetup["location"]) => {
    if (v === s.location) return;
    const n = v === "outdoor" ? s.items.filter(isLight).length : 0;
    change((o) => ({ ...o, location: v, items: v === "outdoor" ? o.items.filter((i) => i.kind !== "light") : o.items }));
    if (n) toast.undo(tr(`กลางแจ้ง: เอาไฟออก ${n} ดวง (เหลือรีเฟล็ก/สกริม)`, `Outdoor: removed ${n} light${n > 1 ? "s" : ""} (reflectors/scrims kept)`), () => undo(), { label: tr("ย้อนกลับ", "Undo") });
  };
  const rootRef = useRef<HTMLDivElement>(null);
  // วิดีโอ: เล่นท่ากล้องตัวอย่าง (ชั่วคราว ไม่ลงประวัติ/ไม่บันทึก)
  const [move, setMove] = useState<MoveKey>("orbit");
  const [playT, setPlayT] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    let raf = 0; const t0 = performance.now() - (playT ?? 0) * 5000;
    const tick = (now: number) => { const t = Math.min(1, (now - t0) / 5000); setPlayT(t); if (t < 1) raf = requestAnimationFrame(tick); else setPlaying(false); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  useEffect(() => { if (s.media !== "video") { setPlaying(false); setPlayT(null); } }, [s.media]);
  const sv = useMemo(() => (s.media === "video" && playT !== null ? moveAt(s, move, playT) : s), [s, move, playT]);
  const r0 = useMemo(() => computeStudio(sv), [sv]);
  const cam = useMemo(() => cameraResult(sv, r0), [sv, r0]);
  const r = r0;
  const rShot = useMemo(() => withCamera(r0, cam), [r0, cam]);
  const tips = useMemo(() => explain(s, r), [s, r]);
  const gear = useMemo(() => gearList(s), [s]);
  const selItem = s.items.find((i) => i.id === selId) ?? s.items[0] ?? null;
  const selKey = selItem?.id ?? null;
  // คนเพิ่ม + พร็อพ · ช็อตลิสต์ (เจ้าของเลือก 2026-12-16 ข้อ 2-3)
  const [selExtra, setSelExtra] = useState<string | null>(null);
  const [extraPick, setExtraPick] = useState(false);
  const extras = s.extras ?? [], shots = s.shots ?? [];
  const isExtra = (id: string) => extras.some((e) => e.id === id);
  const setExtra = (id: string, patch: Partial<StudioExtra>, key?: string) => change((o) => ({ ...o, extras: (o.extras ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)) }), key);
  const addExtra = (kind: ExtraKind, model?: StudioExtra["model"]) => {
    if (extras.length >= MAX_EXTRAS) return;
    const n = extras.filter((e) => e.kind === kind).length;
    const e: StudioExtra = { id: newId(), kind, name: kind === "person" ? tr(`นางแบบ ${n + 2}`, `Model ${n + 2}`) : kind === "model" ? model?.name ?? "" : "", a: [40, -40, 70, -70, 25, -25][extras.length % 6], d: kind === "person" ? 0.8 : 1.3, turn: 0, ...(model ? { model } : {}) };
    change((o) => ({ ...o, extras: [...(o.extras ?? []), e] })); setSelExtra(e.id);
  };
  const removeExtra = (id: string) => { change((o) => ({ ...o, extras: (o.extras ?? []).filter((e) => e.id !== id) })); if (selExtra === id) setSelExtra(null); toast.success(tr("ลบแล้ว — กด Ctrl+Z หรือปุ่มย้อนกลับเพื่อเอาคืน", "Removed — press Ctrl+Z or Undo to bring it back")); };
  const setShot = (id: string, patch: Partial<StudioShot>, key?: string) => change((o) => ({ ...o, shots: (o.shots ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }), key);
  const addShot = () => { if (shots.length >= MAX_SHOTS) return; change((o) => ({ ...o, shots: [...(o.shots ?? []), captureShot(o, tr(`ช็อต ${(o.shots ?? []).length + 1}`, `Shot ${(o.shots ?? []).length + 1}`))] })); };
  const useShot = (id: string) => { const sh = shots.find((x) => x.id === id); if (sh) change((o) => applyShot(o, sh)); };
  const moveShot = (i: number, dir: -1 | 1) => change((o) => { const l = [...(o.shots ?? [])]; const j = i + dir; if (j < 0 || j >= l.length) return o; [l[i], l[j]] = [l[j], l[i]]; return { ...o, shots: l }; });
  const removeShot = (id: string) => { change((o) => ({ ...o, shots: (o.shots ?? []).filter((x) => x.id !== id) })); toast.success(tr("ลบช็อตแล้ว — กด Ctrl+Z หรือปุ่มย้อนกลับเพื่อเอาคืน", "Shot removed — press Ctrl+Z or Undo to bring it back")); };
  const isCurrent = (sh: StudioShot) => Math.abs(sh.camA - s.camA) < 1 && sh.lens === s.lens && sh.camH === s.camH && (sh.camDist ?? null) === (s.camDist ?? null);

  useEffect(() => { if (variant !== "page") return; try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /* เก็บไม่ได้ ไม่เป็นไร */ } }, [s, variant]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (variant === "embed" && !rootRef.current?.contains(document.activeElement)) return;
      const k = shortcutKey(e);
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on);
  }, [undo, redo, variant]);

  const set = <K extends keyof StudioSetup>(k: K, v: StudioSetup[K], key?: string) => change((o) => ({ ...o, [k]: v }), key);
  const setItem = (id: string, patch: Partial<StudioLight> | Partial<StudioControl>, key?: string) => change((o) => ({ ...o, items: o.items.map((i) => (i.id === id ? ({ ...i, ...patch } as StudioItem) : i)) }), key);
  const addItem = (it: StudioItem) => { if (s.items.length >= MAX_ITEMS) return; change((o) => ({ ...o, items: [...o.items, it] })); setSelId(it.id); setRecipe(null); };
  const removeItem = (id: string) => { change((o) => ({ ...o, items: o.items.filter((i) => i.id !== id) })); if (selKey === id) setSelId(null); };
  const dupItem = (it: StudioItem) => addItem({ ...it, id: `${it.id.slice(0, 20)}c${Date.now().toString(36)}`, a: clamp(it.a + 25, -180, 180) } as StudioItem);
  const pickRecipe = (rc: StudioRecipe) => { const n = applyRecipe(rc, s); change(() => n); setRecipe(rc); setSelId(n.items[0]?.id ?? null); };
  const copyGear = async () => {
    const text = gear.map((g) => `☐ ${g.item}${g.qty > 1 ? ` × ${g.qty}` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* คัดลอกไม่ได้ */ }
  };

  const recipeSelect = (
    <label className="flex min-w-0 items-center gap-1.5 text-[12px] text-slate-600">
      <span className="shrink-0">{tr("สูตรไฟ", "Recipe")}</span>
      <select className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[12px] sm:w-64 sm:flex-none" value={recipe?.key ?? ""}
        onChange={(e) => { const x = recipes.find((q) => q.key === e.target.value); if (x) pickRecipe(x); }} aria-label={tr("เลือกสูตรไฟ", "Pick a lighting recipe")}>
        <option value="" disabled>{tr("— เลือกสูตรไฟสำเร็จรูป —", "— pick a ready-made setup —")}</option>
        {(["คน", "อารมณ์ภาพ", "สินค้า", "กลางแจ้ง"] as const).map((grp) => (
          <optgroup key={grp} label={GROUP_EN[grp] ? tr(grp, GROUP_EN[grp]) : grp}>
            {recipes.filter((x) => x.group === grp).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
  const recipeBar = (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {(["คน", "อารมณ์ภาพ", "สินค้า", "กลางแจ้ง"] as const).map((grp) => (
        <div key={grp} className="flex shrink-0 items-center gap-1">
          <span className="shrink-0 text-[11px] text-slate-400">{GROUP_EN[grp] ? tr(grp, GROUP_EN[grp]) : grp}</span>
          {recipes.filter((x) => x.group === grp).map((x) => (
            <button key={x.key} type="button" onClick={() => pickRecipe(x)}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[12px] ${recipe?.key === x.key ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{x.label}</button>
          ))}
        </div>
      ))}
    </div>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={undo} disabled={!canUndo} title={tr("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="arrow-back-up" /> {tr("ย้อน", "Undo")}</button>
      <button type="button" onClick={redo} disabled={!canRedo} title={tr("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="arrow-forward-up" /> {tr("ทำซ้ำ", "Redo")}</button>
      <button type="button" onClick={() => { const d = defaultSetup(); change(() => d); setRecipe(null); setSelId(d.items[0].id); }} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] text-slate-500 hover:bg-slate-50"><Icon name="refresh" /> {tr("เริ่มใหม่", "Reset")}</button>
    </div>
  );

  const readout = (
    <div className="grid grid-cols-3 gap-1.5 text-center">
      <div className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="text-[10px] text-slate-400">{tr("อัตราส่วนไฟ", "Light ratio")}</div><div className="text-[13px] font-semibold text-slate-800">{r.ratio === null ? "-" : r.ratio < 1.25 ? "1:1" : `${r.ratio >= 10 ? Math.round(r.ratio) : r.ratio.toFixed(1)}:1`}</div></div>
      <div className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="text-[10px] text-slate-400">{s.cam.mode === "auto" ? tr("กล้องตั้งให้", "Auto camera") : tr("ค่ากล้อง", "Camera")}</div><div className="text-[13px] font-semibold text-slate-800">f/{cam.f} · 1/{cam.shutter}</div></div>
      <div className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="text-[10px] text-slate-400">{tr("ความนุ่มแสง", "Softness")}</div><div className="text-[13px] font-semibold text-slate-800">{r.softness > 0.6 ? tr("นุ่ม", "Soft") : r.softness < 0.25 ? tr("แข็ง", "Hard") : tr("กลาง", "Medium")} {Math.round(r.softness * 100)}%</div></div>
    </div>
  );

  const explainBox = (
    <div className="space-y-2">
      {recipe && (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-2.5 text-[13px] leading-relaxed text-slate-700">
          <div className="mb-0.5 font-semibold text-indigo-700">{tr("สูตร", "Recipe:")} {recipe.label}</div>
          <p>{recipe.why}</p>
          <p className="mt-1 text-[12px] text-indigo-600"><b>{tr("ดูในภาพ:", "Look for:")}</b> {recipe.look}</p>
        </div>
      )}
      <ul className="space-y-1 text-[13px] leading-relaxed text-slate-700" aria-live="polite">
        {tips.map((t, i) => <li key={i} className="flex gap-1.5"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />{t}</li>)}
      </ul>
      {r.ratio !== null && <p className="text-[11px] text-slate-400">{tr("อัตราส่วน", "Ratio")} {ratioText(r.ratio)} · {tr("ค่ากล้องเป็นค่าประมาณ — วัดจริงด้วยเครื่องวัดแสง/ฮิสโตแกรม", "camera values are estimates — check with a light meter/histogram")}</p>}
    </div>
  );

  const gearBox = (
    <Section title={tr(`รายการอุปกรณ์ (${gear.reduce((a, g) => a + g.qty, 0)} ชิ้น)`, `Gear list (${gear.reduce((a, g) => a + g.qty, 0)} items)`)} open={false}>
      <ul className="space-y-0.5 text-[12px] text-slate-700">{gear.map((g) => <li key={g.item} className="flex justify-between gap-2"><span>☐ {g.item}</span>{g.qty > 1 && <span className="text-slate-400">× {g.qty}</span>}</li>)}</ul>
      <button type="button" onClick={() => void copyGear()} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[12px] text-slate-600 hover:bg-slate-50"><Icon name="copy" /> {copied ? tr("คัดลอกแล้ว", "Copied") : tr("คัดลอกรายการ", "Copy list")}</button>
    </Section>
  );

  const subjectBox = (
    <Section title={tr("วัตถุและฉาก", "Subject and set")}>
      <Chips value={s.subject} options={Object.entries(SUBJECTS).map(([k, v]) => [k as SubjectKind, v.label])} onPick={(v) => set("subject", v)} />
      {s.subject === "bag" ? (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <select className={sel} value={s.bag.shape} onChange={(e) => set("bag", { ...s.bag, shape: e.target.value as BagShape })} aria-label={tr("ทรงกระเป๋า", "Bag shape")}>{Object.entries(BAG_SHAPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select className={sel} value={s.bag.material} onChange={(e) => set("bag", { ...s.bag, material: e.target.value as BagMaterial })} aria-label={tr("วัสดุ", "Material")}>{Object.entries(BAG_MATERIALS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </div>
          <div className="flex items-center gap-1.5"><span className="text-[12px] text-slate-500">{tr("สี", "Color")}</span>{BAG_COLORS.map((c) => <button key={c} type="button" onClick={() => set("bag", { ...s.bag, color: c })} aria-label={tr(`สี ${c}`, `Color ${c}`)} className={`h-6 w-6 rounded-full border-2 ${s.bag.color === c ? "border-indigo-500" : "border-white ring-1 ring-slate-200"}`} style={{ background: c }} />)}</div>
          <LibModelRow model={s.bag.model ?? null} onChange={(m) => set("bag", { ...s.bag, model: m })} />
        </>
      ) : (
        <div className="flex items-center gap-1.5"><span className="text-[12px] text-slate-500">{tr("สีผิว", "Skin")}</span>{(["light", "tan", "deep"] as const).map((k) => <button key={k} type="button" onClick={() => set("skin", k)} aria-label={tr(`สีผิว ${k}`, `Skin ${k}`)} className={`h-6 w-6 rounded-full border-2 ${s.skin === k ? "border-indigo-500" : "border-white ring-1 ring-slate-200"}`} style={{ background: css(SKIN[k]) }} />)}</div>
      )}
      <Chips value={s.location} options={[["studio", tr("ในสตูดิโอ", "Studio")], ["outdoor", tr("กลางแจ้ง (แดด)", "Outdoor (sun)")]]} onPick={setLocation} />
      {s.location === "outdoor" ? (
        <div className="space-y-1.5 rounded-lg bg-amber-50/60 p-2">
          <Slider label={tr("เวลา", "Time")} k="sunT" value={s.sun.time} min={6} max={18} step={0.5} fmt={(v) => tr(`${fmtTime(v)} น.`, fmtTime(v))} onChange={(v, k) => set("sun", { ...s.sun, time: v }, k)} />
          <Slider label={tr("ทิศแดด", "Sun direction")} k="sunA" value={s.sun.az} min={-180} max={180} step={1} fmt={(v) => (Math.abs(v) > 120 ? tr("ย้อนแสง", "Backlit") : Math.abs(v) < 45 ? tr("ตามแสง", "Front sun") : v > 0 ? tr("ข้างขวา", "From right") : tr("ข้างซ้าย", "From left"))} onChange={(v, k) => set("sun", { ...s.sun, az: v }, k)} />
          <Chips value={s.sun.sky} options={Object.entries(SKIES).map(([k, v]) => [k as SkyKind, v.label])} onPick={(v) => set("sun", { ...s.sun, sky: v })} />
          <p className="text-[11px] leading-snug text-slate-500">{tr("แดดสูง", "Sun height")} {Math.round(sunElevation(s.sun.time))}° · {SKIES[s.sun.sky].note} · {tr("ใช้รีเฟล็ก/สกริม/V-flat ได้เหมือนในสตูดิโอ", "reflectors, scrims and V-flats work just like in the studio")}</p>
        </div>
      ) : (
        <>
          <p className="text-[11px] font-medium text-slate-500">{tr("ฉากหลัง", "Backdrop")}</p>
          <BackdropPicker value={s.backdrop} color={s.bgColor} onPick={(v, c) => change((o) => ({ ...o, backdrop: v, ...(c ? { bgColor: c } : {}) }), c ? "bgc" : undefined)} />
          <Slider label={tr("ห่างฉาก", "To backdrop")} k="bgDist" value={s.bgDist} min={0.3} max={2.6} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => set("bgDist", v, k)} />
          <Slider label={tr("ไฟห้อง", "Room light")} k="amb" value={Math.round(s.ambient * 100)} min={0} max={100} step={5} fmt={(v) => (v === 0 ? tr("ปิด", "Off") : `${v}%`)} onChange={(v, k) => set("ambient", v / 100, k)} />
        </>
      )}
    </Section>
  );

  const cameraBox = (
    <Section title={tr("กล้อง", "Camera")} open={variant === "page"}>
      <div className="flex items-center gap-2 text-[12px] text-slate-600"><span className="w-[68px] shrink-0">{tr("กล้อง", "Camera")}</span>
        <Chips<SensorKind> value={s.sensor ?? "ff"} options={(Object.keys(SENSORS) as SensorKind[]).map((k): [SensorKind, string] => [k, SENSORS[k].label])} onPick={(v) => set("sensor", v)} />
      </div>
      <p className="text-[11px] leading-snug text-slate-400">{sensorOf(s).note}</p>
      <Slider label={tr("เลนส์", "Lens")} k="lens" value={s.lens} min={24} max={135} step={1} fmt={(v) => `${v}mm`} onChange={(v, k) => set("lens", v, k)} />
      <div className="flex items-center gap-2 text-[12px] text-slate-600"><span className="w-[68px] shrink-0">{tr("เปลี่ยนเลนส์", "Lens change")}</span>
        <Chips value={s.camDist != null ? "dist" : "size"} options={[["size", tr("ล็อกขนาดตัวแบบ", "Keep subject size")], ["dist", tr("ล็อกระยะกล้อง", "Keep camera spot")]]}
          onPick={(v) => set("camDist", v === "dist" ? Math.round(fitDistance(s) * 10) / 10 : null)} />
      </div>
      {s.camDist != null ? (
        <>
          <Slider label={tr("ระยะกล้อง", "Camera dist.")} k="camDist" value={s.camDist} min={0.3} max={12} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => set("camDist", v, k)} />
          <p className="text-[11px] leading-snug text-slate-400">
            {tr(`กล้องยืนที่เดิม — เลนส์ยาว = ตัวแบบใหญ่ขึ้น (ตอนนี้ ${Math.round(subjectScale(s) * 100)}% ของกรอบพอดี)`, `Camera stays put — longer lens = bigger subject (now ${Math.round(subjectScale(s) * 100)}% of a full fit)`)}{" "}
            <button type="button" onClick={() => set("camDist", Math.round(fitDistance(s) * 10) / 10)} className="text-indigo-600 hover:underline">{tr("พอดีกรอบ", "Fit frame")}</button>
          </p>
        </>
      ) : <p className="text-[11px] leading-snug text-slate-400">{tr("ตัวแบบเต็มกรอบเท่าเดิม กล้องเดินเข้า-ออกเอง — ลองเลนส์ 35 กับ 135 ดูฉากหลังถูก “บีบ” เข้ามา", "Subject keeps filling the frame, the camera walks in/out — try 35mm vs 135mm and watch the background get “compressed”")}</p>}
      <Slider label={tr("มุมกล้อง", "Camera angle")} k="camA" value={s.camA} min={-90} max={90} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => set("camA", v, k)} />
      <Slider label={tr("ความสูงกล้อง", "Camera height")} k="camH" value={s.camH} min={-30} max={45} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => set("camH", v, k)} />
      <label className="flex items-center gap-2 text-[12px] text-slate-600"><span className="w-[68px] shrink-0">{tr("ไวต์บาลานซ์", "White balance")}</span>
        <select className={sel} value={String(s.wb)} onChange={(e) => set("wb", e.target.value === "auto" ? "auto" : Number(e.target.value))}>
          <option value="auto">{tr("อัตโนมัติ (ตามไฟ)", "Auto (match lights)")}</option>{[3200, 4300, 5600, 6500].map((k) => <option key={k} value={k}>{k}K</option>)}
        </select>
      </label>
      <p className="text-[11px] text-slate-400">{tr("เลนส์ยาว = ตัวแบบใหญ่ขึ้น เห็นฉากหลังน้อยลง · ลากกล้องในผังเพื่อเปลี่ยนมุมถ่าย (ทิศไฟเทียบกับกล้องจะเปลี่ยนตาม)", "Longer lens = bigger subject, less background · drag the camera in the plan to change the shooting angle (light direction relative to camera changes too)")}</p>
    </Section>
  );

  // พิมพ์ผังไฟ (A4 แนวนอน): วาดผังบน/ด้านข้าง/ภาพจากกล้องแบบซ่อนไว้ แล้วส่งเข้าระบบพิมพ์กลาง
  const [printing, setPrinting] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(async () => {
      try {
        const svgs = [...(printRef.current?.querySelectorAll(":scope > div > svg") ?? [])].map((el) => el.outerHTML);
        const [{ printReportHtmlInNewWindow }, { buildReportHtmlMulti }] = await Promise.all([import("@/components/report"), import("@/lib/template")]);
        const { template, row } = buildStudioPrintBody({ s, r, cam, gear, tips, recipe, plan: svgs[0] ?? "", side: svgs[1] ?? "", shot: svgs[2] ?? "" });
        printReportHtmlInNewWindow(buildReportHtmlMulti(template, [row], row.title));
      } catch { toast.error(tr("เปิดหน้าพิมพ์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't open the print page — try again")); }
      setPrinting(false);
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printing]);
  const printBtn = (
    <button type="button" onClick={() => setPrinting(true)} disabled={printing} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="print" /> {tr("พิมพ์ผังไฟ", "Print setup")}</button>
  );
  const printStage = printing && (
    <div ref={printRef} aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: 620 }}>
      <div><PlanView s={s} r={r} selId={null} beams onSelect={() => {}} onMove={() => {}} onCam={() => {}} /></div>
      <div><SideView s={s} beams selId={null} onHeight={() => {}} onTilt={() => {}} /></div>
      <div><CameraView s={s} r={rShot} dof={cam.blur * 0.4} /></div>
    </div>
  );
  const setPose = (p: Partial<StudioSetup["pose"]>, key?: string) => change((o) => ({ ...o, pose: { ...o.pose, ...p } }), key);
  const setCam = (p: Partial<StudioSetup["cam"]>, key?: string) => change((o) => ({ ...o, cam: { ...o.cam, ...p } }), key);
  const person = SUBJECTS[s.subject].person;
  const keyLight = s.items.find((i): i is StudioLight => isLight(i) && i.id === r.keyId);
  const idx = (list: readonly number[], v: number) => Math.max(0, list.indexOf(v));
  const evPos = clamp(50 + (cam.ev / 3) * 45, 3, 97);
  const shotBox = (
    <div className="space-y-2">
      <Section title={person ? tr("ท่าตัวแบบ", "Subject pose") : tr("หันสินค้า", "Turn product")}>
        <Slider label={tr("หันตัว", "Body turn")} k="pT" value={s.pose.turn} min={-180} max={180} step={5} fmt={(v) => (v === 0 ? tr("ตรง", "Straight") : `${v}°`)} onChange={(v, k) => setPose({ turn: v }, k)} />
        {person && <Slider label={tr("หันหน้า", "Head turn")} k="pH" value={s.pose.head} min={-45} max={45} step={5} fmt={(v) => (v === 0 ? tr("ตามตัว", "With body") : `${v}°`)} onChange={(v, k) => setPose({ head: v }, k)} />}
        {person && <Slider label={tr("เงย/ก้ม", "Chin up/down")} k="pN" value={s.pose.nod} min={-20} max={20} step={5} fmt={(v) => (v === 0 ? tr("ตรง", "Straight") : `${v > 0 ? tr("เงย", "up") : tr("ก้ม", "down")} ${Math.abs(v)}°`)} onChange={(v, k) => setPose({ nod: v }, k)} />}
        <div className="flex flex-wrap gap-1">
          {(person ? POSES : POSES.filter((p) => p.head === 0 && p.nod === 0)).map((p) => (
            <button key={p.key} type="button" title={p.note} onClick={() => setPose({ turn: Math.round(norm180(s.camA + p.turn)), head: person ? p.head : 0, nod: person ? p.nod : 0 })}
              className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12px] text-slate-600 hover:bg-slate-50">{p.label}</button>
          ))}
          {keyLight && <button type="button" title={tr("หันตัวแบบเข้าหาไฟหลัก", "Turn the subject toward the key light")} onClick={() => setPose({ turn: Math.round(norm180(keyLight.a)), head: 0 })} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12px] text-slate-600 hover:bg-slate-50">{tr("หันหาไฟ", "Face the key")}</button>}
        </div>
        <p className="text-[11px] text-slate-400">{tr("บนจอกล้อง: กดปุ่มกลางเมาส์ค้างแล้วลาก (มือถือ: ลาก 2 นิ้ว) = หมุนตัวแบบรอบตัว", "On the camera view: hold the middle mouse button and drag (phone: two-finger drag) to spin the subject")}</p>
      </Section>
      <Section title={tr("ค่ากล้อง (รูรับแสง · ชัตเตอร์ · ISO)", "Camera settings (aperture · shutter · ISO)")}>
        <Chips value={s.cam.mode} options={[["auto", tr("อัตโนมัติ", "Auto")], ["manual", tr("ตั้งเอง", "Manual")]]} onPick={(v) => setCam(v === "manual" ? { mode: v, f: s.sensor === "phone" ? s.cam.f : cam.f, shutter: s.media === "video" ? s.cam.shutter : cam.shutter, iso: cam.iso } : { mode: v })} />
        {s.cam.mode === "manual" ? (
          <>
            {s.sensor === "phone"
              ? <p className="flex items-center gap-2 text-[12px] text-slate-600"><span className="w-[68px] shrink-0">{tr("รูรับแสง", "Aperture")}</span><span className="font-medium text-slate-700">f/{PHONE_F} {tr("(มือถือคงที่)", "(fixed on phones)")}</span></p>
              : <Slider label={tr("รูรับแสง", "Aperture")} k="cF" value={idx(F_LIST, s.cam.f)} min={0} max={F_LIST.length - 1} step={1} fmt={(i) => `f/${F_LIST[i]}`} onChange={(i, k) => setCam({ f: F_LIST[i] }, k)} />}
            {s.media === "video"
              ? <p className="flex items-center gap-2 text-[12px] text-slate-600"><span className="w-[68px] shrink-0">{tr("ชัตเตอร์", "Shutter")}</span><span className="font-medium text-slate-700">{tr("1/50 (ล็อกในโหมดวิดีโอ)", "1/50 (locked in video)")}</span></p>
              : <Slider label={tr("ชัตเตอร์", "Shutter")} k="cS" value={idx(SHUTTER_LIST, s.cam.shutter)} min={0} max={SHUTTER_LIST.length - 1} step={1} fmt={(i) => `1/${SHUTTER_LIST[i]}`} onChange={(i, k) => setCam({ shutter: SHUTTER_LIST[i] }, k)} />}
            <Slider label="ISO" k="cI" value={idx(ISO_LIST, s.cam.iso)} min={0} max={ISO_LIST.length - 1} step={1} fmt={(i) => String(ISO_LIST[i])} onChange={(i, k) => setCam({ iso: ISO_LIST[i] }, k)} />
          </>
        ) : <p className="text-[12px] text-slate-600">{tr("กล้องเลือกให้:", "Camera chose:")} <b>f/{cam.f}</b> · <b>1/{cam.shutter}</b> · <b>ISO {cam.iso}</b></p>}
        <div>
          <div className="flex justify-between text-[11px] text-slate-500"><span>{tr("วัดแสง", "Meter")}</span><span className={`font-medium ${Math.abs(cam.ev) < 0.4 ? "text-emerald-600" : "text-amber-600"}`}>{Math.abs(cam.ev) < 0.4 ? tr("พอดี (0 EV)", "Correct (0 EV)") : `${cam.ev > 0 ? tr("สว่างเกิน +", "Over +") : tr("มืดไป ", "Under ")}${cam.ev.toFixed(1)} EV`}</span></div>
          <div className="relative mt-1 h-1.5 rounded-full bg-gradient-to-r from-slate-800 via-slate-400 to-slate-50 ring-1 ring-slate-200"><span className="absolute -top-1 h-3.5 w-0.5 rounded bg-rose-500" style={{ left: `${evPos}%` }} /></div>
          <div className="mt-0.5 flex justify-between text-[10px] text-slate-400"><span>−3</span><span>0</span><span>+3</span></div>
        </div>
        {cam.notes.length > 0 && <ul className="space-y-0.5 text-[11px] leading-snug text-slate-500">{cam.notes.map((n) => <li key={n}>• {n}</li>)}</ul>}
      </Section>
    </div>
  );
  const videoToggle = (
    <div className="flex overflow-hidden rounded-md border border-white/40 bg-black/45 text-[11px] font-medium text-white backdrop-blur-sm" role="group" aria-label={tr("ภาพนิ่งหรือวิดีโอ", "Photo or video")}>
      {([["photo", "camera", tr("ภาพนิ่ง", "Photo")], ["video", "video", tr("วิดีโอ", "Video")]] as const).map(([k, ic, l]) => (
        <button key={k} type="button" onClick={() => set("media", k)} className={`inline-flex items-center gap-1 px-2 py-0.5 ${s.media === k ? "bg-white text-slate-900" : "hover:bg-white/20"}`}><Icon name={ic} /> {l}</button>
      ))}
    </div>
  );
  const pausedN = r.paused.length;
  const videoBar = s.media === "video" && (
    <div className="mt-1.5 space-y-1.5 rounded-lg border border-slate-200 bg-white p-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[11px] text-slate-500">{tr("ท่ากล้อง", "Camera move")}</span>
        {MOVES().map(([k, l]) => (
          <button key={k} type="button" onClick={() => { setMove(k); setPlayT(null); setPlaying(false); }} className={`rounded-full border px-2 py-0.5 text-[11px] ${move === k ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => { if (playing) setPlaying(false); else { if ((playT ?? 0) >= 1) setPlayT(0); setPlaying(true); } }} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[12px] text-slate-700 hover:bg-slate-50" aria-label={playing ? tr("หยุด", "Pause") : tr("เล่น", "Play")}><Icon name={playing ? "player-pause" : "player-play"} /> {playing ? tr("หยุด", "Pause") : tr("เล่น", "Play")}</button>
        <input type="range" min={0} max={100} step={1} value={Math.round((playT ?? 0) * 100)} onChange={(e) => { setPlaying(false); setPlayT(Number(e.target.value) / 100); }} className="min-w-0 flex-1 accent-indigo-600" aria-label={tr("ตำแหน่งวิดีโอ", "Video position")} />
        <span className="w-12 text-right text-[11px] text-slate-500">{((playT ?? 0) * 5).toFixed(1)}/5{tr(" วิ", "s")}</span>
        {playT !== null && <button type="button" onClick={() => { setPlaying(false); setPlayT(null); }} className="text-[11px] text-slate-400 hover:text-slate-700">{tr("กลับท่าเดิม", "Reset move")}</button>}
      </div>
      {pausedN > 0 && <p className="rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-700"><Icon name="alert-triangle" /> {tr(`วิดีโอใช้แฟลชไม่ได้ — พักแฟลช ${pausedN} ดวงไว้ (ใช้ไฟต่อเนื่อง COB / แผง / แท่ง แทน)`, `Flash can't be used for video — ${pausedN} flash ${pausedN === 1 ? "is" : "are"} paused (use continuous COB / panel / tube lights instead)`)}</p>}
    </div>
  );

  const itemsBox = (
    <Section title={tr(`ไฟและตัวคุมแสง (${s.items.length}/${MAX_ITEMS})`, `Lights and controls (${s.items.length}/${MAX_ITEMS})`)}>
      <div className="space-y-1">
        {s.items.map((it) => (
          <div key={it.id} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] ${it.id === selKey ? "border-indigo-300 bg-indigo-50" : "border-transparent hover:bg-slate-50"}`}>
            <button type="button" onClick={() => setSelId(it.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
              <span className="h-3 w-3 shrink-0 rounded-sm border border-slate-300" style={{ background: isLight(it) ? css(lightRgb(it)) : it.kind === "vflat" || it.kind === "flag" ? "#1F2937" : it.kind === "refl-gold" ? "#E7B65A" : it.kind === "refl-silver" ? "#CBD5E1" : "#fff" }} />
              <span className="truncate">{itemLabel(it)}{r.keyId === it.id && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-700">{tr("ไฟหลัก", "Key")}</span>}{isLight(it) && r.lights.find((l) => l.id === it.id)?.blocked && <span className="ml-1 rounded bg-rose-100 px-1 text-[10px] text-rose-700">{tr("โดนบัง", "Blocked")}</span>}</span>
            </button>
            <button type="button" onClick={() => dupItem(it)} disabled={s.items.length >= MAX_ITEMS} aria-label={tr("ทำซ้ำชิ้นนี้", "Duplicate")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon name="copy" /></button>
            <button type="button" onClick={() => removeItem(it.id)} aria-label={tr("ลบชิ้นนี้", "Delete")} className="text-slate-400 hover:text-rose-600"><Icon name="trash" /></button>
          </div>
        ))}
        {!s.items.length && <p className="py-2 text-center text-[12px] text-slate-400">{tr("ยังไม่มีไฟ — เพิ่มไฟ หรือเลือกสูตรไฟด้านบน", "No lights yet — add a light or pick a recipe above")}</p>}
      </div>
      <div className="flex flex-wrap gap-1">
        {([[tr("+ ไฟ", "+ Light"), () => addItem(newLight())], [tr("+ รีเฟล็ก", "+ Reflector"), () => addItem(newControl("refl-white"))], [tr("+ V-flat ดำ", "+ Black V-flat"), () => addItem(newControl("vflat"))], ["+ Flag", () => addItem(newControl("flag", 30))], [tr("+ สกริม", "+ Scrim"), () => addItem(newControl("scrim", s.location === "outdoor" ? s.sun.az : 40))]] as [string, () => void][]).map(([l, f]) => (
          <button key={l} type="button" onClick={f} disabled={s.items.length >= MAX_ITEMS} className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">{l}</button>
        ))}
      </div>
      {selItem && isLight(selItem) && (
        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2">
          <p className="text-[11px] font-medium text-slate-500">{tr("ชนิดไฟ", "Light type")}</p>
          <TypePicker value={selItem.type} mod={selItem.mod} onPick={(t: LightType) => setItem(selItem.id, { type: t, k: LIGHT_TYPES[t].k, mod: fitMod(t, selItem.mod) })} />
          <p className="pt-1 text-[11px] font-medium text-slate-500">{tr("ตัวปรับแสง", "Modifier")}</p>
          <ModPicker type={selItem.type} value={selItem.mod} onPick={(m: ModifierKey) => setItem(selItem.id, { mod: m })} />
          <p className="text-[11px] leading-snug text-slate-500">{LIGHT_TYPES[selItem.type].note} · {modSpec(selItem).note}</p>
          <Slider label={tr("ความแรง", "Power")} k={`p${selItem.id}`} value={selItem.power} min={5} max={100} step={5} fmt={(v) => `${v}%`} onChange={(v, k) => setItem(selItem.id, { power: v }, k)} />
          <div className="flex items-center gap-2 text-[12px] text-slate-600">
            <span className="w-[68px] shrink-0">{tr("สีไฟ", "Light color")}</span>
            <Chips value={selItem.color ? "rgb" : "k"} options={[["k", tr("เคลวิน", "Kelvin")], ["rgb", "RGB"]]} onPick={(v) => setItem(selItem.id, { color: v === "rgb" ? selItem.color ?? RGB_PRESETS[0] : undefined })} />
          </div>
          {selItem.color ? (
            <div className="flex flex-wrap items-center gap-1.5 pl-[76px]">
              {RGB_PRESETS.map((c) => <button key={c} type="button" onClick={() => setItem(selItem.id, { color: c })} aria-label={tr(`สีไฟ ${c}`, `Light color ${c}`)} className={`h-6 w-6 rounded-full border-2 ${selItem.color === c ? "border-slate-800" : "border-white ring-1 ring-slate-200"}`} style={{ background: c }} />)}
              <label className="relative h-6 w-6 overflow-hidden rounded-full border-2 border-white ring-1 ring-slate-200" title={tr("เลือกสีเอง", "Pick any color")} style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
                <input type="color" value={selItem.color} onChange={(e) => setItem(selItem.id, { color: e.target.value }, `c${selItem.id}`)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={tr("เลือกสีไฟเอง", "Pick a light color")} />
              </label>
            </div>
          ) : <Slider label={tr("สีแสง", "Color temp")} k={`k${selItem.id}`} value={selItem.k} min={2700} max={7500} step={100} fmt={(v) => `${v}K`} onChange={(v, k) => setItem(selItem.id, { k: v }, k)} />}
          {s.location !== "outdoor" && (
            <div className="flex items-center gap-2 text-[12px] text-slate-600">
              <span className="w-[68px] shrink-0">{tr("ส่องที่", "Aim at")}</span>
              <Chips value={selItem.aim === "bg" ? "bg" : "subj"} options={[["subj", tr("ตัวแบบ", "Subject")], ["bg", tr("ฉากหลังอย่างเดียว", "Backdrop only")]]} onPick={(v) => setItem(selItem.id, { aim: v === "bg" ? "bg" : undefined })} />
            </div>
          )}
          <Slider label={tr("ระยะ", "Distance")} k={`d${selItem.id}`} value={selItem.d} min={0.4} max={2.8} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => setItem(selItem.id, { d: v }, k)} />
          <Slider label={tr("มุมรอบ", "Angle")} k={`a${selItem.id}`} value={selItem.a} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => setItem(selItem.id, { a: v }, k)} />
          <Slider label={tr("มุมสูง", "Height")} k={`h${selItem.id}`} value={selItem.h} min={-40} max={85} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => setItem(selItem.id, { h: v }, k)} />
          {selItem.type !== "window" && <Slider label={tr("เอียงหัวไฟ", "Tilt head")} k={`t${selItem.id}`} value={selItem.tilt ?? 0} min={-30} max={30} step={1} fmt={(v) => (v === 0 ? tr("ตรงตัวแบบ", "At subject") : `${v > 0 ? tr("เงย", "up") : tr("ก้ม", "down")} ${Math.abs(v)}°`)} onChange={(v, k) => setItem(selItem.id, { tilt: v }, k)} />}
        </div>
      )}
      {selItem && !isLight(selItem) && (
        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2">
          <select className={sel} value={selItem.kind} aria-label={tr("ชนิดตัวคุมแสง", "Control type")} onChange={(e) => setItem(selItem.id, { kind: e.target.value as ControlKind })}>
            {Object.entries(CONTROLS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <p className="text-[11px] leading-snug text-slate-500">{CONTROLS[selItem.kind].note}</p>
          <Slider label={tr("ระยะ", "Distance")} k={`d${selItem.id}`} value={selItem.d} min={0.4} max={2.8} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => setItem(selItem.id, { d: v }, k)} />
          <Slider label={tr("มุมรอบ", "Angle")} k={`a${selItem.id}`} value={selItem.a} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => setItem(selItem.id, { a: v }, k)} />
        </div>
      )}
    </Section>
  );

  // สตอรี่บอร์ด: วาดภาพลายเส้นของทุกช็อตแบบซ่อนไว้ แล้วพิมพ์หน้าละ 8 ช็อต (ระบบพิมพ์กลาง)
  const [boarding, setBoarding] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!boarding) return;
    const t = setTimeout(async () => {
      try {
        const svgs = [...(boardRef.current?.querySelectorAll(":scope > div > svg") ?? [])].map((el) => el.outerHTML);
        const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
        const cells = shots.map((sh, i) => { const inf = shotInfo(s, sh);
          return `<td style="width:50%;padding:6px;vertical-align:top"><div style="border:1px solid #cbd5e1;border-radius:6px;overflow:hidden">${svgs[i] ?? ""}</div>
            <div style="font:600 12px sans-serif;margin-top:4px">${shotLetter(i)}. ${esc(sh.name)}</div>
            <div style="font:11px sans-serif;color:#475569">${esc(tr(inf.size, inf.sizeEn))} · ${sh.lens}mm · ${sh.frame} · ${esc(inf.inFrame.join(", "))}</div>
            ${sh.note ? `<div style="font:11px sans-serif;color:#334155">${esc(sh.note)}</div>` : ""}</td>`; });
        const pages: string[] = [];
        for (let i = 0; i < cells.length; i += 8) {
          const rows: string[] = [];
          for (let j = i; j < Math.min(i + 8, cells.length); j += 2) rows.push(`<tr>${cells[j]}${cells[j + 1] ?? "<td></td>"}</tr>`);
          pages.push(`<div style="page-break-after:always"><h2 style="font:700 16px sans-serif;margin:0 0 6px">${esc(tr("สตอรี่บอร์ด", "Storyboard"))} — ${esc(tr("สตูดิโอจำลอง", "Studio simulator"))} (${Math.floor(i / 8) + 1}/${Math.ceil(cells.length / 8)})</h2><table style="width:100%;border-collapse:collapse">${rows.join("")}</table></div>`);
        }
        const { printReportHtmlInNewWindow } = await import("@/components/report");
        printReportHtmlInNewWindow(pages.join(""));
      } catch { toast.error(tr("เปิดหน้าพิมพ์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't open the print page — try again")); }
      setBoarding(false);
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boarding]);
  const boardStage = boarding && (
    <div ref={boardRef} aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: 400 }}>
      {shots.map((sh) => { const v = applyShot(s, sh); const rv = computeStudio(v); const cv = cameraResult(v, rv);
        return <div key={sh.id}><CameraView s={v} r={withCamera(rv, cv)} dof={cv.blur * 0.4} dofSubj={cv.blurSubj * 0.4} /></div>; })}
    </div>
  );
  const exportShots = async () => {
    try {
      const { exportTable } = await import("@/lib/export");
      const rows = shots.map((sh, i) => { const inf = shotInfo(s, sh); return { no: shotLetter(i), name: sh.name, size: tr(inf.size, inf.sizeEn), lens: `${sh.lens}mm`, frame: sh.frame, angle: `${sh.camA}°`, height: `${sh.camH}°`, focus: sh.focus === "bg" ? tr("ฉากหลัง", "Background") : tr("ตัวแบบ", "Subject"), who: inf.inFrame.join(", "), note: sh.note }; });
      await exportTable({ format: "excel", filename: "studio-shot-list", rows, context: { entityType: "studio_shot_list", mode: "visible", totalRows: rows.length },
        columns: [{ key: "no", header: tr("ช็อต", "Shot") }, { key: "name", header: tr("ชื่อ", "Name") }, { key: "size", header: tr("ขนาดภาพ", "Shot size") }, { key: "lens", header: tr("เลนส์", "Lens") }, { key: "frame", header: tr("กรอบ", "Frame") },
          { key: "angle", header: tr("มุมกล้อง", "Camera angle") }, { key: "height", header: tr("ความสูงกล้อง", "Camera height") }, { key: "focus", header: tr("โฟกัส", "Focus") }, { key: "who", header: tr("ในเฟรม", "In frame") }, { key: "note", header: tr("โน้ต", "Note") }] });
    } catch { toast.error(tr("ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง", "Export failed — try again")); }
  };
  const inp = "h-7 min-w-0 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] text-slate-700";
  const shotsBox = (
    <Section title={tr(`ช็อตลิสต์ (${shots.length}/${MAX_SHOTS})`, `Shot list (${shots.length}/${MAX_SHOTS})`)} open={variant === "page"}>
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={addShot} disabled={shots.length >= MAX_SHOTS} className="h-7 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[12px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40">{tr("+ เก็บมุมกล้องนี้", "+ Save this angle")}</button>
        <button type="button" onClick={() => setBoarding(true)} disabled={!shots.length || boarding} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="print" /> {tr("พิมพ์สตอรี่บอร์ด", "Print storyboard")}</button>
        <button type="button" onClick={() => void exportShots()} disabled={!shots.length} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="download" /> Excel</button>
      </div>
      {!shots.length && <p className="py-1 text-[12px] text-slate-400">{tr("จัดกล้องให้ได้มุมที่ชอบ แล้วกด “เก็บมุมกล้องนี้” — ทำได้หลายมุม (A B C …) ระบบบอกขนาดภาพและใครอยู่ในเฟรมให้เอง", "Set up an angle you like, then press “Save this angle” — save several (A B C …); shot size and who's in frame are worked out for you")}</p>}
      <div className="space-y-1">
        {shots.map((sh, i) => { const inf = shotInfo(s, sh); const cur = isCurrent(sh);
          return (
            <div key={sh.id} className={`space-y-1 rounded-lg border p-1.5 ${cur ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200"}`}>
              <div className="flex items-center gap-1">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{shotLetter(i)}</span>
                <input className={`${inp} flex-1`} value={sh.name} onChange={(e) => setShot(sh.id, { name: e.target.value.slice(0, 80) }, `sn${sh.id}`)} aria-label={tr("ชื่อช็อต", "Shot name")} />
                <button type="button" onClick={() => moveShot(i, -1)} disabled={i === 0} aria-label={tr("เลื่อนขึ้น", "Move up")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon name="chevron-up" /></button>
                <button type="button" onClick={() => moveShot(i, 1)} disabled={i === shots.length - 1} aria-label={tr("เลื่อนลง", "Move down")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon name="chevron-down" /></button>
                <button type="button" onClick={() => removeShot(sh.id)} aria-label={tr("ลบช็อต", "Delete shot")} className="text-slate-400 hover:text-rose-600"><Icon name="trash" /></button>
              </div>
              <div className="flex flex-wrap items-center gap-1 pl-7 text-[11px] text-slate-500">
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">{tr(inf.size, inf.sizeEn)}</span>
                <span>{sh.lens}mm · {sh.frame} · {sh.camA}°</span>
                <span className="truncate">· {inf.inFrame.join(", ")}</span>
                {cur ? <span className="ml-auto text-indigo-600">{tr("มุมนี้อยู่", "Current")}</span>
                  : <button type="button" onClick={() => useShot(sh.id)} className="ml-auto text-indigo-600 hover:underline">{tr("ใช้มุมนี้", "Use angle")}</button>}
              </div>
              <div className="flex items-center gap-1 pl-7">
                <input className={`${inp} flex-1`} value={sh.note} placeholder={tr("โน้ต เช่น ดันกล้องเข้า / ให้นางแบบเดินออก", "Note, e.g. push in / model walks out")} onChange={(e) => setShot(sh.id, { note: e.target.value.slice(0, 300) }, `sno${sh.id}`)} aria-label={tr("โน้ตช็อต", "Shot note")} />
                {cur ? null : <button type="button" onClick={() => setShot(sh.id, { camA: s.camA, camH: s.camH, lens: s.lens, camDist: s.camDist ?? null, frame: s.frame ?? "4:3", focus: s.focus ?? "subject" })} title={tr("เก็บมุมกล้องตอนนี้ทับช็อตนี้", "Overwrite this shot with the current angle")} className="shrink-0 text-[11px] text-slate-400 hover:text-slate-700">{tr("อัปเดตมุม", "Update")}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
  const selE = extras.find((e) => e.id === selExtra) ?? null;
  const castBox = (
    <Section title={tr(`คนและพร็อพ (${extras.length}/${MAX_EXTRAS})`, `People and props (${extras.length}/${MAX_EXTRAS})`)} open={false}>
      <div className="flex flex-wrap gap-1">
        {(["person", "table", "sofa", "chair", "stand"] as ExtraKind[]).map((k) => (
          <button key={k} type="button" onClick={() => addExtra(k)} disabled={extras.length >= MAX_EXTRAS} className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">+ {EXTRA_KINDS[k].label}</button>
        ))}
        <button type="button" onClick={() => setExtraPick(true)} disabled={extras.length >= MAX_EXTRAS} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="box" /> {tr("+ จากคลัง 3D", "+ From 3D library")}</button>
      </div>
      <div className="space-y-1">
        {extras.map((e) => (
          <div key={e.id} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] ${e.id === selExtra ? "border-indigo-300 bg-indigo-50" : "border-transparent hover:bg-slate-50"}`}>
            <button type="button" onClick={() => setSelExtra(e.id)} className="min-w-0 flex-1 truncate text-left">{e.name || EXTRA_KINDS[e.kind].label} <span className="text-slate-400">· {EXTRA_KINDS[e.kind].label}</span></button>
            <button type="button" onClick={() => { if (extras.length < MAX_EXTRAS) change((o) => ({ ...o, extras: [...(o.extras ?? []), { ...e, id: newId(), a: clamp(e.a + 25, -180, 180) }] })); }} disabled={extras.length >= MAX_EXTRAS} aria-label={tr("ทำซ้ำ", "Duplicate")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon name="copy" /></button>
            <button type="button" onClick={() => removeExtra(e.id)} aria-label={tr("ลบ", "Delete")} className="text-slate-400 hover:text-rose-600"><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      {selE && (
        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2">
          <label className="flex items-center gap-2 text-[12px] text-slate-600"><span className="w-[68px] shrink-0">{tr("ชื่อ", "Name")}</span>
            <input className={`${inp} flex-1`} value={selE.name} placeholder={EXTRA_KINDS[selE.kind].label} onChange={(ev) => setExtra(selE.id, { name: ev.target.value.slice(0, 60) }, `en${selE.id}`)} /></label>
          <Slider label={tr("หันตัว", "Turn")} k={`et${selE.id}`} value={selE.turn} min={-180} max={180} step={5} fmt={(v) => `${v}°`} onChange={(v, k) => setExtra(selE.id, { turn: v }, k)} />
          <Slider label={tr("ระยะจากตัวแบบ", "From subject")} k={`ed${selE.id}`} value={selE.d} min={0.3} max={4} step={0.1} fmt={(v) => `${v.toFixed(1)} ${tr("ม.", "m")}`} onChange={(v, k) => setExtra(selE.id, { d: v }, k)} />
          <Slider label={tr("มุมรอบ", "Angle")} k={`ea${selE.id}`} value={selE.a} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v, k) => setExtra(selE.id, { a: v }, k)} />
        </div>
      )}
      <p className="text-[11px] leading-snug text-slate-400">{tr("ลากในผังบนได้ · เห็นในจอ 3D (จอลายเส้นยังไม่วาด) · ยังไม่บังแสง/สะท้อนแสงในตัวเลขช่างไฟ", "Drag in the top view · shows in the 3D view (not the drawing view) · not yet counted in the light numbers")}</p>
      {extraPick && <ModelPicker open={extraPick} onClose={() => setExtraPick(false)} title={tr("เลือกพร็อพจากคลังโมเดล 3D", "Pick a prop from the 3D model library")} placeLabel={tr("วางในฉาก", "Place in scene")}
        onPick={(m) => addExtra("model", { ref: m.model_ref, name: m.name, h: clamp(Number(m.h) || 80, 3, 300) })} />}
    </Section>
  );

  const views = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-1 flex flex-wrap items-center gap-1 text-[12px]">
        {([["plan", tr("ผังบน", "Top view")], ["side", tr("ด้านข้าง (สูง/เอียง)", "Side (height/tilt)")]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setView2(k)} className={`rounded-md px-2 py-0.5 ${view2 === k ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-100"}`}>{l}</button>
        ))}
        <button type="button" onClick={toggleBeams} aria-pressed={beams} title={beams ? tr("ซ่อนลำแสง", "Hide beams") : tr("โชว์ลำแสง", "Show beams")} className={`ml-1 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] ${beams ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}><Icon name={beams ? "eye" : "eye-off"} /> {tr("ลำแสง", "Beams")}</button>
        <span className="ml-auto text-[11px] text-slate-400">{view2 === "plan" ? tr("ลากไฟ/กล้องได้", "Drag lights/camera") : tr("ลากไฟขึ้น-ลง · ลากปุ่มกลม = เอียง", "Drag lights up/down · drag the dot to tilt")}</span>
      </div>
      <div className="min-h-0 lg:flex-1">{view2 === "plan"
        ? <PlanView s={sv} r={r} selId={selExtra && isExtra(selExtra) ? selExtra : selKey} beams={beams} onShot={useShot}
            onSelect={(id) => { if (isExtra(id)) setSelExtra(id); else { setSelExtra(null); setSelId(id); } }}
            onMove={(id, a, d) => (isExtra(id) ? setExtra(id, { a, d }, `mx${id}`) : setItem(id, { a, d }, `mv${id}`))} onCam={(a) => set("camA", a, "cam")} onPower={(id, p) => setItem(id, { power: p }, `p${id}`)} />
        : <SideView s={sv} beams={beams} selId={selItem && isLight(selItem) ? selItem.id : s.items.find(isLight)?.id ?? null} onHeight={(id, h) => { setSelId(id); setItem(id, { h }, `h${id}`); }} onTilt={(id, t) => { setSelId(id); setItem(id, { tilt: t }, `t${id}`); }} />}</div>
    </div>
  );

  if (variant === "embed") {
    return (
      <div ref={rootRef} className="space-y-2">
        {recipeBar}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {views}
          <div><p className="mb-1 text-[12px] text-slate-500">{tr("จอกล้อง (ภาพที่ถ่ายได้)", "Camera view (the shot)")}</p><CameraBox s={sv} r={rShot} cam={cam} onTurn={(t) => setPose({ turn: t }, "pT")} onSet={(p, k) => change((o) => ({ ...o, ...p }), k)} video={videoToggle} />{videoBar}</div>
        </div>
        {readout}
        {shotBox}
        {explainBox}
        {toolbar}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">{itemsBox}<div className="space-y-2">{subjectBox}{cameraBox}{shotsBox}{castBox}{gearBox}</div></div>
        {boardStage}
      </div>
    );
  }

  // แบบ A (เจ้าของเลือก 2026-11-30): ซ้าย = จอกล้อง (ล็อกอยู่กับที่) + ผัง + คำอธิบาย · ขวา = แผงเครื่องมือลอย พับได้ทั้งแผง/ทีละหมวด
  //   มือถือ: จอกล้องติดบนจอ → ผัง → คำอธิบาย → เครื่องมือ
  return (
    <div ref={rootRef} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">{toolbar}<StudioSetupsMenu s={s} onLoad={loadSetup} openId={linkSetup} />{recipeSelect}<div className="ml-auto flex items-center gap-1.5">{printBtn}
        <button type="button" onClick={togglePanel} aria-expanded={panelOpen} className="hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 lg:inline-flex">
          <Icon name="layout-sidebar-right" /> {panelOpen ? tr("พับเครื่องมือ", "Hide tools") : tr("เครื่องมือ", "Tools")}
        </button></div>
      </div>
      <div className={`grid grid-cols-1 gap-3 ${panelOpen ? "lg:grid-cols-[minmax(0,1fr)_380px]" : "lg:grid-cols-[minmax(0,1fr)]"}`}>
        <div className="min-w-0 space-y-3">
          {/* PC: จอกล้อง | ผัง คู่กัน ล็อกอยู่กับที่ (ลากเส้นแบ่งปรับขนาด) · มือถือ: จอกล้องติดบนจอ ผังอยู่ล่าง */}
          <div className="z-20 bg-white pb-1 lg:sticky lg:top-0">
            <div className="mx-auto" style={{ maxWidth: `calc(55vh * 4 / 3 / ${split})` }}>
              <div ref={rowRef} className="flex flex-col gap-2 lg:flex-row lg:gap-0">
                <div className="sticky top-0 z-20 bg-white lg:static lg:shrink-0" style={{ flexBasis: `${split * 100}%` }}>
                  <p className="mb-1 flex items-center gap-1 text-[12px] text-slate-500"><Icon name="lock" /> {tr("จอกล้อง (ภาพที่ถ่ายได้) — ล็อกอยู่กับที่", "Camera view (the shot) — stays in place")}</p>
                  <CameraBox s={sv} r={rShot} cam={cam} onTurn={(t) => setPose({ turn: t }, "pT")} onSet={(p, k) => change((o) => ({ ...o, ...p }), k)} video={videoToggle} />{videoBar}
                </div>
                <div onPointerDown={splitDrag} role="separator" aria-orientation="vertical" aria-label={tr("ลากปรับขนาดจอกล้อง/ผัง", "Drag to resize camera/plan")}
                  className="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center lg:flex"><span className="h-10 w-1 rounded-full bg-slate-200 group-hover:bg-indigo-400" /></div>
                <div className="min-w-0 lg:relative lg:flex-1"><div className="lg:absolute lg:inset-0">{views}</div></div>
              </div>
              <div className="mt-1.5">{readout}</div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div>{explainBox}</div>
            <div className="space-y-2">{gearBox}</div>
          </div>
        </div>
        {panelOpen && (
          <aside className="space-y-2 lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:self-start lg:overflow-y-auto lg:pr-1" aria-label={tr("เครื่องมือ", "Tools")}>
            {itemsBox}{shotsBox}{shotBox}{subjectBox}{castBox}{cameraBox}
          </aside>
        )}
        {!panelOpen && <div className="space-y-2 lg:hidden">{itemsBox}{shotsBox}{shotBox}{subjectBox}{castBox}{cameraBox}</div>}
      </div>
      {printStage}{boardStage}
    </div>
  );
}

/** สินค้าเป็นโมเดลจากคลังโมเดล 3D กลาง (จอ 3D ใช้โมเดลจริง ขนาดจริง · จอ 2D ยังวาดเป็นกระเป๋า) */
function LibModelRow({ model, onChange }: { model: { ref: string; name: string; h: number } | null; onChange: (m: { ref: string; name: string; h: number } | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
      <Icon value="i:cube" />
      {model ? <span className="min-w-0 flex-1 truncate text-slate-700" title={model.name}>{model.name} · {tr(`สูง ${model.h} ซม.`, `${model.h} cm tall`)}</span> : <span className="flex-1 text-slate-500">{tr("ใช้โมเดลสินค้าจริงจากคลัง (จอ 3D)", "Use a real product model (3D view)")}</span>}
      <button type="button" onClick={() => setOpen(true)} className="rounded border border-indigo-200 px-1.5 py-0.5 text-indigo-700 hover:bg-indigo-50">{model ? tr("เปลี่ยน", "Change") : tr("เลือกจากคลัง", "From library")}</button>
      {model && <button type="button" onClick={() => onChange(null)} className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-50">{tr("ใช้กระเป๋าที่วาด", "Use drawn bag")}</button>}
      {open && <ModelPicker open onClose={() => setOpen(false)} placeLabel={tr("ใช้เป็นสินค้า", "Use as product")} onPick={(m) => onChange({ ref: m.model_ref, name: tr(m.name, m.name_en || m.name), h: Number(m.h) })} />}
    </div>
  );
}
