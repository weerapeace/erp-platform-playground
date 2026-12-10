import { describe, expect, it } from "vitest";
import { cleanPaintSpec, cleanFloorPaint, cleanPartPaint, applyPaint, roomFaces, usedPaintColors, faceSpec } from "@/lib/warehouse-paint";
import { cleanPart, type WhFloorPart, type WhLayoutTree } from "@/lib/warehouse-layout";
import { floorModel, parsePick } from "@/components/warehouse-3d/models";

const wall = (id: string, x: number, y: number, w: number, d: number): WhFloorPart => ({ id, floor_id: "f", kind: "wall", label: "", pos_x: x, pos_y: y, width: w, depth: d });

describe("ทาสีผนัง (รอบ 4b)", () => {
  it("ตรวจค่าสี: hex ผิด = ทิ้ง · ผิวไม่รู้จัก = สีทา · เส้นแบ่งถูกบีบในช่วง", () => {
    expect(cleanPaintSpec({ c: "red" })).toBeUndefined();
    expect(cleanPaintSpec({ c: "#abcdef", f: "marble" })).toEqual({ c: "#ABCDEF" });
    expect(cleanPaintSpec({ c: "#abcdef", f: "brick", c2: "#000000", sh: 9 })).toEqual({ c: "#ABCDEF", f: "brick", c2: "#000000", sh: 2.5 });
    expect(cleanPartPaint({ a: { c: "x" } })).toBeNull();
    expect(cleanFloorPaint({ n: { i: { c: "#FFFFFF" } }, z: { i: { c: "#FFFFFF" } } })).toEqual({ n: { i: { c: "#FFFFFF" } } });
    expect(cleanPart({ ...wall("w", 1, 1, 3, 0.15), paint: { b: { c: "#112233" } } }).paint).toEqual({ b: { c: "#112233" } });
    expect(cleanPart({ id: "d", floor_id: "f", kind: "door", label: "", pos_x: 1, pos_y: 0, width: 1, depth: 0.2, paint: { a: { c: "#112233" } } }).paint).toBeNull();   // ประตูไม่เก็บสี
  });
  it("ทา/ล้างหลายด้าน · ผนังรอบตึกในกับนอกแยกกัน", () => {
    const parts = [wall("w1", 0, 4, 10, 0.15)];
    const r = applyPaint({ wall_paint: null }, parts, [{ seg: "edge:n", face: "i" }, { seg: "edge:n", face: "o" }, { seg: "w1", face: "b" }], { c: "#FF0000" });
    expect(r.wall_paint).toEqual({ n: { i: { c: "#FF0000" }, o: { c: "#FF0000" } } });
    expect(r.parts.get("w1")).toEqual({ b: { c: "#FF0000" } });
    const r2 = applyPaint({ wall_paint: r.wall_paint }, [{ ...parts[0], paint: r.parts.get("w1") }], [{ seg: "edge:n", face: "o" }, { seg: "w1", face: "b" }], null);
    expect(r2.wall_paint).toEqual({ n: { i: { c: "#FF0000" } } });
    expect(r2.parts.get("w1")).toBeNull();
    expect(faceSpec({ wall_paint: r.wall_paint }, [], { seg: "edge:n", face: "i" })?.c).toBe("#FF0000");
    expect(usedPaintColors({ wall_paint: { s: { i: { c: "#111111", c2: "#222222", sh: 1 } } } }, [{ paint: { a: { c: "#111111" } } }])).toEqual(["#111111", "#222222"]);
  });
  it("ทั้งห้อง: ผนังกั้นแบ่ง 2 ห้อง → ทาห้องบน = ผนังรอบตึกฝั่งบน + ด้าน a ของผนังกั้น (ไม่ข้ามไปห้องล่าง)", () => {
    const parts = [wall("mid", 0, 4, 10, 0.15)];
    const fs = roomFaces(parts, 10, 8, { seg: "edge:n", face: "i" });
    const keys = fs.map((f) => `${f.seg}:${f.face}`).sort();
    expect(keys).toEqual(["edge:e:i", "edge:n:i", "edge:w:i", "mid:a"].sort());
    const low = roomFaces(parts, 10, 8, { seg: "mid", face: "b" }).map((f) => `${f.seg}:${f.face}`);
    expect(low).toContain("edge:s:i");
    expect(low).not.toContain("edge:n:i");
  });
  it("ด้านผนังกดได้ตอนใช้เครื่องมือ · แผ่นสีแปะผิวด้านที่ทา · สองสีแบ่งความสูง", () => {
    expect(parsePick("wf:edge:n:i")).toEqual({ kind: "wallface", id: "edge:n", face: "i" });
    expect(parsePick("wf:abc-123:b")).toEqual({ kind: "wallface", id: "abc-123", face: "b" });
    const tree = (extra: Partial<WhLayoutTree>): WhLayoutTree => ({ sites: [], buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 10, depth: 8, sort: 0 }], floors: [{ id: "f", building_id: "b", name: "1F", sort: 0 }], racks: [], zones: [], parts: [], items: [], ...extra } as unknown as WhLayoutTree);
    const o = { editable: true, stockZones: [], zoneFilter: null, fullWalls: true };
    const m0 = floorModel(tree({ parts: [wall("w1", 0, 4, 10, 0.15)] }), "f", { ...o, paintWalls: true });
    expect(m0.boxes.filter((b) => b.pick?.startsWith("wf:")).length).toBe(10);   // 4 รอบตึก × 2 + ผนังภายใน × 2
    const m = floorModel(tree({ floors: [{ id: "f", building_id: "b", name: "1F", sort: 0, wall_paint: { n: { i: { c: "#FF0000", f: "brick", c2: "#0000FF", sh: 1 } } } }], parts: [{ ...wall("w1", 0, 4, 10, 0.15), paint: { a: { c: "#00FF00" } } }] }), "f", o);
    expect(m.boxes.some((b) => b.color === "#FF0000" && b.tex === "brick" && b.z >= 1 - 1e-6 && b.y >= -0.001)).toBe(true);
    expect(m.boxes.some((b) => b.color === "#0000FF" && b.z === 0)).toBe(true);
    expect(m.boxes.some((b) => b.color === "#00FF00" && b.y < 4)).toBe(true);    // ด้าน a = ฝั่งเหนือของผนัง
    expect(m.boxes.some((b) => b.color === "#00FF00" && b.y >= 4.15 - 1e-6)).toBe(false);
  });
});

describe("ทาสีผนังด้านนอกตึก (หน้าสาขา)", () => {
  it("ด้านนอกที่ทา = แผ่นสีแปะหน้าตึกชั้นนั้น · ไม่ทา = ไม่มี", async () => {
    const { drawBuildingExterior } = await import("@/components/warehouse-3d/exterior");
    const b = { id: "b1", name: "A", pos_x: 0, pos_y: 0, width: 10, depth: 8 } as never;
    const run = (wall_paint: unknown) => {
      const out = { boxes: [], plates: [], labels: [], prisms: [] } as { boxes: { color: string; tex?: string; pick?: string }[]; plates: never[]; labels: never[]; prisms: never[] };
      drawBuildingExterior(b, [{ id: "f1", wall_paint }, { id: "f2" }] as never, () => [], { floorH: 3, sel: false, editable: false, night: false, lit: new Set() } as never, out as never);
      return out.boxes;
    };
    expect(run(null).some((x) => x.color === "#FF0000")).toBe(false);
    const bx = run({ s: { o: { c: "#FF0000", f: "brick" } } }).filter((x) => x.color === "#FF0000");
    expect(bx.length).toBeGreaterThan(0);
    expect(bx.every((x) => x.tex === "brick" && x.pick === "bf:f1")).toBe(true);
  });
});
