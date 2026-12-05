import { describe, expect, it } from "vitest";
import {
  closeActionOf, draftStatusOf, emptyConfig, parseCreateSettings, probeVerdict, profitCheck, promoPayPrice, sendModeOf, sendProblems,
  shopEnabled, shopeeAddVoucherBody, shopeeDiscountItemList, withinUndo, type DraftInput, type DraftTarget,
} from "@/lib/promo-create";

const H = 3600_000;
const NOW = Date.parse("2026-12-05T10:00:00Z");
const base = (over: Partial<DraftInput> = {}): DraftInput => ({
  kind: "discount", name: "12.12", start_at: new Date(NOW + 2 * H).toISOString(), end_at: new Date(NOW + 26 * H).toISOString(),
  config: { ...emptyConfig(), value: 20 }, sku_ids: ["a"], targets: [{ platform: "shopee", brand_id: "b" }], ...over,
});

describe("แบบ A: ส่งผ่านระบบเฉพาะ Shopee ลดราคา/คูปอง", () => {
  it("sendModeOf", () => {
    expect(sendModeOf("discount", "shopee")).toBe("api");
    expect(sendModeOf("voucher", "shopee")).toBe("api");
    expect(sendModeOf("flash_sale", "shopee")).toBe("seller_center");
    expect(sendModeOf("discount", "lazada")).toBe("seller_center");
  });
});

describe("ตั้งค่าร้าน + เกณฑ์กำไร", () => {
  it("ค่าเริ่มต้น = Shopee/Lazada เปิด · ร้านอื่นปิด · เกณฑ์ 10%", () => {
    const s = parseCreateSettings(null);
    expect(s.min_margin_pct).toBe(10);
    expect(shopEnabled(s, "shopee", "x")).toBe(true);
    expect(shopEnabled(s, "tiktok", "x")).toBe(false);
  });
  it("ปิดร้านที่ตั้งไว้ได้ · เกณฑ์ผิดรูป = 10", () => {
    const s = parseCreateSettings({ shops: [{ platform: "lazada", brand_id: "x", enabled: false }], min_margin_pct: 150 });
    expect(shopEnabled(s, "lazada", "x")).toBe(false);
    expect(s.min_margin_pct).toBe(10);
  });
});

describe("ราคาโปร + ตรวจกำไร", () => {
  it("ลดราคา % ปัดเป็นบาท · ลดบาท", () => {
    expect(promoPayPrice("discount", 590, { mode: "pct", value: 20, min_spend: null, max_cap: null })).toBe(472);
    expect(promoPayPrice("discount", 590, { mode: "baht", value: 100, min_spend: null, max_cap: null })).toBe(490);
  });
  it("คูปอง % มีเพดาน · คูปองบาทกระจายตามขั้นต่ำ", () => {
    expect(promoPayPrice("voucher", 1000, { mode: "pct", value: 20, min_spend: 500, max_cap: 100 })).toBe(900);
    expect(promoPayPrice("voucher", 250, { mode: "baht", value: 100, min_spend: 500, max_cap: null })).toBe(200);
  });
  it("ขาดทุน / กำไรต่ำกว่าเกณฑ์ / ไม่รู้ทุน", () => {
    const fee = { pct: 10, fixed: 0 };
    expect(profitCheck(472, 499, fee, 10).flag).toBe("loss");
    expect(profitCheck(472, 380, fee, 10).flag).toBe("low");     // 472−47.2−380 = 44.8 → 9.5%
    expect(profitCheck(1032, 610, fee, 10).flag).toBe("ok");
    expect(profitCheck(500, null, fee, 10).flag).toBe("no_cost");
  });
});

describe("ตรวจก่อนส่ง", () => {
  it("ครบ = ไม่มีปัญหา", () => expect(sendProblems(base(), NOW)).toEqual([]));
  it("Shopee ลดราคา ต้องเริ่มหลังตอนนี้ ≥ 1 ชม.", () => {
    expect(sendProblems(base({ start_at: new Date(NOW + 30 * 60_000).toISOString() }), NOW).join()).toContain("1 ชั่วโมง");
  });
  it("คูปองต้องมีโค้ด จำนวนสิทธิ์ และเพดาน (ลด %)", () => {
    const p = sendProblems(base({ kind: "voucher", sku_ids: [] }), NOW).join(" ");
    expect(p).toContain("โค้ดคูปอง"); expect(p).toContain("จำนวนสิทธิ์"); expect(p).toContain("ลดสูงสุด");
  });
});

describe("ประกอบคำขอ Shopee", () => {
  it("รวมตัวเลือกของสินค้าเดียวกัน · ไม่มีตัวเลือก = item_promotion_price", () => {
    const list = shopeeDiscountItemList([
      { item_id: "1", model_id: "11", promo_price: 100 }, { item_id: "1", model_id: "12", promo_price: 110 }, { item_id: "2", model_id: null, promo_price: 50 },
    ]);
    expect(list).toEqual([
      { item_id: 1, purchase_limit: 0, model_list: [{ model_id: 11, model_promotion_price: 100 }, { model_id: 12, model_promotion_price: 110 }] },
      { item_id: 2, purchase_limit: 0, item_promotion_price: 50 },
    ]);
  });
  it("คูปองเฉพาะสินค้า = voucher_type 2 · ลด % มี max_price", () => {
    const b = shopeeAddVoucherBody("x", base().start_at!, base().end_at!, { ...emptyConfig(), mode: "pct", value: 10, max_cap: 50, quota: 100, voucher_code: "AB12" }, ["5", "5"]);
    expect(b).toMatchObject({ voucher_type: 2, reward_type: 2, percentage: 10, max_price: 50, item_id_list: [5], voucher_code: "AB12" });
  });
});

describe("ผลต่อร้าน · ปิดโปร · ตรวจสิทธิ์", () => {
  const t = (status: DraftTarget["status"], mode: DraftTarget["mode"] = "api"): DraftTarget => ({ platform: "shopee", brand_id: "b", mode, status });
  it("draftStatusOf", () => {
    expect(draftStatusOf([t("pending"), t("pending", "seller_center")])).toBe("draft");
    expect(draftStatusOf([t("sent"), t("failed")])).toBe("partial");
    expect(draftStatusOf([t("failed")])).toBe("failed");
    expect(draftStatusOf([t("closed")])).toBe("closed");
    expect(draftStatusOf([t("sent"), t("closed")])).toBe("sent");
  });
  it("ยังไม่เริ่ม = ลบ · กำลังใช้ = จบ · จบแล้ว = ไม่ทำ", () => {
    expect(closeActionOf(new Date(NOW + H).toISOString(), new Date(NOW + 2 * H).toISOString(), NOW)).toBe("delete");
    expect(closeActionOf(new Date(NOW - H).toISOString(), new Date(NOW + H).toISOString(), NOW)).toBe("end");
    expect(closeActionOf(new Date(NOW - 2 * H).toISOString(), new Date(NOW - H).toISOString(), NOW)).toBe("none");
    expect(withinUndo(new Date(NOW - 30 * 60_000).toISOString(), NOW)).toBe(true);
  });
  it("probeVerdict: ไม่มีสิทธิ์ = false · หาโปรไม่เจอ = true", () => {
    expect(probeVerdict("error_permission", "no permission").ok).toBe(false);
    expect(probeVerdict("discount.discount_not_exist", "Discount not found").ok).toBe(true);
    expect(probeVerdict("error_auth", "Invalid access_token").ok).toBe(null);
  });
});
