"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import { apiFetch } from "@/lib/api";
import { autoFoldedCols, effectiveFoldedCols, toggleFold } from "@/lib/board-auto-fold";
import { unseenCount } from "@/lib/design-sheet-sample-sync";
import { loadSampleSeen, onSampleSeen } from "@/components/design-sheet-detail/sample-seen";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { buildStatusMeta, type WfStatusRow } from "@/lib/design-sheets-meta";
import { SheetHoverSettingsPanel, SheetHoverWrap, useSheetHoverPref } from "./sheet-hover";
import { MenuBar, type MenuDef, type MenuItem } from "@/components/menu-bar";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { useAuth, usePermission } from "@/components/auth";
import { todayBangkok } from "@/lib/date";
import { dueSnoozed, dueTriggerStatuses, isDuePromptJob, setDueSnooze } from "@/lib/design-due-prompt";
import type { DueApply } from "./due-prompt";
import { Icon } from "@/components/icon";
import { CampaignBoardPicker, useCanSendToBoard } from "@/components/campaign-board-send";
import { SummaryListMenu } from "@/components/design-sheet-summary/list-menu";
import { ChecklistPresetsEditor, RecordTasksButton } from "@/components/record-tasks";
import { DESIGN_WAITING } from "@/lib/design-sheet-waiting";
import type { ChecklistSummary } from "@/lib/record-tasks";
import { useGalleryColumns, GalleryColumnsControl } from "@/components/gallery-columns";
import { BrandSlot } from "@/components/brand-theme/slots";
import { BrandThemedShell, useBrandTheme } from "@/components/brand-theme/provider";
import { BrandThemeBuilder } from "@/components/brand-theme-builder";
import { useViewportLayout, useDeviceMode, DevicePreviewFrame, DEVICE_PARAM } from "@/components/device-view";
import { NewSheetFromLibraryModal, useCanSheetFromLibrary } from "@/components/design-library/new-sheet-from-library";
import { LIB_HREF } from "@/components/design-library/shared";
import { useStickyHeader } from "@/components/sticky-header";
import { type ListResponse, type StatusResponse, type BrandSummary, type StatusColumn, type BrandGroup, GROUP_KEY, MINE_KEY, GROUP_LABEL, DEFAULT_HIDDEN_COLS, DASHBOARD_LIMIT, readApi, safeColor, brandKeyOf, brandNameOf, sheetIsOwn, sheetDueFrame, DueFramePills, daysUntil, isUrgent, passPhoneFilter, LoadingCard, sheetCoverUrl, deadlineLabel, deadlineTone } from "./dashboard-helpers";
import { BoardCard, GalleryCard, BOARD_CARD_FIELDS, BOARD_CARD_SCOPE, CARD_IMG_MIN_W, type CardImgSize } from "./dashboard-cards";
import { useCardLayout, CardLayoutEditor } from "@/components/card-layout";
import { DeadlineSummaryModal } from "./deadline-summary";
import { sortByDueFrame } from "@/lib/design-due-frame";
import { BrandBar } from "./brand-bar";
import { BrandRail } from "./brand-rail";
import { MoveTicker, type TickerMsg } from "./move-ticker";
import { BrandCanvasView } from "./canvas-view";
import { DocCalendar, type CalDoc } from "@/components/doc-calendar";
import { BrandSettingsModal } from "./brand-settings-modal";
import { StatusBoard } from "./status-board";
import { PhoneTodayView } from "./phone-today";
import { BottomSheet } from "@/components/modal";
import { DesignStatusSheet } from "@/components/design-sheet-mobile/status-sheet";
import { PickActionBar } from "./pick-action-bar";
import { LineInboxButton, lineReminderSnoozed, useLineInboxCount } from "./line-inbox-button";
import type { LineInboxItem, MergeSheetOption } from "@/lib/design-line-inbox-shared";
import type { DesignSheetPrefill } from "@/components/design-sheet-detail";
import { usePageOwnsBottomBar } from "@/lib/app-shell-bar";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useSheetCardMenu } from "./card-menu";
import type { PickPurpose } from "./pick-action-bar";
import { BasicDashboard, BasicModeToggle } from "./basic-view";
import { BasicModeAdminButton } from "./basic-mode-settings";
import { useDesignBasicMode } from "@/lib/design-basic-mode";

const WorkflowStatusManager = dynamic(
  () => import("@/components/workflow-status-manager").then((mod) => mod.WorkflowStatusManager),
  { ssr: false }
);
// popup รายละเอียดงาน = ของกลาง design-sheet-detail โหมด "เฉพาะ popup" (โหลดเฉพาะตอนเปิดการ์ด ไม่ถ่วงบอร์ด)
const DesignSheetMergeModal = dynamic(() => import("@/components/design-sheet-merge").then((m) => m.DesignSheetMergeModal), { ssr: false });
// ลิ้นชักงานจากไลน์ + ตั้งค่ากลุ่มไลน์ (หนัก — คอนโซลไลน์/อัปไดรฟ์) โหลดตอนกดเปิด · ปุ่ม/ตัวนับอยู่ ./line-inbox-button
const LineInboxDrawer = dynamic(() => import("./line-inbox").then((m) => m.LineInboxDrawer), { ssr: false });
// 🔔 ป๊อปเตือนงานจากไลน์ — โหลดเมื่อจะเด้งจริงเท่านั้น
const LineInboxReminder = dynamic(() => import("./line-inbox-reminder").then((m) => m.LineInboxReminder), { ssr: false });
const LineInboxGroupSettings = dynamic(() => import("./line-inbox").then((m) => m.LineInboxGroupSettings), { ssr: false });
// ⏰ ป๊อปถามงานถึงกำหนดส่ง (ยังอยู่ขั้นทำตัวอย่าง) — โหลดเมื่อจะเด้งจริง
const DueDatePrompt = dynamic(() => import("./due-prompt").then((m) => m.DueDatePrompt), { ssr: false });
const DesignSheetDetail = dynamic(() => import("@/components/design-sheet-detail").then((m) => m.DesignSheetsDetail), { ssr: false });
// 💡 หน้าไอเดีย (Drafted) — โหลดเมื่อเปิดมุมมองนี้เท่านั้น (./ideas-view · เจ้าของขอ 2026-11-12)
const IdeasView = dynamic(() => import("./ideas-view").then((m) => m.IdeasView), { ssr: false });
// แผงลอย "📄 ใบนำเสนอ A4" — mount ที่ระดับบอร์ด (ปิดป๊อปอัปใบงานแล้วแผงยังอยู่ ดูบอร์ดไปจัดใบไป)
const DesignSheetPresentPanel = dynamic(() => import("@/components/design-sheet-present").then((m) => m.DesignSheetPresentPanel), { ssr: false });
// ป๊อป "📋 สรุปงาน" (ของกลาง design-sheet-summary) — โหลดเฉพาะตอนเปิด
const SummaryBrowser = dynamic(() => import("@/components/design-sheet-summary/browser").then((m) => m.SummaryBrowser), { ssr: false });
const DesignSheetSummaryBuilder = dynamic(() => import("@/components/design-sheet-summary").then((m) => m.DesignSheetSummaryBuilder), { ssr: false });
// ลงออเดอร์จากใบงาน (ของกลาง ป๊อปเดียวกับหน้าใบสั่งขาย) — โหลดเมื่อใช้
const OrderBatchEntryModal = dynamic(() => import("@/components/order-batch-entry").then((m) => m.OrderBatchEntryModal), { ssr: false });

// มุมมองของหน้า — "canvas" = กระดานแคนวาสต่อแบรนด์ (./canvas-view · 2026-11-23)
type ViewMode = "board" | "gallery" | "ideas" | "canvas";
const VIEW_MODES: ViewMode[] = ["board", "gallery", "ideas", "canvas"];
const isViewMode = (v: unknown): v is ViewMode => typeof v === "string" && (VIEW_MODES as string[]).includes(v);
// มุมมองเริ่มต้นต่อแบรนด์ (ทั้งทีม) — ui_config key นี้ = { views: { [brandKey]: ViewMode } }
const BRAND_VIEWS_KEY = "design_dashboard_brand_views";

export function DesignDashboard() {
  const t = useT();
  const canEdit = usePermission("products.edit");
  const { basic, setBasic } = useDesignBasicMode();   // 🧩 โหมดง่าย (พนักงาน) — สลับเองได้ · จำรายคน · staff เริ่มที่โหมดง่าย
  const canOrder = usePermission("so.create");
  const canCreateSku = usePermission("products.create");   // สร้าง SKU (เหมือนปุ่มในป๊อปใบงาน)
  const canTasks = useCanSendToBoard();   // มีสิทธิ์เข้าแอปงาน (ที่กระดานแคมเปญอยู่) ไหม — ไม่มี = ไม่โชว์ปุ่ม
  const [sheets, setSheets] = useState<DesignSheetListItem[]>([]);
  const [statusRows, setStatusRows] = useState<WfStatusRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedBrandKey, setSelectedBrandKey] = useState(GROUP_KEY.customer);   // แบรนด์เดียว หรือ "ทั้งกลุ่ม" (GROUP_KEY) หรือ ⭐ แบรนด์ของฉัน (MINE_KEY)
  const brandPicked = useRef(false);
  // 🧭 มุมมองเริ่มต้นต่อแบรนด์ (ทั้งทีม) — แบรนด์ที่ตั้งไว้ เปิดมาเป็นมุมมองนั้น · ไม่ได้ตั้ง = มุมมองที่ตัวเองเลือกล่าสุด
  const [brandViews, setBrandViews] = useState<Record<string, ViewMode>>({});
  const brandViewsRef = useRef<Record<string, ViewMode>>({});
  brandViewsRef.current = brandViews;
  const personalView = useRef<ViewMode>("board");
  const selectedKeyRef = useRef<string>(GROUP_KEY.customer);   // ผู้ใช้กดเลือกเองแล้ว = ไม่สลับไป "แบรนด์ของฉัน" อัตโนมัติ
  const pickBrand = (key: string) => { brandPicked.current = true; setSelectedBrandKey(key); };
  selectedKeyRef.current = selectedBrandKey;
  useEffect(() => {
    apiFetch(`/api/ui-config?key=${BRAND_VIEWS_KEY}`).then((r) => r.json())
      .then((j) => { const v = (j?.value?.views ?? {}) as Record<string, unknown>; const clean: Record<string, ViewMode> = {}; for (const [k, m] of Object.entries(v)) if (isViewMode(m)) clean[k] = m; setBrandViews(clean); })
      .catch(() => {});
  }, []);
  // ⚡ เปิดแคนวาสให้เร็ว: มีแบรนด์ไหนตั้งแคนวาสไว้ / คนนี้ใช้แคนวาสล่าสุด → โหลดตัวกระดาน (Excalidraw ก้อนใหญ่) ไว้ก่อนตอนหน้าว่าง
  const prefetchCanvas = useCallback(() => { void import("@/components/canvas-sketch"); }, []);
  useEffect(() => {
    if (!Object.values(brandViews).includes("canvas") && personalView.current !== "canvas") return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(prefetchCanvas); else window.setTimeout(prefetchCanvas, 1500);
  }, [brandViews, prefetchCanvas]);
  // เปลี่ยนแบรนด์ (หรือเพิ่งโหลดค่าเริ่มต้นของแบรนด์) → ใช้มุมมองของแบรนด์นั้น · ไม่มี = มุมมองส่วนตัว
  const lastBrandForView = useRef<string>("");
  useEffect(() => {
    const want = brandViews[selectedBrandKey];
    const brandChanged = lastBrandForView.current !== selectedBrandKey;
    lastBrandForView.current = selectedBrandKey;
    if (ideasLinkRef.current) return;   // เปิดจากลิงก์ไอเดีย → อยู่หน้าไอเดียก่อน
    if (want) setViewMode(want);
    else if (brandChanged) setViewMode(personalView.current);
  }, [selectedBrandKey, brandViews]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [statusMgr, setStatusMgr] = useState(false);
  const [checklistCfg, setChecklistCfg] = useState(false);   // ⚙️ ตั้งค่า → Checklist งานใหม่ (ข้อที่ใส่ให้ทุกงานใหม่ · เจ้าของขอ 2026-11-12)
  const [draggingSheetId, setDraggingSheetId] = useState<string | null>(null);
  const [dropTargetStatus, setDropTargetStatus] = useState<string | null>(null);
  const [movingSheetId, setMovingSheetId] = useState<string | null>(null);
  // ข้อความแจ้งผลเลื่อนในหัว (ย้ายสถานะ / เลื่อนกำหนดส่ง) + ปุ่มย้อนกลับ 5 วิ — ./move-ticker (เจ้าของเลือก 2026-11-22)
  const [moveMessage, setMoveMessage] = useState<TickerMsg | null>(null);
  const tickId = useRef(0);
  const say = (type: TickerMsg["type"], text: string, undo?: () => void) => setMoveMessage({ id: ++tickId.current, type, text, undo });
  // 📅 ปฏิทินกำหนดส่ง (แทนแถวแบรนด์ · 2026-11-22) — กดวัน = บอร์ดเหลือแค่งานส่งวันนั้น · ลากการ์ดมาวาง = เลื่อนกำหนดส่ง
  const [calCursor, setCalCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [calDay, setCalDay] = useState<string | null>(null);
  // แถบแบรนด์ซ้าย: ปักหมุดเปิดค้าง (จำต่อคน)
  const [railPinned, setRailPinned] = useState(false);
  const [search, setSearch] = useState("");
  const [openSheetId, setOpenSheetId] = useState<string | null>(null);   // เปิด popup รายละเอียดในตัวบอร์ด
  const [presentId, setPresentId] = useState<string | null>(null);       // แผงใบนำเสนอ A4 ของใบไหน (null = ปิด)
  const [createOpen, setCreateOpen] = useState(false);                   // เปิด popup สร้างงานใหม่
  // 📥 กล่องงานจากไลน์ — ร่างที่บอทรับจากกลุ่มส่งงานออกแบบ · กด "เปิดใบงาน" = ฟอร์มสร้างเดิมกรอกให้ (createPrefill)
  const isAdmin = usePermission("admin.users");
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxKey, setInboxKey] = useState(0);
  const [lineSetupOpen, setLineSetupOpen] = useState(false);   // ⚙️ ตั้งค่า › กลุ่มไลน์ส่งงาน (แอดมิน)
  const [createPrefill, setCreatePrefill] = useState<DesignSheetPrefill | null>(null);
  const inboxCount = useLineInboxCount(inboxKey);
  // 🔔 ป๊อปเตือน "มีงานจากไลน์รอเปิดใบงาน" (เจ้าของเลือก 2026-12-13): เด้งครั้งเดียวต่อการเปิดหน้า · ทั้งโหมดเต็ม/ง่าย
  //   เฉพาะคนเปิดใบงานได้ (products.edit) · กด "ไม่ต้องเตือนวันนี้" แล้วเงียบ เว้นแต่มีงานใหม่ · เปิดกล่อง/ฟอร์มอยู่แล้ว = ไม่เด้ง
  const [lineRemind, setLineRemind] = useState<"wait" | "open" | "done">("wait");
  const [inboxMergeId, setInboxMergeId] = useState<string | null>(null);   // "รวมกับงานที่มีอยู่แล้ว" จากป๊อปเตือน
  const convertFromInbox = (it: LineInboxItem) => {
    const from = [it.sender_name, it.last_message_at ? new Date(it.last_message_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""].filter(Boolean).join(" · ");
    setCreatePrefill({
      // ข้อความจากไลน์ (มักเป็นแชตลูกค้าที่ส่งต่อมา) → ช่อง Note ตามเดิมทุกบรรทัด · "รายละเอียดงาน" เว้นว่างให้ทีมสรุปเอง (เจ้าของเลือก 2026-11-03)
      name: it.name, brand_id: it.brand_id, deadline: it.deadline, note: it.text,
      lineInboxId: it.id, images: it.images,
      sourceLabel: t(`มาจากไลน์${from ? ` · ${from}` : ""} · ชื่อ/แบรนด์/วันส่ง AI กรอกให้ · ข้อความไลน์อยู่ในช่อง Note${it.files.length ? ` · ไฟล์งาน ${it.files.length} ไฟล์เข้าโฟลเดอร์ Drive ของใบงานตอนบันทึก` : ""} — ตรวจก่อนบันทึก`, `From LINE${from ? ` · ${from}` : ""} · name/brand/due date filled by AI · LINE text is in Note${it.files.length ? ` · ${it.files.length} work file(s) go to the sheet Drive folder on save` : ""} — check before saving`),
    });
    setInboxOpen(false);
    setCreateOpen(true);
  };
  useEffect(() => {
    if (lineRemind !== "wait") return;
    if (inboxOpen || createOpen) { setLineRemind("done"); return; }   // มาจากลิงก์กล่อง/เปิดใบงาน หรือเปิดกล่องเองแล้ว
    if (!inboxCount.loaded || !canEdit || inboxCount.pending <= 0) return;
    setLineRemind(lineReminderSnoozed(inboxCount.latest) ? "done" : "open");
  }, [lineRemind, inboxOpen, createOpen, inboxCount.loaded, inboxCount.pending, inboxCount.latest, canEdit]);
  // ⏰ ป๊อปถามงานถึงกำหนดส่ง (เจ้าของเลือก 2026-12-13): ถึง/เลยวันส่ง + ยังอยู่ขั้นทำตัวอย่าง → ส่งลูกค้าแล้ว / เลื่อนวัน / ยกเลิก
  //   เด้งครั้งเดียวต่อการเปิดหน้า · เฉพาะคนแก้ใบงานได้ · ต่อคิวหลังป๊อปเตือนไลน์ (ไม่ซ้อนกัน) · "ถามอีกทีพรุ่งนี้" = เงียบทั้งวัน
  //   กดงานแดงที่เลยกำหนดในปฏิทิน = เปิดป๊อปนี้เฉพาะงานนั้น (dueIds = ใบที่ถาม จับไว้ตอนเปิด)
  const authUserId = useAuth().user?.id ?? null;
  const [dueRemind, setDueRemind] = useState<"wait" | "open" | "done">("wait");
  const [dueIds, setDueIds] = useState<string[] | null>(null);
  const [dueAuto, setDueAuto] = useState(false);   // เปิดเองตอนเข้าหน้า (มีปุ่มถามอีกทีพรุ่งนี้) vs กดจากปฏิทิน
  // ใบงานบนบอร์ด (แก้ล่าสุดก่อน) ให้กล่องเลือกตอน "รวมกับงาน…" แนบรูปเข้าใบที่มีแล้ว — ไม่ต้องโหลดซ้ำ
  const mergeSheets = useMemo<MergeSheetOption[]>(() => sheets.map((s) => ({
    id: s.id, code: s.code, name: s.name, brand_name: s.brand_name, cover_url: s.cover_url, updated_at: s.updated_at,
  })), [sheets]);
  const [expandedCols, setExpandedCols] = useState<Set<string>>(new Set());   // คอลัมน์ที่กางดูงานครบ (ไม่จำกัด 8)
  const [viewMode, setViewMode] = useState<ViewMode>("board");     // มุมมอง: บอร์ด Kanban / การ์ดรูปใหญ่ (แกลเลอรี) / ไอเดีย (ยังไม่ใช่งานจริง)
  const ideasLinkRef = useRef(false);   // เปิดด้วยลิงก์จากบอทไลน์ ?ideas=1 → มุมมองไอเดีย กล่องรอคัด (ไม่ทับค่าที่จำไว้)
  const { cols: galleryCols, setCols: setGalleryCols, gridStyle: galleryGridStyle, wheelRef: galleryWheelRef } = useGalleryColumns("design-dashboard", 6);   // จำนวนการ์ดต่อแถว (ของกลาง จำรายคน)
  // ── รูปแบบจอ (ของกลาง device-view): จอคอม / แท็บเล็ต / มือถือ — อัตโนมัติตามจอจริง หรือเลือกเอง (?device=) ──
  // `layout` = สิ่งที่ต้องเรนเดอร์จริง · เลือกดูแบบมือถือบนจอคอม → DevicePreviewFrame ครอบเป็นกรอบเครื่อง + QR ให้สแกนเปิดบนเครื่องจริง
  const viewport = useViewportLayout();
  const { mode: deviceMode, setMode: setDeviceMode, layout } = useDeviceMode(viewport);
  const isDesktop = layout === "desktop";
  const isPhone = layout === "phone";
  // มือถือมีแถบล่างของตัวเอง (บอร์ด/วันนี้/ไลน์/เมนู) → บอกเชลล์แอปเดี่ยวให้ซ่อนแถบเมนูแอป (กันซ้อน 2 แถบ · เมนูแอปอยู่ที่ ☰)
  usePageOwnsBottomBar(isPhone);
  const [moreOpen, setMoreOpen] = useState(false);                     // มือถือ: เมนู ⋯ รวมปุ่มรอง (กลับ/รีเฟรช/ธีม/จัดการสถานะ/ส่งขึ้นกระดาน/ตั้งค่าแบรนด์)
  const moreAnchorRef = useRef<HTMLDivElement>(null);
  // 📌 หัวหน้าติดบนตอนเลื่อน (ของกลาง sticky-header · เจ้าของขอ 2026-10-24) — จอคอม/แท็บเล็ต เหลือแถบบาง ชื่อหน้า + ปุ่ม · มือถือ ติดทั้งหัว
  const sticky = useStickyHeader({ watch: layout });
  const [phoneStatus, setPhoneStatus] = useState<string | null>(null); // มือถือ: บอร์ดเป็น "แท็บสถานะ" ทีละสถานะ (ไม่ใช่คอลัมน์เรียงข้าง)
  const [phoneView, setPhoneView] = useState<"board" | "today">("board");   // มือถือ: แถบล่าง บอร์ด / วันนี้
  const [mergeIds, setMergeIds] = useState<string[] | null>(null);   // 🔀 รวมใบงานซ้ำ (เมนูการ์ด / ติ๊ก 2 ใบ)
  const [boardIds, setBoardIds] = useState<string[] | null>(null);   // เมนูคลิกขวา "ส่งขึ้นกระดาน" (ใบเดียว/ทั้งชุด) — ไม่ยุ่งกับโหมดเลือก
  const [openAction, setOpenAction] = useState<"sku" | null>(null);   // เมนูคลิกขวา "สร้าง SKU" → เปิดใบแล้วเด้งตัวสร้าง SKU
  const [quickStatusFor, setQuickStatusFor] = useState<DesignSheetListItem | null>(null);   // มือถือ: กดค้างที่การ์ด → แผ่นเปลี่ยนสถานะ
  const galleryStyle = useMemo(() => (
    // แกลเลอรีบนมือถือ = 2 ต่อแถว · แท็บเล็ต = ไม่เกิน 4 (การ์ดไม่จิ๋วเกินอ่าน) · จอคอม = ตามที่ผู้ใช้เลือก
    isPhone ? { display: "grid", gap: "0.5rem", gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }
      : layout === "tablet" ? { ...galleryGridStyle, gridTemplateColumns: `repeat(${Math.min(galleryCols, 4)}, minmax(0, 1fr))` }
      : galleryGridStyle
  ), [isPhone, layout, galleryCols, galleryGridStyle]);
  const [brandLogos, setBrandLogos] = useState<Record<string, string>>({});   // brand id → logo R2 key (จาก /api/brands)
  // โหลดโลโก้แบรนด์ (จาก /master/brands → brands.logo_url) มาโชว์ในการ์ดแบรนด์แถวบน
  useEffect(() => {
    let alive = true;
    apiFetch("/api/brands").then((r) => r.json()).then((j) => {
      if (!alive || !Array.isArray(j.data)) return;
      const m: Record<string, string> = {};
      for (const b of j.data as { id?: string; logo_url?: string | null }[]) if (b.id && b.logo_url) m[b.id] = b.logo_url;
      setBrandLogos(m);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  // (คลิกนอกแล้วปิด — ของกลาง FloatingDropdown จัดการให้แล้ว)
  // ตั้งค่าแบรนด์ (เรียง/ซ่อน) — เก็บรายคนที่ user_ui_prefs
  const [brandPrefs, setBrandPrefs] = useState<{ order: string[]; hidden: string[]; fav: string[] }>({ order: [], hidden: [], fav: [] });
  const [brandSettingsOpen, setBrandSettingsOpen] = useState(false);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_brand_prefs").then((r) => r.json())
      .then((j) => { const v = (j?.value ?? {}) as { order?: string[]; hidden?: string[]; fav?: string[] };
        const fav = Array.isArray(v.fav) ? v.fav : [];
        setBrandPrefs({ order: Array.isArray(v.order) ? v.order : [], hidden: Array.isArray(v.hidden) ? v.hidden : [], fav });
        if (fav.length && !brandPicked.current) setSelectedBrandKey(MINE_KEY); })   // มีแบรนด์โปรด = เปิดมาโชว์ของฉันก่อน
      .catch(() => {});
  }, []);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_brand_rail").then((r) => r.json())
      .then((j) => { if (j?.value?.pinned === true) setRailPinned(true); }).catch(() => {});
  }, []);
  const toggleRailPin = () => {
    const pinned = !railPinned;
    setRailPinned(pinned);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_brand_rail", value: { pinned } }) }).catch(() => {});
  };
  const saveBrandPrefs = (next: { order: string[]; hidden: string[]; fav: string[] }) => {
    setBrandPrefs(next);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_brand_prefs", value: next }) }).catch(() => {});
  };
  // จำมุมมองที่เลือกไว้รายคน (บอร์ด/การ์ดรูปใหญ่)
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_view_mode").then((r) => r.json())
      .then((j) => { const v = j?.value; if (isViewMode(v)) { personalView.current = v; if (!ideasLinkRef.current && !brandViewsRef.current[selectedKeyRef.current]) setViewMode(v); } })
      .catch(() => {});
  }, []);
  // 💡 ตัวเลขบนปุ่ม "ไอเดีย" = ชุดรอคัดจากกลุ่มไลน์ส่งไอเดีย (นับเบา ๆ ครั้งเดียวตอนเปิดหน้า · หน้าไอเดียอัปเดตเองเมื่อคัด)
  const [ideaInbox, setIdeaInbox] = useState(0);
  useEffect(() => {
    apiFetch("/api/design-ideas?count=1").then((r) => (r.ok ? r.json() : null))
      .then((j: { inbox?: unknown } | null) => { if (typeof j?.inbox === "number") setIdeaInbox(j.inbox); }).catch(() => {});
  }, []);
  // คอลัมน์สถานะที่ซ่อนบนบอร์ด — จำรายคน (user_ui_prefs) · ยังไม่เคยตั้ง = ค่าเริ่มต้น DEFAULT_HIDDEN_COLS
  const [hiddenCols, setHiddenCols] = useState<string[]>(DEFAULT_HIDDEN_COLS);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_hidden_cols").then((r) => r.json())
      .then((j) => { const v = j?.value; if (Array.isArray(v)) setHiddenCols(v.map(String)); })
      .catch(() => {});
  }, []);
  const saveHiddenCols = (next: string[]) => {
    setHiddenCols(next);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_hidden_cols", value: next }) }).catch(() => {});
  };
  const toggleHiddenCol = (key: string) => saveHiddenCols(hiddenCols.includes(key) ? hiddenCols.filter((k) => k !== key) : [...hiddenCols, key]);
  // คอลัมน์ที่ "พับ" เป็นแถบแคบ (ยังเห็นชื่อ+จำนวน · ลากการ์ดไปวางได้) — จำรายคน · เจ้าของขอ 2026-11-07
  const [foldedCols, setFoldedCols] = useState<string[]>([]);
  const foldedRef = useRef<string[]>([]);   // ค่าล่าสุดเสมอ — กดพับหลายคอลัมน์ติดกันเร็ว ๆ ไม่ทับกัน
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_folded_cols").then((r) => r.json())
      .then((j) => { const v = j?.value; if (Array.isArray(v)) { foldedRef.current = v.map(String); setFoldedCols(foldedRef.current); } })
      .catch(() => {});
  }, []);
  const saveFoldedCols = (next: string[]) => {
    foldedRef.current = next;
    setFoldedCols(next);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_folded_cols", value: next }) }).catch(() => {});
  };
  // คอลัมน์ว่างพับให้อัตโนมัติ (เจ้าของเลือก 2026-12-10) — "กางเองทั้งที่ว่าง" จำรายคนแยกอีกค่า ไม่ชนกับที่พับเอง (lib/board-auto-fold)
  const [openedCols, setOpenedCols] = useState<string[]>([]);
  const openedRef = useRef<string[]>([]);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_opened_cols").then((r) => r.json())
      .then((j) => { const v = j?.value; if (Array.isArray(v)) { openedRef.current = v.map(String); setOpenedCols(openedRef.current); } })
      .catch(() => {});
  }, []);
  const saveOpenedCols = (next: string[]) => {
    openedRef.current = next;
    setOpenedCols(next);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_opened_cols", value: next }) }).catch(() => {});
  };
  // ขนาดการ์ดบนบอร์ด (เจ้าของขอ compact): ▦ การ์ดเล็ก (เรียงหลายใบในคอลัมน์กว้าง) / ☰ แถวย่อ (รูปจิ๋ว+ชื่อ) — จำรายคน
  const [cardSize, setCardSize] = useState<"compact" | "row">("compact");
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_card_size").then((r) => r.json())
      .then((j) => { const v = j?.value; if (v === "compact" || v === "row") setCardSize(v); })
      .catch(() => {});
  }, []);
  const changeCardSize = (size: "compact" | "row") => {
    setCardSize(size);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_card_size", value: size }) }).catch(() => {});
  };
  // ⚙️ ตั้งค่าการ์ดบอร์ด (เจ้าของขอ 2026-11-23): ช่องที่โชว์ + ลำดับ = ของกลาง card-layout (ของฉัน / ค่าเริ่มต้นทีม) · ขนาดรูป = จำต่อคน
  const cardLayout = useCardLayout(BOARD_CARD_SCOPE);
  const [cardLayoutOpen, setCardLayoutOpen] = useState(false);
  const [cardImg, setCardImg] = useState<CardImgSize>("m");
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_card_img").then((r) => r.json())
      .then((j) => { const v = j?.value; if (v === "s" || v === "m" || v === "l") setCardImg(v); })
      .catch(() => {});
  }, []);
  const changeCardImg = (v: CardImgSize) => {
    setCardImg(v);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_card_img", value: v }) }).catch(() => {});
  };
  // 📌 ปักหมุดปฏิทินกำหนดส่ง (เจ้าของขอ 2026-11-23): ค้างบนจอตอนเลื่อนลง จะได้ลากการ์ดไปวางวันได้ · จำต่อคน · จอคอมเท่านั้น (ทัชลากการ์ดไม่ได้)
  //   ค้างแล้วโชว์ทั้งเดือนเป็นค่าเริ่มต้น (เจ้าของสั่ง 2026-11-24) · กด "2 สัปดาห์" ย่อได้ · จำค่าต่อคน
  const [calPinned, setCalPinned] = useState(false);
  const [calFull, setCalFullState] = useState(true);
  // รายการในปฏิทินโชว์ "ชื่องาน" หรือ "รหัส" (จำต่อคน)
  const [calLabel, setCalLabelState] = useState<"name" | "code">("name");
  const setCalFull = (fn: boolean | ((v: boolean) => boolean)) => setCalFullState((cur) => {
    const next = typeof fn === "function" ? fn(cur) : fn;
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_cal_full", value: next }) }).catch(() => {});
    return next;
  });
  const toggleCalLabel = () => setCalLabelState((cur) => {
    const next = cur === "name" ? "code" : "name";
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_cal_label", value: next }) }).catch(() => {});
    return next;
  });
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_cal_full").then((r) => r.json()).then((j) => { if (typeof j?.value === "boolean") setCalFullState(j.value); }).catch(() => {});
    apiFetch("/api/user-prefs?key=design_dashboard_cal_label").then((r) => r.json()).then((j) => { if (j?.value === "code" || j?.value === "name") setCalLabelState(j.value); }).catch(() => {});
  }, []);
  const [calStuck, setCalStuck] = useState(false);
  const [calH, setCalH] = useState(0);
  const calSentinel = useRef<HTMLDivElement | null>(null);
  const calBox = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_cal_pinned").then((r) => r.json())
      .then((j) => { if (typeof j?.value === "boolean") setCalPinned(j.value); })
      .catch(() => {});
  }, []);
  const toggleCalPin = () => {
    const next = !calPinned;
    setCalPinned(next);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_cal_pinned", value: next }) }).catch(() => {});
  };
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryRange, setSummaryRange] = useState<{ from: string; to: string } | null>(null);   // คลิกขวาวันในปฏิทิน → สรุปวันนั้น
  // แถบสีแบรนด์ซ้ายการ์ด (ของกลาง components/brand-strip · เจ้าของเลือกแบบแถบซ้าย 2026-11-07) — ค่าเริ่มต้นเปิด · ปิดได้ต่อคน
  const [brandStrip, setBrandStrip] = useState(true);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=design_dashboard_brand_strip").then((r) => r.json())
      .then((j) => { if (typeof j?.value === "boolean") setBrandStrip(j.value); })
      .catch(() => {});
  }, []);
  const toggleBrandStrip = () => {
    const next = !brandStrip;
    setBrandStrip(next);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_brand_strip", value: next }) }).catch(() => {});
  };
  // 🪟 ชี้ที่การ์ด = รูปใหญ่ + รายละเอียดงาน (ของกลาง components/hover-card) — ตั้งค่าต่อคน
  const hoverPref = useSheetHoverPref();
  const hoverOn = hoverPref.on && hoverPref.fields.length > 0;
  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    personalView.current = mode;
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "design_dashboard_view_mode", value: mode }) }).catch(() => {});
  };
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get("open");
    if (id) setOpenSheetId(id);   // เปิดด้วยลิงก์ ?open=ID (refresh/copy link แล้วยังเปิดงานเดิม)
    if (sp.get("inbox") === "1") setInboxOpen(true);   // ลิงก์จากบอทไลน์ "ดูในระบบ" → เปิดกล่องงานจากไลน์
    if (sp.get("ideas") === "1") { ideasLinkRef.current = true; setViewMode("ideas"); }
    // ลิงก์ "เปิดกระดาน" จากใบงาน (?brand=<id>&view=canvas) → เลือกแบรนด์ + มุมมองนั้น (ไม่บันทึกเป็นค่าที่จำไว้)
    const qb = sp.get("brand"); if (qb) { brandPicked.current = true; setSelectedBrandKey(qb); }
    const qv = sp.get("view"); if (isViewMode(qv)) { personalView.current = qv; setViewMode(qv); }   // ลิงก์จากบอทกลุ่มส่งไอเดีย → กล่องรอคัด
    // ?convert=ID (แท็บ LINE ในศูนย์แจ้งเตือน "เปิดใบงาน") → เปิดฟอร์มสร้างใบงานจากร่างนั้นเลย · ไม่เจอ/เปิดไปแล้ว = ค้างที่กล่องจากไลน์
    const convertId = sp.get("convert");
    if (convertId) {
      void apiFetch("/api/design-sheets/line-inbox?tab=pending").then((r) => (r.ok ? r.json() : null)).then((j: { items?: LineInboxItem[] } | null) => {
        const it = j?.items?.find((x) => x.id === convertId);
        if (it) convertFromInbox(it);
      }).catch(() => {});
      const url = new URL(window.location.href); url.searchParams.delete("convert"); window.history.replaceState(null, "", url.toString());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const router = useRouter();
  const openDetail = (id: string | null) => {
    // แท็บเล็ต/มือถือ: เปิดใบงานเป็น "หน้าเต็ม" (design-sheet-mobile) ไม่ใช่ป๊อปอัปจอคอม · จำโหมดจอที่เลือกไว้ไปด้วย
    if (id && !isDesktop) {
      router.push(`/master/design-dashboard/sheet/${encodeURIComponent(id)}${deviceMode === "auto" ? "" : `?${DEVICE_PARAM}=${deviceMode}`}`);
      return;
    }
    setOpenSheetId(id);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (id) url.searchParams.set("open", id); else url.searchParams.delete("open");
      window.history.replaceState(null, "", url.toString());
    }
  };
  // preload chunk ของ popup ไว้ล่วงหน้า → กดการ์ดแล้วเปิดทันที (ไม่ต้องรอโหลดไฟล์ครั้งแรก)
  useEffect(() => { void import("@/components/design-sheet-detail"); }, []);
  // refresh "เงียบ" หลังปิด popup — อัปเดตการ์ดบนบอร์ดเบื้องหลัง ไม่เด้ง skeleton ทั้งหน้า
  const silentRefresh = () => {
    apiFetch(`/api/design-sheets?limit=${DASHBOARD_LIMIT}&archived=0&sort_by=updated_at&sort_dir=desc`)
      .then((r) => r.json())
      .then((j) => { if (!j.error && Array.isArray(j.data)) { setSheets(j.data as DesignSheetListItem[]); setTotal(typeof j.total === "number" ? j.total : j.data.length); } })
      .catch(() => {});
  };
  // 📷 SAMPLE Images (ผูกตรงกับใบงาน · 2026-12-10): เปิดบอร์ด = ซิงค์รูปที่ลงอัลบั้มทีหลังเข้าใบงานให้ + ป้าย "SAMPLE +n" (รูปใหม่ที่ฉันยังไม่ได้เปิดดู)
  //   ระบบย้ายสถานะให้ (ครั้งแรกที่มีรูปเข้า) → แจ้งในแถบแจ้งผลพร้อมปุ่มย้อนกลับ
  const [sampleSynced, setSampleSynced] = useState<Record<string, string[]>>({});
  const [sampleSeen, setSampleSeen] = useState<Record<string, string>>({});
  useEffect(() => {
    void loadSampleSeen().then(setSampleSeen);
    const off = onSampleSeen(setSampleSeen);
    let alive = true;
    void apiFetch("/api/design-sheets/sample-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "sync_all" }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: { results: Record<string, { added: number; moved: { from: string; to: string; to_label: string } | null }>; sheets: Record<string, { synced_at: string[] }> } } | null) => {
        if (!alive || !j?.data) return;
        setSampleSynced(Object.fromEntries(Object.entries(j.data.sheets).map(([id, v]) => [id, v.synced_at])));
        const moved = Object.entries(j.data.results).filter(([, r]) => r.moved);
        if (Object.keys(j.data.results).length) silentRefresh();
        if (moved.length) {
          const label = moved[0][1].moved!.to_label;
          say("success", tr(`รูป SAMPLE เข้าใบงาน — ระบบย้าย ${moved.length} ใบไป "${label}" ให้แล้ว`, `SAMPLE photos arrived — moved ${moved.length} job(s) to "${label}"`), () => {
            void Promise.all(moved.map(([id, r]) => apiFetch(`/api/design-sheets/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: r.moved!.from }) })))
              .then(() => { silentRefresh(); say("success", tr("ย้อนสถานะกลับแล้ว", "Status restored")); })
              .catch(() => say("error", tr("ย้อนสถานะไม่สำเร็จ", "Couldn't restore status")));
          });
        }
      }).catch(() => {});
    return () => { alive = false; off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // ตัวกรองด่วน — overdue/due2/await_quote/nodl ใช้กับตัวเลขสรุปบนมือถือ (จอคอมยังมี 5 ตัวเดิมในเมนู)
  const [quickFilter, setQuickFilter] = useState<"all" | "active" | "urgent" | "soon" | "closed" | "overdue" | "due2" | "await_quote" | "nodl" | "frame_nodate" | "frame_overdue">("all");

  // ── โหมดติ๊กเลือกใบงาน — ใช้ 2 งาน: 🎨 ส่งขึ้นกระดานแคมเปญ (ของกลาง campaign-board-send) / 📋 สรุปงาน (ของกลาง design-sheet-summary) ──
  const [pickMode, setPickMode] = useState(false);
  const [pickPurpose, setPickPurpose] = useState<PickPurpose>("board");
  // 📦 ลงออเดอร์: ใบงานที่ติ๊ก → รายการตั้งต้น (กางสี/แบบจาก Parent SKU · ยังไม่มี SKU = ลงชื่อไว้) → ป๊อปลงออเดอร์กลาง
  const [orderSeed, setOrderSeed] = useState<{ seeds: import("@/components/order-batch-entry").BatchSeedLine[]; brand: { id: string; name: string | null } | null } | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [pickedIds, setPickedIds] = useState<Set<string>>(new Set());
  const [campaignPickOpen, setCampaignPickOpen] = useState(false);
  // ▦ เลือกเพิ่มเข้าสรุปจากบอร์ด (ป๊อปสรุปพับอยู่) — ใบที่อยู่ในสรุปแล้ว + ชื่อสรุป · ใบที่ติ๊กส่งกลับไปป๊อป (nonce = รอบ)
  const [summaryAddCtx, setSummaryAddCtx] = useState<{ existing: Set<string>; title: string } | null>(null);
  const [summaryBoardAdd, setSummaryBoardAdd] = useState<{ ids: string[]; nonce: number } | null>(null);
  // สรุปงาน: เลือกได้เฉพาะใบที่ยังไม่ปิดงาน (เจ้าของขอ) · เลือกเพิ่มเข้าสรุป: ใบที่อยู่ในสรุปแล้วเลือกซ้ำไม่ได้
  const canPick = (sheet: DesignSheetListItem) => {
    if (pickPurpose === "summary-add") return !statusMeta.finished.has(sheet.status) && !summaryAddCtx?.existing.has(sheet.id);
    return pickPurpose !== "summary" || !statusMeta.finished.has(sheet.status);
  };
  const noPickLabel = (sheet: DesignSheetListItem) => (pickPurpose === "summary-add" && summaryAddCtx?.existing.has(sheet.id) ? t("อยู่ในสรุปแล้ว", "Already in summary") : undefined);
  const togglePicked = (id: string) => {
    const sheet = sheets.find((s) => s.id === id);
    if (sheet && !canPick(sheet)) return;
    setPickedIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };
  const exitPickMode = () => { setPickMode(false); setPickedIds(new Set()); setCampaignPickOpen(false); setSummaryAddCtx(null); };
  const startPick = (purpose: PickPurpose) => { if (purpose !== "summary-add") setSummaryAddCtx(null); setPickPurpose(purpose); setPickedIds(new Set()); setPickMode(true); };
  const openOrderFromPicked = async () => {
    const picked = sheets.filter((s) => pickedIds.has(s.id));
    if (picked.length === 0) return;
    setOrderLoading(true);
    try {
      const { seedsFromDesignSheets } = await import("@/components/order-batch-entry");
      const seeds = await seedsFromDesignSheets(picked);
      const brandIds = [...new Set(picked.map((s) => s.brand_id))];
      const brand = brandIds.length === 1 && brandIds[0] ? { id: brandIds[0], name: picked[0].brand_name } : null;
      exitPickMode();
      setOrderSeed({ seeds, brand });
    } finally { setOrderLoading(false); }
  };
  // ป๊อปสรุปงาน + ดรอปดาวน์ "สรุปที่บันทึกไว้"
  const [summaryBuilder, setSummaryBuilder] = useState<{ id: string | null; sheetIds: string[] } | null>(null);
  const [summaryMenuOpen, setSummaryMenuOpen] = useState(false);
  const [summaryReload, setSummaryReload] = useState(0);
  const [summaryBrowserOpen, setSummaryBrowserOpen] = useState(false);   // ▤ ดูสรุปทั้งหมด
  // ＋ เพิ่มงาน → เลือก "ใบงานเปล่า" (ฟอร์มเดิม) / "จาก Design Library" (เจ้าของขอ 2026-11-16) · ไม่มีสิทธิ์ใช้ Design Library = เปิดฟอร์มเดิมทันทีเหมือนก่อน
  const canLibrary = usePermission("design_library.view");
  const canFromLibrary = useCanSheetFromLibrary();
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [fromLibraryOpen, setFromLibraryOpen] = useState(false);
  const addAnchorRef = useRef<HTMLButtonElement>(null);          // ปุ่ม ＋ เพิ่มงาน บนหัว
  const addMenuAnchorRef = useRef<HTMLElement | null>(null);      // ปุ่มที่กดจริง (หัว / แถบแบรนด์) → ดรอปดาวน์ยึดใต้ปุ่มนั้น
  const openAddJob = (anchor?: HTMLElement | null) => {
    if (!canFromLibrary) { setCreateOpen(true); return; }
    addMenuAnchorRef.current = anchor ?? addAnchorRef.current;
    setAddMenuOpen(true);
  };
  const openSummary = (id: string | null, sheetIds: string[] = []) => { setSummaryBoardAdd(null); setSummaryMenuOpen(false); setMoreOpen(false); setSummaryBuilder({ id, sheetIds }); };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);

    async function loadDashboard() {
      // (ฟีดประวัติ Audit Log ท้ายหน้า เอาออกแล้ว — เจ้าของขอ 2026-11-07 · ดูประวัติรายใบได้ในป๊อปใบงาน)
      const [listJson, statusJson] = await Promise.all([
        apiFetch(`/api/design-sheets?limit=${DASHBOARD_LIMIT}&archived=0&sort_by=updated_at&sort_dir=desc`)
          .then((response) => readApi<ListResponse>(response, tr("โหลดใบงานไม่สำเร็จ", "Couldn't load design sheets"))),
        apiFetch("/api/design-sheets/statuses")
          .then((response) => readApi<StatusResponse>(response, tr("โหลดสถานะไม่สำเร็จ", "Couldn't load statuses"))),
      ]);

      if (!alive) return;
      setSheets(listJson.data);
      setTotal(listJson.total);
      setStatusRows(statusJson.data);
    }

    loadDashboard()
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : tr("โหลดข้อมูลจริงไม่สำเร็จ", "Couldn't load data"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => { alive = false; };
  }, [refreshKey]);

  const statusMeta = useMemo(() => buildStatusMeta(statusRows), [statusRows]);

  const brandSummaries = useMemo<BrandSummary[]>(() => {
    const map = new Map<string, BrandSummary>();
    for (const sheet of sheets) {
      const key = brandKeyOf(sheet);
      const current = map.get(key) ?? {
        key,
        id: sheet.brand_id,
        name: brandNameOf(sheet),
        color: safeColor(sheet.brand_color),
        total: 0,
        active: 0,
        urgent: 0,
        own: sheetIsOwn(sheet),
      };
      current.total += 1;
      if (!statusMeta.finished.has(sheet.status)) current.active += 1;
      if (isUrgent(sheet, statusMeta)) current.urgent += 1;
      map.set(key, current);
    }
    return Array.from(map.values()).sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, "th"));
  }, [sheets, statusMeta]);

  const mineOn = selectedBrandKey === MINE_KEY;
  const favSet = useMemo(() => new Set(brandPrefs.fav), [brandPrefs.fav]);
  const favBrands = useMemo(() => brandSummaries.filter((b) => favSet.has(b.key)), [brandSummaries, favSet]);
  const isGroupKey = selectedBrandKey === GROUP_KEY.customer || selectedBrandKey === GROUP_KEY.own;
  useEffect(() => {
    if (loading) return;   // ยังโหลดไม่เสร็จ (ยังไม่มีแบรนด์) — อย่าเพิ่งรีเซ็ต
    if (mineOn ? brandPrefs.fav.length === 0 : !isGroupKey && !brandSummaries.some((brand) => brand.key === selectedBrandKey)) {
      setSelectedBrandKey(GROUP_KEY.customer);
    }
  }, [brandSummaries, selectedBrandKey, isGroupKey, mineOn, brandPrefs.fav.length, loading]);
  const toggleFavBrand = (key: string) => {
    const fav = favSet.has(key) ? brandPrefs.fav.filter((k) => k !== key) : [...brandPrefs.fav, key];
    saveBrandPrefs({ ...brandPrefs, fav });
  };
  const selectedBrand = brandSummaries.find((brand) => brand.key === selectedBrandKey) ?? null;
  // กลุ่มที่กำลังดู: เลือกแบรนด์เดียว = กลุ่มของแบรนด์นั้น · ⭐ ของฉัน = มีแบรนด์ลูกค้าปน → มุมมองงานลูกค้า · เลือก "ทั้งหมด" ของกลุ่ม = กลุ่มนั้น
  const selectedGroup: BrandGroup = selectedBrand ? (selectedBrand.own ? "own" : "customer")
    : mineOn ? (favBrands.length > 0 && favBrands.every((b) => b.own) ? "own" : "customer")
    : selectedBrandKey === GROUP_KEY.own ? "own" : "customer";
  const ownView = selectedGroup === "own";
  const scopeLabel = selectedBrand ? selectedBrand.name : mineOn ? t("⭐ แบรนด์ของฉัน", "⭐ My brands") : GROUP_LABEL[selectedGroup].all;

  const statusColumns = useMemo<StatusColumn[]>(() => {
    const known = new Set<string>();
    const columns = statusMeta.opts.map(([key, label]) => {
      known.add(key);
      return { key, label, color: statusMeta.colorHex[key] ?? "#94a3b8" };
    });
    const oldStatuses = Array.from(new Set(sheets.map((sheet) => sheet.status).filter((status) => !known.has(status))));
    return [
      ...columns,
      ...oldStatuses.map((key) => ({ key, label: tr(`สถานะเดิม: ${key}`, `Old status: ${key}`), color: "#94a3b8", old: true })),
    ];
  }, [sheets, statusMeta]);

  // ขอบเขตที่กำลังดู = แบรนด์ที่เลือก + คำค้น (ยังไม่กรองด่วน) — ใช้นับจำนวนในเมนูตัวกรอง
  const scopedSheets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sheets.filter((sheet) => {
      if (mineOn) { if (!favSet.has(brandKeyOf(sheet))) return false; }
      else if (isGroupKey) { if (sheetIsOwn(sheet) !== (selectedBrandKey === GROUP_KEY.own)) return false; }
      else if (brandKeyOf(sheet) !== selectedBrandKey) return false;
      if (q && !`${sheet.code} ${sheet.name} ${sheet.brand_name ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [selectedBrandKey, isGroupKey, mineOn, favSet, sheets, search]);
  // ใบงานของแบรนด์/กลุ่มที่เลือก (ไม่กรองคำค้น) — ใช้กับแคนวาส (การ์ดต้องไม่หายจากกระดานเพราะพิมพ์ค้นหา)
  const brandSheets = useMemo(() => sheets.filter((sheet) => {
    if (mineOn) return favSet.has(brandKeyOf(sheet));
    if (isGroupKey) return sheetIsOwn(sheet) === (selectedBrandKey === GROUP_KEY.own);
    return brandKeyOf(sheet) === selectedBrandKey;
  }), [selectedBrandKey, isGroupKey, mineOn, favSet, sheets]);
  const passQuick = (sheet: DesignSheetListItem, f: typeof quickFilter) => {
    if (f === "active") return !statusMeta.finished.has(sheet.status);
    if (f === "urgent") return isUrgent(sheet, statusMeta);
    if (f === "soon") { const dd = daysUntil(sheet.deadline); return !statusMeta.finished.has(sheet.status) && dd !== null && dd <= 7; }
    if (f === "closed") return statusMeta.finished.has(sheet.status);
    if (f === "overdue" || f === "due2" || f === "await_quote" || f === "nodl") return passPhoneFilter(sheet, f, statusMeta);
    // 🟧/🟥 กรอบวันนัด (3 สถานะ · ไม่นับแบรนด์เรา) — ปุ่มสรุปบนหัวบอร์ด
    if (f === "frame_nodate") return sheetDueFrame(sheet)?.kind === "nodate";
    if (f === "frame_overdue") return sheetDueFrame(sheet)?.kind === "overdue";
    return true;
  };
  const filteredSheets = useMemo(() => {
    const byDay = calDay ? scopedSheets.filter((s) => (s.deadline ?? "").slice(0, 10) === calDay) : scopedSheets;
    return quickFilter === "all" ? byDay : byDay.filter((s) => passQuick(s, quickFilter));
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopedSheets, quickFilter, statusMeta, calDay]);
  // ปฏิทิน: งานที่ยังไม่ปิด + มีกำหนดส่ง (ขอบเขตแบรนด์/คำค้นเดียวกับบอร์ด)
  // สีตามสถานะ (เจ้าของสั่ง 2026-11-22): ออกแบบ / กำลังทำตัวอย่าง = แดง · รอส่งลูกค้า = เหลือง · ส่งลูกค้าดูแล้ว = เขียว · นอกนั้น = เทา · ในวันเดียวกันเรียงแดงก่อน
  const calDocs = useMemo<CalDoc[]>(() => {
    const tone = (st: string) => (st === "design" || st === "revising" ? 0 : st === "quoted" ? 1 : st === "sent_customer" ? 2 : 3);
    const COLOR = ["#e11d48", "#eab308", "#16a34a", "#94a3b8"];
    return scopedSheets
      .filter((s) => s.deadline && !statusMeta.finished.has(s.status))
      .sort((a, b) => tone(a.status) - tone(b.status))
      .map((s) => ({
        id: s.id, no: s.code, sub: s.name, date: String(s.deadline).slice(0, 10),
        color: COLOR[tone(s.status)], image: sheetCoverUrl(s), label: calLabel === "code" ? s.code : s.name,
        title: `${s.code} · ${s.name}${s.brand_name ? ` · ${s.brand_name}` : ""} · ${statusMeta.map[s.status]?.label ?? s.status}`,
      }));
  }, [scopedSheets, statusMeta, calLabel]);
  const sheetById = useMemo(() => new Map(scopedSheets.map((s) => [s.id, s])), [scopedSheets]);
  // ⏰ งานที่ต้องถาม (ทุกแบรนด์ที่โหลดมา ไม่ขึ้นกับตัวกรอง) + วันในปฏิทินที่มีงานเลยกำหนด (จุดแดง)
  const dueToday = todayBangkok();
  const dueSet = useMemo(() => {
    const trig = dueTriggerStatuses(statusMeta);
    return new Set(sheets.filter((s) => isDuePromptJob(s, trig, dueToday)).map((s) => s.id));
  }, [sheets, statusMeta, dueToday]);
  const dueDays = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of scopedSheets) if (dueSet.has(s.id)) { const k = String(s.deadline).slice(0, 10); m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  }, [scopedSheets, dueSet]);
  useEffect(() => {
    if (dueRemind !== "wait" || loading || error || !canEdit) return;
    if (lineRemind === "open" || inboxOpen || createOpen) return;   // ต่อคิวหลังป๊อปไลน์ / กล่องไลน์ / ฟอร์มสร้าง
    if (lineRemind === "wait" && !(inboxCount.loaded && inboxCount.pending <= 0)) return;   // ป๊อปไลน์ยังตัดสินไม่เสร็จ
    if (dueSet.size === 0 || dueSnoozed(authUserId, dueToday)) { setDueRemind("done"); return; }
    setDueIds([...dueSet]); setDueAuto(true); setDueRemind("open");
  }, [dueRemind, loading, error, canEdit, lineRemind, inboxOpen, createOpen, inboxCount.loaded, inboxCount.pending, dueSet, authUserId, dueToday]);
  const closeDuePrompt = () => { setDueIds(null); setDueRemind("done"); };
  const filterCounts = useMemo(() => {
    const c = { all: scopedSheets.length, active: 0, urgent: 0, soon: 0, closed: 0, overdue: 0, due2: 0, await_quote: 0, nodl: 0, frame_nodate: 0, frame_overdue: 0 };
    for (const s of scopedSheets) for (const f of ["active", "urgent", "soon", "closed", "overdue", "due2", "await_quote", "nodl", "frame_nodate", "frame_overdue"] as const) if (passQuick(s, f)) c[f]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedSheets, statusMeta]);

  // แถวแบรนด์แนวนอน แยก 2 กลุ่ม: แต่ละกลุ่มโชว์ 4 อันดับแรก (ตามงานกำลังเดิน) + ที่เหลือไปอยู่ดรอปดาวน์ "อื่นๆ" ของกลุ่มนั้น
  const orderedAll = useMemo(() => {
    const idx = (k: string) => { const i = brandPrefs.order.indexOf(k); return i === -1 ? 1e6 : i; };
    return [...brandSummaries].sort((a, b) => (idx(a.key) - idx(b.key)) || (b.active - a.active));
  }, [brandSummaries, brandPrefs.order]);
  const groupView = (group: BrandGroup) => {
    const inGroup = orderedAll.filter((b) => b.own === (group === "own"));
    const visible = inGroup.filter((b) => !brandPrefs.hidden.includes(b.key));
    const hidden = inGroup.filter((b) => brandPrefs.hidden.includes(b.key));
    const others = [...visible.slice(4), ...hidden];   // ที่เหลือ + ที่ซ่อน → ไปอยู่ "อื่นๆ"
    return {
      top: visible.slice(0, 4),                        // โชว์ 4 อันดับแรกที่ไม่ซ่อน
      others,
      othersSelected: others.find((b) => b.key === selectedBrandKey) ?? null,
      active: inGroup.reduce((n, b) => n + b.active, 0),
      total: inGroup.reduce((n, b) => n + b.total, 0),
      count: inGroup.length,
    };
  };
  const groups = { customer: groupView("customer"), own: groupView("own") };
  const topBrands = [...groups.customer.top, ...groups.own.top];   // ใช้ในป๊อปตั้งค่าแบรนด์ (ป้าย "โชว์")
  const moveBrand = (key: string, dir: -1 | 1) => {
    const keys = orderedAll.map((b) => b.key);
    const i = keys.indexOf(key); if (i < 0) return;
    let j = i + dir;
    while (j >= 0 && j < keys.length && orderedAll[j].own !== orderedAll[i].own) j += dir;   // สลับเฉพาะในกลุ่มเดียวกัน
    if (j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]];
    saveBrandPrefs({ ...brandPrefs, order: keys });
  };
  const toggleHiddenBrand = (key: string) => {
    const hidden = brandPrefs.hidden.includes(key) ? brandPrefs.hidden.filter((k) => k !== key) : [...brandPrefs.hidden, key];
    saveBrandPrefs({ ...brandPrefs, hidden });
  };
  // สัญลักษณ์แบรนด์: โลโก้จริง (ถ้ามี) ไม่งั้นสี+ตัวย่อ
  const brandMark = (brand: BrandSummary, cls: string) => {
    const logo = brand.id ? brandLogos[brand.id] : undefined;
    return logo
      ? <img src={`/api/r2-image?key=${encodeURIComponent(logo)}`} alt="" className={`${cls} shrink-0 rounded-md border border-slate-100 bg-white object-contain`} />
      : <span className={`${cls} flex shrink-0 items-center justify-center rounded-md text-[10px] font-semibold text-white`} style={{ backgroundColor: brand.color }}>{brand.name.slice(0, 2).toUpperCase()}</span>;
  };
  const activeJobs = filteredSheets.filter((sheet) => !statusMeta.finished.has(sheet.status)).length;
  const urgentJobs = filteredSheets.filter((sheet) => isUrgent(sheet, statusMeta)).length;
  // โหลดมาไม่ครบทุกใบ (เกิน DASHBOARD_LIMIT) → บอกไว้ใต้หัวบอร์ด (เดิมอยู่ในการ์ดสถิติที่เอาออกแล้ว)
  const loadedLimitNote = total > sheets.length ? t(`แสดงล่าสุด ${sheets.length.toLocaleString("th-TH")} จาก ${total.toLocaleString("th-TH")} งาน`, `Showing latest ${sheets.length.toLocaleString("th-TH")} of ${total.toLocaleString("th-TH")} jobs`) : null;

  const allBoardColumns = statusColumns.map((column) => ({
    ...column,
    // ใบที่เลยวันนัดขึ้นก่อน (เลยนานสุดก่อน) ตามด้วยใบที่ยังไม่นัดวัน — lib/design-due-frame
    sheets: sortByDueFrame(filteredSheets.filter((sheet) => sheet.status === column.key), sheetDueFrame),
  }))
    // แบรนด์เรา: ตัดสถานะ "เฉพาะงานลูกค้า" (ตั้งที่ปุ่มจัดการสถานะ) — ถ้ามีงานค้างอยู่ในสถานะนั้น โชว์ต่อพร้อมเตือน งานไม่หาย
    .filter((column) => !ownView || !statusMeta.customerOnly.has(column.key) || column.sheets.length > 0)
    .map((column) => (ownView && statusMeta.customerOnly.has(column.key) ? { ...column, notForOwn: true } : column));
  // บอร์ด/แท็บสถานะมือถือ ใช้เฉพาะคอลัมน์ที่ไม่ได้ซ่อน · ที่ซ่อนไว้เปิดกลับได้จากปุ่ม 👁 (สถิติด้านบนยังนับทุกสถานะ)
  const hiddenSet = new Set(hiddenCols);
  const boardColumns = allBoardColumns.filter((c) => !hiddenSet.has(c.key));
  const foldCols = boardColumns.map((c) => ({ key: c.key, count: c.sheets.length }));
  const foldedSet = effectiveFoldedCols(foldCols, foldedCols, openedCols);
  const autoFoldedSet = autoFoldedCols(foldCols, foldedCols, openedCols);
  const toggleFoldCol = (key: string) => {
    const col = foldCols.find((c) => c.key === key) ?? { key, count: 1 };
    const next = toggleFold(col, foldedRef.current, openedRef.current);
    saveFoldedCols(next.folded);
    if (next.opened.join("|") !== openedRef.current.join("|")) saveOpenedCols(next.opened);
  };
  const hiddenBoardColumns = allBoardColumns.filter((c) => hiddenSet.has(c.key));
  // มือถือ: สถานะที่เลือกดูอยู่ (ค่าเริ่มต้น = คอลัมน์แรก)
  const phoneCol = boardColumns.find((c) => c.key === phoneStatus) ?? boardColumns[0] ?? null;
  // ป้ายสถานะสำหรับมุมมองการ์ด (ไม่มีคอลัมน์ → โชว์สถานะเป็น badge บนการ์ด)
  const statusInfo = useMemo(() => {
    const m = new Map<string, { label: string; color: string }>();
    for (const c of statusColumns) m.set(c.key, { label: c.label, color: c.color });
    return m;
  }, [statusColumns]);

  // ── Brand Theme (ระบบกลาง) — ใช้ของกลาง useBrandTheme + <BrandThemedShell> (หน้าอื่น reuse ได้เหมือนกัน) ──
  const [themeBuilderOpen, setThemeBuilderOpen] = useState(false);
  const [themeReloadKey, setThemeReloadKey] = useState(0);   // bump หลังเผยแพร่ → โหลดธีมใหม่
  const selectedBrandId = selectedBrand?.id ?? null;
  const brandTheme = useBrandTheme(selectedBrandId, themeReloadKey);

  function refreshDashboard() {
    setMoveMessage(null);
    setRefreshKey((key) => key + 1);
  }

  // ปุ่ม "ย้อนกลับ" เรียกทีหลัง 0-5 วิ → ต้องใช้ฟังก์ชันของรอบ render ล่าสุด (ไม่งั้นอ่าน sheets เก่า แล้วคิดว่าสถานะตรงอยู่แล้ว ไม่ยอมย้าย)
  const latest = useRef({ moveSheetToStatus, moveSheetDeadline, toggleHiddenBrand, toggleFavBrand });
  latest.current = { moveSheetToStatus, moveSheetDeadline, toggleHiddenBrand, toggleFavBrand };

  async function moveSheetToStatus(sheetId: string, nextStatus: string, isUndo = false) {
    const sheet = sheets.find((item) => item.id === sheetId);
    if (!sheet || sheet.status === nextStatus || movingSheetId) return;

    const previousSheets = sheets;
    const prevStatus = sheet.status;
    const nextLabel = statusMeta.map[nextStatus]?.label ?? nextStatus;

    setMovingSheetId(sheetId);
    setMoveMessage(null);
    setSheets((items) => items.map((item) => (
      item.id === sheetId ? { ...item, status: nextStatus, updated_at: new Date().toISOString() } : item
    )));

    try {
      const response = await apiFetch(`/api/design-sheets/${encodeURIComponent(sheetId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await response.json() as { error?: string | null };
      if (!response.ok || json.error) throw new Error(json.error || t("\u0e22\u0e49\u0e32\u0e22\u0e2a\u0e16\u0e32\u0e19\u0e30\u0e44\u0e21\u0e48\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08", "Couldn't move status"));
      if (isUndo) say("success", t(`\u0e22\u0e49\u0e2d\u0e19\u0e01\u0e25\u0e31\u0e1a\u0e41\u0e25\u0e49\u0e27 \u2014 ${sheet.code} \u0e01\u0e25\u0e31\u0e1a\u0e44\u0e1b ${nextLabel}`, `Undone \u2014 ${sheet.code} back to ${nextLabel}`));
      else say("success", t(`\u0e22\u0e49\u0e32\u0e22 ${sheet.code} \u0e44\u0e1b ${nextLabel} \u0e41\u0e25\u0e49\u0e27`, `Moved ${sheet.code} to ${nextLabel}`), () => void latest.current.moveSheetToStatus(sheetId, prevStatus, true));
    } catch (e) {
      setSheets(previousSheets);
      say("error", e instanceof Error ? e.message : t("\u0e22\u0e49\u0e32\u0e22\u0e2a\u0e16\u0e32\u0e19\u0e30\u0e44\u0e21\u0e48\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08", "Couldn't move status"));
    } finally {
      setMovingSheetId(null);
      setDraggingSheetId(null);
      setDropTargetStatus(null);
    }
  }

  // \u0e25\u0e32\u0e01\u0e01\u0e32\u0e23\u0e4c\u0e14\u0e21\u0e32\u0e27\u0e32\u0e07\u0e1a\u0e19\u0e27\u0e31\u0e19\u0e43\u0e19\u0e1b\u0e0f\u0e34\u0e17\u0e34\u0e19 = \u0e40\u0e25\u0e37\u0e48\u0e2d\u0e19\u0e01\u0e33\u0e2b\u0e19\u0e14\u0e2a\u0e48\u0e07 (\u0e21\u0e35\u0e22\u0e49\u0e2d\u0e19\u0e01\u0e25\u0e31\u0e1a 5 \u0e27\u0e34) \u2014 \u0e1a\u0e31\u0e19\u0e17\u0e36\u0e01\u0e1c\u0e48\u0e32\u0e19 API \u0e43\u0e1a\u0e07\u0e32\u0e19\u0e40\u0e14\u0e34\u0e21 (\u0e25\u0e07\u0e1b\u0e23\u0e30\u0e27\u0e31\u0e15\u0e34\u0e43\u0e2b\u0e49\u0e40\u0e2d\u0e07)
  async function moveSheetDeadline(sheetId: string, day: string | null, isUndo = false) {
    const sheet = sheets.find((item) => item.id === sheetId);
    setDraggingSheetId(null);
    if (!sheet || movingSheetId) return;
    const prev = sheet.deadline ? String(sheet.deadline).slice(0, 10) : null;
    if (prev === day) return;
    const label = day ? new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : t("\u0e44\u0e21\u0e48\u0e21\u0e35\u0e01\u0e33\u0e2b\u0e19\u0e14", "no deadline");
    setMovingSheetId(sheetId);
    setSheets((items) => items.map((it) => (it.id === sheetId ? { ...it, deadline: day } : it)));
    try {
      const response = await apiFetch(`/api/design-sheets/${encodeURIComponent(sheetId)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deadline: day }),
      });
      const json = await response.json() as { error?: string | null };
      if (!response.ok || json.error) throw new Error(json.error || t("\u0e40\u0e25\u0e37\u0e48\u0e2d\u0e19\u0e01\u0e33\u0e2b\u0e19\u0e14\u0e2a\u0e48\u0e07\u0e44\u0e21\u0e48\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08", "Couldn't change the deadline"));
      if (isUndo) say("success", t(`\u0e22\u0e49\u0e2d\u0e19\u0e01\u0e25\u0e31\u0e1a\u0e41\u0e25\u0e49\u0e27 \u2014 ${sheet.code} \u0e01\u0e33\u0e2b\u0e19\u0e14\u0e2a\u0e48\u0e07 ${label}`, `Undone \u2014 ${sheet.code} due ${label}`));
      else say("success", t(`\u0e40\u0e25\u0e37\u0e48\u0e2d\u0e19\u0e01\u0e33\u0e2b\u0e19\u0e14\u0e2a\u0e48\u0e07 ${sheet.code} \u0e40\u0e1b\u0e47\u0e19 ${label} \u0e41\u0e25\u0e49\u0e27`, `${sheet.code} now due ${label}`), () => void latest.current.moveSheetDeadline(sheetId, prev, true));
    } catch (e) {
      setSheets((items) => items.map((it) => (it.id === sheetId ? { ...it, deadline: sheet.deadline } : it)));
      say("error", e instanceof Error ? e.message : t("\u0e40\u0e25\u0e37\u0e48\u0e2d\u0e19\u0e01\u0e33\u0e2b\u0e19\u0e14\u0e2a\u0e48\u0e07\u0e44\u0e21\u0e48\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08", "Couldn't change the deadline"));
    } finally {
      setMovingSheetId(null);
    }
  }

  // ⏰ ป๊อปถามงานถึงกำหนดส่ง → บันทึกผ่าน API ใบงานเดิม (ตรวจสถานะกับ workflow + ลงประวัติ จาก→เป็น ให้เอง)
  //   เหตุผล (ถ้าพิมพ์) ลงคอมเมนต์ใบงาน · คืนฟังก์ชันย้อนกลับ (คืนค่าเดิมทีละใบ) · แจ้งผลมุมจอมีปุ่มย้อนกลับ
  const applyDue: DueApply = async (actions) => {
    const prev = new Map(actions.map((a) => { const s = sheets.find((x) => x.id === a.id); return [a.id, { status: s?.status, deadline: s?.deadline ?? null }]; }));
    const patchOne = async (id: string, body: Record<string, unknown>) => {
      const r = await apiFetch(`/api/design-sheets/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({})) as { error?: string | null };
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
    };
    const ok: typeof actions = [];
    let failMsg = "";
    for (const a of actions) {
      try { await patchOne(a.id, a.patch); ok.push(a); }
      catch (e) { failMsg = e instanceof Error ? e.message : String(e); }
    }
    if (ok.length) setSheets((items) => items.map((it) => { const a = ok.find((x) => x.id === it.id); return a ? { ...it, ...a.patch, updated_at: new Date().toISOString() } : it; }));
    for (const a of ok) if (a.reason) {
      const head = a.kind === "postpone" ? t(`เลื่อนกำหนดส่ง → ${a.patch.deadline}`, `Due date moved → ${a.patch.deadline}`) : t("ยกเลิกงาน", "Job cancelled");
      void apiFetch(`/api/design-sheets/${encodeURIComponent(a.id)}/comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: `[${head}] ${a.reason}` }) }).catch(() => {});
    }
    if (!ok.length) { say("error", failMsg || t("บันทึกไม่สำเร็จ", "Couldn't save")); return null; }
    let undone = false;
    const undo = async () => {
      if (undone) return; undone = true;
      const back: string[] = [];
      for (const a of ok) {
        const p = prev.get(a.id); if (!p) continue;
        const body: Record<string, unknown> = {};
        if (a.patch.status !== undefined) body.status = p.status;
        if (a.patch.deadline !== undefined) body.deadline = p.deadline ? String(p.deadline).slice(0, 10) : null;
        try { await patchOne(a.id, body); back.push(a.id); } catch { /* แจ้งรวมด้านล่าง */ }
      }
      setSheets((items) => items.map((it) => { const p = back.includes(it.id) ? prev.get(it.id) : null; return p ? { ...it, status: p.status ?? it.status, deadline: p.deadline } : it; }));
      if (back.length === ok.length) say("success", t(`ย้อนกลับแล้ว ${back.length} งาน`, `Undone ${back.length} job(s)`));
      else say("error", t(`ย้อนกลับได้ ${back.length}/${ok.length} งาน — ลองแก้เองในใบงาน`, `Undid ${back.length}/${ok.length} — fix the rest in the job`));
    };
    const label = ok.length > 1 ? t(`บันทึกแล้ว ${ok.length} งาน`, `Saved ${ok.length} jobs`)
      : ok[0].kind === "postpone" ? t("เลื่อนกำหนดส่งแล้ว", "Due date moved") : ok[0].kind === "cancel" ? t("ยกเลิกงานแล้ว", "Job cancelled") : t("ย้ายสถานะแล้ว", "Status moved");
    say(ok.length < actions.length ? "error" : "success", ok.length < actions.length ? `${label} · ${t("บางงานไม่สำเร็จ", "some failed")}: ${failMsg}` : label, () => void undo());
    return undo;
  };

  function handleCardDragStart(event: DragEvent<HTMLDivElement>, sheet: DesignSheetListItem) {
    event.dataTransfer.setData("text/plain", sheet.id);
    event.dataTransfer.effectAllowed = "move";
    setDraggingSheetId(sheet.id);
  }

  function handleColumnDragOver(event: DragEvent<HTMLDivElement>, column: StatusColumn) {
    if (column.old || column.notForOwn || movingSheetId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dropTargetStatus !== column.key) setDropTargetStatus(column.key);
  }

  function handleColumnDragLeave(event: DragEvent<HTMLDivElement>, column: StatusColumn) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    if (dropTargetStatus === column.key) setDropTargetStatus(null);
  }

  function handleColumnDrop(event: DragEvent<HTMLDivElement>, column: StatusColumn) {
    if (column.old || column.notForOwn) return;
    event.preventDefault();
    const sheetId = event.dataTransfer.getData("text/plain");
    setDropTargetStatus(null);
    if (sheetId) void moveSheetToStatus(sheetId, column.key);
  }

  // ── แถบเมนูจอคอม/แท็บเล็ต (ของกลาง components/menu-bar) — แทนปุ่มเรียงยาวเดิม · ไอคอนเส้น ไม่มีอีโมจิสี ──
  const FILTER_DEFS = [
    { key: "all", label: t("ทั้งหมด", "All"), icon: "list" },
    { key: "active", label: t("กำลังทำ", "In progress"), icon: "hourglass" },
    { key: "urgent", label: t("ด่วน", "Urgent"), icon: "alert-triangle" },
    { key: "soon", label: t("ใกล้กำหนด (7 วัน)", "Due within 7 days"), icon: "clock" },
    { key: "closed", label: t("ปิดงานแล้ว", "Closed"), icon: "circle-check" },
    { key: "frame_nodate", label: t("ยังไม่นัดวัน (กรอบส้ม)", "No due date (orange frame)"), icon: "calendar" },
    { key: "frame_overdue", label: t("เลยวันนัด (กรอบแดง)", "Past due (red frame)"), icon: "alert-triangle" },
  ] as const;
  const activeFilter = FILTER_DEFS.find((f) => f.key === quickFilter) ?? FILTER_DEFS[0];
  const allFolded = boardColumns.length > 0 && boardColumns.every((c) => foldedSet.has(c.key));
  // ปุ่มสลับมุมมองที่เห็นตลอด (จอคอม = มีชื่อ · มือถือ = ไอคอน) — เจ้าของหา "ไอเดีย" ในเมนูมุมมองไม่เจอ (2026-11-12)
  const VIEW_TABS = [
    ["board", "i:layout-kanban", t("บอร์ด", "Board"), t("บอร์ดตามสถานะ", "Board by status")],
    ["gallery", "i:photo", t("การ์ดรูป", "Cards"), t("การ์ดรูปใหญ่", "Large image cards")],
    ["ideas", "i:bulb", t("ไอเดีย", "Ideas"), t("ไอเดีย (ยังไม่ใช่งานจริง) + รอคัดจากไลน์", "Ideas (not real jobs yet) + from LINE")],
    ["canvas", "i:brush", t("แคนวาส", "Canvas"), t("กระดานแคนวาสของแบรนด์ — โซนสถานะ + รูป/ลิงก์อ้างอิง", "Brand canvas — status zones + reference images/links")],
  ] as const;
  // ตั้ง/ล้าง มุมมองเริ่มต้นของแบรนด์ที่เลือก (ทั้งทีม · ต้องมีสิทธิ์แก้ใบงาน) — บันทึกทั้งก้อนลง ui_config (มีประวัติ setting_change)
  const brandViewLabel = (m: ViewMode) => VIEW_TABS.find(([k]) => k === m)?.[2] ?? m;
  const saveBrandView = (key: string, mode: ViewMode | null) => {
    const next = { ...brandViews };
    if (mode) next[key] = mode; else delete next[key];
    setBrandViews(next);
    void apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: BRAND_VIEWS_KEY, value: { views: next } }) })
      .then((r) => { if (!r.ok) throw new Error(); say("success", mode ? t(`ตั้ง "${brandViewLabel(mode)}" เป็นมุมมองเริ่มต้นของ ${scopeLabel} แล้ว`, `"${brandViewLabel(mode)}" is now the default view for ${scopeLabel}`) : t(`ล้างมุมมองเริ่มต้นของ ${scopeLabel} แล้ว`, `Cleared the default view for ${scopeLabel}`)); })
      .catch(() => { setBrandViews(brandViews); say("error", t("บันทึกมุมมองเริ่มต้นไม่สำเร็จ", "Couldn't save the default view")); });
  };
  const toolbarMenus: MenuDef[] = ([
    {
      key: "filter", icon: "filter", width: 230,
      label: quickFilter === "all" ? t("ตัวกรอง", "Filter") : `${t("ตัวกรอง", "Filter")}: ${activeFilter.label}`,
      active: quickFilter !== "all", onClear: () => setQuickFilter("all"), clearLabel: t("ล้างตัวกรอง", "Clear filter"),
      items: FILTER_DEFS.map((f): MenuItem => ({ type: "radio", key: f.key, label: f.label, icon: f.icon, checked: quickFilter === f.key, onSelect: () => setQuickFilter(f.key), hint: filterCounts[f.key] })),
    },
    {
      key: "work", icon: "bolt", label: t("ทำงาน", "Actions"), width: 240,
      items: [
        ...(canTasks ? [{ key: "board", icon: "presentation", label: t("ส่งขึ้นกระดาน", "Send to board"), title: t("ติ๊กเลือกใบงานแล้วส่งขึ้นกระดานวางแผนของแคมเปญ", "Select sheets and send them to a campaign planning board"), onSelect: () => startPick("board") }] : []),
        ...(canOrder ? [{ key: "order", icon: "shopping-cart", label: t("ลงออเดอร์", "Add orders"), title: t("ติ๊กเลือกใบงานแล้วลงเป็นออเดอร์ลูกค้า (ใบสั่งขาย) + จับชุด", "Select sheets and add them as customer orders"), onSelect: () => startPick("order") }] : []),
        ...(canEdit ? [
          ...(canTasks || canOrder ? [{ type: "divider", key: "d1" }] : []),
          { type: "submenu", key: "summary", icon: "file-text", label: t("สรุปงาน", "Summary"), width: 320, bare: true,
            render: (close: () => void) => <SummaryListMenu reloadKey={summaryReload} onNew={() => { close(); startPick("summary"); }} onOpen={(id) => { close(); openSummary(id); }} onViewAll={() => { close(); setSummaryBrowserOpen(true); }} /> },
        ] : []),
      ] as MenuItem[],
    },
    {
      key: "view", icon: "layout-dashboard", label: t("มุมมอง", "View"), width: 240,
      items: [
        { type: "radio", key: "v-board", icon: "layout-kanban", label: t("บอร์ดตามสถานะ", "Board by status"), checked: viewMode === "board", onSelect: () => changeViewMode("board") },
        { type: "radio", key: "v-gallery", icon: "photo", label: t("การ์ดรูปใหญ่", "Large image cards"), checked: viewMode === "gallery", onSelect: () => changeViewMode("gallery") },
        { type: "radio", key: "v-ideas", icon: "bulb", label: t("ไอเดีย (ยังไม่ใช่งานจริง)", "Ideas (not real jobs yet)"), checked: viewMode === "ideas", onSelect: () => changeViewMode("ideas"), hint: ideaInbox > 0 ? ideaInbox : undefined },
        { type: "radio", key: "v-canvas", icon: "brush", label: t("แคนวาสของแบรนด์", "Brand canvas"), checked: viewMode === "canvas", onSelect: () => changeViewMode("canvas") },
        ...(canEdit ? [
          { type: "divider", key: "d-bv" },
          { type: "section", key: "s-bv", label: t(`มุมมองเริ่มต้นของ ${scopeLabel}`, `Default view for ${scopeLabel}`) },
          ...(brandViews[selectedBrandKey] === viewMode ? [] : [{ key: "bv-set", icon: "pin", label: t(`ตั้ง "${brandViewLabel(viewMode)}" เป็นค่าเริ่มต้น`, `Make "${brandViewLabel(viewMode)}" the default`), onSelect: () => saveBrandView(selectedBrandKey, viewMode),
            title: t("ทั้งทีมกดแบรนด์นี้แล้วเปิดมาเป็นมุมมองนี้ (แต่ละคนยังสลับเองได้)", "Everyone opening this brand starts in this view (each person can still switch)") }]),
          ...(brandViews[selectedBrandKey] ? [{ key: "bv-clear", icon: "x", label: t(`ล้างค่าเริ่มต้น (ตอนนี้: ${brandViewLabel(brandViews[selectedBrandKey])})`, `Clear default (now: ${brandViewLabel(brandViews[selectedBrandKey])})`), onSelect: () => saveBrandView(selectedBrandKey, null) }] : []),
        ] : []),
        ...(viewMode !== "ideas" ? [{ type: "divider", key: "d1" }] : []),
        ...(viewMode === "board" ? [
          { type: "section", key: "s-size", label: t("ขนาดการ์ด", "Card size") },
          { type: "radio", key: "c-compact", icon: "layout-grid", label: t("การ์ดเล็ก (มีรูป)", "Small cards (with image)"), checked: cardSize === "compact", onSelect: () => changeCardSize("compact") },
          { type: "radio", key: "c-row", icon: "list", label: t("แถวย่อ", "Compact rows"), checked: cardSize === "row", onSelect: () => changeCardSize("row") },
          { type: "section", key: "s-img", label: t("ขนาดรูปบนการ์ด", "Card image size") },
          { type: "radio", key: "img-s", icon: "photo", label: t("รูปเล็ก", "Small image"), checked: cardImg === "s", onSelect: () => changeCardImg("s") },
          { type: "radio", key: "img-m", icon: "photo", label: t("รูปกลาง", "Medium image"), checked: cardImg === "m", onSelect: () => changeCardImg("m") },
          { type: "radio", key: "img-l", icon: "photo", label: t("รูปใหญ่", "Large image"), checked: cardImg === "l", onSelect: () => changeCardImg("l") },
          { key: "card-fields", icon: "settings", label: t("การ์ดโชว์อะไรบ้าง…", "Card fields…"), hint: cardLayout.fields ? t("ตั้งแล้ว", "Custom") : undefined, onSelect: () => setCardLayoutOpen(true),
            title: t("เลือกช่องที่โชว์บนการ์ด + เรียงลำดับ (ของฉัน หรือค่าเริ่มต้นทั้งทีม) · ไม่ติ๊กรูปปก = การ์ดไม่มีรูป", "Choose and order the fields on each card") },
          { type: "divider", key: "d2" },
          { type: "submenu", key: "cols", icon: "columns", label: t("คอลัมน์ที่โชว์", "Columns shown"), width: 260,
            hint: hiddenBoardColumns.length ? t(`ซ่อน ${hiddenBoardColumns.length}`, `${hiddenBoardColumns.length} hidden`) : undefined,
            render: () => (
              <div className="p-0.5">
                <div className="px-2 py-1 text-[11px] font-medium text-slate-400">{t("ติ๊ก = โชว์บนบอร์ด", "Checked = shown on the board")}</div>
                {allBoardColumns.map((c) => (
                  <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100">
                    <input type="checkbox" checked={!hiddenSet.has(c.key)} onChange={() => toggleHiddenCol(c.key)} className="h-3.5 w-3.5" />
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    <span className="text-[11px] tabular-nums text-slate-400">{c.sheets.length}</span>
                  </label>
                ))}
                <div className="mt-1 flex gap-1 border-t border-slate-100 pt-1.5">
                  <button type="button" onClick={() => saveHiddenCols([])} className="h-7 flex-1 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50">{t("แสดงทั้งหมด", "Show all")}</button>
                  <button type="button" onClick={() => saveHiddenCols(DEFAULT_HIDDEN_COLS)} className="h-7 flex-1 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50">{t("ค่าเริ่มต้น", "Default")}</button>
                </div>
              </div>
            ) },
          ...(allFolded ? [] : [{ key: "fold-all", icon: "minus", label: t("พับทุกคอลัมน์", "Fold all columns"), onSelect: () => saveFoldedCols(boardColumns.map((c) => c.key)) }]),
          ...(foldedSet.size > 0 ? [{ key: "unfold-all", icon: "maximize", label: t("กางทุกคอลัมน์", "Expand all columns"), hint: foldedSet.size, onSelect: () => { saveFoldedCols([]); saveOpenedCols(foldCols.filter((c) => c.count === 0).map((c) => c.key)); } }] : []),
        ] : viewMode === "gallery" ? [
          { type: "submenu", key: "gcols", icon: "layout-grid", label: t("การ์ดต่อแถว", "Cards per row"), hint: galleryCols, width: 220,
            render: () => <div className="p-2"><GalleryColumnsControl cols={galleryCols} onChange={setGalleryCols} /></div> },
        ] : []),
        { type: "divider", key: "d3" },
        { type: "toggle", key: "strip", icon: "color-swatch", label: t("แถบสีแบรนด์", "Brand strip"), on: brandStrip, onSelect: toggleBrandStrip,
          title: t("แถบสีแบรนด์ด้านซ้ายการ์ด (จำค่าของคุณ) — เปลี่ยนสีแบรนด์ได้ที่เมนูแบรนด์", "Brand color strip on the left of each card (remembered for you)") },
      ] as MenuItem[],
    },
    {
      key: "settings", icon: "settings", label: t("ตั้งค่า", "Settings"), width: 230,
      items: [
        ...(isDesktop ? [{ type: "submenu", key: "hover", icon: "eye", label: t("ชี้การ์ดแล้วโชว์", "Card hover preview"), hint: hoverPref.on ? t("เปิด", "On") : t("ปิด", "Off"), width: 300,
          render: () => <SheetHoverSettingsPanel pref={hoverPref} /> }] : []),
        { key: "card-fields-s", icon: "layout-grid", label: t("ตั้งค่าการ์ด (โชว์อะไรบ้าง)", "Card fields"), hint: cardLayout.fields ? t("ตั้งแล้ว", "Custom") : undefined, onSelect: () => setCardLayoutOpen(true) },
        { key: "status", icon: "arrows-shuffle", label: t("จัดการสถานะ", "Manage statuses"), onSelect: () => setStatusMgr(true) },
        ...(canEdit ? [{ key: "checklist", icon: "list-check", label: t("Checklist งานใหม่", "New job checklist"), onSelect: () => setChecklistCfg(true),
          title: t("ข้อ ⏳ รออะไรอยู่ ที่ใส่ให้ทุกงานใหม่ (ตอนสร้างงานยังติ๊กออก/เพิ่มเฉพาะงานได้)", "Checklist items added to every new job") }] : []),
        { key: "brands", icon: "tag", label: t("ตั้งค่าแบรนด์", "Brand settings"), onSelect: () => setBrandSettingsOpen(true) },
        ...(isAdmin ? [{ key: "line-group", icon: "chat", label: t("กลุ่มไลน์ส่งงาน", "LINE jobs group"), onSelect: () => setLineSetupOpen(true) }] : []),
      ] as MenuItem[],
    },
  ] as MenuDef[]).filter((m) => m.items.some((i) => i.type !== "divider" && i.type !== "section"));

  // การ์ดใบงาน (ของกลางในโมดูล ./dashboard-cards) — แกลเลอรี/บอร์ด ใช้ค่าร่วมชุดเดียวกัน
  // ⏳ ติ๊ก "รออะไรอยู่" บนการ์ด → อัปเดตสรุปของใบนั้นในรายการทันที (ไม่ต้องโหลดทั้งหน้า)
  const onWaitingChange = (id: string, s: ChecklistSummary) => setSheets((items) => items.map((it) => (it.id === id ? { ...it, waiting_items: s } : it)));
  // มือถือ/แท็บเล็ต + มีสิทธิ์แก้: กดค้างที่การ์ด = เปลี่ยนสถานะเร็ว (จอคอมใช้ลากการ์ดเหมือนเดิม)
  // 🖱️ เมนูคลิกขวา (ของกลาง components/context-menu · คำสั่งอยู่ ./card-menu) — คอม = คลิกขวาการ์ด · มือถือ = กดค้างการ์ด (แผ่นล่าง)
  //    โหมดเลือกหลายใบ: คลิกขวาการ์ดที่เลือกไว้ = ทำทั้งชุด
  const ctx = useContextMenu();
  const cardMenu = useSheetCardMenu({
    t, sheets, setSheets, statusMeta, canEdit, canTasks, canCreate: canCreateSku, isDesktop, say,
    moveStatus: (id, st) => void latest.current.moveSheetToStatus(id, st),
    moveDeadline: (id, day) => void latest.current.moveSheetDeadline(id, day),
    openDetail: (id) => openDetail(id),
    openSku: (id) => { if (isDesktop) { setOpenAction("sku"); openDetail(id); } else router.push(`/master/design-sheets?open=${encodeURIComponent(id)}&action=sku`); },
    openQuickStatus: (s) => setQuickStatusFor(s),
    sendToBoard: (ids) => setBoardIds(ids),
    startSelect: (id) => { setPickPurpose("select"); setPickedIds(new Set([id])); setPickMode(true); },
    silentRefresh,
    openMerge: (ids) => setMergeIds(ids),
  });
  const sheetMenuTitle = (s: DesignSheetListItem) => `${s.code} · ${s.name}`;
  const openBatchMenu = (at: { clientX: number; clientY: number } | null) => {
    const ids = Array.from(pickedIds);
    ctx.open(at, cardMenu.itemsForBatch(ids), { title: t(`เลือกไว้ ${ids.length} ใบ`, `${ids.length} selected`) });
  };
  const onCardMenu = isDesktop ? (s: DesignSheetListItem, e: { clientX: number; clientY: number }) => {
    if (pickMode && pickedIds.size > 0 && pickedIds.has(s.id)) { openBatchMenu(e); return; }
    ctx.open(e, cardMenu.itemsForSheet(s), { title: sheetMenuTitle(s) });
  } : undefined;
  const onCardLongPress = !isDesktop && !pickMode ? (s: DesignSheetListItem) => ctx.open(null, cardMenu.itemsForSheet(s), { title: sheetMenuTitle(s), sheet: true }) : undefined;
  // คลิกขวาวันในปฏิทิน: เพิ่มงานส่งวันนั้น · สรุปวันนั้นเป็นรูป · ดูงานวันนั้น
  const dayMenuItems = (day: string): ContextMenuItem[] => [
    { key: "add", icon: "plus", label: t("เพิ่มงาน กำหนดส่งวันนี้", "Add a job due this day"), shortcut: "A", onSelect: () => { setCreatePrefill({ deadline: day }); setCreateOpen(true); } },
    { key: "summary", icon: "photo", label: t("สรุปงานส่งวันนี้เป็นรูป", "Summarize this day as an image"), shortcut: "R", onSelect: () => { setSummaryRange({ from: day, to: day }); setSummaryOpen(true); } },
    { key: "filter", icon: "filter", label: calDay === day ? t("เลิกกรองวันนี้", "Clear day filter") : t("ดูเฉพาะงานวันนี้", "Show only this day"), shortcut: "F", onSelect: () => setCalDay((cur) => (cur === day ? null : day)) },
  ];
  // คลิกขวาแบรนด์ (แถบซ้าย): เพิ่มงาน · ติดดาว · ซ่อน (ย้อนกลับได้)
  const brandMenuItems = (key: string, name: string): ContextMenuItem[] => {
    const fav = brandPrefs.fav.includes(key);
    return [
      { key: "view", icon: "eye", label: t("ดูงานแบรนด์นี้", "Show this brand"), shortcut: "Enter", onSelect: () => pickBrand(key) },
      { key: "add", icon: "plus", label: t("เพิ่มงานให้แบรนด์นี้", "Add a job for this brand"), shortcut: "A", onSelect: () => { pickBrand(key); openAddJob(); } },
      { key: "star", icon: "star", label: fav ? t("เอาออกจากแบรนด์ของฉัน", "Unstar") : t("ติดดาว (แบรนด์ของฉัน)", "Star (my brands)"), shortcut: "S", onSelect: () => toggleFavBrand(key) },
      { key: "hide", icon: "eye-off", label: t("ซ่อนแบรนด์นี้", "Hide this brand"), shortcut: "H", onSelect: () => {
        toggleHiddenBrand(key);
        say("success", t(`ซ่อน ${name} แล้ว (โชว์คืนได้ที่ตั้งค่าแบรนด์)`, `Hid ${name} (show again in brand settings)`), () => latest.current.toggleHiddenBrand(key));
      } },
    ];
  };
  const cardProps = { statusInfo, statusMeta, pickedIds, pickMode, canPick, noPickLabel, togglePicked, openDetail, hoverPref, hoverOn, brandTheme, canEditWaiting: canEdit, onWaitingChange, brandStrip, onLongPress: onCardLongPress, onCardMenu,
    onSetDeadline: canEdit ? (s: DesignSheetListItem, day: string) => void moveSheetDeadline(s.id, day) : undefined };
  // ป้าย "SAMPLE +n" = รูปใหม่จากอัลบั้ม SAMPLE ที่ยังไม่ได้เปิดดู (เปิดใบงานแล้วหาย) — บอร์ดจอคอม + การ์ดมือถือ
  const withSampleBadge = (sheet: DesignSheetListItem, card: ReactNode) => {
    const fresh = sampleSynced[sheet.id] ? unseenCount(sampleSynced[sheet.id], sampleSeen[sheet.id]) : 0;
    if (!fresh) return card;
    return (
      <div key={sheet.id} className="relative">
        {card}
        <span className="pointer-events-none absolute -top-1.5 right-1 z-[5] rounded-full bg-amber-500 px-1.5 py-px text-[10px] font-semibold text-white shadow"
          title={tr(`รูปใหม่จาก SAMPLE Images ${fresh} รูป`, `${fresh} new SAMPLE photo(s)`)}>SAMPLE +{fresh}</span>
      </div>
    );
  };
  const renderGalleryCard = (sheet: DesignSheetListItem) => withSampleBadge(sheet, <GalleryCard key={sheet.id} sheet={sheet} {...cardProps} />);
  // หน้า "วันนี้" (มือถือ) ใช้การ์ดแถวย่อเสมอ — ตัวเดียวกับบอร์ด
  const renderRowCard = (sheet: DesignSheetListItem) => (
    <BoardCard key={sheet.id} sheet={sheet} {...cardProps} draggingSheetId={null} movingSheetId={movingSheetId} cardSize="row" isDesktop={isDesktop}
      handleCardDragStart={handleCardDragStart} setDraggingSheetId={setDraggingSheetId} setDropTargetStatus={setDropTargetStatus}
      cardFields={cardLayout.fields} imgSize={cardImg} />
  );
  const renderBoardCard = (sheet: DesignSheetListItem) => {
    const card = (
      <BoardCard key={sheet.id} sheet={sheet} {...cardProps} draggingSheetId={draggingSheetId} movingSheetId={movingSheetId} cardSize={cardSize} isDesktop={isDesktop}
        handleCardDragStart={handleCardDragStart} setDraggingSheetId={setDraggingSheetId} setDropTargetStatus={setDropTargetStatus}
        cardFields={cardLayout.fields} imgSize={cardImg} />
    );
    return withSampleBadge(sheet, card);
  };
  // 📌 ปฏิทินปักหมุด: รู้ว่า "ค้างอยู่" ไหม (จุดอ้างอิงเหนือปฏิทินเลื่อนพ้นหัวหน้า) + วัดความสูง → หัวคอลัมน์บอร์ดค้างต่อใต้ปฏิทิน
  const calPinOn = calPinned && isDesktop;
  useEffect(() => {
    const el = calSentinel.current;
    if (!calPinOn || !el || typeof IntersectionObserver === "undefined") { setCalStuck(false); return; }
    const io = new IntersectionObserver(([e]) => setCalStuck(!e.isIntersecting && e.boundingClientRect.top < (sticky.below ?? 0) + 1),
      { rootMargin: `-${Math.max(0, Math.round(sticky.below ?? 0))}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [calPinOn, sticky.below, viewMode]);
  useEffect(() => {
    const el = calBox.current;
    if (!calPinOn || !el || typeof ResizeObserver === "undefined") { setCalH(0); return; }
    const ro = new ResizeObserver(() => setCalH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [calPinOn, viewMode]);
  const menuItem = "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50";

  // เนื้อหาทั้งหน้า (ไม่รวมป๊อปอัป/แถบล่างที่ portal ออกไป) — ถ้าเลือกดูแบบมือถือ/แท็บเล็ตบนจอที่กว้างกว่า
  // DevicePreviewFrame จะครอบเป็นกรอบเครื่อง + QR · ถ้าเปิดบนเครื่องจริงอยู่แล้ว = เรนเดอร์ตรง ๆ
  const body = (
      /* จำกัดความกว้างเนื้อหา + จัดกลางจอ (เจ้าของขอ) — จอกว้างมากถ้ายืดเต็มจะกวาดตาไกล อ่านยาก */
      <div className={`mx-auto w-full max-w-screen-2xl ${isPhone ? "px-3 py-3" : isDesktop ? "px-6 py-5" : "px-4 py-4"}`}>
        {isPhone ? (
          /* ── หัวแบบมือถือ: ชื่อหน้า + สรุปสั้น · ขวา = สลับจอ + เมนู ⋯ (ปุ่มรองทั้งหมดอยู่ในเมนู · ปุ่ม ＋ เป็นปุ่มลอยมุมล่าง) ── */
          <div ref={sticky.headerRef} style={sticky.style}
            className={`relative z-[15] -mx-3 -mt-1.5 mb-1.5 flex items-center justify-between gap-2 px-3 py-1.5 ${sticky.stuck ? "border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur" : ""}`}>
            <div className="flex min-w-0 items-center gap-2">
              <BrandSlot theme={brandTheme} id="header_left" className="shrink-0" />
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold leading-tight text-slate-900">{t("แผนที่ภารกิจงานออกแบบ", "Design mission map")}</h1>
                <p className="truncate text-[11px] text-slate-400">{scopeLabel} · {activeJobs} {t("งานเดินอยู่", "active")}{urgentJobs > 0 ? <> · <span className="text-rose-500">{urgentJobs} {t("ใกล้ครบ", "due soon")}</span></> : null}</p>
              </div>
            </div>
            {/* ตัวสลับจอย้ายไปเมนูโปรไฟล์แล้ว (เจ้าของสั่ง 2026-11-16) — div นี้เหลือไว้เป็นจุดยึดดรอปดาวน์ "สรุปที่บันทึกไว้" */}
            <div className="flex shrink-0 items-center gap-1.5" ref={moreAnchorRef} />
          </div>
        ) : (
        /* หัวแบบกะทัดรัดแถวเดียว (เจ้าของสั่ง 2026-11-22): ชื่อ + สรุป + ข้อความแจ้งผลเลื่อน (ย้ายสถานะ/เลื่อนกำหนดส่ง + ย้อนกลับ) · ขวา = ปุ่ม
           — เอาป้าย Live กับคำอธิบายใต้ชื่อออก · กล่องเขียวเต็มกว้างเดิมย้ายมาเป็นข้อความเลื่อนในหัวนี้ */
        <div ref={sticky.headerRef} style={sticky.style}
          className={`relative z-[15] -mt-2 mb-2 pb-2 pt-2 ${isDesktop ? "-mx-6 px-6" : "-mx-4 px-4"} ${sticky.stuck ? "border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur" : ""}`}>
         <div ref={sticky.keepRef} className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <BrandSlot theme={brandTheme} id="header_left" className="shrink-0" />
            <h1 className="shrink-0 text-lg font-semibold leading-tight text-slate-900">{t("แผนที่ภารกิจงานออกแบบ", "Design mission map")}</h1>
            <span className="shrink-0 text-xs text-slate-400">{activeJobs} {t("งานเดินอยู่", "active")}{urgentJobs > 0 ? <> · <span className="text-rose-500">{urgentJobs} {t("ใกล้ครบ", "due soon")}</span></> : null}</span>
            <MoveTicker msg={moveMessage} onDone={() => setMoveMessage(null)} className="ml-2 min-w-[140px] flex-1" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BrandSlot theme={brandTheme} id="header_right" className="shrink-0" />
            {/* ตัวสลับ จอคอม/แท็บเล็ต/มือถือ ย้ายไปเมนูโปรไฟล์แล้ว (เจ้าของสั่ง 2026-11-16) */}
            <RecordTasksButton moduleKey="design_sheets" canEdit={canEdit} />
            {canLibrary && (
              <a data-gg-action href={LIB_HREF} title={t("เปิด Design Library — คลังแม่แบบกระเป๋า", "Open Design Library — bag template library")}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/90 px-3 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-100">
                <Icon value="📚" /> Design Library
              </a>
            )}
            <a data-gg-action href="/master/design-sheets" title={t("กลับหน้า Design Sheets", "Back to Design Sheets")} className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-sm font-medium text-slate-600 shadow-sm hover:bg-white">
              Design Sheets
            </a>
            <BasicModeAdminButton />
            <BasicModeToggle basic={basic} onChange={setBasic} />
            <button data-gg-action onClick={refreshDashboard} title={t("รีเฟรชข้อมูล", "Refresh data")} aria-label={t("รีเฟรชข้อมูล", "Refresh data")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white/85 text-slate-600 shadow-sm hover:bg-white">
              <Icon value="i:refresh" />
            </button>
            {selectedBrandId && (
              <button data-gg-action onClick={() => setThemeBuilderOpen(true)} title={t(`ปรับธีมของ ${selectedBrand?.name ?? "แบรนด์"}`, `Adjust theme for ${selectedBrand?.name ?? "brand"}`)}
                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-sm font-medium text-slate-600 shadow-sm hover:bg-white">
                🎨 {t("ปรับธีม", "Theme")}
              </button>
            )}
            <LineInboxButton count={inboxCount.pending} onClick={() => setInboxOpen(true)} />
            <button ref={addAnchorRef} data-gg-action="primary" onClick={(e) => openAddJob(e.currentTarget)} aria-haspopup={canFromLibrary ? "menu" : undefined} aria-expanded={canFromLibrary ? addMenuOpen : undefined}
              className="inline-flex h-9 items-center gap-1 rounded-md bg-slate-900 px-3 text-sm font-medium text-white shadow-sm hover:bg-slate-800">
              ＋ {t("เพิ่มงาน", "Add job")}{canFromLibrary && <span className="text-[10px] opacity-70">▾</span>}
            </button>
          </div>
         </div>
        </div>
        )}
        {isPhone && moveMessage && <MoveTicker msg={moveMessage} onDone={() => setMoveMessage(null)} className="mb-2 h-7 rounded-lg border border-slate-200 bg-white px-2" />}

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {t("โหลดข้อมูลจริงไม่สำเร็จ", "Couldn't load data")}: {error}
          </div>
        )}

        {/* แบรนด์: จอคอม = แถบซ้ายพับได้ (BrandRail ด้านล่าง · 2026-11-22) · มือถือ/แท็บเล็ต = แถวบนเหมือนเดิม */}
        {!isDesktop && (
          <BrandBar isPhone={isPhone} isDesktop={isDesktop} loading={loading} groups={groups} selectedBrandKey={selectedBrandKey} setSelectedBrandKey={pickBrand}
            favKeys={brandPrefs.fav} favBrands={favBrands} onToggleFav={toggleFavBrand} brandMark={brandMark} brandTheme={brandTheme} brandSummaries={brandSummaries} setBrandSettingsOpen={setBrandSettingsOpen} onAddJob={openAddJob} />
        )}

        {/* ป๊อปอัปตั้งค่าแบรนด์ (เรียง/ซ่อน) — บันทึกรายคน */}
        <BrandSettingsModal brandSettingsOpen={brandSettingsOpen} setBrandSettingsOpen={setBrandSettingsOpen} orderedAll={orderedAll} brandPrefs={brandPrefs} topBrands={topBrands} moveBrand={moveBrand} brandMark={brandMark} toggleHiddenBrand={toggleHiddenBrand} canEditAuto={canEdit} />

        <div className={isDesktop ? "flex items-start gap-3" : ""}>
        {isDesktop && (
          <BrandRail groups={groups} selectedBrandKey={selectedBrandKey} setSelectedBrandKey={pickBrand} brandMark={brandMark} setBrandSettingsOpen={setBrandSettingsOpen}
            onAddJob={openAddJob} favKeys={brandPrefs.fav} favBrands={favBrands} onToggleFav={toggleFavBrand} pinned={railPinned} onTogglePin={toggleRailPin} stickyTop={sticky.below ?? 0}
            onBrandMenu={(key, name, e) => ctx.open(e, brandMenuItems(key, name), { title: name })} />
        )}
        {/* บอร์ด — แถวการ์ดสถิติ 4 ใบเอาออกแล้ว (เจ้าของขอ 2026-11-07 · จำนวนต่อแบบดูได้ในเมนูตัวกรอง) */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* 📅 ปฏิทินกำหนดส่ง (ของกลาง DocCalendar โหมดย่อ) — แทนแถวแบรนด์ (เจ้าของสั่ง 2026-11-22) · มุมมองไอเดีย/หน้า "วันนี้" มือถือ ไม่โชว์ */}
          {viewMode !== "ideas" && !(isPhone && phoneView === "today") && (<>
            {calPinOn && <div ref={calSentinel} aria-hidden className="-mb-4 h-px" />}
            <div ref={calBox} className={calPinOn ? `sticky z-[12] rounded-xl ${calStuck ? "shadow-lg ring-2 ring-indigo-200" : ""}` : ""}
              style={calPinOn ? { top: (sticky.below ?? 0) + 4 } : undefined}>
            <DocCalendar compact docs={calDocs} cursor={calCursor} onCursor={setCalCursor} unit={t("งาน", "jobs")}
              title={t("ปฏิทินกำหนดส่ง", "Deadlines")}
              focusWeeks={calPinOn && calStuck && !calFull ? 2 : undefined}
              listRows={3} dragItems
              onPick={(id) => { if (canEdit && dueSet.has(id)) { setDueAuto(false); setDueIds([id]); } else openDetail(id); }}
              dayBadge={(day) => { const n = dueDays.get(day); return n ? (
                <span title={t(`เลยกำหนด/ครบวันนี้ ${n} งาน — กดงานเพื่อเลือก ส่งแล้ว/เลื่อนวัน/ยกเลิก`, `${n} job(s) due — click one to mark sent / postpone / cancel`)}
                  className="h-1.5 w-1.5 shrink-0 self-center rounded-full bg-rose-500" />) : null; }}
              wrapItem={(doc, node) => { const sh = sheetById.get(doc.id); return sh ? (
                <SheetHoverWrap sheet={sh} pref={hoverPref} status={statusInfo.get(sh.status)} own={sheetIsOwn(sh)} off={!!draggingSheetId}
                  deadline={{ label: deadlineLabel(sh, statusMeta), tone: deadlineTone(sh, statusMeta) }}>{node}</SheetHoverWrap>) : node; }}
              actions={<>
                <button type="button" onClick={toggleCalLabel} title={t("สลับรายการในปฏิทิน: ชื่องาน / รหัส", "Toggle list text: job name / code")}
                  className="h-6 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">{calLabel === "name" ? t("ชื่อ", "Name") : t("รหัส", "Code")}</button>
                {calPinOn && calStuck && (
                  <button type="button" onClick={() => setCalFull((v) => !v)} title={calFull ? t("ย่อเหลือ 2 สัปดาห์", "Show 2 weeks") : t("ดูทั้งเดือน", "Show the whole month")}
                    className="h-6 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">{calFull ? t("2 สัปดาห์", "2 weeks") : t("ทั้งเดือน", "Month")}</button>
                )}
                <button type="button" onClick={() => setSummaryOpen(true)} title={t("สรุปงานต้องส่ง (เลือกช่วงวัน) เป็นรูป JPG ให้พนักงานดู", "Deadline summary as a JPG image")}
                  className="inline-flex h-6 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">
                  <Icon name="image" size={13} />{t("สรุป", "Summary")}
                </button>
                {isDesktop && (
                  <button type="button" onClick={toggleCalPin} aria-pressed={calPinned}
                    title={calPinned ? t("เลิกปักหมุด (ปฏิทินเลื่อนตามหน้าปกติ)", "Unpin calendar") : t("ปักหมุด: ปฏิทินค้างบนจอตอนเลื่อนลง ลากการ์ดมาวางได้ง่าย", "Pin: keep the calendar on screen while scrolling")}
                    className={`inline-flex h-6 items-center gap-1 rounded-lg border px-2 text-xs ${calPinned ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    <Icon name="pin" size={13} />{calPinned ? t("ปักหมุดอยู่", "Pinned") : t("ปักหมุด", "Pin")}
                  </button>
                )}
              </>}
              selectedDay={calDay} onPickDay={(d) => setCalDay((cur) => (cur === d ? null : d))}
              onDayMenu={(day, e) => ctx.open(e, dayMenuItems(day), { title: new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" }) })}
              onDropDay={canEdit && isDesktop ? (day, e) => { const id = e.dataTransfer.getData("text/plain"); if (id) void moveSheetDeadline(id, day); } : undefined}
              hint={<span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                {([["#e11d48", t("ออกแบบ / ทำตัวอย่าง", "Design / sample")], ["#eab308", t("รอส่งลูกค้า", "Ready to send")], ["#16a34a", t("ส่งลูกค้าดูแล้ว", "Sent to customer")], ["#94a3b8", t("อื่น ๆ", "Other")]] as const).map(([c, l]) => (
                  <span key={c} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ backgroundColor: c }} />{l}</span>
                ))}
                <span className="text-slate-400">·</span>
                <span>{calDay
                ? t(`กรอง: ส่ง ${new Date(`${calDay}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })} · ${filteredSheets.length} งาน · กดวันเดิมอีกครั้ง = ดูทั้งหมด`, `Filter: due ${calDay} · ${filteredSheets.length} jobs · click the day again to clear`)
                : canEdit && isDesktop ? t("กดวัน = ดูเฉพาะงานส่งวันนั้น · ลากการ์ด/งานในปฏิทินไปวางวันอื่น = เลื่อนกำหนดส่ง", "Click a day to filter · drag a card or a calendar item onto a day to move its deadline")
                : t("กดวัน = ดูเฉพาะงานส่งวันนั้น", "Click a day to filter")}</span></span>} />
            </div>
          </>)}

          <main className="min-w-0 space-y-4">
            {/* มือถือ ปุ่ม "วันนี้" แถบล่าง = รวมงานที่ต้องสนใจ (แทนบอร์ด · แถบแบรนด์ยังใช้กรองได้) */}
            {isPhone && phoneView === "today" ? (
              <PhoneTodayView sheets={scopedSheets} statusMeta={statusMeta} renderRow={renderRowCard} scopeLabel={scopeLabel} />
            ) : (
            <section data-gg-panel className={`min-w-0 rounded-lg border border-white/70 bg-white/80 shadow-sm backdrop-blur ${isPhone ? "p-3" : "p-4"}`}>
              {!isPhone && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-800">{t("เส้นทางสถานะจาก Workflow กลาง", "Status path from the central Workflow")}</h2>
                  <p className="text-xs text-slate-400">{scopeLabel} • {filteredSheets.length.toLocaleString("th-TH")} {t("งานที่โหลดมา", "jobs loaded")}{loadedLimitNote ? <> • <span className="text-amber-600">{loadedLimitNote}</span></> : null}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" /> {t("ด่วน", "Urgent")}</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> {t("ใกล้ครบ", "Due soon")}</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> {t("ปิดงาน", "Closed")}</span>
                  </div>
                </div>
              </div>
              )}

              {isPhone ? (
                /* ── มือถือ: ค้นหาเต็มแถว + สลับบอร์ด/แกลเลอรี (ไอคอน) · ตัวกรองด่วนเป็นชิปเลื่อนซ้าย-ขวา ── */
                <div className="mb-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("🔍 ค้นหารหัส / ชื่องาน...", "🔍 Search code / job name...")}
                      className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                    <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5">
                      {VIEW_TABS.map(([key, icon, , label]) => (
                        <button key={key} type="button" onClick={() => changeViewMode(key)} title={label} aria-label={label}
                          className={`relative inline-flex h-8 w-9 items-center justify-center rounded text-sm transition ${viewMode === key ? (key === "ideas" ? "bg-amber-500 text-white" : "bg-slate-900 text-white") : "text-slate-600"}`}>
                          <Icon value={icon} className="text-[16px]" />
                          {key === "ideas" && ideaInbox > 0 && <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-emerald-500 px-1 text-center text-[10px] font-semibold leading-4 text-white tabular-nums">{ideaInbox}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* ตัวเลขสรุป 3 ช่อง (เจ้าของเลือกแบบ widget 2026-11-10) — แตะ = กรองเฉพาะกลุ่มนั้น · แตะซ้ำ = เลิกกรอง · นับตามแบรนด์ที่เลือก · หน้าไอเดียไม่ใช้ */}
                  {viewMode !== "ideas" && <div className="grid grid-cols-3 gap-2">
                    {([
                      { key: "overdue", label: t("เกินกำหนด", "Overdue"), on: "border-rose-500 bg-rose-500 text-white", off: "border-rose-200 bg-rose-50 text-rose-700" },
                      { key: "due2", label: t("ส่งใน 2 วัน", "Due in 2 days"), on: "border-amber-500 bg-amber-500 text-white", off: "border-amber-200 bg-amber-50 text-amber-800" },
                      { key: "await_quote", label: t("รอลูกค้าตอบราคา", "Awaiting quote reply"), on: "border-slate-900 bg-slate-900 text-white", off: "border-slate-200 bg-white text-slate-700" },
                    ] as const).map((k) => {
                      const on = quickFilter === k.key;
                      return (
                        <button key={k.key} type="button" onClick={() => setQuickFilter(on ? "all" : k.key)} aria-pressed={on}
                          className={`flex min-w-0 flex-col items-start rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.98] ${on ? k.on : k.off}`}>
                          <span className="text-xl font-semibold leading-tight tabular-nums">{filterCounts[k.key]}</span>
                          <span className="w-full truncate text-[11px] leading-tight">{k.label}</span>
                        </button>
                      );
                    })}
                  </div>}
                  {/* งานที่ยังไม่ตั้ง Deadline = ตัวเลขข้างบนนับไม่ได้ → บอกให้รู้ + แตะดูรายการไปตั้งทีละใบ */}
                  {viewMode !== "ideas" && (filterCounts.nodl > 0 || filterCounts.frame_nodate > 0 || filterCounts.frame_overdue > 0 || quickFilter !== "all") && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <DueFramePills counts={filterCounts} value={quickFilter} onPick={(k) => setQuickFilter(quickFilter === k ? "all" : k)} />
                      {filterCounts.nodl > 0 && (
                        <button type="button" onClick={() => setQuickFilter(quickFilter === "nodl" ? "all" : "nodl")}
                          className={`rounded-full border px-2.5 py-1 ${quickFilter === "nodl" ? "border-slate-900 bg-slate-900 text-white" : "border-dashed border-slate-300 text-slate-500"}`}>
                          {t(`ยังไม่ตั้งวันส่ง ${filterCounts.nodl} ใบ`, `${filterCounts.nodl} without a deadline`)}
                        </button>
                      )}
                      {quickFilter !== "all" && quickFilter !== "nodl" && (
                        <button type="button" onClick={() => setQuickFilter("all")} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
                          <Icon value="i:x" className="text-[11px]" /> {t("ล้างตัวกรอง", "Clear filter")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] max-w-sm flex-1">
                  <Icon value="i:search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[15px] text-slate-400" />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("ค้นหารหัส / ชื่องาน / แบรนด์...", "Search code / job name / brand...")}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
                {/* สลับมุมมองเห็นตลอด — ตัวเลขเขียวบน "ไอเดีย" = ชุดรอคัดจากกลุ่มไลน์ */}
                <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label={t("มุมมอง", "View")}>
                  {VIEW_TABS.map(([key, icon, label, title]) => (
                    <span key={key} className="group/vt relative inline-flex">
                    <button type="button" onClick={() => changeViewMode(key)} aria-pressed={viewMode === key} title={title} onMouseEnter={key === "canvas" ? prefetchCanvas : undefined}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm transition ${viewMode === key ? (key === "ideas" ? "bg-amber-500 text-white" : "bg-slate-900 text-white") : "text-slate-600 hover:bg-slate-100"}`}>
                      <Icon value={icon} className="text-[15px]" />{label}
                      {key === "ideas" && ideaInbox > 0 && (
                        <span title={t(`ไอเดียจากไลน์รอคัด ${ideaInbox} ชุด`, `${ideaInbox} LINE ideas waiting`)}
                          className={`min-w-[18px] rounded-full px-1 text-center text-[11px] font-semibold leading-[18px] tabular-nums ${viewMode === key ? "bg-white text-amber-600" : "bg-emerald-500 text-white"}`}>{ideaInbox}</span>
                      )}
                    </button>
                    {/* ⭐ ดาว = มุมมองเริ่มต้นของแบรนด์/กลุ่มที่เลือก (ทั้งทีม · เจ้าของขอ 2026-11-25) — ติดดาวแล้วโชว์ตลอด · ยังไม่ติด = ชี้แล้วโผล่ · กดซ้ำ = เอาดาวออก */}
                    {canEdit && (
                      <button type="button" onClick={() => saveBrandView(selectedBrandKey, brandViews[selectedBrandKey] === key ? null : key)}
                        aria-pressed={brandViews[selectedBrandKey] === key}
                        title={brandViews[selectedBrandKey] === key ? t(`มุมมองเริ่มต้นของ ${scopeLabel} — กดเพื่อเอาดาวออก`, `Default view for ${scopeLabel} — click to unstar`) : t(`ติดดาว: เปิด ${scopeLabel} มาเป็น "${label}" (ทั้งทีม)`, `Star: open ${scopeLabel} in "${label}" (whole team)`)}
                        className={`absolute -right-1 -top-1.5 z-[1] flex h-4 w-4 items-center justify-center rounded-full bg-white text-[11px] leading-none shadow-sm ring-1 ring-slate-200 transition ${brandViews[selectedBrandKey] === key ? "text-amber-500" : "text-slate-300 opacity-0 hover:text-amber-400 group-hover/vt:opacity-100"}`}>
                        {brandViews[selectedBrandKey] === key ? "★" : "☆"}
                      </button>
                    )}
                    </span>
                  ))}
                </div>
                {/* แถบเมนู (ของกลาง components/menu-bar): ชี้แล้วเมนูโผล่ — ตัวกรอง · ทำงาน · มุมมอง · ตั้งค่า (เจ้าของขอ 2026-11-07 ให้แถบไม่รก) */}
                {viewMode !== "ideas" && <DueFramePills counts={filterCounts} value={quickFilter} onPick={(k) => setQuickFilter(quickFilter === k ? "all" : k)} />}
                <MenuBar menus={toolbarMenus} />
                {pickMode && (
                  <button type="button" onClick={exitPickMode}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700">
                    {pickPurpose === "board" ? t("กำลังเลือก: ส่งขึ้นกระดาน", "Selecting: send to board") : pickPurpose === "order" ? t("กำลังเลือก: ลงออเดอร์", "Selecting: add orders") : pickPurpose === "summary-add" ? t("กำลังเลือก: เพิ่มเข้าสรุป", "Selecting: add to summary") : t("กำลังเลือก: สรุปงาน", "Selecting: summary")}
                    <Icon value="i:x" className="text-[13px]" />
                  </button>
                )}
              </div>
              )}

              {viewMode === "ideas" ? (
                /* ── 💡 ไอเดีย (ยังไม่ใช่งานจริง) — ใช้ช่องค้นหา + แบรนด์ที่เลือกในแถบซ้ายร่วมกัน · เริ่มงานจริงแล้วเปิดใบงานใหม่ให้ ── */
                <IdeasView canEdit={canEdit} isAdmin={isAdmin} initialView={ideasLinkRef.current ? "inbox" : "all"} search={search} brandId={selectedBrand ? selectedBrand.key : null}
                  onPromoted={(id) => { refreshDashboard(); openDetail(id); }} onInboxCount={setIdeaInbox} />
              ) : viewMode === "canvas" ? (
                /* ── 🖌 แคนวาสของแบรนด์ (./canvas-view) — กระดานต่อแบรนด์ · ใช้ใบงานของแบรนด์ทั้งหมด (ไม่กรองคำค้น/วันในปฏิทิน กันการ์ดหายจากกระดาน) ── */
                loading ? <div className="flex h-[50vh] items-center justify-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div> : (
                  <BrandCanvasView brandKey={selectedBrandKey} columns={boardColumns.map((c) => ({ key: c.key, label: c.label, color: c.color }))} sheets={brandSheets}
                    editable={canEdit && isDesktop} onOpenSheet={openDetail} onMoveStatus={(id, st) => void moveSheetToStatus(id, st)} height={isPhone ? "70vh" : "calc(100vh - 230px)"} />
                )
              ) : loading ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {[0, 1, 2, 3, 4].map((item) => <LoadingCard key={item} />)}
                </div>
              ) : filteredSheets.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-200 bg-white/70 p-8 text-center text-sm text-slate-400">
                  <BrandSlot theme={brandTheme} id="page_empty" />
                  {t("ยังไม่มีใบงานสำหรับตัวกรองนี้", "No sheets match this filter")}
                </div>
              ) : viewMode === "gallery" ? (
                /* ── มุมมองการ์ดรูปใหญ่ (แกลเลอรี): เห็นรูปงานเต็มใบ ไม่โดนตัด · จำนวนต่อแถวเลือกได้ · เรียงตามอัปเดตล่าสุด ── */
                <div ref={galleryWheelRef} style={galleryStyle}>
                  {filteredSheets.map(renderGalleryCard)}
                </div>
              ) : (
                /* ห้ามใส่ overflow-* ที่กรอบนี้ — จะทำให้หัวคอลัมน์ sticky ยึดกับกรอบแทนหน้าจอ (คอลัมน์พอดีจอแล้ว ไม่ต้อง scroll แนวนอน) */
                <StatusBoard boardColumns={boardColumns} cardSize={cardSize} renderBoardCard={renderBoardCard} renderGalleryCard={renderGalleryCard} isDesktop={isDesktop} isPhone={isPhone} dropTargetStatus={dropTargetStatus} handleColumnDragOver={handleColumnDragOver} handleColumnDragLeave={handleColumnDragLeave} handleColumnDrop={handleColumnDrop} brandTheme={brandTheme} foldedCols={foldedSet} autoFoldedCols={autoFoldedSet} dragging={!!draggingSheetId} onToggleFold={toggleFoldCol} expandedCols={expandedCols} setExpandedCols={setExpandedCols} phoneCol={phoneCol} setPhoneStatus={setPhoneStatus} stickyTop={calPinOn && calStuck && sticky.below != null ? sticky.below + 4 + calH : sticky.below} cardMinW={cardSize === "row" ? undefined : CARD_IMG_MIN_W[cardImg]} />
              )}
              {isPhone && viewMode === "board" && filteredSheets.length > 0 && <p className="mt-3 text-center text-[11px] text-slate-400">{t("ปัดซ้าย-ขวาตรงรายการ = ดูสถานะถัดไป", "Swipe the list left/right to see the next status")}{onCardLongPress ? t(" · กดค้างที่การ์ด = เปลี่ยนสถานะเร็ว", " · Press and hold a card to change its status") : ""}</p>}
            </section>
            )}

          </main>
        </div>
        </div>
        {/* มือถือ: ปุ่ม ＋ ลอยมุมล่างขวา (ซ่อนตอนอยู่โหมดเลือกส่งขึ้นกระดาน — แถบล่างใช้พื้นที่นั้น) */}
        {isPhone && !pickMode && (
          <button type="button" onClick={() => openAddJob()} title={t("เพิ่มงานใหม่", "Add new job")} aria-label={t("เพิ่มงานใหม่", "Add new job")}
            className="fixed bottom-[76px] right-4 z-[60] flex h-[52px] w-[52px] items-center justify-center rounded-full bg-slate-900 text-2xl leading-none text-white shadow-lg shadow-slate-900/30 active:scale-95">＋</button>
        )}
        {/* มือถือ: แถบล่าง บอร์ด · วันนี้ · ไลน์ · เมนู (เจ้าของเลือกแบบ widget 2026-11-10) — ซ่อนตอนโหมดเลือก (แถบเลือกไว้ N ใบใช้ที่นั้น) */}
        {isPhone && !pickMode && (
          <nav className="sticky bottom-0 z-[55] -mx-3 -mb-3 mt-3 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} aria-label={t("เมนูล่าง", "Bottom menu")}>
            {([
              { key: "board", icon: "folders", label: t("บอร์ด", "Board"), on: phoneView === "board", onClick: () => setPhoneView("board") },
              { key: "today", icon: "calendar", label: t("วันนี้", "Today"), on: phoneView === "today", onClick: () => setPhoneView("today"), badge: filterCounts.overdue + filterCounts.due2 },
              { key: "line", icon: "chat", label: t("ไลน์", "LINE"), on: inboxOpen, onClick: () => setInboxOpen(true), badge: inboxCount.pending },
              { key: "menu", icon: "list", label: t("เมนู", "Menu"), on: moreOpen, onClick: () => setMoreOpen(true) },
            ] as { key: string; icon: string; label: string; on: boolean; onClick: () => void; badge?: number }[]).map((b) => (
              <button key={b.key} type="button" onClick={b.onClick} aria-pressed={b.on}
                className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] ${b.on ? "font-semibold text-slate-900" : "text-slate-500"}`}>
                <Icon name={b.icon} size={20} />
                {b.label}
                {!!b.badge && <span className="absolute right-[calc(50%-20px)] top-1 rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-4 text-white">{b.badge}</span>}
              </button>
            ))}
          </nav>
        )}
        {/* เมนู (เดิมปุ่ม ⋯ บนหัว) — แผ่นเลื่อนจากล่าง กดง่ายด้วยนิ้วโป้ง */}
        {isPhone && (
          <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title={t("เมนู", "Menu")} backKey="dd-menu">
            <div className="space-y-0.5 pb-1">
            <div className="px-1 py-0.5"><RecordTasksButton moduleKey="design_sheets" canEdit={canEdit} /></div>
            <button type="button" className={menuItem} onClick={() => { setBasic(true); setMoreOpen(false); }}><Icon name="list" /> {t("สลับเป็นโหมดง่าย", "Switch to Basic mode")}</button>
            <button type="button" className={menuItem} onClick={() => { setInboxOpen(true); setMoreOpen(false); }}>
              <Icon name="chat" /> {t("งานจากไลน์", "Jobs from LINE")}{inboxCount.pending > 0 ? ` (${inboxCount.pending})` : ""}
            </button>
            {canLibrary && <a href={LIB_HREF} className={menuItem}>📚 Design Library</a>}
            <a href="/master/design-sheets" className={menuItem}>📄 {t("กลับ Design Sheets", "Back to Design Sheets")}</a>
            <button type="button" className={menuItem} onClick={() => { refreshDashboard(); setMoreOpen(false); }}>🔄 {t("รีเฟรชข้อมูล", "Refresh data")}</button>
            {selectedBrandId && <button type="button" className={menuItem} onClick={() => { setThemeBuilderOpen(true); setMoreOpen(false); }}>🎨 {t("ปรับธีม", "Theme")} {selectedBrand?.name}</button>}
            <button type="button" className={menuItem} onClick={() => { setStatusMgr(true); setMoreOpen(false); }}>🔀 {t("จัดการสถานะ", "Manage statuses")}</button>
            <button type="button" className={menuItem} onClick={() => { changeCardSize(cardSize === "row" ? "compact" : "row"); setMoreOpen(false); }}>
              {cardSize === "row" ? t("▦ การ์ดเล็ก (มีรูป)", "▦ Small cards (with image)") : t("☰ การ์ดแถวย่อ", "☰ Compact rows")}
            </button>
            <button type="button" className={menuItem} onClick={() => { toggleBrandStrip(); setMoreOpen(false); }}>
              <Icon name="design" /> {brandStrip ? t("ปิดแถบสีแบรนด์", "Hide brand strip") : t("เปิดแถบสีแบรนด์", "Show brand strip")}
            </button>
            {canTasks && <button type="button" className={menuItem} onClick={() => { if (pickMode) exitPickMode(); else startPick("board"); setMoreOpen(false); }}>{pickMode ? t("✕ ออกจากโหมดเลือก", "✕ Exit select mode") : t("🎨 ส่งขึ้นกระดาน", "🎨 Send to board")}</button>}
            {canEdit && !pickMode && <button type="button" className={menuItem} onClick={() => { startPick("summary"); setMoreOpen(false); }}>📋 {t("สรุปงานใหม่ (เลือกใบงาน)", "New summary (pick sheets)")}</button>}
            {canOrder && !pickMode && <button type="button" className={menuItem} onClick={() => { startPick("order"); setMoreOpen(false); }}><Icon name="cart" /> {t("ลงออเดอร์ (เลือกใบงาน)", "Add orders (pick sheets)")}</button>}
            {canEdit && <button type="button" className={menuItem} onClick={() => { setMoreOpen(false); setSummaryMenuOpen(true); }}>📂 {t("สรุปที่บันทึกไว้", "Saved summaries")}</button>}
            <button type="button" className={menuItem} onClick={() => { setBrandSettingsOpen(true); setMoreOpen(false); }}>⚙️ {t("ตั้งค่าแบรนด์", "Brand settings")}</button>
            {isAdmin && <button type="button" className={menuItem} onClick={() => { setLineSetupOpen(true); setMoreOpen(false); }}><Icon name="chat" /> {t("ตั้งค่ากลุ่มไลน์ส่งงาน", "LINE jobs group")}</button>}
            </div>
          </BottomSheet>
        )}
        {/* กดค้างที่การ์ด → เปลี่ยนสถานะเร็ว (ของกลาง DesignStatusSheet · บันทึกผ่าน moveSheetToStatus ตัวเดียวกับลากการ์ดบนจอคอม) */}
        {quickStatusFor && (
          <DesignStatusSheet open onClose={() => setQuickStatusFor(null)} statusMeta={statusMeta} own={sheetIsOwn(quickStatusFor)} current={quickStatusFor.status}
            subtitle={`${quickStatusFor.code} · ${quickStatusFor.name}`} onPick={(key) => void moveSheetToStatus(quickStatusFor.id, key)} />
        )}
      </div>
  );

  return (
    <BrandThemedShell theme={brandTheme}>
      {basic ? (
        <BasicDashboard sheets={sheets} statusMeta={statusMeta} loading={loading} error={error} isPhone={isPhone}
          onOpen={(id) => openDetail(id)} onAdd={() => { setCreatePrefill(null); setCreateOpen(true); }}
          basic={basic} onModeChange={setBasic} onRefresh={refreshDashboard} brandLogos={brandLogos}
          lineInboxCount={inboxCount.pending} onOpenLineInbox={() => setInboxOpen(true)} />
      ) : (
        <DevicePreviewFrame layout={layout} viewport={viewport} onExitPreview={() => setDeviceMode("auto")}>{body}</DevicePreviewFrame>
      )}

      {/* แถบล่าง "เลือกไว้ N ใบ" (Bulk action bar) — โผล่เฉพาะโหมดเลือก */}
      <PickActionBar pickMode={pickMode} pickPurpose={pickPurpose} pickedIds={pickedIds} filteredSheets={filteredSheets} canPick={canPick} setPickedIds={setPickedIds} exitPickMode={exitPickMode} openSummary={openSummary} setCampaignPickOpen={setCampaignPickOpen}
        onOrder={() => void openOrderFromPicked()} orderLoading={orderLoading}
        summaryAdd={summaryAddCtx ? {
          title: summaryAddCtx.title, existing: summaryAddCtx.existing.size,
          onAdd: (ids) => { setSummaryBoardAdd({ ids, nonce: Date.now() }); exitPickMode(); },
          onCancel: exitPickMode,
        } : null}
        onBatchMenu={(e) => { const r = e.currentTarget.getBoundingClientRect(); openBatchMenu(isDesktop ? { clientX: r.left, clientY: r.top - 8 } : null); }} />

      {/* 📦 ลงออเดอร์จากใบงานที่ติ๊ก (ของกลาง) */}
      {orderSeed && <OrderBatchEntryModal open seedLines={orderSeed.seeds} brand={orderSeed.brand} title={t("ลงออเดอร์จากใบงานออกแบบ", "Create order from design sheets")} onClose={() => setOrderSeed(null)} />}

      {/* เลือกแคมเปญปลายทาง (ของกลาง) */}
      <CampaignBoardPicker open={campaignPickOpen || !!boardIds} onClose={() => { setCampaignPickOpen(false); setBoardIds(null); }} sheetIds={boardIds ?? Array.from(pickedIds)} />
      {ctx.element}
      {mergeIds && <DesignSheetMergeModal ids={mergeIds} statusMeta={statusMeta} onClose={() => setMergeIds(null)}
        onDone={() => { if (pickMode) exitPickMode(); silentRefresh(); }} />}

      {/* 📋 ดรอปดาวน์สรุปงาน (สรุปใหม่ + สรุปที่บันทึกไว้) — มือถือยึดปุ่ม ⋯ · จอคอมอยู่ในเมนู "ทำงาน → สรุปงาน" */}
      <FloatingDropdown anchorRef={moreAnchorRef} open={summaryMenuOpen} onClose={() => setSummaryMenuOpen(false)} minWidth={300} maxWidth={380}>
        <SummaryListMenu reloadKey={summaryReload} onNew={() => { setSummaryMenuOpen(false); startPick("summary"); }} onOpen={(id) => openSummary(id)} onViewAll={() => { setSummaryMenuOpen(false); setSummaryBrowserOpen(true); }} />
      </FloatingDropdown>
      {/* ＋ เพิ่มงาน: เลือกทาง — จอคอม/แท็บเล็ต = ดรอปดาวน์ใต้ปุ่ม · มือถือ = แผ่นเลื่อนจากล่าง */}
      {(() => {
        const items = (<>
          <button type="button" role="menuitem" className={`${menuItem} items-start`} onClick={() => { setAddMenuOpen(false); setCreateOpen(true); }}>
            <Icon value="i:file" className="mt-0.5 text-slate-500" />
            <span>{t("ใบงานเปล่า", "Blank job")}<span className="block text-[11px] text-slate-400">{t("กรอกเองตามฟอร์มเดิม", "Fill in the usual form")}</span></span>
          </button>
          <button type="button" role="menuitem" className={`${menuItem} items-start`} onClick={() => { setAddMenuOpen(false); setFromLibraryOpen(true); }}>
            <Icon value="i:books" className="mt-0.5 text-indigo-500" />
            <span>{t("จาก Design Library", "From Design Library")}<span className="block text-[11px] text-slate-400">{t("เลือกสูตร → ได้ใบงานพร้อมรูป/หมุด/ตารางสี/ตีราคา", "Pick a recipe → job with images, pins, colors, costing")}</span></span>
          </button>
        </>);
        return isPhone
          ? <BottomSheet open={addMenuOpen} onClose={() => setAddMenuOpen(false)} title={t("เพิ่มงาน", "Add job")} backKey="dd-add"><div className="space-y-0.5 pb-1" role="menu">{items}</div></BottomSheet>
          : <FloatingDropdown anchorRef={addMenuAnchorRef} open={addMenuOpen} onClose={() => setAddMenuOpen(false)} minWidth={280} maxWidth={320}><div className="rounded-lg border border-slate-200 bg-white p-1 shadow-2xl" role="menu">{items}</div></FloatingDropdown>;
      })()}
      {fromLibraryOpen && (
        <NewSheetFromLibraryModal open onClose={() => setFromLibraryOpen(false)} defaultBrandId={selectedBrandId}
          onCreated={(s) => { silentRefresh(); openDetail(s.id); }} />
      )}
      {summaryBrowserOpen && (
        <SummaryBrowser open onClose={() => setSummaryBrowserOpen(false)} reloadKey={summaryReload}
          onOpen={(id) => openSummary(id)} onNew={() => startPick("summary")} onChanged={() => setSummaryReload((k) => k + 1)} />
      )}
      {summaryBuilder && (
        <DesignSheetSummaryBuilder open summaryId={summaryBuilder.id} initialSheetIds={summaryBuilder.sheetIds}
          onClose={() => { setSummaryBuilder(null); setSummaryBoardAdd(null); if (summaryAddCtx) exitPickMode(); }} onChanged={() => setSummaryReload((k) => k + 1)}
          onPickOnBoard={(existing, title) => { setSummaryAddCtx({ existing: new Set(existing), title }); startPick("summary-add"); }}
          boardPicking={!!summaryAddCtx && pickMode} boardAdd={summaryBoardAdd} onBoardPickCancel={exitPickMode} />
      )}

      {/* ⚙️ ตั้งค่า → Checklist งานใหม่ = ค่าใช้บ่อยของ ⏳ รออะไรอยู่ (ตัวเดียวกับ ⚙️ ในใบงาน) · สวิตช์ "ใบใหม่" = ใส่ให้ทุกงานใหม่ */}
      {checklistCfg && <ChecklistPresetsEditor presetType={DESIGN_WAITING.presetType} open onClose={() => setChecklistCfg(false)} title={t("Checklist งานใหม่", "New job checklist")} />}
      {/* ⚙️ ตั้งค่าการ์ดบอร์ด (ของกลาง card-layout) — ของฉัน / ค่าเริ่มต้นทั้งทีม (สิทธิ์แก้ใบงาน) · ล้างได้ = กลับหน้าตาเดิม */}
      {cardLayoutOpen && (
        <CardLayoutEditor scopeKey={BOARD_CARD_SCOPE} available={BOARD_CARD_FIELDS} current={cardLayout.fields} canManageDefault={canEdit}
          onClose={() => setCardLayoutOpen(false)} onSaved={() => { setCardLayoutOpen(false); void cardLayout.reload(); }} />
      )}
      {/* 🖼 สรุปกำหนดส่ง → รูป JPG (ขอบเขตเดียวกับบอร์ด) */}
      <DeadlineSummaryModal key={summaryRange ? `${summaryRange.from}_${summaryRange.to}` : "week"} initialRange={summaryRange}
        open={summaryOpen} onClose={() => { setSummaryOpen(false); setSummaryRange(null); }} sheets={scopedSheets} statusMeta={statusMeta} scopeLabel={scopeLabel} />

      {statusMgr && (
        <WorkflowStatusManager
          open={statusMgr}
          onClose={() => setStatusMgr(false)}
          entityType="design_sheet"
          actor={null}
          onChanged={refreshDashboard}
          customerOnlyOption
        />
      )}

      {/* popup รายละเอียดงาน "ในตัวบอร์ด" (reuse popup ของ Design Sheets) — ปิดแล้วรีเฟรชบอร์ดให้เห็นการเปลี่ยน */}
      {openSheetId && (
        <DesignSheetDetail detailOnly openId={openSheetId} openAction={openAction} onDetailClose={() => { openDetail(null); setOpenAction(null); silentRefresh(); }} onOpenPresentation={(id) => setPresentId(id)} />
      )}

      {presentId && <DesignSheetPresentPanel sheetId={presentId} open={!!presentId} onClose={() => setPresentId(null)} />}

      {/* popup สร้างงานใหม่ (reuse ฟอร์มเดิม) — default แบรนด์ = แบรนด์ที่เลือกอยู่ในแถบซ้าย · ปิดแล้ว refresh เงียบ */}
      {createOpen && (
        <DesignSheetDetail detailOnly createMode defaultBrandId={selectedBrand?.id ?? null} prefill={createPrefill}
          onDetailClose={() => {
            setCreateOpen(false); silentRefresh();
            // เปิดจากกล่องงานจากไลน์ → กลับไปที่กล่อง (ทำงานถัดไปต่อได้เลย) + โหลดป้ายจำนวนใหม่
            if (createPrefill?.lineInboxId) { setInboxKey((k) => k + 1); setInboxOpen(true); }
            setCreatePrefill(null);
          }} />
      )}

      {/* 📥 กล่องงานจากไลน์ (ร่างจากกลุ่มส่งงานออกแบบ) */}
      {inboxOpen && (
        <LineInboxDrawer open={inboxOpen} onClose={() => {
          setInboxOpen(false); setInboxMergeId(null);
          if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("inbox")) {
            const url = new URL(window.location.href); url.searchParams.delete("inbox"); window.history.replaceState(null, "", url.toString());
          }
        }}
          canEdit={canEdit} isAdmin={isAdmin} sheets={mergeSheets} mergeItemId={inboxMergeId}
          onConvert={convertFromInbox}
          onOpenSheet={(id) => { setInboxOpen(false); openDetail(id); }}
          onChanged={() => setInboxKey((k) => k + 1)} />
      )}

      {/* 🔔 ป๊อปเตือนงานจากไลน์ที่ยังไม่ได้เปิดใบงาน */}
      {lineRemind === "open" && (
        <LineInboxReminder open latest={inboxCount.latest} onClose={() => setLineRemind("done")}
          onOpenInbox={() => { setLineRemind("done"); setInboxOpen(true); }}
          onConvert={(it) => { setLineRemind("done"); convertFromInbox(it); }}
          onMerge={(it) => { setLineRemind("done"); setInboxMergeId(it.id); setInboxOpen(true); }}
          onChanged={() => setInboxKey((k) => k + 1)} />
      )}

      {/* ⏰ ป๊อปถามงานถึงกำหนดส่ง (ต่อคิวหลังป๊อปไลน์ · หรือกดงานแดงในปฏิทิน) */}
      {dueIds && dueIds.length > 0 && (
        <DueDatePrompt open ids={dueIds} sheets={sheets} statusMeta={statusMeta} calDocs={calDocs} today={dueToday}
          onClose={closeDuePrompt} onApply={applyDue} onOpenSheet={(id) => openDetail(id)}
          onSnooze={dueAuto ? () => {
            setDueSnooze(authUserId, dueToday); closeDuePrompt();
            say("success", t("ปิดไว้ก่อน — พรุ่งนี้จะถามอีกครั้ง", "Hidden for today — we'll ask again tomorrow"), () => { setDueSnooze(authUserId, null); });
          } : undefined} />
      )}

      {/* ⚙️ ตั้งค่า › กลุ่มไลน์ส่งงาน (แอดมิน · ย้ายออกจากลิ้นชักงานจากไลน์) */}
      {isAdmin && lineSetupOpen && <LineInboxGroupSettings open onClose={() => setLineSetupOpen(false)} onChanged={() => setInboxKey((k) => k + 1)} />}

      {/* Brand Theme Builder — ปรับธีมของแบรนด์ที่เลือก · เผยแพร่แล้วโหลดธีมใหม่ */}
      {themeBuilderOpen && selectedBrandId && (
        <BrandThemeBuilder brandId={selectedBrandId} brandName={selectedBrand?.name ?? t("แบรนด์", "Brand")}
          statuses={statusColumns.map((c) => ({ key: c.key, label: c.label }))}
          brands={brandSummaries.filter((b) => b.id && b.id !== selectedBrandId).map((b) => ({ id: b.id as string, name: b.name }))}
          open={themeBuilderOpen} onClose={() => setThemeBuilderOpen(false)}
          onPublished={() => setThemeReloadKey((k) => k + 1)} />
      )}
    </BrandThemedShell>
  );
}