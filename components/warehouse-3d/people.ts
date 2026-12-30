/** คนตัวละคร 3D ในผัง (โหมด Workflow + ชิ้น "คน" ในคลังวัตถุ) — pure ไม่มี three
 *  ภาพรอบตัว 12 มุม × มุมก้ม 4 ระดับ ถ่ายจากตัวละคร 3D ไว้ที่ public/flow-people (วิธีถ่ายใหม่: docs/warehouse-flow.md) */
import type { StageActorArt } from "./engine";
import type { FlowLook } from "@/lib/warehouse-flow-station";
import { PERSON_PIC, type PersonLook } from "@/lib/warehouse-people";
import type { PersonClip } from "@/lib/warehouse-catalog";

const TURN = { yaws: 12, pitches: [0.22, 0.62, 1.02, 1.5], foot: [0.9258, 0.8551, 0.7283, 0.5309] };
/** ความสูงของกรอบภาพ (ม.) เมื่อคนในภาพสูง PERSON_H */
export const TURN_H = 1.85;
/** ตัวที่มีโมเดลจริงขยับได้ (<ตัว>-<ท่า>.glb): สูง 8.56 หน่วย = 1.6 ม. · unit คิดต่อความสูงชิ้น 1 ม. */
const RIG_TALL = 8.56, STAND_H = 1.6;
export const rigArt = (p: { look: PersonLook; clip: PersonClip; h: number }): StageActorArt => ({ kind: "rig", url: `/flow-people/${p.look}-${p.clip}.glb`, unit: STAND_H / RIG_TALL / p.h });
/** พนักงานประจำที่ (ข้อมูลที่ตัววาดต้องใช้) · own = ลิงก์แผ่นภาพรอบตัวของตัวละครที่เจ้าตัวแต่งไว้ */
export type StagePerson = { label: string; look: PersonLook; own?: string | null };
/** ตัวละครของพนักงาน: ของตัวเอง = ภาพถ่ายรอบตัว (ยังไม่ขยับ) · อื่น ๆ = โมเดลขยับได้ */
export const staffActor = (p: StagePerson, clip: PersonClip): { h: number; art: StageActorArt } => (p.own ? { h: TURN_H, art: { kind: "turn", url: p.own, yaws: PERSON_PIC.yaws, pitches: [0.2], foot: [PERSON_PIC.foot] } } : { h: STAND_H, art: rigArt({ look: p.look, clip, h: STAND_H }) });
/** ป้ายชื่อเหนือหัว (ม. จากพื้น) */
export const TAG_Z = { work: 1.9, sew: 1.58, own: 2.05 } as const;
export const turnArt = (look: FlowLook): StageActorArt => ({ kind: "turn", url: `/flow-people/${look}.webp`, ...TURN });
