/**
 * สตูดิโอขยับรูปวาด — ชนิดข้อมูลกลาง (คู่มือ docs/puppet2d.md)
 *   พิกัดทุกตัว = พิกเซลของแผ่นงาน (หลังย่อ) · มุม = องศา ตามเข็มนาฬิกาเป็นบวก (แกน y ชี้ลง)
 */
export type Pt = { x: number; y: number };

/** joint = ข้อต่อที่จับดัดได้ · sway = ผม/กระโปรง พลิ้วตามเอง */
export type BoneKind = "joint" | "sway";
export type Bone = {
  id: string; name: string; name_en: string;
  parent: string | null; kind: BoneKind;
  /** จุดหมุน */ x: number; y: number;
  /** ปลายกระดูก (จุดที่จับลาก) */ tx: number; ty: number;
  /** sway: องศาที่แกว่งเอง */ amp?: number;
};

export type LayerRole = "none" | "eye" | "mouth" | "brow";
export type FaceKey = "normal" | "smile" | "closed" | "open" | "angry" | "surprise";

export type PuppetLayer = {
  id: string; name: string;
  /** รูปของชั้น (คลังรูปแยก · ตัด/แก้รูป = src ใหม่เสมอ → ย้อนกลับได้) */
  src: string;
  left: number; top: number; w: number; h: number;
  opacity: number; hidden?: boolean; locked?: boolean;
  groupId?: string | null; groupName?: string | null;
  role: LayerRole;
  /** โชว์เฉพาะสีหน้านี้ (ไม่ใส่ = ทุกสีหน้า) */
  face?: FaceKey | null;
  /** กระดูกที่ชั้นนี้ขยับตาม · 1 ตัว = ตามทั้งชิ้น · หลายตัว = งอตามกระดูกที่ใกล้ */
  bones: string[];
};

export type Key = { t: number; v: number };
export type FaceMark = { t: number; face: FaceKey };
/** ช่องของไทม์ไลน์: id กระดูก · "@x" / "@y" = เลื่อนทั้งตัว */
export type Tracks = Record<string, Key[]>;

/** การ์ดท่าที่ต่อกัน: เริ่มที่วินาที t ยาวไปจนถึงการ์ดถัดไป (ใบสุดท้าย = จบรอบ) · จังหวะจริงอยู่ใน tracks */
export type SeqStep = { id: string; pose: string; t: number };
/** คำพูด: กล่องคำพูด + ปากขยับ */
export type Say = { id: string; t: number; dur: number; th: string; en: string };
/** เสียงพูด: ไฟล์ใน R2 + ความดังทุก 1/VOICE_HZ วินาที (0-1) → ปากอ้าตามเสียง */
export type Voice = { key: string; name: string; at: number; dur: number; volume: number; level: number[] };
export const VOICE_HZ = 20;
/** ชุดที่ส่งขึ้นเว็บร้านล่าสุด (เซิร์ฟเวอร์เป็นคนเขียนเท่านั้น) */
export type PuppetPub = { ref: string; ver: number; at: string };
/** รูปของทุกชั้น */
export type Srcs = Map<string, HTMLCanvasElement>;

export type PuppetDoc = {
  v: 1;
  w: number; h: number;
  layers: PuppetLayer[];   // ตัวแรก = ล่างสุด
  bones: Bone[];
  dur: number; speed: number;
  tracks: Tracks; faces: FaceMark[];
  autoSway: boolean; autoBlink: boolean;
  /** ตำแหน่งตาแต่ละข้าง (คิดจากชั้นที่เป็นตา) */
  eyes: { x: number; y: number; w: number; h: number }[];
  seq?: SeqStep[]; says?: Say[]; voice?: Voice | null; pub?: PuppetPub | null;
};

export const DUR_MIN = 0.5, DUR_MAX = 30;
export const FACES: { key: FaceKey; th: string; en: string }[] = [
  { key: "normal", th: "ปกติ", en: "Normal" }, { key: "smile", th: "ยิ้ม", en: "Smile" },
  { key: "closed", th: "หลับตา", en: "Eyes closed" }, { key: "open", th: "อ้าปาก", en: "Mouth open" },
  { key: "angry", th: "โกรธ", en: "Angry" }, { key: "surprise", th: "ตกใจ", en: "Surprised" },
];
