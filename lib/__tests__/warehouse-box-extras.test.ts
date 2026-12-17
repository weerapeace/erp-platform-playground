import { describe, expect, it } from "vitest";
import { boxTypeOf, cleanBoxTypes } from "@/lib/warehouse-box-types";
import { boxColor, parseBinScan, type WhBox, type WhRack } from "@/lib/warehouse-layout";
import { hoverInfo } from "@/lib/warehouse-hover";

const t = (th: string) => th;

describe("สีกล่องตามประเภท (ข้อ 7)", () => {
  const types = cleanBoxTypes([
    { id: "zip", th: "ซิป", en: "Zips", color: "#d4537e", match: ["ZP", "ซิป"] },
    { id: "bag", th: "กระเป๋า", color: "#378add", match: ["KC"] },
    { id: "bad", th: "", color: "#000000", match: [] },          // ชื่อว่าง = ตัดทิ้ง
    { id: "bad2", th: "สีผิด", color: "red", match: [] },        // สีผิด = ตัดทิ้ง
  ]);
  it("ล้างค่า: ตัดตัวที่ใช้ไม่ได้ · สีเป็นตัวใหญ่", () => {
    expect(types.map((x) => x.id)).toEqual(["zip", "bag"]);
    expect(types[0].color).toBe("#D4537E");
    expect(cleanBoxTypes("nope")).toEqual([]);
  });
  it("จับคู่จากรหัส (ขึ้นต้น ไม่สนตัวพิมพ์) หรือชื่อ · บนสุดชนะ", () => {
    expect(boxTypeOf([{ code: "zp-001", name: "x" }], types)?.id).toBe("zip");
    expect(boxTypeOf([{ code: "A1", name: "ม้วนซิปสีดำ" }], types)?.id).toBe("zip");
    expect(boxTypeOf([{ code: "A1", parent_code: "KCPB018", name: "x" }], types)?.id).toBe("bag");
    expect(boxTypeOf([{ code: "QQ", name: "อื่น ๆ" }], types)).toBeNull();
    expect(boxTypeOf([], types)).toBeNull();
  });
  it("boxColor: สีตั้งเอง > ประเภท > อัตโนมัติ", () => {
    const line = { sku_id: "1", code: "ZP-1", name: "ซิป", qty: 1 };
    expect(boxColor({ color: "#112233", contents: [line] }, types)).toBe("#112233");
    expect(boxColor({ color: null, contents: [line] }, types)).toBe("#D4537E");
    expect(boxColor({ color: null, contents: [line] }, [])).not.toBe("#D4537E");
  });
});

describe("สแกน QR ป้ายกล่อง (ข้อ 9)", () => {
  it("ลิงก์ป้ายกล่อง → kind box (ตัวใหญ่)", () => {
    expect(parseBinScan("https://isgtrading.com/inventory/layout?box=bx-0012")).toEqual({ kind: "box", code: "BX-0012" });
  });
  it("ป้ายชั้นวางยังอ่านได้เหมือนเดิม", () => {
    expect(parseBinScan("https://x.test/inventory/layout?rack=6f1c2a3b-1111-4222-8333-944455556666")?.kind).toBe("holder");
  });
});

describe("ป้ายชี้เมาส์ (ข้อ 5)", () => {
  const rack = { id: "r1", code: "B-03", levels: 3, bins: 2, fill: { "2": { kind: "fabric", sku_id: "s1", sku_code: "FB-01", full_m: 50 } } } as unknown as WhRack;
  const box = { id: "b1", code: "BX-1", rack_id: "r1", level: 1, bin: 1, contents: [{ sku_id: "k", code: "KC-1", name: "กระเป๋า", qty: 20 }] } as unknown as WhBox;
  const src = { racks: [rack], boxes: [box], binItems: [], fillStock: { s1: 5 } };
  it("กล่อง: ชื่อ + ของ × จำนวน", () => {
    expect(hoverInfo("x:b1", src, t)).toMatchObject({ title: "กล่อง BX-1", lines: ["KC-1 ×20"] });
  });
  it("ช่องม้วนผ้า: เหลือเท่าไร + ใกล้หมด", () => {
    const h = hoverInfo("r:r1:2:1", src, t);
    expect(h?.title).toBe("B-03 ระดับ 2 ช่อง 1");
    expect(h?.tone).toBe("low");
    expect(h?.lines[0]).toContain("เหลือ 5");
  });
  it("ช่องที่มีกล่อง + ช่องว่าง + อย่างอื่น", () => {
    expect(hoverInfo("r:r1:1:1", src, t)?.lines[0]).toBe("กล่อง BX-1 · KC-1 ×20");
    expect(hoverInfo("r:r1:3:2", src, t)?.lines).toEqual(["ช่องว่าง"]);
    expect(hoverInfo("b:xx", src, t)).toBeNull();
    expect(hoverInfo(null, src, t)).toBeNull();
  });
});
