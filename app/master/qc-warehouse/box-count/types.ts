import type { QcBoxCount, QcBoxLine } from "@/lib/qc-box-count";
import type { WhBoxLine } from "@/lib/warehouse-layout";

/** กล่อง 1 ใบในโหมดจัดการสถานะ = กล่องจริงจากคลัง 3D + ร่างนับ (ถ้ามี) */
export type QcBoxView = {
  id: string; code: string;
  /** ชื่อที่โชว์ (ชื่อที่ตั้ง หรือรหัส) */
  name: string;
  stack_id: string | null; stackLabel: string; layer: number;
  /** ของในกล่องจริงตอนนี้ */
  contents: WhBoxLine[];
  /** ร่าง/ผลนับ (null = ยังไม่นับ) */
  count: QcBoxCount | null;
  /** รายการที่โชว์: ร่าง หรือ (ยังไม่นับ) ของในกล่องจริงเป็นรอตรวจ */
  lines: QcBoxLine[];
};
export type QcStackView = { id: string; label: string; boxes: QcBoxView[] };
