/**
 * stage-wipe — จังหวะสลับ ฉากเปิด ↔ อัลบั้ม (เจ้าของเลือกแบบ A "บานจากปุ่ม" ความเร็วพอดี + ข้อ 1-3 · 2026-12-24)
 *   เข้า: หน้าอัลบั้มบานเป็นวงจากปุ่มที่กด · การ์ดในจอเด้งขึ้นทีละใบ · ดอกประจำยามกระจาย · โลโก้เด้ง (ช้างทักอยู่ใน elephant-walk)
 *   กลับ: หุบเป็นวงกลับไปที่กล่อง เห็นภาพสุดท้ายของฉากทันที (scene.snapshot ใน index.tsx) แล้วค่อยจางเป็นฉากที่ขยับ
 * ใช้ View Transitions ของเบราว์เซอร์ · เครื่องที่ไม่มี = เปลี่ยนหน้าทันทีแต่การ์ดยังเด้ง · ตั้งลดภาพเคลื่อนไหว = เปลี่ยนทันทีล้วน
 */
import { flushSync } from "react-dom";
import { burstFlowers, calm } from "./decor";

export type WipePoint = { x: number; y: number };
const OPEN_MS = 560;
export const CLOSE_MS = 330;

function wipe(dir: "in" | "out", at: WipePoint, apply: () => void): Promise<void> {
  if (calm() || typeof document.startViewTransition !== "function") { apply(); return Promise.resolve(); }
  const root = document.documentElement;
  root.dataset.cgWipe = dir;
  const vt = document.startViewTransition(apply);
  const done = () => { if (root.dataset.cgWipe === dir) delete root.dataset.cgWipe; };
  vt.finished.then(done, done);
  return vt.ready.then(() => {
    const far = Math.hypot(Math.max(at.x, innerWidth - at.x), Math.max(at.y, innerHeight - at.y));
    const dot = `circle(0px at ${at.x}px ${at.y}px)`, all = `circle(${far}px at ${at.x}px ${at.y}px)`;
    const a = root.animate({ clipPath: dir === "in" ? [dot, all] : [all, dot] }, dir === "in"
      ? { duration: OPEN_MS, easing: "cubic-bezier(.3,.8,.3,1)", fill: "both", pseudoElement: "::view-transition-new(root)" }
      : { duration: CLOSE_MS, easing: "ease-in", fill: "both", pseudoElement: "::view-transition-old(root)" });
    const clear = () => a.cancel();   // ไม่ให้วงเก่าค้างไปบังรอบถัดไป
    vt.finished.then(clear, clear);
  }).catch(() => { /* เบราว์เซอร์ข้ามจังหวะให้ (เช่น แท็บซ่อนอยู่) หน้าเปลี่ยนแล้ว */ });
}

/** การ์ดที่อยู่ในจอเด้งขึ้นทีละใบ (ใบที่เลยจอค่อย ๆ ปรากฏตอนเลื่อนถึงเหมือนเดิม) */
function popCards(grid: Element | null) {
  if (calm()) return;
  [...(grid?.children ?? [])].filter((el) => el.getBoundingClientRect().top < innerHeight).forEach((el, i) => {
    if (!(el instanceof HTMLElement)) return;
    el.style.transition = "none"; el.dataset.in = "";
    el.animate([{ transform: "scale(.35)", opacity: 0 }, { transform: "scale(1.09)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], { duration: 420, delay: 170 + Math.min(i, 11) * 45, easing: "ease-out", fill: "backwards" });
  });
}

/** เปิดเข้าอัลบั้ม · grid/logo อ่านหลังหน้าใหม่ขึ้นแล้ว */
export function wipeOpen(at: WipePoint, apply: () => void, grid: () => Element | null, logo: () => Element | null) {
  void wipe("in", at, () => { flushSync(apply); popCards(grid()); }).then(() => {
    if (calm()) return;
    burstFlowers(at, 18, 3);
    logo()?.animate([{ transform: "none" }, { transform: "scale(1.16) rotate(-4deg)" }, { transform: "none" }], { duration: 420, delay: 620, easing: "ease-in-out" });
  });
}

/** กลับไปฉากเปิด */
export const wipeClose = (at: WipePoint, apply: () => void) => void wipe("out", at, () => flushSync(apply));
