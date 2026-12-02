/**
 * 🏭 ผังคลัง 3D — ชนิดข้อมูล + ตัวช่วยคำนวณ (pure · ใช้ได้ทั้งหน้าเว็บและ API)
 *
 * ลำดับ: สาขา (site) › ตึก (building) › ชั้นอาคาร (floor) › ชั้นวาง (rack) › ระดับ (level) × ช่อง (bin)
 *   + โซนพื้น (floor zone: ลิฟต์/ประตู/โต๊ะแพ็ก) วาดบนพื้นแต่ละชั้น
 * - ตำแหน่ง/ขนาดเป็นเมตร นับจากมุมพื้น (0,0) · พื้นของทุกชั้น = ขนาดตึก (กว้าง × ลึก)
 * - โซนสต็อก (RAW/FG…) ผูกที่ชั้นวาง (rack.warehouse_id → erp_playground_warehouses)
 * - คำว่า "ชั้น" ใช้กับชั้นอาคาร · ชั้นของชั้นวางเรียก "ระดับ" (กันสับสน)
 * ตาราง: erp_wh_sites / erp_wh_buildings / erp_wh_floors / erp_wh_racks / erp_wh_floor_zones · API /api/inventory/layout
 * คู่มือ: docs/warehouse-layout-3d.md
 */

export type WhSite = { id: string; name: string; sort: number; grid_w: number; grid_d: number };
export type WhBuilding = { id: string; site_id: string; code: string; name: string; pos_x: number; pos_y: number; width: number; depth: number; sort: number };
export type WhFloor = { id: string; building_id: string; name: string; sort: number };
export type WhRack = {
  id: string; floor_id: string; code: string; pos_x: number; pos_y: number; width: number; depth: number; levels: number; bins: number; warehouse_id: string | null;
  /** สีเฉพาะตัว (#RRGGBB) · null = ใช้สีตามโซนสต็อก */
  color?: string | null;
  /** ความสูงแต่ละระดับ (เมตร, ล่าง→บน) · null = เท่ากันหมด (DEFAULT_LEVEL_H) */
  level_heights?: number[] | null;
};
export type WhFloorZone = { id: string; floor_id: string; label: string; kind: WhZoneKind; pos_x: number; pos_y: number; width: number; depth: number };
export type WhZoneKind = "lift" | "door" | "pack" | "aisle" | "other";
export type WhStockZone = { id: string; code: string; name: string; kind: string };

export type WhTrashKind = "site" | "building" | "floor" | "rack" | "zone";
export type WhTrashItem = { kind: WhTrashKind; id: string; label: string; where: string; deleted_at: string };

export type WhLayoutTree = {
  sites: WhSite[];
  buildings: WhBuilding[];
  floors: WhFloor[];
  racks: WhRack[];
  zones: WhFloorZone[];
};
export type WhLayoutResponse = WhLayoutTree & {
  stockZones: WhStockZone[];
  /** สีที่ตั้งเองของแต่ละโซนสต็อก (warehouse_id → #RRGGBB) · ไม่มี = สีเริ่มต้นตามประเภทโซน */
  zoneColors: Record<string, string>;
  trash: WhTrashItem[];
  canEdit: boolean;
  error: string | null;
};

/** ป้ายโซนพื้น */
export const ZONE_KIND_LABEL: Record<WhZoneKind, string> = {
  lift: "ลิฟต์/บันได", door: "ประตูรับ-ส่งของ", pack: "โต๊ะแพ็ก", aisle: "ทางเดิน", other: "โซนอื่น",
};
export const ZONE_KINDS = Object.keys(ZONE_KIND_LABEL) as WhZoneKind[];

/** ขีดจำกัดค่าที่กรอกได้ (ตรงกับ check ในฐานข้อมูล: ระดับ 1-12 · ช่อง 1-20) */
export const LIMITS = { levels: [1, 12], bins: [1, 20], rackSize: [0.5, 30], zoneSize: [0.5, 60], buildingSize: [2, 200], siteSize: [10, 500] } as const;

type Rect = { pos_x: number; pos_y: number; width: number; depth: number };

const EPS = 1e-6;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** ปัดเป็นช่องตาราง (ค่าเริ่ม ครึ่งเมตร) */
export const snap = (v: number, step = 0.5) => Math.round(Math.round(v / step) * step * 1000) / 1000;
/** ระยะปัดที่เลือกได้ (เมตร) */
export const SNAP_STEPS = [0.1, 0.25, 0.5, 1] as const;
const num = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/** สองกรอบทับกันไหม (แค่ขอบชนกัน = ไม่ทับ) */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.pos_x < b.pos_x + b.width - EPS && a.pos_x + a.width > b.pos_x + EPS
    && a.pos_y < b.pos_y + b.depth - EPS && a.pos_y + a.depth > b.pos_y + EPS;
}

/** วางกรอบนี้ได้ไหม: อยู่ในพื้น + ไม่ทับตัวอื่น (ยกเว้นตัวเอง) */
export function canPlace(r: Rect & { id?: string }, others: (Rect & { id?: string })[], areaW: number, areaD: number): boolean {
  if (r.pos_x < -EPS || r.pos_y < -EPS || r.pos_x + r.width > areaW + EPS || r.pos_y + r.depth > areaD + EPS) return false;
  return !others.some((o) => !(r.id && o.id === r.id) && rectsOverlap(r, o));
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

/** คัดลอกผังชั้น (ชั้นวาง + โซนพื้น) ไปชั้นใหม่ — id ใหม่ทั้งหมด · ยังไม่มีของในช่อง */
export function copyFloorLayout(
  racks: WhRack[], zones: WhFloorZone[], newFloorId: string, newId: () => string,
): { racks: WhRack[]; zones: WhFloorZone[] } {
  return {
    racks: racks.map((r) => ({ ...r, id: newId(), floor_id: newFloorId })),
    zones: zones.map((z) => ({ ...z, id: newId(), floor_id: newFloorId })),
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
  };
}
export function cleanFloor(v: Partial<WhFloor>): Omit<WhFloor, "id" | "building_id"> {
  return { name: text(v.name, 12, "1F"), sort: Math.round(num(v.sort, 0)) };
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
  };
}
export function cleanZone(v: Partial<WhFloorZone>): Omit<WhFloorZone, "id" | "floor_id"> {
  const kind = ZONE_KINDS.includes(v.kind as WhZoneKind) ? (v.kind as WhZoneKind) : "other";
  return {
    label: text(v.label, 40, ZONE_KIND_LABEL[kind]),
    kind,
    pos_x: Math.max(0, num(v.pos_x, 0)), pos_y: Math.max(0, num(v.pos_y, 0)),
    width: clamp(num(v.width, 3), LIMITS.zoneSize[0], LIMITS.zoneSize[1]),
    depth: clamp(num(v.depth, 2), LIMITS.zoneSize[0], LIMITS.zoneSize[1]),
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
