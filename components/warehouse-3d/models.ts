/**
 * แปลงผังคลัง (lib/warehouse-layout) → แบบจำลองที่เครื่องวาด 3D เข้าใจ (engine.ts) — pure ไม่มี three
 * 3 มุมมอง: ทุกตึกในสาขา · ตึกเดียว (ทุกชั้นลอยซ้อนกัน) · ผังชั้นเดียว (ชั้นวางเห็นทุกระดับ/ช่อง)
 * รหัสที่กดได้ (pick): b:<ตึก> · f:<ชั้น> · r:<ชั้นวาง>[:<ระดับ>:<ช่อง>] · z:<โซนพื้น>
 */
import type { StageBox, StageLabel, StageModel, StagePlate, StageDraggable } from "./engine";
import {
  stockZoneTone, NO_ZONE_TONE,
  type WhLayoutTree, type WhStockZone, type WhRack, type WhZoneKind,
} from "@/lib/warehouse-layout";

export const FLOOR_H = 3;        // ความสูงชั้นอาคาร (ภาพรวมสาขา)
export const LEVEL_H = 0.55;     // ความสูงต่อระดับของชั้นวาง
const BASE_H = 0.1;

const ZONE_COLOR: Record<WhZoneKind, string> = { lift: "#AFA9EC", door: "#85B7EB", pack: "#5DCAA5", aisle: "#D3D1C7", other: "#FAC775" };
const WALL = ["#F1EFE8", "#E8E5DC"];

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
  /** กรองโซนสต็อก: id = โชว์ชัดเฉพาะชั้นวางโซนนี้ (ตัวอื่นจาง) */
  zoneFilter: string | null;
  selected?: { kind: string; id: string; level?: number; bin?: number } | null;
};
const zoneById = (o: Opts) => new Map(o.stockZones.map((z) => [z.id, z]));
const dimmed = (o: Opts, r: WhRack) => !!o.zoneFilter && r.warehouse_id !== o.zoneFilter;

/** ภาพรวมทุกตึกในสาขา */
export function siteModel(tree: WhLayoutTree, siteId: string, o: Opts): StageModel {
  const site = tree.sites.find((s) => s.id === siteId);
  const area = { w: site?.grid_w ?? 40, d: site?.grid_d ?? 28, h: 0 };
  const plates: StagePlate[] = [{ x: 0, y: 0, z: 0, w: area.w, d: area.d, color: "#FFFFFF", grid: true }];
  const boxes: StageBox[] = [], labels: StageLabel[] = [], draggables: StageDraggable[] = [];
  for (const b of tree.buildings.filter((x) => x.site_id === siteId)) {
    const floors = tree.floors.filter((f) => f.building_id === b.id).sort((a, c) => a.sort - c.sort);
    const n = Math.max(floors.length, 1);
    const sel = o.selected?.kind === "building" && o.selected.id === b.id;
    const zm = zoneById(o);
    for (let i = 0; i < n; i++) {
      // สีชั้น = โซนสต็อกที่มีชั้นวางมากที่สุดในชั้นนั้น (สีอ่อน) · ยังไม่มีชั้นวาง = สีผนัง
      const count = new Map<string, number>();
      for (const r of tree.racks) if (floors[i] && r.floor_id === floors[i].id && r.warehouse_id) count.set(r.warehouse_id, (count.get(r.warehouse_id) ?? 0) + 1);
      const top = [...count].sort((a, c) => c[1] - a[1])[0]?.[0];
      const color = top && zm.get(top) ? stockZoneTone(zm.get(top))[0] : WALL[i % 2];
      boxes.push({ x: b.pos_x, y: b.pos_y, z: i * FLOOR_H, w: b.width, d: b.depth, h: FLOOR_H * 0.94, color, outline: sel ? "sel" : null, pick: `b:${b.id}`, dragId: o.editable ? b.id : undefined });
    }
    area.h = Math.max(area.h, n * FLOOR_H);
    labels.push({ text: `${b.name} · ${floors.length} ชั้น`, x: b.pos_x + b.width / 2, y: b.pos_y + b.depth / 2, z: n * FLOOR_H + 1.2, size: 1.1 });
    if (o.editable) draggables.push({ id: b.id, x: b.pos_x, y: b.pos_y, w: b.width, d: b.depth, z: 0 });
  }
  return { viewKey: `site:${siteId}`, area, boxes, plates, labels, draggables, editable: o.editable };
}

/** ตึกเดียว: ทุกชั้นลอยซ้อนกัน (กดแผ่นชั้นเพื่อเข้าไปผังชั้นนั้น) */
export function buildingModel(tree: WhLayoutTree, buildingId: string, o: Opts): StageModel {
  const b = tree.buildings.find((x) => x.id === buildingId);
  const area = { w: b?.width ?? 12, d: b?.depth ?? 8, h: 0 };
  const floors = tree.floors.filter((f) => f.building_id === buildingId).sort((a, c) => a.sort - c.sort);
  const zm = zoneById(o);
  const tallest = Math.max(1, ...tree.racks.filter((r) => floors.some((f) => f.id === r.floor_id)).map((r) => r.levels));
  const gap = Math.max(4.5, tallest * LEVEL_H + 3);
  const plates: StagePlate[] = [], boxes: StageBox[] = [], labels: StageLabel[] = [];
  floors.forEach((f, i) => {
    const z = i * gap;
    const sel = o.selected?.kind === "floor" && o.selected.id === f.id;
    plates.push({ x: 0, y: 0, z, w: area.w, d: area.d, color: "#FFFFFF", opacity: 0.72, grid: true, outline: sel ? "sel" : null, pick: `f:${f.id}` });
    for (const zn of tree.zones.filter((x) => x.floor_id === f.id)) plates.push({ x: zn.pos_x, y: zn.pos_y, z: z + 0.02, w: zn.width, d: zn.depth, color: ZONE_COLOR[zn.kind] ?? ZONE_COLOR.other, opacity: 0.45, pick: `f:${f.id}` });
    for (const r of tree.racks.filter((x) => x.floor_id === f.id)) {
      const tone = stockZoneTone(r.warehouse_id ? zm.get(r.warehouse_id) : null);
      boxes.push({ x: r.pos_x, y: r.pos_y, z, w: r.width, d: r.depth, h: BASE_H + r.levels * LEVEL_H, color: tone[1], opacity: dimmed(o, r) ? 0.2 : 1, pick: `f:${f.id}` });
    }
    labels.push({ text: `ชั้น ${f.name}`, x: -0.4, y: area.d + 0.4, z: z + 0.3, size: 0.9 });
    area.h = z + gap;
  });
  return { viewKey: `building:${buildingId}:${floors.length}:${area.w}x${area.d}`, area, boxes, plates, labels, draggables: [], editable: false };
}

/** ผังชั้นเดียว: ชั้นวางทุกระดับ × ช่อง + โซนพื้น */
export function floorModel(tree: WhLayoutTree, floorId: string, o: Opts): StageModel {
  const f = tree.floors.find((x) => x.id === floorId);
  const b = f ? tree.buildings.find((x) => x.id === f.building_id) : undefined;
  const area = { w: b?.width ?? 12, d: b?.depth ?? 8, h: 0 };
  const zm = zoneById(o);
  const plates: StagePlate[] = [{ x: 0, y: 0, z: 0, w: area.w, d: area.d, color: "#FFFFFF", grid: true }];
  const boxes: StageBox[] = [], labels: StageLabel[] = [], draggables: StageDraggable[] = [];
  for (const zn of tree.zones.filter((x) => x.floor_id === floorId)) {
    const sel = o.selected?.kind === "zone" && o.selected.id === zn.id;
    plates.push({ x: zn.pos_x, y: zn.pos_y, z: 0.015, w: zn.width, d: zn.depth, color: ZONE_COLOR[zn.kind] ?? ZONE_COLOR.other, opacity: 0.4, outline: sel ? "sel" : null,
      pick: o.editable ? `z:${zn.id}` : undefined, dragId: o.editable ? zn.id : undefined });
    labels.push({ text: zn.label, x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 0.2, size: 0.5, color: "#5F5E5A", bg: "none" });
    if (o.editable) draggables.push({ id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0 });
  }
  for (const r of tree.racks.filter((x) => x.floor_id === floorId)) {
    const z = r.warehouse_id ? zm.get(r.warehouse_id) : null;
    const tone = z ? stockZoneTone(z) : NO_ZONE_TONE;
    const isSel = o.selected?.kind === "rack" && o.selected.id === r.id;
    const op = dimmed(o, r) ? 0.18 : 1;
    const drag = o.editable ? r.id : undefined;
    boxes.push({ x: r.pos_x, y: r.pos_y, z: 0, w: r.width, d: r.depth, h: BASE_H, color: "#888780", opacity: op, outline: isSel ? "sel" : null, pick: `r:${r.id}`, dragId: drag });
    const along = r.width >= r.depth;
    const len = along ? r.width : r.depth;
    for (let l = 0; l < r.levels; l++) {
      for (let bi = 0; bi < r.bins; bi++) {
        const seg = len / r.bins, g = 0.04;
        const x = along ? r.pos_x + bi * seg + g : r.pos_x + g;
        const y = along ? r.pos_y + g : r.pos_y + bi * seg + g;
        const w = along ? seg - g * 2 : r.width - g * 2;
        const d = along ? r.depth - g * 2 : seg - g * 2;
        const binSel = isSel && o.selected?.level === l + 1 && o.selected?.bin === bi + 1;
        boxes.push({ x, y, z: BASE_H + l * LEVEL_H, w, d, h: LEVEL_H * 0.86, color: binSel ? "#378ADD" : l % 2 ? tone[0] : tone[1], opacity: op,
          outline: binSel ? "sel" : isSel ? "sel" : null, pick: `r:${r.id}:${l + 1}:${bi + 1}`, dragId: drag });
      }
    }
    area.h = Math.max(area.h, BASE_H + r.levels * LEVEL_H);
    labels.push({ text: z ? `${r.code} · ${z.code.replace(/^WH-/, "")}` : r.code, x: r.pos_x + r.width / 2, y: r.pos_y + r.depth / 2, z: BASE_H + r.levels * LEVEL_H + 0.45, size: 0.55 });
    if (o.editable) draggables.push({ id: r.id, x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth, z: 0 });
  }
  return { viewKey: `floor:${floorId}:${area.w}x${area.d}`, area, boxes, plates, labels, draggables, editable: o.editable };
}
