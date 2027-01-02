// ============================================================
// แหล่งรูปของป๊อปสร้างคอนเทนต์ (ของกลาง · pure) — อัลบั้ม Contents · แคมเปญ · เทรนด์ (เจ้าของสั่ง 2027-01-02)
//   จัดลำดับ: ตรงรุ่นที่เลือก → แบรนด์เดียวกัน → ทุกแบรนด์ → แบรนด์อื่น (ลำดับเดิมในกลุ่มเดียวกัน)
//   คืนไฟล์เดิมเสมอ ไม่ก๊อปไฟล์ใหม่
// หน้าจอ: app/tasks/content/source-image-picker
// ============================================================
import type { RealMedia } from "@/lib/content-real-media";

export type ImageSourceKind = "album" | "campaign" | "trend";
export type ImageSource = {
  id: string; title: string; brandId: string | null; brandName: string | null;
  cover: string | null;
  /** จำนวนรูป (ไม่รู้ = null) */
  count: number | null;
  /** คำที่ค้นเจอเพิ่ม เช่น รหัสรุ่น แท็ก */
  words: string[];
};
export type SourceImage = RealMedia & { note?: string | null };

const norm = (s: string) => s.trim().toLowerCase();

export function filterSources(list: ImageSource[], q: string): ImageSource[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((s) => { const hay = norm([s.title, s.brandName ?? "", ...s.words].join(" ")); return words.every((w) => hay.includes(w)); });
}

export function rankSources(list: ImageSource[], brandId: string | null, productCode: string | null): ImageSource[] {
  const code = productCode ? norm(productCode) : "";
  const score = (s: ImageSource) => (code && s.words.some((w) => norm(w) === code) ? 0 : brandId && s.brandId === brandId ? 1 : !s.brandId ? 2 : 3);
  return list.map((s, i) => ({ s, i, r: score(s) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.s);
}

/** รวมรูปหลายที่เป็นรายการเดียว ตัดไฟล์ซ้ำ */
export function uniqueImages(...lists: SourceImage[][]): SourceImage[] {
  const seen = new Set<string>();
  return lists.flat().filter((m) => !!m.key && !seen.has(m.key) && !!seen.add(m.key));
}
