/** ตัวช่วยเล็กของการ์ด/สลักที่หน้ารายการใช้ (ชื่อที่จะสลัก · ป้ายสถานะการ์ด)
 *  แยกจาก lib/gift-card-design เพื่อให้หน้ารายการไม่ลากตัววาดการ์ด + lib/photo-fx มาด้วย · โค้ดเดิม import จาก gift-card-design ได้เหมือนเดิม */
const THAI_RE = /[฀-๿]/;

/** ชื่อที่จะสลัก (ส่งต่อไปคำสั่งสลักชื่อ) — "สลักชื่อ : KORN" → "KORN" · ชื่อล้วน → ทั้งบรรทัด */
export function extractEngraveText(note: string | null | undefined): string {
  const s = (note ?? "").trim();
  if (!s) return "";
  const quoted = s.match(/["“”'‘’]([^"“”'‘’]{1,40})["“”'‘’]/);
  if (quoted) return quoted[1].trim();
  const m = s.match(/(?:สลัก(?:ชื่อ)?|สลีก(?:ชื่อ)?|ปั๊ม(?:ชื่อ)?|ปั้ม(?:ชื่อ)?|ปัก(?:ชื่อ)?|พิมพ์(?:ชื่อ|คำว่า|ว่า)?|ใส่ชื่อ(?:ว่า)?|ชื่อ)\s*(?:คำว่า|ว่า)?\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9 .&'’\-_\p{Extended_Pictographic}️]{0,30})/u);
  if (m) return m[1].trim();
  const first = s.split(/\n/)[0].trim();
  if (!THAI_RE.test(first)) return first.slice(0, 40);
  // "jay(ตัวพิมพ์เล็กทั้งหมด)" → "jay"
  return first.match(/^([A-Za-z0-9][A-Za-z0-9 .&'’\-_]{0,30}?)\s*[(（]/)?.[1].trim() ?? "";
}

/** ป้ายสถานะการ์ด */
export function cardStatus(c: { printed_at?: string | null; hand_written_at?: string | null } | null | undefined): { key: "none" | "draft" | "printed" | "written"; label: string; label_en: string; tone: "danger" | "accent" | "success" } {
  if (!c) return { key: "none", label: "ยังไม่เขียน", label_en: "Not written", tone: "danger" };
  if (c.hand_written_at) return { key: "written", label: "เขียนมือแล้ว", label_en: "Hand-written", tone: "success" };
  if (c.printed_at) return { key: "printed", label: "พิมพ์แล้ว", label_en: "Printed", tone: "success" };
  return { key: "draft", label: "ร่างไว้", label_en: "Draft", tone: "accent" };
}
