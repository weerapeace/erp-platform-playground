import { describe, expect, it } from "vitest";
import { linkItems, linkVars, tplLinkPlatforms, normalizeTplLinks } from "@/lib/caption-links";

const shop = [
  { platform: "shopee", url: "https://shopee.co.th/product/1/2" },
  { platform: "lazada", url: "https://www.lazada.co.th/products/i3.html" },
  { platform: "tiktok", url: "https://shop.tiktok.com/view/product/4" },
  { platform: "line_shopping", url: null },
  { platform: "website", url: "https://louismontini.co.th/product/ROAR03" },
];

describe("caption links (ลิงก์สินค้าในแคปชั่น)", () => {
  it("เติมทุกร้านที่ลงขาย · ลิงก์พิมพ์เองใช้ก่อน · ร้านไม่ลงขายข้าม · เรียงตามลำดับ", () => {
    const items = linkItems([{ platform: "shopee", url: "https://bit.ly/x" }], shop);
    expect(items.map((i) => [i.platform, i.source])).toEqual([["shopee", "manual"], ["lazada", "shop"], ["tiktok", "shop"], ["website", "shop"]]);
    expect(items[0].url).toBe("https://bit.ly/x");
  });
  it("{link}: Shopee: … ต่อบรรทัด · เว็บไซต์ = ลิงก์อย่างเดียว · ตัวแปรรายร้าน", () => {
    const v = linkVars(linkItems([], shop), null);
    expect(v.link).toBe("Shopee: https://shopee.co.th/product/1/2\nLazada: https://www.lazada.co.th/products/i3.html\nTikTok: https://shop.tiktok.com/view/product/4\nhttps://louismontini.co.th/product/ROAR03");
    expect(v.link_lazada).toBe("https://www.lazada.co.th/products/i3.html");
    expect(v.link_line).toBeNull();
  });
  it("ปิดต่อโพสต์ = ตัดออก · แม่แบบกรอง · เปิดเองต่อโพสต์ชนะแม่แบบ", () => {
    const items = linkItems([{ platform: "lazada", off: true }, { platform: "tiktok", on: true }], shop);
    expect(items.map((i) => i.platform)).toEqual(["shopee", "tiktok", "website"]);
    const v = linkVars(items, ["website"]);
    expect(v.link).toBe("TikTok: https://shop.tiktok.com/view/product/4\nhttps://louismontini.co.th/product/ROAR03");
  });
  it("ค่าเริ่มแม่แบบ: แบรนด์ก่อน แล้วค่ากลาง", () => {
    const m = normalizeTplLinks({ "*": { links: ["shopee"] }, b1: { links: ["website", "BAD!"] } });
    expect(tplLinkPlatforms(m, "b1", "links")).toEqual(["website"]);
    expect(tplLinkPlatforms(m, "b2", "links")).toEqual(["shopee"]);
    expect(tplLinkPlatforms(m, "b2", "other")).toBeNull();
  });
});
