"use client";

/**
 * แผงข้างของหน้าผังคลัง 3D (/inventory/layout) — โหมด "ดูของ" กับ "จัดผัง" ตามระดับที่ดูอยู่ (สาขา / ตึก / ชั้น)
 * ทุกการแก้เรียกฟังก์ชันจาก page.tsx (ซึ่งบันทึกอัตโนมัติ + ย้อนกลับได้) — แผงนี้ไม่ยิง API เอง
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { GlyphTile } from "./part-style-glyph";
import { doorDir, doorEdge, isSlidingDoor, openingSeg, wallSegments, type DoorSwing } from "@/lib/warehouse-layout";
import { LibraryPanel, useLibMode } from "./library-panel";
import { itemDisplayName, shopPlanIdOf, type LibMode } from "@/lib/warehouse-library";
import { SeatChoice } from "./machine-fields";
import { isMachine, type RowSpec } from "@/lib/warehouse-machines";
import { WH_CAT_BY_KEY, catSeatable, catStorable } from "@/lib/warehouse-catalog";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { BudgetCard } from "./budget-card";
import { itemPrice, baht } from "@/lib/warehouse-prices";
import { SkuPicker } from "@/components/pickers";
import { RackContents, type BinOps, type StockInfo } from "./rack-contents";
import type { RackCountApi } from "./rack-count-pop";
import { SideDock, type SideDockLayout, type SideDockPanel } from "@/components/side-dock";
import { whDockDefs, whDockPresets, WH_DOCK_DEFAULT, type WhDockId } from "./panel-dock";
import { ColorInput } from "@/components/color-picker";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { readRecentColors, rememberColor } from "@/lib/recent-colors";
import { RackFillCard } from "./rack-fill-card";
import { RackStackCard } from "./rack-stack-card";
import { BoxTypesCard, BoxPhotos } from "./box-extras";
import type { WhBoxType } from "@/lib/warehouse-box-types";
import type { StackAlign } from "@/lib/warehouse-stack";
import type { WhRackFill } from "@/lib/warehouse-fill";
import nextDynamic from "next/dynamic";
import { hookRackGlb } from "@/components/warehouse-3d/models-hooks";
/** หน้าอัปโหลดคลังโมเดล 3D กลาง (ราวตะขอ → ส่งไฟล์ .glb เข้าคลัง) — โหลดเฉพาะตอนกด */
const HookUploadModal = nextDynamic(() => import("@/components/model-library/upload-flow").then((m) => m.ModelUploadModal), { ssr: false });

import { ZONE_KIND_EN,
  rackTotalHeight, rackTotalLimit, levelHeightsForTotal, RACK_HEIGHT_PRESETS, LEN_UNITS, toLenUnit, fromLenUnit, type LenUnit,
  binCode, LIMITS, ZONE_KIND_LABEL, ZONE_KINDS, rackBinCount, stockZoneColor, rackLevelHeights, resizeLevelHeights, aisleWarnings,
  SNAP_STEPS, DEFAULT_LEVEL_H, LEVEL_H_LIMIT, NO_ZONE_TONE,
  glassLevelsOf, ITEM_PRESETS,
  PART_KIND_LABEL, PART_STYLES, hasStyles, partStyle, floorNeighbor, KELVIN_PRESETS, kelvinHex, lampKelvin, isOpening, openingLen, openingVert, OPENING_DEFAULT, WINDOW_PRESETS, OPENING_MAX_TOP, templateSummary, floorSnapshot, diffSnapshot,
  paintZoneColor, samePaintZone, PAINT_SWATCHES,
  ITEM_DEF, ITEM_KINDS, ZONE_STYLES, itemColor, isStorageItem, itemStorage, mobileUnits, mobileUnitCode, lightZones, nextZoneName, lampLumen,
  boxColor, boxSummary, boxSizeText, boxesOfStack, boxesInBin, binSlotCm, boxOverSlot, searchBoxes, searchBinItems, stackHeight, BOX_CM, holderOf, holderIdOf, holderBinCode,
  type WhBox, type WhBoxLine, type WhBoxSize, type WhBinItem,
  type WhBuilding, type WhFloor, type WhFloorZone, type WhLayoutTree, type WhRack, type WhSite, type WhStockZone, type WhDepartment, type WhTrashItem, type WhZoneKind, type AlignMode,
  type WhFloorPart, type WhPartKind, type WhRackTemplate, type WhFloorVersion, type WhFloorItem, type WhItemKind, type ItemOver, type GroupSpec,
  buildingStyle, cleanBuildingStyle, WALL_MATERIALS, ROOF_KINDS, FRAME_DEFAULT, DECOR_DEF,
  type WhBuildingStyle, type WhWallMaterial, type WhRoof, type WhDecor, type WhDecorKind,
  stairGeom, stairVertical, STAIR_LAND, STAIR_STEPS, type StairCfg, stairBody, stairRail, underLandingClear, stairRoomRect, STOREY_H, FLOOR_H_LIMIT, floorHeight, floorBases, fitFloorHeights, HEADROOM, type StairBody, type StairRail, stairRoomDoor, type RoomDoorSide, spanFloorIds,
  isBinKind, binCfgOf, binCellCm, binItemSize, binSizeList, boxSizeList, BIN_COLORS, BIN_SHAPES, BIN_LABELS, type BinCfg, type BinShape, type BinLabel,
  isWheeled, homeOf, atHome, type WheelCfg,
  hookCfgOf, hookPatch, hookSlotsPerLevel, HOOK_LIMITS, itemBaseSize,
} from "@/lib/warehouse-layout";
import { isOpenDeck } from "@/components/warehouse-3d/exterior";

export type Sel = { kind: "building" | "rack" | "zone" | "part" | "item" | "box" | "decor"; id: string; level?: number; bin?: number } | null;
/** ที่วางกล่อง: บนกอง หรือ ในช่องชั้นวาง */
export type BoxPlace = { stack_id?: string | null; rack_id?: string | null; level?: number | null; bin?: number | null };

/** ถือของติดเมาส์ไปวาง (เจ้าของเลือก 2026-12-03 แบบ The Sims) — กดในแผง = ถือ · คลิกพื้น = วาง */
export type HoldSpec = { kind: "part"; key: WhPartKind; style?: string } | { kind: "item"; key: WhItemKind; /** ของร้าน/โมเดล: ขนาด/ref/สี จากคลัง */ over?: ItemOver; /** เครื่องจักร: วางทีเดียวเป็นแถว */ row?: RowSpec; /** ชื่อที่โชว์ตอนถือ */ name?: string } | { kind: "rack" } | { kind: "tpl"; tpl: WhRackTemplate } | { kind: "group"; /** แผนร้านทั้งชุด */ g: GroupSpec; id: string }
  | { kind: "box"; box: WhBox } | { kind: "stack"; stack: WhFloorItem }
  /** เอาชั้นวาง/ตู้จากที่พักกลับลงพื้น (แถบที่พัก · มือถือแตะพื้นวาง) */
  | { kind: "unpark"; id: string };
export const holdKey = (h: HoldSpec) => (h.kind === "group" ? h.id : h.kind === "part" ? `part:${h.key}${h.style ? `:${h.style}` : ""}` : h.kind === "item" ? `item:${h.key}${h.over?.ref ? `:${h.over.ref}` : ""}` : h.kind === "tpl" ? `tpl:${h.tpl.id}` : h.kind === "box" ? `box:${h.box.id}` : h.kind === "stack" ? `stack:${h.stack.id}` : h.kind === "unpark" ? `unpark:${h.id}` : "rack");
/** ตำแหน่งที่จะวาง (เมตร · หมุนแล้ว) */
export type PlaceSpot = { pos_x: number; pos_y: number; width: number; depth: number; rot?: number; elev?: number };

export type EditApi = {
  /** พนักงานประจำชิ้นนี้ · null = ชิ้นนี้มีคนประจำไม่ได้ */
  peopleAt: (itemId: string) => { id: string; label: string }[] | null;
  /** เปิดป๊อปเลือกคนมาอยู่ที่ชิ้นนี้ · เอาคนออก */
  pickPerson: (itemId: string) => void; removePerson: (personId: string) => void;
  /** ถือของ (กดซ้ำตัวเดิม = วางลง/เลิกถือ) · null = เลิกถือ */
  hold: (h: HoldSpec | null) => void;
  /** ของที่ถืออยู่ (holdKey) — ไว้ไฮไลต์ปุ่มในแผง */
  held: string | null;
  /** แบบผนังที่เครื่องมือ "วาดผนัง" (W) จะใช้ (ทึบ/กระจกเต็ม/กระจกครึ่งบน) */
  wallStyle: string; setWallStyle: (s: string) => void;
  /** ไปผังชั้นอื่น (บันไดเชื่อมชั้น) */
  goFloor: (id: string) => void;
  addSite: () => void; updateSite: (patch: Partial<WhSite>) => void; deleteSite: () => void;
  addBuilding: () => void; /** เปิดหน้าต่างก๊อปตึก */ copyBuilding: (id: string) => void; /** เปิดหน้าต่างพลิกตึก */ flipBuilding: (id: string) => void; /** เปิดหน้าต่างพลิกเฉพาะชั้น */ flipFloor: (id: string) => void; updateBuilding: (id: string, patch: Partial<WhBuilding>) => void; deleteBuilding: (id: string) => void;
  /** ของตกแต่งรอบตึก (หน้าสาขา · ข้อเสนอ 5) */
  addDecor: (kind: WhDecorKind) => void; updateDecor: (id: string, patch: Partial<WhDecor>) => void; rotateDecor: (id: string) => void; deleteDecor: (id: string) => void;
  addFloor: (buildingId: string) => void; updateFloor: (id: string, patch: Partial<WhFloor>) => void; /** ความสูงชั้น (ม.) หลายชั้นพร้อมกัน · null = กลับค่าเริ่มต้น */ setFloorHeights: (buildingId: string, h: Record<string, number | null>) => void; moveFloor: (id: string, dir: 1 | -1) => void;
  copyFloor: (id: string) => void; deleteFloor: (id: string) => void;
  addRack: (at?: PlaceSpot) => void; updateRack: (id: string, patch: Partial<WhRack>) => void; rotateRack: (id: string, n?: number) => void; deleteRack: (id: string) => void;
  addZone: (kind: WhZoneKind, at?: { pos_x: number; pos_y: number; width: number; depth: number; label?: string }) => void; updateZone: (id: string, patch: Partial<WhFloorZone>) => void; rotateZone: (id: string, n?: number) => void; deleteZone: (id: string) => void;
  /** โซนสี: แก้ชื่อ/สี/โซนสต๊อก ทุกชิ้นของโซนเดียวกัน (ชื่อ+สีเดียวกัน) · ลบทั้งโซน */
  updatePaintZone: (id: string, patch: Pick<Partial<WhFloorZone>, "label" | "color" | "warehouse_id" | "speed_role" | "department_id">) => void; deletePaintZone: (id: string) => void;
  /** ทำสำเนาตัวที่เลือก (Ctrl+D) · เพิ่มเป็นแถว · จัดแนวหลายตัว · ขยับ · แก้/ลบหลายตัว */
  duplicate: () => void;
  addRow: (o: { perRow: number; rows: number; aisle: number }) => void;
  align: (mode: AlignMode) => void;
  moveBy: (dx: number, dy: number) => void;
  updateMany: (patch: Partial<WhRack>) => void;
  /** เปลี่ยนสีทุกชิ้นที่เลือก (ชั้นวาง + วัตถุ) ทีเดียว · null = กลับสีเริ่ม · ย้อนได้ */
  recolorMany: (color: string | null) => void;
  /** ของเต็มชั้น: แก้หลายชั้นวางในขั้นเดียว (ย้อนได้ทีเดียว) · null = ล้าง */
  fillRacks: (next: Record<string, WhRackFill | null>, label: string) => void;
  stackRack: (id: string, baseId: string | null) => void;
  saveBoxTypes: (next: WhBoxType[], label: string) => void;
  stackAlign: (id: string, align: StackAlign) => void;
  selectRack: (id: string) => void;
  deleteSelected: () => void;
  /** สีของโซนสต็อก (ค่าตั้ง) · null = กลับไปสีเริ่มต้น */
  setZoneColor: (warehouseId: string, color: string | null) => void;
  restore: (t: WhTrashItem) => void;
  enterBuilding: (id: string) => void;
  // รอบ 2 — โครงอาคาร
  addPart: (kind: WhPartKind, at?: PlaceSpot, style?: string) => void;
  updatePart: (id: string, patch: Partial<WhFloorPart>, label?: string) => void;
  /** ใช้ความสูงนี้กับหน้าต่างทุกบานในชั้น (ข้อเสนอ 4) */
  setAllWindowHeights: (sill: number, h: number) => void;
  rotatePart: (id: string) => void;
  duplicatePart: (id: string) => void;
  deletePart: (id: string) => void;
  /** ขยับตัวที่เลือก (โครงอาคาร: ประตู/หน้าต่างเลื่อนตามผนัง) */
  moveSelectedBy: (dx: number, dy: number) => void;
  // วัตถุ (รอบ 2.5)
  addItem: (kind: WhItemKind, at?: PlaceSpot, over?: ItemOver) => void;
  updateItem: (id: string, patch: Partial<WhFloorItem>, label?: string) => void;
  rotateItem: (id: string, n?: number) => void;
  /** กลุ่มวัตถุ (id = ชิ้นใดก็ได้ในกลุ่ม) */
  rotateGroup: (id: string) => void;
  ungroup: (id: string) => void;
  makeGroup: () => void;
  /** ส่งวัตถุที่เลือกไปเป็นผังร้านใหม่ในแอปจัดร้าน (รอบ 5) */
  openAsShopPlan: (ids: string[]) => void | Promise<void>;
  renameGroup: (id: string, label: string) => void;
  duplicateItem: (id: string) => void;
  /** เปิดหน้าต่างเลือกเปลี่ยนชนิดเครื่องจักร */
  openSwap: (id: string) => void;
  /** เก้าอี้ของเครื่องนี้ชนของอื่น/ผนัง */
  seatBlocked: (it: WhFloorItem) => boolean;
  deleteItem: (id: string) => void;
  // ตัวกั้น
  railAroundStairs: (zoneOrPartId: string) => void;
  // กองกล่อง
  addBox: (place: BoxPlace, size?: WhBoxSize) => void;
  saveBox: (id: string, patch: Partial<WhBox>) => void;
  /** opt: keepStacks = ไม่เก็บกองต้นทางที่ว่างลง · removed = กองต้นทางที่ผู้เรียกเก็บไปแล้ว (ให้ปุ่มย้อนกลับคืนให้) · created = กองปลายทางเพิ่งตั้งใหม่ (ย้อนแล้วเก็บทิ้ง) */
  moveBox: (bx: WhBox, place: BoxPlace, quiet?: boolean, opt?: { keepStacks?: boolean; removed?: WhFloorItem; created?: boolean }) => void;
  deleteBox: (bx: WhBox, quiet?: boolean) => void;
  saveBoxSize: (sz: WhBoxSize) => void;
  deleteBoxSize: (sz: WhBoxSize) => void;
  /** เปลี่ยนขนาดกล่องหลายใบพร้อมกัน (ย้อนกลับได้จากแจ้งผล) */
  resizeBoxes: (list: WhBox[], size: Pick<WhBoxSize, "w_cm" | "d_cm" | "h_cm" | "name">) => void;
  findBox: (bx: WhBox) => void;
  setSearchHits: (ids: string[]) => void;
  // เทมเพลตชั้นวาง
  addFromTemplate: (t: WhRackTemplate, at?: PlaceSpot) => void;
  applyTemplate: (rackId: string, t: WhRackTemplate) => void;
  saveTemplate: (rackId: string) => void;
  renameTemplate: (t: WhRackTemplate, name: string) => void;
  deleteTemplate: (t: WhRackTemplate) => void;
  // ประวัติผังชั้น
  saveVersion: (label: string) => void;
  renameVersion: (v: WhFloorVersion, label: string) => void;
  deleteVersion: (v: WhFloorVersion) => void;
  previewVersion: (v: WhFloorVersion | null) => void;
  applyVersion: (v: WhFloorVersion) => void;
};

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
/** ปุ่มที่ถือของอยู่ (ติดเมาส์) */
const heldCls = "border-blue-400 bg-blue-50 text-blue-700 ring-2 ring-blue-200";
const btnDanger = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-sm text-red-600 hover:bg-red-50";
const input = "h-8 w-full rounded-lg border border-slate-200 px-2 text-sm focus:border-blue-400 focus:outline-none";
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 1 });

function ZoneChip({ z, zoneColors }: { z: WhStockZone | null | undefined; zoneColors: Record<string, string> }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: stockZoneColor(z, zoneColors) }} />{z ? z.code.replace(/^WH-/, "") : "ยังไม่ตั้งโซน"}
    </span>
  );
}

const AUTO_LABEL_EN: Record<string, string> = { "ค่าเริ่ม": "Default", "สีเริ่ม": "Default", "ตามวัสดุ": "By material", "เทาเข้ม": "Dark grey", "ตามโซน": "By zone", "ตามสินค้า": "By product" };
/** ตัวเลือกสีของชิ้นในผัง (2026-12-17 เจ้าของเลือก "แม่สี → เฉด"): ปุ่มสีเริ่ม (auto = ล้างสีเฉพาะตัว) · สีที่ใช้ล่าสุด 8 สี ·
 *  แม่สี→เฉด + เลือกเอง (ของกลาง ColorFamilyPicker ชุด general · จานสีเลือกเองมีดูดสีจากจอ) */
function Swatches({ value, onPick, auto }: { value: string | null | undefined; onPick: (c: string | null) => void; auto?: { label: string; color: string } }) {
  const t = useT();
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(readRecentColors()); }, []);
  const pick = (c: string) => { setRecent(rememberColor(c)); onPick(c); };
  const cur = value ? value.toLowerCase() : null;
  return (
    <div className="space-y-1.5 py-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {auto && (
          <button type="button" onClick={() => onPick(null)} title={t("ใช้สีเริ่มของชิ้นนี้ (ล้างสีที่ตั้งเอง)", "Use this piece's default colour")}
            className={`inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs ${value === null ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>
            <span className="h-3 w-3 rounded-full border border-black/10" style={{ background: auto.color }} />{t(auto.label, AUTO_LABEL_EN[auto.label] ?? auto.label)}
          </button>
        )}
        {recent.length > 0 && <span className="text-[11px] text-slate-400">{t("ใช้ล่าสุด", "Recent")}</span>}
        {recent.map((c) => (
          <button key={c} type="button" onClick={() => pick(c)} aria-label={t(`สี ${c}`, `Colour ${c}`)} title={c}
            className={`h-6 w-6 rounded-full border border-black/10 ${cur === c ? "ring-2 ring-blue-500 ring-offset-1" : ""}`} style={{ background: c }} />
        ))}
      </div>
      <ColorFamilyPicker set="general" value={cur ? { color: cur, th: cur, en: cur } : null} allowClear={false} onChange={(v) => { if (v) pick(v.color); }} />
    </div>
  );
}

/** สีของแต่ละโซนสต็อก (ค่าตั้ง) — ทุกชั้นวางในโซนเปลี่ยนตาม ยกเว้นตัวที่ตั้งสีเอง */
function ZoneColorsCard({ stockZones, zoneColors, api }: { stockZones: WhStockZone[]; zoneColors: Record<string, string>; api: EditApi }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={card}>
      <div className="text-sm font-semibold text-slate-800">สีของโซนสต็อก</div>
      <p className="mb-1 text-xs text-slate-500">ชั้นวางใช้สีตามโซน · ตั้งสีเฉพาะตัวได้ในแผงแก้ชั้นวาง</p>
      {stockZones.map((z) => (
        <div key={z.id} className="border-b border-slate-100 py-1 last:border-0">
          <button type="button" onClick={() => setOpen(open === z.id ? null : z.id)} className="flex w-full items-center gap-2 py-1 text-left text-sm">
            <span className="h-4 w-4 rounded" style={{ background: stockZoneColor(z, zoneColors) }} />
            <span className="flex-1 truncate">{z.code.replace(/^WH-/, "")} · {z.name}</span>
            <span className="text-xs text-blue-700">{open === z.id ? "ปิด" : "เปลี่ยนสี"}</span>
          </button>
          {open === z.id && (
            <div className="pb-1">
              <Swatches value={zoneColors[z.id] ?? null} onPick={(c) => api.setZoneColor(z.id, c)} auto={{ label: "ค่าเริ่ม", color: stockZoneColor(z, {}) }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** ช่องตัวเลขแก้แล้วกด Enter/คลิกออก ถึงบันทึก + ปุ่ม −/+ · ชี้ช่องแล้วหมุนลูกกลิ้ง = เพิ่ม/ลดทีละขั้น (Shift = ทีละ 10 ขั้น · เจ้าของขอ 2026-12-02) */
/** หน่วยความยาวที่ผู้ใช้เลือก (มม./ซม./ม.) — warehouse-view ส่งค่าลงมา · จำต่อคน (useUserPref) */
export const LenUnitCtx = createContext<{ unit: LenUnit; setUnit: (u: LenUnit) => void }>({ unit: "m", setUnit: () => {} });
/** ปุ่มเลือกหน่วย มม. / ซม. / ม. (ใช้กับทุกช่องขนาดในหน้านี้ · เจ้าของเลือก 2026-12-07) */
function SizeHead({ title = "ขนาด" }: { title?: string }) {
  const { unit, setUnit } = useContext(LenUnitCtx);
  return (
    <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2">
      <span className="text-sm font-medium text-slate-700">{title}</span>
      <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-xs" role="group" aria-label="หน่วยความยาว">
        {(Object.keys(LEN_UNITS) as LenUnit[]).map((u) => (
          <button key={u} type="button" onClick={() => setUnit(u)} aria-pressed={unit === u}
            className={`h-7 px-2 ${unit === u ? "bg-blue-50 font-medium text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{LEN_UNITS[u].label}</button>
        ))}
      </span>
    </div>
  );
}
/** ช่องความยาว: รับ/ส่งเป็นเมตร แต่โชว์/กรอกในหน่วยที่เลือก · พิมพ์เองละเอียด 1 ซม. · ปุ่ม −/+ ตามหน่วย (ม. stepM หรือ 0.1 · ซม. 5 · มม. 10) */
function LenField({ label, value, min, max, onCommit, stepM }: { label: string; value: number; min: number; max: number; onCommit: (m: number) => void; stepM?: number }) {
  const { unit } = useContext(LenUnitCtx);
  const U = LEN_UNITS[unit];
  const step = unit === "m" ? (stepM ?? U.step) : Math.max(U.step, Math.round((stepM ?? 0) * U.f));
  return <NumField label={label} unit={U.label} value={toLenUnit(value, unit)} step={step} precision={0.01 * U.f} min={toLenUnit(min, unit)} max={toLenUnit(max, unit)} onCommit={(v) => onCommit(fromLenUnit(v, unit))} />;
}
/** precision = ปัดค่าที่พิมพ์เอง/กดปุ่ม (ไม่ใส่ = เท่ากับ step) · ช่องความยาวใช้ LenField (ละเอียด 1 ซม. ไม่ล็อกทีละ 0.5) */
/** stacked = ป้ายอยู่บนช่อง [−] ค่า [+] เต็มความกว้าง — ใช้ตอนวางหลายช่องเรียงกัน (เช่น กว้าง/ลึก/สูง 3 คอลัมน์) ไม่ล้นในแผงแคบ */
function NumField({ label, value, step = 1, precision, min, max, onCommit, unit, stacked = false }: { label: string; value: number; step?: number; precision?: number; min: number; max: number; unit?: string; onCommit: (v: number) => void; stacked?: boolean }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  const pr = precision ?? step;
  const round = (v: number) => Math.round(Math.round(v / pr) * pr * 1000) / 1000;
  const commit = (v: number) => { const c = Math.min(max, Math.max(min, round(v))); setTxt(String(value)); if (c !== value) onCommit(c); };   // ถ้าระบบไม่รับ (เช่น ชนตึกอื่น) ช่องกลับเป็นค่าเดิม · รับแล้วค่าใหม่ตามมาเอง
  // ลูกกลิ้ง: ต้องผูกแบบ passive:false ถึงกันหน้าเลื่อนได้ · รวมหลายคลิกในช่วงสั้น ๆ แล้วบันทึกครั้งเดียว (ไม่ยิงบันทึกทุกคลิก)
  const wheelRef = useRef<HTMLInputElement>(null);
  const live = useRef({ value, onCommit, pending: null as number | null, timer: 0 as ReturnType<typeof setTimeout> | 0 });
  live.current.value = value; live.current.onCommit = onCommit;
  useEffect(() => {
    const el = wheelRef.current; if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const L = live.current;
      const base = L.pending ?? L.value;
      const next = Math.min(max, Math.max(min, round(base + (e.deltaY < 0 ? 1 : -1) * step * (e.shiftKey ? 10 : 1))));
      L.pending = next; setTxt(String(next));
      if (L.timer) clearTimeout(L.timer);
      L.timer = setTimeout(() => { const v = L.pending; L.pending = null; L.timer = 0; if (v != null && v !== L.value) L.onCommit(v); }, 250);
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max, step]);
  if (stacked) return (
    <label className="block min-w-0 py-0.5 text-xs">
      <span className="block truncate text-slate-500">{label}{unit ? ` (${unit})` : ""}</span>
      <span className="mt-0.5 flex min-w-0 items-center gap-0.5">
        <button type="button" className="inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50" onClick={() => commit(value - step)} aria-label={tr(`ลด${label}`, `Decrease ${label}`)}><Icon name="minus" size={13} /></button>
        <input ref={wheelRef} title={tr("หมุนลูกกลิ้งเพื่อเพิ่ม/ลด (Shift = ทีละ 10)", "Scroll to change (Shift = steps of 10)")} className="h-8 w-0 min-w-0 flex-1 rounded-md border border-slate-200 px-0.5 text-center text-sm" inputMode="decimal" value={txt}
          onChange={(e) => setTxt(e.target.value)} onBlur={() => commit(Number(txt) || value)} onKeyDown={(e) => { if (e.key === "Enter") commit(Number(txt) || value); }} />
        <button type="button" className="inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50" onClick={() => commit(value + step)} aria-label={tr(`เพิ่ม${label}`, `Increase ${label}`)}><Icon name="plus" size={13} /></button>
      </span>
    </label>
  );
  return (
    <label className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" className={`${btn} w-8 px-0`} onClick={() => commit(value - step)} aria-label={`ลด${label}`}><Icon name="minus" /></button>
        <input ref={wheelRef} title="หมุนลูกกลิ้งเพื่อเพิ่ม/ลด (Shift = ทีละ 10)" className="h-8 w-16 rounded-lg border border-slate-200 px-1 text-center text-sm" inputMode="decimal" value={txt}
          onChange={(e) => setTxt(e.target.value)} onBlur={() => commit(Number(txt) || value)} onKeyDown={(e) => { if (e.key === "Enter") commit(Number(txt) || value); }} />
        <button type="button" className={`${btn} w-8 px-0`} onClick={() => commit(value + step)} aria-label={`เพิ่ม${label}`}><Icon name="plus" /></button>
        {unit && <span className="min-w-4 text-xs text-slate-400">{unit}</span>}
      </span>
    </label>
  );
}
/** แถบจัดการกลุ่ม (แผนร้านทั้งชุด / กลุ่มที่รวมเอง): ตั้งชื่อ · หมุนทั้งกลุ่ม · แยกกลุ่ม · เปิดผังต้นทางในแอปจัดร้าน */
function GroupBar({ items, api }: { items: WhFloorItem[]; api: EditApi }) {
  const t = useT();
  const first = items[0], planId = shopPlanIdOf(first.grp_src);
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{t(`${items.length} ชิ้นในกลุ่ม — ลากชิ้นไหนก็ย้ายทั้งกลุ่ม · ลูกศรบนแป้นพิมพ์ขยับได้`, `${items.length} pieces — drag any piece to move the whole group · arrow keys nudge`)}</p>
      <TextField label={t("ชื่อกลุ่ม", "Group name")} value={first.grp_label ?? ""} maxLength={60} onCommit={(v) => api.renameGroup(first.id, v)} />
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" className={`${btn} text-xs`} onClick={() => api.rotateGroup(first.id)}><Icon name="refresh" />{t("หมุนทั้งกลุ่ม 90°", "Rotate group 90°")}</button>
        <button type="button" className={`${btn} text-xs`} onClick={() => api.ungroup(first.id)} title={t("แยกเป็นชิ้นเดี่ยว จัดทีละชิ้นได้ (Ctrl+Z รวมกลับ)", "Split into single pieces (Ctrl+Z to undo)")}><Icon name="layout-grid" />{t("แยกกลุ่ม", "Ungroup")}</button>
      </div>
      {planId && (
        <a href={`/misc/shop-planner?plan=${planId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">
          <Icon name="external-link" size={12} />{t("เปิดในแอปจัดร้าน ↗", "Open in Shop planner ↗")}
        </a>
      )}
      {planId && <p className="text-[11px] text-slate-400">{t("แก้ผังในแอปจัดร้านแล้ว กลุ่มนี้ไม่เปลี่ยนตาม — ลบกลุ่มแล้ววางผังใหม่ได้", "Edits in Shop planner don't sync — delete and place the plan again")}</p>}
    </div>
  );
}

function TextField({ label, value, onCommit, maxLength = 80 }: { label: string; value: string; onCommit: (v: string) => void; maxLength?: number }) {
  const [txt, setTxt] = useState(value);
  useEffect(() => setTxt(value), [value]);
  const commit = () => { const v = txt.trim(); if (!v) { setTxt(value); return; } if (v !== value) onCommit(v); };
  return (
    <label className="block py-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <input className={`${input} mt-0.5`} value={txt} maxLength={maxLength} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
    </label>
  );
}

function TrashList({ trash, onRestore }: { trash: WhTrashItem[]; onRestore: (t: WhTrashItem) => void }) {
  if (!trash.length) return null;
  const kindLabel = { site: "สาขา", building: "ตึก", floor: "ชั้น", rack: "ชั้นวาง", zone: "โซนพื้น", part: "โครงอาคาร", item: "วัตถุ", box: "กล่อง", bin_item: "ของในช่อง" };
  return (
    <div className={card}>
      <div className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-700"><Icon name="trash" />ถังขยะ ({trash.length})</div>
      <div className="max-h-48 overflow-y-auto">
        {trash.map((t) => (
          <div key={`${t.kind}:${t.id}`} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
            <span className="min-w-0 truncate"><span className="text-slate-400">{kindLabel[t.kind]}</span> {t.label}{t.where && <span className="text-xs text-slate-400"> · {t.where}</span>}</span>
            <button type="button" className={btn} onClick={() => onRestore(t)}>คืน</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Legend({ zones, zoneColors }: { zones: WhStockZone[]; zoneColors: Record<string, string> }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {zones.map((z) => <span key={z.id} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: stockZoneColor(z, zoneColors) }} />{z.code.replace(/^WH-/, "")}</span>)}
      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NO_ZONE_TONE[1] }} />ยังไม่ตั้งโซน</span>
    </div>
  );
}

// ── โหมดดูของ ──────────────────────────────────────────────────────────────────
export function ViewPanel({ tree, stockZones, zoneColors, level, siteId, building, floor, sel, onGoBuilding, onGoFloor, onSelectBin, onClear, boxes = [], onSelectBox, binItems = [], binOps, stock, rackCount }: {
  tree: WhLayoutTree; stockZones: WhStockZone[]; zoneColors: Record<string, string>; level: "site" | "building" | "floor"; siteId: string;
  /** สถานะนับต่อที่เก็บ (useRackCount) → แผงของในชั้น "นับช่องนี้" */
  rackCount?: RackCountApi;
  building: WhBuilding | null; floor: WhFloor | null; sel: Sel; boxes?: WhBox[]; onSelectBox?: (id: string) => void;
  /** ของในช่อง + ตัวใส่/แก้ (ไม่ส่ง binOps = ดูอย่างเดียว) */
  binItems?: WhBinItem[]; binOps?: BinOps; stock?: StockInfo;
  onGoBuilding: (id: string) => void; onGoFloor: (id: string) => void; onSelectBin: (rackId: string, level: number, bin: number, kind?: "rack" | "item") => void; onClear: () => void;
}) {
  const zm = new Map(stockZones.map((z) => [z.id, z]));
  const floorsOf = (bId: string) => tree.floors.filter((f) => f.building_id === bId).sort((a, b) => a.sort - b.sort);
  const racksOf = (fId: string) => tree.racks.filter((r) => r.floor_id === fId);

  if (level === "site") {
    const blds = tree.buildings.filter((b) => b.site_id === siteId);
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ตึก</div><div className="text-lg font-semibold">{blds.length}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ชั้น</div><div className="text-lg font-semibold">{blds.reduce((s, b) => s + floorsOf(b.id).length, 0)}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ช่องเก็บ</div><div className="text-lg font-semibold">{fmt(blds.reduce((s, b) => s + floorsOf(b.id).reduce((t, f) => t + racksOf(f.id).reduce((u, r) => u + rackBinCount(r), 0), 0), 0))}</div></div>
          </div>
        </div>
        <div className={card}>
          <div className="mb-1 text-sm font-medium text-slate-700">ตึกทั้งหมด</div>
          {blds.length === 0 && <div className="py-2 text-sm text-slate-500">ยังไม่มีตึก — กด &quot;จัดผัง&quot; แล้วเพิ่มตึก</div>}
          {blds.map((b) => (
            <div key={b.id} className="border-b border-slate-100 py-2 last:border-0">
              <button type="button" onClick={() => onGoBuilding(b.id)} className="flex w-full items-center justify-between text-left text-sm hover:text-blue-700">
                <span className="font-medium">{b.name}</span><span className="text-xs text-slate-500">{fmt(b.width)}×{fmt(b.depth)} ม.</span>
              </button>
              <div className="mt-1 flex flex-wrap gap-1">
                {floorsOf(b.id).map((f) => (
                  <button key={f.id} type="button" onClick={() => onGoFloor(f.id)} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    {f.name} · {racksOf(f.id).length} ชั้นวาง
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="px-1 text-xs text-slate-500">แตะตึกในภาพเพื่อดูทุกชั้นซ้อนกัน · ลากเพื่อหมุน · 2 นิ้ว/ล้อเมาส์ เพื่อซูม</p>
      </div>
    );
  }

  if (level === "building" && building) {
    const floors = floorsOf(building.id).slice().reverse();
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="text-base font-semibold">{building.name}</div>
          <div className="text-xs text-slate-500">{floors.length} ชั้น · {fmt(building.width)}×{fmt(building.depth)} ม. · แตะชั้นเพื่อเข้าผัง</div>
          <div className="mt-2">
            {floors.map((f) => {
              const racks = racksOf(f.id);
              const zs = [...new Set(racks.map((r) => r.warehouse_id))];
              return (
                <button key={f.id} type="button" onClick={() => onGoFloor(f.id)} className="block w-full border-b border-slate-100 py-2 text-left last:border-0 hover:bg-slate-50">
                  <div className="flex items-center justify-between text-sm"><span className="font-medium">ชั้น {f.name}</span><span className="text-xs text-slate-500">{racks.length} ชั้นวาง · {fmt(racks.reduce((s, r) => s + rackBinCount(r), 0))} ช่อง</span></div>
                  <div className="mt-1 flex flex-wrap gap-1">{zs.map((z) => <ZoneChip key={z ?? "none"} z={z ? zm.get(z) : null} zoneColors={zoneColors} />)}</div>
                </button>
              );
            })}
          </div>
        </div>
        <Legend zones={stockZones} zoneColors={zoneColors} />
      </div>
    );
  }

  if (level === "floor" && floor && building) {
    const vbox = sel?.kind === "box" ? boxes.find((b) => b.id === sel.id) : undefined;
    if (vbox) return <div className="space-y-3"><BoxInfo bx={vbox} tree={tree} boxes={boxes} onClear={onClear} /></div>;
    const item = sel?.kind === "item" ? tree.items.find((x) => x.id === sel.id) : undefined;
    if (item?.kind === "box_stack") return <div className="space-y-3"><StackList stack={item} boxes={boxes} onSelect={(id) => onSelectBox?.(id)} onClear={onClear} /></div>;
    if (item) {
      const ih = holderOf(tree, item.id);
      return (
        <div className="space-y-3">
          <ItemView item={item} building={building} floor={floor} sel={sel} onSelectBin={(l, b) => onSelectBin(item.id, l, b, "item")} onClear={onClear} />
          {ih && <RackContents holder={ih} tree={tree} items={binItems} boxes={boxes} building={building} floor={floor} ops={binOps} stock={stock} countApi={rackCount} countInfo={rackCount?.map.get(ih.id) ?? null}
            selLevel={sel?.level} selBin={sel?.bin} onSelectBin={(l, b) => onSelectBin(item.id, l, b, "item")} onSelectBox={(id) => onSelectBox?.(id)} />}
        </div>
      );
    }
    const rack = sel?.kind === "rack" ? tree.racks.find((r) => r.id === sel.id) : undefined;
    if (rack) {
      const z = rack.warehouse_id ? zm.get(rack.warehouse_id) : null;
      return (
        <div className="space-y-3">
          <div className={card}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-base font-semibold">ชั้นวาง {rack.code} <ZoneChip z={z} zoneColors={zoneColors} /></div>
                <div className="text-xs text-slate-500">{building.code}-{floor.name} · {rack.levels} ระดับ × {rack.bins} ช่อง · {fmt(rack.width)}×{fmt(rack.depth)} ม.</div>
              </div>
              <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button>
            </div>
            {sel?.level && sel?.bin && <div className="mt-2 font-mono text-xs text-slate-600">ช่องที่เลือก {binCode(building, floor, rack, sel.level, sel.bin)}</div>}
          </div>
          <RackContents holder={holderOf(tree, rack.id)!} tree={tree} items={binItems} boxes={boxes} building={building} floor={floor} ops={binOps} stock={stock} countApi={rackCount} countInfo={rackCount?.map.get(rack.id) ?? null}
            selLevel={sel?.level} selBin={sel?.bin} onSelectBin={(l, b) => onSelectBin(rack.id, l, b)} onSelectBox={(id) => onSelectBox?.(id)} />
        </div>
      );
    }
    const racks = racksOf(floor.id);
    const byZone = new Map<string, number>();
    for (const r of racks) byZone.set(r.warehouse_id ?? "", (byZone.get(r.warehouse_id ?? "") ?? 0) + 1);
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="text-base font-semibold">{building.name} · ชั้น {floor.name}</div>
          <div className="text-xs text-slate-500">แต่ละชั้นวางมีโซนสต็อกของตัวเอง · แตะชั้นวางเพื่อดูช่อง</div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ชั้นวาง</div><div className="text-lg font-semibold">{racks.length}</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">ช่องเก็บ</div><div className="text-lg font-semibold">{fmt(racks.reduce((s, r) => s + rackBinCount(r), 0))}</div></div>
          </div>
          {byZone.size > 0 && (
            <div className="mt-2 space-y-1">
              {[...byZone].map(([zid, n]) => <div key={zid} className="flex items-center justify-between text-sm"><ZoneChip z={zid ? zm.get(zid) : null} zoneColors={zoneColors} /><span className="text-slate-500">{n} ชั้นวาง</span></div>)}
            </div>
          )}
          {racks.length === 0 && <div className="mt-2 text-sm text-slate-500">ชั้นนี้ยังไม่มีชั้นวาง — กด &quot;จัดผัง&quot; แล้วเพิ่มชั้นวาง</div>}
        </div>
        <BudgetCard tree={tree} floorId={floor.id} />
        <Legend zones={stockZones} zoneColors={zoneColors} />
      </div>
    );
  }
  return null;
}

// ── โหมดจัดผัง ─────────────────────────────────────────────────────────────────
/** ช่องแก้ตึก (รหัส · ชื่อ · กว้าง × ลึก) — ใช้ทั้งหน้าทุกตึก หน้าตึก และหน้าชั้น · ระบบกันย่อจนชั้นวางล้นขอบหรือทับตึกอื่น */
function BuildingFields({ b, api, sizeOnly }: { b: WhBuilding; api: EditApi; sizeOnly?: boolean }) {
  return (
    <>
      {!sizeOnly && (
        <div className="grid grid-cols-[80px_1fr] gap-2">
          <TextField label="รหัส" value={b.code} maxLength={8} onCommit={(v) => api.updateBuilding(b.id, { code: v.toUpperCase() })} />
          <TextField label="ชื่อตึก" value={b.name} onCommit={(v) => api.updateBuilding(b.id, { name: v })} />
        </div>
      )}
      <SizeHead />
      <LenField label="กว้าง" value={b.width} stepM={0.5} min={LIMITS.buildingSize[0]} max={LIMITS.buildingSize[1]} onCommit={(v) => api.updateBuilding(b.id, { width: v })} />
      <LenField label="ลึก" value={b.depth} stepM={0.5} min={LIMITS.buildingSize[0]} max={LIMITS.buildingSize[1]} onCommit={(v) => api.updateBuilding(b.id, { depth: v })} />
      <p className="text-xs text-slate-500">ขนาดตึก = ขนาดพื้นของทุกชั้น · ย่อไม่ได้ถ้าชั้นวางจะล้นขอบ</p>
    </>
  );
}

/** ความสูงแต่ละชั้น (2026-12-28 · เจ้าของเลือก "แบบ A + ข้อเสนอ 1-3") — แก้ทีละชั้น · รวมทั้งตึก · ปรับให้เสมอตึกข้าง ๆ
 *  เก็บต่อชั้น (erp_wh_floors.height_m · null = 3 ม.) · ย้อนได้ · ดาดฟ้าไม่นับ (ไม่มีเพดาน) */
function FloorHeights({ b, tree, api }: { b: WhBuilding; tree: WhLayoutTree; api: EditApi }) {
  const t = useT();
  const { unit } = useContext(LenUnitCtx);
  const listOf = (x: WhBuilding) => { const l = tree.floors.filter((f) => f.building_id === x.id).sort((p, q) => p.sort - q.sort), top = l[l.length - 1]; return l.length > 1 && isOpenDeck((tree.parts ?? []).filter((p) => p.floor_id === top.id), x.width, x.depth) ? l.slice(0, -1) : l; };
  const floors = listOf(b), total = floorBases(floors)[floors.length];
  const others = tree.buildings.filter((x) => x.site_id === b.site_id && x.id !== b.id && tree.floors.some((f) => f.building_id === x.id));
  const [open, setOpen] = useState(false), [oid, setOid] = useState(""), [k, setK] = useState(0), [n, setN] = useState(0);
  const other = others.find((x) => x.id === oid) ?? others[0], oFloors = other ? listOf(other) : [];
  const kk = Math.min(k || floors.length, floors.length), nn = Math.min(n || oFloors.length, oFloors.length);
  const target = floorBases(oFloors)[nn] ?? 0, now = floorBases(floors)[kk] ?? 0, fit = open && other ? fitFloorHeights(floors, kk, target) : null;
  const len = (m: number) => `${toLenUnit(m, unit).toLocaleString()} ${LEN_UNITS[unit].label}`;
  const pick = "h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm";
  const nums = (c: number) => Array.from({ length: c }, (_, i) => <option key={i} value={i + 1}>{t(`${i + 1} ชั้นแรก`, `First ${i + 1} floor(s)`)}</option>);
  return (
    <div>
      <SizeHead title={t("ความสูงแต่ละชั้น", "Floor heights")} />
      {floors.slice().reverse().map((f) => <LenField key={f.id} label={t(`ชั้น ${f.name}`, `Floor ${f.name}`)} value={floorHeight(f)} stepM={0.1} min={FLOOR_H_LIMIT[0]} max={FLOOR_H_LIMIT[1]} onCommit={(v) => api.setFloorHeights(b.id, { [f.id]: v })} />)}
      <p className="mt-1 text-xs text-slate-500">{t(`รวมทั้งตึก ${len(total)} (พื้นถึงพื้น · ไม่นับดาดฟ้า)`, `Building total ${len(total)} (floor to floor, roof deck not counted)`)}</p>
      <div className="mt-2 flex gap-2">
        {!!others.length && <button type="button" className={`${btn} flex-1`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon value="i:arrows-vertical" />{t("ปรับให้เสมอตึกข้าง ๆ", "Match another building")}</button>}
        {floors.some((f) => f.height_m != null) && <button type="button" className={`${btn} flex-1`} onClick={() => api.setFloorHeights(b.id, Object.fromEntries(floors.map((f) => [f.id, null])))}>{t("กลับค่าเริ่มต้น", "Reset")}</button>}
      </div>
      {open && other && (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-200 p-2">
          <div className="flex items-center gap-2 text-xs text-slate-600"><span className="w-16 shrink-0">{t("ตึกนี้", "This one")}</span>
            <select className={pick} aria-label={t("จำนวนชั้นของตึกนี้", "Floors of this building")} value={kk} onChange={(e) => setK(Number(e.target.value))}>{nums(floors.length)}</select></div>
          <div className="flex items-center gap-2 text-xs text-slate-600"><span className="w-16 shrink-0">{t("ให้เท่ากับ", "Equals")}</span>
            <select className={pick} aria-label={t("ตึกที่เทียบ", "Building to match")} value={other.id} onChange={(e) => { setOid(e.target.value); setN(0); }}>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            <select className={pick} aria-label={t("จำนวนชั้นของตึกที่เทียบ", "Floors to match")} value={nn} onChange={(e) => setN(Number(e.target.value))}>{nums(oFloors.length)}</select></div>
          <p className="text-xs text-slate-500">{Math.abs(now - target) < 0.005 ? t(`เสมอกันแล้วที่ ${len(target)}`, `Already level at ${len(target)}`)
            : fit ? t(`ตึกนี้จาก ${len(now)} เป็น ${len(target)} · ชั้นละ ${[...new Set(Object.values(fit))].map(len).join(" / ")}`, `From ${len(now)} to ${len(target)} · each ${[...new Set(Object.values(fit))].map(len).join(" / ")}`)
            : t(`ทำไม่ได้ เพราะแต่ละชั้นต้องสูง ${len(FLOOR_H_LIMIT[0])} ถึง ${len(FLOOR_H_LIMIT[1])}`, `Not possible: each floor must be ${len(FLOOR_H_LIMIT[0])} to ${len(FLOOR_H_LIMIT[1])}`)}</p>
          {fit && Math.abs(now - target) >= 0.005 && <button type="button" className={`${btn} w-full`} onClick={() => api.setFloorHeights(b.id, fit)}>{t("ปรับความสูง", "Apply heights")}</button>}
        </div>
      )}
    </div>
  );
}

/** ดีไซน์ตึกจากข้างนอก (หน้าสาขา · ข้อเสนอ 1 · 2026-12-09) — วัสดุ · สีผนัง · หลังคา · สีกรอบหน้าต่าง · ป้ายชื่อ · ลายหน้าต่างอัตโนมัติ
 *  เก็บต่อตึก (erp_wh_buildings.style) · ทุกครั้งที่แก้ = ย้อนได้ (Ctrl+Z / แจ้งผล) + ลงประวัติ · กลับค่าเริ่มต้นได้ */
function BuildingDesign({ b, api }: { b: WhBuilding; api: EditApi }) {
  const st = buildingStyle(b);
  const raw = b.style ?? {};
  const set = (patch: Partial<WhBuildingStyle>) => api.updateBuilding(b.id, { style: cleanBuildingStyle({ ...raw, ...patch }) });
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-2 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="mt-3 border-t border-slate-100 pt-2">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700">ดีไซน์ตึก (ภาพจากข้างนอก)</span>
        {b.style && <button type="button" className="text-xs text-slate-500 underline" onClick={() => api.updateBuilding(b.id, { style: null })}>กลับค่าเริ่มต้น</button>}
      </div>
      <div className="text-xs text-slate-500">วัสดุผนัง</div>
      <div className="mt-1 flex gap-1">
        {(Object.keys(WALL_MATERIALS) as WhWallMaterial[]).map((m) => (
          <button key={m} type="button" aria-pressed={st.material === m} className={seg(st.material === m)} onClick={() => set({ material: m, wall: null })}>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: WALL_MATERIALS[m].color }} />{WALL_MATERIALS[m].label}
          </button>
        ))}
      </div>
      <div className="mt-2 text-xs text-slate-500">สีผนัง</div>
      <Swatches value={raw.wall ?? null} onPick={(c) => set({ wall: c })} auto={{ label: "ตามวัสดุ", color: WALL_MATERIALS[st.material].color }} />
      <div className="mt-1 text-xs text-slate-500">หลังคา</div>
      <div className="mt-1 flex gap-1">
        {(Object.keys(ROOF_KINDS) as WhRoof[]).map((r) => (
          <button key={r} type="button" aria-pressed={st.roof === r} className={seg(st.roof === r)} onClick={() => set({ roof: r, roof_color: null })}>{ROOF_KINDS[r].label}</button>
        ))}
      </div>
      <Swatches value={raw.roof_color ?? null} onPick={(c) => set({ roof_color: c })} auto={{ label: "สีเริ่ม", color: ROOF_KINDS[st.roof].color }} />
      <div className="mt-1 text-xs text-slate-500">สีกรอบหน้าต่าง/ประตู</div>
      <Swatches value={raw.frame ?? null} onPick={(c) => set({ frame: c })} auto={{ label: "เทาเข้ม", color: FRAME_DEFAULT }} />
      <label className="mt-1 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={st.sign} onChange={(e) => set({ sign: e.target.checked })} />ป้ายชื่อตึกบนผนังหน้า</label>
      <label className="mt-1 flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={st.autoWindows} onChange={(e) => set({ auto_windows: e.target.checked })} />
        <span>ลายหน้าต่างอัตโนมัติ<span className="block text-xs text-slate-500">ชั้นที่ยังไม่วางหน้าต่าง/ประตูที่ผนังรอบตึก · วางของจริงในชั้นนั้นแล้วลายนี้หายเอง · ปิด = ผนังเรียบ</span></span></label>
    </div>
  );
}

/** แก้ของตกแต่งรอบตึก 1 ชิ้น (ข้อเสนอ 5) */
function DecorCard({ dc, api, head }: { dc: WhDecor; api: EditApi; head: (t: string) => ReactNode }) {
  const def = DECOR_DEF[dc.kind];
  return (
    <div className={card}>
      {head(def.label)}
      <SizeHead />
      <LenField label="กว้าง" value={dc.w} stepM={0.5} min={def.min} max={200} onCommit={(v) => api.updateDecor(dc.id, { w: v })} />
      <LenField label="ลึก" value={dc.d} stepM={0.5} min={def.min} max={200} onCommit={(v) => api.updateDecor(dc.id, { d: v })} />
      {dc.kind !== "road" && dc.kind !== "parking" && <>
        <div className="mt-1 text-xs text-slate-500">สี</div>
        <Swatches value={dc.color ?? null} onPick={(c) => api.updateDecor(dc.id, { color: c })} auto={{ label: "สีเริ่ม", color: def.color }} />
      </>}
      <p className="text-xs text-slate-500">ลากในภาพเพื่อย้าย · สี่เหลี่ยมที่ขอบ = ยืด/หด</p>
      <div className="mt-2 flex gap-2">
        <button type="button" className={`${btn} flex-1`} onClick={() => api.rotateDecor(dc.id)}><Icon name="refresh" />หมุน</button>
        <button type="button" className={`${btnDanger} flex-1`} onClick={() => api.deleteDecor(dc.id)}><Icon name="trash" />ลบ</button>
      </div>
    </div>
  );
}

export function EditPanel({ tree, stockZones, zoneColors, trash, level, site, building, floor, sel, multi, pickMany, onPickMany, snap, onSnap, minAisle, api, onClear,
  templates, versions, versionsErr, preview, onRetryVersions, boxes = [], boxSizes = [], binItems = [], binOps, onSelectBin, stock, fullWalls = false, onFullWalls, dock, fillStock, boxTypes = [], rackCount, departments = [] }: {
  fillStock?: Record<string, number>; boxTypes?: WhBoxType[];
  /** แผนก (ป้าย "เป็นโซนของแผนก" ในแผงโซนสี) */
  departments?: WhDepartment[];
  rackCount?: RackCountApi;
  tree: WhLayoutTree; stockZones: WhStockZone[]; zoneColors: Record<string, string>; trash: WhTrashItem[]; level: "site" | "building" | "floor";
  site: WhSite; building: WhBuilding | null; floor: WhFloor | null; sel: Sel;
  multi: string[]; pickMany: boolean; onPickMany: (v: boolean) => void; snap: number; onSnap: (v: number) => void; minAisle: number;
  api: EditApi; onClear: () => void;
  templates: WhRackTemplate[]; versions: WhFloorVersion[] | null; versionsErr: string | null; preview: WhFloorVersion | null; onRetryVersions: () => void;
  boxes?: WhBox[]; boxSizes?: WhBoxSize[];
  binItems?: WhBinItem[]; binOps?: BinOps; onSelectBin?: (holderId: string, level: number, bin: number, kind?: "rack" | "item") => void; stock?: StockInfo;
  /** ผนังเต็มอยู่ไหม + สลับ (เตือนหน้าต่างสูงเกินผนังเตี้ย · ข้อเสนอ 3) */
  fullWalls?: boolean; onFullWalls?: (on: boolean) => void;
  /** แผงข้างพับได้ (ชั้นนี้) — หน้าเป็นคนเก็บค่าจำต่อคน + แผงเสริม (นับสต็อก/แสง) */
  dock?: { layout: SideDockLayout<WhDockId>; setLayout: (l: SideDockLayout<WhDockId>) => void; extra?: Partial<Record<WhDockId, SideDockPanel>> };
}) {
  const t = useT();
  const { can, permsReady } = useAuth();
  // ขนาดกล่องลัง กับ ขนาดกล่องอะไหล่ อยู่ตารางเดียวกัน (kind) — แยกรายการให้แต่ละที่
  const boxOnly = boxSizeList(boxSizes), binSizes = binSizeList(boxSizes);
  const shopEdit = permsReady && can("shop_planner.edit");
  const [libMode, setLibMode] = useLibMode();
  const head = (title: string) => (
    <div className="mb-1 flex items-center justify-between"><span className="text-sm font-semibold text-slate-800">{title}</span>
      <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button></div>
  );

  if (level === "site") {
    const b = sel?.kind === "building" ? tree.buildings.find((x) => x.id === sel.id) : undefined;
    const dc = sel?.kind === "decor" ? (site.decor ?? []).find((x) => x.id === sel.id) : undefined;
    return (
      <div className="space-y-3">
        {b ? (
          <div className={card}>
            {head(`แก้ ${b.name}`)}
            <BuildingFields b={b} api={api} />
            <p className="text-xs text-slate-500">ลากตึกในภาพเพื่อย้ายตำแหน่ง</p>
            <BuildingDesign b={b} api={api} />
            <FloorHeights key={b.id} b={b} tree={tree} api={api} />
            <div className="mt-2 flex gap-2"><button type="button" className={`${btn} flex-1`} onClick={() => api.copyBuilding(b.id)}><Icon name="copy" />{tr("ก๊อปตึกนี้", "Copy building")}</button><button type="button" className={`${btn} flex-1`} onClick={() => api.flipBuilding(b.id)}><Icon value="i:arrows-horizontal" />{tr("พลิกตึก", "Flip building")}</button></div>
            <div className="mt-2 flex gap-2"><button type="button" className={`${btn} flex-1`} onClick={() => api.enterBuilding(b.id)}><Icon name="stack-2" />แก้ชั้นในตึก</button><button type="button" className={`${btnDanger} flex-1`} onClick={() => api.deleteBuilding(b.id)}><Icon name="trash" />ลบตึก</button></div>
          </div>
        ) : dc ? (
          <DecorCard dc={dc} api={api} head={head} />
        ) : (
          <div className={card}>
            <div className="text-sm font-semibold text-slate-800">จัดผังทุกตึก</div>
            <p className="mb-2 text-xs text-slate-500">ลากตึกในภาพเพื่อย้าย · แตะตึกเพื่อแก้ชื่อ/ขนาด/ดีไซน์ หรือเข้าไปแก้ชั้น</p>
            <button type="button" className={`${btn} w-full`} onClick={api.addBuilding}><Icon name="plus" />เพิ่มตึก</button>
            <div className="mt-3 text-xs font-semibold text-slate-700">ของตกแต่งรอบตึก</div>
            <p className="mb-1 text-xs text-slate-500">กดเพื่อวางที่ว่าง แล้วลากไปที่ต้องการ · แตะชิ้นเพื่อแก้ขนาด/สี/ลบ</p>
            <div className="grid grid-cols-3 gap-1">
              {(Object.keys(DECOR_DEF) as WhDecorKind[]).map((k) => (
                <button key={k} type="button" className={`${btn} px-1 text-xs`} onClick={() => api.addDecor(k)}><Icon name={DECOR_DEF[k].icon} />{DECOR_DEF[k].label}</button>
              ))}
            </div>
          </div>
        )}
        <div className={card}>
          <div className="text-sm font-semibold text-slate-800">สาขา</div>
          <TextField label="ชื่อสาขา" value={site.name} onCommit={(v) => api.updateSite({ name: v })} />
          <SizeHead title="ขนาดพื้นที่" />
          <LenField label="พื้นที่กว้าง" value={site.grid_w} stepM={1} min={LIMITS.siteSize[0]} max={LIMITS.siteSize[1]} onCommit={(v) => api.updateSite({ grid_w: v })} />
          <LenField label="พื้นที่ลึก" value={site.grid_d} stepM={1} min={LIMITS.siteSize[0]} max={LIMITS.siteSize[1]} onCommit={(v) => api.updateSite({ grid_d: v })} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={`${btn} flex-1`} onClick={api.addSite}><Icon name="plus" />เพิ่มสาขา</button>
            <button type="button" className={`${btnDanger} flex-1`} onClick={api.deleteSite}><Icon name="trash" />ลบสาขานี้</button>
          </div>
        </div>
        <TrashList trash={trash} onRestore={api.restore} />
      </div>
    );
  }

  if (level === "building" && building) {
    const floors = tree.floors.filter((f) => f.building_id === building.id).sort((a, b) => a.sort - b.sort);
    return (
      <div className="space-y-3">
        <div className={card}>
          <div className="text-sm font-semibold text-slate-800">ตึก {building.name}</div>
          <BuildingFields b={building} api={api} />
          <BuildingDesign b={building} api={api} />
        </div>
        <div className={card}><FloorHeights key={building.id} b={building} tree={tree} api={api} /></div>
        <div className={card}>
          <div className="text-sm font-semibold text-slate-800">ชั้นของ {building.name}</div>
          <p className="mb-2 text-xs text-slate-500">แก้ชื่อ · เลื่อนลำดับ · คัดลอกผัง (ได้ชั้นวางเหมือนกันทุกตัว) · ลบชั้น</p>
          {floors.slice().reverse().map((f, i) => (
            <div key={f.id} className="flex items-center gap-1 border-b border-slate-100 py-1.5 last:border-0">
              <div className="w-20"><TextField label="" value={f.name} maxLength={12} onCommit={(v) => api.updateFloor(f.id, { name: v })} /></div>
              <span className="flex-1 truncate text-xs text-slate-500">{tree.racks.filter((r) => r.floor_id === f.id).length} ชั้นวาง</span>
              <button type="button" className={`${btn} w-8 px-0`} disabled={i === 0} onClick={() => api.moveFloor(f.id, 1)} title="ขึ้น" aria-label="เลื่อนขึ้น"><Icon name="chevron-up" /></button>
              <button type="button" className={`${btn} w-8 px-0`} disabled={i === floors.length - 1} onClick={() => api.moveFloor(f.id, -1)} title="ลง" aria-label="เลื่อนลง"><Icon name="chevron-down" /></button>
              <button type="button" className={`${btn} w-8 px-0`} onClick={() => api.copyFloor(f.id)} title="คัดลอกผังเป็นชั้นใหม่" aria-label="คัดลอกผัง"><Icon name="copy" /></button>
              <button type="button" className={`${btn} w-8 px-0`} onClick={() => api.flipFloor(f.id)} title={tr("พลิกเฉพาะชั้นนี้", "Flip this floor only")} aria-label={tr("พลิกเฉพาะชั้นนี้", "Flip this floor only")}><Icon value="i:arrows-horizontal" /></button>
              <button type="button" className={`${btn} w-8 px-0 text-red-600`} onClick={() => api.deleteFloor(f.id)} title="ลบชั้น" aria-label="ลบชั้น"><Icon name="trash" /></button>
            </div>
          ))}
          <button type="button" className={`${btn} mt-2 w-full`} onClick={() => api.addFloor(building.id)}><Icon name="plus" />เพิ่มชั้นว่าง</button>
        </div>
        <TrashList trash={trash} onRestore={api.restore} />
      </div>
    );
  }

  if (level === "floor" && floor && building && preview) {
    return <VersionPreviewCard tree={tree} floor={floor} v={preview} api={api} />;
  }

  if (level === "floor" && floor && building) {
    const rack = sel?.kind === "rack" ? tree.racks.find((r) => r.id === sel.id) : undefined;
    const zone = sel?.kind === "zone" ? tree.zones.find((z) => z.id === sel.id) : undefined;
    const part = sel?.kind === "part" ? tree.parts.find((x) => x.id === sel.id) : undefined;
    const partEl = part ? <PartCard area={{ w: building.width, d: building.depth }} doorBoth={part.kind === "door" && !openingSeg(part, wallSegments(tree.parts.filter((x) => x.floor_id === part.floor_id && x.id !== part.id), building.width, building.depth))?.side} part={part} api={api} head={head} snap={snap} fullWalls={fullWalls} onFullWalls={onFullWalls} windowCount={tree.parts.filter((x) => x.floor_id === part.floor_id && x.kind === "window").length} upFloor={floorNeighbor(tree, part.floor_id, 1)} floors={tree.floors.filter((f) => f.building_id === building.id).sort((a, b) => a.sort - b.sort)} /> : null;
    const item = sel?.kind === "item" ? tree.items.find((x) => x.id === sel.id) : undefined;
    const ebox = sel?.kind === "box" ? boxes.find((b) => b.id === sel.id) : undefined;
    const boxEl = ebox ? <BoxCard bx={ebox} tree={tree} boxes={boxes} sizes={boxOnly} api={api} head={head} /> : null;
    const itemEl = item ? (
      <>
        {item.kind === "box_stack" && <StackCard stack={item} boxes={boxes} sizes={boxOnly} api={api} />}
        <ItemCard item={item} api={api} head={head} snap={snap} stockZones={stockZones} binSizes={binSizes} zones={lightZones(tree.items.filter((x) => x.floor_id === item.floor_id)).map((z) => z.name).filter(Boolean)} />
        {holderOf(tree, item.id) && building && (
          <RackContents holder={holderOf(tree, item.id)!} tree={tree} items={binItems} boxes={boxes} building={building} floor={floor} ops={binOps} stock={stock} countApi={rackCount} countInfo={rackCount?.map.get(item.id) ?? null}
            selLevel={sel?.level} selBin={sel?.bin} onSelectBin={(l, b) => onSelectBin?.(item.id, l, b, "item")} onSelectBox={(id) => { const b = boxes.find((x) => x.id === id); if (b) api.findBox(b); }} />
        )}
      </>
    ) : null;
    const zm = new Map(stockZones.map((z) => [z.id, z]));
    const floorRacks = tree.racks.filter((r) => r.floor_id === floor.id);
    const warns = aisleWarnings(floorRacks, minAisle);
    const codeOf = (id: string) => floorRacks.find((r) => r.id === id)?.code ?? "?";
    const manyRacks = multi.filter((id) => floorRacks.some((r) => r.id === id));
    const multiItems = (tree.items ?? []).filter((x) => x.floor_id === floor.id && !x.parked && multi.includes(x.id)), multiItemCount = multiItems.length;
    const g0 = multiItems[0]?.grp;
    const grpItems = g0 && multiItemCount === multi.length && multiItems.every((x) => x.grp === g0) && (tree.items ?? []).filter((x) => x.floor_id === floor.id && !x.parked && x.grp === g0).length === multiItemCount ? multiItems : null;
    const hasSel = !!(part || ebox || item || multi.length > 1 || rack || zone);
    const panels: Partial<Record<WhDockId, SideDockPanel>> = {
      ...(dock?.extra ?? {}),
      ...(hasSel ? { sel: { content: <>
{partEl}{boxEl}{itemEl}
        {multi.length > 1 && (
          <div className={card}>
            {head(grpItems ? (grpItems[0].grp_label || tr("กลุ่ม", "Group")) : `เลือกไว้ ${multi.length} ชิ้น`)}
            {grpItems ? <GroupBar items={grpItems} api={api} /> : <p className="text-xs text-slate-500">ลากตัวใดตัวหนึ่งในภาพ = ย้ายทั้งกลุ่ม · ลูกศรบนแป้นพิมพ์ขยับได้</p>}
            <div className="mt-2 text-xs font-medium text-slate-600">จัดแนว</div>
            <div className="mt-1 grid grid-cols-4 gap-1">
              {([["left", "ชิดซ้าย"], ["centerX", "กลาง ↔"], ["right", "ชิดขวา"], ["spreadX", "เว้นเท่า ↔"], ["back", "ชิดหลัง"], ["centerY", "กลาง ↕"], ["front", "ชิดหน้า"], ["spreadY", "เว้นเท่า ↕"]] as [AlignMode, string][]).map(([m, l]) => (
                <button key={m} type="button" className={`${btn} px-1 text-xs`} onClick={() => api.align(m)}>{l}</button>
              ))}
            </div>
            {manyRacks.length > 0 && (
              <>
                <label className="mt-2 block text-sm">
                  <span className="text-slate-500">โซนสต็อก ({manyRacks.length} ชั้นวาง)</span>
                  <select className={`${input} mt-0.5`} value="" onChange={(e) => { if (e.target.value) api.updateMany({ warehouse_id: e.target.value === "-" ? null : e.target.value }); }}>
                    <option value="">— เลือกเพื่อเปลี่ยนทั้งหมด —</option>
                    <option value="-">ยังไม่ตั้งโซน</option>
                    {stockZones.map((z) => <option key={z.id} value={z.id}>{z.code.replace(/^WH-/, "")} · {z.name}</option>)}
                  </select>
                </label>
              </>
            )}
            {manyRacks.length + multiItemCount > 0 && (
              <>
                <div className="mt-2 text-sm text-slate-500">{t(`สีของที่เลือก (${manyRacks.length + multiItemCount} ชิ้น)`, `Colour of selected (${manyRacks.length + multiItemCount})`)}</div>
                <Swatches value={undefined} onPick={(c) => api.recolorMany(c)} auto={{ label: "สีเริ่ม", color: NO_ZONE_TONE[1] }} />
              </>
            )}
            {multiItemCount > 0 && shopEdit && (
              <button type="button" className={`${btn} mt-2 w-full text-xs`} onClick={() => void api.openAsShopPlan(multiItems.map((x) => x.id))}
                title={tr("สร้างผังร้านใหม่จากวัตถุที่เลือก แล้วเปิดในแอปจัดร้าน — จัดต่อ/พิมพ์รายการราคาได้ (ผังคลังไม่เปลี่ยน)", "Create a new shop plan from the selected objects and open it in Shop planner (warehouse layout unchanged)")}>
                <Icon name="building-store" />{tr("เปิดเป็นแผนร้าน ↗", "Open as shop plan ↗")}
              </button>
            )}
            {!grpItems && multiItemCount > 1 && (
              <button type="button" className={`${btn} mt-2 w-full`} onClick={api.makeGroup} title={tr("รวมวัตถุที่เลือกเป็นกลุ่ม — แตะชิ้นไหนก็เลือกทั้งกลุ่ม ลาก/หมุนไปด้วยกัน", "Group the selected objects — tap any to select all, move/rotate together")}>
                <Icon name="layout-grid" />{tr(`รวมเป็นกลุ่ม (${multiItemCount} วัตถุ)`, `Group (${multiItemCount} objects)`)}
              </button>
            )}
            <div className="mt-2 flex gap-2">
              <button type="button" className={`${btn} flex-1`} onClick={api.duplicate}><Icon name="copy" />ทำสำเนา</button>
              <button type="button" className={`${btnDanger} flex-1`} onClick={api.deleteSelected}><Icon name="trash" />ลบทั้งหมด</button>
            </div>
          </div>
        )}
        {rack && (
          <RackCard rack={rack} stockZones={stockZones} zoneColors={zoneColors} zone={rack.warehouse_id ? zm.get(rack.warehouse_id) : null} api={api} head={head} />
        )}
        {rack && building && floor && (
          <RackContents holder={holderOf(tree, rack.id)!} tree={tree} items={binItems} boxes={boxes} building={building} floor={floor} ops={binOps} stock={stock} countApi={rackCount} countInfo={rackCount?.map.get(rack.id) ?? null}
            selLevel={sel?.level} selBin={sel?.bin} onSelectBin={(l, b) => onSelectBin?.(rack.id, l, b, "rack")} onSelectBox={(id) => { const b = boxes.find((x) => x.id === id); if (b) api.findBox(b); }} />
        )}
        {rack && <RackBoxesCard rack={rack} boxes={boxes} sizes={boxOnly} api={api} />}
        {rack && <RackStackCard rack={rack} racks={tree.racks.filter((r) => r.floor_id === rack.floor_id && !r.parked)} items={tree.items.filter((x) => x.floor_id === rack.floor_id)} api={api} />}
        {rack && <RackFillCard key={rack.id} rack={rack} racks={tree.racks.filter((r) => r.floor_id === rack.floor_id && !r.parked)} boxes={boxes} items={binItems} stock={fillStock} api={api} selLevel={sel?.level} selBin={sel?.bin} />}
        {zone && zone.kind === "paint" && (() => {
          const group = samePaintZone(zone, tree.zones, stockZones, zoneColors);
          const area = Math.round(group.reduce((s, z) => s + z.width * z.depth, 0) * 10) / 10;
          return (
            <div className={card}>
              {head("แก้โซนสี")}
              <p className="mb-1 text-xs text-slate-500">{group.length > 1 ? `โซนนี้มี ${group.length} ชิ้น · ` : ""}รวม {area.toLocaleString("th-TH")} ตร.ม. · แก้ชื่อ/สี = เปลี่ยนทั้งโซน</p>
              <TextField label="ชื่อโซน" value={zone.label} maxLength={40} onCommit={(v) => api.updatePaintZone(zone.id, { label: v })} />
              <div className="py-1 text-sm">
                <span className="text-slate-500">สี</span>
                <div className="mt-0.5"><ColorInput value={paintZoneColor(zone, stockZones, zoneColors)} allowText={false} swatches={PAINT_SWATCHES.map((c) => ({ color: c, label: c }))} onChange={(v) => api.updatePaintZone(zone.id, { color: v, warehouse_id: null })} /></div>
              </div>
              {stockZones.length > 0 && (
                <label className="block py-1 text-sm">
                  <span className="text-slate-500">ผูกโซนสต๊อก (สีตามแถบโซน)</span>
                  <select className={`${input} mt-0.5`} value={zone.warehouse_id ?? ""} onChange={(e) => { const sz = stockZones.find((v) => v.id === e.target.value); api.updatePaintZone(zone.id, sz ? { warehouse_id: sz.id, color: null, label: zone.label || sz.name } : { warehouse_id: null, color: paintZoneColor(zone, stockZones, zoneColors) }); }}>
                    <option value="">ไม่ผูก</option>
                    {stockZones.map((sz) => <option key={sz.id} value={sz.id}>{sz.code} {sz.name}</option>)}
                  </select>
                </label>
              )}
              <PaintZoneSpeedRole zone={zone} onChange={(v) => api.updatePaintZone(zone.id, { speed_role: v })} />
              <PaintZoneDepartment zone={zone} departments={departments} onChange={(v) => api.updatePaintZone(zone.id, { department_id: v })} />
              <SizeHead />
              <LenField label="กว้าง (ชิ้นนี้)" value={zone.width} stepM={0.1} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { width: v })} />
              <LenField label="ลึก (ชิ้นนี้)" value={zone.depth} stepM={0.1} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { depth: v })} />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" className={btnDanger} onClick={() => api.deleteZone(zone.id)}><Icon name="trash" />ลบชิ้นนี้</button>
                <button type="button" className={btnDanger} disabled={group.length < 2} onClick={() => api.deletePaintZone(zone.id)}><Icon name="trash" />ลบทั้งโซน</button>
              </div>
            </div>
          );
        })()}
        {zone && zone.kind !== "paint" && (
          <div className={card}>
            {head(`แก้โซนพื้น`)}
            <TextField label="ชื่อ" value={zone.label} maxLength={40} onCommit={(v) => api.updateZone(zone.id, { label: v })} />
            <label className="block py-1 text-sm">
              <span className="text-slate-500">ประเภท</span>
              <select className={`${input} mt-0.5`} value={zone.kind} onChange={(e) => api.updateZone(zone.id, { kind: e.target.value as WhZoneKind })}>
                {ZONE_KINDS.filter((k) => k !== "paint").map((k) => <option key={k} value={k}>{tr(ZONE_KIND_LABEL[k], ZONE_KIND_EN[k])}</option>)}
              </select>
            </label>
            {ZONE_STYLES[zone.kind] && (
              <label className="block py-1 text-sm">
                <span className="text-slate-500">{zone.kind === "lift" ? "แบบ" : "ทิศทางเดิน (ตามแนวยาว)"}</span>
                <select className={`${input} mt-0.5`} value={zone.style ?? ZONE_STYLES[zone.kind]![0].v} onChange={(e) => api.updateZone(zone.id, { style: e.target.value })}>
                  {ZONE_STYLES[zone.kind]!.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select>
              </label>
            )}
            {zone.kind === "lift" && zone.style !== "elevator" && (
              <button type="button" className={`${btn} my-1 w-full`} onClick={() => api.railAroundStairs(zone.id)}><Icon name="minus" />กั้นราวรอบบันได (เว้นทางขึ้น)</button>
            )}
            <SizeHead />
            <LenField label="กว้าง" value={zone.width} stepM={0.1} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { width: v })} />
            <LenField label="ลึก" value={zone.depth} stepM={0.1} min={LIMITS.zoneSize[0]} max={LIMITS.zoneSize[1]} onCommit={(v) => api.updateZone(zone.id, { depth: v })} />
            <p className="text-xs text-slate-500">ลากสี่เหลี่ยมที่ขอบในภาพเพื่อยืด/หด · วงกลมเพื่อหมุน</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button type="button" className={btn} onClick={() => api.rotateZone(zone.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>
              <button type="button" className={btn} onClick={api.duplicate} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
              <button type="button" className={btnDanger} onClick={() => api.deleteZone(zone.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
            </div>
          </div>
        )}
</> } } : {}),
      lib: { content: <>
        {<div id="whs-lib" className="scroll-mt-14"><LibraryPanel api={api} mode={libMode} onMode={setLibMode} counts={{
          obj: tree.items.filter((x) => x.floor_id === floor.id && !ITEM_DEF[x.kind]?.light).length,
          light: tree.items.filter((x) => x.floor_id === floor.id && !!ITEM_DEF[x.kind]?.light).length,
          open: tree.parts.filter((x) => x.floor_id === floor.id && x.kind !== "gap" && x.kind !== "wall").length,
        }} /></div>}
</> },
      tpl: { content: <>
        {<div id="whs-tpl" className="scroll-mt-14"><TemplatesCard templates={templates} api={api} rack={rack ?? null} /></div>}
</> },
      add: { content: <>
        {!sel && <BudgetCard tree={tree} floorId={floor.id} />}
        {(
          <div id="whs-add" className={`${card} scroll-mt-14`}>
            <div className="text-sm font-semibold text-slate-800">จัดผังชั้น {floor.name}</div>
            <p className="mb-2 text-xs text-slate-500">ลากชิ้นในภาพเพื่อย้าย · ลากที่ว่าง = ตีกรอบเลือกหลายชิ้น (Shift เพิ่ม · Ctrl เอาออก) · คลิกขวาลาก = หมุนมุมมอง · กดลูกกลิ้งลาก = เลื่อน · กดค้างที่ชิ้นแล้วลากวน = หมุน</p>
            <button type="button" className={`${btn} w-full ${api.held === "rack" ? heldCls : ""}`} onClick={() => api.hold({ kind: "rack" })} aria-pressed={api.held === "rack"}><Icon name="plus" />{api.held === "rack" ? "คลิกพื้นเพื่อวางชั้นวาง…" : "เพิ่มชั้นวาง"}</button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["lift", "door", "pack", "aisle", "nogo", "void"] as WhZoneKind[]).map((k) => (
                <button key={k} type="button" className={btn} onClick={() => api.addZone(k)} title={k === "void" ? tr("ตรงนี้ไม่มีพื้น มองทะลุลงชั้นล่าง (ชั้นลอย / โถงสูง)", "No floor here, open to the level below (mezzanine / double height)") : undefined}><Icon name="plus" />{tr(ZONE_KIND_LABEL[k], ZONE_KIND_EN[k])}</button>
              ))}
            </div>
          </div>
        )}
        {<div id="whs-row" className="scroll-mt-14"><RowCard api={api} fromRack={rack?.code ?? null} /></div>}
        {warns.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-red-700"><Icon name="alert-triangle" />ทางเดินแคบ {warns.length} จุด</div>
            <p className="text-xs text-red-700/80">แคบกว่า {minAisle} ม. — รถเข็น/คนยกของเดินผ่านลำบาก (ขึ้นแถบแดงในภาพ)</p>
            <div className="mt-1 space-y-0.5 text-sm text-red-800">
              {warns.slice(0, 8).map((w) => <div key={`${w.a}:${w.b}`}>{codeOf(w.a)} ↔ {codeOf(w.b)} · เหลือ {w.gap} ม.</div>)}
            </div>
          </div>
        )}
</>, badge: warns.length ? <span className="text-red-600">⚠ {warns.length}</span> : undefined },
      help: { content: <>
        {(
          <div id="whs-help" className={`${card} scroll-mt-14`}>
            <div className="text-sm font-semibold text-slate-800">ตัวช่วยจัดผัง</div>
            <label className="flex items-center justify-between gap-2 py-1 text-sm">
              <span className="text-slate-500">ช่องตาราง (ของเกาะเส้นตอนลาก/ยืด)</span>
              <select className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm" value={snap} onChange={(e) => onSnap(Number(e.target.value))}>
                {SNAP_STEPS.map((s) => <option key={s} value={s}>{s} ม.</option>)}
              </select>
            </label>
            <button type="button" onClick={() => onPickMany(!pickMany)}
              className={`mt-1 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border text-sm ${pickMany ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700"}`}>
              <Icon name="list-check" />{pickMany ? "กำลังเลือกหลายตัว — แตะอีกครั้งเพื่อปิด" : "เลือกหลายตัว (สำหรับมือถือ)"}
            </button>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">คีย์ลัด: V เลือก/ย้าย · B ตีกรอบ · H มือ (หรือกด Space ค้าง) · O หมุนมุมมอง · S ปรับขนาด · M วัดระยะ · W วาดผนัง (Shift ค้าง = สลับเส้น/กล่อง) · R หมุน · ลูกศรขยับ (Shift = 1 ม. · Alt = 5 ซม.) · กด Alt ค้างตอนลาก = ขยับละเอียด · Ctrl+D ทำสำเนา · Delete ลบ · Esc ยกเลิกเลือก · Ctrl+Z ย้อน · Ctrl+Y ทำซ้ำ · F เต็มจอ</p>
          </div>
        )}
</> },
      ver: { content: <>
        {<div id="whs-ver" className="scroll-mt-14"><VersionsCard versions={versions} err={versionsErr} api={api} onRetry={onRetryVersions} /></div>}
</> },
      color: { content: <>
        {<div id="whs-color" className="scroll-mt-14 space-y-3"><ZoneColorsCard stockZones={stockZones} zoneColors={zoneColors} api={api} /><BoxTypesCard types={boxTypes} boxes={boxes} api={api} /></div>}
</> },
      size: { content: <>
        {(
          <div id="whs-size" className={`${card} scroll-mt-14`}>
            <div className="text-sm font-semibold text-slate-800">ขนาดพื้น (= ขนาดตึก {building.name})</div>
            <BuildingFields b={building} api={api} sizeOnly />
          </div>
        )}
</> },
      trash: { content: <TrashList trash={trash} onRestore={api.restore} />, badge: trash.length ? trash.length : undefined },
    };
    return <SideDock frame="rail" floatKey="warehouse3d" defs={whDockDefs(t, "edit")} presets={whDockPresets(t)} layout={dock?.layout ?? WH_DOCK_DEFAULT} setLayout={dock?.setLayout ?? (() => {})} panels={panels} defaultLayout={WH_DOCK_DEFAULT} />;
  }
  return null;
}

/** แผงแก้ชั้นวาง 1 ตัว: รหัส · โซน · สี · ระดับ/ช่อง · ความสูงแต่ละระดับ · ขนาด · หมุน/สำเนา/ลบ */
function RackCard({ rack, stockZones, zoneColors, zone, api, head }: {
  rack: WhRack; stockZones: WhStockZone[]; zoneColors: Record<string, string>; zone: WhStockZone | null | undefined; api: EditApi; head: (t: string) => ReactNode;
}) {
  const [showHeights, setShowHeights] = useState(!!rack.level_heights);
  const heights = rackLevelHeights(rack);
  const { unit: lenUnit } = useContext(LenUnitCtx);
  const setHeight = (i: number, v: number) => {
    const next = heights.map((h, j) => (j === i ? v : h));
    api.updateRack(rack.id, { level_heights: next.every((h) => Math.abs(h - DEFAULT_LEVEL_H) < 1e-6) ? null : next });
  };
  return (
    <div className={card}>
      {head(`แก้ชั้นวาง ${rack.code}`)}
      <TextField label="รหัสชั้นวาง" value={rack.code} maxLength={16} onCommit={(v) => api.updateRack(rack.id, { code: v })} />
      <label className="block py-1 text-sm">
        <span className="text-slate-500">โซนสต็อก</span>
        <select className={`${input} mt-0.5`} value={rack.warehouse_id ?? ""} onChange={(e) => api.updateRack(rack.id, { warehouse_id: e.target.value || null })}>
          <option value="">— ยังไม่ตั้งโซน —</option>
          {stockZones.map((z) => <option key={z.id} value={z.id}>{z.code.replace(/^WH-/, "")} · {z.name}</option>)}
        </select>
      </label>
      <div className="pt-1 text-sm text-slate-500">สีชั้นวาง</div>
      <Swatches value={rack.color ?? null} onPick={(c) => api.updateRack(rack.id, { color: c })} auto={{ label: "ตามโซน", color: stockZoneColor(zone, zoneColors) }} />
      <NumField label="ระดับ (ชั้นของชั้นวาง)" value={rack.levels} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onCommit={(v) => api.updateRack(rack.id, { levels: v, level_heights: resizeLevelHeights(rack, v) })} />
      <NumField label="ช่องต่อระดับ" value={rack.bins} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onCommit={(v) => api.updateRack(rack.id, { bins: v })} />
      <label className="flex items-start gap-2 text-sm text-slate-700" title={tr("เปิด = ตอนนับสต๊อก/เลือกช่อง มีชั้น \"บนสุด\" เพิ่ม (ด้านบนชั้นวาง)", "On = stock count / bin picker gets an extra \"Top\" level (the rack top)")}>
        <input type="checkbox" className="mt-1" checked={!!rack.top_usable} onChange={(e) => api.updateRack(rack.id, { top_usable: e.target.checked })} />
        <span>{tr("วางของบนหลังชั้นวางได้ (นับเป็นชั้น \"บนสุด\")", "Top of rack holds goods (counts as \"Top\" level)")}</span>
      </label>
      <SizeHead />
      <LenField label="สูงรวม" value={rackTotalHeight(rack)} stepM={0.1} min={rackTotalLimit(rack.levels)[0]} max={rackTotalLimit(rack.levels)[1]} onCommit={(v) => api.updateRack(rack.id, { level_heights: levelHeightsForTotal(rack, v) })} />
      <div className="flex flex-wrap items-center gap-1 pb-1">
        <span className="text-[11px] text-slate-400">สำเร็จรูป</span>
        {RACK_HEIGHT_PRESETS.filter((h) => h >= rackTotalLimit(rack.levels)[0] && h <= rackTotalLimit(rack.levels)[1]).map((h) => {
          const on = Math.abs(rackTotalHeight(rack) - h) < 0.005;
          return <button key={h} type="button" onClick={() => api.updateRack(rack.id, { level_heights: levelHeightsForTotal(rack, h) })}
            className={`h-6 rounded-md border px-1.5 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{toLenUnit(h, lenUnit)} {LEN_UNITS[lenUnit].label}</button>;
        })}
      </div>
      <button type="button" className="flex w-full items-center justify-between py-1 text-left text-sm text-slate-500" onClick={() => setShowHeights(!showHeights)}>
        <span>ความสูงแต่ละระดับ {rack.level_heights ? "(ตั้งเอง)" : `(เท่ากัน ${toLenUnit(DEFAULT_LEVEL_H, lenUnit)} ${LEN_UNITS[lenUnit].label})`}</span>
        <Icon name={showHeights ? "chevron-up" : "chevron-down"} />
      </button>
      {showHeights && (
        <div className="mb-1 rounded-lg bg-slate-50 px-2 py-1">
          {heights.map((h, i) => heights.length - 1 - i).map((i) => (
            <LenField key={i} label={`ระดับ ${i + 1}${i === 0 ? " (ล่าง)" : ""}`} value={heights[i]} stepM={0.05} min={LEVEL_H_LIMIT[0]} max={LEVEL_H_LIMIT[1]} onCommit={(v) => setHeight(i, v)} />
          ))}
          {rack.level_heights && <button type="button" className="py-1 text-xs text-blue-700 underline" onClick={() => api.updateRack(rack.id, { level_heights: null })}>ให้ทุกระดับสูงเท่ากัน</button>}
        </div>
      )}
      <LenField label="ยาว" value={rack.width} stepM={0.1} min={LIMITS.rackSize[0]} max={LIMITS.rackSize[1]} onCommit={(v) => api.updateRack(rack.id, { width: v })} />
      <LenField label="ลึก" value={rack.depth} stepM={0.1} min={LIMITS.rackSize[0]} max={LIMITS.rackSize[1]} onCommit={(v) => api.updateRack(rack.id, { depth: v })} />
      <p className="text-xs text-slate-500">ลากสี่เหลี่ยมที่ขอบในภาพเพื่อยืด/หด · จุดบนสุด (เครื่องมือปรับขนาด S) ลากขึ้นลง = ปรับความสูง · สูงรวมเปลี่ยน = แบ่งให้แต่ละระดับตามสัดส่วนเดิม</p>
      {!rack.parked && <WheelField p={rack} onChange={(w) => api.updateRack(rack.id, { wheels: w })} />}
      <div className="mt-2 grid grid-cols-3 gap-2">
        <button type="button" className={btn} onClick={() => api.rotateRack(rack.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>
        <button type="button" className={btn} onClick={api.duplicate} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
        <button type="button" className={btnDanger} onClick={() => api.deleteRack(rack.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
      </div>
      <button type="button" className={`${btn} mt-2 w-full`} onClick={() => api.saveTemplate(rack.id)}><Icon name="layout-cards" />บันทึกชั้นวางนี้เป็นเทมเพลต</button>
    </div>
  );
}

/** เพิ่มชั้นวางเป็นแถว: N ตัวต่อแถว × จำนวนแถว เว้นทางเดิน (แบบเดียวกับชั้นวางที่เลือก ถ้ามี) */
function RowCard({ api, fromRack }: { api: EditApi; fromRack: string | null }) {
  const [perRow, setPerRow] = useState(4);
  const [rows, setRows] = useState(2);
  const [aisle, setAisle] = useState(1.2);
  return (
    <div className={card}>
      <div className="text-sm font-semibold text-slate-800">เพิ่มเป็นแถว</div>
      <p className="text-xs text-slate-500">{fromRack ? `แบบเดียวกับ ${fromRack} · วางใกล้ตัวนี้` : "ชั้นวาง 3×1 ม. 4 ระดับ · วางที่ว่างแรก"}</p>
      <NumField label="ตัวต่อแถว" value={perRow} min={1} max={20} onCommit={setPerRow} />
      <NumField label="จำนวนแถว" value={rows} min={1} max={10} onCommit={setRows} />
      <LenField label="ทางเดินระหว่างแถว" value={aisle} stepM={0.1} min={0} max={6} onCommit={(v) => setAisle(Math.round(v * 100) / 100)} />
      <button type="button" className={`${btn} mt-1 w-full`} onClick={() => api.addRow({ perRow, rows, aisle })}><Icon name="layout-list" />เพิ่ม {perRow * rows} ตัว</button>
    </div>
  );
}

// ══ รอบ 2 ══════════════════════════════════════════════════════════════════════

/** เทมเพลตชั้นวาง: ชุดสำเร็จจากระบบ + ของเรา (แก้ชื่อ/ลบได้) · แตะ = เพิ่มชั้นวางแบบนั้น · มีชั้นวางที่เลือก = "ใช้กับตัวนี้" ได้ */
function TemplatesCard({ templates, api, rack }: { templates: WhRackTemplate[]; api: EditApi; rack: WhRack | null }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(!rack);
  return (
    <div className={card}>
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)}>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="layout-cards" />เทมเพลตชั้นวาง</span>
        <Icon name={open ? "chevron-up" : "chevron-down"} />
      </button>
      {open && (
        <>
          <p className="mb-1 text-xs text-slate-500">{rack ? `กด "ใช้" = เปลี่ยน ${rack.code} เป็นแบบนั้น (ที่เดิม)` : "แตะเพื่อเพิ่มชั้นวางแบบนั้นในที่ว่าง"}</p>
          {templates.map((t) => (
            <div key={t.id} className="flex items-center gap-2 border-b border-slate-100 py-1.5 last:border-0">
              <div className="min-w-0 flex-1">
                {editing === t.id && !t.system ? (
                  <TextField label="" value={t.name} maxLength={60} onCommit={(v) => { api.renameTemplate(t, v); setEditing(null); }} />
                ) : (
                  <button type="button" className={`block w-full rounded-md text-left ${api.held === `tpl:${t.id}` ? heldCls : ""}`} onClick={() => (rack ? api.applyTemplate(rack.id, t) : api.hold({ kind: "tpl", tpl: t }))} aria-pressed={api.held === `tpl:${t.id}`}>
                    <span className="block truncate text-sm text-slate-800">{t.name}</span>
                    <span className="block text-[11px] text-slate-500">{templateSummary(t)} · {t.system ? "ระบบ" : "ของเรา"}</span>
                  </button>
                )}
              </div>
              {rack
                ? <button type="button" className={`${btn} px-2 text-xs`} onClick={() => api.applyTemplate(rack.id, t)}>ใช้</button>
                : <button type="button" className={`${btn} w-8 px-0 ${api.held === `tpl:${t.id}` ? heldCls : ""}`} onClick={() => api.hold({ kind: "tpl", tpl: t })} title="หยิบชั้นวางแบบนี้ไปวาง (คลิกพื้น)" aria-label="หยิบชั้นวางแบบนี้ไปวาง" aria-pressed={api.held === `tpl:${t.id}`}><Icon name="plus" /></button>}
              {!t.system && (
                <>
                  <button type="button" className={`${btn} w-8 px-0`} onClick={() => setEditing(editing === t.id ? null : t.id)} title="แก้ชื่อ" aria-label="แก้ชื่อเทมเพลต"><Icon name="pencil" /></button>
                  <button type="button" className={`${btn} w-8 px-0 text-red-600`} onClick={() => api.deleteTemplate(t)} title="ลบเทมเพลต" aria-label="ลบเทมเพลต"><Icon name="trash" /></button>
                </>
              )}
            </div>
          ))}
          {!templates.some((t) => !t.system) && <p className="pt-1 text-xs text-slate-500">ยังไม่มีเทมเพลตของเรา — แตะชั้นวางแล้วกด &quot;บันทึกชั้นวางนี้เป็นเทมเพลต&quot;</p>}
        </>
      )}
    </div>
  );
}

/** ลากปุ่มออกจากแผง (กดค้างแล้วลากเมาส์ออก) = หยิบของไปปล่อยในภาพ · คลิกเฉย ๆ ยังเป็นหยิบ/วางแบบเดิม (2026-12-10) */
export const dragHold = (api: EditApi, h: HoldSpec) => ({
  onPointerLeave: (e: { pointerType: string; buttons: number }) => { if (e.pointerType === "mouse" && e.buttons === 1 && api.held !== holdKey(h)) api.hold(h); },
});

const TILE_GRID = "grid grid-cols-4 gap-1.5 lg:grid-cols-3";
/** บันไดหักกลาง (เจ้าของเลือก 2026-12-11 ข้อ 1, 2, 4): ฝั่งที่หัก · ตัว U / ตัว L · ชานพัก · จำนวนขั้นช่วงล่าง/บน
 *  ค่าที่ยังไม่ตั้ง = ค่าอัตโนมัติ (บันไดเดิมหน้าตาไม่เปลี่ยน) · ทุกปุ่มย้อนได้ Ctrl+Z / แจ้งผลมุมจอ */
function StairTurnFields({ part, api }: { part: WhFloorPart; api: EditApi }) {
  const t = useT();
  const g = stairGeom(part), cfg: StairCfg = part.stair ?? {};
  const set = (patch: StairCfg, label: string) => api.updatePart(part.id, { stair: { ...cfg, ...patch } }, label);
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-2 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;   // แบบเดียวกับปุ่มสลับด้านบนในไฟล์นี้
  const landMax = Math.round((g.shape === "u" ? g.len - 0.6 : Math.min(g.len, g.wid) - 0.6) * 100) / 100;
  return (
    <div className="mt-1 space-y-1.5">
      <div>
        <div className="mb-1 text-xs font-medium text-slate-600">{t("หักไปทาง", "Turns to the")}</div>
        <div className="flex gap-1">
          <button type="button" className={seg(g.turn === "l")} onClick={() => g.turn !== "l" && set({ turn: "l" }, t("บันไดหักไปทางซ้าย", "Stairs turn left"))}>{t("← ซ้าย", "← Left")}</button>
          <button type="button" className={seg(g.turn === "r")} onClick={() => g.turn !== "r" && set({ turn: "r" }, t("บันไดหักไปทางขวา", "Stairs turn right"))}>{t("ขวา →", "Right →")}</button>
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-slate-600">{t("รูปแบบ", "Shape")}</div>
        <div className="flex gap-1">
          <button type="button" className={seg(g.shape === "u")} onClick={() => g.shape !== "u" && set({ shape: "u", land: undefined, n1: undefined, n2: undefined }, t("บันไดตัว U", "U-shaped stairs"))}>{t("ตัว U (กลับ 180°)", "U (180° turn)")}</button>
          <button type="button" className={seg(g.shape === "l")} onClick={() => g.shape !== "l" && set({ shape: "l", land: undefined, n1: undefined, n2: undefined }, t("บันไดตัว L", "L-shaped stairs"))}>{t("ตัว L (เลี้ยว 90°)", "L (90° turn)")}</button>
        </div>
      </div>
      <LenField label={g.shape === "u" ? t("ชานพัก (ยาวตามแนวบันได)", "Landing (along the stairs)") : t("ชานพัก / ความกว้างทางเดิน", "Landing / flight width")} value={Math.round(g.land * 100) / 100} stepM={0.05}
        min={STAIR_LAND.min} max={Math.max(STAIR_LAND.min, Math.min(STAIR_LAND.max, landMax))} onCommit={(v) => set({ land: v }, t("ปรับชานพัก", "Resize landing"))} />
      <div className="grid grid-cols-2 gap-1.5">
        <NumField stacked label={t("ขั้นช่วงล่าง", "Lower steps")} value={g.n1} min={STAIR_STEPS.min} max={STAIR_STEPS.max} onCommit={(v) => set({ n1: v, n2: g.n2 }, t("ปรับจำนวนขั้น", "Change step count"))} />
        <NumField stacked label={t("ขั้นช่วงบน", "Upper steps")} value={g.n2} min={STAIR_STEPS.min} max={STAIR_STEPS.max} onCommit={(v) => set({ n1: g.n1, n2: v }, t("ปรับจำนวนขั้น", "Change step count"))} />
      </div>
      {(cfg.turn || cfg.shape || cfg.land != null || cfg.n1 != null || cfg.n2 != null) && <button type="button" className={`${btn} h-7 w-full text-xs`} onClick={() => { const keep: StairCfg = { body: cfg.body, rail: cfg.rail, axis: cfg.axis, rev: cfg.rev }; api.updatePart(part.id, { stair: Object.values(keep).some(Boolean) ? keep : null }, t("บันไดกลับเป็นค่าเริ่มต้น", "Stairs back to default")); }}><Icon name="refresh" />{t("กลับค่าเริ่มต้น (ตัว U แบ่งครึ่ง)", "Reset to default (U, even split)")}</button>}
      <p className="text-[11px] text-slate-400">{t("ซ้าย/ขวา = มองจากคนเดินขึ้น · ช่องพื้นชั้นบนเปลี่ยนตามเอง · ย้อนได้ Ctrl+Z", "Left/right as seen walking up · the hole upstairs follows · undo with Ctrl+Z")}</p>
    </div>
  );
}

/** เริ่มขึ้นจากฝั่งไหน (2026-12-26 พลิกตึก) — บันไดทุกแบบ */
function StairStartField({ part, api }: { part: WhFloorPart; api: EditApi }) {
  const t = useT(), up = stairVertical(part), rev = !!part.stair?.rev;
  const names = up ? [t("ด้านหลัง (บนผัง)", "Back (top)"), t("ด้านหน้า (ล่างผัง)", "Front (bottom)")] : [t("ซ้าย", "Left"), t("ขวา", "Right")];
  const set = (v: boolean) => { if (v === rev) return; const { rev: _r, ...rest } = part.stair ?? {}; void _r; const s: StairCfg = v ? { ...rest, rev: true } : rest; api.updatePart(part.id, { stair: Object.keys(s).length ? s : null }, t("เปลี่ยนฝั่งขึ้นบันได", "Change stair start")); };
  return (
    <div className="mt-1">
      <Choice use="one" fill collapseAtMobile={false} label={partStyle(part) === "lift" ? t("ประตูลิฟต์อยู่ฝั่งตรงข้าม", "Lift door is opposite") : t("เริ่มขึ้นจาก", "Starts from")} value={rev ? "b" : "a"} onChange={(k) => set(k === "b")} options={[{ key: "a", label: names[0] }, { key: "b", label: names[1] }]} />
    </div>
  );
}

/** ตัวบันได + ราวจับ (2026-12-11 ข้อเสนอ 1-4): ทึบ / โปร่ง / ห้องใต้บันได · ราวเหล็ก / กระจก / ไม่มี
 *  ไม่ตั้ง = ทึบ + ราวเหล็ก (บันไดเดิมหน้าตาเหมือนเดิม) · ชานพักเป็นแผ่นบนเสาเสมอ (ใต้ชานพักวางของเตี้ยได้) · ย้อนได้ Ctrl+Z */
function StairStyleFields({ part, api }: { part: WhFloorPart; api: EditApi }) {
  const t = useT();
  const cfg: StairCfg = part.stair ?? {}, body = stairBody(part), rail = stairRail(part);
  const set = (patch: StairCfg, label: string) => api.updatePart(part.id, { stair: { ...cfg, ...patch } }, label);
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-1.5 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const bodies: { k: StairBody; th: string; en: string }[] = [{ k: "solid", th: "ทึบ", en: "Solid" }, { k: "open", th: "โปร่ง", en: "Open" }, { k: "room", th: "มีห้องใต้บันได", en: "Room under" }];
  const rails: { k: StairRail; th: string; en: string }[] = [{ k: "steel", th: "เหล็ก", en: "Steel" }, { k: "glass", th: "กระจก", en: "Glass" }, { k: "none", th: "ไม่มี", en: "None" }];
  const clear = underLandingClear(part), room = stairRoomRect(part);
  return (
    <div className="mt-1 space-y-1.5">
      <div>
        <div className="mb-1 text-xs font-medium text-slate-600">{t("ตัวบันได", "Stair body")}</div>
        <div className="flex gap-1">{bodies.map((b) => <button key={b.k} type="button" className={seg(body === b.k)} onClick={() => body !== b.k && set({ body: b.k === "solid" ? undefined : b.k }, t(`บันได${b.th}`, `${b.en} stairs`))}>{t(b.th, b.en)}</button>)}</div>
        <p className="mt-0.5 text-[11px] text-slate-400">{body === "solid" ? t("ใต้บันไดทึบถึงพื้น วางของไม่ได้", "Filled to the floor — nothing fits under")
          : body === "open" ? t("ลูกขั้นลอย + แม่บันได · ใต้บันไดวางของที่เตี้ยกว่าท้องบันไดได้", "Floating treads — low items fit underneath")
          : t("ผนังรอบใต้บันได + ประตู (เลือกด้าน/เลื่อนได้ข้างล่าง) · ข้างในวางของเตี้ยได้", "Walled in with a door (pick side / slide below) — low items fit inside")}</p>
        {room && <StairRoomFields part={part} api={api} />}
        {room && <button type="button" className={`${btn} mt-1 h-7 w-full text-xs`} onClick={() => api.addZone("other", { ...room, label: t("ห้องใต้บันได", "Under-stair room") })}><Icon name="plus" />{t("สร้างโซนห้องเก็บของใต้บันได", "Add an under-stair storage zone")}</button>}
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-slate-600">{t("ราวจับ", "Handrail")}</div>
        <div className="flex gap-1">{rails.map((r) => <button key={r.k} type="button" className={seg(rail === r.k)} onClick={() => rail !== r.k && set({ rail: r.k === "steel" ? undefined : r.k }, t(`ราวบันได${r.th}`, `${r.en} handrail`))}>{t(r.th, r.en)}</button>)}</div>
      </div>
      {clear != null && <p className="text-[11px] text-slate-500">{t(`ใต้ชานพักโล่ง สูงได้ไม่เกิน ${Math.round(clear * 100)} ซม. (ของที่สูงกว่าจะชน)`, `Clear under the landing: up to ${Math.round(clear * 100)} cm (taller items collide)`)}</p>}
      <p className="text-[11px] text-slate-400">{t(`ชั้นบนเจาะพื้นเฉพาะช่วงที่บันไดสูงเกิน ${Math.round(((part.rise ?? STOREY_H) - HEADROOM) * 100)} ซม. (เว้นที่เหนือหัว ${Math.round(HEADROOM * 100)} ซม.) ที่เหลือวางของได้`, `Upstairs, the floor is cut only where the stairs rise above ${Math.round(((part.rise ?? STOREY_H) - HEADROOM) * 100)} cm (${Math.round(HEADROOM * 100)} cm headroom); the rest stays usable`)}</p>
    </div>
  );
}

/** ห้องใต้บันได (2026-12-11 ข้อ 5-7): ผนัง ทึบ/กระจก/ครึ่งกระจก · ด้านประตู · เลื่อนประตู · แบบประตู — ลากประตูในภาพ 3D ได้ด้วย · ย้อนได้ Ctrl+Z */
function StairRoomFields({ part, api }: { part: WhFloorPart; api: EditApi }) {
  const t = useT();
  const cfg: StairCfg = part.stair ?? {}, g = stairRoomDoor(part);
  const set = (patch: StairCfg, label: string) => api.updatePart(part.id, { stair: { ...cfg, ...patch } }, label);
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-1.5 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const wall = cfg.roomWall ?? "solid", type = cfg.doorType ?? "hinged";
  const [pos, setPos] = useState<number | null>(null);
  const shown = Math.round((pos ?? cfg.doorPos ?? 0.5) * 100);
  const commitPos = () => { if (pos != null && pos !== (cfg.doorPos ?? 0.5)) set({ doorPos: pos }, t("เลื่อนประตูห้องใต้บันได", "Move under-stair door")); setPos(null); };
  const walls: { k: "solid" | "glass" | "half"; th: string; en: string }[] = [{ k: "solid", th: "ทึบ", en: "Solid" }, { k: "glass", th: "กระจก", en: "Glass" }, { k: "half", th: "ครึ่งกระจก", en: "Half glass" }];
  const sideLb: Record<RoomDoorSide, [string, string]> = { end: ["ด้านปลายสูง", "Tall end"], l: ["ข้างซ้าย", "Left side"], r: ["ข้างขวา", "Right side"] };
  const types: { k: "hinged" | "slide" | "open"; th: string; en: string }[] = [{ k: "hinged", th: "บานเปิด", en: "Hinged" }, { k: "slide", th: "บานเลื่อน", en: "Sliding" }, { k: "open", th: "ช่องโล่ง", en: "Open" }];
  return (
    <div className="mt-1.5 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="text-xs font-medium text-slate-600">{t("ผนังห้อง", "Room walls")}</div>
      <div className="flex gap-1">{walls.map((w) => <button key={w.k} type="button" className={seg(wall === w.k)} onClick={() => wall !== w.k && set({ roomWall: w.k === "solid" ? undefined : w.k }, t(`ผนังห้องใต้บันได${w.th}`, `${w.en} under-stair walls`))}>{t(w.th, w.en)}</button>)}</div>
      {g ? <>
        <div className="text-xs font-medium text-slate-600">{t("ด้านประตู", "Door side")}</div>
        <div className="flex gap-1">{g.sides.map((s) => <button key={s} type="button" className={seg(g.side === s)} onClick={() => g.side !== s && set({ doorSide: s, doorPos: 0.5 }, t("ย้ายประตูห้องใต้บันได", "Move under-stair door"))}>{t(...sideLb[s])}</button>)}</div>
        <label className="block text-xs text-slate-600">{t("เลื่อนประตู", "Door position")} <span className="tabular-nums text-slate-500">{shown}%</span>
          <input type="range" min={0} max={100} step={1} value={shown} className="mt-0.5 w-full"
            onChange={(e) => setPos(Number(e.target.value) / 100)} onPointerUp={commitPos} onKeyUp={commitPos} onBlur={commitPos} />
        </label>
        <div className="text-xs font-medium text-slate-600">{t("แบบประตู", "Door type")}</div>
        <div className="flex gap-1">{types.map((d) => <button key={d.k} type="button" className={seg(type === d.k)} onClick={() => type !== d.k && set({ doorType: d.k === "hinged" ? undefined : d.k }, t(`ประตูห้องใต้บันได${d.th}`, `${d.en} under-stair door`))}>{t(d.th, d.en)}</button>)}</div>
        <p className="text-[11px] text-slate-400">{t("ลากประตูในภาพ 3D เลื่อนไปตามผนังหรือย้ายด้านได้ · เลื่อนได้เฉพาะช่วงที่สูงพอคนเดินเข้า", "Drag the door in 3D along the wall or to another side · only where it's tall enough to walk in")}</p>
      </> : <p className="text-[11px] text-amber-600">{t("บันไดเตี้ย/แคบเกินจะทำประตูได้ — ขยายบันไดหรือเปลี่ยนเป็นแบบโปร่ง", "Too low or narrow for a door — enlarge the stairs or use open stairs")}</p>}
    </div>
  );
}

/** แก้โครงอาคารชิ้นที่เลือก: ชื่อ · ขนาด · หมุน/สำเนา/ลบ */
/** เสาต่อหลายชั้น (2026-12-11 ข้อเสนอ 4-5): ชั้นนี้ชั้นเดียว / ทุกชั้น / ช่วงชั้น — เสาต้นเดียว แก้ที่ชั้นไหนก็เปลี่ยนทุกชั้น */
function ColumnSpanFields({ part, api, floors }: { part: WhFloorPart; api: EditApi; floors: WhFloor[] }) {
  const t = useT();
  if (floors.length < 2) return null;
  const mode = !part.span ? "one" : part.span === "all" ? "all" : "range";
  const ids = spanFloorIds({ floors }, part), name = (id: string) => floors.find((f) => f.id === id)?.name ?? "?";
  const oi = floors.findIndex((f) => f.id === part.floor_id);
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-1.5 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const range = part.span && part.span !== "all" ? part.span : null;
  const setRange = (from: string, to: string) => api.updatePart(part.id, { span: { from, to } }, t("ปรับช่วงชั้นของเสา", "Change column floors"));
  return (
    <div className="mt-1.5 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="text-xs font-medium text-slate-600">{t("ต่อชั้น", "Floors")}</div>
      <div className="flex gap-1">
        <button type="button" className={seg(mode === "one")} onClick={() => mode !== "one" && api.updatePart(part.id, { span: null }, t("เสาชั้นเดียว", "Single-floor column"))}>{t("ชั้นนี้ชั้นเดียว", "This floor")}</button>
        <button type="button" className={seg(mode === "all")} onClick={() => mode !== "all" && api.updatePart(part.id, { span: "all" }, t("เสาต่อทุกชั้น", "Column on all floors"))}>{t("ทุกชั้น", "All floors")}</button>
        <button type="button" className={seg(mode === "range")} onClick={() => mode !== "range" && setRange(floors[Math.max(0, oi)].id, floors[Math.min(floors.length - 1, Math.max(0, oi) + 1)].id)}>{t("เลือกช่วง", "Range")}</button>
      </div>
      {range && (
        <div className="flex items-center gap-1 text-xs text-slate-600">
          <select className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-1.5" value={range.from} onChange={(e) => setRange(e.target.value, range.to)} aria-label={t("จากชั้น", "From floor")}>
            {floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <span>–</span>
          <select className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-1.5" value={range.to} onChange={(e) => setRange(range.from, e.target.value)} aria-label={t("ถึงชั้น", "To floor")}>
            {floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
      )}
      <p className="text-[11px] text-slate-400">
        {t(`โผล่ที่ชั้น ${ids.map(name).join(", ")}`, `Shows on ${ids.map(name).join(", ")}`)}
        {ids.length > 1 ? t(" · เสาต้นเดียว ย้าย/ปรับขนาด/ลบที่ชั้นไหนก็เปลี่ยนทุกชั้น", " · one column: move/resize/delete on any floor changes all") : ""}
      </p>
    </div>
  );
}

/** โซนสี = โซนขายดี / โซนของช้า (ตัวแนะนำการเก็บ 2026-12-16 ข้อ 3.2) — ใช้ในคำแนะนำ "ควรย้าย" */
function PaintZoneSpeedRole({ zone, onChange }: { zone: WhFloorZone; onChange: (v: "fast" | "slow" | null) => void }) {
  const t = useT();
  const cur = zone.speed_role ?? null;
  const opts: [("fast" | "slow" | null), string][] = [[null, t("ไม่กำหนด", "None")], ["fast", t("โซนขายดี", "Fast zone")], ["slow", t("โซนของช้า", "Slow zone")]];
  return (
    <div className="py-1 text-sm">
      <span className="text-slate-500">{t("บทบาทตามความเร็วขาย", "Sales-speed role")}</span>
      <div className="mt-0.5 flex gap-1">
        {opts.map(([v, label]) => (
          <button key={String(v)} type="button" onClick={() => v !== cur && onChange(v)} aria-pressed={v === cur}
            className={`h-8 flex-1 rounded-lg border px-1.5 text-xs ${v === cur ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>
      <p className="mt-0.5 text-[11px] text-slate-400">{t("ใช้ในแผง \"ความเร็วขาย\" — ของขายดีควรอยู่โซนขายดี ของไม่ขยับควรอยู่โซนของช้า", "Used by the \"Sales speed\" panel — fast items belong in fast zones, idle items in slow zones")}</p>
    </div>
  );
}

/** โซนสี = โซนของแผนก (2026-12-19) — หน้าแผนก (เช่น โกดัง QC) เปิดการ์ด 3D แล้วโชว์แค่กรอบโซนนี้ (components/dept-zone-3d) */
function PaintZoneDepartment({ zone, departments, onChange }: { zone: WhFloorZone; departments: WhDepartment[]; onChange: (v: string | null) => void }) {
  const t = useT();
  if (!departments.length) return null;
  const cur = zone.department_id ?? "";
  return (
    <label className="block py-1 text-sm">
      <span className="text-slate-500">{t("เป็นโซนของแผนก", "Department zone")}</span>
      <select className={`${input} mt-0.5`} value={cur} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{t("ไม่ใช่โซนแผนก", "Not a department zone")}</option>
        {departments.map((d) => <option key={d.id} value={d.id}>{t(d.name, d.name_en || d.name)}</option>)}
      </select>
      <span className="mt-0.5 block text-[11px] text-slate-400">{t("หน้าแผนกนั้นจะโชว์ผัง 3D เฉพาะในกรอบโซนนี้ (ถ้าโซนมีหลายชิ้น = รวมทุกชิ้น)", "That department's page shows the 3D plan cropped to this zone (all pieces of the zone)")}</span>
    </label>
  );
}

/** ทิศเปิดประตู (2026-12-28) — ช่องรูปมองจากด้านบน · ประตูม้วน/เลื่อนไม่มีบานเหวี่ยง = บอกว่าเว้นแค่ทางเดิน */
function DoorSwingField({ part, api, area, both }: { /** ยังไม่เลือกทิศ = กันทั้ง 2 ฝั่ง (ผนังภายใน/ผนังกระจกที่วาดเอง) */ both: boolean; part: WhFloorPart; api: EditApi; area: { w: number; d: number } }) {
  const t = useT();
  if (isSlidingDoor(part)) return <p className="mt-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{t("ประตูแบบนี้ไม่มีบานเหวี่ยง — เว้นแค่ทางเดิน 60 ซม. หน้าประตู", "This door has no swinging leaf — only a 60 cm walkway is kept clear")}</p>;
  const horiz = part.width >= part.depth, edge = doorEdge(part, area.w, area.d), dbl = partStyle(part) === "double", cur = part.swing ?? null, o = horiz ? "h" : "v";
  const list: DoorSwing[] = dbl ? ["in1", "out1"] : ["in1", "in2", "out1", "out2"];
  const name = (s: DoorSwing) => {
    const pos = doorDir(part, s, area.w, area.d) > 0;
    const side = edge ? (s.startsWith("in") ? t("เข้าใน", "Inward") : t("ออกนอก", "Outward")) : horiz ? (pos ? t("ฝั่งล่าง", "Lower side") : t("ฝั่งบน", "Upper side")) : pos ? t("ฝั่งขวา", "Right side") : t("ฝั่งซ้าย", "Left side");
    if (dbl) return side;
    const first = s.endsWith("1");
    return `${side} · ${horiz ? (first ? t("พับซ้าย", "hinge left") : t("พับขวา", "hinge right")) : first ? t("พับบน", "hinge top") : t("พับล่าง", "hinge bottom")}`;
  };
  const on = (s: DoorSwing) => (dbl ? !!cur && cur.slice(0, -1) === s.slice(0, -1) : cur === s);
  return (
    <div className="mt-1">
      <div className="mb-1 text-xs font-medium text-slate-600">{t("ทิศเปิดประตู (มองจากด้านบน)", "Door opens (seen from above)")}</div>
      <div className={TILE_GRID}>
        <GlyphTile glyph={!both ? `swing:${o}${edge === "s" || edge === "e" ? "-" : "+"}1${dbl ? "d" : ""}` : `swing:${o}*`} label={!both ? t("แบบเดิม", "Default") : t("กันที่ทั้งสองฝั่ง", "Both sides")} on={!cur}
          title={!both ? t("เปิดเข้าในตึก", "Opens into the building") : t("เว้นที่ว่างทั้งสองฝั่ง (ยังไม่เลือกทิศ)", "Keeps both sides clear (no direction chosen)")} onClick={() => cur && api.updatePart(part.id, { swing: null }, t("เปลี่ยนทิศเปิดประตู", "Change door direction"))} />
        {list.map((s) => (
          <GlyphTile key={s} glyph={`swing:${o}${doorDir(part, s, area.w, area.d) > 0 ? "+" : "-"}${s.slice(-1)}${dbl ? "d" : ""}`} label={name(s)} on={on(s)} title={name(s)}
            onClick={() => !on(s) && api.updatePart(part.id, { swing: s }, t("เปลี่ยนทิศเปิดประตู", "Change door direction"))} />
        ))}
      </div>
    </div>
  );
}
function PartCard({ area, doorBoth, part, api, head, snap, fullWalls, onFullWalls, windowCount = 0, upFloor, floors = [] }: { area: { w: number; d: number }; doorBoth: boolean; part: WhFloorPart; api: EditApi; head: (t: string) => ReactNode; snap: number; fullWalls?: boolean; onFullWalls?: (on: boolean) => void; windowCount?: number; upFloor?: { id: string; name: string } | null; floors?: WhFloor[] }) {
  const ov = openingVert(part);
  const opening = isOpening(part.kind);
  const horiz = part.width >= part.depth;
  const canRotate = part.kind === "wall" || part.kind === "stairs";
  return (
    <div className={card}>
      {head(`แก้${PART_KIND_LABEL[part.kind]}`)}
      <TextField label="ชื่อ/ป้าย (ไม่ใส่ก็ได้)" value={part.label || ""} maxLength={40} onCommit={(v) => api.updatePart(part.id, { label: v })} />
      {hasStyles(part.kind) && (() => {
        const kind = part.kind, cur = partStyle(part);
        return (
          <div className="mt-1">
            <div className="mb-1 text-xs font-medium text-slate-600">แบบ{PART_KIND_LABEL[kind]}</div>
            <div className={TILE_GRID}>
              {PART_STYLES[kind].map((st) => (
                <GlyphTile key={st.key} glyph={`${kind}:${st.key}`} label={st.short} on={cur === st.key} title={st.label}
                  onClick={() => cur !== st.key && api.updatePart(part.id, kind === "window" ? { style: st.key, sill_h: st.sill, height: st.h } : kind === "door" ? { style: st.key, height: st.h } : { style: st.key }, `เปลี่ยนเป็น${st.label}`)} />
              ))}
            </div>
            {(kind === "window" || kind === "door") && <p className="mt-0.5 text-[11px] text-slate-400">เปลี่ยนแบบ = ความสูงเปลี่ยนเป็นค่าตั้งต้นของแบบนั้น (ความกว้างเท่าเดิม · ย้อนได้ Ctrl+Z)</p>}
          </div>
        );
      })()}
      {part.kind === "door" && <DoorSwingField part={part} api={api} area={area} both={doorBoth} />}
      {part.kind === "stairs" && <StairStartField part={part} api={api} />}
      {part.kind === "stairs" && partStyle(part) === "landing" && <StairTurnFields part={part} api={api} />}
      {part.kind === "stairs" && (partStyle(part) === "landing" || partStyle(part) === "straight") && <StairStyleFields part={part} api={api} />}
      {part.kind === "column" && <ColumnSpanFields part={part} api={api} floors={floors} />}
      <SizeHead />
      {opening || part.kind === "wall" ? (
        <LenField label={opening ? "กว้างช่อง" : "ยาว"} value={opening ? openingLen(part) : horiz ? part.width : part.depth} stepM={Math.min(snap, 0.1)} min={0.5} max={60}
          onCommit={(v) => api.updatePart(part.id, horiz ? { width: v } : { depth: v })} />
      ) : (
        <>
          <LenField label="กว้าง" value={part.width} stepM={0.1} min={0.2} max={60} onCommit={(v) => api.updatePart(part.id, { width: v })} />
          <LenField label="ลึก" value={part.depth} stepM={0.1} min={0.2} max={60} onCommit={(v) => api.updatePart(part.id, { depth: v })} />
        </>
      )}
      {part.kind === "window" && (
        <>
          <LenField label="ขอบล่างสูงจากพื้น" value={ov.sill} stepM={0.05} min={0} max={2.6} onCommit={(v) => api.updatePart(part.id, { sill_h: v, height: Math.min(ov.top - ov.sill, OPENING_MAX_TOP - v) }, "ปรับความสูงหน้าต่าง")} />
          <LenField label="ความสูงหน้าต่าง" value={Math.round((ov.top - ov.sill) * 100) / 100} stepM={0.05} min={0.2} max={OPENING_MAX_TOP - ov.sill} onCommit={(v) => api.updatePart(part.id, { sill_h: ov.sill, height: v }, "ปรับความสูงหน้าต่าง")} />
          <div className="mt-1 flex flex-wrap gap-1">
            {WINDOW_PRESETS.map((pr) => (
              <button key={pr.key} type="button" className={`${btn} h-7 px-2 text-xs ${Math.abs(ov.sill - pr.sill) < 0.01 && Math.abs(ov.top - ov.sill - pr.h) < 0.01 ? "border-blue-400 bg-blue-50 text-blue-700" : ""}`}
                onClick={() => api.updatePart(part.id, { sill_h: pr.sill, height: pr.h }, `หน้าต่างแบบ${pr.label}`)}>{pr.label}</button>
            ))}
          </div>
          {windowCount > 1 && <button type="button" className={`${btn} mt-1 w-full text-xs`} onClick={() => api.setAllWindowHeights(ov.sill, ov.top - ov.sill)}><Icon name="copy" />ใช้ความสูงนี้กับหน้าต่างทุกบานในชั้น ({windowCount} บาน)</button>}
        </>
      )}
      {part.kind === "door" && (
        <LenField label="ความสูงประตู" value={ov.top} stepM={0.05} min={1.5} max={OPENING_MAX_TOP} onCommit={(v) => api.updatePart(part.id, { height: v }, "ปรับความสูงประตู")} />
      )}
      {part.kind === "door" && !fullWalls && ov.top > 1.2 + 1e-6 && (
        <div className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          ตอนนี้ผนังเตี้ย (1.2 ม.) บานประตูส่วนที่สูงกว่า 1.2 ม. ถูกตัดไว้ในภาพ (หน้าต่างโชว์กระจกเต็มเสมอ)
          {onFullWalls && <button type="button" className="ml-1 underline" onClick={() => onFullWalls(true)}>ดูผนังเต็ม</button>}
        </div>
      )}
      {part.kind === "gap" && <p className="mt-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">ช่องโล่ง = ผนังช่วงนี้ถูกยางลบเอาออก (ผนังรอบตึกลบทั้งเส้นไม่ได้) · ลบชิ้นนี้ = ผนังกลับมาเหมือนเดิม</p>}
      {opening && part.kind !== "gap" && <p className="text-[11px] text-slate-400">เครื่องมือ &quot;ปรับขนาด&quot; (S) มีจุดจับบน/ล่างที่{PART_KIND_LABEL[part.kind]}ให้ลากขึ้นลงได้ · ค่าเริ่ม {part.kind === "window" ? `ขอบล่าง ${OPENING_DEFAULT.window.sill} สูง ${OPENING_DEFAULT.window.h}` : `สูง ${OPENING_DEFAULT.door.h}`} ม.</p>}
      {part.kind === "stairs" && upFloor && (
        <div className="my-1 rounded-lg bg-blue-50 p-2 text-xs text-blue-800">
          บันไดนี้ขึ้นไป <b>ชั้น {upFloor.name}</b> — ชั้นบนมีช่องพื้นตรงนี้ให้เอง (ย้าย/ลบบันได ช่องชั้นบนตาม · ชั้นบนวางของทับช่องไม่ได้)
          <button type="button" className={`${btn} mt-1 w-full`} onClick={() => api.goFloor(upFloor.id)}><Icon name="arrow-up" />ไปดูชั้น {upFloor.name}</button>
        </div>
      )}
      {part.kind === "stairs" && !upFloor && <p className="my-1 text-[11px] text-slate-400">ชั้นนี้เป็นชั้นบนสุด — เพิ่มชั้นในตึกนี้ แล้วบันไดจะเชื่อมขึ้นไปเอง</p>}
      {part.kind === "stairs" && <button type="button" className={`${btn} my-1 w-full`} onClick={() => api.railAroundStairs(part.id)}><Icon name="minus" />กั้นราวรอบบันได (เว้นทางขึ้น)</button>}
      <p className="text-xs text-slate-500">{opening ? "ลากในภาพเพื่อเลื่อนไปตามผนัง (ไปผนังด้านอื่นก็ได้) · ลูกศรเลื่อนทีละนิด" : "ลากในภาพเพื่อย้าย · เครื่องมือ \"ปรับขนาด\" (S) เพื่อยืด/หด"}{part.kind === "wall" ? " · ย้าย/ลบผนัง = ประตู/หน้าต่างบนผนังไปด้วย" : ""}</p>
      <div className={`mt-2 grid gap-2 ${canRotate ? "grid-cols-3" : "grid-cols-2"}`}>
        {canRotate && <button type="button" className={btn} onClick={() => api.rotatePart(part.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>}
        <button type="button" className={btn} onClick={() => api.duplicatePart(part.id)} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
        <button type="button" className={btnDanger} onClick={() => api.deletePart(part.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
      </div>
    </div>
  );
}

const vTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

/** ประวัติผังชั้น: จดเอง (ตั้งชื่อ) · รายการเวอร์ชัน (อัตโนมัติก่อน/หลังแก้ + ที่จดเอง) · ดู/ย้อน · แก้ชื่อ · ลบ */
function VersionsCard({ versions, err, api, onRetry }: { versions: WhFloorVersion[] | null; err: string | null; api: EditApi; onRetry: () => void }) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const list = versions ?? [];
  const shown = all ? list : list.slice(0, 6);
  return (
    <div className={card}>
      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon name="history" />ประวัติผังชั้นนี้</div>
      <p className="mb-2 text-xs text-slate-500">ระบบจดให้เองก่อนเริ่มแก้และหลังออกจากโหมดจัดผัง · ย้อนแล้วย้อนกลับได้อีก</p>
      <div className="flex gap-2">
        <input className={input} placeholder="ตั้งชื่อ เช่น ก่อนย้ายโซนผ้า" value={name} maxLength={80} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { api.saveVersion(name.trim()); setName(""); } }} />
        <button type="button" className={`${btn} shrink-0`} onClick={() => { api.saveVersion(name.trim()); setName(""); }}><Icon name="bookmark" />จดไว้</button>
      </div>
      <div className="mt-2">
        {versions === null && !err && <div className="py-2 text-xs text-slate-500">กำลังโหลดประวัติ…</div>}
        {err && <div className="py-2 text-xs text-red-600">{err} <button type="button" className="underline" onClick={onRetry}>ลองใหม่</button></div>}
        {versions && !list.length && <div className="py-2 text-xs text-slate-500">ยังไม่มีเวอร์ชัน — แก้ผังแล้วระบบจะจดให้เอง หรือกด &quot;จดไว้&quot;</div>}
        {shown.map((v) => (
          <div key={v.id} className="flex items-center gap-1.5 border-b border-slate-100 py-1.5 last:border-0">
            <div className="min-w-0 flex-1">
              {editing === v.id ? (
                <TextField label="" value={v.label} maxLength={80} onCommit={(t) => { api.renameVersion(v, t); setEditing(null); }} />
              ) : (
                <>
                  <span className="block truncate text-sm text-slate-800">{v.label || (v.auto ? "อัตโนมัติ" : "ไม่มีชื่อ")}</span>
                  <span className="block text-[11px] text-slate-500">{vTime(v.created_at)} · {v.rack_count} ชั้นวาง{v.created_by_name ? ` · ${v.created_by_name.split("@")[0]}` : ""}</span>
                </>
              )}
            </div>
            <button type="button" className={`${btn} px-2 text-xs`} onClick={() => api.previewVersion(v)}>ดู / ย้อน</button>
            <button type="button" className={`${btn} w-8 px-0`} onClick={() => setEditing(editing === v.id ? null : v.id)} title="แก้ชื่อ" aria-label="แก้ชื่อเวอร์ชัน"><Icon name="pencil" /></button>
            <button type="button" className={`${btn} w-8 px-0 text-red-600`} onClick={() => api.deleteVersion(v)} title="ลบเวอร์ชัน" aria-label="ลบเวอร์ชัน"><Icon name="trash" /></button>
          </div>
        ))}
        {list.length > 6 && <button type="button" className="pt-1 text-xs text-blue-700 underline" onClick={() => setAll(!all)}>{all ? "ย่อ" : `ดูทั้งหมด ${list.length} เวอร์ชัน`}</button>}
      </div>
    </div>
  );
}

/** ดูเวอร์ชันก่อนย้อน (ข้อเสนอ 2): ภาพผังในเวอร์ชันนั้น + สรุปว่าอะไรจะได้คืน/หายไป/ย้าย */
function VersionPreviewCard({ tree, floor, v, api }: { tree: WhLayoutTree; floor: WhFloor; v: WhFloorVersion; api: EditApi }) {
  const diff = diffSnapshot(floorSnapshot(tree, floor.id), v.snapshot);
  const none = !diff.back.length && !diff.gone.length && !diff.changed.length;
  const names = (l: { label: string }[]) => l.slice(0, 12).map((x) => x.label).join(", ") + (l.length > 12 ? ` และอีก ${l.length - 12}` : "");
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-900"><Icon name="history" />ดูเวอร์ชัน: {v.label || (v.auto ? "อัตโนมัติ" : "ไม่มีชื่อ")}</div>
        <div className="text-xs text-amber-800">{vTime(v.created_at)} · {v.rack_count} ชั้นวาง</div>
        <p className="mt-1 text-xs text-amber-800">ภาพตอนนี้คือผังในเวอร์ชันนั้น · กรอบส้ม = จะเปลี่ยน/ได้คืน · แผ่นแดง = จะหายไป</p>
        <div className="mt-2 space-y-1 text-sm">
          {none && <div className="text-slate-700">ผังเหมือนตอนนี้ทุกอย่าง — ไม่ต้องย้อน</div>}
          {diff.back.length > 0 && <div><span className="font-medium text-emerald-700">ได้คืน {diff.back.length}:</span> <span className="text-slate-700">{names(diff.back)}</span></div>}
          {diff.changed.length > 0 && <div><span className="font-medium text-amber-700">ย้าย/เปลี่ยน {diff.changed.length}:</span> <span className="text-slate-700">{names(diff.changed)}</span></div>}
          {diff.gone.length > 0 && <div><span className="font-medium text-red-700">จะหายไป {diff.gone.length}:</span> <span className="text-slate-700">{names(diff.gone)}</span> <span className="text-xs text-slate-500">(ไปอยู่ถังขยะ คืนได้)</span></div>}
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${btn} flex-1`} onClick={() => api.previewVersion(null)}><Icon name="x" />ยกเลิก</button>
          <button type="button" disabled={none} onClick={() => api.applyVersion(v)}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-2.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"><Icon name="arrow-back-up" />ย้อนเป็นแบบนี้</button>
        </div>
        <p className="mt-2 text-[11px] text-amber-800">ก่อนย้อน ระบบจดผังตอนนี้ไว้ให้ก่อน · ย้อนแล้วกด Ctrl+Z ได้</p>
      </div>
    </div>
  );
}

// ══ รอบ 2.5 ═════════════════════════════════════════════════════════════════════

/** แก้วัตถุที่เลือก: ป้าย/รหัส · สี · ขนาด/สูง · ระดับ×ช่อง (ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน) · หมุน/สำเนา/ลบ */
/** ราคาประมาณของชิ้นนี้ (รอบ 5b) — เฉพาะคนมีสิทธิ์ shop_planner.view · ราคา 0 = ไม่แสดง */
function ItemPriceLine({ item }: { item: WhFloorItem }) {
  const t = useT();
  const { can, permsReady } = useAuth();
  if (!permsReady || !can("shop_planner.view") || item.kind === "model") return null;
  const p = itemPrice(item);
  if (!p) return null;
  return <div className="-mt-1 mb-1 text-xs text-slate-500">{t("ราคาประมาณ", "Est. price")} <span className="font-medium tabular-nums text-slate-700">{baht(p)}</span> <span className="text-slate-400">· {t("ราคากลางโดยประมาณ", "rough estimate")}</span></div>;
}
/** พนักงานประจำเครื่อง/โต๊ะนี้ */
function ItemPeople({ item, api }: { item: WhFloorItem; api: EditApi }) {
  const list = item.parked ? null : api.peopleAt(item.id);
  if (!list) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
      <span className="text-xs text-slate-500">{tr("พนักงานประจำ", "Assigned")}</span>
      {list.map((p) => <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-violet-50 py-0.5 pl-2.5 pr-1 text-violet-800">{p.label}<button type="button" className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-violet-200" aria-label={tr(`เอา${p.label}ออก`, `Remove ${p.label}`)} title={tr("เอาออก", "Remove")} onClick={() => api.removePerson(p.id)}><Icon value="i:x" /></button></span>)}
      <button type="button" className={btn} onClick={() => api.pickPerson(item.id)}><Icon value="i:users" />{tr("เลือกคน", "Pick person")}</button>
    </div>
  );
}
function ItemCard({ item, api, head, snap, stockZones = [], zones = [], binSizes = [] }: { item: WhFloorItem; api: EditApi; head: (t: string) => ReactNode; snap: number; stockZones?: WhStockZone[]; zones?: string[]; binSizes?: WhBoxSize[] }) {
  const def = ITEM_DEF[item.kind];
  const storage = isStorageItem(item);
  const bin = isBinKind(item.kind);   // กล่องอะไหล่/แผงแขวน: ขนาด สี จำนวน อยู่ใน BinFields แทน
  const hook = item.kind === "hook_rack";   // ราวตะขอ: ขนาด สี ชั้น ตะขอ อยู่ใน HookFields แทน
  const catSt = catStorable(item.ref) && !def.storage;   // ชั้น/ตู้จากคลัง: ติ๊ก "เก็บสินค้าได้" ได้ (2026-12-18)
  const st = Math.min(snap, 0.1);
  return (
    <div className={card}>
      {head(`แก้${itemDisplayName(item, tr)}`)}
      <ItemPriceLine item={item} />
      <TextField label={storage ? "รหัส (ใช้ในรหัสช่อง)" : "ชื่อ/ป้าย (ไม่ใส่ก็ได้)"} value={item.label || ""} maxLength={storage ? 16 : 40} onCommit={(v) => api.updateItem(item.id, { label: v })} />
      {catSeatable(item.ref) && (
        <div className="space-y-1.5">
          <SeatChoice label={tr("เก้าอี้หน้าเครื่อง", "Chair at the machine")} value={item.bin_cfg?.seat ?? null} onChange={(v) => api.updateItem(item.id, { bin_cfg: { seat: v } }, v === "none" ? tr("เอาเก้าอี้ออก", "Remove chair") : tr("ใส่เก้าอี้", "Add chair"))} />
          {api.seatBlocked(item) && <p className="text-xs text-amber-700">{tr("เก้าอี้ชนของอื่นหรือผนัง ขยับเครื่องหรือหมุนด้านก่อน", "The chair hits something or a wall. Move or rotate the machine.")}</p>}
        </div>
      )}
      <ItemPeople item={item} api={api} />
      {isMachine(item.ref) && !item.parked && <button type="button" className={`${btn} mt-1.5 w-full`} onClick={() => api.openSwap(item.id)}><Icon value="i:needle-thread" />{tr("เปลี่ยนชนิดเครื่อง", "Change machine type")}</button>}
      {!def.wall && !item.parked && <WheelField p={item} onChange={(w, l) => api.updateItem(item.id, { wheels: w }, l)} />}
      {hook ? <HookFields key={item.id} item={item} api={api} /> : bin ? <BinFields key={item.id} item={item} sizes={binSizes} api={api} /> : (
        <>
          <div className="pt-1 text-sm text-slate-500">สี</div>
          <Swatches value={item.color ?? null} onPick={(c) => api.updateItem(item.id, { color: c })} auto={{ label: "สีเริ่ม", color: (item.ref && WH_CAT_BY_KEY[item.ref]?.color) || def.color }} />
          <SizeHead />
          <LenField label="กว้าง" value={item.width} stepM={st} min={0.1} max={30} onCommit={(v) => api.updateItem(item.id, { width: v })} />
          <LenField label="ลึก" value={item.depth} stepM={st} min={0.1} max={30} onCommit={(v) => api.updateItem(item.id, { depth: v })} />
          <LenField label="สูง" value={item.height} stepM={0.05} min={0.05} max={6} onCommit={(v) => api.updateItem(item.id, { height: v })} />
        </>
      )}
      {(() => {
        // ชิ้นเดียวปรับได้ (ข้อเสนอ 2): จำนวนชั้น/ลิ้นชัก/ระดับ ของเฟอร์นิเจอร์ในคลัง
        const lv = def.ref && item.ref ? WH_CAT_BY_KEY[item.ref]?.lv : undefined;
        return lv ? <NumField label={tr("จำนวนชั้น / ลิ้นชัก", "Shelves / drawers")} value={Math.min(lv[1], Math.max(lv[0], item.levels || lv[2]))} min={lv[0]} max={lv[1]} onCommit={(v) => api.updateItem(item.id, { levels: v })} /> : null;
      })()}
      {def.ceil && <LenField label={tr("สูงจากพื้น (ติดเพดาน)", "Height from floor (ceiling)")} value={item.elev} stepM={0.05} min={1} max={3} onCommit={(v) => api.updateItem(item.id, { elev: v })} />}
      {catSt && (
        <div className={`mt-1 rounded-lg border p-2 ${storage ? "border-blue-200 bg-blue-50" : "border-slate-200"}`}>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <input type="checkbox" checked={storage} onChange={(e) => api.updateItem(item.id, { bin_cfg: e.target.checked ? { store: true } : null }, e.target.checked ? tr("เปิดเก็บสินค้า", "Turn storage on") : tr("ปิดเก็บสินค้า", "Turn storage off"))} />
            {tr("เก็บสินค้าได้ (นับสต๊อก)", "Holds stock (countable)")}
          </label>
          {storage && (
            <label className="mt-1 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={item.bin_cfg?.top === true} onChange={(e) => api.updateItem(item.id, { bin_cfg: { store: true, ...(e.target.checked ? { top: true } : {}) } })} />
              {tr("นับชั้นบนสุดด้วย (ด้านบน)", "Also count the top")}
            </label>
          )}
          <p className="mt-0.5 text-xs text-slate-500">{storage
            ? tr(`ชั้นของชิ้นนี้ = ระดับ · ${item.levels} ระดับ × ${item.bins} ช่อง = ${item.levels * item.bins} ช่อง`, `Each shelf = one level · ${item.levels} levels × ${item.bins} slots = ${item.levels * item.bins} slots`)
            : tr("ติ๊กแล้วชิ้นนี้มีรหัสและช่องเก็บ ใส่ของ พิมพ์ป้าย และนับสต๊อกได้เหมือนชั้นวาง", "Tick to give it a code and slots — store goods, print labels and count stock like a rack")}</p>
          {storage && <NumField label={tr("ช่องต่อชั้น", "Slots per shelf")} value={item.bins} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onCommit={(v) => api.updateItem(item.id, { bins: v }, tr("ตั้งช่องต่อชั้น", "Set slots per shelf"))} />}
        </div>
      )}
      {storage && !bin && !hook && !catSt && (
        <>
          <NumField label="ระดับ" value={item.levels} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onCommit={(v) => api.updateItem(item.id, { levels: v })} />
          <NumField label={item.kind === "mobile_shelf" ? "ช่องต่อระดับ (ต่อตู้)" : "ช่องต่อระดับ"} value={item.bins} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onCommit={(v) => api.updateItem(item.id, { bins: v })} />
          {item.kind === "glass_cabinet" && (
            <NumField label="ช่องบานกระจก (นับจากบน)" value={glassLevelsOf(item)} min={0} max={item.levels} onCommit={(v) => api.updateItem(item.id, { glass_levels: v }, "ตั้งช่องบานกระจก")} />
          )}
        </>
      )}
      {ITEM_PRESETS[item.kind] && (
        <div className="mt-1">
          <div className="text-xs text-slate-500">ขนาดสำเร็จรูป</div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            {ITEM_PRESETS[item.kind]!.map((pr) => {
              const on = Math.abs(item.height - pr.height) < 0.01 && item.levels === pr.levels && (pr.glass == null || glassLevelsOf(item) === pr.glass);
              return (
                <button key={pr.key} type="button" className={`${btn} h-7 px-2 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-700" : ""}`}
                  onClick={() => api.updateItem(item.id, { height: pr.height, levels: pr.levels, ...(pr.glass != null ? { glass_levels: pr.glass } : {}) }, `${def.label} ${pr.label}`)}>{pr.label}</button>
              );
            })}
          </div>
        </div>
      )}
      {item.kind === "mobile_shelf" && <p className="text-xs text-slate-500">ตู้บนราง {mobileUnits(item)} ตัว (ตามความลึก) · โหมดดูของ: แตะตู้เพื่อเลื่อนเปิดช่อง</p>}
      {storage && (
        <label className="mt-1 block text-sm text-slate-500">โซนสต็อกของของในตู้นี้
          <select className={`${input} mt-0.5`} value={item.warehouse_id ?? ""} onChange={(e) => api.updateItem(item.id, { warehouse_id: e.target.value || null }, "ตั้งโซนสต็อกของตู้")}>
            <option value="">— ยังไม่ตั้ง (ไม่เทียบ/ไม่โอนสต็อก) —</option>
            {stockZones.map((z) => <option key={z.id} value={z.id}>{z.code.replace(/^WH-/, "")} · {z.name}</option>)}
          </select>
        </label>
      )}
      {def.wall && <LenField label="สูงจากพื้น" value={item.elev} stepM={0.05} min={0} max={3} onCommit={(v) => api.updateItem(item.id, { elev: v })} />}
      {def.light && (
        <>
          <NumField label="กำลังไฟ" unit="วัตต์" value={item.watts ?? def.light.watts} step={1} min={1} max={2000} onCommit={(v) => api.updateItem(item.id, { watts: v }, "ตั้งวัตต์โคมไฟ")} />
          <div className="mt-1 text-sm text-slate-500">สีแสง <span className="text-xs">({lampKelvin(item)}K)</span></div>
          <div className="mt-0.5 grid grid-cols-3 gap-1.5">
            {KELVIN_PRESETS.map((p) => (
              <button key={p.k} type="button" aria-pressed={lampKelvin(item) === p.k} onClick={() => api.updateItem(item.id, { kelvin: p.k }, "ตั้งสีแสงโคมไฟ")}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-1 py-1.5 text-xs ${lampKelvin(item) === p.k ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: kelvinHex(p.k) }} />{p.label}
              </button>
            ))}
          </div>
          <NumField label="ปรับละเอียด" unit="K" value={lampKelvin(item)} step={100} min={2700} max={6500} onCommit={(v) => api.updateItem(item.id, { kelvin: v }, "ตั้งสีแสงโคมไฟ")} />
          <LenField label="ความสูงติดตั้ง" value={item.elev} stepM={0.1} min={1.5} max={15} onCommit={(v) => api.updateItem(item.id, { elev: v }, "ตั้งความสูงโคมไฟ")} />
          <label className="mt-1 block text-sm text-slate-500">สวิตช์ (เปิด-ปิดพร้อมกัน)
            <select className={`${input} mt-0.5`} value={item.light_zone ?? ""} onChange={(e) => api.updateItem(item.id, { light_zone: e.target.value === "__new" ? nextZoneName(zones) : e.target.value || null }, "ตั้งสวิตช์โคมไฟ")}>
              <option value="">— ไม่อยู่ในสวิตช์ไหน —</option>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
              <option value="__new">+ สวิตช์ใหม่</option>
            </select>
          </label>
          <p className="text-xs text-slate-500">ประมาณ {Math.round(lampLumen(item)).toLocaleString("th-TH")} ลูเมน · เปิดโหมดแสงในแผง "แสง" เพื่อดูแสงจริง/แผนที่ความสว่าง · ตั้งชื่อ/ลบสวิตช์ได้ที่แผงแสง</p>
        </>
      )}
      {!def.wall && !def.light && !def.ceil && !def.catalog && item.elev > 0 && <p className="text-xs text-slate-500">วางอยู่บนโต๊ะ (สูงจากพื้น {fmt(item.elev)} ม.)</p>}
      <p className="text-xs text-slate-500">{def.light || def.ceil ? tr("ลากในภาพเพื่อย้าย (ลอยอยู่ที่เพดาน ไม่กันพื้น) · Ctrl+D ทำสำเนาไว้เรียงเป็นแถว", "Drag to move (hangs from the ceiling, doesn't block the floor) · Ctrl+D to duplicate") : def.wall ? "ลากในภาพแล้วเลื่อนไปตามผนัง (ไปผนังอื่นก็ได้) · หันหน้าออกจากผนังเอง · ยกสูงตั้งแต่ 0.5 ม. วางของเตี้ย/ชั้นวางข้างใต้ได้" : "ลากในภาพเพื่อย้าย · เครื่องมือ \"ปรับขนาด\" (S) เพื่อยืด/หด · หมุน = หันหน้าทีละ 90°"}</p>
      <div className={`mt-2 grid gap-2 ${def.wall ? "grid-cols-2" : "grid-cols-3"}`}>
        {!def.wall && <button type="button" className={btn} onClick={() => api.rotateItem(item.id)} title="หมุน 90° (R)"><Icon name="refresh" />หมุน</button>}
        <button type="button" className={btn} onClick={() => api.duplicateItem(item.id)} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" />สำเนา</button>
        <button type="button" className={btnDanger} onClick={() => api.deleteItem(item.id)} title="ลบ (Delete)"><Icon name="trash" />ลบ</button>
      </div>
    </div>
  );
}

/** โหมดดูของ: วัตถุที่แตะ — ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน โชว์ช่องให้แตะดูรหัสช่อง */
function ItemView({ item, building, floor, sel, onSelectBin, onClear }: {
  item: WhFloorItem; building: WhBuilding; floor: WhFloor; sel: Sel; onSelectBin: (level: number, bin: number) => void; onClear: () => void;
}) {
  const def = ITEM_DEF[item.kind];
  const storage = isStorageItem(item);
  const units = item.kind === "mobile_shelf" ? Array.from({ length: mobileUnits(item) }, (_, i) => mobileUnitCode(item.label || "M", i)) : [item.label || itemStorage(item)?.prefix || "?"];
  // ช่องของชั้นเลื่อน: ช่องที่ (ตู้ × ช่องต่อระดับ) → แยกเป็นตู้ + ช่อง
  const pickBin = sel?.bin && sel.level ? { unit: Math.floor((sel.bin - 1) / item.bins), bin: ((sel.bin - 1) % item.bins) + 1, level: sel.level } : null;
  // ราวตะขอ: แต่ละชั้นมีตะขอไม่เท่ากัน (ตะขอ 2 ฝั่ง = เลขต่อกัน) → แถวยาวไม่เท่ากัน · ช่อง = ตะขอ
  const per = item.kind === "hook_rack" ? hookSlotsPerLevel(item) : null, cols = per ? Math.max(1, ...per) : item.bins;
  const slotTxt = per ? tr("ตะขอ", "Hook") : tr("ช่อง", "Slot");
  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold"><span className="h-3 w-3 rounded-sm" style={{ background: itemColor(item) }} />{def.label}{item.label ? ` ${item.label}` : ""}</div>
            <div className="text-xs text-slate-500">{fmt(item.width)}×{fmt(item.depth)} ม. · สูง {fmt(item.height)} ม.{storage ? ` · ${item.levels} ระดับ × ${item.bins} ช่อง${item.kind === "mobile_shelf" ? ` × ${units.length} ตู้` : ""}` : ""}</div>
          </div>
          <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button>
        </div>
        {item.kind === "mobile_shelf" && <p className="mt-1 text-xs text-slate-500">แตะตู้ในภาพเพื่อเลื่อนเปิดช่องตรงนั้น</p>}
        {storage && units.map((code, ui) => (
          <div key={code} className="mt-3">
            {units.length > 1 && <div className="mb-1 text-xs font-medium text-slate-600">ตู้ {code}</div>}
            <div className="space-y-1">
              {Array.from({ length: item.levels }, (_, i) => item.levels - i).map((lv) => (
                <div key={lv} className="flex items-center gap-1.5">
                  <span className="w-12 shrink-0 text-[11px] text-slate-500">ระดับ {lv}</span>
                  <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {Array.from({ length: per ? per[lv - 1] ?? 0 : item.bins }, (_, b) => b + 1).map((bn) => {
                      const on = pickBin?.unit === ui && pickBin.level === lv && pickBin.bin === bn;
                      return (
                        <button key={bn} type="button" onClick={() => onSelectBin(lv, ui * item.bins + bn)}
                          className={`h-8 rounded-md border text-[11px] ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>{per ? bn : `${slotTxt} ${bn}`}</button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        {storage && pickBin && (
          <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-sm">
            <div className="font-mono text-xs text-slate-600">{binCode(building, floor, { code: units[pickBin.unit] ?? units[0] }, pickBin.level, pickBin.bin)}</div>
            <div className="mt-1 text-slate-500">ช่องนี้ยังว่าง — การใส่/หยิบสินค้าเข้าช่อง จะมาในรอบถัดไป</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ══ กองกล่อง ════════════════════════════════════════════════════════════════════

/** ที่อยู่กล่องเป็นภาษาคน: ตึก/ชั้น · กอง K-01 ชั้นที่ 2 · หรือ ชั้นวาง R-01 ระดับ 2 ช่อง 1 */
export function boxWhere(bx: WhBox, tree: WhLayoutTree, withFloor = true): string {
  const fl = tree.floors.find((f) => f.id === bx.floor_id), bd = fl ? tree.buildings.find((b) => b.id === fl.building_id) : undefined;
  const head = withFloor && fl && bd ? tr(`${bd.name} ชั้น ${fl.name} · `, `${bd.name} floor ${fl.name} · `) : "";
  if (bx.stack_id) { const st = tree.items.find((x) => x.id === bx.stack_id); return head + tr(`กอง ${st?.label || "?"} · ชั้นที่ ${bx.layer}`, `Stack ${st?.label || "?"} · layer ${bx.layer}`); }
  const r = tree.racks.find((x) => x.id === bx.rack_id);
  return head + tr(`ชั้นวาง ${r?.code ?? "?"} ระดับ ${bx.level} ช่อง ${bx.bin}${bx.layer > 1 ? ` (ซ้อนชั้นที่ ${bx.layer})` : ""}`, `Rack ${r?.code ?? "?"} level ${bx.level} bin ${bx.bin}${bx.layer > 1 ? ` (stacked layer ${bx.layer})` : ""}`);
}
const labelsHref = (ids: string[]) => `/inventory/layout/box-labels?ids=${ids.join(",")}`;

function BoxRow({ b, onClick, on }: { b: WhBox; onClick: () => void; on?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm ${on ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
      <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/10" style={{ background: boxColor(b) }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate"><b className="font-medium">{b.code}</b> <span className="text-xs text-slate-500">· {boxSizeText(b)}</span></span>
        <span className="block truncate text-xs text-slate-500">{boxSummary(b)}</span>
      </span>
    </button>
  );
}

/** ปุ่ม "หยิบ" ท้ายแถวกล่อง (ข้อเสนอ 1) — กดแล้วกล่องติดเมาส์ไปวางบนกอง/ชั้นวาง/พื้น */
function HoldBoxBtn({ b, api }: { b: WhBox; api: EditApi }) {
  const on = api.held === `box:${b.id}`;
  return (
    <button type="button" onClick={() => api.hold({ kind: "box", box: b })} aria-pressed={on} title="หยิบไปวาง (คลิกกอง / ชั้นวาง / พื้น)"
      className={`${btn} h-8 shrink-0 px-2 text-xs ${on ? heldCls : ""}`}><Icon name="hand-click" />หยิบ</button>
  );
}

/** โหมดดูของ: รายละเอียดกล่อง (อ่านอย่างเดียว) */
function BoxInfo({ bx, tree, boxes, onClear }: { bx: WhBox; tree: WhLayoutTree; boxes: WhBox[]; onClear: () => void }) {
  void boxes;
  return (
    <div className={card}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-base font-semibold"><span className="h-3.5 w-3.5 rounded-sm border border-black/10" style={{ background: boxColor(bx) }} />{tr("กล่อง", "Box")} {bx.code}</div>
          <div className="text-xs text-slate-500">{boxWhere(bx, tree)} · {boxSizeText(bx)}</div>
        </div>
        <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label={tr("ปิด", "Close")}><Icon name="x" /></button>
      </div>
      <div className="mt-2 text-sm">
        {bx.contents.length ? bx.contents.map((l, i) => (
          <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
            <span className="min-w-0 truncate"><span className="font-mono text-xs text-slate-500">{l.code}</span> {l.name}</span>
            <span className="shrink-0 font-medium">×{fmt(l.qty)}{l.unit ? ` ${l.unit}` : ""}</span>
          </div>
        )) : <div className="text-slate-500">{tr("กล่องว่าง", "Empty box")}</div>}
        {bx.note && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{bx.note}</p>}
      </div>
      <BoxPhotos boxId={bx.id} />
      <a href={labelsHref([bx.id])} target="_blank" rel="noopener" className={`${btn} mt-2 w-full`}><Icon name="printer" />{tr("พิมพ์ป้ายกล่อง", "Print box label")}</a>
      <p className="mt-1 text-[11px] text-slate-400">{tr("จดไว้เฉย ๆ ยังไม่ตัด/เพิ่มสต็อกจริง", "Notes only — real stock is not changed")}</p>
    </div>
  );
}

/** โหมดดูของ: กองกล่อง — รายการกล่องบน→ล่าง */
function StackList({ stack, boxes, onSelect, onClear }: { stack: WhFloorItem; boxes: WhBox[]; onSelect: (id: string) => void; onClear: () => void }) {
  const list = boxesOfStack(boxes, stack.id);
  return (
    <div className={card}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-base font-semibold">กอง {stack.label || ""} · ซ้อน {list.length} ชั้น</div>
          <div className="text-xs text-slate-500">สูงรวม {fmt(stackHeight(list))} ม. · แตะกล่องเพื่อดูของข้างใน</div>
        </div>
        <button type="button" className={`${btn} w-8 px-0`} onClick={onClear} aria-label="ปิด"><Icon name="x" /></button>
      </div>
      <div className="mt-2 space-y-1">
        {list.slice().reverse().map((b) => <div key={b.id} className="flex items-center gap-1.5"><span className="w-10 shrink-0 text-[11px] text-slate-500">ชั้น {b.layer}</span><BoxRow b={b} onClick={() => onSelect(b.id)} /></div>)}
        {!list.length && <div className="text-sm text-slate-500">กองนี้ยังไม่มีกล่อง</div>}
      </div>
      {list.length > 0 && <a href={labelsHref(list.map((b) => b.id))} target="_blank" rel="noopener" className={`${btn} mt-2 w-full`}><Icon name="printer" />พิมพ์ป้ายทั้งกอง ({list.length})</a>}
    </div>
  );
}

/** เลือกขนาดกล่อง: สำเร็จ / ของเรา / ตั้งเอง */
/** ชื่อขนาดกล่อง (2 ภาษา) */
const sizeName = (sz: Pick<WhBoxSize, "name" | "name_en" | "system">) => (sz.system ? tr(`กล่อง ${sz.name}`, `Box ${sz.name}`) : tr(sz.name, sz.name_en || sz.name));
const CUSTOM_SIZE = "__custom";
function SizeSelect({ value, sizes, onPick, onCustom }: { value: string; sizes: WhBoxSize[]; onPick: (sz: WhBoxSize) => void; onCustom?: () => void }) {
  return (
    <select className={input} value={value} aria-label={tr("ขนาดกล่อง", "Box size")} onChange={(e) => { if (e.target.value === CUSTOM_SIZE) { onCustom?.(); return; } const sz = sizes.find((x) => x.id === e.target.value); if (sz) onPick(sz); }}>
      {sizes.map((sz) => <option key={sz.id} value={sz.id}>{sizeName(sz)} · {sz.w_cm}×{sz.d_cm}×{sz.h_cm} {tr("ซม.", "cm")}</option>)}
      {onCustom && <option value={CUSTOM_SIZE}>{tr("+ กำหนดเอง…", "+ Custom…")}</option>}
    </select>
  );
}
type SizePick = { w_cm: number; d_cm: number; h_cm: number; name: string };
/** เลือกขนาดกล่องที่จะเพิ่ม: ขนาดสำเร็จ/ที่บันทึกไว้ หรือ "+ กำหนดเอง…" (กว้าง×ลึก×สูง) + บันทึกเป็นขนาดใหม่ (ชื่อไทย/อังกฤษ) — ใช้ร่วมทั้งระบบคลัง 3D */
function BoxSizeChooser({ sizes, size, onSize, api, kind }: { sizes: WhBoxSize[]; size: SizePick; onSize: (s: SizePick) => void; api: EditApi; /** bin = ขนาดกล่องอะไหล่ (บันทึกแยกรายการ) */ kind?: "box" | "bin" }) {
  const match = sizes.find((sz) => sz.w_cm === size.w_cm && sz.d_cm === size.d_cm && sz.h_cm === size.h_cm);
  const [custom, setCustom] = useState(!match);
  const [saveAs, setSaveAs] = useState(false);
  const [nm, setNm] = useState(""), [nmEn, setNmEn] = useState("");
  const cmv = (v: number) => Math.min(BOX_CM[1], Math.max(BOX_CM[0], v));
  const showCustom = custom || !match;
  return (
    <div className="space-y-1">
      <SizeSelect value={showCustom ? CUSTOM_SIZE : match!.id} sizes={sizes} onCustom={() => setCustom(true)} onPick={(sz) => { setCustom(false); onSize({ w_cm: sz.w_cm, d_cm: sz.d_cm, h_cm: sz.h_cm, name: sz.name }); }} />
      {showCustom && (
        <div className="rounded-lg border border-dashed border-slate-300 p-1.5">
          <div className="grid grid-cols-3 gap-1">
            <NumField stacked label={tr("กว้าง", "Width")} unit={tr("ซม.", "cm")} value={size.w_cm} step={1} min={BOX_CM[0]} max={BOX_CM[1]} onCommit={(v) => onSize({ ...size, w_cm: cmv(v), name: "" })} />
            <NumField stacked label={tr("ลึก", "Depth")} unit={tr("ซม.", "cm")} value={size.d_cm} step={1} min={BOX_CM[0]} max={BOX_CM[1]} onCommit={(v) => onSize({ ...size, d_cm: cmv(v), name: "" })} />
            <NumField stacked label={tr("สูง", "Height")} unit={tr("ซม.", "cm")} value={size.h_cm} step={1} min={BOX_CM[0]} max={BOX_CM[1]} onCommit={(v) => onSize({ ...size, h_cm: cmv(v), name: "" })} />
          </div>
          {!match && (
            <label className="mt-1 flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={saveAs} onChange={(e) => setSaveAs(e.target.checked)} />{tr("บันทึกเป็นขนาดใหม่ (ใช้ได้ทุกชั้นวาง/กอง)", "Save as a new size (usable everywhere)")}</label>
          )}
          {!match && saveAs && (
            <div className="mt-1 grid grid-cols-2 gap-1">
              <input className={input} placeholder={tr("ชื่อ เช่น กล่องผ้าม้วน", "Thai name")} value={nm} maxLength={30} onChange={(e) => setNm(e.target.value)} aria-label={tr("ชื่อขนาด (ไทย)", "Size name (Thai)")} />
              <input className={input} placeholder={tr("ชื่ออังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)")} value={nmEn} maxLength={40} onChange={(e) => setNmEn(e.target.value)} aria-label={tr("ชื่อขนาด (อังกฤษ)", "Size name (English)")} />
              <button type="button" className={`${btn} col-span-2`} disabled={!nm.trim()} onClick={() => { api.saveBoxSize({ id: crypto.randomUUID(), name: nm.trim(), name_en: nmEn.trim() || null, w_cm: size.w_cm, d_cm: size.d_cm, h_cm: size.h_cm, kind: kind ?? "box" }); onSize({ ...size, name: nm.trim() }); setNm(""); setNmEn(""); setSaveAs(false); setCustom(false); }}>
                <Icon name="device-floppy" />{tr("บันทึกขนาดนี้", "Save this size")}
              </button>
            </div>
          )}
        </div>
      )}
      <BoxSizeManager sizes={sizes} api={api} />
    </div>
  );
}
const BIN_SHAPE_TXT: Record<BinShape, [string, string]> = { hopper: ["กล่องหน้าเปิด", "Open-front bin"], crate: ["ลังทึบ", "Solid crate"], basket: ["ตะกร้าโปร่ง", "Open basket"] };
const BIN_LABEL_TXT: Record<BinLabel, [string, string]> = { code: ["รหัสช่อง", "Slot code"], product: ["รหัสสินค้า", "Product code"], none: ["ไม่แสดง", "None"] };
/** กล่องอะไหล่ / แผงแขวนกล่อง (2026-12-11): รูปทรง · ขนาดกล่อง 1 ใบ (ระบบขนาดเดียวกับกล่องลัง · kind bin) · ซ้อนกี่ชั้น × กี่ใบ · สี · ป้ายหน้ากล่อง
 *  ทุกปุ่มผ่าน api.updateItem → ย้อนกลับได้ (Ctrl+Z) · บันทึกผังลงประวัติ (auditDiff) · ลดจำนวนที่มีของอยู่ = ระบบกันไว้ (shrinkBlock) */
function BinFields({ item, sizes, api }: { item: WhFloorItem; sizes: WhBoxSize[]; api: EditApi }) {
  const t = useT();
  if (!isBinKind(item.kind)) return null;
  const kind = item.kind, cfg = binCfgOf(item), cell = binCellCm(item), cur = item.color ?? "#2563EB";
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-1 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const withCfg = (patch: Partial<BinCfg>): BinCfg => ({ ...(item.bin_cfg ?? {}), ...patch });
  const grid = (levels: number, bins: number, cm: { w_cm: number; d_cm: number; h_cm: number }, size: string, label: string) =>
    api.updateItem(item.id, { levels, bins, ...binItemSize(kind, levels, bins, cm), bin_cfg: withCfg({ size }) }, label);
  const n = item.levels * item.bins;
  return (
    <div className="space-y-1">
      <div className="pt-1 text-sm text-slate-500">{t("รูปทรงกล่อง", "Bin shape")}</div>
      <div className="flex gap-1">
        {BIN_SHAPES.map((s) => <button key={s} type="button" aria-pressed={cfg.shape === s} className={seg(cfg.shape === s)} onClick={() => api.updateItem(item.id, { bin_cfg: withCfg({ shape: s }) }, t(`เปลี่ยนเป็น${BIN_SHAPE_TXT[s][0]}`, `Switch to ${BIN_SHAPE_TXT[s][1]}`))}>{t(...BIN_SHAPE_TXT[s])}</button>)}
      </div>
      <div className="pt-1 text-sm text-slate-500">{t("ขนาดกล่อง 1 ใบ (กว้าง × ลึก × สูง)", "One bin (W × D × H)")}</div>
      <BoxSizeChooser kind="bin" sizes={sizes} size={{ ...cell, name: cfg.size }} api={api}
        onSize={(s) => grid(item.levels, item.bins, s, s.name, t(`ขนาดกล่อง ${s.name || `${s.w_cm}×${s.d_cm}×${s.h_cm}`}`, `Bin size ${s.name || `${s.w_cm}×${s.d_cm}×${s.h_cm}`}`))} />
      <div className="grid grid-cols-2 gap-2">
        <NumField stacked label={kind === "parts_bin" ? t("ซ้อนกี่ชั้น", "Stack height") : t("กี่แถว (บน-ล่าง)", "Rows")} value={item.levels} min={1} max={LIMITS.levels[1]} onCommit={(v) => grid(v, item.bins, cell, cfg.size, t(`กล่อง ${v} ชั้น`, `${v} rows of bins`))} />
        <NumField stacked label={t("กี่ใบต่อชั้น", "Bins per row")} value={item.bins} min={1} max={LIMITS.bins[1]} onCommit={(v) => grid(item.levels, v, cell, cfg.size, t(`กล่อง ${v} ใบต่อชั้น`, `${v} bins per row`))} />
      </div>
      <p className="text-xs text-slate-500">{t(`รวม ${n} ใบ = ${n} ช่องเก็บ · ขนาดรวม ${item.width.toFixed(2)}×${item.depth.toFixed(2)}×${item.height.toFixed(2)} ม.`, `${n} bins = ${n} storage slots · overall ${item.width.toFixed(2)}×${item.depth.toFixed(2)}×${item.height.toFixed(2)} m`)}</p>
      <div className="pt-1 text-sm text-slate-500">{t("สีกล่อง", "Bin colour")}</div>
      <div className="flex flex-wrap gap-1">
        {BIN_COLORS.map((c) => (
          <button key={c.hex} type="button" aria-pressed={cur.toUpperCase() === c.hex} title={t(c.th, c.en)} onClick={() => api.updateItem(item.id, { color: c.hex }, t(`กล่องสี${c.th}`, `${c.en} bins`))}
            className={`flex h-7 items-center gap-1 rounded-lg border px-1.5 text-xs ${cur.toUpperCase() === c.hex ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            <span className="h-3.5 w-3.5 rounded-sm border border-black/10" style={{ background: c.hex }} />{t(c.th, c.en)}
          </button>
        ))}
      </div>
      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-800">{t("สีอื่น ๆ", "More colours")}</summary>
        <div className="mt-1"><ColorFamilyPicker set="general" value={{ color: cur, th: cur, en: cur }} allowClear={false} onChange={(v) => { if (v) api.updateItem(item.id, { color: v.color }, t("เปลี่ยนสีกล่อง", "Change bin colour")); }} /></div>
      </details>
      <div className="pt-1 text-sm text-slate-500">{t("ป้ายหน้ากล่อง", "Front label")}</div>
      <div className="flex gap-1">
        {BIN_LABELS.map((s) => <button key={s} type="button" aria-pressed={cfg.label === s} className={seg(cfg.label === s)} onClick={() => api.updateItem(item.id, { bin_cfg: withCfg({ label: s }) }, t("ตั้งป้ายหน้ากล่อง", "Set front label"))}>{t(...BIN_LABEL_TXT[s])}</button>)}
      </div>
      <p className="text-xs text-slate-500">{t("กล่อง 1 ใบ = 1 ช่องเก็บ (ใส่ของ · นับสต๊อก · เลือกช่อง ได้เหมือนช่องบนชั้นวาง) · ลากมุมในภาพ = กล่องทุกใบโตตาม · ป้ายมีตัวหนังสือเมื่อเลือกอยู่ หรือมีไม่เกิน 8 ใบ", "1 bin = 1 storage slot (put away · stock count · bin picker work like rack slots) · drag a corner = every bin resizes · label text shows when selected or ≤ 8 bins")}</p>
    </div>
  );
}
/** ราวตะขอหลายชั้น / ราวเข็มขัด (2026-12-16 · แบบ A: ปรับในแผงข้าง) — ขนาด · จำนวนชั้น · ระยะต่างชั้น · ยาวตะขอ · ตะขอแยกชั้น · 2 ฝั่ง · สี · ส่งเข้าคลังโมเดล 3D
 *  ทุกปุ่มผ่าน api.updateItem → ย้อนกลับได้ (Ctrl+Z) · บันทึกผังลงประวัติ (auditDiff) · ลดตะขอที่มีของแขวนอยู่ = ระบบกันไว้ (shrinkBlock) */
function HookFields({ item, api }: { item: WhFloorItem; api: EditApi }) {
  const t = useT();
  const { can, permsReady } = useAuth();
  const [files, setFiles] = useState<File[] | null>(null);
  if (item.kind !== "hook_rack") return null;
  const cfg = hookCfgOf(item), base = itemBaseSize(item), odd = item.rot % 2 === 1;
  const n = cfg.hooks.length, slots = hookSlotsPerLevel(item).reduce((a, b) => a + b, 0);
  const set = (p: Parameters<typeof hookPatch>[1], label: string) => api.updateItem(item.id, hookPatch(item, p), label);
  const front = (m: number) => (odd ? { depth: m } : { width: m }), deep = (m: number) => (odd ? { width: m } : { depth: m });
  const seg = (on: boolean) => `h-8 flex-1 rounded-lg border px-1 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const exportGlb = () => {
    const name = `${t("ราวเข็มขัด", "Belt rack")} ${item.label || ""}`.trim();
    const buf = hookRackGlb(item, base.w, base.d, itemColor(item));
    setFiles([new File([buf], `${name.replace(/[\\/:*?"<>|]+/g, " ")}.glb`, { type: "model/gltf-binary" })]);
  };
  return (
    <div className="space-y-1">
      <div className="pt-1 text-sm text-slate-500">{t("สีราว", "Rack colour")}</div>
      <Swatches value={item.color ?? null} onPick={(c) => api.updateItem(item.id, { color: c }, t("เปลี่ยนสีราว", "Change rack colour"))} auto={{ label: t("โครเมียม", "Chrome"), color: ITEM_DEF.hook_rack.color }} />
      <SizeHead title={t("ขนาด", "Size")} />
      <div className="flex items-center gap-1">
        <span className="mr-1 text-xs text-slate-500">{t("ขนาดสำเร็จ", "Presets")}</span>
        {[0.6, 0.75, 1].map((w) => (
          <button key={w} type="button" aria-pressed={Math.abs(base.w - w) < 0.005} className={seg(Math.abs(base.w - w) < 0.005)} onClick={() => api.updateItem(item.id, front(w), t(`ราวกว้าง ${w * 100} ซม.`, `Rack ${w * 100} cm wide`))}>{w * 100} {t("ซม.", "cm")}</button>
        ))}
      </div>
      <LenField label={t("กว้าง", "Width")} value={base.w} stepM={0.05} min={0.3} max={2} onCommit={(v) => api.updateItem(item.id, front(v), t("ปรับความกว้างราว", "Rack width"))} />
      <LenField label={t("ลึกฐาน", "Base depth")} value={base.d} stepM={0.05} min={0.25} max={1} onCommit={(v) => api.updateItem(item.id, deep(v), t("ปรับความลึกราว", "Rack depth"))} />
      <LenField label={t("สูงรวม (ถึงหัวเสา)", "Overall height")} value={item.height} stepM={0.05} min={0.6} max={2.5} onCommit={(v) => api.updateItem(item.id, { height: v }, t("ปรับความสูงราว", "Rack height"))} />
      <SizeHead title={t("ชั้นและตะขอ", "Tiers and hooks")} />
      <NumField label={t("จำนวนชั้น", "Tiers")} value={n} min={HOOK_LIMITS.tiers[0]} max={HOOK_LIMITS.tiers[1]} onCommit={(v) => set({ tiers: v }, t(`ราว ${v} ชั้น`, `${v} tiers`))} />
      <LenField label={t("ชั้นต่างกัน (สูง)", "Height between tiers")} value={cfg.step} stepM={0.05} min={HOOK_LIMITS.step[0]} max={HOOK_LIMITS.step[1]} onCommit={(v) => set({ step: v }, t("ปรับระยะต่างชั้น", "Tier spacing"))} />
      <LenField label={t("ยาวตะขอ", "Hook length")} value={cfg.len} stepM={0.01} min={HOOK_LIMITS.len[0]} max={HOOK_LIMITS.len[1]} onCommit={(v) => set({ len: v }, t("ปรับความยาวตะขอ", "Hook length"))} />
      <div className="pt-1 text-xs text-slate-500">{t("ตะขอแต่ละชั้น (ต่อฝั่ง)", "Hooks per tier (each side)")}</div>
      {Array.from({ length: n }, (_, i) => n - i).map((lv) => (
        <NumField key={lv} label={lv === n && n > 1 ? t(`ชั้น ${lv} (บน)`, `Tier ${lv} (top)`) : lv === 1 && n > 1 ? t(`ชั้น ${lv} (ล่าง)`, `Tier ${lv} (bottom)`) : t(`ชั้น ${lv}`, `Tier ${lv}`)} unit={t("ตัว", "pcs")}
          value={cfg.hooks[lv - 1]} min={HOOK_LIMITS.hooks[0]} max={HOOK_LIMITS.hooks[1]}
          onCommit={(v) => set({ hooks: cfg.hooks.map((h, i) => (i === lv - 1 ? v : h)) }, t(`ชั้น ${lv} ตะขอ ${v} ตัว`, `Tier ${lv}: ${v} hooks`))} />
      ))}
      <div className="flex gap-1 pt-1">
        <button type="button" aria-pressed={!cfg.two} className={seg(!cfg.two)} onClick={() => set({ two: false }, t("ตะขอฝั่งเดียว", "Hooks on one side"))}>{t("ตะขอด้านหน้า", "Front only")}</button>
        <button type="button" aria-pressed={cfg.two} className={seg(cfg.two)} onClick={() => set({ two: true }, t("ตะขอ 2 ฝั่ง", "Hooks on both sides"))}>{t("หน้า + หลัง", "Front + back")}</button>
      </div>
      <p className="text-xs text-slate-500">{t(`ตะขอรวม ${slots} ตัว = ${slots} ช่องเก็บ · ใส่เข็มขัด/สินค้าลงตะขอได้ในโหมดดูของ (แตะตะขอในภาพ) · ลดตะขอที่ยังมีของแขวนไม่ได้`, `${slots} hooks = ${slots} storage slots · hang products on a hook in view mode (tap a hook) · hooks that still hold goods can't be removed`)}</p>
      {permsReady && can("models3d.upload") && (
        <button type="button" className={`${btn} mt-1 w-full`} onClick={exportGlb} title={t("ไฟล์ที่ส่งไปจะปรับขนาดไม่ได้แล้ว — ราวในคลังนี้ยังปรับได้เหมือนเดิม", "The exported file can't be resized — this rack stays adjustable")}>
          <Icon name="box" />{t("ส่งเข้าคลังโมเดล 3D (.glb)", "Send to 3D model library (.glb)")}
        </button>
      )}
      {files && <HookUploadModal files={files} onClose={() => setFiles(null)} onSaved={() => setFiles(null)} />}
    </div>
  );
}
/** จัดการขนาดที่บันทึกไว้: แก้ชื่อ (ไทย/อังกฤษ) · แก้ขนาด · ลบ (ย้อนกลับได้ · กล่องที่วางไว้แล้วไม่เปลี่ยน เพราะกล่องจำขนาดของตัวเอง) */
function BoxSizeManager({ sizes, api }: { sizes: WhBoxSize[]; api: EditApi }) {
  const own = sizes.filter((sz) => !sz.system);
  const [edit, setEdit] = useState<WhBoxSize | null>(null);
  if (!own.length) return null;
  const n = (v: string) => Math.min(BOX_CM[1], Math.max(BOX_CM[0], Number(v) || BOX_CM[0]));
  return (
    <details className="text-xs text-slate-600">
      <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-800">{tr(`ขนาดที่บันทึกไว้ (${own.length}) — แก้/ลบ`, `Saved sizes (${own.length}) — edit/delete`)}</summary>
      <div className="mt-1 space-y-1">
        {own.map((sz) => edit?.id === sz.id ? (
          <div key={sz.id} className="space-y-1 rounded-lg border border-blue-200 bg-blue-50/40 p-1.5">
            <div className="grid grid-cols-2 gap-1">
              <input className={input} value={edit.name} maxLength={30} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={tr("ชื่อ (ไทย)", "Name (Thai)")} />
              <input className={input} value={edit.name_en ?? ""} maxLength={40} placeholder={tr("ชื่ออังกฤษ", "English name")} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} aria-label={tr("ชื่ออังกฤษ", "English name")} />
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(["w_cm", "d_cm", "h_cm"] as const).map((k, i) => (
                <label key={k} className="min-w-0"><span className="block text-[11px] text-slate-500">{[tr("กว้าง", "W"), tr("ลึก", "D"), tr("สูง", "H")][i]} ({tr("ซม.", "cm")})</span>
                  <input className={`${input} w-full min-w-0 text-center`} inputMode="decimal" defaultValue={edit[k]} onBlur={(e) => setEdit({ ...edit, [k]: n(e.target.value) })} /></label>
              ))}
            </div>
            <div className="flex gap-1">
              <button type="button" className={`${btn} flex-1`} disabled={!edit.name.trim()} onClick={() => { api.saveBoxSize({ ...edit, name: edit.name.trim(), name_en: (edit.name_en ?? "").trim() || null }); setEdit(null); }}><Icon name="check" />{tr("บันทึก", "Save")}</button>
              <button type="button" className={btn} onClick={() => setEdit(null)}>{tr("ยกเลิก", "Cancel")}</button>
            </div>
          </div>
        ) : (
          <div key={sz.id} className="flex items-center gap-1 rounded-md bg-slate-50 px-1.5 py-1">
            <span className="min-w-0 flex-1 truncate">{sizeName(sz)} · {sz.w_cm}×{sz.d_cm}×{sz.h_cm}</span>
            <button type="button" className="text-slate-500 hover:text-slate-800" onClick={() => setEdit({ ...sz })} aria-label={tr(`แก้ขนาด ${sz.name}`, `Edit size ${sz.name}`)}><Icon name="pencil" size={14} /></button>
            <button type="button" className="text-red-600" onClick={() => api.deleteBoxSize(sz)} aria-label={tr(`ลบขนาด ${sz.name}`, `Delete size ${sz.name}`)}><Icon name="trash" size={14} /></button>
          </div>
        ))}
      </div>
    </details>
  );
}
/** เตือนกล่องใหญ่เกินช่อง (ยังวางได้) */
function SlotWarn({ over, slot }: { over: ("w" | "d" | "h")[]; slot: { w: number; d: number; h: number } }) {
  if (!over.length) return null;
  const nm = { w: tr("กว้าง", "wider"), d: tr("ลึก", "deeper"), h: tr("สูง", "taller") };
  return <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800"><Icon name="alert-triangle" size={12} /> {tr(`กล่อง${over.map((k) => nm[k]).join("/")}เกินช่อง (ช่อง ${slot.w}×${slot.d}×${slot.h} ซม.) — ยังวางได้ แต่ภาพจะย่อให้พอดีช่อง`, `Box is ${over.map((k) => nm[k]).join("/")} than the slot (${slot.w}×${slot.d}×${slot.h} cm) — you can still place it, the 3D view shrinks it to fit`)}</p>;
}

/** จัดผัง: กองกล่อง — ซ้อนกล่องเพิ่มบนสุด (เลือกขนาด) + รายการกล่อง */
function StackCard({ stack, boxes, sizes, api }: { stack: WhFloorItem; boxes: WhBox[]; sizes: WhBoxSize[]; api: EditApi }) {
  const list = boxesOfStack(boxes, stack.id);
  const first = sizes[1] ?? sizes[0];
  const [size, setSize] = useState<SizePick>(() => ({ w_cm: first?.w_cm ?? 40, d_cm: first?.d_cm ?? 30, h_cm: first?.h_cm ?? 25, name: first?.name ?? "" }));
  const sameAll = list.length > 0 && list.every((b) => b.w_cm === size.w_cm && b.d_cm === size.d_cm && b.h_cm === size.h_cm);
  return (
    <div className={card}>
      <div className="text-sm font-semibold text-slate-800">กอง {stack.label} · ซ้อน {list.length} ชั้น <span className="text-xs font-normal text-slate-500">· สูง {fmt(stackHeight(list))} ม.</span></div>
      <p className="mb-2 text-xs text-slate-500">แตะกล่องเพื่อใส่ของ/แก้ขนาด · ลากกล่องในภาพไปกองอื่น/ชั้นวาง/ที่ว่างได้ · หยิบกล่องกลางกองออก กล่องบนยุบลงเอง</p>
      <BoxSizeChooser sizes={sizes} size={size} onSize={setSize} api={api} />
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button type="button" className={`${btn} flex-1`} onClick={() => api.addBox({ stack_id: stack.id }, { id: "", ...size })}><Icon name="plus" />{tr("ซ้อนกล่อง", "Stack a box")}</button>
        {list.length > 1 && !sameAll && <button type="button" className={`${btn} flex-1`} onClick={() => api.resizeBoxes(list, size)} title={tr("เปลี่ยนทุกใบในกองเป็นขนาดที่เลือก", "Resize every box in this stack")}><Icon name="arrows-maximize" />{tr(`ทั้งกองเป็นขนาดนี้ (${list.length})`, `Whole stack to this size (${list.length})`)}</button>}
      </div>
      <div className="mt-2 space-y-1">
        {list.slice().reverse().map((b) => <div key={b.id} className="flex items-center gap-1.5"><span className="w-10 shrink-0 text-[11px] text-slate-500">ชั้น {b.layer}</span><BoxRow b={b} onClick={() => api.findBox(b)} /><HoldBoxBtn b={b} api={api} /></div>)}
      </div>
      {list.length > 0 && (
        <button type="button" onClick={() => api.hold({ kind: "stack", stack })} aria-pressed={api.held === `stack:${stack.id}`} title="หยิบทั้งกองไปซ้อนบนกองอื่น หรือย้ายไปที่ว่าง"
          className={`${btn} mt-2 w-full ${api.held === `stack:${stack.id}` ? heldCls : ""}`}><Icon name="stack-2" />{api.held === `stack:${stack.id}` ? "คลิกกองที่จะซ้อน / ที่ว่าง…" : `ย้ายทั้งกอง (${list.length} ใบ)`}</button>
      )}
      {list.length > 0 && <a href={labelsHref(list.map((b) => b.id))} target="_blank" rel="noopener" className={`${btn} mt-2 w-full`}><Icon name="printer" />พิมพ์ป้ายทั้งกอง ({list.length})</a>}
    </div>
  );
}

/** จัดผัง: กล่องในชั้นวาง (ข้อเสนอ 5) — เลือกระดับ/ช่อง แล้วเพิ่มกล่อง */
function RackBoxesCard({ rack, boxes, sizes, api }: { rack: WhRack; boxes: WhBox[]; sizes: WhBoxSize[]; api: EditApi }) {
  const [level, setLevel] = useState(1), [bin, setBin] = useState(1);
  const first = sizes[0];
  const [size, setSize] = useState<SizePick>(() => ({ w_cm: first?.w_cm ?? 30, d_cm: first?.d_cm ?? 20, h_cm: first?.h_cm ?? 20, name: first?.name ?? "" }));
  const inRack = boxes.filter((b) => b.rack_id === rack.id).sort((a, b) => (a.level! - b.level!) || (a.bin! - b.bin!) || (a.layer - b.layer));
  const L = Math.min(level, rack.levels), B = Math.min(bin, rack.bins);
  const slot = binSlotCm(rack, L);
  const used = inRack.filter((b) => b.level === L && b.bin === B).reduce((s, b) => s + b.h_cm, 0);
  const over = boxOverSlot(size, slot, used);
  const inLevel = inRack.filter((b) => b.level === L);
  const differs = (l: WhBox[]) => l.some((b) => b.w_cm !== size.w_cm || b.d_cm !== size.d_cm || b.h_cm !== size.h_cm);
  return (
    <div className={card}>
      <div className="text-sm font-semibold text-slate-800">กล่องในชั้นวาง {rack.code} {inRack.length ? <span className="text-xs font-normal text-slate-500">· {inRack.length} ใบ</span> : null}</div>
      <div className="mt-1 grid grid-cols-2 gap-2">
        <select className={input} value={level} onChange={(e) => setLevel(Number(e.target.value))}>{Array.from({ length: rack.levels }, (_, i) => i + 1).map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
        <select className={input} value={bin} onChange={(e) => setBin(Number(e.target.value))}>{Array.from({ length: rack.bins }, (_, i) => i + 1).map((b) => <option key={b} value={b}>ช่อง {b}</option>)}</select>
      </div>
      <div className="mt-2"><BoxSizeChooser sizes={sizes} size={size} onSize={setSize} api={api} /></div>
      <SlotWarn over={over} slot={slot} />
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button type="button" className={`${btn} flex-1`} onClick={() => api.addBox({ rack_id: rack.id, level: L, bin: B }, { id: "", ...size })}><Icon name="plus" />{tr("เพิ่มกล่อง", "Add box")}</button>
        {inLevel.length > 1 && differs(inLevel) && <button type="button" className={`${btn} flex-1`} onClick={() => api.resizeBoxes(inLevel, size)}><Icon name="arrows-maximize" />{tr(`ทั้งระดับ ${L} เป็นขนาดนี้ (${inLevel.length})`, `Level ${L} to this size (${inLevel.length})`)}</button>}
        {inRack.length > 1 && inRack.length !== inLevel.length && differs(inRack) && <button type="button" className={`${btn} flex-1`} onClick={() => api.resizeBoxes(inRack, size)}><Icon name="arrows-maximize" />{tr(`ทั้งชั้นวางเป็นขนาดนี้ (${inRack.length})`, `Whole rack to this size (${inRack.length})`)}</button>}
      </div>
      {inRack.length > 0 && <div className="mt-2 space-y-1">{inRack.map((b) => <div key={b.id} className="flex items-center gap-1.5"><span className="w-14 shrink-0 text-[11px] text-slate-500">ร.{b.level} ช.{b.bin}</span><BoxRow b={b} onClick={() => api.findBox(b)} /><HoldBoxBtn b={b} api={api} /></div>)}</div>}
    </div>
  );
}

/** จัดผัง: แก้กล่อง — ของในกล่อง (เลือกสินค้าจากระบบ + จำนวน) · ขนาด · สี · หมายเหตุ · ย้าย · ป้าย · ลบ (บันทึกทันทีทุกครั้งที่แก้) */
function BoxCard({ bx, tree, boxes, sizes, api, head }: { bx: WhBox; tree: WhLayoutTree; boxes: WhBox[]; sizes: WhBoxSize[]; api: EditApi; head: (t: string) => ReactNode }) {
  void boxes;
  const [newSize, setNewSize] = useState(""), [newSizeEn, setNewSizeEn] = useState("");
  const [moveTo, setMoveTo] = useState("");
  const [mvLevel, setMvLevel] = useState(1), [mvBin, setMvBin] = useState(1);
  const lines = bx.contents ?? [];
  const setLines = (next: WhBoxLine[]) => api.saveBox(bx.id, { contents: next });
  const matchSize = sizes.find((sz) => sz.w_cm === bx.w_cm && sz.d_cm === bx.d_cm && sz.h_cm === bx.h_cm);
  const stacks = tree.items.filter((x) => x.floor_id === bx.floor_id && x.kind === "box_stack");
  const racks = tree.racks.filter((x) => x.floor_id === bx.floor_id);
  const boxRack = bx.rack_id ? racks.find((r) => r.id === bx.rack_id) : undefined;
  const mvRack = moveTo.startsWith("r:") ? racks.find((r) => r.id === moveTo.slice(2)) : undefined;
  const doMove = () => {
    if (moveTo.startsWith("s:")) api.moveBox(bx, { stack_id: moveTo.slice(2) });
    else if (mvRack) api.moveBox(bx, { rack_id: mvRack.id, level: Math.min(mvLevel, mvRack.levels), bin: Math.min(mvBin, mvRack.bins) });
  };
  const cm = (v: number) => Math.min(BOX_CM[1], Math.max(BOX_CM[0], v));
  return (
    <div className={card}>
      {head(`กล่อง ${bx.code}`)}
      <p className="-mt-1 mb-1 text-xs text-slate-500">{boxWhere(bx, tree, false)}</p>
      <div className="pt-1 text-sm font-medium text-slate-700">ของในกล่อง</div>
      <div className="mt-1 space-y-1">
        {lines.map((l, i) => (
          <div key={i} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1">
            <span className="min-w-0 flex-1 truncate text-sm"><span className="font-mono text-xs text-slate-500">{l.code}</span> {l.name}</span>
            <input className="h-7 w-16 rounded-md border border-slate-200 px-1 text-center text-sm" inputMode="decimal" defaultValue={l.qty} key={`${bx.id}:${i}:${l.qty}`}
              onBlur={(e) => { const q = Number(e.target.value); if (q > 0 && q !== l.qty) setLines(lines.map((x, j) => (j === i ? { ...x, qty: q } : x))); else e.target.value = String(l.qty); }} aria-label="จำนวน" />
            <span className="w-8 shrink-0 truncate text-[11px] text-slate-500">{l.unit ?? ""}</span>
            <button type="button" className="text-red-600" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="เอารายการนี้ออก"><Icon name="x" /></button>
          </div>
        ))}
        {!lines.length && <div className="text-xs text-slate-500">ยังไม่มีของ — เลือกสินค้าข้างล่าง</div>}
        <SkuPicker value={null} placeholder="+ เพิ่มสินค้าในกล่อง (ค้นรหัส/ชื่อ/ยิงบาร์โค้ด)" salesOnly={false}
          onChange={(v) => { if (!v) return; const ex = lines.findIndex((x) => x.sku_id === v.id); setLines(ex >= 0 ? lines.map((x, j) => (j === ex ? { ...x, qty: x.qty + 1 } : x)) : [...lines, { sku_id: v.id, code: v.code, name: v.name, parent_code: v.parent_code ?? null, qty: 1, unit: v.uom_name ?? null, image_url: v.image_url ?? null }]); }} />
      </div>
      <TextField label="หมายเหตุ (ไม่ใส่ก็ได้)" value={bx.note || ""} maxLength={500} onCommit={(v) => api.saveBox(bx.id, { note: v })} />
      <BoxPhotos boxId={bx.id} />
      <div className="mt-2 text-sm font-medium text-slate-700">ขนาดกล่อง</div>
      <SizeSelect value={matchSize?.id ?? CUSTOM_SIZE} sizes={sizes} onCustom={() => {}}
        onPick={(sz) => { if (sz.id) api.resizeBoxes([bx], sz); }} />
      <div className="mt-1 grid grid-cols-3 gap-1">
        <NumField stacked label={tr("กว้าง", "Width")} unit={tr("ซม.", "cm")} value={bx.w_cm} step={1} min={BOX_CM[0]} max={BOX_CM[1]} onCommit={(v) => api.resizeBoxes([bx], { w_cm: cm(v), d_cm: bx.d_cm, h_cm: bx.h_cm, name: "" })} />
        <NumField stacked label={tr("ลึก", "Depth")} unit={tr("ซม.", "cm")} value={bx.d_cm} step={1} min={BOX_CM[0]} max={BOX_CM[1]} onCommit={(v) => api.resizeBoxes([bx], { w_cm: bx.w_cm, d_cm: cm(v), h_cm: bx.h_cm, name: "" })} />
        <NumField stacked label={tr("สูง", "Height")} unit={tr("ซม.", "cm")} value={bx.h_cm} step={1} min={BOX_CM[0]} max={BOX_CM[1]} onCommit={(v) => api.resizeBoxes([bx], { w_cm: bx.w_cm, d_cm: bx.d_cm, h_cm: cm(v), name: "" })} />
      </div>
      {boxRack && <SlotWarn over={boxOverSlot(bx, binSlotCm(boxRack, bx.level ?? 1), boxes.filter((b) => b.id !== bx.id && b.rack_id === bx.rack_id && b.level === bx.level && b.bin === bx.bin).reduce((s, b) => s + b.h_cm, 0))} slot={binSlotCm(boxRack, bx.level ?? 1)} />}
      {!matchSize && (
        <div className="mt-1 grid grid-cols-2 gap-1">
          <input className={input} placeholder={tr("ตั้งชื่อขนาดนี้ เช่น กล่องผ้าม้วน", "Name this size")} value={newSize} maxLength={30} onChange={(e) => setNewSize(e.target.value)} />
          <input className={input} placeholder={tr("ชื่ออังกฤษ", "English name")} value={newSizeEn} maxLength={40} onChange={(e) => setNewSizeEn(e.target.value)} />
          <button type="button" className={`${btn} col-span-2`} onClick={() => { api.saveBoxSize({ id: crypto.randomUUID(), name: newSize.trim() || "ขนาดของเรา", name_en: newSizeEn.trim() || null, w_cm: bx.w_cm, d_cm: bx.d_cm, h_cm: bx.h_cm }); setNewSize(""); setNewSizeEn(""); }}>{tr("บันทึกขนาด", "Save size")}</button>
        </div>
      )}
      <BoxSizeManager sizes={sizes} api={api} />
      <div className="pt-2 text-sm text-slate-500">สีกล่อง</div>
      <Swatches value={bx.color ?? null} onPick={(c) => api.saveBox(bx.id, { color: c })} auto={{ label: "ตามสินค้า", color: boxColor({ ...bx, color: null }) }} />
      <button type="button" onClick={() => api.hold({ kind: "box", box: bx })} aria-pressed={api.held === `box:${bx.id}`}
        className={`${btn} mt-3 w-full ${api.held === `box:${bx.id}` ? heldCls : ""}`}><Icon name="hand-click" />{api.held === `box:${bx.id}` ? "คลิกกอง / ชั้นวาง / พื้น เพื่อวาง…" : "หยิบกล่องนี้ไปวาง"}</button>
      {(() => {
        // อยู่ในกอง = ย้ายทั้งกองได้จากตรงนี้ด้วย (ข้อเสนอ 5 · เลือกกล่องง่ายกว่าเลือกฐานกอง)
        const st = bx.stack_id ? stacks.find((x) => x.id === bx.stack_id) : undefined;
        const n = st ? boxesOfStack(boxes, st.id).length : 0;
        if (!st || n < 2) return null;
        const on = api.held === `stack:${st.id}`;
        return <button type="button" onClick={() => api.hold({ kind: "stack", stack: st })} aria-pressed={on} title="หยิบทั้งกองไปซ้อนบนกองอื่น หรือย้ายไปที่ว่าง"
          className={`${btn} mt-1 w-full ${on ? heldCls : ""}`}><Icon name="stack-2" />{on ? "คลิกกองที่จะซ้อน / ที่ว่าง…" : `ย้ายทั้งกอง ${st.label || ""} (${n} ใบ)`}</button>;
      })()}
      <div className="mt-2 text-sm font-medium text-slate-700">หรือเลือกที่ย้ายไป</div>
      <select className={input} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
        <option value="">— เลือกกองหรือชั้นวาง —</option>
        <optgroup label="กองกล่อง">{stacks.filter((st) => st.id !== bx.stack_id).map((st) => <option key={st.id} value={`s:${st.id}`}>กอง {st.label} ({boxesOfStack(boxes, st.id).length} ใบ)</option>)}</optgroup>
        <optgroup label="ชั้นวาง">{racks.map((r) => <option key={r.id} value={`r:${r.id}`}>ชั้นวาง {r.code}</option>)}</optgroup>
      </select>
      {mvRack && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <select className={input} value={mvLevel} onChange={(e) => setMvLevel(Number(e.target.value))}>{Array.from({ length: mvRack.levels }, (_, i) => i + 1).map((l) => <option key={l} value={l}>ระดับ {l}</option>)}</select>
          <select className={input} value={mvBin} onChange={(e) => setMvBin(Number(e.target.value))}>{Array.from({ length: mvRack.bins }, (_, i) => i + 1).map((b) => <option key={b} value={b}>ช่อง {b}</option>)}</select>
        </div>
      )}
      {moveTo && <button type="button" className={`${btn} mt-1 w-full`} onClick={doMove}><Icon name="arrows-exchange" />ย้ายกล่องไปวางบนสุด</button>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a href={labelsHref([bx.id])} target="_blank" rel="noopener" className={btn}><Icon name="printer" />พิมพ์ป้าย</a>
        <button type="button" className={btnDanger} onClick={() => api.deleteBox(bx)} title="ลบ (Delete)"><Icon name="trash" />ลบกล่อง</button>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">บันทึกทันทีทุกครั้งที่แก้ · จดไว้เฉย ๆ ยังไม่ตัด/เพิ่มสต็อกจริง</p>
    </div>
  );
}

/** ค้นของในกล่องทุกตึก (ข้อเสนอ 1) — เลือกผล = ไปชั้นนั้น + ไฮไลต์กล่อง */
export function BoxSearch({ tree, boxes, onPick, onClear, binItems = [], onPickBin, onHold }: {
  tree: WhLayoutTree; boxes: WhBox[]; onPick: (bx: WhBox, all: WhBox[]) => void; onClear: () => void;
  /** โหมดจัดผัง: ปุ่ม "หยิบ" ในผลค้น (ข้อเสนอ 4) */
  onHold?: (bx: WhBox) => void;
  /** ของที่วางตรงในช่อง (ข้อเสนอ 2: ค้นเจอด้วย → ไปชั้นนั้น + ไฮไลต์ช่อง) */
  binItems?: WhBinItem[]; onPickBin?: (it: WhBinItem, all: WhBinItem[]) => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const res = searchBoxes(boxes, q);
  const binRes = searchBinItems(binItems, q);
  const rackCode = new Map(tree.racks.map((r) => [r.id, r.code]));
  const binWhere = (it: WhBinItem) => {
    const fl = tree.floors.find((f) => f.id === it.floor_id), bd = fl ? tree.buildings.find((b) => b.id === fl.building_id) : undefined;
    const h = holderOf(tree, holderIdOf(it));
    return `${h ? holderBinCode(bd && fl ? `${bd.code}-${fl.name}-` : "", h, it.level, it.bin) : `${rackCode.get(it.rack_id ?? "") ?? "?"}-${it.level}-${it.bin}`} · ${h?.kind === "item" ? t("วางในตู้", "In cabinet") : t("วางในช่อง", "In bin")}`;
  };
  if (!boxes.length && !binItems.length) return null;
  return (
    <div className="relative">
      <div className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2">
        <Icon name="search" className="text-slate-400" />
        <input className="w-36 bg-transparent text-sm outline-none sm:w-48" placeholder={t("ค้นของ / รหัสกล่อง", "Search goods / box code")} value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); setOpen(false); onClear(); } }} />
        {q && <button type="button" onClick={() => { setQ(""); setOpen(false); onClear(); }} aria-label={t("ล้างคำค้น", "Clear search")}><Icon name="x" className="text-slate-400" /></button>}
      </div>
      {open && q.trim() && (
        <div className="absolute left-0 z-20 mt-1 max-h-80 w-80 max-w-[calc(100vw-4.5rem)] overflow-y-auto sm:left-auto sm:right-0 sm:max-w-none rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
          {!res.length && !binRes.length && <div className="p-2 text-sm text-slate-500">{t(`ไม่เจอของที่มี "${q}"`, `Nothing found for "${q}"`)}</div>}
          {binRes.slice(0, 30).map((it) => (
            <button key={it.id} type="button" onClick={() => { onPickBin?.(it, binRes); setOpen(false); }} className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-slate-50">
              <span className="flex items-center gap-1.5 text-sm"><span className="h-3 w-3 rounded-sm bg-emerald-400" /><b className="truncate font-medium">{it.code || it.name}</b><span className="shrink-0 text-slate-600">×{fmt(it.qty)}</span></span>
              <span className="block truncate text-[11px] text-slate-500">{binWhere(it)}</span>
            </button>
          ))}
          {binRes.length > 30 && <div className="p-2 text-xs text-slate-500">{t(`และอีก ${binRes.length - 30} รายการในช่อง — พิมพ์ให้เจาะจงขึ้น`, `${binRes.length - 30} more bin items — type more to narrow down`)}</div>}
          {res.slice(0, 30).map((b) => {
            const s = q.trim().toLowerCase();
            const hit = b.contents.find((x) => (x.code ?? "").toLowerCase().includes(s) || (x.name ?? "").toLowerCase().includes(s));
            return (
              <div key={b.id} className="flex items-center gap-1">
                <button type="button" onClick={() => { onPick(b, res); setOpen(false); }} className="block min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50">
                  <span className="flex items-center gap-1.5 text-sm"><span className="h-3 w-3 rounded-sm" style={{ background: boxColor(b) }} /><b className="font-medium">{b.code}</b>{hit && <span className="truncate text-slate-600">{hit.code} ×{fmt(hit.qty)}</span>}</span>
                  <span className="block truncate text-[11px] text-slate-500">{boxWhere(b, tree)}</span>
                </button>
                {onHold && <button type="button" onClick={() => { onHold(b); setOpen(false); }} title={t("หยิบไปวาง", "Pick up to place")} className={`${btn} h-8 shrink-0 px-2 text-xs`}><Icon name="hand-click" />{t("หยิบ", "Pick")}</button>}
              </div>
            );
          })}
          {res.length > 30 && <div className="p-2 text-xs text-slate-500">{t(`และอีก ${res.length - 30} กล่อง — พิมพ์ให้เจาะจงขึ้น`, `${res.length - 30} more boxes — type more to narrow down`)}</div>}
        </div>
      )}
    </div>
  );
}

/** ติดล้อ (2026-12-11): ติ๊กแล้วหน้าดูผังปกติลาก/หมุนชิ้นนี้ได้ · ติ๊กครั้งแรก = จำที่ตอนนี้เป็นจุดจอด */
function WheelField({ p, onChange }: { p: { pos_x: number; pos_y: number; width: number; depth: number; rot?: number; wheels?: WheelCfg | null }; onChange: (w: WheelCfg | null, label: string) => void }) {
  const t = useT();
  const on = isWheeled(p), h = p.wheels?.home;
  return (
    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/60 p-2">
      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? { home: homeOf(p) } : null, e.target.checked ? t("ใส่ล้อ", "Add wheels") : t("ถอดล้อ", "Remove wheels"))} />
        {t("ติดล้อ — ลาก/หมุนได้ในหน้าดูผังปกติ", "On wheels — move/turn it in normal view")}
      </label>
      {on && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className={h && !atHome(p) ? "font-medium text-amber-700" : "text-slate-600"}>
            {!h ? t("ยังไม่ตั้งจุดจอด", "No home spot yet") : atHome(p) ? t("อยู่ที่จุดจอด", "At its home spot") : t("อยู่นอกจุดจอด", "Away from its home spot")}
          </span>
          <button type="button" className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700 hover:bg-slate-50" disabled={!!h && atHome(p)}
            onClick={() => onChange({ ...(p.wheels ?? {}), home: homeOf(p) }, t("ตั้งจุดจอด", "Set home spot"))}>
            {t("ตั้งตรงนี้เป็นจุดจอด", "Set this spot as home")}
          </button>
        </div>
      )}
      <p className="mt-1 text-xs text-slate-500">{t("คนที่มีสิทธิ์แก้ผังลากเลื่อน/หมุนทีละ 15° ได้เลยในหน้าดูผัง · ของในช่องย้ายตาม รหัสช่องไม่เปลี่ยน · ถอดล้อ = กลับตั้งตรง", "Anyone allowed to edit the layout can drag it or turn it 15° at a time in normal view · contents move with it, slot codes stay · removing wheels straightens it")}</p>
    </div>
  );
}
