/**
 * 📚 ที่เก็บหนังสือ (ชั้นหนังสือ 3D · /book-library/shelves) — ชนิดข้อมูล + ตัวช่วย pure (ใช้ทั้ง API · หน้าจอ · เทสต์)
 *
 * โครง: ห้อง (room) › ตู้หนังสือ (case · มีหลายชั้น) / กล่อง (box · วางพื้นห้อง หรือวางบนชั้นของตู้)
 * เล่มอยู่ที่ไหน = book_library.place_id (+ place_level = ชั้นที่ เมื่ออยู่ในตู้) + place_pos (ลำดับในชั้น/กล่อง)
 * ตาราง: book_places (soft delete is_active) · migration 202701070100_book_places.sql · คู่มือ docs/book-shelves-3d.md
 */

export type BookPlaceKind = "room" | "case" | "box";

export type BookPlace = {
  id: string;
  kind: BookPlaceKind;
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

export const PLACE_LABEL: Record<BookPlaceKind, string> = { room: "ห้อง", case: "ตู้", box: "กล่อง" };

/** ค่าเริ่มของของใหม่ (เมตร) */
export const PLACE_DEFAULTS: Record<BookPlaceKind, Pick<BookPlace, "width" | "depth" | "height" | "levels">> = {
  room: { width: 5, depth: 4, height: 2.6, levels: 1 },
  case: { width: 0.8, depth: 0.3, height: 1.8, levels: 5 },
  box:  { width: 0.5, depth: 0.35, height: 0.3, levels: 1 },
};

export const PLACE_COLORS = ["#C8B79A", "#8B6B4A", "#F1EFE8", "#5F5E5A", "#B5D4F4", "#E8C48E"];
export const BOX_COLOR = "#E8C48E";
export const CASE_COLOR = "#C8B79A";

const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** แถวจาก DB → BookPlace (ตัวเลขเป็น number เสมอ) */
export function normPlace(r: Record<string, unknown>): BookPlace {
  const kind = (["room", "case", "box"].includes(String(r.kind)) ? r.kind : "case") as BookPlaceKind;
  return {
    id: String(r.id ?? ""), kind, name: String(r.name ?? ""),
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
  if (p.kind && ["room", "case", "box"].includes(p.kind)) out.kind = p.kind;
  if (p.name != null) out.name = String(p.name).replace(/\s+/g, " ").trim().slice(0, 80);
  if (p.parent_id !== undefined) out.parent_id = p.parent_id ? String(p.parent_id) : null;
  if (p.parent_level !== undefined) out.parent_level = p.parent_level == null ? null : clamp(Math.round(num(p.parent_level)), 1, 30);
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
  const parent = p.parent_id ? byId.get(p.parent_id) : undefined;
  if (!parent || !parent.is_active) return self;
  if (parent.kind === "room") return `${PLACE_LABEL.room} ${parent.name} · ${self}`;
  // กล่องบนชั้นของตู้: "ห้อง X · กล่อง 01 (บนตู้ A ชั้น 5)"
  const grand = parent.parent_id ? byId.get(parent.parent_id) : undefined;
  const on = `${self} (บน${PLACE_LABEL[parent.kind]} ${parent.name}${p.parent_level != null ? ` ชั้น ${p.parent_level}` : ""})`;
  return grand?.is_active && grand.kind === "room" ? `${PLACE_LABEL.room} ${grand.name} · ${on}` : on;
}

/** ตู้/กล่องนี้วางอยู่ตรงไหน (ไม่รวมชื่อตัวเอง): "พื้นห้องนอน" / "บนตู้ A ชั้น 5" */
export function placedAt(p: BookPlace, places: BookPlace[]): string {
  const parent = p.parent_id ? places.find((x) => x.id === p.parent_id && x.is_active) : undefined;
  if (!parent) return "";
  if (parent.kind === "room") return `พื้น${parent.name}`;
  return `บน${PLACE_LABEL[parent.kind]} ${parent.name}${p.parent_level != null ? ` ชั้น ${p.parent_level}` : ""}`;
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
  for (let i = 1; i < 1000; i++) { const n = kind === "box" ? String(i).padStart(2, "0") : `ห้อง ${i}`; if (!used.has(n)) return n; }
  return "";
}

/** หาที่ว่างในห้องสำหรับตู้/กล่องใหม่ (ไล่ชิดผนังหลังก่อน) */
export function freeSpot(room: BookPlace, size: { w: number; d: number }, others: BookPlace[]): { x: number; y: number } {
  const rects = others.filter((o) => o.is_active && o.parent_id === room.id && o.kind !== "room").map((o) => ({ x: o.pos_x, y: o.pos_y, ...footprint(o) }));
  const hit = (x: number, y: number) => rects.some((r) => x < r.x + r.w - 1e-6 && x + size.w > r.x + 1e-6 && y < r.y + r.d - 1e-6 && y + size.d > r.y + 1e-6);
  for (let y = 0; y + size.d <= room.depth + 1e-6; y += 0.1) for (let x = 0; x + size.w <= room.width + 1e-6; x += 0.1) {
    const xx = Math.round(x * 100) / 100, yy = Math.round(y * 100) / 100;
    if (!hit(xx, yy)) return { x: xx, y: yy };
  }
  return { x: 0, y: 0 };
}

/** วางที่นี่ได้ไหม (ไม่ล้นห้อง ไม่ทับตัวอื่นในห้องเดียวกัน) */
export function canPlaceAt(p: BookPlace, x: number, y: number, room: BookPlace, all: BookPlace[]): boolean {
  const { w, d } = footprint(p);
  if (x < -1e-6 || y < -1e-6 || x + w > room.width + 1e-6 || y + d > room.depth + 1e-6) return false;
  return !all.some((o) => {
    if (o.id === p.id || !o.is_active || o.parent_id !== room.id || o.kind === "room") return false;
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
