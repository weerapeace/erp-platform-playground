// ============================================================
// 🧩 แท็บ Element ของ Creative Studio — กติกาบริสุทธิ์ (เจ้าของเลือกแบบ A + ข้อ 1–4 · 2027-01-02)
//   1 ชุด = 1 อัลบั้มในคลังไฟล์กลางที่ชื่อมีคำว่า element / ชิ้นส่วน → หน้าแก้เทมเพลตเห็นชุดเดียวกัน (แผง "อัลบั้มรูป")
//   ชื่อ 2 ภาษาเก็บในชื่ออัลบั้ม "ไทย · English Elements" · ชื่ออังกฤษของชิ้น = ช่องคำค้น (keywords) ของไฟล์
//   คู่มือ docs/studio-elements.md
// ============================================================
/** อัลบั้มล่าสุดที่หน้าแก้เทมเพลตจำไว้ (ps-templates/album-pieces.tsx) — ตั้งค่านี้แล้วเทมเพลตเปิดชุดนี้ให้ */
export const LAST_SET_KEY = "erp-studio-piece-album";
export const isElementSet = (name: string): boolean => /element|ชิ้นส่วน/i.test(name);

const tail = (s: string) => s.replace(/\s*\belements?\s*$/i, "").trim();
export function setLabel(name: string): { th: string; en: string } {
  const [a, ...rest] = name.split(" · "), b = rest.join(" · ");
  const th = tail(a) || a.trim(), en = tail(b);
  return { th, en: en || th };
}
/** ชื่ออัลบั้มที่จะเก็บ · มีคำว่า Elements ท้ายเสมอ ไม่งั้นชุดหายจากแท็บนี้ */
export function setName(th: string, en: string): string {
  const a = tail(th.replace(/ · /g, " ").trim()), b = tail(en.replace(/ · /g, " ").trim());
  const first = a || b;
  return first ? (b && b !== first ? `${first} · ${b} Elements` : `${first} Elements`) : "";
}
/** ชื่อชิ้น: ไทย = ชื่อไฟล์ในคลัง · อังกฤษ = คำค้น ถ้าเป็นอังกฤษล้วน */
export function pieceLabel(p: { title: string | null; keywords?: string | null }): { th: string; en: string } {
  const th = (p.title ?? "").replace(/\.\w{3,4}$/, "").trim(), k = (p.keywords ?? "").trim();
  return { th, en: /^[\x20-\x7e]+$/.test(k) ? k : th };
}

// ─── เปลี่ยนสีโลหะ (เงิน → ทอง / โรสโกลด์) ───
/** ชิ้นสีเทาเงินทั้งชิ้นไหม (ชิ้นมีสีจริง เช่น พลอย/ลายเสือ ไม่ให้เปลี่ยน สีจะเพี้ยน) */
export function isSilver(d: Uint8ClampedArray): boolean {
  let n = 0, chroma = 0, sum = 0, sq = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
    n++; chroma += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); sum += l; sq += l * l;
  }
  if (n < 50) return false;
  const m = sum / n;
  return chroma / n < 14 && m < 235 && Math.sqrt(Math.max(0, sq / n - m * m)) > 12;   // ขาวล้วน/สีเรียบ = ไม่ใช่โลหะ
}
/** ตารางสี 256 ระดับ: เงามืด → สีโลหะ → แสงเกือบขาว (คงลายนูนเดิม) */
export function metalRamp(hex: string): Uint8ClampedArray {
  const v = parseInt(hex.slice(1), 16), c = [v >> 16, (v >> 8) & 255, v & 255], out = new Uint8ClampedArray(768);
  const stops: [number, number[]][] = [[0, c.map((x) => x * 0.1)], [90, c.map((x) => x * 0.45)], [165, c], [215, c.map((x) => x + (255 - x) * 0.5)], [255, c.map((x) => x + (255 - x) * 0.9)]];
  for (let i = 0; i < 256; i++) {
    const k = Math.max(1, stops.findIndex((s) => s[0] >= i)), [a, A] = stops[k - 1], [b, B] = stops[k], f = (i - a) / (b - a);
    for (let j = 0; j < 3; j++) out[i * 3 + j] = A[j] + (B[j] - A[j]) * f;
  }
  return out;
}
export function tintMetal(d: Uint8ClampedArray, hex: string): void {
  const r = metalRamp(hex);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * 3;
    d[i] = r[l]; d[i + 1] = r[l + 1]; d[i + 2] = r[l + 2];
  }
}
