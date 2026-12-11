"use client";

/**
 * 🏡 มุมมอง "หมู่บ้าน" ของแผนผังการทำงาน (เจ้าของเลือก 2026-12-11 รอบ 4 · ธีมหมู่บ้านแฟนตาซีโทนอุ่น · ภาพแบบ ข · ข้อเสนอ 1–11)
 *   บ้าน = ขั้นใน VILLAGE_JOURNEY (ทางเข้า ใบงานออกแบบ → ใบเสนอราคา + FLOW_JOURNEY) · ทางดินโค้งนุ่มตาม FLOW_EDGES · นกส่งจดหมายบินถี่ตามงานจริง (/api/flow-map/health)
 *   บ้านเด้ง + ตัวเลขนับขึ้นเมื่อมีงานเข้า (เทียบกับครั้งก่อนที่เปิดในเครื่องนี้) · แมวนั่งหน้าบ้านที่เพิ่งมีงานเข้า
 *   โคมไฟ = บ้านที่มีกฎอัตโนมัติ "ใช้งานอยู่" · เล่นทีละขั้น + คำบรรยาย · กลางวัน/แดดเย็น/กลางคืน ตามเวลาไทย (กดเปลี่ยนเองได้)
 *   เสียงบรรยากาศ (ค่าเริ่มปิด) · โหมดวางแผน (แอดมิน): กดที่ว่าง = บ้านในแผน · ลากย้าย · ลากปุ่ม + ไปบ้านอื่น = ต่อทาง
 *   ภาพพื้นหลัง AI (./art-panel) ถ้ายังไม่มี = ฉากวาดสำรอง SVG · ปิดท่าขยับทั้งหมดเมื่อ prefers-reduced-motion
 *   ข้อมูลผู้ใช้เก็บที่กระดานกลาง (flow_map_canvas/village) ผ่าน ./use-village · ทะเบียน lib/flow-village.ts
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { FLOW_NODES, FLOW_METRICS, FLOW_EDGE_TYPES, type FlowMetricKey } from "@/lib/flow-map";
import {
  VILLAGE_W, VILLAGE_H, VILLAGE_HOUSES, VILLAGE_HOUSE_IDS, VILLAGE_ENTRANCE_ID, VILLAGE_TIMES, VILLAGE_TIME_META, PLAN_STATUS_META,
  villageRoads, villageTimeOf, bangkokHour, birdsFor, villageSteps, softCurve, artFor, doorOf,
  type VillageTime, type VillagePlan,
} from "@/lib/flow-village";
import type { FlowNotesApi } from "../notes";
import type { FlowBasket } from "../request";
import { VILLAGE_CSS, FallbackBackdrop, TimeTint, HouseArt, PlanArt, Bird, Cat, Lantern, Fireflies } from "./scene";
import { VillageHouseModal } from "./house-modal";
import { VillageArtPanel } from "./art-panel";
import { useVillage } from "./use-village";
import { startAmbience, type Ambience } from "./sound";

type Health = Partial<Record<FlowMetricKey, number | null>> | null;
const SEEN_KEY = "erp.flowMap.village.seen";
const POLL_MS = 180_000;
const STEP_MS = 4200;
const primary = (id: string): FlowMetricKey | undefined => FLOW_NODES[id]?.metrics?.[0];
const countOf = (h: Health, id: string): number | null => { const k = primary(id); const v = k ? h?.[k] : undefined; return typeof v === "number" ? v : null; };

function useReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

/** ตัวเลขนับขึ้นนุ่ม ๆ (easeOutCubic) — re-render เฉพาะตัวเอง */
function CountUp({ from, to, motion }: { from: number; to: number; motion: boolean }) {
  const [v, setV] = useState(motion ? from : to);
  useEffect(() => {
    if (!motion || from === to) { setV(to); return; }
    let raf = 0; const t0 = performance.now(), d = 1200;
    const step = (now: number) => { const p = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - p, 3); setV(Math.round(from + (to - from) * e)); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to, motion]);
  return <>{v.toLocaleString("th-TH")}</>;
}

const Plaque = memo(function Plaque({ label, from, to, motion, unit }: { label: string; from: number | null; to: number | null; motion: boolean; unit?: string }) {
  const w = Math.max(84, label.length * 10.5 + (to != null ? 40 : 18));
  return (
    <g className="fv-plaque" transform="translate(0 22)">
      <rect x={-w / 2} y={-13} width={w} height={26} rx={13} fill="#fffaf0" stroke="#8a6a48" strokeWidth={1.5} />
      <text x={to != null ? -14 : 0} y={1} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={600} fill="#4a3424">{label}</text>
      {to != null && (
        <g transform={`translate(${w / 2 - 20} 0)`}>
          <title>{unit}</title>
          <circle r={12} fill={to > 0 ? "#e8604c" : "#cbbfae"} />
          <text y={1} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700} fill="#fff"><CountUp from={from ?? to} to={to} motion={motion} /></text>
        </g>
      )}
    </g>
  );
});

export function VillageView({ health: initHealth, notesApi, basket, onOpenMap, onPreviewPage }: {
  health: Health; notesApi: FlowNotesApi; basket: FlowBasket; onOpenMap: (id: string) => void; onPreviewPage?: (id: string) => void;
}) {
  const t = useT();
  const api = useVillage();
  const reduced = useReducedMotion();
  const motion = !reduced;
  const roads = useMemo(() => villageRoads(), []);
  const steps = useMemo(() => villageSteps(), []);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // ── ตัวเลขสด + งานเข้า (เทียบกับครั้งก่อนในเครื่องนี้) ──
  const [health, setHealth] = useState<Health>(initHealth);
  const [prev, setPrev] = useState<Record<string, number>>({});
  const [bump, setBump] = useState<Record<string, number>>({});   // house → เลขรอบเด้ง (เปลี่ยน key = เด้งใหม่)
  const [cat, setCat] = useState<string | null>(null);
  const absorb = useCallback((h: Health) => {
    if (!h) return;
    let seen: Record<string, number> = {};
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") as Record<string, number>; } catch { /* ไม่มีที่เก็บ */ }
    const now: Record<string, number> = {};
    let best: { id: string; d: number } | null = null;
    const bumped: string[] = [];
    for (const id of VILLAGE_HOUSE_IDS) {
      const c = countOf(h, id); if (c == null) continue;
      now[id] = c;
      const before = seen[id];
      if (typeof before === "number" && c > before) { bumped.push(id); if (!best || c - before > best.d) best = { id, d: c - before }; }
    }
    setPrev(seen);
    if (bumped.length) setBump((b) => { const n = { ...b }; for (const id of bumped) n[id] = (n[id] ?? 0) + 1; return n; });
    if (best) setCat(best.id);
    else setCat((c) => c ?? (() => { let top: string | null = null, v = 0; for (const id of VILLAGE_HOUSE_IDS) { const x = now[id] ?? 0; if (x > v) { v = x; top = id; } } return top; })());
    try { localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen, ...now })); } catch { /* ไม่มีที่เก็บ */ }
  }, []);
  useEffect(() => { if (initHealth && Object.keys(initHealth).length) { setHealth(initHealth); absorb(initHealth); } }, [initHealth, absorb]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      apiFetch("/api/flow-map/health").then((r) => r.json()).then((j) => { if (j?.data) { setHealth(j.data as Health); absorb(j.data as Health); } }).catch(() => { /* ไว้รอบหน้า */ });
    }, POLL_MS);
    return () => clearInterval(id);
  }, [absorb]);

  // ── ช่วงเวลา ──
  const [timeMode, setTimeMode] = useState<"auto" | VillageTime>("auto");
  const [autoTime, setAutoTime] = useState<VillageTime>(() => villageTimeOf(bangkokHour()));
  useEffect(() => { const id = setInterval(() => setAutoTime(villageTimeOf(bangkokHour())), 300_000); return () => clearInterval(id); }, []);
  const time: VillageTime = timeMode === "auto" ? autoTime : timeMode;

  // ── เสียง (ค่าเริ่มปิด) ──
  const [sound, setSound] = useState(false);
  const amb = useRef<Ambience | null>(null);
  const toggleSound = () => {
    if (amb.current) { amb.current.stop(); amb.current = null; setSound(false); return; }
    amb.current = startAmbience(time); setSound(!!amb.current);
  };
  useEffect(() => { amb.current?.setTime(time); }, [time]);
  useEffect(() => () => { amb.current?.stop(); amb.current = null; }, []);

  // ── เล่นทีละขั้น ──
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (step == null || !playing) return;
    const id = setTimeout(() => setStep((s) => (s == null ? null : s + 1 < steps.length ? s + 1 : (setPlaying(false), s))), STEP_MS);
    return () => clearTimeout(id);
  }, [step, playing, steps.length]);
  const focus = step != null ? steps[step]?.node : null;

  // ── โหมดวางแผน ──
  const [planMode, setPlanMode] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number } | null>(null);
  const plans = api.scene.plans.filter((p) => !p.deleted_at);
  const svgPoint = (e: { clientX: number; clientY: number }): [number, number] => {
    const svg = svgRef.current; if (!svg) return [0, 0];
    const m = svg.getScreenCTM(); if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const posOf = (id: string): [number, number] | null => {
    if (drag?.id === id) return [drag.x, drag.y];
    const h = VILLAGE_HOUSES[id]; if (h) return [h.x, h.y];
    const p = plans.find((x) => x.id === id); return p ? [p.x, p.y] : null;
  };
  const addPlan = async (x: number, y: number) => {
    const id = `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const plan: VillagePlan = { id, name: t("บ้านใหม่", "New house"), x: Math.round(x), y: Math.round(Math.max(400, y)), status: "plan", links: [], owner: null, updated_at: new Date().toISOString() };
    const ok = await api.save({ ...api.scene, plans: [...api.scene.plans, plan] }, t("เพิ่มบ้านในแผนแล้ว", "Planned house added"));
    if (ok) setOpenId(id);
  };
  const onPlanDown = (e: RPointerEvent<SVGGElement>, id: string) => {
    if (!planMode || !api.canEdit) return;
    e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const [x, y] = svgPoint(e); const p = plans.find((q) => q.id === id)!;
    setDrag({ id, x: p.x, y: p.y, moved: false });
    (e.currentTarget as unknown as { _off: [number, number] })._off = [x - p.x, y - p.y];
  };
  const onPlanMove = (e: RPointerEvent<SVGGElement>) => {
    if (!drag) return;
    const off = (e.currentTarget as unknown as { _off?: [number, number] })._off ?? [0, 0];
    const [x, y] = svgPoint(e);
    const nx = Math.max(60, Math.min(VILLAGE_W - 60, x - off[0])), ny = Math.max(400, Math.min(VILLAGE_H - 50, y - off[1]));
    setDrag({ ...drag, x: nx, y: ny, moved: drag.moved || Math.hypot(nx - (posOf(drag.id)?.[0] ?? nx), ny - (posOf(drag.id)?.[1] ?? ny)) > 2 });
  };
  const onPlanUp = (id: string) => {
    if (!drag) { setOpenId(id); return; }
    const d = drag; setDrag(null);
    if (!d.moved) { setOpenId(id); return; }
    void api.save({ ...api.scene, plans: api.scene.plans.map((p) => (p.id === d.id ? { ...p, x: Math.round(d.x), y: Math.round(d.y), updated_at: new Date().toISOString() } : p)) }, t("ย้ายบ้านในแผนแล้ว", "Planned house moved"));
  };
  const onKnobDown = (e: RPointerEvent<SVGCircleElement>, from: string) => {
    e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const [x, y] = svgPoint(e); setLink({ from, x, y });
  };
  const onKnobMove = (e: RPointerEvent<SVGCircleElement>) => { if (link) { const [x, y] = svgPoint(e); setLink({ ...link, x, y }); } };
  const onKnobUp = () => {
    if (!link) return;
    const l = link; setLink(null);
    const targets = [...VILLAGE_HOUSE_IDS.map((id) => ({ id, x: VILLAGE_HOUSES[id].x, y: VILLAGE_HOUSES[id].y - 50 })), ...plans.map((p) => ({ id: p.id, x: p.x, y: p.y - 50 }))].filter((q) => q.id !== l.from);
    const hit = targets.map((q) => ({ q, d: Math.hypot(q.x - l.x, q.y - l.y) })).sort((a, b) => a.d - b.d)[0];
    if (!hit || hit.d > 80) return;
    const plan = plans.find((p) => p.id === l.from); if (!plan || plan.links.includes(hit.q.id)) return;
    const name = FLOW_NODES[hit.q.id]?.label ?? plans.find((p) => p.id === hit.q.id)?.name ?? hit.q.id;
    void api.save({ ...api.scene, plans: api.scene.plans.map((p) => (p.id === l.from ? { ...p, links: [...p.links, hit.q.id], updated_at: new Date().toISOString() } : p)) }, t(`ต่อทางไป “${name}” แล้ว`, `Connected to ${name}`));
  };

  // ── ป๊อป ──
  const [openId, setOpenId] = useState<string | null>(null);
  const [artOpen, setArtOpen] = useState(false);

  // มือถือ: เลื่อนไปกลางฉากตอนเปิด
  useEffect(() => { const el = scrollRef.current; if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; }, [api.loading]);

  if (api.loading) return <LoadingState className="h-[60vh] text-sm" />;

  const liveHouses = new Set(api.scene.rules.filter((r) => !r.deleted_at && r.auto.status === "live").map((r) => r.house));
  const style = api.scene.art.chosen;
  const artExact = artFor(api.scene, style, time), artDay = artFor(api.scene, style, "day");
  const art = artExact ?? artDay;
  const tint = !artExact && time !== "day";
  const urlOf = (key: string) => api.artUrl[key] ?? `/api/r2-image?key=${encodeURIComponent(key)}`;
  const lit = time !== "day";
  const night = time === "night";
  const order = [...VILLAGE_HOUSE_IDS].sort((a, b) => VILLAGE_HOUSES[a].y - VILLAGE_HOUSES[b].y);
  const totalBirds = { n: 0 };
  const btn = (on: boolean) => `h-9 px-3 inline-flex items-center gap-1.5 text-[13px] rounded-lg border ${on ? "bg-violet-600 text-white border-violet-600" : "bg-white/90 text-slate-700 border-slate-200 hover:bg-white"}`;

  return (
    <div className="space-y-2">
      <style>{VILLAGE_CSS}</style>
      {api.error && <ErrorState title={api.error} onRetry={() => void api.reload()} />}
      {/* แถบควบคุม */}
      <div className="flex flex-wrap items-center gap-1.5">
        {step == null ? (
          <button type="button" className={btn(false)} onClick={() => { setStep(0); setPlaying(true); setPlanMode(false); }}><Icon value="i:player-play" size={15} />{t("เล่นทีละขั้น", "Play step by step")}</button>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 p-0.5">
            <button type="button" aria-label={t("ขั้นก่อน", "Previous")} className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-white" onClick={() => setStep((s) => Math.max(0, (s ?? 0) - 1))}><Icon value="i:arrow-left" size={15} /></button>
            <button type="button" aria-label={playing ? t("หยุดชั่วคราว", "Pause") : t("เล่นต่อ", "Resume")} className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-white" onClick={() => setPlaying((p) => !p)}><Icon value={playing ? "i:player-pause" : "i:player-play"} size={15} /></button>
            <button type="button" aria-label={t("ขั้นถัดไป", "Next")} className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-white" onClick={() => setStep((s) => Math.min(steps.length - 1, (s ?? 0) + 1))}><Icon value="i:chevron-right" size={15} /></button>
            <span className="px-1.5 text-[12px] text-violet-800 tabular-nums">{(step ?? 0) + 1}/{steps.length}</span>
            <button type="button" aria-label={t("จบการเล่น", "Stop")} className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-white" onClick={() => { setStep(null); setPlaying(false); }}><Icon value="i:x" size={15} /></button>
          </span>
        )}
        <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label={t("ช่วงเวลา", "Time of day")}>
          <button type="button" onClick={() => setTimeMode("auto")} className={`h-8 px-2 text-[12px] rounded-md ${timeMode === "auto" ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`} title={t("ตามเวลาจริง (เวลาไทย)", "Follow real time")}>{t("อัตโนมัติ", "Auto")}</button>
          {VILLAGE_TIMES.map((tm) => (
            <button key={tm} type="button" onClick={() => setTimeMode(tm)} aria-pressed={time === tm}
              className={`h-8 px-2 inline-flex items-center gap-1 text-[12px] rounded-md ${timeMode === tm ? "bg-slate-800 text-white" : time === tm ? "bg-slate-100 text-slate-800" : "text-slate-600 hover:bg-slate-50"}`}>
              <Icon value={VILLAGE_TIME_META[tm].icon} size={14} /><span className="hidden sm:inline">{t(VILLAGE_TIME_META[tm].th, VILLAGE_TIME_META[tm].en)}</span>
            </button>
          ))}
        </span>
        <button type="button" className={btn(sound)} onClick={toggleSound} aria-pressed={sound} title={t("เสียงบรรยากาศ (ค่าเริ่มปิด)", "Ambient sound (off by default)")}>
          <Icon value="i:volume" size={15} className={sound ? undefined : "opacity-40"} /><span className="hidden sm:inline">{sound ? t("เสียงเปิด", "Sound on") : t("เสียงปิด", "Sound off")}</span>
        </button>
        {api.canEdit && <button type="button" className={btn(planMode)} onClick={() => { setPlanMode((m) => !m); setStep(null); setPlaying(false); }} aria-pressed={planMode}><Icon value="i:pencil" size={15} />{t("โหมดวางแผน", "Plan mode")}</button>}
        {api.canEdit && <button type="button" className={btn(false)} onClick={() => setArtOpen(true)}><Icon value="i:photo" size={15} /><span className="hidden sm:inline">{t("ภาพพื้นหลัง", "Background")}</span></button>}
        {api.saving && <span className="text-[12px] text-slate-400">{t("กำลังบันทึก…", "Saving…")}</span>}
      </div>
      {planMode && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-800 fv-cap">
          {t("โหมดวางแผน: กดที่ว่างบนทุ่ง = เพิ่มบ้านในแผน · ลากบ้านร่าง = ย้าย · ลากปุ่ม + บนบ้านร่างไปบ้านอื่น = ต่อทาง · กดบ้านร่าง = ตั้งชื่อ/คนรับผิดชอบ/วันที่/สถานะ",
            "Plan mode: tap empty land to add · drag a sketch house to move · drag its + knob to another house to connect · tap it to edit")}
        </div>
      )}

      {/* ฉาก */}
      <div className="relative rounded-2xl border border-slate-200 overflow-hidden bg-[#bfe9fb]">
        <div ref={scrollRef} className="overflow-x-auto overscroll-x-contain">
          <div className="min-w-[880px]">
            <svg ref={svgRef} viewBox={`0 0 ${VILLAGE_W} ${VILLAGE_H}`} className="block w-full h-auto select-none touch-pan-x" role="img" aria-label={t("หมู่บ้านแผนผังการทำงาน", "Work flow village")}>
              {art ? <image href={urlOf(art.key)} x={0} y={0} width={VILLAGE_W} height={VILLAGE_H} preserveAspectRatio="xMidYMid slice" /> : <FallbackBackdrop time={time} motion={motion} />}
              {art && tint && <TimeTint time={time} />}
              {/* กดที่ว่าง (โหมดวางแผน) */}
              <rect x={0} y={380} width={VILLAGE_W} height={VILLAGE_H - 380} fill="transparent" onClick={(e) => { if (planMode && api.canEdit) { const [x, y] = svgPoint(e); void addPlan(x, y); } }} style={{ cursor: planMode ? "copy" : "default" }} />
              {/* ทางดิน */}
              <g pointerEvents="none">
                {roads.map((r) => {
                  const on = !focus || r.a === focus || r.b === focus;
                  return (
                    <g key={r.id} opacity={on ? 1 : 0.35} style={{ transition: "opacity .45s ease" }}>
                      <path d={r.d} fill="none" stroke="#a97f4c" strokeOpacity={0.55} strokeWidth={20} strokeLinecap="round" strokeDasharray={r.type === "missing" ? "2 26" : undefined} />
                      <path d={r.d} fill="none" stroke={night ? "#b8a07a" : "#e6c893"} strokeWidth={11} strokeLinecap="round" strokeDasharray={r.type === "missing" ? "2 26" : r.type === "manual" ? "26 10" : undefined} />
                    </g>
                  );
                })}
                {plans.flatMap((p) => p.links.map((l, i) => {
                  const a = posOf(p.id), b = posOf(l); if (!a || !b) return null;
                  const c = softCurve([a[0], a[1] + 6], [b[0], b[1] + 6], i + 1);
                  return <path key={`${p.id}-${l}`} d={c.d} fill="none" stroke="#6b5b4b" strokeWidth={2.4} strokeDasharray="8 7" strokeLinecap="round" opacity={0.8} />;
                }))}
                {link && (() => { const a = posOf(link.from); return a ? <path d={`M${a[0]} ${a[1] - 50} L${link.x} ${link.y}`} stroke="#7c3aed" strokeWidth={2.5} strokeDasharray="6 5" /> : null; })()}
              </g>
              {/* บ้านในแผน */}
              {plans.map((p) => {
                const [x, y] = posOf(p.id) ?? [p.x, p.y];
                return (
                  <g key={p.id} transform={`translate(${x} ${y})`} className="fv-house" role="button" tabIndex={0} aria-label={`${t("บ้านในแผน", "Planned house")}: ${p.name}`}
                    onPointerDown={(e) => onPlanDown(e, p.id)} onPointerMove={onPlanMove} onPointerUp={() => onPlanUp(p.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenId(p.id); } }}
                    style={{ cursor: planMode && api.canEdit ? "grab" : "pointer", opacity: focus ? 0.35 : 1 }}>
                    <PlanArt status={p.status} />
                    {liveHouses.has(p.id) && <Lantern x={-64} y={0} night={night} />}
                    <g className="fv-plaque" transform="translate(0 22)">
                      <rect x={-Math.max(80, p.name.length * 10 + 22) / 2} y={-13} width={Math.max(80, p.name.length * 10 + 22)} height={26} rx={13} fill="#fffdf6" stroke="#6b5b4b" strokeWidth={1.4} strokeDasharray="4 3" />
                      <text y={1} textAnchor="middle" dominantBaseline="central" fontSize={12.5} fontWeight={600} fill="#4a3c30">{t(p.name, p.name_en || p.name)}</text>
                    </g>
                    <text y={48} textAnchor="middle" fontSize={11} fill="#5b4a3a">{t(PLAN_STATUS_META[p.status].th, PLAN_STATUS_META[p.status].en)}{p.owner ? ` · ${p.owner.name}` : ""}{p.due ? ` · ${p.due}` : ""}</text>
                    {planMode && api.canEdit && (
                      <g>
                        <circle cx={56} cy={-96} r={13} fill="#7c3aed" stroke="#fff" strokeWidth={2} style={{ cursor: "crosshair" }}
                          onPointerDown={(e) => onKnobDown(e, p.id)} onPointerMove={onKnobMove} onPointerUp={onKnobUp} />
                        <path d="M50 -96 H62 M56 -102 V-90" stroke="#fff" strokeWidth={2.5} strokeLinecap="round" pointerEvents="none" />
                      </g>
                    )}
                  </g>
                );
              })}
              {/* บ้านจริง (หลังไปหน้า) */}
              {order.map((id) => {
                const h = VILLAGE_HOUSES[id], n = FLOW_NODES[id], c = countOf(health, id), k = primary(id);
                const on = !focus || focus === id;
                return (
                  <g key={id} transform={`translate(${h.x} ${h.y})`} className="fv-house" role="button" tabIndex={0} aria-label={`${n.label}${c != null ? ` · ${c}` : ""}`}
                    onClick={() => setOpenId(id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenId(id); } }}
                    style={{ opacity: on ? 1 : 0.35, filter: focus === id ? "drop-shadow(0 0 18px rgba(255,214,107,.95))" : undefined }}>
                    <title>{n.label} — {n.sub}{k ? ` · ${FLOW_METRICS[k].label}` : ""}</title>
                    <g key={bump[id] ?? 0} className={motion && bump[id] ? "fv-bounce" : undefined}>
                      <HouseArt style={h.style} roof={h.roof} lit={lit} smoke={motion && id === "mo" && (c ?? 0) > 0} label={n.label} />
                    </g>
                    {liveHouses.has(id) && <Lantern x={-70} y={4} night={night} />}
                    {id === VILLAGE_ENTRANCE_ID && (
                      <g pointerEvents="none" transform="translate(-104 8)" aria-hidden="true">
                        <rect x={-3} y={-44} width={6} height={50} rx={2} fill="#7a4a24" />
                        <rect x={-44} y={-70} width={88} height={30} rx={6} fill="#f6e2b8" stroke="#7a4a24" strokeWidth={2.5} />
                        <text x={0} y={-49} textAnchor="middle" fontSize={16} fontWeight={600} fill="#5b3412">{t("ทางเข้า", "Start")}</text>
                      </g>
                    )}
                    <Plaque label={n.label} from={prev[id] ?? null} to={c} motion={motion} unit={k ? `${FLOW_METRICS[k].label}` : undefined} />
                  </g>
                );
              })}
              {cat && VILLAGE_HOUSES[cat] && (() => { const [x, y] = doorOf(cat); return <Cat key={cat} x={x + 48} y={y + 2} />; })()}
              {/* นกส่งจดหมาย — ถี่ตามจำนวนงานของบ้านปลายทาง (สูงสุด 14 ตัวทั้งฉาก) */}
              {motion && step == null && !planMode && (
                <g pointerEvents="none">
                  {roads.filter((r) => r.type !== "missing").flatMap((r) => {
                    const { n, dur } = birdsFor(countOf(health, r.b), r.len);
                    const lifted = r.d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, x: string, y: string) => `${x} ${Number(y) - 70}`);
                    return Array.from({ length: n }, (_, i) => {
                      if (totalBirds.n >= 14) return null;
                      totalBirds.n++;
                      return <Bird key={`${r.id}-${i}`} path={lifted} dur={dur} delay={(i * dur) / n + (r.len % 7)} />;
                    });
                  })}
                </g>
              )}
              {night && <Fireflies motion={motion} />}
            </svg>
          </div>
        </div>
        {/* คำบรรยายตอนเล่นทีละขั้น */}
        {step != null && steps[step] && (
          <div key={step} className="absolute left-2 right-2 bottom-2 sm:left-4 sm:right-auto sm:max-w-[560px] rounded-xl bg-white/95 backdrop-blur border border-violet-200 shadow-lg px-4 py-3 fv-cap">
            <div className="text-[11px] text-violet-600">{t(`ขั้นที่ ${step + 1} จาก ${steps.length}`, `Step ${step + 1} of ${steps.length}`)} · {FLOW_NODES[steps[step].node]?.label}</div>
            <div className="font-semibold text-slate-800">{steps[step].title}</div>
            <div className="mt-0.5 text-[12.5px] text-slate-600 leading-relaxed">{steps[step].text}</div>
            <button type="button" onClick={() => setOpenId(steps[step].node)} className="mt-1.5 text-[12px] text-violet-700 hover:underline">{t("ดูบ้านนี้ →", "Open this house →")}</button>
          </div>
        )}
      </div>

      {/* คำอธิบายสัญลักษณ์ + รายการบ้าน (มือถือกดง่าย) */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-[11.5px] text-slate-500">
        <span>{t("ตัวเลขแดง = งานค้างที่บ้านนั้น (กดบ้านดูรายละเอียด)", "Red number = work waiting (tap a house)")}</span>
        <span>{t("นกบินถี่ = งานเยอะ", "More birds = more work")}</span>
        <span>{t("แมวนั่งหน้าบ้าน = เพิ่งมีงานเข้า", "Cat = new work just arrived")}</span>
        <span>{t("โคมไฟ = มีกฎแจ้งเตือนอัตโนมัติใช้งานอยู่", "Lantern = a live automation rule")}</span>
        <span>{t(`ทางทึบ = ${FLOW_EDGE_TYPES.auto.label} · ทางขีด = ${FLOW_EDGE_TYPES.manual.label} · ทางขาด ๆ = ${FLOW_EDGE_TYPES.missing.label}`, "Solid = automatic · dashed = manual · broken = not linked")}</span>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 sm:hidden">
        {VILLAGE_HOUSE_IDS.map((id) => { const c = countOf(health, id); return (
          <button key={id} type="button" onClick={() => setOpenId(id)} className="shrink-0 h-9 px-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white text-[12.5px]">
            {FLOW_NODES[id].label}{c != null && <span className={`text-[11px] px-1.5 rounded-full ${c > 0 ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500"}`}>{c}</span>}
          </button>
        ); })}
      </div>

      <VillageHouseModal id={openId} onClose={() => setOpenId(null)} api={api} health={health} notesApi={notesApi} basket={basket}
        onOpenMap={(id) => { setOpenId(null); onOpenMap(id); }}
        onPreviewPage={onPreviewPage ? (id) => { setOpenId(null); onPreviewPage(id); } : undefined} onPickHouse={(id) => setOpenId(id)} />
      {api.canEdit && <VillageArtPanel open={artOpen} onClose={() => setArtOpen(false)} api={api} />}
    </div>
  );
}

export default VillageView;
