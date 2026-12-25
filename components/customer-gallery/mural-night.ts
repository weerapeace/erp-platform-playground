// ============================================================
// กลางวันสลับกลางคืนของฉากเปิด Good Goods (เจ้าของเลือกแบบ C + ข้อ 1-4 · 2026-12-25)
//   อยู่หน้ากล่องครบ "กี่วินาที" (ตั้งในหลังบ้าน เริ่มต้น 8) → พระอาทิตย์ลับ พระจันทร์ขึ้น ภาพมืด ไฟติดทีละดวง → 20 วินาทีแล้วเช้า วนไป
//   ภาพมืด/แสงไฟ/เงาในน้ำ = คิดในการ์ดจอ (GLSL ข้างล่าง ใช้ร่วมกันทั้งพื้นหลัง เรือ คน) · ดวงไฟ โคมลอย กระทง หิ่งห้อย = วาดทับ
//   โหลดเฉพาะตอนเปิดใช้ · เทสต์ lib/__tests__/sample-gallery-night.test.ts
// ============================================================
import type { Cam } from "./mural-motion";

const TAU = Math.PI * 2, K = 1125 / 700, W0 = 1125, H0 = 2000;
/** วินาทีที่ใช้เปลี่ยน · อยู่กลางคืนนานเท่าไร */
export const TURN = 3.5, NIGHT = 20;
const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
/** 0 = กลางวัน · 1 = กลางคืน */
export function nightAt(t: number, after: number): number {
  const u = Math.max(0, t) % (after + TURN + NIGHT + TURN);
  return u < after ? 0 : u < after + TURN ? ease((u - after) / TURN) : u < after + TURN + NIGHT ? 1 : 1 - ease((u - after - TURN - NIGHT) / TURN);
}

/** แนวไฟ (พิกัดในภาพที่กว้าง 700): ชายคาบ้าน 2 หลังบน · รั้วริมน้ำ · ศาลา (เว้นป้าย) · บ้านขวา · บ้านสานกระเป๋า · ตลิ่งขวา · ราวสะพาน · ตลิ่งซ้าย · ท่าน้ำ */
const LINES: [number, number][][] = [
  [[0, 164], [59, 158]], [[69, 177], [131, 169]], [[147, 146], [203, 139]],
  [[16, 311], [74, 321], [122, 327], [153, 335], [184, 342], [220, 361]],
  [[447, 234], [492, 237]], [[584, 237], [625, 237], [700, 225]], [[553, 391], [630, 412], [700, 430]],
  [[0, 580], [35, 584], [97, 531], [143, 565], [313, 544]],
  [[310, 450], [330, 467], [377, 485], [412, 490], [440, 499], [437, 519], [453, 532], [487, 543], [510, 548], [527, 562]],
  [[421, 663], [450, 645], [483, 630], [517, 621], [543, 618], [573, 618], [607, 623], [637, 627]],
  [[187, 828], [262, 816], [331, 800], [400, 786], [453, 764], [450, 748]],
  [[447, 1062], [500, 1077], [562, 1096], [590, 1103]],
];
/** แสงอุ่นในบ้าน ศาลา โบสถ์ เพิง ท่าน้ำ ช้าง 2 ตัว [x, y, รัศมี] */
const GLOWS = [[58, 592, 40], [133, 592, 40], [225, 592, 84], [560, 300, 84], [538, 236, 56], [630, 445, 84], [435, 152, 54], [262, 195, 54], [55, 178, 44], [165, 160, 44], [560, 1055, 84], [620, 1130, 74], [430, 420, 74], [580, 745, 84]];
/** พระอาทิตย์/พระจันทร์อยู่บนฟ้าในภาพ (ช่องว่างระหว่างเมฆกับหลังคาโบสถ์ · พิกัด 1125) เห็นตอนภาพเลื่อนขึ้นไปบนสุด */
const SKY_AT = [675, 77], SKY_SIZE = 1.35, SKY_DIP = 34;
/** กระทง: จุดบนน้ำที่ไม่ทับเรือ [x, y] ลอยวนเบา ๆ รอบจุด (รัศมี KR_X, KR_Y) */
export const KRATHONG: readonly [number, number][] = [[95, 1622], [190, 1636], [300, 1618], [400, 1640], [505, 1618], [610, 1636], [690, 1618], [615, 918], [735, 1345], [830, 1330], [635, 838]];
export const KR_X = 22, KR_Y = 6;

/** ดวงไฟทุกดวง [x, y ในภาพ, จังหวะติด/กะพริบ 0..1] ห่างเท่ากันตามแนว */
export const BULBS: readonly [number, number, number][] = LINES.flatMap((line) => {
  const out: [number, number, number][] = [], gap = 12; let left = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); let q = left;
    for (; q <= d; q += gap) out.push([(a[0] + ((b[0] - a[0]) * q) / d) * K, (a[1] + ((b[1] - a[1]) * q) / d) * K, 0]);
    left = q - d;
  }
  return out;
}).map(([x, y], i) => [x, y, (i * 0.618) % 1]);

/** ใช้ในทุก shader: night(สีที่คูณความโปร่งแล้ว, ความโปร่ง, จุดในภาพ) · ไม่เปิดใช้ = NO_NIGHT */
export const NIGHT_GLSL = `uniform sampler2D uLight; uniform float uN; uniform vec3 uLamp[3];
vec3 night(vec3 d, float a, vec2 p){ if(uN<=0.) return d;
 vec3 l=texture2D(uLight,p/vec2(${W0}.,${H0}.)).rgb;
 for(int i=0;i<3;i++){ vec2 e=(p-uLamp[i].xy)/vec2(230.,150.); float f=max(0.,1.-dot(e,e)); l+=vec3(.62,.42,.22)*f*f*uLamp[i].z; }
 vec3 k=mix(vec3(dot(d,vec3(.3,.59,.11))),d,.72)*vec3(.23,.31,.53)+vec3(.004,.012,.035)*a+d*l*1.55+l*l*.16*a;
 return mix(mix(d,k,uN),d*vec3(1.05,.72,.55),uN*(1.-uN)*2.2); }
/* เงาไฟทอดลงน้ำ */
vec3 nightWater(vec2 p, float t){ if(uN<=0.) return vec3(0.); vec3 r=vec3(0.);
 for(int i=1;i<8;i++){ float f=float(i); r+=texture2D(uLight,(p+vec2(sin(p.y*.16+t*2.+f)*5.,-f*17.))/vec2(${W0}.,${H0}.)).rgb*(1.-f/8.); }
 return r*uN*vec3(.17,.12,.06)*(.55+.45*sin(p.y*.32+sin(p.x*.06+t)*2.)); }`;

const canvas = (w: number, h: number) => { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; return [cv, cv.getContext("2d")!] as const; };
/** ชิ้นที่วาดไว้ก่อน (ละเอียด 2 เท่า จุดกลางอยู่กลางแผ่น) */
const stamp = (half: number, draw: (c: CanvasRenderingContext2D) => void) => { const [cv, c] = canvas(half * 4, half * 4); c.scale(2, 2); c.translate(half, half); c.lineJoin = "round"; draw(c); return cv; };
const halo = (c: CanvasRenderingContext2D, x: number, y: number, r: number, stops: [number, string][]) => { const g = c.createRadialGradient(x, y, 0, x, y, r); for (const [k, v] of stops) g.addColorStop(k, v); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, TAU); };

function lightMap(): HTMLCanvasElement {
  const [cv, c] = canvas(W0 / 2 | 0, H0 / 2); c.fillStyle = "#000"; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = "lighter";
  const dot = (x: number, y: number, r: number, a: number) => halo(c, x / 2, y / 2, r / 2, [[0, `rgba(255,176,84,${a})`], [0.35, `rgba(230,130,48,${a * 0.45})`], [1, "rgba(160,70,20,0)"]]);
  for (const [x, y, r] of GLOWS) dot(x * K, y * K, r * K, 0.62);
  for (const [x, y] of BULBS) dot(x, y, 56, 0.26);
  return cv;
}

const sprites = () => ({
  bulb: stamp(14, (c) => { halo(c, 0, 0, 13, [[0, "rgba(255,214,130,.95)"], [0.3, "rgba(255,170,70,.5)"], [1, "rgba(255,140,40,0)"]]); disc(c, 0, 0, 2.6); c.fillStyle = "#fff3c9"; c.fill(); }),
  fly: stamp(9, (c) => halo(c, 0, 0, 9, [[0, "rgba(226,255,140,1)"], [0.25, "rgba(200,245,90,.5)"], [1, "rgba(190,240,80,0)"]])),
  /** โคมลอย สูง ~26 */
  lantern: stamp(44, (c) => {
    halo(c, 0, 0, 42, [[0, "rgba(255,170,70,.55)"], [1, "rgba(255,120,30,0)"]]);
    c.beginPath(); c.moveTo(-9, -11); c.quadraticCurveTo(0, -17, 9, -11); c.lineTo(7, 11); c.lineTo(-7, 11); c.closePath();
    const g = c.createLinearGradient(0, -14, 0, 11); g.addColorStop(0, "#e8893a"); g.addColorStop(1, "#ffe9a8"); c.fillStyle = g; c.fill(); c.strokeStyle = "#8a4a1c"; c.lineWidth = 1.1; c.stroke();
    c.globalAlpha = 0.35; c.beginPath(); c.moveTo(-3, -14); c.lineTo(-2.4, 11); c.moveTo(3, -14); c.lineTo(2.4, 11); c.stroke();
  }),
  /** กระทง กว้าง ~28 */
  krathong: stamp(44, (c) => {
    halo(c, 0, -6, 38, [[0, "rgba(255,186,90,.55)"], [1, "rgba(255,140,40,0)"]]);
    c.strokeStyle = "#1d3019"; c.lineWidth = 1; c.fillStyle = "#5d8f50";
    for (let i = -2; i < 3; i++) { c.beginPath(); c.moveTo(i * 5 - 4, 1); c.lineTo(i * 6, -8 + Math.abs(i)); c.lineTo(i * 5 + 4, 1); c.closePath(); c.fill(); c.stroke(); }
    c.beginPath(); c.ellipse(0, 1, 14, 4.6, 0, 0, TAU); c.fillStyle = "#456f3d"; c.fill(); c.stroke();
    for (const [x, y, f] of [[-6, -2, "#e9a13b"], [6, -2, "#e9a13b"], [0, -3, "#e48aa0"]] as const) { disc(c, x, y, 3.2); c.fillStyle = f; c.fill(); c.stroke(); }
    c.fillStyle = "#fdf6e6"; c.fillRect(-1, -12, 2, 8); c.beginPath(); c.ellipse(0, -14.5, 1.8, 3.6, 0, 0, TAU); c.fillStyle = "#fff1b8"; c.fill();
  }),
  sun: stamp(80, (c) => {
    halo(c, 0, 0, 76, [[0, "rgba(255,205,90,.75)"], [0.35, "rgba(255,205,90,.5)"], [1, "rgba(255,205,90,0)"]]);
    c.fillStyle = "#e3a93c"; c.strokeStyle = "#5a3413"; c.lineWidth = 1.3;
    for (let i = 0; i < 16; i++) { c.save(); c.rotate((i * TAU) / 16); const l = i % 2 ? 34 : 40; c.beginPath(); c.moveTo(-4.6, -25.5); c.quadraticCurveTo(-1.3, -31, 0, -l); c.quadraticCurveTo(1.3, -31, 4.6, -25.5); c.fill(); c.stroke(); c.restore(); }
    disc(c, 0, 0, 26); c.fillStyle = "#f6c552"; c.fill(); c.stroke(); disc(c, 0, 0, 20); c.strokeStyle = "#c98a26"; c.stroke();
  }),
  moon: stamp(110, (c) => {
    halo(c, 0, 0, 108, [[0, "rgba(214,230,255,.6)"], [0.25, "rgba(200,220,255,.4)"], [1, "rgba(150,190,255,0)"]]);
    disc(c, 0, 0, 26); c.fillStyle = "#fbf3d9"; c.fill(); c.strokeStyle = "#d9c48b"; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = "rgba(202,186,140,.5)"; for (const [x, y, r] of [[-9, -6.5, 5.7], [8, 2.6, 7.3], [-4, 11.7, 4.2], [5, -13, 3.1]]) { disc(c, x, y, r); c.fill(); }
  }),
});

export type Night = ReturnType<typeof createNight>;
/** at = เริ่มนับต่อจากวินาทีนี้ (กลับจากอัลบั้ม) · onDark = มืด/สว่างแล้ว (กล่องกลางจอเรืองแสงตาม) */
export function createNight(gl: WebGLRenderingContext, o: { after: number; at?: number; onDark?: (dark: boolean) => void }) {
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lightMap());
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  const art = sprites(), locs = new Map<WebGLProgram, (WebGLUniformLocation | null)[]>(), lamps = new Float32Array(9);
  const sky = Array.from({ length: 14 }, (_, i) => ({ x: (i * 0.618 + 0.07) % 1, y: Math.random(), s: 0.45 + Math.random() * 0.6, p: Math.random() * TAU }));
  const flies = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * TAU }));
  let t = o.at ?? 0, n = nightAt(t, o.after), dark: boolean | null = null;

  return {
    get t() { return t; },
    get n() { return n; },
    reset() { t = 0; n = 0; },
    tick(dt: number, running: boolean) { if (running) t += dt; n = nightAt(t, o.after); if (n > 0.5 !== dark) { dark = n > 0.5; o.onDark?.(dark); } },
    /** ตะเกียงบนเรือ (ส่องเรือ คนพาย และน้ำรอบ ๆ) */
    lamp(i: number, x: number, y: number, on: number) { lamps.set([x, y, on * (0.94 + 0.06 * Math.sin(t * 5 + i * 2))], i * 3); },
    /** ส่งค่าให้ shader ที่กำลังใช้อยู่ */
    apply(p: WebGLProgram) {
      let l = locs.get(p); if (!l) locs.set(p, (l = ["uLight", "uN", "uLamp"].map((k) => gl.getUniformLocation(p, k))));
      gl.uniform1i(l[0], 4); gl.uniform1f(l[1], n); gl.uniform3fv(l[2], lamps);
    },
    /** วาดทับภาพ (ใต้ดอกไม้ ช้างโลโก้ และคำพูด) */
    draw(c: CanvasRenderingContext2D, cam: Cam, show: number) {
      const { W, H, z } = cam, X = (x: number) => (x - cam.x) * z, Y = (y: number) => (y - cam.y) * z;
      const put = (im: HTMLCanvasElement, x: number, y: number, s: number, a: number, rot = 0) => {
        const w = (im.width / 2) * s; if (a <= 0.01 || x < -w || x > W + w || y < -w || y > H + w) return;
        c.globalAlpha = Math.min(1, a) * show; if (!rot) { c.drawImage(im, x - w / 2, y - w / 2, w, w); return; }
        c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(im, -w / 2, -w / 2, w, w); c.restore();
      };
      c.save();
      // พระอาทิตย์คล้อยลงจาง ๆ แล้วพระจันทร์ขึ้นแทนที่เดิม
      const big = W < H ? 1 : 1.25, u = ease(n * 2 - 1), d = ease(n * 2);
      if (n < 1) put(art.sun, X(SKY_AT[0]), Y(SKY_AT[1] + d * SKY_DIP), SKY_SIZE * z, 1 - d, t * 0.1);
      if (n) put(art.moon, X(SKY_AT[0]), Y(SKY_AT[1] + (1 - u) * SKY_DIP), SKY_SIZE * z, u);
      if (n) {
        const s = Math.min(2, Math.max(0.75, z));
        for (const [x, y, p] of BULBS) put(art.bulb, X(x), Y(y), s, ease((n - 0.3 - p * 0.5) * 6) * (0.86 + 0.14 * Math.sin(t * 2 + p * 20)));
        KRATHONG.forEach(([x, y], i) => put(art.krathong, X(x + Math.sin(t * 0.22 + i * 1.7) * KR_X), Y(y + Math.sin(t * 0.9 + i * 2.1) * KR_Y), 0.95 * s, n));
        // โคมลอยขึ้นช้า ๆ (เลื่อนตามกล้องนิดหน่อย ให้ดูอยู่ไกล)
        for (const q of sky) { const y = (((q.y - t * 0.02 * q.s - (cam.y * z * 0.25) / H) % 1) + 1) % 1; put(art.lantern, (q.x + Math.sin(t * 0.3 + q.p) * 0.02) * W, y * (H + 80) - 40, q.s * big, n * Math.min(1, y * 5, (1 - y) * 4) * 0.95, Math.sin(t * 0.5 + q.p) * 0.07 || 0.001); }
        for (const f of flies) put(art.fly, (f.x + Math.sin(t * 0.35 + f.p) * 0.06) * W, (f.y + Math.cos(t * 0.28 + f.p) * 0.05) * H, 1, n * Math.max(0, Math.sin(t * 1.3 + f.p * 3)));
      }
      c.restore();
    },
  };
}
