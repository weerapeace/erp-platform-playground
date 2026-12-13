import { describe, it, expect } from "vitest";
import { ZONE_2, ZONE_DARK, ZONE_KEEP, ZONE_MAIN, ZONE_SKIN, autoZones, clampDark, darkerHex, decodeZones, encodeZones, hasZone, tintZones } from "@/lib/avatar-zones";

/** รูปทดสอบ: จุดละสี [r,g,b,a] */
const img = (px: number[][]) => Uint8ClampedArray.from(px.flat());

describe("avatar-zones", () => {
  it("เข้ารหัส/ถอดรหัสแผนที่โซนกลับได้ตรง · ทนสีเพี้ยนเล็กน้อย", () => {
    const z = Uint8Array.from([0, 1, 2, 3, 4, 1]);
    const rgba = encodeZones(z);
    expect(rgba[3]).toBe(255);
    expect([...decodeZones(rgba)]).toEqual([...z]);
    rgba[4] = 53; rgba[8] = 97;   // บีบอัดเพี้ยน
    expect([...decodeZones(rgba)]).toEqual([...z]);
    expect(hasZone(z, ZONE_2)).toBe(true);
    expect(hasZone(Uint8Array.from([0, 1]), ZONE_2)).toBe(false);
  });
  it("แบ่งโซนอัตโนมัติ: เทากลาง = สีหลัก · ขาวจัด/สีจัด/เส้นขอบ/โปร่ง = คงเดิม", () => {
    const d = img([[160, 160, 160, 255], [250, 250, 250, 255], [220, 30, 30, 255], [40, 30, 30, 255], [160, 160, 160, 0]]);
    expect([...autoZones(d, "cloth", 5)]).toEqual([ZONE_MAIN, ZONE_KEEP, ZONE_KEEP, ZONE_KEEP, ZONE_KEEP]);
    // ผม: ทุกจุดที่ไม่ใช่เส้นขอบ = สีหลัก
    expect([...autoZones(d, "hair", 5)]).toEqual([ZONE_MAIN, ZONE_MAIN, ZONE_MAIN, ZONE_KEEP, ZONE_KEEP]);
  });
  it("ระบายตามโซน: คงเดิมไม่เปลี่ยน · หลัก/เข้ม/ผิว/สีที่ 2 ได้สีต่างกัน · เข้มมืดกว่าหลัก", () => {
    const g = [180, 180, 180, 255];
    const d = img([g, g, g, g, g]);
    const z = Uint8Array.from([ZONE_KEEP, ZONE_MAIN, ZONE_DARK, ZONE_SKIN, ZONE_2]);
    tintZones(d, z, { main: "#3b6ea8", dark: 0.5, skin: "#fbe0cf", c2: "#c94f5a" });
    const at = (k: number) => [d[k * 4], d[k * 4 + 1], d[k * 4 + 2]];
    const lum = (c: number[]) => c[0] + c[1] + c[2];
    expect(at(0)).toEqual([180, 180, 180]);
    expect(at(1)[2]).toBeGreaterThan(at(1)[0]);          // น้ำเงิน
    expect(lum(at(2))).toBeLessThan(lum(at(1)));          // เข้มกว่า
    expect(at(3)[0]).toBeGreaterThan(at(3)[2]);          // โทนผิว
    expect(at(4)[0]).toBeGreaterThan(at(4)[2]);          // แดง
    expect(d[19]).toBe(255);                              // alpha คงเดิม
  });
  it("ไม่มีสีหลัก (หมวกสีเดิม) = โซนหลักคงรูปเดิม · ความเข้มอยู่ในช่วง", () => {
    const d = img([[180, 180, 180, 255]]);
    tintZones(d, Uint8Array.from([ZONE_MAIN]), { main: "", skin: "#fbe0cf" });
    expect([d[0], d[1], d[2]]).toEqual([180, 180, 180]);
    expect(darkerHex("#ffffff", 0.5)).toBe("#808080");
    expect(clampDark(2)).toBe(0.95); expect(clampDark("x")).toBe(0.65); expect(clampDark(0.1)).toBe(0.3);
  });
});

import { ZONE_3, normalizeZoneInfo } from "@/lib/avatar-zones";
import { AVATAR_DEFAULT, applyZoneDefaults, normalizeAvatar, type AvatarExtraPart } from "@/lib/avatar-parts";
describe("colour 3 + zone info", () => {
  it("encodes and decodes zone 3, old maps stay the same", () => {
    const z = new Uint8Array([0, 1, 4, ZONE_3]);
    expect([...decodeZones(encodeZones(z))]).toEqual([0, 1, 4, 5]);
    expect(encodeZones(z)[12]).toBe(250);
  });
  it("tintZones paints zone 3 with c3", () => {
    const d = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255]);
    tintZones(d, new Uint8Array([4, 5]), { main: "#ff0000", skin: "#fbe0cf", c2: "#00ff00", c3: "#0000ff" });
    expect(d[1]).toBeGreaterThan(d[0]); expect(d[6]).toBeGreaterThan(d[4]);
  });
  it("normalizeZoneInfo cleans colours and names", () => {
    expect(normalizeZoneInfo(null)).toBeUndefined();
    expect(normalizeZoneInfo({ colors: { main: "#FFFFFF", c2: "red", x: "#000000" } })).toEqual({ colors: { main: "#ffffff" } });
    expect(normalizeZoneInfo({ names: { c3: { th: " สีโบว์ ", en: "" } } })).toEqual({ names: { c3: { th: "สีโบว์", en: "สีโบว์" } } });
    expect(normalizeZoneInfo({ names: { main: { th: "", en: "" } } })).toBeUndefined();
  });
  it("normalizeAvatar keeps old configs working (colour 3 defaults)", () => {
    const c = normalizeAvatar({ g: "f", hair: "braid" });
    expect(c.hc3).toBe(AVATAR_DEFAULT.hc3); expect(c.oc3).toBe(AVATAR_DEFAULT.oc3); expect(c.tc3).toBe(AVATAR_DEFAULT.tc3);
    expect(normalizeAvatar({ oc3: "#123456" }).oc3).toBe("#123456");
  });
  it("applyZoneDefaults sets the part's default colours", () => {
    const ex: AvatarExtraPart[] = [{ id: "u-x", cat: "outfit", g: null, th: "", en: "", src: "x.png", zi: { colors: { main: "#ffffff", c2: "#00aa00", c3: "#cc0000" } } }];
    const c = applyZoneDefaults(normalizeAvatar({}, ex), "outfit", "u-x", ex);
    expect([c.oc, c.oc2, c.oc3]).toEqual(["#ffffff", "#00aa00", "#cc0000"]);
    const only = applyZoneDefaults({ ...c, oc2: "#111111" }, "outfit", "u-x", ex, "c2");
    expect(only.oc2).toBe("#00aa00");
  });
});

import { KEY_COLORS, autoZonesFor, finishedZones, keyUnmatched, keyZones } from "@/lib/avatar-zones";
import { hexToRgb } from "@/lib/avatar-tint";
describe("colour modes (key / finished)", () => {
  const px = (hex: string, k = 1) => [...hexToRgb(hex).map((v) => Math.round(v * k)), 255];
  it("keyZones maps key colours with tolerance, outline stays keep", () => {
    const d = img([px(KEY_COLORS.main), px(KEY_COLORS.c2, 0.8), px(KEY_COLORS.c3, 0.9), px(KEY_COLORS.skin), px("#3a2a24"), px("#2fc0ee"), px("#d24ae8"), px("#e0e0e0")]);
    expect([...keyZones(d)]).toEqual([1, 4, 5, 3, 0, 4, 5, 1]);
  });
  it("keyUnmatched flags colours that fit no key", () => {
    const d = img([px("#33aa33"), px(KEY_COLORS.c2), px("#3a2a24"), [0, 0, 0, 0]]);
    const z = keyZones(d);
    expect([...keyUnmatched(d, z)]).toEqual([1, 0, 0, 0]);
  });
  it("finishedZones finds only skin", () => {
    const d = img([px(KEY_COLORS.skin), px("#f3d0b4"), px("#c0392b"), px("#3f5a86"), px("#ffffff")]);
    expect([...finishedZones(d)]).toEqual([3, 3, 0, 0, 0]);
    expect([...autoZonesFor(d, "cloth", "finished")]).toEqual([3, 3, 0, 0, 0]);
  });
  it("keyed tint keeps shading (darker key stays darker)", () => {
    const d = img([px(KEY_COLORS.c2), px(KEY_COLORS.c2, 0.6), px(KEY_COLORS.main)]);
    tintZones(d, new Uint8Array([4, 4, 1]), { main: "#ff0000", skin: "#fbe0cf", c2: "#00aa00", keyed: true });
    expect(d[1]).toBeGreaterThan(d[5]); expect(d[0]).toBeLessThan(40); expect(d[1]).toBeGreaterThan(d[2]);
    expect(d[8]).toBeGreaterThan(200); expect(d[9]).toBeLessThan(40);
  });
});
