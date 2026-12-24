"use client";
/**
 * WaveBar — คลื่นไทยแถบบางท้ายจอ + เรือที่พายซ้าย→ขวาตามจำนวนชุดที่เลื่อนผ่าน (แบบ A · เจ้าของเลือก 2026-12-24 แทนแม่น้ำ)
 *   ลากเรือ = เลื่อนหน้าตาม มีป้ายบอกว่าถึงชุดที่เท่าไร · แตะบนคลื่น = เรือพายไปตรงนั้น · แป้นพิมพ์: ลูกศร Home End
 *   ขวาสุด = ครบทุกชุดของตัวกรองนั้น (นับชุดที่ยังไม่โหลดด้วย) · ลากไปถึงช่วงที่ยังไม่โหลด = ขอการ์ดเพิ่มผ่าน onNeed แล้วเลื่อนต่อ
 *   ช้างนั่งเรือเฉพาะ Good Goods
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useT } from "@/components/i18n";
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";

const BODY = GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("m", 1));   // เส้นรอบตัวอย่างเดียว ใช้ลงสีขาวใต้ลายเส้น
const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** กล่องที่เลื่อนจริง: หน้าลูกค้า = ทั้งหน้า · พนักงานดูตัวอย่าง = กล่องที่ครอบ */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

export function WaveBar({ area, loaded, total, elephant, onNeed }: {
  /** กล่องการ์ด */
  area: RefObject<HTMLElement | null>;
  loaded: number; total: number; elephant: boolean;
  /** ขอให้โหลดการ์ดถึงใบที่ n */
  onNeed: (n: number) => void;
}) {
  const t = useT();
  const track = useRef<HTMLDivElement>(null), boat = useRef<HTMLDivElement>(null);
  const at = useRef(-1), drag = useRef<{ id: number; grab: number } | null>(null), goal = useRef<number | null>(null);
  const [tip, setTip] = useState<number | null>(null);   // ชุดที่ N ระหว่างลาก
  const numberAt = useCallback((p: number) => Math.min(total, Math.max(1, Math.round(p * total))), [total]);

  const show = useCallback((p: number) => {
    const el = boat.current, w = track.current;
    if (!el || !w || Math.abs(p - at.current) < 0.0005) return;
    if (at.current >= 0) el.toggleAttribute("data-back", p < at.current);
    at.current = p;
    el.style.transform = `translateX(${p * (w.clientWidth - el.clientWidth)}px)`;
    el.setAttribute("aria-valuenow", String(numberAt(p)));
  }, [numberAt]);

  // เลื่อนหน้า → เรือขยับตาม (ระหว่างลาก เรืออยู่ใต้นิ้ว ไม่ขยับเอง)
  useEffect(() => {
    const grid = area.current;
    if (!grid) return;
    let raf = 0;
    const place = () => {
      raf = 0;
      if (drag.current) return;
      const r = grid.getBoundingClientRect(), seen = r.height ? clamp((window.innerHeight - r.top) / r.height) : 0;
      show(total ? seen * (loaded / total) : 0);
    };
    const ask = () => { raf ||= requestAnimationFrame(place); }, resized = () => { at.current = -1; ask(); };
    ask();
    const ro = new ResizeObserver(resized);
    ro.observe(grid);
    window.addEventListener("scroll", ask, { passive: true, capture: true }); window.addEventListener("resize", resized);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("scroll", ask, { capture: true }); window.removeEventListener("resize", resized); };
  }, [area, loaded, total, show]);

  const scrollTo = useCallback((p: number) => {
    const grid = area.current;
    if (!grid || !total) return;
    const want = p * total, box = scrollerOf(grid);
    goal.current = null;
    if (want > loaded - 6 && loaded < total) { goal.current = p; onNeed(Math.min(total, Math.ceil(want) + 12)); }   // การ์ดมาถึงแล้วเลื่อนซ้ำ (effect ข้างล่าง)
    if (p <= 0) box.scrollTop = 0;
    else if (p >= 1 && loaded >= total) box.scrollTop = box.scrollHeight;
    else { const r = grid.getBoundingClientRect(); box.scrollBy({ top: r.top + Math.min(1, want / loaded) * r.height - window.innerHeight, behavior: "instant" }); }
  }, [area, loaded, total, onNeed]);
  useLayoutEffect(() => { if (goal.current !== null) scrollTo(goal.current); }, [loaded, scrollTo]);

  const pointAt = (x: number, grab: number) => { const r = track.current!.getBoundingClientRect(), w = boat.current!.clientWidth; return clamp((x - grab - r.left) / (r.width - w)); };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button > 0 || !boat.current) return;
    const b = boat.current.getBoundingClientRect(), on = e.clientX >= b.left - 8 && e.clientX <= b.right + 8;
    if (!on) { scrollTo(pointAt(e.clientX, b.width / 2)); return; }
    drag.current = { id: e.pointerId, grab: e.clientX - b.left };
    e.currentTarget.setPointerCapture(e.pointerId);
    boat.current.dataset.drag = ""; setTip(numberAt(Math.max(0, at.current)));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    const p = pointAt(e.clientX, drag.current.grab);
    show(p); setTip(numberAt(p)); scrollTo(p);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null; delete boat.current?.dataset.drag; setTip(null);
    window.dispatchEvent(new Event("scroll"));   // เรือกลับไปตรงกับตำแหน่งหน้าจริง
  };
  const key = (e: KeyboardEvent) => {
    const step = Math.max(3, total * 0.02) / total, p = Math.max(0, at.current);
    const next = ({ ArrowRight: p + step, ArrowUp: p + step, ArrowLeft: p - step, ArrowDown: p - step, Home: 0, End: 1 } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault(); scrollTo(clamp(next));
  };
  return (
    <div ref={track} className="cg-wave" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="cg-sea" aria-hidden="true"><div /></div>
      <div ref={boat} className="cg-boat" role="slider" tabIndex={0} aria-label={t("เรือช้าง ลากเพื่อเลื่อนดูชุด", "Boat. Drag it to move through the sets.")} aria-valuemin={1} aria-valuemax={total} aria-valuenow={1} onKeyDown={key}>
        {tip !== null && <span className="cg-tip" data-end={tip / total > 0.85 || undefined} data-start={tip / total < 0.15 || undefined}>{t(`ชุดที่ ${tip} / ${total}`, `Set ${tip} / ${total}`)}</span>}
        <svg viewBox="0 0 120 80" aria-hidden="true">
          {elephant && <g transform={`translate(${60 + 34} 1) scale(${-68 / GG_ELEPHANT_W} ${68 / GG_ELEPHANT_W})`}><path d={BODY} fill="#fff" stroke="#fff" strokeWidth={GG_ELEPHANT_H / 14} /><path d={GG_ELEPHANT} fill="#12395b" fillRule="evenodd" /></g>}
          <path d="M3 34Q30 47 60 47T117 34Q98 74 60 74T3 34Z" fill="#c9560f" stroke="#fff" strokeWidth="2" /><path d="M15 50Q60 62 105 50" fill="none" stroke="#f0b92c" strokeWidth="3" />
        </svg>
      </div>
    </div>
  );
}
