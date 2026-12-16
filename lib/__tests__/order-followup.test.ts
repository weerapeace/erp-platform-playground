import { describe, expect, it } from "vitest";
import {
  buildFollowupReport, canMoveFollowup, cleanFollowupItems, followupGiftRows, followupIdFromQueue, followupMoveError, followupQueueId,
  followupSaveError, guessFollowupReason, isFollowupNo, mergeFollowupItems, missingFromSession, monthRangeBkk, shouldAutoFollowup,
} from "../order-followup";

const RULE = "11111111-1111-1111-1111-111111111111";
const SKU = "22222222-2222-2222-2222-222222222222";
const gift = (over: Record<string, unknown> = {}) => ({ rule_id: RULE, rule_name: "แถมกระเป๋า", tier_min: 500, basis: "shop" as const, sku_id: SKU, code: "GIFT01", name: "กระเป๋าผ้า", qty: 1, given: false, reason: "out_of_stock", ...over });

describe("order-followup status flow", () => {
  it("open → waiting_pack → shipped → closed, reopen allowed", () => {
    expect(canMoveFollowup("open", "waiting_pack")).toBe(true);
    expect(canMoveFollowup("waiting_pack", "shipped")).toBe(true);
    expect(canMoveFollowup("shipped", "closed")).toBe(true);
    expect(canMoveFollowup("closed", "shipped")).toBe(true);
    expect(canMoveFollowup("cancelled", "open")).toBe(true);
  });
  it("packed only from packing station, closed can't jump to open", () => {
    expect(canMoveFollowup("waiting_pack", "packed")).toBe(false);
    expect(canMoveFollowup("closed", "open")).toBe(false);
    expect(canMoveFollowup("open", "open")).toBe(true);
  });
  it("shipped needs tracking number", () => {
    expect(followupMoveError("packed", "shipped", "")?.en).toMatch(/tracking/);
    expect(followupMoveError("packed", "shipped", "TH123")).toBeNull();
    expect(followupMoveError("open", "bogus", null)?.en).toMatch(/Invalid/);
  });
});

describe("queue id / follow-up number", () => {
  it("round-trips queue id", () => {
    expect(followupIdFromQueue(followupQueueId(SKU))).toBe(SKU);
    expect(followupIdFromQueue(SKU)).toBeNull();
    expect(followupIdFromQueue("fu:not-a-uuid")).toBeNull();
  });
  it("recognises FU numbers", () => {
    expect(isFollowupNo("FU-202612-0001")).toBe(true);
    expect(isFollowupNo("fu-202612-0012 ")).toBe(true);
    expect(isFollowupNo("2412ABCD")).toBe(false);
  });
});

describe("items", () => {
  it("cleans input and drops empty rows", () => {
    const r = cleanFollowupItems([{ code: " A1 ", qty: "3", sku_id: "x" }, { name: "" }, null, { name: "ถุง", qty: 0, source: "gift", rule_id: RULE, basis: "zzz" }]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ code: "A1", qty: 3, sku_id: null, source: "manual" });
    expect(r[1]).toMatchObject({ name: "ถุง", qty: 1, source: "gift", rule_id: RULE, basis: null });
  });
  it("merges duplicates", () => {
    const r = mergeFollowupItems([{ sku_id: SKU, code: "A", name: "", qty: 1, source: "gift" }, { sku_id: SKU, code: "A", name: "", qty: 2, source: "gift" }]);
    expect(r).toEqual([expect.objectContaining({ qty: 3 })]);
  });
  it("save validation", () => {
    expect(followupSaveError({ items: [], order_no: "X" })?.en).toMatch(/No items/);
    expect(followupSaveError({ items: [{ sku_id: null, code: "A", name: "", qty: 1, source: "manual" }] })?.en).toMatch(/original order/);
    expect(followupSaveError({ items: [{ sku_id: null, code: "A", name: "", qty: 1, source: "manual" }], order_no: "1", topic: "bad" })?.en).toMatch(/reason/);
    expect(followupSaveError({ items: [{ sku_id: null, code: "A", name: "", qty: 1, source: "manual" }], order_no: "1", topic: "forgot_gift" })).toBeNull();
  });
});

describe("missing from pack session", () => {
  it("pulls skipped gifts and short-scanned items", () => {
    const r = missingFromSession(
      { gifts: [gift(), gift({ code: "GIFT02", given: true })], checks: { lines: [{ id: "L1", qty: 2, scanned: 1, manual: 0 }, { id: "L2", qty: 1, scanned: 1, manual: 0 }, { id: "L3:set0", qty: 1, scanned: 0, manual: 0 }] } },
      [{ id: "L1", sku_id: null, code: "BELT-01", name: "เข็มขัด" }, { id: "L2", sku_id: null, code: "X", name: "" }, { id: "L3", sku_id: null, code: "SET1", name: "ชุด" }],
    );
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ code: "GIFT01", source: "gift", rule_id: RULE });
    expect(r[1]).toMatchObject({ code: "BELT-01", qty: 1, source: "item" });
    expect(r[2]).toMatchObject({ code: "SET1", source: "item" });
  });
  it("guesses reason", () => {
    expect(guessFollowupReason({ gifts: [gift()] }, [])).toBe("gift_out_of_stock");
    expect(guessFollowupReason({ gifts: [gift({ reason: null })] }, [])).toBe("forgot_gift");
    expect(guessFollowupReason({ gifts: [] }, [{ sku_id: null, code: "A", name: "", qty: 1, source: "item" }])).toBe("missing_item");
    expect(guessFollowupReason({}, [])).toBe("other");
  });
  it("auto follow-up only when packed done with a skipped gift", () => {
    expect(shouldAutoFollowup("done", [gift()])).toBe(true);
    expect(shouldAutoFollowup("problem", [gift()])).toBe(false);
    expect(shouldAutoFollowup("done", [gift({ given: true })])).toBe(false);
    expect(shouldAutoFollowup("done", null)).toBe(false);
  });
  it("gift rows for stock only from gift items with a rule", () => {
    const rows = followupGiftRows([{ sku_id: SKU, code: "G", name: "", qty: 2, source: "gift", rule_id: RULE, tier_min: 500, basis: "shop" }, { sku_id: SKU, code: "B", name: "", qty: 1, source: "manual" }]);
    expect(rows).toHaveLength(1);
    expect(rows![0]).toMatchObject({ given: true, qty: 2, rule_id: RULE });
    expect(followupGiftRows([{ sku_id: null, code: "B", name: "", qty: 1, source: "item" }])).toBeNull();
  });
});

describe("monthly report", () => {
  it("counts by reason/item/packer, ignores cancelled", () => {
    const it1 = { sku_id: null, code: "GIFT01", name: "กระเป๋า", qty: 1, source: "gift" as const };
    const r = buildFollowupReport([
      { status: "open", topic: "gift_out_of_stock", source: "packing", items: [it1], packer: "เอ", created_at: "2026-12-01" },
      { status: "shipped", topic: "gift_out_of_stock", source: "manual", items: [it1, it1], packer: "เอ", created_at: "2026-12-02" },
      { status: "closed", topic: "missing_item", source: "manual", items: [{ ...it1, code: "B1", source: "item" }], packer: null, created_at: "2026-12-03" },
      { status: "cancelled", topic: "other", source: "manual", items: [it1], packer: "บี", created_at: "2026-12-04" },
    ]);
    expect(r).toMatchObject({ total: 3, auto: 1, open: 1, shipped: 2, cancelled: 1 });
    expect(r.reasons[0]).toEqual({ key: "gift_out_of_stock", n: 2 });
    expect(r.items[0]).toMatchObject({ code: "GIFT01", qty: 3, n: 2 });
    expect(r.packers).toEqual([{ name: "เอ", n: 2 }, { name: "-", n: 1 }]);
  });
  it("month range in Thai time", () => {
    const r = monthRangeBkk("2026-12");
    expect(r).toEqual({ month: "2026-12", from: "2026-11-30T17:00:00.000Z", to: "2026-12-31T17:00:00.000Z" });
    expect(monthRangeBkk("bad", Date.UTC(2026, 0, 31, 18)).month).toBe("2026-02");
  });
});
