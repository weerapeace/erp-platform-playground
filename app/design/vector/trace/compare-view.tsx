"use client";
/**
 * เทียบก่อน/หลัง — เทียบ (ลากเส้นแบ่ง) · ต้นฉบับ · ผลลัพธ์ · เส้นอย่างเดียว · พื้นตาราง (เห็นส่วนโปร่งใส)
 *   วาดอยู่ใน WorkStage (ของกลาง) — ขนาด/ซูม/เลื่อนมาจาก ws.scale · แถบเลื่อนเทียบอยู่ที่หน้า (SplitSlider)
 */
import { useRef, type PointerEvent as RPointerEvent } from "react";
import { useT } from "@/components/i18n";

export type CompareMode = "split" | "original" | "result" | "outline";
export const COMPARE_MODES: { key: CompareMode; th: string; en: string }[] = [
  { key: "split", th: "เทียบ", en: "Compare" }, { key: "original", th: "ต้นฉบับ", en: "Original" },
  { key: "result", th: "ผลลัพธ์", en: "Result" }, { key: "outline", th: "เส้นอย่างเดียว", en: "Outline" },
];

export function CompareView({ srcUrl, svgUrl, outlineUrl, width, height, mode, checker, split, onSplit }: {
  srcUrl: string; svgUrl: string | null; outlineUrl: string | null;
  /** ขนาดบนจอ (px · รวมซูมแล้ว) */
  width: number; height: number; mode: CompareMode; checker: boolean;
  /** เส้นแบ่ง 0–100% */
  split: number; onSplit: (v: number) => void;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    if (mode !== "split" || !e.isPrimary || !boxRef.current || (e.type === "pointermove" ? e.buttons !== 1 : e.button !== 0)) return;
    const r = boxRef.current.getBoundingClientRect();
    onSplit(Math.max(2, Math.min(98, ((e.clientX - r.left) / r.width) * 100)));
  };
  const bg = checker ? { backgroundColor: "#fff", backgroundImage: "linear-gradient(45deg,#ECEBE7 25%,transparent 25%,transparent 75%,#ECEBE7 75%),linear-gradient(45deg,#ECEBE7 25%,transparent 25%,transparent 75%,#ECEBE7 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" } : { backgroundColor: "#fff" };
  const vec = mode === "outline" ? outlineUrl : svgUrl;
  const cut = mode === "split";
  const showVec = mode !== "original" && vec;
  return (
    <div ref={boxRef} className={`relative select-none shadow-sm ${cut ? "cursor-ew-resize touch-none" : ""}`} style={{ width, height, ...bg }}
      onPointerDown={(e) => { if (cut && e.button === 0) e.currentTarget.setPointerCapture?.(e.pointerId); drag(e); }} onPointerMove={drag}>
      {(cut || mode === "original") && <img src={srcUrl} alt={t("ต้นฉบับ", "Original")} draggable={false} className="absolute inset-0 h-full w-full max-w-none"
        style={{ objectFit: "fill", ...(cut && showVec ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : {}) }} />}
      {showVec && (
        <img src={vec!} alt={mode === "outline" ? t("เส้นอย่างเดียว", "Outline") : t("ผลที่แปลงเป็นเส้น", "Traced result")} draggable={false} className="absolute inset-0 h-full w-full max-w-none"
          style={{ objectFit: "fill", ...(cut ? { clipPath: `inset(0 0 0 ${split}%)` } : {}) }} />
      )}
      {cut && showVec && (
        <>
          <span className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap text-xs text-[#6B6B66]">{t("ต้นฉบับ (พิกเซล)", "Original (pixels)")}</span>
          <span className="pointer-events-none absolute -top-6 right-0 whitespace-nowrap text-xs text-[#1D3E9A]">{t("ผลลัพธ์ (เส้น)", "Result (lines)")}</span>
          <div className="pointer-events-none absolute inset-y-0" style={{ left: `${split}%` }}>
            <div className="absolute inset-y-0 -ml-px w-0.5 bg-[#2B55C8]" />
            <div className="absolute top-1/2 -ml-[15px] -mt-[15px] flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#2B55C8] text-[13px] text-white shadow">⇆</div>
          </div>
        </>
      )}
    </div>
  );
}
