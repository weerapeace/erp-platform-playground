/** ดูชนิดภาพจากเนื้อไฟล์ (ไม่เชื่อชื่อไฟล์) — PNG / WebP เท่านั้น */
export function imageKind(b: Uint8Array): "png" | "webp" | null {
  const s = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length > 24 && b[0] === 0x89 && s(1, 3) === "PNG") return "png";
  return b.length > 24 && s(0, 4) === "RIFF" && s(8, 4) === "WEBP" ? "webp" : null;
}
