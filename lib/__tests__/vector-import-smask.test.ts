/**
 * รูปที่มีพื้นใส (SMask) ใน PDF ต้องเข้าตัวแก้ไขเป็น PNG มีช่องใส — ไม่ใช่รูปทึบบนพื้นดำ (บั๊กเจ้าของ 2026-12-10 · bake-masks.ts)
 */
import { beforeAll, describe, expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { importVectorBytes } from "@/lib/vector-editor/import";
import { applyLuminanceMask, bakeSoftMasks, type ImageCodec } from "@/lib/vector-editor/bake-masks";

beforeAll(() => { (globalThis as Record<string, unknown>).__MUPDF_URL__ = pathToFileURL("public/vendor/mupdf-1.27.0/mupdf.js").href; });

const sharpCodec: ImageCodec = {
  async decode(bytes) { const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { width: info.width, height: info.height, data: new Uint8Array(data) }; },
  async encodePng(img) { return new Uint8Array(await sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels: 4 } }).png().toBuffer()); },
};

/** PDF 1 หน้า: รูปแดง 8×8 + SMask ซ้ายดำ(ใส) ขวาขาว(ทึบ) วางบนพื้นหน้า */
function alphaPdf(): Uint8Array {
  const W = 8, H = 8;
  const rgb = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) rgb[i * 3] = 255;
  const gray = Buffer.alloc(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gray[y * W + x] = x < W / 2 ? 0 : 255;
  const content = Buffer.from("q 100 0 0 100 50 50 cm /Im1 Do Q\n");
  const objs: Buffer[] = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>"),
    Buffer.concat([Buffer.from(`<< /Length ${content.length} >>\nstream\n`), content, Buffer.from("\nendstream")]),
    Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask 6 0 R /Length ${rgb.length} >>\nstream\n`), rgb, Buffer.from("\nendstream")]),
    Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${gray.length} >>\nstream\n`), gray, Buffer.from("\nendstream")]),
  ];
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n")]; const offs: number[] = []; let pos = parts[0].length;
  objs.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]); offs.push(pos); pos += b.length; parts.push(b); });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(Buffer.from(xref));
  return new Uint8Array(Buffer.concat(parts));
}

describe("SMask → PNG มีพื้นใส", () => {
  it("applyLuminanceMask: ดำ = ใส · ขาว = ทึบ · ขนาดหน้ากากไม่เท่าก็ได้", () => {
    const img = { width: 2, height: 1, data: new Uint8Array([10, 20, 30, 255, 10, 20, 30, 255]) };
    const out = applyLuminanceMask(img, { width: 1, height: 1, data: new Uint8Array([255, 255, 255, 255]) });
    expect([out.data[3], out.data[7]]).toEqual([255, 255]);
    const half = applyLuminanceMask(img, { width: 2, height: 1, data: new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]) });
    expect([half.data[3], half.data[7]]).toEqual([0, 255]);
  });

  it("PDF รูปมี SMask → รูปเดียว PNG ซ้ายใส ขวาทึบ · ไม่มี mask ค้างใน SVG", async () => {
    const doc = await importVectorBytes(alphaPdf(), "pdf", { imageCodec: sharpCodec });
    expect(doc.images).toHaveLength(1);
    const im = doc.images[0];
    expect(im.mime).toBe("image/png");
    expect(doc.pages[0].svg).not.toMatch(/<mask|mask="url/);
    const { data, info } = await sharp(Buffer.from(im.bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const a = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    expect(a(0, Math.floor(info.height / 2))).toBeLessThan(20);
    expect(a(info.width - 1, Math.floor(info.height / 2))).toBeGreaterThan(235);
  }, 60000);

  it("ไม่มีตัวแปลงรูป = คงเดิม (ไม่พัง)", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><mask id="m"><image href="data:image/png;base64,AA=="/></mask><g mask="url(#m)"><image href="data:image/png;base64,AA=="/></g></svg>';
    expect((await bakeSoftMasks(svg, null)).svg).toBe(svg);
    // ตัวแปลงพัง → ข้าม ไม่โยน error
    const bad: ImageCodec = { decode: async () => { throw new Error("x"); }, encodePng: async () => new Uint8Array() };
    const r = await bakeSoftMasks(svg, bad);
    expect(r).toMatchObject({ baked: 0, skipped: 1 });
  });
});

describe("ฟอนต์ใน PDF ที่แปลงเป็นเส้นแล้ว", () => {
  it("outlined = ไม่นับว่าหาย · ข้อความจริง (SVG) ยังเตือน", async () => {
    const { missingFonts } = await import("@/lib/vector-editor/import");
    expect(missingFonts([{ name: "MyriadPro-Regular", count: 4, outlined: true }, { name: "Foo", count: 1 }], [])).toEqual([{ name: "Foo", count: 1 }]);
  });
});
