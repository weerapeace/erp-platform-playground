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
    expect(EDITOR_TOOLS.filter((t) => t.enabled && !t.href).map((t) => t.id).sort()).toEqual(["direct", "hand", "measure", "select", "zoom"]);
    // เครื่องมือแบบลิงก์ (เปิดหน้าอื่น ไม่ใช่เครื่องมือบนผ้าใบ)
    expect(EDITOR_TOOLS.filter((t) => t.enabled && t.href).map((t) => t.id)).toEqual(["trace"]);
  });
  it("แผง/หมวดไม่ซ้ำ · แผงที่ยังไม่เปิดไม่โชว์เป็นค่าเริ่ม", () => {
    expect(new Set(EDITOR_PANELS.map((p) => p.id)).size).toBe(EDITOR_PANELS.length);
    expect(new Set(PROP_SECTIONS.map((p) => p.id)).size).toBe(PROP_SECTIONS.length);
    for (const p of EDITOR_PANELS) if (!p.enabled) expect(p.defaultShown).toBe(false);
  });
});
