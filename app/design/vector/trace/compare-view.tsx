"use client";
/**
 * เทียบก่อน/หลัง (รอบออกแบบใหม่ 2026-12-10) — เทียบ (ลากเส้นแบ่ง/แถบเลื่อน) · ต้นฉบับ · ผลลัพธ์ · เส้นอย่างเดียว
 *   ซูม: พอดีจอ / 100% / 200% · พื้นตาราง (เห็นส่วนโปร่งใส)
 */
import { useRef, useState, type PointerEvent as RPointerEvent } from "react";

export type CompareMode = "split" | "original" | "result" | "outline";
export const COMPARE_MODES: { key: CompareMode; th: string }[] = [
  { key: "split", th: "เทียบ" }, { key: "original", th: "ต้นฉบับ" }, { key: "result", th: "ผลลัพธ์" }, { key: "outline", th: "เส้นอย่างเดียว" },
];

export function CompareView({ srcUrl, svgUrl, outlineUrl, width, height, mode, zoom, checker }: {
  srcUrl: string; svgUrl: string | null; outlineUrl: string | null; width: number; height: number; mode: CompareMode; zoom: "fit" | 1 | 2; checker: boolean;
}) {
  const [split, setSplit] = useState(50);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    if (mode !== "split" || !boxRef.current || (e.type === "pointermove" && e.buttons !== 1)) return;
    const r = boxRef.current.getBoundingClientRect();
    setSplit(Math.max(2, Math.min(98, ((e.clientX - r.left) / r.width) * 100)));
  };
  const size = zoom === "fit" ? { maxWidth: "100%", maxHeight: "100%", aspectRatio: `${width} / ${height}`, width: width >= height ? "100%" : "auto", height: width >= height ? "auto" : "100%" } : { width: width * zoom, height: height * zoom };
  const bg = checker ? { backgroundColor: "#fff", backgroundImage: "linear-gradient(45deg,#ECEBE7 25%,transparent 25%,transparent 75%,#ECEBE7 75%),linear-gradient(45deg,#ECEBE7 25%,transparent 25%,transparent 75%,#ECEBE7 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" } : { backgroundColor: "#fff" };
  const vec = mode === "outline" ? outlineUrl : svgUrl;
  const showSrc = mode === "split" || mode === "original";
  const showVec = mode !== "original" && vec;
  const cut = mode === "split";
  return (
    <div className="relative h-full w-full">
      <div className={`flex h-full w-full ${zoom === "fit" ? "items-center justify-center" : "items-start justify-start"} overflow-auto px-6 pb-12 pt-9`}>
        <div ref={boxRef} className="relative shrink-0 select-none touch-none shadow-sm" style={{ ...size, ...bg }}
          onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag(e); }} onPointerMove={drag}>
          {showSrc && <img src={srcUrl} alt="ต้นฉบับ" draggable={false} className="absolute inset-0 h-full w-full"
            style={{ objectFit: "fill", ...(cut && showVec ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : {}) }} />}
          {showVec && (
            <img src={vec!} alt={mode === "outline" ? "เส้นอย่างเดียว" : "ผลที่แปลงเป็นเส้น"} draggable={false} className="absolute inset-0 h-full w-full"
              style={{ objectFit: "fill", ...(cut ? { clipPath: `inset(0 0 0 ${split}%)` } : {}) }} />
          )}
          {cut && showVec && (
            <>
              <span className="pointer-events-none absolute -top-6 left-0 text-xs text-[#6B6B66]">ต้นฉบับ (พิกเซล)</span>
              <span className="pointer-events-none absolute -top-6 right-0 text-xs text-[#1D3E9A]">ผลลัพธ์ (เส้น)</span>
              <div className="pointer-events-none absolute -inset-y-3" style={{ left: `${split}%` }}>
                <div className="absolute inset-y-0 -ml-px w-0.5 bg-[#2B55C8]" />
                <div className="absolute top-1/2 -ml-[15px] -mt-[15px] flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#2B55C8] text-[13px] text-white shadow">⇆</div>
              </div>
            </>
          )}
        </div>
      </div>
      {cut && showVec && (
        <input type="range" min={5} max={95} value={Math.round(split)} onChange={(e) => setSplit(Number(e.target.value))} aria-label="ตำแหน่งเส้นเทียบ"
          className="absolute bottom-3.5 left-6 right-6" />
      )}
    </div>
  );
}
