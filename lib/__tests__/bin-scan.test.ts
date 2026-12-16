import { describe, it, expect } from "vitest";
import { countBinHref, parseBinScan } from "@/lib/warehouse-layout";

describe("สแกนป้ายช่องตอนนับ (parseBinScan)", () => {
  it("QR ใบนับชั้นวาง = ลิงก์หน้านับ + loc → รหัสช่อง", () => {
    const url = `https://isgtrading.com${countBinHref("A-2F-R-03-1-1", null, "11111111-1111-4111-8111-111111111111")}`;
    expect(parseBinScan(url)).toEqual({ kind: "bin", code: "A-2F-R-03-1-1" });
    expect(parseBinScan("/inventory/count?count=x&loc=a-2f-r-03-2-1")).toEqual({ kind: "bin", code: "A-2F-R-03-2-1" });
  });
  it("QR ป้ายชั้นวาง = ลิงก์ผังคลัง + rack id → ที่เก็บ", () => {
    expect(parseBinScan("https://erp-platform-playground.vercel.app/inventory/layout?rack=22222222-2222-4222-8222-222222222222"))
      .toEqual({ kind: "holder", id: "22222222-2222-4222-8222-222222222222" });
    expect(parseBinScan("https://x.com/inventory/layout?rack=not-an-id")).toBeNull();
  });
  it("พิมพ์รหัสช่องตรง ๆ = อาจเป็นช่อง (ต้องเทียบผังจริงก่อน)", () => {
    expect(parseBinScan(" a-2f-hk-01-3-12 ")).toEqual({ kind: "maybe_bin", code: "A-2F-HK-01-3-12" });
  });
  it("รหัสสินค้า/บาร์โค้ด/ลิงก์อื่น = ไม่ใช่ช่อง", () => {
    expect(parseBinScan("KCPB018-BK-M")).toBeNull();
    expect(parseBinScan("8851234567890")).toBeNull();
    expect(parseBinScan("https://x.com/s/PO-2026-00070")).toBeNull();
    expect(parseBinScan("https://x.com/inventory/count?count=abc")).toBeNull();
    expect(parseBinScan("")).toBeNull();
  });
});
