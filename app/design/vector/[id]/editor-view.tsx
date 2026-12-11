"use client";
/**
 * ตัวแก้ไข Vector — หน้าแก้ไขไฟล์ (หน้าตาใหม่ตามแบบที่เจ้าของเลือก 2026-12-09 · PC + มือถือ)
 *   เซสชัน 1: เปิดไฟล์จริงในเบราว์เซอร์ (SVG · PDF หลายหน้า · AI · EPS · DXF · PNG/JPG) → แปลงใน Web Worker (แถบความคืบหน้า)
 *   เซสชัน 2: ผ้าใบวาดเอง (ไฟล์หลายหมื่นจุดซูม/เลื่อน/เลือก/ลากลื่น) · ซ่อน/ล็อก/โชว์เดี่ยว/เปลี่ยนชื่อ/จัดลำดับในแผงเลเยอร์
 *             · เลือกในต้นไม้ ↔ ผ้าใบ · ปุ่มลัดกลาง (lib/vector-editor/shortcuts) · Undo/Redo ทุกการแก้ (lib/vector-editor/command-history)
 *   PC: หัว (กลับ · ชื่อ · ป้ายล็อก · เวอร์ชัน ▾ · หน้าต่าง ▾ · สถานะ · ส่งออก · อัปเวอร์ชันใหม่) · ซ้าย = แถบเครื่องมือ 52px
 *       กลาง = ผ้าใบ (ป้ายเตือนบนกลาง · ปุ่มซูม + พื้นหลังล่างกลาง) · ขวา = แผงแบบ Illustrator (components/vector-editor/editor-dock) · ล่าง = แถบข้อมูล
 *   มือถือ: หัว + ⋯ · ป้ายเตือน · ผ้าใบเต็ม + ปุ่มซูมลอยขวา · แผ่นล่าง (เลเยอร์ / ข้อมูล / เวอร์ชัน) · ปุ่มล่าง ส่งออก / อัปเวอร์ชันใหม่
 *   การแก้ตอนนี้อยู่ในเครื่อง (ยังไม่บันทึกกลับ Drive — เซสชัน 5) → ขึ้น "ยังไม่บันทึก" + เตือนก่อนปิดหน้า
 *   ตั้งค่าที่จำต่อผู้ใช้: ลำดับ/เปิด/โชว์แผง · พื้นหลังผ้าใบ · ลูกกลิ้งเมาส์ (useUserPref)
 *   ฟอนต์หาย → เลือกฟอนต์แทน (font_map) · DXF → หน่วย + วงจุดเส้นไม่เชื่อม · แปลงไม่ได้ → ภาพตัวอย่างจาก Drive · เปิดหน้า = audit "vector.open"
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { ERPModal } from "@/components/modal";
import { BgJobsDock } from "@/components/bg-jobs-dock";
import { UploadProgress } from "@/components/upload-progress";
import { ErrorState, LoadingState } from "@/components/state-views";
import { BoardShortcuts } from "@/components/board-kit";
import { isTypingTarget } from "@/lib/board-kit";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUserPref } from "@/lib/use-user-pref";
import { tr } from "@/lib/lang";
import { DEFAULT_UNIT_PREF, UNIT_ATTR, isDocUnit, lenShort, unitLabel, unitOf, type DocUnit } from "@/lib/vector-editor/units";
import { usePageWantsFullFrame } from "@/lib/app-shell-bar";
import { formatDateTime } from "@/lib/date";
import { fmtBytes, VECTOR_KIND_LABEL, vectorKindOf, type VectorFileDetail, type VectorFontMap, type VectorVersionRow } from "@/lib/vector-editor/shared";
import { VECTOR_JOB_STATUSES, VECTOR_JOB_STATUS_INFO, readVectorJobStatus, type VectorJobStatus } from "@/lib/vector-editor/job-status";
import { ToneChip } from "@/components/tone-chip";
import { deleteVectorFile, getVectorFile, restoreVectorFile, saveVectorImportMeta, setVectorJobStatus, updateVectorFile, uploadVectorBlob, vectorThumbUrl } from "@/lib/vector-editor/client";
import { HistoryPanel } from "@/components/vector-editor/history-panel";
import { useCanvasTools } from "@/components/vector-editor/use-canvas-tools";
import { useImageTrace } from "@/components/vector-editor/use-image-trace";
import { DEFAULT_DRAW_LOOK, type DrawLook } from "@/lib/vector-editor/draw-look";
import { ImageTracePanel } from "@/components/vector-editor/image-trace-panel";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useSplitWidth } from "@/components/split-handle";
import { CHECKER_BG, ColorInput } from "@/components/color-picker";
import { usePathActions } from "@/components/vector-editor/use-path-actions";
import { clearAllDrafts } from "@/lib/vector-editor/draft-store";
import { useReportUnsaved } from "@/components/save-bar";
import { useLeaveConfirm } from "@/components/vector-editor/use-leave-confirm";
import { useFileDrop } from "@/components/file-drop";
import { sceneToSvgText, versionFileName } from "@/lib/vector-editor/save";
import { publishHandoffResult, readVectorHandoff } from "@/lib/vector-editor/handoff";
import { pagesToPdf } from "@/lib/vector-editor/save-pdf";
import { embedEditablePdf } from "@/lib/vector-editor/editable-pdf";
import { artboardLabel, combinePages, cropToArtboard, splitArtboards } from "@/lib/vector-editor/artboards";
import { useArtboardActions } from "@/components/vector-editor/use-artboard-actions";
import { downloadVectorVersion } from "@/lib/vector-editor/open";
import { SaveButton } from "@/components/save-button";
import { missingFonts } from "@/lib/vector-editor/import";
import { importMetaChanged, importMetaOf } from "@/lib/vector-editor/import-meta";
import { goVectorBack, vectorBackHref } from "@/lib/vector-editor/back-target";
import type { VTreeNode } from "@/lib/vector-editor/import-svg";
import { VectorScene, type SceneNode } from "@/lib/vector-editor/scene";
import { CommandHistory } from "@/lib/vector-editor/command-history";
import { EDITOR_SHORTCUTS, matchShortcut, shortcutLabel, type EditorShortcutId } from "@/lib/vector-editor/shortcuts";
import { emptyMenuItems, objectMenuItems, type CanvasMenuCtx } from "@/components/vector-editor/canvas-menu";
import { boxEmpty, matScale, type Box } from "@/lib/vector-editor/geometry";
import { VectorUploadBox } from "@/components/vector-editor/upload-box";
import { VectorEditModal } from "@/components/vector-editor/edit-modal";
import { VectorImage } from "@/components/vector-editor/vector-image";
import { useVectorOpen } from "@/components/vector-editor/use-vector-open";
import { StructureTree } from "@/components/vector-editor/structure-tree";
import { VectorCanvas, type CanvasApi, type CanvasTool, type WheelMode, type Guides } from "@/components/vector-editor/vector-canvas";
import { ToolRail } from "@/components/vector-editor/tool-rail";
import { PropSections, focusPropField } from "@/components/vector-editor/prop-sections";
import { useEditActions } from "@/components/vector-editor/use-edit-actions";
import { isAttached } from "@/lib/vector-editor/scene-edit";
import { DEFAULT_TEXT, useStyleActions, type TextSpec } from "@/components/vector-editor/use-style-actions";
import { FindReplaceModal } from "@/components/vector-editor/text-modal";
import { CanvasTextEditor, type TextEditState } from "@/components/vector-editor/canvas-text-editor";
import { CharacterControls, useFontOptions } from "@/components/vector-editor/character-controls";
import { googleFontsPreviewHref, useFontLink } from "@/components/font-select";
import { GOOGLE_THAI_FONTS } from "@/lib/brand-fonts-catalog";
import { EditorDock, openPanel, parseDockLayout, DEFAULT_DOCK, WindowMenuItems, type DockLayout, type PanelId, DOCK_W } from "@/components/vector-editor/editor-dock";
import { EmbeddedImages, FileSummary, ImportIssues } from "@/components/vector-editor/import-panels";
import { MissingFontModal } from "@/components/vector-editor/missing-font-modal";
import { DxfUnitModal } from "@/components/vector-editor/dxf-unit-modal";
import { useLoadBrandFonts } from "@/lib/brand-font-loader";
import { VectorExportDialog } from "@/components/vector-editor/export-dialog";
import { apiFetch } from "@/lib/api";
import { makeExport, quickCopyPng } from "@/lib/vector-editor/export-run";
import { ApprovalModal } from "@/components/vector-editor/approval-modal";
import { FileActivityModal } from "@/components/vector-editor/file-activity-modal";
import { useBrandFonts } from "@/app/tasks/studio/use-type";
import { ScrollTabs } from "@/components/scroll-tabs";

const KIND_TH: Record<VectorVersionRow["kind"], string> = { original: "ต้นฉบับ", version: "เวอร์ชัน", export: "ส่งออก" };
type Bg = "light" | "white" | "mid" | "dark" | "checker" | "custom";
const BG_LIST: { key: Exclude<Bg, "custom">; label: string; swatch: string }[] = [
  { key: "light", label: "เทาอ่อน (จุด)", swatch: "#E9E8E4" },
  { key: "white", label: "ขาว", swatch: "#FFFFFF" },
  { key: "mid", label: "เทากลาง", swatch: "#A9A8A3" },
  { key: "dark", label: "เข้ม", swatch: "#2F2F2E" },
  { key: "checker", label: "ตาราง (ดูส่วนโปร่งใส)", swatch: CHECKER_BG },
];
/** สีพื้นหลังแบบสีเดียว (ใช้ตอน "อาร์ตบอร์ดใช้สีเดียวกัน") · ตาราง = อาร์ตบอร์ดขาวเหมือนเดิม */
const BG_SOLID: Record<Exclude<Bg, "custom">, string | null> = { light: "#E9E8E4", white: "#FFFFFF", mid: "#A9A8A3", dark: "#2F2F2E", checker: null };
const isDarkHex = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return false; const n = parseInt(m[1], 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140; };
const parseHex = (v: unknown): string | null => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
const parseBool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const BG_STYLE: Record<Exclude<Bg, "custom">, React.CSSProperties> = {
  light: { background: "radial-gradient(#D3D2CC 1px, transparent 1px) 0 0 / 18px 18px, #E9E8E4" },
  white: { background: "#FFFFFF" },
  mid: { background: "#A9A8A3" },
  dark: { background: "radial-gradient(#3E3E3C 1px, transparent 1px) 0 0 / 18px 18px, #2F2F2E" },
  checker: { background: "repeating-conic-gradient(#E4E4E1 0 25%, #FFFFFF 0 50%) 0 0 / 16px 16px" },
};
const parseBg = (v: unknown): Bg | null => (v === "custom" || BG_LIST.some((b) => b.key === v) ? (v as Bg) : null);
const parseWheel = (v: unknown): WheelMode | null => (v === "zoom" || v === "pan" ? v : null);
const CANVAS_TOOLS: CanvasTool[] = ["artboard", "select", "direct", "hand", "zoom", "measure", "rect", "ellipse", "line", "polygon", "eyedropper", "text", "pen", "anchor", "scissors", "knife", "shapeBuilder"];
const isCanvasTool = (t: string): t is CanvasTool => (CANVAS_TOOLS as string[]).includes(t);
const ZOOM_PRESETS = [25, 50, 100, 200, 400, 800];
const H3 = "text-[11px] font-semibold uppercase tracking-wide text-[#8A8984]";

function findByImage(n: VTreeNode, imageId: string): string | null {
  if (n.imageId === imageId) return n.vid;
  for (const c of n.children ?? []) { const v = findByImage(c, imageId); if (v) return v; }
  return null;
}
function dayLabel(iso: string): string {
  const d = new Date(iso), now = new Date();
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (days <= 0) return "วันนี้";
  if (days === 1) return "เมื่อวาน";
  if (days < 7) return `${days} วันก่อน`;
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
}
function versionTag(v: VectorVersionRow): string { return v.kind === "original" ? "ต้นฉบับ" : v.kind === "export" ? `ส่งออก ${v.version_no}` : `v${v.version_no}`; }

export function VectorEditorView({ id }: { id: string }) {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  usePageWantsFullFrame(true);
  const canEdit = can("vector.edit");
  const canExport = can("vector.export");
  const [file, setFile] = useState<VectorFileDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [fontModal, setFontModal] = useState<{ focus: string | null } | null>(null);
  const [dxfModal, setDxfModal] = useState(false);
  const [showGaps, setShowGaps] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const fontsApi = useBrandFonts();
  // ผ้าใบ
  const [selection, setSelection] = useState<string[]>([]);
  const [exportOpen, setExportOpen] = useState(false);   // ป๊อปส่งออก (เซสชัน 4)
  const [hover, setHover] = useState<string | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [isolate, setIsolate] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [rev, bump] = useReducer((x: number) => x + 1, 0);
  const canvasApi = useRef<CanvasApi>(null);
  // ตั้งค่าที่จำต่อผู้ใช้
  const [layout, setLayout] = useUserPref<DockLayout>("vector_editor_layout", DEFAULT_DOCK, (r) => parseDockLayout(r));
  const [bg, setBg] = useUserPref<Bg>("vector_editor_bg", "light", parseBg);
  // สีพื้นหลังผ้าใบที่เลือกเอง + ให้อาร์ตบอร์ดใช้สีเดียวกัน — ดูอย่างเดียว ไม่บันทึกลงไฟล์ ไม่ติดไปตอนส่งออก (จำต่อผู้ใช้)
  const [bgCustom, setBgCustom] = useUserPref<string>("vector_editor_bg_custom", "#3A4A5C", parseHex);
  const [pageFollow, setPageFollow] = useUserPref<boolean>("vector_editor_page_follow", false, parseBool);
  const bgStyle: React.CSSProperties = bg === "custom" ? { background: bgCustom } : BG_STYLE[bg];
  const bgSolid = bg === "custom" ? bgCustom : BG_SOLID[bg];
  const bgDark = bg === "dark" || bg === "mid" || (bg === "custom" && isDarkHex(bgCustom));
  /** รายการ "สีพื้นหลังผ้าใบ" (คลิกขวาที่ว่างบนผ้าใบ) */
  const canvasBgItems = (): ContextMenuItem[] => [
    { type: "section", key: "bg-h", label: "สีพื้นหลังผ้าใบ (ดูอย่างเดียว)" },
    ...BG_LIST.map((b): ContextMenuItem => ({ type: "radio", key: `bg-${b.key}`, label: b.label, checked: bg === b.key, onSelect: () => setBg(b.key) })),
    { type: "radio", key: "bg-custom", label: "สีที่เลือกเอง", checked: bg === "custom", onSelect: () => setBg("custom") },
    { type: "submenu", key: "bg-pick", label: "เลือกสีเอง…", icon: "palette", width: 260, render: () => (
      <div className="p-2"><ColorInput value={bgCustom} onChange={(v) => { if (v && parseHex(v)) { setBgCustom(v); setBg("custom"); } }} /></div>
    ) },
    { type: "toggle", key: "bg-page", label: "อาร์ตบอร์ดใช้สีเดียวกัน (ดูบนพื้นเข้ม)", on: pageFollow, onSelect: () => setPageFollow(!pageFollow) },
  ];
  const [wheelMode, setWheelMode] = useUserPref<WheelMode>("vector_editor_wheel", "zoom", parseWheel);
  // วาดเสร็จแล้วกลับไปเครื่องมือเลือก (V) แบบ Illustrator · ตั้ง "คงเครื่องมือไว้หลังวาด" ได้ · Shift+คลิก/ดับเบิลคลิกปุ่มเครื่องมือ = ล็อกเฉพาะครั้งนี้
  const [keepTool, setKeepTool] = useUserPref<boolean>("vector_editor_keep_tool", false, (r) => r === true);
  const [toolLock, setToolLock] = useState<string | null>(null);
  const [snapOn, setSnapOn] = useUserPref<boolean>("vector_editor_snap", true, (r) => r !== false);
  const [rulersOn, setRulersOn] = useUserPref<boolean>("vector_editor_rulers", false, (r) => r === true);
  // เส้นไกด์: จำต่อไฟล์+หน้า ในเครื่องนี้ (ไม่ฝังในไฟล์งาน → ไม่ติดไปตอนส่งออก/ตัด)
  const [guides, setGuidesState] = useState<Guides>({ x: [], y: [] });
  // มือถือ
  const [mTab, setMTab] = useState<"layers" | "info" | "versions">("layers");
  const [sheetTall, setSheetTall] = useState(false);

  const load = useCallback(async (open = false) => {
    try { const d = await getVectorFile(id, open); setFile(d); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { if (permsReady && can("vector.view")) void load(true); }, [load, permsReady, can]);

  // เวอร์ชันที่กำลังดู: ค่าเริ่ม = ล่าสุด (เวอร์ชันใหม่สุด ถ้าไม่มี = ต้นฉบับ) · ไฟล์ส่งออกเปิดดูได้ถ้าเลือกเอง
  const versions = useMemo(() => [...(file?.versions ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), [file]);
  const current = versions.find((v) => v.id === selId) ?? versions.find((v) => v.kind !== "export") ?? versions[0] ?? null;
  const original = versions.find((v) => v.kind === "original") ?? null;
  const kind = current ? vectorKindOf(current.file_name) : null;
  const fileId = file?.id ?? null, curId = current?.id ?? null;
  const target = useMemo(() => (fileId && current ? { fileId, versionId: current.id, kind, size: current.size_bytes, name: current.file_name } : null), [fileId, curId]); // eslint-disable-line react-hooks/exhaustive-deps
  const { state, reopen, cancel } = useVectorOpen(target);
  useEffect(() => { setPageIdx(0); }, [curId]);

  const doc = state.phase === "ready" ? state.doc : null;
  const urls = state.phase === "ready" ? state.urls : null;
  // หลายอาร์ตบอร์ด/หลายหน้า → รวมเป็นเอกสารเดียว เห็นทุกอาร์ตบอร์ดบนผ้าใบ (แบบ Illustrator · lib/vector-editor/artboards)
  const page = useMemo(() => {
    if (!doc?.pages.length) return null;
    if (doc.pages.length === 1) return doc.pages[0];
    try {
      const c = combinePages(doc.pages);
      return { ...doc.pages[0], name: "ทุกอาร์ตบอร์ด", svg: c.svg, tree: c.tree, width: c.width, height: c.height, mmPerUnit: c.mmPerUnit,
        objects: doc.pages.reduce((s, p) => s + p.objects, 0), nodes: doc.pages.reduce((s, p) => s + p.nodes, 0) };
    } catch (e) { console.error("vector artboards", e); return doc.pages[0]; }
  }, [doc]);
  const fontMap: VectorFontMap = useMemo(() => file?.font_map ?? {}, [file?.font_map]);
  const notInLibrary = useMemo(() => (doc ? missingFonts(doc.fonts, fontsApi.fonts.filter((f) => !f.deleted_at)) : []), [doc, fontsApi.fonts]);
  const unresolved = useMemo(() => new Set(notInLibrary.filter((f) => !fontMap[f.name]).map((f) => f.name)), [notInLibrary, fontMap]);
  // เก็บข้อมูลจากตัวนำเข้ากับแถวไฟล์ (มีเส้นตัด/ฟอนต์ขาด/ข้อความยังไม่แปลงเป็นเส้น · lib/vector-editor/import-meta) — เฉพาะเวอร์ชันล่าสุดที่ไม่ใช่ไฟล์ส่งออก · ค่าเปลี่ยนเท่านั้น · ล้มเงียบ
  const metaFor = doc && file && !fontsApi.loading && current && current.kind !== "export" && current.id === versions.find((v) => v.kind !== "export")?.id ? importMetaOf(doc, unresolved) : null;
  const metaKey = metaFor && file && importMetaChanged(file, metaFor) ? JSON.stringify(metaFor) : "";
  useEffect(() => {
    if (!metaKey || !fileId) return;
    const m = JSON.parse(metaKey);
    saveVectorImportMeta(fileId, m).then(() => setFile((f) => (f && f.id === fileId ? { ...f, ...m } : f))).catch(() => {});
  }, [metaKey, fileId]);

  // ── ฉาก + ประวัติ Undo (ต่อหน้า) ──
  const scene = useMemo(() => {
    if (!page) return null;
    try { return new VectorScene(page.svg, page.tree, { width: page.width, height: page.height, mmPerUnit: page.mmPerUnit, resolveImage: (iid) => urls?.get(iid) }); }
    catch (e) { console.error("vector scene", e); return null; }
  }, [page, urls]);
  const history = useMemo(() => new CommandHistory(), [scene]); // eslint-disable-line react-hooks/exhaustive-deps
  // ── หน่วยตำแหน่ง/ขนาดของไฟล์ (lib/vector-editor/units) — จำกับไฟล์ (data-ve-unit · ติดไปตอนบันทึก) + เครื่องนี้จำต่อไฟล์ทันที · ไม่มีค่า = มม.
  //    เปลี่ยนหน่วยไม่ใช่การแก้งาน → ไม่ลง Ctrl+Z
  const [defaultUnit, setDefaultUnit] = useUserPref<DocUnit>(DEFAULT_UNIT_PREF, "mm", (r) => (isDocUnit(r) ? r : null));
  const [unit, setUnitState] = useState<DocUnit>("mm");
  useEffect(() => {
    if (!scene) return;
    let local: string | null = null;
    try { local = fileId ? localStorage.getItem(`ve-unit:${fileId}`) : null; } catch { /* โหมดส่วนตัว */ }
    const u = isDocUnit(local) ? local : unitOf(scene.svg.getAttribute(UNIT_ATTR));
    setUnitState(u);
    if (u !== "mm" || scene.svg.hasAttribute(UNIT_ATTR)) scene.svg.setAttribute(UNIT_ATTR, u);
  }, [scene, fileId]);
  const setUnit = useCallback((u: DocUnit) => {
    setUnitState(u);
    scene?.svg.setAttribute(UNIT_ATTR, u);
    try { if (fileId) localStorage.setItem(`ve-unit:${fileId}`, u); } catch { /* โหมดส่วนตัว */ }
  }, [scene, fileId]);
  const [, histTick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => history.subscribe(histTick), [history]);
  useEffect(() => { if (scene) scene.onImageLoad = bump; setSelection([]); setIsolate(null); setHover(null); }, [scene]);
  // งานค้าง = ก้าวล่าสุดไม่ใช่ก้าวที่บันทึกไว้ (บันทึกแล้วประวัติ Undo ยังอยู่ · E4)
  const [saved, setSaved] = useState<{ h: CommandHistory; id: number | null; marks: Map<number, string> } | null>(null);
  const savedOf = saved?.h === history ? saved : null;
  const dirty = history.topId !== (savedOf?.id ?? null);

  // ยังไม่บันทึก: ถามก่อนปิด/รีโหลดแท็บ (ของกลาง useReportUnsaved) + ถามก่อนกดลิงก์ออกจากหน้า
  // ไม่เก็บสำเนาอัตโนมัติแล้ว (เจ้าของสั่ง 2026-12-10) — บันทึกเฉพาะปุ่มบันทึก/Ctrl+S · สำเนาเก่าในเครื่องลบเงียบ ๆ
  useReportUnsaved(dirty);
  useLeaveConfirm(dirty, "ยังไม่ได้บันทึก ออกเลยไหม?");
  useEffect(() => { void clearAllDrafts(); }, []);

  const refresh = useCallback(() => { scene?.rebuild(); bump(); }, [scene]);
  const flagLabel = (flag: "hidden" | "locked", on: boolean, n: number) => `${flag === "hidden" ? (on ? "ซ่อน" : "แสดง") : on ? "ล็อก" : "ปลดล็อก"}${n > 1 ? ` ${n.toLocaleString()} ชิ้น` : ""}`;

  const setFlags = useCallback((vids: string[], flag: "hidden" | "locked", on: boolean, label?: string) => {
    if (!scene) return;
    const list = vids.filter((v) => { const n = scene.node(v); return n && n !== scene.root && (flag === "hidden" ? n.hidden : n.locked) !== on; });
    if (!list.length) return;
    const prev = list.map((v) => [v, !on] as const);
    history.run({
      label: label ?? flagLabel(flag, on, list.length),
      do: () => { list.forEach((v) => scene.setFlag(v, flag, on)); refresh(); },
      undo: () => { prev.forEach(([v, was]) => scene.setFlag(v, flag, was)); refresh(); },
    });
    if (on) setSelection((s) => s.filter((v) => !list.some((x) => x === v || scene.isAncestor(x, v))));
  }, [scene, history, refresh]);

  /** Alt+คลิกตา/กุญแจ = ชิ้นนี้เท่านั้น (พี่น้องที่เหลือซ่อน/ล็อก) · ทำซ้ำ = คืนทั้งหมด */
  const solo = useCallback((vid: string, flag: "hidden" | "locked") => {
    if (!scene) return;
    const n = scene.node(vid);
    if (!n?.parent) return;
    const sibs = n.parent.children.filter((c) => c !== n);
    const isSolo = sibs.length > 0 && sibs.every((c) => (flag === "hidden" ? c.hidden : c.locked)) && !(flag === "hidden" ? n.hidden : n.locked);
    const before = [n, ...sibs].map((c) => [c.vid, flag === "hidden" ? c.hidden : c.locked] as const);
    const after = isSolo ? sibs.map((c) => [c.vid, false] as const) : [[n.vid, false] as const, ...sibs.map((c) => [c.vid, true] as const)];
    history.run({
      label: isSolo ? (flag === "hidden" ? "แสดงทุกชิ้นกลับ" : "ปลดล็อกทุกชิ้นกลับ") : flag === "hidden" ? `แสดงเฉพาะ "${n.name}"` : `ล็อกทุกชิ้นยกเว้น "${n.name}"`,
      do: () => { after.forEach(([v, on]) => scene.setFlag(v, flag, on)); refresh(); },
      undo: () => { before.forEach(([v, on]) => scene.setFlag(v, flag, on)); refresh(); },
    });
    if (flag === "hidden" && !isSolo) setSelection((s) => s.filter((v) => v === vid || scene.isAncestor(vid, v)));
  }, [scene, history, refresh]);

  const rename = useCallback((vid: string, name: string) => {
    if (!scene) return;
    const n = scene.node(vid);
    if (!n) return;
    const next = scene.uniqueName(name, vid), prev = n.name;
    if (next === prev) return;
    history.run({ label: `เปลี่ยนชื่อเป็น "${next}"`, do: () => { scene.rename(vid, next); bump(); }, undo: () => { scene.rename(vid, prev); bump(); } });
    if (next !== name) toast.info(`มีชื่อนี้แล้ว — ตั้งเป็น "${next}"`);
  }, [scene, history, toast]);

  const reorder = useCallback((vid: string, targetVid: string, where: "before" | "after" | "inside") => {
    if (!scene) return;
    const pos = scene.positionOf(vid);
    if (!pos) return;
    const n = scene.node(vid), t = scene.node(targetVid);
    if (!scene.move(vid, targetVid, where)) return;
    refresh();
    history.record({
      label: where === "inside" ? `ย้าย "${n?.name}" เข้า "${t?.name}"` : `จัดลำดับ "${n?.name}"`,
      do: () => { scene.move(vid, targetVid, where); refresh(); },
      undo: () => { scene.restorePosition(vid, pos); refresh(); },
    });
  }, [scene, history, refresh]);

  const translate = useCallback((vids: string[], dx: number, dy: number, mergeKey?: string) => {
    if (!scene || (!dx && !dy) || !vids.length) return;
    history.run({
      label: vids.length > 1 ? `ย้าย ${vids.length} ชิ้น` : `ย้าย "${scene.node(vids[0])?.name ?? "ชิ้น"}"`,
      mergeKey,
      do: () => { vids.forEach((v) => scene.translate(v, dx, dy)); refresh(); },
      undo: () => { vids.forEach((v) => scene.translate(v, -dx, -dy)); refresh(); },
    });
  }, [scene, history, refresh]);

  // ── แก้ชิ้นงาน (เซสชัน 3a) ──
  const [drawLook, setDrawLook] = useState<DrawLook>(DEFAULT_DRAW_LOOK);
  const edit = useEditActions({ scene, history, refresh, selection, setSelection, isolate, toast, drawLook });
  // หลายอาร์ตบอร์ด: คำสั่งแผงอาร์ตบอร์ด + ตัวเทียบ "หน้าไหนแก้แล้ว" ตอนบันทึก (หน้าที่ไม่แก้ก๊อปจากต้นฉบับ คมเท่าเดิม)
  const abActions = useArtboardActions({ scene, history, refresh, toast, fitBox: (b) => canvasApi.current?.fitBox(b), onActive: setPageIdx, translate, duplicate: (dx, dy, n, vids) => edit.duplicate(dx, dy, n, vids) });
  const [abRename, setAbRename] = useState<number | null>(null);
  const baseSplit = useRef<{ scene: VectorScene; svgs: string[] } | null>(null);
  useEffect(() => {
    baseSplit.current = null;
    if (!scene?.multiArtboard) return;
    try { baseSplit.current = { scene, svgs: splitScene(scene) }; } catch { /* ไม่ได้ = ถือว่าแก้ทุกหน้าตอนบันทึก */ }
    setPageIdx(scene.active);
  }, [scene]);
  // ลบ/ย้อนแล้วชิ้นที่เลือกอาจหลุดจากฉาก → เอาออกจากที่เลือก
  useEffect(() => {
    if (!scene) return;
    setSelection((cur) => { const f = cur.filter((v) => isAttached(scene, v)); return f.length === cur.length ? cur : f; });
    setHover((h) => (h && !isAttached(scene, h) ? null : h));
  }, [rev, scene]);
  // ── สี/ลักษณะ/ข้อความ (เซสชัน 3b) ──
  const style = useStyleActions({ scene, history, refresh, selection, setSelection, isolate, toast, drawLook, setDrawLook });
  // พิมพ์ข้อความตรงบนผ้าใบ (แทนหน้าต่างพิมพ์ข้อความ · 2026-12-10)
  const [textEdit, setTextEdit] = useState<TextEditState | null>(null);
  const textEditRef = useRef<TextEditState | null>(null);
  textEditRef.current = textEdit;
  /** ค่าตัวอักษรสำหรับข้อความใหม่ (จำค่าที่ใช้ล่าสุด) */
  const [nextText, setNextText] = useState<TextSpec>(DEFAULT_TEXT);
  const [textView, setTextView] = useState<{ s: number; tx: number; ty: number } | null>(null);
  const fontOpts = useFontOptions(fontsApi.fonts);
  const [findOpen, setFindOpen] = useState(false);
  // เปลี่ยนเครื่องมือระหว่างพิมพ์ = จบการพิมพ์ · ซูม/เลื่อนระหว่างพิมพ์ = กล่องพิมพ์ตามไป
  useEffect(() => { if (textEditRef.current) finishText(); if (toolLock && tool !== toolLock) setToolLock(null); }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!textEdit) return;
    const id = window.setInterval(() => {
      const v = canvasApi.current?.getView();
      if (v) setTextView((o) => (o && o.s === v.s && o.tx === v.tx && o.ty === v.ty ? o : v));
    }, 120);
    return () => window.clearInterval(id);
  }, [!!textEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  // Shape Builder: แบ่งชิ้นที่เลือกเป็นส่วนย่อย (โชว์เส้นประฟ้า) → ลากผ่าน = รวม · Alt+ลาก = ลบ
  const [sbState, setSbState] = useState<{ vids: string[]; pieces: string[] } | null>(null);
  const sbBusy = useRef(false);
  useEffect(() => {
    if (tool !== "shapeBuilder" || !canEdit) { setSbState(null); return; }
    let alive = true;
    void paths.shapePieces().then((r) => {
      if (!alive) return;
      setSbState(r);
      if (!r) toast.info("Shape Builder: เลือกรูปทรงปิดที่ทับกันตั้งแต่ 2 ชิ้นก่อน (เครื่องมือเลือก V แล้วลากคลุม)");
    });
    return () => { alive = false; };
  }, [tool, selection, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const onShapeBuild = (pts: { x: number; y: number }[], alt: boolean) => {
    const st = sbState;
    if (!st || sbBusy.current) return;
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    const hit: number[] = [];
    st.pieces.forEach((d, i) => { const p = new Path2D(d); if (pts.some((q) => ctx.isPointInPath(p, q.x, q.y, "evenodd"))) hit.push(i); });
    if (!hit.length) return;
    sbBusy.current = true;
    void paths.shapeBuild(st, hit, alt).finally(() => { sbBusy.current = false; });
  };
  // วางรูปลงงาน (File > Place): ปุ่มในเมนูไฟล์ · ลากรูปมาวางบนผ้าใบ · Ctrl+V รูปที่คัดลอกไว้ (ของกลาง useFileDrop)
  const placeInput = useRef<HTMLInputElement>(null);
  const placeFiles = (files: File[]) => { if (!canEdit || file?.deleted_at) return; void (async () => { for (const f of files.slice(0, 10)) { if (!(await edit.placeImage(f))) break; } setTool("select"); })(); };
  const placeDrop = useFileDrop((files) => placeFiles(files), { accept: "image/", folders: false, onReject: () => toast.info("ลากมาวางได้เฉพาะรูป (PNG/JPG/WebP)") });
  const guideKey = file ? `vector-guides:${file.id}:${(doc?.pages.length ?? 1) > 1 ? "ab" : pageIdx}` : null;
  useEffect(() => {
    if (!guideKey) return;
    try { const g = JSON.parse(localStorage.getItem(guideKey) ?? "null"); setGuidesState(g && Array.isArray(g.x) && Array.isArray(g.y) ? { x: g.x.filter(Number.isFinite), y: g.y.filter(Number.isFinite) } : { x: [], y: [] }); } catch { setGuidesState({ x: [], y: [] }); }
  }, [guideKey]);
  const setGuides = (g: Guides) => { setGuidesState(g); if (guideKey) { try { if (g.x.length || g.y.length) localStorage.setItem(guideKey, JSON.stringify(g)); else localStorage.removeItem(guideKey); } catch { /* เต็ม */ } } };
  const clearGuides = () => { const prev = guides; setGuides({ x: [], y: [] }); toast.undo("ลบเส้นไกด์ทั้งหมดแล้ว", () => setGuides(prev)); };
  // กดเลเยอร์ = โชว์แผงคุณสมบัติให้เลย (ถ้าเปิดแผงคุณสมบัติไว้): กางแผงที่พับ · ออกจากแถบไอคอน · เลื่อนให้เห็น
  const revealProps = () => {
    if (phone || !layout.shown.props) return;
    if (layout.icons || !layout.open.props) setLayout({ ...layout, icons: false, open: { ...layout.open, props: true } });
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('[data-dock-panel="props"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" })));
  };
  // อาร์ตบอร์ด: ขนาดหน้า (มม.) · พอดีกับงานทั้งหมด / ที่เลือก (Illustrator: Fit to Artwork Bounds / Selected Art)
  const artboardCtl = scene && canEdit && !file?.deleted_at && (!selection.length || tool === "artboard") ? (() => {
    const pg = scene.page, mm = scene.mmPerUnit;
    const fitTo = (b: Box, label: string) => { if (boxEmpty(b)) { toast.info("ไม่มีชิ้นงานให้พอดี"); return; } edit.resizeArtboard(b, label); };
    return {
      wMm: (pg[2] - pg[0]) * mm, hMm: (pg[3] - pg[1]) * mm,
      onSize: (wMm: number, hMm: number) => { const cx = (pg[0] + pg[2]) / 2, cy = (pg[1] + pg[3]) / 2, w = wMm / mm, h = hMm / mm; edit.resizeArtboard([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], `อาร์ตบอร์ด ${Math.round(wMm * 10) / 10}×${Math.round(hMm * 10) / 10} มม.`); },
      onFitArt: () => fitTo(scene.boxOfMany(scene.root.children.filter((n) => !n.effHidden).map((n) => n.vid)), "อาร์ตบอร์ดพอดีกับงาน"),
      onFitSel: selection.length ? () => fitTo(scene.boxOfMany(selection), "อาร์ตบอร์ดพอดีกับที่เลือก") : undefined,
    };
  })() : null;
  const finishText = () => {
    const t = textEditRef.current;
    if (!t) return;
    textEditRef.current = null;
    setTextEdit(null);
    const spec = t.spec;
    if (t.vid) { if (spec.text.trim() && JSON.stringify(spec) !== t.start) style.updateText(t.vid, spec); return; }
    setNextText({ ...spec, text: "" });
    if (!spec.text.trim()) return;
    if (t.area && t.box) {
      const fontDoc = spec.sizeMm / (scene?.mmPerUnit || 1);
      const x = spec.anchor === "middle" ? (t.box[0] + t.box[2]) / 2 : spec.anchor === "end" ? t.box[2] : t.box[0];
      style.createText({ x, y: t.box[1] + fontDoc * 0.9 }, spec, t.box[2] - t.box[0]);
    } else style.createText(t.at, spec);
  };
  const onTextAt = (at: { x: number; y: number }, vid: string | null, box?: [number, number, number, number]) => {
    if (textEditRef.current) { finishText(); return; }
    if (!scene) return;
    setTextView(canvasApi.current?.getView() ?? null);
    if (vid) {
      const spec = style.readText(vid);
      if (!spec) return;
      setSelection([vid]);
      setTextEdit({ vid, at, box: scene.boxOfMany([vid]), area: !!scene.node(vid)?.el?.getAttribute("data-area-w"), spec, start: JSON.stringify(spec) });
      return;
    }
    setSelection([]);
    setTextEdit({ vid: null, at, box: box ?? null, area: !!box, spec: { ...nextText, text: "" }, start: "" });
  };
  // ฟอนต์บนผ้าใบ: คลังบริษัท (ชื่อในคลัง = family) + ฟอนต์ไฟล์ที่จับคู่แทนไว้ + Google Fonts ไทยที่ไฟล์ใช้
  //   ดึงไฟล์พร้อมบัตรผ่านแล้วลงทะเบียนด้วยชื่อในไฟล์ (@font-face url ตรง ๆ ได้ 401 → ฟอนต์สำรอง · บั๊ก 2026-12-10)
  const brandFaces = useMemo(() => {
    const live = fontsApi.fonts.filter((f) => !f.deleted_at);
    const list = live.map((f) => ({ id: f.id, aliases: [f.name] }));
    for (const [name, c] of Object.entries(fontMap)) if (c.action === "substitute" && c.font.startsWith("upload:")) list.push({ id: c.font.slice(7), aliases: [name] });
    return list;
  }, [fontsApi.fonts, fontMap]);
  useLoadBrandFonts(brandFaces);
  /** ไฟล์ฟอนต์สำหรับแปลงข้อความเป็นเส้น: คลังฟอนต์บริษัท (ชื่อตรง หรือที่จับคู่แทนไว้) · Google/woff = ไม่มี */
  const fontBytesFor = useCallback(async (family: string): Promise<Uint8Array | null> => {
    const live = fontsApi.fonts.filter((f) => !f.deleted_at);
    const sub = fontMap[family];
    const id = sub?.action === "substitute" && sub.font.startsWith("upload:") ? sub.font.slice(7) : live.find((f) => f.name === family)?.id;
    if (!id) return null;
    const res = await apiFetch(`/api/order-gift-cards/fonts/${id}`);
    if (!res.ok) return null;
    const b = new Uint8Array(await res.arrayBuffer());
    const sig = String.fromCharCode(...b.slice(0, 4));
    return sig === "wOFF" || sig === "wOF2" ? null : b;
  }, [fontsApi.fonts, fontMap]);
  const outlineSel = () => { void style.outlineTexts((f) => fontBytesFor(f)); };
  const outlineRef = useRef(outlineSel);
  outlineRef.current = outlineSel;
  const googleUsed = useMemo(() => {
    if (!scene) return [] as string[];
    const names = new Set(GOOGLE_THAI_FONTS.map((g) => g.family));
    const out = new Set<string>();
    for (const n of scene.nodes.values()) if (n.font && names.has(n.font)) out.add(n.font);
    for (const c of Object.values(fontMap)) if (c.action === "substitute" && names.has(c.font)) out.add(c.font);
    return [...out];
  }, [scene, rev, fontMap]); // eslint-disable-line react-hooks/exhaustive-deps
  useFontLink(googleFontsPreviewHref(googleUsed));
  useEffect(() => {
    const fs = typeof document !== "undefined" ? document.fonts : null;
    if (!fs) return;
    const h = () => { scene?.clearPaintCache(); bump(); };
    fs.addEventListener("loadingdone", h);
    return () => fs.removeEventListener("loadingdone", h);
  }, [scene]);
  // ── แก้เส้น/จุดโหนด (เซสชัน 6a) ──
  const paths = usePathActions({ scene, history, refresh, selection, setSelection, isolate, toast, drawLook });
  const tools = useCanvasTools({ scene, history, refresh, selection, setSelection, toast, rev });
  const imageUrlOf = useCallback((href: string) => urls?.get(href.slice("vector-img:".length)), [urls]);
  const trace = useImageTrace({ scene, history, refresh, setSelection, toast, imageUrl: imageUrlOf });
  // ── เมนูคลิกขวาแบบ Illustrator (ผ้าใบ · ที่ว่าง · แผงเลเยอร์) — รายการประกอบใน canvas-menu.tsx ──
  const menuCtx = (sel: string[]): CanvasMenuCtx => {
    const ps = scene ? sel.map((v) => paths.pathOf(v)).filter((p): p is NonNullable<typeof p> => !!p) : [];
    const editOk = canEdit && !file?.deleted_at;
    return {
      canEdit: editOk, run: (id) => cmdRef.current(id), key: (id) => shortcutLabel(id),
      selCount: sel.length,
      hasGroup: sel.some((v) => (scene?.node(v)?.children.length ?? 0) > 0),
      canReleaseCompound: sel.length === 1 && ps.length === 1 && ps[0].subs.length > 1,
      canReleaseClip: sel.some((v) => { const el = scene?.node(v)?.el; return !!el && (el.hasAttribute("clip-path") || /clip-path/.test(el.getAttribute("style") ?? "")); }),
      allText: !!scene && sel.length > 0 && sel.every((v) => scene.node(v)?.type === "text"),
      canAgain: edit.canAgain(), hasClipboard: edit.hasClip(),
      // คำสั่งเรียกผ่าน ref (ตัวล่าสุด) — เปิดเมนูแล้วเพิ่งเลือกชิ้น ตัวเก่ายังเห็นการเลือกว่าง
      align: (m) => editRef.current.align(m), rotate: (d) => editRef.current.rotate(d), flip: (a) => editRef.current.flip(a), scalePct: (p) => editRef.current.scalePct(p),
      focusField: (f) => { revealProps(); setTimeout(() => { const el = document.querySelector<HTMLInputElement>(`[data-ve-field="${f === "rotate" ? "rotate" : "w"}"] input`); el?.focus(); el?.select(); }, 120); },
      again: () => editRef.current.again(), pathfinder: (op) => { void pathsRef.current.pathfinder(op); }, outlineStroke: () => { void pathsRef.current.outlineStroke(); },
      bgItems: canvasBgItems,
    };
  };
  /** เปิดเมนูของชิ้น — ชิ้นที่คลิกยังไม่ถูกเลือก = เลือกชิ้นนั้นก่อน (แบบ Illustrator) */
  const openObjectMenu = (target: string, at: { clientX: number; clientY: number }, extra: ContextMenuItem[] = []) => {
    const sel = selection.includes(target) ? selection : [target];
    if (sel !== selection) setSelection(sel);
    const n = scene?.node(target);
    const imgExtra: ContextMenuItem[] = canEdit && !file?.deleted_at && sel.length === 1 && n?.type === "image"
      ? [{ key: "trace", label: "แปลงรูปเป็นเส้น…", icon: "wand", onSelect: () => { void trace.openFor(n.vid, { x: at.clientX, y: at.clientY }); } }] : [];
    ctxMenu.open(at, objectMenuItems(menuCtx(sel), [...imgExtra, ...extra]), { title: sel.length > 1 ? `${sel.length} ชิ้น` : n?.name });
  };
  const ctxMenu = useContextMenu();
  const [nodeSel, setNodeSel] = useState<string[]>([]);
  const nodeTool = tool === "direct" || tool === "anchor" || tool === "scissors" || tool === "pen";
  const pathEdit = useMemo(() => (canEdit && !file?.deleted_at && nodeTool && selection.length === 1 ? paths.pathOf(selection[0]) : null),
    [canEdit, file?.deleted_at, nodeTool, selection, rev, paths]); // eslint-disable-line react-hooks/exhaustive-deps
  const peVid = pathEdit?.vid ?? null;
  useEffect(() => { setNodeSel([]); }, [peVid]);
  // จุดที่เลือกหายไป (ลบ/ย้อน) → ตัดออก
  useEffect(() => {
    if (!pathEdit || !nodeSel.length) return;
    const ok = nodeSel.filter((k) => { const [si, ni] = k.split(":").map(Number); return !!pathEdit.subs[si]?.nodes[ni]; });
    if (ok.length !== nodeSel.length) setNodeSel(ok);
  }, [pathEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  const onNodeSel = useCallback((keys: string[], mode: "set" | "toggle" | "add") => {
    setNodeSel((cur) => mode === "set" ? keys : mode === "add" ? [...new Set([...cur, ...keys])] : cur.includes(keys[0]) ? cur.filter((k) => k !== keys[0]) : [...cur, keys[0]]);
  }, []);
  const nodeCtx = useRef({ pathEdit, nodeSel });
  nodeCtx.current = { pathEdit, nodeSel };

  // ── บันทึก (เฉพาะกดปุ่ม/Ctrl+S · ไม่มีสำเนาอัตโนมัติตั้งแต่ 2026-12-10) ──
  const [saving, setSaving] = useState(false);
  // งานที่หน้าอื่นส่งมาแก้ (lib/vector-editor/handoff เช่น สร้างฟอนต์เอง) → แถบบอก + บันทึกแล้วส่งกลับ
  const handoff = useMemo(() => readVectorHandoff(file?.id), [file?.id]);

  /** บันทึกเป็นเวอร์ชันใหม่ใน Drive (ต้นฉบับไม่ถูกแตะ) · svgText ไม่ส่ง = ฉากปัจจุบัน (ส่ง = กู้คืนจากสำเนา) */
  /** สถานะงานของไฟล์นี้ (ของกลาง lib/vector-editor/job-status · audit ที่ API) — ย้อนได้ในแจ้งผล */
  const setJob = useCallback(async (next: VectorJobStatus | null) => {
    if (!file) return;
    const prev = readVectorJobStatus(file);
    if (prev === next) return;
    const apply = async (v: VectorJobStatus | null) => { await setVectorJobStatus(file.id, v); setFile((f) => (f && f.id === file.id ? { ...f, job_status: v } : f)); };
    try {
      await apply(next);
      toast.undo(next ? `ตั้งสถานะงานเป็น "${VECTOR_JOB_STATUS_INFO[next].label}" แล้ว` : "ล้างสถานะงานแล้ว", () => apply(prev).catch((e: Error) => toast.error(e.message)));
    } catch (e) { toast.error((e as Error).message); }
  }, [file, toast]);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  /** รูปตัวอย่างให้ลูกค้า: หน้าที่เปิดอยู่ (รวมที่แก้ยังไม่บันทึก) PNG 150 dpi พื้นขาว → โฟลเดอร์ส่งออก (เซสชัน 11) */
  const makeMockup = useCallback(async () => {
    if (!file || !page) throw new Error("ยังเปิดไฟล์ไม่เสร็จ");
    const r = await makeExport({ svg: scene ? abSvg(scene, scene.active) : page.svg, mmPerUnit: page.mmPerUnit, images: doc?.images ?? [], format: "png", scope: "page", dpi: 150, background: "white", baseName: file.name, page: pageIdx + 1, pages: scene?.artboards.length ?? 1 });
    const name = `mockup-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}.png`;
    await uploadVectorBlob(new File([r.blob], name, { type: "image/png" }), { kind: "export", fileId: file.id });
    return name;
  }, [file, page, scene, doc, pageIdx]);
  const mySaves = useRef(new Set<string>());
  const saveVersion = useCallback(async (note?: string, svgText?: string) => {
    if (!file || !scene || !doc || saving) return;
    if (!canEdit) { toast.error("ต้องมีสิทธิ์แก้ไฟล์"); return; }
    setSaving(true);
    try {
      // ไม่ทับงานคนอื่นเงียบ ๆ: ถ้ามีคนบันทึกเวอร์ชันใหม่หลังจากเราเปิด → ถามก่อน
      const fresh = await getVectorFile(file.id).catch(() => null);
      const latest = fresh?.versions.filter((v) => v.kind !== "export").sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
      if (latest && current && latest.id !== current.id && latest.created_at > current.created_at && !mySaves.current.has(latest.id)
        && !window.confirm(`มีเวอร์ชันใหม่กว่า (${versionTag(latest)} โดย ${latest.created_by_name ?? "คนอื่น"}) บันทึกหลังจากคุณเปิด — ยังจะบันทึกงานของคุณเป็นเวอร์ชันใหม่อีกอันไหม? (ของเขาไม่หาย)`)) return;
      const multi = scene.multiArtboard;
      const abN = scene.artboards.length;
      let f: File;
      let handoffSvg: string | null = null;
      if (multi) {
        // หลายหน้า → PDF ไฟล์เดียว · หน้าที่ไม่ได้แก้ก๊อปจากต้นฉบับ (E3)
        // แยกกลับเป็นหน้า (ชิ้นไปหน้าที่จุดกลางอยู่) · หน้าที่ไม่ได้แก้ = ก๊อปจากต้นฉบับ
        const pageSvgs = splitScene(scene);
        const base = baseSplit.current?.scene === scene ? baseSplit.current.svgs : null;
        const srcIdx = scene.artboards.map((a) => a.src);
        const edited = pageSvgs.map((s, i) => (srcIdx[i] == null || !base || base[srcIdx[i]!] !== s ? i : -1)).filter((i) => i >= 0);
        const isPdf = kind === "pdf" || kind === "ai";
        const origPdf = isPdf && current ? await downloadVectorVersion(file.id, current.id, current.size_bytes).catch(() => null) : null;
        const drawn = await pagesToPdf({ pageSvgs, mmPerUnit: pageSvgs.map(() => scene.mmPerUnit), editedIdx: edited, srcIdx, origPdf, images: doc.images, title: file.name });
        // ฝังสำเนาแก้ต่อได้ (กลุ่ม/ชื่อ/ล็อก/ตำแหน่งเส้น/อาร์ตบอร์ด) — PDF เก็บแค่ภาพ เปิดใหม่แล้วกลุ่มหาย (lib/vector-editor/editable-pdf)
        const bytes = await embedEditablePdf(drawn, { v: 1, svg: await sceneToSvgText(scene, (iid) => urls?.get(iid)) });
        f = new File([bytes as BlobPart], versionFileName(file.name, 0, 1).replace(/.svg$/, ".pdf"), { type: "application/pdf" });
      } else {
        const text = svgText ?? await sceneToSvgText(scene, (iid) => urls?.get(iid));
        f = new File([text], versionFileName(file.name, pageIdx, doc.pages.length), { type: "image/svg+xml" });
        handoffSvg = text;
      }
      await uploadVectorBlob(f, { kind: "version", fileId: file.id, note: (note ?? "").trim() || (multi ? `แก้ในตัวแก้ไข · ${abN} อาร์ตบอร์ด` : "แก้ในตัวแก้ไข") });
      // ยังแก้ต่อบนฉากเดิม (ไม่เปิดใหม่) → ประวัติ Undo อยู่ครบ + เส้นคั่นในแผงประวัติ (E4)
      if (current) setSelId(current.id);
      const d = await getVectorFile(file.id).catch(() => null);
      const mine = d?.versions.filter((v) => v.kind === "version").sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
      if (mine) mySaves.current.add(mine.id);
      if (d) setFile(d);
      const label = `บันทึกเป็นเวอร์ชัน ${mine?.version_no ?? ""} ตรงนี้`.replace("  ", " ");
      const top = history.topId;
      setSaved((prev) => {
        const marks = new Map(prev?.h === history ? prev.marks : []);
        if (top != null && !svgText) marks.set(top, label);
        return { h: history, id: svgText ? (prev?.h === history ? prev.id : null) : top, marks };
      });
      const sentBack = !!handoffSvg && publishHandoffResult(file.id, handoffSvg);
      toast.info(multi ? `บันทึกเวอร์ชันใหม่แล้ว — PDF ${abN} หน้า (อาร์ตบอร์ดละหน้า)` : sentBack ? `บันทึกแล้ว — ส่งกลับไป "${handoff?.label ?? "หน้าเดิม"}" แล้ว` : "บันทึกเวอร์ชันใหม่แล้ว");
    } catch (e) {
      toast.error(`บันทึกไม่สำเร็จ: ${(e as Error).message}`);
    } finally { setSaving(false); }
  }, [file, scene, doc, saving, canEdit, current, urls, pageIdx, toast, kind, history, handoff]);

  /** คัดลอกชิ้นที่เลือกเป็น PNG พื้นใส (เมนูส่งออก + Ctrl+Shift+C · F6) */
  const copySelPng = () => {
    if (!page || !file) return;
    if (!selection.length) { toast.info("เลือกชิ้นก่อน แล้วกด Ctrl+Shift+C"); return; }
    quickCopyPng({ svg: scene?.serialize() ?? page.svg, mmPerUnit: page.mmPerUnit, images: doc?.images ?? [], scope: "selection", vids: selection, baseName: file.name, page: pageIdx + 1, pages: doc?.pages.length }, file.id)
      .then((r) => toast.success(`คัดลอกภาพแล้ว (${r.px?.w}×${r.px?.h} px) — กด Ctrl+V ใน Photoshop ได้เลย`), (e: Error) => toast.error(e.message));
  };
  const copyPngRef = useRef(copySelPng);
  copyPngRef.current = copySelPng;
  const pathsRef = useRef(paths);
  pathsRef.current = paths;
  const editRef = useRef(edit);
  editRef.current = edit;
  /** ปุ่มบนแถบเครื่องมือ: เครื่องมือผ้าใบ = สลับ · คำสั่ง (กลุ่ม/โคลน/จัดชิด/หมุน/ย่อ) = ทำทันทีหรือไปที่ช่องในแผงคุณสมบัติ */
  /** เรียกหลังวาด/พิมพ์เสร็จ — กลับไปเครื่องมือเลือก ถ้าไม่ได้ตั้งให้คงไว้ */
  const afterDraw = () => { if (!keepTool && toolLock !== tool) setTool("select"); };
  const onToolPick = (t: string) => {
    if (isCanvasTool(t)) { setTool(t); return; }
    if (!canEdit) { toast.info("ต้องมีสิทธิ์แก้ไฟล์"); return; }
    const showProps = () => { if (!layout.shown.props || layout.icons || !layout.open.props) setLayout(openPanel(layout, "props")); };
    if (t === "group") edit.group();
    else if (t === "clone") edit.duplicate();
    else if (t === "align") { showProps(); if (!selection.length) toast.info("เลือกชิ้นก่อน แล้วกดปุ่มจัดชิดในแผงคุณสมบัติ"); }
    else if (t === "ruler") { setRulersOn(!rulersOn); if (!rulersOn) toast.info("ลากจากไม้บรรทัดบน/ซ้ายเพื่อสร้างเส้นไกด์ · ลากกลับเข้าไม้บรรทัด = ลบ"); }
    else if (t === "trace") { const v = tools.selImage; if (v) void trace.openFor(v, null); else toast.info("เลือกรูปบนผ้าใบก่อน แล้วกดไม้กายสิทธิ์ (หรือดับเบิลคลิกที่รูป)"); }
    else if (t === "stitch" || t === "notch" || t === "punch") { showProps(); tools.setFactory(t); if (!selection.length) toast.info("เลือกเส้นขอบชิ้นงานบนผ้าใบ แล้วปรับค่าในแผงคุณสมบัติ"); }
    else if (t === "rotate" || t === "scale") { showProps(); if (selection.length) focusPropField(t === "rotate" ? "rotate" : "w"); else toast.info("เลือกชิ้นก่อน"); }
  };

  const allWith = useCallback((flag: "hidden" | "locked") => {
    const out: string[] = [];
    if (!scene) return out;
    const walk = (n: SceneNode) => { if (n !== scene.root && (flag === "hidden" ? n.hidden : n.locked)) out.push(n.vid); n.children.forEach(walk); };
    walk(scene.root);
    return out;
  }, [scene]);

  const onLockedHit = useCallback((vid: string) => {
    if (!scene) return;
    let n = scene.node(vid);
    while (n && !n.locked) n = n.parent;
    const lockedVid = n?.vid ?? vid;
    toast.action(`"${n?.name ?? "ชิ้นนี้"}" ถูกล็อกอยู่`, "ปลดล็อก", () => setFlags([lockedVid], "locked", false), { variant: "info" });
  }, [scene, toast, setFlags]);

  const undo = useCallback(() => { const c = history.undo(); if (c) toast.info(`ย้อนกลับ: ${c.label}`); }, [history, toast]);
  const redo = useCallback(() => { const c = history.redo(); if (c) toast.info(`ทำซ้ำ: ${c.label}`); }, [history, toast]);

  const selectAll = useCallback(() => {
    if (!scene) return;
    const base = isolate ? scene.node(isolate) : null;
    const out: string[] = [];
    const take = (n: SceneNode) => { if (!n.effHidden && !n.effLocked) out.push(n.vid); };
    if (base) base.children.forEach(take);
    else for (const l of scene.root.children) { if (l.type === "layer") l.children.forEach(take); else take(l); }
    setSelection(out);
  }, [scene, isolate]);

  const togglePanel = useCallback((pid: PanelId) => {
    const vis = layout.shown[pid] && !layout.icons;
    setLayout(vis ? { ...layout, shown: { ...layout.shown, [pid]: false } } : openPanel(layout, pid));
  }, [layout, setLayout]);

  // ── ปุ่มลัด (ทะเบียนกลาง lib/vector-editor/shortcuts · แป้นไทยใช้ได้) ──
  const keyCtx = useRef({ selection, scene, isolate, tool });
  /** ตัวสั่งงานกลาง (ตั้งใน effect ปุ่มลัด) — เมนูคลิกขวาเรียกผ่านตัวนี้ */
  const cmdRef = useRef<(id: EditorShortcutId) => void>(() => {});
  // แผงขวา: ลากขอบซ้ายปรับกว้าง 240–480 px · จำต่อคน (ตามไปทุกเครื่อง) · ดับเบิลคลิกเส้น = 280 เดิม
  const dockSplit = useSplitWidth("vector_editor_dock_w", { min: DOCK_W.min, max: DOCK_W.max, reserve: 420 });
  keyCtx.current = { selection, scene, isolate, tool };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target as HTMLElement | null)) return;
      if (document.querySelector("[role=dialog][aria-modal=true]")) return;
      const { selection: sel, scene: sc, isolate: iso } = keyCtx.current;
      if (e.key === "F7") { e.preventDefault(); togglePanel("layers"); return; }
      if (e.key === "F3" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); togglePanel("props"); return; }
      if (e.key.startsWith("Arrow") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
        const nc = nodeCtx.current;
        if (nc.pathEdit && nc.nodeSel.length && sc && canEdit) {
          const step = (e.shiftKey ? 10 : 1) / sc.mmPerUnit;
          pathsRef.current.moveNodes(nc.pathEdit.vid, nc.nodeSel, dir[0] * step, dir[1] * step, `nudgenode:${nc.pathEdit.vid}`);
          return;
        }
        if (sel.length && sc && canEdit) {
          const step = (e.shiftKey ? 10 : 1) / sc.mmPerUnit;
          translate(sel, dir[0] * step, dir[1] * step, `nudge:${sel.join(",")}`);
        } else canvasApi.current?.panBy(-dir[0] * (e.shiftKey ? 200 : 40), -dir[1] * (e.shiftKey ? 200 : 40));
        return;
      }
      const id = matchShortcut(e);
      if (!id) return;
      e.preventDefault();
      exec(id);
    };
    /** ตัวสั่งงานกลาง — ปุ่มลัด + เมนูคลิกขวา ใช้ตัวเดียวกัน */
    const exec = (id: EditorShortcutId) => {
      const { selection: sel, scene: sc, isolate: iso } = keyCtx.current;
      switch (id) {
        case "edit.exportSel": setExportOpen(true); break;
        case "tool.select": setTool("select"); break;
        case "tool.direct": setTool("direct"); break;
        case "tool.hand": setTool("hand"); break;
        case "tool.zoom": setTool("zoom"); break;
        case "tool.measure": setTool("measure"); break;
        case "tool.rect": if (canEdit) setTool("rect"); break;
        case "tool.ellipse": if (canEdit) setTool("ellipse"); break;
        case "tool.line": if (canEdit) setTool("line"); break;
        case "tool.text": if (canEdit) setTool("text"); break;
        case "tool.eyedropper": if (canEdit) setTool("eyedropper"); break;
        case "edit.copy": editRef.current.copy(); break;
        case "edit.copyPng": copyPngRef.current(); break;
        case "edit.cut": if (canEdit) editRef.current.copy(true); break;
        case "edit.paste": if (canEdit) editRef.current.paste(); break;
        case "edit.pasteInPlace": if (canEdit) editRef.current.paste(true); break;
        case "edit.duplicate": if (canEdit) editRef.current.duplicate(); break;
        case "edit.delete": if (canEdit) { const nc = nodeCtx.current; if (nc.pathEdit && nc.nodeSel.length) { if (pathsRef.current.deleteNodes(nc.pathEdit.vid, nc.nodeSel)) setNodeSel([]); } else editRef.current.remove(); } break;
        case "tool.pen": if (canEdit) setTool("pen"); break;
        case "tool.anchor": if (canEdit) setTool("anchor"); break;
        case "tool.scissors": if (canEdit) setTool("scissors"); break;
        case "tool.shapeBuilder": if (canEdit) setTool("shapeBuilder"); break;
        case "tool.artboard": if (canEdit) setTool("artboard"); break;
        case "text.outline": if (canEdit) outlineRef.current(); break;
        case "path.join": if (canEdit) pathsRef.current.join(); break;
        case "path.compound": if (canEdit) pathsRef.current.makeCompound(); break;
        case "path.releaseCompound": if (canEdit) pathsRef.current.releaseCompound(); break;
        case "path.clip": if (canEdit) pathsRef.current.makeClip(); break;
        case "path.releaseClip": if (canEdit) pathsRef.current.releaseClip(); break;
        case "obj.group": if (canEdit) editRef.current.group(); break;
        case "obj.ungroup": if (canEdit) editRef.current.ungroup(); break;
        case "arrange.front": if (canEdit) editRef.current.arrange("front"); break;
        case "arrange.forward": if (canEdit) editRef.current.arrange("forward"); break;
        case "arrange.backward": if (canEdit) editRef.current.arrange("backward"); break;
        case "arrange.back": if (canEdit) editRef.current.arrange("back"); break;
        case "edit.undo": undo(); break;
        case "edit.redo": redo(); break;
        case "edit.selectAll": selectAll(); break;
        case "edit.deselect": if (sel.length) setSelection([]); else if (iso) setIsolate(null); break;
        case "obj.lock": if (canEdit) setFlags(sel, "locked", true); break;
        case "obj.unlockAll": if (canEdit) setFlags(allWith("locked"), "locked", false, "ปลดล็อกทั้งหมด"); break;
        case "obj.hide": if (canEdit) setFlags(sel, "hidden", true); break;
        case "obj.showAll": if (canEdit) setFlags(allWith("hidden"), "hidden", false, "แสดงทั้งหมด"); break;
        case "view.fit": canvasApi.current?.fit(); break;
        case "view.actual": canvasApi.current?.actual(); break;
        case "view.zoomIn": canvasApi.current?.zoomBy(1.25); break;
        case "view.zoomOut": canvasApi.current?.zoomBy(1 / 1.25); break;
        case "view.rulers": setRulersOn(!rulersOn); break;
        case "view.snap": setSnapOn(!snapOn); toast.info(snapOn ? "ปิดดูดติด" : "เปิดดูดติด (Smart Guides)"); break;
        case "view.fitSelection": if (sc && sel.length) { const b = sc.boxOfMany(sel); if (!boxEmpty(b)) canvasApi.current?.fitBox(b); } break;
        case "help.shortcuts": setHelpOpen((o) => !o); break;
      }
    };
    cmdRef.current = exec;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, selectAll, setFlags, allWith, translate, togglePanel, canEdit, snapOn, setSnapOn, rulersOn, setRulersOn]);

  // ── ค่าที่คำนวณ ──
  const selBox = scene && selection.length ? scene.boxOfMany(selection) : null;
  const selNode = scene && selection.length === 1 ? scene.node(selection[0]) : null;
  const markers = useMemo(() => {
    if (!showGaps || !scene || !doc?.dxf?.gapPoints?.length) return null;
    const mm = scene.mmPerUnit, [ox, oy] = scene.page;
    return doc.dxf.gapPoints.map((g) => ({ x: ox + g.x / mm, y: oy + g.y / mm }));
  }, [showGaps, scene, doc]);
  const issueList = doc?.issues.filter((i) => i.level !== "info") ?? [];
  const issueCount = issueList.length + (unresolved.size ? 1 : 0);
  const pageMm = scene ? { w: (scene.page[2] - scene.page[0]) * scene.mmPerUnit, h: (scene.page[3] - scene.page[1]) * scene.mmPerUnit } : null;
  const shortcutRows = useMemo(() => EDITOR_SHORTCUTS.map((s) => ({ keys: shortcutLabel(s.id), label: s.label })).concat([
    { keys: "ลูกศร", label: "ขยับชิ้นที่เลือก 1 มม. (Shift = 10 มม.) · ไม่ได้เลือก = เลื่อนภาพ" },
    { keys: "Alt + คลิก", label: "เลือกชิ้นที่ถูกบังอยู่ข้างหลัง" },
    { keys: "ดับเบิลคลิก", label: "เข้าไปแก้ในกลุ่ม (Esc = ออก)" },
    { keys: "F7", label: "เปิด/ปิดแผงเลเยอร์" },
    { keys: "Ctrl + F3", label: "เปิด/ปิดแผงคุณสมบัติ" },
  ]), []);

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์เปิด Vector Editor" />;
  if (err) return <div className="p-6"><ErrorState title="เปิดไฟล์ไม่สำเร็จ" hint={err} onRetry={() => void load()} /></div>;
  if (!file) return <LoadingState label="กำลังเปิดไฟล์…" />;

  // ← กลับหน้าที่มา (lib/vector-editor/back-target): ?from= → ประวัติเบราว์เซอร์ → หน้าต้นทางที่จำไว้ → คลัง
  const backIn = { from: typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("from") : null, sourceHref: file.source_href, soOrderId: file.so_order_id, inFrame: typeof window !== "undefined" && window.self !== window.top };
  const backHref = vectorBackHref(backIn);
  const onBack = (e: MouseEvent<HTMLAnchorElement>) => goVectorBack(e, backIn);
  const trash = async () => {
    try {
      await deleteVectorFile(file.id);
      toast.undo(`ย้าย "${file.name}" ไปถังขยะแล้ว`, async () => { await restoreVectorFile(file.id); void load(); });
      void load();
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = () => void restoreVectorFile(file.id).then(() => load()).catch((e) => toast.error((e as Error).message));
  const saveFontMap = async (next: VectorFontMap) => { const d = await updateVectorFile(file.id, { font_map: next }); setFile(d); };
  const applyDxf = (unitMm: number, gapTolMm: number) => { void reopen({ dxfUnitMm: unitMm, gapTolMm }); };
  const pickVersion = (vid: string) => {
    if (dirty && !window.confirm("มีการแก้ที่ยังไม่บันทึก — เปลี่ยนเวอร์ชันแล้วการแก้จะหาย ต้องการเปลี่ยนไหม?")) return;
    setSelId(vid);
  };
  const pickPage = (i: number) => {
    if (scene?.multiArtboard) { abActions.pick(i); return; }
    if (i === pageIdx) return;
    if (dirty && !window.confirm("มีการแก้ที่ยังไม่บันทึกในหน้านี้ — เปลี่ยนหน้าแล้วการแก้จะหาย ต้องการเปลี่ยนไหม?")) return;
    setPageIdx(i);
  };
  const lockedOriginal = !!(current?.kind === "original" ? current.locked : original?.locked);

  // ── ชิ้นส่วนเนื้อหา ──
  const loadingView = !current ? <div className="text-sm text-[#6B6B66]">ยังไม่มีไฟล์ในงานนี้</div>
    : state.phase === "download" || state.phase === "convert" || state.phase === "idle" ? (
      <div className="w-full max-w-md space-y-2 px-4">
        <UploadProgress label={state.phase === "download" ? "กำลังโหลดไฟล์จาก Drive" : state.phase === "convert" ? state.step : "เตรียมเปิดไฟล์"}
          name={current.file_name} size={current.size_bytes ?? undefined} pct={state.phase === "idle" ? 0 : state.pct} onCancel={cancel} />
        <p className="text-center text-[12px] text-[#6B6B66]">แปลงในเครื่องนี้ ไม่ส่งไฟล์ไปที่อื่น · ไฟล์ใหญ่/EPS ครั้งแรกอาจนานหน่อย</p>
      </div>
    ) : state.phase === "error" || (page && !scene) ? (
      <div className="w-full max-w-lg space-y-3 overflow-y-auto p-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          <div className="font-medium"><Icon name="alert-triangle" /> เปิดไฟล์แบบอ่านโครงสร้างไม่ได้</div>
          <div className="mt-0.5">{state.phase === "error" ? state.message : "วาดไฟล์นี้บนผ้าใบไม่สำเร็จ"}</div>
          <button type="button" className="mt-1 text-[12px] underline" onClick={() => void reopen()}>ลองใหม่</button>
        </div>
        <div className="bg-white shadow-md">
          <VectorImage key={current.id} eager alt={current.file_name} className="block w-full" srcs={[vectorThumbUrl(file.id, 1600, current.id)]}
            fallback={<div className="p-8 text-sm text-slate-500">ยังไม่มีภาพตัวอย่างจาก Drive — ลองรีเฟรชอีกครู่ หรือเปิดใน Drive</div>} />
        </div>
        <p className="text-center text-[12px] text-[#6B6B66]">ด้านบนคือภาพตัวอย่างจาก Google Drive (ดูอย่างเดียว)</p>
      </div>
    ) : null;

  // PDF ที่เป็นรูปภาพ → แปลงรูปเป็นเส้น: เลือกรูปที่ใหญ่สุดในหน้านี้แล้วเปิดแผง Trace
  const rasterIssue = doc?.issues.find((i) => i.code === "pdf-raster" || i.code === "pdf-images") ?? null;
  const traceBiggest = () => {
    if (!scene || !page) return;
    const ids: string[] = [];
    const walk = (n: typeof page.tree) => { if (n.type === "image") ids.push(n.vid); for (const k of n.children ?? []) walk(k); };
    walk(page.tree);
    let best: string | null = null, area = -1;
    for (const v of ids) { const b = scene.boxOfMany([v]); const a = b && Number.isFinite(b[0]) && Number.isFinite(b[2]) ? (b[2] - b[0]) * (b[3] - b[1]) : 0; if (a > area) { area = a; best = v; } }
    if (best) { setSelection([best]); void trace.openFor(best, null); } else toast.info("หน้านี้ไม่มีรูปให้แปลง — ลองเปลี่ยนหน้า");
  };
  const canTrace = canEdit && !file?.deleted_at && !!rasterIssue;

  const issuesPanel = doc ? (
    <ImportIssues doc={doc} missingFontCount={unresolved.size} resolvedFontCount={notInLibrary.length - unresolved.size}
      actions={{ onFixFonts: notInLibrary.length ? () => setFontModal({ focus: null }) : undefined, onDxfSettings: doc.dxf ? () => setDxfModal(true) : undefined, showGaps, onToggleGaps: () => setShowGaps((v) => !v), onTraceImage: canTrace ? traceBiggest : undefined }} />
  ) : null;

  const warningPill = (() => {
    if (file.deleted_at) return (
      <Pill tone="danger" text="ไฟล์นี้อยู่ในถังขยะ" action={canEdit ? { label: "กู้คืน", onClick: restore } : undefined} />
    );
    if (!issueCount || !doc) return null;
    const rasterFirst = !!rasterIssue && (rasterIssue.code === "pdf-raster" || !unresolved.size);
    const first = rasterFirst ? rasterIssue!.title : unresolved.size ? `ฟอนต์หาย ${unresolved.size} ตัว — ข้อความอาจไม่ตรงต้นฉบับ` : issueList[0]?.title ?? "";
    return (
      <Popover align="left" panelClassName="w-[340px] p-3" trigger={(toggle) => (
        <Pill tone="warn" text={issueCount > 1 ? `${first} · อีก ${issueCount - 1} เรื่อง` : first} onClick={toggle}
          action={rasterFirst && canTrace ? { label: "แปลงรูปเป็นเส้น", onClick: traceBiggest } : unresolved.size ? { label: "แก้ไข", onClick: () => setFontModal({ focus: null }) } : { label: "ดู", onClick: toggle }} />
      )}>
        {() => <div className="text-[13px]"><div className={`mb-1.5 ${H3}`}>แจ้งเตือนในไฟล์</div>{issuesPanel}</div>}
      </Popover>
    );
  })();

  // ไฟล์หลายอาร์ตบอร์ด/หลายหน้า → แถบสลับเหนือผ้าใบ (เดิมซ่อนอยู่ในแท็บ "หน้า" + เมนูมุมมอง จนเจ้าของนึกว่าเปิดมาหน้าเดียว · 2026-12-10)
  const abList = scene?.artboards ?? [];
  const abN = abList.length;
  const abCur = Math.min(pageIdx, Math.max(abN - 1, 0));
  const artboardBar = abN > 1 ? (
    <div className="flex shrink-0 items-center gap-1 border-b border-[#E6E5E1] bg-white px-2 py-1" aria-label="อาร์ตบอร์ด">
      <button type="button" disabled={abCur <= 0} onClick={() => pickPage(abCur - 1)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#1C1C1B] hover:bg-[#F6F6F4] disabled:opacity-30" aria-label="อาร์ตบอร์ดก่อนหน้า"><span className="inline-flex rotate-180"><Icon name="chevron-right" /></span></button>
      <div className="min-w-0 flex-1">
        <ScrollTabs items={abList.map((a, i) => ({ key: String(i), label: artboardLabel(i, a.name), title: `${lenShort((a.box[2] - a.box[0]) * scene!.mmPerUnit, unit)} × ${lenShort((a.box[3] - a.box[1]) * scene!.mmPerUnit, unit)} ${unitLabel(unit)} · ดับเบิลคลิกป้ายบนผ้าใบ = ซูมพอดี` }))} activeKey={String(abCur)} onChange={(k) => pickPage(Number(k))} />
      </div>
      <button type="button" onClick={() => canvasApi.current?.fit()} className="shrink-0 rounded-md px-1.5 text-[11px] text-[#2B55C8] hover:bg-[#F6F6F4]" title="ซูมให้เห็นทุกอาร์ตบอร์ด">ดูทั้งหมด</button>
      <span className="shrink-0 text-[11px] tabular-nums text-[#8A8984]">{abCur + 1}/{abN}</span>
      <button type="button" disabled={abCur >= abN - 1} onClick={() => pickPage(abCur + 1)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#1C1C1B] hover:bg-[#F6F6F4] disabled:opacity-30" aria-label="อาร์ตบอร์ดถัดไป"><Icon name="chevron-right" /></button>
    </div>
  ) : null;
  const canvasEl = (
    <div className="flex min-h-0 flex-1 flex-col">
    {artboardBar}
    <div className="relative min-h-0 flex-1 overflow-hidden overscroll-none" style={bgStyle} {...(canEdit && !file?.deleted_at ? placeDrop.zone("canvas") : {})}
      onPointerDownCapture={(e) => {
        // กำลังพิมพ์ข้อความ + คลิกนอกกล่อง = จบการพิมพ์ (คลิกนั้นไม่ทำอย่างอื่น)
        if (textEditRef.current && !(e.target as HTMLElement).closest("textarea")) { e.stopPropagation(); e.preventDefault(); finishText(); afterDraw(); }
      }}>
      <input ref={placeInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; placeFiles(fs); }} />
      {placeDrop.over === "canvas" && <div className="pointer-events-none absolute inset-2 z-20 rounded-xl border-2 border-dashed border-[#2B55C8] bg-[#2B55C8]/5" />}
      {textEdit && scene && textView && (
        <CanvasTextEditor edit={textEdit} view={textView} mmPerUnit={scene.mmPerUnit} famCss={fontOpts.famCss}
          onText={(text) => setTextEdit((t) => (t ? { ...t, spec: { ...t.spec, text } } : t))} onDone={() => { finishText(); afterDraw(); }} />
      )}
      {scene ? (
        <VectorCanvas ref={canvasApi} scene={scene} rev={rev} selection={selection} hover={hover} tool={tool} isolate={isolate} wheelMode={wheelMode} snap={snapOn} rulers={rulersOn} unit={unit} onArtboard={canEdit && !file?.deleted_at ? (b) => edit.resizeArtboard(b) : undefined} onCorner={canEdit && !file?.deleted_at ? (vid, r, key) => { const el = scene?.node(vid)?.el; if (!scene || !el) return; edit.setCornerMm([vid], Math.round(r * scene.mmPerUnit * matScale(scene.ctm(el)) * 100) / 100, key); } : undefined} guides={guides} onGuides={setGuides}
          darkBg={bgDark} pageFill={pageFollow && bgSolid ? bgSolid : undefined} phone={phone} pageLabel={doc && doc.pages.length === 1 ? doc.pages[0].name || "อาร์ตบอร์ด 1" : undefined} onArtboardPick={setPageIdx} onArtboardMove={canEdit && !file?.deleted_at ? abActions.moveBy : undefined} markers={markers}
          onSelect={(vids, mode) => setSelection((s) => mode === "set" ? vids : mode === "add" ? [...new Set([...s, ...vids])] : vids.reduce((acc, v) => (acc.includes(v) ? acc.filter((x) => x !== v) : [...acc, v]), s))}
          onHover={setHover}
          onMoveCommit={canEdit ? (vids, dx, dy) => translate(vids, dx, dy) : undefined}
          onDraw={canEdit ? (shape, a, b) => { edit.drawShape(shape, a, b, drawLook.sides ?? 6); afterDraw(); } : undefined} polySides={drawLook.sides ?? 6}
          onEyedrop={canEdit ? (i, o) => style.eyedrop(i, o) : undefined}
          pathEdit={pathEdit} nodeSel={nodeSel} onNodeSel={onNodeSel}
          onPathDrag={(vid, subs, what) => paths.commitDrag(vid, subs, what)}
          onAnchorClick={(vid, at, key, alt) => { if (key && alt) paths.toggleNodeSmooth(vid, [key]); else if (key) { if (paths.deleteNodes(vid, [key])) setNodeSel([]); } else { const k = paths.addNodeAt(vid, at.x, at.y); if (k) setNodeSel([k]); } }}
          onScissors={canEdit ? (i, at) => { const v = scene?.items[i]?.vid; if (v) paths.scissorsAt(v, at.x, at.y); } : undefined}
          onKnife={canEdit ? (pts) => { void paths.knife(pts); } : undefined}
          overlay={canEdit ? (trace.overlay ?? (tool === "shapeBuilder" && sbState ? sbState.pieces.map((d) => ({ color: "#2B55C8", d })) : tools.preview)) : null}
          onShapeBuild={canEdit ? onShapeBuild : undefined}
          onImageOpen={canEdit && !file?.deleted_at ? (vid, at) => { void trace.openFor(vid, at); } : undefined}
          onItemContext={(vid, at) => {
            if (!vid || !scene) { ctxMenu.open(at, emptyMenuItems(menuCtx(selection)), { title: "ผ้าใบ" }); return; }
            const target = scene.pickTarget(vid, tool === "direct" ? "direct" : "group", isolate);
            if (target) { openObjectMenu(target, at); return; }
            const n = scene.node(vid);
            if (!n || n.type !== "image" || !canEdit || file?.deleted_at) return;
            setSelection([n.vid]);
            ctxMenu.open(at, [{ key: "trace", label: "แปลงเป็นเส้น…", icon: "wand", onSelect: () => { void trace.openFor(n.vid, { x: at.clientX, y: at.clientY }); } }], { title: n.name });
          }}
          onPen={(nodes, closed, cont) => { paths.penCommit(nodes, closed, cont); afterDraw(); }}
          onTextAt={canEdit && !file?.deleted_at ? onTextAt : undefined}
          onTransformCommit={canEdit && !file?.deleted_at ? (vids, m, kind) => edit.transformBy(vids, m, kind) : undefined}
          onLockedHit={onLockedHit}
          onIsolate={setIsolate}
          onZoomChange={setZoomPct}
          />
      ) : <div className="absolute inset-0 flex items-center justify-center">{loadingView}</div>}
      {warningPill && <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3"><div className="pointer-events-auto max-w-full">{warningPill}</div></div>}
      {handoff && canEdit && (
        <div className={`absolute inset-x-0 z-20 flex justify-center px-3 top-12`}>
          <div className="flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-[#C9D5F5] bg-[#F3F6FE] px-3 py-1.5 text-[12px] text-[#1D3E9A] shadow-sm">
            <Icon name="link" />
            <span>ส่งมาจาก “{handoff.label}” — แก้เสร็จกดบันทึก (Ctrl+S) เส้นจะกลับไปหน้าเดิมเอง</span>
            <a href={handoff.returnHref} target="_blank" rel="noreferrer" className="font-medium text-[#2B55C8] hover:underline">กลับไปหน้าเดิม ↗</a>
          </div>
        </div>
      )}
      {isolate && scene && (
        <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-[#C9D5F5] bg-white/95 px-3 py-1 text-[12px] shadow-sm">
          <Icon name="folder" /> กำลังแก้ในกลุ่ม “{scene.node(isolate)?.name}”
          <button type="button" className="text-[#2B55C8] hover:underline" onClick={() => setIsolate(null)}>ออก (Esc)</button>
        </div>
      )}
      {scene && !phone && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#E6E5E1] bg-white/95 px-1.5 py-1 text-[12px] text-[#1C1C1B] shadow-sm">
          <RoundBtn label={`ซูมออก (${shortcutLabel("view.zoomOut")})`} onClick={() => canvasApi.current?.zoomBy(1 / 1.25)}><Icon name="minus" /></RoundBtn>
          <Popover align="left" panelClassName="w-56 py-1" trigger={(toggle) => (
            <button type="button" onClick={toggle} className="h-7 min-w-[52px] rounded-full px-1.5 tabular-nums hover:bg-[#F6F6F4]" title="เลือกระดับซูม">{zoomPct >= 10 ? Math.round(zoomPct) : zoomPct.toFixed(1)}%</button>
          )}>
            {(close) => (
              <div className="text-[13px]">
                {ZOOM_PRESETS.map((z) => <MenuRow key={z} onClick={() => { canvasApi.current?.zoomToPct(z); close(); }} hint={z === 100 ? shortcutLabel("view.actual") : undefined}>{z}%</MenuRow>)}
                <MenuRow onClick={() => { canvasApi.current?.fit(); close(); }} hint={shortcutLabel("view.fit")}>พอดีจอ</MenuRow>
                <MenuRow disabled={!selBox} onClick={() => { if (selBox) canvasApi.current?.fitBox(selBox); close(); }} hint={shortcutLabel("view.fitSelection")}>ซูมไปที่ชิ้นที่เลือก</MenuRow>
                <div className="my-1 border-t border-[#EEEDE9]" />
                <div className={`px-3 py-1 ${H3}`}>ลูกกลิ้งเมาส์</div>
                <MenuRow checked={wheelMode === "zoom"} onClick={() => setWheelMode("zoom")}>ซูม (แบบ Illustrator)</MenuRow>
                <MenuRow checked={wheelMode === "pan"} onClick={() => setWheelMode("pan")}>เลื่อนภาพ (Ctrl+ลูกกลิ้ง = ซูม)</MenuRow>
                <div className="my-1 border-t border-[#EEEDE9]" />
                <div className={`px-3 py-1 ${H3}`}>หลังวาดเสร็จ</div>
                <MenuRow checked={keepTool} onClick={() => setKeepTool(!keepTool)}>คงเครื่องมือไว้หลังวาด</MenuRow>
                <MenuRow checked={snapOn} onClick={() => setSnapOn(!snapOn)} hint={shortcutLabel("view.snap")}>ดูดติด (Smart Guides)</MenuRow>
                <MenuRow checked={rulersOn} onClick={() => setRulersOn(!rulersOn)} hint={shortcutLabel("view.rulers")}>ไม้บรรทัด + เส้นไกด์</MenuRow>
                {(guides.x.length > 0 || guides.y.length > 0) && <MenuRow onClick={() => { clearGuides(); close(); }}>ลบเส้นไกด์ทั้งหมด ({guides.x.length + guides.y.length})</MenuRow>}
              </div>
            )}
          </Popover>
          <RoundBtn label={`ซูมเข้า (${shortcutLabel("view.zoomIn")})`} onClick={() => canvasApi.current?.zoomBy(1.25)}><Icon name="plus" /></RoundBtn>
          <button type="button" className="h-7 rounded-full px-2.5 hover:bg-[#F6F6F4]" onClick={() => canvasApi.current?.fit()} title={`พอดีจอ (${shortcutLabel("view.fit")})`}>พอดีจอ</button>
          <span className="mx-1 h-4 w-px bg-[#E6E5E1]" />
          <span className="pl-1 text-[11px] text-[#8A8984]">พื้นหลัง</span>
          {BG_LIST.map((b) => (
            <button key={b.key} type="button" title={b.label} aria-label={`พื้นหลัง${b.label}`} aria-pressed={bg === b.key} onClick={() => setBg(b.key)}
              className={`h-5 w-5 rounded-full border ${bg === b.key ? "ring-2 ring-[#2B55C8] ring-offset-1" : "border-[#CFCEC8]"}`} style={{ background: b.swatch }} />
          ))}
          <button type="button" title="สีที่เลือกเอง (คลิกขวาที่ว่างบนผ้าใบ = เปลี่ยนสี)" aria-label="พื้นหลังสีที่เลือกเอง" aria-pressed={bg === "custom"} onClick={() => setBg("custom")}
            className={`h-5 w-5 rounded-full border ${bg === "custom" ? "ring-2 ring-[#2B55C8] ring-offset-1" : "border-[#CFCEC8]"}`} style={{ background: bgCustom }} />
        </div>
      )}
      {scene && phone && (
        <div className="absolute right-3 top-14 z-10 flex flex-col gap-1.5">
          <RoundBtn big label="ซูมเข้า" onClick={() => canvasApi.current?.zoomBy(1.25)}><Icon name="plus" /></RoundBtn>
          <RoundBtn big label="ซูมออก" onClick={() => canvasApi.current?.zoomBy(1 / 1.25)}><Icon name="minus" /></RoundBtn>
          <button type="button" onClick={() => canvasApi.current?.fit()} className="h-10 w-10 rounded-full border border-[#E6E5E1] bg-white text-[11px] shadow-sm">พอดี</button>
        </div>
      )}
    </div>
    </div>
  );

  const layersPanel = scene ? (
    <StructureTree scene={scene} rev={rev} selection={selection} hover={hover} phone={phone} missingFonts={unresolved} readOnly={!canEdit}
      onFixFont={(f) => setFontModal({ focus: f })}
      onSelect={(vids, mode) => { setSelection((s) => (mode === "set" ? vids : vids.reduce((acc, v) => (acc.includes(v) ? acc.filter((x) => x !== v) : [...acc, v]), s))); if (vids.length) revealProps(); }}
      onHover={setHover}
      onSetFlag={(vids, flag, on) => setFlags(vids, flag, on)}
      onSolo={solo} onRename={rename} onMove={reorder}
      onContext={(vid, at, startRename) => {
        const top = (() => { let n = scene?.node(vid) ?? null; while (n?.parent && n.parent !== scene?.root && n.parent.type !== "artboard") n = n.parent; return n; })();
        const extra: ContextMenuItem[] = [
          { type: "divider", key: "ly-d" },
          ...(top && top.children.length ? [{ key: "selLayer", label: `เลือกทั้งเลเยอร์ "${top.name}"`, icon: "checks", onSelect: () => setSelection(top.children.filter((c) => !c.effLocked && !c.effHidden).map((c) => c.vid)) }] : []),
          ...(canEdit && !file?.deleted_at ? [{ key: "rename", label: "เปลี่ยนชื่อ", icon: "pencil", onSelect: startRename }] : []),
        ];
        openObjectMenu(vid, at, extra);
      }} />
  ) : <p className="px-3 py-4 text-[12px] text-[#8A8984]">{state.phase === "error" ? "ไม่มีโครงสร้าง (เปิดได้แค่ภาพตัวอย่าง)" : "กำลังอ่านโครงสร้าง…"}</p>;

  // หมวดตัวอักษร (แผงขวา): กำลังพิมพ์ → ใส่ให้ข้อความที่พิมพ์ · เลือกข้อความ → ใส่ให้ที่เลือก · ไม่เลือก → ค่าข้อความใหม่
  const selTexts = scene ? selection.filter((v) => scene.node(v)?.type === "text") : [];
  const charSpec: TextSpec = textEdit ? textEdit.spec : (selTexts.length ? style.readText(selTexts[0]) : null) ?? nextText;
  const characterBody = canEdit && !file?.deleted_at ? (
    <div className="space-y-1.5">
      <CharacterControls spec={charSpec} library={fontsApi.fonts} sample={charSpec.text}
        onChange={(p, mk) => {
          if (textEditRef.current) setTextEdit((t) => (t ? { ...t, spec: { ...t.spec, ...p } } : t));
          else if (selTexts.length) style.setTextProps(selTexts, p, mk);
          else setNextText((s) => ({ ...s, ...p }));
        }} />
    </div>
  ) : null;
  const characterHint = textEdit ? "กำลังพิมพ์ — ปรับแล้วเห็นทันที · Esc = เสร็จ" : selTexts.length ? `ใช้กับข้อความที่เลือก (${selTexts.length}) · ดับเบิลคลิกบนผ้าใบ = พิมพ์แก้` : "ค่าสำหรับข้อความใหม่ · กด T แล้วคลิก (ข้อความจุด) หรือลาก (กล่องข้อความ) บนผ้าใบ";
  const propsPanel = <PropSections artboard={artboardCtl} characterHint={characterHint} textActive={!!textEdit || tool === "text"} onDirect={canEdit && !file?.deleted_at ? () => setTool("direct") : undefined} scene={scene} selection={selection} missingFonts={unresolved} rev={rev} edit={canEdit && !file?.deleted_at ? edit : null}
    style={canEdit && !file?.deleted_at ? style : null}
    paths={canEdit && !file?.deleted_at ? paths : null} pathEdit={pathEdit} nodeSel={nodeSel} onNodeSel={setNodeSel} onEditText={(vid) => { const b = scene?.boxOfMany([vid]); if (b) onTextAt({ x: b[0], y: b[3] }, vid); }} characterBody={characterBody} onFindReplace={() => setFindOpen(true)} onOutline={canEdit && !file?.deleted_at ? outlineSel : undefined} drawLook={drawLook} onDrawLook={setDrawLook} onTraceImage={tools.selImage ? () => { void trace.openFor(tools.selImage!, null); } : undefined} tools={canEdit && !file?.deleted_at ? tools : null}
    unit={unit} onUnit={setUnit} defaultUnit={defaultUnit} onDefaultUnit={setDefaultUnit} />;

  // แผงอาร์ตบอร์ด: คลิก = ไปที่อาร์ตบอร์ด (ซูมพอดี) · ดับเบิลคลิกชื่อ = เปลี่ยนชื่อ · ↑↓ เรียง · ทำสำเนา · ลบ (ชิ้นงานอยู่ครบ + ย้อนกลับ) · + เพิ่ม
  const abEditable = canEdit && !file?.deleted_at && !!scene;
  const pagesPanel = (
    <div className="space-y-0.5 px-1.5">
      {abList.map((a, i) => (
        <div key={i} role="button" tabIndex={0} onClick={() => pickPage(i)} onKeyDown={(e) => { if (e.key === "Enter" && !abRename) pickPage(i); }}
          className={`group flex h-8 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-[13px] ${i === abCur ? "bg-[#EEF2FD] text-[#1D3E9A]" : "hover:bg-[#F6F6F4]"}`}>
          <span className="w-5 shrink-0 text-[11px] tabular-nums text-[#8A8984]">{i + 1}</span>
          {abRename === i ? (
            <input autoFocus defaultValue={a.name || artboardLabel(i, "")} aria-label="ชื่ออาร์ตบอร์ด" onClick={(e) => e.stopPropagation()}
              onBlur={(e) => { abActions.rename(i, e.currentTarget.value); setAbRename(null); }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setAbRename(null); }}
              className="h-6 min-w-0 flex-1 rounded border border-[#2B55C8] px-1 text-[12px] text-[#1C1C1B] outline-none" />
          ) : (
            <span className="min-w-0 flex-1 truncate" onDoubleClick={(e) => { if (!abEditable) return; e.stopPropagation(); setAbRename(i); }} title={abEditable ? "ดับเบิลคลิก = เปลี่ยนชื่อ" : undefined}>{artboardLabel(i, a.name)}</span>
          )}
          <span className="shrink-0 text-[11px] tabular-nums text-[#A8A7A1] group-hover:hidden">{lenShort((a.box[2] - a.box[0]) * scene!.mmPerUnit, unit)}×{lenShort((a.box[3] - a.box[1]) * scene!.mmPerUnit, unit)}</span>
          {abEditable && (
            <span className="hidden shrink-0 items-center group-hover:flex" onClick={(e) => e.stopPropagation()}>
              {abN > 1 && <button type="button" disabled={i === 0} onClick={() => abActions.reorder(i, -1)} className="flex h-6 w-6 items-center justify-center rounded text-[#6B6B66] hover:bg-white disabled:opacity-30" title="เลื่อนขึ้น (ลำดับหน้า)" aria-label="เลื่อนขึ้น"><Icon name="chevron-up" /></button>}
              {abN > 1 && <button type="button" disabled={i === abN - 1} onClick={() => abActions.reorder(i, 1)} className="flex h-6 w-6 items-center justify-center rounded text-[#6B6B66] hover:bg-white disabled:opacity-30" title="เลื่อนลง (ลำดับหน้า)" aria-label="เลื่อนลง"><Icon name="chevron-down" /></button>}
              <button type="button" onClick={() => setAbRename(i)} className="flex h-6 w-6 items-center justify-center rounded text-[#6B6B66] hover:bg-white" title="เปลี่ยนชื่อ" aria-label="เปลี่ยนชื่อ"><Icon name="edit" /></button>
              <button type="button" onClick={() => abActions.duplicate(i)} className="flex h-6 w-6 items-center justify-center rounded text-[#6B6B66] hover:bg-white" title="ทำสำเนา (พร้อมชิ้นงานในกรอบ)" aria-label="ทำสำเนาอาร์ตบอร์ด"><Icon name="copy" /></button>
              {abN > 1 && <button type="button" onClick={() => abActions.remove(i)} className="flex h-6 w-6 items-center justify-center rounded text-[#6B6B66] hover:bg-white hover:text-[#C92A2A]" title="ลบอาร์ตบอร์ด (ชิ้นงานยังอยู่ · ย้อนกลับได้)" aria-label="ลบอาร์ตบอร์ด"><Icon name="trash" /></button>}
            </span>
          )}
        </div>
      ))}
      {abEditable && <button type="button" onClick={abActions.add} className="flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-left text-[12px] text-[#2B55C8] hover:bg-[#F6F6F4]"><Icon name="plus" />เพิ่มอาร์ตบอร์ด</button>}
      {abN > 1 && <p className="px-2 pt-1 text-[11px] leading-snug text-[#8A8984]">Shift+O ลากในกรอบ = ย้าย (ชิ้นงานย้ายตาม) · ลากจุดขอบ = ปรับขนาด · บันทึกเป็น PDF อาร์ตบอร์ดละหน้า</p>}
      {!doc && <p className="px-2 py-1 text-[12px] text-[#8A8984]">รอเปิดไฟล์…</p>}
    </div>
  );

  const imagesPanel = doc && urls && doc.images.length > 0 ? (
    <div className="px-3">
      <EmbeddedImages images={doc.images} urls={urls} fileId={file.id} fileName={file.name} canSave={canEdit && !file.deleted_at}
        selectedImageId={selNode?.imageId ?? null}
        onSelect={(imgId) => {
          if (scene?.multiArtboard && page) { const v = findByImage(page.tree, imgId); if (v) setSelection([v]); return; }
          const pi = doc.pages.findIndex((p) => findByImage(p.tree, imgId));
          if (pi < 0) return;
          const vid = findByImage(doc.pages[pi].tree, imgId);
          if (pi !== pageIdx) pickPage(pi);
          if (vid) setTimeout(() => setSelection([vid]), 0);
        }} />
    </div>
  ) : <p className="px-3 py-1 text-[12px] text-[#8A8984]">{doc ? "ไฟล์นี้ไม่มีรูปฝัง" : "รอเปิดไฟล์…"}</p>;

  const infoPanel = (
    <div className="space-y-3 px-3 text-[13px]">
      {doc && <FileSummary doc={doc} pageIndex={pageIdx} />}
      {doc?.dxf && <button type="button" className="text-[12px] text-[#2B55C8] hover:underline" onClick={() => setDxfModal(true)}><Icon name="ruler" /> หน่วย/ระยะเชื่อมเส้น DXF</button>}
      <dl className="grid grid-cols-[84px_1fr] gap-x-2 gap-y-1">
        <dt className="text-[#8A8984]">ชนิด</dt><dd>{VECTOR_KIND_LABEL[file.file_kind]}</dd>
        <dt className="text-[#8A8984]">ใบสั่งขาย</dt><dd>{file.order_no ?? "—"}</dd>
        <dt className="text-[#8A8984]">ลูกค้า</dt><dd>{file.customer_name ?? "—"}</dd>
        <dt className="text-[#8A8984]">แบรนด์</dt><dd>{file.brand_name ?? "—"}</dd>
        <dt className="text-[#8A8984]">Design sheet</dt><dd>{file.design_sheet_code ? `${file.design_sheet_code} · ${file.design_sheet_name ?? ""}` : "—"}</dd>
        <dt className="text-[#8A8984]">SKU</dt><dd>{file.sku_code ?? "—"}</dd>
        <dt className="text-[#8A8984]">แท็ก</dt>
        <dd className="flex flex-wrap gap-1">{file.tags?.length ? file.tags.map((t) => <span key={t} className="rounded bg-[#F1F0EC] px-1.5 text-xs">{t}</span>) : "—"}</dd>
        {file.note && <><dt className="text-[#8A8984]">โน้ต</dt><dd className="whitespace-pre-wrap">{file.note}</dd></>}
      </dl>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
        {canEdit && !file.deleted_at && <button type="button" className="text-[#2B55C8] hover:underline" onClick={() => setEditOpen(true)}><Icon name="pencil" /> แก้ข้อมูล</button>}
        <a href="/design/vector/fonts" className="text-[#2B55C8] hover:underline"><Icon name="typography" /> คลังฟอนต์</a>
        {canExport && file.drive_folder_url && <a href={file.drive_folder_url} target="_blank" rel="noreferrer" className="text-[#2B55C8] hover:underline"><Icon name="folder" /> โฟลเดอร์ Drive</a>}
      </div>
      {canEdit && !file.deleted_at && <button type="button" onClick={() => void trash()} className="text-[12px] text-red-600 hover:underline"><Icon name="trash" /> ย้ายไปถังขยะ</button>}
      {file.deleted_at && canEdit && <button type="button" onClick={restore} className="rounded-md border border-[#E6E5E1] px-2.5 py-1 text-[12px]"><Icon name="arrow-back-up" /> กู้คืนจากถังขยะ</button>}
    </div>
  );

  const versionList = (onPick?: () => void) => (
    <ul className="space-y-1">
      {versions.map((v) => (
        <li key={v.id}>
          <button type="button" onClick={() => { pickVersion(v.id); onPick?.(); }}
            className={`w-full rounded-md border px-2 text-left text-[13px] ${phone ? "py-2.5" : "py-1.5"} ${current?.id === v.id ? "border-[#2B55C8] bg-[#EEF2FD]" : "border-[#E6E5E1] hover:bg-[#F6F6F4]"}`}>
            <div className="flex items-center gap-1.5">
              <span className="font-medium">{KIND_TH[v.kind]}{v.kind !== "original" ? ` ${v.version_no}` : ""}</span>
              {v.locked && <span className="rounded bg-[#1C1C1B] px-1 text-[10px] text-white" title="ล็อกใน Drive — แก้ทับไม่ได้">ล็อก</span>}
              <span className="ml-auto text-xs text-[#8A8984]">{fmtBytes(v.size_bytes)}</span>
            </div>
            <div className="truncate text-xs text-[#8A8984]">{v.kind === "export" ? `${v.file_name} · ` : ""}{formatDateTime(v.created_at)}{v.created_by_name ? ` · ${v.created_by_name}` : ""}</div>
          </button>
          {canExport && v.drive_url && current?.id === v.id && (
            <a href={v.drive_url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 px-2 text-xs text-[#2B55C8] hover:underline"><Icon name="external-link" /> เปิดไฟล์นี้ใน Drive</a>
          )}
        </li>
      ))}
    </ul>
  );
  const versionsPanel = <div className="px-3">{versionList()}</div>;

  const exportMenu = (close: () => void) => (
    <div className="text-[13px]">
      {current?.drive_url && <MenuRow href={current.drive_url} onClick={close}>เปิดไฟล์ที่ดูอยู่ใน Drive</MenuRow>}
      {file.drive_folder_url && <MenuRow href={file.drive_folder_url} onClick={close}>เปิดโฟลเดอร์งานใน Drive</MenuRow>}
      {doc && doc.images.length > 0 && <MenuRow onClick={() => { if (phone) setMTab("info"); else setLayout(openPanel(layout, "images")); close(); }}>รูปที่ฝังในไฟล์ ({doc.images.length})</MenuRow>}
      <div className="my-1 border-t border-[#EEEDE9]" />
      {page && selection.length > 0 && <MenuRow hint={shortcutLabel("edit.copyPng")} onClick={() => { close(); copySelPng(); }}>คัดลอก PNG ชิ้นที่เลือก (พื้นใส)</MenuRow>}
      {canEdit && !file?.deleted_at && scene && <MenuRow onClick={() => { close(); placeInput.current?.click(); }}>วางรูปลงงาน… (หรือลากรูป/Ctrl+V บนผ้าใบ)</MenuRow>}
      {page && <MenuRow onClick={() => { close(); setExportOpen(true); }}>ส่งออกไฟล์… (PNG · SVG · PDF)</MenuRow>}
      {page && <MenuRow onClick={() => { close(); setApprovalOpen(true); }}>ส่งให้ลูกค้าตรวจ / อนุมัติ…</MenuRow>}
      <MenuRow onClick={() => { close(); setActivityOpen(true); }}>คอมเมนต์ · ประวัติไฟล์…</MenuRow>
      {!page && <div className="px-3 py-1.5 text-[12px] text-[#8A8984]">เปิดไฟล์เสร็จแล้วถึงจะส่งออกได้</div>}
    </div>
  );

  const statusText = dirty ? "แก้แล้ว · ยังไม่บันทึก" : "ล่าสุดแล้ว";
  const statusTitle = dirty ? `ยังไม่ได้บันทึก (ไม่มีบันทึกอัตโนมัติ) · กด "บันทึก" หรือ Ctrl+S เพื่อเก็บเป็นเวอร์ชันใหม่ใน Drive · ล่าสุด: ${history.undoLabel ?? ""}` : "ยังไม่ได้แก้อะไร";

  // ══════════ มือถือ ══════════
  if (phone) {
    return (
      <div className="fixed inset-0 z-40 flex flex-col overflow-hidden overscroll-none bg-[#F6F6F4]">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[#E6E5E1] bg-white px-2">
          <a href={backHref} onClick={onBack} className="flex h-10 w-10 items-center justify-center rounded-full text-[18px] text-[#1C1C1B] hover:bg-[#F6F6F4]" aria-label="ย้อนกลับ"><Icon name="arrow-left" /></a>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold text-[#1C1C1B]">{file.name}</div>
            <div className="truncate text-[11px] text-[#8A8984]">{[lockedOriginal ? "ต้นฉบับล็อก" : null, current ? versionTag(current) : null, dirty ? "ยังไม่บันทึก" : null].filter(Boolean).join(" · ")}</div>
          </div>
          <RoundBtn big label="ย้อนกลับ" disabled={!history.canUndo} onClick={undo}><Icon name="arrow-back-up" /></RoundBtn>
          <Popover align="right" panelClassName="w-56 py-1" trigger={(toggle) => (
            <button type="button" onClick={toggle} className="flex h-10 w-10 items-center justify-center rounded-full text-[18px] hover:bg-[#F6F6F4]" aria-label="เมนูเพิ่มเติม">⋯</button>
          )}>
            {(close) => (
              <div className="text-[14px]">
                <MenuRow disabled={!history.canRedo} onClick={() => { redo(); close(); }}>ทำซ้ำ</MenuRow>
                {canEdit && !file.deleted_at && <MenuRow onClick={() => { setEditOpen(true); close(); }}>แก้ข้อมูลงาน</MenuRow>}
                {abN > 1 && abList.map((a, i) => <MenuRow key={i} checked={i === abCur} onClick={() => { pickPage(i); close(); }}>{artboardLabel(i, a.name)}</MenuRow>)}
                <div className="my-1 border-t border-[#EEEDE9]" />
                {BG_LIST.map((b) => <MenuRow key={b.key} checked={bg === b.key} onClick={() => setBg(b.key)}>พื้นหลัง{b.label}</MenuRow>)}
                <MenuRow checked={bg === "custom"} onClick={() => setBg("custom")}>พื้นหลังสีที่เลือกเอง</MenuRow>
                <MenuRow checked={pageFollow} onClick={() => setPageFollow(!pageFollow)}>อาร์ตบอร์ดใช้สีพื้นหลัง</MenuRow>
                {canEdit && !file.deleted_at && <><div className="my-1 border-t border-[#EEEDE9]" /><MenuRow danger onClick={() => { void trash(); close(); }}>ย้ายไปถังขยะ</MenuRow></>}
              </div>
            )}
          </Popover>
        </header>
        {canvasEl}
        <div className="flex shrink-0 flex-col rounded-t-2xl border-t border-[#E6E5E1] bg-white shadow-[0_-4px_16px_rgba(0,0,0,.06)] transition-[height] duration-200" style={{ height: sheetTall ? 560 : 380, maxHeight: "70dvh" }}>
          <button type="button" className="flex h-5 shrink-0 items-center justify-center" onClick={() => setSheetTall((t) => !t)} aria-label={sheetTall ? "ย่อแผ่นล่าง" : "ขยายแผ่นล่าง"}>
            <span className="h-1 w-10 rounded-full bg-[#CFCEC8]" />
          </button>
          <div className="flex shrink-0 gap-1 border-b border-[#EEEDE9] px-3" role="tablist">
            {([["layers", "เลเยอร์"], ["info", "ข้อมูล"], ["versions", "เวอร์ชัน"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={mTab === k} onClick={() => setMTab(k)}
                className={`h-10 flex-1 border-b-2 text-[14px] ${mTab === k ? "border-[#1C1C1B] font-semibold text-[#1C1C1B]" : "border-transparent text-[#8A8984]"}`}>
                {l}{k === "layers" && page ? <span className="ml-1 text-[11px] font-normal text-[#A8A7A1]">{page.objects.toLocaleString()}</span> : null}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {mTab === "layers" ? layersPanel : mTab === "info" ? (
              <div className="space-y-4 py-3">
                {selection.length > 0 && <section><div className={`mb-1 px-3 ${H3}`}>ชิ้นที่เลือก</div>{propsPanel}</section>}
                {issuesPanel && <section className="px-3"><div className={`mb-1 ${H3}`}>แจ้งเตือน</div>{issuesPanel}</section>}
                {doc && doc.images.length > 0 && <section><div className={`mb-1 px-3 ${H3}`}>รูปฝัง ({doc.images.length})</div>{imagesPanel}</section>}
                {infoPanel}
              </div>
            ) : <div className="py-3">{versionsPanel}</div>}
          </div>
          <div className="flex shrink-0 gap-2 border-t border-[#EEEDE9] p-2 pb-[max(8px,env(safe-area-inset-bottom))]">
            {canExport ? (
              <Popover align="left" panelClassName="w-64 py-1" trigger={(toggle) => (
                <button type="button" onClick={toggle} className="h-11 w-full rounded-lg border border-[#E6E5E1] text-[14px]">ส่งออก</button>
              )}>{exportMenu}</Popover>
            ) : <span className="flex-1" />}
            {canEdit && !file.deleted_at && <button type="button" onClick={() => setUploadOpen(true)} className="h-11 flex-1 rounded-lg bg-[#1C1C1B] text-[14px] font-medium text-white">อัปเวอร์ชันใหม่</button>}
          </div>
        </div>
        {modals()}
      </div>
    );
  }

  // ══════════ PC ══════════
  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden overscroll-none bg-[#F6F6F4] text-[#1C1C1B]">
      {/* หัว */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[#E6E5E1] bg-white px-3">
        <a href={backHref} onClick={onBack} className="flex h-8 w-8 items-center justify-center rounded-md text-[16px] hover:bg-[#F6F6F4]" title="ย้อนกลับ" aria-label="ย้อนกลับ"><Icon name="arrow-left" /></a>
        <div className="min-w-0 max-w-[34vw] truncate text-[14px] font-semibold" title={file.name}>{file.name}</div>
        {lockedOriginal && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F1F0EC] px-2 py-0.5 text-[11px] text-[#4A4A46]" title="ต้นฉบับล็อกใน Drive — แก้ทับไม่ได้ ทุกการแก้จะเป็นเวอร์ชันใหม่"><Icon name="lock" /> ต้นฉบับล็อก</span>}
        {file.deleted_at && <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[11px] text-red-700">อยู่ในถังขยะ</span>}
        <Popover align="left" panelClassName="w-80 p-2" trigger={(toggle) => (
          <button type="button" onClick={toggle} className="h-7 shrink-0 rounded-md border border-[#E6E5E1] px-2 text-[12px] hover:bg-[#F6F6F4]">{current ? `${versionTag(current)} · ${dayLabel(current.created_at)}` : "ไม่มีเวอร์ชัน"} ▾</button>
        )}>{(close) => versionList(close)}</Popover>
        <Popover align="left" panelClassName="w-60 py-1" trigger={(toggle) => (
          <button type="button" onClick={toggle} className="h-7 shrink-0 rounded-md px-2 text-[12px] text-[#4A4A46] hover:bg-[#F6F6F4]">หน้าต่าง ▾</button>
        )}>{(close) => <WindowMenuItems layout={layout} setLayout={setLayout} close={close} />}</Popover>
        <div className="ml-1 flex items-center gap-0.5">
          <RoundBtn label={history.canUndo ? `ย้อนกลับ: ${history.undoLabel} (Ctrl+Z)` : "ย้อนกลับ (Ctrl+Z)"} disabled={!history.canUndo} onClick={undo}><Icon name="arrow-back-up" /></RoundBtn>
          <RoundBtn label={history.canRedo ? `ทำซ้ำ: ${history.redoLabel} (Ctrl+Shift+Z)` : "ทำซ้ำ (Ctrl+Shift+Z)"} disabled={!history.canRedo} onClick={redo}><Icon name="arrow-forward-up" /></RoundBtn>
        </div>
        <span className="flex-1" />
        {!file.deleted_at && (() => {
          const js = readVectorJobStatus(file);
          const chip = js ? <ToneChip tone={VECTOR_JOB_STATUS_INFO[js].tone} dot>{VECTOR_JOB_STATUS_INFO[js].label}</ToneChip> : <ToneChip tone="neutral">ยังไม่ตั้งสถานะ</ToneChip>;
          return canEdit ? (
            <Popover align="right" panelClassName="w-52 py-1" trigger={(toggle) => (
              <button type="button" onClick={toggle} className="inline-flex items-center rounded-full hover:opacity-80" title="สถานะงานของไฟล์นี้ (กล่องใบสั่งขายเห็นด้วย)">{chip}</button>
            )}>
              {(close) => (
                <div className="text-[13px]">
                  {VECTOR_JOB_STATUSES.map((st) => <MenuRow key={st} checked={js === st} onClick={() => { close(); void setJob(st); }}>{VECTOR_JOB_STATUS_INFO[st].label}</MenuRow>)}
                  {js && <MenuRow onClick={() => { close(); void setJob(null); }}>ล้างสถานะ</MenuRow>}
                </div>
              )}
            </Popover>
          ) : chip;
        })()}
        {canEdit && !file.deleted_at && (
          <span className="relative inline-flex">
            <SaveButton onSave={() => saveVersion()} saving={saving} disabled={!dirty} label="บันทึก" size="sm" variant={dirty ? "primary" : "subtle"} title={dirty ? "บันทึกเป็นเวอร์ชันใหม่ใน Drive (Ctrl+S) — ต้นฉบับไม่ถูกแตะ" : "ยังไม่มีอะไรให้บันทึก"} />
            {dirty && <span className="pointer-events-none absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#E8590C]" aria-label="มีงานที่ยังไม่บันทึก" />}
          </span>
        )}
        <span className={`inline-flex items-center gap-1.5 text-[12px] ${dirty ? "text-[#8A5A00]" : "text-[#6B6B66]"}`} title={statusTitle}>
          <span className={`h-1.5 w-1.5 rounded-full ${dirty ? "bg-[#D68A00]" : "bg-[#3C8A4A]"}`} />{statusText}
        </span>
        {canExport && (
          <Popover align="right" panelClassName="w-64 py-1" trigger={(toggle) => (
            <button type="button" onClick={toggle} className="h-8 rounded-md border border-[#E6E5E1] px-3 text-[13px] hover:bg-[#F6F6F4]">ส่งออก</button>
          )}>{exportMenu}</Popover>
        )}
        {canEdit && !file.deleted_at && <button type="button" onClick={() => setUploadOpen(true)} className="h-8 rounded-md bg-[#1C1C1B] px-3 text-[13px] font-medium text-white hover:bg-black">อัปเวอร์ชันใหม่</button>}
      </header>

      <div ref={dockSplit.containerRef} className="flex min-h-0 flex-1">
        {/* แถบเครื่องมือ (ทะเบียนกลาง lib/vector-editor/registry) */}
        <ToolRail tool={tool} onHelp={() => setHelpOpen(true)} onTool={onToolPick} locked={toolLock} onLock={(id) => { setToolLock((l) => (l === id ? null : id)); toast.info(toolLock === id ? "ปลดล็อกเครื่องมือ" : "ล็อกเครื่องมือค้างไว้ — วาดเสร็จไม่กลับไปเครื่องมือเลือก (ดับเบิลคลิกอีกครั้ง = ปลด)"); }} />

        {canvasEl}

        <EditorDock layout={layout} setLayout={setLayout} split={dockSplit} panels={{
          layers: { content: layersPanel, grow: true, badge: page ? page.objects.toLocaleString() : undefined },
          props: { content: propsPanel, badge: selection.length > 1 ? selection.length.toLocaleString() : undefined },
          info: { content: infoPanel },
          versions: { content: versionsPanel, badge: versions.length },
          history: { content: <HistoryPanel history={history} marks={savedOf?.marks} canSave={canEdit && !file.deleted_at} saving={saving} onSaveVersion={(n) => void saveVersion(n)} />, badge: history.depth || undefined },
          pages: { content: pagesPanel, badge: abN || undefined },
          images: { content: imagesPanel, badge: doc?.images.length || undefined },
        }} />
      </div>

      {/* แถบล่าง */}
      <footer className="flex h-[30px] shrink-0 items-center gap-4 border-t border-[#E6E5E1] bg-white px-3 text-[11px] text-[#6B6B66]">
        {pageMm && <span className="tabular-nums">{lenShort(pageMm.w, unit)} × {lenShort(pageMm.h, unit)} {unitLabel(unit)}</span>}
        {page && <span className="tabular-nums">{page.objects.toLocaleString()} ชิ้น · {page.nodes.toLocaleString()} จุด</span>}
        {abN > 1 && <span>อาร์ตบอร์ด {abCur + 1}/{abN}</span>}
        {doc && <span>เปิดใน {(doc.ms / 1000).toFixed(1)} วิ</span>}
        {selection.length > 0 && <span className="text-[#2B55C8]">เลือก {selection.length.toLocaleString()} ชิ้น</span>}
        <span className="flex-1" />
        <span>{tr("หน่วย", "Unit")}: {unitLabel(unit)}</span>
      </footer>
      {modals()}
    </div>
  );

  function modals() {
    return (
      <>
        <ImageTracePanel t={trace} phone={phone} />
        {ctxMenu.element}
        {file && <FileActivityModal open={activityOpen} phone={phone} onClose={() => setActivityOpen(false)} fileId={file.id} fileName={file.name} />}
        {file && <ApprovalModal open={approvalOpen} phone={phone} onClose={() => setApprovalOpen(false)} fileId={file.id} fileName={file.name} versionId={current?.id ?? null} canEdit={canEdit && !file.deleted_at} makeMockup={makeMockup}
          onChanged={() => { void getVectorFile(file.id).then(setFile).catch(() => {}); }} />}
        <FindReplaceModal open={findOpen} phone={phone} onClose={() => setFindOpen(false)} onRun={style.findReplace} />
        {doc && notInLibrary.length > 0 && (
          <MissingFontModal open={!!fontModal} onClose={() => setFontModal(null)} phone={phone} missing={notInLibrary} fontMap={fontMap}
            library={fontsApi.fonts} canUpload={fontsApi.can.edit} onFontAdded={fontsApi.upsert} onSave={saveFontMap} focusFont={fontModal?.focus ?? null} />
        )}
        {page && exportOpen && (
          <VectorExportDialog open onClose={() => setExportOpen(false)} fileId={file!.id} fileName={file!.name} svg={scene ? abSvg(scene, scene.active) : page.svg} mmPerUnit={page.mmPerUnit}
            images={doc?.images ?? []} selectedVids={selection} page={abCur + 1} pages={abN || 1} canSave={canEdit && !file!.deleted_at} onSaved={() => void load()}
            fontFor={(f) => fontBytesFor(f)}
            nameOf={(v) => scene?.node(v)?.name ?? "ชิ้น"}
            libraryTags={[file!.order_no ?? "", file!.customer_name ?? ""]}
            onTraceImage={canEdit && !file!.deleted_at ? (vid) => { setSelection([vid]); void trace.openFor(vid, null); } : undefined}
            allPages={scene && abN > 1 ? () => scene.artboards.map((_, i) => ({ svg: abSvg(scene, i), mmPerUnit: scene.mmPerUnit })) : undefined} />
        )}
        {doc?.dxf && <DxfUnitModal open={dxfModal} onClose={() => setDxfModal(false)} phone={phone} info={doc.dxf} onApply={applyDxf} />}
        <VectorEditModal row={file!} open={editOpen} onClose={() => setEditOpen(false)} onSaved={() => void load()} />
        <ERPModal open={uploadOpen} onClose={() => setUploadOpen(false)} title="อัปเวอร์ชันใหม่" size="md" description="ไฟล์เดียว · ต้นฉบับและเวอร์ชันเดิมยังอยู่ครบ">
          <VectorUploadBox target={{ kind: "version", fileId: file!.id }} multiple={false} hint="ไฟล์เดียว · ต้นฉบับเดิมยังอยู่ครบ"
            onUploaded={() => { setUploadOpen(false); setSelId(null); void load(); toast.success("เพิ่มเวอร์ชันใหม่แล้ว"); }} />
        </ERPModal>
        <BoardShortcuts open={helpOpen} onClose={() => setHelpOpen(false)} groups={[]} zoom={false} fullscreen={false} extra={shortcutRows} />
        <BgJobsDock />
      </>
    );
  }
}

// ── ชิ้นเล็กในหน้า ──
function Pill({ tone, text, action, onClick }: { tone: "warn" | "danger"; text: string; action?: { label: string; onClick: () => void }; onClick?: () => void }) {
  const c = tone === "warn" ? "border-[#F0D9A8] bg-[#FFF8EA] text-[#7A4E00]" : "border-red-200 bg-red-50 text-red-800";
  return (
    <div className={`flex max-w-[640px] items-center gap-2 rounded-full border px-3 py-1 text-[12px] shadow-sm ${c}`}>
      <Icon name="alert-triangle" />
      <button type="button" className="min-w-0 truncate text-left" onClick={onClick} disabled={!onClick}>{text}</button>
      {action && <button type="button" className="shrink-0 font-semibold underline-offset-2 hover:underline" onClick={(e) => { e.stopPropagation(); action.onClick(); }}>{action.label}</button>}
    </div>
  );
}
function RoundBtn({ label, onClick, disabled, big, children }: { label: string; onClick: () => void; disabled?: boolean; big?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}
      className={`flex items-center justify-center rounded-full disabled:opacity-30 ${big ? "h-10 w-10 border border-[#E6E5E1] bg-white text-[16px] shadow-sm" : "h-7 w-7 text-[14px] hover:bg-[#F6F6F4]"}`}>
      {children}
    </button>
  );
}
function MenuRow({ children, onClick, hint, checked, disabled, danger, href }: { children: ReactNode; onClick?: () => void; hint?: string; checked?: boolean; disabled?: boolean; danger?: boolean; href?: string }) {
  const cls = `flex min-h-8 w-full items-center gap-2 px-3 py-1 text-left hover:bg-[#F6F6F4] disabled:opacity-40 ${danger ? "text-red-600" : ""}`;
  const inner = (<><span className="w-4 text-[#2B55C8]">{checked ? "✓" : ""}</span><span className="flex-1">{children}</span>{hint && <span className="text-[11px] text-[#A8A7A1]">{hint}</span>}</>);
  if (href) return <a href={href} target="_blank" rel="noreferrer" className={cls} onClick={onClick}>{inner}</a>;
  return <button type="button" className={cls} onClick={onClick} disabled={disabled}>{inner}</button>;
}

/** svg ของอาร์ตบอร์ด i — หลายอาร์ตบอร์ด = เอกสารรวมครอปที่กรอบ (ส่งออก/พิมพ์หน้าเดียว) · หน้าเดียว = ทั้งเอกสาร */
function abSvg(scene: VectorScene, i: number): string {
  const s = scene.serialize();
  return scene.multiArtboard && scene.artboards[i] ? cropToArtboard(s, scene.artboards[i].box, scene.mmPerUnit) : s;
}
/** แยกเอกสารรวมกลับเป็นหน้า (ตอนบันทึก) — ชิ้นไปหน้าที่จุดกลางอยู่ · lib/vector-editor/artboards */
function splitScene(scene: VectorScene): string[] {
  return splitArtboards(scene.serialize(), scene.artboards, scene.mmPerUnit, (el) => {
    const v = el.getAttribute("data-vid");
    if (!v || !scene.node(v)) return null;
    const b = scene.boxOf(v);
    return boxEmpty(b) ? null : b;
  });
}
