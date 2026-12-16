import { describe, expect, it } from "vitest";
import { guessSlots, normalizePhotoRead, photoReadSystem, PHOTO_SLOTS } from "@/lib/product-photo-read";

describe("guessSlots — เดาแบบรูปจากฝ่ายถ่ายรูป", () => {
  it("ไม่มีชื่อบอก = เรียงตามลำดับ สินค้า → รายละเอียด → ขนาด", () => {
    expect(guessSlots(["IMG_1.jpg", "IMG_2.jpg", "IMG_3.jpg"])).toEqual(["product", "detail", "size"]);
  });
  it("ชื่อไฟล์บอกแบบ = ใช้ตามชื่อ", () => {
    expect(guessSlots(["ขนาด.jpg", "main.jpg", "detail-1.jpg"])).toEqual(["size", "product", "detail"]);
  });
  it("แบบที่มีแล้วข้ามไป · เกิน 3 รูป = รายละเอียด", () => {
    expect(guessSlots(["a.jpg", "b.jpg"], ["product"])).toEqual(["detail", "size"]);
    expect(guessSlots(["a.jpg", "b.jpg", "c.jpg", "d.jpg"])[3]).toBe("detail");
  });
  it("มี 3 แบบ", () => { expect(PHOTO_SLOTS).toEqual(["product", "detail", "size"]); });
});

describe("normalizePhotoRead — กรองคำตอบ AI", () => {
  it("สีต้องตรงรายการ ไม่งั้นเป็น color_raw", () => {
    expect(normalizePhotoRead({ color: "ทอง" }, ["ทอง", "เงิน"]).color).toBe("ทอง");
    const r = normalizePhotoRead({ color: "ทองเหลืองรมดำ" }, ["ทอง"]);
    expect(r.color).toBeUndefined();
    expect(r.color_raw).toBe("ทองเหลืองรมดำ");
  });
  it("ตัวเลข: ตัดหน่วย ปัด 0.1 · ทิ้งค่า 0 / ติดลบ / ไม่ใช่ตัวเลข", () => {
    const r = normalizePhotoRead({ size_l: "3.25 cm", size_h: 0, size_t: -1, weight_g: "abc", inner_w: 2 });
    expect(r.size_l).toBe(3.3);
    expect(r.size_h).toBeUndefined();
    expect(r.size_t).toBeUndefined();
    expect(r.weight_g).toBeUndefined();
    expect(r.inner_w).toBe(2);
  });
  it("ข้อความว่าง/ไม่ใช่ข้อความ = ไม่ใส่ · ของแปลก = ได้ object ว่าง", () => {
    expect(normalizePhotoRead({ material: "  ", name: 5 })).toEqual({});
    expect(normalizePhotoRead(null)).toEqual({});
    expect(normalizePhotoRead("x")).toEqual({});
  });
});

describe("photoReadSystem", () => {
  it("ใส่รายการสีและบอกห้ามเดาขนาด", () => {
    const s = photoReadSystem(["ทอง", "เงิน"], { type: "ห่วง" });
    expect(s).toContain("ทอง");
    expect(s).toContain("ห่วง");
    expect(s).toMatch(/ไม้บรรทัด/);
  });
});
