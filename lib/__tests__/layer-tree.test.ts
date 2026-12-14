import { describe, expect, it } from "vitest";
import {
  applyLayerPlan, displayList, groupKey, layerHotkey, layerRows, LAYER_END, pickLayers,
  planGroup, planMove, planStep, planUngroup, type LayerNode, type LayerPlan,
} from "@/lib/layer-tree";

// ข้อมูลเรียงแบบผืน: ตัวแรก = ล่างสุด
const n = (id: string, groupId?: string): LayerNode => ({ id, groupId });
/** ลำดับบน→ล่างพร้อมกลุ่ม อ่านง่ายในเทสต์ เช่น "a b(g1) c(g1)" */
const show = (nodes: LayerNode[], plan: LayerPlan | null) => {
  if (!plan) return null;
  const next = plan.order.map((id) => ({ id, groupId: plan.groupOf[id] }));
  void nodes;
  return [...next].reverse().map((x) => (x.groupId ? `${x.id}(${x.groupId})` : x.id)).join(" ");
};

// บน→ล่าง: a · [g1: b c d] · e · f
const base = [n("f"), n("e"), n("d", "g1"), n("c", "g1"), n("b", "g1"), n("a")];

describe("displayList / layerRows", () => {
  it("แสดงบน→ล่าง สมาชิกกลุ่มติดกัน", () => {
    expect(displayList(base).map((d) => d.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
  it("ข้อมูลเก่าที่สมาชิกกลุ่มไม่ติดกัน = รวมไว้ที่ตัวบนสุด", () => {
    const nodes = [n("x", "g"), n("y"), n("z", "g")];
    expect(displayList(nodes).map((d) => d.id)).toEqual(["z", "x", "y"]);
  });
  it("หัวกลุ่ม + สมาชิก · พับแล้วเหลือหัวกลุ่ม", () => {
    expect(layerRows(base).map((r) => r.key)).toEqual(["a", "g:g1", "b", "c", "d", "e", "f"]);
    expect(layerRows(base, new Set(["g1"])).map((r) => r.key)).toEqual(["a", "g:g1", "e", "f"]);
    const g = layerRows(base).find((r) => r.kind === "group")!;
    expect(g.ids).toEqual(["b", "c", "d"]);
  });
});

describe("pickLayers", () => {
  const rows = layerRows(base);
  it("กดเฉย ๆ = เลือกแถวเดียว · กดหัวกลุ่ม = ทุกสมาชิก", () => {
    expect([...pickLayers(rows, new Set(["a"]), "e")]).toEqual(["e"]);
    expect([...pickLayers(rows, new Set(), groupKey("g1"))].sort()).toEqual(["b", "c", "d"]);
  });
  it("Ctrl = เพิ่ม/เอาออก", () => {
    expect([...pickLayers(rows, new Set(["a"]), "e", { toggle: true })].sort()).toEqual(["a", "e"]);
    expect([...pickLayers(rows, new Set(["a", "e"]), "e", { toggle: true })]).toEqual(["a"]);
  });
  it("Shift = ทั้งช่วงจากแถวที่กดล่าสุด", () => {
    const r = pickLayers(layerRows(base, new Set(["g1"])), new Set(["a"]), "e", { shift: true, anchor: "a" });
    expect([...r].sort()).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("planMove", () => {
  it("ลากชิ้นนอกกลุ่มไปไว้ใต้ชิ้นอื่น", () => {
    expect(show(base, planMove(base, ["a"], { key: "f", where: "below" }))).toBe("b(g1) c(g1) d(g1) e f a");
  });
  it("ลากชิ้นไปวางกลางหัวกลุ่ม = เข้ากลุ่ม (บนสุดของกลุ่ม)", () => {
    expect(show(base, planMove(base, ["e"], { key: groupKey("g1"), where: "inside" }))).toBe("a e(g1) b(g1) c(g1) d(g1) f");
  });
  it("วางข้างสมาชิกกลุ่ม = เข้ากลุ่ม · วางข้างชิ้นนอกกลุ่ม = ออกจากกลุ่ม", () => {
    expect(show(base, planMove(base, ["f"], { key: "c", where: "below" }))).toBe("a b(g1) c(g1) f(g1) d(g1) e");
    expect(show(base, planMove(base, ["c"], { key: "a", where: "above" }))).toBe("c a b(g1) d(g1) e f");
  });
  it("วางเหนือ/ใต้หัวกลุ่ม = นอกกลุ่ม ไม่ผ่ากลางกลุ่ม", () => {
    expect(show(base, planMove(base, ["f"], { key: groupKey("g1"), where: "above" }))).toBe("a f b(g1) c(g1) d(g1) e");
    expect(show(base, planMove(base, ["a"], { key: groupKey("g1"), where: "below" }))).toBe("b(g1) c(g1) d(g1) a e f");
  });
  it("ลากทั้งกลุ่ม = กลุ่มยังอยู่", () => {
    expect(show(base, planMove(base, ["b", "c", "d"], { key: "f", where: "below" }))).toBe("a e f b(g1) c(g1) d(g1)");
  });
  it("ลากหลายชิ้นที่เลือก (ข้ามกลุ่ม) ไปล่างสุด · กลุ่มเหลือตัวเดียว = ยุบ", () => {
    expect(show(base, planMove(base, ["a", "b", "c"], { key: LAYER_END, where: "below" }))).toBe("d e f a b c");
  });
  it("วางบนตัวเอง / ไม่เปลี่ยน = null", () => {
    expect(planMove(base, ["a"], { key: "a", where: "below" })).toBeNull();
    expect(planMove(base, ["a"], { key: groupKey("g1"), where: "above" })).toBeNull();
    expect(planMove(base, ["b", "c", "d"], { key: groupKey("g1"), where: "inside" })).toBeNull();
  });
});

describe("planGroup / planUngroup", () => {
  it("จัดกลุ่มไว้ตรงชิ้นบนสุดที่เลือก", () => {
    expect(show(base, planGroup(base, ["a", "f"], "g2"))).toBe("a(g2) f(g2) b(g1) c(g1) d(g1) e");
  });
  it("ตำแหน่งกลางกลุ่มอื่น = ไปไว้เหนือกลุ่มนั้น (ไม่ผ่ากลุ่ม)", () => {
    expect(show(base, planGroup(base, ["c", "e"], "g2"))).toBe("a c(g2) e(g2) b(g1) d(g1) f");
  });
  it("น้อยกว่า 2 ชิ้น = null", () => {
    expect(planGroup(base, ["a"], "g2")).toBeNull();
  });
  it("แยกกลุ่มที่มีชิ้นที่เลือก ลำดับเดิม", () => {
    expect(show(base, planUngroup(base, ["c"]))).toBe("a b c d e f");
    expect(planUngroup(base, ["a"])).toBeNull();
  });
});

describe("planStep", () => {
  it("ชิ้นนอกกลุ่มข้ามกลุ่มทั้งก้อน", () => {
    expect(show(base, planStep(base, "e", "up"))).toBe("a e b(g1) c(g1) d(g1) f");
    expect(show(base, planStep(base, "a", "down"))).toBe("b(g1) c(g1) d(g1) a e f");
  });
  it("ชิ้นในกลุ่มเลื่อนในกลุ่ม · สุดขอบ = ออกนอกกลุ่ม", () => {
    expect(show(base, planStep(base, "c", "up"))).toBe("a c(g1) b(g1) d(g1) e f");
    expect(show(base, planStep(base, "b", "up"))).toBe("a b c(g1) d(g1) e f");
    expect(show(base, planStep(base, "d", "down"))).toBe("a b(g1) c(g1) d e f");
  });
  it("หัวกลุ่ม ขึ้น/บนสุด/ล่างสุด", () => {
    expect(show(base, planStep(base, groupKey("g1"), "up"))).toBe("b(g1) c(g1) d(g1) a e f");
    expect(show(base, planStep(base, groupKey("g1"), "bottom"))).toBe("a e f b(g1) c(g1) d(g1)");
    expect(planStep(base, "a", "top")).toBeNull();
    expect(planStep(base, "f", "down")).toBeNull();
  });
});

describe("applyLayerPlan", () => {
  it("เรียงข้อมูลจริง + เปลี่ยนกลุ่มเฉพาะตัวที่เปลี่ยน (ตัวอื่นเป็นตัวเดิม)", () => {
    type El = { id: string; group?: string; w: number };
    const els: El[] = [{ id: "f", w: 1 }, { id: "e", w: 2 }, { id: "d", group: "g1", w: 3 }, { id: "c", group: "g1", w: 4 }, { id: "b", group: "g1", w: 5 }, { id: "a", w: 6 }];
    const plan = planMove(base, ["e"], { key: groupKey("g1"), where: "inside" })!;
    const out = applyLayerPlan(els, (x) => x.id, (x) => x.group, plan, (x, g) => ({ ...x, group: g ?? undefined }));
    expect(out.map((x) => x.id)).toEqual(["f", "d", "c", "b", "e", "a"]);
    expect(out.find((x) => x.id === "e")!.group).toBe("g1");
    expect(out.find((x) => x.id === "f")).toBe(els[0]);
  });
});

describe("layerHotkey", () => {
  it("Ctrl+G / Ctrl+Shift+G", () => {
    expect(layerHotkey({ ctrlKey: true, metaKey: false, shiftKey: false }, "g")).toBe("group");
    expect(layerHotkey({ ctrlKey: false, metaKey: true, shiftKey: true }, "g")).toBe("ungroup");
    expect(layerHotkey({ ctrlKey: false, metaKey: false, shiftKey: false }, "g")).toBeNull();
  });
});
