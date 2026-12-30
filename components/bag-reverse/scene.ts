/**
 * ภาพ 3 มิติของงานแกะแพทเทิร์น — three.js r128 (โหลดผ่าน lib/three-loader เท่านั้น)
 *   ขนาดทุกอย่างมาจาก lib/bag-reverse · ทรงผ้ามาจาก lib/bag-reverse-cloth · ไฟล์นี้มีแค่ภาพ กล้อง และการคลิก
 *   อะไหล่: รูปทรงมาตรฐานตามขนาดจริง (มม.) หรือไฟล์ .glb จากคลังโมเดลกลาง (state.mold)
 */
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import { signRefs } from "@/components/model-library/shared";
import { clamp, lineLen, type BagSeam, type Fabric, type MoldSlot, type PartId, type PieceId } from "@/lib/bag-reverse";
import { FABRIC_FEEL, type ClothView, type Spot } from "@/lib/bag-reverse-cloth";
import { isPocket, pocketSpot, type PocketModel } from "@/lib/bag-reverse-pockets";
import { flapRig } from "./rig-flap";
import { shapeRig } from "./rig-shapes";
import { pocketRig, type Kit, type Map3, type P3, type Rig, type V3 } from "./rig";
import type { Pt } from "@/lib/pattern-shape";

export type SceneUi = { sel: PartId | null; seam: BagSeam | null; lining: boolean };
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

export function createBagScene(T: Three, canvas: HTMLCanvasElement, m: PocketModel, opts: { ui: () => SceneUi; onPick: (id: PartId | null) => void; onView: () => void }) {
  const view: ClothView = { open: 0, grav: 1, ex: 0 };
  const map3: Map3 = (id, x, y, o) => (isPocket(id) ? pocketSpot(m, rig.cloth.map3, id, x, y, o) : rig.cloth.map3(id, x, y, o));
  const cam = { ry: -0.5, rx: 0.16, zoom: 1 };
  const S = () => m.get(), lin = (c: string) => new T.Color(c).convertSRGBToLinear();
  const trash: { dispose: () => void }[] = [], keep = <A extends { dispose: () => void }>(a: A): A => { trash.push(a); return a; };

  /* ── ฉากและแสง ── */
  const rd = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false }), sc = new T.Scene(), camera = new T.PerspectiveCamera(28, 1, 1, 600);
  rd.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  rd.outputEncoding = T.sRGBEncoding; rd.toneMapping = T.ACESFilmicToneMapping; rd.toneMappingExposure = 0.82; rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFSoftShadowMap;
  {
    const room = new T.Scene(), box = keep(new T.BoxGeometry(1, 1, 1)), wall = new T.Mesh(box, keep(new T.MeshBasicMaterial({ color: 0x8a8d92, side: T.BackSide })));
    wall.scale.set(40, 24, 40); room.add(wall);
    for (const [x, y, z, w, h, d, c] of [[0, 11.5, 0, 16, 0.2, 12, 6], [-19, 3, 6, 0.2, 12, 14, 4], [19, 2, -4, 0.2, 9, 8, 1.6], [0, 2, 19, 14, 8, 0.2, 1.4]]) {
      const q = new T.Mesh(box, keep(new T.MeshBasicMaterial({ color: new T.Color(c, c, c) }))); q.position.set(x, y, z); q.scale.set(w, h, d); room.add(q);
    }
    const g = keep(new T.PMREMGenerator(rd)) as Three; sc.environment = keep(g.fromScene(room, 0.03)).texture;
  }
  const sun = new T.DirectionalLight(0xfff4e6, 1.15);
  sun.position.set(-22, 40, 34); sun.target.position.set(0, 9, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 34, bottom: -28, near: 5, far: 120 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12; sun.shadow.radius = 5; sc.add(sun, sun.target);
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
  const stripes = painted(64, 64), label = painted(460, 550), teeth = painted(32, 64);
  stripes.tex.repeat.set(5, 6); teeth.tex.repeat.set(30, 1);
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
  const ball = new T.Mesh(keep(new T.SphereGeometry(0.5, 24, 18)), mat({ roughness: 0.3 })); ball.userData = { id: "TR" }; ball.castShadow = true; sc.add(ball); parts.ball = ball;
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
  const off = (k: string): V3 => { const o = pk.offset(k) ?? rig.offset(k) ?? [0, 0, 0]; return [o[0] * view.ex, o[1] * view.ex, o[2] * view.ex]; };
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
  function draw() {
    cloth.normals(); rig.draw(); pk.draw();
    const act = opts.ui().seam; let h = 0;
    if (act) for (const [id, key] of Object.entries(act.edges) as [PieceId, NonNullable<BagSeam["edges"][PieceId]>][]) for (const line of m.edge(id, key)) {
      if (h >= HOT || id === "BN") break;
      const o = parts[`hot${h++}`]; o.visible = true; tube(o, dense(line).map((q) => map3(id, q[0], q[1], 0.08)), 0.17, 0.17, off(id === "F" && /zip|lab|clo/.test(key) ? "TR" : id));
    }
    for (; h < HOT; h++) parts[`hot${h}`].visible = false;
  }

  const kit: Kit = { T, m, S, view, parts, map3, mat, tex: { stripes: stripes.tex, teeth: teeth.tex, label: label.tex }, colour: lin, grid, sweep, done, tube, patch, off, hasMold, seat, ball };
  const rig: Rig = m.shape === "flap" ? flapRig(kit) : shapeRig(kit), cloth = rig.cloth, pk = pocketRig(kit);
  for (const k of rig.lining) parts[k].material.map = stripes.tex;

  /* ── สี วัสดุ และชิ้นที่โชว์ ── */
  function look() {
    const st = S(), { hw, col } = st, ui = opts.ui(), act = ui.seam, hi: PartId[] | null = act ? act.ids : ui.sel && (view.ex > 0.05) ? [ui.sel] : null;
    stripes.paint(col.lining, (g) => { g.fillStyle = col.lining; g.fillRect(0, 0, 64, 64); g.strokeStyle = shade(col.lining, 0.68); g.lineWidth = 9; for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); } });
    teeth.paint(col.zip, (g) => { g.fillStyle = shade(col.zip, 0.85); g.fillRect(0, 0, 32, 64); g.fillStyle = shade(col.zip, 1.45); g.fillRect(9, 6, 8, 20); g.fillRect(15, 38, 8, 20); });
    const bg = hw.lab === "metal" ? "#c9c6bd" : col.label, n = parseInt(bg.slice(1), 16), dark = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 < 140;
    label.paint(`${bg}|${st.text}`, (g) => {
      g.setLineDash([]); g.fillStyle = bg; g.fillRect(0, 0, 460, 550); g.strokeStyle = g.fillStyle = dark ? "#f4f1ea" : "#2b2a28"; g.globalAlpha = 0.55; g.setLineDash([12, 8]); g.lineWidth = 3; g.strokeRect(14, 14, 432, 522); g.globalAlpha = 1;
      const rows = st.text.split(/\s+/).filter(Boolean).slice(0, 4); g.textAlign = "center"; g.textBaseline = "middle";
      const fs = Math.min(110, ...rows.map((r) => 720 / Math.max(3, r.length))); g.font = `bold ${fs}px Georgia, serif`; rows.forEach((r, i) => g.fillText(r, 230, 275 + (i - (rows.length - 1) / 2) * fs * 1.15, 400));
    });
    const tex = fabricTex(st.fab), feel = FABRIC_FEEL[st.fab], bodyC = lin(col.body), vis = pk.vis(rig.vis());
    for (const [k, o] of Object.entries(parts)) {
      const id = o.userData.id as PartId | "hot"; if (id === "hot") continue;
      const b = (hi && !hi.includes(id)) || (!act && ui.lining && !m.isLin(id)) ? 0.13 : 1, w = o.material;
      o.visible = k in vis ? vis[k] : m.shown(id); w.opacity = b; w.depthWrite = b === 1; o.castShadow = b === 1; o.renderOrder = b === 1 ? 0 : 2;
      if (rig.inside.includes(k)) w.side = view.ex > 0.05 || ui.lining ? T.DoubleSide : T.BackSide;
      if (rig.body.includes(k)) {
        const t = tex[rig.plain.includes(k) ? 1 : 0], s = st.fab === "pu" ? 0.35 : 0.4 + st.soft / 160;
        w.color = bodyC; w.map = t[1]; w.normalMap = t[0]; w.normalScale.set(s, s); w.roughness = feel.rough; w.clearcoat = st.fab === "pu" ? 0.35 : 0;
        w.emissive = new T.Color(!act && ui.sel === id && view.ex < 0.05 ? 0x050506 : 0);
      }
      w.needsUpdate = true;
    }
    for (const k of ["clo", "lab", "pull", "ring"] as MoldSlot[]) if (molds[k]) molds[k]!.group.visible = rig.moldOn(k);
    rig.paint?.(); pk.paint(bodyC);
    floor.visible = view.grav !== 2;
  }

  /* ── กล้อง และแปลงจุดเป็นตำแหน่งบนจอ ── */
  const vS = new T.Vector3();
  const spot = (id: PartId, x: number, y: number, o = 0.15): Pt => {
    const pid = (id === "TR" ? "F" : id) as PieceId, q = map3(pid, x, y, o), f = off(id); vS.set(q[0] + f[0], q[1] + f[1], q[2] + f[2]).project(camera);
    return [((vS.x + 1) / 2) * canvas.clientWidth, ((1 - vS.y) / 2) * canvas.clientHeight];
  };
  function show() {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300, z = rig.size(), hang = view.grav === 2; rd.setSize(w, h, false); camera.aspect = w / h;
    const need = Math.max(z.h + 7 + z.up + view.ex * 10 + (hang ? 7 : 0), (z.w + 9 + z.d * 0.6 + view.ex * 17) / camera.aspect), d = need / 2 / Math.tan((camera.fov * Math.PI) / 360) / cam.zoom + z.d / 2, y = z.h * 0.47 + z.up * 0.38 + view.ex * 2 + (hang ? 3 : 0);
    camera.up.set(0, Math.cos(cam.rx) > 0.15 ? 1 : 0, Math.cos(cam.rx) > 0.15 ? 0 : cam.rx > 0 ? -1 : 1);
    camera.position.set(Math.sin(cam.ry) * d * Math.cos(cam.rx), y + Math.sin(cam.rx) * d, z.z + Math.cos(cam.ry) * d * Math.cos(cam.rx)); camera.lookAt(0, y, z.z); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    rd.render(sc, camera); opts.onView();
  }

  /* ── เดินผ้าทีละเฟรม (หยุดเองเมื่อผ้านิ่ง) ── */
  let raf = 0, left = 0; const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function wake(n: number) { left = Math.max(left, n); if (!raf && !dead) raf = requestAnimationFrame(tick); }
  function tick() {
    raf = 0; if (dead) return; const t0 = performance.now(); let n = 0;
    while (left > 0 && (calm ? performance.now() - t0 < 60 : n < 4 && performance.now() - t0 < 13)) { cloth.step(); left--; n++; }
    if (!calm || left <= 0) { draw(); show(); }
    if (left > 0) raf = requestAnimationFrame(tick);
  }

  /* ── หมุน ซูม และคลิกชิ้น ── */
  const pts = new Map<number, Pt>(), ray = new T.Raycaster(), ac = new AbortController(), on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, passive = true) => canvas.addEventListener(k, f, { signal: ac.signal, passive });
  let drag: { x: number; y: number; far: number } | null = null, pinch = 0;
  /** ชิ้นที่อยู่ใต้จุดบนจอ */
  const hitAt = (x: number, y: number): PartId | null => {
    const b = canvas.getBoundingClientRect(); ray.setFromCamera({ x: ((x - b.left) / b.width) * 2 - 1, y: 1 - ((y - b.top) / b.height) * 2 }, camera);
    const ui = opts.ui(), solid = Object.values(parts).filter((q) => q.visible && q.userData.id !== "hot" && (q.material.opacity > 0.5 || ui.sel || ui.seam)); for (const q of solid) q.geometry.computeBoundingSphere();
    const extra = Object.values(molds).filter((q) => q?.ready && q.group.visible).map((q) => q!.group), hit = ray.intersectObjects([...solid, ...extra], true)[0];
    return hit ? (hit.object.userData.id as PartId) : null;
  };
  on("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button) return; pts.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, far: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch { /* บางเครื่องจับไม่ได้ = ลากได้ตามปกติ */ } });
  on("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !drag) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) cam.zoom = clamp((cam.zoom * d) / pinch, 0.5, 4); pinch = d; drag.far = 99; wake(1); return; }
    const x = e.clientX - drag.x, y = e.clientY - drag.y; drag.far += Math.abs(x) + Math.abs(y); cam.ry -= x * 0.009; cam.rx = clamp(cam.rx + y * 0.007, -1.45, 1.45); drag.x = e.clientX; drag.y = e.clientY; wake(1);
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId); pinch = 0;
    if (e.type === "pointerup" && drag && drag.far < 6) {
      opts.onPick(hitAt(e.clientX, e.clientY));
    }
    if (!pts.size) drag = null;
  };
  on("pointerup", up); on("pointercancel", up);
  on("wheel", (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0012), 0.5, 4); wake(1); }, false);

  cloth.place(); syncMolds(); look();
  return {
    view, cam, wake, spot,
    /** ค่าเปลี่ยน → อ่านแพทเทิร์นใหม่ แล้วให้ผ้าเดินต่อ */
    refresh(n = 220) { cloth.rests(); syncMolds(); look(); wake(n); },
    /** สิ่งที่อยู่ใต้จุดบนจอ + จุดบนชิ้น (ซม.) — เมนูคลิกขวา · เลิกนับการแตะครั้งนี้เป็นการเลือกชิ้น */
    target(x: number, y: number): { id: PartId | null; at: Pt | null } {
      if (drag) drag.far = 99; const id = hitAt(x, y); if (!id || id === "TR") return { id, at: null };
      const r = canvas.getBoundingClientRect(), g = m.piece(id as PieceId); let best: Pt = [0, g.h / 2], step = Math.max(g.w, g.h) / 12;
      for (let round = 0, near = Infinity; round < 4; round++, step /= 5) { const [cx, cy] = best, n = round ? 5 : 7; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const px = clamp(cx + i * step, -g.w / 2, g.w / 2), py = clamp(cy + j * step, 0, g.h), q = spot(id, px, py), d = Math.hypot(q[0] + r.left - x, q[1] + r.top - y); if (d < near) { near = d; best = [px, py]; } } }
      return { id, at: best };
    },
    /** แค่หน้าตาเปลี่ยน */
    relook() { look(); wake(1); },
    replace() { cloth.place(); look(); wake(240); },
    /** ผ้านิ่งแล้ว (ใช้ในการทดสอบ) */
    idle: () => left <= 0 && !raf,
    moldFailed: (k: MoldSlot) => !!molds[k]?.bad,
    /** ทิศที่จุดบนแพทเทิร์นขยับ 1 ซม. = กี่พิกเซลบนจอ */
    jacobian(id: PartId, p: Pt): [number, number, number, number] { const ix = p[0] > 0 ? -1 : 1, iy = p[1] > S().P.H / 2 ? -1 : 1, z = spot(id, p[0], p[1]), a = spot(id, p[0] + ix, p[1]), b = spot(id, p[0], p[1] + iy); return [(a[0] - z[0]) / ix, (b[0] - z[0]) / iy, (a[1] - z[1]) / ix, (b[1] - z[1]) / iy]; },
    dispose() { dead = true; cancelAnimationFrame(raf); ac.abort(); for (const q of Object.values(molds)) if (q) freeTree(q.group); for (const q of trash) q.dispose(); rd.dispose(); rd.forceContextLoss?.(); },
  };
}
export type BagScene = ReturnType<typeof createBagScene>;
