"use client";
// ภาพสติกเกอร์ 1 ชิ้น: ขยับ (Lottie · เล่นเฉพาะตอนอยู่ในจอ) หรือนิ่ง (SVG ตามสี / PNG)
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { withImageWidth } from "@/lib/r2-image";
import { recolorLottie } from "@/lib/lottie-recolor";
import { sameMap, type StickerRow } from "@/lib/stickers";
import { loadArt, svgDataUrl, tintPng, type ColorMap, type StickerArt } from "./render";

const Lottie = dynamic(() => import("lottie-react"), { ssr: false });
export const CHECKER = "bg-[conic-gradient(#e9e9ee_25%,#fff_0_50%,#e9e9ee_0_75%,#fff_0)] bg-[length:16px_16px]";
const NONE: ColorMap = {};

export function StickerArtView({ s, map = NONE, motion, width = 240, className = "" }: { s: StickerRow; map?: ColorMap; motion: boolean; width?: number; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const [art, setArt] = useState<StickerArt | null>(null);
  const [tint, setTint] = useState<string | null>(null);
  const plain = sameMap(map, NONE), one = map["*"] ?? null;
  const moving = motion && !!s.lottie_key;
  useEffect(() => {
    const el = box.current;
    if (!el || !moving) return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: "60px" });
    io.observe(el);
    return () => io.disconnect();
  }, [moving]);
  const need = (moving && seen) || (!plain && !one);
  useEffect(() => {
    if (!need) return;
    let live = true;
    loadArt(s).then((a) => { if (live) setArt(a); }).catch(() => { /* โชว์ PNG แทน */ });
    return () => { live = false; };
  }, [need, s]);
  useEffect(() => {
    if (!one) { setTint(null); return; }
    let live = true, url = "";
    tintPng(s.asset.url, one).then((r) => { if (live) { url = URL.createObjectURL(r.png); setTint(url); } }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [one, s.asset.url]);
  const data = useMemo(() => (moving && seen && art?.lottie ? recolorLottie(art.lottie, map) : null), [moving, seen, art, map]);
  const still = tint ?? (!plain && art?.svg ? svgDataUrl(art.svg, map) : withImageWidth(s.asset.url, width) ?? s.asset.url);
  return (
    <span ref={box} className={`relative block aspect-square w-full overflow-hidden ${className}`}>
      {data
        ? <Lottie animationData={data} loop autoplay className="h-full w-full" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={still} alt="" loading="lazy" draggable={false} className="h-full w-full object-contain" />}
    </span>
  );
}
