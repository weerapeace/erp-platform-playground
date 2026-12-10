/**
 * คลังวัตถุของผังคลัง 3D (/inventory/layout) — 3 โหมด (คลังวัตถุ / ประตู·หน้าต่าง / ไฟ) แบ่งหมวด · ค้นหาไทย+อังกฤษ
 * (เจ้าของเลือก 2026-12-10 "คลังวัตถุแบบใหม่ รอบ 2 · แบบ AB")
 *
 * ที่เดียวที่บอกว่า "ของชิ้นไหนอยู่หมวดไหน ชื่ออังกฤษอะไร" — แผง (library-panel.tsx) แค่วาดตามนี้
 * เพิ่มชนิดวัตถุใหม่ใน ITEM_DEF แล้วต้องใส่ ITEM_CAT + ITEM_EN ด้วย (TS บังคับ — ไม่งั้นของหายจากแผง)
 */
import { ITEM_DEF, ITEM_KINDS, PART_KIND_LABEL, PART_STYLES, type WhItemKind, type WhPartKind } from "@/lib/warehouse-layout";

export type LibMode = "obj" | "open" | "light";
export const LIB_MODES: LibMode[] = ["obj", "open", "light"];
export const isLibMode = (v: unknown): v is LibMode => v === "obj" || v === "open" || v === "light";

/** สิ่งที่เกิดเมื่อแตะช่อง: หยิบวัตถุ / หยิบโครงอาคาร / เปลี่ยนแบบผนังที่จะวาด */
export type LibAct =
  | { t: "item"; kind: WhItemKind }
  | { t: "part"; kind: WhPartKind; style?: string }
  | { t: "wallStyle"; style: string };
/** id = เหมือน holdKey ของแผง (item:<kind> · part:<kind>[:<style>]) → เทียบ "กำลังถืออยู่" ได้ตรง ๆ · แบบผนัง = wstyle:<style> */
export type LibEntry = { id: string; mode: LibMode; cat: string; th: string; en: string; act: LibAct; icon?: string; glyph?: string; color?: string };
export type LibCat = { key: string; mode: LibMode; th: string; en: string; icon: string };

export const LIB_CATS: LibCat[] = [
  { key: "shelf", mode: "obj", th: "ชั้นวาง", en: "Shelving", icon: "layout-list" },
  { key: "cabinet", mode: "obj", th: "ตู้", en: "Cabinets", icon: "archive" },
  { key: "desk", mode: "obj", th: "โต๊ะ", en: "Desks", icon: "table" },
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
  bookcase: "shelf", mobile_shelf: "shelf", wall_shelf: "shelf", pegboard: "shelf", wall_pegboard: "shelf", hanger: "shelf", wall_hanger: "shelf",
  cabinet: "cabinet", glass_cabinet: "cabinet", locker: "cabinet", wall_cabinet: "cabinet",
  pc_desk: "desk", worktable: "desk",
  chair: "chair",
  label_printer: "print",
  whiteboard: "av",
  extinguisher: "safety", wall_extinguisher: "safety", nogo_sign: "safety",
  cart: "whgear", pallet: "whgear", box_stack: "whgear", scale: "whgear", trash_bin: "whgear", railing: "whgear", stanchion: "whgear",
  lamp_tube: "ceiling", lamp_panel: "ceiling", lamp_highbay: "ceiling", lamp_strip: "ceiling", lamp_pendant: "ceiling", lamp_downlight: "ceiling", lamp_spot: "ceiling",
};

/** ชื่ออังกฤษของวัตถุ (ชื่อไทยอยู่ ITEM_DEF.label) */
export const ITEM_EN: Record<WhItemKind, string> = {
  cabinet: "Hinged cabinet", glass_cabinet: "Glass-door steel cabinet", bookcase: "Open bookcase", locker: "Locker", pegboard: "Pegboard stand",
  pc_desk: "Computer desk", worktable: "Work table", mobile_shelf: "Mobile shelving on rails", pallet: "Pallet", box_stack: "Box / crate stack",
  cart: "Trolley", trash_bin: "Trash bin", scale: "Scale", label_printer: "Label printer", chair: "Chair", extinguisher: "Fire extinguisher",
  hanger: "Fabric roll / garment rail", railing: "Steel railing", nogo_sign: "No-entry sign", stanchion: "Rope stanchion",
  wall_pegboard: "Wall pegboard", wall_shelf: "Wall shelf", wall_cabinet: "Wall cabinet", whiteboard: "Whiteboard / notice board",
  wall_hanger: "Wall-mounted rail", wall_extinguisher: "Wall extinguisher",
  lamp_tube: "LED tube light", lamp_panel: "LED panel", lamp_highbay: "High-bay lamp", lamp_strip: "LED strip / track light",
  lamp_pendant: "Pendant lamp", lamp_downlight: "Downlight", lamp_spot: "Spotlight",
};

/** ชื่ออังกฤษของแบบประตู/หน้าต่าง/ผนัง (key = "<ชนิด>:<แบบ>") */
export const PART_STYLE_EN: Record<string, string> = {
  "door:hinged": "Hinged door", "door:roller": "Roller shutter", "door:glass": "Glass door", "door:steel_hinged": "Steel door", "door:steel_sliding": "Steel sliding door",
  "window:sliding": "Sliding window", "window:awning": "Awning window", "window:strip": "Strip window", "window:louver": "Louvre window", "window:picture": "Picture window",
  "wall:solid": "Solid wall", "wall:glass": "Full glass wall", "wall:half_glass": "Glass top, solid bottom",
};
export const PART_KIND_EN: Record<WhPartKind, string> = { wall: "Wall", column: "Column", door: "Door", window: "Window", stairs: "Stairs", gap: "Opening" };

/** ชื่อวัตถุตามภาษา (ใช้กับ t ของหน้า) */
export const itemName = (kind: WhItemKind, t: (th: string, en: string) => string) => t(ITEM_DEF[kind]?.label ?? kind, ITEM_EN[kind] ?? ITEM_DEF[kind]?.label ?? kind);

/** ทุกช่องในคลัง เรียงตามหมวด */
export function libraryEntries(): LibEntry[] {
  const out: LibEntry[] = [];
  for (const k of ITEM_KINDS) {
    const d = ITEM_DEF[k];
    out.push({ id: `item:${k}`, mode: d.light ? "light" : "obj", cat: ITEM_CAT[k], th: d.label, en: ITEM_EN[k], act: { t: "item", kind: k }, icon: d.icon, color: d.color });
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
    const hay = norm(`${e.th} ${e.en} ${catName.get(e.cat) ?? ""}`);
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
