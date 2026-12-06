import { describe, it, expect } from "vitest";
import {
  nextAlbumName, splitPastedCaptions, matchPreset, normalizeCaptionRules, resolveCaptionRules,
  memoryAppliesTo, stripPlatformTag, DEFAULT_ALBUM_PRESETS,
} from "../caption-platform-rules";
import { sheetColumns } from "../contact-sheet";
import { captionLimitCheck } from "../caption-template";

describe("nextAlbumName", () => {
  it("ไม่มีอัลบั้มเดิม = -1", () => expect(nextAlbumName("MGN406", [])).toBe("MGN406-1"));
  it("นับจากเลขสูงสุด (รวมที่ลบไปแล้ว) ไม่ใช่จำนวน", () => {
    expect(nextAlbumName("MGN406", ["MGN406-1", "MGN406-3 ลุคใหม่", "MGN4060-9", "other"])).toBe("MGN406-4");
  });
  it("ไม่สนตัวพิมพ์ · ว่าง = ว่าง", () => {
    expect(nextAlbumName("mgn406", ["MGN406-2"])).toBe("mgn406-3");
    expect(nextAlbumName("  ", ["x-1"])).toBe("");
  });
});

describe("splitPastedCaptions", () => {
  const plats = [{ code: "instagram", label: "Instagram" }, { code: "x", label: "X" }, { code: "line_shopping", label: "LINE Shopping" }];
  it("แยกตามหัวข้อ + ดึงแฮชแท็กบรรทัดท้าย", () => {
    const r = splitPastedCaptions("## Instagram\nสวยมาก\nใส่ทุกวัน\n#bag #new\n\n## Twitter\nสั้น ๆ", plats);
    expect(r.instagram.caption).toContain("ใส่ทุกวัน");
    expect(r.instagram.hashtags).toContain("#bag");
    expect(r.x.caption).toBe("สั้น ๆ");
  });
  it("ไม่มีหัวข้อ = ไม่เดา", () => expect(Object.keys(splitPastedCaptions("ข้อความเฉย ๆ", plats))).toHaveLength(0));
});

describe("matchPreset", () => {
  it("ตรงชุด ไม่สนลำดับ", () => {
    const p = DEFAULT_ALBUM_PRESETS[0];
    expect(matchPreset(DEFAULT_ALBUM_PRESETS, [...p.platforms].reverse())?.id).toBe(p.id);
  });
  it("ว่าง/ไม่ตรง = null", () => {
    expect(matchPreset(DEFAULT_ALBUM_PRESETS, [])).toBeNull();
    expect(matchPreset(DEFAULT_ALBUM_PRESETS, ["x"])).toBeNull();
  });
});

describe("caption rules", () => {
  it("normalize ทิ้งค่าที่ไม่ใช่กฎ + แปลงตัวเลข", () => {
    const o = normalizeCaptionRules({ x: { chars: "200", hashtags: -1 }, lazada: { chars: 10 }, junk: 1 });
    expect(o.junk).toBeUndefined();
    expect(resolveCaptionRules(o).x.chars).toBe(200);
  });
  it("กฎที่ตั้งเองชนะค่าเริ่มต้นตอนเช็กความยาว", () => {
    expect(captionLimitCheck("x", "a".repeat(250), { ...resolveCaptionRules({}).x, chars: 200 })?.over).toBe(50);
  });
  it("แท็กช่องทางในความจำ AI", () => {
    expect(memoryAppliesTo("[Instagram] ใช้อีโมจิน้อย", "Instagram")).toBe(true);
    expect(memoryAppliesTo("[X] สั้น", "Instagram")).toBe(false);
    expect(memoryAppliesTo("ใช้ภาษาเป็นกันเอง", "Instagram")).toBe(true);
    expect(stripPlatformTag("[X] สั้น")).toBe("สั้น");
  });
});

describe("sheetColumns", () => {
  it("ไม่เกิน 6 คอลัมน์", () => {
    expect(sheetColumns(1)).toBe(1);
    expect(sheetColumns(4)).toBeLessThanOrEqual(4);
    expect(sheetColumns(40)).toBe(6);
  });
});
