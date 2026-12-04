import { describe, expect, it } from "vitest";
import { applyBoardOps, arrangePositions, cleanBoardSummary, describeBoardOps, normalizeBoardOps, summarizeBoard } from "@/lib/flowchart-voice";
import type { FlowScene } from "@/lib/flowchart";

const scene: FlowScene = {
  kind: "flowchart", v: 1,
  nodes: [
    { id: "n-a", type: "step", position: { x: 0, y: 0 }, width: 170, height: 64, data: { label: "รับของเข้าโกดัง" } },
    { id: "n-b", type: "todo", position: { x: 300, y: 0 }, width: 220, height: 120, data: { label: "ตรวจของ", items: [{ id: "i1", text: "นับจำนวน" }, { id: "i2", text: "เช็กตำหนิ" }] } },
  ],
  edges: [],
};
const center = { x: 200, y: 200 };

describe("summarizeBoard", () => {
  it("ให้ชื่อเล่น + ข้อ + กล่องที่เลือกขึ้นก่อน", () => {
    const { summary, refs } = summarizeBoard(scene, ["n-b"]);
    expect(summary.nodes[0]).toMatchObject({ ref: "b1", label: "ตรวจของ", sel: true });
    expect(summary.nodes[0].items?.map((i) => i.ref)).toEqual(["b1.1", "b1.2"]);
    expect(refs.nodes.b2).toBe("n-a");
    expect(refs.items["b1.2"]).toEqual({ node: "n-b", item: "i2" });
  });
  it("cleanBoardSummary ตัดค่าแปลก", () => {
    const s = cleanBoardSummary({ nodes: [{ ref: "b1", kind: "step", label: "x" }, { ref: "evil", label: "y" }], edges: [{ from: "b1", to: "b9" }] });
    expect(s.nodes.map((n) => n.ref)).toEqual(["b1"]);
    expect(s.edges).toEqual([]);
  });
});

describe("normalizeBoardOps", () => {
  const { summary } = summarizeBoard(scene);   // b1 = รับของ · b2 = ตรวจของ (b2.1 b2.2)
  it("รับคำสั่งที่ ref ถูก · ทิ้ง ref มั่ว", () => {
    const r = normalizeBoardOps({ say: "ok", ops: [
      { op: "add_node", ref: "new1", kind: "todo", label: "ส่งคืนร้าน", items: ["โทรร้าน", { text: "ถ่ายรูป", lv: 1 }] },
      { op: "connect", from: "b2.2", to: "new1" },
      { op: "connect", from: "new1.2", to: "b1" },
      { op: "connect", from: "b9", to: "b1" },
      { op: "check", item: "b2.1" },
      { op: "delete", node: "new1" },
      { op: "recolor", node: "b1", color: "pink" },
    ] }, summary);
    expect(r.ops.map((o) => o.op)).toEqual(["add_node", "connect", "connect", "check"]);
    expect(r.dropped).toBe(3);
  });
  it("add_items ได้เฉพาะกล่องรายการ", () => {
    const r = normalizeBoardOps({ ops: [{ op: "add_items", node: "b1", items: ["x"] }, { op: "add_items", node: "b2", items: ["y"] }] }, summary);
    expect(r.ops).toEqual([{ op: "add_items", node: "b2", items: [{ text: "y" }] }]);
  });
  it("ไม่มีคำสั่ง = say บอกให้พูดใหม่", () => {
    expect(normalizeBoardOps({}, summary).say).toContain("ยังไม่เข้าใจ");
  });
});

describe("applyBoardOps", () => {
  it("เพิ่มกล่อง + ข้อ + เชื่อมจากข้อ + ติ๊ก (ของเดิมไม่ถูกแก้)", () => {
    const { summary, refs } = summarizeBoard(scene);
    const { ops } = normalizeBoardOps({ ops: [
      { op: "add_node", ref: "new1", kind: "step", label: "ส่งคืนร้าน", color: "rose" },
      { op: "connect", from: "b2.2", to: "new1" },
      { op: "add_items", node: "b2", items: ["ถ่ายรูป"] },
      { op: "check", item: "b2.1", done: true },
      { op: "rename", node: "b1", label: "รับของ" },
    ] }, summary);
    const r = applyBoardOps(scene, ops, refs, { by: "ทดสอบ", center });
    expect(r.added).toHaveLength(1);
    const added = r.scene.nodes.find((n) => n.id === r.added[0])!;
    expect(added.data).toMatchObject({ label: "ส่งคืนร้าน", color: "rose" });
    expect(added.position.x).toBeGreaterThan(300);   // วางทางขวาของกล่องต้นเส้น
    expect(r.scene.edges[0]).toMatchObject({ source: "n-b", sourceHandle: "i:i2", target: added.id });
    const todo = r.scene.nodes.find((n) => n.id === "n-b")!;
    expect(todo.data.items?.map((i) => i.text)).toContain("ถ่ายรูป");
    expect(todo.data.items?.find((i) => i.id === "i1")?.done).toBe(true);
    expect(r.changed.sort()).toEqual(["n-a", "n-b"]);
    expect(scene.nodes[1].data.items).toHaveLength(2);   // ฉากเดิมไม่ถูกแก้ (ย้อนกลับได้)
    expect(describeBoardOps(ops, summary)[1]).toContain("เช็กตำหนิ");
  });
  it("เชื่อมจากข้อของกล่องใหม่ (new1.2)", () => {
    const { summary, refs } = summarizeBoard(scene);
    const { ops } = normalizeBoardOps({ ops: [
      { op: "add_node", ref: "new1", kind: "todo", label: "x", items: ["a", "b"] },
      { op: "connect", from: "new1.2", to: "b1" },
    ] }, summary);
    const r = applyBoardOps(scene, ops, refs, { by: "", center });
    const n = r.scene.nodes.find((x) => x.id === r.added[0])!;
    expect(r.scene.edges[0]).toMatchObject({ source: n.id, sourceHandle: `i:${n.data.items![1].id}`, target: "n-a" });
  });
  it("ลบกล่อง = ลบเส้นที่ต่ออยู่ด้วย · ลบข้อ = ลบเส้นของข้อ", () => {
    const s2: FlowScene = { ...scene, edges: [{ id: "e1", source: "n-a", target: "n-b", sourceHandle: "r", targetHandle: "l", label: "" }, { id: "e2", source: "n-b", target: "n-a", sourceHandle: "i:i1", targetHandle: "l", label: "" }] };
    const { summary, refs } = summarizeBoard(s2);
    const r1 = applyBoardOps(s2, normalizeBoardOps({ ops: [{ op: "delete", node: "b1" }] }, summary).ops, refs, { by: "", center });
    expect(r1.removed).toEqual(["n-a"]); expect(r1.scene.edges).toEqual([]);
    const r2 = applyBoardOps(s2, normalizeBoardOps({ ops: [{ op: "remove_item", item: "b2.1" }] }, summary).ops, refs, { by: "", center });
    expect(r2.scene.edges.map((e) => e.id)).toEqual(["e1"]);
  });
});

describe("arrangePositions", () => {
  it("เรียงตามเส้น ซ้าย → ขวา", () => {
    const p = arrangePositions([{ id: "a", w: 100, h: 50, x: 500, y: 0 }, { id: "b", w: 100, h: 50, x: 0, y: 0 }, { id: "c", w: 100, h: 50, x: 200, y: 300 }],
      [{ source: "a", target: "b" }, { source: "b", target: "c" }], "row");
    expect(p.get("a")!.x).toBeLessThan(p.get("b")!.x);
    expect(p.get("b")!.x).toBeLessThan(p.get("c")!.x);
  });
  it("เส้นวนไม่ค้าง", () => {
    const p = arrangePositions([{ id: "a", w: 100, h: 50, x: 0, y: 0 }, { id: "b", w: 100, h: 50, x: 0, y: 0 }], [{ source: "a", target: "b" }, { source: "b", target: "a" }], "column");
    expect(p.size).toBe(2);
  });
});
