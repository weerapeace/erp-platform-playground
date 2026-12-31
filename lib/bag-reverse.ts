/**
 * 👜 แกะแพทเทิร์นจากกระเป๋าใบจริง — กติกาชิ้น ตะเข็บ และขนาด (สูตรบริสุทธิ์ ไม่มีหน้าจอ)
 *   เจ้าของสั่ง 2026-12-30 (แบบ A + ข้อเสนอ 1–7): ถ่ายใบจริง + วัดขนาด → ดัดกระเป๋า 3 มิติให้ตรง → ได้ชิ้นแพทเทิร์น + วิธีเย็บครบ
 *
 *   ไฟล์นี้ = ชนิดข้อมูล ตัวตรวจ และสูตรของทรง "ซองฝาปิด" (flapModel) · ทรงอื่น lib/bag-reverse-shapes · ช่องที่เพิ่มเอง lib/bag-reverse-pockets · ค่าตั้งต้นแต่ละทรง lib/bag-reverse-kinds
 *   หน้าจอเรียกผ่าน modelFor / reverseToProject ใน lib/bag-reverse-shapes เสมอ (เลือกสูตรตาม state.shape ให้เอง)
 *
 *   ReverseState = ทุกอย่างของงานแกะ 1 ใบ เก็บใน pattern_projects.template.reverse (ไม่มีตารางใหม่)
 *     P = ขนาดทั้งใบ (ทุกชิ้นรวมซับในตาม) · E = ค่าที่ดัดเฉพาะชิ้น · link = ซับในตามผ้านอก · off = กลุ่มชิ้นที่เอาออก
 *     hw/hz/mold/mat = อะไหล่: แบบ · ขนาดจริง (มม.) · โมเดล 3 มิติจากคลัง · วัตถุดิบ ERP
 *     cut = ค่าเผื่อเย็บที่ช่างแก้ต่อตะเข็บ (ซม. · ไม่มี = ค่าแนะนำ) เปลี่ยนเส้นตัดของทุกชิ้นในตะเข็บนั้น
 *     shots = รูปถ่ายใบจริงต่อมุม · sure = ขนาดที่วัดจริงแล้ว · ok = ตะเข็บที่ช่างยืนยันแล้ว
 *   flapModel(get) = ตัวคิดรูปชิ้น ความยาวขอบ จุดดัด และรายการตะเข็บ จากค่าล่าสุดเสมอ
 *   flapToProject = แปลงเป็นชิ้น + ตะเข็บของกระดานแพทเทิร์น (รหัสขึ้นต้น rv_ → ส่งซ้ำ = แทนที่เฉพาะชุดนี้)
 *
 * หน่วย ซม. · แกน y ชี้ขึ้น (กระดานแพทเทิร์น y ชี้ลง — กลับให้ตอนแปลง)
 * ใช้ที่: components/bag-reverse · app/api/pattern-projects/[id] · เทสต์ lib/__tests__/bag-reverse.test.ts · คู่มือ docs/bag-reverse.md
 */
import type { PNode, Pt, Shape } from "@/lib/pattern-shape";
import type { ProjectPiece } from "@/lib/pattern-project";
import { bindingPlan } from "@/lib/pattern-bagparts";
import { pieceEdges, rangedSide, type Seam, type SeamKind, type SeamSide } from "@/lib/pattern-seams";
import { FINISH_ALLOW, FINISH_KEYS, FINISH_NAME, MAX_POCKETS, POCKET_LIM, POCKET_NAME, SHAPES, X_LIM, type Finish, type Pocket, type PocketKind, type ShapeKey, type XKey } from "@/lib/bag-reverse-kinds";
import { LIGHT_DEFAULT, OLD_ZIP, ZIP_KIND, ZIP_METAL, cleanLight, cleanSkins, skinSummary, zipName, zipSize, type PieceSkin, type SkinSlot } from "@/lib/bag-reverse-look";
import type { LookLight } from "@/lib/bag-look";
import { addonText, cleanAddons, type Addon } from "@/lib/bag-reverse-addon-kinds";
import { cleanSteps, newSteps, stepsTouched, type Op, type StepState } from "@/lib/bag-reverse-steps";
import { ENDS, HEADS, HW_LIB, MAKES, PULLS, STITCHES, STRAPS, TEETH, endOf, headOf, strapLook, twoHeads, type HwLib } from "@/lib/bag-reverse-library";
export { ZIP_KIND };

/** ข้อความ 2 ภาษา [ไทย, อังกฤษ] — หน้าจอเรียก t(...x) */
export type L2 = [string, string];
export type PlateId = "F" | "B" | "LF" | "LB";
export type EditId = PlateId | "G" | "LG" | "FO" | "FI";
/** ชิ้นคงที่ · Q1–Q9 = ช่องที่เพิ่มเอง */
export type FixedPiece = EditId | "PB" | "BN" | "LP" | "ZF" | "ZB" | "LZ" | "SP" | "HD" | "IN";
export type PieceId = FixedPiece | `Q${number}` | `W${number}`;
/** A1, A2 … = อะไหล่ที่วางเอง */
export type AddId = `A${number}`;
export type PartId = PieceId | "TR" | AddId;
export type GroupId = "lin" | "flap" | "gus" | "pock" | "bind" | "loop" | "hand";
export type EdgeKey = "side" | "top" | "front" | "back" | "ends" | "zip" | "lab" | "clo" | "mid" | "all" | "hand" | "adset" | "adsew" | `q${number}`;
export type Fabric = "nylon" | "canvas" | "pu";
export type HwSlot = "zip" | "clo" | "lab" | "pull" | "strap";
export type MatSlot = HwSlot | "ring" | "bind" | "outer" | "lining";
export type MoldSlot = "clo" | "lab" | "pull" | "ring";
export type ShotKey = "front" | "back" | "side" | "bottom" | "top" | "inside" | "lining";
export type SizeKey = "W" | "H" | "D" | "F";
export type EditValues = Record<string, number>;
export type HwSizes = { zipL: number; /** เบอร์ซิป 3 / 5 / 8 / 10 */ zipS: number; labW: number; labH: number; cloW: number; cloH: number; stop: number; ring: number; strapW: number; strapL: number };
export type MatRef = { id: string; code: string; name: string; image: string | null };
/** เลื่อน (มม.) และหมุน (องศา) จากจุดติดปกติ — ไม่มีช่อง = 0 · สูตร lib/bag-reverse-pose */
export type Pose = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number };
/** อะไหล่ประจำใบที่ปรับ 3 แกนได้ */
export type PoseSlot = "lab" | "clo" | "ring";
export type Mold = { ref: string; name: string; mm: number; rot: number };
export type Shot = { key: string; x: number; y: number; s: number; o: number };
export type SeamOk = { by: string; at: string; note?: string; /** วิธีเย็บ+ค่าเผื่อตอนยืนยัน — เปลี่ยนไปแล้ว = ต้องยืนยันใหม่ */ sig?: string };
export type ReverseState = {
  v: 1;
  P: Record<SizeKey, number>;
  E: Record<EditId, EditValues>;
  link: Record<"F" | "B" | "G" | "FO", boolean>;
  off: Partial<Record<GroupId, true>>;
  fab: Fabric; soft: number; fill: number;
  hw: { zip: string; clo: string; lab: string; strap: string; pull: string; /** สีโลหะของหัวซิปและฟันโลหะ */ zf: string; zy: number; lx: number; ly: number; cy: number } & HwLib;
  /** วิธีเย็บที่เลือกแทนแบบเดิม ต่อตะเข็บ (คลัง lib/bag-reverse-library) */ alt: Record<string, string>;
  hz: HwSizes;
  col: { body: string; bind: string; lining: string; zip: string; strap: string; label: string };
  text: string;
  mold: Partial<Record<MoldSlot, Mold>>;
  mat: Partial<Record<MatSlot, MatRef>>;
  /** ท่าของอะไหล่ประจำใบในภาพ 3 มิติ */ pose: Partial<Record<PoseSlot, Pose>>;
  shots: Partial<Record<ShotKey, Shot>>;
  sure: Partial<Record<SizeKey | XKey, true>>;
  cut: Record<string, number>;
  ok: Record<string, SeamOk>;
  /** ทรงกระเป๋า (ข้อมูลเก่าไม่มีช่องนี้ = ซองฝาปิด) */ shape: ShapeKey;
  /** ค่าเฉพาะทรง (ซม.) */ X: Partial<Record<XKey, number>>;
  /** วิธีเก็บขอบเมื่อไม่ใช้กุ๊น (กุ๊นอยู่ = off.bind ไม่มี) */ fin: Exclude<Finish, "bind">;
  /** ช่องที่เพิ่มเอง */ pk: Pocket[];
  /** อะไหล่ที่วางเอง (สูตร lib/bag-reverse-addons) */ ad: Addon[];
  /** ผิวแยกส่วน (ไม่มี = ตามเนื้อผ้า) */ skin: Partial<Record<SkinSlot, PieceSkin>>;
  /** แสงในภาพ 3 มิติ */ light: LookLight;
  /** ขั้นตอนการทำที่ช่างแก้ */ st: StepState;
  /** รุ่นใน ERP ที่ใช้เริ่ม */ from: { id: string; code: string; name: string } | null;
};

/** แถบบนของชิ้นหลังที่เป็นของฝา (ฝาเย็บต่ำกว่าปาก) */
export const BACK_TAB = 1.6;
export const EDIT_BASE: Record<EditId, EditValues> = (() => {
  const plate = () => ({ wt: 0, wb: 0, h: 0, bl: 0, r: 0, rt: 0 }), gus = () => ({ len: 0, dt: 0, db: 0 }), flap = () => ({ w: 0, len: 0, r: 0 });
  return { F: plate(), B: plate(), LF: plate(), LB: plate(), G: gus(), LG: gus(), FO: flap(), FI: flap() };
})();
const cloneEdits = (): Record<EditId, EditValues> => JSON.parse(JSON.stringify(EDIT_BASE)) as Record<EditId, EditValues>;
export const newReverse = (shape: ShapeKey = "flap"): ReverseState => { const d = SHAPES[shape]; return {
  v: 1, P: { ...d.P }, E: cloneEdits(), link: { F: true, B: true, G: true, FO: true }, off: d.fin === "bind" ? {} : { bind: true },
  fab: d.fab, soft: d.soft, fill: d.fill,
  hw: { zip: "coil", clo: "velcro", lab: "pu", strap: "cord", pull: "cord", zf: "silver", zy: 0, lx: 0, ly: 0, cy: 0, ...HW_LIB, ...d.hw }, alt: {},
  hz: { zipL: 105, zipS: 5, labW: 46, labH: 55, cloW: 40, cloH: 15, stop: 10, ring: 21, strapW: 5, strapL: 900, ...d.hz },
  col: { body: "#c8142c", bind: "#79bfe8", lining: "#b59482", zip: "#35b52f", strap: "#35b52f", label: "#1c1b1d" },
  text: "LOGO", mold: {}, mat: {}, pose: {}, shots: {}, sure: {}, cut: {}, ok: {},
  shape, X: { ...d.X }, fin: d.fin === "bind" ? "turn" : d.fin, pk: d.pk.map((p) => ({ ...p })), ad: [], skin: {}, light: { ...LIGHT_DEFAULT }, st: newSteps(), from: null,
}; };

export const MATE: Record<"F" | "B" | "G" | "FO", EditId> = { F: "LF", B: "LB", G: "LG", FO: "FI" };
export const MAIN: Partial<Record<PartId, "F" | "B" | "G" | "FO">> = { LF: "F", LB: "B", LG: "G", FI: "FO" };
export const PIECE_IDS: PieceId[] = ["F", "B", "FO", "FI", "LP", "G", "BN", "LF", "LB", "PB", "LG"];
export const LINING_IDS: Partial<Record<PartId, true>> = { LF: true, LB: true, LG: true, PB: true, LZ: true, IN: true };
export const GROUP_OF: Partial<Record<PartId, GroupId>> = { LF: "lin", LB: "lin", LG: "lin", FO: "flap", FI: "flap", G: "gus", PB: "pock", BN: "bind", LP: "loop", LZ: "lin", SP: "hand", HD: "hand" };
export const GROUP_IDS: GroupId[] = ["lin", "flap", "gus", "pock", "bind", "loop", "hand"];
export const GROUP_NAME: Record<GroupId, L2> = { lin: ["ซับใน", "Lining"], flap: ["ฝา", "Flap"], gus: ["ข้าง+ก้น", "Gusset"], pock: ["ช่องซิป", "Zip pocket"], bind: ["เทปกุ๊น", "Binding"], loop: ["หูผ้า", "Loop"], hand: ["หูและสาย", "Handles and straps"] };
export const PART_NAME: Record<FixedPiece | "TR", { name: L2; hint: L2 }> = {
  F: { name: ["ชิ้นหน้า", "Front"], hint: ["หน้ากระเป๋า มีช่องซิปและป้าย", "The front, with the zip slot and label"] },
  B: { name: ["ชิ้นหลัง", "Back"], hint: ["ด้านที่แนบตัว ต่อกับฝาที่ขอบบน", "Sits against the body and joins the flap at the top"] },
  G: { name: ["ข้าง+ก้น", "Gusset"], hint: ["แถบยาวเส้นเดียว วิ่งข้างซ้าย ก้น ข้างขวา", "One long strip: left side, bottom, right side"] },
  FO: { name: ["ฝานอก", "Outer flap"], hint: ["ฝาด้านที่มองเห็น", "The side of the flap you see"] },
  FI: { name: ["ฝาใน", "Inner flap"], hint: ["ฝาด้านใน เห็นตอนเปิด", "Inside of the flap, seen when open"] },
  LF: { name: ["ซับหน้า", "Front lining"], hint: ["ผ้าบุด้านใน ฝั่งหน้า", "Inside cloth, front"] },
  LB: { name: ["ซับหลัง", "Back lining"], hint: ["ผ้าบุด้านใน ฝั่งหลัง", "Inside cloth, back"] },
  LG: { name: ["ซับข้าง+ก้น", "Gusset lining"], hint: ["ผ้าบุด้านใน ฝั่งข้างและก้น", "Inside cloth, sides and bottom"] },
  PB: { name: ["ถุงช่องซิป", "Pocket bag"], hint: ["ถุงเล็กซ่อนหลังช่องซิป", "Small bag hidden behind the zip slot"] },
  BN: { name: ["เทปกุ๊น", "Binding tape"], hint: ["หุ้มขอบดิบรอบหลังและฝา", "Covers the raw edge round the back and flap"] },
  LP: { name: ["หูผ้า", "Loop"], hint: ["พับเย็บเป็นหู ไว้คล้องสาย", "Folded and stitched to hold the strap"] },
  ZF: { name: ["แถบซิปหน้า", "Zip strip, front"], hint: ["แถบบนระหว่างซิปกับชิ้นหน้า", "Top strip between the zip and the front"] },
  ZB: { name: ["แถบซิปหลัง", "Zip strip, back"], hint: ["แถบบนระหว่างซิปกับชิ้นหลัง", "Top strip between the zip and the back"] },
  LZ: { name: ["ซับแถบซิป", "Zip strip lining"], hint: ["ผ้าบุด้านในของแถบซิปทั้งสองข้าง", "Inside cloth for both zip strips"] },
  SP: { name: ["สาย", "Strap"], hint: ["แถบผ้าพับครึ่งเย็บเป็นสาย", "Cloth strip folded in half and stitched"] },
  HD: { name: ["หูหิ้ว", "Handle"], hint: ["แถบผ้าพับครึ่งเย็บเป็นหู", "Cloth strip folded in half and stitched"] },
  IN: { name: ["แผ่นใน", "Inner panel"], hint: ["แผ่นที่ช่องบัตรเย็บติด เตี้ยกว่าตัวนอก 1 ซม. เป็นช่องธนบัตร", "Holds the card slots; 1 cm lower than the outer, forming the note pocket"] },
  TR: { name: ["อะไหล่", "Hardware"], hint: ["ของที่ติดบนกระเป๋า", "Things fixed to the bag"] },
};
export const FABRIC_NAME: Record<Fabric, L2> = { nylon: ["ไนลอน", "Nylon"], canvas: ["แคนวาส", "Canvas"], pu: ["หนัง PU", "PU leather"] };
export const CLO_KIND: Record<string, L2> = { velcro: ["ตีนตุ๊กแก", "Hook-and-loop"], magnet: ["กระดุมแม่เหล็ก", "Magnetic snap"], snap: ["กระดุมแป๊ก", "Press stud"], none: ["ไม่ใส่", "None"] };
export const LAB_KIND: Record<string, L2> = { pu: ["ป้ายหนัง", "Leather label"], woven: ["ป้ายทอ", "Woven label"], metal: ["ป้ายโลหะ", "Metal label"], none: ["ไม่ใส่", "None"] };
export const STRAP_KIND: Record<string, L2> = { cord: ["เชือกกลม", "Round cord"], web: ["สายแบน", "Flat webbing"], chain: ["โซ่", "Chain"], fab: ["สายผ้าเย็บเอง", "Sewn cloth strap"], none: ["ไม่ใส่", "None"] };
export const PULL_KIND: Record<string, L2> = PULLS;
export const HW_KINDS_OF: Record<HwSlot, Record<string, L2>> = { zip: ZIP_KIND, clo: CLO_KIND, lab: LAB_KIND, strap: STRAP_KIND, pull: PULL_KIND };
export const SIZE_NAME: Record<SizeKey, L2> = { W: ["กว้าง", "Width"], H: ["สูง", "Height"], D: ["หนา", "Depth"], F: ["ฝายาว", "Flap"] };
export const SIZE_LIM: Record<SizeKey, [number, number, number]> = { W: [8, 40, 0.1], H: [10, 45, 0.1], D: [0, 20, 0.1], F: [3, 16, 0.1] };
/** ขนาดอะไหล่จริง (มม.) [ต่ำสุด, สูงสุด] */
export const HZ_LIM: Record<keyof HwSizes, [number, number]> = { zipL: [40, 360], zipS: [3, 10], labW: [10, 200], labH: [8, 200], cloW: [6, 120], cloH: [6, 60], stop: [5, 30], ring: [8, 60], strapW: [2, 50], strapL: [200, 1600] };

/** มุมที่ต้องถ่าย — view = มุมกล้อง 3 มิติที่ใช้ซ้อนรูป */
export type ShotDef = { key: ShotKey; name: L2; how: L2; need: boolean; view: { ry: number; rx: number; open?: number; ex?: number } };
export const SHOTS: ShotDef[] = [
  { key: "front", name: ["ด้านหน้า", "Front"], how: ["ปิดฝา วางไม้บรรทัดชิดขอบล่าง กล้องตรงกลางใบ", "Flap closed, ruler along the bottom, camera level with the middle"], need: true, view: { ry: 0, rx: 0 } },
  { key: "side", name: ["ด้านข้าง", "Side"], how: ["ใส่ของให้เต็มทรง ถ่ายตรงจากข้าง เห็นความหนา", "Fill the bag, shoot straight from the side to show the depth"], need: true, view: { ry: Math.PI / 2, rx: 0 } },
  { key: "back", name: ["ด้านหลัง", "Back"], how: ["เห็นหูผ้าและแนวเย็บฝาชัด ๆ", "Show the loop and the flap stitching clearly"], need: true, view: { ry: Math.PI, rx: 0 } },
  { key: "bottom", name: ["ก้น", "Bottom"], how: ["หงายก้นขึ้น วางไม้บรรทัดขวาง", "Turn the bottom up with a ruler across it"], need: true, view: { ry: 0, rx: -1.45 } },
  { key: "top", name: ["ด้านบน", "Top"], how: ["ปิดฝา ถ่ายตรงลงมา", "Flap closed, shoot straight down"], need: false, view: { ry: 0, rx: 1.45 } },
  { key: "inside", name: ["เปิดฝา", "Flap open"], how: ["เปิดฝา เห็นปากกระเป๋าและฝาใน", "Open the flap to show the mouth and inner flap"], need: true, view: { ry: 0, rx: 0.5, open: 1 } },
  { key: "lining", name: ["ซับใน", "Lining"], how: ["ดึงซับออกมา เห็นตะเข็บและริมผ้าข้างใน", "Pull the lining out to show the inner seams and raw edges"], need: true, view: { ry: -0.4, rx: 0.3, open: 1, ex: 0.45 } },
];
export const SHOT_KEYS = SHOTS.map((s) => s.key);

export const EDIT_LIM: Record<string, [number, number]> = { wt: [-9, 12], wb: [-9, 12], h: [-8, 12], bl: [-3, 5], r: [-0.9, 5], rt: [-6, 8], len: [-8, 12], w: [-8, 8], dt: [-2.5, 12], db: [-2.5, 12] };
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
export const r1 = (n: number) => Math.round(n * 10) / 10;
export const lineLen = (a: Pt[]) => { let s = 0; for (let i = 1; i < a.length; i++) s += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); return s; };

/** ตะเข็บที่ช่างแก้ค่าเผื่อได้ (ตะเข็บอื่นเป็นของสำเร็จหรือช่องเจาะ) */
export const CUT_KEYS = ["pocket", "flap", "flap_in", "front", "lining", "mouth", "around", "zip", "ends", "handle", "label"] as const;
export type CutKey = (typeof CUT_KEYS)[number];
/** เอากลุ่มชิ้นออก/เอากลับ — ค่าเผื่อที่ช่างแก้ไว้ของวิธีเย็บเดิมใช้ต่อไม่ได้ จึงล้างเฉพาะตะเข็บที่เปลี่ยนวิธี */
/** คืนค่าที่ดัดเฉพาะชิ้น (คู่ที่ผูกกันคืนด้วยกัน) */
export function resetPiece(S: ReverseState, id: EditId) { const main = (MAIN[id] ?? id) as "F" | "B" | "G" | "FO"; S.E[id] = { ...EDIT_BASE[id] }; if (S.link[main]) { S.E[main] = { ...EDIT_BASE[main] }; S.E[MATE[main]] = { ...EDIT_BASE[main] }; } }
export function toggleGroup(S: ReverseState, g: GroupId) {
  if (S.off[g]) delete S.off[g]; else S.off[g] = true;
  if (g === "bind" || g === "gus") { delete S.cut.around; delete S.alt.around; }
  if (g === "lin") for (const k of ["mouth", "lining", "front", "around"]) { if (k === "mouth" || k === "lining") delete S.cut[k]; if (S.alt[k]) { delete S.alt[k]; delete S.cut[k]; } }
}
/** วิธีเก็บขอบที่ใช้อยู่ */
export const finishOf = (S: ReverseState): Finish => (S.off.bind ? S.fin : "bind");
export function setFinish(S: ReverseState, f: Finish) {
  if (f === "bind") delete S.off.bind; else { S.off.bind = true; S.fin = f; }
  delete S.cut.around; delete S.alt.around; if (S.shape !== "flap") { delete S.cut.front; delete S.alt.front; }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/**
 * เปลี่ยนทรงกลางทาง: รูป ขนาด สี อะไหล่ และวัตถุดิบอยู่ครบ · ค่าที่ยังเป็นค่าตั้งต้นของทรงเดิม เปลี่ยนเป็นค่าตั้งต้นของทรงใหม่
 * รูปชิ้นที่ดัดไว้ ค่าเผื่อที่แก้ และการยืนยันของช่าง ใช้กับทรงใหม่ไม่ได้ จึงเริ่มใหม่
 */
export function switchShape(S: ReverseState, to: ShapeKey) {
  if (S.shape === to) return;
  const old = newReverse(S.shape), n = newReverse(to), lim = SHAPES[to].lim, touched = !same(S.P, old.P) || Object.keys(S.sure).length > 0;
  const pickNew = <T extends Record<string, unknown>>(cur: T, was: T, now: T) => { for (const k of Object.keys(now) as (keyof T)[]) if (cur[k] === was[k]) cur[k] = now[k]; };
  if (!touched) S.P = n.P; else for (const k of Object.keys(S.P) as SizeKey[]) S.P[k] = r1(clamp(S.P[k], Math.max(lim[k][0], k === "D" ? 0.4 : 0), lim[k][1]));
  pickNew(S.hw, old.hw, n.hw); pickNew(S.hz, old.hz, n.hz);
  for (const k of ["fab", "soft", "fill"] as const) if (S[k] === old[k]) (S as Record<string, unknown>)[k] = n[k];
  if (to === "flap" && S.hw.strap === "fab") S.hw.strap = "web";
  for (const k of ["zy", "lx", "ly", "cy"] as const) S.hw[k] = 0;
  const own = same(S.pk, old.pk) ? [] : S.pk, hosts = SHAPES[to].hosts, wasF = finishOf(S), oldF = finishOf(old);
  S.pk = own.length ? own.map((p) => ({ ...p, on: hosts.includes(p.on) ? p.on : hosts[0] })) : n.pk;
  S.X = n.X; S.E = n.E; S.link = n.link; S.off = n.off; S.fin = n.fin; S.cut = {}; S.alt = {}; S.ok = {}; S.pose = {}; S.shape = to; S.st = { ...newSteps(), c: S.st.c };
  for (const k of Object.keys(S.sure) as (SizeKey | XKey)[]) if (!SHAPES[to].sizes.includes(k as SizeKey)) delete S.sure[k];
  if (wasF !== oldF) setFinish(S, wasF);
}
/** ลายเซ็นของวิธีเย็บ ณ ตอนยืนยัน */
export const seamSig = (s: BagSeam) => `${s.type}|${s.alt ? `${s.alt}|` : ""}${s.cut[0]}`.slice(0, 160).trim();
export const seamSure = (S: ReverseState, s: BagSeam): "ok" | "changed" | "guess" => { const k = S.ok[s.key]; return !k ? "guess" : !k.sig || k.sig === seamSig(s) ? "ok" : "changed"; };

/* ───────── ตรวจข้อมูลก่อนเก็บ ───────── */
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(clamp(v, lo, hi) * 1000) / 1000 : d);
const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const pick = (v: unknown, from: Record<string, unknown>, d: string) => (typeof v === "string" && Object.prototype.hasOwnProperty.call(from, v) ? v : d);
const HEX = /^#[0-9a-f]{6}$/i, SEAM_KEY = /^[a-z0-9_]{1,24}$/;
/** รูปต้องเป็นไฟล์ในที่เก็บรูปของระบบเท่านั้น (ชื่อไฟล์ ไม่ใช่ลิงก์) */
const cleanKey = (v: unknown) => { const s = text(v, 300); return s && !/^[a-z]+:|^\/|\.\.|[<>"'\\]/i.test(s) ? s : ""; };
export const isReverse = (raw: unknown): boolean => obj(raw).v === 1;
export function cleanReverse(raw: unknown): ReverseState {
  const o = obj(raw), shape = pick(o.shape, SHAPES, "flap") as ShapeKey, def = SHAPES[shape], S = newReverse(shape);
  S.off = {};
  const P = obj(o.P), E = obj(o.E), link = obj(o.link), off = obj(o.off), hw = obj(o.hw), hz = obj(o.hz), col = obj(o.col);
  for (const k of Object.keys(S.P) as SizeKey[]) S.P[k] = num(P[k], k === "D" ? 0.4 : def.lim[k][0], def.lim[k][1], S.P[k]);
  for (const k of Object.keys(def.X) as XKey[]) S.X[k] = num(obj(o.X)[k], X_LIM[k][0], X_LIM[k][1], def.X[k]!);
  if (typeof o.fin === "string" && o.fin !== "bind" && (FINISH_KEYS as string[]).includes(o.fin)) S.fin = o.fin as ReverseState["fin"];
  if (Array.isArray(o.pk)) {
    const used = new Set<number>(); S.pk = [];
    for (const v of o.pk.slice(0, MAX_POCKETS)) {
      const m = obj(v), k = num(m.k, 1, 9, 0); if (!Number.isInteger(k) || k < 1 || used.has(k)) continue; used.add(k);
      S.pk.push({ k, kind: pick(m.kind, POCKET_NAME, "patch") as PocketKind, on: (def.hosts as string[]).includes(m.on as string) ? (m.on as PieceId) : def.hosts[0], x: num(m.x, -0.5, 0.5, 0), y: num(m.y, 0, 1, 0.5), w: num(m.w, POCKET_LIM.w[0], POCKET_LIM.w[1], 10), h: num(m.h, POCKET_LIM.h[0], POCKET_LIM.h[1], 8), n: Math.round(num(m.n, POCKET_LIM.n[0], POCKET_LIM.n[1], 1)) });
    }
  }
  S.ad = cleanAddons(o.ad, { num, text, key: cleanKey, hosts: (id) => /^Q\d$/.test(id) ? S.pk.some((p) => `Q${p.k}` === id) : id !== "TR" && Object.prototype.hasOwnProperty.call(PART_NAME, id) });
  { const m = obj(o.from), id = text(m.id, 60); if (/^[\w-]+$/.test(id)) S.from = { id, code: text(m.code, 80), name: text(m.name, 160) }; }
  for (const id of Object.keys(S.E) as EditId[]) for (const k of Object.keys(S.E[id])) S.E[id][k] = num(obj(E[id])[k], EDIT_LIM[k][0], EDIT_LIM[k][1], 0);
  for (const k of Object.keys(S.link) as (keyof ReverseState["link"])[]) if (typeof link[k] === "boolean") S.link[k] = link[k] as boolean;
  for (const g of GROUP_IDS) if (off[g] === true) S.off[g] = true;
  S.fab = pick(o.fab, FABRIC_NAME, S.fab) as Fabric; S.soft = num(o.soft, 0, 100, S.soft); S.fill = num(o.fill, 0, 100, S.fill);
  for (const k of Object.keys(HW_KINDS_OF) as HwSlot[]) S.hw[k] = pick(hw[k], HW_KINDS_OF[k], S.hw[k]);
  { const old = OLD_ZIP[String(hw.zip)]; if (old) S.hw.zip = old[0]; S.hw.zf = pick(hw.zf, ZIP_METAL, S.hw.zf); if (old) S.hz.zipS = old[1]; }
  S.hw.tooth = pick(hw.tooth, TEETH, ""); S.hw.head = pick(hw.head, HEADS, "std"); S.hw.end = pick(hw.end, ENDS, "hide"); S.hw.sp = pick(hw.sp, STRAPS, ""); S.hw.mk = pick(hw.mk, MAKES, "");
  for (const [k, v] of Object.entries(obj(o.alt)).slice(0, 40)) { const a = pick(v, STITCHES, ""); if (SEAM_KEY.test(k) && a) S.alt[k] = a; }
  for (const k of ["zy", "lx", "ly", "cy"] as const) S.hw[k] = num(hw[k], -40, 40, 0);
  for (const k of Object.keys(HZ_LIM) as (keyof HwSizes)[]) S.hz[k] = num(hz[k], HZ_LIM[k][0], HZ_LIM[k][1], S.hz[k]);
  S.hz.zipS = zipSize(S.hw.zip, S.hz.zipS); S.skin = cleanSkins(o.skin, cleanKey); S.light = cleanLight(o.light); S.st = cleanSteps(o.st);
  for (const k of Object.keys(S.col) as (keyof ReverseState["col"])[]) if (typeof col[k] === "string" && HEX.test(col[k] as string)) S.col[k] = (col[k] as string).toLowerCase();
  if (typeof o.text === "string") S.text = o.text.slice(0, 40);
  const mold = obj(o.mold), mat = obj(o.mat), shots = obj(o.shots), sure = obj(o.sure), ok = obj(o.ok), cut = obj(o.cut);
  for (const k of [...CUT_KEYS, ...S.pk.map((p) => `pk${p.k}`)]) if (typeof cut[k] === "number") S.cut[k] = num(cut[k], 0, 5, 1);
  for (const k of ["clo", "lab", "pull", "ring"] as MoldSlot[]) {
    const m = obj(mold[k]), ref = text(m.ref, 320);
    if (/^(sb|r2):[\w.\-/]{3,300}$/.test(ref) && !ref.includes("..")) S.mold[k] = { ref, name: text(m.name, 120), mm: num(m.mm, 2, 200, 20), rot: num(m.rot, -180, 180, 0) };
  }
  for (const k of ["lab", "clo", "ring"] as PoseSlot[]) {
    const q = obj(obj(o.pose)[k]), p: Pose = {}; for (const a of ["x", "y", "z", "rx", "ry", "rz"] as const) { if ((a === "x" || a === "y") && k !== "ring") continue; const v = a === "z" ? num(q[a], -20, 60, 0) : a[0] === "r" ? num(q[a], -180, 180, 0) : num(q[a], -60, 60, 0); if (v) p[a] = v; }
    if (Object.keys(p).length) S.pose[k] = p;
  }
  for (const k of ["zip", "clo", "lab", "pull", "strap", "ring", "bind", "outer", "lining"] as MatSlot[]) {
    const m = obj(mat[k]), id = text(m.id, 60), name = text(m.name, 160);
    if (/^[\w-]+$/.test(id) && name) S.mat[k] = { id, code: text(m.code, 80), name, image: cleanKey(m.image) || null };
  }
  for (const k of SHOT_KEYS) { const m = obj(shots[k]), key = cleanKey(m.key); if (key) S.shots[k] = { key, x: num(m.x, -2, 2, 0), y: num(m.y, -2, 2, 0), s: num(m.s, 0.1, 6, 1), o: num(m.o, 0, 1, 0.5) }; }
  for (const k of [...Object.keys(S.P), ...Object.keys(S.X)] as (SizeKey | XKey)[]) if (sure[k] === true) S.sure[k] = true;
  for (const [k, v] of Object.entries(ok).slice(0, 40)) {
    const m = obj(v), at = text(m.at, 30);
    if (SEAM_KEY.test(k) && at) S.ok[k] = { by: text(m.by, 80), at, ...(text(m.note, 300) ? { note: text(m.note, 300) } : {}), ...(text(m.sig, 160) ? { sig: text(m.sig, 160) } : {}) };
  }
  return S;
}
/** ข้อความสั้นไว้จดในประวัติการแก้ไข */
export function reverseText(raw: unknown): { reverse_size: string | null; reverse_shape?: string | null; reverse_confirmed: string | null } {
  if (!isReverse(raw)) return { reverse_size: null, reverse_shape: null, reverse_confirmed: null };
  const S = cleanReverse(raw), off = Object.keys(S.off).filter((g) => g !== "bind" && SHAPES[S.shape].groups.includes(g as GroupId));
  return { reverse_size: `${S.P.W} × ${S.P.H} × ${S.P.D} ซม.${off.length ? ` · ไม่มี ${off.map((g) => GROUP_NAME[g as GroupId][0]).join(", ")}` : ""}`,
    reverse_shape: [SHAPES[S.shape].name[0], `เก็บขอบ: ${FINISH_NAME[finishOf(S)].name[0]}`, ...(S.pk.length ? [`เพิ่ม ${S.pk.length} ช่อง`] : []), ...(S.from ? [`จากรุ่น ${S.from.code}`] : []), ...addonText(S), ...skinSummary(S), ...(stepsTouched(S) ? [`แก้ขั้นตอนทำ: ซ่อน ${S.st.x.length} เพิ่ม ${S.st.c.length} แก้ ${Object.keys(S.st.e).length}`] : [])].join(" · "), reverse_confirmed: Object.keys(S.ok).sort().join(", ") || null };
}

/* ───────── ตัวคิดรูปชิ้น ───────── */
export type Plate = { wt: number; wb: number; h: number; bl: number; r: number; /** รัศมีมุมบน (ทรงที่ด้านบนโค้ง) */ rt?: number };
export const cornerR = (s: Plate) => Math.min(s.r, s.wb / 2 - 0.5);
/** ความกว้างครึ่งหนึ่งของแผ่นที่ความสูง y (รวมข้างป่องและมุมโค้งล่าง) */
export function halfAt(s: Plate, y: number): number {
  const t = clamp(y / s.h, 0, 1), r = cornerR(s);
  let w = (s.wb + (s.wt - s.wb) * t) / 2 + s.bl * 4 * t * (1 - t);
  if (y < r) w -= r - Math.sqrt(Math.max(0, r * r - (r - y) * (r - y)));
  const b = s.rt ?? 0, up = y - (s.h - b);
  if (b && up > 0) w -= b - Math.sqrt(Math.max(0, b * b - up * up));
  return w;
}
/** เส้นข้างซ้าย → ก้น → ข้างขวา */
export function sideLine(s: Plate, top = s.h): Pt[] {
  const a: Pt[] = [], r = cornerR(s);
  for (let i = 0; i <= 20; i++) { const y = top - ((top - r) * i) / 20; a.push([-halfAt(s, y), y]); }
  for (let i = 1; i <= 10; i++) { const y = r * (1 - Math.sin((i / 10) * Math.PI / 2)); a.push([-halfAt(s, y), y]); }
  return a.concat(a.slice().reverse().map((p): Pt => [-p[0], p[1]]));
}
export const box = (x: number, y: number, w: number, h: number): Pt[] => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2], [x - w / 2, y - h / 2]];
export const segLine = (a: Pt, b: Pt): Pt[] => Array.from({ length: 25 }, (_, i): Pt => [a[0] + ((b[0] - a[0]) * i) / 24, a[1] + ((b[1] - a[1]) * i) / 24]);

export type PieceDraw = { id: PieceId; sew: Pt[]; cut: Pt[]; w: number; h: number; as: number; at: number; /** ค่าเผื่อขอบล่างเมื่อไม่เท่าข้าง (ทรงที่ก้นกับข้างอยู่คนละตะเข็บ) */ ab?: number; allow: L2; plate?: Plate };
/** ขนาดหลัก 1 แถวในแผง "ทั้งใบ" */
export type SizeRow = { k: SizeKey | XKey; name: L2; lim: [number, number, number]; get: () => number; set: (v: number) => void };
/** อะไหล่ 1 แถว (gone = ทำไมไม่มีในใบนี้) */
/** ของที่ต้องเบิก 1 แถว · qty = กี่เส้น/ตัว · len = ยาวต่อเส้น (ซม.) · more = ซิปของช่องที่เพิ่มเอง รวมกี่ ซม. (ใช้ส่งเข้าตีราคา) */
export type Supply = { slot: MatSlot; name: L2; amount: L2; qty?: number; len?: number; more?: number; /** ของเพิ่มจากคลัง (หนังหุ้มปลาย สีขอบสาย) — คนละวัตถุดิบกับช่อง slot */ extra?: string };
/** หัวซิป + หาง ต่อซิป 1 เส้น */
export const pullSupply = (S: ReverseState): Supply => { const h = headOf(S.hw), n = twoHeads(S.hw) ? 2 : 1, p = PULL_KIND[S.hw.pull]; return { slot: "pull", name: h === "std" ? p : [`${HEADS[h].name[0]} · ${p[0]}`, `${HEADS[h].name[1]} · ${p[1]}`], amount: [`${n} ชุด`, n > 1 ? `${n} sets` : "1 set"], ...(n > 1 ? { qty: n } : {}) }; };
export const strapName = (S: ReverseState): L2 => (S.hw.sp && strapLook(S.hw, "strap") === STRAPS[S.hw.sp] ? STRAPS[S.hw.sp].name : STRAP_KIND[S.hw.strap]);
export type HwRow = { slot: MatSlot; title: L2; kinds?: Record<string, L2>; gone?: L2 };
export type Mark = { pts: Pt[]; as: "zip" | "label" | "part" | "line" };
export type Handle = { k: string; name: L2; p: Pt; ax: Pt | null; f: number; get: () => number; /** ชิ้นที่จุดนี้อยู่ (ไม่มี = ชิ้นที่เลือก · อะไหล่ = ชิ้นหน้า) */ on?: PieceId };
export type SeamType = "turn" | "top" | "lap" | "set" | "hem" | "win" | "bind" | "fold" | "paint";
export type BagSeam = {
  key: string; title: L2; type: SeamType; colors: ("out" | "lin" | "zip" | "hard")[]; name: L2;
  edges: Partial<Record<PieceId, EdgeKey>>; ids: PartId[]; how: L2; cut: L2; machine: L2; why: L2; seen: boolean; len?: number; /** ค่าเผื่อที่ช่างแก้ได้ (ซม.) */ allow?: number;
  /** วิธีจากคลังที่ใช้แทนอยู่ + วิธีเดิมของตะเข็บนี้ */ alt?: string; was?: { name: L2; type: SeamType }; /** ท่าของวิธีนั้น */ ops?: Op[]; /** ทำทีละข้อ */ list?: L2[];
};
export type Mismatch = { a: EditId; b: EditId; diff: number; label: L2; fix: () => void };

/** สิ่งที่หน้าจอใช้จากสูตรของทุกทรง */
export interface BagModel {
  shape: ShapeKey; get: () => ReverseState; on: (g: GroupId) => boolean; groups: GroupId[]; hosts: PieceId[];
  opens: { name: L2; from: number } | null; shots: ShotDef[];
  ids: () => PieceId[]; shown: (id: PartId) => boolean; name: (id: PartId) => L2; hint: (id: PartId) => L2; isLin: (id: PartId) => boolean; count: (id: PieceId) => number;
  isEdit: (id: PartId | null) => id is EditId; eff: (id: EditId) => EditValues; plate: (id: PlateId | "FO" | "FI") => Plate;
  gLen: (id: "G" | "LG") => number; gDep: (id: "G" | "LG", t: number) => number; bindLen: () => number; labC: () => Pt; labSize: () => Pt;
  edge: (id: PieceId, k: EdgeKey) => Pt[][]; piece: (id: PieceId) => PieceDraw; handles: (id: PartId) => Handle[]; marks: (id: PieceId) => Mark[];
  setEdit: (id: EditId, k: string, v: number) => void; move: (id: PartId, k: string, dx: number, dy: number, from: ReverseState) => void;
  mismatches: () => Mismatch[]; seams: () => BagSeam[]; supplies: () => Supply[]; sizes: () => SizeRow[]; rows: () => HwRow[];
  /** จุดบนชิ้นที่เส้นโยงสองจอใช้ */ anchor: (id: PieceId) => Pt;
}
/**
 * แถบกุ๊นที่ต้องตัดเอง (ตัวคิดกลาง bindingPlan) · null = ไม่ใช้กุ๊น หรือเลือกเทปสำเร็จจากวัตถุดิบไว้แล้ว
 *   ผ้า = ตัดเฉียง พับทบเดียว · PU/หนัง = ตัดตรง หุ้มไม่พับ · len = bindLen() (รวมเผื่อ 3 ซม. อยู่แล้ว)
 */
export const bindStrips = (S: ReverseState, len: number) => (S.off.bind || S.mat.bind ? null : bindingPlan(len, { w: 1.1, kind: S.fab === "pu" ? "wrap" : "single", bias: S.fab !== "pu", ends: 2 }));
export const bindAmount = (S: ReverseState, len: number): L2 => { const p = bindStrips(S, len); return p ? [`ตัดเอง ${p.strips} เส้น ${f1(p.stripLen)} × ${f1(p.cutW)} ซม.`, `Cut ${p.strips} strips ${f1(p.stripLen)} × ${f1(p.cutW)} cm`] : [`${f1(len)} ซม.`, `${f1(len)} cm`]; };
/** ชื่อ/หน้าที่ของชิ้นคงที่ */
export const fixedName = (id: PartId): L2 => PART_NAME[id as FixedPiece]?.name ?? [id, id];
export const fixedHint = (id: PartId): L2 => PART_NAME[id as FixedPiece]?.hint ?? ["", ""];
/** พื้นที่ตัดรวม (กรอบสี่เหลี่ยมของแต่ละชิ้น ยังไม่รวมเศษตอนวางผ้า) */
export function areaText(m: Pick<BagModel, "piece" | "count">, ids: PieceId[]): L2 {
  let a = 0;
  for (const id of ids) { const x = m.piece(id).cut; a += m.count(id) * (Math.max(...x.map((p) => p[0])) - Math.min(...x.map((p) => p[0]))) * (Math.max(...x.map((p) => p[1])) - Math.min(...x.map((p) => p[1]))); }
  return [`${Math.round(a).toLocaleString("en-US")} ตร.ซม.`, `${Math.round(a).toLocaleString("en-US")} sq cm`];
}
/** ข้อความของตะเข็บปิดขอบตามวิธีเก็บขอบ (พับริม / ทาสีขอบ — กุ๊นและพลิกมีข้อความเฉพาะทรง) */
export function rawEdgeSeam(f: "fold" | "paint", a: number, M: L2): Pick<BagSeam, "type" | "name" | "how" | "cut" | "machine" | "why" | "seen"> {
  return f === "fold" ? { type: "fold", name: ["พับริมเข้าหากัน แล้วเดินเส้น", "Fold edges in, topstitch"], how: ["หันหลังผ้าเข้าหากัน พับริมทั้งสองชิ้นเข้าด้านใน ทากาวหรือหนีบไว้ แล้วเดินเส้นห่างริม 0.2–0.3 ซม.", "Wrong sides together, fold both edges in, glue or clip, topstitch 0.2–0.3 cm from the edge"], cut: [`เผื่อพับ ${a} ซม. ทุกชิ้น`, `${a} cm turn-in on every piece`], machine: M, why: ["ริมผ้าซ่อนโดยไม่ต้องพลิกทั้งใบ มุมโค้งต้องจีบหรือบากริมพับ", "Hides the edge without turning the bag; clip or pleat the fold at corners"], seen: true }
    : { type: "paint", name: ["ตัดเสมอ เย็บ แล้วทาสีขอบ", "Cut flush, stitch, paint edge"], how: ["ทากาวประกบให้ริมเสมอกัน เย็บห่างริม 0.3 ซม. ตัดริมให้เรียบ ขัด แล้วทาสีขอบ 2–3 รอบ", "Glue with edges level, stitch 0.3 cm in, trim flush, sand, then 2–3 coats of edge paint"], cut: [`เผื่อ ${a} ซม. ไว้ตัดริมให้เสมอกันหลังเย็บ`, `${a} cm to trim flush after stitching`], machine: [`${M[0]} แล้วทาสีด้วยลูกกลิ้ง`, `${M[1]}, then edge-paint roller`], why: ["ใช้กับหนังหรือ PU เท่านั้น ผ้าทอจะลุ่ย", "Leather or PU only; woven cloth will fray"], seen: true };
}

export function flapModel(get: () => ReverseState) {
  const on = (g: GroupId) => !get().off[g];
  const eff = (id: EditId): EditValues => { const S = get(), m = MAIN[id]; return m && S.link[m] ? S.E[m] : S.E[id]; };
  const isEdit = (id: PartId | null): id is EditId => !!id && id in EDIT_BASE;
  const shown = (id: PartId) => { const g = GROUP_OF[id]; return !g || (on(g) && !(id === "LG" && !on("gus"))); };

  function plate(id: PlateId | "FO" | "FI"): Plate {
    const { P } = get(), e = eff(id);
    if (id === "FO" || id === "FI") {
      const b = plate("B"), d = on("gus") ? P.D : 0, top = (id === "FO" ? BACK_TAB : 0) + d;
      return { wt: b.wt, wb: Math.max(4, P.W + e.w), h: top + Math.max(2, P.F + e.len), bl: 0, r: clamp(1 + e.r, 0.1, 5) };
    }
    return { wt: Math.max(4, P.W + e.wt), wb: Math.max(4, P.W + e.wb), h: Math.max(6, P.H + e.h), bl: e.bl, r: clamp(1 + e.r, 0.1, 6) };
  }
  const base = (): Plate => ({ wt: get().P.W, wb: get().P.W, h: get().P.H, bl: 0, r: 1 });
  /** ความยาวแถบข้าง+ก้น */
  const gLen = (id: "G" | "LG") => Math.max(20, lineLen(sideLine(base())) + eff(id).len);
  /** ความกว้างแถบข้าง+ก้นที่ตำแหน่ง t (0–1) */
  const gDep = (id: "G" | "LG", t: number) => { const e = eff(id), k = Math.min(1, Math.abs(t - 0.5) * 2.6); return Math.max(0.4, get().P.D + e.db + (e.dt - e.db) * k); };
  const around = (id: PlateId | "FO" | "FI") => lineLen(sideLine(plate(id)));
  const sewTop = (id: PlateId | "FO" | "FI") => { const s = plate(id); return id === "B" && on("flap") ? s.h - BACK_TAB : s.h; };
  const zipW = () => Math.min(get().hz.zipL / 10, get().P.W - 3.5);
  const zipY = () => get().P.H - 7.5 + get().hw.zy;
  const labSize = (): Pt => [Math.min(get().hz.labW / 10, get().P.W - 1), Math.min(get().hz.labH / 10, get().P.H - 3)];
  const labC = (): Pt => { const { P, hw } = get(); return [P.W / 2 - 1.4 - labSize()[0] / 2 + hw.lx, 1.6 + labSize()[1] / 2 + hw.ly]; };
  const cloY = () => { const { P, hw } = get(); return P.H - Math.max(1.6, P.F - 2.4) + hw.cy; };
  const cloSize = (): Pt => { const { hw, hz } = get(); return hw.clo === "velcro" ? [hz.cloW / 10, hz.cloH / 10] : [hz.cloH / 10, hz.cloH / 10]; };
  const bindLen = () => around("B") + (on("flap") ? lineLen(sideLine(plate("FO"), plate("FO").h - BACK_TAB)) : 0) + 3;

  function edge(id: PieceId, k: EdgeKey): Pt[][] {
    if (k === "zip") return [box(0, zipY(), zipW(), 1.3)];
    if (k === "lab") return [box(...labC(), ...labSize())];
    if (k === "clo") return [box(0, id === "F" ? cloY() : 2.4 - get().hw.cy, ...cloSize())];
    if (id === "G" || id === "LG") {
      const L = gLen(id), run = (v: boolean) => Array.from({ length: 61 }, (_, i): Pt => { const t = i / 60; return [(t - 0.5) * L, v ? gDep(id, t) : 0]; });
      if (k === "front") return [run(true)];
      if (k === "back") return [run(false)];
      return [segLine([-L / 2, 0], [-L / 2, gDep(id, 0)]), segLine([L / 2, 0], [L / 2, gDep(id, 1)])];
    }
    if (id === "BN") { const L = bindLen(); return [segLine([-L / 2, 1.1], [L / 2, 1.1])]; }
    if (id === "PB") { const w = pocketW(); return [segLine([-w / 2, 18], [w / 2, 18])]; }
    if (id === "LP") return [segLine([-1.5, 5], [1.5, 5])];
    const s = plate(id as PlateId), h = sewTop(id as PlateId);
    return k === "top" ? [segLine([-halfAt(s, h), h], [halfAt(s, h), h])] : [sideLine(s, h)];
  }
  const pocketW = () => zipW() + 1;

  /** ค่าเผื่อของตะเข็บ: ที่ช่างแก้ไว้ หรือค่าแนะนำ */
  const cutOf = (k: CutKey, d: number) => get().cut[k] ?? d;
  const fin = () => finishOf(get()), tape = () => cutOf("around", FINISH_ALLOW[fin()]), mouthCut = () => cutOf("mouth", on("lin") ? 1 : 2);

  function piece(id: PieceId): PieceDraw {
    const g = on("gus"), b = tape();
    if (id === "LP" || id === "BN" || id === "PB") {
      const w = id === "LP" ? 3 : id === "BN" ? bindLen() : pocketW(), h = id === "LP" ? 5 : id === "BN" ? 2.2 : 18, a = id === "PB" ? cutOf("pocket", 1) : 0;
      return { id, sew: box(0, h / 2, w, h), cut: box(0, h / 2, w + 2 * a, h + 2 * a), allow: a ? [`เผื่อ ${a} ซม. ทุกด้าน`, `${a} cm allowance all round`] : ["ไม่ต้องเผื่อ", "No allowance"], w, h, as: a, at: a };
    }
    if (id === "G" || id === "LG") {
      const f = edge(id, "front")[0], k = edge(id, "back")[0], top = mouthCut(), fr = cutOf(id === "G" ? "front" : "lining", 1), L = f[60][0] + top, back = k.slice().reverse();
      const cut = f.map((p, i): Pt => [i === 0 ? -L : i === 60 ? L : p[0], p[1] + fr]).concat(back.map((p, i): Pt => [i === 0 ? L : i === 60 ? -L : p[0], p[1] - b]));
      cut.push(cut[0]);
      return { id, sew: [...f, ...back, f[0]], cut, w: 2 * (L - top), h: Math.max(gDep(id, 0), gDep(id, 0.5)), as: fr, at: top, allow: [`ขอบหน้า ${fr} · ขอบหลัง ${b} · ปลาย ${top} ซม.`, `Front edge ${fr} · back edge ${b} · ends ${top} cm`] };
    }
    const s = plate(id as PlateId), h = sewTop(id as PlateId), sd = sideLine(s, h), n = sd.length;
    const as = g && id === "F" ? cutOf("front", 1) : g && id === "LF" ? cutOf("lining", 1) : b;
    const at = on("flap") && (id === "B" || id === "FO") ? cutOf("flap", 1) : on("flap") && on("lin") && (id === "LB" || id === "FI") ? cutOf("flap_in", 1) : mouthCut();
    const out = sd.map((p, i): Pt => { const q = sd[Math.max(0, i - 1)], r = sd[Math.min(n - 1, i + 1)], x = r[0] - q[0], y = r[1] - q[1], l = Math.hypot(x, y) || 1; return [p[0] + (y / l) * as, p[1] - (x / l) * as]; });
    return {
      id, plate: s, sew: [...sd, sd[0]], cut: [[out[0][0], h + at], ...out, [out[n - 1][0], h + at], [out[0][0], h + at]], w: 2 * Math.max(...sd.map((p) => p[0])), h, as, at,
      allow: [`บน ${at} · ข้างและล่าง ${as} ซม.${as || !on("bind") ? "" : " (หุ้มกุ๊น)"}`, `Top ${at} · sides and bottom ${as} cm${as || !on("bind") ? "" : " (bound)"}`],
    };
  }

  /** จุดดัดของชิ้น: p = ตำแหน่ง · ax = แกนที่ดึงได้ (null = ไปได้ทุกทาง) */
  function handles(id: PartId): Handle[] {
    const H: Handle[] = [], add = (k: string, name: L2, p: Pt, ax: Pt | null, f: number, g: () => number) => H.push({ k, name, p, ax, f, get: g }), S = get();
    if (id === "TR") {
      if (on("pock")) add("zy", ["ช่องซิป", "Zip slot"], [-zipW() / 2 - 0.2, zipY()], [0, 1], 1, zipY);
      if (S.hw.lab !== "none") add("lxy", ["ป้าย", "Label"], labC(), null, 1, () => 0);
      if (on("flap") && S.hw.clo !== "none") add("cy", ["ตัวปิดฝา", "Closure"], [cloSize()[0] / 2 + 0.3, cloY()], [0, 1], 1, cloY);
      return H;
    }
    if (!isEdit(id)) return H;
    const e = eff(id);
    if (id === "G" || id === "LG") {
      const L = gLen(id);
      add("db", ["หนาช่วงก้น", "Depth at bottom"], [0, gDep(id, 0.5)], [0, 1], 1, () => gDep(id, 0.5));
      add("dt", ["หนาที่ปาก", "Depth at mouth"], [-L / 2 + 2, gDep(id, 0.02)], [0, 1], 1, () => gDep(id, 0));
      add("len", ["ความยาว", "Length"], [L / 2, S.P.D / 2], [1, 0], 2, () => L);
      return H;
    }
    const s = plate(id), h = sewTop(id), r = cornerR(s);
    if (id === "FO" || id === "FI") {
      add("len", ["ฝายาว", "Flap length"], [0, 0], [0, -1], 1, () => S.P.F + e.len);
      add("w", ["ปลายฝากว้าง", "Flap end width"], [halfAt(s, r + 0.6), r + 0.6], [1, 0], 2, () => s.wb);
    } else {
      add("h", ["ความสูง", "Height"], [0, h], [0, 1], 1, () => s.h);
      add("wt", ["กว้างบน", "Top width"], [halfAt(s, h - 1), h - 1], [1, 0], 2, () => s.wt);
      add("bl", ["ป่องข้าง", "Side bulge"], [halfAt(s, s.h * 0.5), s.h * 0.5], [1, 0], 1, () => s.bl);
      add("wb", ["กว้างล่าง", "Bottom width"], [halfAt(s, r + 1), r + 1], [1, 0], 2, () => s.wb);
    }
    const c = r * 0.293;
    add("r", ["มุมโค้ง", "Corner"], [-(s.wb / 2 - c), c], [0.707, 0.707], 2.4, () => s.r);
    return H;
  }
  /** แก้ค่าของชิ้น (แก้ลงใน state ที่ get() คืน — ผู้เรียกส่งสำเนามา) */
  function setEdit(id: EditId, k: string, v: number) {
    const S = get(), m = (MAIN[id] ?? id) as "F" | "B" | "G" | "FO", n = r1(clamp(v, ...EDIT_LIM[k]));
    eff(id)[k] = n;
    if (S.link[m]) S.E[MATE[m]][k] = n;
  }

  /** ขอบที่ต้องเย็บติดกันแต่ยาวไม่เท่ากัน + วิธีแก้ */
  function mismatches(): Mismatch[] {
    const S = get(), o: Mismatch[] = [], add = (a: EditId, b: EditId, x: number, y: number, label: L2, fix: () => void) => { if (Math.abs(x - y) > 0.3) o.push({ a, b, diff: x - y, label, fix }); };
    const fitG = () => setEdit("G", "len", eff("G").len + around("F") - gLen("G"));
    const sameB = () => { S.E.B = { ...S.E.F }; if (S.link.B) S.E.LB = { ...S.E.F }; };
    if (on("gus")) {
      add("F", "G", around("F"), gLen("G"), ["ให้ข้าง+ก้นยาวตามชิ้นหน้า", "Match the gusset to the front"], fitG);
      add("B", "G", around("B"), gLen("G"), ["ให้ชิ้นหลังกับข้างตามชิ้นหน้า", "Match the back and gusset to the front"], () => { sameB(); fitG(); });
    } else add("F", "B", around("F"), around("B"), ["ให้ชิ้นหลังเหมือนชิ้นหน้า", "Make the back match the front"], sameB);
    if (on("lin")) for (const m of ["F", "B", "G"] as const) if (!S.link[m] && (m !== "G" || on("gus"))) {
      const id = MATE[m], len = (x: EditId) => (x === "G" || x === "LG" ? gLen(x) : around(x as PlateId));
      add(id, m, len(id), len(m), ["ให้ซับในตามผ้านอก", "Make the lining follow the outside"], () => { S.link[m] = true; S.E[id] = { ...S.E[m] }; });
    }
    return o;
  }

  /** รายการตะเข็บตามลำดับการเย็บจริง — เปลี่ยนตามชิ้นที่มีและอะไหล่ที่เลือก */
  function seams(): BagSeam[] {
    const { hw } = get(), g = on("gus"), l = on("lin"), b = on("bind"), f = on("flap"), lp = on("loop"), fn = fin(), o: BagSeam[] = [];
    const M1: L2 = ["จักรเข็มเดี่ยว", "Single-needle lockstitch"], both = (n: number): L2 => [`เผื่อเย็บ ${n} ซม. ทั้งสองชิ้น`, `${n} cm allowance on both pieces`];
    const aP = cutOf("pocket", 1), aF = cutOf("flap", 1), aI = cutOf("flap_in", 1), aG = cutOf("front", 1), aL = cutOf("lining", 1), aM = mouthCut(), aR = tape();
    if (hw.lab !== "none") o.push({ key: "label", title: [`ติด${LAB_KIND[hw.lab][0]}`, `Attach ${LAB_KIND[hw.lab][1].toLowerCase()}`], type: "lap", colors: ["hard", "out"], name: ["เย็บทาบ", "Lapped"], edges: { F: "lab" }, ids: ["F", "TR"],
      how: ["วางป้ายทับบนผ้า แล้วเย็บรอบทั้ง 4 ด้าน", "Lay the label on the cloth and stitch all 4 sides"], cut: ["ป้ายสำเร็จ ไม่ต้องเผื่อ", "Ready-made, no allowance"], machine: M1, why: ["ทำตอนผ้ายังแบน ประกอบแล้วจะเข้าจักรยาก", "Done while the cloth is flat; it is hard to reach later"], seen: true });
    if (on("pock")) {
      o.push({ key: "zip", title: ["ช่องซิป", "Zip slot"], type: "win", colors: ["out", "zip"], name: ["เจาะช่อง พับขอบ เดินเส้นกรอบ", "Cut slot, fold edges, frame stitch"], edges: { F: "zip" }, ids: ["F", "TR"],
        how: ["กรีดช่อง พับขอบผ้าเข้าหลัง วางซิปข้างหลัง แล้วเดินเส้นรอบช่อง", "Slit the cloth, fold the edges back, lay the zip behind and stitch round the slot"], cut: [`ช่องสำเร็จ ${f1(zipW())} × 1.3 ซม. เหลือขอบไว้พับ 0.6 ซม.`, `Finished slot ${f1(zipW())} × 1.3 cm, leave 0.6 cm to fold`], machine: [`${M1[0]} ตีนผีซิป`, `${M1[1]}, zip foot`], why: ["พับขอบก่อนเย็บ ริมผ้าจะไม่ลุ่ย", "Folding first stops the edge fraying"], seen: true });
      o.push({ key: "pocket", title: ["ถุงช่องซิป", "Pocket bag"], type: "turn", colors: ["lin", "zip"], name: ["เย็บประกบ", "Plain seam"], edges: { PB: "top", F: "zip" }, ids: ["PB", "TR"],
        how: ["เย็บปากถุงติดกับเทปซิปด้านหลัง พับครึ่ง แล้วเย็บปิดข้าง", "Stitch the bag mouth to the zip tape, fold in half, close the sides"], allow: aP, cut: [`เผื่อเย็บ ${aP} ซม. ทุกด้าน`, `${aP} cm allowance all round`], machine: M1, why: ["กั้นไม่ให้ของในช่องซิปตกไปช่องใหญ่", "Keeps things from falling into the main space"], seen: false });
    }
    if (f && hw.clo !== "none") {
      const v = hw.clo === "velcro";
      o.push({ key: "closure", title: CLO_KIND[hw.clo], type: v ? "lap" : "set", colors: ["hard", "out"], name: v ? ["เย็บทาบ", "Lapped"] : hw.clo === "magnet" ? ["เจาะผ้า ใส่ขา พับขา", "Pierce, insert prongs, bend"] : ["เจาะรู แล้วตอกย้ำ", "Punch and set"], edges: { F: "clo", FI: "clo" }, ids: ["F", "FI", "TR"],
        how: v ? ["ด้านขนติดชิ้นหน้า ด้านหนามติดฝาใน เย็บรอบ 4 ด้าน", "Loop side on the front, hook side on the inner flap, stitch 4 sides"] : ["ตัวผู้ติดฝาใน ตัวเมียติดชิ้นหน้า รองผ้าแข็งด้านหลังกันผ้าขาด", "Male half on the inner flap, female on the front, with a stiff patch behind"], cut: ["ไม่ต้องเผื่อ ทำจุดกลางไว้บนแพทเทิร์น", "No allowance; mark the centre on the pattern"], machine: v ? M1 : ["เครื่องตอกหรือคีม", "Setting press or pliers"], why: ["ติดก่อนประกอบ จะไม่ทะลุออกหน้าฝา", "Fixed before assembly so it does not show through the flap"], seen: v });
    }
    if (f) {
      o.push({ key: "flap", title: ["ฝากับหลัง", "Flap to back"], type: "top", colors: ["out", "out"], name: ["เย็บ พลิก แล้วเดินเส้นทับ", "Stitch, turn, topstitch"], edges: { B: "top", FO: "top" }, ids: lp ? ["B", "FO", "LP"] : ["B", "FO"],
        how: [`หันหน้าผ้าเข้าหากัน${lp ? " สอดหูผ้าไว้กลาง" : ""} เย็บ พลิกออก แล้วเดินเส้นทับ`, `Right sides together${lp ? ", loop in the middle" : ""}, stitch, turn and topstitch`], allow: aF, cut: both(aF), machine: M1, why: ["จุดนี้รับน้ำหนักทั้งใบ ควรเย็บย้ำไปกลับ", "Carries the whole weight; backstitch it"], seen: true });
      if (l) o.push({ key: "flap_in", title: ["ฝาในกับซับหลัง", "Inner flap to lining"], type: "turn", colors: ["out", "lin"], name: ["เย็บแล้วพลิก", "Turned seam"], edges: { FI: "top", LB: "top" }, ids: ["FI", "LB"],
        how: ["หันหน้าผ้าเข้าหากัน เย็บขอบบน แล้วพลิกออกเป็นแผ่นเดียว", "Right sides together, stitch the top edge, open out"], allow: aI, cut: both(aI), machine: M1, why: ["รอยต่ออยู่ตรงปากพอดี", "The join sits right at the mouth"], seen: true });
    }
    if (g) o.push({ key: "front", title: ["หน้ากับข้าง", "Front to gusset"], type: "turn", colors: ["out", "out"], name: ["เย็บแล้วพลิก", "Turned seam"], edges: { F: "side", G: "front" }, ids: ["F", "G"], len: around("F"),
      how: ["หันหน้าผ้าเข้าหากัน เย็บซ้าย ก้น ขวา บากมุมโค้ง แล้วพลิกกลับ", "Right sides together, stitch left, bottom, right; clip the corners and turn"], allow: aG, cut: both(aG), machine: M1, why: ["พลิกแล้วริมผ้าซ่อนอยู่ข้างใน", "Turning hides the raw edge"], seen: false });
    if (l) o.push({ key: "lining", title: g ? ["ซับหน้ากับซับข้าง", "Lining front to gusset"] : ["ซับหน้ากับซับหลัง", "Lining front to back"], type: "turn", colors: ["lin", "lin"], name: ["เย็บประกบ ไม่ต้องพลิก", "Plain seam, not turned"], edges: g ? { LF: "side", LG: "front" } : { LF: "side", LB: "side" }, ids: g ? ["LF", "LG"] : ["LF", "LB"], len: around("LF"),
      how: ["เย็บเหมือนตัวนอก แต่ไม่พลิก แล้วสวมเข้าไปในตัวนอก", "Sewn like the outside but not turned, then slipped inside"], ...(g ? { allow: aL } : {}), cut: g ? both(aL) : [`เผื่อ ${aR} ซม. ตามขอบรอบใบ`, `${aR} cm, same as the outer edge`], machine: M1, why: ["ริมผ้าหันชนกันระหว่างสองชั้น ข้างในจึงเรียบร้อย", "Raw edges face each other between the layers"], seen: false });
    const mouth: BagSeam["edges"] = { F: "top", ...(l ? { LF: "top" as const } : {}), ...(g ? { G: "ends" as const, ...(l ? { LG: "ends" as const } : {}) } : {}) };
    o.push(l ? { key: "mouth", title: ["ปากกระเป๋า", "Mouth"], type: "top", colors: ["out", "lin"], name: ["เย็บ พลิก แล้วเดินเส้นทับ", "Stitch, turn, topstitch"], edges: mouth, ids: Object.keys(mouth) as PartId[],
      how: ["เย็บปากตัวนอกกับปากซับ พลิกซับเข้าใน แล้วเดินเส้นริมปาก", "Stitch outside mouth to lining mouth, turn the lining in, topstitch the edge"], allow: aM, cut: [`เผื่อเย็บ ${aM} ซม. ทั้งนอกและซับ`, `${aM} cm allowance on outside and lining`], machine: M1, why: ["เดินเส้นทับกันไม่ให้ซับปลิ้น", "Topstitching stops the lining rolling out"], seen: false }
      : { key: "mouth", title: ["ปากกระเป๋า", "Mouth"], type: "hem", colors: ["out", "out"], name: ["พับริมสองทบ แล้วเดินเส้น", "Double-fold hem"], edges: mouth, ids: Object.keys(mouth) as PartId[],
        how: ["ไม่มีซับใน จึงพับริมปากเข้าในสองทบ แล้วเดินเส้น", "No lining, so fold the edge in twice and stitch"], allow: aM, cut: [`เผื่อด้านบน ${aM} ซม.`, `${aM} cm allowance at the top`], machine: M1, why: ["ไม่มีซับช่วยปิดริม ต้องพับเก็บเอง", "Nothing else covers the raw edge"], seen: false });
    const e: BagSeam["edges"] = { B: "side" };
    if (g) { e.G = "back"; if (l) e.LG = "back"; } else { e.F = "side"; if (l) e.LF = "side"; }
    if (l) e.LB = "side";
    if (f) { e.FO = "side"; e.FI = "side"; }
    if (b) e.BN = "mid";
    const layers: BagSeam["colors"] = l ? ["out", "lin", "lin", "out"] : ["out", "out"], n = layers.length;
    o.push({ key: "around", title: b ? ["หุ้มกุ๊นรอบ", "Bind all round"] : ["ปิดรอบด้านหลัง", "Close the back"], type: b ? "bind" : "turn", colors: layers, name: b ? ["เย็บติดกัน แล้วห่อด้วยกุ๊น", "Stitch together, wrap with binding"] : ["เย็บแล้วพลิก", "Turned seam"], edges: e, ids: Object.keys(e) as PartId[], len: bindLen() - 3,
      how: b ? [`ซ้อน ${n} ชั้นให้ริมเสมอกัน เย็บเนา แล้วห่อเทปทับขอบ${f ? " เย็บวนต่อไปถึงฝา" : ""}`, `Stack ${n} layers with edges level, baste, then wrap the tape over${f ? " and carry on round the flap" : ""}`] : ["หันหน้าผ้าเข้าหากัน เย็บรอบ เว้นช่องไว้พลิก แล้วพลิกกลับ", "Right sides together, stitch round leaving a gap, then turn"],
      allow: aR, cut: b ? [`เผื่อ ${aR} ซม. เพราะเทปหุ้มขอบดิบ เทปกว้าง 2.2 ซม.`, `${aR} cm, the tape covers the raw edge; tape 2.2 cm wide`] : [`เผื่อเย็บ ${aR} ซม. ทุกชิ้น เพราะไม่มีกุ๊นหุ้ม`, `${aR} cm on every piece, as there is no binding`], machine: b ? [`${M1[0]} แล้วเข้าจักรกุ๊น`, `${M1[1]}, then binding machine`] : M1,
      why: b ? ["เริ่มและจบที่กลางก้น จุดที่มองเห็นน้อยที่สุด", "Start and end at the bottom centre, where it shows least"] : ["ไม่มีเทปปิดขอบ ริมผ้าจึงต้องซ่อนด้านใน", "No tape, so the raw edge must be hidden inside"], seen: b, ...(fn === "fold" || fn === "paint" ? rawEdgeSeam(fn, aR, M1) : {}) });
    return o;
  }

  /** รายการของที่ต้องเบิกต่อ 1 ใบ */
  function supplies(): Supply[] {
    const S = get(), h = S.hw, o: Supply[] = [], cm = (n: number): L2 => [`${f1(n)} ซม.`, `${f1(n)} cm`], pc: L2 = ["1 ชิ้น", "1 pc"], set: L2 = ["1 ชุด", "1 set"];
    o.push({ slot: "outer", name: ["ผ้าตัวนอก", "Outer cloth"], amount: areaText({ piece, count: () => 1 }, PIECE_IDS.filter((i) => shown(i) && !LINING_IDS[i] && i !== "BN")) });
    if (on("lin") || on("pock")) o.push({ slot: "lining", name: ["ผ้าซับใน", "Lining cloth"], amount: areaText({ piece, count: () => 1 }, PIECE_IDS.filter((i) => shown(i) && LINING_IDS[i])) });
    if (on("pock")) o.push({ slot: "zip", name: zipName(S), amount: cm(zipW() + 1), len: zipW() + 1 }, pullSupply(S));
    if (on("flap") && h.clo !== "none") o.push({ slot: "clo", name: CLO_KIND[h.clo], len: h.clo === "velcro" ? cloSize()[0] : undefined, amount: h.clo === "velcro" ? [`${f1(cloSize()[0])} ซม. 1 คู่`, `${f1(cloSize()[0])} cm, 1 pair`] : set });
    if (h.lab !== "none") o.push({ slot: "lab", name: LAB_KIND[h.lab], amount: pc });
    if (on("loop") && h.strap !== "none") o.push({ slot: "strap", name: strapName(S), amount: cm(S.hz.strapL / 10), len: S.hz.strapL / 10 }, { slot: "ring", name: ["ห่วงคล้องสาย", "Strap ring"], amount: pc });
    if (on("bind")) o.push({ slot: "bind", name: ["เทปกุ๊น 2.2 ซม.", "Binding tape 2.2 cm"], amount: bindAmount(S, bindLen()), len: bindLen() });
    else if (fin() === "paint") o.push({ slot: "bind", name: ["สีทาขอบ", "Edge paint"], amount: cm(bindLen() - 3), len: bindLen() - 3 });
    return o;
  }
  const sizes = (): SizeRow[] => SHAPES.flap.sizes.filter((k) => k !== "F" || on("flap")).map((k) => ({
    k, name: SIZE_NAME[k], lim: SIZE_LIM[k], get: () => (k === "D" && !on("gus") ? 0 : get().P[k]),
    set: (v) => { const s = get(), n = r1(v); if (k !== "D") { s.P[k] = n; return; } if ((n < 0.4) !== !!s.off.gus) toggleGroup(s, "gus"); if (n >= 0.4) s.P.D = n; },   // หนาเกือบ 0 = ไม่มีชิ้นข้าง
  }));
  function rows(): HwRow[] {
    const noFlap: L2 | undefined = on("flap") ? undefined : ["ใบนี้ไม่มีฝา", "This bag has no flap"], noZip: L2 | undefined = on("pock") ? undefined : ["ใบนี้ไม่มีช่องซิป", "This bag has no zip pocket"], noLoop: L2 | undefined = on("loop") ? undefined : ["ต้องมีหูผ้าก่อน", "Needs the loop first"], { fab: _f, ...straps } = STRAP_KIND; void _f;
    return [
      { slot: "clo", title: ["ตัวปิดฝา", "Closure"], kinds: CLO_KIND, gone: noFlap }, { slot: "zip", title: ["ซิป", "Zip"], kinds: ZIP_KIND, gone: noZip }, { slot: "pull", title: ["ตัวดึงซิป", "Zip pull"], kinds: PULL_KIND, gone: noZip }, { slot: "lab", title: ["ป้าย", "Label"], kinds: LAB_KIND },
      { slot: "strap", title: ["สาย", "Strap"], kinds: straps, gone: noLoop }, ...(on("loop") && get().hw.strap !== "none" ? [{ slot: "ring", title: ["ห่วงคล้องสาย", "Strap ring"] } as HwRow] : []),
      ...edgeRow(fin()), { slot: "outer", title: ["ผ้าตัวนอก", "Outer cloth"] }, ...(on("lin") || on("pock") ? [{ slot: "lining", title: ["ผ้าซับใน", "Lining cloth"] } as HwRow] : []),
    ];
  }
  function marks(id: PieceId): Mark[] {
    const o: Mark[] = [], hw = get().hw;
    if (id === "F" && on("pock")) o.push({ pts: edge("F", "zip")[0], as: "zip" });
    if (id === "F" && hw.lab !== "none") o.push({ pts: edge("F", "lab")[0], as: "label" });
    if ((id === "F" || id === "FI") && on("flap") && hw.clo !== "none") o.push({ pts: edge(id, "clo")[0], as: "part" });
    return o;
  }
  /** ลากย้ายอะไหล่ — from = ค่าก่อนเริ่มลาก */
  function move(_id: PartId, k: string, dx: number, dy: number, from: ReverseState) {
    const { P, hw } = get(), [lw, lh] = labSize(), h0 = from.hw;
    if (k === "zy") hw.zy = r1(clamp(h0.zy + dy, -(P.H - 9), 4.5));
    if (k === "cy") hw.cy = r1(clamp(h0.cy + dy, -1.5, 1.5));
    if (k === "lxy") { hw.lx = r1(clamp(h0.lx + dx, -Math.max(0, P.W - lw - 2.4), 1)); hw.ly = r1(clamp(h0.ly + dy, -1.2, Math.max(0, P.H - lh - 3))); }
  }
  const anchor = (id: PieceId): Pt => (id === "G" || id === "LG" ? [gLen(id) * 0.42, get().P.D / 2] : id === "BN" ? [bindLen() * -0.35, 0] : id === "PB" ? [0, 14] : id === "LP" ? [0, 3] : [0, piece(id).h * 0.45]);
  const def = SHAPES.flap;
  return {
    shape: "flap" as ShapeKey, groups: def.groups, hosts: def.hosts, opens: def.opens ?? null, shots: SHOTS, ids: () => PIECE_IDS.filter(shown), name: fixedName, hint: fixedHint, isLin: (id: PartId) => !!LINING_IDS[id], count: (_id: PieceId) => 1,
    sizes, rows, marks, move, anchor,
    get, on, eff, isEdit, shown, plate, gLen, gDep, around, sewTop, zipW, zipY, labC, labSize, cloY, cloSize, bindLen, pocketW, edge, piece, handles, setEdit, mismatches, seams, supplies, tape,
  };
}
export type FlapModel = ReturnType<typeof flapModel>;
/** แถว "เก็บขอบ" ในแผงอะไหล่ */
export const edgeRow = (f: Finish): HwRow[] => (f === "bind" ? [{ slot: "bind", title: ["เทปกุ๊น 2.2 ซม.", "Binding tape 2.2 cm"] }] : f === "paint" ? [{ slot: "bind", title: ["สีทาขอบ", "Edge paint"] }] : []);

/* ───────── ส่งเข้ากระดานแพทเทิร์น ───────── */
export const RV = "rv_";
export type Maker = { shape: Shape; allow: number[]; bind?: number[]; fold?: number[]; w: number; h: number };
export const n3 = (v: number) => Math.round(v * 1000) / 1000;
/** แผ่นมุมโค้งเป็น 6 จุด: ขอบ 0–4 = ซ้าย มุม ก้น มุม ขวา · ขอบ 5 = บน (จุดน้อย ช่างดัดต่อบนกระดานได้ง่าย) */
export function plateShape(s: Plate, top: number, as: number, at: number): Maker {
  const r = cornerR(s), K = 0.5523, half = halfAt(s, r), low = s.wb / 2 - r;
  const slope = (y: number) => ((s.wt - s.wb) / 2 + s.bl * 4 * (1 - (2 * y) / s.h)) / s.h, W = Math.max(halfAt(s, top), half, s.wb / 2) + Math.max(0, s.bl);
  const dy = (top - r) / 3, st = slope(top), sr = slope(r), X = (v: number) => n3(W + v), Y = (y: number) => n3(top - y);
  const nodes: PNode[] = [
    { x: X(-halfAt(s, top)), y: Y(top), ox: n3(st * dy), oy: n3(dy) },
    { x: X(-half), y: Y(r), ix: n3(-sr * dy), iy: n3(-dy), ox: n3(sr * r * K), oy: n3(r * K) },
    { x: X(-low), y: Y(0), ix: n3(-r * K), iy: 0 },
    { x: X(low), y: Y(0), ox: n3(r * K), oy: 0 },
    { x: X(half), y: Y(r), ix: n3(-sr * r * K), iy: n3(r * K), ox: n3(sr * dy), oy: n3(-dy) },
    { x: X(halfAt(s, top)), y: Y(top), ix: n3(-st * dy), iy: n3(dy) },
  ];
  return { shape: { k: "path", nodes }, allow: [as, as, as, as, as, at], w: 2 * W, h: top };
}
/**
 * ชิ้น + ตะเข็บสำหรับกระดานแพทเทิร์น — keep = ชิ้นบนกระดานตอนนี้ (ชุดเดิมที่รหัสตรงกัน เก็บวัสดุและตำแหน่งไว้)
 * เทปกุ๊นเติมให้ทีหลังใน reverseToProject (bindStrips) เหมือนกันทุกทรง
 */
export function flapToProject(state: ReverseState, keep: ProjectPiece[] = [], lang: 0 | 1 = 0): { pieces: ProjectPiece[]; seams: Seam[] } {
  const m = flapModel(() => state), old = new Map(keep.map((p) => [p.pid, p])), pieces: ProjectPiece[] = [], b = m.on("bind");
  const others = keep.filter((p) => !p.pid.startsWith(RV));
  let x = 0, y = others.length ? 60 + Math.max(...others.map((p) => p.at[1])) : 0, row = 0;
  for (const id of PIECE_IDS) {
    if (!m.shown(id) || id === "BN") continue;
    let k: Maker, foldEdges: number[] | undefined;
    if (id === "LP" || id === "PB") {
      const p = m.piece(id);
      k = { shape: { k: "rect", x: 0, y: 0, w: n3(p.w), h: n3(p.h) }, allow: [p.as, p.as, p.as, p.as], w: p.w, h: p.h };
    } else if (id === "G" || id === "LG") {
      const L = m.gLen(id), q = m.piece(id), bn = m.tape(), t0 = 0.5 - 1 / 2.6, ts = [0, t0, 0.5, 1 - t0, 1], ds = ts.map((t) => m.gDep(id, t));
      k = { shape: { k: "path", nodes: [...ts.map((t, i) => ({ x: n3(t * L), y: n3(ds[i]) })), { x: n3(L), y: 0 }, { x: 0, y: 0 }] }, allow: [q.as, q.as, q.as, q.as, q.at, bn, q.at], w: L, h: Math.max(...ds) };
    } else {
      const p = m.piece(id);
      k = plateShape(m.plate(id as PlateId), m.sewTop(id as PlateId), p.as, p.at);
      if (id === "F" && !m.on("lin")) foldEdges = [0, 0, 0, 0, 0, 2];
    }
    const pid = RV + id, prev = old.get(pid), W = k.w / 2, Y = (v: number) => n3(k.h - v), base = Math.max(...k.allow);
    if (!prev && x > 0 && x + k.w > 95) { x = 0; y += row + 6; row = 0; }
    const at: [number, number] = prev ? prev.at : [n3(x), n3(y)];
    if (!prev) { x += k.w + 5; row = Math.max(row, k.h); }
    const inner: NonNullable<ProjectPiece["inner"]> = [], rect = (q: Pt[]): Pt[] => q.map((c): Pt => [n3(W + c[0]), Y(c[1])]);
    if (id === "F") {
      if (m.on("pock")) inner.push({ id: "rv_zip", kind: "slit", name: "ช่องซิป", pts: [[n3(W - m.zipW() / 2), Y(m.zipY())], [n3(W + m.zipW() / 2), Y(m.zipY())]] });
      if (state.hw.lab !== "none") inner.push({ id: "rv_lab", kind: "mark", name: "ป้าย", pts: rect(m.edge("F", "lab")[0]) });
    }
    if ((id === "F" || id === "FI") && m.on("flap") && state.hw.clo !== "none") {
      const c = m.edge(id, "clo")[0], mid = (c[0][1] + c[2][1]) / 2, half = Math.abs(c[1][0] - c[0][0]) / 2;
      inner.push(state.hw.clo === "magnet" ? { id: "rv_clo", kind: "hw", hw: "magnet", name: "ตัวปิดฝา", pts: [[n3(W - half), Y(mid)], [n3(W + half), Y(mid)]] } : { id: "rv_clo", kind: "mark", name: "ตัวปิดฝา", pts: rect(c) });
    }
    const allowEdges = k.allow.some((v) => v !== base) ? k.allow : undefined;
    pieces.push({
      pid, name: fixedName(id)[lang], count: 1, allow: base, ...(allowEdges ? { allowEdges } : {}), ...(foldEdges ? { foldEdges } : {}), shape: k.shape, holes: [], notches: [], at,
      grain: k.h > 4 ? [[n3(W), n3(k.h * 0.35)], [n3(W), n3(k.h * 0.65)]] : [[n3(k.w * 0.4), n3(k.h / 2)], [n3(k.w * 0.6), n3(k.h / 2)]],
      ...(prev?.mats?.length ? { mats: prev.mats } : {}), ...(inner.length ? { inner } : {}), info: { ...(prev?.info ?? {}), role: LINING_IDS[id] ? "lining" : id === "LP" ? "part" : "body" },
    });
  }
  const seams: Seam[] = [], S6 = (id: PieceId, top = false): SeamSide => ({ pid: RV + id, from: top ? 5 : 0, count: top ? 1 : 5, n: 6 });
  const S7 = (id: "G" | "LG", w: "front" | "back" | "l" | "r"): SeamSide => ({ pid: RV + id, from: { front: 0, back: 5, l: 6, r: 4 }[w], count: w === "front" ? 4 : 1, n: 7 });
  const add = (id: string, a: SeamSide, c: SeamSide, kind: SeamKind, name: string, top = false, rev = false) => seams.push({ id: RV + id, a, b: c, kind, name, ...(rev ? { rev } : {}), ...(top ? { top: { off: 2, rows: 1 as const, spi: 8 } } : {}) });
  const g = m.on("gus"), l = m.on("lin"), f = m.on("flap"), last: SeamKind = b ? "bound" : "turned", all = b ? "หุ้มกุ๊นรวมกับตัวนอก" : "เย็บรวมกับตัวนอก";
  // ฝานอกมีแถบเลยลงมาใต้ปาก 1.6 ซม. — ช่วงนั้นเย็บกับข้าง/ชิ้นหน้า ไม่ใช่กับฝาใน จึงต้องแบ่งขอบเป็นช่วง
  const lens = (id: PieceId) => pieceEdges(pieces.find((p) => p.pid === RV + id)!.shape).map((e) => e.len), n2 = (v: number) => Math.round(v * 100) / 100;
  const tab = f ? (m.around("FO") - lineLen(sideLine(m.plate("FO"), m.plate("FO").h - BACK_TAB))) / 2 : 0;
  const trim = (id: PieceId, side: SeamSide): SeamSide => { const L = lens(id).slice(side.from, side.from + side.count).reduce((q, v) => q + v, 0); return f ? { ...side, t0: n2(tab), t1: n2(L - tab) } : side; };
  /** ชิ้นหลัง (และแถบของฝา) กับขอบรอบของข้าง หรือของชิ้นหน้าเมื่อไม่มีข้าง */
  const back = (id: "G" | "F", side: SeamSide, ends: [number, number], rev: boolean) => {
    add("around", S6("B"), trim(id, side), last, b ? "หุ้มกุ๊นรอบ" : "ปิดรอบด้านหลัง", false, rev);
    if (!f) return;
    const L = lens(id), fo = lens("FO"), head = rangedSide(RV + id, ends[0], side.n, 0, tab, L[ends[0]]), tail = rangedSide(RV + id, ends[1], side.n, L[ends[1]] - tab, L[ends[1]], L[ends[1]]);
    add("tab_l", rangedSide(RV + "FO", 0, 6, 0, tab, fo[0]), rev ? tail : head, last, "แถบฝาซ้าย", false, rev);
    add("tab_r", rangedSide(RV + "FO", 4, 6, fo[4] - tab, fo[4], fo[4]), rev ? head : tail, last, "แถบฝาขวา", false, rev);
  };
  if (f) { add("flap", S6("B", true), S6("FO", true), "turned", "ฝากับหลัง", true); if (l) add("flap_in", S6("LB", true), S6("FI", true), "turned", "ฝาในกับซับหลัง"); add("flap_side", trim("FO", S6("FO")), S6("FI"), last, b ? "หุ้มกุ๊นรอบฝา" : "ประกบรอบฝา"); }
  if (g) {
    add("front", S6("F"), S7("G", "front"), "turned", "หน้ากับข้าง");
    back("G", S7("G", "back"), [5, 5], true);
    if (l) { add("lining", S6("LF"), S7("LG", "front"), "turned", "ซับหน้ากับซับข้าง"); add("lin_back", S6("LB"), S7("LG", "back"), "turned", all, false, true); add("mouth_l", S7("G", "l"), S7("LG", "l"), "turned", "ปากข้างซ้าย", true); add("mouth_r", S7("G", "r"), S7("LG", "r"), "turned", "ปากข้างขวา", true); }
  } else { back("F", S6("F"), [0, 4], false); if (l) add("lining", S6("LF"), S6("LB"), "turned", all); }
  if (l) add("mouth", S6("F", true), S6("LF", true), "turned", "ปากกระเป๋า", true);
  return { pieces, seams };
}
/** รวมชุดใหม่เข้ากับของบนกระดาน: ชิ้น/ตะเข็บที่ผู้ใช้ทำเองอยู่ครบ · ชุด rv_ เดิมถูกแทนที่ */
export function mergeReverse(cur: { pieces: ProjectPiece[]; seams: Seam[] }, made: { pieces: ProjectPiece[]; seams: Seam[] }): { pieces: ProjectPiece[]; seams: Seam[] } {
  const pieces = [...cur.pieces.filter((p) => !p.pid.startsWith(RV)), ...made.pieces], pids = new Set(pieces.map((p) => p.pid));
  return { pieces, seams: [...cur.seams.filter((s) => !s.id.startsWith(RV) && pids.has(s.a.pid) && pids.has(s.b.pid)), ...made.seams] };
}
/** สรุปว่าค่าไหนยังเดาอยู่ */
export function reverseProgress(S: ReverseState, m: BagModel): { sizes: number; sizesAll: number; seams: number; seamsAll: number; shots: number; shotsAll: number } {
  const seams = m.seams(), need = m.sizes().map((r) => r.k).filter((k) => k !== "D" || S.shape !== "flap" || !S.off.gus), shots = SHOTS.filter((s) => s.need);
  return { sizes: need.filter((k) => S.sure[k]).length, sizesAll: need.length, seams: seams.filter((s) => seamSure(S, s) === "ok").length, seamsAll: seams.length, shots: shots.filter((s) => S.shots[s.key]).length, shotsAll: shots.length };
}
