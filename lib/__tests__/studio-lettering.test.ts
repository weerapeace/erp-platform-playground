import { describe, expect, it } from "vitest";
import { GOLD, LETTERING_CSS, LETTERING_STYLES, NO_ADJUST, backdropFor, canLettering, cleanHero, cleanJobLettering, cleanLettering, cleanLetteringColor, fontFor, hasHead, headBox, isGreen, isHeadText, isReady, jobLetteringFrom, keyGreen, layoutLettering, letteringRect, letteringStyle, pngSize, type Ink } from "@/lib/studio-lettering";

/** หมึกจำลอง: กว้าง 0.5 ต่อตัว · สูง 0.7 + หาง 0.2 */
const ink = (t: string, _r: string, s: number): Ink => ({ l: 0, r: t.length * s * 0.5, u: s * 0.7, d: s * 0.2 });
const ID = "3f0a1f6e-5b0d-4d9b-9a51-0d2f6c1f1a11";
import { ART_GROUPS, ART_ROLES, METAL_COLORS, metalPsdUrl, joinDecor, splitDecor, ART_STYLES, DECORS, cleanDecor, decorPic } from "@/lib/studio-lettering-styles";
import { colorFor, edgeFor, legibility, type Pixels } from "@/lib/studio-legibility";
import { MOVES, MOVE_SEC, bandsOf, moveRect, moveSounds, neonAt, popAt, writeAt } from "@/lib/studio-lettering-motion";
import { canPutLettering, headPage, startSizes } from "@/lib/studio-psd-templates";
import { ART } from "@/app/tasks/studio/lettering/lettering-art";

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
    expect(cleanLettering({ line1: " โชค  ดี ", style_key: "x", color: "javascript" })).toEqual({ ok: true, input: { line1: "โชค ดี", line2: "", style_key: "brush", color: GOLD, decor: null } });
    expect(cleanLettering({ line1: "a", style_key: "strike", color: "#E11D2A", decor: "gift" })).toMatchObject({ input: { style_key: "strike", color: "#e11d2a", decor: "gift" } });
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
    const art = { width: 800, height: 400 }, a = letteringRect([40, 300, 170, 60], art, 720, 960, NO_ADJUST), b = letteringRect([40, 300, 170, 60], art, 720, 960, { size: 200, x: 10, y: -5, front: false, edge: null });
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

describe("สไตล์ใหม่และรูปประกอบ", () => {
  it("ทุกสไตล์มีตัววาด กลุ่ม และชื่อ 2 ภาษา · ชื่อไม่ชนสไตล์เดิม", () => {
    expect(ART_STYLES).toHaveLength(33); expect(DECORS).toHaveLength(18);
    for (const x of ART_STYLES) { expect(ART[x.key]).toBeTypeOf("function"); expect(ART_GROUPS.some((g) => g.key === x.group)).toBe(true); expect(x.th && x.en).toBeTruthy(); expect(LETTERING_STYLES.some((s) => s.key === x.key)).toBe(false); }
    for (const k of Object.keys(ART_ROLES)) expect(ART[k]).toBeTypeOf("function");
  });
  it("โลหะ: ทุกสไตล์มีไฟล์ PSD · สไตล์อื่นไม่มี · สี 3 ปุ่มผ่านด่านสี", () => {
    const metal = ART_STYLES.filter((x) => x.group === "metal"); expect(metal).toHaveLength(9);
    for (const x of ART_STYLES) expect(!!metalPsdUrl(x.key)).toBe(x.group === "metal");
    for (const c of METAL_COLORS) expect(cleanLetteringColor(c.value)).toBe(c.value);
  });
  it("แสงประกายเก็บรวมกับรูปประกอบ เปิดปิดแล้วรูปประกอบไม่หาย", () => {
    expect(cleanDecor("m-flower")).toBe("m-flower"); expect(cleanDecor("glow:")).toBe("glow:"); expect(cleanDecor("glow:m-ring")).toBe("glow:m-ring"); expect(cleanDecor("glow:pic:assets/a.png")).toBe("glow:pic:assets/a.png");
    expect(cleanDecor("glow:x")).toBe("glow:"); expect(cleanDecor("glow:pic:drive:abc")).toBe("glow:"); expect(cleanDecor("glow:glow:gift")).toBe("glow:");
    expect(splitDecor(joinDecor(true, "gift"))).toEqual({ glow: true, base: "gift" }); expect(joinDecor(false, splitDecor("glow:gift").base)).toBe("gift"); expect(splitDecor(null)).toEqual({ glow: false, base: null });
  });
  it("รูปประกอบรับเฉพาะชื่อที่มี หรือรูปในคลัง", () => {
    expect(cleanDecor("gift")).toBe("gift"); expect(cleanDecor("")).toBeNull(); expect(cleanDecor("x")).toBeNull();
    expect(decorPic(cleanDecor("pic:assets/a b.png"))).toBe("assets/a b.png");
    for (const v of ["pic:", "pic:https://x.co/a.png", "pic:drive:abc", "pic:/etc/a", "pic:a/../b.png"]) expect(cleanDecor(v)).toBeNull();
  });
});

describe("เตือนสีอ่านยาก", () => {
  const W = 60, H = 30, flat = (c: number[]): Pixels => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) d.set([...c, 255], i * 4); return { data: d, width: W, height: H }; };
  /** ตัวหนังสือ = แท่งตั้งห่าง ๆ · edge = สีขอบ 1 พิกเซล */
  const bars = (c: number[], edge?: number[]): Pixels => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 5; y < 25; y++) for (let x = 4; x < 56; x++) { const m = x % 12; if (m >= 2 && m < 6) d.set([...(edge && (m === 2 || m === 5) ? edge : c), 255], (y * W + x) * 4); } return { data: d, width: W, height: H }; };
  const GOLDC = [217, 193, 124], CREAM = [234, 220, 196], RED = [143, 18, 24];
  it("ทองบนครีม = เตือน · ทองบนแดง = ผ่าน · ใส่ขอบเข้มแล้วผ่าน", () => {
    const bad = legibility(bars(GOLDC), flat(CREAM)); expect(bad?.hard).toBe(true); expect(edgeFor(bad as NonNullable<typeof bad>)).toBe("dark"); expect(colorFor(bad as NonNullable<typeof bad>).value).toBe("#c4161c");
    expect(legibility(bars(GOLDC), flat(RED))?.hard).toBe(false); expect(legibility(bars(GOLDC, [42, 13, 13]), flat(CREAM))?.hard).toBe(false);
  });
  it("แดงบนแดง = แนะนำครีม · ไม่มีตัวหนังสือหรือพื้นใส = ไม่ตัดสิน", () => {
    const x = legibility(bars([196, 22, 28]), flat(RED)); expect(x?.hard).toBe(true); expect(colorFor(x as NonNullable<typeof x>).value).toBe("#fff6e3"); expect(edgeFor(x as NonNullable<typeof x>)).toBe("light");
    const none: Pixels = { data: new Uint8ClampedArray(W * H * 4), width: W, height: H }; expect(legibility(none, flat(RED))).toBeNull(); expect(legibility(bars(GOLDC), none)).toBeNull();
  });
  it("ป้ายทึบสีใกล้พื้น แต่คำในป้ายชัด = ไม่เตือน", () => {
    const p = flat([255, 210, 31]); for (let y = 10; y < 20; y++) for (let x = 10; x < 50; x++) p.data.set([143, 16, 23, 255], (y * W + x) * 4);
    expect(legibility(p, flat([255, 217, 90]))?.hard).toBe(false);
  });
});

describe("ตัวหนังสือขยับ", () => {
  it("ทุกท่าจบแล้วตัวหนังสือครบ และเริ่มจากยังไม่เห็นครบ", () => {
    expect(writeAt(0, 0, 2)).toBe(0); expect(writeAt(1, 1, 2)).toBe(0); expect(writeAt(2, 1, 2)).toBe(1); expect(popAt(0).k).toBe(0); expect(popAt(1)).toEqual({ k: 1, a: 1 }); expect(neonAt(0)).toBeLessThan(0.2); expect(neonAt(MOVE_SEC)).toBe(1);
    for (const m of MOVES) for (const s of moveSounds(m.key, 2)) expect(s.t).toBeLessThan(MOVE_SEC);
  });
  it("แยกบรรทัดจากช่องว่างกลางภาพ · ไม่มีช่องว่าง = ชิ้นเดียว", () => {
    const two = Array.from({ length: 100 }, (_, i) => (i > 44 && i < 52 ? 0 : 50)); expect(bandsOf(two)).toHaveLength(2); expect(bandsOf(two)[0][1]).toBeCloseTo(0.5, 1); expect(bandsOf(two.map(() => 50))).toEqual([[0, 1]]);
  });
  it("อยู่กลางแนวนอน ไม่ล้นผืน · มีรูปแนวตั้ง = ขึ้นบน", () => {
    const a = { width: 800, height: 400 }, r = moveRect("4x5", a, { pct: 100, y: 0, photo: false }), p = moveRect("4x5", a, { pct: 100, y: 0, photo: true });
    expect(r.x + r.w / 2).toBeCloseTo(540); expect(r.w).toBeLessThanOrEqual(864.01); expect(p.y).toBeLessThan(r.y); expect(moveRect("1x1", { width: 300, height: 900 }, { pct: 100, y: 0, photo: true }).h).toBeLessThanOrEqual(670);
  });
});

describe("หลายขนาดและอัลบั้ม", () => {
  const k = (...a: string[]) => a.map((key) => ({ key }));
  it("ติ๊กให้ก่อน 3 ขนาด: แนวตั้ง 1 · 1:1 · 16:9", () => {
    expect(startSizes(k("3x4", "1x1", "9x16", "16x9", "3x2"))).toEqual(["3x4", "1x1", "16x9"]); expect(startSizes(k("3x4", "4x5", "1x1"))).toEqual(["4x5", "1x1"]); expect(startSizes(k("9x16"))).toEqual(["9x16"]);
  });
  it("อัลบั้มใส่เฉพาะแผ่นแรกที่มีหัวเรื่อง", () => {
    const tx = (id: string) => [{ id }] as never, types = [{ key: "cover", texts: tx("[ข้อความ] หัวเรื่องปก {สีหลัก}") }, { key: "pair", texts: tx("[ข้อความ] แบรนด์ (ทุกแผ่น)") }], pages = [{ uid: "a", page: "pair" }, { uid: "b", page: "cover" }, { uid: "c", page: "cover" }];
    expect(headPage(pages, types)).toBe("b"); expect(headPage(pages.slice(0, 1), types)).toBeNull(); expect(canPutLettering({ texts: [], pages: types as never }, pages)).toBe(true); expect(canPutLettering({ texts: [], pages: undefined } as never, null)).toBe(false);
  });
});
