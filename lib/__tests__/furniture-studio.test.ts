import { describe, expect, it } from "vitest";
import {
  assemblySteps, cleanDoc, costSummary, cutDims, cutList, defaultDoc, docIssues, generateParts, hardwareList, packGroup, packSheets, KINDS,
} from "@/lib/furniture-studio";

describe("furniture-studio generateParts", () => {
  it("cabinet: sides full height, top/bottom between sides, doors cover width", () => {
    const d = defaultDoc("cabinet");
    const parts = generateParts(d);
    const side = parts.find((p) => p.id === "side-l")!;
    const top = parts.find((p) => p.id === "top")!;
    expect(side.size).toEqual([18, 900, 400]);
    expect(top.size[0]).toBe(800 - 36);
    const doors = parts.filter((p) => p.id.startsWith("door"));
    expect(doors).toHaveLength(2);
    const doorW = doors.reduce((s, p) => s + p.size[0], 0) + 3 * 3;
    expect(Math.round(doorW)).toBe(800);
  });

  it("every kind builds parts with unique codes and valid sizes", () => {
    for (const k of KINDS) {
      const d = defaultDoc(k.id);
      expect(docIssues(d)).toEqual([]);
      const parts = generateParts(d);
      expect(parts.length).toBeGreaterThan(3);
      expect(new Set(parts.map((p) => p.code)).size).toBe(parts.length);
      for (const p of parts) for (const v of p.size) expect(v).toBeGreaterThan(0);
    }
  });

  it("overrides move/resize/hide a part; custom panels are added", () => {
    const d = defaultDoc("shelf");
    d.overrides = { "shelf1": { dy: 50, sx: 500 }, "shelf2": { hidden: true } };
    d.custom = [{ id: "c1", name: "ฉากกั้น", size: [18, 300, 280], pos: [0, 600, 0], material: "board", step: 8 }];
    const parts = generateParts(d);
    const base = generateParts(defaultDoc("shelf"));
    const s1 = parts.find((p) => p.id === "shelf1")!;
    expect(s1.pos[1]).toBe(base.find((p) => p.id === "shelf1")!.pos[1] + 50);
    expect(s1.size[0]).toBe(500);
    expect(s1.edited).toBe(true);
    expect(parts.find((p) => p.id === "shelf2")).toBeUndefined();
    expect(generateParts(d, { includeHidden: true }).find((p) => p.id === "shelf2")).toBeDefined();
    expect(parts.find((p) => p.id === "c1")?.custom).toBe(true);
  });

  it("drawers: one front + runner pair per drawer", () => {
    const d = defaultDoc("drawers");
    const parts = generateParts(d);
    expect(parts.filter((p) => /front$/.test(p.id))).toHaveLength(4);
    const hw = hardwareList(d, parts);
    expect(hw.find((h) => h.id === "runner")?.qty).toBe(4);
    expect(hw.find((h) => h.id === "foot")?.qty).toBe(4);
  });
});

describe("furniture-studio steps / cut list / cost", () => {
  it("steps are numbered 1..n and every part appears in exactly one step", () => {
    const d = defaultDoc("cabinet");
    const parts = generateParts(d);
    const steps = assemblySteps(d, parts);
    expect(steps.map((s) => s.n)).toEqual(steps.map((_, i) => i + 1));
    expect(steps.flatMap((s) => s.partIds).sort()).toEqual(parts.map((p) => p.id).sort());
    expect(steps.find((s) => s.partIds.includes("door1"))?.hardware.some((h) => h.id === "hinge")).toBe(true);
  });

  it("cut list merges same-size parts and keeps total quantity", () => {
    const d = defaultDoc("cabinet");
    const parts = generateParts(d);
    const rows = cutList(parts);
    expect(rows.reduce((s, r) => s + r.qty, 0)).toBe(parts.length);
    const sides = rows.find((r) => r.L === 900 && r.W === 400 && r.T === 18)!;
    expect(sides.qty).toBe(2);
    expect(cutDims(parts.find((p) => p.id === "back")!).T).toBe(6);
  });

  it("packing: no overlaps, inside the sheet, all pieces placed", () => {
    const pieces = Array.from({ length: 14 }, (_, i) => ({ code: `P${i}`, label: "x", w: 300 + (i % 3) * 60, h: 700 + (i % 4) * 90 }));
    const sheet = { w: 1220, h: 2440 };
    const r = packGroup(pieces, sheet, 4, false);
    expect(r.tooBig).toEqual([]);
    expect(r.sheets.flat()).toHaveLength(pieces.length);
    for (const s of r.sheets) {
      for (const p of s) {
        const w = p.rot ? p.h : p.w, h = p.rot ? p.w : p.h;
        expect(p.x).toBeGreaterThanOrEqual(10); expect(p.y).toBeGreaterThanOrEqual(10);
        expect(p.x + w).toBeLessThanOrEqual(sheet.w - 10 + 0.001); expect(p.y + h).toBeLessThanOrEqual(sheet.h - 10 + 0.001);
      }
      for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
        const a = s[i], b = s[j];
        const aw = a.rot ? a.h : a.w, ah = a.rot ? a.w : a.h, bw = b.rot ? b.h : b.w, bh = b.rot ? b.w : b.h;
        const overlap = a.x < b.x + bw && b.x < a.x + aw && a.y < b.y + bh && b.y < a.y + ah;
        expect(overlap).toBe(false);
      }
    }
  });

  it("packing respects grain (no rotation) and reports oversize pieces", () => {
    const r = packGroup([{ code: "A", label: "x", w: 2000, h: 500 }], { w: 1220, h: 2440 }, 4, true);
    expect(r.tooBig).toHaveLength(1);
    const r2 = packGroup([{ code: "A", label: "x", w: 2000, h: 500 }], { w: 1220, h: 2440 }, 4, false);
    expect(r2.sheets[0][0].rot).toBe(true);
  });

  it("cost uses edited prices and sums lines", () => {
    const d = defaultDoc("cabinet");
    const parts = generateParts(d);
    const pack = packSheets(d, parts);
    const a = costSummary(d, parts, pack);
    expect(a.total).toBeCloseTo(a.lines.reduce((s, l) => s + l.total, 0), 2);
    const b = costSummary({ ...d, prices: { hinge: 100 } }, parts, pack);
    expect(b.total).toBeGreaterThan(a.total);
  });

  it("cleanDoc repairs broken data", () => {
    const d = cleanDoc({ kind: "nope", W: "x", custom: [{ bad: true }] });
    expect(d.kind).toBe("cabinet");
    expect(d.W).toBe(800);
    expect(d.custom).toEqual([]);
  });
});
