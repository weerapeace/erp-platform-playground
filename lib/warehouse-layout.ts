/**
 * 🏭 ผังคลัง 3D — ชนิดข้อมูล + ตัวช่วยคำนวณ (pure · ใช้ได้ทั้งหน้าเว็บและ API)
 *
 * ลำดับ: สาขา (site) › ตึก (building) › ชั้นอาคาร (floor) › ชั้นวาง (rack) › ระดับ (level) × ช่อง (bin)
 *   + โซนพื้น (floor zone: ลิฟต์/ประตู/โต๊ะแพ็ก) วาดบนพื้นแต่ละชั้น
 * - ตำแหน่ง/ขนาดเป็นเมตร นับจากมุมพื้น (0,0) · พื้นของทุกชั้น = ขนาดตึก (กว้าง × ลึก)
 * - โซนสต็อก (RAW/FG…) ผูกที่ชั้นวาง (rack.warehouse_id → erp_playground_warehouses)
 * - คำว่า "ชั้น" ใช้กับชั้นอาคาร · ชั้นของชั้นวางเรียก "ระดับ" (กันสับสน)
 *   + โครงอาคาร (floor part: ผนังภายใน/เสา/ประตู/หน้าต่าง/บันได) · ผนังรอบตึกวาดให้เองจากขนาดตึก (อยู่นอกพื้น)
 * ตาราง: erp_wh_sites / erp_wh_buildings / erp_wh_floors / erp_wh_racks / erp_wh_floor_zones / erp_wh_floor_parts
 *        + erp_wh_rack_templates (เทมเพลตของเรา) + erp_wh_floor_versions (ประวัติผังชั้น) · API /api/inventory/layout
 * คู่มือ: docs/warehouse-layout-3d.md
 */
import { cleanFill, type WhRackFill } from "./warehouse-fill";
import { isStackAlign, type StackAlign } from "./warehouse-stack";
import { tr } from "./lang";
import { activeBoxTypes, boxTypeOf, type WhBoxType } from "./warehouse-box-types";
import { cleanPartPaint, type FloorPaint, type PartPaint } from "@/lib/warehouse-paint";
import { WH_CAT_BY_KEY, catSeatable, catStorable, isObjKind, SEAT_KINDS, type SeatKind } from "@/lib/warehouse-catalog";

export type WhSite = { id: string; name: string; sort: number; grid_w: number; grid_d: number;
  /** ทิศเหนือของผังสาขา (องศาตามเข็มนาฬิกาจากด้านบน · รอบ ④ 2026-12-10) — แดด/เงาภาพรวมสาขา */
  north_deg?: number;
  /** ของตกแต่งรอบตึก (ต้นไม้/รถ/ที่จอด/ถนน · 2026-12-09) · null = ไม่มี */
  decor?: WhDecor[] | null };
export type WhBuilding = { id: string; site_id: string; code: string; name: string; pos_x: number; pos_y: number; width: number; depth: number; sort: number;
  /** ทิศเหนือ (องศา ตามเข็มนาฬิกา จากด้านบนของผัง) — ใช้คำนวณแดดเข้าหน้าต่าง (ระบบแสง 2026-12-05) */
  north_deg?: number;
  /** ดีไซน์ตึกจากข้างนอก (2026-12-09) · null = ค่าเริ่ม — อ่านผ่าน buildingStyle() เสมอ */
  style?: WhBuildingStyle | null };
export type WhFloor = { id: string; building_id: string; name: string; sort: number;
  /** ความสูงพื้นถึงพื้น (ม.) · null/ไม่มี = STOREY_H — อ่านผ่าน floorHeight() */ height_m?: number | null;
  /** ทาสีผนังรอบตึก (รอบ 4b · lib/warehouse-paint) — บันทึกผ่าน save_floor เท่านั้น (cleanFloor ไม่แตะ) */ wall_paint?: FloorPaint | null };
export type WhRack = {
  id: string; floor_id: string; code: string; pos_x: number; pos_y: number; width: number; depth: number; levels: number; bins: number; warehouse_id: string | null;
  /** สีเฉพาะตัว (#RRGGBB) · null = ใช้สีตามโซนสต็อก */
  color?: string | null;
  /** ความสูงแต่ละระดับ (เมตร, ล่าง→บน) · null = เท่ากันหมด (DEFAULT_LEVEL_H) */
  level_heights?: number[] | null;
  /** อยู่ที่พักข้างตึก (ไม่ลบ · ของในช่องยังผูกอยู่) — pos_x/pos_y นับจากมุมที่พัก · ไม่นับชน/ทางเดิน/ใบพิมพ์ */
  parked?: boolean;
  /** ติดล้อ (2026-12-11) — ลาก/หมุนได้ในหน้าดูผังปกติ · null = ไม่ติดล้อ */
  wheels?: WheelCfg | null;
  /** ของเต็มชั้น (2026-12-17 · lib/warehouse-fill) — ม้วนผ้า/ซิป/โฟม ฯลฯ ต่อระดับหรือต่อช่อง · null = ว่าง */
  fill?: WhRackFill | null;
  /** ชั้นซ้อน: วางบนชั้นวาง id นี้ (lib/warehouse-stack · ตำแหน่งคำนวณจากชั้นล่างเสมอ) */
  stack_on?: string | null;
  stack_align?: StackAlign | null;
  /** ด้านบนชั้นวางใช้วางของ (2026-12-18) → ตัวเลือกช่อง/รอบนับมีระดับ "บนสุด" = levels+1 · ผัง 3D ไม่เปลี่ยน */
  top_usable?: boolean;
};
export type WhFloorZone = { id: string; floor_id: string; label: string; kind: WhZoneKind; pos_x: number; pos_y: number; width: number; depth: number;
  /** แบบย่อย (รอบ 2.5): ลิฟต์/บันได up | down | elevator · ทางเดิน both | fwd | back · ไม่ใส่ = ค่าเริ่ม */
  style?: string | null;
  /** โซนสี (ปูพื้น · 2026-12-09): สีที่ตั้งเอง · ไม่ใส่ = ตามโซนสต๊อก (warehouse_id) หรือสีตามประเภท */
  color?: string | null;
  /** โซนสี: ผูกกับคลัง/โซนสต๊อก (FG · RAW …) = สีเดียวกับแถบโซน */
  warehouse_id?: string | null;
  /** โซนสี: บทบาทตามความเร็วขาย (2026-12-16 ข้อ 3.2) fast = โซนขายดี · slow = โซนของช้า · ไม่ใส่ = ไม่กำหนด — ใช้ในคำแนะนำการเก็บ (lib/warehouse-slotting) */
  speed_role?: "fast" | "slow" | null;
  /** โซนสี: เป็นโซนของแผนกไหน (departments.id · 2026-12-19) — หน้าแผนก (เช่น โกดัง QC) เปิดการ์ด 3D แล้วโชว์แค่กรอบนี้ · ดู components/dept-zone-3d */
  department_id?: string | null };
/** paint =โซนสีปูพื้น (ทับพื้นได้ทุกที่ ไม่กันการวางของ · หลายชิ้นชื่อ+สีเดียวกัน = โซนเดียวกัน) */
export type WhZoneKind = "lift" | "door" | "pack" | "aisle" | "nogo" | "other" | "paint" | "void";
/** โครงอาคารในชั้น — ประตู/หน้าต่าง = กรอบบนแนวผนัง (ผนังรอบตึก: ตำแหน่งติดลบ/เกินพื้นได้ เพราะผนังอยู่นอกพื้น) */
export type WhPartKind = "wall" | "column" | "door" | "window" | "stairs" | "gap";
export type WhFloorPart = { id: string; floor_id: string; kind: WhPartKind; label: string; pos_x: number; pos_y: number; width: number; depth: number;
  /** หน้าต่าง: ขอบล่างสูงจากพื้น (ม.) · ไม่ใส่ = 0.8 */ sill_h?: number | null;
  /** ทาสีผนังภายใน/เสา แยกด้าน (รอบ 4b · lib/warehouse-paint) */ paint?: PartPaint | null;
  /** หน้าต่าง/ประตู: ความสูงช่อง (ม.) · ไม่ใส่ = หน้าต่าง 1.2 / ประตู 2.1 */ height?: number | null;
  /** แบบ (2026-12-10): หน้าต่าง/ประตู/ผนัง — ดู PART_STYLES · ไม่ใส่ = แบบแรกของชนิดนั้น */ style?: string | null;
  /** บันไดหักกลาง (2026-12-11): ฝั่งที่หัก · ตัว U/L · ชานพัก · จำนวนขั้น — ดู stairGeom · ไม่ใส่ = แบบเดิม */ stair?: StairCfg | null;
  /** ทิศเปิดประตู (2026-12-28) — ดู DoorSwing · ไม่ใส่ = แบบเดิม */ swing?: DoorSwing | null;
  /** ความสูงชั้นที่บันไดนี้อยู่ (ม.) — ใส่ให้ตอนอ่าน (partsOnFloor/stairsBelow) · ไม่บันทึก */ rise?: number;
  /** เสาต่อหลายชั้น (2026-12-11): "all" = ทุกชั้นของตึก · {from,to} = ช่วงชั้น (floor id) · ไม่ใส่ = ชั้นนี้ชั้นเดียว — ดู partsOnFloor */ span?: PartSpan | null };
/** ทิศเปิดประตู: in/out = ฝั่งที่บานเปิดไป · 1/2 = บานพับอยู่ต้น/ปลายช่อง (ซ้าย-ขวา หรือ บน-ล่าง บนแปลน)
 *  ผนังรอบตึก: in = เข้าในตึก · ผนังภายใน: in = ฝั่งใต้/ตะวันออก (ล่าง/ขวาบนแปลน) · null = แบบเดิม (ผนังภายในกันทั้ง 2 ฝั่ง) */
export const DOOR_SWINGS = ["in1", "in2", "out1", "out2"] as const;
export type DoorSwing = (typeof DOOR_SWINGS)[number];
export type PartSpan = "all" | { from: string; to: string };
/** แบบของหน้าต่าง/ประตู/ผนัง (เจ้าของเลือก 2026-12-10) · ค่าเริ่ม = ตัวแรก · w/sill/h = ขนาดตั้งต้นเมื่อเลือกแบบนี้ */
export const PART_STYLES = {
  window: [
    { key: "sliding", label: "บานเลื่อน", short: "บานเลื่อน", w: 1.2, sill: 0.8, h: 1.2 },
    { key: "awning", label: "บานกระทุ้ง", short: "บานกระทุ้ง", w: 0.8, sill: 1.0, h: 0.8 },
    { key: "strip", label: "ช่องแสงยาว", short: "ช่องแสงยาว", w: 3, sill: 2.0, h: 0.5 },
    { key: "louver", label: "บานเกล็ด", short: "บานเกล็ด", w: 0.8, sill: 1.0, h: 1.0 },
    { key: "picture", label: "กระจกบานใหญ่", short: "กระจกใหญ่", w: 2.4, sill: 0.2, h: 2.2 },
    { key: "fixed", label: "บานติดตาย", short: "ติดตาย", w: 1.2, sill: 0.8, h: 1.2 },
  ],
  door: [
    { key: "hinged", label: "บานเปิด", short: "บานเปิด", w: 1, sill: 0, h: 2.1 },
    { key: "roller", label: "ประตูม้วนเหล็ก", short: "ม้วนเหล็ก", w: 3, sill: 0, h: 2.8 },
    { key: "glass", label: "ประตูกระจก", short: "กระจก", w: 1.6, sill: 0, h: 2.1 },
    { key: "steel_hinged", label: "เหล็กบานพับ", short: "เหล็กบานพับ", w: 1, sill: 0, h: 2.1 },
    { key: "steel_sliding", label: "เหล็กบานเลื่อน", short: "เหล็กเลื่อน", w: 2.4, sill: 0, h: 2.4 },
    // รอบ 4 (2026-12-10)
    { key: "double", label: "บานเปิดคู่", short: "บานคู่", w: 1.8, sill: 0, h: 2.1 },
    { key: "sliding", label: "บานเลื่อน", short: "บานเลื่อน", w: 1.8, sill: 0, h: 2.1 },
    { key: "fire", label: "ประตูหนีไฟ", short: "หนีไฟ", w: 1.0, sill: 0, h: 2.1 },
    { key: "open", label: "ช่องประตูโล่ง (ไม่มีบาน)", short: "ช่องโล่ง", w: 1.2, sill: 0, h: 2.4 },
  ],
  wall: [
    { key: "solid", label: "ทึบ", short: "ทึบ", w: 3, sill: 0, h: 0 },
    { key: "glass", label: "กระจกเต็ม", short: "กระจกเต็ม", w: 3, sill: 0, h: 0 },
    { key: "half_glass", label: "กระจกครึ่งบน", short: "กระจกครึ่งบน", w: 3, sill: 0, h: 0 },
    { key: "smart", label: "กระจกบน + สมาร์ทบอร์ดล่าง", short: "สมาร์ทบอร์ด", w: 3, sill: 0, h: 0 },
    { key: "half", label: "ครึ่งตัว (เตี้ย 1.1 ม.)", short: "ครึ่งตัว", w: 3, sill: 0, h: 0 },
    { key: "fence", label: "รั้ว / ตะแกรง", short: "รั้ว·ตะแกรง", w: 3, sill: 0, h: 0 },
  ],
  // บันได (รอบ 4): ทุกแบบเชื่อมชั้นบนเหมือนกัน · d = ความลึกตั้งต้น
  stairs: [
    { key: "straight", label: "บันไดตรง", short: "ตรง", w: 1.2, sill: 0, h: 0, d: 3 },
    { key: "landing", label: "บันไดหักกลาง (มีชานพัก)", short: "หักกลาง", w: 2.6, sill: 0, h: 0, d: 3 },
    { key: "ramp", label: "ทางลาด", short: "ทางลาด", w: 1.5, sill: 0, h: 0, d: 6 },
    { key: "lift", label: "ลิฟต์ขนของ", short: "ลิฟต์", w: 2, sill: 0, h: 0, d: 2 },
  ],
} as const;
export type StyledKind = keyof typeof PART_STYLES;
export const hasStyles = (k: WhPartKind): k is StyledKind => k === "window" || k === "door" || k === "wall" || k === "stairs";
/** แบบที่ใช้จริง (ค่าว่าง/ไม่รู้จัก = แบบแรก) · ชนิดที่ไม่มีแบบ = null */
export function partStyle(p: Pick<WhFloorPart, "kind" | "style">): string | null {
  if (!hasStyles(p.kind)) return null;
  const list = PART_STYLES[p.kind] as readonly { key: string }[];
  return list.find((x) => x.key === p.style)?.key ?? list[0].key;
}
export function styleDef(kind: StyledKind, key: string | null | undefined) {
  const list = PART_STYLES[kind] as readonly { key: string; label: string; w: number; sill: number; h: number; d?: number }[];
  return list.find((x) => x.key === key) ?? list[0];
}
/** ชั้นถัดขึ้นไป (dir 1) / ลงมา (dir -1) ในตึกเดียวกัน เรียงตามลำดับชั้น · ไม่มี = null */
export function floorNeighbor(tree: Pick<WhLayoutTree, "floors">, floorId: string, dir: 1 | -1): WhFloor | null {
  const f = tree.floors.find((x) => x.id === floorId); if (!f) return null;
  const list = tree.floors.filter((x) => x.building_id === f.building_id).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  return list[list.findIndex((x) => x.id === floorId) + dir] ?? null;
}
/** บันไดเชื่อมชั้น (รอบ ② · 2026-12-10): บันไดชั้นล่าง = ช่องพื้นชั้นนี้ (ชิ้นเสมือน id "hole:<id>" · ไม่บันทึก · ห้ามวางของทับ) */
export function stairHoles(tree: Pick<WhLayoutTree, "floors" | "parts"> & { zones?: WhFloorZone[] }, floorId: string): WhFloorPart[] {
  const voids = voidHoles(tree.zones ?? [], floorId);   // โถงโล่ง = ไม่มีพื้น วางของ/เดินไม่ได้ เหมือนช่องบันได
  const below = floorNeighbor(tree, floorId, -1); if (!below) return voids;
  // ช่องเฉพาะตรงที่ต้องเปิดจริง (ขั้นที่สูงเกิน ความสูงชั้น − ระยะเหนือหัว + ชานพักที่สูงเกิน) — ส่วนที่เหลือเป็นพื้นวางของได้ (2026-12-11)
  return [...voids, ...(tree.parts ?? []).filter((p) => p.floor_id === below.id && p.kind === "stairs")
    .flatMap((p) => stairHoleRects(p, floorHeight(below)).map((r, i) => ({ ...p, ...r, id: i ? `hole:${p.id}:${i}` : `hole:${p.id}`, floor_id: floorId, label: "" })))];
}
// ── โถงโล่ง (2026-12-28 · ชั้นลอย): โซนพื้น kind void = ตรงนั้นไม่มีพื้น มองทะลุลงชั้นล่าง ──
export const VOID_HOLE = "hole:void:";
/** โถงโล่งของชั้นนี้เป็นชิ้นเสมือน (ไม่บันทึก) — ใช้กันวางของ/กันเดิน ผ่าน stairHoles */
export function voidHoles(zones: WhFloorZone[], floorId: string): WhFloorPart[] {
  return zones.filter((z) => z.floor_id === floorId && z.kind === "void")
    .map((z) => ({ id: VOID_HOLE + z.id, floor_id: floorId, kind: "stairs", label: "", pos_x: z.pos_x, pos_y: z.pos_y, width: z.width, depth: z.depth }));
}
/** พื้นที่เหลือหลังหักโถงโล่ง เป็นสี่เหลี่ยมไม่ทับกัน (ไม่มีโถง = ทั้งชั้นแผ่นเดียว) */
export function solidFloorRects(W: number, D: number, voids: { pos_x: number; pos_y: number; width: number; depth: number }[]): { x: number; y: number; w: number; d: number }[] {
  const ys = [...new Set([0, D, ...voids.flatMap((v) => [v.pos_y, v.pos_y + v.depth])].map((y) => Math.min(D, Math.max(0, y))))].sort((a, b) => a - b);
  const out: { x: number; y: number; w: number; d: number }[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const y0 = ys[i], y1 = ys[i + 1]; if (y1 - y0 < 1e-6) continue;
    const cut = voids.filter((v) => v.pos_y < y1 - 1e-6 && v.pos_y + v.depth > y0 + 1e-6).sort((a, b) => a.pos_x - b.pos_x);
    let x = 0; const spans: [number, number][] = [];
    for (const v of cut) { if (v.pos_x - x > 1e-6) spans.push([x, Math.min(W, v.pos_x)]); x = Math.max(x, v.pos_x + v.width); }
    if (W - x > 1e-6) spans.push([x, W]);
    for (const [a, b] of spans) {
      const up = out.find((r) => Math.abs(r.y + r.d - y0) < 1e-6 && Math.abs(r.x - a) < 1e-6 && Math.abs(r.w - (b - a)) < 1e-6);
      if (up) up.d = y1 - up.y; else out.push({ x: a, y: y0, w: b - a, d: y1 - y0 });
    }
  }
  return out;
}
/** ทำโถงโล่งตรงนี้ได้ไหม: ชั้นล่างสุดไม่ได้ (ไม่มีชั้นให้มองลงไป) · ต้องไม่มีของวางบนพื้นตรงนั้น */
export function voidProblem(z: Pick<WhFloorZone, "kind" | "pos_x" | "pos_y" | "width" | "depth">, ground: boolean, racks: { pos_x: number; pos_y: number; width: number; depth: number }[], items: WhFloorItem[]): "ground" | "busy" | null {
  if (z.kind !== "void") return null;
  if (ground) return "ground";
  return [...racks, ...itemBlockers(items)].some((r) => rectsOverlap(z, r)) ? "busy" : null;
}

/** บันไดของชั้นที่อยู่ใต้ชั้นนี้ (รูปทรงเต็ม) — ใช้วาดช่องบันไดชั้นบน */
export function stairsBelow(tree: Pick<WhLayoutTree, "floors" | "parts">, floorId: string): WhFloorPart[] {
  const below = floorNeighbor(tree, floorId, -1); if (!below) return [];
  return withRise(below, (tree.parts ?? []).filter((p) => p.floor_id === below.id && p.kind === "stairs"));
}
// ── บันไดหักกลาง: เลือกฝั่งที่หัก · ตัว U / ตัว L · ชานพัก · จำนวนขั้น (เจ้าของเลือก 2026-12-11 ข้อ 1, 2, 4) ──
/** ค่าตั้งของบันไดหักกลาง · ไม่ใส่ = แบบเดิม (ตัว U · หักฝั่งเดิม · ชานพัก/ขั้นอัตโนมัติ) */
export type StairCfg = { turn?: "l" | "r"; shape?: "u" | "l"; land?: number; n1?: number; n2?: number;
  /** ตัวบันได (2026-12-11 ข้อเสนอ 1): ทึบ (ค่าเริ่มต้น) · โปร่ง = ลูกขั้นลอย + แม่บันได · ห้อง = ทึบ + ห้องใต้บันไดมีประตู */ body?: StairBody;
  /** ราวจับ (ข้อเสนอ 4): เหล็ก (ค่าเริ่มต้น) · กระจก · ไม่มี */ rail?: StairRail;
  /** ขึ้นจากอีกฝั่ง (2026-12-26 พลิกตึก): ปลายต่ำอยู่ฝั่งพิกัดมาก · ไม่ใส่ = ฝั่งพิกัดน้อย (แบบเดิม) */ rev?: boolean;
  /** แนวขึ้น (y = ตามความลึก · x = ตามความกว้าง) — ตรึงไว้ตอนปรับขนาดจนด้านเท่ากัน/กลับด้าน ไม่ให้บันไดพลิกเอง · ไม่ใส่ = ตามด้านยาว */ axis?: "x" | "y";
  /** ห้องใต้บันได (2026-12-11 ข้อเสนอ 5-7): ผนัง ทึบ (ค่าเริ่ม) / กระจก / ครึ่งกระจก · ด้านประตู ปลายสูง (ค่าเริ่ม) / ข้างซ้าย / ข้างขวา (มองจากคนเดินขึ้น) · ตำแหน่ง 0-1 ในช่วงที่สูงพอ · แบบประตู บานเปิด (ค่าเริ่ม) / บานเลื่อน / ช่องโล่ง */
  roomWall?: "glass" | "half"; doorSide?: "l" | "r" | "end"; doorPos?: number; doorType?: "slide" | "open" };
export const STAIR_LAND = { min: 0.6, max: 3 } as const;
export const STAIR_STEPS = { min: 2, max: 20 } as const;
export function cleanStair(kind: WhPartKind, style: string | null, v: unknown): StairCfg | null {
  if (kind !== "stairs" || !v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, out: StairCfg = {};
  if (o.rev === true) out.rev = true;
  if (style === "ramp" || style === "lift") return out.rev ? out : null;
  if (o.body === "open" || o.body === "room") out.body = o.body;
  if (o.rail === "glass" || o.rail === "none") out.rail = o.rail;
  if (o.axis === "x" || o.axis === "y") out.axis = o.axis;
  if (o.roomWall === "glass" || o.roomWall === "half") out.roomWall = o.roomWall;
  if (o.doorSide === "l" || o.doorSide === "r" || o.doorSide === "end") out.doorSide = o.doorSide;
  const dp = Number(o.doorPos); if (o.doorPos != null && Number.isFinite(dp)) out.doorPos = Math.round(clamp(dp, 0, 1) * 1000) / 1000;
  if (o.doorType === "slide" || o.doorType === "open") out.doorType = o.doorType;
  if (style !== "landing") return Object.keys(out).length ? out : null;
  if (o.turn === "l" || o.turn === "r") out.turn = o.turn;
  if (o.shape === "u" || o.shape === "l") out.shape = o.shape;
  const land = Number(o.land); if (o.land != null && Number.isFinite(land)) out.land = Math.round(clamp(land, STAIR_LAND.min, STAIR_LAND.max) * 100) / 100;
  for (const k of ["n1", "n2"] as const) { const n = Number(o[k]); if (o[k] != null && Number.isFinite(n)) out[k] = Math.round(clamp(n, STAIR_STEPS.min, STAIR_STEPS.max)); }
  return Object.keys(out).length ? out : null;
}
/** รูปทรงบันไดหักกลาง (แกนของตัวเอง: al = ตามแนวยาวจากทางขึ้น · ac = ตามแนวกว้าง) → ใช้ร่วมกันทั้งตัววาด 3D · ช่องชั้นบน · การชน */
/** บันไดขึ้นตามความลึก (แนวตั้งบนผัง) ไหม — ตรึงด้วย stair.axis · ไม่ตั้ง = ตามด้านยาว */
export const stairVertical = (p: Pick<WhFloorPart, "width" | "depth" | "stair">): boolean => (p.stair?.axis ? p.stair.axis === "y" : p.depth >= p.width);
/** ปรับขนาดบันไดแล้วด้านยาวสลับ/เท่ากัน → ตรึงแนวเดิมไว้ (บันไดไม่พลิกเอง · 2026-12-11) · หมุน = สลับแนวตามไปด้วย */
export function pinStairAxis<T extends Pick<WhFloorPart, "kind" | "style" | "width" | "depth" | "stair">>(old: T, next: T, rotated = false): T {
  if (old.kind !== "stairs" || partStyle(old) === "ramp" || partStyle(old) === "lift") return next;
  const was = stairVertical(old), want = rotated ? !was : was;
  if (stairVertical({ ...next, stair: next.stair ? { ...next.stair, axis: undefined } : null }) === want && !(next.width === next.depth)) {
    if (!next.stair?.axis) return next;
    const { axis: _a, ...rest } = next.stair; void _a;   // แนวตรงกับด้านยาวแล้ว — ไม่ต้องตรึง
    return { ...next, stair: Object.keys(rest).length ? rest : null };
  }
  return { ...next, stair: { ...(next.stair ?? {}), axis: want ? "y" : "x" } };
}
export function stairGeom(p: Pick<WhFloorPart, "pos_x" | "pos_y" | "width" | "depth" | "stair">) {
  const vertical = stairVertical(p), len = vertical ? p.depth : p.width, wid = vertical ? p.width : p.depth;
  const c = p.stair ?? {};
  // ซ้าย/ขวา = มองจากคนเดินขึ้น (มองผังจากด้านบน) · ไม่ตั้ง = ฝั่งเดิมก่อนมีตัวเลือกนี้
  const turn: "l" | "r" = c.turn ?? (vertical ? "l" : "r");
  const rev = !!c.rev, hi = (vertical ? turn === "l" : turn === "r") !== rev;   // หักไปทาง ac มาก
  const shape: "u" | "l" = c.shape ?? "u";
  const half = wid / 2;
  const autoSteps = (run: number, max: number) => Math.max(3, Math.min(max, Math.round(run / 0.28)));
  let land: number, run1: number, run2: number;
  if (shape === "u") {
    land = clamp(c.land ?? Math.min(1.2, len * 0.35), Math.min(STAIR_LAND.min, len * 0.5), Math.max(len - 0.6, len * 0.5));
    run1 = run2 = len - land;
  } else {
    // ตัว L: ชานพัก = สี่เหลี่ยมจัตุรัสกว้างเท่าทางเดิน · ช่วงล่างไปตามแนวยาว · ช่วงบนเลี้ยว 90° ไปทางฝั่งที่หัก
    land = clamp(c.land ?? Math.min(1.2, Math.min(len, wid) * 0.5), Math.min(STAIR_LAND.min, Math.min(len, wid) * 0.5), Math.max(Math.min(len, wid) - 0.6, Math.min(len, wid) * 0.5));
    run1 = len - land; run2 = wid - land;
  }
  const n1 = c.n1 ?? autoSteps(run1, 10), n2 = c.n2 ?? (shape === "u" && c.n1 == null ? n1 : autoSteps(run2, 10));
  /** สี่เหลี่ยมในแกนตัวเอง → พิกัดผัง (กลับฝั่งให้แล้ว) */
  const rect = (al: number, ac: number, alLen: number, acLen: number): Rect => {
    const a = hi ? ac : wid - ac - acLen; if (rev) al = len - al - alLen;
    return vertical ? { pos_x: p.pos_x + a, pos_y: p.pos_y + al, width: acLen, depth: alLen } : { pos_x: p.pos_x + al, pos_y: p.pos_y + a, width: alLen, depth: acLen };
  };
  const pt = (al: number, ac: number): [number, number] => { const a = hi ? ac : wid - ac; if (rev) al = len - al; return vertical ? [p.pos_x + a, p.pos_y + al] : [p.pos_x + al, p.pos_y + a]; };
  return { vertical, rev, len, wid, half, turn, hi, shape, land, run1, run2, n1, n2, rect, pt };
}
export const isLandingStair = (p: Pick<WhFloorPart, "kind" | "style">) => p.kind === "stairs" && partStyle(p) === "landing";
/** พื้นที่ที่บันไดกินจริง — ตัว L = 2 สี่เหลี่ยม (มุมว่างวางของได้) · แบบอื่น = กรอบเดียว */
export function stairFootprint(p: Pick<WhFloorPart, "kind" | "style" | "pos_x" | "pos_y" | "width" | "depth" | "stair">): Rect[] {
  const box = { pos_x: p.pos_x, pos_y: p.pos_y, width: p.width, depth: p.depth };
  if (!isLandingStair(p)) return [box];
  const g = stairGeom(p);
  if (g.shape === "u") return [box];
  return [g.rect(0, 0, g.run1, g.land), g.rect(g.run1, 0, g.land, g.wid)];
}
/** ช่องบันไดชั้นบน: ราวกันตกรอบช่อง (เว้นขอบที่บันไดขึ้นมาถึง) — เส้น [x1,y1,x2,y2] · ตามรูปช่องจริง (stairHoleRects) */
export function stairHoleRails(p: StairP): [number, number, number, number][] {
  const arr = stairArrival(p);
  const onArr = (q: [number, number, number, number]) => !!arr && (arr[0] === arr[2]
    ? Math.abs(q[0] - arr[0]) < 1e-3 && Math.abs(q[2] - arr[0]) < 1e-3 && Math.min(q[1], q[3]) >= Math.min(arr[1], arr[3]) - 1e-3 && Math.max(q[1], q[3]) <= Math.max(arr[1], arr[3]) + 1e-3
    : Math.abs(q[1] - arr[1]) < 1e-3 && Math.abs(q[3] - arr[1]) < 1e-3 && Math.min(q[0], q[2]) >= Math.min(arr[0], arr[2]) - 1e-3 && Math.max(q[0], q[2]) <= Math.max(arr[0], arr[2]) + 1e-3);
  return mergeSegs(rectsOutlineSegs(stairHoleRects(p)).filter((q) => !onArr(q)));
}
/** เส้นขั้นบันไดที่มองเห็นในช่องชั้นบน (แผ่นบาง) — เฉพาะขั้นที่อยู่ในช่อง */
export function stairHoleSteps(p: StairP): Rect[] {
  if (partStyle(p) === "lift") return [];
  const cut = (p.rise ?? STOREY_H) - HEADROOM, out: Rect[] = [];
  for (const f of stairFlights(p).flights) {
    const st = flightSteps(f).filter((x) => x.top > cut + 1e-6);
    for (let i = 1; i < st.length; i++) {
      const r = st[i].r, x = f.dir === "x+" ? r.pos_x : f.dir === "x-" ? r.pos_x + r.width : 0, y = f.dir === "y+" ? r.pos_y : f.dir === "y-" ? r.pos_y + r.depth : 0;
      out.push(f.dir[0] === "x" ? { pos_x: x - 0.015, pos_y: r.pos_y, width: 0.03, depth: r.depth } : { pos_x: r.pos_x, pos_y: y - 0.015, width: r.width, depth: 0.03 });
    }
  }
  return out;
}
/** ด้านที่ขึ้นมาถึงชั้นบน (ปลายสูงของบันได) — บันไดสูงขึ้นตามด้านยาว จาก pos ไปปลาย */
export const stairTopEdge = (p: Pick<WhFloorPart, "width" | "depth" | "stair">): "n" | "s" | "e" | "w" => (stairVertical(p) ? (p.stair?.rev ? "n" : "s") : p.stair?.rev ? "w" : "e");
// ── บันไดโปร่ง/ทึบ/ห้องใต้บันได · ชานพักบนเสา (ใต้วางของได้) · ช่องพื้นชั้นบนเฉพาะที่ต้องเปิด (2026-12-11 · ความหมาย AB + ข้อเสนอ 1-4) ──
/** ความสูงชั้นถึงชั้น (ม.) — เท่ากับ FLOOR_H ของภาพ 3D · ระยะเหนือหัวขั้นต่ำ */
export const STOREY_H = 3;
export const FLOOR_H_LIMIT = [1.5, 8] as const;
/** ความสูงพื้นถึงพื้นของชั้น (ม.) — ไม่ได้ตั้ง = STOREY_H */
export const floorHeight = (f: Pick<WhFloor, "height_m"> | null | undefined): number => (f?.height_m != null && Number(f.height_m) > 0 ? Number(f.height_m) : STOREY_H);
/** ระดับพื้นของแต่ละชั้น (ล่าง→บน) เมื่อวางซ้อนจริง · ตัวสุดท้าย = ความสูงรวม */
export function floorBases(floors: Pick<WhFloor, "height_m">[]): number[] {
  const out = [0];
  for (const f of floors) out.push(Math.round((out[out.length - 1] + floorHeight(f)) * 1000) / 1000);
  return out;
}
/** ปรับ k ชั้นแรกให้สูงรวมเท่า total โดยคงสัดส่วนเดิม (เศษปัดลงชั้นสุดท้าย) · เกินช่วงที่ตั้งได้ = null */
export function fitFloorHeights(floors: Pick<WhFloor, "id" | "height_m">[], k: number, total: number): Record<string, number> | null {
  const list = floors.slice(0, k), sum = list.reduce((a, f) => a + floorHeight(f), 0);
  if (!list.length || list.length < k || !(total > 0)) return null;
  const out: Record<string, number> = {};
  let left = Math.round(total * 100);
  list.forEach((f, i) => { const v = i === k - 1 ? left : Math.round((floorHeight(f) / sum) * total * 100); left -= v; out[f.id] = v / 100; });
  return Object.values(out).every((v) => v >= FLOOR_H_LIMIT[0] && v <= FLOOR_H_LIMIT[1]) ? out : null;
}
/** ติดความสูงชั้นไปกับบันได (rise · ไม่บันทึก) → รูปทรง/ช่องพื้น/ที่ว่างใต้บันไดคิดตามชั้นจริง */
function withRise(f: WhFloor | null | undefined, parts: WhFloorPart[]): WhFloorPart[] {
  const h = f?.height_m != null ? floorHeight(f) : undefined;
  return parts.some((p) => p.kind === "stairs" && p.rise !== h) ? parts.map((p) => (p.kind === "stairs" && p.rise !== h ? { ...p, rise: h } : p)) : parts;
}
export const HEADROOM = 2.1;
/** ความหนาชานพัก (พื้น+คาน) · ใต้ลูกขั้นถึงท้องแม่บันได — ใช้คิดที่ว่างข้างใต้ */
export const LANDING_SLAB = 0.2;
export const STAIR_UNDER = 0.3;
export type StairBody = "solid" | "open" | "room";
export type StairRail = "steel" | "glass" | "none";
type StairP = Pick<WhFloorPart, "kind" | "style" | "pos_x" | "pos_y" | "width" | "depth" | "stair" | "rise">;
export const stairBody = (p: Pick<WhFloorPart, "style" | "stair" | "kind">): StairBody => (partStyle(p) === "ramp" || partStyle(p) === "lift" ? "solid" : p.stair?.body ?? "solid");
export const stairRail = (p: Pick<WhFloorPart, "stair">): StairRail => p.stair?.rail ?? "steel";
export type StairDir = "x+" | "x-" | "y+" | "y-";
/** ช่วงบันได: สี่เหลี่ยม · ทิศที่สูงขึ้น · ความสูงต้น/ปลาย · จำนวนขั้น */
export type StairFlight = { r: Rect; dir: StairDir; z0: number; z1: number; n: number };
export type StairLanding = { r: Rect; z: number };
/** แตกบันไดเป็นช่วง + ชานพัก (พิกัดผัง · ความสูงจริง) — ใช้ร่วมกันทั้งภาพ 3D · ช่องชั้นบน · ที่ว่างใต้บันได */
export function stairFlights(p: StairP, rise = p.rise ?? STOREY_H): { flights: StairFlight[]; landings: StairLanding[] } {
  const box = { pos_x: p.pos_x, pos_y: p.pos_y, width: p.width, depth: p.depth };
  const st = partStyle(p);
  if (st === "landing") {
    const g = stairGeom(p), zl = rise * g.n1 / (g.n1 + g.n2);
    const fw: StairDir = g.vertical ? "y+" : "x+", bk: StairDir = g.vertical ? "y-" : "x-", al = g.rev ? bk : fw, alBack = g.rev ? fw : bk;
    const ac: StairDir = g.vertical ? (g.hi ? "x+" : "x-") : (g.hi ? "y+" : "y-");
    if (g.shape === "u") return {
      flights: [{ r: g.rect(0, 0, g.run1, g.half), dir: al, z0: 0, z1: zl, n: g.n1 }, { r: g.rect(0, g.half, g.run2, g.half), dir: alBack, z0: zl, z1: rise, n: g.n2 }],
      landings: [{ r: g.rect(g.run1, 0, g.land, g.wid), z: zl }],
    };
    return {
      flights: [{ r: g.rect(0, 0, g.run1, g.land), dir: al, z0: 0, z1: zl, n: g.n1 }, { r: g.rect(g.run1, g.land, g.land, g.run2), dir: ac, z0: zl, z1: rise, n: g.n2 }],
      landings: [{ r: g.rect(g.run1, 0, g.land, g.land), z: zl }],
    };
  }
  const vertical = stairVertical(p), len = vertical ? p.depth : p.width;
  const n = st === "ramp" ? Math.max(8, Math.min(40, Math.round(len / 0.15))) : Math.max(3, Math.min(16, Math.round(len / 0.28)));
  return { flights: [{ r: box, dir: `${vertical ? "y" : "x"}${p.stair?.rev ? "-" : "+"}`, z0: 0, z1: rise, n }], landings: [] };
}
/** ขั้นแต่ละขั้นของช่วง (ไล่จากต่ำไปสูง) + ความสูงหน้าขั้น */
export function flightSteps(f: StairFlight): { r: Rect; top: number }[] {
  const along = f.dir[0] === "x" ? f.r.width : f.r.depth, st = along / f.n, out: { r: Rect; top: number }[] = [];
  for (let i = 0; i < f.n; i++) {
    const off = f.dir[1] === "+" ? i * st : along - (i + 1) * st;
    const r = f.dir[0] === "x" ? { pos_x: f.r.pos_x + off, pos_y: f.r.pos_y, width: st, depth: f.r.depth } : { pos_x: f.r.pos_x, pos_y: f.r.pos_y + off, width: f.r.width, depth: st };
    out.push({ r, top: f.z0 + ((i + 1) / f.n) * (f.z1 - f.z0) });
  }
  return out;
}
const unionBox = (rs: Rect[]): Rect => {
  const x0 = Math.min(...rs.map((r) => r.pos_x)), y0 = Math.min(...rs.map((r) => r.pos_y));
  return { pos_x: x0, pos_y: y0, width: Math.max(...rs.map((r) => r.pos_x + r.width)) - x0, depth: Math.max(...rs.map((r) => r.pos_y + r.depth)) - y0 };
};
/** ช่องพื้นชั้นบน: เจาะเฉพาะขั้นที่สูงเกิน (ความสูงชั้น − ระยะเหนือหัว) + ชานพักที่สูงเกิน · ลิฟต์ = ทั้งปล่อง */
export function stairHoleRects(p: StairP, rise = p.rise ?? STOREY_H, headroom = HEADROOM): Rect[] {
  const box = { pos_x: p.pos_x, pos_y: p.pos_y, width: p.width, depth: p.depth };
  if (p.kind !== "stairs" || partStyle(p) === "lift") return [box];
  const cut = rise - headroom, { flights, landings } = stairFlights(p, rise), out: Rect[] = [];
  for (const f of flights) { const st = flightSteps(f).filter((x) => x.top > cut + 1e-6); if (st.length) out.push(unionBox(st.map((x) => x.r))); }
  for (const l of landings) if (l.z > cut + 1e-6) out.push(l.r);
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;   // ตัดเศษทศนิยมลอย (ราว/การชนเทียบขอบได้ตรง)
  return out.length ? out.map((r) => ({ pos_x: r4(r.pos_x), pos_y: r4(r.pos_y), width: r4(r.width), depth: r4(r.depth) })) : [box];
}
/** ขอบที่บันไดขึ้นมาถึงชั้นบน (ปลายสูงของช่วงสุดท้าย) — เส้น [x1,y1,x2,y2] */
export function stairArrival(p: StairP): [number, number, number, number] | null {
  if (partStyle(p) === "lift") return null;
  const fl = stairFlights(p).flights, f = fl[fl.length - 1]; if (!f) return null;
  const { pos_x: x, pos_y: y, width: w, depth: d } = f.r;
  return f.dir === "x+" ? [x + w, y, x + w, y + d] : f.dir === "x-" ? [x, y, x, y + d] : f.dir === "y+" ? [x, y + d, x + w, y + d] : [x, y, x + w, y];
}
/** เส้นขอบรอบรูปที่เกิดจากสี่เหลี่ยมหลายชิ้นรวมกัน (ตัดเส้นภายในทิ้ง) */
export function rectsOutlineSegs(rs: Rect[]): [number, number, number, number][] {
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  const xs = [...new Set(rs.flatMap((r) => [r6(r.pos_x), r6(r.pos_x + r.width)]))].sort((a, b) => a - b);
  const ys = [...new Set(rs.flatMap((r) => [r6(r.pos_y), r6(r.pos_y + r.depth)]))].sort((a, b) => a - b);
  const inside = (cx: number, cy: number) => rs.some((r) => cx > r.pos_x && cx < r.pos_x + r.width && cy > r.pos_y && cy < r.pos_y + r.depth);
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const cy = (ys[j] + ys[j + 1]) / 2, l = i > 0 && inside((xs[i - 1] + xs[i]) / 2, cy), r = i + 1 < xs.length && inside((xs[i] + xs[i + 1]) / 2, cy);
    if (l !== r) out.push([xs[i], ys[j], xs[i], ys[j + 1]]);
  }
  for (let j = 0; j < ys.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, u = j > 0 && inside(cx, (ys[j - 1] + ys[j]) / 2), dn = j + 1 < ys.length && inside(cx, (ys[j] + ys[j + 1]) / 2);
    if (u !== dn) out.push([xs[i], ys[j], xs[i + 1], ys[j]]);
  }
  return out;
}
/** ต่อเส้นตรงที่ชนปลายกันให้เป็นเส้นเดียว */
function mergeSegs(segs: [number, number, number, number][]): [number, number, number, number][] {
  const v = segs.filter((s) => s[0] === s[2]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), h = segs.filter((s) => s[0] !== s[2]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const out: [number, number, number, number][] = [];
  for (const s of v) { const l = out[out.length - 1]; if (l && l[0] === l[2] && l[0] === s[0] && Math.abs(l[3] - s[1]) < 1e-6) l[3] = s[3]; else out.push([...s]); }
  for (const s of h) { const l = out[out.length - 1]; if (l && l[1] === l[3] && l[1] === s[1] && Math.abs(l[2] - s[0]) < 1e-6) l[2] = s[2]; else out.push([...s]); }
  return out;
}
/** เสาใต้ชานพัก 4 มุม (ม.) */
export const LANDING_POST = 0.1;
export const landingPosts = (r: Rect): Rect[] => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => ({ pos_x: r.pos_x + a * (r.width - LANDING_POST), pos_y: r.pos_y + b * (r.depth - LANDING_POST), width: LANDING_POST, depth: LANDING_POST }));
/** ที่บันไดกินบนพื้นชั้นตัวเอง + ที่ว่างข้างใต้ (clear = สูงได้ไม่เกินกี่ ม. · ไม่มี = ห้ามวางทับเลย)
 *  ทึบ = ใต้ช่วงบันไดทึบถึงพื้น · โปร่ง/ห้อง = ใต้ลูกขั้นวางของเตี้ยได้ · ชานพัก = แผ่นบนเสา ใต้วางของได้ (เสาห้ามทับ) */
export function stairBlockers(p: StairP): (Rect & { clear?: number })[] {
  const box = { pos_x: p.pos_x, pos_y: p.pos_y, width: p.width, depth: p.depth };
  if (partStyle(p) === "lift") return [box];
  const body = stairBody(p), { flights, landings } = stairFlights(p), out: (Rect & { clear?: number })[] = [];
  for (const f of flights) {
    if (body === "solid") { out.push(f.r); continue; }
    flightSteps(f).forEach((x, i) => out.push({ ...x.r, clear: Math.max(0, Math.round((f.z0 + (i / f.n) * (f.z1 - f.z0) - STAIR_UNDER) * 100) / 100) }));
  }
  for (const l of landings) { out.push({ ...l.r, clear: Math.max(0, Math.round((l.z - LANDING_SLAB) * 100) / 100) }); out.push(...landingPosts(l.r)); }
  return out;
}
/** พื้นที่ห้องใต้บันได = ใต้ช่วงสุดท้าย (ส่วนที่สูงพอยืน) · ใช้สร้างโซนเก็บของทับ */
export function stairRoomRect(p: StairP): Rect | null {
  if (stairBody(p) !== "room") return null;
  const fl = stairFlights(p).flights, f = fl[fl.length - 1];
  return f ? { ...f.r } : null;
}
/** ประตูห้องใต้บันได: กว้าง · สูง (ไม่เกิน) · สูงต่ำสุดที่ยอมให้ทำประตูด้านข้าง */
export const ROOM_DOOR = { w: 0.8, h: 2.0, minH: 1.7 } as const;
export type RoomDoorSide = "l" | "r" | "end";
/** ด้านข้างของช่วงบันได (0 = ขอบพิกัดน้อยของแกนขวาง · 1 = มาก) ที่เป็น "ซ้าย" เมื่อมองจากคนเดินขึ้น */
const leftSideOf = (dir: StairDir): 0 | 1 => (dir === "x+" || dir === "y-" ? 0 : 1);
/** ผนังห้องใต้บันได + ช่องประตู (พิกัดผัง) — ใช้ทั้งภาพ 3D และการลากประตู
 *  face = แถบผนังด้านที่มีประตู · door = ช่องประตู (สี่เหลี่ยมบนผัง) · h = สูงประตู · sides ที่ทำประตูได้ (ข้างที่เตี้ยเกิน = ไม่มี) */
export function stairRoomDoor(p: StairP, rise = p.rise ?? STOREY_H): { side: RoomDoorSide; face: Rect; door: Rect; h: number; u0: number; u1: number; sides: RoomDoorSide[]; flight: StairFlight } | null {
  if (stairBody(p) !== "room") return null;
  const fl = stairFlights(p, rise).flights, f = fl[fl.length - 1]; if (!f) return null;
  const T = 0.04, alongX = f.dir[0] === "x", len = alongX ? f.r.width : f.r.depth, across = alongX ? f.r.depth : f.r.width, st = len / f.n;
  const under = (i: number) => f.z0 + (i / f.n) * (f.z1 - f.z0) - STAIR_UNDER;
  const hEnd = under(f.n - 1);
  // ข้าง: ประตูต้องอยู่ช่วงที่ท้องบันไดสูงพอ (u = ระยะจากปลายต่ำ)
  // ประตูข้างสูงได้มากสุดเท่าที่ยังมีช่วงยาวพอ (2.00 → ลดทีละ 5 ซม. ถึง 1.70 ม.)
  const firstAt = (h: number) => Array.from({ length: f.n }, (_, i) => i).find((i) => under(i) >= h - 1e-6) ?? f.n;
  let dhSide = Math.min(ROOM_DOOR.h, hEnd - 0.05);
  while (dhSide > ROOM_DOOR.minH + 1e-6 && len - firstAt(dhSide) * st < ROOM_DOOR.w + 0.1) dhSide = Math.round((dhSide - 0.05) * 100) / 100;
  const first = firstAt(dhSide);
  const sideOk = dhSide >= ROOM_DOOR.minH - 1e-6 && len - first * st >= ROOM_DOOR.w + 0.1;
  const endOk = hEnd >= ROOM_DOOR.minH && across >= ROOM_DOOR.w + 0.2;
  const sides: RoomDoorSide[] = [...(endOk ? ["end" as const] : []), ...(sideOk ? ["l" as const, "r" as const] : [])];
  if (!sides.length) return null;
  const want = p.stair?.doorSide ?? "end", side = sides.includes(want) ? want : sides[0], t = p.stair?.doorPos ?? 0.5;
  const w = ROOM_DOOR.w, toPlan = (u: number) => (f.dir[1] === "+" ? u : len - u);   // u (จากปลายต่ำ) → ระยะจากขอบต้นของ rect
  if (side === "end") {
    const face = f.dir === "x+" ? { pos_x: f.r.pos_x + f.r.width - T, pos_y: f.r.pos_y, width: T, depth: f.r.depth } : f.dir === "x-" ? { pos_x: f.r.pos_x, pos_y: f.r.pos_y, width: T, depth: f.r.depth }
      : f.dir === "y+" ? { pos_x: f.r.pos_x, pos_y: f.r.pos_y + f.r.depth - T, width: f.r.width, depth: T } : { pos_x: f.r.pos_x, pos_y: f.r.pos_y, width: f.r.width, depth: T };
    const u0 = 0.1, u1 = across - w - 0.1, a = u0 + (u1 - u0) * t;
    const door = alongX ? { ...face, pos_y: face.pos_y + a, depth: w } : { ...face, pos_x: face.pos_x + a, width: w };
    return { side, face, door, h: Math.min(ROOM_DOOR.h, hEnd - 0.05), u0, u1, sides, flight: f };
  }
  const sd = side === "l" ? leftSideOf(f.dir) : (1 - leftSideOf(f.dir)) as 0 | 1;
  const face = alongX ? { pos_x: f.r.pos_x, pos_y: sd ? f.r.pos_y + f.r.depth - T : f.r.pos_y, width: f.r.width, depth: T } : { pos_x: sd ? f.r.pos_x + f.r.width - T : f.r.pos_x, pos_y: f.r.pos_y, width: T, depth: f.r.depth };
  const u0 = first * st, u1 = len - w - 0.05, u = u0 + (u1 - u0) * t;
  const s = Math.min(toPlan(u), toPlan(u + w));
  const door = alongX ? { ...face, pos_x: f.r.pos_x + s, width: w } : { ...face, pos_y: f.r.pos_y + s, depth: w };
  return { side, face, door, h: dhSide, u0, u1, sides, flight: f };
}
/** ลากประตูห้องใต้บันได: จุดกลางที่ลากไปอยู่ (x, y) → ด้าน + ตำแหน่ง 0-1 ที่ใกล้ที่สุด · ทำไม่ได้ = null */
export function stairRoomDoorAt(p: StairP, cx: number, cy: number): { doorSide: RoomDoorSide; doorPos: number } | null {
  const base = stairRoomDoor(p); if (!base) return null;
  let best: { doorSide: RoomDoorSide; doorPos: number; d: number } | null = null;
  for (const side of base.sides) {
    const g = stairRoomDoor({ ...p, stair: { ...(p.stair ?? {}), doorSide: side, doorPos: 0 } })!, f = g.flight, alongX = f.dir[0] === "x";
    const fx = g.face.pos_x + g.face.width / 2, fy = g.face.pos_y + g.face.depth / 2;
    // ตำแหน่งตามแนวผนัง (พิกัดผัง) ของจุดกลางประตู
    const runsX = g.face.width >= g.face.depth;
    const pos = runsX ? cx - g.face.pos_x : cy - g.face.pos_y, dist = runsX ? Math.abs(cy - fy) : Math.abs(cx - fx);
    let t: number;
    if (side === "end") t = (pos - ROOM_DOOR.w / 2 - g.u0) / Math.max(1e-6, g.u1 - g.u0);
    else { const len = alongX ? f.r.width : f.r.depth, uc = f.dir[1] === "+" ? pos : len - pos; t = (uc - ROOM_DOOR.w / 2 - g.u0) / Math.max(1e-6, g.u1 - g.u0); }
    const c = { doorSide: side, doorPos: Math.round(clamp(t, 0, 1) * 1000) / 1000, d: dist };
    if (!best || c.d < best.d) best = c;
  }
  return best ? { doorSide: best.doorSide, doorPos: best.doorPos } : null;
}
/** ความสูงที่ว่างใต้ชานพัก (ม.) · ไม่มีชานพัก = null */
export function underLandingClear(p: StairP): number | null {
  const l = stairFlights(p).landings[0];
  return l ? Math.round((l.z - LANDING_SLAB) * 100) / 100 : null;
}
/** ของชั้นบนที่ทับช่องบันได (ชั้นวาง · วัตถุบนพื้น · เสา/ผนัง) → ชื่อ · ไม่มี = null */
export function upperStairClash(tree: Pick<WhLayoutTree, "floors" | "parts" | "racks" | "items"> & { zones?: WhFloorZone[] }, floorId: string, stair: Rect & Partial<Pick<WhFloorPart, "kind" | "style" | "stair">>): string | null {
  const up = floorNeighbor(tree, floorId, 1); if (!up) return null;
  const fp = stair.kind === "stairs" ? stairHoleRects(stair as WhFloorPart, floorHeight(tree.floors.find((f) => f.id === floorId))) : [stair];   // เฉพาะช่องที่ต้องเจาะจริง (ส่วนที่เหลือเป็นพื้นวางของได้)
  const hit = (x: Rect) => fp.some((f) => rectsOverlap(x, f));
  const rk = tree.racks.find((x) => x.floor_id === up.id && !x.parked && hit(x));
  if (rk) return `ชั้นวาง ${rk.code}`;
  const it = (tree.items ?? []).find((x) => x.floor_id === up.id && !x.parked && !isRaisedWallItem(x) && !ITEM_DEF[x.kind]?.light && hit(x));
  if (it) return `${ITEM_DEF[it.kind]?.label ?? "วัตถุ"}${it.label ? ` ${it.label}` : ""}`;
  const pt = (tree.parts ?? []).find((x) => x.floor_id === up.id && (x.kind === "column" || x.kind === "wall") && hit(x));
  if (pt) return PART_KIND_LABEL[pt.kind];
  const zn = (tree.zones ?? []).find((x) => x.floor_id === up.id && x.kind === "pack" && hit(x));
  return zn ? (zn.label || ZONE_KIND_LABEL.pack) : null;
}
/** ประตูที่ไม่มีบานกวาด (ม้วน/เลื่อน) — ยังเว้นหน้าประตูไว้ แต่ไม่วาดบาน */
export const isSlidingDoor = (p: Pick<WhFloorPart, "kind" | "style">) => p.kind === "door" && (p.style === "roller" || p.style === "steel_sliding" || p.style === "sliding" || p.style === "open");
/** ผนังกระจก: ขอบล่างทึบสูงเท่าไหร่ (กระจกเต็ม = 0 · ครึ่งบน = 1.0 ม.) · ทึบ = null */
export function wallGlassFrom(p: Pick<WhFloorPart, "kind" | "style">): number | null {
  const s = partStyle(p);
  return p.kind !== "wall" || s === "solid" || s === "half" || s === "fence" ? null : s === "glass" ? 0 : s === "smart" ? 1.2 : 1.0;
}
/** ความสูงหน้าต่าง/ประตูเริ่มต้น (ม.) */
export const OPENING_DEFAULT = { window: { sill: 0.8, h: 1.2 }, door: { sill: 0, h: 2.1 } } as const;
/** ช่วงแนวตั้งของช่องเปิด: ขอบล่าง → บนสุด (ม.) */
export function openingVert(p: Pick<WhFloorPart, "kind" | "sill_h" | "height">): { sill: number; top: number } {
  const d = p.kind === "window" ? OPENING_DEFAULT.window : OPENING_DEFAULT.door;
  const sill = p.kind === "window" ? (p.sill_h ?? d.sill) : 0;
  return { sill, top: Math.round((sill + (p.height ?? d.h)) * 1000) / 1000 };
}
/** ปุ่มสำเร็จรูปหน้าต่าง (ข้อเสนอ 2) */
export const WINDOW_PRESETS = [
  { key: "normal", label: "ปกติ", sill: 0.8, h: 1.2 },
  { key: "high", label: "ช่องแสงสูง", sill: 1.8, h: 0.6 },
  { key: "full", label: "บานยาวถึงพื้น", sill: 0, h: 2.1 },
] as const;
export const OPENING_MAX_TOP = 2.8;
export type WhStockZone = { id: string; code: string; name: string; kind: string };

export type WhTrashKind = "site" | "building" | "floor" | "rack" | "zone" | "part" | "item" | "box" | "bin_item";
export type WhTrashItem = { kind: WhTrashKind; id: string; label: string; where: string; deleted_at: string };

export type WhLayoutTree = {
  sites: WhSite[];
  buildings: WhBuilding[];
  floors: WhFloor[];
  racks: WhRack[];
  zones: WhFloorZone[];
  parts: WhFloorPart[];
  /** วัตถุในชั้น (รอบ 2.5: ตู้ ล็อกเกอร์ โต๊ะ ชั้นเลื่อน พาเลท ฯลฯ) */
  items: WhFloorItem[];
};
/** แผนกที่ติดป้ายโซนสีได้ (โซนแผนก) */
export type WhDepartment = { id: string; code: string | null; name: string; name_en: string | null };
export type WhLayoutResponse = WhLayoutTree & {
  stockZones: WhStockZone[];
  /** แผนกที่ใช้งานอยู่ (ตัวเลือกในแผงโซนสี "เป็นโซนของแผนก") */
  departments?: WhDepartment[];
  /** ของเต็มชั้น: คงเหลือของวัตถุดิบที่ม้วนผูกไว้ (sku_id → จำนวนในหน่วยของวัตถุดิบ) · อ่านอย่างเดียว */
  fillStock?: Record<string, number>;
  /** สีกล่องตามประเภทของ (ui_config · lib/warehouse-box-types) */
  boxTypes?: WhBoxType[];
  /** สีที่ตั้งเองของแต่ละโซนสต็อก (warehouse_id → #RRGGBB) · ไม่มี = สีเริ่มต้นตามประเภทโซน */
  zoneColors: Record<string, string>;
  /** เทมเพลตชั้นวางของเรา (ชุดสำเร็จจากระบบ = SYSTEM_RACK_TEMPLATES) */
  templates: WhRackTemplate[];
  /** กล่องทุกใบที่ยังไม่ลบ (กองกล่อง / ในช่องชั้นวาง) + ขนาดกล่องของเรา */
  boxes: WhBox[];
  boxSizes: WhBoxSize[];
  /** ของที่วางตรงในช่องชั้นวาง (ไม่อยู่ในกล่อง) */
  binItems?: WhBinItem[];
  trash: WhTrashItem[];
  canEdit: boolean;
  error: string | null;
};

/** ป้ายโซนพื้น */
export const ZONE_KIND_LABEL: Record<WhZoneKind, string> = {
  lift: "ลิฟต์/บันได", door: "ประตูรับ-ส่งของ", pack: "โต๊ะแพ็ก", aisle: "ทางเดิน", nogo: "ห้ามเข้า", other: "โซนอื่น", paint: "โซนสี", void: "โถงโล่ง",
};
export const ZONE_KIND_EN: Record<WhZoneKind, string> = {
  lift: "Lift / stairs", door: "Loading door", pack: "Packing", aisle: "Aisle", nogo: "No-go", other: "Other zone", paint: "Floor colour zone", void: "Open to below",
};
export const ZONE_KINDS = Object.keys(ZONE_KIND_LABEL) as WhZoneKind[];

/** ขีดจำกัดค่าที่กรอกได้ (ตรงกับ check ในฐานข้อมูล: ระดับ 1-12 · ช่อง 1-20) */
export const LIMITS = { levels: [1, 12], bins: [1, 20], rackSize: [0.5, 30], zoneSize: [0.5, 60], buildingSize: [2, 200], siteSize: [10, 500] } as const;

type Rect = { pos_x: number; pos_y: number; width: number; depth: number };

const EPS = 1e-6;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** ปัดเป็นช่องตาราง (ค่าเริ่ม ครึ่งเมตร) */
export const snap = (v: number, step = 0.5) => Math.round(Math.round(v / step) * step * 1000) / 1000;
/** ช่องตารางที่เลือกได้ (เมตร) = เส้นตารางบนพื้น + ระยะปัดตอนลาก/ลูกศร */
export const SNAP_STEPS = [2, 1, 0.5, 0.25, 0.1] as const;
/** กด Alt ค้าง = ขยับละเอียด (เมตร) */
export const FINE_STEP = 0.05;
const num = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/** สองกรอบทับกันไหม (แค่ขอบชนกัน = ไม่ทับ) */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.pos_x < b.pos_x + b.width - EPS && a.pos_x + a.width > b.pos_x + EPS
    && a.pos_y < b.pos_y + b.depth - EPS && a.pos_y + a.depth > b.pos_y + EPS;
}

/** วางกรอบนี้ได้ไหม: อยู่ในพื้น + ไม่ทับตัวอื่น (ยกเว้นตัวเอง) */
export function canPlace(r: Rect & { id?: string; h?: number }, others: (Rect & { id?: string; clear?: number })[], areaW: number, areaD: number): boolean {
  if (r.pos_x < -EPS || r.pos_y < -EPS || r.pos_x + r.width > areaW + EPS || r.pos_y + r.depth > areaD + EPS) return false;
  const h = placeHeight(r);
  // clear = ที่ว่างข้างใต้ (ใต้ชานพัก/ใต้บันไดโปร่ง) · ของที่รู้ความสูง (h) และเตี้ยพอ = วางลอดได้ · ไม่รู้ความสูง = ถือว่าชน
  return !others.some((o) => !(r.id && o.id === r.id) && rectsOverlap(r, o) && !(h != null && o.clear != null && h <= o.clear + EPS));
}
/** แม่เหล็กขอบ: ลากชิ้น (มุม x, y ยังไม่ปัด) เข้าใกล้ขอบชิ้นอื่น/ผนังพื้นภายใน dist เมตร = ดูดให้ชิดสนิท
 *  (ชิดกัน หรือขอบตรงแนวกัน) · ไม่ใกล้อะไร = ปัดตามตาราง step ตามเดิม
 *  ทำไม: ชิ้นกว้างไม่ลงตัวกับตาราง (เช่น 1.4 ม. บนตาราง 0.5) เดิมวางชิดกันไม่ได้ เหลือช่องหรือทับเสมอ */
export function magnetSnap(r: { x: number; y: number; w: number; d: number }, others: Rect[], areaW: number, areaD: number, step: number, dist: number): { x: number; y: number } {
  const pick = (v: number, cands: number[], fallback: number) => {
    let best = fallback, gap = dist + EPS;
    for (const c of cands) { const g = Math.abs(c - v); if (g < gap) { gap = g; best = c; } }
    return Math.round(best * 1000) / 1000;
  };
  const xs = [0, areaW - r.w], ys = [0, areaD - r.d];
  for (const o of others) {
    if (o.pos_y < r.y + r.d + dist && o.pos_y + o.depth > r.y - dist) xs.push(o.pos_x + o.width, o.pos_x - r.w, o.pos_x, o.pos_x + o.width - r.w);
    if (o.pos_x < r.x + r.w + dist && o.pos_x + o.width > r.x - dist) ys.push(o.pos_y + o.depth, o.pos_y - r.d, o.pos_y, o.pos_y + o.depth - r.d);
  }
  return { x: pick(r.x, xs, snap(r.x, step)), y: pick(r.y, ys, snap(r.y, step)) };
}
/** ความสูงของชิ้นที่กำลังวาง (ม.) — h ที่ส่งมา · ชั้นวาง = ความสูงรวม · ไม่รู้ = undefined (ถือว่าสูงชนทุกอย่าง) */
function placeHeight(r: Rect & { h?: number }): number | undefined {
  const o = r as Rect & { h?: number; levels?: number; level_heights?: number[] | null };
  return typeof o.h === "number" ? o.h : typeof o.levels === "number" ? rackTotalHeight(o as WhRack) : undefined;
}

/** หาที่ว่างแรก (ไล่จากมุมซ้ายบน ทีละ step) — ไม่มี = null */
export function findFreeSpot(w: number, d: number, others: Rect[], areaW: number, areaD: number, step = 0.5): { x: number; y: number } | null {
  for (let y = 0; y + d <= areaD + EPS; y += step) {
    for (let x = 0; x + w <= areaW + EPS; x += step) {
      if (canPlace({ pos_x: x, pos_y: y, width: w, depth: d }, others, areaW, areaD)) return { x, y };
    }
  }
  return null;
}

/** หาที่ว่างที่ใกล้จุด (cx, cy) ที่สุด (วัดจากกลางกรอบ) — ไม่มี = null · ใช้ตอนหมุน/ทำสำเนา/วางแถว */
export function findNearestFreeSpot(w: number, d: number, others: Rect[], areaW: number, areaD: number, cx: number, cy: number, step = 0.5): { x: number; y: number } | null {
  const st = Math.max(step, Math.max(areaW, areaD) / 300);   // พื้นใหญ่มาก = ค้นหยาบลง กันช้า
  const cands: { x: number; y: number; dist: number }[] = [];
  for (let y = 0; y + d <= areaD + EPS; y += st) {
    for (let x = 0; x + w <= areaW + EPS; x += st) {
      const px = snap(x, step), py = snap(y, step);
      if (px + w > areaW + EPS || py + d > areaD + EPS) continue;
      cands.push({ x: px, y: py, dist: Math.hypot(px + w / 2 - cx, py + d / 2 - cy) });
    }
  }
  cands.sort((a, b) => a.dist - b.dist);
  for (const c of cands) if (canPlace({ pos_x: c.x, pos_y: c.y, width: w, depth: d }, others, areaW, areaD)) return { x: c.x, y: c.y };
  return null;
}

/**
 * หมุน 90° รอบจุดกลาง (สลับกว้าง/ลึก) — ชนหรือเกินพื้น = เลื่อนไปที่ว่างใกล้สุด · ไม่มีที่เลย = null
 * (เดิมยึดมุมซ้ายบนไว้ → ตัวที่อยู่ใกล้ขอบหมุนแล้วยื่นออกนอกพื้น กดไม่ได้)
 */
export function rotateRect(r: Rect & { id?: string }, others: (Rect & { id?: string })[], areaW: number, areaD: number, step = 0.5): { pos_x: number; pos_y: number; width: number; depth: number } | null {
  const width = r.depth, depth = r.width;
  const cx = r.pos_x + r.width / 2, cy = r.pos_y + r.depth / 2;
  const pos_x = snap(clamp(cx - width / 2, 0, Math.max(0, areaW - width)), step);
  const pos_y = snap(clamp(cy - depth / 2, 0, Math.max(0, areaD - depth)), step);
  const rest = others.filter((o) => !(r.id && o.id === r.id));
  if (canPlace({ pos_x, pos_y, width, depth }, rest, areaW, areaD)) return { pos_x, pos_y, width, depth };
  const spot = findNearestFreeSpot(width, depth, rest, areaW, areaD, cx, cy, step);
  return spot ? { pos_x: spot.x, pos_y: spot.y, width, depth } : null;
}

/** ระยะว่างรอบกรอบ ถึงของชิ้นใกล้สุดหรือผนัง (เมตร) — โชว์ตัวเลขตอนลาก */
export function gapsAround(r: Rect & { id?: string }, others: (Rect & { id?: string })[], areaW: number, areaD: number): { left: number; right: number; back: number; front: number } {
  let left = r.pos_x, right = areaW - (r.pos_x + r.width), back = r.pos_y, front = areaD - (r.pos_y + r.depth);
  for (const o of others) {
    if (r.id && o.id === r.id) continue;
    const yOver = o.pos_y < r.pos_y + r.depth - EPS && o.pos_y + o.depth > r.pos_y + EPS;
    const xOver = o.pos_x < r.pos_x + r.width - EPS && o.pos_x + o.width > r.pos_x + EPS;
    if (yOver && o.pos_x + o.width <= r.pos_x + EPS) left = Math.min(left, r.pos_x - (o.pos_x + o.width));
    if (yOver && o.pos_x >= r.pos_x + r.width - EPS) right = Math.min(right, o.pos_x - (r.pos_x + r.width));
    if (xOver && o.pos_y + o.depth <= r.pos_y + EPS) back = Math.min(back, r.pos_y - (o.pos_y + o.depth));
    if (xOver && o.pos_y >= r.pos_y + r.depth - EPS) front = Math.min(front, o.pos_y - (r.pos_y + r.depth));
  }
  const f = (v: number) => Math.max(0, Math.round(v * 100) / 100);
  return { left: f(left), right: f(right), back: f(back), front: f(front) };
}

/** ทางเดินแคบ: ช่องว่างระหว่างชั้นวาง 2 ตัวที่หันหน้าเข้าหากัน กว้างกว่า 0 แต่น้อยกว่า minGap (ค่าเริ่ม 1 ม. = รถเข็นผ่านไม่ได้) */
export type AisleWarning = { a: string; b: string; gap: number; x: number; y: number; w: number; d: number };
export function aisleWarnings(rects: (Rect & { id: string })[], minGap = 1, minOverlap = 0.3): AisleWarning[] {
  const out: AisleWarning[] = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    const ox0 = Math.max(a.pos_x, b.pos_x), ox1 = Math.min(a.pos_x + a.width, b.pos_x + b.width);
    const oy0 = Math.max(a.pos_y, b.pos_y), oy1 = Math.min(a.pos_y + a.depth, b.pos_y + b.depth);
    if (ox1 - ox0 >= minOverlap) {   // ซ้อนกันแนวนอน → ช่องว่างแนวลึก
      const [t, u] = a.pos_y <= b.pos_y ? [a, b] : [b, a];
      const gap = u.pos_y - (t.pos_y + t.depth);
      if (gap > EPS && gap < minGap - EPS) out.push({ a: a.id, b: b.id, gap: Math.round(gap * 100) / 100, x: ox0, y: t.pos_y + t.depth, w: ox1 - ox0, d: gap });
    } else if (oy1 - oy0 >= minOverlap) {   // ซ้อนกันแนวลึก → ช่องว่างแนวนอน
      const [t, u] = a.pos_x <= b.pos_x ? [a, b] : [b, a];
      const gap = u.pos_x - (t.pos_x + t.width);
      if (gap > EPS && gap < minGap - EPS) out.push({ a: a.id, b: b.id, gap: Math.round(gap * 100) / 100, x: t.pos_x + t.width, y: oy0, w: gap, d: oy1 - oy0 });
    }
  }
  return out;
}

/** จัดแนวหลายตัว: ชิดซ้าย/ขวา/หลัง/หน้า/กลาง · เว้นระยะเท่ากัน → ตำแหน่งใหม่ (id → x,y) */
export type AlignMode = "left" | "right" | "back" | "front" | "centerX" | "centerY" | "spreadX" | "spreadY";
export function alignRects(rects: (Rect & { id: string })[], mode: AlignMode, step = 0.5): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (rects.length < 2) return out;
  const minX = Math.min(...rects.map((r) => r.pos_x)), maxX = Math.max(...rects.map((r) => r.pos_x + r.width));
  const minY = Math.min(...rects.map((r) => r.pos_y)), maxY = Math.max(...rects.map((r) => r.pos_y + r.depth));
  if (mode === "spreadX" || mode === "spreadY") {
    const sx = mode === "spreadX";
    const list = [...rects].sort((a, b) => (sx ? a.pos_x - b.pos_x : a.pos_y - b.pos_y));
    const total = list.reduce((sum, r) => sum + (sx ? r.width : r.depth), 0);
    const gap = Math.max(0, ((sx ? maxX - minX : maxY - minY) - total) / Math.max(1, list.length - 1));
    let cur = sx ? minX : minY;
    for (const r of list) {
      out.set(r.id, sx ? { x: snap(cur, step), y: r.pos_y } : { x: r.pos_x, y: snap(cur, step) });
      cur += (sx ? r.width : r.depth) + gap;
    }
    return out;
  }
  for (const r of rects) {
    const x = mode === "left" ? minX : mode === "right" ? maxX - r.width : mode === "centerX" ? snap((minX + maxX) / 2 - r.width / 2, step) : r.pos_x;
    const y = mode === "back" ? minY : mode === "front" ? maxY - r.depth : mode === "centerY" ? snap((minY + maxY) / 2 - r.depth / 2, step) : r.pos_y;
    out.set(r.id, { x, y });
  }
  return out;
}

/** วางเป็นแถว: perRow ตัวต่อแถว × rows แถว เว้นทางเดิน aisle ม. ระหว่างแถว → ตำแหน่งสัมพัทธ์จากมุมบล็อก + ขนาดบล็อก */
export function rowBlock(perRow: number, rows: number, w: number, d: number, aisle: number): { cells: { x: number; y: number }[]; w: number; d: number } {
  const cells: { x: number; y: number }[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < perRow; i++) cells.push({ x: snap(i * w, 0.01), y: snap(j * (d + aisle), 0.01) });
  return { cells, w: perRow * w, d: rows * d + Math.max(0, rows - 1) * aisle };
}

/** รหัสช่อง: ตึก-ชั้น-ชั้นวาง-ระดับ-ช่อง เช่น A-2F-A-03-2-1 (ระดับ/ช่องนับจาก 1 · ระดับ 1 = ล่างสุด) */
export function binCode(building: Pick<WhBuilding, "code">, floor: Pick<WhFloor, "name">, rack: Pick<WhRack, "code">, level: number, bin: number): string {
  return `${building.code}-${floor.name}-${rack.code}-${level}-${bin}`;
}

/** รหัสตึกถัดไป: A, B, … Z, AA, AB … (ข้ามรหัสที่มีแล้ว) */
export function nextBuildingCode(existing: string[]): string {
  const used = new Set(existing.map((c) => c.trim().toUpperCase()));
  for (let i = 0; i < 702; i++) {
    const code = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26));
    if (!used.has(code)) return code;
  }
  return `B${existing.length + 1}`;
}

/** ชื่อชั้นอาคารถัดไป: 1F, 2F … (ต่อจากเลขสูงสุดที่มี) */
export function nextFloorName(existing: string[]): string {
  const nums = existing.map((n) => parseInt(n, 10)).filter((n) => Number.isFinite(n));
  return `${(nums.length ? Math.max(...nums) : 0) + 1}F`;
}

/** รหัสชั้นวางถัดไป: R-01, R-02 … (ข้ามที่มีแล้ว · prefix เปลี่ยนได้) */
export function nextRackCode(existing: string[], prefix = "R"): string {
  const used = new Set(existing.map((c) => c.trim().toUpperCase()));
  for (let i = 1; i < 1000; i++) {
    const code = `${prefix}-${String(i).padStart(2, "0")}`;
    if (!used.has(code.toUpperCase())) return code;
  }
  return `${prefix}-${existing.length + 1}`;
}

/** คัดลอกผังชั้น (ชั้นวาง + โซนพื้น + โครงอาคาร) ไปชั้นใหม่ — id ใหม่ทั้งหมด · ยังไม่มีของในช่อง */
export function copyFloorLayout(
  racks: WhRack[], zones: WhFloorZone[], newFloorId: string, newId: () => string, parts: WhFloorPart[] = [], items: WhFloorItem[] = [],
): { racks: WhRack[]; zones: WhFloorZone[]; parts: WhFloorPart[]; items: WhFloorItem[] } {
  return {
    racks: ((ids) => racks.map((r) => ({ ...r, id: ids.get(r.id)!, floor_id: newFloorId, stack_on: r.stack_on ? ids.get(r.stack_on) ?? null : null })))(new Map(racks.map((r) => [r.id, newId()]))),   // ชั้นซ้อนชี้ชั้นล่างตัวใหม่
    zones: zones.map((z) => ({ ...z, id: newId(), floor_id: newFloorId })),
    // เสาต่อทุกชั้นโผล่ที่ชั้นใหม่อยู่แล้ว (ไม่คัดลอกซ้ำ) · เสาช่วงชั้น → สำเนาเป็นเสาชั้นเดียว
    parts: parts.filter((p) => p.span !== "all").map((p) => ({ ...p, id: newId(), floor_id: newFloorId, ...(p.span ? { span: null } : {}) })),
    items: items.map((x) => ({ ...x, id: newId(), floor_id: newFloorId })),
  };
}

// ── ทำความสะอาดค่าที่ส่งเข้ามา (ใช้ฝั่ง API ก่อนบันทึก) ───────────────────────
const text = (v: unknown, max: number, fallback: string) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s || fallback;
};

export function cleanSite(v: Partial<WhSite>): Omit<WhSite, "id"> {
  return {
    name: text(v.name, 80, "สาขาหลัก"),
    sort: Math.round(num(v.sort, 0)),
    grid_w: clamp(num(v.grid_w, 40), LIMITS.siteSize[0], LIMITS.siteSize[1]),
    grid_d: clamp(num(v.grid_d, 28), LIMITS.siteSize[0], LIMITS.siteSize[1]),
    decor: cleanDecor(v.decor),
    north_deg: ((Math.round(num(v.north_deg, 0)) % 360) + 360) % 360,
  };
}
export function cleanBuilding(v: Partial<WhBuilding>): Omit<WhBuilding, "id" | "site_id"> {
  return {
    code: text(v.code, 8, "A").toUpperCase(),
    name: text(v.name, 80, `ตึก ${text(v.code, 8, "A")}`),
    pos_x: Math.max(0, num(v.pos_x, 0)), pos_y: Math.max(0, num(v.pos_y, 0)),
    width: clamp(num(v.width, 12), LIMITS.buildingSize[0], LIMITS.buildingSize[1]),
    depth: clamp(num(v.depth, 8), LIMITS.buildingSize[0], LIMITS.buildingSize[1]),
    sort: Math.round(num(v.sort, 0)),
    north_deg: ((Math.round(num(v.north_deg, 0)) % 360) + 360) % 360,
    style: cleanBuildingStyle(v.style),
  };
}
export function cleanFloor(v: Partial<WhFloor>): Omit<WhFloor, "id" | "building_id"> {
  const h = v.height_m == null ? null : Math.round(clamp(num(v.height_m, STOREY_H), FLOOR_H_LIMIT[0], FLOOR_H_LIMIT[1]) * 100) / 100;
  return { name: text(v.name, 12, "1F"), sort: Math.round(num(v.sort, 0)), height_m: h };
}
/** ความสูงต่อระดับเริ่มต้น (เมตร) */
export const DEFAULT_LEVEL_H = 0.45;
export const LEVEL_H_LIMIT = [0.15, 3] as const;
/** ความสูงแต่ละระดับของชั้นวาง (ล่าง→บน) — ไม่ได้ตั้ง/จำนวนไม่ตรง = เท่ากันหมด */
export function rackLevelHeights(r: Pick<WhRack, "levels" | "level_heights">): number[] {
  const h = r.level_heights;
  if (Array.isArray(h) && h.length === r.levels && h.every((x) => Number.isFinite(x) && x > 0)) return h;
  return Array.from({ length: r.levels }, () => DEFAULT_LEVEL_H);
}
/** ขาตั้งใต้ระดับล่าง + แผ่นบนสุด (ม.) — ความสูงรวมชั้นวาง = ผลรวมทุกระดับ + ส่วนนี้ (ตรงกับภาพ 3D) */
export const RACK_FRAME_H = 0.11;
/** ความสูงรวมของชั้นวาง (ม.) */
export const rackTotalHeight = (r: Pick<WhRack, "levels" | "level_heights">) => Math.round((RACK_FRAME_H + rackLevelHeights(r).reduce((s, h) => s + h, 0)) * 1000) / 1000;
/** ความสูงรวมต่ำสุด/สูงสุดที่ตั้งได้ตามจำนวนระดับ */
export const rackTotalLimit = (levels: number): [number, number] => [Math.round((levels * LEVEL_H_LIMIT[0] + RACK_FRAME_H) * 100) / 100, Math.min(6, Math.round((levels * LEVEL_H_LIMIT[1] + RACK_FRAME_H) * 100) / 100)];
/** ปุ่มความสูงสำเร็จรูป (ม.) — เจ้าของเลือกข้อเสนอ 4 (2026-12-07) */
export const RACK_HEIGHT_PRESETS = [1.5, 1.8, 2.0, 2.4] as const;
/** ตั้งความสูงรวม → แบ่งให้แต่ละระดับตามสัดส่วนเดิม (เจ้าของเลือกแบบ A) · ปัดทีละ 1 ซม. · เศษไปไว้ระดับบน · ทุกระดับเท่าค่าเริ่ม = null */
export function levelHeightsForTotal(r: Pick<WhRack, "levels" | "level_heights">, total: number): number[] | null {
  const cur = rackLevelHeights(r);
  const [lo, hi] = rackTotalLimit(r.levels);
  const target = Math.round((Math.min(hi, Math.max(lo, total)) - RACK_FRAME_H) * 100);   // หน่วย ซม.
  const sum = cur.reduce((s, h) => s + h, 0);
  const cm = cur.map((h) => Math.min(LEVEL_H_LIMIT[1] * 100, Math.max(LEVEL_H_LIMIT[0] * 100, Math.round((h / sum) * target))));
  let left = target - cm.reduce((s, h) => s + h, 0);
  // เศษเกลี่ยทีละ 1 ซม. จากระดับบนลงล่าง (ไม่กองไว้ระดับเดียว) · ติดขอบเขตแล้วข้าม
  for (let guard = 0; left !== 0 && guard < 2000; guard++) {
    let moved = false;
    for (let i = cm.length - 1; left !== 0 && i >= 0; i--) {
      const d = left > 0 ? 1 : -1;
      if (cm[i] + d > LEVEL_H_LIMIT[1] * 100 || cm[i] + d < LEVEL_H_LIMIT[0] * 100) continue;
      cm[i] += d; left -= d; moved = true;
    }
    if (!moved) break;
  }
  const next = cm.map((x) => x / 100);
  return next.every((x) => Math.abs(x - DEFAULT_LEVEL_H) < 1e-6) ? null : next;
}
/** หน่วยความยาวที่ผู้ใช้เลือกดู/กรอก (ในระบบเก็บเป็นเมตรเสมอ · เจ้าของเลือก 2026-12-07) · step = ปุ่ม −/+ ขยับทีละ (หน่วยนั้น) */
export type LenUnit = "mm" | "cm" | "m";
export const LEN_UNITS: Record<LenUnit, { f: number; label: string; step: number }> = {
  mm: { f: 1000, label: "มม.", step: 10 }, cm: { f: 100, label: "ซม.", step: 5 }, m: { f: 1, label: "ม.", step: 0.1 },
};
export const isLenUnit = (v: unknown): v is LenUnit => v === "mm" || v === "cm" || v === "m";
/** เมตร → ตัวเลขในหน่วยที่เลือก (ปัด 1 ซม. กันเศษทศนิยม) */
export const toLenUnit = (m: number, u: LenUnit) => Math.round(Math.round(m * 100) * LEN_UNITS[u].f) / 100;
/** ตัวเลขในหน่วยที่เลือก → เมตร (ปัด 1 ซม.) */
export const fromLenUnit = (v: number, u: LenUnit) => Math.round((v / LEN_UNITS[u].f) * 100) / 100;
/** ปรับรายการความสูงเมื่อเปลี่ยนจำนวนระดับ (ตัดบน / เติมบนด้วยค่าของระดับบนสุด) · ทุกระดับเท่าค่าเริ่ม = null */
export function resizeLevelHeights(r: Pick<WhRack, "levels" | "level_heights">, levels: number): number[] | null {
  const cur = rackLevelHeights(r);
  const next = Array.from({ length: levels }, (_, i) => cur[i] ?? cur[cur.length - 1] ?? DEFAULT_LEVEL_H);
  return next.every((x) => Math.abs(x - DEFAULT_LEVEL_H) < 1e-6) ? null : next;
}
const HEX_RE = /^#[0-9a-f]{6}$/i;
export const isHexColor = (v: unknown): v is string => typeof v === "string" && HEX_RE.test(v);

export function cleanRack(v: Partial<WhRack>): Omit<WhRack, "id" | "floor_id"> {
  const levels = Math.round(clamp(num(v.levels, 4), LIMITS.levels[0], LIMITS.levels[1]));
  const lh = Array.isArray(v.level_heights) && v.level_heights.length === levels
    ? v.level_heights.map((x) => Math.round(clamp(num(x, DEFAULT_LEVEL_H), LEVEL_H_LIMIT[0], LEVEL_H_LIMIT[1]) * 100) / 100)
    : null;
  return {
    code: text(v.code, 16, "R-01"),
    pos_x: Math.max(0, num(v.pos_x, 0)), pos_y: Math.max(0, num(v.pos_y, 0)),
    width: clamp(num(v.width, 3), LIMITS.rackSize[0], LIMITS.rackSize[1]),
    depth: clamp(num(v.depth, 1), LIMITS.rackSize[0], LIMITS.rackSize[1]),
    levels,
    bins: Math.round(clamp(num(v.bins, 3), LIMITS.bins[0], LIMITS.bins[1])),
    warehouse_id: typeof v.warehouse_id === "string" && v.warehouse_id ? v.warehouse_id : null,
    color: isHexColor(v.color) ? v.color.toUpperCase() : null,
    level_heights: lh && lh.some((x) => Math.abs(x - DEFAULT_LEVEL_H) > 1e-6) ? lh : null,
    parked: v.parked === true,
    wheels: cleanWheels(v.wheels),
    fill: cleanFill(v.fill, levels, Math.round(clamp(num(v.bins, 3), LIMITS.bins[0], LIMITS.bins[1]))),
    stack_on: typeof v.stack_on === "string" && /^[0-9a-f-]{36}$/i.test(v.stack_on) ? v.stack_on : null,
    stack_align: typeof v.stack_on === "string" && isStackAlign(v.stack_align) ? v.stack_align : null,
    top_usable: v.top_usable === true,
  };
}
export function cleanZone(v: Partial<WhFloorZone>): Omit<WhFloorZone, "id" | "floor_id"> {
  const kind = ZONE_KINDS.includes(v.kind as WhZoneKind) ? (v.kind as WhZoneKind) : "other";
  const styles = ZONE_STYLES[kind];
  return {
    label: text(v.label, 40, ZONE_KIND_LABEL[kind]),
    kind,
    style: styles && styles.some((x) => x.v === v.style) ? (v.style as string) : null,
    pos_x: Math.max(0, num(v.pos_x, 0)), pos_y: Math.max(0, num(v.pos_y, 0)),
    width: clamp(num(v.width, 3), LIMITS.zoneSize[0], LIMITS.zoneSize[1]),
    depth: clamp(num(v.depth, 2), LIMITS.zoneSize[0], LIMITS.zoneSize[1]),
    color: kind === "paint" && isHexColor(v.color) ? v.color.toUpperCase() : null,
    warehouse_id: kind === "paint" && typeof v.warehouse_id === "string" && UUID_RE.test(v.warehouse_id) ? v.warehouse_id : null,
    speed_role: kind === "paint" && (v.speed_role === "fast" || v.speed_role === "slow") ? v.speed_role : null,
    department_id: kind === "paint" && typeof v.department_id === "string" && UUID_RE.test(v.department_id) ? v.department_id : null,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

// ── สีตามประเภทโซนสต็อก (kind ของ erp_playground_warehouses) ─────────────────
/** [บน, ข้าง, เข้ม] — ใช้ทั้งภาพ 3D และป้ายในแผงข้าง */
export const STOCK_KIND_COLOR: Record<string, { label: string; tone: [string, string, string] }> = {
  fg:      { label: "สินค้าสำเร็จ", tone: ["#9FE1CB", "#5DCAA5", "#1D9E75"] },
  raw:     { label: "วัตถุดิบ",     tone: ["#FAC775", "#EF9F27", "#BA7517"] },
  wip:     { label: "ระหว่างผลิต",  tone: ["#B5D4F4", "#85B7EB", "#378ADD"] },
  scrap:   { label: "ของเสีย",      tone: ["#F7C1C1", "#F09595", "#E24B4A"] },
  sales:   { label: "คลังขาย",      tone: ["#CECBF6", "#AFA9EC", "#7F77DD"] },
  general: { label: "ทั่วไป",       tone: ["#E4E2DA", "#C9C7BE", "#A9A79F"] },
};
export const NO_ZONE_TONE: [string, string, string] = ["#E4E2DA", "#C9C7BE", "#A9A79F"];
export function stockZoneTone(z: WhStockZone | null | undefined): [string, string, string] {
  return z ? (STOCK_KIND_COLOR[z.kind] ?? STOCK_KIND_COLOR.general).tone : NO_ZONE_TONE;
}

/** สีหลักของโซนสต็อก: ที่ตั้งเอง (zoneColors) ก่อน · ไม่มี = สีเริ่มต้นตามประเภทโซน */
export function stockZoneColor(z: WhStockZone | null | undefined, zoneColors: Record<string, string> = {}): string {
  if (!z) return NO_ZONE_TONE[1];
  return zoneColors[z.id] ?? stockZoneTone(z)[1];
}
/** สีของชั้นวาง: สีเฉพาะตัว → สีโซน → สีกลาง (เจ้าของเลือก "ตามโซน + ทับสีรายตัวได้" 2026-12-02) */
export function rackColor(r: Pick<WhRack, "color">, z: WhStockZone | null | undefined, zoneColors: Record<string, string> = {}): string {
  return isHexColor(r.color) ? r.color : stockZoneColor(z, zoneColors);
}
/** ทำสีอ่อน (amt > 0 ผสมขาว) / เข้ม (amt < 0 ผสมดำ) · amt -1..1 */
export function shade(hex: string, amt: number): string {
  if (!isHexColor(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)));
  return `#${ch.map((c) => clamp(c, 0, 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
/** สีให้เลือก (ชั้นวาง/โซน) */
export const COLOR_SWATCHES = ["#888780", "#5F5E5A", "#378ADD", "#185FA5", "#1D9E75", "#5DCAA5", "#EF9F27", "#BA7517", "#D85A30", "#E24B4A", "#7F77DD", "#D4537E"] as const;

/** จำนวนช่องทั้งหมดของชั้น/ตึก (ไว้โชว์สรุป) */
export const rackBinCount = (r: Pick<WhRack, "levels" | "bins">) => r.levels * r.bins;

// ══ รอบ 2 (2026-12-02): โครงอาคาร · เทมเพลตชั้นวาง · ประวัติผังชั้น ══════════════════

// ── โครงอาคาร ─────────────────────────────────────────────────────────────────
export const PART_KIND_LABEL: Record<WhPartKind, string> = { wall: "ผนัง", column: "เสา", door: "ประตู", window: "หน้าต่าง", stairs: "บันได", gap: "ช่องโล่ง" };
export const PART_KINDS = Object.keys(PART_KIND_LABEL) as WhPartKind[];
/** ความหนาผนัง (เมตร) — ผนังรอบตึกอยู่นอกพื้น (−WALL_T..0 และ กว้าง..กว้าง+WALL_T) ไม่กินที่วางของ */
export const WALL_T = 0.2;
/** ขนาดเริ่มต้นตอนเพิ่ม (กว้าง × ลึก) */
export const PART_DEFAULT: Record<WhPartKind, { w: number; d: number }> = {
  wall: { w: 3, d: WALL_T }, column: { w: 0.4, d: 0.4 }, door: { w: 1, d: WALL_T }, window: { w: 1.2, d: WALL_T }, stairs: { w: 1.2, d: 3 }, gap: { w: 2, d: WALL_T },
};
/** ช่องเปิดบนแนวผนัง: ประตู · หน้าต่าง · ช่องโล่ง (ยางลบเจาะผนังรอบตึก = ไม่มีผนังช่วงนั้น · 2026-12-09) */
export const isOpening = (k: WhPartKind) => k === "door" || k === "window" || k === "gap";
/** ระยะเปิดประตูที่ต้องเว้นว่าง (ด้านในตึก · ผนังภายใน = ทั้ง 2 ฝั่ง) */
export const DOOR_SWING_MAX = 1.2;
/** ประตูที่ไม่มีบานเหวี่ยง (ม้วน/เลื่อน/ช่องโล่ง): เว้นแค่ทางเดินผ่าน */
export const DOOR_SLIDE_CLEAR = 0.6;

/** แนวผนัง: ผนังรอบตึก 4 ด้าน (side = ด้านไหน) + ผนังภายใน (side null) */
export type WallSeg = { id: string; x: number; y: number; w: number; d: number; horiz: boolean; side: "n" | "s" | "e" | "w" | null };
export function wallSegments(parts: Pick<WhFloorPart, "id" | "kind" | "pos_x" | "pos_y" | "width" | "depth">[], W: number, D: number): WallSeg[] {
  const segs: WallSeg[] = [
    { id: "edge:n", x: 0, y: -WALL_T, w: W, d: WALL_T, horiz: true, side: "n" },
    { id: "edge:s", x: 0, y: D, w: W, d: WALL_T, horiz: true, side: "s" },
    { id: "edge:w", x: -WALL_T, y: 0, w: WALL_T, d: D, horiz: false, side: "w" },
    { id: "edge:e", x: W, y: 0, w: WALL_T, d: D, horiz: false, side: "e" },
  ];
  for (const p of parts) if (p.kind === "wall") segs.push({ id: p.id, x: p.pos_x, y: p.pos_y, w: p.width, d: p.depth, horiz: p.width >= p.depth, side: null });
  return segs;
}
/** ความยาวช่องเปิด (ประตู/หน้าต่าง) = ด้านยาว */
export const openingLen = (o: Pick<WhFloorPart, "width" | "depth">) => Math.max(o.width, o.depth);
/** ช่องเปิดนี้อยู่บนแนวผนังไหน (ต้องอยู่ในแนวผนังทั้งชิ้น) — ไม่อยู่บนผนังไหนเลย = null */
export function openingSeg(o: Rect & { id?: string; kind?: string }, segs: WallSeg[]): WallSeg | null {
  const len = openingLen(o);
  // ผนังพิเศษ (กระจก ฯลฯ) ที่วาดทับแนวผนังรอบตึก = ประตู/หน้าต่างตรงนั้นเป็นของผนังพิเศษ (เจ้าของขอ 2026-12-18 ติดประตูบนผนังกระจกเต็ม)
  //   ช่องโล่ง (gap) ยังเป็นของผนังรอบตึกเสมอ
  const order = o.kind === "gap" ? segs : [...segs.filter((s) => !s.side), ...segs.filter((s) => s.side)];
  for (const s of order) {
    if (o.id && s.id === o.id) continue;
    if (s.horiz) {
      if (Math.abs(o.depth - s.d) < 0.02 && Math.abs(o.pos_y - s.y) < 0.02 && o.width >= o.depth - EPS && o.pos_x >= s.x - EPS && o.pos_x + len <= s.x + s.w + EPS) return s;
    } else if (Math.abs(o.width - s.w) < 0.02 && Math.abs(o.pos_x - s.x) < 0.02 && o.depth >= o.width - EPS && o.pos_y >= s.y - EPS && o.pos_y + len <= s.y + s.d + EPS) return s;
  }
  return null;
}
/** วางช่องเปิดยาว len ให้ติดแนวผนังที่ใกล้จุด (cx, cy) ที่สุด (เลื่อนไปตามผนัง) — ไม่มีผนังที่ยาวพอ = null */
export function snapOpening(len: number, cx: number, cy: number, segs: WallSeg[], step = 0.1): (Rect & { seg: WallSeg }) | null {
  let best: (Rect & { seg: WallSeg }) | null = null, bestD = Infinity;
  for (const s of segs) {
    const segLen = s.horiz ? s.w : s.d;
    if (segLen < len - EPS) continue;
    if (s.horiz) {
      const x = clamp(snap(cx - len / 2, step), s.x, s.x + s.w - len);
      const dist = Math.abs(cy - (s.y + s.d / 2)) + Math.abs(cx - (x + len / 2));
      if (dist < bestD - 1e-6 || (Math.abs(dist - bestD) <= 1e-6 && !s.side && best?.seg.side)) { bestD = dist; best = { pos_x: Math.round(x * 1000) / 1000, pos_y: s.y, width: len, depth: s.d, seg: s }; }
    } else {
      const y = clamp(snap(cy - len / 2, step), s.y, s.y + s.d - len);
      const dist = Math.abs(cx - (s.x + s.w / 2)) + Math.abs(cy - (y + len / 2));
      if (dist < bestD - 1e-6 || (Math.abs(dist - bestD) <= 1e-6 && !s.side && best?.seg.side)) { bestD = dist; best = { pos_x: s.x, pos_y: Math.round(y * 1000) / 1000, width: s.w, depth: len, seg: s }; }
    }
  }
  return best;
}
/** ประตูอยู่ริมตึกด้านไหน (ผนังรอบตึก หรือผนังที่วาดชิดขอบตึก) · อยู่ข้างใน = null */
export function doorEdge(door: Rect, W: number, D: number): "n" | "s" | "e" | "w" | null {
  if (door.width >= door.depth) return door.pos_y < 0.05 ? "n" : door.pos_y + door.depth > D - 0.05 ? "s" : null;
  return door.pos_x < 0.05 ? "w" : door.pos_x + door.width > W - 0.05 ? "e" : null;
}
/** บานเปิดไปทางไหนบนแปลน: 1 = พิกัดมากขึ้น (ล่าง/ขวา) · -1 = น้อยลง (บน/ซ้าย) */
export function doorDir(door: Rect, swing: DoorSwing, W: number, D: number): 1 | -1 {
  const e = doorEdge(door, W, D), inward = e === "s" || e === "e" ? -1 : 1;
  return (swing.startsWith("in") ? inward : -inward) as 1 | -1;
}
/** พื้นที่เปิดประตูที่ต้องเว้นว่าง (กว้าง = ช่องประตู · ลึก = ไม่เกิน 1.2 ม.) — ประตูไม่อยู่บนผนัง = null */
export function doorClearance(door: Rect & { id?: string; kind?: WhPartKind; style?: string | null; swing?: DoorSwing | null }, segs: WallSeg[], W: number, D: number): Rect | null {
  const s = openingSeg(door, segs); if (!s) return null;
  const slide = !!door.kind && isSlidingDoor({ kind: door.kind, style: door.style });
  const L = openingLen(door), k = Math.min(L, slide ? DOOR_SLIDE_CLEAR : DOOR_SWING_MAX);
  if (door.swing && !slide) {
    // เลือกทิศแล้ว = กันแค่ฝั่งที่บานเปิดไป · เปิดออกนอกตึก = ไม่กินที่ในตึก
    if (door.swing.startsWith("out") && doorEdge(door, W, D)) return null;
    const dir = doorDir(door, door.swing, W, D);
    return s.horiz ? { pos_x: door.pos_x, pos_y: dir > 0 ? s.y + s.d : s.y - k, width: L, depth: k } : { pos_x: dir > 0 ? s.x + s.w : s.x - k, pos_y: door.pos_y, width: k, depth: L };
  }
  if (s.side === "n") return { pos_x: door.pos_x, pos_y: 0, width: L, depth: k };
  if (s.side === "s") return { pos_x: door.pos_x, pos_y: D - k, width: L, depth: k };
  if (s.side === "w") return { pos_x: 0, pos_y: door.pos_y, width: k, depth: L };
  if (s.side === "e") return { pos_x: W - k, pos_y: door.pos_y, width: k, depth: L };
  return s.horiz ? { pos_x: door.pos_x, pos_y: s.y - k, width: L, depth: k * 2 + s.d } : { pos_x: s.x - k, pos_y: door.pos_y, width: k * 2 + s.w, depth: L };
}
/** ของที่ชั้นวางวางทับไม่ได้ (ข้อเสนอ 1): ผนังภายใน · เสา · บันได · พื้นที่เปิดประตู (หน้าต่างไม่กันพื้น) */
export function structureBlockers(parts: WhFloorPart[], W: number, D: number): (Rect & { id: string })[] {
  const segs = wallSegments(parts, W, D);
  const out: (Rect & { id: string })[] = [];
  for (const p of parts) {
    if (p.kind === "window" || p.kind === "gap") continue;
    if (p.kind === "door") { const c = doorClearance(p, segs, W, D); if (c) out.push({ ...c, id: `swing:${p.id}` }); continue; }
    if (p.kind === "stairs" && !p.id.startsWith("hole:")) { for (const r of stairBlockers(p)) out.push({ ...r, id: p.id }); continue; }   // ตัว L = มุมว่างวางของได้ · ใต้ชานพัก/ใต้บันไดโปร่ง = วางของเตี้ยได้ (clear)
    out.push({ id: p.id, pos_x: p.pos_x, pos_y: p.pos_y, width: p.width, depth: p.depth });
  }
  return out;
}
/** วางโครงอาคารชิ้นนี้ได้ไหม: ช่องเปิดต้องอยู่บนผนัง (ประตู: ที่เปิดต้องไม่ทับชั้นวาง) · ชิ้นอื่นต้องอยู่ในพื้น + ไม่ทับชั้นวาง */
export function partFits(p: WhFloorPart, parts: WhFloorPart[], racks: Rect[], W: number, D: number): boolean {
  const others = parts.filter((x) => x.id !== p.id);
  if (isOpening(p.kind)) {
    const segs = wallSegments(others, W, D);
    const seg = openingSeg(p, segs);
    if (!seg) return false;
    if (p.kind === "door") { const c = doorClearance(p, segs, W, D); if (c && racks.some((r) => rectsOverlap(c, r))) return false; }
    // บนผนังพิเศษที่วาดทับแนวผนังรอบตึก: ช่องโล่งของผนังรอบตึกข้างใต้ไม่นับว่าชน (เจ้าของเจอ 2026-12-18 วางประตูบนผนังกระจกไม่ได้)
    const under = (o: WhFloorPart) => !seg.side && o.kind === "gap" && !!openingSeg(o, segs)?.side;
    return !others.some((o) => isOpening(o.kind) && !under(o) && rectsOverlap(o, p));
  }
  if (p.kind === "stairs") {   // ตัว L: มุมว่างมีของได้ · ของเตี้ยใต้ชานพัก/ใต้บันไดโปร่ง = ได้
    const bl = stairBlockers(p);
    return canPlace(p, [], W, D) && racks.every((x) => canPlace({ ...x, id: undefined }, bl, W, D));
  }
  return canPlace(p, racks, W, D);
}
/** "ให้ประตูเปิดอีกฝั่ง": ทิศใหม่ที่ไม่กินที่ avoid และไม่ทับของที่มีอยู่ · บานพับฝั่งเดิม · ทำไม่ได้ (ประตูเลื่อน / อีกฝั่งก็ติด) = null */
export function flipDoorSwing(door: WhFloorPart, avoid: Rect, parts: WhFloorPart[], solids: Rect[], W: number, D: number): DoorSwing | null {
  if (door.kind !== "door" || isSlidingDoor(door)) return null;
  const segs = wallSegments(parts.filter((p) => p.id !== door.id), W, D), hinge = door.swing?.endsWith("2") ? "2" : "1";
  for (const side of ["in", "out"] as const) {
    const swing = `${side}${hinge}` as DoorSwing;
    if (door.swing?.startsWith(side)) continue;
    const np = { ...door, swing }, c = doorClearance(np, segs, W, D);
    if ((!c || !rectsOverlap(c, avoid)) && partFits(np, parts, solids, W, D)) return swing;
  }
  return null;
}
/** ช่องเปิดที่อยู่บนผนังภายในตัวนี้ (ย้าย/ลบผนัง = ประตู/หน้าต่างไปด้วย) */
export function openingsOnWall(wall: WhFloorPart, parts: WhFloorPart[], W: number, D: number): WhFloorPart[] {
  const seg = wallSegments([wall], W, D).find((s) => s.id === wall.id);
  if (!seg) return [];
  return parts.filter((p) => isOpening(p.kind) && openingSeg(p, [seg]) === seg);
}
export function cleanPart(v: Partial<WhFloorPart>): Omit<WhFloorPart, "id" | "floor_id"> {
  const kind = PART_KINDS.includes(v.kind as WhPartKind) ? (v.kind as WhPartKind) : "column";
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return {
    kind, label: String(v.label ?? "").trim().slice(0, 40),
    pos_x: r3(Math.max(-1, num(v.pos_x, 0))), pos_y: r3(Math.max(-1, num(v.pos_y, 0))),
    width: r3(clamp(num(v.width, PART_DEFAULT[kind].w), 0.1, 60)), depth: r3(clamp(num(v.depth, PART_DEFAULT[kind].d), 0.1, 60)),
    ...cleanOpeningHeights(kind, v),
    style: hasStyles(kind) && v.style && (PART_STYLES[kind] as readonly { key: string }[]).some((x) => x.key === v.style) ? String(v.style) : null,
    paint: kind === "wall" || kind === "column" ? cleanPartPaint(v.paint) : null,
    stair: cleanStair(kind, hasStyles(kind) && v.style ? String(v.style) : null, v.stair),
    span: kind === "column" ? cleanPartSpan(v.span) : null,
    swing: kind === "door" && DOOR_SWINGS.includes(v.swing as DoorSwing) ? (v.swing as DoorSwing) : null,
  };
}
/** ช่วงชั้นของเสา: "all" · {from,to} (id ชั้น) · อย่างอื่น = null (ชั้นเดียว) */
export function cleanPartSpan(v: unknown): PartSpan | null {
  if (v === "all") return "all";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>, ok = (x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 64;
    if (ok(o.from) && ok(o.to)) return { from: String(o.from), to: String(o.to) };
  }
  return null;
}
/** ชั้นของตึกเดียวกัน เรียงล่าง→บน */
function buildingFloors(tree: Pick<WhLayoutTree, "floors">, floorId: string): WhFloor[] {
  const f = tree.floors.find((x) => x.id === floorId); if (!f) return [];
  return tree.floors.filter((x) => x.building_id === f.building_id).sort((a, b) => a.sort - b.sort);
}
/** ชั้นที่เสาต้นนี้โผล่ (id ชั้น · เรียงล่าง→บน · มีชั้นต้นทางเสมอ) */
export function spanFloorIds(tree: Pick<WhLayoutTree, "floors">, p: Pick<WhFloorPart, "floor_id" | "kind" | "span">): string[] {
  if (p.kind !== "column" || !p.span) return [p.floor_id];
  const fl = buildingFloors(tree, p.floor_id); if (!fl.length) return [p.floor_id];
  if (p.span === "all") return fl.map((x) => x.id);
  const a = fl.findIndex((x) => x.id === (p.span as { from: string }).from), b = fl.findIndex((x) => x.id === (p.span as { to: string }).to), o = fl.findIndex((x) => x.id === p.floor_id);
  if (a < 0 || b < 0) return [p.floor_id];
  const lo = Math.min(a, b, o), hi = Math.max(a, b, o);
  return fl.slice(lo, hi + 1).map((x) => x.id);
}
/** โครงอาคารที่โผล่บนชั้นนี้ = ของชั้นนี้ + เสาต่อชั้นจากชั้นอื่นในตึกเดียวกัน (ชิ้นเดียวกัน id เดียวกัน — แก้ที่ไหนก็เปลี่ยนทุกชั้น) */
export function partsOnFloor(tree: Pick<WhLayoutTree, "floors" | "parts">, floorId: string): WhFloorPart[] {
  const own = withRise(tree.floors.find((f) => f.id === floorId), (tree.parts ?? []).filter((p) => p.floor_id === floorId));
  const bf = new Set(buildingFloors(tree, floorId).map((x) => x.id));
  const extra = (tree.parts ?? []).filter((p) => p.floor_id !== floorId && p.kind === "column" && p.span && bf.has(p.floor_id) && spanFloorIds(tree, p).includes(floorId));
  return extra.length ? [...own, ...extra] : own;
}
/** ความสูงช่องเปิด: หน้าต่าง ขอบล่าง 0-2.6 · สูง 0.2 ถึง (2.8 - ขอบล่าง) · ประตู สูง 1.5-2.8 · อย่างอื่น = ไม่มี */
export function cleanOpeningHeights(kind: WhPartKind, v: Partial<WhFloorPart>): { sill_h: number | null; height: number | null } {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  if (kind === "window") {
    const sill = v.sill_h == null ? null : r2(clamp(num(v.sill_h, OPENING_DEFAULT.window.sill), 0, 2.6));
    const h = v.height == null ? null : r2(clamp(num(v.height, OPENING_DEFAULT.window.h), 0.2, OPENING_MAX_TOP - (sill ?? OPENING_DEFAULT.window.sill)));
    return { sill_h: sill, height: h };
  }
  if (kind === "door") return { sill_h: null, height: v.height == null ? null : r2(clamp(num(v.height, OPENING_DEFAULT.door.h), 1.5, OPENING_MAX_TOP)) };
  return { sill_h: null, height: null };
}

// ── เทมเพลตชั้นวาง ───────────────────────────────────────────────────────────────
export type WhRackTemplate = {
  id: string; name: string; width: number; depth: number; levels: number; bins: number;
  level_heights: number[] | null; color: string | null; warehouse_id: string | null;
  /** ชุดสำเร็จจากระบบ (แก้/ลบไม่ได้) */
  system?: boolean;
};
const H = (n: number, h: number) => Array.from({ length: n }, () => h);
export const SYSTEM_RACK_TEMPLATES: WhRackTemplate[] = [
  { id: "sys:steel4", name: "ชั้นเหล็ก 4 ระดับ", width: 2, depth: 0.6, levels: 4, bins: 3, level_heights: null, color: null, warehouse_id: null, system: true },
  { id: "sys:steel5", name: "ชั้นเหล็กเล็ก 5 ระดับ", width: 1.5, depth: 0.5, levels: 5, bins: 2, level_heights: H(5, 0.35), color: null, warehouse_id: null, system: true },
  { id: "sys:pallet", name: "ชั้นพาเลท 3 ระดับ", width: 2.7, depth: 1.1, levels: 3, bins: 2, level_heights: H(3, 1.2), color: null, warehouse_id: null, system: true },
  { id: "sys:roll", name: "ชั้นผ้าม้วน 3 ระดับ", width: 3, depth: 0.8, levels: 3, bins: 1, level_heights: H(3, 0.6), color: null, warehouse_id: null, system: true },
  { id: "sys:smallbox", name: "ชั้นกล่องเล็ก 6 ระดับ", width: 1.2, depth: 0.4, levels: 6, bins: 4, level_heights: H(6, 0.3), color: null, warehouse_id: null, system: true },
];
/** คำอธิบายสั้นของเทมเพลต เช่น "2×0.6 ม. · 4 ระดับ × 3 ช่อง" */
export const templateSummary = (t: Pick<WhRackTemplate, "width" | "depth" | "levels" | "bins">) =>
  `${Math.round(t.width * 100) / 100}×${Math.round(t.depth * 100) / 100} ม. · ${t.levels} ระดับ × ${t.bins} ช่อง`;
/** ชั้นวาง → ค่าที่เก็บในเทมเพลต */
export function templateFromRack(r: WhRack, name: string): Omit<WhRackTemplate, "id"> {
  return { name, width: r.width, depth: r.depth, levels: r.levels, bins: r.bins, level_heights: r.level_heights ?? null, color: r.color ?? null, warehouse_id: r.warehouse_id };
}
export function cleanTemplate(v: Partial<WhRackTemplate>): Omit<WhRackTemplate, "id" | "system"> {
  const r = cleanRack({ ...v, code: "T" } as Partial<WhRack>);
  return { name: text(v.name, 60, "เทมเพลตชั้นวาง"), width: r.width, depth: r.depth, levels: r.levels, bins: r.bins, level_heights: r.level_heights ?? null, color: r.color ?? null, warehouse_id: r.warehouse_id };
}

// ── ประวัติผังชั้น (เวอร์ชัน) ──────────────────────────────────────────────────────
export type WhFloorSnapshot = { racks: WhRack[]; zones: WhFloorZone[]; parts: WhFloorPart[]; items?: WhFloorItem[] };
export type WhFloorVersion = {
  id: string; floor_id: string; label: string; auto: boolean; rack_count: number;
  created_at: string; created_by_name: string | null; snapshot: WhFloorSnapshot;
  /** version = ประวัติผัง · draft = ร่างโหมดทดลอง (แก้ snapshot ได้เรื่อย ๆ จนกด "ใช้ผังนี้จริง") */
  kind?: "version" | "draft";
  /** ร่างที่ใช้เป็นผังจริงไปแล้ว */
  applied_at?: string | null;
  updated_at?: string;
};
export function floorSnapshot(tree: Pick<WhLayoutTree, "racks" | "zones" | "parts"> & { items?: WhFloorItem[] }, floorId: string): WhFloorSnapshot {
  return { racks: tree.racks.filter((r) => r.floor_id === floorId), zones: tree.zones.filter((z) => z.floor_id === floorId), parts: (tree.parts ?? []).filter((p) => p.floor_id === floorId), items: (tree.items ?? []).filter((x) => x.floor_id === floorId) };
}
const RACK_KEYS = ["code", "pos_x", "pos_y", "width", "depth", "levels", "bins", "warehouse_id", "color", "level_heights", "parked", "wheels"] as const;
const ZONE_KEYS = ["label", "kind", "pos_x", "pos_y", "width", "depth", "style", "color", "warehouse_id"] as const;
const ITEM_KEYS = ["kind", "label", "pos_x", "pos_y", "width", "depth", "height", "elev", "rot", "color", "levels", "bins", "parked", "watts", "light_zone", "kelvin", "ref", "grp", "grp_label", "grp_src", "bin_cfg", "wheels"] as const;
const PART_KEYS = ["kind", "label", "pos_x", "pos_y", "width", "depth", "sill_h", "height", "style", "paint", "stair", "swing"] as const;
// parked: เวอร์ชันเก่าไม่มีช่องนี้ = ไม่ได้พัก (false) — กันนับว่า "เปลี่ยน" ทุกตัว
const pickKeys = (o: Record<string, unknown>, keys: readonly string[]) => keys.map((k) => { const v = o[k]; return k === "parked" ? !!v : typeof v === "number" ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(Number) : v ?? null; });
/** ลายนิ้วมือของผังชั้น — เท่ากัน = ผังเหมือนเดิม (ไม่จดเวอร์ชันซ้ำ) */
export function snapshotKey(s: WhFloorSnapshot): string {
  const part = <X extends { id: string }>(list: X[], keys: readonly string[]) => [...list].sort((a, b) => a.id.localeCompare(b.id)).map((x) => [x.id, ...pickKeys(x as unknown as Record<string, unknown>, keys)]);
  return JSON.stringify([part(s.racks, RACK_KEYS), part(s.zones, ZONE_KEYS), part(s.parts ?? [], PART_KEYS), part(s.items ?? [], ITEM_KEYS)]);
}
export type SnapshotDiffItem = { kind: "rack" | "zone" | "part" | "item"; id: string; label: string };
/** เทียบผังตอนนี้กับเวอร์ชันที่จะย้อน (ข้อเสนอ 2): ได้คืน · จะหายไป · จะย้าย/เปลี่ยน */
export function diffSnapshot(cur: WhFloorSnapshot, ver: WhFloorSnapshot): { back: SnapshotDiffItem[]; gone: SnapshotDiffItem[]; changed: SnapshotDiffItem[] } {
  const back: SnapshotDiffItem[] = [], gone: SnapshotDiffItem[] = [], changed: SnapshotDiffItem[] = [];
  const run = <X extends { id: string }>(kind: SnapshotDiffItem["kind"], a: X[], b: X[], keys: readonly string[], label: (x: X) => string) => {
    const am = new Map(a.map((x) => [x.id, x])), bm = new Map(b.map((x) => [x.id, x]));
    for (const x of b) {
      const now = am.get(x.id);
      if (!now) back.push({ kind, id: x.id, label: label(x) });
      else if (JSON.stringify(pickKeys(now as unknown as Record<string, unknown>, keys)) !== JSON.stringify(pickKeys(x as unknown as Record<string, unknown>, keys))) changed.push({ kind, id: x.id, label: label(x) });
    }
    for (const x of a) if (!bm.has(x.id)) gone.push({ kind, id: x.id, label: label(x) });
  };
  run("rack", cur.racks, ver.racks, RACK_KEYS, (r) => r.code);
  run("zone", cur.zones, ver.zones, ZONE_KEYS, (z) => z.label);
  run("part", cur.parts ?? [], ver.parts ?? [], PART_KEYS, (p) => p.label || PART_KIND_LABEL[p.kind] || "โครงอาคาร");
  run("item", cur.items ?? [], ver.items ?? [], ITEM_KEYS, (x) => x.label || ITEM_DEF[x.kind]?.label || "วัตถุ");
  return { back, gone, changed };
}

// ══ รอบ 2.5 (2026-12-02): โซนเป็นโมเดล + คลังวัตถุ ═══════════════════════════════

/** แบบย่อยของโซน: ลิฟต์/บันได = บันไดขึ้น/ลง หรือ ลิฟต์ · ทางเดิน = สองทาง/ทางเดียว (ตามแนวยาว) */
export const ZONE_STYLES: Partial<Record<WhZoneKind, { v: string; label: string }[]>> = {
  lift: [{ v: "up", label: "บันไดขึ้น" }, { v: "down", label: "บันไดลง" }, { v: "elevator", label: "ลิฟต์" }],
  aisle: [{ v: "both", label: "เดินได้สองทาง" }, { v: "fwd", label: "ทางเดียว → (ไปทางขวา/หน้า)" }, { v: "back", label: "ทางเดียว ← (ไปทางซ้าย/หลัง)" }],
};

export type WhItemKind =
  | "cabinet" | "glass_cabinet" | "bookcase" | "locker" | "pegboard" | "pc_desk" | "worktable" | "mobile_shelf" | "pallet" | "box_stack"
  | "cart" | "trash_bin" | "scale" | "label_printer" | "chair" | "extinguisher" | "hanger"
  // ตัวกั้น
  | "railing" | "nogo_sign" | "stanchion" | "railing_glass" | "railing_wood"
  // ติดผนัง (เลื่อนตามแนวผนัง · ตั้งความสูงจากพื้น)
  | "wall_pegboard" | "wall_shelf" | "wall_cabinet" | "whiteboard" | "wall_hanger" | "wall_extinguisher"
  // โคมไฟเพดาน (ระบบแสง 2026-12-05)
  | "lamp_tube" | "lamp_panel" | "lamp_highbay"
  // หมวดไฟ (รอบ ③ · 2026-12-10): LED ยาว/รางไฟ · โคมห้อย · ดาวน์ไลท์ · สปอตไลท์
  | "lamp_strip" | "lamp_rail" | "lamp_pendant" | "lamp_downlight" | "lamp_spot"
  | "lamp_wall" | "lamp_under" | "lamp_task" | "lamp_emergency" | "lamp_exit" | "lamp_pole" | "lamp_flood" | "lamp_bollard"
  // คลังกลางร่วมกับแอปจัดร้าน (2026-12-10): ของร้าน (ref = รหัสคลังแอปจัดร้าน) · โมเดล .glb ที่อัปโหลด (ref = id คลังโมเดล)
  | "shop" | "model"
  // คลังเฟอร์นิเจอร์ของคลัง (lib/warehouse-catalog · ref = key) แยกตามการติดตั้ง — ใช้กติกาชน/ดูดผนัง/วางบนโต๊ะของชนิดนั้น
  | "obj" | "obj_table" | "obj_desk" | "obj_wall" | "obj_ceil"
  // กล่องอะไหล่หน้าเปิด (2026-12-11): ตั้ง/ซ้อนเป็นตาราง · แผงแขวนกล่องตั้งพื้น · แผงแขวนกล่องติดผนัง — กล่อง 1 ใบ = 1 ช่องเก็บ
  | "parts_bin" | "louver_panel" | "wall_louver"
  // ราวตะขอหลายชั้น / ราวเข็มขัด (2026-12-16): ชั้นเตี้ยลงไปข้างหน้า · ตะขอแยกจำนวนต่อชั้น · ตะขอ 1 ตัว = 1 ช่องเก็บ (hookCfgOf)
  | "hook_rack";
export type WhFloorItem = {
  id: string; floor_id: string; kind: WhItemKind; label: string;
  pos_x: number; pos_y: number; width: number; depth: number;
  /** สูง (เมตร) */
  height: number;
  /** ยกจากพื้น (เมตร) — ของชิ้นเล็กวางบนโต๊ะ = ความสูงโต๊ะ */
  elev: number;
  /** ตู้เหล็กบานกระจก: จำนวนช่องบานกระจกนับจากบน (ที่เหลือ = บานทึบ) · ไม่ใส่ = ระดับทั้งหมด - 1 */
  glass_levels?: number | null;
  /** โซนสต็อกของตู้/ชั้นเลื่อน (ของในช่องเป็นสต็อกโซนนี้) · ของที่ไม่มีช่อง = null */
  warehouse_id?: string | null;
  /** หันหน้า 0 = หน้า (ล่างของผัง) · 1 = ซ้าย · 2 = หลัง · 3 = ขวา (หมุนทีละ 90°) */
  rot: number;
  /** สี (#RRGGBB) · null = สีเริ่มของชนิด */
  color: string | null;
  /** ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน = ระดับ × ช่อง (ชิ้นอื่น = 1 × 1) */
  levels: number; bins: number;
  /** อยู่ที่พักข้างตึก (เหมือนชั้นวาง · pos นับจากมุมที่พัก) */
  parked?: boolean;
  /** โคมไฟ: กำลังไฟ (วัตต์ LED) · ชิ้นอื่น = null */
  watts?: number | null;
  /** โคมไฟ: ชื่อสวิตช์/โซนไฟ (เปิด-ปิดพร้อมกัน) · ว่าง = ไม่อยู่ในสวิตช์ไหน */
  light_zone?: string | null;
  /** โคมไฟ: สีแสง (เคลวิน) · ว่าง = 4000 (กลาง) */
  kelvin?: number | null;
  /** ของร้าน = รหัสในคลังแอปจัดร้าน · โมเดล = id ในคลังโมเดล · ชิ้นอื่น = null */
  ref?: string | null;
  /** กลุ่ม (แผนร้านทั้งชุด / ชุดสำเร็จรูป): ชิ้นที่ grp เดียวกันย้าย/หมุนพร้อมกัน · null = ชิ้นเดี่ยว */
  grp?: string | null;
  grp_label?: string | null;
  /** ที่มาของกลุ่ม เช่น "shop_plan:<id>" (ปุ่มเปิดในแอปจัดร้าน) */
  grp_src?: string | null;
  /** กล่องอะไหล่/แผงแขวนกล่อง: รูปทรงกล่อง · ป้ายหน้ากล่อง · ชื่อขนาด (ชิ้นอื่น = null) — ดู binCfgOf */
  bin_cfg?: BinCfg | null;
  /** ติดล้อ (2026-12-11) — ลาก/หมุนได้ในหน้าดูผังปกติ · null = ไม่ติดล้อ */
  wheels?: WheelCfg | null;
};
/** ค่าที่ทับค่าตั้งต้นของชนิดตอนหยิบจากคลัง (ของร้าน/โมเดล/ชิ้นปรับได้) — ขนาดเป็นเมตร */
export type ItemOver = { ref?: string; w?: number; d?: number; h?: number; elev?: number; color?: string | null; label?: string; levels?: number; bins?: number; /** เครื่องจักร: เก้าอี้ */ seat?: SeatKind };
type ItemDef = {
  label: string; /** ชื่ออังกฤษ (ว่าง = ใช้ไทย) */ label_en?: string; icon: string; w: number; d: number; h: number; color: string;
  /** มีช่องเก็บของ (รหัสช่อง · ข้อเสนอ 4) */
  storage?: { levels: number; bins: number; prefix: string };
  /** ชิ้นเล็กวางบนโต๊ะได้ (ข้อเสนอ 2) */
  small?: boolean;
  /** เป็นพื้นโต๊ะ ให้ของชิ้นเล็กวางบน */
  surface?: boolean;
  /** ติดผนัง: ลากแล้วเลื่อนตามผนังที่ใกล้สุด หันหน้าออกจากผนัง · elev = ความสูงจากพื้น (ค่าเริ่ม) */
  wall?: { elev: number };
  /** ตัวกั้น (ราว/เสากั้น) — วาดเป็นเส้นด้วยเครื่องมือ "วาดราวกั้น" ได้ */
  barrier?: boolean;
  /** โคมไฟเพดาน: วัตต์เริ่มต้น · ความสูงติดตั้ง (elev) · ลูเมนต่อวัตต์ · ไม่กันพื้น */
  light?: { watts: number; elev: number; eff: number; /** มุมกระจายแสง (เรเดียน · ครึ่งกรวย) · ไม่ใส่ = 1.45 */ angle?: number };
  /** ชนิดที่หยิบผ่านรายการในคลังเท่านั้น (ต้องมี ref) — ไม่โชว์เป็นช่องของตัวเอง */
  catalog?: boolean;
  /** เก็บ ref ไปที่คลังเฟอร์นิเจอร์ของคลัง (หยิบผ่านรายการในคลังเท่านั้น) */
  ref?: boolean;
  /** ติดเพดาน: ลอยใต้เพดาน ไม่กันพื้น (ไม่ใช่โคมไฟ — ไม่มีวัตต์) */
  ceil?: boolean;
};
export const ITEM_DEF: Record<WhItemKind, ItemDef> = {
  cabinet: { label: "ตู้บานเปิด", icon: "archive", w: 1, d: 0.5, h: 1.8, color: "#C9C7BE", storage: { levels: 4, bins: 2, prefix: "C" } },
  glass_cabinet: { label: "ตู้เหล็กบานกระจก", icon: "archive", w: 0.9, d: 0.4, h: 1.85, color: "#E8E6E0", storage: { levels: 4, bins: 2, prefix: "G" } },
  bookcase: { label: "ชั้นหนังสือเปิดโล่ง", icon: "books", w: 0.8, d: 0.28, h: 2.02, color: "#F1EFE8", storage: { levels: 6, bins: 1, prefix: "B" } },
  locker: { label: "ตู้ล็อกเกอร์", icon: "lock", w: 0.9, d: 0.5, h: 1.8, color: "#85B7EB", storage: { levels: 3, bins: 3, prefix: "L" } },
  pegboard: { label: "แผง pegboard", icon: "layout-grid", w: 1.2, d: 0.3, h: 1.8, color: "#E4E2DA", storage: { levels: 3, bins: 4, prefix: "P" } },
  pc_desk: { label: "โต๊ะคอม", icon: "device-desktop", w: 1.2, d: 0.6, h: 0.75, color: "#888780", surface: true },
  worktable: { label: "โต๊ะทำงาน", icon: "table", w: 1.8, d: 0.8, h: 0.8, color: "#BA7517", surface: true },
  mobile_shelf: { label: "ชั้นเลื่อนบนราง", icon: "arrows-exchange", w: 3, d: 2.4, h: 2, color: "#AFA9EC", storage: { levels: 5, bins: 3, prefix: "M" } },
  pallet: { label: "พาเลท", icon: "stack-2", w: 1.2, d: 1, h: 0.15, color: "#BA7517" },
  box_stack: { label: "กองกล่อง/ลัง", icon: "packages", w: 1.2, d: 1, h: 1.2, color: "#D9B27C" },
  cart: { label: "รถเข็น", icon: "shopping-cart", w: 1, d: 0.6, h: 0.9, color: "#378ADD" },
  trash_bin: { label: "ถังขยะ", icon: "trash", w: 0.5, d: 0.5, h: 0.9, color: "#1D9E75" },
  scale: { label: "เครื่องชั่ง", icon: "scale", w: 0.4, d: 0.4, h: 0.12, color: "#B4B2A9", small: true },
  label_printer: { label: "เครื่องพิมพ์ฉลาก", icon: "printer", w: 0.25, d: 0.3, h: 0.2, color: "#2C2C2A", small: true },
  chair: { label: "เก้าอี้", icon: "armchair", w: 0.5, d: 0.5, h: 0.9, color: "#444441" },
  extinguisher: { label: "ถังดับเพลิง", icon: "flame", w: 0.25, d: 0.25, h: 0.6, color: "#E24B4A" },
  hanger: { label: "ม้วนผ้า/ราวแขวน", icon: "hanger", w: 1.5, d: 0.6, h: 1.6, color: "#888780" },
  railing: { label: "ราวกั้นเหล็ก", icon: "minus", w: 2, d: 0.08, h: 1, color: "#EF9F27", barrier: true },
  nogo_sign: { label: "ป้ายห้ามเข้า", icon: "ban", w: 0.5, d: 0.4, h: 1.5, color: "#E24B4A" },
  stanchion: { label: "เสากั้นสายผ้า", icon: "arrows-exchange", w: 1.5, d: 0.3, h: 0.95, color: "#E24B4A", barrier: true },
  // ราวกั้นเพิ่ม (เจ้าของขอ 2026-12-18 · เลือกในป๊อปปุ่มวาดราวกั้น)
  railing_glass: { label: "ราวกั้นกระจก", icon: "minus", w: 2, d: 0.08, h: 1, color: "#85B7EB", barrier: true },
  railing_wood: { label: "ราวกั้นไม้", icon: "minus", w: 2, d: 0.08, h: 1, color: "#8B5E34", barrier: true },
  wall_pegboard: { label: "pegboard ติดผนัง", icon: "layout-grid", w: 1.2, d: 0.05, h: 1, color: "#E4E2DA", wall: { elev: 0.9 } },
  wall_shelf: { label: "ชั้นติดผนัง", icon: "layout-list", w: 1.2, d: 0.3, h: 0.25, color: "#B4B2A9", wall: { elev: 1.5 } },
  wall_cabinet: { label: "ตู้แขวนผนัง", icon: "archive", w: 1, d: 0.35, h: 0.6, color: "#C9C7BE", wall: { elev: 1.4 } },
  whiteboard: { label: "ไวท์บอร์ด/บอร์ดประกาศ", icon: "layout-dashboard", w: 1.2, d: 0.05, h: 0.9, color: "#FFFFFF", wall: { elev: 1 } },
  wall_hanger: { label: "ราวแขวนติดผนัง", icon: "hanger", w: 1.2, d: 0.4, h: 0.9, color: "#888780", wall: { elev: 0.9 } },
  wall_extinguisher: { label: "ถังดับเพลิงติดผนัง", icon: "flame", w: 0.25, d: 0.2, h: 0.6, color: "#E24B4A", wall: { elev: 0.8 } },
  lamp_tube: { label: "โคมหลอดยาว LED", label_en: "LED tube light", icon: "bulb", w: 1.2, d: 0.12, h: 0.06, color: "#F1EFE8", light: { watts: 36, elev: 2.8, eff: 100 } },
  lamp_panel: { label: "โคมพาเนล LED", label_en: "LED panel light", icon: "bulb", w: 0.6, d: 0.6, h: 0.05, color: "#F1EFE8", light: { watts: 40, elev: 2.8, eff: 100 } },
  lamp_highbay: { label: "โคมไฮเบย์ (เพดานสูง)", label_en: "High-bay light", icon: "bulb", w: 0.45, d: 0.45, h: 0.25, color: "#B4B2A9", light: { watts: 100, elev: 4.5, eff: 130 } },
  lamp_strip: { label: "LED ยาว / รางไฟ", label_en: "LED strip / track", icon: "bulb", w: 2.4, d: 0.06, h: 0.05, color: "#E8E6E0", light: { watts: 24, elev: 2.8, eff: 110 } },
  lamp_rail: { label: "ราวไฟแขวน", label_en: "Hanging light rail", icon: "bulb", w: 2.75, d: 0.24, h: 0.75, color: "#8B9096", light: { watts: 36, elev: 2.05, eff: 100 } },
  lamp_pendant: { label: "โคมห้อย", label_en: "Pendant light", icon: "bulb", w: 0.4, d: 0.4, h: 0.6, color: "#444441", light: { watts: 30, elev: 2.2, eff: 90, angle: 1.1 } },
  lamp_downlight: { label: "ดาวน์ไลท์ (โคมเพดาน)", label_en: "Downlight", icon: "bulb", w: 0.2, d: 0.2, h: 0.06, color: "#F1EFE8", light: { watts: 12, elev: 2.8, eff: 90, angle: 0.9 } },
  lamp_spot: { label: "สปอตไลท์", label_en: "Spotlight", icon: "bulb", w: 0.15, d: 0.15, h: 0.2, color: "#2C2C2A", light: { watts: 10, elev: 2.6, eff: 80, angle: 0.45 } },
  // รอบ 4 (2026-12-10): ไฟผนัง/เฉพาะจุด · ฉุกเฉิน · นอกอาคาร — ที่มี wall = ดูดติดผนังเอง
  lamp_wall: { label: "โคมติดผนัง", label_en: "Wall light", icon: "bulb", w: 0.3, d: 0.15, h: 0.2, color: "#F1EFE8", light: { watts: 15, elev: 2.2, eff: 90, angle: 1.0 }, wall: { elev: 2.2 } },
  lamp_under: { label: "ไฟใต้ชั้น/ใต้ตู้", label_en: "Under-shelf light", icon: "bulb", w: 1.0, d: 0.06, h: 0.03, color: "#E8E6E0", light: { watts: 10, elev: 1.6, eff: 100, angle: 1.0 } },
  lamp_task: { label: "โคมโต๊ะ QC/งานละเอียด", label_en: "QC task light", icon: "bulb", w: 1.2, d: 0.2, h: 0.05, color: "#F1EFE8", light: { watts: 30, elev: 1.5, eff: 110, angle: 0.8 } },
  lamp_emergency: { label: "ไฟฉุกเฉิน", label_en: "Emergency light", icon: "alert-triangle", w: 0.35, d: 0.12, h: 0.12, color: "#F5F5F4", light: { watts: 6, elev: 2.4, eff: 80 }, wall: { elev: 2.4 } },
  lamp_exit: { label: "ป้ายทางออกฉุกเฉิน (มีไฟ)", label_en: "Exit sign (lit)", icon: "alert-triangle", w: 0.36, d: 0.05, h: 0.18, color: "#15803D", light: { watts: 3, elev: 2.3, eff: 40 }, wall: { elev: 2.3 } },
  lamp_pole: { label: "เสาไฟลาน", label_en: "Yard pole light", icon: "bulb", w: 0.5, d: 0.5, h: 0.3, color: "#444441", light: { watts: 100, elev: 6, eff: 120 } },
  lamp_flood: { label: "ฟลัดไลท์", label_en: "Floodlight", icon: "bulb", w: 0.35, d: 0.14, h: 0.28, color: "#2C2C2A", light: { watts: 100, elev: 3, eff: 110, angle: 0.8 }, wall: { elev: 3 } },
  lamp_bollard: { label: "ไฟทางเดิน (เสาเตี้ย)", label_en: "Bollard light", icon: "bulb", w: 0.15, d: 0.15, h: 0.15, color: "#444441", light: { watts: 8, elev: 1, eff: 70 } },
  shop: { label: "ของตกแต่งร้าน", icon: "building-store", w: 1, d: 0.5, h: 1, color: "#C8B8A2", catalog: true },
  model: { label: "โมเดล 3D", icon: "box", w: 1, d: 0.5, h: 1, color: "#E7E5E4", catalog: true },
  obj: { label: "วัตถุ", icon: "box", w: 1, d: 0.5, h: 1, color: "#D6D3D1", ref: true },
  // ขนาดเริ่ม = binItemSize(ชนิด, ระดับ, ช่อง, ขนาดกล่องเริ่ม C3 / C1 / C1) — เทสต์ warehouse-parts-bin เช็กให้ตรงกัน
  parts_bin: { label: "กล่องอะไหล่ (ตั้ง/ซ้อน)", icon: "box", w: 0.6, d: 0.47, h: 0.54, color: "#2563EB", storage: { levels: 3, bins: 2, prefix: "PB" }, small: true },
  louver_panel: { label: "แผงแขวนกล่อง (ตั้งพื้น)", icon: "layout-grid", w: 0.77, d: 0.28, h: 1.03, color: "#2563EB", storage: { levels: 4, bins: 4, prefix: "LP" } },
  // ขนาดเริ่ม = ราวเข็มขัด 3 ชั้น กว้าง 75 ลึก 45 สูงรวม 187 ซม. (ชั้นบน 177 + ยอดเสา 10) · ตะขอ 10 ตัว/ชั้น · ระดับ 1 = ชั้นล่าง (หน้าสุด)
  hook_rack: { label: "ราวตะขอหลายชั้น (ราวเข็มขัด)", label_en: "Multi-tier hook rack (belt rack)", icon: "hanger", w: 0.75, d: 0.45, h: 1.87, color: "#D8DCDF", storage: { levels: 3, bins: 10, prefix: "HK" } },
  wall_louver: { label: "แผงแขวนกล่องติดผนัง", icon: "layout-grid", w: 0.9, d: 0.27, h: 0.57, color: "#2563EB", storage: { levels: 3, bins: 5, prefix: "LW" }, wall: { elev: 0.9 } },
  obj_table: { label: "โต๊ะ/ตู้เตี้ย", icon: "table", w: 1.2, d: 0.6, h: 0.75, color: "#D6D3D1", ref: true, surface: true },
  obj_desk: { label: "ของบนโต๊ะ", icon: "device-desktop", w: 0.3, d: 0.3, h: 0.3, color: "#D6D3D1", ref: true, small: true },
  obj_wall: { label: "ของติดผนัง", icon: "layout-list", w: 0.6, d: 0.1, h: 0.5, color: "#D6D3D1", ref: true, wall: { elev: 1.2 } },
  obj_ceil: { label: "ของติดเพดาน", icon: "circle", w: 0.3, d: 0.3, h: 0.1, color: "#F5F5F4", ref: true, ceil: true },
};
/** ของที่ความสูงจากพื้นมาจากคลัง (ป้าย/ราวติดผนัง/ของบนเคาน์เตอร์) — คิดใหม่ตอนย้าย/หมุน = คงเดิม */
export const keepsElev = (k: WhItemKind) => !!ITEM_DEF[k]?.catalog;

// ─── กลุ่มวัตถุ (แผนร้านทั้งชุด / ชุดที่จับกลุ่มเอง) ─────────────────────────────
/** ชิ้นในกลุ่ม — ตำแหน่งนับจากมุมซ้ายบนของกรอบกลุ่ม (เมตร · กรอบ = ขนาดที่กินพื้นจริง) */
export type GroupPiece = Pick<WhFloorItem, "kind" | "label" | "pos_x" | "pos_y" | "width" | "depth" | "height" | "elev" | "rot" | "color" | "levels" | "bins"> & { ref: string | null };
export type GroupSpec = { label: string; src: string | null; pieces: GroupPiece[]; w: number; d: number; h: number };
const r3g = (v: number) => Math.round(v * 1000) / 1000;
/** กรอบรวมของชิ้น (เมตร) */
export function groupBBox(list: { pos_x: number; pos_y: number; width: number; depth: number }[]) {
  if (!list.length) return { x: 0, y: 0, w: 0, d: 0 };
  const x = Math.min(...list.map((p) => p.pos_x)), y = Math.min(...list.map((p) => p.pos_y));
  return { x, y, w: Math.max(...list.map((p) => p.pos_x + p.width)) - x, d: Math.max(...list.map((p) => p.pos_y + p.depth)) - y };
}
/** หมุนทั้งกลุ่มตามเข็ม turns × 90° รอบกลางกรอบ — ตำแหน่งในผลลัพธ์ยังนับจากมุมกรอบใหม่ (กว้าง/ลึกสลับเมื่อหมุนคี่) */
export function rotatePieces<P extends { pos_x: number; pos_y: number; width: number; depth: number; rot: number }>(pieces: P[], w: number, d: number, turns: number): { pieces: P[]; w: number; d: number } {
  let list = pieces, W = w, D = d;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) {
    // จุดกลางชิ้น (cx, cy) → (D − cy, cx) · ชิ้นเองหมุน +1 (กรอบสลับ) — ทิศเดียวกับหมุนชิ้นเดี่ยว
    list = list.map((p) => { const cx = p.pos_x + p.width / 2, cy = p.pos_y + p.depth / 2, nx = D - cy, ny = cx;
      return { ...p, width: p.depth, depth: p.width, pos_x: r3g(nx - p.depth / 2), pos_y: r3g(ny - p.width / 2), rot: (p.rot + 1) % 4 }; });
    [W, D] = [D, W];
  }
  return { pieces: list, w: W, d: D };
}
export const ITEM_KINDS = Object.keys(ITEM_DEF) as WhItemKind[];
/** รหัสนำหน้าของชั้น/ตู้จากคลังที่เปิดเก็บสินค้า (S-01, S-02 …) */
export const CAT_STORE_PREFIX = "S";
type StoreLike = Pick<WhFloorItem, "kind"> & Partial<Pick<WhFloorItem, "ref" | "bin_cfg">>;
/** ช่องเก็บของวัตถุ: ชนิดที่มีช่องในตัว (ตู้ ล็อกเกอร์ …) หรือชั้น/ตู้จากคลังที่ติ๊ก "เก็บสินค้าได้" · ไม่มี = undefined
 *  ที่ไหนถามว่า "วัตถุนี้เก็บของได้ไหม" ให้ใช้ตัวนี้/isStorageItem — ห้ามดู ITEM_DEF[kind].storage ตรง ๆ (ชั้นจากคลังจะหลุด) */
export function itemStorage(x: StoreLike): { levels: number; bins: number; prefix: string } | undefined {
  const def = ITEM_DEF[x.kind];
  if (def?.storage) return def.storage;
  if (isObjKind(x.kind) && x.bin_cfg?.store && catStorable(x.ref)) return { levels: catLevels(x.ref)?.[2] ?? 1, bins: 1, prefix: CAT_STORE_PREFIX };
  return undefined;
}
export const isStorageItem = (x: StoreLike) => !!itemStorage(x);
/** สีของวัตถุ: สีที่ตั้ง → สีเริ่มของชนิด */
export const itemColor = (x: Pick<WhFloorItem, "kind" | "color">) => (isHexColor(x.color) ? x.color : ITEM_DEF[x.kind]?.color ?? "#B4B2A9");
/** ขนาดก่อนหมุน (ด้านหน้ากว้าง W0 × ลึก D0) — rot คี่ = กว้าง/ลึกสลับกัน */
export const itemBaseSize = (x: Pick<WhFloorItem, "width" | "depth" | "rot">) => (x.rot % 2 ? { w: x.depth, d: x.width } : { w: x.width, d: x.depth });
/** ชั้นเลื่อนบนราง: จำนวนชั้น (ตู้) ตามความลึก — ช่องว่างเลื่อนเปิด 1 ช่อง (0.9 ม.) · แต่ละตู้ลึก 0.5 ม. */
export const MOBILE_UNIT_D = 0.5, MOBILE_GAP = 0.9;
export function mobileUnits(x: Pick<WhFloorItem, "width" | "depth" | "rot">): number {
  return Math.max(2, Math.min(12, Math.floor((itemBaseSize(x).d - MOBILE_GAP) / MOBILE_UNIT_D)));
}
/** รหัสตู้ย่อยของชั้นเลื่อน: M-01A, M-01B … (ใช้แทนรหัสชั้นวางในรหัสช่อง) */
export const mobileUnitCode = (code: string, i: number) => `${code}${String.fromCharCode(65 + i)}`;
/** รหัสถัดไปของวัตถุมีช่อง: C-01 / L-01 / P-01 / M-01 (ไม่ซ้ำกับวัตถุชนิดเดียวกันและรหัสชั้นวางในชั้น) */
export function nextItemCode(kind: WhItemKind, used: string[], it?: Omit<StoreLike, "kind">): string {
  const st = itemStorage({ ...it, kind });
  if (!st) return "";
  return nextRackCode(used, st.prefix);
}
/** ของชิ้นเล็กวางบนโต๊ะ: กลางชิ้นอยู่บนพื้นโต๊ะไหน → ยกสูงเท่าโต๊ะ · ไม่อยู่บนโต๊ะ = 0 (โต๊ะแพ็ก (โซน) สูง PACK_TABLE_H) */
export const PACK_TABLE_H = 0.8;
/** โคมไฟต้องติดเพดาน: ความสูงติดตั้งต่ำกว่านี้ = ข้อมูลเสีย (เคยตกพื้นตอนหมุน/สำเนา ก่อน 2026-12-10) → ใช้ค่าตั้งต้นของชนิด */
export const LAMP_MIN_ELEV = 1;
export function lampElev(x: { kind: WhItemKind; elev?: number | null }): number {
  const d = ITEM_DEF[x.kind]?.light;
  if (!d) return Number(x.elev) || 0;
  const e = Number(x.elev);
  return Number.isFinite(e) && e >= LAMP_MIN_ELEV ? e : d.elev;
}
/** ซ่อมความสูงโคมที่เสีย (ใช้ตอนโหลด) · ชิ้นอื่นคืนตัวเดิม */
export function fixLampElev<T extends { kind: WhItemKind; elev: number }>(x: T): T {
  if (!ITEM_DEF[x.kind]?.light) return x;
  const e = lampElev(x);
  return e === x.elev ? x : { ...x, elev: e };
}
export function itemElevation(x: Rect & { kind: WhItemKind; id?: string; elev?: number | null }, items: WhFloorItem[], zones: Pick<WhFloorZone, "kind" | "pos_x" | "pos_y" | "width" | "depth">[]): number {
  if (ITEM_DEF[x.kind]?.light) return lampElev(x);   // โคมไฟ: คงความสูงติดตั้งเดิม (หมุน/ย้าย/สำเนา/วางจากที่พัก ไม่ตกพื้น)
  if (keepsElev(x.kind)) return Math.max(0, Number(x.elev) || 0);   // ของร้าน/โมเดล: ความสูงตามคลัง
  if (ITEM_DEF[x.kind]?.ceil) return Math.max(1, Number(x.elev) || 2.5);   // ของติดเพดาน: คงความสูงติดตั้ง (หมุน/ย้าย ไม่ตกพื้น)
  if (!ITEM_DEF[x.kind]?.small) return 0;
  const cx = x.pos_x + x.width / 2, cy = x.pos_y + x.depth / 2;
  const inside = (r: Rect) => cx > r.pos_x + EPS && cx < r.pos_x + r.width - EPS && cy > r.pos_y + EPS && cy < r.pos_y + r.depth - EPS;
  for (const t of items) if (t.id !== x.id && ITEM_DEF[t.kind]?.surface && inside(t)) return Math.round((t.elev + t.height) * 1000) / 1000;
  for (const z of zones) if (z.kind === "pack" && inside(z)) return PACK_TABLE_H;
  return 0;
}
/** ที่ชั้นวางวางทับไม่ได้: วัตถุทุกชิ้น (ข้อเสนอ 2) */
/** ของติดผนังที่ยกสูง (ไม่กันพื้น — ของเตี้ย/ชั้นวางวางใต้ได้ · ข้อเสนอ 2) */
export const WALL_FREE_UNDER = 0.5;
export const isRaisedWallItem = (x: Pick<WhFloorItem, "kind" | "elev">) => (!!ITEM_DEF[x.kind]?.wall && x.elev >= WALL_FREE_UNDER) || !!ITEM_DEF[x.kind]?.light || !!ITEM_DEF[x.kind]?.ceil;
export const itemBlockers = (items: WhFloorItem[]) => items.filter((x) => !isRaisedWallItem(x)).map((x) => ({ id: x.id, pos_x: x.pos_x, pos_y: x.pos_y, width: x.width, depth: x.depth, h: x.elev + x.height }));
/** วางวัตถุนี้ได้ไหม: อยู่ในพื้น · ไม่ทับชั้นวาง/ผนัง/เสา/บันได/ที่เปิดประตู · ไม่ทับวัตถุอื่น (ยกเว้นของชิ้นเล็กวางบนโต๊ะ) */
export function itemFits(x: WhFloorItem, items: WhFloorItem[], racks: Rect[], parts: WhFloorPart[], W: number, D: number): boolean {
  const others = items.filter((o) => o.id !== x.id);
  const raised = isRaisedWallItem(x);
  if (!canPlace({ ...x, h: x.elev + x.height }, raised ? [] : [...racks, ...structureBlockers(parts, W, D)], W, D)) return false;
  const small = !!ITEM_DEF[x.kind]?.small;
  return !others.some((o) => {
    if (!rectsOverlap(o, x)) return false;
    // สูงไม่ทับกัน (ของติดผนังยกสูง กับของเตี้ยข้างใต้) = ได้
    if (o.elev >= x.elev + x.height - EPS || x.elev >= o.elev + o.height - EPS) return false;
    if (small && ITEM_DEF[o.kind]?.surface) return false;          // ชิ้นเล็กบนโต๊ะ
    if (ITEM_DEF[o.kind]?.small && ITEM_DEF[x.kind]?.surface) return false;   // โต๊ะเลื่อนมาใต้ชิ้นเล็ก
    return true;
  });
}
/** ช่วงจำนวนชั้น/ลิ้นชักของเฟอร์นิเจอร์จากคลัง [ต่ำสุด, สูงสุด, ค่าเริ่ม] · ไม่มี = null */
const catLevels = (ref: unknown): [number, number, number] | null => (typeof ref === "string" ? WH_CAT_BY_KEY[ref]?.lv ?? null : null);
/** ชั้น/ตู้จากคลังที่ติ๊ก "เก็บสินค้าได้" (ค่าดิบก่อนล้าง) */
const catStore = (kind: WhItemKind, v: Partial<WhFloorItem>) => isObjKind(kind) && !!cleanBinCfg(kind, v.bin_cfg, v.ref)?.store;
export function cleanItem(v: Partial<WhFloorItem>): Omit<WhFloorItem, "id" | "floor_id"> {
  const kind = ITEM_KINDS.includes(v.kind as WhItemKind) ? (v.kind as WhItemKind) : "box_stack";
  const def = ITEM_DEF[kind];
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return {
    kind, label: String(v.label ?? "").trim().slice(0, 40),
    pos_x: r3(Math.max(0, num(v.pos_x, 0))), pos_y: r3(Math.max(0, num(v.pos_y, 0))),
    width: r3(clamp(num(v.width, def.w), 0.1, 30)), depth: r3(clamp(num(v.depth, def.d), 0.1, 30)),
    height: r3(clamp(num(v.height, def.h), 0.05, 6)), elev: def.light ? r3(clamp(lampElev({ kind, elev: num(v.elev, def.light.elev) }), LAMP_MIN_ELEV, 15)) : r3(clamp(num(v.elev, 0), 0, 3)),
    rot: ((Math.round(num(v.rot, 0)) % 4) + 4) % 4,
    color: isHexColor(v.color) ? v.color.toUpperCase() : null,
    // เฟอร์นิเจอร์จากคลังที่ปรับจำนวนชั้น/ลิ้นชักได้ (lv) ต้องเก็บค่าไว้ด้วย — เดิมถูกบังคับเป็น 1 ตอนบันทึก → โหลดใหม่แล้วเด้งกลับ (แก้ 2026-12-11)
    levels: def.storage ? Math.round(clamp(num(v.levels, def.storage.levels), LIMITS.levels[0], LIMITS.levels[1]))
      : catLevels(def.ref ? v.ref : null) ? Math.round(clamp(num(v.levels, catLevels(v.ref)![2]), catLevels(v.ref)![0], catLevels(v.ref)![1])) : 1,
    glass_levels: kind === "glass_cabinet" && v.glass_levels != null ? Math.round(clamp(num(v.glass_levels, 0), 0, 12)) : null,
    bins: def.storage ? Math.round(clamp(num(v.bins, def.storage.bins), LIMITS.bins[0], LIMITS.bins[1]))
      : catStore(kind, v) ? Math.round(clamp(num(v.bins, 1), LIMITS.bins[0], LIMITS.bins[1])) : 1,
    warehouse_id: (def.storage || catStore(kind, v)) && isUuid(v.warehouse_id) ? v.warehouse_id : null,
    parked: v.parked === true && canParkItem({ kind }),
    watts: def.light ? Math.round(clamp(num(v.watts, def.light.watts), 1, 2000)) : null,
    light_zone: def.light && typeof v.light_zone === "string" && v.light_zone.trim() ? v.light_zone.trim().slice(0, 30) : null,
    kelvin: def.light && v.kelvin != null ? Math.round(clamp(num(v.kelvin, 4000), 2700, 6500)) : null,
    ref: (def.catalog || def.ref) && typeof v.ref === "string" && v.ref.trim() ? v.ref.trim().slice(0, 120) : null,
    grp: typeof v.grp === "string" && v.grp.trim() ? v.grp.trim().slice(0, 60) : null,
    grp_label: typeof v.grp === "string" && v.grp.trim() && typeof v.grp_label === "string" ? v.grp_label.trim().slice(0, 80) || null : null,
    grp_src: typeof v.grp === "string" && v.grp.trim() && typeof v.grp_src === "string" ? v.grp_src.trim().slice(0, 120) || null : null,
    bin_cfg: cleanBinCfg(kind, v.bin_cfg, v.ref),
    wheels: cleanWheels(v.wheels),
  };
}

// ══ กองกล่อง (2026-12-02 · เจ้าของเลือก กองแบบ A · ของ = สินค้าจากระบบ · ขนาดสำเร็จ+ตั้งเอง · ข้อเสนอ 1 2 3 5 6) ══

/** ของ 1 รายการในกล่อง — แค่จดไว้ ยังไม่ตัด/เพิ่มสต็อกจริง (รอรอบใส่ของเข้าช่อง) */
export type WhBoxLine = { sku_id: string | null; code: string; name: string; parent_code?: string | null; qty: number; unit?: string | null; image_url?: string | null };
/** กล่อง 1 ใบ: อยู่ในกอง (stack_id) หรือในช่องชั้นวาง (rack_id + level + bin) · layer = ชั้นที่ (1 = ล่างสุด) */
export type WhBox = {
  id: string; code: string; floor_id: string;
  stack_id: string | null; rack_id: string | null; level: number | null; bin: number | null; layer: number;
  w_cm: number; d_cm: number; h_cm: number; size_name: string;
  color: string | null; contents: WhBoxLine[]; note: string;
};
/** kind: box = กล่องลัง (ค่าเริ่ม · ของเดิมทั้งหมด) · bin = กล่องอะไหล่ (กว้าง×ลึก×สูง ของกล่อง 1 ใบ) — ตารางเดียวกัน erp_wh_box_sizes */
export type WhBoxSize = { id: string; name: string; name_en?: string | null; w_cm: number; d_cm: number; h_cm: number; system?: boolean; kind?: "box" | "bin" };
/** ขนาดกล่องสำเร็จ (ซม.) — ของเราเพิ่มได้ในตาราง erp_wh_box_sizes */
export const SYSTEM_BOX_SIZES: WhBoxSize[] = [
  { id: "sys:S", name: "S", w_cm: 30, d_cm: 20, h_cm: 20, system: true },
  { id: "sys:M", name: "M", w_cm: 40, d_cm: 30, h_cm: 25, system: true },
  { id: "sys:L", name: "L", w_cm: 60, d_cm: 40, h_cm: 35, system: true },
  { id: "sys:XL", name: "XL", w_cm: 80, d_cm: 60, h_cm: 50, system: true },
];
export const BOX_CM = [5, 300] as const;
/** ขนาดช่องชั้นวาง 1 ช่อง (ซม. โดยประมาณ) — กว้างตามแนวยาวชั้น / จำนวนช่อง · ลึก = ด้านสั้น · สูง = ความสูงระดับนั้นหักแผ่นชั้น */
export function binSlotCm(r: Pick<WhRack, "width" | "depth" | "bins" | "levels" | "level_heights">, level: number): { w: number; d: number; h: number } {
  const along = r.width >= r.depth;
  const len = along ? r.width : r.depth, short = along ? r.depth : r.width;
  const lh = rackLevelHeights(r)[Math.max(0, Math.min(r.levels, level) - 1)] ?? 0;
  return { w: Math.round((len / Math.max(1, r.bins)) * 100), d: Math.round(short * 100), h: Math.round(Math.max(0, lh - 0.03) * 100) };
}
/** กล่องใหญ่เกินช่องไหม (ข้อเสนอ 3 · เตือนแต่ยังวางได้) · used = ความสูงที่กล่องอื่นในช่องใช้ไปแล้ว (ซม.) — คืนรายการด้านที่เกิน */
export function boxOverSlot(sz: { w_cm: number; d_cm: number; h_cm: number }, slot: { w: number; d: number; h: number }, used = 0): ("w" | "d" | "h")[] {
  const out: ("w" | "d" | "h")[] = [];
  if (sz.w_cm > slot.w) out.push("w");
  if (sz.d_cm > slot.d) out.push("d");
  if (sz.h_cm + used > slot.h) out.push("h");
  return out;
}
export const CARDBOARD = "#D9B27C";
const BOX_PALETTE = ["#85B7EB", "#5DCAA5", "#FAC775", "#F0997B", "#AFA9EC", "#ED93B1", "#97C459", "#F09595", "#9FE1CB", "#B5D4F4"];
/** สีกล่อง (ข้อเสนอ 6): สีที่ตั้งเอง → สีตามสินค้าแรก (รุ่นเดียวกันสีเดียวกัน) → สีกระดาษกล่องเปล่า */
export function boxColor(b: Pick<WhBox, "color" | "contents">, types: WhBoxType[] = activeBoxTypes()): string {
  if (isHexColor(b.color)) return b.color;
  const ty = boxTypeOf(b.contents, types);   // สีตามประเภทของ (lib/warehouse-box-types · ตั้งได้)
  if (ty) return ty.color;
  const first = b.contents?.[0];
  if (!first) return CARDBOARD;
  const key = (first.parent_code || first.code || first.name || "").toUpperCase();
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return BOX_PALETTE[h % BOX_PALETTE.length];
}
/** สรุปของในกล่องสั้น ๆ เช่น "KCPB018 ×20 · อีก 2 รายการ" · ว่าง = "กล่องว่าง" */
export function boxSummary(b: Pick<WhBox, "contents">, max = 1): string {
  const c = b.contents ?? [];
  if (!c.length) return "กล่องว่าง";
  const head = c.slice(0, max).map((x) => `${x.code || x.name} ×${(Math.round(x.qty * 100) / 100).toLocaleString("th-TH")}`).join(" · ");
  return c.length > max ? `${head} · อีก ${c.length - max} รายการ` : head;
}
export const boxSizeText = (b: Pick<WhBox, "w_cm" | "d_cm" | "h_cm" | "size_name">) =>
  `${Math.round(b.w_cm)}×${Math.round(b.d_cm)}×${Math.round(b.h_cm)} ซม.${b.size_name ? ` (${b.size_name})` : ""}`;
/** กล่องในกองหรือในช่อง เรียงล่าง→บน */
export const boxesOfStack = (boxes: WhBox[], stackId: string) => boxes.filter((b) => b.stack_id === stackId).sort((a, c) => a.layer - c.layer);
export const boxesInBin = (boxes: WhBox[], rackId: string, level: number, bin: number) =>
  boxes.filter((b) => b.rack_id === rackId && b.level === level && b.bin === bin).sort((a, c) => a.layer - c.layer);
/** ค้นของในกล่อง (ข้อเสนอ 1): ตรงรหัสกล่อง / รหัสสินค้า / ชื่อสินค้า / หมายเหตุ · ไม่สนตัวพิมพ์ */
export function searchBoxes(boxes: WhBox[], q: string): WhBox[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return boxes.filter((b) => b.code.toLowerCase().includes(s) || (b.note ?? "").toLowerCase().includes(s)
    || (b.contents ?? []).some((x) => (x.code ?? "").toLowerCase().includes(s) || (x.name ?? "").toLowerCase().includes(s) || (x.parent_code ?? "").toLowerCase().includes(s)));
}
/** ทำความสะอาดของในกล่อง (API) — ไม่เกิน 50 รายการ · จำนวน > 0 */
export function cleanBoxLines(v: unknown): WhBoxLine[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).map((x: Partial<WhBoxLine>) => ({
    sku_id: isUuid(x?.sku_id) ? x!.sku_id! : null,
    code: String(x?.code ?? "").trim().slice(0, 60),
    name: String(x?.name ?? "").trim().slice(0, 200),
    parent_code: x?.parent_code ? String(x.parent_code).slice(0, 60) : null,
    qty: Math.round(clamp(num(x?.qty, 1), 0, 1e7) * 1000) / 1000,
    unit: x?.unit ? String(x.unit).slice(0, 20) : null,
    image_url: cleanImageUrl(x?.image_url),
  })).filter((x) => (x.code || x.name) && x.qty > 0);
}
export function cleanBoxFields(v: Partial<WhBox>): Pick<WhBox, "w_cm" | "d_cm" | "h_cm" | "size_name" | "color" | "contents" | "note"> {
  const cm = (x: unknown, d: number) => Math.round(clamp(num(x, d), BOX_CM[0], BOX_CM[1]) * 10) / 10;
  return {
    w_cm: cm(v.w_cm, 40), d_cm: cm(v.d_cm, 30), h_cm: cm(v.h_cm, 25),
    size_name: String(v.size_name ?? "").trim().slice(0, 30),
    color: isHexColor(v.color) ? v.color.toUpperCase() : null,
    contents: cleanBoxLines(v.contents),
    note: String(v.note ?? "").trim().slice(0, 500),
  };
}
/** ความสูงกองกล่อง (เมตร · ไม่รวมฐาน) */
export const stackHeight = (list: Pick<WhBox, "h_cm">[]) => list.reduce((s, b) => s + b.h_cm / 100, 0);

// ── ตัวกั้น + ของติดผนัง (เจ้าของเลือก 2026-12-02) ─────────────────────────────────
/** ของติดผนัง: วางชิดผิวผนังที่ใกล้จุด (cx, cy) ที่สุด หันหน้าออกจากผนัง · ผนังรอบตึก = ด้านในเท่านั้น · ผนังภายใน = ฝั่งที่ใกล้กว่า
 *  คืนกรอบใหม่ + rot (0 = หน้า +y · 1 = -x · 2 = -y · 3 = +x) · ผนังสั้นกว่าชิ้น = ข้าม */
export function snapWallItem(base: { w: number; d: number }, cx: number, cy: number, segs: WallSeg[], step = 0.1): { pos_x: number; pos_y: number; width: number; depth: number; rot: number } | null {
  let best: { pos_x: number; pos_y: number; width: number; depth: number; rot: number } | null = null, bestD = Infinity;
  const L = base.w, Dp = base.d;
  for (const s of segs) {
    const faces: { rot: number; at: number }[] = [];
    if (s.horiz) {
      if (s.side !== "s") faces.push({ rot: 0, at: s.y + s.d });           // ฝั่งล่างของผนัง (หน้า +y)
      if (s.side !== "n") faces.push({ rot: 2, at: s.y - Dp });            // ฝั่งบนของผนัง (หน้า -y)
    } else {
      if (s.side !== "e") faces.push({ rot: 3, at: s.x + s.w });           // ฝั่งขวา (หน้า +x)
      if (s.side !== "w") faces.push({ rot: 1, at: s.x - Dp });            // ฝั่งซ้าย (หน้า -x)
    }
    const len = s.horiz ? s.w : s.d;
    if (len < L - EPS) continue;
    for (const f of faces) {
      if (s.horiz) {
        const x = clamp(snap(cx - L / 2, step), s.x, s.x + s.w - L);
        const dist = Math.abs(cy - (f.at + Dp / 2)) + Math.abs(cx - (x + L / 2)) * 0.5;
        if (dist < bestD) { bestD = dist; best = { pos_x: Math.round(x * 1000) / 1000, pos_y: Math.round(f.at * 1000) / 1000, width: L, depth: Dp, rot: f.rot }; }
      } else {
        const y = clamp(snap(cy - L / 2, step), s.y, s.y + s.d - L);
        const dist = Math.abs(cx - (f.at + Dp / 2)) + Math.abs(cy - (y + L / 2)) * 0.5;
        if (dist < bestD) { bestD = dist; best = { pos_x: Math.round(f.at * 1000) / 1000, pos_y: Math.round(y * 1000) / 1000, width: Dp, depth: L, rot: f.rot }; }
      }
    }
  }
  return best;
}
/** ราวกั้นรอบบันได (เว้นทางขึ้น): 2 ข้างตามแนวยาว + ด้านปลาย · ราวหนา t ม. ชิดนอกกรอบบันได
 *  ทางขึ้น = ด้านต้นของแนวยาว (บันไดขึ้น) / ด้านปลาย (บันไดลง) · ด้านที่เกินพื้น = ข้าม */
export function stairRailings(z: Rect & { style?: string | null }, W: number, D: number, t = 0.08): Rect[] {
  const along = z.width >= z.depth;
  const entryAtStart = z.style !== "down";
  const out: Rect[] = [];
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  if (along) {
    out.push({ pos_x: z.pos_x, pos_y: z.pos_y - t, width: z.width, depth: t }, { pos_x: z.pos_x, pos_y: z.pos_y + z.depth, width: z.width, depth: t });
    out.push(entryAtStart ? { pos_x: z.pos_x + z.width, pos_y: z.pos_y - t, width: t, depth: z.depth + t * 2 } : { pos_x: z.pos_x - t, pos_y: z.pos_y - t, width: t, depth: z.depth + t * 2 });
  } else {
    out.push({ pos_x: z.pos_x - t, pos_y: z.pos_y, width: t, depth: z.depth }, { pos_x: z.pos_x + z.width, pos_y: z.pos_y, width: t, depth: z.depth });
    out.push(entryAtStart ? { pos_x: z.pos_x - t, pos_y: z.pos_y + z.depth, width: z.width + t * 2, depth: t } : { pos_x: z.pos_x - t, pos_y: z.pos_y - t, width: z.width + t * 2, depth: t });
  }
  // ตัดส่วนที่เกินพื้นออก · ด้านที่ติดผนังพอดี (เหลือบางกว่าราว) = ข้าม
  return out.map((r) => {
    const x0 = Math.max(0, r.pos_x), y0 = Math.max(0, r.pos_y), x1 = Math.min(W, r.pos_x + r.width), y1 = Math.min(D, r.pos_y + r.depth);
    return { pos_x: r3(x0), pos_y: r3(y0), width: r3(x1 - x0), depth: r3(y1 - y0) };
  }).filter((r) => Math.min(r.width, r.depth) >= t - EPS && Math.max(r.width, r.depth) >= 0.3);
}
/** โซนห้ามเข้าที่ทับกรอบนี้ (ข้อเสนอ 1: เตือนเมื่อวางของในโซนห้ามเข้า) */
export const nogoHits = (r: Rect, zones: WhFloorZone[]) => zones.filter((z) => z.kind === "nogo" && rectsOverlap(z, r));

// ══ ของในช่องชั้นวาง (เจ้าของเลือก 2026-12-03 · แบบ A รายการตามระดับ + แบบ B ตารางช่อง · ข้อเสนอ 1-6) ══

/** ลิงก์รูปสินค้า: รับเฉพาะ https:// หรือ path ในเว็บเรา (/api/...) · อย่างอื่น = ไม่เก็บ */
export function cleanImageUrl(v: unknown): string | null {
  const u = typeof v === "string" ? v.trim() : "";
  if (!u || u.length > 600) return null;
  return /^https:\/\//i.test(u) || /^\/[A-Za-z0-9]/.test(u) ? u : null;
}
/** ของ 1 รายการที่วางตรงในช่อง (ไม่อยู่ในกล่อง) — แค่จดไว้ ยังไม่ตัด/เพิ่มสต็อกจริง */
export type WhBinItem = WhBoxLine & { id: string; floor_id: string; rack_id: string | null; item_id?: string | null; level: number; bin: number; note: string };
/** ที่เก็บของ: ชั้นวาง หรือ ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน (วัตถุที่มีช่อง) · ชั้นเลื่อน = ช่องเรียงต่อกันทุกตู้ย่อย (ตู้ที่ u = ช่อง u*bins+1 .. (u+1)*bins) */
export type WhHolder = { id: string; kind: "rack" | "item"; code: string; floor_id: string; levels: number; bins: number; units: string[]; warehouse_id: string | null; title: string;
  /** ช่องต่อระดับไม่เท่ากัน (ราวตะขอ: ตะขอ × ฝั่ง ของแต่ละชั้น · [0] = ระดับ 1) — ไม่มี = ทุกระดับ bins × units */
  perLevel?: number[];
  /** ชั้นซ้อน: รหัสชั้นล่างที่วางอยู่ (lib/warehouse-stack) */
  stackedOn?: string;
  /** ระดับ "บนสุด" (ด้านบนชั้นวางที่ใช้วางของ · = levels ตัวสุดท้าย) */
  topLevel?: number;
  /** เปิด/ปิด "บนสุด" ได้ (ชั้นวาง · ชั้น/ตู้จากคลังที่เก็บของ) */
  canTop?: boolean };
export const holderIdOf = (it: Pick<WhBinItem, "rack_id" | "item_id">) => it.rack_id ?? it.item_id ?? "";
export function holderOf(tree: Pick<WhLayoutTree, "racks" | "items">, id: string): WhHolder | null {
  const r = tree.racks.find((x) => x.id === id);
  if (r) {
    const base = r.stack_on ? tree.racks.find((x) => x.id === r.stack_on) : undefined;   // ชั้นซ้อน = บอกให้รู้ว่าอยู่บนชั้นไหน (เลือกช่อง/รอบนับ/ค้นของ)
    return { id: r.id, kind: "rack", code: r.code, floor_id: r.floor_id, levels: r.levels + (r.top_usable ? 1 : 0), bins: r.bins, canTop: true, ...(r.top_usable ? { topLevel: r.levels + 1 } : {}), units: [r.code], warehouse_id: r.warehouse_id ?? null,
      title: base ? tr(`ชั้นซ้อน ${r.code} (บน ${base.code})`, `Stacked rack ${r.code} (on ${base.code})`) : tr(`ชั้นวาง ${r.code}`, `Rack ${r.code}`), ...(base ? { stackedOn: base.code } : {}) };
  }
  const it = tree.items.find((x) => x.id === id);
  const def = it ? ITEM_DEF[it.kind] : undefined;
  const st = it ? itemStorage(it) : undefined;
  if (!it || !def || !st) return null;
  const code = it.label || st.prefix;
  const name = it.ref && WH_CAT_BY_KEY[it.ref] ? tr(WH_CAT_BY_KEY[it.ref].th, WH_CAT_BY_KEY[it.ref].en) : def.label;
  const units = it.kind === "mobile_shelf" ? Array.from({ length: mobileUnits(it) }, (_, i) => mobileUnitCode(it.label || "M", i)) : [code];
  const top = isObjKind(it.kind) && it.bin_cfg?.top === true && units.length <= 1;
  return { id: it.id, kind: "item", code, floor_id: it.floor_id, levels: it.levels + (top ? 1 : 0), bins: it.bins, units, ...(top ? { topLevel: it.levels + 1 } : {}), ...(isObjKind(it.kind) && units.length <= 1 ? { canTop: true } : {}), warehouse_id: it.warehouse_id ?? null, title: `${name} ${code}`,
    ...(it.kind === "hook_rack" ? { perLevel: hookSlotsPerLevel(it) } : {}) };
}
/** ที่เก็บทุกตัวในชั้น (ชั้นวาง + ตู้ที่มีช่อง) */
export function holdersOfFloor(tree: Pick<WhLayoutTree, "racks" | "items">, floorId: string): WhHolder[] {
  const ids = [...tree.racks.filter((r) => r.floor_id === floorId).map((r) => r.id), ...tree.items.filter((x) => x.floor_id === floorId && isStorageItem(x)).map((x) => x.id)];
  return ids.map((id) => holderOf(tree, id)!).filter(Boolean).sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
}
export const holderBinTotal = (h: Pick<WhHolder, "bins" | "units">) => h.bins * h.units.length;
/** จำนวนช่องในระดับนั้น — ราวตะขอแต่ละชั้นมีตะขอไม่เท่ากัน · ที่เก็บอื่น = holderBinTotal */
export const holderBinsAt = (h: Pick<WhHolder, "bins" | "units" | "perLevel">, level: number) => (h.perLevel ? h.perLevel[level - 1] ?? 0 : holderBinTotal(h));
/** ชื่อช่องสั้น ๆ: "ช.2" · ชั้นเลื่อน = "M-01B ช.2" */
export function holderBinLabel(h: Pick<WhHolder, "bins" | "units">, bin: number): string {
  if (h.units.length <= 1) return `ช.${bin}`;
  const u = Math.floor((bin - 1) / h.bins);
  return `${h.units[u] ?? "?"} ช.${((bin - 1) % h.bins) + 1}`;
}
/** ชื่อระดับ: "ชั้น 2" · ด้านบนชั้นวาง = "บนสุด" */
export const holderLevelLabel = (h: Pick<WhHolder, "topLevel">, level: number) => (h.topLevel === level ? tr("บนสุด", "Top") : tr(`ชั้น ${level}`, `Level ${level}`));

// ══ นับทั้งชั้น / ทั้งตู้ (2026-12-18) ══
//   รหัสกลุ่ม = รหัสช่องที่ช่องเป็น 0: ทั้งชั้น = …-<ระดับ>-0 · ทั้งตู้ = …-0-0 (ช่องจริงเริ่มที่ 1 เสมอ → ไม่ชนรหัสช่อง)
//   ผลนับที่รหัสกลุ่ม = "ยังไม่ระบุช่อง" → ช่องทุกช่องในกลุ่มนับว่านับแล้ว · จัดลงช่องจริงทีหลังได้ (split_line)
const CODE_RE = /^(.*)-(\d+)-(\d+)$/;
export function binCodeParts(code: string | null | undefined): { base: string; level: number; bin: number } | null {
  const m = CODE_RE.exec((code ?? "").trim().toUpperCase());
  return m ? { base: m[1], level: Number(m[2]), bin: Number(m[3]) } : null;
}
export const isGroupCode = (code: string | null | undefined) => binCodeParts(code)?.bin === 0;
export const levelGroupCode = (binCode: string) => { const p = binCodeParts(binCode); return p ? `${p.base}-${p.level}-0` : null; };
export const holderGroupCode = (binCode: string) => { const p = binCodeParts(binCode); return p ? `${p.base}-0-0` : null; };
/** รหัสกลุ่มที่ครอบช่องนี้ (ทั้งชั้น · ทั้งตู้) */
export function groupsOfBin(code: string): string[] {
  const p = binCodeParts(code);
  if (!p || p.bin === 0) return p && p.level > 0 ? [`${p.base}-0-0`] : [];
  return [`${p.base}-${p.level}-0`, `${p.base}-0-0`];
}
/** กลุ่มนี้ครอบช่องนี้ไหม */
export function groupCovers(group: string, code: string): boolean {
  const g = binCodeParts(group), c = binCodeParts(code);
  if (!g || !c || g.bin !== 0 || g.base !== c.base) return false;
  return g.level === 0 || g.level === c.level;
}
/** ชื่อที่อ่านง่าย: "R-03 · ทั้งชั้น 2" / "R-03 · ทั้งตู้" · รหัสช่องปกติ = คืนรหัสเดิม */
export function binCodeLabel(code: string | null | undefined, holder?: Pick<WhHolder, "topLevel"> | null): string {
  const p = binCodeParts(code);
  if (!p || p.bin !== 0) return code ?? "";
  if (p.level === 0) return tr(`${p.base} · ทั้งตู้`, `${p.base} · whole unit`);
  return holder?.topLevel === p.level ? tr(`${p.base} · ทั้งบนสุด`, `${p.base} · whole top`) : tr(`${p.base} · ทั้งชั้น ${p.level}`, `${p.base} · whole level ${p.level}`);
}
/** Map สถานะต่อช่องที่ get/has ดูรหัสกลุ่มที่ครอบด้วย (นับทั้งชั้นแล้ว = ทุกช่องในชั้นขึ้นสีนับแล้ว) */
export class GroupAwareMap<V> extends Map<string, V> {
  get(k: string): V | undefined { const own = super.get(k); if (own !== undefined) return own; for (const g of groupsOfBin(k)) { const v = super.get(g); if (v !== undefined) return v; } return undefined; }
  has(k: string): boolean { return this.get(k) !== undefined; }
}
export class GroupAwareSet extends Set<string> {
  has(k: string): boolean { return super.has(k) || groupsOfBin(k).some((g) => super.has(g)); }
}

/** ที่อยู่ช่องเต็ม เช่น A-2F-R-03-1-2 · ชั้นเลื่อน A-2F-M-01B-3-2 */
export function holderBinCode(prefix: string, h: Pick<WhHolder, "bins" | "units" | "code">, level: number, bin: number): string {
  if (h.units.length <= 1) return `${prefix}${h.code}-${level}-${bin}`;
  const u = Math.floor((bin - 1) / h.bins);
  return `${prefix}${h.units[u] ?? h.code}-${level}-${((bin - 1) % h.bins) + 1}`;
}
/** 1 บรรทัดในรายการ "ของในชั้นวาง": วางตรงในช่อง หรือ อยู่ในกล่องที่วางในช่อง */
export type WhRackLine =
  | { kind: "bin"; level: number; bin: number; line: WhBinItem }
  | { kind: "box"; level: number; bin: number; line: WhBoxLine; box: WhBox };
/** ของทั้งหมดในชั้นวาง เรียง ระดับบน→ล่าง · ช่องซ้าย→ขวา · วางตรงก่อนของในกล่อง */
export function rackLines(rackId: string, items: WhBinItem[], boxes: WhBox[]): WhRackLine[] {
  const out: WhRackLine[] = [];
  for (const it of items) if (holderIdOf(it) === rackId) out.push({ kind: "bin", level: it.level, bin: it.bin, line: it });
  for (const b of boxes) if (b.rack_id === rackId && b.level && b.bin) for (const l of b.contents ?? []) out.push({ kind: "box", level: b.level, bin: b.bin, line: l, box: b });
  return out.sort((a, c) => (c.level - a.level) || (a.bin - c.bin) || (a.kind === c.kind ? 0 : a.kind === "bin" ? -1 : 1) || (a.kind === "box" && c.kind === "box" ? a.box.layer - c.box.layer : 0));
}
/** ของที่อยู่นอกช่องของที่เก็บนี้ (ระดับ/ช่องถูกลดไปแล้ว) — ต้องโชว์ให้ย้ายได้ ไม่ใช่หายจากรายการ (เจ้าของสั่ง 2026-12-05) */
export const outOfRange = (h: Pick<WhHolder, "levels" | "bins" | "units" | "perLevel">, level: number, bin: number) => level > h.levels || bin > (h.perLevel ? h.perLevel[level - 1] ?? 0 : h.bins * Math.max(1, h.units.length));
export function orphanLines(h: WhHolder, items: WhBinItem[], boxes: WhBox[]): WhRackLine[] {
  return rackLines(h.id, items, boxes).filter((x) => outOfRange(h, x.level, x.bin));
}
/** ลดระดับ/ช่องของชั้นวางหรือตู้: ยังมีของในส่วนที่จะตัดทิ้งไหม → คืนข้อความเตือน (null = ลดได้) */
export function shrinkBlock(before: WhHolder, after: WhHolder, items: WhBinItem[], boxes: WhBox[]): string | null {
  const lines = rackLines(before.id, items, boxes);
  const emptyBoxes = boxes.filter((b) => b.rack_id === before.id && b.level && b.bin && !(b.contents ?? []).length);
  const spots = [...lines.map((x) => ({ level: x.level, bin: x.bin })), ...emptyBoxes.map((b) => ({ level: b.level!, bin: b.bin! }))];
  if (!spots.length) return null;
  // ชั้นเลื่อน: เปลี่ยนจำนวนช่องต่อตู้ย่อย = เลขช่องเลื่อนไปตู้อื่น → ต้องย้ายของออกก่อน
  if (before.units.length > 1 && after.bins !== before.bins) return `${before.title} มีของอยู่ ${spots.length} รายการ — เปลี่ยนจำนวนช่องแล้วของจะสลับตู้ย่อย ย้ายของออกก่อนแล้วค่อยเปลี่ยน`;
  const cut = spots.filter((x) => outOfRange(after, x.level, x.bin) && !outOfRange(before, x.level, x.bin));
  if (!cut.length) return null;
  const lv = [...new Set(cut.filter((x) => x.level > after.levels).map((x) => x.level))].sort((a, b) => a - b);
  const where = lv.length ? `ระดับ ${lv.length > 1 ? `${lv[0]}–${lv[lv.length - 1]}` : lv[0]}` : after.perLevel ? `ตะขอที่จะตัดออก` : `ช่องที่ ${after.bins * Math.max(1, after.units.length) + 1} ขึ้นไป`;
  return `${before.title} ${where} ยังมีของ ${cut.length} รายการ — ย้ายของออกก่อนแล้วค่อยลด`;
}
/** จำนวนรายการต่อช่อง ("ระดับ:ช่อง" → n) — นับของวางตรง + กล่อง (กล่องว่างก็นับ 1) */
export function binCounts(rackId: string, items: WhBinItem[], boxes: WhBox[]): Map<string, number> {
  const m = new Map<string, number>();
  const add = (l: number, b: number, n: number) => m.set(`${l}:${b}`, (m.get(`${l}:${b}`) ?? 0) + n);
  for (const it of items) if (holderIdOf(it) === rackId) add(it.level, it.bin, 1);
  for (const b of boxes) if (b.rack_id === rackId && b.level && b.bin) add(b.level, b.bin, Math.max(1, (b.contents ?? []).length));
  return m;
}
/** ค้นของที่วางตรงในช่อง (ข้อเสนอ 2): รหัส / ชื่อ / รุ่น / หมายเหตุ */
export function searchBinItems(items: WhBinItem[], q: string): WhBinItem[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return items.filter((x) => (x.code ?? "").toLowerCase().includes(s) || (x.name ?? "").toLowerCase().includes(s) || (x.parent_code ?? "").toLowerCase().includes(s) || (x.note ?? "").toLowerCase().includes(s));
}
/** ทำความสะอาดของในช่อง (API) — คืน null ถ้าไม่มีรหัส/ชื่อ */
export function cleanBinFields(v: Partial<WhBinItem>): Pick<WhBinItem, "sku_id" | "code" | "name" | "parent_code" | "qty" | "unit" | "image_url" | "note"> | null {
  const [line] = cleanBoxLines([v]);
  if (!line) return null;
  return { sku_id: line.sku_id, code: line.code, name: line.name, parent_code: line.parent_code ?? null, qty: line.qty, unit: line.unit ?? null, image_url: line.image_url ?? null, note: String(v.note ?? "").trim().slice(0, 300) };
}
/** สินค้าเดียวกันไหม (ใส่ซ้ำในช่องเดิม = บวกจำนวนเข้าแถวเดิม) */
export const sameProduct = (a: Pick<WhBoxLine, "sku_id" | "code">, b: Pick<WhBoxLine, "sku_id" | "code">) =>
  a.sku_id && b.sku_id ? a.sku_id === b.sku_id : !a.sku_id && !b.sku_id && !!a.code && a.code.toUpperCase() === b.code.toUpperCase();

/** แถวของทั้งชั้นตึก (ข้อเสนอ 3: ตาราง + Excel) — ชั้นวาง (ตรง + ในกล่อง) แล้วตามด้วยกองกล่อง */
export type WhFloorContentRow = { where: string; holder: string; code: string; name: string; qty: number; unit: string; rack_id: string | null; holder_kind: "rack" | "item" | null; level: number | null; bin: number | null; box_id: string | null; bin_item_id: string | null };
export function floorContents(tree: Pick<WhLayoutTree, "racks" | "items">, floorId: string, items: WhBinItem[], boxes: WhBox[], prefix = ""): WhFloorContentRow[] {
  const rows: WhFloorContentRow[] = [];
  for (const h of holdersOfFloor(tree, floorId)) for (const x of rackLines(h.id, items, boxes).slice().sort((a, c) => (a.level - c.level) || (a.bin - c.bin))) {
    rows.push({ where: holderBinCode(prefix, h, x.level, x.bin), holder: x.kind === "box" ? `กล่อง ${x.box.code}` : h.kind === "item" ? "วางในตู้" : "วางในช่อง", code: x.line.code, name: x.line.name, qty: x.line.qty, unit: x.line.unit ?? "",
      rack_id: h.id, holder_kind: h.kind, level: x.level, bin: x.bin, box_id: x.kind === "box" ? x.box.id : null, bin_item_id: x.kind === "bin" ? x.line.id : null });
  }
  for (const st of tree.items.filter((x) => x.floor_id === floorId && x.kind === "box_stack")) {
    for (const b of boxesOfStack(boxes, st.id)) for (const l of b.contents ?? []) {
      rows.push({ where: `${prefix}กอง ${st.label || "?"} ชั้นที่ ${b.layer}`, holder: `กล่อง ${b.code}`, code: l.code, name: l.name, qty: l.qty, unit: l.unit ?? "", rack_id: null, holder_kind: null, level: null, bin: null, box_id: b.id, bin_item_id: null });
    }
  }
  return rows;
}

// ══ ผูกสต็อกแบบ A "ช่อง = ที่อยู่ของสต็อก" (เจ้าของเลือก 2026-12-03) ══
// ยอดจริงมาจาก ledger กลาง (รับของ/QC/ใบขาย) · ช่องบอกว่าของอยู่ไหน · เทียบ "ยอดระบบในโซน" กับ "ของในช่องรวมทุกช่องของโซนนั้น"

/** ยอดคงเหลือ 1 แถว (SKU × โซน) จาก erp_playground_stock_balances — ไม่มีต้นทุน */
export type WhStockRow = { product_id: string; warehouse_id: string; qty_on_hand: number; code: string; name: string; unit: string | null; image_url?: string | null };
export const stockKey = (zone: string, sku: string) => `${zone}:${sku}`;
/** ของในช่องรวมต่อ (โซน, SKU): ของวางตรงในชั้นวาง/ตู้ + ของในกล่องที่อยู่ในช่องชั้นวาง (กองกล่องไม่มีโซน = ไม่นับ) */
export function locatedQty(tree: Pick<WhLayoutTree, "racks" | "items">, items: WhBinItem[], boxes: WhBox[]): Map<string, number> {
  const zoneOf = new Map<string, string | null>([...tree.racks.map((r) => [r.id, r.warehouse_id ?? null] as const), ...tree.items.map((x) => [x.id, x.warehouse_id ?? null] as const)]);
  const m = new Map<string, number>();
  const add = (zone: string | null | undefined, sku: string | null | undefined, q: number) => { if (!zone || !sku) return; const k = stockKey(zone, sku); m.set(k, Math.round(((m.get(k) ?? 0) + q) * 1000) / 1000); };
  for (const it of items) add(zoneOf.get(holderIdOf(it)), it.sku_id, it.qty);
  for (const b of boxes) if (b.rack_id) for (const l of b.contents ?? []) add(zoneOf.get(b.rack_id), l.sku_id, l.qty);
  return m;
}
export type StockTone = "ok" | "short" | "over" | "nostock";
/** ป้ายเทียบยอด (ข้อเสนอ 1): ตรง · ยังไม่มีที่อยู่ X (ระบบมากกว่าในช่อง) · ในช่องเกินระบบ X · ไม่มียอดในระบบ */
export function stockBadge(sys: number | undefined, located: number): { tone: StockTone; diff: number } {
  const s = sys ?? 0;
  const diff = Math.round((s - located) * 1000) / 1000;
  if (sys == null || s <= 0) return { tone: "nostock", diff };
  if (Math.abs(diff) < 1e-9) return { tone: "ok", diff: 0 };
  return diff > 0 ? { tone: "short", diff } : { tone: "over", diff };
}
/** ของในโซนที่ยังไม่ได้จัดเข้าช่อง (ยอดระบบ > ของในช่อง) เรียงจำนวนที่ขาดมาก→น้อย */
export function unlocatedRows(stock: WhStockRow[], located: Map<string, number>, zone: string): (WhStockRow & { located: number; missing: number })[] {
  return stock.filter((r) => r.warehouse_id === zone && r.qty_on_hand > 0)
    .map((r) => { const loc = located.get(stockKey(zone, r.product_id)) ?? 0; return { ...r, located: loc, missing: Math.round((r.qty_on_hand - loc) * 1000) / 1000 }; })
    .filter((r) => r.missing > 0).sort((a, b) => b.missing - a.missing);
}
/** ที่อยู่หลักของ SKU ในโซน (ข้อเสนอ 5 → erp_playground_stock_balances.location_code): ช่องที่มีของมากสุด + จำนวนช่องอื่น เช่น "A-2F-R-03-1-2 (+2)" */
export function primaryLocation(cands: { code: string; qty: number }[]): string | null {
  if (!cands.length) return null;
  const best = cands.slice().sort((a, b) => b.qty - a.qty || a.code.localeCompare(b.code))[0];
  return cands.length > 1 ? `${best.code} (+${cands.length - 1})` : best.code;
}
/** location_code ที่ระบบนี้เขียนเอง (ลบทิ้งได้เมื่อไม่มีของในช่องแล้ว) — ที่คนพิมพ์เองหน้า /inventory จะไม่ถูกลบ */
export const isLayoutLocation = (v: string | null | undefined) => !!v && /^[^\s]+-[^\s]+-\d+-\d+( \(\+\d+\))?$/.test(v);
/** เหตุผลหยิบออก (ข้อเสนอ 3) */
export const PICK_REASONS = {
  sale: { label: "ขาย/ส่งของ", hint: "ไม่แตะสต็อก (ตัดตอนใบขายจัดส่งแล้ว)" },
  scrap: { label: "ของเสีย", hint: "โอนสต็อกไปโซนของเสีย (WH-SCRAP)" },
  lost: { label: "ของหาย", hint: "ปรับลดยอดสต็อก (ต้องมีสิทธิ์ปรับยอด)" },
} as const;
export type PickReason = keyof typeof PICK_REASONS;

// ══ ที่พักชั้นวาง + โหมดทดลองวางผัง (2026-12-04 · เจ้าของเลือก ร่างแบบ A · ที่พักแบบ A · ข้อเสนอ 1-5) ══
// ที่พัก = พื้นที่เส้นประข้างตึก (ขวามือ นอกพื้นชั้น) · ชิ้นที่พักอยู่ parked = true · pos_x/pos_y นับจากมุมที่พัก
//   (ขยายตึกทีหลัง ของที่พักก็ไม่หล่นเข้ามาทับพื้น) · ไม่ลบ ของในช่อง/กล่องยังผูกอยู่ · ไม่นับชน/ทางเดิน/ใบพิมพ์ผัง
// ร่าง = แถว erp_wh_floor_versions kind = 'draft' (ระบบประวัติผังเดิม) · ใช้ผังจริง = ส่งชุดในร่างผ่าน save_floor เดิม (id เดิม = ย้าย ไม่สร้างใหม่)

/** ระยะจากขอบพื้นถึงที่พัก (เลยผนังรอบตึก) · ที่พักกว้างอย่างน้อย (เมตร) */
export const PARK_GAP = 1.5, PARK_MIN_W = 6;
export type ParkArea = { x: number; y: number; w: number; d: number };
export const isParked = (x: { parked?: boolean | null }) => !!x.parked;
/** วัตถุที่ยกไปพักได้: ไม่ใช่ของติดผนัง / ตัวกั้น / ของชิ้นเล็กบนโต๊ะ (ชั้นวางพักได้ทุกตัว) */
export const canParkItem = (x: Pick<WhFloorItem, "kind">) => { const d = ITEM_DEF[x.kind]; return !!d && !d.wall && !d.barrier && !d.small && !d.light; };
const ceilHalf = (v: number) => Math.ceil(v * 2 - 1e-6) / 2;
/** กรอบที่พักของชั้น (พิกัดเดียวกับพื้นชั้น) — โตตามของที่พักอยู่ */
export function parkArea(W: number, D: number, parked: Rect[]): ParkArea {
  const w = Math.max(PARK_MIN_W, ...parked.map((p) => p.pos_x + p.width + 0.5));
  const d = Math.max(D, 6, ...parked.map((p) => p.pos_y + p.depth + 0.5));
  return { x: W + PARK_GAP, y: 0, w: ceilHalf(w), d: ceilHalf(d) };
}
/** ชิ้นที่พักอยู่ในชั้นนี้ (ชั้นวาง + วัตถุ) */
export function parkedOfFloor(tree: Pick<WhLayoutTree, "racks" | "items">, floorId: string): ((WhRack & { _k: "rack" }) | (WhFloorItem & { _k: "item" }))[] {
  return [
    ...tree.racks.filter((r) => r.floor_id === floorId && r.parked).map((r) => ({ ...r, _k: "rack" as const })),
    ...(tree.items ?? []).filter((x) => x.floor_id === floorId && x.parked).map((x) => ({ ...x, _k: "item" as const })),
  ];
}
/** ที่ว่างในที่พักสำหรับชิ้น w×d (นับจากมุมที่พัก) · เต็ม = ต่อแถวใหม่ด้านล่าง (ที่พักโตตาม) */
export function parkSpot(w: number, d: number, parked: (Rect & { id?: string })[], W: number, D: number): { x: number; y: number } {
  const a = parkArea(W, D, parked);
  const spot = findFreeSpot(w, d, parked, Math.max(a.w, w), a.d, 0.5);
  if (spot) return spot;
  return { x: 0, y: ceilHalf(Math.max(0, ...parked.map((p) => p.pos_y + p.depth)) + 0.5) };
}
/** ตำแหน่งในภาพ 3D: ชิ้นที่พักอยู่ = เลื่อนไปอยู่ในกรอบที่พัก · ชิ้นบนพื้น = เหมือนเดิม */
export function toStage<X extends Rect & { parked?: boolean }>(x: X, pk: ParkArea | null): X {
  return x.parked && pk ? { ...x, pos_x: Math.round((x.pos_x + pk.x) * 1000) / 1000, pos_y: Math.round((x.pos_y + pk.y) * 1000) / 1000 } : x;
}
/** จุดกลาง (cx, cy) ตกในที่พักไหม (เผื่อขอบ 0.5 ม.) */
export const inPark = (cx: number, cy: number, pk: ParkArea | null) => !!pk && cx >= pk.x - 0.5 && cx <= pk.x + pk.w + 0.5 && cy >= pk.y - 0.5 && cy <= pk.y + pk.d + 0.5;

/** ผังชั้นจากเวอร์ชัน/ร่าง ใส่แทนของในชั้นนั้น (ชั้นอื่นเหมือนเดิม) */
export function withFloorSnapshot<T extends Pick<WhLayoutTree, "racks" | "zones" | "parts" | "items">>(tree: T, floorId: string, s: WhFloorSnapshot): T {
  const fix = <X extends { floor_id: string }>(list: X[]) => list.map((x) => ({ ...x, floor_id: floorId }));
  return {
    ...tree,
    racks: [...tree.racks.filter((r) => r.floor_id !== floorId), ...fix(s.racks ?? [])],
    zones: [...tree.zones.filter((z) => z.floor_id !== floorId), ...fix(s.zones ?? [])],
    parts: [...(tree.parts ?? []).filter((x) => x.floor_id !== floorId), ...fix(s.parts ?? [])],
    items: [...(tree.items ?? []).filter((x) => x.floor_id !== floorId), ...fix(s.items ?? [])],
  };
}
/** ชื่อร่างถัดไป: ร่าง A, ร่าง B … */
export function nextDraftLabel(used: string[]): string {
  const set = new Set(used.map((s) => s.trim()));
  for (let i = 0; i < 26; i++) { const l = `ร่าง ${String.fromCharCode(65 + i)}`; if (!set.has(l)) return l; }
  return `ร่าง ${used.length + 1}`;
}

type CmpPiece = Rect & { id: string; parked?: boolean };
export type DraftCompare = {
  /** ย้ายที่บนพื้น (รวมหมุน/ยืด) */
  moved: SnapshotDiffItem[];
  /** ยกไปที่พัก (ผังจริงอยู่บนพื้น) */
  parked: SnapshotDiffItem[];
  /** เอาจากที่พักกลับลงพื้น */
  unparked: SnapshotDiffItem[];
  added: SnapshotDiffItem[];
  removed: SnapshotDiffItem[];
  /** แก้อย่างอื่น (ชื่อ ระดับ สี ฯลฯ) ไม่ได้ย้าย */
  changed: SnapshotDiffItem[];
  /** ตำแหน่งในผังจริงของชิ้นที่ย้าย/ยกไปพัก/เอาออก (วาดเงาแดง) */
  ghosts: CmpPiece[];
};
/** เทียบร่างกับผังจริง (ข้อเสนอ 1): ย้าย · ฝากที่พัก · เอากลับ · เพิ่ม · เอาออก · แก้ */
export function compareDraft(real: WhFloorSnapshot, draft: WhFloorSnapshot): DraftCompare {
  const out: DraftCompare = { moved: [], parked: [], unparked: [], added: [], removed: [], changed: [], ghosts: [] };
  const GEO = ["pos_x", "pos_y", "width", "depth", "rot"];
  const run = <X extends CmpPiece>(kind: SnapshotDiffItem["kind"], a: X[], b: X[], keys: readonly string[], label: (x: X) => string) => {
    const am = new Map(a.map((x) => [x.id, x]));
    const bm = new Map(b.map((x) => [x.id, x]));
    for (const x of b) {
      const r = am.get(x.id);
      const it = { kind, id: x.id, label: label(x) };
      if (!r) { out.added.push(it); continue; }
      const rp = !!r.parked, dp = !!x.parked;
      if (!rp && dp) { out.parked.push(it); out.ghosts.push(r); continue; }
      if (rp && !dp) { out.unparked.push(it); continue; }
      const ra = r as unknown as Record<string, unknown>, xa = x as unknown as Record<string, unknown>;
      const geoKeys = keys.filter((k) => GEO.includes(k)), other = keys.filter((k) => !GEO.includes(k));
      if (JSON.stringify(pickKeys(ra, geoKeys)) !== JSON.stringify(pickKeys(xa, geoKeys))) { if (!dp) { out.moved.push(it); out.ghosts.push(r); } else out.changed.push(it); }
      else if (JSON.stringify(pickKeys(ra, other)) !== JSON.stringify(pickKeys(xa, other))) out.changed.push(it);
    }
    for (const r of a) if (!bm.has(r.id)) { out.removed.push({ kind, id: r.id, label: label(r) }); if (!r.parked) out.ghosts.push(r); }
  };
  run("rack", real.racks ?? [], draft.racks ?? [], RACK_KEYS, (r) => r.code);
  run("zone", real.zones ?? [], draft.zones ?? [], ZONE_KEYS, (z) => z.label);
  run("part", real.parts ?? [], draft.parts ?? [], PART_KEYS, (p) => p.label || PART_KIND_LABEL[p.kind] || "โครงอาคาร");
  run("item", real.items ?? [], draft.items ?? [], ITEM_KEYS, (x) => x.label || ITEM_DEF[x.kind]?.label || "วัตถุ");
  return out;
}
/** ร่างต่างจากผังจริงไหม (ปุ่ม "ใช้ผังนี้จริง" กดได้เมื่อ true) */
export function draftHasChanges(c: DraftCompare | null | undefined): boolean {
  return !!c && [c.moved, c.parked, c.unparked, c.added, c.removed, c.changed].some((l) => l.length > 0);
}
/** สรุปสั้น เช่น "ย้าย 3 · ฝาก 1" · ไม่ต่างเลย = "ยังเหมือนผังจริง" */
export function draftSummary(c: DraftCompare, t: (th: string, en: string) => string = (th) => th): string {
  const p: string[] = [];
  if (c.moved.length) p.push(`${t("ย้าย", "Moved")} ${c.moved.length}`);
  if (c.parked.length) p.push(`${t("ฝาก", "Parked")} ${c.parked.length}`);
  if (c.unparked.length) p.push(`${t("เอากลับ", "Put back")} ${c.unparked.length}`);
  if (c.added.length) p.push(`${t("เพิ่ม", "Added")} ${c.added.length}`);
  if (c.removed.length) p.push(`${t("เอาออก", "Removed")} ${c.removed.length}`);
  if (c.changed.length) p.push(`${t("แก้", "Edited")} ${c.changed.length}`);
  return p.length ? p.join(" · ") : t("ยังเหมือนผังจริง", "Same as the real layout");
}
/** ของที่ผูกกับชั้นวาง/ตู้/กอง (ของในช่อง + กล่อง) */
export function goodsCount(id: string, binItems: Pick<WhBinItem, "rack_id" | "item_id">[], boxes: Pick<WhBox, "rack_id" | "stack_id">[]): number {
  return binItems.filter((x) => x.rack_id === id || x.item_id === id).length + boxes.filter((b) => b.rack_id === id || b.stack_id === id).length;
}
/**
 * ก่อน "ใช้ผังนี้จริง" (ข้อเสนอ 3): ชิ้นที่ยังอยู่ที่พัก + ของข้างใน · ชิ้นที่ร่างเอาออกแต่ยังมีของ (= ใช้ไม่ได้ ต้องย้ายของ/พักแทน)
 */
export function draftApplyCheck(real: WhFloorSnapshot, draft: WhFloorSnapshot, binItems: Pick<WhBinItem, "rack_id" | "item_id">[], boxes: Pick<WhBox, "rack_id" | "stack_id">[]) {
  const label = (x: WhRack | WhFloorItem) => ("code" in x ? x.code : x.label || ITEM_DEF[x.kind]?.label || "วัตถุ");
  const parked = [...(draft.racks ?? []), ...(draft.items ?? [])].filter((x) => x.parked).map((x) => ({ id: x.id, label: label(x), goods: goodsCount(x.id, binItems, boxes) }));
  const keep = new Set([...(draft.racks ?? []), ...(draft.items ?? [])].map((x) => x.id));
  // กองกล่องลบพร้อมกล่องได้ (คืนได้จากถังขยะ) — กันเฉพาะของในช่อง + ชั้นวางที่มีกล่อง (ตรงกับด่านใน API)
  const blocked = [...(real.racks ?? []), ...(real.items ?? [])].filter((x) => !keep.has(x.id)).map((x) => ({
    id: x.id, label: label(x),
    goods: binItems.filter((b) => b.rack_id === x.id || b.item_id === x.id).length + ("code" in x ? boxes.filter((b) => b.rack_id === x.id).length : 0),
  })).filter((x) => x.goods > 0);
  return { parked, parkedGoods: parked.reduce((s, x) => s + x.goods, 0), blocked };
}

// ══ ระบบแสง (2026-12-05 · เจ้าของเลือก แบบ C + ข้อเสนอ 1 คุณภาพภาพ · 2 แดดเข้าหน้าต่างตามทิศ/เวลา · 3 สวิตช์เป็นโซน · 4 เตือนช่องมืด) ══
// ค่าความสว่างทั้งหมด = "ค่าประมาณ" (lux) ไว้วางแผนติดไฟ ไม่ใช่ค่าจากเครื่องวัด · ไม่นับแสงสะท้อนละเอียด (ใช้ค่าเฉลี่ยรวมแทน)

export const isLamp = (x: Pick<WhFloorItem, "kind">) => !!ITEM_DEF[x.kind]?.light;
/** วัตต์ของโคม (ยังไม่ตั้ง = ค่าตั้งต้นของชนิด) */
export function lampWatts(x: Pick<WhFloorItem, "kind" | "watts">): number {
  const d = ITEM_DEF[x.kind]?.light;
  return !d ? 0 : x.watts == null ? d.watts : Math.max(0, num(x.watts, d.watts));
}
/** ลูเมนของโคม = วัตต์ × ลูเมนต่อวัตต์ของชนิด */
export function lampLumen(x: Pick<WhFloorItem, "kind" | "watts">): number {
  const d = ITEM_DEF[x.kind]?.light;
  return d ? lampWatts(x) * d.eff : 0;
}
/** ชื่อสวิตช์ของโคม (ว่าง = "ไม่มีสวิตช์") */
export const NO_ZONE = "";
export const lampZone = (x: Pick<WhFloorItem, "light_zone">) => (x.light_zone ?? "").trim();
/** สวิตช์ทั้งหมดในชั้น: ชื่อ · จำนวนโคม · วัตต์รวม (เรียงชื่อ · ไม่มีสวิตช์อยู่ท้าย) */
export function lightZones(items: Pick<WhFloorItem, "kind" | "watts" | "light_zone" | "parked">[]): { name: string; count: number; watts: number }[] {
  const m = new Map<string, { name: string; count: number; watts: number }>();
  for (const x of items) {
    if (!isLamp(x) || x.parked) continue;
    const z = lampZone(x), cur = m.get(z) ?? { name: z, count: 0, watts: 0 };
    cur.count++; cur.watts += Math.round(lampWatts(x));
    m.set(z, cur);
  }
  return [...m.values()].sort((a, b) => (a.name === NO_ZONE ? 1 : b.name === NO_ZONE ? -1 : a.name.localeCompare(b.name, "th", { numeric: true })));
}
/** ชื่อสวิตช์ถัดไป: "สวิตช์ 1", "สวิตช์ 2" … */
export function nextZoneName(used: string[]): string {
  const set = new Set(used);
  for (let i = 1; i < 500; i++) if (!set.has(`สวิตช์ ${i}`)) return `สวิตช์ ${i}`;
  return `สวิตช์ ${used.length + 1}`;
}

export type Vec3 = { x: number; y: number; z: number };
export type LightLamp = { x: number; y: number; z: number; lumen: number; /** สีแสง #RRGGBB */ color?: string; /** มุมกระจาย (ครึ่งกรวย เรเดียน) */ angle?: number };
/** สีแสงตามเคลวิน (2700 วอร์ม · 4000 กลาง · 6500 ขาวอมฟ้า) */
export const KELVIN_PRESETS = [{ k: 3000, label: "วอร์ม" }, { k: 4000, label: "กลาง" }, { k: 6500, label: "ขาว" }] as const;
export const lampKelvin = (x: Pick<WhFloorItem, "kelvin">) => x.kelvin ?? 4000;
export function kelvinHex(k: number): string {
  const stops: [number, [number, number, number]][] = [[2700, [255, 197, 138]], [4000, [255, 236, 214]], [6500, [236, 243, 255]]];
  const kk = Math.min(6500, Math.max(2700, k));
  const i = kk <= 4000 ? 0 : 1, [k0, a] = stops[i], [k1, b] = stops[i + 1], t = (kk - k0) / (k1 - k0);
  return "#" + a.map((v, j) => Math.round(v + (b[j] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
}
/** หน้าต่าง: จุดกลางบนผนัง (x, y) · ขอบล่าง/บนกระจก · กว้าง · ทิศที่หันเข้าห้อง (nx, ny) */
export type LightWindow = { x: number; y: number; z0: number; z1: number; w: number; nx: number; ny: number };
export type LightBlocker = { x: number; y: number; w: number; d: number; h: number };
export type LightScene = {
  lamps: LightLamp[]; windows: LightWindow[]; blockers: LightBlocker[];
  /** ทิศไปหาดวงอาทิตย์ (พิกัดผัง: x ขวา · y ลงล่างของผัง · z ขึ้น) · null = กลางคืน */
  sun: Vec3 | null;
  /** แสงข้างนอก (lux): ท้องฟ้า + แดดตรง */
  outdoor: { sky: number; direct: number };
  /** แสงสะท้อนเฉลี่ยทั้งห้อง (lux) */
  indirect: number;
};
const GLASS_T = 0.6;        // แสงผ่านกระจก
const REFLECT = 0.3;        // ส่วนที่สะท้อนกลับมาเป็นแสงรวมทั้งห้อง
const LAT_TH = 13.75;       // กรุงเทพฯ

/** ตำแหน่งดวงอาทิตย์ (ค่าประมาณ): มุมเงย el · ทิศ az (เรเดียน · วัดจากทิศเหนือตามเข็มนาฬิกา) */
export function sunPosition(hour: number, month: number, latDeg = LAT_TH): { el: number; az: number } {
  const rad = Math.PI / 180;
  const doy = Math.round((Math.min(12.99, Math.max(0.5, month)) - 1) * 30.4 + 15);   // เดือนมีเศษได้ (วันที่ในเดือน → monthWithDay)
  const dec = 23.44 * rad * Math.sin(((2 * Math.PI) / 365) * (doy - 81));
  const ha = (hour - 12) * 15 * rad, lat = latDeg * rad;
  const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  const cosAz = (Math.sin(dec) - Math.sin(el) * Math.sin(lat)) / Math.max(1e-6, Math.cos(el) * Math.cos(lat));
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (ha > 0) az = 2 * Math.PI - az;
  return { el, az };
}
/** เดือน + วันที่ → "เดือนมีเศษ" ให้ sunPosition คิดรายวัน (รอบ ④) */
export const monthWithDay = (month: number, day?: number | null) => month + ((day ?? 15) - 15) / 30.4;
/** ทิศเหนือบนผัง (เวกเตอร์ x ขวา · y ลง) — ใช้วางป้าย "ทิศเหนือ" */
export const northVec = (northDeg: number) => ({ x: Math.sin((northDeg * Math.PI) / 180), y: -Math.cos((northDeg * Math.PI) / 180) });
/** แดดภายนอก (ภาพรวมสาขา/ตึก): ทิศไปหาดวงอาทิตย์ · null = กลางคืน */
export function outdoorSun(hour: number, month: number, day: number | null | undefined, northDeg: number): { dir: Vec3 | null; el: number } {
  const sp = sunPosition(hour, monthWithDay(month, day));
  return { dir: sunPlanDir(sp, northDeg), el: sp.el };
}
/** ทิศไปหาดวงอาทิตย์ในพิกัดผัง (northDeg = ทิศเหนืออยู่ตรงไหนของผัง ตามเข็มนาฬิกาจากด้านบน) · ใต้ขอบฟ้า = null */
export function sunPlanDir(sun: { el: number; az: number }, northDeg: number): Vec3 | null {
  if (sun.el <= 0.01) return null;
  const a = sun.az + (northDeg * Math.PI) / 180;   // มุมบนผัง จากด้านบนตามเข็มนาฬิกา
  const c = Math.cos(sun.el);
  return { x: Math.sin(a) * c, y: -Math.cos(a) * c, z: Math.sin(sun.el) };
}
/** แสงข้างนอก (lux · ค่าประมาณท้องฟ้าโปร่งบางส่วน) */
export function outdoorLight(sun: { el: number }): { sky: number; direct: number } {
  const s = Math.max(0, Math.sin(sun.el));
  return s <= 0 ? { sky: 0, direct: 0 } : { sky: Math.round(15000 * Math.pow(s, 0.7)), direct: Math.round(65000 * s) };
}
/** หน้าต่างในชั้น → ข้อมูลแสง (หันเข้าห้อง = ฝั่งกลางพื้น) */
export function windowsOf(parts: Pick<WhFloorPart, "kind" | "pos_x" | "pos_y" | "width" | "depth" | "sill_h" | "height" | "style">[], W: number, D: number): LightWindow[] {
  const win = (p: (typeof parts)[number], z0: number, z1: number): LightWindow => {
    const cx = p.pos_x + p.width / 2, cy = p.pos_y + p.depth / 2, horiz = p.width >= p.depth;
    return horiz
      ? { x: cx, y: cy, z0, z1, w: p.width, nx: 0, ny: cy <= D / 2 ? 1 : -1 }
      : { x: cx, y: cy, z0, z1, w: p.depth, nx: cx <= W / 2 ? 1 : -1, ny: 0 };
  };
  const out = parts.filter((p) => p.kind === "window").map((p) => { const v = openingVert(p); return win(p, v.sill, v.top); });   // ความสูงกระจกจริงของแต่ละบาน
  // ผนังกระจก / ประตูกระจก ที่อยู่แนวผนังรอบตึก = แดดเข้าได้เหมือนหน้าต่าง (เจ้าของขอ 2026-12-18)
  //   ผนังกระจกที่ซ้อนกันหลายชิ้น = รวมเป็นช่วงเดียว (ไม่นับแสงซ้ำ) · ประตูกระจกที่อยู่บนผนังกระจกแล้ว = ไม่นับซ้ำ
  const onEdge = (p: (typeof parts)[number]) => { const cx = p.pos_x + p.width / 2, cy = p.pos_y + p.depth / 2; return p.width >= p.depth ? cy <= 0.05 || cy >= D - 0.05 : cx <= 0.05 || cx >= W - 0.05; };
  const runs = new Map<string, { p: (typeof parts)[number]; a: number; b: number; z0: number; z1: number; horiz: boolean }[]>();
  for (const p of parts) {
    if (p.kind !== "wall" || !onEdge(p)) continue;
    const g = wallGlassFrom(p); if (g == null) continue;
    const horiz = p.width >= p.depth, key = `${horiz ? "h" : "v"}:${Math.round((horiz ? p.pos_y : p.pos_x) * 100)}:${g}`;
    const a = horiz ? p.pos_x : p.pos_y, b = a + (horiz ? p.width : p.depth);
    const list = runs.get(key) ?? []; list.push({ p, a, b, z0: g, z1: OPENING_MAX_TOP, horiz }); runs.set(key, list);
  }
  const covered: { horiz: boolean; at: number; a: number; b: number }[] = [];
  for (const list of runs.values()) {
    list.sort((u, v) => u.a - v.a);
    let cur = { ...list[0] };
    const flush = () => {
      const p = cur.horiz ? { ...cur.p, pos_x: cur.a, width: cur.b - cur.a } : { ...cur.p, pos_y: cur.a, depth: cur.b - cur.a };
      out.push(win(p, cur.z0, cur.z1)); covered.push({ horiz: cur.horiz, at: cur.horiz ? cur.p.pos_y : cur.p.pos_x, a: cur.a, b: cur.b });
    };
    for (const r of list.slice(1)) { if (r.a <= cur.b + EPS) cur.b = Math.max(cur.b, r.b); else { flush(); cur = { ...r }; } }
    flush();
  }
  for (const p of parts) {
    if (p.kind !== "door" || partStyle(p) !== "glass" || !onEdge(p)) continue;
    const horiz = p.width >= p.depth, at = horiz ? p.pos_y : p.pos_x, a = horiz ? p.pos_x : p.pos_y, b = a + (horiz ? p.width : p.depth);
    if (covered.some((c) => c.horiz === horiz && Math.abs(c.at - at) < 0.05 && a >= c.a - EPS && b <= c.b + EPS)) continue;
    const v = openingVert(p); out.push(win(p, v.sill, v.top));
  }
  return out;
}
/** เส้นจาก a ไป b ทะลุกล่องไหนไหม (ไม่นับช่วงใกล้ปลายทั้งสอง) */
function blocked(a: Vec3, b: Vec3, boxes: LightBlocker[]): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  for (const k of boxes) {
    let t0 = 0.02, t1 = 0.98;
    const slab = (o: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-9) return o > lo && o < hi;
      let u = (lo - o) / d, v = (hi - o) / d; if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v); return t0 < t1;
    };
    if (slab(a.x, dx, k.x, k.x + k.w) && slab(a.y, dy, k.y, k.y + k.d) && slab(a.z, dz, 0, k.h)) return true;
  }
  return false;
}
/** แสงรวมทั้งห้อง (lux) = ลูเมนที่เข้าห้องทั้งหมด × สะท้อน ÷ พื้นที่ */
export function indirectLux(lamps: LightLamp[], windows: LightWindow[], sun: Vec3 | null, outdoor: { sky: number; direct: number }, area: number): number {
  let lm = lamps.reduce((s, l) => s + l.lumen, 0);
  for (const w of windows) {
    const A = w.w * (w.z1 - w.z0);
    const sunIn = sun ? Math.max(0, -(w.nx * sun.x + w.ny * sun.y)) : 0;
    lm += A * GLASS_T * (outdoor.sky / 2 + outdoor.direct * sunIn);
  }
  return Math.round((lm * REFLECT) / Math.max(1, area));
}
/** ความสว่าง (lux) ที่จุด p บนผิวที่หันไปทาง n (n = {0,0,1} = พื้น) */
export function illuminanceAt(p: Vec3, n: Vec3, sc: LightScene, occlude = true): number {
  let e = sc.indirect * (n.z > 0.5 ? 1 : 0.6);
  for (const l of sc.lamps) {
    const dx = l.x - p.x, dy = l.y - p.y, dz = l.z - p.z;
    if (dz <= 0.05) continue;
    const r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2);
    const cosR = (n.x * dx + n.y * dy + n.z * dz) / r;
    if (cosR <= 0) continue;
    if (occlude && sc.blockers.length && blocked(p, l, sc.blockers)) continue;
    e += (l.lumen / Math.PI) * (dz / r) * cosR / r2;
  }
  for (const w of sc.windows) {
    const A = w.w * (w.z1 - w.z0);
    const cz = (w.z0 + w.z1) / 2;
    const vx = p.x - w.x, vy = p.y - w.y, vz = p.z - cz;
    const r2 = Math.max(A, vx * vx + vy * vy + vz * vz), r = Math.sqrt(r2);
    const cosW = (w.nx * vx + w.ny * vy) / r;
    const cosR = -(n.x * vx + n.y * vy + n.z * vz) / r;
    if (cosW > 0 && cosR > 0) e += ((sc.outdoor.sky / 2) * GLASS_T / Math.PI) * A * cosW * cosR / r2;
    // แดดตรง: เส้นจากจุดนี้ไปหาดวงอาทิตย์ลอดช่องหน้าต่างไหม
    const s = sc.sun;
    if (!s) continue;
    const sn = w.nx * s.x + w.ny * s.y;
    if (sn >= -1e-6) continue;   // แดดอยู่ฝั่งในห้อง = ไม่เข้าหน้าต่างนี้
    const t = (w.nx * (w.x - p.x) + w.ny * (w.y - p.y)) / sn;
    if (t <= 0) continue;
    const qx = p.x + s.x * t, qy = p.y + s.y * t, qz = p.z + s.z * t;
    const along = Math.abs(w.nx ? qy - w.y : qx - w.x);
    if (along > w.w / 2 || qz < w.z0 || qz > w.z1) continue;
    const cs = n.x * s.x + n.y * s.y + n.z * s.z;
    if (cs > 0 && !(occlude && sc.blockers.length && blocked(p, { x: qx, y: qy, z: qz }, sc.blockers))) e += sc.outdoor.direct * GLASS_T * cs;
  }
  return e;
}
/** แผนที่ความสว่างของพื้น: ช่องละ step ม. · values = lux (แถว × คอลัมน์) · darkPct = % พื้นที่ต่ำกว่าเกณฑ์ */
export function floorLux(sc: LightScene, W: number, D: number, threshold: number, step = 0.5): { cols: number; rows: number; step: number; values: number[]; max: number; darkPct: number } {
  const cols = Math.max(1, Math.ceil(W / step)), rows = Math.max(1, Math.ceil(D / step));
  // งานหนักเกิน (ชิ้นเยอะมาก) = ไม่คิดเงาบัง เพื่อไม่ให้หน้าค้าง
  const occlude = cols * rows * (sc.lamps.length + sc.windows.length) * sc.blockers.length < 6e6;
  const values: number[] = new Array(cols * rows);
  let max = 0, dark = 0, inside = 0;
  const up = { x: 0, y: 0, z: 1 };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const p = { x: Math.min(W, (i + 0.5) * step), y: Math.min(D, (j + 0.5) * step), z: 0.01 };
    const under = sc.blockers.some((k) => p.x > k.x && p.x < k.x + k.w && p.y > k.y && p.y < k.y + k.d);
    const v = Math.round(illuminanceAt(p, up, sc, occlude));
    values[j * cols + i] = under ? -1 : v;
    if (under) continue;
    inside++; if (v < threshold) dark++; if (v > max) max = v;
  }
  return { cols, rows, step, values, max, darkPct: inside ? Math.round((dark / inside) * 100) : 0 };
}
/** สีแผนที่ความสว่าง: มืด (น้ำเงิน) → เขียว → ส้ม → สว่างมาก (ครีม) · ref = ค่าที่ถือว่า "สว่างพอดี" */
export function luxColor(lux: number, ref: number): [number, number, number] {
  const stops: [number, number, number][] = [[24, 95, 165], [29, 158, 117], [239, 159, 39], [250, 238, 218]];
  const v = Math.max(0, Math.min(0.999, lux / (ref * 2))) * 3, i = Math.floor(v), f = v - i, a = stops[i], b = stops[i + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}
/** เกณฑ์ "หยิบของสบาย" เริ่มต้น (lux · ตามแนวทางคลังสินค้าทั่วไป 150-300) */
export const DEFAULT_LUX_MIN = 200;

export type DarkBin = { holderId: string; kind: "rack" | "item"; level: number; bin: number; lux: number };
/**
 * ช่องที่มืดเกินหยิบของสบาย (ข้อเสนอ 4): วัดที่หน้าช่อง (กลางช่อง ครึ่งความสูงระดับ) ทั้งสองฝั่งของชั้นวาง เอาฝั่งที่สว่างกว่า
 *   ระนาบวัดเอียง 45° (หันออกจากช่อง + ขึ้นฟ้า) = มุมที่คนก้มมองของ/ป้ายในช่อง — วัดตั้งตรงล้วนจะมืดเกินจริงใต้โคมสูง
 * ตู้ = ฝั่งหน้าตู้ฝั่งเดียว · ชั้นเลื่อนบนรางยังไม่นับ (ตู้ย่อยเลื่อนได้)
 */
export function darkBins(racks: WhRack[], items: WhFloorItem[], sc: LightScene, threshold: number): DarkBin[] {
  const out: DarkBin[] = [];
  const BASE = 0.1, T = Math.SQRT1_2;
  const tilt = (n: Vec3): Vec3 => ({ x: n.x * T, y: n.y * T, z: T });
  for (const r of racks) {
    if (r.parked) continue;
    const hs = rackLevelHeights(r), along = r.width >= r.depth, len = along ? r.width : r.depth, seg = len / Math.max(1, r.bins);
    let z = BASE;
    for (let l = 0; l < r.levels; l++) {
      const pz = z + hs[l] / 2;
      for (let b = 0; b < r.bins; b++) {
        const c = (b + 0.5) * seg;
        const faces: [Vec3, Vec3][] = along
          ? [[{ x: r.pos_x + c, y: r.pos_y - 0.02, z: pz }, { x: 0, y: -1, z: 0 }], [{ x: r.pos_x + c, y: r.pos_y + r.depth + 0.02, z: pz }, { x: 0, y: 1, z: 0 }]]
          : [[{ x: r.pos_x - 0.02, y: r.pos_y + c, z: pz }, { x: -1, y: 0, z: 0 }], [{ x: r.pos_x + r.width + 0.02, y: r.pos_y + c, z: pz }, { x: 1, y: 0, z: 0 }]];
        const lux = Math.round(Math.max(...faces.map(([p, n]) => illuminanceAt(p, tilt(n), sc))));
        if (lux < threshold) out.push({ holderId: r.id, kind: "rack", level: l + 1, bin: b + 1, lux });
      }
      z += hs[l];
    }
  }
  const FRONT: Record<number, Vec3> = { 0: { x: 0, y: 1, z: 0 }, 1: { x: -1, y: 0, z: 0 }, 2: { x: 0, y: -1, z: 0 }, 3: { x: 1, y: 0, z: 0 } };
  for (const it of items) {
    if (!isStorageItem(it) || it.kind === "mobile_shelf" || it.parked) continue;
    const n = FRONT[it.rot] ?? FRONT[0], lh = it.height / Math.max(1, it.levels);
    const span = it.rot % 2 ? it.depth : it.width;
    const per = it.kind === "hook_rack" ? hookSlotsPerLevel(it) : null;   // ราวตะขอ: ตะขอแต่ละชั้นไม่เท่ากัน (ประมาณจุดวัดแสงตามแนวกว้าง)
    for (let l = 0; l < it.levels; l++) for (let b = 0, nb = per ? per[l] ?? 0 : it.bins; b < nb; b++) {
      const c = ((b + 0.5) / nb) * span;
      const fx = n.x > 0 ? it.pos_x + it.width + 0.02 : n.x < 0 ? it.pos_x - 0.02 : it.pos_x + c;
      const fy = n.y > 0 ? it.pos_y + it.depth + 0.02 : n.y < 0 ? it.pos_y - 0.02 : it.pos_y + c;
      const lux = Math.round(illuminanceAt({ x: fx, y: fy, z: it.elev + (l + 0.5) * lh }, tilt(n), sc));
      if (lux < threshold) out.push({ holderId: it.id, kind: "item", level: l + 1, bin: b + 1, lux });
    }
  }
  return out.sort((a, b) => a.lux - b.lux);
}
/**
 * ฉากแสงของชั้น: โคมที่เปิด (ตามสวิตช์) + หน้าต่าง + ดวงอาทิตย์ตามเวลา/เดือน/ทิศเหนือ + ของที่บังแสง (ชั้นวาง/ตู้ทึบ)
 * offZones = ชื่อสวิตช์ที่ปิดอยู่
 */
export function lightScene(o: {
  racks: WhRack[]; items: WhFloorItem[]; parts: WhFloorPart[]; W: number; D: number;
  hour: number; month: number; northDeg: number; offZones: string[];
}): LightScene {
  const off = new Set(o.offZones);
  const lamps: LightLamp[] = o.items.filter((x) => isLamp(x) && !x.parked && !off.has(lampZone(x)))
    .map((x) => ({ x: x.pos_x + x.width / 2, y: x.pos_y + x.depth / 2, z: lampElev(x), lumen: lampLumen(x), color: kelvinHex(lampKelvin(x)), angle: ITEM_DEF[x.kind]?.light?.angle }));
  const windows = windowsOf(o.parts, o.W, o.D);
  const sp = sunPosition(o.hour, o.month);
  const sun = sunPlanDir(sp, o.northDeg);
  const outdoor = outdoorLight(sp);
  const blockers: LightBlocker[] = [
    ...o.racks.filter((r) => !r.parked).map((r) => ({ x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth, h: rackLevelHeights(r).reduce((s, h) => s + h, 0.15) })),
    ...o.items.filter((x) => !x.parked && !isLamp(x) && x.height >= 1.2 && !ITEM_DEF[x.kind]?.wall).map((x) => ({ x: x.pos_x, y: x.pos_y, w: x.width, d: x.depth, h: x.elev + x.height })),
  ];
  return { lamps, windows, blockers, sun, outdoor, indirect: indirectLux(lamps, windows, sun, outdoor, o.W * o.D) };
}

// ── ตู้เหล็กบานกระจก + ชั้นหนังสือ (เจ้าของเลือก 2026-12-05 · ข้อเสนอ 1-3) ──
/** จำนวนช่องบานกระจกจริง (นับจากบน) — ไม่ตั้ง = ทุกระดับยกเว้นล่างสุด · ไม่เกินจำนวนระดับ */
export const glassLevelsOf = (it: Pick<WhFloorItem, "kind" | "levels" | "glass_levels">) =>
  it.kind !== "glass_cabinet" ? 0 : Math.max(0, Math.min(it.levels, it.glass_levels ?? Math.max(1, it.levels - 1)));
/** ขนาดสำเร็จรูป (ข้อเสนอ 3) */
export const ITEM_PRESETS: Partial<Record<WhItemKind, { key: string; label: string; height: number; levels: number; glass?: number }[]>> = {
  glass_cabinet: [{ key: "tall", label: "สูง 1.85 ม.", height: 1.85, levels: 4, glass: 3 }, { key: "low", label: "เตี้ย 0.9 ม.", height: 0.9, levels: 2, glass: 1 }],
  bookcase: [{ key: "tall", label: "สูง 2.0 ม.", height: 2.02, levels: 6 }, { key: "mid", label: "กลาง 1.06 ม.", height: 1.06, levels: 3 }],
};

/* ───────────── เชื่อมนับสต๊อก (S2) ─────────────
 * รหัสช่องที่หน้านับเก็บใน erp_stock_count_lines.location_code = ผลของ holderBinCode เสมอ
 * เลยแปลงกลับได้ด้วยการไล่ทุกช่องของทุกที่เก็บในชั้นที่ prefix ตรง (ผังหนึ่งชั้นมีไม่กี่ร้อยช่อง เร็วพอ) */

/** ช่องที่หาเจอจากรหัส */
export type WhBinRef = { floorId: string; buildingId: string; siteId: string; holder: WhHolder; level: number; bin: number; code: string };

/** ทุกช่องของชั้น: รหัสช่อง → ที่เก็บ/ระดับ/ช่อง (ใช้ทั้งแปลงรหัสกลับและระบายสีความคืบหน้า) */
export function floorBinIndex(tree: Pick<WhLayoutTree, "racks" | "items">, building: Pick<WhBuilding, "code">, floor: Pick<WhFloor, "id" | "name">): Map<string, { holder: WhHolder; level: number; bin: number }> {
  const prefix = `${building.code}-${floor.name}-`;
  const out = new Map<string, { holder: WhHolder; level: number; bin: number }>();
  for (const h of holdersOfFloor(tree, floor.id))
    for (let level = 1; level <= h.levels; level++)
      for (let bin = 1; bin <= holderBinsAt(h, level); bin++) out.set(holderBinCode(prefix, h, level, bin).toUpperCase(), { holder: h, level, bin });
  return out;
}

/** แปลงรหัสช่อง (เช่น A-2F-A-03-2-1) กลับเป็นที่เก็บ + ระดับ + ช่อง · ไม่เจอ = null (ช่องถูกลบ/รหัสพิมพ์ผิด) */
export function findBinByCode(tree: Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">, code: string): WhBinRef | null {
  const want = code.trim().toUpperCase();
  if (!want) return null;
  for (const f of tree.floors) {
    const b = tree.buildings.find((x) => x.id === f.building_id);
    if (!b || !want.startsWith(`${b.code}-${f.name}-`.toUpperCase())) continue;
    const hit = floorBinIndex(tree, b, f).get(want);
    if (hit) return { floorId: f.id, buildingId: b.id, siteId: b.site_id, ...hit, code: holderBinCode(`${b.code}-${f.name}-`, hit.holder, hit.level, hit.bin) };
  }
  return null;
}

/** ลิงก์เปิดผังคลัง 3D ไปที่ช่องนั้น (กรอบส้ม + เลือกช่อง) · ใส่ countId = ระบายสีความคืบหน้าของรอบนั้นด้วย
 *  ใช้จากหน้านับ/หน้าตรวจผลต่าง: <a href={layoutBinHref(line.location_code, count.id)}> */
export function layoutBinHref(code: string, countId?: string | null): string {
  const q = new URLSearchParams({ loc: code });
  if (countId) q.set("count", countId);
  return `/inventory/layout?${q.toString()}`;
}

/** ลิงก์ไปหน้านับที่ช่องนี้ · ไม่มีรอบที่เปิดอยู่ของโซนนี้ = ส่ง wh (โซนสต็อก) ไปให้หน้านับชวนเปิดรอบ */
/** ลิงก์ "← กลับผัง 3D" ของหน้านับ: รับเฉพาะหน้าในผังคลัง (กันลิงก์พาไปเว็บอื่น) · ไม่ผ่าน = null */
export function safeLayoutBack(back: string | null | undefined): string | null {
  if (!back || back.length > 600 || !/^\/inventory\/layout(?:[/?#]|$)/.test(back) || back.includes("//")) return null;
  return back;
}
export function countBinHref(code: string, countId: string | null, warehouseId?: string | null, back?: string | null): string {
  const q = new URLSearchParams();
  if (countId) q.set("count", countId);
  else if (warehouseId) q.set("wh", warehouseId);
  q.set("loc", code);
  const b = safeLayoutBack(back);
  if (b) q.set("back", b);
  return `/inventory/count?${q.toString()}`;
}

/**
 * อ่านสิ่งที่สแกน/พิมพ์ว่าเป็น "ช่องเก็บ" ไหม (คู่กับ countBinHref · ป้ายที่ระบบพิมพ์เอง)
 *   - QR ใบนับชั้นวาง  …/inventory/count?…&loc=A-2F-R-03-1-1   → { kind: "bin", code }
 *   - QR ป้ายชั้นวาง/ตู้ …/inventory/layout?rack=<id>           → { kind: "holder", id }
 *   - QR ป้ายกล่อง      …/inventory/layout?box=<รหัสกล่อง>     → { kind: "box", code }
 *   - รหัสช่องตรง ๆ (ตึก-ชั้น-ที่เก็บ-ระดับ-ช่อง)                → { kind: "maybe_bin", code } — ต้องเทียบผังจริงก่อน (อาจเป็นรหัส SKU)
 *   - อย่างอื่น = null (ถือเป็นสินค้า)
 */
export type BinScan = { kind: "bin" | "maybe_bin"; code: string } | { kind: "holder"; id: string } | { kind: "box"; code: string };
const BIN_CODE_RE = /^[^\s-]+-[^\s-]+-\S+-\d{1,2}-\d{1,2}$/;
export function parseBinScan(raw: string | null | undefined): BinScan | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/\/inventory\/(count|layout)(\/?)(\?|$)/i.test(s)) {
    let u: URL | null = null;
    try { u = new URL(s, "https://scan.invalid"); } catch { u = null; }
    if (!u) return null;
    if (/^\/inventory\/count\/?$/i.test(u.pathname)) {
      const loc = (u.searchParams.get("loc") ?? "").trim().toUpperCase().replace(/\s+/g, "");
      return loc ? { kind: "bin", code: loc } : null;
    }
    if (/^\/inventory\/layout\/?$/i.test(u.pathname)) {
      // QR ป้ายกล่อง …/inventory/layout?box=BX-0001 (หน้าป้ายกล่อง) → { kind: "box", code }
      const box = (u.searchParams.get("box") ?? "").trim().toUpperCase();
      if (box && box.length <= 40) return { kind: "box", code: box };
      const id = (u.searchParams.get("rack") ?? "").trim();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? { kind: "holder", id } : null;
    }
    return null;
  }
  const c = s.toUpperCase().replace(/\s+/g, "");
  return BIN_CODE_RE.test(c) ? { kind: "maybe_bin", code: c } : null;
}

/** บรรทัดผลนับเท่าที่ต้องใช้ระบายสี (ตรงกับ CountLine ของ /api/inventory/count) */
export type WhCountLineLite = { product_id: string | null; new_item_id?: string | null; product_sku: string | null; system_qty: number; counted_qty: number | null; location_code?: string | null; counted_by?: string | null; counted_at?: string | null };
/** ok = นับแล้ว (ตรง หรือต่างนิดเดียว) · diff = ต่างจากยอดระบบมาก (ตามเกณฑ์) · busy = กำลังนับ (มีคนบันทึกในช่องนี้ภายใน 10 นาที) */
export type WhBinCountStatus = "ok" | "diff" | "busy";
/** เกณฑ์ "ต่างมาก" (เจ้าของเลือก 2026-12-07 ข้อเสนอ 1): ต่าง ≥ pct% หรือ ≥ qty ชิ้น · 0 = ไม่ใช้เกณฑ์นั้น · ตั้งทั้งคู่เป็น 0 = ต่างเท่าไหร่ก็นับว่ามาก */
export type CountDiffRule = { pct: number; qty: number };
export const COUNT_DIFF_DEFAULT: CountDiffRule = { pct: 10, qty: 5 };
/** "กำลังนับ" = มีคนบันทึกในช่องภายในกี่นาที (ข้อเสนอ 2) */
export const COUNT_BUSY_MIN = 10;
export function cleanDiffRule(v: unknown): CountDiffRule | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => (x !== null && x !== "" && Number.isFinite(Number(x)) ? Math.max(0, Math.min(100000, Number(x))) : null);
  const pct = n(o.pct), qty = n(o.qty);
  return pct == null || qty == null ? null : { pct, qty };
}
/** ต่างจากยอดระบบ "มาก" ไหม (ยอดระบบ 0 แต่นับได้ = มากเสมอเมื่อใช้เกณฑ์ %) */
export function isBigDiff(counted: number, system: number, rule: CountDiffRule = COUNT_DIFF_DEFAULT): boolean {
  const d = Math.abs(counted - system);
  if (d < 1e-9) return false;
  if (rule.qty <= 0 && rule.pct <= 0) return true;
  if (rule.qty > 0 && d >= rule.qty - 1e-9) return true;
  if (rule.pct > 0) return system <= 0 || (d / Math.abs(system)) * 100 >= rule.pct - 1e-9;
  return false;
}
type CountStatusOpts = { rule?: CountDiffRule; now?: number; busyMin?: number };
const countKeyOf = (l: WhCountLineLite) => l.product_id ?? l.new_item_id ?? l.product_sku ?? "";
const isRecent = (l: WhCountLineLite, now: number, min: number) => {
  const t = l.counted_at ? Date.parse(l.counted_at) : NaN;
  return Number.isFinite(t) && now - t >= -60_000 && now - t <= min * 60_000;
};

/** สถานะต่อช่อง: กำลังนับ / นับแล้ว / ต่างมาก (ช่องที่ไม่อยู่ในผล = ยังไม่นับ)
 *  ผลต่างคิดระดับ SKU = ผลรวมที่นับทุกช่อง − system_qty → SKU ที่ต่างมาก ทำให้ทุกช่องที่มี SKU นั้นเป็น "ต่างมาก"
 *  กำลังนับ มาก่อน (ยังนับไม่จบ ผลต่างยังเชื่อไม่ได้) · ป๊อปเลือกช่องในหน้านับ กับหน้าผังคลัง ใช้กติกาตัวนี้ตัวเดียวกัน */
export function binCountStatus(lines: WhCountLineLite[], o: CountStatusOpts = {}): Map<string, WhBinCountStatus> {
  const rule = o.rule ?? COUNT_DIFF_DEFAULT, now = o.now ?? Date.now(), busyMin = o.busyMin ?? COUNT_BUSY_MIN;
  const sum = new Map<string, { counted: number; system: number }>();
  for (const l of lines) {
    if (l.counted_qty == null) continue;
    const k = countKeyOf(l); const s = sum.get(k) ?? { counted: 0, system: Number(l.system_qty) || 0 };
    s.counted += Number(l.counted_qty) || 0; sum.set(k, s);
  }
  const out = new GroupAwareMap<WhBinCountStatus>();
  for (const l of lines) {
    if (l.counted_qty == null || !l.location_code) continue;
    const code = l.location_code.trim().toUpperCase();
    if (isRecent(l, now, busyMin)) { out.set(code, "busy"); continue; }
    if (out.get(code) === "busy") continue;
    const s = sum.get(countKeyOf(l));
    if (s && isBigDiff(s.counted, s.system, rule)) out.set(code, "diff"); else if (!out.has(code)) out.set(code, "ok");
  }
  return out;
}

/** ใครกำลังนับช่องไหน (บันทึกล่าสุดภายใน 10 นาที) → รหัสช่อง → ชื่อ + เวลา */
export function binBusyBy(lines: WhCountLineLite[], o: { now?: number; busyMin?: number } = {}): Map<string, { by: string; at: string }> {
  const now = o.now ?? Date.now(), busyMin = o.busyMin ?? COUNT_BUSY_MIN;
  const out = new Map<string, { by: string; at: string }>();
  for (const l of lines) {
    if (!l.location_code || !isRecent(l, now, busyMin)) continue;
    const code = l.location_code.trim().toUpperCase(), cur = out.get(code);
    if (!cur || Date.parse(l.counted_at!) > Date.parse(cur.at)) out.set(code, { by: (l.counted_by ?? "").split("@")[0] || "มีคน", at: l.counted_at! });
  }
  return out;
}


// ══ หน้าตาตึกจากข้างนอก + ของตกแต่งรอบตึก (2026-12-09 · เจ้าของเลือก รายละเอียด A + หลังคาแบน + ข้อเสนอ 1-6) ══
export type WhWallMaterial = "concrete" | "brick" | "metal" | "glass";
export type WhRoof = "flat" | "gable" | "saw";
export type WhBuildingStyle = {
  /** วัสดุผนัง → สีเริ่ม + ลายผนัง (อิฐ = เส้นแนวนอน · เมทัลชีท = ลอนแนวตั้ง · กระจก = ผนังกระจกทั้งด้าน) */
  material?: WhWallMaterial;
  /** สีผนัง #RRGGBB · null = ตามวัสดุ */ wall?: string | null;
  roof?: WhRoof;
  /** สีหลังคา · null = เริ่มตามแบบหลังคา */ roof_color?: string | null;
  /** สีกรอบหน้าต่าง/ประตู */ frame?: string | null;
  /** ป้ายชื่อตึกบนผนังหน้า (ค่าเริ่ม เปิด) */ sign?: boolean;
  /** ชั้นที่ยังไม่วางหน้าต่าง/ประตูที่ผนังรอบตึก → ลายหน้าต่างอัตโนมัติ (ค่าเริ่ม เปิด) · ปิด = ผนังเรียบ */ auto_windows?: boolean;
};
export const WALL_MATERIALS: Record<WhWallMaterial, { label: string; color: string }> = {
  concrete: { label: "ปูน", color: "#E9E4DA" },
  brick: { label: "อิฐ", color: "#C8826A" },
  metal: { label: "เมทัลชีท", color: "#B9C3CC" },
  glass: { label: "กระจก", color: "#9FC7DE" },
};
export const ROOF_KINDS: Record<WhRoof, { label: string; color: string }> = {
  flat: { label: "แบน", color: "#B4B2A9" },
  gable: { label: "จั่ว", color: "#A35B45" },
  saw: { label: "ฟันเลื่อย", color: "#B4B2A9" },
};
export const FRAME_DEFAULT = "#444441";
export const isWallMaterial = (v: unknown): v is WhWallMaterial => typeof v === "string" && v in WALL_MATERIALS;
export const isRoofKind = (v: unknown): v is WhRoof => typeof v === "string" && v in ROOF_KINDS;
/** ค่าดีไซน์ที่ใช้วาดจริง (เติมค่าเริ่มให้ครบ) */
export function buildingStyle(b: Pick<WhBuilding, "style">) {
  const s = b.style ?? {};
  const material: WhWallMaterial = isWallMaterial(s.material) ? s.material : "concrete";
  const roof: WhRoof = isRoofKind(s.roof) ? s.roof : "flat";
  return {
    material, roof,
    wall: isHexColor(s.wall) ? s.wall : WALL_MATERIALS[material].color,
    roofColor: isHexColor(s.roof_color) ? s.roof_color : ROOF_KINDS[roof].color,
    frame: isHexColor(s.frame) ? s.frame : FRAME_DEFAULT,
    sign: s.sign !== false,
    autoWindows: s.auto_windows !== false,
  };
}
/** เก็บเฉพาะค่าที่ต่างจากค่าเริ่ม · ไม่มีเลย = null (กดกลับค่าเริ่ม = null) */
export function cleanBuildingStyle(v: unknown): WhBuildingStyle | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const s = v as WhBuildingStyle, out: WhBuildingStyle = {};
  if (isWallMaterial(s.material) && s.material !== "concrete") out.material = s.material;
  if (isHexColor(s.wall)) out.wall = s.wall.toUpperCase();
  if (isRoofKind(s.roof) && s.roof !== "flat") out.roof = s.roof;
  if (isHexColor(s.roof_color)) out.roof_color = s.roof_color.toUpperCase();
  if (isHexColor(s.frame) && s.frame.toUpperCase() !== FRAME_DEFAULT) out.frame = s.frame.toUpperCase();
  if (s.sign === false) out.sign = false;
  if (s.auto_windows === false) out.auto_windows = false;
  return Object.keys(out).length ? out : null;
}

export type WhDecorKind = "tree" | "bush" | "car" | "parking" | "road";
export type WhDecor = { id: string; kind: WhDecorKind; x: number; y: number; w: number; d: number; color?: string | null };
export const DECOR_DEF: Record<WhDecorKind, { label: string; w: number; d: number; color: string; icon: string; min: number }> = {
  tree: { label: "ต้นไม้", w: 2, d: 2, color: "#639922", icon: "tree", min: 0.6 },
  bush: { label: "พุ่มไม้", w: 1.5, d: 0.8, color: "#97C459", icon: "plant", min: 0.4 },
  car: { label: "รถ", w: 1.8, d: 4.5, color: "#378ADD", icon: "car", min: 1 },
  parking: { label: "ที่จอดรถ", w: 2.5, d: 5, color: "#888780", icon: "parking", min: 1 },
  road: { label: "ถนน", w: 6, d: 20, color: "#5F5E5A", icon: "road", min: 2 },
};
export const isDecorKind = (v: unknown): v is WhDecorKind => typeof v === "string" && v in DECOR_DEF;
/** ของตกแต่งไม่เกิน 300 ชิ้นต่อสาขา · ขนาด 0.3-200 ม. · ตำแหน่งไม่ติดลบ */
export function cleanDecor(v: unknown): WhDecor[] | null {
  if (!Array.isArray(v)) return null;
  const out: WhDecor[] = [];
  for (const x of v.slice(0, 300)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<WhDecor>;
    if (!isDecorKind(r.kind) || typeof r.id !== "string" || !r.id || r.id.length > 40) continue;
    const def = DECOR_DEF[r.kind];
    out.push({ id: r.id, kind: r.kind, x: Math.max(0, num(r.x, 0)), y: Math.max(0, num(r.y, 0)), w: clamp(num(r.w, def.w), 0.3, 200), d: clamp(num(r.d, def.d), 0.3, 200),
      ...(isHexColor(r.color) ? { color: r.color.toUpperCase() } : {}) });
  }
  return out.length ? out : null;
}

// ── ของอยู่ช่องไหน (หน้าภาพรวมคลัง · 2026-12-09 เจ้าของเลือกแบบ A ข้อเสนอ 1, 4) ──
/** 1 แถว = สินค้า 1 ตัว ในช่อง 1 ช่อง ของโซนสต็อกหนึ่ง (รวมของวางตรง + ของในกล่องที่วางในช่องนั้น) */
export type WhBinLoc = { warehouse_id: string; sku_id: string; code: string; qty: number };
/** ที่อยู่ช่องของสินค้าทุกตัว (ต่อโซน) · ชั้นวาง/ตู้ที่ไม่มีโซน = ไม่นับ (เหมือน locatedQty) · ช่องที่หาตึก/ชั้นไม่เจอ = ข้าม */
export function binLocations(tree: Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">, items: WhBinItem[], boxes: WhBox[]): WhBinLoc[] {
  const prefix = new Map<string, string>();
  for (const f of tree.floors) { const b = tree.buildings.find((x) => x.id === f.building_id); if (b) prefix.set(f.id, `${b.code}-${f.name}-`); }
  const holders = new Map<string, WhHolder | null>();
  const hold = (id: string) => { if (!holders.has(id)) holders.set(id, holderOf(tree, id)); return holders.get(id) ?? null; };
  const acc = new Map<string, WhBinLoc>();
  const add = (holderId: string | null | undefined, level: number | null | undefined, bin: number | null | undefined, sku: string | null | undefined, q: number) => {
    if (!holderId || !sku || level == null || bin == null || !q) return;
    const h = hold(holderId); if (!h?.warehouse_id) return;
    const pre = prefix.get(h.floor_id); if (pre == null) return;
    const code = holderBinCode(pre, h, level, bin);
    const k = `${h.warehouse_id}|${sku}|${code}`;
    const cur = acc.get(k);
    if (cur) cur.qty = Math.round((cur.qty + q) * 1000) / 1000;
    else acc.set(k, { warehouse_id: h.warehouse_id, sku_id: sku, code, qty: Math.round(q * 1000) / 1000 });
  };
  for (const it of items) add(holderIdOf(it), it.level, it.bin, it.sku_id, it.qty);
  for (const b of boxes) if (b.rack_id) for (const l of b.contents ?? []) add(b.rack_id, b.level, b.bin, l.sku_id, l.qty);
  return [...acc.values()].sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
}
/** ยอดที่วางในช่องแล้ว ต่อโซน (ชิ้น) */
export function placedByZone(locs: WhBinLoc[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const l of locs) m[l.warehouse_id] = Math.round(((m[l.warehouse_id] ?? 0) + l.qty) * 1000) / 1000;
  return m;
}

// ══ ยางลบผนัง + ปูพื้นสี (เจ้าของเลือก 2026-12-09 · แตะ = ทั้งเส้น · ลาก = เป็นช่วง · เติมทั้งห้อง + ลากสี่เหลี่ยม) ══
type Side = "n" | "s" | "e" | "w";
export type WallErasePlan =
  | { kind: "none" }
  /** ผนังภายใน: keep = ผนังที่เหลือ (0-2 ชิ้น · ไม่มี = ลบทั้งเส้น) · drop = ช่องเปิดในช่วงที่ลบ (ไปถังขยะด้วย) */
  | { kind: "interior"; wall: WhFloorPart; keep: Rect[]; drop: WhFloorPart[] }
  /** ผนังรอบตึก (ลบทั้งเส้นไม่ได้ = ตัวตึก): เจาะเป็นช่องโล่ง · drop = ประตู/หน้าต่าง/ช่องโล่งเดิมที่ทับ (ช่องโล่งเดิมรวมเข้าช่องใหม่) */
  | { kind: "perimeter"; side: Side; gap: Rect; drop: WhFloorPart[] };
const r3w = (v: number) => Math.round(v * 1000) / 1000;
const alongOf = (o: Rect, horiz: boolean): [number, number] => (horiz ? [o.pos_x, o.pos_x + o.width] : [o.pos_y, o.pos_y + o.depth]);
/**
 * ยางลบ: ช่วงที่ลาก (a→b ตามแนวยาว · ที่ระยะ at ตั้งฉาก) ตรงแนวผนังไหน
 * - ผนังภายใน → ตัดช่วงนั้นออก (เหลือ 2 ข้าง · สั้นกว่า 20 ซม. = ทิ้ง)
 * - ผนังรอบตึก → เจาะช่องโล่ง (อย่างน้อย 50 ซม.)
 * tol = ห่างจากกลางแนวผนังได้ไม่เกิน (ม.) · ไม่ตรงผนังไหน = none
 */
export function planWallErase(parts: WhFloorPart[], W: number, D: number, line: { horiz: boolean; a: number; b: number; at: number }, tol = 0.5): WallErasePlan {
  const lo = Math.min(line.a, line.b), hi = Math.max(line.a, line.b);
  let best: { s: WallSeg; dist: number } | null = null;
  for (const s of wallSegments(parts, W, D)) {
    if (s.horiz !== line.horiz) continue;
    const cc = s.horiz ? s.y + s.d / 2 : s.x + s.w / 2;
    const [s0, s1] = s.horiz ? [s.x, s.x + s.w] : [s.y, s.y + s.d];
    const dist = Math.abs(line.at - cc);
    if (dist > tol || Math.min(hi, s1) - Math.max(lo, s0) < Math.min(0.1, hi - lo) - EPS) continue;
    // ระยะเท่ากัน = เลือกผนังภายใน (ผนังพิเศษที่วาดทับแนวผนังรอบตึก) ก่อนผนังรอบตึก — ยางลบจะลบผนังกระจกได้ ไม่ไปเจาะผนังรอบตึกแทน (บั๊ก 2026-12-18)
    if (!best || dist < best.dist - EPS || (Math.abs(dist - best.dist) <= EPS && !s.side && best.s.side)) best = { s, dist };
  }
  if (!best) return { kind: "none" };
  const s = best.s, horiz = s.horiz;
  const [s0, s1] = horiz ? [s.x, s.x + s.w] : [s.y, s.y + s.d];
  const openings = parts.filter((p) => isOpening(p.kind) && openingSeg(p, [s]) === s);
  if (!s.side) {
    const wall = parts.find((p) => p.id === s.id)!;
    const c0 = Math.max(s0, lo), c1 = Math.min(s1, hi);
    const piece = (a: number, b: number): Rect => (horiz ? { pos_x: r3w(a), pos_y: s.y, width: r3w(b - a), depth: s.d } : { pos_x: s.x, pos_y: r3w(a), width: s.w, depth: r3w(b - a) });
    const keep: Rect[] = [];
    if (c0 - s0 >= 0.2) keep.push(piece(s0, c0));
    if (s1 - c1 >= 0.2) keep.push(piece(c1, s1));
    // ช่องเปิดที่ไม่อยู่ในผนังที่เหลือทั้งชิ้น = ไปด้วย
    const inKeep = (o: WhFloorPart) => { const [o0, o1] = alongOf(o, horiz); return keep.some((k) => { const [k0, k1] = alongOf(k, horiz); return o0 >= k0 - EPS && o1 <= k1 + EPS; }); };
    return { kind: "interior", wall, keep, drop: openings.filter((o) => !inKeep(o)) };
  }
  const len = horiz ? W : D;
  let c0 = clamp(lo, 0, len), c1 = clamp(hi, 0, len);
  if (c1 - c0 < 0.5) { const m = (c0 + c1) / 2; c0 = clamp(m - 0.25, 0, len - 0.5); c1 = c0 + 0.5; }
  const hits = openings.filter((o) => { const [o0, o1] = alongOf(o, horiz); return o1 > c0 + EPS && o0 < c1 - EPS; });
  for (const g of hits) if (g.kind === "gap") { const [o0, o1] = alongOf(g, horiz); c0 = Math.min(c0, o0); c1 = Math.max(c1, o1); }
  const gap: Rect = horiz ? { pos_x: r3w(c0), pos_y: s.y, width: r3w(c1 - c0), depth: WALL_T } : { pos_x: s.x, pos_y: r3w(c0), width: WALL_T, depth: r3w(c1 - c0) };
  return { kind: "perimeter", side: s.side, gap, drop: hits };
}

/**
 * ถังสี: พื้นที่ห้องที่ผนังภายในล้อม (นับจากจุด x,y) เป็นสี่เหลี่ยมหลายชิ้น (ห้องรูปตัว L = 2 ชิ้น)
 * ประตู/หน้าต่างบนผนังภายใน = ปิด (สีไม่ทะลุ) · ช่วงที่ยางลบตัดผนังออก = เปิด · จุดอยู่บนผนัง/นอกพื้น = null
 */
export function roomRectsAt(parts: Pick<WhFloorPart, "kind" | "pos_x" | "pos_y" | "width" | "depth">[], W: number, D: number, x: number, y: number): Rect[] | null {
  if (x < 0 || y < 0 || x > W || y > D) return null;
  const c = Math.max(0.1, Math.sqrt((W * D) / 200000));
  const nx = Math.ceil(W / c - EPS), ny = Math.ceil(D / c - EPS);
  const blocked = new Uint8Array(nx * ny);
  for (const p of parts) {
    if (p.kind !== "wall") continue;
    const i0 = Math.max(0, Math.floor((p.pos_x + 1e-6) / c)), i1 = Math.min(nx - 1, Math.ceil((p.pos_x + p.width - 1e-6) / c) - 1);
    const j0 = Math.max(0, Math.floor((p.pos_y + 1e-6) / c)), j1 = Math.min(ny - 1, Math.ceil((p.pos_y + p.depth - 1e-6) / c) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * nx + i] = 1;
  }
  const si = Math.min(nx - 1, Math.floor(x / c)), sj = Math.min(ny - 1, Math.floor(y / c));
  if (blocked[sj * nx + si]) return null;
  const fill = new Uint8Array(nx * ny);
  const q: number[] = [sj * nx + si]; fill[q[0]] = 1;
  while (q.length) {
    const k = q.pop()!, i = k % nx, j = (k - i) / nx;
    const nb = [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j > 0 ? k - nx : -1, j < ny - 1 ? k + nx : -1];
    for (const n of nb) if (n >= 0 && !fill[n] && !blocked[n]) { fill[n] = 1; q.push(n); }
  }
  // แถวละช่วงต่อเนื่อง → รวมแถวติดกันที่ช่วงเท่ากันเป็นสี่เหลี่ยมเดียว
  const out: { i0: number; i1: number; j0: number; j1: number }[] = [];
  let open = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
  for (let j = 0; j < ny; j++) {
    const next = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
    for (let i = 0; i < nx; i++) {
      if (!fill[j * nx + i]) continue;
      let e = i; while (e + 1 < nx && fill[j * nx + e + 1]) e++;
      const key = `${i}:${e}`, prev = open.get(key);
      if (prev) { prev.j1 = j; next.set(key, prev); open.delete(key); } else next.set(key, { i0: i, i1: e, j0: j, j1: j });
      i = e;
    }
    for (const r of open.values()) out.push(r);
    open = next;
  }
  for (const r of open.values()) out.push(r);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return out
    .map((r) => { const x0 = r.i0 * c, y0 = r.j0 * c; return { pos_x: r2(x0), pos_y: r2(y0), width: r2(Math.min(W, (r.i1 + 1) * c) - x0), depth: r2(Math.min(D, (r.j1 + 1) * c) - y0) }; })
    .filter((r) => r.width >= LIMITS.zoneSize[0] && r.depth >= LIMITS.zoneSize[0])
    .sort((a, b) => b.width * b.depth - a.width * a.depth);
}

/** สีของโซนสี: ตั้งเอง > ตามโซนสต๊อกที่ผูก > เขียวเริ่มต้น */
export const PAINT_DEFAULT_COLOR = "#5DCAA5";
export const PAINT_SWATCHES = ["#5DCAA5", "#FAC775", "#AFA9EC", "#F4C0D1", "#85B7EB", "#F0997B", "#C0DD97", "#D3D1C7"] as const;
export function paintZoneColor(z: Pick<WhFloorZone, "color" | "warehouse_id">, stockZones: WhStockZone[] = [], zoneColors: Record<string, string> = {}): string {
  if (isHexColor(z.color)) return z.color;
  const sz = z.warehouse_id ? stockZones.find((v) => v.id === z.warehouse_id) : null;
  return sz ? stockZoneColor(sz, zoneColors) : PAINT_DEFAULT_COLOR;
}
/** คำอธิบายสี: รวมชิ้นชื่อ+สีเดียวกันเป็น 1 แถว + พื้นที่รวม (ตร.ม.) */
export type PaintLegendRow = { key: string; label: string; color: string; area: number; ids: string[] };
export function paintLegend(zones: WhFloorZone[], stockZones: WhStockZone[] = [], zoneColors: Record<string, string> = {}): PaintLegendRow[] {
  const m = new Map<string, PaintLegendRow>();
  for (const z of zones) {
    if (z.kind !== "paint") continue;
    const color = paintZoneColor(z, stockZones, zoneColors), key = `${z.label}|${color}`;
    const row = m.get(key) ?? { key, label: z.label, color, area: 0, ids: [] };
    row.area += z.width * z.depth; row.ids.push(z.id); m.set(key, row);
  }
  return [...m.values()].map((r) => ({ ...r, area: Math.round(r.area * 10) / 10 })).sort((a, b) => b.area - a.area);
}
/** ชิ้นที่นับเป็นโซนเดียวกับชิ้นนี้ (ชื่อ+สีเดียวกัน บนชั้นเดียวกัน) */
export const samePaintZone = (z: WhFloorZone, zones: WhFloorZone[], stockZones: WhStockZone[] = [], zoneColors: Record<string, string> = {}) => {
  const c = paintZoneColor(z, stockZones, zoneColors);
  return zones.filter((v) => v.kind === "paint" && v.floor_id === z.floor_id && v.label === z.label && paintZoneColor(v, stockZones, zoneColors) === c);
};

/**
 * วาดผนังตรงแนวผนังรอบตึกที่ถูกเจาะช่องโล่ง (บั๊ก 2026-12-10: วาดทับตรงที่ลบไปไม่ได้ — ผนังเลยขอบพื้นครึ่งหนึ่ง)
 * = ปิดช่องโล่งกลับ: ช่องที่ทับช่วงที่วาดถูกตัด (เหลือส่วนที่ไม่ทับ ≥ 10 ซม.) · ไม่ตรงแนวรอบตึก/ไม่มีช่อง = null
 */
export function planWallRestore(parts: WhFloorPart[], W: number, D: number, r: Rect, tol = 0.3): { side: Side; drop: WhFloorPart[]; keep: Rect[] } | null {
  const horiz = r.width >= r.depth;
  const at = horiz ? r.pos_y + r.depth / 2 : r.pos_x + r.width / 2;
  const side: Side | null = horiz ? (Math.abs(at) <= tol ? "n" : Math.abs(at - D) <= tol ? "s" : null) : (Math.abs(at) <= tol ? "w" : Math.abs(at - W) <= tol ? "e" : null);
  if (!side) return null;
  const seg = wallSegments([], W, D).find((s) => s.side === side)!;
  const [lo, hi] = alongOf(r, horiz);
  const drop = parts.filter((p) => p.kind === "gap" && openingSeg(p, [seg]) === seg && (() => { const [o0, o1] = alongOf(p, horiz); return o1 > lo + EPS && o0 < hi - EPS; })());
  if (!drop.length) return null;
  const keep: Rect[] = [];
  for (const g of drop) {
    const [o0, o1] = alongOf(g, horiz);
    const piece = (a: number, b: number): Rect => (horiz ? { pos_x: r3w(a), pos_y: g.pos_y, width: r3w(b - a), depth: g.depth } : { pos_x: g.pos_x, pos_y: r3w(a), width: g.width, depth: r3w(b - a) });
    if (lo - o0 >= 0.1) keep.push(piece(o0, lo));
    if (o1 - hi >= 0.1) keep.push(piece(hi, o1));
  }
  return { side, drop, keep };
}
/** ผนังที่วาดเลยขอบพื้น (วาดชิดขอบ) → ตัดความยาวส่วนที่เกิน + ดันความหนาเข้ามาในพื้น · เลยมาก/เหลือสั้นกว่า 50 ซม. = null */
export function clampIntoFloor<R extends Rect>(r: R, W: number, D: number, slack = 0.5, minLen = 0.5): R | null {
  const horiz = r.width >= r.depth;
  if (horiz) {
    const x0 = Math.max(0, r.pos_x), x1 = Math.min(W, r.pos_x + r.width), y = clamp(r.pos_y, 0, Math.max(0, D - r.depth));
    if (x1 - x0 < minLen - 1e-6 || Math.abs(y - r.pos_y) > slack) return null;
    return { ...r, pos_x: r3w(x0), width: r3w(x1 - x0), pos_y: r3w(y) };
  }
  const y0 = Math.max(0, r.pos_y), y1 = Math.min(D, r.pos_y + r.depth), x = clamp(r.pos_x, 0, Math.max(0, W - r.width));
  if (y1 - y0 < minLen - 1e-6 || Math.abs(x - r.pos_x) > slack) return null;
  return { ...r, pos_y: r3w(y0), depth: r3w(y1 - y0), pos_x: r3w(x) };
}

// ══ กล่องอะไหล่หน้าเปิด / แผงแขวนกล่อง (2026-12-11 · เจ้าของเลือก "กล่องอะไหล่ · ข้อเสนอ 1-6") ══
// 1 วัตถุ = ตาราง ชั้น (levels · นับจากล่าง) × แถว (bins) · กล่อง 1 ใบ = 1 ช่องเก็บ (ใช้ระบบช่องของตู้เดิมทั้งหมด:
// ของในช่อง · รหัสช่อง · นับสต๊อก · WarehouseBinPickerModal) — ไม่มีตารางใหม่
// ขนาดกล่อง 1 ใบ คิดจากขนาดวัตถุเสมอ (binCellCm) → ลากมุมปรับขนาดในภาพ = กล่องทุกใบโตตาม · เปลี่ยนจำนวน = วัตถุโตตาม (binItemSize)
export const BIN_KINDS = ["parts_bin", "louver_panel", "wall_louver"] as const;
export type BinKind = (typeof BIN_KINDS)[number];
export const isBinKind = (k: WhItemKind): k is BinKind => (BIN_KINDS as readonly string[]).includes(k);
/** hopper = หน้าเปิดลาด (มีช่องป้าย) · crate = ลังทึบ · basket = ตะกร้าโปร่ง */
export type BinShape = "hopper" | "crate" | "basket";
/** ป้ายหน้ากล่อง: รหัสช่อง · รหัสสินค้าในกล่อง (ว่าง = รหัสช่อง) · ไม่แสดงตัวหนังสือ */
export type BinLabel = "code" | "product" | "none";
export type BinCfg = { shape?: BinShape; label?: BinLabel; /** ชื่อขนาดที่เลือก (C1…) — ไว้โชว์เท่านั้น */ size?: string;
  /** ราวตะขอ (เก็บช่องเดียวกัน bin_cfg): ตะขอต่อชั้น ([0] = ชั้นล่าง) · ระยะต่างชั้น (ม.) · ยาวตะขอ (ม.) · ตะขอ 2 ฝั่ง — ดู hookCfgOf */
  hooks?: number[]; step?: number; hook?: number; two?: boolean;
  /** ชั้น/ตู้จากคลัง (obj*) ที่เปิด "เก็บสินค้าได้" — ดู itemStorage */
  store?: boolean;
  /** ชั้น/ตู้จากคลังที่เก็บของ: ด้านบนวางของได้ = ระดับ "บนสุด" เพิ่ม (2026-12-18) */
  top?: boolean;
  /** เครื่องจักรจากคลัง: เก้าอี้หน้าเครื่อง (ดู lib/warehouse-machines) · ไม่มีค่า = ของเดิมก่อนมีตัวเลือกนี้ */
  seat?: SeatKind;
  /** พนักงานประจำที่เครื่อง/โต๊ะนี้ (id พนักงาน · ดู lib/warehouse-people) */
  who?: string[];
  /** จุดยืน/ท่า/ทิศ ที่เลือกเองของแต่ละคนรอบโต๊ะ (ไม่มี = ระบบจัดให้) */
  who_at?: Record<string, WhoAt> };
/** s = จุดรอบโต๊ะ (f/b/l/r/c + ลำดับ) · p = ท่าที่เลือก · f = หมุนตัวเพิ่มกี่ครั้ง ครั้งละ 90° */
export type WhoAt = { s?: string; p?: "sit" | "stand"; f?: 1 | 2 | 3 };
/** ล้างจุด/ท่า/ทิศ: เหลือเฉพาะคนที่อยู่ชิ้นนี้ · จุดซ้ำ = คนแรกได้ไป · ว่าง = null */
export function cleanWhoAt(v: unknown, who: string[]): Record<string, WhoAt> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, WhoAt> = {}, used = new Set<string>();
  for (const id of who) {
    const a = (v as Record<string, unknown>)[id] as Record<string, unknown> | undefined; if (!a || typeof a !== "object") continue;
    const o: WhoAt = {};
    if (typeof a.s === "string" && /^[fblrc]\d{1,2}$/.test(a.s) && !used.has(a.s)) { o.s = a.s; used.add(a.s); }
    if (a.p === "sit" || a.p === "stand") o.p = a.p;
    if (a.f === 1 || a.f === 2 || a.f === 3) o.f = a.f;
    if (Object.keys(o).length) out[id] = o;
  }
  return Object.keys(out).length ? out : null;
}
const WHO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ล้างรายชื่อพนักงานประจำที่ (ไม่ซ้ำ · สูงสุด 8) · ว่าง = null */
export function cleanWho(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const l = [...new Set(v.filter((x): x is string => typeof x === "string" && WHO_ID.test(x)))].slice(0, 8);
  return l.length ? l : null;
}
export const BIN_SHAPES: BinShape[] = ["hopper", "crate", "basket"];
export const BIN_LABELS: BinLabel[] = ["code", "product", "none"];
/** ล้างค่าตั้งกล่อง (API) — ค่าเริ่ม (หน้าเปิด · รหัสช่อง) ไม่เก็บ · ชนิดอื่น = null */
export function cleanBinCfg(kind: WhItemKind, v: unknown, ref?: unknown): BinCfg | null {
  const cfg = cleanCfg(kind, v, ref), who = kind === "pc_desk" || kind === "worktable" || isObjKind(kind) ? cleanWho((v as BinCfg | null)?.who) : null;
  if (!who) return cfg;
  const at = catSeatable(ref) ? null : cleanWhoAt((v as BinCfg).who_at, who);
  return { ...cfg, who, ...(at ? { who_at: at } : {}) };
}
function cleanCfg(kind: WhItemKind, v: unknown, ref?: unknown): BinCfg | null {
  if (kind === "hook_rack") return cleanHookCfg(v);
  if (isObjKind(kind) && catSeatable(ref)) { const s = v && typeof v === "object" ? (v as BinCfg).seat : null; return SEAT_KINDS.includes(s as SeatKind) ? { seat: s as SeatKind } : null; }
  if (isObjKind(kind)) return v && typeof v === "object" && (v as BinCfg).store === true && catStorable(ref) ? { store: true, ...((v as BinCfg).top === true ? { top: true } : {}) } : null;
  if (!isBinKind(kind) || !v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, out: BinCfg = {};
  if (BIN_SHAPES.includes(o.shape as BinShape) && o.shape !== "hopper") out.shape = o.shape as BinShape;
  if (BIN_LABELS.includes(o.label as BinLabel) && o.label !== "code") out.label = o.label as BinLabel;
  if (typeof o.size === "string" && o.size.trim()) out.size = o.size.trim().slice(0, 30);
  return Object.keys(out).length ? out : null;
}
export const binCfgOf = (it: Pick<WhFloorItem, "bin_cfg">): { shape: BinShape; label: BinLabel; size: string } =>
  ({ shape: it.bin_cfg?.shape ?? "hopper", label: it.bin_cfg?.label ?? "code", size: it.bin_cfg?.size ?? "" });
/** โครงรอบกล่อง (เมตร): เสา/ขอบข้าง · ฐานถึงกล่องแถวล่าง · ขอบบน · แผงหลัง · ช่องว่างระหว่างกล่อง แนวนอน/แนวตั้ง */
const BIN_FRAME: Record<BinKind, { post: number; base: number; top: number; back: number; gx: number; gz: number }> = {
  parts_bin: { post: 0, base: 0, top: 0, back: 0, gx: 0, gz: 0 },
  louver_panel: { post: 0.04, base: 0.3, top: 0.05, back: 0.03, gx: 0.01, gz: 0.05 },
  wall_louver: { post: 0.02, base: 0.03, top: 0.03, back: 0.02, gx: 0.01, gz: 0.05 },
};
export const binFrame = (k: BinKind) => BIN_FRAME[k];
/** ขนาดกล่องสำเร็จ (ซม. · กว้าง×ลึก×สูง ด้านนอก) — ตั้งต้นใน erp_wh_box_sizes kind 'bin' (แก้/ลบได้) · ตารางยังไม่มีเลย = ใช้ชุดนี้ */
export const SYSTEM_BIN_SIZES: WhBoxSize[] = [
  { id: "sysbin:C1", name: "C1", w_cm: 16, d_cm: 25, h_cm: 12, system: true, kind: "bin" },
  { id: "sysbin:C2", name: "C2", w_cm: 21, d_cm: 35, h_cm: 16, system: true, kind: "bin" },
  { id: "sysbin:C3", name: "C3", w_cm: 30, d_cm: 47, h_cm: 18, system: true, kind: "bin" },
  { id: "sysbin:C4", name: "C4", w_cm: 40, d_cm: 60, h_cm: 22, system: true, kind: "bin" },
];
/** สีกล่องอะไหล่ที่มีขายทั่วไป (ปุ่มเร็ว · สีอื่นเลือกจากตัวเลือกสีกลาง) */
export const BIN_COLORS: { hex: string; th: string; en: string }[] = [
  { hex: "#2563EB", th: "น้ำเงิน", en: "Blue" }, { hex: "#DC2626", th: "แดง", en: "Red" }, { hex: "#EAB308", th: "เหลือง", en: "Yellow" },
  { hex: "#16A34A", th: "เขียว", en: "Green" }, { hex: "#9CA3AF", th: "เทา", en: "Grey" }, { hex: "#1F2937", th: "ดำ", en: "Black" },
];
/** สีกล่อง (ทุกชนิดเก็บที่ color · ไม่ตั้ง = น้ำเงิน) — โครงแผงแขวนเป็นเหล็กสีเทาเสมอ */
export const binColorOf = (it: Pick<WhFloorItem, "color">) => it.color ?? "#2563EB";
const r3b = (x: number) => Math.round(x * 1000) / 1000;
/** ขนาดวัตถุจากขนาดกล่อง 1 ใบ (ซม.) × จำนวน */
export function binItemSize(kind: BinKind, levels: number, bins: number, cm: { w_cm: number; d_cm: number; h_cm: number }): { width: number; depth: number; height: number } {
  const f = BIN_FRAME[kind];
  return { width: r3b(2 * f.post + f.gx + bins * (cm.w_cm / 100 + f.gx)), depth: r3b(f.back + cm.d_cm / 100), height: r3b(f.base + levels * (cm.h_cm / 100 + f.gz) + f.top) };
}
/** ขนาดกล่อง 1 ใบ (ซม. ทศนิยม 1) จากขนาดวัตถุ */
export function binCellCm(it: Pick<WhFloorItem, "kind" | "width" | "depth" | "height" | "levels" | "bins">): { w_cm: number; d_cm: number; h_cm: number } {
  const f = BIN_FRAME[isBinKind(it.kind) ? it.kind : "parts_bin"], r1 = (m: number) => Math.max(1, Math.round(m * 1000) / 10);
  return { w_cm: r1((it.width - 2 * f.post - f.gx) / Math.max(1, it.bins) - f.gx), d_cm: r1(it.depth - f.back), h_cm: r1((it.height - f.base - f.top) / Math.max(1, it.levels) - f.gz) };
}
export type BinCell = { level: number; bin: number; x: number; y: number; z: number; w: number; d: number; h: number };
/** ตำแหน่งกล่องทุกใบ (พิกัดในตัววัตถุก่อนหมุน · y = 0 ด้านหลัง/ผนัง · หน้ากล่องอยู่ y + d) · level 1 = ล่างสุด · bin 1 = ซ้ายสุด */
export function binCells(it: Pick<WhFloorItem, "kind" | "width" | "depth" | "height" | "levels" | "bins">): BinCell[] {
  if (!isBinKind(it.kind)) return [];
  const f = BIN_FRAME[it.kind];
  const w = Math.max(0.01, (it.width - 2 * f.post - f.gx) / Math.max(1, it.bins) - f.gx), d = Math.max(0.01, it.depth - f.back), h = Math.max(0.01, (it.height - f.base - f.top) / Math.max(1, it.levels) - f.gz);
  const out: BinCell[] = [];
  for (let l = 1; l <= it.levels; l++) for (let b = 1; b <= it.bins; b++)
    out.push({ level: l, bin: b, x: f.post + f.gx + (b - 1) * (w + f.gx), y: f.back, z: f.base + (l - 1) * (h + f.gz), w, d, h });
  return out;
}
/** ขนาดที่เลือกได้ของกล่องอะไหล่: ขนาดที่บันทึกไว้ (kind bin) · ยังไม่มีเลย = ชุดสำเร็จในโค้ด */
export function binSizeList(sizes: WhBoxSize[]): WhBoxSize[] {
  const own = sizes.filter((s) => s.kind === "bin");
  return own.length ? own : SYSTEM_BIN_SIZES;
}
/** ขนาดกล่องลัง (ตัดขนาดกล่องอะไหล่ออก) */
export const boxSizeList = (sizes: WhBoxSize[]) => sizes.filter((s) => s.kind !== "bin");

// ── ชั้นวาง/ของติดล้อ (2026-12-11 · เจ้าของเลือก "ชั้นติดล้อ · ข้อเสนอ 1-5") ─────────────
// ติ๊ก "ติดล้อ" ในโหมดจัดผัง → หน้าดูผังปกติลาก/หมุนชิ้นนั้นได้ (ชิ้นอื่นยังขยับไม่ได้)
// หมุนทีละ 15° (Shift = อิสระ) · ทุก 90° = สลับกว้าง/ลึกแบบเดิม ที่เหลือเก็บเป็น ang (0–89°) วาดเอียงรอบจุดกลาง
// กันชนใช้กรอบตั้งฉากที่ครอบชิ้นเอียง (wheelBox) · จุดจอดประจำ = home (ตำแหน่ง+ขนาด+ทิศ ตอนกดตั้ง)
export type WheelHome = { x: number; y: number; w: number; d: number; rot?: number; ang?: number };
export type WheelCfg = { ang?: number; home?: WheelHome | null };
type WheelRect = { pos_x: number; pos_y: number; width: number; depth: number; wheels?: WheelCfg | null; rot?: number };
const r3wh = (v: unknown) => Math.round(Number(v) * 1000) / 1000;
/** มุมเอียงให้อยู่ 0–89.9° (ปัด 0.1°) · ไม่ใช่ตัวเลข = 0 */
export function normAng(a: number): number {
  if (!Number.isFinite(a)) return 0;
  const v = Math.round(a * 10) / 10;
  return Math.round((((v % 90) + 90) % 90) * 10) / 10;
}
export function cleanWheels(v: unknown): WheelCfg | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>, out: WheelCfg = {};
  const a = normAng(Number(o.ang)); if (a) out.ang = a;
  const h = o.home as Record<string, unknown> | null | undefined;
  if (h && typeof h === "object" && [h.x, h.y, h.w, h.d].every((n) => Number.isFinite(Number(n))) && Number(h.w) > 0 && Number(h.d) > 0) {
    const home: WheelHome = { x: r3wh(h.x), y: r3wh(h.y), w: r3wh(h.w), d: r3wh(h.d) };
    const rot = Math.round(Number(h.rot)); if (Number.isFinite(rot) && rot % 4) home.rot = ((rot % 4) + 4) % 4;
    const ha = normAng(Number(h.ang)); if (ha) home.ang = ha;
    out.home = home;
  }
  return out;
}
export const isWheeled = (p: { wheels?: WheelCfg | null }) => !!p.wheels;
export const wheelAng = (p: { wheels?: WheelCfg | null }) => p.wheels?.ang ?? 0;
/** กรอบตั้งฉากที่ครอบชิ้นเอียง (ใช้กันชน/เกินพื้น) — ไม่เอียง = กรอบเดิม */
export function wheelBox<R extends WheelRect>(r: R): R {
  const a = wheelAng(r); if (!a) return r;
  const t = a * Math.PI / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
  const w = r.width * c + r.depth * s, d = r.width * s + r.depth * c;
  return { ...r, pos_x: r.pos_x + r.width / 2 - w / 2, pos_y: r.pos_y + r.depth / 2 - d / 2, width: w, depth: d };
}
/** หมุนชิ้นติดล้อ deg องศา (+ = ตามเข็ม) รอบจุดกลาง → ค่าที่ต้องแก้ (ครบ 90° = สลับกว้าง/ลึก + หันหน้าของ rot) */
export function turnWheeled(r: WheelRect, deg: number): { pos_x: number; pos_y: number; width: number; depth: number; wheels: WheelCfg; rot?: number } {
  const total = Math.round((wheelAng(r) + deg) * 10) / 10;
  const k = Math.floor(total / 90);
  const ang = normAng(total - k * 90);
  const odd = ((k % 2) + 2) % 2 === 1;
  const width = odd ? r.depth : r.width, depth = odd ? r.width : r.depth;
  const cx = r.pos_x + r.width / 2, cy = r.pos_y + r.depth / 2;
  const wheels: WheelCfg = { ...(r.wheels ?? {}) };
  if (ang) wheels.ang = ang; else delete wheels.ang;
  const out: { pos_x: number; pos_y: number; width: number; depth: number; wheels: WheelCfg; rot?: number } = { pos_x: r3wh(cx - width / 2), pos_y: r3wh(cy - depth / 2), width, depth, wheels };
  if (typeof r.rot === "number") out.rot = (((r.rot + k) % 4) + 4) % 4;
  return out;
}
/** ท่าปัจจุบันเป็นจุดจอด */
export function homeOf(r: WheelRect): WheelHome {
  const h: WheelHome = { x: r3wh(r.pos_x), y: r3wh(r.pos_y), w: r3wh(r.width), d: r3wh(r.depth) };
  if (typeof r.rot === "number" && r.rot % 4) h.rot = r.rot % 4;
  const a = wheelAng(r); if (a) h.ang = a;
  return h;
}
/** อยู่ที่จุดจอดไหม (ไม่ได้ตั้งจุดจอด = ถือว่าอยู่) */
export function atHome(r: WheelRect): boolean {
  const h = r.wheels?.home; if (!h) return true;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.005;
  return near(r.pos_x, h.x) && near(r.pos_y, h.y) && near(r.width, h.w) && near(r.depth, h.d)
    && (typeof r.rot === "number" ? r.rot % 4 : 0) === (h.rot ?? 0) && Math.abs(wheelAng(r) - (h.ang ?? 0)) < 0.05;
}
/** มุมที่หันออกจากจุดจอด (องศา · บวก = หมุนขวา · ลบ = หมุนซ้าย) สำหรับป้ายบนแถบเครื่องมือ
 *  ชั้นวาง (ไม่มี rot) หน้า-หลังเหมือนกัน → นับในช่วง ±90 · ของมี rot → ±180 · ไม่มีจุดจอด = เทียบกับท่าตรง */
export function wheelTilt(r: WheelRect): number {
  const h = r.wheels?.home, a = wheelAng(r);
  let t: number;
  if (typeof r.rot === "number") t = (r.rot % 4) * 90 + a - ((h?.rot ?? 0) * 90 + (h?.ang ?? 0));
  else {
    const swapped = !!h && Math.abs(r.width - r.depth) > 0.001 && Math.abs(r.width - h.d) < 0.005 && Math.abs(r.depth - h.w) < 0.005;
    t = (swapped ? 90 : 0) + a - (h?.ang ?? 0);
  }
  t = ((((t + 180) % 360) + 360) % 360) - 180;
  if (typeof r.rot !== "number") { if (t > 90) t -= 180; else if (t <= -90) t += 180; }
  return Math.round(t * 10) / 10;
}
/** ค่าที่ต้องแก้เพื่อกลับจุดจอด · ไม่มีจุดจอด = null */
export function homePatch(r: WheelRect): { pos_x: number; pos_y: number; width: number; depth: number; wheels: WheelCfg; rot?: number } | null {
  const h = r.wheels?.home; if (!h) return null;
  const wheels: WheelCfg = { ...(r.wheels ?? {}) };
  if (h.ang) wheels.ang = h.ang; else delete wheels.ang;
  const out: { pos_x: number; pos_y: number; width: number; depth: number; wheels: WheelCfg; rot?: number } = { pos_x: h.x, pos_y: h.y, width: h.w, depth: h.d, wheels };
  if (typeof r.rot === "number") out.rot = h.rot ?? 0;
  return out;
}

// ══ ราวตะขอหลายชั้น / ราวเข็มขัด (2026-12-16 · เจ้าของเลือก "ราวเข็มขัดในคลัง 3D แบบ A · ข้อเสนอ 1 2 3 5") ══
// 1 วัตถุ = ฐานสี่เหลี่ยม + ราวหลายชั้น เตี้ยลงไปข้างหน้า (ชั้นบนอยู่หลัง) · แต่ละชั้นตั้งจำนวนตะขอเองได้
// ตะขอ 1 ตัว = 1 ช่องเก็บ (ใช้ระบบช่องเดิมทั้งหมด: ของในช่อง · รหัสช่อง · นับสต๊อก · ตัวเลือกช่องเก็บ) — ไม่มีตารางใหม่
// ระดับ = ชั้นของราว (1 = ชั้นล่างสุด/หน้าสุด) · ช่อง = ตะขอนับจากซ้าย (ตะขอ 2 ฝั่ง: ฝั่งหลังต่อเลขจากฝั่งหน้า)
// ค่าตั้งเก็บใน bin_cfg (ช่องเดียวกับกล่องอะไหล่) · ขนาดรวมใช้ width/depth/height ของวัตถุ · levels = จำนวนชั้น · bins = ตะขอมากสุดในชั้นเดียว
export const HOOK_LIMITS = { tiers: [1, 5], hooks: [1, 20], step: [0.1, 0.5], len: [0.05, 0.25] } as const;
/** ยอดเสาเหนือราวชั้นบน (ม.) · ความสูงฐาน (ม.) */
export const HOOK_FINIAL = 0.1, HOOK_BASE = 0.08;
export type HookCfg = { hooks: number[]; step: number; len: number; two: boolean };
const r3h = (x: number) => Math.round(x * 1000) / 1000;
/** ล้างค่าตั้งราวตะขอ (API) — ค่าเริ่ม (ระยะ 30 ซม. · ตะขอ 12 ซม. · ฝั่งเดียว) ไม่เก็บ */
export function cleanHookCfg(v: unknown): BinCfg | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, out: BinCfg = {};
  if (Array.isArray(o.hooks) && o.hooks.length) out.hooks = o.hooks.slice(0, HOOK_LIMITS.tiers[1]).map((x) => Math.round(clamp(num(x, 10), HOOK_LIMITS.hooks[0], HOOK_LIMITS.hooks[1])));
  if (o.step != null && Number.isFinite(Number(o.step))) { const s = r3h(clamp(Number(o.step), HOOK_LIMITS.step[0], HOOK_LIMITS.step[1])); if (s !== 0.3) out.step = s; }
  if (o.hook != null && Number.isFinite(Number(o.hook))) { const s = r3h(clamp(Number(o.hook), HOOK_LIMITS.len[0], HOOK_LIMITS.len[1])); if (s !== 0.12) out.hook = s; }
  if (o.two === true) out.two = true;
  return Object.keys(out).length ? out : null;
}
/** ค่าตั้งราวตะขอพร้อมค่าเริ่ม · ชั้นที่ยังไม่ได้ตั้งตะขอ = bins (จำนวนเดิม) */
export function hookCfgOf(it: Pick<WhFloorItem, "levels" | "bins" | "bin_cfg">): HookCfg {
  const c = it.bin_cfg ?? {}, n = Math.round(clamp(it.levels || 1, HOOK_LIMITS.tiers[0], HOOK_LIMITS.tiers[1]));
  const hooks = Array.from({ length: n }, (_, i) => Math.round(clamp(num(c.hooks?.[i], it.bins || 10), HOOK_LIMITS.hooks[0], HOOK_LIMITS.hooks[1])));
  return { hooks, step: c.step ?? 0.3, len: c.hook ?? 0.12, two: !!c.two };
}
/** ช่องเก็บต่อระดับ = ตะขอ × ฝั่ง ([0] = ระดับ 1 ชั้นล่าง) */
export function hookSlotsPerLevel(it: Pick<WhFloorItem, "levels" | "bins" | "bin_cfg">): number[] {
  const c = hookCfgOf(it);
  return c.hooks.map((h) => h * (c.two ? 2 : 1));
}
/** แก้ค่าตั้งราวตะขอ → ค่าที่ต้องส่ง updateItem (levels/bins/bin_cfg ไปด้วยกันเสมอ) · เปลี่ยนจำนวนชั้น = ชั้นใหม่ใช้ตะขอเท่าชั้นบนสุดเดิม */
export function hookPatch(it: Pick<WhFloorItem, "levels" | "bins" | "bin_cfg">, p: Partial<HookCfg> & { tiers?: number }): Pick<WhFloorItem, "levels" | "bins" | "bin_cfg"> {
  const c = hookCfgOf(it), n = Math.round(clamp(p.tiers ?? c.hooks.length, HOOK_LIMITS.tiers[0], HOOK_LIMITS.tiers[1]));
  const src = p.hooks ?? c.hooks, hooks = Array.from({ length: n }, (_, i) => src[i] ?? src[src.length - 1] ?? 10);
  const cfg = cleanHookCfg({ ...(it.bin_cfg ?? {}), hooks, step: p.step ?? c.step, hook: p.len ?? c.len, two: p.two ?? c.two });
  return { levels: n, bins: Math.max(...hooks), bin_cfg: cfg };
}
export type HookTier = { level: number; /** แนวลึกของเสา/ราว (ม. จากหลัง) */ y: number; /** ยอดเสา (ไม่รวมหัวเสา) */ top: number; /** ความสูงราวตะขอ */ bar: number; hooks: number };
export type HookCell = { level: number; bin: number; x: number; y: number; z: number; /** 1 = ยื่นไปหน้า · -1 = ยื่นไปหลัง */ dir: 1 | -1; len: number };
/** ตำแหน่งชั้นและตะขอทุกตัว (พิกัดในตัววัตถุก่อนหมุน · y = 0 ด้านหลัง · หน้า = y สูง) — ตัวเดียวกับที่วาด/กด/รหัสช่อง */
export function hookLayout(it: Pick<WhFloorItem, "levels" | "bins" | "bin_cfg" | "height">, W: number, D: number): { tiers: HookTier[]; cells: HookCell[]; cfg: HookCfg } {
  const cfg = hookCfgOf(it), n = cfg.hooks.length;
  const yb = Math.min(D / 2, 0.04 + (cfg.two ? cfg.len : 0)), yf = Math.max(yb, D - cfg.len - 0.03);
  const tiers: HookTier[] = [], cells: HookCell[] = [], m = Math.min(0.05, W * 0.08);
  for (let l = 1; l <= n; l++) {
    const y = n > 1 ? yf - ((l - 1) * (yf - yb)) / (n - 1) : (yb + yf) / 2;
    const top = Math.max(HOOK_BASE + 0.25, it.height - HOOK_FINIAL - (n - l) * cfg.step), bar = top - 0.05, k = cfg.hooks[l - 1];
    tiers.push({ level: l, y, top, bar, hooks: k });
    for (let j = 0; j < k; j++) {
      const x = m + ((j + 0.5) * (W - 2 * m)) / k;
      cells.push({ level: l, bin: j + 1, x, y, z: bar, dir: 1, len: cfg.len });
      if (cfg.two) cells.push({ level: l, bin: k + j + 1, x, y, z: bar, dir: -1, len: cfg.len });
    }
  }
  return { tiers, cells, cfg };
}
