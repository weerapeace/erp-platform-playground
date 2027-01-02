"use client";
/**
 * 🖼️ WorkStage — ของกลาง "พื้นที่งาน" สำหรับทุกหน้าที่แต่งงานบนภาพ (เจ้าของขอ 2026-12-14 · แบบ A + ข้อ 1-5)
 *   - กล่องงานอยู่กับที่ (คู่กับแผงขวาที่เลื่อนในตัวเอง — ใช้ useFillHeight ให้ทั้งชุดสูงพอดีจอ)
 *   - ซูม: Ctrl/⌘ + ลูกกลิ้ง = ซูมตรงจุดที่ชี้ · ปุ่ม − % + · พอดีจอ · ขนาดจริง · มือถือถ่าง 2 นิ้ว
 *   - เลื่อน: ลูกกลิ้งเฉย ๆ (ตอนงานล้นจอ) · Space ค้าง + ลาก · ปุ่มกลางเมาส์ลาก · ปุ่มมือ ✋ · ลากพื้นหลังรอบงาน · 2 นิ้ว
 *   - ปุ่มลัด: Ctrl+0 = พอดีจอ · Ctrl+1 = ขนาดจริง · Ctrl + / − (ทำงานเมื่อชี้อยู่บนพื้นที่งาน หรือโฟกัสอยู่ใน scopeRef)
 *   - แผนที่ย่อมุมขวาล่างตอนงานล้นจอ (กรอบฟ้า = ส่วนที่เห็น · กด/ลากเพื่อไปส่วนอื่น)
 *   - จำระดับซูมต่อคน (prefKey → useUserPref "work-stage:<prefKey>")
 *
 * ใช้:
 *   const ws = useWorkStage({ prefKey: "card-designer", content: { w: doc.w, h: doc.h }, realScale: 96 / 25.4, scopeRef: rootRef });
 *   <WorkStage ws={ws} className="h-full" minimap={<div style={{ background: doc.bg.color }} />}>
 *     <div style={{ width: doc.w * ws.scale, height: doc.h * ws.scale }}>…งาน…</div>
 *   </WorkStage>
 *   ws.scale = px บนจอต่อ 1 หน่วยของงาน (รวมซูมแล้ว) → วาดงานด้วยค่านี้ · คำนวณตำแหน่งเมาส์ด้วย getBoundingClientRect ของงาน ÷ ws.scale
 *
 * ห้ามใช้: ดูรูปเฉย ๆ ไม่มีเครื่องมือ → ZoomBox · กระดานวาดอิสระ → CanvasSketch · ป๊อปดูรูปเต็มจอ → ImageLightbox
 * ส่วนคำนวณ: lib/work-stage.ts · คู่มือ docs/work-stage.md · ทะเบียน key work-stage
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useUserPref } from "@/lib/use-user-pref";
import { shortcutKey } from "@/lib/shortcut-key";
import {
  anchorScroll, centerScroll, clampZoom, fillHeight, fitScale, minimapSize, overflows, parseZoomPref, pointAt,
  scrollForMinimap, stageGeom, stageHotkey, stepZoom, viewRect, wheelFactor, type Scroll, type Size, type StageGeom,
} from "@/lib/work-stage";

export type WorkStageState = {
  viewportRef: RefObject<HTMLDivElement | null>;
  /** 1 = พอดีจอ */
  zoom: number;
  /** px ต่อหน่วยของงาน (รวมซูม) */
  scale: number;
  fitScale: number;
  realScale?: number;
  vp: Size;
  geom: StageGeom;
  content: Size;
  pad: number;
  hand: boolean;
  setHand: (v: boolean) => void;
  space: boolean;
  /** ซูมไปค่า z (ไม่ระบุจุด = กลางจอ) */
  zoomTo: (z: number, cx?: number, cy?: number) => void;
  step: (dir: 1 | -1) => void;
  fit: () => void;
  real: () => void;
  /** ใช้ภายใน WorkStage */
  _scroll: Scroll;
  _setScroll: (s: Scroll) => void;
  _hover: (v: boolean) => void;
  /** ผูกกล่องเลื่อน (WorkStage ใช้เอง) — กล่องโผล่ทีหลังก็ผูกซูม/วัดขนาดใหม่ */
  _attach: (el: HTMLDivElement | null) => void;
};

export function useWorkStage(opts: {
  /** คีย์จำระดับซูมต่อคน (ไม่ใส่ = ไม่จำ) */
  prefKey?: string;
  /** ขนาดงานเป็นหน่วยของงานเอง */
  content: Size;
  /** ขอบรอบงานตอนพอดีจอ (px) */
  pad?: number;
  /** px ต่อหน่วยตอน "ขนาดจริง" (การ์ด มม. = 96/25.4) — ไม่ใส่ = ไม่มีปุ่มขนาดจริง */
  realScale?: number;
  /** scale ต่ำสุดตอนพอดีจอ */
  minFit?: number;
  /** ปุ่มลัดทำงานเมื่อโฟกัสอยู่ในกล่องนี้ (นอกจากชี้อยู่บนพื้นที่งาน) */
  scopeRef?: RefObject<HTMLElement | null>;
  /** เปิดครั้งแรก (คนนี้ยังไม่เคยซูม) เริ่มที่ขนาดนี้ (px ต่อหน่วย) แทนพอดีจอ — ไม่เล็กกว่าพอดีจอ · ฟังก์ชัน = คิดจากขนาดจอ/งาน (เช่น พอดีความกว้าง) */
  startScale?: number | ((vp: Size, content: Size) => number);
  /** ขนาดงานนิ่งแล้ว (เช่น วัดผังเสร็จ) ค่อยตั้งขนาดเริ่ม · ค่าเริ่ม true */
  startReady?: boolean;
  /** ครั้งแรกเลื่อนไปขอบบน (ผังที่อ่านจากบนลงล่าง) แทนกลางงาน */
  startTop?: boolean;
  /** ลูกกลิ้ง: ctrl = Ctrl/⌘ + ลูกกลิ้งถึงซูม (ค่าเริ่ม · หมุนเฉย ๆ = เลื่อน) · zoom = หมุนเฉย ๆ ก็ซูม (ตัวแต่งรูปกลาง · เจ้าของเลือก 2026-12-16) */
  wheel?: "ctrl" | "zoom";
}): WorkStageState {
  const { prefKey, content, pad = 16, realScale, minFit = 0.05, scopeRef, startScale, startReady = true, startTop = false, wheel = "ctrl" } = opts;
  const viewportRef = useRef<HTMLDivElement>(null);
  // เก็บกล่องเลื่อนเป็น state ด้วย: พื้นที่งานที่โผล่ทีหลัง (เช่น หลังกด "สร้างบล็อกแรก") จะผูกลูกกลิ้ง/วัดขนาดใหม่เอง
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((el: HTMLDivElement | null) => { viewportRef.current = el; setNode(el); }, []);
  const [vp, setVp] = useState<Size>({ w: 0, h: 0 });
  // 0 = คนนี้ยังไม่เคยซูม (ยังไม่มีค่าจำ)
  const [pref, setPref] = useUserPref<number>(`work-stage:${prefKey ?? "_"}`, 0, parseZoomPref);
  const [zoom, setZoomState] = useState(1);
  const [hand, setHand] = useState(false);
  const [space, setSpace] = useState(false);
  const [scroll, setScrollState] = useState<Scroll>({ left: 0, top: 0 });
  const touched = useRef(false);
  const hoverRef = useRef(false);
  const centered = useRef(false);

  // ค่าจำต่อคนมาถึง → ใช้ (ถ้ายังไม่ได้ซูมเอง)
  useEffect(() => { if (prefKey && !touched.current && pref > 0) { centered.current = false; setZoomState(pref); } }, [pref, prefKey]);

  // วัดขนาดกล่องเลื่อน
  useLayoutEffect(() => {
    const el = node; if (!el) return;
    centered.current = false;
    const read = () => setVp((p) => (p.w === el.clientWidth && p.h === el.clientHeight ? p : { w: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(read);
    ro.observe(el); read();
    return () => ro.disconnect();
  }, [node]);

  const fit = fitScale(vp, content, pad, minFit);
  const scale = fit * zoom;
  const geom = stageGeom(vp, content, scale, pad);

  // ยังไม่เคยซูม + มีขนาดเริ่ม → ตั้งครั้งเดียว (ไม่จำเป็นค่าของคน · ค่าจำที่มาทีหลังทับได้)
  const started = useRef(false);
  useEffect(() => {
    if (startScale == null || started.current || touched.current || !startReady || vp.w <= 0 || (prefKey && pref > 0)) return;
    if (!(fit > 0) || content.w <= 0 || content.h <= 0) return;
    const want = typeof startScale === "function" ? startScale(vp, content) : startScale;
    if (!(want > 0)) return;
    started.current = true; centered.current = false;
    setZoomState(clampZoom(Math.max(1, want / fit)));
  }, [startScale, startReady, vp, fit, content, pref, prefKey]);

  const live = useRef({ zoom, scale, vp, fit, content, pad });
  live.current = { zoom, scale, vp, fit, content, pad };
  /** ขนาดกล่องเลื่อนจริงตอนนี้ (หักแถบเลื่อนแล้ว) — ใช้คำนวณตำแหน่งให้ตรงกับที่ CSS วาด */
  const liveVp = (el: HTMLDivElement): Size => ({ w: el.clientWidth, h: el.clientHeight });
  const anchor = useRef<{ ux: number; uy: number; cx: number; cy: number } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const zoomTo = useCallback((z: number, cx?: number, cy?: number) => {
    const el = viewportRef.current, L = live.current;
    const next = clampZoom(z);
    if (Math.abs(next - L.zoom) < 0.0005) return;
    if (el) {
      const v = liveVp(el);
      const px = cx ?? v.w / 2, py = cy ?? v.h / 2;
      const p = pointAt(stageGeom(v, L.content, L.scale, L.pad), L.scale, { left: el.scrollLeft, top: el.scrollTop }, px, py);
      anchor.current = { ...p, cx: px, cy: py };
    }
    touched.current = true;
    L.zoom = next; // หมุนลูกกลิ้งเร็ว ๆ ในเฟรมเดียว → ครั้งถัดไปคูณต่อจากค่าใหม่
    setZoomState(next);
    if (prefKey) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => setPref(next), 700);
    }
  }, [prefKey, setPref]);
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  // หลังวาดขนาดใหม่ → เลื่อนให้จุดเดิมอยู่ใต้เมาส์ · ครั้งแรก = งานอยู่กลางจอ
  useLayoutEffect(() => {
    const el = viewportRef.current; if (!el || vp.w <= 0) return;
    let s: Scroll | null = null;
    const v = liveVp(el), g2 = stageGeom(v, content, scale, pad);
    if (anchor.current) { const a = anchor.current; anchor.current = null; s = anchorScroll(g2, v, scale, a.ux, a.uy, a.cx, a.cy); }
    else if (!centered.current) { centered.current = true; s = centerScroll(g2, v); if (startTop) s = { ...s, top: 0 }; }
    if (s) { el.scrollLeft = s.left; el.scrollTop = s.top; setScrollState(s); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, vp]);

  const step = useCallback((dir: 1 | -1) => zoomTo(stepZoom(live.current.zoom, dir)), [zoomTo]);
  const fitNow = useCallback(() => { zoomTo(1); requestAnimationFrame(() => { const el = viewportRef.current; if (el) { const L = live.current, v = liveVp(el); const s = centerScroll(stageGeom(v, L.content, L.scale, L.pad), v); el.scrollLeft = s.left; el.scrollTop = s.top; } }); }, [zoomTo]);
  const real = useCallback(() => { if (realScale) zoomTo(realScale / Math.max(1e-6, live.current.fit)); else fitNow(); }, [realScale, zoomTo, fitNow]);

  // ลูกกลิ้ง: Ctrl/⌘ = ซูมตรงจุดที่ชี้ · เฉย ๆ = ปล่อยให้เลื่อนเอง · 2 นิ้วบนมือถือ = ถ่างซูม + เลื่อน
  useEffect(() => {
    const el = node; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (wheel !== "zoom" && !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomTo(live.current.zoom * wheelFactor(e.deltaY, e.deltaMode), e.clientX - r.left, e.clientY - r.top);
    };
    let pinch: { d: number; z: number; mx: number; my: number } | null = null;
    const mid = (t: TouchList) => { const r = el.getBoundingClientRect(); return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top }; };
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => { if (e.touches.length === 2) { const m = mid(e.touches); pinch = { d: dist(e.touches), z: live.current.zoom, mx: m.x, my: m.y }; } };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const m = mid(e.touches);
      el.scrollLeft -= m.x - pinch.mx; el.scrollTop -= m.y - pinch.my;
      pinch.mx = m.x; pinch.my = m.y;
      zoomTo(pinch.z * (dist(e.touches) / Math.max(1, pinch.d)), m.x, m.y);
    };
    const onEnd = (e: TouchEvent) => { if (e.touches.length < 2) pinch = null; };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [zoomTo, node, wheel]);

  // ปุ่มลัด + Space ค้าง (เมื่อชี้อยู่บนพื้นที่งาน หรือโฟกัสอยู่ในตัวแก้งาน · ไม่ใช่ตอนพิมพ์ในช่อง)
  useEffect(() => {
    const active = (target: EventTarget | null) => {
      const t = target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return false;
      if (hoverRef.current) return true;
      const a = document.activeElement;
      return !!a && a !== document.body && (!!scopeRef?.current?.contains(a) || !!viewportRef.current?.contains(a));
    };
    const onDown = (e: KeyboardEvent) => {
      if (!active(e.target)) return;
      // Space ค้าง = มือจับ เฉพาะตอนเมาส์ชี้อยู่บนพื้นที่งาน (กันกด Space บนปุ่มในแผงแล้วไม่ทำงาน)
      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey) { if (hoverRef.current) { e.preventDefault(); setSpace(true); } return; }
      const hk = stageHotkey(shortcutKey(e), e.ctrlKey || e.metaKey);
      if (!hk || e.altKey) return;
      e.preventDefault();
      if (hk === "fit") fitNow(); else if (hk === "real") real(); else step(hk === "in" ? 1 : -1);
    };
    const onUp = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    const onBlur = () => setSpace(false);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("keydown", onDown); window.removeEventListener("keyup", onUp); window.removeEventListener("blur", onBlur); };
  }, [scopeRef, fitNow, real, step]);

  return {
    viewportRef, zoom, scale, fitScale: fit, realScale, vp, geom, content, pad, hand, setHand, space,
    zoomTo, step, fit: fitNow, real,
    _scroll: scroll, _setScroll: setScrollState, _hover: (v) => { hoverRef.current = v; }, _attach: attach,
  };
}

/** แถบที่ลอยติดล่างจอ (เช่น แถบบันทึก sticky · เมนูล่างมือถือ) ทับล่างจอกี่ px — ไม่นับของในกล่องเอง */
function bottomCover(el: HTMLElement): number {
  const r = el.getBoundingClientRect();
  const H = window.innerHeight;
  let cover = 0;
  for (const n of document.elementsFromPoint(r.left + r.width / 2, H - 4)) {
    if (el.contains(n) || n.contains(el)) continue;
    const pos = getComputedStyle(n).position;
    if (pos !== "fixed" && pos !== "sticky") continue;
    const b = n.getBoundingClientRect();
    if (b.height > H / 2) continue;   // ฉากหลังเต็มจอของเมนู/ป๊อปที่เปิดอยู่ ไม่ใช่แถบล่าง
    cover = Math.max(cover, H - b.top);
  }
  return Math.min(Math.max(0, cover), H / 3);
}

/** ความสูงแบบ "เต็มจอ" (แบบ A): จากขอบบนของกล่องถึงล่างจอ (หักแถบที่ลอยติดล่างจอ) · ย่อ/ขยายหน้าต่างแล้วคำนวณใหม่ */
export function useFillHeight(ref: RefObject<HTMLElement | null>, opts: { min?: number; gap?: number; enabled?: boolean } = {}): number | null {
  const { min = 420, gap = 12, enabled = true } = opts;
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!enabled) { setH(null); return; }
    let raf = 0;
    const calc = () => {
      const el = ref.current; if (!el) return;
      const top = el.getBoundingClientRect().top + (window.scrollY || 0);
      setH(fillHeight(window.innerHeight, top, gap + bottomCover(el), min));
    };
    // รอบ 2 หลังกล่องสูงขึ้นแล้ว — แถบบันทึก sticky จะไปติดล่างจอ ค่อยหักออก
    const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { raf = requestAnimationFrame(calc); }); };
    calc(); again();
    const onResize = () => { calc(); again(); };
    window.addEventListener("resize", onResize);
    // ของข้างบนสูง/เตี้ยลง (เช่น ปิดกล่องโน้ต · แจ้งเตือนโผล่) → หน้ายืด/หด → คำนวณใหม่ (ค่าเท่าเดิม React ไม่วาดซ้ำ)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(again) : null;
    ro?.observe(document.body);
    if (ref.current?.parentElement) ro?.observe(ref.current.parentElement);   // body สูงเท่าจออยู่แล้ว (ของข้างบนพับลง body ไม่หด) → ดูกล่องแม่ด้วย
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); window.removeEventListener("resize", onResize); };
  }, [ref, min, gap, enabled]);
  return h;
}

export function WorkStage({ ws, children, className = "", style, viewportClassName = "bg-slate-100", viewportProps, minimap, toolbarExtra, toolbar = true }: {
  ws: WorkStageState;
  children: ReactNode;
  /** กรอบนอก (ต้องมีความสูง เช่น h-full / flex-1 min-h-0) */
  className?: string;
  style?: CSSProperties;
  /** สีพื้นหลังรอบงาน */
  viewportClassName?: string;
  /** ส่งต่อให้กล่องเลื่อน (เช่น onPointerDown ยกเลิกเลือก · ลากไฟล์มาวาง) */
  viewportProps?: HTMLAttributes<HTMLDivElement>;
  /** ภาพย่อของงานในแผนที่ย่อ (เช่น สีพื้น + รูปพื้น) — ไม่ส่ง = ไม่มีแผนที่ย่อ */
  minimap?: ReactNode;
  /** ปุ่มเพิ่มในแถบซูม */
  toolbarExtra?: ReactNode;
  toolbar?: boolean;
}) {
  const t = useT();
  const { viewportRef, geom: g, vp } = ws;
  const pan = useRef<{ x: number; y: number; sl: number; st: number; id: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const raf = useRef(0);

  const startPan = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = viewportRef.current; if (!el) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* ไม่มี pointer จริง */ }
    pan.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, id: e.pointerId };
    setPanning(true);
  };
  const onScroll = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const el = viewportRef.current; if (el) ws._setScroll({ left: el.scrollLeft, top: el.scrollTop });
    });
  };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);

  const panMode = ws.hand || ws.space;
  const cursor = panning ? "grabbing" : panMode ? "grab" : undefined;
  const showMini = !!minimap && vp.w > 0 && overflows(g, vp);
  const narrow = vp.w > 0 && vp.w < 520; // มือถือ = แผนที่ย่อเล็กลง ไม่บังงาน
  const mm = narrow ? minimapSize(ws.content, 84, 60) : minimapSize(ws.content);
  const vr = viewRect(g, vp, ws._scroll);
  const mmDrag = useRef(false);
  const goMini = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = viewportRef.current; if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    const v = { w: el.clientWidth, h: el.clientHeight };
    const s = scrollForMinimap(stageGeom(v, ws.content, ws.scale, ws.pad), v, (e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height));
    el.scrollLeft = s.left; el.scrollTop = s.top;
  };
  const tb = "inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30";

  return (
    <div className={`relative min-h-0 overflow-hidden ${className}`} style={style}>
      <div
        {...viewportProps}
        data-work-stage=""
        ref={ws._attach}
        className={`absolute inset-0 overflow-auto overscroll-contain transition-colors ${viewportClassName}`}
        style={{ ...viewportProps?.style, cursor, touchAction: "pan-x pan-y", userSelect: panMode || panning ? "none" : undefined }}
        onScroll={(e) => { onScroll(); viewportProps?.onScroll?.(e); }}
        onPointerEnter={(e) => { ws._hover(true); viewportProps?.onPointerEnter?.(e); }}
        onPointerLeave={(e) => { ws._hover(false); viewportProps?.onPointerLeave?.(e); }}
        // ปุ่มกลาง = ไม่ให้เบราว์เซอร์เปิดโหมดเลื่อนอัตโนมัติ · กำลังลากเลื่อน = ไม่ให้คลุมข้อความ
        onMouseDown={(e) => { if (e.button === 1 || pan.current) e.preventDefault(); viewportProps?.onMouseDown?.(e); }}
        onPointerDownCapture={(e) => {
          // ปุ่มกลางเมาส์ · Space ค้าง · ปุ่มมือ = เลื่อนงาน (ไม่ส่งต่อให้ชิ้นงาน)
          if (e.button === 1 || (e.button === 0 && panMode)) { e.preventDefault(); e.stopPropagation(); startPan(e); }
          viewportProps?.onPointerDownCapture?.(e);
        }}
        onPointerDown={(e) => {
          viewportProps?.onPointerDown?.(e);
          // ลากพื้นหลังรอบงาน (เมาส์/ปากกา) = เลื่อน · นิ้ว = เลื่อนแบบปกติของเครื่อง
          const el = viewportRef.current;
          if (e.button === 0 && e.pointerType !== "touch" && el && (e.target === el || e.target === el.firstElementChild) && overflows(g, vp)) startPan(e);
        }}
        onPointerMove={(e) => {
          const p = pan.current; const el = viewportRef.current;
          if (p && el && p.id === e.pointerId) { el.scrollLeft = p.sl - (e.clientX - p.x); el.scrollTop = p.st - (e.clientY - p.y); }
          viewportProps?.onPointerMove?.(e);
        }}
        onPointerUp={(e) => { if (pan.current?.id === e.pointerId) { pan.current = null; setPanning(false); } viewportProps?.onPointerUp?.(e); }}
        onPointerCancel={(e) => { if (pan.current?.id === e.pointerId) { pan.current = null; setPanning(false); } viewportProps?.onPointerCancel?.(e); }}
      >
        {/* กล่องรอง: อย่างน้อยเต็มกล่องเลื่อน (CSS หักแถบเลื่อนให้เอง) · งานอยู่กลางเสมอ */}
        <div className="flex items-center justify-center" style={{ minWidth: "100%", minHeight: "100%", width: g.cw + ws.pad * 2, height: g.ch + ws.pad * 2 }}>
          <div className="relative flex-none" style={{ width: g.cw, height: g.ch, pointerEvents: panMode ? "none" : undefined }}>{children}</div>
        </div>
      </div>

      {toolbar && (
        <div className="absolute bottom-2 left-2 z-20 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white/95 p-0.5 text-[12px] shadow-sm" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className={tb} onClick={() => ws.step(-1)} disabled={ws.zoom <= 0.2501} title={t("ซูมออก (Ctrl −)", "Zoom out (Ctrl −)")} aria-label={t("ซูมออก", "Zoom out")}><Icon value="i:minus" /></button>
          <button type="button" className={`${tb} w-12 tabular-nums`} onClick={ws.fit} title={t("100% = พอดีจอ · กดเพื่อกลับพอดีจอ (Ctrl+0)", "100% = fit to screen · click to fit (Ctrl+0)")}>{Math.round(ws.zoom * 100)}%</button>
          <button type="button" className={tb} onClick={() => ws.step(1)} disabled={ws.zoom >= 7.999} title={t("ซูมเข้า (Ctrl +)", "Zoom in (Ctrl +)")} aria-label={t("ซูมเข้า", "Zoom in")}><Icon value="i:plus" /></button>
          <span className="mx-0.5 h-5 w-px bg-slate-200" />
          <button type="button" className={tb} onClick={ws.fit} title={t("พอดีจอ (Ctrl+0)", "Fit to screen (Ctrl+0)")}><Icon value="i:scan" /><span className="hidden sm:inline">{t("พอดี", "Fit")}</span></button>
          {ws.realScale && <button type="button" className={tb} onClick={ws.real} title={t("ขนาดจริง (Ctrl+1)", "Actual size (Ctrl+1)")}>1:1</button>}
          <button type="button" className={`${tb} ${ws.hand ? "bg-sky-100 text-sky-700" : ""}`} aria-pressed={ws.hand} onClick={() => ws.setHand(!ws.hand)}
            title={t("มือจับเลื่อนงาน · หรือกด Space ค้างแล้วลาก / ลากด้วยปุ่มกลางเมาส์", "Hand tool · or hold Space and drag / drag with the middle mouse button")} aria-label={t("มือจับเลื่อน", "Hand tool")}><Icon value="i:hand-stop" /></button>
          {toolbarExtra}
        </div>
      )}

      {showMini && (
        <div className="absolute bottom-2 right-2 z-20 rounded-md border border-slate-300 bg-white/95 p-1 shadow-sm" title={t("แผนที่ย่อ · กดหรือลากเพื่อไปส่วนอื่น", "Minimap · click or drag to move around")}>
          <div className="relative cursor-pointer overflow-hidden" style={{ width: mm.w, height: mm.h, touchAction: "none" }}
            onPointerDown={(e) => { e.stopPropagation(); mmDrag.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ } goMini(e); }}
            onPointerMove={(e) => { if (mmDrag.current) goMini(e); }}
            onPointerUp={() => { mmDrag.current = false; }} onPointerCancel={() => { mmDrag.current = false; }}>
            <div className="pointer-events-none absolute inset-0 opacity-80">{minimap}</div>
            <div className="pointer-events-none absolute rounded-[2px] border-2 border-sky-500 bg-sky-400/10"
              style={{ left: `${vr.x * 100}%`, top: `${vr.y * 100}%`, width: `${vr.w * 100}%`, height: `${vr.h * 100}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

