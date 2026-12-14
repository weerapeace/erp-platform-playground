import { describe, expect, it } from "vitest";
import { cleanAppSpec, cleanNotifStyle, confettiPieces, DEFAULT_APP } from "@/lib/notif-style";

describe("notif-style (รอบ 4)", () => {
  it("ตั้งค่าต่อกฎ: ค่าแปลก = ค่าปลอดภัย", () => {
    expect(cleanAppSpec(null)).toBeUndefined();
    expect(cleanAppSpec({})).toEqual({ ...DEFAULT_APP });
    expect(cleanAppSpec({ anim: "party", tone: "bad", icon: "a:u-rocket", popup: true, sound: true, buttons: ["copy", "x", "copy"] }))
      .toEqual({ anim: "party", tone: "bad", icon: "a:u-rocket", popup: true, sound: true, buttons: ["copy"] });
    expect(cleanAppSpec({ icon: "<script>" })!.icon).toBeUndefined();
  });
  it("ที่เก็บในแถว: ไม่มี text = null · รูปกรองชื่อไฟล์ · สูงสุด 4", () => {
    expect(cleanNotifStyle({})).toBeNull();
    const s = cleanNotifStyle({ text: "**a**", anim: "zz", images: ["a.webp", "../x y", "b", "c", "d", "e"], copy: " PR-1 ", buttons: ["open"] })!;
    expect(s.anim).toBe("none");
    expect(s.images).toEqual(["a.webp", "b", "c", "d"]);
    expect(s.imgMode).toBe("thumb");
    expect(s.copy).toBe("PR-1");
  });
  it("พลุกระดาษ: seed เดิม = ตำแหน่งเดิม", () => {
    expect(confettiPieces(5, 3)).toEqual(confettiPieces(5, 3));
    expect(confettiPieces(18)).toHaveLength(18);
  });
});

import { cleanGifSpec } from "@/lib/doc-events";
import { buildCardMessage, DEFAULT_CARD } from "@/lib/discord-card";
describe("GIF ขยับ (รอบ 6)", () => {
  it("ค่าที่รับ: ไฟล์ในคลัง / ลิงก์ https · ไม่มี LINE", () => {
    expect(cleanGifSpec({ src: "uploads/a.gif" })).toEqual({ src: "uploads/a.gif", chs: ["app", "discord", "email", "tv"] });
    expect(cleanGifSpec({ src: "https://media.example/x.gif", chs: ["line", "discord"] })!.chs).toEqual(["discord"]);
    expect(cleanGifSpec({ src: "../etc" })).toBeUndefined();
    expect(cleanGifSpec({ src: "javascript:alert(1)" })).toBeUndefined();
    expect(cleanNotifStyle({ text: "a", gif: "/api/r2-image?key=a.gif" })!.gif).toBe("/api/r2-image?key=a.gif");
    expect(cleanNotifStyle({ text: "a", gif: "javascript:x" })!.gif).toBeUndefined();
  });
  it("Discord: ไม่มีรูปใหญ่ = GIF เป็นรูปใหญ่", () => {
    const m = buildCardMessage({ spec: { ...DEFAULT_CARD, buttons: [] }, title: "t", body: "b", fields: [], color: "#000", gif: "https://x.test/a.gif" } as never);
    expect(JSON.stringify(m.embeds)).toContain("https://x.test/a.gif");
  });
});
