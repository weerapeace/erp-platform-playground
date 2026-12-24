"use client";
/**
 * WaveBar — คลื่นไทยแถบบางเหนือแถบส่งคำตอบ + เรือที่พายซ้าย→ขวาตามจำนวนชุดที่เลื่อนผ่าน (แบบ A · เจ้าของเลือก 2026-12-24 แทนแม่น้ำ)
 *   ขวาสุด = ดูครบทุกชุดของตัวกรองนั้น (นับชุดที่ยังไม่โหลดด้วย เรือจึงไม่ถอยตอนโหลดเพิ่ม) · ช้างนั่งเรือเฉพาะ Good Goods · ไม่บังการกด
 */
import { useEffect, useRef, type RefObject } from "react";
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";

const BODY = GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("m", 1));   // เส้นรอบตัวอย่างเดียว ใช้ลงสีขาวใต้ลายเส้น

export function WaveBar({ area, loaded, total, elephant }: {
  /** กล่องการ์ด */
  area: RefObject<HTMLElement | null>;
  loaded: number; total: number; elephant: boolean;
}) {
  const track = useRef<HTMLDivElement>(null), boat = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = area.current;
    if (!grid) return;
    let raf = 0, last = -1;
    const place = () => {
      raf = 0;
      if (!track.current || !boat.current) return;
      const r = grid.getBoundingClientRect(), seen = r.height ? Math.min(1, Math.max(0, (window.innerHeight - r.top) / r.height)) : 0;
      const p = total ? seen * (loaded / total) : 0;
      if (Math.abs(p - last) < 0.0005) return;
      boat.current.toggleAttribute("data-back", last >= 0 && p < last);
      last = p;
      boat.current.style.transform = `translateX(${p * (track.current.clientWidth - boat.current.clientWidth)}px)`;
    };
    const ask = () => { raf ||= requestAnimationFrame(place); }, resized = () => { last = -1; ask(); };
    ask();
    const ro = new ResizeObserver(resized);
    ro.observe(grid);
    window.addEventListener("scroll", ask, { passive: true, capture: true }); window.addEventListener("resize", resized);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("scroll", ask, { capture: true }); window.removeEventListener("resize", resized); };
  }, [area, loaded, total]);
  return (
    <div ref={track} className="cg-wave" aria-hidden="true">
      <div className="cg-sea"><div /></div>
      <div ref={boat} className="cg-boat">
        <svg viewBox="0 0 120 80">
          {elephant && <g transform={`translate(${60 + 34} 1) scale(${-68 / GG_ELEPHANT_W} ${68 / GG_ELEPHANT_W})`}><path d={BODY} fill="#fff" stroke="#fff" strokeWidth={GG_ELEPHANT_H / 14} /><path d={GG_ELEPHANT} fill="#12395b" fillRule="evenodd" /></g>}
          <path d="M3 34Q30 47 60 47T117 34Q98 74 60 74T3 34Z" fill="#c9560f" stroke="#fff" strokeWidth="2" /><path d="M15 50Q60 62 105 50" fill="none" stroke="#f0b92c" strokeWidth="3" />
        </svg>
      </div>
    </div>
  );
}
