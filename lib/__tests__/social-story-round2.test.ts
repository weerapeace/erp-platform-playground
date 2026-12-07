// สเปกโพสต์ทุกแพลตฟอร์ม รอบ 2 — Story: ข้อความ + ลิงก์บนภาพ (แบบ A) · คิว Story / โหมดกดเอง
import { describe, expect, it } from "vitest";
import { overlayOf, overlayQuery, overlaySvg, parseOverlayQuery, sanitizeOverlay, sanitizeStorySettings, displayLink, wrapText, STORY_MAX_IMAGES, STORY_TEXT_MAX } from "@/lib/social-publish/story-overlay";
import { isStoryPlatform, storyBase } from "@/lib/social-publish/queue";

describe("story settings", () => {
  it("ค่าว่าง = ค่าตั้งต้น", () => {
    const s = sanitizeStorySettings(null);
    expect(s).toMatchObject({ text: "", link_url: null, mode: "auto", keys: [] });
    expect(s.y).toBeCloseTo(0.84);
  });
  it("ตัดข้อความยาว · จำกัดรูป 5 · y อยู่ในกรอบ · ลิงก์แปลก ๆ ทิ้ง", () => {
    const s = sanitizeStorySettings({ text: "ก".repeat(200), y: 5, mode: "manual", link_url: "javascript:alert(1)", keys: ["a1.jpg", "a2.jpg", "a3.jpg", "a4.jpg", "a5.jpg", "a6.jpg", "a1.jpg"] });
    expect(s.text.length).toBe(STORY_TEXT_MAX);
    expect(s.y).toBe(0.92);
    expect(s.mode).toBe("manual");
    expect(s.link_url).toBeNull();
    expect(s.keys).toHaveLength(STORY_MAX_IMAGES);
  });
  it("ลิงก์สั้นแสดงแบบไม่มี https://", () => {
    expect(displayLink("https://isg.to/go/abc/")).toBe("isg.to/go/abc");
    expect(overlayOf(sanitizeStorySettings({ text: "ลด 20%", link_url: "https://isg.to/go/x" }))).toEqual({ text: "ลด 20%", link: "isg.to/go/x", y: 0.84 });
    expect(overlayOf(sanitizeStorySettings({}))).toBeNull();
  });
});

describe("overlay query + svg", () => {
  it("ส่งผ่าน URL แล้วอ่านกลับได้เหมือนเดิม", () => {
    const o = { text: "โปรวันนี้ <b>", link: "isg.to/go/x", y: 0.5 };
    expect(parseOverlayQuery(new URLSearchParams(overlayQuery(o)))).toEqual(o);
    expect(parseOverlayQuery(new URLSearchParams(""))).toBeNull();
    expect(sanitizeOverlay({ text: "", link: "" })).toBeNull();
  });
  it("ตัดบรรทัดไทยไม่เกิน 3 บรรทัด", () => {
    const lines = wrapText("กระเป๋าผ้าแคนวาสใบใหญ่ใส่ของได้เยอะมากลดราคาพิเศษวันนี้วันเดียวเท่านั้นรีบเลย", 12);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.every((l) => l.length <= 12)).toBe(true);
  });
  it("SVG แบบ A: กล่องขาว ข้อความดำ ลิงก์ฟ้า · escape อักขระพิเศษ", () => {
    const svg = overlaySvg(1080, 1920, { text: "A & <B>", link: "isg.to/x", y: 0.84 });
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#1f1f1f"');
    expect(svg).toContain('fill="#185FA5"');
    expect(svg).toContain("A &amp; &lt;B&gt;");
    expect(svg).not.toContain("<B>");
  });
});

describe("queue story helpers", () => {
  it("แยก Story กับโพสต์ปกติ", () => {
    expect(isStoryPlatform("facebook_story")).toBe(true);
    expect(isStoryPlatform("facebook")).toBe(false);
    expect(storyBase("instagram_story")).toBe("instagram");
  });
});
