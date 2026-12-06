/**
 * 📷 โยนรูปให้ AI — คำสั่ง + ตัวอ่านผล ของ "อ่านรูปหนังสือ" (ไฟล์ pure: ใช้ทั้ง API · หน้าจอ · โหมด prompt · เทสต์)
 *
 * ผู้ใช้ส่งรูปปก / รูปสันหนังสือบนชั้น / รูปหลายเล่มพร้อมกัน → AI บอกว่ามีเล่มอะไรบ้าง (ชื่อเรื่อง · ชุด · เล่มที่ · ผู้แต่ง)
 * พร้อมกรอบของแต่ละเล่มในรูป (box) ไว้ตัดเป็นรูปปกเมื่อเห็นหน้าปกเต็ม ๆ
 *
 * ผลลัพธ์เป็น "ร่าง" เสมอ — คนต้องตรวจแล้วกดบันทึกเอง (ไม่มีที่ไหนบันทึกจากผล AI ตรง ๆ)
 * คู่มือ: docs/book-library-import.md
 */
import { extractJsonObject } from "@/lib/ai-prompt-mode";

export const BOOK_PHOTO_KEY = "ai.book_photo";
export const BOOK_COVER_WEB_KEY = "ai.book_cover_web";
/** อ่านรูปละกี่เล่มสูงสุด (รูปชั้นหนังสือยาว ๆ) */
export const BOOK_PHOTO_MAX_BOOKS = 40;
/** ค่าใช้จ่ายโดยประมาณ (บาท) — บอกผู้ใช้ก่อนกด */
export const BOOK_PHOTO_THB = 0.1;   // gpt-4.1-mini + รูปละเอียด: ~0.05 (ปกเดียว) ถึง ~0.2 (ชั้นยาวหลายสิบเล่ม) · เปลี่ยนรุ่นที่ศูนย์ AI ได้
export const BOOK_COVER_WEB_THB = 0.5;

export type BookPhotoKind = "cover" | "spine";
/** กรอบในรูป เป็นสัดส่วน 0-1 ของความกว้าง/สูง: [ซ้าย, บน, กว้าง, สูง] */
export type BookBox = [number, number, number, number];

export type BookPhotoDraft = {
  title: string;
  series: string;
  volume: string;
  author: string;
  kind: BookPhotoKind;
  /** 0-1 · AI มั่นใจแค่ไหนว่าอ่านถูก */
  confidence: number;
  box: BookBox | null;
  /** รูปที่เท่าไร (เริ่ม 0) — ใช้ตอนวางผลหลายรูปจากโหมด prompt */
  photo: number;
};

export const BOOK_PHOTO_ROLE =
  "คุณคือผู้ช่วยลงทะเบียนหนังสือ/การ์ตูน/นิยาย อ่านรูปถ่ายแล้วบอกว่ามีหนังสือเล่มไหนบ้าง ตอบเป็น JSON เท่านั้น";

/** คำสั่งส่วนรายละเอียด — photos = จำนวนรูปที่แนบ (โหมด prompt แนบได้หลายรูปพร้อมกัน) */
export function bookPhotoAsk(photos = 1): string {
  return [
    photos > 1 ? `แนบรูปมา ${photos} รูป (รูปที่ 1 = photo 0, รูปที่ 2 = photo 1, …)` : "แนบรูปมา 1 รูป",
    "รูปอาจเป็น: หน้าปกเล่มเดียว · หน้าปกหลายเล่มวางเรียงกัน · สันหนังสือบนชั้น",
    "หาทุกเล่มที่อ่านชื่อได้ แล้วตอบ JSON รูปแบบ:",
    '{"books":[{"photo":0,"title":"ชื่อเรื่องตามที่พิมพ์บนเล่ม","series":"ชื่อชุด ถ้าเป็นหนังสือชุด","volume":"เลขเล่ม เช่น 12","author":"ผู้แต่ง ถ้าเห็นบนเล่ม","kind":"cover หรือ spine","confidence":0.9,"box":[ซ้าย,บน,กว้าง,สูง]}]}',
    "กฎ:",
    "- อ่านจากสิ่งที่เห็นในรูปเท่านั้น ห้ามเดาชื่อ/ผู้แต่ง/เลขเล่มที่มองไม่เห็น — ไม่เห็นให้เว้นว่าง \"\"",
    "- ชื่อภาษาไทยให้สะกดตามที่พิมพ์บนเล่มทุกตัวอักษร (รวมช่องว่าง/เครื่องหมาย)",
    "- หนังสือชุด: series = ชื่อชุดล้วน (ไม่มีคำว่า เล่ม/Vol.) และ volume = เลขล้วน",
    "- kind = \"cover\" เมื่อเห็นหน้าปกเต็มเล่ม · \"spine\" เมื่อเห็นแค่สัน",
    "- box = กรอบของเล่มนั้นในรูป เป็นสัดส่วน 0-1 ของความกว้าง/สูงรูป (ทศนิยม 3 ตำแหน่ง) · กรอบให้พอดีขอบปก ไม่ติดพื้นหลัง",
    "- confidence ต่ำ (ไม่เกิน 0.5) เมื่ออ่านไม่ชัด ภาพเบลอ หรือเลขเล่มไม่แน่ใจ",
    `- สูงสุด ${BOOK_PHOTO_MAX_BOOKS} เล่ม · ไม่เจอหนังสือเลยตอบ {"books":[]}`,
  ].join("\n");
}

const str = (v: unknown, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function toBox(v: unknown): BookBox | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const n = v.map((x) => Number(x));
  if (n.some((x) => !Number.isFinite(x))) return null;
  // บาง AI ตอบเป็นพิกเซลหรือเปอร์เซ็นต์ — เกิน 1 ทั้งชุด = ใช้ไม่ได้ (ไม่รู้ขนาดรูป) ยกเว้นดูเหมือนเปอร์เซ็นต์
  const scaled = n.every((x) => x <= 1.0001) ? n : n.every((x) => x <= 100) ? n.map((x) => x / 100) : null;
  if (!scaled) return null;
  const [x, y, w, h] = scaled.map(clamp01);
  if (w < 0.03 || h < 0.03) return null;
  return [x, y, Math.min(w, 1 - x), Math.min(h, 1 - y)];
}

/** เลขเล่มให้เหลือแต่ตัวเลข ("เล่ม 12" / "Vol.12" → "12") · ไม่มีเลข = ข้อความเดิม (เล่มพิเศษ) */
export function cleanVolume(v: unknown): string {
  const s = str(v, 30);
  const m = /(\d+(?:\.\d+)?)/.exec(s);
  return m ? m[1] : s;
}

/** ผล AI (object ที่แกะ JSON แล้ว) → ร่างที่ใช้ได้ · ตัดแถวไม่มีชื่อ/ชุดทิ้ง */
export function parseBookPhotoJson(out: unknown, photos = 1): BookPhotoDraft[] {
  const raw = Array.isArray((out as { books?: unknown })?.books) ? (out as { books: unknown[] }).books : [];
  return raw.slice(0, BOOK_PHOTO_MAX_BOOKS * Math.max(1, photos)).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const conf = Number(o.confidence);
    const photo = Math.floor(Number(o.photo));
    return {
      title: str(o.title, 300),
      series: str(o.series, 200).replace(/\s*(เล่ม|vol\.?|volume)\s*\d+(\.\d+)?\s*$/i, "").trim(),
      volume: cleanVolume(o.volume),
      author: str(o.author, 200),
      kind: (o.kind === "spine" ? "spine" : "cover") as BookPhotoKind,
      confidence: Number.isFinite(conf) ? clamp01(conf > 1 ? conf / 100 : conf) : 0.5,
      box: toBox(o.box),
      photo: Number.isFinite(photo) && photo >= 0 && photo < photos ? photo : 0,
    };
  }).filter((b) => b.title || b.series);
}

/** ข้อความที่ผู้ใช้วางกลับจาก ChatGPT/Gemini → ร่าง · อ่านไม่ออก = ข้อความ error */
export function parseBookPhotoText(text: string, photos = 1): { ok: true; drafts: BookPhotoDraft[] } | { ok: false; error: string } {
  const r = extractJsonObject(text);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, drafts: parseBookPhotoJson(r.value, photos) };
}

/**
 * ชื่อที่จะบันทึก — หนังสือชุดใช้แบบเดียวกับ "เพิ่มทั้งชุด" ("<ชุด> เล่ม N") ให้ทั้งชั้นเรียง/ค้นเหมือนกัน
 * ไม่ใช่ชุด = ชื่อเรื่องตามที่อ่านได้
 */
export function draftTitle(d: { title: string; series: string; volume: string }): string {
  const series = d.series.trim(), vol = d.volume.trim();
  if (series && vol) return `${series} เล่ม ${vol}`;
  return d.title.trim() || series;
}

/** เทียบชื่อแบบหลวม (ตัดช่องว่าง/เครื่องหมาย/ตัวพิมพ์) — ตรงกับที่ DB กันซ้ำด้วย lower(btrim(title)) แต่ใจกว้างกว่า */
export const normTitle = (s: string) => s.toLowerCase().replace(/[\s\-–—_.,:;!?'"“”‘’()[\]{}]/g, "");

/** หาเล่มที่มีในคลังแล้ว: ชื่อตรง หรือ ชุด+เล่มตรง */
export function findExisting<B extends { title: string; series: string; volume: string }>(
  d: { title: string; series: string; volume: string }, books: B[],
): B | null {
  const t = normTitle(draftTitle(d));
  const s = normTitle(d.series), v = d.volume.trim();
  for (const b of books) {
    if (t && normTitle(b.title) === t) return b;
    if (s && v && normTitle(b.series ?? "") === s && String(b.volume ?? "").trim() === v) return b;
  }
  return null;
}

/** หลายเล่มในรูป (เช่นรูปมีปกอื่นติดมา) → เล่มที่เป็นหน้าปก + มั่นใจสุด */
export function pickCoverDraft(drafts: BookPhotoDraft[]): BookPhotoDraft | null {
  const named = drafts.filter((d) => d.title || d.series);
  if (!named.length) return null;
  return [...named].sort((a, b) => (b.kind === "cover" ? 1 : 0) - (a.kind === "cover" ? 1 : 0) || b.confidence - a.confidence)[0];
}
