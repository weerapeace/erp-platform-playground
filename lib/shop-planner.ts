/**
 * 🛋️ แอปจัดร้าน (ทดลองจัดเฟอร์นิเจอร์แต่งร้าน) — กติกาทั้งหมดอยู่ที่นี่ที่เดียว (pure ใช้ได้ทั้งหน้าจอและ API)
 *   เจ้าของสั่ง 2026-12-02: ผัง 2D + 3D ข้อมูลเดียวกัน · ใส่ขนาดจริง (ซม.) · คลังเฟอร์นิเจอร์ร้านกระเป๋า/แฟชั่น
 *   + เช็กลิสต์ของที่ร้านต้องมี + เตือนทางเดินแคบ/ชนกัน/บังประตู + สรุปรายการ/ราคาประมาณ
 *   หน่วยทุกค่าในผัง = เซนติเมตร · ตำแหน่งชิ้น = จุดกึ่งกลาง (x จากผนังซ้าย, y จากผนังบน) มองจากด้านบน
 *   หน้าจอ app/misc/shop-planner · API /api/shop-planner · คู่มือ docs/shop-planner.md
 */

export const SHOP_PLANNER_VIEW = "shop_planner.view";
export const SHOP_PLANNER_EDIT = "shop_planner.edit";

export type Wall = "n" | "s" | "e" | "w";
export const WALL_LABEL: Record<Wall, string> = { n: "ผนังบน", s: "ผนังล่าง (หน้าร้าน)", w: "ผนังซ้าย", e: "ผนังขวา" };

/** ทรงที่ใช้วาดในภาพ 3D (2D วาดเป็นกล่องมองจากบนเหมือนกันหมด) */
export type ItemShape = "box" | "shelf" | "rack" | "table" | "round" | "mannequin" | "panel" | "light" | "column" | "booth" | "plant";

export type CatalogItem = {
  key: string;
  name: string;
  group: CatalogGroup;
  w: number; d: number; h: number;
  /** สูงจากพื้น (ซม.) เช่น ป้าย/ไฟเพดาน — 0 = ตั้งพื้น */
  elev?: number;
  /** ติดเพดาน → ความสูงจากพื้นคำนวณจากความสูงห้อง */
  ceiling?: boolean;
  color: string;
  /** ราคาประมาณต่อชิ้น (บาท) — แก้ได้ต่อชิ้นในผัง */
  price: number;
  shape: ItemShape;
  /** โครงสร้างห้อง (เสา) — ไม่นับในสรุปราคา */
  structural?: boolean;
  hint?: string;
};

export type CatalogGroup = "display" | "hang" | "table" | "cashier" | "fitting" | "decor" | "light" | "storage" | "service" | "structure";
export const CATALOG_GROUPS: { key: CatalogGroup; label: string; icon: string }[] = [
  { key: "display", label: "ชั้นวาง / ผนังโชว์", icon: "layout-board" },
  { key: "hang", label: "ราว / แขวนกระเป๋า", icon: "hanger" },
  { key: "table", label: "โต๊ะโชว์ / แท่นวาง", icon: "table" },
  { key: "cashier", label: "แคชเชียร์", icon: "cash-register" },
  { key: "fitting", label: "ห้องลอง / กระจก / หุ่น", icon: "shirt" },
  { key: "light", label: "ไฟ", icon: "bulb" },
  { key: "decor", label: "ป้าย / ตกแต่ง", icon: "flower" },
  { key: "service", label: "ที่นั่ง / บริการลูกค้า", icon: "armchair" },
  { key: "storage", label: "เก็บของ / ระบบร้าน", icon: "building-warehouse" },
  { key: "structure", label: "โครงสร้างห้อง", icon: "wall" },
];

/** คลังเฟอร์นิเจอร์ร้านมาตรฐาน — ขนาดปกติของร้านกระเป๋า/แฟชั่นในห้าง · ราคา = ประมาณการคร่าว ๆ (งานสั่งทำ/สำเร็จรูปทั่วไป) */
export const SHOP_CATALOG: CatalogItem[] = [
  // ชั้นวาง / ผนังโชว์
  { key: "wall-shelf-120", name: "ชั้นวางผนัง 120", group: "display", w: 120, d: 40, h: 200, color: "#c8b8a2", price: 6500, shape: "shelf", hint: "ชั้นละ ~4 ใบ (กระเป๋ากลาง)" },
  { key: "wall-shelf-90", name: "ชั้นวางผนัง 90", group: "display", w: 90, d: 40, h: 200, color: "#c8b8a2", price: 5200, shape: "shelf" },
  { key: "wall-cube", name: "ช่องโชว์ติดผนัง (คิวบ์ 3×3)", group: "display", w: 120, d: 35, h: 120, elev: 90, color: "#e7dccb", price: 7800, shape: "shelf" },
  { key: "slatwall", name: "แผ่นสแลทวอลล์ + ขอแขวน", group: "display", w: 120, d: 5, h: 240, color: "#ddd6c8", price: 3500, shape: "panel", hint: "ผนังแขวนกระเป๋า ย้ายขอได้" },
  { key: "glass-cabinet", name: "ตู้โชว์กระจก (ของพรีเมียม)", group: "display", w: 80, d: 45, h: 190, color: "#9ec5e8", price: 14000, shape: "box" },
  { key: "gondola", name: "ชั้นกลางร้าน 2 หน้า", group: "display", w: 120, d: 60, h: 140, color: "#bfb3a0", price: 8500, shape: "shelf" },
  { key: "window-display", name: "แท่นโชว์หน้าร้าน (ตู้กระจก)", group: "display", w: 200, d: 60, h: 40, color: "#e4ddd0", price: 9000, shape: "box", hint: "วางชิดกระจกหน้าร้าน" },
  // ราว / แขวน
  { key: "hang-rail", name: "ราวแขวนกระเป๋าตั้งพื้น", group: "hang", w: 120, d: 45, h: 160, color: "#7d7a72", price: 3800, shape: "rack" },
  { key: "hang-tree", name: "เสาแขวนกระเป๋า (กิ่ง)", group: "hang", w: 50, d: 50, h: 170, color: "#7d7a72", price: 2200, shape: "round" },
  { key: "wall-rail", name: "ราวแขวนติดผนัง", group: "hang", w: 120, d: 30, h: 10, elev: 150, color: "#7d7a72", price: 1500, shape: "box" },
  { key: "hang-z", name: "ราวตัว Z มีล้อ", group: "hang", w: 150, d: 60, h: 160, color: "#7d7a72", price: 4200, shape: "rack" },
  // โต๊ะโชว์
  { key: "table-center", name: "โต๊ะโชว์กลางร้าน", group: "table", w: 150, d: 80, h: 90, color: "#b9905f", price: 9000, shape: "table" },
  { key: "table-nesting", name: "โต๊ะโชว์ซ้อนชั้น (3 ระดับ)", group: "table", w: 160, d: 80, h: 100, color: "#b9905f", price: 12000, shape: "box" },
  { key: "plinth-round", name: "แท่นวางกลม", group: "table", w: 60, d: 60, h: 80, color: "#e9e4da", price: 3500, shape: "round" },
  { key: "plinth-square", name: "แท่นวางเหลี่ยม", group: "table", w: 45, d: 45, h: 100, color: "#e9e4da", price: 2800, shape: "box" },
  { key: "table-island", name: "เกาะโชว์ยาว", group: "table", w: 200, d: 90, h: 85, color: "#b9905f", price: 15000, shape: "table" },
  // แคชเชียร์
  { key: "cashier-160", name: "เคาน์เตอร์แคชเชียร์", group: "cashier", w: 160, d: 60, h: 105, color: "#5f5e5a", price: 18000, shape: "box", hint: "ด้านหลังเว้นที่ยืน ≥ 90 ซม." },
  { key: "cashier-l", name: "เคาน์เตอร์แคชเชียร์ตัว L", group: "cashier", w: 200, d: 120, h: 105, color: "#5f5e5a", price: 26000, shape: "box" },
  { key: "wrap-table", name: "โต๊ะห่อของ / แพ็กของ", group: "cashier", w: 120, d: 60, h: 90, color: "#8c8a83", price: 4500, shape: "table" },
  { key: "back-wall", name: "ผนังหลังแคชเชียร์ (โลโก้)", group: "cashier", w: 200, d: 10, h: 240, color: "#2c2c2a", price: 9000, shape: "panel" },
  // ห้องลอง / กระจก / หุ่น
  { key: "fitting-room", name: "ห้องลอง", group: "fitting", w: 100, d: 100, h: 220, color: "#b7b0e6", price: 15000, shape: "booth", hint: "ร้านกระเป๋าไม่จำเป็น — ร้านเสื้อผ้าควรมี" },
  { key: "mirror-stand", name: "กระจกยืน", group: "fitting", w: 60, d: 30, h: 180, color: "#a8cbe9", price: 2500, shape: "panel", hint: "ให้ลูกค้าลองสะพาย" },
  { key: "mirror-wall", name: "กระจกติดผนัง", group: "fitting", w: 80, d: 3, h: 180, elev: 30, color: "#a8cbe9", price: 2000, shape: "panel" },
  { key: "mirror-table", name: "กระจกตั้งโต๊ะ", group: "fitting", w: 30, d: 20, h: 45, elev: 90, color: "#a8cbe9", price: 600, shape: "panel" },
  { key: "mannequin", name: "หุ่นโชว์เต็มตัว", group: "fitting", w: 50, d: 40, h: 180, color: "#d8d4ca", price: 4500, shape: "mannequin" },
  { key: "mannequin-torso", name: "หุ่นครึ่งตัว (ตั้งโต๊ะ)", group: "fitting", w: 40, d: 30, h: 80, elev: 90, color: "#d8d4ca", price: 1800, shape: "mannequin" },
  // ไฟ
  { key: "track-light", name: "รางไฟสปอตไลท์ (4 ดวง)", group: "light", w: 150, d: 8, h: 10, ceiling: true, color: "#fef3c7", price: 3200, shape: "light" },
  { key: "downlight", name: "ดาวน์ไลท์", group: "light", w: 15, d: 15, h: 5, ceiling: true, color: "#fef3c7", price: 450, shape: "light" },
  { key: "pendant", name: "ไฟห้อยตกแต่ง", group: "light", w: 40, d: 40, h: 40, elev: 210, color: "#fde68a", price: 2500, shape: "round" },
  { key: "shelf-led", name: "ไฟ LED ใต้ชั้น (ต่อชั้นวาง 1 ตัว)", group: "light", w: 120, d: 4, h: 2, elev: 200, color: "#fef9c3", price: 900, shape: "light" },
  // ป้าย / ตกแต่ง
  { key: "sign-front", name: "ป้ายชื่อร้านหน้าร้าน", group: "decor", w: 200, d: 10, h: 50, elev: 230, color: "#2c2c2a", price: 15000, shape: "panel" },
  { key: "sign-light", name: "ป้ายไฟโลโก้ในร้าน", group: "decor", w: 80, d: 5, h: 40, elev: 180, color: "#ffffff", price: 6000, shape: "panel" },
  { key: "poster-stand", name: "ป้ายตั้งพื้น / โปสเตอร์ A1", group: "decor", w: 60, d: 40, h: 160, color: "#ece7dd", price: 1500, shape: "panel" },
  { key: "plant", name: "ต้นไม้ประดับ", group: "decor", w: 50, d: 50, h: 150, color: "#6aa84f", price: 1800, shape: "plant" },
  { key: "rug", name: "พรมกลางร้าน", group: "decor", w: 200, d: 140, h: 1, color: "#d9cbb4", price: 3500, shape: "box" },
  // ที่นั่ง / บริการ
  { key: "bench", name: "ม้านั่งรอ / ลองสะพาย", group: "service", w: 120, d: 45, h: 45, color: "#a58b6f", price: 4500, shape: "box" },
  { key: "armchair", name: "เก้าอี้เดี่ยว", group: "service", w: 70, d: 70, h: 80, color: "#a58b6f", price: 5500, shape: "box" },
  { key: "bag-stand", name: "แท่นวางกระเป๋าลูกค้า", group: "service", w: 40, d: 40, h: 50, color: "#cfc7b8", price: 900, shape: "box" },
  // เก็บของ / ระบบร้าน
  { key: "stock-cabinet", name: "ตู้เก็บสต็อก", group: "storage", w: 90, d: 50, h: 200, color: "#444441", price: 7000, shape: "box" },
  { key: "stock-rack", name: "ชั้นเหล็กหลังร้าน", group: "storage", w: 120, d: 50, h: 200, color: "#6b6a65", price: 3500, shape: "shelf" },
  { key: "cctv", name: "กล้องวงจรปิด", group: "storage", w: 12, d: 12, h: 12, ceiling: true, color: "#e5e7eb", price: 2500, shape: "light" },
  { key: "aircon", name: "แอร์ติดผนัง", group: "storage", w: 90, d: 25, h: 30, elev: 220, color: "#f3f4f6", price: 18000, shape: "box" },
  { key: "fire-ext", name: "ถังดับเพลิง", group: "storage", w: 20, d: 20, h: 55, color: "#dc2626", price: 1200, shape: "round" },
  { key: "trash-bin", name: "ถังขยะ", group: "storage", w: 30, d: 30, h: 60, color: "#9ca3af", price: 500, shape: "round" },
  { key: "anti-theft", name: "เสากันขโมยหน้าประตู (คู่)", group: "storage", w: 90, d: 10, h: 150, color: "#d1d5db", price: 25000, shape: "panel" },
  // โครงสร้าง
  { key: "column-sq", name: "เสาเหลี่ยม", group: "structure", w: 40, d: 40, h: 270, color: "#9b9a94", price: 0, shape: "column", structural: true },
  { key: "column-round", name: "เสากลม", group: "structure", w: 40, d: 40, h: 270, color: "#9b9a94", price: 0, shape: "round", structural: true },
  { key: "wall-part", name: "ผนังกั้น / ผนังเบา", group: "structure", w: 200, d: 10, h: 270, color: "#e5e2da", price: 6000, shape: "panel", structural: true },
  { key: "custom-box", name: "กล่องทำเอง (ใส่ขนาดเอง)", group: "structure", w: 100, d: 50, h: 100, color: "#94a3b8", price: 0, shape: "box" },
];

export const CATALOG_BY_KEY: Record<string, CatalogItem> = Object.fromEntries(SHOP_CATALOG.map((c) => [c.key, c]));

// ─── ข้อมูลผัง ─────────────────────────────────────────────────────────────

export type PlanItem = {
  id: string;
  /** key ในคลัง (custom-box = ทำเอง) */
  cat: string;
  name: string;
  w: number; d: number; h: number;
  /** สูงจากพื้น (ซม.) */
  elev: number;
  /** กึ่งกลางชิ้น (ซม.) */
  x: number; y: number;
  /** องศา 0 / 90 / 180 / 270 */
  rot: number;
  color: string;
  price: number;
  note?: string;
  /** ของที่วางบนชั้น/โต๊ะ/ราว (กระเป๋าจริงตามขนาด · รอบ 2) */
  goods?: Good[];
  /** โมเดล 3D ที่อัปเอง (.glb) — ref ไฟล์จากตัวอัปกลาง · ภาพ 3D ย่อ/ขยายให้พอดีกล่อง ก×ล×ส */
  model?: { ref: string; name: string };
};

/** กระเป๋า 1 ใบที่วางบนชั้น — ขนาดสินค้าจริง (ซม.) · x = กึ่งกลางใบ วัดจากขอบในซ้ายของชั้น (มองจากหน้า) */
export type Good = {
  id: string;
  /** id รุ่นสินค้า (parent_skus_v2) · null = ของที่พิมพ์ขนาดเอง */
  pid: string | null;
  code: string;
  name: string;
  /** R2 key รูปปก */
  img: string | null;
  /** ยาว (กว้างเมื่อหันหน้า) · สูง · หนา */
  L: number; H: number; T: number;
  /** front = หันหน้าออก · side = หันข้าง (กินที่เท่าความหนา) */
  face: "front" | "side";
  level: number;
  x: number;
  /** ขนาดเดา/พิมพ์ชั่วคราว (รุ่นนี้ยังไม่มีขนาดในข้อมูลสินค้า) */
  est?: boolean;
};

export type Opening = {
  id: string;
  kind: "door" | "window";
  wall: Wall;
  /** ระยะจากมุมซ้าย/บนของผนังนั้นถึงขอบช่อง (ซม.) */
  offset: number;
  width: number;
  height: number;
  /** ความสูงขอบล่างหน้าต่างจากพื้น (ประตู = 0) */
  sill: number;
};

export type PlanData = {
  room: { w: number; d: number; h: number };
  openings: Opening[];
  items: PlanItem[];
  /** ข้อในเช็กลิสต์ที่ติ๊ก "ร้านนี้ไม่ต้องมี" */
  checklistSkip: string[];
  /** ผนังที่เอาออก (พื้นที่โล่ง เช่น บูธป๊อปอัป) — ไม่วาดผนัง ไม่ดูดชิดผนังนั้น */
  openWalls?: Wall[];
};

export const ROOM_LIMIT = { min: 100, max: 5000, hMin: 200, hMax: 1000 };
export const ITEM_LIMIT = { min: 1, max: 2000 };
export const MAX_ITEMS = 500;
/** ของบนชั้น 1 ชิ้นไม่เกิน */
export const MAX_GOODS = 200;

export function newId(prefix = "i"): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** ผังเริ่มต้นของร้านใหม่ (6×4 ม. สูง 2.7 ม. · ประตูกลางผนังหน้าร้าน) */
export function defaultPlanData(): PlanData {
  return {
    room: { w: 600, d: 400, h: 270 },
    openings: [{ id: "o-door", kind: "door", wall: "s", offset: 255, width: 90, height: 210, sill: 0 }],
    items: [],
    checklistSkip: [],
  };
}

/** สร้างชิ้นใหม่จากคลัง วางที่จุดกึ่งกลางที่ให้มา */
export function itemFromCatalog(key: string, x: number, y: number, roomH = 270): PlanItem {
  const c = CATALOG_BY_KEY[key] ?? CATALOG_BY_KEY["custom-box"];
  return {
    id: newId(), cat: c.key, name: c.name, w: c.w, d: c.d, h: c.h,
    elev: c.ceiling ? Math.max(0, roomH - c.h) : c.elev ?? 0,
    x, y, rot: 0, color: c.color, price: c.price,
  };
}

const num = (v: unknown, min: number, max: number, def: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
};
const str = (v: unknown, max: number, def = ""): string => (typeof v === "string" ? v.slice(0, max) : def);
const HEX = /^#[0-9a-f]{6}$/i;
const WALLS: Wall[] = ["n", "s", "e", "w"];

/** ตรวจ/ทำความสะอาดข้อมูลผังที่ส่งมาจากหน้าเว็บ (API ใช้ก่อนบันทึก) — ค่าเพี้ยนถูกดึงเข้ากรอบ ไม่ทิ้งทั้งผัง */
export function cleanPlanData(raw: unknown): { ok: true; data: PlanData } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "ข้อมูลผังไม่ถูกต้อง" };
  const r = raw as Record<string, unknown>;
  const room0 = (r.room ?? {}) as Record<string, unknown>;
  const room = {
    w: num(room0.w, ROOM_LIMIT.min, ROOM_LIMIT.max, 600),
    d: num(room0.d, ROOM_LIMIT.min, ROOM_LIMIT.max, 400),
    h: num(room0.h, ROOM_LIMIT.hMin, ROOM_LIMIT.hMax, 270),
  };
  const itemsRaw = Array.isArray(r.items) ? r.items : [];
  if (itemsRaw.length > MAX_ITEMS) return { ok: false, error: `ผังหนึ่งวางได้ไม่เกิน ${MAX_ITEMS} ชิ้น` };
  const items: PlanItem[] = itemsRaw.filter((x) => x && typeof x === "object").map((x) => {
    const o = x as Record<string, unknown>;
    const cat = str(o.cat, 60, "custom-box");
    const rot = num(o.rot, 0, 359, 0);
    return {
      id: str(o.id, 40) || newId(),
      cat,
      name: str(o.name, 120).trim() || CATALOG_BY_KEY[cat]?.name || "ชิ้นไม่มีชื่อ",
      w: num(o.w, ITEM_LIMIT.min, ITEM_LIMIT.max, 50),
      d: num(o.d, ITEM_LIMIT.min, ITEM_LIMIT.max, 50),
      h: num(o.h, ITEM_LIMIT.min, ITEM_LIMIT.max, 50),
      elev: num(o.elev, 0, ROOM_LIMIT.hMax, 0),
      x: num(o.x, -1000, ROOM_LIMIT.max + 1000, 0),
      y: num(o.y, -1000, ROOM_LIMIT.max + 1000, 0),
      rot: (Math.round(rot / 90) * 90) % 360,
      color: typeof o.color === "string" && HEX.test(o.color) ? o.color : "#94a3b8",
      price: num(o.price, 0, 10_000_000, 0),
      ...(typeof o.note === "string" && o.note.trim() ? { note: o.note.slice(0, 500) } : {}),
      ...cleanGoodsAndModel(o),
    };
  });
  const openingsRaw = Array.isArray(r.openings) ? r.openings.slice(0, 50) : [];
  const openings: Opening[] = openingsRaw.filter((x) => x && typeof x === "object").map((x) => {
    const o = x as Record<string, unknown>;
    const kind = o.kind === "window" ? "window" : "door";
    const wall = WALLS.includes(o.wall as Wall) ? (o.wall as Wall) : "s";
    return {
      id: str(o.id, 40) || newId("o"),
      kind, wall,
      offset: num(o.offset, 0, ROOM_LIMIT.max, 0),
      width: num(o.width, 30, 1000, kind === "door" ? 90 : 120),
      height: num(o.height, 20, ROOM_LIMIT.hMax, kind === "door" ? 210 : 120),
      sill: kind === "door" ? 0 : num(o.sill, 0, ROOM_LIMIT.hMax, 90),
    };
  });
  const checklistSkip = Array.isArray(r.checklistSkip) ? r.checklistSkip.filter((s): s is string => typeof s === "string").slice(0, 100) : [];
  const openWalls = Array.isArray(r.openWalls) ? WALLS.filter((w) => (r.openWalls as unknown[]).includes(w)) : [];
  return { ok: true, data: { room, openings, items, checklistSkip, ...(openWalls.length ? { openWalls } : {}) } };
}

function cleanGoodsAndModel(o: Record<string, unknown>): Pick<PlanItem, "goods" | "model"> {
  const out: Pick<PlanItem, "goods" | "model"> = {};
  if (Array.isArray(o.goods) && o.goods.length) {
    out.goods = o.goods.slice(0, MAX_GOODS).filter((g) => g && typeof g === "object").map((g0) => {
      const g = g0 as Record<string, unknown>;
      const good: Good = {
        id: str(g.id, 40) || newId("g"),
        pid: typeof g.pid === "string" && g.pid ? g.pid.slice(0, 40) : null,
        code: str(g.code, 60), name: str(g.name, 160),
        img: typeof g.img === "string" && g.img ? g.img.slice(0, 400) : null,
        L: num(g.L, 1, 300, 30), H: num(g.H, 1, 300, 25), T: num(g.T, 1, 300, 12),
        face: g.face === "side" ? "side" : "front",
        level: Math.round(num(g.level, 0, 20, 0)),
        x: num(g.x, -500, ITEM_LIMIT.max + 500, 0),
      };
      if (g.est === true) good.est = true;
      return good;
    });
  }
  const m = o.model as Record<string, unknown> | undefined;
  if (m && typeof m === "object" && typeof m.ref === "string" && m.ref.trim())
    out.model = { ref: m.ref.trim().slice(0, 400), name: str(m.name, 160) || "โมเดล" };
  return out;
}

// ─── เรขาคณิต ─────────────────────────────────────────────────────────────

/** ขนาดที่กินพื้นจริงหลังหมุน (มองจากบน) */
export function footprint(it: Pick<PlanItem, "w" | "d" | "rot">): { w: number; d: number } {
  return it.rot % 180 === 0 ? { w: it.w, d: it.d } : { w: it.d, d: it.w };
}

export type Box = { x1: number; y1: number; x2: number; y2: number };
export function itemBox(it: PlanItem): Box {
  const f = footprint(it);
  return { x1: it.x - f.w / 2, y1: it.y - f.d / 2, x2: it.x + f.w / 2, y2: it.y + f.d / 2 };
}

/** ชิ้นนี้ตั้งพื้น (กีดขวางทางเดิน) ไหม — ของติดเพดาน/ติดผนังสูง/พรม ไม่นับ */
export function isFloorItem(it: PlanItem): boolean {
  return it.elev < 60 && it.h > 3;
}

const overlap1 = (a1: number, a2: number, b1: number, b2: number) => Math.min(a2, b2) - Math.max(a1, b1);

/** ดึงชิ้นให้อยู่ในห้อง + ชิดผนังถ้าห่างไม่ถึง snap ซม. · ปัดตำแหน่งทีละ grid ซม. */
export function placeInRoom(it: PlanItem, room: PlanData["room"], grid = 5, snap = 8): { x: number; y: number } {
  const f = footprint(it);
  const round = (v: number) => (grid > 0 ? Math.round(v / grid) * grid : v);
  let x = round(it.x), y = round(it.y);
  const minX = f.w / 2, maxX = room.w - f.w / 2, minY = f.d / 2, maxY = room.d - f.d / 2;
  if (Math.abs(x - minX) <= snap) x = minX;
  if (Math.abs(x - maxX) <= snap) x = maxX;
  if (Math.abs(y - minY) <= snap) y = minY;
  if (Math.abs(y - maxY) <= snap) y = maxY;
  x = maxX < minX ? room.w / 2 : Math.min(maxX, Math.max(minX, x));
  y = maxY < minY ? room.d / 2 : Math.min(maxY, Math.max(minY, y));
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

/** ระยะจากชิ้นถึงผนังทั้ง 4 ด้าน (ซม.) — โชว์ใต้ชิ้นที่เลือก */
export function wallGaps(it: PlanItem, room: PlanData["room"]): Record<Wall, number> {
  const b = itemBox(it);
  return { w: Math.round(b.x1), e: Math.round(room.w - b.x2), n: Math.round(b.y1), s: Math.round(room.d - b.y2) };
}

/** กรอบช่องประตู/หน้าต่างบนผัง (เส้นบนผนัง) */
export function openingSpan(o: Opening, room: PlanData["room"]): { x1: number; y1: number; x2: number; y2: number } {
  const len = o.wall === "n" || o.wall === "s" ? room.w : room.d;
  const a = Math.min(Math.max(0, o.offset), Math.max(0, len - o.width));
  const b = Math.min(len, a + o.width);
  if (o.wall === "n") return { x1: a, y1: 0, x2: b, y2: 0 };
  if (o.wall === "s") return { x1: a, y1: room.d, x2: b, y2: room.d };
  if (o.wall === "w") return { x1: 0, y1: a, x2: 0, y2: b };
  return { x1: room.w, y1: a, x2: room.w, y2: b };
}

// ─── ตัวเตือน ─────────────────────────────────────────────────────────────

/** ทางเดินขั้นต่ำ (ซม.) — ทางเดินในร้านค้าทั่วไปควร ≥ 90 · รถเข็น/ทางหลัก ≥ 120 */
export const AISLE_MIN = 90;
/** พื้นที่หน้าประตูที่ต้องว่าง (ลึกเข้ามาในร้าน · ซม.) */
export const DOOR_CLEAR = 100;

export type PlanWarning = { kind: "overlap" | "outside" | "aisle" | "door" | "window"; level: "danger" | "warning"; text: string; ids: string[] };

export function planWarnings(p: PlanData): PlanWarning[] {
  const out: PlanWarning[] = [];
  const { room } = p;
  const floor = p.items.filter(isFloorItem);
  for (const it of p.items) {
    const b = itemBox(it);
    if (b.x1 < -0.5 || b.y1 < -0.5 || b.x2 > room.w + 0.5 || b.y2 > room.d + 0.5) out.push({ kind: "outside", level: "danger", text: `${it.name} ล้นออกนอกห้อง`, ids: [it.id] });
    if (it.elev + it.h > room.h + 0.5) out.push({ kind: "outside", level: "warning", text: `${it.name} สูงเกินเพดาน (${Math.round(it.elev + it.h)} / ${room.h} ซม.)`, ids: [it.id] });
  }
  // ชนกัน (ต้องทับกันทั้งบนพื้นและช่วงความสูง)
  for (let i = 0; i < p.items.length; i++) {
    for (let j = i + 1; j < p.items.length; j++) {
      const a = p.items[i], c = p.items[j];
      if (CATALOG_BY_KEY[a.cat]?.key === "rug" || CATALOG_BY_KEY[c.cat]?.key === "rug") continue;
      const A = itemBox(a), C = itemBox(c);
      const ox = overlap1(A.x1, A.x2, C.x1, C.x2), oy = overlap1(A.y1, A.y2, C.y1, C.y2);
      const oz = overlap1(a.elev, a.elev + a.h, c.elev, c.elev + c.h);
      if (ox > 1 && oy > 1 && oz > 1) out.push({ kind: "overlap", level: "danger", text: `${a.name} ชนกับ ${c.name}`, ids: [a.id, c.id] });
    }
  }
  // ทางเดินแคบ: ช่องว่างระหว่างของตั้งพื้นด้วยกัน / ของกับผนัง ที่กว้าง 10–89 ซม. (ต่ำกว่า 10 = ตั้งใจวางชิด)
  const seen = new Set<string>();
  const narrow = (gap: number, label: string, ids: string[]) => {
    if (gap < 10 || gap >= AISLE_MIN) return;
    const key = ids.slice().sort().join("|");
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind: "aisle", level: "warning", text: `ทางเดินแคบ ${Math.round(gap)} ซม. (${label}) — ควร ≥ ${AISLE_MIN}`, ids });
  };
  for (let i = 0; i < floor.length; i++) {
    const A = itemBox(floor[i]);
    for (let j = i + 1; j < floor.length; j++) {
      const C = itemBox(floor[j]);
      const ox = overlap1(A.x1, A.x2, C.x1, C.x2), oy = overlap1(A.y1, A.y2, C.y1, C.y2);
      if (ox > 20) narrow(Math.max(C.y1 - A.y2, A.y1 - C.y2), `${floor[i].name} ↔ ${floor[j].name}`, [floor[i].id, floor[j].id]);
      else if (oy > 20) narrow(Math.max(C.x1 - A.x2, A.x1 - C.x2), `${floor[i].name} ↔ ${floor[j].name}`, [floor[i].id, floor[j].id]);
    }
    const g = { w: A.x1, e: room.w - A.x2, n: A.y1, s: room.d - A.y2 };
    (Object.keys(g) as Wall[]).forEach((wl) => narrow(g[wl], `${floor[i].name} ↔ ${WALL_LABEL[wl]}`, [floor[i].id, `wall-${wl}`]));
  }
  // บังประตู: พื้นที่หน้าประตูลึก DOOR_CLEAR ซม. ต้องไม่มีของตั้งพื้น · หน้าต่าง: ของสูงบังช่องหน้าต่าง
  for (const o of p.openings) {
    const s = openingSpan(o, room);
    const zone: Box = o.wall === "n" ? { x1: s.x1, y1: 0, x2: s.x2, y2: DOOR_CLEAR }
      : o.wall === "s" ? { x1: s.x1, y1: room.d - DOOR_CLEAR, x2: s.x2, y2: room.d }
      : o.wall === "w" ? { x1: 0, y1: s.y1, x2: DOOR_CLEAR, y2: s.y2 }
      : { x1: room.w - DOOR_CLEAR, y1: s.y1, x2: room.w, y2: s.y2 };
    const near = o.kind === "door" ? zone : { ...zone, ...(o.wall === "n" ? { y2: 15 } : o.wall === "s" ? { y1: room.d - 15 } : o.wall === "w" ? { x2: 15 } : { x1: room.w - 15 }) };
    for (const it of o.kind === "door" ? floor : p.items) {
      const b = itemBox(it);
      if (overlap1(b.x1, b.x2, near.x1, near.x2) <= 1 || overlap1(b.y1, b.y2, near.y1, near.y2) <= 1) continue;
      if (o.kind === "door") out.push({ kind: "door", level: "danger", text: `${it.name} บังทางเข้าประตู`, ids: [it.id, o.id] });
      else if (overlap1(it.elev, it.elev + it.h, o.sill, o.sill + o.height) > 5) out.push({ kind: "window", level: "warning", text: `${it.name} บังหน้าต่าง`, ids: [it.id, o.id] });
    }
  }
  return out;
}

// ─── เช็กลิสต์ร้านต้องมี ────────────────────────────────────────────────────

export type ChecklistItem = { key: string; label: string; level: "must" | "should"; cats: string[]; why: string; min?: number };
export const SHOP_CHECKLIST: ChecklistItem[] = [
  { key: "cashier", label: "เคาน์เตอร์แคชเชียร์", level: "must", cats: ["cashier-160", "cashier-l"], why: "จุดชำระเงิน วางเครื่อง POS/ถุง" },
  { key: "display", label: "ชั้นวาง / ผนังโชว์สินค้า", level: "must", cats: ["wall-shelf-120", "wall-shelf-90", "wall-cube", "slatwall", "glass-cabinet", "gondola"], why: "พื้นที่โชว์สินค้าหลัก", min: 2 },
  { key: "table", label: "โต๊ะโชว์ / แท่นวางกลางร้าน", level: "must", cats: ["table-center", "table-nesting", "plinth-round", "plinth-square", "table-island"], why: "โชว์สินค้าใหม่/ขายดี ให้ลูกค้าหยิบจับ" },
  { key: "mirror", label: "กระจกให้ลูกค้าลองสะพาย", level: "must", cats: ["mirror-stand", "mirror-wall", "mirror-table"], why: "ลูกค้าตัดสินใจซื้อกระเป๋าจากการส่องกระจก" },
  { key: "light", label: "ไฟส่องสินค้า", level: "must", cats: ["track-light", "downlight", "shelf-led", "pendant"], why: "สินค้าดูมีราคา สีตรง" },
  { key: "sign", label: "ป้ายชื่อร้าน", level: "must", cats: ["sign-front", "sign-light"], why: "ลูกค้าเห็นจากทางเดินห้าง" },
  { key: "storage", label: "ที่เก็บสต็อก", level: "must", cats: ["stock-cabinet", "stock-rack"], why: "เก็บของสำรอง/ถุง/กล่อง ไม่ให้รกหน้าร้าน" },
  { key: "fire", label: "ถังดับเพลิง", level: "must", cats: ["fire-ext"], why: "ห้าง/กฎหมายอาคารกำหนด" },
  { key: "window", label: "จุดโชว์หน้าร้าน", level: "should", cats: ["window-display", "mannequin", "plinth-round", "plinth-square"], why: "ดึงคนเดินผ่านให้แวะ" },
  { key: "hang", label: "ราว/ที่แขวนกระเป๋า", level: "should", cats: ["hang-rail", "hang-tree", "wall-rail", "hang-z", "slatwall"], why: "โชว์สายสะพายได้ครบ" },
  { key: "mannequin", label: "หุ่นโชว์ (สะพายให้ดูขนาดจริง)", level: "should", cats: ["mannequin", "mannequin-torso"], why: "ลูกค้าเห็นขนาดกระเป๋าเทียบตัวคน" },
  { key: "seat", label: "ที่นั่งรอ", level: "should", cats: ["bench", "armchair"], why: "คนที่มาด้วยนั่งรอ ลูกค้าอยู่ในร้านนานขึ้น" },
  { key: "wrap", label: "โต๊ะห่อ/แพ็กของ", level: "should", cats: ["wrap-table", "cashier-l"], why: "ห่อของขวัญ/ส่งของออนไลน์" },
  { key: "cctv", label: "กล้องวงจรปิด", level: "should", cats: ["cctv"], why: "กันของหาย ดูย้อนหลังได้" },
  { key: "aircon", label: "แอร์ (ถ้าไม่ใช่ห้างที่มีแอร์กลาง)", level: "should", cats: ["aircon"], why: "ร้านริมถนน/ห้องแถวต้องมี" },
  { key: "trash", label: "ถังขยะ", level: "should", cats: ["trash-bin"], why: "หลังเคาน์เตอร์/หลังร้าน" },
  { key: "fitting", label: "ห้องลอง (ร้านเสื้อผ้า)", level: "should", cats: ["fitting-room"], why: "ร้านกระเป๋าล้วนไม่จำเป็น — ติ๊กไม่ต้องมีได้" },
];

export type ChecklistRow = ChecklistItem & { count: number; state: "ok" | "missing" | "skip" | "few" };
export function checklistStatus(p: PlanData): ChecklistRow[] {
  return SHOP_CHECKLIST.map((c) => {
    const count = p.items.filter((it) => c.cats.includes(it.cat)).length;
    const skip = p.checklistSkip.includes(c.key);
    const state: ChecklistRow["state"] = skip ? "skip" : count === 0 ? "missing" : c.min && count < c.min ? "few" : "ok";
    return { ...c, count, state };
  });
}

// ─── สรุปรายการ ────────────────────────────────────────────────────────────

export type SummaryRow = { key: string; name: string; size: string; qty: number; unitPrice: number; total: number; group: string };
const GROUP_LABEL: Record<string, string> = Object.fromEntries(CATALOG_GROUPS.map((g) => [g.key, g.label]));

/** รวมชิ้นชื่อ+ขนาด+ราคาเดียวกันเป็นแถวเดียว · ไม่นับโครงสร้างห้อง (เสา) ที่ราคา 0 */
export function planSummary(p: PlanData): { rows: SummaryRow[]; totalQty: number; totalPrice: number } {
  const map = new Map<string, SummaryRow>();
  for (const it of p.items) {
    const c = CATALOG_BY_KEY[it.cat];
    if (c?.structural && !it.price) continue;
    const size = `${it.w}×${it.d}×${it.h}`;
    const key = `${it.name}|${size}|${it.price}`;
    const row = map.get(key) ?? { key, name: it.name, size, qty: 0, unitPrice: it.price, total: 0, group: GROUP_LABEL[c?.group ?? "structure"] ?? "อื่น ๆ" };
    row.qty += 1;
    row.total = row.qty * row.unitPrice;
    map.set(key, row);
  }
  const order = CATALOG_GROUPS.map((g) => g.label);
  const rows = [...map.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name, "th"));
  return { rows, totalQty: rows.reduce((s, r) => s + r.qty, 0), totalPrice: rows.reduce((s, r) => s + r.total, 0) };
}

/** พื้นที่ห้อง / พื้นที่ที่ของตั้งพื้นกิน (ตร.ม.) */
export function areaStats(p: PlanData): { room: number; used: number; pct: number } {
  const room = (p.room.w * p.room.d) / 10000;
  const used = p.items.filter(isFloorItem).filter((it) => CATALOG_BY_KEY[it.cat]?.key !== "rug").reduce((s, it) => s + (it.w * it.d) / 10000, 0);
  return { room: Math.round(room * 100) / 100, used: Math.round(used * 100) / 100, pct: room ? Math.round((used / room) * 100) : 0 };
}

/** ชื่อผังสำหรับ audit/แจ้งผล */
export function planLabel(p: { name?: unknown }): string {
  return typeof p.name === "string" && p.name.trim() ? p.name.trim() : "ผังไม่มีชื่อ";
}

/** ตรวจชื่อ/โน้ตผัง (สร้าง/แก้) */
export function cleanPlanMeta(raw: Record<string, unknown>, partial: boolean): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const patch: Record<string, unknown> = {};
  if ("name" in raw || !partial) {
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 120) : "";
    if (!name) return { ok: false, error: "ตั้งชื่อผังก่อน" };
    patch.name = name;
  }
  if ("note" in raw) patch.note = typeof raw.note === "string" && raw.note.trim() ? raw.note.trim().slice(0, 1000) : null;
  if ("branch" in raw) patch.branch = typeof raw.branch === "string" && raw.branch.trim() ? raw.branch.trim().slice(0, 120) : null;
  if ("is_active" in raw) patch.is_active = raw.is_active === true;
  return { ok: true, patch };
}

/** หาที่ว่างให้ชิ้นใหม่ (เริ่มจากกลางห้อง วนออกทีละ 20 ซม.) — ไม่มีที่ว่าง = กลางห้อง */
export function freeSpot(p: PlanData, it: PlanItem): { x: number; y: number } {
  const f = footprint(it);
  const others = p.items.filter((o) => o.id !== it.id && overlap1(o.elev, o.elev + o.h, it.elev, it.elev + it.h) > 1).map(itemBox);
  const free = (x: number, y: number) => {
    const b = { x1: x - f.w / 2, y1: y - f.d / 2, x2: x + f.w / 2, y2: y + f.d / 2 };
    if (b.x1 < 0 || b.y1 < 0 || b.x2 > p.room.w || b.y2 > p.room.d) return false;
    return others.every((o) => overlap1(o.x1, o.x2, b.x1, b.x2) <= 1 || overlap1(o.y1, o.y2, b.y1, b.y2) <= 1);
  };
  const cx = Math.round(p.room.w / 2 / 5) * 5, cy = Math.round(p.room.d / 2 / 5) * 5;
  if (free(cx, cy)) return { x: cx, y: cy };
  const maxR = Math.max(p.room.w, p.room.d);
  for (let r = 20; r <= maxR; r += 20) {
    for (let dx = -r; dx <= r; dx += 20) {
      for (const dy of [-r, r]) if (free(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
    }
    for (let dy = -r + 20; dy <= r - 20; dy += 20) {
      for (const dx of [-r, r]) if (free(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
    }
  }
  return { x: cx, y: cy };
}

// ─── วางกระเป๋าบนชั้น (รอบ 2) ───────────────────────────────────────────────

/** ชั้นที่วางของได้ของชิ้นนี้ — y = ความสูงผิววาง (จากพื้นชิ้น) · clear = ที่ว่างเหนือผิว · hang = ราวแขวน (ของห้อยลงจากราว) */
export type ShelfLevel = { index: number; y: number; clear: number; hang?: boolean; label: string };

/** ชิ้นทรงกล่อง/แท่นที่วางของบนผิวได้ */
const SURFACE_KEYS = new Set(["window-display", "plinth-square", "plinth-round", "table-nesting", "cashier-160", "cashier-l", "bench", "bag-stand", "glass-cabinet", "stock-cabinet", "custom-box"]);

/** จำนวนช่องของชั้นวาง (ภาพ 3D วาดแผ่นชั้นตามนี้ — ต้องตรงกัน) */
export function shelfBoardCount(h: number): number {
  return Math.max(2, Math.min(6, Math.round(h / 45)));
}

export function shelfLevels(it: Pick<PlanItem, "cat" | "h">): ShelfLevel[] {
  const shape = CATALOG_BY_KEY[it.cat]?.shape ?? "box";
  if (shape === "shelf") {
    const n = shelfBoardCount(it.h);
    const gap = (it.h - 2.5) / n;
    return Array.from({ length: n + 1 }, (_, i) => {
      const y = Math.round((Math.min(it.h - 1.25, 1.25 + i * gap) + 1.25) * 10) / 10;
      return { index: i, y, clear: i === n ? 40 : Math.round((gap - 2.5) * 10) / 10, label: i === n ? "บนสุด" : `ชั้น ${i + 1}` };
    });
  }
  if (shape === "rack") return [{ index: 0, y: it.h - 4, clear: it.h - 6, hang: true, label: "ราวแขวน" }];
  if (shape === "table" || SURFACE_KEYS.has(it.cat)) return [{ index: 0, y: it.h, clear: 60, label: "บนผิว" }];
  return [];
}

export function canHoldGoods(it: Pick<PlanItem, "cat" | "h">): boolean {
  return shelfLevels(it).length > 0;
}

/** ความกว้าง/ลึกที่ใบนี้กินบนชั้น */
export function goodSpan(g: Pick<Good, "L" | "T" | "face">): { w: number; d: number } {
  return g.face === "side" ? { w: g.T, d: g.L } : { w: g.L, d: g.T };
}

/** ความกว้างที่วางได้จริง (ชั้นวางหักโครงข้าง 2 ด้าน) */
export function shelfInnerWidth(it: Pick<PlanItem, "w" | "cat">): number {
  const shape = CATALOG_BY_KEY[it.cat]?.shape;
  return shape === "shelf" ? Math.max(1, Math.round((it.w - 2 * Math.min(4, it.w / 10)) * 10) / 10) : it.w;
}

/** ปัญหาของใบนี้บนชั้น (ภาษาคน) — ไม่มี = [] */
export function goodProblems(it: PlanItem, g: Good): string[] {
  const lv = shelfLevels(it).find((l) => l.index === g.level);
  if (!lv) return ["ไม่มีชั้นนี้แล้ว"];
  const out: string[] = [];
  const s = goodSpan(g);
  const inner = shelfInnerWidth(it);
  if (g.x - s.w / 2 < -0.5 || g.x + s.w / 2 > inner + 0.5) out.push("ล้นขอบชั้น");
  if (!lv.hang && g.H > lv.clear + 0.5) out.push(`สูงเกินช่อง (${lv.clear} ซม.)`);
  if (lv.hang && g.H > lv.clear) out.push("ยาวจนแตะพื้น");
  if (!lv.hang && s.d > it.d + 0.5) out.push(`ลึกเกินชั้น (${it.d} ซม.)`);
  return out;
}

/** ใบที่ทับกันบนชั้นเดียวกัน (id) */
export function goodsOverlapIds(goods: Good[]): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < goods.length; i++) for (let j = i + 1; j < goods.length; j++) {
    const a = goods[i], b = goods[j];
    if (a.level !== b.level) continue;
    const wa = goodSpan(a).w, wb = goodSpan(b).w;
    if (overlap1(a.x - wa / 2, a.x + wa / 2, b.x - wb / 2, b.x + wb / 2) > 0.5) { ids.add(a.id); ids.add(b.id); }
  }
  return ids;
}

/** จุดว่างจุดแรกจากซ้ายบนชั้นนี้ (กึ่งกลางใบ) · ไม่มีที่ = null */
export function goodSlot(it: PlanItem, goods: Good[], level: number, width: number, gap = 3): number | null {
  const inner = shelfInnerWidth(it);
  const taken = goods.filter((g) => g.level === level).map((g) => { const w = goodSpan(g).w; return [g.x - w / 2, g.x + w / 2] as const; }).sort((a, b) => a[0] - b[0]);
  let cur = gap;
  for (const [a, b] of taken) {
    if (cur + width <= a - gap + 0.01) break;
    cur = Math.max(cur, b + gap);
  }
  return cur + width <= inner - gap + 0.01 ? Math.round((cur + width / 2) * 10) / 10 : null;
}

/** เติมรุ่นนี้ให้เต็มชั้น (ต่อจากที่วางอยู่) — คืนรายการใหม่ + จำนวนที่เพิ่ม */
export function fillLevel(it: PlanItem, goods: Good[], level: number, tpl: Omit<Good, "id" | "x" | "level">, gap = 3): { goods: Good[]; added: number } {
  const out = [...goods];
  let added = 0;
  const w = goodSpan(tpl).w;
  while (out.length < MAX_GOODS) {
    const x = goodSlot(it, out, level, w, gap);
    if (x == null) break;
    out.push({ ...tpl, id: newId("g"), level, x });
    added++;
  }
  return { goods: out, added };
}

/** จัดชั้นนี้ให้ห่างเท่า ๆ กัน (เรียงตามลำดับเดิม ซ้าย→ขวา) */
export function spreadLevel(it: PlanItem, goods: Good[], level: number): Good[] {
  const row = goods.filter((g) => g.level === level).sort((a, b) => a.x - b.x);
  if (!row.length) return goods;
  const inner = shelfInnerWidth(it);
  const used = row.reduce((s, g) => s + goodSpan(g).w, 0);
  const gap = Math.max(0, (inner - used) / (row.length + 1));
  let cur = gap;
  const pos = new Map<string, number>();
  for (const g of row) { const w = goodSpan(g).w; pos.set(g.id, Math.round((cur + w / 2) * 10) / 10); cur += w + gap; }
  return goods.map((g) => (pos.has(g.id) ? { ...g, x: pos.get(g.id)! } : g));
}

/** นับใบต่อชั้น + ที่ใช้ไป */
export function goodsPerLevel(it: PlanItem): { level: ShelfLevel; count: number; used: number; inner: number }[] {
  const inner = shelfInnerWidth(it);
  return shelfLevels(it).map((level) => {
    const row = (it.goods ?? []).filter((g) => g.level === level.index);
    return { level, count: row.length, used: Math.round(row.reduce((s, g) => s + goodSpan(g).w, 0)), inner: Math.round(inner) };
  });
}

/** ขนาดเริ่มต้นเมื่อรุ่นนี้ยังไม่มีขนาด (กระเป๋าถือขนาดกลาง) */
export const DEFAULT_BAG = { L: 30, H: 25, T: 12 };

/** ขนาดจากข้อมูลสินค้า → ของบนชั้น (ไม่มี/ไม่ครบ = ใช้ค่ากลาง + est) */
export function bagSize(p: { size_length_cm?: unknown; size_height_cm?: unknown; size_thickness_cm?: unknown }): { L: number; H: number; T: number; est: boolean } {
  const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : 0; };
  const L = n(p.size_length_cm), H = n(p.size_height_cm), T = n(p.size_thickness_cm);
  if (L && H) return { L, H, T: T || Math.max(3, Math.round(L * 0.35)), est: !T };
  return { ...DEFAULT_BAG, est: true };
}

/** ของบนชั้นทั้งผัง รวมตามรุ่น (ใช้ในแท็บ prompt / สรุป) */
export function goodsSummary(p: PlanData): { code: string; name: string; img: string | null; qty: number; est: boolean }[] {
  const map = new Map<string, { code: string; name: string; img: string | null; qty: number; est: boolean }>();
  for (const it of p.items) for (const g of it.goods ?? []) {
    const key = g.pid ?? `${g.code}|${g.name}`;
    const row = map.get(key) ?? { code: g.code, name: g.name, img: g.img, qty: 0, est: false };
    row.qty++; row.est ||= !!g.est;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty || a.code.localeCompare(b.code));
}

// ─── prompt ให้ AI ───────────────────────────────────────────────────────────

export type PromptOpts = { brand?: string; style?: string };
const DEFAULT_STYLE = "clean modern boutique, warm soft lighting";
const WALL_EN: Record<Wall, string> = { n: "back", s: "front (entrance)", e: "right", w: "left" };

/** ข้อความสั่ง AI ทำภาพ 1 ชั้นวาง — en (ส่งให้ AI) + th (อ่านเข้าใจ) · refs = ลำดับรูปอ้างอิงที่ต้องแนบ */
export function shelfPrompt(it: PlanItem, opts: PromptOpts = {}): { en: string; th: string; refs: { code: string; name: string; img: string | null }[] } {
  const goods = it.goods ?? [];
  const refs: { code: string; name: string; img: string | null }[] = [];
  const refNo = (g: Good) => {
    const key = g.pid ?? `${g.code}|${g.name}`;
    let i = refs.findIndex((r, idx) => refKeys[idx] === key);
    if (i < 0) { refs.push({ code: g.code, name: g.name, img: g.img }); refKeys.push(key); i = refs.length - 1; }
    return i + 1;
  };
  const refKeys: string[] = [];
  const style = opts.style?.trim() || DEFAULT_STYLE;
  const brandEn = opts.brand?.trim() ? ` for the brand ${opts.brand.trim()}` : "";
  const brandTh = opts.brand?.trim() ? ` แบรนด์ ${opts.brand.trim()}` : "";
  const en: string[] = [
    `Photorealistic eye-level photo of a "${it.name}" display fixture in a handbag shop${brandEn}. Style: ${style}.`,
    `The fixture is exactly ${it.w} cm wide, ${it.d} cm deep and ${it.h} cm tall (main color ${it.color}).`,
  ];
  const th: string[] = [
    `ภาพเหมือนจริงระดับสายตา ของ "${it.name}" ในร้านกระเป๋า${brandTh} · สไตล์: ${style}`,
    `ขนาดชั้น กว้าง ${it.w} × ลึก ${it.d} × สูง ${it.h} ซม.`,
  ];
  for (const lv of [...shelfLevels(it)].reverse()) {
    const row = goods.filter((g) => g.level === lv.index).sort((a, b) => a.x - b.x);
    if (!row.length) continue;
    const where = lv.hang ? `Hanging from the rail (${lv.y} cm high)`
      : lv.label === "บนผิว" ? `On the top surface (${lv.y} cm high)`
      : `On shelf level ${lv.index + 1} counted from the bottom (${lv.y} cm above the floor of the fixture)`;
    en.push(`${where}, from left to right: ${row.map((g) => `bag #${refNo(g)} (${g.L}×${g.H}×${g.T} cm, ${g.face === "front" ? "front facing" : "side facing"}, centre ${Math.round(g.x)} cm from the left inner edge)`).join("; ")}.`);
    th.push(`${lv.label} (สูง ${lv.y} ซม.) ซ้าย→ขวา: ${row.map((g) => `#${refNo(g)} ${g.code || g.name} (${g.L}×${g.H}×${g.T} ซม. ${g.face === "front" ? "หันหน้า" : "หันข้าง"} · กลางใบห่างขอบซ้าย ${Math.round(g.x)} ซม.)`).join(" · ")}`);
  }
  if (!goods.length) { en.push("The shelves are empty."); th.push("ยังไม่ได้วางกระเป๋า"); }
  en.push(`Usable inner width is ${Math.round(shelfInnerWidth(it))} cm. Keep every bag at its true real-world size relative to the fixture — do not enlarge or shrink bags, do not add extra bags or props.`);
  if (refs.length) en.push(`Use the attached reference photos for the exact look of each bag: ${refs.map((r, i) => `image ${i + 1} = bag #${i + 1} (${r.code || r.name})`).join(", ")}. Keep color, logo and shape identical to the references.`);
  th.push("ให้ขนาดกระเป๋าตรงตามจริงเทียบกับชั้น ห้ามขยาย/ย่อ ห้ามเพิ่มของ · แนบรูปอ้างอิงตามลำดับเลข #");
  return { en: en.join("\n"), th: th.join("\n"), refs };
}

/** ข้อความสั่ง AI ทำภาพทั้งร้าน (มุมกว้างจากหน้าประตู) */
export function roomPrompt(p: PlanData, opts: PromptOpts = {}): string {
  const style = opts.style?.trim() || DEFAULT_STYLE;
  const brandEn = opts.brand?.trim() ? ` for the brand ${opts.brand.trim()}` : "";
  const lines = [
    `Photorealistic wide-angle interior photo of a handbag shop${brandEn}, seen from the entrance. Style: ${style}.`,
    `Room: ${p.room.w} cm wide, ${p.room.d} cm deep, ceiling ${p.room.h} cm. The entrance is the front wall.`,
  ];
  for (const o of p.openings) lines.push(`${o.kind === "door" ? "Door" : "Window"} on the ${WALL_EN[o.wall]} wall, ${o.width} cm wide, starting ${o.offset} cm from the corner.`);
  const items = p.items.filter((it) => !CATALOG_BY_KEY[it.cat]?.ceiling).map((it) =>
    `- ${it.name}: ${it.w}×${it.d}×${it.h} cm, centre ${Math.round(it.x)} cm from the left wall and ${Math.round(it.y)} cm from the back wall${it.rot ? `, rotated ${it.rot}°` : ""}${it.goods?.length ? `, holding ${it.goods.length} bags` : ""}`);
  if (items.length) lines.push("Furniture (keep these real sizes and positions):", ...items);
  lines.push("Keep proportions true to the measurements. No people, no text.");
  return lines.join("\n");
}
