import { describe, expect, it } from "vitest";
import { buildExportSvg, collectDrawOps, exportFileName, exportItemFileName, exportPixelSize, opsBox, parseColor, parseTransform, pathToSegs, segsBox } from "@/lib/vector-editor/export";

const PAGE = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 100" width="200pt" height="100pt" data-ve-root="1">
<defs><clipPath id="c1"><rect x="0" y="0" width="50" height="50"/></clipPath><linearGradient id="g1"><stop offset="0" stop-color="#ff0000"/></linearGradient></defs>
<g data-layer="ตัด" data-vid="v1-1">
  <rect data-vid="v1-2" x="10" y="10" width="20" height="10" fill="#00ff00"/>
  <circle data-vid="v1-3" cx="100" cy="50" r="10" fill="none" stroke="blue" stroke-width="2"/>
</g>
<g data-vid="v1-4" transform="translate(150 0)"><path data-vid="v1-5" d="M0 0 L10 0 L10 10 Z" fill="url(#g1)"/></g>
<rect data-vid="v1-6" data-ve-hidden="1" x="0" y="0" width="200" height="100" fill="black"/>
<image data-vid="v1-7" href="vector-img:img1" x="0" y="60" width="40" height="20"/>
<text data-vid="v1-8" x="5" y="95">สวัสดี</text>
<g clip-path="url(#c1)"><rect data-vid="v1-9" x="40" y="40" width="30" height="30" fill="#000"/></g>
<!-- comment -->
</svg>`;

describe("vector export — พื้นฐาน", () => {
  it("transform + สี", () => {
    expect(parseTransform("translate(10 5) scale(2)")).toEqual([2, 0, 0, 2, 10, 5]);
    const r = parseTransform("rotate(90)");
    expect(r[1]).toBeCloseTo(1); expect(r[2]).toBeCloseTo(-1);
    expect(parseColor("#f00")).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    expect(parseColor("rgba(0,0,255,0.5)")).toEqual({ r: 0, g: 0, b: 1, a: 0.5 });
    expect(parseColor("none")).toBeNull();
    expect(parseColor("url(#x)")).toBe("url");
  });
  it("path: relative / H V / arc → กรอบถูก", () => {
    const b = segsBox(pathToSegs("m10 10 h20 v10 h-20 z"));
    expect(b).toEqual({ x: 10, y: 10, w: 20, h: 10 });
    const circle = segsBox(pathToSegs("M90 50A10 10 0 1 0 110 50A10 10 0 1 0 90 50Z"))!;
    expect(circle.x).toBeCloseTo(90, 1); expect(circle.w).toBeCloseTo(20, 1); expect(circle.h).toBeCloseTo(20, 1);
  });
});

describe("collectDrawOps", () => {
  it("ทั้งหน้า: ข้ามของซ่อน · นับข้อความ/ไล่สี · ใส่คลิป", () => {
    const { ops, page, warnings } = collectDrawOps(PAGE);
    expect(page).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(ops.filter((o) => o.kind === "path")).toHaveLength(4);   // rect เขียว · วงกลม · สามเหลี่ยม · rect ในคลิป (ไม่มีอันที่ซ่อน)
    expect(ops.filter((o) => o.kind === "image")).toHaveLength(1);
    expect(warnings.text).toBe(1);
    expect(warnings.gradient).toBe(1);
    const tri = ops.find((o) => o.kind === "path" && o.fill?.r === 1)!;
    expect(tri.kind === "path" && segsBox(tri.segs)).toEqual({ x: 150, y: 0, w: 10, h: 10 });   // translate ใช้แล้ว
    const clipped = ops[ops.length - 1];
    expect(clipped.clips).toHaveLength(1);
  });
  it("เฉพาะที่เลือก: กลุ่ม = ลูกทั้งหมด · กรอบรวมเส้นขอบ", () => {
    const { ops } = collectDrawOps(PAGE, { onlyVids: ["v1-1"] });
    expect(ops).toHaveLength(2);
    expect(opsBox(ops)).toEqual({ x: 10, y: 10, w: 101, h: 51 });   // 10..111 (วงกลม r10 + เส้น 1) · 10..61
  });
  it("คลิปตัดกรอบ", () => {
    const { ops } = collectDrawOps(PAGE, { onlyVids: ["v1-9"] });
    expect(opsBox(ops)).toEqual({ x: 40, y: 40, w: 10, h: 10 });
  });
});

describe("buildExportSvg", () => {
  it("ทั้งหน้า: ขนาดมม. · ไม่มีค่าภายใน · ไม่มีของซ่อน · แปลงที่อยู่รูป", () => {
    const { svg, box } = buildExportSvg(PAGE, { mmPerUnit: 25.4 / 72, resolveHref: (h) => (h === "vector-img:img1" ? "data:image/png;base64,AA==" : undefined) });
    expect(box).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(svg).toContain('width="70.556mm"');
    expect(svg).not.toContain("data-ve-");
    expect(svg).not.toContain("data-vid");
    expect(svg).not.toContain("<!--");
    expect(svg).toContain("data:image/png;base64,AA==");
    expect(svg).not.toContain('height="100" fill="black"');
    expect(svg).toContain("data-layer");   // ชื่อเลเยอร์ยังอยู่ (Illustrator/Affinity ใช้)
  });
  it("เฉพาะที่เลือก + ขอบเผื่อ: ตัด viewBox · เก็บ defs · ทิ้งชิ้นอื่น", () => {
    const { svg, box } = buildExportSvg(PAGE, { mmPerUnit: 1, onlyVids: ["v1-4"], marginMm: 1 });
    expect(box).toEqual({ x: 149, y: -1, w: 12, h: 12 });
    expect(svg).toContain('viewBox="149 -1 12 12"');
    expect(svg).toContain("linearGradient");
    expect(svg).not.toContain("circle");
    expect(svg).not.toContain("สวัสดี");
  });
});

describe("ตัวช่วย", () => {
  it("ขนาดพิกเซล + เพดาน", () => {
    expect(exportPixelSize({ x: 0, y: 0, w: 25.4, h: 25.4 }, 1, 300)).toEqual({ w: 300, h: 300, dpi: 300, scaled: false });
    const big = exportPixelSize({ x: 0, y: 0, w: 2000, h: 1000 }, 1, 600);
    expect(big.scaled).toBe(true);
    expect(big.w).toBeLessThanOrEqual(10000);
  });
  it("ชื่อไฟล์", () => {
    expect(exportFileName("ป้าย/ร้าน.pdf", "png", { scope: "selection", page: 2, pages: 3, dpi: 300 })).toBe("ป้าย-ร้าน-หน้า2-เลือก-300dpi.png");
    expect(exportFileName("logo.ai", "svg", { scope: "page" })).toBe("logo.svg");
    expect(exportFileName("logo.ai", "jpg", { scope: "page", dpi: 144 })).toBe("logo-144dpi.jpg");
  });
  it("ชื่อไฟล์แยกทีละชิ้น — ตามชื่อชิ้น · ชื่อซ้ำต่อท้ายเลข · อักษรต้องห้ามเป็นขีด", () => {
    const used = new Set<string>();
    expect(exportItemFileName("ป้ายร้าน.ai", "โลโก้", "png", used, 300)).toBe("ป้ายร้าน-โลโก้-300dpi.png");
    expect(exportItemFileName("ป้ายร้าน.ai", "โลโก้", "png", used, 300)).toBe("ป้ายร้าน-โลโก้-300dpi-2.png");
    expect(exportItemFileName("ป้ายร้าน.ai", "ชั้น 1.5 a/b", "svg", used)).toBe("ป้ายร้าน-ชั้น 1.5 a-b.svg");
    expect(exportItemFileName("", "", "pdf", used)).toBe("งาน-ชิ้น.pdf");
  });
});
