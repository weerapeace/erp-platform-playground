"use client";
/**
 * ของตกแต่งหน้าอัลบั้มลูกค้า (พื้นขาว แบบ A โชว์รูม · เจ้าของเลือก 2026-12-24)
 *   burstFlowers ดอกประจำยามโปรยรอบจุดที่กดหัวใจ (โปรยทั้งจอเจ้าของเอาออก 2026-12-24)
 *   sprayWater น้ำจากงวงช้าง · Elephant ช้างโลโก้ (สีตาม currentColor) — ช้างเดินอยู่ที่ elephant-walk.tsx
 * เครื่องที่ตั้งลดภาพเคลื่อนไหว = ไม่โปรย ช้างยืนนิ่ง
 */
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";
import { thaiFlower } from "./photo-scene";

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let art: string[] | null = null;
const flowerArt = () => (art ??= [0, 1, 2].map((k) => thaiFlower(k, 72).toDataURL()));

/** ดอกไม้กระจายจากกลางปุ่มที่กด หรือจากจุดบนจอ · reach = กระจายไกลกี่เท่า */
export function burstFlowers(from: Element | { x: number; y: number }, count = 9, reach = 1) {
  if (calm()) return;
  const r = from instanceof Element ? from.getBoundingClientRect() : { left: from.x, top: from.y, width: 0, height: 0 }, imgs = flowerArt();
  for (let i = 0; i < count; i++) {
    const el = document.createElement("img"), a = (i / count) * Math.PI * 2 + 0.4, far = (44 + ((i * 17) % 38)) * reach, size = (12 + ((i * 5) % 10)) * (reach > 1 ? 1.7 : 1);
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

/** ช้างพ่นน้ำออกจากงวง (dir: 1 = หันขวา · -1 = หันซ้าย) */
export function sprayWater(from: Element, dir: 1 | -1) {
  if (calm()) return;
  const r = from.getBoundingClientRect(), x0 = dir > 0 ? r.right - 4 : r.left + 4, y0 = r.top + r.height * 0.3;
  for (let i = 0; i < 16; i++) {
    const el = document.createElement("span"), size = 4 + (i % 4), far = 16 + ((i * 11) % 46), up = 16 + ((i * 7) % 26);
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = `position:fixed;left:${x0}px;top:${y0}px;width:${size}px;height:${size}px;border-radius:50%;background:${i % 2 ? "#8fb4c9" : "#2f7fb0"};pointer-events:none;z-index:9500`;
    document.body.appendChild(el);
    el.animate([{ transform: "none", opacity: 0 }, { transform: `translate(${dir * far * 0.6}px,${-up}px)`, opacity: 1, offset: 0.4 }, { transform: `translate(${dir * far}px,${up + 14}px)`, opacity: 0 }], { duration: 750, delay: i * 38, easing: "cubic-bezier(.3,.6,.6,1)", fill: "backwards" }).onfinish = () => el.remove();
  }
}
