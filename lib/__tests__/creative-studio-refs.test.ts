import { describe, it, expect } from "vitest";
import { cleanSourceUrl, isFetchableImageUrl, normHex, normalizeResult, reorderIds, readSystemPrompt } from "@/lib/creative-studio-refs";

describe("normalizeResult — ผลอ่าน AI / ที่คนแก้", () => {
  it("สีผิดรูปถูกตัด · สีซ้ำรวม · #abc → #aabbcc", () => {
    const r = normalizeResult({ palette: [{ hex: "#ABC", name: "ฟ้า" }, { hex: "aabbcc" }, { hex: "red" }, "#112233"] });
    expect(r.palette).toEqual([{ hex: "#aabbcc", name: "ฟ้า" }, { hex: "#112233", name: "" }]);
  });
  it("กล่องรับทั้ง 0–1 และเปอร์เซ็นต์ · ล้นขอบถูกตัด · เล็กเกินทิ้ง · ชนิดแปลก = ข้อความอื่น", () => {
    const r = normalizeResult({ zones: [
      { t: "headline", x: 10, y: 5, w: 50, h: 20, c: "SALE" },
      { t: "weird", x: 0.8, y: 0.9, w: 0.5, h: 0.5 },
      { t: "cta", x: 0.1, y: 0.1, w: 0.001, h: 0.2 },
    ] });
    expect(r.zones).toHaveLength(2);
    expect(r.zones[0]).toEqual({ t: "headline", x: 0.1, y: 0.05, w: 0.5, h: 0.2, c: "SALE" });
    expect(r.zones[1]).toMatchObject({ t: "text", w: 0.2, h: 0.1 });
  });
  it("ค่าเสีย/ว่าง ไม่พัง", () => {
    expect(normalizeResult(null)).toEqual({ palette: [], zones: [], fonts: [], mood: "", notes: "" });
    expect(normalizeResult({ fonts: ["Kanit", "Kanit", { name: "Prompt", role: "ราคา" }] }).fonts).toEqual([{ name: "Kanit", role: "" }, { name: "Prompt", role: "ราคา" }]);
  });
});

describe("ลิงก์", () => {
  it("หน้าต้นทาง ต้อง http(s) · ว่าง = null", () => {
    expect(cleanSourceUrl("")).toEqual({ ok: true, url: null });
    expect(cleanSourceUrl("javascript:alert(1)").ok).toBe(false);
    expect(cleanSourceUrl("https://pinterest.com/pin/1").ok).toBe(true);
  });
  it("ลิงก์รูปที่ให้ระบบไปดึง: https ภายนอกเท่านั้น", () => {
    expect(isFetchableImageUrl("https://cdn.example.com/a.jpg")).toBe(true);
    expect(isFetchableImageUrl("http://cdn.example.com/a.jpg")).toBe(false);
    expect(isFetchableImageUrl("https://localhost/a.jpg")).toBe(false);
    expect(isFetchableImageUrl("https://192.168.1.5/a.jpg")).toBe(false);
    expect(isFetchableImageUrl("https://172.20.0.1/a.jpg")).toBe(false);
  });
  it("normHex", () => { expect(normHex("FFF")).toBe("#ffffff"); expect(normHex("#12345")).toBeNull(); });
});

describe("reorderIds", () => {
  it("ต้องเป็นชุดเดิมครบ ไม่ซ้ำ", () => {
    expect(reorderIds(["a", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "b"]);
    expect(reorderIds(["a", "b"], ["a", "a"])).toBeNull();
    expect(reorderIds(["a", "b"], ["a", "x"])).toBeNull();
    expect(reorderIds(["a", "b"], "a,b")).toBeNull();
  });
});

it("คำสั่ง AI มีรายชื่อฟอนต์ในคลังเรา", () => {
  expect(readSystemPrompt(["Kanit", "Prompt"])).toContain("Kanit, Prompt");
});
