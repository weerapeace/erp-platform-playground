/**
 * ตัวช่วยของ DeptZone3D (pure · เทสต์ได้) — หาโซนของแผนก + ตัดภาพ 3D ให้เหลือแค่กรอบโซน
 *
 * โซนแผนก = โซนสีปูพื้นเดิม (erp_wh_floor_zones kind "paint") ที่ติดป้าย department_id
 *   ชิ้นที่ชื่อ+สีเดียวกัน = โซนเดียวกัน (samePaintZone) → ชิ้นที่ปูเพิ่มทีหลังแต่ยังไม่ได้ติดป้าย ก็นับรวมด้วย
 */
import type { StageModel, StagePlate } from "@/components/warehouse-3d";
import { samePaintZone, type WhFloorZone, type WhStockZone, type WhDepartment } from "@/lib/warehouse-layout";

export type ZoneRect = { x: number; y: number; w: number; d: number };

/** แผนกจากรหัส (QC) หรือ id · ไม่สนตัวพิมพ์เล็ก/ใหญ่ */
export function findDepartment(list: WhDepartment[], key: string): WhDepartment | null {
  const k = key.trim().toLowerCase();
  return list.find((d) => d.id === key || (d.code ?? "").toLowerCase() === k) ?? null;
}

/** ชิ้นโซนสีทั้งหมดของแผนก (รวมชิ้นในโซนเดียวกันที่ยังไม่ติดป้าย) เรียงตามชั้น */
export function deptZonePieces(zones: WhFloorZone[], deptId: string, stockZones: WhStockZone[] = [], zoneColors: Record<string, string> = {}): WhFloorZone[] {
  const out = new Map<string, WhFloorZone>();
  for (const z of zones) {
    if (z.kind !== "paint" || z.department_id !== deptId) continue;
    for (const g of samePaintZone(z, zones, stockZones, zoneColors)) out.set(g.id, g);
  }
  return [...out.values()];
}

/** ชั้นที่มีโซนแผนก (ลำดับตามที่เจอครั้งแรก) */
export const deptFloors = (pieces: WhFloorZone[]) => [...new Set(pieces.map((z) => z.floor_id))];

/** กรอบรวมของชิ้นในชั้นนี้ + ขอบเผื่อ (ม.) · ไม่มีชิ้น = null */
export function zoneBounds(pieces: WhFloorZone[], floorId: string, pad = 0.3): ZoneRect | null {
  const list = pieces.filter((z) => z.floor_id === floorId);
  if (!list.length) return null;
  const x0 = Math.min(...list.map((z) => z.pos_x)) - pad, y0 = Math.min(...list.map((z) => z.pos_y)) - pad;
  const x1 = Math.max(...list.map((z) => z.pos_x + z.width)) + pad, y1 = Math.max(...list.map((z) => z.pos_y + z.depth)) + pad;
  return { x: Math.max(0, x0), y: Math.max(0, y0), w: x1 - Math.max(0, x0), d: y1 - Math.max(0, y0) };
}

const inside = (r: ZoneRect, cx: number, cy: number) => cx >= r.x - 1e-6 && cx <= r.x + r.w + 1e-6 && cy >= r.y - 1e-6 && cy <= r.y + r.d + 1e-6;
type Pos = { x: number; y: number; w?: number; d?: number };
const center = (p: Pos) => [p.x + (p.w ?? 0) / 2, p.y + (p.d ?? 0) / 2] as const;
function keep<T extends Pos>(list: T[] | undefined, r: ZoneRect): T[] {
  return (list ?? []).filter((p) => { const [cx, cy] = center(p); return inside(r, cx, cy); }).map((p) => ({ ...p, x: p.x - r.x, y: p.y - r.y }));
}

/**
 * ตัดภาพผังชั้นให้เหลือแค่กรอบ r — ของที่จุดกลางอยู่นอกกรอบ = ซ่อน · ย้ายจุดเริ่มให้มุมกรอบเป็น (0,0) · พื้นใหม่ = ขนาดกรอบ
 * ภาพ "ดูอย่างเดียว" (ไม่มีจุดจับ/ลากย้าย) · extraPlates = แผ่นทับพื้นของหน้าแผนก (สีความแน่น) ในพิกัดผังเดิม
 */
export function cropModel(m: StageModel, r: ZoneRect, key: string, extraPlates: StagePlate[] = []): StageModel {
  const floor: StagePlate = { x: 0, y: 0, z: 0, w: r.w, d: r.d, color: "#FFFFFF", grid: true };
  const plates = keep(m.plates.filter((p) => !p.grid), r);
  return {
    ...m,
    viewKey: `dept:${key}:${r.x.toFixed(2)},${r.y.toFixed(2)},${r.w.toFixed(2)},${r.d.toFixed(2)}`,
    area: { w: r.w, d: r.d, h: m.area.h },
    boxes: keep(m.boxes, r),
    plates: [floor, ...plates, ...keep(extraPlates, r)],
    labels: keep(m.labels, r),
    prisms: keep(m.prisms, r),
    rolls: keep(m.rolls, r),
    meshes: keep(m.meshes, r),
    draggables: [], editable: false, handles: null, group: [], boxSelect: false, placing: null, heat: null,
  };
}

/** สีความแน่น (ข้อเสนอ 4): < 60% เขียว · < 90% ส้ม · เต็ม/เกิน แดง · ไม่มีความจุ = null */
export function fillTone(count: number, capacity: number | null | undefined): { color: string; label: "ok" | "near" | "full" } | null {
  if (!capacity || capacity <= 0) return null;
  const r = count / capacity;
  return r >= 0.9 ? { color: "#E24B4A", label: "full" } : r >= 0.6 ? { color: "#EF9F27", label: "near" } : { color: "#1D9E75", label: "ok" };
}
