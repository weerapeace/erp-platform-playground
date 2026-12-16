/**
 * 📱 หน้าแพ็คแบบมือถือ (เจ้าของเลือก 2026-12-16 ข้อเสนอ 1-4) — กติกาที่ไม่ผูกหน้าจอ เทสต์ได้
 *   - vibratePattern: สั่นแบบไหนต่อเสียง (ถูก = สั้น · เสร็จ = 2 จังหวะ · เตือน = กลาง · ผิด = ยาว 2 ครั้ง)
 *   - queueUrgency / urgentFirst: ออเดอร์ด่วนขึ้นก่อนในคิวมือถือ (Instant → เลยกำหนด → ส่งวันนี้ → ที่เหลือ ตามลำดับเดิม)
 * ⚠️ iPhone ไม่รองรับการสั่นจากเว็บ (navigator.vibrate ไม่มี) — เงียบไปเอง ไม่ error
 */
import type { PackSound } from "@/lib/packing-sound";

/** รูปแบบการสั่น (มิลลิวินาที) ต่อเสียง · null = ไม่สั่น */
export function vibratePattern(k: PackSound): number | number[] | null {
  switch (k) {
    case "ok": return 35;
    case "done": return [40, 60, 40];
    case "warn": case "dup": case "special": return 120;
    case "error": case "cancelled": case "over": case "urgent": return [200, 80, 200];
    default: return null;
  }
}

export type QueueUrgency = "instant" | "late" | "today" | null;
const RANK: Record<Exclude<QueueUrgency, null>, number> = { instant: 0, late: 1, today: 2 };

/** ความด่วนของแถวคิว — ใช้ผลที่หน้าคำนวณไว้แล้ว (isAlarmCarrier / shipDue ของกลาง) */
export function queueUrgency(isInstant: boolean, due: string): QueueUrgency {
  if (isInstant) return "instant";
  if (due === "late") return "late";
  if (due === "today") return "today";
  return null;
}

/** เรียงให้ด่วนขึ้นก่อน โดยคงลำดับเดิมในกลุ่มเดียวกัน (stable) */
export function urgentFirst<T>(rows: T[], urgencyOf: (r: T) => QueueUrgency): T[] {
  return rows
    .map((r, i) => ({ r, i, u: urgencyOf(r) }))
    .sort((a, b) => (a.u ? RANK[a.u] : 9) - (b.u ? RANK[b.u] : 9) || a.i - b.i)
    .map((x) => x.r);
}

/** ตัวเลขสรุปบนหัวคิวมือถือ */
export function queueCounts(us: QueueUrgency[]): { total: number; urgent: number } {
  return { total: us.length, urgent: us.filter((u) => u === "instant" || u === "late").length };
}
