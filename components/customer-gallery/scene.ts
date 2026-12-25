// ============================================================
// ตัวเล่นฉากเปิด: ดอกประจำยามลอยผ่านหมู่บ้าน ลายเส้นค่อย ๆ มีสี → ช้าง (หรือป้ายโลโก้ลูกค้า) เข้ามาริมน้ำ
//   โหมด hero = เต็มจอ (มีโหมดชมทั้งผืน ลาก/ล้อเมาส์/ลูกศร) · strip = แถบหัวหน้าอัลบั้ม (ภาพนิ่งที่ขยับเบา ๆ)
//   หยุดวาดเองเมื่อมองไม่เห็น · เครื่องที่ตั้ง "ลดการเคลื่อนไหว" = ภาพนิ่ง
// ============================================================
import { CREAM, DAY_PALETTE, NAVY, ORANGE, BROWN, YELLOW, createKit, paintMural, type Emblem } from "./mural";
import type { GalleryMotion, SpeechKey } from "@/lib/sample-gallery-settings";
import { thaiFlower } from "./photo-scene";
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";

export type ScenePhase = "intro" | "painted" | "ready";
export type SceneOptions = {
  mode: "hero" | "strip";
  /** โลโก้ช้าง good goods — false = ป้ายไม้ใส่โลโก้ลูกค้าแทน */
  elephant: boolean;
  initials: string;
  logoUrl: string | null;
  intro: boolean;
  still: boolean;
  onPhase?: (p: ScenePhase) => void;
  /** ฉาก Good Goods: แบบขยับ · คำพูดของตัวละคร (อ่านสดตามภาษา) · ตอนพระเริ่มสวด (เสียงระฆัง) */
  motion?: GalleryMotion;
  /** ฉากเปิดเล่นกี่วินาทีจนจบ (ไม่ส่ง = จังหวะเดิมที่ออกแบบไว้) */
  introSeconds?: number;
  /** Good Goods: เลื่อนชมวิวเอง วินาทีต่อรอบ (0/ไม่ส่ง = อยู่นิ่ง) */
  panSeconds?: number;
  /** Good Goods: อยู่หน้ากล่องกี่วินาทีแล้วเป็นกลางคืน (0/ไม่ส่ง = กลางวันตลอด) · แจ้งตอนมืด/สว่าง */
  nightAfter?: number;
  onNight?: (dark: boolean) => void;
  say?: (k: SpeechKey) => string;
  onChant?: () => void;
};
export type Scene = { skip: () => void; replay: () => void; setExplore: (on: boolean) => void; /** หยุด/เลื่อนต่อ (กำลังชี้หรือแตะปุ่ม) */ pause?: (on: boolean) => void; /** ภาพนิ่งของจอตอนนี้ ไว้โชว์ทันทีตอนกลับจากอัลบั้ม */ snapshot?: () => HTMLCanvasElement | null; destroy: () => void };

const TAU = Math.PI * 2, WORLD_W = 1000, WORLD_H = 1700, PAN = 6.4, FOCUS_X = 700;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

// ภาพระบายสีใช้ร่วมกันระหว่างฉากเปิดกับแถบหัว (วาดครั้งเดียวต่อ 1 ลาย)
let painted: { key: string; cv: HTMLCanvasElement } | null = null;

export function createScene(host: HTMLElement, opts: SceneOptions): Scene {
  const cv = document.createElement("canvas");
  cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.prepend(cv);
  const c = cv.getContext("2d")!;
  const hero = opts.mode === "hero";
  const elephant = opts.elephant ? { all: new Path2D(GG_ELEPHANT), body: new Path2D(GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("z") + 1)) } : null;
  const emblem: Emblem = elephant ? { kind: "elephant", path: elephant.all } : { kind: "initials", initials: opts.initials };
  const res = window.innerWidth > 900 ? 2 : 1.5;
  const key = `${elephant ? "elephant" : opts.initials}:${res}`;
  if (painted?.key !== key) painted = { key, cv: paintMural(false, res, emblem) };
  const color = painted.cv;
  let ink: HTMLCanvasElement | null = null;
  const K = createKit(c, DAY_PALETTE, false, emblem);

  let logo: HTMLImageElement | null = null;
  if (!elephant && opts.logoUrl) { const im = new Image(); im.onload = () => { logo = im; if (opts.still) draw(performance.now()); }; im.src = opts.logoUrl; }

  let W = 1, H = 1, z = 1, r = 1, vw = 1, vh = 1, x0 = 0, yEnd = 0;
  let mascotW = 400, mascotX = 500, mascotY = 1618;
  let t0 = performance.now(), raf = 0, done = !hero || !opts.intro || opts.still, phase: ScenePhase | null = null, visible = true, lastRipple = 0;
  let explore = false, camX = 0, camY = 0;   // camX/camY = เลื่อนจากมุมปกติ (โหมดชมทั้งผืน)
  let ripples: { x: number; y: number; t: number }[] = [];
  const petals = Array.from({ length: hero ? 22 : 8 }, (_, i) => ({ x: Math.random(), y: Math.random(), v: 16 + Math.random() * 22, a: Math.random() * 6, c: i % 3, k: 0, q: 0 }));
  const flowers = [0, 1, 2].map((k) => thaiFlower(k, 96));
  let seeded = false;
  if (!done) ink = paintMural(true, 1.5, emblem);

  const layout = () => {
    const b = host.getBoundingClientRect();
    W = Math.max(1, host.clientWidth || b.width); H = Math.max(1, host.clientHeight || b.height);
    r = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * r); cv.height = Math.round(H * r);
    const tall = W < H;
    z = hero ? (tall ? H / WORLD_W : W / WORLD_W) : Math.max(W / WORLD_W, 0.62);
    z = Math.max(z, H / WORLD_H);
    vw = W / z; vh = H / z;
    mascotW = hero ? Math.min(400, vw * 0.74) : Math.min(270, vw * 0.45);
    x0 = clamp(FOCUS_X - vw / 2, 0, WORLD_W - vw);
    if (hero) { mascotX = tall ? clamp(x0 + vw / 2 - mascotW * 0.46, x0 + 8, WORLD_W) : 500; mascotY = 1618; yEnd = WORLD_H - vh; }
    else { mascotX = Math.min(640, x0 + vw - mascotW - 50); mascotY = 1628; yEnd = 1640 - vh; }
    if (!seeded) { seeded = true; for (const p of petals) { p.x = x0 + p.x * vw; p.y = yEnd + p.y * vh; } }
    clampCam();
    if (opts.still) draw(performance.now());
  };
  const clampCam = () => { camX = clamp(x0 + camX, 0, WORLD_W - vw) - x0; camY = clamp(yEnd + camY, 0, WORLD_H - vh) - yEnd; };
  const setPhase = (p: ScenePhase) => { if (p !== phase) { phase = p; opts.onPhase?.(p); } };

  const flowerX = (t: number) => x0 + vw / 2 + Math.sin(t * 1.7) * vw * 0.27;
  const introY = (t: number) => { const u = Math.min(1, t / PAN); return yEnd * u * u * (3 - 2 * u); };
  const flowerY = (t: number) => introY(t) + vh * (0.42 + 0.12 * Math.sin(t * 1.1));

  function mascot(t: number, e: number) {
    const u = done ? 1 : clamp((e - 4.6) / 3.2, 0, 1);
    if (u <= 0) return;
    const X = mascotX + (1 - u) * (1 - u) * 620, step = u < 1 ? Math.sin(t * 8) : 0;
    c.fillStyle = "rgba(18,40,60,.28)";
    c.beginPath(); c.ellipse(X + mascotW * 0.52, mascotY + 2, mascotW * 0.4, mascotW * 0.03, 0, 0, TAU); c.fill();
    c.save();
    if (elephant) {
      const s = mascotW / GG_ELEPHANT_W;
      c.translate(X + mascotW / 2, mascotY); c.rotate(step * 0.018 + Math.sin(t * 1.2) * 0.004);
      c.translate(-mascotW / 2, -GG_ELEPHANT_H * s - Math.abs(step) * 5); c.scale(s, s * (1 + Math.sin(t * 1.8) * 0.004));
      c.lineJoin = "round"; c.strokeStyle = CREAM; c.lineWidth = 11; c.stroke(elephant.body);
      c.fillStyle = CREAM; c.fill(elephant.body); c.fillStyle = NAVY; c.fill(elephant.all, "evenodd");
    } else {
      // ป้ายผ้าทอบนเสาไม้ ใส่โลโก้ลูกค้า
      const w = mascotW * 0.72, h = mascotW * 0.46, X1 = X + mascotW * 0.14, top = mascotY - mascotW * 0.62;
      c.fillStyle = BROWN;
      for (const q of [0.08, 0.88]) c.fillRect(X1 + w * q, top - 14, w * 0.04, mascotY - top + 14);
      c.fillStyle = CREAM; c.strokeStyle = NAVY; c.lineWidth = 4; c.beginPath(); c.rect(X1, top, w, h); c.fill(); c.stroke();
      c.setLineDash([7, 5]); c.lineWidth = 1.6; c.strokeRect(X1 + 9, top + 9, w - 18, h - 18); c.setLineDash([]);
      if (logo) {
        const k = Math.min((w - 40) / logo.naturalWidth, (h - 36) / logo.naturalHeight), lw = logo.naturalWidth * k, lh = logo.naturalHeight * k;
        c.drawImage(logo, X1 + (w - lw) / 2, top + (h - lh) / 2, lw, lh);
      } else {
        c.fillStyle = NAVY; c.font = `600 ${h * 0.45}px 'IBM Plex Sans Thai', sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(opts.initials, X1 + w / 2, top + h / 2);
      }
    }
    c.restore();
  }

  function draw(now: number) {
    const t = (now - t0) / 1000, e = done ? 99 : (t * (PAN + 2)) / (opts.introSeconds || PAN + 2);
    const cx = x0 + (done ? camX : 0), cy = done ? yEnd + camY : introY(e);
    c.setTransform(z * r, 0, 0, z * r, -cx * z * r, -cy * z * r);
    c.lineJoin = "round";
    c.save();
    if (ink && e < PAN + 2) {
      c.drawImage(ink, 0, 0, WORLD_W, WORLD_H);
      c.beginPath();
      for (let q = 0; q <= e; q += 0.18) {
        const R = (e - q) * 170 + 14, X = flowerX(q), Y = flowerY(q);
        c.moveTo(X + R, Y);
        for (let i = 1; i <= 40; i++) { const a = (i / 40) * TAU, k = R * (1 + 0.05 * Math.sin(a * 8 + q * 5)); c.lineTo(X + Math.cos(a) * k, Y + Math.sin(a) * k); }
      }
      if (e > PAN + 0.9) c.rect(0, 0, WORLD_W, WORLD_H);
      c.clip();
    }
    c.drawImage(color, 0, 0, WORLD_W, WORLD_H);

    const bob = Math.sin(t * 1.1) * 2.4;
    K.boat(815 + Math.sin(t * 0.16) * 26, 1204 + bob, 0.98, -1, () => {
      K.man(-52, -2, 0.95, { sit: 1, top: YELLOW, sar: NAVY, hat: 1, h1: [22, -22 + bob], h2: [16, -14] });
      K.basket(-6, -4, 1.3, ORANGE); K.basket(28, -5, 1.2, YELLOW);
      K.man(66, -4, 0.9, { sit: 1, top: CREAM, sar: BROWN, f: -1, h1: [18, -22] });
    });
    K.boat(610 + Math.sin(t * 0.13 + 2) * 18, 1300 - bob, 0.86, 1, () => {
      K.man(-50, -2, 1, { sit: 1, girl: 0, top: "#e9d3a8", sar: NAVY, hat: 1, h1: [22, -22 - bob], h2: [14, -14] });
      K.bag(10, 0, 0.8); K.bag(48, -3, 0.7);
    });
    for (let i = 0; i < 6; i++) {
      const d = i % 2 ? 1 : -1, X = ((((i * 197 + t * (9 + i * 2) * d) % 1060) + 1060) % 1060) - 30;
      K.fish(X, 1395 + ((i * 47) % 130) + Math.sin(t + i) * 4, 0.8 + (i % 3) * 0.15, d);
    }
    ripples = ripples.filter((q) => t - q.t < 1.8);
    for (const q of ripples) for (const o of [0, 0.25]) {
      const u = (t - q.t - o) / 1.5;
      if (u > 0 && u < 1) { c.beginPath(); c.ellipse(q.x, q.y, u * 62, u * 24, 0, 0, TAU); c.strokeStyle = `rgba(253,246,230,${1 - u})`; c.lineWidth = 2.4; c.stroke(); }
    }
    if (hero || elephant) mascot(t, e);   // แถบหัวมีป้ายโลโก้ลูกค้าอยู่แล้ว ไม่วาดซ้ำ
    for (const p of petals) {
      p.k *= 0.965; p.q *= 0.965;
      p.x += (8 + Math.sin(t + p.a) * 12 + p.k) * 0.016; p.y += (p.v + p.q) * 0.016;
      if (p.y > cy + vh + 20 || p.y < cy - vh || p.x > cx + vw + 30) { p.y = cy - 10; p.x = cx + Math.random() * vw; }
      if (done || e > 4) { c.save(); c.translate(p.x, p.y); c.rotate(p.a + t * 0.6); c.drawImage(flowers[p.c], -13, -13, 26, 26); c.restore(); }
    }
    c.restore();
    if (!done && e < PAN + 0.8) { c.save(); c.translate(flowerX(e), flowerY(e)); c.rotate(t * 1.6); c.drawImage(flowers[2], -30, -30, 60, 60); c.restore(); }
    if (!done && e >= PAN + 2) { done = true; ink = null; }
    setPhase(done || e > 7.4 ? "ready" : e > 6.6 ? "painted" : "intro");
  }
  const loop = (now: number) => { raf = 0; draw(now); schedule(); };
  const schedule = () => { if (!raf && visible && !opts.still && !document.hidden) raf = requestAnimationFrame(loop); };

  // ── เมาส์/นิ้ว: วงน้ำ · แตะ = ช้างพ่นกลีบดอกไม้ · โหมดชมทั้งผืน = ลาก ──
  const pos = (ev: PointerEvent) => { const b = cv.getBoundingClientRect(); return [x0 + camX + ((ev.clientX - b.left) / b.width) * vw, yEnd + camY + ((ev.clientY - b.top) / b.height) * vh]; };
  const redrawStill = () => { if (opts.still) draw(performance.now()); };
  let drag: { x: number; y: number; id: number } | null = null;
  const onMove = (ev: PointerEvent) => {
    if (drag && drag.id === ev.pointerId) { camX -= (ev.clientX - drag.x) / z; camY -= (ev.clientY - drag.y) / z; drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId }; clampCam(); redrawStill(); return; }
    if (!done) return;
    const [x, y] = pos(ev), n = performance.now();
    if (y > 1110 && y < 1560 && n - lastRipple > 170) { lastRipple = n; ripples.push({ x, y, t: (n - t0) / 1000 }); }
  };
  const onDown = (ev: PointerEvent) => {
    if (explore) { drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId }; try { cv.setPointerCapture(ev.pointerId); } catch { /* นิ้วหลุดไปแล้ว */ } cv.style.cursor = "grabbing"; return; }
    if (!done || !elephant) return;
    petals.forEach((p, i) => { if (i % 2) { p.x = mascotX + 8; p.y = mascotY - mascotW * 0.42; p.k = -260 + Math.random() * 620; p.q = -420 - Math.random() * 380; } });
  };
  const onUp = () => { drag = null; if (explore) cv.style.cursor = "grab"; };
  const onWheel = (ev: WheelEvent) => { if (!explore) return; ev.preventDefault(); camX += ev.deltaX / z; camY += ev.deltaY / z; clampCam(); redrawStill(); };
  const onKey = (ev: KeyboardEvent) => {
    if (!explore) return;
    const d = ({ ArrowUp: [0, -60], ArrowDown: [0, 60], ArrowLeft: [-60, 0], ArrowRight: [60, 0], PageUp: [0, -300], PageDown: [0, 300] } as Record<string, number[]>)[ev.key];
    if (!d) return;
    ev.preventDefault(); camX += d[0]; camY += d[1]; clampCam(); redrawStill();
  };
  cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointerup", onUp); cv.addEventListener("pointercancel", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", schedule);
  const ro = new ResizeObserver(layout); ro.observe(host);
  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; schedule(); }); io.observe(host);

  layout(); draw(performance.now()); schedule();
  return {
    skip() { done = true; ink = null; setPhase("ready"); redrawStill(); },
    replay() { if (opts.still) return; explore = false; camX = camY = 0; ink ??= paintMural(true, 1.5, emblem); done = false; ripples = []; t0 = performance.now(); setPhase("intro"); schedule(); },
    setExplore(on) { explore = on; drag = null; cv.style.touchAction = on ? "none" : ""; cv.style.cursor = on ? "grab" : ""; if (!on) { camX = camY = 0; redrawStill(); } },
    destroy() {
      cancelAnimationFrame(raf); visible = false; ro.disconnect(); io.disconnect();
      window.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", schedule); cv.remove();
    },
  };
}
