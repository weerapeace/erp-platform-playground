/**
 * 🚫 คำต้องห้าม — pure (มีเทสต์) · ใช้ทั้งเช็กข้ามร้าน (มิติ "คำต้องห้าม") · หน้าอัปเดตให้ตรง (เช็กก่อนส่ง + แทนคำ) · ตัวลงสินค้า
 * เจ้าของเลือก 2026-12-01 (ข้อ 6-10) · คลังคำ = ตาราง platform_banned_words (API /api/platform-catalog/banned-words)
 *
 *   ban   = คำที่ร้านแบน → ก่อนส่งขึ้นร้านต้องกดยืนยัน · avoid = คำที่เราไม่อยากใช้ → เตือนอย่างเดียว
 *   platforms ว่าง = ทุกร้าน · suggestion = คำแนะนำแทน (ปุ่ม "แทนด้วยคำแนะนำ")
 * การเทียบ: ไม่สนตัวพิมพ์เล็กใหญ่ · คำภาษาอังกฤษ/ตัวเลขล้วน = ต้องเป็นคำเต็ม (กัน "ori" ไปเจอใน "original") · คำไทย = เจอที่ไหนก็นับ
 */

export type BannedKind = "ban" | "avoid";
export type BannedWord = { id: string; word: string; kind: BannedKind; platforms: string[]; suggestion: string | null; note?: string | null };
export type WordHit = { word: string; kind: BannedKind; suggestion: string | null; where: string; count: number };

export const BANNED_KIND_LABEL: Record<BannedKind, string> = { ban: "ร้านแบน", avoid: "ไม่อยากใช้" };

/** คำนี้ใช้กับร้านนี้ไหม (platforms ว่าง = ทุกร้าน) */
export const wordAppliesTo = (w: Pick<BannedWord, "platforms">, platformCode: string | null | undefined): boolean =>
  !w.platforms.length || (!!platformCode && w.platforms.includes(platformCode));

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isLatin = (s: string) => /^[\x20-\x7E]+$/.test(s);

/** regex ของคำ 1 คำ (ภาษาอังกฤษ = คำเต็ม) */
export function wordRegex(word: string): RegExp | null {
  const w = word.trim();
  if (!w) return null;
  const body = escapeRe(w).replace(/\s+/g, "\\s+");
  return isLatin(w) ? new RegExp(`(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`, "gi") : new RegExp(body, "gi");
}

/** ตัดแท็ก HTML ออกก่อนเทียบ (รายละเอียดบางร้านเป็น HTML) */
export const plainForScan = (s: string | null | undefined): string =>
  String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

/** หาคำต้องห้ามในข้อความ — คืนทีละคำ (นับจำนวนครั้ง) */
export function findBannedWords(text: string | null | undefined, words: readonly BannedWord[], platformCode: string | null, where: string): WordHit[] {
  const plain = plainForScan(text);
  if (!plain.trim()) return [];
  const out: WordHit[] = [];
  for (const w of words) {
    if (!wordAppliesTo(w, platformCode)) continue;
    const re = wordRegex(w.word);
    if (!re) continue;
    const n = plain.match(re)?.length ?? 0;
    if (n) out.push({ word: w.word, kind: w.kind, suggestion: w.suggestion?.trim() || null, where, count: n });
  }
  return out;
}

/** แทนคำต้องห้ามด้วยคำแนะนำ (เฉพาะคำที่มีคำแนะนำ) — คืนข้อความใหม่ + คำที่แทนแล้ว · ใช้ได้กับ HTML (ไม่แตะในแท็ก) */
export function replaceBannedWords(text: string, hits: readonly Pick<WordHit, "word" | "suggestion">[]): { text: string; replaced: string[] } {
  let out = text;
  const replaced: string[] = [];
  for (const h of hits) {
    if (!h.suggestion) continue;
    const re = wordRegex(h.word);
    if (!re) continue;
    // แยกส่วนแท็ก HTML ออก แทนเฉพาะข้อความ
    const next = out.split(/(<[^>]*>)/).map((part) => (part.startsWith("<") ? part : part.replace(re, h.suggestion as string))).join("");
    if (next !== out) { replaced.push(h.word); out = next; }
  }
  return { text: out, replaced };
}

/** รวมคำที่เจอหลายที่ → ข้อความสั้น "ดีที่สุด (ชื่อ), ของแท้ 100% (รายละเอียด ×2)" */
export function hitsText(hits: readonly WordHit[]): string {
  return hits.map((h) => `"${h.word}" (${h.where}${h.count > 1 ? ` ×${h.count}` : ""})`).join(", ");
}

/**
 * ชุดคำเริ่มต้นให้กดเพิ่มทีละคำ (ข้อ 9) — เป็นแค่คำแนะนำจากกฎทั่วไปของร้านค้าออนไลน์ไทย ต้องตรวจกับกฎร้านจริงเอง
 * ไม่เพิ่มเข้าคลังเองอัตโนมัติ
 */
export const STARTER_WORDS: { word: string; kind: BannedKind; suggestion: string | null; why: string }[] = [
  { word: "ดีที่สุด", kind: "ban", suggestion: "คุณภาพดี", why: "คำโฆษณาเกินจริง (เทียบไม่ได้)" },
  { word: "อันดับ 1", kind: "ban", suggestion: "ขายดี", why: "อ้างอันดับโดยไม่มีหลักฐาน" },
  { word: "ที่สุดในโลก", kind: "ban", suggestion: null, why: "คำโฆษณาเกินจริง" },
  { word: "ถูกที่สุด", kind: "ban", suggestion: "ราคาคุ้มค่า", why: "อ้างราคาเทียบร้านอื่น" },
  { word: "งานก๊อป", kind: "ban", suggestion: null, why: "สินค้าเลียนแบบ — ร้านแบน" },
  { word: "เกรดมิเรอร์", kind: "ban", suggestion: null, why: "สินค้าเลียนแบบ — ร้านแบน" },
  { word: "replica", kind: "ban", suggestion: null, why: "สินค้าเลียนแบบ — ร้านแบน" },
  { word: "เลียนแบบ", kind: "ban", suggestion: null, why: "สินค้าเลียนแบบ — ร้านแบน" },
  { word: "รักษาโรค", kind: "ban", suggestion: null, why: "อ้างสรรพคุณทางการแพทย์" },
  { word: "หายขาด", kind: "ban", suggestion: null, why: "อ้างสรรพคุณทางการแพทย์" },
  { word: "ของแท้ 100%", kind: "avoid", suggestion: "สินค้าลิขสิทธิ์แท้จากแบรนด์", why: "บางร้านให้ระบุแบบมีหลักฐาน" },
  { word: "ราคาถูก", kind: "avoid", suggestion: "ราคาคุ้มค่า", why: "ภาพลักษณ์แบรนด์" },
  { word: "ลดราคา", kind: "avoid", suggestion: null, why: "ราคาโปรตั้งในระบบร้าน ไม่ควรเขียนในชื่อ" },
  { word: "ส่งฟรี", kind: "avoid", suggestion: null, why: "เงื่อนไขส่งฟรีเปลี่ยนตามโปรร้าน" },
];
