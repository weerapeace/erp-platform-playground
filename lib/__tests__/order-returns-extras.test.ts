import { describe, expect, it } from "vitest";
import { ageTone, isTestOrder, thaiShopReason } from "../order-returns";

describe("สีอายุเรื่อง (ข้อ A)", () => {
  it("เหลือง = เกินวันเตือน · แดง = 30 วันขึ้นไป · เฉพาะรอของกลับ", () => {
    expect(ageTone("waiting", 5, 10)).toBeNull();
    expect(ageTone("waiting", 10, 10)).toBe("amber");
    expect(ageTone("waiting", 29, 10)).toBe("amber");
    expect(ageTone("waiting", 30, 10)).toBe("red");
    expect(ageTone("received", 60, 10)).toBeNull();
    expect(ageTone("waiting", null, 10)).toBeNull();
    // ตั้งวันเตือนเกิน 30 → แดงตามวันเตือน
    expect(ageTone("waiting", 40, 45)).toBeNull();
    expect(ageTone("waiting", 45, 45)).toBe("red");
  });
});

describe("ออเดอร์ทดสอบ (ข้อ C)", () => {
  it("ชื่อ ทดสอบ / test = ทดสอบ · ชื่อที่มีคำว่า test ปนอยู่ ≠ ทดสอบ", () => {
    expect(isTestOrder({ customer_name: "ทดสอบ" })).toBe(true);
    expect(isTestOrder({ customer_name: "Test" })).toBe(true);
    expect(isTestOrder({ customer_name: "testm00n" })).toBe(false);
    expect(isTestOrder({ customer_name: "brightestbong" })).toBe(false);
    expect(isTestOrder({ customer_name: null, note: null })).toBe(false);
  });
});

describe("แปลเหตุยกเลิกจากร้าน (ข้อ D)", () => {
  it("แปลที่รู้จัก · ไม่รู้จัก/ไทยอยู่แล้ว = คืนตามเดิม", () => {
    expect(thaiShopReason("Seller did not Ship")).toBe("ร้านไม่ได้ส่งของ (เกินกำหนดส่ง)");
    expect(thaiShopReason("Others / change of mind")).toBe("ลูกค้าเปลี่ยนใจ");
    expect(thaiShopReason("Others")).toBe("อื่น ๆ");
    expect(thaiShopReason("Unpaid Order")).toBe("ลูกค้าไม่ชำระเงิน");
    expect(thaiShopReason("Need to change delivery address")).toBe("ลูกค้าขอเปลี่ยนที่อยู่จัดส่ง");
    expect(thaiShopReason("Failed Delivery")).toBe("ส่งไม่สำเร็จ");
    expect(thaiShopReason("Parcel lost in transit. The eligible compensation has been credited into your seller wallet.")).toContain("พัสดุหาย");
    expect(thaiShopReason("ไม่ต้องการแล้ว")).toBe("ไม่ต้องการแล้ว");
    expect(thaiShopReason("")).toBeNull();
  });
});
