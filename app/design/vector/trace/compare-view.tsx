"use client";
/**
 * เทียบก่อน/หลัง — แยกครึ่ง (ลากเส้นแบ่ง) · ซ้อนทับ (ปรับความจาง) · ดูผลอย่างเดียว · ดูต้นฉบับ
 *   ซูม: พอดีจอ / 100% / 200% · พื้นตาราง (เห็นส่วนโปร่งใส)
 */
import { useRef, useState, type PointerEvent as RPointerEvent } from "react";

export type CompareMode = "split" | "overlay" | "result" | "original";
export const COMPARE_MODES: { key: CompareMode; th: string }[] = [
  { key: "split", th: "แยกครึ่ง" }, { key: "overlay", th: "ซ้อนทับ" }, { key: "result", th: "ผลลัพธ์" }, { key: "original", th: "ต้นฉบับ" },
];

export function CompareView({ srcUrl, svgUrl, width, height, mode, zoom, checker, busy }: {
  srcUrl: string; svgUrl: string | null; width: number; height: number; mode: CompareMode; zoom: "fit" | 1 | 2; checker: boolean; busy?: string | null;
}) {
  const [split, setSplit] = useState(50);
  const [fade, setFade] = useState(55);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    if (mode !== "split" || !boxRef.current || (e.type === "pointermove" && e.buttons !== 1)) return;
    const r = boxRef.current.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  const size = zoom === "fit" ? { maxWidth: "100%", maxHeight: "100%", aspectRatio: `${width} / ${height}`, width: width >= height ? "100%" : "auto", height: width >= height ? "auto" : "100%" } : { width: width * zoom, height: height * zoom };
  const bg = checker ? { backgroundColor: "#fff", backgroundImage: "linear-gradient(45deg,#ECEBE7 25%,transparent 25%,transparent 75%,#ECEBE7 75%),linear-gradient(45deg,#ECEBE7 25%,transparent 25%,transparent 75%,#ECEBE7 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" } : { backgroundColor: "#fff" };
  const showSrc = mode !== "result";
  const showVec = mode !== "original" && svgUrl;
  return (
    <div className={`relative flex h-full w-full ${zoom === "fit" ? "items-center justify-center" : "items-start justify-start"} overflow-auto p-3`}>
      <div ref={boxRef} className="relative shrink-0 select-none touch-none shadow-sm" style={{ ...size, ...bg }}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag(e); }} onPointerMove={drag}>
        {showSrc && <img src={srcUrl} alt="ต้นฉบับ" draggable={false} className="absolute inset-0 h-full w-full" style={{ objectFit: "fill", opacity: mode === "overlay" ? 1 - fade / 100 + 0.15 : 1 }} />}
        {showVec && (
          <img src={svgUrl!} alt="ผลที่แปลงเป็นเส้น" draggable={false} className="absolute inset-0 h-full w-full"
            style={{ objectFit: "fill", ...(mode === "split" ? { clipPath: `inset(0 0 0 ${split}%)` } : {}), ...(mode === "overlay" ? { opacity: fade / 100 } : {}) }} />
        )}
        {mode === "split" && showVec && (
          <div className="pointer-events-none absolute inset-y-0" style={{ left: `${split}%` }}>
            <div className="absolute inset-y-0 -ml-px w-0.5 bg-[#2B55C8]" />
            <div className="absolute top-1/2 -ml-4 -mt-4 flex h-8 w-8 items-center justify-center rounded-full bg-[#2B55C8] text-xs text-white shadow">⇆</div>
            <span className="absolute left-2 top-2 rounded bg-[#1C1C1B]/70 px-1.5 py-0.5 text-[11px] text-white">เวกเตอร์</span>
            <span className="absolute right-2 top-2 whitespace-nowrap rounded bg-[#1C1C1B]/70 px-1.5 py-0.5 text-[11px] text-white" style={{ transform: "translateX(-100%)", right: "auto", left: -8 }}>ต้นฉบับ</span>
          </div>
        )}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-white/60 text-sm text-[#3E3E3A]">{busy}</div>}
      </div>
      {mode === "overlay" && showVec && (
        <label className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs shadow">
          ต้นฉบับ<input type="range" min={0} max={100} value={fade} onChange={(e) => setFade(Number(e.target.value))} aria-label="ความจางของผลลัพธ์" />เวกเตอร์
        </label>
      )}
    </div>
  );
}
