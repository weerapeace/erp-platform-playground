import { describe, expect, it } from "vitest";
import { apply, inv, mul, parseTransform, pathBounds, shapeToPath, xfBox, type Mat } from "@/lib/vector-editor/geometry";
import { CommandHistory } from "@/lib/vector-editor/command-history";
import { EDITOR_SHORTCUTS, matchShortcut, shortcutLabel } from "@/lib/vector-editor/shortcuts";
import { benchVerdict, fpsOf, makeBenchSvg, median } from "@/lib/vector-editor/bench-gen";

const close = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;
const key = (k: string, code: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
  ({ key: k, code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe("geometry", () => {
  it("parseTransform รายการหลายคำสั่ง + rotate รอบจุด", () => {
    const m = parseTransform("translate(10 20) scale(2)");
    expect(apply(m, 1, 1)).toEqual([12, 22]);
    const r = parseTransform("rotate(90 10 10)");
    const [x, y] = apply(r, 20, 10);
    expect(close(x, 10) && close(y, 20)).toBe(true);
  });
  it("inv × m = เมทริกซ์เดิม", () => {
    const m: Mat = [2, 0.5, -0.3, 1.5, 7, -4];
    const p = mul(inv(m), m);
    expect(p.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 0, 0, 1, 0, 0]);
  });
  it("pathBounds คำสั่งสัมพัทธ์ + H/V + นับจุด", () => {
    const b = pathBounds("M10 10 h20 v30 l-20 0 z");
    expect(b.box).toEqual([10, 10, 30, 40]);
    expect(b.nodes).toBe(4);
  });
  it("pathBounds โค้งเบซิเยร์ใช้จุดสุดจริง ไม่ใช่จุดควบคุม", () => {
    const b = pathBounds("M0 0 C0 100 100 100 100 0");
    expect(close(b.box[3], 75, 1e-6)).toBe(true);   // จุดควบคุมสูง 100 แต่เส้นจริงสูงแค่ 75
  });
  it("shapeToPath rect/circle/polygon", () => {
    const at = (o: Record<string, string>) => (k: string) => o[k] ?? null;
    expect(pathBounds(shapeToPath("rect", at({ x: "5", y: "5", width: "10", height: "20" }))).box).toEqual([5, 5, 15, 25]);
    const c = pathBounds(shapeToPath("circle", at({ cx: "50", cy: "50", r: "10" }))).box;
    expect(c[0] <= 40 && c[2] >= 60).toBe(true);
    expect(shapeToPath("polygon", at({ points: "0,0 10,0 10,10" }))).toBe("M0 0L10 0L10 10Z");
    expect(shapeToPath("rect", at({ width: "0", height: "5" }))).toBeNull();
  });
  it("xfBox ครอบ 4 มุมหลังหมุน", () => {
    const b = xfBox(parseTransform("rotate(45)"), [0, 0, 10, 10]);
    expect(close(b[2] - b[0], Math.SQRT2 * 10, 1e-9)).toBe(true);
  });
});

describe("command-history (แกน Undo)", () => {
  it("run → undo → redo · คำสั่งใหม่ล้างรายการทำซ้ำ", () => {
    let v = 0;
    const h = new CommandHistory();
    h.run({ label: "+1", do: () => { v += 1; }, undo: () => { v -= 1; } });
    h.run({ label: "+10", do: () => { v += 10; }, undo: () => { v -= 10; } });
    expect(v).toBe(11);
    expect(h.undo()?.label).toBe("+10"); expect(v).toBe(1);
    expect(h.redo()?.label).toBe("+10"); expect(v).toBe(11);
    h.undo();
    h.run({ label: "+100", do: () => { v += 100; }, undo: () => { v -= 100; } });
    expect(h.canRedo).toBe(false);
    expect(v).toBe(101);
  });
  it("mergeKey ติดกันภายใน 1 วิ = ก้าวเดียว (ย้อนถึงค่าเริ่ม)", () => {
    let t = 0, v = 0;
    const h = new CommandHistory(300, () => t);
    for (let i = 0; i < 5; i++) { const before = v; h.run({ label: "ขยับ", mergeKey: "nudge:a", do: () => { v = before + 1; }, undo: () => { v = before; } }); t += 200; }
    expect(v).toBe(5);
    expect(h.depth).toBe(1);
    h.undo();
    expect(v).toBe(0);
  });
  it("batch รวมหลายคำสั่ง ย้อนจากหลังไปหน้า", () => {
    const log: string[] = [];
    const h = new CommandHistory();
    h.batch("แสดงทั้งหมด", () => {
      h.run({ label: "a", do: () => log.push("do a"), undo: () => log.push("undo a") });
      h.run({ label: "b", do: () => log.push("do b"), undo: () => log.push("undo b") });
    });
    expect(h.depth).toBe(1);
    expect(h.undoLabel).toBe("แสดงทั้งหมด");
    h.undo();
    expect(log.slice(-2)).toEqual(["undo b", "undo a"]);
  });
  it("เกินเพดานตัดก้าวเก่าทิ้ง", () => {
    const h = new CommandHistory(3);
    for (let i = 0; i < 5; i++) h.run({ label: String(i), do: () => {}, undo: () => {} });
    expect(h.entries().map((e) => e.label)).toEqual(["2", "3", "4"]);
  });
});

describe("ทะเบียนคีย์ลัด", () => {
  it("แป้นไทย: Ctrl+Z (e.key = ผ) ยังเป็นย้อนกลับ · Ctrl+Shift+Z = ทำซ้ำ", () => {
    expect(matchShortcut(key("ผ", "KeyZ", { ctrlKey: true }))).toBe("edit.undo");
    expect(matchShortcut(key("Z", "KeyZ", { ctrlKey: true, shiftKey: true }))).toBe("edit.redo");
    expect(matchShortcut(key("z", "KeyZ", { metaKey: true }))).toBe("edit.undo");
  });
  it("เครื่องมือ V/A/H/Z ด้วยแป้นไทย", () => {
    expect(matchShortcut(key("อ", "KeyV"))).toBe("tool.select");
    expect(matchShortcut(key("ฟ", "KeyA"))).toBe("tool.direct");
    expect(matchShortcut(key("้", "KeyH"))).toBe("tool.hand");
    expect(matchShortcut(key("ผ", "KeyZ"))).toBe("tool.zoom");
  });
  it("Ctrl+2/3 (+Alt) ใช้ตำแหน่งปุ่ม — แป้นไทยปุ่ม 2 ได้ '/' ก็ยังถูก", () => {
    expect(matchShortcut(key("/", "Digit2", { ctrlKey: true }))).toBe("obj.lock");
    expect(matchShortcut(key("-", "Digit3", { ctrlKey: true }))).toBe("obj.hide");
    expect(matchShortcut(key("2", "Digit2", { ctrlKey: true, altKey: true }))).toBe("obj.unlockAll");
    expect(matchShortcut(key("3", "Digit3", { ctrlKey: true, altKey: true }))).toBe("obj.showAll");
    expect(matchShortcut(key("0", "Digit0", { ctrlKey: true }))).toBe("view.fit");
    expect(matchShortcut(key("1", "Digit1", { ctrlKey: true }))).toBe("view.actual");
  });
  it("Esc / ? / ปุ่มที่ไม่มีในทะเบียน", () => {
    expect(matchShortcut(key("Escape", "Escape"))).toBe("edit.deselect");
    expect(matchShortcut(key("?", "Slash", { shiftKey: true }))).toBe("help.shortcuts");
    expect(matchShortcut(key("q", "KeyQ"))).toBeNull();
  });
  it("ไม่มีคีย์ชนกันในทะเบียน + ป้ายแสดงผล", () => {
    const seen = new Set<string>();
    for (const s of EDITOR_SHORTCUTS) for (const c of s.combos) {
      const k = `${c.ctrl ? "c" : ""}${c.alt ? "a" : ""}${c.shift ? "s" : ""}:${c.key}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
    expect(shortcutLabel("obj.unlockAll")).toBe("Ctrl+Alt+2");
    expect(shortcutLabel("view.pan")).toBe("Space");
  });
});

describe("ชุดวัดความลื่น", () => {
  it("ไฟล์ทดสอบได้จำนวนจุดตามขอ + ค่าเดิมทุกครั้ง + vid ตรงต้นไม้", () => {
    const a = makeBenchSvg(20000), b = makeBenchSvg(20000);
    expect(a.svg).toBe(b.svg);
    expect(a.nodes).toBeGreaterThanOrEqual(20000);
    expect(a.nodes).toBeLessThan(22500);
    const vids = new Set<string>();
    const walk = (n: { vid: string; children?: unknown[] }) => { vids.add(n.vid); (n.children as { vid: string }[] | undefined)?.forEach(walk); };
    walk(a.tree);
    const inSvg = a.svg.match(/data-vid="([^"]+)"/g)!.map((s) => s.slice(10, -1));
    expect(inSvg.every((v) => vids.has(v))).toBe(true);
    expect(makeBenchSvg(20000, true).paths).toBeGreaterThan(a.paths);
  });
  it("median / fps / เกณฑ์", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(fpsOf([16, 16, 16, 16])).toBe(63);
    expect(benchVerdict({ zoomFps: 120, panFps: 90, dragFps: 60, settleMs: 30 }).ok).toBe(true);
    expect(benchVerdict({ zoomFps: 40, panFps: 90, dragFps: 60, settleMs: 300 }).notes.length).toBe(2);
  });
});

// ── ทะเบียนเครื่องมือ/แผง/หมวด (lib/vector-editor/registry) ──
import { EDITOR_TOOLS, TOOL_GROUPS, EDITOR_PANELS, PROP_SECTIONS } from "@/lib/vector-editor/registry";
describe("vector editor registry", () => {
  it("ทุกเครื่องมืออยู่ในกลุ่มที่มีจริง · id ไม่ซ้ำ", () => {
    const groups = new Set(TOOL_GROUPS.map((g) => g.id));
    for (const t of EDITOR_TOOLS) expect(groups.has(t.group)).toBe(true);
    expect(new Set(EDITOR_TOOLS.map((t) => t.id)).size).toBe(EDITOR_TOOLS.length);
  });
  it("เครื่องมือที่เปิดใช้ = ตัวที่ผ้าใบรู้จัก", () => {
    expect(EDITOR_TOOLS.filter((t) => t.enabled && !t.href).map((t) => t.id).sort()).toEqual(["align", "anchor", "artboard", "clone", "direct", "ellipse", "eyedropper", "group", "hand", "knife", "line", "measure", "notch", "pen", "polygon", "punch", "rect", "rotate", "ruler", "scale", "scissors", "select", "shapeBuilder", "stitch", "text", "trace", "zoom"]);
    // แปลงรูปเป็นแผงในตัวแก้ไขแล้ว (2026-12-10) — ไม่มีเครื่องมือที่พาออกจากหน้า
    expect(EDITOR_TOOLS.filter((t) => t.enabled && t.href).map((t) => t.id)).toEqual([]);
  });
  it("แผง/หมวดไม่ซ้ำ · แผงที่ยังไม่เปิดไม่โชว์เป็นค่าเริ่ม", () => {
    expect(new Set(EDITOR_PANELS.map((p) => p.id)).size).toBe(EDITOR_PANELS.length);
    expect(new Set(PROP_SECTIONS.map((p) => p.id)).size).toBe(PROP_SECTIONS.length);
    for (const p of EDITOR_PANELS) if (!p.enabled) expect(p.defaultShown).toBe(false);
  });
});

// ── เซสชัน 3a: คณิตจัดชิด/กระจาย/หมุน/ย่อ (lib/vector-editor/scene-edit) ──
import { alignOffsets, distributeOffsets, rotateAt, rotationOf, scaleAt } from "@/lib/vector-editor/scene-edit";
import { constrainDraw } from "@/components/vector-editor/vector-canvas";
describe("vector editor 3a math", () => {
  it("จัดชิดซ้าย/กลาง/ล่าง", () => {
    const boxes: [number, number, number, number][] = [[10, 0, 20, 10], [30, 5, 50, 25]];
    expect(alignOffsets(boxes, "left", [10, 0, 50, 25])).toEqual([[0, 0], [-20, 0]]);
    expect(alignOffsets(boxes, "hcenter", [0, 0, 100, 100])).toEqual([[35, 0], [10, 0]]);
    expect(alignOffsets(boxes, "bottom", [0, 0, 100, 100])).toEqual([[0, 90], [0, 75]]);
  });
  it("กระจายระยะห่างเท่ากัน · ตัวริมอยู่ที่เดิม", () => {
    const off = distributeOffsets([[0, 0, 10, 10], [12, 0, 22, 10], [50, 0, 60, 10]], "h");
    expect(off[0]).toEqual([0, 0]); expect(off[2]).toEqual([0, 0]);
    expect(off[1][0]).toBeCloseTo(25 - 12);
    expect(distributeOffsets([[0, 0, 10, 10], [40, 0, 50, 10]], "h", 5)[1]).toEqual([-25, 0]);
  });
  it("หมุนรอบจุด 90° แล้วอ่านมุมกลับได้ · ย่อรอบจุด", () => {
    const m = rotateAt(90, 10, 10);
    expect(rotationOf(m)).toBeCloseTo(90);
    expect(apply(m, 20, 10)[0]).toBeCloseTo(10); expect(apply(m, 20, 10)[1]).toBeCloseTo(0);
    expect(apply(scaleAt(2, 2, 5, 5), 10, 10)).toEqual([15, 15]);
  });
  it("วาดรูปทรง: Shift = จัตุรัส / เส้น 45° · Alt = จากกลาง", () => {
    expect(constrainDraw("rect", 0, 0, 30, 10, true, false).b).toEqual({ x: 30, y: 30 });
    expect(constrainDraw("rect", 10, 10, 20, 15, false, true).a).toEqual({ x: 0, y: 5 });
    const l = constrainDraw("line", 0, 0, 10, 9, true, false).b;
    expect(l.x).toBeCloseTo(l.y);
  });
});
import { handleMatrix } from "@/components/vector-editor/vector-canvas";
describe("vector editor 3a handles", () => {
  it("ลากมุมขวาล่าง = ขยายจากมุมซ้ายบน · Shift คงสัดส่วน", () => {
    const r = handleMatrix("scale", "se", [0, 0, 10, 10], { x: 10, y: 10 }, { x: 20, y: 15 }, false, false);
    expect(r.sx).toBeCloseTo(2); expect(r.sy).toBeCloseTo(1.5);
    expect(apply(r.m, 0, 0)).toEqual([0, 0]);
    const k = handleMatrix("scale", "se", [0, 0, 10, 10], { x: 10, y: 10 }, { x: 20, y: 15 }, true, false);
    expect(k.sx).toBeCloseTo(k.sy);
  });
  it("ลากปุ่มหมุน 90° · Shift ปัดทีละ 15°", () => {
    const r = handleMatrix("rotate", "rot", [0, 0, 10, 10], { x: 5, y: -5 }, { x: 15, y: 5 }, false, false);
    expect(Math.abs(r.deg)).toBeCloseTo(90);
    const s = handleMatrix("rotate", "rot", [0, 0, 10, 10], { x: 5, y: -5 }, { x: 6, y: -5 }, true, false);
    expect(Math.abs(Math.round(s.deg) % 15)).toBe(0);
  });
});
import { parseStyle, styleString } from "@/lib/vector-editor/scene-style";
describe("vector editor 3b style", () => {
  it("อ่าน/เขียน style ไม่ทำค่าอื่นหาย", () => {
    const o = parseStyle("fill: #FF0000; stroke-width:2 ;font-family:'TH Sarabun', sans-serif");
    expect(o.fill).toBe("#FF0000"); expect(o["stroke-width"]).toBe("2"); expect(o["font-family"]).toBe("'TH Sarabun', sans-serif");
    o.fill = "#00ff00"; delete o["stroke-width"];
    expect(styleString(o)).toBe("fill:#00ff00;font-family:'TH Sarabun', sans-serif");
  });
});
import { versionFileName } from "@/lib/vector-editor/save";
describe("vector editor 5 history/save", () => {
  it("กระโดดไปก้าวใดก็ได้ในประวัติ", () => {
    const h = new CommandHistory();
    let v = 0;
    for (let i = 1; i <= 4; i++) h.run({ label: `+${i}`, do: () => { v += i; }, undo: () => { v -= i; } });
    expect(v).toBe(10);
    h.jumpTo(1); expect(v).toBe(1); expect(h.undoneEntries().map((e) => e.label)).toEqual(["+2", "+3", "+4"]);
    h.jumpTo(3); expect(v).toBe(6);
    h.jumpTo(0); expect(v).toBe(0); expect(h.canUndo).toBe(false);
  });
  it("ชื่อไฟล์เวอร์ชัน", () => {
    expect(versionFileName("โลโก้ลูกค้า.ai", 0, 1)).toBe("โลโก้ลูกค้า.svg");
    expect(versionFileName("a/b.pdf", 1, 3)).toBe("a-b-หน้า2.svg");
  });
});
import { insertNode, joinOpen, nearestOnPath, parsePath, segPoint, serializePath, splitAt, toggleSmooth } from "@/lib/vector-editor/path-model";
describe("vector editor 6a path model", () => {
  it("อ่าน/เขียน d ทุกคำสั่ง (สัมพัทธ์ · H/V · Q · A · Z)", () => {
    const s = parsePath("m10 10 h20 v20 H10 z");
    expect(s).toHaveLength(1); expect(s[0].closed).toBe(true); expect(s[0].nodes.map((n) => [n.x, n.y])).toEqual([[10, 10], [30, 10], [30, 30], [10, 30]]);
    expect(serializePath(s)).toBe("M10 10L30 10L30 30L10 30Z");
    const q = parsePath("M0 0Q10 10 20 0");
    expect(q[0].nodes[1].x).toBe(20); expect(q[0].nodes[0].ox).toBeCloseTo(20 / 3);
    const a = parsePath("M0 0A10 10 0 0 1 20 0");
    const [mx, my] = segPoint(a[0], 0, 1); expect(mx).toBeCloseTo(10, 3); expect(Math.abs(my)).toBeCloseTo(10, 3);
    expect(parsePath("M0 0L5 5M10 10L20 20")).toHaveLength(2);
  });
  it("เพิ่มจุดบนเส้นโค้งโดยรูปทรงไม่เปลี่ยน", () => {
    const s = parsePath("M0 0C0 10 10 10 10 0")[0];
    const before = segPoint(s, 0, 0.25);
    insertNode(s, 0, 0.5);
    expect(s.nodes).toHaveLength(3);
    const after = segPoint(s, 0, 0.5);
    expect(after[0]).toBeCloseTo(before[0]); expect(after[1]).toBeCloseTo(before[1]);
  });
  it("หาจุดใกล้สุดบนเส้น + กรรไกรตัด", () => {
    const subs = parsePath("M0 0L100 0");
    const h = nearestOnPath(subs, 40, 5)!;
    expect(h.x).toBeCloseTo(40, 2); expect(h.dist).toBeCloseTo(5, 3);
    const parts = splitAt(subs[0], h.seg, h.t);
    expect(parts).toHaveLength(2); expect(parts[0].nodes[1].x).toBeCloseTo(40, 1); expect(parts[1].nodes[0].x).toBeCloseTo(40, 1);
    const ring = splitAt(parsePath("M0 0H10V10H0Z")[0], 1, 0.5);
    expect(ring).toHaveLength(1); expect(ring[0].closed).toBe(false); expect(ring[0].nodes[0].y).toBeCloseTo(5);
  });
  it("ต่อปลายเส้นที่ใกล้กันที่สุด + สลับจุดมุม/โค้ง", () => {
    const j = joinOpen(parsePath("M0 0L10 0")[0], parsePath("M20 0L10 0")[0]);
    expect(j.nodes.map((n) => n.x)).toEqual([0, 10, 20]);
    const s = parsePath("M0 0L10 0L20 0")[0];
    toggleSmooth(s, 1); expect(s.nodes[1].ix).toBeLessThan(10); expect(s.nodes[1].ox).toBeGreaterThan(10);
    toggleSmooth(s, 1); expect(s.nodes[1].ix).toBe(10);
  });
});
import { pathArea, pathLength } from "@/lib/vector-editor/path-model";
describe("vector editor 7 measure", () => {
  it("ความยาวเส้นรวม + พื้นที่ (รวมเมทริกซ์ย่อขยาย)", () => {
    const sq = parsePath("M0 0H10V10H0Z");
    expect(pathLength(sq, [1, 0, 0, 1, 0, 0])).toBeCloseTo(40);
    expect(pathArea(sq, [2, 0, 0, 2, 5, 5])).toBeCloseTo(400);
    const ring = parsePath("M0 0H10V10H0Z M2 2V8H8V2Z"); // รูเจาะทิศสวน
    expect(pathArea(ring, [1, 0, 0, 1, 0, 0])).toBeCloseTo(64);
    const circle = parsePath("M-10 0A10 10 0 1 0 10 0A10 10 0 1 0 -10 0Z");
    expect(pathLength(circle, [1, 0, 0, 1, 0, 0])).toBeCloseTo(2 * Math.PI * 10, 0);
    expect(pathArea(circle, [1, 0, 0, 1, 0, 0])).toBeCloseTo(Math.PI * 100, -1);
  });
});
import { matchShortcut as ms2 } from "@/lib/vector-editor/shortcuts";
import { reverseSub } from "@/lib/vector-editor/path-model";
describe("vector editor small fixes (E5 · F6)", () => {
  it("Ctrl+Shift+C = คัดลอก PNG · Ctrl+C = คัดลอกชิ้น · แป้นไทยก็ได้", () => {
    expect(ms2({ key: "C", code: "KeyC", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false } as never)).toBe("edit.copyPng");
    expect(ms2({ key: "c", code: "KeyC", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false } as never)).toBe("edit.copy");
    expect(ms2({ key: "ฉ", code: "KeyC", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false } as never)).toBe("edit.copyPng");
  });
  it("กลับทิศเส้นแล้วมือจับสลับถูก (ปากกาต่อจากจุดแรก)", () => {
    const s = parsePath("M0 0C0 10 10 10 10 0")[0];
    const r = reverseSub(s);
    expect(r.nodes[0].x).toBe(10); expect(r.nodes[0].ox).toBe(10); expect(r.nodes[0].oy).toBe(10);
    expect(serializePath([r])).toBe("M10 0C10 10 0 10 0 0");
  });
});
describe("vector editor E4 saved marker", () => {
  it("topId เปลี่ยนทุกก้าว · ย้อนกลับไปก้าวที่บันทึก = ไม่มีงานค้าง", () => {
    const h = new CommandHistory();
    expect(h.topId).toBeNull();
    h.run({ label: "a", do: () => {}, undo: () => {} });
    const saved = h.topId;
    h.run({ label: "b", do: () => {}, undo: () => {} });
    expect(h.topId).not.toBe(saved);
    h.undo();
    expect(h.topId).toBe(saved);
  });
});
