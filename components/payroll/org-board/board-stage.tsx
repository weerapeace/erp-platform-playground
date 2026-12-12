"use client";

/**
 * พื้นกระดานของผังพนักงาน — ซูม (Ctrl+ลูกกลิ้ง / ถ่างนิ้ว / ปุ่ม) · ลากพื้นว่างเพื่อเลื่อน · แผนที่ย่อมุมขวาล่าง · เส้น "หัวหน้าของคนนี้"
 * ลูกกลิ้งเปล่า = เลื่อนภาพ (กติกากระดานกลาง · ไม่มีล็อกกระดาน)
 * ใช้คู่ useCanvasZoom(boxRef) ที่หน้าแม่ (หน้าแม่ต้องรู้ค่าซูมเพื่อยุบกล่อง/ความคมของรูป)
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPE, type ReactNode, type RefObject } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

type Rect = { x: number; y: number; w: number; h: number };
export type StageLine = { from: string; to: string };

const NO_PAN = "[data-figure],[data-dept-grip],button,a,input,select,textarea,label,[data-nopan]";
const MINI_W = 176, MINI_H = 120;

export function BoardStage({ boxRef, zoom, zoomTo, step, children, lines = [], layoutKey, tools, overlay, className = "", autoFit = true }: {
  boxRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  zoomTo: (z: number, cx?: number, cy?: number) => void;
  step: (dir: 1 | -1) => void;
  children: ReactNode;
  /** เส้นจาก figure ไป figure (id พนักงาน) */
  lines?: StageLine[];
  /** เปลี่ยนเมื่อผังเปลี่ยน (ย้ายคน/สลับมุมมอง) → วัดตำแหน่งใหม่ */
  layoutKey: string;
  /** ปุ่มเพิ่มข้างปุ่มซูม (เช่น เต็มจอ) */
  tools?: ReactNode;
  /** ของลอยบนกระดาน (เช่น กล่องเครื่องมือกลาง BoardToolbox — วางในกรอบนี้เพื่อวัดขนาดกระดาน) */
  overlay?: ReactNode;
  className?: string;
  /** ครั้งแรกที่ผังกว้างเกินจอ → ซูมให้พอดีความกว้าง */
  autoFit?: boolean;
}) {
  const t = useT();
  const worldRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [nodes, setNodes] = useState<Rect[]>([]);
  const [figs, setFigs] = useState<Record<string, Rect>>({});
  const [vp, setVp] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });

  // ขนาดจริงของผัง (ก่อนซูม)
  useLayoutEffect(() => {
    const w = worldRef.current; if (!w) return;
    const ro = new ResizeObserver(() => setNat({ w: w.offsetWidth, h: w.offsetHeight }));
    ro.observe(w);
    return () => ro.disconnect();
  }, []);

  // วัดตำแหน่งกล่องแผนก (แผนที่ย่อ) + ตัวละครที่มีเส้น (พิกัดก่อนซูม)
  const wantFigs = lines.length > 0;
  const measure = useCallback(() => {
    const w = worldRef.current; if (!w) return;
    const wr = w.getBoundingClientRect(), z = zoomRef.current || 1;
    const rel = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: (r.left - wr.left) / z, y: (r.top - wr.top) / z, w: r.width / z, h: r.height / z }; };
    setNodes([...w.querySelectorAll("[data-dept]")].map(rel));
    if (wantFigs) {
      const m: Record<string, Rect> = {};
      w.querySelectorAll("[data-figure]").forEach((el) => { const id = el.getAttribute("data-figure"); if (id) m[id] = rel(el); });
      setFigs(m);
    } else setFigs({});
  }, [wantFigs]);
  useLayoutEffect(() => { measure(); }, [measure, layoutKey, nat.w, nat.h]);

  // ช่องที่มองเห็น (พิกัดก่อนซูม)
  const syncVp = useCallback(() => {
    const b = boxRef.current; if (!b) return;
    const z = zoomRef.current || 1;
    setVp({ x: b.scrollLeft / z, y: b.scrollTop / z, w: b.clientWidth / z, h: b.clientHeight / z });
  }, [boxRef]);
  useEffect(() => {
    const b = boxRef.current; if (!b) return;
    syncVp();
    b.addEventListener("scroll", syncVp, { passive: true });
    const ro = new ResizeObserver(syncVp); ro.observe(b);
    return () => { b.removeEventListener("scroll", syncVp); ro.disconnect(); };
  }, [boxRef, syncVp]);
  useEffect(() => { syncVp(); }, [zoom, nat.w, nat.h, syncVp]);

  // พอดีจอ
  const fit = useCallback((widthOnly = false) => {
    const b = boxRef.current; if (!b || !nat.w || !nat.h) return;
    const zw = (b.clientWidth - 24) / nat.w, zh = (b.clientHeight - 24) / nat.h;
    zoomTo(Math.min(1, widthOnly ? zw : Math.min(zw, zh)));
    requestAnimationFrame(() => requestAnimationFrame(() => { b.scrollLeft = 0; b.scrollTop = 0; }));
  }, [boxRef, nat.w, nat.h, zoomTo]);
  const fitted = useRef(false);
  useEffect(() => {
    if (!autoFit || fitted.current || !nat.w) return;
    fitted.current = true;
    const b = boxRef.current;
    if (b && nat.w > b.clientWidth - 24) zoomTo(Math.max(0.65, (b.clientWidth - 24) / nat.w));
  }, [autoFit, nat.w, boxRef, zoomTo]);

  // ลากพื้นว่าง = เลื่อนภาพ
  const pan = useRef<{ x: number; y: number; sl: number; st: number; id: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const onDown = (e: RPE<HTMLDivElement>) => {
    if ((e.button !== 0 && e.button !== 1) || (e.target as HTMLElement).closest(NO_PAN)) return;
    const b = boxRef.current; if (!b) return;
    if (e.pointerType === "touch") return;   // นิ้ว = ให้เบราว์เซอร์เลื่อนเอง
    pan.current = { x: e.clientX, y: e.clientY, sl: b.scrollLeft, st: b.scrollTop, id: e.pointerId };
    b.setPointerCapture(e.pointerId);
    setPanning(true);
    if (e.button === 1) e.preventDefault();
  };
  const onMove = (e: RPE<HTMLDivElement>) => {
    const p = pan.current, b = boxRef.current; if (!p || !b) return;
    b.scrollLeft = p.sl - (e.clientX - p.x);
    b.scrollTop = p.st - (e.clientY - p.y);
  };
  const onUp = () => { pan.current = null; setPanning(false); };

  // แผนที่ย่อ
  const scale = nat.w && nat.h ? Math.min(MINI_W / nat.w, MINI_H / nat.h) : 0;
  const showMini = scale > 0 && (nat.w * zoom > vp.w * zoom + 4 || nat.h * zoom > vp.h * zoom + 4);
  const miniDrag = useRef(false);
  const jump = (e: RPE<HTMLDivElement>) => {
    const b = boxRef.current; if (!b || !scale) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - r.left) / scale, ny = (e.clientY - r.top) / scale;
    b.scrollLeft = nx * zoom - b.clientWidth / 2;
    b.scrollTop = ny * zoom - b.clientHeight / 2;
  };

  const pct = Math.round(zoom * 100);
  return (
    <div className={`relative ${className}`}>
      <div ref={boxRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className={`h-full w-full select-none overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-[radial-gradient(circle,rgba(148,163,184,0.35)_1px,transparent_1px)] bg-slate-50 [background-size:22px_22px] ${panning ? "cursor-grabbing" : "cursor-default"}`}>
        <div style={{ width: nat.w * zoom || undefined, height: nat.h * zoom || undefined }}>
          <div ref={worldRef} className="relative w-max" style={{ transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
            {children}
            {lines.length > 0 && (
              <svg aria-hidden className="pointer-events-none absolute left-0 top-0 overflow-visible" width={nat.w} height={nat.h}>
                {lines.map((l) => {
                  const a = figs[l.from], b = figs[l.to];
                  if (!a || !b) return null;
                  const x1 = a.x + a.w / 2, y1 = a.y + a.h - 4, x2 = b.x + b.w / 2, y2 = b.y + 4;
                  const my = (y1 + y2) / 2;
                  return <path key={`${l.from}>${l.to}`} d={`M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`} fill="none" stroke="#6366f1" strokeOpacity={0.55} strokeWidth={2} strokeDasharray="5 4" />;
                })}
              </svg>
            )}
          </div>
        </div>
      </div>

      {overlay}

      {/* ปุ่มซูม */}
      <div data-nopan className="absolute bottom-3 left-3 z-10 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur">
        <button type="button" onClick={() => step(-1)} title={t("ซูมออก", "Zoom out")} aria-label={t("ซูมออก", "Zoom out")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><Icon value="i:minus" /></button>
        <button type="button" onClick={() => zoomTo(1)} title={t("ขนาดจริง 100%", "Actual size 100%")} className="h-8 min-w-12 rounded-lg px-1 text-xs tabular-nums text-slate-600 hover:bg-slate-100">{pct}%</button>
        <button type="button" onClick={() => step(1)} title={t("ซูมเข้า", "Zoom in")} aria-label={t("ซูมเข้า", "Zoom in")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><Icon value="i:plus" /></button>
        <button type="button" onClick={() => fit()} title={t("ดูทั้งผัง (พอดีจอ)", "Fit whole chart")} className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100"><Icon value="i:scan" />{t("พอดีจอ", "Fit")}</button>
        {tools}
      </div>

      {/* แผนที่ย่อ */}
      {showMini && (
        <div data-nopan className="absolute bottom-3 right-3 z-10 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-md backdrop-blur">
          <div className="relative cursor-pointer overflow-hidden rounded-md bg-slate-100" style={{ width: nat.w * scale, height: nat.h * scale }}
            onPointerDown={(e) => { miniDrag.current = true; e.currentTarget.setPointerCapture(e.pointerId); jump(e); }}
            onPointerMove={(e) => { if (miniDrag.current) jump(e); }}
            onPointerUp={() => { miniDrag.current = false; }} onPointerCancel={() => { miniDrag.current = false; }}
            title={t("แผนที่ย่อ — กด/ลากเพื่อไปตรงนั้น", "Minimap — click or drag to jump")}>
            {nodes.map((n, i) => (
              <span key={i} className="absolute rounded-[2px] bg-slate-400/70" style={{ left: n.x * scale, top: n.y * scale, width: Math.max(2, n.w * scale), height: Math.max(2, n.h * scale) }} />
            ))}
            <span className="pointer-events-none absolute rounded-[3px] border-2 border-sky-500 bg-sky-400/10"
              style={{ left: vp.x * scale, top: vp.y * scale, width: Math.min(nat.w, vp.w) * scale, height: Math.min(nat.h, vp.h) * scale }} />
          </div>
        </div>
      )}
    </div>
  );
}
