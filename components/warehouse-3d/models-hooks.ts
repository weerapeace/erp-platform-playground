/**
 * คลัง 3D — วาดราวตะขอหลายชั้น / ราวเข็มขัด (2026-12-16 · เจ้าของเลือก "ราวเข็มขัดในคลัง 3D แบบ A · ข้อเสนอ 1 2 3 5")
 * สร้างจากโค้ดล้วน (ไม่โหลดไฟล์) · ตำแหน่งชั้น/ตะขอทุกตัวมาจาก hookLayout (lib/warehouse-layout) ตัวเดียวกับรหัสช่อง
 * ทรงตามราวจริง: ฐานสี่เหลี่ยม + ขารองเท้า · แต่ละชั้น = เสา 2 ต้น (มีหัวเสา) + ราวตะขอ · ชั้นบนอยู่หลัง ชั้นล่างอยู่หน้า
 * ตะขอแต่ละตัวกดได้แยก (pick "i:<id>:<ชั้น>:<ตะขอ>") → เลือกช่อง / ใส่ของ / นับสต๊อก ได้เหมือนช่องบนชั้นวาง
 * hookRackBoxes = กล่องชุดเดียวกัน ใช้ส่งออกไฟล์ .glb เข้าคลังโมเดล 3D (hookRackGlb)
 */
import { HOOK_BASE, HOOK_FINIAL, hookLayout, shade, type WhFloorItem } from "@/lib/warehouse-layout";
import { buildGlb, type GlbMesh } from "@/lib/glb-export";
import type { StageBox } from "./engine";

type Add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra?: Partial<StageBox>) => void;
export type HookDrawCtx = {
  add: Add;
  /** ของที่แขวนบนตะขอนี้ (รหัสสินค้าแรก) · ไม่มี = null */
  goods: (level: number, bin: number) => string | null;
  selBin: (level: number, bin: number) => boolean;
  hitBin: (level: number, bin: number) => boolean;
  tint: (level: number, bin: number) => { color: string; opacity: number } | null;
  pickOf: (level: number, bin: number) => string;
};
const DARK = "#2C2C2A", GOODS = "#1D9E75";
const P = 0.025;   // ความหนาเสา/ท่อ (ม.)

/** โครงราว (ไม่รวมตะขอ): ฐาน · ขา · เสา · หัวเสา · ราวตะขอ · คานล่างของแต่ละชั้น */
function frame(it: Pick<WhFloorItem, "levels" | "bins" | "bin_cfg" | "height">, W: number, D: number, c: string, add: Add) {
  const { tiers } = hookLayout(it, W, D), rail = HOOK_BASE - 0.03;
  add(0, 0, rail, W, P, 0.03, c, { edges: true }); add(0, D - P, rail, W, P, 0.03, c, { edges: true });
  add(0, 0, rail, P, D, 0.03, c, { edges: true }); add(W - P, 0, rail, P, D, 0.03, c, { edges: true });
  for (const [x, y] of [[0, 0], [W - 0.04, 0], [0, D - 0.04], [W - 0.04, D - 0.04]]) add(x, y, 0, 0.04, 0.04, rail, DARK);
  for (const tr of tiers) {
    const y = Math.min(D - P, Math.max(0, tr.y - P / 2));
    add(0, y, rail, W, P, 0.025, shade(c, -0.08));                         // คานล่างขวางฐาน
    for (const x of [0, W - P]) {
      add(x, y, HOOK_BASE, P, P, tr.top - HOOK_BASE, c, { edges: true });   // เสา
      add(x - 0.004, y - 0.004, tr.top, P + 0.008, P + 0.008, 0.02, shade(c, 0.1));   // บ่าเสา
      add(x + 0.004, y + 0.004, tr.top + 0.02, P - 0.008, P - 0.008, HOOK_FINIAL - 0.035, shade(c, -0.05));   // หัวเสาเกลียว
      add(x - 0.002, y - 0.002, tr.top + HOOK_FINIAL - 0.02, P + 0.004, P + 0.004, 0.02, shade(c, 0.12));
    }
    add(P, y + 0.004, tr.bar, W - 2 * P, P - 0.008, 0.02, shade(c, 0.05), { edges: true });   // ราวตะขอ
  }
}
/** ตะขอ 1 ตัว: ก้านยื่นออก + ปลายงอขึ้น */
function hook(x: number, y: number, z: number, dir: 1 | -1, len: number, c: string, add: Add, extra?: Partial<StageBox>) {
  const t = 0.008, y0 = dir > 0 ? y : y - len;
  add(x - t / 2, y0, z, t, len, t, c, extra);
  add(x - t / 2, dir > 0 ? y + len - t : y - len, z, t, t, 0.03, c, extra);
}

export function drawHookRack(it: WhFloorItem, W: number, D: number, c: string, ctx: HookDrawCtx) {
  const { add } = ctx;
  frame(it, W, D, c, add);
  for (const h of hookLayout(it, W, D).cells) {
    const pick = ctx.pickOf(h.level, h.bin), y = h.y + (h.dir > 0 ? P / 2 : -P / 2);
    hook(h.x, y, h.z, h.dir, h.len, shade(c, -0.12), add, { pick, edges: false });
    // ของที่แขวน = แถบเขียวห้อยจากปลายตะขอ (ไม่ยาวเกินพื้น)
    const g = ctx.goods(h.level, h.bin);
    if (g != null) {
      const hang = Math.min(0.4, h.z - 0.1), gy = h.dir > 0 ? y + h.len * 0.55 : y - h.len * 0.55 - 0.012;
      add(h.x - 0.018, gy, h.z - hang, 0.036, 0.012, hang, GOODS, { pick, edges: true });
    }
    // กล่องโปร่งไว้กด/ไฮไลต์ตะขอ (สีนับสต๊อก · ตะขอที่เลือก)
    const sel = ctx.selBin(h.level, h.bin), hit = ctx.hitBin(h.level, h.bin), tint = sel ? null : ctx.tint(h.level, h.bin);
    const bw = 0.045, hy = h.dir > 0 ? y : y - h.len - 0.01;
    add(h.x - bw / 2, hy, h.z - 0.03, bw, h.len + 0.01, 0.07, tint?.color ?? "#378ADD", { pick, edges: false, opacity: sel ? 0.35 : tint?.opacity ?? 0, outline: sel ? "sel" : hit ? "hit" : null });
  }
}

type Box = { x: number; y: number; z: number; w: number; d: number; h: number; color: string };
/** กล่องทุกชิ้นของราว (ม. · ก่อนหมุน) — สำหรับส่งออกไฟล์ */
export function hookRackBoxes(it: WhFloorItem, W: number, D: number, c: string): Box[] {
  const out: Box[] = [];
  const add: Add = (x, y, z, w, d, h, color) => { out.push({ x, y, z, w, d, h, color }); };
  frame(it, W, D, c, add);
  for (const h of hookLayout(it, W, D).cells) hook(h.x, h.y + (h.dir > 0 ? P / 2 : -P / 2), h.z, h.dir, h.len, shade(c, -0.12), add);
  return out;
}

const hexRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0xcccccc;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** ไฟล์ .glb ของราว (เมตร · แกนตั้ง = Y ตามมาตรฐาน glTF · หน้าราวหัน +Z · จุดกลางฐาน = 0,0,0)
 *  รวมเป็นตาข่ายเดียว (สีโครง) — หน้าอัปโหลดคลังโมเดลจะไม่แยกเป็นหลายโมเดล */
export function hookRackGlb(it: WhFloorItem, W: number, D: number, c: string): ArrayBuffer {
  const boxes = hookRackBoxes(it, W, D, c), pos: number[] = [], nor: number[] = [], idx: number[] = [];
  // หน้าลูกบาศก์ 6 ด้าน: แกนปกติ + มุม 4 จุด (ในหน่วย 0/1 ของกล่อง)
  const FACES: [number[], number[][]][] = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
    [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
  ];
  for (const b of boxes) for (const [n, quad] of FACES) {
    const base = pos.length / 3;
    for (const [ux, uy, uz] of quad) {
      // กรอบวัตถุ (x กว้าง · y ลึก หน้า=+y · z สูง) → glTF (x · y สูง · z หน้า) · ย้ายจุดกลางฐานไป 0,0
      const lx = b.x + ux * b.w - W / 2, ly = b.y + uy * b.d - D / 2, lz = b.z + uz * b.h;
      pos.push(lx, lz, ly);
    }
    for (let k = 0; k < 4; k++) nor.push(n[0], n[2], n[1]);
    // ลำดับมุมเขียนไว้ทวนเข็มในกรอบเดิม — สลับแกน y/z กลับด้าน จึงต่อสามเหลี่ยมกลับทิศ
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const mesh: GlbMesh = { name: "hook_rack", positions: Float32Array.from(pos), normals: Float32Array.from(nor), indices: Uint32Array.from(idx), color: [...hexRgb(c), 1], doubleSided: true };
  return buildGlb([mesh], { scale: 1, generator: "ERP warehouse 3D · hook rack" });
}
