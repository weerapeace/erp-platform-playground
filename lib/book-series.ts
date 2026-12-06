/**
 * 📚 ตัวช่วยเรื่อง "ชุด/เรื่อง" ของคลังหนังสือ (ใช้ได้ทั้งหน้าเว็บและเซิร์ฟเวอร์ · ไม่แตะฐานข้อมูล)
 *
 * ชื่อเรื่องเก็บซ้ำทุกเล่มในช่อง series (ไม่มีตารางเรื่องแยก) → ทุกอย่างที่ "คิดทั้งเรื่อง" มาจากที่นี่
 * ใช้ร่วม: มุมมองรวมเป็นเรื่อง (app/book-library/series-list-view) · ป๊อปแก้ชื่อเรื่อง · ป๊อปจัดการชุด ·
 *          ทางเปลี่ยนชื่อฝั่งเซิร์ฟเวอร์ (lib/book-series-rename-server)
 */

/** เลขเล่มจากช่อง "เล่มที่" (ไม่ใช่ตัวเลข = null) */
export const bookVolumeNum = (v: unknown): number | null => {
  const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
};

const isNumericVolume = (v: string) => /^\d+(\.\d+)?$/.test(v.trim());

/** ชื่อเล่มไทย — "ดาบพิฆาตอสูร เล่ม 23" / "ดาบพิฆาตอสูร Official Book" */
export const bookTitleFor = (seriesName: string, volume: string) =>
  isNumericVolume(volume) ? `${seriesName} เล่ม ${volume}` : `${seriesName} ${volume}`.trim();

/** ชื่ออังกฤษต่อเล่ม — "Demon Slayer Vol. 23" / "Demon Slayer Official Book" (ไม่มีชื่ออังกฤษ = "") */
export const bookEnTitleFor = (nameEn: string, volume: string) =>
  !nameEn ? "" : isNumericVolume(volume) ? `${nameEn} Vol. ${volume}` : `${nameEn} ${volume}`.trim();

/** ถอดชื่อเรื่องภาษาอังกฤษจากชื่อเล่ม (ตัด " Vol. 23" ท้ายออก) */
export const seriesEnOf = (titleEn: string) => String(titleEn ?? "").replace(/\s*Vol\.?\s*[\d.]+\s*$/i, "").trim();

/** เลขเล่มเรียงแล้ว → ช่วงสั้น ๆ: [1,2,3,5,6,9] → "1-3, 5-6, 9" */
export function volumeRangeText(nums: number[]): string {
  if (nums.length === 0) return "";
  const out: string[] = [];
  let start = nums[0], prev = nums[0];
  for (let i = 1; i <= nums.length; i++) {
    const cur = nums[i];
    if (cur !== prev + 1) { out.push(start === prev ? String(start) : `${start}-${prev}`); start = cur; }
    prev = cur;
  }
  return out.join(", ");
}

/**
 * สรุปเลขเล่มของทั้งเรื่อง — มีเล่มไหน ถึงเล่มไหน ขาดเล่มไหน
 * ขาด = จำนวนเต็มระหว่างเล่มแรกถึงเล่มสุดท้ายที่ไม่มีในคลัง (เล่ม .5 ไม่นับเป็นช่องว่าง)
 */
export function seriesVolumeSummary(volumes: unknown[]) {
  const nums: number[] = [];
  let specials = 0, unnumbered = 0;
  for (const v of volumes) {
    const raw = String(v ?? "").trim();
    const n = bookVolumeNum(raw);
    if (n !== null) nums.push(n); else if (raw) specials++; else unnumbered++;
  }
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const min = sorted.length ? sorted[0] : null;
  const max = sorted.length ? sorted[sorted.length - 1] : null;
  const missing: number[] = [];
  if (min !== null && max !== null) {
    const have = new Set(sorted);
    for (let i = Math.ceil(min); i <= Math.floor(max); i++) if (!have.has(i)) missing.push(i);
  }
  return { sorted, min, max, missing, specials, unnumbered };
}

/** ชื่อเล่มนี้จะเปลี่ยนตามชื่อเรื่องไหม (ขึ้นต้นด้วยชื่อเรื่องเดิม) */
export const titleFollowsSeries = (title: string, oldSeries: string) => !!oldSeries && String(title ?? "").startsWith(oldSeries);
