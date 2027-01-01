import { describe, expect, it } from "vitest";
import { GOLD, LETTERING_CSS, LETTERING_STYLES, NO_ADJUST, backdropFor, canLettering, cleanHero, cleanJobLettering, cleanLettering, fontFor, hasHead, headBox, isGreen, isHeadText, isReady, jobLetteringFrom, keyGreen, layoutLettering, letteringRect, letteringStyle, pngSize, type Ink } from "@/lib/studio-lettering";

/** หมึกจำลอง: กว้าง 0.5 ต่อตัว · สูง 0.7 + หาง 0.2 */
const ink = (t: string, _r: string, s: number): Ink => ({ l: 0, r: t.length * s * 0.5, u: s * 0.7, d: s * 0.2 });
const ID = "3f0a1f6e-5b0d-4d9b-9a51-0d2f6c1f1a11";

describe("จัดบรรทัด", () => {
  it("ทุกสไตล์: ไม่ล้นกรอบ และบรรทัดไม่ทับกันเกินที่ตั้ง", () => {
    for (const st of LETTERING_STYLES) for (const [a, b] of [["โชคดี", "ติดกระเป๋า"], ["A", "ABCDEFGHIJKLMNOPQRSTUVWX"], ["Happy", "New Year"]]) {
      const { lines, total } = layoutLettering(st, a, b, 1000, 600, ink);
      expect(lines).toHaveLength(2); expect(total).toBeLessThanOrEqual(600);
      for (const l of lines) { expect(l.x).toBeGreaterThanOrEqual(-500.01); expect(l.x + l.w).toBeLessThanOrEqual(500.01); }
      expect(lines[1].y - lines[0].y - lines[0].h).toBeCloseTo((b === "ติดกระเป๋า" ? Math.max(st.gap, 0.025) : st.gap) * 600, 3);
    }
  });
  it("บรรทัดเดียวได้ตัวใหญ่ขึ้น อยู่กลาง และใช้ฟอนต์แรก · ว่างหมดไม่วาด", () => {
    const st = letteringStyle("duo"), one = layoutLettering(st, "", "SALE", 1000, 600, ink);
    expect(one.lines).toHaveLength(1); expect(one.lines[0].role).toBe("wide"); expect(one.lines[0].x).toBeCloseTo(-one.lines[0].w / 2); expect(one.lines[0].lean).toBe(0);
    expect(layoutLettering(st, " ", "", 1000, 600, ink).lines).toEqual([]);
  });
  it("เลือกฟอนต์ตามภาษา และลิงก์ฟอนต์มีครบ", () => {
    expect(fontFor("brush", "Happy")[0]).toBe("Kaushan Script"); expect(fontFor("brush", "9.9 ลด")[0]).toBe("Charm"); expect(fontFor("heavy", "大吉")[0]).toBe("Noto Serif SC");
    expect(LETTERING_CSS).toContain("family=Kanit:wght@900"); expect(LETTERING_CSS).toContain("family=Anton&");
  });
  it("พื้นลองวางตัดกับสีตัวหนังสือ", () => { expect(backdropFor(GOLD)).toBe("red"); expect(backdropFor("#fff6e3")).toBe("red"); expect(backdropFor("#1a1412")).toBe("cream"); expect(backdropFor("#c4161c")).toBe("cream"); });
});

describe("ตรวจค่า", () => {
  it("ต้องมีคำอย่างน้อย 1 บรรทัด · สไตล์/สีแปลก = ค่าเริ่ม", () => {
    expect(cleanLettering({ line1: " ", line2: "" }).ok).toBe(false);
    expect(cleanLettering({ line1: " โชค  ดี ", style_key: "x", color: "javascript" })).toEqual({ ok: true, input: { line1: "โชค ดี", line2: "", style_key: "brush", color: GOLD } });
    expect(cleanHero({ line1: "Sale", style_key: "neon" })).toEqual({ ok: true, input: { line1: "Sale", line2: "", style_key: "neon" } });
  });
  it("คำ AI ต้องตรวจก่อนใช้ · ตรวจแล้วแก้คำไม่ได้จนกว่าจะยกเลิก", () => {
    const ai = { kind: "ai" as const, checked_at: null, deleted_at: null };
    expect(isReady(ai)).toBe(false); expect(canLettering(ai, "check")).toBe(true); expect(canLettering(ai, "edit")).toBe(true);
    const ok = { ...ai, checked_at: "x" };
    expect(isReady(ok)).toBe(true); expect(canLettering(ok, "edit")).toBe(false); expect(canLettering(ok, "uncheck")).toBe(true);
    expect(isReady({ kind: "typed", checked_at: null, deleted_at: null })).toBe(true); expect(canLettering({ ...ok, deleted_at: "x" }, "check")).toBe(false); expect(canLettering({ ...ok, deleted_at: "x" }, "restore")).toBe(true);
  });
  it("อ่านขนาดจากหัวไฟล์ PNG", () => {
    const b = new Uint8Array(24); b.set([0x89, 0x50, 0x4e, 0x47]); new DataView(b.buffer).setUint32(16, 800); new DataView(b.buffer).setUint32(20, 400);
    expect(pngSize(b)).toEqual({ w: 800, h: 400 }); expect(pngSize(new Uint8Array(30))).toBeNull();
  });
});

describe("วางแทนหัวเรื่อง", () => {
  it("รู้จักชั้นหัวเรื่อง", () => { expect(isHeadText("[ข้อความ] คำกลาง")).toBe(true); expect(isHeadText("[ข้อความ] ราคา {ตัดพื้น}")).toBe(false); expect(hasHead([{ id: "[ข้อความ] คำกลาง" }])).toBe(false); });
  it("2 บรรทัดชิดกัน = รวมกรอบ · คนละฝั่งรูป = อยู่ฝั่งบน ไม่กินที่รูป", () => {
    expect(headBox([[200, 3, 204, 138], [293, 124, 270, 104]], 960)).toEqual([200, expect.closeTo(19.2, 1), 363, 225]);
    const far = headBox([[93, 641, 567, 133], [168, 325, 431, 101]], 960)!;
    expect(far[0]).toBe(93); expect(far[1] + far[3]).toBe(426); expect(far[1]).toBeGreaterThan(19);
    expect(headBox([], 960)).toBeNull();
  });
  it("ไม่ยืดรูป · ฝั่งซ้ายยึดขอบซ้ายตอนขยาย · เลื่อนตาม %", () => {
    const art = { width: 800, height: 400 }, a = letteringRect([40, 300, 170, 60], art, 720, 960, NO_ADJUST), b = letteringRect([40, 300, 170, 60], art, 720, 960, { size: 200, x: 10, y: -5, front: false });
    expect((a.w * 720) / (a.h * 960)).toBeCloseTo(2, 2); expect(a.x).toBeCloseTo(40 / 720, 4); expect(b.x).toBeCloseTo(40 / 720 + 0.1, 4); expect(b.w).toBeCloseTo(a.w * 2, 3);
    expect(b.y + b.h / 2).toBeCloseTo(a.y + a.h / 2 - 0.05, 4);
  });
  it("งานไม่รับที่อยู่ไฟล์จากเบราว์เซอร์ และกันเลขเพี้ยน", () => {
    const rect = { x: 0.1, y: 0.1, w: 0.4, h: 0.2 };
    expect(cleanJobLettering(null)).toBeNull(); expect(cleanJobLettering({ id: "x", rect })).toBe(false); expect(cleanJobLettering({ id: ID, rect: { ...rect, w: NaN } })).toBe(false);
    expect(cleanJobLettering({ id: ID, key: "secret.png", adjust: { size: 9999 }, rect })).toEqual({ id: ID, adjust: { ...NO_ADJUST, size: 400 }, rect });
    expect(jobLetteringFrom({ id: ID, rect, key: "other/x.png" })).toBeNull(); expect(jobLetteringFrom({ id: ID, rect, key: "studio/lettering/a.png", label: "a", width: 2, height: 1 })?.key).toBe("studio/lettering/a.png");
  });
});

describe("ตัดพื้นเขียว", () => {
  it("พื้นหาย ตัวทองอยู่ครบ ขอบครึ่งเดียวใสครึ่งและไม่ติดเขียว", () => {
    const d = new Uint8ClampedArray([0, 255, 0, 255, 201, 162, 74, 255, 100, 208, 37, 255, 255, 255, 255, 255]);
    expect(isGreen(d.slice(0, 4))).toBe(true); expect(isGreen([255, 255, 255, 255])).toBe(false);
    keyGreen(d, [0, 255, 0]);
    expect(d[3]).toBe(0); expect([...d.slice(4, 8)]).toEqual([201, 162, 74, 255]); expect([...d.slice(12)]).toEqual([255, 255, 255, 255]);
    expect(d[11]).toBeGreaterThan(110); expect(d[11]).toBeLessThan(190); expect(d[9]).toBeLessThanOrEqual(Math.max(d[8], d[10]));
  });
});
