/** ชิ้นส่วนซิปในภาพ 3 มิติ: หัว 12 แบบ · หาง 28 แบบ · ปลาย 8 แบบ (รูปทรงล้วน) — ./zipper เป็นคนวางตำแหน่งและแกว่ง */
import type { Three } from "@/lib/three-loader";

export type ZipMats = Record<"tape" | "steel" | "cord" | "soft" | "leather" | "headM" | "dark" | "light", Three>;
type Tag = (o: Three) => Three;
type N3 = [number, number, number];

/** กล่องเครื่องมือวาดของกลุ่มหนึ่ง */
function pen(T: Three, to: Three, tag: Tag) {
  const add = (g: Three, m: Three, x = 0, y = 0, z = 0, r: N3 = [0, 0, 0]) => { const o = tag(new T.Mesh(g, m)); o.position.set(x, y, z); o.rotation.set(...r); to.add(o); return o; };
  const cyl = (a: number, b: number, h: number, m: Three, x = 0, y = 0, z = 0, r: N3 = [0, 0, 0]) => add(new T.CylinderGeometry(a, b, h, 16), m, x, y, z, r), ball = (r: number, m: Three, x = 0, y = 0, z = 0) => add(new T.SphereGeometry(r, 18, 14), m, x, y, z), box = (w: number, h: number, d: number, m: Three, x = 0, y = 0, z = 0, r: N3 = [0, 0, 0]) => add(new T.BoxGeometry(w, h, d), m, x, y, z, r), tor = (R: number, r: number, m: Three, x = 0, y = 0, z = 0, t: N3 = [0, 0, 0], arc = Math.PI * 2) => add(new T.TorusGeometry(R, r, 10, 28, arc), m, x, y, z, t);
  const wire = (p: number[][], r: number, m: Three, shut = true) => add(new T.TubeGeometry(new T.CatmullRomCurve3(p.map((q) => new T.Vector3(q[0], q[1], q[2] ?? 0)), shut, "catmullrom", 0.15), p.length * 8, r, 8, shut), m);
  /** แผ่นหนา t จากเส้นรอบรูป (มีรูได้) */
  const plate = (p: number[][], t: number, m: Three, hole?: number[][]) => { const s = new T.Shape(p.map((q) => new T.Vector2(q[0], q[1]))); if (hole) s.holes.push(new T.Path(hole.map((q) => new T.Vector2(q[0], q[1])))); return add(new T.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), m, 0, 0, -t / 2); };
  const pill = (w: number, h: number, y: number, r = Math.min(w, h) * 0.35, x = 0) => { const o: number[][] = []; for (const [cx, cy, a] of [[w / 2 - r, y - r, 90], [w / 2 - r, y - h + r, 0], [-w / 2 + r, y - h + r, -90], [-w / 2 + r, y - r, -180]]) for (let i = 0; i <= 5; i++) { const t = ((a - i * 18) * Math.PI) / 180; o.push([x + cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } return o; };
  const drop = (w: number, h: number, y: number) => Array.from({ length: 30 }, (_, i) => { const t = (i / 30) * Math.PI * 2; return [Math.sin(t) * w * 0.5 * Math.sin(t / 2) ** 1.1, y - h / 2 + (Math.cos(t) * h) / 2]; });
  return { add, cyl, ball, box, tor, wire, plate, pill, drop };
}
export function clearGroup(g: Three) { for (const o of [...g.children]) { g.remove(o); o.geometry?.dispose?.(); } }

/** หัวซิป: แกน x = แนวซิป (ด้านกว้างอยู่ −x) · y = ออกจากผิว */
export function buildHead(T: Three, g: Three, kind: string, M: ZipMats, tag: Tag) {
  clearGroup(g); const k = pen(T, g, tag), m = M.headM, flat: N3 = [-Math.PI / 2, 0, 0], y2 = [0.3, -0.16];
  if (kind === "box") { for (const y of y2) k.box(1.7, 0.2, 1.3, m, -0.02, y + 0.06); k.box(0.7, 0.3, 0.42, m, 0, 0.5); }
  else if (kind === "drop") for (const y of y2) { const s = k.plate(k.drop(1.35, 1.9, 0.95).map(([x, v]) => [v, x]), 0.14, m); s.rotation.set(...flat); s.position.set(-0.05, y, 0); }
  else { const s = new T.Shape(); s.moveTo(0.75, -0.28); s.quadraticCurveTo(0.8, 0, 0.75, 0.28); s.quadraticCurveTo(0.2, 0.34, -0.35, 0.62); s.quadraticCurveTo(-0.75, 0.68, -0.8, 0.3); s.lineTo(-0.8, -0.3); s.quadraticCurveTo(-0.75, -0.68, -0.35, -0.62); s.quadraticCurveTo(0.2, -0.34, 0.75, -0.28); for (const y of y2) k.add(new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }), m, 0, y, 0, flat); }
  if (kind === "lock") { k.box(0.95, 0.24, 0.46, m, 0.02, 0.56); k.ball(0.13, M.dark, 0.2, 0.7); }
  else if (kind === "pin") { k.tor(0.34, 0.08, m, 0, 0.42, 0, [0, 0, 0], Math.PI); for (const z of [-0.13, 0.13]) k.cyl(0.045, 0.015, 0.5, M.dark, 0.48, 0.45, z, [0, 0, 0.5]); }
  else if (kind === "rail") k.wire([[-0.75, 0.42, 0], [-0.62, 0.86, 0], [0, 0.98, 0], [0.62, 0.86, 0], [0.72, 0.42, 0]], 0.08, m, false);
  else k.tor(0.34, 0.08, m, 0, kind === "box" ? 0.6 : 0.42, 0, [0, 0, 0], Math.PI);
  if (kind === "hole") k.tor(0.26, 0.1, m, -1.05, 0.36, 0, [Math.PI / 2, 0, 0]);
  if (kind === "two") { k.tor(0.34, 0.08, m, 0, -0.2, 0, [Math.PI, 0, 0], Math.PI); k.box(1.9, 0.1, 0.42, m, 1, 0.56, 0, [0, 0, 0.12]); }
  if (kind === "rev") k.box(0.8, 0.06, 0.2, M.dark, 0.1, 0.44);
}

/** หางซิป: จุดแขวน 0,0 · −y คือปลาย · หน่วยเทียบกับขนาดซิป */
export function buildPull(T: Three, g: Three, kind: string, stop: number, M: ZipMats, tag: Tag) {
  clearGroup(g); const k = pen(T, g, tag), S = M.steel, cords = (len: number) => { for (const x of [-0.12, 0.12]) k.cyl(0.1, 0.1, len, M.cord, x, -0.2 - len / 2); }, seam = (xs: number[], y: number, h: number) => { for (const x of xs) k.box(0.03, h, 0.21, M.light, x, y); };
  k.tor(0.2, 0.06, S, 0, -0.15, 0, [0, Math.PI / 2, 0]);
  switch (kind) {
    case "bar": k.plate(k.pill(0.62, 2.5, -0.28), 0.12, S); break;
    case "barhole": k.plate(k.pill(0.85, 2.8, -0.28), 0.12, S, k.pill(0.32, 1.3, -1.35)); break;
    case "plate": k.plate(k.pill(1.4, 2.1, -0.3, 0.2), 0.12, S); for (const [y, w] of [[-1.05, 0.8], [-1.35, 0.8], [-1.65, 0.5]]) k.box(w, 0.08, 0.2, M.dark, 0, y); break;
    case "ring": k.tor(0.7, 0.1, S, 0, -1.02); break;
    case "dropring": k.wire(k.drop(1.5, 2.3, -0.25), 0.1, S); break;
    case "square": k.wire([[-0.6, -0.35], [0, -0.35], [0.6, -0.35], [0.6, -1.2], [0.6, -2], [0, -2], [-0.6, -2], [-0.6, -1.2]], 0.1, S); break;
    case "tri": k.wire([[0, -0.3], [0.4, -1.2], [0.78, -2.05], [0, -2.1], [-0.78, -2.05], [-0.4, -1.2]], 0.1, S); break;
    case "drop": { const d = k.add(new T.LatheGeometry(Array.from({ length: 15 }, (_, i) => { const t = (i / 14) * Math.PI; return new T.Vector2(Math.sin(t) * 0.42 * Math.sin(t / 2) ** 1.2, 1.1 * Math.cos(t)); }), 22), S, 0, -1.4); d.scale.z = 0.7; break; }
    case "chain": for (let i = 0; i < 5; i++) { const o = k.tor(0.26, 0.075, S, 0, -0.5 - i * 0.52, 0, [0, i % 2 ? Math.PI / 2 : 0, 0]); o.scale.y = 1.35; } break;
    case "bead": for (let i = 0; i < 9; i++) k.ball(0.17, S, 0, -0.45 - i * 0.32); break;
    case "heart": k.plate(Array.from({ length: 40 }, (_, i) => { const t = (i / 40) * Math.PI * 2; return [0.062 * 16 * Math.sin(t) ** 3 * 0.95, -1.25 + 0.062 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; }), 0.2, S); break;
    case "star": k.plate(Array.from({ length: 10 }, (_, i) => { const t = (i / 10) * Math.PI * 2, r = i % 2 ? 0.42 : 0.98; return [Math.sin(t) * r, -1.25 + Math.cos(t) * r]; }), 0.16, S); break;
    case "flower": for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2, o = k.ball(0.38, M.soft, Math.sin(t) * 0.5, -1.2 + Math.cos(t) * 0.5); o.scale.z = 0.4; } k.ball(0.26, S, 0, -1.2, 0.05); break;
    case "ltab": k.plate(k.pill(0.95, 3.6, -0.3), 0.16, M.leather); seam([-0.34, 0.34], -2.1, 3); break;
    case "lpoint": k.plate([[-0.48, -0.3], [0.48, -0.3], [0.48, -3.1], [0, -4], [-0.48, -3.1]], 0.16, M.leather); seam([-0.33, 0.33], -1.75, 2.6); break;
    case "lloop": k.plate([[-0.24, -0.2], [0.24, -0.2], [0.55, -3.3], [-0.55, -3.3]], 0.2, M.leather); k.cyl(0.14, 0.14, 0.34, S, 0, -1, 0, [Math.PI / 2, 0, 0]); break;
    case "tab": k.plate(k.pill(0.95, 3.8, -0.3), 0.12, M.soft); seam([-0.34, 0.34], -2.2, 3.3); break;
    case "tape": k.plate([[-0.42, -0.25], [0.42, -0.25], [0.42, -3.4], [-0.42, -3.4]], 0.08, M.cord); for (let i = 0; i < 10; i++) k.box(0.84, 0.05, 0.13, M.soft, 0, -0.5 - i * 0.3); break;
    case "tassel": case "thread": { const m = kind === "tassel" ? M.leather : M.cord, n = kind === "tassel" ? 11 : 22, w = kind === "tassel" ? 0.13 : 0.07; if (kind === "tassel") k.cyl(0.24, 0.28, 0.7, m, 0, -0.65); else { k.ball(0.3, m, 0, -0.55); k.cyl(0.24, 0.24, 0.18, S, 0, -0.88); } for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, q = k.box(w, 2.6, 0.05, m, Math.cos(a) * 0.23, -2.2, Math.sin(a) * 0.23); q.rotation.set(Math.sin(a) * -0.07, -a + Math.PI / 2, Math.cos(a) * 0.07); } break; }
    case "pom": { k.ball(0.8, M.soft, 0, -1.25); for (let i = 0; i < 170; i++) { const y = 1 - (2 * (i + 0.5)) / 170, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), o = k.add(new T.SphereGeometry(0.13, 6, 5), M.soft, d.x * 0.84, -1.25 + d.y * 0.84, d.z * 0.84); o.scale.y = 1.5 + ((i * 7) % 5) * 0.12; o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d); } break; }
    case "knot": cords(1.4); for (const a of [0, 1.05, 2.1]) k.tor(0.24, 0.13, M.cord, 0, -1.75, 0, [a, 0.6, a * 0.5]); for (const x of [-0.14, 0.14]) k.cyl(0.1, 0.1, 1.3, M.cord, x, -2.55, 0, [0, 0, x]); break;
    case "para": for (let i = 0; i < 16; i++) for (const q of [-1, 1]) { const o = k.ball(0.23, i % 2 === (q > 0 ? 0 : 1) ? M.cord : M.soft, q * 0.2, -0.45 - i * 0.2, 0); o.scale.set(1.15, 0.75, 0.8); o.rotation.z = q * 0.6; } break;
    case "rubber": k.plate(k.pill(0.8, 3, -0.3, 0.38), 0.24, M.dark); for (let i = 0; i < 5; i++) k.box(0.5, 0.1, 0.36, M.dark, 0, -1.4 - i * 0.32); break;
    case "hard": k.plate(k.pill(0.95, 2.6, -0.3, 0.15), 0.3, M.soft, k.pill(0.4, 0.5, -0.5)); k.box(0.55, 1.1, 0.42, M.dark, 0, -1.95); break;
    case "wood": cords(0.7); for (const [y, r] of [[-1.15, 0.36], [-1.85, 0.46], [-2.55, 0.36]]) k.ball(r, M.light, 0, y); k.ball(0.12, M.cord, 0, -3); break;
    default: cords(3.4); if (kind === "ball") k.ball(0.42, S, 0, -2.6); else { const r = stop / 20, b = k.cyl(r * 0.8, r * 0.8, r * 2.2, M.soft, 0, -2.1); b.scale.z = 0.75; } k.cyl(0.13, 0.22, 0.8, M.cord, 0, -3.7);
  }
}
/** ปลายซิป: แกน x = ชี้ออกนอกซิป (0 = ขอบปลาย) · y = ออกจากผิว · หน่วยเป็นซม. · w = กว้างผ้าซิป */
export function buildEnd(T: Three, g: Three, kind: string, w: number, M: ZipMats, tag: Tag) {
  clearGroup(g); const k = pen(T, g, tag), line = (x: number, l = w * 0.9) => { for (let z = -l / 2; z < l / 2; z += 0.28) k.box(0.05, 0.03, 0.18, M.light, x, 0.2, z + 0.1); };
  if (kind === "clip") { k.box(0.55, 0.3, w * 0.62, M.steel, -0.2, 0.06); k.box(0.12, 0.36, w * 0.62, M.steel, 0.1, 0.06); }
  else if (kind === "leather" || kind === "cloth") { k.box(1.5, 0.34, w + 0.12, kind === "leather" ? M.leather : M.soft, -0.45, 0.03); line(-1.02); if (kind === "cloth") line(-0.9); }
  else if (kind === "tab" || kind === "dring") { k.box(kind === "tab" ? 3.2 : 2.5, 0.32, w * 0.95, M.leather, kind === "tab" ? 0.55 : 0.2, 0.03); line(-0.85); line(kind === "tab" ? 1.95 : 1.25); if (kind === "dring") { k.tor(w * 0.48, 0.11, M.steel, 1.4, 0.05, 0, [Math.PI / 2, 0, -Math.PI / 2], Math.PI); k.cyl(0.11, 0.11, w * 0.96, M.steel, 1.4, 0.05, 0, [Math.PI / 2, 0, 0]); } }
  else if (kind === "hang") { k.box(4.2, 0.1, w * 0.9, M.tape, 2.1, 0); k.box(4, 0.14, 0.26, M.steel, 1.95, 0.04); k.box(1.3, 0.36, w, M.leather, 4.5, 0); line(3.98); }
}
