// ============================================================
// ฉากเปิดจาก "รูปจริง" (Good Goods · รูปจากเจ้าของ 2026-12-24) — ใช้รูปทั้งใบ ไม่วาดใหม่ แล้วทำให้ขยับด้วย WebGL
//   น้ำไหล · เรือ 3 ลำแล่นจริง (ตัดออกจากรูป + เติมน้ำด้านหลังไว้แล้ว) · คน/ช้าง/ควาย/บัว/ต้นไม้/เมฆ ขยับในที่ (ดัดรูปด้วยตาข่ายจุด)
//   ช้างโลโก้ตัวใหญ่เดินเข้ามาตอนจบ ยืนบนกล่องกลางจอ
//   เปิดครั้งแรก: ดอกประจำยามลอยนำ ลายเส้นค่อย ๆ มีสี · ดอกประจำยามสีทองร่วงลงมา
//   ภาพแปลงเป็นเวกเตอร์สีเรียบแล้ว (เจ้าของเลือกแบบ A 2026-12-24 · scripts/mural-vector.ts + mural-finish.ts)
//   แบบขยับ 2 แบบ (ทีมเลือกในหน้าตั้งค่า): "parts" = ชิ้นขยับจริง ผลัดกันเด่น (mural-motion.ts) · "soft" = แบบเดิม ดัดรูปด้วยตาข่ายจุด (WARPS)
//   กลางวันสลับกลางคืนเอง (mural-night.ts) โหลดเฉพาะตอนทีมเปิดใช้
//   ไฟล์: public/customer-gallery/good-goods/{plate,plate-hd,boats,mask}.webp (วิธีทำใหม่ = docs/sample-customer-gallery.md)
//   เครื่องที่ไม่มี WebGL = คืน null → ผู้เรียกใช้ฉากวาดเดิม
// ============================================================
import { GG_ELEPHANT, GG_ELEPHANT_H, GG_ELEPHANT_W } from "./good-goods-logo";
import type { BoatPose, Cam, Motion } from "./mural-motion";
import { makeTour, type Tour } from "./mural-tour";
import type { Scene, SceneOptions, ScenePhase } from "./scene";

const W0 = 1125, H0 = 2000, PAN = 6.4, TAU = Math.PI * 2, DIR = "/customer-gallery/good-goods/";
/** ตำแหน่งเรือในรูป + ในแผ่นเรือ (ay) · tx/ty = ระยะแล่น · s = รอบ (วินาที) */
const SHEET_W = 424, SHEET_H = 565;
const BOATS = [
  { x: 545, y: 1780, w: 310, h: 157, ay: 0, tx: -24, ty: 0, s: 34, p: 0 },   // เรือผลไม้: จอดล่างข้างท่าน้ำ (ที่เดิมเป็นช้างในน้ำ)
  { x: 482, y: 1398, w: 374, h: 180, ay: 161, tx: 0, ty: 0, s: 30, p: 1.6 },   // เรือกระเป๋า good goods: แล่นขวาไปซ้ายวนไม่จบ (CRUISE)
  { x: 66, y: 1680, w: 424, h: 216, ay: 345, tx: 34, ty: -9, s: 26, p: 3.1 },
];
/** ความเร็วเรือกระเป๋า (พิกเซลในรูป/วินาที) */
const CRUISE = 36;
/** ฉากเปิดที่ออกแบบไว้ยาวเท่านี้ (วินาที) — ตั้งสั้น/ยาวกว่า = เร่ง/ผ่อนทั้งชุด */
const INTRO = PAN + 1.8;
/** ใบบัวแบน/หลังควาย — เรือลอยทับได้ · ต้นไม้ กอบัว คน บังเรือ (ดูจากแผ่นน้ำ mask) */
const UNDER = [[340, 1475, 34, 24], [280, 1441, 44, 28], [202, 1498, 42, 27], [126, 1508, 24, 15], [62, 1488, 42, 26], [915, 1507, 32, 20], [430, 1380, 120, 32]];
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

// จุดขยับในที่: [ศูนย์กลาง x,y, รัศมี x,y, แกว่ง x, แกว่ง y, ความเร็ว, จังหวะ, 1 = ใบไม้ (พลิ้วเป็นคลื่น)] — นุ่มหายไปที่ขอบวงรี
type Warp = [number, number, number, number, number, number, number, number, 1?];
const WARPS: Warp[] = [
  // ช้างในรูป: งวง หัว หาง
  [759, 700, 30, 48, 9, 0, 1.1, 0], [735, 632, 48, 46, 2, 2.6, 1.1, 0.6], [588, 690, 24, 40, 7, 0, 2.1, 1],
  // ควาย
  [630, 1312, 105, 62, 0, 3, 1.0, 0], [435, 1362, 120, 62, 0, 2.8, 0.9, 2], [632, 1738, 95, 52, 2, 3, 1.1, 4], [932, 1212, 150, 86, 2, 3, 0.95, 1],
  // เมฆ
  [365, 95, 150, 60, 16, 1, 0.32, 0], [536, 165, 95, 38, 13, 1, 0.4, 2], [845, 95, 115, 52, 11, 1, 0.3, 4],
  // บัว
  [140, 1364, 55, 50, 5, 1, 1.2, 0], [260, 1322, 42, 50, 6, 1, 1.1, 1.4], [185, 1322, 55, 48, 5, 1, 0.9, 2.2], [910, 1445, 48, 44, 5, 1, 1.1, 3], [884, 1398, 42, 38, 5, 1, 1.2, 0.8],
  [1062, 1318, 36, 36, 5, 1, 1, 2], [200, 1928, 70, 60, 6, 1.6, 1, 1], [42, 1835, 36, 60, 7, 1, 1.1, 2.6], [380, 1902, 38, 50, 6, 1, 1.2, 0.4],
  // ต้นไม้ ใบตอง พุ่มกาแฟ
  [340, 205, 62, 72, 9, 2, 1.1, 1, 1], [85, 105, 80, 60, 7, 2, 0.8, 0, 1], [1075, 460, 85, 95, 10, 3, 1, 0, 1], [265, 655, 85, 60, 9, 3, 1.1, 2, 1], [1075, 1590, 85, 95, 10, 3, 1, 3, 1],
  [475, 780, 95, 110, 9, 3, 0.9, 1, 1], [65, 640, 105, 95, 9, 3, 0.95, 2, 1], [1045, 1420, 115, 115, 9, 3, 0.9, 0, 1], [1010, 125, 130, 95, 9, 3, 0.8, 2, 1], [1090, 250, 50, 90, 6, 2, 0.9, 1, 1],
  [905, 680, 55, 55, 7, 2, 1.2, 1, 1], [455, 465, 48, 60, 5, 2, 1.1, 0, 1], [595, 500, 40, 60, 4, 2, 1.2, 2, 1], [660, 500, 36, 55, 4, 2, 1, 1, 1], [90, 1300, 45, 40, 6, 1, 1.2, 2, 1],
  [28, 385, 45, 40, 5, 1, 1.1, 1, 1], [655, 1195, 36, 36, 5, 1, 1.4, 0, 1], [1080, 1110, 34, 45, 5, 1, 1.4, 1, 1],
  // คนริมบน: คนเทกาแฟ เด็กกับหมา ผู้หญิง 2 คนคัดเมล็ด คนเก็บกาแฟ
  [80, 442, 26, 26, 3, 4, 2.2, 0], [117, 402, 24, 24, 1.5, 2, 1.1, 0.5], [175, 450, 16, 18, 1, 2, 1.6, 1], [232, 463, 13, 13, 4, 1, 5.5, 0],
  [312, 420, 26, 26, 2, 2, 1.2, 0], [365, 418, 26, 26, -2, 2, 1.2, 1.2], [326, 468, 22, 18, 3, 3, 2.4, 0], [358, 468, 20, 18, -3, 3, 2.4, 1.6],
  [568, 474, 20, 24, 3, 4, 1.7, 0], [541, 480, 18, 20, 1.5, 1.5, 1.1, 1], [676, 456, 24, 18, 4, 2, 1.7, 2], [705, 442, 20, 22, 1.5, 1.5, 1.1, 0], [404, 325, 18, 20, 2, 1.5, 1.3, 1], [472, 312, 18, 20, -2, 1.5, 1.3, 0],
  // คนข้างช้าง + คนนั่งสาน
  [795, 716, 22, 24, 2.5, 1, 1.1, 0], [847, 722, 22, 24, -2.5, 1, 1.1, 0.9], [882, 797, 18, 20, 2, 1.5, 2.6, 0], [962, 788, 22, 24, 2, 2, 1.3, 0], [985, 804, 18, 16, 3, 3, 2.3, 1], [1021, 740, 20, 22, 2, 1.5, 1.2, 2], [1062, 745, 20, 22, -2, 1.5, 1.2, 1],
  // ตักบาตร
  [652, 962, 18, 24, 1.4, 1.6, 0.9, 0], [707, 940, 18, 24, 1.4, 1.6, 0.9, 0.7], [755, 920, 18, 24, 1.4, 1.6, 0.9, 1.4], [808, 908, 18, 24, 1.4, 1.6, 0.9, 2.1], [650, 1050, 26, 50, 3, 0, 1.1, 1], [705, 1025, 26, 50, 3, 0, 1.1, 2], [752, 1003, 26, 50, 3, 0, 1.1, 3],
  [864, 940, 30, 30, -2.5, 4, 0.9, 0], [932, 925, 26, 28, -2.5, 4, 0.9, 1.2], [1012, 912, 22, 26, 2, 1.5, 1, 0], [1072, 915, 22, 26, -2, 1.5, 1, 1], [1050, 978, 18, 20, 3, 1.5, 1.7, 2],
  // เรือนสานกระเป๋า
  [280, 968, 22, 24, 2, 2, 1.1, 0], [345, 950, 22, 24, 2, 2, 1.1, 1.3], [414, 948, 22, 24, -2, 2, 1.1, 2.5], [298, 1012, 26, 20, 3, 3, 2.4, 0], [358, 1002, 24, 18, 3, 3, 2.4, 1.2], [400, 1000, 24, 20, -3, 3, 2.4, 2.2], [375, 922, 20, 30, 4, 0, 1.4, 0],
  [497, 1078, 22, 24, 2, 2, 1.1, 0], [546, 1086, 18, 18, 3, 5, 2.1, 1],
  // คนหน้าบ้าน + เด็ก
  [68, 1108, 20, 24, 2, 1.5, 1.2, 0], [128, 1106, 20, 24, -2, 1.5, 1.2, 0.8], [234, 1126, 22, 24, 2, 1.5, 1.2, 1.6], [268, 1186, 22, 18, 4, 4, 1.8, 0], [342, 1136, 22, 24, -2, 1.5, 1.2, 2.2], [360, 1195, 26, 30, 4, 1, 1.4, 1],
  [455, 1206, 20, 22, 2.5, 1.5, 1.6, 0], [484, 1250, 18, 14, 3, 4, 2.4, 0], [512, 1234, 20, 20, -2, 2.5, 1.6, 1],
  // ท่าน้ำ
  [833, 1592, 20, 22, 2, 1.5, 1.3, 0], [797, 1638, 18, 22, 4, 5, 2, 0], [972, 1592, 24, 26, -2, 2, 1.1, 1], [958, 1690, 34, 34, 4, 1, 1.4, 0], [986, 1792, 24, 26, 2, 2, 1.1, 2], [1058, 1730, 24, 26, -2, 2, 1.1, 0], [942, 1848, 18, 20, 7, 5, 3.4, 0], [912, 1862, 20, 20, 2, 1.5, 1.7, 1], [1036, 1874, 20, 20, -2.5, 1.5, 1.7, 2], [1090, 1842, 28, 32, 4, 1, 1.4, 2],
];
// ตาข่ายจุดสำหรับดัดรูป (ช่องละ ~7.5 พิกเซล)
const NX = 150, NY = 266;

const VERT = `attribute vec2 a, b; uniform vec4 uCam; varying vec2 v, d;
void main(){ v=a; d=b; vec2 s=(v-uCam.xy)/uCam.zw; gl_Position=vec4(s.x*2.-1., 1.-s.y*2., 0., 1.); }`;
/** ไม่ใช้กลางคืน = สีเดิม */
const NO_NIGHT = "vec3 night(vec3 d, float a, vec2 p){ return d; } vec3 nightWater(vec2 p, float t){ return vec3(0.); }";
/** ค้างที่เวลาไหนตอนเข้าอัลบั้ม → กลับมาต่อจากเดิม */
let kept = 0;
const fragBg = (dark: string) => `precision highp float; varying vec2 v, d; uniform sampler2D uImg, uMask; uniform float uT, uIntro; uniform vec3 uR[8]; uniform vec2 uF[40];
${dark}
const vec2 S=vec2(${W0}.,${H0}.);
void main(){ vec2 p=v;
 float w=texture2D(uMask,v/S).r;
 vec2 wave=vec2(sin(v.y*.045+uT*1.3)+.5*sin(v.x*.03-uT*.8), .8*sin(v.x*.05+uT*1.1)+.5*sin(v.y*.07-uT*1.5))*2.1;
 float glint=0.;
 for(int i=0;i<8;i++){ if(uR[i].z<0.) continue; vec2 e=(v-uR[i].xy)*vec2(1.,2.2); float l=length(e), r=uR[i].z*95., b=exp(-pow((l-r)/11.,2.))*max(0.,1.-uR[i].z/1.7); wave+=normalize(e+.001)*b*7.; glint+=b*.22; }
 p-=d+wave*w;
 // ปลายทางต้องเป็นน้ำด้วย ขอบฝั่ง/คนริมน้ำจะได้ไม่ถูกลากมา
 float w2=texture2D(uMask,p/S).r; p=mix(v-d,p,w2);
 vec3 c=texture2D(uImg,p/S).rgb;
 float shine=pow(max(0.,sin(v.x*.018+v.y*.011-uT*.55)*sin(v.y*.03-v.x*.007+uT*.35)),6.);
 c+=w*w2*(shine*.13+glint)*vec3(.75,.9,1.);
 c=night(c,1.,v); if(w*w2>.02) c+=nightWater(v,uT)*w*w2;
 if(uIntro>=0.){ float m=0.; for(int i=0;i<40;i++){ float g=uIntro-float(i)*.18; if(g<0.) break; vec2 e=v-uF[i]; float an=atan(e.y,e.x); float R=(g*190.+16.)*(1.+.05*sin(an*8.+float(i))); m=max(m,smoothstep(0.,9.,R-length(e))); }
  m=max(m,smoothstep(${(PAN + 0.5).toFixed(1)},${(PAN + 1.6).toFixed(1)},uIntro));
  float ink=texture2D(uMask,v/S).g; c=mix(mix(vec3(.42,.25,.13),vec3(.965,.91,.80),ink),c,m); }
 gl_FragColor=vec4(c,1.); }`;
/** ส่วนของเรือที่อยู่หลังต้นไม้ กอบัว คน ไม่ต้องโชว์ (ใช้กับเรือและคนพาย) */
const HIDE = `k=smoothstep(.12,.5,texture2D(uMask,w/vec2(${W0}.,${H0}.)).r);
${UNDER.map(([x, y, a, b]) => `  k=max(k,step(length((w-vec2(${x}.,${y}.))/vec2(${a}.,${b}.)),1.));`).join("\n")}`;
const fragBoat = (dark: string) => `precision highp float; varying vec2 q, w; uniform sampler2D uImg, uMask; uniform vec4 uUv; uniform float uA, uHide;
${dark}
void main(){ vec4 c=texture2D(uImg,uUv.xy+q*uUv.zw); float k=1.;
 if(uHide>.5){ ${HIDE} }
 gl_FragColor=vec4(night(c.rgb*c.a,c.a,w),c.a)*uA*k; }`;
const VERT_BOAT = `attribute vec2 a; uniform vec4 uRect, uCam; uniform vec3 uMove; varying vec2 q, w;
void main(){ q=a; vec2 h=uRect.zw*vec2(.5,.85), l=a*uRect.zw-h; float s=sin(uMove.z), c=cos(uMove.z); vec2 v=uRect.xy+h+uMove.xy+vec2(l.x*c-l.y*s,l.x*s+l.y*c); w=v; vec2 g=(v-uCam.xy)/uCam.zw; gl_Position=vec4(g.x*2.-1.,1.-g.y*2.,0.,1.); }`;

const loaded = new Map<string, Promise<HTMLImageElement>>();
const image = (name: string) => {
  let p = loaded.get(name);
  if (!p) { p = new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { loaded.delete(name); no(new Error(name)); }; i.src = DIR + name; }); loaded.set(name, p); }
  return p;
};

/** ดอกประจำยาม (ลายไทยโบราณ) วาดเอง 3 แบบ: 4 กลีบแหลม · 4 กลีบมนมีกลีบแทรก · 8 กลีบ */
export function thaiFlower(kind: number, size: number): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const c = cv.getContext("2d")!, R = size / 2 - 3;
  c.translate(size / 2, size / 2);
  const petal = (len: number, wide: number, round: number) => { c.beginPath(); c.moveTo(0, -R * 0.12); c.bezierCurveTo(-wide * 1.25, -len * 0.34, -wide * (0.75 + round), -len * 0.74, 0, -len); c.bezierCurveTo(wide * (0.75 + round), -len * 0.74, wide * 1.25, -len * 0.34, 0, -R * 0.12); c.closePath(); };
  const ring = (n: number, off: number, len: number, wide: number, round: number, a: string, b: string) => {
    for (let i = 0; i < n; i++) {
      c.save(); c.rotate(off + (i / n) * TAU); petal(len, wide, round);
      const g = c.createLinearGradient(-wide, -len, wide, 0); g.addColorStop(0, a); g.addColorStop(1, b);
      c.fillStyle = g; c.fill(); c.strokeStyle = "#fff6dc"; c.lineWidth = size * 0.018; c.stroke();
      c.beginPath(); c.moveTo(-size * 0.011, -R * 0.26); c.lineTo(0, -len * 0.62); c.lineTo(size * 0.011, -R * 0.26); c.fillStyle = "#fff6dc"; c.fill();
      c.restore();
    }
  };
  if (kind === 2) { ring(4, Math.PI / 4, R * 0.8, R * 0.25, 0.1, "#c99a3c", "#97681a"); ring(4, 0, R, R * 0.27, 0, "#e3bd62", "#ad7d25"); }
  else { ring(4, Math.PI / 4, R * 0.64, R * 0.2, 0, "#b98a30", "#8b5f17"); ring(4, 0, R, R * 0.36, kind ? 0.28 : 0, "#e6c26a", "#a87721"); }
  const dot = (x: number, y: number, r: number, f: string) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = f; c.fill(); };
  dot(0, 0, R * 0.27, "#fff6dc"); dot(0, 0, R * 0.21, "#b98529");
  if (kind === 1) for (let i = 0; i < 4; i++) dot(Math.cos((i * TAU) / 4) * R * 0.1, Math.sin((i * TAU) / 4) * R * 0.1, R * 0.045, "#fff6dc");
  else dot(0, 0, R * 0.09, "#fff6dc");
  return cv;
}

export async function createPhotoScene(host: HTMLElement, opts: SceneOptions, signal: AbortSignal): Promise<Scene | null> {
  const mk = () => { const x = document.createElement("canvas"); x.setAttribute("aria-hidden", "true"); x.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"; return x; };
  const cv = mk(), top = mk();
  const gl = cv.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: opts.still });
  if (!gl) return null;
  // จอใหญ่/จอละเอียดที่การ์ดจอรับไหว = ภาพละเอียดกว่า (3375×6000) · มือถือใช้ 2250×4000 พอดีจอ
  const sharp = !opts.still && host.clientWidth * Math.min(2, window.devicePixelRatio || 1) > 1900 && (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) >= 6000;
  // ชิ้นขยับ: โหลดไม่ได้ = ใช้แบบเดิม
  const kit = opts.still || opts.motion === "soft" ? null : await Promise.all([import("./mural-motion"), image("parts.webp"), image("boats-wave.webp")]).catch(() => null);
  const after = opts.still || opts.mode !== "hero" ? 0 : opts.nightAfter ?? 0, moonlit = after ? await import("./mural-night").catch(() => null) : null;
  const [plate, boats, mask] = await Promise.all([image(sharp ? "plate-hd.webp" : "plate.webp"), kit ? kit[2] : image("boats.webp"), image("mask.webp")]);
  if (signal.aborted) { gl.getExtension("WEBGL_lose_context")?.loseContext(); return null; }
  const program = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.bindAttribLocation(p, 0, "a"); gl.bindAttribLocation(p, 1, "b"); gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  const glsl = moonlit?.NIGHT_GLSL ?? NO_NIGHT, bg = program(VERT, fragBg(glsl)), bp = program(VERT_BOAT, fragBoat(glsl));
  if (!bg || !bp) return null;
  const loc = (p: WebGLProgram) => { const m = new Map<string, WebGLUniformLocation | null>(); return (n: string) => { if (!m.has(n)) m.set(n, gl.getUniformLocation(p, n)); return m.get(n) ?? null; }; };
  const ub = loc(bg), uo = loc(bp);
  const quad = gl.createBuffer(), grid = gl.createBuffer(), bend = gl.createBuffer(), tris = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const pts = new Float32Array((NX + 1) * (NY + 1) * 2), off = new Float32Array(pts.length), idx = new Uint16Array(NX * NY * 6);
  for (let y = 0, k = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) { pts[k++] = (x / NX) * W0; pts[k++] = (y / NY) * H0; }
  for (let y = 0, k = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = y * (NX + 1) + x; for (const q of [i, i + 1, i + NX + 1, i + 1, i + NX + 2, i + NX + 1]) idx[k++] = q; }
  gl.bindBuffer(gl.ARRAY_BUFFER, grid); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, bend); gl.bufferData(gl.ARRAY_BUFFER, off, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tris); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  // จุดไหนโดนการขยับไหนบ้าง คิดครั้งเดียว
  const pulls = (kit ? WARPS.slice(7, 10) : WARPS).map((w) => {
    const [x, y, rx, ry] = w, hit: number[] = [];
    for (let j = Math.max(0, Math.floor(((y - ry) / H0) * NY)); j <= Math.min(NY, Math.ceil(((y + ry) / H0) * NY)); j++) for (let i = Math.max(0, Math.floor(((x - rx) / W0) * NX)); i <= Math.min(NX, Math.ceil(((x + rx) / W0) * NX)); i++) {
      const ex = ((i / NX) * W0 - x) / rx, ey = ((j / NY) * H0 - y) / ry, k = 1 - ex * ex - ey * ey;
      if (k > 0) hit.push((j * (NX + 1) + i) * 2, k * k * (3 - 2 * k), w[8] ? (ex * rx + ey * ry) * 0.035 : 0);
    }
    return { w, hit };
  });
  let boatTex: WebGLTexture | null = null;
  [plate, mask, boats].forEach((im, i) => {
    const tex = gl.createTexture(); boatTex = tex;
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  });
  gl.useProgram(bg);
  gl.uniform1i(ub("uImg"), 0); gl.uniform1i(ub("uMask"), 1);
  gl.useProgram(bp); gl.uniform1i(uo("uImg"), 2); gl.uniform1i(uo("uMask"), 1);
  const night = moonlit?.createNight(gl, { after, at: opts.intro ? 0 : kept, onDark: opts.onNight }) ?? null;
  kept = 0;
  const motion: Motion = kit && kit[0].createMotion({ gl, program, dark: glsl, tint: (p) => night?.apply(p), atlas: kit[1], plate, mask, hide: HIDE, say: (k) => opts.say?.(k) ?? "", onChant: opts.onChant, font: getComputedStyle(host).fontFamily });
  const sheetH = kit ? kit[0].ROW_SHEET_H : SHEET_H;
  // เล่นซ้ำ: คืนภาพที่ยังไม่ปะพื้นหลังใต้ชิ้น
  const cleanPlate = () => [plate, mask].forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  host.prepend(cv, top); top.style.pointerEvents = "none";
  const c = top.getContext("2d")!;

  const hero = opts.mode === "hero";
  const logo = { all: new Path2D(GG_ELEPHANT), body: new Path2D(GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("z") + 1)), x: 0, y: 0, w: 0, fade: 1 };
  const art = [0, 1, 2].map((k) => thaiFlower(k, 128));
  let W = 1, H = 1, z = 1, r = 1, vw = 1, vh = 1, x0 = 0, yEnd = 0;
  let t0 = performance.now(), last = t0, raf = 0, done = !hero || !opts.intro || opts.still, phase: ScenePhase | null = null, visible = true, dead = false, lastRipple = 0;
  let explore = false, camX = 0, camY = 0, block: { l: number; r: number; t: number; b: number } | null = null;
  let ripples: { x: number; y: number; t: number }[] = [];
  const falling = Array.from({ length: hero ? 16 : 6 }, (_, i) => ({ x: Math.random(), y: Math.random(), v: 0.035 + Math.random() * 0.035, s: 30 + Math.random() * 22, a: Math.random() * TAU, w: (Math.random() - 0.5) * 1.1, k: i % 3, kx: 0, ky: 0 }));

  // ชมวิว: กล้องเลื่อนตามเส้นทาง (tour) · off = ระยะที่ยังห่างเส้นทาง ค่อย ๆ หายไป (กลับจากชมทั้งผืน/จอเปลี่ยนขนาด)
  const pace = INTRO / (opts.introSeconds || INTRO);
  let tour: Tour | null = null, stroll = 0, rate = 1, held = false, gap = { x: 0, y: 0 }, eye = { x: 0, y: 0 };
  const walk = () => { const p = tour?.at(stroll) ?? { x: 0, y: yEnd }; return { x: x0 + p.x, y: p.y }; };
  const rejoin = () => { const p = walk(); gap = tour && done ? { x: eye.x - p.x, y: eye.y - p.y } : { x: 0, y: 0 }; };
  // เรือกระเป๋า: กะให้มาถึงกลางขวาพอดีตอนฉากเปิดจบ ไม่ว่าตั้งกี่วินาที
  const sailIn = () => 780 + CRUISE * (INTRO / pace);
  let sail = done ? 760 : sailIn();
  const clampCam = () => { camX = clamp(x0 + camX, 0, W0 - vw) - x0; camY = clamp(yEnd + camY, 0, H0 - vh) - yEnd; };
  const layout = () => {
    W = Math.max(1, host.clientWidth); H = Math.max(1, host.clientHeight); r = Math.min(2, window.devicePixelRatio || 1);
    for (const x of [cv, top]) { x.width = Math.round(W * r); x.height = Math.round(H * r); }
    const tall = W < H;
    z = hero ? (tall ? H / 1080 : W / W0) : Math.max(W / W0, 0.6);
    z = Math.max(z, W / W0, H / H0); vw = W / z; vh = H / z;
    // จุดหยุด: ให้เห็นเรือกระเป๋า good goods ทั้งลำที่ขอบล่างจอ
    x0 = clamp((hero ? 700 : 560) - vw / 2, 0, W0 - vw);
    yEnd = hero ? clamp(1602 - vh, 0, H0 - vh) : clamp(690 - vh / 2, 0, H0 - vh);
    // ช้างโลโก้: ยืนบนกล่องกลางจอ · แถบหัวบนมือถือไม่มีที่ ใช้ช้างในรูปแทน
    const card = host.querySelector<HTMLElement>(".cg-title"), cardTop = card?.offsetTop ?? H * 0.46;
    logo.w = hero ? Math.min(W * 0.54, 230, (cardTop - (tall ? 112 : 20)) / 0.6) : W >= 640 ? Math.min(230, H * 0.95) : 0;
    logo.x = hero ? W * 0.5 - logo.w / 2 : W - logo.w - W * 0.05;
    logo.y = hero ? cardTop + 5 : H - 12;
    const lift = card ? card.offsetTop : 0;
    block = card ? { l: card.offsetLeft - 60, r: card.offsetLeft + card.offsetWidth + 60, t: lift - 10, b: lift + card.offsetHeight + 20 } : null;
    // จุดหยุด: เรือกระเป๋า (มุมที่ป้ายเปิด) → ช้างพ่นน้ำ → คนด้านบน → ท้องฟ้า (พระอาทิตย์/พระจันทร์) · จอตั้งดันช้างไปโผล่ใต้กล่อง
    tour = hero && opts.panSeconds && !opts.still ? makeTour([{ y: yEnd }, { x: clamp(925 - vw / 2, 0, W0 - vw) - x0, y: 1205 - vh * (tall ? 0.87 : 0.45) }, { y: 450 - vh * (tall ? 0.14 : 0.45) }, { y: 0 }], H0 - vh, opts.panSeconds) : null;
    rejoin(); clampCam(); if (opts.still) draw(performance.now());
  };
  /** จุดนี้บนจออยู่หลังกล่องกลางจอหรือช้างโลโก้ไหม (คำพูดจะได้ไม่โผล่ตรงนั้น) */
  const blocked = (x: number, y: number) => !explore && ((!!block && x > block.l && x < block.r && y > block.t && y < block.b) || (x > logo.x - 20 && x < logo.x + logo.w + 20 && y > logo.y - logo.w * 0.72 && y < logo.y));
  const setPhase = (p: ScenePhase) => { if (p !== phase) { phase = p; opts.onPhase?.(p); } };
  const introY = (t: number) => { const u = Math.min(1, t / PAN); return yEnd * u * u * (3 - 2 * u); };
  const lead = (t: number): [number, number] => [x0 + vw / 2 + Math.sin(t * 1.7) * vw * 0.28, introY(t) + vh * (0.42 + 0.12 * Math.sin(t * 1.1))];

  function elephant(clock: number, e: number, dt: number) {
    logo.fade = clamp(logo.fade + (explore ? -3 : 3) * dt, 0, 1);
    const u = done ? 1 : clamp((e - 4.6) / 3.2, 0, 1), s = logo.w / GG_ELEPHANT_W;
    if (!u || !logo.w || (!logo.fade && !opts.still)) return;
    const step = u < 1 ? Math.sin(clock * 8) : 0, X = logo.x + (1 - u) * (1 - u) * (W - logo.x + 40);
    c.save(); c.globalAlpha = opts.still ? 1 : logo.fade;
    if (!hero) { c.fillStyle = "rgba(10,28,46,.35)"; c.beginPath(); c.ellipse(X + logo.w * 0.52, logo.y + 1, logo.w * 0.42, logo.w * 0.035, 0, 0, TAU); c.fill(); }
    c.translate(X + logo.w / 2, logo.y); c.rotate(step * 0.018 + Math.sin(clock * 1.2) * 0.006);
    c.translate(-logo.w / 2, -GG_ELEPHANT_H * s * (1 + Math.sin(clock * 1.8) * 0.006) - Math.abs(step) * 5); c.scale(s, s * (1 + Math.sin(clock * 1.8) * 0.006));
    c.lineJoin = "round"; c.strokeStyle = "#fdf6e6"; c.lineWidth = 15; c.stroke(logo.body);
    c.fillStyle = "#fdf6e6"; c.fill(logo.body); c.fillStyle = "#12395b"; c.fill(logo.all, "evenodd");
    c.restore();
  }

  function draw(now: number) {
    const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000), e = done ? 99 : t * pace, clock = opts.still ? 0 : now / 1000; last = now;
    if (done && !explore && tour) { rate = clamp(rate + (held ? -dt : dt) / 0.5, 0, 1); stroll += dt * rate; const k = Math.exp(-dt * 2.2); gap = { x: gap.x * k, y: gap.y * k }; }
    const free = explore || !tour, glide = free ? motion?.glide ?? 0 : 0, spot = free ? { x: x0 + camX, y: yEnd + camY + glide } : walk();
    const cx = done ? spot.x + (free ? 0 : gap.x) : x0, cy = done ? spot.y + (free ? 0 : gap.y) : introY(e), cam: Cam = { x: cx, y: cy, vw, vh, z, W, H };
    eye = { x: cx, y: cy };
    motion?.tick(dt, cam, { done, explore: explore || !!tour, home: yEnd, blocked });
    night?.tick(dt, done);
    gl!.viewport(0, 0, cv.width, cv.height);
    gl!.useProgram(bg); night?.apply(bg!); gl!.uniform4f(ub("uCam"), cx, cy, vw, vh); gl!.uniform1f(ub("uT"), clock); gl!.uniform1f(ub("uIntro"), done ? -1 : e);
    if (!done) gl!.uniform2fv(ub("uF"), Array.from({ length: 40 }, (_, i) => lead(i * 0.18)).flat());
    ripples = ripples.filter((q) => clock - q.t < 1.7).slice(-8);
    gl!.uniform3fv(ub("uR"), Array.from({ length: 8 }, (_, i) => (ripples[i] ? [ripples[i].x, ripples[i].y, clock - ripples[i].t] : [0, 0, -1])).flat());
    off.fill(0);
    if (!opts.still) for (const { w, hit } of pulls) {
      if (w[1] + w[3] < cy || w[1] - w[3] > cy + vh) continue;   // นอกจอ ไม่ต้องคิด
      for (let i = 0; i < hit.length; i += 3) { const m = Math.sin(clock * w[6] + w[7] - hit[i + 2]) * hit[i + 1]; off[hit[i]] += w[4] * m; off[hit[i] + 1] += w[5] * m; }
    }
    gl!.bindBuffer(gl!.ARRAY_BUFFER, bend); gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, off); gl!.enableVertexAttribArray(1); gl!.vertexAttribPointer(1, 2, gl!.FLOAT, false, 0, 0);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, grid); gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0);
    gl!.drawElements(gl!.TRIANGLES, idx.length, gl!.UNSIGNED_SHORT, 0);
    gl!.disableVertexAttribArray(1); gl!.bindBuffer(gl!.ARRAY_BUFFER, quad); gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0);
    gl!.useProgram(bp); night?.apply(bp!); gl!.uniform4f(uo("uCam"), cx, cy, vw, vh);
    // ตอนยังเป็นลายเส้น เรือค่อย ๆ โผล่พร้อมสี
    if (!opts.still) { sail -= CRUISE * dt; const all = !hero || explore || !!tour; if (sail < (all ? 0 : x0) - BOATS[1].w - 20) sail = (all ? W0 : Math.min(W0, x0 + vw)) + 20; }
    BOATS.forEach((b, n) => {
      const go = (1 - Math.cos((clock / b.s) * TAU + b.p)) / 2, bob = Math.sin(clock * 1.15 + b.p), bx = n === 1 && !opts.still ? sail : b.x;
      let a = 1;
      if (!done) { a = clamp(e - PAN - 0.5, 0, 1); for (let i = 0; i * 0.18 < e; i++) { const [lx, ly] = lead(i * 0.18); a = Math.max(a, clamp(((e - i * 0.18) * 190 - Math.hypot(bx + b.w / 2 - lx, b.y + b.h / 2 - ly)) / 110, 0, 1)); } }
      gl!.uniform1f(uo("uA"), a); gl!.uniform1f(uo("uHide"), n === 1 ? 1 : 0);
      gl!.uniform4f(uo("uRect"), bx, b.y, b.w, b.h); gl!.uniform4f(uo("uUv"), 0, b.ay / sheetH, b.w / SHEET_W, b.h / sheetH);
      const pose: BoatPose = { x: bx, y: b.y, w: b.w, h: b.h, dx: opts.still ? 0 : b.tx * go, dy: opts.still ? 0 : b.ty * go + bob * 2, rot: opts.still ? 0 : Math.sin(clock * 0.9 + b.p) * 0.012, alpha: a, ay: b.ay };
      night?.lamp(n, bx + b.w / 2 + pose.dx, b.y + b.h * 0.45, a);
      gl!.uniform3f(uo("uMove"), pose.dx, pose.dy, pose.rot);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
      if (motion) { motion.drawRower(n, cam, clock, pose, boatTex); gl!.bindBuffer(gl!.ARRAY_BUFFER, quad); gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0); gl!.useProgram(bp); }
    });
    motion?.drawPieces(cam, clock, done);

    // ดอกประจำยามร่วง (ขนาดตามจอ ไม่ตามรูป)
    c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, W, H);
    night?.draw(c, cam, done ? 1 : clamp(e - 4, 0, 1));
    // ดอกร่วงเฉพาะกลางวัน (เจ้าของขอ 2026-12-25)
    const show = opts.still ? 0 : done ? 1 - (night?.n ?? 0) : clamp(e - 4, 0, 1);
    for (const f of falling) {
      f.kx *= 0.965; f.ky *= 0.965; f.a += f.w * dt; f.y += (f.v + f.ky) * dt; f.x += (Math.sin(clock * 0.7 + f.s) * 0.018 + f.kx) * dt;
      if (f.y > 1.06 || f.x < -0.08 || f.x > 1.08) { f.y = -0.06; f.x = Math.random(); f.kx = f.ky = 0; }
      if (!show) continue;
      c.save(); c.globalAlpha = show * 0.95; c.translate(f.x * W, f.y * H); c.rotate(f.a); c.scale(1, 0.72 + 0.28 * Math.cos(clock * 1.1 + f.s)); c.drawImage(art[f.k], -f.s / 2, -f.s / 2, f.s, f.s); c.restore();
    }
    motion?.drawCritters(c, cam, clock, dt, done, 1 - (night?.n ?? 0));
    elephant(clock, e, dt);
    motion?.drawSpeech(c, cam);
    if (!done && e < PAN + 1) { const [lx, ly] = lead(e), s = 64; c.save(); c.globalAlpha = clamp(PAN + 1 - e, 0, 1); c.translate((lx - cx) * z, (ly - cy) * z); c.rotate(t * 1.3); c.drawImage(art[2], -s / 2, -s / 2, s, s); c.restore(); }
    if (!done && e >= INTRO) { done = true; stroll = 0; rate = 1; rejoin(); }
    setPhase(done || e > 7.4 ? "ready" : e > 6.6 ? "painted" : "intro");
  }
  const loop = (now: number) => { raf = 0; draw(now); schedule(); };
  const schedule = () => { if (!raf && !dead && visible && !opts.still && !document.hidden) raf = requestAnimationFrame(loop); };

  // ── เมาส์/นิ้ว: วงน้ำ · แตะ = โปรยดอกไม้ · ชมทั้งผืน = ลาก/ล้อเมาส์/ลูกศร ──
  const still = () => { if (opts.still) draw(performance.now()); };
  let drag: { x: number; y: number; id: number } | null = null, press: { x: number; y: number } | null = null;
  const toMural = (ev: PointerEvent): [number, number] => { const b = cv.getBoundingClientRect(); return [eye.x + ((ev.clientX - b.left) / b.width) * vw, eye.y + ((ev.clientY - b.top) / b.height) * vh]; };
  const ripple = (ev: PointerEvent) => { const [x, y] = toMural(ev); ripples.push({ x, y, t: performance.now() / 1000 }); };
  const onMove = (ev: PointerEvent) => {
    if (drag && drag.id === ev.pointerId) { camX -= (ev.clientX - drag.x) / z; camY -= (ev.clientY - drag.y) / z; drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId }; clampCam(); still(); return; }
    const n = performance.now(); if (done && n - lastRipple > 230) { lastRipple = n; ripple(ev); }
  };
  const onDown = (ev: PointerEvent) => {
    if (explore) { press = { x: ev.clientX, y: ev.clientY }; drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId }; try { cv.setPointerCapture(ev.pointerId); } catch { /* นิ้วหลุดไปแล้ว */ } cv.style.cursor = "grabbing"; return; }
    if (!done) return;
    ripple(ev);
    const b = cv.getBoundingClientRect(), px = (ev.clientX - b.left) / b.width, py = (ev.clientY - b.top) / b.height;
    const [fx, fy] = logo.w ? [(logo.x + 8) / W, (logo.y - logo.w * 0.42) / H] : [px, py];   // ออกจากงวงช้าง
    falling.forEach((f, i) => { if (i % 2) { f.x = fx; f.y = fy; f.kx = (Math.random() - 0.5) * 0.7; f.ky = -0.35 - Math.random() * 0.4; } });
  };
  // ชมทั้งผืน: แตะ (ไม่ได้ลาก) ที่คน/ช้าง/เรือ = เล่นท่าของกลุ่มนั้นเลย
  const onUp = (ev: PointerEvent) => { if (explore && press && ev.type === "pointerup" && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 7 && !motion?.tap(...toMural(ev))) ripple(ev); press = drag = null; if (explore) cv.style.cursor = "grab"; };
  const onWheel = (ev: WheelEvent) => { if (!explore) return; ev.preventDefault(); camX += ev.deltaX / z; camY += ev.deltaY / z; clampCam(); still(); };
  const onKey = (ev: KeyboardEvent) => {
    const d = explore && ({ ArrowUp: [0, -60], ArrowDown: [0, 60], ArrowLeft: [-60, 0], ArrowRight: [60, 0], PageUp: [0, -300], PageDown: [0, 300] } as Record<string, number[]>)[ev.key];
    if (!d) return;
    ev.preventDefault(); camX += d[0]; camY += d[1]; clampCam(); still();
  };
  cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointerup", onUp); cv.addEventListener("pointercancel", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false }); window.addEventListener("keydown", onKey); document.addEventListener("visibilitychange", schedule);
  const ro = new ResizeObserver(layout); ro.observe(host);
  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; schedule(); }); io.observe(host);
  layout(); t0 = last = performance.now(); draw(t0); schedule();

  return {
    skip() { if (!done) { stroll = 0; rate = 1; gap = { x: 0, y: 0 }; } done = true; sail = Math.min(sail, x0 + vw * 0.68); setPhase("ready"); still(); },
    replay() { if (opts.still) return; explore = false; camX = camY = 0; held = false; done = false; night?.reset(); motion?.reset(cleanPlate); ripples = []; sail = sailIn(); t0 = performance.now(); setPhase("intro"); schedule(); },
    pause(on) { held = on; },
    snapshot() {
      if (dead || !cv.width) return null;
      kept = night?.t ?? 0;
      draw(performance.now());   // ภาพ WebGL อ่านได้เฉพาะทันทีหลังวาด
      const k = Math.min(1, 1600 / Math.max(cv.width, cv.height)), x = mk(), p = x.getContext("2d");
      if (!p) return null;
      x.width = Math.round(cv.width * k); x.height = Math.round(cv.height * k); x.style.objectFit = "cover"; x.style.pointerEvents = "none";
      p.drawImage(cv, 0, 0, x.width, x.height); p.drawImage(top, 0, 0, x.width, x.height);
      return x;
    },
    setExplore(on) {
      if (on === explore) return;
      if (on && tour) { camX = eye.x - x0; camY = eye.y - yEnd; clampCam(); } else if (!on) rejoin();
      held = false; explore = on; drag = null; cv.style.touchAction = on ? "none" : ""; cv.style.cursor = on ? "grab" : ""; if (!on) { camX = camY = 0; still(); }
    },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", schedule);
      gl.getExtension("WEBGL_lose_context")?.loseContext(); cv.remove(); top.remove();
    },
  };
}
