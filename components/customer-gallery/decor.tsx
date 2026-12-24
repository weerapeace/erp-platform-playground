"use client";
/**
 * ของตกแต่งหน้าอัลบั้มลูกค้า (พื้นขาว แบบ A โชว์รูม · เจ้าของเลือก 2026-12-24)
 *   burstFlowers ดอกประจำยามโปรยรอบจุดที่กดหัวใจ (โปรยทั้งจอเจ้าของเอาออก 2026-12-24)
 *   ElephantWalk ช้างโลโก้ตัวเล็กเดินไปกลับบนเส้นทอง แตะ = หยุดทักแล้วเดินต่อ (เฉพาะ Good Goods)
 * เครื่องที่ตั้งลดภาพเคลื่อนไหว = ไม่โปรย ช้างยืนนิ่ง
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";
import { thaiFlower } from "./photo-scene";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let art: string[] | null = null;
const flowerArt = () => (art ??= [0, 1, 2].map((k) => thaiFlower(k, 72).toDataURL()));

/** ดอกไม้กระจายจากกลางปุ่มที่กด */
export function burstFlowers(from: Element, count = 9) {
  if (calm()) return;
  const r = from.getBoundingClientRect(), imgs = flowerArt();
  for (let i = 0; i < count; i++) {
    const el = document.createElement("img"), a = (i / count) * Math.PI * 2 + 0.4, far = 44 + ((i * 17) % 38), size = 12 + ((i * 5) % 10);
    el.src = imgs[i % 3]; el.alt = ""; el.setAttribute("aria-hidden", "true");
    el.style.cssText = `position:fixed;left:${r.left + r.width / 2 - size / 2}px;top:${r.top + r.height / 2 - size / 2}px;width:${size}px;pointer-events:none;z-index:9500`;
    document.body.appendChild(el);
    const x = Math.cos(a) * far, y = Math.sin(a) * far;
    el.animate([
      { transform: "translate(0,0) scale(.3)", opacity: 0 },
      { transform: `translate(${x}px,${y - 14}px) scale(1) rotate(120deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${x * 1.15}px,${y + 90}px) scale(.85) rotate(300deg)`, opacity: 0 },
    ], { duration: 1500 + i * 60, easing: "cubic-bezier(.2,.7,.4,1)" }).onfinish = () => el.remove();
  }
}

export const Elephant = ({ className = "", label }: { className?: string; label?: string }) => (
  <svg viewBox={`0 0 ${GG_ELEPHANT_W} ${GG_ELEPHANT_H}`} className={className} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
    <path fill="#fff" d={GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("z") + 1)} /><path fill="currentColor" fillRule="evenodd" d={GG_ELEPHANT} />
  </svg>
);

export function ElephantWalk() {
  const t = useT();
  const [hi, setHi] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const greet = (el: Element) => { clearTimeout(timer.current); setHi(true); burstFlowers(el, 12); timer.current = setTimeout(() => setHi(false), 2200); };
  return (
    <div className="cg-walk">
      <button type="button" className={`cg-walker ${hi ? "hi" : ""}`} aria-label={t("ทักทายช้าง", "Say hi to the elephant")} onClick={(e) => greet(e.currentTarget)}>
        <span className="cg-flip"><Elephant className="cg-step" /></span>
        {hi && <span className="cg-hi">{t("สวัสดี", "Hello")}</span>}
      </button>
    </div>
  );
}
