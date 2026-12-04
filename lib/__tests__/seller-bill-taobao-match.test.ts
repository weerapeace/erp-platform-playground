import { describe, it, expect } from "vitest";
import { groupKey, matchBillLines, normalizeBillLine, modelAliasKey, aliasKeysOf, uniquePrice, type PoGroup, type SellerBillLine } from "@/lib/seller-bill-match";
import { rowsNeedingImage, pickImageCandidates } from "@/lib/seller-bill-image-match";

// ★ 2026-12-04 รูปจริงของเจ้าของ: หน้าคำสั่งซื้อ Taobao ร้านเข็มกลัด 7 แถว x3 ไม่มีรหัส
const G = (po: string, code: string, name: string, price: number, rem = 3, img = true): PoGroup => ({
  key: groupKey(po, code, name), po_id: po, po_no: po, order_date: "2026-11-20", item_sku_id: code, code, item_name: name, name_cn: null, uom: "Units",
  unit_price: price, qty_total: rem, remaining: rem, in_voucher: false, image_url: img ? `/api/r2-image?key=sku%2F${code}.webp` : null,
  lines: [{ id: `${po}-${code}`, qty: rem, remaining: rem, sort_order: 0, note: null, voucher_line_id: null, from_gr: false }],
});
const L = (o: Partial<SellerBillLine>): SellerBillLine => normalizeBillLine({ ...o } as Record<string, unknown>);
const pins: PoGroup[] = [
  G("PO-A", "EQ-101", "เข็มกลัดแคมป์ปิ้งวงกลม", 2.7),
  G("PO-A", "EQ-102", "เข็มกลัดภูเขา", 2.87),
  G("PO-A", "EQ-103", "เข็มกลัดหนูน้อย", 6.17),
  G("PO-A", "EQ-104", "เข็มกลัด I need sleep", 2.23),
  G("PO-A", "EQ-105", "เข็มกลัดแมวอ่านหนังสือ", 1.83),
  G("PO-A", "EQ-106", "เข็มกลัดกาแฟ", 2.27),
  G("PO-A", "EQ-107", "เข็มกลัดแมวส้ม", 2.0),
  G("PO-B", "TP-18", "เทปใส 1.8 cm.", 2.9, 97),
];
const bill: SellerBillLine[] = [
  L({ name_cn: "创意户外露营圆形卡通胸针", spec_cn: "XZ7242", name_th: "เข็มกลัดแคมป์ปิ้ง", qty: 3, unit_price: 2.7 }),
  L({ name_cn: "山脉别针胸针ins潮", spec_cn: "山川森林", name_th: "เข็มกลัดภูเขา", qty: 3, unit_price: 2.87 }),
  L({ name_cn: "可爱猫爪猫猫俱乐部徽章", spec_cn: "牛仔橘猫胸针", name_th: "ป้ายเข็มกลัดลายน่ารักรูปแมว", qty: 3, unit_price: 6.17 }),
  L({ name_cn: "字母胸针女", spec_cn: "我需要睡眠", name_th: "เข็มกลัดตัวอักษร", qty: 3, unit_price: 2.23 }),
  L({ name_cn: "猫咪可爱书本阅读", spec_cn: "云朵躺平玩手机橘猫", name_th: "เข็มกลัดแมวอ่านหนังสือ", qty: 3, unit_price: 1.83 }),
  L({ name_cn: "多种咖啡胸针", spec_cn: "QHXZ3823", name_th: "เข็มกลัดกาแฟ", qty: 3, unit_price: 2.27 }),
  L({ name_cn: "猫咪可爱书本阅读", spec_cn: "橘猫配咖啡读书", name_th: "เข็มกลัดแมวกับหนังสือ", qty: 3, unit_price: 2.0 }),
];

describe("บิล Taobao ไม่มีรหัส — จับคู่ด้วยราคา + จำนวน + ตัดตัวเลือก", () => {
  it("ทุกแถวได้คู่ที่ถูกตัว (ราคาไม่ซ้ำ) ไม่มีแถวไปจับเทปใส", () => {
    const out = matchBillLines(bill, pins, []);
    const codes = out.map((l) => pins.find((g) => g.key === l.match_key)?.code ?? null);
    expect(codes).toEqual(["EQ-101", "EQ-102", "EQ-103", "EQ-104", "EQ-105", "EQ-106", "EQ-107"]);
    expect(out[0].reasons).toContain("ราคาไม่ซ้ำตัวอื่น");
  });
  it("1 กลุ่มให้แถวเดียว — 2 แถวราคาเท่ากัน ไม่แย่งกลุ่มเดียว", () => {
    const gs = [G("PO-A", "X1", "เข็มกลัดดาว", 2.0), G("PO-A", "X2", "เข็มกลัดดาว สีทอง", 2.0)];
    const out = matchBillLines([L({ name_cn: "星星胸针", name_th: "เข็มกลัดดาว", qty: 3, unit_price: 2 }), L({ name_cn: "星星胸针金", name_th: "เข็มกลัดดาว สีทอง", qty: 3, unit_price: 2 })], gs, []);
    expect(new Set(out.map((l) => l.match_key)).size).toBe(2);
  });
  it("ตัดตัวเลือก: เหลือแถวเดียว ↔ ของเดียวในใบสั่งซื้อเดียวกัน", () => {
    const gs = [G("PO-A", "Y1", "เข็มกลัดหมา", 3.1), G("PO-A", "Y2", "เข็มกลัดกระต่าย", 9.9)];
    const out = matchBillLines([L({ name_cn: "狗狗胸针", name_th: "เข็มกลัดหมา", qty: 3, unit_price: 3.1 }), L({ name_cn: "兔子徽章", name_th: "ป้ายรูปกระต่ายน่ารัก", qty: 3, unit_price: 4.5 })], gs, []);
    expect(out[1].match_key).toBe(gs[1].key);
    expect(out[1].level).toBe("mid");
    expect(out[1].reasons).toContain("เหลือตัวเดียวในใบสั่งซื้อ");
  });
  it("uniquePrice: ราคาซ้ำ 2 ตัวต่างชิ้น = ไม่ unique", () => {
    const gs = [G("P", "A", "a", 2), G("P", "B", "b", 2)];
    expect(uniquePrice(2, gs[0], gs)).toBe(false);
    expect(uniquePrice(2, pins[6], pins)).toBe(true);
  });
});

describe("จำคู่ตามรหัสรุ่นของร้าน", () => {
  it("รหัสรุ่นตัวอักษร+ตัวเลข = มีกุญแจรุ่น · สี/ขนาด/ชื่อจีน = ไม่มี", () => {
    expect(modelAliasKey("XZ7242")).toBe("m:XZ7242");
    expect(modelAliasKey("QHXZ3823")).toBe("m:QHXZ3823");
    expect(modelAliasKey("山川森林")).toBeNull();
    expect(modelAliasKey("银色 9mm")).toBeNull();
    expect(aliasKeysOf({ name_cn: "胸针", spec_cn: "XZ7242" })).toHaveLength(2);
  });
  it("ชื่อร้านเปลี่ยนแต่รุ่นเดิม → จับจากที่เคยจำได้", () => {
    const gs = [G("PO-A", "EQ-101", "เข็มกลัดแคมป์ปิ้งวงกลม", 2.7), G("PO-A", "EQ-999", "เข็มกลัดอื่น", 2.7)];
    const out = matchBillLines([L({ name_cn: "新款露营胸针 包邮", spec_cn: "XZ7242", qty: 5, unit_price: 2.7 })], gs, [{ alias_key: "m:XZ7242", item_sku_id: "EQ-101", item_name: null }]);
    expect(out[0].match_key).toBe(gs[0].key);
    expect(out[0].alias_hit).toBe(true);
  });
});

describe("เทียบรูป — เลือกแถว/รูปผู้สมัคร (ไม่เรียก AI)", () => {
  it("ส่งเฉพาะแถวที่ไม่เจอ · รูปผู้สมัคร = ของค้างที่มีรูปและยังไม่มีใครจับ", () => {
    const gs = [G("PO-A", "Z1", "เข็มกลัดเต่า", 5), G("PO-A", "Z2", "เข็มกลัดปลา", 7), G("PO-A", "Z3", "เข็มกลัดนก", 8, 3, false)];
    const lines = [L({ name_cn: "乌龟胸针", name_th: "เข็มกลัดเต่า", qty: 3, unit_price: 5 }), L({ name_cn: "动物胸针A", name_th: "ป้ายสัตว์ลายการ์ตูน", qty: 2, unit_price: 3.3 }), L({ name_cn: "动物胸针B", name_th: "ป้ายสัตว์อีกแบบ", qty: 4, unit_price: 3.9 })];
    const m = matchBillLines(lines, gs, []);
    const rows = rowsNeedingImage(m, gs);
    expect(rows).toEqual([1, 2]);
    expect(pickImageCandidates(m, rows, gs).map((g) => g.code)).toEqual(["Z2"]);
  });
});
