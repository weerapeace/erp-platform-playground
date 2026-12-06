// ============================================================
// ข้อความการ์ดสำเร็จรูป — กติกาเลือกใช้ (สเปก 6 ธ.ค. 1.7 · เจ้าของเลือก 2026-12-06)
//   - เลือกแล้ว "แทนที่" หรือ "ต่อท้าย" ข้อความเดิม (ข้อความเดิมว่าง = แทนที่เลย)
//   - ตัวแปร {ชื่อลูกค้า} เติมชื่อจากออเดอร์ · ไม่มีชื่อ = ตัดออก + เตือน (missingName)
//   - เรียงข้อที่ใช้บ่อยขึ้นก่อน (นับในเครื่อง) · ค้นได้ · ข้อความยาวเกิน = เตือนว่าอาจล้นช่องบนการ์ด
// ใช้ที่: กล่องการ์ดในคำสั่งพิเศษ (app/order-ops/command-boxes CardPhrasePicker) + หน้าเขียนการ์ดไม่ผูกออเดอร์
// ตั้งข้อความ: หน้าตั้งค่า › ข้อความสำเร็จรูป (order_ops_options kind card_phrase · value = กลุ่ม)
// ============================================================

export const CUSTOMER_TOKEN = "{ชื่อลูกค้า}";
const TOKEN_RE = /\{\s*ชื่อลูกค้า\s*\}/g;
/** เกินนี้ = เตือน "อาจล้นช่องข้อความบนการ์ด" (การ์ด A6 ตัวอักษรปกติ ~ 6 บรรทัด × 25 ตัว) */
export const CARD_MESSAGE_SOFT_MAX = 150;
export const CARD_MESSAGE_SOFT_LINES = 7;

export type PhraseMode = "replace" | "append";

/** ใส่ชื่อลูกค้าแทน {ชื่อลูกค้า} · ไม่มีชื่อ = ตัดตัวแปรออก (เก็บช่องว่างให้เรียบร้อย) */
export function fillCustomerName(phrase: string, customerName?: string | null): { text: string; missingName: boolean } {
  if (!TOKEN_RE.test(phrase)) return { text: phrase, missingName: false };
  TOKEN_RE.lastIndex = 0;
  const name = (customerName ?? "").trim();
  if (name) return { text: phrase.replace(TOKEN_RE, name), missingName: false };
  const text = phrase.replace(TOKEN_RE, "").replace(/[ \t]{2,}/g, " ").replace(/ +([,.!?…])/g, "$1").replace(/^[ \t]+|[ \t]+$/gm, "");
  return { text, missingName: true };
}

/** ข้อความหลังเลือกใช้ข้อความสำเร็จรูป */
export function applyCardPhrase(current: string, phrase: string, mode: PhraseMode, customerName?: string | null): { text: string; missingName: boolean } {
  const filled = fillCustomerName(phrase, customerName);
  const cur = current.replace(/\s+$/, "");
  if (mode === "replace" || !cur.trim()) return filled;
  return { text: `${cur}\n${filled.text}`, missingName: filled.missingName };
}

/** ข้อความยาวจนอาจล้นช่องบนการ์ด */
export function cardMessageTooLong(text: string): boolean {
  const t = text.trim();
  return t.length > CARD_MESSAGE_SOFT_MAX || t.split("\n").length > CARD_MESSAGE_SOFT_LINES;
}

/** เรียงข้อที่ใช้บ่อยก่อน (เท่ากัน = ตามลำดับที่ตั้งไว้) + กรองคำค้น */
export function rankPhrases<T extends { id: string; label: string; sort_order: number }>(rows: T[], usage: Record<string, number>, q = ""): T[] {
  const qq = q.trim().toLowerCase();
  return rows
    .filter((r) => !qq || r.label.toLowerCase().includes(qq))
    .slice()
    .sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0) || a.sort_order - b.sort_order);
}

// ── นับการใช้ในเครื่องนี้ (localStorage) — ไม่ต้องมีตารางใหม่ ──
const USE_KEY = "order-ops-card-phrase-use";
export function readPhraseUsage(): Record<string, number> {
  try { const v = JSON.parse(localStorage.getItem(USE_KEY) ?? "{}"); return v && typeof v === "object" ? v as Record<string, number> : {}; } catch { return {}; }
}
export function bumpPhraseUsage(id: string): Record<string, number> {
  const u = readPhraseUsage();
  u[id] = (u[id] ?? 0) + 1;
  try { localStorage.setItem(USE_KEY, JSON.stringify(u)); } catch { /* ปิด storage = ไม่นับ */ }
  return u;
}
