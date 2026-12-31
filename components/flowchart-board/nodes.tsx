"use client";

// กล่อง + เส้นของกระดาน flowchart กลาง (ใช้ภายใน components/flowchart-board เท่านั้น)
// สี/ขนาด/ชนิด อ่านจาก lib/flowchart (FLOW_PALETTE / FLOW_KIND_META) — ที่เดียวกับตอนบันทึกเป็นรูป

import { Fragment, createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BaseEdge, EdgeLabelRenderer, Handle, NodeResizer, NodeToolbar, Position, useReactFlow, useStore, useUpdateNodeInternals, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { flowEdgePath } from "./edge-path";
import { Icon } from "@/components/icon";
import { FileTypeIcon } from "@/components/file-type-icon";
import { FLOW_COLORS, FLOW_EDGE_SHAPES, FLOW_EDGE_SHAPE_META, FLOW_KIND_META, FLOW_PALETTE, ICON_SCALE_MAX, ICON_SCALE_MIN, edgeShapeOf, flowIconSizes, iconBoxBaseSize, iconRoomOf, nodeColor, splitFlowLabel, todoProgress, toggleTodo, newFlowId, TODO_MAX, TODO_MAX_LV, bulletMarks, visibleTodos, todoHasKids, indentTodo, iconMotionOf, setIconMotion, type FlowTodo, type FlowColor, type FlowEdgeShape, type FlowKind, type FlowNodeData, shownFlowLabel } from "@/lib/flowchart";
import { storagePlaceOf, storagePlaceSvg } from "@/lib/storage-places";
import { plainToRich, richToPlain, sanitizeRich } from "@/lib/flowchart-rich";
import { BoxFormatBar, RichEditor, RichText, type BoxFormatOp } from "./rich-text";
import type { PlanRuleCheck } from "@/lib/storage-policy";
import { flowShapeOf } from "@/lib/flowchart-shapes";
import { RESHAPE_KINDS } from "@/lib/flowchart";
import { ShapePalette } from "./shape-palette";
import { StylePicker, cssToStyle } from "./style-picker";
import { ColorPanel } from "./rich-text";
import { TextFormatBar, applyTextShortcut, domTextAdapter, isInTextBar, useLinkRequest } from "@/components/text-format-bar";
import { richToPlain as richPlain } from "@/lib/flowchart-rich";
import { r2ImageUrl } from "@/lib/r2-image";
import { splitIconColor } from "@/lib/icon-registry";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { actionNodeSize, programNodeSize, FILE_SUB_BOX, fileSubsSize, hasFileSubs, type FlowFileSub, DEFAULT_TODO_TAGS, sortTodosByTag, itemHandleId, itemOfHandle, type FlowTodoTag } from "@/lib/flowchart";
import { bentEdgePath, cleanBend, edgeRuns, isWorkStatus, type FlowEdgeAnim, type FlowEdgeBend, type FlowWorkStatus } from "@/lib/flowchart";
import { PERSON_ROLE_META, isPersonRole } from "@/lib/flowchart";
import { OwnerBadge, RoleSwitch } from "./person-node";

/** ป้ายความด่วน 1 อัน (สีตามชุดสีของกระดาน) */
function TodoTagChip({ tag, onClick, empty, t }: { tag?: FlowTodoTag; onClick?: (e: React.MouseEvent) => void; empty?: boolean; t: (th: string, en: string) => string }) {
  const PAL = usePal();
  const p = tag ? PAL[tag.color] : null;
  return (
    <button type="button" onClick={onClick} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} disabled={!onClick}
      title={onClick ? t("ป้ายความด่วน — กดเพื่อเปลี่ยน", "Priority tag — click to change") : undefined}
      className={`nodrag nopan shrink-0 whitespace-nowrap rounded-full border px-1.5 text-[10px] leading-[17px] ${!tag && empty ? "invisible border-dashed border-slate-300 text-slate-400 group-hover:visible" : ""} ${onClick ? "cursor-pointer" : "cursor-default"}`}
      style={p ? { background: p.fill, borderColor: p.stroke, color: p.text } : undefined}>
      {tag ? tag.label : t("+ ป้าย", "+ Tag")}
    </button>
  );
}

/** แผงจัดการป้าย (ตั้งชื่อ/สี/เพิ่ม/ลบ/เรียง = ลำดับความด่วน) — ระดับกระดาน ใช้กับทุกกล่องรายการงาน */
function TodoTagEditor({ tags, onChange, onClose, t }: { tags: FlowTodoTag[]; onChange: (tags: FlowTodoTag[] | null) => void; onClose: () => void; t: (th: string, en: string) => string }) {
  const PAL = usePal();
  const set = (i: number, patch: Partial<FlowTodoTag>) => onChange(tags.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="nodrag nopan nowheel w-[250px] space-y-1 rounded-lg border border-slate-200 bg-white p-2 text-[11px] shadow-lg" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="flex items-center text-slate-500"><span className="flex-1">{t("ป้ายของกระดานนี้ (บน = ด่วนกว่า)", "Tags on this board (top = more urgent)")}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 hover:bg-slate-100" aria-label={t("ปิด", "Close")}><Icon value="i:x" /></button></div>
      {tags.map((g, i) => (
        <div key={g.key} className="flex items-center gap-1">
          <button type="button" disabled={i === 0} onClick={() => onChange(moveItem(tags, i, i - 1))} className="text-slate-400 disabled:opacity-30" aria-label={t("ขึ้น", "Up")}><Icon value="i:chevron-up" /></button>
          <input value={g.label} maxLength={20} onChange={(e) => set(i, { label: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) set(i, { label: g.label || "ป้าย" }); }}
            className="h-6 min-w-0 flex-1 rounded border border-slate-200 px-1 text-[11px] outline-none focus:border-violet-400" />
          <span className="flex gap-0.5">{FLOW_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => set(i, { color: c })} aria-label={c}
              className={`h-3.5 w-3.5 rounded-full border-2 ${g.color === c ? "ring-2 ring-violet-300" : ""}`} style={{ background: PAL[c].fill, borderColor: PAL[c].stroke }} />
          ))}</span>
          <button type="button" onClick={() => onChange(tags.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600" aria-label={t("ลบป้าย", "Delete tag")}><Icon value="i:trash" /></button>
        </div>
      ))}
      <div className="flex gap-1 pt-1">
        {tags.length < 12 && <button type="button" onClick={() => onChange([...tags, { key: `t${Date.now().toString(36)}`, label: t("ป้ายใหม่", "New tag"), color: "violet" }])}
          className="flex-1 rounded border border-dashed border-slate-300 py-0.5 text-violet-700 hover:bg-violet-50">+ {t("เพิ่มป้าย", "Add tag")}</button>}
        <button type="button" onClick={() => onChange(null)} className="rounded border border-slate-200 px-2 py-0.5 text-slate-500 hover:bg-slate-50" title={t("กลับเป็น ด่วน / ไม่ด่วน / ว่างค่อยทำ", "Back to the default tags")}>{t("ค่าเดิม", "Reset")}</button>
      </div>
    </div>
  );
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** มีการจัดรูปแบบจริงไหม (ไม่มี = เก็บแค่ข้อความล้วน) */
const hasFormat = (html: string) => /<(b|strong|i|em|u|s|strike|span|a)\b/i.test(html);

/** บรรทัดพิมพ์จัดรูปแบบ (ข้อในรายการงาน · ชื่อการ์ด) — พิมพ์/คลุมดำแล้วแถบจัดข้อความกลางขึ้นเหนือบรรทัด
 *  Enter = บันทึก · Esc = ยกเลิก · คลิกข้างนอก = บันทึก (กดในแถบไม่นับว่าออก) · onDone(null) = ยกเลิก */
function RichLineEditor({ initialHtml, onDone, className = "", placeholder, onTab }: {
  initialHtml: string; onDone: (r: { html?: string; text: string } | null) => void; className?: string; placeholder?: string;
  /** มี = กด Tab / Shift+Tab ระหว่างพิมพ์ = ย่อหน้าเข้า/ออก (ข้อในรายการ) */
  onTab?: (dir: 1 | -1) => void;
}) {
  const { t } = useBoard();
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const [ready, setReady] = useState(false);
  const [linkReq, askLink] = useLinkRequest();
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.innerHTML = sanitizeRich(initialHtml);
    el.focus();
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
    setReady(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = (save: boolean) => {
    if (done.current) return; done.current = true;
    const el = ref.current;
    if (!save || !el) { onDone(null); return; }
    const html = sanitizeRich(el.innerHTML.replace(/<\/?(div|p)[^>]*>/gi, " ").replace(/<br\s*\/?>/gi, " "));
    const text = richPlain(html).replace(/\s+/g, " ").trim();
    onDone({ text, ...(text && hasFormat(html) ? { html } : {}) });
  };
  return (
    <div className="nodrag nopan nowheel relative min-w-0 flex-1" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null) && !isInTextBar(e.relatedTarget)) finish(true); }}>
      <div className="absolute bottom-full left-0 z-30 mb-1">{ready && ref.current && <TextFormatBar t={t} adapter={domTextAdapter(ref.current)} linkRequest={linkReq} />}</div>
      <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" data-placeholder={placeholder}
        onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); finish(true); return; }
          if (e.key === "Escape") { e.preventDefault(); finish(false); return; }
          if (e.key === "Tab" && onTab) { e.preventDefault(); onTab(e.shiftKey ? -1 : 1); return; }
          if (ref.current) applyTextShortcut(e, domTextAdapter(ref.current), askLink);
        }}
        onPaste={(e) => { e.preventDefault(); const txt = e.clipboardData.getData("text/plain").replace(/\s+/g, " "); try { document.execCommand("insertText", false, txt); } catch { /* ไม่รองรับ */ } }}
        className={`fc-rich rounded border border-violet-300 bg-white px-1.5 py-0.5 text-[12px] text-slate-800 outline-none focus:ring-2 focus:ring-violet-200 ${className}`} />
    </div>
  );
}
/** แสดงบรรทัดจัดรูปแบบ (ไม่มี = ข้อความล้วน) */
const RichInline = ({ html, text, className = "" }: { html?: string; text: string; className?: string }) =>
  html ? <span className={`fc-rich ${className}`} dangerouslySetInnerHTML={{ __html: sanitizeRich(html) }} /> : <span className={className}>{text}</span>;
import { FLOW_STYLE_EDGE, effectiveStyle, flowStyleBoxCss, flowStyleLook, type FlowStyleKey, type FlowStyleLook } from "@/lib/flowchart-styles";
/** สีตัวหนังสือตามสไตล์กล่อง (null = ตามชุดสีปกติ) */
const ToneCtx = createContext<{ text: string; sub: string } | null>(null);
import { actionView } from "@/lib/action-kinds";
import { newNoteTable, tableFromText, type NoteTable } from "@/lib/flow-note-table";
import { programView, type FlowProgram } from "@/lib/flow-programs";
import { NoteTableView } from "./note-table";
import { CopyPathButton } from "@/components/copy-path-button";
import { fileKindOwnName, fileKindView, type FileKind } from "@/lib/file-kinds";
import { themePalette } from "@/lib/flowchart-themes";
/** สีทั้ง 7 ตามชุดสีของกระดาน */
const usePal = () => themePalette(useBoard().boardTheme);
import { AUTO_ACTIONS, AUTO_ACTS_MAX, AUTO_STATUSES, AUTO_STATUS_META, AUTO_TRIGGERS, autoAction, autoTrigger, type AutoPick, type AutoRef, type FlowAuto } from "@/lib/flow-automation";

/** ไอคอนที่เก็บ (Google Drive · R2 · NAS ...) — SVG จาก lib/storage-places (ตัวเดียวกับตอนบันทึกเป็นรูป) */
function PlaceIcon({ place, size }: { place: string; size: number }) {
  // key ผ่าน isPlaceKey แล้วตอนโหลด (lib/flowchart parseFlowScene) · SVG สร้างจากค่าคงที่ของเราเอง
  return <span className="inline-block shrink-0 leading-[0]" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: storagePlaceSvg(place, size) }} />;
}

/** แถวไอคอนไฟล์เล็ก ๆ ใต้ชื่อกล่องที่เก็บ */
function ExtRow({ exts, size }: { exts?: string[]; size: number }) {
  if (!exts?.length) return null;
  return <div className="flex flex-wrap justify-center gap-0.5">{exts.map((e) => <FileTypeIcon key={e} ext={e} size={size} title="" />)}</div>;
}

export type FlowRFNode = Node<FlowNodeData, FlowKind>;

/** ของที่กล่อง/เส้นต้องเรียกกลับไปที่กระดาน */
export type FlowBoardActions = {
  readOnly: boolean;
  /** กดป้ายบนเส้น → แจ้งหน้าแม่ (การ์ดรายละเอียด) — ป้ายอยู่นอกเส้น เลยไม่ผ่าน onEdgeClick ของกระดาน */
  openLine?: (id: string) => void;
  /** ป้ายเสริมบนเส้นจากหน้าแม่ (FlowchartBoardProps.edgeBadge) */
  edgeBadge?: (edgeId: string) => ReactNode;
  /** ป้ายเสริมใต้กล่องจากหน้าแม่ (FlowchartBoardProps.nodeBadge) */
  nodeBadge?: (nodeId: string) => ReactNode;
  t: (th: string, en: string) => string;
  updateData: (id: string, patch: Partial<FlowNodeData>) => void;
  /** ขยายกล่องให้อย่างน้อยเท่านี้ (ไม่หดกล่องที่ใหญ่อยู่แล้ว) — ใช้หลังพิมพ์ข้อความยาวกว่ากล่อง */
  growNode: (id: string, w: number, h: number) => void;
  /** จัดรูปแบบทั้งกล่อง (หลายกล่องพร้อมกันได้) + สีพื้น/เส้นขอบกำหนดเอง — ./rich-text BoxFormatBar */
  formatNodes: (ids: string[], op: BoxFormatOp) => void;
  /** กล่องที่เพิ่งสร้างจาก "ขั้นตอนต่อไป" → เข้าโหมดพิมพ์ทันที (กล่องเห็นแล้วเรียก clearAutoEdit) */
  autoEditId: string | null;
  clearAutoEdit: () => void;
  /** กล่อง "ไฟล์" (และไฟล์ที่เก็บในกล่อง "ที่เก็บ"): เปิดป๊อปเลือกประเภทไฟล์ */
  editFileTypes: (id: string) => void;
  /** ชุดประเภทงานของไฟล์ (lib/file-kinds) · null = ยังไม่โหลด → ใช้สำเนาในกล่อง */
  fileKinds: FileKind[] | null;
  /** กล่อง "งาน": เปิดแผงเลือกงาน · รายการล่าสุดจากชุดกลาง (lib/action-kinds) */
  editAction: (id: string) => void;
  actionKinds: FileKind[] | null;
  /** กล่องโปรแกรม: รายชื่อในระบบ + ชื่อที่พิมพ์เอง (null = ยังไม่โหลด) */
  programs: FlowProgram[] | null;
  programNames: FileKind[] | null;
  editProgram: (id: string) => void;
  /** เปิดโฟลเดอร์ (คัดลอกที่อยู่ให้ด้วย) หรือดาวน์โหลด */
  openProgram: (p: FlowProgram) => void;
  showHowto: (id: string, p: FlowProgram) => void;
  /** ตารางในโน้ต · null = ลบตาราง */
  setNoteTable: (id: string, table: NoteTable | null) => void;
  noteTableCut: () => void;
  /** โฟลเดอร์ที่ยังไม่มีที่อยู่: เปิดช่องวางที่อยู่ */
  editFolderPath: (id: string) => void;
  /** พับ/กางรายการประเภทย่อยของกล่องไฟล์ */
  foldFileSubs: (ids: string[], fold: boolean) => void;
  /** กล่อง "ที่เก็บ": เปิดป๊อปเลือกไอคอนที่เก็บ (Google Drive · R2 · NAS ...) */
  editPlace: (id: string) => void;
  /** กล่อง "หน้าใน ERP": เปิดป๊อปเลือกหน้าจากเมนูจริง (components/menu-page-picker) */
  editPage: (id: string) => void;
  /** เปิดหน้าใน ERP (แท็บใหม่ — แผนผังยังเปิดค้างไว้) */
  openPage: (href: string) => void;
  /** ชื่อแอปล่าสุด + หน้ายังอยู่ในเมนูไหม (จากเมนูจริง) · null = ยังโหลดเมนูไม่เสร็จ (ใช้ค่าที่จำไว้ในกล่อง) */
  pageInfo: (href: string, app?: string) => { appName: string; appIcon: string | null; missing: boolean } | null;
  /** กล่องที่เลือกอยู่ (ไว้ซ่อนแถบเครื่องมือรายกล่องตอนเลือกหลายกล่อง — ใช้แถบกลุ่มแทน) */
  selectedIds: string[];
  setColor: (ids: string[], color: FlowColor) => void;
  /** ขนาดไอคอนตอนนี้ของกล่องที่เลือก (null = ในกลุ่มไม่มีกล่องที่มีไอคอน) */
  iconScaleOf: (ids: string[]) => number | null;
  /** ปุ่ม − / + ขนาดไอคอน (dir) · 0 = กลับ 100% — เลือกหลายกล่อง = ทุกกล่องที่มีไอคอนขนาดเท่ากัน */
  stepIconScale: (ids: string[], dir: 1 | -1 | 0) => void;
  copyNodes: (ids: string[]) => void;
  duplicateNodes: (ids: string[]) => void;
  removeNodes: (ids: string[]) => void;
  openFolder: (path: string) => void;
  setEdgeLabel: (id: string, label: string) => void;
  /** เปลี่ยนสีเส้น (null = ตามสไตล์กระดาน) */
  setEdgeColor: (ids: string[], color: string | null) => void;
  /** เปลี่ยนแบบลูกศร (หักมุม · ตรง · โค้ง) */
  setEdgeShape: (ids: string[], shape: FlowEdgeShape) => void;
  /** เส้นวิ่ง: on / off · null = อัตโนมัติ (วิ่งเมื่อปลายทางกำลังทำ) */
  setEdgeAnim: (ids: string[], anim: FlowEdgeAnim | null) => void;
  /** จุดดัดเส้น (ระยะจากกึ่งกลาง) · null = คืนทางเดิม */
  setEdgeBend: (id: string, bend: FlowEdgeBend | null) => void;
  /** สถานะงานของกล่อง (กำลังทำ / เสร็จ) · null = ยังไม่เริ่ม · กรอบโซนไม่มีสถานะ */
  setStatus: (ids: string[], status: FlowWorkStatus | null) => void;
  editEdgeLabel: (id: string) => void;
  removeEdge: (id: string) => void;
  /** กล่อง "ที่เก็บ": เปิดป๊อปผูกกฎที่เก็บจริง (/master/storage-rules) */
  editRule: (id: string) => void;
  /** กล่อง "ไอคอน": เปิดตัวเลือกไอคอนชุดกลาง · "ไอคอนแอป": เปิดป๊อปเลือกโลโก้ (ในระบบ/จากชื่อเว็บ/ลิงก์รูป/อัปโหลด) */
  editIcon: (id: string) => void;
  editAppIcon: (id: string) => void;
  /** เปลี่ยนชนิดกล่อง (รายการงาน ⇄ บุลเล็ต — ข้อ/ระดับ/คำอธิบายอยู่ครบ) */
  setKind: (id: string, kind: FlowKind) => void;
  /** การ์ดหน้าใน ERP: กดปุ่มตา = ภาพหน้าจริงลอยข้างการ์ด (rect = กรอบการ์ดบนจอ · กดซ้ำ = ปิด) */
  peekPage: (href: string, label: string, rect: DOMRect | null) => void;
  /** ป๊อปดูหน้าจริงตัวใหญ่ */
  openPagePreview: (href: string, label: string) => void;
  /** การ์ดแบบมีภาพ: เปิด/ปิด · ถ่ายภาพหน้าจอใหม่ */
  togglePagePeek: (id: string) => void;
  capturePage: (id: string) => void;
  /** กล่องที่กำลังถ่ายภาพหน้าจออยู่ */
  capturingId: string | null;
  /** ข้อในรายการงาน: ต่อกับกล่องไหนบ้าง (id กล่องปลายเส้น) · ลบข้อ = ลบเส้นของข้อด้วย · กระดานพาไปหากล่อง */
  itemLinks: (nodeId: string, itemId: string, side?: "r" | "l") => string[];
  removeItemEdges: (nodeId: string, itemIds: string[]) => void;
  focusNode: (nodeId: string) => void;
  /** แตะจุดของข้อ (ไม่ลาก) = โหมดต่อเส้น: แตะกล่องปลายทางต่อ */
  linkFrom: { nodeId: string; handle: string } | null;
  /** ป้ายความด่วนของกระดาน (ตั้งเองได้ · ค่าตั้งต้น ด่วน/ไม่ด่วน/ว่างค่อยทำ) · null = กลับค่าตั้งต้น */
  todoTags: FlowTodoTag[];
  setTodoTags: (tags: FlowTodoTag[] | null) => void;
  /** ชุดสีของกระดาน (lib/flowchart-themes) */
  boardTheme: string;
  /** สไตล์ทั้งกระดาน (lib/flowchart-styles) */
  boardStyle: FlowStyleKey;
  /** ตั้งสไตล์กล่อง (หลายกล่องพร้อมกันได้) · null = ตามกระดาน */
  setStyle: (ids: string[], style: FlowStyleKey | null) => void;
  /** เปลี่ยนรูปทรงกล่อง (กล่อง · เริ่ม/จบ · คำถาม · รูปทรง flowchart) — ข้อความ/สี/เส้นเหมือนเดิม */
  setShape: (ids: string[], target: string) => void;
  /** รูปทรงที่ใช้ล่าสุด (แถวบนของแผง) */
  recentShapes: string[];
  /** ชื่อคนที่ล็อกอินอยู่ (กล่องรายการงานจำว่าใครติ๊ก) */
  meName: string;
  /** ผลเทียบแผนกับกฎที่ผูก · null = ไม่ได้ผูก · "loading" = กำลังโหลดกฎ */
  ruleCheck: (data: FlowNodeData) => PlanRuleCheck | "loading" | null;
};
export const FlowBoardCtx = createContext<FlowBoardActions | null>(null);
const useBoard = () => {
  const c = useContext(FlowBoardCtx);
  if (!c) throw new Error("FlowBoardCtx missing");
  return c;
};

const HANDLE_POS: [string, Position][] = [["t", Position.Top], ["r", Position.Right], ["b", Position.Bottom], ["l", Position.Left]];

/** ข้อความในกล่อง: บรรทัดแรกตัวหนา · ที่เหลือตัวเล็ก */
function LabelText({ label, color, align = "center" }: { label: string; color: FlowColor; align?: "center" | "left" | "right" }) {
  const PAL = usePal();
  const { title, sub } = splitFlowLabel(label);
  const pal = useContext(ToneCtx) ?? PAL[color];
  return (
    <div className="pointer-events-none w-full whitespace-pre-wrap break-words leading-snug" style={{ textAlign: align }}>
      <div className="text-[13px] font-semibold" style={{ color: pal.text }}>{title || "\u00a0"}</div>
      {sub && <div className="mt-0.5 text-[11px]" style={{ color: pal.sub }}>{sub}</div>}
    </div>
  );
}

/** ช่องพิมพ์ชื่อใต้ประเภทไฟล์ (ดับเบิลคลิก) — Enter/คลิกข้างนอก = เสร็จ · Esc = ยกเลิก (null) · ว่าง = ไม่มีชื่อ */
function KindNameInput({ initial, onDone, left }: { initial: string; onDone: (name: string | null) => void; left?: boolean }) {
  const { t } = useBoard();
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (name: string | null) => { if (done.current) return; done.current = true; onDone(name); };
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <input ref={ref} value={v} maxLength={80} onChange={(e) => setV(e.target.value)} onBlur={() => finish(v.trim())}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") { e.preventDefault(); finish(v.trim()); }
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
      }}
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      aria-label={t("ชื่อใต้ประเภท", "Name under the kind")} placeholder={t("ใส่ชื่อ", "Add a name")}
      className={`nodrag nopan pointer-events-auto h-6 w-full min-w-[110px] rounded-md border border-violet-300 bg-white px-1.5 ${left ? "" : "text-center"} text-[12px] text-slate-800 outline-none focus:ring-2 focus:ring-violet-200`} />
  );
}

/** กล่องไฟล์ที่มีประเภทย่อย: หัว (ไอคอน · ประเภท · ชื่อเอง · ปุ่มพับ) + แถวละประเภทย่อย (ชื่อ · นามสกุล · ที่เก็บ) — ลากเส้นจากแต่ละแถวได้
 *  ความสูงแถวคงที่ = FILE_SUB_BOX (จุดเริ่มเส้นในรูปที่บันทึกคิดจากค่าเดียวกัน) · พับอยู่ = เส้นทุกแถวออกจากหัวกล่อง */
function FileSubCard({ id, rows, fold, icon, kindName, name, color, fill, text, selected }: { id: string; rows: FlowFileSub[]; fold: boolean; icon: string; kindName: string; name: ReactNode; color: string; fill: string; text: string; selected: boolean }) {
  const { t, readOnly, foldFileSubs, itemLinks, linkFrom } = useBoard();
  const updateInternals = useUpdateNodeInternals();
  const order = rows.map((r) => r.key).join("|");
  useEffect(() => { updateInternals(id); }, [order, fold, updateInternals, id]);
  const handles = (key: string) => (["r", "l"] as const).map((side) => {
    const hid = itemHandleId(key, side);
    return (
      <Handle key={hid} id={hid} type="source" position={side === "l" ? Position.Left : Position.Right} isConnectable={!readOnly && !fold}
        className={`fc-h ${fold ? "!opacity-0" : "fc-item-h"} ${side === "l" ? "fc-item-h-l" : ""} ${!fold && itemLinks(id, key, side).length ? "fc-item-h-on" : ""} ${linkFrom?.nodeId === id && linkFrom.handle === hid ? "fc-item-h-pick" : ""}`}
        title={t("ลากเส้นจากแถวนี้ · แตะ = เลือกแล้วแตะกล่องปลายทาง", "Drag a line from this row · tap, then tap the target box")} />
    );
  });
  return (
    <div className="relative h-full w-full text-left" style={{ color: text }}>
      <div className="absolute inset-0 rounded-xl shadow-sm" style={{ background: fill, border: `1.5px solid ${color}` }} />
      <div className="relative flex items-center gap-2 px-2.5" style={{ height: FILE_SUB_BOX.head }}>
        <Icon value={icon} size={30} animate={selected ? "loop" : "hover"} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold leading-tight">{kindName}</div>
          {name}
        </div>
        <button type="button" aria-expanded={!fold} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); foldFileSubs([id], !fold); }}
          title={fold ? t("กางรายการย่อย", "Expand the list") : t("พับรายการย่อย", "Collapse the list")} aria-label={fold ? t("กางรายการย่อย", "Expand the list") : t("พับรายการย่อย", "Collapse the list")}
          className="nodrag nopan inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-[11.5px] opacity-70 hover:bg-black/5 hover:opacity-100">{rows.length}<Icon value={fold ? "i:chevron-down" : "i:chevron-up"} /></button>
        {fold && rows.map((r) => <Fragment key={r.key}>{handles(r.key)}</Fragment>)}
      </div>
      {!fold && rows.map((r) => {
        const p = storagePlaceOf(r.place);
        return (
          <div key={r.key} className="group relative flex items-center gap-1.5 border-t border-black/5 px-2.5 text-[12px]" style={{ height: FILE_SUB_BOX.row }}>
            <span className="min-w-0 flex-1 truncate" title={r.name}>{r.name}</span>
            {!!r.exts?.length && <span className="flex shrink-0 gap-0.5">{r.exts.slice(0, 3).map((e) => <FileTypeIcon key={e} ext={e} size={18} title={e.toUpperCase()} />)}</span>}
            {p && <span className="inline-flex max-w-[96px] shrink-0 items-center gap-1 text-[11px] opacity-75" title={t(`เก็บที่ ${p.th}`, `Store in ${p.en}`)}><span aria-hidden="true">→</span><span className="truncate">{t(p.th, p.en).split(" / ")[0]}</span></span>}
            {handles(r.key)}
          </div>
        );
      })}
    </div>
  );
}

/** แก้ข้อความในกล่อง (ดับเบิลคลิก) — Enter = ขึ้นบรรทัด · Ctrl+Enter หรือคลิกข้างนอก = เสร็จ · Esc = ยกเลิก */
/** ช่องพิมพ์ในกล่อง — ยืดสูงตามข้อความเอง + ลากมุมขวาล่างขยายได้ (เจ้าของสั่ง 2026-11-19 "อยากให้ปรับขนาดได้ ตอนพิมพ์")
 *  boxW/boxH = ขนาดกล่องตอนนี้ (ช่องพิมพ์เริ่มเท่ากล่อง) · พิมพ์เสร็จ = onDone(patch, ขนาดช่องพิมพ์) → กระดานขยายกล่องให้พอดี */
function InlineEditor({ initial, onDone, folder, zone, boxW, boxH }: { initial: FlowNodeData; onDone: (patch: Partial<FlowNodeData> | null, size?: { w: number; h: number }) => void; folder?: boolean; zone?: boolean; boxW?: number; boxH?: number }) {
  const { t } = useBoard();
  const [label, setLabel] = useState(initial.label);
  const [path, setPath] = useState(initial.path ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const grow = !zone && !folder;
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  // ยืดความสูงตามข้อความ (ไม่หดต่ำกว่าขนาดกล่อง / ขนาดที่ลากขยายไว้)
  useLayoutEffect(() => {
    const ta = ref.current; if (!ta || !grow) return;
    const min = Math.max(40, (boxH ?? 0) - 8, ta.offsetHeight);   // ไม่หดต่ำกว่าที่ลากขยายไว้
    ta.style.height = "auto";
    ta.style.height = `${Math.max(min, ta.scrollHeight + 2)}px`;
  }, [label, grow, boxH]);
  const commit = () => {
    const el = wrapRef.current;
    const size = grow && el ? { w: el.offsetWidth + 8, h: el.offsetHeight + 8 } : undefined;
    onDone(folder ? { label: label.trim() || t("โฟลเดอร์", "Folder"), path: path.trim() } : { label }, size);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onDone(null); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commit(); }
  };
  return (
    <div ref={wrapRef} className={`nodrag nowheel nopan absolute z-10 flex flex-col gap-1 ${zone ? "left-2 top-1.5 h-9 w-[min(320px,90%)] pointer-events-auto" : grow ? "left-1 top-1 w-max" : "inset-1"}`}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) commit(); }}>
      <textarea ref={ref} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { key(e); if (zone && e.key === "Enter") { e.preventDefault(); commit(); } }} rows={folder || zone ? 1 : 3}
        placeholder={t("บรรทัดแรก = หัวข้อ · บรรทัดถัดไป = คำอธิบาย", "First line = title · next lines = details")}
        title={grow ? t("ลากมุมขวาล่าง = ขยายช่อง · Ctrl+Enter = บันทึก", "Drag the bottom-right corner to resize · Ctrl+Enter to save") : undefined}
        style={grow ? { width: Math.max(140, (boxW ?? 0) - 8), minWidth: 120, overflow: "hidden" } : undefined}
        className={`min-h-0 rounded-md border border-violet-300 bg-white px-1.5 py-1 text-[12px] text-slate-800 shadow-sm outline-none focus:ring-2 focus:ring-violet-200 ${grow ? "resize" : "w-full flex-1 resize-none"}`} />
      {folder && (
        <input value={path} onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => { key(e); if (e.key === "Enter") { e.preventDefault(); commit(); } }}
          placeholder="Z:\Work In Process\..." className="h-7 w-full rounded-md border border-violet-300 bg-white px-1.5 text-[11px] text-slate-700 outline-none" />
      )}
    </div>
  );
}

/**
 * แถบปุ่มลอยเหนือกล่องที่เลือก: สี · แก้ข้อความ · คัดลอก · ทำซ้ำ · เปิดโฟลเดอร์ · ลบ
 *   เลือก 1 กล่อง = แถบของกล่องนั้น (ส่ง single) · เลือกหลายกล่อง = แถบกลุ่มอันเดียว (กระดานวางไว้เหนือกลุ่ม)
 */
export function FlowTools({ ids, single }: { ids: string[]; single?: { kind: FlowKind; data: FlowNodeData; onEdit: () => void } }) {
  const PAL = usePal();
  const { updateData } = useBoard();
  const { t, setColor, copyNodes, duplicateNodes, removeNodes, openFolder, editPlace, editFileTypes, editAction, editProgram, setNoteTable, editPage, openPage, iconScaleOf, stepIconScale, editRule, formatNodes, setShape, recentShapes, setStyle, togglePagePeek, setStatus, editIcon, editAppIcon, setKind } = useBoard();
  const st = single?.data.status;
  const [shapeOpen, setShapeOpen] = useState(false);
  const [pop, setPop] = useState<null | "style" | "fill" | "stroke">(null);
  const togglePop = (p: "style" | "fill" | "stroke") => { setPop((v) => (v === p ? null : p)); setFmt(false); setShapeOpen(false); };
  const canReshape = !!single && RESHAPE_KINDS.includes(single.kind);
  const cur = single ? nodeColor(single.kind, single.data) : null;
  const iconScale = iconScaleOf(ids);
  const [fmt, setFmt] = useState(false);
  const pal = PAL[cur ?? "slate"];
  const btn = "inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-slate-600 hover:bg-slate-100";
  return (
    <div className="relative">
    <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-md">
      {single?.kind !== "zone" && (
        <button type="button" className={`${btn} ${fmt ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => { setFmt((v) => !v); setShapeOpen(false); setPop(null); }}
          title={t("จัดข้อความ / สีพื้น / สีเส้นขอบ ทั้งกล่อง" + (single ? "" : " (ทุกกล่องที่เลือก)") + " · จัดเฉพาะคำ = ดับเบิลคลิกกล่อง", "Format text / fill / border for the whole box · double-click to format words")}>
          <Icon value="i:typography" />
        </button>
      )}
      {!single && <span className="px-1.5 text-[11px] font-medium text-violet-700">{t(`เลือก ${ids.length} กล่อง`, `${ids.length} selected`)}</span>}
      {FLOW_COLORS.map((c) => (
        <button key={c} type="button" title={t(PAL[c].th, PAL[c].en)} onClick={() => setColor(ids, c)}
          className={`mx-0.5 h-4 w-4 rounded-full border-2 ${cur === c ? "ring-2 ring-violet-300 ring-offset-1" : ""}`}
          style={{ background: PAL[c].fill, borderColor: PAL[c].stroke }} />
      ))}
      <span className="mx-1 h-5 w-px bg-slate-200" />
      {single?.kind === "zone" && (
        <>
          {(["dash", "solid", "none"] as const).map((l) => (
            <button key={l} type="button" onClick={() => updateData(ids[0], { line: l })} aria-pressed={(single.data.line ?? "dash") === l}
              title={t("แบบเส้นกรอบโซน", "Zone border style")}
              className={`${btn} ${(single.data.line ?? "dash") === l ? "bg-violet-100 text-violet-700" : ""}`}>{l === "dash" ? t("ประ", "Dashed") : l === "solid" ? t("ทึบ", "Solid") : t("ไม่มีเส้น", "None")}</button>
          ))}
          <label className="inline-flex items-center gap-1 px-1 text-[11px] text-slate-500" title={t("ความเข้มของพื้นโซน", "Zone fill strength")}>
            <Icon value="i:circle-half" />
            <input type="range" min={10} max={100} step={5} value={single.data.opacity ?? 55} onChange={(e) => updateData(ids[0], { opacity: Number(e.target.value) })}
              className="nodrag nopan h-1 w-16 cursor-pointer accent-violet-600" aria-label={t("ความเข้มพื้น", "Fill strength")} />
          </label>
          <span className="mx-1 h-5 w-px bg-slate-200" />
        </>
      )}
      {single?.kind !== "zone" && (
        <>
          {/* สถานะงาน (เจ้าของสั่ง 2026-11-24): กดซ้ำ = กลับเป็นยังไม่เริ่ม */}
          <button type="button" className={`${btn} ${st === "doing" ? "bg-amber-100 text-amber-800" : ""}`} aria-pressed={st === "doing"} onClick={() => setStatus(ids, st === "doing" ? null : "doing")}
            title={t("กำลังทำ — กรอบเส้นประวิ่งรอบกล่อง · เส้นที่วิ่งเข้ามาขยับด้วย · กดอีกที = ยังไม่เริ่ม", "Doing — running dashed frame · lines into it move · click again to clear")}>
            <Icon value="i:circle-dashed" />{t("กำลังทำ", "Doing")}
          </button>
          <button type="button" className={`${btn} ${st === "done" ? "bg-emerald-100 text-emerald-800" : ""}`} aria-pressed={st === "done"} onClick={() => setStatus(ids, st === "done" ? null : "done")}
            title={t("เสร็จ — กรอบเขียว · กดอีกที = ยังไม่เริ่ม", "Done — green frame · click again to clear")}>
            <Icon value="i:circle-check" />{t("เสร็จ", "Done")}
          </button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
        </>
      )}
      {(
        <>
          {single?.kind !== "zone" && <button type="button" className={`${btn} ${pop === "style" ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => togglePop("style")}
            title={t("สไตล์กล่อง (ปกติ · minimal · comic · luxury · punk-hazard · y2k)" + (single ? "" : " — ทุกกล่องที่เลือก"), "Box style" + (single ? "" : " — all selected"))}>
            <Icon value="i:palette" />{t("สไตล์", "Style")}
          </button>}
          <button type="button" className={`${btn} relative ${pop === "fill" ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => togglePop("fill")} title={t("สีพื้นเอง", "Custom fill")}>
            <Icon value="i:paint" /><span className="absolute bottom-0.5 left-1.5 right-1.5 h-[3px] rounded border border-slate-300" style={{ background: single?.data.fill ?? pal.fill }} />
          </button>
          <button type="button" className={`${btn} relative ${pop === "stroke" ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => togglePop("stroke")} title={t("สีเส้นขอบเอง", "Custom border")}>
            <Icon value="i:square" /><span className="absolute bottom-0.5 left-1.5 right-1.5 h-[3px] rounded" style={{ background: single?.data.stroke ?? pal.stroke }} />
          </button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
        </>
      )}
      {canReshape && (
        <button type="button" className={`${btn} ${shapeOpen ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => { setShapeOpen((v) => !v); setFmt(false); setPop(null); }}
          title={t("เปลี่ยนรูปทรงกล่องนี้ — ข้อความ สี และเส้นที่ต่ออยู่เหมือนเดิม", "Change this box's shape — text, colour and lines stay")}>
          <Icon value="i:category" />{t("รูปทรง", "Shape")}
        </button>
      )}
      {single && <button type="button" className={btn} onClick={single.onEdit} title={single.data.act ? t("ใส่/แก้ชื่อใต้งาน (หรือดับเบิลคลิกกล่อง)", "Add or edit the name (or double-click)") : single.data.fileKind ? t("ใส่/แก้ชื่อใต้ประเภท (หรือดับเบิลคลิกกล่อง)", "Add or edit the name (or double-click)") : single.kind === "file" ? t("เลือกประเภทไฟล์ / แก้ชื่อ (หรือดับเบิลคลิกกล่อง)", "Choose file types / rename (or double-click)") : t("แก้ข้อความ (หรือดับเบิลคลิกกล่อง)", "Edit text (or double-click)")}><Icon value="i:pencil" />{t("แก้", "Edit")}</button>}
      {single?.data.fileKind && <button type="button" className={btn} onClick={() => editFileTypes(ids[0])} title={t("เปลี่ยนประเภทไฟล์", "Change file kind")}><Icon value="i:files" />{t("ประเภท", "Kind")}</button>}
      {single?.kind === "action" && single.data.act && <button type="button" className={btn} onClick={() => editAction(ids[0])} title={t("เปลี่ยนงาน (หรือคลิกขวาที่กล่อง)", "Change the action (or right-click the box)")}><Icon value="i:tool" />{t("งาน", "Action")}</button>}
      {single?.kind === "program" && single.data.prog && <button type="button" className={btn} onClick={() => editProgram(ids[0])} title={t("เปลี่ยนโปรแกรม (หรือคลิกขวาที่กล่อง)", "Change the program (or right-click the box)")}><Icon value="i:device-desktop" />{t("โปรแกรม", "Program")}</button>}
      {single?.kind === "note" && !single.data.table && <button type="button" className={btn} onClick={() => setNoteTable(ids[0], newNoteTable(t))} title={t("ใส่ตารางใต้ข้อความ (หรือคัดลอกจาก Excel แล้ววางลงโน้ต)", "Add a table under the text (or paste one from Excel)")}><Icon value="i:table" />{t("ตาราง", "Table")}</button>}
      {single?.kind === "storage" && (
        <>
          <button type="button" className={btn} onClick={() => editPlace(ids[0])} title={t("เลือกไอคอนที่เก็บ เช่น Google Drive · R2 · NAS", "Choose a storage icon, e.g. Google Drive · R2 · NAS")}><Icon value="i:database" />{t("ไอคอน", "Icon")}</button>
          <button type="button" className={btn} onClick={() => editFileTypes(ids[0])} title={t("ใส่ไอคอนประเภทไฟล์ที่เก็บที่นี่", "Show which file types live here")}><Icon value="i:files" />{t("ไฟล์", "Files")}</button>
          <button type="button" className={btn} onClick={() => editRule(ids[0])} title={t("ผูกกับกฎที่เก็บจริงของระบบ — แผนไม่ตรงกฎจะขึ้นป้ายเตือน", "Link to the real storage rule — warns when the plan doesn't match")}><Icon value="i:shield-check" />{t("กฎ", "Rule")}</button>
        </>
      )}
      {single?.kind === "page" && single.data.href && (
        <button type="button" className={`${btn} ${single.data.peek?.on ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => togglePagePeek(ids[0])}
          title={t("สลับเป็นการ์ดมีภาพหน้าจอ / ย่อกลับ", "Show the page picture in the card / collapse")}>
          <Icon value="i:photo" />{single.data.peek?.on ? t("ย่อภาพ", "Hide picture") : t("ภาพ", "Picture")}
        </button>
      )}
      {(single?.kind === "todo" || single?.kind === "bullet") && (
        <button type="button" className={btn} onClick={() => setKind(ids[0], single.kind === "todo" ? "bullet" : "todo")}
          title={single.kind === "todo" ? t("เปลี่ยนเป็นบุลเล็ต (ไม่มีช่องติ๊ก) — ข้อความ/ข้อย่อยอยู่ครบ", "Turn into a bullet list") : t("เปลี่ยนเป็นรายการงาน (มีช่องติ๊ก)", "Turn into a to-do list")}>
          <Icon value={single.kind === "todo" ? "i:list" : "i:list-check"} />{single.kind === "todo" ? t("เป็นบุลเล็ต", "To bullets") : t("เป็นรายการงาน", "To to-do")}
        </button>
      )}
      {single?.kind === "bullet" && (
        <button type="button" className={`${btn} ${single.data.num ? "bg-violet-100 text-violet-700" : ""}`} onClick={() => updateData(ids[0], { num: single.data.num ? undefined : true })}
          title={t("สลับ จุด • / เลขลำดับ 1. 2. 3.", "Switch dots / numbers")}><Icon value="i:list-numbers" />{t("เลข 1 2 3", "1 2 3")}</button>
      )}
      {(single?.kind === "icon" || (single?.kind === "appicon" && !single.data.img && single.data.icon)) && (
        <span className="inline-flex overflow-hidden rounded-md border border-slate-200" title={t("ไอคอนขยับ: นิ่ง · ชี้แล้วขยับ · ขยับตลอด", "Motion: still · on hover · always")}>
          {(["still", "hover", "loop"] as const).map((m) => (
            <button key={m} type="button" onClick={() => updateData(ids[0], setIconMotion(single.data, m))}
              className={`h-7 px-1.5 text-[11px] ${iconMotionOf(single.data) === m ? "bg-violet-100 text-violet-700" : "text-slate-600 hover:bg-slate-100"}`}>
              {m === "still" ? t("นิ่ง", "Still") : m === "hover" ? t("ชี้แล้วขยับ", "On hover") : t("ขยับตลอด", "Always")}
            </button>
          ))}
        </span>
      )}
      {single?.kind === "icon" && (
        <>
          <button type="button" className={btn} onClick={() => editIcon(ids[0])} title={t("เลือกไอคอนอื่น / เปลี่ยนสี", "Pick another icon / colour")}><Icon value="i:star" />{t("เปลี่ยนไอคอน", "Change icon")}</button>
          <span className="inline-flex overflow-hidden rounded-md border border-slate-200">
            {(["plain", "circle", "tile"] as const).map((f) => (
              <button key={f} type="button" onClick={() => updateData(ids[0], { face: f === "plain" ? undefined : f })}
                className={`h-7 px-1.5 text-[11px] ${(single.data.face ?? "plain") === f ? "bg-violet-100 text-violet-700" : "text-slate-600 hover:bg-slate-100"}`}>
                {f === "plain" ? t("เปล่า", "Plain") : f === "circle" ? t("วงกลม", "Circle") : t("กรอบแอป", "Tile")}
              </button>
            ))}
          </span>
        </>
      )}
      {single?.kind === "appicon" && (
        <button type="button" className={btn} onClick={() => editAppIcon(ids[0])} title={t("เปลี่ยนโลโก้ (ในระบบ · จากชื่อเว็บ · ลิงก์รูป · อัปโหลด)", "Change the logo")}><Icon value="i:apps" />{t("เปลี่ยนโลโก้", "Change logo")}</button>
      )}
      {single?.kind === "page" && (
        <button type="button" className={btn} onClick={() => editPage(ids[0])} title={t("เลือกหน้าอื่นจากเมนู", "Pick another page from the menu")}><Icon value="i:arrows-exchange" />{t("เปลี่ยนหน้า", "Change page")}</button>
      )}
      {iconScale !== null && (
        <>
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <button type="button" className={`${btn} disabled:opacity-40`} disabled={iconScale <= ICON_SCALE_MIN} onClick={() => stepIconScale(ids, -1)} title={t("ไอคอนเล็กลง", "Smaller icon")}><Icon value="i:minus" /></button>
          <button type="button" className={`${btn} min-w-[42px] justify-center tabular-nums`} onClick={() => stepIconScale(ids, 0)}
            title={t(`ขนาดไอคอน — กดเพื่อกลับ 100%${single ? "" : " (ทุกกล่องที่เลือกจะเท่ากัน)"} · ลากมุมกล่องก็ได้`, `Icon size — click to reset to 100%${single ? "" : " (all selected boxes match)"} · or drag a corner`)}>
            {Math.round(iconScale * 100)}%
          </button>
          <button type="button" className={`${btn} disabled:opacity-40`} disabled={iconScale >= ICON_SCALE_MAX} onClick={() => stepIconScale(ids, 1)} title={t("ไอคอนใหญ่ขึ้น", "Bigger icon")}><Icon value="i:plus" /></button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
        </>
      )}
      <button type="button" className={btn} onClick={() => copyNodes(ids)} title={t("คัดลอก (Ctrl+C) แล้วไปวางที่อื่นด้วย Ctrl+V — วางในกระดานหน้าอื่นได้", "Copy (Ctrl+C), then paste elsewhere with Ctrl+V")}><Icon value="i:copy" />{t("คัดลอก", "Copy")}</button>
      <button type="button" className={btn} onClick={() => duplicateNodes(ids)} title={t("ทำซ้ำข้าง ๆ ทันที (Ctrl+D)", "Duplicate right here (Ctrl+D)")}><Icon value="i:stack-2" />{t("ทำซ้ำ", "Duplicate")}</button>
      {single?.kind === "folder" && single.data.path && <button type="button" className={btn} onClick={() => openFolder(single.data.path!)}><Icon value="i:folder-open" />{t("เปิด", "Open")}</button>}
      {single?.kind === "page" && single.data.href && <button type="button" className={btn} onClick={() => openPage(single.data.href!)} title={t("เปิดหน้านี้ในแท็บใหม่", "Open this page in a new tab")}><Icon value="i:external-link" />{t("เปิด", "Open")}</button>}
      <button type="button" className={`${btn} hover:bg-rose-50 hover:text-rose-600`} onClick={() => removeNodes(ids)} title={t("ลบ (หรือกด Delete)", "Delete (or press Delete)")}><Icon value="i:trash" /></button>
    </div>
    {fmt && (
      <div className="absolute left-0 top-full z-20 mt-1">
        <BoxFormatBar t={t} onApply={(op) => formatNodes(ids, op)} font={single?.data.font ?? ""}
          fill={single?.data.fill ?? pal.fill} stroke={single?.data.stroke ?? pal.stroke} textColor={pal.text} />
      </div>
    )}
    {pop && (
      <div className="absolute left-0 top-full z-20 mt-1" onMouseDown={(e) => e.stopPropagation()}>
        {pop === "style"
          ? <StylePicker t={t} inherit value={single ? single.data.style ?? null : null} title={t(single ? "สไตล์ของกล่องนี้" : `สไตล์ของ ${ids.length} กล่องที่เลือก`, single ? "This box's style" : `Style of ${ids.length} boxes`)}
              onPick={(k) => { setStyle(ids, k); setPop(null); }} />
          : pop === "fill"
            ? <ColorPanel value={single?.data.fill ?? pal.fill} t={t} onChange={(hex) => formatNodes(ids, { fill: hex })} onReset={() => formatNodes(ids, { fill: null })} resetLabel={t("คืนสีพื้นตามสไตล์", "Back to style fill")} />
            : <ColorPanel value={single?.data.stroke ?? pal.stroke} t={t} onChange={(hex) => formatNodes(ids, { stroke: hex })} onReset={() => formatNodes(ids, { stroke: null })} resetLabel={t("คืนสีเส้นตามสไตล์", "Back to style border")} />}
      </div>
    )}
    {shapeOpen && single && (
      <div className="absolute left-0 top-full z-20 mt-1">
        <ShapePalette t={t} includeBasic recent={recentShapes} current={single.kind === "shape" ? single.data.shape : single.kind}
          onPick={(k) => { setShape(ids, k); setShapeOpen(false); }} />
      </div>
    )}
    </div>
  );
}

/** ป้ายใต้กล่องที่เก็บ: ผูกกฎที่เก็บจริงแล้ว ตรง (เขียว) / ไม่ตรง (ส้ม) · กด = เปลี่ยนกฎ */
function RuleChip({ check, onClick }: { check: PlanRuleCheck | "loading" | null; onClick?: () => void }) {
  const { t } = useBoard();
  if (!check) return null;
  const warn = check !== "loading" && check.tone === "warn";
  const text = check === "loading" ? t("กำลังเทียบกับกฎ...", "Checking the rule...") : t(check.th, check.en);
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick?.(); }} onDoubleClick={(e) => e.stopPropagation()} title={text}
      className={`nodrag nopan absolute left-1/2 top-full z-[2] mt-1 inline-flex max-w-[260px] -translate-x-1/2 items-center gap-1 truncate rounded-full border px-2 text-[10.5px] leading-5 ${onClick ? "" : "cursor-default"} ${check === "loading" ? "border-slate-200 bg-white text-slate-500" : warn ? "border-amber-300 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
      <Icon value={warn ? "i:alert-triangle" : "i:shield-check"} /><span className="truncate">{text}</span>
    </button>
  );
}

const fmtTodoAt = (iso?: string) => { if (!iso) return ""; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short" }); };
const stopAll = { onDoubleClick: (e: React.SyntheticEvent) => e.stopPropagation(), onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation() };

/** กล่อง "รายการงาน" (เจ้าของสั่ง 2026-11-20): หัว (ชื่อ + เสร็จ n/ทั้งหมด) · แถบคืบหน้า · ข้อพร้อมช่องติ๊ก (จำว่าใครติ๊ก เมื่อไหร่)
 *  กดข้อความ = แก้ · ปุ่ม x = ลบข้อ (Ctrl+Z ย้อนได้) · ช่องล่างสุด = เพิ่มข้อ · กล่องยืดสูงตามจำนวนข้อเอง
 *  editingTitle = กำลังแก้ชื่อกล่อง (ดับเบิลคลิกกล่อง / ปุ่ม "แก้" บนแถบ) */
function TodoList({ id, data, color, width, height, editingTitle, onTitleDone, mode = "todo" }: { id: string; data: FlowNodeData; color: FlowColor; width?: number; height?: number; editingTitle: boolean; onTitleDone: () => void; mode?: "todo" | "bullet" }) {
  const PAL = usePal();
  const { readOnly, t, updateData, growNode, meName } = useBoard();
  const pal = PAL[color];
  const items = data.items ?? [];
  const itemsRef = useRef(items); itemsRef.current = items;   // ล่าสุดเสมอ (Tab ย่อหน้าระหว่างพิมพ์ แล้วกด Enter ไม่ทับค่าที่ย่อหน้าไว้)
  // บุลเล็ต = ไม่มีช่องติ๊ก/แถบคืบหน้า/ป้าย · ข้อย่อย (lv) · ข้อคำอธิบาย (desc) · พับ (fold) — เจ้าของสั่ง 2026-12-04
  const bullet = mode === "bullet";
  const marks = bullet ? bulletMarks(items, !!data.num) : [];
  const shown = visibleTodos(items);
  const hasTree = items.some((i) => i.lv);
  const [itemMenu, setItemMenu] = useState<string | null>(null);
  const [addLv, setAddLv] = useState(0);
  const fallbackTitle = bullet ? t("หัวข้อ", "Points") : t("สิ่งที่ต้องทำ", "To do");
  const prog = todoProgress(items);
  const { todoTags, setTodoTags } = useBoard();
  const tags = todoTags.length ? todoTags : DEFAULT_TODO_TAGS;
  const [editId, setEditId] = useState<string | null>(null);
  const [tagMenu, setTagMenu] = useState<string | null>(null);   // ข้อที่เปิดเมนูป้ายอยู่
  const [tagEdit, setTagEdit] = useState(false);
  // ลากสลับลำดับ = ของกลาง sortable-list (มือถือ: แตะที่จับ = เมนู ขึ้น/ลง/บนสุด/ล่างสุด)
  const reorder = useDragReorder((from, to) => updateData(id, { items: moveItem(data.items ?? [], from, to) }), { group: `todo-${id}` });
  const { itemLinks, removeItemEdges, focusNode, linkFrom } = useBoard();
  // จุดต่อเส้นรายข้อย้ายตามแถว → บอก React Flow ให้วัดตำแหน่งจุดใหม่ (สลับ/เพิ่ม/ลบข้อ · ขนาดกล่องเปลี่ยน)
  const updateInternals = useUpdateNodeInternals();
  const order = items.map((i) => i.id).join("|");
  useEffect(() => { updateInternals(id); }, [order, height, width, editId, updateInternals, id]);
  /** ลบข้อ + เส้นของข้อนั้น (Ctrl+Z คืนทั้งคู่) */
  const removeItems = (ids: string[]) => { setItems(items.filter((i) => !ids.includes(i.id))); removeItemEdges(id, ids); };
  const [adding, setAdding] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  // ข้อเยอะขึ้นจนล้นกล่อง → ยืดกล่องลงให้พอดี (ไม่หด)
  useLayoutEffect(() => {
    const el = ref.current; if (!el || !height) return;
    const need = el.scrollHeight + 4;
    if (need > height) growNode(id, width ?? 0, need);
  }, [items.length, editId, data.label, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const setItems = (next: FlowTodo[]) => updateData(id, { items: next });
  const add = () => {
    const text = adding.trim(); if (!text || items.length >= TODO_MAX) return;
    const maxLv = items.length ? Math.min(TODO_MAX_LV, (items[items.length - 1].lv ?? 0) + 1) : 0;
    const lv = Math.min(addLv, maxLv);
    setItems([...items, { id: newFlowId("n"), text, ...(lv ? { lv: lv as 1 | 2 } : {}) }]);
    setAdding("");
  };
  return (
    <div ref={ref} className="flex w-full flex-col text-left">
      <div className="flex items-center gap-1.5 px-2.5 pt-2 text-[13px] font-semibold" style={{ color: pal.text }}>
        <span className="shrink-0" style={{ color: pal.stroke }}><Icon value={bullet ? (data.num ? "i:list-numbers" : "i:list") : prog.allDone ? "i:circle-check" : "i:list-check"} /></span>
        {editingTitle
          ? <RichLineEditor initialHtml={data.rich || escHtml(splitFlowLabel(data.label).title)} placeholder={fallbackTitle}
              onDone={(r) => { if (r) updateData(id, { label: r.text || fallbackTitle, rich: r.html }); onTitleDone(); }} />
          : <RichInline className="min-w-0 flex-1 truncate" html={data.rich} text={splitFlowLabel(data.label).title || fallbackTitle} />}
        {!readOnly && !bullet && !hasTree && items.length > 1 && (
          <button type="button" {...stopAll} onClick={(e) => { e.stopPropagation(); setItems(sortTodosByTag(items, tags)); }}
            title={t("เรียงตามความด่วน (ด่วนขึ้นบน · เสร็จแล้วลงล่าง) — Ctrl+Z ย้อนได้", "Sort by priority (urgent first · done last) — Ctrl+Z to undo")}
            className="nodrag nopan shrink-0 rounded p-0.5 font-normal hover:bg-white/70" style={{ color: pal.sub }}><Icon value="i:arrows-sort" /></button>
        )}
        {!bullet && <span className="shrink-0 text-[11px] font-normal" style={{ color: pal.sub }}>{prog.done}/{prog.total}</span>}
      </div>
      {bullet ? <div className="mb-1 mt-1" /> : (
        <div className="mx-2.5 mb-1 mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200/80">
          <div className="h-full rounded-full transition-[width]" style={{ width: `${prog.total ? (prog.done / prog.total) * 100 : 0}%`, background: pal.stroke }} />
        </div>
      )}
      {shown.map((it) => { const idx = items.indexOf(it); const lv = it.lv ?? 0; const kids = todoHasKids(items, idx); return (
        <div key={it.id} {...reorder.rowProps(idx)} className={`group relative flex items-start gap-1 py-[3px] pr-1.5 text-[12px] ${reorder.rowCls(idx)}`} style={{ paddingLeft: 6 + lv * 16 }}
          title={it.done && (it.by || it.at) ? t(`ติ๊กโดย ${it.by ?? "-"} · ${fmtTodoAt(it.at)}`, `Checked by ${it.by ?? "-"} · ${fmtTodoAt(it.at)}`) : undefined}>
          {!readOnly && items.length > 1 && <span className="nodrag nopan mt-[1px] shrink-0 text-slate-300 group-hover:text-slate-500" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <DragHandle {...reorder.handleProps(idx)} title={t("ลากเพื่อสลับลำดับ · แตะ = เมนูขึ้น/ลง", "Drag to reorder · tap for up/down")} className="nodrag nopan" /></span>}
          {/* พับ/กางข้อย่อย (เฉพาะข้อที่มีข้อย่อย) */}
          {kids ? (
            <button type="button" {...stopAll} onClick={(e) => { e.stopPropagation(); setItems(items.map((i) => (i.id === it.id ? (i.fold ? (({ fold: _f, ...r }) => r)(i) : { ...i, fold: true as const }) : i))); }}
              title={it.fold ? t("กางข้อย่อย", "Expand") : t("พับข้อย่อย", "Collapse")} aria-label={it.fold ? t("กางข้อย่อย", "Expand") : t("พับข้อย่อย", "Collapse")}
              className="nodrag nopan mt-[1px] -ml-1 shrink-0 rounded text-slate-400 hover:text-slate-700"><Icon value={it.fold ? "i:chevron-right" : "i:chevron-down"} /></button>
          ) : null}
          {it.desc ? <span className="w-3.5 shrink-0" />
            : bullet ? <span className="mt-[1px] min-w-[14px] shrink-0 text-center font-medium tabular-nums" style={{ color: pal.stroke }}>{marks[idx]}</span>
            : <input type="checkbox" checked={!!it.done} disabled={readOnly} {...stopAll}
                onChange={(e) => setItems(toggleTodo(items, it.id, e.target.checked, meName))}
                aria-label={it.text} className={`nodrag nopan mt-[2px] shrink-0 cursor-pointer accent-emerald-600 disabled:cursor-default ${lv ? "h-3 w-3" : "h-3.5 w-3.5"}`} />}
          {editId === it.id
            ? <RichLineEditor initialHtml={it.rich || escHtml(it.text)} onTab={(dir) => setItems(indentTodo(itemsRef.current, it.id, dir))}
                onDone={(r) => { setEditId(null); if (!r) return; const cur = itemsRef.current; if (r.text) setItems(cur.map((i) => (i.id === it.id ? { ...i, text: r.text, rich: r.html } : i))); else removeItems([it.id]); }} />
            : <div className={`min-w-0 flex-1 break-words leading-snug ${readOnly ? "" : "nodrag cursor-text"}`}
                onClick={(e) => { if (readOnly) return; e.stopPropagation(); setEditId(it.id); }} onDoubleClick={(e) => e.stopPropagation()}>
                <RichInline className={it.desc ? "italic text-slate-400" : it.done && !bullet ? "text-slate-400 line-through" : "text-slate-800"} html={it.rich} text={it.text || "—"} />
                {it.done && it.by && <div className="text-[10px] text-slate-400">{t(`ติ๊กโดย ${it.by}`, `by ${it.by}`)}{it.at ? ` · ${fmtTodoAt(it.at)}` : ""}</div>}
              </div>}
          {editId !== it.id && itemLinks(id, it.id).length > 0 && (
            <button type="button" {...stopAll} onClick={(e) => { e.stopPropagation(); focusNode(itemLinks(id, it.id)[0]); }}
              title={t("ไปที่ปลายเส้นของข้อนี้", "Go to where this item's line leads")}
              className="nodrag nopan mt-[1px] shrink-0 rounded px-0.5 text-violet-600 hover:bg-violet-50"><Icon value="i:link" /></button>
          )}
          {editId !== it.id && !bullet && !it.desc && (
            <TodoTagChip t={t} tag={tags.find((g) => g.key === it.tag)} empty={!readOnly}
              onClick={readOnly ? undefined : (e) => { e.stopPropagation(); setTagMenu((v) => (v === it.id ? null : it.id)); setTagEdit(false); }} />
          )}
          {tagMenu === it.id && !readOnly && (
            <div className="nodrag nopan absolute right-1 top-full z-30 mt-0.5" onPointerDown={(e) => e.stopPropagation()}>
              {tagEdit
                ? <TodoTagEditor t={t} tags={tags} onChange={(g) => setTodoTags(g)} onClose={() => { setTagEdit(false); setTagMenu(null); }} />
                : (
                  <div className="flex flex-col items-stretch gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                    {tags.map((g) => (
                      <span key={g.key} className={`rounded-full ${it.tag === g.key ? "ring-2 ring-violet-300" : ""}`}>
                        <TodoTagChip t={t} tag={g} onClick={(e) => { e.stopPropagation(); setItems(items.map((i) => (i.id === it.id ? { ...i, tag: g.key } : i))); setTagMenu(null); }} />
                      </span>
                    ))}
                    <button type="button" onClick={(e) => { e.stopPropagation(); setItems(items.map((i) => (i.id === it.id ? { ...i, tag: undefined } : i))); setTagMenu(null); }}
                      className="rounded-full border border-dashed border-slate-300 px-1.5 text-[10px] leading-[17px] text-slate-500 hover:bg-slate-50">{t("ไม่ติดป้าย", "No tag")}</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setTagEdit(true); }}
                      className="inline-flex items-center justify-center gap-1 border-t border-slate-100 pt-1 text-[10.5px] text-slate-500 hover:text-violet-700"><Icon value="i:settings" />{t("จัดการป้าย", "Manage tags")}</button>
                  </div>
                )}
            </div>
          )}
          {(["r", "l"] as const).map((side) => {
            const hid = itemHandleId(it.id, side);
            return (
              <Handle key={side} id={hid} type="source" position={side === "l" ? Position.Left : Position.Right} isConnectable={!readOnly}
                className={`fc-h fc-item-h ${side === "l" ? "fc-item-h-l" : ""} ${itemLinks(id, it.id, side).length ? "fc-item-h-on" : ""} ${linkFrom?.nodeId === id && linkFrom.handle === hid ? "fc-item-h-pick" : ""}`}
                title={t("ลากเส้นจากข้อนี้ · แตะ = เลือกแล้วแตะกล่องปลายทาง", "Drag a line from this item · tap, then tap the target box")} />
            );
          })}
          {!readOnly && editId !== it.id && (
            <button type="button" {...stopAll} onClick={(e) => { e.stopPropagation(); setItemMenu((v) => (v === it.id ? null : it.id)); setTagMenu(null); }}
              title={t("ย่อหน้า · เปลี่ยนเป็นคำอธิบาย · ลบ", "Indent · make description · delete")} aria-label={t("เมนูข้อนี้", "Item menu")}
              className={`nodrag nopan shrink-0 rounded px-0.5 text-slate-400 hover:text-slate-700 ${itemMenu === it.id ? "visible" : "invisible group-hover:visible"}`}><Icon value="i:dots-vertical" /></button>
          )}
          {itemMenu === it.id && !readOnly && (
            <div className="nodrag nopan absolute right-1 top-full z-30 mt-0.5 flex min-w-[190px] flex-col rounded-lg border border-slate-200 bg-white p-1 text-[11.5px] text-slate-700 shadow-lg" onPointerDown={(e) => e.stopPropagation()}>
              {([
                [idx > 0 && lv < TODO_MAX_LV && lv <= (items[idx - 1]?.lv ?? 0), "i:indent-increase", t("ย่อหน้าเข้า (Tab)", "Indent (Tab)"), () => setItems(indentTodo(items, it.id, 1))],
                [lv > 0, "i:indent-decrease", t("ย่อหน้าออก (Shift+Tab)", "Outdent (Shift+Tab)"), () => setItems(indentTodo(items, it.id, -1))],
                [true, it.desc ? (bullet ? "i:list" : "i:square-check") : "i:italic", it.desc ? (bullet ? t("เปลี่ยนเป็นบุลเล็ต", "Make it a point") : t("เปลี่ยนเป็นข้อติ๊ก", "Make it a task")) : t("เปลี่ยนเป็นคำอธิบาย (ไม่มีช่องติ๊ก)", "Make it a description"),
                  () => setItems(items.map((i) => { if (i.id !== it.id) return i; if (i.desc) { const { desc: _d, ...r } = i; void _d; return r; } const { done: _a, by: _b, at: _c, tag: _t, ...r } = i; void _a; void _b; void _c; void _t; return { ...r, desc: true as const }; }))],
              ] as [boolean, string, string, () => void][]).map(([ok, ic, label, fn]) => (
                <button key={label} type="button" disabled={!ok} onClick={(e) => { e.stopPropagation(); fn(); setItemMenu(null); }}
                  className="flex items-center gap-1.5 rounded px-2 py-1 text-left hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-transparent"><Icon value={ic} />{label}</button>
              ))}
              <button type="button" onClick={(e) => { e.stopPropagation(); removeItems([it.id]); setItemMenu(null); }}
                className="flex items-center gap-1.5 rounded border-t border-slate-100 px-2 py-1 text-left text-rose-600 hover:bg-rose-50"><Icon value="i:trash" />{t("ลบข้อนี้ (Ctrl+Z ย้อนได้)", "Delete (Ctrl+Z to undo)")}</button>
            </div>
          )}
        </div>
      ); })}
      {!readOnly && items.length < TODO_MAX && (
        <div className="flex items-center gap-1 pb-2 pr-2.5 pt-1" style={{ paddingLeft: 10 + Math.min(addLv, items.length ? Math.min(TODO_MAX_LV, (items[items.length - 1].lv ?? 0) + 1) : 0) * 16 }}>
          <span className="text-[12px]" style={{ color: pal.stroke }}><Icon value="i:plus" /></span>
          <input ref={addRef} value={adding} onChange={(e) => setAdding(e.target.value)} {...stopAll}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); add(); }
              if (e.key === "Escape") { setAdding(""); addRef.current?.blur(); }
              // Tab = ข้อถัดไปเป็นข้อย่อย · Shift+Tab = ถอยออก (ข้อใหม่ลึกได้ไม่เกินข้อสุดท้าย+1)
              if (e.key === "Tab") { e.preventDefault(); const max = items.length ? Math.min(TODO_MAX_LV, (items[items.length - 1].lv ?? 0) + 1) : 0; setAddLv((v) => Math.max(0, Math.min(max, Math.min(v, max) + (e.shiftKey ? -1 : 1)))); }
            }}
            onBlur={add} placeholder={addLv ? t("ข้อย่อย แล้วกด Enter · Shift+Tab = ถอยออก", "Sub-item, press Enter · Shift+Tab to go back") : t("เพิ่มข้อ แล้วกด Enter · Tab = ข้อย่อย", "Add an item, press Enter · Tab for a sub-item")}
            className="nodrag nopan nowheel min-w-0 flex-1 bg-transparent text-[12px] text-slate-700 outline-none placeholder:text-slate-400" />
        </div>
      )}
      {readOnly && !items.length && <div className="px-2.5 pb-2 text-[11px] text-slate-400">{t("ยังไม่มีข้อ", "No items yet")}</div>}
    </div>
  );
}

/** ตัวเลือก เมื่อ/ให้: รายการจากทะเบียน (จัดกลุ่ม) + "พิมพ์เอง" + ช่องรายละเอียด — Enter/คลิกนอก = เสร็จ · Esc = ยกเลิก */
function AutoPickEditor({ refs, initial, onDone }: { refs: AutoRef[]; initial?: AutoPick; onDone: (p: AutoPick | null | undefined) => void }) {
  const { t } = useBoard();
  const [key, setKey] = useState(initial?.key ?? (initial?.text ? "" : refs[0].key));
  const [text, setText] = useState(initial?.text ?? "");
  const groups = [...new Set(refs.map((r) => r.group))];
  const done = () => { const tx = text.trim(); onDone(key || tx ? { ...(key ? { key } : {}), ...(tx ? { text: tx } : {}) } : null); };
  const cls = "nodrag nopan nowheel w-full rounded border border-violet-300 bg-white px-1 py-0.5 text-[12px] text-slate-800 outline-none focus:ring-2 focus:ring-violet-200";
  return (
    <div className="flex w-full flex-col gap-1" {...stopAll}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) done(); }}
      onKeyDown={(e) => { if (e.key === "Escape") onDone(undefined); if (e.key === "Enter") done(); }}>
      <select autoFocus value={key} onChange={(e) => setKey(e.target.value)} className={cls}>
        {groups.map((g) => <optgroup key={g} label={g}>{refs.filter((r) => r.group === g).map((r) => <option key={r.key} value={r.key}>{t(r.th, r.en)}</option>)}</optgroup>)}
        <option value="">{t("— พิมพ์เอง —", "— Type my own —")}</option>
      </select>
      <input value={text} onChange={(e) => setText(e.target.value)} className={cls}
        placeholder={key ? t("รายละเอียดเพิ่ม (ไม่ใส่ก็ได้) เช่น ฝ่ายขาย", "Extra detail (optional), e.g. sales team") : t("พิมพ์เอง", "Type it")} />
    </div>
  );
}

/** ชิปของ เมื่อ/ให้ 1 อัน: ไอคอน + ชื่อจากทะเบียน + รายละเอียด */
function AutoChip({ p, refOf }: { p: AutoPick; refOf: (k?: string) => AutoRef | undefined }) {
  const { t } = useBoard();
  const r = refOf(p.key);
  return (
    <span className="mb-0.5 mr-1 inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-px text-[11.5px] text-slate-700">
      {r && <Icon value={r.icon} className="shrink-0" />}
      <span className="min-w-0 break-words">{[r ? t(r.th, r.en) : "", p.text].filter(Boolean).join(" · ")}</span>
    </span>
  );
}

/** กล่อง "อัตโนมัติ" (เจ้าของสั่ง 2026-11-20 แบบ A): หัว (ชื่อ + สถานะ) · เมื่อ · ถ้า · ให้ (หลายอย่าง) — กดแถวไหนแก้แถวนั้น
 *  ⚠️ จดกฎอย่างเดียว ระบบยังไม่ทำงานเอง · ทะเบียน เมื่อ/ให้ = lib/flow-automation */
function AutoCard({ id, data, color, width, height, editingTitle, onTitleDone }: { id: string; data: FlowNodeData; color: FlowColor; width?: number; height?: number; editingTitle: boolean; onTitleDone: () => void }) {
  const PAL = usePal();
  const { readOnly, t, updateData, growNode } = useBoard();
  const pal = PAL[color];
  const a: FlowAuto = data.auto ?? { acts: [], status: "plan" };
  const [edit, setEdit] = useState<"when" | "cond" | number | "add" | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [cond, setCond] = useState(a.cond ?? "");
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el || !height) return;
    const need = el.scrollHeight + 4;
    if (need > height) growNode(id, width ?? 0, need);
  }, [edit, a.acts.length, a.when, a.cond, data.label, statusOpen, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<FlowAuto>) => updateData(id, { auto: { ...a, ...patch } });
  const off = a.status === "off";
  const st = AUTO_STATUS_META[a.status];
  const rowBtn = `min-w-0 flex-1 text-left ${readOnly ? "cursor-default" : "nodrag cursor-pointer rounded hover:bg-violet-50/70"}`;
  const open = (v: typeof edit) => (e: React.MouseEvent) => { if (readOnly) return; e.stopPropagation(); if (v === "cond") setCond(a.cond ?? ""); setEdit(v); };
  const empty = (th: string, en: string) => <span className="text-[11.5px] text-slate-400">{readOnly ? "—" : t(th, en)}</span>;
  const tag = (txt: string, cls: string) => <span className={`mt-px w-8 shrink-0 rounded text-center text-[10.5px] font-semibold leading-[18px] ${cls}`}>{txt}</span>;
  const input = "nodrag nopan nowheel w-full rounded border border-violet-300 bg-white px-1.5 py-0.5 text-[12px] text-slate-800 outline-none focus:ring-2 focus:ring-violet-200";
  return (
    <div ref={ref} className={`flex w-full flex-col pb-2 text-left ${off ? "opacity-60" : ""}`}>
      <div className="relative flex items-center gap-1.5 border-b px-2.5 py-1.5 text-[13px] font-semibold" style={{ color: pal.text, borderColor: `${pal.stroke}33` }}>
        <span className="shrink-0" style={{ color: pal.stroke }}><Icon value="i:bolt" /></span>
        {editingTitle
          ? <RichLineEditor initialHtml={data.rich || escHtml(splitFlowLabel(data.label).title)} placeholder={t("กฎอัตโนมัติ", "Automation rule")}
              onDone={(r) => { if (r) updateData(id, { label: r.text || t("กฎอัตโนมัติ", "Automation rule"), rich: r.html }); onTitleDone(); }} />
          : <RichInline className="min-w-0 flex-1 truncate" html={data.rich} text={splitFlowLabel(data.label).title || t("กฎอัตโนมัติ", "Automation rule")} />}
        <button type="button" {...stopAll} disabled={readOnly} onClick={(e) => { e.stopPropagation(); setStatusOpen((v) => !v); }}
          title={t("สถานะของกฎ — กดเพื่อเปลี่ยน", "Rule status — click to change")}
          className={`nodrag nopan shrink-0 rounded-full border px-2 text-[10.5px] font-medium leading-5 ${st.cls} ${readOnly ? "cursor-default" : ""}`}>{t(st.th, st.en)}</button>
        {statusOpen && !readOnly && (
          <div className="nodrag nopan absolute right-1.5 top-full z-20 mt-1 flex flex-col rounded-lg border border-slate-200 bg-white p-1 shadow-lg" {...stopAll}>
            {AUTO_STATUSES.map((s) => (
              <button key={s} type="button" onClick={(e) => { e.stopPropagation(); set({ status: s }); setStatusOpen(false); }}
                className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-[12px] hover:bg-slate-50 ${s === a.status ? "font-semibold" : "font-normal"}`}>
                <span className={`h-2.5 w-2.5 rounded-full border ${AUTO_STATUS_META[s].cls}`} />{t(AUTO_STATUS_META[s].th, AUTO_STATUS_META[s].en)}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* เมื่อ */}
      <div className="flex items-start gap-2 px-2.5 pt-1.5">
        {tag(t("เมื่อ", "When"), "bg-blue-50 text-blue-700")}
        {edit === "when"
          ? <AutoPickEditor refs={AUTO_TRIGGERS} initial={a.when} onDone={(p) => { setEdit(null); if (p !== undefined) set({ when: p ?? undefined }); }} />
          : <div className={rowBtn} onClick={open("when")} onDoubleClick={(e) => e.stopPropagation()}>{a.when ? <AutoChip p={a.when} refOf={autoTrigger} /> : empty("+ เลือกเหตุการณ์", "+ Pick an event")}</div>}
      </div>
      {/* ถ้า */}
      <div className="flex items-start gap-2 px-2.5 pt-1">
        {tag(t("ถ้า", "If"), "bg-amber-50 text-amber-700")}
        {edit === "cond"
          ? <input autoFocus value={cond} onChange={(e) => setCond(e.target.value)} {...stopAll} className={input}
              placeholder={t("เช่น ยอดเกิน 10,000 · ลูกค้า VIP (ไม่ใส่ก็ได้)", "e.g. total over 10,000 · VIP customer (optional)")}
              onBlur={() => { setEdit(null); set({ cond: cond.trim() || undefined }); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(null); }} />
          : <div className={`${rowBtn} break-words text-[12px] text-slate-700`} onClick={open("cond")} onDoubleClick={(e) => e.stopPropagation()}>{a.cond || empty("ทุกครั้ง (กดเพื่อใส่เงื่อนไข)", "Always (click to add a condition)")}</div>}
      </div>
      {/* ให้ */}
      <div className="flex items-start gap-2 px-2.5 pt-1">
        {tag(t("ให้", "Then"), "bg-emerald-50 text-emerald-700")}
        <div className="min-w-0 flex-1">
          {a.acts.map((p, i) => edit === i
            ? <AutoPickEditor key={i} refs={AUTO_ACTIONS} initial={p} onDone={(np) => { setEdit(null); if (np === undefined) return; set({ acts: np ? a.acts.map((x, j) => (j === i ? np : x)) : a.acts.filter((_, j) => j !== i) }); }} />
            : (
              <div key={i} className="group flex items-start">
                <div className={rowBtn} onClick={open(i)} onDoubleClick={(e) => e.stopPropagation()}><AutoChip p={p} refOf={autoAction} /></div>
                {!readOnly && <button type="button" {...stopAll} onClick={(e) => { e.stopPropagation(); set({ acts: a.acts.filter((_, j) => j !== i) }); }}
                  title={t("เอาออก (ย้อนกลับได้ Ctrl+Z)", "Remove (Ctrl+Z to undo)")}
                  className="nodrag nopan invisible shrink-0 px-0.5 text-slate-400 hover:text-rose-600 group-hover:visible"><Icon value="i:x" /></button>}
              </div>
            ))}
          {edit === "add"
            ? <AutoPickEditor refs={AUTO_ACTIONS} onDone={(np) => { setEdit(null); if (np) set({ acts: [...a.acts, np] }); }} />
            : !readOnly && a.acts.length < AUTO_ACTS_MAX
              ? <button type="button" {...stopAll} onClick={open("add")} className="nodrag nopan text-[11.5px] text-violet-600 hover:underline">{a.acts.length ? t("+ เพิ่มอีก", "+ Add another") : t("+ เลือกสิ่งที่จะให้ทำ", "+ Pick an action")}</button>
              : !a.acts.length && empty("—", "—")}
        </div>
      </div>
    </div>
  );
}

/** กล่อง "ไอคอน" (ไอคอนเส้นชุดกลาง · หน้าตา เปล่า/วงกลม/กรอบแอป) และ "ไอคอนแอป" (โลโก้รูป หรือไอคอนบนพื้นสี) + ชื่อใต้ไอคอน
 *  ไอคอนโตตามขนาดกล่อง (ลากมุม) · สีไอคอน = สีที่ตั้งในค่าไอคอน (i:key#hex) หรือสีของกล่อง */
function IconBox({ kind, data, width, height, color, textColor }: { kind: "icon" | "appicon"; data: FlowNodeData; width: number; height: number; color: string; textColor: string }) {
  const { t } = useBoard();
  const label = splitFlowLabel(data.label).title;
  const room = iconRoomOf(width, height, !!label);
  const { value: iconVal, color: iconHex } = splitIconColor(data.icon ?? "");
  const tint = iconHex ?? color;
  const face = kind === "appicon" ? "tile" : data.face ?? "plain";
  const tileBg = kind === "appicon" ? (data.fill ?? (data.img ? "#ffffff" : tint)) : tint;
  let glyph: ReactNode;
  if (kind === "appicon" && data.img) {
    glyph = <img src={data.img} alt={label || t("ไอคอนแอป", "App icon")} draggable={false} className="h-full w-full object-contain" />;
  } else if (iconVal) {
    const sz = Math.round(face === "plain" ? room : room * 0.58);
    glyph = <span className="leading-[0]" style={{ color: face === "tile" ? "#ffffff" : tint }}><Icon value={iconVal} size={sz} animate={data.play === "loop" ? "loop" : "hover"} /></span>;
  } else {
    glyph = <span className="text-[11px]" style={{ color: face === "tile" ? "#ffffff" : tint }}>{t("เลือกไอคอน", "Pick an icon")}</span>;
  }
  return (
    <div className="pointer-events-none flex w-full flex-col items-center gap-1">
      {face === "plain" ? <div className="flex items-center justify-center" style={{ width: room, height: room }}>{glyph}</div>
        : face === "circle" ? <div className="flex items-center justify-center rounded-full" style={{ width: room, height: room, background: `${tint}22` }}>{glyph}</div>
        : <div className={`flex items-center justify-center overflow-hidden ${kind === "appicon" && data.img ? "border border-slate-200 p-[8%]" : ""}`} style={{ width: room, height: room, borderRadius: room * 0.24, background: tileBg }}>{glyph}</div>}
      {label && <div className="max-w-full truncate text-[12px] font-medium leading-tight" style={{ color: textColor }}>{label}</div>}
    </div>
  );
}

/** รูปทรงพื้นหลังแบบ SVG (คำถาม = ข้าวหลามตัด · ที่เก็บ = ทรงกระบอก) */
function ShapeBg({ kind, color, fill, stroke, shape, look }: { kind: FlowKind; color: FlowColor; fill?: string; stroke?: string; shape?: string; look?: FlowStyleLook }) {
  const PAL = usePal();
  const p0 = PAL[color];
  const p = look ? { ...p0, fill: look.fill, stroke: look.stroke } : { ...p0, fill: fill ?? p0.fill, stroke: stroke ?? p0.stroke };
  const common = { fill: p.fill, stroke: p.stroke, strokeWidth: look ? Math.min(look.sw, 4) : 2, vectorEffect: "non-scaling-stroke" as const, ...(look?.dash ? { strokeDasharray: look.dash } : {}) };
  const svgStyle = look?.filter ? { filter: look.filter } : undefined;
  if (kind === "shape") {
    const s = flowShapeOf(shape);
    return (
      <svg style={svgStyle} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
        {s.fill.map((d) => <path key={d} d={d} {...common} />)}
        {(s.line ?? []).map((d) => <path key={d} d={d} fill="none" stroke={p.stroke} strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
      </svg>
    );
  }
  if (kind === "question") return (
    <svg style={svgStyle} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="50,1 99,50 50,99 1,50" {...common} />
    </svg>
  );
  if (kind === "storage") return (
    <svg style={svgStyle} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M1,12 A49,11 0 0,1 99,12 L99,88 A49,11 0 0,1 1,88 Z" {...common} />
      <path d="M1,12 A49,11 0 0,0 99,12" fill="none" stroke={p.stroke} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
  return null;
}

/** กล่องทุกชนิด (ชนิดดูจาก type ของโหนด) */
export function FlowNodeView({ id, type, data, selected, width, height }: NodeProps<FlowRFNode>) {
  const PAL = usePal();
  const { readOnly, t, updateData, growNode, autoEditId, clearAutoEdit, openFolder, selectedIds, editFileTypes, editPage, openPage, pageInfo, ruleCheck, editRule, boardStyle, peekPage, openPagePreview, capturePage, capturingId, nodeBadge, fileKinds, actionKinds, editAction, editFolderPath, programs, programNames, editProgram, openProgram, showHowto, setNoteTable, noteTableCut } = useBoard();
  const kind = type as FlowKind;
  const extraBadge = kind === "zone" ? null : nodeBadge?.(id) ?? null;
  const onlyMe = selected && selectedIds.length === 1;   // เลือกหลายกล่อง → ใช้แถบกลุ่มแทน
  const color = nodeColor(kind, data);
  // สไตล์กล่อง (ของกล่อง → ของกระดาน → ปกติ) · กรอบโซนไม่ใช้สไตล์
  const styleKey = kind === "zone" ? "normal" : effectiveStyle(data.style, boardStyle);
  const look = styleKey === "normal" ? null : flowStyleLook(styleKey, PAL[color], { fill: data.fill, stroke: data.stroke }, kind === "todo" || kind === "bullet" || kind === "auto");
  const pal = look ? { ...PAL[color], fill: look.fill, stroke: look.stroke, text: look.text, sub: look.sub } : PAL[color];
  const [editing, setEditing] = useState(false);
  const [typing, setTyping] = useState(false);   // กำลังพิมพ์ในช่องจัดรูปแบบของกล่อง → แถบเครื่องมือกล่องหลบ
  const meta = FLOW_KIND_META[kind];
  // กล่องไฟล์แบบประเภทงาน = พิมพ์ชื่อใต้ประเภทในกล่องเลย · แบบนามสกุล = ป๊อปเลือกประเภท · กล่องหน้าใน ERP ที่ยังไม่ได้เลือกหน้า = ป๊อปเลือกหน้า (เลือกแล้ว = แก้ข้อความ)
  const startEdit = () => (kind === "file" && !data.fileKind ? editFileTypes(id) : kind === "action" && !data.act ? editAction(id) : kind === "program" && !data.prog ? editProgram(id) : kind === "page" && !data.href ? editPage(id) : setEditing(true));
  useEffect(() => { if (autoEditId === id && !readOnly) { clearAutoEdit(); startEdit(); } }, [autoEditId]); // eslint-disable-line react-hooks/exhaustive-deps

  // โน้ตที่มีตาราง: เนื้อหายาวกว่ากล่อง = ยืดกล่องตาม (เฉพาะตอนเลือกอยู่ = คนนี้กำลังแก้ · เปิดดูเฉย ๆ ไม่แก้กระดาน)
  const noteBody = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = noteBody.current;
    if (el && data.table && selected && !readOnly && height && el.offsetHeight + 24 > height + 1) growNode(id, width ?? 0, el.offsetHeight + 24);
  }, [data.table, data.label, data.rich, width, selected]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = kind === "storage" ? storagePlaceOf(data.place) : null;

  // กรอบโซน: กรอบใหญ่โปร่ง อยู่หลังกล่องอื่น · จับ/ลาก/ดับเบิลคลิกได้เฉพาะหัวกรอบ (ตัวกรอบกดทะลุไปที่กระดาน)
  if (kind === "zone") {
    return (
      <>
        {!readOnly && <NodeResizer isVisible={selected && !editing} minWidth={160} minHeight={100} lineClassName="fc-resize-line" handleClassName="fc-resize-handle" />}
        {/* กรอบโซนอยู่ชั้นล่าง (z -1) → แถบเครื่องมือได้ชั้นเดียวกันจมใต้พื้นกระดาน กดสีไม่ได้ → ยกแถบขึ้นบน (แก้ 2026-11-22) */}
        {!readOnly && (
          <NodeToolbar isVisible={onlyMe && !editing} position={Position.Top} align="start" offset={8} style={{ zIndex: 1100 }}>
            <FlowTools ids={[id]} single={{ kind, data, onEdit: startEdit }} />
          </NodeToolbar>
        )}
        <div className="fc-zone relative h-full w-full">
          <div className="absolute inset-0 rounded-2xl" style={{ background: data.fill ?? pal.fill, opacity: (data.opacity ?? 55) / 100 }} />
          <div className="absolute inset-0 rounded-2xl" style={{ border: data.line === "none" ? (selected ? `2px dashed ${data.stroke ?? pal.stroke}` : "none") : `2px ${data.line === "solid" ? "solid" : "dashed"} ${data.stroke ?? pal.stroke}`, opacity: selected ? 1 : data.line === "solid" ? 0.9 : 0.7 }} />
          <div className={`fc-zone-handle absolute left-2 top-1.5 inline-flex max-w-[90%] items-center gap-1.5 rounded-lg px-2 py-1 ${readOnly ? "" : "cursor-grab"}`}
            style={{ color: pal.text, background: "rgba(255,255,255,.75)" }}
            title={readOnly ? undefined : t("ลากตรงนี้ = ย้ายทั้งกรอบพร้อมกล่องข้างใน · ดับเบิลคลิก = แก้ชื่อ", "Drag here to move the zone with its boxes · double-click to rename")}
            onDoubleClick={(e) => { if (readOnly) return; e.stopPropagation(); setEditing(true); }}>
            <span style={{ color: pal.stroke }}><Icon value="i:circle-dashed" /></span>
            <span className="truncate text-[14px] font-bold">{splitFlowLabel(shownFlowLabel(data, t)).title || t("โซน", "Zone")}</span>
          </div>
          {editing && <InlineEditor initial={data} zone onDone={(patch) => { setEditing(false); if (patch) updateData(id, patch); }} />}
        </div>
      </>
    );
  }

  // กล่องไฟล์ + ที่เก็บแบบมีไอคอน = ไม่มีกรอบ (ไอคอน + ชื่อ) · ที่เก็บไม่มีไอคอน = ทรงกระบอกเดิม
  const frameless = kind === "file" || kind === "text" || kind === "icon" || kind === "appicon" || !!place;
  // กล่องงาน = แคปซูล: ขอบ/วงไอคอนตามสีไอคอนของงาน จนกว่าคนจะเลือกสีกล่องเอง
  const action = kind === "action" ? actionView(data, actionKinds, t) : null;
  const prog = kind === "program" ? programView(data, programs, programNames, t) : null;
  const accent = action ? data.stroke ?? (look || data.color ? pal.stroke : splitIconColor(action.icon).color ?? "#f97316") : "";
  const boxStyle: React.CSSProperties =
    kind === "question" || kind === "storage" || kind === "shape" || frameless ? {}
    : action && !look ? { background: data.fill ?? (data.color ? pal.fill : "#ffffff"), border: `2px solid ${accent}`, borderRadius: 999 }
    : look ? cssToStyle(flowStyleBoxCss(look, kind === "start" || kind === "action" ? "999px" : kind === "note" ? "4px" : "10px"))
    : { background: data.fill ?? pal.fill, border: `2px solid ${data.stroke ?? pal.stroke}`, borderRadius: kind === "start" ? 999 : kind === "note" ? 4 : 10 };
  const fontFamily = data.font ?? look?.font;
  // ระยะขอบข้อความ (ข้าวหลามตัด/ทรงกระบอก ต้องเว้นมากกว่า)
  const pad = kind === "shape" ? flowShapeOf(data.shape).pad : kind === "todo" || kind === "bullet" || kind === "auto" ? "0" : kind === "file" && hasFileSubs(data) ? "0" : frameless ? "4px 6px" : kind === "question" ? "18% 22%" : kind === "storage" ? "22% 10% 10%" : kind === "note" ? "10px 12px" : kind === "action" ? "4px 16px 4px 8px" : "6px 12px";

  // ไอคอนโตตามกล่อง (lib/flowchart flowIconSizes — สูตรเดียวกับตอนบันทึกเป็นรูป)
  const iconBase = iconBoxBaseSize({ type: kind, data });
  const icons = flowIconSizes({ type: kind, data, width: width ?? 0, height: height ?? 0 });

  let content: ReactNode;
  if (place) {
    content = (
      <div className="pointer-events-none flex w-full flex-col items-center gap-1">
        <PlaceIcon place={place.key} size={icons.place} />
        <LabelText label={shownFlowLabel(data, t)} color={data.color ? color : "slate"} />
        <ExtRow exts={data.exts} size={icons.ext} />
      </div>
    );
  } else if (kind === "storage" && data.exts?.length) {
    content = (
      <div className="pointer-events-none flex w-full flex-col items-center gap-1">
        <LabelText label={data.label} color={color} />
        <ExtRow exts={data.exts} size={icons.ext} />
      </div>
    );
  } else if (kind === "folder") {
    content = (
      <div className="pointer-events-none flex w-full items-center gap-2 text-left">
        <span className="text-lg" style={{ color: pal.stroke }}><Icon value="i:folder" /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold" style={{ color: pal.text }}>{data.label || "—"}</div>
          {data.path ? <div className="truncate text-[10px]" style={{ color: pal.sub }}>{data.path}</div>
            : !readOnly && <div className="truncate text-[10px]" style={{ color: pal.sub }}>{t("ดับเบิลคลิก = วางที่อยู่", "Double-click to paste the path")}</div>}
        </div>
        {data.path && (
          <span className="nodrag nopan pointer-events-auto shrink-0" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <CopyPathButton icon="i:copy" paths={[{ path: data.path }]} className="bg-white" />
          </span>
        )}
      </div>
    );
  } else if (kind === "page") {
    // หน้าใน ERP: แถวบน = แอป + ปุ่ม "เปิด ↗" · ล่าง = ไอคอนเมนู + ชื่อหน้า (ชื่อแอปล่าสุดจากเมนูจริง · ยังโหลดไม่เสร็จ = ชื่อที่จำไว้)
    const info = data.href ? pageInfo(data.href, data.app) : null;
    const appName = (info && !info.missing ? info.appName : data.appName) || "";
    content = (
      <div className="pointer-events-none flex w-full min-w-0 flex-col gap-1 text-left">
        <div className="flex min-w-0 items-center gap-1 text-[10.5px] font-medium" style={{ color: pal.sub }}>
          <span className="shrink-0">{info?.appIcon ? <Icon value={info.appIcon} /> : <Icon value="i:apps" />}</span>
          <span className="min-w-0 flex-1 truncate">{appName ? t(`แอป ${appName}`, `App: ${appName}`) : t("หน้าใน ERP", "ERP page")}</span>
          {data.href && (
            <button type="button" data-page-peek-btn="" title={t("ดูตัวอย่างหน้า (กดซ้ำ = ปิด)", "Preview the page (click again to close)")}
              className="nodrag nopan pointer-events-auto inline-flex h-5 shrink-0 items-center rounded-full border bg-white px-1.5 text-[10.5px] hover:shadow-sm"
              style={{ borderColor: pal.stroke, color: pal.text }}
              onClick={(e) => { e.stopPropagation(); const card = (e.currentTarget as HTMLElement).closest(".react-flow__node"); peekPage(data.href!, data.label, card ? card.getBoundingClientRect() : null); }}
              onDoubleClick={(e) => e.stopPropagation()}><Icon value="i:eye" /></button>
          )}
          {data.href && (
            <a href={data.href} target="_blank" rel="noopener noreferrer"
              className="nodrag nopan pointer-events-auto inline-flex h-5 shrink-0 items-center gap-0.5 rounded-full border bg-white px-1.5 text-[10.5px] font-medium hover:shadow-sm"
              style={{ borderColor: pal.stroke, color: pal.text }}
              title={t(`เปิด ${data.href} ในแท็บใหม่`, `Open ${data.href} in a new tab`)}
              onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
              {t("เปิด", "Open")}<Icon value="i:external-link" />
            </a>
          )}
        </div>
        <div className="flex min-w-0 items-start gap-1.5">
          {data.icon && <span className="shrink-0 text-[15px] leading-[1.25]"><Icon value={data.icon} /></span>}
          <div className="min-w-0 flex-1"><LabelText label={shownFlowLabel(data, t)} color={color} align="left" /></div>
        </div>
        {!data.href
          ? <div className="text-[10.5px] text-amber-700"><Icon value="i:alert-triangle" /> {t("ยังไม่ได้เลือกหน้า — กด \"เปลี่ยนหน้า\"", "No page chosen — click \"Change page\"")}</div>
          : info?.missing && <div className="text-[10.5px] text-amber-700" title={data.href}><Icon value="i:alert-triangle" /> {t("หน้านี้ไม่อยู่ในเมนูแล้ว", "This page is no longer in the menu")}</div>}
        {data.href && data.peek?.on && (
          <div className="pointer-events-auto mt-0.5 flex min-h-0 flex-1 flex-col gap-0.5">
            <button type="button" onClick={(e) => { e.stopPropagation(); openPagePreview(data.href!, data.label); }} onDoubleClick={(e) => e.stopPropagation()}
              title={t("กดเพื่อดูหน้าจริงตัวใหญ่", "Click for the large live view")}
              className="nodrag nopan relative min-h-[90px] flex-1 overflow-hidden rounded-md border bg-white" style={{ borderColor: `${pal.stroke}55` }}>
              {data.peek.img
                ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={r2ImageUrl(data.peek.img, 640) ?? ""} alt={data.label} className="absolute inset-0 h-full w-full object-cover object-top" draggable={false} />
                : <span className="absolute inset-0 flex items-center justify-center text-[10.5px] text-slate-400">{capturingId === id ? t("กำลังถ่ายภาพหน้า...", "Taking a picture...") : t("ยังไม่มีภาพ", "No picture yet")}</span>}
            </button>
            <div className="flex items-center text-[10px]" style={{ color: pal.sub }}>
              <span className="min-w-0 flex-1 truncate">{data.peek.at ? t(`ภาพเมื่อ ${new Date(data.peek.at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`, `Taken ${new Date(data.peek.at).toLocaleString()}`) : ""}</span>
              {!readOnly && <button type="button" disabled={capturingId === id} onClick={(e) => { e.stopPropagation(); capturePage(id); }} onDoubleClick={(e) => e.stopPropagation()}
                className="nodrag nopan underline disabled:opacity-50">{capturingId === id ? t("กำลังถ่าย...", "Taking...") : t("ถ่ายใหม่", "Retake")}</button>}
            </div>
          </div>
        )}
      </div>
    );
  } else if (kind === "bullet") {
    content = <TodoList mode="bullet" id={id} data={data} color={color} width={width} height={height} editingTitle={editing} onTitleDone={() => setEditing(false)} />;
  } else if (kind === "icon" || kind === "appicon") {
    content = <IconBox kind={kind} data={data} width={width ?? meta.w} height={height ?? meta.h} color={pal.stroke} textColor={pal.text} />;
  } else if (kind === "auto") {
    content = <AutoCard id={id} data={data} color={color} width={width} height={height} editingTitle={editing} onTitleDone={() => setEditing(false)} />;
  } else if (kind === "todo") {
    content = <TodoList id={id} data={data} color={color} width={width} height={height} editingTitle={editing} onTitleDone={() => setEditing(false)} />;
  } else if (kind === "file" && data.fileKind) {
    // ประเภทงาน: ไอคอนขยับตอนชี้ · เลือกกล่องอยู่ = ขยับวน (มือถือ = แตะ) · ชื่อ/ไอคอน/นามสกุลจากชุดกลางล่าสุด
    const v = fileKindView(data, fileKinds, t)!;
    const nameInput = editing && <KindNameInput left={!!v.subs} initial={fileKindOwnName(data)} onDone={(name) => {
      setEditing(false);
      const kindName = data.kindLabel ?? splitFlowLabel(v.label).title;
      if (name !== null && name !== fileKindOwnName(data)) updateData(id, { label: name || kindName, kindLabel: kindName, rich: undefined, tr: undefined });
    }} />;
    const { title: kindName, sub: ownName } = splitFlowLabel(v.label);
    content = v.subs ? (
      <FileSubCard id={id} rows={v.subs} fold={!!data.subsFold} icon={v.icon} selected={!!selected} kindName={kindName}
        name={nameInput || (ownName && <div className="truncate text-[12px] leading-tight opacity-80" title={ownName}>{ownName}</div>)}
        color={data.stroke ?? (data.color ? pal.stroke : splitIconColor(v.icon).color ?? "#94a3b8")} fill={data.fill ?? (data.color ? pal.fill : "#ffffff")} text={data.color ? pal.text : "#1e293b"} />
    ) : (
      <div className="pointer-events-none flex w-full flex-col items-center gap-1">
        <Icon value={v.icon} size={icons.place} animate={selected ? "loop" : "hover"} />
        <LabelText label={editing ? splitFlowLabel(v.label).title : v.label} color={data.color ? color : "slate"} />
        {nameInput}
        <ExtRow exts={v.exts} size={icons.ext} />
      </div>
    );
  } else if (action) {
    content = (
      <div className="pointer-events-none flex w-full min-w-0 items-center gap-2.5 text-left">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: `${accent}22` }}><Icon value={action.icon} size={24} animate={selected ? "loop" : "hover"} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold leading-tight" style={{ color: look || data.color ? pal.text : "#1e293b" }} title={action.title}>{action.title || t(meta.th, meta.en)}</div>
          {editing ? <KindNameInput left initial={action.own} onDone={(name) => {
            setEditing(false);
            if (name === null || name === action.own) return;
            const kindLabel = data.kindLabel ?? action.title;
            updateData(id, { label: name || kindLabel, kindLabel, rich: undefined, tr: undefined });
            const s = actionNodeSize(name, action.title);
            growNode(id, s.w, s.h);
          }} /> : action.own && <div className="truncate text-[12px] leading-tight" style={{ color: look || data.color ? pal.sub : "#64748b" }} title={action.own}>{action.own}</div>}
        </div>
      </div>
    );
  } else if (prog) {
    const p = prog.program, ink = pal.text;
    const small = "nodrag nopan pointer-events-auto inline-flex h-[26px] items-center gap-1 whitespace-nowrap rounded-md border bg-white px-2 text-[11.5px] font-medium hover:shadow-sm";
    const stop = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); f(); };
    content = (
      <div className="pointer-events-none flex w-full min-w-0 flex-col gap-1.5 text-left">
        <div className="flex w-full min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px]" style={{ background: `${pal.stroke}1f`, color: pal.stroke }}><Icon value={prog.icon} size={22} animate={selected ? "loop" : "hover"} /></span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold leading-tight" style={{ color: ink }} title={prog.title}>{prog.title || t(meta.th, meta.en)}</div>
            {prog.sub && <div className={`truncate text-[11px] leading-tight ${prog.gone ? "text-amber-700" : ""}`} style={prog.gone ? undefined : { color: pal.sub }}>{prog.sub}</div>}
            {editing ? <KindNameInput left initial={prog.own} onDone={(name) => {
              setEditing(false);
              if (name === null || name === prog.own) return;
              const kindLabel = data.kindLabel ?? prog.title, next = { label: name || kindLabel, kindLabel };
              updateData(id, { ...next, rich: undefined, tr: undefined });
              const s = programNodeSize({ ...next, prog: data.prog });
              growNode(id, s.w, s.h);
            }} /> : prog.own && <div className="truncate text-[12px] leading-tight" style={{ color: ink }} title={prog.own}>{prog.own}</div>}
          </div>
        </div>
        {p && (
          <div className="flex gap-1.5" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            {(p.nas_path || p.url) && <button type="button" className={small} style={{ borderColor: pal.stroke, color: ink }} onClick={stop(() => openProgram(p))}><Icon value={p.kind === "nas" ? "i:folder-open" : "i:download"} />{p.kind === "nas" ? t("เปิดโฟลเดอร์", "Open folder") : t("ดาวน์โหลด", "Download")}</button>}
            {(p.howto || p.howto_url) && <button type="button" className={small} style={{ borderColor: pal.stroke, color: ink }} onClick={stop(() => showHowto(id, p))}><Icon value="i:info-circle" />{t("วิธีใช้", "How to")}</button>}
          </div>
        )}
      </div>
    );
  } else if (kind === "file") {
    const exts = data.exts?.length ? data.exts : [""];
    const size = icons.file;
    content = (
      <div className="pointer-events-none flex w-full flex-col items-center gap-1.5">
        <div className="flex flex-wrap justify-center gap-1">{exts.map((e, i) => <FileTypeIcon key={e || i} ext={e} size={size} title="" />)}</div>
        <LabelText label={data.label} color={color} />
      </div>
    );
  } else {
    const align = data.align ?? (kind === "note" ? "left" : "center");
    content = data.rich ? <RichText html={data.rich} align={align} color={pal.text} /> : <LabelText label={shownFlowLabel(data, t)} color={color} align={align} />;
    if (kind === "note" && data.table) content = (
      <div ref={noteBody} className="w-full min-w-0">
        {data.label.trim() ? <div className="mb-1.5">{content}</div> : !readOnly && <div className={`mb-1 text-[11px] ${onlyMe ? "" : "opacity-0"}`} style={{ color: pal.sub }}>{t("ดับเบิลคลิกตรงนี้ = เขียนข้อความ", "Double-click here to write text")}</div>}
        <NoteTableView table={data.table} readOnly={readOnly} selected={!!onlyMe && !editing} line={data.stroke ?? pal.stroke} text={pal.text} t={t}
          onChange={(next) => setNoteTable(id, next)} onRemove={() => setNoteTable(id, null)} onCut={noteTableCut} />
      </div>
    );
  }

  return (
    <>
      {!readOnly && <NodeResizer isVisible={selected && !editing}
        keepAspectRatio={kind === "icon" || kind === "appicon"}   // กล่องไอคอน: ลากมุม = ไอคอนโตตามสัดส่วน กรอบพอดีไอคอนเสมอ
        minWidth={hasFileSubs(data) ? 210 : iconBase ? Math.round(iconBase.w * ICON_SCALE_MIN) : kind === "question" ? 120 : kind === "action" || kind === "program" ? 140 : 80}
        minHeight={hasFileSubs(data) ? fileSubsSize(data).h : iconBase ? Math.round(iconBase.h * ICON_SCALE_MIN) : kind === "question" ? 70 : kind === "action" ? 52 : kind === "program" ? programNodeSize(data).h - 8 : 40}
        lineClassName="fc-resize-line" handleClassName="fc-resize-handle" />}
      {!readOnly && (
        <NodeToolbar isVisible={onlyMe && !editing && !typing} position={Position.Top} offset={10}>
          <FlowTools ids={[id]} single={{ kind, data, onEdit: startEdit }} />
        </NodeToolbar>
      )}
      <div
        onFocusCapture={(e) => { if ((e.target as HTMLElement).isContentEditable) setTyping(true); }}
        onBlurCapture={(e) => { if (!isInTextBar(e.relatedTarget) && !(e.relatedTarget instanceof HTMLElement && e.relatedTarget.isContentEditable)) setTyping(false); }}
        data-anim-hover={kind === "file" || kind === "action" || kind === "program" || kind === "icon" || kind === "appicon" ? "" : undefined}   // ชี้ตรงไหนของกล่องก็ขยับ (ไอคอน Lottie ฟังจากตัวครอบนี้)
        className={`fc-node relative flex h-full w-full justify-center ${kind === "note" || kind === "todo" || kind === "bullet" || kind === "auto" || hasFileSubs(data) ? "items-start" : "items-center"} ${frameless ? "fc-frameless" : ""}`}
        style={{ ...boxStyle, padding: pad, ...(fontFamily ? { fontFamily: `"${fontFamily}", sans-serif` } : {}), ...(look?.upper ? { textTransform: "uppercase" } : {}), ...(look?.letter ? { letterSpacing: look.letter } : {}) }}
        title={kind === "folder" ? t(meta.hintTh, meta.hintEn) : kind === "page" && data.href ? t(`ดับเบิลคลิก = เปิดหน้า ${data.href}`, `Double-click to open ${data.href}`) : prog?.program ? t("ดับเบิลคลิก = เปิดโปรแกรมนี้", "Double-click to open this program") : (data.fileKind || data.act || data.prog) && !readOnly ? t("ดับเบิลคลิก = ใส่/แก้ชื่อ", "Double-click to add or edit the name") : undefined}
        onDoubleClick={(e) => {
          if (kind === "folder") {   // โฟลเดอร์: ดับเบิลคลิก = คัดลอกที่อยู่ + เปิด · ยังไม่มีที่อยู่ = ช่องวางที่อยู่ (แก้ผ่านปุ่ม "แก้")
            e.stopPropagation();
            if (data.path) openFolder(data.path); else if (!readOnly) editFolderPath(id);
            return;
          }
          if (prog?.program && (prog.program.nas_path || prog.program.url)) { e.stopPropagation(); openProgram(prog.program); return; }   // แก้โน้ตผ่านปุ่ม "แก้"
          if (kind === "page" && data.href) { e.stopPropagation(); openPage(data.href); return; }   // หน้าใน ERP: ดับเบิลคลิก = เปิดหน้า (แก้ผ่านปุ่มบนแถบ)
          if (readOnly) return;
          e.stopPropagation(); startEdit();
        }}
      >
        {!frameless && <ShapeBg kind={kind} color={color} fill={data.fill} stroke={data.stroke} shape={data.shape} look={look ?? undefined} />}
        <ToneCtx.Provider value={look ? { text: look.text, sub: look.sub } : null}><div className={`relative z-[1] flex w-full justify-center ${hasFileSubs(data) ? "h-full" : ""}`}>{content}</div></ToneCtx.Provider>
        {kind === "storage" && data.rule && <RuleChip check={ruleCheck(data)} onClick={readOnly ? undefined : () => editRule(id)} />}
        {editing && !(kind === "file" && data.fileKind) && kind !== "todo" && kind !== "bullet" && kind !== "auto" && kind !== "action" && kind !== "program" && (
          kind === "folder" || kind === "file"
            ? <InlineEditor initial={data} folder={kind === "folder"} boxW={width} boxH={height}
                onDone={(patch, size) => { setEditing(false); if (patch) updateData(id, patch); if (patch && size) growNode(id, size.w, size.h); }} />
            // ข้อความจัดรูปแบบ (เจ้าของเลือก 2026-11-19 แบบ B) — ไม่ได้จัดอะไร = เก็บเป็นข้อความล้วนเหมือนเดิม
            : <RichEditor t={t} boxW={width} boxH={data.table ? undefined : height}
                onPasteTable={kind === "note" && !data.table ? (raw) => { const p = tableFromText(raw); if (!p) return false; setTimeout(() => { setNoteTable(id, p.table); if (p.cut) noteTableCut(); }, 0); return true; } : undefined}
                textColor={pal.text} initialHtml={data.rich || plainToRich(data.label, pal.sub)}
                onDone={(html, size) => {
                  setEditing(false);
                  if (html === null) return;
                  const rich = sanitizeRich(html), label = richToPlain(rich);
                  const plainOnly = rich === plainToRich(label, pal.sub);
                  updateData(id, { label, rich: plainOnly ? undefined : rich });
                  if (size) growNode(id, size.w, size.h);
                }} />
        )}
      </div>
      {data.status && width && height ? <WorkFrame status={data.status} w={width} h={height} round={kind === "start" || kind === "action" ? height / 2 : kind === "note" ? 4 : 10} t={t} /> : null}
      {!data.status && <OwnerBadge id={id} kind={kind} />}
      {extraBadge && <div className="nodrag nopan absolute -bottom-[15px] left-1/2 z-[3] -translate-x-1/2">{extraBadge}</div>}
      {HANDLE_POS.map(([hid, pos]) => (
        <Handle key={hid} id={hid} type="source" position={pos} className="fc-h" isConnectable={!readOnly} />
      ))}
    </>
  );
}

/** กรอบสถานะงานรอบกล่อง: กำลังทำ = เส้นประส้มวิ่งรอบ (.fc-run) · เสร็จ = เส้นเขียวนิ่ง + ป้ายมุมซ้ายบน */
function WorkFrame({ status, w, h, round, t }: { status: FlowWorkStatus; w: number; h: number; round: number; t: (th: string, en: string) => string }) {
  const doing = status === "doing";
  const c = doing ? "#d97706" : "#059669";
  return (
    <>
      <svg className="pointer-events-none absolute overflow-visible" style={{ left: -6, top: -6 }} width={w + 12} height={h + 12} aria-hidden="true">
        <rect x={1} y={1} width={w + 10} height={h + 10} rx={round + 5} fill="none" stroke={c} strokeWidth={2}
          strokeDasharray={doing ? "8 5" : undefined} className={doing ? "fc-run" : undefined} opacity={doing ? 1 : 0.75} />
      </svg>
      <span className="pointer-events-none absolute -top-[18px] left-1 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold leading-4 text-white shadow-sm" style={{ background: c }}>
        <Icon value={doing ? "i:circle-dashed" : "i:circle-check"} />{doing ? t("กำลังทำ", "Doing") : t("เสร็จ", "Done")}
      </span>
    </>
  );
}

/** ไอคอนแบบลูกศร (เส้นเล็ก 16×16 — รูปเส้นจาก FLOW_EDGE_SHAPE_META) */
export function EdgeShapeIcon({ shape, size = 16 }: { shape: FlowEdgeShape; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={FLOW_EDGE_SHAPE_META[shape].svg} />
      <path d={FLOW_EDGE_SHAPE_META[shape].head} />
    </svg>
  );
}

/** เส้นต่อ (หักมุม / ตรง / โค้ง ตาม data.shape) + ป้าย · เลือกเส้นแล้วมีปุ่มลัด แบบเส้น / ใช่ / ไม่ใช่ / แก้ / ลบ */
export function FlowEdgeView({ id, source, target, sourceHandleId, targetHandleId, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, label, selected, data }: EdgeProps) {
  // ปลายเส้นเป็นข้อในรายการงานที่ติ๊กเสร็จแล้ว → เส้นประจางสีเขียว (เจ้าของสั่ง 2026-11-22)
  // + สถานะงานของกล่อง 2 ปลาย → เส้นวิ่ง (2026-11-24) · คืนเป็นข้อความเพื่อไม่ให้วาดใหม่ทุกครั้งที่กระดานขยับ
  const ends = useStore((s) => {
    const nd = (nid: string) => s.nodeLookup.get(nid)?.data as FlowNodeData | undefined;
    const chk = (nid: string, h?: string | null) => { const it = itemOfHandle(h); if (!it) return false; return !!nd(nid)?.items?.find((i) => i.id === it)?.done; };
    return `${chk(source, sourceHandleId) || chk(target, targetHandleId) ? 1 : 0}|${nd(source)?.status ?? ""}|${nd(target)?.status ?? ""}`;
  });
  const [doneFlag, fromSt, toSt] = ends.split("|");
  const itemDone = doneFlag === "1";
  const { readOnly, t, openLine, edgeBadge, setEdgeLabel, editEdgeLabel, removeEdge, setEdgeShape, setEdgeColor, setEdgeAnim, setEdgeBend, boardStyle } = useBoard();
  const rf = useReactFlow();
  const ed = data as { anim?: FlowEdgeAnim; bend?: FlowEdgeBend } | undefined;
  const runs = !itemDone && edgeRuns(ed?.anim, isWorkStatus(fromSt) ? fromSt : undefined, isWorkStatus(toSt) ? toSt : undefined);
  // ลากจุดกลางเส้น = ดัดทาง (ดับเบิลคลิก = คืนทางเดิม) · ย้อนกลับได้ด้วยประวัติกระดาน
  const startBend = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const mx = (sourceX + targetX) / 2, my = (sourceY + targetY) / 2;
    const move = (m: PointerEvent) => { const p = rf.screenToFlowPosition({ x: m.clientX, y: m.clientY }); setEdgeBend(id, cleanBend({ x: p.x - mx, y: p.y - my })); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const PAL = usePal();
  const [colorOpen, setColorOpen] = useState(false);
  const own = (data as { color?: string } | undefined)?.color;
  const es = FLOW_STYLE_EDGE[boardStyle];
  const shape = edgeShapeOf(data as { shape?: unknown } | undefined);
  const [path, lx, ly] = ed?.bend ? bentEdgePath(sourceX, sourceY, targetX, targetY, ed.bend, shape === "straight") : flowEdgePath(shape, { sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  // เส้นจากคน = "รับผิดชอบ" (หลัก = ส้มทึบ · สำรอง = ส้มประ) · ป้ายบอกบทบาท · ไม่ใช้สี/ป้ายของเส้นทั่วไป
  const rawRole = (data as { role?: unknown } | undefined)?.role;
  const role = isPersonRole(rawRole) ? rawRole : null;
  const text = role ? t(PERSON_ROLE_META[role].short, PERSON_ROLE_META[role].en) : typeof label === "string" ? label : "";
  const tools = selected && !readOnly;
  const badge = edgeBadge?.(id) ?? null;
  const chip = "h-6 rounded-md px-1.5 text-[11px] hover:bg-slate-100";
  return (
    <>
      {role ? (
        <BaseEdge id={id} path={path} interactionWidth={18}
          style={{ stroke: PERSON_ROLE_META[role].color, strokeWidth: selected ? 3 : 2, ...(role === "backup" ? { strokeDasharray: "6 4" } : {}), opacity: selected ? 1 : 0.85 }} />
      ) : (
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={18} className={runs ? "fc-flow-run" : undefined}
        style={{ stroke: selected && !own ? "#7c3aed" : itemDone ? "#86efac" : own ?? (runs ? "#d97706" : es.color), strokeWidth: selected ? Math.max(2.5, es.width + 0.5) : runs ? Math.max(2, es.width) : es.width,
          ...(itemDone && !selected ? { strokeDasharray: "5 4" } : runs ? { strokeDasharray: "7 5" } : (data as { state?: string } | undefined)?.state === "planned" ? { strokeDasharray: "7 5" } : es.dash && !selected ? { strokeDasharray: es.dash } : {}) }} />
      )}
      {tools && (
        <EdgeLabelRenderer>
          <div className="nodrag nopan absolute h-3.5 w-3.5 cursor-grab rounded-full border-2 border-violet-600 bg-white shadow active:cursor-grabbing"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, pointerEvents: "all", zIndex: 1101, touchAction: "none" }}
            onPointerDown={startBend} onDoubleClick={(e) => { e.stopPropagation(); setEdgeBend(id, null); }}
            title={t("ลากเพื่อดัดเส้น · ดับเบิลคลิก = คืนทางเดิม", "Drag to bend the line · double-click to reset")} />
        </EdgeLabelRenderer>
      )}
      {(text || tools) && (
        <EdgeLabelRenderer>
          {/* เลือกเส้นอยู่ = ป้าย+ปุ่มลัดห้อยใต้จุดดัด (จุดดัดอยู่กลางเส้นพอดี) · ไม่เลือก = ป้ายกลางเส้น */}
          <div className="nodrag nopan absolute flex flex-col items-center gap-1" style={{ transform: tools ? `translate(-50%, 12px) translate(${lx}px, ${ly}px)` : `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, pointerEvents: "all", ...(selected ? { zIndex: 1100 } : {}) /* เลือกเส้นอยู่ = ปุ่มลัดลอยเหนือกล่อง (เส้นสั้นกล่องเคยบังปุ่ม) */ }}>
            {text && <span onClick={openLine ? (ev) => { ev.stopPropagation(); openLine(id); } : undefined} className={`${openLine ? "cursor-pointer " : ""}rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${role ? "border-orange-200 bg-orange-50 text-orange-800" : selected ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>{text}</span>}
            {selected && !readOnly && role && (
              <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 text-slate-600 shadow-md">
                <RoleSwitch edgeId={id} role={role} />
                <button type="button" className={`${chip} hover:bg-rose-50 hover:text-rose-600`} onClick={() => removeEdge(id)} title={t("เลิกผูกคนกับกล่องนี้", "Unassign")}><Icon value="i:trash" /></button>
              </div>
            )}
            {selected && !readOnly && !role && (
              <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 text-slate-600 shadow-md">
                {FLOW_EDGE_SHAPES.map((s) => (
                  <button key={s} type="button" onClick={() => setEdgeShape([id], s)} aria-pressed={shape === s}
                    title={t(`ลูกศรแบบ${FLOW_EDGE_SHAPE_META[s].th}`, `${FLOW_EDGE_SHAPE_META[s].en} arrow`)}
                    className={`inline-flex h-6 w-7 items-center justify-center rounded-md ${shape === s ? "bg-violet-100 text-violet-700" : "hover:bg-slate-100"}`}>
                    <EdgeShapeIcon shape={s} />
                  </button>
                ))}
                <span className="mx-0.5 h-4 w-px bg-slate-200" />
                {/* สีเส้น (เจ้าของสั่ง 2026-11-22) — สีชุดของกระดาน · สีเอง · กลับตามสไตล์ */}
                {FLOW_COLORS.slice(0, 7).map((c) => (
                  <button key={c} type="button" onClick={() => setEdgeColor([id], PAL[c].stroke)} title={t(`เส้นสี${PAL[c].th}`, `${PAL[c].en} line`)}
                    className={`mx-px h-4 w-4 rounded-full border-2 ${own === PAL[c].stroke ? "ring-2 ring-violet-300 ring-offset-1" : ""}`} style={{ background: PAL[c].stroke, borderColor: "#fff", boxShadow: "0 0 0 1px #cbd5e1" }} />
                ))}
                <span className="relative">
                  <button type="button" onClick={() => setColorOpen((v) => !v)} title={t("สีเส้นเอง", "Custom line colour")}
                    className={`${chip} ${colorOpen ? "bg-violet-100 text-violet-700" : ""}`}><Icon value="i:palette" /></button>
                  {colorOpen && (
                    <span className="absolute left-0 top-full z-20 mt-1 block">
                      <ColorPanel value={own ?? es.color} t={t} onChange={(hex) => setEdgeColor([id], hex)}
                        onReset={() => { setEdgeColor([id], null); setColorOpen(false); }} resetLabel={t("กลับตามสไตล์กระดาน", "Back to the board style")} />
                    </span>
                  )}
                </span>
                <span className="mx-0.5 h-4 w-px bg-slate-200" />
                {/* เส้นวิ่ง: อัตโนมัติ → วิ่ง → ไม่วิ่ง → อัตโนมัติ */}
                <button type="button" className={`${chip} inline-flex items-center gap-0.5 ${ed?.anim ? "bg-violet-100 text-violet-700" : ""}`}
                  onClick={() => setEdgeAnim([id], !ed?.anim ? "on" : ed.anim === "on" ? "off" : null)}
                  title={t("เส้นวิ่ง — อัตโนมัติ = วิ่งเมื่อกล่องปลายทางกำลังทำ · กดเพื่อสลับ วิ่งตลอด / ไม่วิ่ง / อัตโนมัติ", "Moving line — auto = moves when the target box is Doing · click to switch always / never / auto")}>
                  <Icon value={ed?.anim === "off" ? "i:player-pause" : "i:player-play"} />{ed?.anim === "on" ? t("วิ่ง", "Moving") : ed?.anim === "off" ? t("ไม่วิ่ง", "Still") : t("อัตโนมัติ", "Auto")}
                </button>
                {ed?.bend && <button type="button" className={chip} onClick={() => setEdgeBend(id, null)} title={t("คืนทางเดิม (เลิกดัดเส้น)", "Reset the bend")}><Icon value="i:route" /></button>}
                <span className="mx-0.5 h-4 w-px bg-slate-200" />
                <button type="button" className={chip} onClick={() => setEdgeLabel(id, t("ใช่", "Yes"))}>{t("ใช่", "Yes")}</button>
                <button type="button" className={chip} onClick={() => setEdgeLabel(id, t("ไม่ใช่", "No"))}>{t("ไม่ใช่", "No")}</button>
                <button type="button" className={chip} onClick={() => editEdgeLabel(id)} title={t("พิมพ์ป้ายเอง", "Type a label")}><Icon value="i:pencil" /></button>
                {text && <button type="button" className={chip} onClick={() => setEdgeLabel(id, "")} title={t("เอาป้ายออก", "Remove label")}><Icon value="i:x" /></button>}
                <button type="button" className={`${chip} hover:bg-rose-50 hover:text-rose-600`} onClick={() => removeEdge(id)} title={t("ลบเส้น", "Delete line")}><Icon value="i:trash" /></button>
              </div>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
      {badge && !tools && (
        <EdgeLabelRenderer>
          {/* ป้ายเสริมของหน้าแม่ — มีป้ายข้อความ = ห้อยใต้ป้าย · ไม่มี = กลางเส้น */}
          <div className="nodrag nopan absolute" style={{ transform: text ? `translate(-50%, 14px) translate(${lx}px, ${ly}px)` : `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, pointerEvents: "all" }}>{badge}</div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// ชั้นล็อก (กล่อง/เส้นที่ระบบสร้าง — หน้าแม่ส่งมาทาง prop `locked`) · ตรรกะล้วน: lib/flowchart-locked
// ─────────────────────────────────────────────────────────────

/** ของที่กล่อง/เส้นของระบบต้องใช้ (หน้าแม่วาดเนื้อหากล่องเอง ผ่าน renderBox) */
export type FlowLockedActions = {
  renderBox: (id: string) => ReactNode;
  /** แก้กระดานได้ (มีสิทธิ์ + ไม่ได้ซ่อนชั้นวาด) — ดับเบิลคลิกปลดล็อก/ต่อเส้นได้ */
  canChange: boolean;
};
export const FlowLockedCtx = createContext<FlowLockedActions | null>(null);

export type SysNodeData = { lid: string; unlocked: boolean };
export type SysRFNode = Node<SysNodeData, "sys">;
export type SysBgRFNode = Node<{ content: ReactNode }, "sysBg">;

/** กล่องของระบบ: เนื้อหาจากหน้าแม่ · ล็อกอยู่ = ลากไม่ได้ (กดดูรายละเอียดได้) · ดับเบิลคลิก = ปลด/ล็อกกล่องนี้ · ต่อเส้นที่วาดเองเข้ามาได้ */
export function SysNodeView({ data }: NodeProps<SysRFNode>) {
  const ctx = useContext(FlowLockedCtx);
  const { t } = useBoard();
  if (!ctx) return null;
  return (
    <>
      <div className={`fc-sys relative h-full w-full ${data.unlocked ? "fc-sys-open" : ""}`}
        title={ctx.canChange ? (data.unlocked ? t("ปลดล็อกอยู่ — ลากย้ายได้ · ดับเบิลคลิก = ล็อกกลับ", "Unlocked — drag to move · double-click to lock") : t("กล่องของระบบ (ล็อก) — ดับเบิลคลิก = ปลดล็อกกล่องนี้", "System box (locked) — double-click to unlock")) : undefined}>
        {ctx.renderBox(data.lid)}
        {data.unlocked && (
          <span className="pointer-events-none absolute -top-2.5 right-1 inline-flex items-center gap-0.5 rounded-full bg-violet-600 px-1.5 text-[10px] font-medium leading-4 text-white shadow">
            <Icon value="i:lock-open" />{t("ปลดล็อก", "Unlocked")}
          </span>
        )}
      </div>
      {HANDLE_POS.map(([hid, pos]) => (
        <Handle key={hid} id={hid} type="source" position={pos} className="fc-h" isConnectable={ctx.canChange} />
      ))}
    </>
  );
}

/** พื้นหลังของชั้นล็อก (เช่น แถบคอลัมน์ ซื้อ/ผลิต/จ่ายงาน/ขาย) — กดทะลุ */
export function SysBgView({ data }: NodeProps<SysBgRFNode>) {
  return <div className="pointer-events-none h-full w-full">{data.content}</div>;
}

export type SysEdgeData = { path: { d: string; feeds: string[]; badge: { x: number; y: number } | null }; color: string; dash?: string; width?: number; text?: string; dot?: string; title?: string; opacity?: number };

/** เส้นของระบบ: วาดตามเส้นทางที่คำนวณแล้ว (ไม่ใช้พิกัดจุดต่อของ React Flow) + วงกลมเลขกำกับ · กด = หน้าแม่เปิดรายละเอียด */
export function SysEdgeView({ id, data, markerEnd }: EdgeProps) {
  const e = data as unknown as SysEdgeData | undefined;
  if (!e) return null;
  const w = e.width ?? 1.5;
  const style = { stroke: e.color, strokeWidth: w, strokeDasharray: e.dash, strokeLinecap: "round" as const };
  return (
    <g opacity={e.opacity ?? 1} className="cursor-pointer">
      {e.title && <title>{e.title}</title>}
      {e.path.feeds.map((d) => <path key={d} d={d} fill="none" style={style} />)}
      <BaseEdge id={id} path={e.path.d} markerEnd={markerEnd} interactionWidth={12} style={style} />
      {e.path.feeds.map((d) => <path key={`h${d}`} d={d} fill="none" stroke="transparent" strokeWidth={12} />)}
      {e.path.badge && e.text && (
        <g>
          <circle cx={e.path.badge.x} cy={e.path.badge.y} r={9} fill="#fff" stroke={e.color} strokeWidth={1.5} />
          <text x={e.path.badge.x} y={e.path.badge.y} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700} fill={e.color}>{e.text}</text>
          {e.dot && <circle cx={e.path.badge.x + 7} cy={e.path.badge.y - 7} r={3.5} fill={e.dot} stroke="#fff" strokeWidth={1} />}
        </g>
      )}
    </g>
  );
}
