import { describe, expect, it } from "vitest";
import { EMPTY_TOOLBOX_CFG, moveToolSlot, parseToolboxCfg, toolboxSlots } from "@/lib/board-kit";

const groups = [
  { key: "nav", tools: [{ key: "select", stack: "pick" }, { key: "hand", stack: "pick" }, { key: "fit", stack: "zoom" }, { key: "zin", stack: "zoom" }] },
  { key: "add", tools: [{ key: "note" }, { key: "frame" }] },
];

describe("แถบเครื่องมือแบบ Photoshop", () => {
  it("รวมเครื่องมือ stack เดียวกันเป็นปุ่มเดียว", () => {
    const g = toolboxSlots(groups, EMPTY_TOOLBOX_CFG);
    expect(g.map((x) => x.slots.map((s) => s.id))).toEqual([["s:pick", "s:zoom"], ["note", "frame"]]);
    expect(g[0].slots[1].tools.map((t) => t.key)).toEqual(["fit", "zin"]);
  });
  it("ซ่อนเครื่องมือ · ซ่อนทั้งกลุ่ม = กลุ่มหาย · หน้าแก้แถบยังเห็นครบ", () => {
    const cfg = { ...EMPTY_TOOLBOX_CFG, hidden: ["hand", "note", "frame"] };
    const g = toolboxSlots(groups, cfg);
    expect(g.length).toBe(1);
    expect(g[0].slots[0].tools.map((t) => t.key)).toEqual(["select"]);
    expect(toolboxSlots(groups, cfg, { includeHidden: true }).length).toBe(2);
  });
  it("เรียงลำดับตาม order + เลื่อนขึ้นลงในกลุ่ม", () => {
    const all = toolboxSlots(groups, EMPTY_TOOLBOX_CFG);
    const order = moveToolSlot(all, "frame", -1);
    expect(order).toEqual(["s:pick", "s:zoom", "frame", "note"]);
    expect(toolboxSlots(groups, { ...EMPTY_TOOLBOX_CFG, order })[1].slots.map((s) => s.id)).toEqual(["frame", "note"]);
    expect(moveToolSlot(all, "s:pick", -1)).toEqual(["s:pick", "s:zoom", "note", "frame"]);
  });
  it("อ่านค่าที่จำไว้อย่างปลอดภัย", () => {
    expect(parseToolboxCfg(null)).toBeNull();
    expect(parseToolboxCfg({ hidden: ["a", 3, "a", "bad key!"], torn: [{ id: "s:zoom", x: 10.4, y: -5 }, { id: "s:zoom", x: 1, y: 1 }, { id: "x" }] }))
      .toEqual({ hidden: ["a"], order: [], torn: [{ id: "s:zoom", x: 10, y: 0 }] });
  });
});
