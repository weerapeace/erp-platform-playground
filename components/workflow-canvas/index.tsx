"use client";
/**
 * 🎨 แคนวาส Workflow (ของกลาง · เจ้าของเลือก 2026-12-14 แบบ A + ข้อ 1,2,3,4,5,7)
 *   ผังสถานะแบบกระดาน: ลากกล่องจัดเอง · ไอคอนต่อสถานะ (ตัวเลือกไอคอนกลาง รวมไอคอนเคลื่อนไหว) · โน้ต/สติกเกอร์
 *   · พนักงาน (ตัวละครจิบิ) ยืนที่กล่องที่ถืองานมากสุด + เลขงานบนหัว · จุดงานวิ่งตามลูกศร (ยิ่งย้ายเยอะยิ่งหนา/เร็ว)
 *   · ซูม (Ctrl+ลูกกลิ้ง / ปุ่ม) + แผนที่ย่อมุมจอ · กล่องเครื่องมือ = board-kit (ปุ่มลัด) · ย้อนกลับ/ทำซ้ำ Ctrl+Z / Ctrl+Shift+Z
 *   เครื่องที่ตั้ง "ลดการเคลื่อนไหว" = ไม่วิ่ง · แก้ได้เฉพาะ canEdit (คนอื่นดู/ซูม/เลื่อนได้)
 *   แคนวาสไม่มีขอบ (เจ้าของสั่ง 2026-12-14 รอบ 3): พิกัดติดลบได้ ±WF_LIMIT · ไม่ย่อ/กระโดดเองตอนลากของ — "พอดีจอ" เฉพาะครั้งแรก + ตอนกดเอง
 *
 * 🗺 แคนวาสวางแผน (prop stage · เจ้าของเลือก 2026-12-14 รอบ 2 ข้อ 1-9 + รอบ 3 แบบ A ข้อ 1-6):
 *   · ลูกกลิ้ง = เลื่อน · Ctrl+ลูกกลิ้ง = ซูม · Space ค้าง / ปุ่มกลางเมาส์ / มือ = ลากเลื่อน · แผนที่ย่อมุมจอ (กด/ลากเพื่อไป)
 *   · ตัวละครเต็มตัว + ชื่อ วางเองได้ (lay.crew · ไม่ผูกกับงาน) · ลากจุดส้มจากตัวละครไปกล่อง = เส้น "รับผิดชอบ" (lay.links หลัก/สำรอง)
 *     กดเส้น = สลับหลัก/สำรอง หรือลบ · เครื่องมือ "ผูกคน" (L) = แตะคนแล้วแตะกล่อง (มือถือ) · กดตัวละคร = ไฮไลต์กล่องที่เขารับผิดชอบ
 *   · ruleCards = การ์ดแจ้งเตือน/อัตโนมัติติดใต้กล่อง · zones = ทางแยกแบบหลายช่อง (เช่น รอลงสินค้า แยกร้าน → จบงานจริง) · planCount = ป้ายแผนงานบนกล่อง
 *   · 📋 planCards = การ์ดแผนงานบนแคนวาส (ตำแหน่ง lay.cards · ข้อมูลสดจากผู้เรียก): ติ๊กเสร็จ · ดับเบิลคลิกเปิด · วางใกล้กล่อง = ผูกขั้น (onCardStep)
 *     · ลากไปทับตัวละคร = มอบหมาย (onCardAssign) · เส้นการ์ด→ขั้น / การ์ด→คน กดเพื่อเลิกผูก · ลากจากถาด (dataTransfer "text/plan-id") = วางตรงที่ปล่อย
 *   · 🔲 กรอบจัดกลุ่ม (lay.frames · G) ตั้งชื่อ/สี · ลากหัวกรอบ = ของข้างในย้ายตาม · มุมขวาล่าง = ปรับขนาด
 *   · 🔔⚡ rulePins = การ์ดกฎแถวเดียว (ตำแหน่ง lay.pins · เจ้าของเลือก 2026-12-14 ข้อ 1-7): แจ้งเตือน = เส้นประชี้กล่องที่กฎพูดถึง
 *     · อัตโนมัติ วางใกล้ลูกศรของกฎ = ติดบนลูกศร (ขยับตามกล่อง) ไม่งั้นลอย · กด = onRuleOpen · ลากจากแท็บ "text/wf-rule" · ปุ่มซ่อน/โชว์ชั้น
 *     · ดับเบิลคลิกพื้นที่ว่างข้างกล่อง = onRuleNew(ขั้นนั้น)
 *   · โหมด "วางแผน" / "ดูงานสด" (จำต่อคน) — วางแผน = ซ่อนเลขสด/ฟองคนถืองาน โชว์ชื่อผู้รับผิดชอบแทน
 *   ใช้: <WorkflowCanvas nodes edges defaultPos layout canEdit onSave people sel onPick prefKey />
 *   ค่าที่เก็บ = WfLayout (lib/workflow-canvas) — ผู้เรียกเก็บเอง (เช่น /api/creative-tasks/workflow-canvas)
 *   ใช้ที่: /tasks/workflow (แคนวาสวางแผน · stage) · เส้นทางงานฝ่ายผลิต (แบบเดิม)
 *   · 🧭 การ์ด "หน้าใน ERP" (เจ้าของเลือก 2026-12-14 ข้อ 5-7): เลือกจากเมนูจริง (MenuPagePickerModal) · ลากวาง · ดับเบิลคลิก = แก้ชื่อ
 *     เส้นอัตโนมัติ หน้า → กล่อง ที่ node.pages ตรงกัน (ซ่อนได้ทีละเส้น · lay.poff) · ลากจุดฟ้าจากการ์ด = เส้นเอง (lay.plinks ไปกล่อง/หน้าอื่น)
 *     กดการ์ด = แผง "หน้านี้เชื่อมกับอะไร" (ขั้น · แจ้งเตือน · เอกสาร · หน้าอื่น) + เปิดหน้านั้น
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as RDE, type MutableRefObject, type PointerEvent as RPE, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Icon, useIconSettings } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { BoardFullscreenButton, BoardToolbox, type BoardTool, type BoardToolGroup } from "@/components/board-kit";
import { PersonFigure } from "@/components/seat-map";
import type { PersonChibi } from "@/lib/avatar-parts";
import { isTypingTarget } from "@/lib/board-kit";
import { useUserPref } from "@/lib/use-user-pref";
import { EV_DOCS, EV_DOC_KEYS } from "@/lib/doc-events";
import {
  WF_FX, WF_FX_META, type WfFx, WF_EDGE_ANIMS, WF_EDGE_SPEEDS, WF_EDGE_COLORS, wfEdgeStyleOf, type WfEdgeAnim, type WfEdgeStyle,
  WF_BOX, WF_CARD, WF_CREW, WF_FRAME_COLORS, WF_LIMIT, WF_NOTE_COLORS, WF_PAGE, WF_PAGE_MAX, WF_PIN, wfAutoCrew, wfBounds, wfInFrame, wfMoveFrame, wfNearestBox, wfOwnersOf, wfPageAutoLinks, wfPagePath, wfPageRef, wfToggleLink,
  type WfCard, type WfCrew, type WfPin, type WfFrame, type WfFrameColor, type WfLayout, type WfLink, type WfNote, type WfNoteColor, type WfPage, type WfPoint,
} from "@/lib/workflow-canvas";

import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useVoiceStatus } from "@/components/voice-assistant/fab";
import { FLOW_COLORS, FLOW_KIND_META, FLOW_PALETTE, nodeColor, autoEdgeLabel, makeFlowNode, newFlowId, toggleTodo, cleanTodos, type FlowColor, type FlowKind, type FlowScene, type FlowSceneNode } from "@/lib/flowchart";
import type { BoardApplyResult, BoardRefMap, BoardVoiceOp } from "@/lib/flowchart-voice";
// ตัวแปลงคำสั่งเสียง/md โหลดเมื่อเปิดแผงเท่านั้น (หน้าไม่หนักขึ้นตอนเปิด)
type BoardMods = typeof import("@/lib/flowchart-voice") & { sceneToMarkdown: typeof import("@/lib/flowchart-markdown").sceneToMarkdown };
let boardModsP: Promise<BoardMods> | null = null;
const loadBoardMods = () => (boardModsP ??= Promise.all([import("@/lib/flowchart-voice"), import("@/lib/flowchart-markdown")]).then(([v, m]) => ({ ...v, sceneToMarkdown: m.sceneToMarkdown })));
import { WF_FLOW_MAX_EDGES, WF_FLOW_MAX_NODES, WF_INK_COLORS, thinInk, inkBounds, textToItems, wfBoxRef, wfDropRefs, wfEndOf, wfHasArrow, wfNoteRef, wfPageEnd, wfSearch, wfClipOf, wfParseClip, type WfHit, type WfInk } from "@/lib/workflow-canvas-draw";
import { FlowEditPanel, FlowEdgesSvg, FlowInlineEdit, FlowItemView, InkSvg, WF_FX_CSS } from "./flow-layer";

// ชิ้นของกระดานวาดกลาง (โหลดตอนกดเท่านั้น)
const IconPickerModal = dynamic(() => import("@/components/icon/icon-picker-modal").then((m) => m.IconPickerModal), { ssr: false });
const ShapePalette = dynamic(() => import("@/components/flowchart-board/shape-palette").then((m) => m.ShapePalette), { ssr: false });
const AppIconModal = dynamic(() => import("@/components/flowchart-board/app-icon-modal").then((m) => m.AppIconModal), { ssr: false });
const StoragePlaceModal = dynamic(() => import("@/components/flowchart-board/place-modal").then((m) => m.StoragePlaceModal), { ssr: false });
const BoardVoicePanel = dynamic(() => import("@/components/flowchart-board/voice-panel").then((m) => m.BoardVoicePanel), { ssr: false });
const BoardMdImportPanel = dynamic(() => import("@/components/flowchart-board/md-import-panel").then((m) => m.BoardMdImportPanel), { ssr: false });
const MD_FILE = /\.(md|markdown|txt)$/i;
// ตัวเลือกหน้าใน ERP (ของกลาง · โหลดตอนกด "เพิ่มหน้า" เท่านั้น)
const MenuPagePickerModal = dynamic(() => import("@/components/menu-page-picker").then((m) => m.MenuPagePickerModal), { ssr: false });
// ตัวเลือกคน (โหลดตอนกด "เพิ่มคน" เท่านั้น — ไม่ติดไปกับทุกหน้าที่ใช้แคนวาส)
const UserPicker = dynamic(() => import("@/components/pickers").then((m) => m.UserPicker), { ssr: false, loading: () => <div className="h-9 animate-pulse rounded-lg bg-slate-100" /> });

export type WfNode = { key: string; label: string; count: number; overdue: number; dot: string; icon?: string; off?: boolean; badge?: string; rules?: number;
  /** ป้าย LINE มุมขวาบน (แจ้งเตือน LINE ที่ระบบส่งจากขั้นนี้ · title = รายชื่อเรื่อง) */ lineBadge?: string; lineTitle?: string;
  /** ข้อความตัวเลขแทน count (เช่น "…" ตอนโหลด / "—" ไม่มีข้อมูล) */ countText?: string;
  /** บรรทัดล่างแทน "เกินกำหนด N" (เช่น ชื่อตัววัด) · bad = กล่องแดง */ note?: string; bad?: boolean;
  /** หน้าใน ERP ที่ใช้ทำขั้นนี้ (ลิงก์) — การ์ดหน้าที่ตรงกันได้เส้นเชื่อมอัตโนมัติ */ pages?: string[] };
export type WfEdge = { a: string; b: string; n: number; allowed: boolean };
export type WfPerson = { id: string; name: string; photo: string | null; chibi?: PersonChibi; n: number };
/** การ์ดกฎใต้กล่อง: alert = แจ้งเตือน (กระดิ่ง) · auto = อัตโนมัติ (สายฟ้า) · sub = ส่งทางไหน/ถึงใคร */
export type WfRuleCard = { id: string; kind: "alert" | "auto"; title: string; sub?: string };
/** ทางแยกหลายช่อง (เช่น "รอลงสินค้า" แยกร้าน) — ห้อยจากกล่อง from · ลากย้ายได้ (เก็บตำแหน่งใน lay.pos["zone:<id>"]) */
export type WfZoneItem = { key: string; label: string; count: number };
export type WfZone = { id: string; from: string; title: string; hint?: string; items: WfZoneItem[]; end?: { label: string; count: number }; loading?: boolean; note?: string };
/** ข้อมูลสดของการ์ดแผนงาน (ผู้เรียกส่งมา) — step = สถานะที่ผูกอยู่ (null = ยังไม่ผูก) · who = id คนที่ได้รับมอบหมาย */
export type WfPlanCard = { id: string; title: string; done: boolean; step: string | null; who: string | null; whoName?: string | null; due?: string | null; late?: boolean };
/** การ์ดกฎ (แจ้งเตือน/อัตโนมัติ) — pid "a:<id>" / "c:<id>" · boxes = สถานะที่กฎพูดถึง · edge = ลูกศรของกฎ (ติดบนเส้นได้) · chans = ไอคอนช่องทาง/สิ่งที่ทำ */
export type WfRulePin = { pid: string; id: string; kind: "alert" | "auto"; title: string; chans: { icon: string; label: string }[]; on: boolean; boxes: string[]; edge: { a: string; b: string } | null };
/** คำสั่งจากผู้เรียก (เช่น ถาดแผนงาน: กด = วางกลางจอ · แท็บกฎ: หมุด = ติดการ์ด/ไปที่การ์ด) */
export type WfCanvasApi = { placeCard: (id: string) => void; placeRule: (pid: string) => void };

const NOTE_CLS: Record<WfNoteColor, string> = {
  amber: "bg-amber-100 text-amber-900 border-amber-200", sky: "bg-sky-100 text-sky-900 border-sky-200", rose: "bg-rose-100 text-rose-900 border-rose-200",
  emerald: "bg-emerald-100 text-emerald-900 border-emerald-200", violet: "bg-violet-100 text-violet-900 border-violet-200",
};
const FRAME_CLS: Record<WfFrameColor, { box: string; head: string; dot: string }> = {
  slate: { box: "border-slate-300 bg-slate-100/40", head: "bg-slate-100 text-slate-700 border-slate-300", dot: "bg-slate-400" },
  violet: { box: "border-violet-300 bg-violet-50/50", head: "bg-violet-100 text-violet-800 border-violet-300", dot: "bg-violet-400" },
  sky: { box: "border-sky-300 bg-sky-50/50", head: "bg-sky-100 text-sky-800 border-sky-300", dot: "bg-sky-400" },
  emerald: { box: "border-emerald-300 bg-emerald-50/50", head: "bg-emerald-100 text-emerald-800 border-emerald-300", dot: "bg-emerald-400" },
  amber: { box: "border-amber-300 bg-amber-50/50", head: "bg-amber-100 text-amber-800 border-amber-300", dot: "bg-amber-400" },
  rose: { box: "border-rose-300 bg-rose-50/50", head: "bg-rose-100 text-rose-800 border-rose-300", dot: "bg-rose-400" },
};
const fmt = (n: number) => n.toLocaleString("th-TH");
const newId = (p = "n") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const zoneKey = (id: string) => `zone:${id}`;
const zoneSize = (z: WfZone) => ({ w: 28 + Math.max(1, z.items.length) * 80 + (z.end ? 132 : 0), h: 112 });
const clampW = (v: number) => Math.max(-WF_LIMIT, Math.min(WF_LIMIT, v));
type Tool = "select" | "hand" | "link" | "arrow" | "pen";
type ArrowShape = "straight" | "curve" | "step";
type Mode = "live" | "plan";
type DragKind = "box" | "note" | "pan" | "crew" | "zone" | "link" | "card" | "frame" | "frameSize" | "pin" | "page" | "plink" | "flow" | "flowSize" | "ink" | "marq" | "group" | "sline";
type Drag = { kind: DragKind; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; pick?: "box" | "crew" | "card" | "pin" | "page" | "flow" };
type Rect = { x: number; y: number; w: number; h: number };
type Inside = { keys: Set<string>; notes: Set<string>; crew: Set<string>; cards: Set<string>; pins: Set<string>; pages: Set<string>; flows: Set<string>; ink: Set<string> };
/** ภาพร่างจากเสียง/นำเข้า md (ยังไม่บันทึก) */
type Ghost = { ops: BoardVoiceOp[]; refs: BoardRefMap; result: BoardApplyResult };
const parseMode = (v: unknown): Mode | null => (v === "plan" || v === "live" ? v : null);
type Layers = { alert: boolean; auto: boolean };
const parseLayers = (v: unknown): Layers | null => (v && typeof v === "object" ? { alert: (v as Layers).alert !== false, auto: (v as Layers).auto !== false } : null);
const parseBool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
/** เลือกเส้นสถานะ (เส้นกติกาจริง) — ref ในกลุ่มเลือกหลายชิ้น "l:<จาก>><ไป>" */
const stRef = (a: string, b: string) => `l:${a}>${b}`;
const ANIM_LABEL: Record<WfEdgeAnim, [string, string]> = { dots: ["จุดวิ่ง", "Moving dots"], dash: ["เส้นประวิ่ง", "Moving dashes"], none: ["นิ่ง", "Still"] };
const SPEED_LABEL: Record<number, [string, string]> = { 0.5: ["ช้า", "Slow"], 1: ["ปกติ", "Normal"], 2: ["เร็ว", "Fast"] };

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : null;
    if (!mq) return;
    const f = () => setR(mq.matches); f();
    mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);
  return r;
}

export function WorkflowCanvas({ nodes, edges, defaultPos, layout, canEdit, onSave, people, sel, onPick, onPersonPick, unit, prefKey, height = 560,
  stage = false, crewInfo, crewSel = null, onCrewPick, ruleCards, onRulePick, zones, onZonePick, zoneSel = null, planCount,
  planCards, onCardToggle, onCardOpen, onCardStep, onCardAssign, apiRef, rulePins, onRuleOpen, onRuleNew,
  onStatusAdd, onStatusDelete, onTransitionAdd, onTransitionDelete }: {
  nodes: WfNode[]; edges: WfEdge[]; defaultPos: Record<string, WfPoint>;
  layout: WfLayout; canEdit: boolean;
  /** บันทึกค่าใหม่ (ผู้เรียกยิง API) · false = ไม่สำเร็จ */
  onSave: (next: WfLayout) => Promise<boolean>;
  people?: Record<string, WfPerson[]>;
  sel: string | null; onPick: (k: string) => void; onPersonPick?: (p: WfPerson) => void;
  unit: [string, string]; prefKey: string;
  height?: number;
  /** แคนวาสวางแผน (ลูกกลิ้ง = เลื่อน · ตัวละคร/เส้นรับผิดชอบ · การ์ดแผนงาน · กรอบ · โหมดวางแผน) */
  stage?: boolean;
  /** ข้อมูลตัวละครของคนบนแคนวาส (id → รูป/จิบิ/งานค้าง) */
  crewInfo?: Record<string, WfPerson>;
  crewSel?: string | null; onCrewPick?: (id: string | null) => void;
  ruleCards?: Record<string, WfRuleCard[]>; onRulePick?: (k: string, ruleId: string) => void;
  zones?: WfZone[]; onZonePick?: (zone: string, item: string) => void; zoneSel?: string | null;
  planCount?: Record<string, number>;
  planCards?: WfPlanCard[];
  onCardToggle?: (id: string) => void; onCardOpen?: (id: string) => void;
  /** การ์ดถูกวางใกล้กล่อง (key) / เลิกผูก (null) */
  onCardStep?: (id: string, key: string | null) => void;
  /** การ์ดถูกลากไปทับคน (id) / เลิกมอบหมาย (null) */
  onCardAssign?: (id: string, personId: string | null) => void;
  apiRef?: MutableRefObject<WfCanvasApi | null>;
  /** การ์ดกฎบนแคนวาส (ตำแหน่งเก็บใน lay.pins) · onRuleOpen = กดการ์ด · onRuleNew = ดับเบิลคลิกข้างกล่อง (ขั้นนั้น / null) */
  rulePins?: WfRulePin[]; onRuleOpen?: (pid: string) => void; onRuleNew?: (key: string | null) => void;
  /** 🔒 แก้ "ของจริงในระบบ" จากแคนวาส (เจ้าของเลือก 2026-12-16) — ส่งมาเฉพาะคนมีสิทธิ์ตั้งค่า + เส้นทางที่ตั้งได้ (ผู้เรียกถามยืนยัน/บันทึกประวัติ/ย้อนกลับเอง)
   *   onStatusAdd = เพิ่มสถานะ (คืน key ใหม่ · null = ไม่สำเร็จ) · onStatusDelete = ลบสถานะ (ผู้เรียกกันกรณียังมีงานค้าง)
   *   onTransitionAdd / onTransitionDelete = เพิ่ม/ลบเส้นทางจริง (งานย้ายจาก a ไป b ได้) */
  onStatusAdd?: (label: string) => Promise<string | null>;
  onStatusDelete?: (key: string) => void;
  onTransitionAdd?: (a: string, b: string) => void;
  onTransitionDelete?: (a: string, b: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const iconSettings = useIconSettings();
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [lay, setLay] = useState<WfLayout>(layout);
  const past = useRef<WfLayout[]>([]), future = useRef<WfLayout[]>([]);
  const [, bump] = useState(0);
  const [tool, setTool] = useState<Tool>("select");
  // คนถืองานบนกล่อง: ปิดไว้ก่อน (เจ้าของสั่ง 2026-12-16) · เปิดแล้วโชว์ตัวเต็ม · จำต่อคน
  const [showPeople, setShowPeople] = useUserPref<boolean>(`wf-canvas-people:${prefKey}`, false, parseBool);
  const [selSt, setSelSt] = useState<string | null>(null);   // เส้นสถานะที่เลือก "<จาก>><ไป>"
  const [askLink, setAskLink] = useState<{ a: string; b: string } | null>(null);   // ลากเส้นกล่อง→กล่อง: ถามว่าเป็นกติกาจริงหรือลูกศรวาด
  const [newSt, setNewSt] = useState<string | null>(null);   // ช่องตั้งชื่อสถานะใหม่ (null = ปิด)
  const [panelOff, setPanelOff] = useState<string | null>(null);
  // กล่องที่ผู้ใช้กดเลือกเอง — หน้าเลือกขั้นที่งานเยอะสุดให้ตอนโหลด ซึ่งไม่ควรเปิดแผง/รับ Delete เอง
  const [boxPick, setBoxPick] = useState<string | null>(null);
  const boxOn = !!sel && boxPick === sel;   // ปิดแผงแก้ไขของที่เลือกชุดนี้ (เลือกใหม่ = เปิดเอง)
  const [anim, setAnim] = useState(true);
  const [mode, setMode] = useUserPref<Mode>(`wf-canvas-mode:${prefKey}`, "live", parseMode);
  const plan = stage && mode === "plan";
  const [layers, setLayers] = useUserPref<Layers>(`wf-canvas-layers:${prefKey}`, { alert: true, auto: true }, parseLayers);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [size, setSize] = useState({ w: 0, h: height });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [editFrame, setEditFrame] = useState<string | null>(null);
  const [iconFor, setIconFor] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [linkEnd, setLinkEnd] = useState<WfPoint | null>(null);
  const [selLink, setSelLink] = useState<string | null>(null);
  const [pagePick, setPagePick] = useState(false);
  const [selPage, setSelPage] = useState<string | null>(null);
  const [editPage, setEditPage] = useState<string | null>(null);
  const [space, setSpace] = useState(false);
  // ✏️ ชั้นวาด (แถบบน · เจ้าของเลือก 2026-12-15 แบบ A + ข้อ 1,3,4,5)
  const draw = stage;   // แถบบน + ชั้นวาด เฉพาะแคนวาสวางแผน
  const fs = useFullscreenStage(`${prefKey}_fullscreen`, { phoneAlways: false, hotkey: false, active: draw });
  const voice = useVoiceStatus();
  const [selFlow, setSelFlow] = useState<string | null>(null);
  const [selEdge, setSelEdge] = useState<string | null>(null);
  const [selInk, setSelInk] = useState<string | null>(null);
  const [editFlow, setEditFlow] = useState<string | null>(null);
  const [arrowShape, setArrowShape] = useState<ArrowShape>("straight");
  const [arrowFrom, setArrowFrom] = useState<string | null>(null);
  const [penColor, setPenColor] = useState<string>(WF_INK_COLORS[0]);
  const [inkLive, setInkLive] = useState<WfInk | null>(null);
  const [pop, setPop] = useState<"shape" | "style" | "pen" | null>(null);
  const [appFor, setAppFor] = useState<string | "new" | null>(null);
  const [placeFor, setPlaceFor] = useState<string | null>(null);
  const [panel, setPanel] = useState<"voice" | "md" | null>(null);
  const [mdSeed, setMdSeed] = useState<{ key: number; text: string; name?: string } | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [q, setQ] = useState("");
  const [hitIdx, setHitIdx] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  // เลือกหลายชิ้น (ลากคลุม) — คีย์ f:/b:/n:/p:/k:/c:
  const [multi, setMulti] = useState<Set<string>>(() => new Set());
  const [marq, setMarq] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean } | null>(null);
  const [editEdge, setEditEdge] = useState<string | null>(null);
  const [setupFor, setSetupFor] = useState<string | null>(null);
  const ctx = useContextMenu();
  const ctxAt = useRef<{ ref: string | null; w: WfPoint }>({ ref: null, w: { x: 0, y: 0 } });
  const hover = useRef(false);
  const mmDrag = useRef(false);
  const frameInside = useRef<Inside | null>(null);
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "fail">("idle");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fitted = useRef(false);
  const animOn = anim && !reduced && !plan;
  const fxOn = anim && !reduced;   // แอนิเมชันรายชิ้น + ลูกศรวิ่ง (โหมดวางแผนก็เล่น)
  const cardById = useMemo(() => new Map((planCards ?? []).map((c) => [c.id, c])), [planCards]);
  const ruleById = useMemo(() => new Map((rulePins ?? []).map((r) => [r.pid, r])), [rulePins]);

  useEffect(() => { setLay(layout); past.current = []; future.current = []; fitted.current = false; setGhost(null); setSelFlow(null); setSelEdge(null); setSelInk(null); }, [layout]);
  const posOf = useCallback((k: string): WfPoint => lay.pos[k] ?? defaultPos[k] ?? { x: 40, y: 40 }, [lay.pos, defaultPos]);

  // ── บันทึก (หน่วง 0.7 วิ รวมการลากหลายครั้ง) + ประวัติย้อนกลับ ──
  const persist = useCallback((next: WfLayout) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSave("saving");
    saveTimer.current = setTimeout(() => { void onSave(next).then((ok) => setSave(ok ? "saved" : "fail")); }, 700);
  }, [onSave]);
  const commit = useCallback((next: WfLayout) => {
    if (!canEdit) return;
    past.current = [...past.current.slice(-49), lay]; future.current = [];
    setLay(next); persist(next); bump((x) => x + 1);
  }, [canEdit, lay, persist]);
  const undo = useCallback(() => {
    const p = past.current.pop(); if (!p || !canEdit) return;
    future.current.push(lay); setLay(p); persist(p); bump((x) => x + 1);
  }, [canEdit, lay, persist]);
  const redo = useCallback(() => {
    const n = future.current.pop(); if (!n || !canEdit) return;
    past.current.push(lay); setLay(n); persist(n); bump((x) => x + 1);
  }, [canEdit, lay, persist]);

  // ── ตำแหน่งทางแยก (zone) — ค่าเริ่ม = ใต้ทุกกล่อง ตรงกับกล่องต้นทาง ──
  const nodesBottom = useMemo(() => Math.max(0, ...nodes.map((n) => posOf(n.key).y + WF_BOX.h)), [nodes, posOf]);
  const zonePos = useCallback((z: WfZone): WfPoint => {
    const saved = lay.pos[zoneKey(z.id)]; if (saved) return saved;
    const f = posOf(z.from);
    return { x: Math.max(0, f.x - 40), y: nodesBottom + 90 };
  }, [lay.pos, posOf, nodesBottom]);

  // ── ขนาดกรอบ + พอดีจอ ──
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const allPos = useMemo(() => Object.fromEntries(nodes.map((n) => [n.key, posOf(n.key)])), [nodes, posOf]);
  const zoneRects = useMemo(() => (zones ?? []).map((z) => ({ ...zonePos(z), ...zoneSize(z) })), [zones, zonePos]);
  const shownCards = useMemo(() => (planCards ? lay.cards.filter((c) => cardById.has(c.id)) : []), [planCards, lay.cards, cardById]);
  const shownPins = useMemo(() => (rulePins ? lay.pins.filter((p) => { const r = ruleById.get(p.id); return r && (r.kind === "alert" ? layers.alert : layers.auto); }) : []), [rulePins, lay.pins, ruleById, layers]);
  const pageRects = useMemo(() => lay.pages.map((g) => ({ x: g.x, y: g.y, ...WF_PAGE })), [lay.pages]);
  const drawRects = useMemo(() => [...lay.flow.nodes.map((n) => ({ x: n.position.x, y: n.position.y, w: n.width, h: n.height })), ...lay.ink.map(inkBounds)], [lay.flow.nodes, lay.ink]);
  const bounds = useMemo(() => wfBounds(allPos, lay.notes, lay.crew, [...zoneRects, ...pageRects, ...drawRects], shownCards, lay.frames, shownPins), [allPos, lay.notes, lay.crew, zoneRects, pageRects, drawRects, shownCards, lay.frames, shownPins]);

  const fit = useCallback(() => {
    if (!size.w) return;
    // เว้นซ้ายให้กล่องเครื่องมือ (56px) · เล็กสุด 0.4
    const L = 56, aw = size.w - L;
    const s = Math.max(0.4, Math.min(1.25, Math.min(aw / bounds.w, size.h / bounds.h)));
    setView({ s, x: L + Math.max(0, (aw - bounds.w * s) / 2) - bounds.x * s, y: Math.max(0, (size.h - bounds.h * s) / 2) - bounds.y * s });
  }, [size.w, size.h, bounds]);
  // พอดีจอครั้งแรกครั้งเดียว — หลังจากนั้นลาก/เพิ่มของ จอไม่ขยับเอง (กันอาการ "ลากคนแล้วทุกอย่างหาย")
  useEffect(() => { if (!fitted.current && size.w && nodes.length) { fitted.current = true; fit(); } }, [size.w, nodes.length, fit]);
  const zoomBy = useCallback((f: number, cx = size.w / 2, cy = size.h / 2) => {
    setView((v) => { const s = Math.max(0.2, Math.min(2.5, v.s * f)); return { s, x: cx - ((cx - v.x) * s) / v.s, y: cy - ((cy - v.y) * s) / v.s }; });
  }, [size.w, size.h]);

  // Ctrl+ลูกกลิ้ง = ซูม · แบบวางแผน: ลูกกลิ้งเฉย ๆ = เลื่อนแคนวาส (แบบเดิม = เลื่อนหน้าเว็บ ตามกติกา board-kit)
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        zoomBy(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
        return;
      }
      if (!stage) return;
      // ช่องเลื่อนในตัว (ป๊อปเพิ่มคน) เลื่อนเองได้
      if ((e.target as HTMLElement | null)?.closest?.("[data-wf-scroll]")) return;
      e.preventDefault();
      setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy, stage]);

  /** จุดบนจอ → พิกัดแคนวาส */
  const toWorld = useCallback((cx: number, cy: number): WfPoint => {
    const r = wrap.current?.getBoundingClientRect();
    return r ? { x: (cx - r.left - view.x) / view.s, y: (cy - r.top - view.y) / view.s } : { x: 0, y: 0 };
  }, [view]);
  const centerWorld = useCallback((): WfPoint => {
    const r = wrap.current?.getBoundingClientRect();
    return r ? toWorld(r.left + r.width / 2, r.top + r.height / 2) : { x: 200, y: 200 };
  }, [toWorld]);

  // ── คน + เส้นรับผิดชอบ ──
  const crewById = useMemo(() => new Map(lay.crew.map((c) => [c.id, c])), [lay.crew]);
  const selCrewKeys = useMemo(() => (crewSel ? new Set(lay.links.filter((l) => l.p === crewSel).map((l) => l.k)) : null), [crewSel, lay.links]);
  const crewAtPoint = useCallback((p: WfPoint) => lay.crew.find((c) => p.x >= c.x && p.x <= c.x + WF_CREW.w && p.y >= c.y && p.y <= c.y + WF_CREW.h), [lay.crew]);
  const addCrew = (u: { id: string; name: string }) => {
    setAdding(false);
    const id = u.id.toLowerCase();
    if (crewById.has(id)) { onCrewPick?.(id); return; }
    const c = centerWorld();
    commit({ ...lay, crew: [...lay.crew, { id, name: u.name, x: Math.round(c.x - WF_CREW.w / 2), y: Math.round(c.y - WF_CREW.h / 2) }] });
    onCrewPick?.(id);
  };
  const removeCrew = (id: string) => {
    const c = crewById.get(id); if (!c) return;
    commit({ ...lay, crew: lay.crew.filter((x) => x.id !== id), links: lay.links.filter((l) => l.p !== id) });
    onCrewPick?.(null);
    toast.undo(t(`เอา ${c.name} ออกจากแคนวาสแล้ว`, `Removed ${c.name} from the canvas`), () => undo());
  };
  const toggleLink = (p: string, k: string) => {
    const had = lay.links.some((l) => l.p === p && l.k === k);
    commit({ ...lay, links: wfToggleLink(lay.links, p, k) });
    if (had) toast.undo(t("เลิกผูกคนกับขั้นนี้แล้ว", "Unlinked this person from the step"), () => undo());
  };
  const patchLink = (id: string, fn: (l: WfLink) => WfLink | null) => {
    const links = lay.links.map((l) => (`${l.p}>${l.k}` === id ? fn(l) : l)).filter(Boolean) as WfLink[];
    commit({ ...lay, links });
  };
  const autoCrew = () => {
    if (!people) return;
    const base = Math.max(nodesBottom, ...zoneRects.map((r) => r.y + r.h));
    // วางเป็นแถวทีมใต้ผัง (ตรงคอลัมน์ของกล่องที่ถืองานมากสุด)
    const next = wfAutoCrew(lay, people, (k) => ({ x: posOf(k).x, y: base + 70 - WF_BOX.h - 40 }));
    if (next.crew.length === lay.crew.length) { toast.info(t("ทุกคนที่ถืองานอยู่บนแคนวาสแล้ว", "Everyone holding work is already on the canvas")); return; }
    commit(next);
    toast.undo(t(`วางทีม ${next.crew.length - lay.crew.length} คน + ผูกขั้นที่ถืองานมากสุดให้แล้ว`, `Placed ${next.crew.length - lay.crew.length} people and linked their main step`), () => undo());
  };

  // ── การ์ดแผนงาน ──
  const placeCardAt = useCallback((id: string, p: WfPoint) => {
    const x = Math.round(clampW(p.x - WF_CARD.w / 2)), y = Math.round(clampW(p.y - WF_CARD.h / 2));
    const has = lay.cards.some((c) => c.id === id);
    commit({ ...lay, cards: has ? lay.cards.map((c) => (c.id === id ? { ...c, x, y } : c)) : [...lay.cards, { id, x, y }] });
    const hitP = crewAtPoint(p);
    if (hitP) { if (cardById.get(id)?.who !== hitP.id) onCardAssign?.(id, hitP.id); return; }
    const k = wfNearestBox({ x, y }, allPos);
    if (k && cardById.get(id)?.step !== k) onCardStep?.(id, k);
  }, [lay, commit, crewAtPoint, allPos, cardById, onCardStep, onCardAssign]);
  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = {
      placeCard: (id) => {
        // ผูกขั้นอยู่แล้ว = วางใต้กล่องนั้น (เรียงลงมา) · ไม่งั้นกลางจอ
        const step = cardById.get(id)?.step, b = step ? allPos[step] : null;
        const n = b ? lay.cards.filter((c) => c.id !== id && cardById.get(c.id)?.step === step).length : 0;
        placeCardAt(id, b ? { x: b.x + WF_BOX.w / 2 + 16, y: b.y + WF_BOX.h + 120 + n * 62 } : centerWorld());
      },
      placeRule: (pid) => placeRule(pid),
    };
    return () => { apiRef.current = null; };
  });
  // ── การ์ดกฎ ──
  /** จุดกลางลูกศร a→b (ที่วางการ์ดอัตโนมัติบนเส้น) */
  const edgeMid = (e: { a: string; b: string } | null | undefined): WfPoint | null => {
    if (!e || !allPos[e.a] || !allPos[e.b]) return null;
    const p = paths.find((x) => x.e.a === e.a && x.e.b === e.b);
    return p ? { x: p.lx, y: p.ly } : null;
  };
  /** วางการ์ดกฎที่จุด p (พิกัดแคนวาส = จุดกลางการ์ด) · อัตโนมัติใกล้ลูกศรของกฎ ≤ 80 = ติดบนเส้น */
  const dropRule = (pid: string, p: WfPoint) => {
    const r = ruleById.get(pid); if (!r || !canEdit) return;
    const m = r.kind === "auto" ? edgeMid(r.edge) : null;
    const onEdge = !!m && Math.hypot(m.x - p.x, m.y - p.y) <= 80;
    const pin: WfPin = { id: pid, x: Math.round(clampW(p.x - WF_PIN.w / 2)), y: Math.round(clampW(p.y - WF_PIN.h / 2)), ...(onEdge ? { edge: true as const } : {}) };
    const has = lay.pins.some((x) => x.id === pid);
    commit({ ...lay, pins: has ? lay.pins.map((x) => (x.id === pid ? pin : x)) : [...lay.pins, pin] });
    if (r.kind === "alert" ? !layers.alert : !layers.auto) setLayers({ ...layers, [r.kind]: true });
  };
  const placeRule = (pid: string) => {
    const r = ruleById.get(pid); if (!r) return;
    const cur = lay.pins.find((x) => x.id === pid);
    if (cur) {
      // อยู่แล้ว = เลื่อนจอไปหา
      const c = cur.edge ? edgeMid(r.edge) ?? { x: cur.x, y: cur.y } : { x: cur.x + WF_PIN.w / 2, y: cur.y + WF_PIN.h / 2 };
      setView((v) => ({ ...v, x: size.w / 2 - c.x * v.s, y: size.h / 2 - c.y * v.s }));
      if (r.kind === "alert" ? !layers.alert : !layers.auto) setLayers({ ...layers, [r.kind]: true });
      return;
    }
    const m = r.kind === "auto" ? edgeMid(r.edge) : null;
    if (m) { dropRule(pid, m); return; }
    const k = r.boxes[0], b = k ? allPos[k] : null;
    if (!b) { dropRule(pid, centerWorld()); return; }
    // เหนือกล่อง เรียงขึ้นไป (ไม่ทับคนถืองาน)
    const n = lay.pins.filter((x) => !x.edge && ruleById.get(x.id)?.boxes[0] === k).length;
    dropRule(pid, { x: b.x + WF_BOX.w / 2, y: b.y - 60 - n * 32 });
  };
  const removePin = (pid: string) => {
    commit({ ...lay, pins: lay.pins.filter((x) => x.id !== pid) });
    toast.undo(t("เอาการ์ดออกจากแคนวาสแล้ว (กฎยังอยู่)", "Card removed from the canvas (the rule stays)"), () => undo());
  };

  const removeCard = (id: string) => {
    commit({ ...lay, cards: lay.cards.filter((c) => c.id !== id) });
    toast.undo(t("เอาการ์ดออกจากแคนวาสแล้ว (แผนงานยังอยู่)", "Card removed from the canvas (the plan item stays)"), () => undo());
  };
  const onDrop = (e: RDE) => {
    // ลากไฟล์ .md มาวาง = เปิดหน้าต่างนำเข้า md พร้อมภาพร่าง (ข้อ 3)
    const file = draw && canEdit ? e.dataTransfer.files?.[0] : undefined;
    if (file) {
      e.preventDefault();
      if (!MD_FILE.test(file.name)) { toast.info(t("ลากมาวางได้เฉพาะไฟล์ .md / .txt", "Only .md / .txt files can be dropped here")); return; }
      void file.text().then((text) => { setGhost(null); openPanel("md"); setMdSeed({ key: Date.now(), text, name: file.name }); });
      return;
    }
    const rp = e.dataTransfer.getData("text/wf-rule");
    if (rp && canEdit && rulePins) { e.preventDefault(); dropRule(rp, toWorld(e.clientX, e.clientY)); return; }
    const id = e.dataTransfer.getData("text/plan-id");
    if (!id || !canEdit || !planCards) return;
    e.preventDefault();
    placeCardAt(id.toLowerCase(), toWorld(e.clientX, e.clientY));
  };

  // ── กรอบ ──
  const addFrame = () => {
    const c = centerWorld();
    const f: WfFrame = { id: newId("f"), x: Math.round(c.x - 260), y: Math.round(c.y - 160), w: 520, h: 320, title: t("กลุ่มใหม่", "New group"), color: "violet" };
    commit({ ...lay, frames: [...lay.frames, f] }); setEditFrame(f.id);
  };
  const patchFrame = (id: string, p: Partial<WfFrame>) => commit({ ...lay, frames: lay.frames.map((f) => (f.id === id ? { ...f, ...p } : f)) });
  const delFrame = (id: string) => {
    commit({ ...lay, frames: lay.frames.filter((f) => f.id !== id) });
    toast.undo(t("ลบกรอบแล้ว (ของข้างในยังอยู่)", "Group deleted (items inside stay)"), () => undo());
  };

  // ── การ์ดหน้าใน ERP (ข้อ 5-7) ──
  const pageById = useMemo(() => new Map(lay.pages.map((g) => [g.id, g])), [lay.pages]);
  const addPages = (list: { href: string; label: string; icon: string | null }[]) => {
    setPagePick(false);
    const fresh = list.filter((x) => !lay.pages.some((g) => wfPagePath(g.href) === wfPagePath(x.href))).slice(0, Math.max(0, WF_PAGE_MAX - lay.pages.length));
    if (!fresh.length) { toast.info(t("หน้านี้อยู่บนแคนวาสแล้ว", "That page is already on the canvas")); return; }
    const c = centerWorld();
    const add: WfPage[] = fresh.map((x, i) => ({ id: newId("p"), href: x.href, label: x.label.slice(0, 60), ...(x.icon && /^(i|a|c|img):/.test(x.icon) ? { icon: x.icon } : {}), x: Math.round(c.x - WF_PAGE.w / 2 + (i % 3) * 196), y: Math.round(c.y - WF_PAGE.h / 2 + Math.floor(i / 3) * 70) }));
    commit({ ...lay, pages: [...lay.pages, ...add] });
    if (add.length === 1) setSelPage(add[0].id);
  };
  const patchPage = (id: string, p: Partial<WfPage>) => commit({ ...lay, pages: lay.pages.map((g) => (g.id === id ? { ...g, ...p } : g)) });
  const delPage = (id: string) => {
    const g = pageById.get(id); if (!g) return;
    const ref = wfPageRef(id);
    commit({ ...lay, flow: wfDropRefs(lay.flow, [wfPageEnd(id)]), pages: lay.pages.filter((x) => x.id !== id), plinks: lay.plinks.filter((l) => l.a !== ref && l.b !== ref), poff: lay.poff.filter((o) => !o.startsWith(`${id}>`)) });
    setSelPage(null);
    toast.undo(t(`เอาหน้า “${g.label}” ออกจากแคนวาสแล้ว`, `Removed “${g.label}” from the canvas`), () => undo());
  };
  /** ปลายเส้น: "page:<id>" หรือ key กล่อง → จุดกลาง */
  const refAt = (ref: string): WfPoint | null => {
    if (ref.startsWith("page:")) { const g = pageById.get(ref.slice(5)); if (!g) return null; const p = pageAt(g); return { x: p.x + WF_PAGE.w / 2, y: p.y + WF_PAGE.h / 2 }; }
    return allPos[ref] ? center(ref) : null;
  };
  const refName = (ref: string) => (ref.startsWith("page:") ? pageById.get(ref.slice(5))?.label ?? "" : nodes.find((n) => n.key === ref)?.label ?? ref);

  // ── เส้นที่เลือก: ลบ ──
  const removeLinkLine = (id: string) => {
    setSelLink(null);
    if (id.startsWith("pa:")) {   // เส้นอัตโนมัติ → ซ่อน (คืนได้ในแผงหน้า / ย้อนกลับ)
      commit({ ...lay, poff: [...lay.poff, id.slice(3)] });
      toast.undo(t("ซ่อนเส้นนี้แล้ว", "Line hidden"), () => undo());
      return;
    }
    if (id.startsWith("pm:")) {
      const [a, b] = id.slice(3).split("~");
      commit({ ...lay, plinks: lay.plinks.filter((l) => !((l.a === a && l.b === b) || (l.a === b && l.b === a))) });
      toast.undo(t("ลบเส้นแล้ว", "Line removed"), () => undo());
      return;
    }
    if (id.startsWith("s:")) { onCardStep?.(id.slice(2), null); return; }
    if (id.startsWith("a:")) { onCardAssign?.(id.slice(2), null); return; }
    patchLink(id, () => null);
    toast.undo(t("ลบเส้นรับผิดชอบแล้ว", "Link removed"), () => undo());
  };

  // ปุ่มลัด: ย้อนกลับ · ลบเส้นที่เลือก · Esc ยกเลิก · Space ค้าง (ชี้อยู่บนแคนวาส) = มือจับ
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && hover.current) { e.preventDefault(); if (!space) setSpace(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") { e.preventDefault(); redo(); }
      else if (e.key === "Escape") { setSelSt(null); setAskLink(null); setNewSt(null); setSelLink(null); setLinkEnd(null); setAdding(false); setSelPage(null); setArrowFrom(null); setPop(null); pickOnly(null); setMulti(new Set()); setEditEdge(null); if (tool === "arrow" || tool === "pen") setTool("select"); }
      else if ((e.key === "Delete" || e.key === "Backspace") && canEdit && draw && multi.size) { e.preventDefault(); delMulti(); }
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyA" && draw && canEdit && hover.current) { e.preventDefault(); selectAll(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selLink && canEdit) { e.preventDefault(); removeLinkLine(selLink); }
      else if ((e.key === "Delete" || e.key === "Backspace") && canEdit && (selFlow || selEdge || selInk)) { e.preventDefault(); if (selFlow) delFlow(selFlow); else if (selEdge) delEdge(selEdge); else if (selInk) delInk(selInk); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selSt && onTransitionDelete && edges.some((x) => `${x.a}>${x.b}` === selSt && x.allowed)) { e.preventDefault(); delSt(selSt); }
      else if ((e.key === "Delete" || e.key === "Backspace") && draw && boxOn && sel && hover.current && onStatusDelete && !selFlow && !selEdge && !selInk) { e.preventDefault(); onStatusDelete(sel); }
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyC" && (selFlow || multi.size) && draw) copySel();
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyC" && draw && boxOn && sel && hover.current && onStatusAdd) {
        // คัดลอกกล่องสถานะ → Ctrl+V = เพิ่มสถานะใหม่ชื่อเดียวกัน (สำเนา)
        void navigator.clipboard?.writeText(`wf-status:${sel}`).then(() => toast.info(t("คัดลอกกล่องสถานะแล้ว — กด Ctrl+V เพื่อเพิ่มสถานะใหม่จากกล่องนี้", "Step copied — press Ctrl+V to add a new step from it"))).catch(() => {});
      }
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyD" && selFlow && canEdit) { e.preventDefault(); dupFlow(selFlow); }
    };
    const onUp = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    const onBlur = () => setSpace(false);
    // Ctrl+V บนแคนวาส = วาง (ข้อความ / ของที่คัดลอกจากแคนวาส)
    const onPaste = (e: ClipboardEvent) => {
      if (!draw || !canEdit || !hover.current || isTypingTarget(e.target as HTMLElement | null)) return;
      const txt = e.clipboardData?.getData("text/plain") ?? "";
      const stCopy = /^wf-status:([a-z0-9_-]{1,60})$/.exec(txt.trim());
      if (stCopy) { e.preventDefault(); const src = nodeByKey.get(stCopy[1]); if (src && onStatusAdd) setNewSt(t(`${src.label} (สำเนา)`, `${src.label} (copy)`)); return; }
      if (txt.trim()) { e.preventDefault(); pasteText(txt); }
    };
    window.addEventListener("keydown", onKey); window.addEventListener("keyup", onUp); window.addEventListener("blur", onBlur); window.addEventListener("paste", onPaste);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onUp); window.removeEventListener("blur", onBlur); window.removeEventListener("paste", onPaste); };
  });

  // ── ลาก (กล่อง · โน้ต · คน · ทางแยก · เส้นผูก · การ์ด · กรอบ · เลื่อนกระดาน) ──
  const down = (e: RPE, kind: DragKind, id: string) => {
    const middle = e.button === 1;
    if (e.button !== 0 && !middle && e.pointerType === "mouse") return;
    // เลื่อนกระดานจากพื้นหลังเท่านั้น (กดปุ่มในกล่องเครื่องมือ/ป๊อป = ไม่แย่ง)
    if (kind === "pan" && !id && e.target !== e.currentTarget && !world.current?.contains(e.target as Node)) return;
    e.stopPropagation();
    if (middle) e.preventDefault();
    if (kind === "pan" && !id) { setSelLink(null); setSelPage(null); pickOnly(null); setPop(null); setEditEdge(null); if (!e.shiftKey) setMulti(new Set()); }
    // ลากที่ว่าง (เมาส์ · เครื่องมือเลือก) = ลากคลุมเลือกหลายชิ้น · เลื่อนจอ = Space ค้าง / ปุ่มกลาง / ล้อเมาส์ / เครื่องมือมือจับ
    if (draw && canEdit && tool === "select" && kind === "pan" && !id && !middle && !space && e.pointerType === "mouse" && e.button === 0) {
      const w = toWorld(e.clientX, e.clientY);
      setMarq({ x0: w.x, y0: w.y, x1: w.x, y1: w.y, add: e.shiftKey });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      setDrag({ kind: "marq", id: "", sx: e.clientX, sy: e.clientY, ox: 0, oy: 0, moved: false });
      return;
    }
    // ✏️ ปากกา: กดค้างแล้วลาก = วาดเส้น (ที่ไหนก็ได้)
    if (draw && canEdit && tool === "pen" && !middle && !space) {
      const w = toWorld(e.clientX, e.clientY);
      setInkLive({ id: newId("k"), pts: [Math.round(w.x), Math.round(w.y)], color: penColor, w: 3 });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      setDrag({ kind: "ink", id: "", sx: e.clientX, sy: e.clientY, ox: 0, oy: 0, moved: false });
      return;
    }
    // ➜ ลูกศร: แตะต้นทาง แล้วแตะปลายทาง · แตะพื้นที่ว่าง = ยกเลิก (และลากเลื่อนได้ตามปกติ)
    if (draw && canEdit && tool === "arrow" && !middle && !space) {
      const ref = refOfDown(kind, id);
      if (ref) {
        if (!arrowFrom) setArrowFrom(ref);
        else { connect(arrowFrom, ref); setArrowFrom(null); }
        return;
      }
      setArrowFrom(null);
    }
    // 🔗 จุดเขียวข้างกล่องสถานะ: ลากไปกล่องอื่น = เส้นใหม่ (กล่องสถานะ → ถามว่าเส้นทางจริง/ลูกศรวาด)
    if (kind === "sline") {
      if (!canEdit || !draw) return;
      setLinkEnd(toWorld(e.clientX, e.clientY));
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      setDrag({ kind: "sline", id, sx: e.clientX, sy: e.clientY, ox: 0, oy: 0, moved: false });
      return;
    }
    const pick = kind === "flow" ? "flow" as const : kind === "box" ? "box" as const : kind === "crew" ? "crew" as const : kind === "card" ? "card" as const : kind === "pin" ? "pin" as const : kind === "page" ? "page" as const : undefined;
    const panning = middle || space || tool === "hand";
    const editable = canEdit && tool === "select" && !panning && kind !== "pan";
    let k: DragKind = editable ? kind : "pan";
    // ลากชิ้นที่อยู่ในกลุ่มที่เลือก (ลากคลุม) = ย้ายทั้งกลุ่ม
    const mref = multiRefOf(kind, id);
    if (draw && editable && multi.size > 1 && mref && multi.has(mref)) k = "group";
    if (k === "link" || k === "plink") setLinkEnd(toWorld(e.clientX, e.clientY));
    const zone = k === "zone" ? zones?.find((z) => z.id === id) : undefined;
    const frame = k === "frame" || k === "frameSize" ? lay.frames.find((f) => f.id === id) : undefined;
    frameInside.current = k === "frame" && frame ? {
      keys: new Set(nodes.map((n) => n.key).filter((nk) => { const p = posOf(nk); return wfInFrame(frame, p.x, p.y, WF_BOX.w, WF_BOX.h); })),
      notes: new Set(lay.notes.filter((n) => wfInFrame(frame, n.x, n.y, n.w ?? 180, 60)).map((n) => n.id)),
      crew: new Set(lay.crew.filter((c) => wfInFrame(frame, c.x, c.y, WF_CREW.w, WF_CREW.h)).map((c) => c.id)),
      cards: new Set(lay.cards.filter((c) => wfInFrame(frame, c.x, c.y, WF_CARD.w, WF_CARD.h)).map((c) => c.id)),
      pins: new Set(lay.pins.filter((c) => !c.edge && wfInFrame(frame, c.x, c.y, WF_PIN.w, WF_PIN.h)).map((c) => c.id)),
      pages: new Set(lay.pages.filter((g) => wfInFrame(frame, g.x, g.y, WF_PAGE.w, WF_PAGE.h)).map((g) => g.id)),
      flows: new Set(lay.flow.nodes.filter((n) => n.type !== "zone" && wfInFrame(frame, n.position.x, n.position.y, n.width, n.height)).map((n) => n.id)),
      ink: new Set(lay.ink.filter((s) => { const b = inkBounds(s); return wfInFrame(frame, b.x, b.y, b.w, b.h); }).map((s) => s.id)),
    } : k === "group" ? insideOfMulti(multi) : null;
    const p = k === "box" ? posOf(id) : k === "note" ? lay.notes.find((n) => n.id === id) ?? { x: 0, y: 0 }
      : k === "crew" ? crewById.get(id) ?? { x: 0, y: 0 } : k === "zone" ? (zone ? zonePos(zone) : { x: 0, y: 0 })
      : k === "card" ? lay.cards.find((c) => c.id === id) ?? { x: 0, y: 0 }
      : k === "page" ? pageById.get(id) ?? { x: 0, y: 0 }
      : k === "pin" ? pinAt(lay.pins.find((c) => c.id === id))
      : k === "flow" ? flowById.get(id)?.position ?? { x: 0, y: 0 }
      : k === "flowSize" ? (() => { const n = flowById.get(id); return n ? { x: n.width, y: n.height } : { x: 0, y: 0 }; })()

      : k === "frame" ? frame ?? { x: 0, y: 0 } : k === "frameSize" ? (frame ? { x: frame.w, y: frame.h } : { x: 0, y: 0 })
      : k === "link" || k === "plink" || k === "group" ? { x: 0, y: 0 } : { x: view.x, y: view.y };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ kind: k, id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false, pick });
  };
  const move = (e: RPE) => {
    if (!drag) return;
    if (drag.kind === "marq") { const w = toWorld(e.clientX, e.clientY); setMarq((m) => (m ? { ...m, x1: w.x, y1: w.y } : m)); return; }
    if (drag.kind === "ink") {
      const w = toWorld(e.clientX, e.clientY);
      setInkLive((s) => (s && s.pts.length < 2400 ? { ...s, pts: [...s.pts, Math.round(w.x), Math.round(w.y)] } : s));
      return;
    }
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    if (drag.kind === "pan") { setView((v) => ({ ...v, x: drag.ox + dx, y: drag.oy + dy })); return; }
    if (drag.kind === "link" || drag.kind === "plink" || drag.kind === "sline") { setLinkEnd(toWorld(e.clientX, e.clientY)); return; }
    if (drag.kind === "flowSize") {
      setLive({ id: drag.id, x: Math.round(Math.max(40, drag.ox + dx / view.s) / 4) * 4, y: Math.round(Math.max(28, drag.oy + dy / view.s) / 4) * 4 });
      return;
    }
    if (drag.kind === "frameSize") {
      setLive({ id: drag.id, x: Math.round(Math.max(160, drag.ox + dx / view.s) / 8) * 8, y: Math.round(Math.max(100, drag.oy + dy / view.s) / 8) * 8 });
      return;
    }
    setLive({ id: drag.id, x: Math.round(clampW(drag.ox + dx / view.s) / 4) * 4, y: Math.round(clampW(drag.oy + dy / view.s) / 4) * 4 });
  };
  const boxAt = (p: WfPoint) => nodes.find((n) => { const b = posOf(n.key); return p.x >= b.x && p.x <= b.x + WF_BOX.w && p.y >= b.y && p.y <= b.y + WF_BOX.h; });
  const pageAtPoint = (p: WfPoint) => lay.pages.find((g) => p.x >= g.x && p.x <= g.x + WF_PAGE.w && p.y >= g.y && p.y <= g.y + WF_PAGE.h);
  const up = (e: RPE) => {
    const d = drag; setDrag(null);
    if (!d) return;
    if (d.kind === "marq") {
      const m = marq; setMarq(null);
      if (!m || Math.abs(m.x1 - m.x0) + Math.abs(m.y1 - m.y0) < 6) return;
      const hit = marqHits({ x: Math.min(m.x0, m.x1), y: Math.min(m.y0, m.y1), w: Math.abs(m.x1 - m.x0), h: Math.abs(m.y1 - m.y0) });
      const next = new Set(m.add ? [...multi, ...hit] : hit);
      if (next.size === 1) { const only = [...next][0]; setMulti(new Set()); if (only.startsWith("f:")) pickOnly("flow", only.slice(2)); else if (only.startsWith("k:")) pickOnly("ink", only.slice(2)); else setMulti(next); }
      else setMulti(next);
      return;
    }
    if (d.kind === "ink") {
      const s = inkLive; setInkLive(null);
      if (s && s.pts.length >= 4) commit({ ...lay, ink: [...lay.ink, { ...s, pts: thinInk(s.pts) }].slice(-200) });
      return;
    }
    if (d.kind === "plink") {
      const w = toWorld(e.clientX, e.clientY), a = wfPageRef(d.id);
      const hitPage = pageAtPoint(w), n = hitPage ? null : boxAt(w);
      const b = hitPage && hitPage.id !== d.id ? wfPageRef(hitPage.id) : n ? n.key : null;
      setLinkEnd(null);
      if (!b) return;
      const auto = !b.startsWith("page:") && autoPaths.some((x) => x.page === d.id && x.key === b);
      if (auto) { if (lay.poff.includes(`${d.id}>${b}`)) commit({ ...lay, poff: lay.poff.filter((o) => o !== `${d.id}>${b}`) }); return; }
      if (!lay.plinks.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) commit({ ...lay, plinks: [...lay.plinks, { a, b }] });
      return;
    }
    if (d.kind === "sline") {
      const w = toWorld(e.clientX, e.clientY), n = boxAt(w);
      setLinkEnd(null);
      if (n && n.key !== d.id) { connect(wfBoxRef(d.id), wfBoxRef(n.key)); return; }
      const f = [...lay.flow.nodes].reverse().find((x) => x.type !== "zone" && w.x >= x.position.x && w.x <= x.position.x + x.width && w.y >= x.position.y && w.y <= x.position.y + x.height);
      if (f) connect(wfBoxRef(d.id), f.id);
      return;
    }
    if (d.kind === "link") {
      const n = boxAt(toWorld(e.clientX, e.clientY));
      setLinkEnd(null);
      if (n && !lay.links.some((l) => l.p === d.id && l.k === n.key)) commit({ ...lay, links: wfToggleLink(lay.links, d.id, n.key) });
      return;
    }
    if (!d.moved) {
      if (d.kind === "group") setMulti(new Set());
      if (d.pick === "box") {
        if (tool === "link" && canEdit && crewSel) toggleLink(crewSel, d.id);
        else if (e.shiftKey && draw) { const r = `b:${d.id}`; setMulti((m) => { const n = new Set(m); if (n.has(r)) n.delete(r); else n.add(r); return n; }); }
        else { setSelSt(null); setBoxPick(d.id); onPick(d.id); }
      } else if (d.pick === "crew") onCrewPick?.(crewSel === d.id ? null : d.id);
      else if (d.pick === "pin") onRuleOpen?.(d.id);
      else if (d.pick === "page") setSelPage((v) => (v === d.id ? null : d.id));
      else if (d.pick === "flow") pickOnly("flow", d.id);
      setLive(null); frameInside.current = null; return;
    }
    if (live && d.kind === "box") commit({ ...lay, pos: { ...lay.pos, [d.id]: { x: live.x, y: live.y } } });
    if (live && d.kind === "zone") commit({ ...lay, pos: { ...lay.pos, [zoneKey(d.id)]: { x: live.x, y: live.y } } });
    if (live && d.kind === "page") commit({ ...lay, pages: lay.pages.map((g) => (g.id === d.id ? { ...g, x: live.x, y: live.y } : g)) });
    if (live && d.kind === "note") commit({ ...lay, notes: lay.notes.map((n) => (n.id === d.id ? { ...n, x: live.x, y: live.y } : n)) });
    if (live && d.kind === "crew") commit({ ...lay, crew: lay.crew.map((c) => (c.id === d.id ? { ...c, x: live.x, y: live.y } : c)) });
    if (live && d.kind === "frameSize") patchFrame(d.id, { w: live.x, h: live.y });
    if (live && d.kind === "pin") dropRule(d.id, { x: live.x + WF_PIN.w / 2, y: live.y + WF_PIN.h / 2 });
    if (live && d.kind === "group" && frameInside.current) commit(moveGroup(frameInside.current, live.x - d.ox, live.y - d.oy));
    if (live && d.kind === "flow") patchFlow(d.id, (n) => ({ ...n, position: { x: live.x, y: live.y } }));
    if (live && d.kind === "flowSize") patchFlow(d.id, (n) => ({ ...n, width: live.x, height: live.y }));
    if (live && d.kind === "frame") {
      const next = wfMoveFrame(lay, d.id, live.x - d.ox, live.y - d.oy, nodes.map((n) => n.key), posOf);
      const inF = frameInside.current?.flows, ddx = live.x - d.ox, ddy = live.y - d.oy;
      commit(inF?.size ? { ...next, flow: { ...next.flow, nodes: next.flow.nodes.map((n) => (inF.has(n.id) ? { ...n, position: { x: n.position.x + ddx, y: n.position.y + ddy } } : n)) } } : next);
    }
    if (live && d.kind === "card") {
      const hitP = crewAtPoint({ x: live.x + WF_CARD.w / 2, y: live.y + WF_CARD.h / 2 });
      if (hitP) {
        // ทับตัวละคร = มอบหมาย (การ์ดกลับที่เดิม)
        if (cardById.get(d.id)?.who !== hitP.id) onCardAssign?.(d.id, hitP.id);
      } else {
        commit({ ...lay, cards: lay.cards.map((c) => (c.id === d.id ? { ...c, x: live.x, y: live.y } : c)) });
        const k = wfNearestBox(live, allPos);
        if (k && cardById.get(d.id)?.step !== k) onCardStep?.(d.id, k);
      }
    }
    setLive(null); frameInside.current = null;
  };
  // ระหว่างลากกรอบ: ของข้างในเลื่อนตาม (ยังไม่บันทึกจนปล่อย)
  const fOff = (drag?.kind === "frame" || drag?.kind === "group") && drag.moved && live && frameInside.current ? { dx: live.x - drag.ox, dy: live.y - drag.oy, inside: frameInside.current } : null;
  const shift = (p: WfPoint, set: keyof Inside, id: string): WfPoint => (fOff?.inside[set].has(id) ? { x: p.x + fOff.dx, y: p.y + fOff.dy } : p);
  const at = (k: string): WfPoint => (live && live.id === k && drag?.kind === "box" ? live : shift(posOf(k), "keys", k));
  const noteAt = (n: WfNote): WfPoint => (live && live.id === n.id && drag?.kind === "note" ? live : shift(n, "notes", n.id));
  const crewAt = (c: WfCrew): WfPoint => (live && live.id === c.id && drag?.kind === "crew" ? live : shift(c, "crew", c.id));
  const cardAt = (c: WfCard): WfPoint => (live && live.id === c.id && drag?.kind === "card" ? live : shift(c, "cards", c.id));
  const pageAt = (g: WfPage): WfPoint => (live && live.id === g.id && drag?.kind === "page" ? live : shift(g, "pages", g.id));
  const zoneAt = (z: WfZone): WfPoint => (live && live.id === z.id && drag?.kind === "zone" ? live : zonePos(z));
  const frameAt = (f: WfFrame): Rect => {
    if (live && live.id === f.id && drag?.kind === "frame") return { x: live.x, y: live.y, w: f.w, h: f.h };
    if (live && live.id === f.id && drag?.kind === "frameSize") return { x: f.x, y: f.y, w: live.x, h: live.y };
    return f;
  };
  const dragCardCenter = drag?.kind === "card" && drag.moved && live ? { x: live.x + WF_CARD.w / 2, y: live.y + WF_CARD.h / 2 } : null;
  const dropPerson = dragCardCenter ? crewAtPoint(dragCardCenter) ?? null : null;
  const dropStep = dragCardCenter && !dropPerson && live ? wfNearestBox(live, allPos) : null;

  // ── โน้ต ──
  const addNote = () => {
    const c = centerWorld();
    const n: WfNote = { id: newId(), x: Math.round(c.x - 80), y: Math.round(c.y - 30), text: "", color: "amber" };
    commit({ ...lay, notes: [...lay.notes, n] }); setEditNote(n.id);
  };
  const patchNote = (id: string, p: Partial<WfNote>) => commit({ ...lay, notes: lay.notes.map((n) => (n.id === id ? { ...n, ...p } : n)) });
  const delNote = (id: string) => commit({ ...lay, notes: lay.notes.filter((n) => n.id !== id), flow: wfDropRefs(lay.flow, [wfNoteRef(id)]) });

  // ── ✏️ ชั้นวาด: กล่อง · ลูกศร · ปากกา (ข้อมูลชุดเดียวกับกระดานวาดกลาง) ──
  const flowById = useMemo(() => new Map(lay.flow.nodes.map((n) => [n.id, n])), [lay.flow.nodes]);
  const pickOnly = (k: "flow" | "edge" | "ink" | null, id: string | null = null) => { setSelFlow(k === "flow" ? id : null); setSelEdge(k === "edge" ? id : null); setSelInk(k === "ink" ? id : null); setSelSt(null); setBoxPick(null); };
  // ── 🎞 เส้นสถานะ (เส้นกติกาจริง · เจ้าของเลือก 2026-12-16): กดได้ · ปรับแอนิเมชัน/ความเร็ว/สี · ลบ (ถามยืนยันที่ผู้เรียก) ──
  const pickSt = (a: string, b: string, add: boolean) => {
    if (add && draw) { const r = stRef(a, b); setMulti((m) => { const n = new Set(m); if (n.has(r)) n.delete(r); else n.add(r); return n; }); return; }
    pickOnly(null); setMulti(new Set()); setSelLink(null); setSelSt(`${a}>${b}`);
  };
  const setStStyle = (keys: string[], p: WfEdgeStyle) => {
    const est = { ...(lay.est ?? {}) };
    for (const k of keys) { const next: WfEdgeStyle = { ...est[k], ...p }; for (const f of Object.keys(next) as (keyof WfEdgeStyle)[]) if (next[f] === undefined) delete next[f]; if (Object.keys(next).length) est[k] = next; else delete est[k]; }
    commit({ ...lay, est });
  };
  const delSt = (k: string) => { const [a, b] = k.split(">"); if (a && b && onTransitionDelete) { setSelSt(null); onTransitionDelete(a, b); } };
  const setFlow = (flow: FlowScene) => commit({ ...lay, flow });
  const addFlow = (kind: FlowKind, data?: Partial<FlowSceneNode["data"]>, p?: WfPoint, edit = false) => {
    if (lay.flow.nodes.length >= WF_FLOW_MAX_NODES) { toast.error(t(`วางได้สูงสุด ${WF_FLOW_MAX_NODES} ชิ้นต่อแคนวาส`, `Up to ${WF_FLOW_MAX_NODES} items per canvas`)); return; }
    const n = makeFlowNode(kind, p ?? centerWorld(), t, data);
    setFlow({ ...lay.flow, nodes: [...lay.flow.nodes, n] });
    pickOnly("flow", n.id); setTool("select"); setPop(null);
    if (edit) setEditFlow(n.id);
  };
  const patchFlow = (id: string, fn: (n: FlowSceneNode) => FlowSceneNode) => setFlow({ ...lay.flow, nodes: lay.flow.nodes.map((n) => (n.id === id ? fn(n) : n)) });
  const delFlow = (id: string) => {
    const n = flowById.get(id); if (!n) return;
    setFlow(wfDropRefs(lay.flow, [id])); pickOnly(null); setEditFlow(null);
    toast.undo(t(`ลบ “${n.data.label || FLOW_KIND_META[n.type].th}” แล้ว`, `Deleted “${n.data.label || FLOW_KIND_META[n.type].en}”`), () => undo());
  };
  const dupFlow = (id: string) => {
    const n = flowById.get(id); if (!n || lay.flow.nodes.length >= WF_FLOW_MAX_NODES) return;
    const c = { ...n, id: newFlowId("n"), position: { x: n.position.x + 40, y: n.position.y + 40 }, data: { ...n.data, ...(n.data.items ? { items: n.data.items.map((i) => ({ ...i, id: newFlowId("n") })) } : {}) } };
    setFlow({ ...lay.flow, nodes: [...lay.flow.nodes, c] }); pickOnly("flow", c.id);
  };
  const saveFlowEdit = (id: string, p: { label: string; items?: string; exts?: string[]; path?: string; num?: boolean }) => {
    setEditFlow(null);
    patchFlow(id, (n) => {
      const data = { ...n.data, label: p.label };
      if (p.items !== undefined) data.items = cleanTodos(textToItems(p.items, n.data.items ?? [], () => newFlowId("n")));
      if (p.exts) { if (p.exts.length) data.exts = p.exts; else delete data.exts; }
      if (p.path !== undefined) { if (p.path) data.path = p.path; else delete data.path; }
      if (p.num !== undefined) { if (p.num) data.num = true; else delete data.num; }
      return { ...n, data };
    });
  };
  const tickFlow = (id: string, item: string, done: boolean) => patchFlow(id, (n) => ({ ...n, data: { ...n.data, items: toggleTodo(n.data.items ?? [], item, done, "") } }));
  // ลูกศร: แตะต้นทาง แล้วแตะปลายทาง (กล่องสถานะ · โน้ต · การ์ดหน้า · ของในชั้นวาด)
  const kindOfRef = (ref: string): FlowKind | undefined => flowById.get(ref)?.type;
  const connect = (a: string, b: string, ask = true) => {
    if (a === b) return;
    // กล่องสถานะ → กล่องสถานะ (คนมีสิทธิ์): ถามก่อนว่าเป็นเส้นทางจริง หรือแค่ลูกศรวาด
    const ea = wfEndOf(a), eb = wfEndOf(b);
    if (ask && onTransitionAdd && ea.kind === "box" && eb.kind === "box") {
      if (edges.some((x) => x.a === ea.key && x.b === eb.key && x.allowed)) { toast.info(t("2 ขั้นนี้มีเส้นทางจริงอยู่แล้ว", "These steps are already connected")); return; }
      setAskLink({ a: ea.key, b: eb.key }); return;
    }
    if (wfHasArrow(lay.flow.edges, a, b)) { toast.info(t("2 อย่างนี้มีลูกศรต่อกันอยู่แล้ว", "These two are already connected")); return; }
    if (lay.flow.edges.length >= WF_FLOW_MAX_EDGES) { toast.error(t("ลูกศรเต็มแล้ว", "Too many arrows")); return; }
    const label = autoEdgeLabel(kindOfRef(a), lay.flow.edges.filter((e) => e.source === a).map((e) => e.label), t);
    const e = { id: newFlowId("e"), source: a, target: b, sourceHandle: null, targetHandle: null, label, ...(arrowShape !== "step" ? { shape: arrowShape } : {}) };
    setFlow({ ...lay.flow, edges: [...lay.flow.edges, e] });
    pickOnly("edge", e.id);
  };
  const patchEdge = (id: string, p: Partial<FlowScene["edges"][number]>) => setFlow({ ...lay.flow, edges: lay.flow.edges.map((e) => (e.id === id ? { ...e, ...p } : e)) });
  const setEdgeShape = (id: string, s: ArrowShape) => setFlow({ ...lay.flow, edges: lay.flow.edges.map((e) => { if (e.id !== id) return e; const { shape: _old, ...rest } = e; void _old; return s === "step" ? rest : { ...rest, shape: s }; }) });
  const delEdge = (id: string) => { setFlow({ ...lay.flow, edges: lay.flow.edges.filter((e) => e.id !== id) }); pickOnly(null); toast.undo(t("ลบลูกศรแล้ว", "Arrow deleted"), () => undo()); };
  const delInk = (id: string) => { commit({ ...lay, ink: lay.ink.filter((s) => s.id !== id) }); pickOnly(null); toast.undo(t("ลบเส้นปากกาแล้ว", "Pen line deleted"), () => undo()); };
  const flowAt = (n: FlowSceneNode): WfPoint => (live && live.id === n.id && drag?.kind === "flow" ? live : shift(n.position, "flows", n.id));
  const flowSize = (n: FlowSceneNode) => (live && live.id === n.id && drag?.kind === "flowSize" ? { w: live.x, h: live.y } : { w: n.width, h: n.height });
  /** ปลายลูกศร → กรอบของสิ่งนั้น (ตามที่ลากอยู่) */
  const rectOf = (ref: string, scene: FlowScene = lay.flow): Rect | null => {
    const r = wfEndOf(ref);
    if (r.kind === "flow") { const n = scene.nodes.find((x) => x.id === r.id); if (!n) return null; const p = scene === lay.flow ? flowAt(n) : n.position, z = scene === lay.flow ? flowSize(n) : { w: n.width, h: n.height }; return { x: p.x, y: p.y, ...z }; }
    if (r.kind === "box") return allPos[r.key] ? { ...at(r.key), ...WF_BOX } : null;
    if (r.kind === "note") { const n = lay.notes.find((x) => x.id === r.id); return n ? { ...noteAt(n), w: n.w ?? 180, h: 60 } : null; }
    const g = pageById.get(r.id); return g ? { ...pageAt(g), ...WF_PAGE } : null;
  };
  const refOfDown = (kind: DragKind, id: string): string | null =>
    kind === "box" ? wfBoxRef(id) : kind === "note" ? wfNoteRef(id) : kind === "page" ? wfPageEnd(id) : kind === "flow" || kind === "flowSize" ? id : null;
  // คัดลอก / วาง
  const pasteText = (text: string) => {
    const c = centerWorld();
    const r = wfParseClip(text, { x: c.x - 80, y: c.y - 40 }, () => newFlowId("n"));
    if (!r) return;
    if ("scene" in r) {
      const room = WF_FLOW_MAX_NODES - lay.flow.nodes.length;
      const nodes = r.scene.nodes.slice(0, Math.max(0, room)), ids = new Set(nodes.map((n) => n.id));
      if (!nodes.length) { toast.error(t("แคนวาสเต็มแล้ว", "The canvas is full")); return; }
      setFlow({ ...lay.flow, nodes: [...lay.flow.nodes, ...nodes], edges: [...lay.flow.edges, ...r.scene.edges.filter((e) => ids.has(e.source) && ids.has(e.target))] });
      pickOnly("flow", nodes[0].id);
      return;
    }
    if (r.lines.length > 1) addFlow("bullet", { label: t("รายการ", "List"), items: r.lines.map((x) => ({ id: newFlowId("n"), text: x.slice(0, 300) })) });
    else addFlow("text", { label: r.text });
  };
  const pasteFromClipboard = () => {
    if (!navigator.clipboard?.readText) { toast.info(t("กด Ctrl+V บนแคนวาสเพื่อวาง", "Press Ctrl+V on the canvas to paste")); return; }
    navigator.clipboard.readText().then(pasteText).catch(() => toast.info(t("เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด — กด Ctrl+V บนแคนวาสแทน", "The browser blocked the clipboard — press Ctrl+V on the canvas instead")));
  };
  const copySel = () => {
    const ids = multi.size ? [...multi].filter((r) => r.startsWith("f:")).map((r) => r.slice(2)) : selFlow ? [selFlow] : [];
    if (!ids.length) return;
    void navigator.clipboard?.writeText(wfClipOf(lay.flow, ids)).then(() => toast.success(t("คัดลอกแล้ว — กด Ctrl+V เพื่อวาง", "Copied — press Ctrl+V to paste")));
  };
  // 🎤 สั่งด้วยเสียง / 📄 นำเข้า md (ข้อ 3, 4) — ตัวกลางของกระดานวาด: ดูภาพร่างเส้นประก่อน แล้วกด "ใส่ลงกระดาน"
  const [bm, setBm] = useState<BoardMods | null>(null);
  const openPanel = (p: "voice" | "md" | null) => {
    setPanel(p); setGhost(null);
    if (p && !bm) loadBoardMods().then(setBm).catch(() => { boardModsP = null; setPanel(null); toast.error(t("โหลดเครื่องมือไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the tool — please try again")); });
  };
  // แผงเสียง/md แสดงเมื่อโหลด bm แล้วเท่านั้น
  const boardGet = useCallback(() => (bm as BoardMods).summarizeBoard(lay.flow, selFlow ? [selFlow] : []), [bm, lay.flow, selFlow]);
  const boardPreview = (ops: BoardVoiceOp[], refs: BoardRefMap) => {
    if (!bm) return { skipped: 0, empty: true };
    const result = bm.applyBoardOps(lay.flow, ops, refs, { by: "", center: centerWorld(), t });
    const empty = !result.added.length && !result.changed.length && !result.removed.length && !result.moved.length && !result.newEdges.length;
    setGhost(empty ? null : { ops, refs, result });
    return { skipped: result.skipped, empty };
  };
  const boardCancel = useCallback(() => setGhost(null), []);
  const boardApply = () => {
    if (!ghost || !canEdit || !bm) return;
    const r = bm.applyBoardOps(lay.flow, ghost.ops, ghost.refs, { by: "", center: centerWorld(), t });
    if (r.scene.nodes.length > WF_FLOW_MAX_NODES) { toast.error(t(`เกิน ${WF_FLOW_MAX_NODES} ชิ้น — ลบของเก่าบางส่วนก่อน`, `More than ${WF_FLOW_MAX_NODES} items — remove some first`)); return; }
    setFlow(r.scene); setGhost(null);
    toast.undo(bm.boardResultLine(r), () => undo(), { ms: 12000 });
  };
  // 🔍 ค้นหาบนแคนวาส (ข้อ 1)
  const hits = useMemo<WfHit[]>(() => {
    if (!q.trim()) return [];
    const all: WfHit[] = [
      ...nodes.map((n) => ({ kind: "box" as const, id: n.key, label: n.label, ...posOf(n.key), ...WF_BOX })),
      ...lay.flow.nodes.map((n) => ({ kind: "flow" as const, id: n.id, label: [n.data.label, ...(n.data.items ?? []).map((i) => i.text), n.data.path ?? ""].join(" "), ...n.position, w: n.width, h: n.height })),
      ...lay.notes.map((n) => ({ kind: "note" as const, id: n.id, label: n.text, x: n.x, y: n.y, w: n.w ?? 180, h: 60 })),
      ...lay.pages.map((g) => ({ kind: "page" as const, id: g.id, label: `${g.label} ${g.href}`, x: g.x, y: g.y, ...WF_PAGE })),
      ...lay.frames.map((f) => ({ kind: "frame" as const, id: f.id, label: f.title, x: f.x, y: f.y, w: f.w, h: 40 })),
      ...lay.crew.map((c) => ({ kind: "crew" as const, id: c.id, label: c.name, x: c.x, y: c.y, ...WF_CREW })),
    ];
    return wfSearch(q, all);
  }, [q, nodes, posOf, lay.flow.nodes, lay.notes, lay.pages, lay.frames, lay.crew]);
  const goHit = (i: number) => {
    if (!hits.length) return;
    const k = ((i % hits.length) + hits.length) % hits.length, h = hits[k];
    setHitIdx(k);
    setView((v) => { const s = Math.max(v.s, 0.8); return { s, x: size.w / 2 - (h.x + h.w / 2) * s, y: size.h / 2 - (h.y + h.h / 2) * s }; });
    setFlash(`${h.kind}:${h.id}`);
    if (h.kind === "flow") pickOnly("flow", h.id);
  };
  useEffect(() => { setHitIdx(0); }, [q]);
  useEffect(() => { if (!flash) return; const tm = setTimeout(() => setFlash(null), 1800); return () => clearTimeout(tm); }, [flash]);
  const flashRect = flash ? hits.find((h) => `${h.kind}:${h.id}` === flash) ?? null : null;

  // ── เลือกหลายชิ้น (ลากคลุม) · ย้ายกลุ่ม · ลบกลุ่ม ──
  const multiRefOf = (kind: DragKind, id: string): string | null =>
    kind === "flow" ? `f:${id}` : kind === "ink" && id ? `k:${id}` : kind === "box" ? `b:${id}` : kind === "note" ? `n:${id}` : kind === "page" ? `p:${id}` : kind === "crew" ? `c:${id}` : null;
  const hitRect = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const marqHits = (r: Rect): string[] => [
    ...lay.flow.nodes.filter((n) => hitRect(r, { x: n.position.x, y: n.position.y, w: n.width, h: n.height })).map((n) => `f:${n.id}`),
    ...nodes.filter((n) => hitRect(r, { ...posOf(n.key), ...WF_BOX })).map((n) => `b:${n.key}`),
    ...lay.notes.filter((n) => hitRect(r, { x: n.x, y: n.y, w: n.w ?? 180, h: 60 })).map((n) => `n:${n.id}`),
    ...lay.pages.filter((g) => hitRect(r, { x: g.x, y: g.y, ...WF_PAGE })).map((g) => `p:${g.id}`),
    ...lay.ink.filter((s) => hitRect(r, inkBounds(s))).map((s) => `k:${s.id}`),
    ...lay.crew.filter((c) => hitRect(r, { x: c.x, y: c.y, ...WF_CREW })).map((c) => `c:${c.id}`),
  ];
  const insideOfMulti = (m: Set<string>): Inside => {
    const of = (pre: string) => new Set([...m].filter((x) => x.startsWith(pre)).map((x) => x.slice(2)));
    return { keys: of("b:"), notes: of("n:"), crew: of("c:"), cards: new Set(), pins: new Set(), pages: of("p:"), flows: of("f:"), ink: of("k:") };
  };
  const moveGroup = (ins: Inside, dx: number, dy: number): WfLayout => {
    const pos = { ...lay.pos };
    for (const k of ins.keys) { const p = posOf(k); pos[k] = { x: p.x + dx, y: p.y + dy }; }
    return {
      ...lay, pos,
      notes: lay.notes.map((n) => (ins.notes.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
      crew: lay.crew.map((c) => (ins.crew.has(c.id) ? { ...c, x: c.x + dx, y: c.y + dy } : c)),
      pages: lay.pages.map((g) => (ins.pages.has(g.id) ? { ...g, x: g.x + dx, y: g.y + dy } : g)),
      flow: { ...lay.flow, nodes: lay.flow.nodes.map((n) => (ins.flows.has(n.id) ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n)) },
      ink: lay.ink.map((s) => (ins.ink.has(s.id) ? { ...s, pts: s.pts.map((v, i) => v + (i % 2 ? dy : dx)) } : s)),
    };
  };
  const delMulti = () => {
    const ins = insideOfMulti(multi);
    const n = ins.flows.size + ins.notes.size + ins.pages.size + ins.ink.size;
    if (!n) { toast.info(t("ของจริงในระบบ (กล่องสถานะ · เส้นทางจริง) ลบทีละอัน — กดเลือกอันเดียวแล้วกด Delete", "Real system items (steps · real routes) are deleted one at a time — pick one, then press Delete")); return; }
    const pageRefs = new Set([...ins.pages].map((id) => wfPageRef(id)));
    commit({
      ...lay,
      flow: wfDropRefs(lay.flow, [...ins.flows, ...[...ins.notes].map(wfNoteRef), ...[...ins.pages].map(wfPageEnd)]),
      notes: lay.notes.filter((x) => !ins.notes.has(x.id)),
      pages: lay.pages.filter((x) => !ins.pages.has(x.id)),
      plinks: lay.plinks.filter((l) => !pageRefs.has(l.a) && !pageRefs.has(l.b)),
      poff: lay.poff.filter((o) => !ins.pages.has(o.split(">")[0])),
      ink: lay.ink.filter((x) => !ins.ink.has(x.id)),
      fx: Object.fromEntries(Object.entries(lay.fx).filter(([k]) => !multi.has(k))),
    });
    setMulti(new Set()); pickOnly(null);
    toast.undo(t(`ลบ ${n} ชิ้นแล้ว`, `Deleted ${n} items`), () => undo());
  };
  const selectAll = () => { pickOnly(null); setMulti(new Set(marqHits({ x: -WF_LIMIT, y: -WF_LIMIT, w: WF_LIMIT * 2, h: WF_LIMIT * 2 }))); };

  // ── แอนิเมชันรายชิ้น + ลูกศรวิ่ง ──
  const setFx = (refs: string[], v: WfFx | null) => {
    const fx = { ...lay.fx };
    for (const r of refs) { if (!/^[bfnp]:/.test(r)) continue; if (v) fx[r] = v; else delete fx[r]; }
    commit({ ...lay, fx });
  };
  const fxCls = (ref: string) => (fxOn && lay.fx[ref] ? `wf-fx-${lay.fx[ref]}` : "");
  const nodeByKey = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);
  const edgeRuns = (e: FlowScene["edges"][number]) => {
    if (!fxOn) return false;
    if (e.anim) return e.anim === "on";
    if (lay.edef?.draw) return lay.edef.draw === "on";
    // อัตโนมัติ (ข้อ 6): วิ่งเมื่อขั้นปลายทางมีงานอยู่
    const r = wfEndOf(e.target);
    return r.kind === "box" && (nodeByKey.get(r.key)?.count ?? 0) > 0;
  };
  const inMulti = (ref: string) => multi.has(ref);

  // ── เมนูคลิกขวา (ของกลาง useContextMenu · มือถือ = กดค้าง) ──
  const EDGE_COLORS = ["#64748b", "#7c3aed", "#2563eb", "#059669", "#d97706", "#e11d48"];
  const fxMenu = (refs: string[]): ContextMenuItem => {
    const cur = refs.length === 1 ? lay.fx[refs[0]] : undefined;
    return { key: "fx", type: "submenu", icon: "i:sparkles", label: t("แอนิเมชัน", "Animation"), items: [
      { key: "fx-none", type: "radio", checked: !cur, label: t("ไม่มี", "None"), onSelect: () => setFx(refs, null) },
      ...WF_FX.map((f): ContextMenuItem => ({ key: `fx-${f}`, type: "radio", checked: cur === f, label: t(WF_FX_META[f].th, WF_FX_META[f].en), onSelect: () => setFx(refs, f) })),
    ] };
  };
  const colorMenu = (cur: FlowColor | undefined, set: (c: FlowColor) => void): ContextMenuItem => ({ key: "color", type: "submenu", icon: "i:palette", label: t("สี", "Colour"),
    items: FLOW_COLORS.map((c): ContextMenuItem => ({ key: `c-${c}`, type: "radio", checked: cur === c, label: t(FLOW_PALETTE[c].th, FLOW_PALETTE[c].en), onSelect: () => set(c) })) });
  const edgeAnimMenu = (ids: string[]): ContextMenuItem => {
    const cur = ids.length === 1 ? lay.flow.edges.find((e) => e.id === ids[0])?.anim : undefined;
    const set = (v: "on" | "off" | null) => setFlow({ ...lay.flow, edges: lay.flow.edges.map((e) => { if (!ids.includes(e.id)) return e; const { anim: _a, ...rest } = e; void _a; return v ? { ...rest, anim: v } : rest; }) });
    return { key: "eanim", type: "submenu", icon: "i:sparkles", label: t("แอนิเมชันเส้น", "Line animation"), items: [
      { key: "auto", type: "radio", checked: !cur, label: t("อัตโนมัติ (วิ่งเมื่อขั้นปลายทางมีงาน)", "Auto (runs when the next step has work)"), onSelect: () => set(null) },
      { key: "on", type: "radio", checked: cur === "on", label: t("วิ่งตลอด", "Always run"), onSelect: () => set("on") },
      { key: "off", type: "radio", checked: cur === "off", label: t("ไม่วิ่ง", "Don't run"), onSelect: () => set("off") },
    ] };
  };
  /** เมนูเส้นสถานะ (keys = "<จาก>><ไป>" · หลายเส้นได้) */
  const stMenu = (keys: string[]): ContextMenuItem[] => {
    const one = keys.length === 1 ? lay.est?.[keys[0]] : undefined;
    return [
      { key: "st-an", type: "submenu", icon: "i:sparkles", label: t("แอนิเมชันเส้น", "Line animation"), items: WF_EDGE_ANIMS.map((a): ContextMenuItem => ({ key: a, type: "radio", checked: one?.an === a, label: t(...ANIM_LABEL[a]), onSelect: () => setStStyle(keys, { an: a }) })) },
      { key: "st-sp", type: "submenu", icon: "i:run", label: t("ความเร็ว", "Speed"), items: WF_EDGE_SPEEDS.map((v): ContextMenuItem => ({ key: String(v), type: "radio", checked: (one?.sp ?? 1) === v, label: t(...SPEED_LABEL[v]), onSelect: () => setStStyle(keys, { sp: v }) })) },
      { key: "st-c", type: "submenu", icon: "i:palette", label: t("สีเส้น", "Line colour"), items: WF_EDGE_COLORS.map((c, i): ContextMenuItem => ({ key: c, type: "radio", checked: (one?.c ?? WF_EDGE_COLORS[0]) === c, label: [t("เทา", "Grey"), t("ม่วง", "Violet"), t("ฟ้า", "Blue"), t("เขียว", "Green"), t("ส้ม", "Amber"), t("แดง", "Red")][i], onSelect: () => setStStyle(keys, { c: i === 0 ? undefined : c }) })) },
      { key: "st-reset", icon: "i:refresh", label: t("คืนแบบเดิม", "Reset look"), onSelect: () => setStStyle(keys, { an: undefined, sp: undefined, c: undefined }) },
      ...(keys.length === 1 && onTransitionAdd && !edges.some((x) => `${x.a}>${x.b}` === keys[0] && x.allowed) ? [{ key: "st-add", icon: "i:lock", label: t("ทำเป็นเส้นทางจริง", "Make it a real route"), onSelect: () => { const [a, b] = keys[0].split(">"); onTransitionAdd(a, b); } } as ContextMenuItem] : []),
      ...(keys.length === 1 && onTransitionDelete && edges.some((x) => `${x.a}>${x.b}` === keys[0] && x.allowed) ? [{ key: "st-del", icon: "i:trash", label: t("ลบเส้นทางจริงนี้…", "Delete this real route…"), hint: "Del", danger: true, onSelect: () => delSt(keys[0]) } as ContextMenuItem] : []),
    ];
  };
  const menuFor = (ref: string | null, w: WfPoint): ContextMenuItem[] => {
    if (!draw) return [];
    const paste: ContextMenuItem = { key: "paste", icon: "i:clipboard", label: t("วาง", "Paste"), hint: "Ctrl+V", onSelect: pasteFromClipboard };
    if (!ref) return [
      ...(canEdit ? [
        { key: "add-step", icon: FLOW_KIND_META.step.icon, label: t("เพิ่มกล่องตรงนี้", "Add a box here"), onSelect: () => addFlow("step", undefined, { x: w.x - 85, y: w.y - 32 }, true) },
        { key: "add-text", icon: FLOW_KIND_META.text.icon, label: t("เพิ่มข้อความตรงนี้", "Add text here"), onSelect: () => addFlow("text", undefined, { x: w.x - 60, y: w.y - 14 }, true) },
        { key: "add-note", icon: "i:note", label: t("เพิ่มโน้ต", "Add note"), onSelect: addNote },
        paste,
        { type: "divider", key: "d1" } as ContextMenuItem,
        { key: "all", icon: "i:select-all", label: t("เลือกทั้งหมด", "Select all"), hint: "Ctrl+A", onSelect: selectAll },
      ] : []),
      { key: "fit", icon: "i:scan", label: t("พอดีจอ", "Fit to screen"), hint: "F", onSelect: fit },
    ];
    if (!canEdit) return [];
    // กลุ่มที่ลากคลุมไว้
    if (multi.size > 1 && multi.has(ref)) {
      const refs = [...multi], flows = refs.filter((r) => r.startsWith("f:")).map((r) => r.slice(2));
      const stKeys = refs.filter((r) => r.startsWith("l:")).map((r) => r.slice(2));
      return [
        { type: "section", key: "s", label: t(`เลือกอยู่ ${refs.length} ชิ้น`, `${refs.length} selected`) },
        ...(refs.some((r) => /^[bfnp]:/.test(r)) ? [fxMenu(refs.filter((r) => /^[bfnp]:/.test(r)))] : []),
        ...(stKeys.length ? stMenu(stKeys).filter((x) => x.key !== "st-del") : []),
        ...(flows.length ? [colorMenu(undefined, (c) => setFlow({ ...lay.flow, nodes: lay.flow.nodes.map((n) => (flows.includes(n.id) ? { ...n, data: { ...n.data, color: c } } : n)) }))] : []),
        ...(flows.length ? [{ key: "copy", icon: "i:copy", label: t("คัดลอก", "Copy"), hint: "Ctrl+C", onSelect: copySel }] : []),
        { key: "clear", icon: "i:x", label: t("เลิกเลือก", "Clear selection"), hint: "Esc", onSelect: () => setMulti(new Set()) },
        { key: "del", icon: "i:trash", label: t("ลบที่เลือก", "Delete selected"), hint: "Del", danger: true, onSelect: delMulti },
      ];
    }
    const [pre, id] = [ref.slice(0, 1), ref.slice(2)];
    if (pre === "f") {
      const n = flowById.get(id); if (!n) return [];
      pickOnly("flow", id);
      const setup = n.type === "file" || n.type === "folder" || n.type === "storage" || n.type === "appicon" || n.type === "bullet";
      return [
        { key: "edit", icon: "i:pencil", label: t("แก้ข้อความ", "Edit text"), hint: t("ดับเบิลคลิก", "Double-click"), onSelect: () => setEditFlow(id) },
        ...(setup ? [{ key: "setup", icon: "i:settings", label: n.type === "file" ? t("ชนิดไฟล์…", "File types…") : n.type === "folder" ? t("ที่อยู่โฟลเดอร์…", "Folder path…") : n.type === "storage" ? t("เลือกที่เก็บ…", "Pick storage…") : n.type === "appicon" ? t("เปลี่ยนไอคอนแอป…", "Change app icon…") : t("แบบรายการ…", "List style…"),
          onSelect: () => (n.type === "storage" ? setPlaceFor(id) : n.type === "appicon" ? setAppFor(id) : setSetupFor(id)) }] : []),
        ...(n.type !== "appicon" ? [colorMenu(nodeColor(n.type, n.data), (c) => patchFlow(id, (x) => ({ ...x, data: { ...x.data, color: c } })))] : []),
        fxMenu([ref]),
        { key: "arrow", icon: "i:arrows-horizontal", label: t("ลากลูกศรจากชิ้นนี้", "Draw an arrow from here"), onSelect: () => { setTool("arrow"); setArrowFrom(id); } },
        { key: "dup", icon: "i:copy", label: t("ทำซ้ำ", "Duplicate"), hint: "Ctrl+D", onSelect: () => dupFlow(id) },
        { key: "order", type: "submenu", icon: "i:stack-2", label: t("หน้า / หลัง", "Order"), items: [
          { key: "front", label: t("ไว้หน้าสุด", "Bring to front"), onSelect: () => setFlow({ ...lay.flow, nodes: [...lay.flow.nodes.filter((x) => x.id !== id), n] }) },
          { key: "back", label: t("ไว้หลังสุด", "Send to back"), onSelect: () => setFlow({ ...lay.flow, nodes: [n, ...lay.flow.nodes.filter((x) => x.id !== id)] }) },
        ] },
        { key: "del", icon: "i:trash", label: t("ลบ", "Delete"), hint: "Del", danger: true, onSelect: () => delFlow(id) },
      ];
    }
    if (pre === "e") {
      const e = lay.flow.edges.find((x) => x.id === id); if (!e) return [];
      pickOnly("edge", id);
      return [
        { key: "label", icon: "i:pencil", label: t("ใส่ข้อความบนเส้น", "Add a line label"), hint: t("ดับเบิลคลิก", "Double-click"), onSelect: () => setEditEdge(id) },
        { key: "shape", type: "submenu", icon: "i:route", label: t("แบบเส้น", "Line style"), items: (["straight", "curve", "step"] as const).map((sh): ContextMenuItem => ({ key: sh, type: "radio", checked: (e.shape ?? "step") === sh, label: sh === "straight" ? t("ตรง", "Straight") : sh === "curve" ? t("โค้ง", "Curved") : t("หักมุม", "Elbow"), onSelect: () => setEdgeShape(id, sh) })) },
        edgeAnimMenu([id]),
        { key: "ecolor", type: "submenu", icon: "i:palette", label: t("สีเส้น", "Line colour"), items: EDGE_COLORS.map((c, i): ContextMenuItem => ({ key: c, type: "radio", checked: (e.color ?? "#64748b") === c, label: [t("เทา", "Grey"), t("ม่วง", "Violet"), t("ฟ้า", "Blue"), t("เขียว", "Green"), t("ส้ม", "Amber"), t("แดง", "Red")][i], onSelect: () => patchEdge(id, i === 0 ? { color: undefined } : { color: c }) })) },
        { key: "flip", icon: "i:arrows-exchange", label: t("สลับทิศ", "Reverse"), onSelect: () => patchEdge(id, { source: e.target, target: e.source }) },
        { key: "del", icon: "i:trash", label: t("ลบลูกศร", "Delete arrow"), hint: "Del", danger: true, onSelect: () => delEdge(id) },
      ];
    }
    if (pre === "k") {
      const s = lay.ink.find((x) => x.id === id); if (!s) return [];
      pickOnly("ink", id);
      return [
        { key: "kcolor", type: "submenu", icon: "i:palette", label: t("สีเส้น", "Line colour"), items: WF_INK_COLORS.map((c, i): ContextMenuItem => ({ key: c, type: "radio", checked: s.color === c, label: `${t("สี", "Colour")} ${i + 1}`, onSelect: () => commit({ ...lay, ink: lay.ink.map((x) => (x.id === id ? { ...x, color: c } : x)) }) })) },
        { key: "del", icon: "i:trash", label: t("ลบเส้นปากกา", "Delete pen line"), hint: "Del", danger: true, onSelect: () => delInk(id) },
      ];
    }
    if (pre === "l") {
      const [a, b] = id.split(">"); if (!a || !b) return [];
      pickSt(a, b, false);
      return [{ type: "section", key: "s", label: `${nodeByKey.get(a)?.label ?? a} → ${nodeByKey.get(b)?.label ?? b}` }, ...stMenu([id])];
    }
    if (pre === "b") {
      const n = nodeByKey.get(id); if (!n) return [];
      return [
        { type: "section", key: "s", label: n.label },
        fxMenu([ref]),
        { key: "icon", icon: "i:sparkles", label: t("เปลี่ยนไอคอน…", "Change icon…"), onSelect: () => setIconFor(id) },
        { key: "arrow", icon: "i:arrows-horizontal", label: t("ลากลูกศรจากขั้นนี้", "Draw an arrow from this step"), onSelect: () => { setTool("arrow"); setArrowFrom(wfBoxRef(id)); } },
        ...(onRuleNew ? [{ key: "rule", icon: "i:bolt", label: t("อัตโนมัติ / แจ้งเตือน…", "Automation / alert…"), onSelect: () => onRuleNew(id) }] : []),
        ...(onStatusAdd ? [{ key: "copy", icon: "i:copy", label: t("คัดลอกเป็นสถานะใหม่…", "Copy as a new step…"), onSelect: () => setNewSt(t(`${n.label} (สำเนา)`, `${n.label} (copy)`)) }] : []),
        ...(onStatusDelete ? [{ key: "del", icon: "i:trash", label: t("ลบสถานะนี้…", "Delete this step…"), hint: "Del", danger: true, onSelect: () => onStatusDelete(id) } as ContextMenuItem] : []),
      ];
    }
    if (pre === "n") {
      const n = lay.notes.find((x) => x.id === id); if (!n) return [];
      return [
        { key: "edit", icon: "i:pencil", label: t("แก้โน้ต", "Edit note"), onSelect: () => setEditNote(id) },
        { key: "ncolor", type: "submenu", icon: "i:palette", label: t("สี", "Colour"), items: WF_NOTE_COLORS.map((c, i): ContextMenuItem => ({ key: c, type: "radio", checked: n.color === c, label: `${t("สี", "Colour")} ${i + 1}`, onSelect: () => patchNote(id, { color: c }) })) },
        fxMenu([ref]),
        { key: "arrow", icon: "i:arrows-horizontal", label: t("ลากลูกศรจากโน้ตนี้", "Draw an arrow from this note"), onSelect: () => { setTool("arrow"); setArrowFrom(wfNoteRef(id)); } },
        { key: "del", icon: "i:trash", label: t("ลบโน้ต", "Delete note"), danger: true, onSelect: () => { delNote(id); toast.undo(t("ลบโน้ตแล้ว", "Note deleted"), () => undo()); } },
      ];
    }
    if (pre === "p") {
      const g = pageById.get(id); if (!g) return [];
      return [
        { type: "section", key: "s", label: g.label },
        { key: "edit", icon: "i:pencil", label: t("แก้การ์ดหน้า", "Edit page card"), onSelect: () => setEditPage(id) },
        fxMenu([ref]),
        { key: "arrow", icon: "i:arrows-horizontal", label: t("ลากลูกศรจากการ์ดนี้", "Draw an arrow from this card"), onSelect: () => { setTool("arrow"); setArrowFrom(wfPageEnd(id)); } },
        { key: "del", icon: "i:trash", label: t("เอาออกจากแคนวาส", "Remove from canvas"), danger: true, onSelect: () => delPage(id) },
      ];
    }
    return [];
  };
  /** ไม่เปิดเมนูคลิกขวาของแคนวาสบนแถบเครื่องมือ / ช่องพิมพ์ / แผงลอย */
  const ctxSkip = (el: EventTarget | null) => !!(el as Element | null)?.closest?.("[data-board-toolbox],[data-wf-scroll],input,textarea,select,[role=dialog]");
  const ctxBind = ctx.bind(() => menuFor(ctxAt.current.ref, ctxAt.current.w));
  /** จำว่ากด/คลิกขวาที่ชิ้นไหน (data-wf-ref ของชิ้นที่ใกล้ที่สุด) */
  const noteCtxTarget = (e: { target: EventTarget | null; clientX: number; clientY: number }) => {
    const el = (e.target as Element | null)?.closest?.("[data-wf-ref]");
    ctxAt.current = { ref: el?.getAttribute("data-wf-ref") ?? null, w: toWorld(e.clientX, e.clientY) };
  };

  // ── เส้น ──
  const center = (k: string) => { const p = at(k); return { x: p.x + WF_BOX.w / 2, y: p.y + WF_BOX.h / 2 }; };
  const edgeOf = (a: WfPoint, b: WfPoint, cutA: number, cutB: number, bend: number) => {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const sx = a.x + (dx / L) * cutA, sy = a.y + (dy / L) * cutA, ex = b.x - (dx / L) * cutB, ey = b.y - (dy / L) * cutB;
    const mx = (sx + ex) / 2 + (-dy / L) * bend, my = (sy + ey) / 2 + (dx / L) * bend;
    return { d: `M${sx} ${sy} Q${mx} ${my} ${ex} ${ey}`, lx: (sx + 2 * mx + ex) / 4, ly: (sy + 2 * my + ey) / 4 };
  };
  const boxCut = (a: WfPoint, b: WfPoint) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1; return (Math.abs(dx) / L > Math.abs(dy) / L ? WF_BOX.w / 2 : WF_BOX.h / 2) + 6; };
  const maxN = Math.max(1, ...edges.map((e) => e.n));
  const paths = edges.filter((e) => allPos[e.a] && allPos[e.b]).map((e) => {
    const a = center(e.a), b = center(e.b), cut = boxCut(a, b);
    return { e, ...edgeOf(a, b, cut, cut, edges.some((o) => o.a === e.b && o.b === e.a) ? 22 : 0) };
  });
  const crewAnchor = (c: WfCrew) => { const p = crewAt(c); return { x: p.x + WF_CREW.w / 2, y: p.y + 34 }; };
  const linkPaths = lay.links.filter((l) => crewById.has(l.p) && allPos[l.k]).map((l) => {
    const a = crewAnchor(crewById.get(l.p)!), b = center(l.k);
    return { l, id: `${l.p}>${l.k}`, ...edgeOf(a, b, 22, boxCut(b, a), 14) };
  });
  // การ์ด → ขั้น (ฟ้า) · การ์ด → คน (ม่วง) — id "s:<การ์ด>" / "a:<การ์ด>"
  const cardPaths = shownCards.flatMap((c) => {
    const info = cardById.get(c.id)!, p = cardAt(c), cc = { x: p.x + WF_CARD.w / 2, y: p.y + WF_CARD.h / 2 };
    const out: { id: string; kind: "step" | "who"; d: string; lx: number; ly: number }[] = [];
    if (info.step && allPos[info.step]) { const b = center(info.step); out.push({ id: `s:${c.id}`, kind: "step", ...edgeOf(cc, b, 30, boxCut(b, cc), 0) }); }
    const w = info.who ? crewById.get(info.who) : null;
    if (w) { const b = crewAnchor(w); out.push({ id: `a:${c.id}`, kind: "who", ...edgeOf(cc, b, 30, 26, -10) }); }
    return out;
  });

  /** ตำแหน่งการ์ดกฎ (มุมซ้ายบน) — ติดลูกศร = กลางเส้น · กำลังลาก = ตามเมาส์ */
  const pinAt = (p?: WfPin): WfPoint => {
    if (!p) return { x: 0, y: 0 };
    if (live && drag?.kind === "pin" && live.id === p.id) return live;
    if (p.edge) { const m = edgeMid(ruleById.get(p.id)?.edge); if (m) return { x: m.x - WF_PIN.w / 2, y: m.y - WF_PIN.h / 2 }; }
    return shift(p, "pins", p.id);
  };
  // การ์ดกฎ → กล่องที่กฎพูดถึง (แจ้งเตือน = ส้ม · อัตโนมัติ = ม่วง) · ติดบนลูกศรแล้ว = ไม่ต้องมีเส้น
  const pinPaths = shownPins.flatMap((p) => {
    const r = ruleById.get(p.id)!, at = pinAt(p);
    if (p.edge && !(drag?.kind === "pin" && drag.id === p.id && drag.moved) && edgeMid(r.edge)) return [];
    const c = { x: at.x + WF_PIN.w / 2, y: at.y + WF_PIN.h / 2 };
    return r.boxes.filter((k) => allPos[k]).slice(0, 2).map((k) => { const b = center(k); return { id: `${p.id}>${k}`, kind: r.kind, on: r.on, ...edgeOf(c, b, 14, boxCut(b, c), 0) }; });
  });
  const dragPinEdge = drag?.kind === "pin" && drag.moved && live ? (() => { const r = ruleById.get(drag.id); const m = r?.kind === "auto" ? edgeMid(r.edge) : null; return m && Math.hypot(m.x - (live.x + WF_PIN.w / 2), m.y - (live.y + WF_PIN.h / 2)) <= 80 ? m : null; })() : null;
  // หน้า → กล่อง (อัตโนมัติ · ฟ้าเข้ม) · หน้า ↔ กล่อง/หน้า (ลากเอง · ม่วง) — id "pa:<หน้า>><กล่อง>" / "pm:<a>~<b>"
  const autoLinks = useMemo(() => wfPageAutoLinks(lay.pages, nodes, lay.poff), [lay.pages, nodes, lay.poff]);
  const autoPaths = autoLinks.flatMap((x) => {
    const g = pageById.get(x.page), b = allPos[x.key] ? center(x.key) : null;
    if (!g || !b) return [];
    const p = pageAt(g), a = { x: p.x + WF_PAGE.w / 2, y: p.y + WF_PAGE.h / 2 };
    return [{ id: `pa:${x.page}>${x.key}`, page: x.page, key: x.key, more: x.more, ...edgeOf(a, b, 26, boxCut(b, a), 0) }];
  });
  const manualPaths = lay.plinks.flatMap((l) => {
    const a = refAt(l.a), b = refAt(l.b);
    if (!a || !b) return [];
    const cut = (ref: string, from: WfPoint, to: WfPoint) => (ref.startsWith("page:") ? 26 : boxCut(to, from));
    return [{ id: `pm:${l.a}~${l.b}`, l, ...edgeOf(a, b, cut(l.a, b, a), cut(l.b, a, b), 12) }];
  });
  const selPageLine = selLink && (selLink.startsWith("pa:") || selLink.startsWith("pm:")) ? [...autoPaths, ...manualPaths].find((x) => x.id === selLink) ?? null : null;

  const selNode = nodes.find((n) => n.key === sel);
  // แผงแก้ไขเปิดเองเมื่อเลือกของ (ปิดด้วย × = ซ่อนจนกว่าจะเลือกอย่างอื่น)
  const selSig = multi.size ? `m:${[...multi].sort().join(",")}` : selSt ? `l:${selSt}` : selEdge ? `e:${selEdge}` : selFlow ? `f:${selFlow}` : selInk ? "" : boxOn ? `b:${sel}` : "";
  const showPanel = draw && canEdit && !adding && !askLink && newSt === null && (pop === "style" || (!pop && !!selSig && panelOff !== selSig && tool === "select" && !editFlow && !editEdge));
  // ➕ เพิ่มสถานะ (ของจริง) — ตั้งชื่อแล้ววางกลางจอ
  const submitNewSt = async () => {
    const label = (newSt ?? "").trim();
    if (!label || !onStatusAdd) return;
    const c = centerWorld();
    setNewSt(null);
    const key = await onStatusAdd(label);
    if (key) commit({ ...lay, pos: { ...lay.pos, [key]: { x: Math.round(c.x - WF_BOX.w / 2), y: Math.round(c.y - WF_BOX.h / 2) } } });
  };
  const historyTools: BoardTool[] = [
    { key: "undo", icon: "i:arrow-back-up", label: t("ย้อนกลับ", "Undo"), hint: "Ctrl+Z", disabled: !past.current.length, onClick: undo },
    { key: "redo", icon: "i:arrow-forward-up", label: t("ทำซ้ำ", "Redo"), hint: "Ctrl+Shift+Z", disabled: !future.current.length, onClick: redo },
  ];
  const navGroup: BoardToolGroup = { key: "nav", label: t("ทั่วไป", "General"), tools: [
    { key: "select", stack: "pick", icon: "i:pointer", label: canEdit ? (draw ? t("เลือก / ลากคลุมเลือกหลายชิ้น", "Select / drag to box-select") : t("เลือก / ลากจัด", "Select / arrange")) : t("เลือก", "Select"), hotkey: "V", active: tool === "select", onClick: () => setTool("select") },
    { key: "hand", stack: "pick", icon: "i:hand-stop", label: t("เลื่อนกระดาน (หรือ Space ค้าง)", "Pan (or hold Space)"), hotkey: "H", active: tool === "hand", onClick: () => setTool("hand") },
    { key: "fit", stack: "zoom", icon: "i:scan", label: t("พอดีจอ", "Fit"), hotkey: "F", onClick: fit },
    { key: "zin", stack: "zoom", icon: "i:zoom-in", label: t("ซูมเข้า", "Zoom in"), hint: "Ctrl+ลูกกลิ้ง", onClick: () => zoomBy(1.2) },
    { key: "zout", stack: "zoom", icon: "i:zoom-out", label: t("ซูมออก", "Zoom out"), onClick: () => zoomBy(1 / 1.2) },
  ] };
  const showGroup: BoardToolGroup = { key: "show", label: t("แสดง", "Show"), tools: [
    ...(stage ? [{ key: "mode", stack: "show", icon: "i:clipboard-list", label: plan ? t("โหมดวางแผน (กดเพื่อดูงานสด)", "Planning mode (click for live work)") : t("โหมดดูงานสด (กดเพื่อวางแผน)", "Live mode (click to plan)"), hotkey: "M", active: plan, onClick: () => setMode(plan ? "live" : "plan") }] : []),
    ...(!plan ? [{ key: "people", stack: "show", icon: "i:users", label: showPeople ? t("ซ่อนคนถืองาน", "Hide who holds work") : t("แสดงคนถืองาน (ตัวเต็ม)", "Show who holds work (full figure)"), hotkey: "P", active: showPeople, onClick: () => setShowPeople(!showPeople) }] : []),
    ...(rulePins ? [
      { key: "lay-alert", stack: "show", icon: "i:bell", label: layers.alert ? t("ซ่อนการ์ดแจ้งเตือน", "Hide alert cards") : t("แสดงการ์ดแจ้งเตือน", "Show alert cards"), active: layers.alert, onClick: () => setLayers({ ...layers, alert: !layers.alert }) },
      { key: "lay-auto", stack: "show", icon: "i:bolt", label: layers.auto ? t("ซ่อนการ์ดอัตโนมัติ", "Hide automation cards") : t("แสดงการ์ดอัตโนมัติ", "Show automation cards"), active: layers.auto, onClick: () => setLayers({ ...layers, auto: !layers.auto }) },
    ] : []),
    { key: "anim", stack: "show", icon: fxOn ? "i:player-pause" : "i:player-play", label: reduced ? t("ภาพเคลื่อนไหว (เครื่องปิดไว้)", "Motion (off on this device)") : t("ภาพเคลื่อนไหว", "Motion"), hotkey: "A", active: draw ? fxOn : animOn, disabled: reduced || (plan && !draw), onClick: () => setAnim((v) => !v) },
  ] };
  const crewTools: BoardTool[] = stage ? [
    { key: "crew", stack: draw ? undefined : "crew", icon: "i:user-plus", label: t("เพิ่มคนบนแคนวาส", "Add a person"), hotkey: "C", active: adding, onClick: () => setAdding((v) => !v) },
    { key: "link", stack: draw ? undefined : "crew", icon: "i:link", label: crewSel ? t("ผูกคน: แตะกล่องเพื่อผูก/เลิกผูก", "Link: tap a step to link/unlink") : t("ผูกคน (เลือกคนก่อน)", "Link (pick a person first)"), hotkey: "L", active: tool === "link", onClick: () => setTool(tool === "link" ? "select" : "link") },
    ...(people ? [{ key: "auto", stack: draw ? undefined : "crew", icon: "i:users-group", label: t("วางทีมอัตโนมัติ (คนที่ถืองาน)", "Auto-place team (people holding work)"), onClick: autoCrew }] : []),
  ] : [];

  // ✏️ แบบแผนงาน (เจ้าของเลือก 2026-12-15 รอบ 2): คน/แสดงผล/ย้อน = แถบบน · เครื่องมือวาด = แถบซ้าย (กางคอลัมน์เพิ่มตามที่จำเป็น)
  const phone = fs.phone;
  const add = (key: string, kind: FlowKind, hotkey?: string, edit = false, stack = "shape"): BoardTool => ({ key, stack, icon: FLOW_KIND_META[kind].icon, label: t(FLOW_KIND_META[kind].th, FLOW_KIND_META[kind].en), hotkey, onClick: () => addFlow(kind, undefined, undefined, edit) });
  const arrowTool = (s: ArrowShape, icon: string, th: string, en: string, hotkey?: string): BoardTool => ({ key: `arrow-${s}`, stack: "line", icon, label: t(`ลูกศร${th}`, `${en} arrow`), hotkey, active: tool === "arrow" && arrowShape === s,
    onClick: () => { if (tool === "arrow" && arrowShape === s) { setTool("select"); setArrowFrom(null); } else { setArrowShape(s); setTool("arrow"); setArrowFrom(null); pickOnly(null); } } });
  const iconTool: BoardTool = { key: "icon", stack: "sys", icon: "i:sparkles", label: selNode ? t(`ไอคอน “${selNode.label}”`, `Icon for “${selNode.label}”`) : t("ไอคอน (เลือกกล่องสถานะก่อน)", "Icon (pick a step first)"), hotkey: "I", disabled: !selNode, onClick: () => selNode && setIconFor(selNode.key) };
  const groups: BoardToolGroup[] = draw ? [
    navGroup,
    ...(canEdit ? [
      { key: "insert", label: t("เพิ่ม", "Add"), tools: [
        add("step", "step", "B", true), add("text", "text", "T", true), add("start", "start", "S", true), add("question", "question", "Q", true),
        add("storage", "storage", undefined, true, "sys"), add("file", "file", undefined, true, "sys"), add("folder", "folder", undefined, true, "sys"),
        { key: "page", stack: "sys", icon: "i:file-plus", label: t("หน้าใน ERP", "ERP page"), hotkey: "E", active: pagePick, onClick: () => setPagePick(true) },
        { key: "note", stack: "note", icon: "i:note", label: t("โน้ต", "Note"), hotkey: "N", onClick: addNote },
        add("todo", "todo", undefined, true, "note"), add("bullet", "bullet", undefined, true, "note"),
        iconTool,
        { key: "appicon", stack: "sys", icon: "i:apps", label: t("ไอคอนแอป", "App icon"), onClick: () => setAppFor("new") },
        ...(onRuleNew ? [{ key: "auto", stack: undefined, icon: "i:bolt", label: sel ? t("อัตโนมัติ / แจ้งเตือน ของขั้นที่เลือก", "Automation / alert for the picked step") : t("อัตโนมัติ / แจ้งเตือน", "Automation / alert"), onClick: () => onRuleNew(sel ?? null) }] : []),
        { key: "frame", stack: "note", icon: "i:circle-dashed", label: t("กรอบโซน", "Zone"), hotkey: "G", onClick: addFrame },
        { key: "shape", stack: "shape", icon: "i:category", label: t("รูปทรง", "Shapes"), active: pop === "shape", onClick: () => setPop(pop === "shape" ? null : "shape") },
      ] },
      { key: "lines", label: t("เส้น", "Lines"), tools: [
        arrowTool("straight", "i:arrows-horizontal", "ตรง", "Straight", "R"), arrowTool("curve", "i:vector-bezier", "โค้ง", "Curved"), arrowTool("step", "i:corner-down-right", "หักมุม", "Elbow"),
        { key: "pen", stack: "line", icon: "i:brush", label: t("ปากกาวาดเส้นอิสระ", "Freehand pen"), hotkey: "D", active: tool === "pen", onClick: () => { if (tool === "pen") { setTool("select"); setPop(null); } else { setTool("pen"); setPop("pen"); pickOnly(null); } } },
      ] },
      { key: "format", label: t("จัด", "Format"), tools: [
        { key: "style", stack: "fmt", icon: "i:palette", label: t("สไตล์ (สี · แอนิเมชัน ของที่เลือก)", "Style (colour · animation of selection)"), active: pop === "style", onClick: () => setPop(pop === "style" ? null : "style") },
        { key: "paste", stack: "fmt", icon: "i:clipboard", label: t("วาง", "Paste"), hint: "Ctrl+V", onClick: pasteFromClipboard },
      ] },
      ...(onStatusAdd ? [{ key: "status", label: t("สถานะ", "Steps"), tools: [
        { key: "status-add", icon: "i:square-plus", label: t("เพิ่มสถานะงาน (กล่องจริงในระบบ)", "Add a work step (real step in the system)"), hotkey: "K", active: newSt !== null, onClick: () => setNewSt(newSt === null ? "" : null) },
      ] }] : []),
    ] : []),
  ] : [
    navGroup,
    showGroup,
    ...(canEdit ? [{ key: "edit", label: t("แต่ง", "Decorate"), tools: [
      ...crewTools,
      ...(stage ? [{ key: "frame", stack: "add", icon: "i:layout-board", label: t("เพิ่มกรอบจัดกลุ่ม", "Add a group frame"), hotkey: "G", onClick: addFrame }] : []),
      { key: "icon", stack: "add", icon: "i:sparkles", label: selNode ? t(`ไอคอน “${selNode.label}”`, `Icon for “${selNode.label}”`) : t("ไอคอน (เลือกกล่องก่อน)", "Icon (pick a box first)"), hotkey: "I", disabled: !selNode, onClick: () => selNode && setIconFor(selNode.key) },
      { key: "note", stack: "add", icon: "i:note", label: t("เพิ่มโน้ต", "Add note"), hotkey: "N", onClick: addNote },
      { key: "page", icon: "i:file-plus", label: t("เพิ่มหน้าใน ERP", "Add an ERP page"), hotkey: "E", active: pagePick, onClick: () => setPagePick(true) },
    ] }] : []),
    ...(canEdit ? [{ key: "history", label: t("ย้อน", "History"), tools: historyTools }] : []),
  ];
  const topGroups: BoardToolGroup[] = !draw ? [] : [
    ...(canEdit && crewTools.length ? [{ key: "people", label: t("คน", "People"), tools: crewTools.map((x) => ({ ...x, stack: phone ? "crew" : undefined })) }] : []),
    showGroup,
    ...(canEdit ? [
      { key: "assist", label: t("ช่วยสร้าง", "Assist"), tools: [
        ...(voice?.enabled ? [{ key: "voice", icon: "i:microphone", label: t("สั่งด้วยเสียง", "Voice"), active: panel === "voice", onClick: () => openPanel(panel === "voice" ? null : "voice") }] : []),
        { key: "md", icon: "i:file-import", label: t("นำเข้า md", "Import md"), active: panel === "md", onClick: () => openPanel(panel === "md" ? null : "md") },
      ] },
      { key: "history", label: t("ย้อน", "History"), tools: historyTools },
    ] : []),
  ];

  const selLinkObj = selLink ? linkPaths.find((p) => p.id === selLink) : null;
  const selCardLine = selLink ? cardPaths.find((p) => p.id === selLink) : null;
  const W = WF_LIMIT * 2;
  const worldInner: ReactNode = (<>
    {lay.frames.map((f) => {
      const r = frameAt(f), c = FRAME_CLS[f.color], editing = editFrame === f.id;
      return (
        <div key={f.id} className={`group absolute rounded-2xl border-2 border-dashed ${c.box}`} style={{ left: r.x, top: r.y, width: r.w, height: r.h, pointerEvents: "none" }}>
          <div className={`absolute -top-3.5 left-3 flex max-w-[calc(100%-24px)] items-center gap-1 rounded-full border px-2.5 h-7 text-[12.5px] font-medium shadow-sm ${c.head} ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : ""}`}
            style={{ pointerEvents: "auto" }} onPointerDown={(e) => { if (!editing) down(e, "frame", f.id); else e.stopPropagation(); }} onDoubleClick={() => canEdit && setEditFrame(f.id)}>
            <Icon value="i:layout-board" size={12} />
            {editing ? (
              <input autoFocus defaultValue={f.title} maxLength={60} className="w-40 bg-transparent outline-none" placeholder={t("ชื่อกลุ่ม", "Group name")}
                onBlur={(e) => { const v = e.currentTarget.value.trim(); setEditFrame(null); if (v !== f.title) patchFrame(f.id, { title: v }); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") (e.currentTarget as HTMLInputElement).blur(); }} />
            ) : <span className="truncate">{f.title || t("ไม่มีชื่อ", "Untitled")}</span>}
            {canEdit && !editing && (
              <span className="ml-1 hidden items-center gap-0.5 group-hover:inline-flex" onPointerDown={(e) => e.stopPropagation()}>
                {WF_FRAME_COLORS.map((col) => <button key={col} type="button" aria-label={col} onClick={() => patchFrame(f.id, { color: col })} className={`h-3 w-3 rounded-full ${FRAME_CLS[col].dot} ${col === f.color ? "ring-1 ring-slate-600 ring-offset-1" : ""}`} />)}
                <button type="button" onClick={() => setEditFrame(f.id)} className="p-0.5 opacity-70 hover:opacity-100" title={t("เปลี่ยนชื่อ", "Rename")}><Icon value="i:pencil" size={11} /></button>
                <button type="button" onClick={() => delFrame(f.id)} className="p-0.5 opacity-70 hover:text-rose-600 hover:opacity-100" title={t("ลบกรอบ (ของข้างในยังอยู่)", "Delete group (items stay)")}><Icon value="i:trash" size={11} /></button>
              </span>
            )}
          </div>
          {canEdit && (
            <span className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-white bg-slate-400 opacity-0 shadow group-hover:opacity-100" style={{ pointerEvents: "auto" }}
              title={t("ลากเพื่อปรับขนาด", "Drag to resize")} onPointerDown={(e) => down(e, "frameSize", f.id)} />
          )}
        </div>
      );
    })}

    {draw && (() => {
      // ✏️ ชั้นวาด — ภาพร่าง (เสียง/md) = โชว์ฉากใหม่ทับ: ของใหม่/ย้าย = เส้นประฟ้า · ที่จะลบ = จางแดง
      const g = ghost?.result, scene = g ? g.scene : lay.flow;
      const fresh = g ? new Set([...g.added, ...g.moved, ...g.changed]) : null;
      const gone = g ? lay.flow.nodes.filter((n) => g.removed.includes(n.id)) : [];
      const ord = [...scene.nodes.filter((n) => n.type === "zone"), ...scene.nodes.filter((n) => n.type !== "zone")];
      const editable = canEdit && tool === "select" && !g;
      return (<>
        <style>{WF_FX_CSS}</style>
        {ord.map((n) => {
          const p = g ? n.position : flowAt(n), z = g ? { w: n.width, h: n.height } : flowSize(n), on = (selFlow === n.id || inMulti(`f:${n.id}`)) && !g, editing = editFlow === n.id && !g;
          return (
            <div key={n.id} data-wf-ref={`f:${n.id}`} className={`group absolute ${editable && !editing ? "cursor-grab active:cursor-grabbing" : ""} ${on ? "rounded-lg outline outline-2 outline-offset-2 outline-violet-400" : ""} ${fresh?.has(n.id) ? "rounded-lg outline-dashed outline-2 outline-offset-2 outline-blue-500" : ""} ${arrowFrom === n.id ? "rounded-lg ring-4 ring-violet-300" : ""} ${g || editing ? "" : fxCls(`f:${n.id}`)}`}
              style={{ left: p.x, top: p.y, width: z.w, height: z.h, zIndex: n.type === "zone" ? 0 : undefined }}
              onPointerDown={(e) => { if (g || editing) { e.stopPropagation(); return; } down(e, "flow", n.id); }}
              onDoubleClick={(e) => { e.stopPropagation(); if (canEdit && !g && n.type !== "appicon") { setMulti(new Set()); pickOnly("flow", n.id); setEditFlow(n.id); } else if (canEdit && !g) setAppFor(n.id); }}>
              <FlowItemView n={n} canTick={canEdit && !g} onToggle={(item, done) => tickFlow(n.id, item, done)} />
              {editing && <FlowInlineEdit n={n} onCancel={() => setEditFlow(null)} onSave={(v) => saveFlowEdit(n.id, v)} />}
              {selFlow === n.id && !g && !editing && canEdit && n.type !== "appicon" && (
                <span className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-white bg-violet-500 shadow" title={t("ลากเพื่อปรับขนาด", "Drag to resize")}
                  onPointerDown={(e) => down(e, "flowSize", n.id)} />
              )}
            </div>
          );
        })}
        {gone.map((n) => <div key={`gone-${n.id}`} className="pointer-events-none absolute rounded-lg bg-rose-100/70 outline-dashed outline-2 outline-rose-400" style={{ left: n.position.x, top: n.position.y, width: n.width, height: n.height, zIndex: 3 }} />)}
        <FlowEdgesSvg edges={scene.edges} rectOf={(r) => rectOf(r, scene)} sel={g ? null : selEdge} ghost={g ? new Set(g.newEdges) : undefined} runs={edgeRuns}
          onPick={canEdit && tool === "select" && !g ? (id, e) => { e.stopPropagation(); setMulti(new Set()); pickOnly("edge", id); } : undefined}
          onEdit={canEdit && !g ? (id) => { pickOnly("edge", id); setEditEdge(id); } : undefined} />
        <InkSvg ink={lay.ink} live={inkLive} sel={(id) => selInk === id || inMulti(`k:${id}`)} off={fOff ? { ids: fOff.inside.ink, dx: fOff.dx, dy: fOff.dy } : null}
          onPick={canEdit && tool === "select" ? (id, e) => { if (inMulti(`k:${id}`) && multi.size > 1) { down(e, "ink", id); return; } e.stopPropagation(); setMulti(new Set()); pickOnly("ink", id); } : undefined} />
        {editEdge && !g && canEdit && (() => {
          const e = lay.flow.edges.find((x) => x.id === editEdge); const a = e && rectOf(e.source), b = e && rectOf(e.target);
          if (!e || !a || !b) return null;
          const m = { x: (a.x + a.w / 2 + b.x + b.w / 2) / 2, y: (a.y + a.h / 2 + b.y + b.h / 2) / 2 };
          return (
            <div className="absolute z-20" style={{ left: m.x, top: m.y, transform: `translate(-50%, -50%) scale(${1 / view.s})` }} onPointerDown={(ev) => ev.stopPropagation()}>
              <input autoFocus defaultValue={e.label} maxLength={40} placeholder={t("ข้อความบนเส้น", "Line label")} aria-label={t("ข้อความบนเส้น", "Line label")}
                className="w-36 rounded-full border-2 border-violet-400 bg-white px-2.5 py-0.5 text-center text-[12px] shadow-md outline-none"
                onBlur={(ev) => { const v = ev.currentTarget.value.replace(/\s+/g, " ").trim(); setEditEdge(null); if (v !== e.label) patchEdge(e.id, { label: v }); }}
                onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === "Enter") ev.currentTarget.blur(); if (ev.key === "Escape") setEditEdge(null); }} />
            </div>
          );
        })()}
        {marq && <div className="pointer-events-none absolute z-30 rounded-sm border border-violet-500 bg-violet-400/10" style={{ left: Math.min(marq.x0, marq.x1), top: Math.min(marq.y0, marq.y1), width: Math.abs(marq.x1 - marq.x0), height: Math.abs(marq.y1 - marq.y0) }} />}
        {flashRect && <div className="pointer-events-none absolute z-30 animate-pulse rounded-xl ring-4 ring-amber-400" style={{ left: flashRect.x - 6, top: flashRect.y - 6, width: flashRect.w + 12, height: flashRect.h + 12 }} />}
      </>);
    })()}

    <svg className="absolute pointer-events-none" style={{ left: -WF_LIMIT, top: -WF_LIMIT, overflow: "visible" }} width={W} height={W} viewBox={`${-WF_LIMIT} ${-WF_LIMIT} ${W} ${W}`} aria-hidden="true">
      <defs>
        <marker id="wf-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#94a3b8" /></marker>
        <marker id="wf-ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#7c3aed" /></marker>
        <marker id="wf-ar3" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#10b981" /></marker>
      </defs>
      {paths.map(({ e, d, lx, ly }, i) => {
        const k = `${e.a}>${e.b}`, on = selSt === k || inMulti(stRef(e.a, e.b));
        const lit = on || sel === e.a || sel === e.b;
        const sw = (e.n && !plan ? 1.6 + (e.n / maxN) * 3 : 1.4) + (on ? 1 : 0);
        const id = `wf-p-${i}`;
        // หน้าตาที่ตั้งเอง (รายเส้น / ค่าเริ่มต้นของเส้นสถานะ) เล่นทุกโหมด · ไม่ตั้ง = แบบเดิม (วิ่งเมื่อมีงานย้าย)
        const custom = !!(lay.est?.[k] ?? lay.edef?.sys), st = wfEdgeStyleOf(lay, e.a, e.b);
        const run = custom ? fxOn && st.an !== "none" : animOn && e.n > 0;
        const base = st.c ?? (e.n ? "#94a3b8" : "#cbd5e1"), stroke = on ? "#7c3aed" : lit ? "#7c3aed" : base;
        const dur = (custom ? 2.4 : 3.6 - (e.n / maxN) * 2) / st.sp;
        return (
          <g key={k} opacity={e.allowed ? 1 : 0.7}>
            <path id={id} d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={run && st.an === "dash" ? undefined : e.n || custom ? undefined : "4 4"} markerEnd={lit ? "url(#wf-ar2)" : "url(#wf-ar)"}
              className={run && (st.an === "dash" || (!custom && e.n)) ? "wf-flow" : undefined} style={run && st.an === "dash" ? { animationDuration: `${(1.3 / st.sp).toFixed(2)}s` } : undefined} />
            {run && st.an === "dots" && Array.from({ length: custom ? 2 : Math.min(3, 1 + Math.floor((e.n / maxN) * 3)) }).map((_, j, arr) => (
              <circle key={j} r={3.5} fill={lit ? "#7c3aed" : st.c ?? "#8b5cf6"} opacity={0.85}>
                <animateMotion dur={`${dur.toFixed(2)}s`} begin={`${((j * dur) / arr.length).toFixed(2)}s`} repeatCount="indefinite"><mpath href={`#${id}`} /></animateMotion>
              </circle>
            ))}
            {/* จุดกดเส้น (กว้างกว่าเส้นจริง) — กด = เลือก · Shift+กด = เลือกหลายเส้น · คลิกขวา = เมนู */}
            {draw && canEdit && <path d={d} fill="none" stroke="transparent" strokeWidth={16} data-wf-ref={stRef(e.a, e.b)} style={{ pointerEvents: "stroke", cursor: "pointer" }}
              onPointerDown={(ev) => { if (ev.button !== 0 || tool !== "select" || space) return; ev.stopPropagation(); pickSt(e.a, e.b, ev.shiftKey); }}>
              <title>{t(`${nodeByKey.get(e.a)?.label ?? e.a} → ${nodeByKey.get(e.b)?.label ?? e.b} · กดเพื่อแก้`, `${nodeByKey.get(e.a)?.label ?? e.a} → ${nodeByKey.get(e.b)?.label ?? e.b} · click to edit`)}</title>
            </path>}
            {e.n > 0 && !plan && (<>
              <rect x={lx - 14} y={ly - 10} width={28} height={20} rx={10} fill="white" stroke={lit ? "#c4b5fd" : "#e2e8f0"} />
              <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fill={lit ? "#5b21b6" : "#475569"} fontWeight={600}>{e.n}</text>
            </>)}
          </g>
        );
      })}
      {(zones ?? []).filter((z) => allPos[z.from]).map((z) => {
        const f = at(z.from), zp = zoneAt(z), zs = zoneSize(z);
        const a = { x: f.x + WF_BOX.w / 2, y: f.y + WF_BOX.h + 4 }, b = { x: zp.x + Math.min(zs.w / 2, 90), y: zp.y - 4 };
        const mid = (a.y + b.y) / 2;
        return (
          <g key={`z-${z.id}`}>
            <path d={`M${a.x} ${a.y} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`} fill="none" stroke="#10b981" strokeWidth={1.6} strokeDasharray="5 4" markerEnd="url(#wf-ar3)" />
            {z.hint && <text x={(a.x + b.x) / 2 + 6} y={mid - 4} fontSize={11} fill="#047857">{z.hint}</text>}
          </g>
        );
      })}
      {pinPaths.map((p) => <path key={p.id} d={p.d} fill="none" stroke={p.kind === "alert" ? "#f59e0b" : "#8b5cf6"} strokeWidth={1.3} strokeDasharray="3 4" opacity={p.on ? 0.9 : 0.35} />)}
      {dragPinEdge && <circle cx={dragPinEdge.x} cy={dragPinEdge.y} r={22} fill="#ede9fe" stroke="#8b5cf6" strokeDasharray="3 3" opacity={0.8} />}
      {autoPaths.map((p) => {
        const on = selLink === p.id, lit = selPage === p.page || sel === p.key;
        return (
          <g key={p.id} opacity={selPage && !lit ? 0.3 : 1}>
            <path d={p.d} fill="none" stroke={on ? "#0369a1" : "#0ea5e9"} strokeWidth={on || lit ? 2.2 : 1.4} strokeDasharray="2 4" />
            {p.more > 0 && (<>
              <rect x={p.lx - 22} y={p.ly - 9} width={44} height={18} rx={9} fill="white" stroke="#7dd3fc" />
              <text x={p.lx} y={p.ly + 4} textAnchor="middle" fontSize={10.5} fill="#0369a1">{t(`+${p.more} ขั้น`, `+${p.more} steps`)}</text>
            </>)}
            {canEdit && (
              <path d={p.d} fill="none" stroke="transparent" strokeWidth={12} style={{ pointerEvents: "stroke", cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); setSelLink(on ? null : p.id); }}>
                <title>{t("เชื่อมอัตโนมัติ (หน้านี้ใช้ทำขั้นนี้) · กดเพื่อซ่อน", "Auto link (this page is used for this step) · click to hide")}</title>
              </path>
            )}
          </g>
        );
      })}
      {manualPaths.map((p) => {
        const on = selLink === p.id, lit = !!selPage && (p.l.a === wfPageRef(selPage) || p.l.b === wfPageRef(selPage));
        return (
          <g key={p.id} opacity={selPage && !lit ? 0.3 : 1}>
            <path d={p.d} fill="none" stroke={on ? "#6d28d9" : "#8b5cf6"} strokeWidth={on || lit ? 2.4 : 1.6} />
            {p.l.label && (<>
              <rect x={p.lx - Math.min(90, p.l.label.length * 4 + 10)} y={p.ly - 9} width={Math.min(180, p.l.label.length * 8 + 20)} height={18} rx={9} fill="white" stroke="#c4b5fd" />
              <text x={p.lx} y={p.ly + 4} textAnchor="middle" fontSize={10.5} fill="#5b21b6">{p.l.label}</text>
            </>)}
            {canEdit && (
              <path d={p.d} fill="none" stroke="transparent" strokeWidth={12} style={{ pointerEvents: "stroke", cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); setSelLink(on ? null : p.id); }}>
                <title>{t("เส้นที่ลากเอง · กดเพื่อใส่ป้าย / ลบ", "Your link · click to label / delete")}</title>
              </path>
            )}
          </g>
        );
      })}
      {drag?.kind === "plink" && linkEnd && pageById.get(drag.id) && (() => {
        const a = refAt(wfPageRef(drag.id))!;
        return <path d={`M${a.x} ${a.y} L${linkEnd.x} ${linkEnd.y}`} fill="none" stroke="#0ea5e9" strokeWidth={1.8} strokeDasharray="5 4" />;
      })()}
      {cardPaths.map((p) => {
        const on = selLink === p.id;
        return (
          <g key={p.id}>
            <path d={p.d} fill="none" stroke={p.kind === "step" ? (on ? "#0369a1" : "#38bdf8") : on ? "#6d28d9" : "#a78bfa"} strokeWidth={on ? 2.4 : 1.5} strokeDasharray="3 4" />
            {canEdit && (
              <path d={p.d} fill="none" stroke="transparent" strokeWidth={12} style={{ pointerEvents: "stroke", cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); setSelLink(on ? null : p.id); }}>
                <title>{p.kind === "step" ? t("ผูกกับขั้นนี้ · กดเพื่อเลิกผูก", "Linked to this step · click to unlink") : t("มอบหมายให้คนนี้ · กดเพื่อเลิกมอบหมาย", "Assigned to this person · click to unassign")}</title>
              </path>
            )}
          </g>
        );
      })}
      {linkPaths.map(({ l, id, d }) => {
        const mine = crewSel ? l.p === crewSel : sel ? l.k === sel : true;
        const on = selLink === id;
        return (
          <g key={id} opacity={mine ? 1 : 0.25}>
            <path d={d} fill="none" stroke={on ? "#c2410c" : "#f97316"} strokeWidth={on ? 2.6 : l.role === "backup" ? 1.4 : 1.9} strokeDasharray={l.role === "backup" ? "2 5" : "6 4"} opacity={l.role === "backup" ? 0.65 : 1} />
            <path d={d} fill="none" stroke="transparent" strokeWidth={14} style={{ pointerEvents: "stroke", cursor: "pointer" }}
              onPointerDown={(e) => { e.stopPropagation(); setSelLink(on ? null : id); }}>
              <title>{t(l.role === "backup" ? "คนรับแทน (สำรอง) · กดเพื่อแก้" : "รับผิดชอบ · กดเพื่อแก้", l.role === "backup" ? "Backup · click to edit" : "Responsible · click to edit")}</title>
            </path>
          </g>
        );
      })}
      {linkEnd && drag?.kind === "sline" && allPos[drag.id] && (() => { const a = center(drag.id); return <path d={`M${a.x} ${a.y} L${linkEnd.x} ${linkEnd.y}`} stroke="#10b981" strokeWidth={2.2} strokeDasharray="6 4" fill="none" />; })()}
      {linkEnd && drag?.kind === "link" && crewById.get(drag.id) && (() => { const a = crewAnchor(crewById.get(drag.id)!); return <path d={`M${a.x} ${a.y} L${linkEnd.x} ${linkEnd.y}`} stroke="#f97316" strokeWidth={2} strokeDasharray="6 4" fill="none" />; })()}
    </svg>

    {lay.notes.map((n) => {
      const p = noteAt(n), editing = editNote === n.id;
      return (
        <div key={n.id} data-wf-ref={`n:${n.id}`} className={`group absolute rounded-lg border px-2.5 py-2 text-[12.5px] shadow-sm ${NOTE_CLS[n.color]} ${inMulti(`n:${n.id}`) ? "outline outline-2 outline-offset-2 outline-violet-400" : ""} ${editing ? "" : fxCls(`n:${n.id}`)}`} style={{ left: p.x, top: p.y, width: n.w ?? 180, transform: lay.fx[`n:${n.id}`] && fxOn ? undefined : "rotate(-1deg)" }}
          onPointerDown={(e) => { if (!editing) down(e, "note", n.id); else e.stopPropagation(); }}
          onDoubleClick={() => canEdit && setEditNote(n.id)}>
          {editing ? (
            <textarea autoFocus defaultValue={n.text} maxLength={500} rows={3} className="w-full resize-none bg-transparent outline-none text-[12.5px]"
              placeholder={t("พิมพ์โน้ต…", "Type a note…")}
              onBlur={(e) => { const v = e.currentTarget.value; setEditNote(null); if (v !== n.text) patchNote(n.id, { text: v }); }}
              onKeyDown={(e) => { if (e.key === "Escape") (e.currentTarget as HTMLTextAreaElement).blur(); }} />
          ) : (
            <div className="whitespace-pre-wrap break-words min-h-[1.2em]">{n.text || <span className="opacity-50">{t("ดับเบิลคลิกเพื่อพิมพ์", "Double-click to type")}</span>}</div>
          )}
          {canEdit && !editing && (
            <div className="absolute -top-3 right-1 hidden group-hover:flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1 shadow-sm" onPointerDown={(e) => e.stopPropagation()}>
              {WF_NOTE_COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => patchNote(n.id, { color: c })} className={`h-3.5 w-3.5 rounded-full border ${NOTE_CLS[c]} ${c === n.color ? "ring-1 ring-slate-500" : ""}`} />)}
              <button type="button" onClick={() => setEditNote(n.id)} className="p-0.5 text-slate-500 hover:text-slate-800" title={t("แก้", "Edit")}><Icon value="i:pencil" size={11} /></button>
              <button type="button" onClick={() => delNote(n.id)} className="p-0.5 text-slate-500 hover:text-rose-600" title={t("ลบ (Ctrl+Z ย้อนได้)", "Delete (Ctrl+Z to undo)")}><Icon value="i:trash" size={11} /></button>
            </div>
          )}
        </div>
      );
    })}

    {(zones ?? []).map((z) => {
      const p = zoneAt(z), s = zoneSize(z);
      return (
        <div key={z.id} className="absolute rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/80 px-3 pb-2 pt-1.5" style={{ left: p.x, top: p.y, width: s.w, height: s.h }}>
          <div className={`flex items-center gap-1.5 text-[12px] font-medium text-emerald-900 ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : ""}`} onPointerDown={(e) => down(e, "zone", z.id)}>
            <Icon value="i:building-store" size={13} /><span className="truncate">{z.title}</span>
            {z.loading ? <span className="text-[10.5px] font-normal text-emerald-700">{t("กำลังเช็กร้าน…", "Checking shops…")}</span> : z.note ? <span className="truncate text-[10.5px] font-normal text-emerald-700">{z.note}</span> : null}
          </div>
          <div className="mt-1.5 flex items-stretch gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
            {z.items.map((it) => {
              const on = zoneSel === it.key;
              return (
                <button key={it.key} type="button" onClick={() => onZonePick?.(z.id, it.key)}
                  className={`w-[74px] rounded-lg border bg-white px-1 py-1 text-center ${on ? "border-emerald-600 ring-2 ring-emerald-200" : "border-emerald-200 hover:border-emerald-400"}`}
                  title={t(`${it.label}: รอลง ${it.count} งาน`, `${it.label}: ${it.count} waiting`)}>
                  <div className="truncate text-[10.5px] text-emerald-800">{it.label}</div>
                  <div className={`flex h-[22px] items-center justify-center text-[17px] font-semibold leading-tight tabular-nums ${it.count ? "text-emerald-900" : "text-emerald-500"}`}>{z.loading ? "…" : it.count ? fmt(it.count) : <Icon value="i:check" size={15} />}</div>
                </button>
              );
            })}
            {z.end && (
              <div className="ml-auto flex w-[124px] flex-col justify-center rounded-lg bg-emerald-700 px-2 text-white">
                <div className="flex items-center gap-1 text-[10.5px]"><Icon value="i:confetti" size={11} />{z.end.label}</div>
                <div className="text-[17px] font-semibold leading-tight tabular-nums">{fmt(z.end.count)}</div>
              </div>
            )}
          </div>
        </div>
      );
    })}

    {nodes.map((n) => {
      const p = at(n.key), on = n.key === sel, icon = lay.icons[n.key] ?? n.icon ?? "i:circle-dot";
      const ppl = showPeople && !plan ? people?.[n.key] ?? [] : [];
      const cards = ruleCards?.[n.key] ?? [];
      const owners = stage ? wfOwnersOf(lay, n.key) : [];
      const dim = selCrewKeys ? !selCrewKeys.has(n.key) : false;
      const linkable = tool === "link" && canEdit && !!crewSel;
      const pc = planCount?.[n.key] ?? 0;
      const cardHover = dropStep === n.key;
      return (
        <div key={n.key} className={`absolute transition-opacity ${dim ? "opacity-35" : ""}`} style={{ left: p.x, top: p.y, width: WF_BOX.w, height: WF_BOX.h }}>
          {ppl.length > 0 && (
            <div className="absolute bottom-full right-0 mb-0.5 flex flex-row-reverse items-end" onPointerDown={(e) => e.stopPropagation()}>
              {ppl.length > 4 && <span className="ml-0.5 mb-1 rounded-full bg-slate-700 px-1.5 text-[10px] text-white">+{ppl.length - 4}</span>}
              {/* ตัวเต็ม (เจ้าของสั่ง 2026-12-16 · ไม่ใช้หัวกลม) — ย่อให้พอดีหัวกล่อง */}
              {ppl.slice(0, 4).map((pp, i) => (
                <button key={pp.id} type="button" title={t(`${pp.name} · ${pp.n} ${unit[0]}`, `${pp.name} · ${pp.n} ${unit[1]}`)} onClick={() => onPersonPick?.(pp)}
                  className={`group relative -ml-1 h-[52px] w-[38px] ${animOn ? "wf-bob" : ""}`} style={{ animationDelay: `${i * 0.35}s` }}>
                  <span className="absolute bottom-0 left-1/2 origin-bottom" style={{ transform: "translateX(-50%) scale(0.66)" }}><PersonFigure p={{ id: pp.id, name: pp.name, photo: pp.photo, chibi: pp.chibi }} busy={0} /></span>
                  <span className="absolute -right-1 top-0 min-w-[16px] rounded-full bg-violet-600 px-1 text-[9.5px] font-semibold leading-4 text-white">{pp.n}</span>
                </button>
              ))}
            </div>
          )}
          <div data-wf-ref={`b:${n.key}`} onPointerDown={(e) => down(e, "box", n.key)} role="button" tabIndex={0} aria-pressed={on}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(n.key); } }}
            aria-label={t(`${n.label} ${n.count} ${unit[0]}${n.overdue ? ` เกินกำหนด ${n.overdue}` : ""}`, `${n.label} ${n.count} ${unit[1]}${n.overdue ? `, ${n.overdue} overdue` : ""}`)}
            className={`relative h-full rounded-xl border bg-white px-2.5 py-1.5 shadow-sm transition-shadow ${linkable ? "cursor-copy" : canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${cardHover ? "border-sky-500 ring-4 ring-sky-200" : on ? "border-violet-500 ring-2 ring-violet-200" : linkable && selCrewKeys?.has(n.key) ? "border-orange-400 ring-2 ring-orange-100" : (n.overdue && !plan) || n.bad ? "border-rose-200" : "border-slate-200 hover:border-slate-300"} ${drag?.id === n.key && drag.moved ? "shadow-lg" : ""} ${inMulti(`b:${n.key}`) ? "outline outline-2 outline-offset-2 outline-violet-400" : ""} ${fxCls(`b:${n.key}`)}`}>
            {n.lineBadge && <span title={n.lineTitle} className="absolute -right-1.5 -top-2.5 inline-flex max-w-[150px] items-center gap-0.5 truncate rounded-full border border-green-200 bg-white px-1.5 h-5 text-[10px] text-green-800 shadow-sm"><Icon value="i:message-circle" size={10} />{n.lineBadge}</span>}
            {n.badge && <span className="absolute -left-1.5 -top-2.5 inline-flex max-w-[150px] items-center gap-0.5 truncate rounded-full border border-sky-200 bg-white px-1.5 h-5 text-[10px] text-sky-800 shadow-sm"><Icon value="i:send" size={10} />{n.badge}</span>}
            {!!n.rules && !ruleCards && <span className="absolute -right-1.5 -bottom-2.5 inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-white px-1.5 h-5 text-[10.5px] font-medium text-amber-800 shadow-sm"><Icon value="i:bell" size={10} />{n.rules}</span>}
            {pc > 0 && <span className="absolute -left-1.5 -bottom-2.5 inline-flex items-center gap-0.5 rounded-full border border-sky-200 bg-white px-1.5 h-5 text-[10.5px] font-medium text-sky-800 shadow-sm" title={t(`แผนงานของขั้นนี้ ${pc} รายการ`, `${pc} plan items for this step`)}><Icon value="i:checklist" size={10} />{pc}</span>}
            {cardHover && <span className="absolute -top-7 left-0 whitespace-nowrap rounded-full bg-sky-600 px-2 py-0.5 text-[10.5px] text-white shadow">{t("ปล่อย = ผูกกับขั้นนี้", "Drop = link to this step")}</span>}
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><Icon value={icon} size={15} /><span className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-1 ring-white ${n.dot}`} aria-hidden /></span>
              <span className={`truncate text-[12px] ${on ? "font-medium text-violet-900" : "text-slate-600"}`}>{n.label}</span>
              {n.off && <span className="shrink-0 text-[10px] text-slate-400">{t("(ปิดใช้)", "(off)")}</span>}
              {draw && <span className="ml-auto shrink-0 text-slate-300" title={t("ของจริงในระบบ — ลบ/แก้แล้วกระทบงานจริง", "Real system step — changes affect real work")}><Icon value="i:lock" size={11} /></span>}
            </div>
            {plan ? (<>
              <div className={`mt-1.5 truncate text-[12.5px] leading-tight ${owners.length ? "font-medium text-orange-800" : "text-amber-600"}`} title={owners.map((o) => o.name).join(", ")}>
                {owners.length ? owners.map((o) => (o.role === "backup" ? `(${o.name})` : o.name)).join(", ") : t("ยังไม่มีคนรับผิดชอบ", "No one responsible")}
              </div>
              <div className="mt-0.5 truncate text-[10.5px] text-slate-400">{t(`${fmt(n.count)} ${unit[0]}ค้าง`, `${fmt(n.count)} open`)}</div>
            </>) : (<>
              <div className={`mt-1 text-[21px] font-semibold leading-none tabular-nums ${n.bad ? "text-rose-600" : "text-slate-800"}`}>{n.countText ?? fmt(n.count)}</div>
              {n.note !== undefined
                ? <div className={`mt-0.5 truncate text-[10.5px] ${n.bad ? "text-rose-600" : "text-slate-400"}`} title={n.note}>{n.note || "-"}</div>
                : <div className={`mt-0.5 truncate text-[10.5px] ${n.overdue ? "text-rose-600" : "text-transparent"}`}>{n.overdue ? t(`เกินกำหนด ${n.overdue}`, `${n.overdue} overdue`) : "-"}</div>}
            </>)}
            {draw && stage && (() => {
              // ✅ ตั้งค่าครบหรือยัง (ข้อเสนอ 2): แจ้งเตือน · อัตโนมัติ · คนรับผิดชอบ — ส้ม = ยังไม่มี กดเพื่อเพิ่ม
              const nA = (rulePins ?? []).filter((r) => r.kind === "alert" && r.boxes.includes(n.key)).length;
              const nC = (rulePins ?? []).filter((r) => r.kind === "auto" && r.boxes.includes(n.key)).length;
              const chip = (ok: boolean, icon: string, tip: string, go?: () => void) => (
                <button key={icon} type="button" title={tip} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); go?.(); }}
                  className={`inline-flex h-[18px] w-[18px] items-center justify-center rounded-full ring-1 ${ok ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-300"}`}>
                  <Icon value={icon} size={10} />
                </button>
              );
              return (
                <div className="absolute bottom-1 right-1 flex gap-0.5">
                  {rulePins && chip(nA > 0, "i:bell", nA ? t(`แจ้งเตือน ${nA} กฎ`, `${nA} alert rules`) : t("ยังไม่มีแจ้งเตือน — กดเพื่อเพิ่ม", "No alerts yet — click to add"), onRuleNew && canEdit ? () => onRuleNew(n.key) : undefined)}
                  {rulePins && chip(nC > 0, "i:bolt", nC ? t(`อัตโนมัติ ${nC} กฎ`, `${nC} automations`) : t("ยังไม่มีอัตโนมัติ — กดเพื่อเพิ่ม", "No automation yet — click to add"), onRuleNew && canEdit ? () => onRuleNew(n.key) : undefined)}
                  {chip(owners.length > 0, "i:user-check", owners.length ? t(`คนรับผิดชอบ: ${owners.map((o) => o.name).join(", ")}`, `Owner: ${owners.map((o) => o.name).join(", ")}`) : t("ยังไม่มีคนรับผิดชอบ — กดเพิ่มคน แล้วลากจุดส้มมาที่กล่อง", "No owner yet — add a person, then drag their orange dot here"), canEdit ? () => { setAdding(true); } : undefined)}
                </div>
              );
            })()}
          </div>
          {on && boxOn && draw && canEdit && tool === "select" && ([["left-full top-1/2 -translate-y-1/2 ml-1", "r"], ["right-full top-1/2 -translate-y-1/2 mr-1", "l"], ["bottom-full left-1/2 -translate-x-1/2 mb-1", "t"], ["top-full left-1/2 -translate-x-1/2 mt-1", "b"]] as const).map(([pos, k]) => (
            <span key={k} role="button" aria-label={t("ลากไปกล่องอื่นเพื่อเชื่อมเส้น", "Drag to another box to connect")} title={t("ลากไปกล่องอื่นเพื่อเชื่อมเส้น", "Drag to another box to connect")}
              onPointerDown={(e) => down(e, "sline", n.key)}
              className={`absolute z-10 h-3.5 w-3.5 cursor-crosshair rounded-full border-2 border-white bg-emerald-500 shadow ${pos}`} />
          ))}
          {cards.length > 0 && (
            <div className="absolute left-0 top-full mt-3.5 w-full space-y-1" onPointerDown={(e) => e.stopPropagation()}>
              {cards.slice(0, 2).map((c) => (
                <button key={c.id} type="button" onClick={() => (onRulePick ? onRulePick(n.key, c.id) : onPick(n.key))} title={[c.title, c.sub].filter(Boolean).join(" · ")}
                  className={`flex h-[22px] w-full items-center gap-1 rounded-md border px-1.5 text-left text-[10.5px] shadow-sm ${c.kind === "alert" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-violet-200 bg-violet-50 text-violet-900"}`}>
                  <Icon value={c.kind === "alert" ? "i:bell" : "i:bolt"} size={10} />
                  <span className="min-w-0 truncate">{c.title}</span>
                  {c.sub && <span className="min-w-0 shrink truncate opacity-70">· {c.sub}</span>}
                </button>
              ))}
              {cards.length > 2 && <button type="button" onClick={() => onPick(n.key)} className="text-[10px] text-slate-500 hover:text-violet-700">{t(`+ อีก ${cards.length - 2} กฎ`, `+ ${cards.length - 2} more`)}</button>}
            </div>
          )}
        </div>
      );
    })}

    {shownCards.map((c) => {
      const info = cardById.get(c.id)!, p = cardAt(c);
      const dragging = drag?.kind === "card" && drag.id === c.id && drag.moved;
      return (
        <div key={c.id} className={`group absolute rounded-lg border bg-white px-2 py-1.5 shadow-sm ${info.done ? "border-slate-200 opacity-60" : info.late ? "border-rose-300" : "border-sky-300"} ${dragging ? "z-10 shadow-lg" : ""} ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : ""}`}
          style={{ left: p.x, top: p.y, width: WF_CARD.w, minHeight: WF_CARD.h }}
          onPointerDown={(e) => down(e, "card", c.id)} onDoubleClick={() => onCardOpen?.(c.id)}
          title={t("ดับเบิลคลิกเพื่อเปิด · ลากใกล้กล่อง = ผูกขั้น · ลากทับคน = มอบหมาย", "Double-click to open · drop near a step to link · drop on a person to assign")}>
          <div className="flex items-start gap-1.5">
            <input type="checkbox" checked={info.done} disabled={!onCardToggle} onPointerDown={(e) => e.stopPropagation()} onChange={() => onCardToggle?.(c.id)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-violet-600" aria-label={t("ติ๊กเสร็จ", "Mark done")} />
            <span className={`line-clamp-2 min-w-0 flex-1 text-[12px] leading-snug ${info.done ? "text-slate-400 line-through" : "text-slate-800"}`}>{info.title}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1 pl-5 text-[10.5px] text-slate-500">
            {info.whoName && <span className="truncate text-violet-700">{info.whoName}</span>}
            {info.due && <span className={info.late ? "text-rose-600" : ""}>{info.due}</span>}
            {!info.step && <span className="text-amber-600">{t("ยังไม่ผูกขั้น", "No step")}</span>}
          </div>
          {dragging && dropPerson && <div className="absolute -top-6 left-0 whitespace-nowrap rounded-full bg-violet-600 px-2 py-0.5 text-[10.5px] text-white shadow">{t(`ปล่อย = มอบให้ ${dropPerson.name}`, `Drop = assign to ${dropPerson.name}`)}</div>}
          {canEdit && (
            <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => removeCard(c.id)} title={t("เอาออกจากแคนวาส (แผนงานยังอยู่)", "Remove from canvas (plan item stays)")}
              className="absolute -right-2 -top-2 hidden h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-rose-600 group-hover:inline-flex"><Icon value="i:x" size={10} /></button>
          )}
        </div>
      );
    })}

    {shownPins.map((pp) => {
      const r = ruleById.get(pp.id)!, p = pinAt(pp), alert = r.kind === "alert";
      const dragging = drag?.kind === "pin" && drag.id === pp.id && drag.moved;
      return (
        <div key={pp.id} className={`group absolute flex items-center gap-1 rounded-lg border px-1.5 text-[11.5px] shadow-sm ${alert ? "border-amber-300 bg-amber-50 text-amber-900" : "border-violet-300 bg-violet-50 text-violet-900"} ${r.on ? "" : "opacity-50"} ${dragging ? "z-10 shadow-lg" : ""} ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
          style={{ left: p.x, top: p.y, width: WF_PIN.w, height: WF_PIN.h }} onPointerDown={(e) => down(e, "pin", pp.id)}
          title={`${r.title}${r.on ? "" : t(" (ปิดอยู่)", " (off)")} · ${r.chans.map((c) => c.label).join(", ")}
${t("กด = แก้กฎ · ลาก = ย้าย", "Click to edit · drag to move")}`}>
          <Icon value={alert ? "i:bell" : "i:bolt"} size={12} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">{r.title}</span>
          <span className="flex shrink-0 items-center gap-0.5 opacity-75">{r.chans.slice(0, 3).map((c) => <Icon key={c.icon} value={c.icon} size={11} />)}</span>
          {canEdit && (
            <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => removePin(pp.id)} title={t("เอาออกจากแคนวาส (กฎยังอยู่)", "Remove from canvas (rule stays)")}
              className="absolute -right-2 -top-2 hidden h-4 w-4 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-rose-600 group-hover:inline-flex"><Icon value="i:x" size={9} /></button>
          )}
        </div>
      );
    })}

    {lay.pages.map((g) => {
      const p = pageAt(g), on = selPage === g.id, editing = editPage === g.id;
      const dragging = drag?.kind === "page" && drag.id === g.id && drag.moved;
      const nLinks = autoPaths.filter((x) => x.page === g.id).reduce((a, x) => a + 1 + x.more, 0) + manualPaths.filter((x) => x.l.a === wfPageRef(g.id) || x.l.b === wfPageRef(g.id)).length;
      return (
        <div key={g.id} data-wf-ref={`p:${g.id}`} className={`group absolute flex items-center gap-2 rounded-xl border border-dashed bg-sky-50/95 px-2.5 shadow-sm ${editing ? "" : fxCls(`p:${g.id}`)} ${inMulti(`p:${g.id}`) ? "outline outline-2 outline-offset-2 outline-violet-400" : ""} ${on ? "border-sky-500 ring-2 ring-sky-300" : "border-sky-300"} ${dragging ? "z-10 shadow-lg" : ""} ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
          style={{ left: p.x, top: p.y, width: WF_PAGE.w, height: WF_PAGE.h }}
          onPointerDown={(e) => { if (!editing) down(e, "page", g.id); else e.stopPropagation(); }} onDoubleClick={() => canEdit && setEditPage(g.id)}
          title={t("หน้าใน ERP · กด = ดูว่าเชื่อมกับอะไร · ดับเบิลคลิก = แก้ชื่อ · ลากจุดฟ้า = ลากเส้นเชื่อม", "ERP page · click = see links · double-click = rename · drag the blue dot = draw a link")}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-sky-700"><Icon value={g.icon ?? "i:layout-dashboard"} size={15} /></span>
          <div className="min-w-0 flex-1 leading-tight">
            {editing ? (
              <input autoFocus defaultValue={g.label} maxLength={60} className="w-full rounded border border-sky-300 bg-white px-1 text-[12.5px] outline-none" placeholder={t("ชื่อหน้า", "Page name")}
                onBlur={(e) => { const v = e.currentTarget.value.replace(/\s+/g, " ").trim(); setEditPage(null); if (v && v !== g.label) patchPage(g.id, { label: v }); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") (e.currentTarget as HTMLInputElement).blur(); }} />
            ) : <div className="truncate text-[12.5px] font-medium text-sky-900">{g.label}</div>}
            <div className="truncate text-[10.5px] text-sky-700/70">{g.href}{nLinks ? ` · ${t(`เชื่อม ${nLinks}`, `${nLinks} links`)}` : ""}</div>
          </div>
          {canEdit && (
            <span role="button" aria-label={t("ลากไปที่กล่องหรือหน้าอื่นเพื่อเชื่อม", "Drag to a step or another page to link")} title={t("ลากไปที่กล่อง/หน้าอื่น = เส้นเชื่อม", "Drag to a step / page = link")}
              className="absolute -right-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 cursor-crosshair rounded-full bg-sky-500 ring-2 ring-white shadow" onPointerDown={(e) => { e.stopPropagation(); down(e, "plink", g.id); }} />
          )}
          {canEdit && (
            <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => delPage(g.id)} title={t("เอาออกจากแคนวาส (ย้อนได้)", "Remove from canvas (undo available)")} aria-label={t("เอาออก", "Remove")}
              className="absolute -right-2 -top-2 hidden h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-rose-600 group-hover:inline-flex"><Icon value="i:x" size={10} /></button>
          )}
        </div>
      );
    })}

    {lay.crew.map((c) => {
      const p = crewAt(c), info = crewInfo?.[c.id], on = crewSel === c.id;
      const n = info?.n ?? 0;
      const cardOver = dropPerson?.id === c.id;
      return (
        <div key={c.id} className={`group absolute flex flex-col items-center ${crewSel && !on ? "opacity-50" : ""} ${canEdit && tool === "select" ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}`}
          style={{ left: p.x, top: p.y, width: WF_CREW.w, height: WF_CREW.h }} onPointerDown={(e) => down(e, "crew", c.id)}
          title={t(`${c.name}${n ? ` · ถืองาน ${n}` : ""} · กดเพื่อดูขั้นที่รับผิดชอบ`, `${c.name}${n ? ` · ${n} open` : ""} · click to see their steps`)}>
          <span className={`rounded-2xl ${cardOver ? "bg-violet-100 ring-4 ring-violet-300" : on ? "bg-orange-100 ring-2 ring-orange-400" : ""} ${animOn ? "wf-bob" : ""}`}>
            <PersonFigure p={{ id: c.id, name: c.name, photo: info?.photo ?? null, chibi: info?.chibi }} busy={n} />
          </span>
          <span className={`mt-0.5 inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 text-[11px] leading-[18px] shadow-sm ${on ? "border-orange-400 bg-orange-50 text-orange-900" : "border-slate-200 bg-white text-slate-700"}`}>
            <span className="truncate">{c.name}</span>{n > 0 && <span className="shrink-0 font-semibold text-violet-600">{n}</span>}
          </span>
          {canEdit && (
            <span role="button" aria-label={t("ลากไปที่กล่องเพื่อผูกความรับผิดชอบ", "Drag to a step to make them responsible")} title={t("ลากไปที่กล่อง = รับผิดชอบขั้นนั้น", "Drag to a step = responsible for it")}
              className="absolute right-0 top-7 h-4 w-4 cursor-crosshair rounded-full bg-orange-500 ring-2 ring-white shadow" onPointerDown={(e) => { e.stopPropagation(); down(e, "link", c.id); }} />
          )}
          {canEdit && on && (
            <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => removeCrew(c.id)} title={t("เอาออกจากแคนวาส (ย้อนได้)", "Remove from canvas (undo available)")}
              className="absolute -right-1 -top-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-rose-600"><Icon value="i:x" size={11} /></button>
          )}
        </div>
      );
    })}

    {selLinkObj && canEdit && (
      <div className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-full border border-orange-200 bg-white px-1 py-0.5 text-[11px] shadow-md" style={{ left: selLinkObj.lx, top: selLinkObj.ly }} onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => patchLink(selLinkObj.id, (l) => ({ ...l, role: l.role === "backup" ? "main" : "backup" }))} className="rounded-full px-2 py-0.5 text-orange-800 hover:bg-orange-50">
          {selLinkObj.l.role === "backup" ? t("ตั้งเป็นคนหลัก", "Make main") : t("ตั้งเป็นคนสำรอง", "Make backup")}
        </button>
        <button type="button" onClick={() => removeLinkLine(selLinkObj.id)} className="rounded-full px-1.5 py-0.5 text-slate-500 hover:text-rose-600" title={t("ลบเส้น (Delete)", "Delete link (Delete)")}><Icon value="i:trash" size={12} /></button>
      </div>
    )}
    {selCardLine && canEdit && (
      <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-200 bg-white px-1 py-0.5 text-[11px] shadow-md" style={{ left: selCardLine.lx, top: selCardLine.ly }} onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => removeLinkLine(selCardLine.id)} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-slate-700 hover:text-rose-600">
          <Icon value="i:x" size={11} />{selCardLine.kind === "step" ? t("เลิกผูกขั้น", "Unlink step") : t("เลิกมอบหมาย", "Unassign")}
        </button>
      </div>
    )}
    {selPageLine && canEdit && (
      <div className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-full border border-sky-200 bg-white px-1 py-0.5 text-[11px] shadow-md" style={{ left: selPageLine.lx, top: selPageLine.ly }} onPointerDown={(e) => e.stopPropagation()}>
        {"l" in selPageLine ? (<>
          <input defaultValue={selPageLine.l.label ?? ""} maxLength={40} placeholder={t("ป้ายบนเส้น", "Line label")} className="w-28 rounded-full px-2 py-0.5 outline-none"
            onBlur={(e) => { const v = e.currentTarget.value.replace(/\s+/g, " ").trim(), l = selPageLine.l; if (v !== (l.label ?? "")) commit({ ...lay, plinks: lay.plinks.map((x) => (x.a === l.a && x.b === l.b ? { a: x.a, b: x.b, ...(v ? { label: v } : {}) } : x)) }); }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur(); }} />
          <button type="button" onClick={() => removeLinkLine(selPageLine.id)} className="rounded-full px-1.5 py-0.5 text-slate-500 hover:text-rose-600" title={t("ลบเส้น (Delete)", "Delete line (Delete)")}><Icon value="i:trash" size={12} /></button>
        </>) : (
          <button type="button" onClick={() => removeLinkLine(selPageLine.id)} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-slate-700 hover:text-rose-600"><Icon value="i:eye-off" size={11} />{t("ซ่อนเส้นนี้", "Hide this line")}</button>
        )}
      </div>
    )}
  </>);

  // แผนที่ย่อ: ครอบของบนแคนวาส + ส่วนที่มองอยู่ (กรอบม่วงไม่หลุด) · กด/ลาก = ไปตรงนั้น
  const vw = { x: -view.x / view.s, y: -view.y / view.s, w: size.w / view.s, h: size.h / view.s };
  const mmB = { x: Math.min(bounds.x, vw.x), y: Math.min(bounds.y, vw.y), x2: Math.max(bounds.x + bounds.w, vw.x + vw.w), y2: Math.max(bounds.y + bounds.h, vw.y + vw.h) };
  const MM = { w: 160, h: 96 };
  const mmS = Math.min(MM.w / Math.max(1, mmB.x2 - mmB.x), MM.h / Math.max(1, mmB.y2 - mmB.y));
  const offscreen = bounds.x < vw.x || bounds.y < vw.y || bounds.x + bounds.w > vw.x + vw.w || bounds.y + bounds.h > vw.y + vw.h;
  const goMini = (e: RPE) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const wx = (e.clientX - r.left) / mmS + mmB.x, wy = (e.clientY - r.top) / mmS + mmB.y;
    setView((v) => ({ ...v, x: size.w / 2 - wx * v.s, y: size.h / 2 - wy * v.s }));
  };
  const cursor = drag?.kind === "pan" && drag.moved ? "grabbing" : tool === "hand" || space ? "grab" : tool === "pen" || tool === "arrow" ? "crosshair" : undefined;

  const editNode = setupFor ? flowById.get(setupFor) ?? null : null;
  const editPos = editNode ? (() => {
    const x = editNode.position.x * view.s + view.x, y = (editNode.position.y + editNode.height) * view.s + view.y + 10;
    return { left: Math.max(8, Math.min(size.w - 296, x)), top: Math.max(8, Math.min(size.h - 360, y)) };
  })() : null;
  const searchBox = draw ? (
    <div className="flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
      <Icon value="i:search" size={14} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาบนแคนวาส", "Search canvas")} aria-label={t("ค้นหาบนแคนวาส", "Search canvas")}
        className="w-28 bg-transparent text-[12.5px] outline-none sm:w-40"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); goHit(e.shiftKey ? hitIdx - 1 : flash ? hitIdx + 1 : hitIdx); } if (e.key === "Escape") setQ(""); }} />
      {q.trim() ? (<>
        <span className="text-[11px] tabular-nums text-slate-500">{hits.length ? `${hitIdx + 1}/${hits.length}` : t("ไม่เจอ", "None")}</span>
        <button type="button" disabled={!hits.length} onClick={() => goHit(hitIdx - 1)} className="p-0.5 text-slate-500 disabled:opacity-30" aria-label={t("ก่อนหน้า", "Previous")}><Icon value="i:chevron-up" size={13} /></button>
        <button type="button" disabled={!hits.length} onClick={() => goHit(flash ? hitIdx + 1 : hitIdx)} className="p-0.5 text-slate-500 disabled:opacity-30" aria-label={t("ถัดไป", "Next")}><Icon value="i:chevron-down" size={13} /></button>
        <button type="button" onClick={() => setQ("")} className="p-0.5 text-slate-400" aria-label={t("ล้าง", "Clear")}><Icon value="i:x" size={12} /></button>
      </>) : null}
    </div>
  ) : null;

  return (
    <FullscreenStage fs={fs} className="space-y-1.5">
    {draw && (
      <div className="flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        <div className="min-w-0 flex-1">{topGroups.length ? <BoardToolbox prefKey={`${prefKey}_top`} groups={topGroups} layout="bar" /> : null}</div>
        {searchBox}
        <BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />
      </div>
    )}
    <div ref={wrap} className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 select-none ${fs.on ? "min-h-0 flex-1" : ""}`}
      style={{ height: fs.on ? undefined : height, touchAction: "none", backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)", backgroundSize: `${16 * view.s}px ${16 * view.s}px`, backgroundPosition: `${view.x}px ${view.y}px`, cursor: cursor ?? "default" }}
      onPointerDown={(e) => down(e, "pan", "")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerDownCapture={(e) => { if (!draw || ctxSkip(e.target)) return; noteCtxTarget(e); ctxBind.onPointerDown(e); }}
      onPointerMoveCapture={draw ? ctxBind.onPointerMove : undefined} onPointerUpCapture={draw ? ctxBind.onPointerUp : undefined}
      onContextMenu={(e) => { if (!draw || e.defaultPrevented || ctxSkip(e.target)) return; noteCtxTarget(e); ctxBind.onContextMenu(e); }}
      onClickCapture={draw ? ctxBind.onClickCapture : undefined}
      onPointerEnter={() => { hover.current = true; }} onPointerLeave={() => { hover.current = false; }}
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
      onDragOver={(e) => { if (draw && canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; return; } if (canEdit && ((planCards && e.dataTransfer.types.includes("text/plan-id")) || (rulePins && e.dataTransfer.types.includes("text/wf-rule")))) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDrop={onDrop}
      onDoubleClick={(e) => {
        if (!onRuleNew || !canEdit || (e.target !== e.currentTarget && e.target !== world.current)) return;
        const p = toWorld(e.clientX, e.clientY);
        onRuleNew(wfNearestBox({ x: p.x - WF_CARD.w / 2, y: p.y - WF_CARD.h / 2 }, allPos, 160));
      }}
      role="group" aria-label={stage ? t("แคนวาสวางแผน Workflow", "Workflow planning canvas") : t("แคนวาสเส้นทางงาน", "Workflow canvas")}>
      <div ref={world} className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, width: 1, height: 1, pointerEvents: space || tool === "hand" ? "none" : undefined }}>
        {worldInner}
      </div>
      <style>{`@keyframes wfDash{to{stroke-dashoffset:-20}}@keyframes wfBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}.wf-flow{stroke-dasharray:7 6;animation:wfDash 1.3s linear infinite}.wf-bob{animation:wfBob 2.4s ease-in-out infinite}`}</style>
      <BoardToolbox prefKey={draw ? `${prefKey}_draw` : prefKey} groups={groups} wrap={draw} defaultFold size={draw ? "lg" : "md"}
        extraShortcuts={draw ? [
          { keys: "Delete", label: t("ลบของที่เลือก (กล่องสถานะ/เส้นทางจริง = ถามยืนยันก่อน)", "Delete selection (steps / real routes ask first)") },
          { keys: "Ctrl+C / Ctrl+V", label: t("คัดลอก / วาง (กล่องสถานะ = เพิ่มสถานะใหม่จากกล่องนั้น)", "Copy / paste (a step = add a new step from it)") },
          { keys: "Ctrl+D", label: t("ทำซ้ำชิ้นที่วาด", "Duplicate a drawn item") },
          { keys: "Ctrl+Z / Ctrl+Shift+Z", label: t("ย้อนกลับ / ทำซ้ำ", "Undo / redo") },
          { keys: "Ctrl+A", label: t("เลือกทั้งหมด", "Select all") },
          { keys: "Shift+คลิก", label: t("เลือกหลายชิ้น (กล่อง · เส้น) แล้วปรับแอนิเมชันพร้อมกัน", "Pick several (steps · lines) and set animation together") },
          { keys: "Esc", label: t("เลิกเลือก", "Clear selection") },
        ] : []} />
      <div className="absolute right-2 top-2 z-20 flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        {stage && <span className={`rounded-full px-2 py-0.5 text-[11px] shadow-sm ${plan ? "bg-orange-100 text-orange-800" : "bg-white/90 text-slate-500"}`}>{plan ? t("โหมดวางแผน", "Planning mode") : t("ดูงานสด", "Live")}</span>}
        {tool === "arrow" && <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] text-white shadow-sm">{arrowFrom ? t("แตะปลายทาง", "Tap where it goes") : t("แตะต้นทาง แล้วแตะปลายทาง", "Tap the start, then the end")}</span>}
        {tool === "pen" && <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] text-white shadow-sm">{t("ลากเพื่อวาด · Esc = เลิก", "Drag to draw · Esc to stop")}</span>}
        {tool === "link" && <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[11px] text-white shadow-sm">{crewSel ? t("แตะกล่องเพื่อผูก / เลิกผูก", "Tap a step to link / unlink") : t("แตะคนก่อน แล้วแตะกล่อง", "Tap a person, then a step")}</span>}
        {canEdit && save !== "idle" && <span className={`rounded-full bg-white/90 px-2 py-0.5 text-[11px] shadow-sm ${save === "fail" ? "text-rose-600" : "text-slate-500"}`}>{save === "saving" ? t("กำลังบันทึก…", "Saving…") : save === "saved" ? t("บันทึกแล้ว", "Saved") : t("บันทึกไม่สำเร็จ", "Save failed")}</span>}
        {!canEdit && <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] text-slate-500 shadow-sm">{t("ดูอย่างเดียว · แอดมินจัดผังได้", "View only · admins can arrange")}</span>}
        <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] tabular-nums text-slate-500 shadow-sm">{Math.round(view.s * 100)}%</span>
      </div>
      {draw && pop === "shape" && canEdit && (
        <div className="absolute left-[4.5rem] top-2 z-30"><ShapePalette t={t} onPick={(k) => addFlow("shape", { shape: k }, undefined, true)} /></div>
      )}
      {draw && pop === "pen" && tool === "pen" && (
        <div className="absolute left-[4.5rem] top-2 z-30 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1.5 shadow-lg" onPointerDown={(e) => e.stopPropagation()}>
          <span className="text-[12px] text-slate-600">{t("สีปากกา", "Pen colour")}</span>
          {WF_INK_COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setPenColor(c)} className={`h-5 w-5 rounded-full ${penColor === c ? "ring-2 ring-violet-400 ring-offset-1" : ""}`} style={{ background: c }} />)}
        </div>
      )}
      {askLink && (
        <div className="absolute left-1/2 top-12 z-40 w-[min(22rem,calc(100%-1rem))] -translate-x-1/2 space-y-2 rounded-xl border border-violet-200 bg-white p-3 shadow-xl" onPointerDown={(e) => e.stopPropagation()} role="dialog">
          <div className="text-[13px] font-medium text-slate-800">{t(`เชื่อม “${nodeByKey.get(askLink.a)?.label}” → “${nodeByKey.get(askLink.b)?.label}” เป็นแบบไหน?`, `Connect “${nodeByKey.get(askLink.a)?.label}” → “${nodeByKey.get(askLink.b)?.label}” as…`)}</div>
          <button type="button" onClick={() => { const v = askLink; setAskLink(null); onTransitionAdd?.(v.a, v.b); }} className="flex w-full items-start gap-2 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-2 text-left hover:bg-violet-100">
            <Icon value="i:lock" size={14} className="mt-0.5 text-violet-700" />
            <span><span className="block text-[12.5px] font-medium text-violet-900">{t("เส้นทางจริง", "Real route")}</span><span className="block text-[11.5px] text-violet-700">{t("งานเปลี่ยนสถานะจากกล่องแรกไปกล่องที่สองได้จริง", "Work can really move from the first step to the second")}</span></span>
          </button>
          <button type="button" onClick={() => { const v = askLink; setAskLink(null); connect(wfBoxRef(v.a), wfBoxRef(v.b), false); }} className="flex w-full items-start gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:bg-slate-50">
            <Icon value="i:arrows-horizontal" size={14} className="mt-0.5 text-slate-600" />
            <span><span className="block text-[12.5px] font-medium text-slate-800">{t("ลูกศรวาดเฉย ๆ", "Just a drawn arrow")}</span><span className="block text-[11.5px] text-slate-500">{t("แค่ภาพบนแคนวาส ไม่เปลี่ยนกติกางาน", "Only a picture — work rules stay the same")}</span></span>
          </button>
          <button type="button" onClick={() => setAskLink(null)} className="w-full text-center text-[12px] text-slate-500 hover:text-slate-700">{t("ยกเลิก", "Cancel")}</button>
        </div>
      )}
      {newSt !== null && onStatusAdd && (
        <form className="absolute left-1/2 top-12 z-40 w-[min(20rem,calc(100%-1rem))] -translate-x-1/2 space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xl" onPointerDown={(e) => e.stopPropagation()}
          onSubmit={(e) => { e.preventDefault(); void submitNewSt(); }}>
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-slate-800"><Icon value="i:square-plus" size={14} />{t("เพิ่มสถานะงานใหม่", "Add a new work step")}</div>
          <input autoFocus value={newSt} onChange={(e) => setNewSt(e.target.value)} maxLength={60} placeholder={t("เช่น รอแก้ปก", "e.g. Waiting for cover fix")}
            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-[13px] outline-none focus:ring-2 focus:ring-violet-300" />
          <div className="text-[11.5px] text-slate-500">{t("เพิ่มลงระบบงานจริง (ตั้งชื่ออังกฤษ/สี/ลำดับต่อได้ที่ตั้งค่าสถานะ) · เพิ่มแล้วลากจุดเขียวต่อเส้นทาง", "Adds a real step (set English name/colour/order in step settings) · then drag a green dot to connect it")}</div>
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setNewSt(null)} className="h-8 rounded-lg border border-slate-200 px-3 text-[12.5px] text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="submit" disabled={!newSt.trim()} className="h-8 rounded-lg bg-violet-600 px-3 text-[12.5px] text-white hover:bg-violet-700 disabled:opacity-40">{t("เพิ่มสถานะ", "Add step")}</button>
          </div>
        </form>
      )}
      {showPanel && (() => {
        // แผงแก้ไขของที่เลือก (เปิดเองเมื่อเลือก · เจ้าของเลือก 2026-12-16): สี · แอนิเมชัน · แบบเส้น · ลบ — คลิกขวาได้เหมือนเดิม
        const refs = multi.size ? [...multi] : selSt ? [stRef(...(selSt.split(">") as [string, string]))] : selFlow ? [`f:${selFlow}`] : (boxOn || pop === "style") && sel && !selEdge && !selInk ? [`b:${sel}`] : [];
        const stKeys = refs.filter((r) => r.startsWith("l:")).map((r) => r.slice(2));
        const stOne = stKeys.length === 1 && !multi.size ? stKeys[0] : null;
        const stCur = stKeys.length ? wfEdgeStyleOf(lay, ...(stKeys[0].split(">") as [string, string])) : null;
        const boxOne = !multi.size && !selSt && !selFlow && !selEdge && !selInk && boxOn && sel ? nodeByKey.get(sel) ?? null : null;
        const stEdge = stOne ? edges.find((x) => `${x.a}>${x.b}` === stOne) : undefined;
        const stReal = !!stEdge?.allowed;
        const flows = refs.filter((r) => r.startsWith("f:")).map((r) => r.slice(2));
        const fxRefs = refs.filter((r) => /^[bfnp]:/.test(r));
        const curFx = fxRefs.length === 1 ? lay.fx[fxRefs[0]] : undefined;
        const e = selEdge ? lay.flow.edges.find((x) => x.id === selEdge) ?? null : null;
        const chip = (on: boolean) => `rounded-lg border px-2 py-1 text-[12px] ${on ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 hover:bg-slate-50"}`;
        const setEAnim = (v: "on" | "off" | null) => e && setFlow({ ...lay.flow, edges: lay.flow.edges.map((x) => { if (x.id !== e.id) return x; const { anim: _a, ...rest } = x; void _a; return v ? { ...rest, anim: v } : rest; }) });
        return (
          <div data-wf-scroll className={`absolute z-30 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg ${phone ? "inset-x-2 bottom-[4.5rem] max-h-[45%]" : "left-[4.5rem] top-2 max-h-[calc(100%-1rem)] w-72"}`} onPointerDown={(ev) => ev.stopPropagation()}>
            <div className="flex items-center text-[12.5px] font-medium text-slate-700">{stOne ? (stReal ? t("เส้นทางจริง", "Real route") : t("เส้นการย้ายงาน", "Work-move line")) : boxOne ? t("กล่องสถานะ", "Work step") : t("แก้ไขที่เลือก", "Edit selection")}{refs.length > 1 ? <span className="ml-1 font-normal text-slate-500">{t(`(${refs.length} ชิ้น)`, `(${refs.length} items)`)}</span> : null}<button type="button" onClick={() => { setPop(null); setPanelOff(selSig); }} className="ml-auto p-0.5 text-slate-400" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={12} /></button></div>
            {(stOne || boxOne) && (
              <div className="flex items-start gap-1.5 rounded-lg bg-violet-50 px-2 py-1.5 text-[11.5px] text-violet-900">
                <Icon value="i:lock" size={12} className="mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="font-medium">{stOne ? `${nodeByKey.get(stOne.split(">")[0])?.label ?? ""} → ${nodeByKey.get(stOne.split(">")[1])?.label ?? ""}` : boxOne!.label}</span>
                  <span className="block text-violet-700">{stOne ? (stReal ? t("ของจริงในระบบ: งานเปลี่ยนสถานะตามเส้นนี้ได้ · ปรับหน้าตาได้อิสระ", "Real rule: work can move along this line · the look is free to change") : t(`มีงานย้ายตามเส้นนี้ ${stEdge?.n ?? 0} ครั้ง แต่ยังไม่มีกติกาให้ย้าย`, `Work moved this way ${stEdge?.n ?? 0} times, but there is no rule for it`)) : t(`ของจริงในระบบ · มีงานอยู่ ${fmt(boxOne!.count)} ${unit[0]}`, `Real step · ${fmt(boxOne!.count)} ${unit[1]} here`)}</span>
                </span>
              </div>
            )}
            {stKeys.length > 0 && stCur && (<>
              <div>
                <div className="mb-1 text-[11px] text-slate-500">{t("แอนิเมชันเส้น", "Line animation")}{!fxOn ? t(" (ปิดภาพเคลื่อนไหวอยู่)", " (motion is off)") : ""}</div>
                <div className="flex flex-wrap gap-1">{WF_EDGE_ANIMS.map((a) => <button key={a} type="button" onClick={() => setStStyle(stKeys, { an: a })} className={chip(stCur.an === a)}>{t(...ANIM_LABEL[a])}</button>)}</div>
              </div>
              <div>
                <div className="mb-1 text-[11px] text-slate-500">{t("ความเร็ว", "Speed")}</div>
                <div className="flex flex-wrap gap-1">{WF_EDGE_SPEEDS.map((v) => <button key={v} type="button" onClick={() => setStStyle(stKeys, { sp: v })} className={chip(stCur.sp === v)}>{t(...SPEED_LABEL[v])}</button>)}</div>
              </div>
              <div>
                <div className="mb-1 text-[11px] text-slate-500">{t("สีเส้น", "Line colour")}</div>
                <div className="flex flex-wrap gap-1.5">{WF_EDGE_COLORS.map((c, i) => <button key={c} type="button" aria-label={c} onClick={() => setStStyle(stKeys, { c: i === 0 ? undefined : c })} className={`h-6 w-6 rounded-full ${(stCur.c ?? WF_EDGE_COLORS[0]) === c ? "ring-2 ring-violet-400 ring-offset-1" : ""}`} style={{ background: c }} />)}</div>
              </div>
              <div className="flex flex-wrap gap-1">
                <button type="button" onClick={() => setStStyle(stKeys, { an: undefined, sp: undefined, c: undefined })} className={chip(false)}><Icon value="i:refresh" size={12} /> {t("คืนแบบเดิม", "Reset")}</button>
                <button type="button" title={t("เส้นสถานะที่ยังไม่ได้ตั้งเอง จะใช้หน้าตานี้", "Status lines you haven't styled will use this look")}
                  onClick={() => { commit({ ...lay, edef: { ...lay.edef, sys: { an: stCur.an, sp: stCur.sp, ...(stCur.c ? { c: stCur.c } : {}) } } }); toast.undo(t("ตั้งเป็นค่าเริ่มต้นของเส้นสถานะแล้ว", "Set as the default for status lines"), () => undo()); }} className={chip(false)}>{t("ใช้เป็นค่าเริ่มต้นทุกเส้น", "Use as default")}</button>
                {stOne && !stReal && onTransitionAdd && <button type="button" onClick={() => { const [a, b] = stOne.split(">"); onTransitionAdd(a, b); }} className="ml-auto rounded-lg border border-violet-300 bg-violet-50 px-2 py-1 text-[12px] text-violet-800 hover:bg-violet-100"><Icon value="i:lock" size={12} /> {t("ทำเป็นเส้นทางจริง", "Make it a real route")}</button>}
                {stOne && stReal && onTransitionDelete && <button type="button" onClick={() => delSt(stOne)} className="ml-auto rounded-lg border border-rose-200 px-2 py-1 text-[12px] text-rose-700 hover:bg-rose-50"><Icon value="i:trash" size={12} /> {t("ลบเส้นทาง…", "Delete route…")}</button>}
              </div>
              {stOne && stReal && !onTransitionDelete && <div className="text-[11px] text-slate-400">{t("ลบเส้นทางจริงได้เฉพาะคนที่มีสิทธิ์ตั้งค่าสถานะงาน", "Only people who can set up work steps can delete real routes")}</div>}
            </>)}
            {boxOne && (
              <div className="flex flex-wrap gap-1">
                <span className="w-full text-[11px] text-slate-500">{t("ลากจุดเขียวรอบกล่องไปกล่องอื่น = เชื่อมเส้น", "Drag a green dot around the box to another box = connect")}</span>
                {onRuleNew && <button type="button" onClick={() => onRuleNew(boxOne.key)} className={chip(false)}><Icon value="i:bell" size={12} /> {t("แจ้งเตือน/อัตโนมัติ", "Alert/automation")}</button>}
                {onStatusAdd && <button type="button" onClick={() => setNewSt(t(`${boxOne.label} (สำเนา)`, `${boxOne.label} (copy)`))} className={chip(false)}><Icon value="i:copy" size={12} /> {t("คัดลอกเป็นสถานะใหม่", "Copy as new step")}</button>}
                {onStatusDelete && <button type="button" onClick={() => onStatusDelete(boxOne.key)} className="ml-auto rounded-lg border border-rose-200 px-2 py-1 text-[12px] text-rose-700 hover:bg-rose-50" aria-label={t("ลบสถานะ", "Delete step")}><Icon value="i:trash" size={12} /></button>}
              </div>
            )}
            {flows.length > 0 && (
              <div className="flex flex-wrap gap-1.5">{FLOW_COLORS.map((c) => <button key={c} type="button" onClick={() => setFlow({ ...lay.flow, nodes: lay.flow.nodes.map((n) => (flows.includes(n.id) ? { ...n, data: { ...n.data, color: c } } : n)) })} className="rounded-lg border px-1.5 py-1 text-[11.5px]" style={{ borderColor: FLOW_PALETTE[c].stroke, background: FLOW_PALETTE[c].fill, color: FLOW_PALETTE[c].text }}>{t(FLOW_PALETTE[c].th, FLOW_PALETTE[c].en)}</button>)}</div>
            )}
            {fxRefs.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] text-slate-500">{t("แอนิเมชัน", "Animation")}{!fxOn ? t(" (ปิดภาพเคลื่อนไหวอยู่)", " (motion is off)") : ""}</div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => setFx(fxRefs, null)} className={chip(!curFx)}>{t("ไม่มี", "None")}</button>
                  {WF_FX.map((f) => <button key={f} type="button" onClick={() => setFx(fxRefs, f)} className={chip(curFx === f)}>{t(WF_FX_META[f].th, WF_FX_META[f].en)}</button>)}
                </div>
              </div>
            )}
            {e && (<>
              <div className="flex flex-wrap gap-1">{(["straight", "curve", "step"] as const).map((sh) => <button key={sh} type="button" onClick={() => setEdgeShape(e.id, sh)} className={chip((e.shape ?? "step") === sh)}>{sh === "straight" ? t("ตรง", "Straight") : sh === "curve" ? t("โค้ง", "Curved") : t("หักมุม", "Elbow")}</button>)}</div>
              <div>
                <div className="mb-1 text-[11px] text-slate-500">{t("แอนิเมชันเส้น", "Line animation")}</div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => setEAnim(null)} className={chip(!e.anim)}>{t("อัตโนมัติ", "Auto")}</button>
                  <button type="button" onClick={() => setEAnim("on")} className={chip(e.anim === "on")}>{t("วิ่งตลอด", "Always")}</button>
                  <button type="button" onClick={() => setEAnim("off")} className={chip(e.anim === "off")}>{t("ไม่วิ่ง", "Off")}</button>
                  <button type="button" title={t("ลูกศรที่ยังไม่ได้ตั้งเอง จะใช้แบบนี้", "Arrows you haven't set will use this")}
                    onClick={() => { const { draw: _d, ...rest } = lay.edef ?? {}; void _d; commit({ ...lay, edef: e.anim ? { ...rest, draw: e.anim } : rest }); toast.undo(t("ตั้งเป็นค่าเริ่มต้นของลูกศรแล้ว", "Set as the default for arrows"), () => undo()); }}
                    className={chip(false)}>{t("ใช้เป็นค่าเริ่มต้น", "Use as default")}</button>
                </div>
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => setEditEdge(e.id)} className={chip(false)}><Icon value="i:pencil" size={12} /> {t("ข้อความ", "Label")}</button>
                <button type="button" onClick={() => patchEdge(e.id, { source: e.target, target: e.source })} className={chip(false)}><Icon value="i:arrows-exchange" size={12} /> {t("สลับทิศ", "Reverse")}</button>
                <button type="button" onClick={() => delEdge(e.id)} className="ml-auto rounded-lg border border-rose-200 px-2 py-1 text-[12px] text-rose-700 hover:bg-rose-50"><Icon value="i:trash" size={12} /></button>
              </div>
            </>)}
            {flows.length === 1 && !multi.size && (
              <div className="flex gap-1">
                <button type="button" onClick={() => setEditFlow(flows[0])} className={chip(false)}><Icon value="i:pencil" size={12} /> {t("แก้ข้อความ", "Edit text")}</button>
                <button type="button" onClick={() => dupFlow(flows[0])} className={chip(false)}><Icon value="i:copy" size={12} /> {t("ทำซ้ำ", "Duplicate")}</button>
                <button type="button" onClick={() => delFlow(flows[0])} className="ml-auto rounded-lg border border-rose-200 px-2 py-1 text-[12px] text-rose-700 hover:bg-rose-50" aria-label={t("ลบ", "Delete")}><Icon value="i:trash" size={12} /></button>
              </div>
            )}
            {multi.size > 0 && <button type="button" onClick={delMulti} className="w-full rounded-lg border border-rose-200 px-2 py-1 text-[12px] text-rose-700 hover:bg-rose-50"><Icon value="i:trash" size={12} /> {t("ลบที่เลือก", "Delete selected")}</button>}
            {!refs.length && !e && !stKeys.length && <div className="text-[12px] text-slate-500">{t("เลือกชิ้นบนแคนวาสก่อน (คลิก หรือลากคลุมหลายชิ้น) แล้วตั้งสี/แอนิเมชันที่นี่ · คลิกขวาที่ชิ้นก็ได้", "Pick something first (click, or drag a box around several), then set colour/animation here · or right-click it")}</div>}
          </div>
        );
      })()}
      {editNode && editPos && canEdit && (
        <div className="absolute z-40" style={editPos}>
          <FlowEditPanel key={editNode.id} n={editNode} onClose={() => setSetupFor(null)} onSave={(p) => { setSetupFor(null); saveFlowEdit(editNode.id, p); }}
            onPickPlace={() => setPlaceFor(editNode.id)} onPickApp={() => setAppFor(editNode.id)} />
        </div>
      )}
      {appFor && (
        <AppIconModal open initial={appFor !== "new" ? (() => { const n = flowById.get(appFor); return n ? { label: n.data.label, icon: n.data.icon, img: n.data.img, fill: n.data.fill } : null; })() : null}
          onClose={() => setAppFor(null)}
          onDone={(pk) => {
            const target = appFor; setAppFor(null);
            const data = { label: pk.label || t("แอป", "App"), ...(pk.icon ? { icon: pk.icon } : {}), ...(pk.img ? { img: pk.img } : {}), ...(pk.fill ? { fill: pk.fill } : {}) };
            if (target === "new") addFlow("appicon", data);
            else { setEditFlow(null); patchFlow(target, (n) => { const { icon: _i, img: _m, fill: _f, ...rest } = n.data; void _i; void _m; void _f; return { ...n, data: { ...rest, ...data } }; }); }
          }} />
      )}
      {placeFor && (
        <StoragePlaceModal open current={flowById.get(placeFor)?.data.place ?? null} onClose={() => setPlaceFor(null)}
          onPick={(pl) => { const id = placeFor; setPlaceFor(null); setEditFlow(null); patchFlow(id, (n) => { const { place: _p, ...rest } = n.data; void _p; return { ...n, data: pl ? { ...rest, place: pl } : rest }; }); }} />
      )}
      {draw && panel === "voice" && canEdit && voice?.enabled && bm && (
        <BoardVoicePanel t={t} listen={voice.listen} entity={`workflow-canvas/${prefKey}`} selectedCount={selFlow ? 1 : 0}
          getBoard={boardGet} preview={boardPreview} apply={boardApply} cancel={boardCancel} onClose={() => { setPanel(null); setGhost(null); }} />
      )}
      {draw && panel === "md" && canEdit && bm && (
        <BoardMdImportPanel t={t} entity={`workflow-canvas/${prefKey}`} fileName="workflow-canvas" aiEnabled={!!voice?.enabled} seed={mdSeed}
          getBoard={boardGet} getMarkdown={() => bm.sceneToMarkdown(lay.flow)} preview={boardPreview} apply={boardApply} cancel={boardCancel}
          onClose={() => { setPanel(null); setGhost(null); }} notify={(m, v) => (v === "error" ? toast.error(m) : toast.success(m))} />
      )}
      {adding && (
        <div data-wf-scroll className="absolute left-[4.5rem] top-2 z-30 w-72 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg" onPointerDown={(e) => e.stopPropagation()}>
          <div className="mb-1.5 flex items-center gap-1 text-[12.5px] font-medium text-slate-700"><Icon value="i:user-plus" size={13} />{t("เพิ่มคนบนแคนวาส", "Add a person to the canvas")}
            <button type="button" onClick={() => setAdding(false)} className="ml-auto p-0.5 text-slate-400 hover:text-slate-700" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={12} /></button></div>
          <UserPicker value={null} placeholder={t("ค้นหาชื่อคน…", "Search people…")} onChange={(u) => { if (u) addCrew({ id: u.id, name: u.name }); }} />
          <div className="mt-1.5 text-[11px] text-slate-500">{t("วางกลางจอ แล้วลากตัวละครไปที่ไหนก็ได้ · ลากจุดส้มไปที่กล่อง = ผูกความรับผิดชอบ", "Placed in the middle — drag them anywhere · drag the orange dot to a step to link")}</div>
        </div>
      )}
      {pagePick && (
        <MenuPagePickerModal open onClose={() => setPagePick(false)} title={t("เพิ่มหน้าใน ERP บนแคนวาส", "Add ERP pages to the canvas")}
          existing={lay.pages.map((g) => g.href)}
          onPick={(pg) => addPages([{ href: pg.href, label: pg.label, icon: pg.icon }])}
          onPickMany={(list) => addPages(list.map((pg) => ({ href: pg.href, label: pg.label, icon: pg.icon })))} />
      )}
      {selPage && pageById.get(selPage) && (
        <PagePanel page={pageById.get(selPage)!} canEdit={canEdit}
          steps={[...autoLinks.filter((x) => x.page === selPage).flatMap((x) => (x.more ? x.all : [x.key])).map((k) => ({ key: k, auto: true })),
            ...lay.plinks.filter((l) => l.a === wfPageRef(selPage) || l.b === wfPageRef(selPage)).map((l) => (l.a === wfPageRef(selPage) ? l.b : l.a)).filter((r) => !r.startsWith("page:")).map((k) => ({ key: k, auto: false }))]}
          pages={lay.plinks.filter((l) => l.a === wfPageRef(selPage) || l.b === wfPageRef(selPage)).map((l) => (l.a === wfPageRef(selPage) ? l.b : l.a)).filter((r) => r.startsWith("page:")).map((r) => ({ id: r.slice(5), label: refName(r) }))}
          hidden={lay.poff.filter((o) => o.startsWith(`${selPage}>`)).map((o) => o.split(">")[1])}
          nameOf={(k) => refName(k)} rulesOf={(k) => ruleCards?.[k] ?? []}
          onStep={(k) => onPick(k)} onPage={(id) => setSelPage(id)}
          onRename={() => setEditPage(selPage)} onRemove={() => delPage(selPage)}
          onUnhide={(k) => commit({ ...lay, poff: lay.poff.filter((o) => o !== `${selPage}>${k}`) })}
          onClose={() => setSelPage(null)} />
      )}
      {iconFor && (
        <IconPickerModal open onClose={() => setIconFor(null)} title={t("ไอคอนของขั้นนี้", "Icon for this step")} settings={iconSettings}
          value={lay.icons[iconFor] ?? null} defaultValue={nodes.find((n) => n.key === iconFor)?.icon}
          onPick={(v) => {
            const icons = { ...lay.icons };
            if (v) icons[iconFor] = v; else delete icons[iconFor];
            commit({ ...lay, icons }); setIconFor(null);
          }} />
      )}
      {(offscreen || stage) && (
        <div className="absolute bottom-2 right-2 z-20 hidden cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-white/90 shadow-sm sm:block" style={{ width: MM.w, height: MM.h }}
          onPointerDown={(e) => { e.stopPropagation(); mmDrag.current = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); goMini(e); }}
          onPointerMove={(e) => { e.stopPropagation(); if (mmDrag.current) goMini(e); }} onPointerUp={(e) => { e.stopPropagation(); mmDrag.current = false; }} onPointerCancel={() => { mmDrag.current = false; }}
          title={t("แผนที่ย่อ — กด/ลากเพื่อไปตรงนั้น", "Minimap — click or drag to jump")}>
          {lay.frames.map((f) => <span key={f.id} className="absolute rounded-sm border border-violet-300" style={{ left: (f.x - mmB.x) * mmS, top: (f.y - mmB.y) * mmS, width: f.w * mmS, height: f.h * mmS }} />)}
          {nodes.map((n) => { const p = at(n.key); return <span key={n.key} className={`absolute rounded-sm ${n.key === sel ? "bg-violet-500" : n.overdue || n.bad ? "bg-rose-300" : "bg-slate-300"}`} style={{ left: (p.x - mmB.x) * mmS, top: (p.y - mmB.y) * mmS, width: Math.max(2, WF_BOX.w * mmS), height: Math.max(2, WF_BOX.h * mmS) }} />; })}
          {zoneRects.map((r, i) => <span key={i} className="absolute rounded-sm bg-emerald-300" style={{ left: (r.x - mmB.x) * mmS, top: (r.y - mmB.y) * mmS, width: r.w * mmS, height: r.h * mmS }} />)}
          {shownCards.map((c) => <span key={c.id} className="absolute rounded-sm bg-sky-300" style={{ left: (c.x - mmB.x) * mmS, top: (c.y - mmB.y) * mmS, width: Math.max(2, WF_CARD.w * mmS), height: Math.max(2, WF_CARD.h * mmS) }} />)}
          {shownPins.filter((p) => !p.edge).map((p) => <span key={p.id} className={`absolute rounded-sm ${ruleById.get(p.id)?.kind === "alert" ? "bg-amber-300" : "bg-violet-300"}`} style={{ left: (p.x - mmB.x) * mmS, top: (p.y - mmB.y) * mmS, width: Math.max(2, WF_PIN.w * mmS), height: Math.max(2, WF_PIN.h * mmS) }} />)}
          {lay.pages.map((g) => <span key={g.id} className="absolute rounded-sm bg-sky-400" style={{ left: (g.x - mmB.x) * mmS, top: (g.y - mmB.y) * mmS, width: Math.max(2, WF_PAGE.w * mmS), height: Math.max(2, WF_PAGE.h * mmS) }} />)}
          {lay.crew.map((c) => <span key={c.id} className="absolute h-1 w-1 rounded-full bg-orange-400" style={{ left: (c.x + 30 - mmB.x) * mmS, top: (c.y + 30 - mmB.y) * mmS }} />)}
          {lay.flow.nodes.map((n) => <span key={n.id} className="absolute rounded-sm bg-indigo-200" style={{ left: (n.position.x - mmB.x) * mmS, top: (n.position.y - mmB.y) * mmS, width: Math.max(2, n.width * mmS), height: Math.max(2, n.height * mmS) }} />)}
          {lay.notes.map((n) => <span key={n.id} className="absolute rounded-sm bg-amber-200" style={{ left: (n.x - mmB.x) * mmS, top: (n.y - mmB.y) * mmS, width: (n.w ?? 180) * mmS, height: 50 * mmS }} />)}
          <span className="pointer-events-none absolute rounded-sm border-2 border-violet-500/70" style={{ left: (vw.x - mmB.x) * mmS, top: (vw.y - mmB.y) * mmS, width: vw.w * mmS, height: vw.h * mmS }} />
        </div>
      )}
    </div>
    {ctx.element}
    </FullscreenStage>
  );
}

/** แผง "หน้านี้เชื่อมกับอะไร" (ข้อ 7) — ขั้นงาน (อัตโนมัติ/ลากเอง) · แจ้งเตือนของขั้นเหล่านั้น · เอกสารที่อยู่หน้านี้ · หน้าที่ลากเส้นถึงกัน */
function PagePanel({ page, canEdit, steps, pages, hidden, nameOf, rulesOf, onStep, onPage, onRename, onRemove, onUnhide, onClose }: {
  page: WfPage; canEdit: boolean;
  steps: { key: string; auto: boolean }[]; pages: { id: string; label: string }[]; hidden: string[];
  nameOf: (k: string) => string; rulesOf: (k: string) => WfRuleCard[];
  onStep: (k: string) => void; onPage: (id: string) => void; onRename: () => void; onRemove: () => void; onUnhide: (k: string) => void; onClose: () => void;
}) {
  const t = useT();
  const path = wfPagePath(page.href);
  const docs = EV_DOC_KEYS.filter((k) => wfPagePath(EV_DOCS[k].href) === path || (EV_DOCS[k].open ? wfPagePath(EV_DOCS[k].open!) === path : false));
  const uniq = [...new Map(steps.map((x) => [x.key, x])).values()];
  const rules = uniq.flatMap((x) => rulesOf(x.key).map((r) => ({ ...r, step: x.key })));
  const Row = ({ children }: { children: ReactNode }) => <div className="flex items-center gap-1.5 py-0.5 text-[12px]">{children}</div>;
  return (
    <div data-wf-scroll className="absolute right-2 top-10 z-30 max-h-[calc(100%-3.5rem)] w-72 overflow-y-auto rounded-xl border border-sky-200 bg-white p-3 shadow-lg" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700"><Icon value={page.icon ?? "i:layout-dashboard"} size={16} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-slate-800">{page.label}</div>
          <div className="truncate text-[11px] text-slate-500">{page.href}</div>
        </div>
        <button type="button" onClick={onClose} className="p-0.5 text-slate-400 hover:text-slate-700" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={13} /></button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <a href={page.href} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[12px] text-sky-800 hover:bg-sky-100"><Icon value="i:external-link" size={12} />{t("เปิดหน้านี้", "Open page")}</a>
        {canEdit && <button type="button" onClick={onRename} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:pencil" size={12} />{t("แก้ชื่อ", "Rename")}</button>}
        {canEdit && <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[12px] text-slate-600 hover:text-rose-600"><Icon value="i:trash" size={12} />{t("เอาออก", "Remove")}</button>}
      </div>

      <div className="mt-3 text-[11px] font-medium text-slate-500">{t(`ขั้นงานที่ใช้หน้านี้ (${uniq.length})`, `Steps using this page (${uniq.length})`)}</div>
      {uniq.length ? uniq.map((x) => (
        <Row key={x.key}>
          <button type="button" onClick={() => onStep(x.key)} className="min-w-0 flex-1 truncate text-left text-slate-700 hover:text-violet-700">{nameOf(x.key)}</button>
          <span className={`shrink-0 rounded px-1 text-[10px] ${x.auto ? "bg-sky-50 text-sky-700" : "bg-violet-50 text-violet-700"}`}>{x.auto ? t("อัตโนมัติ", "auto") : t("ลากเอง", "manual")}</span>
        </Row>
      )) : <div className="py-0.5 text-[12px] text-slate-400">{t("ยังไม่มี — ลากจุดฟ้าที่การ์ดไปที่กล่องเพื่อเชื่อม", "None yet — drag the blue dot to a step to link")}</div>}
      {hidden.length > 0 && canEdit && (
        <div className="mt-1 text-[11px] text-slate-500">{t("เส้นที่ซ่อน:", "Hidden lines:")} {hidden.map((k) => (
          <button key={k} type="button" onClick={() => onUnhide(k)} className="mr-1 underline decoration-dotted hover:text-sky-700" title={t("กดเพื่อโชว์กลับ", "Click to show again")}>{nameOf(k)}</button>
        ))}</div>
      )}

      <div className="mt-3 text-[11px] font-medium text-slate-500">{t(`แจ้งเตือน / อัตโนมัติ (${rules.length})`, `Alerts / automations (${rules.length})`)}</div>
      {rules.length ? rules.slice(0, 8).map((r) => (
        <Row key={`${r.step}:${r.id}`}>
          <Icon value={r.kind === "alert" ? "i:bell" : "i:bolt"} size={11} />
          <span className="min-w-0 flex-1 truncate text-slate-700" title={[r.title, r.sub].filter(Boolean).join(" · ")}>{r.title}</span>
          <span className="shrink-0 truncate text-[10.5px] text-slate-400">{nameOf(r.step)}</span>
        </Row>
      )) : <div className="py-0.5 text-[12px] text-slate-400">{t("ไม่มี", "None")}</div>}
      {rules.length > 8 && <div className="text-[11px] text-slate-400">{t(`+ อีก ${rules.length - 8}`, `+ ${rules.length - 8} more`)}</div>}

      <div className="mt-3 text-[11px] font-medium text-slate-500">{t("เอกสารในหน้านี้", "Documents on this page")}</div>
      {docs.length ? <div className="flex flex-wrap gap-1 py-0.5">{docs.map((k) => <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{t(EV_DOCS[k].th, EV_DOCS[k].en)}</span>)}</div>
        : <div className="py-0.5 text-[12px] text-slate-400">{t("ไม่มีเอกสารที่แจ้งเตือนได้", "No alertable documents")}</div>}

      {pages.length > 0 && (<>
        <div className="mt-3 text-[11px] font-medium text-slate-500">{t("หน้าที่เชื่อมกัน", "Linked pages")}</div>
        {pages.map((g) => <Row key={g.id}><button type="button" onClick={() => onPage(g.id)} className="truncate text-left text-slate-700 hover:text-sky-700">{g.label}</button></Row>)}
      </>)}
    </div>
  );
}
