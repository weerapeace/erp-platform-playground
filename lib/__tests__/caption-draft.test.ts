import { describe, expect, it } from "vitest";
import { captionIssues, hasCaptionIssue, mergeHashtags, normalizeDraftSettings, requiredTags, styleFor, type ProductFacts } from "@/lib/caption-draft";

const facts: ProductFacts = { parent_id: "p1", parent_code: "KC001", price: 990, size: "11 × 9 ซม.", material: "หนังวัว", colors: ["ดำ"] };

describe("captionIssues", () => {
  it("Facebook ค่าเริ่ม = Product Link → ร้านที่แบรนด์เปิดแต่ไม่มีลิงก์ = เตือนแดง", () => {
    const r = captionIssues({ platforms: ["facebook", "instagram"], expectedShops: ["shopee", "lazada"], links: [], shopLinks: [{ platform: "shopee", url: "https://s" }], facts });
    expect(r.missingLinks).toEqual(["lazada"]);
    expect(r.linkPlatforms).toEqual(["facebook"]);
    expect(hasCaptionIssue(r)).toBe(true);
  });
  it("ตัดร้านนั้นออก (off) หรือพิมพ์ลิงก์เอง = ไม่เตือน", () => {
    const r = captionIssues({ platforms: ["facebook"], expectedShops: ["shopee", "lazada"], links: [{ platform: "lazada", off: true }, { platform: "shopee", url: "https://x" }], shopLinks: [], facts });
    expect(r.missingLinks).toEqual([]);
    expect(hasCaptionIssue(r)).toBe(false);
  });
  it("ไม่มีแพลตฟอร์มแบบ Product Link = ไม่เตือนลิงก์", () => {
    const r = captionIssues({ platforms: ["facebook"], styles: { facebook: "story" }, expectedShops: ["shopee"], links: [], shopLinks: [], facts });
    expect(r.missingLinks).toEqual([]);
  });
  it("ข้อมูลสินค้าไม่ครบ = เตือนเหลือง · ไม่ผูกสินค้า = ไม่เตือน", () => {
    const r = captionIssues({ platforms: ["instagram"], expectedShops: [], links: [], shopLinks: [], facts: { ...facts, price: null, material: null, colors: [] } });
    expect(r.missingFacts).toEqual(["price", "material", "color"]);
    expect(captionIssues({ platforms: ["facebook"], expectedShops: ["shopee"], links: [], shopLinks: [], facts: null })).toEqual({ missingLinks: [], missingFacts: [], linkPlatforms: ["facebook"] });
  });
});

describe("settings", () => {
  it("ค่าผิดรูป → ค่าเริ่ม · สไตล์เริ่มต้นตามที่เจ้าของเลือก", () => {
    const s = normalizeDraftSettings({ lang: "xx", existing: "??", sources: ["brief", "bad"], styles: { tiktok: "story" } });
    expect(s.lang).toBe("th");
    expect(s.existing).toBe("skip");
    expect(s.sources).toEqual(["brief"]);
    expect(styleFor("facebook", s)).toBe("product_link");
    expect(styleFor("instagram", s)).toBe("short_tags");
    expect(styleFor("tiktok", s)).toBe("story");
  });
  it("สไตล์ของแบรนด์ต้องมีชื่อ + คำสั่ง", () => {
    const s = normalizeDraftSettings({ custom_styles: [{ th: "เพื่อนสนิท", prompt: "เป็นกันเอง" }, { th: "ไม่มีคำสั่ง" }] });
    expect(s.custom_styles).toHaveLength(1);
    expect(s.custom_styles[0].key.startsWith("c_")).toBe(true);
  });
  it("แฮชแท็ก: แท็กบังคับอยู่หน้า ตัดซ้ำไม่สนตัวพิมพ์ ไม่เกินจำนวน", () => {
    const req = requiredTags(normalizeDraftSettings({ hashtags: { required: "LouisMontini, #ของแท้" } }));
    expect(req).toEqual(["#LouisMontini", "#ของแท้"]);
    expect(mergeHashtags(req, ["#louismontini", "#กระเป๋า", "#a", "#b"], 3)).toEqual(["#LouisMontini", "#ของแท้", "#กระเป๋า"]);
  });
});

describe("ตั้งละเอียดต่อแพลตฟอร์ม + ความจำ AI (2026-12-15)", () => {
  it("normalize per/variants: เก็บเฉพาะค่าที่ถูก", async () => {
    const { normalizeDraftSettings } = await import("@/lib/caption-draft");
    const s = normalizeDraftSettings({ per: { facebook: { length: "s", emoji: "none", include: ["price", "bad"], lang: "xx" }, "BAD KEY": { length: "s" }, tiktok: {} }, variants: 3 });
    expect(s.per).toEqual({ facebook: { length: "s", emoji: "none", include: ["price"] } });
    expect(s.variants).toBe(3);
    expect(normalizeDraftSettings({}).variants).toBe(1);
    expect(normalizeDraftSettings({}).per).toEqual({});
  });
  it("memoryLines: ของแพลตฟอร์มนี้ + ทุกแพลตฟอร์ม แยกชอบ/ไม่ชอบ", async () => {
    const { memoryLines, normalizeMemory } = await import("@/lib/caption-draft");
    const list = [
      normalizeMemory({ kind: "like", text: "เปิดด้วยคำถาม", platform: "facebook" })!,
      normalizeMemory({ kind: "dislike", text: "อีโมจิเยอะ", platform: null })!,
      normalizeMemory({ kind: "dislike", text: "ยาวไป", platform: "instagram" })!,
    ];
    const fb = memoryLines(list, "facebook");
    expect(fb).toContain("เปิดด้วยคำถาม"); expect(fb).toContain("อีโมจิเยอะ"); expect(fb).not.toContain("ยาวไป");
    expect(memoryLines([], "facebook")).toBe("");
    expect(normalizeMemory({ text: "  " })).toBeNull();
  });
});
