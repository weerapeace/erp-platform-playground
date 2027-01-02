import { describe, expect, it } from "vitest";
import { filterSources, rankSources, uniqueImages, type ImageSource } from "@/lib/content-image-sources";

const s = (id: string, p: Partial<ImageSource> = {}): ImageSource => ({ id, title: id, brandId: null, brandName: null, cover: null, count: null, words: [], ...p });

describe("แหล่งรูปของป๊อปสร้างคอนเทนต์", () => {
  it("ตรงรุ่นมาก่อน แล้วแบรนด์เดียวกัน ทุกแบรนด์ แบรนด์อื่น", () => {
    const list = [s("other", { brandId: "b2" }), s("all"), s("same", { brandId: "b1" }), s("code", { brandId: "b2", words: ["LM012"] })];
    expect(rankSources(list, "b1", "lm012").map((x) => x.id)).toEqual(["code", "same", "all", "other"]);
  });
  it("ไม่รู้แบรนด์/รุ่น = ลำดับเดิมของที่ไม่มีแบรนด์ก่อน", () => {
    expect(rankSources([s("a"), s("b")], null, null).map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("ค้นจากชื่อ แบรนด์ และคำประกอบ ต้องครบทุกคำ", () => {
    const list = [s("งานถ่าย", { brandName: "Nekomeow", words: ["NK01"] }), s("อีกอัน")];
    expect(filterSources(list, "neko nk01").length).toBe(1);
    expect(filterSources(list, "neko xx").length).toBe(0);
    expect(filterSources(list, " ").length).toBe(2);
  });
  it("รวมรูปแล้วไม่ซ้ำ", () => {
    expect(uniqueImages([{ key: "a", kind: "image" }], [{ key: "a", kind: "image" }, { key: "b", kind: "video" }]).map((x) => x.key)).toEqual(["a", "b"]);
  });
});
