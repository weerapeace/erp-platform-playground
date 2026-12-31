/** ชิ้นส่วนร่วมของภาพ 3 มิติ: สัญญาระหว่างฉาก (./scene) กับตัววาดของแต่ละทรง (./rig-flap · ./rig-shapes) + ช่องที่เพิ่มเอง */
import type { Three } from "@/lib/three-loader";
import type { BagModel, MoldSlot, PartId, PieceId, ReverseState } from "@/lib/bag-reverse";
import type { PocketModel } from "@/lib/bag-reverse-pockets";
import type { ClothView, Spot } from "@/lib/bag-reverse-cloth";
import { MAX_POCKETS, flapId, pocketId } from "@/lib/bag-reverse-kinds";
import { CARD_STEP, FLAP_OVER, flapDrop } from "@/lib/bag-reverse-pockets";
import { slotPath, type ZipPath } from "./zipper";

export type V3 = [number, number, number];
export type P3 = number[];
export type Map3 = (id: PieceId, x: number, y: number, off?: number) => Spot;
export type Kit = {
  T: Three; m: PocketModel; S: () => ReverseState; view: ClothView; parts: Record<string, Three>; map3: Map3;
  mat: (o?: object) => Three; tex: { stripes: Three; label: Three }; colour: (c: string) => Three;
  grid: (key: string, id: PartId | "hot", nu: number, nv: number, material: Three, flip?: boolean) => Three; sweep: (key: string, id: PartId | "hot", n: number, material: Three) => Three;
  done: (k: string, f: (i: number, j: number) => P3, id?: string) => void; tube: (o: Three, pts: P3[], a: number, b: number, of: V3, inward?: number) => void;
  patch: (k: string, x: number, y: number, w: number, h: number, z: number, id?: PieceId, round?: boolean) => void; off: (k: string) => V3; hasMold: (k: MoldSlot) => boolean; seat: (k: MoldSlot, p: Spot, of: V3) => void;
  scene: Three; keep: <A extends { dispose: () => void }>(a: A) => A;
};
export type Rig = {
  cloth: { rests: () => void; place: () => void; step: () => void; normals: () => void; map3: Map3; /** ปากถ่างตามซิป */ gape?: () => void };
  /** แนวซิปหลัก (null = ทรงนี้ไม่มี) */ zip: (s: () => number) => ZipPath | null;
  /** ทิศที่ชิ้นลอยออกเมื่อ "แยกชิ้น" */ offset: (k: string) => V3 | undefined;
  /** ผ้าตัวนอก · ลายย่นไม่ต้องมีที่ขอบ · ผ้าซับ · เห็นเฉพาะจากข้างใน */ body: string[]; plain: string[]; lining: string[]; inside: string[];
  /** ชิ้นที่ไม่ได้อยู่ใน parts แต่กดโดนได้ (โซ่ หัวเข็มขัด) */ extras?: Three[];
  draw: () => void; vis: () => Record<string, boolean>; moldOn: (k: MoldSlot) => boolean; paint?: () => void;
  /** กรอบกล้อง: กว้าง สูง หนา · up = ของที่สูงพ้นตัว · z = กลางลำตัวตามแนวลึก */ size: () => { w: number; h: number; d: number; up: number; z: number };
};
/** โลหะ/พลาสติกของอะไหล่ */
export function metalOf(kit: Kit) { return (k: string, on: boolean, c: string, rough: number) => { const w = kit.parts[k].material; w.color = kit.colour(on ? "#c9ccd0" : c); w.metalness = on ? 1 : 0; w.roughness = on ? 0.25 : rough; }; }
export const steel = (kit: Kit) => kit.mat({ color: kit.colour("#c9ccd0"), metalness: 1, roughness: 0.25, envMapIntensity: 1.3 });

const ROWS = 14;
/** ช่องที่เพิ่มเอง: แผ่นช่อง/ถุง + ซิปของช่อง (เตรียมไว้ครบเพดาน ซ่อนตัวที่ไม่ใช้) */
export function pocketRig(kit: Kit) {
  const { m, parts, map3 } = kit, keys = Array.from({ length: MAX_POCKETS + 1 }, (_, i) => i + 1);
  const N = 25;   // ถี่พอให้ช่องซอย 6 ช่องยังเป็นลอนกลม
  for (const k of keys) { kit.grid(`pk${k}`, pocketId(k), N, ROWS, kit.mat({ roughness: 0.75 })); kit.grid(`pw${k}`, flapId(k), 13, 6, kit.mat({ roughness: 0.75 })); }
  /** ตาข่าย: รูหกเหลี่ยมโปร่ง */
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#1c1c1c"; for (const [x, y] of [[16, 16], [48, 16], [0, 48], [32, 48], [64, 48]]) { g.beginPath(); g.ellipse(x, y, 11, 12, 0, 0, 7); g.fill(); }
  const net = kit.keep(new kit.T.CanvasTexture(c)) as Three; net.wrapS = net.wrapT = kit.T.RepeatWrapping; net.repeat.set(16, 12);
  /** ความนูนของผ้าช่องแต่ละชนิด (ซม.) · u 0-1 ซ้ายไปขวา · v 0-1 ก้นถึงปาก */
  const puff = (kind: string, n: number, u: number, v: number) => { const e = Math.sin(Math.PI * u); return kind === "pen" ? 0.42 * Math.abs(Math.sin(Math.PI * n * u)) ** 0.7 : kind === "elastic" ? 0.9 * Math.sqrt(Math.max(0, e)) * (1 - 0.65 * v ** 3) * Math.min(1, v * 4) + 0.1 * Math.sin(u * 60) * v * e : kind === "pad" ? 0.55 * Math.min(1, 7 * Math.min(u, 1 - u)) * Math.min(1, v * 8) : kind === "mesh" ? 0.2 * e : 0; };
  return {
    vis(o: Record<string, boolean>) { const on = new Map(m.pockets().map((p) => [p.k, p])); for (const k of keys) { const p = on.get(k), z = p?.kind === "zip"; o[`pk${k}`] = !!p && (!z || kit.view.ex > 0.05); o[`pw${k}`] = p?.kind === "flap"; } return o; },
    /** dress = แต่งผิวของชิ้นนอก */
    paint(bodyC: Three, dress: (k: string) => void) {
      for (const p of m.pockets()) for (const key of p.kind === "flap" ? [`pk${p.k}`, `pw${p.k}`] : [`pk${p.k}`]) { const w = parts[key].material, lin = m.isLin(p.id), net0 = p.kind === "mesh"; if (!!w.alphaMap !== net0) { w.alphaMap = net0 ? net : null; w.needsUpdate = true; } if (net0) { w.map = null; w.color = kit.colour(m.get().col.bind); continue; } const lift = p.on === "IN" || p.kind === "card" ? 1.12 : 1; const plain = lin && p.kind !== "zip"; w.map = lin && !plain ? kit.tex.stripes : null; w.color = plain ? kit.colour(m.get().col.lining).lerp(kit.colour("#ffffff"), 0.22) : lin ? kit.colour("#ffffff") : bodyC.clone().multiplyScalar(lift); if (!lin) dress(key); }
    },
    draw() {
      for (const p of m.pockets()) {
        const { k, id, n } = p, zip = p.kind === "zip";
        if (zip) {
          kit.done(`pk${k}`, (i, j) => map3(id, (i / (N - 1) - 0.5) * p.pw, (j / (ROWS - 1)) * p.ph), id); continue;
        }
        if (p.kind === "flap") { const f = flapDrop(p.h), w = p.w + FLAP_OVER; kit.done(`pw${k}`, (i, j) => { const u = i / 12, v = j / 5, bend = v > 0.99 ? -0.55 : 0; return map3(flapId(k), (u - 0.5) * w * (v < 0.1 ? 0.9 : 1), v * f, bend); }, flapId(k)); }
        // ช่องบัตรหลายชั้น: ปากช่องเหลื่อมกันเป็นขั้น ชั้นหน้าสุดหนาสุด
        const step = Math.min(CARD_STEP, (p.h * 0.7) / n), y = (j: number) => { if (j === 0) return [0, n]; const q = Math.min(2 * n - 1, Math.floor(((j - 1) * 2 * n) / (ROWS - 1))), layer = n - 1 - (q >> 1); return [p.h - layer * step, layer + (q % 2 ? 0 : 1)]; };
        kit.done(`pk${k}`, (i, j) => { const [v, z] = j === ROWS - 1 ? [p.h, 0.4] : p.kind === "card" ? y(j) : [(j / (ROWS - 2)) * p.h, 1], u = i / (N - 1); return map3(id, (u - 0.5) * p.pw, v, z * 0.2 - 0.12 + (j < ROWS - 1 ? puff(p.kind, n, u, v / p.h) : 0)); }, id);
      }
    },
    /** ซิปของช่องที่เพิ่ม */
    zips: () => m.pockets().filter((p) => p.kind === "zip").map((p) => ({ key: `q${p.k}`, id: p.id as PartId, path: (s: () => number) => slotPath(kit, p.on, p.cx, p.cy, p.w, s, kit.off(p.on)) })),
    offset(k: string): V3 | undefined { const p = m.pockets().find((q) => q.id === k || flapId(q.k) === k); if (!p) return undefined; const h = kit.off(p.on), e = kit.view.ex || 1, lin = m.isLin(p.on) && p.on !== "IN", s = (p.on === "B" || p.on === "LB" ? -1 : 1) * (p.kind === "zip" ? -1 : 1) * (lin ? -1 : 1); return [h[0] / e, h[1] / e + (p.kind === "zip" ? -1 : 0), h[2] / e + (k[0] === "W" ? 5.5 : 3) * s]; },
  };
}
export type { BagModel };
