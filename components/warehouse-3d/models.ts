/**
 * แปลงผังคลัง (lib/warehouse-layout) → แบบจำลองที่เครื่องวาด 3D เข้าใจ (engine.ts) — pure ไม่มี three
 * 3 มุมมอง: ทุกตึกในสาขา · ตึกเดียว (ทุกชั้นลอยซ้อนกัน) · ผังชั้นเดียว (ชั้นวางเปิดโล่งเห็นทุกระดับ/ช่อง)
 * รหัสที่กดได้ (pick): b:<ตึก> · f:<ชั้น> · r:<ชั้นวาง>[:<ระดับ>:<ช่อง>] · z:<โซนพื้น> · p:<โครงอาคาร>
 * กองกล่อง: กล่องจริงทีละใบ x:<กล่อง> (ซ้อนบนกอง "กองกล่อง" หรือในช่องชั้นวาง) · โหมดจัดผังลากกล่องได้ (dragId box:<กล่อง>)
 * รอบ 2.5: โซนพื้นเป็นโมเดล (โต๊ะแพ็ก/บันไดขึ้นลง/ลิฟต์/ประตูโหลดของ/ทางเดิน+ลูกศร) · วัตถุ i:<id>[:u:<ตู้>] (ตู้ ล็อกเกอร์ pegboard โต๊ะ ชั้นเลื่อน พาเลท ฯลฯ)
 * โครงอาคาร (รอบ 2): ผนังรอบตึกวาดเองจากขนาดตึก (นอกพื้น) · ผนังภายใน/เสา/บันได · ประตู/หน้าต่าง = ช่องเปิดบนแนวผนัง (ผนังเว้นช่องให้)
 * ชั้นวาง = ชั้นเหล็กเปิดโล่ง (เสา 4 มุม + แผ่นชั้นแต่ละระดับ + ฉากแบ่งช่องบาง ๆ) · สี = สีเฉพาะตัว → สีโซนสต็อก (ค่าตั้ง)
 */
import { tr } from "@/lib/lang";
import type { WhBoxType } from "@/lib/warehouse-box-types";
import type { StageBox, StageLabel, StageModel, StagePlate, StageDraggable, StageHandles, StagePrism, StageMesh, StageRoll, StageActor } from "./engine";
import { rigArt, staffActor, TAG_Z, type StagePerson } from "./people";
import { poseSpot, seatMap, whoSpots, spotChecker, spotFace, spotPoint, whoOf, type PersonSpot } from "@/lib/warehouse-people";
import { stationDir } from "@/lib/warehouse-flow-station";
import { drawFillSlot } from "./models-fill";
import { fillAt } from "@/lib/warehouse-fill";
import { drawShopShape, shopShape } from "./models-extra";
import { drawCatShape, drawSeat, roundOf, seatSpots, type Round } from "./models-catalog";
import { drawBinItem } from "./models-bins";
import { drawHookRack } from "./models-hooks";
import { seatColor, WH_CAT_BY_KEY, catSeatable, personLook } from "@/lib/warehouse-catalog";
import { PERIM_INNER, type FloorPaint, type PaintSpec } from "@/lib/warehouse-paint";
import { layerIndex, layerOfRef, layerTree, type Wh3dLayer } from "@/lib/wh3d-layers";
import { drawBuildingExterior, drawDecor, isOpenDeck, type ExtOut } from "./exterior";
import { solidFloorRects, voidHoles, ZONE_KIND_LABEL, ZONE_KIND_EN,
  rackColor, stockZoneColor, rackLevelHeights, shade, aisleWarnings, wallSegments, openingSeg, doorClearance, doorDir, isOpening, WALL_T, openingVert, OPENING_MAX_TOP, partStyle, styleDef, wallGlassFrom, floorNeighbor, floorHeight, floorBases, stairsBelow, stairVertical, stairFootprint, stairHoleRails, stairHoleSteps, stairHoleRects, stairFlights, flightSteps, stairBody, stairRail, landingPosts, stairRoomDoor, ROOM_DOOR, partsOnFloor, LANDING_SLAB, STAIR_UNDER, type StairFlight, kelvinHex, lampKelvin, lampElev, rackTotalHeight, rackTotalLimit,
  parkArea, toStage, lampZone, lampWatts, type ParkArea, paintZoneColor, paintLegend,
  binCells, itemColor, itemBaseSize, mobileUnits, MOBILE_UNIT_D, MOBILE_GAP, PACK_TABLE_H, boxColor, boxesOfStack, boxesInBin, binCounts, holderIdOf, glassLevelsOf, type WhBox, type WhBinItem,
  type WhLayoutTree, type WhStockZone, type WhRack, type WhZoneKind, type WhFloorPart, type WallSeg, type WhFloorZone, type WhFloorItem,
  buildingStyle, DECOR_DEF, isWheeled, wheelAng, atHome, wheelBox,
} from "@/lib/warehouse-layout";

const BASE_H = 0.08;             // ขาตั้งใต้แผ่นชั้นล่างสุด
const POST = 0.06;               // เสาชั้นวาง (เมตร)
const PLATE = 0.03;              // ความหนาแผ่นชั้น

const ZONE_COLOR: Record<WhZoneKind, string> = { lift: "#AFA9EC", door: "#85B7EB", pack: "#5DCAA5", aisle: "#FAC775", nogo: "#F09595", other: "#D3D1C7", paint: "#5DCAA5", void: "#85B7EB" };
const WALL = ["#F1EFE8", "#E8E5DC"];
const WARN = "#E24B4A";

export type Pick =
  | { kind: "building"; id: string } | { kind: "floor"; id: string }
  /** หน้าสาขา: ผนังชั้นของตึก (id = ชั้น) · ของตกแต่งรอบตึก */
  | { kind: "bfloor"; id: string } | { kind: "decor"; id: string }
  | { kind: "rack"; id: string; level?: number; bin?: number } | { kind: "zone"; id: string } | { kind: "part"; id: string } | { kind: "item"; id: string; unit?: number; level?: number; bin?: number } | { kind: "box"; id: string }
  /** พนักงานประจำที่ (id = พนักงาน) · จุดว่างรอบโต๊ะ (id = ชิ้น · spot = ชื่อจุด) */
  | { kind: "person"; id: string } | { kind: "spot"; id: string; spot: string }
  /** ช่องบันไดจากชั้นล่าง: แตะ = ไปชั้นนั้น (id = ชั้นปลายทาง) */
  | { kind: "stairgo"; id: string }
  /** ด้านผนัง (เครื่องมือทาสีผนัง): id = "edge:n" หรือ id ผนัง · face a/b/i/o */
  | { kind: "wallface"; id: string; face: "a" | "b" | "i" | "o" };
export function parsePick(p: string | null): Pick | null {
  if (!p) return null;
  const [k, id, l, b] = p.split(":");
  if (k === "b") return { kind: "building", id };
  if (k === "f") return { kind: "floor", id };
  if (k === "bf") return { kind: "bfloor", id };
  if (k === "d") return { kind: "decor", id };
  if (k === "z") return { kind: "zone", id };
  if (k === "p") return { kind: "part", id };
  if (k === "h") return { kind: "person", id };
  if (k === "hs") return { kind: "spot", id, spot: l };
  if (k === "x") return { kind: "box", id };
  if (k === "sg") return { kind: "stairgo", id };
  if (k === "wf") { const rest = p.slice(3), face = rest.slice(-1) as "a" | "b" | "i" | "o"; return { kind: "wallface", id: rest.slice(0, -2), face }; }
  // i:<id>:u:<ตู้> = ตู้ย่อยของชั้นเลื่อน · i:<id>:<ระดับ>:<ช่อง> = กล่องอะไหล่ 1 ใบ (ช่องเก็บ)
  if (k === "i") return l === "u" ? { kind: "item", id, unit: Number(b) } : l != null && b != null ? { kind: "item", id, level: Number(l), bin: Number(b) } : { kind: "item", id };
  if (k === "r") return l != null ? { kind: "rack", id, level: Number(l), bin: Number(b) } : { kind: "rack", id };
  return null;
}

type Opts = {
  /** ของเต็มชั้น: สต๊อกวัตถุดิบ (sku_id → เมตร/จำนวนคงเหลือ) ไว้ย่อขนาดม้วน */
  fillStock?: Record<string, number>;
  /** สีกล่องตามประเภทของ (lib/warehouse-box-types) — ใส่มาเพื่อให้ภาพวาดใหม่เมื่อแก้ค่าตั้ง */
  boxTypes?: WhBoxType[];
  editable: boolean;
  stockZones: WhStockZone[];
  zoneColors?: Record<string, string>;
  /** กรองโซนสต็อก: id = โชว์ชัดเฉพาะชั้นวางโซนนี้ (ตัวอื่นจาง) */
  zoneFilter: string | null;
  selected?: { kind: string; id: string; level?: number; bin?: number } | null;
  /** เลือกหลายตัว (Shift+คลิก) — ลากไปพร้อมกัน */
  multi?: string[];
  /** หมวดที่ซ่อน / ล็อก (แผง "ชั้นข้อมูล" · lib/wh3d-layers) — ล็อกมีผลเฉพาะโหมดจัดผัง */
  hideLayers?: Wh3dLayer[];
  lockLayers?: Wh3dLayer[];
  /** ซ่อนชื่อชั้นวาง/ของ/โซน (ปุ่ม "ชื่อชั้น") — ชิ้นที่เลือก/ค้นเจอยังโชว์ */
  hideLabels?: boolean;
  /** ระยะปัด (เมตร) */
  snap?: number;
  /** เตือนทางเดินแคบกว่ากี่เมตร (โหมดจัดผัง) */
  minAisle?: number;
  /** ไม่ต้องวาดจุดจับ (เครื่องมือ "เลือก/ย้าย" แบบแยกโหมด) */
  noHandles?: boolean;
  /** พรีวิวเวอร์ชัน: ตัวที่จะเปลี่ยน/ได้คืน (กรอบส้ม) · ตัวที่จะหายไป (แผ่นแดงจาง) */
  hits?: string[];
  ghosts?: { pos_x: number; pos_y: number; width: number; depth: number }[];
  /** ชั้นเลื่อนบนราง: ช่องที่เปิดอยู่ (id → ช่องหลังตู้ลำดับที่) · โหมดดูของแตะตู้ = เลื่อนเปิดตรงนั้น */
  mobileGap?: Record<string, number>;
  /** กล่องทุกใบ (กองกล่อง / ในช่องชั้นวาง) */
  boxes?: WhBox[];
  /** ผนังเต็มความสูง (ด้านที่หันเข้ากล้องโปร่งเอง) · ไม่ใส่ = ผนังเตี้ยตัดไว้ 1.2 ม. */
  fullWalls?: boolean;
  /** ผนังเต็มแบบของจริง — ไม่โปร่งด้านที่หันเข้ากล้อง (ใช้คู่ fullWalls · เจ้าของขอ 2026-12-18) */
  solidWalls?: boolean;
  /** ผนังเตี้ยสุด — เห็นแค่แนวผนัง 0.3 ม. (ใช้เมื่อไม่ได้ใส่ fullWalls) */
  tinyWalls?: boolean;
  /** เครื่องมือยางลบ: ผนังรอบตึกกดได้ด้วย (pick "w:edge:<ด้าน>") */
  erasing?: boolean;
  /** โซนสีที่ซ่อนไว้ (กดตาในคำอธิบายสี) = key "ชื่อ|สี" */
  hidePaint?: string[];
  /** ของที่วางตรงในช่องชั้นวาง → ช่องที่มีของ = ก้อนสีเขียว + ตัวเลขจำนวนรายการ (ชั้นวางที่เลือก) · ไฮไลต์ช่อง = hits "bin:<rack>:<ระดับ>:<ช่อง>" */
  binItems?: WhBinItem[];
  /** แสดงที่พักชั้นวาง (เส้นประข้างตึก) · ชิ้น parked วาดในที่พักเสมอ · true = โชว์กรอบแม้ยังว่าง (โหมดจัดผัง) */
  park?: boolean;
  /** โหมดแสงจริง: โคมที่เปิด (สวิตช์ไม่อยู่ใน off) = เรืองแสง · null = ภาพปกติ (โคมสีขาวธรรมดา) */
  lit?: { off: string[] } | null;
  /** ระบายสีความคืบหน้ารอบนับ (S2): "<ที่เก็บ>:<ระดับ>:<ช่อง>" → นับแล้ว / ต่างมาก / กำลังนับ · ช่องที่ไม่มีใน map = ยังไม่นับ · null = ไม่ระบาย */
  countTint?: { bins: Record<string, "ok" | "diff" | "busy">; pendingOnly?: boolean } | null;
  /** สีตามความเร็วขาย (ตัวแนะนำการเก็บ 2026-12-16): "<ที่เก็บ>:<ระดับ>:<ช่อง>" → สี (#hex) ของตัวที่เร็วสุดในช่อง · ช่องว่าง = จาง · มาก่อนสีรอบนับ */
  speedTint?: { bins: Record<string, string> } | null;
  /** หน้าสาขา (2026-12-09): กลางคืน = ผนังมืด + หน้าต่างชั้นที่ไฟเปิดอยู่ (lit = id ชั้น) เรืองแสง · null = กลางวัน */
  night?: { lit: string[] } | null;
  /** หน้าสาขา ข้อเสนอ 6: เปิดดูข้างในชั้นนี้ (ชั้นบนยกออก) · null = ไม่เปิด */
  peekFloor?: string | null;
  /** หน้าดูผังปกติ: ชิ้นติดล้อลาก/หมุนได้ (มีสิทธิ์แก้ผัง · 2026-12-11) */
  wheelMove?: boolean;
  /** ป้ายจุดจอด (ภาษาตามผู้ใช้) · ไม่ใส่ = "จุดจอด" */
  homeLabel?: string;
  /** โมเดล .glb ที่วางในผัง: ไฟล์ (ref) → ลิงก์ที่เซ็นแล้ว · ไม่มี/ยังไม่ได้ = กล่องตัวแทน (ไม่มีสิทธิ์แอปจัดร้าน = เห็นแค่กล่อง) */
  modelUrls?: Record<string, string | null | undefined>;
  /** โมเดลที่ติ๊ก "ลมพัด" ในคลังโมเดลกลาง (ref → true) */
  windRefs?: Record<string, boolean>;
  /** โชว์มุมมองกล้องวงจรปิดบนพื้น (ข้อเสนอ 6 · รอบ 4) — กล้องที่เลือกอยู่โชว์เสมอ */
  camCones?: boolean;
  /** พนักงานประจำที่ (id → หน้าตา+ชื่อ) — ไม่ส่ง = ไม่วาดคน */
  people?: Map<string, StagePerson>;
  /** ป้ายชื่อเหนือหัวพนักงาน */
  personNames?: boolean;
  /** คนที่เลือกอยู่: ป้ายเต็ม (ชื่อ · แผนก · ที่) ขึ้นค้างไว้ แม้ปิดป้ายชื่อ */
  personTag?: { id: string; text: string } | null;
  /** จุดส้มรอบโต๊ะที่กดย้ายคนไปได้ */
  personDots?: { item: string; spots: PersonSpot[] } | null;
  /** ชิ้นที่ยังว่างตอนกำลังวางคน: กดตรงไหนในกรอบก็ติด (ช่องว่างใต้โต๊ะด้วย) */
  freeSeats?: string[];
  /** เครื่องมือทาสีผนัง: ทุกด้านผนังกดได้ (wf:…) */
  paintWalls?: boolean;
};
/** สีก้อนของที่วางตรงในช่อง */
const GOODS = "#5DCAA5";
/** สีความคืบหน้ารอบนับ: เทา = ยังไม่นับ · ฟ้า = กำลังนับ · เขียว = นับแล้ว · ส้ม = ต่างจากยอดระบบมาก
 *  (คำอธิบายสีใช้ค่านี้ทั้ง app/inventory/layout/count-panel.tsx และป๊อปเลือกช่อง components/warehouse-bin-picker) */
export const COUNT_TINT = { no: "#B4B2A9", busy: "#378ADD", ok: "#639922", diff: "#EF9F27" } as const;
export const COUNT_TINT_LABEL = { no: "ยังไม่นับ", busy: "กำลังนับ", ok: "นับแล้ว", diff: "ต่างจากระบบมาก" } as const;
function countTintOf(o: Opts, holderId: string, level: number, bin: number): { color: string; opacity: number } | null {
  if (o.speedTint) { const c = o.speedTint.bins[`${holderId}:${level}:${bin}`]; return c ? { color: c, opacity: 0.6 } : { color: COUNT_TINT.no, opacity: 0.12 }; }
  if (!o.countTint) return null;
  const st = o.countTint.bins[`${holderId}:${level}:${bin}`];
  if (!st) return { color: COUNT_TINT.no, opacity: o.countTint.pendingOnly ? 0.5 : 0.3 };
  // กำลังนับ = ยังไม่จบ → ไม่จางแม้ติ๊ก "เฉพาะช่องที่ยังไม่นับ"
  if (st === "busy") return { color: COUNT_TINT.busy, opacity: 0.55 };
  return { color: COUNT_TINT[st], opacity: o.countTint.pendingOnly ? 0.06 : 0.5 };
}
const zoneById = (o: Opts) => new Map(o.stockZones.map((z) => [z.id, z]));
const dimmed = (o: Opts, r: WhRack) => !!o.zoneFilter && r.warehouse_id !== o.zoneFilter;
/** ความสูงทั้งตัวของชั้นวาง (เมตร) */
export const rackHeight = (r: WhRack) => rackTotalHeight(r);   // = ขาตั้ง (BASE_H) + ผลรวมระดับ + แผ่นบน (PLATE) · RACK_FRAME_H ใน lib
const isPicked = (o: Opts, kind: string, id: string) => (o.selected?.kind === kind && o.selected.id === id) || !!o.multi?.includes(id);

/** เปิดดูข้างในชั้น (หน้าสาขา · ข้อเสนอ 6): ชั้นบนยกขึ้นกี่เมตร */
const PEEK_LIFT = 3.5;

/** ภาพรวมทุกตึกในสาขา: ตัวตึกจากข้างนอก (exterior.ts · ผนัง/หน้าต่างตามข้างใน/หลังคา/ป้าย) + ของตกแต่งรอบตึก
 *  o.peekFloor = เปิดดูข้างในชั้นนั้น (ชั้นบนยกออก) · o.night = กลางคืน (หน้าต่างชั้นที่ไฟเปิดเรืองแสง) */
export function siteModel(tree: WhLayoutTree, siteId: string, o: Opts): StageModel {
  const site = tree.sites.find((s) => s.id === siteId);
  const area = { w: site?.grid_w ?? 40, d: site?.grid_d ?? 28, h: 0 };
  const night = !!o.night;
  const plates: StagePlate[] = [{ x: 0, y: 0, z: 0, w: area.w, d: area.d, color: night ? "#4A4945" : "#FFFFFF", grid: true }];
  const out: ExtOut = { boxes: [], plates, labels: [], prisms: [] };
  const draggables: StageDraggable[] = [];
  let handles: StageHandles | null = null;
  const lit = new Set(o.night?.lit ?? []);
  const partsBy = new Map<string, WhFloorPart[]>();
  for (const p of tree.parts ?? []) { const a = partsBy.get(p.floor_id); if (a) a.push(p); else partsBy.set(p.floor_id, [p]); }
  for (const b of o.hideLayers?.includes("building") ? [] : tree.buildings.filter((x) => x.site_id === siteId)) {
    const floors = tree.floors.filter((f) => f.building_id === b.id).sort((a, c) => a.sort - c.sort);
    const sel = o.selected?.kind === "building" && o.selected.id === b.id;
    const pi = o.peekFloor ? floors.findIndex((f) => f.id === o.peekFloor) : -1;
    const H = drawBuildingExterior(b, floors, (fid) => partsBy.get(fid) ?? [], { sel, editable: o.editable, night, lit, peek: pi >= 0 ? { index: pi, lift: PEEK_LIFT } : null }, out);
    if (pi >= 0) {
      const fl = floors[pi];
      floorInterior(tree, fl.id, o, b.pos_x, b.pos_y, floorBases(floors)[pi], `bf:${fl.id}`, out, false, "sel");
      out.labels.push({ text: `${b.name} · ชั้น ${fl.name}`, x: b.pos_x + b.width / 2, y: b.pos_y + b.depth + 0.6, z: floorBases(floors)[pi] + 0.4, size: 0.7, color: "#185FA5" });
    }
    const top = H + (pi >= 0 && pi < floors.length - 1 ? PEEK_LIFT : 0);
    area.h = Math.max(area.h, top);
    // ป้ายชื่อบนผนังหน้าเปิดอยู่ = ป้ายลอยบอกแค่จำนวนชั้น (ไม่ซ้ำชื่อ)
    const deckTop = floors.length > 1 && isOpenDeck(partsBy.get(floors[floors.length - 1].id) ?? [], b.width, b.depth);
    const nText = deckTop ? tr(`${floors.length - 1} ชั้น + ดาดฟ้า`, `${floors.length - 1} floors + roof deck`) : tr(`${floors.length} ชั้น`, `${floors.length} floors`);
    out.labels.push({ text: buildingStyle(b).sign ? nText : `${b.name} · ${nText}`, x: b.pos_x + b.width / 2, y: b.pos_y + b.depth / 2, z: top + 1, size: buildingStyle(b).sign ? 0.7 : 1.1 });
    if (o.editable) draggables.push({ id: b.id, x: b.pos_x, y: b.pos_y, w: b.width, d: b.depth, z: 0 });
    // ตึก: ยืดได้แค่ขอบขวา/หน้า (ขอบซ้าย/หลังขยับ = ของข้างในเลื่อนตาม ต้องย้ายเองก่อน) · ไม่หมุน (ของข้างในหมุนตามไม่ได้)
    if (sel && o.editable) handles = { id: b.id, x: b.pos_x, y: b.pos_y, w: b.width, d: b.depth, z: 0, h: H, edges: ["e", "s"], rotate: false, min: 2 };
  }
  // ของตกแต่งรอบตึก (ข้อเสนอ 5) — ลาก/ยืด/หมุน/ลบได้ในโหมดจัดผัง
  for (const dc of o.hideLayers?.includes("decor") ? [] : site?.decor ?? []) {
    const sel = o.selected?.kind === "decor" && o.selected.id === dc.id;
    drawDecor(dc, { sel, editable: o.editable, night }, out);
    if (o.editable) draggables.push({ id: dc.id, x: dc.x, y: dc.y, w: dc.w, d: dc.d, z: 0 });
    if (sel && o.editable && !o.noHandles) handles = { id: dc.id, x: dc.x, y: dc.y, w: dc.w, d: dc.d, z: 0, h: 0.3, edges: ["n", "s", "e", "w"], rotate: true, min: DECOR_DEF[dc.kind].min };
  }
  return lockModel(tree, { viewKey: `site:${siteId}`, area, boxes: out.boxes, plates, labels: out.labels, prisms: out.prisms, draggables, editable: o.editable, snap: Math.max(0.5, o.snap ?? 1), handles }, o.lockLayers);
}

/** ตึกเดียว: ทุกชั้นลอยซ้อนกัน (กดชั้นเพื่อเข้าไปผังชั้นนั้น) — ข้างในแบบย่อ (รายละเอียด A · เจ้าของเลือก 2026-12-09)
 *  ผนังรอบตึกเต็มความสูง มีหน้าต่าง/ประตูตามที่วาง · ด้านที่หันเข้ากล้องโปร่งเอง (ข้อเสนอ 3) */
export function buildingModel(tree: WhLayoutTree, buildingId: string, o: Opts): StageModel {
  const b = tree.buildings.find((x) => x.id === buildingId);
  const area = { w: b?.width ?? 12, d: b?.depth ?? 8, h: 0 };
  const floors = tree.floors.filter((f) => f.building_id === buildingId).sort((a, c) => a.sort - c.sort);
  const fIds = new Set(floors.map((f) => f.id));
  const tallest = Math.max(1, ...tree.racks.filter((r) => fIds.has(r.floor_id) && !r.parked).map(rackHeight), ...(tree.items ?? []).filter((x) => fIds.has(x.floor_id) && !x.parked).map((x) => x.elev + x.height));
  const out = { boxes: [] as StageBox[], plates: [] as StagePlate[] };
  const labels: StageLabel[] = [];
  let z = 0;
  floors.forEach((f, i) => {
    const gap = Math.max(floorHeight(f) + 1.6, tallest + 2.2);   // ชั้นสูง = เว้นมากขึ้น
    const sel = o.selected?.kind === "floor" && o.selected.id === f.id;
    floorInterior(tree, f.id, o, 0, 0, z, `f:${f.id}`, out, true, sel ? "sel" : null, i < floors.length - 1 ? gap : undefined);   // บันไดไต่ถึงพื้นชั้นบน (รอบ ②)
    labels.push({ text: `ชั้น ${f.name}`, x: -0.4, y: area.d + 0.4, z: z + 0.3, size: 0.9 });
    area.h = z + gap; z += gap;
  });
  return { viewKey: `building:${buildingId}:${floors.length}:${area.w}x${area.d}`, area, boxes: out.boxes, plates: out.plates, labels, draggables: [], editable: false };
}

/** ข้างในชั้น 1 ชั้นแบบย่อ (รายละเอียด A): พื้น + โครงอาคาร + โซนพื้น + วัตถุทรงจริง + ชั้นวางเห็นเสา/แผ่นชั้น · ไม่วาดกล่อง/ของในช่อง (เร็ว)
 *  ทุกชิ้นกดได้เป็น pick เดียว · ขยับไปที่ (dx, dy, dz) · full = ผนังรอบตึกเต็มสูง ด้านที่หันเข้ากล้องโปร่ง · ไม่ full = ผนังเตี้ย 1.2 ม. · คืนความสูงของสูงสุด */
function floorInterior(tree0: WhLayoutTree, floorId: string, o: Opts, dx: number, dy: number, dz: number, pick: string, out: { boxes: StageBox[]; plates: StagePlate[] }, full: boolean, outline: "sel" | null, stairH?: number): number {
  const tree = layerTree(tree0, o.hideLayers);
  const f = tree.floors.find((x) => x.id === floorId);
  const b = f ? tree.buildings.find((x) => x.id === f.building_id) : undefined;
  if (!b) return 0;
  const W = b.width, D = b.depth;
  setStorey(f);
  WALL_H = full ? WALL_FULL : WALL_LOW;
  const lo: Opts = { editable: false, stockZones: o.stockZones, zoneColors: o.zoneColors, zoneFilter: o.zoneFilter, fullWalls: full, noHandles: true, lit: null };
  const B: StageBox[] = [], P: StagePlate[] = [], L: StageLabel[] = [];
  for (const r of solidFloorRects(W, D, voidHoles(tree0.zones, floorId))) P.push({ ...r, z: 0, color: "#FFFFFF", opacity: 0.85, grid: true, outline });   // เว้นโถงโล่ง
  const ps = partsOnFloor(tree, floorId);
  structureLayers(ps, o, B, P, L, () => drawStructure(ps, lo, W, D, B, P, L, { holes: stairsBelow(tree, floorId), stairH, wallPaint: tree.floors.find((f) => f.id === floorId)?.wall_paint }));
  const zm = zoneById(o);
  for (const zn of tree.zones.filter((x) => x.floor_id === floorId)) {
    if (zn.kind === "void") { voidModel(zn, B, P); continue; }
    P.push({ x: zn.pos_x, y: zn.pos_y, z: zn.kind === "paint" ? 0.008 : 0.015, w: zn.width, d: zn.depth, color: zn.kind === "paint" ? paintZoneColor(zn, o.stockZones, o.zoneColors) : ZONE_COLOR[zn.kind] ?? ZONE_COLOR.other, opacity: 0.4 });
    if (zn.kind === "pack" || zn.kind === "lift" || zn.kind === "door") zoneModel(zn, lo, W, D, B, P, L);
  }
  let top = WALL_H;
  for (const it of (tree.items ?? []).filter((x) => x.floor_id === floorId && !x.parked)) {
    if (it.kind === "box_stack") B.push({ x: it.pos_x, y: it.pos_y, z: it.elev, w: it.width, d: it.depth, h: Math.max(0.3, it.height), color: CARDBOARD_C, edges: false });
    else drawItem(it, lo, B, L);
    top = Math.max(top, it.elev + it.height);
  }
  const liteRacks = tree.racks.filter((x) => x.floor_id === floorId && !x.parked);
  for (const r of liteRacks) {
    const b = r.stack_on ? liteRacks.find((v) => v.id === r.stack_on && !v.stack_on) : undefined, lift = b ? rackHeight(b) : 0;   // ชั้นซ้อน
    const b0 = B.length;
    rackLite(r, rackColor(r, r.warehouse_id ? zm.get(r.warehouse_id) : null, o.zoneColors), dimmed(o, r) ? 0.2 : 1, B);
    if (lift) for (let i = b0; i < B.length; i++) B[i].z += lift;
    top = Math.max(top, rackHeight(r) + lift);
  }
  for (const x of B) { x.x += dx; x.y += dy; x.z += dz; x.pick = pick; x.dragId = undefined; x.outline = null; }
  for (const x of P) { x.x += dx; x.y += dy; x.z += dz; x.pick = pick; x.dragId = undefined; }
  out.boxes.push(...B); out.plates.push(...P);
  return top;
}

/** โถงโล่ง (kind void): ไม่มีพื้น มองทะลุลงชั้นล่าง — แผ่นฟ้าจาง + เส้นขอบ (ราวกันตก = วัตถุราวกั้นที่วางเอง) */
function voidModel(zn: WhFloorZone, boxes: StageBox[], plates: StagePlate[], x: Partial<StagePlate> = {}) {
  const C = "#378ADD", t = 0.05, { pos_x: X, pos_y: Y, width: w, depth: d } = zn, ref = { pick: x.pick, dragId: x.dragId };
  plates.push({ x: X, y: Y, z: 0.004, w, d, color: ZONE_COLOR.void, opacity: 0.12, ...x });
  for (const r of [{ x: X, y: Y, w, d: t }, { x: X, y: Y + d - t, w, d: t }, { x: X, y: Y, w: t, d }, { x: X + w - t, y: Y, w: t, d }]) boxes.push({ ...r, z: 0, h: 0.02, color: C, opacity: 0.7, edges: false, ...ref });
}

/** ชั้นวางแบบย่อ (หน้ารวมชั้น/เปิดดูชั้น): เสา 4 มุม + แผ่นชั้นทุกระดับ · ไม่มีฉาก/ช่อง/กล่อง */
function rackLite(r: WhRack, color: string, op: number, out: StageBox[]) {
  const H = rackHeight(r), heights = rackLevelHeights(r);
  const post = shade(color, -0.35), plate = shade(color, 0.35);
  for (const [px, py] of [[0, 0], [r.width - POST, 0], [0, r.depth - POST], [r.width - POST, r.depth - POST]])
    out.push({ x: r.pos_x + px, y: r.pos_y + py, z: 0, w: POST, d: POST, h: H, color: post, opacity: op, edges: false });
  let z = BASE_H;
  for (let l = 0; l <= r.levels; l++) {
    out.push({ x: r.pos_x, y: r.pos_y, z, w: r.width, d: r.depth, h: PLATE, color: plate, opacity: op * 0.95, edges: false });
    if (l === r.levels) break;
    z += heights[l];
  }
}


/** ม้วน (ทรงกระบอก) ของผังชั้นที่กำลังวาด — floorModel ล้างก่อนวาด แล้วส่งออกเป็น model.rolls */
let ROLLS: StageRoll[] = [];
/** ชั้นวางเหล็กเปิดโล่ง 1 ตัว: เสา 4 มุม · แผ่นชั้นทุกระดับ · ฉากแบ่งช่อง · พื้นที่ช่อง (มองไม่เห็นแต่กดได้) */
function openShelf(r: WhRack, color: string, o: Opts, out: StageBox[], drags: StageDraggable[] = [], labels: StageLabel[] = []) {
  const isSel = isPicked(o, "rack", r.id);
  const op = dimmed(o, r) ? 0.18 : 1;
  const drag = o.editable || isWheeled(r) ? r.id : undefined;
  // ชั้นติดล้อที่ลากในโหมดดู/วาดเอียง: กล่องในช่องต้องอยู่กลุ่มเดียวกับชั้น (ย้าย/หมุนไปด้วย)
  const boxJoin = isWheeled(r) && (!o.editable || wheelAng(r) > 0);
  const pick = `r:${r.id}`;
  const heights = rackLevelHeights(r);
  const H = rackHeight(r);
  const post = shade(color, -0.35), plate = shade(color, 0.35), divider = shade(color, 0.05);
  // มีกล่องในชั้นวาง = แผ่นชั้นโปร่งขึ้น มองเห็นกล่องจากด้านบน
  const goods = new Map<string, number>();
  for (const it of o.binItems ?? []) if (it.rack_id === r.id) goods.set(`${it.level}:${it.bin}`, (goods.get(`${it.level}:${it.bin}`) ?? 0) + 1);
  const hasBoxes = goods.size > 0 || !!r.fill || (o.boxes ?? []).some((b) => b.rack_id === r.id);
  const counts = isSel || o.selected?.kind === "rack" && o.selected.id === r.id ? binCounts(r.id, o.binItems ?? [], o.boxes ?? []) : null;
  // เสา 4 มุม
  for (const [px, py] of [[0, 0], [r.width - POST, 0], [0, r.depth - POST], [r.width - POST, r.depth - POST]])
    out.push({ x: r.pos_x + px, y: r.pos_y + py, z: 0, w: POST, d: POST, h: H, color: post, opacity: op, edges: false, pick, dragId: drag });
  const along = r.width >= r.depth;
  const len = along ? r.width : r.depth;
  const seg = len / r.bins;
  let z = BASE_H;
  for (let l = 0; l <= r.levels; l++) {
    // แผ่นชั้น: ล่างสุด + ทุกระดับ + หลังคา
    out.push({ x: r.pos_x, y: r.pos_y, z, w: r.width, d: r.depth, h: PLATE, color: plate, opacity: op * (hasBoxes ? 0.5 : 0.95), edges: false, pick, dragId: drag });
    if (l === r.levels) break;
    const lh = heights[l];
    const base = z + PLATE;
    // ฉากแบ่งช่องบาง ๆ (ไม่สูงเต็มระดับ → มองทะลุเห็นของ)
    for (let bi = 1; bi < r.bins; bi++) {
      const off = bi * seg;
      out.push(along
        ? { x: r.pos_x + off - 0.008, y: r.pos_y + POST, z: base, w: 0.016, d: r.depth - POST * 2, h: lh * 0.45, color: divider, opacity: op * 0.6, edges: false, pick, dragId: drag }
        : { x: r.pos_x + POST, y: r.pos_y + off - 0.008, z: base, w: r.width - POST * 2, d: 0.016, h: lh * 0.45, color: divider, opacity: op * 0.6, edges: false, pick, dragId: drag });
    }
    // พื้นที่ช่อง: กดเพื่อดูรหัสช่อง · ช่องที่เลือก = ไฮไลต์
    for (let bi = 0; bi < r.bins; bi++) {
      const g = 0.03;
      const x = along ? r.pos_x + bi * seg + g : r.pos_x + g;
      const y = along ? r.pos_y + g : r.pos_y + bi * seg + g;
      const w = along ? seg - g * 2 : r.width - g * 2;
      const d = along ? r.depth - g * 2 : seg - g * 2;
      const binSel = o.selected?.kind === "rack" && o.selected.id === r.id && o.selected.level === l + 1 && o.selected.bin === bi + 1;
      const binHit = o.hits?.includes(`bin:${r.id}:${l + 1}:${bi + 1}`);
      const tint = binSel ? null : countTintOf(o, r.id, l + 1, bi + 1);
      out.push({ x, y, z: base, w, d, h: Math.max(0.05, lh - PLATE - 0.02), color: tint?.color ?? "#378ADD", opacity: binSel ? 0.35 : tint?.opacity ?? 0, edges: false, outline: binSel ? "sel" : binHit ? "hit" : null, pick: `r:${r.id}:${l + 1}:${bi + 1}`, dragId: drag });
      // กล่องในช่องนี้ (ข้อเสนอ 5) — ย่อให้พอดีช่อง ซ้อนไม่เกินความสูงระดับ
      let bz = base;
      for (const b of boxesInBin(o.boxes ?? [], r.id, l + 1, bi + 1)) {
        const bw = Math.min(b.w_cm / 100, w - 0.02), bd = Math.min(b.d_cm / 100, d - 0.02), bh = Math.min(b.h_cm / 100, Math.max(0.03, base + lh - PLATE - 0.02 - bz));
        if (bh <= 0.02) break;
        const rect = { x: x + (w - bw) / 2, y: y + (d - bd) / 2, z: bz, w: bw, d: bd, h: bh };
        out.push(boxJoin ? { ...boxMesh(b, rect, o), dragId: drag } : boxMesh(b, rect, o));
        if (o.editable && !boxJoin) drags.push({ id: `box:${b.id}`, x: rect.x, y: rect.y, w: rect.w, d: rect.d, z: rect.z });
        bz += bh;
      }
      // ของเต็มชั้น (ม้วนผ้า/ซิป/โฟม…) วางต่อบนกล่องจริง
      const fs = fillAt(r.fill, l + 1, bi + 1);
      if (fs) drawFillSlot(fs, { x, y, w, d, z0: bz, top: base + lh - PLATE - 0.02, along }, out, ROLLS,
        { pick: `r:${r.id}:${l + 1}:${bi + 1}`, dragId: drag, op, stockM: fs.sku_id ? o.fillStock?.[fs.sku_id] ?? null : null });
      // ของที่วางตรงในช่อง = ก้อนสีเขียวเตี้ย ๆ (บนกล่องถ้ามี) · กดแล้วเลือกช่องนั้น
      const nGoods = goods.get(`${l + 1}:${bi + 1}`) ?? 0;
      const room = base + lh - PLATE - 0.02 - bz;
      if (nGoods && room > 0.03) {
        const gh = Math.min(room, Math.max(0.04, lh * 0.4));
        out.push({ x: x + w * 0.1, y: y + d * 0.1, z: bz, w: w * 0.8, d: d * 0.8, h: gh, color: GOODS, opacity: op * 0.9, edges: true, pick: `r:${r.id}:${l + 1}:${bi + 1}`, dragId: drag });
      }
      const n = counts?.get(`${l + 1}:${bi + 1}`);
      if (n) labels.push({ text: String(n), x: x + w / 2, y: y + d / 2, z: base + lh * 0.55, size: 0.3, color: "#085041" });
    }
    z = base + lh - PLATE;
  }
  // กรอบเลือก (เส้นน้ำเงินรอบทั้งตัว)
  // ขยายออกนิดหน่อย ไม่งั้นเส้นทับผิวเสา/แผ่นชั้นพอดีแล้วมองไม่เห็น
  const k = 0.05;
  if (isSel) out.push({ x: r.pos_x - k, y: r.pos_y - k, z: 0.01, w: r.width + k * 2, d: r.depth + k * 2, h: H + k, color: "#000000", opacity: 0, outline: "sel", dragId: drag });
}

const WALL_LOW = 1.2, WALL_TINY = 0.3;
let WALL_FULL = 2.8;   // ผนังตัดเตี้ย (มองเห็นของข้างใน) / ผนังเต็ม (เจ้าของเลือก 2026-12-04)
let WALL_H = WALL_LOW;            // ตั้งตาม opts.fullWalls ตอนวาดผังชั้น
let COL_H = 2.6;
/** ผนังเต็ม/เสา/บันได สูงตามชั้นที่กำลังวาด (ชั้น 3 ม. = 2.8 / 2.6 เท่าเดิม) — เรียกก่อนตั้ง WALL_H */
function setStorey(f: Parameters<typeof floorHeight>[0]) { const h = floorHeight(f); WALL_FULL = Math.round((h - 0.2) * 100) / 100; COL_H = Math.round((h - 0.4) * 100) / 100; }
const WALL_C = "#B4B2A9", WALL_TOP = "#3F3E3B", COL_C = "#5F5E5A", GLASS = "#85B7EB", DOOR_C = "#BA7517", STAIR_C = "#D3D1C7";
const FRAME_C = "#444441", STEEL_C = "#9A9890", STEEL_D = "#6E6D68", GLASS_TOP = "#378ADD";
/** กล้องวงจรปิดในคลังเฟอร์นิเจอร์ → ระยะเห็น (ม.) + ครึ่งมุม (องศา · 180 = รอบตัว) */
const CAM_CONE: Record<string, { r: number; half: number }> = { "cam-dome": { r: 10, half: 50 }, "cam-bullet": { r: 15, half: 35 }, "cam-360": { r: 8, half: 180 } };
const CONE_C = "#F59E0B";
const HALF_WALL_H = 1.1, FENCE_C = "#9CA3AF", BOARD_C = "#27313F", FIRE_C = "#B91C1C", EXIT_C = "#16A34A";

/** ความสูงที่เห็นของช่องเปิด/ผนัง: หน้าต่างโผล่พ้นผนังเตี้ยได้ (กระจกเต็มขนาด) */
const openingH = (p: WhFloorPart) => (p.kind === "window" ? Math.max(WALL_H, openingVert(p).top) : WALL_H);

/** ผนัง 1 แนว (เว้นช่องประตู · หน้าต่าง = ขอบล่าง + กระจก) */
function drawWall(seg: WallSeg, openings: WhFloorPart[], o: Opts, out: StageBox[], plates: StagePlate[], W: number, D: number, parts: WhFloorPart[], wallPaint?: FloorPaint | null) {
  const along = seg.horiz ? seg.x : seg.y, len = seg.horiz ? seg.w : seg.d;
  // เจ้าของช่องเปิดดูจากผนังทุกเส้น — ประตูบนผนังพิเศษที่วาดทับแนวผนังรอบตึก ไม่ให้ผนังรอบตึกวาดซ้ำ (2026-12-18)
  const segsAll = wallSegments(parts, W, D);
  const mine = openings.filter((op) => { const s = openingSeg(op, segsAll); return s ? s.id === seg.id : openingSeg(op, [seg]) === seg; })
    .map((op) => ({ op, a: seg.horiz ? op.pos_x : op.pos_y, b: (seg.horiz ? op.pos_x + op.width : op.pos_y + op.depth) }))
    .sort((p, q) => p.a - q.a);
  const wallPick = seg.side ? (o.erasing ? `w:${seg.id}` : undefined) : `p:${seg.id}`;
  const wallDrag = seg.side || !o.editable ? undefined : seg.id;
  const fade = o.fullWalls && !o.solidWalls && seg.side ? seg.side : undefined;
  // ทาสีผนัง (รอบ 4b): สีแต่ละด้าน = แผ่นบางแปะผิวผนังด้านนั้น (เฉพาะช่วงผนังทึบ) · สองสี = แบ่งที่ความสูง sh
  const own0 = seg.side ? undefined : parts.find((x) => x.id === seg.id);
  const perim = seg.side ? wallPaint?.[seg.side] : undefined;
  const spec = { a: seg.side ? (PERIM_INNER[seg.side] === "a" ? perim?.i : perim?.o) : own0?.paint?.a, b: seg.side ? (PERIM_INNER[seg.side] === "b" ? perim?.i : perim?.o) : own0?.paint?.b };
  const SKIN = 0.008;
  const skin = (a: number, b: number, z: number, h: number, face: "a" | "b", sp: PaintSpec, extra: Partial<StageBox>) => {
    const bands: [number, number, string][] = sp.c2 && sp.sh != null ? [[z, Math.min(z + h, sp.sh), sp.c2], [Math.max(z, sp.sh), z + h, sp.c]] : [[z, z + h, sp.c]];
    for (const [z0, z1, c] of bands) {
      if (z1 - z0 < 0.005) continue;
      const base = { z: z0, h: z1 - z0, color: c, edges: false, pick: wallPick, dragId: wallDrag, fade, ...extra, ...(sp.f ? { tex: sp.f } : {}) };
      out.push(seg.horiz ? { x: a, y: face === "a" ? seg.y - SKIN : seg.y + seg.d, w: b - a, d: SKIN, ...base } : { x: face === "a" ? seg.x - SKIN : seg.x + seg.w, y: a, w: SKIN, d: b - a, ...base });
    }
  };
  const box = (a: number, b: number, z: number, h: number, color: string, extra: Partial<StageBox> = {}) => {
    if (b - a < 0.005) return;
    out.push(seg.horiz ? { x: a, y: seg.y, z, w: b - a, d: seg.d, h, color, edges: false, pick: wallPick, dragId: wallDrag, fade, ...extra }
      : { x: seg.x, y: a, z, w: seg.w, d: b - a, h, color, edges: false, pick: wallPick, dragId: wallDrag, fade, ...extra });
    if (color === WALL_C) { if (spec.a) skin(a, b, z, h, "a", spec.a, extra); if (spec.b) skin(a, b, z, h, "b", spec.b, extra); }
  };
  // ผนังกระจก (ผนังภายใน · 2026-12-10): กระจกโชว์เต็มสูงเสมอแม้โหมดผนังเตี้ย (โปร่ง ไม่บังของ) · ครึ่งบน = ล่างทึบ 1 ม.
  const own = seg.side ? undefined : parts.find((x) => x.id === seg.id);
  const glassFrom = own ? wallGlassFrom(own) : null;
  // รอบ 4: ครึ่งตัว = เตี้ย 1.1 ม. เสมอ · รั้ว/ตะแกรง = โปร่งเต็มสูง · สมาร์ทบอร์ด = กระจกบน + กระดานเข้มด้านล่าง
  const wst = own ? partStyle(own) : null;
  const topH = wst === "half" ? HALF_WALL_H : wst === "fence" || glassFrom != null ? Math.max(WALL_H, WALL_FULL) : WALL_H;
  /** ชิ้นผนังช่วง a→b สูง z→z+h ตามแบบผนัง (ทึบ/กระจก/ครึ่งบน) */
  const piece = (a: number, b: number, z: number, h: number, extra: Partial<StageBox> = {}) => {
    if (h < 0.005) return;
    if (wst === "fence") { box(a, b, z, h, FENCE_C, { opacity: 0.22, edges: true, ...extra, fade: undefined }); return; }
    if (glassFrom == null) { box(a, b, z, h, WALL_C, extra); return; }
    const cut = Math.min(Math.max(glassFrom, z), z + h);
    if (cut > z + 0.005) box(a, b, z, cut - z, wst === "smart" ? BOARD_C : WALL_C, extra);
    if (z + h > cut + 0.005) box(a, b, cut, z + h - cut, GLASS, { opacity: 0.32, edges: true, ...extra, fade: undefined });
  };
  // ผนังเต็มสูง + แถบสีเข้มด้านบน (มองแปลน 2D เห็นแนวผนังชัด · ผนังกระจก = แถบฟ้า)
  const full = (a: number, b: number) => {
    piece(a, b, 0, topH);
    if (wst === "fence" && b - a > 0.3) for (let k = a; k <= b + 1e-6; k += Math.max(0.6, (b - a) / Math.max(1, Math.round((b - a) / 1.5)))) box(Math.min(k, b) - 0.03, Math.min(k, b) + 0.03, 0, topH, FRAME_C);   // เสารั้ว
    if (wst === "fence") { box(a, b, topH - 0.04, 0.04, FRAME_C); box(a, b, 0.1, 0.04, FRAME_C); }
    if (glassFrom != null && b - a > 0.6) for (let k = a + 1.2; k < b - 0.3; k += 1.2) box(k - 0.025, k + 0.025, glassFrom, topH - glassFrom, FRAME_C);   // เสากรอบกระจกทุก 1.2 ม.
    const tc = wst === "fence" ? FRAME_C : glassFrom == null ? WALL_TOP : GLASS_TOP;
    if (b - a >= 0.005) plates.push(seg.horiz ? { x: a, y: seg.y, z: topH + 0.002, w: b - a, d: seg.d, color: tc, pick: wallPick, dragId: wallDrag, fade } : { x: seg.x, y: a, z: topH + 0.002, w: seg.w, d: b - a, color: tc, pick: wallPick, dragId: wallDrag, fade });
  };
  let cur = along;
  for (const m of mine) {
    full(cur, m.a);
    const pick = `p:${m.op.id}`, dragId = o.editable ? m.op.id : undefined;
    const sel = isPicked(o, "part", m.op.id);
    const hit = o.hits?.includes(m.op.id);
    if (m.op.kind === "window") {
      // ความสูงหน้าต่างตั้งได้ (ขอบล่าง/บนสุด) · ผนังตัดเตี้ยแบบเกมจัดบ้าน = ตัดแค่ผนัง กระจกยังเต็มขนาดจริง (เจ้าของสั่ง 2026-12-09)
      const ov = openingVert(m.op);
      const sill = Math.min(ov.sill, topH), gt = Math.min(topH, ov.top);
      piece(m.a, m.b, 0, sill, { pick, dragId });
      if (ov.top > ov.sill + 0.01) {
        box(m.a, m.b, ov.sill, ov.top - ov.sill, GLASS, { opacity: 0.45, edges: true, pick, dragId, fade: undefined });
        windowFrame(partStyle(m.op), m.a, m.b, ov.sill, ov.top, (a, b, z, h) => box(a, b, z, h, FRAME_C, { pick, dragId, fade: undefined }));
      }
      if (topH > gt + 0.01) piece(m.a, m.b, gt, topH - gt, { pick, dragId });   // ผนังเหนือหน้าต่าง (ผนังเต็ม)
    } else if (m.op.kind === "gap") {
      // ช่องโล่ง (ยางลบเจาะผนังรอบตึก) = ไม่มีผนังช่วงนี้ · มีแค่กล่องกดได้ด้านล่าง
      plates.push({ x: m.op.pos_x, y: m.op.pos_y, z: 0.01, w: m.op.width, d: m.op.depth, color: WALL_TOP, opacity: 0.25 });
    } else {
      // บานประตูเปิดตั้งฉาก (ฝั่งในตึก) + พื้นที่เปิดประตู (ห้ามวางของ) · แบบม้วน/เลื่อน = บานปิดอยู่ในแนวผนัง (2026-12-10)
      const L = m.b - m.a;
      const inward = m.op.swing ? doorDir(m.op, m.op.swing, W, D) : seg.side === "s" || seg.side === "e" ? -1 : 1;
      const leafAt = m.op.swing?.endsWith("2") ? m.b - 0.05 : m.a;   // บานพับต้น/ปลายช่อง
      const ds = partStyle(m.op), dTop = Math.min(openingVert(m.op).top, Math.max(topH, WALL_H));
      const leafC = ds === "glass" ? GLASS : ds === "steel_hinged" ? STEEL_D : ds === "fire" ? FIRE_C : DOOR_C;
      const leafX: Partial<StageBox> = ds === "glass" ? { opacity: 0.5, edges: true } : {};
      if (ds === "roller") {
        // ประตูม้วนเหล็ก: แผ่นลอนปิดในแนวผนัง + กล่องม้วนด้านบน
        box(m.a, m.b, 0, dTop - 0.25, STEEL_C, { pick, dragId, edges: true });
        for (let z = 0.3; z < dTop - 0.3; z += 0.3) box(m.a, m.b, z, 0.02, STEEL_D, { pick, dragId });
        box(m.a - 0.05, m.b + 0.05, dTop - 0.25, 0.25, STEEL_D, { pick, dragId, edges: true });
      } else if (ds === "open") {
        // ช่องประตูโล่ง: ไม่มีบาน · มีแค่วงกบบาง ๆ
        box(m.a - 0.04, m.a, 0, dTop, FRAME_C, { pick, dragId }); box(m.b, m.b + 0.04, 0, dTop, FRAME_C, { pick, dragId });
      } else if (ds === "steel_sliding" || ds === "sliding") {
        // บานเลื่อน (เหล็ก/ไม้): บานในแนวผนัง + รางเลื่อนด้านบน + เส้นกลางบาน
        box(m.a, m.b, 0, dTop - 0.08, ds === "sliding" ? DOOR_C : STEEL_D, { pick, dragId, edges: true });
        box(m.a + L / 2 - 0.015, m.a + L / 2 + 0.015, 0.1, dTop - 0.3, FRAME_C, { pick, dragId });
        box(m.a - 0.1, m.b + 0.1, dTop - 0.08, 0.08, FRAME_C, { pick, dragId });
      } else if (ds === "double") {
        // บานเปิดคู่: 2 บานครึ่งความกว้าง เปิดตั้งฉากเข้าในตึกจากวงกบ 2 ข้าง
        const h2 = Math.min(openingVert(m.op).top - 0.05, WALL_H * 0.9), L2 = L / 2;
        if (seg.horiz) {
          const y0 = inward > 0 ? seg.y + seg.d : seg.y - L2;
          out.push({ x: m.a, y: y0, z: 0, w: 0.05, d: L2, h: h2, color: leafC, edges: false, pick, dragId }, { x: m.b - 0.05, y: y0, z: 0, w: 0.05, d: L2, h: h2, color: leafC, edges: false, pick, dragId });
        } else {
          const x0 = inward > 0 ? seg.x + seg.w : seg.x - L2;
          out.push({ x: x0, y: m.a, z: 0, w: L2, d: 0.05, h: h2, color: leafC, edges: false, pick, dragId }, { x: x0, y: m.b - 0.05, z: 0, w: L2, d: 0.05, h: h2, color: leafC, edges: false, pick, dragId });
        }
      } else if (seg.horiz) {
        const y0 = inward > 0 ? seg.y + seg.d : seg.y - L;
        out.push({ x: leafAt, y: y0, z: 0, w: 0.05, d: L, h: Math.min(openingVert(m.op).top - 0.05, WALL_H * 0.9), color: leafC, edges: false, pick, dragId, ...leafX });
      } else {
        const x0 = inward > 0 ? seg.x + seg.w : seg.x - L;
        out.push({ x: x0, y: leafAt, z: 0, w: L, d: 0.05, h: Math.min(openingVert(m.op).top - 0.05, WALL_H * 0.9), color: leafC, edges: false, pick, dragId, ...leafX });
      }
      const dt = openingVert(m.op).top;
      if (topH > dt + 0.05) piece(m.a, m.b, dt, topH - dt, { pick, dragId });   // ทับหลังประตู (ผนังเต็ม)
      if (ds === "fire") { const c0 = (m.a + m.b) / 2; box(c0 - 0.18, c0 + 0.18, dt + 0.08, 0.16, EXIT_C, { pick, dragId, glow: true }); }   // ป้ายทางออกเหนือประตูหนีไฟ
      const c = doorClearance(m.op, wallSegments(parts.filter((x) => x.id !== m.op.id), W, D), W, D);
      if (c) plates.push({ x: c.pos_x, y: c.pos_y, z: 0.012, w: c.width, d: c.depth, color: GLASS, opacity: 0.18 });
    }
    // กล่องกดได้คลุมช่องเปิด (ไม่เห็น) + กรอบเลือก (หน้าต่างสูงกว่าผนังเตี้ย = คลุมถึงขอบบนกระจก)
    out.push({ x: m.op.pos_x, y: m.op.pos_y, z: 0, w: m.op.width, d: m.op.depth, h: Math.max(openingH(m.op), topH), color: "#000000", opacity: 0, edges: false, pick, dragId,
      outline: sel ? "sel" : hit ? "hit" : null });
    cur = m.b;
  }
  full(cur, along + len);
  // เครื่องมือทาสีผนัง: แผ่นใส (มองไม่เห็น) คลุมแต่ละด้าน → กดแล้วรู้ว่าด้านไหน
  if (o.paintWalls) {
    // แต่ละด้าน = ครึ่งความหนาผนังฝั่งนั้น + ยื่นออก 6 ซม. (มองจากบนก็กดโดน · มุมข้างโดนด้านที่หันมาก่อน)
    const half = (seg.horiz ? seg.d : seg.w) / 2, out0 = 0.06, faces: ["a" | "b", string][] = [["a", seg.side ? (PERIM_INNER[seg.side] === "a" ? "i" : "o") : "a"], ["b", seg.side ? (PERIM_INNER[seg.side] === "b" ? "i" : "o") : "b"]];
    for (const [side, name] of faces) {
      const pk = `wf:${seg.id}:${name}`;
      out.push(seg.horiz ? { x: along, y: side === "a" ? seg.y - out0 : seg.y + half, z: 0, w: len, d: half + out0, h: topH + 0.02, color: "#000000", opacity: 0, edges: false, pick: pk, fade }
        : { x: side === "a" ? seg.x - out0 : seg.x + half, y: along, z: 0, w: half + out0, d: len, h: topH + 0.02, color: "#000000", opacity: 0, edges: false, pick: pk, fade });
    }
  }
}

/** กรอบหน้าต่างตามแบบ: บานเลื่อน = เส้นกลาง · กระทุ้ง = คานบน · ช่องแสงยาว = เส้นแบ่งทุก 1 ม. · บานเกล็ด = ระแนงแนวนอน · กระจกบานใหญ่ = กรอบรอบ */
function windowFrame(style: string | null, a: number, b: number, sill: number, top: number, bar: (a: number, b: number, z: number, h: number) => void) {
  const t = 0.04, h = top - sill, L = b - a;
  if (style === "louver") { for (let z = sill + 0.08; z < top - 0.04; z += 0.1) bar(a, b, z, 0.015); return; }
  bar(a, b, top - t, t); bar(a, b, sill, t);
  if (style === "sliding") bar(a + L / 2 - t / 2, a + L / 2 + t / 2, sill, h);
  else if (style === "awning") bar(a, b, top - h * 0.3, t);
  else if (style === "strip") for (let k = a + 1; k < b - 0.2; k += 1) bar(k - t / 2, k + t / 2, sill, h);
  else if (style === "picture" || style === "fixed") { bar(a, a + t, sill, h); bar(b - t, b, sill, h); }
}

/** โครงอาคารทั้งชั้น: ผนังรอบตึก (+ มุม) · ผนังภายใน · เสา · บันได · ประตู/หน้าต่าง */
/** บันไดเชื่อมชั้น (รอบ ② · 2026-12-10): upName/downName = ชั้นปลายทาง · holes = ช่องบันไดจากชั้นล่าง · stairH = บันไดสูงถึง (หน้าตึก = ถึงพื้นชั้นบน) */
type StairCtx = { upName?: string; downName?: string; downId?: string; holes?: WhFloorPart[]; stairH?: number; /** สีผนังรอบตึกของชั้นนี้ */ wallPaint?: FloorPaint | null };
const RAIL_C = "#5F5E5A", HOLE_C = "#2C2C2A";
/** ราวกันตกเส้นตรง (เสาทุก ~1 ม. + ราวบน) */
function railLine(x0: number, y0: number, x1: number, y1: number, z: number, out: StageBox[], pick?: string) {
  const horiz = Math.abs(y1 - y0) < 1e-6, L = horiz ? x1 - x0 : y1 - y0, t = 0.04, h = 1.0;
  if (L <= 0.05) return;
  const n = Math.max(1, Math.round(L / 1));
  for (let i = 0; i <= n; i++) { const a = (L - t) * (i / n); out.push(horiz ? { x: x0 + a, y: y0 - t / 2, z, w: t, d: t, h, color: RAIL_C, edges: false, pick } : { x: x0 - t / 2, y: y0 + a, z, w: t, d: t, h, color: RAIL_C, edges: false, pick }); }
  out.push(horiz ? { x: x0, y: y0 - t / 2, z: z + h - t, w: L, d: t, h: t, color: RAIL_C, edges: false, pick } : { x: x0 - t / 2, y: y0, z: z + h - t, w: t, d: L, h: t, color: RAIL_C, edges: false, pick });
}

type R4 = { pos_x: number; pos_y: number; width: number; depth: number };
/** บันไดตรง/หักกลาง (2026-12-11 ความหมาย AB + ข้อเสนอ 1-4): ตัวบันได ทึบ/โปร่ง/ห้องใต้บันได · ชานพักเป็นแผ่นบนเสา (ใต้วางของได้) · ราวเหล็ก/กระจก/ไม่มี
 *  รูปทรงจาก stairFlights — ตัวเดียวกับช่องพื้นชั้นบนและการชน */
function drawStairBody(p: WhFloorPart, topZ: number, out: StageBox[], pick: string, dragId?: string) {
  const { flights, landings } = stairFlights(p, topZ), body = stairBody(p), rail = stairRail(p);
  const bx = (r: R4, z: number, h: number, color: string, x: Partial<StageBox> = {}) => { if (h > 0.001 && r.width > 0.001 && r.depth > 0.001) out.push({ x: r.pos_x, y: r.pos_y, z, w: r.width, d: r.depth, h, color, edges: false, pick, dragId, ...x }); };
  const TREAD = 0.05, STR = 0.05, PANEL = 0.04, PANEL_C = "#C9C6BA", RH = 0.9;
  const under = (f: StairFlight, i: number) => Math.max(0, f.z0 + (i / f.n) * (f.z1 - f.z0) - STAIR_UNDER);   // ท้องแม่บันไดใต้ขั้นที่ i
  /** แถบบาง ๆ ตามขอบด้านยาวของขั้น (side 0 = ขอบต่ำของแกนขวาง · 1 = ขอบสูง) */
  const sideStrip = (r: R4, alongX: boolean, side: 0 | 1, t: number): R4 => alongX
    ? { pos_x: r.pos_x, pos_y: side ? r.pos_y + r.depth - t : r.pos_y, width: r.width, depth: t }
    : { pos_x: side ? r.pos_x + r.width - t : r.pos_x, pos_y: r.pos_y, width: t, depth: r.depth };
  const railDone = new Set<string>();
  flights.forEach((f, fi) => {
    const steps = flightSteps(f), alongX = f.dir[0] === "x";
    steps.forEach((s, i) => {
      const c = shade(STAIR_C, (i + fi) % 2 ? -0.05 : 0);
      if (body === "solid") { bx(s.r, 0, s.top, c); return; }
      bx(s.r, s.top - TREAD, TREAD, c, { edges: true });                                   // ลูกขั้นลอย
      for (const sd of [0, 1] as const) { const z0 = under(f, i); bx(sideStrip(s.r, alongX, sd, STR), z0, s.top - TREAD - z0, STEEL_D); }   // แม่บันได 2 ข้าง
    });
    // ราวจับ 2 ข้างของช่วง (ขอบที่ซ้ำกับช่วงอื่น เช่น กลางตัว U = วาดครั้งเดียว)
    if (rail !== "none") for (const sd of [0, 1] as const) {
      const e = sideStrip(f.r, alongX, sd, 0), key = alongX ? `h${e.pos_y.toFixed(3)}:${e.pos_x.toFixed(3)}` : `v${e.pos_x.toFixed(3)}:${e.pos_y.toFixed(3)}`;
      if (railDone.has(key)) continue; railDone.add(key);
      steps.forEach((s, i) => {
        const strip = sideStrip(s.r, alongX, sd, 0.04);
        if (rail === "glass") bx(strip, s.top, RH - 0.04, GLASS, { opacity: 0.25, edges: true });
        else if (i % 2 === 0) bx(alongX ? { ...strip, pos_x: strip.pos_x + strip.width / 2 - 0.02, width: 0.04 } : { ...strip, pos_y: strip.pos_y + strip.depth / 2 - 0.02, depth: 0.04 }, s.top, RH, RAIL_C);
        bx(strip, s.top + RH - 0.04, 0.04, RAIL_C);
      });
    }
  });
  // ห้องใต้บันได (ข้อเสนอ 3 + 2026-12-11 ข้อ 5-7): ผนังใต้ช่วงสุดท้าย ทึบ/กระจก/ครึ่งกระจก · ประตูด้านปลายสูงหรือด้านข้าง เลื่อน/ลากได้ · บานเปิด/บานเลื่อน/ช่องโล่ง
  const last = flights[flights.length - 1];
  if (body === "room" && last) {
    const cfg = p.stair ?? {}, wallKind = cfg.roomWall ?? "solid", g = stairRoomDoor(p);
    const steps = flightSteps(last), alongX = last.dir[0] === "x";
    const doorDrag = dragId ? `sdoor:${p.id}` : undefined;
    const wallBox = (r: R4, z0: number, z1: number) => {
      if (z1 - z0 <= 0.01) return;
      if (wallKind === "glass") { bx(r, z0, z1 - z0, GLASS, { opacity: 0.3, edges: true }); return; }
      if (wallKind === "half") { const m = Math.min(z1, Math.max(z0, 1.0)); bx(r, z0, m - z0, PANEL_C, { edges: true }); bx(r, m, z1 - m, GLASS, { opacity: 0.3, edges: true }); return; }
      bx(r, z0, z1 - z0, PANEL_C, { edges: true });
    };
    // แถบผนังที่ทับช่องประตู → แยกเป็นส่วนนอกช่อง (เต็มสูง) + เหนือประตู
    const runX = (r: R4) => r.width >= r.depth;
    const sameLine = (r: R4, d: R4) => (runX(r) ? Math.abs(r.pos_y - d.pos_y) < 1e-3 && runX(d) : Math.abs(r.pos_x - d.pos_x) < 1e-3 && !runX(d));
    let doorTop = g ? g.h : 0;
    const strips: { r: R4; h: number }[] = [];
    steps.forEach((s0, i) => { for (const sd of [0, 1] as const) strips.push({ r: sideStrip(s0.r, alongX, sd, PANEL), h: under(last, i) }); });
    const r = last.r, endFace: R4 = last.dir === "x+" ? { pos_x: r.pos_x + r.width - PANEL, pos_y: r.pos_y, width: PANEL, depth: r.depth } : last.dir === "x-" ? { pos_x: r.pos_x, pos_y: r.pos_y, width: PANEL, depth: r.depth }
      : last.dir === "y+" ? { pos_x: r.pos_x, pos_y: r.pos_y + r.depth - PANEL, width: r.width, depth: PANEL } : { pos_x: r.pos_x, pos_y: r.pos_y, width: r.width, depth: PANEL };
    strips.push({ r: endFace, h: under(last, steps.length - 1) });
    if (g) for (const sp of strips) if (sameLine(sp.r, g.door)) {   // ประตูต้องไม่สูงเกินผนังตรงนั้น (ภาพนี้อาจเตี้ยกว่าความสูงจริง)
      const [a0, a1] = runX(sp.r) ? [sp.r.pos_x, sp.r.pos_x + sp.r.width] : [sp.r.pos_y, sp.r.pos_y + sp.r.depth], [d0, d1] = runX(g.door) ? [g.door.pos_x, g.door.pos_x + g.door.width] : [g.door.pos_y, g.door.pos_y + g.door.depth];
      if (Math.min(a1, d1) - Math.max(a0, d0) > 1e-3) doorTop = Math.min(doorTop, sp.h - 0.05);
    }
    for (const sp of strips) {
      if (!g || !sameLine(sp.r, g.door)) { wallBox(sp.r, 0, sp.h); continue; }
      const X = runX(sp.r), a0 = X ? sp.r.pos_x : sp.r.pos_y, a1 = a0 + (X ? sp.r.width : sp.r.depth), d0 = X ? g.door.pos_x : g.door.pos_y, d1 = d0 + (X ? g.door.width : g.door.depth);
      const cut = (u0: number, u1: number): R4 => (X ? { ...sp.r, pos_x: u0, width: u1 - u0 } : { ...sp.r, pos_y: u0, depth: u1 - u0 });
      if (d0 > a0) wallBox(cut(a0, Math.min(a1, d0)), 0, sp.h);
      if (d1 < a1) wallBox(cut(Math.max(a0, d1), a1), 0, sp.h);
      if (Math.min(a1, d1) > Math.max(a0, d0)) wallBox(cut(Math.max(a0, d0), Math.min(a1, d1)), doorTop, sp.h);
    }
    if (g && doorTop > 0.5) {
      const dr = g.door, X = runX(dr), type = cfg.doorType ?? "hinged";
      const dx: Partial<StageBox> = { edges: true, dragId: doorDrag };
      if (type === "hinged") bx(dr, 0, doorTop, DOOR_C, dx);
      else if (type === "slide") {   // บานเลื่อนเปิดค้างครึ่งบาน + รางด้านบน
        const off = ROOM_DOOR.w * 0.45, leaf = X ? { ...dr, pos_x: dr.pos_x + off, pos_y: dr.pos_y + (dr.pos_y > last.r.pos_y ? PANEL : -PANEL) } : { ...dr, pos_y: dr.pos_y + off, pos_x: dr.pos_x + (dr.pos_x > last.r.pos_x ? PANEL : -PANEL) };
        bx(leaf, 0, doorTop, DOOR_C, dx);
        bx(X ? { ...leaf, pos_x: dr.pos_x, width: dr.width + off } : { ...leaf, pos_y: dr.pos_y, depth: dr.depth + off }, doorTop, 0.04, STEEL_D);
      } else {   // ช่องโล่ง: วงกบเหล็ก
        const t = 0.05;
        bx(X ? { ...dr, width: t } : { ...dr, depth: t }, 0, doorTop, STEEL_D, dx);
        bx(X ? { ...dr, pos_x: dr.pos_x + dr.width - t, width: t } : { ...dr, pos_y: dr.pos_y + dr.depth - t, depth: t }, 0, doorTop, STEEL_D, dx);
        bx(dr, doorTop - t, t, STEEL_D, dx);
      }
      if (doorDrag) bx({ pos_x: dr.pos_x - 0.05, pos_y: dr.pos_y - 0.05, width: dr.width + 0.1, depth: dr.depth + 0.1 }, 0, doorTop, "#000000", { opacity: 0, dragId: doorDrag });   // ที่จับลากประตู
    }
  }
  // ชานพัก = แผ่นบนเสา 4 ต้น (ใต้ชานพักโล่ง วางของเตี้ยกว่าแผ่นได้) + ราวขอบที่ไม่มีบันไดต่อ
  for (const l of landings) {
    bx(l.r, l.z - LANDING_SLAB, LANDING_SLAB, shade(STAIR_C, -0.08), { edges: true });
    for (const q of landingPosts(l.r)) bx(q, 0, l.z - LANDING_SLAB, STEEL_D);
    if (rail === "none") continue;
    const r = l.r, edges: [number, number, number, number][] = [[r.pos_x, r.pos_y, r.pos_x + r.width, r.pos_y], [r.pos_x, r.pos_y + r.depth, r.pos_x + r.width, r.pos_y + r.depth], [r.pos_x, r.pos_y, r.pos_x, r.pos_y + r.depth], [r.pos_x + r.width, r.pos_y, r.pos_x + r.width, r.pos_y + r.depth]];
    const touches = (e: [number, number, number, number]) => flights.some((f) => {
      const q = f.r, E = 1e-4;
      if (e[1] === e[3]) return (Math.abs(q.pos_y - e[1]) < E || Math.abs(q.pos_y + q.depth - e[1]) < E) && q.pos_x < e[2] - E && q.pos_x + q.width > e[0] + E;
      return (Math.abs(q.pos_x - e[0]) < E || Math.abs(q.pos_x + q.width - e[0]) < E) && q.pos_y < e[3] - E && q.pos_y + q.depth > e[1] + E;
    });
    for (const e of edges) {
      if (touches(e)) continue;
      const horiz = e[1] === e[3], strip: R4 = horiz ? { pos_x: e[0], pos_y: e[1] - (e[1] > r.pos_y ? 0.04 : 0), width: e[2] - e[0], depth: 0.04 } : { pos_x: e[0] - (e[0] > r.pos_x ? 0.04 : 0), pos_y: e[1], width: 0.04, depth: e[3] - e[1] };
      if (rail === "glass") bx(strip, l.z, RH - 0.04, GLASS, { opacity: 0.25, edges: true });
      else { const L = horiz ? strip.width : strip.depth, n = Math.max(1, Math.round(L / 0.8)); for (let i = 0; i <= n; i++) { const a = (L - 0.04) * (i / n); bx(horiz ? { ...strip, pos_x: strip.pos_x + a, width: 0.04 } : { ...strip, pos_y: strip.pos_y + a, depth: 0.04 }, l.z, RH, RAIL_C); } }
      bx(strip, l.z + RH - 0.04, 0.04, RAIL_C);
    }
  }
}

function drawStructure(parts: WhFloorPart[], o: Opts, W: number, D: number, out: StageBox[], plates: StagePlate[], labels: StageLabel[], ctx: StairCtx = {}) {
  const segs = wallSegments(parts, W, D);
  const openings = parts.filter((p) => isOpening(p.kind));
  for (const s of segs) drawWall(s, openings, o, out, plates, W, D, parts, ctx.wallPaint);
  for (const [x, y, side] of [[-WALL_T, -WALL_T, "n"], [W, -WALL_T, "n"], [-WALL_T, D, "s"], [W, D, "s"]] as [number, number, "n" | "s"][]) {
    const fade = o.fullWalls && !o.solidWalls ? side : undefined;
    out.push({ x, y, z: 0, w: WALL_T, d: WALL_T, h: WALL_H, color: WALL_C, edges: false, fade });
    plates.push({ x, y, z: WALL_H + 0.002, w: WALL_T, d: WALL_T, color: WALL_TOP, fade });
  }
  for (const p of parts) {
    const sel = isPicked(o, "part", p.id), hit = o.hits?.includes(p.id);
    const pick = `p:${p.id}`, dragId = o.editable ? p.id : undefined;
    const outline = sel ? "sel" as const : hit ? "hit" as const : null;
    if (p.kind === "wall") {
      if (outline) out.push({ x: p.pos_x - 0.04, y: p.pos_y - 0.04, z: 0, w: p.width + 0.08, d: p.depth + 0.08, h: WALL_H + 0.04, color: "#000000", opacity: 0, outline, dragId });
    } else if (p.kind === "column") {
      // เสาทาสีได้ (ข้อเสนอ 7): สีเดียวทุกด้าน · สองสี = ล่าง/บน
      const sp = p.paint?.a;
      if (sp?.c2 && sp.sh != null && sp.sh < COL_H) {
        out.push({ x: p.pos_x, y: p.pos_y, z: 0, w: p.width, d: p.depth, h: sp.sh, color: sp.c2, outline: null, pick, dragId, ...(sp.f ? { tex: sp.f } : {}) });
        out.push({ x: p.pos_x, y: p.pos_y, z: sp.sh, w: p.width, d: p.depth, h: COL_H - sp.sh, color: sp.c, outline: null, pick, dragId, ...(sp.f ? { tex: sp.f } : {}) });
        if (outline) out.push({ x: p.pos_x - 0.02, y: p.pos_y - 0.02, z: 0, w: p.width + 0.04, d: p.depth + 0.04, h: COL_H + 0.02, color: "#000000", opacity: 0, outline, dragId });
      } else out.push({ x: p.pos_x, y: p.pos_y, z: 0, w: p.width, d: p.depth, h: COL_H, color: sp?.c ?? COL_C, outline, pick, dragId, ...(sp?.f ? { tex: sp.f } : {}) });
    } else if (p.kind === "stairs" && partStyle(p) !== "ramp") {
      // บันไดตรง/หักกลาง (ทึบ/โปร่ง/ห้องใต้บันได · ชานพักบนเสา · ราว) · ลิฟต์ขนของ (ปล่องกระจก + พื้นยก) — เชื่อมชั้นบนเหมือนกัน
      const topZ = ctx.stairH ?? COL_H * 0.9;
      if (partStyle(p) === "lift") {
        const vertical = stairVertical(p), len = vertical ? p.depth : p.width, wid = vertical ? p.width : p.depth;
        const sb = (al0: number, ac: number, alLen: number, acLen: number, z: number, h: number, color: string, x: Partial<StageBox> = {}, al = p.stair?.rev ? len - al0 - alLen : al0) => out.push(vertical
          ? { x: p.pos_x + ac, y: p.pos_y + al, z, w: acLen, d: alLen, h, color, edges: false, pick, dragId, ...x }
          : { x: p.pos_x + al, y: p.pos_y + ac, z, w: alLen, d: acLen, h, color, edges: false, pick, dragId, ...x });
        const H2 = Math.max(COL_H, topZ) + 0.2;
        for (const [al, ac] of [[0, 0], [len - 0.08, 0], [0, wid - 0.08], [len - 0.08, wid - 0.08]]) sb(al, ac, 0.08, 0.08, 0, H2, STEEL_D);
        sb(0.04, 0.04, len - 0.08, wid - 0.08, 0, H2, GLASS, { opacity: 0.18, edges: true });
        sb(0.08, 0.08, len - 0.16, wid - 0.16, 0, 0.12, STEEL_C, { edges: true });   // พื้นลิฟต์
        sb(len - 0.06, wid * 0.2, 0.04, wid * 0.6, 0, 2.1, STEEL_D, { edges: true });   // ประตูลิฟต์ (ด้านปลาย)
      } else drawStairBody(p, topZ, out, pick, dragId);
      if (outline) for (const r of stairFootprint(p)) out.push({ x: r.pos_x - 0.04, y: r.pos_y - 0.04, z: 0, w: r.width + 0.08, d: r.depth + 0.08, h: topZ + 0.04, color: "#000000", opacity: 0, outline, dragId });
      labels.push({ own: p.id, text: `${p.label || (partStyle(p) === "straight" ? "บันได" : styleDef("stairs", partStyle(p))?.label) || "บันได"}${ctx.upName ? ` · ขึ้น ${ctx.upName}` : ""}`, x: p.pos_x + p.width / 2, y: p.pos_y + p.depth / 2, z: Math.max(COL_H, topZ) + 0.3, size: 0.45, color: "#5F5E5A" });
    } else if (p.kind === "stairs") {
      // ขั้นบันไดไล่สูงขึ้นตามด้านยาว (ทางลาด = ขั้นถี่ ๆ ไม่มีลูกตั้งให้เห็น)
      const ramp = partStyle(p) === "ramp";
      const vertical = stairVertical(p);
      const len = vertical ? p.depth : p.width;
      const n = ramp ? Math.max(8, Math.min(40, Math.round(len / 0.15))) : Math.max(3, Math.min(16, Math.round(len / 0.28)));
      const step = len / n, topZ = ctx.stairH ?? COL_H * 0.9;
      for (let i = 0; i < n; i++) {
        const h = ((i + 1) / n) * topZ, at = (p.stair?.rev ? n - 1 - i : i) * step;
        // ราวกันตก 2 ข้าง (ข้อเสนอ 3): เสาทุก 2 ขั้น + ราวจับไล่ตามขั้น
        const t = 0.04;
        for (const side of [0, 1]) {
          const sx = vertical ? p.pos_x + (side ? p.width - t : 0) : p.pos_x + at, sy = vertical ? p.pos_y + at : p.pos_y + (side ? p.depth - t : 0);
          if (i % (ramp ? 6 : 2) === 0) out.push(vertical ? { x: sx, y: sy + step / 2 - t / 2, z: h, w: t, d: t, h: 0.9, color: RAIL_C, edges: false, pick, dragId } : { x: sx + step / 2 - t / 2, y: sy, z: h, w: t, d: t, h: 0.9, color: RAIL_C, edges: false, pick, dragId });
          out.push(vertical ? { x: sx, y: sy, z: h + 0.86, w: t, d: step, h: t, color: RAIL_C, edges: false, pick, dragId } : { x: sx, y: sy, z: h + 0.86, w: step, d: t, h: t, color: RAIL_C, edges: false, pick, dragId });
        }
        out.push(vertical ? { x: p.pos_x, y: p.pos_y + at, z: 0, w: p.width, d: step, h, color: shade(STAIR_C, i % 2 ? -0.05 : 0), edges: false, pick, dragId }
          : { x: p.pos_x + at, y: p.pos_y, z: 0, w: step, d: p.depth, h, color: shade(STAIR_C, i % 2 ? -0.05 : 0), edges: false, pick, dragId });
      }
      if (outline) out.push({ x: p.pos_x - 0.04, y: p.pos_y - 0.04, z: 0, w: p.width + 0.08, d: p.depth + 0.08, h: topZ + 0.04, color: "#000000", opacity: 0, outline, dragId });
      labels.push({ own: p.id, text: `${p.label || (ramp ? "ทางลาด" : "บันได")}${ctx.upName ? ` · ขึ้น ${ctx.upName}` : ""}`, x: p.pos_x + p.width / 2, y: p.pos_y + p.depth / 2, z: Math.max(COL_H, topZ) + 0.3, size: 0.45, color: "#5F5E5A" });
    }
    if (p.label && (p.kind === "door" || p.kind === "window" || p.kind === "column")) labels.push({ own: p.id, text: p.label, x: p.pos_x + p.width / 2, y: p.pos_y + p.depth / 2, z: (p.kind === "column" ? COL_H : openingH(p)) + 0.3, size: 0.4, color: "#5F5E5A" });
  }
  // ช่องบันไดจากชั้นล่าง (รอบ ②): พื้นเป็นช่องมืด + ขั้นบันไดลง + ราวกันตก 3 ด้าน (เว้นด้านที่ขึ้นมาถึง) · แตะ = ไปชั้นล่าง
  // ctx.holes = บันไดของชั้นล่าง (รูปทรงเต็ม) → ช่องพื้น + ราว + เส้นขั้น ตามรูปทรงจริง (ตัว L = 2 ชิ้น)
  for (const src of ctx.holes ?? []) {
    const pick = ctx.downId ? `sg:${ctx.downId}` : undefined;
    const fp = stairHoleRects(src);   // เจาะเฉพาะตรงที่บันไดโผล่ขึ้นมา (ส่วนที่เหลือเป็นพื้นชั้นนี้ วางของได้)
    for (const r of fp) {
      plates.push({ x: r.pos_x, y: r.pos_y, z: 0.006, w: r.width, d: r.depth, color: HOLE_C, opacity: 0.6 });
      out.push({ x: r.pos_x, y: r.pos_y, z: 0, w: r.width, d: r.depth, h: 1.0, color: "#000000", opacity: 0, edges: false, pick });
    }
    for (const r of stairHoleSteps(src)) plates.push({ x: r.pos_x, y: r.pos_y, z: 0.008, w: r.width, d: r.depth, color: "#888780", opacity: 0.9 });
    for (const [a, b, c, d] of stairHoleRails(src)) railLine(a, b, c, d, 0, out, pick);
    const lr = fp[fp.length - 1];
    labels.push({ own: "stair-hole", text: `ช่องบันได${ctx.downName ? ` · ลง ${ctx.downName}` : ""}`, x: lr.pos_x + lr.width / 2, y: lr.pos_y + lr.depth / 2, z: 1.3, size: 0.45, color: "#5F5E5A" });
  }
}

/** วาดโครงอาคารแล้วตัดหมวดที่ซ่อน — ชิ้นของประตู/หน้าต่างมี pick เป็นของตัวเอง ที่เหลือทั้งหมด = ผนัง/เสา/บันได */
function structureLayers(parts: WhFloorPart[], o: Opts, out: StageBox[], plates: StagePlate[], labels: StageLabel[], draw: () => void) {
  const from = [out.length, plates.length, labels.length];
  draw();
  const noWall = !!o.hideLayers?.includes("wall"), noDoor = !!o.hideLayers?.includes("door");
  if (!noWall && !noDoor) return;
  const doors = new Set(parts.filter((p) => isOpening(p.kind)).map((p) => p.id));
  const keep = (id: string | undefined) => (id && doors.has(id) ? !noDoor : !noWall);
  const cut = <X,>(list: X[], at: number, id: (x: X) => string | undefined) => { const rest = list.splice(at).filter((x) => keep(id(x))); list.push(...rest); };
  const ofPick = (x: { pick?: string }) => (x.pick?.startsWith("p:") ? x.pick.slice(2) : undefined);
  cut(out, from[0], ofPick); cut(plates, from[1], ofPick); cut(labels, from[2], (l) => l.own);
}

/** หมวดที่ล็อก (โหมดจัดผัง): กดไม่โดน ลาก/ยืด/หมุนไม่ได้ — คลิกทะลุไปของข้างหลัง */
function lockModel(tree: WhLayoutTree, m: StageModel, lock: Wh3dLayer[] | undefined): StageModel {
  if (!m.editable || !lock?.length) return m;
  const L = new Set(lock), of = layerIndex(tree);
  const isL = (ref?: string) => { const k = layerOfRef(ref, of); return !!k && L.has(k); };
  const strip = <X extends { pick?: string; dragId?: string }>(list: X[]) => list.map((x) => (isL(x.pick) || isL(x.dragId) ? { ...x, pick: isL(x.pick) ? undefined : x.pick, dragId: isL(x.dragId) ? undefined : x.dragId } : x));
  return { ...m, boxes: strip(m.boxes), plates: strip(m.plates), labels: strip(m.labels), prisms: m.prisms && strip(m.prisms), rolls: m.rolls && strip(m.rolls), actors: m.actors && strip(m.actors),
    meshes: m.meshes?.map((x) => (isL(x.dragId) ? { ...x, dragId: undefined } : x)), draggables: m.draggables.filter((d) => !isL(d.id)), handles: m.handles && isL(m.handles.id) ? null : m.handles };
}

/** จุดจับของโครงอาคารที่เลือก: ผนัง/ช่องเปิด ยืดได้แค่ตามแนวยาว · เสา 4 ด้าน ไม่หมุน · บันได 4 ด้าน หมุนได้ */
function partHandles(p: WhFloorPart): StageHandles {
  const horiz = p.width >= p.depth;
  const lengthOnly = p.kind === "wall" || isOpening(p.kind);
  return {
    id: p.id, x: p.pos_x, y: p.pos_y, w: p.width, d: p.depth, z: 0, h: p.kind === "column" ? COL_H : openingH(p),
    edges: lengthOnly ? (horiz ? ["e", "w"] : ["n", "s"]) : ["n", "s", "e", "w"],
    rotate: p.kind === "wall" || p.kind === "stairs", min: p.kind === "column" ? 0.2 : 0.5,
    ...(isOpening(p.kind) && p.kind !== "gap" ? { vert: { cx: p.pos_x + p.width / 2, cy: p.pos_y + p.depth / 2, ...openingVert(p), canSill: p.kind === "window", minH: p.kind === "window" ? 0.2 : 1.5, maxTop: OPENING_MAX_TOP } } : {}),
  };
}

/** ผังชั้นเดียว: ชั้นวางทุกระดับ × ช่อง + โซนพื้น + โครงอาคาร (+ เตือนทางเดินแคบ ในโหมดจัดผัง) */
export function floorModel(tree0: WhLayoutTree, floorId: string, o0: Opts): StageModel {
  // ซ่อนกล่อง = กล่องทุกใบ + ก้อนของในช่อง (กองกล่องถูกตัดใน layerTree)
  const o: Opts = o0.hideLayers?.includes("box") ? { ...o0, boxes: [], binItems: [] } : o0;
  ROLLS = [];
  const f = tree0.floors.find((x) => x.id === floorId);
  setStorey(f);
  WALL_H = o.fullWalls ? WALL_FULL : o.tinyWalls ? WALL_TINY : WALL_LOW;
  const b = f ? tree0.buildings.find((x) => x.id === f.building_id) : undefined;
  const area = { w: b?.width ?? 12, d: b?.depth ?? 8, h: 0 };
  // ที่พักชั้นวาง (2026-12-04): ชิ้น parked เก็บตำแหน่งนับจากมุมที่พัก → เลื่อนไปวาดในกรอบที่พักข้างตึก
  const parkedHere = [...tree0.racks, ...(tree0.items ?? [])].filter((x) => x.floor_id === floorId && x.parked);
  const pk: ParkArea | null = o.park || parkedHere.length ? parkArea(area.w, area.d, parkedHere) : null;
  let tree: WhLayoutTree = pk && parkedHere.length ? { ...tree0, racks: tree0.racks.map((r) => (r.floor_id === floorId ? toStage(r, pk) : r)), items: (tree0.items ?? []).map((x) => (x.floor_id === floorId ? toStage(x, pk) : x)) } : tree0;
  const full = tree;   // ผังครบทุกหมวด (หาว่า id อยู่หมวดไหน)
  tree = layerTree(tree, o.hideLayers);
  const zm = zoneById(o);
  const plates: StagePlate[] = solidFloorRects(area.w, area.d, voidHoles(tree0.zones, floorId)).map((r) => ({ ...r, z: 0, color: "#FFFFFF", grid: true }));   // เว้นโถงโล่ง
  const boxes: StageBox[] = [], labels: StageLabel[] = [], draggables: StageDraggable[] = [];
  let handles: StageHandles | null = null;
  selBoxRect = null;
  const single = !o.multi || o.multi.length <= 1;
  const parts = partsOnFloor(tree, floorId);   // + เสาต่อชั้นจากชั้นอื่น
  const upF = floorNeighbor(tree0, floorId, 1), downF = floorNeighbor(tree0, floorId, -1);
  const noDoor = !!o.hideLayers?.includes("door"), noWall = !!o.hideLayers?.includes("wall");
  structureLayers(parts, o, boxes, plates, labels, () => drawStructure(parts, o, area.w, area.d, boxes, plates, labels, { upName: upF?.name, downName: downF?.name, downId: downF?.id, holes: stairsBelow(tree0, floorId), wallPaint: tree.floors.find((f) => f.id === floorId)?.wall_paint }));
  area.h = WALL_H;
  for (const p of parts) {
    if (isOpening(p.kind) ? noDoor : noWall) continue;
    if (o.editable) draggables.push({ id: p.id, x: p.pos_x, y: p.pos_y, w: p.width, d: p.depth, z: 0 });
    // ประตูห้องใต้บันได: ลากเลื่อนตามผนังได้ (2026-12-11 ข้อ 6) — จุดตั้ง = มุมที่จับลาก (ขอบประตู − 5 ซม.)
    const rd = o.editable && p.kind === "stairs" ? stairRoomDoor(p) : null;
    if (rd) draggables.push({ id: `sdoor:${p.id}`, x: rd.door.pos_x - 0.05, y: rd.door.pos_y - 0.05, w: rd.door.width + 0.1, d: rd.door.depth + 0.1, z: 0 });
    if (o.editable && single && !o.noHandles && o.selected?.kind === "part" && o.selected.id === p.id) handles = partHandles(p);
  }
  // โซนสี (ปูพื้น): ชื่อโซนบนชิ้นใหญ่สุดของแต่ละโซน · ซ่อนได้จากคำอธิบายสี · ลากย้ายได้เมื่อเลือกอยู่ (ไม่งั้นลากพื้นห้อง = ตีกรอบเลือกเหมือนเดิม)
  const floorZones = tree.zones.filter((x) => x.floor_id === floorId);
  const legend = paintLegend(floorZones, o.stockZones, o.zoneColors);
  const hidden = new Set(legend.filter((r) => o.hidePaint?.includes(r.key)).flatMap((r) => r.ids));
  for (const r of legend) {
    if (hidden.has(r.ids[0])) continue;
    const big = floorZones.filter((z) => r.ids.includes(z.id)).sort((a, b) => b.width * b.depth - a.width * a.depth)[0];
    if (big) labels.push({ own: big.id, text: r.label, x: big.pos_x + big.width / 2, y: big.pos_y + big.depth / 2, z: 0.15, size: 0.55, color: shade(r.color, -0.45), bg: "none" });
  }
  floorZones.forEach((zn, i) => {
    if (zn.kind !== "paint" || hidden.has(zn.id)) return;
    const sel = isPicked(o, "zone", zn.id);
    plates.push({ x: zn.pos_x, y: zn.pos_y, z: 0.006 + Math.min(i, 40) * 0.0002, w: zn.width, d: zn.depth, color: paintZoneColor(zn, o.stockZones, o.zoneColors), opacity: 0.45, outline: sel ? "sel" : o.hits?.includes(zn.id) ? "hit" : null,
      pick: o.editable ? `z:${zn.id}` : undefined, dragId: o.editable && sel ? zn.id : undefined });
    if (o.editable && sel) draggables.push({ id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0 });
    if (o.editable && single && !o.noHandles && o.selected?.kind === "zone" && o.selected.id === zn.id)
      handles = { id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0, h: 0.05, edges: ["n", "s", "e", "w"], rotate: true, min: 0.5 };
  });
  for (const zn of floorZones) {
    if (zn.kind === "paint") continue;
    const sel = isPicked(o, "zone", zn.id);
    if (zn.kind === "void") {
      voidModel(zn, boxes, plates, { pick: o.editable ? `z:${zn.id}` : undefined, dragId: o.editable ? zn.id : undefined, outline: sel ? "sel" : o.hits?.includes(zn.id) ? "hit" : null });
      labels.push({ own: zn.id, text: zn.label === ZONE_KIND_LABEL.void ? tr(ZONE_KIND_LABEL.void, ZONE_KIND_EN.void) : zn.label, x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 0.2, size: 0.55, color: "#0C447C", bg: "none" });
    } else plates.push({ x: zn.pos_x, y: zn.pos_y, z: 0.015, w: zn.width, d: zn.depth, color: ZONE_COLOR[zn.kind] ?? ZONE_COLOR.other, opacity: zn.kind === "aisle" ? 0.6 : 0.4, outline: sel ? "sel" : o.hits?.includes(zn.id) ? "hit" : null,
      pick: o.editable ? `z:${zn.id}` : undefined, dragId: o.editable ? zn.id : undefined });
    if (zn.kind === "pack" || zn.kind === "lift" || zn.kind === "door" || zn.kind === "aisle" || zn.kind === "nogo") zoneModel(zn, o, area.w, area.d, boxes, plates, labels);
    if (zn.kind === "other" || zn.kind === "pack" || zn.kind === "aisle") labels.push({ own: zn.id, text: zn.label, x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: zn.kind === "pack" ? PACK_TABLE_H + 0.35 : 0.2, size: 0.5, color: "#5F5E5A", bg: zn.kind === "pack" ? undefined : "none" });
    if (o.editable) draggables.push({ id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0 });
    if (o.editable && single && !o.noHandles && o.selected?.kind === "zone" && o.selected.id === zn.id)
      handles = { id: zn.id, x: zn.pos_x, y: zn.pos_y, w: zn.width, d: zn.depth, z: 0, h: 0.05, edges: ["n", "s", "e", "w"], rotate: true, min: 0.5 };
  }
  // วัตถุ (รอบ 2.5)
  const meshes: StageMesh[] = [], actors: StageActor[] = [];
  for (const it of (tree.items ?? []).filter((x) => x.floor_id === floorId)) {
    drawItem(it, o, boxes, labels, meshes, area, actors);
    if (it.kind === "box_stack") area.h = Math.max(area.h, stackBoxes(it, o, boxes, labels, draggables));
    area.h = Math.max(area.h, it.elev + it.height);
    if (o.editable || isWheeled(it)) draggables.push({ id: it.id, x: it.pos_x, y: it.pos_y, w: it.width, d: it.depth, z: it.elev, ...wheelDrag(it, o) });
    if (o.editable && single && !o.noHandles && !it.parked && o.selected?.kind === "item" && o.selected.id === it.id)
      handles = { id: it.id, x: it.pos_x, y: it.pos_y, w: it.width, d: it.depth, z: it.elev, h: it.height, edges: ["n", "s", "e", "w"], rotate: true, min: 0.1 };
  }
  const racks = tree.racks.filter((x) => x.floor_id === floorId);
  for (const it of tree.items ?? []) if (o.freeSeats?.includes(it.id)) { const z = lampElev(it); boxes.push({ x: it.pos_x, y: it.pos_y, z, w: it.width, d: it.depth, h: it.height, color: "#000000", opacity: 0, pick: `i:${it.id}` }); }
  if (o.people?.size) staffLayer(tree, tree0, floorId, o, boxes, labels, actors, { w: b?.width ?? 12, d: b?.depth ?? 8 });
  const dotsAt = o.personDots ? (tree.items ?? []).find((x) => x.id === o.personDots!.item) : undefined;
  for (const s of dotsAt ? o.personDots!.spots : []) {
    const p = spotPoint(dotsAt!, s), z = lampElev(dotsAt!), pick = `hs:${dotsAt!.id}:${s.key}`;
    ROLLS.push({ x: p.x, y: p.y, z: z + 0.03, r: 0.15, len: 0.05, axis: "z", color: "#EA580C", over: true });
    boxes.push({ x: p.x - 0.23, y: p.y - 0.23, z, w: 0.46, d: 0.46, h: 0.08, color: "#000000", opacity: 0, pick });
  }
  // ชั้นซ้อน (lib/warehouse-stack): วาดชั้นบนลอยเหนือหลังคาชั้นล่าง · ลากชั้นล่าง = ชั้นบนตามไปด้วย (carry)
  const rackBy = new Map(racks.map((r) => [r.id, r]));
  const stackBase = (r: WhRack) => { const b = r.stack_on ? rackBy.get(r.stack_on) : undefined; return b && !b.stack_on && !b.parked && !isWheeled(b) && !r.parked ? b : undefined; };
  const topOf = new Map<string, string>();
  for (const r of racks) { const b = stackBase(r); if (b) topOf.set(b.id, r.id); }
  for (const r of racks) {
    const z = r.warehouse_id ? zm.get(r.warehouse_id) : null;
    const sb = stackBase(r), lift = sb ? rackHeight(sb) : 0;
    const b0 = boxes.length, l0 = labels.length, d0 = draggables.length, r0 = ROLLS.length;
    openShelf(r, rackColor(r, z, o.zoneColors), o, boxes, draggables, labels);
    if (lift) {
      for (let i = b0; i < boxes.length; i++) boxes[i] = { ...boxes[i], z: boxes[i].z + lift };
      for (let i = l0; i < labels.length; i++) labels[i] = { ...labels[i], z: labels[i].z + lift };
      for (let i = d0; i < draggables.length; i++) draggables[i] = { ...draggables[i], z: draggables[i].z + lift };
      for (let i = r0; i < ROLLS.length; i++) ROLLS[i] = { ...ROLLS[i], z: ROLLS[i].z + lift };
    }
    const H = rackHeight(r) + lift;
    area.h = Math.max(area.h, H);
    labels.push({ own: r.id, text: z ? `${r.code} · ${z.code.replace(/^WH-/, "")}` : r.code, x: r.pos_x + r.width / 2, y: r.pos_y + r.depth / 2, z: H + 0.45, size: 0.55 });
    const top = topOf.get(r.id);
    if (o.editable || isWheeled(r)) draggables.push({ id: r.id, x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth, z: lift, ...wheelDrag(r, o), ...(top ? { carry: [top] } : {}) });
    if (sb) continue;   // ชั้นซ้อน: ไม่มีจุดจับยืด/หมุนในภาพ (ขนาด/ชิดด้าน แก้ในการ์ด · หมุนตามชั้นล่าง)
    if (o.editable && single && !o.noHandles && !r.parked && o.selected?.kind === "rack" && o.selected.id === r.id)
      handles = { id: r.id, x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth, z: 0, h: H, edges: ["n", "s", "e", "w"], rotate: true, min: 0.5,
        // จุดจับบนสุด: ลากขึ้นลงปรับความสูงรวม (เจ้าของเลือกข้อเสนอ 1 · 2026-12-07) — ใช้ตัวลากเดียวกับหน้าต่าง/ประตู
        vert: { cx: r.pos_x + r.width / 2, cy: r.pos_y + r.depth / 2, sill: 0, top: H, canSill: false, minH: rackTotalLimit(r.levels)[0], maxTop: rackTotalLimit(r.levels)[1] } };
  }
  // กล่องที่เลือก: จุดจับขอบ = กว้าง/ลึก · จุดจับบน = สูง (กลไกเดียวกับชั้นวาง) · ที่วางเดิม
  const sb = selBoxRect as { id: string; x: number; y: number; z: number; w: number; d: number; h: number } | null;
  if (!handles && sb && o.editable && single && !o.noHandles)
    handles = { id: `box:${sb.id}`, x: sb.x, y: sb.y, w: sb.w, d: sb.d, z: sb.z, h: sb.h, edges: ["e", "s"], rotate: false, min: 0.05,
      vert: { cx: sb.x + sb.w / 2, cy: sb.y + sb.d / 2, sill: sb.z, top: sb.z + sb.h, canSill: false, minH: 0.05, maxTop: sb.z + 3 } };
  // พรีวิวเวอร์ชัน: ตัวที่จะเปลี่ยน/ได้คืน = กรอบส้ม · ตัวที่จะหายไป = แผ่นแดงจาง
  for (const r of racks) if (o.hits?.includes(r.id)) boxes.push({ x: r.pos_x - 0.06, y: r.pos_y - 0.06, z: 0.01 + (stackBase(r) ? rackHeight(stackBase(r)!) : 0), w: r.width + 0.12, d: r.depth + 0.12, h: rackHeight(r) + 0.06, color: "#000000", opacity: 0, outline: "hit" });
  // ติดล้อ: อยู่นอกจุดจอด = แผ่นจาง ๆ + ป้ายที่จุดจอด (ข้อเสนอ 5)
  for (const p of [...racks, ...(tree.items ?? []).filter((x) => x.floor_id === floorId)] as (WhRack | WhFloorItem)[]) {
    const h = p.wheels?.home;
    if (!h || p.parked || atHome(p)) continue;
    const hb = wheelBox({ pos_x: h.x, pos_y: h.y, width: h.w, depth: h.d, wheels: { ang: h.ang } });
    plates.push({ x: hb.pos_x, y: hb.pos_y, z: 0.022, w: hb.width, d: hb.depth, color: "#64748B", opacity: 0.22 });
    labels.push({ own: p.id, text: `${o.homeLabel ?? "จุดจอด"} ${"code" in p ? p.code : p.label}`, x: hb.pos_x + hb.width / 2, y: hb.pos_y + hb.depth / 2, z: 0.25, size: 0.38, color: "#475569" });
  }
  for (const g of o.ghosts ?? []) plates.push({ x: g.pos_x, y: g.pos_y, z: 0.03, w: g.width, d: g.depth, color: WARN, opacity: 0.35, outline: "hit" });
  if (o.editable) {
    for (const w of aisleWarnings(racks.filter((r) => !r.parked), o.minAisle ?? 1)) {
      plates.push({ x: w.x, y: w.y, z: 0.025, w: w.w, d: w.d, color: WARN, opacity: 0.5 });
      labels.push({ text: `ทางเดิน ${w.gap} ม.`, x: w.x + w.w / 2, y: w.y + w.d / 2, z: 0.3, size: 0.45, color: "#A32D2D" });
    }
  }
  if (pk) {
    drawPark(pk, parkedHere.length, boxes, plates, labels);
    area.w = pk.x + pk.w + 0.3; area.d = Math.max(area.d, pk.y + pk.d);
  }
  // ซ่อนชื่อชั้น/ป้าย (ปุ่ม "ชื่อชั้น" · 2026-12-11): ป้ายที่มี own = ชื่อของชิ้นนั้น → ซ่อน ยกเว้นชิ้นที่เลือก/ค้นเจอ · ป้ายเตือน/ตัวเลขในช่อง ไม่มี own = โชว์เสมอ
  if (o.hideLabels) {
    const keep = new Set([o.selected?.id, ...(o.multi ?? []), ...(o.hits ?? [])].filter(Boolean) as string[]);
    for (let i = labels.length - 1; i >= 0; i--) { const ow = labels[i].own; if (ow && !keep.has(ow)) labels.splice(i, 1); }
  }
  return lockModel(full, { viewKey: `floor:${floorId}:${b?.width ?? 12}x${b?.depth ?? 8}`, area, boxes, plates, labels, rolls: ROLLS, draggables, editable: o.editable, snap: o.snap ?? 0.5, handles, group: o.multi, boxSelect: o.editable, meshes, actors, spinStep: o.editable ? undefined : 15 }, o.lockLayers);
}

/** พนักงานประจำเครื่อง/โต๊ะ (2026-12-30): ตัวละครหันเข้าหางาน + ป้ายชื่อ · โต๊ะ = ยืน/นั่งด้านหน้า ถ้าด้านหน้าไม่ว่างย้ายไปด้านหลัง */
function staffLayer(tree: WhLayoutTree, tree0: WhLayoutTree, floorId: string, o: Opts, boxes: StageBox[], labels: StageLabel[], actors: StageActor[], area: { w: number; d: number }) {
  const on = <T extends { floor_id: string }>(l?: T[]) => (l ?? []).filter((x) => x.floor_id === floorId), at = seatMap(tree0.items ?? []), here = on(tree.items).filter((x) => !x.parked);
  const ok = spotChecker(on(tree0.items), on(tree0.racks), on(tree0.parts), area.w, area.d);   // ผังเต็ม (ไม่สนหมวดที่ซ่อน) → ซ่อนชั้นข้อมูลแล้วคนไม่ย้ายที่
  for (const it of here) {
    const who = whoOf(it).filter((id, i) => { const s = at.get(id); return s?.item.id === it.id && s.idx === i && o.people!.has(id); });
    if (!who.length) continue;
    const spots = whoSpots(it, ok);
    who.forEach((id, i) => {
      const pose = it.bin_cfg?.who_at?.[id], s = poseSpot(it, spots.get(id)!, pose), per = o.people!.get(id)!, back = per.own && s.clip === "sew" ? 0.5 : 0, p = spotPoint(it, { x: s.x + s.ox * back, y: s.y + s.oy * back }), z = lampElev(it), a = staffActor(per, s.clip), pick = `h:${id}`, dragId = o.editable || isWheeled(it) ? it.id : undefined;
      actors.push({ ...p, z, h: a.h, face: spotFace(it, s, pose), art: a.art, dragId, ...(a.art.kind === "rig" ? {} : { pick }) });
      boxes.push({ x: p.x - 0.2, y: p.y - 0.2, z, w: 0.4, d: 0.4, h: TAG_Z[per.own ? "own" : s.clip] - 0.3, color: "#000000", opacity: 0, pick, dragId });
      if (s.chair) boxes.push({ x: p.x - 0.2, y: p.y - 0.2, z: z + 0.42, w: 0.4, d: 0.4, h: 0.07, color: "#4B5563", edges: true, pick, dragId }, { x: p.x - 0.03, y: p.y - 0.03, z, w: 0.06, d: 0.06, h: 0.42, color: METAL, pick, dragId });
      const tag = o.personTag?.id === id ? o.personTag.text : o.personNames !== false ? per.label : null;
      if (tag) labels.push({ text: tag, x: p.x, y: p.y, z: z + TAG_Z[per.own ? "own" : s.clip] + (i % 2 ? 0.22 : 0), size: 0.34, color: "#3C3489" });
    });
  }
}

/** ที่พักชั้นวาง: พื้นจาง + ขอบเส้นประ + ป้าย (ลากชั้นวาง/ตู้/กองกล่องออกมาพัก แล้วลากกลับ) */
function drawPark(pk: ParkArea, n: number, boxes: StageBox[], plates: StagePlate[], labels: StageLabel[]) {
  plates.push({ x: pk.x, y: pk.y, z: 0.004, w: pk.w, d: pk.d, color: "#F1EFE8", opacity: 0.55 });
  const DASH = 0.45, GAP = 0.3, T = 0.06, C = "#888780";
  const run = (x0: number, y0: number, len: number, horiz: boolean) => {
    for (let t = 0; t < len - 0.05; t += DASH + GAP) {
      const l = Math.min(DASH, len - t);
      boxes.push(horiz ? { x: x0 + t, y: y0 - T / 2, z: 0, w: l, d: T, h: 0.02, color: C, edges: false } : { x: x0 - T / 2, y: y0 + t, z: 0, w: T, d: l, h: 0.02, color: C, edges: false });
    }
  };
  run(pk.x, pk.y, pk.w, true); run(pk.x, pk.y + pk.d, pk.w, true); run(pk.x, pk.y, pk.d, false); run(pk.x + pk.w, pk.y, pk.d, false);
  labels.push({ text: n ? `ที่พักชั้นวาง · ${n} ชิ้น` : "ที่พักชั้นวาง (ลากมาวางพักได้)", x: pk.x + pk.w / 2, y: pk.y + pk.d + 0.5, z: 0.2, size: 0.5, color: "#5F5E5A", bg: "none" });
}

// ══ รอบ 2.5: โซนเป็นโมเดล + วัตถุ ═══════════════════════════════════════════════
const DARK = "#2C2C2A", METAL = "#888780", WOOD = "#C9A27A", CARDBOARD_C = "#D9B27C";

/** โซนพื้นเป็นโมเดลตามชนิด: โต๊ะแพ็ก = โต๊ะ · ลิฟต์/บันได = บันไดขึ้น/ลง หรือ ลิฟต์ · ประตูรับ-ส่ง = กรอบประตูโหลดของ · ทางเดิน = สีต่าง + ลูกศร */
function zoneModel(zn: WhFloorZone, o: Opts, W: number, D: number, boxes: StageBox[], plates: StagePlate[], labels: StageLabel[]) {
  const pick = o.editable ? `z:${zn.id}` : undefined, dragId = o.editable ? zn.id : undefined;
  const b = (x: number, y: number, z: number, w: number, d: number, h: number, color: string, extra: Partial<StageBox> = {}) =>
    boxes.push({ x: zn.pos_x + x, y: zn.pos_y + y, z, w, d, h, color, edges: false, pick, dragId, ...extra });
  const along = zn.width >= zn.depth;
  if (zn.kind === "pack") {
    // โต๊ะแพ็ก: พื้นโต๊ะ + ขา 4 ข้าง + ชั้นล่าง
    const m = 0.04, h = PACK_TABLE_H;
    b(0, 0, h - 0.04, zn.width, zn.depth, 0.04, WOOD);
    for (const [lx, ly] of [[m, m], [zn.width - m - 0.05, m], [m, zn.depth - m - 0.05], [zn.width - m - 0.05, zn.depth - m - 0.05]]) b(lx, ly, 0, 0.05, 0.05, h - 0.04, METAL);
    b(m, m, 0.15, zn.width - m * 2, zn.depth - m * 2, 0.025, shade(WOOD, -0.15));
    return;
  }
  if (zn.kind === "lift") {
    const st = zn.style ?? "up";
    if (st === "elevator") {
      // ลิฟต์: กล่องปล่องลิฟต์ + ประตูด้านหน้า (ฝั่งใกล้กลางพื้นที่สุด)
      b(0.05, 0.05, 0, zn.width - 0.1, zn.depth - 0.1, 2.6, "#CECBF6", { opacity: 0.55 });
      const faceS = zn.pos_y + zn.depth / 2 < D / 2;
      b(zn.width * 0.25, faceS ? zn.depth - 0.08 : 0.03, 0, zn.width * 0.5, 0.05, 2.1, "#7F77DD");
      labels.push({ own: zn.id, text: "ลิฟต์", x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 2.9, size: 0.5, color: "#3C3489" });
      return;
    }
    // บันได: ขั้นไล่สูง (ขึ้น = สูงขึ้นไปทางปลาย · ลง = ต่ำลงไปทางปลาย) + ลูกศร
    const len = along ? zn.width : zn.depth, n = Math.max(3, Math.min(16, Math.round(len / 0.3))), step = len / n;
    for (let i = 0; i < n; i++) {
      const k = st === "down" ? n - i : i + 1;
      const h = (k / n) * 1.6;
      along ? b(i * step, 0, 0, step, zn.depth, h, shade(STAIR_C, i % 2 ? -0.06 : 0)) : b(0, i * step, 0, zn.width, step, h, shade(STAIR_C, i % 2 ? -0.06 : 0));
    }
    const arrow = st === "down" ? "↓ ลง" : "↑ ขึ้น";
    labels.push({ own: zn.id, text: `${zn.label || "บันได"} ${arrow}`, x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 2.1, size: 0.5, color: "#185FA5" });
    return;
  }
  if (zn.kind === "door") {
    // ประตูรับ-ส่งของ: กรอบประตูที่ขอบโซนฝั่งใกล้ผนังตึกที่สุด + ม้วนประตูด้านบน + พื้นแถบเตือน
    const dist = { n: zn.pos_y, s: D - (zn.pos_y + zn.depth), w: zn.pos_x, e: W - (zn.pos_x + zn.width) };
    const side = (Object.keys(dist) as (keyof typeof dist)[]).sort((p, q) => dist[p] - dist[q])[0];
    const horiz = side === "n" || side === "s";
    const L = horiz ? zn.width : zn.depth, post = 0.12, H = 2.6;
    const at = side === "n" ? 0 : side === "s" ? zn.depth - post : side === "w" ? 0 : zn.width - post;
    const C = "#185FA5";
    if (horiz) { b(0, at, 0, post, post, H, C); b(L - post, at, 0, post, post, H, C); b(0, at, H, L, post, 0.18, C); b(post, at, H - 0.35, L - post * 2, post * 0.8, 0.35, "#B5D4F4"); }
    else { b(at, 0, 0, post, post, H, C); b(at, L - post, 0, post, post, H, C); b(at, 0, H, post, L, 0.18, C); b(at, post, H - 0.35, post * 0.8, L - post * 2, 0.35, "#B5D4F4"); }
    labels.push({ own: zn.id, text: zn.label || "ประตูรับ-ส่งของ", x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 0.25, size: 0.5, color: "#0C447C", bg: "none" });
    return;
  }
  if (zn.kind === "nogo") {
    // โซนห้ามเข้า: แถบแดง-ขาวสลับ (ตามแนวยาว) + ป้าย
    const len = along ? zn.width : zn.depth, n = Math.max(2, Math.round(len / 0.3));
    for (let i = 0; i < n; i += 2) {
      const a = (len / n) * i, w = len / n;
      plates.push(along ? { x: zn.pos_x + a, y: zn.pos_y, z: 0.02, w, d: zn.depth, color: "#E24B4A", opacity: 0.55, pick, dragId } : { x: zn.pos_x, y: zn.pos_y + a, z: 0.02, w: zn.width, d: w, color: "#E24B4A", opacity: 0.55, pick, dragId });
    }
    labels.push({ text: `⛔ ${zn.label || "ห้ามเข้า"}`, x: zn.pos_x + zn.width / 2, y: zn.pos_y + zn.depth / 2, z: 0.3, size: 0.55, color: "#A32D2D" });
    return;
  }
  if (zn.kind === "aisle") {
    // ทางเดิน: เส้นขอบเหลือง 2 ข้าง + ลูกศรทุก ~2 ม. ตามแนวยาว
    const t = 0.06, Y = "#EF9F27";
    if (along) { plates.push({ x: zn.pos_x, y: zn.pos_y, z: 0.02, w: zn.width, d: t, color: Y, pick, dragId }, { x: zn.pos_x, y: zn.pos_y + zn.depth - t, z: 0.02, w: zn.width, d: t, color: Y, pick, dragId }); }
    else { plates.push({ x: zn.pos_x, y: zn.pos_y, z: 0.02, w: t, d: zn.depth, color: Y, pick, dragId }, { x: zn.pos_x + zn.width - t, y: zn.pos_y, z: 0.02, w: t, d: zn.depth, color: Y, pick, dragId }); }
    const st = zn.style ?? "both";
    const glyph = along ? (st === "fwd" ? "→" : st === "back" ? "←" : "↔") : (st === "fwd" ? "↓" : st === "back" ? "↑" : "↕");
    const len = along ? zn.width : zn.depth, n = Math.max(1, Math.floor(len / 2));
    for (let i = 0; i < n; i++) {
      const c = (len / n) * (i + 0.5);
      labels.push({ text: glyph, x: zn.pos_x + (along ? c : zn.width / 2), y: zn.pos_y + (along ? zn.depth / 2 : c), z: 0.08, size: 0.6, color: "#854F0B", bg: "none" });
    }
  }
}

/** วาดวัตถุ 1 ชิ้น — ออกแบบในกรอบของตัวเอง (หน้า = ฝั่ง +y) แล้วหมุนตาม rot */
/** ตู้ที่ไฮไลต์ทีละช่องด้วยแผ่นหน้าช่อง (กล่องอะไหล่/ราวตะขอ มีตัววาดช่องของตัวเอง) */
const CELL_KINDS = new Set<string>(["cabinet", "glass_cabinet", "bookcase", "locker", "pegboard", "mobile_shelf"]);
function drawItem(it: WhFloorItem, o: Opts, out: StageBox[], labels: StageLabel[], meshes?: StageMesh[], clip?: { w: number; d: number }, actors?: StageActor[]) {
  const sel = isPicked(o, "item", it.id), hit = o.hits?.includes(it.id);
  const pick = `i:${it.id}`, dragId = o.editable || isWheeled(it) ? it.id : undefined;
  const c = itemColor(it), H = it.height, z0 = lampElev(it);   // โคม = ความสูงติดตั้ง (ซ่อมค่าเสียให้ด้วย) · ชิ้นอื่น = elev เดิม
  const { w: W0, d: D0 } = itemBaseSize(it);
  const op = 1;
  const add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, { round, ...extra }: Partial<StageBox> & { round?: Round } = {}) => {
    let x = lx, y = ly, w = lw, d = ld;
    if (it.rot === 1) { x = D0 - (ly + ld); y = lx; w = ld; d = lw; }
    else if (it.rot === 2) { x = W0 - (lx + lw); y = D0 - (ly + ld); }
    else if (it.rot === 3) { x = ly; y = W0 - (lx + lw); w = ld; d = lw; }
    if (round) { ROLLS.push({ ...roundOf({ x: it.pos_x + x, y: it.pos_y + y, z: z0 + lz, w, d, h: lh }, round, it.rot % 2 === 1), color, pick, dragId }); return; }
    out.push({ x: it.pos_x + x, y: it.pos_y + y, z: z0 + lz, w: Math.max(w, 0.005), d: Math.max(d, 0.005), h: Math.max(lh, 0.005), color, opacity: op, edges: false, pick, dragId, ...extra });
  };
  const legs = (top: number, inset = 0.03, s = 0.05) => { for (const [lx, ly] of [[inset, inset], [W0 - inset - s, inset], [inset, D0 - inset - s], [W0 - inset - s, D0 - inset - s]]) add(lx, ly, 0, s, s, top, METAL); };
  // ของในช่องของตู้นี้ ("ระดับ:ช่อง" → จำนวนรายการ) — วาดก้อนเขียวในช่องที่มองเห็นได้
  const goodsAt = new Map<string, number>();
  for (const g of o.binItems ?? []) if (holderIdOf(g) === it.id) goodsAt.set(`${g.level}:${g.bin}`, (goodsAt.get(`${g.level}:${g.bin}`) ?? 0) + 1);
  /** โครงตู้เปิด: หลัง · ข้าง · หลังคา · ฐาน · แผ่นชั้นทุกระดับ · ก้อนของในระดับที่มองเห็น (show) */
  const openCase = (base: number, show: (lv: number) => boolean) => {
    const t = 0.02, lvH = (H - base - t) / it.levels, inner = shade(c, -0.07);
    add(0, 0, 0, W0, t, H, inner); add(0, 0, 0, t, D0, H, c, { edges: true }); add(W0 - t, 0, 0, t, D0, H, c, { edges: true });
    add(0, 0, H - t, W0, D0, t, c, { edges: true }); add(0, 0, 0, W0, D0, base, shade(c, -0.25));
    for (let j = 1; j < it.levels; j++) add(t, t, base + lvH * j, W0 - t * 2, D0 - t * 2, 0.018, shade(c, 0.08), { edges: true });
    const cw = (W0 - t * 2) / it.bins;
    for (let j = 0; j < it.levels; j++) if (show(j + 1)) for (let b = 0; b < it.bins; b++) {
      if (!goodsAt.get(`${j + 1}:${b + 1}`)) continue;
      add(t + cw * b + cw * 0.12, t + 0.03, base + lvH * j + 0.02, cw * 0.76, (D0 - t * 2) * 0.7, Math.max(0.04, lvH * 0.45), GOODS, { edges: true });
    }
    return { lvH, t };
  };
  switch (it.kind) {
    case "parts_bin": case "louver_panel": case "wall_louver": {
      // กล่องอะไหล่ / แผงแขวนกล่อง — กล่องทุกใบกดแยกเป็นช่องเก็บ (models-bins.ts)
      const codeAt = new Map<string, string>();
      for (const g of o.binItems ?? []) if (holderIdOf(g) === it.id && !codeAt.has(`${g.level}:${g.bin}`)) codeAt.set(`${g.level}:${g.bin}`, g.code || g.name || "•");
      const pt = (lx: number, ly: number) => it.rot === 1 ? { x: D0 - ly, y: lx } : it.rot === 2 ? { x: W0 - lx, y: D0 - ly } : it.rot === 3 ? { x: ly, y: W0 - lx } : { x: lx, y: ly };
      drawBinItem(it, W0, D0, H, {
        add,
        text: (lx, ly, lz, s, size) => { const q = pt(lx, ly); labels.push({ own: it.id, text: s, x: it.pos_x + q.x, y: it.pos_y + q.y, z: z0 + lz, size, color: "#1F2937", bg: "#F8FAFC" }); },
        goods: (l, b) => codeAt.get(`${l}:${b}`) ?? null,
        selBin: (l, b) => o.selected?.kind === "item" && o.selected.id === it.id && o.selected.level === l && o.selected.bin === b,
        hitBin: (l, b) => !!o.hits?.includes(`bin:${it.id}:${l}:${b}`),
        tint: (l, b) => countTintOf(o, it.id, l, b),
        showText: sel || binCells(it).length <= 8,
        pickOf: (l, b) => `i:${it.id}:${l}:${b}`,
      });
      break;
    }
    case "hook_rack": {
      // ราวตะขอหลายชั้น / ราวเข็มขัด — ตะขอทุกตัวกดแยกเป็นช่องเก็บ (models-hooks.ts)
      const codeAt = new Map<string, string>();
      for (const g of o.binItems ?? []) if (holderIdOf(g) === it.id && !codeAt.has(`${g.level}:${g.bin}`)) codeAt.set(`${g.level}:${g.bin}`, g.code || g.name || "•");
      drawHookRack(it, W0, D0, c, {
        add,
        goods: (l, b) => codeAt.get(`${l}:${b}`) ?? null,
        selBin: (l, b) => o.selected?.kind === "item" && o.selected.id === it.id && o.selected.level === l && o.selected.bin === b,
        hitBin: (l, b) => !!o.hits?.includes(`bin:${it.id}:${l}:${b}`),
        tint: (l, b) => countTintOf(o, it.id, l, b),
        pickOf: (l, b) => `i:${it.id}:${l}:${b}`,
      });
      break;
    }
    case "shop":
      drawShopShape(shopShape(it.ref), W0, D0, H, c, add);
      break;
    case "obj": case "obj_table": case "obj_desk": case "obj_wall": case "obj_ceil": {
      // คลังเฟอร์นิเจอร์ของคลัง: วาดตามรูปทรง · สีที่ตั้งเอง > สีในคลัง · จำนวนชั้น/ลิ้นชัก = levels
      const cat = it.ref ? WH_CAT_BY_KEY[it.ref] : undefined;
      const who = personLook(it.ref);
      if (who) {   // คน = โมเดลจริงขยับได้ · มุมที่ไม่มีคนให้วาด (ภาพรวมตึก) = ไม่วาด
        if (actors) { actors.push({ x: it.pos_x + it.width / 2, y: it.pos_y + it.depth / 2, z: z0, h: H, face: stationDir(it.rot, 1), art: rigArt(who), pick, dragId }); add(0, 0, 0, W0, D0, H, c, { opacity: 0 }); }
        break;
      }
      drawCatShape(cat?.shape ?? "box", W0, D0, H, it.color ?? cat?.color ?? c, Math.max(1, it.levels || cat?.lv?.[2] || 1), add);
      const seat = it.bin_cfg?.seat;
      if (seat && seat !== "none" && catSeatable(it.ref)) for (const x of seatSpots(cat?.shape, W0)) drawSeat(x, D0 + 0.32, 1, seatColor(seat), add, seat);
      // มุมมองกล้อง (ข้อเสนอ 6): พัดโปร่งบนพื้นด้านหน้ากล้อง · ช่วงที่ไม่มีสี = จุดบอด · ไม่บังผนัง (ประมาณ)
      const cone = it.ref ? CAM_CONE[it.ref] : undefined;
      if (cone && (o.camCones || sel)) {
        const st = 0.5, fz = -z0 + 0.02, nopick = { pick: undefined, dragId: undefined, opacity: 0.16 }, from = out.length;
        if (cone.half >= 180) for (let y = -cone.r; y < cone.r; y += st) { const yc = y + st / 2, wd = 2 * Math.sqrt(Math.max(0, cone.r * cone.r - yc * yc)); add(W0 / 2 - wd / 2, D0 / 2 + y, fz, wd, st, 0.01, CONE_C, nopick); }
        else { const tn = Math.tan((cone.half * Math.PI) / 180); for (let s = st; s <= cone.r + 1e-6; s += st) { const wd = 2 * tn * s; add(W0 / 2 - wd / 2, D0 + s - st, fz, wd, st, 0.01, CONE_C, nopick); } }
        // ตัดส่วนที่ล้นนอกตึก
        if (clip) {
          const kept = out.splice(from).flatMap((b) => { const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(clip.w, b.x + b.w), y1 = Math.min(clip.d, b.y + b.d); return x1 - x0 > 0.01 && y1 - y0 > 0.01 ? [{ ...b, x: x0, y: y0, w: x1 - x0, d: y1 - y0 }] : []; });
          out.push(...kept);
        }
      }
      break;
    }
    case "model": {
      const url = it.ref ? o.modelUrls?.[it.ref] : null;
      if (url && meshes) {
        meshes.push({ url, x: it.pos_x, y: it.pos_y, z: z0, w: it.width, d: it.depth, h: H, rot: it.rot, dragId, wind: !!(it.ref && o.windRefs?.[it.ref]) });
        add(0, 0, 0, W0, D0, H, c, { opacity: 0 });   // ตัวกดโดน (มองไม่เห็น)
      } else {
        add(0, 0, 0, W0, D0, H, c, { opacity: 0.35, edges: true });   // ตัวแทนระหว่างโหลด / ไม่มีสิทธิ์ดูไฟล์
      }
      break;
    }
    case "glass_cabinet": {
      // ตู้เหล็กบานกระจก: ช่องบน = บานกระจก (เห็นของข้างใน) · ช่องล่าง = บานทึบ · มือจับ + กุญแจ
      const g = glassLevelsOf(it), solid = it.levels - g;
      const { lvH, t } = openCase(0.06, (lv) => lv > solid);
      const seam = shade(c, -0.4), fy = D0 - 0.012;
      if (solid > 0) {
        add(t * 0.5, fy, 0.06, W0 - t, 0.012, lvH * solid - 0.01, c, { edges: true });
        add(W0 / 2 - 0.004, fy + 0.002, 0.06, 0.008, 0.012, lvH * solid - 0.01, seam);
        const hy = 0.06 + lvH * solid * 0.62;
        add(W0 / 2 - 0.05, D0 - 0.002, hy, 0.016, 0.02, Math.min(0.11, lvH * solid * 0.3), DARK); add(W0 / 2 + 0.034, D0 - 0.002, hy, 0.016, 0.02, Math.min(0.11, lvH * solid * 0.3), DARK);
        add(W0 / 2 - 0.008, D0 - 0.002, hy - 0.05, 0.016, 0.012, 0.016, METAL);
      }
      if (g > 0) {
        const gz = 0.06 + lvH * solid, gh = lvH * g - 0.01;
        add(t, fy + 0.003, gz, W0 - t * 2, 0.006, gh, "#85B7EB", { opacity: 0.28 });
        add(t * 0.5, fy, gz, 0.03, 0.012, gh, c); add(W0 - t * 0.5 - 0.03, fy, gz, 0.03, 0.012, gh, c);
        add(W0 / 2 - 0.02, fy, gz, 0.04, 0.012, gh, c); add(t * 0.5, fy, gz + gh - 0.03, W0 - t, 0.012, 0.03, c); add(t * 0.5, fy, gz, W0 - t, 0.012, 0.03, c);
        const hy = gz + Math.min(gh * 0.45, 0.5);
        add(W0 / 2 - 0.05, D0 - 0.002, hy, 0.016, 0.02, 0.11, DARK); add(W0 / 2 + 0.034, D0 - 0.002, hy, 0.016, 0.02, 0.11, DARK);
      }
      break;
    }
    case "bookcase": {
      // ชั้นหนังสือเปิดโล่ง: ทุกระดับมองเห็นของ
      openCase(0.07, () => true);
      break;
    }
    case "cabinet": {
      add(0, 0, 0, W0, D0 - 0.02, H, c, { edges: true });
      add(W0 / 2 - 0.006, D0 - 0.025, 0.08, 0.012, 0.02, H - 0.12, shade(c, -0.4));
      add(W0 / 2 - 0.06, D0 - 0.02, H * 0.5, 0.02, 0.03, 0.12, DARK); add(W0 / 2 + 0.04, D0 - 0.02, H * 0.5, 0.02, 0.03, 0.12, DARK);
      add(0, 0, 0, W0, D0 - 0.02, 0.06, shade(c, -0.3));
      break;
    }
    case "locker": {
      add(0, 0, 0, W0, D0 - 0.02, H, c, { edges: true });
      const cw = W0 / it.bins, rh = (H - 0.08) / it.levels, seam = shade(c, -0.45);
      for (let i = 1; i < it.bins; i++) add(cw * i - 0.005, D0 - 0.025, 0.08, 0.01, 0.02, H - 0.08, seam);
      for (let j = 1; j < it.levels; j++) add(0.01, D0 - 0.025, 0.08 + rh * j - 0.005, W0 - 0.02, 0.02, 0.01, seam);
      for (let i = 0; i < it.bins; i++) for (let j = 0; j < it.levels; j++) add(cw * i + cw * 0.75, D0 - 0.02, 0.08 + rh * j + rh * 0.45, 0.03, 0.025, 0.06, DARK);
      break;
    }
    case "pegboard": {
      // แผงตั้งพื้น: ขา 2 ข้าง + แผงกลางความลึก + ถาด/กล่องแขวนตามระดับ × ช่อง
      add(0, 0, 0, 0.06, D0, 0.05, METAL); add(W0 - 0.06, 0, 0, 0.06, D0, 0.05, METAL);
      add(0, D0 / 2 - 0.015, 0.05, 0.05, 0.03, H - 0.05, METAL); add(W0 - 0.05, D0 / 2 - 0.015, 0.05, 0.05, 0.03, H - 0.05, METAL);
      add(0.05, D0 / 2 - 0.01, 0.3, W0 - 0.1, 0.02, H - 0.35, c, { edges: true });
      const cw = (W0 - 0.1) / it.bins, rh = (H - 0.4) / it.levels, tones = ["#378ADD", "#D85A30", "#1D9E75", "#EF9F27"];
      for (let i = 0; i < it.bins; i++) for (let j = 0; j < it.levels; j++) add(0.05 + cw * i + cw * 0.15, D0 / 2 + 0.01, 0.35 + rh * j, cw * 0.7, 0.1, Math.min(0.12, rh * 0.5), tones[(i + j) % tones.length]);
      break;
    }
    case "pc_desk": {
      add(0, 0, H - 0.03, W0, D0, 0.03, c); legs(H - 0.03);
      add(W0 * 0.32, 0.06, H, W0 * 0.36, 0.03, 0.02, DARK);                // ฐานจอ
      add(W0 / 2 - 0.02, 0.07, H, 0.04, 0.03, 0.1, DARK);
      add(W0 * 0.3, 0.05, H + 0.1, W0 * 0.4, 0.03, 0.28, DARK);           // จอ
      add(W0 * 0.32, D0 * 0.55, H, W0 * 0.36, 0.13, 0.015, "#5F5E5A");     // แป้นพิมพ์
      break;
    }
    case "worktable": {
      add(0, 0, H - 0.04, W0, D0, 0.04, c); legs(H - 0.04);
      add(0.04, 0.04, 0.15, W0 - 0.08, D0 - 0.08, 0.025, shade(c, -0.15));
      break;
    }
    case "mobile_shelf": {
      // ชั้นเลื่อนบนราง: ราง 2 เส้นตามความลึก + ตู้หลายตัว เลื่อนเปิดได้ 1 ช่อง (แตะตู้ในโหมดดูของ = เปิดช่องตรงนั้น)
      add(0.12, 0, 0, 0.04, D0, 0.02, DARK); add(W0 - 0.16, 0, 0, 0.04, D0, 0.02, DARK);
      const n = mobileUnits(it), gap = Math.max(0, Math.min(n, o.mobileGap?.[it.id] ?? n));
      const lh = (H - 0.1) / it.levels;
      for (let i = 0; i < n; i++) {
        const y = i * MOBILE_UNIT_D + (i >= gap ? MOBILE_GAP : 0);
        const upick = o.editable ? pick : `i:${it.id}:u:${i}`;
        add(0, y + 0.02, 0.03, 0.03, MOBILE_UNIT_D - 0.04, H - 0.03, c, { pick: upick });
        add(W0 - 0.03, y + 0.02, 0.03, 0.03, MOBILE_UNIT_D - 0.04, H - 0.03, c, { pick: upick });
        for (let l = 0; l <= it.levels; l++) add(0.03, y + 0.04, 0.05 + lh * l, W0 - 0.06, MOBILE_UNIT_D - 0.08, 0.02, shade(c, 0.4), { pick: upick });
        add(0.03, y + MOBILE_UNIT_D / 2 - 0.005, 0.05, W0 - 0.06, 0.01, H - 0.1, shade(c, 0.55), { opacity: 0.22, pick: upick });
      }
      break;
    }
    case "pallet": {
      for (const lx of [0, W0 / 2 - 0.05, W0 - 0.1]) add(lx, 0, 0, 0.1, D0, H - 0.03, shade(c, -0.15));
      const nb = 5, bw = W0 / (nb * 2 - 1);
      for (let i = 0; i < nb; i++) add(i * bw * 2, 0, H - 0.03, bw, D0, 0.03, c);
      break;
    }
    case "box_stack": {
      if (boxesOfStack(o.boxes ?? [], it.id).length) {
        // กองกล่องจริง: ฐานบาง ๆ (จับลากทั้งกอง) — กล่องวาดใน stackBoxes()
        add(0, 0, 0, W0, D0, STACK_BASE, shade(WOOD, -0.25));
        break;
      }
      // กองว่าง (ยังไม่มีกล่อง / ย้ายกล่องออกหมด) = แท่นพาเลทเปล่า · เดิมวาดกล่องปลอมสูงเต็มกอง → ดูเหมือนมีกล่อง 3 ชั้น (เจ้าของงง 2026-12-03)
      for (const lx of [0, W0 / 2 - 0.05, W0 - 0.1]) add(lx, 0, 0, 0.1, D0, EMPTY_STACK_H - 0.03, shade(WOOD, -0.2));
      add(0, 0, EMPTY_STACK_H - 0.03, W0, D0, 0.03, WOOD);
      break;
    }
    case "cart": {
      for (const [lx, ly] of [[0.05, 0.05], [W0 - 0.13, 0.05], [0.05, D0 - 0.13], [W0 - 0.13, D0 - 0.13]]) add(lx, ly, 0, 0.08, 0.08, 0.12, DARK);
      add(0, 0, 0.12, W0, D0, 0.04, c);
      add(0.02, 0, 0.16, 0.03, 0.03, H - 0.16, METAL); add(W0 - 0.05, 0, 0.16, 0.03, 0.03, H - 0.16, METAL);
      add(0.02, 0, H - 0.03, W0 - 0.04, 0.03, 0.03, METAL);
      break;
    }
    case "trash_bin": {
      add(0.03, 0.03, 0, W0 - 0.06, D0 - 0.06, H - 0.06, c);
      add(0, 0, H - 0.06, W0, D0, 0.06, shade(c, -0.25));
      break;
    }
    case "scale": {
      add(0, 0, 0, W0, D0, H * 0.45, METAL); add(0.02, 0.02, H * 0.45, W0 - 0.04, D0 - 0.04, 0.015, c);
      add(W0 / 2 - 0.02, 0, H * 0.45, 0.04, 0.03, H * 1.5, DARK); add(W0 / 2 - 0.08, 0, H * 1.9, 0.16, 0.04, 0.1, "#5DCAA5");
      break;
    }
    case "label_printer": {
      add(0, 0, 0, W0, D0 * 0.85, H, c); add(W0 * 0.15, D0 * 0.85, H * 0.55, W0 * 0.7, D0 * 0.15, 0.01, "#FFFFFF");
      break;
    }
    case "chair": {
      for (const [lx, ly] of [[0.06, 0.06], [W0 - 0.1, 0.06], [0.06, D0 - 0.1], [W0 - 0.1, D0 - 0.1]]) add(lx, ly, 0, 0.04, 0.04, 0.42, METAL);
      add(0.04, 0.04, 0.42, W0 - 0.08, D0 - 0.08, 0.06, c);
      add(0.05, 0.03, 0.48, W0 - 0.1, 0.05, H - 0.48, c);
      break;
    }
    case "extinguisher": {
      add(0.02, 0.02, 0, W0 - 0.04, D0 - 0.04, H * 0.85, c);
      add(W0 / 2 - 0.03, D0 / 2 - 0.03, H * 0.85, 0.06, 0.06, H * 0.15, DARK);
      break;
    }
    case "hanger": {
      add(0, 0, 0, 0.05, D0, 0.04, METAL); add(W0 - 0.05, 0, 0, 0.05, D0, 0.04, METAL);
      add(0, D0 / 2 - 0.02, 0, 0.04, 0.04, H, METAL); add(W0 - 0.04, D0 / 2 - 0.02, 0, 0.04, 0.04, H, METAL);
      add(0, D0 / 2 - 0.015, H - 0.03, W0, 0.03, 0.03, METAL);
      const tones = ["#7F77DD", "#D85A30", "#378ADD", "#1D9E75", "#EF9F27"];
      const n = Math.max(2, Math.floor((W0 - 0.2) / 0.22));
      for (let i = 0; i < n; i++) add(0.12 + i * ((W0 - 0.24) / n), D0 / 2 - 0.15, H * 0.4, 0.04, 0.3, H * 0.52, tones[i % tones.length]);
      // ม้วนผ้าชั้นล่าง
      add(0.08, D0 / 2 - 0.1, 0.12, W0 - 0.16, 0.2, 0.2, shade(c, 0.5)); add(0.08, D0 / 2 - 0.1, 0.12, 0.04, 0.2, 0.2, METAL);
      break;
    }
  }
  // ไฮไลต์ทีละช่องของตู้/ชั้นหนังสือ/ล็อกเกอร์/แผงแขวน/ชั้นเลื่อน (ช่องที่เลือก · ช่องที่ค้นเจอ · สีรอบนับ) — เดิมไฮไลต์ได้แค่ชั้นวาง (เจ้าของขอ 2026-12-18 ข้อ 3)
  if (CELL_KINDS.has(it.kind) && it.levels > 0 && it.bins > 0) {
    const mob = it.kind === "mobile_shelf", n = mob ? mobileUnits(it) : 1, gap = mob ? Math.max(0, Math.min(n, o.mobileGap?.[it.id] ?? n)) : 0;
    const zb = mob ? 0.05 : 0.07, lh = (H - zb - 0.03) / it.levels;
    for (let u = 0; u < n; u++) for (let l = 1; l <= it.levels; l++) for (let b = 1; b <= it.bins; b++) {
      const bin = u * it.bins + b;
      const cs = o.selected?.kind === "item" && o.selected.id === it.id && o.selected.level === l && o.selected.bin === bin;
      const ch = !!o.hits?.includes(`bin:${it.id}:${l}:${bin}`);
      const tint = cs ? null : countTintOf(o, it.id, l, bin);
      if (!cs && !ch && !tint) continue;
      const cpick = `i:${it.id}:${l}:${bin}`;
      if (mob) {
        const cw = (W0 - 0.06) / it.bins, y = u * MOBILE_UNIT_D + (u >= gap ? MOBILE_GAP : 0);
        add(0.03 + cw * (b - 1) + 0.01, y + 0.05, zb + lh * (l - 1) + 0.025, cw - 0.02, MOBILE_UNIT_D - 0.1, lh - 0.04, cs ? "#378ADD" : tint?.color ?? "#378ADD", { opacity: cs ? 0.45 : tint?.opacity ?? 0.2, outline: cs ? "sel" : ch ? "hit" : null, pick: cpick });
      } else {
        const cw = (W0 - 0.04) / it.bins;
        add(0.02 + cw * (b - 1) + 0.01, D0 - 0.03, zb + lh * (l - 1) + 0.02, cw - 0.02, 0.05, lh - 0.04, cs ? "#378ADD" : tint?.color ?? "#378ADD", { opacity: cs ? 0.55 : Math.max(0.35, tint?.opacity ?? 0.3), outline: cs ? "sel" : ch ? "hit" : null, pick: cpick });
      }
    }
  }
  // ── ตัวกั้น / ของติดผนัง ──
  switch (it.kind) {
    case "railing": {
      // ราวเหล็ก: เสาทุก ~1 ม. + ราวบน + ราวกลาง (แนวยาวตามความกว้างเดิม)
      const n = Math.max(1, Math.round(W0 / 1)), t = Math.min(0.05, D0);
      for (let i = 0; i <= n; i++) add(Math.min(W0 - t, (W0 / n) * i - (i === n ? t : 0)), D0 / 2 - t / 2, 0, t, t, H, shade(c, -0.2));
      add(0, D0 / 2 - t / 2, H - t, W0, t, t, c); add(0, D0 / 2 - 0.015, H * 0.5, W0, 0.03, 0.03, c);
      break;
    }
    case "railing_glass": {
      // ราวกระจก: แผ่นกระจกใส + ราวจับบน + เสาหัวท้าย
      const t = Math.min(0.05, D0);
      add(0, D0 / 2 - 0.01, 0.05, W0, 0.02, H - 0.1, "#85B7EB", { opacity: 0.35, edges: true });
      add(0, D0 / 2 - t / 2, H - t, W0, t, t, c);
      for (const lx of [0, W0 - t]) add(lx, D0 / 2 - t / 2, 0, t, t, H, shade(c, -0.2));
      break;
    }
    case "railing_wood": {
      // ราวไม้: เสาทุก ~1 ม. + ไม้ระแนงแนวนอน 3 แผ่น
      const n = Math.max(1, Math.round(W0 / 1)), t = Math.min(0.07, D0);
      for (let i = 0; i <= n; i++) add(Math.min(W0 - t, (W0 / n) * i - (i === n ? t : 0)), D0 / 2 - t / 2, 0, t, t, H, shade(c, -0.15));
      for (const f of [0.25, 0.55, 0.92]) add(0, D0 / 2 - 0.02, H * f - 0.04, W0, 0.04, 0.08, c);
      break;
    }
    case "nogo_sign": {
      add(W0 / 2 - 0.15, D0 / 2 - 0.15, 0, 0.3, 0.3, 0.04, DARK);
      add(W0 / 2 - 0.02, D0 / 2 - 0.02, 0.04, 0.04, 0.04, H - 0.45, METAL);
      add(W0 * 0.1, D0 / 2 - 0.015, H - 0.45, W0 * 0.8, 0.03, 0.42, c);
      add(W0 * 0.2, D0 / 2 + 0.016, H - 0.27, W0 * 0.6, 0.01, 0.07, "#FFFFFF");
      break;
    }
    case "stanchion": {
      for (const lx of [0, W0 - 0.24]) { add(lx, D0 / 2 - 0.12, 0, 0.24, 0.24, 0.03, DARK); add(lx + 0.1, D0 / 2 - 0.02, 0.03, 0.04, 0.04, H - 0.03, METAL); }
      add(0.14, D0 / 2 - 0.01, H - 0.08, W0 - 0.28, 0.02, 0.05, c);
      break;
    }
    case "wall_pegboard": {
      add(0, 0, 0, W0, 0.03, H, c, { edges: true });
      const tones = ["#378ADD", "#D85A30", "#1D9E75", "#EF9F27"];
      for (let i = 0; i < 4; i++) add(W0 * (0.12 + i * 0.22), 0.03, H * 0.35, 0.03, 0.04, H * 0.4, tones[i]);
      add(W0 * 0.1, 0.03, H * 0.1, W0 * 0.8, 0.06, 0.08, shade(c, -0.25));
      break;
    }
    case "wall_shelf": {
      add(0, 0, H - 0.03, W0, D0, 0.03, c);
      for (const lx of [W0 * 0.12, W0 * 0.84]) add(lx, 0, 0, 0.03, D0 * 0.8, H - 0.03, METAL);
      add(W0 * 0.15, D0 * 0.15, H, W0 * 0.2, D0 * 0.6, 0.15, CARDBOARD_C); add(W0 * 0.5, D0 * 0.2, H, W0 * 0.15, D0 * 0.5, 0.1, "#85B7EB");
      break;
    }
    case "wall_cabinet": {
      add(0, 0, 0, W0, D0 - 0.02, H, c, { edges: true });
      add(W0 / 2 - 0.006, D0 - 0.025, 0.03, 0.012, 0.02, H - 0.06, shade(c, -0.4));
      add(W0 / 2 - 0.06, D0 - 0.02, 0.05, 0.02, 0.03, 0.1, DARK); add(W0 / 2 + 0.04, D0 - 0.02, 0.05, 0.02, 0.03, 0.1, DARK);
      break;
    }
    case "whiteboard": {
      add(0, 0, 0, W0, 0.03, H, "#B4B2A9");
      add(0.03, 0.03, 0.03, W0 - 0.06, 0.01, H - 0.06, c);
      add(W0 * 0.2, 0.03, 0, W0 * 0.6, 0.06, 0.02, "#B4B2A9");
      break;
    }
    case "wall_hanger": {
      for (const lx of [0.05, W0 - 0.08]) add(lx, 0, H - 0.05, 0.03, D0 * 0.75, 0.03, METAL);
      add(0, D0 * 0.7, H - 0.04, W0, 0.03, 0.03, METAL);
      const tones = ["#7F77DD", "#D85A30", "#378ADD", "#1D9E75"], n = Math.max(2, Math.floor(W0 / 0.25));
      for (let i = 0; i < n; i++) add(0.1 + i * ((W0 - 0.2) / n), D0 * 0.55, 0, 0.04, D0 * 0.35, H * 0.8, tones[i % tones.length]);
      break;
    }
    case "wall_extinguisher": {
      add(W0 / 2 - 0.06, 0, H * 0.55, 0.12, 0.03, 0.08, DARK);
      add(0.02, 0.03, 0, W0 - 0.04, D0 - 0.05, H * 0.85, c); add(W0 / 2 - 0.03, D0 / 2 - 0.03, H * 0.85, 0.06, 0.06, H * 0.15, DARK);
      break;
    }
    // โคมไฟเพดาน (ระบบแสง 2026-12-05): ตัวโคม + หน้าโคมด้านล่าง · โหมดแสงจริง: เปิด = เรืองแสง · ปิด = เทา
    case "lamp_tube": case "lamp_panel": case "lamp_highbay": case "lamp_strip": case "lamp_rail": case "lamp_pendant": case "lamp_downlight": case "lamp_spot":
    case "lamp_wall": case "lamp_under": case "lamp_task": case "lamp_emergency": case "lamp_exit": case "lamp_pole": case "lamp_flood": case "lamp_bollard": {
      const on = !!o.lit && !o.lit.off.includes(lampZone(it));
      const face = on ? kelvinHex(lampKelvin(it)) : o.lit ? "#8A877F" : "#FBFAF6";
      if (it.kind === "lamp_wall" || it.kind === "lamp_emergency" || it.kind === "lamp_flood") {
        // ติดผนัง (หลังชิดผนัง y = 0): ขาจับ + ตัวโคม + หน้าโคมหันออก/ลง
        add(W0 * 0.35, 0, H * 0.3, W0 * 0.3, D0 * 0.3, H * 0.4, DARK);
        add(0, D0 * 0.25, 0.02, W0, D0 * 0.75, H - 0.02, c, { edges: true });
        add(W0 * 0.08, D0 * 0.3, 0, W0 * 0.84, D0 * 0.65, 0.02, face, { glow: on });
        if (it.kind === "lamp_emergency") add(W0 * 0.42, D0 - 0.005, H * 0.4, W0 * 0.16, 0.01, H * 0.25, "#DC2626");
      } else if (it.kind === "lamp_exit") {
        // ป้ายทางออก: กล่องเขียว + แถบขาว (เรืองแสงเมื่อเปิด หรือไม่ได้อยู่โหมดแสง)
        add(0, 0, 0, W0, D0, H, on || !o.lit ? EXIT_C : shade(EXIT_C, -0.4), { edges: true, glow: on });
        add(W0 * 0.15, D0, H * 0.35, W0 * 0.7, 0.003, H * 0.3, "#FFFFFF");
      } else if (it.kind === "lamp_pole" || it.kind === "lamp_bollard") {
        // เสาไฟ: เสาลงถึงพื้น (ไม่กันพื้น เหมือนโคมอื่น) + หัวโคม
        add(W0 / 2 - 0.04, D0 / 2 - 0.04, -z0, 0.08, 0.08, z0, DARK);
        add(0, 0, 0.03, W0, D0, H - 0.03, c, { edges: true });
        add(W0 * 0.1, D0 * 0.1, 0, W0 * 0.8, D0 * 0.8, 0.03, face, { glow: on });
      } else if (it.kind === "lamp_pendant") {
        // โคมห้อย: สายห้อยจากเพดาน + ฝาครอบทรงกลม (ประมาณด้วยกล่อง 2 ชั้น)
        add(W0 / 2 - 0.01, D0 / 2 - 0.01, H * 0.45, 0.02, 0.02, H * 0.55, DARK);
        add(W0 * 0.15, D0 * 0.15, H * 0.2, W0 * 0.7, D0 * 0.7, H * 0.25, c, { edges: true });
        add(0, 0, 0.03, W0, D0, H * 0.17, c, { edges: true });
        add(W0 * 0.1, D0 * 0.1, 0, W0 * 0.8, D0 * 0.8, 0.03, face, { glow: on });
      } else if (it.kind === "lamp_spot") {
        // สปอตไลท์: ขาจับเพดาน + กระบอกไฟส่องลง
        add(W0 * 0.4, D0 * 0.4, H * 0.6, W0 * 0.2, D0 * 0.2, H * 0.4, DARK);
        add(0, 0, 0.02, W0, D0, H * 0.6, c, { edges: true });
        add(W0 * 0.2, D0 * 0.2, 0, W0 * 0.6, D0 * 0.6, 0.02, face, { glow: on });
      } else if (it.kind === "lamp_downlight") {
        add(0, 0, 0.012, W0, D0, H - 0.012, c, { edges: true });
        add(W0 * 0.15, D0 * 0.15, 0, W0 * 0.7, D0 * 0.7, 0.012, face, { glow: on });
      } else if (it.kind === "lamp_rail") {
        // ราวไฟแขวนเหนือโต๊ะเย็บ: ก้านแขวนจากเพดาน + ราวเหล็ก + โคมหลอดยาวใต้ราว
        for (const q of [0.2, 0.8]) add(W0 * q, D0 / 2 - 0.008, 0.2, 0.016, 0.016, H - 0.2, DARK);
        add(0, D0 * 0.33, 0.13, W0, D0 * 0.34, 0.08, c, { edges: true });
        add(W0 * 0.24, 0, 0.03, W0 * 0.52, D0, 0.07, "#F1EFE8", { edges: true });
        add(W0 * 0.25, D0 * 0.15, 0, W0 * 0.5, D0 * 0.7, 0.03, face, { glow: on });
      } else if (it.kind === "lamp_strip") {
        // LED ยาว/รางไฟ: รางบาง + แถบเรืองแสงตลอดเส้น
        add(0, 0, 0.01, W0, D0, H - 0.01, c, { edges: true });
        add(W0 * 0.01, D0 * 0.2, 0, W0 * 0.98, D0 * 0.6, 0.01, face, { glow: on });
      } else if (it.kind === "lamp_highbay") {
        add(W0 * 0.3, D0 * 0.3, H * 0.55, W0 * 0.4, D0 * 0.4, H * 0.45, METAL);
        add(0, 0, 0.02, W0, D0, H * 0.55, c, { edges: true });
        add(W0 * 0.08, D0 * 0.08, 0, W0 * 0.84, D0 * 0.84, 0.02, face, { glow: on });
      } else {
        add(0, 0, 0.012, W0, D0, H - 0.012, c, { edges: true });
        add(W0 * 0.03, D0 * 0.18, 0, W0 * 0.94, D0 * 0.64, 0.012, face, { glow: on });
      }
      if (o.lit && (sel || hit)) labels.push({ text: `${lampWatts(it)}W${lampZone(it) ? ` · ${lampZone(it)}` : ""}`, x: it.pos_x + it.width / 2, y: it.pos_y + it.depth / 2, z: z0 - 0.3, size: 0.4 });
      break;
    }
  }
  const k = 0.04;
  const stack = it.kind === "box_stack", stackEmpty = stack && !boxesOfStack(o.boxes ?? [], it.id).length;
  const HH = stackEmpty ? EMPTY_STACK_H : H;
  if (sel || hit) out.push({ x: it.pos_x - k, y: it.pos_y - k, z: z0, w: it.width + k * 2, d: it.depth + k * 2, h: HH + k + (it.kind === "pc_desk" ? 0.4 : it.kind === "scale" ? H : 0), color: "#000000", opacity: 0, outline: sel ? "sel" : "hit", dragId });
  // กองที่มีกล่อง: ป้าย "ชื่อ · N ชั้น" วาดใน stackBoxes() · กองว่าง: "ชื่อ · ว่าง"
  if (stackEmpty) labels.push({ own: it.id, text: `${it.label || "กอง"} · ว่าง`, x: it.pos_x + it.width / 2, y: it.pos_y + it.depth / 2, z: z0 + HH + 0.35, size: 0.45 });
  else if (it.label && !stack) labels.push({ own: it.id, text: it.label, x: it.pos_x + it.width / 2, y: it.pos_y + it.depth / 2, z: z0 + H + 0.35, size: 0.45 });
}

// ── กองกล่อง ────────────────────────────────────────────────────────────────────
const STACK_BASE = 0.05;
/** ความสูงแท่นพาเลทของกองว่าง (เมตร) */
const EMPTY_STACK_H = 0.15;
/** กล่อง 1 ใบ: สีตามสินค้า (ข้อเสนอ 6) · เลือก = กรอบน้ำเงิน · เจอจากค้นหา = กรอบส้ม */
/** กล่องที่เลือกอยู่ (ตำแหน่งในภาพ) — ใช้วางจุดจับปรับขนาด (ข้อเสนอ 4) */
let selBoxRect: { id: string; x: number; y: number; z: number; w: number; d: number; h: number } | null = null;
function boxMesh(b: WhBox, r: { x: number; y: number; z: number; w: number; d: number; h: number }, o: Opts): StageBox {
  const sel = o.selected?.kind === "box" && o.selected.id === b.id, hit = o.hits?.includes(b.id);
  if (sel) selBoxRect = { id: b.id, ...r };
  return { ...r, color: boxColor(b, o.boxTypes), edges: true, outline: sel ? "sel" : hit ? "hit" : null, pick: `x:${b.id}`, dragId: o.editable ? `box:${b.id}` : undefined };
}
/** วาดกล่องในกอง ซ้อนจากล่างขึ้นบน (กลางฐาน) · คืนความสูงรวม */
function stackBoxes(it: WhFloorItem, o: Opts, out: StageBox[], labels: StageLabel[], drags: StageDraggable[]): number {
  const list = boxesOfStack(o.boxes ?? [], it.id);
  if (!list.length) return 0;
  let z = STACK_BASE;
  for (const b of list) {
    const w = b.w_cm / 100, d = b.d_cm / 100, h = b.h_cm / 100;
    const rect = { x: it.pos_x + (it.width - w) / 2, y: it.pos_y + (it.depth - d) / 2, z, w, d, h };
    const join = isWheeled(it) && (!o.editable || wheelAng(it) > 0);
    out.push(join ? { ...boxMesh(b, rect, o), dragId: it.id } : boxMesh(b, rect, o));
    if (o.editable && !join) drags.push({ id: `box:${b.id}`, x: rect.x, y: rect.y, w, d, z });
    z += h;
  }
  labels.push({ own: it.id, text: `${it.label || "กอง"} · ${list.length} ชั้น`, x: it.pos_x + it.width / 2, y: it.pos_y + it.depth / 2, z: z + 0.35, size: 0.5 });
  return z;
}

/** ชิ้นติดล้อ: หน้าดูผังลากได้ (free) · มุมเอียง (ang) ให้ตัววาดหมุนกลุ่มรอบจุดกลาง */
function wheelDrag(p: WhRack | WhFloorItem, o: Opts): { free?: boolean; ang?: number } {
  if (!isWheeled(p) || p.parked) return {};
  const a = wheelAng(p);
  return { ...(!o.editable && o.wheelMove ? { free: true } : {}), ...(a ? { ang: a } : {}) };
}
