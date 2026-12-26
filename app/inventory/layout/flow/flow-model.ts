/** ภาพ 3D ของโหมด Workflow = ผังชั้นจริง (floorModel ของกลาง) + จุดงาน + กองงานค้าง + เส้นทาง
 *  view = id ชั้น (ลากจุดงานได้) หรือ "all" = ทุกชั้นทุกตึกลอยซ้อนกัน (ดูเส้นทางข้ามชั้น/ข้ามตึก) */
import { floorModel, type StageActorArt, type StageModel, type StageBox, type StagePath } from "@/components/warehouse-3d";
import { drawCatShape, drawSeat, drawWork, roundOf, type Round } from "@/components/warehouse-3d/models-catalog";
import { seatColor } from "@/lib/warehouse-catalog";
import { BODY_COLOR, colorParts, isSit, seatRects, stationDir, stationLayout, stationPoint, stepRot } from "@/lib/warehouse-flow-station";
import type { WhLayoutTree, WhStockZone } from "@/lib/warehouse-layout";
import { buildingOf, floorsOf, stepCenter, stepLoad, stepRate, type FlowPerson, type FlowCapacity, type FlowDeptLoad, type FlowRoute, type FlowStep, type SeatClash } from "@/lib/warehouse-flow";
import { tr } from "@/lib/lang";

export const TONE = { bad: "#E24B4A", warn: "#EF9F27", ok: "#1D9E75", none: "#888780" } as const;
const PATH = "#534AB7", OLD = "#888780";
const LIFT = 6;   // ระยะยกระหว่างชั้นในภาพรวม
export const FLOW_PICK = "fs:";
/** กดโดนอะไร: จุดงาน (seat null) หรือที่นั่งที่ k ของจุดงาน */
export const parsePick = (p: string | null | undefined): { step: string; seat: number | null } | null => {
  if (!p?.startsWith(FLOW_PICK)) return null;
  const [step, k] = p.slice(FLOW_PICK.length).split("@"); return { step, seat: k == null ? null : Number(k) };
};
export const fmtRate = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: v < 10 ? 1 : 0 });

/** คนในภาพ: จิบิ 2D · ตัว 3D · ซ่อน */
export type PeopleLook = "2d" | "3d" | "none";
// ภาพรอบตัว 12 มุม × มุมก้ม 4 ระดับ ถ่ายจากตัวละคร 3D (วิธีถ่ายใหม่: docs/warehouse-flow.md)
const TURN = { yaws: 12, pitches: [0.22, 0.62, 1.02, 1.5], foot: [0.9258, 0.8551, 0.7283, 0.5309] }, TURN_H = 1.85, CHIBI_H = 1.55;
export function personArt(p: FlowPerson, look: PeopleLook): { art: StageActorArt; h: number } | null {
  if (look === "3d" && p.look3d) return { h: TURN_H, art: { kind: "turn", url: `/flow-people/${p.look3d}.webp`, ...TURN } };
  const c = p.chibi; if (!c) return null;
  return { h: CHIBI_H, art: { kind: "flat", key: `chibi:${p.id}:${JSON.stringify(c.cfg)}`, load: async () => {
    const { drawAvatar } = await import("@/components/avatar-maker/render");
    const full = document.createElement("canvas"); await drawAvatar(full, c.cfg, c.extra);
    const small = document.createElement("canvas"); small.width = Math.round(full.width / 2); small.height = Math.round(full.height / 2);
    const g = small.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(full, 0, 0, small.width, small.height); return small;
  } } };
}

/** ที่ว่าง (ยังไม่เลือกคน) = จิบิสีเทา */
const GHOST: StageActorArt = { kind: "flat", key: "chibi:empty", load: async () => {
  const [{ drawAvatar }, { AVATAR_DEFAULT }] = await Promise.all([import("@/components/avatar-maker/render"), import("@/lib/avatar-parts")]);
  const full = document.createElement("canvas"); await drawAvatar(full, AVATAR_DEFAULT, []);
  const c = document.createElement("canvas"); c.width = Math.round(full.width / 2); c.height = Math.round(full.height / 2);
  const g = c.getContext("2d")!; g.drawImage(full, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const v = 150 + (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * 0.36; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = Math.round(d[i + 3] * 0.8); }
  g.putImageData(im, 0, 0); return c;
} };

export type FlowModelInput = {
  tree: WhLayoutTree; siteId: string; view: string; steps: FlowStep[]; capacity: FlowCapacity; loads: FlowDeptLoad[]; route: FlowRoute;
  /** เส้นทางเดิมไว้เทียบ (สีเทา) */ oldRoute: FlowRoute | null; oldSteps: FlowStep[] | null;
  people: Map<string, FlowPerson>; look: PeopleLook; /** โชว์ชื่อเหนือหัว */ names: boolean;
  /** ขั้นที่เก้าอี้/ที่ยืนชนของอื่น */ clash: Record<string, SeatClash[]>;
  selected: string | null; run: boolean; editable: boolean; stockZones: WhStockZone[]; zoneColors: Record<string, string>;
  flags: { fullWalls: boolean; solidWalls: boolean; tinyWalls: boolean; hideLabels: boolean };
};
type Off = { x: number; y: number; z: number };

export function flowStageModel(o: FlowModelInput): StageModel {
  const tree: WhLayoutTree = { ...o.tree, racks: o.tree.racks.filter((r) => !r.parked), items: (o.tree.items ?? []).filter((x) => !x.parked) };
  const all = o.view === "all", blds = tree.buildings.filter((b) => b.site_id === o.siteId), off = new Map<string | null, Off>();
  // เครื่องที่ผูกเป็นจุดงาน: เก้าอี้วาดโดยจุดงาน (ตามจำนวนคน/สี) → ผังไม่วาดซ้ำ
  const linkedIds = new Set(o.steps.map((s) => s.item_id).filter(Boolean)), bare = linkedIds.size ? { ...tree, items: tree.items.map((x) => (linkedIds.has(x.id) && x.bin_cfg?.seat ? { ...x, bin_cfg: null } : x)) } : tree;
  const base = (fid: string) => floorModel(bare, fid, { editable: false, noHandles: true, stockZones: o.stockZones, zoneColors: o.zoneColors, zoneFilter: null, ...o.flags, hideLabels: true });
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
  m = { ...m, viewKey: `flow:${o.siteId}:${o.view}`, editable: o.editable && !all, snap: 0.1, spinStep: undefined, actors: [],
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
    const linked = s.item_id ? tree.items?.find((v) => v.id === s.item_id) : undefined, bld = buildingOf(tree, s.floor_id)!, rot = stepRot(s, bld), st = stationLayout(s, rot), H = linked?.height ?? st.machine.h, sel = o.selected === s.id;
    // สถานะ = พื้นรอบจุดงาน (เครื่องใช้สีจริง)
    m.plates.push({ ...own, x: x - 0.3, y: y - 0.3, z: z + 0.02, w: s.width + 0.6, d: s.depth + 0.6, color, opacity: tone === "none" ? 0.22 : 0.42, outline: sel ? "sel" : null });
    box({ x, y, z, w: s.width, d: s.depth, h: H, color: "#ffffff", opacity: 0, outline: null });   // ตัวกดโดน (มองไม่เห็น)
    const at = (lx: number, ly: number) => { const p = stationPoint(st.W, st.D, rot, lx, ly); return { x: x + p.x, y: y + p.y }; };
    /** กล่องในกรอบก่อนหมุน → กล่องบนผัง */
    const put = (lx: number, ly: number, lz: number, w: number, d2: number, h: number, c: string, { round, ...ex }: { edges?: boolean; opacity?: number; round?: Round } = {}) => { const p = at(lx, ly), q = at(lx + w, ly + d2); if (round) { m.rolls!.push({ ...roundOf({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), z: z + lz, w: Math.abs(q.x - p.x), d: Math.abs(q.y - p.y), h }, round, rot % 2 === 1), color: c, ...own }); return; } box({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), z: z + lz, w: Math.abs(q.x - p.x), d: Math.abs(q.y - p.y), h, color: c, ...ex }); };
    // เครื่อง (ผูกกับของในผังแล้ว = ผังวาดชิ้นนั้นให้อยู่แล้ว)
    const parts = colorParts(st.machine.key), top0 = parts.includes("top") ? s.colors?.top : s.colors?.body, sit = isSit(s);
    for (const u of st.units) {
      const add = (lx: number, ly: number, lz: number, w: number, d2: number, h: number, c: string, ex?: { edges?: boolean; opacity?: number; round?: Round }) => put(u.x + lx, u.y + ly, lz, w, d2, h, c, ex);
      if (!linked) drawCatShape(st.machine.shape, u.w, u.d, H, top0 ?? st.machine.color, st.machine.lv?.[2] ?? 1, add, s.colors?.body ?? BODY_COLOR);
      if (!all) drawWork(st.machine.key, u.w, u.d, H, add);
    }
    // ที่เผื่อถอยเก้าอี้ / ยืน — ชนของอื่น = แดง
    const bad = !!o.clash[s.id]?.length;
    if (!all) for (const r of seatRects(s, bld, "zone")) m.plates.push({ ...own, x: r.pos_x + d.x, y: r.pos_y + d.y, z: z + 0.028, w: r.width, d: r.depth, color: bad ? TONE.bad : "#7F9BD1", opacity: bad ? 0.5 : 0.28 });
    if (sit) for (const q of st.seats) drawSeat(q.x, q.y - q.face * 0.05, q.face === -1 ? 1 : -1, s.colors?.chair ?? seatColor(s.seat), put, s.seat === "none" ? "back" : s.seat ?? "back");
    // คน: มีชื่อ = ตัวละคร · ที่ว่าง = จิบิเทา · นั่ง = จมลงครึ่งขา (พื้นบังขาส่วนล่าง)
    if (o.look !== "none") st.seats.forEach((seat, k) => {
      const p = at(seat.x, seat.y - (sit ? seat.face * 0.1 : 0)), who = s.employee_ids[k] ? o.people.get(s.employee_ids[k]) : undefined, seatOwn = { pick: `${id}@${k}`, dragId: id }, a = who ? personArt(who, o.look) : s.employee_ids[k] ? null : { art: GHOST, h: CHIBI_H }, low = sit ? 0.24 : 0;
      if (a) m.actors!.push({ ...seatOwn, ...p, z: z - low, h: a.h, face: stationDir(rot, seat.face), art: a.art });
      else { m.rolls = [...(m.rolls ?? []), { ...p, z: z + 0.5, r: 0.1, len: 0.9, axis: "z", color: who ? "#378ADD" : "#B4B2A9", ...own }]; box({ x: p.x - 0.09, y: p.y - 0.09, z: z + 0.97, w: 0.18, d: 0.18, h: 0.2, color: who ? "#F5C4B3" : "#D3D1C7" }); }
      if (who && o.names && !all) m.labels.push({ ...seatOwn, text: who.nickname || who.name, ...p, z: z + 1.78 - low, size: 0.34 * sk, color: "#185FA5", bg: "#FFFFFF" });
    });
    // กองงานค้างจริง: 1 กล่อง ≈ 50 ใบ (สูงสุด 12 กล่อง) — โต๊ะใหญ่กองบนโต๊ะ · เครื่องกองบนพื้นข้างเครื่อง
    const load = stepLoad(s, o.loads), cnt = load && load.pieces > 0 ? Math.min(12, Math.ceil(load.pieces / 50)) : 0, onTop = !st.each && st.machine.shape !== "rollrack";
    for (let k = 0; k < cnt; k++) { const row = k % 3, up = Math.floor(k / 3), c = 0.28; if (onTop) put(st.W - 0.05 - (row + 1) * (c + 0.02), 0.06, H + up * 0.2, c, Math.min(0.32, st.D * 0.4), 0.19, "#D9A05B", { edges: true }); else put(st.W + 0.06, row * (c + 0.02), up * 0.2, 0.32, c, 0.19, "#D9A05B", { edges: true }); }
    const rate = stepRate(s), top = z + Math.max(o.look === "none" ? 0 : 1.95, H + 0.45, onTop && cnt ? H + 0.3 + Math.ceil(cnt / 3) * 0.2 : 0), c = stepCenter({ ...s, pos_x: x, pos_y: y });
    if (!o.flags.hideLabels || o.selected === s.id) {
      m.labels.push({ ...own, text: `${i + 1}. ${tr(s.name, s.name_en || s.name)}`, x: c.x, y: c.y - 0.15 * sk, z: top + 0.3 * sk, size: 0.42 * sk, color: tone === "bad" ? "#A32D2D" : "#2C2C2A", bg: "#FFFFFF" });
      const sub = [rate != null ? `${fmtRate(rate)} ${tr("ใบ/ชม.", "pcs/h")}` : "", load ? `${tr("ค้าง", "Pending")} ${load.pieces.toLocaleString("th-TH")}` : ""].filter(Boolean).join(" · ");
      if (sub) m.labels.push({ ...own, text: sub, x: c.x, y: c.y + 0.35 * sk, z: top, size: 0.32 * sk, color: tone === "bad" ? "#A32D2D" : "#5F5E5A", bg: "#FFFFFF" });
    }
    if (o.editable && !all && !s.item_id) m.draggables.push({ id, x: s.pos_x, y: s.pos_y, w: s.width, d: s.depth, z: 0 });
    // จุดจับยืดขนาด/หมุน (เครื่องมือ "ยืดขนาด") เฉพาะขั้นที่เลือก
    if (sel && o.editable && !all && !s.item_id) m.handles = { id, x: s.pos_x, y: s.pos_y, w: s.width, d: s.depth, z: 0.05, h: H, edges: ["n", "s", "e", "w"], rotate: true, min: 0.5 };
  });
  return m;
}
