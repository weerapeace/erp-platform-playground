import { describe, expect, it } from "vitest";
import {
  bkkDateTimeIso, costFlag, effectivePromoPrice, parseLazFlash, parseLazFlexi, parseLazVouchers, promoKeyFromCoverNote, coverNoteOf,
  promoOverlaps, promoPhase, promoTitle, remindersDue, ttsPromoItems, ttsPromoToRow,
  cleanAlias, daysLeft, emptyAgg, isIdleCoupon, orderItemRef, pctChange, promoItemMatcher, resultWindows, worthVerdict,
} from "../promo-center";
import { parseAddOnDeals, parseBundleDeals, parseDiscountItems, parseFlashSaleItems } from "../shopee-promos";

const NOW = Date.parse("2026-12-01T03:00:00Z");
const iso = (h: number) => new Date(NOW + h * 3600_000).toISOString();

describe("Lazada readers", () => {
  it("vouchers: money + percent + min spend", () => {
    const r = parseLazVouchers({ data: { total: "2", data_list: [
      { id: "91", voucher_name: "ลด100", voucher_discount_type: "MONEY_VALUE_OFF", offering_money_value_off: "100", criteria_over_money: "999", period_start_time: "1764547200000", period_end_time: "1765152000000", status: "ONGOING", issued: "500", voucher_type: "COLLECTIBLE_VOUCHER", apply: "ENTIRE_SHOP" },
      { id: "92", voucher_name: "ลด10%", voucher_discount_type: "PERCENTAGE_DISCOUNT_OFF", offering_percentage_discount_off: "10", max_discount_offering_money_value: "200", criteria_over_money: "0", status: "NOT_START", apply: "SPECIFIC_PRODUCTS" },
    ] } });
    expect(r.total).toBe(2);
    expect(r.rows[0]).toMatchObject({ kind: "voucher", promo_id: "91", detail: "ซื้อครบ ฿999 ลด ฿100", usage_quantity: 500, discount_amount: 100 });
    expect(r.rows[0].start_at).toBe(new Date(1764547200000).toISOString());
    expect(r.rows[1].detail).toBe("ลด 10% สูงสุด ฿200 (บางสินค้า)");
  });
  it("flexi combo → bundle (tiers) / gift → add_on", () => {
    const r = parseLazFlexi({ data: { data_list: [
      { id: "7", name: "ซื้อ2ลด", discount_type: "money", criteria_type: "QUANTITY", criteria_value: ["2", "3"], discount_value: ["50", "100"], status: "ONGOING", order_numbers: "10", order_used_numbers: "4" },
      { id: "8", name: "แถม", discount_type: "freeGift", criteria_type: "AMOUNT", criteria_value: ["1000"], discount_value: [], status: "FINISH" },
    ] } });
    expect(r.rows[0]).toMatchObject({ kind: "bundle", detail: "ซื้อ 2 ชิ้น ลด ฿50 · ซื้อ 3 ชิ้น ลด ฿100", current_usage: 4 });
    expect(r.rows[1]).toMatchObject({ kind: "add_on", detail: "ซื้อครบ ฿1,000 ได้ของแถม" });
  });
  it("store flash sale: Bangkok local time + sku prices", () => {
    const r = parseLazFlash({ data: { data_list: [{ id: "5", period_start_time: "2026-12-12 00:00:00", period_end_time: "2026-12-12 02:00:00", status: "NOT_START", sku_model_list: [{ item_id: "11", sku_id: "22", price: "199.00", sku_quantity: "6" }] }] } });
    expect(r.rows[0].start_at).toBe("2026-12-11T17:00:00.000Z");
    expect(r.items.get("5")?.[0]).toMatchObject({ item_id: "11", model_id: "22", promo_price: 199, promo_stock: 6 });
  });
  it("bkkDateTimeIso handles ms strings", () => {
    expect(bkkDateTimeIso("1764547200000")).toBe(new Date(1764547200000).toISOString());
    expect(bkkDateTimeIso("bad")).toBeNull();
  });
});

describe("Shopee new readers", () => {
  it("bundle deal tiers", () => {
    const r = parseBundleDeals({ response: { more: false, bundle_deal_list: [{ bundle_deal_id: 3, name: "ซื้อ 2", start_time: 1764547200, end_time: 1765152000, bundle_deal_rule: { rule_type: 2, discount_percentage: 10, min_amount: 2, additional_tiers: [{ min_amount: 3, discount_percentage: 15 }] } }] } });
    expect(r.rows[0]).toMatchObject({ kind: "bundle", promo_id: "3", detail: "ซื้อ 2 ชิ้น ลด 10% · ซื้อ 3 ชิ้น ลด 15%", sub_type: "DISCOUNT_PERCENTAGE" });
  });
  it("add-on deal: gift with min spend", () => {
    const r = parseAddOnDeals({ response: { add_on_deal_list: [{ add_on_deal_id: 9, add_on_deal_name: "แถม", promotion_type: 1, purchase_min_spend: 990, per_gift_num: 1, source: 1, start_time: 1, end_time: 2 }] } });
    expect(r.rows[0]).toMatchObject({ kind: "add_on", detail: "ซื้อครบ ฿990 ได้ของแถม 1 ชิ้น" });
  });
  it("discount items: with and without models", () => {
    const r = parseDiscountItems({ response: { status: "ongoing", more: false, item_list: [
      { item_id: 1, item_name: "A", item_original_price: 1000, item_promotion_price: 800, model_list: [] },
      { item_id: 2, item_name: "B", item_original_price: 0, item_promotion_price: 0, model_list: [{ model_id: 21, model_name: "ดำ", model_original_price: 500, model_promotion_price: 450 }] },
    ] } });
    expect(r.items).toEqual([
      expect.objectContaining({ item_id: "1", model_id: "", promo_price: 800, discount_pct: 20 }),
      expect.objectContaining({ item_id: "2", model_id: "21", model_name: "ดำ", promo_price: 450, discount_pct: 10 }),
    ]);
  });
  it("flash sale items: models win over item_info", () => {
    const r = parseFlashSaleItems({ response: { total_count: 2, item_info: [{ item_id: 1, item_name: "A" }, { item_id: 2, item_name: "B", original_price: 300, input_promotion_price: 199, item_status: 1 }], models: [{ item_id: 1, model_id: 11, original_price: 500, input_promotion_price: 299, status: 1 }] } });
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({ item_id: "1", model_id: "11", item_name: "A", promo_price: 299, status: "enabled" });
    expect(r.items[1]).toMatchObject({ item_id: "2", model_id: "", promo_price: 199 });
  });
});

describe("TikTok → central rows", () => {
  it("maps type + items", () => {
    const p = { id: "a1", title: "ลด", type: "DIRECT_DISCOUNT", typeLabel: "", status: "ONGOING", statusLabel: "", begin: 1764547200, end: 1765152000, productLevel: "VARIATION", detail: null,
      products: [{ productId: "p1", price: null, discount: 20, skus: [{ skuId: "s1", price: null, discount: 25 }] }] };
    expect(ttsPromoToRow(p)).toMatchObject({ kind: "discount", sub_type: "DIRECT_DISCOUNT", item_count: 1 });
    expect(ttsPromoItems(p)[0]).toMatchObject({ item_id: "p1", model_id: "s1", discount_pct: 25, promo_price: null });
    expect(ttsPromoToRow({ ...p, type: "GIFT_WITH_PURCHASE" }).kind).toBe("add_on");
  });
});

describe("phase", () => {
  it("time + shop status", () => {
    expect(promoPhase({ status: null, start_at: iso(2), end_at: iso(5) }, NOW)).toBe("upcoming");
    expect(promoPhase({ status: "ONGOING", start_at: iso(-2), end_at: iso(5) }, NOW)).toBe("ongoing");
    expect(promoPhase({ status: null, start_at: iso(-5), end_at: iso(-1) }, NOW)).toBe("ended");
    expect(promoPhase({ status: "SUSPEND", start_at: iso(-5), end_at: iso(5) }, NOW)).toBe("off");
    expect(promoPhase({ status: "disabled", start_at: iso(1), end_at: iso(5) }, NOW)).toBe("off");
    expect(promoPhase({ status: "expired", start_at: iso(-5), end_at: iso(5) }, NOW)).toBe("ended");
  });
});

describe("overlaps", () => {
  const P = (id: string, kind: string, s: number, e: number, status: string | null = null) => ({ platform: "shopee", kind, promo_id: id, status, start_at: iso(s), end_at: iso(e) });
  const I = (id: string, kind: string, item: string, model = "") => ({ platform: "shopee", kind, promo_id: id, item_id: item, model_id: model });
  it("same item in 2 price promos at the same time", () => {
    const m = promoOverlaps([P("d1", "discount", -1, 48), P("f1", "flash_sale", 24, 26), P("f2", "flash_sale", 72, 74)],
      [I("d1", "discount", "100", "1"), I("f1", "flash_sale", "100", "1"), I("f2", "flash_sale", "100", "1"), I("d1", "discount", "200", "")], NOW);
    expect(m.get("shopee|discount|d1")?.with.has("shopee|flash_sale|f1")).toBe(true);
    expect(m.get("shopee|discount|d1")?.items).toBe(1);
    expect(m.has("shopee|flash_sale|f2")).toBe(false);
  });
  it("ignores vouchers, different models, ended/off promos", () => {
    const m = promoOverlaps([P("d1", "discount", -1, 48), P("d2", "discount", -1, 48), P("v1", "voucher", -1, 48), P("d3", "discount", -10, -2), P("d4", "discount", -1, 48, "disabled")],
      [I("d1", "discount", "1", "a"), I("d2", "discount", "1", "b"), I("v1", "voucher", "1", "a"), I("d3", "discount", "1", "a"), I("d4", "discount", "1", "a")], NOW);
    expect(m.size).toBe(0);
  });
  it("whole-item entry overlaps every model", () => {
    const m = promoOverlaps([P("d1", "discount", -1, 48), P("d2", "discount", -1, 48)], [I("d1", "discount", "1", ""), I("d2", "discount", "1", "x")], NOW);
    expect(m.get("shopee|discount|d2")?.items).toBe(1);
  });
});

describe("cost", () => {
  it("effective price + flags", () => {
    expect(effectivePromoPrice({ promo_price: 450, discount_pct: null, original_price: 500 })).toBe(450);
    expect(effectivePromoPrice({ promo_price: null, discount_pct: 20, original_price: 500 })).toBe(400);
    expect(effectivePromoPrice({ promo_price: null, discount_pct: 20, original_price: null })).toBeNull();
    expect(costFlag(300, 350)).toBe("below_cost");
    expect(costFlag(400, 350)).toBe("thin");
    expect(costFlag(600, 350)).toBe("ok");
    expect(costFlag(600, null)).toBe("no_cost");
    expect(costFlag(null, 350)).toBe("no_price");
  });
});

describe("reminders", () => {
  const base = { platform: "shopee", promo_id: "1", status: null };
  it("start within 24h once per start time", () => {
    const p = { ...base, kind: "flash_sale", start_at: iso(5), end_at: iso(7) };
    expect(remindersDue(p, NOW)).toEqual(["start"]);
    expect(remindersDue({ ...p, notified: { start: p.start_at } }, NOW)).toEqual([]);
    expect(remindersDue({ ...p, notified: { start: iso(1) } }, NOW)).toEqual(["start"]);
  });
  it("end within 24h only for promos longer than a day", () => {
    expect(remindersDue({ ...base, kind: "discount", start_at: iso(-72), end_at: iso(10) }, NOW)).toEqual(["end"]);
  });
  it("voucher quota ≥ 90%", () => {
    expect(remindersDue({ ...base, kind: "voucher", start_at: iso(-72), end_at: iso(200), usage_quantity: 100, current_usage: 95 }, NOW)).toEqual(["quota"]);
    expect(remindersDue({ ...base, kind: "voucher", start_at: iso(-72), end_at: iso(200), usage_quantity: 100, current_usage: 50 }, NOW)).toEqual([]);
  });
  it("nothing for ended/off", () => {
    expect(remindersDue({ ...base, kind: "discount", start_at: iso(-72), end_at: iso(-1) }, NOW)).toEqual([]);
  });
});

describe("misc", () => {
  it("title fallback + cover note link", () => {
    expect(promoTitle({ name: null, code: null, kind: "flash_sale", start_at: "2026-12-11T17:00:00.000Z" })).toBe("Flash Sale 12/12 00:00");
    const note = coverNoteOf({ platform: "shopee", kind: "flash_sale", promo_id: "77" });
    expect(promoKeyFromCoverNote(`ทดสอบ ${note}`)).toBe("shopee|flash_sale|77");
    expect(promoKeyFromCoverNote(null)).toBeNull();
  });
});

describe("results per promo", () => {
  it("order item refs per platform", () => {
    expect(orderItemRef("shopee", { item_id: "10", model_id: "20" })).toEqual({ item: "10", model: "20" });
    expect(orderItemRef("lazada", { shop_sku: "16357490458_TH-127947258134" })).toEqual({ item: "16357490458", model: "127947258134" });
    expect(orderItemRef("tiktok", { sku_id: "99" })).toEqual({ item: null, model: "99" });
  });
  it("matcher: whole product / exact model / model-only", () => {
    const m = promoItemMatcher([{ item_id: "1", model_id: "" }, { item_id: "2", model_id: "21" }]);
    expect(m({ item: "1", model: "x" })).toBe(true);
    expect(m({ item: "2", model: "21" })).toBe(true);
    expect(m({ item: "2", model: "22" })).toBe(false);
    expect(m({ item: null, model: "21" })).toBe(true);
    expect(m({ item: "3", model: "21" })).toBe(false);
  });
  it("windows: same-length before · clip long promos · upcoming = null", () => {
    const w = resultWindows(iso(-96), iso(48), NOW)!;
    expect(w.during).toEqual({ from: NOW - 96 * 3600_000, to: NOW });
    expect(w.before).toEqual({ from: NOW - 192 * 3600_000, to: NOW - 96 * 3600_000 });
    const long = resultWindows(iso(-24 * 90), iso(24 * 100), NOW)!;
    expect(long.clipped).toBe(true); expect(long.before).toBeNull(); expect(long.days).toBe(30);
    expect(resultWindows(iso(5), iso(48), NOW)).toBeNull();
  });
  it("verdict", () => {
    const a = (sales: number, profit: number | null, units = 5) => ({ ...emptyAgg(), units, sales, profit });
    expect(worthVerdict(a(0, null, 0), null).tone).toBe("muted");
    expect(worthVerdict(a(1000, -50), a(800, 100)).tone).toBe("bad");
    expect(worthVerdict(a(1200, 300), a(1000, 200)).tone).toBe("good");
    expect(worthVerdict(a(1200, 300), a(1000, 200), 3).tone).toBe("warn");
    expect(worthVerdict(a(1200, 150), a(1000, 200)).tone).toBe("warn");
    expect(worthVerdict(a(800, 150), a(1000, 200)).tone).toBe("bad");
    expect(pctChange(120, 100)).toBe(20); expect(pctChange(5, 0)).toBeNull();
  });
  it("alias + days left", () => {
    expect(cleanAlias("  คูปอง   ไลฟ์ ")).toBe("คูปอง ไลฟ์"); expect(cleanAlias("  ")).toBeNull();
    expect(daysLeft(iso(30), NOW)).toBe(2); expect(daysLeft(iso(-1), NOW)).toBe(0); expect(daysLeft(null, NOW)).toBeNull();
  });
});
