"use client";
/**
 * River — แม่น้ำลายคลื่นไทยกรมท่าขอบทอง ไหลคดเคี้ยวระหว่างการ์ด ยาวตามการเลื่อน (แบบ A · เจ้าของเลือก 2026-12-24)
 *   วาดเฉพาะส่วนที่เห็นบนจอ (canvas ขนาดเท่าจอ ไม่ใช่ทั้งหน้า) · ช้างโลโก้นั่งเรือที่หัวน้ำ (เฉพาะ Good Goods) · ไม่บังการกด
 *   เครื่องที่ตั้งลดภาพเคลื่อนไหว = น้ำนิ่ง ขยับเฉพาะตอนเลื่อน · เส้นทางคำนวณที่ lib/river-path.ts
 */
import { useEffect, useRef, type RefObject } from "react";
import { riverAt, riverHead, riverPath, type RiverPoint, type RowBox } from "@/lib/river-path";
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";

const NAVY = "#12395b", DEEP = "#0f3150", GOLD = "#c9a24a";
/** สีน้ำชุดเดียวกับภาพหน้าเปิด (photo-scene / plate.webp) */
const WATER = "#17415f", FOAM = "#8fb4c9", ARC = "#47799a";
/** เกล็ดคลื่นซ้อนแบบไทย 1 ช่อง (ต่อกันได้ทุกด้าน) */
function waveTile(r: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = Math.round(2 * r * dpr); c.height = Math.round(r * dpr);
  g.scale(c.width / (2 * r), c.height / r);
  g.fillStyle = WATER; g.fillRect(0, 0, 2 * r, r);
  const scale = (x: number, y: number) => {
    for (const [k, fill, stroke] of [[1, WATER, FOAM], [0.72, WATER, ARC], [0.44, WATER, ARC], [0.18, WATER, ARC]] as const) {
      g.beginPath(); g.arc(x, y, r * k, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = Math.max(0.9, r * 0.055); g.stroke();
    }
  };
  for (let row = -1; row <= 3; row++) for (let i = -1; i <= 2; i++) scale(i * 2 * r + (row & 1 ? r : 0), (row + 1) * (r / 2));
  return c;
}

/** ช้างโลโก้ในเรือ (หันซ้าย) วาดครั้งเดียว ตอนพายแค่เลื่อนกล่อง · กล่องกว้าง 1.36w สูง 0.86w จุดน้ำอยู่ที่ 0.58w จากบน */
function paintBoat(c: HTMLCanvasElement, w: number, dpr: number) {
  c.width = Math.round(w * 1.36 * dpr); c.height = Math.round(w * 0.86 * dpr);
  c.style.width = `${w * 1.36}px`; c.style.height = `${w * 0.86}px`;
  const g = c.getContext("2d")!, s = (w * 0.74) / GG_ELEPHANT_W;
  g.scale(dpr, dpr); g.translate(w * 0.68, w * 0.58);
  g.save(); g.translate(-w * 0.37, -GG_ELEPHANT_H * s - w * 0.02); g.scale(s, s); g.fillStyle = "#fff"; g.fill(new Path2D(GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("z") + 1))); g.fillStyle = NAVY; g.fill(new Path2D(GG_ELEPHANT), "evenodd"); g.restore();
  g.beginPath(); g.moveTo(-w * 0.62, -w * 0.12); g.quadraticCurveTo(-w * 0.4, w * 0.03, 0, w * 0.03); g.quadraticCurveTo(w * 0.4, w * 0.03, w * 0.62, -w * 0.12); g.quadraticCurveTo(w * 0.42, w * 0.22, 0, w * 0.22); g.quadraticCurveTo(-w * 0.42, w * 0.22, -w * 0.62, -w * 0.12); g.closePath();
  g.fillStyle = "#c9560f"; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.moveTo(-w * 0.45, w * 0.07); g.quadraticCurveTo(0, w * 0.16, w * 0.45, w * 0.07); g.strokeStyle = "#f0b92c"; g.lineWidth = Math.max(1.5, w * 0.03); g.stroke();
}

export function River({ area, version, elephant }: {
  /** กล่องที่ครอบการ์ด (ลูกที่มี data-card = การ์ด) */
  area: RefObject<HTMLElement | null>;
  /** เปลี่ยนเมื่อจำนวน/ลำดับการ์ดเปลี่ยน → วัดเส้นทางใหม่ */
  version: string;
  elephant: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null), boatRef = useRef<HTMLCanvasElement>(null), measure = useRef<() => void>(() => {});
  useEffect(() => {
    const canvas = ref.current, box = area.current;
    if (!canvas || !box) return;
    const g = canvas.getContext("2d")!, still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, boat = boatRef.current;
    let path: RiverPoint[] = [], pattern: CanvasPattern | null = null, W = 0, H = 0, dpr = 1, width = 40, r = 14, boatW = 104, head = -1, face = 1, raf = 0, last = 0;

    const size = () => {
      const s = canvas.getBoundingClientRect();
      W = s.width; H = s.height; dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      width = W < 700 ? 30 : Math.min(58, 34 + W / 60); r = W < 700 ? 11 : 17;
      boatW = W < 700 ? 52 : 104; if (boat) paintBoat(boat, boatW, dpr);
      pattern = g.createPattern(waveTile(r, dpr), "repeat");
      plan();
    };
    const plan = () => {
      const b = box.getBoundingClientRect(), rows: RowBox[] = [];
      for (const el of box.querySelectorAll<HTMLElement>("[data-card]")) {
        const c = el.getBoundingClientRect(), top = c.top - b.top, bottom = c.bottom - b.top, row = rows.at(-1);
        if (row && Math.abs(row.top - top) < 8) row.bottom = Math.max(row.bottom, bottom); else rows.push({ top, bottom });
      }
      // ต้นน้ำเริ่มข้างการ์ดแถวแรก ไม่ขึ้นไปทับแถบตัวกรอง/ช่องค้นหา
      // ขอบ = กลางช่องว่างข้างการ์ดบนจอใหญ่ · มือถือชิดขอบจอ (น้ำลอดใต้การ์ดบางส่วน)
      const side = Math.max(W < 700 ? 5 : width * 0.7, b.left / 2);
      path = riverPath(rows, { left: side, right: W - side, start: W < 700 ? 74 : 64, end: b.height + 40, radius: W < 700 ? 34 : 90, every: W < 700 ? 2 : 1 });
      last = 0;
    };
    const draw = (now: number) => {
      const top = box.getBoundingClientRect().top;
      if (!path.length) return;
      const want = Math.max(W < 700 ? 24 : 60, riverHead(path, H * 0.62 - top));   // เปิดหน้ามาเห็นเรือจอดรอเลย ไม่ต้องเลื่อนก่อน
      head = head < 0 || still ? want : head + (want - head) * 0.16;
      if (Math.abs(want - head) < 0.5) head = want;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const from = Math.max(0, path.findIndex((p) => p.y + top > -120) - 1), line = new Path2D();
      let any = false;
      for (let i = from; i < path.length; i++) {
        const p = path[i];
        if (p.len > head || p.y + top > H + 120) break;
        if (any) line.lineTo(p.x, p.y + top); else line.moveTo(p.x, p.y + top);
        any = true;
      }
      const tip = riverAt(path, head), y = tip.y + top;
      if (any && head > 0) {
        if (y < H + 120) line.lineTo(tip.x, y);
        g.lineJoin = g.lineCap = "round";
        g.strokeStyle = GOLD; g.lineWidth = width + 7; g.stroke(line);
        g.strokeStyle = DEEP; g.lineWidth = width + 3.5; g.stroke(line);
        const drift = still ? 0 : (now / 90) % (2 * r);
        pattern!.setTransform(new DOMMatrix().translate(drift, top % r + Math.sin(now / 1400) * (still ? 0 : 1.5)).scale(1 / dpr));
        g.strokeStyle = pattern!; g.lineWidth = width; g.stroke(line);
      }
      if (boat) {
        const show = head > 0 && y > -120 && y < H + 120;
        boat.style.visibility = show ? "visible" : "hidden";
        if (show) {
          if (tip.dir) face = tip.dir;
          const x = Math.min(W - boatW * 0.62, Math.max(boatW * 0.62, tip.x)), bob = still ? 0 : Math.sin(now / 620) * 2.2, tilt = still ? 0 : Math.sin(now / 900) * 2;
          boat.style.transform = `translate(${x - boatW * 0.68}px,${y + bob - boatW * 0.58}px) scaleX(${-face}) rotate(${tilt}deg)`;
        }
      }
    };
    // น้ำไหลเบา ๆ ราว 24 ภาพ/วินาที · แท็บที่ซ่อนอยู่เบราว์เซอร์หยุดให้เอง
    const tick = (now: number) => { raf = requestAnimationFrame(tick); if (now - last < 40) return; last = now; draw(now); };
    const once = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
    const replan = () => { plan(); if (still) once(); };
    measure.current = replan;
    size();
    const ro = new ResizeObserver(replan), onSize = () => { size(); if (still) once(); };
    ro.observe(box); window.addEventListener("resize", onSize);
    if (still) { once(); window.addEventListener("scroll", once, { passive: true, capture: true }); } else raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("resize", onSize); window.removeEventListener("scroll", once, { capture: true }); measure.current = () => {}; };
  }, [area, elephant]);
  useEffect(() => { measure.current(); }, [version]);
  return <><canvas ref={ref} className="cg-river" aria-hidden="true" />{elephant && <canvas ref={boatRef} className="cg-boat" aria-hidden="true" />}</>;
}
