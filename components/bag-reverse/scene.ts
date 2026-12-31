/**
 * ภาพ 3 มิติของงานแกะแพทเทิร์น — three.js r128 (โหลดผ่าน lib/three-loader เท่านั้น)
 *   ขนาดทุกอย่างมาจาก lib/bag-reverse · ทรงผ้ามาจาก lib/bag-reverse-cloth · ไฟล์นี้มีแค่ภาพ กล้อง และการคลิก
 *   อะไหล่: รูปทรงมาตรฐานตามขนาดจริง (มม.) หรือไฟล์ .glb จากคลังโมเดลกลาง (state.mold)
 */
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import { signRefs } from "@/components/model-library/shared";
import { clamp, lineLen, type BagSeam, type Fabric, type MoldSlot, type PartId, type PieceId, type PoseSlot } from "@/lib/bag-reverse";
import { FABRIC_FEEL, type ClothView, type Spot } from "@/lib/bag-reverse-cloth";
import { isPocket, pocketOf, pocketSpot } from "@/lib/bag-reverse-pockets";
import { addDef } from "@/lib/bag-reverse-addon-kinds";
import { addHosts, addonOf, isAddon, type AddBox, type AddonModel } from "@/lib/bag-reverse-addons";
import { createAddons } from "./addon-3d";
import { flapRig } from "./rig-flap";
import { shapeRig } from "./rig-shapes";
import { pocketRig, type Kit, type Map3, type P3, type Rig, type V3 } from "./rig";
import { createZipper, type Zipper, type ZipPath } from "./zipper";
import { createSkins, layUv, type Tile } from "./skin-tex";
import { createStuff } from "./stuff-3d";
import { MOOD, moodRoom } from "@/components/bag-look-3d/mood";
import { fitStuff, skinFor, type StuffKey } from "@/lib/bag-reverse-look";
import type { Build } from "@/lib/bag-reverse-steps";
import type { Pt } from "@/lib/pattern-shape";
import { poseMatrix, type Frame, type Grip } from "@/lib/bag-reverse-pose";

export type SceneUi = { sel: PartId | null; seam: BagSeam | null; lining: boolean; stuff: StuffKey[]; /** ส่องชิ้นซับชิ้นเดียวพร้อมช่องของมัน (ชิ้นอื่นจางเกือบหมด) */ peek?: PieceId | null; /** อะไหล่ที่กำลังปรับ XYZ */ grip?: Grip | null };
/** ซิปที่รูดได้: main = ซิปหลัก · q1… = ช่องที่เพิ่ม */
export type ZipRef = { key: string; id: PartId };
const HOT = 22;

/** จุดเท่า ๆ กันบนเส้น */
function dense(a: Pt[]): Pt[] {
  const L = lineLen(a), out: Pt[] = [];
  let k = 0, d = 0;
  for (let i = 0; i < 70; i++) {
    const t = (L * i) / 69;
    while (k < a.length - 2 && d + lineLen([a[k], a[k + 1]]) < t) { d += lineLen([a[k], a[k + 1]]); k++; }
    const f = clamp((t - d) / (lineLen([a[k], a[k + 1]]) || 1), 0, 1);
    out.push([a[k][0] + (a[k + 1][0] - a[k][0]) * f, a[k][1] + (a[k + 1][1] - a[k][1]) * f]);
  }
  return out;
}
function noise(n: number, seed: number) {
  const g = Array.from({ length: (n + 1) * (n + 1) }, (_, i) => { const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5; return v - Math.floor(v); });
  return (u: number, v: number) => {
    u *= n; v *= n;
    const i = u | 0, j = v | 0, s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), q = (x: number, y: number) => g[(y % n) * (n + 1) + (x % n)];
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
  };
}

export function createBagScene(T: Three, canvas: HTMLCanvasElement, m: AddonModel, opts: { ui: () => SceneUi; /** ลากอะไหล่ย้ายที่ (null = เริ่มจับ / ปล่อย) */ onAddon?: (id: PartId, to: { on: PieceId; at: Pt } | null) => void; onPick: (id: PartId | null) => void; onView: () => void }) {
  const view: ClothView = { open: 0, grav: 1, ex: 0, zip: 0 };
  const map3: Map3 = (id, x, y, o) => (isPocket(id) ? pocketSpot(m, rig.cloth.map3, id, x, y, o) : rig.cloth.map3(id, x, y, o));
  const cam = { ry: -0.5, rx: 0.16, zoom: 1 };
  const S = () => m.get(), lin = (c: string) => new T.Color(c).convertSRGBToLinear();
  const trash: { dispose: () => void }[] = [], keep = <A extends { dispose: () => void }>(a: A): A => { trash.push(a); return a; };

  /* ── ฉากและแสง ── */
  const rd = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false }), sc = new T.Scene(), camera = new T.PerspectiveCamera(28, 1, 1, 600);
  rd.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  rd.outputEncoding = T.sRGBEncoding; rd.toneMapping = T.ACESFilmicToneMapping; rd.toneMappingExposure = 0.82; rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFSoftShadowMap;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, hemi = new T.HemisphereLight(0xffffff, 0xcfc4bd, 0.3), sun = new T.DirectionalLight(0xffffff, 1), pmrem = keep(new T.PMREMGenerator(rd)) as Three;
  sun.target.position.set(0, 9, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 38, bottom: -30, near: 5, far: 150 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.1; sc.add(hemi, sun, sun.target);
  /** แสงตามบรรยากาศที่เลือก (ตารางกลาง components/bag-look-3d/mood) */
  let envRT: Three | null = null, envKey = "";
  function lights() {
    const l = S().light, d = MOOD[l.mood], a = (l.dir * Math.PI) / 180, key = `${l.mood}${l.dir}`, k = l.power / 100;
    if (key !== envKey) { envKey = key; const room = moodRoom(T, l), old = envRT; envRT = pmrem.fromScene(room.scene, 0.02, 1, 1000); sc.environment = envRT.texture; old?.dispose(); room.free(); sun.position.set(Math.sin(a) * 48, l.mood === "sun" ? 26 : 44, Math.cos(a) * 42); sun.shadow.radius = l.mood === "sun" ? 2 : 6; }
    sun.color = lin(d.sun); sun.intensity = d.key * k; hemi.intensity = d.hemi * k; floor.material.opacity = l.mood === "dark" ? 0.6 : l.mood === "soft" ? 0.15 : 0.3; rd.toneMappingExposure = 0.8 * Math.sqrt(k);
  }
  const floor = new T.Mesh(keep(new T.PlaneGeometry(400, 400)), keep(new T.ShadowMaterial({ opacity: 0.3 }))); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);

  /* ── ลายผ้า: เส้นทอ รอยยับ รอยย่นข้างแนวเย็บ ── */
  const TX_N = 384;
  function weave(edges: boolean, w: number) {
    const N = TX_N, n1 = noise(5, 1), n2 = noise(11, 2), n3 = noise(23, 3), n4 = noise(60, 7), h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N; let q = (1 - Math.abs(2 * n1(u, v) - 1)) * 2.2 + (1 - Math.abs(2 * n2(u, v) - 1)) * 1.3 + n3(u, v) * 0.7;
      if (edges) { const e = Math.min(u, 1 - u), f = Math.min(v, 1 - v); q += Math.exp(-e * 22) * 1.9 * n4(0.5, v) + Math.exp(-f * 22) * 1.9 * n4(u, 0.5); }
      h[y * N + x] = q + w * 0.22 * (((x >> 1) + (y >> 1)) & 1) + w * 0.15 * Math.sin(x * 1.57);
    }
    const mk = () => { const c = document.createElement("canvas"); c.width = c.height = N; return c; };
    const c = mk(), g = c.getContext("2d")!, d = g.createImageData(N, N), k = mk(), kg = k.getContext("2d")!, kd = kg.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = h[y * N + x], i = (y * N + x) * 4, u = x / N, v = y / N, e = edges ? Math.min(u, 1 - u, v, 1 - v) : 1;
      d.data[i] = 128 + (a - h[y * N + ((x + 1) % N)]) * 260; d.data[i + 1] = 128 + (h[((y + 1) % N) * N + x] - a) * 260; d.data[i + 2] = 235; d.data[i + 3] = 255;
      kd.data[i] = kd.data[i + 1] = kd.data[i + 2] = 255 * (0.93 + 0.07 * n3(u, v)) * (1 - 0.3 * Math.exp(-e * 48)); kd.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0); kg.putImageData(kd, 0, 0);
    const t = [keep(new T.CanvasTexture(c)) as Three, keep(new T.CanvasTexture(k)) as Three];
    for (const q of t) { q.anisotropy = 8; q.wrapS = q.wrapT = T.RepeatWrapping; }
    t[1].encoding = T.sRGBEncoding;
    return t;
  }
  const fabrics: Partial<Record<Fabric, Three[][]>> = {}, fabricTex = (f: Fabric) => (fabrics[f] ??= [weave(true, FABRIC_FEEL[f].weave), weave(false, FABRIC_FEEL[f].weave)]);
  /** ผ้าใบที่วาดใหม่ได้เมื่อสี/ข้อความเปลี่ยน */
  function painted(w: number, h: number) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const tex = keep(new T.CanvasTexture(c)) as Three; tex.encoding = T.sRGBEncoding; tex.anisotropy = 8; tex.wrapS = tex.wrapT = T.RepeatWrapping;
    let last = "";
    return { tex, paint: (key: string, f: (g: CanvasRenderingContext2D) => void) => { if (key === last) return; last = key; f(c.getContext("2d")!); tex.needsUpdate = true; } };
  }
  const stripes = painted(64, 64), label = painted(460, 550);
  stripes.tex.repeat.set(5, 6);
  const shade = (c: string, k: number) => { const n = parseInt(c.slice(1), 16), f = (v: number) => Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

  /* ── ชิ้นส่วน ── */
  type Part = Three;
  const parts: Record<string, Part> = {};
  const mat = (o: object = {}) => keep(new T.MeshPhysicalMaterial({ side: T.DoubleSide, transparent: true, roughness: 0.6, envMapIntensity: 0.6, ...o })) as Three;
  function grid(key: string, id: PartId | "hot", nu: number, nv: number, material: Three, flip = false): Part {
    const g = keep(new T.BufferGeometry()) as Three, ix: number[] = [], uv: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      uv.push(i / (nu - 1), j / (nv - 1));
      if (i < nu - 1 && j < nv - 1) { const a = j * nu + i; if (flip) ix.push(a, a + nu, a + 1, a + 1, a + nu, a + nu + 1); else ix.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); }
    }
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(nu * nv * 3), 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const o = new T.Mesh(g, material); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.userData = { id, nu, nv }; sc.add(o); parts[key] = o;
    return o;
  }
  const sweep = (key: string, id: PartId | "hot", n: number, material: Three) => { const o = grid(key, id, 9, n, material); o.userData.n = n; return o; };
  for (let i = 0; i < HOT; i++) { const o = sweep(`hot${i}`, "hot", 70, keep(new T.MeshBasicMaterial({ toneMapped: false, color: lin("#ff7a1a"), depthTest: false, transparent: true, side: T.DoubleSide }))); o.castShadow = o.receiveShadow = false; o.renderOrder = 9; }

  /* ── โมเดลอะไหล่จริง (.glb จากคลัง) ── */
  const molds: Partial<Record<MoldSlot, { ref: string; group: Three; size: number; deep: number; ready: boolean; bad?: boolean }>> = {};
  let dead = false;
  const freeTree = (o: Three) => o.traverse((q: Three) => { q.geometry?.dispose?.(); for (const w of q.material ? [q.material].flat() : []) { for (const v of Object.values(w)) if (v && (v as Three).isTexture) (v as Three).dispose(); w.dispose?.(); } });
  function syncMolds() {
    for (const k of ["clo", "lab", "pull", "ring"] as MoldSlot[]) {
      const want = S().mold[k]?.ref, have = molds[k];
      if (have && have.ref !== want) { sc.remove(have.group); freeTree(have.group); delete molds[k]; }
      if (!want || molds[k]) continue;
      const slot: NonNullable<(typeof molds)[MoldSlot]> = { ref: want, group: new T.Group(), size: 1, deep: 0, ready: false }; molds[k] = slot; sc.add(slot.group);
      void signRefs([want]).then((u) => { const url = u[want]; if (!url) throw new Error("no url"); return loadGltfLoader().then((G) => new Promise<Three>((ok, no) => new G.GLTFLoader().load(url, ok, undefined, no))); })
        .then((gltf) => {
          if (dead || molds[k] !== slot) { freeTree(gltf.scene); return; }
          const b = new T.Box3().setFromObject(gltf.scene), c = b.getCenter(new T.Vector3()), z = b.getSize(new T.Vector3());
          gltf.scene.position.sub(c); gltf.scene.traverse((o: Three) => { o.userData = { id: "TR" }; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
          slot.group.add(gltf.scene); slot.size = Math.max(z.x, z.y, z.z) || 1; slot.deep = z.z; slot.ready = true; look(); wake(1);
        }).catch(() => { slot.bad = true; opts.onView(); });
    }
  }
  const hasMold = (k: MoldSlot) => !!molds[k]?.ready;
  const vA = new T.Vector3(), vB = new T.Vector3(0, 0, 1), qA = new T.Quaternion();
  function seat(k: MoldSlot, p: Spot, of: V3) {
    const o = molds[k], d = S().mold[k]; if (!o?.ready || !d) return;
    const k1 = d.mm / 10 / o.size, up = k === "ring" ? 0 : (o.deep * k1) / 2;   // ก้นอะไหล่แตะผิวผ้า ไม่จมลงไปครึ่งตัว
    vA.set(p[3], p[4], p[5]).normalize(); o.group.scale.setScalar(k1); o.group.position.set(p[0] + of[0] + vA.x * up, p[1] + of[1] + vA.y * up, p[2] + of[2] + vA.z * up); o.group.quaternion.setFromUnitVectors(vB, vA); qA.setFromAxisAngle(vB, (d.rot * Math.PI) / 180); o.group.quaternion.multiply(qA);
  }

  /* ── วาดรูปทรงจากผ้า ── */
  /** กำลังเล่นขั้นตอนทำ: แต่ละชิ้นลอยตามขั้น แทนแถบแยกชิ้น */
  let build: Build | null = null, buildSig = "", wideEx = 0;
  /** ทิศลอยเทียบกับชิ้นหน้า (ชิ้นหน้าอยู่กับที่ ชิ้นอื่นรออยู่ข้างหลังมัน) */
  const away = (d: PartId): V3 => { const a = rig.offset(d) ?? [0, 0, 0], b = build?.whole ? [0, 0, 0] : rig.offset("F") ?? [0, 0, 0], k = build?.whole ? 1 : 0.6; return d === "TR" && !build?.whole ? [0, 1, 5] : [(a[0] - b[0]) * k, (a[1] - b[1]) * k, (a[2] - b[2]) * k]; };
  const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];   // หัวท้ายกลมอีกข้างของทรงกระบอกนอน
  const off = (k: string): V3 => { if (build) { const a = build.at.get((parts[k]?.userData.id as PartId | undefined) ?? (k as PartId)); if (!a) return [0, 0, 0]; const w = (d: PartId, f: number): V3 => { if (!f) return [0, 0, 0]; const p = pocketOf(S(), d), r: V3 = p ? [0, -1, p.on === "B" || p.on === "LB" ? -7 : 7] : k === "G2" || k === "LG2" ? mirror(away(d)) : away(d); return [r[0] * f, r[1] * f, r[2] * f]; }, u = w(a.rep, a.far), v = w(a.to ?? a.rep, a.near ?? 0); return [u[0] + v[0], u[1] + v[1], u[2] + v[2]]; } const o = pk.offset(k) ?? rig.offset(k) ?? [0, 0, 0]; return [o[0] * view.ex, o[1] * view.ex, o[2] * view.ex]; };
  function put(o: Part, f: (i: number, j: number) => P3, of: V3) {
    const p = o.geometry.attributes.position, { nu, nv } = o.userData; let n = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = f(i, j); p.setXYZ(n++, q[0] + of[0], q[1] + of[1], q[2] + of[2]); }
    p.needsUpdate = true;
  }
  const done = (k: string, f: (i: number, j: number) => P3, id = k) => { if (!parts[k].visible) return; put(parts[k], f, off(id)); parts[k].geometry.computeVertexNormals(); };
  /** ท่อ/แถบตามแนวจุด (รัศมี a ขวาง · b หนา) */
  function tube(o: Part, pts: P3[], a: number, b: number, of: V3, inward = 0) {
    if (!o.visible) return;
    const n = o.userData.n as number, L = pts.length;
    put(o, (i, j) => {
      const k = Math.min(L - 1, Math.round((j * (L - 1)) / (n - 1))), p = pts[k], q = pts[Math.max(0, k - 1)], r = pts[Math.min(L - 1, k + 1)];
      let tx = r[0] - q[0], ty = r[1] - q[1], tz = r[2] - q[2], l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let nx = p[3] || 0, ny = p[4] || 0, nz = p[5] === undefined ? 1 : p[5]; const d = nx * tx + ny * ty + nz * tz; nx -= d * tx; ny -= d * ty; nz -= d * tz; l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const sx = ty * nz - tz * ny, sy = tz * nx - tx * nz, sz = tx * ny - ty * nx, w = (i / 8) * Math.PI * 2, c = Math.cos(w) * a + inward, s = Math.sin(w) * b;
      return [p[0] + sx * c + nx * s, p[1] + sy * c + ny * s, p[2] + sz * c + nz * s];
    }, of);
    o.geometry.computeVertexNormals();
  }
  function patch(k: string, x: number, y: number, w: number, h: number, z: number, id: PieceId = "F", round = false) {
    const o = parts[k]; if (!o.visible) return; const { nu, nv } = o.userData;
    put(o, (i, j) => {
      let u = (i / (nu - 1)) * 2 - 1, v = (j / (nv - 1)) * 2 - 1;
      if (round) { const a = u * Math.sqrt(1 - (v * v) / 2), b = v * Math.sqrt(1 - (u * u) / 2); u = a; v = b; }
      return map3(id, x + (u * w) / 2, y + (v * h) / 2, z * (round ? 1 - 0.35 * (u * u + v * v) : 1));
    }, off(id === "F" ? "TR" : "FI"));
    o.geometry.computeVertexNormals();
  }
  /* ── ท่าของอะไหล่ประจำใบ: ขยับทั้งชิ้นหลังวาดแนบผ้าแล้ว ── */
  const POSED: Record<PoseSlot, string[]> = { lab: ["label"], clo: ["cloF", "cloI"], ring: ["ring", "ring2"] }, axesOf: Partial<Record<PoseSlot, Frame>> = {};
  type Vec = [number, number, number]; const unit = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** แกนของผิว: ออกนอก = ห่างจากกลางใบ · บน = แนวตั้ง · ขวา = ขวามือเมื่อมองจากข้างนอก */
  function frameFrom(c: Vec, raw: Vec, k: PoseSlot): Frame {
    const z = rig.size(); let n = unit(raw); if (dot(n, [c[0], c[1] - z.h / 2, c[2] - z.z]) < 0) n = [-n[0], -n[1], -n[2]];
    const base: Vec = Math.abs(n[1]) > 0.95 ? [0, 0, -Math.sign(n[1])] : [0, 1, 0], d = dot(base, n), u = unit([base[0] - n[0] * d, base[1] - n[1] * d, base[2] - n[2] * d]); let r = cross(u, n);
    if (k === "lab") { const [x, y] = m.labC(), a = map3("F", x - 0.5, y), b = map3("F", x + 0.5, y); if (dot(r, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]) < 0) r = [-r[0], -r[1], -r[2]]; }
    return { c, r, u, n };
  }
  function frameOfPart(o: Part, k: PoseSlot): Frame {
    const P = o.geometry.attributes.position.array as Float32Array, N = o.geometry.attributes.normal.array as Float32Array, nu = o.userData.nu as number, nv = o.userData.nv as number, c: Vec = [0, 0, 0], a: Vec = [0, 0, 0], row = (j: number): Vec => { const q: Vec = [0, 0, 0]; for (let i = 0; i < nu; i++) for (let x = 0; x < 3; x++) q[x] += P[(j * nu + i) * 3 + x] / nu; return q; };
    for (let i = 0; i < P.length; i += 3) for (let x = 0; x < 3; x++) { c[x] += P[i + x] / (P.length / 3); a[x] += N[i + x]; }
    if (k === "ring") { const p = row(0), q = row(Math.round(nv / 4)); return frameFrom(c, cross([p[0] - c[0], p[1] - c[1], p[2] - c[2]], [q[0] - c[0], q[1] - c[1], q[2] - c[2]]), k); }
    return frameFrom(c, a, k);
  }
  function posed() {
    for (const k of Object.keys(POSED) as PoseSlot[]) {
      const p = S().pose[k], want = !!p || opts.ui().grip === k, mold = molds[k]; delete axesOf[k];
      const put1 = (f: Frame, o: Three, flip: boolean, group: boolean) => { const q = p && flip ? { ...p, x: -(p.x ?? 0), ry: -(p.ry ?? 0), rz: -(p.rz ?? 0) } : p; if (p) { const M = new T.Matrix4().set(...poseMatrix(f, q!)); if (group) o.matrix.premultiply(M); else o.matrix.copy(M); } o.matrixWorldNeedsUpdate = true; axesOf[k] ??= { ...f, c: [0, 1, 2].map((i) => f.c[i] + (f.r[i] * (p?.x ?? 0) + f.u[i] * (p?.y ?? 0) + f.n[i] * (p?.z ?? 0)) / 10) as Vec }; };
      if (mold?.ready) { const g = mold.group; g.matrixAutoUpdate = false; g.updateMatrix(); g.matrixWorldNeedsUpdate = true; if (want && g.visible) { vA.set(0, 0, 1).applyQuaternion(g.quaternion); put1(frameFrom([g.position.x, g.position.y, g.position.z], [vA.x, vA.y, vA.z], k), g, false, true); } }
      for (const name of POSED[k]) { const o = parts[name]; if (!o) continue; o.matrixAutoUpdate = false; if (!p) { o.matrix.identity(); o.matrixWorldNeedsUpdate = true; } if (want && o.visible) put1(frameOfPart(o, k), o, name === "ring2", false); }
    }
  }
  function draw() {
    const whole = 1 - Math.min(1, view.ex * 3); view.zip = (zips.get("main")?.s ?? 0) * whole;   // แยกชิ้นอยู่ = ซิปปิด
    cloth.normals(); cloth.gape?.(); rig.draw(); pk.draw(); drawZips(whole); posed(); if (uvOld) layAll();
    const act = build ? build.seam : opts.ui().seam; let h = 0;
    if (act) for (const [id, key] of Object.entries(act.edges) as [PieceId, NonNullable<BagSeam["edges"][PieceId]>][]) for (const line of m.edge(id, key)) {
      if (h >= HOT || id === "BN") break;
      const o = parts[`hot${h++}`]; o.visible = true; const all = dense(line), some = build ? all.slice(0, Math.max(2, Math.ceil(all.length * build.sewn))) : all; tube(o, some.map((q) => map3(id, q[0], q[1], 0.08)), 0.17, 0.17, off(id === "F" && /zip|lab|clo/.test(key) ? "TR" : id));
    }
    for (; h < HOT; h++) parts[`hot${h}`].visible = false; ads.draw();
  }

  const kit: Kit = { T, m, S, view, parts, map3, mat, tex: { stripes: stripes.tex, label: label.tex }, colour: lin, grid, sweep, done, tube, patch, off, hasMold, seat, scene: sc, keep };
  const rig: Rig = m.shape === "flap" ? flapRig(kit) : shapeRig(kit), cloth = rig.cloth, pk = pocketRig(kit);
  for (const k of rig.lining) parts[k].material.map = stripes.tex;
  const ads = createAddons(kit as Kit & { m: AddonModel }, () => { if (!dead) { look(); wake(1); } });
  /** อะไหล่ที่วาง: โผล่เมื่อชิ้นที่ติดอยู่บนจอ และถึงขั้นติดของมัน (ของห้อยใส่ตอนจบ) */
  const adIn = (p: AddBox) => m.shown(p.on) && (!build || (!build.hide.has(p.on) && (build.done.has("finish") || ["adset", "adsew"].some((v) => build!.done.has(`${v}_${p.on.toLowerCase()}`)) && addDef(p.kind).fix !== "clip")));

  /* ── ซิปที่รูดได้ · ของข้างใน · ผิว ── */
  const zips = new Map<string, { z: Zipper; s: number; to: number }>(), heard = new Set<() => void>(), stuff = createStuff(T, sc, keep, lin), tiles = new Map<string, Tile | null>(); let uvOld = true, swing = 0;
  const skins = createSkins(T, keep, () => { if (!dead) { look(); wake(1); } }), tell = () => { for (const f of [...heard]) f(); };
  const zipRefs = (): ZipRef[] => [...(rig.zip(() => 0) ? [{ key: "main", id: "TR" as PartId }] : []), ...pk.zips().map(({ key, id }) => ({ key, id }))];
  /** กระเป๋าสตางค์พับอยู่ = ช่องซิปด้านในมองไม่เห็น (กันตัวดึงทะลุปก) */
  const tucked = (r: ZipRef) => m.shape === "wallet" && view.open < 0.25 && view.ex < 0.05 && r.key !== "main" && m.pockets().some((p) => p.id === r.id && p.on === "IN");
  /** ขั้นตอนทำ: ซิปและอะไหล่โผล่เมื่อถึงขั้นของมัน */
  const zipIn = (k: string) => !build || (k === "main" ? build.done.has("finish") || m.seams().some((s) => s.colors.includes("zip") && !/^pk/.test(s.key) && build!.done.has(s.key)) : build.done.has(k.replace("q", "pk")));
  const partIn = (k: string, id: PartId) => !build || (!build.hide.has(id) && (id !== "TR" || build.done.has("finish") || (/^lab/.test(k) ? build.done.has("label") : /^clo/.test(k) && build.done.has("closure"))));
  const zipOf = (r: ZipRef) => { let q = zips.get(r.key); if (!q) { q = { z: createZipper(kit, r.key, r.id), s: 0, to: 0 }; zips.set(r.key, q); } return q; };
  function setZip(k: string, to: number) { const q = zips.get(k); if (!q || q.to === to) return; const was = q.to > 0.15; q.to = clamp(to, 0, 1); if (k === "main" && was !== q.to > 0.15) look(); tell(); wake(0); }
  function drawZips(whole: number) {
    const ways = new Map<string, (s: () => number) => ZipPath | null>([["main", rig.zip], ...pk.zips().map((p): [string, (s: () => number) => ZipPath] => [p.key, p.path])]);
    const hide = new Set(zipRefs().filter((z) => tucked(z) || !zipIn(z.key)).map((z) => z.key)); for (const [k, q] of zips) { const s = q.s * whole, p = hide.has(k) ? null : ways.get(k)?.(() => s) ?? null; q.z.draw(p, s); if (k === "main" && p && hasMold("pull")) seat("pull", q.z.hang, p.of); }
  }
  /** เลื่อนหัวซิปเข้าหาเป้า · true = ยังขยับอยู่ (ตัวดึงแกว่งต่ออีกนิดหลังหยุด) */
  function glide() { let on = false; for (const q of zips.values()) { const d = q.to - q.s; if (!d) continue; q.s = calm || Math.abs(d) < 0.002 ? q.to : q.s + d * (held ? 0.45 : 0.1); swing = calm ? 1 : 26; on = true; } if (swing > 0) { swing--; on = true; } return on; }
  /** ซิปเปิดอยู่ = ผ้าถูกถ่าง ระยะเพี้ยนนิดหน่อย → เขียนเฉพาะชิ้นที่ลายเปลี่ยน แล้วเขียนครบเมื่อปิดซิป (ลายจะได้ไม่ไหลตอนรูด) */
  function layAll() { const shut = !view.zip; uvOld = !shut; for (const [k, d] of tiles) { const o = parts[k], sig = `${d}`; if (!o.visible || (!shut && o.userData.tile === sig)) continue; o.userData.tile = sig; const id = o.userData.id as PartId, back = k === "B" || k === "FI" || (m.shape === "wallet" ? id !== "IN" : m.pockets().some((p) => p.id === id && p.on === "B")), lid = k === "FO" || k === "FOb" || k === "FI"; layUv(o, d, back ? -1 : 1, lid ? -1 : 1, k === "FOb"); } }

  /* ── สี วัสดุ และชิ้นที่โชว์ ── */
  function look() {
    const st = S(), { hw, col } = st, ui = build ? { ...opts.ui(), sel: null, seam: null, peek: null, lining: !build.whole && build.hot.size > 0 && [...build.hot].every(m.isLin), stuff: [] } : opts.ui(), act = ui.seam, at = addonOf(st, ui.sel)?.on ?? ui.sel, peek = !act && ui.peek && m.shown(ui.peek) ? ui.peek : null, dim = peek ? 0.045 : 0.13, hi: PartId[] | null = act ? act.ids : peek ? [peek, ...m.ids().filter((d) => pocketOf(st, d)?.on === peek)] : ui.sel && at && (view.ex > 0.05) ? [at] : null;
    stripes.paint(col.lining, (g) => { g.fillStyle = col.lining; g.fillRect(0, 0, 64, 64); g.strokeStyle = shade(col.lining, 0.68); g.lineWidth = 9; for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); } });
    const bg = hw.lab === "metal" ? "#c9c6bd" : col.label, n = parseInt(bg.slice(1), 16), dark = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 < 140;
    label.paint(`${bg}|${st.text}`, (g) => {
      g.setLineDash([]); g.fillStyle = bg; g.fillRect(0, 0, 460, 550); g.strokeStyle = g.fillStyle = dark ? "#f4f1ea" : "#2b2a28"; g.globalAlpha = 0.55; g.setLineDash([12, 8]); g.lineWidth = 3; g.strokeRect(14, 14, 432, 522); g.globalAlpha = 1;
      const rows = st.text.split(/\s+/).filter(Boolean).slice(0, 4); g.textAlign = "center"; g.textBaseline = "middle";
      const fs = Math.min(110, ...rows.map((r) => 720 / Math.max(3, r.length))); g.font = `bold ${fs}px Georgia, serif`; rows.forEach((r, i) => g.fillText(r, 230, 275 + (i - (rows.length - 1) / 2) * fs * 1.15, 400));
    });
    const tex = fabricTex(st.fab), feel = FABRIC_FEEL[st.fab], bodyC = lin(col.body), vis = pk.vis(rig.vis());
    for (const [k, o] of Object.entries(parts)) {
      const id = o.userData.id as PartId | "hot"; if (id === "hot") continue;
      const b = (hi && !hi.includes(id)) || (!act && ui.lining && !m.isLin(id)) ? dim : 1, w = o.material;
      o.visible = (k in vis ? vis[k] || (!!build && !build.whole && /^(PB|pk)/.test(k) && m.shown(id) && build.hot.has(id)) : m.shown(id)) && partIn(k, id); w.opacity = b; w.depthWrite = b === 1; o.castShadow = b === 1; o.renderOrder = b === 1 ? 0 : 2;
      if (rig.inside.includes(k)) w.side = view.ex > 0.05 || build || ui.lining || peek ? T.DoubleSide : T.BackSide;
      if (rig.body.includes(k)) {
        const t = tex[rig.plain.includes(k) ? 1 : 0], s = st.fab === "pu" ? 0.35 : 0.4 + st.soft / 160, sk = skinFor(st, id); w.color = lin(sk.col ?? col.body);
        const d = skins.dress(w, sk); tiles.set(k, d); if (!d) { w.map = t[1]; w.normalMap = t[0]; w.bumpMap = null; w.normalScale.set(s, s); w.roughness = feel.rough; w.clearcoat = st.fab === "pu" ? 0.35 : 0; w.envMapIntensity = 0.6; }
        w.emissive = build && build.hot.has(id as PartId) && !build.whole ? lin("#ff7a1a").multiplyScalar(0.07) : new T.Color(!act && ui.sel === id && view.ex < 0.05 ? 0x050506 : 0);
      }
      w.needsUpdate = true;
    }
    for (const k of ["clo", "lab", "pull", "ring"] as MoldSlot[]) if (molds[k]) molds[k]!.group.visible = rig.moldOn(k) && partIn(k === "pull" ? "lab" : k, "TR");
    ads.look(adIn, (p) => ((hi && !hi.includes(p.on)) || (!act && ui.lining && !m.isLin(p.on)) ? dim : 1));
    rig.paint?.(); pk.paint(bodyC, (k) => { const o = parts[k], sk = skinFor(st, o.userData.id as PartId); if (sk.col) o.material.color = lin(sk.col); const d = skins.dress(o.material, sk); tiles.set(k, d); if (!d) { o.material.bumpMap = null; o.material.roughness = 0.75; o.material.clearcoat = 0; } o.material.needsUpdate = true; });
    for (const z of zipRefs()) { const fade = (hi && !hi.includes(z.id)) || (!act && ui.lining && !m.isLin(z.id)) ? dim : 1; zipOf(z).z.paint(fade, z.key === "main" && hasMold("pull")); }
    const reach = m.shape === "tote" || m.shape === "bucket" || (m.shape === "flap" ? view.open > 0.2 || !m.on("flap") : (zips.get("main")?.to ?? 0) > 0.15); stuff.set(fitStuff(st, m, ui.stuff), (reach || ui.lining) && view.ex < 0.05, calm); lights(); uvOld = true;
    floor.visible = view.grav !== 2;
  }

  /* ── กล้อง และแปลงจุดเป็นตำแหน่งบนจอ ── */
  const vS = new T.Vector3(); let shotSize: Pt | null = null;
  const spot = (id: PartId, x: number, y: number, o = 0.15): Pt => {
    if (isAddon(id)) { const a = addonOf(S(), id), w = ads.spot(id, x, y); if (w) { vS.set(...w).project(camera); return [((vS.x + 1) / 2) * canvas.clientWidth, ((1 - vS.y) / 2) * canvas.clientHeight]; } return a ? spot(a.on, x, y, o) : [0, 0]; }
    const pid = (id === "TR" ? "F" : id) as PieceId, q = map3(pid, x, y, o), f = off(id); vS.set(q[0] + f[0], q[1] + f[1], q[2] + f[2]).project(camera);
    return [((vS.x + 1) / 2) * canvas.clientWidth, ((1 - vS.y) / 2) * canvas.clientHeight];
  };
  function show() {
    const w = shotSize?.[0] ?? (canvas.clientWidth || 300), h = shotSize?.[1] ?? (canvas.clientHeight || 300), z = rig.size(), hang = view.grav === 2; rd.setSize(w, h, false); camera.aspect = w / h;
    const want = build ? (build.done.has("finish") ? 0 : 0.62) : view.ex; if (!shotSize) wideEx = build && !calm ? wideEx + (want - wideEx) * 0.12 : want;
    const need = Math.max(z.h + 7 + z.up + wideEx * 10 + (hang ? 7 : 0), (z.w + 9 + z.d * 0.6 + wideEx * 17) / camera.aspect), d = need / 2 / Math.tan((camera.fov * Math.PI) / 360) / cam.zoom + z.d / 2, y = z.h * 0.47 + z.up * 0.38 + wideEx * 2 + (hang ? 3 : 0);
    camera.up.set(0, Math.cos(cam.rx) > 0.15 ? 1 : 0, Math.cos(cam.rx) > 0.15 ? 0 : cam.rx > 0 ? -1 : 1);
    camera.position.set(Math.sin(cam.ry) * d * Math.cos(cam.rx), y + Math.sin(cam.rx) * d, z.z + Math.cos(cam.ry) * d * Math.cos(cam.rx)); camera.lookAt(0, y, z.z); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    rd.render(sc, camera); opts.onView();
  }

  /* ── เดินผ้าทีละเฟรม (หยุดเองเมื่อผ้านิ่ง) ── */
  let raf = 0, left = 0;
  function wake(n: number) { left = Math.max(left, n); if (!raf && !dead) raf = requestAnimationFrame(tick); }
  function tick() {
    raf = 0; if (dead) return; const t0 = performance.now(); let n = 0;
    while (left > 0 && (calm ? performance.now() - t0 < 60 : n < 4 && performance.now() - t0 < 13)) { cloth.step(); left--; n++; }
    const live = glide(), moving = stuff.move(), last = left <= 0; if (last && n) uvOld = true;
    if (!calm || last || live || moving) { draw(); show(); }
    if (left > 0 || live || moving) raf = requestAnimationFrame(tick);
  }

  /* ── หมุน ซูม และคลิกชิ้น ── */
  const pts = new Map<number, Pt>(), ray = new T.Raycaster(), ac = new AbortController(), on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, passive = true) => canvas.addEventListener(k, f, { signal: ac.signal, passive });
  let drag: { x: number; y: number; far: number } | null = null, pinch = 0, held: string | null = null, looked = 0;
  /** ชิ้นที่อยู่ใต้จุดบนจอ */
  const hitAt = (x: number, y: number, bare = false): { id: PartId; zip?: string; point: Three } | null => {
    const b = canvas.getBoundingClientRect(); ray.setFromCamera({ x: ((x - b.left) / b.width) * 2 - 1, y: 1 - ((y - b.top) / b.height) * 2 }, camera);
    const ui = opts.ui(), solid = Object.values(parts).filter((q) => q.visible && q.userData.id !== "hot" && (q.material.opacity > 0.5 || ui.sel || ui.seam)); for (const q of solid) q.geometry.computeBoundingSphere();
    const extra = Object.values(molds).filter((q) => q?.ready && q.group.visible).map((q) => q!.group), pulls = [...zips.values()].filter((q) => q.z.root.visible).map((q) => q.z.root), hit = ray.intersectObjects(bare ? solid.filter((q) => q.userData.id !== "TR" && q.userData.id !== "BN") : [...solid, ...extra, ...pulls, ...(rig.extras ?? []).filter((q) => q.visible), ...ads.meshes()], true)[0];
    return hit ? { id: hit.object.userData.id as PartId, zip: hit.object.userData.zip as string | undefined, point: hit.point } : null;
  };
  /** ซิปที่นิ้วกำลังจับ: โดนซิปตรง ๆ หรือใกล้หัวซิป (นิ้วใหญ่กว่าหัวซิป) */
  const zipAt = (x: number, y: number, reach: number): string | null => {
    if (view.ex > 0.05) return null; const h = hitAt(x, y); if (h?.zip) return h.zip; if (!h) return null; const b = canvas.getBoundingClientRect();
    for (const [k, q] of zips) { if (!q.z.at || !q.z.root.visible) continue; const p = q.z.at(q.s), w = p.clone().project(camera); if (p.distanceTo(h.point) < 3.5 && Math.hypot(((w.x + 1) / 2) * b.width + b.left - x, ((1 - w.y) / 2) * b.height + b.top - y) < reach) return k; }
    return null;
  };
  /** รูดตามนิ้ว: หาจุดบนแนวซิปที่ใกล้นิ้วสุด (ไม่กระโดดไปอีกฝั่งของกระเป๋า) */
  const follow = (k: string, x: number, y: number) => {
    const q = zips.get(k); if (!q?.z.at) return; const b = canvas.getBoundingClientRect(); let best = q.to, near = Infinity;
    for (let i = 0; i <= 80; i++) { const u = i / 80, w = q.z.at(u).project(camera), d = Math.hypot(((w.x + 1) / 2) * b.width + b.left - x, ((1 - w.y) / 2) * b.height + b.top - y) + Math.abs(u - q.to) * 90; if (d < near) { near = d; best = u; } }
    setZip(k, best < 0.04 ? 0 : best > 0.96 ? 1 : best);
  };
  /** จุดบนชิ้น (ซม.) ที่อยู่ใต้จุดบนจอ */
  const pointOn = (id: PieceId, x: number, y: number): Pt => {
    const r = canvas.getBoundingClientRect(), g = m.piece(id); let best: Pt = [0, g.h / 2], step = Math.max(g.w, g.h) / 12;
    for (let round = 0, near = Infinity; round < 4; round++, step /= 5) { const [cx, cy] = best, n = round ? 5 : 7; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const px = clamp(cx + i * step, -g.w / 2, g.w / 2), py = clamp(cy + j * step, 0, g.h), q = spot(id, px, py), d = Math.hypot(q[0] + r.left - x, q[1] + r.top - y); if (d < near) { near = d; best = [px, py]; } } }
    return best;
  };
  /** อะไหล่ที่กำลังลาก · dx,dy = จุดติดห่างจากนิ้วเท่าไหร่ */
  let carry: { id: PartId; dx: number; dy: number; live: boolean } | null = null;
  const take = (x: number, y: number) => { if (!opts.onAddon || build) return null; const h = hitAt(x, y), a = h && isAddon(h.id) ? addonOf(S(), h.id) : undefined; if (!a || !h) return null; const p = m.addons().find((q) => q.id === h.id), b = canvas.getBoundingClientRect(); if (!p) return null; const s = spot(a.on, p.cx, p.cy); return { id: h.id, dx: s[0] + b.left - x, dy: s[1] + b.top - y, live: false }; };
  const bring = (x: number, y: number) => { if (!carry) return; const X = x + carry.dx, Y = y + carry.dy, h = hitAt(X, Y, true), on = h?.id as PieceId | undefined; if (on && addHosts(m).includes(on)) opts.onAddon?.(carry.id, { on, at: pointOn(on, X, Y) }); };
  on("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button) return; pts.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, far: 0 }; carry = pts.size === 1 ? take(e.clientX, e.clientY) : null; held = carry ? null : pts.size === 1 ? zipAt(e.clientX, e.clientY, e.pointerType === "mouse" ? 16 : 30) : null; try { canvas.setPointerCapture(e.pointerId); } catch { /* บางเครื่องจับไม่ได้ = ลากได้ตามปกติ */ } });
  on("pointermove", (e) => {
    if (!pts.size && e.pointerType === "mouse" && performance.now() - looked > 90) { looked = performance.now(); const h = left <= 0 ? hitAt(e.clientX, e.clientY)?.id : null; canvas.style.cursor = opts.onAddon && isAddon(h) ? "move" : left <= 0 && zipAt(e.clientX, e.clientY, 14) ? "ew-resize" : ""; }
    if (!pts.has(e.pointerId) || !drag) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); held = null; carry = null; if (pinch) cam.zoom = clamp((cam.zoom * d) / pinch, 0.5, 4); pinch = d; drag.far = 99; wake(1); return; }
    const x = e.clientX - drag.x, y = e.clientY - drag.y; drag.far += Math.abs(x) + Math.abs(y); if (carry) { drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 5) { if (!carry.live) { carry.live = true; opts.onAddon?.(carry.id, null); } bring(e.clientX, e.clientY); } return; } if (held) { drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 5) follow(held, e.clientX, e.clientY); return; }
    cam.ry -= x * 0.009; cam.rx = clamp(cam.rx + y * 0.007, -1.45, 1.45); drag.x = e.clientX; drag.y = e.clientY; wake(1);
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId); pinch = 0;
    if (e.type === "pointerup" && drag && drag.far < 6) {
      const z = held && zips.get(held); if (held && z) setZip(held, z.to > 0.5 ? 0 : 1); else opts.onPick(hitAt(e.clientX, e.clientY)?.id ?? null);
    }
    if (!pts.size) { drag = null; held = null; carry = null; }
  };
  on("pointerup", up); on("pointercancel", up);
  on("wheel", (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0012), 0.5, 4); wake(1); }, false);

  cloth.place(); syncMolds(); look();
  setTimeout(() => { if (!dead) tell(); });
  return {
    view, cam, wake, spot,
    /** ลูกศร X Y Z ของอะไหล่ที่กำลังปรับ: จุดกลางและปลายบนจอ · L = ปลายห่างจากกลางกี่ ซม. */
    axes(): { o: Pt; tips: [Pt, Pt, Pt]; L: number } | null {
      const g = opts.ui().grip; if (!g || build) return null; const f = isAddon(g as PartId) ? ads.axes(g as PartId) : axesOf[g as PoseSlot]; if (!f) return null;
      const at = (v: Vec, L: number): Pt => { vS.set(f.c[0] + v[0] * L, f.c[1] + v[1] * L, f.c[2] + v[2] * L).project(camera); return [((vS.x + 1) / 2) * canvas.clientWidth, ((1 - vS.y) / 2) * canvas.clientHeight]; }, o = at([0, 0, 0], 0), ax = [f.r, f.u, f.n] as Vec[], big = Math.max(...ax.map((v) => { const q = at(v, 1); return Math.hypot(q[0] - o[0], q[1] - o[1]); })), L = 84 / Math.max(1, big);
      return { o, tips: ax.map((v) => at(v, L)) as [Pt, Pt, Pt], L };
    },
    /** ค่าเปลี่ยน → อ่านแพทเทิร์นใหม่ แล้วให้ผ้าเดินต่อ */
    refresh(n = 220) { cloth.rests(); syncMolds(); look(); wake(n); },
    /** สิ่งที่อยู่ใต้จุดบนจอ + จุดบนชิ้น (ซม.) — เมนูคลิกขวา · เลิกนับการแตะครั้งนี้เป็นการเลือกชิ้น */
    target(x: number, y: number): { id: PartId | null; at: Pt | null; zip?: string } {
      if (drag) drag.far = 99; carry = null; const zip = zipAt(x, y, 24) ?? undefined; held = null; const id = zip ? zipRefs().find((z) => z.key === zip)?.id ?? "TR" : hitAt(x, y)?.id ?? null; if (!id || id === "TR" || isAddon(id) || zip) return { id, at: null, zip };
      return { id, at: pointOn(id as PieceId, x, y) };
    },
    /** เล่นขั้นตอนทำ: ภาพทั้งใบ ณ จังหวะนี้ · null = กลับเป็นใบที่ประกอบแล้ว */
    build(b: Build | null) { const sig = b ? [...b.done, "|", ...b.hide, "|", ...b.hot].join() : ""; build = b; if (b) view.ex = b.done.has("finish") ? 0 : b.whole ? 0.06 : 0.045; if (sig !== buildSig) { buildSig = sig; look(); } wake(1); },
    /** วาดเดี๋ยวนี้แล้วคัดลอกลงผ้าใบอื่น (วิดีโอ/ใบพิมพ์) */
    snap(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, still = false) { if (still) { shotSize = [w, h]; wideEx = build && !build.done.has("finish") ? 0.4 : 0; } draw(); show(); const k = Math.min(w / canvas.width, h / canvas.height), cw = canvas.width * k, ch = canvas.height * k; g.drawImage(canvas, x + (w - cw) / 2, y + (h - ch) / 2, cw, ch); if (still) { shotSize = null; wake(1); } },
    /** แค่หน้าตาเปลี่ยน */
    relook() { look(); wake(1); },
    replace() { cloth.place(); look(); wake(240); },
    /** ผ้านิ่งแล้ว (ใช้ในการทดสอบ) */
    idle: () => left <= 0 && !raf,
    /** ซิปทุกเส้นที่รูดได้ตอนนี้ · รูดไปที่ 0–1 · ฟังเมื่อมีคนรูด */
    zips: { list: () => zipRefs().filter((z) => !tucked(z)), get: (k: string) => zips.get(k)?.to ?? 0, set: setZip, listen: (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; } },
    addonFailed: ads.failed,
    moldFailed: (k: MoldSlot) => !!molds[k]?.bad,
    /** ทิศที่จุดบนแพทเทิร์นขยับ 1 ซม. = กี่พิกเซลบนจอ */
    jacobian(id: PartId, p: Pt): [number, number, number, number] { const ix = p[0] > 0 ? -1 : 1, iy = p[1] > S().P.H / 2 ? -1 : 1, z = spot(id, p[0], p[1]), a = spot(id, p[0] + ix, p[1]), b = spot(id, p[0], p[1] + iy); return [(a[0] - z[0]) / ix, (b[0] - z[0]) / iy, (a[1] - z[1]) / ix, (b[1] - z[1]) / iy]; },
    dispose() { dead = true; ads.dispose(); skins.dispose(); envRT?.dispose(); cancelAnimationFrame(raf); ac.abort(); for (const q of Object.values(molds)) if (q) freeTree(q.group); for (const q of trash) q.dispose(); rd.dispose(); rd.forceContextLoss?.(); },
  };
}
export type BagScene = ReturnType<typeof createBagScene>;
