"use client";
/**
 * ✂️ ผ้าพลิ้ว (WebGL2 ไม่ใช้ไลบรารี) — ฉากหลังหน้าใส่รหัสของลูกค้า /lay/<slug> · เจ้าของเลือก 2026-12-22 (เอาทั้ง 2 แบบ สุ่มทุกครั้ง)
 *   look "row"     = ราวผ้า: แขวนเรียงแถวตามขนาดจริง ลาก/ล้อเมาส์เลื่อนได้
 *   look "curtain" = ม่านผ้าเต็มจอ เปลี่ยนผืนเองทุก ~6.5 วิ
 *   ผ้าคลี่ลงเมื่อรูปมา · leaving = ม้วนเก็บ · nudge เปลี่ยน = กระเพื่อมเบา ๆ (ตอนพิมพ์รหัส)
 *   onUnsupported = เครื่องไม่มี WebGL2 หรือวาดไม่ทัน → ตัวแม่เปลี่ยนเป็นรูปนิ่ง (GateStill)
 *   Cloth · clothProgram · clothTexture ใช้ร่วมกับ album-motion.tsx (ผ้าในการ์ดอัลบั้ม)
 * ฉากคิดเป็นหน่วยของตัวเอง (มือถือกว้าง 390 · จอใหญ่อย่างน้อย 1280×720) แรงลมจึงดูเท่ากันทุกจอ
 */
import { useEffect, useRef } from "react";
import { fetchR2Blob } from "@/lib/r2-image";
import type { GateFabric, GateLook } from "@/lib/fabric-lay-customer";
import { imgUrl } from "./shared";

const VS = `#version 300 es
in vec3 p;in vec3 n;in vec2 u;uniform vec2 R;out vec2 v;out vec3 N;
void main(){float F=1500.;vec2 c=(p.xy-R*.5)/R*2.;float w=(F-p.z)/F;gl_Position=vec4(c.x,-c.y,-p.z/3000.*w,w);v=u;N=n;}`;
const FS = `#version 300 es
precision highp float;in vec2 v;in vec3 N;uniform sampler2D A,B;uniform float m,r;uniform vec4 ca,cb;out vec4 o;
void main(){if(v.y>r)discard;
vec3 c=mix(texture(A,ca.xy+v*ca.zw).rgb,texture(B,cb.xy+v*cb.zw).rgb,m);vec3 n=normalize(N);if(n.z<0.)n=-n;
float d=dot(n,normalize(vec3(-.55,-.35,.76)));float s=pow(max(dot(n,normalize(vec3(-.4,-.3,1.3))),0.),30.);
c*=.42+.78*d;c+=s*.05;float e=(r-v.y)*14.;
if(r<.995)c*=.55+.45*smoothstep(0.,1.,e)+.35*exp(-pow((e-.45)*5.,2.));o=vec4(c,1);}`;

type Feel = { w: number; sag: number; tilt: number; z: number; n: number; wind: number; it: number; k: number; push: number };
export type Mouse = { on: boolean; x: number; y: number; vx: number; vy: number; r: number };
type Tex = { tex: WebGLTexture; ar: number; readyAt: number };
type V4 = [number, number, number, number];
const FULL: V4 = [0, 0, 1, 1];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const ease = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : 1 - Math.pow(1 - x, 3));

/** ประกอบโปรแกรมวาด (ค่าเริ่ม = ผ้า) · ไม่ผ่าน = null */
export function clothProgram(gl: WebGL2RenderingContext, vs = VS, fs = FS): WebGLProgram | null {
  const prog = gl.createProgram(); if (!prog) return null;
  for (const [k, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(k); if (!s) return null; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog);
  return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
}
/** โหลดรูปผ้าขึ้นการ์ดจอ · alive() = false ระหว่างรอ (ปิดหน้าไปแล้ว) → null */
export async function clothTexture(gl: WebGL2RenderingContext, src: string, alive: () => boolean): Promise<{ tex: WebGLTexture; ar: number } | null> {
  const bmp = await createImageBitmap(await fetchR2Blob(src)); if (!alive()) { bmp.close(); return null; }
  const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ar = bmp.width / bmp.height; bmp.close();
  return { tex, ar };
}

/** ผ้า 1 ผืน = ตาข่ายจุด ขอบบนตรึงไว้ ที่เหลือห้อย/พลิ้ว (Verlet) */
export class Cloth {
  P: Float32Array; L: Float32Array; N: Float32Array; links: Float32Array;
  roll = 0; count: number;
  private made: WebGLBuffer[] = [];
  private vao: WebGLVertexArrayObject; private bp: WebGLBuffer; private bn: WebGLBuffer;
  constructor(private gl: WebGL2RenderingContext, prog: WebGLProgram, public w: number, public h: number, public x: number, public y: number, private nx: number, private ny: number, private feel: Feel, public i: number, public fab: number) {
    const n = nx * ny, uv = new Float32Array(n * 2), ix: number[] = [], C: number[] = [];
    this.P = new Float32Array(n * 3); this.N = new Float32Array(n * 3);
    const dx = w / (nx - 1), dy = h / (ny - 1), dd = Math.hypot(dx, dy);
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      const q = j * nx + k, a = k / (nx - 1), b = j / (ny - 1), [X, Y, Z] = this.pin(a);
      uv[q * 2] = a; uv[q * 2 + 1] = b;
      this.P.set([X, Y + b * h, Z * (1 - b * 0.3)], q * 3);
      if (j && k) ix.push(q - nx - 1, q - nx, q - 1, q - 1, q - nx, q);
      if (k + 1 < nx) C.push(q, q + 1, dx);
      if (j + 1 < ny) C.push(q, q + nx, dy);
      if (k + 1 < nx && j + 1 < ny) C.push(q, q + nx + 1, dd, q + 1, q + nx, dd);
      if (j + 2 < ny) C.push(q, q + 2 * nx, dy * 2);
    }
    this.L = this.P.slice(); this.links = new Float32Array(C); this.count = ix.length;
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    const buf = (name: string, size: number, data: Float32Array) => {
      const b = gl.createBuffer()!; this.made.push(b); const l = gl.getAttribLocation(prog, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0);
      return b;
    };
    this.bp = buf("p", 3, this.P); this.bn = buf("n", 3, this.N); buf("u", 2, uv);
    const eb = gl.createBuffer()!; this.made.push(eb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  }
  /** คืนหน่วยความจำการ์ดจอ (ผ้าที่สร้างแล้วทิ้งบ่อย เช่น ในการ์ดอัลบั้ม) */
  dispose() { this.gl.deleteVertexArray(this.vao); for (const b of this.made) this.gl.deleteBuffer(b); }
  /** ตำแหน่งขอบบน (a = 0–1 จากซ้ายไปขวา) */
  private pin(a: number): [number, number, number] {
    const s = Math.sin(this.i * 7.3), f = this.feel;
    return [this.x + a * this.w * f.w + (1 - f.w) * this.w / 2, this.y + Math.sin(a * Math.PI) * f.sag + (a - 0.5) * s * f.tilt, f.z * Math.sin(a * Math.PI * f.n + this.i * 1.9)];
  }
  shift(dx: number) { this.x += dx; for (let q = 0; q < this.P.length; q += 3) { this.P[q] += dx; this.L[q] += dx; } }
  nudge(T: number) { for (let q = this.nx * 3; q < this.P.length; q += 3) this.L[q + 2] += 2.2 * Math.sin(this.P[q] * 0.02 + T * 9); }
  step(T: number, M: Mouse) {
    const { P, L, nx, ny, feel: f, links: C } = this;
    const pull = Math.min(1, 14 / (Math.hypot(M.vx, M.vy) || 1)), speed = Math.hypot(M.vx, M.vy) * pull;
    const pins = Array.from({ length: nx }, (_, k) => this.pin(k / (nx - 1)));
    for (let q = nx * 3; q < P.length; q += 3) {
      const x = P[q], y = P[q + 1], z = P[q + 2], id = q / 3, b0 = Math.floor(id / nx) / (ny - 1), p0 = pins[id % nx];
      let fx = 0, fy = 0.12, fz = (Math.sin(x * 0.011 + T * 1.5 + this.i) * 0.6 + Math.sin(y * 0.017 - T * 2.1 + x * 0.004) * 0.5 + Math.sin(T * 0.6 + this.i * 2) * 0.35) * f.wind;
      if (M.on) {
        const a = x - M.x, b = y - M.y, g = Math.exp(-(a * a + b * b) / (M.r * M.r)) * f.push;
        fz -= g * (1.1 + speed * 0.2); fx += g * M.vx * pull * 0.07; fy += g * M.vy * pull * 0.035;
      }
      fx += (p0[0] - x) * f.k; fy += (p0[1] + b0 * this.h * 0.995 - y) * f.k; fz += (p0[2] * (1 - b0 * 0.25) - z) * f.k;
      P[q] = x + clamp((x - L[q]) * 0.965 + fx, -13, 13); P[q + 1] = y + clamp((y - L[q + 1]) * 0.965 + fy, -13, 13); P[q + 2] = z + clamp((z - L[q + 2]) * 0.965 + fz, -13, 13);
      L[q] = x; L[q + 1] = y; L[q + 2] = z;
    }
    for (let k = 0; k < nx; k++) P.set(pins[k], k * 3);
    const bend = (this.h / (ny - 1)) * 1.9;
    for (let it = 0; it < f.it; it++) for (let c = 0; c < C.length; c += 3) {
      const pa = C[c] < nx, pb = C[c + 1] < nx; if (pa && pb) continue;
      const a = C[c] * 3, b = C[c + 1] * 3, r = C[c + 2], x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], d = Math.sqrt(x * x + y * y + z * z) || 1;
      let k = (d - r) / d; if (r > bend && d < r) k *= 0.12;
      const wa = pa ? 0 : pb ? k : k / 2, wb = pb ? 0 : pa ? k : k / 2;
      P[a] += x * wa; P[a + 1] += y * wa; P[a + 2] += z * wa; P[b] -= x * wb; P[b + 1] -= y * wb; P[b + 2] -= z * wb;
    }
  }
  upload() {
    const { P, N, nx, ny, gl } = this;
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      const q = (j * nx + k) * 3, l = (j * nx + Math.max(0, k - 1)) * 3, r = (j * nx + Math.min(nx - 1, k + 1)) * 3, u = (Math.max(0, j - 1) * nx + k) * 3, d = (Math.min(ny - 1, j + 1) * nx + k) * 3;
      const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[d] - P[u], by = P[d + 1] - P[u + 1], bz = P[d + 2] - P[u + 2];
      N[q] = ay * bz - az * by; N[q + 1] = az * bx - ax * bz; N[q + 2] = ax * by - ay * bx;
    }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bp); gl.bufferSubData(gl.ARRAY_BUFFER, 0, P);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bn); gl.bufferSubData(gl.ARRAY_BUFFER, 0, N);
  }
}

export default function ClothStage({ fabrics, look, leaving, nudge, onUnsupported }: {
  fabrics: GateFabric[]; look: GateLook; leaving: boolean; nudge: number; onUnsupported: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ctl = useRef<{ leave: () => void; nudge: () => void } | null>(null);
  const fail = useRef(onUnsupported); fail.current = onUnsupported;

  useEffect(() => {
    const host = box.current; if (!host) return;
    // สร้าง canvas ใหม่ทุกครั้ง (คืน WebGL แล้วใช้ canvas เดิมซ้ำไม่ได้)
    const cv = document.createElement("canvas");
    cv.className = "absolute inset-0 h-full w-full"; cv.style.touchAction = "pan-y"; if (look === "row") cv.style.cursor = "grab";
    host.appendChild(cv);
    const gl = cv.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
    const prog = gl && clothProgram(gl);
    if (!gl || !prog) { cv.remove(); fail.current(); return; }
    gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    const U = (n: string) => gl.getUniformLocation(prog, n), uR = U("R"), um = U("m"), ur = U("r"), uca = U("ca"), ucb = U("cb");
    gl.uniform1i(U("A"), 0); gl.uniform1i(U("B"), 1);

    let alive = true, raf = 0, W = 0, H = 0, scale = 1, len = 0, vel = 0, T = 0, last = 0, acc = 0, out = 0, slow = 0, seen = 0;
    let cloths: Cloth[] = [], drag: { d: number } | null = null;
    const M: Mouse = { on: false, x: 0, y: 0, vx: 0, vy: 0, r: 100 };
    const show = { a: 0, b: 0, m: 0, at: 0 };
    const texs: (Tex | null)[] = fabrics.map(() => null);

    const loadTex = async (i: number) => {
      const src = imgUrl(fabrics[i].image_key, look === "curtain" ? 1600 : 900); if (!src) return;
      const x = await clothTexture(gl, src, () => alive); if (x) texs[i] = { ...x, readyAt: performance.now() };
    };
    void (async () => {
      if (look === "row") await Promise.all(fabrics.map((_, i) => loadTex(i).catch(() => undefined)));
      else for (let i = 0; i < fabrics.length && alive; i++) await loadTex(i).catch(() => undefined);   // ทีละผืน (ผืนแรกขึ้นก่อน)
      if (alive && !texs.some(Boolean)) fail.current();
    })();

    const build = () => {
      const cw = host.clientWidth, ch = host.clientHeight; if (!cw || !ch) return;
      const phone = cw < 700; scale = phone ? cw / 390 : Math.min(cw / 1280, ch / 720); W = cw / scale; H = ch / scale;
      const dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); gl.viewport(0, 0, cv.width, cv.height);
      M.r = look === "row" ? (phone ? 70 : 105) : phone ? 90 : 170;
      if (look === "curtain") {
        cloths = [new Cloth(gl, prog, W * 1.2, H * 1.16, -W * 0.1, -40, phone ? 26 : 46, phone ? 40 : 28, { w: 0.96, sag: 0, tilt: 0, z: phone ? 17 : 26, n: phone ? 5 : 9, wind: 0.42, it: 7, k: 0.02, push: 1.5 }, 0, 0)];
        return;
      }
      // ที่ว่างเหนือช่องรหัส → ขนาดผ้า (ซม. จริง × ตัวคูณเดียวกันทุกผืน)
      const form = host.parentElement?.querySelector<HTMLElement>("[data-gate-form]");
      const top = phone ? 92 : 84, zone = Math.max(150, (form ? form.offsetTop / scale : H * 0.67) - top - (phone ? 40 : 48));
      const cm = fabrics.map((f) => { const w = f.width_cm || 100, h = f.height_cm || 70; return { w, h }; });
      // ผืนสูงสุดพอดีที่ว่าง · ผืนกว้างสุดไม่เกินสัดส่วนจอ
      const fit = Math.min(zone / Math.max(...cm.map((s) => s.h)), ((phone ? 1.35 : 0.36) * W) / Math.max(...cm.map((s) => s.w)));
      const gap = phone ? 34 : 64, wide = Math.max(...cm.map((s) => s.w)) * fit;
      const defs: { x: number; w: number; h: number; f: number }[] = [];
      let x = 0; for (let i = 0; (i < fabrics.length || x < W + 2 * wide) && i < 60; i++) { const f = i % fabrics.length, w = cm[f].w * fit; defs.push({ x, w, h: cm[f].h * fit, f }); x += w + gap; }
      len = x;
      const mid = defs[1 % defs.length], off = W / 2 - mid.x - mid.w / 2;   // มีผืนหนึ่งอยู่กลางจอพอดีตอนเปิด
      cloths = defs.map((d, i) => new Cloth(gl, prog, d.w, d.h, d.x + off, top + (zone - d.h) * 0.45, 26, 18, { w: 0.955, sag: 5, tilt: phone ? 9 : 16, z: phone ? 9 : 13, n: 3 + (i % 3), wind: 0.3, it: 5, k: 0.011, push: 1 }, i, d.f));
    };
    const cover = (ar: number): V4 => { const b = W / H; return ar > b ? [(1 - b / ar) / 2, 0.03, b / ar, 0.94] : [0.02, (1 - ar / b) / 2, 0.96, ar / b]; };
    const visible = (c: Cloth) => c.x + c.w > -60 && c.x < W + 60;
    const draw = (c: Cloth, a: Tex, b: Tex, m: number, ca: V4, cb: V4) => {
      c.upload();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(um, m); gl.uniform1f(ur, c.roll); gl.uniform4fv(uca, ca); gl.uniform4fv(ucb, cb); gl.drawElements(gl.TRIANGLES, c.count, gl.UNSIGNED_SHORT, 0);
    };
    const nextReady = (from: number) => { for (let k = 1; k < texs.length; k++) { const j = (from + k) % texs.length; if (texs[j]) return j; } return from; };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const gapMs = now - last; last = now; if (!W || !cloths.length) return;
      // วัดความลื่น ~3 วิแรกหลังมีผ้า: ต่ำกว่า ~20 ภาพ/วิ เกินครึ่ง = เครื่องไม่ไหว → รูปนิ่ง
      if (seen < 60 && texs.some(Boolean) && gapMs < 400) { seen++; if (gapMs > 50) slow++; if (seen === 60 && slow > 32) { fail.current(); return; } }
      acc += Math.min(50, gapMs);
      for (let n = 0; acc >= 16.6 && n < 3; n++) {
        acc -= 16.6; T += 0.0166;
        if (look === "row") {
          if (!drag) vel += (-0.28 - vel) * 0.035;
          vel = clamp(vel, -26, 26);
          const dx = drag ? clamp(drag.d, -60, 60) : vel; if (drag) { vel = vel * 0.6 + dx * 0.4; drag.d -= dx; }
          const edge = (len - W) / 2;
          for (const c of cloths) {
            // ผืนที่เห็น: ขอบบนไปก่อน ชายผ้าตามทีหลัง (แกว่ง) · ผืนนอกจอไม่ได้คิดแรง → เลื่อนทั้งผืน
            if (visible(c)) { c.x += dx * 0.2; c.shift(dx * 0.8); } else c.shift(dx);
            if (c.x + c.w < -edge) c.shift(len); else if (c.x > W + edge) c.shift(-len);
          }
        }
        for (const c of cloths) if (visible(c)) c.step(T, M);
        M.vx *= 0.86; M.vy *= 0.86;
      }
      if (acc > 50) acc = 0;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform2f(uR, W, H);
      if (look === "curtain") {
        if (!texs[show.a]) { const j = nextReady(show.a); if (texs[j]) { show.a = show.b = j; } else return; }
        if (!show.at) show.at = now;
        if (!out && now - show.at > 6500) { if (!show.m) show.b = nextReady(show.a); show.m = show.b === show.a ? 0 : Math.min(1, (now - show.at - 6500) / 1400); if (show.m >= 1) { show.a = show.b; show.m = 0; show.at = now; } }
      }
      for (const c of cloths) {
        const a = look === "row" ? texs[c.fab] : texs[show.a]; if (!a || !visible(c)) continue;
        const late = look === "row" ? clamp((c.x + c.w / 2) / W, 0, 1) * 0.55 : 0;
        const from = look === "row" ? a.readyAt : Math.min(...texs.map((x) => x?.readyAt ?? Infinity));
        c.roll = ease((now - from - 100) / 1500 - late); if (out) c.roll *= 1 - ease((now - out) / 900 - late * 0.5);
        if (c.roll < 0.012) continue;
        if (look === "row") draw(c, a, a, 0, FULL, FULL); else { const b = texs[show.b] ?? a; draw(c, a, b, show.m, cover(a.ar), cover(b.ar)); }
      }
    };

    const at = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
    const move = (e: PointerEvent) => { const [x, y] = at(e); if (M.on) { M.vx += (x - M.x) * 0.35; M.vy += (y - M.y) * 0.35; if (drag) drag.d += x - M.x; } M.x = x; M.y = y; M.on = true; };
    const down = (e: PointerEvent) => { try { cv.setPointerCapture(e.pointerId); } catch { /* ไม่รองรับ */ } [M.x, M.y] = at(e); M.on = true; if (look === "row") { drag = { d: 0 }; cv.style.cursor = "grabbing"; } };
    const up = (e: PointerEvent) => { drag = null; if (look === "row") cv.style.cursor = "grab"; if (e.pointerType !== "mouse") M.on = false; };
    const leaveBox = () => { M.on = false; };
    const wheel = (e: WheelEvent) => {
      const side = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (look !== "row" || (!side && document.documentElement.scrollHeight > innerHeight + 4)) return;   // หน้าเลื่อนลงได้ = ปล่อยให้เลื่อน
      e.preventDefault(); vel -= (side ? e.deltaX : e.deltaY) * 0.05;
    };
    const parent = host.parentElement ?? host;
    parent.addEventListener("pointermove", move); parent.addEventListener("pointerleave", leaveBox);
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", wheel, { passive: false });
    const lost = (e: Event) => { e.preventDefault(); if (alive) fail.current(); };
    cv.addEventListener("webglcontextlost", lost);
    const ro = new ResizeObserver(() => { if (host.clientWidth !== Math.round(W * scale) || host.clientHeight !== Math.round(H * scale)) build(); });
    build(); ro.observe(host); raf = requestAnimationFrame(frame);
    ctl.current = { leave: () => { out = performance.now(); }, nudge: () => cloths.forEach((c) => c.nudge(T)) };
    return () => {
      alive = false; cancelAnimationFrame(raf); ro.disconnect(); ctl.current = null;
      parent.removeEventListener("pointermove", move); parent.removeEventListener("pointerleave", leaveBox);
      gl.getExtension("WEBGL_lose_context")?.loseContext(); cv.remove();
    };
  }, [fabrics, look]);
  useEffect(() => { if (leaving) ctl.current?.leave(); }, [leaving]);
  useEffect(() => { if (nudge) ctl.current?.nudge(); }, [nudge]);
  return <div ref={box} className="absolute inset-0" aria-hidden />;
}
