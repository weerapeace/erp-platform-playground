"use client";
/**
 * 🧵 ดูงานปักเหมือนของจริง (ชุด A รอบ 2 · R1-R3 · 2026-12-04)
 *   planBitmap = วาดฝีเข็มแบบด้ายจริงลงแคนวาสพื้นใส (ใช้ร่วม: ใบสั่งปัก · บนเสื้อ · บันทึกรูปบนผ้า)
 *   GarmentView (R2) = ลายบนเสื้อโปโล / เสื้อยืด / หมวก ขนาดตามจริง (อกเสื้อ ~52 ซม. · หน้าหมวก ~25 ซม.) เลือกสีผ้า + ตำแหน่ง อกซ้าย / กลางอก
 *   saveFabricShot / ปุ่มบันทึกรูป (R3) = PNG ไว้ส่งลูกค้าดู — ภาพจำลอง ไม่ใช่รูปถ่ายงานจริง
 *   ไม่บันทึกอะไรลงงาน (ดูอย่างเดียว) · ภาพทั้งหมดมาจากแผนฝีเข็มตัวเดียวกับไฟล์ .DST (buildPlan)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { downloadBlob } from "@/lib/image-clipboard";
import { imageFileName } from "@/lib/html-to-png";
import { FABRICS, type EmbPlan, type FabricKind } from "@/lib/embroidery";
import { drawPlan } from "./stitch-preview";
import { drawFabricTexture } from "./fabric-texture";

export type PlanBitmap = { cv: HTMLCanvasElement; x0: number; y0: number; w: number; h: number; pad: number; k: number };

/** ฝีเข็มแบบด้ายจริงบนพื้นใส · k = px ต่อ มม. (ลดเองถ้าภาพใหญ่เกิน maxPx) · pad = ขอบรอบลาย (มม.) */
export function planBitmap(plan: EmbPlan, k = 10, pad = 2, maxPx = 2400, background?: string): PlanBitmap | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of plan.cmds) { if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x; if (c.y < y0) y0 = c.y; if (c.y > y1) y1 = c.y; }
  if (!Number.isFinite(x0)) return null;
  const w = Math.max(0.1, x1 - x0), h = Math.max(0.1, y1 - y0);
  k = Math.max(1, Math.min(k, maxPx / Math.max(w + pad * 2, h + pad * 2)));
  const cv = document.createElement("canvas");
  cv.width = Math.round((w + pad * 2) * k); cv.height = Math.round((h + pad * 2) * k);
  const g = cv.getContext("2d"); if (!g) return null;
  if (background) { g.fillStyle = background; g.fillRect(0, 0, cv.width, cv.height); }
  drawPlan(g, plan, k, (pad - x0) * k, (pad - y0) * k, plan.cmds.length, false, Math.max(1, 0.42 * k), true);
  return { cv, x0, y0, w, h, pad, k };
}

function toPng(cv: HTMLCanvasElement, name: string) {
  cv.toBlob((b) => { if (b) downloadBlob(b, imageFileName(name, "png")); }, "image/png");
}

/** R3: รูปบนผ้าซูมใกล้ (ด้ายนูน + เนื้อผ้า) → PNG */
export function saveFabricShot(plan: EmbPlan, fabric: string, kind: FabricKind, name: string) {
  const pad = 8;
  const bmp = planBitmap(plan, 12, pad, 3600, fabric);
  if (!bmp) return;
  // วาดใหม่บนพื้นที่มีเนื้อผ้า (เนื้อผ้าต้องอยู่ใต้ด้าย)
  const cv = document.createElement("canvas"); cv.width = bmp.cv.width; cv.height = bmp.cv.height;
  const g = cv.getContext("2d"); if (!g) return;
  g.fillStyle = fabric; g.fillRect(0, 0, cv.width, cv.height);
  drawFabricTexture(g, kind, 0, 0, cv.width, cv.height, bmp.k);
  drawPlan(g, plan, bmp.k, (pad - bmp.x0) * bmp.k, (pad - bmp.y0) * bmp.k, plan.cmds.length, false, Math.max(1, 0.42 * bmp.k), true);
  toPng(cv, `${name}_บนผ้า`);
}

// ───────── เสื้อ / หมวก (หน่วย มม. · จุด 0,0 = กลางคอเสื้อด้านบน) ─────────
export type Garment = "polo" | "tee" | "cap";
export type Spot = "left" | "center";
export const GARMENTS: { key: Garment; th: string }[] = [{ key: "polo", th: "โปโล" }, { key: "tee", th: "เสื้อยืด" }, { key: "cap", th: "หมวก" }];

type Shape = { body: string; inner?: string; box: [number, number, number, number]; spots: Record<Spot, { x: number; top?: number; cy?: number }>; maxW: number; maxH: number; label: string };
const SHAPES: Record<Garment, Shape> = {
  tee: {
    body: "M -95 0 C -70 100 70 100 95 0 L 215 30 L 350 175 L 280 245 L 255 215 L 262 730 L -262 730 L -255 215 L -280 245 L -350 175 L -215 30 Z",
    inner: "M -95 0 C -70 100 70 100 95 0 C 60 -10 -60 -10 -95 0 Z",
    box: [-360, -20, 360, 740], spots: { left: { x: 105, cy: 205 }, center: { x: 0, top: 150 } }, maxW: 110, maxH: 110, label: "อกเสื้อกว้าง ~52 ซม.",
  },
  polo: {
    body: "M -80 0 C -50 28 50 28 80 0 L 210 30 L 330 165 L 275 228 L 252 200 L 262 730 L -262 730 L -252 200 L -275 228 L -330 165 L -210 30 Z",
    inner: "M -88 -4 C -50 -20 50 -20 88 -4 L 80 8 C 45 -6 -45 -6 -80 8 Z",
    box: [-340, -30, 340, 740], spots: { left: { x: 110, cy: 215 }, center: { x: 0, top: 230 } }, maxW: 110, maxH: 110, label: "อกเสื้อกว้าง ~52 ซม.",
  },
  cap: {
    body: "M -125 150 C -128 20 -70 -10 0 -10 C 70 -10 128 20 125 150 Q 0 186 -125 150 Z",
    box: [-175, -30, 175, 235], spots: { left: { x: 0, cy: 78 }, center: { x: 0, cy: 78 } }, maxW: 130, maxH: 62, label: "หน้าหมวกกว้าง ~25 ซม.",
  },
};

function shadeRgb(hex: string, t: number): string {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const f = (v: number) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

let noiseTile: HTMLCanvasElement | null = null;
function noise(g: CanvasRenderingContext2D, p: Path2D) {
  if (!noiseTile) {
    noiseTile = document.createElement("canvas"); noiseTile.width = noiseTile.height = 96;
    const ng = noiseTile.getContext("2d")!; let s = 11;
    for (let i = 0; i < 2600; i++) { s = (s * 1664525 + 1013904223) >>> 0; const x = s % 96; s = (s * 1664525 + 1013904223) >>> 0; const y = s % 96; ng.fillStyle = s & 1 ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.05)"; ng.fillRect(x, y, 1, 1); }
  }
  const pat = g.createPattern(noiseTile, "repeat"); if (!pat) return;
  const m = g.getTransform(); pat.setTransform(new DOMMatrix([1 / m.a, 0, 0, 1 / m.d, 0, 0]));
  g.fillStyle = pat; g.fill(p);
}

/** วาดเสื้อ/หมวก + ลาย ลงแคนวาสขนาด W×H (px) · คืนข้อความเตือนถ้าลายใหญ่เกินตำแหน่ง */
export function renderGarment(g: CanvasRenderingContext2D, W: number, H: number, garment: Garment, color: string, spot: Spot, logo: PlanBitmap | null, kind: FabricKind): string | null {
  const sh = SHAPES[garment];
  const [bx0, by0, bx1, by1] = sh.box;
  const k = Math.min(W / (bx1 - bx0), H / (by1 - by0)) * 0.94;
  g.save();
  g.fillStyle = "#eef1f5"; g.fillRect(0, 0, W, H);
  g.translate(W / 2 - ((bx0 + bx1) / 2) * k, H / 2 - ((by0 + by1) / 2) * k);
  g.scale(k, k);
  const body = new Path2D(sh.body);
  if (sh.inner) { g.fillStyle = shadeRgb(color, -0.38); g.fill(new Path2D(sh.inner)); }
  // เงาตกใต้ตัวเสื้อ
  g.save(); g.shadowColor = "rgba(15,23,42,0.22)"; g.shadowBlur = 18 * k; g.shadowOffsetY = 6 * k; g.fillStyle = color; g.fill(body); g.restore();
  // แสงเงาตามรูปทรง + เนื้อผ้า
  g.save(); g.clip(body);
  const gx = g.createLinearGradient(bx0, 0, bx1, 0);
  gx.addColorStop(0, "rgba(0,0,0,0.16)"); gx.addColorStop(0.3, "rgba(255,255,255,0.06)"); gx.addColorStop(0.55, "rgba(0,0,0,0)"); gx.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = gx; g.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
  if (garment === "cap") {
    const gr = g.createRadialGradient(-30, 40, 10, 0, 70, 160); gr.addColorStop(0, "rgba(255,255,255,0.14)"); gr.addColorStop(1, "rgba(0,0,0,0.2)");
    g.fillStyle = gr; g.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
  } else {
    // รอยยับนุ่ม ๆ
    g.strokeStyle = "rgba(0,0,0,0.025)"; g.lineWidth = 40; g.lineCap = "round";
    g.beginPath(); g.moveTo(-200, 420); g.quadraticCurveTo(-120, 560, -170, 700); g.moveTo(170, 380); g.quadraticCurveTo(120, 520, 190, 690); g.stroke();
  }
  drawFabricTexture(g, kind, bx0, by0, bx1 - bx0, by1 - by0, 1);
  noise(g, body);
  g.restore();
  // ตะเข็บ / รายละเอียด
  g.strokeStyle = shadeRgb(color, -0.28);
  const seam = (d: string, dash = false) => { g.save(); if (dash) g.setLineDash([4, 3]); g.lineWidth = dash ? 0.9 : 1.4; g.stroke(new Path2D(d)); g.restore(); };
  if (garment === "tee") {
    g.save(); g.strokeStyle = shadeRgb(color, -0.1); g.lineWidth = 16; g.stroke(new Path2D("M -95 0 C -70 100 70 100 95 0")); g.restore();
    seam("M -88 6 C -64 92 64 92 88 6", true);
    seam("M 215 30 L 255 215"); seam("M -215 30 L -255 215"); seam("M 262 715 L -262 715", true);
    seam("M 330 196 L 270 240", true); seam("M -330 196 L -270 240", true);
  } else if (garment === "polo") {
    seam("M 210 30 L 252 200"); seam("M -210 30 L -252 200"); seam("M 262 715 L -262 715", true);
    g.save(); g.fillStyle = shadeRgb(color, 0.04); g.strokeStyle = shadeRgb(color, -0.3); g.lineWidth = 1.2;
    const pl = new Path2D("M -17 22 L 17 22 L 17 205 L -17 205 Z"); g.fill(pl); g.stroke(pl);
    for (const y of [70, 120, 170]) { g.fillStyle = "#f8fafc"; g.beginPath(); g.arc(0, y, 5.5, 0, Math.PI * 2); g.fill(); g.stroke(); }
    for (const side of [-1, 1]) {
      const fl = new Path2D(`M ${side * 88} -4 Q ${side * 60} 34 ${side * 4} 96 L ${side * 46} 104 Q ${side * 82} 64 ${side * 104} 18 Z`);
      g.save(); g.shadowColor = "rgba(0,0,0,0.25)"; g.shadowBlur = 6 * k; g.shadowOffsetY = 2 * k; g.fillStyle = shadeRgb(color, 0.03); g.fill(fl); g.restore();
      g.stroke(fl);
    }
    g.restore();
  } else {
    seam("M 0 -10 L 0 150", false); seam("M 0 -10 Q -62 30 -88 150", true); seam("M 0 -10 Q 62 30 88 150", true);
    seam("M -116 136 C -60 150 60 150 116 136", true);
    const brim = new Path2D("M -150 142 Q 0 184 150 142 L 160 166 Q 0 236 -160 166 Z");
    g.save(); g.shadowColor = "rgba(15,23,42,0.25)"; g.shadowBlur = 10 * k; g.shadowOffsetY = 4 * k; g.fillStyle = shadeRgb(color, -0.16); g.fill(brim); g.restore(); g.save(); g.strokeStyle = shadeRgb(color, -0.4); g.lineWidth = 1.2; g.stroke(brim); g.restore();
    g.save(); g.clip(brim); const gb = g.createLinearGradient(0, 140, 0, 228); gb.addColorStop(0, "rgba(0,0,0,0.22)"); gb.addColorStop(1, "rgba(255,255,255,0.08)"); g.fillStyle = gb; g.fillRect(-170, 130, 340, 100); noise(g, brim); g.restore();
    seam("M -150 152 Q 0 196 150 152", true); seam("M -154 162 Q 0 222 154 162", true);
    g.fillStyle = shadeRgb(color, -0.15); g.beginPath(); g.arc(0, -9, 7, 0, Math.PI * 2); g.fill();
  }
  // ลายปัก ขนาดจริง
  let warn: string | null = null;
  if (logo) {
    const sp = sh.spots[garment === "cap" ? "center" : spot];
    const cy = sp.cy ?? (sp.top ?? 0) + logo.h / 2;
    const dw = (logo.w + logo.pad * 2), dh = (logo.h + logo.pad * 2);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.save(); g.shadowColor = "rgba(0,0,0,0.18)"; g.shadowBlur = 1.5 * k; g.shadowOffsetY = 0.6 * k;
    g.drawImage(logo.cv, sp.x - dw / 2, cy - dh / 2, dw, dh);
    g.restore();
    const maxW = garment === "cap" ? sh.maxW : spot === "left" ? sh.maxW : 300, maxH = garment === "cap" ? sh.maxH : spot === "left" ? sh.maxH : 300;
    if (logo.w > maxW || logo.h > maxH) warn = `ลาย ${(logo.w / 10).toFixed(1)} × ${(logo.h / 10).toFixed(1)} ซม. ใหญ่เกินที่ปักทั่วไปของ${garment === "cap" ? "หน้าหมวก" : "อกซ้าย"} (ไม่เกิน ${maxW / 10} × ${maxH / 10} ซม.)`;
  }
  // แถบสเกล 10 ซม.
  g.save(); g.strokeStyle = "#475569"; g.fillStyle = "#475569"; g.lineWidth = 1.2 / k * 1.5;
  const sx = bx0 + 8, sy = by1 - 6;
  g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + 100, sy); g.moveTo(sx, sy - 4); g.lineTo(sx, sy + 4); g.moveTo(sx + 100, sy - 4); g.lineTo(sx + 100, sy + 4); g.stroke();
  g.font = `${11 / k}px sans-serif`; g.fillText("10 ซม.", sx + 34, sy - 6 / k * 1.2);
  g.restore();
  g.restore();
  return warn;
}

/** R2 + R3: ลายบนเสื้อ/หมวก ขนาดตามจริง + ปุ่มบันทึกรูป */
export function GarmentView({ plan, fabric, kind, height, name }: { plan: EmbPlan; fabric: string; kind: FabricKind; height: number; name: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [garment, setGarment] = useState<Garment>(kind === "cap" ? "cap" : kind === "polo" ? "polo" : "tee");
  const [color, setColor] = useState(fabric);
  const [spot, setSpot] = useState<Spot>("left");
  const [w, setW] = useState(0);
  const [warn, setWarn] = useState<string | null>(null);
  useEffect(() => { setColor(fabric); }, [fabric]);
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const logo = useMemo(() => planBitmap(plan, 10), [plan]);
  useEffect(() => {
    const cv = cvRef.current; if (!cv || w < 10) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr); cv.height = Math.round(height * dpr);
    cv.style.width = `${w}px`; cv.style.height = `${height}px`;
    const g = cv.getContext("2d"); if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    setWarn(renderGarment(g, w, height, garment, color, spot, logo, kind));
  }, [w, height, garment, color, spot, logo, kind]);
  const save = () => {
    const cv = document.createElement("canvas"); cv.width = 1600; cv.height = 1600;
    const g = cv.getContext("2d"); if (!g) return;
    const big = planBitmap(plan, 14) ?? logo;
    renderGarment(g, 1600, 1600, garment, color, spot, big, kind);
    toPng(cv, `${name}_บน${GARMENTS.find((x) => x.key === garment)?.th ?? ""}`);
  };
  const chip = (on: boolean) => `rounded-lg border px-2.5 py-1 text-xs ${on ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {GARMENTS.map((x) => <button key={x.key} type="button" onClick={() => setGarment(x.key)} className={chip(garment === x.key)}>{x.th}</button>)}
        {garment !== "cap" && (<>
          <span className="mx-1 h-4 w-px bg-slate-200" />
          <button type="button" onClick={() => setSpot("left")} className={chip(spot === "left")}>อกซ้าย</button>
          <button type="button" onClick={() => setSpot("center")} className={chip(spot === "center")}>กลางอก</button>
        </>)}
        <button type="button" onClick={save} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50"><Icon name="download" /> บันทึกรูป</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        สีผ้า:
        {FABRICS.map((fb) => (
          <button key={fb.hex} type="button" title={fb.th} aria-label={`ผ้าสี${fb.th}`} onClick={() => setColor(fb.hex)}
            className={`h-6 w-6 rounded-full border ${color === fb.hex ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: fb.hex }} />
        ))}
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-slate-200" aria-label="สีผ้าอื่น" />
        <span className="ml-auto">ลาย {(plan.width / 10).toFixed(1)} × {(plan.height / 10).toFixed(1)} ซม. · {SHAPES[garment].label}</span>
      </div>
      <div ref={wrapRef} className="relative w-full min-w-0 overflow-hidden rounded-xl border border-slate-200" style={{ height }}>
        <canvas ref={cvRef} className="absolute left-0 top-0 block" />
      </div>
      {warn && <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"><Icon name="warning" /> {warn}</div>}
      <p className="text-[11px] text-slate-400">ภาพจำลองจากฝีเข็มที่ระบบคำนวณ (ตัวเดียวกับไฟล์ .DST) ไว้ดู/ส่งลูกค้า · สีผ้าตรงนี้ใช้ดูอย่างเดียว ไม่บันทึกลงงาน</p>
    </div>
  );
}
