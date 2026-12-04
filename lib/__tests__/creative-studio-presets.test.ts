import { describe, expect, it } from "vitest";
import type { CardDoc, CardEl } from "@/lib/gift-card-design";
import { fillFromProject, ratioLabel, ratioOptions, sortTemplates, type FillData, type TemplateMeta } from "@/lib/creative-studio-presets";
import { withPriceMap } from "@/lib/creative-studio-check";

const base = { rot: 0, opacity: 1 } as const;
const text = (id: string, t: string, x = 0, y = 0): CardEl => ({ ...base, id, kind: "text", x, y, w: 50, h: 10, text: t, role: null });
const image = (id: string, src: string, x = 0, y = 0): CardEl => ({ ...base, id, kind: "image", x, y, w: 40, h: 40, src, fit: "cover" });
const doc = (els: CardEl[]): CardDoc => ({ w: 135, h: 135, bg: { color: "#ffffff", image: null, fit: "cover" }, els } as unknown as CardDoc);
const sizes = [{ key: "a" }];

const from: FillData = {
  products: [{ code: "JN-001", name: "กางเกงยีนส์ทรงตรง", image_key: "skus/old.jpg" }],
  prices: [{ code: "JN-001-S", list: 490, fake: 790 }],
  logoKey: "brands/a/logo.png",
};
const to: FillData = {
  products: [{ code: "JN-205", name: "กางเกงยีนส์ขากระบอก", image_key: "skus/new.jpg" }],
  prices: [{ code: "JN-205-S", list: 590, fake: 890 }],
  logoKey: "brands/b/logo.png",
};

describe("ratio labels / filter / sort", () => {
  it("reads common ratios", () => {
    expect(ratioLabel({ w: 1080, h: 1920 })).toBe("9:16");
    expect(ratioLabel({ w: 1080, h: 1350 })).toBe("4:5");
    expect(ratioLabel({ w: 1080, h: 1080 })).toBe("1:1");
    expect(ratioLabel({ w: 1920, h: 600 })).toBe("16:5");
    expect(ratioLabel({ w: 1001, h: 313 })).toBe("3.2:1");
  });
  it("lists ratios by how many templates have them", () => {
    const list = [{ sizes: [{ w: 1080, h: 1080 }] }, { sizes: [{ w: 1080, h: 1920 }, { w: 1080, h: 1080 }] }] as never[];
    expect(ratioOptions(list)).toEqual(["1:1", "9:16"]);
  });
  it("sorts by uses then recency, and filters by ratio", () => {
    const t = (id: string, w: number, h: number, updated_at: string) => ({ id, name: id, updated_at, sizes: [{ key: id, label: id, w, h }] });
    const list = [t("x", 1080, 1080, "2026-01-01"), t("y", 1080, 1920, "2026-02-01"), t("z", 1080, 1080, "2026-03-01")];
    const meta: Record<string, TemplateMeta> = { x: { uses: 5, last_used_at: null, source: null }, z: { uses: 1, last_used_at: null, source: null } };
    expect(sortTemplates(list, meta, "uses", null).map((r) => r.id)).toEqual(["x", "z", "y"]);
    expect(sortTemplates(list, meta, "recent", null).map((r) => r.id)).toEqual(["z", "y", "x"]);
    expect(sortTemplates(list, meta, "uses", "9:16").map((r) => r.id)).toEqual(["y"]);
  });
});

describe("fillFromProject (no AI)", () => {
  it("swaps name, code, prices, cover and logo from the source project", () => {
    const docs = { a: doc([
      text("t1", "กางเกงยีนส์ทรงตรง รุ่น JN-001"),
      text("t2", "ลดเหลือ ฿490 จาก 790 บาท"),
      image("i1", "r2:skus/old.jpg"),
      image("i2", "r2:brands/a/logo.png", 100, 0),
    ]) };
    const r = fillFromProject(docs, sizes, from, to);
    const els = r.docs.a.els;
    expect(els.find((e) => e.id === "t1")?.text).toBe("กางเกงยีนส์ขากระบอก รุ่น JN-205");
    expect(els.find((e) => e.id === "t2")?.text).toBe("ลดเหลือ ฿590 จาก 890 บาท");
    expect(els.find((e) => e.id === "i1")?.src).toBe("r2:skus/new.jpg");
    expect(els.find((e) => e.id === "i2")?.src).toBe("r2:brands/b/logo.png");
    expect(r.changes.sort()).toEqual(["ชื่อสินค้า", "รหัสสินค้า", "ราคา", "รูปสินค้า", "โลโก้"].sort());
  });
  it("turns a 'วางรูปสินค้า' frame into the product photo", () => {
    const frame: CardEl = { ...base, id: "s1", kind: "shape", x: 10, y: 10, w: 50, h: 50, shape: "rect", fill: "#94a3b8" };
    const label: CardEl = { ...text("l1", "วางรูปสินค้า"), x: 10, y: 10, w: 50, h: 50 };
    const r = fillFromProject({ a: doc([frame, label, text("t", "หัวข้อ")]) }, sizes, null, to);
    const els = r.docs.a.els;
    expect(els).toHaveLength(2);
    expect(els[0]).toMatchObject({ kind: "image", src: "r2:skus/new.jpg", x: 10, w: 50, fit: "cover" });
    expect(r.changes).toContain("รูปสินค้า");
  });
  it("without a known source: one price → selling price, nothing else guessed", () => {
    const r = fillFromProject({ a: doc([text("t", "เพียง ฿399"), text("n", "ยีนส์รุ่นเก่า")]) }, sizes, null, to);
    expect(r.docs.a.els[0].text).toBe("เพียง ฿590");
    expect(r.docs.a.els[1].text).toBe("ยีนส์รุ่นเก่า");
  });
  it("does nothing when the project has nothing to fill", () => {
    const docs = { a: doc([text("t", "ราคา ฿490")]) };
    const r = fillFromProject(docs, sizes, from, { products: [], prices: [], logoKey: null });
    expect(r.changes).toEqual([]);
    expect(r.docs.a.els[0].text).toBe("ราคา ฿490");
  });
  it("swaps prices together so a new price never gets swapped again", () => {
    const out = withPriceMap({ a: doc([text("t", "฿100 / ฿200")]) }, new Map([[100, 200], [200, 300]]));
    expect(out.a.els[0].text).toBe("฿200 / ฿300");
  });
});
