/** ภาพ 3 มิติของทุกทรงที่ไม่ใช่ซองฝาปิด — ผ้าจาก lib/bag-reverse-cloth-shapes · ทุกชิ้นวาดจากจุดบนแพทเทิร์นจริงผ่าน map3 */
import type { MoldSlot, PieceId } from "@/lib/bag-reverse";
import type { ShapeModel } from "@/lib/bag-reverse-shapes";
import { finishOf } from "@/lib/bag-reverse";
import { NG, NU, NV } from "@/lib/bag-reverse-cloth";
import { createShapeCloth, sB, sF } from "@/lib/bag-reverse-cloth-shapes";
import { metalOf, steel, type Kit, type P3, type Rig, type V3 } from "./rig";
import type { ZipPath } from "./zipper";
import { MAKES, strapLook } from "@/lib/bag-reverse-library";
import { createStrap, strapUv, type Strap3, type StrapUse3 } from "./strap-3d";
import { colourFor } from "@/lib/bag-reverse-look";

const OFFSET: Record<string, V3> = { TR: [0, 0, 15], F: [0, 0, 10.5], G: [0, 0, 4], ZF: [0, 4, 5.5], ZB: [0, 4, 2.5], LF: [0, 0, 0.5], LG: [0, 0, -3], LZ: [0, 4, -3], LB: [0, 0, -8], B: [0, 0, -12], BN: [0, 0, -15], LP: [0, 2, 4], HD: [0, 6, 0], SP: [0, 1, -18] };
const WALLET: Record<string, V3> = { TR: [0, 0, -9], F: [0, 0, -5], IN: [0, 0, 5], BN: [0, 0, -8] };
const TUB: Record<string, V3> = { ...OFFSET, G: [0, -9, 0], LG: [0, -5, 0] };
const BARREL: Record<string, V3> = { ...OFFSET, G: [-10, 0, 0], G2: [10, 0, 0], LG: [-5.5, 0, 0], LG2: [5.5, 0, 0], LF: [0, 0, 2.5], LB: [0, 0, -3], LP: [0, 5, 0], HD: [0, 7, 0], SP: [0, 3, -18] };
const COLS = 110, ZCOLS = 72, EDGE = 200;

export function shapeRig(kit: Kit): Rig {
  const m = kit.m as unknown as ShapeModel, { S, view, parts, map3, mat, colour, grid, sweep, done, tube, patch, off, hasMold, seat } = kit, cloth = createShapeCloth(m, view), { X, N3, Dp } = cloth, zip = m.ring || m.zipTop, pack = m.shape === "backpack", box = m.sling;
  const cloths = () => mat({ roughness: 0.8 });
  grid("F", "F", NU, NV, mat()); grid("B", "B", NU, NV, mat(), true); grid("G", "G", COLS, NG + 1, mat(), true); grid("ZF", "ZF", ZCOLS, 4, mat()); grid("ZB", "ZB", ZCOLS, 4, mat()); grid("IN", "IN", NU, NV, cloths());
  grid("LF", "LF", NU, NV, cloths()); grid("LB", "LB", NU, NV, cloths(), true); grid("LG", "LG", COLS, NG + 1, cloths(), true); grid("LZ", "LZ", ZCOLS, 4, cloths()); grid("LZ2", "LZ", ZCOLS, 4, cloths());
  if (m.barrel) { grid("G2", "G", COLS, NG + 1, mat(), true); grid("LG2", "LG", COLS, NG + 1, cloths(), true); }
  grid("label", "TR", 13, 13, mat({ map: kit.tex.label, roughness: 0.45 }));
  sweep("strap", "TR", 60, mat()); sweep("SP", "SP", 60, mat()); sweep("SP2", "SP", 60, mat()); sweep("HD", "HD", 50, mat()); sweep("HD2", "HD", 50, mat()); sweep("web1", "TR", 12, mat()); sweep("web2", "TR", 12, mat());
  for (const k of ["ring", "ring2"]) sweep(k, "TR", 24, steel(kit)); for (const k of ["LP", "LP2"]) sweep(k, "LP", 12, mat());
  sweep("eF", "F", EDGE, mat()); sweep("eB", "B", EDGE, mat()); sweep("BN", "BN", EDGE, mat({ roughness: 0.7 })); sweep("BN2", "BN", EDGE, mat({ roughness: 0.7 }));

  /* สายและหูจากคลัง: b0/b1 หูหน้า-หลัง · b2/b3 สายเป้ · strap สายสะพาย — แถบของสายสำเร็จแยกจากชิ้นผ้า (HD SP) */
  const BANDS = ["b0", "b1", "b2", "b3"] as const, of4: PieceId[] = ["HD", "HD", "SP", "SP"]; BANDS.forEach((k, i) => { sweep(k, of4[i], 60, mat()); sweep(`p${k}`, of4[i], 24, mat()); }); sweep("pad", "TR", 24, mat());
  const st3: Record<string, Strap3> = {}; for (const [k, id] of [...BANDS.map((k, i) => [k, of4[i]] as const), ["strap", "TR"] as const]) st3[k] = createStrap(kit, id);
  const bought = () => S().hw.mk === "bought", worn = (k: string): StrapUse3 => { const s = S(), sl = k === "strap", id = k === "b0" || k === "b1" ? "HD" : "SP", sewn = sl ? s.hw.strap === "fab" : !bought(); const look = sewn ? null : strapLook(s.hw, sl ? "strap" : "hand"), full = sl ? s.hz.strapW / 10 : m.band(id as "HD")[1];
    // โซ่และเชือกไม่กว้างตามสายเป้ ใช้ขนาดที่ขายจริง
    return { look, w: look && (look.links || look.base === "cord") ? Math.min(full, (look.w / 10) * 1.4) : full, mk: sewn ? s.hw.mk : undefined, col: sewn ? colourFor(s, id as PieceId) : s.col.strap, bind: s.col.bind }; };
  const live = new Set<string>();
  /** วาดสายหนึ่งเส้น: cloth = ชิ้นผ้า (เย็บเอง) · band = แถบสำเร็จ */
  const strapAt = (k: string, l: P3[] | undefined, piece: string, band: string, pad: string, of: V3, thick: number) => {
    if (!l?.length) return; live.add(k); const u = worn(k), sewn = !u.look && (k !== "strap" || S().hw.strap === "fab"), q = st3[k].draw(l, u, of); if (sewn) { const mk = MAKES[u.mk ?? ""], r = u.w / 2; tube(parts[piece], l, mk?.round ? Math.max(0.35, r) : r, mk ? (mk.round ? Math.max(0.35, r) : mk.thick) : thick, of); return; }
    if (!q) return; const round = q.a === q.b, a = u.look ? q.a : Math.min(u.w / 2, 0.6), b = u.look ? q.b : S().hw.strap === "web" ? 0.1 : a; tube(parts[band], q.pts, a, b, of); let len = 0; for (let i = 1; i < q.pts.length; i++) len += Math.hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1], q.pts[i][2] - q.pts[i - 1][2]); strapUv(parts[band], len, 2 * a, round); if (q.pad) tube(parts[pad], q.pad, u.w * 1.05, 0.42, of);
  };
  const smooth = (a: P3[], n = 3) => { for (; n > 0; n--) a = a.map((p, i) => (i && i < a.length - 1 ? p.map((v, d) => (a[i - 1][d] + 2 * v + a[i + 1][d]) / 4) : p)); return a; };
  /** แนวซิปปากกระเป๋า: u 0 = ซ้าย → 1 = ขวา */
  function path(): ZipPath {
    const w = m.pouch ? 1.1 : m.stripW() * 2, h = m.pouch ? 0.5 : Math.min(0.65, m.stripW() * 0.8), at = (u: number) => { const a = cloth.arc(); return a.split - u * (a.total - a.low); };
    return { len: m.zipLen(), slot: false, of: off("TR"), lining: S().col.lining, tape: (u, sd, v, lift) => cloth.onRing(at(u), 0.5 - (sd * (1 - v) * h) / w, lift, sd), mid: (u, lift) => cloth.onRing(at(u), 0.5, lift) };
  }
  const node = (id: (i: number, j: number) => number, o = 0) => (i: number, j: number): P3 => { const k = id(i, j) * 3; return [X[k] + N3[k] * o, X[k + 1] + N3[k + 1] * o, X[k + 2] + N3[k + 2] * o + Dp[id(i, j)]]; };
  const loopRing = (p: number[], r: number): P3[] => Array.from({ length: 24 }, (_, i) => { const t = (i / 23) * Math.PI * 2; return [p[0], p[1] + r * 0.9 + Math.cos(t) * r, p[2] + Math.sin(t) * r * 0.92, 1, 0, 0]; });
  function draw() {
    const { hw, hz } = S(), F = finishOf(S());
    done("F", node(sF, m.wallet ? -0.06 : 0));
    if (m.wallet) { const p = m.plate("IN" as "F"); done("IN", (i, j) => { const y = (j / (NV - 1)) * p.h, half = (i / (NU - 1)) * 2 - 1; return map3("IN", half * Math.max(0.5, m.plate("F").wb / 2 - (y < p.r ? p.r - Math.sqrt(Math.max(0, p.r ** 2 - (p.r - y) ** 2)) : 0)), y, -0.04); }); }
    else {
      done("B", node(sB)); done("LF", cloth.lin(false)); done("LB", cloth.lin(true));
      const a = cloth.arc(), u = cloth.under(), side = (k: string, o: number, [s0, s1]: number[], fit = false) => done(k, (i, j) => { const t = i / (COLS - 1); return cloth.onRing(s0 + t * (s1 - s0), j / NG, o - (fit ? cloth.linG(t, j / NG) : 0)); });
      if (m.barrel) { side("G", 0, [0, u[0]]); side("LG", -0.2, [0, u[0]]); side("G2", 0, [u[1], a.low]); side("LG2", -0.2, [u[1], a.low]); }
      else { const r = m.tub ? u : [a.split, a.split + a.low]; side("G", 0, r); side("LG", -0.2, r, !m.tub); }
      if (m.ring) { const half = (lo: number, o: number) => (i: number, j: number) => cloth.onRing(a.split - (i / (ZCOLS - 1)) * (a.total - a.low), lo + (j / 3) * 0.5, o, lo ? -1 : 1); done("ZF", half(0, 0)); done("ZB", half(0.5, 0)); done("LZ", half(0, -0.2)); done("LZ2", half(0.5, -0.2), "LZ"); }
    }
    patch("label", ...m.labC(), ...m.labSize(), 0.12);
    // แนวต่อรอบใบ: พลิก = สันผ้า · พับ/ทาสี = ขอบยื่นเห็นข้างนอก · กุ๊น = ซ่อนข้างใน (กระเป๋าสตางค์เห็นข้างนอก)
    const out = F === "fold" || F === "paint", r = m.wallet ? 0.11 : out ? 0.16 : 0.1, bind = F === "bind", e1 = cloth.edgeLoop(), e2 = m.wallet || m.pouch || m.flat ? e1 : cloth.edgeLoop(true), mid = m.pouch || m.flat ? e1.map((p, i) => { const q = cloth.edgeLoop(true)[i]; return p.map((v, d) => (v + q[d]) / 2); }) : e1;
    const face = (l: P3[], z: number) => l.map((p) => { const w = m.wallet ? [0, 0, 1] : [0, 0, z]; return [p[0], p[1], p[2], ...w]; });
    tube(parts.eF, face(mid, 1), m.wallet ? 0.14 : out ? 0.3 : r, r, off("F"), out ? 0.18 : 0); tube(parts.eB, face(e2, -1), out ? 0.3 : r, r, off("B"), out ? -0.18 : 0);
    if (bind) { const wrap = m.wallet ? 0.2 : 0.3, shift = (l: P3[]) => (m.wallet ? l : l.map((p) => [p[0] - (p[3] ?? 0) * 0.85, p[1] - (p[4] ?? 0) * 0.85, p[2] - (p[5] ?? 0) * 0.85, p[3], p[4], p[5]])); tube(parts.BN, shift(mid), wrap, 0.17, off("BN")); tube(parts.BN2, shift(e2), wrap, 0.17, off("BN")); }
    live.clear();
    if (m.on("hand") || box) {
      const c = cloth.cords(), seen = m.shown("HD");
      if (seen) { strapAt("b0", c.HD[0], "HD", "b0", "pb0", off("HD"), 0.16); strapAt("b1", c.HD[1], "HD2", "b1", "pb1", off("HD"), 0.16); }
      if (pack) { c.SP.forEach((l, i) => strapAt(i ? "b3" : "b2", l, i ? "SP2" : "SP", i ? "b3" : "b2", i ? "pb3" : "pb2", off("SP"), 0.42)); c.SP.forEach((l, i) => { const p = l[l.length - 1], q = l[l.length - 6]; tube(parts[`web${i + 1}`], Array.from({ length: 12 }, (_, n) => { const t = n / 11; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t - 0.1, 0, 0, -1]; }), 1.25, 0.5, off("SP")); }); }
      if (box) {
        if (strapOn()) strapAt("strap", c.strap, "SP", "strap", "pad", off("SP"), 0.1);
        const a = cloth.arc(); [a.split, a.split + a.low].forEach((s, i) => { const lap = m.barrel ? 0.45 : 0.2, p = cloth.onRing(s, 0.5, 0.25), q = cloth.onRing(s + (i ? -2.4 : 2.4), 0.5, lap), rr = hz.ring / 20; tube(parts[i ? "LP2" : "LP"], Array.from({ length: 12 }, (_, n) => { const t = n / 11; return [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] + 0.7 - q[1]) * t, q[2] + (p[2] - q[2]) * t, p[3], p[4], p[5]]; }), Math.min(1.5, rr * 0.85), 0.14, off("LP")); tube(parts[i ? "ring2" : "ring"], loopRing([p[0], p[1] + 0.3, p[2]], rr), 0.11, 0.11, off("LP")); if (!i) seat("ring", [p[0], p[1] + 0.3 + rr, p[2], -1, 0, 0], off("LP")); });
      }
    }
    for (const k of Object.keys(st3)) if (!live.has(k)) st3[k].hide();
    seat("lab", map3("F", ...m.labC(), 0.12), off("TR"));
  }
  const strapOn = () => box && S().hw.strap !== "none" && view.ex < 0.05;
  function vis(): Record<string, boolean> {
    const { hw } = S(), F = finishOf(S()), two = !m.wallet && !m.pouch && !m.flat, hand = m.on("hand"), web = pack && hand, seeBind = m.wallet || m.tote || view.ex > 0.05  /* กุ๊นอยู่ด้านใน ประกอบแล้วมองไม่เห็นจากข้างนอก */, tabs = m.on("loop") && view.ex < 0.05;
    const got = bought(), L = got ? strapLook(hw, "hand") : null, tape = got && (!L?.links || !!L.fit), P = got && !!L?.fit?.includes("pad"), hd = m.shown("HD"), sl = strapLook(hw, "strap");
    return {
      b0: hd && tape, b1: hd && m.pair && tape, b2: web && tape, b3: web && tape, pb0: hd && P, pb1: hd && m.pair && P, pb2: web && P, pb3: web && P, pad: strapOn() && hw.strap !== "fab" && !!sl?.fit?.includes("pad"),
      LZ2: m.shown("LZ"), label: hw.lab !== "none" && !hasMold("lab"),
      eF: !(m.wallet && F === "bind"), eB: two, BN: F === "bind" && seeBind, BN2: F === "bind" && two && seeBind, HD: hd && !got, HD2: hd && m.pair && !got, ...(m.barrel ? { G2: true, LG2: m.shown("LG") } : {}), SP: pack ? hand && !got : strapOn() && hw.strap === "fab", SP2: web && !got, web1: web, web2: web, strap: strapOn() && hw.strap !== "fab" && (!sl?.links || !!sl.fit),
      LP: m.on("loop"), LP2: m.on("loop"), ring: tabs && !hasMold("ring"), ring2: tabs,
    };
  }
  function paint() {
    const { hw, col } = S(), F = finishOf(S()), metal = metalOf(kit), body = colour(colourFor(S(), "F")), dark = body.clone().multiplyScalar(0.72);
    metal("strap", false, col.strap, 0.6); parts.strap.material.map = null; parts.strap.material.clearcoat = 0;
    for (const k of [...BANDS, "strap"]) { const b = parts[k].material, u = worn(k); if (k !== "strap" && u.look) metal(k, false, col.strap, 0.7); st3[k].paint(b.opacity, u, u.look ? b : null, parts[k === "strap" ? "pad" : `p${k}`].material); b.needsUpdate = true; } metal("web1", false, col.strap, 0.7); metal("web2", false, col.strap, 0.7);
    parts.label.material.metalness = hw.lab === "metal" ? 0.8 : 0; parts.BN.material.color = parts.BN2.material.color = colour(col.bind);
    parts.eF.material.color = parts.eB.material.color = F === "paint" ? colour(col.bind) : F === "fold" ? body : dark;
  }
  return {
    extras: Object.values(st3).map((q) => q.root), cloth, draw, vis, paint, zip: () => (zip ? path() : null), offset: (k) => (m.wallet ? WALLET : m.tub ? TUB : m.barrel ? BARREL : OFFSET)[k], body: ["F", "B", "G", ...(m.barrel ? ["G2"] : []), "ZF", "ZB", "LP", "LP2", "HD", "HD2", "SP", "SP2"], plain: ["G", ...(m.barrel ? ["G2"] : []), "ZF", "ZB", "LP", "LP2", "HD", "HD2", "SP", "SP2"], lining: ["LF", "LB", "LG", ...(m.barrel ? ["LG2"] : []), "LZ", "LZ2", "IN"], inside: ["LF", "LB", "LG", ...(m.barrel ? ["LG2"] : []), "LZ", "LZ2"],
    moldOn: (k: MoldSlot) => (k === "lab" ? S().hw.lab !== "none" : k === "pull" ? zip : k === "ring" ? strapOn() : false),
    size: () => { const { P } = S(), f = m.plate("F"); if (m.wallet) { const A = ((1 - view.open) * Math.PI) / 2; return { w: 2 * P.W * Math.max(0.35, Math.cos(A)), h: P.H, d: P.W * Math.sin(A), up: 0, z: (P.W / 2) * Math.sin(A) }; } if (m.tub) { const w = (Math.max(f.wt, f.wb) * 2) / Math.PI; return { w, h: f.h, d: w, up: m.on("hand") ? m.X("hl") * 0.36 : 0, z: 0 }; } if (m.barrel) return { w: Math.max(f.wt, f.wb), h: 2 * m.disc(), d: 2 * m.disc(), up: m.on("hand") ? m.X("hl") * 0.34 : 0, z: 0 }; return { w: Math.max(f.wt, f.wb), h: f.h, d: P.D, up: m.tote && m.on("hand") ? m.X("hl") * 0.48 : pack ? 3 : 0, z: 0 }; },
  };
}
