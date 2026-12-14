import { describe, it, expect } from "vitest";
import { combineSel, invertSel, isEmptySel, growSel, shrinkSel, featherSel, selEdges, selBounds, dragRect, maskHotkey, stepBrush, MASK_TOOLS } from "@/lib/mask-select";

const W = 10, H = 10;
/** สี่เหลี่ยมเลือกเต็ม x0..x1, y0..y1 */
function box(x0: number, y0: number, x1: number, y1: number) {
  const s = new Uint8Array(W * H);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s[y * W + x] = 255;
  return s;
}
const count = (s: Uint8Array) => s.reduce((n, v) => n + (v >= 128 ? 1 : 0), 0);

describe("mask-select", () => {
  it("combine set/add/sub", () => {
    const a = box(0, 0, 4, 4), b = box(3, 3, 6, 6);
    expect(count(combineSel(null, b, "set"))).toBe(16);
    expect(count(combineSel(a, b, "add"))).toBe(25 + 16 - 4);
    expect(count(combineSel(a, b, "sub"))).toBe(25 - 4);
    expect(count(combineSel(null, b, "sub"))).toBe(0);
  });
  it("invert + empty", () => {
    const a = box(0, 0, 4, 4);
    expect(count(invertSel(a))).toBe(100 - 25);
    expect(isEmptySel(null)).toBe(true);
    expect(isEmptySel(new Uint8Array(4))).toBe(true);
    expect(isEmptySel(a)).toBe(false);
  });
  it("grow/shrink square kernel", () => {
    const a = box(4, 4, 5, 5);
    expect(count(growSel(a, W, H, 1))).toBe(16);
    expect(count(shrinkSel(box(2, 2, 7, 7), W, H, 1))).toBe(16);
    expect(count(growSel(a, W, H, 0))).toBe(4);
  });
  it("feather keeps total roughly and softens edge", () => {
    const a = box(2, 2, 7, 7);
    const f = featherSel(a, W, H, 2);
    expect(f[0]).toBeLessThan(128);
    expect(f[5 * W + 5]).toBeGreaterThan(200);
    expect(f[2 * W + 2]).toBeGreaterThan(0);
    expect(f[2 * W + 2]).toBeLessThan(255);
  });
  it("edges + bounds", () => {
    const a = box(2, 2, 5, 5);
    expect(selEdges(a, W, H).length).toBe(12);
    expect(selBounds(a, W, H)).toEqual({ x: 2, y: 2, w: 4, h: 4 });
    expect(selBounds(new Uint8Array(W * H), W, H)).toBeNull();
  });
  it("dragRect square + center", () => {
    expect(dragRect({ x: 10, y: 10 }, { x: 4, y: 6 })).toEqual({ x: 4, y: 6, w: 6, h: 4 });
    expect(dragRect({ x: 0, y: 0 }, { x: 4, y: 2 }, { square: true })).toEqual({ x: 0, y: 0, w: 4, h: 4 });
    expect(dragRect({ x: 5, y: 5 }, { x: 7, y: 6 }, { fromCenter: true })).toEqual({ x: 3, y: 4, w: 4, h: 2 });
  });
  it("hotkeys like Photoshop", () => {
    expect(maskHotkey("b", {})).toEqual({ a: "tool", tool: "brush" });
    expect(maskHotkey("w", {})).toEqual({ a: "tool", tool: "wand" });
    expect(maskHotkey("x", {})).toEqual({ a: "swap" });
    expect(maskHotkey("[", {})).toEqual({ a: "size", dir: -1 });
    expect(maskHotkey("{", { shift: true })).toEqual({ a: "soft", dir: -1 });
    expect(maskHotkey("]", { shift: true })).toEqual({ a: "soft", dir: 1 });
    expect(maskHotkey("5", {})).toEqual({ a: "opacity", v: 50 });
    expect(maskHotkey("0", {})).toEqual({ a: "opacity", v: 100 });
    expect(maskHotkey("i", { ctrl: true })).toEqual({ a: "invertMask" });
    expect(maskHotkey("i", { ctrl: true, shift: true })).toEqual({ a: "invertSel" });
    expect(maskHotkey("d", { ctrl: true })).toEqual({ a: "deselect" });
    expect(maskHotkey("z", { ctrl: true })).toEqual({ a: "undo" });
    expect(maskHotkey("\\", {})).toEqual({ a: "overlay" });
    expect(maskHotkey("delete", { alt: true })).toEqual({ a: "fillShow" });
    expect(maskHotkey("?", { shift: true })).toEqual({ a: "help" });
    expect(maskHotkey("g", { ctrl: true })).toBeNull();
    expect(maskHotkey("q", {})).toBeNull();
  });
  it("tool hotkeys are unique + brush steps", () => {
    expect(new Set(MASK_TOOLS.map((t) => t.hot)).size).toBe(MASK_TOOLS.length);
    expect(stepBrush(5, 1, 500)).toBe(6);
    expect(stepBrush(40, 1, 500)).toBe(45);
    expect(stepBrush(1, -1, 500)).toBe(1);
    expect(stepBrush(490, 1, 500)).toBe(500);
  });
});
