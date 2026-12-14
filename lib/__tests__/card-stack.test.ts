import { describe, expect, it } from "vitest";
import { buildStack, clipBases, type StackEl } from "@/lib/card-stack";

const el = (id: string, x: Partial<StackEl> = {}): StackEl => ({ id, kind: "image", ...x });
const adj = (id: string, x: Partial<StackEl> = {}): StackEl => ({ id, kind: "adjust", ...x });
const ids = (n: ReturnType<typeof buildStack>): unknown =>
  n.map((x) => (x.t === "bg" ? "bg" : x.t === "el" ? x.e.id : x.t === "adj" ? { adj: x.e.id, kids: ids(x.kids) } : { clip: x.base.id, kids: x.kids.map((k) => k.id) }));

describe("card-stack — ชั้นปรับ / มาสก์ตัด", () => {
  it("ไม่มีของใหม่ = ลำดับเดิมทุกชิ้น", () => {
    expect(ids(buildStack([el("a"), el("b")]))).toEqual(["a", "b"]);
  });
  it("ชั้นปรับทั้งการ์ด = ครอบทุกอย่างใต้ รวมพื้น · ชิ้นบนชั้นปรับไม่โดน", () => {
    expect(ids(buildStack([el("a"), adj("w"), el("b")], { bg: true }))).toEqual([{ adj: "w", kids: ["bg", "a"] }, "b"]);
  });
  it("ชั้นปรับในกลุ่ม = เฉพาะชิ้นกลุ่มเดียวกันที่อยู่ใต้", () => {
    expect(ids(buildStack([el("a"), el("b", { group: "g" }), el("c", { group: "g" }), adj("w", { group: "g" })]))).toEqual(["a", { adj: "w", kids: ["b", "c"] }]);
  });
  it("ชั้นปรับแบบตัด = เฉพาะชั้นติดใต้", () => {
    expect(ids(buildStack([el("a"), el("b"), adj("w", { clip: true })]))).toEqual(["a", { adj: "w", kids: ["b"] }]);
  });
  it("มาสก์ตัด: ต่อกันหลายชั้นเข้าฐานเดียว · ชั้นไม่ตัดเริ่มใหม่", () => {
    const s = buildStack([el("base"), el("p1", { clip: true }), el("p2", { clip: true }), el("top")]);
    expect(ids(s)).toEqual([{ clip: "base", kids: ["p1", "p2"] }, "top"]);
    expect(clipBases(s).map((e) => e.id)).toEqual(["base"]);
  });
  it("ชั้นล่างสุดตั้งตัด = ไม่มีฐาน วาดปกติ · ชั้นปรับซ่อน = ข้าม", () => {
    expect(ids(buildStack([el("p", { clip: true }), adj("w", { hidden: true }), el("b")]))).toEqual(["p", "b"]);
  });
  it("ฐานซ่อน/ชุดตัดซ่อนหมด = ไม่ต้องทำมาสก์", () => {
    expect(clipBases(buildStack([el("base", { hidden: true }), el("p", { clip: true })]))).toEqual([]);
    expect(clipBases(buildStack([el("base"), el("p", { clip: true, hidden: true })]))).toEqual([]);
  });
  it("มาสก์ตัดใต้ชั้นปรับทั้งการ์ด ยังหาฐานเจอ", () => {
    const s = buildStack([el("base"), el("p", { clip: true }), adj("w")]);
    expect(clipBases(s).map((e) => e.id)).toEqual(["base"]);
  });
});
