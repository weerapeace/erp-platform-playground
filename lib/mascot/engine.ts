/**
 * 🎀 ตัวขยับตัวละคร 2D (WebGL2 ดัดภาพ + แขนเป็นชิ้นแยก · ไม่ใช้ไลบรารี)
 * ⚠️ ไฟล์นี้ใช้ 2 ที่ ต้องเหมือนกันทุกตัวอักษร: ERP `lib/mascot/engine.ts` = ต้นฉบับ · เว็บร้าน `src/lib/mascot-engine.ts` = สำเนา
 *   แก้ที่ ERP แล้วคัดลอกไปเว็บร้านเสมอ (docs/mascot-studio.md)
 * ข้อมูลข้อต่อ (MascotRig) มาจาก: ตัวที่มีให้ 3 ตัว = BUILTIN_RIGS ในไฟล์นี้ · ตัวที่สร้างใน ERP = lib/mascot/rig.ts
 */
export type Pt = [number, number];
/** ข้อต่อแขน 1 จุด: หมุนรอบ p · lift = ยกค้างตอนโบก (องศา) · swing = แกว่ง (องศา) · idle = ขยับเบา ๆ ตอนยืนเฉย */
export type MascotJoint = {
  p: Pt; lift: number; swing: number; ph: number; idle: number; iw: number;
  /** น้ำหนักรอบข้อ = ใกล้ท่อนหลังข้อ (p→b) มากกว่าท่อนก่อนข้อ (a→p) แค่ไหน · r = ระยะไล่นุ่ม (px) */
  seg?: { a: Pt; b: Pt; r: number };
  /** น้ำหนักแบบเขียนเอง (เฉพาะตัวที่มีให้) */
  w?: (x: number, y: number) => number;
};
export type MascotRig = {
  neck: Pt; head: [number, number, number, number]; chin: Pt; cx: number;
  /** [ระยะข้างเริ่ม, ระยะข้างเต็ม, สูงเริ่ม, สูงเต็ม, ปลายผม, ความแรง px, ฝั่งเดียว(-1/1)] */
  hair: number[];
  arm?: { dir: 1 | -1; back?: boolean; joints: MascotJoint[] };
  sway?: { pv: Pt; c: [number, number, number, number]; y: Pt; amp: number };
  /** ตาข้างที่ขยิบ (0 = ซ้ายของภาพ) · ทิศเอียงหัวตอนโบกมือ */
  wink: 0 | 1; tilt: 1 | -1;
  /** สัดส่วนเทียบตัวต้นแบบ (หัวกว้างครึ่งหนึ่ง = 215px) */
  s?: number;
};
export type MascotPose = "wave" | "wink" | "shake" | "jump";
/** ตั้งค่าท่า: on = ใช้ท่านี้ · k = ความแรง (1 = ปกติ) */
export type MascotPlay = {
  poses: Record<MascotPose, { on: boolean; k: number }>;
  speed: number;
  /** ขยับเองทุกกี่วินาที (0 = ไม่ขยับเอง) */
  auto: number;
};
export const MASCOT_PLAY: MascotPlay = { poses: { wave: { on: true, k: 1 }, wink: { on: true, k: 1 }, shake: { on: true, k: 1 }, jump: { on: true, k: 1 } }, speed: 1, auto: 9 };
export type MascotMap = { nx: number; ny: number; h: string; b: string };
export type MascotEye = { x: number; y: number; w: number; h: number; ay: number };
export type MascotTex = string | HTMLCanvasElement | ImageBitmap;
export type MascotData = {
  W: number; H: number; base: MascotTex;
  eyes: MascotEye[]; atlas: Pt; eyesImg: MascotTex | null;
  hand?: { x: number; y: number; w: number; h: number } | null; handImg?: MascotTex | null;
  map?: MascotMap | null;
};
/** พื้นที่เผื่อรอบตัว (px ของภาพ) ตอนกระโดด/ยกแขน */
export type MascotPad = { x: number; top: number; bottom: number };
export const MASCOT_PAD: MascotPad = { x: 110, top: 230, bottom: 30 };

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const EL = { ph: -0.3, idle: 0.5, iw: 1.3 }, WR = { lift: 0, swing: 9, ph: -1.1, idle: 1.1, iw: 1.7 };
export const BUILTIN_RIGS: Record<"gold" | "shopper" | "satchel", MascotRig> = {
  satchel: { neck: [470, 390], head: [475, 235, 215, 235], chin: [335, 398], cx: 455, hair: [150, 330, 520, 880, 1010, 10], wink: 1, tilt: -1,
    arm: { dir: -1, joints: [{ p: [338, 565], lift: 3.5, swing: 6, ...EL, w: (x, y) => 1 - ss(290, 345, x) * ss(540, 590, y) }, { p: [258, 397], ...WR, w: (x, y) => 1 - ss(378, 416, y + (x - 258) * 0.22) }] } },
  gold: { neck: [425, 400], head: [420, 235, 215, 235], chin: [355, 408], cx: 430, hair: [150, 330, 520, 850, 980, 9], wink: 0, tilt: 1,
    arm: { dir: 1, joints: [{ p: [655, 605], lift: 2.5, swing: 4.5, ...EL, w: () => 1 }, { p: [586, 392], ...WR, w: (x, y) => 1 - ss(376, 406, y + (x - 586) * 0.15) }] },
    sway: { pv: [340, 610], c: [330, 900, 215, 260], y: [620, 800], amp: 2 } },
  shopper: { neck: [520, 480], head: [570, 235, 240, 250], chin: [450, 510], cx: 530, hair: [230, 430, 480, 820, 980, 11, -1], wink: 1, tilt: -1,
    arm: { dir: -1, joints: [{ p: [325, 385], lift: 1, swing: 3.6, ...EL, w: (x, y) => ss(0, 30, x - (318 + Math.abs(y - 372) * 0.17)) }] },
    sway: { pv: [690, 690], c: [660, 930, 290, 250], y: [700, 800], amp: 3.2 } },
};

const segDist = (x: number, y: number, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
};
/** น้ำหนักของข้อ ณ จุด (0 = ไม่หมุนตาม · 1 = หมุนเต็ม) */
export function jointWeight(j: MascotJoint, x: number, y: number): number {
  if (j.w) return j.w(x, y);
  if (!j.seg) return 1;
  return ss(-j.seg.r, j.seg.r, segDist(x, y, j.seg.a, j.p) - segDist(x, y, j.p, j.seg.b));
}

type Grid = { tex: WebGLTexture; vao: WebGLVertexArrayObject; b: WebGLBuffer; src: number[]; out: Float32Array; n: number; hand: boolean; w: Float32Array };
type Pose = { joints: number[]; yaw: number; y: number; sq: number; lean: number; head: number; hair: number; hk: number; bag: number; e: [number, number] };
const LEN: Record<MascotPose, number> = { wave: 2.6, wink: 0.8, shake: 1.7, jump: 1.5 };

export class Mascot {
  gl!: WebGL2RenderingContext;
  ready: Promise<void>;
  w: number; h: number; t = 0; idle = 1; look = 0; lookT = 0; nextBlink: number;
  st = { wave: -9, jump: -9, wink: -9, blink: -9, shake: -9 };
  private s: number; private nj: number;
  private ap = 0; private au = 0; private lost = false;
  private map: { nx: number; ny: number; h: Uint8Array; b: Uint8Array } | null = null;
  private body!: Grid; private hand: Grid | null = null; private eyes: Grid[][] = [];
  constructor(private cv: HTMLCanvasElement, private d: MascotData, private r: MascotRig, public play: MascotPlay = MASCOT_PLAY, private pad: MascotPad = MASCOT_PAD) {
    this.nextBlink = 1.5 + Math.random() * 2;
    this.w = d.W + pad.x * 2; this.h = d.H + pad.top + pad.bottom;
    this.s = r.s ?? 1; this.nj = r.arm?.joints.length ?? 0;
    this.ready = this.init();
  }
  private async init() {
    const gl = this.cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("no webgl2");
    this.gl = gl;
    const sh = (type: number, s: string) => { const o = gl.createShader(type)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, "#version 300 es\nin vec2 p;in vec2 u;out vec2 v;uniform vec2 s;void main(){v=u;gl_Position=vec4(p.x/s.x*2.-1.,1.-p.y/s.y*2.,0,1);}"));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, "#version 300 es\nprecision mediump float;in vec2 v;out vec4 o;uniform sampler2D t;void main(){o=texture(t,v);}"));
    gl.linkProgram(p); gl.useProgram(p);
    gl.uniform2f(gl.getUniformLocation(p, "s"), this.w, this.h);
    this.ap = gl.getAttribLocation(p, "p"); this.au = gl.getAttribLocation(p, "u");
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const tex = async (src: MascotTex) => {
      let im: TexImageSource;
      if (typeof src === "string") {
        const i = new Image();
        if (/^https?:/.test(src)) i.crossOrigin = "anonymous"; // ภาพจากตัวเสิร์ฟรูป = คนละโดเมน
        i.src = src; await i.decode(); im = i;
      } else im = src;
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
      return t;
    };
    const d = this.d;
    if (d.map) { const q = (z: string) => Uint8Array.from(atob(z), (c) => c.charCodeAt(0)); this.map = { nx: d.map.nx, ny: d.map.ny, h: q(d.map.h), b: q(d.map.b) }; }
    const [bt, et, ht] = await Promise.all([tex(d.base), d.eyesImg && d.eyes.length ? tex(d.eyesImg) : null, d.hand && d.handImg ? tex(d.handImg) : null]);
    this.body = this.grid(bt, 0, 0, d.W, d.H, 20, [0, 0, 1, 1]);
    if (et) { const [aw, ah] = d.atlas; this.eyes = d.eyes.map((e) => [0, 1, 2].map((i) => this.grid(et, e.x, e.y, e.w, e.h, 20, [(i * e.w) / aw, e.ay / ah, ((i + 1) * e.w) / aw, (e.ay + e.h) / ah]))); }
    if (ht && d.hand) this.hand = this.grid(ht, d.hand.x, d.hand.y, d.hand.w, d.hand.h, 8, [0, 0, 1, 1], true);
  }
  private grid(tex: WebGLTexture, x: number, y: number, w: number, h: number, step: number, uv: number[], hand = false): Grid {
    const gl = this.gl;
    let nx = Math.ceil(w / step), ny = Math.ceil(h / step);
    while ((nx + 1) * (ny + 1) > 65000) { nx = Math.ceil(nx / 1.3); ny = Math.ceil(ny / 1.3); }
    const src: number[] = [], u: number[] = [], ix: number[] = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      src.push(x + (w * i) / nx, y + (h * j) / ny); u.push(uv[0] + ((uv[2] - uv[0]) * i) / nx, uv[1] + ((uv[3] - uv[1]) * j) / ny);
      if (i < nx && j < ny) { const a = j * (nx + 1) + i; ix.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
    }
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, src.length * 4, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(this.ap); gl.vertexAttribPointer(this.ap, 2, gl.FLOAT, false, 0, 0);
    const c = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, c); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(u), gl.STATIC_DRAW); gl.enableVertexAttribArray(this.au); gl.vertexAttribPointer(this.au, 2, gl.FLOAT, false, 0, 0);
    const e = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    const g: Grid = { tex, vao, b, src, out: new Float32Array(src.length), n: ix.length, hand, w: new Float32Array(0) };
    this.weigh(g);
    return g;
  }
  private samp(m: "h" | "b", x: number, y: number) {
    const M = this.map; if (!M) return m === "h" ? 1 : 0;
    const u = Math.max(0, Math.min(M.nx - 0.001, (x / this.d.W) * M.nx)), v = Math.max(0, Math.min(M.ny - 0.001, (y / this.d.H) * M.ny)), i = u | 0, j = v | 0, f = u - i, g = v - j, a = M[m], o = j * (M.nx + 1) + i, n = o + M.nx + 1;
    return ((a[o] * (1 - f) + a[o + 1] * f) * (1 - g) + (a[n] * (1 - f) + a[n + 1] * f) * g) / 255;
  }
  /** น้ำหนักของทุกจุด คำนวณครั้งเดียว — แขน: ต่อข้อ · ตัว: [หัว, หันหน้า, ความนูน, ของแกว่ง, ผมพลิ้ว, ผมตามหัว] */
  private weigh(g: Grid) {
    const r = this.r, a = g.src, n = a.length / 2;
    if (g.hand) {
      const js = r.arm?.joints ?? [], w = (g.w = new Float32Array(n * js.length));
      for (let i = 0; i < n; i++) for (let k = 0; k < js.length; k++) w[i * js.length + k] = jointWeight(js[k], a[i * 2], a[i * 2 + 1]);
      return;
    }
    const w = (g.w = new Float32Array(n * 6)), s = this.s, h = r.head, R = r.hair;
    for (let i = 0; i < n; i++) {
      const x = a[i * 2], y = a[i * 2 + 1], o = i * 6;
      const H = this.samp("h", x, y), B = this.samp("b", x, y), q = Math.hypot((x - h[0]) / h[2], (y - h[1]) / h[3]);
      const hd = (1 - ss(0.62, 1.12, q)) * (1 - B * 0.92 * ss(0.7, 1.05, q));
      w[o] = hd; w[o + 1] = hd * (1 - ss(r.chin[0], r.chin[1], y) * (1 - H)); w[o + 2] = Math.sqrt(Math.max(0, 1 - q * q));
      if (r.sway) { const m = r.sway, z = Math.max(Math.abs(x - m.c[0]) / m.c[2], Math.abs(y - m.c[1]) / m.c[3]); w[o + 3] = (1 - ss(0.72, 1.05, z)) * ss(m.y[0], m.y[1], y); }
      const dx = x - r.cx;
      if (!R[6] || dx * R[6] > 0) w[o + 4] = H * ss(R[0], R[1], Math.abs(dx)) * ss(R[2], R[3], y) * (1 - ss(R[4] - 40, R[4] + 30, y));
      w[o + 5] = H * H * (1 - hd) * ss(h[1] - 60 * s, h[1] + 140 * s, y);
    }
  }
  /** เล่นท่า · กดซ้ำระหว่างท่าเดิมยังไม่จบ = ไม่เริ่มใหม่ (กันภาพกระตุก) */
  go(k: MascotPose) {
    if (this.t - this.st[k] > LEN[k] || this.t < this.st[k]) { this.st[k] = this.t; if (k === "shake") this.st.blink = this.t; }
  }
  wave() { this.go("wave"); } wink() { this.go("wink"); } jump() { this.go("jump"); } shake() { this.go("shake"); }
  /** ตอนแตะ: เด้ง + โบกมือ + ขยิบตา (เฉพาะท่าที่เปิด) · เปิดแค่ส่ายหัว = ส่ายหัว */
  hello() {
    const p = this.play.poses, on = (["jump", "wave", "wink"] as const).filter((k) => p[k].on);
    if (on.length) on.forEach((k) => this.go(k)); else if (p.shake.on) this.shake();
  }
  /** สุ่มท่าเล่นเองจากท่าที่เปิด (กระโดดไม่สุ่ม — เก็บไว้ตอนแตะ เว้นแต่เปิดท่าเดียว) */
  random(r = Math.random()) {
    const p = this.play.poses; let list = (["wave", "wave", "shake", "wink"] as MascotPose[]).filter((k) => p[k].on);
    if (!list.length && p.jump.on) list = ["jump"];
    if (list.length) this.go(list[Math.min(list.length - 1, Math.floor(r * list.length))]);
  }
  /** มุมหันหน้า ณ เวลา t (-1..1) · ผมเรียกค่าที่เวลาช้ากว่าเพื่อแกว่งตาม */
  private yaw(t: number) { const q = t - this.st.shake; return q <= 0 || q > 1.5 ? 0 : ss(0, 0.16, q) * (1 - ss(0.7, 1.5, q)) * Math.sin(q * 11.4) * this.play.poses.shake.k; }
  private pose(t: number): Pose {
    const s = this.st, I = this.idle, S = Math.sin, k = this.play.poses, r = this.r;
    const w = t - s.wave, env = ss(0, 0.35, w) * (1 - ss(1.95, 2.55, w)), dir = r.arm?.dir ?? 1;
    const joints = (r.arm?.joints ?? []).map((j) => dir * (env * (j.lift + j.swing * k.wave.k * S(w * 10.5 + j.ph)) + I * j.idle * S(t * j.iw)));
    const j = t - s.jump; let y = 0, sq = 0;
    const hop = (q: number, D: number, H: number) => {
      if (q < 0 || q > D + 0.3) return;
      if (q < 0.14) sq -= 0.045 * S(((q / 0.14) * Math.PI) / 2);
      else if (q < D) { const z = (q - 0.14) / (D - 0.14); y = H * 4 * z * (1 - z); sq += 0.03 * (1 - z) - 0.02 * z; }
      else sq -= 0.05 * Math.exp(-(q - D) * 9) * Math.cos((q - D) * 22);
    };
    const J = k.jump.k; hop(j, 0.62, 150 * J); if (j > 0.62) { y = 0; sq = 0; hop(j - 0.62, 0.5, 80 * J); }
    const bl = (q: number, h: number) => (q < 0 ? 0 : q < 0.08 ? q / 0.08 : q < 0.08 + h ? 1 : q < 0.2 + h ? 1 - (q - 0.08 - h) / 0.12 : 0), b = bl(t - s.blink, 0.05);
    const e: [number, number] = [b, b]; e[r.wink] = Math.max(b, bl(t - s.wink, 0.55));
    return {
      joints, e, y, hair: t, yaw: this.yaw(t) + this.look * 0.3, sq: sq + I * 0.007 * S(t * 2.6), lean: I * (0.01 * S(t * 1.3)) + this.look * 0.012,
      head: ((I * 1.5 * S(t * 1.3 + 0.6) + this.look * 2.2 + env * 2.5 * r.tilt + this.yaw(t - 0.05) * 3) * Math.PI) / 180,
      hk: I + Math.min(2.2, Math.abs(y) / 50) + env * 0.6, bag: I * S(t * 1.3 - 1) + (j > 0 && j < 2.4 ? 2.2 * Math.exp(-j * 1.1) * S(j * 9) : 0),
    };
  }
  private deform(g: Grid, P: Pose) {
    const r = this.r, H = this.d.H, a = g.src, o = g.out, W = g.w, D = Math.PI / 180, s = this.s, { x: PX, top: PT } = this.pad;
    let x = 0, y = 0;
    const rot = (pv: Pt, an: number) => { const c = Math.cos(an), z = Math.sin(an), X = x - pv[0], Y = y - pv[1]; x = pv[0] + X * c - Y * z; y = pv[1] + X * z + Y * c; };
    const moving = this.t - this.st.shake < 2.2, step = g.hand ? this.nj : 6, js = r.arm?.joints ?? [];
    for (let i = 0, k = 0; i < a.length; i += 2, k += step) {
      const y0 = a[i + 1]; x = a[i]; y = y0;
      if (g.hand) { for (let q = js.length - 1; q >= 0; q--) if (W[k + q] > 0) rot(js[q].p, P.joints[q] * D * W[k + q]); }
      else {
        const left = x < r.cx;
        if (r.sway && W[k + 3] > 0) rot(r.sway.pv, P.bag * r.sway.amp * D * W[k + 3]);
        if (W[k + 1] > 0) x += P.yaw * (7 + 12 * W[k + 2]) * W[k + 1] * s;
        if (W[k] > 0) rot(r.neck, P.head * W[k]);
        if (moving && W[k + 5] > 0) x += W[k + 5] * 15 * s * this.yaw(this.t - 0.07 - 0.2 * Math.max(0, Math.min(1, (y0 - r.head[1]) / (650 * s))));
        const w = W[k + 4];
        if (w > 0) { x += w * P.hk * r.hair[5] * Math.sin(P.hair * 1.9 - y0 * 0.006 + (left ? 0.9 : 0)); y += w * P.hk * r.hair[5] * 0.45 * Math.sin(P.hair * 2.3 - y0 * 0.004) + w * P.y * 0.1; }
      }
      const q = (H - y) / H; x += P.lean * H * q * q; y = H - (H - y) * (1 + P.sq); x = r.cx + (x - r.cx) * (1 - P.sq * 0.7);
      o[i] = x + PX; o[i + 1] = y + PT - P.y;
    }
  }
  private draw(g: Grid, P: Pose) {
    const gl = this.gl; this.deform(g, P);
    gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, g.out); gl.bindTexture(gl.TEXTURE_2D, g.tex); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0);
  }
  /** วาดเฟรมที่เวลา t (วินาที) · size = ขนาดภาพคงที่ (ตอนทำไฟล์) ไม่ส่ง = ตามขนาดบนจอ */
  render(t: number, size?: Pt) {
    if (this.lost) return;
    this.t = t;
    if (t > this.nextBlink) { this.st.blink = t; this.nextBlink = t + 2.2 + Math.random() * 3; }
    this.look += (this.lookT - this.look) * 0.06;
    const gl = this.gl, cv = this.cv, dpr = Math.min(2, devicePixelRatio || 1);
    const [W, H] = size ?? [Math.round(cv.clientWidth * dpr), Math.round(cv.clientHeight * dpr)];
    if (W && (cv.width !== W || cv.height !== H)) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const P = this.pose(t), back = !!this.r.arm?.back;
    if (this.hand && back) this.draw(this.hand, P);
    this.draw(this.body, P);
    this.eyes.forEach((f, i) => { const c = P.e[i as 0 | 1], n = c < 0.18 ? -1 : c < 0.53 ? 0 : c < 0.85 ? 1 : 2; if (n >= 0) this.draw(f[n], P); });
    if (this.hand && !back) this.draw(this.hand, P);
  }
  /** คืนหน่วยความจำการ์ดจอ */
  destroy() { this.lost = true; this.gl?.getExtension("WEBGL_lose_context")?.loseContext(); }
}
