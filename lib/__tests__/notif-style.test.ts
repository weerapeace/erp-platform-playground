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
