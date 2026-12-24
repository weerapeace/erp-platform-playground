import { describe, expect, it } from "vitest";
import { assertCustomerSafe } from "@/lib/customer-portal";
import { isUuid } from "@/lib/sample-gallery";
import { cleanChanges, cosine, customerSkuName, groupPhotos, rankSkus, suggest } from "@/lib/sample-sku-match";

const A = "00000000-0000-4000-8000-00000000000a", S = "00000000-0000-4000-8000-0000000000aa";
const ph = (id: string) => ({ id, key: id, width: 1, height: 1 });

describe("sample sku match", () => {
  it("เรียงที่คล้ายสุดก่อน · SKU เดียวหลายรูปใช้รูปที่คล้ายสุด", () => {
    expect(cosine([1, 0], [2, 0])).toBe(1);
    expect(cosine([0, 0], [1, 0])).toBe(0);
    expect(rankSkus([1, 0], [{ sku_id: "a", embedding: [0, 1] }, { sku_id: "b", embedding: [1, 1] }, { sku_id: "a", embedding: [1, 0] }])).toEqual([{ sku_id: "a", score: 1 }, { sku_id: "b", score: 0.707 }]);
  });
  it("ตรงมาก = เหมือนสูงและทิ้งห่างอันดับสอง · สูสีกัน (คนละสี) ต้องให้คนดู", () => {
    expect(suggest([{ sku_id: "a", score: 0.96 }, { sku_id: "b", score: 0.9 }]).strength).toBe("sure");
    expect(suggest([{ sku_id: "a", score: 0.96 }, { sku_id: "b", score: 0.95 }]).strength).toBe("similar");
    expect(suggest([{ sku_id: "a", score: 0.85 }])).toEqual({ status: "suggested", sku_id: "a", strength: "similar" });
    expect(suggest([{ sku_id: "a", score: 0.7 }]).status).toBe("none");
    expect(suggest([]).status).toBe("none");
  });
  it("ชื่อที่ลูกค้าเห็นไม่มีรหัส SKU", () => {
    expect(customerSkuName({ code: "CTL011S-03", parent_code: "CTL011S", name: "CTL011S-03", parent_name: "กระเป๋าทรงพัด ใบเล็ก", color: "เขียว" })).toBe("กระเป๋าทรงพัด ใบเล็ก · เขียว");
    expect(customerSkuName({ code: "CTL034-01", name: "CTL034-01 Good Goods กระเป๋า HOBO สีชมพู" })).toBe("Good Goods กระเป๋า HOBO สีชมพู");
    expect(customerSkuName({ code: "CTL104-01", parent_code: "CTL104", name: "CTL104-01", parent_name: "CTL104", color: "แดง" })).toBeNull();
    expect(customerSkuName({ code: "X", name: "กระเป๋า A5 ไซส์ M" })).toBe("กระเป๋า A5 ไซส์ M");
  });
  it("1 อัลบั้ม = 1 การ์ด · SKU ที่ยืนยันรวมข้ามอัลบั้ม · ข้อมูลที่ส่งออกไม่มี sku", () => {
    const albums = [{ created_at: "d1", photos: [ph("1"), ph("2"), ph("4")] }, { created_at: "d2", photos: [ph("3"), ph("5")] }, { created_at: "d3", photos: [] }];
    expect(groupPhotos(albums, new Map()).map((g) => [g.date, g.photos.length])).toEqual([["d1", 3], ["d2", 2]]);
    const n = { sku_id: "s1", name: "กระเป๋า", name_en: null };
    const out = groupPhotos(albums, new Map([["1", n], ["3", n]]));
    expect(out.map((g) => [g.name, g.photos.map((p) => p.id)])).toEqual([["กระเป๋า", ["1", "3"]], [null, ["2", "4"]], [null, ["5"]]]);
    expect(JSON.stringify(assertCustomerSafe(out, "t"))).not.toMatch(/sku_id|"code"/);
    expect(out.map((g) => g.ref)).toEqual(["sku:s1", "album:0", "album:1"]);   // ref = เลขสุ่มอ้างการ์ด ไม่ใช่รหัสสินค้า
  });
  it("ยืนยันต้องมี SKU · ไม่ใช่/ข้าม ล้าง SKU · ค่าแปลกไม่รับ", () => {
    expect(cleanChanges([{ asset_id: A, status: "confirmed" }], isUuid)).toHaveProperty("error");
    expect(cleanChanges([{ asset_id: A, status: "xx", sku_id: S }], isUuid)).toHaveProperty("error");
    expect(cleanChanges([], isUuid)).toHaveProperty("error");
    expect(cleanChanges([{ asset_id: A, status: "rejected", sku_id: S }], isUuid)).toEqual([{ asset_id: A, status: "rejected", sku_id: null }]);
  });
});
