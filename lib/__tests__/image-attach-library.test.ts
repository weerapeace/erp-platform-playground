import { describe, expect, it } from "vitest";
import { splitLibraryPicks } from "@/lib/library-picks";

describe("เลือกรูปจากคลัง — ข้ามรูปที่แนบแล้ว", () => {
  it("รูปที่อยู่ในช่องแล้วถูกข้าม ลำดับคงตามที่กด", () => {
    const r = splitLibraryPicks([{ r2_key: "b" }, { r2_key: "a" }, { r2_key: "c" }], ["a"]);
    expect(r.fresh.map((x) => x.r2_key)).toEqual(["b", "c"]);
    expect(r.skipped).toBe(1);
  });
  it("เลือกรูปเดียวกันซ้ำในรอบเดียว = นับครั้งเดียว", () => {
    const r = splitLibraryPicks([{ r2_key: "x" }, { r2_key: "x" }], []);
    expect(r.fresh).toHaveLength(1);
    expect(r.skipped).toBe(1);
  });
  it("ไม่มีรูปซ้ำ = ได้ครบ", () => {
    expect(splitLibraryPicks([{ r2_key: "x" }], ["y"]).skipped).toBe(0);
  });
});
