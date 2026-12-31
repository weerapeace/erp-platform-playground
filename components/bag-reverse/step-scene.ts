/**
 * 🔍 ฉากซูมท่ามือของขั้นตอนการทำ — ผ้าหนาจริง พับโค้งได้ พร้อมเครื่องมือ (three.js r128)
 *   ผ้า 1 ชั้น (Layer) = แถบยาวตามแนวเย็บ (แกน x) มี "รอยพับ" หลายจุด · รูปตัดคิดจากการเดินตามเนื้อผ้า จึงพับ/คลี่/หุ้มได้ด้วยสูตรเดียว
 *   แต่ละท่า (Op) = ฟังก์ชันที่เปลี่ยนสถานะตาม t 0–1 · ภาพ ณ จุดใดก็ได้ = เล่นท่าก่อนหน้าจนจบแล้วเล่นท่านี้ถึง t (เลื่อนไปมาได้ ไม่มีของค้าง)
 *   ไม่รู้จัก React · ใช้ที่ ./step-stage (หน้าจอ) และหน้าพิมพ์ใบขั้นตอน (ถ่ายภาพนิ่ง)
 */
import type { Three } from "@/lib/three-loader";
import type { BagSeam } from "@/lib/bag-reverse";
import type { PieceSkin } from "@/lib/bag-reverse-look";
import type { Op } from "@/lib/bag-reverse-steps";
import type { Pt } from "@/lib/pattern-shape";
import { moodRoom } from "@/components/bag-look-3d/mood";
import { createSkins } from "./skin-tex";

export type StepSpec = { key: string; ops: Op[]; seam?: BagSeam; /** รูปชิ้นที่ใช้ในท่าตัด */ outline: Pt[]; col: { out: string; lin: string; zip: string; hard: string; tape: string }; skin: PieceSkin; leather: boolean };
type Hinge = { s: number; th: (x: number) => number; r: number };
type Layer = { col: "out" | "lin" | "zip" | "hard" | "tape" | "foam"; L: number; at: number; z: number; y: number; hinges: Hinge[]; base?: number; flip?: boolean; half?: number; th?: number; teeth?: number; cut?: (x: number) => number; thin?: (x: number) => number; dx?: number; strip?: boolean; /** พับลึกเท่าไร (ไม่ใส่ = A) */ fa?: number; /** ตัดริมทั้งสองปลายของชั้น */ both?: boolean; /** คว่ำหน้า: ด้านสวยอยู่ล่าง */ down?: boolean };
type Stitch = { pts: Pt[]; p: number; hide?: boolean; lift?: number };
type Tool = { k: "machine" | "brush" | "roller" | "blade" | "pen" | "punch" | "iron" | "wheel" | "scissors" | "flame" | "hook" | "needles" | "slick"; x: number; z: number; y?: number; spin?: number };
type St = { L: Layer[]; wait: Layer[]; stitch: Stitch[]; glue: number; /** กาวส่วนที่พับทับไปแล้ว */ gone: number; tool: Tool | null; clips: { x: number; on: boolean }[]; line: number; nick: number; bead: number; holes: number; hard: number; off: number; bag: { f: number; flip: number } | null; piece: { mark: number; cut: number; lift: number } | null; ztop: number; /** ไส้กลมในหนังที่ม้วน */ core: { y: number; z: number; r: number } | null; /** เส้นไส้ไก่ถึงไหน */ cord: number; /** ท่อผ้า: พลิกแล้วกี่ส่วน · ไส้เข้าแล้วกี่ส่วน */ tube: { p: number; foam: number } | null; /** ห่วง z */ ring: number | null; /** ขอบสูงจากโต๊ะ */ rise: number; /** ขอบขัดเงา ไม่ใช่สี */ shine: boolean };

const HALF = 6, NX = 73, NS = 60, A = 1.3, TH = 0.13, MAXL = 7, clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
/** พับไล่ตามแนวเหมือนมือรูดไป */
const along = (p: number, k = 1) => (x: number) => ease(p * 1.7 - ((x + HALF) / (2 * HALF)) * 0.7) * k;

export function createStepScene(T: Three, canvas: HTMLCanvasElement, changed: () => void = () => undefined) {
  const trash: { dispose?: () => void }[] = [], keep = <X extends { dispose: () => void }>(a: X): X => { trash.push(a); return a; }, lin = (c: string) => new T.Color(c).convertSRGBToLinear();
  const rd = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }), sc = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.5, 200);
  rd.outputEncoding = T.sRGBEncoding; rd.toneMapping = T.ACESFilmicToneMapping; rd.toneMappingExposure = 0.85; rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFSoftShadowMap;
  const sun = new T.DirectionalLight(0xffffff, 0.95); sun.position.set(-7, 16, 7); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 2, far: 40 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4; sc.add(sun, new T.HemisphereLight(0xffffff, 0xcfc4bd, 0.35));
  { const pm = keep(new T.PMREMGenerator(rd)) as Three, room = moodRoom(T, { mood: "studio", dir: -35 }), rt = pm.fromScene(room.scene, 0.02, 1, 1000); sc.environment = keep(rt).texture; room.free(); }
  let dead = false; const skins = createSkins(T, keep, () => { if (!dead) { dressed = ""; changed(); } });
  const mat = (o: object = {}) => keep(new T.MeshPhysicalMaterial({ side: T.DoubleSide, roughness: 0.7, envMapIntensity: 0.6, ...o })) as Three;
  const M = { out: mat(), outBack: mat({ roughness: 0.95 }), lin: mat(), linBack: mat({ roughness: 0.95 }), zip: mat({ roughness: 0.8 }), hard: mat({ roughness: 0.4 }), tape: mat({ roughness: 0.75 }), foam: mat({ color: lin("#f4f1e8"), roughness: 1 }), rim: mat({ roughness: 0.95 }), thread: mat({ color: lin("#fff4dc"), roughness: 0.6 }), glue: mat({ color: lin("#e9a23b"), roughness: 0.12, transparent: true, opacity: 0.72, clearcoat: 1 }), bead: mat({ roughness: 0.25, clearcoat: 0.6 }),
    steel: mat({ color: lin("#cfd3d8"), metalness: 1, roughness: 0.25, envMapIntensity: 1.3 }), enamel: mat({ color: lin("#e8ecef"), roughness: 0.3, clearcoat: 0.6 }), wood: mat({ color: lin("#9a6236"), roughness: 0.6 }), dark: mat({ color: lin("#23262b"), roughness: 0.5 }), blue: mat({ color: lin("#2f7fd6"), roughness: 0.4 }), ink: mat({ color: lin("#8e98a6"), roughness: 0.5, metalness: 0.4 }), hole: mat({ color: lin("#1b1310"), roughness: 1 }), rubber: mat({ color: lin("#4a4d52"), roughness: 0.9 }) };
  const world = new T.Group(); sc.add(world); sc.background = new T.Color("#e9edec"); sc.fog = new T.Fog(lin("#f2f5f4"), 34, 90);
  const table = new T.Mesh(keep(new T.PlaneGeometry(400, 400)), mat({ color: lin("#dfe5e4"), roughness: 0.95 })); table.rotation.x = -Math.PI / 2; table.position.y = -0.02; table.receiveShadow = true; sc.add(table);
  { const g = keep(new T.GridHelper(80, 80, 0xbccac8, 0xcdd7d5)); g.position.y = -0.012; sc.add(g); }

  /* ── ผ้า 1 ชั้น: หน้า หลัง และสันหนา ── */
  type Mesh3 = { root: Three; face: Three; back: Three; rim: Three; fp: Float32Array; bp: Float32Array; fn: Float32Array; bn: Float32Array; uv: Three; rp: Float32Array; teeth: Three };
  const quad = (nu: number, nv: number, flip = false) => { const ix: number[] = []; for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const a = j * nu + i; if (flip) ix.push(a, a + nu, a + 1, a + 1, a + nu, a + nu + 1); else ix.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); } return ix; };
  const RIM = 2 * (NX + NS), slabs: Mesh3[] = Array.from({ length: MAXL }, () => {
    const root = new T.Group(), mk = (n: number, ix: number[]) => { const g = keep(new T.BufferGeometry()) as Three; g.setAttribute("position", new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("uv", new T.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(ix); const o = new T.Mesh(g, M.out); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; root.add(o); return o; };
    const face = mk(NX * NS, quad(NX, NS)), back = mk(NX * NS, quad(NX, NS, true)), rim = mk(RIM * 2, quad(RIM, 2)), teeth = new T.InstancedMesh(keep(new T.BoxGeometry(0.1, 0.09, 0.2)), M.steel, 80); teeth.castShadow = true; teeth.frustumCulled = false; root.add(teeth); world.add(root);
    return { root, face, back, rim, fp: face.geometry.attributes.position.array, bp: back.geometry.attributes.position.array, fn: face.geometry.attributes.normal.array, bn: back.geometry.attributes.normal.array, uv: face.geometry.attributes.uv, rp: rim.geometry.attributes.position.array, teeth };
  });
  /** รูปตัดของชั้นผ้าที่ตำแหน่ง x: [z, y, nz, ny, s] ต่อจุด เรียงจากริมที่เย็บ (s=0) เข้าไปในตัว */
  const sect = new Float32Array(NS * 5), samples = new Float32Array(NS);
  function sample(l: Layer) {
    const pts: number[] = [], hs = l.hinges; for (const h of hs) { const w = Math.PI * h.r, dir = h.s < l.at ? -1 : 1, n = Math.min(14, Math.floor((NS - 12) / hs.length) - 1); for (let i = 0; i <= n; i++) pts.push(clamp(h.s + (dir * w * i) / n, 0, l.L)); }
    const rest = NS - pts.length; for (let i = 0; i < rest; i++) pts.push((l.L * i) / (rest - 1)); pts.sort((a, b) => a - b); for (let i = 0; i < NS; i++) samples[i] = pts[i];
  }
  function section(l: Layer, x: number, out = sect) {
    const base = l.base ?? 0, k0 = l.cut?.(x) ?? 0, sgn = l.flip ? -1 : 1, th = l.hinges.map((h) => ({ s: h.s, r: h.r, t: h.th(x) })); let mid = 0; while (mid < NS - 1 && samples[mid] < l.at) mid++;
    const put = (i: number, z: number, y: number, nz: number, ny: number, s: number) => { out[i * 5] = l.z + sgn * z; out[i * 5 + 1] = l.y + y; out[i * 5 + 2] = sgn * nz; out[i * 5 + 3] = ny; out[i * 5 + 4] = s; };
    for (const dir of [-1, 1] as const) {
      let z = 0, y = 0, prev = l.at;
      for (let i = dir < 0 ? mid - 1 : mid; dir < 0 ? i >= 0 : i < NS; i += dir) {
        let s = samples[i]; if (dir < 0 && s < k0) s = k0; if (l.both && dir > 0 && s > l.L - k0) s = l.L - k0; const ds = Math.abs(s - prev), m = (s + prev) / 2; let a = 0, b = 0;
        for (const h of th) if (dir < 0 ? h.s <= l.at : h.s > l.at) { const w = Math.max(1e-4, Math.abs(h.t) * h.r), f = (v: number) => clamp((dir < 0 ? h.s - v : v - h.s) / w) * h.t; a += f(m); b += f(s); }
        const g = dir < 0 ? base + a : base + Math.PI - a, e = dir < 0 ? base + b : base + Math.PI - b; z += Math.cos(g) * ds; y += Math.sin(g) * ds; prev = s;
        if (dir < 0) put(i, z, y, -Math.sin(e), Math.cos(e), s); else put(i, z, y, Math.sin(e), -Math.cos(e), s);
      }
    }
    return out;
  }
  let tile: [number, number] = [4, 4];
  const thick = (l: Layer, s: number, x: number) => { const t = l.th ?? TH, c = l.thin?.(x) ?? 0; return c > 0 && s < 1.5 ? t * (1 - c * (1 - (0.3 + (0.7 * s) / 1.5))) : t; };
  const mO = new T.Matrix4(), qO = new T.Quaternion(), pO = new T.Vector3(), one = new T.Vector3(1, 1, 1), hid = new T.Matrix4().makeScale(0, 0, 0), eO = new T.Euler();
  function drawLayer(m: Mesh3, l: Layer) {
    m.root.visible = true; sample(l); const half = l.half ?? HALF, dx = l.dx ?? 0, sg = l.flip ? -1 : 1, u = m.uv.array as Float32Array;
    const right = l.col === "out" ? M.out : M[l.col], wrong = l.col === "out" ? M.outBack : l.col === "lin" ? M.linBack : M[l.col]; m.face.material = l.down ? wrong : right; m.back.material = l.down ? right : wrong; m.rim.material = l.col === "out" ? M.rim : M[l.col];
    for (let i = 0; i < NX; i++) {
      const x = -half + (2 * half * i) / (NX - 1); section(l, x);
      for (let j = 0; j < NS; j++) { const q = j * 5, k = (j * NX + i) * 3, h = thick(l, sect[q + 4], x) / 2, z = sect[q], y = sect[q + 1], nz = sect[q + 2], ny = sect[q + 3]; m.fp[k] = m.bp[k] = x + dx; m.fp[k + 1] = y + ny * h; m.fp[k + 2] = z + nz * h; const h2 = (l.th ?? TH) - h; m.bp[k + 1] = y - ny * Math.min(h, h2); m.bp[k + 2] = z - nz * Math.min(h, h2); m.fn[k] = m.bn[k] = 0; m.fn[k + 1] = ny * sg; m.fn[k + 2] = nz * sg; m.bn[k + 1] = -ny * sg; m.bn[k + 2] = -nz * sg; const o = (j * NX + i) * 2; u[o] = x / tile[0]; u[o + 1] = sect[q + 4] / tile[1]; }
    }
    // สันรอบชิ้น
    let r = 0; const edge = (i: number, j: number) => { const k = (j * NX + i) * 3, a = r * 3, b = (RIM + r) * 3; for (let d = 0; d < 3; d++) { m.rp[a + d] = m.fp[k + d]; m.rp[b + d] = m.bp[k + d]; } r++; };
    for (let i = 0; i < NX; i++) edge(i, 0); for (let j = 0; j < NS; j++) edge(NX - 1, j); for (let i = NX - 1; i >= 0; i--) edge(i, NS - 1); for (let j = NS - 1; j >= 0; j--) edge(0, j);
    for (const o of [m.face, m.back, m.rim]) { o.geometry.attributes.position.needsUpdate = true; o.geometry.attributes.normal.needsUpdate = true; } m.uv.needsUpdate = true; m.rim.geometry.computeVertexNormals();
    m.teeth.visible = l.teeth != null; if (l.teeth != null) { let n = 0; for (let i = 0; i < 80; i++) { const x = -half + 0.1 + i * 0.152; if (x > half) { m.teeth.setMatrixAt(i, hid); continue; } section(l, x); let b = 0; for (let j = 1; j < NS; j++) if (Math.abs(sect[j * 5 + 4] - l.teeth) < Math.abs(sect[b * 5 + 4] - l.teeth)) b = j; const q = b * 5; const up = TH * (l.down ? -0.7 : 0.7); pO.set(x + dx, sect[q + 1] + sect[q + 3] * up, sect[q] + sect[q + 2] * up + (n++ % 2 ? 0.06 : -0.06)); qO.setFromEuler(eO.set(Math.atan2(sect[q + 2], sect[q + 3]), 0, 0)); m.teeth.setMatrixAt(i, mO.compose(pO, qO, one)); } m.teeth.instanceMatrix.needsUpdate = true; }
  }
  /** ผิวบนสุดของกองผ้าที่จุด (x, z) */
  function topAt(L: Layer[], x: number, z: number): number {
    let best = 0; for (const l of L) { const half = l.half ?? HALF, lx = x - (l.dx ?? 0); if (Math.abs(lx) > half + 0.01) continue; sample(l); section(l, lx); for (let j = 1; j < NS; j++) { const a = sect[j * 5 - 5], b = sect[j * 5]; if ((z - a) * (z - b) > 0 || a === b) continue; const f = (z - a) / (b - a), y = sect[j * 5 - 4] + (sect[j * 5 + 1] - sect[j * 5 - 4]) * f + (l.th ?? TH) / 2; if (y > best) best = y; } } return best;
  }

  /* ── ของประกอบ ── */
  const pool = (g: Three, m: Three, n: number) => { const o = new T.InstancedMesh(keep(g), m, n); o.frustumCulled = false; o.castShadow = true; world.add(o); return o; };
  const stitchM = pool(new T.CylinderGeometry(0.045, 0.045, 0.27, 7), M.thread, 260), holeM = pool(new T.CylinderGeometry(0.16, 0.16, 0.03, 16), M.hole, 4), nickM = pool(new T.ConeGeometry(0.2, 0.75, 3), M.hole, 8), dashM = pool(new T.BoxGeometry(0.3, 0.012, 0.05), M.ink, 90);
  const strip = (nu: number, nv: number, m: Three) => { const g = keep(new T.BufferGeometry()) as Three; g.setAttribute("position", new T.BufferAttribute(new Float32Array(nu * nv * 3), 3)); g.setIndex(quad(nu, nv)); const o = new T.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; world.add(o); return { o, set: (f: (i: number, j: number) => [number, number, number]) => { const p = g.attributes.position; let n = 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) p.setXYZ(n++, ...f(i, j)); p.needsUpdate = true; g.computeVertexNormals(); } }; };
  const glue = strip(60, 5, M.glue), bead = strip(60, 9, M.bead), offcut = strip(40, 3, M.outBack); offcut.o.castShadow = bead.o.castShadow = true;
  const part = (g: Three, m: Three, to: Three, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new T.Mesh(keep(g), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  const tools = {} as Record<Tool["k"], Three>, tool = (k: Tool["k"]) => { const g = new T.Group(); world.add(g); tools[k] = g; return g; };
  const needle = new T.Group();
  { const g = tool("machine"); part(new T.CylinderGeometry(0.16, 0.16, 2.6, 18), M.steel, needle, 0, 2.6, 0); part(new T.CylinderGeometry(0.24, 0.24, 0.5, 18), M.steel, needle, 0, 1.4, 0); part(new T.CylinderGeometry(0.06, 0.012, 1.3, 10), M.steel, needle, 0, 0.62, 0); g.add(needle);
    part(new T.CylinderGeometry(0.13, 0.13, 3, 14), M.steel, g, 0, 2.2, -0.55); part(new T.BoxGeometry(0.75, 0.32, 0.5), M.steel, g, 0, 0.75, -0.45); for (const x of [-0.24, 0.24]) { part(new T.BoxGeometry(0.22, 0.1, 1.25), M.steel, g, x, 0.06, 0.05); part(new T.BoxGeometry(0.22, 0.1, 0.42), M.steel, g, x, 0.16, 0.78, -0.55); } part(new T.BoxGeometry(0.5, 0.5, 0.2), M.steel, g, 0, 0.42, -0.5);
    const s = new T.Shape(); s.moveTo(-0.95, 0); s.lineTo(0.95, 0); s.quadraticCurveTo(1.2, 0, 1.2, 0.3); s.lineTo(1.2, 3.6); s.lineTo(-1.2, 3.6); s.lineTo(-1.2, 0.3); s.quadraticCurveTo(-1.2, 0, -0.95, 0); part(new T.ExtrudeGeometry(s, { depth: 1.5, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 4 }), M.enamel, g, 0, 3.1, -1.2); part(new T.CylinderGeometry(0.018, 0.018, 3.2, 6), M.thread, g, 0.09, 1.9, 0.16, 0.05); }
  { const g = tool("brush"), h = new T.Group(); h.rotation.set(-0.5, 0, -0.55); g.add(h); part(new T.CylinderGeometry(0.16, 0.34, 0.9, 16), M.dark, h, 0, 0.42, 0); part(new T.CylinderGeometry(0.2, 0.2, 0.5, 16), M.steel, h, 0, 1.05, 0); part(new T.CylinderGeometry(0.24, 0.13, 4, 16), M.wood, h, 0, 3.2, 0); }
  { const g = tool("roller"), w = new T.Group(); g.add(w); g.userData.wheel = w; part(new T.CylinderGeometry(0.75, 0.75, 1.7, 36), M.rubber, w, 0, 0.75, 0, Math.PI / 2); for (const z of [-0.95, 0.95]) part(new T.BoxGeometry(0.16, 1.5, 0.1), M.steel, g, 0.3, 1.3, z, 0, 0, -0.45); part(new T.BoxGeometry(0.2, 0.16, 2), M.steel, g, 0.62, 2, 0); part(new T.CylinderGeometry(0.24, 0.3, 3.6, 18), M.wood, g, 1.55, 3.5, 0, 0, 0, -0.55); }
  { const g = tool("blade"), h = new T.Group(); h.rotation.set(0, 0, -0.65); g.add(h); const s = new T.Shape(); s.moveTo(0, 0); s.lineTo(0.42, 1.1); s.lineTo(-0.3, 1.1); part(new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), M.steel, h, 0, 0, -0.025); part(new T.BoxGeometry(0.75, 3.8, 0.42), M.blue, h, 0.05, 2.9, 0); part(new T.BoxGeometry(0.5, 0.5, 0.5), M.dark, h, 0.05, 1.2, 0); }
  { const g = tool("pen"), h = new T.Group(); h.rotation.set(-0.35, 0, -0.6); g.add(h); part(new T.CylinderGeometry(0.15, 0.02, 0.5, 14), M.steel, h, 0, 0.25, 0); part(new T.CylinderGeometry(0.15, 0.15, 4, 14), M.ink, h, 0, 2.5, 0); }
  { const g = tool("punch"); part(new T.CylinderGeometry(0.3, 0.17, 1.1, 20), M.steel, g, 0, 0.55, 0); part(new T.CylinderGeometry(0.42, 0.42, 1.8, 20), M.steel, g, 0, 2, 0); part(new T.CylinderGeometry(0.62, 0.62, 1.4, 24), M.dark, g, 0, 3.6, 0); }
  { const g = tool("iron"), s = new T.Shape(); s.moveTo(2.1, 0); s.quadraticCurveTo(0.8, 0.95, -1.4, 0.9); s.lineTo(-1.4, -0.9); s.quadraticCurveTo(0.8, -0.95, 2.1, 0); part(new T.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04 }), M.steel, g, 0, 0.05, 0, -Math.PI / 2); part(new T.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.2 }), M.enamel, g, -0.1, 0.35, 0, -Math.PI / 2).scale.set(0.82, 0.82, 1); part(new T.TorusGeometry(0.95, 0.17, 10, 24, Math.PI), M.dark, g, -0.35, 1.35, 0); }
  { const g = tool("wheel"), w = new T.Group(); g.add(w); g.userData.wheel = w; part(new T.CylinderGeometry(0.6, 0.6, 0.34, 32), M.bead, w, 0, 0, 0.35, Math.PI / 2); part(new T.CylinderGeometry(0.09, 0.09, 0.9, 12), M.steel, g, 0, 0, 0.6, Math.PI / 2); part(new T.CylinderGeometry(0.22, 0.26, 3.4, 16), M.wood, g, 0.8, 1.7, 1.1, 0.2, 0, -0.45); }
  { const g = tool("scissors"); for (const k of [-1, 1]) { const h = new T.Group(); h.rotation.y = k * 0.16; h.name = `${k}`; g.add(h); const s = new T.Shape(); s.moveTo(0, 0); s.lineTo(2.1, 0.06 * k); s.lineTo(2.1, 0.3 * k); s.quadraticCurveTo(1, 0.3 * k, 0, 0); part(new T.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }), M.steel, h, 0, 0.3 + k * 0.05, 0, -Math.PI / 2, 0, 0); part(new T.TorusGeometry(0.5, 0.13, 10, 24), M.dark, h, 3.1, 0.35, -k * 0.62, Math.PI / 2); part(new T.BoxGeometry(0.9, 0.12, 0.24), M.dark, h, 2.35, 0.35, -k * 0.24, 0, k * 0.3); } g.rotation.y = -Math.PI / 2; }
  { const g = tool("flame"), fire = mat({ color: lin("#ffb13d"), emissive: lin("#ff7a1a"), roughness: 1, transparent: true, opacity: 0.85 }), blue = mat({ color: lin("#7fb8ff"), emissive: lin("#3b82f6"), roughness: 1, transparent: true, opacity: 0.8 }); part(new T.SphereGeometry(0.2, 16, 12), fire, g, 0, 0.12, 0.35).scale.set(1, 1, 2.4); part(new T.SphereGeometry(0.12, 12, 10), blue, g, 0, 0.12, 0.7).scale.set(1, 1, 1.6); const h = new T.Group(); h.rotation.x = 1.15; h.position.set(0, 0.12, 0.8); g.add(h); part(new T.CylinderGeometry(0.16, 0.2, 0.9, 16), M.steel, h, 0, 0.5, 0); part(new T.CylinderGeometry(0.34, 0.34, 3, 20), M.blue, h, 0, 2.4, 0); }
  { const g = tool("hook"); part(new T.CylinderGeometry(0.06, 0.06, 15, 10), M.steel, g, 7.5, 0, 0, 0, 0, Math.PI / 2); part(new T.TorusGeometry(0.17, 0.05, 8, 16, Math.PI * 1.3), M.steel, g, -0.02, 0.15, 0, 0, 0, Math.PI * 0.7); part(new T.TorusGeometry(0.5, 0.09, 10, 24), M.steel, g, 15.4, 0, 0); }
  { const g = tool("needles"); for (const k of [-1, 1]) { const h = new T.Group(); h.name = `${k}`; g.add(h); part(new T.CylinderGeometry(0.05, 0.012, 2.1, 8), M.steel, h, 0, 1.05, 0); part(new T.CylinderGeometry(0.02, 0.02, 2.6, 6), M.thread, h, 0.5, 2.9, 0, 0, 0, -0.4); h.rotation.x = k * 0.75; } }
  { const g = tool("slick"); part(new T.CylinderGeometry(0.5, 0.5, 0.5, 24), M.wood, g, 0, 0, 0.42); part(new T.CylinderGeometry(0.34, 0.34, 0.3, 24), M.wood, g, 0, 0.4, 0.42); part(new T.CylinderGeometry(0.26, 0.34, 2.4, 20), M.wood, g, 0, 1.7, 0.42); }
  /* ── ไส้กลม · เส้นไส้ไก่ · ห่วง · ท่อผ้าที่กำลังพลิก ── */
  const coreM = part(new T.CylinderGeometry(1, 1, 2 * HALF + 0.8, 28), M.foam, world, 0, 0, 0, 0, 0, Math.PI / 2), cordM = part(new T.CylinderGeometry(0.16, 0.16, 1, 14), M.tape, world, 0, 0, 0, 0, 0, Math.PI / 2), ringG = new T.Group(); world.add(ringG);
  for (const z of [-0.75, 0.75]) part(new T.CylinderGeometry(0.14, 0.14, 4.2, 14), M.steel, ringG, 0, 0, z, 0, 0, Math.PI / 2); for (const x of [-2.1, 2.1]) part(new T.CylinderGeometry(0.14, 0.14, 1.78, 14), M.steel, ringG, x, 0, 0, Math.PI / 2);
  const TU = 40, TV = 25, pipeOf = (m: Three) => { const g = keep(new T.BufferGeometry()) as Three, uv: number[] = []; g.setAttribute("position", new T.BufferAttribute(new Float32Array(TU * TV * 3), 3)); for (let j = 0; j < TV; j++) for (let i = 0; i < TU; i++) uv.push((i / (TU - 1)) * 3, (j / (TV - 1)) * 2); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(quad(TU, TV)); const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; world.add(o); return { o, set: (f: (u: number, a: number) => [number, number, number]) => { const p = g.attributes.position; let n = 0; for (let j = 0; j < TV; j++) for (let i = 0; i < TU; i++) p.setXYZ(n++, ...f(i / (TU - 1), (j / (TV - 1)) * Math.PI * 2)); p.needsUpdate = true; g.computeVertexNormals(); } }; };
  const tubeR = pipeOf(M.out), tubeW = pipeOf(M.outBack), stuffM = part(new T.BoxGeometry(2 * HALF, 0.62, 2.1), M.foam, world);
  function drawTube(q: { p: number; foam: number }) {
    // ซ้าย = พลิกออกมาแล้ว (ด้านสวย) · ขวา = ยังกลับด้านอยู่ · ไส้เข้าทางขวา ท่อพองตามถึงตรงไหน
    const x0 = -HALF + 2 * HALF * q.p, head = HALF - 2 * HALF * q.foam, ring = (x: number, a: number, w: number, k: number): [number, number, number] => { const fat = q.foam > 0 ? ease((x - head) / 1.2 + 0.5) : 0, b = 0.11 + fat * 0.33, c = Math.cos(a), s = Math.sin(a); return [x, 0.02 + b * k + Math.sign(s) * Math.abs(s) ** 0.7 * b * k, -1.9 + Math.sign(c) * Math.abs(c) ** 0.55 * w * (1 - fat * 0.12)]; };
    tubeR.o.visible = q.p > 0.02; tubeW.o.visible = q.p < 0.98; if (tubeR.o.visible) tubeR.set((u, a) => { const x = -HALF + (x0 + HALF) * u, lip = q.p < 1 ? 1 + 0.12 * ease((x - x0 + 0.8) / 0.8) : 1; return ring(x, a, 1.62 * lip, 1.12 * lip); }); if (tubeW.o.visible) tubeW.set((u, a) => ring(x0 + (HALF - x0) * u, a, 1.5, 1));
    stuffM.visible = q.foam > 0 && q.foam < 1; stuffM.position.set(head + HALF + 0.3, 0.42, -1.9);
  }
  const clips = [-4.4, -1.5, 1.5, 4.4].map(() => { const g = new T.Group(); world.add(g); for (const k of [1, -1]) part(new T.BoxGeometry(0.72, 0.13, 1.7), k > 0 ? M.blue : M.enamel, g, 0, k * 0.2, 0.05, k * 0.1); part(new T.CylinderGeometry(0.13, 0.13, 0.66, 12), M.steel, g, 0, 0, 0.35, 0, 0, Math.PI / 2); return g; });
  const hard = new T.Group(); world.add(hard); const stud = part(new T.CylinderGeometry(0.62, 0.68, 0.2, 36), M.steel, hard, 0, 0.12, 0), cap = part(new T.SphereGeometry(0.62, 32, 12, 0, Math.PI * 2, 0, 0.7), M.steel, hard, 0, -0.26, 0); void stud; void cap;

  /* ── ใบเล็กไว้โชว์การพลิก ── */
  const BU = 65, BV = 60, bagG = (() => { const g = keep(new T.BufferGeometry()) as Three; g.setAttribute("position", new T.BufferAttribute(new Float32Array(BU * BV * 3), 3)); g.setAttribute("uv", new T.BufferAttribute(new Float32Array(BU * BV * 2), 2)); g.setIndex(quad(BU, BV)); return g; })();
  const bag = new T.Group(), skinM = { a: mat({ side: T.BackSide }), b: mat({ side: T.FrontSide, roughness: 0.95 }) }; sc.add(bag); for (const m of [skinM.a, skinM.b]) { const o = new T.Mesh(bagG, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; bag.add(o); } const mouth = part(new T.TorusGeometry(1, 0.05, 8, 48), M.thread, bag);
  function drawBag(f: number, flip: number) {
    const H = 6.4, R = 3.1, D = 1.15, p = bagG.attributes.position, uv = bagG.attributes.uv, F = f * (H + 1.2); let n = 0;
    // v = ระยะจากปาก · ส่วนที่พลิกแล้วม้วนออกมาอยู่ข้างนอกและห้อยลง
    for (let j = 0; j < BV; j++) for (let i = 0; i < BU; i++) {
      const v = (j / (BV - 1)) * (H + 1.2), a = (i / (BU - 1)) * Math.PI * 2, tuck = Math.max(0, v - H), k = v < F ? 1 : 0, fold = Math.min(1, Math.abs(v - F) / 0.7), out = f > 0 ? (k ? 0.13 * Math.sqrt(fold) : -0.1 * Math.sqrt(fold)) : 0, w = Math.max(0.02, 1 - (tuck / 1.2) ** 1.5), sq = (c: number) => Math.sign(c) * Math.abs(c) ** 0.75;
      const Fy = Math.min(F, H), y = (k ? 1 : -1) * (Math.min(v, H) - Fy), side = Math.min(1, (H - Math.min(v, H)) / 1.2), rx = (R + out) * (tuck ? w : 1) * (0.93 + 0.07 * side), rz = (D * (1 - 0.25 * (1 - Math.min(1, v / 2))) + out) * (tuck ? w : 1);
      p.setXYZ(n, sq(Math.cos(a)) * rx, y, sq(Math.sin(a)) * rz); uv.setXY(n, (i / (BU - 1)) * 14 / tile[0], v / tile[1]); n++;
    }
    p.needsUpdate = uv.needsUpdate = true; bagG.computeVertexNormals();
    let lo = Infinity, hi = -Infinity; const q = p.array as Float32Array, c = Math.cos(flip), s = Math.sin(flip); for (let i = 0; i < q.length; i += 3) { const y = q[i + 1] * c - q[i + 2] * s; if (y < lo) lo = y; if (y > hi) hi = y; }
    bag.rotation.set(flip, 0, 0); bag.position.set(0, -lo, -1); bag.updateMatrixWorld(); mouth.position.set(0, f < 0.02 ? 0 : -Math.min(F, H), 0); mouth.scale.set(R + 0.16, (D * 0.75 + 0.2), 1); mouth.rotation.x = Math.PI / 2;
  }

  /* ── ท่าตัด: แผ่นผ้า + รูปชิ้นจริง ── */
  const cutG = new T.Group(); sc.add(cutG); const sheetM = part(new T.BoxGeometry(17, TH, 12), M.outBack, cutG, 0, 0, -1.5), gapM = part(new T.PlaneGeometry(1, 1), M.hole, cutG); let pieceO: Three | null = null, outline: Pt[] = []; sheetM.castShadow = false;
  function setOutline(a: Pt[]) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of a) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const k = Math.min(12.5 / (x1 - x0 || 1), 8.6 / (y1 - y0 || 1)), raw = a.map((p): Pt => [(p[0] - (x0 + x1) / 2) * k, (p[1] - (y0 + y1) / 2) * k]);
    outline = []; let L = 0; for (let i = 1; i < raw.length; i++) L += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); for (let n = 0, i = 1, d = 0; n < 90; n++) { const at = (L * n) / 90; while (i < raw.length - 1 && d + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]) < at) { d += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); i++; } const l = Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]) || 1, f = clamp((at - d) / l); outline.push([raw[i - 1][0] + (raw[i][0] - raw[i - 1][0]) * f, raw[i - 1][1] + (raw[i][1] - raw[i - 1][1]) * f]); }
    if (pieceO) { cutG.remove(pieceO); pieceO.geometry.dispose(); } const s = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y))); pieceO = new T.Mesh(new T.ExtrudeGeometry(s, { depth: TH, bevelEnabled: false }), M.outBack); pieceO.castShadow = pieceO.receiveShadow = true; pieceO.rotation.x = -Math.PI / 2; cutG.add(pieceO); gapM.geometry = keep(new T.ShapeGeometry(s)); gapM.rotation.x = -Math.PI / 2;
  }

  /* ── ท่าต่าง ๆ ── */
  const sheet = (col: Layer["col"], o: Partial<Layer> = {}): Layer => ({ col, L: 6.5, at: 3.6, z: -3.6, y: TH / 2, hinges: [], ...o });
  function start(sp: StepSpec): St {
    const base: St = { L: [], wait: [], stitch: [], glue: 0, gone: 0, tool: null, clips: [], line: 0, nick: 0, bead: 0, holes: 0, hard: 0, off: 0, bag: null, piece: null, ztop: 0, core: null, cord: 0, tube: null, ring: null, rise: 0, shine: false }, s = sp.seam;
    if (!s) { base.L = [sheet("out")]; return base; }
    const c = s.colors;
    // วิธีทำสายจากคลัง: วางผ้าให้ตรงกับจำนวนชั้นจริง
    if (s.key === "handle" && s.alt) {
      const flat = (o: Partial<Layer> = {}) => sheet("out", { L: 4, at: 2, z: -2, ...o });
      switch (s.alt) {
        case "lam": case "lamcore": base.L = [flat({ down: true })]; base.wait = [flat()]; return base;
        case "turn": case "turnfoam": base.L = [sheet("out", { L: 6.6, at: 1.6, z: -1.6 })]; return base;
        case "centre": case "four": base.L = [sheet("out", { L: 6.4, at: 4.7, z: -4.7, strip: true, down: true, fa: 1.6 })]; return base;
        case "roll": base.L = [sheet("out", { L: 7, at: 3.5, z: -3.2, down: true, both: true })]; return base;
        case "webtop": base.L = [sheet("tape", { L: 3.8, at: 1.9, z: -1.7, th: 0.18, y: 0.09 })]; base.wait = [sheet("out", { L: 2.4, at: 1.2, z: -1.7, half: 5.6 })]; return base;
        case "bought": base.L = [sheet("tape", { L: 7.4, at: 4.6, z: -4.6, half: 1.75, th: 0.16, y: 0.08 })]; return base;
        case "raw": base.L = [flat({ th: 0.3, y: 0.15 })]; return base;
        default: base.L = [flat()]; return base;
      }
    }
    if (s.alt === "butt") { base.L = [sheet(c[0], { L: 4.4, at: 2.2, z: -3.8 })]; base.wait = [sheet(c[1] ?? "out", { L: 3.6, at: 1.8, z: 0.2, flip: true })]; return base; }
    if (s.key === "handle") { base.L = [sheet("out", { L: 6.4, at: 4.7, z: -4.7, strip: true, down: true })]; return base; }
    if (s.type === "win") { base.L = [sheet("out", { L: 4, at: 2.4, z: -4.2 }), sheet("out", { L: 3, at: 2.4, z: 0.6, flip: true })]; base.wait = [sheet("zip", { L: 3.2, at: 1.6, z: -1.8, half: 4.2, teeth: 1.6 })]; return base; }
    if (s.type === "set") { base.L = [sheet(c[1] ?? "out")]; return base; }
    if (s.type === "hem") { base.L = [sheet(c[0], { down: true })]; if (c[1] === "lin" && c[0] === "out") base.wait = [sheet("lin", { L: 5, at: 3, z: -4.6 })]; return base; }
    if (s.type === "lap") { base.L = [sheet(c[1] ?? "out", { L: 7 })]; base.wait = [sheet(c[0], { L: 2.6, at: 1.3, z: -2.6, half: s.key === "attach" ? 1.6 : 2.6, ...(s.key === "attach" ? { L: 5.6, at: 1.3, z: -2.2 } : {}) })]; return base; }
    // เย็บแล้วพลิก/คลี่ = ด้านสวยชนกัน · คลี่แล้วเดินเส้น: ชั้นบนสุดคือชิ้นที่จะคลี่ออกมา
    const one = (k: Layer["col"], down = false) => sheet(k, { ...(k === "zip" ? { L: 2.7, at: 1.6, z: -1.6, teeth: 2.4 } : {}), down });
    if (s.type === "top") { const r = [...c].reverse(); base.L = [one(r[0])]; base.wait = r.slice(1).map((k, i) => one(k, i === r.length - 2)); return base; }
    if (s.type === "turn") { base.L = [one(c[0])]; base.wait = c.slice(1).map((k) => one(k, true)); return base; }
    if (s.type === "bind" || s.type === "paint" || s.type === "fold") { base.L = [one(c[0], true)]; base.wait = c.slice(1).map((k, i, a) => one(k, i < a.length - 1)); return base; }
    base.L = [one(c[0])]; base.wait = c.slice(1).map((k) => one(k)); return base;
  }
  /** ความหนากองผ้าที่ริม */
  const pile = (st: St) => st.L.reduce((a, l) => a + (l.th ?? TH) * (l.both && l.hinges.length ? 2 : 1), 0);
  const drop = (st: St, t: number, y?: number) => { const n = st.wait.length; st.wait.forEach((l, i) => { const p = ease((t * (n + 0.6) - i) / 1.6), h = (y ?? pile(st)) + (l.th ?? TH) / 2; st.L.push({ ...l, y: h + (1 - p) * (3.6 + i), dx: (l.dx ?? 0) + (1 - p) * 0.7 }); }); st.wait = []; };
  const row = (z: number, a = -HALF + 0.25, b = HALF - 0.25): Pt[] => [[a, z], [b, z]];
  const go = (t: number) => -HALF + 0.25 + (2 * HALF - 0.5) * t;
  const DO: Record<Op, (s: St, t: number, sp: StepSpec) => void> = {
    mark: (s, t, sp) => { if (!sp.seam) { s.piece = { mark: t, cut: 0, lift: 0 }; const p = outline[Math.min(89, Math.floor(t * 90))] ?? [0, 0]; s.tool = { k: "pen", x: p[0], z: -1.5 - p[1], y: TH }; } else { s.line = t; s.tool = { k: "pen", x: -3.4 + 6.8 * t, z: -2.3 }; } },
    cut: (s, t) => { const c = clamp(t / 0.8), p = outline[Math.min(89, Math.floor(c * 90))] ?? [0, 0]; s.piece = { mark: 1, cut: c, lift: ease((t - 0.82) / 0.18) }; s.tool = t < 0.82 ? { k: "blade", x: p[0], z: -1.5 - p[1], y: TH } : null; },
    skive: (s, t) => { const x = go(t); s.L[0] = { ...s.L[0], thin: (v) => (v < x ? 1 : clamp(1 - (v - x) / 0.5)) }; s.tool = { k: "blade", x, z: -0.5 }; s.off = t; },
    glue: (s, t) => { s.glue = t; s.tool = { k: "brush", x: go(t), z: -0.75 + Math.sin(t * 34) * 0.45 }; },
    fold: (s, t) => {
      s.tool = null; const twice = s.L[0]?.hinges.length === 1 && !s.L[0].strip && !s.wait.length;
      if (twice) { s.L = s.L.map((l) => ({ ...l, hinges: [...l.hinges, { s: 2 * A + 0.15, th: along(t, Math.PI), r: TH * 1.15 }] })); return; }   // พับซ้ำ: ริมดิบเข้าไปอยู่ข้างใน
      s.gone = clamp(t * 1.25); const r = TH * 0.56; s.L = s.L.map((l) => (l.hinges.length ? l : { ...l, hinges: [{ s: l.fa ?? A, th: along(t, Math.PI), r }, ...(l.strip ? [{ s: l.L - (l.fa ?? A), th: along(t, Math.PI), r }] : [])] }));
      s.wait = s.wait.map((l) => (l.col === "zip" ? l : { ...l, hinges: [{ s: A, th: () => -Math.PI, r }] }));
      if (s.wait.length && s.L.length && t > 0) s.L = s.L.slice(); if (t >= 1) s.glue = s.gone = 0;
    },
    half: (s, t) => { s.glue = 0; const foam = s.L.find((l) => l.col === "foam"), r = TH * 1.65 + (foam ? 0.2 : 0); s.L = s.L.map((l) => (l.col === "foam" ? l : { ...l, hinges: [...l.hinges.filter((h) => h.s !== l.L / 2), { s: l.L / 2, th: along(t, Math.PI), r }].sort((a, b) => a.s - b.s) })); },
    foam: (s, t) => { const l = s.L[0], w = l?.strip ? 1.5 : l && l.L < 5 ? 3.9 : 4; s.L.push({ col: "foam", L: w, at: w / 2, z: l?.strip ? -4.05 : l && l.L < 5 ? -2 : -3.4, y: (l?.strip ? TH * 1.6 + 0.2 : TH + 0.18) + (1 - ease(t)) * 3.5, hinges: [], th: 0.36 }); },
    press: (s, t) => { s.tool = { k: "roller", x: -4.6 + 9.2 * (0.5 - 0.5 * Math.cos(t * Math.PI * 4)), z: s.core ? -1.05 : -0.95 }; },
    iron: (s, t) => { s.tool = { k: "iron", x: -3.2 + 6.4 * (0.5 - 0.5 * Math.cos(t * Math.PI * 3)), z: s.tube ? -1.9 : -1.6, ...(s.tube ? { y: 0.26 } : {}) }; },
    lay: (s, t, sp) => {
      if (sp.seam?.alt === "butt") { drop(s, t, 0); return; }
      if (sp.seam?.type === "fold") { s.L = s.L.map((l) => l); const n = s.wait.length; s.wait.forEach((l, i) => { const p = ease((t * (n + 0.6) - i) / 1.6), last = i === n - 1, h = TH * (last ? 2.62 + i : 2.6 + i); s.L.push({ ...l, hinges: last ? l.hinges : [], L: last ? l.L : l.L - A, at: last ? l.at : l.at - A, y: h + (last ? TH : 0) + (1 - p) * (3.6 + i) }); }); s.wait = []; return; }
      if (sp.seam?.type === "bind" || sp.seam?.type === "paint" || s.wait.length) drop(s, t); else if (!sp.seam) { s.wait = [sheet("lin")]; drop(s, t); } if (t >= 1) s.glue = 0;
    },
    clip: (s, t) => { s.clips = [-4.4, -1.5, 1.5, 4.4].map((x, i) => ({ x, on: t * 4.6 > i + 0.3 })); },
    sew: (s, t, sp) => {
      s.glue = 0; const lap = sp.seam?.type === "lap" ? s.L[s.L.length - 1] : null;
      if (lap) { const w = (lap.half ?? 2) - 0.28, a = lap.z + lap.at - 0.28, b = sp.seam!.key === "attach" ? a - 2.9 : lap.z - (lap.L - lap.at) + 0.28, path: Pt[] = [[-w, a], [-w, b], [w, b], [w, a], [-w, a], ...(sp.seam!.key === "attach" ? ([[w, b], [w, a], [-w, b]] as Pt[]) : [])]; s.stitch.push({ pts: path, p: t }); const [x, z] = walk(path, t); s.tool = { k: "machine", x, z, spin: t * 150 }; return; }
      const z = sp.seam?.type === "paint" ? -0.75 : sp.seam?.type === "bind" ? -0.5 : -A, x = go(t); s.stitch.push({ pts: row(z), p: t }); s.tool = { k: "machine", x, z, spin: t * 150 }; s.clips = s.clips.map((c) => ({ ...c, on: c.on && c.x > x + 0.7 })).filter((c) => c.on);
    },
    edge: (s, t) => { s.glue = 0; const l0 = s.L[0], deep = l0 && !s.wait.length && s.L.length === 1 && !l0.strip && l0.hinges.length === 2; if (deep || (l0?.strip && !l0.hinges.some((h) => h.s === l0.L / 2))) { const a = l0.fa ?? A, zs = deep ? [l0.z + l0.at - 3 * A - 0.05 + 0.25 + 0.9 * (A - 1)] : [l0.z + l0.at - a - 0.3, l0.z + l0.at - l0.L + a + 0.3], i = Math.min(zs.length - 1, Math.floor(t * zs.length)), p = t * zs.length - i; zs.forEach((z, k) => { if (k <= i) s.stitch.push({ pts: row(z), p: k < i ? 1 : p }); }); s.tool = { k: "machine", x: go(p), z: zs[i], spin: t * 150 }; return; }
      const strip = s.L[0]?.strip, z0 = strip ? s.L[0].z + s.L[0].at - s.L[0].L / 2 + 0.05 : -A + 0.1, rows = strip ? [z0 - 0.35, s.L[0].z - (s.L[0].L - s.L[0].at - A) + 0.35] : [z0 - 0.38], n = rows.length, i = Math.min(n - 1, Math.floor(t * n)), p = t * n - i; rows.forEach((z, k) => { if (k <= i) s.stitch.push({ pts: row(z), p: k < i ? 1 : p }); }); s.tool = { k: "machine", x: go(p), z: rows[i], spin: t * 150 }; if (s.wait.length) { const l = s.wait[0]; s.L.splice(0, 0, { ...l, y: TH / 2 }); s.L = s.L.map((q, k) => (k ? { ...q, y: q.y + TH } : q)); s.wait = []; } },
    open: (s, t, sp) => {
      s.clips = []; s.stitch = s.stitch.map((q) => ({ ...q, hide: true })); const p = clamp(t / 0.45), n = s.L.length, top = Math.max(1, n - 1), r = TH * 0.6 * Math.max(1, n - top);
      s.L = s.L.map((l, i) => (i < top ? l : { ...l, at: 0.6, z: -0.6, hinges: [{ s: A, th: along(p, Math.PI), r: r + (n - 1 - i) * 0.02 }] })); s.ztop = p;
      if (t > 0.45) { const q = (t - 0.45) / 0.55, z = -A + 0.55; s.stitch.push({ pts: row(z), p: q }); if (sp.seam?.alt === "fell") s.stitch.push({ pts: row(z - 0.45), p: q }); s.tool = { k: "machine", x: go(q), z, spin: q * 150 }; }
    },
    notch: (s, t) => { s.tool = { k: "scissors", x: -4.2 + Math.min(5, Math.floor(t * 6)) * 1.7, z: 0.7 - 0.9 * Math.abs(Math.sin(t * 6 * Math.PI)), y: pile(s), spin: Math.cos(t * 12 * Math.PI) }; s.nick = Math.floor(t * 6 + 0.4); },
    trim: (s, t) => { const x = go(t), c = (v: number) => (v < x ? 0.3 : 0); s.L = s.L.map((l) => ({ ...l, cut: c })); s.tool = { k: "blade", x, z: -0.3, y: 0.1 + s.rise }; s.off = t; },
    paint: (s, t) => { s.bead = t; s.tool = { k: "wheel", x: go(t), z: s.L[0]?.cut ? 0.05 : 0.35, y: pile(s) / 2 + s.rise, spin: t * 18 }; },
    bind: (s, t) => {
      const p = clamp(t / 0.5), h = pile(s), w = along(p, Math.PI / 2), q = clamp((t - 0.5) / 0.5), far = (1 - ease(t * 6)) * 2.5; s.L.push({ col: "tape", L: 2.7, at: 1.35, z: TH * 0.8 + far, y: h / 2, base: Math.PI / 2, th: 0.1, hinges: [{ s: 1.35 - h / 2 - 0.02, th: w, r: 0.09 }, { s: 1.35 + h / 2 + 0.02, th: w, r: 0.09 }] });
      if (q > 0) { s.stitch.push({ pts: row(-0.75), p: q }); s.tool = { k: "machine", x: go(q), z: -0.75, spin: q * 150 }; }
    },
    slit: (s, t) => { const x = -3.4 + 6.8 * t; s.line = 0; s.L = s.L.map((l) => ({ ...l, cut: (v) => (v > -3.4 && v < x ? 0.05 : 0) })); s.tool = { k: "blade", x, z: -1.8 }; },
    back: (s, t) => { s.line = 0; s.L = s.L.map((l) => ({ ...l, y: TH * 1.7, cut: (v) => (Math.abs(v) < 3.4 ? 0.05 : 0), hinges: [{ s: 0.6, th: (x) => -Math.PI * ease(t) * ease((3.5 - Math.abs(x)) / 0.35), r: TH * 0.55 }] })); },
    under: (s, t) => { const l = s.wait[0]; s.wait = []; s.L = s.L.map((q) => ({ ...q, y: q.y + TH })); if (l) s.L.unshift({ ...l, y: TH / 2, dx: (1 - ease(t)) * 9 }); },
    frame: (s, t) => { const a: Pt[] = [[-3.7, -2.75], [3.7, -2.75], [3.7, -0.85], [-3.7, -0.85], [-3.7, -2.75]]; s.stitch.push({ pts: a, p: t }); const [x, z] = walk(a, t); s.tool = { k: "machine", x, z, spin: t * 150 }; },
    punch: (s, t) => { s.line = 0; const n = 2, i = Math.min(n - 1, Math.floor(t * n)), p = t * n - i; s.holes = i + (p > 0.5 ? 1 : 0); s.tool = { k: "punch", x: i ? 0.35 : -0.35, z: -2.3, y: TH + Math.abs(Math.cos(p * Math.PI)) * 1.6 }; },
    set: (s, t) => { s.holes = 0; s.hard = ease(t / 0.5); if (t > 0.5) s.tool = { k: "punch", x: 0, z: -2.3, y: TH + 0.45 + Math.abs(Math.cos((t - 0.5) * 4 * Math.PI)) * 1.3 }; },
    turn: (s, t) => { s.L = []; s.stitch = []; s.clips = []; s.bag = { f: ease(t / 0.75), flip: Math.PI * ease((t - 0.7) / 0.3) }; },
    spread: (s, t) => {
      // กางสองชิ้นออก มองจากด้านใน: ริมตั้งขึ้น แล้วแบะออกคนละข้าง
      s.clips = []; const [a, b] = [s.L[0], s.L[s.L.length - 1]], p = clamp(t / 0.45), r = TH * 0.56, th = (x: number) => Math.PI / 2 + along(p, Math.PI / 2)(x), mk = (l: Layer, flip: boolean): Layer => ({ col: l.col, L: flip ? 5 : 6, at: A + 0.02, z: -1.9 + (flip ? 0.02 : -0.02), y: TH / 2, flip, down: true, hinges: [{ s: A, th, r }] }); if (!a) return; s.L = [mk(a, false), mk(b, true)]; s.stitch = [];
      if (t < 0.45) s.tool = { k: "roller", x: -4.8 + 9.6 * p, z: -1.9, y: TH * 2 }; else { const q = (t - 0.45) / 0.55, i = q < 0.5 ? 0 : 1, k = q * 2 - i; [-2.45, -1.35].forEach((z, n) => { if (n <= i) s.stitch.push({ pts: row(z), p: n < i ? 1 : k }); }); s.tool = { k: "machine", x: go(k), z: i ? -1.35 : -2.45, spin: q * 150 }; }
    },
    zig: (s, t) => { const n = 26, pts: Pt[] = Array.from({ length: n + 1 }, (_, i) => [-HALF + 0.25 + ((2 * HALF - 0.5) * i) / n, -1.6 + (i % 2 ? 0.42 : -0.42)]); s.stitch.push({ pts, p: t }); const [x, z] = walk(pts, t); s.tool = { k: "machine", x, z, spin: t * 190 }; },
    pipe: (s, t) => { s.L.push({ col: "tape", L: A - 0.1, at: 0.6, z: -0.6, y: TH * 1.45, th: 0.09, hinges: [], dx: (1 - ease(t / 0.6)) * -9 }); s.cord = ease(t / 0.6); if (t > 0.6) { const q = (t - 0.6) / 0.4; s.stitch.push({ pts: row(-A + 0.35), p: q, hide: q >= 1 }); s.tool = { k: "machine", x: go(q), z: -A + 0.35, spin: q * 120 }; } },
    hand: (s, t) => { s.glue = 0; s.stitch.push({ pts: row(-0.75), p: t }); s.tool = { k: "needles", x: go(t), z: -0.75, spin: t * 26 * Math.PI }; },
    cross: (s, t, sp) => {
      s.glue = 0; const l = s.L[s.L.length - 1], own = s.ring != null || !l, w = own ? 1.4 : Math.min(2.2, (l.half ?? HALF) - 0.3), a = own ? -3.35 : l.z + l.at - 0.3, b = own ? -5 : Math.max(a - 2.6, l.z - (l.L - l.at) + 0.3); void sp;
      const p: Pt[] = [[-w, a], [-w, b], [w, b], [w, a], [-w, a], [w, b], [w, a], [-w, b]]; s.stitch.push({ pts: p, p: t }); const [x, z] = walk(p, t); s.tool = { k: "machine", x, z, spin: t * 170 };
    },
    roll: (s, t) => {
      s.glue = 0; const p = ease(t / 0.6), q = ease((t - 0.6) / 0.4), R = 0.62, l = s.L[0]; if (!l) return; const base = (Math.PI / 2) * q, k = (Math.PI * 140) / 180, o = 0.06;
      const z = -3.2 + q * 0.25, y = TH / 2 + q * 0.72, turn = { th: () => k * p, r: R }, back = { th: () => -((Math.PI * 50) / 180) * p, r: 0.16 }, at = 3.5, d = o + k * R + 0.4;
      s.L[0] = { ...l, base, flip: true, z, y, hinges: [{ s: at - d, ...back }, { s: at - o, ...turn }, { s: at + o, ...turn }, { s: at + d, ...back }] }; s.core = { y: y + (R + TH * 0.4) * Math.cos(base) + (1 - ease(t / 0.2)) * 3, z: z + (R + TH * 0.4) * Math.sin(base), r: R - TH * 0.6 }; s.rise = q * (y - TH);
    },
    burn: (s, t, sp) => { const own = sp.seam?.alt === "bought", p = 0.5 - 0.5 * Math.cos(t * Math.PI * 3); if (own) s.tool = { k: "flame", x: -1.6 + 3.2 * p, z: 0.12, y: 0.02 }; else s.tool = { k: "flame", x: HALF - 0.35, z: -3.2 + 2.9 * p, y: 0.02 }; },
    hook: (s, t) => { s.L = []; s.stitch = []; s.clips = []; s.tube = { p: ease(clamp((t - 0.2) / 0.8)), foam: 0 }; const x = t < 0.2 ? HALF - 2 * HALF * ease(t / 0.2) : -HALF + 2 * HALF * ease((t - 0.2) / 0.8); s.tool = { k: "hook", x, z: -1.9, y: 0.16 }; },
    stuff: (s, t) => { s.L = []; s.stitch = []; s.tube = { p: 1, foam: Math.max(0.001, ease(t)) }; },
    rub: (s, t) => { s.bead = t; s.shine = true; s.tool = { k: "slick", x: go(t) + Math.sin(t * 60) * 0.35, z: 0.05, y: pile(s) / 2 + 0.1 }; },
    thread: (s, t) => { const p = ease(t / 0.4), q = clamp((t - 0.4) / 0.6), l = s.L[0]; if (!l) return; s.ring = 5 - 7.35 * p; s.L[0] = { ...l, hinges: [{ s: 2.35, th: () => Math.PI * ease(q), r: 0.24 }] }; },
    check: (s, t) => { s.L = []; s.stitch = []; s.clips = []; s.bag = { f: 1, flip: Math.PI }; s.ztop = t; },
  };
  function walk(a: Pt[], p: number): Pt { let L = 0; for (let i = 1; i < a.length; i++) L += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); let d = L * clamp(p); for (let i = 1; i < a.length; i++) { const l = Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); if (d <= l || i === a.length - 1) { const f = clamp(d / (l || 1)); return [a[i - 1][0] + (a[i][0] - a[i - 1][0]) * f, a[i - 1][1] + (a[i][1] - a[i - 1][1]) * f]; } d -= l; } return a[0]; }

  let dressed = "", threads: Three[] = [];
  function dress(sp: StepSpec) {
    const sig = JSON.stringify([sp.col, sp.skin, sp.leather]); if (sig === dressed) return; dressed = sig; const c = sp.col, soft = (h: string, k: number) => lin(h).lerp(new T.Color(1, 1, 1), k);
    for (const m of [M.out, skinM.a]) { m.map = m.bumpMap = m.normalMap = null; m.color = lin(sp.skin.col ?? c.out); m.roughness = 0.7; m.clearcoat = 0; const d = skins.dress(m, sp.skin); if (d) tile = d; m.needsUpdate = true; }
    M.outBack.color = skinM.b.color = sp.leather ? lin("#c9b49a") : soft(c.out, 0.3); M.rim.color = sp.leather ? lin("#a98f72") : soft(c.out, 0.2); M.lin.color = lin(c.lin); M.linBack.color = soft(c.lin, 0.3); M.zip.color = lin(c.zip); M.hard.color = lin(c.hard); M.tape.color = lin(c.tape); M.bead.color = lin(c.tape);
    const w = lin(c.out), dark = w.r * 0.3 + w.g * 0.6 + w.b * 0.1 < 0.5; threads = [lin(dark ? "#fff1d6" : "#4b3a2c"), lin("#5a3f2c"), lin("#333c4c"), lin(dark ? "#e8edf4" : "#5b6472")];
  }
  let last = "";
  function pose(sp: StepSpec, op: number, t: number) {
    dress(sp); if (last !== sp.key) { last = sp.key; setOutline(sp.outline); }
    const s = start(sp); sp.ops.forEach((o, i) => { if (i > op) return; if (i === op) s.tool = null; DO[o](s, i < op ? 1 : clamp(t), sp); if (i < op) s.tool = null; });
    M.thread.color = s.L[s.L.length - 1]?.down && sp.ops[op] !== "open" ? threads[1] : threads[0]; M.ink.color = s.piece ? threads[2] : threads[3];
    cutG.visible = !!s.piece; bag.visible = !!s.bag; world.visible = !s.bag; if (s.piece) s.L = [];
    slabs.forEach((m, i) => { const l = s.L[i]; if (l) drawLayer(m, l); else m.root.visible = false; });
    // ด้าย
    let n = 0; for (const q of s.stitch) { if (q.hide) continue; let len = 0; for (let i = 1; i < q.pts.length; i++) len += Math.hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1]); const k = Math.floor((len / 0.4) * q.p); for (let i = 0; i < k && n < 260; i++) { const f = (i + 0.5) / (len / 0.4), a = walk(q.pts, f), b = walk(q.pts, f + 0.01), x = a[0], z = a[1]; pO.set(x, topAt(s.L, x, z) + 0.035, z); qO.setFromEuler(eO.set(0, -Math.atan2(b[1] - a[1], b[0] - a[0]), Math.PI / 2)); stitchM.setMatrixAt(n++, mO.compose(pO, qO, one)); } } stitchM.count = n; stitchM.instanceMatrix.needsUpdate = true;
    const ball = (o: Three, count: number, at: (i: number) => [number, number, number]) => { for (let i = 0; i < count; i++) { pO.set(...at(i)); qO.set(0, 0, 0, 1); o.setMatrixAt(i, mO.compose(pO, qO, one)); } o.count = count; o.instanceMatrix.needsUpdate = true; };
    const top = pile(s); ball(holeM, s.holes, (i) => [i ? 0.35 : -0.35, TH + 0.002, -2.3]);
    { for (let i = 0; i < s.nick; i++) { const x = -4.2 + i * 1.7; pO.set(x, top + 0.012, -0.36); qO.setFromEuler(eO.set(-Math.PI / 2, 0, 0)); nickM.setMatrixAt(i, mO.compose(pO, qO, new T.Vector3(0.8, 1, 0.12))); } nickM.count = s.nick; nickM.instanceMatrix.needsUpdate = true; }
    { let c = 0; const put = (x: number, y: number, z: number, a: number) => { pO.set(x, y, z); qO.setFromEuler(eO.set(0, -a, 0)); dashM.setMatrixAt(c++, mO.compose(pO, qO, one)); }; if (s.piece && s.piece.mark > 0) for (let i = 0; i < Math.floor(90 * s.piece.mark); i++) { const a = outline[i], b = outline[(i + 1) % 90]; put(a[0], TH + 0.01, -1.5 - a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])); } else if (s.line > 0) for (let i = 0; i < Math.floor(18 * s.line); i++) put(-3.4 + i * 0.4, topAt(s.L, -3.4 + i * 0.4, -2.3) + 0.01, -2.3, 0); dashM.count = c; dashM.instanceMatrix.needsUpdate = true; }
    glue.o.visible = s.glue > 0.01 && s.L.length > 0; if (glue.o.visible) { const w = sp.seam?.type === "lap" ? { a: -2.35, z0: -1.55, z1: -3.6 } : { a: -HALF, z0: -0.1, z1: -A - 0.75 }; glue.set((i, j) => { const x = w.a + (2 * -w.a) * s.glue * (s.gone + (1 - s.gone) * (i / 59)), z = w.z0 + (w.z1 - w.z0) * (j / 4); return [x, TH + 0.012 + 0.012 * Math.sin(x * 9 + j * 2), z]; }); }
    coreM.visible = !!s.core; if (s.core) { coreM.position.set(0, s.core.y, s.core.z); coreM.scale.set(s.core.r, 1, s.core.r); }
    cordM.visible = s.cord > 0.02 && !!s.L.length; if (cordM.visible) { cordM.scale.y = 2 * HALF * s.cord; cordM.position.set(-HALF + HALF * s.cord, TH + 0.16, -A - 0.12); }
    ringG.visible = s.ring != null && !!s.L.length; if (s.ring != null) ringG.position.set(0, 0.32, s.ring - 0.62); if (s.tube) drawTube(s.tube); else tubeR.o.visible = tubeW.o.visible = stuffM.visible = false;
    M.bead.color = s.shine ? M.rim.color.clone().multiplyScalar(0.45) : lin(sp.col.tape); M.bead.roughness = s.shine ? 0.12 : 0.25;
    bead.o.visible = s.bead > 0.01; if (bead.o.visible) { const z = s.L[0]?.cut ? -0.3 : 0; bead.set((i, j) => { const x = -HALF + (2 * HALF) * s.bead * (i / 59), a = (j / 8) * Math.PI - Math.PI / 2; return [x, s.rise + top / 2 + Math.sin(a) * (top / 2 + 0.03), z + Math.cos(a) * 0.12]; }); }
    offcut.o.visible = s.off > 0.03 && s.off < 1 && !!s.L.length; if (offcut.o.visible) { const x1 = go(s.off); offcut.set((i, j) => { const f = i / 39, x = -HALF + (x1 + HALF) * f, k = 1 - f; return [x - k * 0.5, 0.08 + 0.5 * Math.sin(f * Math.PI) * 0.35 + (j === 1 ? 0.04 : 0), 0.15 + k * 1.1 + j * 0.13]; }); }
    clips.forEach((g, i) => { const c = s.clips[i]; g.visible = !!c?.on; if (c) g.position.set(c.x, top / 2, -0.35); });
    hard.visible = s.hard > 0; hard.position.set(0, topAt(s.L, 0, -2.3) + (1 - s.hard) * 4, -2.3);
    for (const k of Object.keys(tools) as Tool["k"][]) tools[k].visible = s.tool?.k === k;
    if (s.tool) { const g = tools[s.tool.k], w = s.tool; g.position.set(w.x, w.y ?? topAt(s.L, w.x, w.z), w.z); if (w.k === "needles") for (const h of g.children) h.rotation.x = Number(h.name) * (0.55 + 0.35 * Math.sin((w.spin ?? 0) + (Number(h.name) > 0 ? 0 : 0.6))); if (w.k === "machine") needle.position.y = 0.55 * Math.abs(Math.sin((w.spin ?? 0) * 0.9)); if (g.userData.wheel) g.userData.wheel.rotation.z = -(w.spin ?? w.x / 0.75); if (w.k === "scissors") for (const h of g.children) h.rotation.y = Number(h.name) * (0.1 + 0.12 * (1 + (w.spin ?? 0))); }
    if (s.piece && pieceO) { sheetM.position.y = TH / 2; gapM.visible = s.piece.lift > 0; gapM.position.set(0, TH + 0.004, -1.5); pieceO.position.set(0, s.piece.cut < 1 ? 0.004 : 0.01 + s.piece.lift * 2.4, -1.5 + s.piece.lift * 0.6); }
    if (s.bag) drawBag(s.bag.f, s.bag.flip);
    // กล้อง
    const wide = cam.aspect < 1.25 ? 1.25 / cam.aspect : 1, ch = sp.ops[op] === "check"; if (s.bag) { const a = ch ? -0.6 + t * 1.2 : -0.35; cam.position.set(Math.sin(a) * 19 * wide, 8.5 * wide, Math.cos(a) * 19 * wide); cam.lookAt(0, 3.2, -1); } else if (s.piece) { cam.position.set(0, 17 * wide, 12 * wide); cam.lookAt(0, 0, -1.6); } else { const o = s.ztop * 0.9; cam.position.set(-5.2 * wide, 8.4 * wide, 11.5 * wide + o); cam.lookAt(0, 0.9, -1.5 + o); }
  }
  function render() { cam.updateProjectionMatrix(); rd.render(sc, cam); }
  return {
    /** วาดท่าที่ op ของขั้นนี้ ณ เวลา t */
    show(sp: StepSpec, op: number, t: number) { if (dead) return; const w = canvas.clientWidth || 400, h = canvas.clientHeight || 280, r = Math.min(2, window.devicePixelRatio || 1); if (rd.getPixelRatio() !== r) rd.setPixelRatio(r); const z = rd.getSize(new T.Vector2()); if (z.x !== w || z.y !== h) rd.setSize(w, h, false); cam.aspect = w / h; pose(sp, op, t); render(); },
    /** ภาพนิ่งสำหรับพิมพ์ */
    shot(sp: StepSpec, op: number, t: number, w = 560, h = 380): string { rd.setPixelRatio(1); rd.setSize(w, h, false); cam.aspect = w / h; pose(sp, op, t); render(); return canvas.toDataURL("image/jpeg", 0.86); },
    dispose() { dead = true; skins.dispose(); pieceO?.geometry.dispose(); for (const q of trash) q.dispose?.(); rd.dispose(); rd.forceContextLoss?.(); },
  };
}
export type StepScene = ReturnType<typeof createStepScene>;
