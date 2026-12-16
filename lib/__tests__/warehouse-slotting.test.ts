import { describe, it, expect } from "vitest";
import { cleanZone, type WhLayoutTree, type WhRack, type WhFloorZone } from "@/lib/warehouse-layout";
import {
  binContents, cleanSpeedSettings, DEFAULT_SPEED_SETTINGS, entrancePoints, levelScore, moveTaskTitle, placeScore, slotBins, speedSummary, speedTier, suggestMoves, binMidZ,
} from "@/lib/warehouse-slotting";

const th = (a: string) => a;
const rack = (id: string, code: string, x: number, y: number, levels = 4, floor = "f1"): WhRack =>
  ({ id, floor_id: floor, code, pos_x: x, pos_y: y, width: 2, depth: 0.5, levels, bins: 1, warehouse_id: null, level_heights: [0.45, 0.45, 0.45, 0.45] }) as WhRack;
const door = (x: number, y: number): WhFloorZone => ({ id: "d", floor_id: "f1", label: "ประตู", kind: "door", style: null, pos_x: x, pos_y: y, width: 1, depth: 0.2 } as unknown as WhFloorZone);
const building = { id: "b1", code: "A", width: 20, depth: 20 };
const baseTree = (racks: WhRack[], zones: WhFloorZone[] = []): Pick<WhLayoutTree, "floors" | "racks" | "items" | "zones" | "parts"> => ({
  floors: [{ id: "f1", building_id: "b1", name: "1F", sort: 0 }, { id: "f2", building_id: "b1", name: "2F", sort: 1 }] as WhLayoutTree["floors"],
  racks, items: [], zones, parts: [],
});
const picks = (n: number) => ({ sale_lines: n, sale_qty: n, use_moves: 0, use_qty: 0 });

describe("3.1 ป้ายความเร็ว", () => {
  it("แบ่งตามจำนวนครั้งที่หยิบ (ขาย + เบิก)", () => {
    const s = DEFAULT_SPEED_SETTINGS;
    expect(speedTier(null, s)).toBe("idle");
    expect(speedTier(picks(1), s)).toBe("slow");
    expect(speedTier(picks(5), s)).toBe("mid");
    expect(speedTier({ sale_lines: 10, sale_qty: 1, use_moves: 10, use_qty: 3 }, s)).toBe("fast");
  });
  it("เกณฑ์เพี้ยน → แก้ให้ขายดีมากกว่าปานกลางเสมอ", () => {
    expect(cleanSpeedSettings({ fast: 3, mid: 8 }).fast).toBeGreaterThan(cleanSpeedSettings({ fast: 3, mid: 8 }).mid);
    expect(cleanSpeedSettings("x")).toEqual(DEFAULT_SPEED_SETTINGS);
  });
});

describe("3.4 ระดับชั้น", () => {
  it("ช่วงเอว-อก ดีสุด · ล่าง/บนสุด แย่", () => {
    expect(levelScore(1.0)).toBe(1);
    expect(levelScore(0.2)).toBeLessThan(levelScore(0.5));
    expect(levelScore(2.2)).toBeLessThan(1);
  });
  it("ความสูงกลางช่องของชั้นวาง ไล่จากล่างขึ้นบน", () => {
    const t = baseTree([rack("r1", "R1", 0, 0)]);
    const h = { id: "r1", kind: "rack" as const };
    expect(binMidZ(t, h, 1)).toBeLessThan(binMidZ(t, h, 2));
    expect(binMidZ(t, h, 1)).toBeCloseTo(0.325, 2);
  });
});

describe("ที่ใกล้ประตู · ชั้นบน · โซนขายดี", () => {
  it("ไม่มีประตู = กลางขอบหน้า · ชั้นบนนับบันไดด้วย", () => {
    expect(entrancePoints({ zones: [], parts: [], upper: false, W: 10, D: 8 })).toEqual([{ x: 5, y: 8 }]);
  });
  it("ใกล้ประตู + ระดับมือ ได้คะแนนสูงกว่าไกล + ชั้นบน", () => {
    const e = [{ x: 0, y: 0 }];
    const near = placeScore({ z: 1, at: { x: 1, y: 1 }, entrances: e, diag: 28, floorIdx: 0, zones: [] });
    const far = placeScore({ z: 1, at: { x: 19, y: 19 }, entrances: e, diag: 28, floorIdx: 1, zones: [] });
    expect(near.score).toBeGreaterThan(far.score);
    expect(far.reasons).toEqual(expect.arrayContaining(["far", "upper"]));
  });
  it("โซนสีที่ตั้งเป็นโซนขายดี เพิ่มคะแนน · โซนของช้า ลดคะแนน", () => {
    const zone = (role: "fast" | "slow") => ({ id: "z", floor_id: "f1", label: "x", kind: "paint", style: null, pos_x: 0, pos_y: 0, width: 5, depth: 5, speed_role: role } as unknown as WhFloorZone);
    const o = { z: 1, at: { x: 2, y: 2 }, entrances: [{ x: 10, y: 10 }], diag: 28, floorIdx: 0 };
    const plain = placeScore({ ...o, zones: [] }).score;
    expect(placeScore({ ...o, zones: [zone("fast")] }).score).toBeGreaterThan(plain);
    expect(placeScore({ ...o, zones: [zone("slow")] }).reasons).toContain("slow_zone");
  });
  it("cleanZone เก็บบทบาทความเร็วเฉพาะโซนสี", () => {
    const base = { label: "x", pos_x: 0, pos_y: 0, width: 2, depth: 2, speed_role: "fast" as const };
    expect(cleanZone({ ...base, kind: "paint" }).speed_role).toBe("fast");
    expect(cleanZone({ ...base, kind: "door" }).speed_role).toBeNull();
    expect(cleanZone({ ...base, kind: "paint", speed_role: "weird" as unknown as "fast" }).speed_role).toBeNull();
  });
});

describe("3.3 ควรย้าย", () => {
  // ประตูมุมซ้ายบน · R1 ข้างประตู (ว่าง) · R9 มุมไกลชั้นบน มีของขายดีระดับล่างสุด · R2 ข้างประตูมีของไม่ขยับระดับมือ
  const racks = [rack("r1", "R1", 0.5, 0.5), rack("r2", "R2", 3, 0.5), rack("r9", "R9", 17, 18, 4, "f2")];
  const tree = baseTree(racks, [door(0, 0)]);
  const contents = binContents([], [
    { rack_id: "r9", level: 1, bin: 1, contents: [{ sku_id: "fast-sku", code: "FAST-1", name: "ขายดี", qty: 1 }] },
    { rack_id: "r2", level: 2, bin: 1, contents: [{ sku_id: "idle-sku", code: "IDLE-1", name: "ไม่ขยับ", qty: 1 }] },
  ] as never);
  const tierOf = (id: string) => (id === "fast-sku" ? "fast" as const : "idle" as const);
  const bins = slotBins(tree, building, contents, tierOf);

  it("ไล่ทุกช่องของทุกชั้นในตึก พร้อมรหัสช่อง", () => {
    expect(bins.length).toBe(12);
    expect(bins.find((b) => b.holderId === "r9" && b.level === 1)?.code).toBe("A-2F-R9-1-1");
    expect(speedSummary(bins)).toMatchObject({ filled: 2, known: 2, by: { fast: 1, idle: 1 } });
  });
  it("ขายดีที่อยู่ไกล/ล่างสุด → ช่องว่างใกล้ระดับมือ · ไม่ขยับในที่ดี → ช่องไกล", () => {
    const m = suggestMoves(bins);
    const closer = m.find((x) => x.kind === "closer")!;
    expect(closer.from.code).toBe("A-2F-R9-1-1");
    expect(closer.to?.floorId).toBe("f1");
    expect(closer.to!.place.score).toBeGreaterThan(closer.from.place.score);
    const farther = m.find((x) => x.kind === "farther");
    expect(farther?.from.code).toBe("A-1F-R2-2-1");
    expect(farther?.to && farther.to.key !== closer.to!.key).toBe(true);
    expect(moveTaskTitle(th, closer)).toContain("FAST-1");
  });
  it("ไม่มีของ = ไม่มีคำแนะนำ", () => {
    expect(suggestMoves(slotBins(tree, building, new Map(), tierOf))).toEqual([]);
  });
});
