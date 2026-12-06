/**
 * แผ่นรวมรูป (contact sheet) — รวมรูปหลายใบเป็นภาพเดียว มีเลขกำกับทุกรูป (ของกลาง · ใช้ในเบราว์เซอร์เท่านั้น)
 *   ใช้: ปุ่ม "คัดลอกรูปรวม" ส่ง ChatGPT ในป๊อปอัลบั้ม (ส่งรูปเดียวแทนทีละรูป) — เจ้าของขอ 2026-12-06 สเปก 3 ข้อ 7.3
 *   const blob = makeContactSheet(urls, { type: "image/png" })  → copyBlobToClipboard(blob) (ส่ง Promise ได้ คงสิทธิ์คลิก)
 *   รูปต้องมาจากโดเมนเดียวกัน (/api/r2-image) หรือมี CORS — โหลดไม่ได้ = ช่องเทาพร้อมเลข (ไม่ล้มทั้งแผ่น)
 */
export type ContactSheetOpts = { cell?: number; maxCols?: number; gap?: number; type?: "image/png" | "image/jpeg"; quality?: number };

const loadImg = (url: string) => new Promise<HTMLImageElement | null>((resolve) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = url;
});

/** จำนวนคอลัมน์ที่ทำให้แผ่นใกล้สี่เหลี่ยมจัตุรัส (pure — test ได้) */
export function sheetColumns(n: number, maxCols = 6): number {
  if (n <= 1) return 1;
  return Math.min(maxCols, Math.ceil(Math.sqrt(n)));
}

export async function makeContactSheet(urls: string[], opts: ContactSheetOpts = {}): Promise<Blob> {
  const cell = opts.cell ?? 360, gap = opts.gap ?? 8, type = opts.type ?? "image/png";
  const list = urls.slice(0, 48);
  if (!list.length) throw new Error("ไม่มีรูปให้รวม");
  const cols = sheetColumns(list.length, opts.maxCols ?? 6);
  const rows = Math.ceil(list.length / cols);
  const c = document.createElement("canvas");
  c.width = cols * cell + (cols + 1) * gap; c.height = rows * cell + (rows + 1) * gap;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("เบราว์เซอร์นี้วาดรูปไม่ได้");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
  const imgs = await Promise.all(list.map(loadImg));
  imgs.forEach((img, i) => {
    const x = gap + (i % cols) * (cell + gap), y = gap + Math.floor(i / cols) * (cell + gap);
    ctx.fillStyle = "#f1f5f9"; ctx.fillRect(x, y, cell, cell);
    if (img) {   // พอดีช่องแบบไม่ตัดรูป (contain)
      const s = Math.min(cell / img.naturalWidth, cell / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.drawImage(img, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
    }
    const label = String(i + 1), r = Math.round(cell * 0.075);
    ctx.fillStyle = "rgba(15,23,42,0.85)"; ctx.beginPath(); ctx.arc(x + r + 6, y + r + 6, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.font = `600 ${Math.round(r * 1.1)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, x + r + 6, y + r + 7);
  });
  return await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("สร้างรูปไม่สำเร็จ"))), type, opts.quality ?? 0.9));
}
