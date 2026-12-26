/**
 * 🏢 ก๊อปตึกทั้งหลังในผังคลัง (2026-12-26 · เจ้าของขอ "copy อีกตึกนึงมาเลย") — คู่มือ docs/warehouse-layout-3d.md
 *   ได้: ขนาด · ดีไซน์ · ทุกชั้น · ผนัง/ประตู/บันได · สีผนัง · โซนพื้น · ชั้นวาง · โต๊ะ/เครื่อง (id ใหม่ทั้งหมด)
 *   ไม่เอา (กันสต๊อก/แผนกซ้ำ): สินค้า กล่อง กองกล่อง · วัตถุดิบที่ผูกกับชั้นวาง · ป้ายแผนกของโซน · เส้นทาง Workflow
 *   mode "shell" = แค่ตัวตึก (ชั้น + ผนัง/ประตู/บันได + สีผนัง)
 */
import { copyFillPattern, type WhRackFill } from "@/lib/warehouse-fill";
import { findNearestFreeSpot, LIMITS, nextBuildingCode, type WhBuilding, type WhFloor, type WhFloorItem, type WhFloorPart, type WhFloorZone, type WhLayoutTree, type WhRack, type WhSite } from "@/lib/warehouse-layout";

export type BuildingCopyMode = "all" | "shell";
export type BuildingCopy = { building: WhBuilding; floors: WhFloor[]; racks: WhRack[]; zones: WhFloorZone[]; parts: WhFloorPart[]; items: WhFloorItem[] };
type Area = { grid_w: number; grid_d: number };
export type CopySpot = { x: number; y: number; /** ต้องขยายพื้นที่สาขาเป็นเท่านี้ก่อน · null = ที่ว่างพออยู่แล้ว */ grow: Area | null };

const GAP = 1;   // เว้นระหว่างตึก (ม.)

/** หาที่วางตึกสำเนา: ใกล้ต้นฉบับที่สุดและเว้น 1 ม. → ไม่มีก็ชิดกันได้ → ไม่มีอีกก็บอกว่าต้องขยายพื้นที่เท่าไหร่ · null = ขยายจนสุดแล้วก็ไม่พอ */
export function buildingCopySpot(tree: Pick<WhLayoutTree, "buildings">, site: WhSite, src: WhBuilding): CopySpot | null {
  const blds = tree.buildings.filter((b) => b.site_id === site.id).map((b) => ({ pos_x: b.pos_x, pos_y: b.pos_y, width: b.width, depth: b.depth }));
  const taken = [...blds, ...(site.decor ?? []).map((v) => ({ pos_x: v.x, pos_y: v.y, width: v.w, depth: v.d }))];
  const cx = src.pos_x + src.width / 2, cy = src.pos_y + src.depth / 2;
  const roomy = blds.map((r) => ({ pos_x: r.pos_x - GAP, pos_y: r.pos_y - GAP, width: r.width + GAP * 2, depth: r.depth + GAP * 2 }));
  const find = (others: typeof taken) => findNearestFreeSpot(src.width, src.depth, others, site.grid_w, site.grid_d, cx, cy, 0.5);
  const at = find([...roomy, ...taken]) ?? find(taken);
  if (at) return { ...at, grow: null };
  // เต็ม: ต่อพื้นที่ออกขวาหรือล่าง เลือกทางที่ขยายน้อยกว่า
  const right = Math.max(0, ...taken.map((r) => r.pos_x + r.width)) + GAP, low = Math.max(0, ...taken.map((r) => r.pos_y + r.depth)) + GAP;
  const opts = [
    { x: right, y: Math.max(0, Math.min(src.pos_y, Math.max(site.grid_d, src.depth) - src.depth)) },
    { x: Math.max(0, Math.min(src.pos_x, Math.max(site.grid_w, src.width) - src.width)), y: low },
  ].map((p) => ({ ...p, grow: { grid_w: Math.max(site.grid_w, Math.ceil(p.x + src.width)), grid_d: Math.max(site.grid_d, Math.ceil(p.y + src.depth)) } }))
    .filter((o) => o.grow.grid_w <= LIMITS.siteSize[1] && o.grow.grid_d <= LIMITS.siteSize[1])
    .sort((a, b) => a.grow.grid_w * a.grow.grid_d - b.grow.grid_w * b.grow.grid_d);
  return opts[0] ?? null;
}

const copyFill = (fill: WhRackFill | null | undefined): WhRackFill | null =>
  fill ? Object.fromEntries(Object.entries(fill).map(([k, s]) => [k, copyFillPattern(s)])) : null;

/** สำเนาตึก 1 หลังพร้อมของข้างใน (ยังไม่บันทึก) · null = ไม่พบตึก */
export function copyBuilding(tree: WhLayoutTree, id: string, at: { x: number; y: number }, mode: BuildingCopyMode, newId: () => string): BuildingCopy | null {
  const src = tree.buildings.find((b) => b.id === id); if (!src) return null;
  const mates = tree.buildings.filter((b) => b.site_id === src.site_id), code = nextBuildingCode(mates.map((b) => b.code));
  const building: WhBuilding = { ...src, id: newId(), code, name: `ตึก ${code}`, pos_x: at.x, pos_y: at.y, sort: Math.max(...mates.map((b) => b.sort)) + 1 };
  const olds = tree.floors.filter((f) => f.building_id === id), fid = new Map(olds.map((f) => [f.id, newId()]));
  const floors = olds.map((f) => ({ ...f, id: fid.get(f.id)!, building_id: building.id }));
  const pick = <T extends { floor_id: string }>(list: T[] | undefined) => (list ?? []).filter((x) => fid.has(x.floor_id)).map((x) => ({ ...x, floor_id: fid.get(x.floor_id)! }));
  // เสาช่วงชั้น {from,to} ชี้ชั้นของตึกใหม่
  const parts = pick(tree.parts).map((p) => {
    const n = { ...p, id: newId() }; if (!p.span || p.span === "all") return n;
    const from = fid.get(p.span.from), to = fid.get(p.span.to); return { ...n, span: from && to ? { from, to } : null };
  });
  if (mode === "shell") return { building, floors, racks: [], zones: [], parts, items: [] };
  const oldRacks = pick(tree.racks), rid = new Map(oldRacks.map((r) => [r.id, newId()])), grp = new Map<string, string>();
  const grpOf = (g: string) => { const v = grp.get(g) ?? newId(); grp.set(g, v); return v; };
  return {
    building, floors, parts,
    racks: oldRacks.map((r) => ({ ...r, id: rid.get(r.id)!, stack_on: r.stack_on ? rid.get(r.stack_on) ?? null : null, fill: copyFill(r.fill) })),
    zones: pick(tree.zones).map((z) => ({ ...z, id: newId(), department_id: null })),
    // กองกล่องคือของ ไม่ใช่เฟอร์นิเจอร์
    items: pick(tree.items).filter((x) => x.kind !== "box_stack").map((x) => ({ ...x, id: newId(), ...(x.grp ? { grp: grpOf(x.grp) } : {}) })),
  };
}
