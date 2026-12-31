/**
 * 📚 คลังสำเร็จรูปของงานแกะแบบ: ซิปทั้งเส้น (ฟัน 17 · หัว 12 · หาง 28 · ปลาย 8) · สาย 32 · วิธีทำสาย 11 · วิธีเย็บและพลิก 14 (ข้อมูลล้วน ไม่มีหน้าจอ)
 *   เจ้าของสั่ง 2026-12-31: หยิบแล้วใส่ได้เลย ไม่ต้องทำใหม่ทุกใบ · เปลี่ยนวิธีทำแล้วชิ้นตัด ของที่ต้องซื้อ และขั้นตอนต้องเปลี่ยนตามจริง
 *
 *   ค่าที่เก็บใน S.hw: tooth หัวข้อฟัน · head หัวซิป · pull หาง · end ปลาย · sp สายสำเร็จรูป · mk วิธีทำสาย ("" = แบบเดิม) · S.alt[ตะเข็บ] = วิธีเย็บที่เลือกแทน
 *   ฟันผูกกับชนิดซิป (hw.zip) และสายผูกกับชนิดสาย (hw.strap): ถ้าชนิดถูกเปลี่ยนจากที่อื่น ค่าที่ไม่ตรงชนิดถือว่าไม่ได้เลือก
 * ใช้ที่: lib/bag-reverse* · components/bag-reverse (ภาพวาด library-art · 3 มิติ zipper, strap-3d) · คู่มือ docs/bag-reverse.md
 */
import type { Finish as MetalFinish } from "@/lib/bag-look";

export type L2 = [string, string];
type ZipBase = "metal" | "plastic" | "coil" | "water" | "zi" | "rev";

/* ───────── ซิป ───────── */
/** c = สีฟัน ("tape" ตามสีผ้าซิป · "cut" ตัดกับผ้าซิป) · c2 = สีสลับซี่ · zf = สีหัวที่เข้าชุด */
export type Tooth = { name: L2; zip: ZipBase; c: string; c2?: string; zf?: MetalFinish; rain?: true; shiny?: true; fine?: true; clear?: true };
export const TEETH: Record<string, Tooth> = {
  m_gold: { name: ["ฟันเหล็ก ทอง", "Metal, gold"], zip: "metal", c: "#cfa64b", zf: "gold", shiny: true },
  m_nickel: { name: ["ฟันเหล็ก นิกเกิล", "Metal, nickel"], zip: "metal", c: "#b9bec6", zf: "silver", shiny: true },
  m_silver: { name: ["ฟันเหล็ก เงินเงา", "Metal, bright silver"], zip: "metal", c: "#e9ecf0", zf: "silver", shiny: true },
  m_black: { name: ["ฟันเหล็ก รมดำ", "Metal, gunmetal"], zip: "metal", c: "#4b4f58", zf: "black", shiny: true },
  m_copper: { name: ["ฟันเหล็ก ทองแดง", "Metal, copper"], zip: "metal", c: "#b8734a", zf: "rose", shiny: true },
  m_fine: { name: ["ฟันเหล็กขัดเงา ฟันถี่", "Metal, polished fine"], zip: "metal", c: "#f0d58a", zf: "gold", shiny: true, fine: true },
  p_match: { name: ["ฟันกระดูก สีเดียวกับผ้า", "Plastic, matching"], zip: "plastic", c: "tape" },
  p_cut: { name: ["ฟันกระดูก สีตัด", "Plastic, contrast"], zip: "plastic", c: "cut" },
  p_two: { name: ["ฟันกระดูก สองสี", "Plastic, two-colour"], zip: "plastic", c: "#f5efe2", c2: "#e08a3c" },
  p_clear: { name: ["ฟันกระดูก ใส", "Plastic, clear"], zip: "plastic", c: "#dbeafe", clear: true },
  p_gold: { name: ["ฟันกระดูก ชุบทอง", "Plastic, gold-plated"], zip: "plastic", c: "#cfa64b", zf: "gold", shiny: true },
  c_match: { name: ["ฟันไนลอน สีเดียวกับผ้า", "Coil, matching"], zip: "coil", c: "tape" },
  c_gold: { name: ["ฟันไนลอน ทอง", "Coil, gold"], zip: "coil", c: "#cfa64b", zf: "gold", shiny: true },
  c_rain: { name: ["ฟันไนลอน สีรุ้ง", "Coil, rainbow"], zip: "coil", c: "#8fb7e8", c2: "#e79ac4", rain: true, shiny: true },
  rev: { name: ["ไนลอนกลับหลัง", "Reverse coil"], zip: "rev", c: "tape" },
  water: { name: ["กันน้ำ", "Water-repellent"], zip: "water", c: "tape" },
  hidden: { name: ["ซิปซ่อน", "Invisible"], zip: "zi", c: "tape" },
};
export const HEADS: Record<string, { name: L2; how: L2 }> = {
  std: { name: ["หัวเดี่ยวมาตรฐาน", "Standard slider"], how: ["ใช้ได้ทุกงาน เลื่อนได้อิสระ", "Fits everything, slides freely"] },
  lock: { name: ["หัวล็อกอัตโนมัติ", "Auto-lock"], how: ["ปล่อยมือแล้วล็อก ซิปไม่ไหลเปิดเอง", "Locks when you let go, never creeps open"] },
  pin: { name: ["หัวล็อกเข็ม", "Pin-lock"], how: ["กดหางลงเข็มจะล็อกกับฟัน ใช้กับซิปเหล็ก", "Pull pressed down pins the teeth; for metal zips"] },
  hole: { name: ["หัวมีรูแม่กุญแจ", "Padlock slider"], how: ["คล้องแม่กุญแจเล็กได้ ใช้กับกระเป๋าเดินทาง", "Takes a small padlock; for travel bags"] },
  two: { name: ["หัวหางสองด้าน", "Double-sided pull"], how: ["รูดได้จากทั้งข้างนอกและข้างใน", "Opens from outside and inside"] },
  rail: { name: ["หัวรางหมุนได้", "Rail slider"], how: ["หางย้ายไปอีกด้านได้ ใช้กับของกลับด้านใส่", "Pull travels to the other face; for reversible work"] },
  face: { name: ["สองหัวชนกัน", "Two heads, facing"], how: ["เปิดจากกลางออกสองข้าง ปิดแล้วหัวมาชนกัน", "Opens from the middle; heads meet when shut"] },
  away: { name: ["สองหัวหันหลังชน", "Two heads, back to back"], how: ["เปิดจากปลายไหนก็ได้", "Opens from either end"] },
  rev: { name: ["หัวกลับสำหรับไนลอนกลับหลัง", "Reverse-coil slider"], how: ["ต้องใช้คู่กับไนลอนกลับหลังเท่านั้น", "Only for reverse coil"] },
  box: { name: ["หัวเหลี่ยมหนา", "Square heavy"], how: ["ดูแข็งแรง หรู ใช้กับเบอร์ 5 ขึ้นไป", "Bold look, size 5 and up"] },
  drop: { name: ["หัวหยดน้ำ", "Teardrop"], how: ["ทรงมน ไม่เกี่ยวผ้า", "Rounded, does not snag"] },
  paint: { name: ["หัวพ่นสีเดียวกับผ้า", "Painted to match"], how: ["สั่งพ่นตามสีผ้าซิป", "Sprayed to the tape colour"] },
};
/** หางซิป: 6 แบบแรกคือของเดิมในระบบ */
export const PULLS: Record<string, L2> = {
  bar: ["ก้านโลหะ", "Metal bar"], barhole: ["ก้านรูยาว", "Slotted bar"], plate: ["แผ่นโลโก้", "Logo plate"], ring: ["ห่วงกลม", "Round ring"], dropring: ["ห่วงหยดน้ำ", "Teardrop ring"], square: ["ห่วงสี่เหลี่ยม", "Square ring"], tri: ["ห่วงสามเหลี่ยม", "Triangle ring"],
  ball: ["เชือกคู่+ลูกกลม", "Cords + ball"], drop: ["หยดน้ำทึบ", "Solid teardrop"], chain: ["โซ่สั้น", "Short chain"], bead: ["โซ่ลูกปัด", "Bead chain"], heart: ["หัวใจ", "Heart"], star: ["ดาว", "Star"], flower: ["ดอกไม้", "Flower"],
  ltab: ["แถบหนัง", "Leather tab"], lpoint: ["แถบหนังปลายแหลม", "Pointed leather"], lloop: ["หนังพับคล้อง", "Looped leather"], tab: ["แถบผ้า", "Fabric tab"], tape: ["เทปทอ", "Woven tape"], tassel: ["พู่หนัง", "Leather tassel"], thread: ["พู่ด้าย", "Thread tassel"],
  pom: ["ปอมปอม", "Pompom"], knot: ["เชือกปม", "Knotted cord"], cord: ["เชือก+ตัวล็อก", "Cord + lock"], para: ["พาราคอร์ดถัก", "Braided paracord"], rubber: ["ยางซิลิโคน", "Silicone"], hard: ["พลาสติกแข็ง", "Hard plastic"], wood: ["ลูกไม้", "Wooden bead"],
};
/** add = ของที่ต้องซื้อหรือตัดเพิ่ม (2 ปลายต่อเส้น) */
export const ENDS: Record<string, { name: L2; how: L2; add?: L2 }> = {
  hide: { name: ["ปลายพับซ่อนในตะเข็บ", "Hidden in the seam"], how: ["ปลายเข้าไปอยู่ในตะเข็บข้าง มองไม่เห็น", "Ends run into the side seam, unseen"] },
  open: { name: ["ปลายเปิดโล่ง", "Left open"], how: ["ตัดแล้วลนปลาย ใช้เมื่อปลายไม่โชว์", "Cut and heat-sealed; for ends nobody sees"] },
  clip: { name: ["แผ่นโลหะพับปิด", "Metal end clip"], how: ["หนีบแผ่นโลหะทับปลายด้วยคีม", "Crimp a metal clip over the end"], add: ["แผ่นโลหะปิดปลายซิป", "Zip end clip"] },
  leather: { name: ["หนังหุ้มปลาย", "Leather cap"], how: ["ตัดหนังพับครึ่งหุ้มปลาย เย็บ 1 เส้น", "Fold leather over the end, one stitch line"], add: ["หนังหุ้มปลายซิป 3 × 4 ซม.", "Leather end cap 3 × 4 cm"] },
  cloth: { name: ["ผ้าหุ้มปลาย", "Fabric cap"], how: ["พับริมผ้าเข้า หุ้มปลาย เย็บ 1 เส้น", "Turn the cloth edges in, wrap the end, one stitch line"], add: ["ผ้าหุ้มปลายซิป 4 × 5 ซม.", "Fabric end cap 4 × 5 cm"] },
  tab: { name: ["ปลายหูหยิบ", "Grip tab"], how: ["หูยื่นออกมาไว้จับตอนรูด", "A tab to hold while you zip"], add: ["หูหยิบปลายซิป 3 × 7 ซม.", "Grip tab 3 × 7 cm"] },
  dring: { name: ["ปลายมีห่วง D", "D-ring tab"], how: ["หูหยิบร้อยห่วง D คล้องสายได้", "Tab with a D-ring to clip a strap"], add: ["หูหยิบ + ห่วง D ปลายซิป", "End tab + D-ring"] },
  hang: { name: ["ปลายซิปยื่นห้อย", "Hanging tail"], how: ["ซิปยาวเลยปากออกมา 5 ซม. หุ้มปลาย", "Zip runs 5 cm past the mouth with a capped tip"], add: ["หนังหุ้มปลายซิป 3 × 4 ซม.", "Leather end cap 3 × 4 cm"] },
};
/** ปลายซิปที่ใช้กับทรงนี้ได้: ซิปในช่องเจาะเห็นแค่ช่วงกลาง · ปลายห้อยต้องเป็นซิปที่ปากซอง */
export const endFits = (shape: string, k: string) => k === "hide" || k === "open" || (shape === "pouch" || shape === "barrel" ? true : (shape === "box" || shape === "backpack") && k !== "hang" && k !== "clip");
/** ซิปที่ยาวเลยออกมา (ซม.) */
export const endExtra = (k: string) => (k === "hang" ? 5 : 0);

export type HwLib = { tooth: string; head: string; end: string; sp: string; mk: string };
export const HW_LIB: HwLib = { tooth: "", head: "std", end: "hide", sp: "", mk: "" };
type HwLike = { zip: string; strap: string; pull: string; zf: string } & HwLib;
type Has = { hw: HwLike; hz: { zipS: number; strapW: number }; col: { zip: string; strap: string }; shape?: string; mat?: Partial<Record<string, { name: string }>> };
/** ฟันที่เลือกไว้ (null = ตามชนิดซิป สีตามที่ตั้ง) */
export const toothOf = (hw: HwLike): Tooth | null => { const t = TEETH[hw.tooth]; return t && t.zip === hw.zip ? t : null; };
export const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
export const toothHex = (t: Tooth, tape: string) => (t.c === "tape" ? tape : t.c === "cut" ? (lum(tape) > 0.5 ? "#23262b" : "#f5efe2") : t.c);

const SIZES: Record<ZipBase, readonly number[]> = { metal: [3, 5, 8, 10], plastic: [3, 5, 8, 10], coil: [3, 5, 8, 10], rev: [3, 5, 8, 10], water: [3, 5, 8], zi: [3] };
const near = (z: ZipBase, n: number) => SIZES[z].reduce((p, q) => (Math.abs(q - n) < Math.abs(p - n) ? q : p), SIZES[z][0]);
export function applyTooth(S: Has, k: string) {
  const t = TEETH[k]; if (!t) return; S.hw.tooth = k; S.hw.zip = t.zip; if (t.zf) S.hw.zf = t.zf; S.hz.zipS = near(t.zip, S.hz.zipS);
  if (t.zip === "rev") S.hw.head = "rev"; else if (S.hw.head === "rev") S.hw.head = "std";   // หัวกลับใช้กับฟันอื่นไม่ได้
  dropReal(S);
}
/** หัวและปลายที่ใช้จริง: ค่าที่เข้ากับซิปหรือทรงไม่ได้แล้ว = แบบมาตรฐาน */
export const headOf = (hw: HwLike) => (headFits(hw.zip, hw.head) && HEADS[hw.head] ? hw.head : hw.zip === "rev" ? "rev" : "std");
export const endOf = (shape: string, hw: HwLike) => (ENDS[hw.end] && endFits(shape, hw.end) ? hw.end : "hide");
export const twoHeads = (hw: HwLike) => { const h = headOf(hw); return h === "face" || h === "away"; };
/** หัวที่ใช้กับซิปนี้ได้ */
export const headFits = (zip: string, head: string) => (zip === "rev" ? head === "rev" : head !== "rev") && !(head === "pin" && zip !== "metal");

/** ชุดซิปครบเส้น กดครั้งเดียว (ข้อเสนอ 1) */
export type ZipSet = { name: L2; tooth: string; size: number; zf: MetalFinish; head: string; pull: string; end: string; col: string };
export const ZIP_SETS: Record<string, ZipSet> = {
  lux: { name: ["หนังหรู ทอง", "Luxury gold"], tooth: "m_gold", size: 5, zf: "gold", head: "lock", pull: "lpoint", end: "leather", col: "#4a2a1c" },
  city: { name: ["นิกเกิลเรียบ", "Clean nickel"], tooth: "m_nickel", size: 5, zf: "silver", head: "std", pull: "bar", end: "hide", col: "#1f2937" },
  mini: { name: ["ใบเล็กน่ารัก", "Cute mini"], tooth: "c_gold", size: 3, zf: "gold", head: "drop", pull: "heart", end: "cloth", col: "#e9b9c6" },
  sport: { name: ["สปอร์ต", "Sport"], tooth: "p_cut", size: 8, zf: "black", head: "std", pull: "cord", end: "open", col: "#26302a" },
  rain: { name: ["กันน้ำ เดินป่า", "Waterproof trail"], tooth: "water", size: 5, zf: "black", head: "lock", pull: "para", end: "tab", col: "#1f2937" },
  trip: { name: ["เดินทาง ใส่กุญแจ", "Travel, lockable"], tooth: "rev", size: 8, zf: "black", head: "rev", pull: "barhole", end: "tab", col: "#26262a" },
  pouch: { name: ["ซองปลายห้อย", "Pouch, hanging tail"], tooth: "m_copper", size: 5, zf: "rose", head: "std", pull: "tassel", end: "hang", col: "#7a2230" },
  duo: { name: ["เป้สองหัว", "Backpack, two heads"], tooth: "c_match", size: 8, zf: "black", head: "face", pull: "rubber", end: "hide", col: "#374151" },
  fun: { name: ["สองสี สดใส", "Two-tone pop"], tooth: "p_two", size: 5, zf: "match", head: "paint", pull: "pom", end: "cloth", col: "#e08a3c" },
  clean: { name: ["ซ่อนฟัน เรียบ", "Hidden, minimal"], tooth: "hidden", size: 3, zf: "match", head: "paint", pull: "drop", end: "hide", col: "#8a5a3c" },
};
export function applyZipSet(S: Has, z: ZipSet) { applyTooth(S, z.tooth); S.hz.zipS = near(TEETH[z.tooth].zip, z.size); Object.assign(S.hw, { zf: z.zf, head: z.head, pull: z.pull, end: z.end }); S.col.zip = z.col; dropReal(S); }
export const sameZip = (S: Has, z: ZipSet) => S.hw.tooth === z.tooth && S.hz.zipS === z.size && S.hw.zf === z.zf && S.hw.head === z.head && S.hw.pull === z.pull && S.hw.end === z.end && S.col.zip === z.col;

/* ───────── สายสำเร็จรูป ───────── */
/** base = ชนิดสายเดิม · w กว้าง/โต (มม.) · col สีเริ่มต้น · pat ลายบนสาย · links ห่วงโซ่ [ยาว, กว้าง, ลวด, ระยะ] เทียบกับความโต · fit ของที่ติดมากับสาย */
export type Strap = { name: L2; base: "web" | "cord" | "chain"; w: number; col: string; pat?: string; links?: "round" | "flat" | "long" | "box" | "big" | "bead"; fit?: ("buckle" | "slider" | "hooks" | "pad" | "half" | "wrap" | "core")[]; leather?: true; metal?: true; clear?: true; find: string };
export const STRAPS: Record<string, Strap> = {
  ny2: { name: ["เทปไนลอน 2 แถบ 1 นิ้ว", "Nylon tape, 2 ribs, 1 in"], base: "web", w: 25, col: "#374151", pat: "rib2", find: "สายเทปไนล่อน 2 แถบ" },
  ny: { name: ["เทปไนลอนเรียบ", "Plain nylon tape"], base: "web", w: 25, col: "#1e3a5f", pat: "weave", find: "สายเทปไนล่อน" },
  ny15: { name: ["เทปไนลอนหนา 1.5 นิ้ว", "Heavy nylon, 1.5 in"], base: "web", w: 38, col: "#374151", pat: "rib3", find: "สายเทปไนล่อน 1.5 นิ้ว" },
  cot: { name: ["เทปคอตตอน", "Cotton tape"], base: "web", w: 30, col: "#e7dcc4", pat: "cotton", find: "สายเทปคอตตอน" },
  check: { name: ["เทปคอตตอนลายตาราง", "Checked cotton"], base: "web", w: 25, col: "#f1ead9", pat: "check", find: "สายเทปคอตตอนลายตาราง" },
  tri: { name: ["เทปลายทางสามสี", "Three-stripe tape"], base: "web", w: 38, col: "#1f2937", pat: "tri", find: "สายเทป" },
  herring: { name: ["เทปลายก้างปลา", "Herringbone tape"], base: "web", w: 30, col: "#6b7280", pat: "herring", find: "สายเทป" },
  tribal: { name: ["เทปลายชนเผ่า", "Tribal pattern"], base: "web", w: 38, col: "#7f1d1d", pat: "tribal", find: "สายเทป" },
  glow: { name: ["เทปขอบสะท้อนแสง", "Reflective tape"], base: "web", w: 25, col: "#111827", pat: "glow", find: "สายเทป" },
  net: { name: ["เทปโปร่งตาข่าย", "Mesh tape"], base: "web", w: 38, col: "#9ca3af", pat: "net", clear: true, find: "สายเทป" },
  elas: { name: ["เทปยางยืด", "Elastic tape"], base: "web", w: 25, col: "#4b5563", pat: "elas", find: "ยางยืด" },
  lea: { name: ["สายหนังเรียบ", "Plain leather"], base: "web", w: 20, col: "#8a4b2d", pat: "leather", leather: true, find: "สายหนัง" },
  least: { name: ["สายหนังเดินด้าย", "Stitched leather"], base: "web", w: 20, col: "#8a4b2d", pat: "stitch", leather: true, find: "สายหนัง" },
  leabuck: { name: ["สายหนังหัวเข็มขัด", "Leather with buckle"], base: "web", w: 22, col: "#8a4b2d", pat: "stitch", fit: ["buckle"], leather: true, find: "สายหนัง" },
  learound: { name: ["สายหนังกลม", "Rolled leather"], base: "cord", w: 9, col: "#8a4b2d", pat: "leather", leather: true, find: "สายหนัง" },
  leabraid: { name: ["สายหนังถัก 3 เส้น", "Braided leather"], base: "web", w: 16, col: "#a8643f", pat: "braid", leather: true, find: "สายหนัง" },
  leaweave: { name: ["สายหนังสานแบน", "Woven leather"], base: "web", w: 22, col: "#a8643f", pat: "basket", leather: true, find: "สายหนัง" },
  chainlea: { name: ["สายรูร้อยโซ่", "Leather-laced chain"], base: "chain", w: 11, col: "#8a4b2d", links: "round", fit: ["core"], metal: true, find: "โซ่" },
  chround: { name: ["โซ่กลม", "Round chain"], base: "chain", w: 9, col: "#b9bec6", links: "round", metal: true, find: "โซ่" },
  chflat: { name: ["โซ่แบนเกอร์เมต", "Curb chain"], base: "chain", w: 11, col: "#cfa64b", links: "flat", metal: true, find: "โซ่แบน" },
  chlong: { name: ["โซ่ยาวแบบคลิป", "Paper-clip chain"], base: "chain", w: 10, col: "#cfa64b", links: "long", metal: true, find: "โซ่" },
  chbox: { name: ["โซ่กล่อง", "Box chain"], base: "chain", w: 7, col: "#b9bec6", links: "box", metal: true, find: "โซ่" },
  acrylic: { name: ["โซ่อะคริลิกใหญ่", "Chunky acrylic chain"], base: "chain", w: 24, col: "#c08457", links: "big", find: "โซ่" },
  pearl: { name: ["สายลูกปัดมุก", "Pearl strand"], base: "chain", w: 10, col: "#fdf8ef", links: "bead", find: "มุก" },
  rope: { name: ["เชือกกลมไนลอน", "Round nylon cord"], base: "cord", w: 8, col: "#374151", pat: "twill", find: "เชือก" },
  twist: { name: ["เชือกฝ้ายเกลียว", "Twisted cotton rope"], base: "cord", w: 12, col: "#eadfc8", pat: "twist", find: "เชือก" },
  para: { name: ["พาราคอร์ดถักแบน", "Flat braided paracord"], base: "web", w: 22, col: "#4d7c0f", pat: "cobra", find: "เชือกร่ม" },
  sili: { name: ["สายซิลิโคนใส", "Clear silicone"], base: "web", w: 20, col: "#bfdbfe", clear: true, find: "ซิลิโคน" },
  scarf: { name: ["สายผ้าพันโซ่", "Scarf-wrapped chain"], base: "chain", w: 12, col: "#f3c6d3", links: "round", fit: ["wrap"], metal: true, find: "โซ่" },
  full: { name: ["สายปรับได้ครบชุด", "Adjustable, complete"], base: "web", w: 25, col: "#374151", pat: "weave", fit: ["slider", "hooks"], find: "สายเทปไนล่อน" },
  pad: { name: ["สายรองไหล่หนา", "Padded shoulder strap"], base: "web", w: 30, col: "#374151", pat: "weave", fit: ["pad", "hooks"], find: "สายเทปไนล่อน" },
  half: { name: ["สายครึ่งโซ่ครึ่งหนัง", "Half chain, half leather"], base: "chain", w: 12, col: "#8a4b2d", links: "round", fit: ["half"], metal: true, find: "โซ่" },
};
export type StrapUse = "strap" | "hand";
/** สายสำเร็จรูปที่ใช้กับสายสะพาย/หูหิ้วของใบนี้ (null = เย็บเองหรือแบบพื้นฐาน) */
export function strapLook(hw: HwLike, use: StrapUse): Strap | null {
  const p = STRAPS[hw.sp]; if (use === "hand") return hw.mk === "bought" ? p ?? STRAPS.ny : null;
  return p && p.base === hw.strap ? p : hw.strap === "chain" ? STRAPS.chround : null;
}
/** ลวดโซ่ทองหรือเงิน: โซ่ร้อยหนัง/พันผ้า สีของสายเป็นสีหนังหรือผ้า ตัวโซ่จึงใช้สีโลหะของซิป */
export const LINK_KEEP = new Set(["core", "wrap", "half"]);
/** sling = ทรงที่มีสายสะพายเดี่ยว · hands = ทรงที่หูเป็นชิ้นตัด */
export function applyStrap(S: Has, k: string, use: { sling: boolean; hands: boolean }) { const p = STRAPS[k]; if (!p) return; S.hw.sp = k; if (use.sling) { S.hw.strap = p.base; S.hz.strapW = p.w; } if (use.hands && !use.sling) S.hw.mk = "bought"; S.col.strap = p.col; dropReal(S); }

/* ───────── วิธีทำสาย ───────── */
/** wide = กว้างตอนตัดเทียบกับกว้างสำเร็จ (เท่า) + plus (ซม.) · pcs แผ่นต่อเส้น · allow ค่าเผื่อรอบชิ้น · fold แนวพับบนชิ้น · thick ความหนาครึ่งหนึ่งในภาพ (ซม.) · seam ชนิดภาพเย็บ · ops ท่า · add ของที่ต้องใช้เพิ่มตามความยาว */
export type Make = { name: L2; wide: number; plus?: number; pcs: number; allow: number; thick: number; round?: true; fold: "none" | "half" | "centre" | "four"; seam: "fold" | "turn" | "paint" | "lap" | "bind"; ops: string[]; how: L2[]; why: L2; add?: { name: L2; k: number }[] };
export const MAKES: Record<string, Make> = {
  lam: { name: ["ประกบ 2 ชิ้น ทาสีขอบ", "Two layers, painted edge"], wide: 1, pcs: 2, allow: 0, thick: 0.17, fold: "none", seam: "paint", ops: ["glue", "lay", "press", "sew", "trim", "paint"], why: ["เรียบคม เห็นหนังทั้งสองด้าน", "Crisp, with leather on both faces"], add: [{ name: ["สีทาขอบสาย", "Strap edge paint"], k: 2 }],
    how: [["ตัด 2 ชิ้นเท่ากัน ไม่เผื่อเย็บ", "Cut 2 equal pieces, no allowance"], ["ทากาวประกบ รีดให้แน่น", "Glue together and press firmly"], ["เดินเส้นห่างริม 2–3 มม.", "Stitch 2–3 mm from the edge"], ["ขัดริมให้เรียบ ทาสี ขัด แล้วทาซ้ำ 2–3 รอบ", "Sand, paint, sand, repeat 2–3 times"]] },
  lamcore: { name: ["ประกบใส่ไส้เสริม ทาสีขอบ", "Reinforced core, painted edge"], wide: 1, pcs: 2, allow: 0, thick: 0.26, fold: "none", seam: "paint", ops: ["glue", "foam", "lay", "press", "sew", "trim", "paint"], why: ["สายหนาอยู่ทรง ไม่ยืด", "Holds its shape and does not stretch"], add: [{ name: ["ไส้เสริมสาย", "Strap stiffener"], k: 1 }, { name: ["สีทาขอบสาย", "Strap edge paint"], k: 2 }],
    how: [["ตัดหนัง 2 ชิ้น ไส้ 1 ชิ้น", "Cut 2 leather pieces and 1 core"], ["ทากาว วางไส้ตรงกลาง ประกบ", "Glue, centre the core, close"], ["เดินเส้นสองริม", "Stitch both edges"], ["ขัดแล้วทาสีขอบ", "Sand and paint the edges"]] },
  turn: { name: ["เย็บพลิก", "Sewn and turned"], wide: 2, pcs: 1, allow: 1, thick: 0.15, fold: "half", seam: "turn", ops: ["half", "clip", "sew", "hook", "iron"], why: ["ไม่เห็นริมดิบ นุ่มมือ", "No raw edge, soft in the hand"],
    how: [["ตัดกว้าง 2 เท่าของสาย เผื่อเย็บข้างละ 1 ซม.", "Cut twice the strap width plus 1 cm each side"], ["พับครึ่ง หันหน้าผ้าเข้าหากัน เย็บริมยาว", "Fold right sides together and sew the long edge"], ["พลิกกลับด้วยเหล็กเกี่ยวหรือหลอด", "Turn with a hook or tube"], ["รีดให้ตะเข็บอยู่ด้านหลัง เดินเส้นทับ", "Press with the seam at the back, topstitch"]] },
  turnfoam: { name: ["เย็บพลิกใส่ฟองน้ำ", "Turned, foam filled"], wide: 2, pcs: 1, allow: 1, thick: 0.45, fold: "half", seam: "turn", ops: ["half", "clip", "sew", "hook", "stuff"], why: ["นุ่ม ไม่กดไหล่", "Soft on the shoulder"], add: [{ name: ["ฟองน้ำใส่สาย", "Strap foam"], k: 1 }],
    how: [["เย็บเป็นท่อเหมือนเย็บพลิก", "Sew a tube as for the turned strap"], ["พลิกกลับ", "Turn right side out"], ["สอดฟองน้ำด้วยตัวนำ", "Feed the foam through with a leader"], ["เย็บปิดปลาย", "Close the ends"]] },
  centre: { name: ["พับริมเข้ากลาง เย็บทับ", "Edges to centre, stitched"], wide: 2, pcs: 1, allow: 0, thick: 0.15, fold: "centre", seam: "fold", ops: ["glue", "fold", "press", "edge"], why: ["เร็ว ริมเรียบ ใช้ผ้าชิ้นเดียว", "Quick, tidy edges, one piece"],
    how: [["ตัดกว้าง 2 เท่าของสาย", "Cut twice the strap width"], ["ทากาว พับสองริมเข้ากลาง", "Glue and fold both edges to the centre"], ["เดินเส้นสองริม", "Stitch both edges"]] },
  four: { name: ["พับสี่ทบ", "Four-fold"], wide: 4, pcs: 1, allow: 0, thick: 0.2, fold: "four", seam: "fold", ops: ["glue", "fold", "half", "edge"], why: ["ผ้าสี่ชั้นเต็มกว้าง รับน้ำหนักดีสุดของสายผ้า", "Four full layers, the strongest cloth strap"],
    how: [["ตัดกว้าง 4 เท่าของสาย", "Cut four times the strap width"], ["พับริมเข้ากลาง แล้วพับครึ่งอีกครั้ง", "Fold edges to the centre, then in half again"], ["เดินเส้นสองริม", "Stitch both edges"]] },
  roll: { name: ["ม้วนหุ้มไส้กลม", "Rolled over a core"], wide: Math.PI, plus: 1.6, pcs: 1, allow: 0, thick: 0.5, round: true, fold: "half", seam: "paint", ops: ["glue", "roll", "press", "sew", "trim", "paint"], why: ["จับกลมเต็มมือ แบบหูกระเป๋าหนัง", "A full round grip, classic leather handle"], add: [{ name: ["ไส้เชือกหรือท่อยางกลม", "Round cord or rubber core"], k: 1 }, { name: ["สีทาขอบสาย", "Strap edge paint"], k: 1 }],
    how: [["ตัดหนังพอดีรอบไส้ บวกปีกเย็บข้างละ 0.8 ซม.", "Cut to wrap the core plus a 0.8 cm flange each side"], ["ทากาว หุ้มไส้เชือกหรือท่อยาง", "Glue and wrap the cord or rubber core"], ["เย็บชิดไส้ แล้วตัดปีกและทาสี", "Stitch close to the core, trim the flange, paint"]] },
  webtop: { name: ["เทปทอปะหนังทับ", "Webbing with leather on top"], wide: 0.6, pcs: 1, allow: 0, thick: 0.17, fold: "none", seam: "lap", ops: ["burn", "glue", "lay", "sew"], why: ["แข็งแรงแบบเทป หน้าตาแบบหนัง", "Webbing strength with a leather face"], add: [{ name: ["เทปทอรองสาย", "Webbing base"], k: 1 }],
    how: [["ตัดเทปตามยาว ลนปลาย", "Cut webbing to length and heat-seal the ends"], ["ตัดแถบหนังแคบกว่าเทป ทากาววางกลาง", "Cut a narrower leather strip and glue it to the centre"], ["เดินเส้นสองริมแถบหนัง", "Stitch both edges of the leather"]] },
  bind: { name: ["กุ๊นริมสองข้าง", "Bound edges"], wide: 1, pcs: 1, allow: 0, thick: 0.15, fold: "none", seam: "bind", ops: ["bind"], why: ["ริมสีตัด กันลุ่ย ไม่ต้องพับ", "Contrast edge that stops fraying, no folding"], add: [{ name: ["เทปกุ๊นริมสาย", "Strap binding tape"], k: 2 }],
    how: [["ตัดสายเท่าขนาดจริง", "Cut the strap to finished size"], ["ห่อเทปกุ๊นทีละข้าง", "Wrap the tape over one edge at a time"], ["เดินเส้นตามริมกุ๊น", "Stitch along the binding"]] },
  raw: { name: ["ชั้นเดียวตัดริมดิบ", "Single layer, raw edge"], wide: 1, pcs: 1, allow: 0, thick: 0.15, fold: "none", seam: "paint", ops: ["trim", "rub"], why: ["งานหนังดิบ ทำเร็วสุด", "The quickest leather strap"],
    how: [["ใช้หนังหนา 3 มม. ขึ้นไป ตัดเท่าขนาดจริง", "Use leather 3 mm or thicker, cut to size"], ["ลบเหลี่ยมริม ขัดด้วยน้ำยา", "Bevel the edges and burnish"], ["ไม่ต้องเย็บ เจาะรูใส่หมุดได้เลย", "No sewing; punch and rivet"]] },
  bought: { name: ["สายสำเร็จรูป", "Ready-made strap"], wide: 1, pcs: 1, allow: 0, thick: 0.1, fold: "none", seam: "lap", ops: ["burn", "thread", "cross"], why: ["ซื้อเป็นม้วน ไม่มีชิ้นต้องตัดผ้า", "Bought by the roll, nothing to cut from cloth"],
    how: [["ไม่มีชิ้นต้องตัด", "Nothing to cut"], ["ตัดตามยาว ลนหรือพับปลาย", "Cut to length, heat-seal or fold the ends"], ["ร้อยห่วงกับตัวปรับ เย็บกากบาท", "Thread the rings and slider, box-stitch"]] },
};
/** เลือกวิธีทำสาย · sling = ทรงที่มีสายสะพายเดี่ยว ("" = แบบเดิม) */
export function applyMake(S: Has, k: string, sling: boolean) {
  S.hw.mk = k; if (sling) { if (k === "bought") S.hw.strap = STRAPS[S.hw.sp]?.base ?? "web"; else { S.hw.strap = "fab"; if (S.hz.strapW < 10) S.hz.strapW = 20; } }
  dropReal(S);
}
/** ของจริงที่ผูกไว้แต่ไม่ใช่ชนิดที่เลือกแล้ว = เอาออก (กันโซ่ค้างในใบที่เปลี่ยนเป็นสายเย็บเอง ต้นทุนจะผิด) · เป้เก็บสายเทปไว้ได้เพราะใช้เป็นสายปรับ */
export function dropReal(S: Has) {
  const mat = S.mat; if (!mat) return; const fits = (slot: "zip" | "pull" | "strap") => { const n = mat[slot]?.name ?? "", w = realWant(S, slot); return w.loose ? !/หัวซิป|หางซิป/.test(n) : w.must.every((k) => n.includes(k)) && !w.not.some((k) => n.includes(k)); };
  if (mat.zip && !fits("zip")) delete mat.zip; if (mat.pull && !fits("pull")) delete mat.pull;
  if (mat.strap) { const bag = S.shape === "backpack", sewn = S.hw.strap === "fab" || (S.hw.strap === "none" && S.hw.mk !== "bought") || (bag && S.hw.mk !== "bought"); if (sewn ? !(bag && mat.strap.name.includes("สายเทป")) : !fits("strap")) delete mat.strap; }
}
/** หูและสายที่ซื้อสำเร็จ = ไม่มีชิ้นต้องตัด */
export const isBought = (hw: HwLike, id: string) => hw.mk === "bought" && (id === "HD" || id === "SP");
/** แนวพับบนชิ้นที่ตัด (สัดส่วนของความกว้าง) */
export const foldsOf = (mk: string): number[] => { const f = MAKES[mk]?.fold ?? "half"; return f === "none" ? [] : f === "half" ? [0.5] : f === "centre" ? [0.25, 0.75] : [0.25, 0.5, 0.75]; };
/** กว้างตอนตัด (ซม.) ของสายกว้างสำเร็จ w · แบบเดิม = 2 เท่า */
export const makeWide = (mk: string, w: number) => { const k = MAKES[mk]; return k ? k.wide * w + (k.plus ?? 0) : 2 * w; };

/* ───────── วิธีเย็บและพลิก ───────── */
export type Stitch = { name: L2; type: "turn" | "top" | "lap" | "hem" | "bind" | "paint"; /** ค่าเผื่อที่แนะนำ (ซม.) */ allow: number; two?: true; ops: string[]; how: L2[]; tool: L2; why: L2; add?: L2 };
const M1: L2 = ["จักรเข็มเดี่ยว", "Single-needle lockstitch"];
export const STITCHES: Record<string, Stitch> = {
  turn: { name: ["เย็บแล้วพลิก", "Sewn and turned"], type: "turn", allow: 1, ops: ["lay", "clip", "sew", "notch", "turn"], tool: M1, why: ["ริมผ้าซ่อนอยู่ข้างใน", "Hides the raw edge"], how: [["หันหน้าผ้าเข้าหากัน เย็บ", "Right sides together, sew"], ["บากมุมโค้ง ตัดริมให้บาง", "Clip curves, thin the edge"], ["พลิกกลับ ใช้ไม้ดันมุม แล้วรีด", "Turn, push the corners out, press"]] },
  topst: { name: ["พลิกแล้วเดินเส้นทับ", "Turned and topstitched"], type: "top", allow: 1, ops: ["lay", "sew", "open"], tool: M1, why: ["ริมไม่ม้วน รับแรงได้ดีขึ้น", "The edge stays flat and stronger"], how: [["เย็บแล้วพลิกเหมือนปกติ", "Sew and turn as usual"], ["แบะริมไปข้างเดียว", "Push the allowance to one side"], ["เดินเส้นทับห่างรอยต่อ 2 มม.", "Topstitch 2 mm from the join"]] },
  gap: { name: ["พลิกผ่านช่องซับ", "Turned through the lining"], type: "turn", allow: 1, ops: ["lay", "clip", "sew", "turn"], tool: M1, why: ["ข้างในไม่เห็นริมดิบเลย", "No raw edge inside at all"], how: [["เย็บตัวนอกกับซับที่ปาก", "Sew outside to lining at the mouth"], ["เว้นก้นซับ 12 ซม.", "Leave a 12 cm gap in the lining"], ["ดึงทั้งใบออกทางช่องนั้น", "Pull the whole bag through"], ["เย็บปิดช่อง", "Close the gap"]] },
  spread: { name: ["ตะเข็บแบะ เดินคู่", "Open seam, twin stitch"], type: "top", allow: 1, two: true, ops: ["lay", "sew", "spread"], tool: M1, why: ["รอยต่อแบน ไม่นูน เหมาะกับหนัง", "A flat join, good for leather"], how: [["เย็บต่อกัน", "Sew the join"], ["แบะริมออกสองข้าง ทากาวกดเรียบ", "Open the allowance both ways, glue flat"], ["เดินเส้นสองข้างรอยต่อ", "Stitch each side of the join"]] },
  fell: { name: ["ตะเข็บล้ม", "Flat-felled seam"], type: "top", allow: 1.5, two: true, ops: ["lay", "sew", "trim", "open"], tool: ["จักรเข็มคู่", "Twin-needle machine"], why: ["แข็งแรงมาก ริมถูกหุ้มมิดทั้งสองด้าน", "Very strong, enclosed on both faces"], how: [["เย็บให้ริมข้างหนึ่งยาวกว่า", "Sew with one edge longer"], ["พับริมยาวหุ้มริมสั้น", "Wrap the long edge over the short one"], ["เดินเส้นทับสองแถว", "Stitch down in two rows"]] },
  lap: { name: ["วางทาบ เย็บทับ", "Lapped"], type: "lap", allow: 1, two: true, ops: ["glue", "lay", "sew"], tool: M1, why: ["ง่าย บาง เหมาะกับหนังและ PU", "Simple and thin, good for leather and PU"], how: [["ขีดแนวทาบ 1 ซม.", "Mark a 1 cm overlap"], ["ทากาวหรือเทปสองหน้า", "Glue or double-sided tape"], ["เดินเส้นชิดริม", "Stitch close to the edge"]] },
  butt: { name: ["ชนกันเย็บซิกแซก", "Butted, zigzag"], type: "lap", allow: 0, two: true, ops: ["lay", "zig"], tool: ["จักรซิกแซก", "Zigzag machine"], why: ["ไม่มีความหนาซ้อน ใช้ต่อฟองน้ำหรือหนังหนา", "No doubled thickness; for foam or thick leather"], how: [["ตัดริมเรียบสองชิ้น", "Cut both edges clean"], ["วางชนกัน รองเทปด้านหลัง", "Butt together over backing tape"], ["เย็บซิกแซกคร่อมรอย", "Zigzag across the join"]] },
  hem1: { name: ["พับริมชั้นเดียว", "Single fold"], type: "hem", allow: 1, ops: ["skive", "glue", "fold", "press", "edge"], tool: M1, why: ["บาง เหมาะกับหนังและผ้าไม่ลุ่ย", "Thin; for leather and non-fraying cloth"], how: [["ปาดริมให้บาง", "Skive the edge"], ["ทากาว พับเข้า 1 ซม.", "Glue and fold in 1 cm"], ["เดินเส้น", "Stitch"]] },
  hem2: { name: ["พับริมสองชั้น", "Double fold"], type: "hem", allow: 1.5, ops: ["fold", "fold", "iron", "edge"], tool: M1, why: ["ริมดิบถูกเก็บมิด ผ้าไม่ลุ่ย", "Raw edge fully enclosed"], how: [["พับเข้า 0.5 ซม.", "Fold in 0.5 cm"], ["พับซ้ำอีก 1 ซม.", "Fold again 1 cm"], ["เดินเส้นชิดริมใน", "Stitch near the inner edge"]] },
  bind: { name: ["กุ๊นขอบ", "Bound edge"], type: "bind", allow: 0.6, ops: ["lay", "sew", "bind"], tool: ["จักรกุ๊น", "Binding machine"], why: ["ปิดริมดิบทุกชั้นในครั้งเดียว", "Covers every raw layer at once"], add: ["เทปกุ๊น", "Binding tape"], how: [["วางเทปครอบริม", "Wrap the tape over the edge"], ["เข้าจักรกุ๊น", "Run through the binder"], ["พับมุมทีละด้าน", "Fold the corners one side at a time"]] },
  pipe: { name: ["ใส่ไส้ไก่ในตะเข็บ", "Piped seam"], type: "turn", allow: 1, two: true, ops: ["pipe", "lay", "sew", "notch", "turn"], tool: [`${M1[0]} ตีนผีไส้ไก่`, `${M1[1]}, piping foot`], why: ["ขอบนูนคม อยู่ทรง", "A crisp raised edge that holds the shape"], add: ["เส้นไส้ไก่", "Piping cord"], how: [["หุ้มเชือกด้วยผ้าเฉลียง", "Cover the cord in bias cloth"], ["เย็บเส้นไส้ไก่กับชิ้นแรก", "Sew the piping to the first piece"], ["ประกบชิ้นสอง เย็บชิดไส้", "Lay on the second piece, sew close to the cord"], ["พลิกกลับ", "Turn"]] },
  paint: { name: ["ทาสีขอบ", "Painted edge"], type: "paint", allow: 0.3, ops: ["glue", "lay", "press", "sew", "trim", "paint"], tool: M1, why: ["ขอบหนังเรียบคม โชว์ด้านนอก", "Sharp leather edge shown outside"], add: ["สีทาขอบ", "Edge paint"], how: [["ประกบและเดินเส้นก่อน", "Glue together and stitch first"], ["ตัดริมให้เสมอ ขัด", "Trim level and sand"], ["ทาสี 2–3 รอบ ขัดระหว่างรอบ", "Paint 2–3 coats, sanding between"]] },
  hand: { name: ["เย็บมือสองเข็ม", "Saddle stitch by hand"], type: "paint", allow: 0.4, ops: ["glue", "lay", "press", "hand"], tool: ["ส้อมเจาะและเข็มสองเล่ม", "Pricking iron and two needles"], why: ["ด้ายขาดเส้นเดียวไม่หลุดทั้งแถว", "One broken stitch does not run"], how: [["ตอกรูด้วยส้อมเจาะ", "Punch holes with a pricking iron"], ["เดินเข็มสองเล่มสวนกันทุกรู", "Pass two needles through every hole"], ["ลนปลายด้าย", "Melt the thread ends"]] },
  xbox: { name: ["กากบาทรับแรง", "Box and cross"], type: "lap", allow: 0, two: true, ops: ["mark", "lay", "cross"], tool: M1, why: ["จุดรับน้ำหนัก เช่น โคนหูและสาย", "For load points such as handle and strap ends"], how: [["วางทาบ 3–4 ซม.", "Overlap 3–4 cm"], ["เย็บรอบกรอบ", "Stitch the box"], ["เย็บทแยงสองเส้น รองผ้าด้านหลัง", "Two diagonals, with backing cloth"]] },
};
const JOIN = ["turn", "topst", "gap", "spread", "fell", "lap", "butt", "bind", "pipe"];
/** วิธีที่ใช้กับตะเข็บนี้ได้จริง · type = วิธีเดิมของตะเข็บ · n = จำนวนชั้น · ขอบโชว์นอก (กุ๊น พับ ทาสี) เปลี่ยนที่ "วิธีเก็บขอบ" ของทั้งใบ */
export function stitchesFor(key: string, type: string, n: number): string[] {
  if (key === "handle" || type === "set" || type === "win" || /^ad/.test(key)) return [];
  if (key === "attach") return ["xbox", "lap", "hand"]; if (type === "hem") return ["hem1", "hem2"]; if (type === "lap") return ["lap", "hand", "xbox"];
  if (type === "paint") return ["paint", "hand"]; if (type === "fold") return ["hand"]; if (type === "bind") return ["bind"];
  const a = key === "zip" ? ["topst", "turn", "lap"] : key === "lining" ? ["turn", "gap", "topst", "bind"] : key === "ends" || key === "pocket" || /^pk/.test(key) ? JOIN.filter((k) => k !== "gap") : JOIN;
  return a.filter((k) => n <= 2 || !STITCHES[k].two || key === "zip");
}
/** ทำไมวิธีนี้ใช้กับตะเข็บนี้ไม่ได้ */
export function stitchWhy(k: string, key: string, type: string, n: number): L2 {
  if (key === "handle") return ["เลือกที่ วิธีทำสาย", "Choose it under How to make the strap"];
  if (type === "set" || type === "win" || /^ad/.test(key)) return ["จุดนี้เป็นช่องเจาะหรืออะไหล่ มีวิธีเดียว", "A slot or hardware point; only one way"];
  if (n > 2 && STITCHES[k].two) return ["จุดนี้ซ้อนเกิน 2 ชั้น", "More than two layers meet here"];
  if (["paint", "hand", "bind"].includes(k) && ["turn", "top", "bind", "fold", "paint"].includes(type)) return ["ขอบโชว์ด้านนอก เปลี่ยนที่ วิธีเก็บขอบ ของทั้งใบ", "Shows outside; change the edge finish of the whole bag"];
  if (k === "xbox") return ["ใช้ตรงโคนหู สาย และช่องที่เย็บทาบ", "For handle ends, straps and lapped parts"];
  if (k.startsWith("hem")) return ["ใช้กับปากที่พับริม", "For folded mouths"];
  return ["ตะเข็บนี้ประกอบด้วยวิธีนี้ไม่ได้", "This seam cannot be made this way"];
}

/* ───────── จับคู่ของจริงในระบบ (จากชื่อวัตถุดิบ) ───────── */
const TINT: [string, string][] = [["ดำ", "#17171a"], ["ขาว", "#f8f8f6"], ["ครีม", "#efe4cc"], ["เบจ", "#d9c5a3"], ["เนื้อ", "#e3bf9c"], ["กากี", "#a08f5e"], ["แทน", "#b98550"], ["น้ำตาล", "#6d4327"], ["กาแฟ", "#4a2f20"], ["เลือดหมู", "#6b1620"], ["แดง", "#c3202c"], ["ชมพู", "#f08fae"], ["กะปิ", "#a8596a"], ["บานเย็น", "#d0187a"], ["ส้ม", "#ea7323"], ["เหลือง", "#f2c531"], ["มะนาว", "#bcd92e"], ["มรกต", "#0f7a5c"], ["ขี้ม้า", "#5f6536"], ["เขียว", "#2e8b46"], ["ฟ้า", "#74b9e6"], ["กรม", "#1b2748"], ["น้ำเงิน", "#1f4fa8"], ["ม่วง", "#7b4aa8"], ["เทา", "#878b91"], ["ทอง", "#cfa64b"], ["นิเกิ้ล", "#b9bec6"], ["นิกเกิล", "#b9bec6"], ["เงิน", "#d9dce1"], ["รมดำ", "#4b4f58"], ["ทองแดง", "#b8734a"]];
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** สีที่บอกไว้ในชื่อ (คำหลัง "สี" ก่อน) */
export function tintOf(name: string): string | null {
  const s = name.replace(/ฟัน\s*(ทอง|นิ[กเ]\S*|เงิน|รมดำ)/g, " ").replace(/พร้อม.*$/, ""), i = s.indexOf("สี"), part = i >= 0 ? s.slice(i + 2, i + 24) : s; let best: [number, number, string] | null = null;
  for (const [w, h] of TINT) { const at = part.indexOf(w); if (at >= 0 && (!best || at < best[0] || (at === best[0] && w.length > best[1]))) best = [at, w.length, h]; }
  if (!best) return null; const light = /อ่อน|พาสเทล/.test(part), dark = /เข้ม|ตุ๋น/.test(part), c = rgb(best[2]).map((v) => Math.round(light ? v + (255 - v) * 0.4 : dark ? v * 0.65 : v)); return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
/** ห่างกันกี่ส่วน 0–1 */
export const tintGap = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.min(1, Math.sqrt(2 * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + 3 * (x[2] - y[2]) ** 2) / 765); };
export type RealWant = { /** คำค้นที่ส่งไปหาในระบบ */ q: string; /** ชื่อต้องมีคำนี้ */ must: string[]; not: string[]; size?: number; inch?: number; hex?: string; /** สีฟันที่ต้องการ */ teeth?: string[]; /** ในระบบไม่มีชนิดนี้โดยตรง */ loose?: true };
const ZIP_WORD: Record<ZipBase, string> = { metal: "ซิปฟันเหล็ก", plastic: "ซิปฟันกระดูก", coil: "ซิปไนล่อน", rev: "ซิปไนล่อน", water: "ซิปไนล่อน", zi: "ซิปไนล่อน" };
/** หาอะไรในระบบสำหรับสิ่งที่เลือกไว้ */
/** wide = กว้างของหูที่ใช้สายสำเร็จ (มม.) · ไม่ส่ง = กว้างของสายสะพาย */
export function realWant(S: Has, slot: "zip" | "pull" | "strap", wide = S.hz.strapW): RealWant {
  const { hw, hz, col } = S, z = (hw.zip in ZIP_WORD ? hw.zip : "coil") as ZipBase, t = toothOf(hw), teeth: Record<string, string[]> = { m_gold: ["ฟันทอง"], m_fine: ["ฟันทอง"], m_nickel: ["ฟันนิเกิ้ล", "ฟันนิกเกิล"], m_silver: ["ฟันเงิน", "ฟันนิเกิ้ล"], m_black: ["ฟันรมดำ"], m_copper: ["ฟันทองแดง"] };
  if (slot === "zip") return { q: `${ZIP_WORD[z]} ${hz.zipS}`, must: [ZIP_WORD[z]], not: ["หัวซิป", "ตัด"], size: hz.zipS, hex: col.zip, ...(t && teeth[hw.tooth] ? { teeth: teeth[hw.tooth] } : {}), ...(z === "rev" || z === "water" || z === "zi" ? { loose: true as const } : {}) };
  if (slot === "pull") return { q: `หัว${ZIP_WORD[z]} ${hz.zipS}`, must: [`หัว${ZIP_WORD[z]}`], not: [], size: hz.zipS, hex: hw.zf === "match" || hw.head === "paint" ? col.zip : { gold: "#cfa64b", silver: "#b9bec6", black: "#17171a", rose: "#b8734a" }[hw.zf] ?? "#b9bec6" };
  const p = strapLook(hw, hw.mk === "bought" ? "hand" : "strap") ?? (hw.strap === "cord" ? STRAPS.rope : STRAPS.ny), metal = !!p.metal && !p.fit; return { q: p.find, must: [p.find.split(" ")[0]], not: ["เข็มขัด", "ตัวล็อค", "ตัวล็อก", "ผ้าใบ", ...(p.find.startsWith("โซ่") ? ["พู่", "ไม่มีโซ่"] : [])], inch: p.base === "web" ? wide / 25.4 : undefined, hex: metal || !p.fit?.some((f) => LINK_KEEP.has(f)) ? col.strap : undefined };
}
export type RealItem = { id: string; code: string; name: string; image_key: string | null };
export type RealHit<T extends RealItem> = { item: T; score: number; tint: string | null; notes: L2[] };
/** เรียงของจริงที่ใกล้สุดขึ้นก่อน · notes = ตรง/ไม่ตรงตรงไหน */
export function rankReal<T extends RealItem>(list: T[], w: RealWant, max = 12): RealHit<T>[] {
  const out: RealHit<T>[] = [];
  for (const item of list) {
    const n = item.name; if (!w.must.every((k) => n.includes(k)) || w.not.some((k) => n.includes(k))) continue; let score = 50; const notes: L2[] = [], tint = tintOf(n);
    if (w.size) { const m = n.match(/#\s*(\d+)(?!\d)/), s = m ? Number(m[1]) : 0; if (s && s !== w.size) continue; if (s) { score += 20; notes.push([`เบอร์ ${s} ตรง`, `Size ${s} matches`]); } }
    if (w.inch) { const m = n.match(/([\d.]+)\s*นิ้ว/), v = m ? Number(m[1]) : 0; if (v) { const d = Math.abs(v - w.inch); score += d < 0.1 ? 20 : -Math.min(25, d * 30); notes.push(d < 0.1 ? [`กว้าง ${v} นิ้ว ตรง`, `${v} in, matches`] : [`กว้าง ${v} นิ้ว`, `${v} in`]); } }
    if (w.teeth) { if (w.teeth.some((k) => n.includes(k))) { score += 18; notes.push(["สีฟันตรง", "Teeth match"]); } else score -= 12; }
    if (w.hex && tint) { const g = tintGap(w.hex, tint); score += 30 - g * 110; if (g < 0.12) notes.push(["สีใกล้เคียง", "Close colour"]); }
    out.push({ item, score, tint, notes });
  }
  return out.sort((a, b) => b.score - a.score || a.item.code.localeCompare(b.item.code)).slice(0, max);
}

/* ───────── แบบของเราเอง (บันทึกไว้ใช้ทุกใบ) ───────── */
export type OwnKind = "zip" | "strap";
export type OwnData = { hw: Partial<HwLike>; w?: number; size?: number; col: string };
export const ownOf = (S: Has, kind: OwnKind): OwnData => (kind === "zip" ? { hw: { zip: S.hw.zip, tooth: S.hw.tooth, zf: S.hw.zf, head: S.hw.head, pull: S.hw.pull, end: S.hw.end }, size: S.hz.zipS, col: S.col.zip } : { hw: { strap: S.hw.strap, sp: S.hw.strap === "fab" || (S.hw.strap === "none" && S.hw.mk !== "bought") ? "" : S.hw.sp, mk: S.hw.mk }, w: S.hz.strapW, col: S.col.strap });
const HEX = /^#[0-9a-f]{6}$/i, own = (o: object, k: unknown): k is string => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k), BASES: Record<string, 1> = { cord: 1, web: 1, chain: 1, fab: 1, none: 1 }, FIN: Record<string, 1> = { silver: 1, gold: 1, rose: 1, black: 1, match: 1 };
/** ตรวจก่อนเก็บและก่อนใช้ (null = ใช้ไม่ได้) */
export function cleanOwn(kind: OwnKind, raw: unknown): OwnData | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, h = (o.hw && typeof o.hw === "object" ? o.hw : {}) as Record<string, unknown>, col = typeof o.col === "string" && HEX.test(o.col) ? o.col.toLowerCase() : null; if (!col) return null;
  if (kind === "zip") return own(SIZES, h.zip) ? { hw: { zip: h.zip, tooth: own(TEETH, h.tooth) ? h.tooth : "", zf: own(FIN, h.zf) ? h.zf : "silver", head: own(HEADS, h.head) ? h.head : "std", pull: own(PULLS, h.pull) ? h.pull : "bar", end: own(ENDS, h.end) ? h.end : "hide" }, size: near(h.zip as ZipBase, typeof o.size === "number" ? o.size : 5), col } : null;
  return own(BASES, h.strap) ? { hw: { strap: h.strap, sp: own(STRAPS, h.sp) ? h.sp : "", mk: own(MAKES, h.mk) ? h.mk : "" }, w: Math.min(50, Math.max(2, typeof o.w === "number" ? o.w : 20)), col } : null;
}
export function applyOwn(S: Has, kind: OwnKind, d: OwnData, use: { sling: boolean; hands: boolean; fab: boolean }) {
  if (kind === "zip") { Object.assign(S.hw, d.hw); if (d.size) S.hz.zipS = d.size; S.col.zip = d.col; dropReal(S); return; }
  const h = { ...d.hw }; if (h.strap === "none") h.strap = h.sp ? STRAPS[h.sp].base : h.mk && h.mk !== "bought" ? "fab" : "web";   // เก็บจากทรงที่ไม่มีสายสะพาย
  if (!use.sling) delete h.strap; else if (h.strap === "fab" && !use.fab) { h.strap = "web"; h.mk = ""; } if (!use.sling && !h.mk && h.sp) h.mk = "bought"; Object.assign(S.hw, h); if (d.w && use.sling) S.hz.strapW = d.w; S.col.strap = d.col; dropReal(S);
}
