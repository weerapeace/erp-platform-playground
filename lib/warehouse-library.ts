/**
 * คลังวัตถุของผังคลัง 3D (/inventory/layout) — 3 โหมด (คลังวัตถุ / ประตู·หน้าต่าง / ไฟ) แบ่งหมวด · ค้นหาไทย+อังกฤษ
 * (เจ้าของเลือก 2026-12-10 "คลังวัตถุแบบใหม่ รอบ 2 · แบบ AB")
 *
 * ที่เดียวที่บอกว่า "ของชิ้นไหนอยู่หมวดไหน ชื่ออังกฤษอะไร" — แผง (library-panel.tsx) แค่วาดตามนี้
 * เพิ่มชนิดวัตถุใหม่ใน ITEM_DEF แล้วต้องใส่ ITEM_CAT + ITEM_EN ด้วย (TS บังคับ — ไม่งั้นของหายจากแผง)
 */
import { ITEM_DEF, ITEM_KINDS, PART_KIND_LABEL, PART_STYLES, groupBBox, itemColor, type GroupPiece, type GroupSpec, type ItemOver, type WhFloorItem, type WhItemKind, type WhPartKind } from "@/lib/warehouse-layout";
import { WH_CATALOG, WH_CAT_BY_KEY, MOUNT_KIND, CEIL_H, type WhCatItem } from "@/lib/warehouse-catalog";
import { WH_PRESETS } from "@/lib/warehouse-presets";
import { homeCatalog } from "@/lib/shop-home";
import { SHOP_CATALOG, CATALOG_BY_KEY, type CatalogItem, type LibModel, type PlanData } from "@/lib/shop-planner";

export type LibMode = "obj" | "open" | "light";
export const LIB_MODES: LibMode[] = ["obj", "open", "light"];
export const isLibMode = (v: unknown): v is LibMode => v === "obj" || v === "open" || v === "light";

/** สิ่งที่เกิดเมื่อแตะช่อง: หยิบวัตถุ / หยิบโครงอาคาร / เปลี่ยนแบบผนังที่จะวาด */
export type LibAct =
  | { t: "item"; kind: WhItemKind; over?: ItemOver }
  | { t: "part"; kind: WhPartKind; style?: string }
  | { t: "wallStyle"; style: string }
  /** แผนร้านทั้งชุด (โหลดผังตอนกด แล้วถือทั้งกลุ่ม) */
  | { t: "plan"; id: string }
  /** ชุดสำเร็จรูป (รอบ 5) → ถือทั้งกลุ่ม */
  | { t: "preset"; key: string };
/** id = เหมือน holdKey ของแผง (item:<kind> · part:<kind>[:<style>]) → เทียบ "กำลังถืออยู่" ได้ตรง ๆ · แบบผนัง = wstyle:<style> */
export type LibEntry = { id: string; mode: LibMode; cat: string; th: string; en: string; act: LibAct; icon?: string; glyph?: string; color?: string;
  /** ราคาประมาณต่อชิ้น (บาท · จากคลังแอปจัดร้าน) — โชว์เฉพาะคนที่มีสิทธิ์แอปจัดร้าน */ price?: number;
  /** คำค้นเพิ่ม */ kw?: string;
  /** โมเดลจากคลังโมเดล 3D (หมวด "โมเดลของฉัน") — ใช้โชว์รูปตัวอย่างแทนไอคอน */ model?: { id: string; model_ref: string; thumb_ref: string | null } };
export type LibCat = { key: string; mode: LibMode; th: string; en: string; icon: string };

export const LIB_CATS: LibCat[] = [
  { key: "shelf", mode: "obj", th: "ชั้นวาง", en: "Shelving", icon: "layout-list" },
  { key: "cabinet", mode: "obj", th: "ตู้", en: "Cabinets", icon: "archive" },
  { key: "desk", mode: "obj", th: "โต๊ะ", en: "Desks", icon: "table" },
  { key: "machine", mode: "obj", th: "เครื่องจักร", en: "Machines", icon: "needle-thread" },
  { key: "chair", mode: "obj", th: "เก้าอี้", en: "Chairs", icon: "armchair" },
  { key: "it", mode: "obj", th: "คอมพิวเตอร์·ไอที", en: "Computers · IT", icon: "device-desktop" },
  { key: "print", mode: "obj", th: "เครื่องพิมพ์·เอกสาร", en: "Printers · paper", icon: "printer" },
  { key: "av", mode: "obj", th: "จอ·ทีวี·ภาพเสียง", en: "Screens · AV", icon: "device-tv" },
  { key: "safety", mode: "obj", th: "กล้อง·ความปลอดภัย", en: "Cameras · safety", icon: "shield-check" },
  { key: "whgear", mode: "obj", th: "อุปกรณ์คลัง", en: "Warehouse gear", icon: "forklift" },
  { key: "desktop", mode: "obj", th: "ของบนโต๊ะ", en: "On the desk", icon: "phone" },
  { key: "break", mode: "obj", th: "ห้องพัก", en: "Break room", icon: "coffee" },
  { key: "utility", mode: "obj", th: "ห้องน้ำ·งานระบบ", en: "Restroom · utilities", icon: "droplet" },
  { key: "decor", mode: "obj", th: "ตกแต่ง", en: "Decor", icon: "plant" },
  { key: "shop", mode: "obj", th: "ร้าน·ป๊อปอัป", en: "Shop · pop-up", icon: "building-store" },
  { key: "mymodel", mode: "obj", th: "โมเดลของฉัน", en: "My models", icon: "box" },
  { key: "shopplan", mode: "obj", th: "แผนร้านทั้งชุด", en: "Whole shop plans", icon: "layout-board" },
  { key: "preset", mode: "obj", th: "ชุดสำเร็จรูป", en: "Ready-made sets", icon: "stack-2" },
  { key: "door", mode: "open", th: "ประตู", en: "Doors", icon: "door" },
  { key: "window", mode: "open", th: "หน้าต่าง", en: "Windows", icon: "columns" },
  { key: "wallsp", mode: "open", th: "ผนังพิเศษ", en: "Special walls", icon: "wall" },
  { key: "struct", mode: "open", th: "บันได·โครง", en: "Stairs · structure", icon: "stack-3" },
  { key: "ceiling", mode: "light", th: "ไฟเพดาน", en: "Ceiling lights", icon: "bulb" },
  { key: "wallspot", mode: "light", th: "ไฟผนัง·เฉพาะจุด", en: "Wall · task lights", icon: "bulb" },
  { key: "emergency", mode: "light", th: "ไฟฉุกเฉิน", en: "Emergency lights", icon: "alert-triangle" },
  { key: "outdoor", mode: "light", th: "ไฟนอกอาคาร", en: "Outdoor lights", icon: "building" },
];

/** หมวดของวัตถุแต่ละชนิด (ไฟทุกดวง = โหมดไฟ) */
export const ITEM_CAT: Record<WhItemKind, string> = {
  bookcase: "shelf", mobile_shelf: "shelf", wall_shelf: "shelf", pegboard: "shelf", wall_pegboard: "shelf", hanger: "shelf", wall_hanger: "shelf", hook_rack: "shelf",
  cabinet: "cabinet", glass_cabinet: "cabinet", locker: "cabinet", wall_cabinet: "cabinet",
  pc_desk: "desk", worktable: "desk",
  chair: "chair",
  label_printer: "print",
  whiteboard: "av",
  extinguisher: "safety", wall_extinguisher: "safety", nogo_sign: "safety",
  cart: "whgear", pallet: "whgear", box_stack: "whgear", parts_bin: "whgear", louver_panel: "whgear", wall_louver: "whgear", scale: "whgear", trash_bin: "whgear", railing: "whgear", railing_glass: "whgear", railing_wood: "whgear", stanchion: "whgear",
  lamp_tube: "ceiling", lamp_panel: "ceiling", lamp_highbay: "ceiling", lamp_strip: "ceiling", lamp_rail: "ceiling", lamp_pendant: "ceiling", lamp_downlight: "ceiling", lamp_spot: "ceiling",
  lamp_wall: "wallspot", lamp_under: "wallspot", lamp_task: "wallspot", lamp_emergency: "emergency", lamp_exit: "emergency", lamp_pole: "outdoor", lamp_flood: "outdoor", lamp_bollard: "outdoor",
  shop: "shop", model: "mymodel",
  obj: "", obj_table: "", obj_desk: "", obj_wall: "", obj_ceil: "",   // หมวดตามรายการในคลังเฟอร์นิเจอร์
};

/** ชื่ออังกฤษของวัตถุ (ชื่อไทยอยู่ ITEM_DEF.label) */
export const ITEM_EN: Record<WhItemKind, string> = {
  cabinet: "Hinged cabinet", glass_cabinet: "Glass-door steel cabinet", bookcase: "Open bookcase", locker: "Locker", pegboard: "Pegboard stand",
  pc_desk: "Computer desk", worktable: "Work table", mobile_shelf: "Mobile shelving on rails", pallet: "Pallet", box_stack: "Box / crate stack",
  cart: "Trolley", trash_bin: "Trash bin", scale: "Scale", label_printer: "Label printer", chair: "Chair", extinguisher: "Fire extinguisher",
  hanger: "Fabric roll / garment rail", railing: "Steel railing", nogo_sign: "No-entry sign", stanchion: "Rope stanchion", railing_glass: "Glass railing", railing_wood: "Wooden railing",
  wall_pegboard: "Wall pegboard", wall_shelf: "Wall shelf", wall_cabinet: "Wall cabinet", whiteboard: "Whiteboard / notice board",
  wall_hanger: "Wall-mounted rail", wall_extinguisher: "Wall extinguisher",
  lamp_tube: "LED tube light", lamp_panel: "LED panel", lamp_highbay: "High-bay lamp", lamp_strip: "LED strip / track light", lamp_rail: "Hanging light rail",
  lamp_pendant: "Pendant lamp", lamp_downlight: "Downlight", lamp_spot: "Spotlight",
  lamp_wall: "Wall lamp", lamp_under: "Under-shelf light", lamp_task: "Task / QC lamp", lamp_emergency: "Emergency light", lamp_exit: "Lit exit sign", lamp_pole: "Yard pole light", lamp_flood: "Floodlight", lamp_bollard: "Path bollard light",
  shop: "Shop fixture", model: "3D model",
  obj: "Object", obj_table: "Table / low unit", obj_desk: "Desk item", obj_wall: "Wall item", obj_ceil: "Ceiling item",
  hook_rack: "Multi-tier hook rack (belt rack)",
  parts_bin: "Stackable parts bins", louver_panel: "Louvered bin panel (floor stand)", wall_louver: "Wall louvered bin panel",
};

/* ── คลังกลางร่วมกับแอปจัดร้าน (ข้อเสนอ 8 · 2026-12-10) ──
 * ของร้านมาจาก SHOP_CATALOG (lib/shop-planner) ตัวเดียวกับแอปจัดร้าน → เพิ่มของที่นั่น = ขึ้นในคลัง 3D เอง
 * ตัวที่คลัง 3D มีอยู่แล้ว (ไฟจริง · ถังดับเพลิง · ถังขยะ) ไม่โชว์ซ้ำ — ใช้ชนิดของคลัง 3D แทน (SHOP_DUP) · โครงสร้างห้องใช้ผนัง/เสาของคลัง 3D */
export const SHOP_DUP: Record<string, WhItemKind> = {
  "track-light": "lamp_strip", downlight: "lamp_downlight", spotlight: "lamp_spot", pendant: "lamp_pendant", "fire-ext": "extinguisher", "trash-bin": "trash_bin",
};
export const shopInLibrary = (c: CatalogItem) => c.group !== "structure" && !SHOP_DUP[c.key];
/** ชื่ออังกฤษของของร้าน (ไทยอยู่ SHOP_CATALOG.name) · ไม่มี = ใช้ชื่อไทย */
export const SHOP_EN: Record<string, string> = {
  ...Object.fromEntries(homeCatalog.map((c) => [c.key, c.en])),   // ของแต่งบ้าน: ชื่ออังกฤษอยู่ใน lib/shop-home แล้ว (เพิ่มชิ้นที่นั่น = มาเอง)
  "wall-shelf-120": "Wall shelf 120", "wall-shelf-90": "Wall shelf 90", "wall-cube": "Wall cube display 3×3", slatwall: "Slatwall + hooks",
  "glass-cabinet": "Glass display cabinet", gondola: "Double-sided gondola", "window-display": "Window display plinth",
  "hang-rail": "Floor hanging rail", "hang-tree": "Bag display tree", "wall-rail": "Wall hanging rail", "hang-z": "Z-rail on wheels",
  "table-center": "Centre display table", "table-nesting": "Nesting tables (3 tiers)", "plinth-round": "Round plinth", "plinth-square": "Square plinth", "table-island": "Long display island",
  "cashier-160": "Cashier counter", "cashier-l": "L-shaped cashier counter", "wrap-table": "Wrapping / packing table", "back-wall": "Logo back wall",
  "fitting-room": "Fitting room", "mirror-stand": "Standing mirror", "mirror-wall": "Wall mirror", "mirror-table": "Table mirror", mannequin: "Full mannequin", "mannequin-torso": "Torso mannequin",
  "shelf-led": "Under-shelf LED", "sign-front": "Shopfront sign", "sign-light": "Light-box logo", "sign-hang": "Hanging ceiling sign", "sign-shelf": "Shelf header sign",
  "sign-table": "Table sign (A5)", "poster-stand": "Poster stand A1", plant: "Decor plant", rug: "Centre rug",
  bench: "Bench", armchair: "Armchair", "bag-stand": "Customer bag stand",
  "stock-cabinet": "Stock cabinet", "stock-rack": "Back-room steel rack", cctv: "CCTV camera", aircon: "Wall air-conditioner", "anti-theft": "Anti-theft gates (pair)",
};
const CEIL_M = 2.8;
/** ของร้าน → ค่าที่ใช้วางในคลัง 3D (ซม. → ม. · ติดเพดาน = ชิดเพดาน 2.8 ม.) */
export function shopOver(c: CatalogItem): ItemOver {
  const h = c.h / 100;
  const elev = c.ceiling ? Math.max(0, CEIL_M - h) : (c.elev ?? 0) / 100;
  return { ref: c.key, w: Math.max(0.05, c.w / 100), d: Math.max(0.02, c.d / 100), h: Math.max(0.01, h), elev: Math.min(3, elev), color: c.color.toUpperCase() };
}

/** ชื่ออังกฤษของแบบประตู/หน้าต่าง/ผนัง (key = "<ชนิด>:<แบบ>") */
export const PART_STYLE_EN: Record<string, string> = {
  "door:hinged": "Hinged door", "door:roller": "Roller shutter", "door:glass": "Glass door", "door:steel_hinged": "Steel door", "door:steel_sliding": "Steel sliding door",
  "window:sliding": "Sliding window", "window:awning": "Awning window", "window:strip": "Strip window", "window:louver": "Louvre window", "window:picture": "Picture window",
  "wall:solid": "Solid wall", "wall:glass": "Full glass wall", "wall:half_glass": "Glass top, solid bottom",
  "door:double": "Double door", "door:sliding": "Sliding door", "door:fire": "Fire exit door", "door:open": "Open doorway (no leaf)",
  "window:fixed": "Fixed window",
  "wall:smart": "Glass top, smart board bottom", "wall:half": "Half-height wall (1.1 m)", "wall:fence": "Fence / mesh",
  "stairs:straight": "Straight stairs", "stairs:landing": "U-turn stairs (landing)", "stairs:ramp": "Ramp", "stairs:lift": "Freight lift",
};
export const PART_KIND_EN: Record<WhPartKind, string> = { wall: "Wall", column: "Column", door: "Door", window: "Window", stairs: "Stairs", gap: "Opening" };

/** ชื่อวัตถุตามภาษา (ใช้กับ t ของหน้า) */
export const itemName = (kind: WhItemKind, t: (th: string, en: string) => string) => t(ITEM_DEF[kind]?.label ?? kind, ITEM_EN[kind] ?? ITEM_DEF[kind]?.label ?? kind);

/** ชื่อชิ้นที่วางแล้ว (หัวแผงแก้) — ของร้าน = ชื่อในคลังแอปจัดร้าน · โมเดล = ชื่อที่ตั้งตอนอัปโหลด */
/** ของในคลังเฟอร์นิเจอร์ → ช่องในคลัง (ขนาด/สี/ความสูงติดตั้ง/จำนวนชั้นเริ่ม ไปกับของที่ถือ) */
export function catOver(c: WhCatItem): ItemOver {
  return { ref: c.key, w: c.w, d: c.d, h: c.h, color: c.color.toUpperCase(),
    elev: c.mount === "wall" ? c.elev ?? 1.2 : c.mount === "ceiling" ? Math.max(1, Math.round((CEIL_H - c.h) * 1000) / 1000) : undefined,
    levels: c.lv ? c.lv[2] : undefined, ...(c.seat === undefined ? {} : { seat: c.seat ? "back" as const : "none" as const }) };
}
export const catEntry = (c: WhCatItem): LibEntry => ({ id: `item:${MOUNT_KIND[c.mount]}:${c.key}`, mode: "obj", cat: c.cat, th: c.th, en: c.en, kw: c.kw,
  act: { t: "item", kind: MOUNT_KIND[c.mount], over: catOver(c) }, icon: LIB_CATS.find((x) => x.key === c.cat)?.icon ?? ITEM_DEF[MOUNT_KIND[c.mount]].icon, color: c.color });
export function itemDisplayName(it: { kind: WhItemKind; ref?: string | null; label?: string }, t: (th: string, en: string) => string): string {
  if (ITEM_DEF[it.kind]?.ref) { const c = it.ref ? WH_CAT_BY_KEY[it.ref] : null; return c ? t(c.th, c.en) : itemName(it.kind, t); }
  if (it.kind === "shop") { const c = it.ref ? CATALOG_BY_KEY[it.ref] : null; return c ? t(c.name, SHOP_EN[c.key] ?? c.name) : itemName("shop", t); }
  if (it.kind === "model") return it.label || itemName("model", t);
  return itemName(it.kind, t);
}
/** โมเดลในคลังโมเดลของแอปจัดร้าน → ช่องในหมวด "โมเดลของฉัน" (ref = ไฟล์โมเดล · วางแล้วไม่ผูกกับแถวในคลัง ลบจากคลังภายหลังก็ไม่พัง) */
/** โมเดลในคลังโมเดล 3D กลาง (/api/models3d) → ช่องในหมวด "โมเดลของฉัน" · ราคา = เฉพาะคนมีสิทธิ์ (API ตัดให้แล้ว) */
export function modelEntry(m: Pick<LibModel, "name" | "model_ref" | "w" | "d" | "h"> & { color?: string | null; price?: number; name_en?: string | null; id?: string; thumb_ref?: string | null }): LibEntry {
  const over: ItemOver = { ref: m.model_ref, w: Math.max(0.05, Number(m.w) / 100), d: Math.max(0.02, Number(m.d) / 100), h: Math.max(0.05, Math.min(6, Number(m.h) / 100)), color: m.color ? m.color.toUpperCase() : null, label: m.name.slice(0, 40) };
  return { id: `item:model:${m.model_ref}`, mode: "obj", cat: "mymodel", th: m.name, en: m.name_en || m.name, act: { t: "item", kind: "model", over }, icon: "box", color: m.color ?? "#E7E5E4", price: Number(m.price) || 0,
    ...(m.id ? { model: { id: m.id, model_ref: m.model_ref, thumb_ref: m.thumb_ref ?? null } } : {}) };
}

/** ผังร้าน 1 ผัง (รายการ) → ช่องในหมวด "แผนร้านทั้งชุด" */
export function planEntry(p: { id: string; name: string; item_count?: number; total_price?: number }): LibEntry {
  return { id: `plan:${p.id}`, mode: "obj", cat: "shopplan", th: p.name, en: p.name, act: { t: "plan", id: p.id }, icon: "building-store", color: "#F5E6D3", price: Number(p.total_price) || 0 };
}
/** ผังร้านเต็ม (แอปจัดร้าน · ซม. · จุดกลางชิ้น · องศา) → กลุ่มวัตถุคลัง 3D (ม. · มุมซ้ายบน · ×90°)
 *  ของร้าน = kind shop (ref = รหัสคลัง) · โมเดลอัปเอง = kind model · ไฟ/ถังดับเพลิง/ถังขยะ = ชิ้นจริงของคลัง 3D (คิดวัตต์/แสงได้)
 *  ไม่เอาผนัง/ประตูของห้องร้านมา (ผังคลังมีผนังของตัวเอง) */
export function planToGroup(plan: { id: string; name: string; data: Pick<PlanData, "items"> | null }): GroupSpec | null {
  const items = (plan.data?.items ?? []).filter((it) => it.w > 0 && it.d > 0).slice(0, 300);
  if (!items.length) return null;
  const raw: GroupPiece[] = items.map((it) => {
    const q = ((Math.round((Number(it.rot) || 0) / 90) % 4) + 4) % 4, odd = q % 2 === 1;
    const fw = Math.max(0.1, (odd ? it.d : it.w) / 100), fd = Math.max(0.1, (odd ? it.w : it.d) / 100);
    const dup = SHOP_DUP[it.cat] as WhItemKind | undefined;
    const kind: WhItemKind = it.model?.ref ? "model" : dup ?? "shop";
    const cat = CATALOG_BY_KEY[it.cat];
    const label = kind === "model" ? (it.model?.name || it.name) : kind === "shop" && cat && cat.name === it.name ? "" : it.name;
    const col = /^#[0-9a-f]{6}$/i.test(it.color ?? "") ? it.color.toUpperCase() : null;
    return { kind, label: (label ?? "").slice(0, 40), pos_x: it.x / 100 - fw / 2, pos_y: it.y / 100 - fd / 2, width: fw, depth: fd,
      height: Math.max(0.05, Math.min(6, it.h / 100)), elev: Math.max(0, Math.min(6, (Number(it.elev) || 0) / 100)), rot: q, color: col, levels: 1, bins: 1,
      ref: kind === "model" ? it.model!.ref : kind === "shop" ? it.cat.slice(0, 120) : null };
  });
  const bb = groupBBox(raw);
  const pieces = raw.map((p) => ({ ...p, pos_x: Math.round((p.pos_x - bb.x) * 1000) / 1000, pos_y: Math.round((p.pos_y - bb.y) * 1000) / 1000 }));
  return { label: `แผนร้าน: ${plan.name}`.slice(0, 60), src: `shop_plan:${plan.id}`, pieces, w: bb.w, d: bb.d, h: Math.max(...pieces.map((p) => p.elev + p.height)) };
}
/** ส่งกลับ (รอบ 5 · ข้อเสนอ 10): วัตถุที่เลือกในคลัง → ข้อมูลผังร้านใหม่ของแอปจัดร้าน (ซม. · จุดกลางชิ้น · องศา)
 *  ของร้าน = รหัสคลังเดิม · ไฟ/ถังดับเพลิง/ถังขยะ = รหัสคู่ในคลังร้าน · โมเดล = กล่องทำเอง + โมเดลเดิม · ที่เหลือ = กล่องทำเอง (ชื่อ/ขนาด/สีตามคลัง)
 *  ห้อง = กรอบรวม + ขอบ 50 ซม. · เปิดผนังทั้ง 4 ด้าน (โซนในโกดัง ไม่ใช่ห้องปิด) · ราคา = ราคาที่ใส่ไว้ > ราคาคลัง (priceOf) */
export function itemsToShopPlan(items: Pick<WhFloorItem, "kind" | "label" | "ref" | "pos_x" | "pos_y" | "width" | "depth" | "height" | "elev" | "rot" | "color">[],
  t: (th: string, en: string) => string, priceOf: (it: Pick<WhFloorItem, "kind" | "ref">) => number = () => 0): PlanData | null {
  const list = items.filter((x) => x.width > 0 && x.depth > 0).slice(0, 500);
  if (!list.length) return null;
  const bb = groupBBox(list), M = 0.5;
  const back: Record<string, string> = Object.fromEntries(Object.entries(SHOP_DUP).map(([k, v]) => [v, k]));
  const cm = (v: number) => Math.round(v * 100);
  const top = Math.max(...list.map((x) => (Number(x.elev) || 0) + x.height));
  return {
    room: { w: Math.min(5000, Math.max(100, cm(bb.w + 2 * M))), d: Math.min(5000, Math.max(100, cm(bb.d + 2 * M))), h: Math.min(1000, Math.max(270, cm(top) + 30)) },
    openings: [], checklistSkip: [], openWalls: ["n", "s", "e", "w"],
    items: list.map((x, i) => {
      const q = ((Number(x.rot) || 0) % 4 + 4) % 4, odd = q % 2 === 1;
      const cat = x.kind === "shop" && x.ref && CATALOG_BY_KEY[x.ref] ? x.ref : back[x.kind] ?? "custom-box";
      const name = (x.label || itemDisplayName(x, t)).slice(0, 120);
      return {
        id: `wh${i}`, cat, name,
        w: Math.max(1, cm(odd ? x.depth : x.width)), d: Math.max(1, cm(odd ? x.width : x.depth)), h: Math.max(1, cm(x.height)), elev: Math.max(0, cm(Number(x.elev) || 0)),
        x: cm(x.pos_x - bb.x + M + x.width / 2), y: cm(x.pos_y - bb.y + M + x.depth / 2), rot: q * 90,
        color: itemColor(x), price: Math.max(0, Math.round(priceOf(x))),
        ...(x.kind === "model" && x.ref ? { model: { ref: x.ref, name: name.slice(0, 80) } } : {}),
      };
    }),
  };
}
/** id ผังร้านจาก grp_src ("shop_plan:<id>") */
export const shopPlanIdOf = (src: string | null | undefined) => (src && src.startsWith("shop_plan:") ? src.slice(10) : null);

/** ทุกช่องในคลัง เรียงตามหมวด */
export function libraryEntries(extra: LibEntry[] = []): LibEntry[] {
  const out: LibEntry[] = [];
  for (const k of ITEM_KINDS) {
    const d = ITEM_DEF[k];
    if (d.catalog || d.ref) continue;   // ของร้าน/โมเดล/คลังเฟอร์นิเจอร์ = ทีละรายการข้างล่าง
    out.push({ id: `item:${k}`, mode: d.light ? "light" : "obj", cat: ITEM_CAT[k], th: d.label, en: ITEM_EN[k], act: { t: "item", kind: k }, icon: d.icon, color: d.color });
  }
  for (const p of WH_PRESETS) out.push({ id: `preset:${p.key}`, mode: "obj", cat: "preset", th: p.th, en: p.en, kw: p.kw, act: { t: "preset", key: p.key }, icon: p.icon, color: p.color });
  for (const c of WH_CATALOG) out.push(catEntry(c));
  for (const c of SHOP_CATALOG) {
    if (!shopInLibrary(c)) continue;
    out.push({ id: `item:shop:${c.key}`, mode: "obj", cat: "shop", th: c.name, en: SHOP_EN[c.key] ?? c.name, act: { t: "item", kind: "shop", over: shopOver(c) }, icon: "building-store", color: c.color, price: c.price });
  }
  for (const kind of ["door", "window"] as const) {
    for (const st of PART_STYLES[kind]) {
      out.push({ id: `part:${kind}:${st.key}`, mode: "open", cat: kind, th: kind === "door" ? (st.label.startsWith("ประตู") ? st.label : `ประตู${st.label}`) : `หน้าต่าง${st.label}`,
        en: PART_STYLE_EN[`${kind}:${st.key}`] ?? st.label, act: { t: "part", kind, style: st.key }, glyph: `${kind}:${st.key}` });
    }
  }
  for (const st of PART_STYLES.wall) {
    out.push({ id: `wstyle:${st.key}`, mode: "open", cat: "wallsp", th: `ผนัง${st.label}`, en: PART_STYLE_EN[`wall:${st.key}`] ?? st.label, act: { t: "wallStyle", style: st.key }, glyph: `wall:${st.key}` });
  }
  for (const k of ["wall", "column", "stairs"] as const) {
    out.push({ id: `part:${k}`, mode: "open", cat: "struct", th: PART_KIND_LABEL[k], en: PART_KIND_EN[k], act: { t: "part", kind: k }, glyph: k });
  }
  // บันไดแบบอื่น (รอบ 4) · แบบแรก = "บันได" ด้านบน
  for (const st of PART_STYLES.stairs.slice(1)) {
    out.push({ id: `part:stairs:${st.key}`, mode: "open", cat: "struct", th: st.label, en: PART_STYLE_EN[`stairs:${st.key}`] ?? st.label, act: { t: "part", kind: "stairs", style: st.key }, glyph: `stairs:${st.key}` });
  }
  out.push(...extra);
  const order = new Map(LIB_CATS.map((c, i) => [c.key, i]));
  return out.sort((a, b) => (order.get(a.cat) ?? 99) - (order.get(b.cat) ?? 99));
}

/** หมวดของโหมด ที่มีของอย่างน้อย 1 ชิ้น (หมวดที่ยังไม่มีของ = ซ่อน) */
export function libraryCats(mode: LibMode, entries: LibEntry[]): LibCat[] {
  const used = new Set(entries.filter((e) => e.mode === mode).map((e) => e.cat));
  return LIB_CATS.filter((c) => c.mode === mode && used.has(c.key));
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** ค้นหาไทย+อังกฤษ (ชื่อชิ้น + ชื่อหมวด) · ทุกคำต้องเจอ · ว่าง = ทุกชิ้น */
export function searchLibrary(entries: LibEntry[], q: string): LibEntry[] {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return entries;
  const catName = new Map(LIB_CATS.map((c) => [c.key, `${c.th} ${c.en}`]));
  return entries.filter((e) => {
    const hay = norm(`${e.th} ${e.en} ${e.kw ?? ""} ${catName.get(e.cat) ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

/** จำ "ใช้ล่าสุด" (ล่าสุดก่อน · ไม่ซ้ำ · เก็บ max ชิ้น) */
export function pushLibRecent(list: string[], id: string, max = 8): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}
/** ติดดาว/เอาดาวออก */
export function toggleLibFav(list: string[], id: string, max = 40): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-max);
}
export const parseIdList = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 60) : null);
