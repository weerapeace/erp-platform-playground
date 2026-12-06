/**
 * 📚 ที่เก็บหนังสือ (ชั้นหนังสือ 3D · /book-library/shelves) — ชนิดข้อมูล + ตัวช่วย pure (ใช้ทั้ง API · หน้าจอ · เทสต์)
 *
 * โครง: ห้อง (room) › ตู้หนังสือ (case · มีหลายชั้น) / กล่อง (box · วางพื้นห้อง หรือวางบนชั้นของตู้)
 * เล่มอยู่ที่ไหน = book_library.place_id (+ place_level = ชั้นที่ เมื่ออยู่ในตู้) + place_pos (ลำดับในชั้น/กล่อง)
 * ตาราง: book_places (soft delete is_active) · migration 202701070100_book_places.sql · คู่มือ docs/book-shelves-3d.md
 */

export type BookPlaceKind = "room" | "case" | "box" | "wall" | "door" | "window" | "furniture";
export const PLACE_KINDS: BookPlaceKind[] = ["room", "case", "box", "wall", "door", "window", "furniture"];
/** ที่เก็บหนังสือได้ (ตู้/กล่อง) */
export const isStorage = (k: BookPlaceKind) => k === "case" || k === "box";
/** ส่วนของห้อง (ผนัง/ประตู/หน้าต่าง) — ไม่ชนกับอะไร วางซ้อนกันได้ (ประตูอยู่ในแนวผนัง) */
export const isPart = (k: BookPlaceKind) => k === "wall" || k === "door" || k === "window";
/** ของที่ตั้งบนพื้นแล้วกินที่ (ตู้ กล่อง เฟอร์นิเจอร์) — ชนกันเอง */
export const isSolid = (k: BookPlaceKind) => k === "case" || k === "box" || k === "furniture";

/** แบบเฟอร์นิเจอร์ (ข้อเสนอ 6 · แค่ไว้กะตำแหน่ง ไม่เก็บหนังสือ) */
export type FurnitureStyle = "bed" | "desk" | "table" | "sofa" | "chair" | "cabinet" | "tv" | "other";
export const FURNITURE: Record<FurnitureStyle, { label: string; w: number; d: number; h: number; color: string }> = {
  bed:     { label: "เตียง",     w: 1.6, d: 2.0, h: 0.5,  color: "#B4B2A9" },
  desk:    { label: "โต๊ะทำงาน", w: 1.2, d: 0.6, h: 0.75, color: "#8B6B4A" },
  table:   { label: "โต๊ะ",      w: 0.8, d: 0.8, h: 0.75, color: "#C8B79A" },
  sofa:    { label: "โซฟา",      w: 1.8, d: 0.85, h: 0.85, color: "#85B7EB" },
  chair:   { label: "เก้าอี้",    w: 0.5, d: 0.5, h: 0.9,  color: "#5F5E5A" },
  cabinet: { label: "ตู้เสื้อผ้า", w: 1.2, d: 0.6, h: 2.0,  color: "#F1EFE8" },
  tv:      { label: "ทีวี/ชั้นวางทีวี", w: 1.5, d: 0.4, h: 0.5, color: "#444441" },
  other:   { label: "อื่น ๆ",     w: 0.6, d: 0.6, h: 0.8,  color: "#D3D1C7" },
};
export const FURNITURE_STYLES = Object.keys(FURNITURE) as FurnitureStyle[];
export const furnStyle = (s: unknown): FurnitureStyle => (FURNITURE_STYLES.includes(s as FurnitureStyle) ? (s as FurnitureStyle) : "other");

/** ความสูงขอบล่างหน้าต่างจากพื้น (เมตร) */
export const WINDOW_SILL = 0.9;

export type BookPlace = {
  id: string;
  kind: BookPlaceKind;
  /** แบบเฟอร์นิเจอร์ (kind furniture) */
  style?: string | null;
  name: string;
  parent_id: string | null;
  parent_level: number | null;
  pos_x: number; pos_y: number; rot: number;
  width: number; depth: number; height: number;
  levels: number;
  color: string | null;
  note: string | null;
  sort: number;
  is_active: boolean;
  updated_at?: string;
};

export type ShelfBook = {
  id: string;
  title: string;
  series: string;
  volume: string;
  status: string;
  cover_r2_key: string | null;
  spine_r2_key: string | null;
  place_id: string | null;
  place_level: number | null;
  place_pos: number | null;
};

/** ตำแหน่งเล่ม (ไว้ทำ "ย้อนกลับ") */
export type BookSpot = { id: string; place_id: string | null; place_level: number | null; place_pos: number | null };

export const PLACE_LABEL: Record<BookPlaceKind, string> = { room: "ห้อง", case: "ตู้", box: "กล่อง", wall: "ผนัง", door: "ประตู", window: "หน้าต่าง", furniture: "เฟอร์นิเจอร์" };

/** ค่าเริ่มของของใหม่ (เมตร) */
export const PLACE_DEFAULTS: Record<BookPlaceKind, Pick<BookPlace, "width" | "depth" | "height" | "levels">> = {
  room: { width: 5, depth: 4, height: 2.6, levels: 1 },
  case: { width: 0.8, depth: 0.3, height: 1.8, levels: 5 },
  box:  { width: 0.5, depth: 0.35, height: 0.3, levels: 1 },
  wall: { width: 2, depth: 0.1, height: 2.6, levels: 1 },
  door: { width: 0.8, depth: 0.12, height: 2.0, levels: 1 },
  window: { width: 1.2, depth: 0.12, height: 1.2, levels: 1 },
  furniture: { width: 0.6, depth: 0.6, height: 0.8, levels: 1 },
};

/** แบบตู้/กล่องสำเร็จ (ข้อเสนอ 4) — ขนาดที่ใช้บ่อย · ของเรา (บันทึกเพิ่มเอง) เก็บในค่าตั้งของผู้ใช้ */
export type PlaceTemplate = { name: string; kind: "case" | "box"; width: number; depth: number; height: number; levels: number; color?: string | null; system?: boolean };
export const SYSTEM_TEMPLATES: PlaceTemplate[] = [
  { name: "ตู้มาตรฐาน", kind: "case", width: 0.8, depth: 0.3, height: 1.8, levels: 5, system: true },
  { name: "ตู้เตี้ย", kind: "case", width: 0.8, depth: 0.3, height: 1.0, levels: 3, system: true },
  { name: "ตู้แคบ", kind: "case", width: 0.4, depth: 0.3, height: 1.8, levels: 5, system: true },
  { name: "ตู้กว้าง", kind: "case", width: 1.2, depth: 0.3, height: 2.0, levels: 6, system: true },
  { name: "ชั้นช่องสี่เหลี่ยม 4 ชั้น", kind: "case", width: 0.77, depth: 0.39, height: 1.47, levels: 4, system: true },
  { name: "ชั้นติดผนัง", kind: "case", width: 1.0, depth: 0.25, height: 0.3, levels: 1, system: true },
  { name: "กล่องเล็ก", kind: "box", width: 0.4, depth: 0.3, height: 0.25, levels: 1, system: true },
  { name: "กล่องกลาง", kind: "box", width: 0.5, depth: 0.35, height: 0.3, levels: 1, system: true },
  { name: "กล่องใหญ่", kind: "box", width: 0.6, depth: 0.4, height: 0.4, levels: 1, system: true },
];
export function parseTemplates(raw: unknown): PlaceTemplate[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter((t) => t && typeof t === "object" && (t.kind === "case" || t.kind === "box") && String(t.name ?? "").trim())
    .map((t) => ({ name: String(t.name).trim().slice(0, 60), kind: t.kind, width: num(t.width, 0.8), depth: num(t.depth, 0.3), height: num(t.height, 1.8), levels: Math.max(1, Math.round(num(t.levels, 1))), color: t.color ? String(t.color) : null }))
    .slice(0, 40);
}
export const templateSize = (t: Pick<PlaceTemplate, "width" | "depth" | "height" | "levels" | "kind">) =>
  `${Math.round(t.width * 100)}×${Math.round(t.depth * 100)}×${Math.round(t.height * 100)} ซม.${t.kind === "case" ? ` · ${t.levels} ชั้น` : ""}`;

export const PLACE_COLORS = ["#C8B79A", "#8B6B4A", "#F1EFE8", "#5F5E5A", "#B5D4F4", "#E8C48E"];
export const BOX_COLOR = "#E8C48E";
export const CASE_COLOR = "#C8B79A";

const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** แถวจาก DB → BookPlace (ตัวเลขเป็น number เสมอ) */
export function normPlace(r: Record<string, unknown>): BookPlace {
  const kind = (PLACE_KINDS.includes(String(r.kind) as BookPlaceKind) ? r.kind : "case") as BookPlaceKind;
  return {
    id: String(r.id ?? ""), kind, style: r.style ? String(r.style) : null, name: String(r.name ?? ""),
    parent_id: r.parent_id ? String(r.parent_id) : null,
    parent_level: r.parent_level == null ? null : num(r.parent_level),
    pos_x: num(r.pos_x), pos_y: num(r.pos_y), rot: ((Math.round(num(r.rot)) % 4) + 4) % 4,
    width: num(r.width, PLACE_DEFAULTS[kind].width), depth: num(r.depth, PLACE_DEFAULTS[kind].depth),
    height: num(r.height, PLACE_DEFAULTS[kind].height), levels: Math.max(1, Math.round(num(r.levels, 1))),
    color: r.color ? String(r.color) : null, note: r.note ? String(r.note) : null,
    sort: num(r.sort), is_active: r.is_active !== false,
    updated_at: r.updated_at ? String(r.updated_at) : undefined,
  };
}

/** ค่าที่รับจากหน้าจอ → แถวที่บันทึกได้ (ตัดค่าแปลก ๆ) */
export function cleanPlaceInput(p: Partial<BookPlace>): Partial<BookPlace> {
  const out: Partial<BookPlace> = {};
  if (p.kind && PLACE_KINDS.includes(p.kind)) out.kind = p.kind;
  if (p.style !== undefined) out.style = p.style ? furnStyle(p.style) : null;
  if (p.name != null) out.name = String(p.name).replace(/\s+/g, " ").trim().slice(0, 80);
  if (p.parent_id !== undefined) out.parent_id = p.parent_id ? String(p.parent_id) : null;
  if (p.parent_level !== undefined) out.parent_level = p.parent_level == null ? null : clamp(Math.round(num(p.parent_level)), 0, 30);   // 0 = บนหลังตู้
  if (p.pos_x != null) out.pos_x = Math.round(clamp(num(p.pos_x), -50, 100) * 100) / 100;
  if (p.pos_y != null) out.pos_y = Math.round(clamp(num(p.pos_y), -50, 100) * 100) / 100;
  if (p.rot != null) out.rot = ((Math.round(num(p.rot)) % 4) + 4) % 4;
  if (p.width != null) out.width = Math.round(clamp(num(p.width), 0.1, 50) * 100) / 100;
  if (p.depth != null) out.depth = Math.round(clamp(num(p.depth), 0.1, 50) * 100) / 100;
  if (p.height != null) out.height = Math.round(clamp(num(p.height), 0.1, 6) * 100) / 100;
  if (p.levels != null) out.levels = clamp(Math.round(num(p.levels)), 1, 30);
  if (p.color !== undefined) out.color = p.color && /^#[0-9a-f]{6}$/i.test(String(p.color)) ? String(p.color) : null;
  if (p.note !== undefined) out.note = p.note ? String(p.note).slice(0, 500) : null;
  if (p.sort != null) out.sort = Math.round(num(p.sort));
  return out;
}

/** ขนาดบนพื้นหลังหมุน (rot 1/3 = สลับกว้าง/ลึก) */
export const footprint = (p: Pick<BookPlace, "width" | "depth" | "rot">) => (p.rot % 2 === 1 ? { w: p.depth, d: p.width } : { w: p.width, d: p.depth });

/** เลขเล่มสำหรับเรียง ("12" → 12 · ไม่มีเลข = ท้ายสุด) */
export const volNum = (v: string) => { const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER; };

/** เล่มในชั้น/กล่องเรียงตามลำดับที่จัด (ยังไม่จัด = เรียงตามชุด › เล่มที่) */
export function sortShelf(list: ShelfBook[]): ShelfBook[] {
  return [...list].sort((a, b) => {
    const pa = a.place_pos ?? Number.MAX_SAFE_INTEGER, pb = b.place_pos ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    if (a.series !== b.series) return a.series.localeCompare(b.series, "th");
    return volNum(a.volume) - volNum(b.volume);
  });
}

/** เล่มที่อยู่ในตู้ชั้นนี้ / กล่องนี้ (level null = ทั้งกล่อง) */
export function booksAt(books: ShelfBook[], placeId: string, level: number | null): ShelfBook[] {
  return sortShelf(books.filter((b) => b.place_id === placeId && (level == null || (b.place_level ?? 1) === level)));
}

/** ชื่อชุดในกลุ่มเล่ม (เรียงตามจำนวนมากสุด) → ป้ายบนตู้/ขอบชั้น */
export function seriesOf(list: ShelfBook[]): { name: string; count: number; from: string; to: string }[] {
  const m = new Map<string, ShelfBook[]>();
  for (const b of list) { const k = b.series || b.title; const a = m.get(k) ?? []; a.push(b); m.set(k, a); }
  return [...m.entries()].map(([name, a]) => {
    const vols = a.map((b) => b.volume).filter(Boolean).sort((x, y) => volNum(x) - volNum(y));
    return { name, count: a.length, from: vols[0] ?? "", to: vols[vols.length - 1] ?? "" };
  }).sort((x, y) => y.count - x.count);
}

/** "ดาบพิฆาตอสูร เล่ม 1-12" */
export function seriesLine(s: { name: string; count: number; from: string; to: string }): string {
  if (!s.from) return `${s.name} (${s.count})`;
  return s.from === s.to ? `${s.name} เล่ม ${s.from}` : `${s.name} เล่ม ${s.from}-${s.to}`;
}

/** ที่อยู่ของเล่มเป็นภาษาคน: "ห้องนอน · ตู้ A · ชั้น 2" / "กล่อง B-01 (บนตู้ A ชั้น 5)" · ไม่มี = "" */
export function locationText(book: Pick<ShelfBook, "place_id" | "place_level">, places: BookPlace[]): string {
  if (!book.place_id) return "";
  const byId = new Map(places.map((p) => [p.id, p]));
  const p = byId.get(book.place_id);
  if (!p || !p.is_active) return "";
  return placePath(p, byId, p.kind === "case" ? book.place_level ?? 1 : null);
}

function placePath(p: BookPlace, byId: Map<string, BookPlace>, level: number | null): string {
  const self = `${PLACE_LABEL[p.kind]} ${p.name || "ไม่มีชื่อ"}${level != null ? ` · ชั้น ${level}` : ""}`;
  const on = onText(p, byId);
  const room = roomIdOf(p, byId);
  const r = room ? byId.get(room) : undefined;
  const body = on ? `${self} (${on})` : self;
  return r && r.is_active && r.id !== p.id ? `${PLACE_LABEL.room} ${r.name} · ${body}` : body;
}

/** "บนตู้ A ชั้น 5" · "บนหลังตู้ A" · "บนกล่อง 02" (กองซ้อน = บอกใบที่รองอยู่) · วางพื้น = "" */
function onText(p: BookPlace, byId: Map<string, BookPlace>): string {
  const parent = p.parent_id ? byId.get(p.parent_id) : undefined;
  if (!parent || !parent.is_active || parent.kind === "room") return "";
  if (parent.kind === "case") return p.parent_level === 0 ? `บนหลังตู้ ${parent.name}` : `บนตู้ ${parent.name}${p.parent_level != null ? ` ชั้น ${p.parent_level}` : ""}`;
  return `บน${PLACE_LABEL[parent.kind]} ${parent.name}`;
}

/** ห้องที่ชิ้นนี้อยู่ (ไล่ขึ้นไปตามที่วาง) */
export function roomIdOf(p: BookPlace | undefined, byId: Map<string, BookPlace>): string | null {
  for (let i = 0; p && i < 12; i++) { if (p.kind === "room") return p.id; p = p.parent_id ? byId.get(p.parent_id) : undefined; }
  return null;
}

/** ตู้/กล่องนี้วางอยู่ตรงไหน (ไม่รวมชื่อตัวเอง): "พื้นห้องนอน" / "บนตู้ A ชั้น 5" / "บนหลังตู้ A" / "บนกล่อง 02" */
export function placedAt(p: BookPlace, places: BookPlace[]): string {
  const byId = new Map(places.map((x) => [x.id, x]));
  const parent = p.parent_id ? byId.get(p.parent_id) : undefined;
  if (!parent || !parent.is_active) return "";
  if (parent.kind === "room") return `พื้น${parent.name}`;
  return onText(p, byId);
}

/**
 * ตำแหน่งในห้องของกล่องที่ลากได้ (กองซ้อน · ข้อเสนอรอบ 3): วางพื้น · บนหลังตู้ (parent_level 0) · บนกล่องอื่น (กองซ้อน)
 * กล่องบนกล่อง = วางกึ่งกลางใบที่รอง · บนหลังตู้ = เรียงจากซ้ายตามแนวตู้ · กล่องในช่องชั้นของตู้ ไม่อยู่ในนี้ (วาดในตู้)
 */
export type BoxSpot3 = { x: number; y: number; z: number; w: number; d: number };
export function boxWorld(places: BookPlace[]): Map<string, BoxSpot3> {
  const byId = new Map(places.filter((p) => p.is_active).map((p) => [p.id, p]));
  const out = new Map<string, BoxSpot3>();
  const roofAt = new Map<string, number>();   // ตู้ → ระยะที่ใช้ไปแล้วบนหลังตู้
  const roofBoxes = [...byId.values()].filter((b) => b.kind === "box" && b.parent_level === 0 && byId.get(b.parent_id ?? "")?.kind === "case")
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "th", { numeric: true }));
  const calc = (b: BookPlace, depth = 0): BoxSpot3 | null => {
    if (out.has(b.id)) return out.get(b.id)!;
    if (depth > 10) return null;
    const parent = b.parent_id ? byId.get(b.parent_id) : undefined;
    if (!parent) return null;
    const f = footprint(b);
    let r: BoxSpot3 | null = null;
    if (parent.kind === "room") r = { x: b.pos_x, y: b.pos_y, z: 0, ...f };
    else if (parent.kind === "box") {
      const base = calc(parent, depth + 1);
      if (base) r = { x: r2(base.x + base.w / 2 - f.w / 2), y: r2(base.y + base.d / 2 - f.d / 2), z: r2(base.z + parent.height), ...f };
    } else if (parent.kind === "case" && b.parent_level === 0) {
      const cf = footprint(parent), along = parent.rot % 2 === 0;
      const used = roofAt.get(parent.id) ?? 0;
      const w = along ? f.w : f.w, d = f.d;
      r = along ? { x: r2(parent.pos_x + used), y: r2(parent.pos_y + Math.max(0, (cf.d - d) / 2)), z: parent.height, w, d }
        : { x: r2(parent.pos_x + Math.max(0, (cf.w - w) / 2)), y: r2(parent.pos_y + used), z: parent.height, w, d };
      roofAt.set(parent.id, used + (along ? w : d) + 0.02);
    }
    if (r) out.set(b.id, r);
    return r;
  };
  for (const b of roofBoxes) calc(b);
  for (const b of byId.values()) if (b.kind === "box") calc(b);
  return out;
}
const r2 = (v: number) => Math.round(v * 1000) / 1000;

/** กล่องที่ซ้อนอยู่บนกล่องนี้ (ทั้งกอง ไล่ขึ้นไป) */
export function stackAbove(id: string, places: BookPlace[]): string[] {
  return descendants(id, places.filter((p) => p.is_active && p.kind === "box"));
}

/** ของที่อยู่ข้างใน (ลูก หลาน …) — ใช้ตอนลบห้อง/ตู้ */
export function descendants(id: string, places: BookPlace[]): string[] {
  const out: string[] = []; const q = [id];
  while (q.length) {
    const cur = q.shift()!;
    for (const p of places) if (p.parent_id === cur && !out.includes(p.id) && p.id !== id) { out.push(p.id); q.push(p.id); }
  }
  return out;
}

/** ชื่อถัดไปอัตโนมัติ: ตู้ A, B, C… · กล่อง 01, 02… · ห้อง 1, 2… */
export function nextPlaceName(kind: BookPlaceKind, places: BookPlace[]): string {
  const used = new Set(places.filter((p) => p.kind === kind && p.is_active).map((p) => p.name));
  if (kind === "case") { for (let i = 0; i < 26 * 27; i++) { const n = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)); if (!used.has(n)) return n; } }
  for (let i = 1; i < 1000; i++) { const n = kind === "box" ? String(i).padStart(2, "0") : `${PLACE_LABEL[kind]} ${i}`; if (!used.has(n)) return n; }
  return "";
}

/** หาที่ว่างในห้องสำหรับตู้/กล่องใหม่ (ไล่ชิดผนังหลังก่อน) */
export function freeSpot(room: BookPlace, size: { w: number; d: number }, others: BookPlace[]): { x: number; y: number } {
  const rects = others.filter((o) => o.is_active && o.parent_id === room.id && isSolid(o.kind)).map((o) => ({ x: o.pos_x, y: o.pos_y, ...footprint(o) }));
  const hit = (x: number, y: number) => rects.some((r) => x < r.x + r.w - 1e-6 && x + size.w > r.x + 1e-6 && y < r.y + r.d - 1e-6 && y + size.d > r.y + 1e-6);
  for (let y = 0; y + size.d <= room.depth + 1e-6; y += 0.1) for (let x = 0; x + size.w <= room.width + 1e-6; x += 0.1) {
    const xx = Math.round(x * 100) / 100, yy = Math.round(y * 100) / 100;
    if (!hit(xx, yy)) return { x: xx, y: yy };
  }
  return { x: 0, y: 0 };
}

/** วางที่นี่ได้ไหม (ไม่ล้นห้อง ไม่ทับตัวอื่นในห้องเดียวกัน) */
export function canPlaceAt(p: BookPlace, x: number, y: number, room: BookPlace, all: BookPlace[], ignore: string[] = []): boolean {
  const { w, d } = footprint(p);
  // ผนัง/ประตู/หน้าต่าง: เกินขอบห้องได้นิดหน่อย (วางทับเส้นขอบ) · ไม่ชนกับอะไร
  const m = isPart(p.kind) ? 0.3 : 0;
  if (x < -m - 1e-6 || y < -m - 1e-6 || x + w > room.width + m + 1e-6 || y + d > room.depth + m + 1e-6) return false;
  if (!isSolid(p.kind)) return true;
  return !all.some((o) => {
    if (o.id === p.id || ignore.includes(o.id) || !o.is_active || o.parent_id !== room.id || !isSolid(o.kind)) return false;
    const r = { x: o.pos_x, y: o.pos_y, ...footprint(o) };
    return x < r.x + r.w - 1e-6 && x + w > r.x + 1e-6 && y < r.y + r.d - 1e-6 && y + d > r.y + 1e-6;
  });
}

/** สีสันจากชื่อชุด (เล่มที่ไม่มีรูปสัน/ปก ใน 3D) — ชุดเดียวกันสีเดียวกันเสมอ */
const SPINE_TONES = ["#A32D2D", "#993556", "#993C1D", "#3C3489", "#0F6E56", "#185FA5", "#854F0B", "#72243E", "#5F5E5A", "#3B6D11", "#534AB7", "#0C447C"];
export function seriesTone(name: string): string {
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SPINE_TONES[h % SPINE_TONES.length];
}

/** จับคู่สันที่ AI อ่านได้ (ชื่อ/ชุด/เล่มที่) กับเล่มในชั้น — เล่มที่ตรงกันก่อน · ไม่เจอ = null */
export function matchSpine(d: { title: string; series: string; volume: string }, books: ShelfBook[], taken: Set<string>): ShelfBook | null {
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  const vol = String(d.volume ?? "").replace(/[^\d.]/g, "");
  const name = norm(d.series || d.title);
  const pool = books.filter((b) => !taken.has(b.id));
  const sameVol = pool.filter((b) => vol && String(b.volume).replace(/[^\d.]/g, "") === vol);
  const byName = (b: ShelfBook) => { const s = norm(b.series || b.title); return !!name && !!s && (s.includes(name) || name.includes(s)); };
  return sameVol.find(byName) ?? (sameVol.length === 1 ? sameVol[0] : null) ?? (vol ? null : pool.find(byName) ?? null);
}

/** ระยะห่างรอบตัวตอนลาก (ข้อเสนอ 7): ถึงของชิ้นใกล้สุด/ขอบห้อง ทางซ้าย ขวา หลัง หน้า (เมตร · ปัด 2 ตำแหน่ง) */
export function gapsAround(r: { x: number; y: number; w: number; d: number }, room: BookPlace, others: BookPlace[]): { left: number; right: number; back: number; front: number } {
  let left = r.x, right = room.width - (r.x + r.w), back = r.y, front = room.depth - (r.y + r.d);
  for (const o of others) {
    if (!o.is_active || o.parent_id !== room.id || o.kind === "room") continue;
    const q = { x: o.pos_x, y: o.pos_y, ...footprint(o) };
    const overlapY = q.y < r.y + r.d - 1e-6 && q.y + q.d > r.y + 1e-6;
    const overlapX = q.x < r.x + r.w - 1e-6 && q.x + q.w > r.x + 1e-6;
    if (overlapY && q.x + q.w <= r.x + 1e-6) left = Math.min(left, r.x - (q.x + q.w));
    if (overlapY && q.x >= r.x + r.w - 1e-6) right = Math.min(right, q.x - (r.x + r.w));
    if (overlapX && q.y + q.d <= r.y + 1e-6) back = Math.min(back, r.y - (q.y + q.d));
    if (overlapX && q.y >= r.y + r.d - 1e-6) front = Math.min(front, q.y - (r.y + r.d));
  }
  const r2 = (v: number) => Math.max(0, Math.round(v * 100) / 100);
  return { left: r2(left), right: r2(right), back: r2(back), front: r2(front) };
}

export type AlignMode = "left" | "right" | "back" | "front" | "center-x" | "center-y" | "spread-x" | "spread-y";
export const ALIGN_LABEL: Record<AlignMode, string> = {
  left: "ชิดซ้าย", right: "ชิดขวา", back: "ชิดหลัง", front: "ชิดหน้า", "center-x": "กลางแนวตั้ง", "center-y": "กลางแนวนอน", "spread-x": "เว้นเท่ากัน ซ้าย-ขวา", "spread-y": "เว้นเท่ากัน หน้า-หลัง",
};
/** จัดแนว/เว้นระยะหลายชิ้น (ข้อเสนอ 7) → ตำแหน่งใหม่ของแต่ละชิ้น (ที่ไม่เปลี่ยนไม่คืน) · เว้นเท่ากันต้อง 3 ชิ้นขึ้นไป */
export function alignPlaces(list: BookPlace[], mode: AlignMode): { id: string; pos_x: number; pos_y: number }[] {
  if (list.length < 2) return [];
  const R = list.map((p) => ({ p, x: p.pos_x, y: p.pos_y, ...footprint(p) }));
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const out = new Map<string, { x: number; y: number }>();
  const minX = Math.min(...R.map((r) => r.x)), maxX = Math.max(...R.map((r) => r.x + r.w));
  const minY = Math.min(...R.map((r) => r.y)), maxY = Math.max(...R.map((r) => r.y + r.d));
  for (const r of R) {
    if (mode === "left") out.set(r.p.id, { x: minX, y: r.y });
    if (mode === "right") out.set(r.p.id, { x: maxX - r.w, y: r.y });
    if (mode === "back") out.set(r.p.id, { x: r.x, y: minY });
    if (mode === "front") out.set(r.p.id, { x: r.x, y: maxY - r.d });
    if (mode === "center-x") out.set(r.p.id, { x: (minX + maxX) / 2 - r.w / 2, y: r.y });
    if (mode === "center-y") out.set(r.p.id, { x: r.x, y: (minY + maxY) / 2 - r.d / 2 });
  }
  if ((mode === "spread-x" || mode === "spread-y") && R.length >= 3) {
    const X = mode === "spread-x";
    const s = [...R].sort((a, b) => (X ? a.x - b.x : a.y - b.y));
    const total = s.reduce((t, r) => t + (X ? r.w : r.d), 0);
    const span = X ? maxX - minX : maxY - minY;
    const gap = (span - total) / (s.length - 1);
    let at = X ? minX : minY;
    for (const r of s) { out.set(r.p.id, X ? { x: at, y: r.y } : { x: r.x, y: at }); at += (X ? r.w : r.d) + gap; }
  }
  return [...out.entries()].map(([id, v]) => ({ id, pos_x: r2(v.x), pos_y: r2(v.y) }))
    .filter((v) => { const p = list.find((q) => q.id === v.id)!; return Math.abs(p.pos_x - v.pos_x) > 0.004 || Math.abs(p.pos_y - v.pos_y) > 0.004; });
}

/** ชื่อของชิ้นที่แสดงในจอ: "ตู้ A" · "เตียง" · "ผนัง 1" */
export function placeTitle(p: Pick<BookPlace, "kind" | "name" | "style">): string {
  if (p.kind === "furniture") return p.name || FURNITURE[furnStyle(p.style)].label;
  if (p.kind === "case" || p.kind === "box" || p.kind === "room") return `${PLACE_LABEL[p.kind]} ${p.name}`;
  return p.name || PLACE_LABEL[p.kind];
}
