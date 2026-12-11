/**
 * Vector Editor — ใส่ DPI ลงไฟล์ PNG/JPG ที่ส่งออก (2026-12-11 · บั๊ก "ส่งออกขนาดจริงแล้วภาพเล็ก/แตก")
 *   canvas.toBlob ไม่ใส่ DPI → Photoshop/โปรแกรมพิมพ์เปิดเป็น 72 ppi = ภาพ 588 px (ขนาดจริง 49.8 มม. ที่ 300 dpi)
 *   กลายเป็นกว้าง ~20 ซม. ความละเอียดต่ำ → ขยายลงขนาดจริงแล้วดูแตก
 *   PNG: แทรกก้อน pHYs (จุดต่อเมตร) หลัง IHDR · JPG: แก้ density ในหัว JFIF (APP0) · ไฟล์แปลก = คืนไฟล์เดิม
 *   ตัวอ่านคู่กัน: readImageDpi (components/asset-library/asset-shared.ts)
 */
import { crc32 } from "@/lib/zip";

const be32 = (b: Uint8Array, p: number) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
const put32 = (b: Uint8Array, p: number, v: number) => { b[p] = (v >>> 24) & 255; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; };

/** PNG + DPI (แทนก้อน pHYs เดิมถ้ามี) */
export function pngWithDpi(png: Uint8Array, dpi: number): Uint8Array {
  if (!(dpi > 0) || png.length < 33 || png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) return png;
  if (String.fromCharCode(...png.subarray(12, 16)) !== "IHDR") return png;
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  put32(chunk, 0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);   // "pHYs"
  put32(chunk, 8, ppm); put32(chunk, 12, ppm); chunk[16] = 1;   // หน่วย = เมตร
  put32(chunk, 17, crc32(chunk.subarray(4, 17)));
  // ตัดก้อน pHYs เดิม (ถ้ามี) แล้วแทรกหลัง IHDR
  const ihdrEnd = 8 + 12 + be32(png, 8);
  const parts: Uint8Array[] = [png.subarray(0, ihdrEnd), chunk];
  let p = ihdrEnd;
  while (p + 12 <= png.length) {
    const len = be32(png, p), type = String.fromCharCode(...png.subarray(p + 4, p + 8)), end = p + 12 + len;
    if (end > png.length) return png;
    if (type !== "pHYs") parts.push(png.subarray(p, end));
    p = end;
    if (type === "IEND") break;
  }
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}

/** JPG + DPI (แก้หัว JFIF ที่ canvas ใส่ไว้ · ไม่มี JFIF = คืนเดิม) */
export function jpgWithDpi(jpg: Uint8Array, dpi: number): Uint8Array {
  if (!(dpi > 0) || jpg[0] !== 0xff || jpg[1] !== 0xd8 || jpg[2] !== 0xff || jpg[3] !== 0xe0) return jpg;
  if (String.fromCharCode(...jpg.subarray(6, 11)) !== "JFIF\0") return jpg;
  const out = jpg.slice();
  const d = Math.min(65535, Math.round(dpi));
  out[13] = 1;   // หน่วย = นิ้ว
  out[14] = d >> 8; out[15] = d & 255; out[16] = d >> 8; out[17] = d & 255;
  return out;
}

/** Blob รูปที่ส่งออก + DPI */
export async function blobWithDpi(blob: Blob, dpi: number): Promise<Blob> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const out = blob.type === "image/png" ? pngWithDpi(b, dpi) : blob.type === "image/jpeg" ? jpgWithDpi(b, dpi) : b;
  return out === b ? blob : new Blob([out as BlobPart], { type: blob.type });
}
