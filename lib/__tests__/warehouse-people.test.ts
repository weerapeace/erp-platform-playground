import { existsSync, statSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.hoisted(() => { process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "x"; });
import { autoLook, canSeat, dropCopiedWho, fillSeats, findPeople, hasSpots, openSpots, pinSpots, poseSpot, whoSpots, setWhoAt, spotChecker, spotFace, MAN_LOOKS, PEOPLE_LOOKS, personSpots, rerollLook, seatCap, seatMap, seatPerson, spotPoint, unseat, whoOf, withWho } from "@/lib/warehouse-people";
import { FLOW_LOOKS } from "@/lib/warehouse-flow-station";
import { cleanBinCfg, cleanItem, type WhFloorItem, type WhLayoutTree } from "@/lib/warehouse-layout";
import { seatRect, swapMachine } from "@/lib/warehouse-machines";
import { floorModel, parsePick } from "@/components/warehouse-3d/models";

const uid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`, F = uid(1), G = uid(2), P = (n: number) => uid(900 + n);
const mc = (n: number, o: Partial<WhFloorItem> = {}): WhFloorItem => ({ ...cleanItem({ kind: "obj", label: "", pos_x: n * 1.5, pos_y: 4, width: 1.2, depth: 0.6, height: 0.78, elev: 0, rot: 0, ref: "mc-walk", levels: 1, bins: 1, bin_cfg: { seat: "back" }, ...o }), id: uid(10 + n), floor_id: o.floor_id ?? F, ...(o.parked ? { parked: true } : {}) } as WhFloorItem);
const table = (n: number, o: Partial<WhFloorItem> = {}) => mc(n, { kind: "obj_table", ref: "desk-pack", width: 1.8, depth: 0.8, height: 0.85, bin_cfg: null, ...o });
const tree = (items: WhFloorItem[]): WhLayoutTree => ({ sites: [{ id: "S", name: "S", sort: 0, grid_w: 60, grid_d: 40 }], buildings: [{ id: "A", site_id: "S", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 14, depth: 10, sort: 0 }], floors: [{ id: F, building_id: "A", name: "1F", sort: 0 }], racks: [], zones: [], parts: [], items } as unknown as WhLayoutTree);
const model = (items: WhFloorItem[], people: Map<string, { label: string; look: "jean" | "hood"; own?: string | null }>, x = {}) => floorModel(tree(items), F, { editable: false, stockZones: [], zoneColors: {}, people, ...x } as unknown as Parameters<typeof floorModel>[2]);

describe("พนักงานประจำที่", () => {
  it("ตัวละครครบไฟล์ทั้ง 2 ท่า และไม่ใหญ่เกิน", () => {
    for (const l of PEOPLE_LOOKS) for (const c of ["work", "sew"]) { const f = `public/flow-people/${l}-${c}.glb`; expect(existsSync(f), f).toBe(true); expect(statSync(f).size, f).toBeLessThan(600_000); }
    expect(existsSync("public/flow-people/people-faces.webp")).toBe(true);
  });
  it("สุ่มตามเพศ คนเดิมได้ตัวเดิม · ไม่ระบุ = ได้ทั้งสองเพศ · สุ่มใหม่ไม่ซ้ำตัวเดิม", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) { expect(FLOW_LOOKS).toContain(autoLook(P(i), "f")); expect(MAN_LOOKS).toContain(autoLook(P(i), "m")); expect(autoLook(P(i), "m")).toBe(autoLook(P(i), "m")); seen.add(autoLook(P(i), null)); }
    expect([...seen].some((x) => (MAN_LOOKS as readonly string[]).includes(x))).toBe(true); expect([...seen].some((x) => (FLOW_LOOKS as readonly string[]).includes(x))).toBe(true);
    for (const r of [0, 0.5, 0.999, 1]) expect(rerollLook("hood", "m", r)).not.toBe("hood");
  });
  it("เก็บลงผังได้เฉพาะเครื่อง/โต๊ะ · id เพี้ยน/ซ้ำ ถูกตัด · เก้าอี้คงเดิม", () => {
    expect(cleanBinCfg("obj", { seat: "round", who: [P(1), P(1), "x"] }, "mc-walk")).toEqual({ seat: "round", who: [P(1)] });
    expect(cleanBinCfg("pc_desk", { who: [P(1)] })).toEqual({ who: [P(1)] }); expect(cleanBinCfg("worktable", null)).toBeNull();
    expect(cleanBinCfg("locker", { who: [P(1)] })).toBeNull(); expect(cleanBinCfg("obj", { seat: "back" }, "mc-walk")).toEqual({ seat: "back" });
    expect(canSeat({ kind: "obj", ref: "ut-toilet" })).toBe(false); expect(canSeat({ kind: "obj_table", ref: "wh-receive" })).toBe(true); expect(canSeat({ kind: "obj_table", ref: "shelf-shoe" })).toBe(false);
    expect(seatCap(mc(0))).toBe(1); expect(seatCap(table(0))).toBe(8); expect(hasSpots(mc(0))).toBe(false);
  });
  it("1 คน 1 ที่: ย้ายข้ามชั้น · แทนคนเดิมเมื่อเต็ม · เอาออก", () => {
    const items = [withWho(mc(0), [P(1)]), withWho(mc(1, { floor_id: G }), [P(2)]), mc(2, { ref: "ut-toilet", bin_cfg: null })];
    const r = seatPerson(items, P(2), items[0].id)!;
    expect(whoOf(r.items[0])).toEqual([P(2)]); expect(whoOf(r.items[1])).toEqual([]); expect(r.out).toEqual([P(1)]); expect(r.moved).toBe(true); expect(r.floors.sort()).toEqual([F, G].sort());
    expect(r.items[1].bin_cfg).toEqual({ seat: "back" });
    expect(seatPerson(items, P(1), items[0].id)).toBeNull(); expect(seatPerson(items, P(1), items[2].id)).toBeNull();
    const u = unseat(items, [P(1)]); expect(u.floors).toEqual([F]); expect(seatMap(u.items).size).toBe(1);
  });
  it("วางทั้งแผนก: เครื่องก่อนโต๊ะ · ในโซนก่อน · เฉพาะชิ้นที่เลือก · คนที่มีที่แล้วไม่ถูกย้าย", () => {
    const items = [table(0), mc(2), mc(4), withWho(mc(6), [P(9)]), mc(8, { floor_id: G })], ids = [P(1), P(2), P(3), P(4), P(5), P(9)];
    const r = fillSeats(items, F, ids);
    expect([r.placed, r.left]).toEqual([4, 1]); expect(r.items.map((x) => whoOf(x).length)).toEqual([2, 1, 1, 1, 0]); expect(whoOf(r.items[1])).toEqual([P(1)]); expect(whoOf(r.items[3])).toEqual([P(9)]);
    expect(whoOf(fillSeats(items, F, [P(1)], { zones: [{ pos_x: 5.9, pos_y: 3, width: 2, depth: 3 }] }).items[2])).toEqual([P(1)]);
    const s = fillSeats(items, F, ids, { only: [items[2].id] }); expect([s.placed, s.left]).toEqual([1, 4]); expect(whoOf(s.items[2])).toEqual([P(1)]);
  });
  it("ก๊อปเครื่อง = คนไม่ติดไป · กู้ชิ้นที่ลบไว้ = คนกลับมา · เปลี่ยนชนิดเครื่อง = คนอยู่เดิม", () => {
    const a = withWho(mc(0), [P(1)]), copy = { ...a, id: uid(50) };
    expect(whoOf(dropCopiedWho([a], [a, copy])[1])).toEqual([]); expect(whoOf(dropCopiedWho([], [copy])[0])).toEqual([P(1)]);
    expect(seatMap([a, copy]).get(P(1))!.item.id).toBe(a.id);
    expect(whoOf(swapMachine(a, "mc-post", [a], [], [], 14, 10)!)).toEqual([P(1)]);
  });
  it("จุดนั่งตรงกับเก้าอี้ทุกทิศ และหันหน้าเข้าเครื่อง", () => {
    for (const rot of [0, 1, 2, 3]) {
      const it = withWho(mc(3, { rot, width: rot % 2 ? 0.6 : 1.2, depth: rot % 2 ? 1.2 : 0.6 }), [P(1)]), r = seatRect(it)!, p = spotPoint(it, personSpots(it)[0]);
      expect(p.x).toBeGreaterThan(r.pos_x); expect(p.x).toBeLessThan(r.pos_x + r.width); expect(p.y).toBeGreaterThan(r.pos_y); expect(p.y).toBeLessThan(r.pos_y + r.depth);
      const m = model([it], new Map([[P(1), { label: "นุ่น", look: "jean" }]])), a = m.actors![0], cx = it.pos_x + it.width / 2 - p.x, cy = it.pos_y + it.depth / 2 - p.y;
      expect(a.art).toMatchObject({ kind: "rig", url: "/flow-people/jean-sew.glb" }); expect(Math.sign(a.face.x * cx + a.face.y * cy), `rot ${rot}`).toBe(1);
      expect(m.labels.some((l) => l.text === "นุ่น")).toBe(true);
    }
  });
  it("ภาพ: ซ่อนคน/ป้ายชื่อได้ · คนลาออก/ซ้ำ ไม่วาด · ด้านหน้าโต๊ะติดผนัง = ยืนอีกฝั่ง", () => {
    const who = new Map([[P(1), { label: "ก", look: "hood" as const }], [P(2), { label: "ข", look: "hood" as const, own: "/x.webp" }]]);
    const t = withWho(table(1, { pos_y: 9.2 }), [P(1), P(2), P(3)]), dup = withWho(mc(5), [P(1)]);
    const m = model([t, dup], who); expect(m.actors!.length).toBe(2); expect(m.actors![0].y).toBeLessThan(9.2); expect(m.actors![0].face.y).toBe(1); expect(m.actors![1].art).toMatchObject({ kind: "turn", url: "/x.webp" });
    expect(model([t], who, { personNames: false }).labels.some((l) => l.text === "ก")).toBe(false); expect(model([t], undefined as never).actors!.length).toBe(0);
  });
  it("เลือกจุดรอบโต๊ะ: ย้ายไปด้านหลัง/หัวโต๊ะได้ · คนอื่นไม่ขยับ · จุดซ้ำไม่ได้ · หมุนโต๊ะแล้วจุดตามไป", () => {
    const t = withWho(table(2), [P(1), P(2)]), before = whoSpots(t), other = before.get(P(2))!.key;
    const r = setWhoAt([t], P(1), { s: "b1" })!, n = r.items[0], now = whoSpots(n);
    expect(now.get(P(1))!.key).toBe("b1"); expect(now.get(P(2))!.key).toBe(other); expect(setWhoAt(r.items, P(1), { s: other })).toBeNull(); expect(setWhoAt(r.items, P(1), { s: "b1" })).toBeNull(); expect(setWhoAt(r.items, P(1), { s: "z9" })).toBeNull();
    expect(openSpots(n).map((s) => s.key)).not.toContain("b1"); expect(openSpots(n).length + 2).toBe(personSpots(n).length);
    expect(whoSpots(unseat(r.items, [P(1)]).items[0]).get(P(2))!.key).toBe(other);
    for (const rot of [0, 1, 2, 3]) for (const k of personSpots(n).keys()) {
      const it = { ...n, rot, width: rot % 2 ? 0.8 : 1.8, depth: rot % 2 ? 1.8 : 0.8 }, s = personSpots(it)[k], p = spotPoint(it, s), f = spotFace(it, s), cx = it.pos_x + it.width / 2 - p.x, cy = it.pos_y + it.depth / 2 - p.y;
      expect(f.x * cx + f.y * cy, `${rot} ${s.key}`).toBeGreaterThan(0); expect(p.x > it.pos_x && p.x < it.pos_x + it.width && p.y > it.pos_y && p.y < it.pos_y + it.depth).toBe(false);
    }
  });
  it("ท่า/ทิศ: นั่งมีเก้าอี้ ยืนไม่มี · หมุนครบ 4 ครั้งกลับที่เดิม · เก็บลงผังแล้วเหมือนเดิม · ค่าเพี้ยนถูกตัด", () => {
    let items = [withWho(table(2), [P(1)])]; items = setWhoAt(items, P(1), { p: "sit" })!.items;
    const s = () => poseSpot(items[0], whoSpots(items[0]).get(P(1))!, items[0].bin_cfg!.who_at![P(1)]); expect([s().clip, s().chair]).toEqual(["sew", true]);
    items = setWhoAt(items, P(1), { p: "stand" })!.items; expect([s().clip, s().chair]).toEqual(["work", false]);
    const f0 = spotFace(items[0], s()); items = setWhoAt(items, P(1), { f: 1 })!.items; const f1 = spotFace(items[0], s(), items[0].bin_cfg!.who_at![P(1)]); expect(Math.abs(f0.x * f1.x + f0.y * f1.y)).toBeLessThan(1e-9);
    expect(cleanBinCfg("obj_table", items[0].bin_cfg, "desk-pack")).toEqual(items[0].bin_cfg);
    items = setWhoAt(items, P(1), { f: 4 })!.items; expect(items[0].bin_cfg!.who_at![P(1)].f).toBeUndefined();
    expect(cleanBinCfg("worktable", { who: [P(1), P(2)], who_at: { [P(1)]: { s: "b0", p: "fly", f: 9 }, [P(2)]: { s: "b0", p: "sit" }, [P(3)]: { s: "f0" } } })).toEqual({ who: [P(1), P(2)], who_at: { [P(1)]: { s: "b0" }, [P(2)]: { p: "sit" } } });
    expect(setWhoAt([withWho(mc(0), [P(1)])], P(1), { p: "stand" })).toBeNull();
  });
  it("8 คนต่อโต๊ะ ไม่ซ้อนกัน · โต๊ะกลมล้อมวง · จุดชนผนังไม่ขึ้นจุดส้ม · จุดที่เลือกไว้ไม่หายเมื่อเพิ่มคน", () => {
    let items = [table(2)]; for (let i = 1; i <= 9; i++) items = seatPerson(items, P(i), items[0].id)!.items;
    expect(whoOf(items[0]).length).toBe(8); expect(whoOf(items[0])).toContain(P(9)); expect(new Set([...whoSpots(items[0]).values()].map((x) => x.key)).size).toBe(8);
    const round = table(2, { ref: "desk-meeting-round", width: 1.2, depth: 1.2 }); expect(personSpots(round).length).toBeGreaterThanOrEqual(5); expect(personSpots(round).every((x) => x.key[0] === "c")).toBe(true);
    const wall = withWho(table(1, { pos_y: 9.2 }), [P(1)]), ok = spotChecker([wall], [], [], 14, 10); expect(openSpots(wall, ok).some((x) => x.key[0] === "f")).toBe(false); expect(whoSpots(wall, ok).get(P(1))!.key[0]).toBe("b");
    const pin = pinSpots(wall, ok); expect(whoSpots(pin).get(P(1))!.key).toBe(whoSpots(wall, ok).get(P(1))!.key);
  });
  it("ภาพ: ป้ายคนที่เลือกขึ้นแม้ปิดป้าย · จุดส้มกดได้ · กดตัวคน = คนนั้น", () => {
    const t = withWho(table(2), [P(1)]), m = model([t], new Map([[P(1), { label: "นุ่น", look: "jean" as const }]]), { personNames: false, personTag: { id: P(1), text: "นุ่น · แพ็ค" }, personDots: { item: t.id, spots: openSpots(t) } });
    expect(m.labels.filter((l) => l.text.startsWith("นุ่น")).map((l) => l.text)).toEqual(["นุ่น · แพ็ค"]); expect(m.boxes.filter((b) => b.pick?.startsWith("hs:")).length).toBe(openSpots(t).length); expect(m.rolls!.filter((r) => r.over).length).toBe(openSpots(t).length); expect(m.boxes.some((b) => b.pick === `h:${P(1)}`)).toBe(true);
    expect(parsePick(`h:${P(1)}`)).toEqual({ kind: "person", id: P(1) }); expect(parsePick(`hs:${t.id}:b0`)).toEqual({ kind: "spot", id: t.id, spot: "b0" });
  });
  it("ค้นชื่อเล่น/ชื่อ/รหัส", () => { const l = [{ name: "สมชาย ใจดี", nickname: "ชาย", code: "E01" }, { name: "นุ่น", nickname: null, code: "E02" }]; expect(findPeople(l, "e02")).toEqual([l[1]]); expect(findPeople(l, "ใจ")).toEqual([l[0]]); expect(findPeople(l, "")).toBe(l); });
});
