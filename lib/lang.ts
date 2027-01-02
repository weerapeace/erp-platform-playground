// ============================================================
// ภาษา (i18n core) — ไม่ผูก React เพื่อให้ฟังก์ชัน label นอก component ใช้ได้ด้วย
// เก็บใน localStorage + แจ้ง listeners ตอนเปลี่ยน
// ============================================================
export type Lang = "th" | "en";
const KEY = "erp-lang";

let current: Lang = "th";
const listeners = new Set<(l: Lang) => void>();

export function getLang(): Lang { return current; }

/** คุกกี้ erp-lang = ให้ API ฝั่งเซิร์ฟเวอร์ตอบข้อความภาษาเดียวกัน (lib/lang-server reqT) · จำต่อเครื่อง 1 ปี */
function writeCookie(l: Lang): void {
  try { if (typeof document !== "undefined") document.cookie = `${KEY}=${l}; path=/; max-age=31536000; samesite=lax`; } catch { /* ignore */ }
}

export function initLang(): Lang {
  try { const s = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null; if (s === "en" || s === "th") current = s; } catch { /* ignore */ }
  writeCookie(current);
  return current;
}

export function setLang(l: Lang): void {
  current = l;
  try { if (typeof localStorage !== "undefined") localStorage.setItem(KEY, l); } catch { /* ignore */ }
  writeCookie(l);
  listeners.forEach((fn) => fn(l));
}

export function subscribeLang(fn: (l: Lang) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** แปลตรงจุด: tr("ไทย", "English") — ใช้ในฟังก์ชันนอก React */
export function tr(th: string, en: string): string { return current === "en" ? en : th; }

/**
 * ฝั่งเซิร์ฟเวอร์: เรียกฟังก์ชันของกลางที่ใช้ tr() (ตัวตรวจค่า/ข้อความ error ใน lib) ให้ตอบเป็นภาษาของผู้เรียก
 *   const c = runInLang(reqLang(request), () => cleanTheme(body));
 * ⚠️ fn ต้องเป็นแบบ sync เท่านั้น (ห้าม async) — คืนภาษาเดิมทันทีก่อน request อื่นได้ทำงาน จึงไม่ปนกันข้ามคน
 */
export function runInLang<T>(lang: Lang, fn: () => T): T {
  const before = current;
  current = lang;
  try { return fn(); } finally { current = before; }
}
