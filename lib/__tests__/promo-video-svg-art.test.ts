import { describe, expect, it } from "vitest";
import { cleanSvgArtReply, sanitizeSvg, svgArtKey, svgArtModel, svgArtUserText } from "@/lib/promo-video/svg-art";
import { fillCopyPrompt } from "@/lib/promo-video/create-prompts";
import { backgroundOf, cropPiece, planSplit } from "@/lib/promo-video/split-image";
import { cleanElements, elPose, type PromoElement } from "@/lib/promo-video/elements";

const ok = '<svg viewBox="0 0 512 256"><rect x="0" y="0" width="10" height="10" fill="#ff0000"/><text x="5" y="5">ลด 50%</text></svg>';

describe("sanitizeSvg (Claude วาด)", () => {
  it("keeps safe shapes and forces size from viewBox", () => {
    const s = sanitizeSvg("```xml\n" + ok + "\n```")!;
    expect(s).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1024" height="512"/);
    expect(s).toContain("<rect");
    expect(s).toContain("ลด 50%");
  });
  it("strips scripts, handlers, external links, foreignObject and style", () => {
    const bad = '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><style>*{}</style>'
      + '<foreignObject><div>x</div></foreignObject><a href="https://x.y"><circle r="2"/></a>'
      + '<rect width="5" height="5" onclick="x()" fill="url(https://evil/x)"/><use href="https://evil/#a"/><use href="#ok"/>'
      + '<image href="data:image/png;base64,AAA"/><path d="M0 0L5 5" fill="url(#g1)"/></svg>';
    const s = sanitizeSvg(bad)!;
    expect(s).not.toMatch(/script|onload|onclick|foreignObject|<style|evil|<image|<a\b|alert/i);
    expect(s).toContain('fill="url(#g1)"');
    expect(s).toContain('href="#ok"');
  });
  it("rejects non-svg, empty or oversized input", () => {
    expect(sanitizeSvg("hello")).toBeNull();
    expect(sanitizeSvg('<svg viewBox="0 0 1 1"><g></g></svg>')).toBeNull();
    expect(sanitizeSvg("<svg>" + "<rect/>".repeat(10000) + "</svg>")).toBeNull();
    expect(sanitizeSvg(42)).toBeNull();
  });
});

describe("Claude วาด — prompt + reply", () => {
  it("picks key/model by quality", () => {
    expect(svgArtKey("best")).toBe("ai.promo_svg_art");
    expect(svgArtKey("cheap")).toBe("ai.promo_svg_art_cheap");
    expect(svgArtModel("cheap")).toBe("claude-haiku-5-5");
  });
  it("puts brand colours, request and edit into the prompt", () => {
    const a = svgArtUserText({ request: "ป้ายลด 50%", kind: "price", n: 4, colors: ["#FF0000", "#zzzzzz"], brandName: "LM" });
    expect(a).toContain("#FF0000"); expect(a).not.toContain("#zzzzzz"); expect(a).toContain("ป้ายลด 50%"); expect(a).toContain("Brand: LM");
    const b = svgArtUserText({ request: "", kind: "sticker", n: 2, edit: { svg: ok, instruction: "เปลี่ยนเป็นสีเขียว" }, animated: true });
    expect(b).toContain("เปลี่ยนเป็นสีเขียว"); expect(b).toContain("swing");
  });
  it("drops broken variants and unknown loops", () => {
    const v = cleanSvgArtReply({ variants: [{ name: "A", svg: ok, loop: "swing" }, { name: "B", svg: "nope" }, { svg: ok, loop: "dance" }] }, 4);
    expect(v).toHaveLength(2);
    expect(v[0].loop).toBe("swing");
    expect(v[1].loop).toBe("none");
    expect(v[1].name).toBe("แบบ 2");
  });
  it("fills copy prompts", () => {
    expect(fillCopyPrompt("{{request}} / {{ colors }} / {{brand}}", { request: "ดาว", colors: "#fff" })).toBe("ดาว / #fff / -");
  });
});

/** ภาพทดสอบ: พื้น (ขาว/ใส) + สี่เหลี่ยมแดง 2 ก้อนห่างกัน */
function sheet(w: number, h: number, bg: "white" | "clear") {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const p = i * 4; if (bg === "white") { d[p] = d[p + 1] = d[p + 2] = 255; d[p + 3] = 255; } }
  const box = (x0: number, y0: number, bw: number, bh: number) => {
    for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) { const p = (y * w + x) * 4; d[p] = 220; d[p + 1] = 20; d[p + 2] = 20; d[p + 3] = 255; }
  };
  box(10, 10, 30, 30); box(60, 50, 25, 20);
  return d;
}

describe("แยกชิ้น (split-image)", () => {
  it("detects background kind", () => {
    expect(backgroundOf(sheet(100, 80, "white"), 100, 80)).toBe("white");
    expect(backgroundOf(sheet(100, 80, "clear"), 100, 80)).toBe("alpha");
    const photo = new Uint8ClampedArray(40 * 40 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37) % 200));
    expect(backgroundOf(photo, 40, 40)).toBe("other");
    expect(planSplit(photo, 40, 40).pieces).toHaveLength(0);
  });
  it("finds pieces in reading order and crops them with a clear background", () => {
    for (const bg of ["white", "clear"] as const) {
      const d = sheet(100, 80, bg);
      const plan = planSplit(d, 100, 80);
      expect(plan.pieces).toHaveLength(2);
      expect(plan.pieces[0].x).toBeLessThan(plan.pieces[1].x);
      const c = cropPiece(d, 100, 80, plan.pieces[0], plan.map!);
      expect(c.w).toBeGreaterThanOrEqual(30);
      expect(c.data[3]).toBe(0);                       // มุมบนซ้าย = พื้นใส
      const mid = ((c.h >> 1) * c.w + (c.w >> 1)) * 4;
      expect(c.data[mid + 3]).toBe(255);               // กลางชิ้น = ทึบ
    }
  });
});

describe("ขยับวน (loop)", () => {
  const base: PromoElement = { id: "a", kind: "shape", x: 0.5, y: 0.5, w: 0.2, h: 0.2 };
  it("keeps valid loops only", () => {
    expect((cleanElements([{ ...base, loop: "swing" }]) ?? [])[0]?.loop).toBe("swing");
    expect((cleanElements([{ ...base, loop: "dance" as never }]) ?? [])[0]?.loop).toBeUndefined();
  });
  it("moves over time without breaking the entrance", () => {
    const sw = { ...base, loop: "swing" as const };
    expect(elPose(sw, 0).rot).toBeCloseTo(0);
    expect(Math.abs(elPose(sw, 0.3).rot)).toBeGreaterThan(5);
    expect(elPose({ ...base, loop: "spin" }, 1).rot).toBeCloseTo(90);
    expect(elPose({ ...base, loop: "float" }, 0.3).dy).not.toBe(0);
    expect(elPose(base, 1).rot).toBe(0);
    const pop = { ...base, anim: "pop" as const, at: 1, loop: "pulse" as const };
    expect(elPose(pop, 0.5).alpha).toBe(0);
  });
});

import { cleanLibCat, cleanLibItem, libKindsOfTab, libToElement, searchLib, sortLib, type LibItem } from "@/lib/promo-video/element-library";

describe("คลังของแต่ง (element-library)", () => {
  const it0 = (over: Partial<LibItem>): LibItem => ({ id: "a", kind: "price", cat_id: null, name: "ลด 50%", name_en: null, image_key: "promo-ai/x.png", svg: null, loop: null, w: 0.4, h: 0.2,
    scope: "team", source: "claude", created_by: null, created_by_name: null, updated_at: "2026-12-16T00:00:00Z", deleted_at: null, ...over });
  it("maps categories to rail tabs", () => {
    expect(libKindsOfTab("badge")).toEqual(["price"]);
    expect(libKindsOfTab("frame")).toEqual(["frame", "pattern"]);
    expect(libKindsOfTab("shape")).toEqual([]);
  });
  it("validates new items and patches", () => {
    expect(cleanLibItem({ kind: "x", name: "a", image_key: "k" }, true).error).toBeTruthy();
    expect(cleanLibItem({ kind: "price", name: "", image_key: "k" }, true).error).toBeTruthy();
    expect(cleanLibItem({ kind: "price", name: "a", image_key: "https://evil/x.png" }, true).error).toBeTruthy();
    const ok = cleanLibItem({ kind: "price", name: "a", image_key: "k", loop: "swing", w: 9, scope: "me", svg: "<svg viewBox=\"0 0 1 1\"><script>x</script><rect/></svg>" }, true).patch;
    expect(ok).toMatchObject({ kind: "price", loop: "swing", w: null, scope: "me" });
    expect(String(ok.svg)).not.toContain("script");
    expect(cleanLibItem({ cat_id: "nope" }, false).patch.cat_id).toBeNull();
    expect(cleanLibCat({ kind: "sticker", name: " น่ารัก " }, true).patch).toMatchObject({ kind: "sticker", name: "น่ารัก" });
  });
  it("turns a saved piece into a scene element", () => {
    expect(libToElement(it0({ loop: "pulse" }))).toMatchObject({ kind: "image", w: 0.4, h: 0.2, loop: "pulse", anim: "pop" });
    expect(libToElement(it0({ kind: "pattern" }))).toMatchObject({ w: 1, h: 1, anim: "fade" });
  });
  it("searches names + subcategory and puts starred first", () => {
    const items = [it0({ id: "a", name: "ลด 50%" }), it0({ id: "b", name: "ซานต้า", cat_id: "c1", updated_at: "2026-12-17T00:00:00Z" })];
    expect(searchLib(items, [{ id: "c1", kind: "price", name: "คริสต์มาส", name_en: "Xmas", sort_order: 0, deleted_at: null }], "xmas").map((i) => i.id)).toEqual(["b"]);
    expect(sortLib(items, []).map((i) => i.id)).toEqual(["b", "a"]);
    expect(sortLib(items, ["a"]).map((i) => i.id)).toEqual(["a", "b"]);
  });
});
