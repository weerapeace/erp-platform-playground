// ============================================================
// ท่าขยับจริงของฉากเปิด Good Goods (เจ้าของเลือกแบบ A "ผลัดกันเด่น" + ข้อเสนอ 1-5 · 2026-12-24 — แทนแบบดัดรูปที่ดูเหมือนผ้าโดนลม)
//   ชิ้นที่ขยับ (แขน หัว หู หาง งวง ใบ กลีบบัว) ตัดจากภาพเดิมด้วย scripts/mural-parts.mjs → parts.webp + mural-parts.json
//   ตลอดเวลา: ใบไม้ทีละใบ · บัวบาน/หุบ · ช้างสะบัดหูหาง · คนพายเรือ 3 ลำพายไม่หยุด (ROWERS) · คนด้านบนทำงานสลับกัน (SHIFT) · ช้างในน้ำพ่นน้ำ · ผลัดกันทีละกลุ่ม: คนคุย/สอนสาน/เรือทัก/พระสวด (ACTS)
//   พื้นหลังใต้ชิ้น ปะลงในภาพหลังฉากเปิดจบ (ระหว่างนั้นชิ้นอยู่ท่าเดิม = มองไม่เห็นรอยต่อ) · เล่นซ้ำ = คืนภาพเดิม
// ============================================================
import type { SpeechKey } from "@/lib/sample-gallery-settings";
import DATA from "./mural-parts.json";
import ROW from "./mural-rowers.json";

const TAU = Math.PI * 2, RAD = Math.PI / 180, PX = 2, GRID = 10, STRIDE = 4;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const ease = (u: number) => { const k = clamp(u, 0, 1); return k * k * (3 - 2 * k); };
type Row = number[];
const parts = DATA as unknown as { size: [number, number]; names: string[]; under: Row[]; pieces: Row[]; extra: Row[] };
/** คนพายเรือ (หน่วย = แผ่นเรือ 424 กว้าง · ชิ้นอยู่ท้ายแผ่น boats-wave.webp · ทำโดย scripts/mural-river.mjs) */
type Rower = { hip: Row; torso: number; pivot: Row; top: Row; tip: Row; hat: Row; wave: number; paddle: number; arms: { S: Row; H: Row; low?: number; i: number }[] };
const rowing = ROW as unknown as { size: [number, number]; sprites: Row[]; rowers: Rower[] };
/** ความสูงแผ่นเรือแบบมีชิ้นคนพาย (หน่วยเดียวกับ SHEET_H ของฉาก) */
export const ROW_SHEET_H = rowing.size[1] / 3;

// ── ท่าของแต่ละชิ้น (องศา) — t = เวลา · k = ความแรงของท่าตอนถึงคิว 0..1 ──
type Pose = (t: number, k: number) => number;
const nod = (ph: number, a = 4): Pose => (t, k) => (Math.sin(t * 1.7 + ph) * 0.5 + 0.5) * a * k;
const work = (a: number, v: number, ph = 0): Pose => (t, k) => Math.sin(t * v + ph) * a * k;
const lift = (a: number, wave = 0, v = 5): Pose => (t, k) => (a + Math.sin(t * v) * wave) * k;
const bow: Pose = (t, k) => (6 + Math.sin(t * 0.9) * 3) * k;
type ActId = "yard" | "weave" | "boat" | "chant" | "porch" | "pier" | "farm";
const POSES: Record<string, [ActId, Pose]> = {
  waveMan: ["yard", lift(-95, 11)], talkMan: ["yard", lift(-34, 6, 3)], handMan: ["yard", lift(-26, 6, 2.6)], basket: ["yard", work(5, 1.9)], kidBasket: ["yard", work(5, 2.6, 1)], liftArm: ["yard", lift(-9, 5, 2.2)],
  nodA: ["weave", nod(0)], nodB: ["weave", nod(1.6)], nodC: ["weave", nod(3, -4)], sewA: ["weave", work(6, 3.4)], sewB: ["weave", work(6, 3.4, 1.5)], teachArm: ["weave", lift(8, 5, 2.4)],
  monk1: ["chant", bow], monk2: ["chant", bow], monk3: ["chant", bow], monk4: ["chant", bow], waiMan: ["chant", (t, k) => -bow(t, k) * 0.7], waiWoman: ["chant", (t, k) => -bow(t, k) * 0.6],
  weaveBoy: ["porch", work(5, 2.6)], potA: ["porch", work(6, 2.8)], potB: ["porch", work(6, 2.8, 1.7)], blueArm: ["porch", lift(-88, 10, 4.4)],
  pierArm: ["pier", lift(88, 11)], kidArm: ["pier", work(9, 5)],
  pickA: ["farm", work(6, 2.6)], pickB: ["farm", work(6, 2.4, 1)], stirA: ["farm", work(6, 3)], stirB: ["farm", work(6, 3, 1.5)],
  pourArm: ["farm", (t, k) => (3 + Math.sin(t * 2.3) * 5) * k], boyHead: ["farm", nod(0.4, 7)], packHead: ["farm", nod(2, -8)], scoopArm: ["farm", (t, k) => (-7 + Math.sin(t * 2.6) * 8) * k], scoopHead: ["farm", nod(1, 6)], holdArm: ["farm", (t, k) => (3 + Math.sin(t * 2.6 + 1.6) * 5) * k], holdHead: ["farm", nod(2.4, -6)],
};
/** คนด้านบนทำงานสลับกันเอง ไม่ต้องรอคิว: [รอบ (วินาที), เริ่มที่, ทำนาน] */
const SHIFT: Record<string, [number, number, number]> = { pourArm: [11, 0, 6.5], boyHead: [9, 3, 4], packHead: [10, 6, 4], scoopArm: [12, 2, 7], scoopHead: [12, 2.4, 6.4], holdArm: [12, 7, 6], holdHead: [12, 7.5, 5], stirA: [10, 1, 6], stirB: [10, 5, 6], pickA: [11, 4, 6.5], pickB: [11, 8.5, 6.5] };
const shift = (id: string, t: number) => { const s = SHIFT[id]; if (!s) return 0; const u = (((t - s[1]) % s[0]) + s[0]) % s[0]; return Math.min(ease(u / 0.8), ease((s[2] - u) / 0.8)); };
/** ใบตองใหญ่: พลิ้วช้าทั้งก้าน · บัว: [แรงหุบ/บาน, จังหวะ] (บวก = หุบ · ลบ = ตูมแล้วแย้ม) */
const FROND = /^[fgp]\d$/;
const BLOOM: Record<string, [number, number]> = { lotus: [0.5, 0], lotus1: [0.46, 2.4], lotus3: [0.5, 4.2], lotus4: [0.4, 1.2], bud1: [-0.42, 3], bud2: [-0.45, 0.8], bud3: [-0.35, 5], bud4: [-0.4, 2] };

// ── คิวของแต่ละกลุ่ม ── top = ต้องเห็นถึงตรงไหนของภาพ (กล้องเงยขึ้นไปหาเบา ๆ แล้วกลับ) · hit = จุดที่แตะแล้วเล่น
type Line = { at: number; key: SpeechKey; x: number; y: number };
type Act = { id: ActId; len: number; top?: number; at: [number, number]; lines: Line[]; hit: [number, number, number][] };
const ACTS: Act[] = [
  { id: "yard", len: 7.5, at: [288, 1112], lines: [{ at: 0.9, key: "trade", x: 236, y: 1110 }, { at: 3.9, key: "reply", x: 343, y: 1117 }], hit: [[68, 1160, 55], [128, 1160, 55], [235, 1180, 60], [342, 1190, 62], [440, 1240, 55], [515, 1260, 45], [500, 1120, 60]] },
  { id: "boat", len: 8.4, at: [0, 0], lines: [], hit: [] },
  { id: "weave", len: 8, top: 868, at: [380, 925], lines: [{ at: 0.9, key: "teach", x: 414, y: 925 }, { at: 4.2, key: "reply", x: 343, y: 929 }], hit: [[280, 1000, 50], [350, 980, 55], [420, 975, 55]] },
  { id: "chant", len: 9, top: 852, at: [905, 895], lines: [], hit: [[655, 1000, 45], [705, 985, 50], [752, 975, 50], [805, 960, 55], [870, 960, 45], [940, 960, 50]] },
  { id: "porch", len: 7.5, top: 690, at: [955, 760], lines: [{ at: 0.9, key: "teach", x: 1015, y: 725 }, { at: 4.1, key: "reply", x: 846, y: 706 }], hit: [[795, 760, 45], [848, 760, 48], [955, 810, 55], [1015, 775, 45], [1062, 785, 45]] },
  { id: "pier", len: 6.5, at: [833, 1574], lines: [{ at: 0.8, key: "boat", x: 833, y: 1573 }], hit: [[833, 1640, 60], [915, 1880, 45], [975, 1650, 60], [985, 1830, 55], [1060, 1800, 60]] },
  { id: "farm", len: 6.5, at: [620, 430], lines: [], hit: [[545, 490, 45], [700, 480, 50], [312, 450, 45], [365, 450, 45]] },
];
const ELEPHANT: [number, number, number][] = [[620, 665, 62], [700, 660, 62], [755, 670, 45]];
/** ช้างในน้ำ (ที่วาง = EX, EY ใน scripts/mural-river.mjs): จุดแตะ + ปลายงวงที่พ่นน้ำ + ผิวน้ำที่หยดตก */
const RIVER: [number, number, number][] = [[870, 1219, 77], [980, 1208, 66]], TRUNK = [1042, 1193], SPRAY_LAND = 1257, SPRAY = 2.6, SPRAY_EVERY = 11;
/** เรือทักทาย: ลำแรกทัก อีก 2 ลำตอบ (วินาทีที่เริ่มตามลำดับ) */
const HAIL = [0.5, 2.7, 4.6], HAIL_LEN = 3;
/** จังหวะพาย (เรเดียน/วินาที) */
const STROKE = 2.5;
/** ผีเสื้อบินวนแถวนี้ (พิกัดในรูป) */
const FLIES: [number, number, string][] = [[905, 1392, "#f0a24a"], [262, 1225, "#fdf6e6"], [560, 1222, "#f2c14e"], [200, 1890, "#f3a9a0"], [1010, 690, "#f0a24a"]];

const VERT = `attribute vec2 a, b; uniform vec4 uCam; varying vec2 q, w; void main(){ q=b; w=a; vec2 g=(a-uCam.xy)/uCam.zw; gl_Position=vec4(g.x*2.-1.,1.-g.y*2.,0.,1.); }`;
const frag = (hide: string, dark: string) => `precision highp float; varying vec2 q, w; uniform sampler2D uImg, uMask; uniform float uA, uHide, uRaw;
${dark}
void main(){ float k=1.; vec4 c=texture2D(uImg,q); if(uRaw>.5) c.rgb*=c.a; if(uHide>.5){ ${hide} } c.rgb=night(c.rgb,c.a,w); gl_FragColor=c*uA*k; }`;

export type Cam = { x: number; y: number; vw: number; vh: number; z: number; W: number; H: number };
export type BoatPose = { x: number; y: number; w: number; h: number; dx: number; dy: number; rot: number; alpha: number; /** แถวบนแผ่นเรือ */ ay: number };
export type Motion = ReturnType<typeof createMotion>;

export function createMotion(o: {
  gl: WebGLRenderingContext; program: (vs: string, fs: string) => WebGLProgram | null; atlas: HTMLImageElement; plate: HTMLImageElement; mask: HTMLImageElement;
  /** ซ่อนส่วนที่อยู่หลังต้นไม้/คน (สูตรเดียวกับเรือ) */
  hide: string; /** สูตรสีกลางคืน + ตัวส่งค่า (mural-night) */ dark: string; tint: (p: WebGLProgram) => void; say: (k: SpeechKey) => string; onChant?: () => void; font: string;
}) {
  const { gl } = o, [AW, AH] = parts.size, name = (r: Row) => parts.names[r[0]];
  const prog = o.program(VERT, frag(o.hide, o.dark));
  if (!prog) return null;
  const u = (n: string) => gl.getUniformLocation(prog, n), uCam = u("uCam"), uA = u("uA"), uHide = u("uHide"), uRaw = u("uRaw");
  gl.useProgram(prog); gl.uniform1i(u("uImg"), 3); gl.uniform1i(u("uMask"), 1);
  gl.activeTexture(gl.TEXTURE3); const atlasTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.atlas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const pieces = [...parts.pieces.filter((r) => name(r) === "leaf"), ...parts.extra, ...parts.pieces.filter((r) => name(r) !== "leaf")];
  const blooms = pieces.filter((r) => BLOOM[name(r)]).length, buf = gl.createBuffer(), data = new Float32Array(((pieces.length - blooms) * 6 + blooms * GRID * GRID * 6 + 6) * STRIDE);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);

  let patched = 0, live = 0, energy = new Map<ActId, number>(), poke = 0, splash = -1, nextSplash = 3, lead = 1, glide = 0, wait = 1.2, last: ActId | null = null;
  let act: { a: Act; t: number; tapped: boolean; rang: boolean } | null = null, floats: { x: number; y: number; t: number }[] = [], cooldown = 0;
  const boats: BoatPose[] = rowing.rowers.map(() => ({ x: 0, y: 0, w: 1, h: 1, dx: 0, dy: 0, rot: 0, alpha: 0, ay: 0 }));
  let hiddenAt: (x: number, y: number) => boolean = () => false;
  /** จุดบนแผ่นเรือ → จุดในภาพ (ตามการโคลงของเรือ) */
  const afloat = (b: BoatPose, x: number, y: number): [number, number] => { const c = Math.cos(b.rot), s = Math.sin(b.rot), lx = x - b.w / 2, ly = y - b.ay - b.h * 0.85; return [b.x + b.w / 2 + b.dx + lx * c - ly * s, b.y + b.h * 0.85 + b.dy + lx * s + ly * c]; };
  const hatOf = (i: number) => afloat(boats[i], rowing.rowers[i].hat[0], rowing.rowers[i].hat[1]);
  /** เรือกระเป๋าแล่นผ่านหลังกอบัว/ต้นไม้ — หัวคนพายโผล่ช่วงไหน */
  const clearRow = (i: number) => { const x = hatOf(i)[0]; return i !== 1 || (x > 290 && x < 860); };
  const order = () => [lead, ...[1, 0, 2].filter((i) => i !== lead)];
  /** ความแรงของท่าโบกมือของเรือลำนี้ 0..1 */
  const hail = (i: number) => { if (act?.a.id !== "boat") return 0; const u = act.t - HAIL[order().indexOf(i)]; return Math.min(ease(u / 0.6), ease((HAIL_LEN - u) / 0.6)); };

  // ── ปะพื้นหลังใต้ชิ้นลงในภาพ + แผ่นน้ำ (ทีละชุด ไม่ให้สะดุด) ──
  const patchCv = document.createElement("canvas"), pc = patchCv.getContext("2d", { willReadFrequently: true })!;
  const patchSome = (n: number) => {
    const s = o.plate.naturalWidth / 1125, end = Math.min(parts.under.length, patched + n);
    for (; patched < end; patched++) {
      const r = parts.under[patched], x = Math.max(0, Math.floor(r[1] * s)), y = Math.max(0, Math.floor(r[2] * s)), w = Math.min(o.plate.naturalWidth - x, Math.ceil((r[5] / PX) * s) + 1), h = Math.min(o.plate.naturalHeight - y, Math.ceil((r[6] / PX) * s) + 1);
      patchCv.width = w; patchCv.height = h;
      pc.drawImage(o.plate, x, y, w, h, 0, 0, w, h); pc.drawImage(o.atlas, r[3], r[4], r[5], r[6], r[1] * s - x, r[2] * s - y, (r[5] / PX) * s, (r[6] / PX) * s);
      gl.activeTexture(gl.TEXTURE0); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, patchCv);
      if (name(r) === "leaf") continue;
      // ใต้ชิ้นเป็นน้ำ → ให้น้ำตรงนั้นไหล และเรือลอยผ่านได้
      const mx = Math.max(0, Math.round(r[1])), my = Math.max(0, Math.round(r[2])), mw = Math.min(1125 - mx, Math.ceil(r[5] / PX)), mh = Math.min(2000 - my, Math.ceil(r[6] / PX));
      patchCv.width = mw; patchCv.height = mh; pc.drawImage(o.atlas, r[3], r[4], r[5], r[6], 0, 0, mw, mh); const top = pc.getImageData(0, 0, mw, mh).data;
      pc.globalCompositeOperation = "copy"; pc.drawImage(o.mask, mx, my, mw, mh, 0, 0, mw, mh); pc.globalCompositeOperation = "source-over"; const under = pc.getImageData(0, 0, mw, mh);
      let wet = 0; for (let i = 0; i < top.length; i += 4) if (top[i + 3] > 200 && top[i + 2] > top[i] + 18 && top[i + 2] >= top[i + 1] - 2) { under.data[i] = 255; wet++; }
      if (wet > 30) { pc.putImageData(under, 0, 0); gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, mx, my, gl.RGBA, gl.UNSIGNED_BYTE, patchCv); }
    }
  };

  // ── วาดชิ้น ──
  let n = 0;
  const put = (x: number, y: number, s: number, t: number) => { data[n++] = x; data[n++] = y; data[n++] = s / AW; data[n++] = t / AH; };
  const quad = (r: Row, rot: number, sx = 1, size = 1) => {
    const [, x, y, U, V, w, h, px, py] = r, c = Math.cos(rot), s = Math.sin(rot);
    const at = (a: number, b: number): [number, number, number, number] => { const dx = (x + (a * w) / PX - px) * sx * size, dy = (y + (b * h) / PX - py) * size; return [px + dx * c - dy * s, py + dx * s + dy * c, U + a * w, V + b * h]; };
    const A = at(0, 0), B = at(1, 0), C = at(0, 1), D = at(1, 1);
    put(...A); put(...B); put(...C); put(...B); put(...D); put(...C);
  };
  /** ดอกบัว: รวบ/กางกลีบรอบโคนดอก (มุมแต่ละกลีบหุบเข้าหาแนวตั้ง) */
  const flower = (r: Row, k: number) => {
    const [, x, y, U, V, w, h, px, py] = r;
    const at = (i: number, j: number): [number, number, number, number] => {
      const a = i / GRID, b = j / GRID, dx = x + (a * w) / PX - px, dy = y + (b * h) / PX - py, R = Math.hypot(dx, dy), th = Math.atan2(dx, -dy), kk = k + (1 - k) * ease((Math.abs(th) - 2.2) / 0.94), q = th * kk, len = R * (1 + (1 - k) * 0.14);
      return [px + Math.sin(q) * len, py - Math.cos(q) * len, U + a * w, V + b * h];
    };
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const A = at(i, j), B = at(i + 1, j), C = at(i, j + 1), D = at(i + 1, j + 1); put(...A); put(...B); put(...C); put(...B); put(...D); put(...C); }
  };
  /** raw = แผ่นเรือ (สียังไม่คูณความโปร่ง) */
  const flush = (cam: Cam, alpha: number, hide: boolean, raw = false) => {
    if (!n) return;
    gl.useProgram(prog); o.tint(prog); gl.uniform4f(uCam, cam.x, cam.y, cam.vw, cam.vh); gl.uniform1f(uA, alpha); gl.uniform1f(uHide, hide ? 1 : 0); gl.uniform1f(uRaw, raw ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n));
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.drawArrays(gl.TRIANGLES, 0, n / STRIDE); gl.disableVertexAttribArray(1); n = 0;
  };

  // ── คิวผลัดกันเด่น ──
  const seen = ([x, y]: [number, number], cam: Cam, blocked: (x: number, y: number) => boolean) => { const X = (x - cam.x) * cam.z, Y = (y - cam.y) * cam.z; return X > 50 && X < cam.W - 50 && Y > 46 && Y < cam.H - 60 && !blocked(X, Y - 24); };
  const canShow = (a: Act, cam: Cam, home: number, explore: boolean, blocked: (x: number, y: number) => boolean): boolean => {
    if (a.id === "boat") { const i = [1, 0, 2].find((n) => clearRow(n) && seen(hatOf(n), cam, blocked)); if (i === undefined) return false; if (act?.a.id !== "boat") lead = i; return true; }
    const g = !explore && a.top !== undefined ? Math.min(0, a.top - home) : 0; if (g < -270) return false;
    return seen(a.at, { ...cam, y: explore ? cam.y : home + g }, blocked);
  };
  const begin = (a: Act, tapped: boolean) => { act = { a, t: 0, tapped, rang: false }; last = a.id; floats = []; };

  return {
    /** กล้องเลื่อนไปหากลุ่มที่กำลังเด่น (พิกเซลในรูป) */
    get glide() { return glide; },
    reset(plate: () => void) { plate(); patched = 0; live = 0; act = null; glide = 0; wait = 1.2; energy = new Map(); floats = []; poke = 0; splash = -1; nextSplash = 3; lead = 1; },
    tick(dt: number, cam: Cam, s: { done: boolean; explore: boolean; home: number; blocked: (x: number, y: number) => boolean }) {
      if (!s.done) return;
      if (patched < parts.under.length) { patchSome(70); return; }
      live = Math.min(1, live + dt / 1.2); poke = Math.max(0, poke - dt / 2.6); cooldown = Math.max(0, cooldown - dt); hiddenAt = s.blocked;
      if (splash >= 0) { splash += dt; if (splash > SPRAY + 1.6) { splash = -1; nextSplash = SPRAY_EVERY; } } else if ((nextSplash -= dt) <= 0) splash = 0;
      if (act) {
        act.t += dt;
        if (act.a.id === "chant") {
          if (!act.rang && act.t > 0.7) { act.rang = true; o.onChant?.(); }
          const spots: [number, number][] = [[868, 908], [932, 896], [655, 936], [752, 898], [704, 914], [806, 882]], due = Math.floor((act.t - 1) / 1.05);
          if (due >= 0 && due < spots.length && floats.length <= due) floats.push({ x: spots[due][0], y: spots[due][1], t: 0 });
        }
        if (act.t > act.a.len || (!act.tapped && s.explore && !canShow(act.a, cam, s.home, true, s.blocked))) { act = null; wait = 1.6; }
      } else if ((wait -= dt) <= 0) {
        const at = ACTS.findIndex((a) => a.id === last), next = ACTS.map((_, i) => ACTS[(at + 1 + i) % ACTS.length]).find((a) => canShow(a, cam, s.home, s.explore, s.blocked));
        if (next) begin(next, false); else wait = 1;
      }
      for (const f of floats) f.t += dt;
      const want = act && !s.explore && !act.tapped && act.a.top !== undefined && act.t < act.a.len - 0.6 ? Math.min(0, act.a.top - s.home) : 0;
      glide += (want - glide) * (1 - Math.exp(-dt * 1.5)); if (s.explore || Math.abs(glide) < 0.05) glide = s.explore ? 0 : want ? glide : 0;
      for (const a of ACTS) { const on = act?.a.id === a.id && act.t < a.len - 0.9 ? 1 : 0, e = energy.get(a.id) ?? 0; energy.set(a.id, clamp(e + (on ? dt / 0.7 : -dt / 0.8), 0, 1)); }
    },
    /** แตะตรงนี้ในภาพ (โหมดชมทั้งผืน) → กลุ่มนั้นเล่นเลย · คืน false = ไม่โดนใคร */
    tap(x: number, y: number): boolean {
      if (live < 1) return false;
      const near = (h: [number, number, number][]) => Math.min(9, ...h.map(([a, b, r]) => Math.hypot(x - a, y - b) / r));
      const own = [1, 0, 2].find((i) => { const b = boats[i], bx = b.x + b.dx, by = b.y + b.dy; return x > bx && x < bx + b.w && y > by && y < by + b.h; });
      if (near(RIVER) <= 1) { if (splash < 0 || splash > SPRAY) splash = 0; return true; }
      const list = [...ACTS.map((a) => [a.id === "boat" ? (own === undefined ? 9 : 0) : near(a.hit), a] as const), [near(ELEPHANT), null] as const].sort((p, q) => p[0] - q[0]);
      if (list[0][0] > 1) return false;
      const hit = list[0][1]; if (hit) { if (cooldown || (act?.a.id === hit.id && act.t < 2)) return true; cooldown = 0.4; if (hit.id === "boat" && own !== undefined) lead = own; begin(hit, true); } else poke = 1;
      return true;
    },
    /** คนพายของเรือลำที่ i (วาดต่อจากเรือทันที): ตัวโยก ไม้พายแกว่ง แขนตามไม้พาย · ถึงคิวทักทาย = มือบนปล่อยไม้มาโบก */
    drawRower(i: number, cam: Cam, t: number, b: BoatPose, sheet: WebGLTexture | null) {
      boats[i] = b;
      const r = rowing.rowers[i], ph = t * STROKE + i * 1.9, k = hail(i), [SW, SH] = rowing.size, lean = (Math.sin(ph) * 3.2 + 0.6) * RAD, swing = -Math.sin(ph) * 9 * RAD * (1 - k * 0.7);
      const turn = (p: Row, o: Row, a: number): Row => { const c = Math.cos(a), s = Math.sin(a), x = p[0] - o[0], y = p[1] - o[1]; return [o[0] + x * c - y * s, o[1] + x * s + y * c]; };
      // มือล่าง (จุดหมุนไม้พาย) เลื่อนตามตัว + กดลง/ยกขึ้นตามจังหวะ
      const body = turn(r.pivot, r.hip, lean), pivot = [r.pivot[0] + (body[0] - r.pivot[0]) * 0.6, r.pivot[1] + (body[1] - r.pivot[1]) * 0.6 - Math.cos(ph) * 2.2], sway = (p: Row) => { const q = turn(p, r.pivot, swing); return [q[0] + pivot[0] - r.pivot[0], q[1] + pivot[1] - r.pivot[1]]; };
      const sprite = (n: number, map: (p: Row) => Row) => {
        const [x, y, U, V, w, h] = rowing.sprites[n], at = (a: number, e: number): [number, number, number, number] => { const q = map([(x + a * w) / 3, (y + e * h) / 3]), m = afloat(b, q[0], q[1]); return [m[0], m[1], ((U + a * w) / SW) * AW, ((V + e * h) / SH) * AH]; };
        const A = at(0, 0), B = at(1, 0), C = at(0, 1), D = at(1, 1); put(...A); put(...B); put(...C); put(...B); put(...D); put(...C);
      };
      const arm = (a: Rower["arms"][number]) => {
        const S = turn(a.S, r.hip, lean), len = Math.hypot(a.H[0] - a.S[0], a.H[1] - a.S[1]), way = (r.wave + Math.sin(t * 6 + i) * 14) * RAD, hold = sway(a.H), wave = [S[0] + Math.cos(way) * len, S[1] + Math.sin(way) * len], q = a.low ? 0 : k, H = [hold[0] + (wave[0] - hold[0]) * q, hold[1] + (wave[1] - hold[1]) * q];
        const from = Math.atan2(a.H[1] - a.S[1], a.H[0] - a.S[0]), to = Math.atan2(H[1] - S[1], H[0] - S[0]), z = Math.max(0.6, Math.hypot(H[0] - S[0], H[1] - S[1]) / len), c0 = Math.cos(from), s0 = Math.sin(from), c1 = Math.cos(to), s1 = Math.sin(to);
        sprite(a.i, (p) => { const x = p[0] - a.S[0], y = p[1] - a.S[1], u = (x * c0 + y * s0) * z, v = -x * s0 + y * c0; return [S[0] + u * c1 - v * s1, S[1] + u * s1 + v * c1]; });
      };
      sprite(r.torso, (p) => turn(p, r.hip, lean));
      r.arms.filter((a) => a.low).forEach(arm); sprite(r.paddle, sway); r.arms.filter((a) => !a.low).forEach(arm);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, sheet); flush(cam, b.alpha, i === 1, true); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    },
    drawPieces(cam: Cam, t: number, done: boolean) {
      if (!done) return;
      const L = ease(live);
      for (const r of pieces) {
        if (r[2] > cam.y + cam.vh + 60 || r[2] + r[6] / PX < cam.y - 60) continue;
        const id = name(r), px = r[7], py = r[8];
        if (id === "leaf") {
          // ลมพัดเป็นระลอก: แต่ละใบแกว่งรอบโคนใบของตัวเอง จังหวะไม่พร้อมกัน
          const ph = px * 1.7 + py * 2.3, gust = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.55 - px * 0.006 + py * 0.003)) ** 2, a = (Math.sin(t * (2.1 + (ph % 1) * 0.9) + ph) * 7.5 + Math.sin(t * 4.3 + ph * 2) * 2.5) * gust;
          quad(r, (a * L + (r[9] ?? 0)) * RAD, 1, r.length > 9 ? L : 1); continue;
        }
        const b = BLOOM[id]; if (b) { const m = ease((Math.sin(t * 0.42 + b[1]) + 0.55) / 1.5) * L; flower(r, 1 - b[0] * m); continue; }
        if (FROND.test(id)) { const ph = px + r[1] * 0.13; quad(r, (Math.sin(t * 1.05 + ph) * 2.4 + Math.sin(t * 2.3 + ph * 2) * 0.8) * RAD * L); continue; }
        if (id === "ear") { const own = Math.max(0, Math.sin(t * 0.7)) ** 3, f = Math.max(own * 0.8, poke), k = f * Math.abs(Math.sin(t * 5)) * L; quad(r, k * 5 * RAD, 1 - k * 0.42); continue; }
        if (id === "ear2") { const own = Math.max(0, Math.sin(t * 0.6 + 2)) ** 3 * 0.8, f = Math.max(own, splash >= 0 && splash < SPRAY ? 0.9 : 0), k = f * Math.abs(Math.sin(t * 4.4)) * L; quad(r, k * 5 * RAD, 1 - k * 0.42); continue; }
        if (id === "tail") { quad(r, (Math.sin(t * 1.9) * 11 + 5 + poke * Math.sin(t * 9) * 16) * RAD * L); continue; }
        if (id === "trunk") { quad(r, (Math.sin(t * 0.9) * 3 - 2 - poke * 6) * RAD * L); continue; }
        if (id === "dogTail") { quad(r, Math.sin(t * 9) * (6 + 8 * Math.max(0, Math.sin(t * 0.6))) * RAD * L); continue; }
        const p = POSES[id]; quad(r, p ? p[1](t, Math.max(ease(energy.get(p[0]) ?? 0), shift(id, t))) * RAD * L : 0);
      }
      flush(cam, 1, false);
    },
    /** นก · ผีเสื้อ · ใบไม้ปลิว (วาดบนแผ่นบน หน่วยพิกเซลจอ) */
    drawCritters(c: CanvasRenderingContext2D, cam: Cam, t: number, dt: number, done: boolean, day = 1) {
      if (!done || !live) return;
      c.save(); c.globalAlpha = live;
      wakes(c, cam, t); spray(c, cam);
      // ผีเสื้อ นก ใบไม้ปลิว: เฉพาะกลางวัน (กลางคืนเป็นหิ่งห้อย)
      c.globalAlpha = live * day; if (day < 0.02) { c.restore(); return; }
      drift(c, cam, t, dt); flies(c, cam, t, (x) => (x - cam.x) * cam.z, (y) => (y - cam.y) * cam.z); birds(c, cam, t);
      c.restore();
    },
    /** คำพูด + สาธุ (อยู่หน้าช้างโลโก้) */
    drawSpeech(c: CanvasRenderingContext2D, cam: Cam) {
      const X = (x: number) => (x - cam.x) * cam.z, Y = (y: number) => (y - cam.y) * cam.z, fs = clamp(cam.z * 9.5, 14, 19);
      if (act) for (const l of act.a.lines) {
        const u = act.t - l.at, show = Math.min(ease(u / 0.25), ease((2.7 - u) / 0.3)); if (show <= 0) continue;
        bubble(c, o.say(l.key), X(l.x), Y(l.y), fs, show, cam.W);
      }
      if (act?.a.id === "boat") for (const i of order()) { const k = hail(i), p = hatOf(i); if (k > 0 && clearRow(i) && (act.tapped && i === lead || seen(p, cam, hiddenAt))) bubble(c, o.say("boat"), X(p[0]), Y(p[1]), fs, k, cam.W); }
      for (const f of floats) {
        const k = Math.min(ease(f.t / 0.5), ease((3.2 - f.t) / 1.2)); if (k <= 0) continue;
        c.save(); c.globalAlpha = k * 0.95; c.font = `500 ${fs}px ${o.font}`; c.textAlign = "left"; c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(13,43,71,.8)"; c.fillStyle = "#ffe9b0";
        const x = X(f.x) + Math.sin(f.t * 1.6 + f.x) * 7 - c.measureText(o.say("chant")).width / 2, y = Y(f.y) - f.t * 17; c.strokeText(o.say("chant"), x, y); c.fillText(o.say("chant"), x, y); c.restore();
      }
    },
  };

  function bubble(c: CanvasRenderingContext2D, text: string, x: number, y: number, fs: number, k: number, W: number) {
    if (!text) return;
    c.save(); c.font = `500 ${fs}px ${o.font}`;
    const tw = c.measureText(text).width, w = tw + fs * 1.5, h = fs * 2.1, left = clamp(x - w / 2, 6, Math.max(6, W - w - 6)) - x, tip = 9;
    c.translate(x, y - 4); c.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k); c.globalAlpha = k;
    const r = h / 2, T = -tip - h, tx = clamp(0, left + r + 2, left + w - r - 2);
    c.beginPath(); c.moveTo(left + r, T); c.arcTo(left + w, T, left + w, T + h, r); c.arcTo(left + w, T + h, left, T + h, r); c.lineTo(tx + 6, T + h); c.lineTo(0, 0); c.lineTo(tx - 6, T + h); c.arcTo(left, T + h, left, T, r); c.arcTo(left, T, left + w, T, r); c.closePath();
    c.fillStyle = "#fffaf0"; c.fill(); c.lineWidth = 1.6; c.lineJoin = "round"; c.strokeStyle = "#3a1f14"; c.stroke();
    // Safari บน iPhone ไม่ยอมจัดกลางให้ (ตัวหนังสือล้นขวา) → คิดจุดเริ่มเอง
    c.fillStyle = "#12395b"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(text, left + (w - tw) / 2, T + h / 2 + 1); c.restore();
  }
  /** วงน้ำที่ปลายพาย (จังหวะเดียวกับไม้จุ่มน้ำ) */
  function wakes(c: CanvasRenderingContext2D, cam: Cam, t: number) {
    c.save(); c.strokeStyle = "#d5e6f0"; c.lineCap = "round";
    rowing.rowers.forEach((r, i) => {
      const b = boats[i]; if (!b.alpha || !clearRow(i)) return;
      const [x, y] = afloat(b, r.tip[0], Math.min(r.tip[1], b.ay + b.h - 4)), X = (x - cam.x) * cam.z, Y = (y - cam.y) * cam.z, z = cam.z * (b.w / 374);
      if (X < -60 || X > cam.W + 60 || Y < -40 || Y > cam.H + 40) return;
      for (const lag of [0, 0.5]) { const u = (((t * STROKE + i * 1.9) / TAU + 0.25 + lag * 0.24) % 1 + 1) % 1; c.globalAlpha = live * b.alpha * 0.75 * (1 - u) ** 1.5; c.lineWidth = Math.max(1, 1.5 * z); c.beginPath(); c.ellipse(X, Y, (6 + u * 30) * z, (2 + u * 8) * z, 0, 0.25, Math.PI * 1.85); c.stroke(); }
    });
    c.restore();
  }
  /** ช้างในน้ำพ่นน้ำ */
  function spray(c: CanvasRenderingContext2D, cam: Cam) {
    if (splash < 0) return;
    const X = (x: number) => (x - cam.x) * cam.z, Y = (y: number) => (y - cam.y) * cam.z; if (Y(TRUNK[1]) < -20 || Y(TRUNK[1]) > cam.H + 150 * cam.z || X(TRUNK[0]) < -90 || X(TRUNK[0]) > cam.W + 90) return;
    c.save(); c.lineWidth = Math.max(0.8, 0.7 * cam.z); c.strokeStyle = "#5f93b8"; c.fillStyle = "#e3f1f9";
    for (let i = 0; i < 64; i++) {
      const u = splash - (i / 64) * SPRAY; if (u < 0 || u > 1.6) continue;
      const vx = Math.sin(i * 12.9) * 26 - 6, vy = -92 - Math.abs(Math.sin(i * 7.3)) * 34, x = TRUNK[0] + vx * u, y = TRUNK[1] + vy * u + 85 * u * u, land = SPRAY_LAND - Math.abs(vx) * 0.3, r = (1.1 + Math.abs(Math.sin(i * 3.7)) * 1.5) * cam.z;
      if (y > land) { const k = Math.min(1, (y - land) / 60); c.globalAlpha = live * (1 - k); c.beginPath(); c.ellipse(X(x), Y(land), r + k * 9 * cam.z, (r + k * 9 * cam.z) * 0.3, 0, 0, TAU); c.stroke(); continue; }
      c.globalAlpha = live * 0.95; c.beginPath(); c.ellipse(X(x), Y(y), r * 0.8, r * 1.15, 0, 0, TAU); c.fill(); c.stroke();
    }
    c.restore();
  }
  function flies(c: CanvasRenderingContext2D, cam: Cam, t: number, X: (x: number) => number, Y: (y: number) => number) {
    FLIES.forEach(([bx, by, col], i) => {
      const a = t * 0.5 + i * 2.1, x = X(bx + Math.sin(a) * 46 + Math.sin(a * 2.7) * 14), y = Y(by + Math.sin(a * 1.6) * 26 + Math.cos(a * 3.1) * 8), s = clamp(cam.z * 4.6, 6, 9);
      if (x < -20 || x > cam.W + 20 || y < -20 || y > cam.H + 20) return;
      const f = 0.25 + 0.75 * Math.abs(Math.sin(t * 9 + i)); c.save(); c.translate(x, y); c.rotate(Math.sin(a * 1.3) * 0.5); c.fillStyle = col; c.strokeStyle = "#3a1f14"; c.lineWidth = 1.2;
      for (const d of [-1, 1]) for (const [w, h, py, tilt] of [[1, 0.75, -0.35, 0.5], [0.72, 0.6, 0.5, -0.5]]) { c.beginPath(); c.ellipse(d * s * w * f * 0.85, py * s, s * w * f, s * h, d * tilt, 0, TAU); c.fill(); c.stroke(); }
      c.beginPath(); c.moveTo(0, -s * 0.9); c.lineTo(0, s * 0.8); c.lineWidth = 2; c.stroke(); c.restore();
    });
  }
  /** นก 3 ตัวบินผ่านทุก ~18 วินาที */
  function birds(c: CanvasRenderingContext2D, cam: Cam, t: number) {
    const span = 18, k = (t % span) / 9; if (k > 1) return;
    const lap = Math.floor(t / span), dir = lap % 2 ? -1 : 1, y0 = cam.H * (0.13 + ((lap * 0.37) % 1) * 0.12);
    for (let i = 0; i < 3; i++) {
      const u = k * (cam.W + 260) - 60 - i * 46, x = dir > 0 ? u : cam.W - u, y = y0 + (i === 1 ? -18 : i * 11) + Math.sin(t * 1.3 + i) * 7, f = Math.sin(t * 8 + i * 1.4), s = clamp(cam.W / 95, 9, 14);
      c.save(); c.translate(x, y); c.scale(dir, 1); c.lineJoin = c.lineCap = "round"; c.strokeStyle = "#3a1f14"; c.lineWidth = 1.5; c.fillStyle = "#fdf6e6";
      c.beginPath(); c.moveTo(s * 1.15, -s * 0.12); c.quadraticCurveTo(s * 0.5, -s * 0.5, -s * 0.5, -s * 0.05); c.lineTo(-s * 1.25, -s * 0.3); c.lineTo(-s * 1.1, s * 0.12); c.quadraticCurveTo(0, s * 0.5, s * 1.15, -s * 0.12); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(s * 0.35, -s * 0.12); c.quadraticCurveTo(-s * 0.1, -s * 1.25 * f, -s * 0.75, -s * 1.35 * f); c.quadraticCurveTo(-s * 0.5, -s * 0.5 * f, -s * 0.4, s * 0.02); c.closePath(); c.fillStyle = "#e9cf9a"; c.fill(); c.stroke(); c.restore();
    }
  }
  function drift(c: CanvasRenderingContext2D, cam: Cam, t: number, dt: number) {
    for (const f of fall) {
      f.y += f.v * dt * cam.H; f.x += (Math.sin(t * 1.1 + f.p) * 0.05 + 0.018) * dt; if (f.y > cam.H + 30 || f.x > 1.05) { f.y = -30 - Math.random() * cam.H * 0.5; f.x = Math.random(); }
      const r = f.r, w = r[5] / PX, h = r[6] / PX, s = clamp(cam.z, 0.9, 1.6); c.save(); c.translate(f.x * cam.W, f.y); c.rotate(Math.sin(t * 1.1 + f.p) * 1.1 + f.p); c.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(t * 0.9 + f.p))); c.drawImage(o.atlas, r[3], r[4], r[5], r[6], (-w * s) / 2, (-h * s) / 2, w * s, h * s); c.restore();
    }
  }
}
/** ใบไม้ปลิว: ใช้ใบที่ตัดจากภาพ */
const single = parts.pieces.filter((r) => parts.names[r[0]] === "leaf" && r[5] < 60 && r[6] < 60 && r[5] * r[6] > 900 && Math.max(r[5], r[6]) > 1.4 * Math.min(r[5], r[6]));
const fall = Array.from({ length: 7 }, (_, i) => ({ r: single[(i * 37) % single.length], x: Math.random(), y: -Math.random() * 900, v: 0.05 + Math.random() * 0.035, p: Math.random() * TAU }));
