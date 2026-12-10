/** จับคู่ PNG ในโฟลเดอร์ Drive ของลายกับชื่อลาย (ไม่มีการเรียกเซิร์ฟเวอร์ — ทดสอบได้) */
/** ชื่อไฟล์แบบเทียบกันได้ (ตัดนามสกุล · ตัวเล็ก · ช่องว่าง/ขีดล่าง/ขีด = เท่ากัน) */
export const printStem = (name: string | null | undefined): string =>
  String(name ?? "").replace(/\.[a-z0-9]{2,5}$/i, "").toLowerCase().replace(/[\s_-]+/g, " ").trim();

/** PNG ในโฟลเดอร์ Drive ของลายที่ชื่อตรงกับลาย — ตรงแค่ไฟล์เดียวเท่านั้น (หลายไฟล์/ไม่มี = null ให้ผู้ใช้เลือกเอง) */
export function pickDriveMatch<T extends { name: string }>(files: T[], names: (string | null | undefined)[]): T | null {
  const want = new Set(names.map(printStem).filter(Boolean));
  const hits = files.filter((f) => want.has(printStem(f.name)));
  return hits.length === 1 ? hits[0] : null;
}

