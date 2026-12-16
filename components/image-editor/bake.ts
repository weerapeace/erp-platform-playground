/**
 * อบค่าแต่งสีลงพิกเซล (ตัวแต่งรูปกลาง) — วาดรูปผ่านฟิลเตอร์ SVG ชุดเดียวกับจอตัวอย่าง (lib/image-editor bakeFilterSvg)
 *   วิธี: รูป → data URL → <svg><image filter="url(#…)"></svg> → วาดลง canvas ใหม่
 *   เบราว์เซอร์ที่ไม่ยอมอ่านพิกเซลกลับ (canvas โดนล็อก) → throw ให้ตัวแต่งรูปแจ้งผู้ใช้
 */
export async function bakeSvgFilter(src: HTMLCanvasElement, defs: string, filter: string): Promise<HTMLCanvasElement> {
  const w = src.width, h = src.height;
  const data = src.toDataURL("image/png");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs><image x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" href="${data}" xlink:href="${data}" filter="${filter}"/></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const out = document.createElement("canvas");
    out.width = w; out.height = h;
    const g = out.getContext("2d");
    if (!g) throw new Error("canvas");
    g.drawImage(im, 0, 0, w, h);
    g.getImageData(0, 0, 1, 1);   // canvas โดนล็อก = throw ตรงนี้ (ก่อนผู้ใช้กดบันทึกได้ไฟล์ว่าง)
    return out;
  } finally { URL.revokeObjectURL(url); }
}

export const canvasToBlob = (c: HTMLCanvasElement, type: string, q = 0.92) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), type, q));
