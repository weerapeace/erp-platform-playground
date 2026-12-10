/**
 * Vector Editor — สำเนาแก้ต่อได้ฝังใน PDF ที่บันทึก (2026-12-10 · บั๊ก "จับกลุ่มแล้วบันทึก เปิดใหม่กลุ่มหาย")
 *
 * ทำไม: งานหลายอาร์ตบอร์ดบันทึกเป็น PDF (เปิดใน Illustrator/โปรแกรมอื่นได้) แต่ PDF เก็บแค่ภาพวาด
 *   ไม่เก็บกลุ่ม · ชื่อชิ้น/เลเยอร์ · ล็อก/ซ่อน · ตำแหน่งเส้น · ลำดับอาร์ตบอร์ด → เปิดใหม่ทุกอย่างถูกคลี่ออก
 * วิธี: แนบ SVG ของทั้งเอกสาร (sceneToSvgText · รูปฝังในตัว) เป็น "บรรทัดคอมเมนต์ PDF" ก่อน startxref
 *   - โปรแกรม PDF ทุกตัวข้ามคอมเมนต์ → หน้าตา/การเปิดในโปรแกรมอื่นไม่เปลี่ยน
 *   - โปรแกรมอื่นบันทึกทับทั้งไฟล์ = คอมเมนต์หายเอง · บันทึกแบบต่อท้าย (Acrobat) = มี %%EOF มากกว่า 1 → ไม่ใช้สำเนา (เปิดจาก PDF ตามเดิม)
 *   - ตัวเปิด (import.ts) เจอสำเนาที่ยังใช้ได้ = เปิดแบบ SVG ของเราเอง (กลุ่ม/ชื่อ/ล็อก/อาร์ตบอร์ดครบ)
 * ไม่ใช้ pdf-lib/MuPDF → ทำงานใน Web Worker และในเทสต์ได้ · บีบอัด deflate-raw + base64
 */

const BEGIN = "%VE-EDITABLE-1";
const END = "%VE-EDITABLE-END";
const te = new TextEncoder();
const td = new TextDecoder();

export type EditablePayload = { v: 1; svg: string };

/** หาไบต์ needle ใน hay (from = เริ่มค้นที่) · ไม่พบ = -1 */
function indexOfBytes(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  const n = needle.length, last = hay.length - n, first = needle[0];
  outer: for (let i = Math.max(0, from); i <= last; i++) {
    if (hay[i] !== first) continue;
    for (let j = 1; j < n; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
function lastIndexOfBytes(hay: Uint8Array, needle: Uint8Array): number {
  const n = needle.length;
  outer: for (let i = hay.length - n; i >= 0; i--) {
    for (let j = 0; j < n; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
function countBytes(hay: Uint8Array, needle: Uint8Array): number {
  let c = 0;
  for (let i = indexOfBytes(hay, needle); i >= 0; i = indexOfBytes(hay, needle, i + needle.length)) c++;
  return c;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function toB64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "=");
  }
  return s;
}
function fromB64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2] ?? "A") & 63) << 6) | (B64.indexOf(clean[i + 3] ?? "A") & 63);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** แนบสำเนาแก้ต่อได้ลงใน PDF (ก่อน startxref ตัวสุดท้าย) · PDF รูปแบบไม่ถูก = คืนไฟล์เดิม */
export async function embedEditablePdf(pdf: Uint8Array, payload: EditablePayload): Promise<Uint8Array> {
  const at = lastIndexOfBytes(pdf, te.encode("startxref"));
  if (at < 0) return pdf;
  const z = await pipe(te.encode(JSON.stringify(payload)), new CompressionStream("deflate-raw"));
  const b64 = toB64(z);
  const lines: string[] = [BEGIN];
  for (let i = 0; i < b64.length; i += 120) lines.push("%" + b64.slice(i, i + 120));
  lines.push(END);
  const block = te.encode("\n" + lines.join("\n") + "\n");
  const out = new Uint8Array(pdf.length + block.length);
  out.set(pdf.subarray(0, at), 0);
  out.set(block, at);
  out.set(pdf.subarray(at), at + block.length);
  return out;
}

/** อ่านสำเนาแก้ต่อได้ (ไม่มี / ไฟล์ถูกแก้ต่อท้ายโดยโปรแกรมอื่น / เสีย = null → เปิดจาก PDF ตามเดิม) */
export async function readEditablePdf(pdf: Uint8Array): Promise<EditablePayload | null> {
  const b = indexOfBytes(pdf, te.encode(BEGIN));
  if (b < 0) return null;
  if (countBytes(pdf, te.encode("%%EOF")) !== 1) return null;   // มีการบันทึกต่อท้าย = สำเนาเก่ากว่าภาพใน PDF
  const e = indexOfBytes(pdf, te.encode(END), b);
  if (e < 0) return null;
  const sx = lastIndexOfBytes(pdf, te.encode("startxref"));
  if (sx < e) return null;   // สำเนาต้องอยู่ก่อน startxref ตัวสุดท้าย (ตำแหน่งที่เราใส่)
  try {
    const text = td.decode(pdf.subarray(b + BEGIN.length, e)).replace(/^%/gm, "");
    const json = td.decode(await pipe(fromB64(text), new DecompressionStream("deflate-raw")));
    const p = JSON.parse(json) as Partial<EditablePayload>;
    return p.v === 1 && typeof p.svg === "string" && /<svg[\s>]/.test(p.svg) ? { v: 1, svg: p.svg } : null;
  } catch { return null; }
}
