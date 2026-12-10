// ส่งออก "ชิ้นที่เลือก" — บั๊กพรีวิวว่าง (Goat-Keyring .ai · 2026-12-10)
import { describe, expect, it } from "vitest";
import { buildExportSvg } from "@/lib/vector-editor/export";

const RES = (h: string) => (h.startsWith("vector-img:") ? "data:image/png;base64,AAAA" : undefined);
// เอกสารรวม 3 อาร์ตบอร์ด (เหมือนหลัง combinePages): ครอปไว้ที่อาร์ตบอร์ด 1 แต่ชิ้นที่เลือกอยู่อาร์ตบอร์ด 3
const DOC = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 226.77 226.77" width="80mm" height="80mm">
<defs><clipPath id="ab2-clip_1"><path d="M20 20H120V120H20Z"/></clipPath><symbol id="ab2-font_1" overflow="visible"><path d="M0 0H5V-8H0Z"/></symbol>
<linearGradient id="ab2-g"><stop offset="0" stop-color="#f00"/></linearGradient></defs>
<g data-layer="L1" data-vid="v1-1" transform="translate(0 0)"><path d="M10 10H50V50H10Z" fill="#000" data-vid="v1-2"/></g>
<g data-layer="L3" data-vid="v3-1" transform="translate(566.926 0)">
  <g clip-path="url(#ab2-clip_1)" data-vid="v3-2"><image width="4" height="4" transform="matrix(25,0,0,25,10,10)" xlink:href="vector-img:img3-1" data-vid="v3-3" data-ve-src="blob:http://x/1"/></g>
  <use xlink:href="#ab2-font_1" transform="matrix(1,0,0,1,30,180)" fill="url(#ab2-g)" data-vid="v3-4"/>
</g></svg>`;

describe("ส่งออกชิ้นที่เลือก", () => {
  it("(1) กลุ่มตัดขอบ: เก็บรูปทรงใน clipPath ครบ (เดิมว่าง → ภาพหายหมด)", () => {
    const { svg } = buildExportSvg(DOC, { onlyVids: ["v3-2"], mmPerUnit: 25.4 / 72, resolveHref: RES });
    expect(svg).toMatch(/<clipPath id="ab2-clip_1"><path d="M20 20H120V120H20Z"\/><\/clipPath>/);
    expect(svg).toContain(`clip-path="url(#ab2-clip_1)"`);
    expect(svg).not.toContain("v1-2");                 // ชิ้นอื่นไม่ติดมา
    expect(svg).not.toContain(`d="M10 10H50V50H10Z"`);
  });

  it("(1) ตัวอักษรที่แปลงเป็นเส้น (symbol) และสีไล่ระดับ เก็บไส้ครบ", () => {
    const { svg } = buildExportSvg(DOC, { onlyVids: ["v3-4"], mmPerUnit: 25.4 / 72, resolveHref: RES });
    expect(svg).toMatch(/<symbol id="ab2-font_1" overflow="visible"><path d="M0 0H5V-8H0Z"\/><\/symbol>/);
    expect(svg).toMatch(/<linearGradient id="ab2-g"><stop /);
  });

  it("(2) รูปฝังกลายเป็น data URL · ไม่มีลิงก์ภายนอก/blob ติดไป (canvas ไม่ติด taint)", () => {
    const { svg } = buildExportSvg(DOC, { onlyVids: ["v3-2"], mmPerUnit: 25.4 / 72, resolveHref: RES });
    expect(svg).toContain(`xlink:href="data:image/png;base64,AAAA"`);
    expect(svg).not.toMatch(/vector-img:|blob:|https?:\/\/(?!www\.w3\.org)/);
    expect(svg).not.toContain("data-ve-");
  });

  it("(3) หลายอาร์ตบอร์ด: กรอบ = ตำแหน่งชิ้นจริง ไม่ใช่กรอบอาร์ตบอร์ดที่ครอปไว้", () => {
    const { svg, box } = buildExportSvg(DOC, { onlyVids: ["v3-2"], mmPerUnit: 25.4 / 72, resolveHref: RES });
    // รูป 10..110 ถูกตัดด้วยกรอบ 20..120 → 20..110 · เลื่อน +566.926 ตามอาร์ตบอร์ด 3
    expect(box.x).toBeCloseTo(586.926, 2); expect(box.y).toBeCloseTo(20, 2);
    expect(box.w).toBeCloseTo(90, 2); expect(box.h).toBeCloseTo(90, 2);
    expect(svg).toContain(`viewBox="586.926 20 90 90"`);
    expect(svg).toContain(`transform="translate(566.926 0)"`);
  });
});
