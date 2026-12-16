import { describe, expect, it } from "vitest";
import { cleanWfFx, cleanWfLayout } from "@/lib/workflow-canvas";
import { cleanWfFlow, cleanWfInk, inkPath, itemsToText, textToItems, thinInk, wfArrowPath, wfBoxRef, wfDropRefs, wfEndOf, wfHasArrow, wfNoteRef, wfPageEnd, wfParseClip, wfClipOf, wfSearch } from "@/lib/workflow-canvas-draw";
import { applyBoardOps, summarizeBoard } from "@/lib/flowchart-voice";
import { markdownToBoardOps } from "@/lib/flowchart-markdown";

const node = (id: string, x = 0, y = 0) => ({ id, type: "step", position: { x, y }, width: 170, height: 64, data: { label: id } });

describe("workflow canvas drawing layer", () => {
  it("old layouts without flow/ink still load", () => {
    const l = cleanWfLayout({ pos: { draft: { x: 1, y: 2 } } });
    expect(l.flow.nodes).toEqual([]);
    expect(l.flow.edges).toEqual([]);
    expect(l.ink).toEqual([]);
  });

  it("keeps flow nodes and arrows to step boxes / notes / pages, drops broken ones", () => {
    const f = cleanWfFlow({ kind: "flowchart", v: 1, nodes: [node("n-a"), node("n-b", 300)], edges: [
      { id: "e1", source: "n-a", target: wfBoxRef("draft"), label: "" },
      { id: "e2", source: wfNoteRef("x1"), target: "n-b", label: "" },
      { id: "e3", source: "n-a", target: "n-missing", label: "" },
    ] });
    expect(f.nodes.map((n) => n.id)).toEqual(["n-a", "n-b"]);
    expect(f.edges.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(cleanWfFlow("junk").nodes).toEqual([]);
  });

  it("reads arrow ends", () => {
    expect(wfEndOf("n-a")).toEqual({ kind: "flow", id: "n-a" });
    expect(wfEndOf(wfBoxRef("draft"))).toEqual({ kind: "box", key: "draft" });
    expect(wfEndOf(wfNoteRef("x"))).toEqual({ kind: "note", id: "x" });
    expect(wfEndOf(wfPageEnd("p1"))).toEqual({ kind: "page", id: "p1" });
  });

  it("removing an item drops its arrows", () => {
    const f = cleanWfFlow({ kind: "flowchart", v: 1, nodes: [node("n-a"), node("n-b")], edges: [{ id: "e1", source: "n-a", target: "n-b", label: "" }] });
    const g = wfDropRefs(f, ["n-a"]);
    expect(g.nodes.map((n) => n.id)).toEqual(["n-b"]);
    expect(g.edges).toEqual([]);
    expect(wfHasArrow(f.edges, "n-b", "n-a")).toBe(true);
  });

  it("cleans pen lines", () => {
    const ink = cleanWfInk([{ id: "k1", pts: [0, 0, 10, 10, 20, "x"], color: "#ff0000", w: 99 }, { id: "k2", pts: [1, 1] }, { id: "bad id!", pts: [0, 0, 5, 5] }]);
    expect(ink).toEqual([{ id: "k1", pts: [0, 0, 10, 10], color: "#ff0000", w: 24 }]);
    expect(thinInk([0, 0, 1, 1, 2, 2, 10, 10])).toEqual([0, 0, 10, 10]);
    expect(inkPath([0, 0, 10, 10, 20, 0])).toMatch(/^M0 0 Q10 10 15 5 L20 0$/);
  });

  it("draws arrows in three styles", () => {
    const a = { x: 0, y: 0, w: 100, h: 50 }, b = { x: 300, y: 0, w: 100, h: 50 };
    expect(wfArrowPath(a, b, "straight").d).toBe("M104 25 L296 25");
    expect(wfArrowPath(a, b, "step").d).toBe("M104 25 H200 V25 H296");
    expect(wfArrowPath(a, b, "curve").d.startsWith("M104 25 C")).toBe(true);
  });

  it("searches labels case-insensitively", () => {
    const items = [{ kind: "box" as const, id: "a", label: "รอตรวจ Photo", x: 0, y: 0, w: 1, h: 1 }, { kind: "note" as const, id: "b", label: "อื่น", x: 0, y: 0, w: 1, h: 1 }];
    expect(wfSearch("photo", items).map((h) => h.id)).toEqual(["a"]);
    expect(wfSearch("  ", items)).toEqual([]);
  });

  it("copy → paste gives new ids and keeps inner arrows", () => {
    const f = cleanWfFlow({ kind: "flowchart", v: 1, nodes: [node("n-a"), node("n-b", 200)], edges: [{ id: "e1", source: "n-a", target: "n-b", label: "ใช่" }] });
    let i = 0;
    const r = wfParseClip(wfClipOf(f, ["n-a", "n-b"]), { x: 1000, y: 500 }, () => `new${++i}`);
    expect(r && "scene" in r).toBe(true);
    if (r && "scene" in r) {
      expect(r.scene.nodes.map((n) => n.id)).toEqual(["new1", "new2"]);
      expect(r.scene.nodes[0].position).toEqual({ x: 1000, y: 500 });
      expect(r.scene.edges[0]).toMatchObject({ source: "new1", target: "new2", label: "ใช่" });
    }
    const txt = wfParseClip("- ซื้อผ้า\n- ตัด\n", { x: 0, y: 0 }, () => "x");
    expect(txt && "lines" in txt ? txt.lines : null).toEqual(["ซื้อผ้า", "ตัด"]);
  });

  it("list items round-trip through the text editor", () => {
    const items = [{ id: "i1", text: "นับ", done: true }, { id: "i2", text: "ถ่ายรูป", lv: 1 as const }];
    const text = itemsToText(items);
    expect(text).toBe("[x] นับ\n  ถ่ายรูป");
    const back = textToItems(`${text}\nใหม่`, items, () => "i3");
    expect(back).toEqual([{ id: "i1", text: "นับ", done: true }, { id: "i2", text: "ถ่ายรูป", lv: 1 }, { id: "i3", text: "ใหม่" }]);
  });

  it("works with the shared voice / md importer (same scene format)", () => {
    const base = cleanWfFlow({ kind: "flowchart", v: 1, nodes: [], edges: [] });
    const { summary, refs } = summarizeBoard(base);
    const md = markdownToBoardOps("# ตรวจของ\n- นับจำนวน\n- เช็กตำหนิ\n\n# ส่งคืนร้าน\n\nตรวจของ -> ส่งคืนร้าน", summary);
    expect(md.ops.length).toBeGreaterThan(0);
    const r = applyBoardOps(base, md.ops, refs, { by: "", center: { x: 0, y: 0 } });
    expect(r.scene.nodes.length).toBeGreaterThanOrEqual(2);
    // ผลลัพธ์ผ่านตัวกรองของแคนวาสได้ครบ
    expect(cleanWfFlow(r.scene).nodes.length).toBe(r.scene.nodes.length);
  });

  it("keeps only valid per-item animations", () => {
    expect(cleanWfFx({ "b:draft": "pulse", "f:n-a": "bounce", "n:x": "nope", "zz:1": "glow", "p:p1": "shake" })).toEqual({ "b:draft": "pulse", "f:n-a": "bounce", "p:p1": "shake" });
    expect(cleanWfFx([1, 2])).toEqual({});
    expect(cleanWfLayout({ fx: { "f:n-a": "glow" } }).fx).toEqual({ "f:n-a": "glow" });
  });
});

describe("เส้นสถานะ: หน้าตาที่ตั้งเอง (est/edef)", () => {
  it("เก็บเฉพาะค่าที่ถูกต้อง และคืนค่าเริ่มต้นเมื่อไม่ได้ตั้ง", async () => {
    const { wfEdgeStyleOf } = await import("@/lib/workflow-canvas");
    const lay = cleanWfLayout({ est: { "a>b": { an: "dash", sp: 2, c: "#2563eb" }, "bad key!": { an: "dots" }, "c>d": { an: "zzz", sp: 9 } }, edef: { sys: { an: "none" }, draw: "off" } });
    expect(lay.est).toEqual({ "a>b": { an: "dash", sp: 2, c: "#2563eb" } });
    expect(lay.edef).toEqual({ sys: { an: "none" }, draw: "off" });
    expect(wfEdgeStyleOf(lay, "a", "b")).toMatchObject({ an: "dash", sp: 2 });
    expect(wfEdgeStyleOf(lay, "x", "y")).toMatchObject({ an: "none", sp: 1 });
  });
});
