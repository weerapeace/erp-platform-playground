// หน้าต่างส่งออกแบบใหม่: PPI ↔ px ↔ ซม. · ความคมรูปฝัง · สูตรส่งออก · DPI ในไฟล์อ่านกลับด้วยตัวอ่านของคลังรูป
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));   // asset-shared ดึง apiFetch (ต่อ Supabase) — เทสต์ใช้แค่ตัวอ่าน DPI
import { deflateSync } from "node:zlib";
import { BUILTIN_PRESETS, addPreset, checkImage, checkImages, clampPpi, estimateJpgBytes, matchPreset, parsePresets, removePreset, renamePreset } from "@/lib/vector-editor/export-plan";
import { fromUnit, outputPx, toUnit } from "@/lib/vector-editor/export-size";
import { pngWithDpi, jpgWithDpi } from "@/lib/vector-editor/image-dpi";
import { readImageDpi } from "@/components/asset-library/asset-shared";
import { crc32 } from "@/lib/zip";

describe("PPI ↔ px ↔ ซม.", () => {
  it("4.98 × 4.86 ซม. ที่ 300 PPI = 588 × 574 px", () => {
    expect(outputPx(fromUnit(4.98, "cm", 300), fromUnit(4.86, "cm", 300), 300)).toEqual({ w: 588, h: 574 });
  });
  it("เปลี่ยน PPI = ขนาดจริงคงเดิม พิกเซลเปลี่ยนตาม (แบบ Photoshop resample)", () => {
    const wMm = 49.8;
    expect(outputPx(wMm, wMm, 150).w).toBe(294);
    expect(toUnit(wMm, "cm", 150)).toBe(4.98);
    expect(toUnit(wMm, "cm", 600)).toBe(4.98);
    expect(toUnit(wMm, "px", 600)).toBe(1176);
  });
  it("PPI ถูกจำกัด 36–1200", () => { expect(clampPpi(10)).toBe(36); expect(clampPpi(5000)).toBe(1200); expect(clampPpi(299.6)).toBe(300); });
});

describe("ความคมของรูปที่ฝัง", () => {
  const goat = { id: "a", name: "รูป 463×796", pxW: 463, pxH: 796, wMm: 65.95, hMm: 113.38 };
  it("รูป 463 px วาง 66 มม. ที่ 300 PPI = ได้ ~178 PPI ต้องใช้ ~779 px → แตก", () => {
    const c = checkImage(goat, 1, 300);
    expect(c.effPpi).toBe(178);
    expect(c.needW).toBe(779);
    expect(c.level).toBe("pixelated");
  });
  it("ที่ 150 PPI รูปเดียวกัน = คม", () => { expect(checkImage(goat, 1, 150).level).toBe("sharp"); });
  it("ขยายตอนส่งออก 2 เท่า = ต้องการพิกเซลเพิ่ม 2 เท่า", () => { expect(checkImage(goat, 2, 150).needW).toBe(checkImage(goat, 1, 300).needW); });
  it("ไม่มีรูป = คม (เวกเตอร์ล้วน) · หลายรูป = ระดับตามรูปที่แย่สุด", () => {
    expect(checkImages([], 1, 600).level).toBe("sharp");
    const r = checkImages([goat, { ...goat, id: "b", pxW: 917, wMm: 65.45 }], 1, 300);
    expect(r.worst?.id).toBe("a");
    expect(r.level).toBe("pixelated");
  });
});

describe("สูตรส่งออก", () => {
  it("สูตรสำเร็จรูป 4 แบบ + จับคู่ค่าปัจจุบัน", () => {
    expect(BUILTIN_PRESETS.map((p) => p.id)).toEqual(["print", "web", "client", "laser"]);
    expect(matchPreset(BUILTIN_PRESETS, { format: "png", ppi: 150, bg: "transparent", outlineStrokes: false })).toBe("web");
    expect(matchPreset(BUILTIN_PRESETS, { format: "svg", ppi: 72, bg: "white", outlineStrokes: true })).toBe("laser");
    expect(matchPreset(BUILTIN_PRESETS, { format: "jpg", ppi: 300, bg: "white", outlineStrokes: false })).toBeNull();
  });
  it("บันทึก · เปลี่ยนชื่อ · ลบ · ชื่อซ้ำต่อท้ายเลข · อ่านค่าที่จำไว้", () => {
    let l = addPreset([], { name: "ส่งโรงพิมพ์", format: "jpg", ppi: 200, bg: "white", jpgQuality: 80 }, "x1");
    expect(l[0].name).toBe("ส่งโรงพิมพ์ 2");
    l = renamePreset(l, "x1", "  ป้ายร้าน  ");
    expect(l[0].name).toBe("ป้ายร้าน");
    expect(renamePreset(l, "x1", "   ")[0].name).toBe("ป้ายร้าน");
    expect(parsePresets(JSON.parse(JSON.stringify(l)))).toEqual([{ ...l[0], outlineStrokes: false, outlineText: true, margin: undefined }]);
    expect(parsePresets([{ id: 1 }, { id: "a", name: "x", format: "gif" }, null])).toEqual([]);
    expect(removePreset(l, "x1")).toEqual([]);
  });
});

describe("ขนาดไฟล์ JPG ตามคุณภาพ", () => {
  it("คุณภาพสูง = ไฟล์ใหญ่ขึ้น", () => {
    expect(estimateJpgBytes(588, 574, 100)).toBeGreaterThan(estimateJpgBytes(588, 574, 80));
    expect(estimateJpgBytes(588, 574, 80)).toBeGreaterThan(estimateJpgBytes(588, 574, 60));
  });
});

describe("DPI ในไฟล์ อ่านกลับด้วยตัวอ่านของคลังรูป/หน้าจัดเรียงงานพิมพ์ (round trip)", () => {
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  const chunk = (type: string, data: number[]) => { const td = [...type].map((c) => c.charCodeAt(0)).concat(data); return [...u32(data.length), ...td, ...u32(crc32(new Uint8Array(td)))]; };
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", [...u32(1), ...u32(1), 8, 6, 0, 0, 0]), ...chunk("IDAT", [...deflateSync(Buffer.from([0, 0, 0, 0, 0]))]), ...chunk("IEND", [])]);
  it.each([72, 150, 300, 600])("PNG %i PPI", async (ppi) => {
    expect(await readImageDpi(new File([pngWithDpi(png, ppi) as BlobPart], "a.png", { type: "image/png" }))).toBe(ppi);
  });
  it("PNG ไม่มี DPI = ตัวอ่านคืน null (หน้าจัดเรียงใช้ 300 แทน — สาเหตุบั๊กเดิม)", async () => {
    expect(await readImageDpi(new File([png as BlobPart], "a.png", { type: "image/png" }))).toBeNull();
  });
  it("JPG 150 PPI", async () => {
    const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
    expect(await readImageDpi(new File([jpgWithDpi(jfif, 150) as BlobPart], "a.jpg", { type: "image/jpeg" }))).toBe(150);
  });
});
