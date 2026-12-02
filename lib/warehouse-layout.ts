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
export type WhRack = { id: string; floor_id: string; code: string; pos_x: number; pos_y: number; width: number; depth: number; levels: number; bins: number; warehouse_id: string | null };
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
export const snap = (v: number, step = 0.5) => Math.round(v / step) * step;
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
export function cleanRack(v: Partial<WhRack>): Omit<WhRack, "id" | "floor_id"> {
  return {
    code: text(v.code, 16, "R-01"),
    pos_x: Math.max(0, num(v.pos_x, 0)), pos_y: Math.max(0, num(v.pos_y, 0)),
    width: clamp(num(v.width, 3), LIMITS.rackSize[0], LIMITS.rackSize[1]),
    depth: clamp(num(v.depth, 1), LIMITS.rackSize[0], LIMITS.rackSize[1]),
    levels: Math.round(clamp(num(v.levels, 4), LIMITS.levels[0], LIMITS.levels[1])),
    bins: Math.round(clamp(num(v.bins, 3), LIMITS.bins[0], LIMITS.bins[1])),
    warehouse_id: typeof v.warehouse_id === "string" && v.warehouse_id ? v.warehouse_id : null,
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

/** จำนวนช่องทั้งหมดของชั้น/ตึก (ไว้โชว์สรุป) */
export const rackBinCount = (r: Pick<WhRack, "levels" | "bins">) => r.levels * r.bins;
