/**
 * 🧊 เครื่องวาดผังคลัง 3D (three.js r128 จาก lib/three-loader) — ไม่ผูก React · ใช้ผ่าน components/warehouse-3d
 *
 * รับ "แบบจำลอง" (StageModel: กล่อง/แผ่นพื้น/ป้าย) แล้ววาด · หน้าที่: กล้องหมุน/ซูม/เลื่อน · กดเลือก · ลากย้าย · จุดจับยืด/หด/หมุน
 *   - พิกัดในแบบจำลอง = เมตรตามผัง (x ไปขวา · y ลึกเข้าไป · z สูงขึ้น) นับจากมุมพื้น · เครื่องนี้แปลงเป็นพิกัด three เอง
 *   - กล่อง/แผ่นที่มี dragId เดียวกัน = ลากไปด้วยกัน (เช่น ชั้นวาง 1 ตัวมีหลายกล่อง) · model.group = หลายตัวที่เลือกไว้ลากไปพร้อมกัน
 *   - model.handles = จุดจับของตัวที่เลือก (สี่เหลี่ยมที่ขอบ = ยืด/หด · วงกลม = หมุน 90°) · ขนาดคงที่บนจอ
 *   - มุมมองบน 2D (setTopView) = กล้องมองตรงลง ไม่มีมุมเอียง (ลากพื้นว่าง = เลื่อน)
 *   - วาดเฉพาะตอนมีอะไรเปลี่ยน (ไม่วนวาดตลอด → ไม่กินแบต)
 *   - model.lighting = โหมดแสงจริง (2026-12-05): โคมไฟส่องลง + แดดลอดหน้าต่าง + แสงรวมทั้งห้อง หน่วยเป็น lux (แสงแบบฟิสิกส์ของ three)
 *     model.heat = แผนที่ความสว่างวางบนพื้น · model.quality = ต่ำ/กลาง/สูง (ความละเอียดจอ · จำนวนไฟ · เงา)
 * เมาส์: ลากซ้าย = หมุน · ลากขวา/Shift = เลื่อน · ล้อ = ซูม · Shift+คลิก = เลือกเพิ่ม · นิ้ว: 1 นิ้ว = หมุน · 2 นิ้ว = ซูม+เลื่อน
 * เครื่องมือ (setTool · รอบ 2 เจ้าของเลือก 2026-12-02): select = ลากชิ้นย้าย · hand = ลากเลื่อนภาพ · orbit = ลากหมุนมุมมอง
 *   resize = จุดจับยืด/หด (ลากตัวชิ้นไม่ขยับ) · measure = ลากวัดระยะบนพื้น · wall = ลากวาดผนังภายใน (onDrawWall)
 */
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import { tr } from "@/lib/lang";
import { cellAt } from "@/lib/warehouse-box";
import { applyWind, windTicker } from "@/lib/model-wind";

export type StageBox = {
  x: number; y: number; z: number; w: number; d: number; h: number;
  /** opacity 0 = มองไม่เห็นแต่ยังกดได้ (เช่น พื้นที่ช่องของชั้นวางเปิดโล่ง) */
  color: string; opacity?: number;
  /** เส้นขอบเน้น: sel = ที่เลือก (น้ำเงิน) · hit = เจอที่ค้น (ส้ม) */
  outline?: "sel" | "hit" | null;
  /** วาดเส้นขอบจาง ๆ (ค่าเริ่ม true) · ชิ้นบาง ๆ เช่น เสา/แผ่นชั้น ปิดได้ ภาพจะไม่รก */
  edges?: boolean;
  pick?: string; dragId?: string;
  /** ผนังรอบตึกด้านนี้ (n/s/e/w) — โหมดผนังเต็ม: ด้านที่หันเข้ากล้องโปร่งเอง */
  fade?: HandleEdge;
  /** เรืองแสงเอง (โคมไฟที่เปิด) — ไม่ขึ้นกับแสงในฉาก */
  glow?: boolean;
  /** ลวดลายผิวผนัง (ทาสีผนัง รอบ 4b) — วาดจากโค้ดบน canvas · สีลาย = color */
  tex?: "paint" | "tile" | "brick" | "wood" | "concrete";
};
export type StagePlate = { x: number; y: number; z: number; w: number; d: number; color: string; opacity?: number; outline?: "sel" | "hit" | null; pick?: string; dragId?: string; grid?: boolean; fade?: HandleEdge };
/** แท่งสามเหลี่ยม (หลังคาจั่ว/ฟันเลื่อย · 2026-12-09) — กรอบ x,y,z,w,d,h · สันหลังคาวิ่งตามแกน axis
 *  peak = ตำแหน่งยอดตามด้านขวาง (0-1): 0.5 = จั่วกลาง · 0 หรือ 1 = ด้านหนึ่งตั้งตรง (ฟันเลื่อย) */
export type StagePrism = { x: number; y: number; z: number; w: number; d: number; h: number; axis: "x" | "y"; peak: number; color: string; opacity?: number; pick?: string; dragId?: string };
/** ทรงกระบอก (ม้วนผ้า/ม้วนซิป · ของเต็มชั้น 2026-12-17) — x,y,z = จุดกลาง · axis = แกนยาว · len = ยาว · r = รัศมี
 *  วาดแบบ instancing: ม้วนที่ pick + dragId เดียวกันรวมเป็นก้อนเดียว (ของเยอะไม่หน่วง) · warn = ขอบส้ม (ใกล้หมด) */
export type StageRoll = { x: number; y: number; z: number; r: number; len: number; axis: "x" | "y" | "z"; color: string; opacity?: number; warn?: boolean; pick?: string; dragId?: string;
  /** วาดทับของที่บัง (จุดให้กด) */ over?: boolean };
export type StageLabel = { /** id ชิ้นเจ้าของป้าย (ใช้ซ่อนชื่อ) — ตัววาดไม่ใช้ */ own?: string; text: string; x: number; y: number; z: number; size?: number; color?: string; bg?: string; /** กดที่ป้าย = กดที่ชิ้นนั้น (ไม่ส่ง = ป้ายกดไม่โดนเหมือนเดิม) */ pick?: string; dragId?: string };
export type StageDraggable = { id: string; x: number; y: number; w: number; d: number; z: number;
  /** ชิ้นอื่นที่ต้องลากตามไปด้วย (เช่น กล่องที่ซ้อนอยู่ข้างบน · ชั้นหนังสือ 3D) — ไม่ใส่ = ลากชิ้นเดียว */
  carry?: string[];
  /** ลากได้แม้ไม่ได้อยู่โหมดจัดผัง (ชั้นวาง/ของติดล้อ · 2026-12-11) */
  free?: boolean;
  /** มุมเอียงเพิ่ม (องศา 0–89 · ติดล้อหมุนทีละ 15°) — วาดหมุนรอบจุดกลาง */
  ang?: number };
export type HandleEdge = "n" | "s" | "e" | "w";
export type StageHandles = {
  id: string; x: number; y: number; w: number; d: number; z: number; h: number;
  /** ขอบที่ยืด/หดได้ (e = ขวา · w = ซ้าย · n = หลัง · s = หน้า) */
  edges: HandleEdge[];
  rotate: boolean;
  /** ขนาดเล็กสุด (เมตร) */
  min: number;
  /** หน้าต่าง/ประตู: จุดจับบน/ล่าง ลากขึ้นลงปรับความสูง (เจ้าของเลือก 2026-12-05 แบบ B) · cx/cy = กลางช่อง · sill/top = ความสูงจากพื้น (ม.) */
  vert?: { cx: number; cy: number; sill: number; top: number; canSill: boolean; minH: number; maxTop: number };
};
export type StageRect = { x: number; y: number; w: number; d: number };
export type StageModel = {
  /** เปลี่ยนค่านี้ = จัดกล้องใหม่ (เช่น เปลี่ยนจากภาพรวมตึกไปผังชั้น) */
  viewKey: string;
  area: { w: number; d: number; h: number };
  /** ภาพเล็กของชิ้นเดียว: กล้องเข้าใกล้พอดีชิ้น (ไม่บังคับระยะขั้นต่ำแบบผังทั้งชั้น) */
  tight?: boolean;
  boxes: StageBox[]; plates: StagePlate[]; labels: StageLabel[];
  /** แท่งสามเหลี่ยม (หลังคา) */
  prisms?: StagePrism[];
  /** ทรงกระบอก (ของเต็มชั้น) */
  rolls?: StageRoll[];
  draggables: StageDraggable[];
  editable: boolean;
  /** ช่องตารางบนพื้น (เมตร · ค่าเริ่ม 1) */
  gridStep?: number;
  /** วาดผนัง/ราวแบบเล็งเป็นช่อง: ขนาดพื้น (ม.) · ไม่ใส่ = เกาะเส้นตาราง */
  drawCell?: { w: number; d: number } | null;
  /** กด Alt ค้าง = ปัดละเอียดเท่านี้ (เมตร) · ไม่ใส่ = Alt ไม่มีผล */
  fineStep?: number;
  /** พื้นที่ห้ามวาง (หน้าประตู) — แดงขึ้นเฉพาะตอนลาก/ถือของ หรือ keepOutOn */
  keepOut?: { id: string; x: number; y: number; w: number; d: number; label: string }[];
  keepOutOn?: boolean;
  /** ระยะปัดตอนลาก/ยืด (เมตร · ค่าเริ่ม 0.5) */
  snap?: number;
  handles?: StageHandles | null;
  /** id ที่เลือกไว้หลายตัว — ลากตัวใดตัวหนึ่ง = ย้ายทั้งกลุ่ม */
  group?: string[];
  /** ลากซ้ายบนที่ว่าง = ตีกรอบเลือกหลายชิ้น (ผังชั้น · โหมดจัดผัง) */
  boxSelect?: boolean;
  /** ถือของติดเมาส์ไปวาง (ขนาดฐาน + สูง · at = จุดเริ่มของเงา) · null = ไม่ได้ถือ */
  placing?: { w: number; d: number; h: number; at?: { x: number; y: number } } | null;
  /** โหมดแสงจริง · null = แสงปกติ (สว่างเท่ากันทั้งภาพ) */
  lighting?: StageLighting | null;
  /** แผนที่ความสว่างบนพื้น (rgba แถวละ cols จุด · alpha 0 = ไม่ระบาย) */
  heat?: StageHeat | null;
  /** คุณภาพภาพ (ข้อเสนอ 1) · ค่าเริ่ม mid */
  quality?: StageQuality;
  /** แดดจริงภาพนอกตึก (รอบ ④): dir = ทิศไปหาดวงอาทิตย์ (พิกัดผัง) · null = กลางคืน · ไม่ใส่ = แสงเริ่มต้น */
  outdoorSun?: { dir: { x: number; y: number; z: number } | null };
  /** โทนฉาก (ไม่มีแสงจริง): "ocean" = ทะเลมืดแสงฟ้าสลัว (โหมดแพนดอร่า · lib/dark-pages) · ไม่ใส่ = ปกติ */
  sceneTint?: "ocean" | null;
  /** โมเดล .glb ที่อัปโหลด (ระหว่างโหลด/โหลดไม่ได้ = เห็นกล่องตัวแทนที่ models.ts วาดไว้) */
  meshes?: StageMesh[];
  /** เส้นทางบนพื้น (โหมด Workflow · 2026-12-24) — แถบ + ลูกศรบอกทิศ + กล่องวิ่ง (ถ้า run) */
  paths?: StagePath[];
  /** คนในผัง (โหมด Workflow รอบ 2) — ภาพแผ่นบางหันเข้ากล้องเสมอ */
  actors?: StageActor[];
  /** กดค้างลากวน = หมุนทีละกี่องศา (ค่าเริ่ม 90 · ติดล้อ = 15 · กด Shift ระหว่างหมุน = อิสระทีละ 1°) */
  spinStep?: number;
};
/** เส้นทาง 1 เส้น (หักมุม/ข้ามความสูงได้) · width = กว้าง (ม.) · run = มีกล่องวิ่งตามเส้น · dim = จาง ไม่มีลูกศร (เส้นไว้เทียบ) */
export type StagePath = { pts: { x: number; y: number; z: number }[]; color: string; width?: number; run?: boolean; dim?: boolean };
/** คน 1 คน: x,y,z = จุดที่ยืน · h = ความสูงของภาพ (ม.) · face = ทิศที่หันหน้า (พิกัดผัง)
 *  art flat = ภาพเดียว (จิบิ 2D · key ใช้จำภาพ) · turn = ภาพถ่ายรอบตัวจากโมเดล 3D (คอลัมน์ = มุมรอบตัว · แถว = มุมก้ม pitches เรเดียน · foot = ตำแหน่งเท้าในภาพ 0-1 จากบน) */
export type StageActorArt = { kind: "flat"; key: string; load: () => Promise<HTMLCanvasElement> } | { kind: "turn"; url: string; yaws: number; pitches: number[]; foot: number[] }
  /** โมเดล .glb มีกระดูก + ท่าขยับวน (scripts/flow-people) · unit = เมตรต่อ 1 หน่วยของไฟล์ */
  | { kind: "rig"; url: string; unit: number };
export type StageActor = { x: number; y: number; z: number; h: number; face: { x: number; y: number }; art: StageActorArt; pick?: string; dragId?: string };
export type StageQuality = "low" | "mid" | "high";
/** โมเดล .glb (คลังโมเดลของแอปจัดร้าน · 2026-12-10) — ยืดให้พอดีกรอบ x,y,z,w,d,h แล้วหมุนตาม rot · โหลดเฉพาะตอนมีชิ้นนี้ในภาพ (ไฟล์ละครั้ง) */
export type StageMesh = { url: string; x: number; y: number; z: number; w: number; d: number; h: number; rot: number; dragId?: string; /** ลมพัด (ต้นไม้/พืชในคลังโมเดลกลาง) */ wind?: boolean };
export type StageLighting = {
  lamps: { x: number; y: number; z: number; lumen: number; color?: string; angle?: number }[];
  windows: { x: number; y: number; z0: number; z1: number; w: number; nx: number; ny: number }[];
  /** ทิศไปหาดวงอาทิตย์ (พิกัดผัง) · null = กลางคืน */
  sun: { x: number; y: number; z: number } | null;
  outdoor: { sky: number; direct: number };
  /** แสงรวมทั้งห้อง (lux) */
  indirect: number;
};
export type StageHeat = { x: number; y: number; w: number; d: number; cols: number; rows: number; rgba: Uint8ClampedArray };
export type StageTool = "select" | "hand" | "orbit" | "resize" | "measure" | "wall" | "rail" | "box" | "erase" | "paint" | "wallpaint";
/** ยางลบ / ถังสี (2026-12-09): rect = ลาก (ยางลบ = แนวผนัง · ถังสี = สี่เหลี่ยม) · null = แตะ (x,y = จุดที่แตะบนพื้น/ผนัง · pick = ชิ้นที่แตะ) */
export type StageFloorToolEvent = { rect: StageRect | null; x: number; y: number; pick: string | null };
/** ความหนาผนังที่วาดด้วยเครื่องมือ "วาดผนัง" (เมตร · ตรงกับ WALL_T ใน lib/warehouse-layout) */
const DRAW_WALL_T = 0.2;
/** ความหนาราวกั้นที่วาดด้วยเครื่องมือ "วาดราวกั้น" */
const DRAW_RAIL_T = 0.08;
/** ภาพตัวอย่างกล่องตอนลาก: ชิ้นใหม่ (sub = ประตู) · กรอบรวม · ข้อความขนาด · bad = วางไม่ได้เพราะอะไร */
export type StageBoxPreview = { rects: (StageRect & { sub?: boolean })[]; area: StageRect; label: string; bad?: string | null };
export type StageCallbacks = {
  onPick: (pick: string | null, mods: { shift: boolean }) => void;
  canPlace: (id: string, x: number, y: number) => boolean;
  /** ปรับตำแหน่งระหว่างลาก (เช่น ประตูเลื่อนไปตามแนวผนัง) · null = ไม่ขยับ · ไม่ใส่ = ปัดตามระยะปัด */
  constrainDrag?: (id: string, x: number, y: number, /** กด Alt ค้าง = ขยับละเอียด */ fine?: boolean) => { x: number; y: number; /** ติดอยู่กับแนว (ประตู/ของติดผนัง) = ชิ้นอยู่ตรงจุดที่ปัด ไม่ลอยตามเมาส์ */ stick?: boolean } | null;
  /** วางตรงนี้ไม่ได้เพราะอะไร (ขึ้นบนกรอบแดงตอนลาก) · null = ไม่บอก */
  blockedWhy?: (id: string, x: number, y: number) => string | null;
  onDragEnd: (id: string, x: number, y: number) => void;
  /** ปล่อยตรงจุดที่วางไม่ได้ (x, y = จุดที่อยากวาง · ชิ้นลงจุดล่าสุดที่วางได้แทน) */
  onDropBlocked?: (id: string, x: number, y: number) => void;
  /** ระหว่างลาก (ทุกครั้งที่ขยับไปช่องใหม่) · id null = เลิกลาก */
  onDragMove?: (id: string | null, x: number, y: number) => void;
  canResize?: (id: string, r: StageRect) => boolean;
  onResize?: (id: string, r: StageRect) => void;
  onRotate?: (id: string) => void;
  /** กดค้างที่ตัวชิ้นแล้วลากวน = หมุน (แบบ The Sims · เจ้าของเลือก 2026-12-04) · ชิ้นนี้หมุนได้ไหม */
  canSpin?: (id: string) => boolean;
  /** หมุน turns ครั้ง (ทีละ 90° · ติดล้อ = เศษได้ เช่น 15° = 1/6) แล้ววางที่เดิมได้ไหม — ไม่ได้ = วงแดง (ปล่อยแล้วระบบเลื่อนหาที่ว่างให้) */
  spinFits?: (id: string, turns: number) => boolean;
  /** ปล่อยหลังลากวน: หมุน turns ครั้ง (1-3) */
  onSpin?: (id: string, turns: number) => void;
  /** ปรับความสูงหน้าต่าง/ประตูด้วยจุดจับบน/ล่าง: ขอบล่าง + บนสุด (ม.) */
  onOpeningHeight?: (id: string, sill: number, top: number) => void;
  /** ตีกรอบเลือก: id ของชิ้นที่จุดกลางอยู่ในกรอบ · add = Shift (เพิ่มเข้าชุด) · remove = Ctrl (เอาออก) */
  onBoxSelect?: (ids: string[], mode: "replace" | "add" | "remove") => void;
  /** เครื่องมือวาดผนัง: ลากเสร็จ = กรอบผนัง (แนวนอน/แนวตั้งตามทิศที่ลากมากกว่า) */
  onDrawWall?: (r: StageRect, kind: "wall" | "rail", step: number) => void;
  /** วาดเป็นกล่อง: จุดเริ่ม → จุดปล่อย (มุมถึงมุม) → ชิ้นที่จะได้จริง · null = ไม่ใช่กล่อง วาดเป็นเส้นตามเดิม · shift = กดค้างสลับเส้น/กล่อง */
  boxDraw?: (a: { x: number; y: number }, b: { x: number; y: number }, kind: "wall" | "rail", shift: boolean, step: number) => StageBoxPreview | null;
  /** เล็งเป็นช่อง: จุดดิบเริ่ม → ปล่อย + ขนาดช่อง → กรอบเส้นที่จะได้จริง */
  drawLine?: (a: { x: number; y: number }, b: { x: number; y: number }, kind: "wall" | "rail", step: number) => StageRect | null;
  /** ปล่อยหลังลากเป็นกล่อง (จุดเดียวกับภาพตัวอย่างล่าสุด) */
  onDrawBox?: (a: { x: number; y: number }, b: { x: number; y: number }, kind: "wall" | "rail", step: number) => void;
  /** เครื่องมือยางลบ/ถังสี: แตะ หรือ ลากเสร็จ */
  onFloorTool?: (tool: "erase" | "paint", ev: StageFloorToolEvent) => void;
  /** ถือของ: จุดกลาง (cx, cy) บนพื้น → กรอบที่จะวางจริง + วางได้ไหม (null = ไม่วาดเงา) */
  placeAt?: (cx: number, cy: number, fine?: boolean) => { rect: StageRect; ok: boolean; z?: number; h?: number } | null;
  /** ถือของ: คลิก/แตะ (เมาส์) = วางที่จุดนี้ · shift = ถือต่อวางชิ้นถัดไป */
  onPlace?: (cx: number, cy: number, mods: { shift: boolean }) => void;
  /** ถือของ: เงาย้ายไปจุดนี้ (มือถือ: แตะพื้น = ย้ายเงา แล้วกดปุ่มวาง) */
  onPlaceMove?: (cx: number, cy: number) => void;
  /** ถือของ: คลิกขวา = ยกเลิก */
  onPlaceCancel?: () => void;
  /** เมาส์ลอยเหนือชิ้น (ไม่ได้กด · เมาส์เท่านั้น · สูงสุดเฟรมละครั้ง) → pick ของชิ้นนั้น + จุดเมาส์ · null = ออกจากชิ้น/กดลง/ออกนอกภาพ */
  onHover?: (pick: string | null, clientX: number, clientY: number) => void;
  /** เมนูคลิกขวา (2026-12-18): คลิกขวาโดยไม่ลาก (ลากขวา = หมุนกล้องเหมือนเดิม) · นิ้วกดค้าง ~0.5 วิ ที่ชิ้นที่หมุนด้วยนิ้วไม่ได้ / ที่ว่าง
   *  pick = ชิ้นที่คลิก (null = พื้น/ที่ว่าง) · floor = จุดบนพื้น (ม.) */
  onContext?: (pick: string | null, clientX: number, clientY: number, floor: { x: number; y: number } | null) => boolean | void;
};
export type Stage = {
  /** ป้าย/ปุ่ม HTML ลอยเหนือจุดในฉาก (ม.) — ตามกล้องเอง ไม่หลุดขอบภาพ · null = เลิกตาม */
  setAnchor: (el: HTMLElement | null, at: { x: number; y: number; z: number } | null) => void;
  setModel: (m: StageModel) => void; rotate: (deg: number) => void; zoom: (f: number) => void; resetCamera: () => void;
  /** ทิศบนจอ → ทิศในผัง (ปุ่มลูกศรไปทางที่ตาเห็น ทุกมุมกล้อง) · right/up = -1..1 */
  screenDir: (right: number, up: number) => { x: number; y: number };
  /** ช่องตารางบนจอเล็กจนกดยาก → ขยายภาพให้พอเล็งได้ (เรียกตอนเลือกเครื่องมือวาด/ปรับช่องถี่ขึ้น) */
  zoomToCell: () => void;
  /** เลื่อนกล้องไปที่จุดในผัง (ม.) แล้วขยายให้เห็นราว span เมตร — ค้นชื่อพนักงาน */
  focusOn: (x: number, y: number, span?: number) => void;
  /** เลื่อนภาพขึ้นเท่าที่จำเป็น ให้กรอบบนพื้นนี้พ้นแถบล่าง (pad พิกเซล) — เห็นอยู่แล้ว = ไม่ขยับ */
  reveal: (x: number, y: number, w: number, d: number, pad: number) => void;
  /** ชิ้นที่อยู่ใต้จุดบนจอ (ลากของจากแผงมาวาง) · นอกภาพ/ที่ว่าง = null */
  pickAt: (clientX: number, clientY: number) => string | null;
  setTopView: (on: boolean) => void; setTool: (t: StageTool) => void; dispose: () => void;
};

const SEL = "#185FA5", HIT = "#BA7517", PLACE_OK = "#1D9E75", PLACE_BAD = "#E24B4A";
const EPS = 1e-6;

export function createStage(host: HTMLElement, THREE: Three, cb: StageCallbacks): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  const el: HTMLCanvasElement = renderer.domElement;
  el.style.display = "block"; el.style.width = "100%"; el.style.height = "100%"; el.style.touchAction = "none";
  host.appendChild(el);
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

  const scene = new THREE.Scene();
  const persp = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
  let top = false;
  const cam = () => (top ? ortho : persp);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9d6cc, 0.75);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 0.65);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
  scene.add(sun); scene.add(sun.target);
  const root = new THREE.Group(); scene.add(root);
  const overlay = new THREE.Group(); scene.add(overlay);   // จุดจับ + กรอบพรีวิวตอนยืด (ไม่ถูกบังด้วยชั้นวาง)
  const measureG = new THREE.Group(); scene.add(measureG);   // เส้นวัดระยะ (อยู่จนวัดใหม่/เปลี่ยนเครื่องมือ)
  const lightG = new THREE.Group(); scene.add(lightG);       // ไฟในโหมดแสงจริง (โคม + แดดลอดหน้าต่าง)
  let lit = false, quality: StageQuality = "mid";
  let tool: StageTool = "select";
  let measure: { a: { x: number; y: number }; b: { x: number; y: number } } | null = null;

  let model: StageModel | null = null;
  let viewKey = "";
  const orbit = { theta: Math.PI / 4, phi: 0.95, radius: 30, target: new THREE.Vector3(0, 0, 0) };
  let ox = 0, oy = 0;   // จุดกึ่งกลางพื้น (เมตร) → แปลงเป็นพิกัด three
  const W = (x: number, y: number, z: number) => new THREE.Vector3(x - ox, z, y - oy);
  const groups = new Map<string, Three>();   // dragId → group
  const pickables: Three[] = [];
  type ActorTex = { mat: Three; aspect: number };
  const actorTex = new Map<string, { got: ActorTex | null; wait: Promise<ActorTex | null> }>();
  const actors: { mesh: Three; a: StageActor; frame: string }[] = [];   // ต้องประกาศก่อน size() ครั้งแรก (applyCamera ใช้)
  const labelSprites: Three[] = [];
  const handleSprites: Three[] = [];
  // ผนังเต็ม: ด้านที่หันเข้ากล้อง (กล้องอยู่นอกผนังด้านนั้น) = โปร่ง เห็นข้างใน · มองบน = ทึบทุกด้าน
  const fades: { obj: Three; side: HandleEdge; op: number }[] = [];
  const FADE_N: Record<HandleEdge, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  let fine = false;   // กด Alt ค้างตอนลาก = ขยับละเอียด 5 ซม.
  const snapStep = () => (fine ? model?.fineStep : undefined) ?? model?.snap ?? 0.5;
  const snapV = (v: number) => { const s = snapStep(); return Math.round(Math.round(v / s) * s * 1000) / 1000; };

  let raf = 0;
  // โหมดแสงจริงใช้ปรับแสงแบบกล้อง → ป้าย/เส้น/จุดจับ (ไม่ใช่ผิววัตถุ) ต้องไม่ถูกปรับ ไม่งั้นมืด/ซีด
  const keepUnlit = () => scene.traverse((o: Three) => {
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) if (!m.isMeshStandardMaterial && m.toneMapped !== false) { m.toneMapped = false; m.needsUpdate = true; }
  });
  // เงาทั้งชั้นคำนวณใหม่เฉพาะตอนฉาก/กล้องเปลี่ยน — ภาพที่แค่คนขยับมือใช้เงาเดิม (คน 20 คน = ลื่นขึ้นมาก)
  let shadowDue = true;
  const draw = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (lit) keepUnlit(); renderer.shadowMap.autoUpdate = shadowDue; shadowDue = false; renderer.render(scene, cam()); renderer.shadowMap.autoUpdate = true; if (magAt) drawMag(); placeAnchor(); }); };
  const render = () => { shadowDue = true; draw(); };
  // ── เล็งเป็นช่อง (2026-12-29): ช่องใต้เมาส์สว่าง + แว่นขยายตอนลากด้วยนิ้ว + ซูมให้เอง ──
  const cellG = new THREE.Group(); scene.add(cellG);
  let cellMesh: Three | null = null;
  /** ช่องที่จุดนี้ตกอยู่ · นอกพื้น = null (clamp = ดึงเข้าช่องริมสุด) */
  const cellPick = (x: number, y: number, clamp: boolean) => {
    const dc = model?.drawCell; if (!dc || (!clamp && (x < 0 || y < 0 || x > dc.w || y > dc.d))) return null;
    const s = snapStep(), cx = cellAt(x, s, dc.w), cy = cellAt(y, s, dc.d);
    return { x: cx.lo, y: cy.lo, w: cx.hi - cx.lo, d: cy.hi - cy.lo };
  };
  function showCell(r: StageRect | null) {
    if (!r) { if (cellG.visible) { cellG.visible = false; render(); } return; }
    if (!cellMesh) {
      cellMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#378ADD", transparent: true, opacity: 0.38, depthTest: false, depthWrite: false }));
      cellMesh.rotation.x = -Math.PI / 2; cellMesh.renderOrder = 12;
      cellMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(cellMesh.geometry), new THREE.LineBasicMaterial({ color: SEL, depthTest: false, transparent: true })));
      cellMesh.children[0].renderOrder = 13;
      cellG.add(cellMesh);
    }
    const p = W(r.x + r.w / 2, r.y + r.d / 2, 0.03);
    if (cellG.visible && p.equals(cellMesh.position) && cellMesh.scale.x === r.w && cellMesh.scale.y === r.d) return;
    cellG.visible = true; cellMesh.position.copy(p); cellMesh.scale.set(r.w, r.d, 1); render();
  }
  let magAt: { x: number; y: number; cx: number; cy: number } | null = null;   // จุดบนพื้น + ตำแหน่งนิ้วบนจอ
  const magCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  const magDiv = document.createElement("div");
  magDiv.setAttribute("data-wh3d-magnifier", "");
  magDiv.style.cssText = "position:absolute;pointer-events:none;border:2px solid #378ADD;border-radius:4px;display:none;z-index:6;box-sizing:border-box";
  host.appendChild(magDiv);
  function drawMag() {
    if (!magAt) return;
    const w = host.clientWidth, h = host.clientHeight, S = Math.round(Math.min(132, w * 0.36)), y = 44;
    const right = !(magAt.cx > w / 2 && magAt.cy < y + S + 48), x = right ? Math.max(8, w - S - 56) : 8;   // นิ้วอยู่มุมไหน ย้ายไปอีกมุม
    const half = Math.max(0.6, snapStep() * 2), at = W(magAt.x, magAt.y, 0);
    magCam.left = -half; magCam.right = half; magCam.top = half; magCam.bottom = -half;
    magCam.position.set(at.x, 3, at.z); magCam.up.set(0, 0, -1); magCam.lookAt(at.x, 0, at.z); magCam.updateProjectionMatrix();
    const hid = labelSprites.filter((s) => s.visible), old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
    for (const s of hid) s.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setScissorTest(true); renderer.setScissor(x, h - y - S, S, S); renderer.setViewport(x, h - y - S, S, S);
    renderer.setClearColor("#f8fafc", 1);
    renderer.render(scene, magCam);
    renderer.setClearColor(old, oldA); renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
    renderer.shadowMap.autoUpdate = true;
    for (const s of hid) s.visible = true;
    magDiv.style.display = "block"; magDiv.style.left = `${x}px`; magDiv.style.top = `${y}px`; magDiv.style.width = magDiv.style.height = `${S}px`;
  }
  const hideAim = () => { magAt = null; magDiv.style.display = "none"; showCell(null); };
  let zoomRaf = 0;
  const stopZoom = () => { if (zoomRaf) { cancelAnimationFrame(zoomRaf); zoomRaf = 0; } };
  function zoomToCell() {
    const dc = model?.drawCell; stopZoom();
    if (!dc || !host.clientHeight) return;
    const px = (snapStep() * host.clientHeight) / viewH(), want = coarse ? 22 : 14;
    if (px >= want) return;
    const r0 = orbit.radius, r1 = Math.max(3, r0 * (px / want)), t0 = orbit.target.clone(), t1 = t0.clone();
    // จุดที่มองอยู่นอกตึก (เช่น ตรงที่พักชั้นวาง) → เลื่อนเข้าในตึกก่อนขยาย
    t1.x = Math.min(dc.w * 0.75, Math.max(dc.w * 0.25, t0.x + ox)) - ox; t1.z = Math.min(dc.d * 0.75, Math.max(dc.d * 0.25, t0.z + oy)) - oy;
    glide(r0, r1, t0, t1);
  }
  function focusOn(x: number, y: number, span = 5) {
    stopZoom(); if (!host.clientHeight) return;
    const r0 = orbit.radius, r1 = Math.min(r0, Math.max(3, r0 * (span / viewH()))), t0 = orbit.target.clone(), t1 = t0.clone();
    t1.x = x - ox; t1.z = y - oy; glide(r0, r1, t0, t1);
  }
  function reveal(x: number, y: number, w: number, d: number, pad: number) {
    const H = host.clientHeight; if (!H) return;
    const over = () => { const ys = [[x, y], [x + w, y], [x, y + d], [x + w, y + d]].map(([a, b]) => ((1 - W(a, b, 0).project(cam()).y) / 2) * H); return Math.min(Math.max(...ys) - (H - pad), Math.min(...ys) - 60); };
    if (over() < 4) return;
    stopZoom();
    const t0 = orbit.target.clone(), dx = top ? 0 : Math.cos(orbit.theta), dz = top ? 1 : Math.sin(orbit.theta);
    // หาระยะเลื่อนที่พอดี (ภาพมีมิติ ของใกล้เลื่อนเร็วกว่าของไกล) — แบ่งครึ่งหาแทนสูตร
    let lo = 0, hi = viewH() * 1.5;
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; orbit.target.set(t0.x + dx * m, t0.y, t0.z + dz * m); applyCamera(); if (over() > 0) lo = m; else hi = m; }
    const t1 = orbit.target.clone().set(t0.x + dx * hi, t0.y, t0.z + dz * hi);
    orbit.target.copy(t0); applyCamera(); glide(orbit.radius, orbit.radius, t0, t1);
  }
  function glide(r0: number, r1: number, t0: Three, t1: Three) {
    const ms = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 280, st = performance.now();
    const step = (now: number) => {
      const k = ms ? Math.min(1, Math.max(0, (now - st) / ms)) : 1, q = 1 - (1 - k) ** 3;
      orbit.radius = r0 + (r1 - r0) * q; orbit.target.copy(t0).lerp(t1, q); applyCamera();
      zoomRaf = k < 1 ? requestAnimationFrame(step) : 0;
    };
    zoomRaf = requestAnimationFrame(step);
  }
  let anchor: { el: HTMLElement; at: { x: number; y: number; z: number } } | null = null;
  function placeAnchor() {
    if (!anchor) return;
    const v = W(anchor.at.x, anchor.at.y, anchor.at.z).project(cam()), w = host.clientWidth, h = host.clientHeight, bw = anchor.el.offsetWidth, bh = anchor.el.offsetHeight;
    const x = Math.min(Math.max(((v.x + 1) / 2) * w - bw / 2, 8), Math.max(8, w - bw - 8)), y = Math.min(Math.max(((1 - v.y) / 2) * h - bh - 6, 56), Math.max(56, h - bh - 56));
    anchor.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; anchor.el.style.visibility = "visible";
  }

  /** ความสูงของภาพที่เห็นบนจอ (เมตร ณ จุดที่มอง) — ใช้ทำให้จุดจับ/ป้ายขนาดคงที่ และกล้อง 2D */
  const viewH = () => 2 * orbit.radius * Math.tan((persp.fov * Math.PI) / 360);
  function applyCamera() {
    const { theta, phi, radius, target } = orbit;
    if (top) {
      const h = viewH(), a = persp.aspect;
      ortho.left = (-h * a) / 2; ortho.right = (h * a) / 2; ortho.top = h / 2; ortho.bottom = -h / 2;
      ortho.position.set(target.x, target.y + 500, target.z); ortho.up.set(0, 0, -1); ortho.lookAt(target.x, target.y, target.z);
      ortho.updateProjectionMatrix();
    } else {
      persp.position.set(target.x + radius * Math.sin(phi) * Math.cos(theta), target.y + radius * Math.cos(phi), target.z + radius * Math.sin(phi) * Math.sin(theta));
      persp.up.set(0, 1, 0); persp.lookAt(target);
    }
    updateFades(); updateActors();
    // ป้ายตัวหนังสือ: ขนาดคงที่บนจอ (ไม่เล็กลงจนอ่านไม่ออกตอนซูมออก)
    for (const s of labelSprites) { const k = (s.userData.size as number) * Math.max(0.6, radius / 30); s.scale.set(k * s.userData.aspect, k, 1); }
    // จุดจับ: กี่พิกเซลก็เท่าเดิมทุกระดับซูม
    const px = viewH() / Math.max(host.clientHeight, 1);
    for (const s of handleSprites) { const k = (s.userData.px as number) * px; s.scale.set(k * (s.userData.aspect ?? 1), k, 1); }
    render();
  }
  function fitCamera() {
    if (!model) return;
    // ถอยกล้องให้ทั้งกล่อง (กว้าง × ลึก × สูง) อยู่ในจอพอดี
    const { w, d, h } = model.area;
    if (top) {
      const need = Math.max(d, w / Math.max(persp.aspect, 0.3)) * 1.12;
      orbit.radius = need / (2 * Math.tan((persp.fov * Math.PI) / 360)); orbit.target.set(0, 0, 0);
      applyCamera(); return;
    }
    const r = Math.max(Math.sqrt(w * w + d * d + h * h) / 2, model.tight ? 0.6 : 4);
    const fov = (persp.fov * Math.PI) / 180;
    const fit = r / Math.sin(fov / 2) / Math.min(1, Math.max(persp.aspect, 0.6));
    const tall = Math.min(1, Math.max(0, h / Math.max(w, d, 1) - 1));   // ตึกสูงหลายชั้น = ถอยเพิ่ม ไม่ให้ชั้นบนสุดหลุดจอ
    orbit.radius = fit * (model.tight ? 0.62 : 0.82 + tall * 0.24); orbit.target.set(0, h * (0.42 + (model.tight ? 0 : tall * 0.05)), 0);
    orbit.phi = 0.95; orbit.theta = Math.PI / 4;
    applyCamera();
  }

  function size() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false); persp.aspect = w / h; persp.updateProjectionMatrix(); applyCamera();
  }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(size) : null;
  ro?.observe(host); size();

  // ── วาดแบบจำลอง ──────────────────────────────────────────────────────────
  // โมเดล .glb ใช้เรขาคณิต/วัสดุร่วมกับตัวที่จำไว้ (sharedModel) → ห้ามทิ้ง ไม่งั้นวาดรอบหน้าพัง
  const disposeObj = (o: Three) => o.traverse((c: Three) => { if (c.userData?.sharedModel) return; c.geometry?.dispose(); if (c.material && !c.userData?.keepMat) { c.material.map?.dispose(); c.material.dispose(); } });
  const gltfCache = new Map<string, Promise<{ scene: Three; size: { x: number; y: number; z: number } } | null>>();
  const loadMesh = (url: string) => {
    let p = gltfCache.get(url);
    if (!p) {
      p = loadGltfLoader().then((T) => new Promise<{ scene: Three; size: { x: number; y: number; z: number } } | null>((resolve) => {
        new T.GLTFLoader().load(url, (gltf: Three) => {
          const b = new T.Box3().setFromObject(gltf.scene), s = new T.Vector3(); b.getSize(s);
          gltf.scene.traverse((n: Three) => { n.userData.sharedModel = true; if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
          resolve({ scene: gltf.scene, size: { x: s.x || 1, y: s.y || 1, z: s.z || 1 } });
        }, undefined, () => resolve(null));
      })).catch(() => null);
      gltfCache.set(url, p);
    }
    return p;
  };
  function addMesh(m: StageMesh, seq: number) {
    void loadMesh(m.url).then((got) => {
      if (!got || seq !== modelSeq) return;   // แบบจำลองเปลี่ยนไปแล้ว = ไม่ต้องใส่
      const odd = m.rot % 2 === 1;
      const inner = got.scene.clone(true);
      // ขนาดตามหน้าก่อนหมุน: หมุนคี่ = กว้าง/ลึกสลับ
      const bw = odd ? m.d : m.w, bd = odd ? m.w : m.d;
      inner.scale.set(bw / got.size.x, m.h / got.size.y, bd / got.size.z);
      const holder = new THREE.Group(); holder.add(inner);
      const bb = new THREE.Box3().setFromObject(inner), c = new THREE.Vector3(); bb.getCenter(c);
      inner.position.set(-c.x, -bb.min.y, -c.z);
      holder.rotation.y = -m.rot * Math.PI / 2;
      holder.position.copy(W(m.x + m.w / 2, m.y + m.d / 2, m.z));
      groupFor(m.dragId).add(holder);
      // ลมพัด: แก้วัสดุของโมเดลนี้ (ใช้ร่วมกับทุกตัวที่โคลนจากไฟล์เดียวกัน) + เริ่มตัวจับเวลาของฉากนี้
      if (m.wind && applyWind(inner)) { windy = true; if (!stopWind) stopWind = windTicker(live, { el: host }); }
      render();
    });
  }
  let stopWind: (() => void) | null = null;
  // ── คน (แผ่นภาพหันเข้ากล้อง) — ภาพ/วัสดุจำไว้ใช้ร่วมกันทุกคนที่หน้าตาเดียวกัน ทิ้งตอนปิดฉากเท่านั้น ──
  const shade = { geo: new THREE.CircleGeometry(0.2, 20), mat: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }) };
  function actorArt(art: StageActorArt) {
    const key = art.kind === "flat" ? art.key : art.url;
    let e = actorTex.get(key);
    if (!e) {
      const img: Promise<HTMLCanvasElement | HTMLImageElement> = art.kind === "flat" ? art.load() : new Promise((ok, no) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = no; im.src = art.url; });
      const made: { got: ActorTex | null; wait: Promise<ActorTex | null> } = { got: null, wait: Promise.resolve(null) };
      made.wait = img.then((im) => {
        const tex = new THREE.Texture(im); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4; tex.needsUpdate = true;
        const k = art.kind === "turn" ? art.pitches.length / art.yaws : 1;
        made.got = { mat: new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide }), aspect: (im.width / im.height) * k };
        return made.got;
      }).catch(() => { actorTex.delete(key); return null; });
      actorTex.set(key, made); e = made;
    }
    return e;
  }
  // ── คนโมเดลจริงขยับได้ (.glb มีกระดูก) — ไฟล์จำไว้ใช้ร่วมกัน · โครงกระดูกแยกต่อคน จังหวะไม่ตรงกัน
  const rigCache = new Map<string, Promise<Three | null>>();
  const rigs: { mixer: Three; dur: number; phase: number; skins: Three[]; ball: Three }[] = [];
  let windy = false;   // มีต้นไม้/ผ้าไหวลม = วาดตลอด
  const seen = new THREE.Frustum(), seenM = new THREE.Matrix4();
  function live() {
    const t = performance.now() / 1000, c = cam(); let any = windy;
    seen.setFromProjectionMatrix(seenM.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    // คนที่อยู่นอกจอไม่ต้องขยับ · ไม่มีใครอยู่ในจอ = ไม่ต้องวาดใหม่
    for (const p of rigs) if (seen.intersectsSphere(p.ball)) { any = true; p.mixer.setTime((t + p.phase) % p.dur); }
    if (any) draw();
  }
  function addRig(a: StageActor, art: { url: string; unit: number }, seq: number) {
    let p = rigCache.get(art.url);
    if (!p) {
      p = loadGltfLoader().then((T) => new Promise<Three | null>((ok) => new T.GLTFLoader().load(art.url, ok, undefined, () => ok(null)))).catch(() => null);
      void p.then((g) => { if (!g) rigCache.delete(art.url); });
      rigCache.set(art.url, p);
    }
    void p.then((gltf) => {
      if (!gltf || seq !== modelSeq) return;
      const body = gltf.scene.clone(true), from: Three[] = [], to: Three[] = [], skins: Three[] = [];
      gltf.scene.traverse((n: Three) => from.push(n)); body.traverse((n: Three) => to.push(n));
      to.forEach((n, i) => {
        n.userData = { ...n.userData, sharedModel: true };
        if (!n.isSkinnedMesh) return;
        const s = from[i].skeleton;
        n.bind(new THREE.Skeleton(s.bones.map((b: Three) => to[from.indexOf(b)]), s.boneInverses), from[i].bindMatrix);
        // ท่าขยับอยู่ในกรอบท่ายืน ×1.4 → นอกจอไม่ต้องวาด
        if (!n.geometry.userData.roomy) { n.geometry.computeBoundingSphere(); n.geometry.boundingSphere.radius *= 1.4; n.geometry.userData.roomy = true; }
        n.castShadow = true; skins.push(n);
      });
      const holder = new THREE.Group(); holder.add(body);
      holder.scale.setScalar(art.unit * a.h); holder.rotation.y = Math.atan2(a.face.x, a.face.y); holder.position.copy(W(a.x, a.y, a.z + 0.02));
      groupFor(a.dragId).add(holder);
      const clip = gltf.animations?.[0];
      if (clip) {
        const mixer = new THREE.AnimationMixer(body); mixer.clipAction(clip).play();
        const phase = ((a.x * 7.3 + a.y * 3.1) % clip.duration + clip.duration) % clip.duration; mixer.setTime(phase);
        rigs.push({ mixer, dur: clip.duration, phase, skins, ball: new THREE.Sphere(W(a.x, a.y, a.z + a.h / 2), a.h * 0.8) });
        if (!stopWind) stopWind = windTicker(live, { el: host });
      }
      render();
    });
  }
  function addActor(a: StageActor, seq: number) {
    if (a.art.kind === "rig") { addRig(a, a.art, seq); return; }
    const g = groupFor(a.dragId), sh = new THREE.Mesh(shade.geo, shade.mat);
    sh.userData.sharedModel = true; sh.rotation.x = -Math.PI / 2; sh.position.copy(W(a.x, a.y, a.z + 0.035)); g.add(sh);
    const put = (t: ActorTex) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(a.h * t.aspect, a.h), t.mat);
      mesh.userData.keepMat = true;
      if (a.pick) { mesh.userData.pick = a.pick; mesh.userData.dragId = a.dragId; pickables.push(mesh); }
      g.add(mesh); actors.push({ mesh, a, frame: "" });
    };
    const e = actorArt(a.art);
    if (e.got) put(e.got); else void e.wait.then((t) => { if (t && seq === modelSeq) { put(t); updateActors(); render(); } });
  }
  /** หันเข้ากล้อง + เลือกภาพตามมุมที่มอง · แผ่นภาพผ่านจุดเท้าพอดี → โต๊ะที่อยู่หน้ากว่าบังได้ถูกต้อง */
  function updateActors() {
    if (!actors.length) return;
    const c = cam(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    for (const o of actors) {
      const { a, mesh } = o, p = W(a.x, a.y, a.z); let foot = 0.985;
      if (a.art.kind === "turn") {
        const { yaws, pitches } = a.art, dx = top ? 0 : c.position.x - p.x, dz = top ? 1 : c.position.z - p.z, dy = top ? 1e6 : c.position.y - p.y;
        const pitch = Math.atan2(dy, Math.hypot(dx, dz)), yaw = Math.atan2(-(dx * a.face.y - dz * a.face.x), dx * a.face.x + dz * a.face.y);
        const col = ((Math.round((yaw / (2 * Math.PI)) * yaws) % yaws) + yaws) % yaws; let row = 0;
        pitches.forEach((v, i) => { if (Math.abs(v - pitch) < Math.abs(pitches[row] - pitch)) row = i; });
        foot = a.art.foot[row];
        const f = `${col}:${row}`;
        if (f !== o.frame) {
          o.frame = f; const u0 = col / yaws, u1 = (col + 1) / yaws, v1 = 1 - row / pitches.length, v0 = 1 - (row + 1) / pitches.length, uv = mesh.geometry.attributes.uv;
          uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0); uv.needsUpdate = true;
        }
      }
      mesh.quaternion.copy(c.quaternion); mesh.position.copy(p).addScaledVector(up, (foot - 0.5) * a.h);
    }
  }
  function clearGroup(g: Three) { for (const c of [...g.children]) { g.remove(c); disposeObj(c); } }
  function clear() { stopRun(); stopWind?.(); stopWind = null; windy = false; for (const p of rigs) { p.mixer.stopAllAction(); for (const s of p.skins) s.skeleton.dispose(); } rigs.length = 0; clearGroup(root); groups.clear(); pickables.length = 0; labelSprites.length = 0; fades.length = 0; actors.length = 0; clearOverlay(); clearMeasure(); }
  function updateFades() {
    if (!fades.length) return;
    const c = persp.position;
    for (const f of fades) {
      const [nx, ny] = FADE_N[f.side];
      const toward = !top && nx * c.x + ny * c.z > 0;   // จุดกลางพื้น = จุดเริ่มพิกัด three
      const op = toward ? 0.12 : f.op;
      const m = (f.obj as { material: { opacity: number; transparent: boolean; depthWrite: boolean } }).material;
      if (m.opacity !== op) { m.opacity = op; m.transparent = op < 1; m.depthWrite = op >= 0.6; }
    }
  }
  function clearMeasure() {
    for (const c of [...measureG.children]) { const i = labelSprites.indexOf(c); if (i >= 0) labelSprites.splice(i, 1); }
    clearGroup(measureG);
  }
  /** วาดเส้นวัดระยะ a→b (เมตร) + ป้ายความยาว */
  function drawMeasure() {
    clearMeasure();
    if (!measure) return;
    const { a, b } = measure;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const z = 0.06;
    const geo = new THREE.BufferGeometry().setFromPoints([W(a.x, a.y, z), W(b.x, b.y, z)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: HIT, depthTest: false, transparent: true }));
    line.renderOrder = 18; measureG.add(line);
    for (const pt of [a, b]) {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), new THREE.MeshBasicMaterial({ color: HIT, depthTest: false, transparent: true }));
      dot.rotation.x = -Math.PI / 2; dot.position.copy(W(pt.x, pt.y, z)); dot.renderOrder = 18; measureG.add(dot);
    }
    const lab = textSprite(`${(Math.round(len * 100) / 100).toLocaleString("th-TH")} ม.`, { color: HIT });
    lab.position.copy(W((a.x + b.x) / 2, (a.y + b.y) / 2, 0.7)); lab.userData.size = 0.6;
    measureG.add(lab); labelSprites.push(lab);
    applyCamera();
  }
  function clearOverlay() { clearGroup(overlay); handleSprites.length = 0; ghost = null; ghostLabel = null; }
  const groupFor = (dragId?: string) => {
    if (!dragId) return root;
    let g = groups.get(dragId);
    if (!g) { g = new THREE.Group(); g.userData.dragId = dragId; root.add(g); groups.set(dragId, g); }
    return g;
  };
  const edges = (geo: Three, color: string, opacity: number) =>
    new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));

  // ลวดลายผิว (ทาสีผนัง): ลายเทาอ่อนบน canvas ครั้งเดียวต่อแบบ · คูณกับสีของกล่อง · ต่อกล่อง = สำเนาที่ตั้งจำนวนซ้ำตามขนาด
  const texBase = new Map<string, Three>();
  const TEX_M: Record<Exclude<StageBox["tex"], "paint" | undefined>, number> = { tile: 0.6, brick: 0.5, wood: 1.2, concrete: 1.5 };   // 1 รูป = กี่เมตร
  function texFor(kind: Exclude<StageBox["tex"], "paint" | undefined>, u: number, v: number): Three {
    let base = texBase.get(kind);
    if (!base) {
      const S = 128, cv = document.createElement("canvas"); cv.width = cv.height = S;
      const g = cv.getContext("2d")!;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, S, S);
      g.strokeStyle = "#9a9a9a"; g.lineWidth = 3;
      if (kind === "tile") { g.strokeRect(1.5, 1.5, S / 2 - 1, S / 2 - 1); g.strokeRect(S / 2 + 1.5, 1.5, S / 2 - 3, S / 2 - 1); g.strokeRect(1.5, S / 2 + 1.5, S / 2 - 1, S / 2 - 3); g.strokeRect(S / 2 + 1.5, S / 2 + 1.5, S / 2 - 3, S / 2 - 3); }
      else if (kind === "brick") {
        const rh = S / 4;
        for (let r = 0; r < 4; r++) { g.fillStyle = r % 2 ? "#e6e6e6" : "#f2f2f2"; g.fillRect(0, r * rh, S, rh); g.beginPath(); g.moveTo(0, r * rh); g.lineTo(S, r * rh); for (let c = (r % 2) * (S / 4); c < S; c += S / 2) { g.moveTo(c, r * rh); g.lineTo(c, (r + 1) * rh); } g.stroke(); }
      } else if (kind === "wood") {
        const pw = S / 6;
        for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? "#ececec" : "#f7f7f7"; g.fillRect(k * pw, 0, pw, S); g.beginPath(); g.moveTo(k * pw, 0); g.lineTo(k * pw, S); g.stroke(); }
        g.strokeStyle = "#cfcfcf"; g.lineWidth = 1; for (let y = 8; y < S; y += 13) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S / 3, y + 4, (2 * S) / 3, y - 4, S, y); g.stroke(); }
      } else {
        // ปูนเปลือย: จุดด่างสุ่มแบบคงที่ (ไม่สุ่มใหม่ทุกครั้ง) + รูแบบหล่อ
        let s = 7; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
        for (let k = 0; k < 260; k++) { const c = 215 + Math.floor(rnd() * 40); g.fillStyle = `rgb(${c},${c},${c})`; g.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 6, 2 + rnd() * 6); }
        g.fillStyle = "#b0b0b0"; for (const [x, y] of [[S * 0.15, S * 0.25], [S * 0.85, S * 0.25], [S * 0.15, S * 0.75], [S * 0.85, S * 0.75]]) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
      }
      base = new THREE.CanvasTexture(cv);
      base.wrapS = base.wrapT = THREE.RepeatWrapping;
      texBase.set(kind, base);
    }
    const t = base.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(0.2, u / TEX_M[kind]), Math.max(0.2, v / TEX_M[kind]));
    return t;
  }

  function addBox(b: StageBox) {
    const geo = new THREE.BoxGeometry(Math.max(b.w, 0.01), Math.max(b.h, 0.01), Math.max(b.d, 0.01));
    const op = b.opacity ?? 1;
    const mat = b.glow
      ? new THREE.MeshBasicMaterial({ color: b.color, transparent: op < 1, opacity: op })
      : new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.7, metalness: 0.05, transparent: op < 1, opacity: op, depthWrite: op >= 0.6, ...(b.tex && b.tex !== "paint" ? { map: texFor(b.tex, Math.max(b.w, b.d), b.h) } : {}) });
    const mesh = new THREE.Mesh(geo, mat);
    if (b.fade) { mat.transparent = true; fades.push({ obj: mesh, side: b.fade, op }); }
    mesh.position.copy(W(b.x + b.w / 2, b.y + b.d / 2, b.z + b.h / 2));
    mesh.castShadow = op > 0.5; mesh.receiveShadow = op > 0.5;
    if (op <= 0) mesh.visible = false;   // มองไม่เห็นแต่ยังกดโดน (raycast ไม่สน visible)
    if (b.pick) { mesh.userData.pick = b.pick; mesh.userData.dragId = b.dragId; pickables.push(mesh); }
    const g = groupFor(b.dragId); g.add(mesh);
    if (b.outline || (b.edges !== false && op > 0)) {
      const line = edges(geo, b.outline === "sel" ? SEL : b.outline === "hit" ? HIT : "#ffffff", b.outline ? 1 : 0.45 * op);
      line.position.copy(mesh.position);
      g.add(line);
    }
  }
  function addPrism(p: StagePrism) {
    // หน้าตัดสามเหลี่ยม (u ขวาง 0-1 · v สูง 0-1) ยืดไปตามแกน axis (t 0-1) · หน้าแบนทุกด้าน (ไม่แชร์จุด)
    const at = (u: number, t: number, v: number) => p.axis === "y" ? W(p.x + u * p.w, p.y + t * p.d, p.z + v * p.h) : W(p.x + t * p.w, p.y + u * p.d, p.z + v * p.h);
    const T: [number, number][] = [[0, 0], [1, 0], [p.peak, 1]];
    const pos: number[] = [];
    const tri = (a: Three, b: Three, c: Three) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    tri(at(...T[0], 0), at(T[1][0], 0, T[1][1]), at(T[2][0], 0, T[2][1]));
    tri(at(T[0][0], 1, T[0][1]), at(T[2][0], 1, T[2][1]), at(T[1][0], 1, T[1][1]));
    for (let i = 0; i < 3; i++) {
      const a = T[i], b = T[(i + 1) % 3];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) continue;
      const a0 = at(a[0], 0, a[1]), b0 = at(b[0], 0, b[1]), a1 = at(a[0], 1, a[1]), b1 = at(b[0], 1, b[1]);
      tri(a0, b0, b1); tri(a0, b1, a1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const op = p.opacity ?? 1;
    const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = op > 0.5; mesh.receiveShadow = op > 0.5;
    if (p.pick) { mesh.userData.pick = p.pick; mesh.userData.dragId = p.dragId; pickables.push(mesh); }
    const g = groupFor(p.dragId); g.add(mesh);
    g.add(edges(geo, "#ffffff", 0.35 * op));
  }
  const rollGeo = new THREE.CylinderGeometry(1, 1, 1, 18);
  function addRolls(list: StageRoll[]) {
    const bucket = new Map<string, StageRoll[]>();
    for (const r of list) { const k = `${r.dragId ?? ""}|${r.pick ?? ""}|${r.opacity ?? 1}|${r.over ? 1 : 0}`; const a = bucket.get(k); if (a) a.push(r); else bucket.set(k, [r]); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
    const AX: Record<StageRoll["axis"], Three> = { z: new THREE.Euler(0, 0, 0), x: new THREE.Euler(0, 0, Math.PI / 2), y: new THREE.Euler(Math.PI / 2, 0, 0) };
    for (const rs of bucket.values()) {
      const op = rs[0].opacity ?? 1;
      const mk = (items: StageRoll[], grow: number, warnMat: boolean) => {
        const mat = warnMat
          ? new THREE.MeshBasicMaterial({ color: "#F08A24", side: THREE.BackSide })
          : new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, metalness: 0, transparent: op < 1, opacity: op, depthWrite: op >= 0.6 });
        const mesh = new THREE.InstancedMesh(rollGeo, mat, items.length);
        items.forEach((r, i) => {
          q.setFromEuler(AX[r.axis]);
          sc.set(r.r * grow, r.len * (warnMat ? 1.02 : 1), r.r * grow);
          m4.compose(W(r.x, r.y, r.z), q, sc);
          mesh.setMatrixAt(i, m4);
          if (!warnMat) mesh.setColorAt(i, col.set(r.color));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = !warnMat && op > 0.5; mesh.receiveShadow = !warnMat && op > 0.5;
        if (rs[0].over) { mat.depthTest = false; mat.transparent = true; mesh.renderOrder = 8; mesh.castShadow = mesh.receiveShadow = false; }
        if (rs[0].pick && !warnMat) { mesh.userData.pick = rs[0].pick; mesh.userData.dragId = rs[0].dragId; pickables.push(mesh); }
        groupFor(rs[0].dragId).add(mesh);
      };
      mk(rs, 1, false);
      const warn = rs.filter((r) => r.warn);
      if (warn.length) mk(warn, 1.12, true);
    }
  }
  function addPlate(p: StagePlate) {
    const geo = new THREE.PlaneGeometry(Math.max(p.w, 0.01), Math.max(p.d, 0.01));
    const op = p.opacity ?? 1;
    const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 1, transparent: op < 1, opacity: op, side: THREE.DoubleSide, depthWrite: op >= 1 });
    const mesh = new THREE.Mesh(geo, mat);
    if (p.fade) { mat.transparent = true; fades.push({ obj: mesh, side: p.fade, op }); }
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(W(p.x + p.w / 2, p.y + p.d / 2, p.z));
    mesh.receiveShadow = true;
    if (p.pick) { mesh.userData.pick = p.pick; mesh.userData.dragId = p.dragId; pickables.push(mesh); }
    const g = groupFor(p.dragId); g.add(mesh);
    if (p.outline) { const l = edges(geo, p.outline === "sel" ? SEL : HIT, 1); l.rotation.x = -Math.PI / 2; l.position.copy(mesh.position); l.position.y += 0.01; g.add(l); }
    if (p.grid) {
      const pts: number[] = [], sub: number[] = [], st = Math.max(0.1, model?.gridStep ?? 1), main = Math.max(1, st);
      const y = p.z + 0.005;
      const isMain = (k: number) => { const q = (k * st) / main; return Math.abs(q - Math.round(q)) < 1e-6; };   // เส้นทุก 1 ม. เข้มกว่าเส้นย่อย
      for (let k = Math.ceil(p.x / st - 1e-6); k * st <= p.x + p.w + 1e-6; k++) { const x = k * st, to = isMain(k) ? pts : sub; const a = W(x, p.y, y), b2 = W(x, p.y + p.d, y); to.push(a.x, a.y, a.z, b2.x, b2.y, b2.z); }
      for (let k = Math.ceil(p.y / st - 1e-6); k * st <= p.y + p.d + 1e-6; k++) { const yy = k * st, to = isMain(k) ? pts : sub; const a = W(p.x, yy, y), b2 = W(p.x + p.w, yy, y); to.push(a.x, a.y, a.z, b2.x, b2.y, b2.z); }
      for (const [v, o] of [[pts, 0.1], [sub, st < 0.2 ? 0.03 : 0.05]] as [number[], number][]) {
        if (!v.length) continue;
        const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
        g.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: o * op })));
      }
    }
  }
  function textSprite(text: string, opt: { color?: string; bg?: string; fs?: number } = {}): Three {
    const fs = opt.fs ?? 44, pad = 14;
    const c = document.createElement("canvas"), ctx = c.getContext("2d")!;
    ctx.font = `500 ${fs}px system-ui, sans-serif`;
    const tw = Math.ceil(ctx.measureText(text).width);
    c.width = tw + pad * 2; c.height = fs + pad * 1.4;
    ctx.font = `500 ${fs}px system-ui, sans-serif`;
    if (opt.bg !== "none") { ctx.fillStyle = opt.bg ?? "rgba(255,255,255,0.88)"; const r = 14; ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(c.width, 0, c.width, c.height, r); ctx.arcTo(c.width, c.height, 0, c.height, r); ctx.arcTo(0, c.height, 0, 0, r); ctx.arcTo(0, 0, c.width, 0, r); ctx.fill(); }
    ctx.fillStyle = opt.color ?? "#2C2C2A"; ctx.textBaseline = "middle"; ctx.fillText(text, pad, c.height / 2 + 2);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 10; sp.userData.aspect = c.width / c.height;
    return sp;
  }
  function addLabel(l: StageLabel) {
    const sp = textSprite(l.text, { color: l.color, bg: l.bg });
    sp.position.copy(W(l.x, l.y, l.z)); sp.userData.size = l.size ?? 0.7;
    if (l.pick) { sp.userData.pick = l.pick; sp.userData.dragId = l.dragId; pickables.push(sp); }
    groupFor(l.dragId ?? (l.own && model?.draggables.some((d) => d.id === l.own) ? l.own : undefined)).add(sp); labelSprites.push(sp);
  }

  // ── จุดจับ (ยืด/หด/หมุน) ───────────────────────────────────────────────────
  function handleSprite(kind: "edge" | "rotate"): Three {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.lineWidth = 7; ctx.strokeStyle = SEL; ctx.fillStyle = "#ffffff";
    if (kind === "edge") { ctx.beginPath(); ctx.rect(10, 10, 44, 44); ctx.fill(); ctx.stroke(); }
    else {
      ctx.beginPath(); ctx.arc(32, 32, 27, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(32, 32, 13, -Math.PI * 0.15, Math.PI * 1.35); ctx.stroke();
      const a = -Math.PI * 0.15, ex = 32 + 13 * Math.cos(a), ey = 32 + 13 * Math.sin(a);
      ctx.fillStyle = SEL; ctx.beginPath(); ctx.moveTo(ex + 7, ey - 1); ctx.lineTo(ex - 3, ey - 8); ctx.lineTo(ex - 2, ey + 6); ctx.closePath(); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 20; sp.userData.px = kind === "rotate" ? (coarse ? 44 : 30) : (coarse ? 26 : 16);
    return sp;
  }
  function drawHandles() {
    clearOverlay();
    // จุดจับยืด/หด + วงหมุน = เฉพาะเครื่องมือ "ปรับขนาด" (เจ้าของสั่งเอาปุ่มหมุนลอยในโหมดเลือกออก 2026-12-04 · หมุนด้วยกดค้างลากวนแทน)
    const h = model?.editable && tool === "resize" ? model.handles : null;
    if (!h) return;
    const z = h.z + 0.03;
    const pos: Record<HandleEdge, [number, number]> = { e: [h.x + h.w, h.y + h.d / 2], w: [h.x, h.y + h.d / 2], n: [h.x + h.w / 2, h.y], s: [h.x + h.w / 2, h.y + h.d] };
    for (const e of h.edges) {
      const sp = handleSprite("edge"); sp.position.copy(W(pos[e][0], pos[e][1], z)); sp.userData.handle = e;
      overlay.add(sp); handleSprites.push(sp);
    }
    if (h.vert) {
      // จุดจับบน/ล่างของหน้าต่าง/ประตู (ลากขึ้นลง)
      const v = h.vert;
      for (const [k, zz] of (v.canSill ? [["vtop", v.top], ["vbot", v.sill]] : [["vtop", v.top]]) as [string, number][]) {
        const sp = handleSprite("edge"); sp.position.copy(W(v.cx, v.cy, zz)); sp.userData.handle = k;
        overlay.add(sp); handleSprites.push(sp);
      }
    }
    if (h.rotate) {
      const sp = handleSprite("rotate"); sp.position.copy(W(h.x + h.w / 2, h.y + h.d / 2, h.z + h.h + 1.15)); sp.userData.handle = "rot";
      overlay.add(sp); handleSprites.push(sp);
    }
    applyCamera();
  }
  let ghost: Three | null = null, ghostLabel: Three | null = null;
  function showGhost(r: StageRect, h: number, z: number, bad?: string | null) {
    const col = bad === undefined ? SEL : PLACE_BAD;
    if (ghost) { overlay.remove(ghost); disposeObj(ghost); }
    if (ghostLabel) { overlay.remove(ghostLabel); disposeObj(ghostLabel); const i = labelSprites.indexOf(ghostLabel); if (i >= 0) labelSprites.splice(i, 1); }
    const geo = new THREE.BoxGeometry(Math.max(r.w, 0.01), Math.max(h, 0.05), Math.max(r.d, 0.01));
    ghost = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true }));
    geo.dispose();
    ghost.renderOrder = 15; ghost.position.copy(W(r.x + r.w / 2, r.y + r.d / 2, z + Math.max(h, 0.05) / 2));
    overlay.add(ghost);
    const fmt = (v: number) => String(Math.round(v * 100) / 100);
    ghostLabel = textSprite(bad === undefined ? `${fmt(r.w)} × ${fmt(r.d)} ${tr("ม.", "m")}` : bad || tr("วางตรงนี้ไม่ได้", "Can\'t go here"), { color: col });
    ghostLabel.position.copy(W(r.x + r.w / 2, r.y + r.d / 2, z + Math.max(h, 0.05) + 0.6)); ghostLabel.userData.size = 0.6;
    overlay.add(ghostLabel); labelSprites.push(ghostLabel);
    applyCamera();
  }

  /** เงากล่อง: ผนังใหม่ทุกด้าน + ประตู (สีส้ม) + พื้นที่ข้างใน + ป้ายขนาด */
  function showBoxGhost(p: StageBoxPreview, h: number) {
    showGhost(p.area, 0.05, 0, p.bad ?? undefined);
    const g: Three = ghost, base = g.position, col = p.bad ? PLACE_BAD : SEL;
    const solid = (r: StageRect, hh: number, color: string, opacity: number, order: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(r.w, 0.01), hh, Math.max(r.d, 0.01)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false }));
      m.renderOrder = order; m.position.copy(W(r.x + r.w / 2, r.y + r.d / 2, hh / 2)).sub(base); g.add(m);
    };
    solid(p.area, 0.02, col, 0.1, 13);
    for (const r of p.rects) solid(r, r.sub ? h * 0.85 : h, r.sub ? HIT : col, r.sub ? 0.75 : 0.38, r.sub ? 15 : 14);
    if (!p.bad && ghostLabel) {
      const pos = ghostLabel.position.clone(); overlay.remove(ghostLabel); disposeObj(ghostLabel);
      const i = labelSprites.indexOf(ghostLabel); if (i >= 0) labelSprites.splice(i, 1);
      ghostLabel = textSprite(p.label, { color: col }); ghostLabel.position.copy(pos); ghostLabel.userData.size = 0.6;
      overlay.add(ghostLabel); labelSprites.push(ghostLabel);
    }
    if (ghostLabel) ghostLabel.position.y += h;
    applyCamera();
  }

  // ── ตีกรอบเลือก (ลากซ้ายบนที่ว่าง · เจ้าของเลือก 2026-12-04) ──
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const boxDiv = document.createElement("div");
  boxDiv.style.cssText = "position:absolute;pointer-events:none;border:1.5px dashed #378ADD;background:rgba(55,138,221,0.10);border-radius:2px;display:none;z-index:6";
  host.appendChild(boxDiv);
  function drawMarquee(d: Extract<Drag, { kind: "marquee" }>) {
    const hr = host.getBoundingClientRect();
    const x0 = Math.min(d.sx, d.x) - hr.left, y0 = Math.min(d.sy, d.y) - hr.top;
    boxDiv.style.display = "block";
    boxDiv.style.left = `${x0}px`; boxDiv.style.top = `${y0}px`;
    boxDiv.style.width = `${Math.abs(d.x - d.sx)}px`; boxDiv.style.height = `${Math.abs(d.y - d.sy)}px`;
    boxDiv.style.borderColor = d.mode === "remove" ? "#E24B4A" : "#378ADD";
  }
  /** ชิ้นที่จุดกลางฐานอยู่ในกรอบ (พิกัดจอ) */
  function idsInMarquee(d: Extract<Drag, { kind: "marquee" }>): string[] {
    const r = el.getBoundingClientRect();
    const x0 = Math.min(d.sx, d.x), x1 = Math.max(d.sx, d.x), y0 = Math.min(d.sy, d.y), y1 = Math.max(d.sy, d.y);
    const out: string[] = [];
    for (const g of model?.draggables ?? []) {
      if (g.id.startsWith("box:")) continue;
      const v = W(g.x + g.w / 2, g.y + g.d / 2, g.z).project(cam());
      if (v.z > 1) continue;
      const px = r.left + ((v.x + 1) / 2) * r.width, py = r.top + ((1 - v.y) / 2) * r.height;
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) out.push(g.id);
    }
    return out;
  }

  // ── กดค้างแล้วลากวน = หมุน (แบบ The Sims) ──
  // ชิ้นหมุนตามทิศเมาส์/นิ้วรอบจุดกลาง ทีละ 90° · วงฟ้า = วางที่เดิมได้ · วงแดง = ชน (ปล่อยแล้วเลื่อนหาที่ว่างใกล้สุด) · Esc / คลิกขวา / นิ้วที่ 2 = ยกเลิก
  const spinG = new THREE.Group(); scene.add(spinG);
  let spinTimer: ReturnType<typeof setTimeout> | 0 = 0;
  let spinLabel: Three | null = null;
  function spinGroups(d: Extract<Drag, { kind: "spin" }> | null) {
    const c = d ? W(d.cx, d.cy, 0) : new THREE.Vector3();
    for (const id of d?.ids ?? []) {
      const g = groups.get(id); if (!g) continue;
      const th = (d ? -d.turns * Math.PI / 2 : 0) + ((g.userData.rest?.th as number | undefined) ?? 0);
      const cos = Math.cos(th), sin = Math.sin(th);
      g.rotation.y = th;
      g.position.set(c.x - (c.x * cos + c.z * sin), 0, c.z - (-c.x * sin + c.z * cos));
    }
  }
  function clearSpin(d?: Extract<Drag, { kind: "spin" }>) {
    for (const id of d?.ids ?? []) { const g = groups.get(id); if (g) restGroup(g); }
    if (spinLabel) { const i = labelSprites.indexOf(spinLabel); if (i >= 0) labelSprites.splice(i, 1); spinLabel = null; }
    clearGroup(spinG);
  }
  function drawSpin(d: Extract<Drag, { kind: "spin" }>) {
    clearSpin(d);
    spinGroups(d);
    const col = d.ok ? SEL : PLACE_BAD;
    const ring = new THREE.Mesh(new THREE.RingGeometry(d.r - 0.07, d.r, 64), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(W(d.cx, d.cy, 0.03)); ring.renderOrder = 18;
    spinG.add(ring);
    spinLabel = textSprite(d.turns ? `↻ ${Math.round(d.turns * 90)}°${d.ok ? "" : " · ชน — ปล่อยแล้วเลื่อนหาที่ว่าง"}` : "ลากวนรอบชิ้นเพื่อหมุน · ปล่อย = วาง", { color: col });
    spinLabel.position.copy(W(d.cx, d.cy - d.r - 0.2, 0.6)); spinLabel.userData.size = 0.5;
    spinG.add(spinLabel); labelSprites.push(spinLabel);
    applyCamera();
  }
  function startSpin(o: Extract<Drag, { kind: "object" }>) {
    const b = o.base;
    const d: Extract<Drag, { kind: "spin" }> = { kind: "spin", sx: o.sx, sy: o.sy, moved: false, id: o.id, ids: o.ids, cx: b.x + b.w / 2, cy: b.y + b.d / 2, r: Math.max(b.w, b.d) / 2 + 0.45, a0: null, turns: 0, ok: true };
    drag = d;
    try { navigator.vibrate?.(12); } catch { /* ไม่รองรับ */ }
    el.style.cursor = "grabbing";
    drawSpin(d);
  }
  function cancelSpin() {
    if (drag?.kind !== "spin") return;
    const d = drag; drag = null; clearSpin(d); render();
    el.style.cursor = "";
  }
  const onKeySpin = (e: KeyboardEvent) => { if (e.key === "Escape" && drag?.kind === "spin") { e.preventDefault(); e.stopPropagation(); cancelSpin(); } };
  window.addEventListener("keydown", onKeySpin, true);

  // ── ถือของติดเมาส์ไปวาง (model.placing · เจ้าของเลือก 2026-12-03 แบบ The Sims) ──
  // เงาเขียว = วางได้ · แดง = ชน/นอกพื้น · ตำแหน่ง/ขนาดจริงให้หน้าคำนวณ (cb.placeAt — ประตูเกาะผนัง ฯลฯ)
  const placeG = new THREE.Group(); scene.add(placeG);
  let placeLast: { x: number; y: number } | null = null;
  // ── พื้นที่ห้ามวางหน้าประตู (เจ้าของเลือกแบบ A 2026-12-28): แดงเฉพาะตอนลาก/ถือของ ภาพปกติไม่รก ──
  const keepG = new THREE.Group(); scene.add(keepG);
  let keepLabels: Three[] = [];
  function drawKeepOut() {
    const had = keepG.children.length;
    for (const l of keepLabels) { const i = labelSprites.indexOf(l); if (i >= 0) labelSprites.splice(i, 1); }
    keepLabels = []; clearGroup(keepG);
    const dragging = drag?.kind === "object" && drag.moved ? drag : null;
    const list = model?.editable && (model.keepOutOn || placing() || dragging) ? (model.keepOut ?? []).filter((r) => !dragging?.ids.includes(r.id)) : [];
    for (const r of list) {
      const geo = new THREE.PlaneGeometry(r.w, r.d), mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: PLACE_BAD, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.copy(W(r.x + r.w / 2, r.y + r.d / 2, 0.025)); mesh.renderOrder = 12; keepG.add(mesh);
      const l = edges(geo, PLACE_BAD, 1); l.rotation.x = -Math.PI / 2; l.position.copy(mesh.position); keepG.add(l);
      const sp = textSprite(r.label, { color: "#A32D2D" }); sp.position.copy(W(r.x + r.w / 2, r.y + r.d / 2, 0.45)); sp.userData.size = 0.42;
      keepG.add(sp); labelSprites.push(sp); keepLabels.push(sp);
    }
    if (had || list.length) applyCamera();
  }
  function clearPlace() { clearGroup(placeG); }
  function drawPlace(cx: number, cy: number) {
    clearPlace();
    const pl = model?.editable ? model.placing : null;
    if (!pl || !cb.placeAt) { render(); return; }
    placeLast = { x: cx, y: cy };
    const r = cb.placeAt(cx, cy, fine);
    cb.onPlaceMove?.(cx, cy);
    if (!r) { render(); return; }
    const h = Math.max(r.h ?? pl.h, 0.05), z = r.z ?? 0;
    const col = r.ok ? PLACE_OK : PLACE_BAD;
    const geo = new THREE.BoxGeometry(Math.max(r.rect.w, 0.02), h, Math.max(r.rect.d, 0.02));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false }));
    const at = W(r.rect.x + r.rect.w / 2, r.rect.y + r.rect.d / 2, z + h / 2);
    mesh.position.copy(at); mesh.renderOrder = 14; placeG.add(mesh);
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true }));
    line.position.copy(at); line.renderOrder = 15; placeG.add(line);
    render();
  }
  /** จุดบนพื้น (เมตรตามผัง) ใต้เมาส์ */
  function floorAt(cx: number, cy: number): { x: number; y: number } | null {
    const p = onPlane(cx, cy, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    return p ? { x: p.x + ox, y: p.z + oy } : null;
  }
  const placing = () => !!(model?.editable && model.placing && tool === "select");

  // ── โหมดแสงจริง ─────────────────────────────────────────────────────────
  const Q = { low: { px: 1, lamps: 10, lampShadow: 0, winShadow: 0, map: 1024 }, mid: { px: 2, lamps: 20, lampShadow: 2, winShadow: 1, map: 2048 }, high: { px: 2, lamps: 32, lampShadow: 6, winShadow: 2, map: 2048 } } as const;
  const REF_LUX = 220;   // ความสว่างที่ภาพดู "พอดี"
  function clearLights() { for (const l of [...lightG.children]) { lightG.remove(l); l.shadow?.map?.dispose(); l.dispose?.(); } }
  function applyQuality(q: StageQuality) {
    if (q === quality && renderer.getPixelRatio() === Math.min(window.devicePixelRatio || 1, Q[q].px)) return;
    quality = q;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q[q].px));
    sun.shadow.mapSize.set(Q[q].map, Q[q].map); sun.shadow.map?.dispose(); sun.shadow.map = null;
    size();
  }
  function applyLighting(m: StageModel) {
    applyQuality(m.quality ?? "mid");
    clearLights();
    const L = m.lighting;
    lit = !!L;
    renderer.physicallyCorrectLights = lit;
    renderer.toneMapping = lit ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = lit ? (Math.PI * 1.5) / REF_LUX : 1;
    if (!L) {
      hemi.intensity = 0.75; hemi.color.set(0xffffff); hemi.groundColor.set(0xd9d6cc); sun.intensity = 0.65; scene.background = null;
      const os = m.outdoorSun;
      if (os) {
        // แดดตามเวลา/วัน/ทิศเหนือ: ตำแหน่งดวงอาทิตย์ = ทิศจริง → เงายาว/สั้นตามมุม · กลางคืน = ฟ้ามืด แสงสลัว
        const span = Math.max(m.area.w, m.area.d, 10), d = span * 2;
        if (os.dir) {
          const el = Math.max(0, os.dir.z);
          sun.position.copy(W(ox + os.dir.x * d, oy + os.dir.y * d, os.dir.z * d)); sun.target.position.set(0, 0, 0);
          sun.intensity = 0.2 + 0.8 * Math.min(1, el * 1.6);
          sun.color.set(el < 0.2 ? 0xffd2a0 : 0xffffff);
          hemi.intensity = 0.45 + 0.3 * Math.min(1, el * 2);
          scene.background = new THREE.Color(el < 0.15 ? 0xf2d4b8 : 0xdfe9f2);
        } else {
          sun.intensity = 0; hemi.intensity = 0.32; hemi.color.set(0xa9b6d6); hemi.groundColor.set(0x3a3f4c);
          scene.background = new THREE.Color(0x1d2230);
        }
      } else sun.color.set(0xffffff);
      if (m.sceneTint === "ocean") {
        // โหมดแพนดอร่า: ฟ้าน้ำทะเลมืด · แสงฟ้าสลัวจากด้านบน · พื้นมืด (ป้าย/แผ่นสีความแน่นยังเห็นชัด)
        hemi.intensity = 0.55; hemi.color.set(0x7fe6ff); hemi.groundColor.set(0x021320);
        sun.intensity = 0.25; sun.color.set(0x9fefff);
        scene.background = new THREE.Color(0x04182a);
      }
      return;
    }
    const q = Q[quality];
    // ไม่มีหลังคา → ปิดแดดส่องทั้งภาพ เหลือแสงรวมทั้งห้อง (lux) + แดดลอดหน้าต่าง + โคมไฟ
    sun.intensity = 0;
    hemi.intensity = Math.max(2, L.indirect); hemi.color.set(L.sun ? 0xf4f7ff : 0xfff2e0); hemi.groundColor.set(0x8a877f);
    scene.background = new THREE.Color(L.outdoor.sky > 1500 ? 0xdfe7ee : L.outdoor.sky > 0 ? 0x9aa6b5 : 0x1d2230);
    const cx = m.area.w / 2, cy = m.area.d / 2;
    const lamps = [...L.lamps].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)).slice(0, q.lamps);
    lamps.forEach((lp, i) => {
      // โคมส่องลง: กระจายแสงแบบ cos (ใกล้เคียงโคมทั่วไป) · ความเข้ม = ลูเมน/π แคนเดลา
      const sp = new THREE.SpotLight(lp.color ? new THREE.Color(lp.color) : 0xfff3e2, lp.lumen / Math.PI, 0, Math.min(1.45, lp.angle ?? 1.45), lp.angle && lp.angle < 1 ? 0.4 : 1, 2);   // สีแสง/มุมกระจายตามชนิดโคม (รอบ ③)
      sp.position.copy(W(lp.x, lp.y, lp.z - 0.05)); sp.target.position.copy(W(lp.x, lp.y, 0));
      if (i < q.lampShadow) { sp.castShadow = true; sp.shadow.mapSize.set(512, 512); sp.shadow.bias = -0.002; sp.shadow.camera.near = 0.2; sp.shadow.camera.far = lp.z + 1; }
      lightG.add(sp); lightG.add(sp.target);
    });
    const s = L.sun;
    if (s && L.outdoor.direct > 0) {
      let k = 0;
      for (const w of L.windows) {
        if (w.nx * s.x + w.ny * s.y >= 0) continue;   // แดดอยู่อีกฝั่ง
        const D = 25, cz = (w.z0 + w.z1) / 2;
        const half = Math.hypot(w.w, w.z1 - w.z0) / 2;
        const sp = new THREE.SpotLight(0xfff1d8, L.outdoor.direct * 0.6 * D * D, 0, Math.atan(half / D) * 1.05, 0.25, 2);
        sp.position.copy(W(w.x + s.x * D, w.y + s.y * D, cz + s.z * D)); sp.target.position.copy(W(w.x, w.y, cz));
        if (k < q.winShadow) { sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024); sp.shadow.bias = -0.001; sp.shadow.camera.near = D - 2; sp.shadow.camera.far = D + 40; }
        lightG.add(sp); lightG.add(sp.target); k++;
        if (k >= 6) break;
      }
    }
  }
  function addHeat(h: StageHeat) {
    const c = document.createElement("canvas"); c.width = h.cols; c.height = h.rows;
    const ctx = c.getContext("2d")!; const img = ctx.createImageData(h.cols, h.rows); img.data.set(h.rgba); ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.magFilter = THREE.LinearFilter;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h.w, h.d), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.copy(W(h.x + h.w / 2, h.y + h.d / 2, 0.03)); mesh.renderOrder = 2;
    root.add(mesh);
  }

  // ── เส้นทาง (Workflow): แถบบนพื้น + ลูกศร + กล่องวิ่ง ──
  let runners: { mesh: Three; pts: Three[]; at: number[]; len: number; off: number }[] = [];
  let runRaf = 0, runLast = 0, runT = 0;
  const RUN_SPEED = 1.6;   // เมตร/วินาที บนจอ
  const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function placeRunners() {
    for (const r of runners) {
      const d = (runT * RUN_SPEED + r.off) % r.len; let k = 1; while (k < r.at.length - 1 && r.at[k] < d) k++;
      const a = r.at[k - 1], f = (d - a) / Math.max(1e-6, r.at[k] - a);
      r.mesh.position.lerpVectors(r.pts[k - 1], r.pts[k], Math.min(1, f)); r.mesh.position.y += 0.22;
    }
  }
  // ~30 ภาพ/วินาที พอลื่นและไม่กินเครื่อง · ไม่มีกล่องวิ่ง = ไม่มีลูปเลย
  function runTick(t: number) {
    runRaf = requestAnimationFrame(runTick);
    if (t - runLast < 32) return;
    runT += Math.max(0, Math.min(0.1, (t - runLast) / 1000)); runLast = t;
    placeRunners(); render();
  }
  function stopRun() { if (runRaf) cancelAnimationFrame(runRaf); runRaf = 0; runners = []; }
  function addPath(p: StagePath) {
    const pts: Three[] = p.pts.map((q) => W(q.x, q.y, q.z + 0.06)), w = p.width ?? 0.16;
    const mat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color), transparent: !!p.dim, opacity: p.dim ? 0.45 : 1, toneMapped: false });
    const at = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = a.distanceTo(b) as number; at.push(at[i - 1] + L); if (L < 0.02) continue;
      const dir = b.clone().sub(a).normalize(), bar = new THREE.Mesh(new THREE.BoxGeometry(L, 0.03, w), mat());
      bar.position.copy(a).lerp(b, 0.5); bar.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir); root.add(bar);
      const joint = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.03, 12), mat()); joint.position.copy(b); root.add(joint);
      if (p.dim || L < 0.7) continue;
      for (let d = Math.min(L / 2, 1.5); d < L; d += 3) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(w * 1.3, w * 3, 10), mat());
        c.position.copy(a).addScaledVector(dir, d); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); root.add(c);
      }
    }
    const len = at[at.length - 1];
    if (p.run && !calm && len > 0.5) {
      const n = Math.max(1, Math.min(12, Math.round(len / 6)));
      for (let i = 0; i < n; i++) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.2), new THREE.MeshStandardMaterial({ color: "#D4537E" }));
        root.add(mesh); runners.push({ mesh, pts, at, len, off: (len / n) * i });
      }
    }
  }

  let modelSeq = 0;
  function setModel(m: StageModel) {
    model = m; modelSeq++;
    // พื้นที่ขยาย/หดในที่เดิม (เช่น เข้าโหมดจัดผัง = มีที่พักชั้นวางเพิ่มข้างตึก) → เลื่อนกล้องตามจุดกลางใหม่ ภาพบนจอไม่ขยับ
    const nox = m.area.w / 2, noy = m.area.d / 2;
    if (m.viewKey === viewKey) { orbit.target.x += ox - nox; orbit.target.z += oy - noy; }
    ox = nox; oy = noy;
    clear();
    m.plates.forEach(addPlate); m.boxes.forEach(addBox); (m.prisms ?? []).forEach(addPrism); addRolls(m.rolls ?? []); m.labels.forEach(addLabel);
    (m.paths ?? []).forEach(addPath);
    if (runners.length) { placeRunners(); runLast = performance.now(); runRaf = requestAnimationFrame(runTick); }
    for (const ms of m.meshes ?? []) addMesh(ms, modelSeq);
    for (const a of m.actors ?? []) addActor(a, modelSeq);
    for (const dg of m.draggables) {
      if (!dg.ang) continue;
      const g = groupFor(dg.id), th = -dg.ang * Math.PI / 180, c = W(dg.x + dg.w / 2, dg.y + dg.d / 2, 0);
      const cos = Math.cos(th), sin = Math.sin(th);
      g.userData.rest = { th, px: c.x - (c.x * cos + c.z * sin), pz: c.z - (-c.x * sin + c.z * cos) };
      restGroup(g);
    }
    const span = Math.max(m.area.w, m.area.d, 10);
    sun.position.set(span * 0.6, span * 1.2 + m.area.h, span * 0.4); sun.target.position.set(0, 0, 0);
    const sc = sun.shadow.camera; sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 0.5; sc.far = span * 4 + m.area.h * 2; sc.updateProjectionMatrix();
    applyLighting(m);
    if (m.heat) addHeat(m.heat);
    drawHandles();
    // ถือของอยู่: วาดเงาที่ตำแหน่งล่าสุด (หมุน R / แบบจำลองเปลี่ยน = เงาตามทันที) · เริ่มถือ = กลางพื้น (มือถือแตะพื้นเพื่อย้าย)
    if (m.editable && m.placing) { const at = placeLast ?? m.placing.at ?? { x: m.area.w / 2, y: m.area.d / 2 }; drawPlace(at.x, at.y); }
    else { placeLast = null; clearPlace(); }
    drawKeepOut();
    el.style.cursor = placing() ? "crosshair" : el.style.cursor === "crosshair" && tool === "select" ? "" : el.style.cursor;
    if (m.viewKey !== viewKey) { viewKey = m.viewKey; measure = null; stopZoom(); fitCamera(); } else { drawMeasure(); applyCamera(); }
  }

  // ── เมาส์/นิ้ว ────────────────────────────────────────────────────────────
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pointers = new Map<number, { x: number; y: number }>();
  type Drag =
    | { kind: "orbit" | "pan"; sx: number; sy: number; moved: boolean; theta: number; phi: number; target: Three; pick: string | null; shift: boolean; place?: "mouse" | "touch"; cancel?: boolean; grab?: Three | null }
    | { kind: "marquee"; sx: number; sy: number; moved: boolean; x: number; y: number; mode: "replace" | "add" | "remove"; pick: string | null; shift: boolean }
    | { kind: "object"; sx: number; sy: number; moved: boolean; id: string; ids: string[]; start: Three; plane: Three; base: StageDraggable; nx: number; ny: number; /** ช่องล่าสุดที่ตรวจแล้ว */ tx?: number; ty?: number; pick: string | null; shift: boolean }
    | { kind: "resize"; sx: number; sy: number; moved: boolean; edge: HandleEdge; start: Three; plane: Three; h: StageHandles; last: StageRect }
    | { kind: "vresize"; sx: number; sy: number; moved: boolean; which: "top" | "bot"; plane: Three; h: StageHandles; sill: number; top: number }
    | { kind: "rotate"; sx: number; sy: number; moved: boolean; id: string }
    | { kind: "spin"; sx: number; sy: number; moved: boolean; id: string; ids: string[]; cx: number; cy: number; r: number; a0: number | null; turns: number; ok: boolean }
    | { kind: "measure"; sx: number; sy: number; moved: boolean; a: { x: number; y: number }; last: StageRect | null }
    | { kind: "wall"; sx: number; sy: number; moved: boolean; a: { x: number; y: number }; last: StageRect | null; rail: boolean; b?: string; step?: number; box?: { x: number; y: number } | null }
    | { kind: "ftool"; sx: number; sy: number; moved: boolean; a: { x: number; y: number }; last: StageRect | null; tool: "erase" | "paint"; tap: { x: number; y: number }; pick: string | null }
    | { kind: "pinch"; dist: number; radius: number; mid: { x: number; y: number }; target: Three; grab?: Three | null };
  let drag: Drag | null = null;

  function setRay(cx: number, cy: number) {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam());
  }
  function hitAt(cx: number, cy: number): Three | null {
    setRay(cx, cy);
    const hits = ray.intersectObjects(pickables, false);
    const pk = (h?: Three) => String(h?.object.userData.pick ?? "");
    const dot = pk(hits[0]).startsWith("h:") ? undefined : hits.find((h: Three) => pk(h).startsWith("hs:"));   // จุดรอบโต๊ะวาดทับของที่บัง → กดติดด้วย
    return (hits.find((h: Three) => h.object.isSprite) ?? dot ?? hits[0])?.object ?? null;   // ป้ายวาดทับทุกอย่าง → กดโดนก่อน
  }
  function handleAt(cx: number, cy: number): Three | null {
    if (!handleSprites.length) return null;
    setRay(cx, cy);
    return ray.intersectObjects(handleSprites, false)[0]?.object ?? null;
  }
  function onPlane(cx: number, cy: number, plane: Three): Three | null {
    setRay(cx, cy);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, p) ? p : null;
  }
  const pinchState = () => {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  /** ชิ้นที่วาดเอียง (ติดล้อ · ang) = หมุนรอบจุดกลางค้างไว้ · ลาก/ยกเลิกหมุน = กลับท่านี้ */
  function restGroup(g: Three, dx = 0, dy = 0) {
    const r = g.userData.rest as { th: number; px: number; pz: number } | undefined;
    g.rotation.y = r?.th ?? 0;
    g.position.set((r?.px ?? 0) + dx, 0, (r?.pz ?? 0) + dy);
  }
  const moveGroups = (ids: string[], dx: number, dy: number) => { for (const id of ids) { const g = groups.get(id); if (g) restGroup(g, dx, dy); } };

  function onDown(e: PointerEvent) {
    stopZoom();
    hoverOff();
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (spinTimer) { clearTimeout(spinTimer); spinTimer = 0; }
    if (pointers.size === 2) {
      if (drag?.kind === "spin") { clearSpin(drag); render(); }
      if (drag?.kind === "object") { moveGroups(drag.ids, 0, 0); drawHandles(); cb.onDragMove?.(null, 0, 0); }
      if (drag?.kind === "resize") { drawHandles(); cb.onDragMove?.(null, 0, 0); }
      if (drag?.kind === "wall") drawHandles();   // กำลังวาดแล้วแตะนิ้วที่ 2 = เปลี่ยนเป็นซูม ล้างเงาผนัง
      hideAim();
      const s = pinchState(); drag = { kind: "pinch", dist: s.dist, radius: orbit.radius, mid: s.mid, target: orbit.target.clone(), grab: groundAt(s.mid.x, s.mid.y) }; drawKeepOut(); return;
    }
    if (pointers.size > 2) return;
    // ถือของ: คลิกขวา = ยกเลิก · กดแล้วลาก = หมุน/เลื่อนมุมมองเหมือนเดิม · กดแล้วปล่อย = วาง (เมาส์) / ย้ายเงา (นิ้ว)
    if (e.button === 1) e.preventDefault();   // ปุ่มลูกกลิ้ง: กันเบราว์เซอร์เลื่อนหน้าเอง
    if (placing()) {
      // ถือของ: คลิกขวา = ยกเลิก · ลากขวา = หมุน · ลากซ้าย/ลูกกลิ้ง = เลื่อน (นิ้ว: 1 นิ้วหมุน) · คลิก/แตะ = วาง
      const base = { sx: e.clientX, sy: e.clientY, moved: false, theta: orbit.theta, phi: orbit.phi, target: orbit.target.clone(), pick: null, shift: e.shiftKey };
      if (e.button === 2) { drag = { ...base, kind: top ? "pan" : "orbit", cancel: true }; return; }
      const touch = e.pointerType !== "mouse";
      drag = { ...base, kind: e.button === 1 || (!touch && e.button === 0) || top ? "pan" : "orbit", place: touch ? "touch" : "mouse" };
      if (e.button === 1) drag.place = undefined;
      return;
    }
    // จุดจับก่อน (อยู่บนสุดเสมอ)
    // วัดระยะ / วาดผนัง: กดที่พื้นแล้วลาก
    if (e.button === 0 && (tool === "measure" || ((tool === "wall" || tool === "rail") && model?.editable))) {
      const p = onPlane(e.clientX, e.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
      if (p) {
        const a = tool === "measure" ? { x: Math.round((p.x + ox) * 20) / 20, y: Math.round((p.z + oy) * 20) / 20 } : model?.drawCell ? { x: p.x + ox, y: p.z + oy } : { x: snapV(p.x + ox), y: snapV(p.z + oy) };
        drag = tool === "measure" ? { kind: "measure", sx: e.clientX, sy: e.clientY, moved: false, a, last: null } : { kind: "wall", sx: e.clientX, sy: e.clientY, moved: false, a, last: null, rail: tool === "rail" };
        if (tool !== "measure") { fine = e.altKey && !!model?.fineStep; showCell(cellPick(a.x, a.y, true)); }
        return;
      }
    }
    // ยางลบ / ถังสี: แตะ = ชิ้น/จุดที่แตะ · ลาก = แนวผนัง (ยางลบ) หรือสี่เหลี่ยม (ถังสี)
    if (e.button === 0 && (tool === "erase" || tool === "paint") && model?.editable) {
      const p = onPlane(e.clientX, e.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
      setRay(e.clientX, e.clientY);
      const h0 = ray.intersectObjects(pickables, false)[0];
      const pick = (h0?.object.userData.pick as string | undefined) ?? null;
      const at = h0 && tool === "erase" ? h0.point : p;
      if (p || at) {
        const base = p ?? at!;
        drag = { kind: "ftool", sx: e.clientX, sy: e.clientY, moved: false, a: { x: snapV(base.x + ox), y: snapV(base.z + oy) }, last: null, tool, tap: { x: (at ?? base).x + ox, y: (at ?? base).z + oy }, pick };
        return;
      }
    }
    const hd = e.button === 0 && model?.editable && tool === "resize" && model.handles ? handleAt(e.clientX, e.clientY) : null;
    if (hd && model?.handles) {
      const h = model.handles;
      if (hd.userData.handle === "rot") { drag = { kind: "rotate", sx: e.clientX, sy: e.clientY, moved: false, id: h.id }; return; }
      if ((hd.userData.handle === "vtop" || hd.userData.handle === "vbot") && h.vert) {
        // ระนาบตั้งผ่านกลางช่อง หันหาภาพ (ลากขึ้นลงบนจอ = สูงขึ้นลง)
        const c = W(h.vert.cx, h.vert.cy, 0), cp = cam().position;
        const n = new THREE.Vector3(cp.x - c.x, 0, cp.z - c.z);
        if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n.normalize(), c);
        drag = { kind: "vresize", sx: e.clientX, sy: e.clientY, moved: false, which: hd.userData.handle === "vtop" ? "top" : "bot", plane, h, sill: h.vert.sill, top: h.vert.top };
        return;
      }
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.z);
      const start = onPlane(e.clientX, e.clientY, plane);
      if (start) { drag = { kind: "resize", sx: e.clientX, sy: e.clientY, moved: false, edge: hd.userData.handle as HandleEdge, start, plane, h, last: { x: h.x, y: h.y, w: h.w, d: h.d } }; return; }
    }
    const hit = hitAt(e.clientX, e.clientY);
    const pick = (hit?.userData.pick as string | undefined) ?? null;
    const dragId = hit?.userData.dragId as string | undefined;
    const base0 = dragId ? model?.draggables.find((d) => d.id === dragId) : undefined;
    const base = base0 && (model?.editable || base0.free) ? base0 : undefined;
    if (base && e.button === 0 && tool === "select") {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -base.z);
      const start = onPlane(e.clientX, e.clientY, plane);
      const ids = model?.group && model.group.length > 1 && model.group.includes(base.id) ? model.group : [base.id, ...(base.carry ?? [])];
      if (start) {
        const o: Extract<Drag, { kind: "object" }> = { kind: "object", sx: e.clientX, sy: e.clientY, moved: false, id: base.id, ids, start, plane, base, nx: base.x, ny: base.y, pick, shift: e.shiftKey };
        drag = o;
        // กดค้างครึ่งวินาทีโดยไม่ขยับ = เข้าโหมดหมุน (ชิ้นเดียว · หน้าบอกว่าหมุนได้)
        if (ids.length === 1 && cb.canSpin?.(base.id)) spinTimer = setTimeout(() => { spinTimer = 0; if (drag === o && !o.moved && pointers.size === 1) startSpin(o); }, 450);
        else if (e.pointerType !== "mouse") longPressMenu(o);
        return;
      }
    }
    // เมาส์ (เจ้าของเลือก 2026-12-04): ซ้ายบนที่ว่าง = ตีกรอบเลือก (จัดผัง) / เลื่อนภาพ (ดูของ) · ขวา = หมุน · ลูกกลิ้งกดลาก = เลื่อน
    // นิ้ว: 1 นิ้ว = หมุนเหมือนเดิม · เครื่องมือ "ตีกรอบ" = 1 นิ้วลากเป็นกรอบ · มือ (H) / หมุน (O) ยังใช้ได้
    const touch = e.pointerType !== "mouse";
    if (e.button === 0 && model?.boxSelect && (tool === "box" || (tool === "select" && !touch))) {
      drag = { kind: "marquee", sx: e.clientX, sy: e.clientY, moved: false, x: e.clientX, y: e.clientY, mode: e.ctrlKey || e.metaKey ? "remove" : e.shiftKey ? "add" : "replace", pick, shift: e.shiftKey };
      return;
    }
    let pan: boolean;
    if (e.button === 1) pan = true;
    else if (e.button === 2) pan = top;
    else if (tool === "hand") pan = true;
    else if (tool === "orbit") pan = top;
    else pan = top || (!touch && !model?.boxSelect);   // เมาส์ซ้ายนอกโหมดตีกรอบ (ดูของ / ภาพรวมตึก) = เลื่อนภาพ
    drag = { kind: pan ? "pan" : "orbit", sx: e.clientX, sy: e.clientY, moved: false, theta: orbit.theta, phi: orbit.phi, target: orbit.target.clone(), pick, shift: e.shiftKey };
    if (touch) longPressMenu(drag);
  }
  /** นิ้วกดค้างโดยไม่ขยับ = เมนูคลิกขวา (ใช้ตัวจับเวลาเดียวกับกดค้างหมุน → ขยับนิ้ว/นิ้วที่ 2/ยกนิ้ว = ยกเลิกเอง) */
  function longPressMenu(o: Extract<NonNullable<Drag>, { kind: "orbit" | "pan" | "object" }>) {
    if (!cb.onContext) return;
    spinTimer = setTimeout(() => {
      spinTimer = 0;
      if (drag !== o || o.moved || pointers.size !== 1) return;
      if (!cb.onContext?.(o.pick, o.sx, o.sy, floorAt(o.sx, o.sy))) return;   // หน้าไม่มีเมนู = กดค้างทำงานเดิม
      if (o.kind === "object") moveGroups(o.ids, 0, 0);
      drag = null;
    }, 500);
  }
  function resizeRect(d: Extract<Drag, { kind: "resize" }>, dx: number, dy: number): StageRect {
    const { h } = d; const min = h.min;
    let { x, y, w, d: dd } = { x: h.x, y: h.y, w: h.w, d: h.d };
    if (d.edge === "e") w = Math.max(min, snapV(h.x + h.w + dx) - h.x);
    if (d.edge === "w") { const l = Math.min(snapV(h.x + dx), h.x + h.w - min); x = l; w = h.x + h.w - l; }
    if (d.edge === "s") dd = Math.max(min, snapV(h.y + h.d + dy) - h.y);
    if (d.edge === "n") { const t = Math.min(snapV(h.y + dy), h.y + h.d - min); y = t; dd = h.y + h.d - t; }
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    return { x: r3(x), y: r3(y), w: r3(w), d: r3(dd) };
  }
  // เมาส์ลอยเหนือชิ้น → ชื่อ/จำนวน (ข้อ 5) · ยิงเส้นหาชิ้นสูงสุดเฟรมละครั้ง
  let hoverRaf = 0, hoverAt: { x: number; y: number } | null = null, hoverPick: string | null = null;
  function hoverOff() {
    hoverAt = null;
    if (hoverPick != null) { hoverPick = null; cb.onHover?.(null, 0, 0); }
  }
  function hoverTick() {
    hoverRaf = 0;
    const at = hoverAt; if (!at || !cb.onHover) return;
    const pick = (hitAt(at.x, at.y)?.userData.pick as string | undefined) ?? null;
    hoverPick = pick;
    cb.onHover(pick, at.x, at.y);
  }
  const onLeave = () => { hoverOff(); if (!drag) showCell(null); };
  function onMove(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) {
      // ถือของ + เมาส์ลอยอยู่ (ไม่ได้กด) = เงาตามเมาส์
      if (placing() && e.pointerType === "mouse") { fine = e.altKey && !!model?.fineStep; const f = floorAt(e.clientX, e.clientY); if (f) drawPlace(f.x, f.y); }
      if (!placing() && e.pointerType === "mouse" && e.buttons === 0 && (tool === "wall" || tool === "rail") && model?.editable && model.drawCell) {
        fine = e.altKey && !!model.fineStep;
        const f = onPlane(e.clientX, e.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
        showCell(f ? cellPick(f.x + ox, f.z + oy, false) : null);
      }
      if (!placing() && e.pointerType === "mouse" && e.buttons === 0 && cb.onHover) { hoverAt = { x: e.clientX, y: e.clientY }; if (!hoverRaf) hoverRaf = requestAnimationFrame(hoverTick); }
      return;
    }
    if (hoverAt || hoverPick != null) hoverOff();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    if (drag.kind === "pinch") {
      if (pointers.size < 2) return;
      const s = pinchState();
      orbit.radius = Math.min(400, Math.max(3, drag.radius * (drag.dist / Math.max(s.dist, 1))));
      applyCamera();
      if (!grabPan(drag, s.mid.x, s.mid.y)) { panBy(s.mid.x - drag.mid.x, s.mid.y - drag.mid.y, drag.target); applyCamera(); }
      return;
    }
    if (drag.kind === "spin") {
      if (e.buttons & 2) { cancelSpin(); return; }   // กดคลิกขวาระหว่างหมุน = ยกเลิก
      const p = onPlane(e.clientX, e.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
      if (!p) return;
      const lx = p.x + ox, ly = p.z + oy;
      if (drag.a0 == null) { if (Math.hypot(lx - drag.cx, ly - drag.cy) < 0.2) return; drag.a0 = Math.atan2(ly - drag.cy, lx - drag.cx); return; }
      const deg = (Math.atan2(ly - drag.cy, lx - drag.cx) - drag.a0) * 180 / Math.PI;
      const st = e.shiftKey && (model?.spinStep ?? 90) < 90 ? 1 : (model?.spinStep ?? 90);   // ติดล้อ: Shift = หมุนอิสระทีละ 1°
      const t = ((((Math.round(deg / st) * st) % 360) + 360) % 360) / 90;
      if (Math.abs(t - drag.turns) > 1e-9) { drag.turns = t; drag.moved = true; drag.ok = (st === 90 && t % 2 === 0) || (cb.spinFits?.(drag.id, t) ?? true); drawSpin(drag); }
      return;
    }
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (spinTimer) { clearTimeout(spinTimer); spinTimer = 0; }
    const began = !drag.moved && drag.kind === "object"; fine = e.altKey && !!model?.fineStep;
    drag.moved = true;
    if (began) drawKeepOut();
    if (drag.kind === "marquee") { drag.x = e.clientX; drag.y = e.clientY; drawMarquee(drag); return; }
    if (drag.kind === "orbit") {
      orbit.theta = drag.theta + dx * 0.008;
      orbit.phi = Math.min(1.45, Math.max(0.12, drag.phi - dy * 0.006));
      applyCamera();
    } else if (drag.kind === "pan") {
      if (drag.grab === undefined) drag.grab = groundAt(drag.sx, drag.sy);   // จุดที่กด (กล้องยังไม่ขยับ)
      if (!grabPan(drag, e.clientX, e.clientY)) { panBy(dx, dy, drag.target); applyCamera(); }
    } else if (drag.kind === "object") {
      const p = onPlane(e.clientX, e.clientY, drag.plane);
      if (!p) return;
      // ชิ้นลอยตามเมาส์ตลอด (2026-12-28 เดิมกระโดดทีละช่องและค้างเมื่อผ่านจุดที่วางไม่ได้) · กรอบน้ำเงิน = จะลงตรงไหน · กรอบแดง = ตรงนี้วางไม่ได้ + เหตุผล
      const fx = drag.base.x + (p.x - drag.start.x), fy = drag.base.y + (p.z - drag.start.z);
      let nx = snapV(fx), ny = snapV(fy), stick = false;
      if (cb.constrainDrag) { const c = cb.constrainDrag(drag.id, fx, fy, fine); if (!c) return; nx = c.x; ny = c.y; stick = !!c.stick; }
      if (drag.tx === undefined || Math.abs(nx - drag.tx) > EPS || Math.abs(ny - (drag.ty ?? 0)) > EPS) {
        drag.tx = nx; drag.ty = ny;
        const g = drag.base, same = Math.abs(nx - g.x) < EPS && Math.abs(ny - g.y) < EPS;
        const ok = same || cb.canPlace(drag.id, nx, ny);
        if (ok) { drag.nx = nx; drag.ny = ny; cb.onDragMove?.(drag.id, nx, ny); if (stick) moveGroups(drag.ids, nx - g.x, ny - g.y); }
        if (!stick || !ok) showGhost({ x: nx, y: ny, w: g.w, d: g.d }, 0.06, g.z ?? 0, ok ? undefined : cb.blockedWhy?.(drag.id, nx, ny) ?? null);
        else drawHandles();
      }
      if (!stick) moveGroups(drag.ids, fx - drag.base.x, fy - drag.base.y);
      el.style.cursor = "grabbing"; render();
    } else if (drag.kind === "ftool") {
      const p = onPlane(e.clientX, e.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
      if (!p) return;
      const b = { x: snapV(p.x + ox), y: snapV(p.z + oy) }, a = drag.a;
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      const r = drag.tool === "erase" ? wallRect(a, b, 0.3)
        : { x: r3(Math.min(a.x, b.x)), y: r3(Math.min(a.y, b.y)), w: r3(Math.max(0.5, Math.abs(b.x - a.x))), d: r3(Math.max(0.5, Math.abs(b.y - a.y))) };
      drag.last = r;
      showGhost(r, drag.tool === "erase" ? 1.3 : 0.05, 0);
    } else if (drag.kind === "measure" || drag.kind === "wall") {
      const p = onPlane(e.clientX, e.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
      if (!p) return;
      const bx = p.x + ox, by = p.z + oy;
      if (drag.kind === "measure") {
        measure = { a: drag.a, b: { x: Math.round(bx * 20) / 20, y: Math.round(by * 20) / 20 } };
        drawMeasure();
      } else {
        const cell = cellPick(bx, by, true), step = snapStep(), kind = drag.rail ? "rail" as const : "wall" as const;
        const b = cell ? { x: bx, y: by } : { x: snapV(bx), y: snapV(by) }, key = cell ? `${cell.x},${cell.y},${step},${e.shiftKey}` : `${b.x},${b.y},${e.shiftKey}`;
        if (cell && e.pointerType !== "mouse") { const hr = host.getBoundingClientRect(); const hz = Math.abs(bx - drag.a.x) >= Math.abs(by - drag.a.y); magAt = { x: drag.box || hz ? bx : drag.a.x, y: drag.box || !hz ? by : drag.a.y, cx: e.clientX - hr.left, cy: e.clientY - hr.top }; render(); }   // เส้นตรง = ส่องปลายผนัง ไม่ใช่ใต้นิ้ว
        if (drag.b === key) return;   // ยังอยู่ช่องเดิม = ภาพเดิม ไม่ต้องวาดใหม่
        drag.b = key; drag.step = step;
        const pv = cb.boxDraw?.(drag.a, b, kind, e.shiftKey, step) ?? null;
        drag.box = pv ? b : null;
        const r = (cell && cb.drawLine?.(drag.a, b, kind, step)) || wallRect(drag.a, b, drag.rail ? DRAW_RAIL_T : DRAW_WALL_T);
        drag.last = r;
        if (cell) {
          // แถวช่องที่กำลังวาด (เส้น) · กล่องมีพื้นสีของตัวเองแล้ว
          const c0 = cellPick(drag.a.x, drag.a.y, true)!, hz = Math.abs(b.x - drag.a.x) >= Math.abs(b.y - drag.a.y);
          const x0 = Math.min(c0.x, cell.x), y0 = Math.min(c0.y, cell.y);
          showCell(pv ? cell : hz ? { x: x0, y: c0.y, w: Math.max(c0.x + c0.w, cell.x + cell.w) - x0, d: c0.d } : { x: c0.x, y: y0, w: c0.w, d: Math.max(c0.y + c0.d, cell.y + cell.d) - y0 });
        }
        if (pv) showBoxGhost(pv, drag.rail ? 1 : 1.2);
        else showGhost(r, drag.rail ? 1 : 1.2, 0);
      }
    } else if (drag.kind === "vresize") {
      const v = drag.h.vert!;
      const pt = onPlane(e.clientX, e.clientY, drag.plane);
      if (!pt) return;
      const z = Math.round(Math.max(0, Math.min(v.maxTop, pt.y)) * 20) / 20;   // ปัดทีละ 5 ซม.
      if (drag.which === "top") drag.top = Math.max(drag.sill + v.minH, Math.min(v.maxTop, z));
      else drag.sill = Math.max(0, Math.min(drag.top - v.minH, z));
      const r = drag.h;
      showGhost({ x: r.x, y: r.y, w: r.w, d: r.d }, drag.top - drag.sill, drag.sill);
      if (ghostLabel) { overlay.remove(ghostLabel); const i = labelSprites.indexOf(ghostLabel); if (i >= 0) labelSprites.splice(i, 1); }
      ghostLabel = textSprite(v.canSill ? `ขอบล่าง ${drag.sill.toFixed(2)} · สูง ${(drag.top - drag.sill).toFixed(2)} ม.` : `สูง ${drag.top.toFixed(2)} ม.`, { color: SEL });
      ghostLabel.position.copy(W(v.cx, v.cy, drag.top + 0.5)); ghostLabel.userData.size = 0.5;
      overlay.add(ghostLabel); labelSprites.push(ghostLabel);
      applyCamera();
    } else if (drag.kind === "resize") {
      const p = onPlane(e.clientX, e.clientY, drag.plane);
      if (!p) return;
      const r = resizeRect(drag, p.x - drag.start.x, p.z - drag.start.z);
      const l = drag.last;
      if ((r.x !== l.x || r.y !== l.y || r.w !== l.w || r.d !== l.d) && (cb.canResize?.(drag.h.id, r) ?? true)) {
        drag.last = r;
        showGhost(r, drag.h.h, drag.h.z);
      }
    }
  }
  /** กรอบผนังจากจุดเริ่ม → จุดปล่อย: แนวที่ลากมากกว่า · ยาวอย่างน้อย 0.5 ม. · หนา DRAW_WALL_T (กึ่งกลางที่จุดเริ่ม) */
  function wallRect(a: { x: number; y: number }, b: { x: number; y: number }, T = DRAW_WALL_T): StageRect {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const horiz = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    if (horiz) { const x0 = Math.min(a.x, b.x), len = Math.max(0.5, Math.abs(b.x - a.x)); return { x: r3(x0), y: r3(a.y - T / 2), w: r3(len), d: T }; }
    const y0 = Math.min(a.y, b.y), len = Math.max(0.5, Math.abs(b.y - a.y));
    return { x: r3(a.x - T / 2), y: r3(y0), w: T, d: r3(len) };
  }
  /** จุดบนพื้น (y = 0) ใต้เมาส์/นิ้ว ตามกล้องตอนนี้ */
  function groundAt(cx: number, cy: number): Three | null {
    cam().updateMatrixWorld();
    const p = onPlane(cx, cy, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    return p && p.distanceTo(orbit.target) < orbit.radius * 6 ? p : null;
  }
  /** เลื่อนแบบ "จับพื้นลาก" (เจ้าของขอ 2026-12-05): จุดบนพื้นที่กดไว้ติดอยู่ใต้เมาส์/นิ้วตลอด · ได้ = true (มองเกือบขนานพื้น = ใช้แบบเดิม) */
  function grabPan(d: { grab?: Three | null }, cx: number, cy: number): boolean {
    if (!d.grab) return false;
    const p = groundAt(cx, cy);
    if (!p) return false;
    orbit.target.x += d.grab.x - p.x; orbit.target.z += d.grab.z - p.z;
    applyCamera(); cam().updateMatrixWorld();
    return true;
  }
  function panBy(dx: number, dy: number, from: Three) {
    if (top) {
      const k = viewH() / Math.max(host.clientHeight, 1);
      orbit.target.set(from.x - dx * k, from.y, from.z - dy * k);
      return;
    }
    const k = orbit.radius / Math.max(host.clientHeight, 1) * 1.1;
    const right = new THREE.Vector3(-Math.sin(orbit.theta), 0, Math.cos(orbit.theta));
    const fwd = new THREE.Vector3(-Math.cos(orbit.theta), 0, -Math.sin(orbit.theta));
    orbit.target.copy(from).addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k);
  }
  function onUp(e: PointerEvent) {
    pointers.delete(e.pointerId);
    const d = drag; hideAim();
    if (d?.kind === "pinch") { drag = null; return; }   // ยกนิ้วจากการซูม = ไม่นับเป็นการกด
    if (d?.kind === "object" && d.moved) { drag = null; drawKeepOut(); }
    drag = null; el.style.cursor = tool === "hand" ? "grab" : tool === "measure" || tool === "wall" || tool === "rail" || tool === "erase" || tool === "paint" || placing() ? "crosshair" : "";
    // ลากจากแผงคลังวัตถุมาปล่อยในภาพ (กดนอกภาพ ปล่อยในภาพ · เมาส์ · 2026-12-10) = วางตรงนั้นเหมือนคลิก
    if (!d) { if (placing() && e.pointerType === "mouse" && e.button === 0) { const f = floorAt(e.clientX, e.clientY); if (f) cb.onPlace?.(f.x, f.y, { shift: e.shiftKey }); } return; }
    if (spinTimer) { clearTimeout(spinTimer); spinTimer = 0; }
    if (d.kind === "rotate") { if (!d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12) cb.onRotate?.(d.id); return; }
    if (d.kind === "marquee") {
      boxDiv.style.display = "none";
      if (!d.moved) { cb.onPick(d.pick, { shift: d.shift }); return; }
      cb.onBoxSelect?.(idsInMarquee(d), d.mode);
      return;
    }
    if ((d.kind === "orbit" || d.kind === "pan") && d.cancel) { if (!d.moved) cb.onPlaceCancel?.(); return; }
    // คลิกขวาโดยไม่ลาก = เมนูคลิกขวา (ลากขวา = หมุนกล้องตามเดิม)
    if (e.button === 2 && !d.moved && (d.kind === "orbit" || d.kind === "pan") && cb.onContext?.(d.pick, e.clientX, e.clientY, floorAt(e.clientX, e.clientY))) return;
    if (d.kind === "spin") {
      clearSpin(d);
      if (d.turns) cb.onSpin?.(d.id, d.turns);
      const seq = modelSeq;
      setTimeout(() => { if (seq === modelSeq) render(); }, 150);
      return;
    }
    if (d.kind === "ftool") {
      drawHandles();
      cb.onFloorTool?.(d.tool, d.moved && d.last ? { rect: d.last, x: d.tap.x, y: d.tap.y, pick: d.pick } : { rect: null, x: d.tap.x, y: d.tap.y, pick: d.pick });
      return;
    }
    if (d.kind === "measure" || d.kind === "wall") {
      if (d.kind === "measure") { if (!d.moved) { measure = null; clearMeasure(); render(); } }
      else {
        drawHandles(); render();   // วางไม่ได้ = ไม่มีภาพใหม่มาแทน ต้องล้างเงาเอง
        if (d.moved && d.box) cb.onDrawBox?.(d.a, d.box, d.rail ? "rail" : "wall", d.step ?? snapStep());
        else if (d.moved && d.last) cb.onDrawWall?.(d.last, d.rail ? "rail" : "wall", d.step ?? snapStep());
      }
      return;
    }
    if (d.kind === "vresize") {
      drawHandles();
      const v = d.h.vert!;
      if (Math.abs(d.sill - v.sill) > 1e-6 || Math.abs(d.top - v.top) > 1e-6) cb.onOpeningHeight?.(d.h.id, d.sill, d.top);
      return;
    }
    if (d.kind === "resize") {
      const l = d.last, h = d.h;
      drawHandles();   // ล้างกรอบพรีวิว · ถ้าหน้ารับค่าใหม่ แบบจำลองใหม่จะวาดจุดจับตามขนาดใหม่เอง
      if (l.x !== h.x || l.y !== h.y || l.w !== h.w || l.d !== h.d) cb.onResize?.(h.id, l);
      return;
    }
    if (d.kind === "object" && d.moved) {
      drawHandles();   // ล้างกรอบบอกจุดลง
      cb.onDragMove?.(null, 0, 0);
      if (d.nx !== d.base.x || d.ny !== d.base.y) {
        cb.onDragEnd(d.id, d.nx, d.ny);
        // หน้าอาจไม่รับที่ใหม่ (วางกลับกองเดิม / ชนของอื่น) → แบบจำลองไม่เปลี่ยน = ไม่มีใครวาดใหม่ ชิ้นที่ลากเลยค้างตรงที่ปล่อย (ภาพซ้อน)
        // → ดึงกลับที่เดิมเสมอ แต่ยังไม่วาด: ถ้าแบบจำลองใหม่มา (setModel) จะวาดที่ใหม่เอง · ไม่มา = วาดตำแหน่งเดิมในอีกครู่
        moveGroups(d.ids, 0, 0);
        const seq = modelSeq;
        setTimeout(() => { if (seq === modelSeq) render(); }, 150);
      } else { moveGroups(d.ids, 0, 0); render(); }
      if (d.tx !== undefined && d.ty !== undefined && (Math.abs(d.tx - d.nx) > EPS || Math.abs(d.ty - d.ny) > EPS)) cb.onDropBlocked?.(d.id, d.tx, d.ty);
      return;
    }
    if (!d.moved && "place" in d && d.place) {
      const f = floorAt(e.clientX, e.clientY);
      if (!f) return;
      drawPlace(f.x, f.y);
      if (d.place === "mouse") cb.onPlace?.(f.x, f.y, { shift: d.shift });
      return;
    }
    if (!d.moved) cb.onPick(d.pick, { shift: d.shift });
  }
  function onCancel(e: PointerEvent) {
    pointers.delete(e.pointerId); hideAim();
    if (spinTimer) { clearTimeout(spinTimer); spinTimer = 0; }
    boxDiv.style.display = "none";
    if (drag?.kind === "spin") { clearSpin(drag); render(); }
    if (drag?.kind === "object") { moveGroups(drag.ids, 0, 0); drawHandles(); cb.onDragMove?.(null, 0, 0); render(); }
    if (drag?.kind === "resize" || drag?.kind === "wall" || drag?.kind === "vresize" || drag?.kind === "ftool") drawHandles();
    drag = null; drawKeepOut();
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault(); stopZoom();
    orbit.radius = Math.min(400, Math.max(3, orbit.radius * Math.pow(1.0015, e.deltaY)));
    applyCamera();
  }
  const onCtx = (e: Event) => e.preventDefault();
  const onMid = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };
  el.addEventListener("mousedown", onMid); el.addEventListener("auxclick", onMid);
  el.addEventListener("pointerdown", onDown); el.addEventListener("pointermove", onMove); el.addEventListener("pointerleave", onLeave);
  el.addEventListener("pointerup", onUp); el.addEventListener("pointercancel", onCancel);
  el.addEventListener("wheel", onWheel, { passive: false }); el.addEventListener("contextmenu", onCtx);

  return {
    setAnchor: (e2, at) => { anchor = e2 && at ? { el: e2, at } : null; render(); },
    setModel,
    rotate: (deg) => { if (top) return; orbit.theta += (deg * Math.PI) / 180; applyCamera(); },
    zoomToCell, focusOn, reveal,
    pickAt: (cx, cy) => { const r = el.getBoundingClientRect(); return cx < r.left || cx > r.right || cy < r.top || cy > r.bottom ? null : (hitAt(cx, cy)?.userData.pick as string | undefined) ?? null; },
    zoom: (f) => { stopZoom(); orbit.radius = Math.min(400, Math.max(3, orbit.radius * f)); applyCamera(); },
    resetCamera: () => { stopZoom(); fitCamera(); },
    screenDir: (right, up) => {
      const th = top ? Math.PI / 2 : Math.round(orbit.theta / (Math.PI / 2)) * (Math.PI / 2), c = Math.round(Math.cos(th)), sn = Math.round(Math.sin(th));
      return { x: right * sn - up * c + 0, y: -right * c - up * sn + 0 };
    },
    // มองบน: ปิดเงา (เงาเอียงของชั้นวางดูเหมือนของอีกชิ้นบนแปลน)
    setTopView: (on) => { if (top === on) return; top = on; sun.castShadow = !on; fitCamera(); },
    setTool: (t) => {
      if (tool === t) return;
      tool = t; hideAim();
      if (t !== "measure") { measure = null; clearMeasure(); }
      el.style.cursor = t === "hand" ? "grab" : t === "measure" || t === "wall" || t === "rail" || t === "box" || t === "erase" || t === "paint" ? "crosshair" : "";
      drawHandles();
      if (!placing()) clearPlace(); else if (placeLast) drawPlace(placeLast.x, placeLast.y);
      if (placing()) el.style.cursor = "crosshair";
      render();
    },
    dispose: () => {
      if (raf) cancelAnimationFrame(raf);
      stopZoom(); magDiv.remove(); clearGroup(cellG);
      for (const e of actorTex.values()) if (e.got) { e.got.mat.map.dispose(); e.got.mat.dispose(); }
      actorTex.clear(); shade.geo.dispose(); shade.mat.dispose();
      ro?.disconnect();
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      el.removeEventListener("pointerdown", onDown); el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerup", onUp); el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("wheel", onWheel); el.removeEventListener("contextmenu", onCtx);
      window.removeEventListener("keydown", onKeySpin, true);
      el.removeEventListener("mousedown", onMid); el.removeEventListener("auxclick", onMid);
      boxDiv.remove();
      if (spinTimer) clearTimeout(spinTimer);
      clear(); clearLights(); renderer.dispose(); el.remove();
    },
  };
}
