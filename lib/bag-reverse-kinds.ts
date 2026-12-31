/**
 * 👜 ทรงกระเป๋าของงานแกะแพทเทิร์น — ข้อมูลล้วน (ค่าตั้งต้น ขอบเขต ชื่อ) ไม่มีสูตร
 *   เจ้าของเลือก 2026-12-30: แบบ A การ์ดรูป + 5 ทรง (สะพายข้าง · กระเป๋าสตางค์ · Tote · ซองซิป · เป้) + ข้อเสนอ 1–5
 *   flap = ใบแดงรอบแรก (สูตรอยู่ lib/bag-reverse) · ทรงอื่นสูตรอยู่ lib/bag-reverse-shapes
 *   ขนาดตั้งต้น = ค่ากลางของรุ่นจริงใน ERP ยกเว้น Tote หนา 8 ซม. (ตั้งเองให้เห็นทรง) · สัดส่วนอื่นเป็นค่าสมมติ ให้ช่างยืนยัน
 */
import type { EdgeKey, Fabric, GroupId, HwSizes, L2, PieceId, ReverseState, ShotKey, SizeKey } from "@/lib/bag-reverse";

export type ShapeKey = "flap" | "box" | "wallet" | "tote" | "pouch" | "backpack" | "bucket" | "barrel";
/** ค่าเฉพาะทรง (ซม.): r มุมล่าง · rt มุมบน · fl ปากกว้างกว่าก้น · zd ซิปลงมาข้าง · hl/hw/hg หูยาว/กว้าง/ห่าง · sl/sw สายบ่ายาว/กว้าง */
export type XKey = "r" | "rt" | "fl" | "zd" | "hl" | "hw" | "hg" | "sl" | "sw";
export type Finish = "bind" | "turn" | "fold" | "paint";
export type PocketKind = "zip" | "patch" | "card" | "flap" | "mesh" | "elastic" | "pen" | "pad";
/** ช่องที่เพิ่มเอง: k = เลขช่อง · on = ชิ้นที่ติด · x,y = จุดกลางเป็นส่วนของกว้าง/สูงของชิ้นนั้น (x −0.5…0.5 · y 0 ล่าง…1 บน) · w,h = ซม. · n = จำนวนชั้น (ช่องบัตร) */
export type Pocket = { k: number; kind: PocketKind; on: PieceId; x: number; y: number; w: number; h: number; n: number };
export const MAX_POCKETS = 8;
export const POCKET_LIM = { w: [3, 40], h: [2, 40], n: [1, 6] } as const;
export const POCKET_NAME: Record<PocketKind, L2> = { zip: ["ช่องซิป", "Zip pocket"], patch: ["ช่องแปะ", "Patch pocket"], card: ["ช่องบัตร", "Card slots"], flap: ["ช่องมีฝา", "Flap pocket"], mesh: ["ช่องตาข่าย", "Mesh pocket"], elastic: ["ช่องยางยืด", "Elastic pocket"], pen: ["ช่องแบ่งซอย", "Divided pocket"], pad: ["ช่องบุนวม", "Padded sleeve"] };
/** ช่องที่มีจำนวนย่อย (ชั้นของช่องบัตร · ช่องซอยของช่องแบ่ง) */
export const COUNTED: PocketKind[] = ["card", "pen"];
/** แผ่นฝาของช่องมีฝา (ชิ้นคู่กับช่อง Qk) */
export const flapId = (k: number) => `W${k}` as PieceId;
export const pocketId = (k: number) => `Q${k}` as PieceId;
export const pocketEdge = (k: number) => `q${k}` as EdgeKey;

export const FINISH_NAME: Record<Finish, { name: L2; how: L2 }> = {
  bind: { name: ["กุ๊น", "Bound"], how: ["เทปหุ้มริมดิบ ไม่ต้องเผื่อ", "Tape covers the raw edge, no allowance"] },
  turn: { name: ["พลิก", "Turned"], how: ["เย็บแล้วพลิก ริมซ่อนข้างใน", "Sewn then turned, edge hidden inside"] },
  fold: { name: ["พับริม", "Folded"], how: ["พับริมเข้าหากัน แล้วเดินเส้นทับ", "Both edges folded in, then topstitched"] },
  paint: { name: ["ทาสีขอบ", "Painted"], how: ["ตัดเสมอ เย็บ ขัด แล้วทาสี เหมาะกับหนัง", "Cut flush, stitched, sanded, painted; for leather"] },
};
/** ค่าเผื่อแนะนำของแต่ละวิธีเก็บขอบ (ซม.) */
export const FINISH_ALLOW: Record<Finish, number> = { bind: 0, turn: 1, fold: 1, paint: 0.5 };
export const FINISH_KEYS: Finish[] = ["bind", "turn", "fold", "paint"];

export const X_NAME: Record<XKey, L2> = { r: ["มุมล่าง", "Bottom corner"], rt: ["มุมบน", "Top corner"], fl: ["ปากบานออก", "Mouth flare"], zd: ["ซิปลงข้าง", "Zip drop"], hl: ["หูยาว", "Handle length"], hw: ["หูกว้าง", "Handle width"], hg: ["หูห่าง", "Handle gap"], sl: ["สายบ่ายาว", "Strap length"], sw: ["สายบ่ากว้าง", "Strap width"] };
export const X_LIM: Record<XKey, [number, number, number]> = { r: [0.1, 12, 0.1], rt: [0.1, 14, 0.1], fl: [-10, 16, 0.5], zd: [1, 40, 0.1], hl: [8, 90, 1], hw: [1, 8, 0.1], hg: [4, 40, 0.5], sl: [30, 110, 1], sw: [2, 10, 0.1] };

type Lim = [number, number, number];
export type ShapeDef = {
  key: ShapeKey; name: L2; parts: L2; /** คำในชื่อรุ่นที่ใช้นับว่ามีกี่รุ่น */ word?: string; /** เส้นวาดรูปย่อ 44×44 */ icon: string;
  P: Record<SizeKey, number>; lim: Record<SizeKey, Lim>; sizes: SizeKey[]; size?: Partial<Record<SizeKey, L2>>;
  X: Partial<Record<XKey, number>>; groups: GroupId[]; fin: Finish; fab: Fabric; soft: number; fill: number;
  hw: Partial<ReverseState["hw"]>; hz: Partial<HwSizes>; pk: Pocket[]; hosts: PieceId[];
  opens?: { name: L2; from: number }; shots?: Partial<Record<ShotKey, { how: L2; view?: { ry: number; rx: number; open?: number; ex?: number } }>>;
};
const LIM = (o: Partial<Record<SizeKey, Lim>> = {}): Record<SizeKey, Lim> => ({ W: [8, 60, 0.1], H: [7, 60, 0.1], D: [1, 30, 0.1], F: [3, 16, 0.1], ...o });
const PLATES: PieceId[] = ["F", "B", "LF", "LB"];
const zipShots: ShapeDef["shots"] = {
  front: { how: ["วางไม้บรรทัดชิดขอบล่าง กล้องตรงกลางใบ", "Ruler along the bottom, camera level with the middle"] },
  back: { how: ["เห็นแนวเย็บและจุดติดสายชัด ๆ", "Show the stitching and strap points clearly"] },
  top: { how: ["ถ่ายตรงลงมา เห็นแนวซิป", "Shoot straight down to show the zip"] },
  inside: { how: ["เปิดซิปให้สุด เห็นข้างใน", "Open the zip fully to show the inside"], view: { ry: 0, rx: 0.9 } },
  lining: { how: ["ดึงซับออกมา เห็นตะเข็บข้างใน", "Pull the lining out to show the inner seams"], view: { ry: -0.4, rx: 0.3, ex: 0.45 } },
};
export const SHAPES: Record<ShapeKey, ShapeDef> = {
  flap: {
    key: "flap", name: ["ซองฝาปิด", "Flap pouch"], parts: ["หน้า หลัง ข้าง ฝา", "Front, back, gusset, flap"], icon: "M12 8h20v28H12zM12 8v12h20V8M20 20v3h4v-3",
    P: { W: 14, H: 18.5, D: 3, F: 5.7 }, lim: { W: [8, 40, 0.1], H: [10, 45, 0.1], D: [0, 20, 0.1], F: [3, 16, 0.1] }, sizes: ["W", "H", "D", "F"], X: {}, groups: ["lin", "flap", "gus", "pock", "loop"], fin: "bind", fab: "nylon", soft: 55, fill: 45,
    hw: { zip: "coil", clo: "velcro", lab: "pu", strap: "cord", pull: "cord" }, hz: { zipL: 105, labW: 46, labH: 55, cloW: 40, cloH: 15, stop: 10, ring: 21, strapW: 5, strapL: 900 }, pk: [], hosts: PLATES, opens: { name: ["เปิดฝา", "Open flap"], from: 0 },
  },
  box: {
    key: "box", word: "cross", name: ["สะพายข้าง", "Crossbody"], parts: ["หน้า หลัง ข้าง แถบซิปบน สาย", "Front, back, gusset, zip top, strap"], icon: "M10 18h24v18H10zM12 18C12 2 32 2 32 18M14 22h16",
    P: { W: 22, H: 17.5, D: 7.5, F: 5.7 }, lim: LIM(), sizes: ["W", "H", "D"], X: { r: 3, rt: 3, zd: 5.3 }, groups: ["lin"], fin: "turn", fab: "nylon", soft: 40, fill: 50,
    hw: { zip: "coil", clo: "none", lab: "pu", strap: "fab", pull: "tab" }, hz: { labW: 45, labH: 20, ring: 20, strapW: 25, strapL: 1200 }, pk: [], hosts: PLATES, shots: zipShots,
  },
  wallet: {
    key: "wallet", word: "wallet", name: ["กระเป๋าสตางค์", "Bifold wallet"], parts: ["ตัวนอก แผ่นใน ช่องบัตร", "Outer, inner, card slots"], icon: "M8 12h28v20H8zM22 12v20M25 17h8M25 21h8M25 25h8",
    P: { W: 11, H: 9, D: 1.5, F: 5.7 }, lim: LIM({ W: [7, 24, 0.1], H: [6, 24, 0.1] }), sizes: ["W", "H"], size: { W: ["กว้างตอนพับ", "Folded width"] }, X: { r: 0.7 }, groups: [], fin: "paint", fab: "pu", soft: 25, fill: 0,
    hw: { clo: "none", lab: "metal", strap: "none" }, hz: { labW: 25, labH: 8 }, pk: [{ k: 1, kind: "card", on: "IN", x: -0.25, y: 0.42, w: 9.6, h: 5.6, n: 3 }, { k: 2, kind: "card", on: "IN", x: 0.25, y: 0.42, w: 9.6, h: 5.6, n: 3 }], hosts: ["IN", "F"],
    opens: { name: ["กางออก", "Open up"], from: 0.62 },
    shots: {
      front: { how: ["พับไว้ วางไม้บรรทัดชิดขอบล่าง", "Folded, ruler along the bottom edge"], view: { ry: Math.PI / 2, rx: 0, open: 0 } }, side: { how: ["พับไว้ ถ่ายตรงจากสัน เห็นความหนา", "Folded, shoot at the spine to show thickness"], view: { ry: Math.PI, rx: 0, open: 0 } },
      back: { how: ["กางออก ถ่ายด้านนอกทั้งแผ่น", "Opened flat, whole outside"], view: { ry: Math.PI, rx: 0, open: 1 } }, bottom: { how: ["พับไว้ ถ่ายขอบล่าง เห็นจำนวนชั้น", "Folded, bottom edge, to count the layers"], view: { ry: 0, rx: -1.45, open: 0 } },
      top: { how: ["เปิดช่องธนบัตร ถ่ายจากด้านบน", "Note pocket open, from above"], view: { ry: 0, rx: 1.45, open: 0.5 } }, inside: { how: ["กางออก เห็นช่องบัตรทุกช่อง", "Opened flat to show every card slot"], view: { ry: 0, rx: 0, open: 1 } }, lining: { how: ["ดึงปากช่องออก เห็นผ้าข้างใน", "Pull a slot open to show the cloth inside"], view: { ry: -0.3, rx: 0.3, open: 1, ex: 0.45 } },
    },
  },
  tote: {
    key: "tote", word: "tote", name: ["Tote", "Tote"], parts: ["หน้า หลัง ข้าง หูหิ้ว", "Front, back, gusset, handles"], icon: "M7 16h30l-3 22H10zM15 16C15 3 29 3 29 16",
    P: { W: 32, H: 27, D: 8, F: 5.7 }, lim: LIM(), sizes: ["W", "H", "D"], size: { W: ["กว้างที่ก้น", "Width at bottom"] }, X: { r: 3, fl: 4, hl: 55, hw: 3, hg: 14 }, groups: ["lin", "hand", "gus"], fin: "turn", fab: "canvas", soft: 40, fill: 35,
    hw: { clo: "none", lab: "woven", strap: "none" }, hz: { labW: 45, labH: 20 }, pk: [], hosts: PLATES,
    shots: { front: zipShots.front!, back: { how: ["เห็นโคนหูและแนวเย็บชัด ๆ", "Show the handle bases and stitching clearly"] }, top: { how: ["ถ่ายตรงลงมา เห็นปากกระเป๋า", "Shoot straight down into the mouth"] }, inside: { how: ["อ้าปากออก เห็นข้างใน", "Hold the mouth open to show the inside"], view: { ry: 0, rx: 0.9 } }, lining: zipShots.lining! },
  },
  bucket: {
    key: "bucket", word: "bucket", name: ["ถัง", "Bucket"], parts: ["ตัวหน้า ตัวหลัง ก้นกลม หู", "Front and back wall, round base, handles"], icon: "M10 16c0-5 24-5 24 0c0 5-24 5-24 0zM10 16l2 18c0 5 20 5 20 0l2-18M14 13C15 3 29 3 30 13",
    P: { W: 18, H: 24, D: 18, F: 5.7 }, lim: LIM({ W: [6, 40, 0.1] }), sizes: ["W", "H"], size: { W: ["เส้นผ่านศูนย์กลางก้น", "Base diameter"] }, X: { fl: 1, hl: 45, hw: 2.5, hg: 11 }, groups: ["lin", "hand"], fin: "turn", fab: "pu", soft: 35, fill: 45,
    hw: { clo: "none", lab: "metal", strap: "none" }, hz: { labW: 40, labH: 14 }, pk: [], hosts: PLATES,
    shots: { front: zipShots.front!, bottom: { how: ["คว่ำใบ วัดเส้นผ่านศูนย์กลางก้น", "Turn it over and measure the base across"] }, top: { how: ["ถ่ายตรงลงมา เห็นปากกลม", "Shoot straight down into the round mouth"] }, inside: { how: ["อ้าปากออก เห็นก้นข้างใน", "Hold the mouth open to show the base"], view: { ry: 0, rx: 0.9 } }, lining: { how: ["ดึงซับออกมา เห็นตะเข็บข้างใน", "Pull the lining out to show the inner seams"], view: { ry: -0.4, rx: 0.3, ex: 0.45 } } },
  },
  barrel: {
    key: "barrel", word: "duffel", name: ["กระบอกนอน", "Barrel duffel"], parts: ["ตัวหน้า ตัวหลัง หัวท้ายกลม หู สาย", "Front and back body, round ends, handles, strap"], icon: "M9 15h23c6 0 6 19 0 19H9c-6 0-6-19 0-19zM9 15c6 0 6 19 0 19M13 15h16M16 21C16 5 28 5 28 21",
    P: { W: 45, H: 24, D: 24, F: 5.7 }, lim: LIM({ W: [12, 80, 0.1], H: [7, 45, 0.1] }), sizes: ["W", "H"], size: { W: ["ยาว หัวถึงท้าย", "Length, end to end"], H: ["เส้นผ่านศูนย์กลางหัวท้าย", "End diameter"] }, X: { hl: 50, hw: 3, hg: 16 }, groups: ["lin", "hand"], fin: "turn", fab: "nylon", soft: 35, fill: 55,
    hw: { zip: "coil", clo: "none", lab: "woven", strap: "web", pull: "tab" }, hz: { labW: 45, labH: 20, ring: 25, strapW: 38, strapL: 1200, zipS: 8 }, pk: [], hosts: PLATES,
    shots: { front: zipShots.front!, side: { how: ["ถ่ายหัวกลมตรง ๆ วัดเส้นผ่านศูนย์กลาง", "Shoot the round end straight on and measure across"] }, top: zipShots.top!, bottom: { how: ["คว่ำใบ เห็นตะเข็บก้น", "Turn it over to show the bottom seam"] }, inside: zipShots.inside!, lining: zipShots.lining! },
  },
  pouch: {
    key: "pouch", word: "pouch", name: ["ซองซิป", "Zip pouch"], parts: ["หน้า หลัง ซิปปาก", "Front, back, mouth zip"], icon: "M7 14h30v18H7zM7 18h30M33 18v6",
    P: { W: 19, H: 12, D: 4, F: 5.7 }, lim: LIM({ D: [0.5, 14, 0.1] }), sizes: ["W", "H", "D"], size: { D: ["หนาตอนใส่ของ", "Depth when filled"] }, X: { r: 1.5 }, groups: ["lin"], fin: "turn", fab: "nylon", soft: 45, fill: 45,
    hw: { zip: "coil", clo: "none", lab: "woven", strap: "none", pull: "tab" }, hz: { labW: 35, labH: 15 }, pk: [], hosts: PLATES, shots: zipShots,
  },
  backpack: {
    key: "backpack", word: "backpack", name: ["เป้", "Backpack"], parts: ["หน้า หลัง ข้าง แถบซิปบน สายบ่า", "Front, back, gusset, zip top, straps"], icon: "M11 14c0-9 22-9 22 0v24H11zM15 25h14v9H15zM18 7c0-5 8-5 8 0",
    P: { W: 30, H: 35, D: 14, F: 5.7 }, lim: LIM(), sizes: ["W", "H", "D"], X: { r: 4.2, rt: 7, zd: 13.3, sl: 70, sw: 5, hl: 14, hw: 1.5 }, groups: ["lin", "hand"], fin: "bind", fab: "nylon", soft: 35, fill: 50,
    hw: { zip: "coil", clo: "none", lab: "pu", strap: "none", pull: "tab" }, hz: { labW: 50, labH: 22 }, pk: [{ k: 1, kind: "patch", on: "F", x: 0, y: 0.3, w: 20.4, h: 14, n: 1 }], hosts: PLATES, shots: zipShots,
  },
};
export const SHAPE_KEYS: ShapeKey[] = ["box", "wallet", "tote", "bucket", "barrel", "pouch", "backpack", "flap"];
