/**
 * พนักงานประจำที่ในผังคลัง 3D (2026-12-30 · เจ้าของเลือกแบบ B + ข้อเสนอ 1-5) — pure
 *   ใครนั่งไหน เก็บในชิ้นนั้นเอง (bin_cfg.who = id พนักงาน) → ย้าย/หมุนเครื่อง คนตามไปด้วย · ย้อนกลับ/เวอร์ชันผัง/ถังขยะ ใช้ของเดิมทั้งหมด
 *   1 คน = 1 ที่: วางใหม่ = ย้ายมา · เจอซ้ำ (กู้ชิ้นเก่ากลับมา) = นับที่แรก
 *   หน้าตา: หัวหน้าเลือกให้ → ตัว 3D ที่เจ้าตัวแต่งไว้ → สุ่มตามเพศ (คนเดิมได้ตัวเดิมเสมอ) · คู่มือ docs/warehouse-layout-3d.md
 */
import { WH_CAT_BY_KEY, catSeatable, isObjKind, type PersonClip } from "@/lib/warehouse-catalog";
import { cleanWho, itemBaseSize, type WhFloorItem } from "@/lib/warehouse-layout";
import { FLOW_LOOKS, type FlowLook } from "@/lib/warehouse-flow-station";

/** ตัวละครชายที่ขยับได้ (ไฟล์ public/flow-people/<ตัว>-<ท่า>.glb) */
export const MAN_LOOKS = ["hood", "shirt", "tee", "clean"] as const;
export type PersonLook = FlowLook | (typeof MAN_LOOKS)[number];
/** ลำดับนี้ = ลำดับช่องในแถบรูป public/flow-people/people-faces.webp */
export const PEOPLE_LOOKS: readonly PersonLook[] = [...FLOW_LOOKS, ...MAN_LOOKS];
export const LOOK_NAME: Record<PersonLook, [string, string]> = {
  soft: ["คาร์ดิแกน", "Cardigan"], jean: ["เสื้อขาวยีนส์", "White top & jeans"], office: ["สูทดำ", "Black suit"], cafe: ["กระโปรงลายตาราง", "Plaid skirt"],
  camp: ["เสื้อลายขวาง", "Striped tee"], cool: ["ชุดเทา", "Grey set"], hood: ["เสื้อฮู้ด", "Hoodie"], shirt: ["เสื้อเชิ้ต", "Shirt"], tee: ["เสื้อยืดเขียว", "Green tee"], clean: ["เสื้อยืดอ่อน", "Light tee"],
};
export const isPersonLook = (v: unknown): v is PersonLook => (PEOPLE_LOOKS as readonly unknown[]).includes(v);
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export type LookPool = "f" | "m" | null;
const poolOf = (g: LookPool): readonly PersonLook[] => (g === "f" ? FLOW_LOOKS : g === "m" ? MAN_LOOKS : PEOPLE_LOOKS);
/** สุ่มตามเพศแบบคงที่ (ไม่ระบุเพศ = สุ่มจากทุกตัว) */
export const autoLook = (id: string, g: LookPool): PersonLook => { const p = poolOf(g); return p[hash(id) % p.length]; };
/** สุ่มใหม่: ได้ตัวอื่นที่ไม่ใช่ตัวเดิมเสมอ (r = 0..1) */
export function rerollLook(cur: PersonLook, g: LookPool, r: number): PersonLook { const p = poolOf(g).filter((x) => x !== cur); return p[Math.min(p.length - 1, Math.floor(r * p.length))]; }

/** own = รหัสรูปรอบตัวของตัวละครที่เจ้าตัวแต่งไว้ · picked = หัวหน้าเลือกหน้าตาให้ */
export type WhPerson = { id: string; name: string; nickname: string | null; code: string | null; department_id: string | null; look: PersonLook; picked: boolean; own: string | null };
export type WhPeopleResponse = { people: WhPerson[]; departments: { id: string; name: string; name_en: string | null }[]; canEdit: boolean; error?: string };
export const personLabel = (p: Pick<WhPerson, "name" | "nickname">) => p.nickname?.trim() || p.name;

// ── ที่นั่ง/ที่ยืนของแต่ละชิ้น ──
/** โต๊ะนั่งทำงาน (วาดเก้าอี้ให้เมื่อมีคน) · โต๊ะอื่น = ยืนทำงาน */
const SIT_DESKS = new Set(["desk-manager", "desk-l", "desk-meeting", "desk-meeting-round", "br-dining"]);
/** ชิ้นนี้มีคนประจำได้ไหม: เครื่องจักร · โต๊ะคอม · โต๊ะทำงาน · โต๊ะทุกแบบในคลังวัตถุ */
export function canSeat(it: Pick<WhFloorItem, "kind" | "ref">): boolean {
  if (it.kind === "pc_desk" || it.kind === "worktable" || catSeatable(it.ref)) return true;
  const c = isObjKind(it.kind) && it.ref ? WH_CAT_BY_KEY[it.ref] : undefined;
  return !!c && (c.cat === "desk" || c.key === "wh-receive" || c.key === "br-dining") && c.mount === "table";
}
/** กี่คนต่อชิ้น: เครื่อง 1 คน (โต๊ะทากาวยาว/โต๊ะยาว = 1 คนต่อช่วง) */
export function seatCap(it: WhFloorItem): number {
  if (!canSeat(it)) return 0;
  const w = itemBaseSize(it).w;
  if (catSeatable(it.ref)) return WH_CAT_BY_KEY[it.ref!].shape === "gluetable" ? Math.max(1, Math.floor(w / 0.7)) : 1;
  return Math.min(6, Math.max(1, Math.floor(w / 0.85)));
}
/** จุดของคน (พิกัดในตัวชิ้นก่อนหมุน) · side 1 = ด้านหน้า −1 = ด้านหลัง · chair = ต้องวาดเก้าอี้เพิ่ม */
export type PersonSpot = { x: number; y: number; side: 1 | -1; clip: PersonClip; chair: boolean };
export function personSpots(it: WhFloorItem, side: 1 | -1 = 1): PersonSpot[] {
  const n = seatCap(it), { w, d } = itemBaseSize(it), seat = it.bin_cfg?.seat, mc = catSeatable(it.ref);
  const sit = mc ? !!seat && seat !== "none" : it.kind === "pc_desk" || SIT_DESKS.has(it.ref ?? ""), s = mc ? 1 : side, off = sit ? 0.32 : 0.24;
  return Array.from({ length: n }, (_, i) => ({ x: (w * (i + 0.5)) / n, y: s === 1 ? d + off : -off, side: s, clip: sit ? "sew" : "work", chair: sit && !mc }));
}
/** พิกัดในตัวชิ้น → พิกัดผัง */
export function spotPoint(it: WhFloorItem, p: { x: number; y: number }): { x: number; y: number } {
  const { w, d } = itemBaseSize(it), r = ((it.rot % 4) + 4) % 4;
  const q = r === 1 ? { x: d - p.y, y: p.x } : r === 2 ? { x: w - p.x, y: d - p.y } : r === 3 ? { x: p.y, y: w - p.x } : p;
  return { x: it.pos_x + q.x, y: it.pos_y + q.y };
}

// ── ใครอยู่ไหน ──
export type SeatAt = { item: WhFloorItem; idx: number };
export const whoOf = (it: Pick<WhFloorItem, "bin_cfg">): string[] => it.bin_cfg?.who ?? [];
/** พนักงาน → ที่ของเขา (ซ้ำ = ที่แรก) */
export function seatMap(items: WhFloorItem[]): Map<string, SeatAt> {
  const m = new Map<string, SeatAt>();
  for (const item of items) whoOf(item).forEach((id, idx) => { if (!m.has(id)) m.set(id, { item, idx }); });
  return m;
}
/** ตั้งรายชื่อคนของชิ้น (ค่าตั้งอื่น เช่น เก้าอี้ คงเดิม) */
export function withWho(it: WhFloorItem, who: string[]): WhFloorItem {
  const { who: _w, ...rest } = it.bin_cfg ?? {}, list = cleanWho(who);
  const cfg = { ...rest, ...(list ? { who: list } : {}) };
  return { ...it, bin_cfg: Object.keys(cfg).length ? cfg : null };
}
export type SeatResult = { items: WhFloorItem[]; floors: string[]; /** คนที่ถูกเอาออกเพราะที่เต็ม */ out: string[]; /** เดิมอยู่ที่อื่น */ moved: boolean };
/** เอาคนออกจากทุกที่ */
export function unseat(items: WhFloorItem[], ids: string[]): SeatResult {
  const set = new Set(ids), floors = new Set<string>();
  const next = items.map((x) => { const w = whoOf(x); if (!w.some((i) => set.has(i))) return x; floors.add(x.floor_id); return withWho(x, w.filter((i) => !set.has(i))); });
  return { items: next, floors: [...floors], out: [], moved: false };
}
/** ให้คนไปอยู่ชิ้นนี้ (ย้ายมาจากที่เดิมเอง) · ที่เต็ม = แทนคนสุดท้าย · ชิ้นนี้มีคนไม่ได้/อยู่ที่นี่แล้ว = null */
export function seatPerson(items: WhFloorItem[], id: string, itemId: string): SeatResult | null {
  const to = items.find((x) => x.id === itemId), cap = to ? seatCap(to) : 0;
  if (!to || to.parked || !cap || seatMap(items).get(id)?.item.id === itemId) return null;
  const off = unseat(items, [id]), had = whoOf(to).filter((x) => x !== id), keep = had.slice(0, Math.max(0, cap - 1));
  return { items: off.items.map((x) => (x.id === itemId ? withWho(x, [...keep, id]) : x)), floors: [...new Set([...off.floors, to.floor_id])], out: had.slice(cap - 1), moved: off.floors.length > 0 };
}
type Rect = { pos_x: number; pos_y: number; width: number; depth: number };
const inside = (it: Rect, r: Rect) => { const x = it.pos_x + it.width / 2, y = it.pos_y + it.depth / 2; return x >= r.pos_x && x <= r.pos_x + r.width && y >= r.pos_y && y <= r.pos_y + r.depth; };
/** วางทั้งแผนก (ข้อเสนอ 3): เฉพาะคนที่ยังไม่มีที่ → ที่ว่างในชั้นนี้ · เลือกชิ้นไว้ = ลงเฉพาะชิ้นที่เลือก · มีโซนแผนก = ลงในโซนก่อน
 *  ลำดับ: เครื่องจักรก่อนโต๊ะ แล้วไล่จากหลังมาหน้า ซ้ายไปขวา */
export function fillSeats(items: WhFloorItem[], floorId: string, ids: string[], o: { only?: string[]; zones?: Rect[] } = {}): { items: WhFloorItem[]; placed: number; left: number } {
  const at = seatMap(items), want = ids.filter((id) => !at.has(id)), zones = o.zones ?? [], only = o.only?.length ? new Set(o.only) : null;
  const rank = (x: WhFloorItem) => (zones.length && !zones.some((z) => inside(x, z)) ? 2 : 0) + (catSeatable(x.ref) ? 0 : 1);
  const spots = items.filter((x) => x.floor_id === floorId && !x.parked && canSeat(x) && (!only || only.has(x.id)))
    .sort((a, b) => rank(a) - rank(b) || Math.round(a.pos_y - b.pos_y) || a.pos_x - b.pos_x || a.id.localeCompare(b.id));
  const add = new Map<string, string[]>(); let k = 0;
  for (const s of spots) for (let free = seatCap(s) - whoOf(s).length; free > 0 && k < want.length; free--) add.set(s.id, [...(add.get(s.id) ?? []), want[k++]]);
  return { items: k ? items.map((x) => (add.has(x.id) ? withWho(x, [...whoOf(x), ...add.get(x.id)!]) : x)) : items, placed: k, left: want.length - k };
}
/** ชิ้นที่เพิ่งเพิ่ม (ก๊อป/ทำสำเนา) ไม่พาคนที่มีที่อยู่แล้วไปด้วย — เรียกทุกครั้งที่แก้ผัง */
export function dropCopiedWho(before: WhFloorItem[], next: WhFloorItem[]): WhFloorItem[] {
  if (before === next || !next.some((x) => whoOf(x).length)) return next;
  const old = new Set(before.map((x) => x.id)), at = seatMap(next.filter((x) => old.has(x.id)));
  const bad = (x: WhFloorItem) => !old.has(x.id) && whoOf(x).some((i) => at.has(i));
  return next.some(bad) ? next.map((x) => (bad(x) ? withWho(x, whoOf(x).filter((i) => !at.has(i))) : x)) : next;
}
/** ค้นชื่อ/ชื่อเล่น/รหัสพนักงาน */
export function findPeople<T extends Pick<WhPerson, "name" | "nickname" | "code">>(people: T[], q: string): T[] {
  const s = q.trim().toLowerCase(); if (!s) return people;
  return people.filter((p) => [p.nickname, p.name, p.code].some((v) => v?.toLowerCase().includes(s)));
}

/** ภาพรอบตัวของตัวละครที่เจ้าตัวแต่งเอง (ถ่ายจากหน้าแต่งตัว): 12 มุมแถวเดียว ช่องละ w×h · foot = เท้าอยู่ตรงไหนของช่อง · tall = คนสูงกี่ส่วนของช่อง */
export const PERSON_PIC = { yaws: 12, w: 160, h: 320, foot: 0.93, tall: 0.865 } as const;
export const PERSON_PIC_PREFIX = "wh_person_pic:";
export const isPersonPicKey = (v: unknown): v is string => typeof v === "string" && /^avatars\/3d-around-[a-f0-9-]{36}\.(webp|png)$/.test(v);
