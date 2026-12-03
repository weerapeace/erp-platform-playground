import { describe, expect, it } from "vitest";
import {
  deleteBlockers, isRemoveShop, lazadaRemoveState, lineRemoveState, removeConfirmOk, removeConfirmWord, removeSummary, shopeeRemoveState, tiktokRemoveState, unlistBlockers,
} from "@/lib/platform-listing-remove";

describe("สถานะบนร้าน → แบบรวม", () => {
  it("Shopee", () => {
    expect(shopeeRemoveState("NORMAL")).toBe("selling");
    expect(shopeeRemoveState("UNLIST")).toBe("unlisted");
    expect(shopeeRemoveState("SELLER_DELETE")).toBe("gone");
    expect(shopeeRemoveState("BANNED")).toBe("frozen");
    expect(shopeeRemoveState("REVIEWING")).toBe("review");
  });
  it("Lazada: ปิดทุก SKU = ปิดขาย · มีตัวเปิด = เปิดขาย · ลบ/ระงับดูที่สินค้า", () => {
    expect(lazadaRemoveState("Active", ["inactive", "inactive"])).toBe("unlisted");
    expect(lazadaRemoveState("Active", ["inactive", "active"])).toBe("selling");
    expect(lazadaRemoveState("Deleted", ["active"])).toBe("gone");
    expect(lazadaRemoveState("Suspended", ["active"])).toBe("frozen");
    expect(lazadaRemoveState("Pending QC", ["active"])).toBe("review");
  });
  it("TikTok + LINE", () => {
    expect(tiktokRemoveState("ACTIVATE")).toBe("selling");
    expect(tiktokRemoveState("SELLER_DEACTIVATED")).toBe("unlisted");
    expect(tiktokRemoveState("DELETED")).toBe("gone");
    expect(tiktokRemoveState("FREEZE")).toBe("frozen");
    expect(tiktokRemoveState("DRAFT")).toBe("draft");
    expect(lineRemoveState(false)).toBe("unlisted");
    expect(lineRemoveState(true)).toBe("selling");
    expect(lineRemoveState(true, false)).toBe("gone");
  });
  it("ร้านที่รองรับ", () => {
    expect(isRemoveShop("shopee")).toBe(true);
    expect(isRemoveShop("line_shopping")).toBe(true);
    expect(isRemoveShop("line_oa")).toBe(false);
    expect(isRemoveShop(null)).toBe(false);
  });
});

describe("พิมพ์ยืนยันลบถาวร", () => {
  it("1 รายการ = รหัสรุ่น (ไม่มี = เลขบนร้าน) · หลายรายการ = จำนวน · ไม่สนตัวพิมพ์เล็กใหญ่", () => {
    expect(removeConfirmWord([{ code: "KCPB014", externalId: "123" }])).toBe("KCPB014");
    expect(removeConfirmWord([{ code: null, externalId: "57058295648" }])).toBe("57058295648");
    expect(removeConfirmWord([{ code: "A", externalId: "1" }, { code: "B", externalId: "2" }])).toBe("2");
    expect(removeConfirmOk([{ code: "KCPB014", externalId: "123" }], " kcpb014 ")).toBe(true);
    expect(removeConfirmOk([{ code: "KCPB014", externalId: "123" }], "KCPB01")).toBe(false);
    expect(removeConfirmOk([{ code: null, externalId: null }], "")).toBe(false);
  });
});

describe("เงื่อนไขปิดขาย / ลบ", () => {
  it("ข้อ 1: ลบได้เฉพาะตัวที่ปิดขาย/ร่าง · ไม่อยู่แล้ว/ถูกระงับ = ไม่ได้", () => {
    expect(deleteBlockers("selling", { requireUnlisted: true }).join()).toContain("ปิดการขายก่อน");
    expect(deleteBlockers("unlisted", { requireUnlisted: true })).toEqual([]);
    expect(deleteBlockers("draft", { requireUnlisted: true })).toEqual([]);
    expect(deleteBlockers("gone", { requireUnlisted: true }).join()).toContain("ไม่อยู่บนร้าน");
    expect(deleteBlockers("frozen", { requireUnlisted: false }).join()).toContain("ระงับ");
    expect(deleteBlockers("selling", { requireUnlisted: false })).toEqual([]);
  });
  it("ปิดขาย: รอตรวจ/ระงับ/ไม่อยู่ = ทำไม่ได้", () => {
    expect(unlistBlockers("selling")).toEqual([]);
    expect(unlistBlockers("review").length).toBe(1);
    expect(unlistBlockers("frozen").length).toBe(1);
  });
  it("สรุปผล", () => {
    expect(removeSummary("delete", [{ listing_id: "a", ok: true }, { listing_id: "b", ok: false, skipped: true }, { listing_id: "c", ok: false }])).toBe("ลบแล้ว 1 รายการ · ข้าม 1 · ไม่สำเร็จ 1");
    expect(removeSummary("relist", [{ listing_id: "a", ok: true }])).toBe("เปิดขายกลับแล้ว 1 รายการ");
  });
});
