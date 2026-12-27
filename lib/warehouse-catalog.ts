/**
 * คลัง 3D — คลังเฟอร์นิเจอร์/อุปกรณ์ของคลัง (รอบ 3 · 2026-12-10 · เจ้าของเลือก "คลังวัตถุแบบใหม่ รอบ 2 · แบบ AB")
 *
 * ของที่ไม่ต้องมีช่องเก็บสต็อก (โต๊ะ เก้าอี้ คอม ทีวี กล้อง แอร์ ต้นไม้ ...) เก็บเป็นรายการเดียวที่นี่
 *   แต่ละชิ้น = 1 แถว (ชื่อ ไทย/อังกฤษ · ขนาดเริ่ม · สี · รูปทรงที่วาด · ติดตั้งแบบไหน)
 *   วางแล้วเป็นวัตถุชนิดกลาง 5 แบบตามการติดตั้ง (obj · obj_table · obj_desk · obj_wall · obj_ceil) + ref = key ที่นี่
 *   → ระบบชน/ดูดผนัง/วางบนโต๊ะ/ลอยใต้เพดาน ใช้กติกาเดิมของชนิดนั้นทั้งหมด (ไม่ต้องเขียนกติกาใหม่ต่อชิ้น)
 * ข้อเสนอ 2 "ชิ้นเดียวปรับได้": lv = ปรับจำนวนชั้น/ลิ้นชัก/บาน ได้ในแผงแก้ (แทนปุ่ม 2 ชั้น/3 ชั้น/4 ชั้นซ้ำ ๆ) · ขนาด/สี แก้ได้ทุกชิ้น
 * ของที่มีช่องเก็บสต็อก (ตู้บานเปิด ล็อกเกอร์ ชั้นหนังสือ ...) ยังเป็นชนิดเดิมใน ITEM_DEF — ห้ามย้ายมาที่นี่ (รหัสช่อง/สต็อกผูกอยู่)
 * ของร้าน/ป๊อปอัป อยู่ SHOP_CATALOG (lib/shop-planner) ตัวเดียวกับแอปจัดร้าน — ห้ามทำซ้ำที่นี่
 */
import type { WhItemKind } from "@/lib/warehouse-layout";
import type { FlowLook } from "@/lib/warehouse-flow-station";

/** ติดตั้งแบบไหน → ชนิดวัตถุ: floor = ตั้งพื้น · table = ตั้งพื้นและเป็นพื้นโต๊ะ (ของชิ้นเล็กวางบนได้) · desk = วางบนโต๊ะ · wall = ติดผนัง · ceiling = ติดเพดาน */
export type WhMount = "floor" | "table" | "desk" | "wall" | "ceiling";
export const MOUNT_KIND: Record<WhMount, WhItemKind> = { floor: "obj", table: "obj_table", desk: "obj_desk", wall: "obj_wall", ceiling: "obj_ceil" };
export const OBJ_KINDS: WhItemKind[] = ["obj", "obj_table", "obj_desk", "obj_wall", "obj_ceil"];
export const isObjKind = (k: WhItemKind) => (OBJ_KINDS as string[]).includes(k);

/** รูปทรงที่ตัววาดรู้จัก (components/warehouse-3d/models-catalog.ts) */
export type WhShape =
  | "box" | "openshelf" | "palletrack" | "rollrack" | "cornershelf" | "drawerbox"
  | "cabinet" | "drawers" | "slidecab" | "safe" | "wallbox"
  | "table" | "ldesk" | "roundtable" | "standdesk" | "sewing" | "qctable" | "counter" | "cylinder" | "skiver" | "clicker" | "eyelet" | "gluetable" | "walkfoot" | "clothsew" | "postbed" | "overlock" | "gluer" | "patternsew" | "gluebench" | "handpress" | "carton" | "pile" | "rollpile" | "aircooler"
  | "chair" | "execchair" | "stool" | "bench" | "sofa"
  | "screen" | "dualscreen" | "laptop" | "tower" | "serverrack" | "disc" | "flatbox" | "tablet"
  | "printer" | "copier" | "tv" | "tvstand" | "board" | "projector" | "pullscreen"
  | "bulletcam" | "post" | "signpole" | "sign"
  | "trolley" | "handlift" | "forklift" | "ladder" | "cage" | "wrapper"
  | "phone" | "desklamp" | "pot" | "fridge" | "sink" | "toilet" | "basin" | "mirror"
  | "acwall" | "cassette" | "fanstand" | "fanceil" | "fanind" | "plant" | "bigpot" | "rug" | "curtain" | "partition" | "clock" | "frame" | "person";

export type WhCatItem = {
  key: string; cat: string; th: string; en: string;
  /** ขนาดเริ่ม (เมตร) */
  w: number; d: number; h: number;
  color: string; shape: WhShape; mount: WhMount;
  /** ความสูงติดตั้งจากพื้น (ติดผนัง) — ไม่ใส่ = 1.2 ม. · ติดเพดาน = ชิดเพดาน */
  elev?: number;
  /** ปรับจำนวนชั้น/ลิ้นชัก/บานได้: [ต่ำสุด, สูงสุด, เริ่ม] */
  lv?: [number, number, number];
  /** เครื่องที่มีเก้าอี้ได้: true = หยิบมาวางมีเก้าอี้ · false = เริ่มแบบยืนทำ · ไม่ใส่ = ไม่มีตัวเลือกเก้าอี้ */
  seat?: boolean;
  /** คำค้นเพิ่ม (ไทย/อังกฤษ) */
  kw?: string;
};
/** เก้าอี้ของเครื่อง: มีพนักพิง · กลม · พลาสติกเตี้ยแบบโรงงาน · ไม่มี (ยืนทำ) */
export type SeatKind = "back" | "round" | "plastic" | "none";
export const SEAT_KINDS: SeatKind[] = ["back", "round", "plastic", "none"];
export const CHAIR_COLOR = "#5B6B8C", PLASTIC_COLOR = "#D9482F";
/** จักรที่หัวเครื่องสีเริ่ม = เหล็กเทาเข้มแบบโรงงาน */
export const HEAD_COLOR = "#6B726B";
export const darkHead = (shape: WhShape) => shape === "sewing" || shape === "walkfoot" || shape === "cylinder" || shape === "postbed";
export const seatColor = (k: SeatKind | null | undefined) => (k === "plastic" ? PLASTIC_COLOR : CHAIR_COLOR);

/** ความสูงเพดานที่ใช้ดูดของติดเพดาน (เท่าโคมไฟ) */
export const CEIL_H = 2.8;

const I = (key: string, cat: string, th: string, en: string, w: number, d: number, h: number, color: string, shape: WhShape, mount: WhMount, x: Partial<WhCatItem> = {}): WhCatItem =>
  ({ key, cat, th, en, w, d, h, color, shape, mount, ...x });

export const WH_CATALOG: WhCatItem[] = [
  // 1 ชั้นวาง (ชั้นหนังสือ/ชั้นเลื่อน/ชั้นติดผนัง/ราวแขวน มีอยู่แล้วเป็นชนิดเดิม)
  I("shelf-steel", "shelf", "ชั้นเหล็กโล่ง", "Open steel shelving", 1.2, 0.45, 1.8, "#9CA3AF", "openshelf", "floor", { lv: [2, 8, 5], kw: "ชั้นเหล็ก steel rack" }),
  I("shelf-low", "shelf", "ชั้นเตี้ย", "Low shelf", 1, 0.4, 0.8, "#D6D3D1", "openshelf", "table", { lv: [1, 4, 2], kw: "2 ชั้น" }),
  I("shelf-half", "shelf", "ชั้นครึ่งตัว", "Half-height shelf", 0.9, 0.4, 1.1, "#D6D3D1", "openshelf", "table", { lv: [2, 5, 3] }),
  I("shelf-printer", "shelf", "ชั้นวางข้างโต๊ะ (วางพรินเตอร์)", "Side shelf (printer stand)", 0.6, 0.45, 0.7, "#A8A29E", "openshelf", "table", { lv: [1, 3, 2], kw: "printer stand" }),
  I("shelf-corner", "shelf", "ชั้นมุม", "Corner shelf", 0.6, 0.6, 1.6, "#D6D3D1", "cornershelf", "floor", { lv: [2, 6, 4] }),
  I("shelf-pallet", "shelf", "ชั้นพาเลทสูง", "Tall pallet racking", 2.7, 1.1, 4.5, "#2563EB", "palletrack", "floor", { lv: [2, 6, 3], kw: "selective rack" }),
  I("shelf-roll", "shelf", "ชั้นวางม้วนผ้า", "Fabric roll rack", 1.8, 0.9, 1.8, "#78716C", "rollrack", "floor", { lv: [2, 6, 4], kw: "ม้วนผ้า fabric" }),
  I("shelf-drawerbox", "shelf", "ชั้นกล่องลิ้นชักพลาสติก", "Plastic drawer unit", 0.4, 0.45, 1, "#E7E5E4", "drawerbox", "table", { lv: [2, 8, 5], kw: "ลิ้นชักพลาสติก" }),
  I("shelf-shoe", "shelf", "ชั้นรองเท้า", "Shoe rack", 0.8, 0.32, 0.9, "#A8A29E", "openshelf", "table", { lv: [2, 6, 4], kw: "รองเท้า shoe" }),
  // 2 ตู้ (บานเปิด/บานกระจก/ล็อกเกอร์ มีอยู่แล้ว)
  I("cab-filing", "cabinet", "ตู้เอกสารลิ้นชัก", "Filing cabinet", 0.47, 0.62, 1.3, "#D1D5DB", "drawers", "table", { lv: [2, 5, 4], kw: "filing ลิ้นชัก 2 3 4" }),
  I("cab-sliding", "cabinet", "ตู้บานเลื่อน", "Sliding-door cabinet", 1.2, 0.45, 0.9, "#D1D5DB", "slidecab", "table", { kw: "บานเลื่อน sliding" }),
  I("cab-safe", "cabinet", "ตู้เซฟ", "Safe", 0.5, 0.5, 0.7, "#44403C", "safe", "floor", { kw: "safe เซฟ" }),
  I("cab-medicine", "cabinet", "ตู้ยา", "Medicine cabinet", 0.45, 0.15, 0.55, "#FFFFFF", "wallbox", "wall", { elev: 1.3, kw: "first aid ปฐมพยาบาล" }),
  I("cab-tool", "cabinet", "ตู้เครื่องมือช่าง", "Tool cabinet", 0.7, 0.45, 1, "#DC2626", "drawers", "table", { lv: [3, 8, 6], kw: "tool" }),
  I("cab-chem", "cabinet", "ตู้สารเคมี", "Chemical cabinet", 0.9, 0.45, 1.65, "#EAB308", "cabinet", "floor", { kw: "chemical flammable" }),
  I("cab-key", "cabinet", "ตู้กุญแจ", "Key cabinet", 0.35, 0.08, 0.45, "#9CA3AF", "wallbox", "wall", { elev: 1.4, kw: "key" }),
  // 3 โต๊ะ (โต๊ะคอม/โต๊ะทำงาน มีอยู่แล้ว)
  I("desk-pack", "desk", "โต๊ะแพ็กของ", "Packing table", 1.8, 0.8, 0.85, "#D6D3D1", "table", "table", { kw: "pack แพ็ค" }),
  I("desk-manager", "desk", "โต๊ะผู้จัดการ", "Manager desk", 1.6, 0.8, 0.75, "#78350F", "counter", "table", { kw: "executive" }),
  I("desk-l", "desk", "โต๊ะตัว L", "L-shaped desk", 1.6, 1.4, 0.75, "#A8A29E", "ldesk", "table", { kw: "L desk" }),
  I("desk-meeting", "desk", "โต๊ะประชุม (เหลี่ยม)", "Meeting table (rectangular)", 2.4, 1.2, 0.75, "#A16207", "table", "table", { kw: "ประชุม meeting" }),
  I("desk-meeting-round", "desk", "โต๊ะประชุม (กลม)", "Meeting table (round)", 1.2, 1.2, 0.75, "#A16207", "roundtable", "table", { kw: "ประชุม กลม round" }),
  I("desk-fold", "desk", "โต๊ะพับ", "Folding table", 1.5, 0.6, 0.74, "#F5F5F4", "table", "table", { kw: "พับ folding" }),
  I("desk-stand", "desk", "โต๊ะยืน", "Standing desk", 1.2, 0.7, 1.05, "#57534E", "standdesk", "table", { kw: "standing" }),
  I("desk-cut", "desk", "โต๊ะตัดผ้า", "Fabric cutting table", 3, 1.5, 0.9, "#E7E5E4", "table", "table", { kw: "ตัดผ้า cutting" }),
  I("desk-qc", "desk", "โต๊ะ QC มีไฟ", "QC table with lamp", 1.5, 0.75, 0.8, "#F5F5F4", "qctable", "table", { kw: "qc ตรวจ" }),
  I("desk-reception", "desk", "เคาน์เตอร์ต้อนรับ", "Reception counter", 1.8, 0.7, 1.05, "#E7E5E4", "counter", "table", { kw: "reception ต้อนรับ" }),
  // 3b เครื่องจักรโรงงานกระเป๋า (2026-12-24 · โหมด Workflow รอบ 2 — คนยืน/นั่งทำงานฝั่งหน้า +y)
  I("mc-walk", "machine", "จักรตะกุย", "Walking-foot sewing machine", 1.2, 0.6, 0.78, "#EEF0EE", "walkfoot", "floor", { seat: true, kw: "จักร ตีนตะกุย หนังหนา walking foot sewing เย็บ" }),
  I("mc-cylinder", "machine", "จักรกระบอก", "Cylinder-bed sewing machine", 1.1, 0.6, 0.78, "#EEF0EE", "cylinder", "floor", { seat: true, kw: "จักร กระบอก cylinder sewing เย็บปาก เย็บก้น" }),
  I("desk-sewing", "machine", "จักรพื้น", "Flat-bed sewing machine", 1.2, 0.6, 0.78, "#EEF0EE", "sewing", "table", { seat: true, kw: "จักร โต๊ะจักรเย็บ เข็มเดี่ยว sewing table เย็บ" }),
  I("mc-cloth", "machine", "จักรเย็บผ้า", "Fabric lockstitch machine", 1.2, 0.6, 0.78, "#EEF0F1", "clothsew", "floor", { seat: true, kw: "จักร ผ้า ซับใน lockstitch fabric sewing เย็บ" }),
  I("mc-post", "machine", "จักรเสา", "Post-bed sewing machine", 1.1, 0.6, 0.78, "#EEF0EE", "postbed", "floor", { seat: true, kw: "จักร เสา มุมลึก post bed sewing เย็บ" }),
  I("mc-over", "machine", "จักรโพ้ง", "Overlock machine", 1.1, 0.6, 0.78, "#EEF0F1", "overlock", "floor", { seat: true, kw: "จักร โพ้ง เก็บริม overlock serger เย็บ" }),
  I("mc-skive", "machine", "เครื่องปาดหนัง", "Leather skiving machine", 1.1, 0.55, 0.78, "#E7E5E4", "skiver", "floor", { seat: true, kw: "ปาด หนัง skiving เตรียม" }),
  I("mc-press", "machine", "เครื่องปั๊มตัด", "Clicker cutting press", 1.2, 0.9, 1.5, "#4B8B6F", "clicker", "floor", { seat: false, kw: "ปั๊ม ตัด บล็อก มีด clicker press die" }),
  I("mc-eyelet", "machine", "เครื่องตอกตาไก่", "Eyelet / rivet press", 0.5, 0.5, 1.35, "#3B82A0", "eyelet", "floor", { seat: false, kw: "ตาไก่ หมุด ตอก eyelet rivet อะไหล่" }),
  I("mc-glue", "machine", "โต๊ะทากาวมือ", "Hand gluing table", 1.5, 0.8, 0.85, "#D6B98C", "gluetable", "table", { seat: false, kw: "กาว โต๊ะทากาว glue ประกอบ" }),
  I("mc-gluer", "machine", "เครื่องทากาว", "Roller gluing machine", 0.9, 0.6, 1.05, "#5F8F7B", "gluer", "floor", { seat: false, kw: "กาว ทากาว ลูกกลิ้ง glue roller" }),
  // จากรูปโรงงานจริง (2026-12-26)
  I("mc-pattern", "machine", "จักรคอมเย็บลาย", "Computer pattern sewing machine", 1.3, 1, 0.78, "#A59F90", "patternsew", "floor", { seat: true, kw: "จักร คอมพิวเตอร์ เย็บลาย โปรแกรม pattern programmable sewing เย็บ" }),
  I("mc-gluebench", "machine", "เครื่องทากาวตั้งโต๊ะ", "Benchtop gluing machine", 1.2, 0.7, 0.78, "#BDB49C", "gluebench", "floor", { seat: false, kw: "กาว ทากาว ตั้งโต๊ะ ลูกกลิ้ง glue bench" }),
  I("mc-handpress", "machine", "แท่นตอกมือ", "Hand press (on table)", 0.3, 0.24, 0.65, "#3B3B39", "handpress", "desk", { kw: "ตอก หมุด กระดุม ตาไก่ มือโยก hand press rivet snap" }),
  // 4 เก้าอี้ (เก้าอี้สำนักงาน มีอยู่แล้ว)
  I("chair-exec", "chair", "เก้าอี้ผู้บริหาร", "Executive chair", 0.65, 0.65, 1.2, "#1C1917", "execchair", "floor"),
  I("chair-meeting", "chair", "เก้าอี้ประชุม", "Meeting chair", 0.5, 0.52, 0.85, "#57534E", "chair", "floor"),
  I("chair-stool", "chair", "เก้าอี้ทรงสูง", "Bar stool", 0.4, 0.4, 0.75, "#44403C", "stool", "floor", { kw: "stool" }),
  I("chair-bench", "chair", "ม้านั่งยาว", "Long bench", 1.5, 0.4, 0.45, "#A16207", "bench", "floor", { kw: "bench" }),
  I("chair-sofa", "chair", "โซฟา", "Sofa", 1.8, 0.85, 0.8, "#64748B", "sofa", "floor", { kw: "sofa" }),
  I("chair-lounge", "chair", "เก้าอี้พัก", "Lounge chair", 0.75, 0.75, 0.8, "#94A3B8", "sofa", "floor", { kw: "lounge" }),
  // 5 คอมพิวเตอร์·ไอที
  I("it-desktop", "it", "คอมตั้งโต๊ะ (จอ)", "Desktop monitor", 0.55, 0.2, 0.45, "#1F2937", "screen", "desk", { kw: "pc monitor จอ" }),
  I("it-laptop", "it", "โน้ตบุ๊ก", "Laptop", 0.35, 0.25, 0.22, "#6B7280", "laptop", "desk", { kw: "notebook" }),
  I("it-dual", "it", "จอ 2 จอ", "Dual monitors", 1.1, 0.25, 0.45, "#1F2937", "dualscreen", "desk", { kw: "dual monitor" }),
  I("it-tower", "it", "เคส PC", "PC tower", 0.2, 0.45, 0.45, "#111827", "tower", "floor", { kw: "case cpu" }),
  I("it-rack", "it", "ตู้แร็กเซิร์ฟเวอร์", "Server rack", 0.6, 1, 2, "#111827", "serverrack", "floor", { kw: "server network" }),
  I("it-wifi", "it", "Wi-Fi เพดาน", "Ceiling Wi-Fi AP", 0.22, 0.22, 0.05, "#F9FAFB", "disc", "ceiling", { kw: "wifi access point" }),
  I("it-ups", "it", "เครื่องสำรองไฟ (UPS)", "UPS", 0.2, 0.4, 0.3, "#1F2937", "box", "floor", { kw: "ups สำรองไฟ" }),
  I("it-strip", "it", "ปลั๊กพ่วง", "Power strip", 0.35, 0.06, 0.04, "#F5F5F4", "flatbox", "desk", { kw: "plug ปลั๊ก" }),
  I("it-scanner", "it", "สแกนบาร์โค้ด", "Barcode scanner", 0.1, 0.15, 0.18, "#111827", "phone", "desk", { kw: "barcode" }),
  I("it-tablet", "it", "แท็บเล็ตขาตั้ง", "Tablet on stand", 0.4, 0.4, 1.2, "#374151", "tablet", "floor", { kw: "tablet kiosk" }),
  // 6 เครื่องพิมพ์·เอกสาร (เครื่องพิมพ์ฉลาก มีอยู่แล้ว)
  I("print-a4", "print", "เครื่องพิมพ์ A4", "A4 printer", 0.45, 0.4, 0.3, "#E5E7EB", "printer", "desk", { kw: "printer ปริ้น" }),
  I("print-copier", "print", "เครื่องถ่ายเอกสาร", "Photocopier", 0.6, 0.65, 1.15, "#E5E7EB", "copier", "floor", { kw: "copier xerox" }),
  I("print-docscan", "print", "สแกนเอกสาร", "Document scanner", 0.3, 0.2, 0.2, "#374151", "printer", "desk", { kw: "scanner" }),
  I("print-shredder", "print", "เครื่องทำลายเอกสาร", "Paper shredder", 0.35, 0.25, 0.6, "#1F2937", "box", "floor", { kw: "shredder" }),
  I("print-laminator", "print", "เครื่องเคลือบบัตร", "Laminator", 0.4, 0.15, 0.1, "#F5F5F4", "flatbox", "desk", { kw: "laminate" }),
  I("print-waybill", "print", "เครื่องพิมพ์ใบปะหน้า", "Shipping label printer", 0.2, 0.25, 0.18, "#111827", "printer", "desk", { kw: "waybill ใบปะหน้า" }),
  // 7 จอ·ทีวี·ภาพเสียง (ไวท์บอร์ด มีอยู่แล้ว)
  I("av-tv-wall", "av", "ทีวีติดผนัง", "Wall-mounted TV", 1.25, 0.06, 0.72, "#111827", "tv", "wall", { elev: 1.4, kw: "tv ทีวี" }),
  I("av-tv-stand", "av", "ทีวีขาตั้งล้อ", "TV on rolling stand", 1.25, 0.6, 1.7, "#111827", "tvstand", "floor", { kw: "tv cart" }),
  I("av-projector", "av", "โปรเจกเตอร์", "Projector", 0.35, 0.3, 0.12, "#F5F5F4", "projector", "ceiling", { kw: "projector" }),
  I("av-screen", "av", "จอรับภาพ", "Projection screen", 2, 0.08, 1.5, "#FFFFFF", "pullscreen", "wall", { elev: 0.9, kw: "screen" }),
  I("av-cork", "av", "กระดานก๊อก", "Cork board", 1.2, 0.03, 0.9, "#C08A52", "board", "wall", { elev: 1, kw: "cork" }),
  I("av-speaker", "av", "ลำโพงเพดาน", "Ceiling speaker", 0.2, 0.2, 0.05, "#FFFFFF", "disc", "ceiling", { kw: "speaker" }),
  I("av-prodboard", "av", "จอแสดงยอดผลิต", "Production display board", 1.6, 0.06, 0.9, "#0F172A", "tv", "wall", { elev: 1.8, kw: "andon dashboard ยอดผลิต" }),
  // 8 กล้อง·ความปลอดภัย (ถังดับเพลิง/ป้ายห้ามเข้า มีอยู่แล้ว · ไฟฉุกเฉิน/ป้ายทางออก อยู่หมวดไฟ รอบ 4)
  I("cam-dome", "safety", "กล้องโดม", "Dome camera", 0.13, 0.13, 0.1, "#F9FAFB", "disc", "ceiling", { kw: "cctv กล้องวงจรปิด" }),
  I("cam-bullet", "safety", "กล้องกระบอก", "Bullet camera", 0.1, 0.25, 0.1, "#F9FAFB", "bulletcam", "wall", { elev: 2.6, kw: "cctv กล้องวงจรปิด" }),
  I("cam-360", "safety", "กล้อง 360", "360° camera", 0.15, 0.15, 0.06, "#F9FAFB", "disc", "ceiling", { kw: "cctv fisheye" }),
  I("cam-nvr", "safety", "เครื่องบันทึก NVR", "NVR recorder", 0.38, 0.3, 0.06, "#111827", "flatbox", "desk", { kw: "nvr dvr" }),
  I("cam-monitor", "safety", "จอดูกล้อง", "CCTV monitor", 0.55, 0.2, 0.45, "#111827", "screen", "desk", { kw: "cctv monitor" }),
  I("sec-scan", "safety", "สแกนนิ้ว/หน้า", "Fingerprint / face scanner", 0.15, 0.05, 0.2, "#1F2937", "wallbox", "wall", { elev: 1.2, kw: "fingerprint face" }),
  I("sec-gate", "safety", "ประตูคีย์การ์ด", "Keycard turnstile", 0.3, 1, 1, "#9CA3AF", "post", "floor", { kw: "turnstile keycard" }),
  I("sec-siren", "safety", "ไซเรน", "Siren", 0.15, 0.12, 0.15, "#DC2626", "wallbox", "wall", { elev: 2.5, kw: "siren alarm" }),
  I("sec-smoke", "safety", "เครื่องจับควัน", "Smoke detector", 0.12, 0.12, 0.05, "#FFFFFF", "disc", "ceiling", { kw: "smoke" }),
  I("sec-hose", "safety", "ตู้สายดับเพลิง", "Fire hose cabinet", 0.7, 0.22, 0.9, "#DC2626", "wallbox", "wall", { elev: 0.6, kw: "fire hose" }),
  I("sec-assembly", "safety", "ป้ายจุดรวมพล", "Assembly point sign", 0.5, 0.1, 2.2, "#16A34A", "signpole", "floor", { kw: "assembly" }),
  // 9 อุปกรณ์คลัง (รถเข็น/พาเลท/เครื่องชั่ง/ราวกั้น มีอยู่แล้ว)
  I("wh-handlift", "whgear", "แฮนด์ลิฟต์", "Hand pallet truck", 0.55, 1.5, 1.2, "#F59E0B", "handlift", "floor", { kw: "hand lift jack" }),
  I("wh-forklift", "whgear", "โฟล์คลิฟต์", "Forklift", 1.2, 2.3, 2.1, "#F59E0B", "forklift", "floor", { kw: "forklift" }),
  I("wh-ladder", "whgear", "บันไดปีน", "Step ladder", 0.6, 0.9, 1.6, "#9CA3AF", "ladder", "floor", { kw: "ladder" }),
  I("wh-trolley", "whgear", "รถเข็นหลายชั้น", "Multi-tier trolley", 0.9, 0.5, 1, "#9CA3AF", "trolley", "floor", { lv: [2, 5, 3], kw: "trolley" }),
  I("wh-cage", "whgear", "กรงล้อ", "Roll cage", 0.8, 0.7, 1.7, "#9CA3AF", "cage", "floor", { kw: "roll cage" }),
  I("wh-crate", "whgear", "ลังพลาสติก", "Plastic crate", 0.6, 0.4, 0.3, "#3B82F6", "box", "table", { kw: "crate ลัง" }),
  I("wh-wrapper", "whgear", "เครื่องพันฟิล์ม", "Pallet wrapper", 1.6, 2.2, 2.2, "#E5E7EB", "wrapper", "floor", { kw: "stretch wrap" }),
  I("wh-receive", "whgear", "โต๊ะรับของ", "Receiving table", 1.8, 0.9, 0.85, "#A8A29E", "table", "table", { kw: "receiving" }),
  I("wh-cone", "whgear", "กรวยจราจร", "Traffic cone", 0.35, 0.35, 0.7, "#F97316", "post", "floor", { kw: "cone กรวย" }),
  I("wh-dryrack", "whgear", "ชั้นตากงาน", "Drying rack", 0.85, 0.8, 1.9, "#3B3B39", "openshelf", "floor", { lv: [3, 10, 6], kw: "ตาก ผึ่งกาว ชั้นเหล็ก drying rack" }),
  I("wh-carton", "whgear", "ลังกระดาษเปิดฝา (มีงาน)", "Open carton with goods", 0.6, 0.45, 0.45, "#E8E4D8", "carton", "floor", { kw: "ลัง กล่อง กระดาษ งาน carton box" }),
  I("wh-rollpile", "whgear", "กองหนัง/ผ้าม้วน", "Leather / fabric roll pile", 2.8, 1.3, 1, "#8A3B2E", "rollpile", "floor", { kw: "หนัง ผ้า ม้วน กอง leather roll" }),
  // 10 ของบนโต๊ะ (วางบนโต๊ะเอง)
  I("dt-pile", "desktop", "กองงานบนโต๊ะ", "Work pile", 0.6, 0.4, 0.22, "#4F7A45", "pile", "desk", { kw: "กระเป๋า ผ้า ชิ้นงาน กอง work pile" }),
  I("dt-phone", "desktop", "โทรศัพท์", "Desk phone", 0.2, 0.2, 0.1, "#1F2937", "phone", "desk"),
  I("dt-lamp", "desktop", "โคมไฟโต๊ะ", "Desk lamp", 0.2, 0.2, 0.45, "#F5F5F4", "desklamp", "desk"),
  I("dt-docbox", "desktop", "กล่องเอกสาร", "Document box", 0.35, 0.28, 0.25, "#D6D3D1", "box", "desk"),
  I("dt-tray", "desktop", "ถาดเอกสาร", "Document tray", 0.35, 0.27, 0.15, "#9CA3AF", "drawerbox", "desk", { lv: [1, 4, 3] }),
  I("dt-pot", "desktop", "กระถางเล็ก", "Small plant pot", 0.15, 0.15, 0.25, "#16A34A", "pot", "desk"),
  I("dt-clock", "desktop", "นาฬิกาตั้งโต๊ะ", "Desk clock", 0.15, 0.08, 0.15, "#F5F5F4", "box", "desk"),
  I("dt-basket", "desktop", "ตะกร้า", "Basket", 0.35, 0.25, 0.15, "#A16207", "box", "desk"),
  I("dt-calc", "desktop", "เครื่องคิดเลข", "Calculator", 0.12, 0.18, 0.03, "#374151", "flatbox", "desk"),
  // 11 ห้องพัก
  I("br-fridge", "break", "ตู้เย็น", "Refrigerator", 0.6, 0.65, 1.7, "#E5E7EB", "fridge", "floor", { kw: "fridge" }),
  I("br-micro", "break", "ไมโครเวฟ", "Microwave", 0.45, 0.35, 0.28, "#F5F5F4", "printer", "desk", { kw: "microwave" }),
  I("br-water", "break", "ตู้กดน้ำ", "Water dispenser", 0.32, 0.35, 1.05, "#F5F5F4", "fridge", "floor", { kw: "water" }),
  I("br-coffee", "break", "เครื่องชงกาแฟ", "Coffee machine", 0.3, 0.4, 0.4, "#1C1917", "printer", "desk", { kw: "coffee" }),
  I("br-dining", "break", "โต๊ะกินข้าว", "Dining table", 1.5, 0.75, 0.75, "#D6D3D1", "table", "table", { kw: "dining" }),
  I("br-sink", "break", "ซิงค์ล้างจาน", "Kitchen sink", 1, 0.6, 0.85, "#E5E7EB", "sink", "table", { kw: "sink" }),
  I("br-timeclock", "break", "เครื่องตอกบัตร", "Time clock", 0.22, 0.12, 0.3, "#374151", "wallbox", "wall", { elev: 1.3, kw: "time attendance สแกน" }),
  // 12 ห้องน้ำ·งานระบบ
  I("ut-toilet", "utility", "โถส้วม", "Toilet", 0.4, 0.7, 0.8, "#FFFFFF", "toilet", "floor", { kw: "toilet wc" }),
  I("ut-basin", "utility", "อ่างล้างมือ", "Wash basin", 0.5, 0.42, 0.85, "#FFFFFF", "basin", "floor", { kw: "basin" }),
  I("ut-mirror", "utility", "กระจก", "Mirror", 0.6, 0.02, 0.8, "#CBD5E1", "mirror", "wall", { elev: 1.1, kw: "mirror" }),
  I("ut-ac-wall", "utility", "แอร์ผนัง", "Wall air conditioner", 0.9, 0.22, 0.3, "#F9FAFB", "acwall", "wall", { elev: 2.3, kw: "air แอร์" }),
  I("ut-ac-ceil", "utility", "แอร์เพดาน (4 ทิศทาง)", "Ceiling cassette AC", 0.84, 0.84, 0.25, "#F9FAFB", "cassette", "ceiling", { kw: "air cassette แอร์" }),
  I("ut-fan-stand", "utility", "พัดลมตั้งพื้น", "Standing fan", 0.45, 0.45, 1.3, "#E5E7EB", "fanstand", "floor", { kw: "fan" }),
  I("ut-fan-ceil", "utility", "พัดลมเพดาน", "Ceiling fan", 1.2, 1.2, 0.35, "#F5F5F4", "fanceil", "ceiling", { kw: "fan" }),
  I("ut-fan-ind", "utility", "พัดลมอุตสาหกรรม", "Industrial fan", 0.9, 0.5, 1.5, "#374151", "fanind", "floor", { kw: "fan industrial" }),
  I("ut-aircooler", "utility", "พัดลมไอเย็น", "Evaporative air cooler", 0.5, 0.45, 1.05, "#D6D6D2", "aircooler", "floor", { kw: "fan cooler ไอเย็น พัดลม" }),
  I("ut-panel", "utility", "ตู้ไฟ", "Electrical panel", 0.5, 0.15, 0.7, "#9CA3AF", "wallbox", "wall", { elev: 1.2, kw: "breaker ตู้ไฟ" }),
  I("ut-meter", "utility", "มิเตอร์", "Meter", 0.2, 0.12, 0.3, "#E5E7EB", "wallbox", "wall", { elev: 1.6, kw: "meter" }),
  I("ut-pump", "utility", "ปั๊มน้ำ", "Water pump", 0.5, 0.35, 0.45, "#2563EB", "box", "floor", { kw: "pump" }),
  // 13 ตกแต่ง
  I("pp-jean", "decor", "คน 3D · ยืนทำงาน", "3D person · working at a table", 0.5, 0.5, 1.6, "#8FB1D6", "person", "floor", { kw: "คน พนักงาน ตัวละคร person worker character" }),
  I("pp-jean-sew", "decor", "คน 3D · นั่งเย็บ", "3D person · sewing", 0.5, 0.6, 1.25, "#8FB1D6", "person", "floor", { kw: "คน พนักงาน ตัวละคร นั่ง จักร person worker character sit sew" }),
  I("dc-plant", "decor", "ต้นไม้", "Indoor plant", 0.5, 0.5, 1.4, "#16A34A", "plant", "floor", { kw: "plant ต้นไม้" }),
  I("dc-bigpot", "decor", "กระถางใหญ่", "Large planter", 0.6, 0.6, 0.6, "#A8A29E", "bigpot", "floor", { kw: "planter" }),
  I("dc-rug", "decor", "พรม", "Rug", 2, 1.4, 0.01, "#B45309", "rug", "floor", { kw: "rug carpet" }),
  I("dc-curtain", "decor", "ม่าน", "Curtain", 2, 0.08, 2.4, "#E7E5E4", "curtain", "wall", { elev: 0.05, kw: "curtain" }),
  I("dc-partition", "decor", "ฉากกั้น", "Partition screen", 1.6, 0.05, 1.6, "#94A3B8", "partition", "floor", { kw: "partition divider" }),
  I("dc-deptsign", "decor", "ป้ายแผนก", "Department sign", 0.8, 0.03, 0.25, "#1E3A8A", "sign", "wall", { elev: 2.1, kw: "sign ป้าย" }),
  I("dc-clock", "decor", "นาฬิกาแขวน", "Wall clock", 0.35, 0.05, 0.35, "#F5F5F4", "clock", "wall", { elev: 2.1, kw: "clock" }),
  I("dc-frame", "decor", "รูปภาพ", "Picture frame", 0.6, 0.03, 0.45, "#78350F", "frame", "wall", { elev: 1.5, kw: "picture frame" }),
  I("dc-logo", "decor", "ป้ายโลโก้", "Logo sign", 1.2, 0.05, 0.5, "#111827", "sign", "wall", { elev: 2, kw: "logo" }),
];
export const WH_CAT_BY_KEY: Record<string, WhCatItem> = Object.fromEntries(WH_CATALOG.map((c) => [c.key, c]));

/** ชั้น/ตู้ในคลังที่ "เปิดเก็บสินค้าได้" (2026-12-18 · เจ้าของเลือก "ชั้นเหล็กนับสต๊อก แบบ A · ข้อเสนอ 1"):
 *  ติ๊กในแผงแก้ → กลายเป็นที่เก็บ (รหัส · ช่อง · นับสต๊อก · ตัวเลือกช่องเก็บ) โดยหน้าตาเดิม · ชั้นของชิ้น (lv) = ระดับ */
export const STORE_SHAPES: readonly WhShape[] = ["openshelf", "palletrack", "rollrack", "cornershelf", "drawerbox", "cabinet", "drawers", "slidecab"];
export const catStorable = (ref: unknown): boolean => typeof ref === "string" && !!WH_CAT_BY_KEY[ref] && STORE_SHAPES.includes(WH_CAT_BY_KEY[ref].shape);
/** ของชิ้นนี้ติ๊กเก้าอี้ได้ไหม (เครื่องจักรในคลัง) */
export const catSeatable = (ref: unknown): boolean => typeof ref === "string" && WH_CAT_BY_KEY[ref]?.seat !== undefined;
/** ท่าของคน: work = ยืนทำงานที่โต๊ะ · sew = นั่งเย็บ */
export type PersonClip = "work" | "sew";
/** ชิ้น "คน" (key pp-<ตัวละคร>[-sew]) → ตัวละคร + ท่า + ความสูงเริ่ม · ไม่ใช่คน = null */
export const personLook = (ref: string | null | undefined): { look: FlowLook; clip: PersonClip; h: number } | null => {
  const c = ref ? WH_CAT_BY_KEY[ref] : undefined; if (c?.shape !== "person") return null;
  const [, look, clip] = c.key.split("-"); return { look: look as FlowLook, clip: clip === "sew" ? "sew" : "work", h: c.h };
};
