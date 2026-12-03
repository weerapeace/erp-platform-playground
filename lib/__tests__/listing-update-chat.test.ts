import { describe, expect, it } from "vitest";
import { chatUndoCall, CHAT_UPDATE_KEYS } from "@/lib/listing-update-chat";
import type { LineEditState } from "@/lib/line-listing-edit";

const L = "11111111-2222-3333-4444-555555555555";

describe("แก้สินค้าที่ขึ้นร้านแล้วจากแชต — คำสั่งย้อน (ส่งค่าเดิมกลับ)", () => {
  it("เรื่องที่ส่งจากแชตได้: ชื่อ รายละเอียด รูป รูปในรายละเอียด ราคา (ไม่รวมตัวเลือก/ข้อมูลจำเพาะ)", () => {
    expect([...CHAT_UPDATE_KEYS]).toEqual(["title", "description", "images", "desc_images", "price"]);
  });
  it("Shopee ชื่อ: สลับ before ↔ ค่าใหม่ · ช่องที่ไม่ได้แก้คงเป็น null", () => {
    const u = chatUndoCall({ url: "/api/shopee/listing-edit", label: "ชื่อ", body: { listing_id: L, before: { name: "เก่า", description: "ราย" }, edit: { name: "ใหม่", description: null } } }, { lineBefore: null });
    expect(u.lost).toEqual([]);
    expect(u.call?.body).toEqual({ listing_id: L, before: { name: "ใหม่", description: "ราย" }, edit: { name: "เก่า", description: null } });
  });
  it("Shopee รูป = ย้อนจากแชตไม่ได้ (บอกว่าเสียอะไร) แต่ชื่อในคำสั่งเดียวกันยังย้อนได้", () => {
    const u = chatUndoCall({ url: "/api/shopee/listing-edit", label: "ชื่อ + รูป", body: { listing_id: L, before: { name: "ก", description: "x" }, edit: { name: "ข", description: null }, images: { before_ids: ["a"], refs: ["r2:b"] } } }, { lineBefore: null });
    expect(u.lost).toContain("รูป (Shopee)");
    expect(u.call?.body.edit).toEqual({ name: "ก", description: null });
    const onlyImg = chatUndoCall({ url: "/api/shopee/listing-edit", label: "รูป", body: { listing_id: L, images: { before_ids: [], refs: [] } } }, { lineBefore: null });
    expect(onlyImg.call).toBeNull();
  });
  it("Shopee ราคา: คืนเฉพาะตัวเลือกที่เปลี่ยน · before = ราคาใหม่ (กันทับ)", () => {
    const u = chatUndoCall({ url: "/api/shopee/listing-prices", label: "ราคา", body: { listing_id: L, before: [{ model_id: "1", price: 100 }, { model_id: "2", price: 200 }], prices: [{ model_id: "2", label: "ดำ", price: 250 }] } }, { lineBefore: null });
    expect(u.call?.body).toEqual({ listing_id: L, before: [{ model_id: "1", price: 100 }, { model_id: "2", price: 250 }], prices: [{ model_id: "2", label: "ดำ", price: 200 }] });
  });
  it("TikTok ชื่อ/รายละเอียด สลับ · รูป/ตัวเลือก ย้อนไม่ได้", () => {
    const u = chatUndoCall({ url: "/api/tiktok-shop/listing-edit", label: "ชื่อ + รูป", body: { listing_id: L, before_title: "เก่า", title: "ใหม่", media: {} } }, { lineBefore: null });
    expect(u.call?.body).toEqual({ listing_id: L, before_title: "ใหม่", title: "เก่า" });
    expect(u.lost).toEqual(["รูป (TikTok)"]);
  });
  it("LINE: ส่งสำเนาฝั่งร้านก่อนแก้ทั้งชุด · ไม่มีสำเนา = ย้อนไม่ได้ · รูปในรายละเอียดย้อนไม่ได้", () => {
    const before = { name: "เก่า", brand: "", description: "", categoryId: null, categoryName: null, images: ["https://line/1.jpg"], variants: [] } as LineEditState;
    const u = chatUndoCall({ url: "/api/line-shopping/listing-edit", label: "ชื่อ", body: { listing_id: L, edit: { ...before, name: "ใหม่" } } }, { lineBefore: before });
    expect(u.call?.body).toEqual({ listing_id: L, edit: before });
    expect(chatUndoCall({ url: "/api/line-shopping/listing-edit", label: "ชื่อ", body: { listing_id: L } }, { lineBefore: null }).call).toBeNull();
    expect(chatUndoCall({ url: "/api/line-shopping/desc-images", label: "รูปในรายละเอียด", body: { listing_id: L } }, { lineBefore: before }).lost).toEqual(["รูปในรายละเอียด (LINE)"]);
  });
});
