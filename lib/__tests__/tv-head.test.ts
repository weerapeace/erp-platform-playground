import { describe, it, expect } from "vitest";
import {
  DEFAULT_TV_HEAD, TV_HEAD_TOGGLES, announceAt, cleanHead, cleanTvOverride, cleanTvSettings, mergeTvSettings, overrideGroups, secondsToNext, thaiDateText,
} from "@/lib/tv-dashboard";

// หัวจอกลางของทีวี (เจ้าของเลือก 2026-12-07 รอบ 3)
describe("หัวจอกลางทีวี", () => {
  it("ค่าเดิมที่ยังไม่มี head = เปิดหัวจอกลางทุกชิ้น · ประกาศบนหัว", () => {
    expect(cleanTvSettings({}).head).toEqual(DEFAULT_TV_HEAD);
    expect(DEFAULT_TV_HEAD.on).toBe(true);
    expect(DEFAULT_TV_HEAD.announce).toBe("top");
  });

  it("ทำความสะอาด: ติ๊กปิดทีละชิ้นได้ · ค่าแปลก = ค่าเริ่มต้น", () => {
    const h = cleanHead({ logo: false, clock: false, announce: "bottom", junk: 1 });
    expect(h.logo).toBe(false);
    expect(h.clock).toBe(false);
    expect(h.date).toBe(true);
    expect(h.announce).toBe("bottom");
    expect(cleanHead({ announce: "middle" }).announce).toBe("top");
    expect(Object.keys(cleanHead(null)).sort()).toEqual(["announce", "on", ...TV_HEAD_TOGGLES.map(([k]) => k)].sort());
  });

  it("ประกาศขึ้นบนหัว เฉพาะเมื่อเปิดหัวจอกลางและเลือกบน", () => {
    expect(announceAt(DEFAULT_TV_HEAD)).toBe("top");
    expect(announceAt({ ...DEFAULT_TV_HEAD, announce: "bottom" })).toBe("bottom");
    expect(announceAt({ ...DEFAULT_TV_HEAD, on: false })).toBe("bottom");
  });

  it("นับถอยหลังจอถัดไป ปัดขึ้น ไม่ติดลบ", () => {
    expect(secondsToNext(0, 30, 0)).toBe(30);
    expect(secondsToNext(0, 30, 100)).toBe(30);
    expect(secondsToNext(0, 30, 29_100)).toBe(1);
    expect(secondsToNext(0, 30, 40_000)).toBe(0);
  });

  it("ตั้งแยกเครื่องได้ (อยู่หัวข้อ หน้าตาจอ)", () => {
    const base = cleanTvSettings(null);
    const ov = cleanTvOverride({ head: { ...DEFAULT_TV_HEAD, rotation: false } });
    expect(overrideGroups(ov)).toEqual(["look"]);
    expect(ov.look).toEqual(base.look);
    expect(mergeTvSettings(base, ov).head.rotation).toBe(false);
    // เครื่องที่เคยตั้งหน้าตาจอเองไว้ก่อนมีหัวจอกลาง → ได้หัวจอกลางค่าเริ่มต้น
    expect(mergeTvSettings(base, { look: base.look }).head).toEqual(DEFAULT_TV_HEAD);
  });

  it("วันที่ไทยตามเวลาไทย (ข้ามเที่ยงคืน UTC)", () => {
    expect(thaiDateText(new Date("2026-12-06T18:30:00Z"))).toBe("จันทร์ 7 ธ.ค. 2569");
  });
});
