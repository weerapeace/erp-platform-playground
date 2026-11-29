import { describe, it, expect } from "vitest";
import {
  canPlace, cleanSectionConfig, defaultSectionConfig, firstFreeSpot, frameSectionKind, slotInFrame, templateFrames, templatesFor, BENTO_CELL,
  type SectionBlock,
} from "@/lib/board-section-templates";

const b = (id: string, x: number, y: number, w: number, h: number): SectionBlock => ({ id, name: id, x, y, w, h, kind: "none" });

describe("เทมเพลตโซนกระดาน", () => {
  it("ยังไม่เคยตั้ง = ชุดตั้งต้น (บรีฟ + แคมเปญ)", () => {
    const c = cleanSectionConfig(null);
    expect(c.templates.map((t) => t.id)).toEqual(["tpl_brief", "tpl_campaign"]);
    expect(templatesFor(c, "brief")).toHaveLength(1);
  });
  it("ทำความสะอาดค่าที่ล้นตาราง/ชื่อว่าง", () => {
    const c = cleanSectionConfig({ templates: [{ name: " A ", boards: ["x"], blocks: [{ name: "", x: 0 }, { name: "Z", x: 9, y: -2, w: 9, h: 9, kind: "bad" }] }] });
    expect(c.templates[0].name).toBe("A");
    expect(c.templates[0].boards).toEqual(["brief", "campaign"]);
    expect(c.templates[0].blocks).toHaveLength(1);
    expect(c.templates[0].blocks[0]).toMatchObject({ x: 0, y: 0, w: 4, h: 4, kind: "none" });
  });
  it("ห้ามวางทับกัน / ล้นขอบ", () => {
    const bl = [b("a", 0, 0, 2, 2), b("c", 2, 0, 2, 1)];
    expect(canPlace(bl, "c", { x: 1, y: 0, w: 2, h: 1 })).toBe(false);
    expect(canPlace(bl, "c", { x: 2, y: 1, w: 2, h: 1 })).toBe(true);
    expect(canPlace(bl, "c", { x: 3, y: 0, w: 2, h: 1 })).toBe(false);
    expect(firstFreeSpot(bl, 2, 1)).toEqual({ x: 2, y: 1 });
  });
  it("แปลงเป็นกรอบบนกระดาน (ขนาดตามช่อง + เก็บชนิดโซน)", () => {
    const tpl = defaultSectionConfig().templates[1];
    const fr = templateFrames(tpl);
    expect(fr).toHaveLength(tpl.blocks.length);
    expect(fr[0]).toMatchObject({ type: "frame", x: 0, y: 0, width: BENTO_CELL.w * 2 + BENTO_CELL.gap });
    expect((fr[4].customData as Record<string, unknown>).sectionKind).toBe("task");
  });
  it("ชนิดโซน: customData ก่อน · ไม่มีก็เดาจากชื่อ", () => {
    const cfg = defaultSectionConfig();
    expect(frameSectionKind({ customData: { sectionKind: "content" } }, cfg)).toBe("content");
    expect(frameSectionKind({ name: "งาน (Tasks)" }, cfg)).toBe("task");
    expect(frameSectionKind({ name: "อื่น ๆ" }, cfg)).toBe("none");
  });
  it("ตำแหน่งการ์ดในกรอบ ขึ้นแถวใหม่เมื่อเต็ม", () => {
    const f = { x: 100, y: 100, width: 600 };
    expect(slotInFrame(f, 0)).toEqual({ x: 124, y: 148 });
    expect(slotInFrame(f, 2).y).toBe(148 + 216);
  });
});

describe("โซนสำเร็จรูป (แก้ได้ในป๊อป)", () => {
  it("ยังไม่เคยตั้ง = ชื่อเดิมของกระดานแคมเปญ", () => {
    expect(cleanSectionConfig(null).presets.campaign).toContain("สินค้าใน Campaign");
  });
  it("เก็บค่าที่แก้ + ตัดซ้ำ/ว่าง · ลบหมด = ว่างได้", () => {
    const c = cleanSectionConfig({ templates: [], presets: { campaign: [" A ", "A", "", 5], brief: [] } });
    expect(c.presets.campaign).toEqual(["A"]);
    expect(c.presets.brief).toEqual([]);
  });
});

import { cleanZoneValue, fashionPreProductionTemplate, frameZoneConfig, zonePickOptions, zoneValueText, DEFAULT_TONES, ZONE_SHOTS_MAX } from "@/lib/board-section-templates";
describe("โซน pre-production แฟชั่น (2026-11-29)", () => {
  it("เก็บชนิดใหม่ + ตั้งค่าย่อย · ค่าเพี้ยนทิ้ง", () => {
    const c = cleanSectionConfig({ templates: [{ name: "x", boards: ["brief"], blocks: [
      { name: "Mood", x: 0, y: 0, w: 1, h: 1, kind: "pick", pick: { mode: "chips", options: [" A ", "A", "", "B"] } },
      { name: "Tone", x: 1, y: 0, w: 1, h: 1, kind: "pick", pick: { mode: "tone", options: ["#ABCDEF", "red", "#abcdef"] } },
      { name: "Tone2", x: 2, y: 0, w: 1, h: 1, kind: "pick", pick: { mode: "tone" } },
      { name: "Look", x: 3, y: 0, w: 1, h: 1, kind: "product", accept: ["parent", "bad"] },
      { name: "Shots", x: 0, y: 1, w: 2, h: 1, kind: "shots", pick: { mode: "chips", options: ["x"] } },
    ] }] });
    const [mood, tone, tone2, look, shots] = c.templates[0].blocks;
    expect(mood.pick).toEqual({ mode: "chips", options: ["A", "B"] });
    expect(tone.pick).toEqual({ mode: "tone", options: ["#abcdef"] });
    expect(tone2.pick!.options).toEqual(DEFAULT_TONES);
    expect(look.accept).toEqual(["parent"]);
    expect(shots.pick).toBeUndefined();
  });
  it("เทมเพลตสำเร็จรูป 10 โซน ไม่ทับกัน ผ่านตัวล้างข้อมูลครบ", () => {
    const tpl = fashionPreProductionTemplate("f1");
    expect(tpl.blocks).toHaveLength(10);
    for (const b of tpl.blocks) expect(canPlace(tpl.blocks, b.id, b)).toBe(true);
    const back = cleanSectionConfig({ templates: [tpl] }).templates[0];
    expect(back.blocks.map((b) => b.kind)).toEqual(tpl.blocks.map((b) => b.kind));
    expect(templateFrames(tpl)[1].customData).toMatchObject({ sectionKind: "pick", sectionPick: { mode: "chips" } });
  });
  it("ค่าในโซน: ช็อตลิงก์ผิด/id ซ้ำทิ้ง · จบก่อนเริ่ม = ไม่มีจบ · โทนสูงสุด 8", () => {
    const v = cleanZoneValue({ chosen: ["A", "A"], tones: Array.from({ length: 12 }, (_, i) => `#00000${i % 10}`), shots: [
      { id: "s1", url: "https://youtu.be/abc", title: "Wide", start: 12, end: 5, done: true },
      { id: "s1", url: "https://youtu.be/x", title: "dup" },
      { id: "s2", url: "javascript:alert(1)", title: "bad" },
    ] });
    expect(v.chosen).toEqual(["A"]);
    expect(v.tones!.length).toBe(8);
    expect(v.shots).toEqual([{ id: "s1", url: "https://youtu.be/abc", title: "Wide", start: 12, end: null, done: true }]);
    expect(ZONE_SHOTS_MAX).toBe(60);
  });
  it("ตัวเลือกบนกระดาน = ตั้งต้น − ที่ลบ + ที่เพิ่ม · ข้อความสรุปในกรอบ", () => {
    const pick = { mode: "chips" as const, options: ["A", "B"] };
    expect(zonePickOptions(pick, { hidden: ["A"], extra: ["C"] })).toEqual(["B", "C"]);
    expect(zoneValueText("pick", pick, { chosen: ["B"], text: "ลมแรง" })).toBe("● B\nลมแรง");
    expect(zoneValueText("shots", null, { shots: [{ id: "a", url: "https://x.co", title: "Wide", start: 12, end: 18, done: true }, { id: "b", url: "https://x.co", title: "Close", start: null, end: null }] }))
      .toBe("☑ 1. Wide (0:12–0:18)\n☐ 2. Close");
  });
  it("กรอบบนกระดาน: อ่านจาก customData ก่อน · กรอบเก่าเดาจากชื่อในเทมเพลต", () => {
    const cfg = cleanSectionConfig({ templates: [fashionPreProductionTemplate("f1")] });
    expect(frameZoneConfig({ name: "Mood & Tone" }, cfg)).toMatchObject({ kind: "pick", pick: { mode: "chips" } });
    expect(frameZoneConfig({ name: "อะไรก็ได้", customData: { sectionKind: "product", sectionAccept: ["sku"] } }, cfg)).toMatchObject({ kind: "product", accept: ["sku"] });
    expect(frameZoneConfig({ name: "Shot list" }, cfg).kind).toBe("shots");
  });
});
