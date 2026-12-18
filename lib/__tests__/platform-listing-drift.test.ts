import { describe, expect, it } from "vitest";
import {
  compareAll, compareDescImages, compareDescription, compareImages, compareTitle, compareVariantImages, variantTable, compareOptions, comparePrice, descImages, descLines, driftBadgeText, driftIssues, rowKeepSig, mixSlots, arrangeSlots, cleanSlotMap, replaceSlots, lineDiff, listSig, looksHtml, normText, plainText,
  type ShopValues, type SystemValues,
} from "@/lib/platform-listing-drift";

const sys = (o: Partial<SystemValues> = {}): SystemValues => ({
  description: "<p>กระเป๋าหนังแท้</p><ul><li>ใส่ของได้เยอะ</li></ul>",
  imageRefs: ["r2:a", "r2:b", "r2:c"],
  variants: [
    { code: "LY22-BK", values: ["ดำ"], price: 1190 },
    { code: "LY22-CR", values: ["ครีม"], price: 1190 },
  ],
  ...o,
});
const shop = (o: Partial<ShopValues> = {}): ShopValues => ({
  description: "กระเป๋าหนังแท้\nใส่ของได้เยอะ",
  imageCount: 3,
  imageSig: "x1",
  variants: [
    { code: "LY22-BK", label: "สี: ดำ", price: 1190 },
    { code: "ly22-cr ", label: "สี: ครีม", price: 1190 },
  ],
  ...o,
});

describe("ข้อความ", () => {
  it("ตัดแท็ก/ช่องว่าง/อักขระ HTML ก่อนเทียบ", () => {
    expect(normText("<p>A&nbsp;B</p>\n<br/>C")).toBe(normText("A B C"));
    expect(plainText("<p>หนึ่ง</p><p>สอง</p>")).toBe("หนึ่ง\nสอง");
  });
  it("ลายเซ็นรายการ คงที่ + ลำดับมีผล", () => {
    expect(listSig(["a", "b"])).toBe(listSig(["a", "b"]));
    expect(listSig(["a", "b"])).not.toBe(listSig(["b", "a"]));
  });
});

describe("รูป", () => {
  it("ยังไม่เคยส่งจากระบบ + จำนวนเท่ากัน = บอกไม่ได้ (ไม่นับเป็นปัญหา)", () => {
    expect(compareImages(sys(), shop(), null).state).toBe("unknown");
  });
  it("ยังไม่เคยส่ง + จำนวนไม่เท่า = ไม่ตรง", () => {
    const r = compareImages(sys(), shop({ imageCount: 6 }), null);
    expect(r.state).toBe("diff");
    expect(r.summary).toContain("บนร้าน 6");
  });
  it("เคยส่งแล้ว: ชุดเดิมทั้ง 2 ฝั่ง = ตรง · ระบบเปลี่ยนรูป = ไม่ตรง · ร้านเปลี่ยนรูป = ไม่ตรง", () => {
    const s = sys(); const sig = listSig(s.imageRefs);
    expect(compareImages(s, shop(), { images_sys: sig, images_shop: "x1" }).state).toBe("same");
    expect(compareImages(sys({ imageRefs: ["r2:z"] }), shop(), { images_sys: sig, images_shop: "x1" }).summary).toContain("ระบบเปลี่ยน");
    expect(compareImages(s, shop({ imageSig: "x2" }), { images_sys: sig, images_shop: "x1" }).summary).toContain("บนร้านถูกเปลี่ยน");
  });
});

describe("รายละเอียด", () => {
  it("HTML กับข้อความล้วนที่เนื้อเดียวกัน = ตรง", () => {
    expect(compareDescription(sys(), shop()).state).toBe("same");
  });
  it("เนื้อความต่าง = ไม่ตรง", () => {
    expect(compareDescription(sys(), shop({ description: "ของเก่า" })).state).toBe("diff");
  });
  it("ระบบไม่มีรายละเอียด = บอกไม่ได้", () => {
    expect(compareDescription(sys({ description: "" }), shop()).state).toBe("unknown");
  });
});

describe("ชื่อตัวเลือก", () => {
  it("รหัสตรงกัน (ไม่สนตัวพิมพ์/ช่องว่าง) + ชื่อสีอยู่ในชื่อตัวเลือก = ตรง", () => {
    expect(compareOptions(sys(), shop()).state).toBe("same");
  });
  it("ชื่อสีไม่ตรง = รายตัว", () => {
    const r = compareOptions(sys(), shop({ variants: [{ code: "LY22-BK", label: "สี: Black", price: 1190 }, { code: "LY22-CR", label: "สี: ครีม", price: 1190 }] }));
    expect(r.state).toBe("diff");
    expect(r.rows).toEqual([{ label: "LY22-BK", before: "สี: Black", after: "ดำ" }]);
  });
  it("ร้านให้ค่าตัวเลือกแยก (TikTok/LINE) = เทียบตรงตัว", () => {
    const r = compareOptions(sys(), shop({ variants: [{ code: "LY22-BK", label: "x", values: ["ดำด้าน"], price: 1 }, { code: "LY22-CR", label: "x", values: ["ครีม"], price: 1 }] }));
    expect(r.rows?.[0]).toMatchObject({ label: "LY22-BK", before: "ดำด้าน", after: "ดำ" });
  });
  it("ไม่มีตัวเลือกนี้บนร้าน = ไม่นับว่าชื่อไม่ตรง แต่บอกไว้ในหมายเหตุ", () => {
    const r = compareOptions(sys(), shop({ variants: [{ code: "LY22-BK", label: "สี: ดำ", price: 1190 }] }));
    expect(r.state).toBe("same");
    expect(r.note).toContain("ไม่มีบนร้าน 1");
  });
  it("ชื่อในระบบที่ต่อรหัสไว้ เช่น \"ดำ (01)\" เทียบแค่ \"ดำ\"", () => {
    const s = sys({ variants: [{ code: "B-01", values: ["ดำ (01)"], price: 1 }, { code: "B-02", values: ["กรมท่า (02)"], price: 1 }] });
    const r = compareOptions(s, shop({ variants: [{ code: "B-01", label: "สี: ดำ", price: 1 }, { code: "B-02", label: "Variation: สีกรมท่า | B-02", price: 1 }] }));
    expect(r.state).toBe("same");
  });
});

describe("ราคา", () => {
  it("ราคาตรงทุกตัว = ตรง", () => {
    expect(comparePrice(sys(), shop()).state).toBe("same");
  });
  it("ต่างตัวเดียว = สรุปก่อน→หลัง", () => {
    const r = comparePrice(sys(), shop({ variants: [{ code: "LY22-BK", label: "", price: 1290 }, { code: "LY22-CR", label: "", price: 1190 }] }));
    expect(r.state).toBe("diff");
    expect(r.rows).toHaveLength(1);
    expect(r.summary).toContain("1,290");
  });
  it("ราคาที่ลูกค้าจ่าย (LINE) เทียบเมื่อทั้ง 2 ฝั่งมี", () => {
    const s = sys({ variants: [{ code: "A", values: [], price: 1890, pay: 890 }] });
    expect(comparePrice(s, shop({ variants: [{ code: "A", label: "", price: 1890, pay: 990 }] })).state).toBe("diff");
    expect(comparePrice(s, shop({ variants: [{ code: "A", label: "", price: 1890, pay: 890 }] })).state).toBe("same");
  });
  it("เตือนก่อนส่ง: ร้านตั้งราคาเต็มไว้ทำโปร → ลูกค้าจ่ายแพงขึ้น + ขีดฆ่าหาย", () => {
    const s = sys({ variants: [{ code: "A", values: [], price: 850, pay: 850 }] });
    const r = comparePrice(s, shop({ variants: [{ code: "A", label: "", price: 1700, pay: 750 }] }));
    expect(r.note).toContain("ลูกค้าจะจ่ายแพงขึ้น");
    expect(r.note).toContain("ขีดฆ่า");
    expect(r.note).toContain("เกิน 30%");
  });
  it("สินค้าไม่มีตัวเลือกบนร้าน (รหัสว่าง) ใช้ตัวเดียวของระบบ", () => {
    const s = sys({ variants: [{ code: "A", values: [], price: 500 }] });
    expect(comparePrice(s, shop({ variants: [{ code: null, label: "", price: 450 }] })).state).toBe("diff");
  });
});

describe("รวม", () => {
  it("เรื่องที่ไม่ตรง + ข้อความป้าย", () => {
    const items = compareAll(sys(), shop({ imageCount: 1, description: "อื่น" }), null);
    expect(driftIssues(items)).toEqual(["images", "description"]);
    expect(driftBadgeText(["images", "options"])).toBe("ไม่ตรงระบบ: รูป · ชื่อตัวเลือก");
    expect(driftBadgeText([])).toBe("ตรงกับระบบ");
  });
});

describe("หน้าเทียบ: รูป + รายละเอียดเต็ม", () => {
  it("รูป: ส่งลิงก์ทั้ง 2 ฝั่ง (รูปในระบบ r2: → ลิงก์รูปย่อ)", () => {
    const r = compareImages(sys(), shop({ imageUrls: ["https://x/1.jpg"] }), null);
    expect(r.media?.before).toEqual(["https://x/1.jpg"]);
    expect(r.media?.after[0]).toBe("/api/r2-image?key=a&w=400");
  });
  it("รายละเอียด: ส่งข้อความเต็มทั้ง 2 ฝั่ง", () => {
    expect(compareDescription(sys(), shop()).text?.after).toContain("<p>");
  });
  it("เทียบทีละบรรทัด: บรรทัดที่หาย/เพิ่ม ไม่สนช่องว่าง", () => {
    const d = lineDiff(["หัวข้อ", "ขนาด 30 cm", "ประกัน 1 ปี"], ["หัวข้อ ", "ขนาด 31 cm", "ประกัน 1 ปี", "ส่งฟรี"]);
    expect(d.left.map((l) => l.changed)).toEqual([false, true, false]);
    expect(d.right.map((l) => l.changed)).toEqual([false, true, false, true]);
    expect(d.changes).toBe(3);
  });
  it("แบ่งบรรทัดจาก HTML + หารูปในรายละเอียด", () => {
    expect(descLines("<p>หนึ่ง</p><ul><li>สอง</li></ul>")).toEqual(["หนึ่ง", "• สอง"]);
    expect(descImages('<p>x</p><img class="a" src="https://cdn/a.jpg">')).toEqual(["https://cdn/a.jpg"]);
    expect(looksHtml("ข้อความล้วน")).toBe(false);
    expect(looksHtml("<p>x</p>")).toBe(true);
  });
});

describe("หัวข้อย่อย", () => {
  it("<li> แสดงเป็น • และ \"- ข้อ\" กับ \"• ข้อ\" นับเป็นบรรทัดเดียวกัน", () => {
    expect(descLines("<ul><li>วัสดุ: PU</li></ul>")).toEqual(["• วัสดุ: PU"]);
    const d = lineDiff(["- วัสดุ: PU", "- ช่องหลัก 1 ช่อง"], descLines("<ul><li>วัสดุ: PU</li><li>ช่องหลัก 1 ช่อง</li></ul>"));
    expect(d.changes).toBe(0);
  });
});

describe("ชื่อสินค้า", () => {
  it("ชื่อต่าง = ไม่ตรง · ต่างแค่ช่องว่างซ้ำ = ตรง · ร้านไม่ส่งชื่อ = บอกไม่ได้", () => {
    expect(compareTitle(sys({ title: "กระเป๋า พร้อมพวงกุญแจ LY22" }), shop({ title: "กระเป๋า LY22" })).state).toBe("diff");
    expect(compareTitle(sys({ title: "กระเป๋า  LY22" }), shop({ title: "กระเป๋า LY22" })).state).toBe("same");
    expect(compareTitle(sys({ title: "กระเป๋า LY22" }), shop({})).state).toBe("unknown");
  });
});

describe("เว้นบรรทัด + รูปในรายละเอียด + ตัวเลือก (เจ้าของเลือก 1-4)", () => {
  it("descLines เก็บบรรทัดว่างตามจริง (ว่างติดกันเหลือ 1) · บรรทัดว่างไม่นับว่าต่าง", () => {
    expect(descLines("หัว\n\n\n\nย่อหน้า 2")).toEqual(["หัว", "", "ย่อหน้า 2"]);
    expect(descLines("<p>หนึ่ง</p><p><br></p><p>สอง</p>")).toEqual(["หนึ่ง", "", "สอง"]);
    expect(lineDiff(["ก", "", "ข"], ["ก", "ข"]).changes).toBe(0);
  });
  it("รูปในรายละเอียด: ระบบมี 2 รูป ร้านไม่มี = ไม่ตรง · ทั้งคู่ไม่มี = ตรง · ส่งแล้วจำชุดไว้", () => {
    const s = sys({ descImageRefs: ["r2:d1", "r2:d2"] });
    const r = compareDescImages(s, shop(), null);
    expect(r.state).toBe("diff");
    expect(r.media?.after[0]).toBe("/api/r2-image?key=d1&w=400");
    expect(compareDescImages(sys(), shop(), null).state).toBe("same");
    const shopWith = shop({ descImageUrls: ["https://cdn/x.jpg", "https://cdn/y.jpg"] });
    expect(compareDescImages(s, shopWith, null).state).toBe("unknown");
    expect(compareDescImages(s, shopWith, { desc_images_sys: listSig(["r2:d1", "r2:d2"]), desc_images_shop: listSig(["https://cdn/x.jpg", "https://cdn/y.jpg"]) }).state).toBe("same");
  });
  it("รูปตัวเลือก: ร้านไม่มีรูปทั้งที่ระบบมี = ไม่ตรง · มีทั้งคู่ยังไม่เคยส่ง = บอกไม่ได้", () => {
    const s = sys({ variants: [{ code: "A", values: ["ดำ"], price: 1, image: "r2:a" }] });
    expect(compareVariantImages(s, shop({ variants: [{ code: "A", label: "", price: 1, image: null }] }), null).state).toBe("diff");
    expect(compareVariantImages(s, shop({ variants: [{ code: "A", label: "", price: 1, image: "https://x" }] }), null).state).toBe("unknown");
  });
  it("ตารางตัวเลือก: รูป/ชื่อ/ราคา 2 ฝั่ง + ธงชื่อไม่ตรง/ราคาไม่ตรง/ไม่มีรูป", () => {
    const s = sys({ variants: [{ code: "A", values: ["ดำ (01)"], price: 890, image: "r2:a" }] });
    const t = variantTable(s, shop({ variants: [{ code: "A", label: "สี: Black", price: 990, image: null }] }));
    expect(t[0]).toMatchObject({ code: "A", nameDiff: true, priceDiff: true, imageMissing: true });
    expect(t[0].sys.image).toBe("/api/r2-image?key=a&w=200");
  });
});

// ───────── ข้อมูลจำเพาะ (โหมดเช็กกับระบบในลิ้นชัก · 2026-11-23) ─────────
import { compareAttrs, attrValSig } from "@/lib/platform-listing-drift";
import { shopeeRowsWithSysPrices } from "@/lib/shopee-listing-edit";

describe("ข้อมูลจำเพาะ (attrs)", () => {
  const shopBase = { description: "", imageCount: 0, imageSig: "", variants: [] } as ShopValues;
  it("เทียบเฉพาะช่องที่ระบบมีค่า · id ก่อนชื่อ · ไม่สนลำดับ", () => {
    const s = sys({ attrs: { "1": [{ id: "555", name: "หนัง PU" }], "2": [{ name: "ไทย" }] }, attrNames: { "1": "วัสดุ", "2": "ประเทศ" } });
    const same = compareAttrs(s, { ...shopBase, attrs: { "1": [{ id: "555" }], "2": [{ name: " ไทย " }], "9": [{ name: "อื่น" }] } });
    expect(same.state).toBe("same");
    const diff = compareAttrs(s, { ...shopBase, attrs: { "1": [{ id: "556", name: "หนังแท้" }] } });
    expect(diff.state).toBe("diff");
    expect(diff.rows).toEqual([{ label: "วัสดุ", before: "หนังแท้", after: "หนัง PU" }, { label: "ประเทศ", before: "(ว่าง)", after: "ไทย" }]);
    expect(compareAttrs(sys(), { ...shopBase, attrs: {} }).state).toBe("unknown");
    // ทีละช่อง (2026-12-15): fields = ทุกช่องที่ระบบมีค่า + ตรง/ต่าง · id ไว้ส่ง/ดึงทีละช่อง
    expect(diff.fields).toEqual([{ id: "1", label: "วัสดุ", before: "หนังแท้", after: "หนัง PU", same: false }, { id: "2", label: "ประเทศ", before: "(ว่าง)", after: "ไทย", same: false }]);
    expect(same.fields?.every((f) => f.same)).toBe(true);
    expect(attrValSig([{ name: "B" }, { id: "2" }])).toBe(attrValSig([{ id: "2" }, { name: "b" }]));
  });
  it("compareAll มีเรื่องข้อมูลจำเพาะเฉพาะร้านที่ระบบส่งค่ามา", () => {
    expect(compareAll(sys(), { ...shopBase }, null).some((i) => i.key === "attrs")).toBe(false);
    expect(compareAll(sys({ attrs: { "1": [{ name: "x" }] } }), { ...shopBase, attrs: {} }, null).some((i) => i.key === "attrs")).toBe(true);
  });
  it("ราคาระบบ → แถวราคาในฟอร์ม Shopee (จับด้วยรหัส SKU)", () => {
    const view = { hasModel: true, itemSku: null, models: [{ modelId: "m1", sku: "LY22-BK" }, { modelId: "m2", sku: "ly22-cr" }] } as never;
    const rows = [{ modelId: "m1", label: "ดำ", price: 990, promo: false }, { modelId: "m2", label: "ครีม", price: 990, promo: false }];
    expect(shopeeRowsWithSysPrices(view, rows, [{ code: "LY22-BK", price: 1190.4 }, { code: "LY22-CR", price: null }]).map((r) => r.price)).toEqual([1190, 990]);
  });
});

// ───────── 2026-11-24 หน้าอัปเดตให้ตรง: ข้าม (ถือว่าตรง) · ชุดรูปหลัก ─────────
import { compareAll as compareAll2, compareImages as compareImages2, driftValueSig, type SystemValues as SV2, type ShopValues as SH2 } from "@/lib/platform-listing-drift";
describe("ข้าม (ถือว่าตรง) + ชุดรูปหลัก (2026-11-24)", () => {
  const sys: SV2 = { title: "กระเป๋า A", description: "<p>ขนาด 10 x 20 cm. (กว้าง x ยาว)</p>", imageRefs: Array.from({ length: 9 }, (_, i) => `r2:k${i}`), imageCoreCount: 8, variants: [] };
  const shop: SH2 = { title: "กระเป๋า A", description: "<p>ขนาด 10 x 20 cm.</p>", imageCount: 8, imageSig: "s8", variants: [] };
  it("รูป: ยังไม่เคยส่ง + บนร้านเท่าชุดรูปหลัก = ไม่นับว่าไม่ตรง (บอกไม่ได้) · ไม่เท่า = ไม่ตรง", () => {
    const a = compareImages2(sys, shop, null);
    expect(a.state).toBe("unknown");
    expect(a.summary).toContain("ชุดรูปหลัก (8");
    expect(compareImages2(sys, { ...shop, imageCount: 7 }, null).state).toBe("diff");
    expect(compareImages2({ ...sys, imageCoreCount: undefined }, shop, null).state).toBe("diff");
  });
  it("ข้ามไว้ + ค่าเหมือนเดิม = ถือว่าตรง · ฝั่งใดเปลี่ยน = เตือนใหม่", () => {
    const sig = driftValueSig("description", sys, shop);
    const sync = { ignore: { description: { sig, at: "2026-11-24T00:00:00Z" } } };
    const d = compareAll2(sys, shop, sync).find((i) => i.key === "description")!;
    expect(d.state).toBe("same");
    expect(d.ignored).toBe(true);
    expect(d.note).toContain("2026-11-24");
    const changedShop = compareAll2(sys, { ...shop, description: "<p>ขนาด 12 x 20 cm.</p>" }, sync).find((i) => i.key === "description")!;
    expect(changedShop.state).toBe("diff");
    expect(changedShop.ignored).toBeUndefined();
    const changedSys = compareAll2({ ...sys, description: "<p>ใหม่</p>" }, shop, sync).find((i) => i.key === "description")!;
    expect(changedSys.state).toBe("diff");
  });
  it("ลายเซ็นไม่สนการเว้นบรรทัด/ช่องว่าง แต่สนข้อความ · แต่ละเรื่องลายเซ็นต่างกัน", () => {
    expect(driftValueSig("description", sys, { ...shop, description: "<p>ขนาด  10 x 20\ncm.</p>" })).toBe(driftValueSig("description", sys, shop));
    expect(driftValueSig("description", sys, { ...shop, description: "ขนาด 11 x 20 cm." })).not.toBe(driftValueSig("description", sys, shop));
    expect(driftValueSig("title", sys, shop)).not.toBe(driftValueSig("description", sys, shop));
  });
});

describe("เลือกใช้ของร้านทีละแถว (2026-12-14)", () => {
  const s = sys({ variants: [{ code: "LY22-BK", values: ["ดำ"], price: 189 }, { code: "LY22-CR", values: ["ครีม"], price: 229 }] });
  const h = shop({ variants: [{ code: "LY22-BK", label: "สี: ดำ", price: 179 }, { code: "LY22-CR", label: "สี: ครีม", price: 239 }] });
  const keepOf = (code: string) => ({ keep: { price: { [code]: { sig: rowKeepSig("price", s.variants.find((v) => v.code === code), h.variants.find((v) => v.code === code)), at: null } } } });
  const price = (sync: Parameters<typeof compareAll>[2]) => compareAll(s, h, sync).find((i) => i.key === "price")!;

  it("จำไว้ 1 แถว = เหลือไม่ตรงแค่แถวอื่น", () => {
    const p = price(keepOf("LY22-BK"));
    expect(p.state).toBe("diff");
    expect(p.rows?.map((r) => r.label)).toEqual(["LY22-CR"]);
    expect(p.kept).toEqual(["LY22-BK"]);
    expect(compareAll(s, h, keepOf("LY22-BK")).find((i) => i.key === "options")!.table!.find((r) => r.code === "LY22-BK")!.kept?.price).toBe(true);
  });
  it("จำครบทุกแถว = ถือว่าตรง", () => {
    const both = { keep: { price: { ...keepOf("LY22-BK").keep.price, ...keepOf("LY22-CR").keep.price } } };
    expect(price(both).state).toBe("same");
  });
  it("ราคาบนร้านเปลี่ยนหลังจำ = เตือนใหม่", () => {
    const h2 = shop({ variants: [{ code: "LY22-BK", label: "สี: ดำ", price: 169 }, { code: "LY22-CR", label: "สี: ครีม", price: 229 }] });
    const p = compareAll(s, h2, keepOf("LY22-BK")).find((i) => i.key === "price")!;
    expect(p.rows?.map((r) => r.label)).toEqual(["LY22-BK"]);
  });
});

describe("สลับ/แทนรูปทีละช่อง (2026-12-18)", () => {
  it("เอารูปร้านช่อง 2 มาไว้ช่อง 1 + สลับกัน", () => {
    expect(arrangeSlots(["r2:a", "r2:b"], ["spi:1", "spi:2"], { 0: ["shop", 1], 1: ["shop", 0] })).toEqual(["spi:2", "spi:1"]);
  });
  it("เอารูประบบช่องอื่นมาแทน · ช่องที่ไม่ระบุ = รูปเดิมบนร้าน", () => {
    expect(arrangeSlots(["r2:a", "r2:b", "r2:c"], ["spi:1", "spi:2", "spi:3"], { 2: ["sys", 0] })).toEqual(["spi:1", "spi:2", "r2:a"]);
  });
  it("ช่องเกินท้าย = ต่อท้าย · ที่มาไม่มีรูป = เอาออก · ตัดซ้ำ", () => {
    expect(arrangeSlots(["r2:a", "r2:b"], ["spi:1"], { 1: ["sys", 1] })).toEqual(["spi:1", "r2:b"]);
    expect(arrangeSlots(["r2:a"], ["spi:1", "spi:2"], { 1: ["sys", 5] })).toEqual(["spi:1"]);
    expect(arrangeSlots(["r2:a"], ["spi:1", "spi:2"], { 0: ["shop", 1] })).toEqual(["spi:2"]);
  });
  it("เอาช่องออก (none) + ใส่รูปเดิมกลับ (prev) · ไม่มีรูปเดิม = เอาออก", () => {
    expect(arrangeSlots(["r2:a", "r2:b"], ["spi:1", "spi:2"], { 0: ["none", 0] })).toEqual(["spi:2"]);
    expect(arrangeSlots(["r2:a", "r2:b"], ["spi:1", "spi:2"], { 0: ["prev", 1], 1: ["prev", 0] }, ["spi:o1", "spi:o2"])).toEqual(["spi:o2", "spi:o1"]);
    expect(arrangeSlots(["r2:a"], ["spi:1"], { 0: ["prev", 0] })).toEqual([]);
    expect(cleanSlotMap({ 0: ["prev", 2], 1: ["none", 0] })).toEqual({ 0: ["prev", 2], 1: ["none", 0] });
  });
  it("เท่ากับ mixSlots เมื่อเลือกรูประบบช่องเดียวกัน", () => {
    expect(arrangeSlots(["r2:a", "r2:b", "r2:c"], ["spi:1", "spi:2", "spi:3"], { 1: ["sys", 1] })).toEqual(mixSlots(["r2:a", "r2:b", "r2:c"], ["spi:1", "spi:2", "spi:3"], [1]));
  });
  it("cleanSlotMap ตัดค่าแปลก", () => {
    expect(cleanSlotMap({ 0: ["shop", 1], 1: ["x", 0], "-1": ["sys", 0], 2: ["sys", 1.5], 3: ["sys", 2] })).toEqual({ 0: ["shop", 1], 3: ["sys", 2] });
    expect(cleanSlotMap(null)).toEqual({});
  });
});

describe("รูปทีละช่อง (2026-12-15)", () => {
  it("ช่องที่เลือก = รูประบบ · ที่เหลือ = รูปเดิมบนร้าน", () => {
    expect(mixSlots(["r2:a", "r2:b", "r2:c"], ["spi:1", "spi:2", "spi:3"], [1])).toEqual(["spi:1", "r2:b", "spi:3"]);
  });
  it("ระบบมีน้อยกว่า: เลือกช่องท้าย = เอาออก · ไม่เลือก = คงไว้", () => {
    expect(mixSlots(["r2:a"], ["spi:1", "spi:2"], [1])).toEqual(["spi:1"]);
    expect(mixSlots(["r2:a"], ["spi:1", "spi:2"], [])).toEqual(["spi:1", "spi:2"]);
  });
  it("ระบบมีมากกว่า: ไม่เลือก = ไม่เพิ่ม · เลือกทุกช่อง = ชุดระบบ", () => {
    expect(mixSlots(["r2:a", "r2:b"], ["spi:1"], [])).toEqual(["spi:1"]);
    expect(mixSlots(["r2:a", "r2:b"], ["spi:1"], [0, 1])).toEqual(["r2:a", "r2:b"]);
  });
  it("แทนรูปทีละช่อง + ต่อท้าย", () => {
    expect(replaceSlots(["r2:a", "r2:b"], { 1: "r2:x", 3: "r2:y" })).toEqual(["r2:a", "r2:x", "r2:y"]);
  });
});

import { vimgPairSig, vimgRowsWith, sysVariantImageSig as vSysSig, shopVariantImageSig as vShopSig } from "@/lib/platform-listing-drift";
describe("BSAC007 (2026-12-15): รหัสท้ายชื่อ + รูปตัวเลือกทีละรหัส", () => {
  it("ชื่อบนร้านต่อรหัสสินค้าแม่ไว้ท้าย = ตรง", () => {
    const s = sys({ title: "เข็มกลัด เซ็ต 3 ชิ้น", parentCode: "BSAC007" });
    expect(compareTitle(s, shop({ title: "เข็มกลัด เซ็ต 3 ชิ้น BSAC007" })).state).toBe("same");
    expect(compareTitle(s, shop({ title: "เข็มกลัด เซ็ต 3 ชิ้น BSAC008" })).state).toBe("diff");
    expect(compareTitle(sys({ title: "เข็มกลัด เซ็ต 3 ชิ้น" }), shop({ title: "เข็มกลัด เซ็ต 3 ชิ้น BSAC007" })).state).toBe("diff");
  });
  it("ลายเซ็นทั้งชุดไม่ตรง → บอกทีละรหัสจาก vimg_rows", () => {
    const s = sys({ variants: [{ code: "A", values: ["ดำ"], price: 1, image: "r2:a2" }, { code: "B", values: ["ขาว"], price: 1, image: "r2:b" }] });
    const sh = shop({ variants: [{ code: "A", label: "ดำ", price: 1, image: "https://a" }, { code: "B", label: "ขาว", price: 1, image: "https://b2" }] });
    const old = { vimg_sys: "x", vimg_shop: "y" };
    const legacy = compareVariantImages(s, sh, old);
    expect(legacy.state).toBe("diff");
    expect(legacy.rows?.length).toBe(2);
    // ดึงรูป A เข้าระบบแล้ว → จำ A · B ยังต่าง
    const one = compareVariantImages(s, sh, { ...old, vimg_rows: vimgRowsWith(old, s, sh, ["a"]) });
    expect(one.state).toBe("diff");
    expect(one.rows?.map((r) => r.label)).toEqual(["B"]);
    expect(one.before).toBe("ต่าง 1 จาก 2 รูป");
    const all = compareVariantImages(s, sh, { ...old, vimg_rows: vimgRowsWith(old, s, sh, ["A", "B"]) });
    expect(all.state).toBe("same");
    // รูปบนร้านเปลี่ยนอีก → เตือนแถวนั้น
    const sh2 = shop({ variants: [{ code: "A", label: "ดำ", price: 1, image: "https://a-new" }, { code: "B", label: "ขาว", price: 1, image: "https://b2" }] });
    expect(compareVariantImages(s, sh2, { ...old, vimg_rows: vimgRowsWith(old, s, sh, ["A", "B"]) }).rows?.map((r) => r.label)).toEqual(["A"]);
    expect(vimgPairSig("r2:a2", "https://a")).toBe(vimgRowsWith(null, s, sh, ["A"]).A);
    // ลายเซ็นทั้งชุดยังตรง = ตรง (แบบเดิม)
    expect(compareVariantImages(s, sh, { vimg_sys: vSysSig(s), vimg_shop: vShopSig(sh) }).state).toBe("same");
  });
});

import { shopVariantOf as svOf } from "@/lib/platform-listing-drift";
describe("SHB05 (2026-12-15): รหัสชุดรวมบนร้าน + ระบบไม่มีรูปตัวเลือก", () => {
  const s = sys({ variants: [{ code: "SHB05-01", values: ["ดำ"], price: 390, image: null }, { code: "SHB05-02", values: ["ครีม"], price: 390, image: null }] });
  const sh = shop({ variants: [
    { code: "SHB05-01+BSAC007-10", label: "Color: ดำ | 01", values: ["ดำ"], price: 450, image: "https://a" },
    { code: "SHB05-02+BSAC007-14", label: "Color: ครีม | 02", values: ["ครีม"], price: 450, image: "https://b" },
    { code: "ZZZ-99", label: "แปลก", price: 1, image: "https://z" },
  ] });
  it("จับคู่ชุดรวมได้ · ราคาไม่เทียบ", () => {
    expect(svOf(sh.variants, "SHB05-01")?.code).toBe("SHB05-01+BSAC007-10");
    expect(svOf(sh.variants, "SHB05-0")).toBeNull();
    const p = comparePrice(s, sh);
    expect(p.state).toBe("unknown");
    expect(p.summary).toContain("ชุดรวม");
  });
  it("ระบบ 0 รูป แต่ร้านมี = ไม่ตรง", () => {
    const v = compareVariantImages(s, sh, null);
    expect(v.state).toBe("diff");
    expect(v.rows?.length).toBe(2);
  });
  it("ตารางมีแถวที่จับคู่ไม่ได้ท้ายตาราง", () => {
    const tb = variantTable(s, sh);
    expect(tb.map((r) => r.code)).toEqual(["SHB05-01", "SHB05-02", "ZZZ-99"]);
    expect(tb[2].unmatched).toBe(true);
    expect(tb[0].bundle).toBe("SHB05-01+BSAC007-10");
  });
});
