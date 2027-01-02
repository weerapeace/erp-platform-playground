import { describe, expect, it } from "vitest";
import { DARK_PAGES, DIM_DEFAULT, darkPageFor, graphiteState, oceanFill, pandoraState } from "../dark-pages";
import { sectionForPath, effectiveSection, EMPTY_LOOK, EMPTY_TEAM, setSectionField } from "../my-look";

const qc = DARK_PAGES[0];
const desk = { mobile: false, motionOff: false, saveData: false };

describe("dark-pages", () => {
  it("รองรับเฉพาะหน้าที่ลงทะเบียน (รวมหน้าย่อย)", () => {
    expect(darkPageFor("/master/qc-warehouse")?.path).toBe("/master/qc-warehouse");
    expect(darkPageFor("/master/qc-warehouse/x")).not.toBeNull();
    expect(darkPageFor("/master/qc-warehouse-old")).toBeNull();
    expect(darkPageFor("/")).toBeNull();
    expect(darkPageFor(null)).toBeNull();
  });

  it("ค่าเริ่ม = ปิด · ความมืดค่าเริ่ม", () => {
    const s = pandoraState(qc, {}, desk);
    expect(s.on).toBe(false);
    expect(s.media).toBe("poster");
    expect(s.veil).toBe(DIM_DEFAULT / 100);
  });

  it("เปิดบน PC = วิดีโอ + แสงเรือง · หน้าที่ไม่รองรับ = ปิดเสมอ", () => {
    expect(pandoraState(qc, { on: true }, desk)).toMatchObject({ on: true, media: "video", glow: true });
    expect(pandoraState(null, { on: true }, desk).on).toBe(false);
  });

  it("มือถือ / ปิดแอนิเมชัน / ประหยัดเน็ต → ภาพนิ่ง", () => {
    expect(pandoraState(qc, { on: true }, { ...desk, mobile: true })).toMatchObject({ media: "jungle", glow: false });
    expect(pandoraState(qc, { on: true }, { ...desk, motionOff: true })).toMatchObject({ media: "poster", glow: false });
    expect(pandoraState(qc, { on: true }, { ...desk, saveData: true })).toMatchObject({ media: "poster", glow: true });
  });

  it("ความมืดถูกจำกัด 0–80% · ปิดแสงเรืองได้", () => {
    expect(pandoraState(qc, { on: true, dim: 200 }, desk).veil).toBe(0.8);
    expect(pandoraState(qc, { on: true, dim: -5 }, desk).veil).toBe(0);
    expect(pandoraState(qc, { on: true, glow: false }, desk).glow).toBe(false);
  });

  it("แผ่นใต้ชั้นวาง: เรืองฟ้าตามความเต็ม · เกือบเต็ม = แดง", () => {
    expect(oceanFill(1, 10).color).toBe("#22d3ee");
    expect(oceanFill(8, 10).opacity).toBeGreaterThan(oceanFill(1, 10).opacity);
    expect(oceanFill(9, 10).color).toBe("#f87171");
    expect(oceanFill(3, null).opacity).toBe(0.2);
  });

  it("หน้าตาของฉัน: ส่วน pandora โผล่ที่หน้า QC + บันทึก/อ่านค่าได้", () => {
    expect(sectionForPath("/master/qc-warehouse")?.id).toBe("pandora");
    const me = setSectionField(setSectionField(EMPTY_LOOK, "pandora", "on", true), "pandora", "dim", 50);
    const v = effectiveSection("pandora", me, EMPTY_TEAM);
    expect(v).toMatchObject({ on: true, dim: 50, glow: true });
  });
it("ฉากพื้นหลัง: อัตโนมัติ = PC วิดีโอ มือถือภาพป่า · เลือกเองได้", () => {
    const phone = { ...desk, mobile: true };
    expect(pandoraState(qc, { on: true }, desk).media).toBe("video");
    expect(pandoraState(qc, { on: true }, phone).media).toBe("jungle");
    expect(pandoraState(qc, { on: true, scene: "jungle" }, desk).media).toBe("jungle");
    expect(pandoraState(qc, { on: true, scene: "ocean" }, phone).media).toBe("poster");
    expect(pandoraState(qc, { on: true, scene: "ocean" }, { ...desk, motionOff: true }).media).toBe("poster");
    expect(pandoraState(qc, { on: true, scene: "แปลก" }, desk).media).toBe("video");
  });

  it("หิ่งห้อย/กรอบเรือง: ค่าเริ่มเปิด · หิ่งห้อยปิดเองบนมือถือ/ปิดแอนิเมชัน · ปิดโหมด = ปิดหมด", () => {
    expect(pandoraState(qc, { on: true }, desk)).toMatchObject({ fireflies: true, hover: true });
    expect(pandoraState(qc, { on: true }, { ...desk, mobile: true })).toMatchObject({ fireflies: false, hover: true });
    expect(pandoraState(qc, { on: true }, { ...desk, motionOff: true }).fireflies).toBe(false);
    expect(pandoraState(qc, { on: true, hover: false, fireflies: false }, desk)).toMatchObject({ fireflies: false, hover: false });
    expect(pandoraState(qc, { on: false }, desk)).toMatchObject({ fireflies: false, hover: false, glow: false });
  });

  it("ฉากที่เลือกถูกเก็บในหน้าตาของฉัน (ค่าแปลกไม่ถูกเก็บ)", () => {
    const me = setSectionField(EMPTY_LOOK, "pandora", "scene", "jungle");
    expect(effectiveSection("pandora", me, EMPTY_TEAM).scene).toBe("jungle");
    expect(effectiveSection("pandora", EMPTY_LOOK, EMPTY_TEAM)).toMatchObject({ scene: "auto", fireflies: true, hover: true });
  });
});

describe("โหมดมืดเทาเข้ม (Creative Studio)", () => {
  const studio = darkPageFor("/tasks/studio/themes");
  it("ใช้ได้ทุกหน้าใน Creative Studio แยกจากแพนดอร่า", () => {
    expect(studio?.look).toBe("graphite");
    expect(darkPageFor("/tasks")).toBeNull();
    expect(sectionForPath("/tasks/studio")?.id).toBe("graphite");
    expect(pandoraState(studio, { on: true }, desk)).toMatchObject({ on: false, glow: false, fireflies: false });
    expect(graphiteState(qc, { on: true }).on).toBe(false);
  });
  it("ค่าเริ่มปิด · เปิดแล้วพื้นรอบภาพเป็นเทากลาง ปิดเฉพาะเทากลางได้", () => {
    expect(graphiteState(studio, effectiveSection("graphite", EMPTY_LOOK, EMPTY_TEAM))).toEqual({ on: false, gray: false });
    const me = setSectionField(EMPTY_LOOK, "graphite", "on", true);
    expect(graphiteState(studio, effectiveSection("graphite", me, EMPTY_TEAM))).toEqual({ on: true, gray: true });
    expect(graphiteState(studio, effectiveSection("graphite", setSectionField(me, "graphite", "gray", false), EMPTY_TEAM))).toEqual({ on: true, gray: false });
  });
});
