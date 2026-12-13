"use client";
/**
 * เสียงตอบรับจุดจ่ายงาน (ข้อเสนอ 3 · เจ้าของเลือก 2026-12-13) — ใช้ตัวเล่นเสียงกลาง components/sound-slot/player
 *   ok   = ติ๊ด-ติ๊ด ขึ้น (เบิกสำเร็จ)
 *   tick = ติ๊ดสั้น (อ่านป้าย/บัตรได้ รอขั้นต่อไป)
 *   bad  = บี๊บต่ำยาว 2 ที (ชุดถูกเบิกแล้ว / ไม่รู้จักบัตร / ผิดพลาด)
 * ไม่มีเสียง (เบราว์เซอร์ยังไม่ให้เล่น) = เงียบไป ไม่พัง · สีกะพริบทั้งจออยู่ในหน้า /station
 */
import { playTone } from "@/components/sound-slot/player";

export type StationBeep = "ok" | "tick" | "bad";

export function stationBeep(kind: StationBeep) {
  try {
    if (kind === "ok") { playTone(1, 990, 0, 0.09); playTone(1, 1480, 0.11, 0.14); }
    else if (kind === "tick") playTone(1, 1250, 0, 0.06, "sine", 0.18);
    else { playTone(1, 300, 0, 0.2, "square", 0.18); playTone(1, 240, 0.24, 0.26, "square", 0.18); }
  } catch { /* ไม่มีเสียงก็ไม่เป็นไร */ }
}
