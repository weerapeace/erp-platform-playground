import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { collectDrawOps } from "@/lib/vector-editor/export";

// โมดูลฝั่งเบราว์เซอร์ที่ export-run ดึงมา — ไม่ใช้ในเทสต์นี้
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

let PDFLib: unknown;
beforeAll(() => {
  (globalThis as Record<string, unknown>).__MUPDF_URL__ = pathToFileURL("public/vendor/mupdf-1.27.0/mupdf.js").href;
  const g = globalThis as Record<string, unknown>;
  const hadWindow = "window" in g;
  if (!hadWindow) g.window = g;
  vm.runInThisContext(readFileSync("public/vendor/pdf-lib-pdfme-6.1.5.min.js", "utf8"));
  PDFLib = g.PDFLib;
  if (!hadWindow) delete g.window;
});

const PNG1 = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYAAAhRgP9bNkOzwAAAABJRU5ErkJggg==", "base64"));
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
<defs><clipPath id="c1"><circle cx="160" cy="50" r="25"/></clipPath></defs>
<rect data-vid="v1" x="10" y="10" width="60" height="40" rx="6" fill="#10b981" stroke="#065f46" stroke-width="2" fill-rule="evenodd"/>
<circle data-vid="v2" cx="100" cy="30" r="18" fill="none" stroke="#1d4ed8" stroke-width="3" stroke-dasharray="4 2" opacity="0.5"/>
<g clip-path="url(#c1)"><rect data-vid="v3" x="120" y="20" width="80" height="60" fill="#f59e0b"/></g>
<image data-vid="v4" href="vector-img:img1" x="10" y="60" width="20" height="20"/>
</svg>`;

describe("PDF เวกเตอร์ (pdf-lib ใน public/vendor)", () => {
  it("ขนาดหน้า = มม.จริง · มีเส้น/สี/รูป/คลิป · เปิดกลับด้วย MuPDF ได้", async () => {
    expect(PDFLib).toBeTruthy();
    const { buildVectorPdf } = await import("@/lib/vector-editor/export-run");
    const { ops, page } = collectDrawOps(SVG);
    const mmPerUnit = 0.5;   // 200 หน่วย = 100 มม.
    const pdf = await buildVectorPdf(PDFLib, ops, page, mmPerUnit, [{ id: "img1", mime: "image/png", bytes: PNG1, width: 2, height: 2, page: 1, name: "a.png" }], "ทดสอบ");
    expect(String.fromCharCode(...pdf.slice(0, 5))).toBe("%PDF-");
    const { pdfPageToSvg } = await import("@/lib/pdf-to-svg");
    const back = await pdfPageToSvg(pdf);
    expect(back.width).toBeCloseTo((100 * 72) / 25.4, 0);   // 283.46 pt
    expect(back.height).toBeCloseTo((50 * 72) / 25.4, 0);
    expect(back.svg).toMatch(/#10b981/i);
    expect(back.svg).toMatch(/#f59e0b/i);
    expect(back.svg).toMatch(/clip/i);
    expect(back.svg).toMatch(/<image|data:image/);
    expect(back.svg).toMatch(/stroke-dasharray/);
    // ไม่กลับหัว: สี่เหลี่ยมเขียว (บนซ้ายของ SVG) ต้องอยู่ครึ่งบนของหน้า PDF
    const green = back.svg.match(/<path[^>]*#10b981[^>]*>/i)?.[0] ?? "";
    expect(green).toContain("M16 10H64");   // y 10..50 (หน่วยเดิม) = ครึ่งบน
  }, 60000);
});

describe("PDF หลายหน้า (F2)", () => {
  it("2 หน้า ขนาดต่างกัน → ไฟล์เดียว 2 หน้า ขนาดถูกทุกหน้า", async () => {
    const { buildMultiPagePdf } = await import("@/lib/vector-editor/export-run");
    const p1 = collectDrawOps(SVG);
    const p2 = collectDrawOps(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 300"><rect x="0" y="0" width="100" height="300" fill="#ff0000"/></svg>`);
    const pdf = await buildMultiPagePdf(PDFLib, [{ ops: p1.ops, box: p1.page, mmPerUnit: 0.5 }, { ops: p2.ops, box: p2.page, mmPerUnit: 1 }], [{ id: "img1", mime: "image/png", bytes: PNG1, width: 2, height: 2, page: 1, name: "a.png" }], "หลายหน้า");
    const { pdfPagesToSvg } = await import("@/lib/pdf-to-svg");
    const pages = await pdfPagesToSvg(pdf, 5);
    expect(pages).toHaveLength(2);
    expect(pages[0].width).toBeCloseTo((100 * 72) / 25.4, 0);
    expect(pages[1].width).toBeCloseTo((100 * 72) / 25.4, 0);
    expect(pages[1].height).toBeCloseTo((300 * 72) / 25.4, 0);
    expect(pages[1].svg).toMatch(/#ff0000/i);
  }, 60000);
});
