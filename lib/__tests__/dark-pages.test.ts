import { describe, expect, it } from "vitest";
import { DARK_PAGES, DIM_DEFAULT, darkPageFor, oceanFill, pandoraState } from "../dark-pages";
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
    expect(pandoraState(qc, { on: true }, { ...desk, mobile: true })).toMatchObject({ media: "poster", glow: false });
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
});
