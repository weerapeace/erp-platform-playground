"use client";

// ============================================================
// FlowchartBoard — กระดาน flowchart กลาง (ของกลาง · ใช้ React Flow / @xyflow/react)
//
// กล่อง 9 ชนิด (เริ่ม/จบ · ขั้นตอน · คำถาม ใช่/ไม่ใช่ · ที่เก็บ · ไฟล์ (ไอคอนประเภทไฟล์กลาง) · โฟลเดอร์ · หน้าใน ERP (เลือกจากเมนูจริง) · โน้ต · กรอบโซน) + เส้นต่อ 3 แบบ (หักมุม · ตรง · โค้ง — ./edge-path)
// เส้นติดกล่องเสมอ · กล่องเข้าแถวตามตาราง · ย่อขยายกล่องได้ · เปลี่ยนสีได้ · ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y)
// คัดลอก/ตัด/วาง (Ctrl+C / X / V · วางข้ามหน้า/ข้ามแท็บได้ · วางข้อความจากที่อื่น = กล่องใหม่) · ทำซ้ำ Ctrl+D · เลือกทั้งหมด Ctrl+A
// เลือกหลายกล่อง: Shift/Ctrl+คลิก หรือ Shift+ลากคลุม → แถบเครื่องมือกลุ่ม (สี · คัดลอก · ทำซ้ำ · ลบ)
// บันทึกอัตโนมัติ (หยุดแก้ ~1 วิ) ลงตารางกลาง erp_canvas_sketches ผ่าน /api/canvas-sketch · เช็กเวอร์ชันกันทับกัน (รวมงานให้เอง)
// สิทธิ์ = map PERM ใน /api/canvas-sketch ตาม entityType (server ตัดสิน · ไม่มีสิทธิ์แก้ = ดูอย่างเดียวเอง)
//
// ใช้:   <FlowchartBoard entityType="storage_plan_flow" entityId="main" starter={(t) => scene} fileName="แผนผัง" />
// ใช้เมื่อ: ผังขั้นตอน/ผังตัดสินใจที่เป็นกล่องต่อเส้น · ห้ามใช้: วาดอิสระ/แปะรูป/การ์ดสินค้า → ใช้ CanvasSketch
// doc: docs/flowchart-board.md · ตรรกะล้วน: lib/flowchart.ts
// ============================================================

import "@xyflow/react/dist/style.css";
import "./flowchart.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MarkerType, ConnectionMode, NodeToolbar, Position, SelectionMode,
  addEdge, applyEdgeChanges, applyNodeChanges, reconnectEdge, useNodesInitialized, useReactFlow, useStoreApi,
  type Connection, type Edge, type EdgeChange, type NodeChange, type Node,
} from "@xyflow/react";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { Icon, useIconSettings } from "@/components/icon";
import { IconPickerModal } from "@/components/icon/icon-picker-modal";
import { splitIconColor, joinIconColor } from "@/lib/icon-registry";
import { usePushToast } from "@/components/toast";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { askText } from "@/components/modal/ask-dialog";
import { FolderCardModal, openCanvasFolder } from "@/components/canvas-sketch/folder-card";
import { FileTypePickerModal } from "@/components/file-type-icon";
import { MenuPagePickerModal, useMenuPages } from "@/components/menu-page-picker";
import { BOARD_CHANGED_DOM, type BoardChangedPayload } from "@/lib/board-live";
import { findMenuPage } from "@/lib/menu-pages";
import { guessPlace, storagePlaceOf } from "@/lib/storage-places";
import { shortcutKey } from "@/lib/shortcut-key";
import { StoragePlaceModal } from "./place-modal";
import { useFileKinds } from "./use-file-kinds";
import { ActionPicker, FolderPathPopover } from "./action-kind-picker";
import { actionData, actionView, applyActionKinds, insertOnEdge } from "@/lib/action-kinds";
import { newNoteTable, noteTableSize, tableFromText, type NoteTable } from "@/lib/flow-note-table";
import { applyPrograms, programData, programView, type FlowProgram, type ProgramChoice } from "@/lib/flow-programs";
import { ProgramHowto, ProgramPicker } from "./program-picker";
import { usePrograms } from "./use-programs";
import { copyText } from "@/components/copy-button";
import { applyFileKinds, fileKindData, fileKindName, fileKindView, searchFileSubs, findPlaceNode, sidesBetween, type FileKind } from "@/lib/file-kinds";
// แผงเล็กปุ่ม "ไฟล์" (ประเภทงาน + ตั้งค่า) — โหลดเมื่อเปิดใช้
const FileKindPicker = dynamic(() => import("./file-kind-picker").then((m) => m.FileKindPicker), { ssr: false });
/** at = กรอบบนจอที่แผงเกาะ (ไม่มี = เกาะกล่องที่แก้) · spot = จุดบนผังที่จะวาง (คลิกขวา) */
type FilePick = { id: string | null; at?: { left: number; right: number; top: number; bottom: number }; spot?: { x: number; y: number } };
const pointRect = (p: { clientX: number; clientY: number } | null) => (p ? { left: p.clientX, right: p.clientX, top: p.clientY, bottom: p.clientY } : undefined);
import { apiFetch } from "@/lib/api";
import { htmlToPngBlob, fitImageScale, imageFileName } from "@/lib/html-to-png";
import { downloadBlob } from "@/lib/image-clipboard";
import {
  EMPTY_FLOW_SCENE, FLOW_CLIP_MIME, FLOW_KINDS, FLOW_KIND_META, GRID, autoEdgeLabel, cloneFlowSceneAt, copyFlowSelection, flowClipText, splitFlowLabel,
  flowSceneSig, makeFlowNode, mergeFlowScenes, newFlowId, parseFlowClip, parseFlowScene, placeFlowClip, serializeFlowClip, textToFlowNode,
  flowIconScale, iconBoxBaseSize, nextIconScale, nodesInsideZone, refitIconBox, resizeIconBox, toFlowScene, type FlowClip, type FlowEdgeState, type FlowKind, type FlowNodeData, type FlowScene,
  FLOW_EDGE_SHAPES, FLOW_EDGE_SHAPE_META, FLOW_PALETTE, edgeShapeOf, isEdgeShape, nodeColor, type FlowEdgeShape,
  isSysId, sysId, unSysId, type FlowPins,
  OPPOSITE_SIDE, actionNodeSize, programNodeSize, freeSpotNear, setFileExtsShown, setFileSubsFold, hasFileSubs, isFlowSide, nextNodePos, type FlowSide, type FlowSceneNode,
  openTodos, DEFAULT_TODO_TAGS, type FlowTodoTag, edgesOfItem, isItemHandle, itemHandleId,
} from "@/lib/flowchart";
import { AUTO_STATUS_META, listAutos } from "@/lib/flow-automation";
import { pushRecentShape } from "@/lib/flowchart-shapes";
import { reshapeNode } from "@/lib/flowchart";
import { googleFontsPreviewHref, useFontLink } from "@/components/font-select";
import { ShapePalette, SHAPE_DRAG_MIME } from "./shape-palette";
import { StylePicker } from "./style-picker";
import { PagePeek, captureCardImage } from "./page-peek";
// ป๊อปดูหน้าจริงตัวใหญ่ (ของกลางของแผนผังการทำงาน) — โหลดเมื่อเปิดใช้
const FlowPagePreview = dynamic(() => import("@/components/flow-map/page-preview").then((m) => m.FlowPagePreview), { ssr: false });
import { FLOW_THEMES, isFlowTheme, themePalette, type FlowThemeKey } from "@/lib/flowchart-themes";
import { FLOW_STYLE_META, flowStyleFont, isFlowStyle, type FlowStyleKey } from "@/lib/flowchart-styles";
import { plainToRich, wrapRich } from "@/lib/flowchart-rich";
import { boxAt, livePins, lockedLinePath, searchBoxes, staleEdges, type LockedBox, type LockedLine } from "@/lib/flowchart-locked";
import { planRuleCheck } from "@/lib/storage-policy";
import {
  EdgeShapeIcon, FlowBoardCtx, FlowEdgeView, FlowLockedCtx, FlowNodeView, FlowTools, SysBgView, SysEdgeView, SysNodeView,
  type FlowBoardActions, type FlowLockedActions, type FlowRFNode, type SysBgRFNode, type SysEdgeData, type SysRFNode,
} from "./nodes";
import { CONNECTION_LINE } from "./edge-path";
import { FlowPeopleCtx, PersonNodeView, type FlowBoardPeople, type FlowPeopleCtxValue } from "./person-node";
import { isPersonRole, type FlowPersonRole } from "@/lib/flowchart";
import { flowSceneToHtml } from "./export-html";
import { StorageRuleModal, useStorageRules } from "./rule-modal";
import { AppIconModal, type AppIconPick } from "./app-icon-modal";
import { useToast } from "@/components/toast";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useEscLayer } from "@/components/modal/esc-layer";
import { FloatingPanel } from "@/components/floating-panel";
import { useUserPref } from "@/lib/use-user-pref";
import { useVoiceStatus } from "@/components/voice-assistant/fab";
import { sceneToMarkdown } from "@/lib/flowchart-markdown";
import { applyBoardOps, boardResultLine, summarizeBoard, type BoardApplyResult, type BoardRefMap, type BoardVoiceOp } from "@/lib/flowchart-voice";

// 🎤 แผงสั่งด้วยเสียง — โหลดเฉพาะตอนกดปุ่ม
const BoardVoicePanel = dynamic(() => import("./voice-panel").then((m) => m.BoardVoicePanel), { ssr: false });
const BoardMdImportPanel = dynamic(() => import("./md-import-panel").then((m) => m.BoardMdImportPanel), { ssr: false });
/** ไฟล์ที่ลากมาวางแล้วเปิดหน้าต่างนำเข้า md */
const MD_DROP_RE = /.(md|markdown|txt)$/i;
/** id กล่อง/เส้น "ภาพร่าง" ของคำสั่งเสียง (โชว์อย่างเดียว ไม่อยู่ใน nodes/edges — ไม่ถูกบันทึก) */
const VG = "vg:";

/** ชั้นล็อก — กล่อง/เส้นที่ระบบสร้าง (ไม่เก็บในกระดาน) ให้ผู้ใช้วาดเสริมทับ · ตรรกะ lib/flowchart-locked · ใช้: แผนผังการทำงาน */
export type FlowLockedLayer = {
  boxes: LockedBox[];
  lines: LockedLine[];
  /** พื้นหลัง (พิกัดกระดาน เริ่ม 0,0) เช่น แถบคอลัมน์ */
  backdrop?: { width: number; height: number; content: ReactNode };
  /** เนื้อหาของกล่องระบบ (หน้าแม่วาดเอง ขนาดเท่ากล่อง) */
  renderBox: (id: string) => ReactNode;
  onBoxClick?: (id: string) => void;
  onLineClick?: (id: string) => void;
  /** สั่งให้กระดานเลื่อน/ซูมไปหากล่องระบบ (n เปลี่ยน = ไปใหม่ แม้ id เดิม) — เช่น กดงานในถาดแล้วพาไปกล่องที่งานเกาะ */
  focus?: { id: string; n: number; ids?: string[] } | null;   // ids = ไปหาหลายกล่องพร้อมกัน (เช่น ทั้งส่วนของผังรวม)
};
type BoardNode = FlowRFNode | SysRFNode | SysBgRFNode;
const SYS_BG = "sys-bg";

/** กล่องบนกระดาน → ชนิด/ข้อมูล/ตำแหน่ง/ขนาด (ไว้คิดขนาดไอคอน) */
const boxOf = (n: FlowRFNode) => ({ type: n.type as FlowKind, data: n.data, position: n.position, width: n.width ?? n.measured?.width ?? 0, height: n.height ?? n.measured?.height ?? 0 });

const NODE_TYPES = { ...Object.fromEntries(FLOW_KINDS.map((k) => [k, FlowNodeView])), person: PersonNodeView, sys: SysNodeView, sysBg: SysBgView };
/** กล่องที่มีปุ่มเพิ่มในแถบเครื่องมือ (คน = หน้าแม่เพิ่มเองผ่าน prop people + addPerson) */
const PALETTE_KINDS = FLOW_KINDS.filter((k) => k !== "person");
const EDGE_TYPES = { flow: FlowEdgeView, sys: SysEdgeView };
const MARKER = { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "#64748b" } as const;
const SAVE_MS = 1000;
const HISTORY_MAX = 60;

// ── ที่พักก้อนคัดลอก (สำรองคลิปบอร์ด) ──
// คลิปบอร์ดจริงเก็บ 2 แบบ (ชนิดพิเศษของกระดาน + ข้อความอ่านง่าย) · บางเบราว์เซอร์/ปุ่ม "คัดลอก" เก็บได้แค่ข้อความ
// → จำก้อนไว้ที่นี่ด้วย ถ้าข้อความที่วางตรงกับที่จำไว้ = วางเป็นกล่องได้ (ข้ามแท็บผ่าน localStorage)
const CLIP_KEY = "erp-flowchart-clip";
let memClip: { text: string; json: string } | null = null;
const normText = (s: string) => (s ?? "").replace(/\r\n?/g, "\n").trim();
function rememberClip(text: string, json: string) {
  memClip = { text: normText(text), json };
  try { localStorage.setItem(CLIP_KEY, JSON.stringify(memClip)); } catch { /* โหมดส่วนตัว/เต็ม — ใช้ในหน่วยความจำแทน */ }
}
function recallClip(): { text: string; json: string } | null {
  try {
    const r = JSON.parse(localStorage.getItem(CLIP_KEY) || "null");
    if (r && typeof r.text === "string" && typeof r.json === "string") return r;
  } catch { /* ignore */ }
  return memClip;
}
const isTyping = (el: EventTarget | null) => {
  const h = el as HTMLElement | null;
  return !!h && (h.tagName === "INPUT" || h.tagName === "TEXTAREA" || h.isContentEditable);
};

// กรอบโซน: อยู่หลังกล่องอื่น (zIndex -1) · ลากได้เฉพาะหัวกรอบ (.fc-zone-handle)
const toRFNodes = (s: FlowScene, selected?: Set<string>): FlowRFNode[] =>
  s.nodes.map((n) => ({
    id: n.id, type: n.type, position: n.position, width: n.width, height: n.height, data: n.data, selected: selected?.has(n.id) ?? false,
    ...(n.type === "zone" ? { zIndex: -1, dragHandle: ".fc-zone-handle" } : {}),
  }));
const toRFEdges = (s: FlowScene): Edge[] =>
  s.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle, label: e.label, type: "flow",
    markerEnd: e.color ? { ...MARKER, color: e.color } : MARKER,
    ...(e.shape || e.color || e.anim || e.bend || e.detail || e.state || e.role ? { data: { ...(e.shape ? { shape: e.shape } : {}), ...(e.color ? { color: e.color } : {}), ...(e.anim ? { anim: e.anim } : {}), ...(e.bend ? { bend: e.bend } : {}), ...(e.detail ? { detail: e.detail } : {}), ...(e.state ? { state: e.state } : {}), ...(e.role ? { role: e.role } : {}) } } : {}) }));
/** แก้ค่าในเส้น (anim / bend) · null = เอาออก */
const withEdgeData = (e: Edge, patch: Record<string, unknown>): Edge => {
  const data = { ...(e.data ?? {}) } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) { if (v === null || v === undefined) delete data[k]; else data[k] = v; }
  return { ...e, data };
};
/** ปิดอนิเมชันทั้งกระดาน — จำต่อเครื่อง (เครื่องช้า / ไม่ชอบของขยับ · 2026-11-24) */
const ANIM_OFF_KEY = "flowchart-anim-off";
/** เส้น → สีใหม่ (null = กลับตามสไตล์กระดาน) · หัวลูกศรสีเดียวกัน */
const withColor = (e: Edge, color: string | null): Edge => {
  const data = { ...(e.data ?? {}) } as Record<string, unknown>;
  if (color) data.color = color; else delete data.color;
  return { ...e, data, markerEnd: color ? { ...MARKER, color } : MARKER };
};

/** เส้น → แบบลูกศรใหม่ (หักมุม = เอา data.shape ออก ให้เหมือนเส้นเดิม) */
const withShape = (e: Edge, shape: FlowEdgeShape): Edge => {
  const data = { ...(e.data ?? {}) } as Record<string, unknown>;
  if (shape === "step") delete data.shape; else data.shape = shape;
  return { ...e, data };
};
// แบบลูกศรตั้งต้นของเส้นใหม่ — จำต่อเครื่อง (ความสะดวกส่วนตัว ไม่ใช่ข้อมูลกระดาน)
const SHAPE_KEY = "erp-flowchart-edge-shape";
function loadDefaultShape(): FlowEdgeShape {
  try { const v = localStorage.getItem(SHAPE_KEY); if (isEdgeShape(v)) return v; } catch { /* โหมดส่วนตัว — ใช้ค่าเริ่มต้น */ }
  return "step";
}

export type FlowchartBoardProps = {
  entityType: string;
  entityId: string;
  /** false = บังคับดูอย่างเดียว (เช่น ปุ่ม "ดูอย่างเดียว" ของหน้า) · คนไม่มีสิทธิ์แก้ เป็นดูอย่างเดียวเองอยู่แล้ว */
  editable?: boolean;
  height?: string;
  /** แม่แบบเริ่มต้น — กระดานว่าง + แก้ได้ = วางให้ครั้งแรก · มีปุ่ม "วางแม่แบบ" ให้วางเพิ่มด้วย */
  starter?: (t: (th: string, en: string) => string) => FlowScene;
  /** ฉากตั้งต้นครั้งแรก (ยังไม่เคยบันทึกเลย) แบบโหลดช้าได้ เช่น ย้ายของจากกระดานเก่า — ไม่มีปุ่มวางซ้ำ · คืน null = เริ่มว่าง */
  seed?: () => Promise<FlowScene | null>;
  /** ชื่อไฟล์ตอนบันทึกเป็นรูป */
  fileName?: string;
  /** แจ้งหน้าแม่ว่าผู้ใช้มีสิทธิ์แก้ไหม (ไว้ซ่อน/โชว์ปุ่มของหน้า) */
  onCanEdit?: (can: boolean) => void;
  /** ชั้นล็อก (ระบบสร้าง) — มี = ที่วาดในกระดานนี้คือ "ที่วาดเสริม" ทับชั้นนี้ · ดับเบิลคลิกกล่องระบบ = ปลดล็อกทีละกล่อง */
  locked?: FlowLockedLayer;
  /** แจ้งหน้าแม่ทุกครั้งที่ผังเปลี่ยน (เช่น รายการกล่อง "ยังไม่มี" ข้างผังวางแผนระบบ) — เรียกตอนลายเซ็นเปลี่ยนเท่านั้น */
  onSceneChange?: (scene: FlowScene) => void;
  /** โฟกัสกล่องนี้ตอนเปิด (ลิงก์ ?node= จากงานในแผนงาน) */
  focusNodeId?: string | null;
  /** กดเส้น/กล่อง → แจ้งหน้าแม่ (เช่น การ์ดรายละเอียด "ทำงานยังไง" · 2026-12-20) · กดที่ว่าง = null */
  onItemClick?: (item: FlowBoardItem | null) => void;
  /** หน้าแม่ได้ตัวแก้รายละเอียดเส้น/กล่อง — แก้ผ่านกระดาน = บันทึกอัตโนมัติ + ย้อน Ctrl+Z ได้ */
  onDetailApi?: (api: FlowBoardDetailApi) => void;
  /** ตัวละครพนักงานบนกระดาน (กล่อง "คน" + เส้นรับผิดชอบหลัก/สำรอง · ./person-node) — ไม่ส่ง = ไม่มีคน */
  people?: FlowBoardPeople;
  /** ป้ายเสริมบนเส้น (เช่น กระดิ่งแจ้งเตือนของผังวางแผนระบบ · 2026-12-20) — คืน null = ไม่มีป้าย · เปลี่ยนฟังก์ชัน = วาดป้ายใหม่ */
  edgeBadge?: (edgeId: string) => ReactNode;
  /** ป้ายเสริมใต้กล่อง (เช่น กระดิ่งแจ้งเตือนที่ผูกกล่อง · 2026-12-21) — คืน null = ไม่มีป้าย */
  nodeBadge?: (nodeId: string) => ReactNode;
  /** คำสั่งเพิ่มในเมนูคลิกขวา (ต่อท้ายคำสั่งของกระดาน · ของกลาง useContextMenu · 2026-12-20) — คืน [] = ไม่เพิ่ม */
  contextItems?: (target: FlowContextTarget) => ContextMenuItem[];
  /** ปุ่มเพิ่มบนแถบเครื่องมือ (เช่น "เพิ่มคน") — โชว์ทั้งโหมดง่าย/ครบ ตอนแก้ได้ */
  toolbarExtra?: ReactNode;
  /** ของที่ลอยบนกระดาน (เช่น การ์ดรายละเอียด · ตำแหน่ง absolute เทียบกรอบกระดาน) — อยู่ในกระดาน เลยยังเห็นตอนเต็มจอ */
  overlay?: ReactNode;
  /** แผงข้อมูลข้างผัง — ตอนเต็มจอเป็นแผงลอยพับได้ (ของกลาง FloatingPanel) */
  fullscreenPanel?: { title: string; content: ReactNode };
  /** เครื่องมือตั้งต้น ก่อนผู้ใช้สลับเอง (สลับแล้วจำรายคน) · ไม่ใส่ = ครบ */
  defaultTools?: "easy" | "full";
};
/** สิ่งที่คลิกขวา — at = จุดบนกระดาน (พิกัดผัง) ไว้วางของตรงนั้น */
export type FlowContextTarget = { kind: "box" | "person" | "line" | "pane"; id?: string; at: { x: number; y: number } };
export type { ContextMenuItem } from "@/components/context-menu";
export type { FlowBoardPeople, FlowPersonInfo } from "./person-node";
export type FlowBoardItem = { kind: "line" | "box"; id: string };
export type FlowBoardDetailApi = {
  setLine: (id: string, patch: { detail?: string | null; state?: FlowEdgeState | null }) => void;
  setBoxDetail: (id: string, detail: string | null) => void;
  /** เพิ่มคน (กลางจอ · ข้างกล่อง near · หรือตรงจุด at บนผัง เช่น คลิกขวา "เพิ่มคนตรงนี้") → id กล่องคนใหม่ · เลือกไว้ให้ */
  addPerson: (who: { uid?: string | null; eid?: string | null; name: string }, near?: string | null, at?: { x: number; y: number } | null) => string;
  /** ผูกคน → กล่อง (มีเส้นอยู่แล้ว = เปลี่ยนบทบาท) · null = เลิกผูก */
  setPersonLink: (personId: string, boxId: string, role: FlowPersonRole | null) => void;
  /** เปลี่ยนคนในกล่องคน (เส้นรับผิดชอบอยู่ครบ) */
  setPersonWho: (personId: string, who: { uid?: string | null; eid?: string | null; name: string }) => void;
  removeBox: (id: string) => void;
  focusBox: (id: string) => void;
  /** ย้อนกลับ 1 ขั้น (เหมือน Ctrl+Z) — ปุ่ม "ย้อนกลับ" ในแจ้งผล */
  undo: () => void;
};

export function FlowchartBoard(props: FlowchartBoardProps) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}

type SaveState = "idle" | "saving" | "saved" | "error";

/** บอกกระดานเมื่อทุกกล่องวัดขนาดเสร็จ (ไว้ซูมดูทั้งผังตอนเปิด) — ตัวเล็กแยก เรนเดอร์ใหม่เองไม่ลากกระดานทั้งแผ่น */
function FitWhenMeasured({ readyRef, onReady }: { readyRef: { current: boolean }; onReady: () => void }) {
  const ready = useNodesInitialized();
  readyRef.current = ready;
  useEffect(() => { if (ready) onReady(); }, [ready, onReady]);
  return null;
}

function Board({ entityType, entityId, editable = true, height = "70vh", starter, seed, fileName = "flowchart", onCanEdit, locked, onSceneChange, focusNodeId, onItemClick, onDetailApi, people, edgeBadge, nodeBadge, contextItems, toolbarExtra, overlay, fullscreenPanel, defaultTools }: FlowchartBoardProps) {
  const t = useT();
  const pushToast = usePushToast();
  const rf = useReactFlow();
  const meName = useAuth().user?.name ?? "";
  const toast = useToast();
  // 🎤 สั่งด้วยเสียง (เจ้าของเลือกแบบ B + ข้อ 1-5 · 2026-12-04): ปุ่มบนแถบ → แผง → ภาพร่างเส้นประ → กด "ใส่ลงกระดาน"
  const voice = useVoiceStatus();
  const [voiceOpen, setVoiceOpen] = useState(false);
  // นำเข้า md (เจ้าของเลือกแบบ B + ข้อ 1-6 · 2026-12-04) — ใช้ภาพร่าง/ใส่ลงกระดานตัวเดียวกับสั่งด้วยเสียง · เปิดได้ทีละหน้าต่าง
  const [mdOpen, setMdOpen] = useState(false);
  const [mdSeed, setMdSeed] = useState<{ key: number; text: string; name?: string } | null>(null);
  const [voicePrev, setVoicePrev] = useState<{ ops: BoardVoiceOp[]; refs: BoardRefMap; result: BoardApplyResult } | null>(null);
  // 🔷 รูปทรง flowchart (เจ้าของสั่ง 2026-11-21): แผง "รูปทรง ▾" · ใช้ล่าสุดจำต่อเครื่อง
  const [shapeOpen, setShapeOpen] = useState(false);
  const [recentShapes, setRecentShapes] = useState<string[]>([]);
  useEffect(() => { try { setRecentShapes(pushRecentShape(JSON.parse(localStorage.getItem("flowchart-recent-shapes") ?? "[]"), "")); } catch { /* ไม่มีที่จำ */ } }, []);
  const rememberShape = useCallback((k: string) => {
    setRecentShapes((cur) => { const next = pushRecentShape(cur, k); try { localStorage.setItem("flowchart-recent-shapes", JSON.stringify(next)); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ } return next; });
  }, []);
  // ลากที่ว่าง = ลากกรอบเลือกกล่อง (เจ้าของสั่ง 2026-11-20) · เลื่อนกระดาน = Space ค้าง+ลาก / ลากคลิกขวา / ปุ่มกลาง
  //   จอสัมผัส (นิ้ว) = ลากเลื่อนเหมือนเดิม (ไม่มีเมาส์ขวา/Space ให้ใช้)
  const [coarse, setCoarse] = useState(false);
  useEffect(() => { try { setCoarse(window.matchMedia("(pointer: coarse)").matches); } catch { /* เบราว์เซอร์เก่า */ } }, []);
  const wrapRef = useRef<HTMLDivElement>(null);    // พื้นที่วาด (ใช้หาจุดวาง/กลางจอ)
  const boardRef = useRef<HTMLDivElement>(null);   // ทั้งกระดานรวมแถบเครื่องมือ (คีย์ลัดทำงานเมื่อเมาส์/โฟกัสอยู่ในนี้)

  const [nodes, setNodes] = useState<FlowRFNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [readySince, setReadySince] = useState(0);   // คนที่โผล่หลังเวลานี้ = เพิ่งเพิ่ม → เด้ง (./person-node)
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [canEdit, setCanEdit] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [filePick, setFilePick] = useState<FilePick | null>(null);
  /** กล่อง "งาน": วางใหม่ / เปลี่ยนงานของกล่อง · edge = แทรกกลางเส้นนี้ */
  const [actPick, setActPick] = useState<(FilePick & { edge?: string }) | null>(null);
  const [progPick, setProgPick] = useState<(FilePick & { edge?: string }) | null>(null);
  const [howto, setHowto] = useState<{ id: string; program: FlowProgram } | null>(null);
  const [pathPick, setPathPick] = useState<string | null>(null);   // โฟลเดอร์ที่กำลังวางที่อยู่
  const [found, setFound] = useState<Set<string> | null>(null);   // กล่องที่กำลังไฮไลต์จาก "หาตามประเภทไฟล์"
  const [placePick, setPlacePick] = useState<{ id: string | null } | null>(null);   // ป๊อปเลือกที่เก็บ (id = เปลี่ยนกล่องเดิม · null = เพิ่มใหม่)   // ป๊อปเลือกประเภทไฟล์ (id = แก้กล่องเดิม · null = เพิ่มใหม่)
  const [pagePick, setPagePick] = useState<{ id: string | null } | null>(null);     // ป๊อปเลือกหน้าใน ERP (id = เปลี่ยนกล่องเดิม · null = เพิ่มใหม่)
  const [exporting, setExporting] = useState(false);
  const [, setHistTick] = useState(0);
  const [clipReady, setClipReady] = useState(false);          // มีกล่องที่คัดลอกไว้ (โชว์ปุ่ม "วาง")
  // ── ชั้นล็อก ──
  const [boardStyle, setBoardStyle] = useState<FlowStyleKey>("normal");   // สไตล์ทั้งกระดาน (บันทึกในกระดาน · ย้อนกลับได้)
  const [styleOpen, setStyleOpen] = useState(false);
  // 👁 การ์ดหน้าใน ERP: ภาพลอย (ชี้ค้าง/ปุ่มตา) · ป๊อปตัวใหญ่ · ถ่ายภาพเก็บในการ์ด (เจ้าของเลือก 2026-11-22 แบบ A + ข้อ 1-3)
  const [peek, setPeek] = useState<{ href: string; label: string; rect: DOMRect } | null>(null);
  const [bigPage, setBigPage] = useState<{ href: string; label: string } | null>(null);
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [boardTheme, setBoardTheme] = useState<FlowThemeKey>("std");
  const [todoTags, setTodoTags] = useState<FlowTodoTag[] | null>(null);   // ป้ายความด่วนของกระดาน (null = ด่วน/ไม่ด่วน/ว่างค่อยทำ)   // ชุดสีของกระดาน (บันทึกในกระดาน · ย้อนกลับได้)
  // แตะจุดของข้อ (ไม่ลาก) = เลือกต้นเส้น → แตะกล่องปลายทาง = ต่อเส้น (มือถือ · จอคอมใช้ได้ด้วย) · Esc / แตะที่ว่าง = ยกเลิก
  const [linkFrom, setLinkFrom] = useState<{ nodeId: string; handle: string } | null>(null);
  useEffect(() => { if (!linkFrom) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setLinkFrom(null); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [linkFrom]);
  const [pins, setPins] = useState<FlowPins>({});             // ตำแหน่งที่ย้ายของกล่องระบบ (บันทึกในกระดาน · ทุกคนเห็น)
  const [unlocked, setUnlocked] = useState<Set<string>>(() => new Set());   // กล่องระบบที่ปลดล็อกอยู่ (เฉพาะตอนนี้ ไม่บันทึก)
  const hideKey = `erp-flowchart-hide-own:${entityType}`;
  const [hideOwn, setHideOwn] = useState(false);              // ซ่อนที่วาดเสริม (จำต่อเครื่อง)
  useEffect(() => { if (!locked) return; try { setHideOwn(localStorage.getItem(hideKey) === "1"); } catch { /* โหมดส่วนตัว */ } }, [hideKey, locked]);
  const [rulePick, setRulePick] = useState<{ id: string } | null>(null);   // ป๊อปผูกกฎที่เก็บจริง
  // กล่อง "ไอคอน" / "ไอคอนแอป": id = เปลี่ยนกล่องเดิม · null = สร้างใหม่ (เจ้าของสั่ง 2026-12-04)
  const [iconPick, setIconPick] = useState<{ id: string | null } | null>(null);
  const [appPick, setAppPick] = useState<{ id: string | null } | null>(null);
  const iconSettings = useIconSettings();
  const readOnly = !(canEdit && editable) || (!!locked && hideOwn);
  const readOnlyRef = useRef(readOnly); readOnlyRef.current = readOnly;
  const pointerRef = useRef<{ x: number; y: number } | null>(null);   // เมาส์ล่าสุดบนกระดาน (วางตรงนั้น)
  const lastPasteRef = useRef<{ x: number; y: number; count: number } | null>(null);
  useEffect(() => { setClipReady(!!recallClip()); }, []);
  const [edgeShape, setEdgeShapeDefault] = useState<FlowEdgeShape>("step");   // แบบลูกศรของเส้นใหม่
  const edgeShapeRef = useRef(edgeShape); edgeShapeRef.current = edgeShape;
  // ➕ ขั้นตอนต่อไป: กด (ไม่ลาก) จุดข้างกล่อง → เมนูชนิดกล่อง → สร้างกล่องใหม่ต่อเส้นให้ (เจ้าของสั่ง 2026-11-19 ข้อ 1,2,3,4,6)
  const [nextMenu, setNextMenu] = useState<{ id: string; side: FlowSide; x: number; y: number } | null>(null);
  const [autoEditId, setAutoEditId] = useState<string | null>(null);
  const pressRef = useRef<{ el: HTMLElement; x: number; y: number; at: number } | null>(null);
  const [recentKind, setRecentKind] = useState<FlowKind | null>(null);
  useEffect(() => { try { const k = localStorage.getItem("flowchart-next-kind"); if (k && (FLOW_KINDS as readonly string[]).includes(k)) setRecentKind(k as FlowKind); } catch { /* ไม่มีที่จำ */ } }, []);
  useEffect(() => { setEdgeShapeDefault(loadDefaultShape()); }, []);
  // 🧰 โหมดง่าย / เครื่องมือครบ (เจ้าของเลือก 2026-12-20) — จำรายคน แยกตามชนิดกระดาน
  const [toolPref, setToolPref] = useUserPref<"easy" | "full" | null>(`flowchart_tools:${entityType}`, null, (v) => (v === "easy" || v === "full" ? v : null));
  const easy = (toolPref ?? defaultTools ?? "full") === "easy";
  // ⛶ เต็มจอ (เจ้าของเลือก 2026-12-20): กระดานเต็มหน้าต่าง + ขอเต็มจอจริงของเบราว์เซอร์ (ทั้งหน้า → ป๊อป/เมนู/แจ้งผลยังขึ้นปกติ) · Esc / F = ออก
  const [fs, setFs] = useState(false);
  const fsRef = useRef(fs); fsRef.current = fs;
  const [fsPanel, setFsPanel] = useState(false);
  const toggleFs = useCallback(() => setFs((v) => { if (!v) setFsPanel(window.innerWidth >= 1024); return !v; }), []);
  useEffect(() => {
    if (!fs) return;
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => { /* เบราว์เซอร์ไม่ให้ (เช่น iPhone) — ยังเต็มหน้าต่างอยู่ */ });
    const onChange = () => { if (!document.fullscreenElement) setFs(false); };
    document.addEventListener("fullscreenchange", onChange);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // จอขยายเสร็จไม่พร้อมกันทุกเครื่อง → จัดให้พอดี 2 รอบ
    const refit = () => { void rf.fitView({ padding: 0.2, maxZoom: 1, duration: 300 }); };
    const fit = setTimeout(refit, 150), fit2 = setTimeout(refit, 600);
    return () => {
      clearTimeout(fit); clearTimeout(fit2);
      setTimeout(refit, 200);   // ออกจากเต็มจอ = จัดผังให้พอดีกรอบเดิม
      document.removeEventListener("fullscreenchange", onChange);
      document.body.style.overflow = prevOverflow;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => { /* ออกเองแล้ว */ });
    };
  }, [fs, rf]);
  useEscLayer(fs, () => setFs(false));
  // 🖱️ เมนูคลิกขวา (ของกลาง useContextMenu) · มือถือ = กดค้าง → แผ่นล่าง
  const ctxMenu = useContextMenu();
  const contextItemsRef = useRef(contextItems); contextItemsRef.current = contextItems;
  const rightDownRef = useRef<{ x: number; y: number } | null>(null);   // กดเมาส์ขวาตรงไหน (ลากขวา = เลื่อนผัง ไม่เปิดเมนู)
  const longPressRef = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const longPressAtRef = useRef(0);
  const touchCountRef = useRef(0);
  // ลบแล้วขึ้น "ย้อนกลับ" ที่แจ้งผลมุมจอ — รวมกล่อง+เส้นที่ลบในจังหวะเดียวเป็นแจ้งผลเดียว
  const removedRef = useRef<{ n: number; e: number; timer: ReturnType<typeof setTimeout> | null }>({ n: 0, e: 0, timer: null });
  const noteRemovedRef = useRef<(n: number, e: number) => void>(() => {});
  noteRemovedRef.current = (n, e) => {
    const r = removedRef.current;
    r.n += n; r.e += e;
    if (r.timer) return;
    r.timer = setTimeout(() => {
      const nn = r.n, ee = r.e;
      r.n = 0; r.e = 0; r.timer = null;
      if (!nn && !ee) return;
      toast.action(nn ? t(`ลบ ${nn} กล่องแล้ว`, `Deleted ${nn} box(es)`) : t(`ลบ ${ee} เส้นแล้ว`, `Deleted ${ee} line(s)`), t("ย้อนกลับ", "Undo"), () => opsRef.current.undo(), { variant: "success", ms: 10000 });
    }, 0);
  };

  // ── ข้อมูลล่าสุด (ref ไว้ใช้ใน callback/timer ไม่ให้ค้างค่าเก่า) ──
  const scene = useMemo(() => toFlowScene(nodes, edges, pins, boardStyle === "normal" ? undefined : boardStyle, boardTheme === "std" ? undefined : boardTheme, todoTags), [nodes, edges, pins, boardStyle, boardTheme, todoTags]);
  const sig = useMemo(() => flowSceneSig(scene), [scene]);
  const sceneRef = useRef(scene); sceneRef.current = scene;
  const onSceneChangeRef = useRef(onSceneChange); onSceneChangeRef.current = onSceneChange;
  // ตัวแก้รายละเอียดให้หน้าแม่ (การ์ด "ทำงานยังไง") — ส่งครั้งเดียว (setNodes/setEdges คงที่)
  useEffect(() => {
    onDetailApi?.({
      setLine: (id, patch) => setEdges((es) => es.map((e) => (e.id === id ? withEdgeData(e, { ...("detail" in patch ? { detail: patch.detail || null } : {}), ...("state" in patch ? { state: patch.state ?? null } : {}) }) : e))),
      setBoxDetail: (id, detail) => setNodes((ns) => ns.map((n) => { if (n.id !== id) return n; const data = { ...n.data } as FlowNodeData; if (detail) data.detail = detail; else delete data.detail; return { ...n, data }; })),
      // ── คนบนกระดาน (./person-node) ──
      addPerson: (who, near, point) => {
        const meta = FLOW_KIND_META.person;
        const all = nodesRef.current;
        const rects = all.filter((n) => n.type !== "zone").map((n) => { const b = boxOf(n as FlowRFNode); return { x: b.position.x, y: b.position.y, w: b.width, h: b.height }; });
        const src = near ? all.find((n) => n.id === near) : undefined;
        let at: { x: number; y: number };
        if (point && !src) at = { x: point.x - meta.w / 2, y: point.y - meta.h / 2 };
        else if (src) { const b = boxOf(src as FlowRFNode); at = nextNodePos({ x: b.position.x, y: b.position.y, w: b.width, h: b.height }, "l", { w: meta.w, h: meta.h }, rects, 60); }
        else {
          const r = wrapRef.current?.getBoundingClientRect();
          const c = r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
          at = nextNodePos({ x: c.x - meta.w / 2, y: c.y - meta.h / 2, w: 0, h: 0 }, "r", { w: meta.w, h: meta.h }, rects, 0);
        }
        const node = makeFlowNode("person", { x: at.x + meta.w / 2, y: at.y + meta.h / 2 }, t, { label: who.name.trim().slice(0, 80) || t("คน", "Person") });
        node.data = { ...node.data, ...(who.uid ? { uid: who.uid } : {}), ...(who.eid ? { eid: who.eid } : {}) };
        setNodes((ns) => [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), { ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: [node] })[0], selected: true }]);
        return node.id;
      },
      setPersonLink: (personId, boxId, role) => setEdges((es) => {
        const hit = es.find((e) => e.source === personId && e.target === boxId);
        if (!role) return es.filter((e) => !(e.source === personId && e.target === boxId));
        if (hit) return es.map((e) => (e === hit ? withEdgeData(e, { role }) : e));
        return [...es, { id: newFlowId("e"), source: personId, target: boxId, sourceHandle: "r", targetHandle: "l", label: "", type: "flow", markerEnd: MARKER, data: { role } }];
      }),
      setPersonWho: (personId, who) => setNodes((ns) => ns.map((n) => {
        if (n.id !== personId) return n;
        const data = { ...n.data, label: who.name.trim().slice(0, 80) || n.data.label } as FlowNodeData;
        delete data.uid; delete data.eid;
        if (who.uid) data.uid = who.uid; if (who.eid) data.eid = who.eid;
        return { ...n, data };
      })),
      removeBox: (id) => { setNodes((ns) => ns.filter((n) => n.id !== id)); setEdges((es) => es.filter((e) => e.source !== id && e.target !== id)); },
      focusBox: (id) => {
        setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
        setTimeout(() => { void rf.fitView({ nodes: [{ id }], padding: 1.2, maxZoom: 1.1, duration: 400 }); }, 60);
      },
      undo: () => opsRef.current.undo(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { onSceneChangeRef.current?.(sceneRef.current); }, [sig]);
  // ลิงก์ ?node= → เลือก + ซูมไปกล่องนั้นครั้งเดียวหลังโหลด
  const focusedRef = useRef<string | null>(null);
  // ซูมตอนเปิด: รอให้ทุกกล่องวัดขนาดเสร็จก่อน (ผังกล่องเยอะ ถ้าซูมเร็วไป React Flow เห็นแค่บางกล่อง → ซูมเข้ามุมเดียว · แก้ 2026-12-20)
  //   ตัวเช็ก "วัดเสร็จ" อยู่ใน <FitWhenMeasured> ข้างล่าง — ห้ามย้ายมาไว้ในกระดานนี้ (กระดานเรนเดอร์ใหม่ → กล่องใหม่ → วัดใหม่ วนไม่จบ)
  const nodesReadyRef = useRef(false);
  const fitOnReadyRef = useRef(false);
  const fitTargetRef = useRef<string | null>(null);   // ลิงก์ ?node= → ซูมไปกล่องนั้นแทนทั้งผัง (ครั้งเดียว)
  const fitOnReady = useCallback(() => {
    if (!fitOnReadyRef.current) return;
    fitOnReadyRef.current = false;
    const fid = fitTargetRef.current; fitTargetRef.current = null;
    if (fid) void rf.fitView({ nodes: [{ id: fid }], padding: 1.2, maxZoom: 1.1, duration: 400 });
    else void rf.fitView({ padding: 0.2, maxZoom: 1 });
  }, [rf]);
  useEffect(() => {
    if (!focusNodeId || focusedRef.current === focusNodeId || !nodes.some((n) => n.id === focusNodeId)) return;
    focusedRef.current = focusNodeId;
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === focusNodeId })));
    fitTargetRef.current = focusNodeId; fitOnReadyRef.current = true;   // ซูมไปกล่องนี้เมื่อวัดขนาดเสร็จ · วัดเสร็จอยู่แล้ว = ซูมเลย
    if (nodesReadyRef.current) setTimeout(fitOnReady, 120);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNodeId, nodes.length]);
  const nodesRef = useRef(nodes); nodesRef.current = nodes;
  const revRef = useRef(0);                                   // เวอร์ชันในฐานข้อมูลที่เราอิง (กันทับกัน)
  const baseRef = useRef<FlowScene>(EMPTY_FLOW_SCENE);        // ของที่ฐานข้อมูลมี ณ rev นั้น (ใช้รวมงาน 3 ทาง)
  const savedSigRef = useRef("");                             // ลายเซ็นที่บันทึกล่าสุด
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const canEditRef = useRef(false); canEditRef.current = canEdit;
  // ย้อนกลับ/ทำซ้ำ
  const pastRef = useRef<FlowScene[]>([]);
  const futureRef = useRef<FlowScene[]>([]);
  const stableRef = useRef<{ sig: string; scene: FlowScene }>({ sig: "", scene: EMPTY_FLOW_SCENE });

  const applyScene = useCallback((s: FlowScene, keepSelection = false) => {
    const sel = keepSelection ? new Set(nodesRef.current.filter((n) => n.selected).map((n) => n.id)) : undefined;
    setNodes(toRFNodes(s, sel));
    setEdges(toRFEdges(s));
    setPins(s.pins ?? {});
    setBoardStyle(isFlowStyle(s.style) ? s.style : "normal");
    setBoardTheme(isFlowTheme(s.theme) ? s.theme : "std");
    setTodoTags(s.todoTags ?? null);
  }, []);

  // ── โหลด ──
  useEffect(() => {
    let alive = true;
    setStatus("loading"); setLoadError(null);
    (async () => {
      try {
        const res = await apiFetch(`/api/canvas-sketch?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`);
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) throw new Error(j.error || t("โหลดกระดานไม่สำเร็จ", "Could not load the board"));
        if (!alive) return;
        const can = j.data?.can_edit === true;
        setCanEdit(can); onCanEdit?.(can);
        const saved = parseFlowScene(j.data?.scene) ?? EMPTY_FLOW_SCENE;
        revRef.current = Number(j.data?.rev ?? 0) || 0;
        baseRef.current = saved;
        savedSigRef.current = flowSceneSig(saved);
        let first = !saved.nodes.length && can && starter ? starter(t) : saved;   // กระดานว่าง → วางแม่แบบให้ (บันทึกอัตโนมัติตามมา)
        if (!saved.nodes.length && can && seed && !j.data?.scene) { const s = await seed().catch(() => null); if (!alive) return; if (s) first = s; }   // ยังไม่เคยมีกระดานนี้ → ฉากตั้งต้น
        stableRef.current = { sig: flowSceneSig(first), scene: first };
        pastRef.current = []; futureRef.current = [];
        applyScene(first);
        setStatus("ready");
        setReadySince(Date.now());
        if (first.nodes.length) {   // ซูมดูทั้งผังเมื่อทุกกล่องวัดขนาดเสร็จ (ดู FitWhenMeasured) · กันพลาด: 2.5 วิแล้วยังไม่ได้ซูม (บางกล่องไม่รายงานขนาด) → ซูมเลย
          fitOnReadyRef.current = true;
          setTimeout(() => { if (alive) fitOnReady(); }, 2500);
        }
      } catch (e) {
        if (!alive) return;
        setLoadError((e as Error).message); setStatus("error");
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityType, entityId, reloadKey]);

  // ── 📡 ผู้ช่วยแก้กระดานนี้จากแชต → โหลดของล่าสุดมารวมทันที (ไม่ทิ้งของที่เรากำลังวาด) + ไฮไลต์กล่องที่เปลี่ยน — lib/board-live ──
  useEffect(() => {
    const onChanged = async (ev: Event) => {
      const p = (ev as CustomEvent<Partial<BoardChangedPayload>>).detail;
      if (!p || p.entity_type !== entityType || p.entity_id !== entityId) return;
      if (Number(p.rev ?? 0) && Number(p.rev) <= revRef.current) return;   // เราบันทึกเองหรือได้แล้ว
      try {
        const res = await apiFetch(`/api/canvas-sketch?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`);
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) return;
        const theirs = parseFlowScene(j.data?.scene) ?? EMPTY_FLOW_SCENE;
        const dirty = flowSceneSig(sceneRef.current) !== savedSigRef.current;
        const next = dirty ? mergeFlowScenes(baseRef.current, sceneRef.current, theirs) : theirs;
        revRef.current = Number(j.data?.rev ?? 0) || 0;
        baseRef.current = theirs;
        savedSigRef.current = flowSceneSig(theirs);
        applyScene(next);
        const changed = new Set((p.changed ?? []).filter((x): x is string => typeof x === "string"));
        if (changed.size) {
          setNodes((ns) => ns.map((n) => ({ ...n, selected: changed.has(n.id) })));
          if (changed.size <= 12) setTimeout(() => { void rf.fitView({ nodes: [...changed].map((id) => ({ id })), padding: 0.6, maxZoom: 1, duration: 400 }); }, 80);
        }
        pushToast("info", t(`${p.by || "ผู้ช่วย"} แก้ผังนี้แล้ว`, `${p.by || "The assistant"} updated this board`));
      } catch { /* เน็ตหลุด = เปิดใหม่ทีหลังก็เห็น */ }
    };
    window.addEventListener(BOARD_CHANGED_DOM, onChanged);
    return () => window.removeEventListener(BOARD_CHANGED_DOM, onChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityType, entityId, applyScene]);

  // ── บันทึก (เช็กเวอร์ชัน · ชนกัน = รวมงาน 3 ทางแล้วบันทึกซ้ำ) ──
  const save = useCallback(async () => {
    if (!canEditRef.current) return;
    if (savingRef.current) { pendingRef.current = true; return; }
    const mine = sceneRef.current;
    const mineSig = flowSceneSig(mine);
    if (mineSig === savedSigRef.current) return;
    savingRef.current = true; setSaveState("saving");
    try {
      const res = await apiFetch("/api/canvas-sketch", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type: entityType, entity_id: entityId, scene: mine, base_rev: revRef.current }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      if (j.conflict) {
        const theirs = parseFlowScene(j.scene) ?? EMPTY_FLOW_SCENE;
        const merged = mergeFlowScenes(baseRef.current, sceneRef.current, theirs);
        revRef.current = Number(j.rev ?? 0) || 0;
        baseRef.current = theirs;
        savedSigRef.current = flowSceneSig(theirs);
        applyScene(merged, true);   // ลายเซ็นเปลี่ยน → ตัวตั้งเวลาบันทึกซ้ำให้เอง
        pushToast("info", t("มีคนแก้กระดานนี้พร้อมกัน — รวมงานให้แล้ว", "Someone else edited this board at the same time — changes merged"));
      } else {
        revRef.current = Number(j.rev ?? revRef.current + 1);
        baseRef.current = mine;
        savedSigRef.current = mineSig;
        setSavedAt(new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }));
      }
      setSaveState("saved");
    } catch (e) {
      console.error("[flowchart-board] save failed:", e);
      setSaveState("error");
    } finally {
      savingRef.current = false;
      if (pendingRef.current) { pendingRef.current = false; void save(); }
    }
  }, [entityType, entityId, t, pushToast, applyScene]);
  const saveRef = useRef(save); saveRef.current = save;

  // เนื้อหาเปลี่ยน → ตั้งเวลาบันทึก + จดประวัติย้อนกลับ (ไม่นับการเลือก/ซูม — ลายเซ็นไม่รวม)
  useEffect(() => {
    if (status !== "ready") return;
    const saveTimer = canEdit && sig !== savedSigRef.current ? setTimeout(() => void saveRef.current(), SAVE_MS) : null;
    const histTimer = setTimeout(() => recordHistory(), 400);
    return () => { if (saveTimer) clearTimeout(saveTimer); clearTimeout(histTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, status, canEdit]);

  // ปิดแท็บ/สลับแอป: บันทึกทันที + เตือนถ้ายังบันทึกไม่เสร็จ
  useEffect(() => {
    const dirtyNow = () => canEditRef.current && (savingRef.current || flowSceneSig(sceneRef.current) !== savedSigRef.current);
    const onBefore = (e: BeforeUnloadEvent) => { if (dirtyNow()) { void saveRef.current(); e.preventDefault(); e.returnValue = ""; } };
    const onHide = () => { if (document.visibilityState === "hidden" && dirtyNow()) void saveRef.current(); };
    window.addEventListener("beforeunload", onBefore);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onBefore);
      document.removeEventListener("visibilitychange", onHide);
      if (dirtyNow()) void saveRef.current();   // ออกจากหน้า (เปลี่ยนเมนู) → บันทึกของค้าง
    };
  }, []);

  // ── ย้อนกลับ / ทำซ้ำ ──
  function recordHistory() {
    const cur = sceneRef.current;
    const s = flowSceneSig(cur);
    if (s === stableRef.current.sig) return;
    pastRef.current.push(stableRef.current.scene);
    if (pastRef.current.length > HISTORY_MAX) pastRef.current.shift();
    futureRef.current = [];
    stableRef.current = { sig: s, scene: cur };
    setHistTick((x) => x + 1);
  }
  const undo = useCallback(() => {
    recordHistory();   // แก้ล่าสุดที่ยังไม่ถูกจด → จดก่อน แล้วค่อยย้อน
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(sceneRef.current);
    stableRef.current = { sig: flowSceneSig(prev), scene: prev };
    applyScene(prev); setHistTick((x) => x + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyScene]);
  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(sceneRef.current);
    stableRef.current = { sig: flowSceneSig(next), scene: next };
    applyScene(next); setHistTick((x) => x + 1);
  }, [applyScene]);
  const canUndo = pastRef.current.length > 0 || sig !== stableRef.current.sig;
  const canRedo = futureRef.current.length > 0;

  // ── คัดลอก / ตัด / วาง / ทำซ้ำ ──
  const selectedNow = () => nodesRef.current.filter((n) => n.selected).map((n) => n.id);
  /** ใส่กล่อง/เส้นชุดใหม่ลงกระดาน แล้วเลือกชุดใหม่ไว้ (ลากย้ายต่อได้ทันที) */
  const insertScene = (add: FlowScene) => {
    if (!add.nodes.length) return;
    const sel = new Set(add.nodes.map((n) => n.id));
    setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes(add, sel)]);
    setEdges((es) => [...es.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFEdges(add)]);
  };
  /** จุดวาง = เมาส์บนกระดาน · เมาส์ไม่อยู่บนกระดาน (เช่น กดปุ่ม "วาง") = กลางจอ */
  const pastePoint = () => {
    const r = wrapRef.current?.getBoundingClientRect();
    const p = pointerRef.current;
    if (r && p && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) return rf.screenToFlowPosition(p);
    return r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
  };
  const pasteClip = (clip: FlowClip) => {
    const at = pastePoint();
    const last = lastPasteRef.current;
    const count = last && Math.abs(last.x - at.x) < 1 && Math.abs(last.y - at.y) < 1 ? last.count + 1 : 0;   // วางซ้ำที่เดิม → เลื่อนเฉียงทีละขั้น
    lastPasteRef.current = { x: at.x, y: at.y, count };
    insertScene(placeFlowClip(clip, at, count * GRID * 2));
  };
  /** ลบกล่อง (+เส้นที่ต่ออยู่) · quiet = ไม่ขึ้นแจ้งผล "ย้อนกลับ" (เช่น ตัด Ctrl+X ที่ขึ้นแจ้งผลของตัวเองแล้ว) */
  const removeNodes = (ids: string[], quiet = false) => {
    const set = new Set(ids.filter((id) => nodesRef.current.some((n) => n.id === id)));
    if (!set.size) return;
    setNodes((ns) => ns.filter((n) => !set.has(n.id)));
    setEdges((es) => es.filter((e) => !set.has(e.source) && !set.has(e.target)));
    if (!quiet) noteRemovedRef.current(set.size, 0);
  };
  const removeEdges = (ids: string[]) => {
    const set = new Set(ids);
    if (!set.size) return;
    setEdges((es) => es.filter((e) => !set.has(e.id)));
    noteRemovedRef.current(0, set.size);
  };
  const copyToast = (n: number, cut = false) => pushToast("success", cut
    ? t(`ตัด ${n} กล่องแล้ว — ชี้ที่ที่จะวางแล้วกด Ctrl+V`, `Cut ${n} box(es) — point where to paste and press Ctrl+V`)
    : t(`คัดลอก ${n} กล่องแล้ว — ชี้ที่ที่จะวางแล้วกด Ctrl+V (วางในกระดานหน้าอื่นได้)`, `Copied ${n} box(es) — point where to paste and press Ctrl+V`));
  /** ปุ่ม "คัดลอก" (ไม่มีอีเวนต์คลิปบอร์ด) → เก็บข้อความอ่านง่ายลงคลิปบอร์ด + จำก้อนไว้ */
  const copyNodes = (ids: string[]) => {
    const clip = copyFlowSelection(sceneRef.current, ids);
    if (!clip) return;
    const text = flowClipText(clip) || "(flowchart)";
    rememberClip(text, serializeFlowClip(clip));
    setClipReady(true);
    void navigator.clipboard?.writeText(text).catch(() => { /* ไม่ได้สิทธิ์คลิปบอร์ด — ยังวางในกระดานได้จากที่จำไว้ */ });
    copyToast(clip.nodes.length);
  };
  const duplicateNodes = (ids: string[]) => {
    const clip = copyFlowSelection(sceneRef.current, ids);
    if (clip) insertScene(placeFlowClip(clip, null, GRID * 2));
  };
  const pasteRemembered = () => {
    const mem = recallClip();
    const clip = mem ? parseFlowClip(mem.json) : null;
    if (clip) pasteClip(clip);
    else { setClipReady(false); pushToast("info", t("ยังไม่ได้คัดลอกกล่องไว้", "Nothing copied yet")); }
  };
  // ตัวทำงานล่าสุด (อ่านผ่าน ref — ปุ่ม/คีย์ลัดไม่ต้องสร้างใหม่ทุกครั้งที่กระดานเปลี่ยน)
  const opsRef = useRef({ undo, redo, selectedNow, insertScene, pastePoint, pasteClip, removeNodes, removeEdges, copyToast, copyNodes, duplicateNodes, toggleFs });
  opsRef.current = { undo, redo, selectedNow, insertScene, pastePoint, pasteClip, removeNodes, removeEdges, copyToast, copyNodes, duplicateNodes, toggleFs };

  // คีย์ลัด (ทำงานเมื่อเมาส์อยู่บนกระดานหรือกำลังโฟกัสกระดาน · พิมพ์ในช่องข้อความอยู่ = ไม่ยุ่ง)
  useEffect(() => {
    const boardActive = () => { const w = boardRef.current; return !!w && (w.matches(":hover") || w.contains(document.activeElement)); };
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || !boardActive() || e.altKey) return;
      // F (ไม่กดปุ่มอื่นร่วม) = เต็มจอ / ออก — ดูปุ่มจริงบนแป้น ใช้ได้ทั้งแป้นไทย
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat && shortcutKey(e) === "f") { e.preventDefault(); opsRef.current.toggleFs(); return; }
      if (!(e.ctrlKey || e.metaKey)) return;
      const op = opsRef.current;
      const k = shortcutKey(e);   // ดูปุ่มจริงบนแป้น — แป้นพิมพ์ไทย Ctrl+Z ได้ "ผ" ถ้าดู e.key
      if (k === "a") {   // เลือกทุกกล่อง (ไม่ใช่ทุกตัวหนังสือในหน้า)
        e.preventDefault();
        window.getSelection()?.removeAllRanges();
        setNodes((ns) => ns.map((n) => (n.selected ? n : { ...n, selected: true })));
        return;
      }
      if (readOnlyRef.current) return;
      if (k === "z" && !e.shiftKey) { e.preventDefault(); op.undo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); op.redo(); }
      else if (k === "d") { e.preventDefault(); op.duplicateNodes(op.selectedNow()); }
    };
    // คลิปบอร์ด: ใช้อีเวนต์ copy/cut/paste ของเบราว์เซอร์ (ไม่ต้องขอสิทธิ์ · ใส่ได้หลายแบบในครั้งเดียว)
    const onCopyCut = (e: ClipboardEvent) => {
      if (isTyping(e.target) || isTyping(document.activeElement) || !boardActive() || !e.clipboardData) return;
      // เลือกตัวหนังสือบนหน้าไว้ + เมาส์ไม่ได้อยู่บนพื้นที่วาด → ให้เบราว์เซอร์คัดลอกตัวหนังสือตามปกติ
      const sel = window.getSelection();
      if (!wrapRef.current?.matches(":hover") && sel && !sel.isCollapsed && sel.toString().trim()) return;
      const cut = e.type === "cut";
      if (cut && readOnlyRef.current) return;
      const op = opsRef.current;
      const ids = op.selectedNow();
      const clip = copyFlowSelection(sceneRef.current, ids);
      if (!clip) return;
      e.preventDefault();
      const json = serializeFlowClip(clip);
      const text = flowClipText(clip) || "(flowchart)";
      e.clipboardData.setData("text/plain", text);
      e.clipboardData.setData(FLOW_CLIP_MIME, json);
      rememberClip(text, json);
      setClipReady(true);
      if (cut) op.removeNodes(ids, true);
      op.copyToast(clip.nodes.length, cut);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || isTyping(document.activeElement) || !boardActive() || readOnlyRef.current || !e.clipboardData) return;
      const op = opsRef.current;
      const dt = e.clipboardData;
      const text = dt.getData("text/plain");
      let clip = parseFlowClip(dt.getData(FLOW_CLIP_MIME));
      if (!clip) { const mem = recallClip(); if (mem && normText(text) && mem.text === normText(text)) clip = parseFlowClip(mem.json); }
      if (clip) { e.preventDefault(); op.pasteClip(clip); return; }
      if (text.trim()) {
        e.preventDefault();
        // ตารางจาก Excel/Sheets → โน้ตที่เลือกอยู่ (ยังไม่มีตาราง) หรือโน้ตใหม่
        const tb = tableFromText(text);
        if (tb) {
          const sel = op.selectedNow(), one = sel.length === 1 ? nodesRef.current.find((n) => n.id === sel[0] && n.type === "note" && !n.data.table) : undefined;
          if (one) actionsRef.current?.setNoteTable(one.id, tb.table);
          else op.insertScene({ ...EMPTY_FLOW_SCENE, nodes: [makeFlowNode("note", op.pastePoint(), t, { label: "", table: tb.table })] });
          if (tb.cut) actionsRef.current?.noteTableCut();
          return;
        }
        const node = textToFlowNode(text, op.pastePoint(), t);
        if (node) op.insertScene({ ...EMPTY_FLOW_SCENE, nodes: [node] });
        return;
      }
      if (Array.from(dt.items).some((i) => i.kind === "file")) {
        e.preventDefault();
        pushToast("info", t("กระดาน flowchart ยังวางรูป/ไฟล์ไม่ได้ — ใช้กล่องโฟลเดอร์ชี้ไปที่เก็บไฟล์แทน", "This flowchart board can't take images/files — use a folder box instead"));
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("copy", onCopyCut);
    document.addEventListener("cut", onCopyCut);
    document.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("copy", onCopyCut);
      document.removeEventListener("cut", onCopyCut);
      document.removeEventListener("paste", onPaste);
    };
  }, [t, pushToast]);

  // ── แก้กระดาน ──
  // กล่องระบบ (sys:) ไม่ได้อยู่ใน nodes — ลากกล่องที่ปลดล็อก = จดตำแหน่งลง pins · การเปลี่ยนอื่นของกล่องระบบไม่สน
  // ลากกรอบเลือกที่เริ่มในกรอบโซน = เลือกกล่องข้างใน ไม่เลือกตัวกรอบโซน (เลือกกรอบ = กดหัวกรอบ · เจ้าของสั่ง 2026-11-21)
  //   onSelectionStart/End ของ React Flow ไม่ยิงตอนลากที่ว่าง (selectionOnDrag) → อ่าน userSelectionActive จากที่เก็บของ React Flow แทน (แก้ 2026-11-22)
  const rfStore = useStoreApi();
  const marqueeRef = { get current() { return rfStore.getState().userSelectionActive; } };
  useEffect(() => {
    let prev = rfStore.getState().userSelectionActive;
    return rfStore.subscribe((st) => {
      const now = st.userSelectionActive;
      if (prev && !now) {   // ลากกรอบเลือกจบ → เอากรอบโซนออกจากที่เลือก (กันที่หลุดมาตอนปล่อยเมาส์)
        const drop = () => setNodes((ns) => (ns.some((n) => n.type === "zone" && n.selected) ? ns.map((n) => (n.type === "zone" && n.selected ? { ...n, selected: false } : n)) : ns));
        drop(); requestAnimationFrame(drop);
      }
      prev = now;
    });
  }, [rfStore]);
  const onNodesChange = useCallback((ch: NodeChange<BoardNode>[]) => {
    const own: NodeChange<FlowRFNode>[] = [];
    let moved: FlowPins | null = null;
    for (const c of ch) {
      const id = "id" in c ? c.id : null;
      if (id && (isSysId(id) || id === SYS_BG)) {
        if (c.type === "position" && c.position && isSysId(id)) (moved ??= {})[id] = { x: Math.round(c.position.x), y: Math.round(c.position.y) };
        continue;
      }
      if (marqueeRef.current && c.type === "select" && c.selected && nodesRef.current.find((n) => n.id === c.id)?.type === "zone") continue;
      own.push(c as NodeChange<FlowRFNode>);
    }
    if (moved) { const m = moved; setPins((p) => ({ ...p, ...m })); }
    if (own.length) setNodes((ns) => applyNodeChanges(own, ns));
    const gone = own.filter((c) => c.type === "remove").length;   // กด Del → แจ้งผลพร้อม "ย้อนกลับ"
    if (gone) noteRemovedRef.current(gone, 0);
  }, []);
  const onEdgesChange = useCallback((ch: EdgeChange[]) => {
    const own = ch.filter((c) => !("id" in c) || !isSysId(c.id));
    if (own.length) setEdges((es) => applyEdgeChanges(own, es));
    const gone = own.filter((c) => c.type === "remove").length;
    if (gone) noteRemovedRef.current(0, gone);
  }, []);
  // ลากหัวกรอบโซน → กล่องที่อยู่ในกรอบทั้งกล่องย้ายตาม (กล่องที่ React Flow ลากไปด้วยอยู่แล้ว = ข้าม ไม่ย้ายซ้ำ)
  const zoneDragRef = useRef<{ id: string; x: number; y: number; items: Map<string, { x: number; y: number }> } | null>(null);
  const onNodeDragStart = useCallback((_: unknown, bnode: BoardNode, bdragging: BoardNode[]) => {
    zoneDragRef.current = null;
    if (bnode.type !== "zone") return;
    const node = bnode as FlowRFNode, dragging = bdragging as FlowRFNode[];
    const box = (n: FlowRFNode) => ({ id: n.id, position: n.position, width: n.width ?? n.measured?.width ?? 0, height: n.height ?? n.measured?.height ?? 0 });
    const all = nodesRef.current;
    const inside = new Set(nodesInsideZone(box(node), all.map(box)));
    const movedByRF = new Set((dragging ?? []).map((n) => n.id));
    const items = new Map(all.filter((n) => inside.has(n.id) && !movedByRF.has(n.id)).map((n) => [n.id, { x: n.position.x, y: n.position.y }]));
    if (items.size) zoneDragRef.current = { id: node.id, x: node.position.x, y: node.position.y, items };
  }, []);
  const onNodeDrag = useCallback((_: unknown, node: BoardNode) => {
    const z = zoneDragRef.current;
    if (!z || z.id !== node.id) return;
    const dx = node.position.x - z.x, dy = node.position.y - z.y;
    setNodes((ns) => ns.map((n) => { const p = z.items.get(n.id); return p ? { ...n, position: { x: p.x + dx, y: p.y + dy } } : n; }));
  }, []);
  const onNodeDragStop = useCallback(() => { zoneDragRef.current = null; }, []);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    // เส้นจากคน = "รับผิดชอบหลัก" (คน → กล่องเสมอ · คน ↔ คน ไม่ต่อ · มีอยู่แล้วไม่ซ้ำ)
    const kindOf = (id: string) => nodesRef.current.find((n) => n.id === id)?.type;
    const sp = kindOf(c.source) === "person", tp = kindOf(c.target) === "person";
    if (sp || tp) {
      if (sp && tp) return;
      const person = sp ? c.source : c.target, box = sp ? c.target : c.source;
      setEdges((es) => (es.some((e) => e.source === person && e.target === box) ? es
        : [...es, { id: newFlowId("e"), source: person, target: box, sourceHandle: sp ? c.sourceHandle : c.targetHandle, targetHandle: sp ? c.targetHandle : c.sourceHandle, label: "", type: "flow", markerEnd: MARKER, data: { role: "main" } }]));
      return;
    }
    setEdges((es) => {
      const srcKind = nodesRef.current.find((n) => n.id === c.source)?.type as FlowKind | undefined;
      const label = autoEdgeLabel(srcKind, es.filter((e) => e.source === c.source).map((e) => String(e.label ?? "")), t);
      const shape = edgeShapeRef.current;
      return addEdge({ ...c, id: newFlowId("e"), type: "flow", markerEnd: MARKER, label, ...(shape !== "step" ? { data: { shape } } : {}) }, es);
    });
  }, [t]);

  /** สร้างกล่องถัดไปจากเมนู — ต่อจากกล่อง "คำถาม" = 2 กล่อง ใช่ / ไม่ใช่ (เท่าที่ยังขาด) · สีตามกล่องต้นทาง · หลบไม่ทับ */
  const createNext = useCallback((kind: FlowKind) => {
    const m = nextMenu; setNextMenu(null);
    if (!m) return;
    const src = nodesRef.current.find((n) => n.id === m.id); if (!src) return;
    const sb = boxOf(src as FlowRFNode);
    const srcKind = src.type as FlowKind;
    const yes = t("ใช่", "Yes"), no = t("ไม่ใช่", "No");
    const labels = edges.filter((e) => e.source === src.id).map((e) => String(e.label ?? ""));
    const count = srcKind === "question" ? Math.max(1, [yes, no].filter((l) => !labels.includes(l)).length) : 1;
    const rects = nodesRef.current.filter((n) => n.type !== "zone" && n.id !== src.id).map((n) => { const b = boxOf(n as FlowRFNode); return { x: b.position.x, y: b.position.y, w: b.width, h: b.height }; });
    const color = (src.data as FlowNodeData).color;
    const made: FlowSceneNode[] = [];
    const newEdges: Edge[] = [];
    const shape = edgeShapeRef.current;
    for (let i = 0; i < count; i++) {
      const node = makeFlowNode(kind, { x: 0, y: 0 }, t, color ? { color } : undefined);
      node.position = nextNodePos({ x: sb.position.x, y: sb.position.y, w: sb.width, h: sb.height }, m.side, { w: node.width, h: node.height },
        [...rects, ...made.map((x) => ({ x: x.position.x, y: x.position.y, w: x.width, h: x.height }))]);
      made.push(node);
      const label = autoEdgeLabel(srcKind, labels, t); labels.push(label);
      newEdges.push({ id: newFlowId("e"), source: src.id, sourceHandle: m.side, target: node.id, targetHandle: OPPOSITE_SIDE[m.side], type: "flow", markerEnd: MARKER, label, ...(shape !== "step" ? { data: { shape } } : {}) });
    }
    setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: made }, new Set([made[0].id]))]);
    setEdges((es) => [...es, ...newEdges]);
    setRecentKind(kind);
    try { localStorage.setItem("flowchart-next-kind", kind); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ }
    const first = made[0].id;
    if (kind === "storage") setPlacePick({ id: first });
    else if (kind === "page") setPagePick({ id: first });
    else if (kind === "action") setTimeout(() => setActPick({ id: first }), 60);
    else if (kind === "program") setTimeout(() => setProgPick({ id: first }), 60);
    else if (kind === "file") setTimeout(() => setFilePick({ id: first }), 60);   // รอกล่องขึ้นจอ แผงจะได้เกาะถูกที่
    else setTimeout(() => setAutoEditId(first), 30);   // รอกล่องขึ้นจอก่อน แล้วเข้าโหมดพิมพ์
  }, [nextMenu, edges, t]);

  const addNode = useCallback((kind: FlowKind, data?: Partial<FlowNodeData>) => {
    const r = wrapRef.current?.getBoundingClientRect();
    const n = nodesRef.current.length;
    const center = r ? rf.screenToFlowPosition({ x: r.left + r.width / 2 + (n % 5) * GRID, y: r.top + r.height / 2 + (n % 5) * GRID }) : { x: 0, y: 0 };
    const node = makeFlowNode(kind, center, t, data);
    setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: [node] }, new Set([node.id]))]);
  }, [rf, t]);

  const insertStarter = useCallback(() => {
    if (!starter) return;
    const add = cloneFlowSceneAt(starter(t), sceneRef.current);
    setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes(add)]);
    setEdges((es) => [...es, ...toRFEdges(add)]);
    setTimeout(() => { void rf.fitView({ padding: 0.2, maxZoom: 1, duration: 300 }); }, 60);
  }, [starter, t, rf]);

  const openFolder = useCallback((path: string) => {
    if (!path) return;
    const touchOnly = window.matchMedia("(hover: none)").matches;   // มือถือเปิดโฟลเดอร์ในคอมไม่ได้ → คัดลอกอย่างเดียว
    void copyText(path).then((ok) => {
      if (!ok) pushToast("error", t(`คัดลอกไม่สำเร็จ — ที่อยู่คือ ${path}`, `Copy failed. The path is ${path}`));
      else if (touchOnly) pushToast("success", t("คัดลอกที่อยู่โฟลเดอร์แล้ว", "Folder path copied"));
      else pushToast("success", t("คัดลอกที่อยู่แล้ว กำลังเปิดโฟลเดอร์… ถ้าไม่เปิด วางใน File Explorer ได้เลย (หรือติดตั้งตัวเปิดโฟลเดอร์ที่หน้าโปรแกรมของฉัน)", "Path copied, opening the folder… If nothing opens, paste it in File Explorer (or install the folder opener from My programs)"));
    });
    if (!touchOnly) openCanvasFolder(path);
  }, [pushToast, t]);

  const openProgram = useCallback((p: FlowProgram) => {
    if (p.kind === "nas" && p.nas_path) { openFolder(p.nas_path); return; }
    if (!p.url) return;
    const a = document.createElement("a");
    a.href = p.url; a.download = ""; a.rel = "noopener noreferrer"; document.body.appendChild(a); a.click(); a.remove();
    pushToast("success", t("กำลังดาวน์โหลด — ดูในโฟลเดอร์ดาวน์โหลด", "Downloading — check your Downloads folder"));
  }, [openFolder, pushToast, t]);
  /** ใส่/แก้/ลบตารางในโน้ต — ใส่ครั้งแรกหรือคอลัมน์เพิ่ม = กล่องกว้างขึ้นให้พออ่าน (สูงขึ้นเองตามเนื้อหา) */
  const setNoteTable = useCallback((id: string, table: NoteTable | null) => setNodes((ns) => ns.map((n) => {
    if (n.id !== id) return n;
    const { table: old, ...rest } = n.data;
    if (!table) return { ...n, data: rest };
    const more = !old || (old.rows[0]?.length ?? 0) < (table.rows[0]?.length ?? 0), b = boxOf(n), s = noteTableSize(table);
    return { ...n, data: { ...rest, table }, ...(more ? { width: Math.max(b.width, s.w), height: old ? b.height : b.height + s.h } : {}) };
  })), []);
  const noteTableCut = useCallback(() => pushToast("warning", t("ตารางใหญ่เกิน ใส่ให้ได้ 60 แถว 10 คอลัมน์แรก", "Table too large — only 60 rows and 10 columns fit")), [pushToast, t]);

  // กล่องที่เลือก — คงตัวเดิมไว้ถ้าการเลือกไม่เปลี่ยน (ลากกล่องอยู่ ไม่ต้องวาดทุกกล่องใหม่)
  const selKey = nodes.filter((n) => n.selected).map((n) => n.id).join("|");
  const selectedIds = useMemo(() => (selKey ? selKey.split("|") : []), [selKey]);
  // กล่อง "หน้าใน ERP": โหลดเมนูจริงเฉพาะตอนกระดานมีกล่องนี้ (แคชเดียวกับแถบเมนู) → ชื่อแอปล่าสุด + เตือนถ้าหน้าหลุดจากเมนู
  const hasPage = nodes.some((n) => n.type === "page");
  const menu = useMenuPages(hasPage);
  // กล่องไฟล์แบบประเภทงาน: ชื่อ/ไอคอนล่าสุดจากชุดกลาง (โหลดเฉพาะกระดานที่มีกล่องนี้)
  const kindKey = useMemo(() => nodes.map((n) => n.data.fileKind).filter(Boolean).join(","), [nodes]);
  const fileKinds = useFileKinds(!!kindKey).set?.kinds ?? null;
  const kindCounts = useMemo(() => { const c: Record<string, number> = {}; for (const k of kindKey ? kindKey.split(",") : []) c[k] = (c[k] ?? 0) + 1; return c; }, [kindKey]);
  const hasAction = nodes.some((n) => n.type === "action");
  const actionKinds = useFileKinds(hasAction, "action").set?.kinds ?? null;
  const hasProgram = nodes.some((n) => n.type === "program");
  const programs = usePrograms(hasProgram).list;
  const programNames = useFileKinds(hasProgram, "program").set?.kinds ?? null;
  // กล่องที่เก็บผูกกฎจริง: โหลดกฎเฉพาะตอนมีกล่องผูกกฎ / เปิดป๊อปเลือกกฎ
  const hasRule = nodes.some((n) => n.type === "storage" && !!n.data.rule);
  const storageRules = useStorageRules(hasRule || !!rulePick);
  const actions = useMemo<FlowBoardActions>(() => ({
    autoEditId,
    clearAutoEdit: () => setAutoEditId(null),
    editRule: (id) => setRulePick({ id }),
    editIcon: (id) => setIconPick({ id }),
    editAppIcon: (id) => setAppPick({ id }),
    setKind: (id, kind) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, type: kind } : n))),
    ruleCheck: (data) => {
      if (!data.rule) return null;
      if (!storageRules.rules) return "loading";
      return planRuleCheck(data.place, storageRules.rules.find((r) => r.rule_key === data.rule) ?? null);
    },
    readOnly, t, openFolder, selectedIds,
    editFileTypes: (id) => setFilePick({ id }),
    fileKinds,
    editAction: (id) => setActPick({ id }),
    actionKinds,
    programs, programNames, openProgram, setNoteTable, noteTableCut,
    editProgram: (id) => setProgPick({ id }),
    showHowto: (id, program) => setHowto({ id, program }),
    editFolderPath: (id) => setPathPick(id),
    editPlace: (id) => setPlacePick({ id }),
    editPage: (id) => setPagePick({ id }),
    openPage: (href) => { window.open(href, "_blank", "noopener"); },
    pageInfo: (href, app) => {
      if (menu.status !== "ready") return null;
      const p = findMenuPage(menu.menus, menu.apps, href, app);
      return p ? { appName: p.app ? p.appName : "", appIcon: p.appIcon, missing: false } : { appName: "", appIcon: null, missing: true };
    },
    copyNodes: (ids) => opsRef.current.copyNodes(ids),
    duplicateNodes: (ids) => opsRef.current.duplicateNodes(ids),
    removeNodes: (ids) => opsRef.current.removeNodes(ids),
    // เลือกจุดสีชุด = ล้างสีพื้น/เส้นที่ตั้งเองด้วย (ไม่งั้นกดจุดสีแล้วดูเหมือนไม่เปลี่ยน)
    setColor: (ids, color) => { const set = new Set(ids); setNodes((ns) => ns.map((n) => { if (!set.has(n.id)) return n; const d = { ...n.data, color }; delete d.fill; delete d.stroke; return { ...n, data: d }; })); },
    iconScaleOf: (ids) => {
      const set = new Set(ids);
      const first = nodesRef.current.find((n) => set.has(n.id) && iconBoxBaseSize(boxOf(n)));
      return first ? flowIconScale(boxOf(first)) : null;
    },
    stepIconScale: (ids, dir) => {
      const set = new Set(ids);
      const first = nodesRef.current.find((n) => set.has(n.id) && iconBoxBaseSize(boxOf(n)));
      if (!first) return;
      const next = dir === 0 ? 1 : nextIconScale(flowIconScale(boxOf(first)), dir);   // หลายกล่อง = ทุกกล่องได้ขนาดเดียวกัน
      setNodes((ns) => ns.map((n) => {
        if (!set.has(n.id)) return n;
        const r = resizeIconBox(boxOf(n), next);
        return r ? { ...n, ...r } : n;
      }));
    },
    meName,
    recentShapes,
    boardStyle,
    boardTheme,
    capturingId,
    todoTags: todoTags ?? DEFAULT_TODO_TAGS,
    linkFrom,
    itemLinks: (nodeId, itemId, side) => edgesOfItem(edges, nodeId, itemId)
      .filter((e) => !side || (e.source === nodeId ? e.sourceHandle : e.targetHandle) === itemHandleId(itemId, side))
      .map((e) => (e.source === nodeId ? e.target : e.source)),
    removeItemEdges: (nodeId, itemIds) => setEdges((es) => es.filter((e) => !itemIds.some((it) => edgesOfItem([e], nodeId, it).length))),
    focusNode: (nodeId) => { void rf.fitView({ nodes: [{ id: nodeId }], padding: 0.6, maxZoom: 1.4, duration: 400 }); if (!isSysId(nodeId)) setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === nodeId }))); },
    setTodoTags: (g) => setTodoTags(g && g.length ? g : null),
    // กดปุ่มตา = เปิด/ปิด (เจ้าของสั่ง 2026-11-22 เอาการชี้ค้างออก เหลือแต่กดตา)
    peekPage: (href, label, rect) => { if (!rect) return; setPeek((cur) => (cur && cur.href === href ? null : { href, label, rect })); },
    openPagePreview: (href, label) => { setPeek(null); setBigPage({ href, label }); },
    togglePagePeek: (id) => {
      const n = nodesRef.current.find((x) => x.id === id); if (!n || !n.data.href) return;
      const on = !n.data.peek?.on;
      setNodes((ns) => ns.map((x) => (x.id !== id ? x : { ...x, ...(on ? { width: Math.max(boxOf(x).width, 300), height: Math.max(boxOf(x).height, 270) } : {}), data: { ...x.data, peek: { ...(x.data.peek ?? {}), on } } })));
      if (on && !n.data.peek?.img) setTimeout(() => actionsRef.current?.capturePage(id), 50);   // ยังไม่มีภาพ → ถ่ายให้เลย
    },
    capturePage: (id) => {
      const n = nodesRef.current.find((x) => x.id === id); if (!n?.data.href || capturingId) return;
      setCapturingId(id);
      captureCardImage(n.data.href)
        .then((img) => { setNodes((ns) => ns.map((x) => (x.id !== id ? x : { ...x, data: { ...x.data, peek: { ...(x.data.peek ?? {}), on: true, img, at: new Date().toISOString() } } }))); pushToast("success", t("ถ่ายภาพหน้าแล้ว", "Page picture saved")); })
        .catch((e) => pushToast("error", (e as Error).message || t("ถ่ายภาพหน้าไม่สำเร็จ", "Could not take the picture")))
        .finally(() => setCapturingId(null));
    },
    setStyle: (ids, style) => {
      const set = new Set(ids);
      setNodes((ns) => ns.map((n) => { if (!set.has(n.id) || n.type === "zone") return n; const d = { ...n.data }; if (style) d.style = style; else delete d.style; return { ...n, data: d }; }));
    },
    setShape: (ids, target) => {
      const set = new Set(ids);
      setNodes((ns) => ns.map((n) => { if (!set.has(n.id)) return n; const r = reshapeNode(n.type as FlowKind, n.data, target); return r ? { ...n, type: r.type, data: r.data } : n; }));
      if (target !== "step" && target !== "start" && target !== "question") rememberShape(target);
    },
    updateData: (id, patch) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n))),
    formatNodes: (ids, op) => {
      const set = new Set(ids);
      setNodes((ns) => ns.map((n) => {
        if (!set.has(n.id)) return n;
        const d: FlowNodeData = { ...n.data };
        const pal = FLOW_PALETTE[nodeColor(n.type as FlowKind, d)];
        if (op.clear) { delete d.rich; delete d.align; }
        if (op.wrap) d.rich = wrapRich(d.rich || plainToRich(d.label, pal.sub), op.wrap);
        if (op.align) d.align = op.align;
        if (op.fill !== undefined) { if (op.fill) d.fill = op.fill; else delete d.fill; }
        if (op.stroke !== undefined) { if (op.stroke) d.stroke = op.stroke; else delete d.stroke; }
        if (op.font !== undefined) { if (op.font) d.font = op.font; else delete d.font; }
        return { ...n, data: d };
      }));
    },
    foldFileSubs: (ids, fold) => setNodes((ns) => ns.map((n) => { const r = ids.includes(n.id) ? setFileSubsFold(boxOf(n), fold) : null; return r ? { ...n, ...r } : n; })),
    growNode: (id, w, h) => setNodes((ns) => ns.map((n) => {
      if (n.id !== id) return n;
      const b = boxOf(n), nw = Math.max(b.width, Math.round(w)), nh = Math.max(b.height, Math.round(h));
      return nw === b.width && nh === b.height ? n : { ...n, width: nw, height: nh };
    })),
    setEdgeLabel: (id, label) => setEdges((es) => es.map((e) => (e.id === id ? { ...e, label } : e))),
    setEdgeShape: (ids, shape) => { const set = new Set(ids); setEdges((es) => es.map((e) => (set.has(e.id) ? withShape(e, shape) : e))); },
    setEdgeColor: (ids, color) => { const set = new Set(ids); setEdges((es) => es.map((e) => (set.has(e.id) ? withColor(e, color) : e))); },
    openLine: onItemClick ? (id) => onItemClick({ kind: "line", id }) : undefined,
    edgeBadge,
    nodeBadge,
    setEdgeAnim: (ids, anim) => { const set = new Set(ids); setEdges((es) => es.map((e) => (set.has(e.id) ? withEdgeData(e, { anim }) : e))); },
    setEdgeBend: (id, bend) => setEdges((es) => es.map((e) => (e.id === id ? withEdgeData(e, { bend }) : e))),
    setStatus: (ids, status) => { const set = new Set(ids); setNodes((ns) => ns.map((n) => (set.has(n.id) && n.type !== "zone" ? { ...n, data: { ...n.data, status: status ?? undefined } } : n)) as typeof ns); },
    editEdgeLabel: (id) => {
      const cur = String(edges.find((e) => e.id === id)?.label ?? "");
      void askText({ title: t("ป้ายบนเส้น", "Line label"), initial: cur, placeholder: t("เช่น ใช่ / ไม่ใช่ / ถ้าเป็นรูปสินค้า", "e.g. Yes / No / If product image"), confirmText: t("ใช้ป้ายนี้", "Use label") })
        .then((v) => { if (v !== null) setEdges((es) => es.map((e) => (e.id === id ? { ...e, label: v.trim() } : e))); });
    },
    removeEdge: (id) => opsRef.current.removeEdges([id]),
  }), [readOnly, t, openFolder, selectedIds, edges, menu.status, menu.menus, menu.apps, storageRules.rules, autoEditId, meName, recentShapes, rememberShape, boardStyle, boardTheme, capturingId, todoTags, linkFrom, onItemClick, edgeBadge, nodeBadge, fileKinds, actionKinds, programs, programNames, openProgram, setNoteTable, noteTableCut]);
  const actionsRef = useRef<FlowBoardActions | null>(null); actionsRef.current = actions;
  // 🧑 คนบนกระดาน (./person-node) — กล่องไหนมีคนดูแล · เปลี่ยนบทบาทเส้น · เปิดการ์ดคน
  const personIds = useMemo(() => nodes.filter((n) => n.type === "person").map((n) => n.id).join(","), [nodes]);
  const ownedKey = useMemo(() => {
    const ps = new Set(personIds ? personIds.split(",") : []);
    return [...new Set(edges.filter((e) => ps.has(e.source)).map((e) => e.target))].sort().join(",");
  }, [edges, personIds]);
  const peopleCtx = useMemo<FlowPeopleCtxValue | null>(() => (people ? {
    ...people, t, readOnly, readySince,
    owned: new Set(ownedKey ? ownedKey.split(",") : []),
    hasPeople: !!personIds,
    setRole: (edgeId, role) => setEdges((es) => es.map((e) => (e.id === edgeId && isPersonRole(role) ? withEdgeData(e, { role }) : e))),
    removeNodes: (ids) => opsRef.current.removeNodes(ids),
    openPerson: onItemClick ? (id) => onItemClick({ kind: "box", id }) : undefined,
  } : null), [people, t, readOnly, readySince, ownedKey, personIds, onItemClick]);

  // ── ชั้นล็อก → กล่อง/เส้นของ React Flow (ไม่อยู่ใน nodes/edges — ไม่ถูกบันทึก ยกเว้นตำแหน่งที่ย้าย) ──
  const lockedById = useMemo(() => new Map((locked?.boxes ?? []).map((b) => [b.id, b])), [locked?.boxes]);
  const sysNodes = useMemo<BoardNode[]>(() => {
    if (!locked) return [];
    const out: BoardNode[] = [];
    if (locked.backdrop) {
      const { width: w, height: h, content } = locked.backdrop;
      out.push({ id: SYS_BG, type: "sysBg", position: { x: 0, y: 0 }, width: w, height: h, measured: { width: w, height: h }, data: { content }, draggable: false, selectable: false, connectable: false, focusable: false, zIndex: -2 } as SysBgRFNode);
    }
    for (const b of locked.boxes) {
      const p = boxAt(b, pins), open = unlocked.has(b.id);
      out.push({
        id: sysId(b.id), type: "sys", position: { x: p.x, y: p.y }, width: b.w, height: b.h, measured: { width: b.w, height: b.h },
        data: { lid: b.id, unlocked: open }, draggable: open && !readOnly, selectable: false, deletable: false, focusable: false,
      } as SysRFNode);
    }
    return out;
  }, [locked, pins, unlocked, readOnly]);
  const sysEdges = useMemo<Edge[]>(() => {
    if (!locked) return [];
    const out: Edge[] = [];
    for (const l of locked.lines) {
      const path = lockedLinePath(l, lockedById, pins);
      if (!path) continue;
      const data: SysEdgeData = { path, color: l.color, dash: l.dash, width: l.width, text: l.text, dot: l.dot, title: l.title, opacity: l.opacity };
      out.push({
        id: sysId(l.id), source: sysId(l.source), target: sysId(l.target), sourceHandle: "r", targetHandle: "l", type: "sys",
        data: data as unknown as Record<string, unknown>, selectable: false, deletable: false, focusable: false, reconnectable: false,
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: l.color },
      });
    }
    return out;
  }, [locked, lockedById, pins]);
  // 🎤 ภาพร่างคำสั่งเสียง: กล่องใหม่/ที่ย้าย = สำเนาเส้นประ (id "vg:") · กล่องที่แก้ = โชว์ค่าใหม่ทับ · ที่จะลบ = จางแดง — แค่ที่จอ ไม่แตะ nodes/edges
  const voiceView = useMemo(() => {
    if (!voicePrev) return null;
    const r = voicePrev.result;
    const byId = new Map(r.scene.nodes.map((n) => [n.id, n]));
    const ghostOf = new Set([...r.added, ...r.moved]);
    const gid = (id: string) => (ghostOf.has(id) ? VG + id : id);
    const ghosts = [...ghostOf].flatMap((id) => { const n = byId.get(id); return n ? [{
      id: VG + n.id, type: n.type, position: n.position, width: n.width, height: n.height, data: n.data, className: "fc-voice-ghost",
      draggable: false, selectable: false, connectable: false, deletable: false, focusable: false, zIndex: n.type === "zone" ? 4 : 5,
    } as FlowRFNode] : []; });
    const fresh = new Set(r.newEdges);
    const ghostEdges: Edge[] = r.scene.edges.filter((e) => fresh.has(e.id)).map((e) => ({
      id: VG + e.id, source: gid(e.source), target: gid(e.target), sourceHandle: e.sourceHandle, targetHandle: e.targetHandle, label: e.label, type: "flow",
      className: "fc-voice-ghost-edge", markerEnd: { ...MARKER, color: "#2563eb" }, selectable: false, deletable: false, focusable: false, reconnectable: false,
    }));
    return { ghosts, ghostEdges, touched: new Map(r.changed.map((id) => [id, byId.get(id)!])), removed: new Set(r.removed), moved: new Set(r.moved) };
  }, [voicePrev]);
  const ownNodes = useMemo<BoardNode[]>(() => {
    if (!voiceView) return found ? nodes.map((n) => (found.has(n.id) ? { ...n, className: "fc-found" } : n)) : nodes;
    return [...nodes.map((n) => {
      const tn = voiceView.touched.get(n.id);
      if (tn) return { ...n, data: tn.data, width: tn.width, height: tn.height, className: "fc-voice-touch" };
      if (voiceView.removed.has(n.id)) return { ...n, className: "fc-voice-del" };
      if (voiceView.moved.has(n.id)) return { ...n, className: "fc-voice-moved" };
      return n;
    }), ...voiceView.ghosts];
  }, [nodes, voiceView, found]);
  const shownNodes = useMemo<BoardNode[]>(() => (locked && hideOwn ? sysNodes : [...sysNodes, ...ownNodes]), [locked, hideOwn, sysNodes, ownNodes]);
  const shownEdges = useMemo<Edge[]>(() => (locked && hideOwn ? sysEdges : [...sysEdges, ...edges, ...(voiceView?.ghostEdges ?? [])]), [locked, hideOwn, sysEdges, edges, voiceView]);
  /** จุดกลางจอบนกระดาน (วางกล่องใหม่ที่ไม่มีกล่องให้เกาะ) */
  const viewCenter = () => {
    const r = wrapRef.current?.getBoundingClientRect();
    return r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
  };
  const voiceGetBoard = useCallback(() => summarizeBoard(sceneRef.current, nodesRef.current.filter((n) => n.selected).map((n) => n.id)), []);
  const voicePreview = (ops: BoardVoiceOp[], refs: BoardRefMap) => {
    const result = applyBoardOps(sceneRef.current, ops, refs, { by: meName, center: viewCenter(), t });
    const empty = !result.added.length && !result.changed.length && !result.removed.length && !result.moved.length && !result.newEdges.length;
    setVoicePrev(empty ? null : { ops, refs, result });
    const look = [...result.added, ...result.moved].map((id) => ({ id: VG + id })).concat([...result.changed, ...result.removed].map((id) => ({ id })));
    if (look.length) setTimeout(() => { void rf.fitView({ nodes: look, padding: 0.35, maxZoom: 1.2, duration: 350 }); }, 60);
    return { skipped: result.skipped, empty };
  };
  const voiceCancel = useCallback(() => setVoicePrev(null), []);
  const voiceApply = () => {
    if (!voicePrev || readOnlyRef.current) return;
    // คิดใหม่จากกระดานล่าสุด (เผื่อมีคนแก้ระหว่างรอ) → 1 ขั้นในประวัติ
    const r = applyBoardOps(sceneRef.current, voicePrev.ops, voicePrev.refs, { by: meName, center: viewCenter(), t });
    recordHistory();
    applyScene(r.scene);
    const pick = new Set([...r.added, ...r.changed, ...r.moved]);
    if (pick.size) setNodes((ns) => ns.map((n) => (pick.has(n.id) ? { ...n, selected: true } : n)));
    setVoicePrev(null);
    toast.action(`${boardResultLine(r)} — บันทึกอัตโนมัติ`, t("ย้อนกลับ", "Undo"), () => undo(), { variant: "success", ms: 15000 });
  };
  const lockedCtx = useMemo<FlowLockedActions | null>(() => (locked ? { renderBox: locked.renderBox, canChange: !readOnly } : null), [locked, readOnly]);
  const stale = useMemo(() => (locked ? staleEdges(edges, lockedById.keys()) : []), [locked, edges, lockedById]);
  const movedCount = locked ? Object.keys(livePins(pins, lockedById.keys())).length : 0;
  const toggleUnlock = (id: string) => {
    if (readOnly) return;
    const lid = unSysId(id), label = lockedById.get(lid)?.label ?? "";
    const wasOpen = unlocked.has(lid);
    setUnlocked((s) => { const n = new Set(s); if (wasOpen) n.delete(lid); else n.add(lid); return n; });
    pushToast("info", wasOpen
      ? t(`ล็อก "${label}" แล้ว`, `Locked "${label}"`)
      : t(`ปลดล็อก "${label}" แล้ว — ลากย้ายได้ · ดับเบิลคลิกอีกครั้ง = ล็อกกลับ`, `Unlocked "${label}" — drag to move · double-click again to lock`));
  };
  const resetPins = () => { setPins({}); setUnlocked(new Set()); pushToast("success", t("คืนตำแหน่งกล่องของระบบแล้ว (กดย้อนกลับได้)", "System boxes moved back (undo available)")); };
  const toggleHide = () => {
    const next = !hideOwn;
    setHideOwn(next);
    try { localStorage.setItem(hideKey, next ? "1" : "0"); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ }
  };
  const removeStale = () => { const s = new Set(stale); setEdges((es) => es.filter((e) => !s.has(e.id))); };

  // หน้าแม่สั่งไปหากล่องระบบ (locked.focus)
  const focusN = locked?.focus?.n ?? 0, focusId = locked?.focus?.id ?? "";
  const focusIds = locked?.focus?.ids;
  useEffect(() => {
    if (!focusN || !focusId) return;
    if (focusIds?.length) { void rf.fitView({ nodes: focusIds.map((id) => ({ id: sysId(id) })), padding: 0.12, maxZoom: 1.2, duration: 400 }); return; }
    void rf.fitView({ nodes: [{ id: sysId(focusId) }], padding: 0.8, maxZoom: 1.2, duration: 400 });
  }, [focusN, focusId, rf]);

  // ── ค้นหากล่อง + ซูมไปหา ──
  const [findQ, setFindQ] = useState("");
  const findItems = useMemo(() => [
    ...(locked?.boxes ?? []).map((b) => ({ id: sysId(b.id), label: b.label })),
    ...(locked && hideOwn ? [] : nodes.map((n) => ({ id: n.id, label: (n.type === "action" ? Object.values(actionView(n.data, actionKinds, t)).slice(0, 2).join(" ").trim() : n.type === "program" ? ((v) => `${v.title} ${v.own}`.trim())(programView(n.data, programs, programNames, t)) : fileKindView(n.data, fileKinds, t)?.label ?? n.data.label).replace(/\n/g, " ") }))),
  ], [locked, hideOwn, nodes, fileKinds, actionKinds, programs, programNames, t]);
  const findHits = useMemo(() => searchBoxes(findItems, findQ), [findItems, findQ]);
  // ── หาตามประเภทงานของไฟล์: พิมพ์ชื่อประเภท → ไฮไลต์ทุกกล่องของประเภทนั้น ──
  useEffect(() => { if (!found) return; const id = setTimeout(() => setFound(null), 6000); return () => clearTimeout(id); }, [found]);
  const kindHits = useMemo(() => {
    const q = findQ.trim().toLowerCase();
    if (!q || (locked && hideOwn)) return [];
    return (fileKinds ?? []).filter((k) => kindCounts[k.key] && (k.name.toLowerCase().includes(q) || k.name_en.toLowerCase().includes(q)));
  }, [findQ, fileKinds, kindCounts, locked, hideOwn]);
  const subHits = useMemo(() => (locked && hideOwn ? [] : searchFileSubs(nodes, fileKinds, findQ, t)), [locked, hideOwn, nodes, fileKinds, findQ, t]);
  const showKind = (key: string) => showBoxes(nodesRef.current.filter((n) => n.data.fileKind === key).map((n) => n.id));
  const showBoxes = (ids: string[]) => {
    setFindQ(""); setFilePick(null);
    if (!ids.length) return;
    setFound(new Set(ids));
    void rf.fitView({ nodes: ids.map((id) => ({ id })), padding: 0.4, maxZoom: 1.2, duration: 400 });
  };
  // ── งานค้างทั้งผัง: ทุกข้อที่ยังไม่ติ๊กในกล่องรายการงาน (เจ้าของสั่ง 2026-11-20 ข้อ 3) ──
  // อนิเมชันกรอบประ/เส้นวิ่ง: ปิดได้ทั้งกระดาน (จำต่อเครื่อง) · เครื่องที่ตั้ง "ลดการเคลื่อนไหว" หยุดเองผ่าน CSS
  const [animOff, setAnimOff] = useState(false);
  useEffect(() => { try { setAnimOff(localStorage.getItem(ANIM_OFF_KEY) === "1"); } catch { /* โหมดส่วนตัว */ } }, []);
  const toggleAnim = () => setAnimOff((v) => { const next = !v; try { localStorage.setItem(ANIM_OFF_KEY, next ? "1" : "0"); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ } return next; });
  const hasAnim = useMemo(() => nodes.some((n) => (n.data as { status?: string } | undefined)?.status === "doing") || edges.some((e) => (e.data as { anim?: string } | undefined)?.anim === "on"), [nodes, edges]);
  const [todoOpen, setTodoOpen] = useState(false);
  const hasTodoBox = !(locked && hideOwn) && nodes.some((n) => n.type === "todo");
  const pending = useMemo(() => (hasTodoBox ? openTodos(nodes, todoTags ?? DEFAULT_TODO_TAGS) : []), [hasTodoBox, nodes, todoTags]);
  // ── อัตโนมัติ N: ทุกกฎบนกระดาน แยกตามสถานะ (เจ้าของสั่ง 2026-11-20 ข้อ 4) ──
  const [autoOpen, setAutoOpen] = useState(false);
  // ฟอนต์ที่กล่องใช้ → โหลดจาก Google Fonts ครั้งเดียวต่อชุด
  const fontKey = useMemo(() => {
    const fonts = new Set<string>();
    const bf = flowStyleFont(boardStyle); if (bf) fonts.add(bf);
    for (const n of nodes) { if (n.data.font) fonts.add(n.data.font); const sf = isFlowStyle(n.data.style) ? flowStyleFont(n.data.style) : undefined; if (sf) fonts.add(sf); }
    return [...fonts].sort().join("|");
  }, [nodes, boardStyle]);
  useFontLink(googleFontsPreviewHref(fontKey ? fontKey.split("|") : []));
  const autos = useMemo(() => (locked && hideOwn ? [] : listAutos(nodes)), [locked, hideOwn, nodes]);
  const goTo = (id: string) => {
    setFindQ(""); setTodoOpen(false); setAutoOpen(false);
    void rf.fitView({ nodes: [{ id }], padding: 0.6, maxZoom: 1.4, duration: 400 });
    if (!isSysId(id)) setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
  };

  // ── บันทึกเป็นรูป (ตัวแปลงกลาง lib/html-to-png) ──
  const exportImage = async () => {
    const s = sceneRef.current;
    if (!s.nodes.length) { pushToast("warning", t("กระดานยังว่าง", "The board is empty")); return; }
    setExporting(true);
    try {
      const { html, width, height: h } = flowSceneToHtml(applyPrograms(applyActionKinds(applyFileKinds(s, fileKinds, t), actionKinds, t), programs, programNames, t));
      const scale = fitImageScale(width, h, 2);
      if (!scale) throw new Error(t("แผนผังใหญ่เกินจะทำเป็นรูปเดียว", "The chart is too large for one image"));
      const blob = await htmlToPngBlob(html, { width, scale });
      downloadBlob(blob, imageFileName(fileName, "png"));
      pushToast("success", t("บันทึกรูปแล้ว — ดูในโฟลเดอร์ดาวน์โหลด", "Image saved — check your Downloads folder"));
    } catch (e) {
      pushToast("error", (e as Error).message || t("สร้างรูปไม่สำเร็จ", "Could not create the image"));
    } finally { setExporting(false); }
  };

  // ── 🖱️ เมนูคลิกขวา (ของกลาง useContextMenu · เจ้าของเลือก 2026-12-20) ──
  // กล่อง / คน / เส้น / ที่ว่าง ได้คำสั่งต่างกัน · หน้าแม่เติมคำสั่งของตัวเองผ่าน contextItems · คำสั่งลบไปท้ายเมนูเอง (ของกลาง)
  const addNodeAt = (kind: FlowKind, at: { x: number; y: number }) => {
    const node = makeFlowNode(kind, at, t);
    setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: [node] }, new Set([node.id]))]);
    setTimeout(() => setAutoEditId(node.id), 30);
  };
  const openCtx = (target: FlowContextTarget, client: { clientX: number; clientY: number } | null, sheet = false) => {
    const ro = readOnlyRef.current;
    const op = opsRef.current;
    const items: ContextMenuItem[] = [];
    let title: string | undefined;
    const extra = contextItemsRef.current?.(target) ?? [];
    const wr = wrapRef.current?.getBoundingClientRect();
    const flat = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 60);
    if (target.kind === "box" || target.kind === "person") {
      const n = nodesRef.current.find((x) => x.id === target.id);
      if (!n) return;
      const many = op.selectedNow();
      const sel = n.selected && many.length > 1 ? many : [n.id];
      const meta = FLOW_KIND_META[n.type as FlowKind];
      title = sel.length > 1 ? t(`เลือกอยู่ ${sel.length} กล่อง`, `${sel.length} boxes selected`) : flat(n.data.label || (meta ? t(meta.th, meta.en) : ""));
      if (!ro && target.kind === "box" && sel.length === 1) {
        items.push({ key: "edit", label: t("แก้ชื่อ", "Rename"), icon: "edit", onSelect: () => { setNodes((ns) => ns.map((x) => ({ ...x, selected: x.id === n.id }))); setTimeout(() => setAutoEditId(n.id), 30); } });
        if (n.type === "file") items.push({ key: "file-kind", label: t("เปลี่ยนประเภทไฟล์…", "Change file kind…"), icon: FLOW_KIND_META.file.icon, onSelect: () => setFilePick({ id: n.id, at: pointRect(client) }) });
        if (n.type === "action") items.push({ key: "action-kind", label: t("เปลี่ยนงาน…", "Change action…"), icon: FLOW_KIND_META.action.icon, onSelect: () => setActPick({ id: n.id, at: pointRect(client) }) });
        if (n.type === "program") items.push({ key: "program", label: t("เปลี่ยนโปรแกรม…", "Change program…"), icon: FLOW_KIND_META.program.icon, onSelect: () => setProgPick({ id: n.id, at: pointRect(client) }) });
        if (n.type === "note") items.push(n.data.table ? { key: "table", label: t("ลบตารางในโน้ต", "Delete the note table"), icon: "table", onSelect: () => setNoteTable(n.id, null) } : { key: "table", label: t("ใส่ตารางในโน้ต", "Add a table to the note"), icon: "table", onSelect: () => { setNodes((ns) => ns.map((x) => ({ ...x, selected: x.id === n.id }))); setNoteTable(n.id, newNoteTable(t)); } });
        if (n.type === "folder" && !n.data.path) items.push({ key: "folder-path", label: t("วางที่อยู่โฟลเดอร์…", "Paste the folder path…"), icon: "folder", onSelect: () => setPathPick(n.id) });
        if (n.type !== "zone" && wr && client) items.push({ key: "next", label: t("เพิ่มกล่องถัดไป →", "Add next box →"), icon: "plus", onSelect: () => setNextMenu({ id: n.id, side: "r", x: client.clientX - wr.left, y: client.clientY - wr.top }) });
      }
      if (target.kind === "box" && n.type === "folder" && n.data.path && sel.length === 1) items.push({ key: "folder-open", label: t("คัดลอกที่อยู่ + เปิดโฟลเดอร์", "Copy path + open folder"), icon: "folder-open", onSelect: () => openFolder(n.data.path!) });
      const kindBoxes = nodesRef.current.filter((x) => sel.includes(x.id) && x.type === "file" && x.data.fileKind);
      if (!ro && kindBoxes.length) {
        const on = !kindBoxes.every((x) => x.data.showExts);
        items.push({ key: "file-exts", label: on ? t("โชว์นามสกุลไฟล์", "Show file types") : t("ซ่อนนามสกุลไฟล์", "Hide file types"), icon: on ? "eye" : "eye-off", onSelect: () => showFileExts(kindBoxes.map((x) => x.id), on) });
      }
      const subBoxes = kindBoxes.filter((x) => hasFileSubs(x.data));
      if (subBoxes.length) {
        const fold = !subBoxes.every((x) => x.data.subsFold);
        items.push({ key: "file-subs", label: fold ? t("พับรายการย่อย", "Collapse the list") : t("กางรายการย่อย", "Expand the list"), icon: fold ? "chevron-up" : "chevron-down", onSelect: () => actionsRef.current?.foldFileSubs(subBoxes.map((x) => x.id), fold) });
      }
      if (target.kind === "box") {
        if (!ro) items.push({ key: "dup", label: t("ทำซ้ำ", "Duplicate"), icon: "copy", hint: "Ctrl+D", onSelect: () => op.duplicateNodes(sel) });
        items.push({ key: "copy", label: t("คัดลอก", "Copy"), icon: "clipboard", hint: "Ctrl+C", onSelect: () => op.copyNodes(sel) });
      }
      if (extra.length) items.push({ type: "divider", key: "d-extra" }, ...extra);
      if (!ro) items.push({
        key: "del", icon: "trash", danger: true, hint: "Del", onSelect: () => op.removeNodes(sel),
        label: target.kind === "person" ? t("เอาออกจากผัง", "Remove from map") : sel.length > 1 ? t(`ลบ ${sel.length} กล่อง`, `Delete ${sel.length} boxes`) : t("ลบกล่อง", "Delete box"),
      });
    } else if (target.kind === "line") {
      const e = sceneRef.current.edges.find((x) => x.id === target.id);
      if (!e) return;
      title = flat(String(e.label ?? "")) || t("เส้น", "Line");
      if (!ro) items.push({ key: "label", label: t("แก้ป้ายบนเส้น", "Edit line label"), icon: "edit", onSelect: () => actionsRef.current?.editEdgeLabel(e.id) });
      if (!ro && !e.role) items.push({ key: "insert-action", label: t("แทรกงานกลางเส้น…", "Insert an action here…"), icon: FLOW_KIND_META.action.icon, onSelect: () => setActPick({ id: null, edge: e.id, at: pointRect(client), spot: target.at }) });
      if (!ro && !e.role) items.push({ key: "insert-program", label: t("แทรกโปรแกรมกลางเส้น…", "Insert a program here…"), icon: FLOW_KIND_META.program.icon, onSelect: () => setProgPick({ id: null, edge: e.id, at: pointRect(client), spot: target.at }) });
      if (onItemClick) items.push({ key: "info", label: t("ดูรายละเอียดเส้น", "Line details"), icon: "info-circle", onSelect: () => onItemClick({ kind: "line", id: e.id }) });
      if (extra.length) items.push({ type: "divider", key: "d-extra" }, ...extra);
      if (!ro) items.push({ key: "del", label: t("ลบเส้น", "Delete line"), icon: "trash", danger: true, hint: "Del", onSelect: () => op.removeEdges([e.id]) });
    } else {
      if (!ro) {
        for (const k of ["step", "question", "note"] as const) {
          const m = FLOW_KIND_META[k];
          items.push({ key: `add-${k}`, label: t(`เพิ่ม${m.th}ตรงนี้`, `Add ${m.en.toLowerCase()} here`), icon: m.icon, onSelect: () => addNodeAt(k, target.at) });
        }
        items.push({ key: "add-action", label: t("เพิ่มงานตรงนี้…", "Add action here…"), icon: FLOW_KIND_META.action.icon, onSelect: () => setActPick({ id: null, at: pointRect(client), spot: target.at }) });
        items.push({ key: "add-program", label: t("เพิ่มโปรแกรมตรงนี้…", "Add program here…"), icon: FLOW_KIND_META.program.icon, onSelect: () => setProgPick({ id: null, at: pointRect(client), spot: target.at }) });
        items.push({ key: "add-file", label: t("เพิ่มไฟล์ตรงนี้…", "Add file here…"), icon: FLOW_KIND_META.file.icon, onSelect: () => setFilePick({ id: null, at: pointRect(client), spot: target.at }) });
        if (clipReady) items.push({ key: "paste", label: t("วางตรงนี้", "Paste here"), icon: "clipboard", hint: "Ctrl+V", onSelect: () => { if (client) pointerRef.current = { x: client.clientX, y: client.clientY }; pasteRemembered(); } });
      }
      if (extra.length) items.push({ type: "divider", key: "d-extra" }, ...extra);
      items.push({ key: "all", label: t("เลือกทุกกล่อง", "Select all boxes"), icon: "direct-select", hint: "Ctrl+A", onSelect: () => setNodes((ns) => ns.map((x) => (x.selected ? x : { ...x, selected: true }))) });
    }
    items.push(
      { type: "divider", key: "d-view" },
      { key: "fit", label: t("ดูทั้งผัง", "Fit to screen"), icon: "scan", onSelect: () => void rf.fitView({ padding: 0.2, maxZoom: 1, duration: 300 }) },
      { key: "fs", label: fsRef.current ? t("ออกจากเต็มจอ", "Exit full screen") : t("เต็มจอ", "Full screen"), icon: fsRef.current ? "minimize" : "maximize", hint: "F", shortcut: "f", onSelect: () => op.toggleFs() },
    );
    ctxMenu.open(client, items, { title, ...(sheet ? { sheet: true } : {}) });
  };
  /** คลิกขวาด้วยเมาส์ · Shift+คลิกขวา = เมนูเบราว์เซอร์ · ลากขวา (เลื่อนผัง) = ไม่เปิด · เพิ่งกดค้างเปิดไป = ไม่เปิดซ้ำ */
  const onCtx = (e: { clientX: number; clientY: number; shiftKey: boolean; preventDefault: () => void }, kind: FlowContextTarget["kind"], id?: string) => {
    if (e.shiftKey) return;
    e.preventDefault();
    const down = rightDownRef.current; rightDownRef.current = null;
    if (Date.now() - longPressAtRef.current < 1000) return;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    openCtx({ kind, id, at: rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }) }, { clientX: e.clientX, clientY: e.clientY });
  };
  /** จอสัมผัส: กดค้าง ~0.45 วิ (ไม่ขยับ · นิ้วเดียว) = แผ่นเมนูจากล่าง — หาว่ากดโดนกล่อง/เส้น/ที่ว่าง จากจุดที่กด */
  const cancelLongPress = () => { if (longPressRef.current) { clearTimeout(longPressRef.current.timer); longPressRef.current = null; } };
  const startLongPress = (x: number, y: number) => {
    cancelLongPress();
    longPressRef.current = { x, y, timer: setTimeout(() => {
      longPressRef.current = null;
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const nid = el?.closest(".react-flow__node")?.getAttribute("data-id");
      const eid = el?.closest(".react-flow__edge")?.getAttribute("data-id");
      const own = (id: string | null | undefined) => !!id && !id.startsWith(VG) && !isSysId(id);
      const node = own(nid) ? nodesRef.current.find((n) => n.id === nid) : undefined;
      const tg: Omit<FlowContextTarget, "at"> = node ? { kind: node.type === "person" ? "person" : "box", id: node.id } : own(eid) ? { kind: "line", id: eid! } : { kind: "pane" };
      longPressAtRef.current = Date.now();
      try { navigator.vibrate?.(15); } catch { /* บางเครื่องไม่มี */ }
      openCtx({ ...tg, at: rf.screenToFlowPosition({ x, y }) }, { clientX: x, clientY: y }, true);
    }, 450) };
  };
  const justLongPressed = () => Date.now() - longPressAtRef.current < 800;
  const EASY_KINDS: FlowKind[] = ["step", "text", "question", "note"];

  if (status === "loading") return <div className="rounded-xl border border-slate-200 bg-white" style={{ height }}><LoadingState className="text-sm" /></div>;
  if (status === "error") return <div className="rounded-xl border border-slate-200 bg-white" style={{ height }}><ErrorState title={t("โหลดกระดานไม่สำเร็จ", "Could not load the board")} hint={loadError ?? undefined} onRetry={() => setReloadKey((k) => k + 1)} /></div>;

  const filePickNode = filePick?.id ? nodes.find((n) => n.id === filePick.id) ?? null : null;
  /** ประเภทย่อยที่ถูกเอาออกจากกล่อง → เส้นของแถวนั้นหายตาม (ย้อนกลับได้พร้อมกัน) */
  const dropSubLines = (id: string, keep: string[]) => {
    const gone = (nodesRef.current.find((n) => n.id === id)?.data.subs ?? []).map((s) => s.key).filter((k) => !keep.includes(k));
    if (gone.length) setEdges((es) => es.filter((e) => !gone.some((k) => edgesOfItem([e], id, k).length)));
  };
  /** แท็บนามสกุลไฟล์ (ของกล่องไฟล์) / ไฟล์ในกล่องที่เก็บ */
  const pickFileExts = (exts: string[], label: string) => {
    const id = filePick?.id;
    setFilePick(null);
    if (id) dropSubLines(id, []);
    if (!id) { addNode("file", { label, exts }); return; }
    setNodes((ns) => ns.map((n) => {
      if (n.id !== id) return n;
      const data: FlowNodeData = n.type === "storage" ? { ...n.data, exts } : { ...n.data, label, exts };
      if (!exts.length) delete data.exts;
      if (n.type === "file") { delete data.fileKind; delete data.kindLabel; delete data.icon; delete data.showExts; delete data.subs; delete data.subsFold; }
      return { ...n, data, ...refitIconBox(boxOf(n), data) };   // ขยายให้พอดี · ไอคอนคงขนาดเดิม
    }));
  };
  /** แท็บประเภทงาน: วางใหม่ / เปลี่ยนกล่องเดิม · link = ลากเส้นไปที่เก็บประจำ (ยังไม่มีบนผัง = สร้างกล่องที่เก็บให้ทางขวา) */
  const showFileExts = (ids: string[], on: boolean) => setNodes((ns) => ns.map((n) => {
    const r = ids.includes(n.id) ? setFileExtsShown(boxOf(n), on) : null;
    return r ? { ...n, ...r } : n;
  }));
  const pickFileKind = (kind: FileKind, ownLabel: string, link: boolean, showExts: boolean, subKeys: string[]) => {
    const id = filePick?.id, spot = filePick?.spot;
    setFilePick(null);
    const kd = fileKindData(kind, ownLabel, showExts, subKeys);
    const old = id ? nodesRef.current.find((n) => n.id === id) : undefined;
    let node: FlowSceneNode;
    if (old) {
      const data: FlowNodeData = { ...old.data, ...kd };
      if (!kd.exts) delete data.exts;
      if (!kd.showExts) delete data.showExts;
      if (!kd.subs) { delete data.subs; delete data.subsFold; }
      dropSubLines(old.id, subKeys);
      if (kd.label !== old.data.label) { delete data.rich; delete data.tr; }
      const b = boxOf(old);
      node = { id: old.id, type: "file", position: b.position, data, ...refitIconBox(b, data) };
    } else {
      const base = makeFlowNode("file", spot ?? viewCenter(), t, kd);
      const rects = nodesRef.current.filter((n) => n.type !== "zone").map((n) => { const b = boxOf(n); return { x: b.position.x, y: b.position.y, w: b.width, h: b.height }; });
      const at = spot ? { x: base.position.x + base.width / 2, y: base.position.y + base.height / 2 } : freeSpotNear({ x: base.position.x + base.width / 2, y: base.position.y + base.height / 2 }, { w: base.width, h: base.height }, rects);
      node = { ...base, position: { x: at.x - base.width / 2, y: at.y - base.height / 2 } };
    }
    const added: FlowSceneNode[] = old ? [] : [node];
    const box = (n: Pick<FlowSceneNode, "position" | "width" | "height">) => ({ x: n.position.x, y: n.position.y, w: n.width, h: n.height });
    const newEdges: Edge[] = [];
    // มีประเภทย่อย = เส้นออกจากแต่ละแถวไปที่เก็บของแถวนั้น (แถวที่มีเส้นอยู่แล้วไม่แตะ) · ไม่มี = เส้นจากกล่อง
    const wants: { sub: string | null; place: string }[] = !link ? []
      : kd.subs ? kd.subs.flatMap((r) => (r.place && !edgesOfItem(edges, node.id, r.key).length ? [{ sub: r.key, place: r.place }] : []))
      : kind.place ? [{ sub: null, place: kind.place }] : [];
    if (wants.length) {
      const others = nodesRef.current.filter((n) => n.id !== node.id).map((n) => { const b = boxOf(n); return { id: n.id, type: n.type as FlowKind, data: n.data, position: b.position, width: b.width, height: b.height }; });
      for (const w of wants) {
        const hit = findPlaceNode(others, w.place, { x: node.position.x + node.width / 2, y: node.position.y + node.height / 2 });
        let to = others.find((n) => n.id === hit);
        if (!to) {
          to = makeFlowNode("storage", { x: 0, y: 0 }, t, { place: w.place });
          to.position = nextNodePos(box(node), "r", { w: to.width, h: to.height }, others.filter((n) => n.type !== "zone").map(box));
          added.push(to); others.push(to);
        }
        const target = to;
        if (!w.sub && edges.some((e) => e.source === node.id && e.target === target.id)) continue;
        const s = sidesBetween(box(node), box(target));
        const left = box(target).x + target.width / 2 < node.position.x + node.width / 2;
        const shape = edgeShapeRef.current;
        newEdges.push({ id: newFlowId("e"), source: node.id, sourceHandle: w.sub ? itemHandleId(w.sub, left ? "l" : "r") : s.from, target: target.id, targetHandle: w.sub ? (left ? "r" : "l") : s.to, type: "flow", markerEnd: MARKER, label: "", ...(shape !== "step" ? { data: { shape } } : {}) });
      }
    }
    setNodes((ns) => {
      const cur = ns.map((x) => (x.id === node.id ? { ...x, data: node.data, width: node.width, height: node.height } : added.length && x.selected ? { ...x, selected: false } : x));
      return added.length ? [...cur, ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: added }, new Set(old ? [] : [node.id]))] : cur;
    });
    if (newEdges.length) setEdges((es) => [...es, ...newEdges]);
  };
  const actPickNode = actPick?.id ? nodes.find((n) => n.id === actPick.id) ?? null : null;
  /** เลือกงานแล้ว: เปลี่ยนกล่องเดิม · แทรกกลางเส้น · วางใหม่ (จุดที่กด หรือที่ว่างกลางจอ) */
  const pickAction = (kind: FileKind, own: string) => {
    const p = actPick;
    setActPick(null);
    if (p) putPicked(p, "action", actionData(kind, own));
  };
  const progPickNode = progPick?.id ? nodes.find((n) => n.id === progPick.id) ?? null : null;
  const pickProgram = (choice: ProgramChoice, own: string) => {
    const p = progPick;
    setProgPick(null);
    if (p) putPicked(p, "program", programData(choice, own));
  };
  const putPicked = (p: FilePick & { edge?: string }, type: "action" | "program", d: Partial<FlowNodeData> & { label: string }) => {
    if (p.id) {
      setNodes((ns) => ns.map((n) => {
        if (n.id !== p.id) return n;
        const data: FlowNodeData = { ...n.data, ...d };
        delete data.rich; delete data.tr;
        const b = boxOf(n), s = type === "action" ? actionNodeSize(d.label, d.kindLabel) : programNodeSize(data);
        return { ...n, data, width: Math.max(b.width, s.w), height: Math.max(b.height, s.h) };
      }));
      return;
    }
    const node = makeFlowNode(type, p.spot ?? viewCenter(), t, d);
    const ins = p.edge ? insertOnEdge(sceneRef.current, p.edge, node, p.spot ?? viewCenter()) : null;
    if (ins) node.position = { x: ins.center.x - node.width / 2, y: ins.center.y - node.height / 2 };
    else if (!p.spot) {
      const rects = nodesRef.current.filter((n) => n.type !== "zone").map((n) => { const b = boxOf(n); return { x: b.position.x, y: b.position.y, w: b.width, h: b.height }; });
      const at = freeSpotNear({ x: node.position.x + node.width / 2, y: node.position.y + node.height / 2 }, { w: node.width, h: node.height }, rects);
      node.position = { x: at.x - node.width / 2, y: at.y - node.height / 2 };
    }
    setNodes((ns) => [...ns.map((x) => (ins?.moved[x.id] || x.selected ? { ...x, selected: false, position: ins?.moved[x.id] ?? x.position } : x)), ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: [node] }, new Set([node.id]))]);
    if (ins) setEdges((es) => [...es.filter((e) => e.id !== p.edge), ...toRFEdges({ ...EMPTY_FLOW_SCENE, edges: ins.edges })]);
  };
  const boxRect = (id: string | null | undefined) => (id ? boardRef.current?.querySelector(`.react-flow__node[data-id="${id}"]`) ?? wrapRef.current : wrapRef.current)?.getBoundingClientRect() ?? { left: 80, right: 80, top: 80, bottom: 80 };
  const placePickNode = placePick?.id ? nodes.find((n) => n.id === placePick.id) ?? null : null;
  const pagePickNode = pagePick?.id ? nodes.find((n) => n.id === pagePick.id) ?? null : null;
  const tb = "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent";
  const dirty = canEdit && sig !== savedSigRef.current;
  // ปุ่ม "ลูกศร" บนแถบ: เลือกแบบของเส้นใหม่ · มีเส้นที่เลือกอยู่ = เปลี่ยนเส้นพวกนั้นด้วย
  const selEdges = edges.filter((e) => e.selected);
  const selShapes = new Set(selEdges.map((e) => edgeShapeOf(e.data as { shape?: unknown } | undefined)));
  const shownShape: FlowEdgeShape = selEdges.length && selShapes.size === 1 ? [...selShapes][0] : edgeShape;
  const pickShape = (s: FlowEdgeShape) => {
    setEdgeShapeDefault(s);
    try { localStorage.setItem(SHAPE_KEY, s); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ }
    if (selEdges.length) actions.setEdgeShape(selEdges.map((e) => e.id), s);
  };

  return (
    <FlowBoardCtx.Provider value={actions}><FlowPeopleCtx.Provider value={peopleCtx}>
      <div ref={boardRef} className={`fc-board flex flex-col overflow-hidden bg-white ${fs ? "fixed inset-0 z-[45]" : "relative rounded-xl border border-slate-200"} ${readOnly ? "fc-readonly" : ""} ${animOff ? "fc-noanim" : ""}`} style={{ height: fs ? "100dvh" : height }}>
        {/* แถบเครื่องมือ — โชว์ค้างเสมอ แม้อยู่ในเต็มจอแบบซ่อนแถบ (เจ้าของสั่ง 2026-11-19 ข้อ 5) */}
        <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 px-2 py-1">
          {!readOnly && (
            <button type="button" onClick={() => setToolPref(easy ? "full" : "easy")} aria-pressed={easy}
              className={`${tb} mr-1 border ${easy ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200"}`}
              title={easy ? t("โหมดง่าย: โชว์เฉพาะปุ่มที่ใช้บ่อย — กดเพื่อดูเครื่องมือครบ (จำไว้ให้คุณ)", "Simple mode: common buttons only — click for all tools (remembered for you)") : t("เครื่องมือครบ — กดเพื่อกลับโหมดง่าย (จำไว้ให้คุณ)", "All tools — click for simple mode (remembered for you)")}>
              <Icon value={easy ? "i:wand" : "i:adjustments-horizontal"} />{easy ? t("โหมดง่าย", "Simple") : t("เครื่องมือครบ", "All tools")}
            </button>
          )}
          {!readOnly && !easy && voice?.enabled && (
            <button type="button" onClick={() => { setVoiceOpen((o) => !o); setMdOpen(false); setVoicePrev(null); }} aria-expanded={voiceOpen}
              className={`${tb} mr-1 border ${voiceOpen ? "border-blue-400 bg-blue-50 text-blue-700" : "border-blue-200 text-blue-700 hover:bg-blue-50"}`}
              title={t("สั่งกระดานด้วยเสียง — เพิ่มกล่อง · เพิ่มข้อ · เชื่อมเส้น · เปลี่ยนชื่อ/สี · จัดเรียง (ดูภาพร่างก่อนใส่)", "Voice commands — add boxes, items, lines, rename, arrange (preview first)")}>
              <Icon value="i:microphone" />{t("สั่งด้วยเสียง", "Voice")}
            </button>
          )}
          {!readOnly && !easy && (
            <button type="button" onClick={() => { setMdOpen((o) => !o); setVoiceOpen(false); setVoicePrev(null); }} aria-expanded={mdOpen}
              className={`${tb} mr-1 border ${mdOpen ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"}`}
              title={t("นำเข้า md — วางข้อความที่คุยกับ Claude / ChatGPT หรือไฟล์ .md เป็นกล่อง/ข้อ/เส้น (ดูภาพร่างก่อนใส่) · ส่งออกกระดานเป็น .md ก็ได้", "Import Markdown from Claude / ChatGPT as boxes, items and lines (preview first) · export as .md")}>
              <Icon value="i:file-import" />{t("นำเข้า md", "Import md")}
            </button>
          )}
          {!readOnly && PALETTE_KINDS.filter((k) => k !== "shape" && (!easy || EASY_KINDS.includes(k))).map((k) => {
            const m = FLOW_KIND_META[k];
            return (
              <button key={k} type="button" className={tb} title={t(m.hintTh, m.hintEn)}
                onClick={(e) => (k === "folder" ? setFolderOpen(true) : k === "file" ? setFilePick({ id: null, at: e.currentTarget.getBoundingClientRect() }) : k === "action" ? setActPick({ id: null, at: e.currentTarget.getBoundingClientRect() }) : k === "program" ? setProgPick({ id: null, at: e.currentTarget.getBoundingClientRect() }) : k === "storage" ? setPlacePick({ id: null }) : k === "page" ? setPagePick({ id: null }) : k === "icon" ? setIconPick({ id: null }) : k === "appicon" ? setAppPick({ id: null }) : addNode(k))}>
                <Icon value={m.icon} />{t(m.th, m.en)}
              </button>
            );
          })}
          {!readOnly && toolbarExtra}
          {!readOnly && !easy && (
            <span className="relative">
              <button type="button" className={`${tb} ${shapeOpen ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => setShapeOpen((v) => !v)} aria-expanded={shapeOpen}
                title={t("รูปทรง flowchart มาตรฐาน — กดวาง หรือลากไปวางบนกระดาน", "Standard flowchart shapes — click or drag onto the board")}>
                <Icon value="i:category" />{t("รูปทรง", "Shapes")}<Icon value="i:chevron-down" />
              </button>
              {shapeOpen && (
                <span className="absolute left-0 top-9 z-30 block">
                  <ShapePalette t={t} draggable recent={recentShapes} onPick={(k) => { addNode("shape", { shape: k }); rememberShape(k); setShapeOpen(false); }} />
                </span>
              )}
            </span>
          )}
          {!readOnly && !easy && (
            <span className="relative">
              <button type="button" className={`${tb} ${styleOpen ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => setStyleOpen((v) => !v)} aria-expanded={styleOpen}
                title={t("สไตล์ทั้งกระดาน — กล่องที่ยังไม่ได้ตั้งสไตล์เองจะเปลี่ยนตาม (เส้นเชื่อมด้วย)", "Board style — boxes without their own style follow it (lines too)")}>
                <Icon value="i:palette" />{t("สไตล์", "Style")}{boardStyle !== "normal" && <span className="rounded bg-violet-100 px-1 text-[10.5px] text-violet-700">{t(FLOW_STYLE_META[boardStyle].th, FLOW_STYLE_META[boardStyle].en)}</span>}
              </button>
              {styleOpen && (
                <span className="absolute left-0 top-9 z-30 block">
                  <StylePicker t={t} value={boardStyle} theme={{ value: boardTheme, onPick: (k) => setBoardTheme(k) }} title={t("สไตล์ทั้งกระดาน (กล่องที่ตั้งสไตล์เองไว้ไม่เปลี่ยนตาม)", "Board style (boxes with their own style keep it)")}
                    onPick={(k) => { setBoardStyle(k ?? "normal"); setStyleOpen(false); }} />
                </span>
              )}
            </span>
          )}
          {!readOnly && !easy && starter && <button type="button" className={tb} onClick={insertStarter} title={t("วางแม่แบบอีกชุดทางขวาของของเดิม", "Insert the starter template to the right")}><Icon value="i:sitemap" />{t("วางแม่แบบ", "Starter")}</button>}
          {!readOnly && clipReady && <button type="button" className={tb} onClick={pasteRemembered} title={t("วางกล่องที่คัดลอกไว้ (หรือชี้ที่กระดานแล้วกด Ctrl+V)", "Paste copied boxes (or point at the board and press Ctrl+V)")}><Icon value="i:clipboard" />{t("วาง", "Paste")}</button>}
          {!readOnly && (
            <span className="ml-1 inline-flex items-center gap-0.5 rounded-lg border border-slate-200 p-0.5">
              <span className="px-1 text-[11px] text-slate-500">{t("ลูกศร", "Arrow")}</span>
              {FLOW_EDGE_SHAPES.map((s) => (
                <button key={s} type="button" onClick={() => pickShape(s)} aria-pressed={shownShape === s}
                  title={t(`ลูกศรแบบ${FLOW_EDGE_SHAPE_META[s].th}${selEdges.length ? ` — เปลี่ยน ${selEdges.length} เส้นที่เลือกด้วย` : " — ใช้กับเส้นที่ลากใหม่ (คลิกเส้นเดิมแล้วกด = เปลี่ยนเส้นนั้น)"}`,
                    `${FLOW_EDGE_SHAPE_META[s].en} arrow${selEdges.length ? ` — also changes ${selEdges.length} selected line(s)` : " — for new lines (select a line first to change it)"}`)}
                  className={`inline-flex h-7 w-8 items-center justify-center rounded-md ${shownShape === s ? "bg-violet-100 text-violet-700" : "text-slate-600 hover:bg-slate-100"}`}>
                  <EdgeShapeIcon shape={s} />
                </button>
              ))}
            </span>
          )}
          {readOnly && <span className="px-2 text-[12px] text-slate-500"><Icon value="i:lock" /> {locked && hideOwn ? t("ซ่อนที่วาดเสริมอยู่", "Your drawing is hidden") : canEdit ? t("โหมดดูอย่างเดียว", "View-only mode") : t("ดูอย่างเดียว (ไม่มีสิทธิ์แก้)", "View only (no edit permission)")}</span>}
          {locked && (
            <>
              <button type="button" className={tb} onClick={toggleHide} aria-pressed={!hideOwn}
                title={hideOwn ? t("แสดงกล่อง/เส้นที่วาดเสริม", "Show your added boxes and lines") : t("ซ่อนกล่อง/เส้นที่วาดเสริม — ดูผังของระบบล้วน ๆ", "Hide added boxes — see only the system map")}>
                <Icon value={hideOwn ? "i:eye-off" : "i:eye"} />{t("ที่วาดเสริม", "Your drawing")}
                {nodes.length > 0 && <span className="rounded-full bg-violet-100 px-1.5 text-[10.5px] text-violet-700">{nodes.length}</span>}
              </button>
              {!readOnly && unlocked.size === 0 && <span className="hidden px-1 text-[11px] text-slate-400 lg:inline">{t("กล่องของระบบล็อกอยู่ · ดับเบิลคลิก = ปลดทีละกล่อง", "System boxes are locked · double-click to unlock one")}</span>}
              {!readOnly && unlocked.size > 0 && (
                <button type="button" className={`${tb} text-violet-700`} onClick={() => setUnlocked(new Set())} title={t("ล็อกกล่องของระบบทั้งหมดกลับ", "Lock all system boxes again")}>
                  <Icon value="i:lock-open" />{t(`ปลดอยู่ ${unlocked.size} กล่อง · ล็อกทั้งหมด`, `${unlocked.size} unlocked · lock all`)}
                </button>
              )}
              {!readOnly && movedCount > 0 && (
                <button type="button" className={tb} onClick={resetPins} title={t("ย้ายกล่องของระบบที่เคยลากไว้ กลับที่เดิมทั้งหมด", "Move every system box back to its original place")}>
                  <Icon value="i:arrow-back-up" />{t(`คืนตำแหน่งเดิม (${movedCount})`, `Reset positions (${movedCount})`)}
                </button>
              )}
            </>
          )}
          <span className="relative">
            <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-slate-400 focus-within:border-violet-300">
              <Icon value="i:search" />
              <input value={findQ} onChange={(e) => setFindQ(e.target.value)} placeholder={t("ค้นหากล่อง", "Find a box")}
                onKeyDown={(e) => { if (e.key === "Enter" && kindHits[0]) showKind(kindHits[0].key); else if (e.key === "Enter" && subHits[0]) showBoxes(subHits[0].ids); else if (e.key === "Enter" && findHits[0]) goTo(findHits[0].id); if (e.key === "Escape") setFindQ(""); }}
                className="w-24 bg-transparent text-[12px] text-slate-700 outline-none sm:w-32" aria-label={t("ค้นหากล่องบนกระดาน", "Find a box on the board")} />
            </span>
            {findQ.trim() && (
              <span className="absolute left-0 top-9 z-20 block max-h-72 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {kindHits.map((k) => (
                  <button key={k.key} type="button" onClick={() => showKind(k.key)} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12px] text-violet-700 hover:bg-violet-50">
                    <Icon value={k.icon} className="shrink-0" /><span className="truncate">{t(`ไฟล์ประเภท ${k.name} ทั้งหมด ${kindCounts[k.key]} กล่อง`, `All ${kindCounts[k.key]} ${fileKindName(k, t)} files`)}</span>
                  </button>
                ))}
                {subHits.map((h) => (
                  <button key={h.name} type="button" onClick={() => showBoxes(h.ids)} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12px] text-violet-700 hover:bg-violet-50">
                    <Icon value="i:list" className="shrink-0" /><span className="truncate">{t(`${h.name} มีใน ${h.ids.length} กล่อง`, `${h.name} is in ${h.ids.length} box(es)`)}</span>
                  </button>
                ))}
                {findHits.length ? findHits.map((h) => (
                  <button key={h.id} type="button" onClick={() => goTo(h.id)} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12px] text-slate-700 hover:bg-slate-50">
                    <Icon value={isSysId(h.id) ? "i:lock" : "i:square"} className="shrink-0 text-slate-400" /><span className="truncate">{h.label || "—"}</span>
                  </button>
                )) : !kindHits.length && !subHits.length && <span className="block px-2 py-1.5 text-[12px] text-slate-400">{t("ไม่พบกล่องที่ตรงคำค้น", "No matching box")}</span>}
              </span>
            )}
          </span>
          {hasTodoBox && (
            <span className="relative">
              <button type="button" className={`${tb} ${pending.length ? "text-amber-700" : "text-emerald-700"}`} onClick={() => setTodoOpen((v) => !v)} aria-expanded={todoOpen}
                title={t("ทุกข้อที่ยังไม่ติ๊กในกล่องรายการงาน — กดเพื่อไปที่กล่อง", "Every unchecked item in the to-do boxes — click to jump to the box")}>
                <Icon value={pending.length ? "i:list-check" : "i:circle-check"} />
                {pending.length ? t(`งานค้าง ${pending.length}`, `${pending.length} to do`) : t("งานเสร็จครบ", "All done")}
              </button>
              {todoOpen && (
                <span className="absolute left-0 top-9 z-20 block max-h-80 w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                  {pending.length ? pending.map((p) => (
                    <button key={`${p.nodeId}:${p.item.id}`} type="button" onClick={() => goTo(p.nodeId)}
                      className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-slate-50">
                      <span className="flex w-full items-center gap-1"><span className="min-w-0 flex-1 truncate text-[12px] text-slate-800">{p.item.text}</span>
                        {p.tag && <span className="shrink-0 rounded-full border px-1.5 text-[10px] leading-4" style={{ background: themePalette(boardTheme)[p.tag.color].fill, borderColor: themePalette(boardTheme)[p.tag.color].stroke, color: themePalette(boardTheme)[p.tag.color].text }}>{p.tag.label}</span>}</span>
                      <span className="w-full truncate text-[10.5px] text-slate-400"><Icon value="i:list-check" /> {p.box || t("สิ่งที่ต้องทำ", "To do")}</span>
                    </button>
                  )) : <span className="block px-2 py-1.5 text-[12px] text-emerald-700">{t("ทุกข้อติ๊กเสร็จแล้ว", "Every item is checked")}</span>}
                </span>
              )}
            </span>
          )}
          {autos.length > 0 && (
            <span className="relative">
              <button type="button" className={`${tb} text-violet-700`} onClick={() => setAutoOpen((v) => !v)} aria-expanded={autoOpen}
                title={t("ทุกกฎอัตโนมัติบนกระดาน — กดเพื่อไปที่กล่อง (จดแผนอย่างเดียว ระบบยังไม่ทำงานเอง)", "Every automation rule on the board — click to jump (plans only, not running yet)")}>
                <Icon value="i:bolt" />{t(`อัตโนมัติ ${autos.length}`, `${autos.length} automations`)}
              </button>
              {autoOpen && (
                <span className="absolute left-0 top-9 z-20 block max-h-80 w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                  {autos.map((a) => (
                    <button key={a.nodeId} type="button" onClick={() => goTo(a.nodeId)}
                      className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-slate-50">
                      <span className={`shrink-0 rounded-full border px-1.5 text-[10px] leading-4 ${AUTO_STATUS_META[a.status].cls}`}>{t(AUTO_STATUS_META[a.status].th, AUTO_STATUS_META[a.status].en)}</span>
                      <span className="min-w-0 flex-1 truncate text-[12px] text-slate-800">{a.title || t("กฎอัตโนมัติ", "Automation rule")}</span>
                      {!a.complete && <span className="shrink-0 text-[10.5px] text-amber-600" title={t("ยังขาด เมื่อ หรือ ให้", "Missing a trigger or an action")}><Icon value="i:alert-triangle" /></span>}
                    </button>
                  ))}
                </span>
              )}
            </span>
          )}
          <span className="flex-1" />
          {hasAnim && !easy && (
            <button type="button" className={tb} onClick={toggleAnim} aria-pressed={animOff}
              title={animOff ? t("เปิดอนิเมชัน (กรอบประวิ่ง · เส้นวิ่ง) — จำในเครื่องนี้", "Turn animation on (running frames · moving lines) — saved on this device") : t("ปิดอนิเมชันทั้งกระดาน — สำหรับเครื่องช้า · จำในเครื่องนี้", "Turn off animation on this board — for slow devices · saved on this device")}>
              <Icon value={animOff ? "i:player-play" : "i:player-pause"} />
            </button>
          )}
          {!readOnly && (
            <>
              <button type="button" className={tb} onClick={undo} disabled={!canUndo} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")}><Icon value="i:arrow-back-up" /></button>
              <button type="button" className={tb} onClick={redo} disabled={!canRedo} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")}><Icon value="i:arrow-forward-up" /></button>
            </>
          )}
          <button type="button" className={tb} onClick={() => void rf.fitView({ padding: 0.2, maxZoom: 1, duration: 300 })} title={t("ดูทั้งแผนผัง", "Fit to screen")}><Icon value="i:scan" /></button>
          {fs && fullscreenPanel && (
            <button type="button" className={`${tb} ${fsPanel ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => setFsPanel((v) => !v)} aria-pressed={fsPanel}
              title={t("แผงข้อมูลข้างผัง (ลอย · ลากย้ายได้)", "Side panel (floating · drag to move)")}>
              <Icon value="i:layout-sidebar-right" /><span className="hidden sm:inline">{fullscreenPanel.title}</span>
            </button>
          )}
          <button type="button" onClick={toggleFs} aria-pressed={fs}
            className={`${tb} border ${fs ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200"}`}
            title={fs ? t("ออกจากเต็มจอ (Esc หรือ F)", "Exit full screen (Esc or F)") : t("เต็มจอ (F)", "Full screen (F)")}>
            <Icon value={fs ? "i:minimize" : "i:maximize"} /><span className="hidden sm:inline">{fs ? t("ออกจากเต็มจอ", "Exit full screen") : t("เต็มจอ", "Full screen")}</span>
          </button>
          {!locked && !easy && (
            <>
              <a className={tb} href={`/print/flowchart?type=${encodeURIComponent(entityType)}&id=${encodeURIComponent(entityId)}&name=${encodeURIComponent(fileName)}`} target="_blank" rel="noopener"
                title={t("พิมพ์ หรือบันทึกเป็น PDF (A4 แนวนอน)", "Print or save as PDF (A4 landscape)")}><Icon value="i:printer" />{t("พิมพ์ / PDF", "Print / PDF")}</a>
              <button type="button" className={tb} onClick={() => void exportImage()} disabled={exporting} title={t("บันทึกแผนผังเป็นรูป PNG", "Save the chart as a PNG image")}><Icon value="i:photo" />{exporting ? t("กำลังสร้างรูป...", "Creating...") : t("บันทึกเป็นรูป", "Save image")}</button>
            </>
          )}
          {canEdit && (
            <span className={`ml-1 text-[11px] ${saveState === "error" ? "text-rose-600" : dirty || saveState === "saving" ? "text-blue-600" : "text-emerald-600"}`}>
              {saveState === "error"
                ? <>{t("บันทึกไม่สำเร็จ", "Save failed")} <button type="button" className="underline" onClick={() => void save()}>{t("ลองใหม่", "Retry")}</button></>
                : saveState === "saving" || dirty ? t("กำลังบันทึก...", "Saving...")
                : savedAt ? `${t("บันทึกแล้ว", "Saved")} · ${savedAt}` : t("บันทึกอัตโนมัติ", "Auto-save")}
            </span>
          )}
        </div>
        {stale.length > 0 && !hideOwn && (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-800">
            <Icon value="i:alert-triangle" />
            {t(`เส้นค้าง ${stale.length} เส้น — ต่อกับกล่องของระบบที่ถูกเอาออกแล้ว (เลยมองไม่เห็นบนกระดาน)`, `${stale.length} stale line(s) — attached to system boxes that no longer exist`)}
            {!readOnly && <button type="button" onClick={removeStale} className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11.5px] hover:bg-amber-100">{t("ลบเส้นค้าง", "Remove them")}</button>}
          </div>
        )}

        {/* กระดาน */}
        <div ref={wrapRef} className="relative min-h-0 flex-1" style={FLOW_THEMES[boardTheme].dark ? { background: "#0f172a" } : undefined}
          onPointerMove={(e) => {
            pointerRef.current = { x: e.clientX, y: e.clientY };
            const lp = longPressRef.current;
            if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancelLongPress();
          }}
          onPointerDownCapture={(e) => {
            if (e.button === 2) rightDownRef.current = { x: e.clientX, y: e.clientY };
            if (e.pointerType === "touch") {
              touchCountRef.current += 1;
              if (touchCountRef.current === 1 && !(e.target as HTMLElement).closest(".fc-h, input, textarea, [contenteditable=true]")) startLongPress(e.clientX, e.clientY);
              else cancelLongPress();   // 2 นิ้ว = ซูม ไม่ใช่กดค้าง
            }
            const h = readOnly ? null : (e.target as HTMLElement).closest(".fc-h") as HTMLElement | null;
            pressRef.current = h ? { el: h, x: e.clientX, y: e.clientY, at: Date.now() } : null;
          }}
          onPointerCancelCapture={(e) => { if (e.pointerType === "touch") touchCountRef.current = Math.max(0, touchCountRef.current - 1); cancelLongPress(); }}
          onPointerUpCapture={(e) => {
            if (e.pointerType === "touch") touchCountRef.current = Math.max(0, touchCountRef.current - 1);
            cancelLongPress();
            // กดจุดข้างกล่องแล้วปล่อยตรงเดิม (ไม่ได้ลากเส้น) = เปิดเมนูขั้นตอนต่อไป · ลาก = ต่อเส้นเหมือนเดิม
            const p = pressRef.current; pressRef.current = null;
            if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5 || Date.now() - p.at > 700) return;
            const id = p.el.getAttribute("data-nodeid"), side = p.el.getAttribute("data-handleid");
            if (id && isItemHandle(side)) { setLinkFrom((cur) => (cur && cur.nodeId === id && cur.handle === side ? null : { nodeId: id, handle: side })); return; }
            const r = wrapRef.current?.getBoundingClientRect();
            if (!id || !r || !isFlowSide(side) || isSysId(id)) return;
            setNextMenu((cur) => (cur && cur.id === id && cur.side === side ? null : { id, side, x: e.clientX - r.left, y: e.clientY - r.top }));
          }}
          onPointerLeave={() => { pointerRef.current = null; }}
          onDragOver={(e) => { if (!readOnly && (e.dataTransfer.types.includes(SHAPE_DRAG_MIME) || e.dataTransfer.types.includes("Files"))) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
          onDrop={(e) => {
            // ลากไฟล์ .md / .txt มาวาง → เปิดหน้าต่างนำเข้า md พร้อมข้อความ (ข้อเสนอ 2) · ไฟล์ชนิดอื่น = กันเบราว์เซอร์เปิดไฟล์ทับหน้า
            const file = e.dataTransfer.files?.[0];
            if (file) {
              e.preventDefault();
              if (readOnly) return;
              if (!MD_DROP_RE.test(file.name)) { pushToast("info", t("ลากวางได้เฉพาะไฟล์ .md / .txt (นำเข้าเป็นกล่อง) — รูป/ไฟล์อื่นใช้กล่องโฟลเดอร์แทน", "Only .md / .txt files can be dropped here")); return; }
              if (file.size > 1_000_000) { pushToast("error", t("ไฟล์ใหญ่เกิน 1 MB", "File is over 1 MB")); return; }
              void file.text().then((text) => { setVoiceOpen(false); setVoicePrev(null); setMdOpen(true); setMdSeed({ key: Date.now(), text, name: file.name }); });
              return;
            }
            const k = e.dataTransfer.getData(SHAPE_DRAG_MIME);
            if (readOnly || !k) return;
            e.preventDefault();
            const node = makeFlowNode("shape", rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }), t, { shape: k });
            setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: [node] }, new Set([node.id]))]);
            rememberShape(k); setShapeOpen(false);
          }}>
          <FlowLockedCtx.Provider value={lockedCtx}>
          <ReactFlow<BoardNode, Edge>
            nodes={shownNodes} edges={shownEdges} nodeTypes={NODE_TYPES} edgeTypes={EDGE_TYPES}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            edgesReconnectable={!readOnly}
            onReconnect={(old, conn) => {   // ลากปลายเส้นไปต่อกล่อง/จุดอื่น — ป้าย สี แบบเส้น ตามไปด้วย (เส้นของระบบย้ายไม่ได้)
              if (readOnly || isSysId(old.id) || !conn.source || !conn.target) return;
              setEdges((es) => reconnectEdge(old, conn, es, { shouldReplaceId: false }));
            }}
            onNodeDragStart={onNodeDragStart} onNodeDrag={onNodeDrag} onNodeDragStop={onNodeDragStop}
            elevateNodesOnSelect={false}
            onNodeClick={(_, n) => {
              if (justLongPressed()) return;   // เพิ่งกดค้างเปิดเมนู — ยกนิ้วแล้วไม่ต้องเปิดการ์ด
              if (linkFrom && n.id !== linkFrom.nodeId) {   // โหมดต่อเส้นจากข้อ: แตะกล่องปลายทาง
                const from = linkFrom; setLinkFrom(null);
                onConnect({ source: from.nodeId, sourceHandle: from.handle, target: n.id, targetHandle: "l" });
                return;
              }
              if (isSysId(n.id)) locked?.onBoxClick?.(unSysId(n.id));
              else if (n.type !== "zone") onItemClick?.({ kind: "box", id: n.id });
            }}
            onNodeDoubleClick={(_, n) => { if (isSysId(n.id)) toggleUnlock(n.id); }}
            onEdgeClick={(_, e) => { if (justLongPressed()) return; if (isSysId(e.id)) locked?.onLineClick?.(unSysId(e.id)); else onItemClick?.({ kind: "line", id: e.id }); }}
            onEdgeDoubleClick={(_, e) => { if (!readOnly && !isSysId(e.id)) actions.editEdgeLabel(e.id); }}
            connectionMode={ConnectionMode.Loose}
            connectOnClick={false}
            onPaneClick={() => { setNextMenu(null); setLinkFrom(null); onItemClick?.(null); }}
            onMoveStart={() => setNextMenu(null)}
            defaultEdgeOptions={{ type: "flow", markerEnd: MARKER }}
            connectionLineStyle={{ stroke: "#7c3aed", strokeWidth: 2 }}
            connectionLineType={CONNECTION_LINE[edgeShape]}
            snapToGrid snapGrid={[GRID, GRID]}
            nodesDraggable={!readOnly} nodesConnectable={!readOnly} elementsSelectable
            multiSelectionKeyCode={["Shift", "Control", "Meta"]}
            deleteKeyCode={readOnly ? null : ["Delete", "Backspace"]}
            selectionOnDrag={!coarse} panOnDrag={coarse ? true : [1, 2]} selectionMode={SelectionMode.Partial} panActivationKeyCode="Space"
            onPaneContextMenu={(e) => onCtx(e, "pane")}
            onNodeContextMenu={(e, n) => (n.id.startsWith(VG) || n.id === SYS_BG || isSysId(n.id) ? onCtx(e, "pane") : onCtx(e, n.type === "person" ? "person" : "box", n.id))}
            onEdgeContextMenu={(e, ed) => (ed.id.startsWith(VG) || isSysId(ed.id) ? onCtx(e, "pane") : onCtx(e, "line", ed.id))}
            onSelectionContextMenu={(e, ns) => { const first = ns.find((n) => !isSysId(n.id)); if (first) onCtx(e, first.type === "person" ? "person" : "box", first.id); else onCtx(e, "pane"); }}
            minZoom={0.2} maxZoom={2.5}
            zoomOnDoubleClick={false}
          >
            <Background variant={BackgroundVariant.Dots} gap={GRID} size={1.2} color="#cbd5e1" />
            <FitWhenMeasured readyRef={nodesReadyRef} onReady={fitOnReady} />
            <Controls showInteractive={false} position="bottom-left" />
            {/* เลือกหลายกล่อง → แถบเครื่องมือกลุ่มอันเดียวเหนือกลุ่ม */}
            {!readOnly && selectedIds.length > 1 && (
              <NodeToolbar nodeId={selectedIds} isVisible position={Position.Top} offset={10} style={{ zIndex: 1100 }}>
                <FlowTools ids={selectedIds} />
              </NodeToolbar>
            )}
          </ReactFlow>
          </FlowLockedCtx.Provider>
          {voiceOpen && !readOnly && voice?.enabled && (
            <BoardVoicePanel t={t} listen={voice.listen} entity={`${entityType}/${entityId}`} selectedCount={selectedIds.length}
              getBoard={voiceGetBoard} preview={voicePreview} apply={voiceApply} cancel={voiceCancel} onClose={() => setVoiceOpen(false)} />
          )}
          {mdOpen && !readOnly && (
            <BoardMdImportPanel t={t} entity={`${entityType}/${entityId}`} fileName={fileName} aiEnabled={!!voice?.enabled} seed={mdSeed}
              getBoard={voiceGetBoard} getMarkdown={() => sceneToMarkdown(sceneRef.current)} preview={voicePreview} apply={voiceApply} cancel={voiceCancel}
              onClose={() => { setMdOpen(false); setMdSeed(null); }} notify={(m, v) => pushToast(v ?? "success", m)} />
          )}
          {/* ➕ เมนูขั้นตอนต่อไป (กดจุดข้างกล่อง) — ชนิดที่ใช้ล่าสุดขึ้นก่อน */}
          {nextMenu && !readOnly && (() => {
            const r = wrapRef.current?.getBoundingClientRect();
            const W = 272, H = 200;
            const left = Math.max(4, Math.min(nextMenu.x + 14, (r?.width ?? 800) - W - 4));
            const top = Math.max(4, Math.min(nextMenu.y - 24, (r?.height ?? 600) - H - 4));
            const kinds: FlowKind[] = PALETTE_KINDS.filter((k) => k !== "zone" && k !== "shape");
            const ordered = recentKind && kinds.includes(recentKind) ? [recentKind, ...kinds.filter((k) => k !== recentKind)] : kinds;
            const isQ = nodesRef.current.find((n) => n.id === nextMenu.id)?.type === "question";
            return (
              <div className="nodrag nopan absolute z-30 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl" style={{ left, top, width: W }}
                onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") setNextMenu(null); }}>
                <div className="flex items-center px-1 pb-1 text-[11px] text-slate-500">
                  <span className="flex-1">{t("ขั้นตอนต่อไป", "Next step")}{isQ ? t(" · สร้างทาง ใช่ / ไม่ใช่ ให้", " · adds Yes / No paths") : ""}</span>
                  <button type="button" onClick={() => setNextMenu(null)} className="rounded p-0.5 text-slate-400 hover:bg-slate-100" aria-label={t("ปิด", "Close")}><Icon value="i:x" /></button>
                </div>
                <div className="grid grid-cols-4 gap-0.5">
                  {ordered.map((k) => (
                    <button key={k} type="button" autoFocus={k === ordered[0]} onClick={() => createNext(k)} title={t(FLOW_KIND_META[k].hintTh, FLOW_KIND_META[k].hintEn)}
                      className="flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] leading-tight text-slate-600 hover:bg-violet-50 hover:text-violet-700 focus:bg-violet-50 focus:outline-none">
                      <Icon value={FLOW_KIND_META[k].icon} /><span className="line-clamp-1">{t(FLOW_KIND_META[k].th, FLOW_KIND_META[k].en)}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
          {nodes.length === 0 && !locked && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <EmptyState title={readOnly ? t("ยังไม่มีแผนผัง", "No chart yet") : t("เริ่มจากกดปุ่มกล่องด้านบน", "Start with a box button above")}
                hint={readOnly ? undefined : t("ลากจากจุดขอบกล่องไปอีกกล่อง = ต่อเส้น · ดับเบิลคลิกกล่อง = แก้ข้อความ · วางข้อความ/กล่องที่คัดลอกมา = Ctrl+V", "Drag from a box edge dot to another box to connect · double-click a box to edit · Ctrl+V pastes text or copied boxes")} />
            </div>
          )}
        </div>
        {/* ของที่หน้าแม่ให้ลอยบนกระดาน (การ์ดรายละเอียด) — อยู่ในกรอบกระดาน เลยยังเห็นตอนเต็มจอ */}
        {overlay}
      </div>
      {ctxMenu.element}
      {fullscreenPanel && (
        <FloatingPanel open={fs && fsPanel} onClose={() => setFsPanel(false)} title={fullscreenPanel.title}
          width={320} height={520} userPrefKey={`flowchart-fs-panel:${entityType}`} closeOnEscape={false}
          initialPos={typeof window !== "undefined" ? { x: Math.max(8, window.innerWidth - 340), y: 96 } : undefined}>
          <div className="p-3">{fullscreenPanel.content}</div>
        </FloatingPanel>
      )}

      {linkFrom && (
        <div className="fixed bottom-4 left-1/2 z-[1150] flex -translate-x-1/2 items-center gap-2 rounded-full bg-violet-700 px-4 py-2 text-[12.5px] text-white shadow-lg">
          <Icon value="i:link" />{t("แตะกล่องปลายทางเพื่อต่อเส้น", "Tap the box to connect to")}
          <button type="button" onClick={() => setLinkFrom(null)} className="rounded-full bg-white/20 px-2 text-[11px] hover:bg-white/30">{t("ยกเลิก", "Cancel")}</button>
        </div>
      )}
      {peek && <PagePeek href={peek.href} label={peek.label} anchor={peek.rect} t={t} onBig={() => { setPeek(null); setBigPage({ href: peek.href, label: peek.label }); }}
        onClose={() => setPeek(null)} />}
      {bigPage && <FlowPagePreview nodeId={null} page={bigPage} onClose={() => setBigPage(null)} />}
      <FolderCardModal open={folderOpen} onClose={() => setFolderOpen(false)}
        onPlace={(_skeletons, info) => { addNode("folder", { label: info.label, path: info.path }); setFolderOpen(false); }} />

      {actPick && (
        <ActionPicker key={`${actPick.id ?? "new"}${actPick.edge ?? ""}`} anchor={() => actPick.at ?? boxRect(actPick.id)} editing={actPickNode?.data ?? null} inserting={!!actPick.edge}
          onClose={() => setActPick(null)} onPick={pickAction} />
      )}
      {progPick && (
        <ProgramPicker key={`${progPick.id ?? "new"}${progPick.edge ?? ""}`} anchor={() => progPick.at ?? boxRect(progPick.id)} editing={progPickNode?.data ?? null} inserting={!!progPick.edge}
          onClose={() => setProgPick(null)} onPick={pickProgram} />
      )}
      {howto && <ProgramHowto anchor={() => boxRect(howto.id)} program={howto.program} onClose={() => setHowto(null)} />}
      {pathPick && (
        <FolderPathPopover anchor={() => boxRect(pathPick)} onClose={() => setPathPick(null)}
          onAdd={(path) => setNodes((ns) => ns.map((n) => (n.id === pathPick ? { ...n, data: { ...n.data, path } } : n)))} />
      )}

      {/* กล่อง "ไฟล์" / ไฟล์ในกล่อง "ที่เก็บ": เลือกประเภทไฟล์ (ไอคอนกลาง lib/file-types) — แก้กล่องเดิม = ขยายกล่องให้พอดี (ไม่ย่อ) */}
      {filePick && filePickNode?.type !== "storage" && (
        <FileKindPicker key={filePick.id ?? "new"} anchor={() => {
          const el = filePick.id ? boardRef.current?.querySelector(`.react-flow__node[data-id="${filePick.id}"]`) : null;
          return filePick.at ?? (el ?? wrapRef.current)?.getBoundingClientRect() ?? { left: 80, right: 80, top: 80, bottom: 80 };
        }} editing={filePickNode?.data ?? null} counts={kindCounts} onClose={() => setFilePick(null)} onPickExts={pickFileExts} onPickKind={pickFileKind} onShowExts={(on) => { if (filePick.id) showFileExts([filePick.id], on); }} onFind={showKind} />
      )}
      <FileTypePickerModal open={!!filePick && filePickNode?.type === "storage"} onClose={() => setFilePick(null)}
        initial={filePickNode ? { exts: filePickNode.data.exts, label: filePickNode.data.label } : undefined}
        hideLabel confirmText={t("ใช้ประเภทนี้", "Apply")} onDone={pickFileExts} />

      {/* กล่อง "ที่เก็บ": เลือกไอคอนที่เก็บ (lib/storage-places) — กดปุ่ม "ที่เก็บ" = สร้างใหม่ · ปุ่ม "ไอคอน" บนกล่อง = เปลี่ยน */}
      <StoragePlaceModal open={!!placePick} current={placePickNode?.data.place ?? null} onClose={() => setPlacePick(null)}
        suggest={placePickNode && !placePickNode.data.place ? guessPlace(placePickNode.data.label) : null}
        onPick={(place) => {
          const id = placePick?.id;
          setPlacePick(null);
          if (!id) { addNode("storage", place ? { place } : undefined); return; }
          setNodes((ns) => ns.map((n) => {
            if (n.id !== id) return n;
            const old = storagePlaceOf(n.data.place);
            const defaults = [t(FLOW_KIND_META.storage.th, FLOW_KIND_META.storage.en), old ? t(old.th, old.en) : null].filter(Boolean);
            const next = storagePlaceOf(place);
            const data: FlowNodeData = { ...n.data };
            if (next) data.place = next.key; else delete data.place;
            if (next && (!n.data.label.trim() || defaults.includes(n.data.label))) data.label = t(next.th, next.en);   // ชื่อเดิมเป็นค่าตั้งต้น → ใช้ชื่อที่เก็บใหม่
            return { ...n, data, ...refitIconBox(boxOf(n), data) };
          }));
        }} />

      {/* กล่อง "ที่เก็บ": ผูกกับกฎที่เก็บจริง (/api/storage-rules) — แผนไม่ตรงกฎ = ป้ายส้มใต้กล่อง */}
      {/* กล่อง "ไอคอน": ไอคอนเส้นชุดกลาง + สี (สีเก็บในค่า i:key#hex) */}
      {iconPick && (() => {
        const node = iconPick.id ? nodes.find((n) => n.id === iconPick.id) : null;
        const { value, color } = splitIconColor(node?.data.icon ?? "");
        return (
          <IconPickerModal open onClose={() => setIconPick(null)} title={t("เลือกไอคอน", "Choose an icon")} value={value || null} settings={iconSettings}
            color={color} defaultColor={null}
            onColor={(hex) => { if (node) setNodes((ns) => ns.map((n) => (n.id === node.id ? { ...n, data: { ...n.data, icon: joinIconColor(value || "i:bell", hex) } } : n))); }}
            onPick={(v) => {
              const id = iconPick.id; setIconPick(null);
              if (!v) return;
              const icon = joinIconColor(v, color);
              if (!id) { addNode("icon", { icon, label: "" }); return; }
              setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, icon } } : n)));
            }} />
        );
      })()}
      {/* กล่อง "ไอคอนแอป": โลโก้ (ในระบบ · จากชื่อเว็บ · ลิงก์รูป · อัปโหลด) */}
      <AppIconModal open={!!appPick} onClose={() => setAppPick(null)}
        initial={(() => { const n = appPick?.id ? nodes.find((x) => x.id === appPick.id) : null; return n ? { img: n.data.img, icon: n.data.icon, fill: n.data.fill, label: splitFlowLabel(n.data.label).title } as AppIconPick : null; })()}
        onDone={(p) => {
          const id = appPick?.id; setAppPick(null);
          if (!id) { addNode("appicon", { label: p.label, ...(p.img ? { img: p.img } : {}), ...(p.icon ? { icon: p.icon } : {}), ...(p.fill ? { fill: p.fill } : {}) }); return; }
          setNodes((ns) => ns.map((n) => {
            if (n.id !== id) return n;
            const data: FlowNodeData = { ...n.data, label: p.label };
            if (p.img) data.img = p.img; else delete data.img;
            if (p.icon) data.icon = p.icon; else delete data.icon;
            if (p.fill) data.fill = p.fill; else delete data.fill;
            return { ...n, data };
          }));
        }} />

      <StorageRuleModal open={!!rulePick} current={rulePick ? nodes.find((n) => n.id === rulePick.id)?.data.rule ?? null : null}
        rules={storageRules.rules} error={storageRules.error} onReload={storageRules.reload} onClose={() => setRulePick(null)}
        onPick={(ruleKey) => {
          const id = rulePick?.id;
          setRulePick(null);
          if (!id) return;
          setNodes((ns) => ns.map((n) => {
            if (n.id !== id) return n;
            const data: FlowNodeData = { ...n.data };
            if (ruleKey) data.rule = ruleKey; else delete data.rule;
            return { ...n, data };
          }));
        }} />

      {/* กล่อง "หน้าใน ERP": เลือกหน้าจากเมนูจริง (ของกลาง components/menu-page-picker) — ปุ่ม "หน้าใน ERP" = สร้างใหม่ · "เปลี่ยนหน้า" บนกล่อง = เปลี่ยน */}
      <MenuPagePickerModal open={!!pagePick} onClose={() => setPagePick(null)}
        current={pagePickNode ? { href: pagePickNode.data.href, app: pagePickNode.data.app ?? "" } : null}
        existing={pagePick && !pagePick.id ? nodes.filter((n) => n.type === "page" && n.data.href).map((n) => n.data.href!) : undefined}
        // เพิ่มกล่องใหม่ = เลือกได้หลายหน้า → วางเป็นตาราง 3 คอลัมน์กลางจอ ทีเดียว (Ctrl+Z ครั้งเดียวย้อนทั้งชุด · เจ้าของเลือก 2026-11-22 แบบ A)
        onPickMany={pagePick && !pagePick.id ? (pages) => {
          setPagePick(null);
          const r = wrapRef.current?.getBoundingClientRect();
          const c = r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
          const cols = Math.min(3, pages.length), W = FLOW_KIND_META.page.w + 40, H = FLOW_KIND_META.page.h + 40;
          const rows = Math.ceil(pages.length / cols);
          const made = pages.map((p, i) => makeFlowNode("page", { x: c.x + ((i % cols) - (cols - 1) / 2) * W, y: c.y + (Math.floor(i / cols) - (rows - 1) / 2) * H }, t,
            { label: p.label, href: p.href, app: p.app || undefined, appName: p.app ? p.appName : undefined, icon: p.icon || undefined }));
          setNodes((ns) => [...ns.map((x) => (x.selected ? { ...x, selected: false } : x)), ...toRFNodes({ ...EMPTY_FLOW_SCENE, nodes: made }, new Set(made.map((m) => m.id)))]);
        } : undefined}
        onPick={(p) => {
          const id = pagePick?.id;
          setPagePick(null);
          const page: Partial<FlowNodeData> = { href: p.href, app: p.app || undefined, appName: p.app ? p.appName : undefined, icon: p.icon || undefined };
          if (!id) { addNode("page", { label: p.label, ...page }); return; }
          setNodes((ns) => ns.map((n) => {
            if (n.id !== id) return n;
            const { sub } = splitFlowLabel(n.data.label);   // เปลี่ยนหน้า = หัวข้อเป็นชื่อหน้าใหม่ · บรรทัดคำอธิบายที่พิมพ์ไว้คงเดิม
            const data: FlowNodeData = { ...n.data, ...page, label: sub ? `${p.label}\n${sub}` : p.label };
            if (!data.app) delete data.app;
            if (!data.appName) delete data.appName;
            if (!data.icon) delete data.icon;
            return { ...n, data };
          }));
        }} />
    </FlowPeopleCtx.Provider></FlowBoardCtx.Provider>
  );
}
