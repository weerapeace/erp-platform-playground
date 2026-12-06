import { describe, it, expect } from "vitest";
import { classifySync, compareSyncRows, isMismatchStatus, type SyncStatus } from "@/lib/stock-sync/compare";
import { gapVsCentral, isRealGap, shopGaps } from "@/lib/online-stock";

const base = { is_combo: false, sku_id: "s1", has_external: true, dup_count: 1, central: 10, shop: 10, buffer: 0 };

describe("gapVsCentral — สูตรเดียวทั้งระบบ", () => {
  it("ร้านโชว์ − (สต๊อกกลาง − กันไว้)", () => {
    expect(gapVsCentral(10, 25)).toBe(15);
    expect(gapVsCentral(10, 4, 2)).toBe(-4);
    expect(gapVsCentral(-3, 0)).toBe(0);           // กลางติดลบ = ควรโชว์ 0
    expect(gapVsCentral(null, 5)).toBeNull();
    expect(gapVsCentral(5, null)).toBeNull();
  });
  it("เกณฑ์ไม่ตรง = เกิน 5 ชิ้น", () => {
    expect(isRealGap(5)).toBe(false);
    expect(isRealGap(-6)).toBe(true);
    expect(isRealGap(null)).toBe(false);
  });
  it("หน้าสต๊อกรวม (shopGaps) ให้ผลเดียวกับหน้าซิงค์", () => {
    const g = shopGaps({ erp: 12, pending: 2, shops: { shopee: { stock: 30 } as never } });
    expect(g).toEqual([{ shop: "shopee", diff: 20 }]);
    expect(classifySync({ ...base, central: 10, shop: 30 })).toEqual({ status: "shop_more", gap: 20 });
  });
});

describe("classifySync", () => {
  it("สถานะหลัก", () => {
    expect(classifySync({ ...base, shop: 30 }).status).toBe("shop_more");
    expect(classifySync({ ...base, shop: 2 }).status).toBe("shop_less");
    expect(classifySync({ ...base, shop: 14 }).status).toBe("match");
  });
  it("ยังไม่ตั้งยอดกลาง = ไม่เทียบ (แบบ A)", () => {
    expect(classifySync({ ...base, central: null, shop: 40 })).toEqual({ status: "no_central", gap: null });
  });
  it("กรณีพิเศษ", () => {
    expect(classifySync({ ...base, is_combo: true }).status).toBe("combo");
    expect(classifySync({ ...base, sku_id: null }).status).toBe("unmatched");
    expect(classifySync({ ...base, has_external: false }).status).toBe("not_in_channel");
    expect(classifySync({ ...base, dup_count: 2 }).status).toBe("duplicate");
    expect(classifySync({ ...base, shop: null }).status).toBe("no_data");
  });
  it("กันไว้ลดยอดที่ควรโชว์", () => {
    expect(classifySync({ ...base, central: 20, shop: 10, buffer: 10 })).toEqual({ status: "match", gap: 0 });
  });
});

describe("compareSyncRows — ต่างมากสุดก่อน", () => {
  it("ไม่ตรงอยู่บน เรียงตามขนาดส่วนต่าง", () => {
    const rows: { status: SyncStatus; gap: number | null; code: string }[] = [
      { status: "match", gap: 3, code: "A" },
      { status: "shop_less", gap: -8, code: "B" },
      { status: "unmatched", gap: null, code: "C" },
      { status: "shop_more", gap: 40, code: "D" },
    ];
    expect([...rows].sort(compareSyncRows).map((r) => r.code)).toEqual(["D", "B", "C", "A"]);
    expect(isMismatchStatus("shop_more")).toBe(true);
    expect(isMismatchStatus("no_central")).toBe(false);
  });
});
