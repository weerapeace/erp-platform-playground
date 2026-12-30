/** ภาพ 3 มิติของ 5 ทรงใหม่ — ผ้าจาก lib/bag-reverse-cloth-shapes · ทุกชิ้นวาดจากจุดบนแพทเทิร์นจริงผ่าน map3 */
import type { MoldSlot, PieceId } from "@/lib/bag-reverse";
import type { ShapeModel } from "@/lib/bag-reverse-shapes";
import { finishOf } from "@/lib/bag-reverse";
import { NG, NU, NV } from "@/lib/bag-reverse-cloth";
import { createShapeCloth, sB, sF } from "@/lib/bag-reverse-cloth-shapes";
import { metalOf, steel, type Kit, type P3, type Rig, type V3 } from "./rig";

const OFFSET: Record<string, V3> = { TR: [0, 0, 15], F: [0, 0, 10.5], G: [0, 0, 4], ZF: [0, 4, 5.5], ZB: [0, 4, 2.5], LF: [0, 0, 0.5], LG: [0, 0, -3], LZ: [0, 4, -3], LB: [0, 0, -8], B: [0, 0, -12], BN: [0, 0, -15], LP: [0, 2, 4], HD: [0, 6, 0], SP: [0, 1, -18] };
const WALLET: Record<string, V3> = { TR: [0, 0, -9], F: [0, 0, -5], IN: [0, 0, 5], BN: [0, 0, -8] };
const COLS = 110, ZCOLS = 72, EDGE = 200;

export function shapeRig(kit: Kit): Rig {
  const m = kit.m as unknown as ShapeModel, { S, view, parts, map3, mat, colour, grid, sweep, done, tube, patch, off, hasMold, seat, ball } = kit, cloth = createShapeCloth(m, view), { X, N3 } = cloth, zip = m.ring || m.pouch, pack = m.shape === "backpack", box = m.shape === "box";
  const cloths = () => mat({ roughness: 0.8 });
  grid("F", "F", NU, NV, mat()); grid("B", "B", NU, NV, mat(), true); grid("G", "G", COLS, NG + 1, mat(), true); grid("ZF", "ZF", ZCOLS, 4, mat()); grid("ZB", "ZB", ZCOLS, 4, mat()); grid("IN", "IN", NU, NV, cloths());
  grid("LF", "LF", NU, NV, cloths()); grid("LB", "LB", NU, NV, cloths(), true); grid("LG", "LG", COLS, NG + 1, cloths(), true); grid("LZ", "LZ", ZCOLS, 4, cloths()); grid("LZ2", "LZ", ZCOLS, 4, cloths());
  grid("tape", "TR", ZCOLS, 5, mat({ roughness: 0.55 })); grid("teeth", "TR", ZCOLS, 5, mat({ map: kit.tex.teeth, roughness: 0.4, metalness: 0.3 })); grid("slider", "TR", 5, 5, steel(kit)); grid("label", "TR", 13, 13, mat({ map: kit.tex.label, roughness: 0.45 }));
  sweep("pull", "TR", 14, mat()); sweep("strap", "TR", 60, mat()); sweep("SP", "SP", 60, mat()); sweep("SP2", "SP", 60, mat()); sweep("HD", "HD", 50, mat()); sweep("HD2", "HD", 50, mat()); sweep("web1", "TR", 12, mat()); sweep("web2", "TR", 12, mat());
  for (const k of ["ring", "ring2"]) sweep(k, "TR", 24, steel(kit)); for (const k of ["LP", "LP2"]) sweep(k, "LP", 12, mat());
  sweep("eF", "F", EDGE, mat()); sweep("eB", "B", EDGE, mat()); sweep("BN", "BN", EDGE, mat({ roughness: 0.7 })); sweep("BN2", "BN", EDGE, mat({ roughness: 0.7 }));
  parts.tape.renderOrder = 1;

  const smooth = (a: P3[], n = 3) => { for (; n > 0; n--) a = a.map((p, i) => (i && i < a.length - 1 ? p.map((v, d) => (a[i - 1][d] + 2 * v + a[i + 1][d]) / 4) : p)); return a; };
  /** จุดบนแนวซิป: u 0–1 ซ้ายไปขวา · v −1 ชิดหน้า … 1 ชิดหลัง (ครึ่งกว้าง h ซม.) */
  const onZip = (u: number, v: number, h: number, lift: number) => { const a = cloth.arc(), w = m.pouch ? 1.1 : m.stripW() * 2; return cloth.onRing(m.ring ? a.split - u * (a.total - a.low) : -u * (a.total - a.low), 0.5 + (v * h) / w, lift); };
  const node = (id: (i: number, j: number) => number, o = 0) => (i: number, j: number): P3 => { const k = id(i, j) * 3; return [X[k] + N3[k] * o, X[k + 1] + N3[k + 1] * o, X[k + 2] + N3[k + 2] * o]; };
  const loopRing = (p: number[], r: number): P3[] => Array.from({ length: 24 }, (_, i) => { const t = (i / 23) * Math.PI * 2; return [p[0], p[1] + r * 0.9 + Math.cos(t) * r, p[2] + Math.sin(t) * r * 0.92, 1, 0, 0]; });
  function draw() {
    const { hw, hz } = S(), F = finishOf(S());
    done("F", node(sF, m.wallet ? -0.06 : 0));
    if (m.wallet) { const p = m.plate("IN" as "F"); done("IN", (i, j) => { const y = (j / (NV - 1)) * p.h, half = (i / (NU - 1)) * 2 - 1; return map3("IN", half * Math.max(0.5, m.plate("F").wb / 2 - (y < p.r ? p.r - Math.sqrt(Math.max(0, p.r ** 2 - (p.r - y) ** 2)) : 0)), y, -0.04); }); }
    else {
      done("B", node(sB)); done("LF", node(sF, -0.2)); done("LB", node(sB, -0.2));
      const [s0, s1] = cloth.span(), a = cloth.arc();
      for (const [k, o] of [["G", 0], ["LG", -0.2]] as const) done(k, (i, j) => cloth.onRing(a.split + (i / (COLS - 1)) * a.low, j / NG, o)); void s0; void s1;
      if (m.ring) { const half = (lo: number, o: number) => (i: number, j: number) => cloth.onRing(a.split - (i / (ZCOLS - 1)) * (a.total - a.low), lo + (j / 3) * 0.5, o); done("ZF", half(0, 0)); done("ZB", half(0.5, 0)); done("LZ", half(0, -0.2)); done("LZ2", half(0.5, -0.2), "LZ"); }
    }
    patch("label", ...m.labC(), ...m.labSize(), 0.12);
    if (zip) {
      const h = m.pouch ? 0.6 : Math.min(0.65, m.stripW() * 0.8), slim = hw.zip === "z3" ? 0.16 : 0.28;
      done("tape", (i, j) => onZip(i / (ZCOLS - 1), j / 2 - 1, h, 0.05), "TR"); done("teeth", (i, j) => onZip(i / (ZCOLS - 1), j / 2 - 1, slim, 0.1), "TR");
      const L = m.zipLen(), u = clampU(2 / L); done("slider", (i, j) => onZip(u + ((i / 4 - 0.5) * 0.9) / L, j / 2 - 1, 0.38, 0.3), "TR");
      // ตัวดึงพาดจากหัวซิปลงมาด้านหน้า
      const len = hw.pull === "ring" ? 1.6 : 4.6, half = m.pouch ? 0.5 : m.stripW(), top = m.plate("F").h, at = onZip(u, 0, 1, 0.4), x = at[0], pl: P3[] = Array.from({ length: 14 }, (_, i) => { const d = (i / 13) * len; return d < half ? onZip(u, -d / Math.max(0.3, half), half, 0.42) : map3("F", x, Math.max(0.6, top - (m.plate("F").rt ?? 0) * 0.3 - (d - half)), 0.4); });
      tube(parts.pull, smooth(pl), hw.pull === "tab" ? 0.5 : 0.22, hw.pull === "tab" ? 0.09 : 0.22, off("TR")); const q = pl[7], o = off("TR"); ball.position.set(q[0] + o[0], q[1] + o[1], q[2] + o[2]); ball.scale.setScalar(hz.stop / 10); seat("pull", map3("F", x, top - 1.6, 0.3), off("TR"));
    }
    // แนวต่อรอบใบ: พลิก = สันผ้า · พับ/ทาสี = ขอบยื่นเห็นข้างนอก · กุ๊น = ซ่อนข้างใน (กระเป๋าสตางค์เห็นข้างนอก)
    const out = F === "fold" || F === "paint", r = m.wallet ? 0.11 : out ? 0.16 : 0.1, bind = F === "bind", e1 = cloth.edgeLoop(), e2 = m.wallet || m.pouch ? e1 : cloth.edgeLoop(true), mid = m.pouch ? e1.map((p, i) => { const q = cloth.edgeLoop(true)[i]; return p.map((v, d) => (v + q[d]) / 2); }) : e1;
    const face = (l: P3[], z: number) => l.map((p) => { const w = m.wallet ? [0, 0, 1] : [0, 0, z]; return [p[0], p[1], p[2], ...w]; });
    tube(parts.eF, face(mid, 1), m.wallet ? 0.14 : out ? 0.3 : r, r, off("F"), out ? 0.18 : 0); tube(parts.eB, face(e2, -1), out ? 0.3 : r, r, off("B"), out ? -0.18 : 0);
    if (bind) { const wrap = m.wallet ? 0.2 : 0.3, shift = (l: P3[]) => (m.wallet ? l : l.map((p) => [p[0] - (p[3] ?? 0) * 0.85, p[1] - (p[4] ?? 0) * 0.85, p[2] - (p[5] ?? 0) * 0.85, p[3], p[4], p[5]])); tube(parts.BN, shift(mid), wrap, 0.17, off("BN")); tube(parts.BN2, shift(e2), wrap, 0.17, off("BN")); }
    if (m.on("hand") || box) {
      const c = cloth.cords(), w = (id: PieceId) => m.band(id)[1] / 2;
      if (c.HD[0]) tube(parts.HD, c.HD[0], w("HD"), 0.16, off("HD")); if (c.HD[1]) tube(parts.HD2, c.HD[1], w("HD"), 0.16, off("HD"));
      if (pack) { c.SP.forEach((l, i) => tube(parts[i ? "SP2" : "SP"], l, w("SP"), 0.42, off("SP"))); c.SP.forEach((l, i) => { const p = l[l.length - 1], q = l[l.length - 6]; tube(parts[`web${i + 1}`], Array.from({ length: 12 }, (_, n) => { const t = n / 11; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t - 0.1, 0, 0, -1]; }), 1.25, 0.5, off("SP")); }); }
      if (box) {
        const flat = hw.strap === "web" || hw.strap === "fab", half = hz.strapW / 20; tube(parts[hw.strap === "fab" ? "SP" : "strap"], c.strap, flat ? half : Math.min(half, 0.6), flat ? 0.1 : Math.min(half, 0.6), off("SP"));
        const a = cloth.arc(); [a.split, a.split + a.low].forEach((s, i) => { const p = cloth.onRing(s, 0.5, 0.25), q = cloth.onRing(s + (i ? -2.4 : 2.4), 0.5, 0.2), rr = hz.ring / 20; tube(parts[i ? "LP2" : "LP"], Array.from({ length: 12 }, (_, n) => { const t = n / 11; return [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] + 0.7 - q[1]) * t, q[2] + (p[2] - q[2]) * t, p[3], p[4], p[5]]; }), Math.min(1.5, rr * 0.85), 0.14, off("LP")); tube(parts[i ? "ring2" : "ring"], loopRing([p[0], p[1] + 0.3, p[2]], rr), 0.11, 0.11, off("LP")); if (!i) seat("ring", [p[0], p[1] + 0.3 + rr, p[2], -1, 0, 0], off("LP")); });
      }
    }
    seat("lab", map3("F", ...m.labC(), 0.12), off("TR"));
  }
  const clampU = (u: number) => Math.min(0.4, Math.max(0.03, u)), strapOn = () => box && S().hw.strap !== "none" && view.ex < 0.05;
  function vis(): Record<string, boolean> {
    const { hw } = S(), F = finishOf(S()), two = !m.wallet && !m.pouch, hand = m.on("hand"), web = pack && hand, seeBind = m.wallet || m.tote || view.ex > 0.05  /* กุ๊นอยู่ด้านใน ประกอบแล้วมองไม่เห็นจากข้างนอก */, tabs = m.on("loop") && view.ex < 0.05;
    return {
      LZ2: m.shown("LZ"), tape: zip, teeth: zip && hw.zip !== "zi", slider: zip, pull: zip && !hasMold("pull"), ball: zip && hw.pull === "cord" && !hasMold("pull"), label: hw.lab !== "none" && !hasMold("lab"),
      eF: !(m.wallet && F === "bind"), eB: two, BN: F === "bind" && seeBind, BN2: F === "bind" && two && seeBind, HD: m.shown("HD"), HD2: m.shown("HD") && m.tote, SP: pack ? hand : strapOn() && hw.strap === "fab", SP2: web, web1: web, web2: web, strap: strapOn() && hw.strap !== "fab",
      LP: m.on("loop"), LP2: m.on("loop"), ring: tabs && !hasMold("ring"), ring2: tabs,
    };
  }
  function paint() {
    const { hw, col } = S(), F = finishOf(S()), metal = metalOf(kit), body = colour(col.body), dark = body.clone().multiplyScalar(0.72);
    metal("pull", hw.pull === "ring", col.zip, 0.6); metal("strap", hw.strap === "chain", col.strap, 0.6); metal("web1", false, col.strap, 0.7); metal("web2", false, col.strap, 0.7);
    parts.tape.material.color = colour(col.zip); ball.material.color = colour(col.zip); parts.label.material.metalness = hw.lab === "metal" ? 0.8 : 0; parts.BN.material.color = parts.BN2.material.color = colour(col.bind);
    parts.eF.material.color = parts.eB.material.color = F === "paint" ? colour(col.bind) : F === "fold" ? body : dark;
  }
  return {
    cloth, draw, vis, paint, offset: (k) => (m.wallet ? WALLET : OFFSET)[k], body: ["F", "B", "G", "ZF", "ZB", "LP", "LP2", "HD", "HD2", "SP", "SP2"], plain: ["G", "ZF", "ZB", "LP", "LP2", "HD", "HD2", "SP", "SP2"], lining: ["LF", "LB", "LG", "LZ", "LZ2", "IN"], inside: ["LF", "LB", "LG", "LZ", "LZ2"],
    moldOn: (k: MoldSlot) => (k === "lab" ? S().hw.lab !== "none" : k === "pull" ? zip : k === "ring" ? strapOn() : false),
    size: () => { const { P } = S(), f = m.plate("F"); if (m.wallet) { const A = ((1 - view.open) * Math.PI) / 2; return { w: 2 * P.W * Math.max(0.35, Math.cos(A)), h: P.H, d: P.W * Math.sin(A), up: 0, z: (P.W / 2) * Math.sin(A) }; } return { w: Math.max(f.wt, f.wb), h: f.h, d: P.D, up: m.tote && m.on("hand") ? m.X("hl") * 0.36 : pack ? 3 : 0, z: 0 }; },
  };
}
