"use client";

/**
 * 🏭 คลัง 3D (/inventory/layout) — ผังคลังหลายสาขา / หลายตึก / หลายชั้น แบบ 3 มิติ
 *   ภาพรวมทุกตึก → แตะตึก = ทุกชั้นลอยซ้อนกัน → แตะชั้น = ผังชั้น (ชั้นวาง × ระดับ × ช่อง)
 *   โหมด "จัดผัง" (สิทธิ์ stock.layout_edit — แค่หัวหน้า): ลากย้าย · เพิ่ม/แก้/ลบ ตึก ชั้น ชั้นวาง โซนพื้น · คัดลอกผังชั้น · ถังขยะ · ย้อนกลับ (Ctrl+Z)
 *   บันทึกอัตโนมัติหลังแก้ ~0.5 วินาที (API /api/inventory/layout ส่งทั้งชุดของระดับนั้น → ย้อนกลับ = ส่งชุดเดิมซ้ำ)
 *   รอบ 1.5: จุดจับยืด/หด/หมุนบนโมเดล · หมุนรอบจุดกลาง · Shift+คลิก เลือกหลายตัว (จัดแนว/เว้นระยะ) · ทำสำเนา (Ctrl+D) · เพิ่มเป็นแถว
 *            คีย์ลัด R หมุน · ลูกศรขยับ · Delete ลบ · Esc ยกเลิกเลือก · ตัวเลขระยะตอนลาก · เตือนทางเดินแคบ · ตั้งระยะปัด · สีตามโซน + สีรายตัว
 *   กองกล่อง: กล่องจริงทีละใบ (ของในกล่อง = สินค้าจากระบบ · ขนาด · ซ้อนกี่ชั้น) บนกองหรือในช่องชั้นวาง · ลากย้ายกล่อง · ค้นของแล้วไฮไลต์ · ป้าย QR
 *   ตัวกั้น (ราว/เสากั้น/ป้าย/โซนห้ามเข้า · กั้นรอบบันได) + ของติดผนัง (เลื่อนตามผนัง · ตั้งความสูง)
 *   รอบ 2.5: โซนพื้นเป็นโมเดล · คลังวัตถุ 15 ชนิด (วาง/ลาก/ปรับขนาด/หมุน/สี/สำเนา/ลบ · ชั้นวางทับไม่ได้ · ของเล็กวางบนโต๊ะ · ตู้มีช่อง · ชั้นเลื่อนแตะเปิดช่อง)
 *   รอบ 2: โครงอาคาร (ผนัง/เสา/ประตู/หน้าต่าง/บันได · ชั้นวางทับไม่ได้) · เทมเพลตชั้นวาง · ประวัติผังชั้น (จดอัตโนมัติก่อน/หลังแก้ + จดเอง · เทียบก่อนย้อน) · พิมพ์ผัง
 * ตัวหน้า = page.tsx (เช็กสิทธิ์ stock.view แล้วเรียก WarehouseView)
 * ของในช่อง/ป้าย QR/ใบหยิบ/นับรายชั้น = รอบถัดไป · คู่มือ docs/warehouse-layout-3d.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type ReactElement } from "react";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { Warehouse3D, siteModel, buildingModel, floorModel, parsePick, type StageRect, type StageTool, type StageFloorToolEvent, type StageBoxPreview, type Wh3dStageApi } from "@/components/warehouse-3d";
import { useWh3dView, Wh3dUndoButtons, Wh3dViewBar } from "@/components/warehouse-3d/view-bar";
import { wh3dBaseTools, Wh3dToolbox } from "@/components/warehouse-3d/tools";
import { Wh3dLayerList } from "@/components/warehouse-3d/layer-list";
import { FLOOR_LAYERS, SITE_LAYERS, NO_LAYERS, layerCounts, layerDef, lockedChange, parseWh3dLayers, type Wh3dLayer, type Wh3dLayers } from "@/lib/wh3d-layers";
import { PaintBrushBar, PaintLegend, type PaintBrush } from "./paint-tools";
import { WallPaintBar, DEFAULT_WALL_BRUSH, type WallBrush } from "./wall-paint-bar";
import { applyPaint, faceSpec, isPerim, roomFaces, usedPaintColors, type PaintSpec, type WallFace } from "@/lib/warehouse-paint";
import { BoardFullscreenButton, type BoardToolGroup } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { voidProblem, VOID_HOLE,
  canPlace, findFreeSpot, findNearestFreeSpot, rotateRect, gapsAround, alignRects, rowBlock, snap as snapTo,
  nextBuildingCode, nextFloorName, nextRackCode, copyFloorLayout, ZONE_KIND_LABEL, SNAP_STEPS, FINE_STEP, flipDoorSwing, isSlidingDoor,
  structureBlockers, partFits, snapOpening, wallSegments, openingsOnWall, openingSeg, isOpening, openingLen, PART_DEFAULT, PART_KIND_LABEL,
  SYSTEM_RACK_TEMPLATES, templateFromRack, floorSnapshot, diffSnapshot,
  ITEM_DEF, rackTotalHeight, itemBlockers, itemFits, magnetSnap, itemElevation, nextItemCode, isStorageItem, rotatePieces, groupBBox, type WhFloorItem, type WhItemKind, type ItemOver, type GroupSpec,
  snapWallItem, stairRailings, nogoHits, itemBaseSize, SYSTEM_BOX_SIZES, BOX_CM, boxesOfStack, stackHeight, sameProduct, holderOf, holderIdOf, locatedQty, stockKey, type WhBox, type WhBoxSize, type WhBinItem, type WhFloorContentRow, type WhStockRow,
  type WhLayoutResponse, type WhLayoutTree, type WhBuilding, type WhFloor, type WhRack, type WhFloorZone, type WhSite, type WhTrashItem, type WhZoneKind, type AlignMode,
  type WhFloorPart, type WhPartKind, type WhRackTemplate, type WhFloorVersion,
  parkArea, parkedOfFloor, parkSpot, inPark, canParkItem, withFloorSnapshot, compareDraft, draftSummary, draftApplyCheck, toStage, goodsCount, draftHasChanges, type WhFloorSnapshot,
  lightScene, monthWithDay, outdoorSun, northVec, floorLux, darkBins, luxColor, lightZones, isLamp, lampWatts, holderBinCode, DEFAULT_LUX_MIN, shrinkBlock, levelHeightsForTotal, isLenUnit, type LenUnit, findBinByCode, floorBinIndex,
  lampZone, DECOR_DEF, type WhDecor, stockZoneColor,
  isWheeled, wheelTilt, wheelBox, turnWheeled, homeOf, homePatch, atHome,
  planWallErase, planWallRestore, clampIntoFloor, stairHoles, upperStairClash, pinStairAxis, stairRoomDoor, stairRoomDoorAt, partsOnFloor, floorNeighbor, PART_STYLES, styleDef, hasStyles, rectsOverlap, isRaisedWallItem, roomRectsAt, paintLegend, paintZoneColor, samePaintZone, PAINT_SWATCHES, WALL_T, type WallErasePlan,
} from "@/lib/warehouse-layout";
import { BOX_SIDES, boxDoor, cellBoxPoint, cellLine, planBox, type BoxSide, trimCorners } from "@/lib/warehouse-box";
import { LightingCard, SunCard, hhmm, monthName, type LightPrefs } from "./lighting-panel";
import type { StageQuality } from "@/components/warehouse-3d";
import { DraftBar, FloorMenu, ParkStrip } from "./draft-park";
import { ViewPanel, EditPanel, BoxSearch, holdKey, LenUnitCtx, type BoxPlace, type EditApi, type HoldSpec, type PlaceSpot, type Sel } from "./panels";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { useUserPref } from "@/lib/use-user-pref";
import { SideDock, type SideDockLayout, type SideDockPanel } from "@/components/side-dock";
import { useSlotting, SpeedCard } from "./speed-panel";
import { whDockAll, whDockDefs, whDockPresets, parseWhDock, WH_DOCK_DEFAULT, type WhDockId } from "./panel-dock";
import { useFileRefUrls } from "@/components/file-ref";
import { itemDisplayName, itemsToShopPlan, PART_STYLE_EN, ITEM_EN } from "@/lib/warehouse-library";
import { GlyphTile } from "./part-style-glyph";
/** สีไอคอนปุ่มวาดผนังตามแบบที่เลือก (ทึบ = สีปกติ) */
type RailPick = { kind: "railing" | "railing_glass" | "railing_wood" | "stanchion"; h: number; color: string | null };
const RAIL_DEFAULT: RailPick = { kind: "railing", h: 1, color: null };
/** ชนิดราวกั้นในป๊อปปุ่มวาดราวกั้น + รูปเล็ก */
type DrawShape = { wall: "line" | "box"; rail: "line" | "box"; door: BoxSide | "none"; /** เล็งเป็นช่อง หรือเกาะเส้นตาราง */ aim: "cell" | "line" };
const DRAW_SHAPE_DEFAULT: DrawShape = { wall: "line", rail: "line", door: "s", aim: "cell" };
const BOX_SIDE_NAME: Record<BoxSide, [string, string]> = { n: ["บน", "Top"], s: ["ล่าง", "Bottom"], w: ["ซ้าย", "Left"], e: ["ขวา", "Right"] };
const RAIL_KINDS: { kind: RailPick["kind"]; pic: (c: string) => ReactElement }[] = [
  { kind: "railing", pic: (c) => <g stroke={c} strokeWidth="2" fill="none"><path d="M3 6h34M3 13h34M5 6v14M20 6v14M35 6v14" /></g> },
  { kind: "railing_glass", pic: (c) => <g><rect x="4" y="7" width="32" height="12" fill={c} fillOpacity=".4" stroke={c} /><path d="M3 6h34" stroke="#444441" strokeWidth="2" /></g> },
  { kind: "railing_wood", pic: (c) => <g stroke={c} strokeWidth="2.5" fill="none"><path d="M3 7h34M3 12h34M3 17h34M6 5v15M34 5v15" /></g> },
  { kind: "stanchion", pic: (c) => <g><path d="M8 9 Q20 15 32 9" stroke={c} strokeWidth="2" fill="none" /><path d="M8 7v13M32 7v13" stroke="#444441" strokeWidth="2" /><path d="M5 20h6M29 20h6" stroke="#444441" strokeWidth="2" /></g> },
];
const WALL_TOOL_TINT: Record<string, string> = { glass: "378ADD", half_glass: "5B9BD5", smart: "534AB7", half: "878787", fence: "5E5E5E" };
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { itemPrice } from "@/lib/warehouse-prices";
import { tr } from "@/lib/lang";
import { followStacks, stackChild, stackBaseAt, stackClash, stackFits } from "@/lib/warehouse-stack";
import { setActiveBoxTypes, type WhBoxType } from "@/lib/warehouse-box-types";
import { HoverTip, type HoverBind } from "./box-extras";
import dynamic from "next/dynamic";
import type { WherePlace } from "@/lib/warehouse-where";
import { FloorContentsModal, type BinOps, type StockInfo } from "./rack-contents";
import { ConfirmDialog } from "@/components/modal";
import { BuildingBar, CopyBuildingDialog, FlipDialog } from "./building-tools";
import { BuildingCards } from "./building-cards";
import { HeldMachineBar } from "./machine-fields";
import { canSeat, dropCopiedWho, fillSeats, hasSpots, openSpots, personLabel, poseSpot, seatCap, seatMap, seatPerson, whoSpots, setWhoAt, spotChecker, unseat, whoOf, type SpotCheck, type PersonLook, type WhPeopleResponse, type WhPerson } from "@/lib/warehouse-people";
import { parsePeoplePrefs, PeopleHits, PeoplePanel, PERSON_DRAG, type PeoplePrefs, type PersonPlace } from "./people-panel";
import { r2ImageUrl } from "@/lib/r2-image";
import { MACHINES, isMachine, rowPieces, rowSize, seatBlocked, swapMachine } from "@/lib/warehouse-machines";
import { applyRoom, roomOverHole, roomsFor } from "@/lib/warehouse-rooms";
import { WH_CAT_BY_KEY, catSeatable, catStorable } from "@/lib/warehouse-catalog";
import { Choice } from "@/components/choice";
import { floorClashes, mirrorPieces, mirrorTree, type MirrorAxis } from "@/lib/warehouse-mirror";
import { buildingCopySpot, copyBuilding, type BuildingCopyMode } from "@/lib/warehouse-building-copy";
import { CountCard, useCountOverlay } from "./count-panel";
import { RackCountBar, RackCountModal, useRackCount } from "./rack-count-pop";
import { FloorCountButton, FloorCountModal, useFloorCount } from "./floor-count-pop";
import { useAuthOptional } from "@/components/auth";
import { rackTintOf } from "@/lib/rack-count-status";

const RACK_TINT_KEY = "erp.wh3d.rackCountTint";
import { WheelBar } from "./wheel-bar";
import { PersonBar } from "./person-bar";
import { NudgePad } from "./nudge-pad";

const SNAP_KEY = "wh3d.snap";
const MIN_AISLE = 1;   // ทางเดินแคบกว่านี้ (เมตร) = เตือน (รถเข็นผ่านไม่ได้)
type Gaps = { left: number; right: number; back: number; front: number };

type Level = "site" | "building" | "floor";
type Nav = { level: Level; siteId: string | null; buildingId: string | null; floorId: string | null };
type Target = { kind: "sites" } | { kind: "site" | "building" | "floor"; id: string };
type HistHook = { undo: () => void; redo: () => void };
const RANK = { sites: 0, site: 1, building: 2, floor: 3 } as const;
const tKey = (t: Target) => (t.kind === "sites" ? "sites" : `${t.kind}:${t.id}`);
const newId = () => crypto.randomUUID();
const EMPTY_BIN_ITEMS: WhBinItem[] = [];
const EMPTY_BOXES: WhBox[] = [];
const pickTree = (d: WhLayoutResponse): WhLayoutTree => ({ sites: d.sites, buildings: d.buildings, floors: d.floors, racks: d.racks, zones: d.zones, parts: d.parts ?? [], items: d.items ?? [] });
/** โหมดทดลองวางผัง: ระหว่างทดลอง ห้ามคำสั่งที่แตะของจริง (ใส่/ย้ายของในช่อง · กล่อง · สต็อก · คืนจากถังขยะ) */
let draftLock = false;
/** หมวด "กล่อง" ถูกล็อกในแผงชั้นข้อมูล (เฉพาะโหมดจัดผัง) → คำสั่งแก้/ย้าย/ลบกล่องไม่ผ่าน */
let boxLock = false;
const BOX_ACTS = new Set(["save_box", "move_box", "delete_box", "resize_boxes"]);
const lockMsg = (k: Wh3dLayer) => { const d = layerDef(k); return tr(`ล็อก "${d.th}" อยู่ — ปลดล็อกที่แผง "ชั้นข้อมูล" ก่อน`, `"${d.en}" is locked. Unlock it in the Layers panel first.`); };
const DRAFT_SAFE = new Set(["save_draft", "create_draft", "apply_draft", "save_version", "rename_version", "delete_version", "undelete_version", "save_template", "delete_template", "restore_template", "save_zone_colors", "save_box_types", "save_box_size", "delete_box_size"]);
/** ยิง POST ไป API ผังคลัง · พัง = throw ข้อความภาษาคน */
async function post(body: unknown): Promise<Record<string, unknown>> {
  const act = String((body as { action?: unknown })?.action ?? "");
  if (boxLock && BOX_ACTS.has(act)) throw new Error(lockMsg("box"));
  if (draftLock && !DRAFT_SAFE.has(act)) throw new Error("อยู่ในโหมดทดลอง — ใส่/ย้ายของและกล่องได้ในผังจริงเท่านั้น (กด \"ออก\" ที่แถบเหลืองก่อน)");
  const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error ?? "บันทึกไม่ได้");
  return json;
}
const fmtTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

function readNavFromUrl(): Partial<Nav> {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  return { siteId: q.get("site"), buildingId: q.get("b"), floorId: q.get("f") };
}

/** คำสั่งจากแท็บภาพรวมคลัง (หน้าเดียวกัน): กรองโซน / ไปช่อง · n เปลี่ยน = สั่งใหม่ */
export type WhViewRequest = { zone?: string | null; loc?: string; n: number };
// ของอยู่ไหน — โหลดตอนเปิดเท่านั้น
const WarehouseWherePanel = dynamic(() => import("@/components/warehouse-where").then((m) => m.WarehouseWherePanel), { ssr: false });
/** โหมด Workflow (เส้นทางงานผลิตบนผัง · 2026-12-24) — โหลดตอนกดเข้าโหมดเท่านั้น */
const FlowView = dynamic(() => import("./flow").then((m) => m.FlowView), { ssr: false, loading: () => <LoadingState /> });
const WarehouseWhereModal = dynamic(() => import("@/components/warehouse-where").then((m) => m.WarehouseWhereModal), { ssr: false });

const SITE_VIEW_KEY = "wh3d-site-view";
const SeatPersonPicker = dynamic(() => import("@/components/seat-map").then((m) => m.SeatPersonPicker), { ssr: false });
const MachinePicker = dynamic(() => import("./flow/machine-picker").then((m) => m.MachinePicker), { ssr: false });

export function WarehouseView({ embedded = false, shown = true, zoneTotals, request }: {
  /** อยู่ในหน้าแท็บ (หัวเรื่องอยู่ที่หน้าแม่) */
  embedded?: boolean;
  /** แท็บนี้กำลังโชว์อยู่ไหม (ซ่อนอยู่ = ไม่เต็มจอ ไม่ฟังปุ่ม F) */
  shown?: boolean;
  /** ยอดคงเหลือต่อโซนสต็อก (ชิ้น) — โชว์ในแถบโซน */
  zoneTotals?: Record<string, number>;
  request?: WhViewRequest | null;
} = {}) {
  // แก้ของที่ล็อกไม่ผ่าน (commit) → ไม่ให้ข้อความ "ทำแล้ว / ย้อนกลับ" ของคำสั่งเดียวกันโผล่ตาม (กดย้อนแล้วจะไปย้อนงานก่อนหน้า)
  const rawToast = useToast(), blocked = useRef(false);
  const toast = useMemo(() => ({ ...rawToast,
    undo: ((...a) => { if (!blocked.current) rawToast.undo(...a); }) as typeof rawToast.undo,
    success: ((...a) => { if (!blocked.current) rawToast.success(...a); }) as typeof rawToast.success }), [rawToast]);
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nav, setNav] = useState<Nav>({ level: "site", siteId: null, buildingId: null, floorId: null });
  const [mode, setMode] = useState<"view" | "edit" | "flow">("view");
  // ออกจากโหมด Workflow ทั้งที่ยังไม่บันทึก = ถามก่อน
  const flowGuard = useRef<(() => Promise<boolean>) | null>(null);
  const goMode = async (m: "view" | "edit" | "flow") => {
    if (m === mode || (mode === "flow" && flowGuard.current && !(await flowGuard.current()))) return false;
    setMode(m); clearSel(); if (m !== "edit") setPickMany(false);
    const q = new URLSearchParams(window.location.search); if (m === "flow") q.set("mode", "flow"); else q.delete("mode");
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
    return true;
  };
  useEffect(() => { if (new URLSearchParams(window.location.search).get("mode") === "flow") setMode("flow"); }, []);
  const [sel, setSel] = useState<Sel>(null);
  /** หน้าทุกตึก: ภาพ 3D หรือการ์ดตึก/ชั้น (จำไว้ในเครื่อง) */
  const [siteView, setSiteViewState] = useState<"3d" | "cards">("3d");
  useEffect(() => { try { if (window.localStorage.getItem(SITE_VIEW_KEY) === "cards") setSiteViewState("cards"); } catch { /* ไม่เป็นไร */ } }, []);
  const setSiteView = (v: "3d" | "cards") => { setSiteViewState(v); clearSel(); setPeek(null); try { window.localStorage.setItem(SITE_VIEW_KEY, v); } catch { /* ไม่เป็นไร */ } };
  const cardsOn = siteView === "cards" && nav.level === "site";
  // หน้าการ์ดไม่โชว์ว่าเลือกอะไรอยู่ → ไม่ให้มีตึกถูกเลือกค้าง (กด Delete แล้วหายโดยไม่รู้ตัว)
  useEffect(() => { if (cardsOn && sel) setSel(null); }, [cardsOn, sel]);
  /** ตึกที่กำลังจะก๊อป (หน้าต่างถามเปิดอยู่) */
  const [copyAsk, setCopyAsk] = useState<string | null>(null);
  const [flipAsk, setFlipAsk] = useState<{ b: string; f?: string; axis?: MirrorAxis } | null>(null);
  /** ผังบันทึกรอบล่าสุดผ่านไหม (จุดงาน Workflow พลิกตามก็ต่อเมื่อผังบันทึกแล้ว) · คิวพลิกจุดงานทีละครั้ง */
  const saveOk = useRef(true), flowFlip = useRef<Promise<unknown>>(Promise.resolve());
  // ลิงก์ ?loc= ที่หาช่องบนผังไม่เจอ (ช่องถูกลบ/ย้าย) → แจ้งในแผงนับสต๊อก
  const [locMissing, setLocMissing] = useState<string | null>(null);
  /** เลือกหลายตัว (ชั้นวาง/โซนพื้นในชั้นเดียวกัน) — ว่าง = เลือกตัวเดียวตาม sel */
  const [multi, setMulti] = useState<string[]>([]);
  /** ผนังเต็มความสูง (ด้านที่หันเข้ากล้องโปร่งเอง · เจ้าของเลือก 2026-12-04 แบบ A) */
  // ผนัง 4 แบบ (เจ้าของขอ 2026-12-18): เตี้ยสุด · เตี้ย · เต็ม(ด้านหน้าโปร่ง) · เต็มของจริง(ทึบทุกด้าน)
  const view3d = useWh3dView();   // ผนัง 4 ระดับ + ซ่อนชื่อ — ของกลาง จำต่อคน (components/warehouse-3d/view-bar)
  const { wallMode, hideLabels, toggleLabels } = view3d;
  const setWallMode = view3d.setWallMode;
  const fullWalls = wallMode === "full" || wallMode === "solid";
  const setFullWalls = (v: boolean | ((x: boolean) => boolean)) => { const m = wallMode; const on = typeof v === "function" ? v(m === "full" || m === "solid") : v; setWallMode(on ? (m === "solid" ? "solid" : "full") : (m === "tiny" ? "tiny" : "low")); };
  // ถังสี: สี/ชื่อ/โซนสต๊อกที่กำลังปู · โซนสีที่ซ่อน/ไฮไลต์ในคำอธิบายสี (key = "ชื่อ|สี")
  const [brush, setBrush] = useState<PaintBrush>({ label: "โซน A", color: PAINT_SWATCHES[0], warehouse_id: null });
  const [hidePaint, setHidePaint] = useState<string[]>([]);
  const [paintFocus, setPaintFocus] = useState<string | null>(null);
  /** หน้าสาขา (2026-12-09): กลางคืน (จำต่อคน) · เปิดดูข้างในชั้นไหน (แตะผนังชั้น · ข้อเสนอ 6) */
  const [siteNight, setSiteNight] = useUserPref<boolean>("warehouse3d_site_night", false, (v) => (typeof v === "boolean" ? v : null));
  const [peek, setPeek] = useState<string | null>(null);
  const [pickMany, setPickMany] = useState(false);   // มือถือไม่มี Shift → ปุ่ม "เลือกหลายตัว"
  /** ช่องตาราง = เส้นบนพื้น + ระยะปัด (จำต่อคน) · ยังไม่เคยเลือก = ค่าที่เครื่องนี้เคยจำไว้แบบเดิม */
  const [gridPref, changeSnap] = useUserPref<number>("wh3d_grid", 0, (v) => ((SNAP_STEPS as readonly number[]).includes(v as number) ? (v as number) : null));
  const [oldSnap, setOldSnap] = useState(0.5);
  const snapStep = gridPref || oldSnap;
  const autoStep = Math.min(snapStep, 1);   // หาที่ว่าง/หมุน/จัดแนวให้เอง: ช่อง 2 ม. หยาบไป
  /** ป้ายระยะห่างตอนลาก — state อยู่ในป้ายเอง หน้านี้ไม่ต้องวาดใหม่ทุกช่องที่ขยับ (ลากลื่นขึ้น) */
  const gapsBind = useRef<(g: Gaps | null) => void>(() => {});
  const setGaps = (g: Gaps | null) => gapsBind.current(g);
  const stageApi = useRef<Wh3dStageApi | null>(null);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  // แถบโซนพับเก็บเป็นปุ่มเดียว (เจ้าของเลือกแบบ A 2026-12-18) · จำต่อคน
  const [zonesOpen, setZonesOpen] = useUserPref<boolean>("warehouse3d_zones_open", false, (v) => (typeof v === "boolean" ? v : null));
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [undoCount, setUndoCount] = useState(0);
  const dataRef = useRef<WhLayoutResponse | null>(null);
  dataRef.current = data;
  /** hook = งานนอกผังที่ต้องทำตามตอนย้อน/ทำซ้ำ (เช่น ย้ายกล่องกลับกองเดิม — กล่องไม่ได้อยู่ในผัง) */
  const undoStack = useRef<{ tree: WhLayoutTree; targets: Target[]; label: string; hook?: HistHook }[]>([]);
  const redoStack = useRef<{ tree: WhLayoutTree; targets: Target[]; label: string; hook?: HistHook }[]>([]);
  /** กล่องที่กำลังย้าย (ยังรอเซิร์ฟเวอร์) → ข้อมูลที่โหลดเข้ามาระหว่างนั้นใช้ที่วางใหม่ไปก่อน (กันกล่องเด้งกลับที่เดิมแวบหนึ่ง) */
  const boxPending = useRef(new Map<string, Partial<WhBox>>());
  const withPending = <L extends WhBox[] | undefined>(list: L): L => (list && boxPending.current.size ? list.map((b) => { const p = boxPending.current.get(b.id); return p ? { ...b, ...p } : b; }) as L : list);
  const [redoCount, setRedoCount] = useState(0);
  /** เครื่องมือในภาพ (กล่องเครื่องมือกลาง board-kit · เจ้าของเลือก 2026-12-02: ปรับขนาดแยกโหมด · ล้อ = ซูม) */
  const [tool, setTool] = useState<StageTool>("select");
  // เปิดมาเกือบเต็มจอเลย (2026-12-28 · ข้อเสนอ 2) · กด F / ปุ่มเต็มจอ = กลับแบบเดิม จำต่อคน · โหมด Workflow และหน้าการ์ดเป็นหน้ายาว ไม่เต็มจอ
  const escBusy = useRef(false);
  const fs = useFullscreenStage("warehouse3d_fullscreen_v2", { defaultOn: true, active: shown && mode !== "flow" && !cardsOn && !!data?.sites.length, escBusy: () => escBusy.current });
  /** ซ่อน/ล็อกทีละหมวด (จำต่อคน · แผง "ชั้นข้อมูล") */
  const [layers, setLayers] = useUserPref<Wh3dLayers>("warehouse3d_layers", NO_LAYERS, parseWh3dLayers);
  const lockRef = useRef<Wh3dLayer[]>([]);
  lockRef.current = mode === "edit" ? layers.lock : [];
  boxLock = lockRef.current.includes("box");
  useEffect(() => () => { boxLock = false; }, []);
  const pending = useRef(new Map<string, Target>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);
  const version = useRef(0);
  /** ประวัติผัง: จดเวอร์ชัน "ก่อนแก้" ให้เสร็จก่อนบันทึกการแก้ครั้งแรก · ชั้นที่แก้ในรอบนี้ (ออกจากโหมดจัดผัง = จด "หลังแก้") */
  const gate = useRef<Promise<unknown>>(Promise.resolve());
  const touched = useRef(new Set<string>());
  const [versions, setVersions] = useState<WhFloorVersion[] | null>(null);
  const [versionsErr, setVersionsErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<WhFloorVersion | null>(null);
  /** โหมดทดลองวางผัง (2026-12-04 · ร่างแบบ A): ร่างที่เปิดอยู่ · ร่างทั้งหมดของชั้น · ผังจริงของชั้นนั้น (ไว้เทียบ/คืน) */
  const [draft, setDraft] = useState<WhFloorVersion | null>(null);
  const draftRef = useRef<WhFloorVersion | null>(null);
  const [drafts, setDrafts] = useState<WhFloorVersion[] | null>(null);
  const realSnap = useRef<WhFloorSnapshot | null>(null);
  const [realView, setRealView] = useState<WhFloorSnapshot | null>(null);
  const [compareOn, setCompareOn] = useState(true);
  const [draftBusy, setDraftBusy] = useState(false);
  /** ชั้นเลื่อนบนราง: ช่องที่เปิดดูอยู่ (ในเครื่องนี้ ไม่บันทึก) */
  const [mobileGap, setMobileGap] = useState<Record<string, number>>({});
  /** ผลค้นของในกล่อง (กรอบส้มในภาพ) */
  const [searchHits, setSearchHits] = useState<string[]>([]);
  const deepBox = useRef(false);
  /** ป๊อป "ของทั้งชั้น" */
  const [floorList, setFloorList] = useState(false);
  const [whereOpen, setWhereOpen] = useState(false);
  /** ยอดสต็อกจริงของโซนที่ผังใช้ (ผูกสต็อกแบบ A · โหลดแยก) */
  const [stockRaw, setStockRaw] = useState<{ rows: WhStockRow[]; canMove: boolean; canAdjust: boolean; key: string } | null>(null);
  /** ป๊อปยืนยัน (โอนสต็อก / ปรับยอด) แบบรอคำตอบ */
  const [confirmAsk, setConfirmAsk] = useState<{ title: string; message: ReactNode; confirmText: string; resolve: (ok: boolean) => void } | null>(null);
  const askConfirm = (o: { title: string; message: ReactNode; confirmText: string }) => new Promise<boolean>((resolve) => setConfirmAsk({ ...o, resolve }));

  // ── โหลด ──────────────────────────────────────────────────────────────────
  /** เปิดชั้นที่มีช่องนี้ + เลือกช่อง + กรอบส้ม · ไม่เจอ = false */
  const openLoc = (json: WhLayoutResponse, loc: string) => {
    const hit = findBinByCode({ buildings: json.buildings, floors: json.floors, racks: json.racks, items: json.items ?? [] }, loc);
    if (!hit) return false;
    setNav({ level: "floor", siteId: hit.siteId, buildingId: hit.buildingId, floorId: hit.floorId });
    setSel({ kind: hit.holder.kind, id: hit.holder.id, level: hit.level, bin: hit.bin });
    setSearchHits([`bin:${hit.holder.id}:${hit.level}:${hit.bin}`, hit.holder.id]);
    return true;
  };
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const v0 = version.current;
    try {
      const res = await apiFetch("/api/inventory/layout");
      const json = (await res.json()) as WhLayoutResponse;
      if (!res.ok || json.error) throw new Error(json.error ?? "โหลดไม่ได้");
      // แก้ผังระหว่างที่โหลดอยู่ / ยังบันทึกไม่เสร็จ = อย่าเอาผังจากเซิร์ฟเวอร์มาทับ (เคยทำให้ "ลบแล้วเด้งกลับ" และบันทึกผังเก่าทับ)
      // → รับเฉพาะกล่อง/ถังขยะ/ค่าตั้ง ส่วนผังในเครื่องคงไว้ แล้วรอบบันทึกถัดไปจะดึงใหม่เอง
      const busy = quiet && (version.current !== v0 || pending.current.size > 0 || flushing.current);
      const cur = dataRef.current;
      // กำลังทดลอง: ผังจริงของชั้นนั้นเก็บไว้เทียบ · ภาพยังเป็นร่างในเครื่อง (ไม่ให้ผังจริงทับร่าง)
      const dr = draftRef.current;
      if (dr && !busy) {
        const real = floorSnapshot(json, dr.floor_id);
        realSnap.current = real; setRealView(real);
        Object.assign(json, withFloorSnapshot(json, dr.floor_id, cur ? floorSnapshot(cur, dr.floor_id) : dr.snapshot));
      }
      if (busy && cur) {
        const nd = { ...cur, boxes: withPending(json.boxes), binItems: json.binItems, boxSizes: json.boxSizes, trash: json.trash, templates: json.templates, zoneColors: json.zoneColors };
        dataRef.current = nd; setData(nd); setError(null);
        return;
      }
      json.boxes = withPending(json.boxes);
      dataRef.current = json;
      setData(json); setError(null);
      // ลิงก์จากป้าย QR: ?box=BX-0001 → เปิดชั้นนั้น + เลือกกล่อง (ครั้งแรกเท่านั้น)
      if (!deepBox.current) {
        deepBox.current = true;
        const code = new URLSearchParams(window.location.search).get("box");
        const bx = code ? (json.boxes ?? []).find((b) => b.code.toUpperCase() === code.toUpperCase()) : undefined;
        const fl = bx ? json.floors.find((f) => f.id === bx.floor_id) : undefined;
        const bd = fl ? json.buildings.find((b) => b.id === fl.building_id) : undefined;
        if (bx && fl && bd) { setNav({ level: "floor", siteId: bd.site_id, buildingId: bd.id, floorId: fl.id }); setSel({ kind: "box", id: bx.id }); setSearchHits([bx.id]); return; }
        // ป้ายติดชั้นวาง: ?rack=<id> → เปิดชั้นนั้น + เลือกชั้นวาง
        const rid = new URLSearchParams(window.location.search).get("rack");
        const rk = rid ? json.racks.find((r) => r.id === rid) ?? (json.items ?? []).find((x) => x.id === rid) : undefined;
        const rfl = rk ? json.floors.find((f) => f.id === rk.floor_id) : undefined;
        const rbd = rfl ? json.buildings.find((b) => b.id === rfl.building_id) : undefined;
        if (rk && rfl && rbd) { setNav({ level: "floor", siteId: rbd.site_id, buildingId: rbd.id, floorId: rfl.id }); setSel({ kind: json.racks.some((r) => r.id === rk.id) ? "rack" : "item", id: rk.id }); setSearchHits([rk.id]); return; }
        // ลิงก์จากหน้านับ: ?loc=A-2F-A-03-2-1 (layoutBinHref) → เปิดชั้นนั้น + เลือกช่อง + กรอบส้ม
        const loc = new URLSearchParams(window.location.search).get("loc");
        if (loc && openLoc(json, loc)) return;
        if (loc) setLocMissing(loc);
      }
      setNav((n) => {
        // ครั้งแรก = เปิดตามลิงก์ (?site=&b=&f=) · ครั้งต่อไป = อยู่ที่เดิม ถ้าที่เดิมหายไป (ถูกลบ) ถอยขึ้นหนึ่งระดับ
        const first = !n.siteId;
        const want = first ? { ...n, ...readNavFromUrl() } : n;
        const siteId = json.sites.some((s) => s.id === want.siteId) ? want.siteId! : json.sites[0]?.id ?? null;
        // ลิงก์ที่มีแค่ชั้น (?f= จากกระดิ่งงานย้ายของ) → หาตึก/สาขาให้เอง
        const wf = first && want.floorId && !want.buildingId ? json.floors.find((x) => x.id === want.floorId) : undefined;
        const wb = wf ? json.buildings.find((x) => x.id === wf.building_id) : undefined;
        if (wb) { want.buildingId = wb.id; want.siteId = wb.site_id; }
        const siteId2 = wb ? wb.site_id : siteId;
        const b = json.buildings.find((x) => x.id === want.buildingId && x.site_id === siteId2);
        const f = b ? json.floors.find((x) => x.id === want.floorId && x.building_id === b.id) : undefined;
        let level: Level = first ? (f ? "floor" : b ? "building" : "site") : n.level;
        if (level === "floor" && !f) level = b ? "building" : "site";
        if (level === "building" && !b) level = "site";
        return { level, siteId: siteId2, buildingId: b?.id ?? null, floorId: f?.id ?? null };
      });
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // ระยะปัดที่เลือกไว้ (จำในเครื่องนี้)
  useEffect(() => {
    try { const v = Number(window.localStorage.getItem(SNAP_KEY)); if ((SNAP_STEPS as readonly number[]).includes(v)) setOldSnap(v); } catch { /* ไม่เป็นไร */ }
  }, []);

  // จำตำแหน่งที่ดูอยู่ไว้ในลิงก์ (รีเฟรช/ส่งลิงก์ให้คนอื่น = เปิดที่เดิม)
  useEffect(() => {
    if (!nav.siteId) return;
    const q = new URLSearchParams(window.location.search);
    q.set("site", nav.siteId);
    if (nav.level !== "site" && nav.buildingId) q.set("b", nav.buildingId); else q.delete("b");
    if (nav.level === "floor" && nav.floorId) q.set("f", nav.floorId); else q.delete("f");
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [nav]);

  // ── บันทึกอัตโนมัติ ─────────────────────────────────────────────────────────
  const payloadFor = (t: Target, d: WhLayoutTree): Record<string, unknown> => {
    if (t.kind === "sites") return { action: "save_sites", sites: d.sites };
    if (t.kind === "site") return { action: "save_site", site_id: t.id, buildings: d.buildings.filter((b) => b.site_id === t.id) };
    if (t.kind === "building") return { action: "save_building", building_id: t.id, floors: d.floors.filter((f) => f.building_id === t.id) };
    // โหมดทดลอง: ชั้นที่ทดลองอยู่ = บันทึกลงร่าง (ไม่แตะผังจริง)
    const dr = draftRef.current;
    if (dr && dr.floor_id === t.id) return { action: "save_draft", id: dr.id, snapshot: floorSnapshot(d, t.id) };
    return { action: "save_floor", floor_id: t.id, racks: d.racks.filter((r) => r.floor_id === t.id), zones: d.zones.filter((z) => z.floor_id === t.id), parts: (d.parts ?? []).filter((x) => x.floor_id === t.id), items: (d.items ?? []).filter((x) => x.floor_id === t.id), wall_paint: d.floors.find((f) => f.id === t.id)?.wall_paint ?? null };
  };
  const flush = useCallback(async () => {
    if (flushing.current) { timer.current = setTimeout(() => void flush(), 300); return; }
    const targets = [...pending.current.values()].sort((a, b) => RANK[a.kind] - RANK[b.kind]);
    pending.current.clear();
    if (!targets.length || !dataRef.current) return;
    flushing.current = true; setSaveState("saving");
    const v = version.current;
    try {
      await gate.current.catch(() => {});
      for (const t of targets) {
        const d = dataRef.current;
        // ตัวที่ถูกลบไปแล้ว (เช่น บันทึกชั้นของตึกที่เพิ่งลบ) ไม่ต้องส่ง
        if (t.kind === "site" && !d.sites.some((s) => s.id === t.id)) continue;
        if (t.kind === "building" && !d.buildings.some((s) => s.id === t.id)) continue;
        if (t.kind === "floor" && !d.floors.some((s) => s.id === t.id)) continue;
        const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payloadFor(t, d)) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.error) throw new Error(json.error ?? "บันทึกไม่ได้");
      }
      setSaveState("saved"); saveOk.current = true;
      flushing.current = false;
      // ไม่มีอะไรแก้ต่อระหว่างบันทึก → ดึงถังขยะ/ข้อมูลล่าสุด (เผื่อคนอื่นแก้พร้อมกัน)
      if (version.current === v && !pending.current.size) void load(true);
    } catch (e) {
      flushing.current = false; saveOk.current = false;
      setSaveState("error");
      toast.error(`บันทึกผังไม่ได้: ${e instanceof Error ? e.message : ""} — โหลดผังล่าสุดให้แล้ว ลองแก้อีกครั้ง`);
      undoStack.current = []; setUndoCount(0); redoStack.current = []; setRedoCount(0);
      void load(true);
    }
  }, [load, toast]);
  /** บันทึกที่ค้างให้เสร็จเดี๋ยวนี้ (ก่อนจดเวอร์ชัน/ย้อนเวอร์ชัน) */
  const flushNow = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    for (let i = 0; i < 60 && (flushing.current || pending.current.size); i++) {
      if (!flushing.current && pending.current.size) await flush();
      else await new Promise((r) => setTimeout(r, 150));
    }
  }, [flush]);
  const queue = useCallback((targets: Target[]) => {
    for (const t of targets) pending.current.set(tKey(t), t);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 500);
  }, [flush]);
  // ปิดหน้าตอนยังบันทึกไม่เสร็จ → เตือนก่อน
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (pending.current.size || flushing.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  /** แก้ผัง 1 ครั้ง = จำของเดิมไว้ย้อน + บันทึกอัตโนมัติ */
  const nudge = useRef({ key: "", last: "", at: 0 });
  const commit = useCallback((fn: (t: WhLayoutTree) => WhLayoutTree, targets: Target[], label: string, hook?: HistHook) => {
    const d = dataRef.current; if (!d) return;
    const dr = draftRef.current;
    if (dr && targets.some((t) => !(t.kind === "floor" && t.id === dr.floor_id))) { toast.warning("อยู่ในโหมดทดลอง — แก้ได้เฉพาะผังชั้นนี้ (กด \"ออก\" ที่แถบเหลืองก่อน)"); return; }
    const before = pickTree(d);
    const next0 = followStacks(fn(before));   // ชั้นซ้อนตามชั้นล่างเสมอ (ย้าย/หมุน/ยืด/ลบชั้นล่าง)
    const next = { ...next0, items: dropCopiedWho(before.items, next0.items) };   // ก๊อปเครื่อง = ไม่ก๊อปคน (1 คน 1 ที่)
    const hitLock = lockedChange(before, { ...before, ...next }, lockRef.current);
    if (hitLock) { blocked.current = true; setTimeout(() => { blocked.current = false; }, 0); toast.warning(lockMsg(hitLock)); return; }
    // แก้ชั้นนี้ครั้งแรกในรอบ = จดผังเดิมไว้ก่อน (ประวัติผัง · ผังเหมือนเวอร์ชันล่าสุด = ไม่จดซ้ำ) · ร่างไม่ต้องจด
    for (const t of targets) if (!dr && t.kind === "floor" && d.floors.some((f) => f.id === t.id) && !touched.current.has(t.id)) {
      touched.current.add(t.id);
      const prev = gate.current;
      gate.current = prev.catch(() => {}).then(() => post({ action: "save_version", floor_id: t.id, auto: true, label: "อัตโนมัติ · ก่อนแก้" })).catch(() => {});
    }
    // กดลูกศรค้าง/รัว ๆ ชิ้นเดิม = ย้อนครั้งเดียวกลับจุดเริ่ม (ไม่กินประวัติ 50 ช่อง)
    const nk = label === "ขยับ" ? nudge.current.key : "", now = Date.now();
    const joined = !!nk && nk === nudge.current.last && now - nudge.current.at < 900 && undoStack.current[undoStack.current.length - 1]?.label === "ขยับ" && !redoStack.current.length;
    nudge.current = { ...nudge.current, last: nk, at: now };
    if (!joined) undoStack.current.push({ tree: before, targets, label, hook });
    if (undoStack.current.length > 50) undoStack.current.shift();
    setUndoCount(undoStack.current.length);
    redoStack.current = []; setRedoCount(0);
    version.current++;
    const nd = { ...d, ...next };
    dataRef.current = nd; setData(nd);
    queue(targets);
  }, [queue, toast]);
  /** ทาสีผนัง: คลิกด้านผนัง/เสา → ทา/ล้าง/ดูดสี ตามแปรง · บันทึก+ย้อนผ่าน commit เดิม (ประวัติ audit ฝั่ง API) */
  const paintWallAt = (k: NonNullable<ReturnType<typeof parsePick>>) => {
    const fl = floor, tr0 = dataRef.current;
    if (!fl || !tr0) return;
    const parts = partsOnFloor(tr0, fl.id);
    const face: WallFace | null = k.kind === "wallface" ? { seg: k.id, face: k.face } : k.kind === "part" && parts.find((x) => x.id === k.id)?.kind === "column" ? { seg: k.id, face: "a" } : null;
    if (!face) { toast.info(tr("คลิกที่ผนังหรือเสาเพื่อทาสี", "Click a wall or column to paint it")); return; }
    const flRow = tr0.floors.find((f) => f.id === fl.id);
    const b = wallBrush;
    if (altRef.current) {
      const sp = faceSpec(flRow, parts, face);
      if (!sp) { toast.info(tr("ผนังด้านนี้ยังไม่ได้ทาสี", "This side isn't painted yet")); return; }
      setWallBrush({ ...b, c: sp.c, f: sp.f ?? "paint", c2: sp.c2 ?? b.c2, sh: sp.sh ?? b.sh, cover: sp.c2 ? "half" : b.cover === "half" ? "wall" : b.cover, target: "upper", erase: false });
      toast.success(tr("ดูดสีแล้ว — คลิกผนังอื่นเพื่อทาสีเดียวกัน", "Colour picked — click another wall to apply it"));
      return;
    }
    let faces: WallFace[];
    if (b.cover === "room" && face.face !== "o") faces = roomFaces(parts, area.w, area.d, face);
    else {
      const opp = (f: WallFace): WallFace | null => isPerim(f.seg) ? { seg: f.seg, face: f.face === "o" ? "i" : "o" } : f.face === "a" && parts.find((x) => x.id === f.seg)?.kind === "wall" ? { seg: f.seg, face: "b" } : f.face === "b" ? { seg: f.seg, face: "a" } : null;
      faces = b.side === "outside" && isPerim(face.seg) ? [{ seg: face.seg, face: "o" }] : [face];
      if (b.side === "both") { const o2 = opp(face); if (o2) faces.push(o2); }
    }
    // โหมดทดลอง: ร่างเก็บแค่ชิ้นในชั้น — ผนังรอบตึกเก็บที่ชั้นจริง จึงข้าม
    if (draftRef.current?.floor_id === fl.id && faces.some((f) => isPerim(f.seg))) {
      faces = faces.filter((f) => !isPerim(f.seg));
      toast.warning(tr("โหมดทดลอง: ทาสีผนังรอบตึกไม่ได้ (ทาได้เฉพาะผนังภายใน/เสา)", "Draft mode: outer walls can't be painted (inner walls / columns only)"));
      if (!faces.length) return;
    }
    const spec: PaintSpec | null = b.erase ? null : { c: b.c, ...(b.f !== "paint" ? { f: b.f } : {}), ...(b.cover === "half" ? { c2: b.c2, sh: b.sh } : {}) };
    const res = applyPaint(flRow ?? { wall_paint: null }, parts, faces, spec);
    const label = b.erase ? tr("ล้างสีผนัง", "Remove wall paint") : faces.length > 2 ? tr(`ทาสีทั้งห้อง (${faces.length} ด้าน)`, `Paint whole room (${faces.length} sides)`) : tr("ทาสีผนัง", "Paint wall");
    commit((t) => ({ ...t, floors: t.floors.map((f) => (f.id === fl.id ? { ...f, wall_paint: res.wall_paint } : f)), parts: t.parts.map((x) => (res.parts.has(x.id) ? { ...x, paint: res.parts.get(x.id) ?? null } : x)) }), [{ kind: "floor", id: fl.id }], label);
  };
  const clearWallPaint = () => {
    const fl = floor;
    if (!fl) return;
    commit((t) => ({ ...t, floors: t.floors.map((f) => (f.id === fl.id ? { ...f, wall_paint: null } : f)), parts: t.parts.map((x) => (x.floor_id === fl.id && x.paint ? { ...x, paint: null } : x)) }), [{ kind: "floor", id: fl.id }], tr("ล้างสีผนังทั้งชั้น", "Clear all wall paint on this floor"));
    toast.undo(tr("ล้างสีผนังทั้งชั้นแล้ว", "Cleared all wall paint on this floor"), undo);
  };
  const undo = useCallback(() => {
    const last = undoStack.current.pop(); setUndoCount(undoStack.current.length);
    const d = dataRef.current;
    if (!last || !d) { toast.info("ไม่มีอะไรให้ย้อนแล้ว"); return; }
    redoStack.current.push({ tree: pickTree(d), targets: last.targets, label: last.label, hook: last.hook }); setRedoCount(redoStack.current.length);
    version.current++;
    const nd = { ...d, ...last.tree };
    dataRef.current = nd; setData(nd);
    queue(last.targets);
    last.hook?.undo();
    setSel((s) => (s && !(s.kind === "building" ? nd.buildings : s.kind === "rack" ? nd.racks : s.kind === "part" ? nd.parts ?? [] : s.kind === "item" ? nd.items ?? [] : nd.zones).some((x) => x.id === s.id) ? null : s));
    setMulti((m) => { const next = m.filter((id) => nd.racks.some((x) => x.id === id) || nd.zones.some((x) => x.id === id) || (nd.items ?? []).some((x) => x.id === id) || (nd.parts ?? []).some((x) => x.id === id)); return next.length > 1 ? next : []; });
    toast.info(`ย้อนกลับแล้ว: ${last.label}`);
  }, [queue, toast]);
  /** ทำซ้ำ (Ctrl+Y / Ctrl+Shift+Z) = เอาสิ่งที่เพิ่งย้อนกลับมา */
  const redo = useCallback(() => {
    const next = redoStack.current.pop(); setRedoCount(redoStack.current.length);
    const d = dataRef.current;
    if (!next || !d) { toast.info("ไม่มีอะไรให้ทำซ้ำ"); return; }
    undoStack.current.push({ tree: pickTree(d), targets: next.targets, label: next.label, hook: next.hook }); setUndoCount(undoStack.current.length);
    version.current++;
    const nd = { ...d, ...next.tree };
    dataRef.current = nd; setData(nd);
    queue(next.targets);
    next.hook?.redo();
    setSel((s) => (s && !(s.kind === "building" ? nd.buildings : s.kind === "rack" ? nd.racks : s.kind === "part" ? nd.parts ?? [] : s.kind === "item" ? nd.items ?? [] : nd.zones).some((x) => x.id === s.id) ? null : s));
    toast.info(`ทำซ้ำแล้ว: ${next.label}`);
  }, [queue, toast]);

  // คีย์ลัดโหมดจัดผัง: Ctrl+Z ย้อน · Ctrl+D ทำสำเนา · R หมุน · ลูกศรขยับ (Shift = ทีละ 1 ม.) · Delete ลบ · Esc ยกเลิกเลือก
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    if (mode !== "edit") return;
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [mode]);

  // ── ค่าที่ใช้บ่อย ────────────────────────────────────────────────────────────
  const tree = data ? pickTree(data) : null;
  // ป้ายลอยตอนชี้เมาส์ (ข้อ 5) — ป้ายเก็บสถานะเอง หน้านี้ไม่วาดใหม่ตอนขยับเมาส์
  const hoverRef = useRef<HoverBind["current"]>(null);
  const site = tree?.sites.find((s) => s.id === nav.siteId) ?? null;
  const building = tree?.buildings.find((b) => b.id === nav.buildingId) ?? null;
  const floor = tree?.floors.find((f) => f.id === nav.floorId) ?? null;
  const floorsOfBuilding = useMemo(() => (tree && building ? tree.floors.filter((f) => f.building_id === building.id).sort((a, b) => a.sort - b.sort) : []), [tree, building]);
  const editable = mode === "edit" && !!data?.canEdit;
  /** หน้าดูผังปกติ: ชั้นวาง/ของติดล้อลาก/หมุนได้ (ใช้สิทธิ์แก้ผังเดิม · 2026-12-11) */
  const wheelOn = !editable && !!data?.canEdit && nav.level === "floor" && !!floor && !preview;

  // ── ระบบแสง (2026-12-05): ค่าดูของแต่ละคน (เปิดโหมด · เวลา · เดือน · คุณภาพ · แผนที่ · เกณฑ์ · สวิตช์ที่ปิด ต่อชั้น) ──
  const [lightOn, setLightOn] = useUserPref<boolean>("warehouse3d_light_on", false, (v) => (typeof v === "boolean" ? v : null));
  const [lightP, setLightP] = useUserPref<Omit<LightPrefs, "quality">>("warehouse3d_light", { hour: 19, month: new Date().getMonth() + 1, heat: true, luxMin: DEFAULT_LUX_MIN },
    (v) => { const o = v as Partial<LightPrefs> | null; return o && typeof o === "object" && typeof o.hour === "number" ? { hour: Math.min(23.5, Math.max(0, o.hour)), month: Math.min(12, Math.max(1, Number(o.month) || 1)), day: Math.min(31, Math.max(1, Number(o.day) || 15)), heat: o.heat !== false, luxMin: Math.min(500, Math.max(100, Number(o.luxMin) || DEFAULT_LUX_MIN)) } : null; });
  // หน่วยความยาวในแผงจัดผัง (มม./ซม./ม.) จำต่อคน · ในระบบเก็บเป็นเมตรเสมอ (เจ้าของเลือก 2026-12-07)
  const [lenUnit, setLenUnit] = useUserPref<LenUnit>("warehouse3d_len_unit", "m", (v) => (isLenUnit(v) ? v : null));
  const lenCtx = useMemo(() => ({ unit: lenUnit, setUnit: setLenUnit }), [lenUnit, setLenUnit]);
  const [qualityPref, setQualityPref] = useUserPref<StageQuality | null>("warehouse3d_quality", null, (v) => (v === "low" || v === "mid" || v === "high" ? v : null));
  // ทาสีผนัง (รอบ 4b): แปรงตอนนี้ + Alt ตอนกด (Alt+คลิก = ดูดสี)
  const [wallBrush, setWallBrush] = useState<WallBrush>(DEFAULT_WALL_BRUSH);
  const altRef = useRef(false);
  useEffect(() => { const on = (e: PointerEvent) => { altRef.current = e.altKey; }; window.addEventListener("pointerdown", on, true); return () => window.removeEventListener("pointerdown", on, true); }, []);
  const [camCones, setCamCones] = useUserPref<boolean>("warehouse3d_cam_cones", false, (v) => (typeof v === "boolean" ? v : null));
  const [lightOffMap, setLightOffMap] = useUserPref<Record<string, string[]>>("warehouse3d_light_off", {}, (v) => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, string[]> : null));
  const [coarse, setCoarse] = useState(false);
  useEffect(() => { setCoarse(typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches); }, []);
  const quality: StageQuality = qualityPref ?? (coarse ? "low" : "mid");   // ข้อเสนอ 1: มือถือเริ่มที่ "ต่ำ"
  const lightActive = lightOn && nav.level === "floor" && !!floor && !!building && !preview;
  // แดด/เงาภาพนอกตึก (รอบ ④): ใช้เวลา/วันที่เดียวกับโหมดแสง · ทิศเหนือของสาขา
  const [sunOn, setSunOn] = useUserPref<boolean>("warehouse3d_sun_on", false, (v) => (typeof v === "boolean" ? v : null));
  /** กลางคืนหน้าสาขา: ชั้นที่มีโคมเปิดอยู่ (ตามสวิตช์ในภาพจำลองของคนนี้) → หน้าต่างเรืองแสง (ข้อเสนอ 4) */
  const litFloors = useMemo(() => {
    if (!siteNight || !data) return [] as string[];
    const out = new Set<string>();
    for (const it of data.items ?? []) if (isLamp(it) && !it.parked && !(lightOffMap[it.floor_id] ?? []).includes(lampZone(it))) out.add(it.floor_id);
    return [...out];
  }, [siteNight, data, lightOffMap]);
  const offZones = useMemo(() => (floor ? lightOffMap[floor.id] ?? [] : []), [floor, lightOffMap]);

  // ── นับสต๊อก (S2): ระบายสีช่องตามรอบนับ ──
  const countOv = useCountOverlay();
  // ── ตัวแนะนำการเก็บตามความเร็วขาย (2026-12-16 ข้อ 3.1-3.4) · โหลดยอดเมื่อเปิดแผงหรือระบายสี ──
  const [speedOpen, setSpeedOpen] = useState(false);
  const slotTree = useMemo(() => (data ? pickTree(data) : null), [data]);
  const slot = useSlotting({ tree: slotTree, building: building ?? null, floorId: nav.level === "floor" && floor ? floor.id : null, binItems: data?.binItems ?? EMPTY_BIN_ITEMS, boxes: data?.boxes ?? EMPTY_BOXES, open: speedOpen });
  const binIndex = useMemo(() => (data && building && floor ? floorBinIndex(pickTree(data), building, floor) : null), [data, building, floor]);
  // ── นับสต๊อกต่อชั้นวาง (2026-12-16): โหมดดูของ = แตะชั้นวางแล้วป๊อป + สีสถานะนับตลอด (ไม่ต้องเลือกรอบ) + แถบสรุปชั้น ──
  const rackCount = useRackCount(nav.level === "floor" && floor ? floor.id : null, nav.level === "floor" && !preview);
  const [rackTintOn, setRackTintOnState] = useState(true);
  useEffect(() => { try { if (window.localStorage.getItem(RACK_TINT_KEY) === "0") setRackTintOnState(false); } catch { /* ไม่เป็นไร */ } }, []);
  const setRackTintOn = (v: boolean) => { setRackTintOnState(v); try { window.localStorage.setItem(RACK_TINT_KEY, v ? "1" : "0"); } catch { /* ไม่เป็นไร */ } };
  const [rackPop, setRackPop] = useState<string | null>(null);
  useEffect(() => { setRackPop(null); }, [floor?.id, editable]);
  // ── รอบนับชั้น (2026-12-16 แบบ B): ปุ่มในแถบนับสต๊อกชั้นนี้ · มีรอบเปิดอยู่ = ระบายสีสถานะนับให้อัตโนมัติ (ข้อเสนอ 1) ──
  const floorCount = useFloorCount(nav.level === "floor" && floor ? floor.id : null, !editable && nav.level === "floor" && !preview);
  const [floorPop, setFloorPop] = useState(false);
  useEffect(() => { setFloorPop(false); }, [floor?.id, editable]);
  const authUser = useAuthOptional()?.user ?? null;
  const tintEffective = rackTintOn || !!floorCount.active;
  const countTint = useMemo(() => {
    if (!binIndex) return null;
    const bins: Record<string, "ok" | "diff" | "busy"> = {};
    let counted = 0;
    if (countOv.active) {
      for (const [code, b] of binIndex) { const st = countOv.status.get(code); if (st) { bins[`${b.holder.id}:${b.level}:${b.bin}`] = st; counted++; } }
      return { bins, pendingOnly: countOv.pendingOnly, counted, total: binIndex.size };
    }
    // ไม่ได้เลือกรอบ: ระบายทั้งชั้นวางตามสถานะชั้นวาง (เขียว = นับเสร็จ · ส้ม = ต่างมาก · ฟ้า = กำลังนับ · เทา = ยังไม่นับ)
    if (editable || !tintEffective || !rackCount.list.length) return null;
    for (const [, b] of binIndex) { const info = rackCount.map.get(b.holder.id); const st = info ? rackTintOf(info) : null; if (st) bins[`${b.holder.id}:${b.level}:${b.bin}`] = st; }
    return { bins, pendingOnly: false, counted: 0, total: binIndex.size };
  }, [countOv.active, countOv.status, countOv.pendingOnly, binIndex, editable, tintEffective, rackCount.list, rackCount.map]);

  // โมเดล .glb ที่วางในผัง (คลังโมเดลของแอปจัดร้าน) → ลิงก์ไฟล์ · ไม่มีสิทธิ์ไฟล์หมวดนี้ = null (เห็นกล่องตัวแทน)
  const modelRefs = useMemo(() => (data?.items ?? []).filter((x) => x.kind === "model" && x.ref && (!floor || x.floor_id === floor.id)).map((x) => x.ref as string), [data?.items, floor]);
  const modelUrls = useFileRefUrls(modelRefs);
  // ลมพัด: ดูจากคลังโมเดลกลางว่าโมเดลไหนติ๊ก "ลมพัด" (โหลดรายการเฉพาะชั้นที่มีโมเดล · จำ 1 นาที)
  const [windRefs, setWindRefs] = useState<Record<string, boolean>>({});
  const hasModels = modelRefs.length > 0;
  useEffect(() => {
    if (!hasModels) return;
    let alive = true;
    void import("@/components/model-library/shared").then((m) => m.loadModels3d()).then((rows) => {
      if (!alive || !rows) return;
      const w: Record<string, boolean> = {}; for (const r of rows) if (r.wind) w[r.model_ref] = true;
      setWindRefs((p) => (JSON.stringify(p) === JSON.stringify(w) ? p : w));
    });
    return () => { alive = false; };
  }, [hasModels]);
  const modelUrlsKey = JSON.stringify(modelUrls) + JSON.stringify(windRefs);
  // ── พนักงานประจำเครื่อง/โต๊ะ (2026-12-30 · แผง "พนักงาน") — ใครอยู่ไหนเก็บในผัง (bin_cfg.who) · กติกา lib/warehouse-people ──
  const [staff, setStaff] = useState<WhPeopleResponse | null>(null);
  const [staffErr, setStaffErr] = useState<string | null>(null);
  const [staffPref, setStaffPref] = useUserPref<PeoplePrefs>("warehouse3d_people", { show: true, tags: false }, parsePeoplePrefs);
  const [armed, setArmed] = useState<string | null>(null);   // คนที่หยิบอยู่ รอกดเครื่อง/โต๊ะ
  const [man, setMan] = useState<string | null>(null);   // คนที่เลือกในภาพ (ป้ายค้าง · จุดส้มรอบโต๊ะ · แถบท่า/ทิศ)
  const [seatPick, setSeatPick] = useState<string | null>(null);   // ชิ้นที่กำลังเลือกคนให้ (ป๊อป)
  const [busyLook, setBusyLook] = useState<string | null>(null);
  const loadStaff = useCallback(async () => {
    setStaffErr(null);
    try {
      const r = await apiFetch("/api/inventory/layout/people", { cache: "no-store" }), j = (await r.json()) as WhPeopleResponse;
      if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
      setStaff(j);
    } catch (e) { setStaffErr(e instanceof Error ? e.message : String(e)); }
  }, []);
  const needStaff = shown && mode !== "flow" && nav.level === "floor" && !!floor;
  useEffect(() => { if (needStaff && !staff && !staffErr) void loadStaff(); }, [needStaff, staff, staffErr, loadStaff]);
  const seats = useMemo(() => seatMap(data?.items ?? []), [data?.items]);
  const staffMap = useMemo(() => new Map((staff?.people ?? []).map((p) => [p.id, { label: personLabel(p), look: p.look, own: r2ImageUrl(p.own) }])), [staff]);
  useEffect(() => { setArmed(null); setMan(null); }, [editable, nav.level, floor?.id]);
  useEffect(() => { if (sel || multi.length) setMan(null); }, [sel, multi]);
  // แถบของคนที่เลือกอยู่ล่างจอ → เลื่อนภาพให้จุดรอบโต๊ะพ้นแถบ (เฉพาะตอนเลือกคน ไม่ขยับตอนกดจุด)
  useEffect(() => {
    const it = man && editable ? seatMap(dataRef.current?.items ?? []).get(man)?.item : undefined; if (!it) return;
    const raf = requestAnimationFrame(() => stageApi.current?.reveal(it.pos_x - 0.4, it.pos_y - 0.4, it.width + 0.8, it.depth + 0.8, 175));
    return () => cancelAnimationFrame(raf);
  }, [man, editable]);
  /** จุดไหนรอบโต๊ะยืนได้จริง (ต่อชั้น · สร้างตอนถามครั้งแรก) */
  const spotOk = useMemo<SpotCheck>(() => {
    const by = new Map<string, SpotCheck>();
    return (it, s) => {
      let c = by.get(it.floor_id);
      if (!c) {
        const on = <T extends { floor_id: string }>(l?: T[]) => (l ?? []).filter((x) => x.floor_id === it.floor_id), f = data?.floors.find((x) => x.id === it.floor_id), b = data?.buildings.find((x) => x.id === f?.building_id);
        c = spotChecker(on(data?.items), on(data?.racks), on(data?.parts), b?.width ?? 12, b?.depth ?? 8); by.set(it.floor_id, c);
      }
      return c(it, s);
    };
  }, [data?.items, data?.racks, data?.parts, data?.floors, data?.buildings]);
  /** ชื่อ · แผนก · เครื่อง/โต๊ะ ของคนในผัง (ป้ายตอนชี้/แตะ) */
  const personInfo = useCallback((id: string) => {
    const p = staff?.people.find((x) => x.id === id), it = seats.get(id)?.item; if (!p || !it) return null;
    const d = staff?.departments.find((x) => x.id === p.department_id);
    return { name: personLabel(p), lines: [d ? tr(d.name, d.name_en || d.name) : "", `${itemDisplayName(it, tr)}${it.label ? ` ${it.label}` : ""}`].filter(Boolean) };
  }, [staff, seats]);
  const hoverSrc = useMemo(() => ({ racks: data?.racks ?? [], boxes: data?.boxes ?? [], binItems: data?.binItems ?? [], fillStock: data?.fillStock, person: personInfo }), [data, personInfo]);
  /** คนที่เลือกยังอยู่ในชั้นนี้ไหม (เอาออก/ย้อน/ย้ายชั้น = หายเอง) */
  const manAt = man && floor && staffPref.show && staff ? seats.get(man)?.item : undefined, manItem = manAt?.floor_id === floor?.id && !manAt?.parked ? manAt : undefined;
  const personDots = useMemo(() => (editable && manItem && hasSpots(manItem) ? { item: manItem.id, spots: openSpots(manItem, spotOk) } : null), [editable, manItem, spotOk]);
  const manInfo = man && manItem ? personInfo(man) : null, tagText = manInfo ? [manInfo.name, ...manInfo.lines].join(" · ") : null;
  const freeSeats = useMemo(() => (armed && floor ? (data?.items ?? []).filter((x) => x.floor_id === floor.id && !x.parked && canSeat(x) && whoOf(x).length < seatCap(x)).map((x) => x.id) : []), [armed, floor, data?.items]);
  const model = useMemo(() => {
    if (!data || !site) return null;
    const t = pickTree(data);
    setActiveBoxTypes(data.boxTypes);   // สีกล่องตามประเภท: รายการในแผง/ป้ายใช้ชุดเดียวกับภาพ
    const o = { fillStock: data.fillStock, boxTypes: data.boxTypes, modelUrls, windRefs, camCones, people: staffPref.show ? staffMap : undefined, personNames: staffPref.tags, personTag: man && tagText ? { id: man, text: tagText } : null, personDots, paintWalls: editable && tool === "wallpaint" && nav.level === "floor", editable, stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, zoneFilter, selected: sel, multi, snap: snapStep, minAisle: MIN_AISLE, mobileGap, boxes: data.boxes ?? [], binItems: data.binItems ?? [], freeSeats, hits: [...searchHits, ...freeSeats, ...(paintFocus && floor ? data.zones.filter((z) => z.floor_id === floor.id && z.kind === "paint" && `${z.label}|${paintZoneColor(z, data.stockZones, data.zoneColors ?? {})}` === paintFocus).map((z) => z.id) : [])], fullWalls, solidWalls: wallMode === "solid", tinyWalls: wallMode === "tiny", hideLabels, erasing: editable && tool === "erase", hidePaint, hideLayers: layers.hide, lockLayers: editable ? layers.lock : undefined, wheelMove: wheelOn, homeLabel: tr("จุดจอด", "Home"), lit: lightActive ? { off: offZones } : null, countTint: nav.level === "floor" && countTint ? { bins: countTint.bins, pendingOnly: countTint.pendingOnly } : null, speedTint: nav.level === "floor" && !countOv.active ? slot.tint : null };
    if (nav.level === "floor" && floor && preview && preview.floor_id === floor.id) {
      // พรีวิวเวอร์ชัน: วาดผังในเวอร์ชันนั้น · กรอบส้ม = จะเปลี่ยน/ได้คืน · แผ่นแดง = จะหายไป (ข้อเสนอ 2)
      const cur = floorSnapshot(t, floor.id), ver = preview.snapshot;
      const diff = diffSnapshot(cur, ver);
      const goneIds = new Set(diff.gone.map((g) => g.id));
      const ghosts = [...cur.racks, ...cur.zones, ...cur.parts, ...(cur.items ?? [])].filter((x) => goneIds.has(x.id));
      const fix = <X extends { floor_id: string }>(list: X[]) => list.map((x) => ({ ...x, floor_id: floor.id }));
      const pt: WhLayoutTree = { ...t, racks: [...t.racks.filter((r) => r.floor_id !== floor.id), ...fix(ver.racks)], zones: [...t.zones.filter((z) => z.floor_id !== floor.id), ...fix(ver.zones)], parts: [...t.parts.filter((x) => x.floor_id !== floor.id), ...fix(ver.parts ?? [])], items: [...t.items.filter((x) => x.floor_id !== floor.id), ...fix(ver.items ?? [])] };
      return floorModel(pt, floor.id, { ...o, editable: false, selected: null, multi: [], hits: [...diff.back, ...diff.changed].map((x) => x.id), ghosts });
    }
    if (nav.level === "floor" && floor && draft && draft.floor_id === floor.id && compareOn && realView) {
      // ข้อเสนอ 1 เทียบกับผังจริง: เงาแดง = ตำแหน่งเดิม · กรอบส้ม = ชิ้นที่ย้าย/ฝากที่พัก/เอากลับ/เพิ่ม
      const cmp = compareDraft(realView, floorSnapshot(t, floor.id));
      const pk = parkArea(building?.width ?? 0, building?.depth ?? 0, parkedOfFloor(t, floor.id));
      const hits = [...cmp.moved, ...cmp.parked, ...cmp.unparked, ...cmp.added].map((x) => x.id);
      return floorModel(t, floor.id, { ...o, park: editable, hits: [...searchHits, ...hits], ghosts: cmp.ghosts.map((g) => toStage(g, pk)) });
    }
    if (nav.level === "floor" && floor) return floorModel(t, floor.id, { ...o, park: editable });
    if (nav.level === "building" && building) return buildingModel(t, building.id, o);
    return siteModel(t, site.id, { ...o, night: siteNight ? { lit: litFloors } : null, peekFloor: editable ? null : peek });
  }, [data, site, building, floor, nav.level, editable, zoneFilter, sel, multi, snapStep, preview, mobileGap, searchHits, draft, compareOn, realView, wallMode, lightActive, offZones, countTint, slot.tint, countOv.active, siteNight, litFloors, peek, tool, hidePaint, paintFocus, modelUrlsKey, camCones, wheelOn, hideLabels, layers, staffPref, staffMap, freeSeats, man, tagText, personDots]); // eslint-disable-line react-hooks/exhaustive-deps

  // ฉากแสง + แผนที่ความสว่าง + ช่องมืด (คิดจากผังชั้นที่เห็นอยู่ · ร่างก็ได้)
  const lightCalc = useMemo(() => {
    if (!lightActive || !data || !floor || !building) return null;
    const racks = data.racks.filter((r) => r.floor_id === floor.id && !r.parked), items = (data.items ?? []).filter((x) => x.floor_id === floor.id && !x.parked);
    const parts = partsOnFloor(data, floor.id);
    const W = building.width, D = building.depth;
    const sc = lightScene({ racks, items, parts, W, D, hour: lightP.hour, month: monthWithDay(lightP.month, lightP.day), northDeg: building.north_deg ?? 0, offZones });
    let heat = null as null | { x: number; y: number; w: number; d: number; cols: number; rows: number; rgba: Uint8ClampedArray };
    let darkPct: number | null = null;
    if (lightP.heat) {
      const fl = floorLux(sc, W, D, lightP.luxMin, W * D > 900 ? 0.5 : 0.25);
      const rgba = new Uint8ClampedArray(fl.cols * fl.rows * 4);
      fl.values.forEach((v, i) => { if (v < 0) return; const [r, g, b] = luxColor(v, lightP.luxMin); rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255; });
      heat = { x: 0, y: 0, w: fl.cols * fl.step, d: fl.rows * fl.step, cols: fl.cols, rows: fl.rows, rgba };
      darkPct = fl.darkPct;
    }
    return { sc, heat, darkPct, dark: darkBins(racks, items, sc, lightP.luxMin) };
  }, [lightActive, data, floor, building, lightP, offZones]);

  const clearSel = useCallback(() => { setDoorHit(null); setMan(null); setSel(null); setMulti([]); }, []);

  // ── ยอดสต็อกจริง (ข้อเสนอ 1: เทียบยอด / ยังไม่มีที่อยู่) — โซนที่ชั้นวาง/ตู้ในผังใช้ · โหลดใหม่หลังใส่/ย้าย/หยิบ ──
  const stockZonesKey = useMemo(() => (data ? [...new Set([...data.racks.map((r) => r.warehouse_id), ...(data.items ?? []).map((x) => x.warehouse_id)].filter(Boolean) as string[])].sort().join(",") : ""), [data]);
  const stockSeq = useRef(0);
  const loadStock = useCallback(async () => {
    if (!stockZonesKey) { setStockRaw({ rows: [], canMove: false, canAdjust: false, key: "" }); return; }
    const seq = ++stockSeq.current;
    try {
      const res = await apiFetch(`/api/inventory/layout?stock=${stockZonesKey}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error || seq !== stockSeq.current) return;
      setStockRaw({ rows: (j.stock ?? []) as WhStockRow[], canMove: !!j.canMove, canAdjust: !!j.canAdjust, key: stockZonesKey });
    } catch { /* ยอดสต็อกเป็นของเสริม — โหลดไม่ได้ก็ยังใช้ผังได้ */ }
  }, [stockZonesKey]);
  useEffect(() => { void loadStock(); }, [loadStock]);
  const stockInfo = useMemo<StockInfo | undefined>(() => {
    if (!data || !tree) return undefined;
    const rows = stockRaw?.rows ?? [];
    const zm = new Map(data.stockZones.map((z) => [z.id, z.code.replace(/^WH-/, "")]));
    return {
      rows, sys: new Map(rows.map((r) => [stockKey(r.warehouse_id, r.product_id), r.qty_on_hand])), located: locatedQty(tree, data.binItems ?? [], data.boxes ?? []),
      canMove: !!stockRaw?.canMove, canAdjust: !!stockRaw?.canAdjust, loaded: !!stockRaw, zoneCode: (id) => (id ? zm.get(id) ?? "?" : "?"),
    };
  }, [data, tree, stockRaw]);
  const go = useCallback((level: Level, ids: Partial<Nav> = {}) => { setNav((n) => ({ ...n, ...ids, level })); setSel(null); setMulti([]); setPreview(null); setPeek(null); }, []);
  const goBuilding = (id: string) => go("building", { buildingId: id });
  const goFloor = (id: string) => { const f = tree?.floors.find((x) => x.id === id); if (f) go("floor", { buildingId: f.building_id, floorId: id }); };
  // คำสั่งจากแท็บภาพรวมคลัง: ไปช่อง (ข้อเสนอ 4) / ดูเฉพาะโซน (ข้อเสนอ 2 — อยู่หน้าสาขา = พาเข้าตึกแรกที่มีชั้นวางโซนนั้น)
  const reqN = request?.n;
  useEffect(() => {
    if (!request) return;
    const d = dataRef.current;
    if (request.loc) {
      if (!d) return;
      if (!openLoc(d, request.loc)) toast.error(`ไม่พบช่อง ${request.loc} ในผัง (อาจถูกย้ายหรือลบ)`);
      return;
    }
    if (request.zone === undefined) return;
    setZoneFilter(request.zone);
    if (!d || !request.zone) return;
    const fl = new Set([...d.racks.filter((r) => r.warehouse_id === request.zone && !r.parked), ...(d.items ?? []).filter((x) => x.warehouse_id === request.zone && !x.parked)].map((x) => x.floor_id));
    const floors = d.floors.filter((f) => fl.has(f.id));
    if (!floors.length) { toast.info("ยังไม่มีชั้นวางของโซนนี้ในผัง — ไปตั้งโซนให้ชั้นวางในโหมดจัดผังก่อน"); return; }
    setNav((n) => {
      if (n.level === "floor" && floors.some((f) => f.id === n.floorId)) return n;
      const inSite = floors.map((f) => ({ f, b: d.buildings.find((x) => x.id === f.building_id) })).filter((x) => x.b);
      const here = inSite.find((x) => x.b!.site_id === n.siteId) ?? inSite[0];
      if (!here) return n;
      if (n.level === "building" && n.buildingId === here.b!.id) return n;
      return { level: "building", siteId: here.b!.site_id, buildingId: here.b!.id, floorId: null };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqN]);
  // ปุ่มย้อน/ไปหน้า ข้างเมาส์ (เจ้าของขอ 2026-12-18): ย้อน = ออกทีละระดับ ชั้น→ตึก→สาขา · ไปหน้า = กลับเข้าระดับที่เพิ่งออกมา
  //   กันเบราว์เซอร์ออกจากหน้า (preventDefault) เฉพาะตอนผังโชว์อยู่ · ระดับสาขาแล้วกดย้อน = ปล่อยให้เบราว์เซอร์ย้อนหน้าตามปกติ
  const rootRef = useRef<HTMLDivElement>(null);
  const navNow = useRef(nav); navNow.current = nav;
  const fwdNav = useRef<Nav[]>([]);
  useEffect(() => {
    const onBtn = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      if (!rootRef.current || rootRef.current.offsetParent === null) return;   // แท็บอื่น/ยังไม่โหลด
      const n = navNow.current, back = e.button === 3;
      if (back && n.level === "site") return;
      if (!back && !fwdNav.current.length) return;
      e.preventDefault();
      if (e.type !== "mouseup") return;
      if (back) { fwdNav.current.push(n); go(n.level === "floor" ? "building" : "site"); }
      else { const nx = fwdNav.current.pop(); if (nx) go(nx.level, nx); }
    };
    window.addEventListener("mousedown", onBtn); window.addEventListener("mouseup", onBtn);
    return () => { window.removeEventListener("mousedown", onBtn); window.removeEventListener("mouseup", onBtn); };
  }, [go]);
  const stepFloor = (dir: 1 | -1) => {
    const i = floorsOfBuilding.findIndex((f) => f.id === nav.floorId);
    const n = floorsOfBuilding[i + dir];
    if (!n) { toast.info(dir > 0 ? "นี่คือชั้นบนสุดแล้ว" : "นี่คือชั้นล่างสุดแล้ว"); return; }
    go("floor", { floorId: n.id });
  };

  // ── กดในภาพ / ลากในภาพ ────────────────────────────────────────────────────────
  const area = { w: building?.width ?? 0, d: building?.depth ?? 0 };
  /** ทุกตัวในชั้น (รวมที่พัก — ใช้ตั้งรหัสไม่ให้ซ้ำ) · floorRacks/floorItems = เฉพาะบนพื้น (ที่พักไม่นับชน/ทางเดิน) */
  const floorRacksAll = tree && floor ? tree.racks.filter((r) => r.floor_id === floor.id) : [];
  const floorItemsAll = tree && floor ? tree.items.filter((x) => x.floor_id === floor.id) : [];
  const floorRacks = floorRacksAll.filter((r) => !r.parked);
  /** ชั้นวางบนพื้น (ไม่รวมชั้นซ้อน — ชั้นซ้อนลอยอยู่บนชั้นล่าง ไม่กันพื้น · ตรวจชนใช้ตัวนี้) */
  const groundRacks = floorRacks.filter((r) => !r.stack_on);
  /** ชั้นบนของชั้นวางนี้ยังพอดีกับขนาดใหม่ไหม (ย่อชั้นล่างจนชั้นบนล้น = ไม่ให้ย่อ) */
  const stackRoomOk = (r: Pick<WhRack, "id" | "width" | "depth">) => { const c = stackChild(floorRacks, r.id); return !c || (Math.max(c.width, c.depth) <= Math.max(r.width, r.depth) + 1e-6 && Math.min(c.width, c.depth) <= Math.min(r.width, r.depth) + 1e-6); };
  /** ชั้นซ้อนขนาดใหม่ยังวางบนชั้นล่างได้ไหม */
  const stackSizeOk = (r: WhRack, w: number, d: number) => { const b = floorRacks.find((v) => v.id === r.stack_on); return !!b && Math.max(w, d) <= Math.max(b.width, b.depth) + 1e-6 && Math.min(w, d) <= Math.min(b.width, b.depth) + 1e-6; };
  const floorZones = tree && floor ? tree.zones.filter((z) => z.floor_id === floor.id) : [];
  /** โซนที่กันการวาง (โซนสีปูพื้น = ทับได้ทุกที่ ไม่กันใคร · ไม่ชนใคร) */
  const solidZones = floorZones.filter((z) => z.kind !== "paint");
  const zoneMates = (z: Pick<WhFloorZone, "kind">) => (z.kind === "paint" ? [] : solidZones);
  const floorParts = tree && floor ? partsOnFloor(tree, floor.id) : [];   // + เสาต่อชั้นจากชั้นอื่น (แก้ = บันทึกที่ชั้นต้นทางของเสา)
  const floorItems = floorItemsAll.filter((x) => !x.parked);
  /** ช่องบันไดจากชั้นล่าง (รอบ ② · ชิ้นเสมือน ไม่บันทึก) — ใช้ตรวจชน · fitParts = โครงอาคารจริง + ช่องบันได */
  const holeParts = tree && floor ? stairHoles(tree, floor.id) : [];
  const fitParts = holeParts.length ? [...floorParts, ...holeParts] : floorParts;
  /** โถงโล่ง (ชั้นลอย): วาง/ย้าย/ยืดตรงนี้ได้ไหม — ชั้นล่างสุดไม่ได้ · ต้องไม่มีของวางอยู่ */
  const voidWhy = (z: WhFloorZone, racks: WhRack[] = floorRacks, items: WhFloorItem[] = floorItems): string | null => {
    const p = voidProblem(z, !tree || !floor || !floorNeighbor(tree, floor.id, -1), racks, items);
    return p === "ground" ? tr("ชั้นล่างสุดทำโถงโล่งไม่ได้ — ใช้กับชั้น 2 ขึ้นไป", "The lowest floor can't be open to below, use it on upper floors") : p === "busy" ? tr("ตรงนี้มีของวางอยู่ ย้ายของออกก่อนแล้วค่อยทำโถงโล่ง", "Something stands here, move it before opening the floor") : null;
  };
  /** ที่พักชั้นวางของชั้นนี้ (กรอบในภาพ · พิกัดเดียวกับพื้น) */
  const parkedHere = tree && floor ? parkedOfFloor(tree, floor.id) : [];
  const pk = floor ? parkArea(area.w, area.d, parkedHere) : null;
  /** ที่ชั้นวางวางทับไม่ได้: ผนังภายใน · เสา · บันได · ที่เปิดประตู (รอบ 2 ข้อเสนอ 1) · วัตถุทุกชิ้น (รอบ 2.5 ข้อเสนอ 2) */
  const blockers = floor ? [...structureBlockers(fitParts, area.w, area.d), ...itemBlockers(floorItems)] : [];
  // ── ชั้นวาง/ของติดล้อ (2026-12-11 · ข้อเสนอ 1-5): หน้าดูผังปกติลาก/หมุนได้เฉพาะชิ้นที่ติดล้อ ──
  // บันทึกทันทีที่ปล่อย ผ่าน commit เดิม (ย้อนได้ · API ลงประวัติ changes: auditDiff) · ของในช่อง/รหัสช่องไม่เปลี่ยน แค่ย้ายตำแหน่ง
  type WheelPiece = { k: "rack"; p: WhRack } | { k: "item"; p: WhFloorItem };
  const wheelPiece = (id: string): WheelPiece | null => {
    if (!wheelOn) return null;
    const r = floorRacks.find((v) => v.id === id && isWheeled(v)); if (r) return { k: "rack", p: r };
    const it = floorItems.find((v) => v.id === id && isWheeled(v) && !ITEM_DEF[v.kind].wall);
    return it ? { k: "item", p: it } : null;
  };
  /** ชิ้นติดล้อวางท่านี้ได้ไหม — ชิ้นเอียงใช้กรอบที่ครอบตัวเอียง (กันชนแบบเผื่อ) */
  // homeOnly = กลับจุดจอด: เช็กแค่ชั้นวาง/ของที่เลื่อนมาขวาง (ผนัง/เสาอยู่กับที่ — จุดจอดยอมรับไว้แล้วตอนตั้ง)
  const wheelFits = (w: WheelPiece, np: WhRack | WhFloorItem, homeOnly = false) => {
    const racksW = groundRacks.filter((v) => v.id !== np.id).map(wheelBox);
    const itemsW = floorItems.filter((v) => v.id !== np.id).map(wheelBox);
    if (homeOnly) { const bb = wheelBox(np); return ![...racksW, ...itemBlockers(itemsW)].some((o) => rectsOverlap(bb, o)); }
    if (w.k === "rack") return canPlace(wheelBox(np), [...racksW, ...structureBlockers(fitParts, area.w, area.d), ...itemBlockers(itemsW)], area.w, area.d);
    return itemFits(wheelBox(np as WhFloorItem), itemsW, racksW, fitParts, area.w, area.d);
  };
  const wheelName = (w: WheelPiece) => (w.k === "rack" ? w.p.code : w.p.label || ITEM_DEF[w.p.kind].label);
  const wheelSet = (w: WheelPiece, patch: Partial<WhRack> & Partial<WhFloorItem>, label: string) => {
    if (!floor) return;
    if (w.k === "rack") commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === w.p.id ? ({ ...v, ...patch } as WhRack) : v)) }), [{ kind: "floor", id: floor.id }], label);
    else commit((t) => ({ ...t, items: t.items.map((v) => (v.id === w.p.id ? ({ ...v, ...patch } as WhFloorItem) : v)) }), [{ kind: "floor", id: floor.id }], label);
    setSel({ kind: w.k, id: w.p.id });
  };
  const wheelMove = (id: string, x: number, y: number) => {
    const w = wheelPiece(id); if (!w) return;
    const np = { ...w.p, pos_x: snapTo(x, 0.001), pos_y: snapTo(y, 0.001) };
    if (!wheelFits(w, np)) { warn(tr("วางตรงนั้นไม่ได้ — ชนผนัง/ชั้นวาง/ของอื่น", "Can't park there — it hits a wall, rack or other piece")); return; }
    wheelSet(w, { pos_x: np.pos_x, pos_y: np.pos_y }, tr(`เลื่อน ${wheelName(w)} (ติดล้อ)`, `Move ${wheelName(w)} (wheels)`));
  };
  const wheelTurn = (id: string, deg: number) => {
    const w = wheelPiece(id); if (!w || !deg) return;
    const patch = turnWheeled(w.p, deg);
    if (!wheelFits(w, { ...w.p, ...patch } as WhRack & WhFloorItem)) { warn(tr("หมุนไม่ได้ — ชนผนัง/ของอื่น ลากออกมาที่โล่งก่อน", "Can't turn here — it would hit something. Move it to open space first")); return; }
    wheelSet(w, patch, tr(`หมุน ${wheelName(w)} ${deg > 0 ? "+" : ""}${deg}°`, `Turn ${wheelName(w)} ${deg > 0 ? "+" : ""}${deg}°`));
  };
  const wheelGoHome = (id: string) => {
    const w = wheelPiece(id); if (!w) return;
    const hp = homePatch(w.p); if (!hp) return;
    if (!wheelFits(w, { ...w.p, ...hp } as WhRack & WhFloorItem, true)) { warn(tr("จุดจอดมีของอื่นขวางอยู่ — ย้ายของนั้นออกก่อน", "Something is blocking the home spot — move it away first")); return; }
    wheelSet(w, hp, tr(`${wheelName(w)} กลับจุดจอด`, `${wheelName(w)} back home`));
  };
  const wheelSetHome = (id: string) => {
    const w = wheelPiece(id); if (!w) return;
    wheelSet(w, { wheels: { ...(w.p.wheels ?? {}), home: homeOf(w.p) } }, tr(`ตั้งจุดจอด ${wheelName(w)}`, `Set home for ${wheelName(w)}`));
    toast.success(tr("จำจุดจอดแล้ว — ย้ายไปไหนก็กด \"กลับจุดจอด\" ได้", "Home spot saved — press \"Back home\" any time"));
  };
  const wheelSel = sel && (sel.kind === "rack" || sel.kind === "item") ? wheelPiece(sel.id) : null;
  /** ของที่โครงอาคารทับไม่ได้ = ชั้นวาง + วัตถุ */
  const solidForParts = [...floorRacks, ...itemBlockers(floorItems), ...holeParts];
  /** บันได: ชั้นบนต้องว่างตรงช่องบันได (ชั้นวาง/วัตถุ/เสา/ผนัง) → ชื่อของที่ทับ */
  const stairClash = (p: WhFloorPart) => (p.kind === "stairs" && tree && floor ? upperStairClash(tree, floor.id, p) : null);
  const fitsPart = (p: WhFloorPart) => partFits(p, floorParts, solidForParts, area.w, area.d) && !stairClash(p);
  const partSpot = useRef<{ id: string; rect: { pos_x: number; pos_y: number; width: number; depth: number } } | null>(null);
  /** ของติดผนังระหว่างลาก: ตำแหน่ง/หันหน้าใหม่ตามผนัง */
  const itemSpot = useRef<{ id: string; rect: { pos_x: number; pos_y: number; width: number; depth: number; rot: number } } | null>(null);

  // ── ถือของติดเมาส์ไปวาง (เจ้าของเลือก 2026-12-03 ข้อเสนอ 1-5: R หมุน · เงาเขียว/แดง · Shift วางต่อ · เทมเพลตชั้นวางด้วย) ──
  const [held, setHeld] = useState<(HoldSpec & { rot: number }) | null>(null);
  /** แบบผนังที่เครื่องมือวาดผนังใช้ (2026-12-10) */
  // แบบผนังที่จะวาด — จำต่อคน (เจ้าของเลือก 2026-12-18 ข้อ 3)
  // ราวกั้นที่จะวาด: ชนิด · ความสูง · สี — จำต่อคน (เจ้าของขอ 2026-12-18)
  const [railPick, setRailPick] = useUserPref<RailPick>("warehouse3d_rail_pick", RAIL_DEFAULT, (v) => {
    const o = v as Partial<RailPick> | null;
    return o && typeof o === "object" && RAIL_KINDS.some((k) => k.kind === o.kind) && typeof o.h === "number" && o.h >= 0.3 && o.h <= 3 && (o.color == null || /^#[0-9A-Fa-f]{6}$/.test(String(o.color))) ? { kind: o.kind!, h: o.h, color: o.color ?? null } : null;
  });
  const [wallStyle, setWallStyle] = useUserPref<string>("warehouse3d_wall_style", "solid", (v) => (typeof v === "string" && PART_STYLES.wall.some((x) => x.key === v) ? v : null));
  /** รูปที่จะวาด (เส้น/กล่อง แยกผนังกับราวกั้น) + ด้านที่ใส่ประตูให้กล่อง — จำต่อคน (เจ้าของเลือกแบบ A + ข้อ 1-5 · 2026-12-29) */
  const [drawShape, setDrawShape] = useUserPref<DrawShape>("wh3d_draw_shape", DRAW_SHAPE_DEFAULT, (v) => {
    const o = v as Partial<DrawShape> | null;
    return o && typeof o === "object" ? { wall: o.wall === "box" ? "box" : "line", rail: o.rail === "box" ? "box" : "line", door: (BOX_SIDES as readonly string[]).includes(o.door as string) || o.door === "none" ? o.door! : DRAW_SHAPE_DEFAULT.door, aim: o.aim === "line" ? "line" : "cell" } : null;
  });
  const heldRef = useRef(held); heldRef.current = held;
  const lastHoldRef = useRef<HoldSpec | null>(null);
  const ctxMenu = useContextMenu();
  // เมนูคลิกขวา "ทำสำเนา" ของชั้นวาง: เลือกก่อน แล้วสำเนาหลัง render (api.duplicate อ่านชิ้นที่เลือก)
  const [ctxDup, setCtxDup] = useState(0);
  const ctxDupRef = useRef<() => void>(() => {});
  useEffect(() => { if (ctxDup) ctxDupRef.current(); }, [ctxDup]);
  /** จุดล่าสุดที่เงาอยู่ (มือถือ: แตะพื้นย้ายเงา แล้วกด "วางตรงนี้") */
  const placeAtRef = useRef<{ x: number; y: number } | null>(null);
  const liveBox = (id: string) => (dataRef.current?.boxes ?? []).find((b) => b.id === id);
  /** กลุ่มที่ถือ → วัตถุจริงบนพื้น (ตำแหน่งตามจุดวาง · หมุนตามที่ถือ) */
  const groupItems = (g: GroupSpec, at: { pos_x: number; pos_y: number }, rot: number, grp: string): WhFloorItem[] => {
    const r = rotatePieces(g.pieces, g.w, g.d, rot);
    return r.pieces.map((p, i) => ({ ...p, id: grp === "new" ? `new-${i}` : newId(), floor_id: floor?.id ?? "", pos_x: Math.round((at.pos_x + p.pos_x) * 1000) / 1000, pos_y: Math.round((at.pos_y + p.pos_y) * 1000) / 1000,
      grp: grp === "new" ? null : grp, grp_label: grp === "new" ? null : g.label, grp_src: grp === "new" ? null : g.src }));
  };
  const addGroup = (g: GroupSpec, at: PlaceSpot, rot: number) => {
    if (!floor) return;
    const grp = newId(), made = groupItems(g, at, rot, grp);
    commit((t) => ({ ...t, items: [...t.items, ...made] }), [{ kind: "floor", id: floor.id }], `วาง${g.label} (${made.length} ชิ้น)`);
    setSel(null); setMulti(made.map((x) => x.id));
    toast.info(`วาง${g.label} แล้ว ${made.length} ชิ้น — ลาก/หมุนไปพร้อมกัน · กด "แยกกลุ่ม" ถ้าจะจัดทีละชิ้น`);
  };
  /** วางเครื่องจักรทีเดียวเป็นแถว (แต่ละตัวเป็นอิสระ ไม่ผูกกลุ่ม → ติ๊กเก้าอี้/เปลี่ยนชนิดทีละตัวได้) */
  const addMachineRow = (h: Extract<HoldSpec, { kind: "item" }> & { rot: number }, at: PlaceSpot) => {
    const ov = h.over; if (!floor || !h.row || !ov) return;
    const made = rowPieces(ov.w ?? 1, ov.d ?? 1, h.row, h.rot, ov.seat).map((p): WhFloorItem => ({ ...p, id: newId(), floor_id: floor.id, kind: h.key, label: "", pos_x: snapTo(at.pos_x + p.pos_x, 0.001), pos_y: snapTo(at.pos_y + p.pos_y, 0.001),
      height: ov.h ?? 1, elev: 0, color: ov.color ?? null, levels: 1, bins: 1, ref: ov.ref ?? null, bin_cfg: ov.seat ? { seat: ov.seat } : null }));
    const name = itemDisplayName(made[0], tr), msg = tr(`วาง${name} ${made.length} ตัว`, `Placed ${made.length} × ${name}`);
    commit((t) => ({ ...t, items: [...t.items, ...made] }), [{ kind: "floor", id: floor.id }], msg);
    toast.undo(msg, undo);
  };
  /** เปลี่ยนชนิดเครื่องที่วางแล้ว (หน้าต่างเลือกเปิดอยู่) */
  const [swapId, setSwapId] = useState<string | null>(null);
  const swapItem = swapId ? floorItems.find((v) => v.id === swapId) : undefined;
  const doSwap = (key: string) => {
    setSwapId(null);
    if (!floor || !swapItem || swapItem.ref === key) return;
    const n = swapMachine(swapItem, key, floorItems, floorRacks, fitParts, area.w, area.d), c = WH_CAT_BY_KEY[key], name = tr(c.th, c.en);
    if (!n) { warn(tr(`ที่ตรงนี้ไม่พอวาง${name} (${c.w} × ${c.d} ม.) ขยับของข้าง ๆ ก่อน`, `Not enough room for ${name} (${c.w} × ${c.d} m). Move nearby items first.`)); return; }
    const msg = tr(`เปลี่ยนเป็น${name}`, `Changed to ${name}`);
    commit((t) => ({ ...t, items: t.items.map((v) => (v.id === n.id ? n : v)) }), [{ kind: "floor", id: floor.id }], msg);
    toast.undo(msg, undo);
  };
  /** ชิ้นทั้งหมดในกลุ่มเดียวกับ id (โหมดจัดผัง) · ไม่ได้อยู่ในกลุ่ม = null */
  const groupIds = (id: string): string[] | null => {
    const it = floorItems.find((v) => v.id === id);
    if (!editable || !it?.grp) return null;
    const ids = floorItems.filter((v) => v.grp === it.grp).map((v) => v.id);
    return ids.length > 1 ? ids : null;
  };
  /** ลาก id นี้ = ย้ายอะไรบ้าง: ที่เลือกไว้หลายชิ้น > ทั้งกลุ่ม > ตัวเดียว */
  const dragIds = (id: string): string[] => (multi.length > 1 && multi.includes(id) ? multi : groupIds(id) ?? [id]);
  const heldBase = (h: HoldSpec) => {
    if (h.kind === "box") { const b = liveBox(h.box.id) ?? h.box; return { w: b.w_cm / 100, d: b.d_cm / 100, h: b.h_cm / 100 }; }
    if (h.kind === "stack") return { w: h.stack.width, d: h.stack.depth, h: Math.max(0.15, stackHeight(boxesOfStack(dataRef.current?.boxes ?? [], h.stack.id)) + 0.05) };
    if (h.kind === "part") { const d = PART_DEFAULT[h.key], sd = hasStyles(h.key) && h.style ? styleDef(h.key, h.style) : null; return { w: sd && h.key !== "wall" ? sd.w : d.w, d: sd?.d ?? d.d, h: h.key === "stairs" ? 1.6 : h.key === "window" ? (sd ? sd.sill + sd.h : 1.4) : h.key === "door" ? (sd?.h ?? 2.1) : 2.4 }; }
    if (h.kind === "item" && h.row) { const ov = h.over; return { ...rowSize(ov?.w ?? 1, ov?.d ?? 1, h.row, ov?.seat), h: ov?.h ?? 1 }; }
    if (h.kind === "item") { const d = ITEM_DEF[h.key], ov = h.over; return { w: Math.min(ov?.w ?? d.w, area.w), d: Math.min(ov?.d ?? d.d, area.d), h: ov?.h ?? d.h }; }
    if (h.kind === "tpl") return { w: Math.min(h.tpl.width, area.w), d: Math.min(h.tpl.depth, area.d), h: 2 };
    if (h.kind === "group") return { w: h.g.w, d: h.g.d, h: h.g.h };
    if (h.kind === "unpark") { const p = parkedHere.find((x) => x.id === h.id); return p ? { w: p.width, d: p.depth, h: p._k === "item" ? p.height : 2 } : { w: 1, d: 1, h: 1 }; }
    return { w: Math.min(3, area.w), d: Math.min(1, area.d), h: 2 };
  };
  const pieceLabel = (p: { _k: "rack" | "item" } & (WhRack | WhFloorItem)) => ("code" in p ? `ชั้นวาง ${p.code}` : `${itemDisplayName(p, tr)}${p.label && p.kind !== "model" ? ` ${p.label}` : ""}`);
  const heldLabel = (h: HoldSpec) => (h.kind === "group" ? `${h.g.label} (${h.g.pieces.length} ชิ้น)` : h.kind === "box" ? `กล่อง ${h.box.code}` : h.kind === "stack" ? `ทั้งกอง ${h.stack.label || ""} (${boxesOfStack(dataRef.current?.boxes ?? [], h.stack.id).length} ใบ)` : h.kind === "part" ? (hasStyles(h.key) && h.style ? styleDef(h.key, h.style).label : PART_KIND_LABEL[h.key]) : h.kind === "item" ? (h.name || ITEM_DEF[h.key].label) : h.kind === "tpl" ? h.tpl.name : h.kind === "unpark" ? (() => { const p = parkedHere.find((x) => x.id === h.id); return p ? `${pieceLabel(p)} (จากที่พัก)` : "จากที่พัก"; })() : "ชั้นวาง");
  const heldFine = useRef(false);   // กด Alt ค้างตอนถือของ = ปัดละเอียด
  /** ของที่ถือ + จุดกลาง (cx, cy) → ที่จะวางจริง (ปัดตามระยะปัด · ประตู/ของติดผนังเกาะผนังใกล้สุด) + วางได้ไหม */
  const heldSpot = (h: HoldSpec & { rot: number }, cx: number, cy: number): { spot: PlaceSpot; ok: boolean; z: number; h: number; hint?: { text: string; ok: boolean } } | null => {
    if (!floor) return null;
    const b = heldBase(h), odd = h.kind !== "box" && h.kind !== "stack" && h.rot % 2 === 1;
    const w = odd ? b.d : b.w, d = odd ? b.w : b.d;
    // วางของเล็กบนโต๊ะ/ชั้น: ช่องกว้างเล็งไม่ตรงผิวโต๊ะ → ใช้ช่องไม่เกิน 25 ซม. · บนพื้น = เกาะเส้นตาราง
    const onTop = h.kind === "item" && !ITEM_DEF[h.key].wall && !ITEM_DEF[h.key].light && floorItems.some((v) => cx > v.pos_x && cx < v.pos_x + v.width && cy > v.pos_y && cy < v.pos_y + v.depth);
    const st = heldFine.current ? FINE_STEP : onTop ? Math.min(snapStep, 0.25) : snapStep;
    const clampTo = (v: number, max: number) => Math.min(Math.max(0, v), Math.max(0, max));
    const box = (): PlaceSpot => ({ pos_x: clampTo(snapTo(cx - w / 2, st), area.w - w), pos_y: clampTo(snapTo(cy - d / 2, st), area.d - d), width: w, depth: d });
    if (h.kind === "box") {
      // กล่องจากรายการ: ไปที่เดียวกับลากในภาพ (ซ้อนบนกอง · ใส่ชั้นวาง · ตั้งกองใหม่)
      const bx = liveBox(h.box.id); if (!bx) return null;
      const t = boxDropTarget(bx, cx - w / 2, cy - d / 2); if (!t) return null;
      const hint = boxTargetHint(bx, t);
      if (t.kind === "stack") {
        const list = boxesOfStack(dataRef.current?.boxes ?? [], t.st.id).filter((x) => x.id !== bx.id);
        return { spot: { pos_x: t.st.pos_x + (t.st.width - w) / 2, pos_y: t.st.pos_y + (t.st.depth - d) / 2, width: w, depth: d }, ok: hint.ok, z: 0.05 + stackHeight(list), h: b.h, hint };
      }
      if (t.kind === "rack") return { spot: box(), ok: true, z: 0, h: b.h, hint };
      return { spot: { pos_x: t.ni.pos_x, pos_y: t.ni.pos_y, width: t.ni.width, depth: t.ni.depth }, ok: t.ok, z: 0, h: b.h, hint };
    }
    if (h.kind === "stack") {
      // ทั้งกอง: ทับ/ใกล้กองอื่น = ย้ายกล่องทั้งหมดไปซ้อนบนกองนั้น (ข้อเสนอ 5) · พื้นว่าง = ย้ายกองมาตรงนี้
      const src = floorItems.find((v) => v.id === h.stack.id); if (!src) return null;
      const all = dataRef.current?.boxes ?? [];
      const list = boxesOfStack(all, src.id);
      const dst = stackTargetFor(w, d, cx - w / 2, cy - d / 2, src.id);
      if (dst) {
        const dl = boxesOfStack(all, dst.id), total = dl.length + list.length, H = stackHeight([...dl, ...list]);
        const ok = total <= 50;
        return { spot: { pos_x: dst.pos_x + (dst.width - w) / 2, pos_y: dst.pos_y + (dst.depth - d) / 2, width: w, depth: d }, ok, z: 0.05 + stackHeight(dl), h: b.h,
          hint: { text: ok ? `ซ้อนทั้ง ${list.length} ใบบน ${dst.label || "กอง"} · รวม ${total} ชั้น สูง ${Math.round(H * 100) / 100} ม.${H > 2.5 ? " (สูงมาก)" : ""}` : "รวมเกิน 50 ใบ ซ้อนไม่ได้", ok } };
      }
      const spot = box();
      const ok = itemFits({ ...src, ...spot }, floorItems, floorRacks, fitParts, area.w, area.d);
      return { spot, ok, z: 0, h: b.h, hint: { text: ok ? `ย้ายกอง ${src.label || ""} มาตรงนี้` : "วางไม่ได้ (ชนของอื่น)", ok } };
    }
    if (h.kind === "part") {
      const part = (sp: PlaceSpot): WhFloorPart => ({ id: "new", floor_id: floor.id, kind: h.key, label: "", pos_x: sp.pos_x, pos_y: sp.pos_y, width: sp.width, depth: sp.depth, style: h.style ?? null });
      if (isOpening(h.key)) {
        const sp = snapOpening(b.w, cx, cy, wallSegments(floorParts, area.w, area.d), 0.1);
        if (!sp) return { spot: box(), ok: false, z: 0, h: b.h };
        const spot: PlaceSpot = { pos_x: sp.pos_x, pos_y: sp.pos_y, width: sp.width, depth: sp.depth };
        return { spot, ok: fitsPart(part(spot)), z: 0, h: b.h };
      }
      const spot = box();
      const clash = stairClash(part(spot)), up = clash && tree && floor ? floorNeighbor(tree, floor.id, 1) : null;
      return { spot, ok: fitsPart(part(spot)), z: 0, h: b.h, ...(clash ? { hint: { text: `ชั้นบน (${up?.name ?? ""}) มี${clash}ตรงช่องบันได — ย้ายของชั้นบนก่อน หรือวางบันไดที่อื่น`, ok: false } } : {}) };
    }
    if (h.kind === "item") {
      const def = ITEM_DEF[h.key], ov = h.over, hh = ov?.h ?? def.h;
      const draft = (sp: PlaceSpot): WhFloorItem => ({ id: "new", floor_id: floor.id, kind: h.key, label: "", pos_x: sp.pos_x, pos_y: sp.pos_y, width: sp.width, depth: sp.depth, height: hh, elev: sp.elev ?? ov?.elev ?? 0, rot: sp.rot ?? 0, color: ov?.color ?? null, levels: ov?.levels ?? def.storage?.levels ?? 1, bins: ov?.bins ?? def.storage?.bins ?? 1, ref: ov?.ref ?? null });
      if (def.wall) {
        // ของติดผนัง: ขนาด/ความสูงติดตั้งจากคลัง (ทีวี 1.4 ม. · แอร์ 2.3 ม. · ป้าย 2.1 ม. ...) · ไม่มี = ค่าเริ่มของชนิด
        const we = ov?.elev ?? def.wall.elev;
        const sp = snapWallItem({ w: b.w, d: b.d }, cx, cy, wallSegments(floorParts, area.w, area.d), 0.1);
        if (!sp) return { spot: box(), ok: false, z: we, h: hh };
        const spot: PlaceSpot = { ...sp, elev: we };
        return { spot, ok: itemFits(draft(spot), floorItems, floorRacks, fitParts, area.w, area.d), z: we, h: hh };
      }
      const spot: PlaceSpot = { ...box(), rot: h.rot % 4 };
      const it = draft(spot);
      spot.elev = def.light ? def.light.elev : itemElevation(it, floorItems, floorZones);   // โคมไฟ = ติดเพดาน · ของร้าน/โมเดล = ความสูงตามคลัง
      return { spot, ok: itemFits({ ...it, elev: spot.elev }, floorItems, floorRacks, fitParts, area.w, area.d), z: spot.elev, h: hh };
    }
    if (h.kind === "group") {
      // ทั้งกลุ่ม (แผนร้านทั้งชุด): ทุกชิ้นต้องอยู่ในพื้นและไม่ชนของเดิม (ชิ้นในกลุ่มชนกันเองได้ เช่น ของบนโต๊ะ)
      const spot = box();
      if (w > area.w + 1e-6 || d > area.d + 1e-6) return { spot, ok: false, z: 0, h: b.h, hint: { text: `กลุ่มนี้ใหญ่กว่าพื้นชั้นนี้ (${w.toFixed(1)}×${d.toFixed(1)} ม.)`, ok: false } };
      const pcs = groupItems(h.g, spot, h.rot, "new");
      const ok = pcs.every((p) => itemFits(p, floorItems, floorRacks, fitParts, area.w, area.d));
      return { spot, ok, z: 0, h: b.h, hint: { text: ok ? `วาง${h.g.label} · ${pcs.length} ชิ้น` : "บางชิ้นในกลุ่มชนของเดิม/ผนัง — ขยับไปที่โล่งกว่านี้", ok } };
    }
    if (h.kind === "unpark") {
      // เอาจากที่พักกลับลงพื้น: ชั้นวาง = เช็กชนแบบชั้นวาง · ตู้/กอง = เช็กแบบวัตถุ (หมุนได้ด้วย R)
      const p = parkedHere.find((x) => x.id === h.id); if (!p) return null;
      const spot = box();
      if (p._k === "rack") return { spot, ok: canPlace({ ...spot, id: p.id }, [...groundRacks, ...blockers], area.w, area.d), z: 0, h: b.h };
      const { _k: _x, ...item } = p;
      const it: WhFloorItem = { ...item, ...spot, parked: false, rot: (item.rot + h.rot) % 4 };
      spot.rot = it.rot; spot.elev = itemElevation(it, floorItems, floorZones);
      return { spot, ok: itemFits({ ...it, elev: spot.elev }, floorItems, floorRacks, fitParts, area.w, area.d), z: spot.elev, h: b.h };
    }
    const spot = box();
    return { spot, ok: canPlace(spot, [...groundRacks, ...blockers], area.w, area.d), z: 0, h: b.h };
  };
  const placeAt = (cx: number, cy: number, fine = false) => {
    heldFine.current = fine;
    const h = heldRef.current; if (!h) return null;
    const r = heldSpot(h, cx, cy); if (!r) return null;
    return { rect: { x: r.spot.pos_x, y: r.spot.pos_y, w: r.spot.width, d: r.spot.depth }, ok: r.ok, z: r.z, h: r.h };
  };
  /** วางของที่ถือ ณ จุดนี้ · keep (Shift) = ถือต่อวางชิ้นถัดไป · วางแล้ว Ctrl+Z ย้อนได้ */
  const placeHeld = (cx: number, cy: number, keep: boolean) => {
    const h = heldRef.current; if (!h) return;
    const r = heldSpot(h, cx, cy);
    if (!r || !r.ok) { if (r) noteDoor([r.spot]); warn(r?.hint && !r.hint.ok ? r.hint.text : "ตรงนี้วางไม่ได้ (ชนของอื่น / นอกพื้น / ไม่ติดผนัง) — ย้ายไปจุดที่เงาเป็นสีเขียว"); return; }
    if (h.kind === "box") {
      const b = heldBase(h);
      setHeld(null); setBoxHint(null);
      void dropBox(h.box.id, cx - b.w / 2, cy - b.d / 2);
      return;
    }
    if (h.kind === "stack") {
      const src = floorItems.find((v) => v.id === h.stack.id);
      setHeld(null); setBoxHint(null);
      if (!src) return;
      const dst = stackTargetFor(src.width, src.depth, cx - src.width / 2, cy - src.depth / 2, src.id);
      if (dst) void mergeStack(src, dst);
      else api.updateItem(src.id, { pos_x: r.spot.pos_x, pos_y: r.spot.pos_y }, `ย้ายกอง ${src.label || ""}`);
      return;
    }
    if (h.kind === "unpark") { unparkAt(h.id, r.spot); setHeld(null); return; }
    if (h.kind === "part") api.addPart(h.key, r.spot, h.style);
    else if (h.kind === "item" && h.row) addMachineRow(h, r.spot);
    else if (h.kind === "item") api.addItem(h.key, r.spot, h.over);
    else if (h.kind === "group") addGroup(h.g, r.spot, h.rot);
    else if (h.kind === "tpl") api.addFromTemplate(h.tpl, r.spot);
    else api.addRack(r.spot);
    // วางเสร็จไม่เด้งไปแผงแก้ชิ้นที่เลือก — อยากแก้ค่อยคลิกชิ้นนั้นเอง (แบบ The Sims · เจ้าของขอ 2026-12-18)
    setMulti([]); setSel(null);
    if (!keep) setHeld(null);
  };
  const rotateHeld = () => setHeld((h) => (h ? { ...h, rot: (h.rot + 1) % 4 } : h));
  // ออกจากโหมดจัดผัง / เปลี่ยนชั้น = เลิกถือ
  useEffect(() => { setHeld(null); placeAtRef.current = null; }, [editable, nav.level, floor?.id]);
  useEffect(() => { if (!held) setBoxHint(null); }, [held]);
  /** ถือของ: เงาย้าย → ป้ายบอกปลายทาง (กล่อง/ทั้งกอง) */
  const onHeldMove = (x: number, y: number) => {
    placeAtRef.current = { x, y };
    const h = heldRef.current;
    if (h && (h.kind === "box" || h.kind === "stack")) setBoxHint(heldSpot(h, x, y)?.hint ?? null);
  };
  /** ย้ายกล่องหลายใบไปซ้อนบนกอง stackId ตามลำดับ (ล่าง→บน) · วาดก่อนรอเซิร์ฟเวอร์ · คืน false ถ้าไม่สำเร็จ */
  const moveBoxesTo = async (list: WhBox[], stackId: string): Promise<boolean> => {
    const cur = dataRef.current?.boxes ?? [];
    const ids = new Set(list.map((b) => b.id));
    let top = cur.filter((b) => b.stack_id === stackId && !ids.has(b.id)).reduce((m, b) => Math.max(m, b.layer), 0);
    const patch = new Map(list.map((b) => [b.id, { stack_id: stackId, rack_id: null, level: null, bin: null, layer: ++top } as Partial<WhBox>]));
    for (const [id, pt] of patch) boxPending.current.set(id, pt);
    setBoxes((l) => l.map((b) => (patch.has(b.id) ? { ...b, ...patch.get(b.id) } : b)));
    try {
      await flushNow(); await gate.current;
      for (const b of list) await post({ action: "move_box", id: b.id, stack_id: stackId });
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ย้ายกล่องไม่ได้"); return false; }
    finally { for (const id of ids) boxPending.current.delete(id); await load(true); }
  };
  /** ย้ายทั้งกอง src ไปซ้อนบน dst (ข้อเสนอ 5) · เก็บกอง src · Ctrl+Z / ปุ่มย้อนกลับ = คืนกอง + กล่องกลับที่เดิม */
  const mergeStack = async (src: WhFloorItem, dst: WhFloorItem) => {
    const list = boxesOfStack(dataRef.current?.boxes ?? [], src.id);
    if (!list.length) return;
    commit((t) => ({ ...t, items: t.items.filter((v) => v.id !== src.id) }), [{ kind: "floor", id: src.floor_id }], `ย้ายทั้งกอง ${src.label || ""} ไปซ้อนบน ${dst.label || ""}`,
      { undo: () => void moveBoxesTo(list, src.id), redo: () => void moveBoxesTo(list, dst.id) });
    setMulti([]); setSel({ kind: "item", id: dst.id });
    const ok = await moveBoxesTo(list, dst.id);
    if (!ok) { if (!(dataRef.current?.items ?? []).some((v) => v.id === src.id)) commit((t) => ({ ...t, items: [...t.items, src] }), [{ kind: "floor", id: src.floor_id }], `คืนกอง ${src.label || ""}`); return; }
    toast.undo(`ย้าย ${list.length} กล่องไปซ้อนบน ${dst.label || "กอง"} แล้ว`, undo);
  };
  const heldKeyStr = held ? holdKey(held) : null;
  const stageModel = useMemo(() => {
    if (!model || !held || !editable || nav.level !== "floor") return model;
    const b = heldBase(held);
    return { ...model, placing: { w: held.rot % 2 ? b.d : b.w, d: held.rot % 2 ? b.w : b.d, h: b.h, at: placeAtRef.current ?? undefined } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, held, editable, nav.level]);
  /** พื้นที่หน้าประตูของชั้นนี้ (แดงตอนลาก/ถือของ/เพิ่งวางไม่ลง) */
  const swings = floor && nav.level === "floor" && editable && !preview ? structureBlockers(floorParts.filter((p) => p.kind === "door" || p.kind === "wall"), area.w, area.d).filter((b) => b.id.startsWith("swing:")) : [];
  const keepKey = JSON.stringify(swings.map((b) => [b.id.slice(6), b.pos_x, b.pos_y, b.width, b.depth]));
  const keepOut = useMemo(() => (JSON.parse(keepKey) as [string, number, number, number, number][]).map(([id, x, y, w, d]) => ({ id, x, y, w, d, label: tr("ประตู ต้องเว้นว่าง", "Door · keep clear") })), [keepKey]);
  /** วางไม่ลงเพราะติดหน้าประตู (ลากปล่อย/ลูกศร/ถือวาง) → แถบ "ให้ประตูเปิดอีกฝั่ง" · ประตูเปลี่ยนจนไม่ติดแล้ว = หายเอง */
  const [doorHit, setDoorHit] = useState<{ door: string; rect: { pos_x: number; pos_y: number; width: number; depth: number } } | null>(null);
  const doorStuck = doorHit && swings.some((b) => b.id === `swing:${doorHit.door}` && rectsOverlap(b, doorHit.rect)) ? floorParts.find((p) => p.id === doorHit.door) ?? null : null;
  const noteDoor = (rects: { pos_x: number; pos_y: number; width: number; depth: number }[], skip: string[] = []) => {
    for (const rect of rects) { const b = swings.find((v) => !skip.includes(v.id.slice(6)) && rectsOverlap(v, rect)); if (b) { setDoorHit({ door: b.id.slice(6), rect }); return; } }
    setDoorHit(null);
  };
  /** ชิ้นที่กำลังย้าย (ทั้งกลุ่ม) ถ้าไปตามระยะ dx, dy */
  const movedRects = (ids: string[], dx: number, dy: number) => [...floorRacks, ...floorItems].filter((v) => ids.includes(v.id)).map((v) => ({ pos_x: v.pos_x + dx, pos_y: v.pos_y + dy, width: v.width, depth: v.depth }));
  const onDropBlocked = (id: string, x: number, y: number) => {
    const me = [...floorRacks, ...floorItems].find((v) => v.id === id); if (!me || nav.level !== "floor") return;
    const ids = dragIds(id); noteDoor(movedRects(ids, x - me.pos_x, y - me.pos_y), ids);
  };
  const flipStuckDoor = () => {
    if (!doorStuck || !doorHit) return;
    const swing = flipDoorSwing(doorStuck, doorHit.rect, floorParts, solidForParts, area.w, area.d);
    if (!swing) { warn(tr("อีกฝั่งของประตูมีของขวางอยู่ — ย้ายของฝั่งนั้นก่อน", "Something is on the other side of the door. Move it first.")); return; }
    const label = tr("ให้ประตูเปิดอีกฝั่ง", "Open the door the other way");
    api.updatePart(doorStuck.id, { swing }, label);
    setDoorHit(null);
    toast.undo(tr("ประตูเปิดอีกฝั่งแล้ว — วางของตรงนั้นได้เลย", "The door now opens the other way. You can place it there."), undo);
  };
  /** แถบล่างของภาพ + แถบ "ติดที่เปิดประตู" (อยู่ล่างกลาง — มุมขวาบนถูกแผงแก้ชิ้นบัง) */
  const withDoorBar = (bar: ReactNode): ReactNode => (doorStuck ? <>
                    <div role="status" className="flex w-max max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2 py-1.5 text-xs text-slate-700 shadow-sm">
                      <span className="font-medium text-red-700">{tr("ติดที่เปิดประตู วางตรงนี้ไม่ได้", "Blocked by a door opening")}</span>
                      {!isSlidingDoor(doorStuck) && <button type="button" onClick={flipStuckDoor} className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-white hover:bg-blue-700"><Icon name="refresh" />{tr("ให้ประตูเปิดอีกฝั่ง", "Open the door the other way")}</button>}
                      <button type="button" onClick={() => setDoorHit(null)} aria-label={tr("ปิด", "Close")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50"><Icon name="x" /></button>
                    </div>
    {bar}</> : bar);
  useEffect(() => { setDoorHit(null); }, [editable, nav.level, floor?.id, held]);
  /** ภาพที่ส่งเข้าฉาก = ผัง + คุณภาพ + แสง + แผนที่ความสว่าง */
  const shownModel = useMemo(() => {
    const m = stageModel ?? model;
    if (!m) return m;
    // แดดจริง + ป้ายทิศเหนือ (ภาพรวมสาขา/ตึก · รอบ ④)
    const outdoor = nav.level !== "floor" && !!site;
    const nDeg = site?.north_deg ?? 0;
    const os = outdoor && sunOn ? { dir: outdoorSun(lightP.hour, lightP.month, lightP.day, nDeg).dir } : undefined;
    let labels = m.labels;
    if (outdoor && (sunOn || nDeg)) {
      const v = northVec(nDeg), r = Math.max(m.area.w, m.area.d) / 2 + 1.5;
      labels = [...labels, { text: "▲ ทิศเหนือ", x: m.area.w / 2 + v.x * r, y: m.area.d / 2 + v.y * r, z: 0.4, size: 0.7, color: "#A32D2D" }];
    }
    const grid = editable ? { gridStep: nav.level === "floor" ? snapStep : Math.max(0.5, snapStep), drawCell: nav.level === "floor" && drawShape.aim === "cell" ? { w: building?.width ?? 0, d: building?.depth ?? 0 } : null, fineStep: nav.level === "floor" ? FINE_STEP : undefined, keepOut: keepOut ?? undefined, keepOutOn: !!doorStuck } : {};
    return { ...m, ...grid, labels, quality, lighting: lightCalc?.sc ?? null, heat: lightCalc?.heat ?? null, outdoorSun: os };
  }, [stageModel, model, quality, lightCalc, nav.level, site, sunOn, lightP.hour, lightP.month, lightP.day, editable, snapStep, keepOut, doorStuck, drawShape.aim, building?.width, building?.depth]);
  const LAMP_LIMIT: Record<StageQuality, number> = { low: 10, mid: 20, high: 32 };

  // แผงขวา: ลากเส้นแบ่งปรับกว้าง (ของกลาง SplitHandle · จำต่อคน) + พับเก็บได้ · มือถือ: ลากขีดใต้ภาพปรับสูงภาพ
  const panelSplit = useSplitWidth("warehouse3d_panel", { min: 260, reserve: 480 });
  // ภาพผังสูงเต็มจอที่เหลือ (เจ้าของขอ 2026-12-18): วัดว่าตัวผังเริ่มที่ความสูงเท่าไหร่ของหน้า แล้วให้สูงถึงขอบล่างจอ
  const [stageTop, setStageTop] = useState<number | null>(null);
  useEffect(() => {
    let raf = 0;
    const measure = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const el = panelSplit.containerRef.current; if (!el) return; const t = Math.round(el.getBoundingClientRect().top + window.scrollY); setStageTop((v) => (v === t ? v : t)); }); };
    measure();
    const ro = new ResizeObserver(measure);
    if (rootRef.current) ro.observe(rootRef.current);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("resize", measure); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [panelFolded, setPanelFolded] = useUserPref<boolean>("warehouse3d_panel_folded", false, (v) => (typeof v === "boolean" ? v : null));
  // แผงข้างพับได้แบบหน้าเวกเตอร์ (2026-12-11 · ของกลาง components/side-dock): ลำดับ/โชว์/กาง จำต่อคน · ย่อเป็นแถบไอคอน = ค่าพับแผงเดิม
  const [dockPref, setDockPref] = useUserPref<SideDockLayout<WhDockId>>("warehouse3d_dock", WH_DOCK_DEFAULT, (r) => parseWhDock(r));
  // เลือกชิ้นในฉาก = เปิดเมนู "แก้ชิ้นนี้" เมนูเดียวแทนเมนูที่เปิดอยู่ (ข้อเสนอ 3) · ไม่จำเป็นเมนูล่าสุด — เลิกเลือกแล้วกลับเมนูเดิม
  const [selAuto, setSelAuto] = useState(false);
  useEffect(() => { setSelAuto(!!sel && editable); }, [sel?.kind, sel?.id, editable]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dockLayout = useMemo(() => ({ ...dockPref, icons: false, active: selAuto && sel ? "sel" as const : dockPref.active ?? null }), [dockPref, selAuto, sel]);
  useEffect(() => { setSpeedOpen(dockLayout.active === "speed"); }, [dockLayout.active]);
  const setDockLayout = (l: SideDockLayout<WhDockId>) => {
    const auto = selAuto && !!sel && l.active === "sel";   // ยังเปิด "แก้ชิ้นนี้" จากการเลือกอยู่ → จำเมนูเดิมไว้
    if (!auto) setSelAuto(false);
    setDockPref({ ...l, icons: false, active: auto ? dockPref.active ?? null : l.active ?? null });
  };
  const [stageH, setStageH] = useState<number | null>(null);
  useEffect(() => { try { const v = Number(window.localStorage.getItem("wh3d.stageH")); if (v >= 200) setStageH(v); } catch { /* ไม่เป็นไร */ } }, []);
  const stageGrip = (e: { currentTarget: HTMLDivElement; clientY: number; pointerId: number }) => {
    const el = e.currentTarget; const y0 = e.clientY;
    const h0 = stageH ?? Math.round(window.innerHeight * 0.52);
    try { el.setPointerCapture(e.pointerId); } catch { /* ไม่เป็นไร */ }
    let last = h0;
    const mv = (ev: PointerEvent) => { last = Math.round(Math.min(window.innerHeight * 0.85, Math.max(200, h0 + ev.clientY - y0))); setStageH(last); };
    const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); try { window.localStorage.setItem("wh3d.stageH", String(last)); } catch { /* ไม่เป็นไร */ } };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
  };
  /** เตือนวางของในโซนห้ามเข้า (ข้อเสนอ 1 · ไม่บล็อก) */
  const warnNogo = (r: { pos_x: number; pos_y: number; width: number; depth: number }) => { const z = nogoHits(r, floorZones); if (z.length) toast.warning(`วางในโซนห้ามเข้า "${z[0].label || "ห้ามเข้า"}" — ตรวจดูอีกครั้ง`); };
  /** โครงอาคารที่ตั้งอิสระ (เสา/บันได) = เลือกเป็นกลุ่ม ย้าย/ลบพร้อมของอื่นได้ · ประตู/หน้าต่าง/ผนังผูกกับผนัง = ทีละชิ้น */
  const groupPart = (v: WhFloorPart) => v.kind === "column" || v.kind === "stairs";
  /** ตัวที่เลือกอยู่ทั้งหมด (ชั้นวาง/โซนพื้นในชั้นนี้) */
  const selectedIds = multi.length ? multi : sel && (sel.kind === "rack" || sel.kind === "zone" || sel.kind === "item") ? [sel.id] : [];
  /** เลือกหลายชิ้นได้: ชั้นวาง (ไม่อยู่ที่พัก) · โซนพื้น · วัตถุที่ไม่ติดผนัง (ข้อเสนอ 2) */
  const multiOk = (id: string) => floorRacks.some((v) => v.id === id) || floorZones.some((v) => v.id === id) || floorItems.some((v) => v.id === id && !ITEM_DEF[v.kind].wall) || floorParts.some((v) => v.id === id && groupPart(v));
  const kindOf = (id: string): "rack" | "zone" | "item" | "part" => (floorRacks.some((v) => v.id === id) ? "rack" : floorZones.some((v) => v.id === id) ? "zone" : floorParts.some((v) => v.id === id) ? "part" : "item");
  /** ชุดที่เลือกอยู่ตอนนี้ (รวมเสา/บันไดที่เลือกเดี่ยวอยู่ — Shift+คลิกตัวถัดไปจะได้ทั้งคู่) */
  const pickedNow = () => [...selectedIds, ...(sel?.kind === "part" ? [sel.id] : [])].filter(multiOk);
  /** ตั้งชุดที่เลือก: 1 ชิ้น = เลือกเดี่ยว (แผงแก้ชิ้นนั้น) · หลายชิ้น = กลุ่ม */
  const setPicked = (ids: string[]) => {
    if (ids.length <= 1) { setMulti([]); setSel(ids[0] ? { kind: kindOf(ids[0]), id: ids[0] } : null); }
    else { setMulti(ids); setSel(null); }
  };
  /** ตีกรอบเลือก (ลากซ้ายบนที่ว่าง · Shift = เพิ่ม · Ctrl = เอาออก) */
  const onBoxSelect = (ids: string[], mode: "replace" | "add" | "remove") => {
    if (!editable || nav.level !== "floor") return;
    const got = ids.filter(multiOk);
    const cur = pickedNow();
    const next = mode === "replace" ? got : mode === "add" ? [...new Set([...cur, ...got])] : cur.filter((x) => !got.includes(x));
    setPicked(next);
    if (mode === "replace" && !got.length) return;
    if (next.length > 1) toast.info(`เลือก ${next.length} ชิ้น — ลากชิ้นใดชิ้นหนึ่งเพื่อย้ายทั้งกลุ่ม · ลูกศรขยับ · Delete ลบ`);
  };

  // ── ให้คนไปอยู่ที่ / เอาออก / ทั้งแผนก / หน้าตา ──
  const staffOf = (id: string) => staff?.people.find((p) => p.id === id);
  const nameOf = (id: string) => { const p = staffOf(id); return p ? personLabel(p) : tr("พนักงานเดิม", "Former staff"); };
  const placeOf = (id: string): PersonPlace | null => {
    const it = seats.get(id)?.item; if (!it || !tree) return null;
    const f = tree.floors.find((x) => x.id === it.floor_id), b = tree.buildings.find((x) => x.id === f?.building_id);
    return { floorId: it.floor_id, itemId: it.id, text: `${[b?.name, f?.name].filter(Boolean).join(" ")} · ${itemDisplayName(it, tr)}${it.label ? ` ${it.label}` : ""}${it.parked ? tr(" (อยู่ที่พัก)", " (parked)") : ""}` };
  };
  /** แก้คนในผัง 1 ครั้ง (ย้อนกลับ/บันทึกใช้ทางเดียวกับแก้ผัง) · false = ถูกกันไว้ (ล็อกหมวด/ร่างผัง) */
  const commitSeats = (items: WhFloorItem[], floors: string[], label: string) => {
    const d0 = dataRef.current;
    commit((t) => ({ ...t, items }), floors.map((id): Target => ({ kind: "floor", id })), label);
    return dataRef.current !== d0;
  };
  /** ย้ายจุด/เปลี่ยนท่า/หมุนตัว ของคนที่เลือก */
  const moveMan = (personId: string, patch: { s?: string; p?: "sit" | "stand"; f?: number }, label: string) => {
    const r = editable ? setWhoAt(dataRef.current?.items ?? [], personId, patch, spotOk) : null;
    return !!r && commitSeats(r.items, [r.floor], label);
  };
  const seatAt = (personId: string, itemId: string) => {
    const all = dataRef.current?.items ?? [], it = all.find((x) => x.id === itemId); if (!it || !editable) return;
    if (!canSeat(it) || it.parked) { toast.info(tr("ชิ้นนี้ให้คนมาอยู่ไม่ได้ เลือกจักร เครื่อง หรือโต๊ะ", "People can't be placed here. Pick a machine or table.")); return; }
    const r = seatPerson(all, personId, itemId, spotOk); setArmed(null); if (hasSpots(it)) { setMulti([]); setSel(null); setMan(personId); } if (!r) return;
    const who = nameOf(personId), at = itemDisplayName(it, tr);
    if (!commitSeats(r.items, r.floors, tr(`ให้${who}อยู่ที่${at}`, `Place ${who} at ${at}`))) return;
    if (!staffPref.show) setStaffPref({ ...staffPref, show: true });
    toast.undo(`${r.moved ? tr(`ย้าย${who}มาที่${at}แล้ว`, `Moved ${who} to ${at}`) : tr(`${who}อยู่ที่${at}แล้ว`, `${who} is now at ${at}`)}${r.out.length ? tr(` · ${r.out.map(nameOf).join(", ")} ยังไม่มีที่`, ` · ${r.out.map(nameOf).join(", ")} has no place now`) : ""}`, undo);
  };
  const removeStaff = (personId: string) => {
    const r = unseat(dataRef.current?.items ?? [], [personId], spotOk); if (!editable || !r.floors.length) return;
    if (commitSeats(r.items, r.floors, tr(`เอา${nameOf(personId)}ออกจากที่`, `Remove ${nameOf(personId)} from place`))) toast.undo(tr(`เอา${nameOf(personId)}ออกแล้ว`, `Removed ${nameOf(personId)}`), undo);
  };
  const seatable = (id: string) => { const x = data?.items.find((v) => v.id === id); return !!x && x.floor_id === floor?.id && !x.parked && canSeat(x); };
  const selSeats = editable ? selectedIds.filter(seatable) : [];
  const fillStaff = (ids: string[], deptId: string) => {
    if (!floor || !editable || !data) return;
    const r = fillSeats(data.items, floor.id, ids, { only: selSeats, zones: data.zones.filter((z) => z.floor_id === floor.id && z.department_id === deptId) });
    if (!r.placed) { toast.warning(selSeats.length ? tr("ชิ้นที่เลือกมีคนเต็มแล้ว", "The selected pieces are full") : tr("ชั้นนี้ไม่มีจักรหรือโต๊ะว่าง", "No free machine or table on this floor")); return; }
    if (commitSeats(r.items, [floor.id], tr(`วางทั้งแผนก ${r.placed} คน`, `Place department (${r.placed})`)))
      toast.undo(`${tr(`วางแล้ว ${r.placed} คน`, `Placed ${r.placed}`)}${r.left ? tr(` · อีก ${r.left} คนที่ว่างไม่พอ`, ` · ${r.left} left, no free places`) : ""}`, undo);
  };
  const changeLook = async (p: WhPerson, look: PersonLook | "random" | null, quiet = false) => {
    setBusyLook(p.id);
    try {
      const res = await apiFetch("/api/inventory/layout/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, look }) });
      const j = (await res.json()) as { look: PersonLook; picked: boolean; prev: PersonLook | null; error?: string };
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      setStaff((s) => s && { ...s, people: s.people.map((x) => (x.id === p.id ? { ...x, look: j.look, picked: j.picked, own: j.picked ? null : x.own } : x)) });
      if (!j.picked) void loadStaff();   // กลับแบบเดิม = อาจมีตัวที่เจ้าตัวแต่งไว้
      if (!quiet) toast.undo(tr(`เปลี่ยนหน้าตา${personLabel(p)}แล้ว`, `Changed ${personLabel(p)}'s look`), () => void changeLook(p, j.prev, true));
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusyLook(null); }
  };
  /** ไปหาคน: เปลี่ยนชั้นให้ แล้วเลื่อนกล้องไปที่ของเขา */
  const focusRef = useRef<string | null>(null);
  const gotoStaff = (id: string) => {
    const at = placeOf(id); if (!at) return;
    setWhereOpen(false); if (floor?.id !== at.floorId) goFloor(at.floorId);
    setSearchHits([at.itemId]); focusRef.current = at.itemId;
    if (!staffPref.show) setStaffPref({ ...staffPref, show: true });
  };
  useEffect(() => {
    const id = focusRef.current, it = id ? data?.items.find((x) => x.id === id) : undefined;
    if (!it || it.floor_id !== floor?.id || !model) return;
    focusRef.current = null;
    const raf = requestAnimationFrame(() => stageApi.current?.focusOn(it.pos_x + it.width / 2, it.pos_y + it.depth / 2, 5));
    return () => cancelAnimationFrame(raf);
  }, [model]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPick = (p: string | null, mods: { shift: boolean }) => {
    const k0 = parsePick(p), at = k0?.kind === "person" ? seats.get(k0.id)?.item : undefined;
    if (k0?.kind === "spot") { if (man) moveMan(man, { s: k0.spot }, tr(`ย้ายจุดของ${nameOf(man)}`, `Move ${nameOf(man)}'s spot`)); return; }
    // กดตัวคน = เลือกคนนั้น · กำลังหยิบคนอื่นอยู่/เลือกหลายชิ้น = เหมือนกดเครื่อง/โต๊ะของเขา
    if (k0?.kind === "person" && !armed && !(editable && (mods.shift || pickMany || tool !== "select"))) { setMulti([]); setSel(null); setMan(man === k0.id && !editable ? null : k0.id); return; }
    const k = k0?.kind === "person" ? parsePick(at ? `i:${at.id}` : null) : k0;
    setMan(null);
    if (armed && editable && nav.level === "floor") { if (k?.kind === "item") seatAt(armed, k.id); else if (k) toast.info(tr("กดที่จักรหรือโต๊ะ · Esc = ยกเลิก", "Press a machine or table · Esc = cancel")); return; }
    if (editable && tool === "wallpaint" && nav.level === "floor" && floor && tree) { if (k) paintWallAt(k); return; }
    if (!k) { if (!mods.shift && !pickMany) clearSel(); setPeek(null); return; }
    if (nav.level === "site" && (k.kind === "building" || k.kind === "bfloor")) {
      const bId = k.kind === "building" ? k.id : tree?.floors.find((f) => f.id === k.id)?.building_id;
      if (!bId) return;
      if (editable) { setSel({ kind: "building", id: bId }); return; }
      // ข้อเสนอ 6: แตะผนังชั้น = เปิดดูข้างใน (ชั้นบนยกออก) · แตะชั้นเดิมอีกครั้ง = เข้าไปผังชั้นนั้น · แตะหลังคา = ดูทั้งตึก
      if (k.kind === "bfloor") { if (peek === k.id) goFloor(k.id); else setPeek(k.id); return; }
      goBuilding(bId); return;
    }
    if (nav.level === "site" && k.kind === "decor") { if (editable) setSel({ kind: "decor", id: k.id }); return; }
    if (nav.level === "building" && k.kind === "floor") { goFloor(k.id); return; }
    if (nav.level === "floor" && k.kind === "box") { setMulti([]); setSel({ kind: "box", id: k.id }); return; }
    // ช่องบันไดจากชั้นล่าง (รอบ ②): ดูของ = ไปชั้นล่าง · จัดผัง = บอกว่าแก้ที่ชั้นล่าง
    if (nav.level === "floor" && k.kind === "stairgo") {
      const f = tree?.floors.find((x) => x.id === k.id);
      if (!editable) { goFloor(k.id); return; }
      toast.info(`ช่องบันไดมาจากบันไดชั้น ${f?.name ?? "ล่าง"} — ย้าย/ลบที่ชั้นนั้น แล้วช่องนี้ตามเอง`); return;
    }
    if (nav.level === "floor" && k.kind === "item") {
      const it = floorItems.find((x) => x.id === k.id);
      // ชั้นเลื่อน (โหมดดูของ): แตะตู้ = เลื่อนเปิดช่องหน้าตู้นั้น
      if (!editable && it?.kind === "mobile_shelf" && k.unit != null) { const u = k.unit; setMobileGap((g) => ({ ...g, [it.id]: g[it.id] === u ? u + 1 : u })); }
      if (editable && (mods.shift || pickMany) && it && !ITEM_DEF[it.kind].wall && !parkedHere.some((x) => x.id === k.id)) {
        const cur = pickedNow();
        setPicked(cur.includes(k.id) ? cur.filter((x) => x !== k.id) : [...cur, k.id]);
        return;
      }
      const g = groupIds(k.id);
      if (g) { setSel(null); setMulti(g); return; }   // แตะชิ้นในกลุ่ม = เลือกทั้งกลุ่ม
      // ตู้/ล็อกเกอร์ที่เก็บของได้ (โหมดดูของ · ไม่รวมชั้นเลื่อน ที่แตะเพื่อเลื่อนเปิด) = ป๊อปสถานะนับเหมือนชั้นวาง
      if (!editable && it && it.kind !== "mobile_shelf" && isStorageItem(it) && !(sel?.kind === "item" && sel.id === k.id)) setRackPop(k.id);
      // กล่องอะไหล่ (โหมดดูของ): แตะกล่อง = เลือกช่องนั้นเลย (เหมือนช่องบนชั้นวาง)
      setMulti([]); setSel(!editable && k.level && k.bin ? { kind: "item", id: k.id, level: k.level, bin: k.bin } : { kind: "item", id: k.id });
      return;
    }
    if (nav.level === "floor" && k.kind === "part") {
      if (!editable) {
        // ดูของ: แตะบันได = ขึ้นไปชั้นบน (ถ้ามี)
        const pt = floorParts.find((v) => v.id === k.id), up = pt?.kind === "stairs" && tree && floor ? floorNeighbor(tree, floor.id, 1) : null;
        if (up) goFloor(up.id);
        return;
      }
      // เสา/บันได เลือกเป็นกลุ่มได้ (Shift+คลิก / ปุ่มเลือกหลายตัว) — ย้าย/ลบพร้อมกัน
      const pt = floorParts.find((v) => v.id === k.id);
      if ((mods.shift || pickMany) && pt && groupPart(pt)) { const cur = pickedNow(); setPicked(cur.includes(k.id) ? cur.filter((x) => x !== k.id) : [...cur, k.id]); return; }
      setMulti([]); setSel({ kind: "part", id: k.id }); return;
    }
    if (nav.level === "floor" && (k.kind === "rack" || k.kind === "zone")) {
      // Shift+คลิก (หรือเปิดปุ่มเลือกหลายตัว) = เพิ่ม/เอาออกจากกลุ่ม
      if (editable && (mods.shift || pickMany) && !parkedHere.some((x) => x.id === k.id)) {
        const cur = pickedNow();
        setPicked(cur.includes(k.id) ? cur.filter((x) => x !== k.id) : [...cur, k.id]);
        return;
      }
      setMulti([]);
      // ดูของ: แตะชั้นวางตัวใหม่ = ป๊อปสถานะนับ (แตะช่องอื่นในชั้นวางเดิม = เลือกช่องตามเดิม ไม่ป๊อปซ้ำ)
      if (k.kind === "rack" && !editable && !(sel?.kind === "rack" && sel.id === k.id)) setRackPop(k.id);
      if (k.kind === "rack") setSel({ kind: "rack", id: k.id, level: editable ? undefined : k.level, bin: editable ? undefined : k.bin });
      else setSel({ kind: "zone", id: k.id });
    }
  };

  // ── ที่พักชั้นวาง (2026-12-04 · แบบ A): ลากชั้นวาง/ตู้/กองกล่องออกไปพักข้างตึก แล้วลากกลับ · ไม่ลบ ของในช่อง/กล่องยังผูกอยู่ ──
  /** ชิ้นที่พักได้ (ชั้นวาง หรือวัตถุที่ไม่ติดผนัง/ไม่ใช่ตัวกั้น/ไม่ใช่ของชิ้นเล็ก) · คืนชิ้นจริง (pos ของตัวที่พัก = นับจากมุมที่พัก) */
  const parkable = (id: string): ({ _k: "rack" } & WhRack) | ({ _k: "item" } & WhFloorItem) | null => {
    const r = floorRacksAll.find((v) => v.id === id); if (r) return { ...r, _k: "rack" };
    const it = floorItemsAll.find((v) => v.id === id);
    return it && canParkItem(it) ? { ...it, _k: "item" } : null;
  };
  const relParked = (exceptId?: string) => parkedHere.filter((x) => x.id !== exceptId).map((x) => ({ id: x.id, pos_x: x.pos_x, pos_y: x.pos_y, width: x.width, depth: x.depth }));
  const setPiece = (id: string, patch: Partial<WhRack> & Partial<WhFloorItem>, label: string) => {
    if (!floor) return;
    commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? { ...v, ...patch } as WhRack : v)), items: t.items.map((v) => (v.id === id ? { ...v, ...patch } as WhFloorItem : v)) }), [{ kind: "floor", id: floor.id }], label);
  };
  /** ย้ายไปที่พัก (ปุ่มในแถบที่พัก · มือถือ) — หาที่ว่างในที่พักให้เอง */
  const parkPiece = (id: string) => {
    const p = parkable(id); if (!p || !floor) { warn("ชิ้นนี้ย้ายไปที่พักไม่ได้ (ของติดผนัง/ตัวกั้น/ของชิ้นเล็ก)"); return; }
    if (p.parked) return;
    const s = parkSpot(p.width, p.depth, relParked(id), area.w, area.d);
    setPiece(id, { parked: true, pos_x: s.x, pos_y: s.y }, `ย้าย${pieceLabel(p)}ไปที่พัก`);
    setMulti([]); setSel({ kind: p._k, id });
    const n = goodsIn(id);
    toast.undo(`ย้าย${pieceLabel(p)}ไปที่พักแล้ว${n ? ` · ของข้างใน ${n} รายการยังอยู่ครบ` : ""}`, undo);
  };
  // ── ระบบแสง: สวิตช์ (โซนไฟ) — เปลี่ยนชื่อ/ลบ = แก้ light_zone ของโคมในชั้นนี้ ผ่านประวัติย้อนกลับ + บันทึกแบบเดิม ──
  const renameLightZone = (from: string, to: string) => {
    const name = to.trim().slice(0, 30);
    if (!floor || !editable || !name || name === from) return;
    if (floorItems.some((x) => isLamp(x) && (x.light_zone ?? "") === name)) { warn(tr(`มีสวิตช์ชื่อ "${name}" แล้ว`, `A switch named "${name}" already exists`)); return; }
    const fid = floor.id;
    commit((t) => ({ ...t, items: t.items.map((v) => (v.floor_id === fid && isLamp(v) && (v.light_zone ?? "") === from ? { ...v, light_zone: name } : v)) }), [{ kind: "floor", id: fid }], tr(`เปลี่ยนชื่อสวิตช์ ${from} เป็น ${name}`, `Rename switch ${from} to ${name}`));
    const off = lightOffMap[fid] ?? [];
    if (off.includes(from)) setLightOffMap({ ...lightOffMap, [fid]: off.map((z) => (z === from ? name : z)) });
  };
  const deleteLightZone = (zone: string) => {
    if (!floor || !editable || !zone) return;
    const fid = floor.id;
    const n = floorItems.filter((x) => isLamp(x) && (x.light_zone ?? "") === zone).length;
    commit((t) => ({ ...t, items: t.items.map((v) => (v.floor_id === fid && isLamp(v) && (v.light_zone ?? "") === zone ? { ...v, light_zone: null } : v)) }), [{ kind: "floor", id: fid }], tr(`ลบสวิตช์ ${zone}`, `Delete switch ${zone}`));
    toast.undo(tr(`ลบสวิตช์ "${zone}" แล้ว — โคม ${n} ดวงยังอยู่ (ไม่มีสวิตช์ เปิดตลอด)`, `Deleted switch "${zone}" — ${n} lights stay (no switch, always on)`), undo);
  };
  /** เอาจากที่พักกลับลงพื้น ณ ที่ที่เลือก (ถือแล้วแตะพื้น / ลากในภาพ) */
  const unparkAt = (id: string, spot: { pos_x: number; pos_y: number; width?: number; depth?: number; rot?: number; elev?: number }) => {
    const p = parkable(id); if (!p || !p.parked) return;
    const patch: Partial<WhRack> & Partial<WhFloorItem> = { parked: false, pos_x: spot.pos_x, pos_y: spot.pos_y };
    if (spot.width != null) { patch.width = spot.width; patch.depth = spot.depth; }
    if (p._k === "item") { if (spot.rot != null) patch.rot = spot.rot; patch.elev = spot.elev ?? itemElevation({ ...p, ...patch } as WhFloorItem, floorItems, floorZones); }
    setPiece(id, patch, `วาง${pieceLabel(p)}กลับลงพื้น`);
    setSel({ kind: p._k, id });
  };
  /** ลากชิ้นนี้ไปมุมซ้ายบน (x, y) ในภาพ: เข้าที่พัก / ออกจากที่พัก — null = ไม่เกี่ยวกับที่พัก (ใช้กติกาเดิม) */
  const parkDropAt = (id: string, x: number, y: number): { park: boolean; ok: boolean; rel?: { x: number; y: number } } | null => {
    if (!pk || nav.level !== "floor") return null;
    const p = parkable(id); if (!p) return null;
    if (multi.length > 1 && multi.includes(id)) return null;   // ลากเป็นกลุ่ม = บนพื้นเท่านั้น
    const cx = x + p.width / 2, cy = y + p.depth / 2;
    if (inPark(cx, cy, pk)) {
      const rel = { x: snapTo(Math.max(0, x - pk.x), 0.25), y: snapTo(Math.max(0, y - pk.y), 0.25) };
      const ok = !relParked(id).some((o) => canPlace({ pos_x: rel.x, pos_y: rel.y, width: p.width, depth: p.depth }, [o], Infinity, Infinity) === false);
      return { park: true, ok, rel };
    }
    if (!p.parked) return null;
    // จากที่พักลงพื้น
    if (p._k === "rack") return { park: false, ok: canPlace({ id: p.id, width: p.width, depth: p.depth, pos_x: x, pos_y: y }, [...groundRacks, ...blockers], area.w, area.d) };
    const { _k: _x, ...item } = p;
    return { park: false, ok: itemFits({ ...item, parked: false, pos_x: x, pos_y: y }, floorItems, floorRacks, fitParts, area.w, area.d) };
  };

  /** ย้ายกลุ่มไปตามระยะ dx, dy ได้ไหม (ทุกตัวต้องอยู่ในพื้น + ไม่ทับตัวนอกกลุ่มชนิดเดียวกัน) */
  const groupFits = (ids: string[], dx: number, dy: number) => {
    const set = new Set(ids);
    const mv = <R extends { id: string; pos_x: number; pos_y: number }>(list: R[]) => list.map((v) => (set.has(v.id) ? { ...v, pos_x: v.pos_x + dx, pos_y: v.pos_y + dy } : v));
    const rs = mv(groundRacks), zs = mv(floorZones), is = mv(floorItems), ps = mv(floorParts);
    const voidMoves = floorZones.some((z) => z.kind === "void" && set.has(z.id));
    const fp = voidMoves ? fitParts.map((p) => (p.id.startsWith(VOID_HOLE) && set.has(p.id.slice(VOID_HOLE.length)) ? { ...p, pos_x: p.pos_x + dx, pos_y: p.pos_y + dy } : p)) : fitParts;   // โถงโล่งย้ายพร้อมกลุ่ม
    return ps.filter((v) => set.has(v.id)).every((v) => canPlace(v, [...rs, ...itemBlockers(is)], area.w, area.d))
      && rs.filter((r) => set.has(r.id)).every((r) => canPlace(r, [...rs, ...(voidMoves ? [...structureBlockers(fp, area.w, area.d), ...itemBlockers(is)] : blockers).filter((b) => !set.has(b.id ?? ""))], area.w, area.d))
      && zs.filter((z) => set.has(z.id)).every((z) => canPlace(z, z.kind === "paint" ? [] : zs.filter((v) => v.kind !== "paint"), area.w, area.d) && !voidWhy(z, rs, is))
      && is.filter((v) => set.has(v.id)).every((v) => itemFits(v, is, rs, fp, area.w, area.d));
  };
  /** ของตกแต่งรอบตึก: อยู่ในพื้นที่สาขา + ไม่ทับตึก (ทับกันเองได้ เช่น รถบนที่จอด/ถนน) */
  const decorRect = (v: WhDecor) => ({ id: v.id, pos_x: v.x, pos_y: v.y, width: v.w, depth: v.d });
  const decorFits = (v: WhDecor) => {
    if (!site || !tree) return false;
    if (v.x < -1e-6 || v.y < -1e-6 || v.x + v.w > site.grid_w + 1e-6 || v.y + v.d > site.grid_d + 1e-6) return false;
    return !tree.buildings.some((b) => b.site_id === site.id && v.x < b.pos_x + b.width - 1e-6 && v.x + v.w > b.pos_x + 1e-6 && v.y < b.pos_y + b.depth - 1e-6 && v.y + v.d > b.pos_y + 1e-6);
  };
  const placeCheck = (id: string, x: number, y: number) => {
    if (!tree) return false;
    if (id.startsWith("sdoor:")) return true;   // ประตูห้องใต้บันได — constrainDrag ตรึงไว้บนผนังแล้ว
    if (nav.level === "site" && site) {
      const dc = (site.decor ?? []).find((v) => v.id === id);
      if (dc) return decorFits({ ...dc, x, y });
      const b = tree.buildings.find((v) => v.id === id); if (!b) return false;
      return canPlace({ ...b, pos_x: x, pos_y: y }, tree.buildings.filter((v) => v.site_id === site.id), site.grid_w, site.grid_d);
    }
    if (nav.level === "floor" && floor) {
      if (!editable) {
        const w = wheelPiece(id); if (!w) return false;
        const ok = wheelFits(w, { ...w.p, pos_x: x, pos_y: y });
        if (!ok) warn(tr("ชนผนัง/ของอื่น — เลื่อนต่อไม่ได้", "Blocked by a wall or another piece"));
        return ok;
      }
      const pd = parkDropAt(id, x, y);
      if (pd) return pd.ok;
      const part = floorParts.find((v) => v.id === id);
      if (part && !(multi.length > 1 && multi.includes(id))) {
        const spot = partSpot.current?.id === id ? partSpot.current.rect : null;
        const cand = isOpening(part.kind) && spot ? { ...part, ...spot } : { ...part, pos_x: x, pos_y: y };
        return fitsPart(cand);
      }
      if (id.startsWith("box:")) return x >= -0.5 && y >= -0.5 && x <= area.w && y <= area.d;
      const item = floorItems.find((v) => v.id === id);
      if (item && dragIds(id).length === 1) {
        const spot = ITEM_DEF[item.kind].wall && itemSpot.current?.id === id ? itemSpot.current.rect : null;
        return itemFits({ ...item, ...(spot ?? { pos_x: x, pos_y: y }) }, floorItems, floorRacks, fitParts, area.w, area.d);
      }
      // ชั้นซ้อน: ปล่อยบนชั้นวางที่รับได้ = ซ้อน · ชั้นซ้อนลากลงพื้น = ต้องไม่ชนอะไร
      const rk = floorRacks.find((v) => v.id === id);
      if (rk && dragIds(id).length === 1) {
        if (stackBaseAt(rk, x, y, floorRacks)) return true;
        if (rk.stack_on) return canPlace({ ...rk, pos_x: x, pos_y: y }, [...groundRacks, ...blockers], area.w, area.d);
      }
      const it = floorRacks.find((v) => v.id === id) ?? floorZones.find((v) => v.id === id) ?? floorParts.find((v) => v.id === id) ?? item;
      if (!it) return false;
      const ids = dragIds(id);
      return groupFits(ids, x - it.pos_x, y - it.pos_y);
    }
    return false;
  };
  /** วางตรงนี้ไม่ได้เพราะติดอะไร (กรอบแดงตอนลาก + ตอนกดลูกศรไม่ไป) */
  const blockedWhy = (id: string, x: number, y: number): string | null => {
    if (nav.level !== "floor") return null;
    const me = [...floorRacks, ...floorItems, ...floorZones, ...floorParts].find((v) => v.id === id); if (!me) return null;
    const r = { pos_x: x, pos_y: y, width: me.width, depth: me.depth };
    if (x < -1e-6 || y < -1e-6 || x + me.width > area.w + 1e-6 || y + me.depth > area.d + 1e-6) return tr("เลยขอบพื้น", "Outside the floor");
    const hitB = structureBlockers(fitParts, area.w, area.d).find((v) => v.id !== id && v.id !== VOID_HOLE + id && rectsOverlap(v, r));
    const zv = floorZones.find((v) => v.id === id); if (zv?.kind === "void") return voidWhy({ ...zv, ...r });
    if (hitB?.id.startsWith(VOID_HOLE)) return tr("ตรงนี้เป็นโถงโล่ง ไม่มีพื้น", "Open to below, no floor here");
    if (hitB?.id.startsWith("swing:")) return tr("ติดที่เปิดประตู — วางไม่ได้", "Door needs this space");
    if (hitB) { const pt = floorParts.find((v) => v.id === hitB.id); return pt?.kind === "column" ? tr("ติดเสา", "Blocked by a column") : pt?.kind === "stairs" ? tr("ติดบันได", "Blocked by stairs") : tr("ติดผนัง", "Blocked by a wall"); }
    const rk = floorRacks.find((v) => v.id !== id && !v.parked && rectsOverlap(v, r)); if (rk) return tr(`ติดชั้นวาง ${rk.code}`, `Blocked by rack ${rk.code}`);
    const it = floorItems.find((v) => v.id !== id && !v.parked && rectsOverlap(v, r)); if (it) return tr(`ติด${itemDisplayName(it, tr)}`, `Blocked by ${itemDisplayName(it, tr)}`);
    return null;
  };
  /** ระหว่างลาก: ประตู/หน้าต่างเลื่อนไปตามแนวผนังที่ใกล้สุด · อย่างอื่นปัดตามระยะปัด */
  /** ลากประตูห้องใต้บันได → ด้าน + ตำแหน่งที่ใกล้สุด (จำไว้ใช้ตอนปล่อย) */
  const doorSpot = useRef<{ id: string; doorSide: "l" | "r" | "end"; doorPos: number } | null>(null);
  const constrainDrag = (id: string, x: number, y: number, fine = false) => {
    if (id.startsWith("sdoor:")) {
      const sp = floorParts.find((v) => v.id === id.slice(6)), cur = sp ? stairRoomDoor(sp) : null;
      if (!sp || !cur) return null;
      const at = stairRoomDoorAt(sp, x + 0.05 + cur.door.width / 2, y + 0.05 + cur.door.depth / 2);
      const nd = at ? stairRoomDoor({ ...sp, stair: { ...(sp.stair ?? {}), ...at } }) : null;
      if (!at || !nd) return null;
      doorSpot.current = { id: sp.id, ...at };
      return { x: nd.door.pos_x - 0.05, y: nd.door.pos_y - 0.05, stick: true };
    }
    const part = nav.level === "floor" ? floorParts.find((v) => v.id === id) : undefined;
    if (part && isOpening(part.kind)) {
      const sp = snapOpening(openingLen(part), x + part.width / 2, y + part.depth / 2, wallSegments(floorParts.filter((v) => v.id !== id), area.w, area.d), Math.min(snapStep, 0.1));
      if (!sp) return null;
      partSpot.current = { id, rect: { pos_x: sp.pos_x, pos_y: sp.pos_y, width: sp.width, depth: sp.depth } };
      return { x: sp.pos_x, y: sp.pos_y, stick: true };
    }
    const witem = nav.level === "floor" ? floorItems.find((v) => v.id === id) : undefined;
    if (witem && ITEM_DEF[witem.kind].wall) {
      const base = itemBaseSize(witem);
      const sp = snapWallItem(base, x + witem.width / 2, y + witem.depth / 2, wallSegments(floorParts, area.w, area.d), Math.min(snapStep, 0.1));
      if (!sp) return null;
      itemSpot.current = { id, rect: sp };
      return { x: sp.pos_x, y: sp.pos_y, stick: true };
    }
    if (id.startsWith("box:")) {
      // แม่เหล็ก: กล่องทับ/ใกล้ฐานกอง = ดูดไปกลางกองนั้น (เดิมต้องเล็งกลางกล่องให้ตรงฐานกองพอดี)
      const bx = (dataRef.current?.boxes ?? []).find((b) => b.id === id.slice(4));
      const st = bx ? stackTargetFor(bx.w_cm / 100, bx.d_cm / 100, x, y) : null;
      if (bx && st) return { x: snapTo(st.pos_x + (st.width - bx.w_cm / 100) / 2, 0.001), y: snapTo(st.pos_y + (st.depth - bx.d_cm / 100) / 2, 0.001) };
      return { x: snapTo(x, 0.05), y: snapTo(y, 0.05) };
    }
    const st = nav.level === "site" ? Math.max(0.5, snapStep) : fine ? FINE_STEP : snapStep;
    // ชั้นวาง/ของ/โซน ลากเดี่ยว: แม่เหล็กดูดชิดขอบชิ้นข้าง ๆ + ผนัง (วางติดกันได้แบบของจริง)
    if (nav.level === "floor" && !fine && dragIds(id).length === 1) {
      const me = floorRacks.find((v) => v.id === id) ?? floorItems.find((v) => v.id === id) ?? floorZones.find((v) => v.id === id);
      if (me && !(me as { parked?: boolean }).parked) {
        const isZone = floorZones.some((v) => v.id === id);
        const live = <R extends { id: string; parked?: boolean }>(list: R[]) => list.filter((v) => v.id !== id && !v.parked);
        const others = isZone ? live(floorZones) : [...live(floorRacks), ...live(floorItems), ...structureBlockers(fitParts, area.w, area.d)];
        return magnetSnap({ x, y, w: me.width, d: me.depth }, others, area.w, area.d, st, Math.max(0.1, Math.min(0.3, st * 0.6)));
      }
    }
    return { x: snapTo(x, st), y: snapTo(y, st) };
  };
  /** กองที่กล่อง (กว้าง w × ลึก d ที่มุม x, y) จะไปซ้อน: ทับฐานกอง (เผื่อขอบ 0.2 ม.) — ทับมากสุดก่อน เท่ากัน = ใกล้กลางกองสุด · ไม่มี = null */
  function stackTargetFor(w: number, d: number, x: number, y: number, exclude?: string): WhFloorItem | null {
    const M = 0.2, cx = x + w / 2, cy = y + d / 2;
    let best: WhFloorItem | null = null, bestA = 0, bestD = Infinity;
    for (const st of floorItems) {
      if (st.kind !== "box_stack" || st.id === exclude) continue;
      const ox = Math.min(x + w, st.pos_x + st.width + M) - Math.max(x, st.pos_x - M);
      const oy = Math.min(y + d, st.pos_y + st.depth + M) - Math.max(y, st.pos_y - M);
      if (ox <= 0 || oy <= 0) continue;
      const a = ox * oy, dist = Math.hypot(cx - (st.pos_x + st.width / 2), cy - (st.pos_y + st.depth / 2));
      if (a > bestA + 1e-6 || (Math.abs(a - bestA) <= 1e-6 && dist < bestD)) { best = st; bestA = a; bestD = dist; }
    }
    return best;
  }
  /** กล่องนี้ถ้าวางที่มุม (x, y) จะไปไหน: ซ้อนบนกอง · ใส่ช่องชั้นวาง · ตั้งกองใหม่ (ok = ไม่ชนของ) — ใช้ร่วมกันทั้งลากในภาพ/ถือจากแผง/ตอนปล่อย */
  type BoxTarget = { kind: "stack"; st: WhFloorItem } | { kind: "rack"; rack: WhRack; level: number; bin: number } | { kind: "floor"; ni: WhFloorItem; ok: boolean; srcEmptied?: WhFloorItem };
  function boxDropTarget(bx: WhBox, x: number, y: number): BoxTarget | null {
    if (!floor) return null;
    const st = stackTargetFor(bx.w_cm / 100, bx.d_cm / 100, x, y);
    if (st) return { kind: "stack", st };
    const cx = x + Math.min(bx.w_cm / 100, 0.5) / 2, cy = y + Math.min(bx.d_cm / 100, 0.5) / 2;
    const inside = (r: { pos_x: number; pos_y: number; width: number; depth: number }) => cx >= r.pos_x && cx <= r.pos_x + r.width && cy >= r.pos_y && cy <= r.pos_y + r.depth;
    const rack = floorRacks.find(inside);
    if (rack) {
      const along = rack.width >= rack.depth, t = along ? (cx - rack.pos_x) / rack.width : (cy - rack.pos_y) / rack.depth;
      return { kind: "rack", rack, bin: Math.min(rack.bins, Math.max(1, Math.floor(t * rack.bins) + 1)), level: bx.rack_id === rack.id && bx.level ? bx.level : 1 };
    }
    // พื้นว่าง → กองใหม่ขนาดเท่ากล่อง · กองต้นทางที่กล่องนี้เป็นใบสุดท้าย = เก็บกองเดิม (ชื่อว่างให้ใช้ใหม่)
    const w = Math.round(bx.w_cm * 10) / 1000, d = Math.round(bx.d_cm * 10) / 1000;
    const src = bx.stack_id ? floorItems.find((v) => v.id === bx.stack_id && v.kind === "box_stack") : undefined;
    const srcEmptied = src && !(dataRef.current?.boxes ?? []).some((b) => b.id !== bx.id && b.stack_id === src.id) ? src : undefined;
    const used = [...floorRacksAll.map((r) => r.code), ...floorItems.filter((v) => v.id !== srcEmptied?.id).map((v) => v.label).filter(Boolean)];
    const ni: WhFloorItem = { id: "new", floor_id: floor.id, kind: "box_stack", label: nextRackCode(used, "K"), pos_x: snapTo(Math.max(0, cx - w / 2), 0.01), pos_y: snapTo(Math.max(0, cy - d / 2), 0.01), width: w, depth: d, height: ITEM_DEF.box_stack.h, elev: 0, rot: 0, color: null, levels: 1, bins: 1 };
    return { kind: "floor", ni, ok: itemFits(ni, floorItems.filter((v) => v.id !== srcEmptied?.id), floorRacks, fitParts, area.w, area.d), srcEmptied };
  }
  /** ป้ายบอกปลายทาง (ข้อเสนอ 3) */
  function boxTargetHint(bx: WhBox, t: BoxTarget): { text: string; ok: boolean } {
    if (t.kind === "stack") {
      if (t.st.id === bx.stack_id) return { text: `อยู่กอง ${t.st.label || ""} อยู่แล้ว`, ok: false };
      const n = boxesOfStack(dataRef.current?.boxes ?? [], t.st.id).filter((b) => b.id !== bx.id).length;
      return { text: `ซ้อนบน ${t.st.label || "กอง"} · เป็นชั้น ${n + 1}`, ok: n < 50 };
    }
    if (t.kind === "rack") return { text: `ใส่ชั้นวาง ${t.rack.code} ระดับ ${t.level} ช่อง ${t.bin}`, ok: true };
    return t.ok ? { text: `ตั้งกองใหม่ ${t.ni.label} ตรงนี้`, ok: true } : { text: "วางไม่ได้ (ชนของอื่น) — ไปบนกอง/ชั้นวาง หรือที่ว่าง", ok: false };
  }
  const [boxHint, setBoxHint] = useState<{ text: string; ok: boolean } | null>(null);
  const onDragMove = (id: string | null, x: number, y: number) => {
    if (id && doorHit) setDoorHit(null);
    if (!id || nav.level !== "floor") { setGaps(null); setBoxHint(null); return; }
    if (id.startsWith("box:")) {
      const bx = (dataRef.current?.boxes ?? []).find((b) => b.id === id.slice(4));
      const t = bx ? boxDropTarget(bx, x, y) : null;
      setBoxHint(bx && t ? boxTargetHint(bx, t) : null);
      return;
    }
    const r = floorRacks.find((v) => v.id === id), z = floorZones.find((v) => v.id === id);
    const it = r ?? z; if (!it) return;
    const others = (r ? floorRacks : zoneMates(z!)).filter((v) => !(multi.includes(v.id) && multi.includes(id)));
    setGaps(gapsAround({ ...it, pos_x: x, pos_y: y }, others, area.w, area.d));
  };
  /** ชั้นซ้อนนี้ชนเพดาน/ไฟไหม (ข้อเสนอ 2.2) — ใช้ตอนวางซ้อน + การ์ดชั้นซ้อน */
  const stackWarn = (top: WhRack, base: WhRack) => stackClash(rackTotalHeight(base) + rackTotalHeight(top), base,
    floorItems.filter((v) => ITEM_DEF[v.kind]?.light || ITEM_DEF[v.kind]?.ceil).map((v) => ({ ...v, name: v.label || ITEM_DEF[v.kind].label })));
  const stackOnto = (top: WhRack, base: WhRack) => {
    if (!floor) return;
    const label = tr(`ซ้อน ${top.code} บน ${base.code}`, `Stack ${top.code} on ${base.code}`);
    commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === top.id ? { ...v, stack_on: base.id, stack_align: v.stack_align ?? "center" } : v)) }), [{ kind: "floor", id: floor.id }], label);
    toast.undo(label, undo);
    const w = stackWarn(top, base);
    if (w.hits.length) toast.warning(tr(`ระวังชน: ${w.hits.join(", ")} (สูงรวม ${w.top} ม.)`, `Watch out — may hit: ${w.hits.join(", ")} (total ${w.top} m)`));
    else if (w.tall) toast.warning(tr(`สูงรวม ${w.top} ม. — เช็กว่าไม่ชนเพดาน/คาน`, `Total height ${w.top} m — check the ceiling/beams`));
  };
  const onDragEnd = (id: string, x: number, y: number) => {
    if (!tree) return;
    setGaps(null);
    if (nav.level === "site" && site) {
      if ((site.decor ?? []).some((v) => v.id === id)) { api.updateDecor(id, { x, y }); setSel({ kind: "decor", id }); return; }
      const b = tree.buildings.find((v) => v.id === id);
      commit((t) => ({ ...t, buildings: t.buildings.map((v) => (v.id === id ? { ...v, pos_x: x, pos_y: y } : v)) }), [{ kind: "site", id: site.id }], `ย้าย ${b?.name ?? "ตึก"}`);
      setSel({ kind: "building", id });
    } else if (nav.level === "floor" && floor) {
      if (!editable) { wheelMove(id, x, y); return; }
      const pd = parkDropAt(id, x, y);
      if (pd) {
        const p = parkable(id);
        if (!pd.ok || !p) return;
        if (pd.park) {
          const n = p.parked ? 0 : goodsIn(id);
          setPiece(id, { parked: true, pos_x: pd.rel!.x, pos_y: pd.rel!.y }, p.parked ? `จัดที่พัก${pieceLabel(p)}` : `ย้าย${pieceLabel(p)}ไปที่พัก`);
          if (!p.parked) toast.info(`${pieceLabel(p)} อยู่ที่พักแล้ว${n ? ` · ของข้างใน ${n} รายการยังอยู่ครบ` : ""} — ลากกลับลงพื้นได้ (Ctrl+Z ย้อน)`);
        } else unparkAt(id, { pos_x: x, pos_y: y });
        setMulti([]); setSel({ kind: p._k, id });
        return;
      }
      if (id.startsWith("sdoor:")) {
        const ds = doorSpot.current, sp = floorParts.find((v) => v.id === id.slice(6));
        doorSpot.current = null;
        if (ds && sp && ds.id === sp.id) api.updatePart(sp.id, { stair: { ...(sp.stair ?? {}), doorSide: ds.doorSide, doorPos: ds.doorPos } }, tr("เลื่อนประตูห้องใต้บันได", "Move under-stair door"));
        setSel({ kind: "part", id: id.slice(6) });
        return;
      }
      const part = floorParts.find((v) => v.id === id);
      if (part && !(multi.length > 1 && multi.includes(id))) {
        const spot = isOpening(part.kind) && partSpot.current?.id === id ? partSpot.current.rect : { pos_x: x, pos_y: y };
        partSpot.current = null;
        api.updatePart(id, spot, `ย้าย${PART_KIND_LABEL[part.kind]}`);
        setSel({ kind: "part", id });
        return;
      }
      if (id.startsWith("box:")) { void dropBox(id.slice(4), x, y); return; }
      const item = floorItems.find((v) => v.id === id);
      if (item && dragIds(id).length === 1) {
        const spot = ITEM_DEF[item.kind].wall && itemSpot.current?.id === id ? itemSpot.current.rect : { pos_x: x, pos_y: y };
        itemSpot.current = null;
        api.updateItem(id, spot, `ย้าย${ITEM_DEF[item.kind].label}`);
        if (!ITEM_DEF[item.kind].barrier && !ITEM_DEF[item.kind].wall) warnNogo({ ...item, ...spot });
        setSel({ kind: "item", id });
        return;
      }
      const rk = floorRacks.find((v) => v.id === id);
      if (rk && dragIds(id).length === 1) {
        const b = stackBaseAt(rk, x, y, floorRacks);
        if (b) { if (rk.stack_on !== b.id) stackOnto(rk, b); setSel({ kind: "rack", id }); return; }
        if (rk.stack_on) {
          const label = tr(`ยก ${rk.code} ลงพื้น`, `Move ${rk.code} to the floor`);
          commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? { ...v, stack_on: null, stack_align: null, pos_x: x, pos_y: y } : v)) }), [{ kind: "floor", id: floor.id }], label);
          toast.undo(label, undo); setSel({ kind: "rack", id }); return;
        }
      }
      const it = floorRacks.find((v) => v.id === id) ?? floorZones.find((v) => v.id === id) ?? floorItems.find((v) => v.id === id) ?? floorParts.find((v) => v.id === id);
      if (!it) return;
      const ids = new Set(dragIds(id));
      const dx = x - it.pos_x, dy = y - it.pos_y;
      if (ids.size > 1 && !(multi.length > 1 && multi.includes(id))) { setSel(null); setMulti([...ids]); }   // ลากชิ้นในกลุ่ม = ย้ายทั้งกลุ่ม แล้วเลือกทั้งกลุ่มไว้
      const mv = <R extends { id: string; pos_x: number; pos_y: number }>(v: R): R => (ids.has(v.id) ? { ...v, pos_x: snapTo(v.pos_x + dx, 0.001), pos_y: snapTo(v.pos_y + dy, 0.001) } : v);
      commit((t) => ({ ...t, racks: t.racks.map(mv), zones: t.zones.map(mv), items: t.items.map(mv), parts: t.parts.map(mv) }), [{ kind: "floor", id: floor.id }], ids.size > 1 ? `ย้าย ${ids.size} ชิ้น` : floorRacks.some((r) => r.id === id) ? "ย้ายชั้นวาง" : "ย้ายโซนพื้น");
      for (const r of floorRacks) if (ids.has(r.id)) { warnNogo({ ...r, pos_x: r.pos_x + dx, pos_y: r.pos_y + dy }); break; }
      if (ids.size === 1) setSel({ kind: floorRacks.some((r) => r.id === id) ? "rack" : "zone", id });
    }
  };
  const resizeCheck = (id: string, r: StageRect) => {
    if (!tree) return false;
    if (id.startsWith("box:")) return r.w * 100 >= BOX_CM[0] && r.d * 100 >= BOX_CM[0] && r.w * 100 <= BOX_CM[1] && r.d * 100 <= BOX_CM[1];   // กล่อง: แค่อยู่ในช่วงขนาดที่รับ (เกินช่องชั้น = เตือนในแผง ไม่ห้าม)
    const next = { id, pos_x: r.x, pos_y: r.y, width: r.w, depth: r.d };
    if (nav.level === "site" && site) {
      const dc = (site.decor ?? []).find((v) => v.id === id);
      if (dc) return decorFits({ ...dc, x: r.x, y: r.y, w: r.w, d: r.d });
      return canPlace(next, tree.buildings.filter((v) => v.site_id === site.id), site.grid_w, site.grid_d);
    }
    const part = floorParts.find((v) => v.id === id);
    if (part) return partPatchOk(part, next);
    const item = floorItems.find((v) => v.id === id);
    if (item) return itemFits({ ...item, ...next }, floorItems, floorRacks, fitParts, area.w, area.d);
    const rk = floorRacks.find((v) => v.id === id);
    if (rk?.stack_on) return stackSizeOk(rk, next.width, next.depth);
    if (rk) return canPlace(next, [...groundRacks, ...blockers], area.w, area.d) && stackRoomOk(next);
    const zz = floorZones.find((v) => v.id === id);
    return canPlace(next, zz ? zoneMates(zz) : solidZones, area.w, area.d) && !(zz && voidWhy({ ...zz, ...next }));
  };
  /** แก้โครงอาคารแบบนี้ได้ไหม (ผนังภายใน: ประตู/หน้าต่างบนผนังต้องยังอยู่ในแนวผนังใหม่) */
  const partPatchOk = (part: WhFloorPart, patch: Partial<WhFloorPart>) => {
    const np = { ...part, ...patch };
    if (!fitsPart(np)) return false;
    if (part.kind === "wall") {
      const seg = wallSegments([np], area.w, area.d).find((sg) => sg.id === np.id)!;
      const dx = np.pos_x - part.pos_x, dy = np.pos_y - part.pos_y;
      const moved = np.width === part.width && np.depth === part.depth;
      return openingsOnWall(part, floorParts, area.w, area.d).every((op) => openingSeg(moved ? { ...op, pos_x: op.pos_x + dx, pos_y: op.pos_y + dy } : op, [seg]) === seg);
    }
    return true;
  };
  const onResize = (id: string, r: StageRect) => {
    // กล่อง (ลากจุดจับในภาพ 3D · ข้อเสนอ 4): ปรับกว้าง/ลึก · ที่วางเดิม
    if (id.startsWith("box:")) { const bx = (data?.boxes ?? []).find((b) => b.id === id.slice(4)); if (bx) api.resizeBoxes([bx], { w_cm: Math.round(r.w * 100), d_cm: Math.round(r.d * 100), h_cm: bx.h_cm, name: "" }); return; }
    const patch = { pos_x: r.x, pos_y: r.y, width: r.w, depth: r.d };
    if (nav.level === "site" && (site?.decor ?? []).some((v) => v.id === id)) api.updateDecor(id, { x: r.x, y: r.y, w: r.w, d: r.d });
    else if (nav.level === "site") api.updateBuilding(id, { width: r.w, depth: r.d });
    else if (floorParts.some((v) => v.id === id)) api.updatePart(id, patch);
    else if (floorItems.some((v) => v.id === id)) api.updateItem(id, patch);
    else if (floorRacks.some((v) => v.id === id)) api.updateRack(id, patch);
    else api.updateZone(id, patch);
  };
  // ── กดค้างที่ตัวชิ้นแล้วลากวน = หมุน (แบบ The Sims · เจ้าของเลือก 2026-12-04) ──
  const canSpin = (id: string) => (!editable && tool === "select" && !!wheelPiece(id)) || editable && tool === "select" && !preview
    && (floorRacks.some((v) => v.id === id) || floorZones.some((v) => v.id === id) || floorItems.some((v) => v.id === id && !ITEM_DEF[v.kind].wall));
  /** หมุนแล้ววางตรงกลางเดิมได้ไหม (ไม่ได้ = วงแดง ปล่อยแล้วระบบเลื่อนหาที่ว่างให้) */
  const spinFits = (id: string, turns: number) => {
    if (!editable) { const w = wheelPiece(id); return !!w && wheelFits(w, { ...w.p, ...turnWheeled(w.p, Math.round(turns * 90 * 10) / 10) } as WhRack & WhFloorItem); }
    if (turns % 2 === 0) return true;
    const sw = <R extends { pos_x: number; pos_y: number; width: number; depth: number }>(r: R) => ({ ...r, pos_x: snapTo(r.pos_x + r.width / 2 - r.depth / 2, 0.01), pos_y: snapTo(r.pos_y + r.depth / 2 - r.width / 2, 0.01), width: r.depth, depth: r.width });
    const r = floorRacks.find((v) => v.id === id);
    if (r) return canPlace(sw(r), [...groundRacks, ...blockers].filter((v) => v.id !== id), area.w, area.d);
    const z = floorZones.find((v) => v.id === id);
    if (z) return canPlace(sw(z), zoneMates(z).filter((v) => v.id !== id), area.w, area.d) && !voidWhy(sw(z));
    const it = floorItems.find((v) => v.id === id);
    if (it) return itemFits(sw(it), floorItems, floorRacks, fitParts, area.w, area.d);
    return true;
  };
  const onSpin = (id: string, turns: number) => {
    if (!editable) { const deg = Math.round(turns * 90 * 10) / 10; wheelTurn(id, deg > 180 ? deg - 360 : deg); return; }
    if (floorItems.some((v) => v.id === id)) { api.rotateItem(id, turns); setSel({ kind: "item", id }); }
    else if (floorRacks.some((v) => v.id === id)) { api.rotateRack(id, turns); setSel({ kind: "rack", id }); }
    else if (floorZones.some((v) => v.id === id)) { api.rotateZone(id, turns); setSel({ kind: "zone", id }); }
  };
  const onRotate = (id: string) => {
    if (nav.level === "site") { if ((site?.decor ?? []).some((v) => v.id === id)) api.rotateDecor(id); return; }
    const g = groupIds(id);
    if (g && multi.length > 1 && g.every((x) => multi.includes(x))) { api.rotateGroup(id); return; }
    if (floorParts.some((v) => v.id === id)) api.rotatePart(id);
    else if (floorItems.some((v) => v.id === id)) api.rotateItem(id);
    else if (floorRacks.some((v) => v.id === id)) api.rotateRack(id); else api.rotateZone(id);
  };

  // ── คำสั่งจัดผัง ─────────────────────────────────────────────────────────────
  // ข้อความเดิมซ้ำภายใน 2 วินาที = ไม่ขึ้นซ้อน (กดปุ่มรัว ๆ แล้วแจ้งเตือนกองกัน)
  const lastWarn = useRef({ m: "", t: 0 });
  const warn = (m: string) => {
    const now = Date.now();
    if (lastWarn.current.m === m && now - lastWarn.current.t < 2000) return;
    lastWarn.current = { m, t: now };
    toast.warning(m);
  };
  const defaultZone = () => zoneFilter ?? data?.stockZones.find((z) => z.kind === "fg")?.id ?? null;
  const api: EditApi = {
    hold: (h) => {
      if (!h) { setHeld(null); return; }
      if (h.kind !== "box" && h.kind !== "stack" && h.kind !== "unpark") lastHoldRef.current = h;   // เมนูคลิกขวาที่พื้น: "วาง…ตรงนี้อีก"
      const key = holdKey(h);
      setHeld((cur) => (cur && holdKey(cur) === key ? null : { ...h, rot: 0 }));
      setSel(null); setMulti([]); setTool("select");
      // จอแคบ (แผงอยู่ใต้ภาพ) → เลื่อนให้เห็นภาพ จะได้แตะพื้นวาง
      if (typeof window !== "undefined" && window.innerWidth < 1024) document.querySelector("[data-wh3d-stage]")?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    held: heldKeyStr,
    goFloor,
    wallStyle, setWallStyle: (s) => { setWallStyle(s); setTool("wall"); },
    addSite: () => {
      const id = newId();
      const s: WhSite = { id, name: `สาขา ${(tree?.sites.length ?? 0) + 1}`, sort: (tree?.sites.length ?? 0), grid_w: 40, grid_d: 28 };
      commit((t) => ({ ...t, sites: [...t.sites, s] }), [{ kind: "sites" }], `เพิ่ม${s.name}`);
      go("site", { siteId: id, buildingId: null, floorId: null });
    },
    updateSite: (patch) => {
      if (!site || !tree) return;
      if ((patch.grid_w ?? site.grid_w) < Math.max(0, ...tree.buildings.filter((b) => b.site_id === site.id).map((b) => b.pos_x + b.width))
        || (patch.grid_d ?? site.grid_d) < Math.max(0, ...tree.buildings.filter((b) => b.site_id === site.id).map((b) => b.pos_y + b.depth))) { warn("พื้นที่เล็กกว่าตำแหน่งตึกที่มีอยู่ — ย้ายตึกเข้ามาก่อน"); return; }
      commit((t) => ({ ...t, sites: t.sites.map((s) => (s.id === site.id ? { ...s, ...patch } : s)) }), [{ kind: "sites" }], "แก้สาขา");
    },
    deleteSite: () => {
      if (!site || !tree) return;
      if (tree.sites.length <= 1) { warn("ต้องมีอย่างน้อย 1 สาขา"); return; }
      const rest = tree.sites.filter((s) => s.id !== site.id);
      commit((t) => ({ ...t, sites: t.sites.filter((s) => s.id !== site.id) }), [{ kind: "sites" }], `ลบ${site.name}`);
      go("site", { siteId: rest[0].id, buildingId: null, floorId: null });
      toast.undo(`ย้าย ${site.name} ไปถังขยะแล้ว (ตึกข้างในไปด้วย)`, undo);
    },
    addBuilding: () => {
      if (!site || !tree) return;
      const others = tree.buildings.filter((b) => b.site_id === site.id);
      const w = Math.min(12, site.grid_w), d = Math.min(8, site.grid_d);
      const spot = findFreeSpot(w, d, others, site.grid_w, site.grid_d, 1);
      if (!spot) { warn("พื้นที่สาขาเต็มแล้ว — ขยายพื้นที่ในแผงสาขาก่อน"); return; }
      const code = nextBuildingCode(others.map((b) => b.code));
      const b: WhBuilding = { id: newId(), site_id: site.id, code, name: `ตึก ${code}`, pos_x: spot.x, pos_y: spot.y, width: w, depth: d, sort: others.length };
      const f: WhFloor = { id: newId(), building_id: b.id, name: "1F", sort: 0 };
      commit((t) => ({ ...t, buildings: [...t.buildings, b], floors: [...t.floors, f] }), [{ kind: "site", id: site.id }, { kind: "building", id: b.id }], `เพิ่ม${b.name}`);
      setSel({ kind: "building", id: b.id });
    },
    copyBuilding: (id) => setCopyAsk(id),
    flipBuilding: (id) => setFlipAsk({ b: id }),
    flipFloor: (id) => { const f = tree?.floors.find((v) => v.id === id); if (!f) return; if (draftRef.current) { warn(tr("ออกจากโหมดทดลองก่อน แล้วค่อยพลิกชั้น", "Leave draft mode before flipping the floor")); return; } setFlipAsk({ b: f.building_id, f: id }); },
    updateBuilding: (id, patch) => {
      if (!site || !tree) return;
      const b = tree.buildings.find((v) => v.id === id); if (!b) return;
      const nb = { ...b, ...patch };
      if (!canPlace(nb, tree.buildings.filter((v) => v.site_id === site.id), site.grid_w, site.grid_d)) { warn("ขนาดใหม่ชนตึกอื่นหรือเกินพื้นที่สาขา — ลากตึกไปที่ว่างก่อน"); return; }
      if (patch.code && tree.buildings.some((v) => v.site_id === site.id && v.id !== id && v.code.toUpperCase() === patch.code)) { warn(`รหัส ${patch.code} มีตึกอื่นใช้แล้ว`); return; }
      const fIds = new Set(tree.floors.filter((f) => f.building_id === id).map((f) => f.id));
      const solid = tree.parts.filter((x) => fIds.has(x.floor_id) && !isOpening(x.kind));
      const outside = [...tree.racks, ...tree.zones, ...solid, ...tree.items].some((r) => fIds.has(r.floor_id) && (r.pos_x + r.width > nb.width + 1e-6 || r.pos_y + r.depth > nb.depth + 1e-6));
      if (outside) { warn("มีชั้นวาง/โซนพื้น/โครงอาคาร/วัตถุอยู่นอกขนาดใหม่ — ย้ายเข้ามาก่อนค่อยลดขนาด"); return; }
      // ประตู/หน้าต่างบนผนังขวา/หน้า ย้ายตามผนัง · ช่องเปิดต้องยังอยู่ในความยาวผนังใหม่
      const movedParts = new Map<string, WhFloorPart>();
      for (const x of tree.parts) {
        if (!fIds.has(x.floor_id) || !isOpening(x.kind)) continue;
        const nx = { ...x };
        if (x.pos_x >= b.width - 1e-6) nx.pos_x = nb.width;
        if (x.pos_y >= b.depth - 1e-6) nx.pos_y = nb.depth;
        if ((nx.pos_x >= 0 && nx.pos_x < nb.width && nx.pos_x + nx.width > nb.width + 1e-6) || (nx.pos_y >= 0 && nx.pos_y < nb.depth && nx.pos_y + nx.depth > nb.depth + 1e-6)) { warn("มีประตู/หน้าต่างอยู่นอกขนาดใหม่ — ย้ายเข้ามาก่อนค่อยลดขนาด"); return; }
        if (nx.pos_x !== x.pos_x || nx.pos_y !== x.pos_y) movedParts.set(x.id, nx);
      }
      const floorTargets: Target[] = [...new Set([...movedParts.values()].map((x) => x.floor_id))].map((fid) => ({ kind: "floor", id: fid }));
      commit((t) => ({ ...t, buildings: t.buildings.map((v) => (v.id === id ? nb : v)), parts: t.parts.map((x) => movedParts.get(x.id) ?? x) }), [{ kind: "site", id: site.id }, ...floorTargets], `แก้${b.name}`);
    },
    deleteBuilding: (id) => {
      if (!site || !tree) return;
      const b = tree.buildings.find((v) => v.id === id); if (!b) return;
      commit((t) => ({ ...t, buildings: t.buildings.filter((v) => v.id !== id) }), [{ kind: "site", id: site.id }], `ลบ${b.name}`);
      setSel(null);
      toast.undo(`ย้าย ${b.name} ไปถังขยะแล้ว (ชั้นข้างในไปด้วย)`, undo);
    },
    addDecor: (kind) => {
      if (!site || !tree) return;
      const def = DECOR_DEF[kind];
      const taken = [...tree.buildings.filter((b) => b.site_id === site.id), ...(site.decor ?? []).map(decorRect)];
      // วางใกล้ขอบหน้ากลางพื้นที่ (ฝั่งกล้อง) ให้เห็นทันที
      const spot = findNearestFreeSpot(def.w, def.d, taken, site.grid_w, site.grid_d, site.grid_w / 2, site.grid_d - def.d / 2 - 1, 0.5);
      if (!spot) { warn("พื้นที่สาขาไม่มีที่ว่างพอ — ขยายพื้นที่ในแผงสาขาก่อน"); return; }
      const dc: WhDecor = { id: newId(), kind, x: spot.x, y: spot.y, w: def.w, d: def.d };
      commit((t) => ({ ...t, sites: t.sites.map((s) => (s.id === site.id ? { ...s, decor: [...(s.decor ?? []), dc] } : s)) }), [{ kind: "sites" }], `เพิ่ม${def.label}`);
      setSel({ kind: "decor", id: dc.id });
    },
    updateDecor: (id, patch) => {
      if (!site) return;
      const dc = (site.decor ?? []).find((v) => v.id === id); if (!dc) return;
      const nd = { ...dc, ...patch };
      if (!decorFits(nd)) { warn("วางตรงนี้ไม่ได้ — ทับตึกหรือเกินพื้นที่สาขา"); return; }
      commit((t) => ({ ...t, sites: t.sites.map((s) => (s.id === site.id ? { ...s, decor: (s.decor ?? []).map((v) => (v.id === id ? nd : v)) } : s)) }), [{ kind: "sites" }], `แก้${DECOR_DEF[dc.kind].label}`);
    },
    rotateDecor: (id) => {
      const dc = (site?.decor ?? []).find((v) => v.id === id); if (!dc) return;
      api.updateDecor(id, { x: snapTo(Math.max(0, dc.x + dc.w / 2 - dc.d / 2), 0.01), y: snapTo(Math.max(0, dc.y + dc.d / 2 - dc.w / 2), 0.01), w: dc.d, d: dc.w });
    },
    deleteDecor: (id) => {
      if (!site) return;
      const dc = (site.decor ?? []).find((v) => v.id === id); if (!dc) return;
      commit((t) => ({ ...t, sites: t.sites.map((s) => (s.id === site.id ? { ...s, decor: (s.decor ?? []).filter((v) => v.id !== id) } : s)) }), [{ kind: "sites" }], `ลบ${DECOR_DEF[dc.kind].label}`);
      setSel(null);
      toast.undo(`ลบ${DECOR_DEF[dc.kind].label}แล้ว`, undo);
    },
    enterBuilding: (id) => goBuilding(id),
    addFloor: (bId) => {
      if (!tree) return;
      const fl = tree.floors.filter((f) => f.building_id === bId);
      const f: WhFloor = { id: newId(), building_id: bId, name: nextFloorName(fl.map((x) => x.name)), sort: Math.max(-1, ...fl.map((x) => x.sort)) + 1 };
      commit((t) => ({ ...t, floors: [...t.floors, f] }), [{ kind: "building", id: bId }], `เพิ่มชั้น ${f.name}`);
    },
    updateFloor: (id, patch) => {
      if (!tree) return;
      const f = tree.floors.find((v) => v.id === id); if (!f) return;
      if (patch.name && tree.floors.some((v) => v.building_id === f.building_id && v.id !== id && v.name === patch.name)) { warn(`ชื่อชั้น ${patch.name} มีแล้วในตึกนี้`); return; }
      commit((t) => ({ ...t, floors: t.floors.map((v) => (v.id === id ? { ...v, ...patch } : v)) }), [{ kind: "building", id: f.building_id }], `แก้ชั้น ${f.name}`);
    },
    setFloorHeights: (bId, h) => {
      if (!tree) return;
      const b = tree.buildings.find((v) => v.id === bId); if (!b) return;
      const fl = tree.floors.filter((f) => f.building_id === bId && f.id in h && (f.height_m ?? null) !== h[f.id]); if (!fl.length) return;
      const next: WhLayoutTree = { ...tree, floors: tree.floors.map((f) => (f.building_id === bId && f.id in h ? { ...f, height_m: h[f.id] } : f)) };
      // ชั้นเตี้ยลง = ช่องบันไดชั้นบนกว้างขึ้น → ห้ามถ้าไปทับของที่วางอยู่
      for (const p of (tree.parts ?? []).filter((x) => x.kind === "stairs" && fl.some((f) => f.id === x.floor_id))) {
        const hit = upperStairClash(next, p.floor_id, p);
        if (hit && !upperStairClash(tree, p.floor_id, p)) { warn(tr(`ปรับไม่ได้ ช่องบันไดชั้นบนจะทับ${hit} ย้ายออกก่อน`, `Can't change: the stair opening above would hit ${hit}. Move it first`)); return; }
      }
      const label = tr(`ปรับความสูงชั้น ${b.name}`, `Floor heights of ${b.name}`);
      commit((t) => ({ ...t, floors: t.floors.map((f) => (f.building_id === bId && f.id in h ? { ...f, height_m: h[f.id] } : f)) }), [{ kind: "building", id: bId }], label);
      toast.undo(tr(`ปรับความสูง ${fl.length} ชั้นของ${b.name} แล้ว`, `Changed ${fl.length} floor height(s) of ${b.name}`), undo);
    },
    moveFloor: (id, dir) => {
      if (!tree) return;
      const f = tree.floors.find((v) => v.id === id); if (!f) return;
      const list = tree.floors.filter((v) => v.building_id === f.building_id).sort((a, b) => a.sort - b.sort);
      const i = list.findIndex((v) => v.id === id), j = i + dir;
      if (j < 0 || j >= list.length) return;
      const order = list.map((v) => v.id); [order[i], order[j]] = [order[j], order[i]];
      commit((t) => ({ ...t, floors: t.floors.map((v) => (order.includes(v.id) ? { ...v, sort: order.indexOf(v.id) } : v)) }), [{ kind: "building", id: f.building_id }], `เลื่อนชั้น ${f.name}`);
    },
    copyFloor: (id) => {
      if (!tree) return;
      const src = tree.floors.find((v) => v.id === id); if (!src) return;
      const fl = tree.floors.filter((f) => f.building_id === src.building_id);
      const nf: WhFloor = { id: newId(), building_id: src.building_id, name: nextFloorName(fl.map((x) => x.name)), sort: Math.max(...fl.map((x) => x.sort)) + 1, height_m: src.height_m ?? null };
      const copy = copyFloorLayout(tree.racks.filter((r) => r.floor_id === id), tree.zones.filter((z) => z.floor_id === id), nf.id, newId, tree.parts.filter((x) => x.floor_id === id), tree.items.filter((x) => x.floor_id === id));
      commit((t) => ({ ...t, floors: [...t.floors, nf], racks: [...t.racks, ...copy.racks], zones: [...t.zones, ...copy.zones], parts: [...t.parts, ...copy.parts], items: [...t.items, ...copy.items] }),
        [{ kind: "building", id: src.building_id }, { kind: "floor", id: nf.id }], `คัดลอกผังชั้น ${src.name}`);
      toast.undo(`คัดลอกผังชั้น ${src.name} เป็นชั้น ${nf.name} แล้ว (${copy.racks.length} ชั้นวาง)`, undo);
    },
    deleteFloor: (id) => {
      if (!tree) return;
      const f = tree.floors.find((v) => v.id === id); if (!f) return;
      if (tree.floors.filter((v) => v.building_id === f.building_id).length <= 1) { warn("ตึกต้องมีอย่างน้อย 1 ชั้น — ถ้าไม่ใช้แล้วให้ลบทั้งตึก"); return; }
      commit((t) => ({ ...t, floors: t.floors.filter((v) => v.id !== id) }), [{ kind: "building", id: f.building_id }], `ลบชั้น ${f.name}`);
      toast.undo(`ย้ายชั้น ${f.name} ไปถังขยะแล้ว`, undo);
    },
    addRack: (at) => {
      if (!tree || !floor) return;
      const racks = tree.racks.filter((r) => r.floor_id === floor.id);
      const w = at?.width ?? Math.min(3, area.w), d = at?.depth ?? Math.min(1, area.d);
      const spot = at ? { x: at.pos_x, y: at.pos_y } : findFreeSpot(w, d, [...racks, ...blockers, ...solidZones], area.w, area.d) ?? findFreeSpot(w, d, [...racks, ...blockers], area.w, area.d);
      if (!spot) { warn("พื้นชั้นนี้เต็มแล้ว"); return; }
      const r: WhRack = { id: newId(), floor_id: floor.id, code: nextRackCode(racks.map((x) => x.code)), pos_x: spot.x, pos_y: spot.y, width: w, depth: d, levels: 4, bins: 3, warehouse_id: defaultZone(), color: null, level_heights: null };
      commit((t) => ({ ...t, racks: [...t.racks, r] }), [{ kind: "floor", id: floor.id }], `เพิ่มชั้นวาง ${r.code}`);
      setSel({ kind: "rack", id: r.id });
    },
    updateRack: (id, patch) => {
      if (!tree || !floor) return;
      const r = tree.racks.find((v) => v.id === id); if (!r) return;
      const nr = { ...r, ...patch };
      const geo = ["pos_x", "pos_y", "width", "depth"].some((k) => k in patch);
      if (r.parked && geo) { warn(`ชั้นวาง ${r.code} อยู่ที่พัก — วางกลับลงพื้นก่อน แล้วค่อยปรับขนาด/ตำแหน่ง`); return; }
      if (r.stack_on && geo) {
        if (!stackSizeOk(r, nr.width, nr.depth)) { warn(tr("ชั้นซ้อนต้องไม่ใหญ่กว่าชั้นล่าง", "A stacked rack can't be bigger than the rack below")); return; }
      } else if (!r.parked && geo && !stackRoomOk(nr)) { warn(tr("ชั้นบน (ชั้นซ้อน) จะล้นชั้นวางนี้ — ย้ายชั้นบนออกก่อน", "The stacked rack on top would overhang — move it off first")); return; }
      else if (!r.parked && geo && !canPlace(nr, [...groundRacks, ...blockers], area.w, area.d)) { warn("ขนาดใหม่ชนชั้นวางอื่น ผนัง/เสา หรือเกินพื้น — ลากไปที่ว่างก่อน"); return; }
      if (patch.code && tree.racks.some((v) => v.floor_id === floor.id && v.id !== id && v.code === patch.code)) { warn(`รหัส ${patch.code} มีชั้นวางอื่นใช้แล้วในชั้นนี้`); return; }
      { const why = shrinkWhy(id, { ...tree, racks: tree.racks.map((v) => (v.id === id ? nr : v)) }); if (why) { warn(why); return; } }
      commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? nr : v)) }), [{ kind: "floor", id: floor.id }], `แก้ชั้นวาง ${r.code}`);
    },
    rotateRack: (id, n = 1) => {
      // หมุนรอบจุดกลาง · ชนหรือเกินพื้น = เลื่อนไปที่ว่างใกล้สุด (เดิมยึดมุมซ้ายบน → ตัวที่อยู่ใกล้ขอบหมุนไม่ได้)
      // n = จำนวนครั้งทีละ 90° (กดค้างลากวน) · 180° = ชั้นวางสมมาตร หน้าตาเหมือนเดิม ไม่ต้องบันทึก
      if (!floor || n % 2 === 0) return;
      const r = floorRacks.find((v) => v.id === id); if (!r) return;
      if (r.stack_on) { toast.info(tr("ชั้นซ้อนหมุนตามชั้นล่างเอง — หมุนชั้นล่างแทน หรือเปลี่ยน \"ชิดด้าน\"", "A stacked rack turns with the rack below — rotate that one, or change its alignment")); return; }
      const nr = rotateRect(r, [...groundRacks, ...blockers], area.w, area.d, autoStep);
      if (!nr) { warn("ไม่มีที่ว่างพอให้หมุนชั้นวางนี้ — ขยับตัวข้าง ๆ ออกก่อน"); return; }
      commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? { ...v, ...nr } : v)) }), [{ kind: "floor", id: floor.id }], `หมุนชั้นวาง ${r.code}`);
      if (nr.pos_x !== snapTo(r.pos_x + r.width / 2 - nr.width / 2, autoStep) || nr.pos_y !== snapTo(r.pos_y + r.depth / 2 - nr.depth / 2, autoStep)) toast.info("ที่เดิมแคบไป — เลื่อนไปที่ว่างใกล้สุดให้แล้ว (Ctrl+Z ย้อนได้)");
    },
    rotateZone: (id, n = 1) => {
      if (!floor || n % 2 === 0) return;
      const z = floorZones.find((v) => v.id === id); if (!z) return;
      const nz = rotateRect(z, [...zoneMates(z), ...(z.kind === "void" ? [...floorRacks, ...itemBlockers(floorItems)] : [])], area.w, area.d, autoStep);
      if (!nz) { warn("ไม่มีที่ว่างพอให้หมุนโซนนี้"); return; }
      commit((t) => ({ ...t, zones: t.zones.map((v) => (v.id === id ? { ...v, ...nz } : v)) }), [{ kind: "floor", id: floor.id }], `หมุน${z.label}`);
    },
    duplicate: () => {
      // ทำสำเนาตัวที่เลือก (Ctrl+D) — วางที่ว่างใกล้สุดทางขวาของตัวเดิม
      if (!floor || !selectedIds.length) return;
      const racks: (WhRack | (typeof blockers)[number])[] = [...groundRacks, ...blockers], zones = [...solidZones];
      const codes = floorRacksAll.map((x) => x.code);
      const newRacks: WhRack[] = [], newZones: WhFloorZone[] = [];
      for (const id of selectedIds) {
        const r = floorRacks.find((v) => v.id === id);
        const z = floorZones.find((v) => v.id === id);
        const it = r ?? z; if (!it) continue;
        const list = r ? racks : z?.kind === "paint" ? [] : z?.kind === "void" ? [...zones, ...racks] : zones;
        const spot = findNearestFreeSpot(it.width, it.depth, r ? [...list, ...zones] : list, area.w, area.d, it.pos_x + it.width * 1.5 + 0.5, it.pos_y + it.depth / 2, autoStep);
        if (!spot) { warn("พื้นชั้นนี้ไม่มีที่ว่างพอสำหรับสำเนา"); break; }
        if (r) { const n: WhRack = { ...r, id: newId(), code: nextRackCode(codes), pos_x: spot.x, pos_y: spot.y, stack_on: null, stack_align: null /* สำเนาชั้นซ้อน = วางบนพื้น */, wheels: r.wheels ? { ...r.wheels, home: null } : r.wheels /* สำเนาไม่เอาจุดจอดของตัวเดิม */ }; codes.push(n.code); racks.push(n); newRacks.push(n); }
        else if (z) { const n: WhFloorZone = { ...z, id: newId(), pos_x: spot.x, pos_y: spot.y }; zones.push(n); newZones.push(n); }
      }
      const n = newRacks.length + newZones.length;
      if (!n) return;
      commit((t) => ({ ...t, racks: [...t.racks, ...newRacks], zones: [...t.zones, ...newZones] }), [{ kind: "floor", id: floor.id }], `ทำสำเนา ${n} ชิ้น`);
      const ids = [...newRacks, ...newZones].map((x) => x.id);
      if (ids.length === 1) { setMulti([]); setSel({ kind: newRacks.length ? "rack" : "zone", id: ids[0] }); } else { setSel(null); setMulti(ids); }
      toast.undo(`ทำสำเนาแล้ว ${n} ชิ้น`, undo);
    },
    addRow: ({ perRow, rows, aisle }) => {
      // เพิ่มชั้นวางเป็นแถว (แบบเดียวกับตัวที่เลือก หรือ 3×1 ม. 4 ระดับ) เว้นทางเดินระหว่างแถว
      if (!floor) return;
      const tpl = sel?.kind === "rack" ? floorRacks.find((r) => r.id === sel.id) : undefined;
      const w = tpl?.width ?? Math.min(3, area.w), d = tpl?.depth ?? Math.min(1, area.d);
      const block = rowBlock(perRow, rows, w, d, aisle);
      const cx = tpl ? tpl.pos_x + tpl.width / 2 : 0, cy = tpl ? tpl.pos_y + tpl.depth + aisle + block.d / 2 : 0;
      const busy = [...floorRacks, ...solidZones, ...blockers];   // ไม่วางทับลิฟต์/โต๊ะแพ็ก/ผนัง/เสา/ที่เปิดประตู
      const spot = tpl ? findNearestFreeSpot(block.w, block.d, busy, area.w, area.d, cx, cy, autoStep) : findFreeSpot(block.w, block.d, busy, area.w, area.d, autoStep);
      if (!spot) { warn(`พื้นไม่พอวาง ${perRow}×${rows} ตัว (ต้องการ ${Math.round(block.w * 10) / 10}×${Math.round(block.d * 10) / 10} ม.) — ลดจำนวนหรือขยายตึก`); return; }
      const codes = floorRacksAll.map((r) => r.code);
      const made: WhRack[] = block.cells.map((c) => {
        const code = nextRackCode(codes); codes.push(code);
        return {
          id: newId(), floor_id: floor.id, code, pos_x: snapTo(spot.x + c.x, 0.001), pos_y: snapTo(spot.y + c.y, 0.001), width: w, depth: d,
          levels: tpl?.levels ?? 4, bins: tpl?.bins ?? 3, warehouse_id: tpl ? tpl.warehouse_id : defaultZone(), color: tpl?.color ?? null, level_heights: tpl?.level_heights ?? null,
        };
      });
      commit((t) => ({ ...t, racks: [...t.racks, ...made] }), [{ kind: "floor", id: floor.id }], `เพิ่มชั้นวาง ${made.length} ตัว`);
      setSel(null); setMulti(made.map((r) => r.id));
      toast.undo(`เพิ่มชั้นวาง ${made.length} ตัวแล้ว (${perRow} ตัว × ${rows} แถว)`, undo);
    },
    align: (mode: AlignMode) => {
      if (!floor || multi.length < 2) return;
      const items = [...floorRacks, ...floorZones, ...floorItems, ...floorParts].filter((v) => multi.includes(v.id));
      const pos = alignRects(items, mode, autoStep);
      const mv = <R extends { id: string; pos_x: number; pos_y: number }>(v: R): R => { const p = pos.get(v.id); return p ? { ...v, pos_x: p.x, pos_y: p.y } : v; };
      const rs = groundRacks.map(mv), zs = floorZones.map(mv), is = floorItems.map(mv), ps = floorParts.map(mv);
      const ok = ps.filter((v) => pos.has(v.id)).every((v) => canPlace(v, [...rs, ...itemBlockers(is)], area.w, area.d)) && rs.filter((r) => pos.has(r.id)).every((r) => canPlace(r, [...rs, ...blockers.filter((b) => !pos.has(b.id ?? ""))], area.w, area.d)) && zs.filter((z) => pos.has(z.id)).every((z) => canPlace(z, zs, area.w, area.d) && !voidWhy(z, rs, is))
        && is.filter((v) => pos.has(v.id)).every((v) => itemFits(v, is, rs, fitParts, area.w, area.d));
      if (!ok) { warn("จัดแนวแล้วจะทับกันหรือเกินพื้น — ขยับให้ห่างกันก่อน"); return; }
      commit((t) => ({ ...t, racks: t.racks.map(mv), zones: t.zones.map(mv), items: t.items.map(mv), parts: t.parts.map(mv) }), [{ kind: "floor", id: floor.id }], "จัดแนว");
    },
    moveBy: (dx, dy) => {
      // ลูกศรบนแป้นพิมพ์ = ขยับตัวที่เลือกทีละช่องปัด
      if (!floor || !selectedIds.length) return;
      if (!groupFits(selectedIds, dx, dy)) { noteDoor(movedRects(selectedIds, dx, dy), selectedIds); const f = [...floorRacks, ...floorItems, ...floorZones, ...floorParts].find((v) => v.id === selectedIds[0]); warn((f && selectedIds.length === 1 && blockedWhy(f.id, f.pos_x + dx, f.pos_y + dy)) || tr("ขยับต่อไม่ได้ ติดของอื่น", "Can\'t move further, something is in the way")); return; }
      setDoorHit(null);
      const ids = new Set(selectedIds);
      const mv = <R extends { id: string; pos_x: number; pos_y: number }>(v: R): R => (ids.has(v.id) ? { ...v, pos_x: snapTo(v.pos_x + dx, 0.001), pos_y: snapTo(v.pos_y + dy, 0.001) } : v);
      commit((t) => ({ ...t, racks: t.racks.map(mv), zones: t.zones.map(mv), items: t.items.map(mv), parts: t.parts.map(mv) }), [{ kind: "floor", id: floor.id }], "ขยับ");
    },
    updateMany: (patch) => {
      // แก้หลายชั้นวางพร้อมกัน (โซนสต็อก / สี)
      if (!floor) return;
      const ids = new Set(selectedIds.filter((id) => floorRacks.some((r) => r.id === id)));
      if (!ids.size) return;
      commit((t) => ({ ...t, racks: t.racks.map((v) => (ids.has(v.id) ? { ...v, ...patch } : v)) }), [{ kind: "floor", id: floor.id }], `แก้ ${ids.size} ชั้นวาง`);
    },
    recolorMany: (color) => {
      if (!floor) return;
      const ids = new Set(selectedIds);
      const n = floorRacks.filter((r) => ids.has(r.id)).length + floorItems.filter((v) => ids.has(v.id)).length;
      if (!n) return;
      commit((t) => ({ ...t, racks: t.racks.map((v) => (ids.has(v.id) ? { ...v, color } : v)), items: t.items.map((v) => (ids.has(v.id) ? { ...v, color } : v)) }), [{ kind: "floor", id: floor.id }], tr(`เปลี่ยนสี ${n} ชิ้น`, `Recolour ${n} pieces`));
      toast.undo(tr(`เปลี่ยนสี ${n} ชิ้นแล้ว`, `Recoloured ${n} pieces`), undo);
    },
    stackRack: (id, baseId) => {
      if (!floor) return;
      const r = floorRacks.find((v) => v.id === id); if (!r) return;
      if (baseId) {
        const b = floorRacks.find((v) => v.id === baseId);
        if (!b || !stackFits(b, r, floorRacks)) { warn(tr("ชั้นวางนี้รับไม่ได้ (เล็กกว่า · มีชั้นบนแล้ว · ติดล้อ)", "That rack can't take it (too small, already has one on top, or on wheels)")); return; }
        stackOnto(r, b); return;
      }
      if (!r.stack_on) return;
      const b = floorRacks.find((v) => v.id === r.stack_on);
      const cx = b ? b.pos_x + b.width / 2 : r.pos_x, cy = b ? b.pos_y + b.depth / 2 : r.pos_y;
      const spot = findNearestFreeSpot(r.width, r.depth, [...groundRacks, ...blockers, ...solidZones], area.w, area.d, cx, cy, autoStep);
      if (!spot) { warn(tr("ไม่มีที่ว่างบนพื้นพอวางชั้นนี้ — ลากไปที่พักแทน", "No free floor space for this rack — drag it to the parking area instead")); return; }
      const label = tr(`ยก ${r.code} ลงพื้น`, `Move ${r.code} to the floor`);
      commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? { ...v, stack_on: null, stack_align: null, pos_x: spot.x, pos_y: spot.y } : v)) }), [{ kind: "floor", id: floor.id }], label);
      toast.undo(label, undo); setSel({ kind: "rack", id });
    },
    stackAlign: (id, align) => {
      if (!floor) return;
      const r = floorRacks.find((v) => v.id === id); if (!r?.stack_on || r.stack_align === align) return;
      commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? { ...v, stack_align: align } : v)) }), [{ kind: "floor", id: floor.id }], tr(`ชั้นซ้อน ${r.code}: ชิดด้าน`, `Stacked ${r.code}: align`));
    },
    selectRack: (id) => { setMulti([]); setSel({ kind: "rack", id }); },
    fillRacks: (next, label) => {
      if (!floor) return;
      const ids = Object.keys(next).filter((id) => floorRacks.some((r) => r.id === id));
      if (!ids.length) return;
      commit((t) => ({ ...t, racks: t.racks.map((v) => (ids.includes(v.id) ? { ...v, fill: next[v.id] } : v)) }), [{ kind: "floor", id: floor.id }], label);
      toast.undo(label, undo);
    },
    deleteSelected: () => {
      if (nav.level === "site" && sel?.kind === "decor") { api.deleteDecor(sel.id); return; }
      if (!floor || !selectedIds.length) return;
      const ids = new Set(selectedIds);
      const full = [...ids].find((id) => goodsIn(id) > 0);
      if (full) { toast.warning(`${holderOf(tree!, full)?.title ?? "ชิ้นนี้"} ยังมีของ ${goodsIn(full)} รายการ — ย้ายของออกก่อนแล้วค่อยลบ`); return; }
      commit((t) => ({ ...t, racks: t.racks.filter((v) => !ids.has(v.id)), zones: t.zones.filter((v) => !ids.has(v.id)), items: t.items.filter((v) => !ids.has(v.id)), parts: t.parts.filter((v) => !ids.has(v.id)) }), [{ kind: "floor", id: floor.id }], `ลบ ${ids.size} ชิ้น`);
      clearSel();
      toast.undo(`ย้าย ${ids.size} ชิ้นไปถังขยะแล้ว`, undo);
    },
    saveBoxTypes: async (next, label) => {
      // สีกล่องตามประเภทของ (ข้อ 7) = ค่าตั้งทั้งบริษัท · บันทึกทันที · ย้อนได้จากแจ้งผล
      const d = dataRef.current; if (!d) return;
      const prev = d.boxTypes ?? [];
      const apply = (v: WhBoxType[]) => { const cur = dataRef.current; if (!cur) return; setActiveBoxTypes(v); const nd = { ...cur, boxTypes: v }; dataRef.current = nd; setData(nd); };
      const save = async (v: WhBoxType[]) => {
        const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save_box_types", types: v }) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.error) throw new Error(json.error ?? tr("บันทึกสีกล่องไม่ได้", "Couldn't save box colours"));
      };
      apply(next);
      try {
        await save(next);
        toast.undo(label, async () => { apply(prev); try { await save(prev); } catch { toast.error(tr("ย้อนสีกล่องไม่สำเร็จ", "Couldn't undo box colours")); } });
      } catch (e) { apply(prev); toast.error(e instanceof Error ? e.message : tr("บันทึกสีกล่องไม่ได้", "Couldn't save box colours")); }
    },
    setZoneColor: async (warehouseId, color) => {
      // สีของโซนสต็อก = ค่าตั้ง (บันทึกทันที · ย้อนได้จากแจ้งผล)
      const d = dataRef.current; if (!d) return;
      const prev = d.zoneColors?.[warehouseId] ?? null;
      if (prev === color) return;
      const apply = (c: string | null) => {
        const cur = dataRef.current; if (!cur) return;
        const zc = { ...(cur.zoneColors ?? {}) };
        if (c) zc[warehouseId] = c; else delete zc[warehouseId];
        const nd = { ...cur, zoneColors: zc }; dataRef.current = nd; setData(nd);
      };
      const save = async (c: string | null) => {
        const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save_zone_colors", colors: { [warehouseId]: c } }) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.error) throw new Error(json.error ?? "บันทึกสีไม่ได้");
      };
      apply(color);
      try {
        await save(color);
        toast.undo("เปลี่ยนสีโซนแล้ว — ทุกชั้นวางในโซนนี้เปลี่ยนตาม", async () => { apply(prev); try { await save(prev); } catch { toast.error("ย้อนสีไม่ได้ ลองอีกครั้ง"); void load(true); } });
      } catch (e) { apply(prev); toast.error(e instanceof Error ? e.message : "บันทึกสีไม่ได้"); }
    },
    deleteRack: (id) => {
      if (!tree || !floor) return;
      const r = tree.racks.find((v) => v.id === id); if (!r) return;
      if (goodsIn(id)) { toast.warning(`ชั้นวาง ${r.code} ยังมีของ ${goodsIn(id)} รายการ — ย้ายของออกก่อนแล้วค่อยลบ`); return; }
      commit((t) => ({ ...t, racks: t.racks.filter((v) => v.id !== id) }), [{ kind: "floor", id: floor.id }], `ลบชั้นวาง ${r.code}`);
      setSel(null);
      toast.undo(`ย้ายชั้นวาง ${r.code} ไปถังขยะแล้ว`, undo);
    },
    addZone: (kind: WhZoneKind, at) => {
      if (!tree || !floor) return;
      if (kind === "void" && !floorNeighbor(tree, floor.id, -1)) { warn(tr("ชั้นล่างสุดทำโถงโล่งไม่ได้ — ใช้กับชั้น 2 ขึ้นไป", "The lowest floor can't be open to below, use it on upper floors")); return; }
      const zones = kind === "void" ? [...solidZones, ...floorRacks, ...itemBlockers(floorItems)] : solidZones;
      const w = at ? at.width : Math.min(kind === "aisle" ? 6 : 3, area.w), d = at ? at.depth : Math.min(kind === "aisle" ? 1.5 : 2, area.d);
      const spot = at ? { x: at.pos_x, y: at.pos_y } : findFreeSpot(w, d, zones, area.w, area.d);   // at = ตำแหน่งที่กำหนด (เช่น ห้องใต้บันได)
      if (!spot) { warn(tr("พื้นชั้นนี้เต็มแล้ว", "This floor is full")); return; }
      const z: WhFloorZone = { id: newId(), floor_id: floor.id, label: at?.label || ZONE_KIND_LABEL[kind], kind, pos_x: spot.x, pos_y: spot.y, width: w, depth: d };
      commit((t) => ({ ...t, zones: [...t.zones, z] }), [{ kind: "floor", id: floor.id }], `เพิ่ม${z.label}`);
      setSel({ kind: "zone", id: z.id });
    },
    updateZone: (id, patch) => {
      if (!tree || !floor) return;
      const z = tree.zones.find((v) => v.id === id); if (!z) return;
      const nz = { ...z, ...patch };
      if (!canPlace(nz, zoneMates(nz), area.w, area.d)) { warn(tr("ขนาดใหม่ชนโซนอื่นหรือเกินพื้น", "The new size hits another zone or leaves the floor")); return; }
      const vw = voidWhy(nz); if (vw) { warn(vw); return; }
      commit((t) => ({ ...t, zones: t.zones.map((v) => (v.id === id ? nz : v)) }), [{ kind: "floor", id: floor.id }], `แก้${z.label}`);
    },
    deleteZone: (id) => {
      if (!tree || !floor) return;
      const z = tree.zones.find((v) => v.id === id); if (!z) return;
      commit((t) => ({ ...t, zones: t.zones.filter((v) => v.id !== id) }), [{ kind: "floor", id: floor.id }], `ลบ${z.label}`);
      setSel(null);
      toast.undo(`ย้าย${z.label}ไปถังขยะแล้ว`, undo);
    },
    updatePaintZone: (id, patch) => {
      if (!tree || !floor) return;
      const z = tree.zones.find((v) => v.id === id); if (!z) return;
      const ids = new Set(samePaintZone(z, tree.zones, data?.stockZones ?? [], data?.zoneColors ?? {}).map((v) => v.id));
      const p = { ...patch, ...(patch.label != null ? { label: patch.label.trim() || "โซนสี" } : {}) };
      commit((t) => ({ ...t, zones: t.zones.map((v) => (ids.has(v.id) ? { ...v, ...p } : v)) }), [{ kind: "floor", id: floor.id }], `แก้โซนสี ${z.label}`);
    },
    deletePaintZone: (id) => {
      if (!tree || !floor) return;
      const z = tree.zones.find((v) => v.id === id); if (!z) return;
      const ids = new Set(samePaintZone(z, tree.zones, data?.stockZones ?? [], data?.zoneColors ?? {}).map((v) => v.id));
      commit((t) => ({ ...t, zones: t.zones.filter((v) => !ids.has(v.id)) }), [{ kind: "floor", id: floor.id }], `ลบโซนสี ${z.label}`);
      setSel(null);
      toast.undo(`ย้ายโซนสี "${z.label}" (${ids.size} ชิ้น) ไปถังขยะแล้ว`, undo);
    },
    // ── โครงอาคาร ──
    addPart: (kind: WhPartKind, at?: PlaceSpot, style?: string) => {
      if (!floor) return;
      const sd = hasStyles(kind) && style ? styleDef(kind, style) : null;
      const def = sd && kind !== "wall" ? { w: sd.w, d: sd.d ?? PART_DEFAULT[kind].d } : PART_DEFAULT[kind];
      let rect: { pos_x: number; pos_y: number; width: number; depth: number } | null = at ? { pos_x: at.pos_x, pos_y: at.pos_y, width: at.width, depth: at.depth } : null;
      if (rect) { /* วางจากของที่ถือ (ตรวจแล้วตอนวาง) */ }
      else if (isOpening(kind)) {
        // ช่องเปิด: ไล่หาที่ว่างบนผนัง (หน้า → หลัง → ซ้าย → ขวา → ผนังภายใน) จากกลางผนังออกไป
        const segs = wallSegments(floorParts, area.w, area.d);
        const order = [segs[1], segs[0], segs[2], segs[3], ...segs.slice(4)];
        outer: for (const sg of order) {
          const len = sg.horiz ? sg.w : sg.d;
          for (let k = 0; k <= len; k += 0.5) for (const sign of [1, -1]) {
            const c = len / 2 + sign * k;
            const sp = snapOpening(def.w, sg.horiz ? sg.x + c : sg.x + sg.w / 2, sg.horiz ? sg.y + sg.d / 2 : sg.y + c, [sg], 0.1);
            if (!sp) continue;
            const cand: WhFloorPart = { id: "new", floor_id: floor.id, kind, label: "", pos_x: sp.pos_x, pos_y: sp.pos_y, width: sp.width, depth: sp.depth };
            if (fitsPart(cand)) { rect = sp; break outer; }
          }
        }
      } else {
        const solid = [...solidForParts, ...floorParts.filter((x) => !isOpening(x.kind))];
        const sp = findFreeSpot(def.w, def.d, solid, area.w, area.d, 0.5);
        if (sp) rect = { pos_x: sp.x, pos_y: sp.y, width: def.w, depth: def.d };
      }
      if (!rect) { warn(isOpening(kind) ? "ไม่มีผนังที่ว่างพอ — ย้ายประตู/หน้าต่างเดิมหรือชั้นวางที่ขวางออกก่อน" : "พื้นชั้นนี้ไม่มีที่ว่างพอ"); return; }
      // แบบ (2026-12-10): ใส่ความสูงตั้งต้นของแบบ (หน้าต่าง = ขอบล่าง+สูง · ประตู = สูง) เฉพาะแบบที่ไม่ใช่ค่าเริ่ม
      const heights = !sd || sd.key === (PART_STYLES as Record<string, readonly { key: string }[]>)[kind][0].key ? {} : kind === "window" ? { sill_h: sd.sill, height: sd.h } : kind === "door" ? { height: sd.h } : {};
      const np: WhFloorPart = { id: newId(), floor_id: floor.id, kind, label: "", pos_x: rect.pos_x, pos_y: rect.pos_y, width: rect.width, depth: rect.depth, style: sd ? sd.key : null, ...heights, ...(kind === "column" ? { span: "all" as const } : {}) };   // เสาใหม่ = ต่อทุกชั้น (ข้อเสนอ 4)
      commit((t) => ({ ...t, parts: [...t.parts, np] }), [{ kind: "floor", id: floor.id }], `เพิ่ม${sd ? sd.label : PART_KIND_LABEL[kind]}`);
      setMulti([]); setSel({ kind: "part", id: np.id });
    },
    setAllWindowHeights: (sill, h) => {
      if (!floor) return;
      const ids = floorParts.filter((v) => v.kind === "window").map((v) => v.id);
      if (ids.length < 2) return;
      commit((t) => ({ ...t, parts: (t.parts ?? []).map((v) => (ids.includes(v.id) ? { ...v, sill_h: sill, height: h } : v)) }), [{ kind: "floor", id: floor.id }], `ตั้งความสูงหน้าต่าง ${ids.length} บาน`);
      toast.undo(`ตั้งความสูงหน้าต่างทั้ง ${ids.length} บานแล้ว (ขอบล่าง ${sill} · สูง ${Math.round(h * 100) / 100} ม.)`, undo);
    },
    updatePart: (id, patch, label) => {
      if (!floor) return;
      const part = floorParts.find((v) => v.id === id); if (!part) return;
      const geo = ["pos_x", "pos_y", "width", "depth"].some((k) => k in patch);
      const np = geo ? pinStairAxis(part, { ...part, ...patch }) : { ...part, ...patch };   // บันไดไม่พลิกเองตอนปรับขนาดจนด้านเท่ากัน
      if (geo && !partPatchOk(part, patch)) {
        const sc = stairClash(np);
        warn(sc ? `ชั้นบนมี${sc}ตรงช่องบันได — ย้ายของชั้นบนก่อน` : isOpening(part.kind) ? `${PART_KIND_LABEL[part.kind]}ต้องอยู่บนแนวผนัง และที่เปิดประตูต้องไม่ทับชั้นวาง` : `${PART_KIND_LABEL[part.kind]}ชนชั้นวาง/ช่องบันไดหรือเกินพื้น`);
        return;
      }
      if (part.kind === "door" && !geo && ("swing" in patch || "style" in patch) && fitsPart(part) && !fitsPart(np)) { warn(tr("ฝั่งนั้นมีของขวางบานประตู — ย้ายของออกก่อน", "Something is in the way of the door on that side. Move it first.")); return; }
      // ย้ายผนังภายใน = ประตู/หน้าต่างบนผนังไปด้วย
      const dx = np.pos_x - part.pos_x, dy = np.pos_y - part.pos_y;
      const carry = part.kind === "wall" && np.width === part.width && np.depth === part.depth && (dx || dy) ? new Set(openingsOnWall(part, floorParts, area.w, area.d).map((o) => o.id)) : new Set<string>();
      commit((t) => ({ ...t, parts: t.parts.map((v) => (v.id === id ? np : carry.has(v.id) ? { ...v, pos_x: snapTo(v.pos_x + dx, 0.001), pos_y: snapTo(v.pos_y + dy, 0.001) } : v)) }),
        [{ kind: "floor", id: part.floor_id }], label ?? `แก้${PART_KIND_LABEL[part.kind]}`);
    },
    rotatePart: (id) => {
      if (!floor) return;
      const part = floorParts.find((v) => v.id === id); if (!part) return;
      if (part.kind !== "wall" && part.kind !== "stairs") { warn(isOpening(part.kind) ? "ประตู/หน้าต่างหมุนตามผนัง — ลากไปวางบนผนังด้านอื่นแทน" : "เสาไม่ต้องหมุน — ปรับกว้าง/ลึกแทน"); return; }
      const solid = [...solidForParts, ...floorParts.filter((x) => x.id !== id && !isOpening(x.kind) && x.kind !== "wall")];
      const nr = rotateRect(part, solid, area.w, area.d, autoStep);
      if (!nr) { warn("ไม่มีที่ว่างพอให้หมุน"); return; }
      const drop = part.kind === "wall" ? new Set(openingsOnWall(part, floorParts, area.w, area.d).map((o) => o.id)) : new Set<string>();
      commit((t) => ({ ...t, parts: t.parts.filter((v) => !drop.has(v.id)).map((v) => (v.id === id ? pinStairAxis(v, { ...v, ...nr }, true) : v)) }), [{ kind: "floor", id: part.floor_id }], `หมุน${PART_KIND_LABEL[part.kind]}`);
      if (drop.size) toast.undo(`เอาประตู/หน้าต่าง ${drop.size} ชิ้นบนผนังนี้ออกด้วย (หมุนแล้วไม่อยู่บนผนัง)`, undo);
    },
    duplicatePart: (id) => {
      if (!floor) return;
      const part = floorParts.find((v) => v.id === id); if (!part) return;
      let rect: { pos_x: number; pos_y: number; width: number; depth: number } | null = null;
      if (isOpening(part.kind)) {
        const segs = wallSegments(floorParts, area.w, area.d);
        const horiz = part.width >= part.depth, len = openingLen(part);
        for (let k = 1; k < 60 && !rect; k++) for (const sign of [1, -1]) {
          const c = { x: part.pos_x + part.width / 2 + (horiz ? sign * k * 0.5 : 0), y: part.pos_y + part.depth / 2 + (horiz ? 0 : sign * k * 0.5) };
          const sp = snapOpening(len, c.x, c.y, segs, 0.1);
          if (sp && fitsPart({ ...part, id: "new", ...sp })) { rect = sp; break; }
        }
      } else {
        const solid = [...solidForParts, ...floorParts.filter((x) => !isOpening(x.kind))];
        const sp = findNearestFreeSpot(part.width, part.depth, solid, area.w, area.d, part.pos_x + part.width * 1.5 + 0.5, part.pos_y + part.depth / 2, autoStep);
        if (sp) rect = { pos_x: sp.x, pos_y: sp.y, width: part.width, depth: part.depth };
      }
      if (!rect) { warn("ไม่มีที่ว่างพอสำหรับสำเนา"); return; }
      const np: WhFloorPart = { ...part, id: newId(), pos_x: rect.pos_x, pos_y: rect.pos_y, width: rect.width, depth: rect.depth };
      commit((t) => ({ ...t, parts: [...t.parts, np] }), [{ kind: "floor", id: part.floor_id }], `ทำสำเนา${PART_KIND_LABEL[part.kind]}`);
      setSel({ kind: "part", id: np.id });
    },
    deletePart: (id) => {
      if (!floor) return;
      const part = floorParts.find((v) => v.id === id); if (!part) return;
      // ลบผนังภายใน = ประตู/หน้าต่างบนผนังไปถังขยะด้วย (ย้อนกลับได้ทั้งชุด)
      const drop = new Set([id, ...(part.kind === "wall" ? openingsOnWall(part, floorParts, area.w, area.d).map((o) => o.id) : [])]);
      commit((t) => ({ ...t, parts: t.parts.filter((v) => !drop.has(v.id)) }), [{ kind: "floor", id: part.floor_id }], `ลบ${PART_KIND_LABEL[part.kind]}`);
      setSel(null);
      toast.undo(`ย้าย${PART_KIND_LABEL[part.kind]}${drop.size > 1 ? ` + ช่องเปิด ${drop.size - 1} ชิ้น` : ""}ไปถังขยะแล้ว`, undo);
    },
    moveSelectedBy: (dx, dy) => {
      if (sel?.kind === "item") {
        const it = floorItems.find((v) => v.id === sel.id); if (!it) return;
        const np = { pos_x: snapTo(it.pos_x + dx, 0.001), pos_y: snapTo(it.pos_y + dy, 0.001) };
        if (itemFits({ ...it, ...np }, floorItems, floorRacks, fitParts, area.w, area.d)) { setDoorHit(null); api.updateItem(it.id, np, "ขยับ"); } else { noteDoor([{ ...np, width: it.width, depth: it.depth }]); warn(blockedWhy(it.id, np.pos_x, np.pos_y) ?? tr("ขยับต่อไม่ได้ ติดของอื่น", "Can\'t move further, something is in the way")); }
        return;
      }
      if (sel?.kind === "part") {
        const part = floorParts.find((v) => v.id === sel.id); if (!part) return;
        if (isOpening(part.kind)) {
          const sp = snapOpening(openingLen(part), part.pos_x + part.width / 2 + dx, part.pos_y + part.depth / 2 + dy, wallSegments(floorParts.filter((v) => v.id !== part.id), area.w, area.d), Math.min(snapStep, 0.1, Math.abs(dx) + Math.abs(dy) || 0.1));
          if (sp) api.updatePart(part.id, { pos_x: sp.pos_x, pos_y: sp.pos_y, width: sp.width, depth: sp.depth }, "ขยับ");
        } else if (partPatchOk(part, { pos_x: snapTo(part.pos_x + dx, 0.001), pos_y: snapTo(part.pos_y + dy, 0.001) })) api.updatePart(part.id, { pos_x: snapTo(part.pos_x + dx, 0.001), pos_y: snapTo(part.pos_y + dy, 0.001) }, "ขยับ");
        return;
      }
      api.moveBy(dx, dy);
    },
    // ── วัตถุ (รอบ 2.5) ──
    addItem: (kind: WhItemKind, at?: PlaceSpot, over?: ItemOver) => {
      if (!floor) return;
      const def = ITEM_DEF[kind];
      if (at) {
        // วางจากของที่ถือ (ตรวจแล้วตอนวาง) · ของติดผนัง = ไม่ตั้งรหัส (เหมือนเพิ่มแบบเดิม)
        const used = [...floorRacksAll.map((r) => r.code), ...floorItemsAll.map((x) => x.label).filter(Boolean)];
        const ni: WhFloorItem = { id: newId(), floor_id: floor.id, kind, label: def.catalog ? (over?.label ?? "").slice(0, 40) : def.ref || def.wall || def.light ? "" : kind === "box_stack" ? nextRackCode(used, "K") : nextItemCode(kind, used),
          pos_x: at.pos_x, pos_y: at.pos_y, width: at.width, depth: at.depth, height: over?.h ?? def.h, elev: at.elev ?? over?.elev ?? 0, rot: at.rot ?? 0, color: over?.color ?? null,
          levels: over?.levels ?? def.storage?.levels ?? 1, bins: over?.bins ?? def.storage?.bins ?? 1, ref: def.catalog || def.ref ? over?.ref ?? null : null, ...(over?.seat ? { bin_cfg: { seat: over.seat } } : {}) };
        commit((t) => ({ ...t, items: [...t.items, ni] }), [{ kind: "floor", id: floor.id }], `เพิ่ม${over?.label || itemDisplayName(ni, tr)}`);
        setMulti([]); setSel({ kind: "item", id: ni.id });
        return;
      }
      const w = Math.min(def.w, area.w), d = Math.min(def.d, area.d);
      // ของชิ้นเล็ก: วางบนโต๊ะว่างก่อน (โต๊ะคอม/โต๊ะทำงาน/โต๊ะแพ็ก) · ไม่มีโต๊ะ = พื้นว่าง
      let spot: { x: number; y: number } | null = null;
      const draft = (x: number, y: number): WhFloorItem => ({ id: "new", floor_id: floor.id, kind, label: "", pos_x: x, pos_y: y, width: w, depth: d, height: def.h, elev: def.light?.elev ?? 0, rot: 0, color: null, levels: def.storage?.levels ?? 1, bins: def.storage?.bins ?? 1 });
      if (def.small) {
        const tops = [...floorItems.filter((t) => ITEM_DEF[t.kind].surface), ...floorZones.filter((z) => z.kind === "pack")];
        outer: for (const t of tops) for (let yy = t.pos_y; yy + d <= t.pos_y + t.depth + 1e-6; yy += 0.1) for (let xx = t.pos_x; xx + w <= t.pos_x + t.width + 1e-6; xx += 0.1) {
          const c = draft(snapTo(xx, 0.01), snapTo(yy, 0.01));
          if (itemFits(c, floorItems, floorRacks, fitParts, area.w, area.d) && !floorItems.some((o) => ITEM_DEF[o.kind].small && canPlace(c, [o], Infinity, Infinity) === false)) { spot = { x: c.pos_x, y: c.pos_y }; break outer; }
        }
      }
      if (def.wall) {
        // ของติดผนัง: ไล่หาที่ว่างบนผนัง (ผนังรอบตึก + ผนังภายใน) จากกลางผนังออกไป
        const segs = wallSegments(floorParts, area.w, area.d);
        const order = [segs[0], segs[2], segs[3], segs[1], ...segs.slice(4)];
        outer2: for (const sg of order) {
          const len = sg.horiz ? sg.w : sg.d;
          for (let k = 0; k <= len; k += 0.25) for (const sign of [1, -1]) {
            const c = len / 2 + sign * k;
            const sp = snapWallItem({ w: def.w, d: def.d }, sg.horiz ? sg.x + c : sg.x + (sg.side === "e" ? -0.3 : sg.w + 0.3), sg.horiz ? sg.y + (sg.side === "s" ? -0.3 : sg.d + 0.3) : sg.y + c, [sg], 0.1);
            if (!sp) continue;
            const cand: WhFloorItem = { ...draft(sp.pos_x, sp.pos_y), width: sp.width, depth: sp.depth, rot: sp.rot, elev: def.wall.elev };
            if (itemFits(cand, floorItems, floorRacks, fitParts, area.w, area.d)) {
              const ni: WhFloorItem = { ...cand, id: newId() };
              commit((t) => ({ ...t, items: [...t.items, ni] }), [{ kind: "floor", id: floor.id }], `เพิ่ม${def.label}`);
              setMulti([]); setSel({ kind: "item", id: ni.id });
              break outer2;
            }
          }
          if (sg === order[order.length - 1]) warn("ไม่มีผนังที่ว่างพอ — ย้ายของที่ติดผนังเดิมออกก่อน");
        }
        return;
      }
      if (!spot) spot = findFreeSpot(w, d, [...floorRacks, ...blockers, ...floorZones], area.w, area.d, Math.min(autoStep, 0.25)) ?? findFreeSpot(w, d, [...groundRacks, ...blockers], area.w, area.d, Math.min(autoStep, 0.25));
      if (!spot) { warn("พื้นชั้นนี้ไม่มีที่ว่างพอสำหรับชิ้นนี้"); return; }
      const used = [...floorRacksAll.map((r) => r.code), ...floorItemsAll.map((x) => x.label).filter(Boolean)];
      const ni: WhFloorItem = { ...draft(spot.x, spot.y), id: newId(), label: kind === "box_stack" ? nextRackCode(used, "K") : nextItemCode(kind, used) };
      ni.elev = itemElevation(ni, floorItems, floorZones);
      commit((t) => ({ ...t, items: [...t.items, ni] }), [{ kind: "floor", id: floor.id }], `เพิ่ม${def.label}`);
      setMulti([]); setSel({ kind: "item", id: ni.id });
    },
    peopleAt: (id) => { const x = data?.items.find((v) => v.id === id); return x && canSeat(x) && staff ? whoOf(x).filter((w) => seats.get(w)?.item.id === id).map((w) => ({ id: w, label: nameOf(w) })) : null; },
    pickPerson: setSeatPick, removePerson: removeStaff,
    updateItem: (id, patch, label) => {
      if (!floor) return;
      // ชั้น/ตู้จากคลัง: เปิด "เก็บสินค้าได้" = ตั้งรหัสให้เอง (S-01 …) · ปิดทั้งที่ยังมีของ = ห้าม (ของจะหลุดจากช่อง)
      const cur0 = floorItemsAll.find((v) => v.id === id);
      // เปลี่ยนเก้าอี้/ค่าตั้งอื่น = คนประจำที่ยังอยู่
      if (cur0?.bin_cfg?.who && "bin_cfg" in patch && !patch.bin_cfg?.who) patch = { ...patch, bin_cfg: { ...(patch.bin_cfg ?? {}), who: cur0.bin_cfg.who, ...(cur0.bin_cfg.who_at ? { who_at: cur0.bin_cfg.who_at } : {}) } };
      if (cur0 && "bin_cfg" in patch) {
        const was = isStorageItem(cur0), will = isStorageItem({ ...cur0, ...patch });
        if (was && !will && goodsIn(id) > 0) { warn(tr(`ยังมีของในชั้นนี้ ${goodsIn(id)} รายการ — ย้ายของออกก่อน แล้วค่อยปิดเก็บสินค้า`, `This shelf still holds ${goodsIn(id)} item(s) — move them out before turning storage off`)); return; }
        if (!was && will && !(patch.label ?? cur0.label)) patch = { ...patch, label: nextItemCode(cur0.kind, [...floorRacksAll.map((r) => r.code), ...floorItemsAll.map((x) => x.label).filter(Boolean)], { ...cur0, ...patch }) };
      }
      const pz = floorItemsAll.find((v) => v.id === id && v.parked);
      if (pz) {
        // ตัวที่อยู่ที่พัก: แก้ชื่อ/สี/ช่อง/โซนได้ · ขนาด/ตำแหน่ง ต้องวางกลับลงพื้นก่อน
        if (["pos_x", "pos_y", "width", "depth", "rot", "elev"].some((k) => k in patch)) { warn(`${ITEM_DEF[pz.kind].label} อยู่ที่พัก — วางกลับลงพื้นก่อน แล้วค่อยปรับขนาด/ตำแหน่ง`); return; }
        if (tree) { const why = shrinkWhy(id, { ...tree, items: tree.items.map((v) => (v.id === id ? { ...v, ...patch } : v)) }); if (why) { warn(why); return; } }
        commit((t) => ({ ...t, items: t.items.map((v) => (v.id === id ? { ...v, ...patch } : v)) }), [{ kind: "floor", id: floor.id }], label ?? `แก้${ITEM_DEF[pz.kind].label}`);
        return;
      }
      const it = floorItems.find((v) => v.id === id); if (!it) return;
      const ni = { ...it, ...patch };
      const geo = ["pos_x", "pos_y", "width", "depth"].some((k) => k in patch);
      if (geo && !itemFits(ni, floorItems, floorRacks, fitParts, area.w, area.d)) { warn(`${ITEM_DEF[it.kind].label}ชนชั้นวาง/ผนัง/วัตถุอื่น หรือเกินพื้น`); return; }
      if (patch.label && floorItems.some((v) => v.id !== id && v.label === patch.label) && isStorageItem(ni)) { warn(`รหัส ${patch.label} มีชิ้นอื่นใช้แล้วในชั้นนี้`); return; }
      if (tree && isStorageItem(ni)) { const why = shrinkWhy(id, { ...tree, items: tree.items.map((v) => (v.id === id ? ni : v)) }); if (why) { warn(why); return; } }
      if (geo && !("elev" in patch) && !ITEM_DEF[it.kind].light) ni.elev = itemElevation(ni, floorItems, floorZones);   // โคมไฟคงความสูงเพดาน
      // ย้าย/ยืดโต๊ะ = ของชิ้นเล็กบนโต๊ะคิดความสูงใหม่
      const after = floorItems.map((v) => (v.id === id ? ni : v));
      const fixed = after.map((v) => (v.id !== id && ITEM_DEF[v.kind].small ? { ...v, elev: itemElevation(v, after, floorZones) } : v));
      const changed = new Map(fixed.map((v) => [v.id, v]));
      commit((t) => ({ ...t, items: t.items.map((v) => changed.get(v.id) ?? v) }), [{ kind: "floor", id: floor.id }], label ?? `แก้${ITEM_DEF[it.kind].label}`);
    },
    rotateItem: (id, n = 1) => {
      if (!floor) return;
      const it = floorItems.find((v) => v.id === id); if (!it) return;
      if (ITEM_DEF[it.kind].wall) { warn("ของติดผนังหันออกจากผนังเอง — ลากไปติดผนังด้านอื่นแทน"); return; }
      if (n % 2 === 0) {
        // 180° = กรอบเท่าเดิม แค่หันหน้ากลับด้าน
        commit((t) => ({ ...t, items: t.items.map((v) => (v.id === id ? { ...v, rot: (v.rot + n) % 4 } : v)) }), [{ kind: "floor", id: floor.id }], `หมุน${ITEM_DEF[it.kind].label}`);
        return;
      }
      const others = [...floorRacks, ...structureBlockers(floorParts, area.w, area.d), ...itemBlockers(floorItems.filter((v) => v.id !== id && !(ITEM_DEF[it.kind].small && ITEM_DEF[v.kind].surface)))];
      const nr = rotateRect(it, others, area.w, area.d, Math.min(autoStep, 0.25));
      if (!nr) { warn("ไม่มีที่ว่างพอให้หมุน"); return; }
      const ni = { ...it, ...nr, rot: (it.rot + n) % 4 };
      ni.elev = itemElevation(ni, floorItems, floorZones);
      commit((t) => ({ ...t, items: t.items.map((v) => (v.id === id ? ni : v)) }), [{ kind: "floor", id: floor.id }], `หมุน${ITEM_DEF[it.kind].label}`);
    },
    rotateGroup: (id) => {
      // หมุนทั้งกลุ่ม 90° รอบกลางกลุ่ม (ทุกชิ้นต้องยังอยู่ในพื้นและไม่ชนของนอกกลุ่ม)
      if (!floor) return;
      const ids = new Set(groupIds(id) ?? []); if (ids.size < 2) return;
      const mem = floorItems.filter((v) => ids.has(v.id)), bb = groupBBox(mem);
      const r = rotatePieces(mem.map((v) => ({ ...v, pos_x: v.pos_x - bb.x, pos_y: v.pos_y - bb.y })), bb.w, bb.d, 1);
      const ox = snapTo(bb.x + (bb.w - r.w) / 2, 0.05), oy = snapTo(bb.y + (bb.d - r.d) / 2, 0.05);
      const moved = new Map(r.pieces.map((p) => [p.id, { ...p, pos_x: Math.round((ox + p.pos_x) * 1000) / 1000, pos_y: Math.round((oy + p.pos_y) * 1000) / 1000 }]));
      const rest = floorItems.filter((v) => !ids.has(v.id)), all = [...rest, ...moved.values()];
      if (![...moved.values()].every((v) => itemFits(v, all, floorRacks, fitParts, area.w, area.d))) { warn("หมุนแล้วบางชิ้นชนของอื่นหรือเกินพื้น — ย้ายกลุ่มไปที่โล่งก่อน"); return; }
      commit((t) => ({ ...t, items: t.items.map((v) => moved.get(v.id) ?? v) }), [{ kind: "floor", id: floor.id }], `หมุน${mem[0].grp_label || "กลุ่ม"}`);
    },
    ungroup: (id) => {
      if (!floor) return;
      const ids = new Set(groupIds(id) ?? []); if (!ids.size) return;
      const label = floorItems.find((v) => v.id === id)?.grp_label || "กลุ่ม";
      commit((t) => ({ ...t, items: t.items.map((v) => (ids.has(v.id) ? { ...v, grp: null, grp_label: null, grp_src: null } : v)) }), [{ kind: "floor", id: floor.id }], `แยก${label}`);
      toast.info(`แยก${label} แล้ว — แต่ละชิ้นจัดเองได้ · Ctrl+Z รวมกลับ`);
    },
    openAsShopPlan: async (ids) => {
      // ส่งกลับ (รอบ 5 · ข้อเสนอ 10): วัตถุที่เลือก → ผังร้านใหม่ในแอปจัดร้าน (สำเนา · ผังคลังไม่เปลี่ยน) → เปิดแท็บใหม่
      const list = floorItems.filter((v) => ids.includes(v.id) && !v.parked);
      const data = itemsToShopPlan(list, tr, (it) => itemPrice(it));
      if (!data) { warn(tr("เลือกวัตถุอย่างน้อย 1 ชิ้นก่อน (ชั้นวาง/ผนังส่งไปแอปจัดร้านไม่ได้)", "Select at least 1 object first (racks/walls can't be sent)")); return; }
      const g0 = list[0]?.grp && list.every((v) => v.grp === list[0].grp) ? list[0].grp_label : null;
      const name = (g0 || tr(`จากคลัง ${floor?.name ?? ""} · ${list.length} ชิ้น`, `From warehouse ${floor?.name ?? ""} · ${list.length} pcs`)).slice(0, 80);
      const tab = window.open("about:blank", "_blank");
      try {
        const r = await apiFetch("/api/shop-planner", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, data }) });
        const j = (await r.json().catch(() => null)) as { data?: { id: string }; error?: string } | null;
        if (!r.ok || !j?.data?.id) { tab?.close(); toast.error(j?.error || tr("สร้างผังร้านไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't create the shop plan — try again")); return; }
        const url = `/misc/shop-planner?plan=${j.data.id}`;
        if (tab) tab.location.href = url; else window.open(url, "_blank");
        toast.success(tr(`สร้างผังร้าน "${name}" แล้ว (${data.items.length} ชิ้น) — เปิดในแท็บใหม่ · ผังคลังไม่เปลี่ยน`, `Created shop plan "${name}" (${data.items.length} pcs) — opened in a new tab`));
      } catch { tab?.close(); toast.error(tr("เน็ตหลุด — สร้างผังร้านไม่สำเร็จ", "Network error — couldn't create the plan")); }
    },
    makeGroup: () => {
      // รวมวัตถุที่เลือกไว้เป็นกลุ่มเดียว (ชั้นวาง/โซน/ผนัง ไม่รวม)
      if (!floor) return;
      const ids = new Set(multi.filter((id) => floorItems.some((v) => v.id === id)));
      if (ids.size < 2) { warn("เลือกวัตถุอย่างน้อย 2 ชิ้นก่อน (ชั้นวาง/ผนังรวมกลุ่มไม่ได้)"); return; }
      const grp = newId(), label = `กลุ่ม ${ids.size} ชิ้น`;
      commit((t) => ({ ...t, items: t.items.map((v) => (ids.has(v.id) ? { ...v, grp, grp_label: label, grp_src: null } : v)) }), [{ kind: "floor", id: floor.id }], `รวมเป็น${label}`);
      setSel(null); setMulti([...ids]);
    },
    renameGroup: (id, label) => {
      if (!floor) return;
      const ids = new Set(groupIds(id) ?? []); const v = label.trim().slice(0, 60);
      if (!ids.size || !v) return;
      commit((t) => ({ ...t, items: t.items.map((x) => (ids.has(x.id) ? { ...x, grp_label: v } : x)) }), [{ kind: "floor", id: floor.id }], `ตั้งชื่อกลุ่ม ${v}`);
    },
    openSwap: setSwapId,
    seatBlocked: (it) => seatBlocked(it, floorItems, floorRacks, fitParts, area.w, area.d),
    duplicateItem: (id) => {
      if (!floor) return;
      const it = floorItems.find((v) => v.id === id); if (!it) return;
      let spot: { x: number; y: number } | null = null;
      // มีเก้าอี้: หาที่ที่เก้าอี้ (ทั้งตัวใหม่และตัวเดิม) ไม่ชนก่อน ไม่มีค่อยยอมให้ชน
      const roomy = (c: WhFloorItem) => { const all = [...floorItems, c]; return !seatBlocked(c, all, floorRacks, fitParts, area.w, area.d) && !(seatBlocked(it, all, floorRacks, fitParts, area.w, area.d) && !seatBlocked(it, floorItems, floorRacks, fitParts, area.w, area.d)); };
      for (const strict of catSeatable(it.ref) ? [true, false] : [false]) for (let k = 1; k < 80 && !spot; k++) for (const [sx, sy] of catSeatable(it.ref) && it.rot % 2 ? [[0, 1], [0, -1], [1, 0], [-1, 0]] : [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const c: WhFloorItem = { ...it, id: "new", pos_x: snapTo(it.pos_x + sx * (it.width + 0.1) * Math.ceil(k / 4), 0.01), pos_y: snapTo(it.pos_y + sy * (it.depth + 0.1) * Math.ceil(k / 4), 0.01) };
        if (itemFits(c, floorItems, floorRacks, fitParts, area.w, area.d) && (!strict || roomy(c))) { spot = { x: c.pos_x, y: c.pos_y }; break; }
      }
      if (!spot) { warn("ไม่มีที่ว่างพอสำหรับสำเนา"); return; }
      const used = [...floorRacksAll.map((r) => r.code), ...floorItemsAll.map((x) => x.label).filter(Boolean)];
      const ni: WhFloorItem = { ...it, id: newId(), pos_x: spot.x, pos_y: spot.y, label: isStorageItem(it) ? nextItemCode(it.kind, used, it) : it.label, wheels: it.wheels ? { ...it.wheels, home: null } : it.wheels };
      ni.elev = itemElevation(ni, floorItems, floorZones);
      commit((t) => ({ ...t, items: [...t.items, ni] }), [{ kind: "floor", id: floor.id }], `ทำสำเนา${ITEM_DEF[it.kind].label}`);
      setSel({ kind: "item", id: ni.id });
    },
    deleteItem: (id) => {
      if (!floor) return;
      const it = floorItems.find((v) => v.id === id); if (!it) return;
      if (goodsIn(id)) { toast.warning(`${ITEM_DEF[it.kind].label}${it.label ? ` ${it.label}` : ""} ยังมีของ ${goodsIn(id)} รายการ — ย้ายของออกก่อนแล้วค่อยลบ`); return; }
      const nBox = (data?.boxes ?? []).filter((b) => b.stack_id === id).length;
      commit((t) => ({ ...t, items: t.items.filter((v) => v.id !== id) }), [{ kind: "floor", id: floor.id }], `ลบ${ITEM_DEF[it.kind].label}`);
      setSel(null);
      toast.undo(`ย้าย${ITEM_DEF[it.kind].label}${it.label ? ` ${it.label}` : ""}ไปถังขยะแล้ว${nBox ? ` (กล่อง ${nBox} ใบไปด้วย · คืนกองแล้วกล่องกลับมา)` : ""}`, undo);
    },
    // ── ตัวกั้น ──
    railAroundStairs: (zoneOrPartId) => {
      if (!floor) return;
      const z = floorZones.find((v) => v.id === zoneOrPartId) ?? floorParts.find((v) => v.id === zoneOrPartId);
      if (!z) return;
      const rects = stairRailings({ ...z, style: "style" in z ? z.style : null }, area.w, area.d);
      const made: WhFloorItem[] = [];
      let skipped = 0;
      for (const r of rects) {
        const it: WhFloorItem = { id: newId(), floor_id: floor.id, kind: "railing", label: "", ...r, height: ITEM_DEF.railing.h, elev: 0, rot: r.width >= r.depth ? 0 : 1, color: null, levels: 1, bins: 1 };
        if (itemFits(it, [...floorItems, ...made], floorRacks, fitParts.filter((pp) => pp.id !== zoneOrPartId), area.w, area.d)) made.push(it); else skipped++;
      }
      if (!made.length) { warn("รอบบันไดไม่มีที่ว่างให้ตั้งราว (ติดผนัง/ชั้นวาง/วัตถุอื่น)"); return; }
      commit((t) => ({ ...t, items: [...t.items, ...made] }), [{ kind: "floor", id: floor.id }], "กั้นราวรอบบันได");
      toast.undo(`ตั้งราวกั้นรอบบันไดแล้ว ${made.length} ด้าน (เว้นทางขึ้น)${skipped ? ` · ข้าม ${skipped} ด้านที่ชนของอื่น` : ""}`, undo);
    },
    // ── กองกล่อง ──
    addBox: async (place, size) => {
      if (!floor) return;
      const sz = size ?? SYSTEM_BOX_SIZES[1];
      try {
        await flushNow(); await gate.current;
        const json = await post({ action: "save_box", box: { id: newId(), floor_id: floor.id, ...place, w_cm: sz.w_cm, d_cm: sz.d_cm, h_cm: sz.h_cm, size_name: sz.name, contents: [] } });
        const bx = json.box as WhBox;
        setBoxes((l) => [...l, bx]);
        // กองที่ยังไม่มีชื่อ (เพิ่มก่อนมีระบบกล่อง) = ตั้งชื่อ K-xx ให้ จะได้ค้น/พิมพ์ป้ายรู้ว่ากองไหน
        const st = place.stack_id ? floorItems.find((x) => x.id === place.stack_id) : undefined;
        if (st && !st.label) {
          const used = [...floorRacksAll.map((r) => r.code), ...floorItemsAll.map((v) => v.label).filter(Boolean)];
          const label = nextRackCode(used, "K");
          commit((t) => ({ ...t, items: t.items.map((v) => (v.id === st.id ? { ...v, label } : v)) }), [{ kind: "floor", id: floor.id }], `ตั้งชื่อกอง ${label}`);
        }
        setSel({ kind: "box", id: bx.id });
        toast.undo(`เพิ่มกล่อง ${bx.code} แล้ว`, () => void api.deleteBox(bx, true));
      } catch (e) { toast.error(e instanceof Error ? e.message : "เพิ่มกล่องไม่ได้"); }
    },
    saveBox: async (id, patch) => {
      const cur = (dataRef.current?.boxes ?? []).find((b) => b.id === id); if (!cur) return;
      const next = { ...cur, ...patch };
      setBoxes((l) => l.map((b) => (b.id === id ? next : b)));
      try {
        const json = await post({ action: "save_box", box: next });
        const bx = json.box as WhBox;
        setBoxes((l) => l.map((b) => (b.id === id ? bx : b)));
      } catch (e) { setBoxes((l) => l.map((b) => (b.id === id ? cur : b))); toast.error(e instanceof Error ? e.message : "บันทึกกล่องไม่ได้"); }
    },
    moveBox: async (bx, place, quiet, opt) => {
      const d0 = dataRef.current; if (!d0) return;
      const all = d0.boxes ?? [];
      const live = all.find((b) => b.id === bx.id) ?? bx;
      const from: BoxPlace = { stack_id: live.stack_id, rack_id: live.rack_id, level: live.level, bin: live.bin };
      // กองต้นทางที่ย้ายกล่องใบสุดท้ายออก = เก็บกองทิ้ง (ไม่ทิ้งแท่นเปล่าค้าง · คืนได้ด้วย Ctrl+Z / ปุ่มย้อนกลับ)
      const src = !opt?.keepStacks && live.stack_id && live.stack_id !== place.stack_id ? (d0.items ?? []).find((v) => v.id === live.stack_id && v.kind === "box_stack") : undefined;
      const emptied = src && !all.some((b) => b.id !== live.id && b.stack_id === src.id) ? src : undefined;
      const removed = emptied ?? opt?.removed;
      // วาดที่ใหม่ทันที (ไม่รอเซิร์ฟเวอร์) — เดิมกล่องค้างที่เดิม + กองใหม่โผล่เป็นกองปลอมสูงก่อน แล้วค่อยกลายเป็นกล่องเดียว
      const samePlace = (b: WhBox) => (place.stack_id ? b.stack_id === place.stack_id : !!place.rack_id && b.rack_id === place.rack_id && b.level === place.level && b.bin === place.bin);
      const layer = all.filter((b) => b.id !== live.id && samePlace(b)).reduce((m, b) => Math.max(m, b.layer), 0) + 1;
      const patch: Partial<WhBox> = { stack_id: place.stack_id ?? null, rack_id: place.stack_id ? null : place.rack_id ?? null, level: place.stack_id ? null : place.level ?? null, bin: place.stack_id ? null : place.bin ?? null, layer };
      boxPending.current.set(live.id, patch);
      setBoxes((l) => l.map((b) => (b.id === live.id ? { ...b, ...patch } : b)));
      // เก็บกองต้นทางพร้อมกัน (ไม่ให้เห็นแท่นเปล่าแวบหนึ่ง) · ย้ายไม่สำเร็จ = คืนกองให้
      if (emptied) commit((t) => ({ ...t, items: t.items.filter((v) => v.id !== emptied.id) }), [{ kind: "floor", id: emptied.floor_id }], `เก็บกองว่าง${emptied.label ? ` ${emptied.label}` : ""}`,
        { undo: () => void api.moveBox(live, from, true, { keepStacks: true }), redo: () => void api.moveBox(live, place, true, { keepStacks: true }) });
      try {
        await flushNow(); await gate.current;
        await post({ action: "move_box", id: live.id, ...place });
        boxPending.current.delete(live.id);
        await load(true);
        setSel({ kind: "box", id: live.id });
        if (!quiet) toast.undo(`ย้ายกล่อง ${live.code} แล้ว`, () => {
          // คืนกองต้นทางที่ถูกเก็บไปก่อน (id เดิม = เซิร์ฟเวอร์คืนจากถังขยะ) แล้วย้ายกล่องกลับ · กองปลายทางที่ว่างลงจะถูกเก็บเอง
          if (removed && !(dataRef.current?.items ?? []).some((v) => v.id === removed.id)) commit((t) => ({ ...t, items: [...t.items, removed] }), [{ kind: "floor", id: removed.floor_id }], `คืนกอง${removed.label ? ` ${removed.label}` : ""}`);
          void api.moveBox(live, from, true, { keepStacks: !opt?.created });
        });
      } catch (e) {
        boxPending.current.delete(live.id);
        if (emptied && !(dataRef.current?.items ?? []).some((v) => v.id === emptied.id)) commit((t) => ({ ...t, items: [...t.items, emptied] }), [{ kind: "floor", id: emptied.floor_id }], `คืนกอง${emptied.label ? ` ${emptied.label}` : ""}`);
        toast.error(e instanceof Error ? e.message : "ย้ายกล่องไม่ได้"); void load(true);
      }
    },
    deleteBox: async (bx, quiet) => {
      try {
        await flushNow(); await gate.current;
        await post({ action: "delete_box", id: bx.id });
        await load(true);
        if (sel?.kind === "box" && sel.id === bx.id) setSel(null);
        if (!quiet) toast.undo(`ย้ายกล่อง ${bx.code} ไปถังขยะแล้ว (กล่องข้างบนยุบลงมา)`, async () => { try { await post({ action: "restore", kind: "box", id: bx.id }); await load(true); } catch (e) { toast.error(e instanceof Error ? e.message : "คืนไม่ได้"); } });
      } catch (e) { toast.error(e instanceof Error ? e.message : "ลบกล่องไม่ได้"); }
    },
    resizeBoxes: async (list, size) => {
      const d0 = dataRef.current; if (!d0 || !list.length) return;
      const cur = list.map((b) => (d0.boxes ?? []).find((x) => x.id === b.id) ?? b);
      type Rs = { id: string; w_cm: number; d_cm: number; h_cm: number; size_name: string };
      const prev: Rs[] = cur.map((b) => ({ id: b.id, w_cm: b.w_cm, d_cm: b.d_cm, h_cm: b.h_cm, size_name: b.size_name ?? "" }));
      const next: Rs[] = cur.map((b) => ({ id: b.id, w_cm: size.w_cm, d_cm: size.d_cm, h_cm: size.h_cm, size_name: size.name ?? "" }));
      const apply = async (rows: Rs[]) => {
        setBoxes((l) => l.map((b) => { const r = rows.find((x) => x.id === b.id); return r ? { ...b, ...r } : b; }));
        const json = await post({ action: "resize_boxes", boxes: rows });
        const got = (json.boxes ?? []) as WhBox[];
        setBoxes((l) => l.map((b) => got.find((x) => x.id === b.id) ?? b));
      };
      try {
        await flushNow(); await gate.current;
        await apply(next);
        const label = cur.length === 1 ? tr(`กล่อง ${cur[0].code} เป็น ${size.w_cm}×${size.d_cm}×${size.h_cm} ซม.`, `Box ${cur[0].code} is now ${size.w_cm}×${size.d_cm}×${size.h_cm} cm`)
          : tr(`เปลี่ยนขนาดกล่อง ${cur.length} ใบเป็น ${size.w_cm}×${size.d_cm}×${size.h_cm} ซม.`, `Resized ${cur.length} boxes to ${size.w_cm}×${size.d_cm}×${size.h_cm} cm`);
        toast.undo(label, async () => { try { await apply(prev); } catch { toast.error(tr("คืนขนาดเดิมไม่ได้", "Could not undo")); } });
      } catch (e) {
        setBoxes((l) => l.map((b) => { const r = prev.find((x) => x.id === b.id); return r ? { ...b, ...r } : b; }));
        toast.error(e instanceof Error ? e.message : tr("เปลี่ยนขนาดกล่องไม่ได้", "Could not resize boxes"));
      }
    },
    saveBoxSize: async (sz) => {
      try { await post({ action: "save_box_size", size: sz }); await load(true); toast.success(tr(`บันทึกขนาด "${sz.name}" แล้ว`, `Saved size "${sz.name_en || sz.name}"`)); }
      catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกขนาดไม่ได้"); }
    },
    deleteBoxSize: async (sz) => {
      try {
        await post({ action: "delete_box_size", id: sz.id }); await load(true);
        toast.undo(`ลบขนาด "${sz.name}" แล้ว`, async () => { try { await post({ action: "save_box_size", size: sz }); await load(true); } catch { toast.error("คืนไม่ได้"); } });
      } catch (e) { toast.error(e instanceof Error ? e.message : "ลบขนาดไม่ได้"); }
    },
    findBox: (bx) => {
      // ค้นเจอ → ไปชั้นนั้น + เลือกกล่อง + กรอบส้ม
      const d = dataRef.current; if (!d) return;
      const fl = d.floors.find((f) => f.id === bx.floor_id); const bd = fl ? d.buildings.find((b) => b.id === fl.building_id) : undefined;
      if (!fl || !bd) return;
      setNav({ level: "floor", siteId: bd.site_id, buildingId: bd.id, floorId: fl.id });
      setPreview(null); setMulti([]);
      setTimeout(() => setSel({ kind: "box", id: bx.id }), 0);
    },
    setSearchHits: (ids) => setSearchHits(ids),
    // ── เทมเพลตชั้นวาง ──
    addFromTemplate: (tpl: WhRackTemplate, at?: PlaceSpot) => {
      if (!tree || !floor) return;
      const w = at?.width ?? Math.min(tpl.width, area.w), d = at?.depth ?? Math.min(tpl.depth, area.d);
      const spot = at ? { x: at.pos_x, y: at.pos_y } : findFreeSpot(w, d, [...floorRacks, ...blockers, ...floorZones], area.w, area.d, autoStep) ?? findFreeSpot(w, d, [...groundRacks, ...blockers], area.w, area.d, autoStep);
      if (!spot) { warn("พื้นชั้นนี้ไม่มีที่ว่างพอสำหรับชั้นวางแบบนี้"); return; }
      const r: WhRack = { id: newId(), floor_id: floor.id, code: nextRackCode(floorRacksAll.map((x) => x.code)), pos_x: spot.x, pos_y: spot.y, width: w, depth: d, levels: tpl.levels, bins: tpl.bins,
        warehouse_id: tpl.warehouse_id ?? defaultZone(), color: tpl.color, level_heights: tpl.level_heights };
      commit((t) => ({ ...t, racks: [...t.racks, r] }), [{ kind: "floor", id: floor.id }], `เพิ่มชั้นวาง ${r.code} (${tpl.name})`);
      setMulti([]); setSel({ kind: "rack", id: r.id });
    },
    applyTemplate: (rackId, tpl) => {
      api.updateRack(rackId, { width: tpl.width, depth: tpl.depth, levels: tpl.levels, bins: tpl.bins, level_heights: tpl.level_heights, color: tpl.color, ...(tpl.warehouse_id ? { warehouse_id: tpl.warehouse_id } : {}) });
    },
    saveTemplate: async (rackId) => {
      const r = floorRacks.find((v) => v.id === rackId); const d = dataRef.current; if (!r || !d) return;
      const tpl: WhRackTemplate = { id: newId(), ...templateFromRack(r, `แบบ ${r.code} · ${r.levels} ระดับ ${r.width}×${r.depth} ม.`) };
      const setList = (fn: (l: WhRackTemplate[]) => WhRackTemplate[]) => { const cur = dataRef.current; if (!cur) return; const nd = { ...cur, templates: fn(cur.templates ?? []) }; dataRef.current = nd; setData(nd); };
      setList((l) => [...l, tpl]);
      try {
        await post({ action: "save_template", template: tpl });
        toast.undo("บันทึกเป็นเทมเพลตแล้ว — แก้ชื่อได้ในรายการเทมเพลต", async () => { setList((l) => l.filter((x) => x.id !== tpl.id)); try { await post({ action: "delete_template", id: tpl.id }); } catch { toast.error("ย้อนไม่ได้ ลองอีกครั้ง"); } });
      } catch (e) { setList((l) => l.filter((x) => x.id !== tpl.id)); toast.error(e instanceof Error ? e.message : "บันทึกเทมเพลตไม่ได้"); }
    },
    renameTemplate: async (tpl, name) => {
      const setList = (fn: (l: WhRackTemplate[]) => WhRackTemplate[]) => { const cur = dataRef.current; if (!cur) return; const nd = { ...cur, templates: fn(cur.templates ?? []) }; dataRef.current = nd; setData(nd); };
      const next = { ...tpl, name };
      setList((l) => l.map((x) => (x.id === tpl.id ? next : x)));
      try { await post({ action: "save_template", template: next }); }
      catch (e) { setList((l) => l.map((x) => (x.id === tpl.id ? tpl : x))); toast.error(e instanceof Error ? e.message : "แก้ชื่อไม่ได้"); }
    },
    deleteTemplate: async (tpl) => {
      const setList = (fn: (l: WhRackTemplate[]) => WhRackTemplate[]) => { const cur = dataRef.current; if (!cur) return; const nd = { ...cur, templates: fn(cur.templates ?? []) }; dataRef.current = nd; setData(nd); };
      setList((l) => l.filter((x) => x.id !== tpl.id));
      try {
        await post({ action: "delete_template", id: tpl.id });
        toast.undo(`ลบเทมเพลต "${tpl.name}" แล้ว`, async () => { setList((l) => [...l, tpl]); try { await post({ action: "restore_template", id: tpl.id }); } catch { toast.error("คืนไม่ได้ ลองอีกครั้ง"); void load(true); } });
      } catch (e) { setList((l) => [...l, tpl]); toast.error(e instanceof Error ? e.message : "ลบไม่ได้"); }
    },
    // ── ประวัติผังชั้น ──
    saveVersion: async (label) => {
      if (!floor) return;
      try {
        await flushNow(); await gate.current;
        await post({ action: "save_version", floor_id: floor.id, label, auto: false });
        toast.success("จดเวอร์ชันผังแล้ว");
        void loadVersions(floor.id);
      } catch (e) { toast.error(e instanceof Error ? e.message : "จดเวอร์ชันไม่ได้"); }
    },
    renameVersion: async (v, label) => {
      setVersions((l) => l?.map((x) => (x.id === v.id ? { ...x, label } : x)) ?? l);
      try { await post({ action: "rename_version", id: v.id, label }); }
      catch (e) { setVersions((l) => l?.map((x) => (x.id === v.id ? v : x)) ?? l); toast.error(e instanceof Error ? e.message : "แก้ชื่อไม่ได้"); }
    },
    deleteVersion: async (v) => {
      setVersions((l) => l?.filter((x) => x.id !== v.id) ?? l);
      if (preview?.id === v.id) setPreview(null);
      try {
        await post({ action: "delete_version", id: v.id });
        toast.undo("ลบเวอร์ชันแล้ว", async () => { try { await post({ action: "undelete_version", id: v.id }); if (floor) void loadVersions(floor.id); } catch { toast.error("คืนไม่ได้ ลองอีกครั้ง"); } });
      } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่ได้"); if (floor) void loadVersions(floor.id); }
    },
    previewVersion: (v) => { setPreview(v); clearSel(); },
    applyVersion: async (v) => {
      if (!floor) return;
      const fid = floor.id;
      try {
        await flushNow(); await gate.current;
        // จดผังตอนนี้ไว้ก่อนย้อน → ย้อนผิดก็กลับมาได้จากประวัติ (และ Ctrl+Z)
        await post({ action: "save_version", floor_id: fid, auto: true, label: `อัตโนมัติ · ก่อนย้อนไป ${v.label || fmtTime(v.created_at)}` });
      } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); return; }
      const fix = <X extends { floor_id: string }>(list: X[]) => list.map((x) => ({ ...x, floor_id: fid }));
      commit((t) => ({ ...t, racks: [...t.racks.filter((r) => r.floor_id !== fid), ...fix(v.snapshot.racks)], zones: [...t.zones.filter((z) => z.floor_id !== fid), ...fix(v.snapshot.zones)], parts: [...t.parts.filter((x) => x.floor_id !== fid), ...fix(v.snapshot.parts ?? [])], items: [...t.items.filter((x) => x.floor_id !== fid), ...fix(v.snapshot.items ?? [])] }),
        [{ kind: "floor", id: fid }], `ย้อนผังเป็น ${v.label || fmtTime(v.created_at)}`);
      setPreview(null); clearSel();
      toast.undo(`ย้อนผังชั้นนี้เป็นเวอร์ชัน ${v.label || fmtTime(v.created_at)} แล้ว`, undo);
      setTimeout(() => void loadVersions(fid), 1500);
    },
    restore: async (item: WhTrashItem) => {
      if (draftRef.current) { toast.info("อยู่ในโหมดทดลอง — คืนจากถังขยะได้ในผังจริงเท่านั้น (กด \"ออก\" ที่แถบเหลืองก่อน)"); return; }
      if (pending.current.size || flushing.current) { toast.info("รอบันทึกผังให้เสร็จก่อน แล้วกดคืนอีกครั้ง"); return; }
      const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", kind: item.kind, id: item.id }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) { toast.warning(json.error ?? "คืนไม่ได้"); return; }
      undoStack.current = []; setUndoCount(0);   // ผังเปลี่ยนจากฝั่งเซิร์ฟเวอร์ → ล้างประวัติย้อนกลับในเครื่อง
      await load(true);
      toast.success(`คืน ${item.label} แล้ว`);
    },
  };

  // ── ของในช่อง ชั้นวาง/ตู้ (บันทึกทันที · ปุ่มย้อนในแจ้งผล) · สต็อกจริงแตะเฉพาะ ย้ายข้ามโซน / ของเสีย / ของหาย / ปรับตามผลนับ ──
  const reloadQuiet = async () => { await load(true); void loadStock(); };
  const holderName = (id: string | null | undefined) => (tree && id ? holderOf(tree, id)?.title ?? "?" : "?");
  const zoneName = (id: string | null | undefined) => { const z = data?.stockZones.find((x) => x.id === id); return z ? z.code.replace(/^WH-/, "") : "?"; };
  /** ย้อนรายการสต็อก (โอน/ตัด) ที่คลัง 3D ทำ */
  const undoStock = async (movementId: unknown) => { if (movementId) await post({ action: "undo_stock_move", movement_id: movementId }); };
  const binOps: BinOps = {
    add: async (spot, sku, qty) => {
      try {
        await flushNow(); await gate.current;   // ชั้นวาง/ตู้ที่เพิ่งวาง ต้องบันทึกขึ้นเซิร์ฟเวอร์ก่อน
        const json = await post({ action: "save_bin_item", item: { id: newId(), ...spot, sku_id: sku.id, code: sku.code, name: sku.name, parent_code: sku.parent_code ?? null, qty, unit: sku.uom_name ?? null, image_url: sku.image_url ?? null } });
        const it = json.item as WhBinItem, prev = json.prev as WhBinItem | null;
        setBinItems((l) => (json.created ? [...l, it] : l.map((x) => (x.id === it.id ? it : x))));
        void loadStock();
        const where = `${holderName(spot.rack_id ?? spot.item_id)} ระดับ ${spot.level}`;
        toast.undo(json.created ? `ใส่ ${sku.code} ×${qty} ลง${where}แล้ว` : `เพิ่ม ${sku.code} อีก ${qty} (รวม ${it.qty}) ใน${where}แล้ว`, async () => {
          try { await post(json.created ? { action: "restore_bin_state", items: [], remove: [it.id] } : { action: "restore_bin_state", items: [prev], remove: [] }); await reloadQuiet(); }
          catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); }
        });
        return true;
      } catch (e) { toast.error(e instanceof Error ? e.message : "ใส่ของไม่ได้"); return false; }
    },
    update: async (item, patch) => {
      const next = { ...item, ...patch };
      setBinItems((l) => l.map((x) => (x.id === item.id ? next : x)));
      try {
        const json = await post({ action: "save_bin_item", item: next });
        setBinItems((l) => l.map((x) => (x.id === item.id ? (json.item as WhBinItem) : x)));
        void loadStock();
        toast.undo(`แก้ ${item.code || item.name} เป็น ${next.qty} แล้ว`, async () => {
          try { await post({ action: "save_bin_item", item }); setBinItems((l) => l.map((x) => (x.id === item.id ? item : x))); void loadStock(); }
          catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); }
        });
      } catch (e) { setBinItems((l) => l.map((x) => (x.id === item.id ? item : x))); toast.error(e instanceof Error ? e.message : "บันทึกไม่ได้"); }
    },
    move: async (item, to, qty) => {
      const d = dataRef.current; if (!d || !tree) return;
      const fromH = holderOf(tree, holderIdOf(item));
      const prevBox = "box_id" in to ? (d.boxes ?? []).find((b) => b.id === to.box_id) : undefined;
      const toHid = "box_id" in to ? prevBox?.rack_id ?? null : (to.rack_id ?? to.item_id ?? null);
      const toZone = toHid ? holderOf(tree, toHid)?.warehouse_id ?? null : null;
      const prevTarget = "box_id" in to ? undefined : (d.binItems ?? []).find((x) => x.id !== item.id && holderIdOf(x) === toHid && x.level === to.level && x.bin === to.bin && sameProduct(x, item));
      // ข้อเสนอ 2: ข้ามโซน = โอนสต็อกจริง → ถามยืนยันก่อน
      const cross = !!(fromH?.warehouse_id && toZone && fromH.warehouse_id !== toZone && item.sku_id);
      if (cross && !(await askConfirm({
        title: "ย้ายข้ามโซนสต็อก = โอนสต็อกจริง",
        message: `จะโอนสต็อก ${item.code} จำนวน ${qty}${item.unit ? ` ${item.unit}` : ""} จากโซน ${zoneName(fromH!.warehouse_id)} ไปโซน ${zoneName(toZone)} — ยอดสต็อกทั้ง 2 โซนจะเปลี่ยนทันที (ย้อนได้ด้วยปุ่มย้อนในแจ้งผล = โอนกลับ)`,
        confirmText: "โอนสต็อกและย้าย",
      }))) return;
      try {
        await flushNow(); await gate.current;
        const json = await post({ action: "move_bin_item", id: item.id, qty, ...to, confirm_transfer: cross });
        await reloadQuiet();
        const dest = "box_id" in to ? `กล่อง ${String(json.box_code ?? prevBox?.code ?? "")}` : `${holderName(toHid)} ระดับ ${to.level}`;
        if (!("box_id" in to) && toHid) { const h = holderOf(tree, toHid); setSel({ kind: h?.kind === "item" ? "item" : "rack", id: toHid, level: to.level, bin: to.bin }); setSearchHits([`bin:${toHid}:${to.level}:${to.bin}`]); }
        toast.undo(`ย้าย ${item.code || item.name} ×${qty} ไป ${dest} แล้ว${json.movement_id ? ` · โอนสต็อก ${zoneName(fromH?.warehouse_id)}→${zoneName(toZone)}` : ""}`, async () => {
          try {
            await undoStock(json.movement_id);
            if (prevBox) await post({ action: "save_box", box: prevBox });
            await post({ action: "restore_bin_state", items: [item, ...(prevTarget ? [prevTarget] : [])], remove: (json.created as string[] | undefined) ?? [] });
            await reloadQuiet();
          } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); void reloadQuiet(); }
        });
      } catch (e) { toast.error(e instanceof Error ? e.message : "ย้ายไม่ได้"); void reloadQuiet(); }
    },
    pick: async (item, qty, reason, note) => {
      try {
        const json = await post({ action: "pick_bin_item", id: item.id, qty, reason, note });
        await reloadQuiet();
        const what = reason === "sale" ? "หยิบไปขาย/ส่ง (ไม่แตะสต็อก)" : reason === "scrap" ? "ย้ายเป็นของเสีย (โอนสต็อกไป WH-SCRAP)" : "แจ้งของหาย (ปรับลดสต็อก)";
        toast.undo(`${item.code || item.name} ×${qty} ${what}`, async () => {
          try { await undoStock(json.movement_id); await post({ action: "restore_bin_state", items: [item], remove: [] }); await reloadQuiet(); }
          catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); void reloadQuiet(); }
        });
        return true;
      } catch (e) { toast.error(e instanceof Error ? e.message : "หยิบออกไม่ได้"); return false; }
    },
    count: async (holder, counts, adds) => {
      const before = (dataRef.current?.binItems ?? []).filter((x) => counts.some((c) => c.id === x.id));
      try {
        await flushNow(); await gate.current;
        const json = await post({ action: "count_bins", counts, adds: adds.map((a) => ({ rack_id: a.rack_id ?? null, item_id: a.item_id ?? null, level: a.level, bin: a.bin, sku_id: a.sku.id, code: a.sku.code, name: a.sku.name, parent_code: a.sku.parent_code ?? null, qty: a.qty, unit: a.sku.uom_name ?? null, image_url: a.sku.image_url ?? null })) });
        await reloadQuiet();
        toast.undo(`บันทึกผลนับ ${holder.title} แล้ว (${json.changed ?? 0} รายการ)`, async () => {
          try { await post({ action: "restore_bin_state", items: before, remove: [] }); await reloadQuiet(); toast.info("คืนจำนวนเดิมแล้ว — ของที่เพิ่มจากใบนับ ลบเองได้ที่แผง"); }
          catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); }
        });
        return true;
      } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกผลนับไม่ได้"); return false; }
    },
    adjustToLocated: async (skuId, zoneId, label) => {
      if (!(await askConfirm({ title: "ปรับยอดสต็อกในระบบ", message: `${label} (โซน ${zoneName(zoneId)}) — ยอดสต็อกจริงจะเปลี่ยนให้เท่ากับของที่จดไว้ในช่องทุกช่องของโซนนี้ ปรับเฉพาะเมื่อจดของครบทุกช่องแล้ว`, confirmText: "ปรับยอด" }))) return;
      try {
        const json = await post({ action: "adjust_to_located", sku_id: skuId, warehouse_id: zoneId });
        await loadStock();
        if (!json.movement_id) { toast.info("ยอดตรงกันอยู่แล้ว"); return; }
        toast.undo(`ปรับยอดสต็อกแล้ว ${Number(json.sys)} → ${Number(json.located)}`, async () => {
          try { await undoStock(json.movement_id); await loadStock(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่ได้"); }
        });
      } catch (e) { toast.error(e instanceof Error ? e.message : "ปรับยอดไม่ได้"); }
    },
    remove: async (item) => {
      setBinItems((l) => l.filter((x) => x.id !== item.id));
      try {
        await post({ action: "delete_bin_item", id: item.id });
        void reloadQuiet();   // ถังขยะ
        toast.undo(`ลบ ${item.code || item.name} ออกจากช่องแล้ว (อยู่ในถังขยะ · ไม่แตะสต็อก)`, async () => {
          try { await post({ action: "restore", kind: "bin_item", id: item.id }); await reloadQuiet(); }
          catch (e) { toast.error(e instanceof Error ? e.message : "คืนไม่ได้"); }
        });
      } catch (e) { setBinItems((l) => [...l, item]); toast.error(e instanceof Error ? e.message : "ลบไม่ได้"); }
    },
  };
  /** ไปที่ช่อง (ค้นเจอ / กดแถวในของทั้งชั้น) + ไฮไลต์ช่อง */
  const goBin = (floorId: string, holderId: string, level: number, bin: number, hits?: string[]) => {
    const d = dataRef.current; if (!d) return;
    const fl = d.floors.find((f) => f.id === floorId); const bd = fl ? d.buildings.find((b) => b.id === fl.building_id) : undefined;
    if (!fl || !bd) return;
    const kind = d.racks.some((r) => r.id === holderId) ? "rack" : "item";
    setNav({ level: "floor", siteId: bd.site_id, buildingId: bd.id, floorId: fl.id });
    setPreview(null); setMulti([]);
    setSearchHits(hits ?? [`bin:${holderId}:${level}:${bin}`, holderId]);
    setTimeout(() => setSel({ kind, id: holderId, level, bin }), 0);
  };
  const goFloorRow = (r: WhFloorContentRow) => {
    if (!floor) return;
    if (r.rack_id && r.level && r.bin && !r.box_id) { goBin(floor.id, r.rack_id, r.level, r.bin); return; }
    const bx = (dataRef.current?.boxes ?? []).find((b) => b.id === r.box_id);
    if (bx) { setSearchHits([bx.id]); api.findBox(bx); }
  };

  // ── เมนูคลิกขวา (2026-12-18 · เจ้าของเลือก "ชั้นเหล็กนับสต๊อก + คลิกขวา แบบ A · ข้อเสนอ 1 2 3") ──
  // คลิกขวาไม่ลาก / นิ้วกดค้าง ที่ชิ้น = คำสั่งของชิ้นนั้น (จัดผัง: แก้ หมุน สำเนา เก็บสินค้า ที่พัก ลบ · ดูของ: ของในชั้น นับ พิมพ์ป้าย คัดลอกรหัส)
  // ที่พื้นว่าง = วางชิ้นล่าสุดตรงนี้ · ยกเลิกเลือก · มุมกล้อง · ซ่อนชื่อ — ทุกคำสั่งมีปุ่มปกติอยู่แล้ว (เมนูเป็นทางลัด) · แก้ผ่านประวัติ = Ctrl+Z ได้
  const onStageContext = (p: string | null, cx: number, cy: number, fl: { x: number; y: number } | null, cam: { reset: () => void }) => {
    if (heldRef.current) return;   // ถือของอยู่: คลิกขวา = ยกเลิกถือ (ตัววาดจัดการเอง)
    const at = { clientX: cx, clientY: cy };
    const camItem: ContextMenuItem = { key: "cam", label: tr("จัดมุมกล้องใหม่", "Reset camera"), icon: "i:maximize", onSelect: cam.reset };
    const k0 = parsePick(p), at0 = k0?.kind === "person" ? seats.get(k0.id)?.item : k0?.kind === "spot" ? { id: k0.id } : undefined;
    const k = k0?.kind === "person" || k0?.kind === "spot" ? parsePick(at0 ? `i:${at0.id}` : null) : k0;
    if (nav.level === "site" && !preview && tree) {
      const bId = k?.kind === "building" ? k.id : k?.kind === "bfloor" ? tree.floors.find((f) => f.id === k.id)?.building_id : undefined, b = tree.buildings.find((v) => v.id === bId);
      if (b) {
        const edit: ContextMenuItem[] = editable ? [
          { key: "copy", label: tr("ก๊อปตึกนี้", "Copy building"), icon: "i:copy", shortcut: "Ctrl+D", onSelect: () => api.copyBuilding(b.id) },
          { key: "flip", label: tr("พลิกตึก", "Flip building"), icon: "i:arrows-horizontal", shortcut: "Shift+H", onSelect: () => api.flipBuilding(b.id) },
          { key: "edit", label: tr("แก้ชื่อ ขนาด ดีไซน์", "Edit name, size, design"), icon: "i:adjustments", onSelect: () => setSel({ kind: "building", id: b.id }) }] : [];
        if (editable) setSel({ kind: "building", id: b.id });
        ctxMenu.open(at, [...edit, { key: "in", label: editable ? tr("แก้ชั้นในตึก", "Edit floors") : tr("ดูทั้งตึก", "View building"), icon: "i:stack-2", onSelect: () => goBuilding(b.id) },
          ...(editable ? [{ key: "del", label: tr("ลบตึก (ถังขยะ)", "Delete (trash)"), icon: "i:trash", danger: true, onSelect: () => api.deleteBuilding(b.id) } as ContextMenuItem] : []), camItem], { title: b.name });
        return;
      }
      ctxMenu.open(at, [...(editable ? [{ key: "add", label: tr("เพิ่มตึก", "Add building"), icon: "i:plus", onSelect: api.addBuilding } as ContextMenuItem] : []), camItem]); return;
    }
    if (preview || nav.level !== "floor" || !floor || !tree) { ctxMenu.open(at, [camItem]); return; }
    if (k && (k.kind === "item" || k.kind === "rack" || k.kind === "part")) {
      const id = k.id, kind = k.kind;
      const it = kind === "item" ? floorItemsAll.find((v) => v.id === id) : undefined;
      const rk = kind === "rack" ? floorRacksAll.find((v) => v.id === id) : undefined;
      const pt = kind === "part" ? floorParts.find((v) => v.id === id) : undefined;
      if (!it && !rk && !pt) return;
      const holder = kind !== "part" ? holderOf(tree, id) : null;
      const title = holder?.title ?? (it ? `${itemDisplayName(it, tr)}${it.label ? ` ${it.label}` : ""}` : pt ? PART_KIND_LABEL[pt.kind] ?? "" : "");
      const select = () => { setMulti([]); setSel({ kind, id }); };
      const items: ContextMenuItem[] = [];
      if (editable) {
        items.push({ key: "edit", label: tr("แก้ไข (เปิดแผง)", "Edit (open panel)"), icon: "i:adjustments", onSelect: select });
        if (!(it && ITEM_DEF[it.kind].wall)) items.push({ key: "rot", label: tr("หมุน 90°", "Rotate 90°"), icon: "i:refresh", onSelect: () => onRotate(id) });
        items.push({ key: "dup", label: tr("ทำสำเนา", "Duplicate"), icon: "i:copy", onSelect: () => { if (it) api.duplicateItem(id); else if (pt) api.duplicatePart(id); else { select(); setCtxDup((n) => n + 1); } } });
        if (it && catSeatable(it.ref)) {
          const on = !!it.bin_cfg?.seat && it.bin_cfg.seat !== "none";
          items.push({ key: "seat", type: "check", checked: on, label: tr("มีเก้าอี้", "With chair"), icon: "i:armchair", onSelect: () => api.updateItem(id, { bin_cfg: { seat: on ? "none" : "back" } }, on ? tr("เอาเก้าอี้ออก", "Remove chair") : tr("ใส่เก้าอี้", "Add chair")) });
        }
        if (it && !it.parked && canSeat(it)) {
          items.push({ key: "who", label: tr("เลือกพนักงานประจำที่นี่", "Assign a person here"), icon: "i:users", onSelect: () => setSeatPick(id) });
          for (const w of whoOf(it)) if (seats.get(w)?.item.id === id) items.push({ key: `out-${w}`, label: tr(`เอา${nameOf(w)}ออก`, `Remove ${nameOf(w)}`), icon: "i:x", onSelect: () => removeStaff(w) });
        }
        if (it && isMachine(it.ref) && !it.parked) items.push({ key: "swap", label: tr("เปลี่ยนชนิดเครื่อง", "Change machine type"), icon: "i:needle-thread", onSelect: () => setSwapId(id) });
        if (it && catStorable(it.ref) && !ITEM_DEF[it.kind].storage) {
          const on = isStorageItem(it);
          items.push({ key: "store", type: "check", checked: on, label: tr("เก็บสินค้าได้ (นับสต๊อก)", "Holds stock (countable)"), icon: "i:package",
            onSelect: () => api.updateItem(id, { bin_cfg: on ? null : { store: true } }, on ? tr("ปิดเก็บสินค้า", "Turn storage off") : tr("เปิดเก็บสินค้า", "Turn storage on")) });
        }
        if ((it || rk) && parkable(id) && !it?.parked && !rk?.parked) items.push({ key: "park", label: tr("ย้ายไปที่พัก", "Move to parking"), icon: "i:parking", onSelect: () => parkPiece(id) });
        items.push({ key: "del", label: tr("ลบ (ถังขยะ)", "Delete (trash)"), icon: "i:trash", danger: true, onSelect: () => { if (it) api.deleteItem(id); else if (pt) api.deletePart(id); else api.deleteRack(id); } });
      } else if (holder) {
        items.push({ key: "view", label: tr("ดูของในชั้น", "View contents"), icon: "i:list", onSelect: select });
        items.push({ key: "count", label: tr("นับสต๊อกชั้นนี้", "Count this shelf"), icon: "i:clipboard-check", onSelect: () => setRackPop(id) });
        items.push({ key: "print", label: tr("พิมพ์ป้ายช่อง", "Print slot labels"), icon: "i:printer", onSelect: () => { window.open(`/inventory/layout/rack-labels?ids=${id}`, "_blank", "noopener"); } });
        items.push({ key: "code", label: tr(`คัดลอกรหัส ${holder.code}`, `Copy code ${holder.code}`), icon: "i:clipboard", onSelect: () => { void navigator.clipboard?.writeText(holder.code).then(() => toast.success(tr("คัดลอกแล้ว", "Copied")), () => undefined); } });
      } else {
        items.push({ key: "view", label: tr("ดูรายละเอียด", "Details"), icon: "i:info-circle", onSelect: select });
      }
      ctxMenu.open(at, items, { title });
      return;
    }
    // ที่พื้นว่าง / โซน
    const items: ContextMenuItem[] = [];
    const last = lastHoldRef.current;
    if (editable && last && fl) items.push({ key: "again", label: tr(`วาง${heldLabel(last)}ตรงนี้`, `Place ${heldLabel(last)} here`), icon: "i:plus", onSelect: () => { heldRef.current = { ...last, rot: 0 }; placeHeld(fl.x, fl.y, false); } });
    if (k?.kind === "zone" && editable) items.push({ key: "zone", label: tr("แก้โซนนี้", "Edit this zone"), icon: "i:adjustments", onSelect: () => { setMulti([]); setSel({ kind: "zone", id: k.id }); } });
    if (editable && floor && !k) items.push({ key: "flipf", label: tr("พลิกเฉพาะชั้นนี้", "Flip this floor only"), icon: "i:arrows-horizontal", shortcut: "Shift+H", onSelect: () => api.flipFloor(floor.id) });
    if (sel || multi.length) items.push({ key: "clear", label: tr("ยกเลิกเลือก", "Clear selection"), icon: "i:x", onSelect: clearSel });
    items.push(camItem, { key: "labels", type: "check", checked: hideLabels, label: tr("ซ่อนชื่อชั้น", "Hide labels"), icon: "i:tag-off", shortcut: "L", onSelect: toggleLabels });
    ctxMenu.open(at, items);
  };

  ctxDupRef.current = () => api.duplicate();

  /** ปุ่มลูกศร → ระยะในผัง ตามทิศที่ตาเห็นบนจอ (หมุนกล้องแล้วลูกศรขวายังไปทางขวา) */
  const arrowDir = (k: string, st: number): { x: number; y: number } | null => {
    const v = k === "arrowleft" ? [-1, 0] : k === "arrowright" ? [1, 0] : k === "arrowup" ? [0, 1] : k === "arrowdown" ? [0, -1] : null;
    if (!v) return null;
    nudge.current.key = `${sel?.kind ?? ""}:${sel && "id" in sel ? sel.id : ""}:${multi.join(",")}`;
    const d = stageApi.current?.screenDir(v[0], v[1]) ?? { x: v[0], y: -v[1] };
    return { x: d.x * st, y: d.y * st };
  };
  /** ปุ่มลูกศรบนจอมือถือ = ขยับ 1 ช่องตาราง (ทางเดียวกับแป้นพิมพ์) */
  const nudgeBy = (k: string) => {
    const d = arrowDir(k, snapStep); if (!d) return;
    if (sel?.kind === "part" || sel?.kind === "item") api.moveSelectedBy(d.x, d.y); else api.moveBy(d.x, d.y);
  };
  keyRef.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    const tag = el?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
    if (document.querySelector("[role='dialog'][aria-modal='true']")) return;   // มีป๊อปเปิดอยู่ = ไม่แย่งปุ่ม
    if (e.key === "Alt" && editable && nav.level === "floor") { e.preventDefault(); return; }   // Alt = ขยับละเอียด ไม่เปิดเมนูเบราว์เซอร์
    const k = shortcutKey(e);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (mod && k === "z") { e.preventDefault(); undo(); return; }
    if (!mod && !e.altKey && k === "l" && nav.level === "floor") { e.preventDefault(); toggleLabels(); return; }
    if (editable && nav.level === "site" && sel?.kind === "building") {
      if (mod && k === "d") { e.preventDefault(); api.copyBuilding(sel.id); }
      else if (e.shiftKey && !mod && !e.altKey && (k === "h" || k === "v")) { e.preventDefault(); if (!e.repeat) doFlip(sel.id, null, k === "h" ? "x" : "y"); }   // ทันที + ย้อนได้
      else if (!mod && !e.altKey && (k === "delete" || k === "backspace")) { e.preventDefault(); api.deleteBuilding(sel.id); }
      else if (k === "escape") clearSel();
      return;
    }
    if (!editable || nav.level !== "floor") return;
    if (mod && k === "d") { e.preventDefault(); if (sel?.kind === "part") api.duplicatePart(sel.id); else if (sel?.kind === "item") api.duplicateItem(sel.id); else if (selectedIds.length) api.duplicate(); return; }
    if (mod || (e.altKey && !k.startsWith("arrow"))) return;
    // พลิกทั้งชั้น = เปิดภาพตัวอย่างก่อนเสมอ (อาจทับช่องบันได) · เลือกชิ้นอยู่ = ไม่ทำ กันเข้าใจผิดว่าพลิกแค่ชิ้น
    if (e.shiftKey && (k === "h" || k === "v")) { if (floor && !preview && !sel && !selectedIds.length && !heldRef.current) { e.preventDefault(); if (draftRef.current) api.flipFloor(floor.id); else setFlipAsk({ b: floor.building_id, f: floor.id, axis: k === "h" ? "x" : "y" }); } return; }
    if (k === "escape" && armed) { setArmed(null); return; }
    if (k === "escape" && man) { setMan(null); return; }
    if (k === "escape" && heldRef.current) { setHeld(null); return; }
    if (k === "escape") { if (preview) setPreview(null); clearSel(); setPickMany(false); return; }
    if (sel?.kind === "box") {
      if (k === "delete" || k === "backspace") { e.preventDefault(); const bx = (data?.boxes ?? []).find((b) => b.id === sel.id); if (bx) void api.deleteBox(bx); }
      return;
    }
    if (sel?.kind === "part" || sel?.kind === "item") {
      if (k === "delete" || k === "backspace") { e.preventDefault(); if (sel.kind === "part") api.deletePart(sel.id); else api.deleteItem(sel.id); return; }
      const st = e.altKey ? FINE_STEP : e.shiftKey ? 1 : snapStep;
      const d1 = arrowDir(k, st);
      if (d1) { e.preventDefault(); api.moveSelectedBy(d1.x, d1.y); }
      return;
    }
    if (!selectedIds.length) return;
    if (k === "delete" || k === "backspace") { e.preventDefault(); api.deleteSelected(); return; }
    const step = e.altKey ? FINE_STEP : e.shiftKey ? 1 : snapStep;
    const d2 = arrowDir(k, step);
    if (d2) { e.preventDefault(); api.moveBy(d2.x, d2.y); }
  };

  /** แก้รายการกล่องในเครื่อง (ไม่ผ่านประวัติย้อน Ctrl+Z — กล่องบันทึกทันทีทีละคำสั่ง) */
  /** ของในชั้นวาง/ตู้ (ของวางตรง + กล่องในช่องชั้นวาง) — ข้อเสนอ 4 กันลบที่ยังมีของ */
  /** ลดระดับ/ช่อง (หรือหดชั้นเลื่อน) ทั้งที่ยังมีของในส่วนที่จะตัด = ห้าม (เจ้าของสั่ง 2026-12-05) */
  function shrinkWhy(id: string, next: Pick<WhLayoutTree, "racks" | "items">): string | null {
    const d = dataRef.current; if (!d || !tree) return null;
    const a = holderOf(tree, id), b = holderOf(next, id);
    if (!a || !b) return null;
    return shrinkBlock(a, b, d.binItems ?? [], d.boxes ?? []);
  }
  function goodsIn(id: string): number { const d = dataRef.current; if (!d) return 0; return (d.binItems ?? []).filter((x) => holderIdOf(x) === id).length + (d.boxes ?? []).filter((b) => b.rack_id === id).length; }
  function setBinItems(fn: (l: WhBinItem[]) => WhBinItem[]) { const cur = dataRef.current; if (!cur) return; const nd = { ...cur, binItems: fn(cur.binItems ?? []) }; dataRef.current = nd; setData(nd); }
  function setBoxes(fn: (l: WhBox[]) => WhBox[]) { const cur = dataRef.current; if (!cur) return; const nd = { ...cur, boxes: fn(cur.boxes ?? []) }; dataRef.current = nd; setData(nd); }
  /** ลากกล่องไปวาง: บนกอง = ซ้อนบนสุด · ในชั้นวาง = ช่องตรงนั้น (ระดับเดิม/ระดับ 1) · พื้นว่าง = ตั้งกองใหม่ */
  const dropBox = async (boxId: string, x: number, y: number) => {
    if (!floor) return;
    const bx = (dataRef.current?.boxes ?? []).find((b) => b.id === boxId); if (!bx) return;
    const t = boxDropTarget(bx, x, y); if (!t) return;
    if (t.kind === "stack") { if (t.st.id !== bx.stack_id) await api.moveBox(bx, { stack_id: t.st.id }); return; }
    if (t.kind === "rack") { await api.moveBox(bx, { rack_id: t.rack.id, level: t.level, bin: t.bin }); return; }
    if (!t.ok) { warn("วางกล่องตรงนั้นไม่ได้ (ชนของอื่น) — ลากไปบนกองหรือชั้นวาง หรือที่ว่าง"); return; }
    const srcEmptied = t.srcEmptied;
    const ni: WhFloorItem = { ...t.ni, id: newId() };
    const from: BoxPlace = { stack_id: bx.stack_id, rack_id: bx.rack_id, level: bx.level, bin: bx.bin }, to: BoxPlace = { stack_id: ni.id };
    // 1 ครั้งในประวัติ = ตั้งกองใหม่ (+ เก็บกองเดิมที่ว่าง) · Ctrl+Z = กล่องกลับที่เดิมด้วย (เดิมย้อนแล้วกล่องหายไปกับกองใหม่)
    commit((t) => ({ ...t, items: [...t.items.filter((v) => v.id !== srcEmptied?.id), ni] }), [{ kind: "floor", id: floor.id }], `ย้ายกล่อง ${bx.code} ตั้งกอง ${ni.label}`,
      { undo: () => void api.moveBox(bx, from, true, { keepStacks: true }), redo: () => void api.moveBox(bx, to, true, { keepStacks: true }) });
    await api.moveBox(bx, to, false, { keepStacks: true, removed: srcEmptied, created: true });
  };
  /** เครื่องมือวาดผนัง/ราวกั้น: ลากบนพื้นเสร็จ = ผนังภายใน หรือ ราวกั้นใหม่ (ชนของอื่น/เกินพื้น = ไม่รับ) */
  const drawWall = (r: StageRect, kind: "wall" | "rail" = "wall", step = snapStep) => {
    if (!floor || nav.level !== "floor") return;
    if (kind === "rail") {
      const it: WhFloorItem = { id: newId(), floor_id: floor.id, kind: railPick.kind, label: "", pos_x: r.x, pos_y: r.y, width: r.w, depth: r.d, height: railPick.h, elev: 0, rot: r.w >= r.d ? 0 : 1, color: railPick.color, levels: 1, bins: 1 };
      if (!itemFits(it, floorItems, floorRacks, fitParts, area.w, area.d)) { warn("ราวกั้นทับชั้นวาง/ผนัง/วัตถุ หรือเกินพื้น — ลากใหม่ในที่ว่าง"); return; }
      const fix = new Map(aimCell ? trimCorners(it, floorItems.filter((x) => RAIL_KINDS.some((k) => k.kind === x.kind) && !(Number(x.rot) % 1)), step).map((x) => [x.id, x] as const) : []);
      commit((t) => ({ ...t, items: [...t.items.map((x) => fix.get(x.id) ?? x), it] }), [{ kind: "floor", id: floor.id }], `วาด${ITEM_DEF[railPick.kind].label}`);
      setMulti([]); setSel(null);   // วาดเสร็จ = อยู่ในเครื่องมือวาดต่อ ไม่เด้งไปหน้าตั้งค่า (เจ้าของขอ 2026-12-18)
      return;
    }
    const rr = { pos_x: r.x, pos_y: r.y, width: r.w, depth: r.d };
    // วาดผนังแบบพิเศษ (กระจก/ครึ่งบน/รั้ว ฯลฯ) ตรงแนวผนังรอบตึก = เจาะผนังรอบตึกช่วงนั้น แล้วใส่ผนังแบบที่เลือกแทน
    //   (บั๊ก 2026-12-18 เจ้าของเจอ: เดิมวาดแล้ว "ไม่ขึ้น" — ถ้าเคยเจาะไว้ = ปิดกลับเป็นผนังทึบ · ถ้ายังไม่เจาะ = ขึ้นเตือนว่ามีผนังอยู่แล้ว)
    if (wallStyle !== "solid") {
      const horiz = r.w >= r.d;
      const plan = planWallErase(floorParts, area.w, area.d, horiz ? { horiz, a: r.x, b: r.x + r.w, at: r.y + r.d / 2 } : { horiz, a: r.y, b: r.y + r.d, at: r.x + r.w / 2 }, 0.3);
      if (plan.kind === "perimeter") {
        // ประตู/หน้าต่างเดิมตรงนั้นยังอยู่ — ย้ายไปติดบนผนังแบบใหม่เอง (openingSeg ให้ผนังพิเศษก่อนผนังรอบตึก)
        const len = horiz ? area.w : area.d;
        const c0 = Math.max(0, Math.min(horiz ? r.x : r.y, len)), c1 = Math.max(0, Math.min(horiz ? r.x + r.w : r.y + r.d, len));
        if (c1 - c0 < 0.5) { warn("ผนังสั้นเกินไป — ลากให้ยาวอย่างน้อย 50 ซม."); return; }
        const r3 = (v: number) => Math.round(v * 1000) / 1000;
        const g = plan.gap;
        const span = horiz ? { pos_x: r3(c0), pos_y: g.pos_y, width: r3(c1 - c0), depth: g.depth } : { pos_x: g.pos_x, pos_y: r3(c0), width: g.width, depth: r3(c1 - c0) };
        const same = (v: WhFloorPart) => v.kind === "wall" && Math.abs(v.pos_x - span.pos_x) < 0.02 && Math.abs(v.pos_y - span.pos_y) < 0.02 && Math.abs(v.width - span.width) < 0.02 && Math.abs(v.depth - span.depth) < 0.02;
        if (floorParts.some(same)) { warn("ตรงนี้มีผนังแบบนี้อยู่แล้ว (ไม่วาดซ้อน)"); return; }
        const drop = new Set(plan.drop.filter((o) => o.kind === "gap").map((o) => o.id));
        const gap: WhFloorPart = { id: newId(), floor_id: floor.id, kind: "gap", label: "", ...g, sill_h: null, height: null };
        const np: WhFloorPart = { id: newId(), floor_id: floor.id, kind: "wall", label: "", ...span, style: wallStyle };
        commit((t) => ({ ...t, parts: [...t.parts.filter((v) => !drop.has(v.id)), gap, np] }), [{ kind: "floor", id: floor.id }], `วาดผนัง${styleDef("wall", wallStyle).label}ที่ผนังรอบตึก`);
        setMulti([]); setSel(null);
        toast.undo(`ใส่ผนัง${styleDef("wall", wallStyle).label}แทนผนังรอบตึก ${Math.round((c1 - c0) * 10) / 10} ม. แล้ว`, undo);
        return;
      }
    }
    // วาดตรงแนวผนังรอบตึกที่เจาะช่องโล่งไว้ = ปิดช่องกลับ (บั๊ก 2026-12-10: เดิมผนังเลยขอบพื้นครึ่งหนึ่ง → โดนปัดตก)
    const restore = planWallRestore(floorParts, area.w, area.d, rr);
    if (restore) {
      const drop = new Set(restore.drop.map((g) => g.id));
      const keep: WhFloorPart[] = restore.keep.map((k) => ({ id: newId(), floor_id: floor.id, kind: "gap", label: "", ...k, sill_h: null, height: null }));
      commit((t) => ({ ...t, parts: [...t.parts.filter((v) => !drop.has(v.id)), ...keep] }), [{ kind: "floor", id: floor.id }], "ปิดช่องโล่งผนังรอบตึก");
      setMulti([]); setSel(null);
      toast.undo(keep.length ? "ปิดช่องโล่งผนังรอบตึกช่วงที่วาดแล้ว" : "ปิดช่องโล่งผนังรอบตึกกลับเต็มแล้ว", undo);
      return;
    }
    const horiz = r.w >= r.d, at = horiz ? r.y + r.d / 2 : r.x + r.w / 2, edge = horiz ? [0, area.d] : [0, area.w];
    if (edge.some((e) => Math.abs(at - e) <= 0.15)) { warn("ตรงนี้มีผนังรอบตึกอยู่แล้ว — ใช้ยางลบ (E) เจาะ หรือวาดเข้ามาในพื้น"); return; }
    const fit = clampIntoFloor(rr, area.w, area.d, 0.5, aimCell ? 0.2 : 0.5);
    if (!fit) { warn("ผนังเลยขอบพื้น — ลากให้อยู่ในตึก"); return; }
    const np: WhFloorPart = { id: newId(), floor_id: floor.id, kind: "wall", label: "", ...fit, style: wallStyle === "solid" ? null : wallStyle };
    if (!fitsPart(np)) {
      // บอกชัดว่าชนอะไร (ผนังกับผนัง/เสา/โซนสี/ทางเดินบนพื้น ไม่นับว่าชน)
      const rk = floorRacks.find((v) => rectsOverlap(v, np)), it = rk ? null : floorItems.find((v) => !isRaisedWallItem(v) && rectsOverlap(v, np));
      warn(rk ? `ผนังทับชั้นวาง ${rk.code} — ลากเลี่ยง หรือย้ายชั้นวางก่อน` : it ? `ผนังทับ${ITEM_DEF[it.kind]?.label ?? "วัตถุ"}${it.label ? ` ${it.label}` : ""} — ลากเลี่ยง หรือย้ายของก่อน` : "ผนังเลยขอบพื้น — ลากให้อยู่ในตึก");
      return;
    }
    const fix = new Map(aimCell ? trimCorners(np, floorParts.filter((v) => v.kind === "wall"), step).map((v) => [v.id, v] as const) : []);
    commit((t) => ({ ...t, parts: [...t.parts.map((v) => fix.get(v.id) ?? v), np] }), [{ kind: "floor", id: floor.id }], wallStyle === "solid" ? "วาดผนัง" : `วาดผนัง${styleDef("wall", wallStyle).label}`);
    setMulti([]); setSel(null);   // วาดเสร็จ = วาดต่อได้เลย ไม่เด้งไปหน้าตั้งค่าผนัง (เจ้าของขอ 2026-12-18)
  };
  /** วาดเป็นกล่อง: คิดชิ้นที่จะได้จริง (ภาพตัวอย่างตอนลาก กับตอนบันทึก ใช้ตัวเดียวกัน) · null = ไม่ใช่กล่อง */
  const RAIL_T = 0.08;
  /** ผนัง (และราวกั้น ถ้ากำลังวาดราว) เดิมบนชั้นนี้ ที่เส้นใหม่ต่อ/ใช้ร่วมได้ */
  const drawLines = (kind: "wall" | "rail") => {
    const walls = floorParts.filter((p) => p.kind === "wall");
    return kind === "wall" ? walls : [...walls, ...floorItems.filter((x) => RAIL_KINDS.some((k) => k.kind === x.kind) && !(Number(x.rot) % 1) && Math.min(x.width, x.depth) <= 0.12)];
  };
  const aimCell = drawShape.aim === "cell";
  /** เล็งเป็นช่อง: เส้นตรงในช่อง (ภาพตัวอย่าง = ของที่บันทึก) */
  const drawLineCell = (a: { x: number; y: number }, b: { x: number; y: number }, kind: "wall" | "rail", step: number): StageRect | null => {
    if (!floor || nav.level !== "floor" || !aimCell) return null;
    const r = cellLine(a, b, { W: area.w, D: area.d, step, t: kind === "wall" ? WALL_T : RAIL_T, lines: drawLines(kind), onEdge: kind === "wall" });
    return { x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth };
  };
  const boxBuild = (a0: { x: number; y: number }, b0: { x: number; y: number }, kind: "wall" | "rail", step: number) => {
    if (!floor || nav.level !== "floor") return null;
    const a = aimCell ? cellBoxPoint(a0, step, area.w, area.d) : a0, b = aimCell ? cellBoxPoint(b0, step, area.w, area.d) : b0;
    const plan = planBox(a, b, { W: area.w, D: area.d, t: kind === "wall" ? WALL_T : RAIL_T, lines: drawLines(kind), ...(aimCell ? { tol: step / 2 + 0.05, maxTol: 1.05 } : { tol: snapStep / 2 + 0.05 }) });
    if (!plan) return null;
    let bad: string | null = plan.pieces.length ? null : tr("มีผนังครบทุกด้านแล้ว", "Already walled on every side"), door: WhFloorPart | null = null, noDoor: string | null = null;
    const parts: WhFloorPart[] = [], items: WhFloorItem[] = [];
    if (kind === "rail") {
      for (const p of plan.pieces) items.push({ id: newId(), floor_id: floor.id, kind: railPick.kind, label: "", ...p.rect, height: railPick.h, elev: 0, rot: p.rect.width >= p.rect.depth ? 0 : 1, color: railPick.color, levels: 1, bins: 1 });
      if (items.some((it) => !itemFits(it, floorItems, floorRacks, fitParts, area.w, area.d))) bad = tr("ราวกั้นทับของที่มีอยู่", "Railing hits something");
      return { plan, parts, items, door, noDoor, bad };
    }
    for (const p of plan.pieces) parts.push({ id: newId(), floor_id: floor.id, kind: "wall", label: "", ...p.rect, style: wallStyle === "solid" ? null : wallStyle });
    if (!bad && parts.some((p) => !fitsPart(p))) {
      const rk = floorRacks.find((v) => parts.some((p) => rectsOverlap(v, p))), it = rk ? null : floorItems.find((v) => !isRaisedWallItem(v) && parts.some((p) => rectsOverlap(v, p)));
      const itName = it ? it.label || tr(ITEM_DEF[it.kind]?.label ?? "วัตถุ", ITEM_EN[it.kind] ?? "an item") : "";
      bad = rk ? tr(`ทับชั้นวาง ${rk.code}`, `Hits rack ${rk.code}`) : it ? tr(`ทับ${itName}`, `Hits ${itName}`) : tr("ทับของที่มีอยู่", "Hits something");
    }
    if (!bad && drawShape.door !== "none") {
      const side = drawShape.door, spot = boxDoor(plan, side), nm = tr(BOX_SIDE_NAME[side][0], BOX_SIDE_NAME[side][1]);
      if (!spot) noDoor = plan.shared.includes(side) ? tr(`ด้าน${nm}ใช้ผนังเดิม จึงยังไม่มีประตู`, `${nm} side reuses an existing wall, so no door was added`) : tr(`ด้าน${nm}สั้นเกินไป จึงยังไม่มีประตู`, `${nm} side is too short for a door`);
      else {
        const all = [...floorParts, ...parts], base: WhFloorPart = { id: newId(), floor_id: floor.id, kind: "door", label: "", ...spot.rect };
        const sw = spot.swings.find((s) => partFits({ ...base, swing: s }, all, solidForParts, area.w, area.d));
        if (sw) door = { ...base, swing: sw }; else noDoor = tr(`หน้าประตูด้าน${nm}มีของขวาง จึงยังไม่มีประตู`, `Something blocks the ${nm.toLowerCase()} door, so none was added`);
      }
    }
    return { plan, parts, items, door, noDoor, bad };
  };
  const m2 = (v: number) => Math.round(v * 100) / 100;
  /** ภาพตัวอย่างตอนลาก · Shift ค้าง = สลับเส้น/กล่องชั่วคราว */
  const boxDraw = (a: { x: number; y: number }, b: { x: number; y: number }, kind: "wall" | "rail", shift: boolean, step: number): StageBoxPreview | null => {
    if ((drawShape[kind] === "box") === shift) return null;
    const r = boxBuild(a, b, kind, step); if (!r) return null;
    const toR = (v: { pos_x: number; pos_y: number; width: number; depth: number }) => ({ x: v.pos_x, y: v.pos_y, w: v.width, d: v.depth });
    return { rects: [...[...r.parts, ...r.items].map(toR), ...(r.door ? [{ ...toR(r.door), sub: true }] : [])], area: { x: r.plan.x0, y: r.plan.y0, w: r.plan.w, d: r.plan.d },
      label: tr(`${m2(r.plan.w)} × ${m2(r.plan.d)} ม. · ${r.plan.area} ตร.ม.`, `${m2(r.plan.w)} × ${m2(r.plan.d)} m · ${r.plan.area} m²`), bad: r.bad };
  };
  const drawBoxShape = (a: { x: number; y: number }, b: { x: number; y: number }, kind: "wall" | "rail", step: number) => {
    const r = boxBuild(a, b, kind, step); if (!r || !floor) return;
    if (r.bad) { warn(tr(`วาดกล่องตรงนี้ไม่ได้: ${r.bad}`, `Can't draw the box here: ${r.bad}`)); return; }
    const name = kind === "wall" ? tr("ผนังกล่อง", "wall box") : tr("ราวกั้นกล่อง", "railing box"), size = `${m2(r.plan.w)} × ${m2(r.plan.d)}`;
    // 1 ครั้งในประวัติ = ย้อนกลับทีเดียวหายทั้งกล่อง
    commit((t) => ({ ...t, parts: [...t.parts, ...r.parts, ...(r.door ? [r.door] : [])], items: [...t.items, ...r.items] }), [{ kind: "floor", id: floor.id }], tr(`วาด${name} ${size} ม.`, `Draw ${name} ${size} m`));
    setMulti([]); setSel(null);
    const more = [r.plan.shared.length ? tr(`ใช้ผนังเดิม ${r.plan.shared.length} ด้าน`, `reused ${r.plan.shared.length} existing side(s)`) : null, r.noDoor].filter(Boolean).join(" · ");
    toast.undo(tr(`วาด${name} ${size} ม. แล้ว${more ? ` · ${more}` : ""}`, `Drew ${name} ${size} m${more ? ` · ${more}` : ""}`), undo);
  };
  /** ปุ่มเลือก เส้นตรง/กล่อง บนสุดของแผงผนังและราวกั้น */
  const shapePick = (kind: "wall" | "rail") => (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="mb-1 text-xs text-slate-500">{tr("รูปที่จะวาด", "Shape to draw")}</p>
          <div className="grid grid-cols-2 gap-1">
            {([["line", "เส้นตรง", "Line"], ["box", "กล่อง", "Box"]] as const).map(([k, th, en]) => (
              <GlyphTile key={k} glyph={`draw:${k}`} label={tr(th, en)} on={drawShape[kind] === k} onClick={() => { setDrawShape({ ...drawShape, [kind]: k }); setTool(kind); }} />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs text-slate-500">{tr("เล็งแบบ", "Aim")}</p>
          <div className="grid grid-cols-2 gap-1">
            {([["cell", "ในช่อง", "In cell", "กดช่องไหน ผนังอยู่กลางช่องนั้น", "The wall runs through the middle of the cell you press"], ["line", "เกาะเส้น", "On line", "ผนังเกาะเส้นตารางที่ใกล้ที่สุด", "The wall sticks to the nearest grid line"]] as const).map(([k, th, en, tipTh, tipEn]) => (
              <GlyphTile key={k} glyph={`aim:${k}`} label={tr(th, en)} title={tr(tipTh, tipEn)} on={drawShape.aim === k} onClick={() => { setDrawShape({ ...drawShape, aim: k }); setTool(kind); }} />
            ))}
          </div>
        </div>
      </div>
      <p className="mt-1 hidden text-xs text-slate-500 md:block">{tr("กด Shift ค้างตอนลาก = สลับเส้น/กล่อง", "Hold Shift while dragging to swap line/box")}</p>
    </div>
  );
  // ── ยางลบผนัง + ถังสี (เจ้าของเลือก 2026-12-09: แตะ = ทั้งเส้น · ลาก = เป็นช่วง · ถังสี แตะ = ทั้งห้อง · ลาก = สี่เหลี่ยม) ──
  const legendRows = useMemo(() => paintLegend(floorZones, data?.stockZones ?? [], data?.zoneColors ?? {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tree, floor?.id, data?.stockZones, data?.zoneColors]);
  /** ประตู/หน้าต่างที่จะหายไปด้วย → ถามก่อน (ช่องโล่งเดิมรวมเข้าช่องใหม่ ไม่ต้องถาม) */
  const confirmOpenings = async (drop: WhFloorPart[]) => {
    const real = drop.filter((o) => o.kind !== "gap");
    if (!real.length) return true;
    const names = real.map((o) => `${PART_KIND_LABEL[o.kind]}${o.label ? ` ${o.label}` : ""}`).join(", ");
    return askConfirm({ title: "ลบผนังช่วงนี้?", message: <>ช่วงที่ลบมี <b>{names}</b> อยู่ — จะย้ายไปถังขยะด้วย (กดย้อนกลับได้ทั้งชุด)</>, confirmText: "ลบด้วยกัน" });
  };
  const applyErase = async (plan: WallErasePlan, span?: [number, number]) => {
    if (!floor || plan.kind === "none") { warn("ลากตามแนวผนังที่จะลบ (หรือแตะที่ผนัง)"); return; }
    if (!(await confirmOpenings(plan.drop))) return;
    const drop = new Set(plan.drop.map((o) => o.id));
    if (plan.kind === "interior") {
      const w = plan.wall;
      const pieces: WhFloorPart[] = plan.keep.map((k, i) => ({ ...w, ...k, id: i === 0 ? w.id : newId() }));
      // ผนังที่ซ้อนอยู่แนวเดียวกัน (เช่น ผนังกระจกที่วาดซ้ำหลายรอบ) = ลบช่วงเดียวกันไปด้วย ไม่ต้องลบทีละชั้น (บั๊ก 2026-12-18)
      const horiz = w.width >= w.depth, cc = horiz ? w.pos_y + w.depth / 2 : w.pos_x + w.width / 2;
      const [lo, hi] = span ?? (horiz ? [w.pos_x, w.pos_x + w.width] : [w.pos_y, w.pos_y + w.depth]);
      const stacked = floorParts.filter((v) => v.kind === "wall" && v.id !== w.id && (v.width >= v.depth) === horiz && Math.abs((horiz ? v.pos_y + v.depth / 2 : v.pos_x + v.width / 2) - cc) < 0.05
        && Math.min(hi, horiz ? v.pos_x + v.width : v.pos_y + v.depth) - Math.max(lo, horiz ? v.pos_x : v.pos_y) > 0.05);
      for (const v of stacked) {
        const v0 = horiz ? v.pos_x : v.pos_y, v1 = v0 + (horiz ? v.width : v.depth), r = (x: number) => Math.round(x * 1000) / 1000;
        const cut = (a: number, b: number): WhFloorPart => ({ ...v, id: newId(), ...(horiz ? { pos_x: r(a), width: r(b - a) } : { pos_y: r(a), depth: r(b - a) }) });
        if (lo - v0 >= 0.2) pieces.push(cut(v0, lo));
        if (v1 - hi >= 0.2) pieces.push(cut(hi, v1));
      }
      const gone = new Set([w.id, ...stacked.map((v) => v.id)]);
      commit((t) => ({ ...t, parts: [...t.parts.filter((v) => !gone.has(v.id) && !drop.has(v.id)), ...pieces] }), [{ kind: "floor", id: floor.id }], pieces.length ? "ลบผนังเป็นช่วง" : "ลบผนัง");
      setSel(null); setMulti([]);
      toast.undo(`${pieces.length ? "ตัดผนังออกช่วงหนึ่ง" : "ย้ายผนังไปถังขยะ"}${plan.drop.length ? ` + ช่องเปิด ${plan.drop.length} ชิ้น` : ""}แล้ว`, undo);
      return;
    }
    const gap: WhFloorPart = { id: newId(), floor_id: floor.id, kind: "gap", label: "", ...plan.gap, sill_h: null, height: null };
    commit((t) => ({ ...t, parts: [...t.parts.filter((v) => !drop.has(v.id)), gap] }), [{ kind: "floor", id: floor.id }], "เจาะช่องโล่งผนังรอบตึก");
    setSel(null); setMulti([]);
    toast.undo(`เจาะช่องโล่งผนังรอบตึก ${Math.round(Math.max(gap.width, gap.depth) * 10) / 10} ม. (ผนังรอบตึกลบทั้งเส้นไม่ได้)`, undo);
  };
  const eraseAt = (ev: StageFloorToolEvent) => {
    if (!floor) return;
    if (ev.rect) {
      const r = ev.rect, horiz = r.w >= r.d;
      void applyErase(planWallErase(floorParts, area.w, area.d, horiz ? { horiz, a: r.x, b: r.x + r.w, at: r.y + r.d / 2 } : { horiz, a: r.y, b: r.y + r.d, at: r.x + r.w / 2 }), horiz ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
      return;
    }
    const pp = parsePick(ev.pick ?? null), pk = pp?.kind === "person" ? `i:${seats.get(pp.id)?.item.id ?? ""}` : ev.pick ?? "";   // ยางลบโดนตัวคน = โดนโต๊ะ/เครื่องของเขา
    if (pk.startsWith("w:edge:")) {
      // แตะผนังรอบตึก = เจาะช่องโล่ง 2 ม. ตรงที่แตะ
      const side = pk.slice(7), horiz = side === "n" || side === "s";
      const at = side === "n" ? -WALL_T / 2 : side === "s" ? area.d + WALL_T / 2 : side === "w" ? -WALL_T / 2 : area.w + WALL_T / 2;
      const c = horiz ? ev.x : ev.y;
      void applyErase(planWallErase(floorParts, area.w, area.d, { horiz, a: c - 1, b: c + 1, at }));
      return;
    }
    if (pk.startsWith("p:")) {
      const p = floorParts.find((v) => v.id === pk.slice(2));
      if (!p) return;
      if (p.kind === "wall") {
        const drop = openingsOnWall(p, floorParts, area.w, area.d);
        void applyErase({ kind: "interior", wall: p, keep: [], drop });
        return;
      }
      api.deletePart(p.id);   // ประตู/หน้าต่าง/ช่องโล่ง/เสา/บันได = ลบชิ้นนั้น (ช่องโล่ง = ผนังกลับมา)
      return;
    }
    if (pk.startsWith("z:")) { const z = floorZones.find((v) => v.id === pk.slice(2)); if (z) api.deleteZone(z.id); return; }
    warn("ยางลบ: แตะที่ผนัง/โซนสี หรือลากตามแนวผนัง");
  };
  const paintAt = (ev: StageFloorToolEvent) => {
    if (!floor) return;
    const rects = ev.rect ? [{ pos_x: Math.max(0, ev.rect.x), pos_y: Math.max(0, ev.rect.y), width: Math.min(ev.rect.w, area.w - Math.max(0, ev.rect.x)), depth: Math.min(ev.rect.d, area.d - Math.max(0, ev.rect.y)) }] : roomRectsAt(floorParts, area.w, area.d, ev.x, ev.y);
    if (!rects?.length || rects.some((r) => r.width < 0.5 || r.depth < 0.5)) { warn(ev.rect ? "สี่เหลี่ยมเล็กไป หรืออยู่นอกพื้น" : "แตะในห้อง (ไม่ใช่บนผนัง) เพื่อเติมสีทั้งห้อง"); return; }
    const label = brush.label.trim() || "โซนสี";
    const made: WhFloorZone[] = rects.map((r) => ({ id: newId(), floor_id: floor.id, label, kind: "paint", ...r, style: null, color: brush.warehouse_id ? null : brush.color, warehouse_id: brush.warehouse_id }));
    // ปูทับ = แทนโซนสีเดิมที่ถูกปิดเกือบหมด (≥ 90% ของชิ้น) · ทับบางส่วน = ซ้อนอยู่ใต้สีใหม่
    const ov = (z: WhFloorZone, r: { pos_x: number; pos_y: number; width: number; depth: number }) => Math.max(0, Math.min(z.pos_x + z.width, r.pos_x + r.width) - Math.max(z.pos_x, r.pos_x)) * Math.max(0, Math.min(z.pos_y + z.depth, r.pos_y + r.depth) - Math.max(z.pos_y, r.pos_y));
    const inside = (z: WhFloorZone) => rects.reduce((sum, r) => sum + ov(z, r), 0) >= z.width * z.depth * 0.9;
    const replaced = new Set(floorZones.filter((z) => z.kind === "paint" && inside(z)).map((z) => z.id));
    commit((t) => ({ ...t, zones: [...t.zones.filter((z) => !replaced.has(z.id)), ...made] }), [{ kind: "floor", id: floor.id }], `ปูพื้นสี ${label}`);
    setSel(null); setMulti([]);
    toast.undo(`ปูพื้นสี "${label}" ${Math.round(made.reduce((s, z) => s + z.width * z.depth, 0) * 10) / 10} ตร.ม.${replaced.size ? ` (ทับสีเดิม ${replaced.size} ชิ้น)` : ""}`, undo);
  };
  const onFloorTool = (t: "erase" | "paint", ev: StageFloorToolEvent) => {
    if (!editable || !floor || nav.level !== "floor" || preview) return;
    if (t === "erase") eraseAt(ev); else paintAt(ev);
  };
  // ออกจากโหมดจัดผัง = เครื่องมือที่ใช้ได้แค่ตอนจัดผัง กลับเป็น "เลือก"
  useEffect(() => { if ((!editable || nav.level !== "floor") && (tool === "wall" || tool === "rail" || tool === "erase" || tool === "paint" || tool === "wallpaint")) setTool("select"); else if (!editable && tool === "resize") setTool("select"); }, [editable, tool, nav.level]);
  const selPart = sel?.kind === "part" ? floorParts.find((x) => x.id === sel.id) : undefined;
  // หมุนได้: ชั้นวาง · โซนพื้น · ผนังภายใน · บันได (ประตู/หน้าต่างหมุนตามผนัง · เสาไม่ต้องหมุน)
  const rotTarget = selPart ? (selPart.kind === "wall" || selPart.kind === "stairs" ? selPart.id : null) : sel?.kind === "item" ? sel.id : selectedIds.length === 1 ? selectedIds[0] : multi.length > 1 && groupIds(multi[0])?.length === multi.length ? multi[0] : null;
  const dupOk = !!selPart || sel?.kind === "item" || selectedIds.length > 0;
  // เครื่องมือที่ใช้ตรงนี้ไม่ได้ = สีเทาอยู่ที่เดิม + บอกเหตุผล (ข้อเสนอ 3) · คนไม่มีสิทธิ์จัดผังเห็นแค่ 4 ตัวพื้นฐาน
  escBusy.current = !!(armed || man || held || sel || multi.length || pickMany || preview);
  const canLayout = !!data?.canEdit;
  const whyEdit = editable ? undefined : tr("กดปุ่ม \"จัดผัง\" ก่อน", "switch to Layout mode first");
  const whyFloor = whyEdit ?? (nav.level === "floor" ? undefined : tr("เข้าไปในชั้นก่อน", "open a floor first"));
  const whySite = whyEdit ?? (nav.level === "site" ? undefined : tr("ใช้ได้ที่หน้าทุกตึก", "go to the all-buildings view first"));
  const whyPick = tr("เลือกชิ้นในภาพก่อน", "select a piece first"), whyB = whySite ?? (sel?.kind === "building" ? undefined : tr("เลือกตึกก่อน", "select a building first"));
  const toolGroups: BoardToolGroup[] = [
    { key: "tool", label: tr("เครื่องมือ", "Tools"), tools: wh3dBaseTools(tr, tool, setTool, editable) },
    ...(canLayout ? [{ key: "edit", label: tr("จัดผัง", "Layout"), tools: [
      { key: "box", icon: "i:direct-select", label: tr("ตีกรอบเลือก", "Box select"), hotkey: "B", hint: tr("มือถือ", "Phone"), why: whyFloor, active: tool === "box", onClick: () => setTool("box") },
      { key: "resize", icon: "i:dimensions", label: tr("ปรับขนาด", "Resize"), hotkey: "S", why: whyEdit ?? (nav.level === "building" ? tr("เข้าไปในชั้น หรือไปหน้าทุกตึกก่อน", "open a floor or the all-buildings view first") : undefined), active: tool === "resize", onClick: () => setTool("resize") },
      { key: "wall", icon: WALL_TOOL_TINT[wallStyle] ? `i:wall#${WALL_TOOL_TINT[wallStyle]}` : "i:wall", label: `${tr("วาดผนัง", "Draw wall")} · ${tr((PART_STYLES.wall.find((x) => x.key === wallStyle)?.short ?? ""), PART_STYLE_EN[`wall:${wallStyle}`] ?? (PART_STYLES.wall.find((x) => x.key === wallStyle)?.short ?? ""))}`, hotkey: "W", why: whyFloor, active: tool === "wall", onClick: () => setTool("wall"),
          // กดปุ่ม = ป๊อปเลือกแบบผนังใต้ปุ่ม · เลือกแล้วปิดเอง วาดต่อได้เลย (เจ้าของเลือกแบบ A 2026-12-18)
          panel: (close: () => void) => (
            <div className="w-[17rem] space-y-2">
              {shapePick("wall")}
              {drawShape.wall === "box" && (
                <div>
                  <p className="mb-1 text-xs text-slate-500">{tr("ประตูของกล่อง (ด้านตามแปลน)", "Door on the box (plan side)")}</p>
                  <div className="grid grid-cols-5 gap-1">
                    {(["none", ...BOX_SIDES] as const).map((s) => (
                      <GlyphTile key={s} glyph={`boxdoor:${s}`} label={s === "none" ? tr("ไม่มี", "None") : tr(BOX_SIDE_NAME[s][0], BOX_SIDE_NAME[s][1])} on={drawShape.door === s} onClick={() => { setDrawShape({ ...drawShape, door: s }); setTool("wall"); }} />
                    ))}
                  </div>
                </div>
              )}
              <p className="!mb-[-2px] text-xs text-slate-500">{tr("แบบผนังที่จะวาด", "Wall type to draw")}</p>
              <div className="grid grid-cols-3 gap-1.5">
                {PART_STYLES.wall.map((st) => (
                  <GlyphTile key={st.key} glyph={`wall:${st.key}`} label={tr(st.short, PART_STYLE_EN[`wall:${st.key}`] ?? st.short)} title={tr(st.label, PART_STYLE_EN[`wall:${st.key}`] ?? st.label)}
                    on={wallStyle === st.key} onClick={() => { setWallStyle(st.key); setTool("wall"); close(); }} />
                ))}
              </div>
            </div>
          ) },
        { key: "rail", icon: `i:minus#${(railPick.color ?? ITEM_DEF[railPick.kind].color).slice(1)}`, label: `${tr("วาดราวกั้น", "Draw railing")} · ${tr(ITEM_DEF[railPick.kind].label, ITEM_EN[railPick.kind] ?? ITEM_DEF[railPick.kind].label)}`, hotkey: "G", why: whyFloor, active: tool === "rail", onClick: () => setTool("rail"),
          panel: (close: () => void) => (
            <div className="w-[18rem] space-y-2">
              {shapePick("rail")}
              <div>
                <p className="mb-1 text-xs text-slate-500">{tr("ชนิดราว", "Railing type")}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {RAIL_KINDS.map((k) => {
                    const on = railPick.kind === k.kind, col = ITEM_DEF[k.kind].color;
                    return (
                      <button key={k.kind} type="button" aria-pressed={on} onClick={() => { setRailPick({ kind: k.kind, h: ITEM_DEF[k.kind].h, color: null }); setTool("rail"); }}
                        className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-700 ring-2 ring-blue-200" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                        <svg viewBox="0 0 40 24" width="40" height="24" aria-hidden>{k.pic(col)}</svg>
                        <span>{tr(ITEM_DEF[k.kind].label, ITEM_EN[k.kind] ?? ITEM_DEF[k.kind].label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs text-slate-500">{tr("ความสูง", "Height")}</p>
                <div className="flex gap-1">
                  {[0.9, 1, 1.2].map((h) => (
                    <button key={h} type="button" aria-pressed={Math.abs(railPick.h - h) < 0.01} onClick={() => setRailPick({ ...railPick, h })}
                      className={`h-7 flex-1 rounded-md border text-xs ${Math.abs(railPick.h - h) < 0.01 ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{h} {tr("ม.", "m")}</button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs text-slate-500">{tr("สี", "Colour")}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[null, "#EF9F27", "#E24B4A", "#F2C200", "#1D9E75", "#378ADD", "#444441", "#FFFFFF"].map((c) => {
                    const shown = c ?? ITEM_DEF[railPick.kind].color, on = (railPick.color ?? null) === c;
                    return (
                      <button key={c ?? "def"} type="button" aria-pressed={on} title={c ? c : tr("สีเริ่มของชนิดนี้", "Default colour")} aria-label={c ? c : tr("สีเริ่มของชนิดนี้", "Default colour")}
                        onClick={() => { setRailPick({ ...railPick, color: c }); close(); }}
                        className={`relative h-7 w-7 rounded-full border ${on ? "ring-2 ring-blue-400 ring-offset-1" : "border-slate-300"}`} style={{ background: shown }}>
                        {c == null && <span className="absolute inset-0 flex items-center justify-center text-[9px] font-medium text-white mix-blend-difference">{tr("เดิม", "Def")}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="button" onClick={close} className="h-8 w-full rounded-lg bg-slate-800 text-xs text-white hover:bg-slate-700">{tr("เริ่มวาด", "Start drawing")}</button>
            </div>
          ) },
        { key: "erase", icon: "i:eraser", label: tr("ยางลบผนัง", "Wall eraser"), hotkey: "E", hint: tr("แตะ = ทั้งเส้น · ลาก = ช่วง", "Tap = whole wall · drag = part"), why: whyFloor, active: tool === "erase", onClick: () => setTool("erase") },
        { key: "paint", icon: "i:paint", label: tr("ปูพื้นสี", "Floor colour"), hotkey: "P", hint: tr("แตะ = ทั้งห้อง · ลาก = สี่เหลี่ยม", "Tap = whole room · drag = rectangle"), why: whyFloor, active: tool === "paint", onClick: () => setTool("paint") },
        { key: "wallpaint", icon: "i:brush", label: tr("ทาสีผนัง", "Paint walls"), hotkey: "T", why: whyFloor, hint: tr("คลิกผนัง/เสา = ทา · Alt+คลิก = ดูดสี", "Click wall/column = paint · Alt+click = pick"), active: tool === "wallpaint", onClick: () => setTool("wallpaint") },
    ] }] : []),
    ...(canLayout ? [{ key: "obj", label: tr("ชิ้นที่เลือก", "Selected piece"), tools: [
      { key: "rotate", icon: "i:refresh", label: held ? tr("หมุนของที่ถือ 90°", "Rotate held piece 90°") : tr("หมุน 90°", "Rotate 90°"), hotkey: "R", why: whyFloor ?? (!rotTarget && !held ? whyPick : undefined), onClick: () => { if (heldRef.current) rotateHeld(); else if (rotTarget) onRotate(rotTarget); } },
      { key: "dup", icon: "i:copy", label: tr("ทำสำเนา", "Duplicate"), hint: "Ctrl+D", why: whyFloor ?? (dupOk ? undefined : whyPick), onClick: () => { if (sel?.kind === "part") api.duplicatePart(sel.id); else if (sel?.kind === "item") api.duplicateItem(sel.id); else api.duplicate(); } },
    ] }] : []),
    ...(canLayout ? [{ key: "bld", label: tr("ตึก", "Buildings"), tools: [
      { key: "addb", icon: "i:building", label: tr("เพิ่มตึก", "Add building"), why: whySite, onClick: api.addBuilding },
      { key: "copyb", icon: "i:copy", label: tr("ก๊อปตึกที่เลือก", "Copy selected building"), hint: "Ctrl+D", why: whyB, onClick: () => { if (sel?.kind === "building") api.copyBuilding(sel.id); } },
      { key: "flipb", icon: "i:arrows-horizontal", label: tr("พลิกตึกที่เลือก", "Flip selected building"), hint: "Shift+H", why: whyB, onClick: () => { if (sel?.kind === "building") api.flipBuilding(sel.id); } },
    ] }] : []),
    ...(canLayout ? [{ key: "flr", label: tr("ทั้งชั้น", "Whole floor"), tools: [
      { key: "flipf", icon: "i:arrows-horizontal", label: tr("พลิกเฉพาะชั้นนี้", "Flip this floor"), hint: "Shift+H", why: whyFloor ?? (preview ? tr("ออกจากการดูเวอร์ชันก่อน", "leave the version preview first") : undefined), onClick: () => { if (floor) api.flipFloor(floor.id); } },
    ] }] : []),
  ];
  const selB = editable && nav.level === "site" && sel?.kind === "building" ? tree?.buildings.find((b) => b.id === sel.id) : undefined;
  const copySrc = copyAsk ? tree?.buildings.find((b) => b.id === copyAsk) : undefined, copySpot = copySrc && site && tree ? buildingCopySpot(tree, site, copySrc) : null;
  const flipB = flipAsk ? tree?.buildings.find((b) => b.id === flipAsk.b) : undefined;
  /** พลิกตึกเดิม (fid = null) หรือชั้นเดียว · จุดงาน Workflow พลิกตามหลังผังบันทึกผ่าน · ย้อน/ทำซ้ำ = พลิกจุดงานกลับด้วย */
  function doFlip(bid: string, fid: string | null, axis: MirrorAxis) {
    const tr0 = dataRef.current, b = tr0?.buildings.find((v) => v.id === bid); if (!tr0 || !b) return;
    const fl = tr0.floors.filter((f) => f.building_id === bid && (!fid || f.id === fid)), name = fid ? tr(`ชั้น ${fl[0]?.name ?? ""}`, `floor ${fl[0]?.name ?? ""}`) : b.name;
    const flows = () => { flowFlip.current = flowFlip.current.then(async () => {
      await flushNow(); if (!saveOk.current) return;
      const res = await apiFetch("/api/inventory/layout/flows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "mirror", site_id: b.site_id, floor_ids: fl.map((f) => f.id), axis }) });
      const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error ?? "");
    }).catch((e) => { toast.error(`${tr("พลิกผังแล้ว แต่จุดงาน Workflow ยังไม่ตาม", "The layout flipped, but the Workflow steps did not")}${e instanceof Error && e.message ? `: ${e.message}` : ""}`); }); };
    setFlipAsk(null);
    commit((t) => mirrorTree(t, bid, fid, axis), fl.map((f): Target => ({ kind: "floor", id: f.id })), tr(`พลิก${name}`, `Flip ${name}`), { undo: flows, redo: flows });
    flows();
    const bad = fid && dataRef.current ? floorClashes(dataRef.current, fid).length : 0;
    toast.undo(`${tr(`พลิก${name} ${axis === "x" ? "ซ้าย-ขวา" : "หน้า-หลัง"} แล้ว`, `Flipped ${name} ${axis === "x" ? "left-right" : "front-back"}`)}${bad ? tr(` · มี ${bad} จุดทับช่องบันได/เสา`, ` · ${bad} overlap(s) with stairs/columns`) : ""}`, undo);
  }
  const doCopyBuilding = (how: BuildingCopyMode, flip: MirrorAxis | null) => {
    if (!copySrc || !copySpot || !site || !tree) return;
    const c0 = copyBuilding(tree, copySrc.id, copySpot, how, newId), c = c0 && flip ? mirrorPieces(c0, copySrc, flip) : c0, grow = copySpot.grow; setCopyAsk(null); if (!c) return;
    commit((t) => ({ ...t, sites: grow ? t.sites.map((s) => (s.id === site.id ? { ...s, ...grow } : s)) : t.sites, buildings: [...t.buildings, c.building], floors: [...t.floors, ...c.floors], racks: [...t.racks, ...c.racks], zones: [...t.zones, ...c.zones], parts: [...t.parts, ...c.parts], items: [...t.items, ...c.items] }),
      [...(grow ? [{ kind: "sites" } as Target] : []), { kind: "site", id: site.id }, { kind: "building", id: c.building.id }, ...c.floors.map((f): Target => ({ kind: "floor", id: f.id }))], `ก๊อป${copySrc.name}`);
    setSel({ kind: "building", id: c.building.id });
    toast.undo(tr(`ก๊อป ${copySrc.name} เป็น ${c.building.name} แล้ว ลากไปวางที่ต้องการได้`, `Copied ${copySrc.name} as ${c.building.name}. Drag it into place.`), undo);
  };
  const toolHint: Partial<Record<StageTool, string>> = {
    hand: "มือ: ลากเพื่อเลื่อนภาพ", orbit: "หมุนมุมมอง: ลากเพื่อหมุน (ลูกกลิ้งกดลาก = เลื่อน)", box: "ตีกรอบ: ลากเป็นกรอบรอบชิ้นที่จะเลือก · Shift = เพิ่ม · Ctrl = เอาออก", resize: "ปรับขนาด: แตะชิ้นแล้วลากสี่เหลี่ยมที่ขอบ · วงกลม = หมุน",
    erase: "ยางลบ: แตะผนัง = ลบทั้งเส้น · ลากตามแนวผนัง = ลบเป็นช่วง · ผนังรอบตึก = เจาะช่องโล่ง · แตะโซนสี = ลบโซน", paint: "ปูพื้นสี: แตะในห้อง = เติมทั้งห้อง · ลาก = สี่เหลี่ยม",
    measure: "วัดระยะ: กดค้างที่พื้นแล้วลาก · แตะ = ล้างเส้น", wall: drawShape.wall === "box" ? tr("ผนังกล่อง: ลากมุมถึงมุม", "Wall box: drag corner to corner") : aimCell ? tr("วาดผนัง: กดช่องเริ่ม แล้วลาก", "Draw wall: press a cell, then drag") : tr("วาดผนัง: กดค้างที่พื้นแล้วลากตามแนวผนัง", "Draw wall: press the floor and drag along the wall line"),
    rail: drawShape.rail === "box" ? tr("ราวกั้นกล่อง: ลากมุมถึงมุม", "Railing box: drag corner to corner") : aimCell ? tr("วาดราวกั้น: กดช่องเริ่ม แล้วลาก", "Draw railing: press a cell, then drag") : tr("วาดราวกั้น: กดค้างที่พื้นแล้วลากเป็นเส้น", "Draw railing: press the floor and drag a line"),
  };

  // ── แท่นวางกองกล่อง = เท่ากล่องใบใหญ่สุดในกอง (เจ้าของขอ 2026-12-02) ──
  // ทุกครั้งที่กล่องในกองเปลี่ยน (เพิ่ม/ย้าย/ลบ/เปลี่ยนขนาด) → ปรับกว้าง×ลึกของกองให้พอดี (กลางกองอยู่ที่เดิม) · ชนของอื่น = คงขนาดเดิม
  const fitKey = editable && floor ? (data?.boxes ?? []).filter((b) => b.stack_id && b.floor_id === floor.id).map((b) => `${b.stack_id}:${b.w_cm}x${b.d_cm}`).sort().join("|") + "#" + floorItems.filter((x) => x.kind === "box_stack").map((x) => `${x.id}:${x.width}x${x.depth}`).join("|") : "";
  useEffect(() => {
    if (!fitKey || !floor) return;
    const boxes = data?.boxes ?? [];
    const patch = new Map<string, WhFloorItem>();
    for (const st of floorItems.filter((x) => x.kind === "box_stack")) {
      const list = boxes.filter((b) => b.stack_id === st.id);
      if (!list.length) continue;
      const w = Math.round(Math.max(...list.map((b) => b.w_cm)) * 10) / 1000, d = Math.round(Math.max(...list.map((b) => b.d_cm)) * 10) / 1000;
      if (Math.abs(w - st.width) < 0.005 && Math.abs(d - st.depth) < 0.005) continue;
      const cx = st.pos_x + st.width / 2, cy = st.pos_y + st.depth / 2;
      const cand = { ...st, width: w, depth: d, rot: 0, pos_x: Math.round(Math.max(0, cx - w / 2) * 1000) / 1000, pos_y: Math.round(Math.max(0, cy - d / 2) * 1000) / 1000 };
      const others = floorItems.filter((x) => !patch.has(x.id)).concat([...patch.values()]);
      if (itemFits(cand, others, floorRacks, fitParts, area.w, area.d)) patch.set(st.id, cand);
    }
    if (patch.size) commit((t) => ({ ...t, items: t.items.map((v) => patch.get(v.id) ?? v) }), [{ kind: "floor", id: floor.id }], "ปรับแท่นวางให้เท่ากล่อง");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // ── ประวัติผัง: โหลดเมื่อเปิดผังชั้นในโหมดจัดผัง · ออกจากโหมดจัดผัง/เปลี่ยนชั้น = จด "หลังแก้" ให้ชั้นที่แก้ ──
  const loadVersions = useCallback(async (fid: string) => {
    try {
      const res = await apiFetch(`/api/inventory/layout?versions=${fid}`);
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error ?? "โหลดไม่ได้");
      setVersions(json.versions as WhFloorVersion[]); setVersionsErr(null);
    } catch (e) { setVersionsErr(e instanceof Error ? e.message : "โหลดประวัติผังไม่ได้"); }
  }, []);
  const closeTouched = useCallback(async (keep: string | null) => {
    const list = [...touched.current].filter((id) => id !== keep);
    if (!list.length) return;
    await flushNow(); await gate.current.catch(() => {});
    for (const fid of list) {
      touched.current.delete(fid);
      try { await post({ action: "save_version", floor_id: fid, auto: true, label: "อัตโนมัติ · หลังแก้" }); } catch { /* จดไม่ได้ก็ไม่ขวางการใช้งาน */ }
    }
  }, [flushNow]);
  const floorId = floor?.id ?? null;
  useEffect(() => {
    if (!editable) { setPreview(null); void closeTouched(null); return; }
    void closeTouched(nav.level === "floor" ? floorId : null);
    setVersions(null);
    if (nav.level === "floor" && floorId) void loadVersions(floorId);
  }, [editable, floorId, nav.level, closeTouched, loadVersions]);

  // ── โหมดทดลองวางผัง (ร่าง · ทีมเห็นร่วมกัน · ชั้นหนึ่งมีได้หลายร่าง) ──
  const loadDrafts = useCallback(async (fid: string) => {
    try {
      const res = await apiFetch(`/api/inventory/layout?drafts=${fid}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? "โหลดร่างไม่ได้");
      setDrafts(j.drafts as WhFloorVersion[]);
    } catch { setDrafts((d) => d ?? []); }
  }, []);
  useEffect(() => { setDrafts(null); if (editable && nav.level === "floor" && floorId) void loadDrafts(floorId); }, [editable, floorId, nav.level, loadDrafts]);
  const resetHistory = () => { undoStack.current = []; redoStack.current = []; setUndoCount(0); setRedoCount(0); };
  const setDraftState = (d: WhFloorVersion | null) => { draftRef.current = d; draftLock = !!d; setDraft(d); };
  const fetchDraft = async (id: string): Promise<WhFloorVersion> => {
    const res = await apiFetch(`/api/inventory/layout?draft=${id}`);
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error ?? "เปิดร่างไม่ได้");
    return j.draft as WhFloorVersion;
  };
  /** เปิดร่าง (จากผังจริง หรือสลับร่าง) — บันทึกของเดิมให้เสร็จก่อน แล้วภาพ = ผังในร่าง · ประวัติย้อนในเครื่องเริ่มใหม่ */
  const openDraft = async (id: string) => {
    setDraftBusy(true);
    try {
      await flushNow(); await gate.current.catch(() => {});
      if (!draftRef.current) await closeTouched(null);
      const d = await fetchDraft(id);
      const cur = dataRef.current; if (!cur) return;
      const real = draftRef.current ? realSnap.current ?? floorSnapshot(cur, d.floor_id) : floorSnapshot(cur, d.floor_id);
      realSnap.current = real; setRealView(real);
      setDraftState(d);
      const nd = { ...cur, ...withFloorSnapshot(pickTree(cur), d.floor_id, d.snapshot) };
      version.current++; dataRef.current = nd; setData(nd);
      resetHistory(); clearSel(); setPreview(null); setHeld(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปิดร่างไม่ได้"); }
    finally { setDraftBusy(false); }
  };
  /** ออกจากโหมดทดลอง (ร่างเก็บไว้ · ภาพกลับเป็นผังจริง) */
  const exitDraft = async () => {
    const dr = draftRef.current; if (!dr) return;
    await flushNow();
    const cur = dataRef.current, real = realSnap.current;
    setDraftState(null);
    if (cur && real) { const nd = { ...cur, ...withFloorSnapshot(pickTree(cur), dr.floor_id, real) }; version.current++; dataRef.current = nd; setData(nd); }
    realSnap.current = null; setRealView(null);
    resetHistory(); clearSel(); setHeld(null);
    void load(true); void loadDrafts(dr.floor_id);
  };
  // เปลี่ยนชั้น / ออกจากโหมดจัดผัง = ออกจากโหมดทดลอง (ร่างยังอยู่ เปิดต่อได้)
  useEffect(() => {
    const dr = draftRef.current;
    if (dr && (!editable || nav.level !== "floor" || floorId !== dr.floor_id)) void exitDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, nav.level, floorId]);
  /** ร่างใหม่จากผังจริงตอนนี้ · fromId = ทำสำเนาร่างนั้น (ข้อเสนอ 4) */
  const newDraft = async (fromId?: string) => {
    if (!floor) return;
    setDraftBusy(true);
    try {
      await flushNow(); await gate.current.catch(() => {});
      const j = await post({ action: "create_draft", floor_id: floor.id, from_id: fromId });
      const d = j.draft as WhFloorVersion;
      await openDraft(d.id);
      toast.success(fromId ? `ทำสำเนาเป็น ${d.label} แล้ว` : `เริ่มทดลอง ${d.label} — แก้อะไรก็ไม่กระทบผังจริง`);
      void loadDrafts(floor.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : "สร้างร่างไม่ได้"); }
    finally { setDraftBusy(false); }
  };
  /** ร่างใหม่ + วางห้องตัวอย่างทั้งห้อง (lib/warehouse-rooms) — ของเดิมไปที่พักในร่าง · ผังจริงไม่เปลี่ยน · ย้อน = ทิ้งร่าง */
  const newRoomDraft = async (key: string) => {
    if (!floor || !building) return;
    const room = roomsFor(building.width, building.depth).find((x) => x.key === key); if (!room) return;
    setDraftBusy(true);
    let made: string | null = null;
    try {
      await flushNow(); await gate.current.catch(() => {});
      const d = (await post({ action: "create_draft", floor_id: floor.id, label: tr(room.th, room.en) })).draft as WhFloorVersion;
      made = d.id;
      const res = applyRoom(d.snapshot, room, building.width, building.depth, floor.id, newId, tr);
      await post({ action: "save_draft", id: d.id, snapshot: res.snapshot });
      await openDraft(d.id);
      setCompareOn(false);   // ทั้งห้องเป็นของใหม่ = กรอบส้มเต็มภาพ ติ๊กเปิดเองได้
      const over = dataRef.current ? roomOverHole(res.snapshot.items ?? [], stairHoles(dataRef.current, floor.id)) : 0;
      toast.success(tr(`วาง ${tr(room.th, room.en)} เป็นร่างแล้ว ${res.placed} ชิ้น · ของเดิม ${res.parked} ชิ้นอยู่ที่พัก${res.left ? ` · ${res.left} ชิ้นไม่อยู่ในร่าง` : ""} · ผังจริงไม่เปลี่ยน`,
        `Placed ${res.placed} pieces in a draft · ${res.parked} existing pieces moved to parking${res.left ? ` · ${res.left} left out of the draft` : ""} · Real layout unchanged`));
      if (res.skipped) toast.warning(tr(`${res.skipped} ชิ้นชนผนัง/เสา/ประตูเดิม เลยไม่ได้วาง`, `${res.skipped} pieces hit existing walls, columns or doors and were skipped`));
      if (over) toast.warning(tr(`${over} ชิ้นอยู่บนช่องบันไดของชั้นล่าง — ย้ายบันไดชั้นล่างให้ตรง หรือเลื่อนของในร่าง`, `${over} pieces sit on the stair opening from the floor below. Move that staircase or shift the pieces`));
    } catch (e) {
      if (made) await post({ action: "delete_version", id: made }).catch(() => {});   // วางไม่สำเร็จ = ไม่ทิ้งร่างครึ่ง ๆ ไว้
      toast.error(e instanceof Error ? e.message : tr("วางห้องตัวอย่างไม่ได้", "Couldn't place the sample room"));
    } finally { setDraftBusy(false); void loadDrafts(floor.id); }
  };
  const renameDraft = async (label: string) => {
    const dr = draftRef.current; if (!dr) return;
    const name = label.trim().slice(0, 80);
    if (!name || name === dr.label) return;
    setDraftState({ ...dr, label: name });
    setDrafts((l) => l?.map((x) => (x.id === dr.id ? { ...x, label: name } : x)) ?? l);
    try { await post({ action: "rename_version", id: dr.id, label: name }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "แก้ชื่อไม่ได้"); if (draftRef.current?.id === dr.id) setDraftState({ ...draftRef.current, label: dr.label }); void loadDrafts(dr.floor_id); }
  };
  /** ทิ้งร่าง = ย้ายร่างไปถังขยะ (ผังจริงไม่เปลี่ยน) · ปุ่มย้อนกลับในแจ้งผล = คืนร่าง */
  const discardDraft = async () => {
    const dr = draftRef.current; if (!dr) return;
    await exitDraft();
    try {
      await post({ action: "delete_version", id: dr.id });
      toast.undo(`ทิ้ง ${dr.label || "ร่าง"} แล้ว (ผังจริงไม่เปลี่ยน)`, async () => {
        try { await post({ action: "undelete_version", id: dr.id }); void loadDrafts(dr.floor_id); toast.success(`คืน ${dr.label || "ร่าง"} แล้ว`); } catch { toast.error("คืนร่างไม่ได้ ลองอีกครั้ง"); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทิ้งร่างไม่ได้"); }
    void loadDrafts(dr.floor_id);
  };
  /** พิมพ์ร่างเป็น PDF (ข้อเสนอ 5) — บันทึกร่างให้เสร็จก่อนเปิดหน้าพิมพ์ */
  const printDraft = async () => {
    const dr = draftRef.current; if (!dr) return;
    const w = window.open("about:blank", "_blank");
    await flushNow();
    const url = `/inventory/layout/print?f=${dr.floor_id}&draft=${dr.id}`;
    if (w) w.location.href = url; else window.location.href = url;
  };
  /** ใช้ผังนี้จริง: ยืนยัน (ของกลาง ConfirmDialog) → จดผังจริงไว้ก่อน → ส่งชุดในร่างผ่าน save_floor เดิมฝั่งเซิร์ฟเวอร์ → ย้อนได้ (Ctrl+Z / ปุ่มในแจ้งผล) */
  const applyDraft = async () => {
    const dr = draftRef.current, cur = dataRef.current; if (!dr || !cur) return;
    const real = realSnap.current ?? dr.snapshot;
    const snap = floorSnapshot(cur, dr.floor_id);
    const chk = draftApplyCheck(real, snap, cur.binItems ?? [], cur.boxes ?? []);
    if (chk.blocked.length) { toast.warning(`ใช้ร่างไม่ได้: ${chk.blocked.slice(0, 3).map((b) => `${b.label} (ของ ${b.goods} รายการ)`).join(", ")} ยังมีของ แต่ร่างเอาออก — ในร่างให้ย้ายไปที่พักแทนการลบ`); return; }
    const cmp = compareDraft(real, snap);
    const ok = await askConfirm({
      title: `ใช้ "${dr.label || "ร่าง"}" เป็นผังจริง?`, confirmText: "ใช้ผังนี้จริง",
      message: (
        <span className="block space-y-1.5">
          <span className="block font-medium text-slate-800">เปลี่ยน: {draftSummary(cmp, tr)}</span>
          {chk.parked.length > 0 && (
            <span className="block rounded-md bg-amber-50 px-2 py-1 text-amber-800">
              ยังอยู่ที่พัก {chk.parked.length} ชิ้น ({chk.parked.slice(0, 4).map((p) => p.label).join(", ")}{chk.parked.length > 4 ? " …" : ""}){chk.parkedGoods ? ` · มีของข้างใน ${chk.parkedGoods} รายการ` : ""} — จะอยู่ที่พักต่อ ของไม่หาย ลากกลับลงพื้นทีหลังได้
            </span>
          )}
          <span className="block text-xs text-slate-500">ระบบจดผังจริงตอนนี้ไว้ในประวัติผังก่อน · ชั้นวางเดิมย้ายตามร่าง ของในช่องติดไปด้วย · ใช้แล้วกดย้อนกลับได้</span>
        </span>
      ),
    });
    if (!ok) return;
    setDraftBusy(true);
    try {
      await flushNow(); await gate.current.catch(() => {});
      await post({ action: "apply_draft", id: dr.id });
    } catch (e) { setDraftBusy(false); toast.error(e instanceof Error ? e.message : "ใช้ร่างไม่ได้"); return; }
    // ภาพตอนนี้ = ผังในร่าง = ผังจริงแล้ว · ย้อน = ส่งผังเดิม (real) กลับไป save_floor
    const d2 = dataRef.current ?? cur;
    const beforeTree = withFloorSnapshot(pickTree(d2), dr.floor_id, real);
    setDraftState(null); realSnap.current = null; setRealView(null);
    resetHistory();
    undoStack.current.push({ tree: beforeTree, targets: [{ kind: "floor", id: dr.floor_id }], label: `ใช้${dr.label || "ร่าง"}` }); setUndoCount(1);
    setDraftBusy(false); clearSel();
    toast.undo(`ใช้ ${dr.label || "ร่าง"} เป็นผังจริงแล้ว · ผังเดิมจดไว้ในประวัติผัง`, undo);
    void load(true); void loadDrafts(dr.floor_id); void loadVersions(dr.floor_id);
  };
  const draftCmp = useMemo(() => (draft && realView && data ? compareDraft(realView, floorSnapshot(data, draft.floor_id)) : null), [draft, realView, data]);

  // ── เริ่มผังแรก ───────────────────────────────────────────────────────────
  const [starting, setStarting] = useState(false);
  const startFirst = async () => {
    setStarting(true);
    const s = { id: newId(), name: "สาขาหลัก", sort: 0, grid_w: 40, grid_d: 28 };
    const b = { id: newId(), site_id: s.id, code: "A", name: "ตึก A", pos_x: 4, pos_y: 4, width: 12, depth: 8, sort: 0 };
    const f = { id: newId(), building_id: b.id, name: "1F", sort: 0 };
    const post = (body: unknown) => apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error ?? "สร้างไม่ได้"); });
    try {
      await post({ action: "save_sites", sites: [s] });
      await post({ action: "save_site", site_id: s.id, buildings: [b] });
      await post({ action: "save_building", building_id: b.id, floors: [f] });
      await load(true);
      setMode("edit");
    } catch (e) { toast.error(e instanceof Error ? e.message : "สร้างไม่ได้"); }
    finally { setStarting(false); }
  };

  // ── วาดหน้า ───────────────────────────────────────────────────────────────
  // แผงนับสต็อก + แสงไฟ (อยู่ในแผงข้างพับได้ตอนดูชั้น)
  const countEl = nav.level === "floor" && floor && building && !preview && tree ? (() => {
                    const h = tree && sel && (sel.kind === "rack" || sel.kind === "item") ? holderOf(tree, sel.id) : null;
                    return <>
                      {locMissing && <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">ไม่พบช่อง {locMissing} บนผัง (ช่องอาจถูกลบหรือย้าย)</p>}
                      <CountCard overlay={countOv} prefix={`${building.code}-${floor.name}-`} totalBins={binIndex?.size ?? 0} countedBins={countTint?.counted ?? 0}
                        holder={h} level={h ? sel?.level : undefined} bin={h ? sel?.bin : undefined} />
                    </>;
                  })() : null;
  const lightEl = nav.level === "floor" && floor && building && !preview && tree ? (() => {
                    const zones = lightZones(floorItems);
                    const lamps = floorItems.filter(isLamp);
                    const prefix = `${building.code}-${floor.name}-`;
                    const dark = (lightCalc?.dark ?? []).map((b) => {
                      const h = holderOf(tree, b.holderId);
                      return { key: `${b.holderId}:${b.level}:${b.bin}`, label: h ? holderBinCode(prefix, h, b.level, b.bin) : "?", lux: b.lux, onGo: () => setSel({ kind: b.kind, id: b.holderId, level: b.level, bin: b.bin }) };
                    });
                    const setOff = (next: string[]) => setLightOffMap({ ...lightOffMap, [floor.id]: next });
                    return <LightingCard on={lightOn} onToggle={setLightOn} prefs={{ ...lightP, quality }}
                      onPrefs={(p) => { const { quality: q, ...rest } = p; if (q) setQualityPref(q); if (Object.keys(rest).length) setLightP({ ...lightP, ...rest }); }}
                      zones={zones} off={offZones} onZoneToggle={(z) => setOff(offZones.includes(z) ? offZones.filter((x) => x !== z) : [...offZones, z])}
                      onAllZones={(on) => setOff(on ? [] : zones.map((z) => z.name))}
                      editable={editable} onRenameZone={renameLightZone} onDeleteZone={deleteLightZone}
                      northDeg={building.north_deg ?? 0} onNorth={(deg) => api.updateBuilding(building.id, { north_deg: deg })}
                      onAddLamp={(kind) => api.hold({ kind: "item", key: kind })} heldKey={api.held}
                      stats={{ lamps: lamps.length, watts: lamps.reduce((t, x) => t + lampWatts(x), 0), darkPct: lightCalc?.darkPct ?? null, windows: lightCalc?.sc.windows.length ?? 0, daylight: !!lightCalc?.sc.sun, holders: floorRacks.length + floorItems.filter((x) => isStorageItem(x)).length }}
                      dark={dark} />;
                  })() : null;
  const dockMode = nav.level === "floor" && !!floor && !!building && !preview;
  const railAll = !preview && !dockMode; // ระดับสาขา/ตึก ก็ใช้แถบเมนูซ้ายเหมือนในชั้น
  const railUi = dockMode || railAll;
  const speedEl = nav.level === "floor" && floor && building && !preview && tree ? <SpeedCard s={slot} floorId={floor.id} canEditLayout={!!data?.canEdit} onGoto={(code) => { if (data) openLoc(data, code); }} /> : null;
  // ของอยู่ไหน (ค้นทุกตึก/ชั้น · ของกลาง components/warehouse-where) — กดแถว = เลื่อนผังในหน้าเดิมไปที่นั้น (กรอบส้ม)
  const openWhere = (p: WherePlace) => {
    const d = dataRef.current; if (!d) return;
    setWhereOpen(false);
    if (p.bin_code) { if (!openLoc(d, p.bin_code)) toast.error(tr(`ไม่พบช่อง ${p.bin_code} ในผัง (อาจถูกย้ายหรือลบ)`, `Bin ${p.bin_code} not found in the layout (moved or deleted?)`)); return; }
    const bx = p.box_code ? (d.boxes ?? []).find((b) => b.code === p.box_code) : undefined;
    if (bx) { setSearchHits([bx.id]); api.findBox(bx); }
  };
  /** มือถือ: แผ่นล่างบังภาพ → หุบให้ตอนต้องกด/ดูภาพต่อ */
  const foldOnPhone = () => { if (window.matchMedia("(max-width: 1023px)").matches) setDockLayout({ ...dockLayout, active: null }); };
  const staffHits = (q: string) => (staff ? <PeopleHits people={staff.people} query={q} placeOf={placeOf} onGoto={(id) => { gotoStaff(id); foldOnPhone(); }} /> : null);
  const staffEl = nav.level === "floor" && !preview ? <PeoplePanel data={staff} error={staffErr} onRetry={() => void loadStaff()} editable={editable} prefs={staffPref} setPrefs={setStaffPref} placeOf={placeOf} armed={armed} onArm={(id) => { setArmed(id); if (id) foldOnPhone(); }}
    onGoto={(id) => { gotoStaff(id); foldOnPhone(); }} onRemove={removeStaff} onFill={fillStaff} onLook={(p, v) => void changeLook(p, v)} busyLook={busyLook} selCount={selSeats.length} /> : null;
  const whereEl = nav.level === "floor" && !preview ? <WarehouseWherePanel autoFocus={false} onOpen={openWhere} extra={staffHits} /> : null;
  const layerFloors = !tree ? [] : nav.level === "floor" && floor ? [floor.id] : tree.floors.filter((f) => f.building_id === building?.id).map((f) => f.id);
  const layersEl = tree && !preview ? <Wh3dLayerList defs={nav.level === "site" ? SITE_LAYERS : FLOOR_LAYERS} value={layers} onChange={setLayers} canLock={editable && nav.level !== "building"}
    counts={nav.level === "site" ? { building: tree.buildings.filter((b) => b.site_id === site?.id).length, decor: site?.decor?.length ?? 0 } : layerCounts(tree, layerFloors, data?.boxes ?? [])} /> : null;
  const hiddenHere = (nav.level === "site" ? SITE_LAYERS : FLOOR_LAYERS).filter((d) => layers.hide.includes(d.key));
  const dockExtra: Partial<Record<WhDockId, SideDockPanel>> = { ...(layersEl ? { layers: { content: layersEl, badge: hiddenHere.length || (editable && layers.lock.length) || undefined } } : {}), ...(whereEl ? { where: { content: whereEl } } : {}), ...(staffEl ? { people: { content: staffEl } } : {}), ...(countEl ? { count: { content: countEl } } : {}), ...(lightEl ? { light: { content: lightEl } } : {}), ...(speedEl ? { speed: { content: speedEl, badge: slot.moves.length || undefined } } : {}) };
  const dockDefs = whDockDefs(tr, editable ? "edit" : "view");
  const dockPresets = whDockPresets(tr).filter((p) => editable || p.key !== "layout");
  const crumbBtn = "rounded-md px-1.5 py-0.5 text-blue-700 hover:bg-blue-50";
  const seg = (on: boolean) => `inline-flex h-8 items-center gap-1.5 whitespace-nowrap px-2.5 text-sm sm:px-3 ${on ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`;

  // แถวหัวแถวเดียว (แบบ A): ที่อยู่ + ชั้นนี้ + ของอยู่ไหน + สลับโหมด · หน้า Workflow/กำลังโหลด = ปุ่มสลับโหมดอยู่แถวของตัวเอง
  const in3d = !!(data?.sites.length && mode !== "flow" && tree && site && model);
  const modeSwitch = data && (data.canEdit || data.sites.length > 0) ? (
    <div className="flex items-center gap-2">
      {mode === "edit" && saveState !== "idle" && <span role="status" className={`text-xs ${saveState === "error" ? "font-medium text-red-600" : "text-slate-500"}`}>{saveState === "saving" ? tr("กำลังบันทึก…", "Saving…") : saveState === "saved" ? tr("บันทึกแล้ว", "Saved") : tr("บันทึกไม่ได้", "Not saved")}</span>}
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
        <button type="button" className={seg(mode === "view")} aria-pressed={mode === "view"} onClick={() => void goMode("view")}><Icon name="eye" />{tr("ดูของ", "View")}</button>
        {data.canEdit && <button type="button" className={seg(mode === "edit")} aria-pressed={mode === "edit"} onClick={() => void goMode("edit")}><Icon name="layout-grid" />{tr("จัดผัง", "Layout")}</button>}
        <button type="button" className={seg(mode === "flow")} aria-pressed={mode === "flow"} onClick={() => void goMode("flow")}><Icon value="i:route" />Workflow</button>
      </div>
    </div>
  ) : null;

  return (
    <>
      <div ref={rootRef} className="mx-auto max-w-[1500px] px-3 py-3 sm:px-5 sm:py-4">
        <FullscreenStage fs={fs} className="">
        {(!in3d || (!embedded && !fs.on)) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            {!embedded && <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon name="building-warehouse" />{tr("คลัง 3D", "3D warehouse")}</h1>}
          </div>
          {!in3d && modeSwitch}
        </div>
        )}

        {loading && !data ? <LoadingState label="กำลังโหลดผังคลัง…" />
          : error && !data ? <ErrorState title="โหลดผังคลังไม่ได้" hint={error} onRetry={() => void load()} />
          : data && !data.sites.length ? (
            <EmptyState title="ยังไม่มีผังคลัง" hint={data.canEdit ? "เริ่มจากสาขาหลัก 1 ตึก 1 ชั้น แล้วค่อยเพิ่มตึก/ชั้น/ชั้นวางในโหมดจัดผัง" : "ให้ผู้ที่มีสิทธิ์ปรับสต็อกเป็นคนสร้างผังก่อน"}
              action={data.canEdit ? { label: starting ? "กำลังสร้าง…" : "เริ่มสร้างผังคลัง", onClick: () => void startFirst(), disabled: starting } : undefined} />
          ) : data && mode === "flow" && site ? (
            <FlowView tree={data} siteId={site.id} floorId={nav.floorId} onSite={(id) => setNav({ level: "site", siteId: id, buildingId: null, floorId: null })} stockZones={data.stockZones} zoneColors={data.zoneColors ?? {}} guard={flowGuard}
              onLayout={async (fid) => { if (!(await goMode("edit"))) return; if (fid) goFloor(fid); else go("site"); }} />
          ) : data && tree && site && model ? (
            <>
              {/* ที่อยู่: สาขา › ตึก › ชั้น + กรองโซน */}
              <div className={`flex flex-wrap items-center gap-2 text-sm ${fs.on ? "shrink-0" : "mb-2"}`}>
                <div className="flex flex-wrap items-center gap-1">
                  <Icon name="map-pin" className="hidden text-slate-400 md:inline" />
                  {tree.sites.length > 1 || editable ? (
                    <select value={site.id} onChange={(e) => go("site", { siteId: e.target.value, buildingId: null, floorId: null })} className={`h-8 max-w-[7rem] rounded-lg border border-slate-200 bg-white px-2 text-sm md:max-w-none ${nav.level === "site" ? "" : "hidden md:block"}`}>
                      {tree.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  ) : <button type="button" className={crumbBtn} onClick={() => go("site")}>{site.name}</button>}
                  {nav.level !== "site" && (tree.sites.length > 1 || editable) && <button type="button" className={crumbBtn} onClick={() => go("site")} title={tr("กลับไปภาพรวมทุกตึกของสาขานี้", "Back to all buildings of this site")}>{tr("ทุกตึก", "All buildings")}</button>}
                  {nav.level !== "site" && building && <><span className="text-slate-300">›</span><button type="button" className={nav.level === "floor" ? crumbBtn : "px-1.5 font-medium text-slate-800"} onClick={() => go("building")}>{building.name}</button></>}
                  {nav.level === "site" && <button type="button" className="ml-1 text-xs text-slate-500 underline" onClick={() => go("site")}>{tr("ทุกตึก", "All buildings")}</button>}
                  {nav.level === "floor" && floor && (
                    <>
                      <span className="text-slate-300">›</span><span className="px-1 font-medium text-slate-800">{tr("ชั้น", "Floor")} {floor.name}</span>
                      <button type="button" onClick={() => stepFloor(1)} title={tr("ชั้นบน", "Floor up")} aria-label={tr("ชั้นบน", "Floor up")} className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white hover:bg-slate-50"><Icon name="chevron-up" /></button>
                      <button type="button" onClick={() => stepFloor(-1)} title={tr("ชั้นล่าง", "Floor down")} aria-label={tr("ชั้นล่าง", "Floor down")} className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white hover:bg-slate-50"><Icon name="chevron-down" /></button>
                      <FloorMenu floorId={floor.id} floorName={floor.name} onList={() => setFloorList(true)} draftOff={!data.canEdit ? null : draft ? tr("กำลังอยู่ในร่างอยู่แล้ว", "Already in a draft") : editable ? undefined : tr("กดปุ่ม \"จัดผัง\" ก่อน", "Switch to Layout mode first")}
                        drafts={drafts} busy={draftBusy} onNew={() => void newDraft()} rooms={building ? roomsFor(building.width, building.depth) : []} onRoom={(k) => void newRoomDraft(k)} onOpen={(id) => void openDraft(id)} />
                    </>
                  )}
                </div>
                {nav.level === "site" && <Choice use="one" collapseAtMobile={false} value={siteView} onChange={setSiteView} options={[{ key: "3d", label: "ภาพ 3D", label_en: "3D view", icon: "i:cube" }, { key: "cards", label: "การ์ดตึก/ชั้น", label_en: "Floor cards", icon: "i:layout-grid" }]} />}
                <button type="button" onClick={() => setWhereOpen(true)} title={tr("ของอยู่ไหน — ค้นทุกตึกทุกชั้น (รหัส · ชื่อ · บาร์โค้ด · รูป)", "Where is it? — search every building and floor (code · name · barcode · photo)")}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 text-xs font-medium text-orange-800 hover:bg-orange-100">
                  <Icon name="map-pin" /><span className="hidden sm:inline">{tr("ของอยู่ไหน", "Where is it?")}</span>
                </button>
                {whereOpen && <WarehouseWhereModal open onClose={() => setWhereOpen(false)} onOpen={openWhere} extra={staffHits} />}
                <BoxSearch tree={tree} boxes={data.boxes ?? []} onPick={(bx, all) => { setSearchHits(all.filter((b) => b.floor_id === bx.floor_id).map((b) => b.id)); api.findBox(bx); }} onClear={() => setSearchHits([])}
                  onHold={editable ? (bx) => {
                    // กล่องอยู่ชั้นที่เปิดอยู่ = ถือเลย · อยู่ชั้นอื่น = ไปชั้นนั้นก่อนแล้วค่อยถือ
                    if (nav.level === "floor" && floor?.id === bx.floor_id) api.hold({ kind: "box", box: bx });
                    else { api.findBox(bx); setTimeout(() => api.hold({ kind: "box", box: bx }), 150); }
                  } : undefined}
                  binItems={data.binItems ?? []} onPickBin={(it, all) => goBin(it.floor_id, holderIdOf(it), it.level, it.bin, [...new Set(all.filter((x) => x.floor_id === it.floor_id).flatMap((x) => [`bin:${holderIdOf(x)}:${x.level}:${x.bin}`, holderIdOf(x)]))])} />
                {nav.level !== "site" && (() => {
                  const cur = zoneFilter ? data.stockZones.find((z) => z.id === zoneFilter) : null;
                  return (
                    <button type="button" onClick={() => setZonesOpen(!zonesOpen)} aria-expanded={zonesOpen} title={zonesOpen ? tr("พับแถบโซน", "Fold zones") : tr("กางแถบโซนสต็อก", "Show stock zones")}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs ${cur ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                      {cur ? <span className="h-2.5 w-2.5 rounded-full" style={{ background: stockZoneColor(cur, data.zoneColors ?? {}) }} /> : <Icon name="palette" />}
                      <span className="hidden sm:inline">{tr("โซน", "Zone")}: </span>{cur ? cur.code.replace(/^WH-/, "") : tr("ทุกโซน", "All")}
                      <Icon name={zonesOpen ? "chevron-up" : "chevron-down"} />
                    </button>
                  );
                })()}
                <div className="order-first ml-auto md:order-none">{modeSwitch}</div>
                {nav.level !== "site" && zonesOpen && (
                  <div className="-mx-1 flex w-full max-w-full gap-1 overflow-x-auto px-1 pb-0.5" role="group" aria-label={tr("กรองโซนสต็อก", "Filter stock zone")}>
                    <button type="button" onClick={() => setZoneFilter(null)} aria-pressed={!zoneFilter}
                      className={`inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs ${!zoneFilter ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{tr("ทุกโซน", "All zones")}</button>
                    {data.stockZones.map((z) => {
                      const on = zoneFilter === z.id, q = zoneTotals?.[z.id];
                      return (
                        <button key={z.id} type="button" onClick={() => setZoneFilter(on ? null : z.id)} aria-pressed={on} title={z.name}
                          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: stockZoneColor(z, data.zoneColors ?? {}) }} />
                          {z.code.replace(/^WH-/, "")}{q != null && <span className="tabular-nums text-slate-500">{Math.round(q).toLocaleString("th-TH")}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {!editable && nav.level === "floor" && floor && !preview && <RackCountBar api={rackCount} tintOn={rackTintOn} onTint={setRackTintOn} tintLocked={!!floorCount.active}
                extra={<FloorCountButton api={floorCount} onOpen={() => setFloorPop(true)} />} />}
              {draft && editable && nav.level === "floor" && (
                <DraftBar draft={draft} drafts={drafts} summary={draftCmp ? draftSummary(draftCmp, tr) : ""} changed={draftHasChanges(draftCmp)}
                  compareOn={compareOn} busy={draftBusy} onCompare={setCompareOn} onSwitch={(id) => void openDraft(id)} onNew={() => void newDraft()} onDuplicate={() => void newDraft(draft.id)}
                  onRename={(l) => void renameDraft(l)} onPrint={() => void printDraft()} onDiscard={() => void discardDraft()} onApply={() => void applyDraft()} onExit={() => void exitDraft()} />
              )}
              {cardsOn ? <BuildingCards tree={tree} siteId={site.id} canEdit={!!data.canEdit} menu={ctxMenu} api={api} onBuilding={goBuilding}
                act={(fn) => void (async () => { if (mode !== "edit" && !(await goMode("edit"))) return; fn(); })()}
                onFloor={(id) => void (async () => { if (data.canEdit && mode !== "edit" && !(await goMode("edit"))) return; goFloor(id); })()} /> :
              <>
              <div ref={panelSplit.containerRef}
                onDragOver={(e) => { if (editable && e.dataTransfer.types.includes(PERSON_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }}
                onDrop={(e) => { const id = e.dataTransfer.getData(PERSON_DRAG); if (!id || !editable) return; e.preventDefault(); const k = parsePick(stageApi.current?.pickAt(e.clientX, e.clientY) ?? null), to = k?.kind === "item" ? k.id : k?.kind === "person" ? seats.get(k.id)?.item.id : undefined; if (to) seatAt(id, to); }}
                className={`flex flex-col gap-3 lg:grid ${railUi ? (dockLayout.side === "right" ? "lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-2" : "lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-2") : panelFolded ? "lg:gap-0 lg:grid-cols-[minmax(0,1fr)_14px_44px]" : "lg:gap-0 lg:grid-cols-[minmax(0,1fr)_14px_var(--pv-w)]"} ${fs.on ? "min-h-0 flex-1" : ""}`}
                style={{ ...panelSplit.style("340px"), ...(stageH && !fs.on ? { ["--wh-h" as string]: `${stageH}px` } : {}), ...(stageTop != null ? { ["--wh-top" as string]: `${stageTop + 12}px` } : {}) }}>
                <Warehouse3D model={shownModel ?? stageModel ?? model} onPick={preview ? () => {} : onPick} onHover={(p, x, y) => hoverRef.current?.(p, x, y)} onContext={preview ? undefined : onStageContext} stageApi={stageApi} blockedWhy={blockedWhy} canPlace={placeCheck} constrainDrag={constrainDrag} onDragEnd={onDragEnd} onDropBlocked={onDropBlocked} onDragMove={onDragMove}
                  canResize={resizeCheck} onResize={onResize} onRotate={onRotate} canSpin={canSpin} spinFits={spinFits} onSpin={onSpin} onBoxSelect={onBoxSelect}
                  onOpeningHeight={(id, sill, top) => { if (id.startsWith("box:")) { const bx = (data?.boxes ?? []).find((b) => b.id === id.slice(4)); if (bx) api.resizeBoxes([bx], { w_cm: bx.w_cm, d_cm: bx.d_cm, h_cm: Math.round((top - sill) * 100), name: "" }); return; } const rk = floorRacks.find((v) => v.id === id); if (rk) { api.updateRack(id, { level_heights: levelHeightsForTotal(rk, top) }); return; } const pt = floorParts.find((v) => v.id === id); if (!pt) return; api.updatePart(id, pt.kind === "window" ? { sill_h: sill, height: Math.round((top - sill) * 100) / 100 } : { height: top }, `ปรับความสูง${PART_KIND_LABEL[pt.kind]}`); }} onDrawWall={drawWall} boxDraw={boxDraw} drawLine={drawLineCell} onDrawBox={drawBoxShape} tool={tool}
                  placeAt={placeAt} onPlace={(x, y, m) => { placeAtRef.current = { x, y }; placeHeld(x, y, m.shift); }} onPlaceMove={onHeldMove} onPlaceCancel={() => setHeld(null)}
                  onFloorTool={onFloorTool}
                  bottomBar={withDoorBar(editable && tool === "wallpaint" && nav.level === "floor" && floor && !held ? (
                    <WallPaintBar brush={wallBrush} onChange={setWallBrush} used={usedPaintColors(floor, floorParts)} onUndo={undo} canUndo={!!undoCount} onClear={clearWallPaint}
                      hasPaint={!!floor.wall_paint || floorParts.some((x) => !!x.paint)} />
                  ) : editable && tool === "paint" && nav.level === "floor" && !held ? (
                    <PaintBrushBar brush={brush} onChange={setBrush} stockZones={data.stockZones} zoneColors={data.zoneColors ?? {}} />
                  ) : held ? (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm">
                      <span className="font-medium text-blue-700">{tr("ถือ", "Holding")}: {heldLabel(held)}</span>
                      {boxHint ? <span className={boxHint.ok ? "font-medium text-emerald-700" : "font-medium text-red-600"}>{boxHint.text}</span> : <>
                        <span className="hidden text-slate-500 md:inline">{tr("คลิกพื้น = วาง · Shift+คลิก = วางต่อ · R = หมุน · Esc / คลิกขวา = ยกเลิก", "Click the floor = place · Shift+click = keep placing · R = rotate · Esc / right-click = cancel")}</span>
                        <span className="text-slate-500 md:hidden">{tr("แตะพื้นตรงที่จะวาง", "Tap where to place it")}</span></>}
                      <button type="button" onClick={() => { const a = placeAtRef.current ?? { x: area.w / 2, y: area.d / 2 }; placeHeld(a.x, a.y, false); }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-white hover:bg-blue-700 md:hidden"><Icon name="check" />{tr("วางตรงนี้", "Place here")}</button>
                      <button type="button" onClick={rotateHeld} title={tr("หมุน 90° (R)", "Rotate 90° (R)")} aria-label={tr("หมุน 90°", "Rotate 90°")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><Icon name="refresh" /></button>
                      <button type="button" onClick={() => setHeld(null)} title={tr("ยกเลิก (Esc)", "Cancel (Esc)")} aria-label={tr("ยกเลิกการวาง", "Cancel placing")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><Icon name="x" /></button>
                      {held.kind === "item" && isMachine(held.over?.ref) && <HeldMachineBar seat={held.over?.seat ?? null} row={held.row ?? { n: 1, rows: 1 }}
                        onSeat={(seat) => setHeld((h) => (h?.kind === "item" ? { ...h, over: { ...h.over, seat } } : h))} onRow={(r) => setHeld((h) => (h?.kind === "item" ? { ...h, row: r.n * r.rows > 1 ? r : undefined } : h))} />}
                    </div>
                  ) : man && manItem && editable && !armed ? (
                    <PersonBar person={staffOf(man)} name={nameOf(man)} place={manInfo?.lines.slice(-1)[0] ?? ""} spots={hasSpots(manItem)} free={personDots?.spots.length ?? 0} canUndo={!!undoCount}
                      sit={(() => { const s = whoSpots(manItem, spotOk).get(man); return !!s && poseSpot(manItem, s, manItem.bin_cfg?.who_at?.[man]).clip === "sew"; })()}
                      onPose={(p) => moveMan(man, { p }, p === "sit" ? tr(`ให้${nameOf(man)}นั่ง`, `${nameOf(man)} sits`) : tr(`ให้${nameOf(man)}ยืน`, `${nameOf(man)} stands`))}
                      onTurn={() => moveMan(man, { f: (manItem.bin_cfg?.who_at?.[man]?.f ?? 0) + 1 }, tr(`หมุนตัว${nameOf(man)}`, `Turn ${nameOf(man)}`))}
                      onUndo={undo} onRemove={() => { removeStaff(man); setMan(null); }} onClose={() => setMan(null)} />
                  ) : wheelSel ? (
                    <WheelBar label={wheelName(wheelSel)} ang={wheelTilt(wheelSel.p)} hasHome={!!wheelSel.p.wheels?.home} home={atHome(wheelSel.p)} canUndo={!!undoCount}
                      onTurn={(d) => wheelTurn(wheelSel.p.id, d)} onUndo={undo} onHome={() => wheelGoHome(wheelSel.p.id)} onSetHome={() => wheelSetHome(wheelSel.p.id)} onClose={() => setSel(null)} />
                  ) : nav.level === "site" && !editable && peek && tree ? (() => {
                    const pf = tree.floors.find((f) => f.id === peek), pb = pf ? tree.buildings.find((b) => b.id === pf.building_id) : undefined;
                    if (!pf || !pb) return undefined;
                    return (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm">
                        <span className="font-medium text-blue-700">{pb.name} · ชั้น {pf.name}</span>
                        <button type="button" onClick={() => goFloor(pf.id)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-white hover:bg-blue-700"><Icon name="arrow-right" />เข้าผังชั้นนี้</button>
                        <button type="button" onClick={() => goBuilding(pb.id)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 hover:bg-slate-50"><Icon name="stack-2" />ดูทั้งตึก</button>
                        <button type="button" onClick={() => setPeek(null)} title="ปิด" aria-label="ปิดการเปิดดูชั้น" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><Icon name="x" /></button>
                      </div>
                    );
                  })() : editable && nav.level === "floor" && floor && !preview ? (() => {
                    const sp = sel && (sel.kind === "rack" || sel.kind === "item") && sel.level == null ? parkable(sel.id) : null;
                    return <ParkStrip rows={parkedHere.map((p) => ({ id: p.id, label: pieceLabel(p), goods: goodsCount(p.id, data.binItems ?? [], data.boxes ?? []) }))}
                      selected={sp && !sp.parked ? { id: sp.id, label: pieceLabel(sp) } : null} heldId={null}
                      onPark={parkPiece} onUnpark={(id) => api.hold({ kind: "unpark", id })} onSelect={(id) => { const p = parkable(id); if (p) setSel({ kind: p._k, id }); }} />;
                  })() : undefined)}
                  toolbox={<>{editable && nav.level === "floor" && !held && !preview && ((sel && "id" in sel && sel.kind !== "box") || selectedIds.length > 0) && <NudgePad step={snapStep} onMove={nudgeBy} />}<Wh3dToolbox prefKey="warehouse3d_toolbox_v3" groups={toolGroups} extraShortcuts={[{ keys: "Ctrl+Z", label: tr("ย้อนกลับ (Ctrl+Y = ทำซ้ำ)", "Undo (Ctrl+Y = redo)") }, { keys: tr("ลูกศร", "Arrows"), label: tr("ขยับชิ้นที่เลือก (Shift = 1 ม.)", "Nudge selection (Shift = 1 m)") }, { keys: "Alt", label: tr("กดค้างตอนลาก/ลูกศร = ขยับทีละ 5 ซม.", "Hold while dragging / with arrows = 5 cm steps") }, { keys: "Delete", label: tr("ลบชิ้นที่เลือก", "Delete selection") }, { keys: "Esc", label: tr("ยกเลิกเลือก", "Clear selection") }]} /></>}
                  anchorBar={selB && !copySrc && !flipB ? { at: { x: selB.pos_x + selB.width / 2, y: selB.pos_y + selB.depth / 2, z: (model.handles?.id === selB.id ? model.handles.h ?? 3 : 3) + 2.5 }, node: <BuildingBar b={selB} onCopy={() => api.copyBuilding(selB.id)} onFlip={() => api.flipBuilding(selB.id)} onEdit={() => api.enterBuilding(selB.id)} onDelete={() => api.deleteBuilding(selB.id)} /> } : null}
                  cornerLeft={railUi && dockLayout.side === "right"}
                  corner={<div className="flex flex-col items-end gap-1 md:flex-row md:items-center">
                    {editable && !preview && <Wh3dUndoButtons u={{ canUndo: !!undoCount, canRedo: !!redoCount, undo, redo }} />}
                    {nav.level === "site" && (
                      <button type="button" onClick={() => setSiteNight(!siteNight)} aria-pressed={siteNight} aria-label={siteNight ? "กลางคืน" : "กลางวัน"} title={siteNight ? "กลับเป็นกลางวัน" : "กลางคืน — หน้าต่างชั้นที่เปิดไฟอยู่จะเรืองแสง"}
                        className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs shadow-sm ${siteNight ? "border-slate-700 bg-slate-800 text-amber-100" : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50"}`}>
                        <Icon name={siteNight ? "moon" : "sun"} /><span className="hidden md:inline">{siteNight ? "กลางคืน" : "กลางวัน"}</span>
                      </button>
                    )}
                    {nav.level === "floor" && <Wh3dViewBar view={view3d} grid={editable ? { step: snapStep, steps: SNAP_STEPS, onStep: changeSnap } : undefined} />}
                    {nav.level === "floor" && floor && data?.items.some((x) => x.floor_id === floor.id && x.ref?.startsWith("cam-") && x.ref !== "cam-nvr" && x.ref !== "cam-monitor") && (
                      <button type="button" onClick={() => setCamCones(!camCones)} aria-pressed={camCones} title={tr("โชว์มุมที่กล้องวงจรปิดมองเห็นบนพื้น — ช่วงที่ไม่มีสีส้ม = จุดบอด", "Show what each CCTV camera covers — areas without orange are blind spots")}
                        className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs shadow-sm ${camCones ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50"}`}>
                        <Icon name="eye" /><span className="hidden md:inline">{tr("มุมกล้อง", "Camera view")}</span>
                      </button>
                    )}
                    <BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />
                  </div>}
                  className={fs.on ? "min-h-[320px] flex-1 border border-slate-200 lg:h-full" : "h-[var(--wh-h,52vh)] min-h-[200px] border border-slate-200 lg:h-[calc(100vh-var(--wh-top,200px))] lg:min-h-[320px]"}>
                  {armed && <span className="pointer-events-auto inline-flex items-center gap-2 rounded-lg bg-amber-500 py-1 pl-3 pr-1 text-sm text-white shadow">{tr(`หยิบ${nameOf(armed)}อยู่ — กดจักรหรือโต๊ะ`, `Holding ${nameOf(armed)} — press a machine or table`)}<button type="button" className="rounded-md bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={() => setArmed(null)}>{tr("ยกเลิก", "Cancel")}</button></span>}
                  {toolHint[tool] && <span className="rounded-md bg-slate-800/85 px-2 py-0.5 text-xs text-white">{toolHint[tool]}</span>}
                  {nav.level === "floor" && !preview && <PaintLegend rows={legendRows} hidden={hidePaint} focus={paintFocus}
                    onToggle={(k) => setHidePaint((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))}
                    onFocus={(k) => { setPaintFocus(k); const row = k ? legendRows.find((r) => r.key === k) : null; if (row && editable) { const big = floorZones.filter((z) => row.ids.includes(z.id)).sort((a, b) => b.width * b.depth - a.width * a.depth)[0]; if (big) { setMulti([]); setSel({ kind: "zone", id: big.id }); } } }} />}
                  {nav.level === "site" && !editable && !peek && <span className="rounded-md bg-slate-800/75 px-2 py-0.5 text-xs text-white">แตะชั้นของตึก = เปิดดูข้างใน · แตะหลังคา = ดูทั้งตึก</span>}
                  {hiddenHere.length > 0 && !preview && (
                    <button type="button" onClick={() => setLayers({ ...layers, hide: layers.hide.filter((k) => !hiddenHere.some((d) => d.key === k)) })} title={hiddenHere.map((d) => tr(d.th, d.en)).join(", ")}
                      className="pointer-events-auto inline-flex min-h-7 items-center gap-1 rounded-md bg-slate-800/85 px-2 text-xs text-white hover:bg-slate-900"><Icon name="eye-off" />{tr(`ซ่อนอยู่ ${hiddenHere.length} หมวด · โชว์ทั้งหมด`, `${hiddenHere.length} hidden · show all`)}</button>
                  )}
                  <GapBadge bind={gapsBind} />
                  {boxHint && !held && <span className={`rounded-md px-2 py-0.5 text-xs text-white ${boxHint.ok ? "bg-emerald-600" : "bg-red-600"}`}>{boxHint.text}</span>}
                  {editable && pickMany && <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs text-white">โหมดเลือกหลายตัว — แตะเพื่อเพิ่ม/เอาออก</span>}
                  {lightActive && <span className="rounded-md bg-slate-900/85 px-2 py-0.5 text-xs text-amber-100">{tr("โหมดแสงจริง", "Real lighting")} · {hhmm(lightP.hour)} · {monthName(lightP.month)}{(lightCalc?.sc.lamps.length ?? 0) > LAMP_LIMIT[quality] ? tr(` · แสดงแสง ${LAMP_LIMIT[quality]} จาก ${lightCalc?.sc.lamps.length} ดวง (ค่าในแผนที่คิดครบทุกดวง)`, ` · showing ${LAMP_LIMIT[quality]} of ${lightCalc?.sc.lamps.length} lights (the map counts all)`) : ""}</span>}
                  {draft && <span className="rounded-md bg-amber-500 px-2 py-0.5 text-xs font-medium text-white">{tr("ร่าง", "Draft")}: {draft.label || tr("ร่าง", "Draft")} · {tr("ไม่กระทบผังจริง", "Real layout unchanged")}</span>}
                  {preview && <span className="rounded-md bg-amber-500 px-2 py-0.5 text-xs text-white">กำลังดูเวอร์ชัน {preview.label || fmtTime(preview.created_at)} — กรอบส้ม = จะเปลี่ยน · แดง = จะหายไป</span>}
                </Warehouse3D>
                {!preview && <HoverTip bind={hoverRef} src={hoverSrc} />}
                {/* มือถือ: ลากขีดนี้ปรับความสูงภาพ (แผงข้างล่างได้ที่มากขึ้น/น้อยลง) · จอใหญ่: เส้นแบ่งลากปรับกว้างแผงขวา */}
                {!fs.on && <div onPointerDown={stageGrip} role="separator" aria-orientation="horizontal" aria-label="ปรับความสูงภาพ" title="ลากเพื่อปรับความสูงภาพ"
                  className="-my-1.5 flex h-5 cursor-row-resize touch-none items-center justify-center lg:hidden"><span className="h-1 w-10 rounded-full bg-slate-300" /></div>}
                {railUi ? null : panelFolded ? <div className="hidden lg:block" /> : <SplitHandle split={panelSplit} label="ปรับความกว้างแผง" />}
                {!railUi && panelFolded ? (
                  <button type="button" onClick={() => setPanelFolded(false)} title="เปิดแผงจัดผัง" aria-label="เปิดแผง"
                    className="hidden flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white pt-3 text-slate-500 hover:bg-blue-50 hover:text-blue-700 lg:flex"><Icon name="layout-sidebar-right" /><span className="text-xs [writing-mode:vertical-rl]">เปิดแผง</span></button>
                ) : null}
                <div className={railUi ? (dockLayout.side === "right" ? "relative min-w-0" : "relative min-w-0 lg:order-first") : `min-w-0 lg:overflow-y-auto ${panelFolded ? "lg:hidden" : ""} ${fs.on ? "max-h-[40vh] lg:max-h-none" : "lg:max-h-[calc(100vh-200px)]"}`}>
                  <div className={`mb-2 hidden justify-end ${railUi ? "" : "lg:flex"}`}>
                    <button type="button" onClick={() => setPanelFolded(true)} title="พับแผงเก็บข้าง (ภาพกว้างขึ้น)" className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon name="layout-sidebar-right" />พับแผง</button>
                  </div>
                  {(() => {
                  // แถบเมนูซ้ายแบบเดียวกันทุกระดับ (เจ้าของเลือก 2026-12-18 "เอาแบบชั้น 2F") — ระดับสาขา/ตึก: แผง "ข้อมูลตึก" = แดด + ตั้งค่าตึกเดิม
                  const sun = nav.level !== "floor" && site ? (
                    <SunCard on={sunOn} onToggle={setSunOn} hour={lightP.hour} month={lightP.month} day={lightP.day}
                      onPrefs={(p) => setLightP({ ...lightP, ...p })} northDeg={site.north_deg ?? 0} editable={editable && !preview}
                      onNorth={(deg) => api.updateSite({ north_deg: deg })} daylight={!!outdoorSun(lightP.hour, lightP.month, lightP.day, site.north_deg ?? 0).dir} />
                  ) : null;
                  const main = (editable
                    ? <LenUnitCtx.Provider value={lenCtx}><EditPanel rackCount={rackCount} departments={data.departments ?? []} fillStock={data.fillStock} boxTypes={data.boxTypes} tree={tree} stockZones={data.stockZones} zoneColors={data.zoneColors ?? {}} trash={data.trash} level={nav.level} site={site} building={building} floor={floor}
                        sel={sel} multi={multi} pickMany={pickMany} onPickMany={setPickMany} snap={snapStep} onSnap={changeSnap} minAisle={MIN_AISLE} api={api} onClear={clearSel}
                        binItems={data.binItems ?? []} binOps={binOps} stock={stockInfo} onSelectBin={(hid, level, bin, kind) => setSel({ kind: kind ?? "rack", id: hid, level, bin })} fullWalls={fullWalls} onFullWalls={setFullWalls}
                        boxes={data.boxes ?? []} boxSizes={[...SYSTEM_BOX_SIZES, ...(data.boxSizes ?? [])]} templates={[...SYSTEM_RACK_TEMPLATES, ...(data.templates ?? [])]} versions={versions} versionsErr={versionsErr} preview={preview} onRetryVersions={() => floor && void loadVersions(floor.id)}
                        dock={dockMode ? { layout: dockLayout, setLayout: setDockLayout, extra: dockExtra } : undefined} /></LenUnitCtx.Provider>
                    : dockMode ? <SideDock frame="rail" floatKey="warehouse3d" defs={dockDefs} presets={dockPresets} layout={dockLayout} setLayout={setDockLayout} defaultLayout={WH_DOCK_DEFAULT} panels={{ ...dockExtra, info: { content: <ViewPanel rackCount={rackCount} tree={tree} stockZones={data.stockZones} zoneColors={data.zoneColors ?? {}} level={nav.level} siteId={site.id} building={building} floor={floor} sel={sel}
                        onGoBuilding={goBuilding} onGoFloor={goFloor} boxes={data.boxes ?? []} onSelectBox={(id) => setSel({ kind: "box", id })}
                        binItems={data.binItems ?? []} binOps={data.canEdit ? binOps : undefined} stock={stockInfo}
                        onSelectBin={(rackId, level, bin, kind) => setSel({ kind: kind ?? "rack", id: rackId, level, bin })} onClear={clearSel} /> } }} />
                    : <ViewPanel rackCount={rackCount} tree={tree} stockZones={data.stockZones} zoneColors={data.zoneColors ?? {}} level={nav.level} siteId={site.id} building={building} floor={floor} sel={sel}
                        onGoBuilding={goBuilding} onGoFloor={goFloor} boxes={data.boxes ?? []} onSelectBox={(id) => setSel({ kind: "box", id })}
                        binItems={data.binItems ?? []} binOps={data.canEdit ? binOps : undefined} stock={stockInfo}
                        onSelectBin={(rackId, level, bin, kind) => setSel({ kind: kind ?? "rack", id: rackId, level, bin })} onClear={clearSel} />);
                  if (dockMode) return main;
                  if (railAll) {
                    const upDefs = whDockAll(tr).filter((d) => d.id === "info" || dockExtra[d.id])
                      .map((d) => d.id === "info" ? { ...d, title: building ? tr("ข้อมูลตึก", "Building info") : tr("ข้อมูลสาขา", "Site info"), icon: "building-warehouse" } : d);
                    return <SideDock frame="rail" floatKey="warehouse3d" defs={upDefs} presets={[]} layout={dockLayout} setLayout={setDockLayout} defaultLayout={WH_DOCK_DEFAULT} panels={{ ...dockExtra, info: { content: <>{sun}{main}</> } }} />;
                  }
                  return <>{sun}{dockExtra.count?.content}{dockExtra.light?.content}{main}</>;
                  })()}
                </div>
              </div>
              </>}
              {copySrc && site && <CopyBuildingDialog tree={tree!} b={copySrc} site={site} spot={copySpot} onClose={() => setCopyAsk(null)} onCopy={doCopyBuilding} />}
              {flipAsk && flipB && tree && <FlipDialog tree={tree} b={flipB} floorId={flipAsk.f} axis={flipAsk.axis} onClose={() => setFlipAsk(null)} onFlip={(ax) => doFlip(flipB.id, flipAsk.f ?? null, ax)} />}
              {confirmAsk && (
                <ConfirmDialog open title={confirmAsk.title} message={confirmAsk.message} confirmText={confirmAsk.confirmText} cancelText="ยกเลิก"
                  onClose={() => { confirmAsk.resolve(false); setConfirmAsk(null); }} onConfirm={() => { confirmAsk.resolve(true); setConfirmAsk(null); }} />
              )}
              {(() => {
                const h = rackPop && tree ? holderOf(tree, rackPop) : null;
                const z = h?.warehouse_id ? data.stockZones.find((x) => x.id === h.warehouse_id) : null;
                return <>{ctxMenu.element}{seatPick && staff && <SeatPersonPicker open onClose={() => setSeatPick(null)} people={staff.people} departments={staff.departments.map((d) => ({ id: d.id, name: tr(d.name, d.name_en || d.name) }))} deptFilter title={tr("เลือกพนักงานประจำที่นี่", "Assign a person here")} noteOf={(p) => { const at = placeOf(p.id); return { text: at?.text ?? tr("ยังไม่มีที่", "No place yet"), on: !!at }; }} onPick={(p) => { const id = seatPick; setSeatPick(null); seatAt(p.id, id); }} />}{swapItem && <MachinePicker open current={swapItem.ref ?? null} keys={MACHINES.map((m) => m.key)} onPick={doSwap} onClose={() => setSwapId(null)} />}<RackCountModal open={!!h && !editable} onClose={() => setRackPop(null)} holder={h} info={h ? rackCount.map.get(h.id) ?? null : null}
                  prefix={building && floor ? `${building.code}-${floor.name}-` : ""} where={building && floor ? `${building.name} ${tr("ชั้น", "floor")} ${floor.name}` : ""}
                  zoneName={z ? `${tr("โซน", "Zone")} ${z.code.replace(/^WH-/, "")}` : null} api={rackCount} onShowContents={() => { /* ชั้นวางเลือกอยู่แล้ว → แผงของในชั้นวางเปิดตาม */ }}
                  stockZones={data.stockZones} canEditLayout={!!data.canEdit} onLayoutChanged={() => void reloadQuiet()} /></>;
              })()}
              {floor && building && !editable && (
                <FloorCountModal open={floorPop} onClose={() => setFloorPop(false)} api={floorCount} racks={rackCount} floorId={floor.id}
                  where={`${building.name} ${tr("ชั้น", "floor")} ${floor.name}`} myEmail={authUser?.email ?? null} onLayoutChanged={() => void reloadQuiet()} />
              )}
              {floor && building && floorList && (
                <FloorContentsModal open={floorList} onClose={() => setFloorList(false)} tree={tree} items={data.binItems ?? []} boxes={data.boxes ?? []} building={building} floor={floor} onGo={goFloorRow} />
              )}
            </>
          ) : null}
        </FullscreenStage>
      </div>
    </>
  );
}

/** ป้ายระยะห่างตอนลาก (ซ้าย/ขวา/หลัง/หน้า ถึงของชิ้นใกล้สุดหรือผนัง) · แคบกว่าทางเดินขั้นต่ำ = สีแดง */
function GapBadge({ bind }: { bind: { current: (g: Gaps | null) => void } }) {
  const [gaps, setG] = useState<Gaps | null>(null);
  useEffect(() => { bind.current = setG; return () => { bind.current = () => {}; }; }, [bind]);
  if (!gaps) return null;
  const f = (v: number) => (Math.round(v * 100) / 100).toLocaleString("th-TH");
  const part = (label: string, v: number) => (
    <span className={v > 0 && v < MIN_AISLE ? "font-semibold text-red-600" : ""}>{label} {f(v)}</span>
  );
  return (
    <span className="rounded-md border border-slate-200 bg-white/95 px-2 py-1 text-xs text-slate-700 shadow-sm">
      {part("ซ้าย", gaps.left)} · {part("ขวา", gaps.right)} · {part("หลัง", gaps.back)} · {part("หน้า", gaps.front)} ม.
    </span>
  );
}
