import { describe, expect, it } from "vitest";
import { decidePublish, normalizePostPolicy, phraseOk, policyFor } from "@/lib/social-publish/post-policy";
import { checkReadiness, readinessSay } from "@/lib/social-publish/readiness";
import { normalizeCaptionRules, resolveCaptionRules } from "@/lib/caption-platform-rules";
import { defaultHashtags } from "@/lib/content-caption-core";

const BRAND = "11111111-1111-1111-1111-111111111111";

describe("กติกาให้ AI โพสต์ (post-policy)", () => {
  it("ค่าเริ่มต้น = พิมพ์ยืนยันก่อน · ค่าผิดถูกตัดทิ้ง", () => {
    const p = normalizePostPolicy({ def: "nope", brands: { [BRAND]: { facebook: "auto", instagram: "weird" }, "": { facebook: "off" } } });
    expect(p.def).toBe("confirm");
    expect(policyFor(p, BRAND, "facebook")).toBe("auto");
    expect(policyFor(p, BRAND, "instagram")).toBe("confirm");
    expect(policyFor(p, null, "facebook")).toBe("confirm");
  });
  it("คำยืนยัน: ช่องว่างไม่สำคัญ · คำอื่นไม่ผ่าน", () => {
    expect(phraseOk(" ยืนยัน โพสต์ ")).toBe(true);
    expect(phraseOk("Confirm post")).toBe(true);
    expect(phraseOk("ตกลง")).toBe(false);
    expect(phraseOk(undefined)).toBe(false);
  });
  it("ลำดับการตัดสิน", () => {
    const confirm = { facebook: "confirm" as const };
    expect(decidePublish({ modes: { facebook: "off" }, canApprove: true, confirm: true, phrase: "ยืนยันโพสต์" }).kind).toBe("off");
    expect(decidePublish({ modes: confirm, canApprove: true, confirm: false }).kind).toBe("preview");
    expect(decidePublish({ modes: confirm, canApprove: false, confirm: true, phrase: "ยืนยันโพสต์" }).kind).toBe("request");
    expect(decidePublish({ modes: confirm, canApprove: true, confirm: true }).kind).toBe("need_phrase");
    expect(decidePublish({ modes: confirm, canApprove: true, confirm: true, phrase: "ยืนยันโพสต์" }).kind).toBe("post");
    expect(decidePublish({ modes: { facebook: "auto" }, canApprove: true, confirm: true }).kind).toBe("post");
    // แพลตฟอร์มหนึ่ง auto อีกอันต้องพิมพ์ → ต้องพิมพ์
    expect(decidePublish({ modes: { facebook: "auto", instagram: "confirm" }, canApprove: true, confirm: true }).kind).toBe("need_phrase");
  });
});

describe("เช็คความพร้อม (readiness)", () => {
  const rules = resolveCaptionRules(normalizeCaptionRules(null));
  const base = {
    products: [{ code: "TTM004", name: "กระเป๋า", skuCount: 2, noPrice: [], noColor: [], hasImage: true }],
    shopLinks: { shopee: "https://s", lazada: "https://l", tiktok: "https://t", website: "https://w" },
    shops: ["shopee", "lazada", "tiktok", "website"], rules, labelOf: (p: string) => p,
  };
  const img = { key: "a.jpg", type: "image" as const };
  it("ครบทุกข้อ = ok", () => {
    const r = checkReadiness({ ...base, posts: [{ platform: "facebook", caption: "สวยมาก #bag", media: [img], format: "", auto: true, connected: true }] });
    expect(r.blocks).toBe(0);
    expect(r.ok).toBe(true);
  });
  it("แคปชั่นว่าง + ไม่ได้เชื่อมเพจ = ห้ามโพสต์ · ราคาไม่ครบ = เตือน", () => {
    const r = checkReadiness({ ...base, products: [{ ...base.products[0], noPrice: ["TTM004-BK"] }],
      posts: [{ platform: "instagram", caption: "  ", media: [img], format: "", auto: true, connected: false, connectProblem: "หมดอายุ" }] });
    const keys = r.items.filter((i) => i.level === "block").map((i) => i.key);
    expect(keys).toContain("caption:instagram");
    expect(keys).toContain("conn:instagram");
    expect(r.items.find((i) => i.key === "price")?.level).toBe("warn");
    expect(r.ok).toBe(false);
    expect(readinessSay(r)).toBeTruthy();
  });
  it("Instagram เกิน 10 รูป = เตือน", () => {
    const media = Array.from({ length: 12 }, (_, i) => ({ key: `${i}.jpg`, type: "image" as const }));
    const r = checkReadiness({ ...base, posts: [{ platform: "instagram", caption: "hi", media, format: "", auto: true, connected: true }] });
    expect(r.items.some((i) => i.key === "media_count:instagram" && i.level === "warn")).toBe(true);
  });
});

describe("แกนประกอบแคปชั่น (ใช้ร่วมเว็บ+เซิร์ฟเวอร์)", () => {
  it("defaultHashtags ยังเรียกได้จากแกนกลาง", () => {
    expect(typeof defaultHashtags).toBe("function");
  });
});
