import { describe, it, expect } from "vitest";
import { colorFromLabel, sizeFromLabel, suffixAfter, planAuto, planAutoAll, labelNamesOtherColor, reasonGroup, listingState, notSelling, type AutoInput } from "@/lib/sku-auto-match";

const g = (code: string, why = "รหัสใกล้เคียง") => ({ code, why, confidence: "medium" });

describe("sizeFromLabel", () => {
  it("อ่านไซซ์จากชื่อตัวเลือกหลายแบบ", () => {
    expect(sizeFromLabel("สี: ดำ, ไซส์: L")).toBe("L");
    expect(sizeFromLabel("ไซซ์ : xl")).toBe("XL");
    expect(sizeFromLabel("ring_size: 51")).toBe("51");
    expect(sizeFromLabel("Size：2XL")).toBe("2XL");
    expect(sizeFromLabel("สีดำ")).toBeNull();
    expect(sizeFromLabel(null)).toBeNull();
  });
});

describe("suffixAfter", () => {
  it("แยกท้ายรหัสหลังรหัสสี (ไม่สนตัวพิมพ์)", () => {
    expect(suffixAfter("MGN194-01L", "MGN194-01")).toEqual({ sep: "", rest: "L" });
    expect(suffixAfter("mgn194-01-xl", "MGN194-01")).toEqual({ sep: "-", rest: "xl" });
    expect(suffixAfter("WL32-11/1", "WL32-11")).toEqual({ sep: "/", rest: "1" });
    expect(suffixAfter("ABC-02", "MGN194-01")).toBeNull();
  });
});

describe("planAuto", () => {
  it("รหัสตรงกัน (ต่างแค่ช่องว่าง/ตัวพิมพ์) = จับคู่", () => {
    expect(planAuto(" mgn194-01 ", "สี: ดำ", g("MGN194-01")).action).toBe("map");
  });
  it("ไซซ์ตรงทั้งรหัสและชื่อ = สร้าง SKU ไซซ์ (ไม่รวมเข้าสี)", () => {
    const p = planAuto("MGN194-01L", "สี: ดำ, ไซส์: L", g("MGN194-01"));
    expect(p).toMatchObject({ action: "create_size", size: "L" });
  });
  it("รหัสสี + /เลข ไม่มีไซซ์ = ลงขายซ้ำ → จับคู่", () => {
    expect(planAuto("WL32-11/1", "สีน้ำตาล", g("WL32-11")).action).toBe("map");
  });
  it("ชื่อบอกไซซ์แต่รหัสไม่ตรง = ให้คนดู", () => {
    expect(planAuto("MGN194-01M", "ไซส์: L", g("MGN194-01")).action).toBe("skip");
  });
  it("เดาไม่ได้ / เดาจากชื่อสี = ให้คนดู", () => {
    expect(planAuto("X1", null, null).action).toBe("skip");
    expect(planAuto("ZZ-9", "สีดำ", g("MGN194-01", "ชื่อสีตรง")).action).toBe("skip");
  });
});

describe("labelNamesOtherColor", () => {
  it("ชื่อตัวเลือกบอกรหัสสีอื่นของรุ่นเดียวกัน", () => {
    expect(labelNamesOtherColor("MGW224-09 สีครีม ไซส์ L", "MGW224-06")).toBe(true);
    expect(labelNamesOtherColor("MGW224-06 ไซส์ L", "MGW224-06")).toBe(false);
    expect(labelNamesOtherColor("สีดำ", "MGW224-06")).toBe(false);
  });
});

describe("planAutoAll", () => {
  const item = (key: string, code: string, label: string | null, listing = "L1", guess = "MGN194-01"): AutoInput => ({ key, code, label, listing_id: listing, suggestion: { code: guess, why: "ตัดไซซ์ท้ายรหัส", confidence: "medium" } });
  it("รายการเดียวกันมีหลายไซซ์มาตรฐาน = สร้างไซซ์ แม้ชื่อไม่บอก", () => {
    const m = planAutoAll([item("a", "MGN194-01S", "ดำ"), item("b", "MGN194-01M", "ดำ"), item("c", "MGN194-01L", "ดำ")]);
    expect(m.get("a")).toMatchObject({ action: "create_size", size: "S" });
    expect(m.get("c")).toMatchObject({ action: "create_size", size: "L" });
  });
  it("ไซซ์เดียวในรายการ ไม่มีชื่อบอก = ให้คนดู", () => {
    const m = planAutoAll([item("a", "MGN194-01L", "ดำ")]);
    expect(m.get("a")?.action).toBe("skip");
  });
  it("คนละรายการ ไม่นับเป็นกลุ่มเดียวกัน", () => {
    const m = planAutoAll([item("a", "MGN194-01S", "ดำ", "L1"), item("b", "MGN194-01M", "ดำ", "L2")]);
    expect(m.get("a")?.action).toBe("skip");
  });
  it("ชื่อบอกรหัสสีอื่น = ให้คนดู (ข้อมูลบนร้านขัดกัน)", () => {
    const m = planAutoAll([item("a", "MGW224-06L", "MGW224-09 ไซส์: L", "L1", "MGW224-06")]);
    expect(m.get("a")?.action).toBe("skip");
  });
});

describe("reasonGroup", () => {
  it("รวมเหตุผลเป็นกลุ่ม (ตัดค่าเฉพาะตัว)", () => {
    expect(reasonGroup("ไซซ์ L ตรงทั้งรหัสและชื่อตัวเลือก")).toBe("ไซซ์ … ตรงทั้งรหัสและชื่อตัวเลือก");
    expect(reasonGroup("ไซซ์ S (รายการเดียวกันมีไซซ์ S/M/L)")).toBe("ไซซ์ … (รายการเดียวกันมีหลายไซซ์)");
    expect(reasonGroup("รหัสสี + /3 (ไม่มีไซซ์ในชื่อ = ลงขายซ้ำ)")).toBe("รหัสสี + /… (ไม่มีไซซ์ในชื่อ = ลงขายซ้ำ)");
  });
});

describe("reasonGroup (ท้ายรหัสมีช่องว่าง)", () => {
  it("ตัดท้ายรหัสยาวทั้งก้อน", () => {
    expect(reasonGroup("ท้ายรหัส x PIX10-BELT-01 แต่ชื่อตัวเลือกไม่บอกไซซ์")).toBe("ท้ายรหัส … แต่ชื่อตัวเลือกไม่บอกไซซ์");
    expect(reasonGroup("ชื่อบอกไซซ์ L แต่ท้ายรหัสเป็น M")).toBe("ชื่อบอกไซซ์ … แต่ท้ายรหัส …");
  });
});

describe("ขายอยู่ไหม", () => {
  it("สถานะรายการบนร้าน", () => {
    expect(listingState("unlist")).toBe("closed");
    expect(listingState("INACTIVE")).toBe("closed");
    expect(listingState("seller_deactivated")).toBe("closed");
    expect(listingState("normal")).toBe("open");
    expect(listingState("active")).toBe("open");
    expect(listingState(null)).toBe("unknown");
  });
  it("ไม่ได้ขาย = ปิดขาย + ไม่มีขาย 1 ปี เท่านั้น", () => {
    expect(notSelling({ listing_state: "closed", sold_365: 0 })).toBe(true);
    expect(notSelling({ listing_state: "closed", sold_365: 2 })).toBe(false);
    expect(notSelling({ listing_state: "open", sold_365: 0 })).toBe(false);
    expect(notSelling({ listing_state: "unknown", sold_365: 0 })).toBe(false);
    expect(notSelling(null)).toBe(false);
  });
  it("planAutoAll: ไม่ได้ขาย = ignore ทุกรหัส (ทั้ง /เลข และที่เดาไม่ได้)", () => {
    const m = planAutoAll([
      { key: "a", code: "WL32-11/1", label: "น้ำตาล", listing_id: "L1", suggestion: { code: "WL32-11", why: "x", confidence: "medium" }, sale: { listing_state: "closed", sold_365: 0 } },
      { key: "b", code: "ZZ-9", label: null, listing_id: "L2", suggestion: null, sale: { listing_state: "closed", sold_365: 0 } },
      { key: "c", code: "WL32-11/2", label: "น้ำตาล", listing_id: "L3", suggestion: { code: "WL32-11", why: "x", confidence: "medium" }, sale: { listing_state: "open", sold_365: 0 } },
    ]);
    expect(m.get("a")?.action).toBe("ignore");
    expect(m.get("b")?.action).toBe("ignore");
    expect(m.get("c")?.action).toBe("map");
  });
});

describe("รหัสในระบบมี /เลข ต่อท้ายสี (MGN236-02/1L)", () => {
  it("รหัสร้านไม่มี /1 แต่ตรงกับ SKU ไซซ์ในระบบ = จับคู่", () => {
    expect(planAuto("MGN236-02L", "ไซส์: L", g("MGN236-02/1L")).action).toBe("map");
  });
  it("เดาได้แค่สี (MGN236-02/1) + ไซซ์ตรงชื่อ = สร้างไซซ์", () => {
    expect(planAuto("MGN236-02L", "ไซส์: L", g("MGN236-02/1"))).toMatchObject({ action: "create_size", size: "L" });
  });
});

describe("อ่านไซซ์/สีจากชื่อตัวเลือก (2026-12-03)", () => {
  it("ไซซ์ที่มีคำนำหน้า Int / SIZE", () => {
    expect(sizeFromLabel("สี: ดำ · size: Int:S")).toBe("S");
    expect(sizeFromLabel("สี: ม่วงอ่อน | 10 · Variation: SIZE L (33-37) INCH")).toBe("L");
    expect(sizeFromLabel("สี: สีดำ | 01 · ไซส์: SIZE L (33-37) INCH")).toBe("L");
    expect(sizeFromLabel("ไซส์: XL")).toBe("XL");
    expect(sizeFromLabel("size: Int")).toBeNull();
  });
  it("ชื่อสี", () => {
    expect(colorFromLabel("สี: น้ำตาล | MGN377-03 · ไซส์: XL")).toBe("น้ำตาล");
    expect(colorFromLabel("สี: ดำ (01) · ไซส์: S")).toBe("ดำ");
    expect(colorFromLabel("สี: Lilac | 06 · ไซส์: M")).toBe("Lilac");
    expect(colorFromLabel("Variation: สีดำ | BBP03-01")).toBe("ดำ");
    expect(colorFromLabel("ตัวเลือก: M001")).toBeNull();
  });
});
