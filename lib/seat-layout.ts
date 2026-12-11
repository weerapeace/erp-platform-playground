/**
 * ผังที่นั่ง (ของกลาง · จ่ายงานเหมา 2026-12-11 · หน้าแผนกพนักงานใช้ร่วมได้)
 *   แต่ละแผนก = ห้อง · ห้องมีโต๊ะ · โต๊ะมีคนนั่ง (id พนักงาน)
 *   เก็บแยกจากข้อมูลพนักงาน (ui_config seat_layout:<scope>) — ย้ายคนข้ามห้องในผัง ≠ ย้ายแผนกจริง (ไม่แตะ employees.department_id)
 *   คนที่ยังไม่มีที่นั่งในผัง = โชว์ในห้องตามแผนกจริงของเขา (กลุ่ม "ยังไม่มีโต๊ะ")
 */
export type SeatTable = { id: string; name: string; name_en?: string | null; seats: string[] };
export type SeatRoom = { tables: SeatTable[] };
export type SeatLayout = { rooms: Record<string, SeatRoom> };
export type SeatPerson = { id: string; department_id?: string | null };

export const SEAT_SCOPES = { production: "production.piecework" } as const;
export type SeatScope = keyof typeof SEAT_SCOPES;
export const seatKey = (scope: SeatScope) => `seat_layout:${scope}`;
export const emptySeatLayout = (): SeatLayout => ({ rooms: {} });
/** ห้องของคนที่ไม่มีแผนก */
export const NO_DEPT = "_none";

/** อ่านค่าจากฐานข้อมูล (ตัดค่าเสีย · คนเดียวนั่งได้ที่เดียว) */
export function cleanSeatLayout(v: unknown): SeatLayout {
  const out = emptySeatLayout();
  if (!v || typeof v !== "object") return out;
  const rooms = (v as { rooms?: unknown }).rooms;
  if (!rooms || typeof rooms !== "object") return out;
  const used = new Set<string>();
  for (const [rid, r] of Object.entries(rooms as Record<string, unknown>)) {
    const tables = Array.isArray((r as { tables?: unknown })?.tables) ? ((r as { tables: unknown[] }).tables) : [];
    out.rooms[rid] = { tables: tables.flatMap((t) => {
      if (!t || typeof t !== "object") return [];
      const o = t as Record<string, unknown>;
      const id = typeof o.id === "string" && o.id ? o.id : null; if (!id) return [];
      const seats = (Array.isArray(o.seats) ? o.seats : []).filter((x): x is string => typeof x === "string" && !used.has(x));
      seats.forEach((x) => used.add(x));
      return [{ id, name: String(o.name ?? "").slice(0, 60) || "โต๊ะ", name_en: typeof o.name_en === "string" ? o.name_en.slice(0, 60) : null, seats }];
    }) };
  }
  return out;
}

export type RoomView = { id: string; tables: { table: SeatTable; people: string[] }[]; unseated: string[] };

/** จัดคนลงห้อง/โต๊ะ: คนที่ถูกวางในผัง = ตามผัง · ที่เหลือ = ห้องตามแผนกจริง (ยังไม่มีโต๊ะ) · คนที่ออกแล้ว (ไม่อยู่ใน people) ไม่โชว์ */
export function seatRooms(layout: SeatLayout, roomIds: string[], people: SeatPerson[]): RoomView[] {
  const alive = new Set(people.map((p) => p.id));
  const seated = new Set<string>();
  const ids = [...roomIds];
  for (const rid of Object.keys(layout.rooms)) if (!ids.includes(rid) && layout.rooms[rid].tables.some((t) => t.seats.some((s) => alive.has(s)))) ids.push(rid);
  const views: RoomView[] = ids.map((rid) => ({ id: rid, unseated: [], tables: (layout.rooms[rid]?.tables ?? []).map((t) => {
    const ps = t.seats.filter((s) => alive.has(s) && !seated.has(s)); ps.forEach((s) => seated.add(s));
    return { table: t, people: ps };
  }) }));
  const byId = new Map(views.map((v) => [v.id, v]));
  for (const p of people) {
    if (seated.has(p.id)) continue;
    let v = byId.get(p.department_id || NO_DEPT);
    if (!v) { v = { id: p.department_id || NO_DEPT, tables: [], unseated: [] }; views.push(v); byId.set(v.id, v); }
    v.unseated.push(p.id);
  }
  return views;
}

/** ย้ายคนไปโต๊ะ (tableId null = เอาออกจากโต๊ะ → กลับไปห้องตามแผนกจริง) · index = ตำแหน่งในโต๊ะ */
export function seatMove(layout: SeatLayout, personId: string, roomId: string, tableId: string | null, index?: number): SeatLayout {
  const rooms: Record<string, SeatRoom> = {};
  for (const [rid, r] of Object.entries(layout.rooms)) rooms[rid] = { tables: r.tables.map((t) => ({ ...t, seats: t.seats.filter((s) => s !== personId) })) };
  if (tableId) {
    const t = rooms[roomId]?.tables.find((x) => x.id === tableId);
    if (t) { const at = index == null ? t.seats.length : Math.max(0, Math.min(index, t.seats.length)); t.seats.splice(at, 0, personId); }
  }
  return { rooms };
}

export function seatAddTable(layout: SeatLayout, roomId: string, table: SeatTable): SeatLayout {
  const r = layout.rooms[roomId] ?? { tables: [] };
  return { rooms: { ...layout.rooms, [roomId]: { tables: [...r.tables, table] } } };
}
export function seatRenameTable(layout: SeatLayout, roomId: string, tableId: string, name: string, nameEn?: string | null): SeatLayout {
  const r = layout.rooms[roomId]; if (!r) return layout;
  return { rooms: { ...layout.rooms, [roomId]: { tables: r.tables.map((t) => (t.id === tableId ? { ...t, name: name.trim() || t.name, name_en: nameEn?.trim() || null } : t)) } } };
}
/** ลบโต๊ะ — คนในโต๊ะกลับไปกลุ่ม "ยังไม่มีโต๊ะ" ของแผนกจริง */
export function seatRemoveTable(layout: SeatLayout, roomId: string, tableId: string): SeatLayout {
  const r = layout.rooms[roomId]; if (!r) return layout;
  return { rooms: { ...layout.rooms, [roomId]: { tables: r.tables.filter((t) => t.id !== tableId) } } };
}
