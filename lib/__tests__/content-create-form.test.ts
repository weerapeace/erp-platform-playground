import { describe, expect, it } from "vitest";
import { changedFields, fitBrandPlatforms, missingForReal } from "@/lib/content-create-form";

describe("ป๊อปสร้างคอนเทนต์ป๊อปเดียว", () => {
  it("ตัดช่องทางที่แบรนด์ไม่ลง · ไม่เหลือ = ใช้ของแบรนด์ · ยังไม่ตั้ง = เหมือนเดิม", () => {
    expect(fitBrandPlatforms(["instagram", "tiktok"], ["instagram", "line"])).toEqual(["instagram"]);
    expect(fitBrandPlatforms(["tiktok"], ["line"])).toEqual(["line"]);
    expect(fitBrandPlatforms(["tiktok"], undefined)).toEqual(["tiktok"]);
    expect(fitBrandPlatforms(["tiktok"], [])).toEqual([]);
  });
  it("บอกว่ายังขาดอะไรถ้าจะสร้างของจริง", () => {
    expect(missingForReal({ mediaCount: 0, platforms: [], post_types: [], brand_id: "", date: "" })).toEqual(["media", "platforms", "post_types", "brand", "date"]);
    expect(missingForReal({ mediaCount: 1, platforms: ["line"], post_types: ["image"], brand_id: "b", date: "2027-01-03" })).toEqual([]);
  });
  it("แก้แผน = ส่งเฉพาะช่องที่เปลี่ยน · ว่างกับ undefined นับว่าเท่ากัน", () => {
    expect(changedFields({ title: "ใหม่", brief: null, products: [{ a: 1 }] }, { title: "เดิม", products: [{ a: 1 }] })).toEqual({ title: "ใหม่" });
  });
});
