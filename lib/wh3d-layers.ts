/**
 * ชั้นข้อมูลของภาพผังคลัง 3D (ส่วนคำนวณล้วน · 2026-12-28 เจ้าของเลือกแบบ A ข้อเสนอ 1)
 *   ซ่อน = ไม่วาดหมวดนั้นบนจอของคนนั้น (ข้อมูลจริงไม่เปลี่ยน) · ล็อก = โหมดจัดผังกดไม่โดน ลาก/แก้/ลบไม่ได้
 *   ใช้ใน components/warehouse-3d/models.ts (ซ่อน/ล็อกในภาพ) และหน้าผัง (กันบันทึกของที่ล็อก)
 */
import { isLamp, isStorageItem, isOpening, type WhFloorItem, type WhLayoutTree, type WhRack } from "@/lib/warehouse-layout";

export type Wh3dLayer = "wall" | "door" | "zone" | "rack" | "box" | "roll" | "light" | "furn" | "building" | "decor";
export type Wh3dLayers = { hide: Wh3dLayer[]; lock: Wh3dLayer[] };
export type Wh3dLayerDef = { key: Wh3dLayer; th: string; en: string; icon: string; noteTh?: string; noteEn?: string };

export const FLOOR_LAYERS: Wh3dLayerDef[] = [
  { key: "wall", th: "ผนัง · เสา · บันได", en: "Walls, columns, stairs", icon: "wall" },
  { key: "door", th: "ประตู · หน้าต่าง", en: "Doors & windows", icon: "door" },
  { key: "zone", th: "โซนพื้น", en: "Floor zones", icon: "palette" },
  { key: "rack", th: "ชั้นวาง · ตู้เก็บของ", en: "Racks & cabinets", icon: "layout-grid", noteTh: "ซ่อนแล้วของข้างในหายจากภาพด้วย", noteEn: "Hides what is stored in them too" },
  { key: "box", th: "กล่อง · ของในช่อง", en: "Boxes & slot contents", icon: "package" },
  { key: "roll", th: "ม้วนผ้า · ของเต็มชั้น", en: "Fabric rolls & bulk", icon: "stack-2" },
  { key: "light", th: "โคมไฟ", en: "Lights", icon: "bulb" },
  { key: "furn", th: "เฟอร์นิเจอร์ · เครื่องจักร", en: "Furniture & machines", icon: "home" },
];
export const SITE_LAYERS: Wh3dLayerDef[] = [
  { key: "building", th: "ตึก", en: "Buildings", icon: "building-warehouse" },
  { key: "decor", th: "ของตกแต่งรอบตึก", en: "Outdoor decor", icon: "map" },
];
const ALL = [...FLOOR_LAYERS, ...SITE_LAYERS];
export const layerDef = (k: Wh3dLayer) => ALL.find((d) => d.key === k)!;

export const NO_LAYERS: Wh3dLayers = { hide: [], lock: [] };
/** อ่านค่าที่จำไว้ (ค่าแปลก/หมวดที่ไม่มีแล้ว = ตัดทิ้ง) */
export function parseWh3dLayers(v: unknown): Wh3dLayers | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const pick = (x: unknown) => (Array.isArray(x) ? ALL.filter((d) => x.includes(d.key)).map((d) => d.key) : []);
  return { hide: pick(o.hide), lock: pick(o.lock) };
}
export const toggleLayer = (l: Wh3dLayers, what: "hide" | "lock", k: Wh3dLayer): Wh3dLayers =>
  ({ ...l, [what]: l[what].includes(k) ? l[what].filter((x) => x !== k) : [...l[what], k] });

export function itemLayer(it: WhFloorItem): Wh3dLayer {
  return isLamp(it) ? "light" : it.kind === "box_stack" ? "box" : isStorageItem(it) ? "rack" : "furn";
}
export const partLayer = (p: { kind: WhLayoutTree["parts"][number]["kind"] }): Wh3dLayer => (isOpening(p.kind) ? "door" : "wall");

/** ผังที่ตัดหมวดที่ซ่อนออก (โครงอาคารตัดตอนวาด เพราะประตูเป็นช่องในผนัง) */
export function layerTree(t: WhLayoutTree, hide: readonly Wh3dLayer[] | undefined): WhLayoutTree {
  if (!hide?.length) return t;
  const h = new Set(hide);
  return {
    ...t,
    zones: h.has("zone") ? [] : t.zones,
    items: (t.items ?? []).filter((x) => !h.has(itemLayer(x))),
    racks: h.has("rack") ? [] : h.has("roll") ? t.racks.map((r) => (r.fill ? { ...r, fill: null } : r)) : t.racks,
  };
}

/** หมวดของ id ในผัง (ใช้ตัดของที่ล็อกออกจากการกด/ลาก) */
export function layerIndex(t: WhLayoutTree): (id: string) => Wh3dLayer | null {
  const m = new Map<string, Wh3dLayer>();
  for (const p of t.parts ?? []) m.set(p.id, partLayer(p));
  for (const z of t.zones) m.set(z.id, "zone");
  for (const r of t.racks) m.set(r.id, "rack");
  for (const x of t.items ?? []) m.set(x.id, itemLayer(x));
  for (const b of t.buildings) m.set(b.id, "building");
  for (const s of t.sites) for (const d of s.decor ?? []) m.set(d.id, "decor");
  return (id) => m.get(id) ?? null;
}
/** หมวดของรหัสที่กดได้ (pick) หรือรหัสที่ลากได้ (dragId) */
export function layerOfRef(ref: string | undefined, of: (id: string) => Wh3dLayer | null): Wh3dLayer | null {
  if (!ref) return null;
  const [a, b] = ref.split(":");
  if (a === "x" || a === "box") return "box";
  if (a === "w" || a === "wf" || a === "sdoor") return "wall";
  return of(b === undefined ? a : b);
}

/** การแก้ครั้งนี้ไปแตะของในหมวดที่ล็อกไหม (แก้/ย้าย/ลบ · เพิ่มใหม่ไม่นับ) → หมวดแรกที่ชน */
export function lockedChange(before: WhLayoutTree, after: WhLayoutTree, lock: readonly Wh3dLayer[]): Wh3dLayer | null {
  if (!lock.length) return null;
  const L = new Set(lock);
  const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const scan = <X extends { id: string }>(a: readonly X[], b: readonly X[], hit: (x: X, y: X | undefined) => Wh3dLayer | null): Wh3dLayer | null => {
    if (a === b) return null;
    const m = new Map(b.map((x) => [x.id, x]));
    for (const x of a) { const y = m.get(x.id); if (x === y) continue; const k = hit(x, y); if (k && L.has(k)) return k; }
    return null;
  };
  const bare = (r: WhRack) => ({ ...r, fill: null });
  return scan(before.racks, after.racks, (x, y) => (!y || !same(bare(x), bare(y)) ? "rack" : same(x.fill ?? null, y.fill ?? null) ? null : "roll"))
    ?? scan(before.zones, after.zones, (x, y) => (same(x, y) ? null : "zone"))
    ?? scan(before.parts ?? [], after.parts ?? [], (x, y) => (same(x, y) ? null : partLayer(x)))
    ?? scan(before.items ?? [], after.items ?? [], (x, y) => (same(x, y) ? null : itemLayer(x)))
    ?? scan(before.buildings, after.buildings, (x, y) => (same(x, y) ? null : "building"))
    ?? scan(before.floors, after.floors, (x, y) => (y && !same(x.wall_paint ?? null, y.wall_paint ?? null) ? "wall" : null))
    ?? scan(before.sites, after.sites, (x, y) => (scan(x.decor ?? [], y?.decor ?? [], (p, q) => (same(p, q) ? null : "decor"))));
}

/** จำนวนชิ้นต่อหมวดในชั้น (โชว์ในแผง) */
export function layerCounts(t: WhLayoutTree, floorIds: readonly string[], boxes: readonly { floor_id: string }[]): Partial<Record<Wh3dLayer, number>> {
  const f = new Set(floorIds), n: Partial<Record<Wh3dLayer, number>> = {};
  const add = (k: Wh3dLayer, v = 1) => { n[k] = (n[k] ?? 0) + v; };
  for (const p of t.parts ?? []) if (f.has(p.floor_id)) add(partLayer(p));
  for (const z of t.zones) if (f.has(z.floor_id)) add("zone");
  for (const r of t.racks) if (f.has(r.floor_id)) { add("rack"); if (r.fill) add("roll"); }
  for (const x of t.items ?? []) if (f.has(x.floor_id) && x.kind !== "box_stack") add(itemLayer(x));
  for (const b of boxes) if (f.has(b.floor_id)) add("box");
  return n;
}
