import { describe, expect, it } from "vitest";
import { postPageTarget } from "@/lib/platform-post-pages";

describe("หน้าโพสต์ของแต่ละแอป", () => {
  it("โพสต์แล้ว + มีลิงก์ → เปิดโพสต์จริง", () => {
    expect(postPageTarget({ platform: "facebook", posted: true, postedUrl: "https://facebook.com/p/1" })).toEqual({ url: "https://facebook.com/p/1", kind: "posted", source: "posted" });
  });
  it("ลำดับ: รายแบรนด์ → กลาง → เพจ FB → มาตรฐาน", () => {
    const setting = { post_url: "https://g.example/post", brand_post_urls: { b1: "https://b1.example/post" } };
    expect(postPageTarget({ platform: "tiktok", setting, brandId: "b1" })?.source).toBe("brand");
    expect(postPageTarget({ platform: "tiktok", setting, brandId: "b2" })?.url).toBe("https://g.example/post");
    expect(postPageTarget({ platform: "instagram", fbPageId: "123", brandId: "b2" })?.url).toBe("https://business.facebook.com/latest/composer?asset_id=123");
    expect(postPageTarget({ platform: "tiktok" })?.url).toBe("https://www.tiktok.com/tiktokstudio/upload");
    expect(postPageTarget({ platform: "website" })).toBeNull();
  });
  it("ยังไม่โพสต์ = หน้าโพสต์ แม้มีลิงก์โพสต์ค้าง · ลิงก์ไม่ใช่ http ไม่ใช้ · X เติมข้อความ", () => {
    expect(postPageTarget({ platform: "shopee", posted: false, postedUrl: "https://x/1" })?.kind).toBe("compose");
    expect(postPageTarget({ platform: "shopee", setting: { post_url: "javascript:alert(1)" } })?.source).toBe("default");
    expect(postPageTarget({ platform: "x", captionText: "สวัสดี #ร้าน" })?.url).toBe("https://x.com/intent/tweet?text=" + encodeURIComponent("สวัสดี #ร้าน"));
  });
});
