/** ภาพ 3D ของโหมด Workflow = ผังชั้นจริง (floorModel ของกลาง) + จุดงาน + กองงานค้าง + เส้นทาง
 *  view = id ชั้น (ลากจุดงานได้) หรือ "all" = ทุกชั้นทุกตึกลอยซ้อนกัน (ดูเส้นทางข้ามชั้น/ข้ามตึก) */
import { floorModel, type StageModel, type StageBox, type StagePath } from "@/components/warehouse-3d";
import type { WhLayoutTree, WhStockZone } from "@/lib/warehouse-layout";
import { buildingOf, floorsOf, stepCenter, stepLoad, stepRate, type FlowCapacity, type FlowDeptLoad, type FlowRoute, type FlowStep } from "@/lib/warehouse-flow";
import { tr } from "@/lib/lang";

export const TONE = { bad: "#E24B4A", warn: "#EF9F27", ok: "#1D9E75", none: "#888780" } as const;
const PATH = "#534AB7", OLD = "#888780";
const LIFT = 6;   // ระยะยกระหว่างชั้นในภาพรวม
export const FLOW_PICK = "fs:";
export const fmtRate = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: v < 10 ? 1 : 0 });

export type FlowModelInput = {
  tree: WhLayoutTree; siteId: string; view: string; steps: FlowStep[]; capacity: FlowCapacity; loads: FlowDeptLoad[]; route: FlowRoute;
  /** เส้นทางเดิมไว้เทียบ (สีเทา) */ oldRoute: FlowRoute | null; oldSteps: FlowStep[] | null;
  selected: string | null; run: boolean; editable: boolean; stockZones: WhStockZone[]; zoneColors: Record<string, string>;
  flags: { fullWalls: boolean; solidWalls: boolean; tinyWalls: boolean; hideLabels: boolean };
};
type Off = { x: number; y: number; z: number };

export function flowStageModel(o: FlowModelInput): StageModel {
  const tree: WhLayoutTree = { ...o.tree, racks: o.tree.racks.filter((r) => !r.parked), items: (o.tree.items ?? []).filter((x) => !x.parked) };
  const all = o.view === "all", blds = tree.buildings.filter((b) => b.site_id === o.siteId), off = new Map<string | null, Off>();
  const base = (fid: string) => floorModel(tree, fid, { editable: false, noHandles: true, stockZones: o.stockZones, zoneColors: o.zoneColors, zoneFilter: null, ...o.flags, hideLabels: true });
  let m: StageModel;
  if (!all) { m = { ...base(o.view), draggables: [], handles: null }; off.set(o.view, { x: 0, y: 0, z: 0 }); }
  else {
    const minX = Math.min(...blds.map((b) => b.pos_x)) - 1, minY = Math.min(...blds.map((b) => b.pos_y)) - 1;
    const area = { w: Math.max(...blds.map((b) => b.pos_x + b.width)) + 1 - minX, d: Math.max(...blds.map((b) => b.pos_y + b.depth)) + 1 - minY, h: 0 };
    m = { viewKey: "", area, boxes: [], plates: [{ x: 0, y: 0, z: -0.02, w: area.w, d: area.d, color: "#F1EFE8" }], labels: [], prisms: [], rolls: [], meshes: [], draggables: [], editable: false };
    off.set(null, { x: -minX, y: -minY, z: 0 });
    for (const b of blds) floorsOf(tree, b.id).forEach((f, k) => {
      const d = { x: b.pos_x - minX, y: b.pos_y - minY, z: k * LIFT }, s = base(f.id), mv = <T extends { x: number; y: number; z: number }>(l: T[] | undefined): T[] => (l ?? []).map((v) => ({ ...v, x: v.x + d.x, y: v.y + d.y, z: v.z + d.z }));
      off.set(f.id, d);
      m.boxes.push(...mv(s.boxes)); m.plates.push(...mv(s.plates).map((p) => (k && p.grid ? { ...p, opacity: 0.3 } : p))); m.prisms!.push(...mv(s.prisms)); m.rolls!.push(...mv(s.rolls)); m.meshes!.push(...mv(s.meshes));
      m.labels.push({ text: `${b.name} · ${tr("ชั้น", "Floor")} ${f.name}`, x: d.x + b.width / 2, y: d.y + b.depth + 0.5, z: d.z + 0.3, size: 0.6, color: "#185FA5" });
      area.h = Math.max(area.h, d.z + 1.5);
    });
  }
  m = { ...m, viewKey: `flow:${o.siteId}:${o.view}`, editable: o.editable && !all, snap: 0.25, spinStep: undefined,
    // ของในผังเดิมกดไม่ได้ในโหมดนี้ (กดได้แค่จุดงาน)
    boxes: m.boxes.map(({ pick: _p, dragId: _d, ...b }) => b), plates: m.plates.map(({ pick: _p, dragId: _d, ...p }) => p), prisms: m.prisms?.map(({ pick: _p, dragId: _d, ...p }) => p), rolls: m.rolls?.map(({ pick: _p, dragId: _d, ...p }) => p), meshes: m.meshes?.map(({ dragId: _d, ...p }) => p), paths: [] };

  const sk = Math.max(1, Math.min(2.2, Math.max(m.area.w, m.area.d) / 15));   // พื้นที่ใหญ่ → ตัวหนังสือ/เส้นใหญ่ขึ้นตาม
  const paths = (r: FlowRoute, dim: boolean): StagePath[] => r.legs.flatMap((l): StagePath[] => {
    const st = { color: dim ? OLD : l.warn.length ? TONE.warn : PATH, width: (dim ? 0.1 : 0.16) * sk, run: o.run && !dim, dim };
    const at = (s: FlowRoute["legs"][number]["segs"][number]) => { const d = off.get(s.floor_id); return d ? s.pts.map((p) => ({ x: p.x + d.x, y: p.y + d.y, z: d.z + (dim ? 0.02 : 0.05) })) : []; };
    return all ? [{ ...st, pts: l.segs.flatMap(at) }] : l.segs.map((s) => ({ ...st, pts: at(s) })).filter((p) => p.pts.length > 1);
  });
  m.paths = [...(o.oldRoute ? paths(o.oldRoute, true) : []), ...paths(o.route, false)];

  for (const s of o.oldRoute ? o.oldSteps ?? [] : []) { const d = off.get(s.floor_id); if (d) m.plates.push({ x: s.pos_x + d.x, y: s.pos_y + d.y, z: d.z + 0.03, w: s.width, d: s.depth, color: OLD, opacity: 0.35 }); }
  for (const c of o.route.busy) { const d = off.get(c.floor_id); if (d) m.plates.push({ x: c.x - 0.5 + d.x, y: c.y - 0.5 + d.y, z: d.z + 0.025, w: 1, d: 1, color: TONE.warn, opacity: 0.45 }); }
  for (const c of o.route.crossings) { const d = off.get(c.floor_id); if (d) m.plates.push({ x: c.x - 0.3 + d.x, y: c.y - 0.3 + d.y, z: d.z + 0.13, w: 0.6, d: 0.6, color: TONE.bad, opacity: 0.85 }); }

  o.steps.forEach((s, i) => {
    const d = off.get(s.floor_id); if (!d) return;
    const x = s.pos_x + d.x, y = s.pos_y + d.y, z = d.z, id = FLOW_PICK + s.id, tone = o.capacity.tone[s.id] ?? "none", color = TONE[tone], own = { pick: id, dragId: id };
    const box = (b: Partial<StageBox> & Pick<StageBox, "x" | "y" | "z" | "w" | "d" | "h" | "color">) => m.boxes.push({ ...own, edges: false, ...b });
    if (tone === "bad") m.plates.push({ x: x - 0.35, y: y - 0.35, z: z + 0.02, w: s.width + 0.7, d: s.depth + 0.7, color: TONE.bad, opacity: 0.3 });
    // โต๊ะงาน: ขา + หน้าโต๊ะสีตามสถานะ
    for (const [lx, ly] of [[0.06, 0.06], [s.width - 0.14, 0.06], [0.06, s.depth - 0.14], [s.width - 0.14, s.depth - 0.14]]) box({ x: x + lx, y: y + ly, z, w: 0.08, d: 0.08, h: 0.72, color: "#5F5E5A" });
    box({ x, y, z: z + 0.72, w: s.width, d: s.depth, h: 0.08, color, edges: true, outline: o.selected === s.id ? "sel" : null });
    // คน: ยืนหลังโต๊ะ (เกิน 6 คน = วาด 6 ตัว จำนวนจริงอยู่ในป้าย)
    const n = Math.min(6, s.workers), wide = s.width >= s.depth, L = wide ? s.width : s.depth;
    const bld = buildingOf(tree, s.floor_id)!, behind = wide ? s.pos_y >= 0.45 : s.pos_x + s.depth + 0.45 <= bld.width;
    for (let k = 0; k < n; k++) {
      const a = (L * (k + 0.5)) / n, side = wide ? (behind ? -0.25 : s.depth + 0.25) : behind ? s.width + 0.25 : -0.25;
      const px = x + (wide ? a : side), py = y + (wide ? side : a);
      m.rolls = [...(m.rolls ?? []), { x: px, y: py, z: z + 0.6, r: 0.13, len: 1.1, axis: "z", color: "#378ADD", ...own }];
      box({ x: px - 0.1, y: py - 0.1, z: z + 1.18, w: 0.2, d: 0.2, h: 0.22, color: "#F5C4B3" });
    }
    // กองงานค้างจริง: 1 กล่อง ≈ 50 ใบ (สูงสุด 12 กล่อง)
    const load = stepLoad(s, o.loads), cnt = load && load.pieces > 0 ? Math.min(12, Math.ceil(load.pieces / 50)) : 0;
    for (let k = 0; k < cnt; k++) { const row = k % 3, up = Math.floor(k / 3), c = 0.28; box({ x: x + 0.05 + row * (c + 0.02), y: y + 0.08, z: z + 0.8 + up * 0.2, w: c, d: Math.min(0.32, s.depth - 0.16), h: 0.19, color: "#D9A05B", edges: true }); }
    const rate = stepRate(s), top = z + 1.7 + (cnt > 6 ? 0.2 : 0), c = stepCenter({ ...s, pos_x: x, pos_y: y });
    if (!o.flags.hideLabels || o.selected === s.id) {
      m.labels.push({ text: `${i + 1}. ${tr(s.name, s.name_en || s.name)}`, x: c.x, y: c.y - 0.15 * sk, z: top + 0.3 * sk, size: 0.42 * sk, color: tone === "bad" ? "#A32D2D" : "#2C2C2A", bg: "#FFFFFF" });
      const sub = [rate != null ? `${fmtRate(rate)} ${tr("ใบ/ชม.", "pcs/h")}` : "", load ? `${tr("ค้าง", "Pending")} ${load.pieces.toLocaleString("th-TH")}` : ""].filter(Boolean).join(" · ");
      if (sub) m.labels.push({ text: sub, x: c.x, y: c.y + 0.35 * sk, z: top, size: 0.32 * sk, color: tone === "bad" ? "#A32D2D" : "#5F5E5A", bg: "#FFFFFF" });
    }
    if (o.editable && !all) m.draggables.push({ id, x: s.pos_x, y: s.pos_y, w: s.width, d: s.depth, z: 0 });
  });
  return m;
}
