import { describe, expect, it } from "vitest";
import { TEMPLATE_CODE, cleanTemplateCodes, withTemplate, INK_DARK, INK_LIGHT, sceneInk, NO_TONE, appliedFrom, applyTone, cleanTheme, colorRole, colorsFromPalette, fontRole, googleCss, mergeTheme, newTheme, sortFestivals, themeWhen, toneCurves, toneFromPixels, type StudioTheme, type ThemeInput } from "@/lib/studio-themes";

const mk = (p: Partial<ThemeInput> & { id?: string }): StudioTheme => ({ ...newTheme("brand"), template_codes: [], name: "x", id: "a", created_at: "", updated_at: "", deleted_at: null, ...p });

describe("ตรวจธีม", () => {
  it("ธีมครบผ่าน ค่าเกินถูกบีบ", () => {
    const r = cleanTheme({ ...newTheme("brand"), name: " Louis ", spacing: 999, tone: { bright: 80, fade: -5, sat: "x" } });
    expect(r.ok && [r.theme.name, r.theme.spacing, r.theme.tone.bright, r.theme.tone.fade, r.theme.tone.sat]).toEqual(["Louis", 30, 50, 0, 0]);
  });
  it("ไม่มีชื่อ / สีผิด / ฟอนต์อันตราย / วันครึ่งเดียว ไม่ผ่าน", () => {
    const b = { ...newTheme("festival"), name: "x" };
    expect(cleanTheme({ ...b, name: "" }).ok).toBe(false);
    expect(cleanTheme({ ...b, colors: { main: "red" } }).ok).toBe(false);
    expect(cleanTheme({ ...b, font_head: { family: 'a";}' } }).ok).toBe(false);
    expect(cleanTheme({ ...b, date_from: "2027-02-01" }).ok).toBe(false);
    expect(cleanTheme({ ...b, date_from: "2027-02-31", date_to: "2027-03-01" }).ok).toBe(false);
    expect(cleanTheme({ ...b, date_from: "2027-02-02", date_to: "2027-02-01" }).ok).toBe(false);
  });
});

describe("ช่วงวัน", () => {
  const f = (a: string, b: string, yearly = true) => ({ kind: "festival" as const, date_from: a, date_to: b, yearly });
  it("วนทุกปี รวมคร่อมปีใหม่", () => {
    expect(themeWhen(f("2027-02-01", "2027-02-14"), "2029-02-14").when).toBe("now");
    expect(themeWhen(f("2027-02-01", "2027-02-14"), "2027-02-15").from).toBe("2028-02-01");
    expect(themeWhen(f("2026-12-26", "2027-01-05"), "2028-01-03").when).toBe("now");
    expect(themeWhen(f("2026-12-26", "2027-01-05"), "2028-12-27").when).toBe("now");
    expect(themeWhen(f("2027-12-01", "2027-12-25"), "2027-01-01").left).toBe(334);
  });
  it("ไม่วน พ้นแล้ว = over", () => expect(themeWhen(f("2027-01-23", "2027-02-07", false), "2027-02-08").when).toBe("over"));
  it("กำลังมาถึงขึ้นก่อน", () => {
    const l = [mk({ name: "xmas", ...f("2027-12-01", "2027-12-25") }), mk({ name: "val", ...f("2027-02-01", "2027-02-14") }), mk({ name: "cny", ...f("2027-01-23", "2027-02-07", false) })];
    expect(sortFestivals(l, "2027-02-02").map((x) => x.name)).toEqual(["cny", "val", "xmas"]);
  });
});

describe("รวมธีม", () => {
  const b = mk({ id: "b", name: "Louis", spacing: 7, font_head: { family: "Anton", weight: 400, font_id: null } }), f = mk({ id: "f", kind: "festival", name: "ตรุษจีน", colors: { main: "#c8102e", second: "#111111", mid: "#ffe08a" } });
  it("สีเทศกาล + ฟอนต์แบรนด์", () => { const m = mergeTheme(b, f)!; expect([m.colors.main, m.head.family, m.spacing, m.name]).toEqual(["#c8102e", "Anton", 7, "ตรุษจีน · Louis"]); });
  it("ปิดฟอนต์แบรนด์ = ใช้ของเทศกาล", () => expect(mergeTheme(b, { ...f, font_from_brand: false })!.head.family).toBe("Libre Caslon Display"));
  it("ไม่เลือก = null · อ่านกลับจากงานได้", () => { expect(mergeTheme(null, null)).toBeNull(); expect(appliedFrom(JSON.parse(JSON.stringify(mergeTheme(b, f))))?.head.family).toBe("Anton"); expect(appliedFrom({})).toBeNull(); });
});

describe("ช่องไหนใช้อะไร", () => {
  it("ฟอนต์และสีตามชื่อชั้น", () => {
    expect([fontRole("[ข้อความ] หัวเรื่องบน {สีหลัก}", "Libre Caslon Display"), fontRole("[ข้อความ] คำกลาง", "Yellowtail"), fontRole("[ข้อความ] เมนู 1", "Josefin Sans"), fontRole("[ข้อความ] อักษรจีน {ตัดพื้น}", "Noto Serif SC")]).toEqual(["head", "script", null, null]);
    expect(["#b3121b", "#1f6b55", "#7e0c12", "#ebd9be", "#efb4b4"].map(sceneInk)).toEqual([INK_LIGHT, INK_LIGHT, INK_LIGHT, INK_DARK, INK_DARK]);
    expect([colorRole("[ข้อความ] หัวเรื่องบน {สีหลัก}"), colorRole("[ข้อความ] วันที่ {สีหลัก}"), colorRole("[ข้อความ] คำกลาง"), colorRole("[ข้อความ] เมนู 1"), colorRole("แถบ {สีหลัก}")]).toEqual(["main", "second", "mid", null, "main"]);
  });
  it("ลิงก์ Google ไม่รวมฟอนต์ของทีม", () => { expect(googleCss([{ family: "Playfair Display", weight: 700, font_id: null }])).toContain("Playfair+Display:wght@700"); expect(googleCss([{ family: "x", weight: 400, font_id: "1" }])).toBeNull(); });
});

describe("โทนแสง", () => {
  it("ค่าศูนย์ = ไม่เปลี่ยน", () => { expect(toneCurves(NO_TONE).r.every(([x, y]) => x === y)).toBe(true); });
  it("เส้นโค้งไม่ย้อนลงแม้ปรับสุด", () => {
    for (const bright of [-50, 50]) for (const contrast of [-50, 50]) for (const fade of [0, 50]) for (const temp of [-50, 50]) for (const c of Object.values(toneCurves({ bright, contrast, fade, sat: 0, temp }))) for (let i = 1; i < c.length; i++) expect(c[i][1]).toBeGreaterThanOrEqual(c[i - 1][1]);
  });
  it("อุ่น = แดงขึ้นน้ำเงินลง · ลดสดสี = เทาลง", () => {
    const a = new Uint8ClampedArray([128, 128, 128, 255]); applyTone(a, { ...NO_TONE, temp: 50 }); expect(a[0]).toBeGreaterThan(a[2]);
    const b = new Uint8ClampedArray([200, 50, 50, 255]); applyTone(b, { ...NO_TONE, sat: -50 }); expect(b[0] - b[1]).toBeLessThan(20);
  });
  it("อ่านโทนจากรูป: รูปส้มสว่าง = อุ่น สว่าง", () => { const t = toneFromPixels(Array.from({ length: 400 }, () => [240, 215, 185, 255]).flat()); expect(t.temp).toBeGreaterThan(0); expect(t.bright).toBeGreaterThan(0); expect(toneFromPixels([])).toEqual(NO_TONE); });
  it("เลือกสีจากชุดสี", () => expect(colorsFromPalette(["#fafafa", "#c8102e", "#101010"])).toEqual({ main: "#c8102e", second: "#101010", mid: "#fafafa" }));
});

describe("เทมเพลตในเทศกาล", () => {
  it("ใส่ซ้ำไม่เพิ่ม เอาออกไม่กระทบตัวอื่น", () => {
    expect(withTemplate(["a"], "a", true)).toEqual(["a"]);
    expect(withTemplate(["a"], "motion:load_reveal", true)).toEqual(["a", "motion:load_reveal"]);
    expect(withTemplate(["a", "b"], "a", false)).toEqual(["b"]);
  });
  it("รับเฉพาะรหัสที่ปลอดภัย (เอาไปต่อเป็นเงื่อนไขฐานข้อมูล)", () => {
    for (const x of ["gem-wild", "motion:load_reveal", "11_11"]) expect(TEMPLATE_CODE.test(x)).toBe(true);
    for (const x of ["", "a,b", "a}", 'a"', "a b", "ก"]) expect(TEMPLATE_CODE.test(x)).toBe(false);
    expect(cleanTemplateCodes(["a", "a", 3, "x,y"])).toEqual(["a"]);
    expect(cleanTemplateCodes(null)).toEqual([]);
  });
});
