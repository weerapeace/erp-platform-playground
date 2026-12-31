import { describe, expect, it } from "vitest";
import { flowSceneToHtml } from "@/components/flowchart-board/export-html";
import { insertOnEdge } from "@/lib/action-kinds";
import { addCol, addRow, cleanNoteTable, delCol, delRow, gridFromText, newNoteTable, pasteGrid, resizeCol, tableFromText, tableToMarkdown, tableToText, tableWidths, toggleHead } from "@/lib/flow-note-table";
import { PROG_TYPED, applyPrograms, findProgram, programData, programView, rememberProgramName, type FlowProgram } from "@/lib/flow-programs";
import { flowClipText, makeFlowNode, parseFlowScene, type FlowScene } from "@/lib/flowchart";

const t = (th: string) => th, en = (_: string, e: string) => e;
const ID = "11111111-1111-4111-8111-111111111111";
const P: FlowProgram = { id: ID, kind: "nas", name: "ตัดพื้น", name_en: "Cutter", url: null, nas_path: "Z:\\P", platform: "Windows", version: "1.2", howto: null, howto_en: null, howto_url: null };
const scene = (...nodes: FlowScene["nodes"]): FlowScene => ({ kind: "flowchart", v: 1, nodes, edges: [] });

describe("กล่องโปรแกรม", () => {
  it("โปรแกรมในระบบ: ชื่อ/รุ่นล่าสุด + โน้ต + ภาษาอังกฤษ", () => {
    const d = programData({ key: ID, name: "ชื่อเก่า", icon: "i:device-desktop" }, "ใช้ตัดรูป");
    expect(programView(d, [P], [], t)).toMatchObject({ title: "ตัดพื้น", own: "ใช้ตัดรูป", sub: "Windows v1.2", gone: false });
    expect(programView(d, [P], [], en).title).toBe("Cutter");
    expect(programView(d, [], [], t)).toMatchObject({ title: "ชื่อเก่า", gone: true, program: null });
    expect(programView(d, null, null, t)).toMatchObject({ title: "ชื่อเก่า", gone: false });
  });
  it("พิมพ์ชื่อเอง = โปรแกรมภายนอก · จำชื่อ: ไม่ซ้ำ · กู้จากถังขยะ", () => {
    expect(programView(programData({ key: PROG_TYPED, name: "Canva", icon: "i:apps" }), [P], [], t)).toMatchObject({ title: "Canva", own: "", sub: "โปรแกรมภายนอก" });
    const a = rememberProgramName([], " Canva ");
    expect(a.changed).toBe(true); expect(a.kind.name).toBe("Canva");
    expect(rememberProgramName(a.kinds, "canva")).toMatchObject({ changed: false, kind: { key: a.kind.key } });
    const b = rememberProgramName([{ ...a.kind, hidden: true }], "CANVA");
    expect(b.changed).toBe(true); expect(b.kinds[0].hidden).toBeUndefined(); expect(b.kinds).toHaveLength(1);
    expect(findProgram([P], "cutter")?.id).toBe(ID);
  });
  it("บันทึกแล้วเปิดใหม่ไม่หาย · ค่าแปลกถูกทิ้ง · ลงรูปได้", () => {
    const n = makeFlowNode("program", { x: 0, y: 0 }, t, programData({ key: ID, name: "ตัดพื้น", icon: "i:apps" }, "โน้ต"));
    const s = parseFlowScene(JSON.parse(JSON.stringify(scene(n))))!;
    expect(s.nodes[0].data).toMatchObject({ prog: ID, kindLabel: "ตัดพื้น", label: "โน้ต", icon: "i:apps" });
    expect(parseFlowScene(scene({ ...n, data: { ...n.data, prog: "<x>" } }))!.nodes[0].data.prog).toBeUndefined();
    const html = flowSceneToHtml(applyPrograms(s, [P], [], t)).html;
    expect(html).toContain("ตัดพื้น"); expect(html).toContain("Windows v1.2"); expect(html).toContain("โน้ต");
  });
  it("แทรกกลางเส้นได้", () => {
    const a = makeFlowNode("step", { x: 0, y: 0 }, t), b = makeFlowNode("step", { x: 400, y: 0 }, t);
    const s: FlowScene = { ...scene(a, b), edges: [{ id: "e", source: a.id, target: b.id } as FlowScene["edges"][number]] };
    const p = makeFlowNode("program", { x: 200, y: 0 }, t, programData({ key: PROG_TYPED, name: "X", icon: "i:apps" }));
    const r = insertOnEdge(s, "e", p, { x: 200, y: 0 })!;
    expect(r.center.x).toBeGreaterThan(a.position.x + a.width); expect(r.center.x).toBeLessThan(b.position.x + b.width + (r.moved[b.id]?.x ?? 0)); expect(r.edges).toHaveLength(2);
  });
});

describe("ตารางในโน้ต", () => {
  const T = { head: true as const, rows: [["a", "b"], ["1", "2"]] };
  it("เพิ่ม/ลบ แถว คอลัมน์ หัว · ตัวสุดท้ายลบไม่ได้", () => {
    expect(addRow(T, 0).rows).toEqual([["a", "b"], ["", ""], ["1", "2"]]);
    expect(addCol(T, 0).rows[0]).toEqual(["a", "", "b"]);
    expect(delRow(T, 0).rows).toEqual([["1", "2"]]);
    expect(delCol(T, 1).rows).toEqual([["a"], ["1"]]);
    expect(delRow({ rows: [["x"]] }, 0).rows).toHaveLength(1);
    expect(toggleHead(T).head).toBeUndefined();
    expect(T.rows).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("ความกว้างรวม 100 เสมอ และไม่แคบเกิน", () => {
    const r = resizeCol(T, 0, -90);
    expect(tableWidths(r)).toEqual([8, 92]);
    expect(resizeCol(T, 1, 10)).toBe(T);
    expect(tableWidths(addCol(r, 1)).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0);
  });
  it("วางจาก Excel: มี TAB = ตาราง · ประโยคมีจุลภาค = ไม่ใช่", () => {
    expect(gridFromText("a,b,c\nd,e,f")).toBeNull();
    expect(gridFromText("- ข้อหนึ่ง\n- ข้อสอง")).toBeNull();
    expect(tableFromText("ชื่อ\tราคา\nกระเป๋า\t100\n")!.table).toMatchObject({ head: true, rows: [["ชื่อ", "ราคา"], ["กระเป๋า", "100"]] });
    expect(pasteGrid(T, 1, 1, [["x", "y"], ["z", "w"]]).table.rows).toEqual([["a", "b", ""], ["1", "x", "y"], ["", "z", "w"]]);
    expect(pasteGrid(T, 0, 9, [["1", "2"]]).cut).toBe(true);
  });
  it("ข้อมูลเสีย/ใหญ่เกินถูกตัด · เก็บเฉพาะโน้ต · รอดตอนโหลด", () => {
    expect(cleanNoteTable({ rows: [] })).toBeNull(); expect(cleanNoteTable("x")).toBeNull();
    expect(cleanNoteTable({ rows: [["a"], ["b", 3]], w: [1] })).toEqual({ rows: [["a", ""], ["b", ""]] });
    expect(cleanNoteTable({ rows: Array(99).fill(Array(20).fill("x")) })!.rows).toHaveLength(60);
    const n = makeFlowNode("note", { x: 0, y: 0 }, t, { label: "", table: T });
    expect(parseFlowScene(scene(n))!.nodes[0].data.table).toEqual(T);
    expect(parseFlowScene(scene({ ...n, type: "step" }))!.nodes[0].data.table).toBeUndefined();
    expect(newNoteTable(t).rows).toHaveLength(3);
  });
  it("ลงรูป (กันโค้ดแฝง) · คัดลอกเป็นข้อความ · Markdown", () => {
    const n = makeFlowNode("note", { x: 0, y: 0 }, t, { label: "หัวโน้ต", table: { rows: [["<b>x</b>", "y|z"]] } });
    const html = flowSceneToHtml(scene(n)).html;
    expect(html).toContain("<table"); expect(html).toContain("&lt;b&gt;x"); expect(html).not.toContain("<b>x</b>");
    expect(tableToText(T)).toBe("a\tb\n1\t2");
    expect(flowClipText({ kind: "flowchart-clip", v: 1, nodes: [n], edges: [] })).toContain("y|z");
    expect(tableToMarkdown(T)).toBe("| a | b |\n| --- | --- |\n| 1 | 2 |");
    expect(tableToMarkdown({ rows: [["y|z"]] })).toContain("y\\|z");
  });
});
