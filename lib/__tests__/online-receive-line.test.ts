import { describe, expect, it } from "vitest";
import { isUndoText, parseOrlData, orlData, parseReceiveText, queryTokens, rankCandidates, type LineCandidate, splitTrial, sampleMoNo, receiveWithoutQty, suggestCandidates } from "@/lib/online-receive-line";

const C = (code: string, name: string, mo = "MO-2026-00001", waiting = 50): LineCandidate => ({ mo_id: mo, mo_no: mo, code, name, waiting, image_key: null });

describe("บอทรับของ: อ่านข้อความ", () => {
  it("เข้า 50 ใบ", () => {
    const p = parseReceiveText("TTM 131สีดำเข้า50ใบ")!;
    expect(p.good).toBe(50); expect(p.bad).toEqual([]);
    expect(p.tokens).toContain("ttm131"); expect(p.tokens).toContain("ดำ");
  });
  it("เข้า49 เสีย1 + สาเหตุ", () => {
    const p = parseReceiveText("TTM131 ดำ เข้า49ใบเสีย1ใบ ด้ายหลุด")!;
    expect(p.good).toBe(49); expect(p.bad).toEqual([{ reason: "ด้ายหลุด", qty: 1 }]);
  });
  it("เสียไม่บอกสาเหตุ = ไม่ระบุ · เลขไทย", () => {
    const p = parseReceiveText("WK45-03 เข้า ๓๘ เสีย ๒")!;
    expect(p.good).toBe(38); expect(p.bad).toEqual([{ reason: "ไม่ระบุ", qty: 2 }]);
    expect(p.tokens).toContain("wk45");
  });
  it("ไม่มีจำนวน = ไม่ใช่ข้อความรับของ", () => {
    expect(parseReceiveText("สวัสดีครับ")).toBeNull();
    expect(parseReceiveText("TTM131 สีดำ")).toBeNull();
  });
  it("เลขใบสั่งงาน", () => {
    expect(parseReceiveText("MO-2026-00419 เข้า 40")!.mo_no).toBe("MO-2026-00419");
  });
  it("ยกเลิก", () => { expect(isUndoText(" ยกเลิก ")).toBe(true); expect(isUndoText("ยกเลิกใบ")).toBe(false); });
  it("คำค้นตัด สี", () => { expect(queryTokens("TTM 131 สีน้ำตาลเข้ม")).toEqual(["ttm131", "น้ำตาลเข้ม"]); });
});

describe("บอทรับของ: จับคู่ใบสั่งงาน", () => {
  const cands = [C("TTM131-BK", "กระเป๋า TTM131 สีดำ", "MO-1"), C("TTM131-BR", "กระเป๋า TTM131 สีน้ำตาล", "MO-2"), C("WK45-03", "Louis WK45 สีน้ำตาลเข้ม", "MO-3")];
  it("รหัส + สี ชัดเจน", () => {
    const r = rankCandidates(parseReceiveText("TTM 131 ดำ เข้า 50")!, cands);
    expect(r.confident).toBe(true); expect(r.list[0].mo_no).toBe("MO-1");
  });
  it("รหัสอย่างเดียว ตรง 2 ตัว = ไม่แน่ใจ ให้เลือก", () => {
    const r = rankCandidates(parseReceiveText("TTM131 เข้า 50")!, cands);
    expect(r.confident).toBe(false); expect(r.list.map((c) => c.mo_no)).toEqual(["MO-1", "MO-2"]);
  });
  it("ไม่เจอ", () => { expect(rankCandidates(parseReceiveText("ZZZ9 เข้า 5")!, cands).list).toEqual([]); });
  it("เลขใบสั่งงานชนะ", () => {
    const r2 = rankCandidates(parseReceiveText("MO-2026-00419 เข้า 5")!, [...cands, C("X1", "x", "MO-2026-00419")]);
    expect(r2.confident).toBe(true); expect(r2.list[0].mo_no).toBe("MO-2026-00419");
  });
});

describe("บอทรับของ: ปุ่ม", () => {
  const sid = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it("เข้า-ออกตรงกัน", () => { expect(parseOrlData(orlData("p", sid, "2"))).toEqual({ op: "p", sid, v: "2" }); });
  it("ปลอม = null", () => { expect(parseOrlData("orl:z:" + sid)).toBeNull(); expect(parseOrlData("ref:k:x")).toBeNull(); });
});

describe("โหมดทดลอง", () => {
  it("ขึ้นต้น ทดลอง/test = ทดลอง แล้วอ่านข้อความที่เหลือได้", () => {
    expect(splitTrial("ทดลอง TTM 131 ดำ เข้า 50")).toEqual({ trial: true, text: "TTM 131 ดำ เข้า 50" });
    expect(splitTrial("test: TTM131 เข้า 5").trial).toBe(true);
    expect(splitTrial("🧪 ทดลอง ยกเลิก").text).toBe("ยกเลิก");
    expect(splitTrial("TTM131 เข้า 50")).toEqual({ trial: false, text: "TTM131 เข้า 50" });
  });
  it("เลขใบตัวอย่าง", () => { expect(sampleMoNo(0)).toBe("MO-ทดลอง-001"); });
});

describe("แก้ 2026-12-19: ข้อความแบบพิมพ์จริง", () => {
  it("รับงาน … 100 ใบ = ของดี 100 · คำค้นไม่มีคำว่า รับงาน", () => {
    const p = parseReceiveText("รับงาน TTM131 สีดำ 100 ใบ")!;
    expect(p.good).toBe(100);
    expect(p.tokens).toContain("ttm131");
    expect(p.tokens).not.toContain("รับงาน");
  });
  it("เลข+หน่วย กับของเสีย แยกกันถูก", () => {
    const p = parseReceiveText("TTM131 ดำ 49 ใบ เสีย 1 ใบ ด้ายหลุด")!;
    expect(p.good).toBe(49);
    expect(p.bad).toEqual([{ reason: "ด้ายหลุด", qty: 1 }]);
  });
  it("ลืมใส่จำนวน = จับได้ (ไม่เงียบ) · ข้อความคุยเล่น = ไม่ยุ่ง", () => {
    expect(receiveWithoutQty("รับงาน TTM131 สีดำ")?.tokens).toContain("ttm131");
    expect(receiveWithoutQty("วันนี้กินข้าวยัง")).toBeNull();
    expect(receiveWithoutQty("TTM131 สวยมาก")).toBeNull();
    expect(receiveWithoutQty("TTM131 สวยมาก", true)).not.toBeNull();
  });
  it("รหัสผิด → เดาตัวใกล้เคียง", () => {
    const c = (code: string, mo: string) => ({ mo_id: mo, mo_no: mo, code, name: code, waiting: 10, image_key: null });
    const near = suggestCandidates(parseReceiveText("TTM133 เข้า 5")!, [c("WK45-01", "a"), c("TTM131-01", "b"), c("TTM130-05", "c")]);
    expect(near.map((x) => x.code)).toEqual(["TTM131-01", "TTM130-05"]);
  });
});
