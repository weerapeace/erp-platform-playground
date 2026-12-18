import { describe, it, expect } from "vitest";
import { inAwaitingPickupTab, inReadyToShipTab, inToHandOverTab } from "@/lib/platform-order-status";
import { NOT_PLATFORM_WH_OR, PLATFORM_WH_FLAG_IN, platformWhChannelLabel } from "@/lib/platform-warehouse";

// แท็บ "รอโอน" / "รอรถเข้ารับ" ในศูนย์ออเดอร์ (เจ้าของเลือก 2026-12-18) — ตรงกับตัวกรอง toship / pickup ใน app/api/platform-orders
const WH = "fulfilled_by_shopee";
const tabsOf = (x: Parameters<typeof inToHandOverTab>[0]) => [inToHandOverTab(x) && "toship", inReadyToShipTab(x) && "ready", inAwaitingPickupTab(x) && "pickup"].filter(Boolean);
const o = (p: Record<string, unknown>) => ({ status: "confirmed", platform_status: "READY_TO_SHIP", packed_at: null, wh_flag: null, source: "api", ...p }) as Parameters<typeof inToHandOverTab>[0];

describe("แท็บรอโอน / รอส่ง / รอรถเข้ารับ", () => {
  it("ยังไม่นัดส่ง = รอโอน · นัดส่งแล้วยังไม่แพ็ค = รอส่ง · แพ็คแล้ว = รอรถเข้ารับ (อยู่แท็บเดียวเสมอ)", () => {
    expect(tabsOf(o({ platform_status: "READY_TO_SHIP" }))).toEqual(["toship"]);
    expect(tabsOf(o({ platform_status: null }))).toEqual(["toship"]);
    expect(tabsOf(o({ status: "packed", platform_status: "PROCESSED" }))).toEqual(["ready"]);
    expect(tabsOf(o({ platform_status: "AWAITING_COLLECTION" }))).toEqual(["ready"]);
    expect(tabsOf(o({ platform_status: "ready_to_ship" }))).toEqual(["ready"]);
    expect(tabsOf(o({ platform_status: "PROCESSED", packed_at: "2026-12-18T03:00:00Z" }))).toEqual(["pickup"]);
    expect(tabsOf(o({ platform_status: "READY_TO_SHIP", packed_at: "2026-12-18T03:00:00Z" }))).toEqual(["pickup"]);
  });
  it("ใบคลัง Shopee อยู่รอโอนเท่านั้น แม้ร้านขึ้นนัดส่งแล้ว", () => {
    expect(tabsOf(o({ wh_flag: WH, platform_status: "PROCESSED" }))).toEqual(["toship"]);
  });
  it("จ่ายแล้ว ยังไม่แพ็ค = รอโอน · แพ็คแล้ว = รอรถเข้ารับ (ไม่อยู่ 2 แท็บพร้อมกัน)", () => {
    expect(inToHandOverTab(o({}))).toBe(true);
    expect(inAwaitingPickupTab(o({}))).toBe(false);
    const packed = o({ packed_at: "2026-12-18T03:00:00Z", status: "packed" });
    expect(inToHandOverTab(packed)).toBe(false);
    expect(inAwaitingPickupTab(packed)).toBe(true);
  });
  it("ใบคลัง Shopee อยู่รอโอนเสมอ ไม่ไปรอรถเข้ารับ", () => {
    expect(inToHandOverTab(o({ wh_flag: WH }))).toBe(true);
    expect(inToHandOverTab(o({ wh_flag: WH, packed_at: "2026-12-18T03:00:00Z" }))).toBe(true);
    expect(inAwaitingPickupTab(o({ wh_flag: WH, packed_at: "2026-12-18T03:00:00Z" }))).toBe(false);
  });
  it("ส่งแล้ว/ยกเลิก/ยังไม่จ่าย ไม่อยู่ทั้ง 2 แท็บ", () => {
    for (const x of [o({ status: "shipped", packed_at: "2026-12-18T03:00:00Z" }), o({ status: "cancelled" }), o({ platform_status: "UNPAID" }), o({ platform_status: "ON_HOLD" })]) {
      expect(inToHandOverTab(x)).toBe(false);
      expect(inAwaitingPickupTab(x)).toBe(false);
      expect(inReadyToShipTab(x)).toBe(false);
    }
  });
});

describe("ป้ายช่องทาง Shopee Warehouse + ตัวกรองฐานข้อมูล", () => {
  it("ใบคลัง Shopee = Shopee Warehouse · อื่น ๆ = null", () => {
    expect(platformWhChannelLabel(WH)).toBe("Shopee Warehouse");
    expect(platformWhChannelLabel(" Fulfilled_By_Shopee ")).toBe("Shopee Warehouse");
    expect(platformWhChannelLabel("fulfilled_by_local_seller")).toBeNull();
    expect(platformWhChannelLabel(null)).toBeNull();
  });
  it("ตัวกรอง PostgREST เป็นคู่ตรงข้ามกัน", () => {
    expect(PLATFORM_WH_FLAG_IN).toBe("raw->shopee->>fulfillment_flag.in.(fulfilled_by_shopee)");
    expect(NOT_PLATFORM_WH_OR).toContain("fulfillment_flag.not.in.(fulfilled_by_shopee)");
  });
});

describe("ป้ายสถานะ: แพ็กแล้ว เฉพาะแพ็คจริง (2026-12-18)", () => {
  it("packed แต่ยังไม่แพ็คจริง = นัดส่งแล้ว · แพ็คจริง = แพ็กแล้ว · ไม่รู้ค่า = ชื่อเดิม", async () => {
    const { statusChipLabel } = await import("@/lib/platform-order-status");
    expect(statusChipLabel("packed", null)).toMatchObject({ short: "นัดส่งแล้ว", short_en: "Arranged" });
    expect(statusChipLabel("packed", "2026-12-18T03:00:00Z")).toMatchObject({ short: "แพ็กแล้ว", short_en: "Packed" });
    expect(statusChipLabel("packed")).toMatchObject({ short: "แพ็กแล้ว" });
    expect(statusChipLabel("new", null)).toMatchObject({ short: "ต้องจัดส่ง", short_en: "To ship" });
    expect(statusChipLabel("weird", null)).toMatchObject({ short: "weird", tone: "muted" });
  });
});
