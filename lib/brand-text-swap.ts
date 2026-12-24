/**
 * เปลี่ยนชื่อแบรนด์ในข้อความ/แฮชแท็ก (แก้เฉพาะ "ชื่อ" ไม่แต่งเนื้อหาใหม่) — คู่มือ docs/content-brand-change.md
 *   "Pixie Dustie" → "Louis Montini" · "#PixieDustie" → "#LouisMontini" · "#pixie_dustie" → "#Louis_Montini"
 * ไม่แตะ: ลิงก์ · โดเมน · @บัญชี (เปลี่ยนแล้วจะเสีย/ชี้ผิดคน) · คำที่ชื่อแบรนด์เป็นแค่ส่วนหนึ่งของคำอื่น
 */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const KEEP = "https?:\\/\\/\\S+|@[\\w.]+|[\\w-]+(?:\\.[\\w-]+)*\\.(?:com|net|org|shop|store|co|th|me|io|app|ly)(?![\\w])\\S*";

/** ชื่อที่ใช้แทนคำได้ — ชื่อสั้นเกินไป หรือชื่อรวม ๆ อย่าง "อื่นๆ" ไม่ใช้ */
export function isSwappableBrand(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  return n.length >= 3 && !/^(อื่น|other)/i.test(n);
}

export function swapBrandText(text: string | null | undefined, from: string | null | undefined, to: string | null | undefined): string {
  const src = text ?? "";
  if (!src || !isSwappableBrand(from) || !isSwappableBrand(to)) return src;
  const words = from!.trim().split(/[\s_-]+/).filter(Boolean).map(esc);
  const toWords = to!.trim().split(/\s+/);
  const re = new RegExp(`(${KEEP})|(^|[^A-Za-z0-9_])(${words.join("[\\s_-]*")})(?![A-Za-z0-9]|\\.[A-Za-z]{2})`, "gi");
  return src.replace(re, (all, keep: string | undefined, pre: string | undefined, hit: string | undefined) => {
    if (keep || !hit) return all;
    const sep = /_/.test(hit) ? "_" : pre === "#" || (words.length > 1 && !/[\s-]/.test(hit)) ? "" : " ";
    return `${pre ?? ""}${toWords.join(sep)}`;
  });
}

/** แฮชแท็ก: เปลี่ยนชื่อแล้วตัดตัวซ้ำ (กรณีมีแท็กของแบรนด์ใหม่อยู่ก่อน) */
export function swapBrandHashtags(tags: string | null | undefined, from: string | null | undefined, to: string | null | undefined): string {
  const src = tags ?? "";
  const next = swapBrandText(src, from, to);
  if (next === src) return src;
  const seen = new Set<string>();
  return next.replace(/#[^\s#]+[ \t]*/g, (m) => { const k = m.trim().toLowerCase(); if (seen.has(k)) return ""; seen.add(k); return m; }).trimEnd();
}
