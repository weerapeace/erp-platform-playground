/**
 * 🧵 ไฟล์ปัก — สูตรกลาง (ไม่มีหน้าจอ · ใช้ได้ทั้งเบราว์เซอร์และเทสต์)
 *
 *   ลายเวกเตอร์ (ชิ้นที่อ่านจาก .ai/.pdf/.svg ด้วย lib/block-print-ai · มีสีพื้น) → ฝีเข็ม → ไฟล์เครื่องปัก .DST (Tajima — ร้านส่วนใหญ่รับ)
 *
 *   ชนิดฝีเข็มต่อชิ้น:
 *     fill  = ถมเต็ม (tatami) แถวขนานกันตามมุมที่ตั้ง ฝีละ ~3.5 มม. เหลื่อมกันแบบก่ออิฐ
 *     satin = ซิกแซก ฝีเดียวพาดข้ามชิ้น (เหมาะตัวหนังสือ/เส้นกว้าง ≤ ~7 มม.) · ทิศขวางแนวยาวของชิ้นเอง
 *     run   = เดินเส้นตามขอบ
 *     auto  = ชิ้นแคบ (ความกว้างเฉลี่ย ≤ 6 มม.) ใช้ซิกแซก นอกนั้นถมเต็ม
 *     skip  = ไม่ปัก
 *   ทุกบล็อกมีฝีล็อกด้ายต้น/ท้าย · ย้ายไกลเกิน 2 มม. = ล็อก → ตัดด้าย → กระโดด · เปลี่ยนสี = ล็อก → ตัดด้าย → เปลี่ยนสี
 *
 *   ซิกแซกเลี้ยวตามเส้น + ขอบซิกแซกรอบพื้นถม = lib/embroidery-satin (ปิดได้ในค่าตั้ง satin_follow / border_mm)
 *   ชุด A (2026-12-04): ชนิดผ้า (FABRIC_KINDS) · ฝีรองพื้นหลายชั้น (ul_layers) · แตกซิกแซกยาว (satin_split) · ตัดส่วนที่ซ้อน (cut_overlap)
 *   ⚠️ ข้อจำกัด (แปลงอัตโนมัติ ไม่ใช่คน digitize) · ควรให้ร้านปักทดสอบก่อนทุกครั้ง
 *   หน่วยภายใน = มม. แกน y ชี้ลง (เหมือน lib/block-print) · DST = 0.1 มม. แกน y ชี้ขึ้น
 *   คู่มือ docs/embroidery.md
 */
import { autoGroup, eachOp, OP, pieceShapes, type BlockPiece, type FillRule } from "@/lib/block-print";
import { dirAt, insideShape, satinBorder, turningFill, turningSatin, type DirLine } from "@/lib/embroidery-satin";
import { stitchRings } from "@/lib/embroidery-edit";

export type Pt = [number, number];
export type StitchType = "auto" | "fill" | "satin" | "run" | "run3" | "applique" | "skip";
export const STITCH_TYPES: { key: StitchType; th: string; hint: string }[] = [
  { key: "auto", th: "อัตโนมัติ", hint: "ชิ้นแคบใช้ซิกแซก ชิ้นกว้างถมเต็ม" },
  { key: "fill", th: "ถมเต็ม", hint: "แถวขนานเต็มพื้นที่ (tatami)" },
  { key: "satin", th: "ซิกแซก", hint: "ฝีพาดข้ามชิ้น เงา เหมาะตัวหนังสือ" },
  { key: "run", th: "เดินเส้น", hint: "ปักตามขอบอย่างเดียว" },
  { key: "run3", th: "เดินเส้น 3 ทบ", hint: "เดินเส้นย้อนไปกลับ 3 รอบ เส้นหนาชัดกว่า (bean stitch)" },
  { key: "applique", th: "ผ้าติด", hint: "เดินเส้นวางผ้า → เครื่องหยุดให้วางผ้าที่ตัดไว้ → ปักยึด → ซิกแซกปิดขอบ (ใบสั่งปักมีแพตเทิร์นตัดผ้าขนาดจริง)" },
  { key: "skip", th: "ไม่ปัก", hint: "ข้ามชิ้นนี้" },
];
/** ผ้าติด: ความกว้างซิกแซกปิดขอบเริ่มต้น (มม.) — ตั้งรายชิ้นได้ด้วยช่องความกว้างขอบ */
export const APPLIQUE_COVER = 3;
export const isStitchType = (v: unknown): v is StitchType => STITCH_TYPES.some((t) => t.key === v);

/** ตั้งค่าต่อ 1 สี (สีด้าย) */
export type ColorSetting = { type: StitchType; angle: number; thread: string; on: boolean };
/** ตั้งค่างานปัก (เก็บใน embroidery_designs.settings) */
export type EmbSettings = {
  /** กว้างจริงที่จะปัก (มม.) — สูงคิดตามสัดส่วน */ width_mm: number;
  /** ระยะห่างแถวถมเต็ม (มม.) ยิ่งน้อยยิ่งแน่น */ fill_spacing: number;
  /** ระยะห่างฝีซิกแซก (มม.) */ satin_spacing: number;
  /** ความยาวฝีถมเต็ม (มม.) */ fill_len: number;
  /** ความยาวฝีเดินเส้น (มม.) */ run_len: number;
  /** ชดเชยผ้าหด — ยืดปลายฝีออกข้างละ (มม.) */ pull_comp: number;
  /** ตั้งค่าตามสี — key = "#rrggbb" */ colors: Record<string, ColorSetting>;
  /** ลำดับสีที่ปัก (สีที่ไม่อยู่ในนี้ต่อท้ายตามลำดับในไฟล์) */ color_order: string[];
  /** ชนิดฝีเข็มรายชิ้น (ทับค่าของสี) — key = id ชิ้น */ piece_types: Record<string, StitchType>;
  /** ฝีรองพื้นอัตโนมัติ (ใต้ถมเต็ม/ซิกแซก) */ underlay: boolean;
  /** ย้ายไกลเกินนี้ (มม.) = ตัดด้าย · ใกล้กว่า = กระโดดไม่ตัด */ trim_at: number;
  /** สีพื้นผ้า (ภาพตัวอย่าง/ใบสั่งปัก) */ fabric: string;
  /** ซิกแซกเลี้ยวตามเส้น (false = ทิศเดียวทั้งชิ้นแบบเดิม) */ satin_follow: boolean;
  /** ขอบซิกแซกรอบพื้นถม กว้าง (มม.) · 0 = ไม่ใส่ */ border_mm: number;
  /** ถมเต็ม: ชิ้นยาวตั้งมุมแถวตามรูปทรงเอง (ไม่ใช้มุมของสี) */ fill_auto_angle: boolean;
  /** ตั้งค่ารายชิ้น (ทับค่าของสี/ทั้งงาน) — key = id ชิ้น */ piece_opts: Record<string, PieceOpt>;
  /** ลำดับปักที่ตั้งเอง (id ชิ้น) · ว่าง = อัตโนมัติ (ตามลำดับสี แล้วใกล้สุดก่อน) */ sequence: string[];
  /** ชนิดผ้าที่เลือก (ค่าตั้งชุดตามผ้า · "" = ตั้งเอง) */ fabric_kind: FabricKind | "";
  /** ชั้นฝีรองพื้นทั้งงาน · ว่าง = อัตโนมัติตามความกว้างชิ้น */ ul_layers: UlLayer[];
  /** ซิกแซกยาวเกินนี้ (มม.) แตกเป็นฝีถี่ */ satin_split: number;
  /** ตัดส่วนที่ถูกสีอื่นปักทับ (ไม่ปักซ้อน) */ cut_overlap: boolean;
  /** เดินด้ายซ่อนใต้ชิ้นสีเดียวกันที่จะปักทับ แทนการตัดด้าย (B3) */ hide_travel: boolean;
  /** ลายถมเต็มทั้งงาน (B2) — ตั้งรายชิ้นทับได้ */ fill_pattern: FillPattern;
  /** ทิศฝีถมอัตโนมัติ: diag = เฉียงตามรูปทรง (แบบเดิม) · along = ตามแนวยาวชิ้น ตั้ง/นอน (แบบช่าง · ชุด P) */ fill_dir: FillDir;
  /** ช่องไฟขั้นต่ำระหว่างชิ้นสีเดียวกันที่อยู่ชิดกัน (มม.) — หดขอบชิ้นเข้าเผื่อผ้าดึง · 0 = ปิด (ชุด P) */ gap_mm: number;
  /** รวมชิ้นสีเดียวกันที่ขอบติดกันเป็นผืนเดียวตอนปัก (ไม่แก้ชิ้นในงาน · ชิ้นที่ตั้งค่ารายชิ้น/ตัดด้วยมีดไม่ถูกรวม) (ชุด Q) */ merge_touch: boolean;
  /** ถมแน่นแบบร้าน (ชุด S): พื้นถมถี่ขึ้นเกือบเท่าตัว · ชิ้นถมที่อยู่ใกล้กันใช้ทิศเดียวกัน (ดูเป็นก้อนเดียว) — ไม่รวมชิ้นที่ไม่แตะกันจริง (รวมแล้วต้องตัดด้ายในชิ้นเพิ่ม) */ full_fill: boolean;
};
export type FillDir = "diag" | "along";
/**
 * ลายถมเต็ม (B2) = ตำแหน่งที่เข็มแทงในแต่ละแถว เรียงให้เกิดลายบนผิวงาน (แถวยังขนานกันเหมือนเดิม)
 *   standard = เหลื่อม 1/3 (เรียบ ไม่เห็นลาย) · brick = ก่ออิฐ · wave = คลื่น · diamond = ข้าวหลามตัด · radial = วงซ้อนจากกลางชิ้น
 *   ใช้กับถมเต็มแถวขนาน (ไม่ใช้กับถมที่ลากเส้นทิศ ≥ 2 เส้น และซิกแซก)
 */
export type FillPattern = "standard" | "brick" | "wave" | "diamond" | "radial";
export const FILL_PATTERNS: { key: FillPattern; th: string; hint: string }[] = [
  { key: "standard", th: "เรียบ", hint: "ผิวเรียบ ไม่เห็นลาย (ค่าเริ่ม)" },
  { key: "brick", th: "ก่ออิฐ", hint: "รอยแทงเหลื่อมครึ่งฝี เห็นเป็นแนวอิฐ" },
  { key: "wave", th: "คลื่น", hint: "รอยแทงเป็นเส้นคลื่น" },
  { key: "diamond", th: "ข้าวหลามตัด", hint: "รอยแทงไขว้กันเป็นตาราง (ฝีถี่ขึ้นเล็กน้อย)" },
  { key: "radial", th: "วงกลม", hint: "รอยแทงเป็นวงซ้อนจากกลางชิ้น" },
];
export const isFillPattern = (v: unknown): v is FillPattern => FILL_PATTERNS.some((p) => p.key === v);
/** ชั้นฝีรองพื้น: edge = เดินรอบขอบ (หดเข้า) · zigzag = ซิกแซกห่าง · fill = ถมบางตั้งฉาก · center = เดินเส้นกลาง (เฉพาะซิกแซก) */
export type UlLayer = "edge" | "zigzag" | "fill" | "center";
export const UL_LAYERS: { key: UlLayer; th: string; hint: string }[] = [
  { key: "edge", th: "เดินรอบขอบ", hint: "ยึดผ้าตามขอบก่อน ขอบคม" },
  { key: "zigzag", th: "ซิกแซกห่าง", hint: "ยกด้ายบนให้นูน กันจมในผ้ายืด/ผ้าขนหนู" },
  { key: "fill", th: "ถมบางตั้งฉาก", hint: "ปูพื้นใต้ถมเต็ม ผ้าไม่ย่น" },
  { key: "center", th: "เดินเส้นกลาง", hint: "ใต้ซิกแซกแคบ (ตัวหนังสือ)" },
];
export const isUlLayer = (v: unknown): v is UlLayer => UL_LAYERS.some((l) => l.key === v);
export type FabricKind = "woven" | "thin" | "knit" | "polo" | "towel" | "cap" | "denim";
/** ค่าตั้งตามชนิดผ้า — กดแล้วตั้ง ความแน่น · ชดเชยผ้าหด · ฝีรองพื้น · แตกซิกแซก ให้ (ยังปรับเองต่อได้) */
export const FABRIC_KINDS: { key: FabricKind; th: string; hint: string; fill_spacing: number; satin_spacing: number; pull_comp: number; ul_layers: UlLayer[]; satin_split: number }[] = [
  { key: "woven", th: "ผ้าทอทั่วไป", hint: "เชิ้ต ผ้าคอตตอนทอ", fill_spacing: 0.45, satin_spacing: 0.4, pull_comp: 0.2, ul_layers: [], satin_split: 7 },
  { key: "thin", th: "ผ้าบาง", hint: "ผ้าบาง ผ้ามัน", fill_spacing: 0.5, satin_spacing: 0.45, pull_comp: 0.15, ul_layers: ["edge"], satin_split: 7 },
  { key: "knit", th: "ผ้ายืด", hint: "เสื้อยืด ผ้าคอตตอนยืด", fill_spacing: 0.42, satin_spacing: 0.38, pull_comp: 0.3, ul_layers: ["edge", "zigzag"], satin_split: 7 },
  { key: "polo", th: "โปโล", hint: "ผ้าจูติ/ทอปิเก้", fill_spacing: 0.42, satin_spacing: 0.38, pull_comp: 0.25, ul_layers: ["edge", "fill"], satin_split: 7 },
  { key: "towel", th: "ผ้าขนหนู", hint: "ผ้าขนหนู ฟลีซ ผ้าขนนุ่ม", fill_spacing: 0.38, satin_spacing: 0.35, pull_comp: 0.3, ul_layers: ["edge", "zigzag", "fill"], satin_split: 6 },
  { key: "cap", th: "หมวก", hint: "หน้าหมวกแข็ง", fill_spacing: 0.4, satin_spacing: 0.38, pull_comp: 0.2, ul_layers: ["center", "edge"], satin_split: 6 },
  { key: "denim", th: "ยีนส์ / ผ้าหนา", hint: "ยีนส์ แคนวาส", fill_spacing: 0.4, satin_spacing: 0.36, pull_comp: 0.15, ul_layers: ["edge"], satin_split: 8 },
];
export const isFabricKind = (v: unknown): v is FabricKind => FABRIC_KINDS.some((f) => f.key === v);
/** ตั้งค่ารายชิ้น · lines = เส้นทิศฝีเข็มที่ลากเอง (มม. พิกัดในไฟล์ เหมือน ax/ay ของชิ้น — ย่อขยายงานแล้วยังตรง) */
export type PieceOpt = { angle?: number; spacing?: number; underlay?: boolean; lines?: DirLine[]; /** เก็บขอบรายชิ้น (ไม่ตั้ง = ตามงาน) */ edge?: EdgeMode; /** ความกว้างขอบซิกแซก (มม.) */ edge_mm?: number; /** ชั้นฝีรองพื้นของชิ้นนี้ (ไม่ตั้ง = ตามงาน) */ ul?: UlLayer[]; /** ไม่ตัดส่วนที่ถูกทับ (ปักเต็มชิ้น) */ keep_under?: boolean; /** ลายถมเต็มของชิ้นนี้ (B2) */ pattern?: FillPattern };
/** เก็บขอบ: none = ไม่เก็บ · run = เดินเส้นรอบขอบ · satin = ซิกแซกขอบ (วงที่แคบ/สั้นเกินซิกแซก = เดินเส้นแทน) */
export type EdgeMode = "none" | "run" | "satin";
export const EDGE_MODES: { key: EdgeMode; th: string; hint: string }[] = [
  { key: "none", th: "ไม่เก็บขอบ", hint: "ปักแค่พื้น" },
  { key: "run", th: "เดินเส้นรอบ", hint: "เดินเส้นรอบขอบ ทับหลังพื้น ขอบคมเรียบ" },
  { key: "satin", th: "ซิกแซกขอบ", hint: "ซิกแซกคร่อมขอบเข้าด้านใน (แบบอาร์ม) ตั้งความกว้างได้" },
];
/** ชนิดฝีที่มีขอบในตัว (ไม่ต้อง/ตั้งเก็บขอบไม่ได้) · ผ้าติดมีซิกแซกปิดขอบในตัว */
export const edgeless = (t: StitchType | ResolvedType) => t === "run" || t === "run3" || t === "skip" || t === "applique";

export const DEFAULTS = { fill_spacing: 0.45, satin_spacing: 0.4, fill_len: 3.5, run_len: 2.5, pull_comp: 0.2, angle: 45, trim_at: 4, fabric: "#ffffff", border_mm: 1.2, satin_split: 7 };
/** ส่วนล่างที่ถูกตัดยังปักลึกเข้าไปใต้ชิ้นบนเท่านี้ (มม.) กันเห็นช่องผ้าตรงรอยต่อ */
export const CUT_OVERLAP_MM = 0.4;
export const LIMITS = { gap_max: 1.5, width_min: 5, width_max: 400, spacing_min: 0.2, spacing_max: 2, len_min: 1, len_max: 7, comp_max: 1, trim_min: 2, trim_max: 12, border_max: 4, split_min: 4, split_max: 12 };
/** สีพื้นผ้าที่เลือกได้เร็ว */
export const FABRICS: { hex: string; th: string }[] = [
  { hex: "#ffffff", th: "ขาว" }, { hex: "#f3ead8", th: "ครีม" }, { hex: "#c8a97e", th: "กากี" }, { hex: "#7a4a2a", th: "น้ำตาล" },
  { hex: "#1f2a44", th: "กรม" }, { hex: "#2b2b2b", th: "ดำ" }, { hex: "#8a1c1c", th: "แดงเลือดหมู" }, { hex: "#5b6b4a", th: "เขียวขี้ม้า" },
];
/** ความกว้างเฉลี่ยที่ "อัตโนมัติ" เปลี่ยนจากซิกแซกเป็นถมเต็ม */
export const AUTO_SATIN_MAX = 6;
/** อัตโนมัติ: ชิ้นที่ออกมาเป็นซิกแซกแต่มีฝียาวเกินนี้ (มม.) = เปลี่ยนเป็นถมเต็ม (ชิ้นแคบโดยเฉลี่ยแต่บางช่วงกว้าง เช่น สามเหลี่ยม · ฝียาวเกี่ยวง่าย) */
export const AUTO_SATIN_CAP = 7;
/** แบบช่าง: ชิ้นซิกแซกที่เส้นกลางแตกกิ่งเกินนี้ (รูปซับซ้อน เช่น เสาชิงช้า+พื้น) และกว้างพอ = ถมเต็มแทน — ซิกแซกเลี้ยวตามกิ่งเยอะ ๆ ฝีจะแผ่ไม่เป็นระเบียบ */
export const AUTO_SATIN_BRANCHES = 4;
/** แบบช่าง: ซิกแซกยาวสุดไม่เกินนี้ (มม.) — ไฟล์ช่างจริงฝีซิกแซกแทบทั้งหมดสั้นกว่า 5 มม. (ยาวกว่านี้ใช้ถมแนวตั้ง/นอน) */
export const PRO_SATIN_CAP = 5.5;
/** ซิกแซกกว้างกว่านี้ ด้ายหลวม/เกี่ยวง่าย → แบ่งฝีกลางทาง */
export const SATIN_SPLIT = 8;
/** ฝีที่ยาวที่สุดที่ไฟล์ DST เขียนได้ใน 1 คำสั่ง (12.1 มม.) */
const DST_MAX = 12.1;
const TRAVEL_STITCH_MAX = 2;
/** เดินด้ายซ่อนใต้ชิ้นที่จะปักทับได้ไกลสุด (มม.) */
const HIDE_TRAVEL_MAX = 25;
/** ถมแน่นแบบร้าน (ชุด S) — วัดจากไฟล์ร้านจริง: แถวห่าง ~0.2 มม. ฝียาว 2-5 มม. (เราใช้ 0.25 เผื่อผ้าย่น) */
export const FULL_FILL_SPACING = 0.25;
export const FULL_FILL_LEN = 4;
/** แบบร้าน: ชิ้นถมสีเดียวกันห่างไม่ถึงนี้ (มม.) = กลุ่มเดียวกัน ใช้ทิศฝีของชิ้นใหญ่สุด (ผิวสะท้อนแสงเท่ากันทั้งก้อน) */
export const FULL_CLUSTER_MM = 1.5;
/** เดินด้ายอ้อมซ่อนใต้ชิ้นที่ยังไม่ปัก: ทางเดินยาวสุด (มม.) */
const HIDE_PATH_MAX = 30;
/** เดินด้ายซ่อน: ข้ามผ้าเปล่า (ช่องไฟระหว่างชิ้น) รวมได้ไม่เกิน (มม.) — ฝีสั้นขนาดนี้แทบไม่เห็น ดีกว่าตัดด้าย */
const HIDE_BRIDGE_MM = 1.2;
const TIE = 0.4;

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** สีของชิ้น (ไม่มีสี = ดำ) */
export const pieceColor = (p: BlockPiece) => p.color ?? "#000000";

/** สีทั้งหมดในงาน ตามลำดับที่เจอในไฟล์ (onlyOn = เฉพาะชิ้นที่เลือกปัก) */
export function colorsOf(pieces: BlockPiece[], onlyOn = false): string[] {
  const out: string[] = [];
  for (const p of pieces) { if (onlyOn && !isActive(p)) continue; const c = pieceColor(p); if (!out.includes(c)) out.push(c); }
  return out;
}
/** ชิ้นที่เลือกปัก (ติ๊ก on และไม่ใช่พื้นหลัง) */
export const isActive = (p: BlockPiece) => p.on !== false && p.kind !== "background";

/** ค่าตั้งต้นของงานใหม่ */
export function defaultSettings(pieces: BlockPiece[], widthMm: number): EmbSettings {
  const colors: Record<string, ColorSetting> = {};
  for (const c of colorsOf(pieces)) colors[c] = { type: "auto", angle: DEFAULTS.angle, thread: "", on: true };
  return {
    width_mm: clamp(r2(widthMm || 80), LIMITS.width_min, LIMITS.width_max),
    fill_spacing: DEFAULTS.fill_spacing, satin_spacing: DEFAULTS.satin_spacing, fill_len: DEFAULTS.fill_len,
    run_len: DEFAULTS.run_len, pull_comp: DEFAULTS.pull_comp, colors, color_order: colorsOf(pieces), piece_types: {},
    underlay: true, trim_at: DEFAULTS.trim_at, fabric: DEFAULTS.fabric, satin_follow: true, border_mm: DEFAULTS.border_mm,
    fill_auto_angle: true, piece_opts: {}, sequence: [], fabric_kind: "", ul_layers: [], satin_split: DEFAULTS.satin_split, cut_overlap: true, hide_travel: true, fill_pattern: "standard", fill_dir: "diag", gap_mm: 0, merge_touch: false, full_fill: false,
  };
}

/** ตรวจ/ทำความสะอาดค่าตั้ง (จากหน้าเว็บ/ฐานข้อมูล) */
export function cleanSettings(raw: unknown, pieces: BlockPiece[]): EmbSettings {
  const o = (raw ?? {}) as Record<string, unknown>;
  const base = defaultSettings(pieces, num(o.width_mm, 80));
  const colors: Record<string, ColorSetting> = {};
  const rc = (o.colors ?? {}) as Record<string, Record<string, unknown>>;
  for (const c of Object.keys(base.colors)) {
    const v = rc[c] ?? {};
    colors[c] = {
      type: isStitchType(v.type) ? v.type : "auto",
      angle: ((Math.round(num(v.angle, DEFAULTS.angle)) % 180) + 180) % 180,
      thread: String(v.thread ?? "").trim().slice(0, 60),
      on: v.on !== false,
    };
  }
  const order = Array.isArray(o.color_order) ? (o.color_order as unknown[]).map(String).filter((c) => c in colors) : [];
  for (const c of Object.keys(colors)) if (!order.includes(c)) order.push(c);
  const ids = new Set(pieces.map((p) => p.id));
  const pt: Record<string, StitchType> = {};
  for (const [k, v] of Object.entries((o.piece_types ?? {}) as Record<string, unknown>)) if (ids.has(k) && isStitchType(v)) pt[k] = v;
  return {
    width_mm: base.width_mm,
    fill_spacing: clamp(num(o.fill_spacing, DEFAULTS.fill_spacing), LIMITS.spacing_min, LIMITS.spacing_max),
    satin_spacing: clamp(num(o.satin_spacing, DEFAULTS.satin_spacing), LIMITS.spacing_min, LIMITS.spacing_max),
    fill_len: clamp(num(o.fill_len, DEFAULTS.fill_len), LIMITS.len_min, LIMITS.len_max),
    run_len: clamp(num(o.run_len, DEFAULTS.run_len), LIMITS.len_min, LIMITS.len_max),
    pull_comp: clamp(num(o.pull_comp, DEFAULTS.pull_comp), 0, LIMITS.comp_max),
    colors, color_order: order, piece_types: pt,
    underlay: o.underlay !== false,
    trim_at: clamp(num(o.trim_at, DEFAULTS.trim_at), LIMITS.trim_min, LIMITS.trim_max),
    fabric: typeof o.fabric === "string" && /^#[0-9a-f]{6}$/i.test(o.fabric) ? o.fabric.toLowerCase() : DEFAULTS.fabric,
    satin_follow: o.satin_follow !== false,
    border_mm: r2(clamp(num(o.border_mm, DEFAULTS.border_mm), 0, LIMITS.border_max)),
    fill_auto_angle: o.fill_auto_angle !== false,
    piece_opts: cleanPieceOpts(o.piece_opts, ids),
    sequence: Array.isArray(o.sequence) ? [...new Set((o.sequence as unknown[]).map(String).filter((id) => ids.has(id)))] : [],
    fabric_kind: isFabricKind(o.fabric_kind) ? o.fabric_kind : "",
    ul_layers: cleanLayers(o.ul_layers),
    satin_split: r2(clamp(num(o.satin_split, DEFAULTS.satin_split), LIMITS.split_min, LIMITS.split_max)),
    cut_overlap: o.cut_overlap !== false,
    hide_travel: o.hide_travel !== false,
    fill_pattern: isFillPattern(o.fill_pattern) ? o.fill_pattern : "standard",
    fill_dir: o.fill_dir === "along" ? "along" : "diag",
    gap_mm: r2(clamp(num(o.gap_mm, 0), 0, LIMITS.gap_max)),
    merge_touch: o.merge_touch === true,
    full_fill: o.full_fill === true,
  };
}

/** ชั้นฝีรองพื้น: เฉพาะค่าที่รู้จัก ไม่ซ้ำ เรียงตามลำดับปัก (center → edge → zigzag → fill) */
export function cleanLayers(v: unknown): UlLayer[] {
  if (!Array.isArray(v)) return [];
  const set = new Set(v.filter(isUlLayer));
  return (["center", "edge", "zigzag", "fill"] as UlLayer[]).filter((l) => set.has(l));
}

/** ตั้งค่ารายชิ้น: ตัดชิ้นที่ไม่มีแล้ว · ตัวเลขอยู่ในช่วง · เส้นทิศไม่เกิน 20 เส้นต่อชิ้น · ชิ้นที่ไม่มีค่าอะไรเลยไม่เก็บ */
function cleanPieceOpts(raw: unknown, ids: Set<string>): Record<string, PieceOpt> {
  const out: Record<string, PieceOpt> = {};
  for (const [id, v] of Object.entries((raw ?? {}) as Record<string, Record<string, unknown>>)) {
    if (!ids.has(id) || !v || typeof v !== "object") continue;
    const o: PieceOpt = {};
    if (v.angle != null && Number.isFinite(Number(v.angle))) o.angle = ((Math.round(Number(v.angle)) % 180) + 180) % 180;
    if (v.spacing != null && Number.isFinite(Number(v.spacing))) o.spacing = r2(clamp(Number(v.spacing), LIMITS.spacing_min, LIMITS.spacing_max));
    if (typeof v.underlay === "boolean") o.underlay = v.underlay;
    if (v.edge === "none" || v.edge === "run" || v.edge === "satin") o.edge = v.edge;
    if (v.edge_mm != null && Number.isFinite(Number(v.edge_mm))) o.edge_mm = r2(clamp(Number(v.edge_mm), 0.3, LIMITS.border_max));
    if (Array.isArray(v.ul)) { const ul = cleanLayers(v.ul); if (ul.length) o.ul = ul; }
    if (v.keep_under === true) o.keep_under = true;
    if (isFillPattern(v.pattern)) o.pattern = v.pattern;
    if (Array.isArray(v.lines)) {
      const ls = (v.lines as unknown[]).filter((l): l is number[] => Array.isArray(l) && l.length === 4 && l.every((n) => Number.isFinite(Number(n))))
        .map((l) => l.map((n) => Math.round(Number(n) * 1000) / 1000) as DirLine).filter(([a, b, c, d]) => Math.hypot(c - a, d - b) > 0.01).slice(0, 20);
      if (ls.length) o.lines = ls;
    }
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}

/**
 * มุมแถวของชิ้น (ถมเต็ม/ซิกแซกทิศเดียว): ตั้งเองรายชิ้น > เส้นทิศที่ลาก (ทิศฝีเข็มตรงกลางชิ้น) > ชิ้นยาว + ตั้งมุมตามรูปทรง > มุมของสี
 *   ถมเต็มตามรูปทรง = แนวยาวของชิ้น + 45° (แถวเฉียงข้ามชิ้นสม่ำเสมอทุกชิ้น ไม่ใช่ 45° ของหน้ากระดาษ)
 */
export function pieceAngle(rings: Pt[][], type: ResolvedType, st: EmbSettings, colorAngle: number, po: PieceOpt, lines: DirLine[]): number {
  if (po.angle != null) return po.angle;
  if (lines.length) {
    let n = 0, mx = 0, my = 0;
    for (const r of rings) for (const p of r) { n++; mx += p[0]; my += p[1]; }
    const d = dirAt(lines, n ? [mx / n, my / n] : [0, 0]);
    // ทิศฝีเข็ม = ทิศเส้นที่ลาก → แถวถมเต็มวิ่งตามเส้นนั้น
    if (d) return ((Math.atan2(d[1], d[0]) * 180) / Math.PI + 180) % 180;
  }
  if (type === "fill" && st.fill_dir === "along") return alongAngle(rings);
  if (type === "fill" && st.fill_auto_angle !== false) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const ax = mainAxisDeg(rings), t = (-ax * Math.PI) / 180;
    for (const r of rings) for (const [x, y] of r) { const u = x * Math.cos(t) - y * Math.sin(t), v = x * Math.sin(t) + y * Math.cos(t); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    if (y1 - y0 > 0 && (x1 - x0) / (y1 - y0) >= 1.6) return Math.round(ax + 45) % 180;
  }
  return colorAngle;
}

/**
 * ทิศฝีถมแบบช่าง (ชุด P): ฝีวิ่งตามแนวยาวของชิ้น — ใกล้แนวนอน/ตั้งไม่เกิน 20° = ปัดเป็นนอน/ตั้งพอดี (ผิวเรียบสะท้อนแสงเท่ากันทั้งงาน)
 *   ชิ้นค่อนข้างกลม/เหลี่ยมจัตุรัส (ยาว:กว้าง < 1.3) = ฝีแนวตั้ง แบบงานช่างตัวอย่าง (ตัวโบสถ์ · ต้นไม้)
 */
export function alongAngle(rings: Pt[][]): number {
  const ax = mainAxisDeg(rings), t = (-ax * Math.PI) / 180;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { const u = x * Math.cos(t) - y * Math.sin(t), v = x * Math.sin(t) + y * Math.cos(t); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const ratio = y1 - y0 > 0 ? (x1 - x0) / (y1 - y0) : 99;
  if (ratio < 1.3) return 90;
  const a = Math.round(ax) % 180;
  if (a <= 20 || a >= 160) return 0;
  if (Math.abs(a - 90) <= 20) return 90;
  return a;
}

/** จุดอยู่ในชิ้นไหม (ตามวิธีเติมสีของชิ้น) */
export function pointInRings(rings: Pt[][], fill: FillRule, x: number, y: number): boolean {
  let wind = 0, cross = 0;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y)) {
      const xc = xj + ((y - yj) * (xi - xj)) / (yi - yj);
      if (xc > x) { cross++; wind += yi > yj ? 1 : -1; }
    }
  }
  return fill === "evenodd" ? cross % 2 === 1 : wind !== 0;
}

/**
 * กันช่องไฟ (ชุด P): ชิ้นสีเดียวกันที่ขอบห่างกันน้อยกว่า gap + ชดเชยผ้าหด 2 ข้าง → ดึงปลายฝีช่วงนั้นถอยเข้าในชิ้นข้างละครึ่ง ให้ปักจริงยังเหลือช่องเท่า gap
 *   (เดิมชดเชยผ้าหดยืดปลายฝีออกทุกด้าน วงซ้อน/ตัวหนังสือชิดกันเลยติดกันบนผ้า)
 *   ไม่แก้รูปทรงชิ้น (แก้รูปทรงแล้วเส้นกลางของซิกแซกเพี้ยน ก้านตัว d หาย) — ขยับเฉพาะจุดแทงเข็มที่ใกล้ชิ้นข้างเคียง ถอยไปทางจุดข้าง ๆ (ข้ามแนวชิ้น)
 *   ไม่ยุ่ง: ชิ้นต่างสีที่ชนกัน (ตั้งใจให้ชิด) · ชิ้นที่ชิดสนิท/ซ้อนกัน (รูปเดียวกัน เช่น ก้าน+ตัว d) · ถอยได้ไม่เกิน 45% ของฝีนั้น
 *   คืนฟังก์ชัน (ลำดับชิ้น, บล็อก) → บล็อกใหม่
 */
export function gapKeeper(items: { rings: Pt[][]; fill: FillRule; color: string; on: boolean }[], gap: number, comp: number): (k: number, blocks: Pt[][]) => Pt[][] {
  const reach = gap + 2 * comp;
  if (!(gap > 0)) return (_k, b) => b;
  // ตารางเส้นขอบ (ช่องละ 2 มม.) — หาเส้นขอบชิ้นอื่นที่ใกล้จุดได้เร็ว
  const C = 2;
  const grid = new Map<string, { k: number; a: Pt; b: Pt }[]>();
  items.forEach((t, k) => {
    if (!t.on) return;
    for (const r of t.rings) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      const gx0 = Math.floor((Math.min(a[0], b[0]) - reach) / C), gx1 = Math.floor((Math.max(a[0], b[0]) + reach) / C);
      const gy0 = Math.floor((Math.min(a[1], b[1]) - reach) / C), gy1 = Math.floor((Math.max(a[1], b[1]) + reach) / C);
      for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) { const key = gx + ":" + gy; const l = grid.get(key); if (l) l.push({ k, a, b }); else grid.set(key, [{ k, a, b }]); }
    }
  });
  const segDist = (p: Pt, a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy || 1e-12; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); return Math.hypot(a[0] + u * dx - p[0], a[1] + u * dy - p[1]); };
  /** ระยะถึงชิ้นสีเดียวกันที่ใกล้สุด (ไม่นับชิ้นตัวเอง) · ชิ้นที่ชิดสนิท/ซ้อนกับชิ้นนี้ไม่นับ */
  const touching = new Map<number, Set<number>>();
  const touches = (k: number, j: number) => {
    let s = touching.get(k);
    if (!s) { s = new Set(); touching.set(k, s); }
    return s.has(j);
  };
  const gapAt = (k: number, p: Pt): number => {
    const cell = grid.get(Math.floor(p[0] / C) + ":" + Math.floor(p[1] / C));
    if (!cell) return Infinity;
    let d = Infinity, who = -1;
    for (const s of cell) {
      if (s.k === k || items[s.k].color !== items[k].color || touches(k, s.k)) continue;
      const dd = segDist(p, s.a, s.b);
      if (dd < d) { d = dd; who = s.k; }
    }
    if (who >= 0 && pointInRings(items[who].rings, items[who].fill, p[0], p[1])) {
      // ปลายฝีล้ำเข้าชิ้นข้างเคียง: ยังอยู่ในชิ้นตัวเอง = สองชิ้นซ้อนกันจริง (ไม่ใช่ช่องไฟ) · อยู่นอกชิ้นตัวเอง = ล้ำเพราะชดเชยผ้าหด → ดึงกลับ (ระยะติดลบ)
      return pointInRings(items[k].rings, items[k].fill, p[0], p[1]) ? Infinity : -d;
    }
    return d;
  };
  // ชิ้นที่ขอบชิดสนิท (ห่างไม่ถึง TOUCH_MM สักจุด) = รูปเดียวกัน → ไม่กันช่องระหว่างคู่นี้
  items.forEach((t, k) => {
    if (!t.on) return;
    for (const r of t.rings) for (const p of r) {
      const cell = grid.get(Math.floor(p[0] / C) + ":" + Math.floor(p[1] / C));
      if (!cell) continue;
      for (const s of cell) if (s.k !== k && items[s.k].color === t.color && segDist(p, s.a, s.b) < TOUCH_MM) { touches(k, s.k); touching.get(k)!.add(s.k); }
    }
  });
  return (k, blocks) => {
    if (!items[k]?.on) return blocks;
    return blocks.map((b) => b.map((p, i) => {
      const d = gapAt(k, p);
      if (!(d < reach)) return p;
      const inset = comp + (gap - d) / 2;
      if (!(inset > 0.01)) return p;
      const a = b[i - 1] ?? b[i + 1], c = b[i + 1] ?? b[i - 1];
      if (!a || !c) return p;
      const tx = (a[0] + c[0]) / 2 - p[0], ty = (a[1] + c[1]) / 2 - p[1];
      const L = Math.hypot(tx, ty);
      if (L < 0.05) return p;
      const m = Math.min(inset, L * 0.45);
      return [p[0] + (tx / L) * m, p[1] + (ty / L) * m] as Pt;
    }));
  };
}

/**
 * ปุ่ม "ปักแบบช่างมืออาชีพ" (ชุด P · 2026-12-05) — เทียบจากไฟล์ช่างจริง (good goods 7,973 ฝี):
 *   ส่วนแคบ = ซิกแซกตามโค้ง · ส่วนกว้าง = ถมฝีขนานแนวตั้ง/นอน · ไม่เดินขอบรอบชิ้น · ถมถี่ 0.4 มม. · กันช่องไฟ 0.6 มม.
 *   ล้างชนิดฝี ถม/ซิกแซก ที่ตั้งรายชิ้นและมุม/ความแน่น/ขอบรายชิ้น (เส้นทิศที่ลากไว้ยังอยู่) · ไม่แตะ เดินเส้น/ผ้าติด/ไม่ปัก
 */
export const PRO_GAP_MM = 0.6;
/** แบบช่าง: ซิกแซกแตกกิ่งเกินนี้ = ถมแทน (กิ่งเยอะ = ฝีแฉกเป็นพัดตรงทางแยก) */
export const PRO_SATIN_BRANCHES = 2;
/** แบบช่าง: ซิกแซกกว้างตั้งแต่นี้ (มม.) ใส่ฝีรองพื้นเดินขอบด้วย */
const PRO_UL_EDGE_MIN = 2;
const TOUCH_MM = 0.12;
export function proSettings(st: EmbSettings): EmbSettings {
  const colors: Record<string, ColorSetting> = {};
  for (const [c, v] of Object.entries(st.colors)) colors[c] = v.type === "fill" || v.type === "satin" ? { ...v, type: "auto" } : v;
  const piece_types: Record<string, StitchType> = {};
  for (const [id, t] of Object.entries(st.piece_types)) if (t !== "fill" && t !== "satin" && t !== "auto") piece_types[id] = t;
  const piece_opts: Record<string, PieceOpt> = {};
  for (const [id, po] of Object.entries(st.piece_opts)) {
    const { angle: _a, spacing: _s, edge: _e, edge_mm: _m, pattern: _p, ...keep } = po;
    if (Object.keys(keep).length) piece_opts[id] = keep;
  }
  return {
    ...st, colors, piece_types, piece_opts,
    border_mm: 0, fill_dir: "along", gap_mm: PRO_GAP_MM, fill_spacing: Math.min(st.fill_spacing, 0.4), merge_touch: true, full_fill: true,
    underlay: true, satin_follow: true, fill_auto_angle: true, fill_pattern: "standard",
  };
}
export const isProSettings = (st: EmbSettings) => st.border_mm === 0 && st.fill_dir === "along" && st.gap_mm > 0;

// ───────── เรขาคณิต ─────────

/** กรอบรวมของชิ้นทั้งหมด (ตำแหน่งในไฟล์ · มม.) */
export function designBox(pieces: BlockPiece[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pieces) { x0 = Math.min(x0, p.ax); y0 = Math.min(y0, p.ay); x1 = Math.max(x1, p.ax + p.ow); y1 = Math.max(y1, p.ay + p.oh); }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

/** เส้นโค้ง → เส้นตรงหลายท่อน (วง = เส้นปิด 1 วง) */
export function flattenOps(d: number[], tol = 0.1): Pt[][] {
  const rings: Pt[][] = [];
  let cur: Pt[] = [];
  let p: Pt = [0, 0];
  const push = () => { if (cur.length >= 3) rings.push(cur); cur = []; };
  const curve = (pts: Pt[]) => {
    const len = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
    const n = Math.max(2, Math.min(64, Math.ceil(len / Math.max(0.05, tol * 4))));
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      const q: Pt = pts.length === 4
        ? [u * u * u * pts[0][0] + 3 * u * u * t * pts[1][0] + 3 * u * t * t * pts[2][0] + t * t * t * pts[3][0], u * u * u * pts[0][1] + 3 * u * u * t * pts[1][1] + 3 * u * t * t * pts[2][1] + t * t * t * pts[3][1]]
        : [u * u * pts[0][0] + 2 * u * t * pts[1][0] + t * t * pts[2][0], u * u * pts[0][1] + 2 * u * t * pts[1][1] + t * t * pts[2][1]];
      cur.push(q);
    }
  };
  eachOp(d, (op, a) => {
    if (op === OP.M) { push(); p = [a[0], a[1]]; cur.push(p); }
    else if (op === OP.L) { p = [a[0], a[1]]; cur.push(p); }
    else if (op === OP.C) { curve([p, [a[0], a[1]], [a[2], a[3]], [a[4], a[5]]]); p = [a[4], a[5]]; }
    else if (op === OP.Q) { curve([p, [a[0], a[1]], [a[2], a[3]]]); p = [a[2], a[3]]; }
    else if (op === OP.Z) push();
  });
  push();
  // ตัดจุดซ้ำติดกัน + จุดท้ายที่ซ้ำจุดแรก
  return rings.map((r) => r.filter((q, i) => i === 0 || Math.hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) > 1e-6))
    .map((r) => (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-6 ? r.slice(0, -1) : r))
    .filter((r) => r.length >= 3);
}

/** ชิ้น → วงเส้นตรง ตำแหน่งจริงหลังย่อ/ขยาย (มม. · มุมซ้ายบนของงาน = 0,0) */
export function pieceRings(p: BlockPiece, scale: number, origin: { x: number; y: number }): Pt[][] {
  const out: Pt[][] = [];
  for (const sh of pieceShapes(p)) {
    for (const r of flattenOps(sh.d, 0.1 / Math.max(scale, 0.01))) out.push(r.map(([x, y]) => [(x + p.ax - origin.x) * scale, (y + p.ay - origin.y) * scale]));
  }
  return out;
}

export function ringsArea(rings: Pt[][]): number {
  let a = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a / 2);
}
export function ringsPerimeter(rings: Pt[][]): number {
  let s = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += Math.hypot(q[0] - p[0], q[1] - p[1]); }
  return s;
}
/** ความกว้างเฉลี่ยของชิ้น (มม.) ≈ 2 × พื้นที่ ÷ เส้นรอบ — แท่งยาวกว้าง 1 มม. ได้ ~1 · วงกลมได้ ~รัศมี */
export const meanWidth = (rings: Pt[][]) => { const per = ringsPerimeter(rings); return per > 0 ? (2 * ringsArea(rings)) / per : 0; };

/** แนวยาวของชิ้น (องศา 0-180) จากการกระจายของจุดขอบ */
export function mainAxisDeg(rings: Pt[][]): number {
  let n = 0, mx = 0, my = 0;
  for (const r of rings) for (const p of r) { n++; mx += p[0]; my += p[1]; }
  if (!n) return 0;
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const r of rings) for (const p of r) { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const deg = (Math.atan2(2 * sxy, sxx - syy) / 2) * (180 / Math.PI);
  return ((deg % 180) + 180) % 180;
}

const rot = (p: Pt, c: number, s: number): Pt => [p[0] * c - p[1] * s, p[0] * s + p[1] * c];

type Seg = { row: number; y: number; x0: number; x1: number; used?: boolean };

/** ตัดชิ้นเป็นแถวขนานแนวนอน (ในกรอบที่หมุนแล้ว) → ช่วงที่อยู่ในชิ้นของแต่ละแถว */
export function scanSegments(rings: Pt[][], fill: FillRule, spacing: number): Seg[] {
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const segs: Seg[] = [];
  if (!Number.isFinite(y0) || y1 - y0 < 1e-6) return segs;
  const rows = Math.floor((y1 - y0) / spacing);
  const off = ((y1 - y0) - rows * spacing) / 2;
  for (let i = 0; i <= rows; i++) {
    const y = y0 + off + i * spacing;
    const xs: { x: number; dir: number }[] = [];
    for (const r of rings) for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push({ x: a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), dir: b[1] > a[1] ? 1 : -1 });
    }
    xs.sort((p, q) => p.x - q.x);
    let w = 0, start = 0;
    for (const e of xs) {
      const was = fill === "evenodd" ? w % 2 !== 0 : w !== 0;
      w += fill === "evenodd" ? 1 : e.dir;
      const now = fill === "evenodd" ? w % 2 !== 0 : w !== 0;
      if (!was && now) start = e.x;
      else if (was && !now && e.x - start > 0.05) {
        const pv = segs[segs.length - 1];
        if (pv && pv.row === i && start - pv.x1 < 0.02) pv.x1 = e.x; else segs.push({ row: i, y, x0: start, x1: e.x });
      }
    }
  }
  return segs;
}

/** ช่วง x ที่อยู่ในชิ้นของเส้นแนวนอน y (ตามกฎเติมสี) */
function spansAtY(rings: Pt[][], fill: FillRule, y: number): [number, number][] {
  const xs: { x: number; dir: number }[] = [];
  for (const r of rings) for (let k = 0; k < r.length; k++) {
    const a = r[k], b = r[(k + 1) % r.length];
    if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push({ x: a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), dir: b[1] > a[1] ? 1 : -1 });
  }
  xs.sort((p, q) => p.x - q.x);
  const out: [number, number][] = [];
  let w = 0, start = 0;
  for (const e of xs) {
    const was = fill === "evenodd" ? w % 2 !== 0 : w !== 0;
    w += fill === "evenodd" ? 1 : e.dir;
    const now = fill === "evenodd" ? w % 2 !== 0 : w !== 0;
    if (!was && now) start = e.x; else if (was && !now) out.push([start, e.x]);
  }
  return out;
}

/** ชิ้นที่ปักทับ (พิกัดเดียวกับชิ้นล่าง) */
export type Cover = { rings: Pt[][]; fill: FillRule };
/** ตัดช่วงแถวออกตรงที่ชิ้นบนปักทับ (เหลือลึกเข้าไปใต้ชิ้นบน CUT_OVERLAP_MM) · ช่วงที่เหลือสั้นกว่า 0.6 มม. ทิ้ง */
function cutSegs(segs: Seg[], covers: Cover[]): Seg[] {
  if (!covers.length) return segs;
  const out: Seg[] = [];
  for (const s of segs) {
    let parts: [number, number][] = [[s.x0, s.x1]];
    for (const c of covers) for (const [c0, c1] of spansAtY(c.rings, c.fill, s.y)) {
      const a = c0 + CUT_OVERLAP_MM, b = c1 - CUT_OVERLAP_MM;
      if (b <= a) continue;
      parts = parts.flatMap(([p0, p1]) => (b <= p0 || a >= p1 ? [[p0, p1]] : [...(a > p0 ? [[p0, a]] : []), ...(b < p1 ? [[b, p1]] : [])]) as [number, number][]);
    }
    for (const [p0, p1] of parts) if (p1 - p0 >= 0.6) out.push({ row: s.row, y: s.y, x0: p0, x1: p1 });
  }
  return out;
}

/**
 * จัดช่วงเป็นบล็อกที่ปักต่อกันได้ (แถวติดกัน + ซ้อนกันในแนวนอน) — เริ่มจากแถวบนสุดก่อน
 *   maxShift = ปลายแถวถัดไปเลื่อนไปจากปลายแถวนี้ได้ไม่เกินเท่านี้ (มม.) · เกิน = ขึ้นบล็อกใหม่
 *   (กันฝีเชื่อมแถวพาดข้ามช่องว่างในชิ้น เช่น รูของตัว P/O ตรงที่แถวเปลี่ยนจากแคบเป็นกว้าง → เห็นเป็นเส้นลอย)
 */
export function blocksOf(segs: Seg[], maxShift = Infinity, canLink?: (a: Seg, b: Seg) => boolean): Seg[][] {
  const byRow = new Map<number, Seg[]>();
  for (const s of segs) { const a = byRow.get(s.row) ?? []; a.push(s); byRow.set(s.row, a); }
  const sorted = [...segs].sort((a, b) => a.row - b.row || a.x0 - b.x0);
  const blocks: Seg[][] = [];
  for (const first of sorted) {
    if (first.used) continue;
    first.used = true;
    const blk = [first];
    let cur = first;
    for (;;) {
      const next = (byRow.get(cur.row + 1) ?? []).filter((s) => !s.used && Math.min(s.x1, cur.x1) - Math.max(s.x0, cur.x0) > 0 && Math.abs(s.x0 - cur.x0) <= maxShift && Math.abs(s.x1 - cur.x1) <= maxShift && (!canLink || canLink(cur, s)))
        .sort((a, b) => (Math.min(b.x1, cur.x1) - Math.max(b.x0, cur.x0)) - (Math.min(a.x1, cur.x1) - Math.max(a.x0, cur.x0)))[0];
      if (!next) break;
      next.used = true; blk.push(next); cur = next;
    }
    blocks.push(blk);
  }
  return blocks;
}

/** ฝีของบล็อกแถว (ไปกลับทีละแถว) · len = ฝียาวสุดในแถว (Infinity = ฝีเดียวพาด) · stagger = เหลื่อมแบบก่ออิฐ */
function rowStitches(blk: Seg[], len: number, comp: number, stagger: boolean, pattern?: FillPattern, center?: Pt): Pt[] {
  const out: Pt[] = [];
  blk.forEach((s, i) => {
    const a = s.x0 - comp, b = s.x1 + comp;
    const xs: number[] = [a];
    if (pattern && pattern !== "standard" && Number.isFinite(len)) xs.push(...patternBreaks(a, b, s, len, pattern, center ?? [0, 0]));
    else if (Number.isFinite(len)) {
      const phase = stagger ? ((s.row % 3) / 3) * len : 0;
      for (let k = Math.ceil((a - phase) / len); ; k++) {
        const x = k * len + phase;
        if (x >= b - 0.5) break;
        if (x > a + 0.5) xs.push(x);
      }
    }
    xs.push(b);
    const row = i % 2 === 0 ? xs : xs.reverse();
    for (const x of row) out.push([x, s.y]);
  });
  return out;
}

/** จุดแทงเข็มกลางแถวตามลาย (B2) · ช่วงห่างเกิน 1.3 เท่าฝี = แทรกจุด · ใกล้กันเกิน 0.6 มม. = ตัดทิ้ง */
function patternBreaks(a: number, b: number, s: Seg, len: number, pattern: FillPattern, center: Pt): number[] {
  const mod = (v: number, m: number) => ((v % m) + m) % m;
  const raw: number[] = [];
  const grid = (phase: number) => { for (let k = Math.ceil((a - phase) / len); ; k++) { const x = k * len + phase; if (x >= b) break; raw.push(x); } };
  if (pattern === "brick") grid((s.row % 2) * len / 2);
  else if (pattern === "wave") grid(len * (0.5 + 0.5 * Math.sin((2 * Math.PI * s.y) / 6)));
  else if (pattern === "diamond") { const p = mod(s.y, len); grid(p); grid(len - p); }
  else if (pattern === "radial") {
    const dy = Math.abs(s.y - center[1]);
    const rMax = Math.max(Math.hypot(a - center[0], dy), Math.hypot(b - center[0], dy));
    for (let r = Math.ceil(dy / len) * len; r <= rMax; r += len) {
      const h = Math.sqrt(Math.max(0, r * r - dy * dy));
      raw.push(center[0] - h, center[0] + h);
    }
  }
  raw.sort((p, q) => p - q);
  const out: number[] = [];
  let last = a;
  for (const x of [...raw, b]) {
    if (x <= a + 0.6 || x >= b - 0.6) { if (x !== b) continue; }
    if (x - last < 0.6) continue;
    const n = Math.ceil((x - last) / (len * 1.3));
    for (let k = 1; k < n; k++) out.push(last + ((x - last) * k) / n);
    if (x !== b) out.push(x);
    last = x;
  }
  return out;
}

export type ResolvedType = Exclude<StitchType, "auto">;
/** ชนิดฝีเข็มจริงของชิ้น (ตามชิ้น > ตามสี > อัตโนมัติ) */
export function resolveType(p: BlockPiece, st: EmbSettings, width: number): ResolvedType {
  const t = st.piece_types[p.id] ?? st.colors[pieceColor(p)]?.type ?? "auto";
  if (t !== "auto") return t;
  return width <= AUTO_SATIN_MAX ? "satin" : "fill";
}

/** ฝีเดินเส้นตามวง (ข้ามจุดที่ใกล้กันเกินไปของเส้นโค้งที่แตกเป็นท่อนสั้น) */
function runRing(r: Pt[], len: number): Pt[] {
  const out: Pt[] = [r[0]];
  for (let i = 1; i <= r.length; i++) {
    const a = r[i - 1], b = r[i % r.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(d / len));
    for (let k = 1; k <= n; k++) {
      const q: Pt = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      const last = out[out.length - 1];
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= Math.min(len, 0.6) || i === r.length) out.push(q);
    }
  }
  return out;
}

/** แถวขนานตามมุม → บล็อกฝีเข็ม (ใช้ทั้งถมเต็ม ซิกแซก และฝีรองพื้น) · comp ติดลบ = หดเข้าจากขอบ · minSeg = ทิ้งช่วงสั้นกว่านี้ */
function rowBlocks(rings: Pt[][], fill: FillRule, deg: number, spacing: number, len: number, comp: number, stagger: boolean, minSeg = 0, covers: Cover[] = [], pattern?: FillPattern): Pt[][] {
  const t = (deg * Math.PI) / 180, c = Math.cos(-t), s = Math.sin(-t), cb = Math.cos(t), sb = Math.sin(t);
  const rr = rings.map((r) => r.map((p) => rot(p, c, s)));
  const cv = covers.map((k) => ({ rings: k.rings.map((r) => r.map((p) => rot(p, c, s))), fill: k.fill }));
  const segs = cutSegs(scanSegments(rr, fill, spacing), cv).filter((g) => g.x1 - g.x0 + 2 * comp >= Math.max(minSeg, 0.05));
  // ฝีเชื่อมแถว (ปลายแถวนี้ → ปลายแถวถัดไป ด้านซ้ายหรือขวา) ต้องอยู่ในชิ้น ไม่พาดข้ามช่องว่าง
  const area = [{ rings: rr, fill }];
  const canLink = (a: Seg, b: Seg) => segInside([a.x0, a.y], [b.x0, b.y], area) && segInside([a.x1, a.y], [b.x1, b.y], area);
  let center: Pt = [0, 0];
  if (pattern === "radial") { const all = rr.flat(); const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]); center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }
  return blocksOf(segs, Math.max(1.2, spacing * 3), canLink).map((blk) => rowStitches(blk, len, comp, stagger, pattern, center).map((p) => rot(p, cb, sb)));
}

/** วงหดเข้าในชิ้น d มม. (ขยับแต่ละจุดตามแนวตั้งฉาก ไปฝั่งที่อยู่ในชิ้น) — ใช้ทำฝีรองพื้นเดินรอบขอบ */
function insetRing(r: Pt[], rings: Pt[][], fill: FillRule, d: number, out = false): Pt[] {
  const n = r.length;
  return r.map((p, i) => {
    const a = r[(i - 1 + n) % n], b = r[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1;
    const nx = -ty / L, ny = tx / L;
    const q: Pt = [p[0] + nx * d, p[1] + ny * d];
    return insideShape(rings, fill, q[0], q[1]) !== out ? q : [p[0] - nx * d, p[1] - ny * d];
  });
}
/** ฝีรองพื้นตามชั้นที่เลือก (ถมเต็ม / ซิกแซกทิศเดียว) · deg = มุมแถวฝีบน */
function layerUnder(layers: UlLayer[], rings: Pt[][], fill: FillRule, deg: number, satin: boolean, fillLen: number, covers: Cover[]): Pt[][] {
  const out: Pt[][] = [];
  for (const l of layers) {
    if (l === "edge") { for (const r of rings) if (ringsPerimeter([r]) >= 3) out.push(runRing(insetRing(r, rings, fill, 0.5), 2)); }
    else if (l === "center") { if (satin) out.push(...rowBlocks(rings, fill, deg, 1.6, SATIN_SPLIT, -0.4, false, 0.4)); }   // เส้นกลางจริงมีแต่ซิกแซกเลี้ยวตามเส้น · ทิศเดียว = ซิกแซกห่างแทน
    else if (l === "zigzag") out.push(...rowBlocks(rings, fill, satin ? deg : deg + 90, 2, Infinity, -0.5, false, 0.6, covers));
    else out.push(...rowBlocks(rings, fill, deg + 90, 2.5, fillLen, -0.5, false, 0.5, covers));
  }
  return out;
}

/** เดินเส้น 3 ทบ: ทุกฝี a→b เย็บ a→b→a→b (เส้นหนาขึ้น 3 เท่า ไม่ต้องเปลี่ยนด้าย) */
function tripleRun(path: Pt[]): Pt[] {
  if (path.length < 2) return path;
  const out: Pt[] = [path[0]];
  for (let i = 1; i < path.length; i++) out.push(path[i], path[i - 1], path[i]);
  return out;
}
/** ฝีเดินขอบรอบพื้นถม (ทางตรง · ทางโค้งยังวางฝีตามจุดของเส้นทุกจุดที่ห่าง ≥ 0.6 มม.) */
const EDGE_RUN_LEN = 2;
/**
 * เก็บขอบพื้นถม (ปักทับหลังพื้นถม ให้ปลายแถวที่หยักเรียบ)
 *   วงที่กว้างพอ (ชิ้นกว้าง ≥ 3 เท่าของขอบ + วงยาวพอ) = ขอบซิกแซก · ชิ้นแคบ/วงเล็ก (เช่น ตัวหนังสือ รูในตัว o) = เดินเส้นรอบขอบแทน
 *   (เดิมชิ้นแคบไม่ได้ขอบเลย → ขอบหยัก · ลาย good goods 56/61 ชิ้นไม่มีขอบ) · border_mm = 0 = ไม่เก็บขอบทั้งงาน
 */
function fillEdge(rings: Pt[][], fill: FillRule, st: EmbSettings, width: number, mode?: EdgeMode, edgeMm?: number): Pt[][] {
  // ไม่ตั้งรายชิ้น = ตามงาน (border_mm 0 = ไม่เก็บ) · ตั้งรายชิ้น: none/run/satin ตามที่ตั้ง แม้ทั้งงานปิดขอบไว้
  if (mode === "none" || (!mode && !(st.border_mm > 0))) return [];
  const bw = edgeMm ?? (st.border_mm > 0 ? st.border_mm : DEFAULTS.border_mm);
  // satin ตั้งเอง = ใส่ซิกแซกแม้ชิ้นแคบ (ขอบไม่เกิน 1/3 ของความกว้าง) · run = เดินเส้นทุกวง
  const wide = mode === "run" ? false : mode === "satin" ? width >= Math.min(bw, 0.6) * 2 : width >= bw * 3;
  const out: Pt[][] = [];
  rings.forEach((r, i) => {
    let per = 0; for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    if (per < 1.5) return;
    const w = mode === "satin" ? Math.max(0.3, Math.min(bw, width / 3)) : bw;
    const sat = wide && per >= w * 6 ? satinBorder(rings, fill, { width: w, spacing: st.satin_spacing, comp: st.pull_comp, only: i }) : [];
    if (sat.length) out.push(...sat); else out.push(runRing(r, EDGE_RUN_LEN));
  });
  return out;
}

/**
 * ฝีเข็มของ 1 ชิ้น → รายการบล็อก (แต่ละบล็อกปักต่อกันโดยไม่ตัดด้าย) · ฝีรองพื้นมาก่อนเสมอ
 *   ฝีรองพื้น (underlay): ถมเต็ม = แถวห่าง 2.5 มม. ตั้งฉากกับแถวจริง หดจากขอบ 0.5 มม. · ซิกแซก = ซิกแซกห่าง 1.6 มม. หดจากขอบ 0.4 มม.
 *   ส่วนแคบกว่า ~1.2 มม. ไม่ใส่ฝีรองพื้น (หดแล้วไม่เหลือ)
 */
export function pieceBlocks(rings: Pt[][], fill: FillRule, type: ResolvedType, stIn: EmbSettings, angleDeg: number, po: { lines?: DirLine[]; spacing?: number; underlay?: boolean; edge?: EdgeMode; edge_mm?: number; ul?: UlLayer[]; pattern?: FillPattern } = {}, covers: Cover[] = []): { under: Pt[][]; top: Pt[][]; edge: Pt[][]; branches?: number } {
  if (type === "skip" || !rings.length) return { under: [], top: [], edge: [] };
  // ค่ารายชิ้นทับค่าทั้งงาน (ความแน่น · ฝีรองพื้น)
  const st: EmbSettings = { ...stIn, ...(po.spacing != null ? (type === "satin" ? { satin_spacing: po.spacing } : { fill_spacing: po.spacing }) : {}), ...(po.underlay != null ? { underlay: po.underlay } : {}) };
  if (type === "run") return { under: [], top: rings.map((r) => runRing(r, st.run_len)), edge: [] };
  if (type === "run3") return { under: [], top: rings.map((r) => tripleRun(runRing(r, st.run_len))), edge: [] };
  // B1 ผ้าติด: under = เดินเส้นวางผ้า (แล้วเครื่องหยุด) · top = ปักยึดผ้าเข้าในขอบเล็กน้อย · edge = ซิกแซกคร่อมขอบผ้า (ล้ำออกนอก 1/3 ปิดขอบที่ตัด)
  if (type === "applique") {
    const width = meanWidth(rings);
    const w = Math.max(1.5, Math.min(po.edge_mm ?? APPLIQUE_COVER, Math.max(1.5, width / 2)));
    const grown = rings.map((r) => insetRing(r, rings, fill, w * 0.35, true));
    const edge = grown.flatMap((r, i) => { const s = satinBorder(grown, fill, { width: w, spacing: st.satin_spacing, comp: st.pull_comp, only: i }); return s.length ? s : [runRing(r, EDGE_RUN_LEN)]; });
    return {
      under: rings.map((r) => runRing(r, st.run_len)),
      top: rings.map((r) => runRing(insetRing(r, rings, fill, Math.min(0.6, width / 4)), st.run_len)),
      edge,
    };
  }
  const satin = type === "satin";
  const width = meanWidth(rings);
  // ชั้นฝีรองพื้น: รายชิ้น > ทั้งงาน > อัตโนมัติ (null)
  //   แบบช่าง (ชุด Q) ไม่ตั้งชั้น = ถม: เดินขอบ + ถมรองตั้งฉาก (นูน ขอบคม) · ซิกแซก: เส้นกลาง (+ เดินขอบถ้ากว้าง ≥ 2 มม.)
  const layers: UlLayer[] | null = po.ul?.length ? po.ul : st.ul_layers?.length ? st.ul_layers
    : isProSettings(st) ? (satin ? (width >= PRO_UL_EDGE_MIN ? ["center", "edge"] : ["center"]) : ["edge", "fill"]) : null;
  const split = st.satin_split > 0 ? st.satin_split : SATIN_SPLIT;
  if (satin && st.satin_follow !== false) {
    const t = turningSatin(rings, fill, { spacing: st.satin_spacing, comp: st.pull_comp, underlay: st.underlay, meanWidth: width, lines: po.lines, layers: layers ?? undefined, split });
    // ซิกแซกขอบเรียบในตัว — ตั้งเก็บขอบรายชิ้น = เดินเส้นรอบ (ซิกแซกขอบบนซิกแซกไม่มีความหมาย)
    if (t) return { ...t, edge: po.edge && po.edge !== "none" ? fillEdge(rings, fill, st, width, "run") : [] };
  }
  const edge = !satin ? fillEdge(rings, fill, st, width, po.edge, po.edge_mm) : po.edge && po.edge !== "none" ? fillEdge(rings, fill, st, width, "run") : [];
  // satin: ฝีขวางแนวยาวของชิ้น = แถววางตั้งฉากกับแนวยาว
  const deg = satin ? mainAxisDeg(rings) + 90 : angleDeg;
  // ถมเต็มที่ลากเส้นทิศ ≥ 2 เส้น = แถวโค้งตามเส้น (turningFill) · ไม่ได้ = แถวขนานตามมุมเดียว
  const turned = !satin && (po.lines?.length ?? 0) >= 2 ? turningFill(rings, fill, po.lines!, { spacing: st.fill_spacing, len: st.fill_len, comp: st.pull_comp }) : null;
  const cut = satin ? [] : covers;
  const top = turned ?? rowBlocks(rings, fill, deg, satin ? st.satin_spacing : st.fill_spacing, satin ? split : st.fill_len, st.pull_comp, true, 0, cut, satin ? undefined : po.pattern ?? st.fill_pattern);
  const under = !st.underlay || width < 1.2 ? []
    : layers ? layerUnder(layers, rings, fill, deg, satin, st.fill_len, cut)
    : satin ? rowBlocks(rings, fill, deg, 1.6, split, -0.4, false, 0.4)
    : rowBlocks(rings, fill, deg + 90, 2.5, st.fill_len, -0.5, false, 0.5, cut);
  return { under, top, edge };
}

// ───────── แผนการปักทั้งงาน ─────────

export type Cmd = { t: "stitch" | "jump" | "trim" | "color" | "end"; x: number; y: number; c?: number };
export type ColorBlock = { color: string; thread: string; stitches: number; pieces: number; /** ผ้าติด: ช่วงนี้จบด้วยเครื่องหยุดให้วางผ้า / ช่วงหลังวางผ้า */ applique?: "place" | "cover" };
export type BoxMm = { x: number; y: number; w: number; h: number };
export type PieceInfo = {
  id: string; name: string; color: string; type: ResolvedType; width: number; area: number; stitches: number;
  warn: string | null; level: "danger" | "warn" | null; kind: WarnKind | null;
  /** กรอบ + วงเส้นของชิ้น (มม. · จุดกึ่งกลางงาน = 0,0) — ใช้หาชิ้นที่คลิก / ไฮไลต์ */
  box: BoxMm; rings: Pt[][];
  /** คำสั่งช่วงของชิ้นนี้ใน cmds [เริ่ม, จบ) */ cmdFrom: number; cmdTo: number;
  /** มีฝีเก็บขอบ (เดินเส้นรอบ/ซิกแซกขอบ) */ edged?: boolean;
  /** ชุด Q: ชิ้นนี้ปักรวมเป็นผืนเดียวกับชิ้นนี้ (id หัวกลุ่ม) · หัวกลุ่มเอง = จำนวนชิ้นในกลุ่ม */ mergedInto?: string; mergedCount?: number;
};
export type EmbPlan = {
  cmds: Cmd[]; colors: ColorBlock[]; pieces: PieceInfo[];
  stitches: number; jumps: number; trims: number; colorChanges: number;
  width: number; height: number; minutes: number;
};

export type WarnKind = "tiny" | "thin" | "wide";
/** คำเตือนรายชิ้น (ส่วนที่บาง/เล็กเกินปัก) */
export function pieceWarning(type: ResolvedType, width: number, box: { w: number; h: number }): { warn: string | null; level: PieceInfo["level"]; kind: WarnKind | null } {
  if (type === "skip") return { warn: null, level: null, kind: null };
  if (Math.max(box.w, box.h) < 1.5) return { warn: "เล็กเกินปัก (ต่ำกว่า 1.5 มม.) — ร้านมักปักไม่ขึ้น", level: "danger", kind: "tiny" };
  if (type !== "run" && type !== "run3" && width < 0.8) return { warn: `บางมาก ${width.toFixed(1)} มม. — ปักไม่ขึ้น ลองขยายงานหรือเปลี่ยนเป็นเดินเส้น`, level: "danger", kind: "thin" };
  if (type !== "run" && type !== "run3" && width < 1.5) return { warn: `บาง ${width.toFixed(1)} มม. — อาจปักไม่ชัด (ตัวหนังสือควรหนาเส้น ≥ 1.5 มม.)`, level: "warn", kind: "thin" };
  if (type === "applique" && Math.min(box.w, box.h) < 8) return { warn: `ผ้าติดชิ้นเล็ก ${Math.min(box.w, box.h).toFixed(1)} มม. — ตัด/วางผ้ายาก ควรใหญ่กว่า 8 มม. หรือใช้ถมเต็ม`, level: "warn", kind: "tiny" };
  if (type === "applique" && width < 6) return { warn: `ผ้าติดชิ้นแคบ ${width.toFixed(1)} มม. — ซิกแซกปิดขอบจะทับผ้าเกือบหมด ใช้ถมเต็มหรือซิกแซกดีกว่า`, level: "warn", kind: "thin" };
  if (type === "satin" && width > SATIN_SPLIT + 1) return { warn: `ซิกแซกกว้าง ${width.toFixed(1)} มม. — ด้ายหลวม/เกี่ยวง่าย ควรใช้ถมเต็ม`, level: "warn", kind: "wide" };
  return { warn: null, level: null, kind: null };
}

/** ทางเดินตรงจาก a → b อยู่ในชิ้นใดชิ้นหนึ่งตลอดทาง (เช็กทุก ~0.3 มม. · เผื่อขอบ 0.25 มม. เพราะปลายฝีมีชดเชยผ้าหด) */
function segInside(a: Pt, b: Pt, area: { rings: Pt[][]; fill: FillRule }[]): boolean {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(2, Math.ceil(L / 0.3));
  for (let k = 1; k < n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n;
    if (!area.some((ar) => insideShape(ar.rings, ar.fill, x, y) || nearEdge(ar.rings, x, y, 0.25))) return false;
  }
  return true;
}
function nearEdge(rings: Pt[][], x: number, y: number, tol: number): boolean {
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L2));
    if (Math.hypot(x - (p[0] + t * dx), y - (p[1] + t * dy)) <= tol) return true;
  }
  return false;
}

/** ทั้งงาน → คำสั่งเครื่องปัก (มม. · จุดกึ่งกลางงาน = 0,0 · แกน y ชี้ลง) — คิดเฉพาะชิ้นที่เลือกปัก */
/** จุดเริ่มของแต่ละสี (ตัวหาลำดับลดตัดด้ายลองทุกมุม) · tl = ซ้ายบน (ค่าเริ่ม) */
/** ชิ้นสีเดียวกันที่ขอบติดกัน (จุดขอบชิ้นหนึ่งห่างขอบอีกชิ้นไม่ถึง TOUCH_MM) → กลุ่ม index (เฉพาะกลุ่มที่มี ≥ 2 ชิ้น) · null = ไม่ร่วม */
export function touchGroups(items: ({ rings: Pt[][]; color: string; b: BoxMm } | null)[], tol = TOUCH_MM): number[][] {
  const par = items.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  const segD = (p: Pt, a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy || 1e-12; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); return Math.hypot(a[0] + u * dx - p[0], a[1] + u * dy - p[1]); };
  const T = tol;
  /** เฉพาะจุด/ด้านที่อยู่ในช่วงซ้อนของกรอบสองชิ้น (เร็วขึ้นมากกับชิ้นจุดเยอะ) */
  const near = (A: Pt[][], B: Pt[][], x0: number, y0: number, x1: number, y1: number) => {
    const inBox = (p: Pt) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
    const pts = A.flat().filter(inBox);
    if (!pts.length) return false;
    const segs: [Pt, Pt][] = [];
    for (const q of B) for (let k = 0; k < q.length; k++) { const u = q[k], v = q[(k + 1) % q.length]; if (Math.max(u[0], v[0]) >= x0 && Math.min(u[0], v[0]) <= x1 && Math.max(u[1], v[1]) >= y0 && Math.min(u[1], v[1]) <= y1) segs.push([u, v]); }
    for (const p of pts) for (const [u, v] of segs) if (segD(p, u, v) < T) return true;
    return false;
  };
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j];
    if (!A || !B || A.color !== B.color || find(i) === find(j)) continue;
    if (A.b.x > B.b.x + B.b.w + T || B.b.x > A.b.x + A.b.w + T || A.b.y > B.b.y + B.b.h + T || B.b.y > A.b.y + A.b.h + T) continue;
    const x0 = Math.max(A.b.x, B.b.x) - T, y0 = Math.max(A.b.y, B.b.y) - T, x1 = Math.min(A.b.x + A.b.w, B.b.x + B.b.w) + T, y1 = Math.min(A.b.y + A.b.h, B.b.y + B.b.h) + T;
    if (near(A.rings, B.rings, x0, y0, x1, y1) || near(B.rings, A.rings, x0, y0, x1, y1)) par[find(i)] = find(j);
  }
  const g = new Map<number, number[]>();
  items.forEach((t, i) => { if (!t) return; const r = find(i); g.set(r, [...(g.get(r) ?? []), i]); });
  return [...g.values()].filter((x) => x.length > 1);
}

/** รวมวงของหลายชิ้นเป็นผืนเดียว (ใช้กับกฎเติมสี nonzero): จัดทิศวง (วงนอก +, รู −) แล้วตัดด้านที่ทับกันพอดีทิ้ง · ขอบไม่ตรงกันพอดี = วงซ้อนกัน (nonzero ยังถมเป็นผืนเดียว) */
export function unionRings(parts: { rings: Pt[][]; fill: FillRule }[]): Pt[][] {
  const sgn = (r: Pt[]) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
  const out: Pt[][] = [];
  for (const { rings, fill } of parts) {
    if (fill === "evenodd") for (const r of rings) {
      let depth = 0; const p = r[0];
      for (const o of rings) if (o !== r && pointInRings([o], "evenodd", p[0], p[1])) depth++;
      const want = depth % 2 === 0 ? 1 : -1;
      out.push(Math.sign(sgn(r)) === want ? r : [...r].reverse());
    } else { const tot = rings.reduce((n, r) => n + sgn(r), 0); out.push(...(tot >= 0 ? rings : rings.map((r) => [...r].reverse()))); }
  }
  return stitchRings(out);
}

/**
 * ทางเดินด้ายอ้อมซ่อน (ชุด S): หาทางจาก a → b ที่อยู่ใต้ชิ้นที่ยังไม่ปัก (ปักทับทีหลัง = มองไม่เห็น) แทนการตัดด้าย
 *   ตาราง 0.5 มม. · หดขอบเข้า 1 ช่อง (ไม่ให้ฝีเดินโผล่ที่ขอบ) · A* 8 ทิศ · ตัดมุมเมื่อเห็นกันตรง ๆ · ยาวเกิน maxLen = null
 *   over = ชิ้นสีเดียวกันที่ปักเสร็จแล้ว (ปกติชิ้นที่เพิ่งปัก): เดินบนชิ้นนี้ได้แต่คิดระยะแพงกว่า 3 เท่า (เส้นด้ายสีเดียวกันบนลายเดิม เห็นน้อย — งานร้านก็ทำ) · ห้ามข้ามผ้าเปล่า
 */
const HP_CELL = 0.5;
export function hiddenPath(a: Pt, b: Pt, regions: { rings: Pt[][]; fill: FillRule; b: BoxMm }[], maxLen: number, over: { rings: Pt[][]; fill: FillRule }[] = []): Pt[] | null {
  const C = HP_CELL, pad = 4;
  const x0 = Math.min(a[0], b[0]) - pad, y0 = Math.min(a[1], b[1]) - pad;
  const W = Math.ceil((Math.max(a[0], b[0]) + pad - x0) / C) + 1, H = Math.ceil((Math.max(a[1], b[1]) + pad - y0) / C) + 1;
  const X1 = x0 + W * C, Y1 = y0 + H * C;
  const near = regions.filter((r) => r.b.x <= X1 && r.b.x + r.b.w >= x0 && r.b.y <= Y1 && r.b.y + r.b.h >= y0);
  if (!near.length) return null;
  const mask = (rs: { rings: Pt[][]; fill: FillRule }[]) => {
    const raw = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) { const y = y0 + j * C; for (const r of rs) for (const [s, e] of spansAtY(r.rings, r.fill, y)) for (let i = Math.max(0, Math.ceil((s - x0) / C)); i <= Math.min(W - 1, Math.floor((e - x0) / C)); i++) raw[j * W + i] = 1; }
    const m = new Uint8Array(W * H);
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; m[k] = raw[k] & raw[k - 1] & raw[k + 1] & raw[k - W] & raw[k + W]; }
    return m;
  };
  const fut = mask(near);
  const ok = over.length ? mask(over) : new Uint8Array(W * H);
  // ชั้นของช่อง: 1 = ใต้ชิ้นที่ยังไม่ปัก (ดีสุด) · 2 = บนชิ้นที่เพิ่งปัก · 3 = ผ้าเปล่า (ข้ามได้สั้น ๆ ตามช่องไฟระหว่างชิ้น)
  for (let k = 0; k < ok.length; k++) ok[k] = fut[k] ? 1 : ok[k] ? 2 : 3;
  const COST = [0, 1, 3, 14];
  const cellOf = (p: Pt) => Math.min(H - 1, Math.max(0, Math.round((p[1] - y0) / C))) * W + Math.min(W - 1, Math.max(0, Math.round((p[0] - x0) / C)));
  const s = cellOf(a), g = cellOf(b);
  const gx = g % W, gy = (g - gx) / W;
  const dist = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
  const heap: [number, number][] = [];
  const push = (f: number, k: number) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const h = (k: number) => { const x = k % W, y = (k - x) / W; return Math.hypot(x - gx, y - gy) * C; };
  dist[s] = 0; push(h(s), s);
  const lim = maxLen - Math.hypot(a[0] - (x0 + (s % W) * C), a[1] - (y0 + Math.floor(s / W) * C));
  while (heap.length) {
    const [f, k] = pop();
    if (k === g) break;
    if (f > lim * 3) return null;
    const x = k % W, y = (k - x) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      const nd = dist[k] + (dx && dy ? Math.SQRT2 : 1) * C * COST[ok[n]];
      if (nd < dist[n]) { dist[n] = nd; from[n] = k; push(nd + h(n), n); }
    }
  }
  if (from[g] < 0 && g !== s) return null;
  const cells: number[] = [];
  for (let k = g; k >= 0; k = k === s ? -1 : from[k]) cells.push(k);
  cells.reverse();
  const pt = (k: number): Pt => [x0 + (k % W) * C, y0 + Math.floor(k / W) * C];
  // ตัดมุม: ทางลัดต้องไม่ผ่านช่องที่แย่กว่าทางเดิมช่วงนั้น (ไม่ลัดข้ามผ้าเปล่า/ลายที่ปักแล้วเพิ่ม)
  const see = (ci: number, cj: number) => {
    let worst = 0; for (let k = ci; k <= cj; k++) worst = Math.max(worst, ok[cells[k]]);
    const p = pt(cells[ci]), q = pt(cells[cj]), L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(L / (C / 2)));
    for (let t = 1; t < n; t++) { const i = Math.round((p[0] + ((q[0] - p[0]) * t) / n - x0) / C), j = Math.round((p[1] + ((q[1] - p[1]) * t) / n - y0) / C); if (ok[j * W + i] > worst) return false; }
    return true;
  };
  const out: Pt[] = [pt(cells[0])];
  let i = 0;
  while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !see(i, j)) j--; out.push(pt(cells[j])); i = j; }
  const path: Pt[] = [a, ...out.slice(1, -1), b];
  // ตรวจจริงด้วยรูปทรง: ระยะที่โผล่บนผ้าเปล่ารวมต้องไม่เกิน HIDE_BRIDGE_MM · ความยาวรวมไม่เกิน maxLen
  const all = [...near, ...over];
  let len = 0, bare = 0;
  for (let k = 1; k < path.length; k++) {
    const p = path[k - 1], q = path[k], L = Math.hypot(q[0] - p[0], q[1] - p[1]); len += L;
    const n = Math.max(1, Math.ceil(L / 0.15));
    for (let t = 0; t < n; t++) { const x = p[0] + ((q[0] - p[0]) * (t + 0.5)) / n, y = p[1] + ((q[1] - p[1]) * (t + 0.5)) / n; if (!all.some((r) => pointInRings(r.rings, r.fill, x, y))) bare += L / n; }
  }
  return len <= maxLen && bare <= HIDE_BRIDGE_MM ? path : null;
}

export type PlanStart = "tl" | "tr" | "bl" | "br" | "l" | "t";
/** ฝียาวสุดในชุดบล็อก (มม.) */
function maxStitch(blocks: Pt[][]): number {
  let m = 0;
  for (const b of blocks) for (let i = 1; i < b.length; i++) m = Math.max(m, Math.hypot(b[i][0] - b[i - 1][0], b[i][1] - b[i - 1][1]));
  return m;
}
export function buildPlan(pieces: BlockPiece[], st: EmbSettings, opts: { start?: PlanStart } = {}): EmbPlan {
  const active = pieces.filter(isActive);
  const box = designBox(active);
  const scale = box.w > 0 ? st.width_mm / box.w : 1;
  const W = box.w * scale, H = box.h * scale;
  const cx = W / 2, cy = H / 2;
  const cmds: Cmd[] = [];
  const colors: ColorBlock[] = [];
  const infos: PieceInfo[] = [];
  let pos: Pt = [0, 0];
  let stitches = 0, jumps = 0, trims = 0, changes = 0, hidden = 0;
  let needle = false;   // มีด้ายอยู่ในผ้า (ต้องล็อก/ตัดก่อนกระโดด)
  let prevArea: { rings: Pt[][]; fill: FillRule } | null = null;   // ชิ้นที่เพิ่งปัก (ทางเดินไปชิ้นถัดไปอยู่ในชิ้นนี้หรือชิ้นใหม่ = เย็บได้)

  const stitchTo = (q: Pt) => {
    const d = Math.hypot(q[0] - pos[0], q[1] - pos[1]);
    if (d < 0.05) return;
    const n = Math.ceil(d / DST_MAX);
    for (let k = 1; k <= n; k++) cmds.push({ t: "stitch", x: pos[0] + ((q[0] - pos[0]) * k) / n, y: pos[1] + ((q[1] - pos[1]) * k) / n });
    stitches += n; pos = q;
  };
  const jumpTo = (q: Pt) => {
    const d = Math.hypot(q[0] - pos[0], q[1] - pos[1]);
    if (d < 0.05) return;
    const n = Math.ceil(d / DST_MAX);
    for (let k = 1; k <= n; k++) cmds.push({ t: "jump", x: pos[0] + ((q[0] - pos[0]) * k) / n, y: pos[1] + ((q[1] - pos[1]) * k) / n });
    jumps += n; pos = q;
  };
  const tie = (toward: Pt) => {
    const d = Math.hypot(toward[0] - pos[0], toward[1] - pos[1]) || 1;
    const p2: Pt = [pos[0] + ((toward[0] - pos[0]) / d) * TIE, pos[1] + ((toward[1] - pos[1]) / d) * TIE];
    const here = pos; stitchTo(p2); stitchTo(here);
  };
  let last: Pt = [0, 0];
  const trim = () => { if (needle) { tie(last); cmds.push({ t: "trim", x: pos[0], y: pos[1] }); trims++; needle = false; } };
  /**
   * ไปจุดเริ่มบล็อกถัดไป: ใกล้มาก + ทางเดินอยู่ในชิ้น = เย็บต่อ · ไม่ไกล = กระโดดไม่ตัด · ไกล = ล็อก → ตัด → กระโดด
   *   ทางเดินพาดออกนอกชิ้น (เช่น ข้ามรูตัว P) ห้ามเย็บ (จะเป็นเส้นลอย) · ในชิ้นเดียวกันข้ามช่องว่างเกิน 1.5 มม. = ตัดด้าย
   */
  const travel = (start: Pt, next: Pt, newColor: boolean, area?: { rings: Pt[][]; fill: FillRule }[], samePiece = false, hide: { rings: Pt[][]; fill: FillRule; b: BoxMm }[] = [], target?: { rings: Pt[][]; fill: FillRule; b: BoxMm }, over: { rings: Pt[][]; fill: FillRule }[] = []) => {
    const d = Math.hypot(start[0] - pos[0], start[1] - pos[1]);
    const inside = !area?.length || segInside(pos, start, area);
    if (needle && !newColor && d <= TRAVEL_STITCH_MAX && inside) { stitchTo(start); return; }
    // B3 เดินด้ายซ่อนใต้ชิ้นสีเดียวกันที่จะปักทับทีหลัง (ไม่ต้องตัดด้าย) — ทางเดินต้องอยู่ในชิ้นเหล่านั้นทั้งเส้น
    if (needle && !newColor && d > TRAVEL_STITCH_MAX && d <= HIDE_TRAVEL_MAX && (hide.length || over.length)) {
      const x0 = Math.min(pos[0], start[0]), x1 = Math.max(pos[0], start[0]), y0 = Math.min(pos[1], start[1]), y1 = Math.max(pos[1], start[1]);
      const near = hide.filter((h) => h.b.x <= x1 && h.b.x + h.b.w >= x0 && h.b.y <= y1 && h.b.y + h.b.h >= y0);
      if (near.length && segInside(pos, start, [...near, ...(area ?? [])])) {
        const a = pos, n = Math.ceil(d / TRAVEL_STITCH_MAX);
        for (let k = 1; k <= n; k++) stitchTo([a[0] + ((start[0] - a[0]) * k) / n, a[1] + ((start[1] - a[1]) * k) / n]);
        hidden++; return;
      }
      // ชุด S: ทางตรงโผล่ → หาทางอ้อมใต้ชิ้นที่ยังไม่ปัก (ยาวไม่เกิน 2.5 เท่าระยะตรง)
      const path = d <= HIDE_PATH_MAX ? hiddenPath(pos, start, [...hide, ...(target ? [target] : [])], Math.min(HIDE_PATH_MAX * 1.5, d * 2.5 + 4), over) : null;
      if (path) {
        for (let k = 1; k < path.length; k++) { const a = pos, b = path[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / TRAVEL_STITCH_MAX)); for (let m = 1; m <= n; m++) stitchTo([a[0] + ((b[0] - a[0]) * m) / n, a[1] + ((b[1] - a[1]) * m) / n]); }
        hidden++; return;
      }
    }
    if (needle && !newColor && d <= st.trim_at && (inside || !samePiece || d <= 1.5)) { jumpTo(start); tie(next); return; }
    trim();
    if (newColor) { cmds.push({ t: "color", x: pos[0], y: pos[1] }); changes++; }
    jumpTo(start); tie(next); needle = true;
  };
  const dist = (p: Pt) => Math.hypot(p[0] - pos[0], p[1] - pos[1]);
  /** เรียงบล็อกแบบ "ใกล้สุดก่อน" (เลือกกลับหัวบล็อกได้ถ้าปลายอีกด้านใกล้กว่า — ฝีถม/ซิกแซกเย็บย้อนได้) */
  /** loops = บล็อกเป็นวงปิด (ขอบ) → เริ่มที่จุดบนวงที่ใกล้เข็มที่สุด (จุดคู่ เพื่อซิกแซกขอบยังสลับใน/นอกถูก) แทนจุดเดิม = ตัดด้ายน้อยลง */
  const nearestOrder = (blocks: Pt[][], from: Pt, loops = false): Pt[][] => {
    const left = blocks.filter((b) => b.length);
    const out: Pt[][] = [];
    let at = from;
    const isLoop = (b: Pt[]) => loops && b.length > 3 && Math.hypot(b[0][0] - b[b.length - 1][0], b[0][1] - b[b.length - 1][1]) < 0.05;
    while (left.length) {
      let bi = 0, rev = false, bd = Infinity, rot = 0;
      left.forEach((b, i) => {
        if (isLoop(b)) {
          for (let k = 0; k < b.length - 1; k += 2) { const d = Math.hypot(b[k][0] - at[0], b[k][1] - at[1]); if (d < bd) { bd = d; bi = i; rev = false; rot = k; } }
          return;
        }
        const d0 = Math.hypot(b[0][0] - at[0], b[0][1] - at[1]);
        const d1 = Math.hypot(b[b.length - 1][0] - at[0], b[b.length - 1][1] - at[1]);
        if (d0 < bd) { bd = d0; bi = i; rev = false; rot = 0; }
        if (d1 < bd) { bd = d1; bi = i; rev = true; rot = 0; }
      });
      const b0 = left.splice(bi, 1)[0];
      const b = rot ? [...b0.slice(rot, -1), ...b0.slice(0, rot + 1)] : b0;
      const o = rev ? [...b].reverse() : b;
      out.push(o); at = o[o.length - 1];
    }
    return out;
  };

  const order = st.color_order.filter((c) => st.colors[c]);
  for (const c of colorsOf(active)) if (!order.includes(c)) order.push(c);
  // เตรียมฝีเข็มทุกชิ้นก่อน (เส้นทิศ/มุม/ความแน่นรายชิ้นแปลงจากพิกัดไฟล์ → พิกัดงาน)
  const toPlan = (x: number, y: number): Pt => [(x - box.x) * scale - cx, (y - box.y) * scale - cy];
  const prepAll = active.map((p) => {
    const color = pieceColor(p);
    const cs = st.colors[color];
    const po = st.piece_opts?.[p.id] ?? {};
    const rings = pieceRings(p, scale, box).map((r) => r.map(([x, y]) => [x - cx, y - cy] as Pt));
    const width = meanWidth(rings);
    const type: ResolvedType = cs && cs.on === false ? "skip" : resolveType(p, st, width);
    const lines = (po.lines ?? []).map(([x1, y1, x2, y2]) => [...toPlan(x1, y1), ...toPlan(x2, y2)] as DirLine);
    const angle = pieceAngle(rings, type, st, cs?.angle ?? DEFAULTS.angle, po, lines);
    const pb: BoxMm = { x: (p.ax - box.x) * scale - cx, y: (p.ay - box.y) * scale - cy, w: p.ow * scale, h: p.oh * scale };
    const blocks: { under: Pt[][]; top: Pt[][]; edge: Pt[][]; branches?: number } = { under: [], top: [], edge: [] };
    const auto = cs?.on !== false && (st.piece_types[p.id] ?? cs?.type ?? "auto") === "auto";
    return { p, color, rings, fill: p.fill as FillRule, orig: rings, width, type, blocks, pb, po, lines, angle, run: 0, auto, absorbed: false, mergedInto: undefined as string | undefined, mergedCount: 0 };
  });
  // ชุด Q: ชิ้นสีเดียวกันที่ขอบติดกัน (ลายที่ตัดเป็นท่อน ๆ) → ปักเป็นผืนเดียว ทิศเดียว ไม่มีรอยต่อ — หัวกลุ่ม = ชิ้นใหญ่สุด · ที่เหลือไม่ปักเอง
  if (st.merge_touch) {
    const ok = (t: (typeof prepAll)[number]) => (t.type === "fill" || t.type === "satin") && t.auto && !t.p.id.includes("~") && !t.lines.length
      && t.po.angle == null && t.po.spacing == null && !t.po.edge && !t.po.ul?.length && !t.po.pattern && !t.po.keep_under;
    for (const grp of touchGroups(prepAll.map((t) => (ok(t) ? { rings: t.rings, color: t.color, b: t.pb } : null)))) {
      const ts = grp.map((i) => prepAll[i]);
      const lead = ts.reduce((m, t) => (ringsArea(t.rings) > ringsArea(m.rings) ? t : m));
      const area = ts.reduce((n, t) => n + ringsArea(t.rings), 0);
      lead.rings = unionRings(ts.map((t) => ({ rings: t.rings, fill: t.fill })));
      lead.fill = "nonzero";
      lead.width = area > 0 ? ts.reduce((n, t) => n + t.width * ringsArea(t.rings), 0) / area : lead.width;
      lead.type = resolveType(lead.p, st, lead.width);
      lead.angle = pieceAngle(lead.rings, lead.type, st, st.colors[lead.color]?.angle ?? DEFAULTS.angle, lead.po, lead.lines);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of ts) { x0 = Math.min(x0, t.pb.x); y0 = Math.min(y0, t.pb.y); x1 = Math.max(x1, t.pb.x + t.pb.w); y1 = Math.max(y1, t.pb.y + t.pb.h); }
      lead.pb = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      lead.mergedCount = ts.length;
      for (const t of ts) if (t !== lead) { t.absorbed = true; t.type = lead.type; t.mergedInto = lead.p.id; }
    }
  }

  type Prep = (typeof prepAll)[number];
  // ลำดับปัก: ตั้งเอง (sequence) = ปักตามนั้นเป๊ะ เปลี่ยนสีเมื่อสีต่างจากชิ้นก่อน · ไม่ตั้ง = ตามลำดับสี แล้วใกล้สุดก่อน
  const runs: { color: string; items: Prep[]; fixed: boolean }[] = [];
  const seq = (st.sequence ?? []).filter((id) => prepAll.some((t) => t.p.id === id));
  if (seq.length) {
    const byId = new Map(prepAll.map((t) => [t.p.id, t]));
    const ordered = [...seq.map((id) => byId.get(id)!), ...prepAll.filter((t) => !seq.includes(t.p.id))];
    for (const t of ordered) {
      const lastRun = runs[runs.length - 1];
      if (lastRun && lastRun.color === t.color) lastRun.items.push(t); else runs.push({ color: t.color, items: [t], fixed: true });
    }
  } else for (const color of order) runs.push({ color, items: prepAll.filter((t) => t.color === color), fixed: false });
  runs.forEach((r, i) => { for (const t of r.items) t.run = i; });
  // ตัดส่วนที่ซ้อน: ชิ้นถมเต็มที่มีชิ้นสีอื่น (ถม/ซิกแซก) ปักทับทีหลัง → ไม่ปักใต้ชิ้นนั้น
  const overlaps = (a: BoxMm, b: BoxMm) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  // ชุด S ถมแน่นแบบร้าน: แถวถี่ขึ้น ฝียาวขึ้นนิด (จำนวนฝีไม่พุ่ง) — ความแน่นรายชิ้นที่ตั้งเองยังทับได้
  const stB: EmbSettings = st.full_fill ? { ...st, fill_spacing: Math.min(st.fill_spacing, FULL_FILL_SPACING), fill_len: Math.max(st.fill_len, FULL_FILL_LEN) } : st;
  const coversOf = (t: Prep): Cover[] => st.cut_overlap !== false && t.type === "fill" && !t.po.keep_under
    ? prepAll.filter((q) => q.run > t.run && q.color !== t.color && (q.type === "fill" || q.type === "satin" || q.type === "applique") && overlaps(q.pb, t.pb)).map((q) => ({ rings: q.rings, fill: q.fill }))
    : [];
  const poOf = (t: Prep) => ({ lines: t.lines, spacing: t.po.spacing, underlay: t.po.underlay, edge: t.po.edge, edge_mm: t.po.edge_mm, ul: t.po.ul, pattern: t.po.pattern });
  for (const t of prepAll) {
    if (t.absorbed) continue;
    const covers = coversOf(t);
    const po = poOf(t);
    Object.assign(t.blocks, pieceBlocks(t.rings, t.fill, t.type, stB, t.angle, po, covers));
    // อัตโนมัติ: ซิกแซกที่มีฝียาวเกิน AUTO_SATIN_CAP → เปลี่ยนเป็นถมเต็ม (ชิ้นแคบโดยเฉลี่ยแต่บางช่วงกว้าง)
    const pro = st.fill_dir === "along";
    if (t.auto && t.type === "satin" && (maxStitch(t.blocks.top) > AUTO_SATIN_CAP || (pro && t.width > 1.5 && (maxStitch(t.blocks.top) > PRO_SATIN_CAP || (t.blocks.branches ?? 0) > PRO_SATIN_BRANCHES)))) {
      t.type = "fill";
      t.angle = pieceAngle(t.rings, "fill", st, st.colors[t.color]?.angle ?? DEFAULTS.angle, t.po, t.lines);
      Object.assign(t.blocks, pieceBlocks(t.rings, t.fill, "fill", stB, t.angle, po, covers));
    }
  }
  // ชุด S: ชิ้นถมที่อยู่ใกล้กัน (ตึก+พื้น) = ทิศเดียวกับชิ้นใหญ่สุดของกลุ่ม → ดูเป็นก้อนเดียวแบบงานร้าน
  if (st.full_fill) {
    const can = (t: Prep) => !t.absorbed && t.type === "fill" && t.auto && !t.lines.length && t.po.angle == null && !t.po.pattern;
    for (const grp of touchGroups(prepAll.map((t) => (can(t) ? { rings: t.rings, color: t.color, b: t.pb } : null)), FULL_CLUSTER_MM)) {
      const ts = grp.map((i) => prepAll[i]);
      const lead = ts.reduce((m, t) => (ringsArea(t.rings) > ringsArea(m.rings) ? t : m));
      for (const t of ts) if (t !== lead && t.angle !== lead.angle) { t.angle = lead.angle; Object.assign(t.blocks, pieceBlocks(t.rings, t.fill, "fill", stB, t.angle, poOf(t), coversOf(t))); }
    }
  }
  // กันช่องไฟ (ชุด P): ถอยปลายฝีที่ชิดชิ้นสีเดียวกันข้างเคียง (หลังรู้ชนิดฝีจริงของทุกชิ้นแล้ว)
  if (st.gap_mm > 0) {
    const keep = gapKeeper(prepAll.map((t) => ({ rings: t.rings, fill: t.fill, color: t.color, on: !t.absorbed && (t.type === "fill" || t.type === "satin") })), st.gap_mm, st.pull_comp);
    prepAll.forEach((t, k) => { t.blocks.top = keep(k, t.blocks.top); t.blocks.edge = keep(k, t.blocks.edge); });
  }

  let first = true;
  for (const run of runs) {
    const color = run.color;
    const cs = st.colors[color];
    let block: ColorBlock = { color, thread: cs?.thread ?? "", stitches: 0, pieces: 0 };
    let before = stitches;
    let colorStarted = false;
    const todo = [...run.items];
    while (todo.length) {
      let bi = 0, bd = Infinity;
      // ชิ้นแรกของสี = มุมซ้ายบนสุด (เริ่มจากกลางงานแล้วต้องย้อนกลับ = ตัดด้ายเพิ่ม) · ชิ้นต่อไป = ใกล้เข็มที่สุด
      if (run.fixed) bi = 0;
      else if (!colorStarted) todo.forEach((t, i) => {
        const { x, y, w, h } = t.pb, sk = opts.start ?? "tl";
        const d = sk === "tr" ? -(x + w) + y : sk === "bl" ? x - (y + h) : sk === "br" ? -(x + w) - (y + h) : sk === "l" ? x : sk === "t" ? y : x + y;
        if (d < bd) { bd = d; bi = i; }
      });
      else todo.forEach((t, i) => {
        const all = [...t.blocks.under, ...t.blocks.top, ...t.blocks.edge];
        if (!all.length) { if (bd > 1e9) { bd = 1e9; bi = i; } return; }
        const d = Math.min(...all.map((b) => Math.min(dist(b[0]), dist(b[b.length - 1]))));
        if (d < bd) { bd = d; bi = i; }
      });
      const t = todo.splice(bi, 1)[0];
      const pStart = stitches, cFrom = cmds.length;
      const under = nearestOrder(t.blocks.under, pos);
      const endOf = (bs: Pt[][], d: Pt) => (bs.length ? bs[bs.length - 1][bs[bs.length - 1].length - 1] : d);
      const top = nearestOrder(t.blocks.top, endOf(under, pos));
      const edge = nearestOrder(t.blocks.edge, endOf(top, endOf(under, pos)), true);
      const here = { rings: t.rings, fill: t.fill };
      const hide = st.hide_travel !== false ? todo.filter((q) => q.type === "fill" || q.type === "satin").map((q) => ({ rings: q.rings, fill: q.fill, b: q.pb })) : [];
      let firstBlk = true;
      // ผ้าติด: หลังเดินเส้นวางผ้า = ตัดด้าย + หยุดเครื่อง (คำสั่งเปลี่ยนสี ด้ายเดิม) ให้วางผ้าที่ตัดตามแพตเทิร์น แล้วปักต่อ
      const stopAt = t.type === "applique" && under.length ? under.length : -1;
      let bk = 0;
      for (const blk of [...under, ...top, ...edge]) {
        if (bk++ === stopAt) {
          trim(); cmds.push({ t: "color", x: pos[0], y: pos[1] }); changes++;
          block.stitches = stitches - before; block.applique = "place"; colors.push(block); first = false;
          block = { color, thread: block.thread, stitches: 0, pieces: 0, applique: "cover" }; before = stitches;
          firstBlk = true;
        }
        travel(blk[0], blk[1] ?? blk[0], !colorStarted && !first, firstBlk && prevArea ? [prevArea, here] : [here], !firstBlk, hide, firstBlk ? { rings: t.rings, fill: t.fill, b: t.pb } : undefined, firstBlk ? (prevArea ? [prevArea] : []) : [here]);
        firstBlk = false;
        colorStarted = true;
        for (let i = 1; i < blk.length; i++) { last = pos; stitchTo(blk[i]); }
      }
      if (stitches > pStart) prevArea = here;
      if (t.type !== "skip" && stitches > pStart) block.pieces++;
      const pw = pieceWarning(t.type, t.width, { w: t.pb.w, h: t.pb.h });
      infos.push({ id: t.p.id, name: t.p.name, color, type: t.type, width: r2(t.width), area: r2(ringsArea(t.rings)), stitches: stitches - pStart, ...pw, box: t.pb, rings: t.orig, cmdFrom: cFrom, cmdTo: cmds.length, edged: t.blocks.edge.length > 0, ...(t.mergedInto ? { mergedInto: t.mergedInto } : {}), ...(t.mergedCount > 1 ? { mergedCount: t.mergedCount } : {}) });
    }
    block.stitches = stitches - before;
    if (block.stitches > 0) { colors.push(block); first = false; trim(); }
  }
  trim();
  cmds.push({ t: "end", x: pos[0], y: pos[1] });
  // นาทีโดยประมาณ: 700 ฝี/นาที + เปลี่ยนสีครั้งละ ~0.5 นาที + ตัดด้ายครั้งละ ~3 วิ + วางผ้าติดครั้งละ ~1 นาที
  const minutes = stitches / 700 + changes * 0.5 + trims * 0.05 + colors.filter((c) => c.applique === "place").length;
  return { cmds, colors, pieces: infos, stitches, jumps, trims, colorChanges: changes, width: r2(W), height: r2(H), minutes: Math.round(minutes * 10) / 10 };
}

/** จุด (มม. ในพิกัดแผน) อยู่ในชิ้นไหน — ชิ้นเล็กสุดที่ครอบจุดนั้นชนะ (คลิกตัวอักษรบนพื้น = ได้ตัวอักษร) · ไม่โดนชิ้นไหน = ชิ้นที่ขอบใกล้สุดไม่เกิน tol */
export function pieceAt(plan: EmbPlan, x: number, y: number, tol = 0.8): PieceInfo | null {
  const inside = (rings: Pt[][]) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const hits = plan.pieces.filter((p) => x >= p.box.x - tol && x <= p.box.x + p.box.w + tol && y >= p.box.y - tol && y <= p.box.y + p.box.h + tol);
  const inHits = hits.filter((p) => inside(p.rings)).sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h);
  if (inHits.length) return inHits[0];
  let best: PieceInfo | null = null, bd = tol;
  for (const p of hits) for (const r of p.rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1);
    const d = Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** คำเตือนรวมกลุ่ม: ชิ้นที่เตือนแบบเดียวกันและอยู่ติดกัน (≤ 2 มม.) = 1 แถว · บอกขนาดที่ควรขยายเป็นเพื่อให้หาย */
export type WarnGroup = { key: string; level: "danger" | "warn"; kind: WarnKind; ids: string[]; box: BoxMm; text: string; fixWidthMm: number | null };
export function warningGroups(plan: EmbPlan, widthMm: number): WarnGroup[] {
  const warned = plan.pieces.filter((p) => p.warn && p.kind && p.level);
  const par = warned.map((_, i) => i);
  const find = (i: number): number => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let i = 0; i < warned.length; i++) for (let k = i + 1; k < warned.length; k++) {
    const a = warned[i], b = warned[k];
    if (a.kind !== b.kind) continue;
    const gx = Math.max(0, Math.max(a.box.x, b.box.x) - Math.min(a.box.x + a.box.w, b.box.x + b.box.w));
    const gy = Math.max(0, Math.max(a.box.y, b.box.y) - Math.min(a.box.y + a.box.h, b.box.y + b.box.h));
    if (gx <= 2 && gy <= 2) par[find(i)] = find(k);
  }
  const groups = new Map<number, PieceInfo[]>();
  warned.forEach((p, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), p]); });
  const out: WarnGroup[] = [];
  for (const list of groups.values()) {
    const kind = list[0].kind as WarnKind;
    const level = list.some((p) => p.level === "danger") ? "danger" : "warn";
    const x0 = Math.min(...list.map((p) => p.box.x)), y0 = Math.min(...list.map((p) => p.box.y));
    const x1 = Math.max(...list.map((p) => p.box.x + p.box.w)), y1 = Math.max(...list.map((p) => p.box.y + p.box.h));
    const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const n = list.length;
    const where = `${n > 1 ? `${n} ชิ้น ` : `"${list[0].name}" `}(กลุ่มสูง ${box.h.toFixed(1)} มม.)`;
    let text = "", fix: number | null = null;
    if (kind === "tiny") {
      const big = Math.max(...list.map((p) => Math.max(p.box.w, p.box.h)));
      fix = big > 0 ? widthMm * (1.5 / big) : null;
      text = `เล็กเกินปัก ${where} — ชิ้นใหญ่สุดแค่ ${big.toFixed(1)} มม.`;
    } else if (kind === "thin") {
      const thin = Math.min(...list.map((p) => p.width));
      fix = thin > 0 ? widthMm * (1.5 / thin) : null;
      text = `เส้นบาง ${where} — บางสุด ${thin.toFixed(1)} มม. (ควร ≥ 1.5 มม.)`;
    } else {
      text = `ซิกแซกกว้างเกิน ${where} — ควรใช้ถมเต็ม`;
    }
    out.push({ key: list.map((p) => p.id).join(","), level, kind, ids: list.map((p) => p.id), box, text, fixWidthMm: fix && fix <= LIMITS.width_max ? Math.ceil(fix / 5) * 5 : null });
  }
  return out.sort((a, b) => (a.level === b.level ? b.ids.length - a.ids.length : a.level === "danger" ? -1 : 1));
}

// ───────── เลือกส่วนที่จะปัก (ขั้นหลังเปิดไฟล์) ─────────

/** กลุ่มที่ระบบแยกให้ติ๊ก (ใช้ autoGroup ของบล็อกพิมพ์ — ห่างไม่เกิน gap = กลุ่มเดียวกัน) */
export type PickGroup = { key: string; ids: string[]; box: BoxMm; colors: string[]; on: boolean; kind?: "junk" | "note"; dupOf?: number };
/** สีแดงสด = สีที่ใบนำเสนอใช้เขียนคำกำกับ/เส้นบอกขนาด (เดา) */
const isMarkRed = (hex: string) => { const n = parseInt(hex.slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return r >= 200 && g <= 90 && b <= 90; };
export function pickGroups(pieces: BlockPiece[], gapMm: number): PickGroup[] {
  const atoms = pieces.filter((p) => p.kind !== "background").map((p) => ({ ...p, on: true }));
  const groups = autoGroup(atoms, { overlap: true, gap: gapMm, hideJunk: true });
  const byId = new Map(atoms.map((p) => [p.id, p]));
  const out: PickGroup[] = groups.map((g) => {
    const ps = g.ids.map((id) => byId.get(id)!).filter(Boolean);
    const b = designBox(ps);
    return { key: g.ids.join(","), ids: g.ids, box: { x: b.x, y: b.y, w: b.w, h: b.h }, colors: colorsOf(ps), on: false, ...(g.kind ? { kind: "junk" as const } : {}) };
  });
  // เรียงบนลงล่าง ซ้ายไปขวา · ติ๊กให้ก่อน: กลุ่มใหญ่ (≥ 25% ของกลุ่มใหญ่สุด) ที่ไม่ซ้ำกับกลุ่มที่ติ๊กแล้ว
  out.sort((a, b) => (Math.abs(a.box.y - b.box.y) > Math.min(a.box.h, b.box.h) / 2 ? a.box.y - b.box.y : a.box.x - b.box.x));
  const area = (g: PickGroup) => g.box.w * g.box.h;
  // ไฟล์มีทั้งสีแดงสดและสีอื่น → กลุ่มที่เป็นสีแดงล้วน = คำกำกับ/เส้นบอกขนาด (ไม่ติ๊กให้ — ติ๊กเองได้)
  const hasOther = out.some((g) => !g.kind && g.colors.some((c) => !isMarkRed(c)));
  if (hasOther) for (const g of out) if (!g.kind && g.colors.length && g.colors.every(isMarkRed)) g.kind = "note";
  const maxA = Math.max(0, ...out.filter((g) => !g.kind).map(area));
  out.forEach((g, i) => {
    if (g.kind || area(g) < maxA * 0.25) return;
    const dup = out.findIndex((h, k) => k < i && h.on && h.ids.length === g.ids.length && Math.abs(h.box.w - g.box.w) <= h.box.w * 0.05 && Math.abs(h.box.h - g.box.h) <= h.box.h * 0.05);
    if (dup >= 0) { g.dupOf = dup; return; }
    g.on = true;
  });
  return out;
}

// ───────── ไฟล์ .DST (Tajima) ─────────

/** 1 คำสั่ง DST (dx, dy หน่วย 0.1 มม. ช่วง -121..121 · แกน y ชี้ขึ้น) → 3 ไบต์ */
export function dstRecord(dx: number, dy: number, kind: "stitch" | "jump" | "color" | "end"): [number, number, number] {
  let x = Math.round(dx), y = Math.round(dy);
  if (Math.abs(x) > 121 || Math.abs(y) > 121) throw new Error("ฝียาวเกิน 12.1 มม. ต่อคำสั่ง");
  let b0 = 0, b1 = 0, b2 = kind === "jump" ? 0x83 : kind === "color" ? 0xc3 : kind === "end" ? 0xf3 : 0x03;
  if (x > 40) { b2 |= 0x04; x -= 81; } if (x < -40) { b2 |= 0x08; x += 81; }
  if (x > 13) { b1 |= 0x04; x -= 27; } if (x < -13) { b1 |= 0x08; x += 27; }
  if (x > 4) { b0 |= 0x04; x -= 9; } if (x < -4) { b0 |= 0x08; x += 9; }
  if (x > 1) { b1 |= 0x01; x -= 3; } if (x < -1) { b1 |= 0x02; x += 3; }
  if (x > 0) { b0 |= 0x01; x -= 1; } if (x < 0) { b0 |= 0x02; x += 1; }
  if (y > 40) { b2 |= 0x20; y -= 81; } if (y < -40) { b2 |= 0x10; y += 81; }
  if (y > 13) { b1 |= 0x20; y -= 27; } if (y < -13) { b1 |= 0x10; y += 27; }
  if (y > 4) { b0 |= 0x20; y -= 9; } if (y < -4) { b0 |= 0x10; y += 9; }
  if (y > 1) { b1 |= 0x80; y -= 3; } if (y < -1) { b1 |= 0x40; y += 3; }
  if (y > 0) { b0 |= 0x80; y -= 1; } if (y < 0) { b0 |= 0x40; y += 1; }
  return [b0, b1, b2];
}

/** 3 ไบต์ DST → dx, dy (0.1 มม. · y ชี้ขึ้น) + ชนิด */
export function dstDecode(b0: number, b1: number, b2: number): { dx: number; dy: number; kind: "stitch" | "jump" | "color" | "end" } {
  const bit = (b: number, m: number) => ((b & m) !== 0 ? 1 : 0);
  const dx = bit(b0, 0x01) - bit(b0, 0x02) + 9 * (bit(b0, 0x04) - bit(b0, 0x08)) + 3 * (bit(b1, 0x01) - bit(b1, 0x02)) + 27 * (bit(b1, 0x04) - bit(b1, 0x08)) + 81 * (bit(b2, 0x04) - bit(b2, 0x08));
  const dy = bit(b0, 0x80) - bit(b0, 0x40) + 9 * (bit(b0, 0x20) - bit(b0, 0x10)) + 3 * (bit(b1, 0x80) - bit(b1, 0x40)) + 27 * (bit(b1, 0x20) - bit(b1, 0x10)) + 81 * (bit(b2, 0x20) - bit(b2, 0x10));
  const kind = b2 === 0xf3 ? "end" : (b2 & 0xc3) === 0xc3 ? "color" : (b2 & 0x83) === 0x83 ? "jump" : "stitch";
  return { dx, dy, kind };
}

/** แผนการปัก → ไบต์ไฟล์ .DST (หัวไฟล์ 512 ไบต์ + คำสั่งละ 3 ไบต์) · ตัดด้าย = กระโดดเปล่า 3 ครั้ง (ค่าตั้งต้นของเครื่อง Tajima) */
export function buildDst(plan: EmbPlan, label: string): Uint8Array {
  const recs: number[] = [];
  let cx = 0, cy = 0;   // ตำแหน่งปัจจุบัน หน่วย 0.1 มม. แกน y ชี้ขึ้น
  let minX = 0, maxX = 0, minY = 0, maxY = 0, count = 0, colorCount = 0;
  const emit = (dx: number, dy: number, kind: "stitch" | "jump" | "color" | "end") => {
    recs.push(...dstRecord(dx, dy, kind)); count++;
    cx += dx; cy += dy;
    minX = Math.min(minX, cx); maxX = Math.max(maxX, cx); minY = Math.min(minY, cy); maxY = Math.max(maxY, cy);
  };
  for (const c of plan.cmds) {
    if (c.t === "end") break;
    if (c.t === "trim") { emit(2, 2, "jump"); emit(-4, -4, "jump"); emit(2, 2, "jump"); continue; }
    if (c.t === "color") { emit(0, 0, "color"); colorCount++; continue; }
    const tx = Math.round(c.x * 10), ty = Math.round(-c.y * 10);
    let dx = tx - cx, dy = ty - cy;
    // กันพลาดจากการปัดเศษ: แตกเป็นคำสั่งย่อยไม่เกิน 121
    while (Math.abs(dx) > 121 || Math.abs(dy) > 121) {
      const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 121);
      const sx = Math.round(dx / n), sy = Math.round(dy / n);
      emit(sx, sy, c.t === "jump" ? "jump" : "stitch"); dx -= sx; dy -= sy;
    }
    if (dx || dy || c.t === "stitch") emit(dx, dy, c.t === "jump" ? "jump" : "stitch");
  }
  recs.push(0, 0, 0xf3); count++;

  const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + " ".repeat(n - s.length));
  const n5 = (v: number) => String(Math.abs(Math.round(v))).padStart(5, " ");
  const ascii = label.replace(/[^\x20-\x7e]/g, "").trim() || "DESIGN";
  const head =
    `LA:${pad(ascii, 16)}\r` +
    `ST:${String(count).padStart(7, " ")}\r` +
    `CO:${String(colorCount).padStart(3, " ")}\r` +
    `+X:${n5(maxX)}\r-X:${n5(minX)}\r+Y:${n5(maxY)}\r-Y:${n5(minY)}\r` +
    `AX:+${n5(cx)}\rAY:+${n5(cy)}\rMX:+    0\rMY:+    0\rPD:******\r\x1a`;
  const out = new Uint8Array(512 + recs.length);
  out.fill(0x20, 0, 512);
  for (let i = 0; i < head.length; i++) out[i] = head.charCodeAt(i) & 0xff;
  out.set(recs, 512);
  return out;
}

/** อ่านไฟล์ .DST กลับเป็นคำสั่ง (มม. · แกน y ชี้ลง) — ใช้ตรวจไฟล์ที่สร้าง/เทสต์ */
export function readDst(bytes: Uint8Array): { label: string; stitches: number; colors: number; cmds: Cmd[] } {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 512));
  const label = /LA:(.{0,16})/.exec(head)?.[1].trim() ?? "";
  const cmds: Cmd[] = [];
  let x = 0, y = 0, stitches = 0, colors = 0;
  for (let i = 512; i + 2 < bytes.length; i += 3) {
    const r = dstDecode(bytes[i], bytes[i + 1], bytes[i + 2]);
    if (r.kind === "end") { cmds.push({ t: "end", x: x / 10, y: -y / 10 }); break; }
    x += r.dx; y += r.dy;
    if (r.kind === "color") colors++;
    if (r.kind === "stitch") stitches++;
    cmds.push({ t: r.kind, x: x / 10, y: -y / 10 });
  }
  return { label, stitches, colors, cmds };
}

/** ชื่อไฟล์ที่ดาวน์โหลด (อังกฤษ/ตัวเลข — เครื่องปักบางรุ่นอ่านชื่อไทยไม่ได้) */
export function dstFileName(code: string, name: string): string {
  const safe = name.normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  return `${code}${safe ? `_${safe}` : ""}.dst`;
}

/** ติ๊กเลือกชิ้นตามรายการ id (นอกนั้นไม่ปัก) */
export const withSelection = (pieces: BlockPiece[], ids: string[]): BlockPiece[] => {
  const set = new Set(ids);
  return pieces.map((p) => ({ ...p, on: set.has(p.id) }));
};
/** กว้างตั้งต้นของงาน = ขนาดส่วนที่เลือกในไฟล์ (ไม่ต่ำกว่า 3 ซม. ไม่เกิน 12 ซม. — ขนาดโลโก้ปักทั่วไป) */
export const startWidth = (pieces: BlockPiece[]) => Math.min(120, Math.max(30, designBox(pieces.filter(isActive)).w));

/**
 * ลดการตัดด้าย (ชุด B · B3) — ลองเริ่มแต่ละสีจากหลายมุม แล้วขยับทีละชิ้นในสีเดียวกัน (ย้ายไปที่ที่ตัดด้ายน้อยลง) จนไม่ดีขึ้น
 * คืนลำดับปักใหม่ (ใส่ settings.sequence = ปักตามนั้นเป๊ะ) + ตัดด้าย/ระยะกระโดดก่อน-หลัง · ไม่เปลี่ยนลำดับสี
 * budgetMs = เวลาที่ยอมให้คิด (หน้าเว็บกดปุ่มเดียว รอได้ ~1-2 วิ)
 */
export function optimizeSequence(pieces: BlockPiece[], st: EmbSettings, budgetMs = 1500): { sequence: string[]; before: number; after: number; beforeStitches: number; afterStitches: number } {
  const t0 = Date.now();
  const score = (p: EmbPlan) => p.trims * 1000 + p.jumps;
  const now = buildPlan(pieces, st);
  let best = now;
  for (const sk of ["tl", "tr", "bl", "br", "l", "t"] as PlanStart[]) {
    const p = buildPlan(pieces, { ...st, sequence: [] }, { start: sk });
    if (score(p) < score(best)) best = p;
  }
  let seq = best.pieces.map((i) => i.id);
  const colorOf = new Map(best.pieces.map((i) => [i.id, i.color]));
  // ปรับทีละชิ้น: ย้ายชิ้นไปตำแหน่งอื่นในสีเดียวกัน ถ้าตัดด้ายลดลง
  let improved = true;
  while (improved && Date.now() - t0 < budgetMs) {
    improved = false;
    for (let i = 0; i < seq.length && Date.now() - t0 < budgetMs; i++) {
      const c = colorOf.get(seq[i]);
      for (const j of [i - 2, i - 1, i + 1, i + 2, i + 3]) {
        if (j < 0 || j >= seq.length || colorOf.get(seq[j]) !== c) continue;
        const cand = [...seq]; const [m] = cand.splice(i, 1); cand.splice(j, 0, m);
        const p = buildPlan(pieces, { ...st, sequence: cand });
        if (score(p) < score(best)) { best = p; seq = cand; improved = true; break; }
      }
    }
  }
  return { sequence: seq, before: now.trims, after: best.trims, beforeStitches: now.stitches, afterStitches: best.stitches };
}

/** สรุปคุณภาพฝีของแผน (เทียบกับไฟล์ช่าง · ชุด P) — ความยาวด้าย (ม.) · ฝีเฉลี่ย/ยาวสุด (มม.) · จำนวนฝียาวเกิน 7 มม. (ด้ายหลวมเกี่ยวง่าย) */
export function planQuality(plan: EmbPlan): { threadM: number; avg: number; max: number; long: number } {
  let len = 0, n = 0, max = 0, long = 0;
  let px = 0, py = 0, has = false;
  for (const c of plan.cmds) {
    if (c.t === "stitch" && has) {
      const d = Math.hypot(c.x - px, c.y - py);
      if (d > 0) { len += d; n++; if (d > max) max = d; if (d > AUTO_SATIN_CAP) long++; }
    }
    if (c.t === "stitch" || c.t === "jump") { px = c.x; py = c.y; has = true; }
  }
  return { threadM: len / 1000, avg: n ? len / n : 0, max, long };
}
