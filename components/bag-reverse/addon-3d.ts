/**
 * 🔩 อะไหล่ที่วางเองบนกระเป๋า 3 มิติ: ของแข็งวางทั้งชิ้นตามระนาบผิว · ผ้า/หนังแนบไปตามผิวทุกจุด · ของห้อยหันลงตามแรงโน้มถ่วง
 *   รูปทรงมาจาก ./addon-shapes หรือไฟล์ .glb จากคลังโมเดล (addon.mold) · shootAddons = ภาพบนปุ่มของคลัง
 */
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import { signRefs } from "@/components/model-library/shared";
import { addDef, type AddKind } from "@/lib/bag-reverse-addon-kinds";
import { addColour, addMetal, type AddBox, type AddonModel } from "@/lib/bag-reverse-addons";
import { clamp, halfAt, type PartId, type PieceId, type ReverseState } from "@/lib/bag-reverse";
import { poseMatrix, type Frame } from "@/lib/bag-reverse-pose";
import { bendBit, buildAddon, type Bit } from "./addon-shapes";
import type { Kit, V3 } from "./rig";

const RAD = Math.PI / 180, p2 = (p: AddBox) => ({ z: p.z, rx: p.rx, ry: p.ry });   // X Y และหมุน Z อยู่ในตำแหน่งบนชิ้นแล้ว
type Entry = { sig: string; root: Three; bits: { o: Three; bit: Bit }[]; mats: Three[]; model?: Three; ref?: string; soft: boolean; /** แกนตรงจุดติด (หลังเลื่อนแล้ว) */ axes?: Frame; bad?: boolean; at?: (x: number, y: number, z?: number) => V3 };
const paintMat = (w: Three, m: Bit["m"], S: ReverseState, a: Pick<AddBox, "fin" | "col" | "kind">, lin: (c: string) => Three) => {
  if (m === "metal") { const f = addMetal(S, a); w.color = lin(f.hex); w.metalness = f.metal * 0.85; w.roughness = f.rough; w.clearcoat = 0; w.envMapIntensity = 1.25; return; }
  const c = addColour(S, a), plastic = addDef(a.kind).body === "plastic"; w.metalness = 0; w.envMapIntensity = 0.7; w.clearcoat = 0;
  if (m === "body") { w.color = lin(c); w.roughness = plastic ? 0.42 : 0.62; }
  else if (m === "gem") { w.color = lin("#eaf6ff"); w.roughness = 0.02; w.metalness = 0.55; w.envMapIntensity = 2.2; }
  else if (m === "dark") { const n = parseInt(c.slice(1), 16), k = 0.55, x = (v: number) => Math.round(v * k); w.color = lin(addDef(a.kind).body && a.kind !== "toggle" ? `#${((x(n >> 16) << 16) | (x((n >> 8) & 255) << 8) | x(n & 255)).toString(16).padStart(6, "0")}` : a.kind === "toggle" ? "#4a3322" : "#17171a"); w.roughness = 0.6; }
  else { const n = parseInt(c.slice(1), 16), dark = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 < 110; w.color = lin(dark ? "#d9cdb8" : "#5d5146"); w.roughness = 0.8; }
};
const meshOf = (T: Three, b: Bit, material: Three) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(b.pos), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(b.nor), 3)); const o = new T.Mesh(g, material); o.castShadow = o.receiveShadow = true; return o; };
const pinned = (k: AddKind) => addDef(k).fix === "tabs" || !!addDef(k).soft;

export function createAddons(kit: Kit & { m: AddonModel }, changed: () => void) {
  const { T, m, S, scene } = kit, all = new Map<string, Entry>(); let dead = false;
  const drop = (e: Entry) => { scene.remove(e.root); for (const { o } of e.bits) o.geometry.dispose(); for (const w of e.mats) w.dispose(); if (e.model) e.model.traverse((q: Three) => { q.geometry?.dispose?.(); for (const w of q.material ? [q.material].flat() : []) { for (const v of Object.values(w)) if (v && (v as Three).isTexture) (v as Three).dispose(); w.dispose?.(); } }); };
  function make(p: AddBox, sig: string): Entry {
    const f = addDef(p.kind), e: Entry = { sig, root: new T.Group(), bits: [], mats: [], soft: !!f.soft }; scene.add(e.root);
    for (const raw of buildAddon(T, p.kind, p.W, p.H, p.t / 10)) { const bit = bendBit(raw, p.W, { bend: f.soft ? Math.abs(p.bend) : p.bend, side: p.side, tilt: p.tilt, pinned: pinned(p.kind) }), w = new T.MeshPhysicalMaterial({ side: T.DoubleSide, transparent: true }), o = meshOf(T, bit, w); o.frustumCulled = false; o.userData = { id: p.id, m: bit.m }; e.root.add(o); e.bits.push({ o, bit }); e.mats.push(w); }
    if (p.mold) { const ref = (e.ref = p.mold.ref); void signRefs([ref]).then((u) => { if (!u[ref]) throw new Error("no url"); return loadGltfLoader().then((G) => new Promise<Three>((ok, no) => new G.GLTFLoader().load(u[ref], ok, undefined, no))); }).then((g) => {
      if (dead || all.get(p.id) !== e) return; const b = new T.Box3().setFromObject(g.scene), c = b.getCenter(new T.Vector3()), z = b.getSize(new T.Vector3()), k = Math.max(p.W, p.H) / (Math.max(z.x, z.y, z.z) || 1), hold = new T.Group(); g.scene.position.sub(c); g.scene.traverse((o: Three) => { o.userData = { id: p.id }; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      hold.add(g.scene); hold.scale.setScalar(k); hold.position.z = (z.z * k) / 2; e.model = hold; e.root.add(hold); for (const { o } of e.bits) o.visible = false; changed(); }).catch(() => { e.bad = true; changed(); }); }
    return e;
  }
  /** ทิศของผิวตรงจุดติด: ขวา บน (ตามแพทเทิร์น) และออกนอก · lift = ยกพ้นผิวโค้ง */
  function frame(p: AddBox) {
    const d = m.piece(p.on), dir = m.isLin(p.on) && p.on !== "IN" ? -1 : 1, isQ = /^Q/.test(p.on), map = (x: number, y: number, o = 0) => kit.map3(p.on, x, y, isQ ? o : o * dir), wide = (y: number) => (d.plate ? halfAt(d.plate, clamp(y, 0, d.plate.h)) : d.w / 2);
    const c = map(p.cx, p.cy, 0.06), k = clamp(Math.max(p.W, addDef(p.kind).hang ? 1 : p.H) * 0.4, 0.3, 2.4), X = (x: number) => clamp(x, -wide(p.cy), wide(p.cy)), Y = (y: number) => clamp(y, 0, d.h), a = map(X(p.cx - k), p.cy), b = map(X(p.cx + k), p.cy), e = map(p.cx, Y(p.cy - k)), f = map(p.cx, Y(p.cy + k));
    const u1 = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), v1 = norm([f[0] - e[0], f[1] - e[1], f[2] - e[2]]); let n = norm(cross(u1, v1)); const w: V3 = [c[3] * dir, c[4] * dir, c[5] * dir], hand = dot(n, w) < 0 ? -1 : 1; n = [n[0] * hand, n[1] * hand, n[2] * hand]; if (!Number.isFinite(n[0]) || Math.hypot(...n) < 0.5) n = norm(w);
    const r = norm([u1[0] - n[0] * dot(u1, n), u1[1] - n[1] * dot(u1, n), u1[2] - n[2] * dot(u1, n)]), up = norm(cross(n, r)), s = dot(up, v1) < 0 ? -1 : 1, u: V3 = [up[0] * s, up[1] * s, up[2] * s];
    const lift = Math.max(0, ...[a, b, e, f].map((q) => dot([q[0] - c[0], q[1] - c[1], q[2] - c[2]], n))) * (addDef(p.kind).soft ? 0 : 0.8);
    return { c: [c[0], c[1], c[2]] as V3, r, u, n, hand: dot(cross(r, u), n) < 0 ? -1 : 1, lift, map };
  }
  function draw() {
    for (const p of m.addons()) {
      const e = all.get(p.id); if (!e || !e.root.visible) continue; const f = addDef(p.kind), q = frame(p), of = kit.off(p.on), M = e.root.matrix; let rot = p.rot * RAD; e.root.matrixAutoUpdate = false;
      const C = [0, 1, 2].map((i) => q.c[i] + of[i] + q.n[i] * q.lift) as V3, F: Frame = { c: C, r: q.r, u: q.u, n: q.n }, P = p.z || p.rx || p.ry ? poseMatrix(F, p2(p)) : null; e.axes = { ...F, c: [0, 1, 2].map((i) => C[i] + (q.n[i] * (p.z ?? 0)) / 10) as V3 };
      e.at = (x, y, z = 0.15) => { const a = x - p.cx, b = y - p.cy, w = [0, 1, 2].map((i) => C[i] + q.r[i] * a + q.u[i] * b + q.n[i] * z) as V3; return P ? ([0, 1, 2].map((i) => P[i * 4] * w[0] + P[i * 4 + 1] * w[1] + P[i * 4 + 2] * w[2] + P[i * 4 + 3]) as V3) : w; };
      if (f.hang) { const w: V3 = [0, 1, -0.3]; rot += Math.atan2(-dot(w, q.r), dot(w, q.u)); }
      const c = Math.cos(rot), s = Math.sin(rot), h = q.hand, ax = [0, 1, 2].map((i) => h * (q.r[i] * c + q.u[i] * s)), ay = [0, 1, 2].map((i) => -q.r[i] * s + q.u[i] * c);
      if (!e.soft || e.model) { const L = q.lift, X = ax, Y = ay; M.set(X[0], Y[0], q.n[0], q.c[0] + of[0] + q.n[0] * L, X[1], Y[1], q.n[1], q.c[1] + of[1] + q.n[1] * L, X[2], Y[2], q.n[2], q.c[2] + of[2] + q.n[2] * L, 0, 0, 0, 1); }
      else {
        M.identity(); const cr = Math.cos(p.rot * RAD), sr = Math.sin(p.rot * RAD);
        for (const { o, bit } of e.bits) { const V = o.geometry.attributes.position, N = o.geometry.attributes.normal, A = V.array as Float32Array, B = N.array as Float32Array, b = bit.pos, g = bit.nor; let lx = NaN, ly = NaN, w: number[] = [];
          for (let i = 0; i < b.length; i += 3) { const x = b[i] * h, y = b[i + 1]; if (x !== lx || y !== ly) { w = q.map(p.cx + x * cr - y * sr, p.cy + x * sr + y * cr, 0.05); lx = x; ly = y; } const d = m.isLin(p.on) && p.on !== "IN" ? -1 : 1, nx = w[3] * d, ny = w[4] * d, nz = w[5] * d, z = b[i + 2]; A[i] = w[0] + nx * z + of[0]; A[i + 1] = w[1] + ny * z + of[1]; A[i + 2] = w[2] + nz * z + of[2]; const u = g[i], v = g[i + 1], t = g[i + 2]; B[i] = ax[0] * u + ay[0] * v + nx * t; B[i + 1] = ax[1] * u + ay[1] * v + ny * t; B[i + 2] = ax[2] * u + ay[2] * v + nz * t; }
          V.needsUpdate = N.needsUpdate = true; }
      }
      if (P) M.premultiply(new T.Matrix4().set(...P));
      e.root.matrixWorldNeedsUpdate = true;
    }
  }
  return {
    /** สร้าง/เปลี่ยน/ลบให้ตรงกับค่าล่าสุด · show = เห็นไหม · fade = ความทึบ */
    look(show: (p: AddBox) => boolean, fade: (p: AddBox) => number) {
      const live = new Set<string>(); for (const p of m.addons()) { live.add(p.id); const sig = [p.kind, p.W.toFixed(2), p.H.toFixed(2), p.t, p.bend, p.side, p.tilt, p.mold?.ref ?? ""].join("|"); let e = all.get(p.id); if (!e || e.sig !== sig) { const old = e; e = make(p, sig); all.set(p.id, e); if (old) drop(old); }
        const k = fade(p); e.root.visible = show(p); e.bits.forEach(({ o, bit }) => { paintMat(o.material, bit.m, S(), p, kit.colour); o.material.opacity = k; o.material.depthWrite = k === 1; o.castShadow = k === 1; o.renderOrder = k === 1 ? 0 : 2; }); }
      for (const [k, e] of all) if (!live.has(k)) { drop(e); all.delete(k); }
    },
    draw, meshes: (): Three[] => [...all.values()].filter((e) => e.root.visible).map((e) => { for (const { o } of e.bits) if (e.soft) o.geometry.computeBoundingSphere(); return e.root; }),
    spot: (id: PartId, x: number, y: number, z?: number): V3 | null => all.get(id)?.at?.(x, y, z) ?? null, axes: (id: PartId): Frame | null => { const e = all.get(id); return e?.root.visible ? e.axes ?? null : null; }, failed: (id: PartId) => !!all.get(id)?.bad,
    dispose() { dead = true; for (const e of all.values()) drop(e); all.clear(); },
  };
}
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export type AddonHost = PieceId;

/* ── ภาพบนปุ่มของคลัง ── */
const shots = new Map<string, string>();
export const addonShot = (key: string) => shots.get(key);
export const shotKey = (S: ReverseState, kind: AddKind) => `${kind}|${addDef(kind).metal === false ? "" : addMetal(S, {}).hex}|${addDef(kind).body ? addColour(S, { kind }) : ""}`;
/** ถ่ายภาพอะไหล่ทีละนิด ไม่ให้หน้าค้าง · คืนตัวหยุด */
export function shootAddons(T: Three, S: ReverseState, kinds: AddKind[], room: (T: Three) => { scene: Three; free: () => void }, tell: () => void): () => void {
  const jobs = kinds.filter((k) => !shots.has(shotKey(S, k))); if (!jobs.length) return () => undefined; let dead = false; const N = 132, c = document.createElement("canvas"), rd = new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }); rd.setSize(N, N, false); rd.outputEncoding = T.sRGBEncoding; rd.toneMapping = T.ACESFilmicToneMapping; rd.toneMappingExposure = 0.95;
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 0.1, 400), pm = new T.PMREMGenerator(rd), r = room(T), env = pm.fromScene(r.scene, 0.02, 1, 1000), sun = new T.DirectionalLight(0xffffff, 0.9), lin = (h: string) => new T.Color(h).convertSRGBToLinear(); sc.environment = env.texture; r.free(); sun.position.set(-3, 5, 6); sc.add(sun, new T.HemisphereLight(0xffffff, 0xd8d0ca, 0.5));
  const end = () => { env.dispose(); pm.dispose(); rd.dispose(); rd.forceContextLoss?.(); };
  const step = () => {
    if (dead) return; const t0 = performance.now();
    while (jobs.length && performance.now() - t0 < 14) {
      const kind = jobs.shift()!, f = addDef(kind), [w, h, t] = f.size, g = new T.Group(), mats: Three[] = [], long = f.free && w > 90 && kind !== "handle" && kind !== "flatloop" ? (kind === "molle" || kind === "fringe" ? 0.7 : 0.5) : 1;
      for (const b of buildAddon(T, kind, (w * long) / 10, h / 10, t / 10).map((b) => bendBit(b, (w * long) / 10, { bend: 0, side: kind === "chain" || kind === "bead" ? 35 : 0, tilt: kind === "flatloop" ? 0 : f.tilt ?? 0, pinned: pinned(kind) }))) { const m = new T.MeshPhysicalMaterial({ side: T.DoubleSide }); paintMat(m, b.m, S, { kind }, lin); if (b.m === "metal") { m.metalness *= 0.72; m.roughness = Math.max(0.26, m.roughness); } mats.push(m); g.add(meshOf(T, b, m)); }
      g.rotation.set(-0.32, 0.42, f.free && long < 1 ? 0.3 : 0); sc.add(g); g.updateMatrixWorld(true); const box = new T.Box3().setFromObject(g), o = box.getCenter(new T.Vector3()), z = box.getSize(new T.Vector3()), d = (Math.max(z.x, z.y) / 2 / Math.tan(12 * RAD)) * 1.12 + z.z / 2; cam.position.set(o.x, o.y, o.z + d); cam.lookAt(o); rd.render(sc, cam); shots.set(shotKey(S, kind), c.toDataURL("image/png")); sc.remove(g); g.children.forEach((q: Three) => q.geometry.dispose()); mats.forEach((m) => m.dispose());
    }
    tell(); if (jobs.length) setTimeout(step, 16); else { dead = true; end(); }
  };
  setTimeout(step, 30); return () => { if (!dead) { dead = true; end(); } };
}
