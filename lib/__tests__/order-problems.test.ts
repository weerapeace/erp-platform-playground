import { describe, expect, it } from "vitest";
import {
  buildProblemReport, canMoveProblem, cleanProblemItems, cleanThaiPhone, guessProblemType, nextProblemStep, parsePastedProblem,
  problemCustomerMessage, problemSummary, type ProblemItem, type ProblemReportCase,
} from "../order-problems";

const I = (p: Partial<ProblemItem> = {}): ProblemItem => ({ key: "a", sku_id: "s1", sku_code: "BL-3501-BR", name: "เข็มขัดน้ำตาล", image_key: null, qty: 1, ...p });

describe("parsePastedProblem — วางข้อความจาก LINE แล้วแยกเลข", () => {
  it("แยกเลขออเดอร์ Shopee + เบอร์ + เดาว่าส่งผิดสี", () => {
    const p = parsePastedProblem("สวัสดีค่ะ ออเดอร์ 2611214HB0T2MC ได้เข็มขัดสีน้ำตาล แต่สั่งสีดำ ส่งผิดสีค่ะ เบอร์ 081-234-4521");
    expect(p.orders).toEqual(["2611214HB0T2MC"]);
    expect(p.phones).toEqual(["0812344521"]);
    expect(p.type).toBe("wrong_item");
  });
  it("เลขพัสดุแยกจากเลขออเดอร์ · เบอร์ไม่ถูกนับเป็นเลขออเดอร์", () => {
    const p = parsePastedProblem("ส่งกลับแล้วนะคะ TH01234567890A ออเดอร์ 577291004388112345 โทร 0899999999");
    expect(p.trackings).toEqual(["TH01234567890A"]);
    expect(p.orders).toContain("577291004388112345");
    expect(p.codes).not.toContain("0899999999");
  });
  it("ข้อความไม่มีเลข = ว่าง", () => {
    const p = parsePastedProblem("หัวเข็มขัดหลุดค่ะ");
    expect(p.codes).toEqual([]);
    expect(p.type).toBe("defect");
  });
});

describe("guessProblemType / cleanThaiPhone", () => {
  it("เดาประเภท", () => {
    expect(guessProblemType("ได้ของไม่ครบค่ะ ขาดกล่องของขวัญ")).toBe("missing");
    expect(guessProblemType("ส่งเกินมา 1 เส้น")).toBe("extra");
    expect(guessProblemType("ขอบคุณค่ะ")).toBeNull();
  });
  it("เบอร์ +66 → 0", () => {
    expect(cleanThaiPhone("+66 81 234 4521")).toBe("0812344521");
    expect(cleanThaiPhone("12345")).toBeNull();
  });
});

describe("สถานะเรื่องปัญหา", () => {
  it("ข้ามขั้นได้ ย้อนได้ ปิดแล้วเปิดใหม่ได้", () => {
    expect(canMoveProblem("open", "reshipped")).toBe(true);
    expect(canMoveProblem("reshipped", "received")).toBe(true);
    expect(canMoveProblem("closed", "open")).toBe(true);
    expect(canMoveProblem("cancelled", "closed")).toBe(false);
    expect(canMoveProblem("open", "nope")).toBe(false);
  });
  it("ขั้นถัดไปตามประเภท", () => {
    expect(nextProblemStep("open", "missing")).toBe("reshipped");
    expect(nextProblemStep("open", "wrong_item")).toBe("waiting_return");
    expect(nextProblemStep("received", "defect")).toBe("closed");
    expect(nextProblemStep("closed", "defect")).toBeNull();
  });
});

describe("รายการสินค้า + สรุป + ข้อความลูกค้า", () => {
  it("ล้างค่าที่ส่งมา (ตัดแถวจำนวนผิด)", () => {
    const items = cleanProblemItems([{ key: "a", sku_code: "A", qty: 2 }, { key: "b", sku_code: "B", qty: 0 }, "x", { key: "c", qty: 1 }]);
    expect(items.map((i) => i.key)).toEqual(["a"]);
  });
  it("สรุปส่งผิด", () => {
    expect(problemSummary("wrong_item", [I({ should_sku_code: "BL-3501-BK" })])).toBe("BL-3501-BR → BL-3501-BK");
    expect(problemSummary("missing", [I({ qty: 2 })])).toBe("ขาด BL-3501-BR ×2");
  });
  it("ข้อความแจ้งลูกค้าใส่เลขพัสดุของใหม่", () => {
    const m = problemCustomerMessage({ type: "wrong_item", status: "reshipped", order_no: "2611214HB0T2MC", items: [I({ should_sku_code: "BL-3501-BK", should_name: "เข็มขัดดำ" })], reship_tracking_no: "SPXTH0001" });
    expect(m).toContain("SPXTH0001");
    expect(m).toContain("เข็มขัดดำ");
    expect(problemCustomerMessage({ type: "wrong_item", status: "open", order_no: "X1", items: [] })).toContain("ส่งสินค้ากลับ");
  });
});

describe("buildProblemReport — ส่งผิดบ่อย + ใครแพ็ก", () => {
  const C = (p: Partial<ProblemReportCase>): ProblemReportCase => ({ id: "1", order_no: "A", platform: "Shopee", problem_type: "wrong_item", status: "open", created_at: "2026-11-30T00:00:00Z", items: [I()], packer: "น้อง A", packed_at: null, has_clip: true, ...p });
  it("นับตามรหัส + คนแพ็ก (ไม่นับยกเลิก · สินค้ามีปัญหาไม่นับเป็นแพ็กผิด)", () => {
    const r = buildProblemReport([
      C({}), C({ id: "2", order_no: "B" }), C({ id: "3", order_no: "C", problem_type: "defect", packer: "น้อง B" }),
      C({ id: "4", order_no: "D", status: "cancelled" }), C({ id: "5", order_no: "E", packer: null, items: [I({ sku_code: "X" })] }),
    ]);
    expect(r.total).toBe(4);
    expect(r.packing).toBe(3);
    expect(r.bySku[0]).toMatchObject({ code: "BL-3501-BR", count: 3 });
    expect(r.byPacker.map((p) => [p.packer, p.count])).toEqual([["น้อง A", 2], ["ไม่มีข้อมูลแพ็ก", 1]]);
  });
});

describe("เรื่องจากไลน์", () => {
  it("คำนำ เรื่องใหม่ = ร่างใหม่", async () => {
    const { splitNewProblemKeyword } = await import("../order-problems");
    expect(splitNewProblemKeyword("เรื่องใหม่: ออเดอร์ 2611214HB0T2MC")).toEqual({ forceNew: true, text: "ออเดอร์ 2611214HB0T2MC" });
    expect(splitNewProblemKeyword("ออเดอร์ X")).toEqual({ forceNew: false, text: "ออเดอร์ X" });
  });
  it("คุยเล่น = ไม่มีรูป ไม่มีเลข ไม่มีคำบอกปัญหา", async () => {
    const { isProblemChitChat } = await import("../order-problems");
    expect(isProblemChitChat("ขอบคุณค่ะ", 0)).toBe(true);
    expect(isProblemChitChat("ขอบคุณค่ะ", 1)).toBe(false);
    expect(isProblemChitChat("หัวเข็มขัดหลุด", 0)).toBe(false);
    expect(isProblemChitChat("2611214HB0T2MC", 0)).toBe(false);
  });
  it("ข้อความตอบกลับบอกเลขออเดอร์ + ประเภท", async () => {
    const { buildProblemLineReply } = await import("../order-problems");
    const m = buildProblemLineReply({ first: true, added: 2, images: 2, order_no: "2611214HB0T2MC", platform: "Shopee", type: "wrong_item", codes: 1, windowMin: 5, link: "https://x/y" });
    expect(m).toContain("2611214HB0T2MC (Shopee)");
    expect(m).toContain("ส่งผิดสี/รุ่น/ไซส์");
    expect(m).toContain("เรื่องใหม่");
  });
});
