import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT, cloneForNewColor, composeName, dataToDraft, dataToSkuColumns, draftToData, invalidNumbers,
  newItemSeed, normCode, parseVoiceLocal, replaceThaiNumbers, similarOptions, suggestNextCode, thaiWordsToNumber,
} from "../count-new-product";

const base = { ...EMPTY_DRAFT, type_name: "ห่วง D", inner_w: "20", color: "ทองเหลือง" };

describe("composeName — ประกอบชื่ออัตโนมัติ", () => {
  it("ค่าเริ่มต้น = ประเภท + วงใน + สี", () => {
    expect(composeName(base)).toBe("ห่วง D วงใน 20 มม. ทองเหลือง");
  });
  it("วงในสองแนว = 20x15", () => {
    expect(composeName({ ...base, inner_h: "15" })).toBe("ห่วง D วงใน 20x15 มม. ทองเหลือง");
  });
  it("ช่องว่างข้ามโดยไม่ทิ้งช่องว่างหรือเครื่องหมาย", () => {
    expect(composeName({ ...base, inner_w: "" })).toBe("ห่วง D ทองเหลือง");
    expect(composeName({ ...base, type_name: "", inner_w: "", color: "" })).toBe("");
    expect(composeName({ ...base, color: "  " })).toBe("ห่วง D วงใน 20 มม.");
  });
  it("ตั้งรูปแบบเองได้ (ขนาด + รายละเอียด + หน่วยซม.)", () => {
    const d = { ...base, size_l: "2.5", size_h: "2", size_t: "", size_unit: "cm" as const, detail: "ขอบมน" };
    expect(composeName(d, ["type", "size", "detail"])).toBe("ห่วง D 2.5x2 ซม. ขอบมน");
  });
});

describe("suggestNextCode — รหัสถัดไปตามประเภท", () => {
  it("เลขมากสุด + 1 คงจำนวนหลัก", () => {
    expect(suggestNextCode("RING-D-", ["RING-D-011", "RING-D-012", "RING-D-03"])).toBe("RING-D-013");
  });
  it("ข้ามรหัสแปลก (มีตัวอักษรท้าย)", () => {
    expect(suggestNextCode("ZIP", ["ZIP005", "ZIP006S", "ZIPA9"])).toBe("ZIP006");
  });
  it("ยังไม่มีรหัสเลย = 001 · รหัสจองของรายการรอตรวจนับด้วย", () => {
    expect(suggestNextCode("hook-", [])).toBe("HOOK-001");
    expect(suggestNextCode("HOOK-", ["HOOK-0099"])).toBe("HOOK-0100");
  });
  it("ไม่มีรหัสนำหน้า = null", () => {
    expect(suggestNextCode("  ", ["A1"])).toBeNull();
  });
});

describe("similarOptions — กันตัวเลือกซ้ำ", () => {
  const tags = ["ทองเหลือง", "อะไหล่", "ซิปไนล่อน #3", "Louis Montini"];
  const run = (q: string) => similarOptions(q, tags, (x) => [x]).map((h) => `${h.item}${h.same ? "=" : "~"}`);
  it("เหมือนกันหลังตัดช่องว่าง/ตัวพิมพ์", () => {
    expect(run("louis montini")).toEqual(["Louis Montini="]);
    expect(run("ซิปไนล่อน3")).toEqual(["ซิปไนล่อน #3="]);
  });
  it("พิมพ์ตกหล่นนิดเดียว = คล้าย", () => {
    expect(run("ทองเหลือ")).toEqual(["ทองเหลือง~"]);
  });
  it("สั้นเกินไม่เทียบ", () => {
    expect(run("ท")).toEqual([]);
  });
});

describe("ตัวเลขพูดภาษาไทย", () => {
  it("แปลงคำเป็นเลข", () => {
    expect(thaiWordsToNumber("ยี่สิบห้า")).toBe(25);
    expect(thaiWordsToNumber("ศูนย์จุดแปดห้า")).toBe(0.85);
    expect(thaiWordsToNumber("สองร้อยสิบเอ็ด")).toBe(211);
    expect(thaiWordsToNumber("สิบ")).toBe(10);
  });
  it("ไม่แปลงคำที่ไม่ใช่ตัวเลข (เรียบร้อย / สีดำ)", () => {
    expect(replaceThaiNumbers("เรียบร้อย")).toBe("เรียบร้อย");
    expect(replaceThaiNumbers("สีดำ")).toBe("สีดำ");
  });
});

describe("parseVoiceLocal — พูดแล้วแยกลงช่อง", () => {
  const opts = {
    types: [{ id: "t1", name: "ห่วง D", kind: "material" as const }, { id: "t2", name: "ตะขอ" }],
    colors: ["ทองเหลือง", "เงิน", "ดำด้าน"],
    uoms: [{ id: "u1", name: "ชิ้น" }, { id: "u2", name: "คู่" }],
    suppliers: [{ id: "s1", name: "อี้อู" }],
  };
  it("ประโยคเต็ม (ตัวเลขเป็นคำ)", () => {
    const r = parseVoiceLocal("ห่วง D วงในยี่สิบ มิล สีทองเหลือง ราคาศูนย์จุดแปดห้าหยวน ร้านอี้อู หน่วยชิ้น", opts);
    expect(r).toMatchObject({ type_id: "t1", kind: "material", inner_w: "20", color: "ทองเหลือง", buy_price: "0.85", buy_currency: "CNY", supplier_id: "s1", uom_id: "u1", size_unit: "mm" });
  });
  it("วงใน 20 คูณ 15 + ขนาด 25x20x3", () => {
    const r = parseVoiceLocal("ตะขอ วงใน 20 คูณ 15 ขนาด 25x20x3 ราคา 12 บาท", opts);
    expect(r).toMatchObject({ type_id: "t2", inner_w: "20", inner_h: "15", size_l: "25", size_h: "20", size_t: "3", buy_price: "12", buy_currency: "THB" });
  });
  it("จับไม่ได้ = ไม่ใส่ช่อง (ไม่เดา)", () => {
    expect(parseVoiceLocal("สวัสดีครับ", opts)).toEqual({});
  });
});

describe("แปลงข้อมูล", () => {
  it("draft → data → draft คงค่า", () => {
    const d = { ...base, sku_code: " ring-d-013 ", buy_price: "0.85", tag_ids: ["a", "a", "b"] };
    const back = dataToDraft(draftToData(d) as unknown as Record<string, unknown>);
    expect(back.sku_code).toBe("RING-D-013");
    expect(back.tag_ids).toEqual(["a", "b"]);
    expect(back.inner_w).toBe("20");
  });
  it("อ่านข้อมูลเก่าของหน้านับ (description/size_l)", () => {
    expect(dataToDraft({ description: "เก่า", size_l: 5 })).toMatchObject({ detail: "เก่า", size_l: "5" });
  });
  it("บาร์โค้ด = SKU เสมอ · CNY ไป rmb_cost · วัตถุดิบไม่เปิดขาย", () => {
    const data = draftToData({ ...base, sku_code: "ring-d-013", kind: "material", buy_price: "0.85", buy_currency: "CNY" });
    const c = dataToSkuColumns(data, "ห่วง D");
    expect(c).toMatchObject({ code: "RING-D-013", barcode: "RING-D-013", rmb_cost: 0.85, standard_price: null, sale_ok: false, size_unit: "mm" });
  });
  it("เปลี่ยนสี = ล้างรหัสกับสี ที่เหลือคงไว้", () => {
    const c = cloneForNewColor({ ...base, sku_code: "X1", name_auto: false });
    expect(c).toMatchObject({ sku_code: "", color: "", type_name: "ห่วง D", inner_w: "20", name_auto: true });
  });
  it("ตัวเลขติดลบ/ไม่ใช่ตัวเลข = เตือน", () => {
    expect(invalidNumbers({ ...base, buy_price: "-1", inner_h: "abc" })).toEqual(["วงใน แนวตั้ง", "ราคาซื้อ"]);
  });
  it("normCode", () => { expect(normCode(" ab c-1 ")).toBe("ABC-1"); });
});

describe("newItemSeed — ข้อความในช่องสแกน → สินค้าใหม่", () => {
  it("รหัส → ช่องรหัส (ตัวใหญ่ ตัดเว้นวรรค)", () => { expect(newItemSeed(" d4*6*4/ ")).toEqual({ code: "D4*6*4/", name: "" }); expect(newItemSeed("ZH-M 3")).toEqual({ code: "ZH-M3", name: "" }); });
  it("ชื่อ → ช่องชื่อ", () => { expect(newItemSeed("ห่วงทอง 3")).toEqual({ code: "", name: "ห่วงทอง 3" }); expect(newItemSeed("gold ring")).toEqual({ code: "", name: "gold ring" }); });
  it("ว่าง", () => expect(newItemSeed(null)).toEqual({ code: "", name: "" }));
});
