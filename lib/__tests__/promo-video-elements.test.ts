import { describe, expect, it } from "vitest";
import { EL_MAX, EL_PRESETS, alignElements, cleanElements, cloneSet, distributeElements, duplicateElement, elPose, moveLayer, parseIcon, parseMySets, searchPresets, type PromoElement } from "@/lib/promo-video/elements";

const el = (id: string, x = 0.5, y = 0.5, extra: Partial<PromoElement> = {}): PromoElement => ({ id, kind: "shape", x, y, w: 0.2, h: 0.1, ...extra });

describe("promo-video elements", () => {
  it("cleanElements keeps valid pieces and drops junk", () => {
    const out = cleanElements([
      { id: "a", kind: "text", x: 0.5, y: 0.2, w: 0.8, h: 0.1, text: "hi", style: { color: "#ff0000", bold: true, color2: "x" }, anim: "pop", at: 0.3 },
      { kind: "bogus" }, null, "x",
      { id: "b", kind: "sticker", x: 9, y: -9, w: 0.2, h: 0.1, icon: "i:gift#E11D48", fill: "red" },
    ])!;
    expect(out.map((e) => e.id)).toEqual(["a", "b"]);
    expect(out[0].style).toEqual({ color: "#ff0000", bold: true });
    expect(out[1].x).toBe(1.5); expect(out[1].y).toBe(-0.5);
    expect(out[1].fill).toBeUndefined();
    expect(cleanElements("nope")).toBeUndefined();
    expect(cleanElements(Array.from({ length: 50 }, (_, i) => el(`e${i}`)))!.length).toBe(EL_MAX);
  });
  it("every preset survives the server cleaner and sticker icons parse", () => {
    for (const p of EL_PRESETS) {
      const made = { ...p.make(), id: "x" };
      expect(cleanElements([made])!.length).toBe(1);
      if (made.kind === "sticker") expect(parseIcon(made.icon)).not.toBeNull();
    }
  });
  it("searchPresets matches Thai and English", () => {
    expect(searchPresets("").length).toBe(EL_PRESETS.length);
    expect(searchPresets("ลดราคา").length).toBeGreaterThan(2);
    expect(searchPresets("HEART").some((p) => p.key === "k:heart")).toBe(true);
    expect(searchPresets("zzzz")).toEqual([]);
  });
  it("align single to frame, many to each other, skips locked", () => {
    const h = (e: PromoElement) => e.h;
    expect(alignElements([el("a", 0.5)], ["a"], "left", h)[0].x).toBe(0.1);
    expect(alignElements([el("a", 0.5, 0.5)], ["a"], "bottom", h)[0].y).toBe(0.95);
    const r = alignElements([el("a", 0.3), el("b", 0.7), el("c", 0.9, 0.5, { locked: true })], ["a", "b", "c"], "left", h);
    expect(r.map((e) => e.x)).toEqual([0.3, 0.3, 0.9]);
    const d = distributeElements([el("a", 0.1), el("b", 0.2), el("c", 0.9)], ["a", "b", "c"], "x");
    expect(d[1].x).toBe(0.5);
  });
  it("layers, duplicate, clone", () => {
    const list = [el("a"), el("b"), el("c")];
    expect(moveLayer(list, "a", "top").map((e) => e.id)).toEqual(["b", "c", "a"]);
    expect(moveLayer(list, "c", -1).map((e) => e.id)).toEqual(["a", "c", "b"]);
    expect(moveLayer(list, "a", -1).map((e) => e.id)).toEqual(["a", "b", "c"]);
    const dup = duplicateElement(list, "b");
    expect(dup.els.length).toBe(4); expect(dup.els[2].id).toBe(dup.id); expect(dup.els[2].x).toBe(0.53);
    const cl = cloneSet(list, 2);
    expect(cl.length).toBe(2); expect(new Set(cl.map((e) => e.id)).size).toBe(2); expect(cl[0].id).not.toBe("a");
  });
  it("entrance pose", () => {
    const e = el("a", 0.5, 0.5, { anim: "fade", at: 1, dur: 0.5 });
    expect(elPose(e, 0.5).alpha).toBe(0);
    expect(elPose(e, 2).alpha).toBe(1);
    expect(elPose(el("b"), 0).alpha).toBe(1);
  });
  it("parseMySets drops broken sets", () => {
    expect(parseMySets([{ id: "s1", name: "A", elements: [el("a")] }, { id: "s2", elements: [] }, { name: "x" }]).map((s) => s.id)).toEqual(["s1"]);
    expect(parseMySets(null)).toEqual([]);
  });
});

describe("แผ่นภาพขยับ (จากสตูดิโอขยับรูปวาด)", () => {
  it("ช่องเฟรมวนตามเวลา", async () => {
    const { spriteCell } = await import("@/lib/promo-video/elements");
    const s = { cols: 4, n: 10, fps: 10 };
    expect(spriteCell(s, 400, 300, 0)).toEqual({ sx: 0, sy: 0, sw: 100, sh: 100 });
    expect(spriteCell(s, 400, 300, 0.5)).toMatchObject({ sx: 100, sy: 100 });
    expect(spriteCell(s, 400, 300, 1.05)).toMatchObject({ sx: 0, sy: 0 });
  });
  it("ผ่านตัวตรวจก่อนบันทึก · ค่าผิดถูกตัด", async () => {
    const { cleanElements } = await import("@/lib/promo-video/elements");
    const e = { id: "a", kind: "image", x: 0.5, y: 0.5, w: 0.5, h: 0.5, image_key: "k" };
    expect(cleanElements([{ ...e, sprite: { cols: 6, n: 24, fps: 12 } }])?.[0].sprite).toEqual({ cols: 6, n: 24, fps: 12 });
    expect(cleanElements([{ ...e, sprite: { n: "x" } }])?.[0].sprite).toBeUndefined();
  });
});
