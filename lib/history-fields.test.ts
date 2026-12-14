import { describe, expect, it } from "vitest";
import { compactDiff, diffText, hasFieldHistory, fieldLangOf } from "./history-fields";

describe("history-fields", () => {
  it("knows which fields keep history", () => {
    expect(hasFieldHistory("parent_skus_v2", "introduction_en")).toBe(true);
    expect(hasFieldHistory("skus_v2", "list_price")).toBe(true);
    expect(hasFieldHistory("skus_v2", "fake_price")).toBe(true);
    expect(hasFieldHistory("skus_v2", "standard_price")).toBe(false);
    expect(hasFieldHistory("customers", "name")).toBe(false);
  });
  it("labels language", () => {
    expect(fieldLangOf("introduction")).toBe("th");
    expect(fieldLangOf("introduction_en")).toBe("en");
    expect(fieldLangOf("english_description")).toBe("en");
    expect(fieldLangOf("list_price")).toBe(null);
  });
  it("diffs words and rebuilds both sides", () => {
    const a = "Louis Montini pin set of 3", b = "Louis Montini enamel pin set of 3";
    const d = diffText(a, b);
    expect(d.filter((x) => x.t !== "add").map((x) => x.s).join("")).toBe(a);
    expect(d.filter((x) => x.t !== "del").map((x) => x.s).join("")).toBe(b);
    expect(d.some((x) => x.t === "add" && x.s.includes("enamel"))).toBe(true);
    expect(d.some((x) => x.t === "del")).toBe(false);
  });
  it("handles Thai and empty values", () => {
    const d = diffText("เข็มกลัดโลหะ เซ็ต 3 ชิ้น", "เข็มกลัดหมุดโลหะเคลือบ เซ็ต 3 ชิ้น");
    expect(d.filter((x) => x.t !== "del").map((x) => x.s).join("")).toBe("เข็มกลัดหมุดโลหะเคลือบ เซ็ต 3 ชิ้น");
    expect(diffText(null, "abc")).toEqual([{ t: "add", s: "abc" }]);
    expect(diffText("abc", "")).toEqual([{ t: "del", s: "abc" }]);
  });
  it("compacts long unchanged text", () => {
    const long = "ก".repeat(300);
    const c = compactDiff(diffText(`${long} x ${long}`, `${long} y ${long}`), 20);
    expect(c[0].s.startsWith("…")).toBe(true);
    expect(c[c.length - 1].s.endsWith("…")).toBe(true);
  });
});
