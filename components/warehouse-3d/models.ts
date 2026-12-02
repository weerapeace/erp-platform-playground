/**
 * แปลงผังคลัง (lib/warehouse-layout) → แบบจำลองที่เครื่องวาด 3D เข้าใจ (engine.ts) — pure ไม่มี three
 * 3 มุมมอง: ทุกตึกในสาขา · ตึกเดียว (ทุกชั้นลอยซ้อนกัน) · ผังชั้นเดียว (ชั้นวางเปิดโล่งเห็นทุกระดับ/ช่อง)
 * รหัสที่กดได้ (pick): b:<ตึก> · f:<ชั้น> · r:<ชั้นวาง>[:<ระดับ>:<ช่อง>] · z:<โซนพื้น>
 * ชั้นวาง = ชั้นเหล็กเปิดโล่ง (เสา 4 มุม + แผ่นชั้นแต่ละระดับ + ฉากแบ่งช่องบาง ๆ) · สี = สีเฉพาะตัว → สีโซนสต็อก (ค่าตั้ง)
 */
import type { StageBox, StageLabel, StageModel, StagePlate, StageDraggable, StageHandles } from "./engine";
import {
  rackColor, stockZoneColor, rackLevelHeights, shade, aisleWarnings,
  type WhLayoutTree, type WhStockZone, type WhRack, type WhZoneKind,
} from "@/lib/warehouse-layout";

export const FLOOR_H = 3;        // ความสูงชั้นอาคาร (ภาพรวมสาขา)
const BASE_H = 0.08;             // ขาตั้งใต้แผ่นชั้นล่างสุด
const POST = 0.06;               // เสาชั้นวาง (เมตร)
const PLATE = 0.03;              // ความหนาแผ่นชั้น

const ZONE_COLOR: Record<WhZoneKind, string> = { lift: "#AFA9EC", door: "#85B7EB", pack: "#5DCAA5", aisle: "#D3D1C7", other: "#FAC775" };
const WALL = ["#F1EFE8", "#E8E5DC"];
const WARN = "#E24B4A";

export type Pick =
  | { kind: "building"; id: string } | { kind: "floor"; id: string }
  | { kind: "rack"; id: string; level?: number; bin?: number } | { kind: "zone"; id: string };
export function parsePick(p: string | null): Pick | null {
  if (!p) return null;
  const [k, id, l, b] = p.split(":");
  if (k === "b") return { kind: "building", id };
  if (k === "f") return { kind: "floor", id };
  if (k === "z") return { kind: "zone", id };
  if (k === "r") return l != null ? { kind: "rack", id, level: Number(l), bin: Number(b) } : { kind: "rack", id };
  return null;
}

type Opts = {
  editable: boolean;
  stockZones: WhStockZone[];
  zoneColors?: Record<string, string>;
  /** กรองโซนสต็อก: id = โชว์ชัดเฉพาะชั้นวางโซนนี้ (ตัวอื่นจาง) */
  zoneFilter: string | null;
  selected?: { kind: string; id: string; level?: number; bin?: number } | null;
  /** เลือกหลายตัว (Shift+คลิก) — ลากไปพร้อมกัน */
  multi?: string[];
  /** ระยะปัด (เมตร) */
  snap?: number;
  /** เตือนทางเดินแคบกว่ากี่เมตร (โหมดจัดผัง) */
  minAisle?: number;
};
const zoneById = (o: Opts) => new Map(o.stockZones.map((z) => [z.id, z]));
const dimmed = (o: Opts, r: WhRack) => !!o.zoneFilter && r.warehouse_id !== o.zoneFilter;
/** ความสูงทั้งตัวของชั้นวาง (เมตร) */
export const rackHeight = (r: WhRack) => BASE_H + rackLevelHeights(r).reduce((s, h) => s + h, 0) + PLATE;
const isPicked = (o: Opts, kind: string, id: string) => (o.selected?.kind === kind && o.selected.id === id) || !!o.multi?.includes(id);

/** ภาพรวมทุกตึกในสาขา */
export function siteModel(tree: WhLayoutTree, siteId: string, o: Opts): StageModel {
  const site = tree.sites.find((s) => s.id === siteId);
  const area = { w: site?.grid_w ?? 40, d: site?.grid_d ?? 28, h: 0 };
  const plates: StagePlate[] = [{ x: 0, y: 0, z: 0, w: area.w, d: area.d, color: "#FFFFFF", grid: true }];
  const boxes: StageBox[] = [], labels: StageLabel[] = [], draggables: StageDraggable[] = [];
  let handles: StageHandles | null = null;
  const zm = zoneById(o);
  for (const b of tree.buildings.filter((x) => x.site_id === siteId)) {
    const floors = tree.floors.filter((f) => f.building_id === b.id).sort((a, c) => a.sort - c.sort);
    const n = Math.max(floors.length, 1);
    const sel = o.selected?.kind === "building" && o.selected.id === b.id;
    for (let i = 0; i < n; i++) {
      // สีชั้น = โซนสต็อกที่มีชั้นวางมากที่สุดในชั้นนั้น (สีอ่อน) · ยังไม่มีชั้นวาง = สีผนัง
      const count = new Map<string, number>();
      for (const r of tree.racks) if (floors[i] && r.floor_id === floors[i].id && r.warehouse_id) count.set(r.warehouse_id, (count.get(r.warehouse_id) ?? 0) + 1);
      const top = [...count].sort((a, c) => c[1] - a[1])[0]?.[0];
      const color = top && zm.get(top) ? shade(stockZoneColor(zm.get(top), o.zoneColors), 0.45) : WALL[i % 2];
      boxes.push({ x: b.pos_x, y: b.pos_y, z: i * FLOOR_H, w: b.width, d: b.depth, h: FLOOR_H * 0.94, color, outline: sel ? "sel" : null, pick: `b:${b.id}`, dragId: o.editable ? b.id : undefined });
    }
    area.h = Math.max(area.h, n * FLOOR_H);
    labels.push({ text: `${b.name} · ${floors.length} ชั้น`, x: b.pos_x + b.width / 2, y: b.pos_y + b.depth / 2, z: n * FLOOR_H + 1.2, size: 1.1 });
    if (o.editable) draggables.push({ id: b.id, x: b.pos_x, y: b.pos_y, w: b.width, d: b.depth, z: 0 });
    // ตึก: ยืดได้แค่ขอบขวา/หน้า (ขอบซ้าย/หลังขยับ = ของข้างในเลื่อนตาม ต้องย้ายเองก่อน) · ไม่หมุน (ของข้างในหมุนตามไม่ได้)
    if (sel && o.editable) handles = { id: b.id, x: b.pos_x, y: b.pos_y, w: b.width, d: b.depth, z: 0, h: n * FLOOR_H * 0.94, edges: ["e", "s"], rotate: false, min: 2 };
  }
  return { viewKey: `site:${siteId}`, area, boxes, plates, labels, draggables, editable: o.editable, snap: Math.max(0.5, o.snap ?? 1), handles };
}

/** ตึกเดียว: ทุกชั้นลอยซ้อนกัน (กดแผ่นชั้นเพื่อเข้าไปผังชั้นนั้น) */
export function buildingModel(tree: WhLayoutTree, buildingId: string, o: Opts): StageModel {
  const b = tree.buildings.find((x) => x.id === buildingId);
  const area = { w: b?.width ?? 12, d: b?.depth ?? 8, h: 0 };
  const floors = tree.floors.filter((f) => f.building_id === buildingId).sort((a, c) => a.sort - c.sort);
  const zm = zoneById(o);
  const tallest = Math.max(1, ...tree.racks.filter((r) => floors.some((f) => f.id === r.floor_id)).map(rackHeight));
  const gap = Math.max(4.5, tallest + 3);
  const plates: StagePlate[] = [], boxes: StageBox[] = [], labels: StageLabel[] = [];
  floors.forEach((f, i) => {
    const z = i * gap;
    const sel = o.selected?.kind === "floor" && o.selected.id === f.id;
    plates.push({ x: 0, y: 0, z, w: area.w, d: area.d, color: "#FFFFFF", opacity: 0.72, grid: true, outline: sel ? "sel" : null, pick: `f:${f.id}` });
    for (const zn of tree.zones.filter((x) => x.floor_id === f.id)) plates.push({ x: zn.pos_x, y: zn.pos_y, z: z + 0.02, w: zn.width, d: zn.depth, color: ZONE_COLOR[zn.kind] ?? ZONE_COLOR.other, opacity: 0.45, pick: `f:${f.id}` });
    for (const r of tree.racks.filter((x) => x.floor_id === f.id)) {
      const c = rackColor(r, r.warehouse_id ? zm.get(r.warehouse_id) : null, o.zoneColors);
      boxes.push({ x: r.pos_x, y: r.pos_y, z, w: r.width, d: r.depth, h: rackHeight(r), color: shade(c, 0.2), opacity: dimmed(o, r) ? 0.2 : 1, pick: `f:${f.id}` });
    }
    labels.push({ text: `ชั้น ${f.name}`, x: -0.4, y: area.d + 0.4, z: z + 0.3, size: 0.9 });
    area.h = z + gap;
  });
  return { viewKey: `building:${buildingId}:${floors.length}:${area.w}x${area.d}`, area, boxes, plates, labels, draggables: [], editable: false };
}

/** ชั้นวางเหล็กเปิดโล่ง 1 ตัว: เสา 4 มุม · แผ่นชั้นทุกระดับ · ฉากแบ่งช่อง · พื้นที่ช่อง (มองไม่เห็นแต่กดได้) */
function openShelf(r: WhRack, color: string, o: Opts, out: StageBox[]) {
  const isSel = isPicked(o, "rack", r.id);
  const op = dimmed(o, r) ? 0.18 : 1;
  const drag = o.editable ? r.id : undefined;
  const pick = `r:${r.id}`;
  const heights = rackLevelHeights(r);
  const H = rackHeight(r);
  const post = shade(color, -0.35), plate = shade(color, 0.35), divider = shade(color, 0.05);
  // เสา 4 มุม
  for (const [px, py] of [[0, 0], [r.width - POST, 0], [0, r.depth - POST], [r.width - POST, r.depth - POST]])
    out.push({ x: r.pos_x + px, y: r.pos_y + py, z: 0, w: POST, d: POST, h: H, color: post, opacity: op, edges: false, pick, dragId: drag });
  const along = r.width >= r.depth;
  const len = along ? r.width : r.depth;
  const seg = len / r.bins;
  let z = BASE_H;
  for (let l = 0; l <= r.levels; l++) {
    // แผ่นชั้น: ล่างสุด + ทุกระดับ + หลังคา
    out.push({ x: r.pos_x, y: r.pos_y, z, w: r.width, d: r.depth, h: PLATE, color: plate, opacity: op * 0.95, edges: false, pick, dragId: drag });
    if (l === r.levels) break;
    const lh = heights[l];
    const base = z + PLATE;
    // ฉากแบ่งช่องบาง ๆ (ไม่สูงเต็มระดับ → มองทะลุเห็นของ)
    for (let bi = 1; bi < r.bins; bi++) {
      const off = bi * seg;
      out.push(along
        ? { x: r.pos_x + off - 0.008, y: r.pos_y + POST, z: base, w: 0.016, d: r.depth - POST * 2, h: lh * 0.45, color: divider, opacity: op * 0.6, edges: false, pick, dragId: drag }
        : { x: r.pos_x + POST, y: r.pos_y + off - 0.008, z: base, w: r.width - POST * 2, d: 0.016, h: lh * 0.45, color: divider, opacity: op * 0.6, edges: false, pick, dragId: drag });
    }
    // พื้นที่ช่อง: กดเพื่อดูรหัสช่อง · ช่องที่เลือก = ไฮไลต์
    for (let bi = 0; bi < r.bins; bi++) {
      const g = 0.03;
      const x = along ? r.pos_x + bi * seg + g : r.pos_x + g;
      const y = along ? r.pos_y + g : r.pos_y + bi * seg + g;
      const w = along ? seg - g * 2 : r.width - g * 2;
      const d = along ? r.depth - g * 2 : seg - g * 2;
      const binSel = o.selected?.kind === "rack" && o.selected.id === r.id && o.selected.level === l + 1 && o.selected.bin === bi + 1;
      out.push({ x, y, z: base, w, d, h: Math.max(0.05, lh - PLATE - 0.02), color: "#378ADD", opacity: binSel ? 0.35 : 0, edges: false, outline: binSel ? "sel" : null, pick: `r:${r.id}:${l + 1}:${bi + 1}`, dragId: drag });
    }
    z = base + lh - PLATE;
  }
  // กรอบเลือก (เส้นน้ำเงินรอบทั้งตัว)
  // ขยายออกนิดหน่อย ไม่งั้นเส้นทับผิวเสา/แผ่นชั้นพอดีแล้วมองไม่เห็น
  const k = 0.05;
  if (isSel) out.push({ x: r.pos_x - k, y: r.pos_y - k, z: 0.01, w: r.width + k * 2, d: r.depth + k * 2, h: H + k, color: "#000000", opacity: 0, outline: "sel", dragId: drag });
}

/** ผังชั้นเดียว: ชั้นวางทุกระดับ × ช่อง + โซนพื้น (+ เตือนทางเดินแคบ ในโหมดจัดผัง) */
export function floorModel(tree: WhLayoutTree, floorId: string, o: Opts): StageModel {
  const f = tree.floors.find((x) => x.id === floorId);
  const b = f ? tree.buildings.find((x) => x.id === f.building_id) : undefined;
  const area = { w: b?.width ?? 12, d: b?.depth ?? 8, h: 0 };
  const zm = zoneById(o);
  const plates: StagePlate[] = [{ x: 0, y: 0, z: 0, w: area.w, d: area.d, color: "#FFFFFF", grid: true }];
  const boxes: StageBox[] = [], labels: StageLabel[] = [], draggables: StageDraggable[] = [];
  let handles: StageHandles | null = null;
  const single = !o.multi || o.multi.length <= 1;
  for (const zn of tree.zones.filter((x) => x.floor_id === floorId)) {
    const sel = isPicked(o, "zone", zn.id);
    plates.push({ x: zn.pos_x, y: zn.pos_y, z: 0.015, w: zn.width, d: zn.depth, color: ZONE_COLOR[zn.kind] ?? ZONE_COLOR.other, opacity: 0.4, outline: sel ? "sel" : null,
      pick: o.editable ? `z:${zn.id}` : undefined, dragId: o.editable ? zn.id : undefined });
    labels.push({ text: zn.label, x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 0.2, size: 0.5, color: "#5F5E5A", bg: "none" });
    if (o.editable) draggables.push({ id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0 });
    if (o.editable && single && o.selected?.kind === "zone" && o.selected.id === zn.id)
      handles = { id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0, h: 0.05, edges: ["n", "s", "e", "w"], rotate: true, min: 0.5 };
  }
  const racks = tree.racks.filter((x) => x.floor_id === floorId);
  for (const r of racks) {
    const z = r.warehouse_id ? zm.get(r.warehouse_id) : null;
    openShelf(r, rackColor(r, z, o.zoneColors), o, boxes);
    const H = rackHeight(r);
    area.h = Math.max(area.h, H);
    labels.push({ text: z ? `${r.code} · ${z.code.replace(/^WH-/, "")}` : r.code, x: r.pos_x + r.width / 2, y: r.pos_y + r.depth / 2, z: H + 0.45, size: 0.55 });
    if (o.editable) draggables.push({ id: r.id, x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth, z: 0 });
    if (o.editable && single && o.selected?.kind === "rack" && o.selected.id === r.id)
      handles = { id: r.id, x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth, z: 0, h: H, edges: ["n", "s", "e", "w"], rotate: true, min: 0.5 };
  }
  if (o.editable) {
    for (const w of aisleWarnings(racks, o.minAisle ?? 1)) {
      plates.push({ x: w.x, y: w.y, z: 0.025, w: w.w, d: w.d, color: WARN, opacity: 0.5 });
      labels.push({ text: `ทางเดิน ${w.gap} ม.`, x: w.x + w.w / 2, y: w.y + w.d / 2, z: 0.3, size: 0.45, color: "#A32D2D" });
    }
  }
  return { viewKey: `floor:${floorId}:${area.w}x${area.d}`, area, boxes, plates, labels, draggables, editable: o.editable, snap: o.snap ?? 0.5, handles, group: o.multi };
}
