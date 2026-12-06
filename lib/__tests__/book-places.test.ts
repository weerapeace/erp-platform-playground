import { describe, expect, it } from "vitest";
import { boxWorld, stackAbove, alignPlaces, canPlaceAt, descendants, gapsAround, parseTemplates, placeTitle, freeSpot, locationText, matchSpine, nextPlaceName, normPlace, seriesOf, sortShelf, type BookPlace, type ShelfBook } from "@/lib/book-places";
import { roomModel } from "@/components/book-library/shelf-3d-model";

const P = (o: Partial<BookPlace>): BookPlace => normPlace({ id: "x", kind: "case", name: "", is_active: true, ...o } as Record<string, unknown>);
const B = (o: Partial<ShelfBook>): ShelfBook => ({ id: "b", title: "", series: "", volume: "", status: "owned", cover_r2_key: null, spine_r2_key: null, place_id: null, place_level: null, place_pos: null, ...o });

const room = P({ id: "r", kind: "room", name: "ห้องนอน", width: 4, depth: 3 });
const caseA = P({ id: "a", kind: "case", name: "A", parent_id: "r", pos_x: 0, pos_y: 0, width: 0.8, depth: 0.3, levels: 5 });
const box = P({ id: "x1", kind: "box", name: "01", parent_id: "a", parent_level: 5 });
const places = [room, caseA, box];

describe("book-places", () => {
  it("บอกที่อยู่เป็นภาษาคน", () => {
    expect(locationText({ place_id: "a", place_level: 2 }, places)).toBe("ห้อง ห้องนอน · ตู้ A · ชั้น 2");
    expect(locationText({ place_id: "x1", place_level: null }, places)).toBe("ห้อง ห้องนอน · กล่อง 01 (บนตู้ A ชั้น 5)");
    expect(locationText({ place_id: null, place_level: null }, places)).toBe("");
  });
  it("ชนกัน / ล้นห้อง / หาที่ว่าง", () => {
    const c2 = P({ id: "c2", kind: "case", parent_id: "r", width: 0.8, depth: 0.3 });
    expect(canPlaceAt(c2, 0.5, 0, room, places)).toBe(false);
    expect(canPlaceAt(c2, 0.8, 0, room, places)).toBe(true);
    expect(canPlaceAt(c2, 3.5, 0, room, places)).toBe(false);
    expect(freeSpot(room, { w: 0.8, d: 0.3 }, places)).toEqual({ x: 0.8, y: 0 });
  });
  it("ลูกหลาน + ชื่อถัดไป", () => {
    expect(descendants("r", places).sort()).toEqual(["a", "x1"]);
    expect(nextPlaceName("case", places)).toBe("B");
    expect(nextPlaceName("box", places)).toBe("02");
  });
  it("เรียงในชั้น + สรุปชุด", () => {
    const list = sortShelf([B({ id: "2", series: "ดาบ", volume: "10" }), B({ id: "1", series: "ดาบ", volume: "2" }), B({ id: "3", series: "ดาบ", volume: "1", place_pos: 5 })]);
    expect(list.map((b) => b.id)).toEqual(["3", "1", "2"]);
    expect(seriesOf(list)[0]).toMatchObject({ name: "ดาบ", count: 3, from: "1", to: "10" });
  });
  it("จับคู่สันที่ AI อ่าน", () => {
    const bs = [B({ id: "1", series: "ดาบพิฆาตอสูร", volume: "1" }), B({ id: "2", series: "ดาบพิฆาตอสูร", volume: "2" })];
    expect(matchSpine({ title: "", series: "ดาบพิฆาต อสูร", volume: "2" }, bs, new Set())?.id).toBe("2");
    expect(matchSpine({ title: "", series: "ดาบพิฆาตอสูร", volume: "9" }, bs, new Set())).toBeNull();
  });
  it("สร้างภาพ 3D ได้ + มีช่องกดทุกชั้น + ป้ายตู้", () => {
    const m = roomModel(room, places, [B({ id: "1", series: "ดาบ", volume: "1", place_id: "a", place_level: 2 })], { editable: true, sel: { kind: "case", id: "a", level: 2 }, hits: new Set(["a"]) });
    for (let lv = 1; lv <= 5; lv++) expect(m.boxes.some((b) => b.pick === `c:a:${lv}`)).toBe(true);
    expect(m.boxes.some((b) => b.pick === "x:x1")).toBe(true);
    expect(m.labels.some((l) => l.text === "ตู้ A")).toBe(true);
    expect(m.draggables.map((d) => d.id)).toEqual(["a"]);
  });
  it('รอบ 2: ผนัง/ประตูไม่ชน · เฟอร์นิเจอร์ชน · วาดได้', () => {
    const wall = P({ id: 'w', kind: 'wall', name: 'ผนัง 1', parent_id: 'r', pos_x: 0, pos_y: -0.05, width: 4, depth: 0.1, height: 2.6 });
    const bed = P({ id: 'f', kind: 'furniture', style: 'bed', name: '', parent_id: 'r', pos_x: 2, pos_y: 1, width: 1.6, depth: 2 });
    const all = [...places, wall, bed];
    expect(canPlaceAt(wall, 0, -0.05, room, all)).toBe(true);
    expect(canPlaceAt(P({ id: 'd', kind: 'door', parent_id: 'r', width: 0.8, depth: 0.12 }), 0.2, 0, room, all)).toBe(true);
    expect(canPlaceAt(bed, 0.5, 0, room, all)).toBe(false);
    expect(placeTitle(bed)).toBe('เตียง');
    const m = roomModel(room, all, [], { editable: true, sel: { kind: 'part', id: 'f' }, hits: new Set(), handles: true });
    expect(m.boxes.some((b) => b.pick === 'p:w')).toBe(true);
    expect(m.handles?.id).toBe('f');
    expect(m.labels.some((l) => l.text === 'เตียง')).toBe(true);
  });
  it('รอบ 2: จัดแนว + เว้นเท่ากัน + ระยะรอบตัว + แบบสำเร็จ', () => {
    const a = P({ id: 'a1', kind: 'case', parent_id: 'r', pos_x: 0, pos_y: 0.5, width: 1, depth: 0.3 });
    const b = P({ id: 'b1', kind: 'case', parent_id: 'r', pos_x: 1.5, pos_y: 0, width: 1, depth: 0.3 });
    const c = P({ id: 'c1', kind: 'case', parent_id: 'r', pos_x: 3, pos_y: 1, width: 1, depth: 0.3 });
    expect(alignPlaces([a, b, c], 'back')).toEqual([{ id: 'a1', pos_x: 0, pos_y: 0 }, { id: 'c1', pos_x: 3, pos_y: 0 }]);
    const sp = alignPlaces([P({ ...a, pos_y: 0 }), P({ ...b, pos_x: 1.2, pos_y: 0 }), P({ ...c, pos_y: 0 })], 'spread-x');
    expect(sp).toEqual([{ id: 'b1', pos_x: 1.5, pos_y: 0 }]);
    expect(gapsAround({ x: 1, y: 0, w: 0.5, d: 0.3 }, room, [a, P({ ...b, pos_y: 0 })])).toEqual({ left: 1, right: 0, back: 0, front: 2.7 });
    expect(parseTemplates([{ name: 'x', kind: 'case', width: 1, depth: 0.3, height: 2, levels: 4 }, { name: '', kind: 'case' }, { name: 'y', kind: 'room' }])?.length).toBe(1);
  });
  it('รอบ 3: กล่องซ้อน + บนหลังตู้ + ป้ายเฉพาะที่เลือก', () => {
    const b1 = P({ id: 'b1', kind: 'box', name: '01', parent_id: 'r', pos_x: 2, pos_y: 1, width: 0.5, depth: 0.4, height: 0.3 });
    const b2 = P({ id: 'b2', kind: 'box', name: '02', parent_id: 'b1', width: 0.3, depth: 0.2, height: 0.25 });
    const b3 = P({ id: 'b3', kind: 'box', name: '03', parent_id: 'b2', width: 0.3, depth: 0.2, height: 0.2 });
    const roof = P({ id: 'tp', kind: 'box', name: '09', parent_id: 'a', parent_level: 0, width: 0.4, depth: 0.3, height: 0.3 });
    const all = [...places, b1, b2, b3, roof];
    const w = boxWorld(all);
    expect(w.get('b2')).toMatchObject({ x: 2.1, y: 1.1, z: 0.3 });
    expect(w.get('b3')?.z).toBe(0.55);
    expect(w.get('tp')).toMatchObject({ x: 0, z: 1.8 });
    expect(w.has('x1')).toBe(false);
    expect(stackAbove('b1', all).sort()).toEqual(['b2', 'b3']);
    expect(locationText({ place_id: 'b3', place_level: null }, all)).toBe('ห้อง ห้องนอน · กล่อง 03 (บนกล่อง 02)');
    expect(locationText({ place_id: 'tp', place_level: null }, all)).toBe('ห้อง ห้องนอน · กล่อง 09 (บนหลังตู้ A)');
    const m = roomModel(room, all, [], { editable: true, sel: { kind: 'box', id: 'b2' }, hits: new Set() });
    expect(m.labels.map((l) => l.text)).toEqual(['กล่อง 02 · ว่าง']);
    expect(m.draggables.find((d) => d.id === 'b1')?.carry?.sort()).toEqual(['b2', 'b3']);
    expect(m.draggables.find((d) => d.id === 'a')?.carry).toEqual(['tp']);
    expect(roomModel(room, all, [], { editable: false, sel: null, hits: new Set(), labels: 'all' }).labels.length).toBeGreaterThan(4);
  });
});
