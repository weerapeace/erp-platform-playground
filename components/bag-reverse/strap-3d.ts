/**
 * 🎗️ หน้าตาของสายและหูในภาพ 3 มิติ: ลายทอ/หนังบนแถบ · ห่วงโซ่ทีละห่วง · หัวเข็มขัด ตัวเลื่อน ตะขอ แผ่นรองไหล่ · เส้นด้ายและขอบทาสีของสายที่เย็บเอง
 *   ผู้เรียก (./rig-flap · ./rig-shapes) ส่งแนวสายมา ไฟล์นี้ไม่รู้จักทรงกระเป๋า · ข้อมูลแบบอยู่ที่ lib/bag-reverse-library
 */
import type { Three } from "@/lib/three-loader";
import type { PartId } from "@/lib/bag-reverse";
import { MAKES, lum, type Strap } from "@/lib/bag-reverse-library";
import { metalHex } from "@/lib/bag-reverse-look";
import type { Kit, P3, V3 } from "./rig";

const hex = (c: string, k: number) => { const n = parseInt(c.slice(1), 16), f = (v: number) => Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
/** ลายบนสาย 1 ช่วง (กว้าง = เต็มหน้าสาย · ต่อกันได้ตามยาว) */
export function paintStrap(g: CanvasRenderingContext2D, W: number, pat: string, c: string) {
  const dark = lum(c) < 0.5, hi = hex(c, dark ? 1.28 : 1.12), lo = hex(c, 0.72), line = (x0: number, y0: number, x1: number, y1: number, s: string, w: number) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }, box = (x: number, y: number, w: number, h: number, s: string) => { g.fillStyle = s; g.fillRect(x, y, w, h); }, ribs = (xs: number[], w: number, s = hi) => { for (const x of xs) box(x * W, 0, w * W, W, s); };
  g.setLineDash([]); box(0, 0, W, W, c);
  if (["rib2", "rib3", "weave", "cotton", "check", "tri", "herring", "tribal", "glow", "elas", "net"].includes(pat)) for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) if ((i + j) % 2) box((i * W) / 32, (j * W) / 32, W / 32, W / 32, "rgba(0,0,0,.09)");
  if (pat === "rib2") { ribs([0.22, 0.62], 0.16); ribs([0.2, 0.6], 0.02, lo); } if (pat === "rib3") { ribs([0.14, 0.44, 0.74], 0.12); ribs([0.12, 0.42, 0.72], 0.02, lo); }
  if (pat === "cotton") for (let i = 0; i < 8; i++) line(0, ((i + 0.5) * W) / 8, W, ((i + 0.5) * W) / 8, "rgba(0,0,0,.10)", W / 28);
  if (pat === "check") for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) box((i * W) / 4, (j * W) / 4, W / 4, W / 4, "#1f2937");
  if (pat === "tri") { ribs([0.3], 0.14, "#ef4444"); ribs([0.44], 0.12, "#f8fafc"); ribs([0.56], 0.14, "#2563eb"); }
  if (pat === "herring") for (let k = -1; k < 5; k++) for (let q = 0; q < 4; q++) line((q * W) / 4, (k * W) / 4 + (q % 2 ? W / 4 : 0), ((q + 1) * W) / 4, (k * W) / 4 + (q % 2 ? 0 : W / 4), hi, W / 22);
  if (pat === "tribal") { const dia = (x: number, y: number, r: number, s: string) => { g.fillStyle = s; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.fill(); }; for (const y of [0.25, 0.75]) { dia(W / 2, y * W, W * 0.24, "#fbbf24"); dia(W / 2, y * W, W * 0.13, "#1f2937"); dia(W * 0.08, y * W, W * 0.1, "#f8fafc"); dia(W * 0.92, y * W, W * 0.1, "#f8fafc"); } }
  if (pat === "glow") ribs([0.36], 0.28, "#e8eef4"); if (pat === "elas") for (let i = 0; i < 8; i++) { g.strokeStyle = hi; g.lineWidth = W / 22; g.beginPath(); for (let x = 0; x <= 16; x++) g.lineTo((x * W) / 16, ((i + 0.5) * W) / 8 + Math.sin((x / 16) * Math.PI) * W * 0.05); g.stroke(); }
  if (pat === "net") for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { g.fillStyle = lo; g.beginPath(); g.arc(((i + (j % 2) / 2) * W) / 8, (j * W) / 8, W / 26, 0, 7); g.fill(); }
  if (["leather", "stitch", "braid", "basket"].includes(pat)) for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.07)"; g.fillRect((i * 97.3) % W, (i * 53.7) % W, W / 30, W / 50); }
  if (pat === "stitch") { g.setLineDash([W / 9, W / 14]); for (const x of [0.12, 0.88]) line(x * W, 0, x * W, W, dark ? "#f3e3c3" : "#4b3a2c", W / 26); g.setLineDash([]); }
  if (pat === "braid" || pat === "cobra") for (let k = -1; k < 4; k++) for (const q of [0, 1]) { const y = (k * W) / 3 + (q * W) / 6; g.lineCap = "round"; line(q ? W * 0.9 : W * 0.1, y, W / 2 + (q ? -W * 0.08 : W * 0.08), y + W / 3.2, lo, W / 3.6); line(q ? W * 0.9 : W * 0.1, y, W / 2 + (q ? -W * 0.08 : W * 0.08), y + W / 3.2, q ? c : hi, W / 5); g.lineCap = "butt"; }
  if (pat === "basket") for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = (i * W) / 4, y = (j * W) / 4, a = (i + j) % 2; box(x, y, W / 4, W / 4, a ? hi : c); if (a) { box(x, y, W / 4, W / 40, lo); box(x, y + W / 4 - W / 40, W / 4, W / 40, lo); } else { box(x, y, W / 40, W / 4, lo); box(x + W / 4 - W / 40, y, W / 40, W / 4, lo); } }
  if (pat === "twill" || pat === "twist") { const n = pat === "twist" ? 3 : 8; for (let k = -n; k < 2 * n; k++) { line((k * W) / n, 0, (k * W) / n + W, W, lo, W / n / 6); line((k * W) / n + W / n / 2, 0, (k * W) / n + W / n / 2 + W, W, hi, W / n / 5); } }
}
/** ห่วงโซ่ 1 ห่วง: [ยาว, กว้าง, ลวด, ระยะต่อห่วง] เทียบกับความกว้างสาย · alt = สลับตั้งนอน */
const LINK: Record<string, [number, number, number, number, boolean]> = { round: [1.15, 0.92, 0.1, 0.82, true], flat: [1.25, 0.95, 0.14, 0.62, false], long: [2.5, 0.85, 0.1, 2.15, true], box: [0.72, 0.72, 0, 0.8, true], big: [1.5, 1, 0.16, 1.12, true], bead: [1, 1, 0, 1.04, false] };
const CAP = 420, STEP = 0.5, STCAP = 700;

export type StrapUse3 = { look: Strap | null; /** กว้าง (ซม.) */ w: number; /** วิธีทำของสายที่เย็บเอง */ mk?: string; col: string; bind: string };
export function createStrap(kit: Kit, id: PartId) {
  const { T, S, colour } = kit, root = new T.Group(), keep = kit.keep; kit.scene.add(root); root.visible = false;
  const std = (o: object) => keep(new T.MeshPhysicalMaterial({ side: T.DoubleSide, transparent: true, ...o })) as Three;
  const M = { link: std({ roughness: 0.25 }), metal: std({ metalness: 0.85, roughness: 0.28, envMapIntensity: 1.8 }), thread: std({ roughness: 0.6 }), edge: std({ roughness: 0.3, clearcoat: 0.5 }), pad: std({ roughness: 0.85 }) };
  const c = document.createElement("canvas"); c.width = c.height = 128; const tex = keep(new T.CanvasTexture(c)) as Three; tex.encoding = T.sRGBEncoding; tex.anisotropy = 8; tex.wrapS = tex.wrapT = T.RepeatWrapping;
  const tag = (o: Three) => { o.userData = { id }; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; root.add(o); return o; };
  let links: Three = null, key = "", gear: Three[] = [], drawn = "";
  const stitch = tag(new T.InstancedMesh(keep(new T.CylinderGeometry(0.035, 0.035, 0.32, 6)), M.thread, STCAP)); stitch.raycast = () => {};
  const EN = 90, edgeG = keep(new T.BufferGeometry()) as Three, ix: number[] = []; edgeG.setAttribute("position", new T.BufferAttribute(new Float32Array(EN * 7 * 2 * 3), 3)); for (const s of [0, EN * 7]) for (let j = 0; j < EN - 1; j++) for (let i = 0; i < 6; i++) { const a = s + j * 7 + i; ix.push(a, a + 1, a + 7, a + 1, a + 8, a + 7); } edgeG.setIndex(ix); const edge = tag(new T.Mesh(edgeG, M.edge));
  /** เส้นปิด/เปิดเป็นลวดกลม */
  const wire = (p: number[][], r: number, m: Three, shut = true) => { const o = tag(new T.Mesh(keep(new T.TubeGeometry(new T.CatmullRomCurve3(p.map((q) => new T.Vector3(...q)), shut, "catmullrom", 0.12), p.length * 4, r, 8, shut)), m)); o.matrixAutoUpdate = false; return o; };
  function build(p: Strap | null, w: number) {
    if (links) { root.remove(links); links.geometry.dispose(); links = null; } for (const g of gear) { root.remove(g); g.geometry.dispose(); } gear = []; if (!p) return;
    if (p.links) {
      const [l, b, r] = LINK[p.links]; let g: Three;
      if (p.links === "bead") g = new T.SphereGeometry(w / 2, 20, 14); else if (p.links === "box") g = new T.BoxGeometry(l * w, w * 0.5, b * w);
      else { const n = 28, a = (l * w) / 2 - r * w, h = (b * w) / 2 - r * w, e = p.links === "long" ? 0.45 : 0.8; g = new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t); return new T.Vector3(Math.sign(x) * Math.abs(x) ** e * a, 0, Math.sign(z) * Math.abs(z) ** e * h); }), true), 32, r * w, 7, true); if (p.links === "flat") g.scale(1, 0.6, 1); }
      links = tag(new T.InstancedMesh(keep(g), M.link, CAP));
    }
    const a = w / 2, rect = (l: number, h: number) => [[-l, 0, -h], [0, 0, -h], [l, 0, -h], [l, 0, 0], [l, 0, h], [0, 0, h], [-l, 0, h], [-l, 0, 0]], put = (o: Three, at: number, flip = false) => { o.userData.at = at; o.userData.flip = flip; gear.push(o); };
    if (p.fit?.includes("buckle")) { put(wire(rect(a * 0.95, a + 0.28), 0.13, M.metal), 0.34); put(wire([[-a * 0.95, 0.1, 0], [0, 0.24, 0], [a * 1.05, 0.14, 0]], 0.09, M.metal, false), 0.34); put(wire(rect(0.16, a + 0.12).map(([x, y, z]) => [x + a * 2.1, y + 0.04, z]), 0.12, M.metal), 0.34); }
    if (p.fit?.includes("slider")) { put(wire(rect(1.05, a + 0.25), 0.14, M.metal), 0.24); put(wire([[0, 0.12, -a - 0.2], [0, 0.16, 0], [0, 0.12, a + 0.2]], 0.13, M.metal, false), 0.24); }
    if (p.fit?.includes("hooks")) for (const [at, flip] of [[0, true], [1, false]] as const) { put(wire(rect(0.32, a + 0.14), 0.12, M.metal), at, flip); put(wire([[0.35, 0, 0], [0.95, 0, 0]], 0.2, M.metal, false), at, flip); put(wire([[0.9, 0, 0], [1.2, 0, 0.42], [1.9, 0, 0.5], [2.35, 0, 0.1], [2.1, 0, -0.42], [1.4, 0, -0.44]], 0.13, M.metal, false), at, flip); }
  }
  const aX = new T.Vector3(), aY = new T.Vector3(), aZ = new T.Vector3(), mx = new T.Matrix4(), rot = new T.Matrix4(), lay = new T.Matrix4();
  /** จุดบนแนวที่ระยะ d พร้อมทิศตามแนว (aX) ออกจากหน้า (aY) ขวาง (aZ) */
  let run: P3[] = [], sum: number[] = []; const LEN = () => sum[sum.length - 1] ?? 0;
  function at(d: number): V3 {
    let i = 1; const e = Math.min(LEN(), Math.max(0, d)); let lo = 1, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < e) lo = m + 1; else hi = m; } i = lo;
    const p = run[i - 1], q = run[i], f = (e - sum[i - 1]) / (sum[i] - sum[i - 1] || 1), k = (n: number) => (p[n] ?? 0) + ((q[n] ?? 0) - (p[n] ?? 0)) * f; aX.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); aY.set(k(3), k(4), p[5] === undefined ? 1 : k(5)); aY.addScaledVector(aX, -aY.dot(aX)); if (aY.lengthSq() < 1e-4) aY.set(-aX.y, aX.x, 0.01).addScaledVector(aX, 0); aY.normalize(); aZ.crossVectors(aX, aY); return [k(0), k(1), k(2)];
  }
  const cut = (a: number, b: number, n = 40): P3[] => Array.from({ length: n }, (_, i) => { const p = at(LEN() * (a + ((b - a) * i) / (n - 1))); return [...p, aY.x, aY.y, aY.z]; });
  return {
    root, tex,
    /** แนวของแถบที่ผู้เรียกต้องวาด (null = มีแต่โซ่) · a ครึ่งกว้าง · b ครึ่งหนา · pad = แผ่นรองไหล่ */
    draw(pts: P3[], u: StrapUse3, of: V3): { pts: P3[]; a: number; b: number; pad: P3[] | null } | null {
      root.visible = true; root.position.set(...of); const p = u.look, w = u.w, k = `${p?.name[1]}|${w}`; if (k !== key) { key = k; build(p, w); }
      run = pts; sum = [0]; for (let i = 1; i < pts.length; i++) sum.push(sum[i - 1] + (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]) || 1e-5)); const L = LEN(), half = p?.fit?.includes("half"), core = p?.fit?.includes("core"), wrap = p?.fit?.includes("wrap");
      if (links && p?.links) { const [, , , step, alt] = LINK[p.links], gap = Math.max(step * w, L / CAP), num = Math.min(CAP, Math.floor(L / gap)); let n = 0; for (let i = 0; i < num; i++) { const d = (i + 0.5) * (L / num); if (half && d > L * 0.29 && d < L * 0.71) continue; const q = at(d); mx.makeBasis(aX, aY, aZ).setPosition(...q); if (alt && i % 2) mx.multiply(rot.makeRotationX(Math.PI / 2)); else if (p.links === "flat") mx.multiply(rot.makeRotationX(0.45)); links.setMatrixAt(n++, mx); } links.count = n; links.instanceMatrix.needsUpdate = true; }
      for (const g of gear) { const q = at(L * g.userData.at); mx.makeBasis(aX, aY, aZ).setPosition(...q); if (g.userData.flip) mx.multiply(rot.makeRotationY(Math.PI)); g.matrix.copy(mx).multiply(lay.makeTranslation(0, g.userData.at > 0 && g.userData.at < 1 ? 0.12 : 0, 0)); g.matrixWorldNeedsUpdate = true; }
      // สายเย็บเอง: ด้ายสองริม · ขอบทาสีหรือกุ๊น
      const m = u.mk && !p ? MAKES[u.mk] : null, sewn = !!m && u.mk !== "raw", rim = !!m && (m.seam === "paint" || m.seam === "bind") && u.mk !== "raw", th = m?.round ? w / 2 : m?.thick ?? 0.1; let n = 0;
      if (sewn) { const rows = m!.round ? [0] : u.mk === "webtop" ? [-w * 0.27, w * 0.27] : [-w / 2 + (rim ? 0.32 : 0.22), w / 2 - (rim ? 0.32 : 0.22)], gap = Math.max(STEP, (L * rows.length) / STCAP); for (const r of rows) for (let d = gap / 2; d < L && n < STCAP; d += gap) { const q = at(d), y = m!.round ? 0 : th * Math.sqrt(Math.max(0, 1 - (2 * r / w) ** 2)) + 0.025; mx.makeBasis(aY, aX, aZ.clone().negate()).setPosition(q[0] + aZ.x * (m!.round ? th : r) + aY.x * y, q[1] + aZ.y * (m!.round ? th : r) + aY.y * y, q[2] + aZ.z * (m!.round ? th : r) + aY.z * y); stitch.setMatrixAt(n++, mx); } } stitch.count = Math.max(1, n); stitch.visible = n > 0; stitch.instanceMatrix.needsUpdate = true;
      edge.visible = rim; if (rim) { const a = edgeG.attributes.position, r = m!.seam === "bind" ? 0.24 : 0.07, h = m!.round ? 0.1 : th * 0.7; let v = 0; for (const s of [-1, 1]) for (let j = 0; j < EN; j++) { const q = at((L * j) / (EN - 1)), o = m!.round ? (s < 0 ? th + 0.12 : -99) : s * (w / 2 - r * 0.4); for (let i = 0; i < 7; i++) { const t = (i / 6) * Math.PI * 2, z = o === -99 ? th + 0.12 : o + Math.cos(t) * r, y = Math.sin(t) * h; a.setXYZ(v++, q[0] + aZ.x * z + aY.x * y, q[1] + aZ.y * z + aY.y * y, q[2] + aZ.z * z + aY.z * y); } } a.needsUpdate = true; edgeG.computeVertexNormals(); }
      const pad = p?.fit?.includes("pad") ? cut(0.36, 0.64) : null; if (!p) return { pts, a: w / 2, b: m ? th : 0.1, pad: null };
      if (core) { const s = cut(0, 1, 110); return { pts: s.map((q, i) => { const y = Math.sin((i / 109) * (L / (LINK.round[3] * w)) * Math.PI) * 0.12 * w; return [q[0] + q[3] * y, q[1] + q[4] * y, q[2] + q[5] * y, q[3], q[4], q[5]]; }), a: w * 0.24, b: 0.09, pad: null }; }
      if (half) return { pts: cut(0.28, 0.72), a: w * 0.8, b: 0.12, pad: null }; if (wrap) return { pts, a: w * 0.36, b: w * 0.36, pad: null }; if (p.links) return null;
      return { pts, a: w / 2, b: p.base === "cord" ? w / 2 : p.leather ? 0.14 : p.clear ? 0.12 : 0.08, pad };
    },
    /** สีและลาย · band = วัสดุของแถบที่ผู้เรียกวาด */
    paint(fade: number, u: StrapUse3, band: Three | null, pad: Three | null) {
      const p = u.look, keepMetal = !!p?.metal && !!p.fit; M.link.color = colour(keepMetal ? metalHex(S()) : u.col); M.link.metalness = p?.metal ? 0.85 : 0; M.link.roughness = p?.metal ? 0.28 : 0.16; M.link.envMapIntensity = p?.metal ? 1.8 : 1.1; M.link.clearcoat = p?.metal ? 0 : 0.7; M.metal.color = colour(metalHex(S())); M.thread.color = colour(lum(u.col) < 0.5 ? "#f3e3c3" : "#4b3a2c"); M.edge.color = colour(u.bind);
      for (const m of Object.values(M)) { m.opacity = fade; m.depthWrite = fade === 1; m.needsUpdate = true; }
      if (band && p) { const pat = p.fit?.includes("wrap") ? "twist" : p.pat ?? (p.fit ? "leather" : ""), k = `${pat}|${u.col}`; if (k !== drawn) { drawn = k; paintStrap(c.getContext("2d")!, 128, pat, u.col); tex.needsUpdate = true; } band.map = tex; band.color = new T.Color(1, 1, 1); band.metalness = 0; band.roughness = p.clear && !p.pat ? 0.15 : p.leather ? 0.5 : 0.8; band.clearcoat = p.clear && !p.pat ? 0.8 : p.leather ? 0.25 : 0; if (p.clear) band.opacity = fade * (p.pat ? 0.8 : 0.6); band.needsUpdate = true; }
      if (pad) { pad.color = colour(u.col).multiplyScalar(0.8); pad.roughness = 0.9; }
    },
    hide() { root.visible = false; },
  };
}
export type Strap3 = ReturnType<typeof createStrap>;
/** วางลายให้เต็มหน้าสายพอดี: ท่อ 9 จุดรอบวง · ยาวตามจริง (โซ่มีเส้นกลาง = ลายวนรอบ) */
export function strapUv(o: Three, len: number, w: number, round: boolean) {
  const n = o.userData.n as number, sig = `${n}|${Math.round(len)}|${w}|${round}`; if (o.userData.uvSig === sig) return; o.userData.uvSig = sig; const uv = o.geometry.attributes.uv; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < 9; i++) uv.setXY(k++, round ? i / 8 : (1 - Math.cos((i / 8) * Math.PI * 2)) / 2, ((j / (n - 1)) * len) / Math.max(0.3, round ? w * Math.PI : w)); uv.needsUpdate = true;
}
