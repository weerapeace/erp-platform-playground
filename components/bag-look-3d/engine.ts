/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * 👜 เครื่องวาดกระเป๋ากล่องซิปรอบแบบพรีเมียม (three.js r128 ล้วน ไม่มี React) — ตัวแสดง = ./stage
 *   หน่วย ซม. · แกน y ขึ้น · หน้ากระเป๋าหัน +z · กลางตัวกระเป๋าอยู่ที่ (0,0,0) ของกลุ่ม bag
 *   รูปทรงคิดจากขนาดของแม่แบบ (lib/bag-kits ทรง zipbox) — ช่วงซิป/บานพับตรงกับชิ้นแพทเทิร์น
 *   ท่าเปิด: up = ฝาหน้ายกขึ้น (บานพับขอบบน) · ไม่ up = พับหน้าลง (บานพับก้น)
 */
import type { Three } from "@/lib/three-loader";
import { ZIPBOX_FRONT, ZIPBOX_RIM } from "@/lib/bag-kits";
import { FINISH_HEX, partOf, type BagLook, type Finish, type LookPart, type Mood, type Pull } from "@/lib/bag-look";
import { surfaceOf } from "@/components/fabric-lay/surface-tex";

export type BagDims = { W: number; H: number; D: number; r: number; handLen: number; handW: number };
export type BagView = "iso" | "front" | "back" | "top" | "inside";
export type PickPart = "body" | "hand" | "zip" | "pull" | "lining" | "tag";
export type BagEngine = {
  set: (d: BagDims, look: BagLook, open: number, up: boolean) => void;
  person: (on: boolean) => void; view: (v: BagView) => void; orbit: (dx: number, dy: number) => void; zoom: (k: number) => void;
  resize: () => void; pick: (x: number, y: number) => PickPart | null; shot: (v: BagView, size: number) => HTMLCanvasElement; dispose: () => void;
};
type P2 = [number, number]; type P3 = [number, number, number]; type Fold = (x: number, y: number, z: number) => P3; type Keep = (p: P2) => boolean;
type Walk = [any, any, any];   // จุด · ทิศตามแนว · ทิศออกนอก

const PI = Math.PI, clamp01 = (t: number) => Math.max(0, Math.min(1, t)), ease = (t: number) => t * t * (3 - 2 * t);
const still: Fold = (x, y, z) => [x, y, z];
const VIEW: Record<BagView, [number, number]> = { iso: [0.5, 0.2], front: [0, 0.05], back: [PI, 0.08], top: [0.45, 0.8], inside: [0.25, 0.55] };
/** พื้นหลัง · สีไฟ · แรงไฟหลัก · แสงรอบ · แผงไฟสะท้อน [x,y,z,ขนาด,แรง,ขาว] · แสงฉาก */
const MOOD: Record<Mood, { bg: string; sun: string; key: number; hemi: number; box: number[][]; env: number }> = {
  studio: { bg: "#f4f2f0", sun: "#ffffff", key: 0.62, hemi: 0.27, box: [[60, 50, 40, 50, 4, 1], [-70, 30, 20, 40, 1.9, 1], [0, 80, 0, 60, 2.4, 1], [45, 12, 80, 46, 1.2, 1]], env: 0.28 },
  soft: { bg: "#faf3f1", sun: "#fff8f4", key: 0.34, hemi: 0.27, box: [[0, 90, 0, 150, 1.9, 1], [80, 20, 30, 80, 1.1, 1], [-80, 20, 30, 80, 1.1, 1], [45, 12, 80, 46, 1, 1]], env: 0.3 },
  sun: { bg: "#f6e6d2", sun: "#ffd9a3", key: 1, hemi: 0.14, box: [[80, 30, 40, 34, 5.6, 0], [-60, 40, -20, 60, 0.9, 1], [45, 12, 80, 46, 1.2, 0]], env: 0.22 },
  dark: { bg: "#231d20", sun: "#ffeef0", key: 0.8, hemi: 0.1, box: [[75, 35, 10, 22, 6.4, 1], [-75, 35, 10, 16, 5.6, 1], [0, 85, -20, 40, 1.6, 1], [45, 12, 80, 30, 1.2, 1]], env: 0.16 },
};
const TOOTH = { plastic: { gap: 0.3, w: 0.17, d: 0.3, h: 0.2 }, metal: { gap: 0.24, w: 0.12, d: 0.3, h: 0.17 }, coil: { gap: 0.17, w: 0.09, d: 0.2, h: 0.13 } };

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!, w, h); return c;
}
const fill = (g: CanvasRenderingContext2D, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };
function fuzz(g: CanvasRenderingContext2D, w: number, h: number, n: number) {
  for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h; g.strokeStyle = Math.random() < 0.5 ? "rgba(255,255,255,.28)" : "rgba(120,95,75,.10)"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 8 - 4, y + Math.random() * 8); g.stroke(); }
}
/** ลายผ้าซับตัวอย่าง (วาดเอง ไม่มีไฟล์รูป) */
export function liningCanvas(kind: string): HTMLCanvasElement {
  if (kind === "satin") return canvas(8, 8, (g, w, h) => fill(g, w, h, "#e9c3c8"));
  if (kind === "fur") return canvas(512, 384, (g, w, h) => { fill(g, w, h, "#f3efe8"); fuzz(g, w, h, 9000); });
  if (kind === "gingham") return canvas(512, 384, (g, w, h) => {
    fill(g, w, h, "#fff6f3"); g.fillStyle = "rgba(205,60,85,.42)";
    for (let i = 0; i < w; i += 64) g.fillRect(i, 0, 32, h);
    for (let i = 0; i < h; i += 64) g.fillRect(0, i, w, 32);
    fuzz(g, w, h, 4000);
  });
  return canvas(1024, 768, (g, w, h) => {
    const oval = (x: number, y: number, a: number, b: number, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); };
    fill(g, w, h, "#f4efe6"); g.strokeStyle = "#cdb291"; g.lineWidth = 20; g.beginPath(); for (let i = 0; i < 9; i++) g.lineTo(i * 128, i % 2 ? 170 : 80); g.stroke();
    g.fillStyle = "#f8e6c4"; g.fillRect(0, 250, w, 210); g.fillStyle = "#6d4a3a";
    for (const y of [232, 470]) for (let x = 16; x < w; x += 32) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = (k * PI) / 5, r = k % 2 ? 8 : 18; g.lineTo(x + r * Math.sin(a), y + r * Math.cos(a)); } g.fill(); }
    for (let i = 0; i < 4; i++) {
      const x = 128 + i * 256, y = 360;
      if (i % 2 === 0) { g.fillStyle = "#cf3a40"; oval(x - 20, y + 8, 34, 42); g.fill(); oval(x + 20, y + 8, 34, 42); g.fill(); g.strokeStyle = "#5d4031"; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y - 26); g.lineTo(x + 14, y - 64); g.stroke(); g.fillStyle = "#8db78c"; oval(x - 26, y - 54, 30, 13, -0.35); g.fill(); }
      else { g.strokeStyle = "#c4303f"; g.lineWidth = 11; oval(x - 32, y - 12, 28, 17, 0.35); g.stroke(); oval(x + 32, y - 12, 28, 17, -0.35); g.stroke(); g.beginPath(); g.moveTo(x - 38, y + 52); g.lineTo(x, y - 4); g.lineTo(x + 38, y + 52); g.stroke(); }
    }
    g.strokeStyle = "#7c5a49"; g.lineWidth = 6;
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) { const x = 56 + i * 114, y = 570 + (i % 2) * 90, a = (k * PI) / 3, c = 24 * Math.cos(a), s = 24 * Math.sin(a); g.beginPath(); g.moveTo(x - c, y - s); g.lineTo(x + c, y + s); g.stroke(); }
    fuzz(g, w, h, 14000);
  });
}
function tagCanvas(kind: string, text: string, logo: HTMLImageElement | null) {
  return canvas(512, 340, (g, w, h) => {
    if (kind !== "emb") fill(g, w, h, kind === "cloth" ? "#f3a9bb" : "#ffffff");
    if (logo) { const k = Math.min((w - 60) / logo.naturalWidth, (h - 60) / logo.naturalHeight); g.drawImage(logo, (w - logo.naturalWidth * k) / 2, (h - logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k); return; }
    const words = text.trim().split(/\s+/), lines = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [text.trim()];
    g.fillStyle = kind === "cloth" ? "#b5283f" : kind === "metal" ? "#6b5a40" : "rgba(40,0,8,.55)"; g.textAlign = "center"; g.textBaseline = "middle";
    let px = 112; const font = () => { g.font = `italic bold ${px}px Georgia, serif`; }; font();
    while (px > 30 && Math.max(...lines.map((l) => g.measureText(l).width)) > w - 50) { px -= 4; font(); }
    lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * px));
  });
}

/** @param image โหลดรูปจากรหัสไฟล์ (คืน null ระหว่างโหลด แล้วเรียก onImage เมื่อพร้อม) */
export function createBagEngine(T: Three, el: HTMLCanvasElement, image: (key: string) => HTMLImageElement | null): BagEngine {
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), lin = (h: string) => new T.Color(h).convertSRGBToLinear();
  const rd = new T.WebGLRenderer({ canvas: el, antialias: true, alpha: true, preserveDrawingBuffer: true });
  rd.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); rd.outputEncoding = T.sRGBEncoding; rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, 1, 2000), hemi = new T.HemisphereLight(0xffffff, 0xcfc4bd, 0.4), sun = new T.DirectionalLight(0xffffff, 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.12; scene.add(hemi, sun, sun.target);
  const ground = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-PI / 2), new T.ShadowMaterial({ opacity: 0.2 })); ground.receiveShadow = true; scene.add(ground);
  const tex = (c: HTMLCanvasElement | HTMLImageElement, rgb: boolean) => { const t = new T.Texture(c); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; if (rgb) t.encoding = T.sRGBEncoding; t.anisotropy = 8; return t; };
  const contact = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: tex(canvas(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, "rgba(30,10,12,.75)"); r.addColorStop(0.55, "rgba(30,10,12,.32)"); r.addColorStop(1, "rgba(30,10,12,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }), true) })); contact.position.y = 0.05;
  // แท่นหมุน: หมุนของ ไม่หมุนกล้อง → ไฟส่องด้านที่กำลังดูเสมอ (ด้านหลังไม่มืด)
  const table = new T.Group(), bag = new T.Group(), person = new T.Group(); scene.add(table); table.add(bag, person, contact); person.visible = false;

  // ── ลายที่ใช้ซ้ำ (ผิว / ซับ / ป้าย) — เก็บไว้ ไม่สร้างใหม่ทุกครั้งที่เลื่อนแถบ
  const texCache = new Map<string, any>();
  const cached = (k: string, make: () => any) => { let t = texCache.get(k); if (!t) { if (texCache.size > 40) { texCache.forEach((x) => x.dispose()); texCache.clear(); } t = make(); texCache.set(k, t); } return t; };

  // ── แสง + เงาสะท้อน
  const pmrem = new T.PMREMGenerator(rd); let envRT: any = null, envKey = "";
  function lights(l: BagLook["light"]) {
    const m = MOOD[l.mood], a = (l.dir * PI) / 180 - 0.6, key = `${l.mood}${l.dir}`;
    if (key !== envKey) {
      envKey = key; const s = new T.Scene(); s.background = new T.Color(m.env, m.env, m.env); const junk: any[] = [];
      for (const [x, y, z, size, p, white] of m.box) {
        const o = new T.Mesh(new T.PlaneGeometry(size, size * 1.3), new T.MeshBasicMaterial({ color: new T.Color(p, p * (white ? 1 : 0.8), p * (white ? 1 : 0.55)), side: 2 }));
        o.position.set(x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)); o.lookAt(0, 0, 0); s.add(o); junk.push(o);
      }
      const floor = new T.Mesh(new T.PlaneGeometry(400, 400).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: lin(m.bg).multiplyScalar(0.28) })); floor.position.y = -60; s.add(floor); junk.push(floor);
      const old = envRT; envRT = pmrem.fromScene(s, 0.02, 1, 1000); scene.environment = envRT.texture; old?.dispose(); junk.forEach((o) => { o.geometry.dispose(); o.material.dispose(); });
    }
    sun.color = lin(m.sun); sun.intensity = (m.key * l.power) / 100; hemi.intensity = (m.hemi * l.power) / 100;
    ground.material.opacity = ((l.mood === "dark" ? 0.75 : 0.38) * l.shadow) / 100; contact.material.opacity = Math.min(1, l.shadow / 75); sun.shadow.radius = l.mood === "sun" ? 2 : 7;
  }

  // ── หุ่นยืน 162 ซม. (วาดเอง — ไม่ใช้โมเดลที่ติดเงื่อนไขห้ามใช้เชิงการค้า)
  function buildPerson() {
    if (person.children.length) return;
    const skin = new T.MeshStandardMaterial({ color: lin("#d9d2ca"), roughness: 0.75 });
    const add = (g: any, x: number, y: number, z: number, s?: P3) => { const m = new T.Mesh(g, skin); m.position.set(x, y, z); if (s) m.scale.set(...s); m.castShadow = true; person.add(m); return m; };
    const ball = (r: number, x: number, y: number, z: number, s?: P3) => add(new T.SphereGeometry(r, 24, 16), x, y, z, s);
    const limb = (p: any, q: any, a: number, b: number) => { const d = q.clone().sub(p), m = add(new T.CylinderGeometry(b, a, d.length(), 24), 0, 0, 0); m.position.copy(p.clone().add(q).multiplyScalar(0.5)); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); ball(a, p.x, p.y, p.z); ball(b, q.x, q.y, q.z); };
    ball(9.5, 0, 153, 1, [0.82, 1.18, 0.95]); limb(V(0, 134, 0), V(0, 146, 0), 5, 4.4);
    add(new T.LatheGeometry([[0, 74], [10, 75], [15.5, 80], [17, 87], [15, 97], [11.6, 107], [13.5, 117], [15.5, 126], [15, 132], [9, 136.5], [4, 138]].map((p) => new T.Vector2(p[0], p[1])), 40), 0, 0, 0, [1, 1, 0.62]);
    for (const s of [1, -1]) {
      limb(V(8 * s, 82, 0), V(8 * s, 46, 0), 8, 5); limb(V(8 * s, 46, 0), V(8 * s, 8, -1), 5, 3); ball(4, 8 * s, 3.4, 4, [0.9, 0.8, 2.3]);
      limb(V(16.5 * s, 129, 0), V(21 * s, 103, -1), 4.2, 3.1); limb(V(21 * s, 103, -1), V(25.5 * s, 79, 1), 3.1, 2.1); ball(3.4, 26.5 * s, 73.5, 1.5, [0.62, 1.35, 0.95]);
    }
  }

  // ── รูปทรง
  const geo = (p: number[], u: number[], x: number[]) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); g.setIndex(x); g.computeVertexNormals(); return g; };
  /** เส้นรอบมุมมน 176 จุด ทวนเข็ม เริ่มกลางก้น — กลางขอบบน = จุดที่ 88 */
  function outline(w: number, h: number, r: number): P2[] {
    const a = w / 2, b = h / 2, o: P2[] = [];
    const line = (x: number, y: number, X: number, Y: number, n: number) => { for (let i = 0; i < n; i++) o.push([x + ((X - x) * i) / n, y + ((Y - y) * i) / n]); };
    const arc = (x: number, y: number, s: number) => { for (let i = 0; i < 12; i++) { const t = s + ((PI / 2) * i) / 12; o.push([x + r * Math.cos(t), y + r * Math.sin(t)]); } };
    line(0, -b, a - r, -b, 20); arc(a - r, -b + r, -PI / 2); line(a, -b + r, a, b - r, 24); arc(a - r, b - r, 0); line(a - r, b, -a + r, b, 40); arc(-a + r, b - r, PI / 2); line(-a, b - r, -a, -b + r, 24); arc(-a + r, -b + r, PI); line(-a + r, -b, 0, -b, 20);
    return o;
  }
  function ribbon(A: P2[], za: number, B: P2[], zb: number, f: Fold, keep: Keep | null, su = 1, sv = 1) {
    const p: number[] = [], u: number[] = [], x: number[] = [], n = A.length, across = Math.max(Math.abs(zb - za), Math.hypot(A[0][0] - B[0][0], A[0][1] - B[0][1])) / sv; let s = 0;
    for (let i = 0; i <= n; i++) {
      const a = A[i % n], b = B[i % n]; if (i) s += Math.hypot(a[0] - A[i - 1][0], a[1] - A[i - 1][1]);
      p.push(...f(a[0], a[1], za), ...f(b[0], b[1], zb)); u.push(s / su, 0, s / su, across);
      if (i < n && (!keep || (keep(a) && keep(A[(i + 1) % n])))) { const q = i * 2; x.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    return geo(p, u, x);
  }
  function plate(w: number, h: number, r: number, z: number, f: Fold, su = 1, sv = 1) {
    const p: number[] = [], u: number[] = [], x: number[] = [], m = 48, c = 14;
    for (let j = 0; j <= m; j++) {
      const y = (-h / 2) * Math.cos((PI * j) / m), d = Math.max(0, Math.abs(y) - (h / 2 - r)), e = w / 2 - r + Math.sqrt(Math.max(0, r * r - d * d));
      for (let i = 0; i <= c; i++) { const X = -e + (2 * e * i) / c; p.push(...f(X, y, z)); u.push(X / su + 0.5, y / sv + 0.5); if (i < c && j < m) { const a = j * (c + 1) + i; x.push(a, a + 1, a + c + 1, a + 1, a + c + 2, a + c + 1); } }
    }
    return geo(p, u, x);
  }
  /** จุดเรียงระยะเท่ากันตามเส้นรอบ (ฟันซิป / ฝีเข็ม) */
  function along(A: P2[], z: number, f: Fold, keep: Keep, gap: number, off: number): Walk[] {
    const out: Walk[] = []; let acc = 0;
    for (let i = 0; i < A.length; i++) {
      const a = A[i], b = A[(i + 1) % A.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l || !keep(a) || !keep(b)) continue;
      const tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l;
      for (; acc < l; acc += gap) { const x = a[0] + tx * acc, y = a[1] + ty * acc, p = V(...f(x + ty * off, y - tx * off, z)); out.push([p, V(...f(x + tx * 0.1 + ty * off, y + ty * 0.1 - tx * off, z)).sub(p), V(...f(x + ty * (off + 0.1), y - tx * (off + 0.1), z)).sub(p)]); }
      acc -= l;
    }
    return out;
  }
  function pullShape(k: Pull) {
    const s = new T.Shape(), h = new T.Path();
    if (k === "flower" || k === "ring") { for (let i = 0; i <= 60; i++) { const t = (i / 30) * PI, q = k === "ring" ? 0.8 : 0.72 + 0.17 * Math.cos(5 * t); if (i) s.lineTo(q * Math.sin(t), q * Math.cos(t)); else s.moveTo(q * Math.sin(t), q * Math.cos(t)); } h.absarc(0, 0, k === "ring" ? 0.55 : 0.27, 0, 7, true); }
    else if (k === "heart") { s.moveTo(0, -0.85); s.bezierCurveTo(-1.35, 0.15, -0.75, 1.05, 0, 0.45); s.bezierCurveTo(0.75, 1.05, 1.35, 0.15, 0, -0.85); h.absarc(0, 0.18, 0.16, 0, 7, true); }
    else { s.moveTo(-0.28, 0.7); s.lineTo(0.28, 0.7); s.lineTo(0.38, -1.3); s.quadraticCurveTo(0, -1.65, -0.38, -1.3); h.absarc(0, 0.38, 0.14, 0, 7, true); }
    s.holes.push(h); return s;
  }

  let dims: BagDims = { W: 22.5, H: 16.5, D: 7.5, r: 4, handLen: 22, handW: 2 }, open = 0, up = true, riseH = 7;
  function build(d: BagDims, look: BagLook) {
    for (const o of [...bag.children]) { bag.remove(o); o.traverse((m: any) => { m.geometry?.dispose(); m.material?.dispose(); }); }
    const { W, H, D } = d, r = Math.max(0.6, Math.min(d.r, W / 2 - 1, H / 2 - 1)), zf = D / 2, zs = zf - Math.min(ZIPBOX_FRONT, D * 0.45), hinge = -H / 2 + r;
    const O = outline(W, H, r), I = outline(W - 0.7, H - 0.7, Math.max(0.3, r - 0.35)), F = outline(W - 2 * ZIPBOX_RIM, H - 2 * ZIPBOX_RIM, Math.max(0.3, r - ZIPBOX_RIM));
    const run = clamp01(open / 0.55), go = ease(clamp01((open - 0.3) / 0.7));
    // ฝาหน้า: ยกขึ้นรอบขอบบน หรือพับลงโดยค่อย ๆ โค้งจากก้น
    const lift: Fold = (x, y, z) => { const c = Math.cos(go * 1.75), s = Math.sin(go * 1.75), Y = y - H / 2, Z = z - zs; return [x, H / 2 + Y * c + Z * s, zs - Y * s + Z * c]; };
    const drop: Fold = (x, y, z) => {
      const t = y - hinge, A = go * 1.75, L = H * 0.3; if (t <= 0 || A < 0.01) return [x, y, z];
      const R = L / A, a = A * Math.min(1, t / L), s = Math.sin(a), c = Math.cos(a), rest = Math.max(0, t - L), d = z - zs;   // โค้งเป็นวงแล้วต่อด้วยเส้นตรง (ความยาวผ้าคงเดิม)
      return [x, hinge + R * s + rest * c - d * s, zs + R * (1 - c) + rest * s + d * c];
    };
    const lid = up ? lift : drop, isZip: Keep = up ? (p) => p[1] < H / 2 - 0.001 : (p) => p[1] > hinge - 0.001;

    const add = (g: any, m: any, part: PickPart, shadow: 0 | 1 | 2 = 1) => { const o = new T.Mesh(g, m); o.castShadow = shadow !== 0; o.receiveShadow = shadow !== 2; o.userData.part = part; bag.add(o); return o; };
    const hide = (which: LookPart) => {
      const q = partOf(look, which), s = surfaceOf(q.tex), rep = s ? 1 / ((s.cm * q.grain) / 100) : 1;
      const layer = (kind: "bump" | "shade") => (s ? cached(`${q.tex}|${kind}|${q.grain}`, () => { const t = tex(s[kind], false); t.repeat.set(rep, rep); return t; }) : null);
      return new T.MeshPhysicalMaterial({ color: lin(q.color), roughness: 1 - (0.88 * q.gloss) / 100, side: 2, ...(s ? { bumpMap: layer("bump"), bumpScale: ((s.height * q.deep) / 50) * (q.grain / 100), map: q.deep > 0 ? layer("shade") : null } : {}), clearcoat: q.gloss > 70 ? (q.gloss - 70) / 30 : 0, clearcoatRoughness: 0.08 });
    };
    const metal = (f: Finish, c: string) => (f === "match" ? new T.MeshStandardMaterial({ color: lin(c), roughness: 0.32 }) : new T.MeshStandardMaterial({ color: lin(FINISH_HEX[f]), metalness: 1, roughness: 0.2, envMapIntensity: 1.6 }));
    const own = look.lining.kind === "own" && look.lining.key ? image(look.lining.key) : null, cm = look.lining.cm;
    const liningTex = own ? cached(`own|${look.lining.key}`, () => { const k = Math.min(1, 1024 / Math.max(own.naturalWidth, own.naturalHeight)); return tex(canvas(Math.max(1, Math.round(own.naturalWidth * k)), Math.max(1, Math.round(own.naturalHeight * k)), (g, w, h) => g.drawImage(own, 0, 0, w, h)), true); }) : cached(`lin|${look.lining.kind}`, () => tex(liningCanvas(look.lining.kind), true));
    const cmH = own ? (cm * own.naturalHeight) / own.naturalWidth : cm * 0.75;
    const cloth = () => new T.MeshStandardMaterial({ map: liningTex, roughness: look.lining.kind === "satin" ? 0.3 : 1, side: 2, envMapIntensity: 0.7 });
    const fur = () => new T.MeshStandardMaterial({ map: cached("lin|fur", () => tex(liningCanvas("fur"), true)), roughness: 1, side: 2, envMapIntensity: 0.7 });
    const tape = () => new T.MeshStandardMaterial({ color: lin(look.zip.tape), roughness: 0.8, side: 2 });
    const spread = (g: any, m: any, pts: Walk[], part: PickPart) => {
      const k = new T.InstancedMesh(g, m, pts.length), mt = new T.Matrix4();
      pts.forEach((q, i) => { const X = q[1].clone().normalize(), Y = q[2].clone().addScaledVector(X, -q[2].dot(X)).normalize(); k.setMatrixAt(i, mt.makeBasis(X, Y, V().crossVectors(X, Y)).setPosition(q[0])); });
      k.castShadow = false; k.receiveShadow = true; k.userData.part = part; bag.add(k);
    };
    const stitch = () => new T.BoxGeometry(0.32, 0.07, 0.07), thread = () => new T.MeshStandardMaterial({ color: lin(look.thread), roughness: 0.6 });

    // ตัว + แถบข้าง (ช่วงซิป = ผ้าซิป · ช่วงบานพับ = หนังต่อกัน)
    const touchesHinge: Keep = (p) => { const i = O.indexOf(p), n = O.length; return !isZip(p) || !isZip(O[(i + 1) % n]) || !isZip(O[(i + n - 1) % n]); };
    const band = (a: number, b: number, f: Fold) => { add(ribbon(O, a, O, b, f, isZip), tape(), "zip"); add(ribbon(O, a, O, b, f, touchesHinge), hide("side"), "body"); };
    const tw = Math.min(0.7, (zf - zs) * 0.6);
    add(ribbon(O, -zf, O, zs - tw, still, null), hide("side"), "body"); band(zs - tw, zs, still); band(zs, zs + tw, lid); add(ribbon(O, zs + tw, O, zf, lid, null), hide("side"), "body");
    add(plate(W, H, r, -zf, still), hide("body"), "body");
    add(ribbon(I, -zf + 0.3, I, zs, still, null, cm, cmH), cloth(), "lining", 2); add(plate(W - 0.7, H - 0.7, Math.max(0.3, r - 0.35), -zf + 0.3, still, cm, cmH), cloth(), "lining", 2);
    const pipe = (z: number, f: Fold, rad: number) => add(new T.TubeGeometry(new T.CatmullRomCurve3(O.filter((_, i) => i % 2 === 0).map((p) => V(...f(p[0], p[1], z))), true), 240, rad, 10, true), hide("pipe"), "body");
    pipe(zf, lid, 0.36); pipe(-zf, still, 0.24);
    if (look.front === "clear") {
      add(ribbon(O, zf - 0.02, F, zf + 0.02, lid, null, 24, 18), fur(), "lining", 2);
      const g = add(plate(W - 0.3, H - 0.3, r, zf + 0.14, lid), new T.MeshPhysicalMaterial({ color: "#fff", transparent: true, opacity: 0.1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false }), "lining", 0); g.renderOrder = 3;
    } else { add(plate(W, H, r, zf, lid), hide("body"), "body"); add(plate(W - 0.7, H - 0.7, Math.max(0.3, r - 0.35), zf - 0.2, lid, cm, cmH), cloth(), "lining", 2); }
    // ฟันซิป + ฝีเข็ม
    const th = TOOTH[look.zip.teeth], toothG = () => (look.zip.teeth === "coil" ? new T.SphereGeometry(0.1, 8, 6) : new T.BoxGeometry(th.w, th.h, th.d));
    spread(toothG(), metal(look.zip.finish, look.zip.tape), along(O, zs - 0.09, still, isZip, th.gap, 0.07), "zip"); spread(toothG(), metal(look.zip.finish, look.zip.tape), along(O, zs + 0.09, lid, isZip, th.gap, 0.07), "zip");
    spread(stitch(), thread(), along(O, zs - tw - 0.25, still, isZip, 0.52, 0.02), "body");

    // หูหิ้ว: โค้งให้ยาวเท่าค่าในแม่แบบ
    const a = Math.min(W * 0.33, W / 2 - 1.5), z0 = -Math.min(1, D * 0.12), flat = look.hand === "flat", base = H / 2 + (flat ? 0 : 0.7);
    const curveAt = (hh: number) => new T.CatmullRomCurve3(([[-a, 0.35], [-a * 0.72, hh * 0.42], [-a * 0.38, hh * 0.86], [0, hh], [a * 0.38, hh * 0.86], [a * 0.72, hh * 0.42], [a, 0.35]] as P2[]).map((p) => V(p[0], p[1] + base, z0)));
    let lo = 1.5, hi = 60; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (curveAt(m).getLength() < d.handLen) lo = m; else hi = m; }
    riseH = lo; const curve = curveAt(lo), len = curve.getLength(), side = V(0, 0, 1);
    if (flat) {
      const p: number[] = [], u: number[] = [], x: number[] = [], n = 90, w = d.handW / 2, t2 = 0.18;
      for (let i = 0; i <= n; i++) {
        const c = curve.getPointAt(i / n), nn = V().crossVectors(side, curve.getTangentAt(i / n)).normalize();
        ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as P2[]).forEach((k) => { const v = c.clone().addScaledVector(nn, t2 * k[0]).addScaledVector(side, w * k[1]); p.push(v.x, v.y, v.z); u.push((i / n) * len, k[1] * w + k[0]); });
        if (i < n) for (let k = 0; k < 4; k++) { const b = i * 4, q = (k + 1) % 4; x.push(b + k, b + q, b + 4 + k, b + q, b + 4 + q, b + 4 + k); }
      }
      const g0 = geo(p, u, x), g = g0.toNonIndexed(); g0.dispose(); g.computeVertexNormals(); add(g, hide("hand"), "hand");
      const m = Math.floor(len / 0.52), st: Walk[] = [];
      for (let i = 1; i < m; i++) { const c = curve.getPointAt(i / m), t = curve.getTangentAt(i / m), nn = V().crossVectors(side, t).normalize(); for (const s of [-1, 1]) st.push([c.clone().addScaledVector(nn, t2).addScaledVector(side, s * (w - 0.25)), t, nn]); }
      spread(stitch(), thread(), st, "hand");
      for (const s of [-1, 1]) {
        const foot = add(new T.BoxGeometry(2.6, 0.24, d.handW), hide("hand"), "hand"); foot.position.set(s * (a + 0.7), H / 2 + 0.2, z0);
        if (look.metal !== "match") { const k = add(new T.SphereGeometry(0.34, 20, 12), metal(look.metal, look.zip.tape), "hand"); k.position.set(s * (a + 1), H / 2 + 0.36, z0); k.scale.y = 0.5; }
      }
    } else {
      const hm = () => metal(look.metal === "match" ? "gold" : look.metal, look.zip.tape);
      if (look.hand === "roll") add(new T.TubeGeometry(curve, 120, 0.5, 18, false), hide("hand"), "hand");
      else { const n = Math.round(len / 0.78), g = new T.TorusGeometry(0.42, 0.13, 10, 22), m = hm(); for (let i = 0; i <= n; i++) { const k = add(g, m, "hand"); k.position.copy(curve.getPointAt(i / n)); k.scale.set(1.25, 0.85, 1); k.quaternion.setFromUnitVectors(V(1, 0, 0), curve.getTangentAt(i / n)); k.rotateX(i % 2 ? PI / 2 : 0); } }
      for (const s of [-1, 1]) { const k = add(new T.TorusGeometry(0.75, 0.15, 12, 30), hm(), "hand"); k.position.set(s * a, H / 2 + 0.75, z0); k.rotation.y = PI / 2; const b = add(new T.BoxGeometry(2.2, 0.25, 1.5), hide("hand"), "hand"); b.position.set(s * a, H / 2 + 0.15, z0); }
    }

    // หัวซิป 2 ตัว วิ่งแยกกันไปสุดช่วงซิป
    const n = O.length, end = up ? 5 : O.findIndex((p) => p[1] >= hinge - 0.001);
    for (const s of [-1, 1]) {
      const g = new T.Group(), mt = metal(look.metal, look.zip.tape);
      const put = (ge: any, x: number, y: number, z: number, m: any = mt) => { const b = new T.Mesh(ge, m); b.position.set(x, y, z); b.castShadow = true; b.userData.part = "pull"; g.add(b); return b; };
      put(new T.CylinderGeometry(0.42, 0.55, 1.2, 24).rotateX(PI / 2), 0, 0.2, 0).scale.set(1, 0.45, 1); put(new T.TorusGeometry(0.24, 0.07, 8, 20), 0, 0.42, 0.35).rotation.y = PI / 2; put(new T.BoxGeometry(0.24, 0.12, 1.3), 0, 0.42, 0.9); put(new T.BoxGeometry(0.22, 0.65, 0.12), 0, 0.1, 1.55);
      if (look.pull === "tassel") { const m = hide("hand"); put(new T.SphereGeometry(0.34, 18, 12), 0, -0.45, 1.6); for (let i = 0; i < 14; i++) { const t = (i / 14) * PI * 2, b = put(new T.CylinderGeometry(0.07, 0.09, 2.2, 6), 0.22 * Math.cos(t), -1.75, 1.6 + 0.22 * Math.sin(t), m); b.rotation.z = 0.07 * Math.cos(t); b.rotation.x = -0.07 * Math.sin(t); } }
      else put(new T.ExtrudeGeometry(pullShape(look.pull), { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 24 }), 0, look.pull === "bar" ? -0.75 : -0.85, 1.5);
      const first = up ? (s > 0 ? 68 : 108) : 88, last = s > 0 ? end : n - end, k = first + (last - first) * run, i0 = Math.floor(k), f = k - i0, A = O[(i0 + n) % n], B = O[(i0 + 1 + n) % n];
      let x = A[0] + (B[0] - A[0]) * f; const y = A[1] + (B[1] - A[1]) * f, l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      if (!up && run < 0.12) x = s * Math.max(0.95, Math.abs(x));
      g.position.set(x, y, zs); g.rotation.z = Math.atan2(-(B[0] - A[0]) / l, (B[1] - A[1]) / l) - PI / 2; bag.add(g);
    }

    if (look.tag.kind !== "none") {
      const k = look.tag.kind, img = look.tag.key ? image(look.tag.key) : null, map = cached(`tag|${k}|${look.tag.text}|${img ? look.tag.key : ""}`, () => tex(tagCanvas(k, look.tag.text, img), true));
      const m = k === "metal" ? new T.MeshStandardMaterial({ map, color: lin(FINISH_HEX[look.metal === "match" ? "gold" : look.metal]), metalness: 1, roughness: 0.25, envMapIntensity: 1.6 }) : k === "emb" ? new T.MeshStandardMaterial({ map, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }) : new T.MeshStandardMaterial({ map, roughness: 0.85 });
      const o = add(k === "metal" ? new T.BoxGeometry(4.2, 2.8, 0.16) : new T.PlaneGeometry(4.5, 3), m, "tag", 0); o.rotation.y = PI; o.position.set(0, -H * 0.26, -zf - 0.1);
    }
    contact.scale.set(W * 1.45, 1, D * 2.3); lights(look.light);
  }

  // ── กล้อง
  let theta = VIEW.iso[0], phi = VIEW.iso[1], zoomK = 1;
  function render(w: number, h: number, pr: number) {
    const on = person.visible, { W, H, D } = dims, top = H / 2 + riseH;
    contact.visible = !on;
    if (on) { bag.position.set(27 + Math.max(0, D / 2 - 5), 75 - top, 1); bag.rotation.y = PI / 2; } else { bag.position.set(0, H / 2 + 0.35, 0); bag.rotation.y = 0; }
    rd.setPixelRatio(pr); rd.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    const ty = on ? 84 : (H + riseH) / 2 + (up ? open * 1.5 : 0), tall = on ? 182 : Math.max(H + riseH + 3, (Math.max(W, D) + 5) / cam.aspect, (H + D) * 1.05) * (1 + (up ? open * 0.5 : open * 0.12));
    const dist = (tall / 2 / Math.tan((cam.fov * PI) / 360)) * zoomK * 1.06 + (on ? 0 : D / 2), base = VIEW.iso[0];
    table.rotation.y = base - theta;
    cam.position.set(dist * Math.sin(base) * Math.cos(phi), ty + dist * Math.sin(phi), dist * Math.cos(base) * Math.cos(phi)); cam.lookAt(0, ty, 0);
    const a = (lookNow.light.dir * PI) / 180, S = on ? 110 : Math.max(W, H, D) * 1.6, c = sun.shadow.camera;
    sun.position.set(S * 1.25 * Math.sin(a), ty + S * 1.5, S * 1.25 * Math.cos(a)); sun.target.position.set(0, ty, 0);
    c.left = c.bottom = -S * 1.7; c.right = c.top = S * 1.7; c.far = S * 6; c.updateProjectionMatrix(); rd.render(scene, cam);
  }
  let lookNow: BagLook, ready = false;
  const draw = () => { const w = el.clientWidth, h = el.clientHeight; if (ready && w && h) render(w, h, Math.min(2, window.devicePixelRatio || 1)); };
  const aim = (v: BagView) => { theta = VIEW[v][0] + (person.visible && v === "iso" ? 0.25 : 0); phi = person.visible ? 0.06 : VIEW[v][1]; };
  return {
    set: (d, look, o, u) => { dims = d; lookNow = look; open = clamp01(o); up = u; build(d, look); ready = true; draw(); },
    person: (on) => { if (on) buildPerson(); person.visible = on; zoomK = 1; aim("iso"); draw(); },
    view: (v) => { aim(v); draw(); }, orbit: (dx, dy) => { theta -= dx * 0.01; phi = Math.max(-0.1, Math.min(1.35, phi + dy * 0.008)); draw(); },
    zoom: (k) => { zoomK = Math.min(2, Math.max(0.35, zoomK * k)); draw(); }, resize: draw,
    pick: (x, y) => { const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), cam); return ray.intersectObjects(bag.children, true)[0]?.object.userData.part ?? null; },
    shot: (v, size) => {
      const keep = [theta, phi, zoomK]; const wasOn = person.visible; person.visible = false; aim(v); zoomK = 1.16; ground.visible = false; render(size, size, 1); ground.visible = true; person.visible = wasOn;   // ถ่ายเฉพาะกระเป๋า · ภาพพื้นขาว: เหลือเงาใต้กระเป๋า ไม่มีเงายาวโดนขอบภาพตัด
      const out = canvas(size, size, (g) => { fill(g, size, size, "#ffffff"); g.drawImage(el, 0, 0, size, size); });
      [theta, phi, zoomK] = keep; draw(); return out;
    },
    dispose: () => { for (const g of [bag, person, ground, contact]) g.traverse((m: any) => { m.geometry?.dispose(); m.material?.dispose(); }); texCache.forEach((t) => t.dispose()); contact.material.map.dispose(); envRT?.dispose(); pmrem.dispose(); rd.dispose(); rd.forceContextLoss(); },
  };
}
export const moodBg = (m: Mood) => MOOD[m].bg;
