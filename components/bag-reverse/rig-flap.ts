/** ภาพ 3 มิติของซองฝาปิด (ทรงรอบแรก) — ผ้าจาก lib/bag-reverse-cloth */
import type { FlapModel, MoldSlot } from "@/lib/bag-reverse";
import { JC, NG, NL, NU, NV, RIM, createCloth, iB, iF, iG, iL } from "@/lib/bag-reverse-cloth";
import { metalOf, type Kit, type P3, type Rig, type V3 } from "./rig";
import { slotPath } from "./zipper";
import { strapLook } from "@/lib/bag-reverse-library";
import { createStrap, strapUv, type StrapUse3 } from "./strap-3d";

/** ทิศที่ชิ้นลอยออกเมื่อ "แยกชิ้น" */
const OFFSET: Record<string, V3> = { TR: [0, 0, 15], F: [0, 0, 10.5], PB: [0, -1, 7], G: [0, 0, 4], LF: [0, 0, 0.5], LG: [0, 0, -3], LB: [0, 0, -8], B: [0, 0, -12], BN: [0, 0, -15], BF: [0, 8, 0], FO: [0, 6.5, 0], FI: [0, 3.5, 0], LP: [0, 1.5, -17] };
const smooth = (a: P3[]) => { for (let n = 0; n < 8; n++) a = a.map((p, i) => (i && i < a.length - 1 ? p.map((v, d) => (a[i - 1][d] + 2 * v + a[i + 1][d]) / 4) : p)); return a; };

export function flapRig(kit: Kit): Rig {
  const m = kit.m as unknown as FlapModel, { S, view, parts, map3, mat, colour: lin, grid, sweep, done, tube, patch, off, hasMold, seat } = kit, cloth = createCloth(m, view), { X, N3 } = cloth;
  grid("F", "F", NU, NV, mat()); grid("B", "B", NU, JC + 1, mat(), true); grid("G", "G", RIM, NG + 1, mat(), true); grid("FOb", "FO", NU, NV - JC, mat(), true); grid("FO", "FO", NU, NL, mat(), true); grid("FI", "FI", NU, NL, mat(), true);
  grid("LF", "LF", NU, NV, mat({ roughness: 0.8 })); grid("LB", "LB", NU, NV, mat({ roughness: 0.8 }), true); grid("LG", "LG", RIM, NG + 1, mat({ roughness: 0.8 }), true);
  grid("label", "TR", 13, 13, mat({ map: kit.tex.label, roughness: 0.45 })); grid("cloF", "TR", 13, 9, mat()); grid("cloI", "TR", 13, 9, mat());
  grid("PB", "PB", 13, 13, mat({ roughness: 0.8 })); grid("PB2", "PB", 13, 13, mat({ roughness: 0.8 })); grid("LP", "LP", 7, 9, mat());
  sweep("BN", "BN", RIM, mat({ roughness: 0.7 })); sweep("BF", "BN", 2 * NL + NU - 2, mat({ roughness: 0.7 })); sweep("strap", "TR", 60, mat()); sweep("pad", "TR", 24, mat()); sweep("ring", "TR", 24, mat({ color: lin("#c9ccd0"), metalness: 1, roughness: 0.25, envMapIntensity: 1.3 }));
  const clo = () => m.on("flap") && S().hw.clo !== "none", loop = () => m.on("loop") && S().hw.strap !== "none" && view.ex < 0.05;
  const sling = createStrap(kit, "TR"), worn = (): StrapUse3 => { const s = S(); return { look: strapLook(s.hw, "strap"), w: s.hz.strapW / 10, col: s.col.strap, bind: s.col.bind }; };
  function draw() {
    const st = S(), { hw, hz } = st, nod = (id: (i: number, j: number) => number, o = 0) => (i: number, j: number) => { const k = id(i, j) * 3; return [X[k] + N3[k] * o, X[k + 1] + N3[k + 1] * o, X[k + 2] + N3[k + 2] * o]; };
    done("F", nod(iF)); done("B", nod(iB)); done("G", nod(iG)); done("FOb", nod((i, j) => iB(i, j + JC)), "FO"); done("FO", nod(iL)); done("FI", nod(iL, -0.13)); done("LF", cloth.lin(false)); done("LB", cloth.lin(true)); done("LG", cloth.linG);
    patch("label", ...m.labC(), ...m.labSize(), 0.12);
    const round = hw.clo !== "velcro", [cw, ch] = m.cloSize(); patch("cloF", 0, m.cloY(), cw, ch, round ? 0.25 : 0.08, "F", round); patch("cloI", 0, 2.4 - hw.cy, cw, ch, -0.2, "FI", round);
    const pw = m.pocketW(), bagP = (z: number) => (i: number, j: number) => { const q = map3("PB", (i / 12 - 0.5) * pw, 18 - (j / 12) * 18); return [q[0], q[1], q[2] - z]; };
    done("PB", bagP(0)); done("PB2", bagP(0.12), "PB"); done("LP", (i, j) => map3("LP", (i / 6 - 0.5) * 1.4, 5 - (j / 8) * 5, 0.12 * Math.sin((j / 8) * Math.PI)));
    tube(parts.BN, smooth(cloth.loopBack()), 0.48, 0.17, off("BN"), -0.3); tube(parts.BF, smooth(cloth.loopFlap()), 0.48, 0.2, off("BF"), 0.3);
    const lp = map3("LP", 0, 3.4, 0.15), rr = hz.ring / 20, ring: P3[] = Array.from({ length: 24 }, (_, i) => { const t = (i / 23) * Math.PI * 2; return [lp[0] + Math.sin(t) * rr * 0.92, lp[1] + rr * 0.92 + Math.cos(t) * rr, lp[2] - 0.05, 0, 0, 1]; });
    tube(parts.ring, ring, 0.11, 0.11, off("LP"));
    const c = [lp[0], lp[1] + rr * 1.85, lp[2]], half = (hz.strapW / 20) * (hw.strap === "web" ? 1 : 0.96), strap: P3[] = Array.from({ length: 60 }, (_, i) => {
      const t = i / 59;
      if (view.grav === 2) { const s = t * 2 - 1, a = Math.abs(s); return [c[0] + s * 2.6 * a, c[1] - 0.3 + Math.min(26, hz.strapL / 40) * a, c[2] - (view.open > 0.3 ? 1 + 9 * a : 0), 0, 0, 1]; }
      const a = t * Math.PI * 2, w = st.P.W / 2, k = Math.sin(t * Math.PI);
      return [c[0] + Math.sin(a) * (w * 0.55 + 1.2 * k) + k * k * (w + 5), Math.max(0.25, c[1] * (1 - Math.min(1, k * 1.45)) ** 1.4), c[2] - 1.2 * Math.sin(t * Math.PI * 2) * k - k * 3.4, 0, 1, 0];
    });
    const u = worn(); if (!loop()) sling.hide(); else { const q = sling.draw(strap, u, off("LP")); if (q) { tube(parts.strap, q.pts, u.look ? q.a : half, u.look ? q.b : hw.strap === "web" ? 0.08 : half, off("LP")); strapUv(parts.strap, hz.strapL / 10, 2 * q.a, q.a === q.b); if (q.pad) tube(parts.pad, q.pad, u.w * 1.05, 0.42, off("LP"), 0); } }
    const cl = map3("FO", 0, 2.4 - hw.cy, 0.12), lb = map3("F", ...m.labC(), 0.12); seat("clo", cl, off("FO")); seat("lab", lb, off("TR")); seat("ring", [lp[0], lp[1] + rr * 0.92, lp[2], 0, 0, -1], off("LP"));
  }
  function vis(): Record<string, boolean> {
    const { hw } = S(), flap = m.on("flap");
    return { label: hw.lab !== "none" && !hasMold("lab"), cloF: clo() && !hasMold("clo"), cloI: clo(), strap: loop() && (!worn().look?.links || !!worn().look?.fit), pad: loop() && !!worn().look?.fit?.includes("pad"), ring: loop() && !hasMold("ring"), BF: m.on("bind") && flap };
  }
  function paint() {
    const { hw, col } = S(), metal = metalOf(kit);
    metal("cloF", hw.clo !== "velcro", "#17171a", 0.95); metal("cloI", hw.clo !== "velcro", "#17171a", 0.95); metal("strap", false, col.strap, 0.6); parts.strap.material.map = null; parts.strap.material.clearcoat = 0; sling.paint(parts.strap.material.opacity, worn(), parts.strap.material, parts.pad.material); parts.strap.material.needsUpdate = true;
    parts.BN.material.color = parts.BF.material.color = lin(col.bind); parts.label.material.metalness = hw.lab === "metal" ? 0.8 : 0;
  }
  return {
    extras: [sling.root], cloth, draw, vis, paint, zip: (s) => (m.on("pock") ? slotPath(kit, "F", 0, m.zipY(), m.zipW(), s, off("TR")) : null), offset: (k) => OFFSET[k], body: ["F", "B", "G", "FOb", "FO", "FI", "LP"], plain: ["G", "FOb", "LP"], lining: ["LF", "LB", "LG", "PB", "PB2"], inside: ["LF", "LB", "LG"],
    moldOn: (k: MoldSlot) => (k === "clo" ? clo() : k === "lab" ? S().hw.lab !== "none" : k === "pull" ? m.on("pock") : loop()),
    size: () => { const { P } = S(); return { w: P.W, h: P.H, d: P.D, up: view.open * 8, z: 0 }; },
  };
}
