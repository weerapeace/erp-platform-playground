/** คนตัวละคร 3D ในผัง (โหมด Workflow + ชิ้น "คน" ในคลังวัตถุ) — pure ไม่มี three
 *  ภาพรอบตัว 12 มุม × มุมก้ม 4 ระดับ ถ่ายจากตัวละคร 3D ไว้ที่ public/flow-people (วิธีถ่ายใหม่: docs/warehouse-flow.md) */
import type { StageActorArt } from "./engine";
import type { FlowLook } from "@/lib/warehouse-flow-station";

const TURN = { yaws: 12, pitches: [0.22, 0.62, 1.02, 1.5], foot: [0.9258, 0.8551, 0.7283, 0.5309] };
/** ความสูงของกรอบภาพ (ม.) เมื่อคนในภาพสูง PERSON_H */
export const TURN_H = 1.85, PERSON_H = 1.6;
export const turnArt = (look: FlowLook): StageActorArt => ({ kind: "turn", url: `/flow-people/${look}.webp`, ...TURN });
