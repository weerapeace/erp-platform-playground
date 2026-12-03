import { describe, it, expect } from "vitest";
import { ackFrom, cleanSkuAck, normUom, skuDrift, type SkuLive } from "../bom-sku-drift";

const sku = (p: Partial<SkuLive> = {}): SkuLive => ({ name: "ผ้า", face_width_cm: 140, sheet_width: null, sheet_length: null, uom: "หลา", supply_form: null, ...p });

describe("skuDrift — บรรทัดสูตรไม่ตรง SKU", () => {
  it("หน้ากว้างเปลี่ยน → เตือน", () => {
    const d = skuDrift({ face_width_cm: 130, uom: "หลา" }, sku());
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ field: "face_width_cm", from: "130 ซม.", to: "140 ซม.", value: 140 });
  });
  it("ตรงกัน / SKU ว่าง / บรรทัดว่าง → ไม่เตือน", () => {
    expect(skuDrift({ face_width_cm: 140, uom: "หลา" }, sku())).toEqual([]);
    expect(skuDrift({ face_width_cm: 130 }, sku({ face_width_cm: null }))).toEqual([]);
    expect(skuDrift({ face_width_cm: 0 }, sku())).toEqual([]);
    expect(skuDrift({ face_width_cm: 130 }, null)).toEqual([]);
  });
  it("หน่วยสะกดต่างแต่ความหมายเดียวกัน (Yard = หลา · pcs. = ชิ้น) ไม่นับ", () => {
    expect(skuDrift({ uom: "Yard" }, sku({ face_width_cm: null }))).toEqual([]);
    expect(skuDrift({ uom: "pcs." }, sku({ face_width_cm: null, uom: "ชิ้น" }))).toEqual([]);
    expect(skuDrift({ uom: "แผ่น" }, sku({ face_width_cm: null, uom: "ชิ้น" }))[0]).toMatchObject({ field: "uom", from: "แผ่น", to: "ชิ้น" });
    expect(normUom(" Units ")).toBe("ชิ้น");
  });
  it("คงค่าสูตร → ไม่เตือนซ้ำ จนกว่า SKU เปลี่ยนอีก", () => {
    const s = sku();
    const ack = ackFrom(s);
    expect(skuDrift({ face_width_cm: 130, sku_ack: ack }, s)).toEqual([]);
    expect(skuDrift({ face_width_cm: 130, sku_ack: ack }, sku({ face_width_cm: 150 }))).toHaveLength(1);
  });
  it("cleanSkuAck รับเฉพาะคีย์ที่รู้จัก", () => {
    expect(cleanSkuAck({ face_width_cm: "140", hack: 1, uom: "หลา" })).toEqual({ face_width_cm: 140, uom: "หลา" });
    expect(cleanSkuAck(null)).toBeNull();
    expect(cleanSkuAck({})).toBeNull();
  });
});
