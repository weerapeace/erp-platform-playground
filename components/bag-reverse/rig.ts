/** ชิ้นส่วนร่วมของภาพ 3 มิติ: สัญญาระหว่างฉาก (./scene) กับตัววาดของแต่ละทรง (./rig-flap · ./rig-shapes) + ช่องที่เพิ่มเอง */
import type { Three } from "@/lib/three-loader";
import type { BagModel, MoldSlot, PartId, PieceId, ReverseState } from "@/lib/bag-reverse";
import type { PocketModel } from "@/lib/bag-reverse-pockets";
import type { ClothView, Spot } from "@/lib/bag-reverse-cloth";
import { MAX_POCKETS, pocketId } from "@/lib/bag-reverse-kinds";
import { CARD_STEP } from "@/lib/bag-reverse-pockets";

export type V3 = [number, number, number];
export type P3 = number[];
export type Map3 = (id: PieceId, x: number, y: number, off?: number) => Spot;
export type Kit = {
  T: Three; m: PocketModel; S: () => ReverseState; view: ClothView; parts: Record<string, Three>; map3: Map3;
  mat: (o?: object) => Three; tex: { stripes: Three; teeth: Three; label: Three }; colour: (c: string) => Three;
  grid: (key: string, id: PartId | "hot", nu: number, nv: number, material: Three, flip?: boolean) => Three; sweep: (key: string, id: PartId | "hot", n: number, material: Three) => Three;
  done: (k: string, f: (i: number, j: number) => P3, id?: string) => void; tube: (o: Three, pts: P3[], a: number, b: number, of: V3, inward?: number) => void;
  patch: (k: string, x: number, y: number, w: number, h: number, z: number, id?: PieceId, round?: boolean) => void; off: (k: string) => V3; hasMold: (k: MoldSlot) => boolean; seat: (k: MoldSlot, p: Spot, of: V3) => void; ball: Three;
};
export type Rig = {
  cloth: { rests: () => void; place: () => void; step: () => void; normals: () => void; map3: Map3 };
  /** ทิศที่ชิ้นลอยออกเมื่อ "แยกชิ้น" */ offset: (k: string) => V3 | undefined;
  /** ผ้าตัวนอก · ลายย่นไม่ต้องมีที่ขอบ · ผ้าซับ · เห็นเฉพาะจากข้างใน */ body: string[]; plain: string[]; lining: string[]; inside: string[];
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
  for (const k of keys) {
    const id = pocketId(k); kit.grid(`pk${k}`, id, 13, ROWS, kit.mat({ roughness: 0.75 })); kit.grid(`pz${k}`, id, 17, 5, kit.mat({ roughness: 0.55 })); kit.grid(`pt${k}`, id, 17, 5, kit.mat({ map: kit.tex.teeth, roughness: 0.4, metalness: 0.3 }));
  }
  return {
    vis(o: Record<string, boolean>) { const on = new Map(m.pockets().map((p) => [p.k, p])); for (const k of keys) { const p = on.get(k), z = p?.kind === "zip"; o[`pk${k}`] = !!p && (!z || kit.view.ex > 0.05); o[`pz${k}`] = o[`pt${k}`] = !!z; } return o; },
    paint(bodyC: Three) {
      const c = kit.S().col;
      for (const p of m.pockets()) { const w = parts[`pk${p.k}`].material, lin = m.isLin(p.id), lift = p.on === "IN" || p.kind === "card" ? 1.12 : 1; w.map = lin ? kit.tex.stripes : null; w.color = lin ? kit.colour("#ffffff") : bodyC.clone().multiplyScalar(lift); if (p.kind === "zip") { parts[`pz${p.k}`].material.color = kit.colour(c.zip); } }
    },
    draw() {
      for (const p of m.pockets()) {
        const { k, id, n } = p, zip = p.kind === "zip", host = p.on as string;
        if (zip) {
          const dir = m.isLin(p.on) ? -1 : 1; for (const [q, h, z] of [["pz", p.h, 0.05], ["pt", 0.55, 0.1]] as const) kit.done(`${q}${k}`, (i, j) => map3(p.on, p.cx + (i / 16 - 0.5) * p.w, p.cy + (j / 4 - 0.5) * h, dir * z), host);
          kit.done(`pk${k}`, (i, j) => map3(id, (i / 12 - 0.5) * p.pw, (j / (ROWS - 1)) * p.ph), id); continue;
        }
        // ช่องบัตรหลายชั้น: ปากช่องเหลื่อมกันเป็นขั้น ชั้นหน้าสุดหนาสุด
        const step = Math.min(CARD_STEP, (p.h * 0.7) / n), y = (j: number) => { if (j === 0) return [0, n]; const q = Math.min(2 * n - 1, Math.floor(((j - 1) * 2 * n) / (ROWS - 1))), layer = n - 1 - (q >> 1); return [p.h - layer * step, layer + (q % 2 ? 0 : 1)]; };
        kit.done(`pk${k}`, (i, j) => { const [v, z] = j === ROWS - 1 ? [p.h, 0.4] : y(j); return map3(id, (i / 12 - 0.5) * p.w, v, z * 0.2 - 0.12); }, id);
      }
    },
    offset(k: string): V3 | undefined { const p = m.pockets().find((q) => q.id === k); if (!p) return undefined; const h = kit.off(p.on), e = kit.view.ex || 1, lin = m.isLin(p.on) && p.on !== "IN", s = (p.on === "B" || p.on === "LB" ? -1 : 1) * (p.kind === "zip" ? -1 : 1) * (lin ? -1 : 1); return [h[0] / e, h[1] / e + (p.kind === "zip" ? -1 : 0), h[2] / e + 3 * s]; },
  };
}
export type { BagModel };
