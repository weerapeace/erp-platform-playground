"use client";
/**
 * สตูดิโอขยับรูปวาด — ตัววาด (WebGL2 ไม่ใช้ไลบรารี) · วิธีงอภาพด้วยตาข่ายยกมาจากตัวมาสคอตหน้าเว็บ
 *   draw(doc, t, view) วาด 1 เฟรม → จอ · วิดีโอ · GIF · แผ่นภาพขยับ ใช้ตัวเดียวกัน = ได้ภาพเหมือนกัน
 */
import { faceNow, poseAt } from "./anim";
import { gridMesh, pointWeights, worldMats, type Mat, type Pose } from "./rig";
import type { Bone, PuppetDoc, PuppetLayer, Srcs } from "./types";

/** ส่วนของแผ่นงานที่อยู่ในภาพ: จุดมุมซ้ายบน + พิกเซลภาพต่อ 1 หน่วยงาน */
export type View = { x: number; y: number; scale: number };
type Mesh = { key: string; vao: WebGLVertexArrayObject; vbo: WebGLBuffer; ubo: WebGLBuffer; ibo: WebGLBuffer; src: Float32Array; out: Float32Array; n: number; bones: string[]; wi: Uint8Array; wv: Float32Array };
const MAXW = 4;
const nearEye = (eyes: PuppetDoc["eyes"], x: number) => { let e = eyes[0]; for (const q of eyes) if (Math.abs(q.x - x) - q.w / 2 < Math.abs(e.x - x) - e.w / 2) e = q; return e; };

const VS = "#version 300 es\nin vec2 p;in vec2 u;out vec2 v;uniform vec4 w;void main(){v=u;gl_Position=vec4((p.x-w.x)*w.z-1.,1.-(p.y-w.y)*w.w,0,1);}";
const FS = "#version 300 es\nprecision mediump float;in vec2 v;out vec4 o;uniform sampler2D t;uniform float a;uniform float d;void main(){vec4 c=texture(t,v);o=vec4(mix(c.rgb,vec3(.29,.13,.17)*c.a,d),c.a)*a;}";

export class PuppetGL {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private tex = new Map<string, WebGLTexture>();
  private mesh = new Map<string, Mesh>();
  private uView!: WebGLUniformLocation; private uA!: WebGLUniformLocation; private uD!: WebGLUniformLocation; private aP = 0; private aU = 1;
  private lost = false;
  onRestore: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("no webgl2");
    this.gl = gl; this.setup();
    canvas.addEventListener("webglcontextlost", this.onLost); canvas.addEventListener("webglcontextrestored", this.onBack);
  }
  private onLost = (e: Event) => { e.preventDefault(); this.lost = true; };
  private onBack = () => { this.lost = false; this.tex.clear(); this.mesh.clear(); this.setup(); this.onRestore?.(); };
  private setup() {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); }
    gl.bindAttribLocation(p, 0, "p"); gl.bindAttribLocation(p, 1, "u"); gl.linkProgram(p); gl.useProgram(p);
    this.uView = gl.getUniformLocation(p, "w")!; this.uA = gl.getUniformLocation(p, "a")!; this.uD = gl.getUniformLocation(p, "d")!;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  private texture(src: string, c: HTMLCanvasElement) {
    const gl = this.gl, hit = this.tex.get(src); if (hit) return hit;
    const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex.set(src, t); return t;
  }
  private meshOf(l: PuppetLayer, bones: readonly Bone[], bonesKey: string): Mesh {
    const key = `${l.src}|${l.left},${l.top}|${l.role}|${l.bones.join(",")}|${bonesKey}`, old = this.mesh.get(l.id);
    if (old?.key === key) return old;
    const gl = this.gl; if (old) this.drop(old);
    const g = gridMesh(l.w, l.h, l.role !== "none" ? 6 : l.bones.length > 1 ? 16 : 200), n = g.pts.length / 2;
    const uv = new Float32Array(n * 2), src = new Float32Array(n * 2), names: string[] = [], wi = new Uint8Array(n * MAXW), wv = new Float32Array(n * MAXW);
    for (let i = 0; i < n; i++) {
      const x = g.pts[i * 2], y = g.pts[i * 2 + 1];
      uv[i * 2] = x / l.w; uv[i * 2 + 1] = y / l.h; src[i * 2] = x + l.left; src[i * 2 + 1] = y + l.top;
      const w = pointWeights(l.bones, bones, x + l.left, y + l.top).sort((a, b) => b[1] - a[1]).slice(0, MAXW), sum = w.reduce((a, [, v]) => a + v, 0) || 1;
      w.forEach(([id, v], k) => { let j = names.indexOf(id); if (j < 0) j = names.push(id) - 1; wi[i * MAXW + k] = j; wv[i * MAXW + k] = v / sum; });
    }
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, src.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(this.aP); gl.vertexAttribPointer(this.aP, 2, gl.FLOAT, false, 0, 0);
    const ubo = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, ubo); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW); gl.enableVertexAttribArray(this.aU); gl.vertexAttribPointer(this.aU, 2, gl.FLOAT, false, 0, 0);
    const ibo = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
    const m: Mesh = { key, vao, vbo, ubo, ibo, src, out: new Float32Array(n * 2), n: g.idx.length, bones: names, wi, wv };
    this.mesh.set(l.id, m); return m;
  }
  private drop(m: Mesh) { const gl = this.gl; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ubo); gl.deleteBuffer(m.ibo); }

  /** ลบรูป/ตาข่ายที่ไม่มีชั้นไหนใช้แล้ว (keep = รูปที่ยังอยู่ในประวัติย้อนกลับ) */
  prune(doc: PuppetDoc) {
    const s = new Set(doc.layers.map((l) => l.src)), ids = new Set(doc.layers.map((l) => l.id));
    for (const [k, t] of this.tex) if (!s.has(k)) { this.gl.deleteTexture(t); this.tex.delete(k); }
    for (const [k, m] of this.mesh) if (!ids.has(k)) { this.drop(m); this.mesh.delete(k); }
  }

  draw(doc: PuppetDoc, srcs: Srcs, t: number, view: View, pose: Pose = poseAt(doc, t)) {
    const gl = this.gl; if (this.lost) return;
    const W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(this.uView, view.x, view.y, (2 * view.scale) / W, (2 * view.scale) / H);
    const mats = worldMats(doc.bones, pose), rootM: Mat = [1, 0, 0, 1, pose.x, pose.y];
    const f = faceNow(doc, t), midX = doc.eyes.length > 1 ? doc.eyes.reduce((a, e) => a + e.x, 0) / doc.eyes.length : doc.bones.find((b) => b.id === "head")?.x ?? doc.w / 2;
    const bonesKey = doc.bones.map((b) => `${b.id}:${b.parent}:${b.kind}:${b.x},${b.y},${b.tx},${b.ty}`).join(";");
    for (const l of doc.layers) {
      const c = srcs.get(l.src); if (!c || !f.shown(l)) continue;
      const m = this.meshOf(l, doc.bones, bonesKey), M = m.bones.map((id) => mats.get(id) ?? rootM), o = m.out, s = m.src;
      const eye = l.role === "eye" && !l.face, mouth = l.role === "mouth" && !l.face, brow = l.role === "brow" && !l.face, cx = l.left + l.w / 2, cy = l.top + l.h * 0.35;
      for (let i = 0, k = 0; i < s.length; i += 2, k += MAXW) {
        let x = s[i], y = s[i + 1];
        if (eye && doc.eyes.length) {
          const e = nearEye(doc.eyes, x);
          const py = e.y + e.h * 0.22, u = (x - e.x) / (e.w / 2 || 1);
          y = py + (y - py) * f.open - f.arc * e.h * 0.45 * Math.max(0, 1 - u * u);
          if (f.tilt) y += f.tilt * e.h * Math.max(0, 0.5 + 0.5 * u * (midX < e.x ? -1 : 1)) * Math.max(0, Math.min(1, (py - s[i + 1]) / (e.h * 0.6) + 0.35));   // หัวตากดลง = ตาโกรธ
        } else if (mouth) { const u = (x - cx) / (l.w / 2 || 1); x = cx + (x - cx) * f.mx; y = cy + (y - cy) * f.my + f.bend * l.w * 0.12 * (0.5 - u * u); }
        else if (brow && (f.by || f.bt)) {
          const e = doc.eyes.length ? nearEye(doc.eyes, x) : { x: cx, w: l.w, h: l.h * 3 }, u = Math.max(-1.2, Math.min(1.2, (x - e.x) / (e.w / 2 || 1)));
          y += e.h * (f.by + f.bt * 0.5 * u * (midX < e.x ? -1 : 1));
        }
        let X = 0, Y = 0, any = false;
        for (let q = 0; q < MAXW; q++) { const w = m.wv[k + q]; if (!w) break; any = true; const A = M[m.wi[k + q]]; X += w * (A[0] * x + A[2] * y + A[4]); Y += w * (A[1] * x + A[3] * y + A[5]); }
        o[i] = any ? X : x + rootM[4]; o[i + 1] = any ? Y : y + rootM[5];
      }
      const tex = this.texture(l.src, c);
      gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, o);
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(this.uA, l.opacity); gl.uniform1f(this.uD, eye ? Math.max(0, Math.min(1, (0.5 - f.open) / 0.25)) : 0);   // ตาเกือบปิด = เส้นสีขนตา ไม่ใช่ตาขาวถูกบีบ
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    }
  }
  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost); this.canvas.removeEventListener("webglcontextrestored", this.onBack);
    this.mesh.forEach((m) => this.drop(m)); this.tex.forEach((t) => this.gl.deleteTexture(t)); this.mesh.clear(); this.tex.clear();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
