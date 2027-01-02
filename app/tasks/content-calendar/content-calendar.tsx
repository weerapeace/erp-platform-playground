"use client";

// ============================================================
// ปฏิทินคอนเทนต์ + ปฏิทินงาน (หน้าเดียว สลับโหมดได้)
// ของกลาง: StandaloneShell, ERPModal, ContentDrawer, ContentCreateModal, TaskDetailDrawer, CreateTaskModal, listContent/listTasks, listBrands
// เฟส 2: ปฏิทินรายเดือน + แท็บแบรนด์ (สีแบรนด์) + คลิกการ์ดเปิด drawer
// เฟส 3: คลิกช่องวัน=ป๊อปเลือก (สร้างใหม่/หยิบจากค้าง) · กล่อง "ยังไม่ลงวันที่" · ลากวางเปลี่ยนวัน
// เฟส 4 (2026-10-07): โหมด "งาน" — ปฏิทินเดียวกัน ใช้กำหนดส่ง (due_date) · การ์ดมีรูปปก · ลากเปลี่ยนกำหนดส่ง
//   ทุกอย่างทำงานบน CalEntry (รูปกลาง) → แผงปฏิทิน/กล่องค้าง/ป๊อปวัน ใช้โค้ดชุดเดียวทั้ง 2 โหมด
// 2026-10-13: แท็บ "วางแผน" (?cal=plan) = หน้าวางแผนคอนเทนต์ (ContentPlanView embedded) ย้ายมารวมที่นี่
//   + ตัวเลข 🔔 บนแท็บ = รอบเปลี่ยนที่ต้องเตรียม (เลยรอบ/ยังไม่เคยทำ/ใกล้ถึงรอบ)
// ============================================================

import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { useSWRLite } from "@/lib/swr-lite";
import { StandaloneShell } from "@/components/standalone-shell";
import { ERPModal } from "@/components/modal";
import { PostReadinessBox } from "@/components/post-readiness-box";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { todayBangkok } from "@/lib/date";   // วันนี้ตามเวลาไทย (ไม่ใช่เวลาสากล)
import {
  listContent, listBrands, listCampaigns, listBrandCalStyles, updateContent, getRecommendedTimes, getDaySlots, suggestPostSlot, type RecommendedTimes,
  CONTENT_STATUS_META, contentStatusLabel, type BrandCalStyle, type ContentStatus,
  listTasks, updateTask, deleteTask, isOverdue, type CreativeTask,
  getPlatformSettings, PLATFORM_SETTINGS_SWR_KEY, type PlatformSettings, getFbPageIds, FB_PAGES_SWR_KEY,
  listPublishJobs, PUBLISH_JOBS_SWR_KEY,
  listPlanRecurring, planOccurrenceAction, PLAN_RECURRING_SWR, type PlanOccurrence,
} from "../data";
import { platformReadiness, type PlatReady } from "@/lib/content-readiness";
import { loadCaptionTexts } from "../content/caption-assemble";
import { copyText } from "@/components/copy-button";
import { postPageTarget } from "@/lib/platform-post-pages";
import type { ContentCreatePreset } from "../content/content-create-modal";
import { parentsFromParam } from "@/components/pickers/parent-param";
import { StoryQuickModal } from "./story-quick-modal";
import { isTrialId } from "@/lib/content-trial-core";
import { useContentTrial } from "./trial/gate";
import { TrialBadge, TrialBar, useEnterTrial } from "./trial/trial-bar";
import { clashesAt, storyChipOf } from "@/lib/content-post-slot";
import { applyTaskTransition } from "../task-actions";
import { statusMeta, statusLabel, isTerminal, useCreativeStatuses } from "../use-statuses";
import { BrandStyleModal } from "./brand-style-modal";
import { platformLabel, platformMeta, useCreativeOptions } from "../use-options";
import { PlatformIcon } from "@/components/platform-icon";
import { useCanHover } from "@/lib/use-can-hover";
import { createPortal } from "react-dom";
import { r2ImageUrl } from "@/lib/r2-image";
import { noteToText } from "@/lib/rich-note";
import { SearchableSelect } from "@/components/searchable-select";
import { findJobType, jobTypeName } from "@/lib/content-job-types";
import { useJobTypes, ManageJobTypesModal } from "./plan-cards/job-types";
import { useAuth } from "@/components/auth";
import dynamic from "next/dynamic";
import { useRefreshRules } from "@/app/marketing/content-plan/plan-refresh";
import { refreshStatuses, bangkokDateKey, REFRESH_ALERT_STATES } from "@/lib/marketing/content-plan";
import { usePushToast } from "@/components/toast";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { getContentAlbum, albumPostPreset, type ContentAlbum } from "@/components/asset-library/contents/api";
import { CalendarAlbumsBox, useWaitingAlbums } from "./albums-box";
import { RecurringPlanPanel } from "./recurring-plan-panel";
import { ruleLabel } from "@/lib/content-plan-recurring-rules";
import { parsePostIntent, POST_INTENT_EVENT, type PostIntent, type PostIntentEventDetail } from "@/lib/voice-post";
// 🧭 แผนในปฏิทิน (เจ้าของเลือก 2026-12-14): การ์ดแผน/ข้อเสนอ AI · คลิกขวา/กดค้าง · เปลี่ยนเป็นของจริงคลิกเดียว · เลือกหลายใบ
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useUserPref } from "@/lib/use-user-pref";
import { Choice } from "@/components/choice";
import { swapDates, swapLock } from "@/lib/content-visual";
import { PictureDay } from "./visual/picture-day";
const InstagramGrid = dynamic(() => import("./visual/instagram-grid").then((m) => m.InstagramGrid), { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-xl bg-slate-50" /> }) as typeof import("./visual/instagram-grid").InstagramGrid;
import { useMediaQuery } from "@/lib/use-media-query";
import { BrandMark } from "@/components/brand-mark";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ConfirmDialog } from "@/components/modal";
import { subStatusOf, passStatusGroup, subsOfGroup, ACTIVE_SUBS, SUB_STATUS_META, type StatusGroup, type SubStatus } from "@/lib/content-status-groups";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { useToast } from "@/components/toast";
import { planCardKind, PLAN_CARD_CLS, PLAN_CARD_LABEL, type PlanCardKind } from "@/lib/content-plan-cards";
import { usePlanActions } from "./plan-cards/use-plan-actions";
import { usePlanTargets, monthTargetRows } from "./plan-cards/use-plan-targets";
import { PlansTab } from "./plan-cards/plans-tab";
const AiIdeasModal = dynamic(() => import("./plan-cards/ai-ideas-modal").then((m) => m.AiIdeasModal), { ssr: false });
import type { ContentItem } from "../data";
import type { MassProduct } from "@/lib/marketing/mass-plan";

// แท็บวางแผน โหลดเมื่อกดเข้า (ไม่ถ่วงแท็บคอนเทนต์/งาน)
const ContentPlanView = dynamic(() => import("@/app/marketing/content-plan/view").then((m) => m.ContentPlanView), {
  ssr: false, loading: () => <div className="px-4 sm:px-8 py-5 space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />)}</div>,
});
// drawer/ป๊อปที่มีตัวพิมพ์ข้อความ (rich text) — โหลดเมื่อเปิดใช้จริง (เดิมลากโค้ดคอนเทนต์ ~2,400 บรรทัด + drawer งาน มาตอนเปิดหน้า)
const AlbumDetailModal = dynamic(() => import("@/components/asset-library/contents/album-detail").then((m) => m.AlbumDetailModal), { ssr: false });
const ContentDrawer = dynamic(() => import("../content/content-drawer").then((m) => m.ContentDrawer), { ssr: false });
const ContentCreateModal = dynamic(() => import("../content/content-create-modal").then((m) => m.ContentCreateModal), { ssr: false });
const TaskDetailDrawer = dynamic(() => import("../task-detail-drawer").then((m) => m.TaskDetailDrawer), { ssr: false });
const CreateTaskModal = dynamic(() => import("../create-task-modal").then((m) => m.CreateTaskModal), { ssr: false });
// วางแผนแบบ Mass (ให้ AI ร่างหลายวันหลายแพลตฟอร์ม → ตรวจ → ลงเป็นร่างทีเดียว) — โหลดเมื่อกดเปิด
const MassPlanModal = dynamic(() => import("./mass-plan-modal").then((m) => m.MassPlanModal), { ssr: false });
const PublishQueueModal = dynamic(() => import("../content/publish-queue").then((m) => m.PublishQueueModal), { ssr: false });
// 📌 แผนโปรโมท: แผงบนแท็บวางแผน + แถบแผนบนปฏิทินคอนเทนต์ (โหลดแยก ไม่ถ่วงหน้า)
const PlanItemsPanel = dynamic(() => import("./plan-items/plan-items-panel").then((m) => m.PlanItemsPanel), { ssr: false, loading: () => <div className="h-40 animate-pulse border-b border-slate-200 bg-slate-50" /> });
const PlanStrip = dynamic(() => import("./plan-items/plan-strip").then((m) => m.PlanStrip), { ssr: false });
const PlanModal = dynamic(() => import("./plan-cards/plan-modal").then((m) => m.PlanModal), { ssr: false });

// สินค้าน่าโปรโมท + หน้าร้าน ในหน้าเดียวกับปฏิทิน (เจ้าของเลือก 2026-12-29) — โหลดเมื่อกดเข้า
const PromoTab = dynamic(() => import("./promo/promo-tab").then((m) => m.PromoTab), { ssr: false, loading: () => <div className="h-40 animate-pulse bg-slate-50" /> });
const StorefrontTab = dynamic(() => import("./promo/storefront-tab").then((m) => m.StorefrontTab), { ssr: false, loading: () => <div className="h-40 animate-pulse bg-slate-50" /> });

type CalMode = "content" | "task" | "plan" | "promote" | "storefront";
/** รายการบนปฏิทิน (รูปกลางของทั้งคอนเทนต์และงาน) — แผงปฏิทินไม่ต้องรู้ว่าเป็นชนิดไหน */
type CalEntry = {
  id: string; kind: CalMode; title: string;
  dateKey: string | null;      // YYYY-MM-DD (คอนเทนต์ = วันตั้งโพสต์ · งาน = กำหนดส่ง)
  time: string | null;         // HH:MM (เฉพาะคอนเทนต์)
  brand_id: string | null; brand_label: string | null;
  status: string; statusLabel: string; statusCls: string; statusDot: string;
  thumb: string | null;        // รูปเล็ก (ปกงาน / รูปสินค้า)
  sub: string | null;          // บรรทัดรอง (ชื่องานที่ผูก / เลขงาน)
  meta: string | null;         // บรรทัดสาม (รหัสสินค้า · แบรนด์ / ผู้รับผิดชอบ)
  platforms: string[]; overdue: boolean;
  hideInBacklog: boolean;      // ยกเลิก/จบแล้ว → ไม่โชว์ในกล่องค้าง (เว้นแต่กรองสถานะนั้นอยู่)
  // ความพร้อมต่อแพลตฟอร์ม (เฉพาะคอนเทนต์) — ไว้ทำไอคอนสี + quick view
  captionPlatforms: string[];                 // แพลตฟอร์มที่มีแคปชั่นแล้ว
  platformImages: Record<string, string[]>;   // รูปที่เลือกต่อแพลตฟอร์ม (r2_key) — ว่าง = ใช้รูปทั้งหมด
  postedLinks?: Record<string, string>;        // ลิงก์โพสต์ที่ลงแล้วต่อแพลตฟอร์ม (กดไอคอน = เปิดโพสต์จริง)
  imageKeys: string[]; imageCount: number;    // รูปแนบทั้งหมด (ตัวอย่าง ≤6) + จำนวน
  postStatus: Record<string, string>;         // posted / scheduled / skip ต่อแพลตฟอร์ม
  isStory: boolean;                           // โพสต์แบบ Story (platform_formats มี "story") — โหมด Story ของปฏิทิน
  fileCount: number;                          // ไฟล์แนบทุกชนิด (รูป/วิดีโอ/ลิงก์) — 0 = ยังไม่มีไฟล์
  formats: Record<string, string>;            // รูปแบบโพสต์ต่อแพลตฟอร์ม (story/reels/…) — Story ไม่ต้องมีแคปชั่น
  albumId?: string | null;                    // สร้างจากอัลบั้ม Contents (คลังไฟล์) — การ์ดขึ้นไอคอนอัลบั้ม
  planKind?: PlanCardKind;                    // คอนเทนต์: ของจริง / แผน / แผนเลยกำหนด / ข้อเสนอ AI (lib/content-plan-cards)
  planReason?: string | null;                 // เหตุผลที่ AI เสนอ (การ์ดชมพู)
  brief?: string | null;                      // บรีฟแบบข้อความย่อ (แผน — โชว์บรรทัดเล็กใต้ชื่อ + ในคำอธิบาย)
  refKeys?: string[];                         // รูปอ้างอิงของบรีฟ (r2_key) — รูปเล็กบนการ์ดแผน
  refUrl?: string | null;                     // ลิงก์อ้างอิงแรก (โหมดดูรูป — ใช้เมื่อไม่มีรูปอ้างอิง)
  jobType?: string | null;                    // ประเภทงาน (lib/content-job-types) — จุดสีบนการ์ด + ตัวกรอง
};
const isPlanish = (e: CalEntry) => !!e.planKind && e.planKind !== "real";

/** Story ที่ลงแผนไว้ก่อน ยังไม่ได้ใส่ไฟล์ (รูป/วิดีโอ/ลิงก์) → ขึ้นป้าย "ยังไม่มีไฟล์" ให้รู้ว่าต้องกลับมาใส่ */
const storyNoFile = (e: CalEntry) => e.isStory && e.fileCount === 0;
/**
 * Story "โพสต์แล้ว" — คอนเทนต์ไม่มีสถานะชื่อ "posted" (มีแค่ ร่าง/พร้อม/ตั้งเวลา/เผยแพร่/ยกเลิก)
 * การติ๊ก ☐ โพสต์แล้ว เก็บรายแพลตฟอร์มใน post_status → ถือว่าโพสต์แล้วเมื่อทุกแพลตฟอร์มที่เป็น Story ติ๊กครบ (หรือสถานะเผยแพร่)
 * (เดิมเช็ก e.status === "posted" ซึ่งไม่มีจริง → ✓ ไม่เคยขึ้น)
 */
function storyPosted(e: CalEntry): boolean {
  if (e.status === "published") return true;
  const ps = e.postStatus ?? {};
  const storyPlats = Object.entries(e.formats ?? {}).filter(([, f]) => f === "story").map(([p]) => p);
  const targets = storyPlats.length ? storyPlats : Object.keys(ps);
  return targets.length > 0 && targets.every((p) => ps[p] === "posted");
}
function NoFileBadge() {
  const t = useT();
  return (
    <span title={t("Story นี้ยังไม่มีไฟล์ — กดเปิด แล้วใส่ไฟล์ที่การ์ดรูป/วิดีโอ (＋ เพิ่ม / จัดการ)", "This story has no file yet — open it and add files in the image/video card (＋ Add / Manage)")}
      className="shrink-0 text-[9px] leading-none text-amber-600">{t("ไม่มีไฟล์", "No file")}</span>
  );
}

/** ความพร้อมของแพลตฟอร์มหนึ่ง ๆ บนการ์ด: โพสต์แล้ว / ข้าม / พร้อม / ขาดอะไร — กติกาอยู่ที่ของกลาง lib/content-readiness
 *  (ไม่ต้องมีแคปชั่น: แพลตฟอร์มที่ ⚙️ ตั้ง "ไม่ใช้แคปชั่น" เช่น Shopee/Lazada · แพลตฟอร์มที่ลงเป็น Story → มีรูปก็พร้อมโพสต์) */
const platReadiness = (e: CalEntry, pset?: PlatformSettings | null): PlatReady[] => platformReadiness(e, pset);
const READY_RING: Record<PlatReady["state"], string> = {
  posted: "ring-emerald-500 bg-emerald-50", scheduled: "ring-blue-500 bg-blue-50", failed: "ring-rose-500 bg-rose-50", ready: "ring-emerald-400 bg-white", missing: "ring-amber-400 bg-amber-50", skip: "ring-slate-300 bg-slate-100 opacity-50",
};
// ป้ายสองภาษา (getter → ประเมินตอน render ตามภาษาปัจจุบัน)
const READY_LABEL: Record<PlatReady["state"], string> = {
  get posted() { return tr("โพสต์แล้ว", "Posted"); },
  get scheduled() { return tr("ตั้งเวลาแล้ว", "Scheduled"); },
  get failed() { return tr("โพสต์อัตโนมัติไม่สำเร็จ", "Auto-post failed"); },
  get ready() { return tr("พร้อมโพสต์", "Ready to post"); },
  get missing() { return tr("ยังขาด", "Missing"); },
  get skip() { return tr("ข้าม", "Skipped"); },
};
const MISSING_LABEL: Record<"caption" | "image", string> = {
  get caption() { return tr("แคปชั่น", "Caption"); },
  get image() { return tr("รูป", "Image"); },
};

/** แถวไอคอนแพลตฟอร์มเล็ก ๆ บนการ์ด — วงสีบอกความพร้อม (เขียว=พร้อม/โพสต์แล้ว · เหลือง=ยังขาดแคปชั่นหรือรูป · เทา=ข้าม) */
function PlatIcons({ list, size = 12, onGo, postedLinks }: { list: PlatReady[]; size?: number;
  /** กดไอคอน = ไปหน้าโพสต์ของแอปนั้น (โพสต์แล้ว = เปิดโพสต์จริง) — ไม่ใส่ = แค่ป้าย */
  onGo?: (code: string) => void; postedLinks?: Record<string, string> }) {
  const t = useT(); // re-render ตอนสลับภาษา
  if (!list.length) return null;
  return (
    <span className="inline-flex items-center gap-0.5 shrink-0">
      {list.slice(0, 6).map((p) => (
        <span key={p.code} title={`${platformLabel(p.code)}: ${READY_LABEL[p.state]}${p.missing.length ? ` ${p.missing.map((m) => MISSING_LABEL[m]).join("+")}` : ""}${onGo ? (p.state === "posted" && postedLinks?.[p.code] ? t(" · กดเพื่อเปิดโพสต์", " · click to open the post") : t(" · กดเพื่อคัดลอกแคปชั่น + ไปหน้าโพสต์", " · click to copy caption + open the post page")) : ""}`}
          {...(onGo ? { role: "button", tabIndex: 0, onClick: (ev: { stopPropagation(): void; preventDefault(): void }) => { ev.stopPropagation(); ev.preventDefault(); onGo(p.code); }, onKeyDown: (ev: { key: string; stopPropagation(): void; preventDefault(): void }) => { if (ev.key === "Enter" || ev.key === " ") { ev.stopPropagation(); ev.preventDefault(); onGo(p.code); } } } : {})}
          className={`inline-flex items-center justify-center rounded-full ring-1 ${READY_RING[p.state]} ${onGo ? "cursor-pointer hover:ring-2 hover:ring-violet-400" : ""}`} style={{ width: size + 4, height: size + 4 }}>
          <PlatformIcon code={p.code} iconKey={platformMeta(p.code)?.icon_key ?? null} size={size} />
        </span>
      ))}
      {list.length > 6 && <span className="text-[9px] text-slate-400">+{list.length - 6}</span>}
    </span>
  );
}

/**
 * Quick view ของคอนเทนต์ — ชี้เมาส์ค้าง (จอที่มีเมาส์) หรือแตะ ⓘ (จอสัมผัส): รูปที่จะลง + ต่อแพลตฟอร์มว่าขาดอะไร (แคปชั่น/รูป)
 * วางแบบ fixed ผ่าน portal (ไม่โดนช่องวันตัด) — แบบเดียวกับ Popover ของกลาง แต่เปิดด้วย hover
 */
/** ปุ่มในการ์ดลอย (ต่อแพลตฟอร์ม): 📋 คัดลอกแคปชั่น · ☐ โพสต์แล้ว — texts = ข้อความที่ประกอบแล้ว (undefined = กำลังโหลด) */
type QvActions = { texts: Record<string, string> | "error" | undefined; busy: string | null; onCopy: (code: string) => void; onTogglePosted: (code: string) => void;
  /** ไปหน้าโพสต์ของแอป (โพสต์แล้ว = เปิดโพสต์จริง) */
  onGo?: (code: string) => void; canGo?: (code: string) => boolean };
function QuickView({ e, plats, open, anchor, rect, actions, onClose, onOpen, onFull, imagesOnly }: { e: CalEntry; plats: PlatReady[]; open: boolean; anchor: HTMLElement | null; rect?: DOMRect | null; actions?: QvActions; onClose: () => void; onOpen: () => void; onFull?: () => void;
  /** ชี้เมาส์ = โชว์แค่หัว + รูป (เจ้าของสั่ง 2026-12-15) · แตะ ⓘ/กดเปิดค้าง = แบบเต็ม */
  imagesOnly?: boolean }) {
  const t = useT();
  const [deepCheck, setDeepCheck] = useState(false);   // ✅ เช็คความพร้อมเต็ม (สินค้า/ราคา/ลิงก์ร้าน/การเชื่อมต่อ) — กดถึงโหลด ไม่หน่วงการ์ด
  useEffect(() => { setDeepCheck(false); }, [e.id]);
  if (!open || !anchor || typeof document === "undefined") return null;
  // การ์ดในปฏิทินถูกสร้างใหม่ทุกครั้งที่หน้าอัปเดต (เช่น หลังติ๊กโพสต์แล้ว/ขึ้นแจ้งเตือน) → ปุ่มเดิมหลุดจากหน้า ใช้ตำแหน่งที่จำไว้ตอนเปิดแทน
  const r = anchor.isConnected || !rect ? anchor.getBoundingClientRect() : rect;
  const W = imagesOnly ? 260 : actions ? 340 : 300; const left = Math.min(Math.max(8, r.left), window.innerWidth - W - 8);
  const above = window.innerHeight - r.bottom < 300 && r.top > 300;
  const style: React.CSSProperties = above ? { position: "fixed", left, bottom: window.innerHeight - r.top + 4, width: W, zIndex: 80 } : { position: "fixed", left, top: r.bottom + 4, width: W, zIndex: 80 };
  const missingAny = plats.filter((p) => p.state === "missing");
  const shown = e.imageKeys.slice(0, 4);
  if (e.isStory) {
    const sw = 230; const st: React.CSSProperties = { ...style, left: Math.min(Math.max(8, r.left), window.innerWidth - sw - 8), width: sw };
    return createPortal(
      <div style={st} className="rounded-lg border border-slate-200 bg-white shadow-lg p-2 text-[11px]" onMouseEnter={onOpen} onMouseLeave={onClose}>
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${e.statusDot}`} />
          <span className="truncate font-medium text-slate-700"><Icon value="i:book-2" className="mr-1" />{e.title}</span>
          <span className="ml-auto shrink-0 text-[10px] text-slate-400">{e.statusLabel}</span>
        </div>
        {shown.length > 0 && (
          <div className="mt-1.5 flex gap-1">
            {shown.map((k) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={k} src={r2ImageUrl(k, 120) ?? ""} alt="" className="h-10 w-10 rounded object-cover border border-slate-200" />
            ))}
          </div>
        )}
        <div className="mt-1.5 flex items-center gap-1.5 text-[10px]">
          <PlatIcons list={plats} size={10} />
          <span className={e.fileCount ? "text-slate-400" : "text-amber-600"}>{e.fileCount ? <><Icon value="i:paperclip" className="mr-1" />{e.fileCount} {t("ไฟล์", "files")}</> : t("ยังไม่มีไฟล์", "No file yet")}</span>
          <span className="ml-auto text-slate-400">{t("คลิกเพื่อเปิด", "Click to open")}</span>
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div data-qv style={style} className="rounded-xl border border-slate-200 bg-white shadow-xl p-2.5 text-xs" onMouseEnter={onOpen} onMouseLeave={onClose}
      onClick={(ev) => ev.stopPropagation()}>
      <div className="flex items-start gap-2">
        <span className={`h-2 w-2 rounded-full mt-1.5 shrink-0 ${e.statusDot}`} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-800 leading-snug line-clamp-2">{e.title}</div>
          <div className="text-[10px] text-slate-400">{e.time ? `${e.time} · ` : ""}{e.brand_label ?? ""}{e.meta ? ` · ${e.meta}` : ""} · {e.statusLabel}</div>
        </div>
      </div>
      {/* รูปที่จะลง */}
      {shown.length > 0 ? (
        <div className={`mt-2 grid gap-1 ${shown.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
          {shown.map((k, i) => (
            <div key={k} className={`relative overflow-hidden rounded-md bg-slate-100 ${shown.length === 1 ? "aspect-[4/3]" : "aspect-square"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(k, 300) ?? ""} alt="" className="w-full h-full object-cover" />
              {i === 3 && e.imageCount > 4 && <span className="absolute inset-0 bg-black/50 text-white flex items-center justify-center text-base font-semibold">+{e.imageCount - 4}</span>}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2 rounded-md border border-dashed border-amber-300 bg-amber-50 px-2 py-2 text-center text-[11px] text-amber-700"><Icon value="i:photo" className="mr-1" />{t("ยังไม่มีรูปที่จะลง", "No images to post yet")}</div>
      )}
      {/* ต่อแพลตฟอร์ม */}
      {!imagesOnly && plats.length > 0 && (
        <div className="mt-2 space-y-0.5">
          {plats.map((p) => (
            <div key={p.code} className="flex items-center gap-1.5">
              <PlatformIcon code={p.code} iconKey={platformMeta(p.code)?.icon_key ?? null} size={13} />
              <span className="text-slate-700 w-[72px] truncate">{platformLabel(p.code)}</span>
              {/* โพสต์แล้ว + มีปุ่มติ๊ก = ปุ่มเขียวทำหน้าที่เป็นป้ายแทน (ไม่ให้ซ้ำ) */}
              {!(actions && p.state === "posted") && (
                <span className={`text-[10px] px-1.5 py-px rounded-full ${p.state === "posted" ? "bg-emerald-100 text-emerald-700" : p.state === "scheduled" ? "bg-blue-100 text-blue-700" : p.state === "failed" ? "bg-rose-100 text-rose-700" : p.state === "ready" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : p.state === "skip" ? "bg-slate-100 text-slate-500" : "bg-amber-100 text-amber-800"}`}>
                  {p.state === "missing" ? `${t("ขาด", "Missing")} ${p.missing.map((m) => MISSING_LABEL[m]).join(" + ")}` : READY_LABEL[p.state]}
                </span>
              )}
              {(p.state === "ready" || p.state === "missing") && <span className={`text-[10px] ${p.manual ? "text-slate-500" : "text-violet-600"}`} title={p.manual ? t("แพลตฟอร์มนี้ระบบยังโพสต์ให้ไม่ได้ — คัดลอกแคปชั่นแล้วลงในแอปเอง แล้วติ๊กว่าลงแล้ว", "Auto-post isn't available for this platform — copy the caption, post in the app, then tick as posted") : t("ระบบโพสต์ให้ได้ (กดโพสต์เลย หรือตั้งคิว)", "Auto-post available (post now or queue)")}>{p.manual ? <><Icon value="i:hand-stop" className="mr-1" />{t("ต้องกดเอง", "Manual")}</> : <><Icon value="i:robot" className="mr-1" />{t("ระบบลงให้", "Auto")}</>}</span>}
              {p.captionOff && p.state !== "skip" && <span className="text-[10px] text-slate-400" title={p.isStory ? t("ลงเป็น Story — ไม่ต้องมีแคปชั่น", "Posted as a story — no caption needed") : t("ตั้งไว้ที่ปุ่มตั้งค่าแพลตฟอร์ม — แพลตฟอร์มนี้ลงแค่รูป", "Set in platform settings — this platform posts images only")}>{p.isStory ? "Story" : t("ไม่ใช้แคปชั่น", "No caption")}</span>}
              <span className="ml-auto flex items-center gap-1 shrink-0">
                {p.images.length > 0 && e.platformImages[p.code]?.length ? <span className="text-[10px] text-slate-400"><Icon value="i:photo" className="mr-1" />{e.platformImages[p.code].length}</span> : null}
                {/* ↗ ไปหน้าโพสต์ / เปิดโพสต์ที่ลงแล้ว (lib/platform-post-pages) */}
                {actions?.onGo && p.state !== "skip" && (actions.canGo?.(p.code) ?? true) && (() => {
                  const open = p.state === "posted" && !!e.postedLinks?.[p.code];
                  return (
                    <button type="button" onClick={() => actions.onGo?.(p.code)}
                      title={open ? t("เปิดโพสต์ที่ลงแล้ว", "Open the published post") : t(`คัดลอกแคปชั่น + เปิดหน้าโพสต์ ${platformLabel(p.code)}`, `Copy caption + open ${platformLabel(p.code)}`)}
                      className="h-5 inline-flex items-center rounded border border-slate-200 px-1.5 text-[10px] text-slate-600 hover:bg-violet-50 hover:text-violet-700 hover:border-violet-200">{open ? t("เปิดโพสต์ ↗", "Open ↗") : t("ไปหน้าโพสต์ ↗", "Post page ↗")}</button>
                  );
                })()}
                {/* 📋 คัดลอกแคปชั่นที่จะโพสต์ (ข้อความเดียวกับปุ่ม 📋 ใน drawer) */}
                {actions && !p.captionOff && p.state !== "skip" && (() => {
                  const tx = actions.texts; const text = tx && tx !== "error" ? (tx[p.code] ?? "") : "";
                  const loading = tx === undefined;
                  return (
                    <button type="button" onClick={() => actions.onCopy(p.code)} disabled={loading || tx === "error" || !text}
                      title={loading ? t("กำลังเตรียมแคปชั่น…", "Preparing caption…") : tx === "error" ? t("โหลดแคปชั่นไม่สำเร็จ — เปิดการ์ดเพื่อคัดลอก", "Couldn't load caption — open the card to copy") : text ? t(`คัดลอกแคปชั่น ${platformLabel(p.code)}`, `Copy ${platformLabel(p.code)} caption`) : t("ยังไม่มีแคปชั่น — คลิกการ์ดเพื่อเขียน", "No caption yet — click the card to write one")}
                      className="h-5 w-6 rounded border border-slate-200 text-[10px] text-slate-500 hover:bg-violet-50 hover:text-violet-700 hover:border-violet-200 disabled:opacity-40">{loading ? "…" : <Icon value="i:clipboard-list" />}</button>
                  );
                })()}
                {/* ☐ โพสต์แล้ว (บันทึกทันที · กดซ้ำ = ยกเลิก) — ข้าม/ตั้งเวลาแล้ว ไม่มีปุ่ม (เหมือนใน drawer) */}
                {actions && (p.state === "posted" || p.state === "ready" || p.state === "missing") && (() => {
                  const posted = p.state === "posted"; const busy = actions.busy === p.code;
                  return (
                    <button type="button" onClick={() => actions.onTogglePosted(p.code)} disabled={busy}
                      title={posted ? t("โพสต์แล้ว — กดอีกครั้งเพื่อยกเลิก", "Posted — click again to undo") : t("โพสต์เสร็จแล้ว → ติ๊กที่นี่ (บันทึกทันที)", "Done posting → tick here (saves instantly)")}
                      className={`h-5 inline-flex items-center gap-1 rounded-full border px-1.5 text-[10px] font-medium disabled:opacity-60 ${posted ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700" : "bg-white text-slate-500 border-slate-300 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700"}`}>
                      <span className={`inline-flex h-3 w-3 items-center justify-center rounded-sm border text-[8px] leading-none ${posted ? "bg-white text-emerald-600 border-white" : "bg-white border-slate-400"}`}>{busy ? "…" : posted ? "✓" : ""}</span>
                      {t("โพสต์แล้ว", "Posted")}
                    </button>
                  );
                })()}
              </span>
            </div>
          ))}
        </div>
      )}
      {!imagesOnly && e.kind === "content" && (deepCheck
        ? <div className="mt-2"><PostReadinessBox contentId={e.id} compact /></div>
        : <button type="button" onClick={() => setDeepCheck(true)}
            className="mt-2 w-full h-6 inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-violet-50 hover:text-violet-700 hover:border-violet-200"
            title={t("เช็คครบ: สินค้า · ราคา · สี · ลิงก์ร้าน · ความยาวแคปชั่น · การเชื่อมต่อเพจ", "Full check: product · price · colour · shop links · caption length · page connection")}>
            <Icon value="i:list-check" />{t("เช็คความพร้อมก่อนโพสต์", "Check post readiness")}
          </button>)}
      {!imagesOnly && <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>{missingAny.length ? <><Icon value="i:alert-triangle" className="mr-1" />{t("ยังขาด", "Missing")} {missingAny.length}/{plats.length} {t("แพลตฟอร์ม", "platforms")}</> : plats.length ? t("✓ ครบทุกแพลตฟอร์ม", "✓ All platforms ready") : t("ยังไม่เลือกแพลตฟอร์ม", "No platform selected")}</span>
        {onFull
          ? <button type="button" onClick={onFull} className="rounded-md bg-violet-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-violet-700">{t("เปิดแก้เต็ม ↗", "Open full editor ↗")}</button>
          : <span>{t("คลิกการ์ดเพื่อเปิดแก้", "Click the card to edit")}</span>}
      </div>}
    </div>,
    document.body,
  );
}

export function ContentCalendarView() {
  const t = useT();
  // 🧪 โหมดทดลอง — ต้องอยู่ก่อน hook โหลดข้อมูลทุกตัว (เปิดด่านกั้นก่อนคำขอแรก) · docs/content-trial.md
  const toast = useToast();
  const trial = useContentTrial(() => toast.warning(t("โหมดทดลอง ไม่เปิดหน้าโพสต์จริง", "Trial mode doesn't open the real posting page")));
  const readOnly = (e: { id: string }) => trial.on && !isTrialId(e.id);
  const trialCls = (e: { id: string }) => (!trial.on ? "" : isTrialId(e.id) ? "rounded-lg outline-dashed outline-2 outline-offset-1 outline-amber-400" : "opacity-50 grayscale");
  const { platforms } = useCreativeOptions();
  const { statuses: taskStatuses } = useCreativeStatuses();
  // โหมดปฏิทิน: คอนเทนต์ (วันตั้งโพสต์) / งาน (กำหนดส่ง) / วางแผน / สินค้าน่าโปรโมท / หน้าร้าน — จำใน URL ?cal=task | plan | promote | storefront
  const [mode, setModeState] = useState<CalMode>("content");
  const sfDirty = useRef(false);   // แท็บหน้าร้านมีแก้ค้าง → ถามก่อนสลับแท็บ
  const onSfDirty = useCallback((d: boolean) => { sfDirty.current = d; }, []);
  const [leaveSf, setLeaveSf] = useState<CalMode | null>(null);
  const setMode = (m: CalMode, force = false) => {
    if (m === mode) return;
    if (sfDirty.current && !force) { setLeaveSf(m); return; }
    setModeState(m); setStatusFilter("all"); setCancelAsk(null);
    try { const u = new URL(window.location.href); if (m !== "content") u.searchParams.set("cal", m); else u.searchParams.delete("cal"); u.searchParams.delete("design"); window.history.replaceState(null, "", u.toString()); } catch { /* noop */ }
  };
  const [detail, setDetail] = useState<{ kind: CalMode; id: string } | null>(null);
  const [autoStory, setAutoStory] = useState(false);   // ?story=1 → เปิดป๊อป Story (เตือน Story แบบกดเอง)
  const [autoPost, setAutoPost] = useState<PostIntent | null>(null);   // ลิงก์สั่งโพสต์ ?post=&at= (ครั้งเดียวต่อการเปิด)
  const [albumOpen, setAlbumOpen] = useState<string | null>(null);   // ป๊อปอัลบั้ม (กดในกล่อง "อัลบั้มรอลง")
  const [brandFilter, setBrandFilter] = useState<string>("all");   // "all" | brandId
  const [platformFilter, setPlatformFilter] = useState<string>("all");   // "all" | platform value
  const [jobFilter, setJobFilter] = useState<string>("all");             // "all" | ประเภทงาน id | "none" = ไม่ระบุ
  const { all: jobTypesAll, active: jobTypesActive } = useJobTypes();
  const [statusFilter, setStatusFilter] = useState<string>("all");   // "all" | สถานะ (ตามโหมด)
  // โหมดคอนเทนต์: สถานะ 2 กลุ่ม ทั้งหมด / กำลังทำ + สถานะย่อย (lib/content-status-groups · เจ้าของเลือก 2026-12-15)
  const [statusGroup, setStatusGroup] = useState<StatusGroup>("all");
  const [openGroups, setOpenGroups] = useState<Set<StatusGroup>>(() => new Set());   // กลุ่มสถานะพับไว้ก่อน กดถึงกาง (เจ้าของสั่ง 2026-12-15)
  const [statusSubs, setStatusSubs] = useState<SubStatus[]>([]);   // ว่าง = ทุกสถานะย่อยในกลุ่ม
  const [withCancelled, setWithCancelled] = useState(false);
  // แผงซ้าย (จอคอม): ตัวกรอง / ยังไม่ลงวัน / อัลบั้ม / แผน — จำต่อคน
  const [sideTab, setSideTab] = useUserPref<"filter" | "backlog" | "albums" | "plans">("content_calendar_left_tab", "filter", (v) => (v === "filter" || v === "backlog" || v === "albums" || v === "plans" ? v : null));
  const isDesk = useMediaQuery("(min-width: 1024px)");
  const [notReady, setNotReady] = useState(false);   // ⚠ ยังไม่พร้อม = โพสต์ที่ยังขาดแคปชั่นหรือรูปในแพลตฟอร์มใดแพลตฟอร์มหนึ่ง (ใช้ร่วมกับตัวกรองอื่นได้)
  const [offset, setOffset] = useState(0);                          // เลื่อนเดือน (0 = เดือนนี้)
  const [createOpen, setCreateOpen] = useState(false);
  const [taskCreateOpen, setTaskCreateOpen] = useState(false);
  const [massOpen, setMassOpen] = useState(false);   // ป๊อปวางแผนแบบ Mass
  const [massInit, setMassInit] = useState<{ brandId: string | null; products: MassProduct[]; newSlots: number } | null>(null);   // สินค้าที่หยิบจากแท็บสินค้าน่าโปรโมท
  // รูป → แผน (ขั้น "เริ่มจากรูป" ในป๊อป Mass · ปุ่ม หรือ ลากรูปจากเครื่องลงช่องวัน)
  const [massPhotos, setMassPhotos] = useState<{ files: File[]; date: string | null } | null>(null);
  const [queueOpen, setQueueOpen] = useState(false); // 📤 ป๊อปภาพรวมคิวโพสต์อัตโนมัติ
  // ?queue=1 = เปิดป๊อปคิวโพสต์ทันที (ลิงก์จากหน้าบัญชีแพลตฟอร์ม › ภาพรวม 30 วัน)
  useEffect(() => { try { if (new URLSearchParams(window.location.search).get("queue") === "1") setQueueOpen(true); } catch { /* noop */ } }, []);
  const [createDate, setCreateDate] = useState<string | null>(null);   // วันตั้งโพสต์ prefill (จากช่องที่คลิก)
  const [createPreset, setCreatePreset] = useState<ContentCreatePreset | null>(null);   // ค่าตั้งต้นฟอร์ม (โหมด Story)
  // 📖 โหมด Story: แถบเล็กใต้ทุกวันบอกว่า "ทำ Story ของวันนี้รึยัง" (เจ้าของลง Story ทุกวัน) — จำค่าไว้ในเครื่อง
  const [storyMode, setStoryMode] = useState<boolean>(() => typeof window !== "undefined" && window.localStorage.getItem("content-calendar-story") === "1");
  const toggleStory = () => setStoryMode((v) => { try { window.localStorage.setItem("content-calendar-story", v ? "0" : "1"); } catch { /* ignore */ } return !v; });
  // ＋ ในแถบ Story → ป๊อปเล็ก (หัวข้อ/ประเภท/ที่อยู่ไฟล์) ไม่ใช่ฟอร์มคอนเทนต์เต็ม (เจ้าของขอ) — story-quick-modal.tsx
  const [storyDay, setStoryDay] = useState<string | null>(null);
  const openStoryCreate = (dayKey: string) => setStoryDay(dayKey);
  void setCreatePreset;
  // ลากวาง: จำ id + เวลาเดิมของการ์ดที่กำลังลาก + ช่องที่เมาส์ลอยอยู่
  const dragRef = useRef<{ id: string; time: string | null } | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  // 🗂 อัลบั้ม Contents (คลังไฟล์) ที่รอลง — ลากลงวัน / หยิบจากป๊อปช่องวัน = ป๊อปสร้างโพสต์พร้อมไฟล์ในอัลบั้ม
  const albumDragRef = useRef<ContentAlbum | null>(null);
  const [createBrandId, setCreateBrandId] = useState<string | null>(null);   // แบรนด์ของอัลบั้ม (ทับแท็บแบรนด์ที่เลือก)
  const waitingAlbums = useWaitingAlbums(brandFilter);
  const openAlbumPost = async (a: ContentAlbum, dayKey: string) => {
    try {
      const d = await getContentAlbum(a.id);
      setCreatePreset(albumPostPreset(d)); setCreateDate(dayKey); setCreateBrandId(d.brand_id); setCreateOpen(true);
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  // quick view ของการ์ดคอนเทนต์ (ชี้ค้าง/แตะ ⓘ) — เก็บ id + ปุ่มที่ยึดตำแหน่ง
  const [quickView, setQuickView] = useState<{ id: string; anchor: HTMLElement; rect: DOMRect; sticky?: boolean } | null>(null);
  // ป๊อปดูเร็วที่เปิดจากกล่อง "ยังไม่ลงวันที่" (กดเปิด) — ค้างไว้จนกดข้างนอก / Esc
  useEffect(() => {
    if (!quickView?.sticky) return;
    const down = (ev: MouseEvent) => { const el = ev.target as Element | null; if (!el?.closest?.("[data-qv]") && !el?.closest?.("[data-qv-anchor]")) setQuickView(null); };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") setQuickView(null); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [quickView?.sticky]);
  const qvTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canHover = useCanHover();
  useEffect(() => { if (!canHover) return; const off = () => setQuickView(null); window.addEventListener("scroll", off, true); return () => window.removeEventListener("scroll", off, true); }, [canHover]);
  // (เอาออก 2026-10-14) เดิมหมุนลูกกลิ้งบนปฏิทิน = เปลี่ยนเดือน — เจ้าของขอให้เลื่อนหน้าธรรมดา ใช้ปุ่ม ‹ › เปลี่ยนเดือนแทน

  const pushToast = usePushToast();   // แจ้งเตือนผ่าน toast กลาง (components/toast)

  // ใช้ cache ร่วมกับหน้าคอนเทนต์/หน้างาน (key เดียวกัน) — เข้าหน้านี้เห็นทันที · งานโหลดเฉพาะตอนอยู่โหมดงาน
  const itemsSWR = useSWRLite("creative:content", () => listContent());
  // 📤 คิวโพสต์อัตโนมัติ — ตัวเลขบนปุ่ม (ล้ม = แดง ให้เห็นทันที) · key เดียวกับป๊อป/ drawer → ตั้ง/ยกเลิกคิวแล้วเลขเปลี่ยนตาม
  const queueSWR = useSWRLite(mode === "content" ? PUBLISH_JOBS_SWR_KEY : null, () => listPublishJobs());
  const queueFailed = (queueSWR.data ?? []).filter((j) => j.status === "failed").length;
  const queueActive = (queueSWR.data ?? []).filter((j) => j.status === "queued" || j.status === "running" || j.status === "processing").length;
  const tasksSWR = useSWRLite(mode === "task" ? "creative:tasks:all" : null, () => listTasks({ sort_by: "updated_at", sort_dir: "desc" }), { refreshMs: 20000, timeoutMs: 15000 });
  const brandsSWR = useSWRLite("creative:brands", () => listBrands());
  const campaignsSWR = useSWRLite("creative:campaigns", () => listCampaigns());
  const stylesSWR = useSWRLite("creative:brand-cal-styles", () => listBrandCalStyles());
  // ⚙️ ตั้งค่าแพลตฟอร์ม (เช่น Shopee/Lazada "ไม่ใช้แคปชั่น") — ใช้ตัดสินว่าพร้อมโพสต์หรือยัง · key เดียวกับ drawer (แก้ตั้งค่าแล้วปฏิทินเปลี่ยนตามทันที)
  const psetSWR = useSWRLite(PLATFORM_SETTINGS_SWR_KEY, () => getPlatformSettings());
  const pset = psetSWR.data;
  const isNotReady = useCallback((e: CalEntry) => e.kind === "content" && !isPlanish(e) && e.status !== "cancelled" && platReadiness(e, pset).some((p) => p.state === "missing"), [pset]);
  const items = useMemo(() => itemsSWR.data ?? [], [itemsSWR.data]);
  // 🧭 ข้อเสนอ AI (การ์ดชมพู) — โหลดแยก เพราะคีย์ "creative:content" ใช้ร่วมกับหน้าอื่น (หน้าอื่นไม่ควรเห็นข้อเสนอ)
  const proposalsSWR = useSWRLite(mode === "content" ? "creative:content:proposals" : null, () => listContent({ proposals: "only" }));
  const proposals = useMemo(() => proposalsSWR.data ?? [], [proposalsSWR.data]);
  // 🔁 รอบเทมเพลตประจำของเดือนที่ดู (การ์ดส้ม) — เฉพาะรอบที่ยัง "วางแผน" (เปลี่ยนเป็นโพสต์แล้ว = โพสต์จริงขึ้นแทน)
  const occRange = useMemo(() => { const d = new Date(); const a = new Date(d.getFullYear(), d.getMonth() + offset, 1); const p = (n: number) => String(n).padStart(2, "0"); const last = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate(); const ymk = `${a.getFullYear()}-${p(a.getMonth() + 1)}`; return { from: `${ymk}-01`, to: `${ymk}-${p(last)}` }; }, [offset]);
  const occSWR = useSWRLite(mode === "content" ? `${PLAN_RECURRING_SWR}:cal:${occRange.from}` : null, () => listPlanRecurring(occRange));
  const occurrences = useMemo(() => (occSWR.data?.occurrences ?? []).filter((o) => o.status === "planned"), [occSWR.data]);
  const occByEntryId = useMemo(() => new Map(occurrences.map((o) => [`occ:${o.key}`, o])), [occurrences]);
  const occRuleName = useCallback((o: PlanOccurrence) => occSWR.data?.rules.find((r) => r.id === o.recurring_id), [occSWR.data]);
  // ตัวรวม (โพสต์ + ข้อเสนอ) ให้คำสั่งแผนแก้ได้ทั้งสองชุด — รับข้อเสนอ = ย้ายจากชุดข้อเสนอไปชุดโพสต์เอง
  const planSwr = useMemo(() => ({
    data: [...items, ...proposals],
    mutate: (v: ContentItem[]) => { itemsSWR.mutate(v.filter((c) => c.plan_state !== "proposal")); proposalsSWR.mutate(v.filter((c) => c.plan_state === "proposal")); },
    revalidate: async () => { await Promise.all([itemsSWR.revalidate(true), proposalsSWR.revalidate(true)]); },
  }), [items, proposals, itemsSWR, proposalsSWR]);
  const planActions = usePlanActions(planSwr);
  // แสดงแผน (การ์ดแผน/ข้อเสนอ AI/รอบเทมเพลต) — จำต่อคน ตามไปทุกเครื่อง
  const [showPlans, setShowPlans] = useUserPref<boolean>("content_calendar_show_plans", true, (v) => (typeof v === "boolean" ? v : null));
  const ctx = useContextMenu();
  // 🖼 มุมมองปฏิทิน: ข้อความ / รูป / Instagram (เจ้าของเลือก 2027-01-02 แบบ A) — จำต่อคน
  const [viewPref, setView] = useUserPref<"text" | "picture" | "instagram">("content_calendar_view", "text", (v) => (v === "text" || v === "picture" || v === "instagram" ? v : null));
  const view = mode === "content" ? viewPref : "text";
  const enterTrialMode = useEnterTrial();
  const [planModal, setPlanModal] = useState<{ item: ContentItem | null; date: string | null; view?: boolean } | null>(null);
  const [recurOpen, setRecurOpen] = useState(false);   // 🔁 ป๊อปเทมเพลตประจำ
  const [jobTypesOpen, setJobTypesOpen] = useState(false);   // 🎯 จัดการประเภทงาน
  const [ideasOpen, setIdeasOpen] = useState(false);   // ✨ ป๊อปให้ AI ช่วยคิด
  const targetsSWR = usePlanTargets();
  const targetsFor = useCallback((brandId: string, ymKey: string) => monthTargetRows(targetsSWR.data, items, ymKey, brandId), [targetsSWR.data, items]);
  const [planSel, setPlanSel] = useState<Set<string>>(new Set());   // เลือกหลายแผน (โหมดเลือกกลาง)
  const tasks = useMemo(() => tasksSWR.data ?? [], [tasksSWR.data]);
  const brands = brandsSWR.data ?? [];
  // 🔔 รอบเปลี่ยนที่ต้องเตรียม → ตัวเลขบนแท็บวางแผน (กฎ = แคชร่วมกับแท็บวางแผน)
  const { can } = useAuth();
  const { rules: refreshRules } = useRefreshRules();
  const refreshAlerts = useMemo(() => refreshStatuses(refreshRules, items.filter((c) => !c.is_template), bangkokDateKey(new Date()))
    .filter((s) => REFRESH_ALERT_STATES.includes(s.state)).length, [refreshRules, items]);
  const campaigns = campaignsSWR.data ?? [];
  const styleMap = useMemo(() => Object.fromEntries((stylesSWR.data ?? []).map((s) => [s.brand_id, s])) as Record<string, BrandCalStyle>, [stylesSWR.data]);
  const loading = mode === "content" ? itemsSWR.loading : tasksSWR.loading;
  const loadError = mode === "content" ? (!!itemsSWR.error && items.length === 0) : (!!tasksSWR.error && tasks.length === 0);   // โหลดพลาด + ไม่มีข้อมูลเก่า → โชว์หน้าผิดพลาด
  const [styleBrandId, setStyleBrandId] = useState<string | null>(null);   // แบรนด์ที่กำลังแต่งหน้า
  const reload = useCallback(() => { void itemsSWR.revalidate(true); if (mode === "content") { void proposalsSWR.revalidate(true); void occSWR.revalidate(true); } if (mode === "task") void tasksSWR.revalidate(true); }, [itemsSWR, proposalsSWR, occSWR, tasksSWR, mode]);
  // เปิด drawer จากลิงก์ ?content=<id> / ?task=<id> · โหมดจาก ?cal=task
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const cid = sp.get("content"); const tid = sp.get("task");
    if (sp.get("cal") === "task" || tid) setModeState("task");
    else if (!cid && ["plan", "promote", "storefront"].includes(sp.get("cal") ?? "")) setModeState(sp.get("cal") as CalMode);
    if (cid) setDetail({ kind: "content", id: cid }); else if (tid) setDetail({ kind: "task", id: tid });
    // ?post=facebook,instagram&at=YYYY-MM-DDTHH:mm (ลิงก์จากผู้ช่วยเสียง/LINE/Claude) → เปิดป๊อปยืนยันโพสต์ให้ คนกดเอง · lib/voice-post
    if (cid && sp.get("story") === "1") setAutoStory(true);
    if (cid && sp.get("post")) setAutoPost(parsePostIntent(sp.get("post"), sp.get("at")));
    // ?new=1&parent=CODE → ฟอร์มสร้างโพสต์พร้อมสินค้า (ทางลัด "ลงปฏิทินคอนเทนต์" จากหน้าสินค้าที่ขายได้ · ฟอร์มรับสินค้าหลักได้ 1 ตัว = ตัวแรก)
    if (!cid && !tid && sp.get("new") === "1" && sp.get("parent")) void parentsFromParam(sp.get("parent")).then((p) => { setCreatePreset(p[0] ? { parent: p[0] } : null); setCreateDate(null); setCreateOpen(true); });
  }, []);

  // ผู้ช่วยเสียงสั่งโพสต์ตอนอยู่หน้านี้อยู่แล้ว (URL เปลี่ยนแค่ query) → เปิด drawer ใหม่พร้อมป๊อปยืนยัน
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<PostIntentEventDetail>).detail; if (!d?.contentId) return;
      setDetail(null); setAutoPost(null);
      setTimeout(() => { setModeState("content"); setAutoPost(d.intent); setDetail({ kind: "content", id: d.contentId }); }, 30);
    };
    window.addEventListener(POST_INTENT_EVENT, on);
    return () => window.removeEventListener(POST_INTENT_EVENT, on);
  }, []);

  // ───── แปลงเป็นรูปกลาง (CalEntry) ─────
  const entries = useMemo<CalEntry[]>(() => {
    if (mode === "content") {
      const today = todayBangkok();
      return [...items, ...proposals].filter((c) => !c.is_template).map((c): CalEntry => {
        const m = CONTENT_STATUS_META[c.status] ?? CONTENT_STATUS_META.draft;
        const planKind = planCardKind(c, today);
        return {
          id: c.id, kind: "content" as const, title: c.title ?? "",
          dateKey: c.scheduled_at ? c.scheduled_at.slice(0, 10) : null, time: c.scheduled_at ? c.scheduled_at.slice(11, 16) : null,
          brand_id: c.brand_id ?? null, brand_label: c.brand_label ?? null,
          status: c.status, statusLabel: contentStatusLabel(c.status), statusCls: m.cls, statusDot: m.dot,
          thumb: c.task_cover_url ?? null, sub: c.task_label ? c.task_label : null,
          meta: [c.parent_sku_code || c.sku_code || null, c.brand_label].filter(Boolean).join(" · ") || null,
          platforms: c.platforms ?? [], overdue: false, hideInBacklog: c.status === "cancelled",
          captionPlatforms: c.caption_platforms ?? [], platformImages: c.platform_images ?? {}, postedLinks: c.posted_links ?? {}, imageKeys: c.image_keys ?? [], imageCount: c.image_count ?? 0, postStatus: c.post_status ?? {},
          isStory: Object.values(c.platform_formats ?? {}).includes("story"),
          fileCount: c.file_count ?? c.image_count ?? 0, formats: c.platform_formats ?? {},
          albumId: c.album_id ?? null,
          planKind, planReason: c.plan_reason ?? null,
          brief: c.brief ? noteToText(c.brief).replace(/\s+/g, " ").trim().slice(0, 200) || null : null, refKeys: c.ref_image_keys ?? [], refUrl: c.ref_links?.[0]?.url ?? null, jobType: c.job_type ?? null,
          // แผน/ข้อเสนอ: ป้ายสถานะ = ชนิดการ์ด (ไม่ใช่ "ร่าง")
          ...(planKind !== "real" ? { statusLabel: tr(PLAN_CARD_LABEL[planKind].th, PLAN_CARD_LABEL[planKind].en), statusCls: PLAN_CARD_CLS[planKind] } : {}),
        };
      }).concat(occurrences.map((o): CalEntry => {
        const r = occRuleName(o);
        return {
          id: `occ:${o.key}`, kind: "content" as const, title: o.name, dateKey: o.campaign_date, time: null,
          brand_id: o.brand_id, brand_label: r?.brand_name ?? null,
          status: "draft", statusLabel: tr(PLAN_CARD_LABEL.recurring.th, PLAN_CARD_LABEL.recurring.en), statusCls: PLAN_CARD_CLS.recurring, statusDot: "bg-amber-400",
          thumb: null, sub: null, meta: [r?.brand_name, r?.assignee_name].filter(Boolean).join(" · ") || null,
          platforms: r?.platforms ?? [], overdue: false, hideInBacklog: false,
          captionPlatforms: [], platformImages: {}, imageKeys: [], imageCount: 0, postStatus: {}, isStory: false, fileCount: 0, formats: {},
          planKind: "recurring" as const, planReason: r ? tr(`เทมเพลตประจำ: ${ruleLabel(r, "th")}`, `Recurring: ${ruleLabel(r, "en")}`) : null,
        };
      }));
    }
    return tasks.filter((tk) => tk.is_active !== false).map((tk) => {
      const m = statusMeta(tk.status);
      const key = tk.cover_image_r2_key ?? tk.sku_image_key ?? tk.parent_sku_image_key ?? null;
      const who = (tk.assignees && tk.assignees.length ? tk.assignees.map((a) => a.label).join(", ") : tk.assignee_label) || null;
      return {
        id: tk.id, kind: "task" as const, title: tk.title,
        dateKey: tk.due_date ? String(tk.due_date).slice(0, 10) : null, time: null,
        brand_id: tk.brand_id, brand_label: tk.brand_label,
        status: tk.status, statusLabel: m.label, statusCls: m.cls, statusDot: m.dot,
        thumb: key ? r2ImageUrl(key, 96) : null, sub: tk.task_no ? `#${tk.task_no}${tk.sku_code ? ` · ${tk.parent_sku_code || tk.sku_code}` : ""}` : null,
        meta: [who ? who : null, tk.brand_label].filter(Boolean).join(" · ") || null,
        platforms: tk.platforms ?? [], overdue: isOverdue(tk), hideInBacklog: isTerminal(tk.status),
        captionPlatforms: [], platformImages: {}, imageKeys: [], imageCount: 0, postStatus: {}, isStory: false, fileCount: 0, formats: {},
      };
    });
  }, [mode, items, proposals, occurrences, occRuleName, tasks]);

  // สถานะย่อยของการ์ด (คอนเทนต์) — "ลงแล้ว" ดูจากติ๊กรายแพลตฟอร์ม · ลงบางแพลตฟอร์ม = กำลังทำ
  const subOf = useCallback((e: CalEntry): SubStatus => subStatusOf({ planKind: e.planKind ?? null, status: e.status, platforms: e.platforms, postStatus: e.postStatus,
    failed: e.kind === "content" && !isPlanish(e) && platReadiness(e, pset).some((p) => p.state === "failed") }), [pset]);
  const passStatus = useCallback((e: CalEntry) => mode === "content"
    ? passStatusGroup(subOf(e), statusGroup, statusSubs, withCancelled)
    : (statusFilter === "all" || e.status === statusFilter), [mode, subOf, statusGroup, statusSubs, withCancelled, statusFilter]);
  // กรองตามแบรนด์ + แพลตฟอร์ม + สถานะที่เลือก (+ ซ่อนแผนเมื่อปิด "แสดงแผน")
  const filtered = useMemo(
    () => entries.filter((e) =>
      (showPlans || !isPlanish(e))
      && (brandFilter === "all" || e.brand_id === brandFilter)
      && (platformFilter === "all" || e.platforms.includes(platformFilter))
      && passStatus(e)
      && (jobFilter === "all" || (jobFilter === "none" ? !e.jobType : e.jobType === jobFilter))
      && (!notReady || isNotReady(e)),
    ),
    [entries, brandFilter, platformFilter, passStatus, jobFilter, notReady, isNotReady, showPlans],
  );
  const statusOn = mode === "content" ? statusGroup !== "all" || statusSubs.length > 0 || withCancelled : statusFilter !== "all";
  const hasFilter = brandFilter !== "all" || platformFilter !== "all" || statusOn || jobFilter !== "all" || notReady;
  const clearFilters = () => { setBrandFilter("all"); setPlatformFilter("all"); setStatusFilter("all"); setStatusGroup("all"); setStatusSubs([]); setWithCancelled(false); setJobFilter("all"); setNotReady(false); };

  // เดือนที่กำลังดู
  const base = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + offset, 1); }, [offset]);
  const year = base.getFullYear(), month = base.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const ym = `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthName = base.toLocaleDateString(t("th-TH", "en-US"), { month: "long", year: "numeric" });
  const todayKey = todayBangkok();
  // ตัวเลขบนชิปตัวกรอง: นับเฉพาะรายการ "ของเดือนที่เปิดอยู่" — แบรนด์นับทั้งเดือน · แพลตฟอร์ม/สถานะนับในแบรนด์ที่เลือก
  const counts = useMemo(() => {
    const all = entries.filter((e) => e.dateKey && e.dateKey.slice(0, 7) === ym);
    const inBrand = all.filter((e) => brandFilter === "all" || e.brand_id === brandFilter);
    const brand: Record<string, number> = {}; const plat: Record<string, number> = {}; const stat: Record<string, number> = {}; const sub: Record<string, number> = {};
    let groupAll = 0, groupActive = 0;
    for (const e of all) { const k = e.brand_id ?? "_"; brand[k] = (brand[k] ?? 0) + 1; }
    for (const e of inBrand) { for (const p of e.platforms) plat[p] = (plat[p] ?? 0) + 1; stat[e.status] = (stat[e.status] ?? 0) + 1;
      if (mode === "content") { const k = subOf(e); sub[k] = (sub[k] ?? 0) + 1; if (k !== "cancelled" || withCancelled) groupAll++; if (ACTIVE_SUBS.has(k)) groupActive++; } }
    const notReadyN = inBrand.filter(isNotReady).length;   // ยังขาดแคปชั่น/รูป (เดือนนี้ ในแบรนด์ที่เลือก)
    return { total: all.length, inBrand: inBrand.length, brand, plat, stat, sub, groupAll, groupActive, notReady: notReadyN };
  }, [entries, brandFilter, ym, isNotReady, mode, subOf, withCancelled]);

  // Story ต่อวัน (ตามตัวกรองแบรนด์เท่านั้น — ไม่สนแพลตฟอร์ม/สถานะ/ยังไม่พร้อม เพื่อให้แถบ Story คงที่)
  const storyByDay = useMemo(() => {
    const map: Record<string, CalEntry[]> = {};
    for (const e of entries) { if (!e.isStory || !e.dateKey || e.status === "cancelled") continue; if (brandFilter !== "all" && e.brand_id !== brandFilter) continue; (map[e.dateKey] ??= []).push(e); }
    // 📖 ชิป "Story FB/IG" ในโพสต์ปกติ (story_settings · lib/content-post-slot) → ขึ้นแถบ Story ตามวันของเวลา Story · ✓ = ติ๊กลง Story แล้ว (post_status.<platform>_story)
    if (mode === "content") for (const c of items) {
      if (c.is_template || c.status === "cancelled" || Object.values(c.platform_formats ?? {}).includes("story")) continue;
      if (brandFilter !== "all" && c.brand_id !== brandFilter) continue;
      const chip = storyChipOf(c);
      const base = chip.at && chip.platforms.length ? entries.find((e) => e.id === c.id) : undefined;
      if (!base || !chip.at) continue;
      const ps = c.post_status ?? {};
      (map[chip.at.slice(0, 10)] ??= []).push({ ...base, isStory: true, dateKey: chip.at.slice(0, 10), time: chip.at.slice(11, 16), status: base.status === "published" ? "scheduled" : base.status,
        formats: Object.fromEntries(chip.platforms.map((p) => [p, "story"])), postStatus: Object.fromEntries(chip.platforms.map((p) => [p, ps[`${p}_story`] ?? ""])) });
    }
    return map;
  }, [entries, brandFilter, items, mode]);
  const storyDaysInMonth = useMemo(() => Object.keys(storyByDay).filter((k) => k.slice(0, 7) === ym).length, [storyByDay, ym]);

  // จัดเข้าแต่ละวัน + กล่องค้าง (ยังไม่ลงวันที่ / ยังไม่กำหนดส่ง)
  const byDay = useMemo(() => {
    const map: Record<string, CalEntry[]> = {};
    for (const e of filtered) { if (!e.dateKey) continue; (map[e.dateKey] ??= []).push(e); }
    for (const k of Object.keys(map)) map[k].sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title, "th", { numeric: true }));
    return map;
  }, [filtered]);
  const unscheduled = useMemo(
    () => filtered.filter((e) => !e.dateKey && !isPlanish(e) && (statusOn || !e.hideInBacklog)).sort((a, b) => {
      // เรียงตามบรรทัดรอง (ชื่องานที่ผูก/เลขงาน) — งานเดียวกันอยู่ติดกัน, ไม่มีไว้ท้ายสุด, เลขเรียงแบบธรรมชาติ
      const ta = (a.sub ?? "").trim(), tb = (b.sub ?? "").trim();
      if (!ta !== !tb) return ta ? -1 : 1;
      const bySub = ta.localeCompare(tb, "th", { numeric: true });
      return bySub !== 0 ? bySub : a.title.localeCompare(b.title, "th", { numeric: true });
    }),
    [filtered, statusOn],
  );
  // 🧭 แผนที่ยังไม่ลงวัน → แท็บ "แผน" ข้างปฏิทิน (ลากลงวัน) · ไม่ขึ้นในกล่อง "ยังไม่ลงวันที่" ของโพสต์จริง
  const undatedPlans = useMemo(() => filtered.filter((e) => !e.dateKey && isPlanish(e) && e.status !== "cancelled"), [filtered]);
  const scheduledThisMonth = useMemo(() => filtered.filter((e) => e.dateKey && e.dateKey.slice(0, 7) === ym && e.planKind !== "recurring" && e.planKind !== "proposal").length, [filtered, ym]);

  // รายการสถานะสำหรับตัวกรอง (ตามโหมด)
  const statusChips = useMemo<{ key: string; label: string; dot: string }[]>(() =>
    mode === "content"
      ? (Object.keys(CONTENT_STATUS_META) as ContentStatus[]).map((k) => ({ key: k, label: contentStatusLabel(k), dot: CONTENT_STATUS_META[k].dot }))
      : taskStatuses.map((s) => ({ key: s.key, label: statusLabel(s.key), dot: statusMeta(s.key).dot })),
  [mode, taskStatuses]);

  // ───── เปลี่ยนวัน (ลากวาง / หยิบจากค้าง) — optimistic แล้วบันทึกจริง · error = คืนค่าเดิม ─────
  // 📋 ข้อความแคปชั่นของการ์ดลอย — โหลดตอนเปิดการ์ด (ให้กดคัดลอกได้ทันที) · ประกอบด้วยของกลางตัวเดียวกับ drawer · แคชตามเวลาแก้ล่าสุดของโพสต์
  const [qvTexts, setQvTexts] = useState<Record<string, Record<string, string> | "error">>({});
  const qvLoading = useRef(new Set<string>());
  const textKeyOf = useCallback((id: string) => { const c = items.find((x) => x.id === id); return c ? `${c.id}|${c.updated_at}` : null; }, [items]);
  const qvKey = mode === "content" && quickView ? textKeyOf(quickView.id) : null;
  useEffect(() => {
    if (!qvKey || qvTexts[qvKey] || qvLoading.current.has(qvKey)) return;
    qvLoading.current.add(qvKey);
    loadCaptionTexts(qvKey.split("|")[0], pset)
      .then((tx) => setQvTexts((m) => ({ ...m, [qvKey]: tx })))
      .catch(() => setQvTexts((m) => ({ ...m, [qvKey]: "error" })))
      .finally(() => qvLoading.current.delete(qvKey));
  }, [qvKey, qvTexts, pset]);
  const qvCopy = useCallback(async (id: string, code: string) => {
    const k = textKeyOf(id); const tx = k ? qvTexts[k] : undefined;
    const text = tx && tx !== "error" ? tx[code] : "";
    if (!text) { pushToast("info", t(`ยังไม่มีแคปชั่นของ ${platformLabel(code)} — คลิกการ์ดเพื่อเขียน`, `No ${platformLabel(code)} caption yet`)); return; }
    const ok = await copyText(text);
    pushToast(ok ? "success" : "error", ok ? t(`คัดลอกแคปชั่น ${platformLabel(code)} แล้ว`, `Copied ${platformLabel(code)} caption`) : t("คัดลอกไม่สำเร็จ", "Copy failed"));
  }, [textKeyOf, qvTexts, pushToast, t]);
  // ↗ ไปหน้าโพสต์ของแอป (เจ้าของสั่ง 2026-11-29): โพสต์แล้ว = เปิดโพสต์จริง · ยังไม่โพสต์ = คัดลอกแคปชั่นก่อน แล้วเปิดหน้าโพสต์
  //   ลิงก์: รายแบรนด์ → กลาง → เพจ FB ที่แบรนด์เชื่อม → หน้ามาตรฐานของแอป (lib/platform-post-pages) · เปิดหลังคัดลอก (ถ้าเบราว์เซอร์กันป๊อปอัป = กดอีกครั้ง แคปชั่นโหลดไว้แล้ว)
  const fbPagesSWR = useSWRLite(FB_PAGES_SWR_KEY, () => getFbPageIds());
  const goPost = useCallback(async (id: string, code: string) => {
    const it = items.find((c) => c.id === id); if (!it) return;
    const posted = (it.post_status ?? {})[code] === "posted";
    const setting = pset?.[code];
    const base = { platform: code, posted, postedUrl: it.posted_links?.[code] ?? null, setting, brandId: it.brand_id ?? null, fbPageId: it.brand_id ? fbPagesSWR.data?.[it.brand_id] ?? null : null };
    const first = postPageTarget(base);
    if (!first) { pushToast("info", t(`ยังไม่ได้ตั้งลิงก์หน้าโพสต์ของ ${platformLabel(code)} (⚙️ ตั้งค่าแพลตฟอร์ม ในการ์ดโพสต์)`, `No post page set for ${platformLabel(code)} (⚙️ Platform settings)`)); return; }
    if (first.kind === "posted") { window.open(first.url, "_blank", "noopener,noreferrer"); return; }
    // แคปชั่น (ใช้ที่โหลดไว้ · ไม่มี = โหลดตอนนี้) — แพลตฟอร์มที่ไม่ใช้แคปชั่นข้าม
    const noCaption = setting?.use_caption === false;
    let text = "";
    if (!noCaption) {
      const k = textKeyOf(id);
      let tx = k ? qvTexts[k] : undefined;
      if (!tx && k) {
        try { tx = await loadCaptionTexts(id, pset); setQvTexts((m) => ({ ...m, [k]: tx as Record<string, string> })); } catch { tx = "error"; }
      }
      text = tx && tx !== "error" ? tx[code] ?? "" : "";
    }
    const target = postPageTarget({ ...base, captionText: text }) ?? first;
    const copied = text ? await copyText(text) : false;
    window.open(target.url, "_blank", "noopener,noreferrer");
    const label = platformLabel(code);
    pushToast(copied ? "success" : "info",
      copied ? t(`คัดลอกแคปชั่น ${label} แล้ว — วางในหน้าโพสต์ได้เลย`, `Copied the ${label} caption — paste it in the post page`)
        : noCaption ? t(`เปิดหน้าโพสต์ ${label} แล้ว (แพลตฟอร์มนี้ไม่ใช้แคปชั่น)`, `Opened ${label} (no caption for this platform)`)
        : t(`เปิดหน้าโพสต์ ${label} แล้ว · ยังไม่มีแคปชั่นให้คัดลอก`, `Opened ${label} · no caption to copy yet`));
  }, [items, pset, fbPagesSWR.data, textKeyOf, qvTexts, pushToast, t]);
  // ☐ โพสต์แล้ว จากการ์ดลอย — บันทึกทันที (เหมือนปุ่มใน drawer: เปลี่ยนเฉพาะ post_status) · โชว์ผลก่อนแล้วค่อยยิง (พลาด = ย้อนกลับ)
  const [qvBusy, setQvBusy] = useState<string | null>(null);   // "contentId|platform" ที่กำลังบันทึก
  const togglePosted = useCallback(async (id: string, code: string) => {
    const cur = items; const it = cur.find((c) => c.id === id); if (!it) return;
    const prev = (it.post_status ?? {}) as Record<string, string>;
    const willPost = prev[code] !== "posted";
    const next = { ...prev }; if (willPost) next[code] = "posted"; else delete next[code];
    setQvBusy(`${id}|${code}`);
    itemsSWR.mutate(cur.map((c) => c.id === id ? { ...c, post_status: next } : c));
    try {
      await updateContent(id, { post_status: next });
      pushToast("success", willPost ? t(`ติ๊ก ${platformLabel(code)} โพสต์แล้ว`, `${platformLabel(code)} marked posted`) : t(`ยกเลิก “โพสต์แล้ว” ของ ${platformLabel(code)}`, `${platformLabel(code)} unmarked`));
    } catch (e) { itemsSWR.mutate(cur); pushToast("error", (e as Error).message); }
    finally { setQvBusy(null); void itemsSWR.revalidate(true); }
  }, [items, itemsSWR, pushToast, t]);

  const reschedule = useCallback(async (entry: CalEntry, dayKey: string | null, time?: string | null) => {
    if (entry.kind === "content") {
      const newAt = dayKey ? `${dayKey}T${time || "10:00"}` : null;
      const cur = planSwr.data;
      const oldAt = cur.find((c) => c.id === entry.id)?.scheduled_at ?? null;
      planSwr.mutate(cur.map((c) => c.id === entry.id ? { ...c, scheduled_at: newAt } : c));
      try {
        await updateContent(entry.id, { scheduled_at: newAt });
        // ย้ายพลาดง่าย (ลากผิดวัน) → มีปุ่มย้อนกลับในแจ้งผล (เจ้าของเลือก 2026-12-14 ข้อ A)
        toast.undo(isPlanish(entry) ? (newAt ? t("ย้ายวันแผนแล้ว", "Plan moved") : t("เอาวันของแผนออกแล้ว", "Plan unscheduled")) : (newAt ? t("ย้ายวันโพสต์แล้ว", "Rescheduled") : t("ย้ายไปกล่องยังไม่ลงวันที่แล้ว", "Moved to backlog")),
          async () => { try { await updateContent(entry.id, { scheduled_at: oldAt }); } catch (e) { pushToast("error", (e as Error).message); } void planSwr.revalidate(); },
          { label: t("ย้อนกลับ", "Undo") });
      }
      catch (e) { planSwr.mutate(cur); pushToast("error", (e as Error).message); }
      finally { void planSwr.revalidate(); }
    } else {
      const cur = tasks;
      tasksSWR.mutate(cur.map((tk) => tk.id === entry.id ? { ...tk, due_date: dayKey } : tk));
      try { await updateTask(entry.id, { due_date: dayKey }); pushToast("success", dayKey ? t("เปลี่ยนกำหนดส่งแล้ว", "Due date changed") : t("เอากำหนดส่งออกแล้ว", "Due date cleared")); }
      catch (e) { tasksSWR.mutate(cur); pushToast("error", (e as Error).message); }
      finally { void tasksSWR.revalidate(true); }
    }
  }, [planSwr, tasks, tasksSWR, pushToast, toast, t]);

  // 🔁 สลับวันเวลาของ 2 โพสต์ (โหมด Instagram) — พลาดกลางทาง = คืนใบแรก · ย้อนกลับ = คืนทั้งคู่
  const swapping = useRef(false);
  const swapPosts = useCallback(async (a: CalEntry, b: CalEntry) => {
    const lock = swapLock(a) ?? swapLock(b);
    if (lock) { pushToast("error", lock === "posted" ? t("โพสต์ที่ลงแล้วสลับวันไม่ได้", "Posts that are already live can't be swapped") : t("โพสต์นี้ตั้งเวลาโพสต์อัตโนมัติไว้แล้ว ยกเลิกคิวก่อนถึงจะสลับวันได้", "This post is queued to auto-post — cancel the queue before swapping")); return; }
    const cur = planSwr.data;
    const moves = swapDates(cur, a.id, b.id);
    if (!moves || swapping.current) return;
    swapping.current = true;
    const write = async (key: "to" | "from") => {
      const back = key === "to" ? "from" : "to";
      await updateContent(moves[0].id, { scheduled_at: moves[0][key] });
      try { await updateContent(moves[1].id, { scheduled_at: moves[1][key] }); }
      catch (e) { await updateContent(moves[0].id, { scheduled_at: moves[0][back] }).catch(() => {}); throw e; }
    };
    planSwr.mutate(cur.map((c) => { const m = moves.find((x) => x.id === c.id); return m ? { ...c, scheduled_at: m.to } : c; }));
    try {
      await write("to");
      toast.undo(t("สลับวันของ 2 โพสต์แล้ว", "Swapped the two posts' dates"),
        async () => { try { await write("from"); } catch (e) { pushToast("error", (e as Error).message); } void planSwr.revalidate(); },
        { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { planSwr.mutate(cur); pushToast("error", (e as Error).message); }
    finally { swapping.current = false; void planSwr.revalidate(); }
  }, [planSwr, pushToast, toast, t]);

  // ปุ่ม ✕ บนการ์ดค้าง — เคลียร์งานเก่า: ยืนยันในการ์ดก่อน · คอนเทนต์ = สถานะ "ยกเลิก" · งาน = เดินสถานะไป "ยกเลิก" ผ่านของกลาง applyTaskTransition
  const [cancelAsk, setCancelAsk] = useState<string | null>(null);
  const cancelEntry = useCallback(async (entry: CalEntry) => {
    setCancelAsk(null);
    if (entry.kind === "content") {
      const cur = items;
      itemsSWR.mutate(cur.map((c) => c.id === entry.id ? { ...c, status: "cancelled" as ContentStatus } : c));
      try { await updateContent(entry.id, { status: "cancelled" }); pushToast("success", t("ยกเลิกแล้ว — ไม่โพสต์คอนเทนต์นี้ (ดูได้ที่ตัวกรองสถานะ “ยกเลิก”)", "Cancelled — won't be posted (see status filter “Cancelled”)")); }
      catch (e) { itemsSWR.mutate(cur); pushToast("error", (e as Error).message); }
      finally { void itemsSWR.revalidate(true); }
    } else {
      const task = tasks.find((x) => x.id === entry.id); if (!task) return;
      const ok = await applyTaskTransition(task, "cancelled", { pushToast });
      if (ok) { pushToast("success", t("ยกเลิกงานแล้ว", "Task cancelled")); void tasksSWR.revalidate(true); }
    }
  }, [items, itemsSWR, tasks, tasksSWR, pushToast, t]);

  const brandColor = (id: string | null | undefined) => brands.find((b) => b.id === id)?.color || "#cbd5e1";
  // แถวของสัปดาห์นี้ในตารางเดือน (−1 = เดือนที่ดูไม่มีวันนี้)
  const focusRow = todayBangkok().slice(0, 7) === ym ? Math.floor((first + Number(todayBangkok().slice(8, 10)) - 1) / 7) : -1;
  const brandOf = (id: string | null | undefined) => (id ? brands.find((b) => b.id === id) ?? null : null);
  const activeStyle = brandFilter !== "all" ? (styleMap[brandFilter] ?? null) : null;   // สไตล์ของแบรนด์ที่เลือก (แบนเนอร์)
  const weekdays = [t("อา", "Sun"), t("จ", "Mon"), t("อ", "Tue"), t("พ", "Wed"), t("พฤ", "Thu"), t("ศ", "Fri"), t("ส", "Sat")];
  const entryById = (id: string) => filtered.find((e) => e.id === id) ?? entries.find((e) => e.id === id) ?? null;

  const onDropDay = (dayKey: string, ev?: { dataTransfer?: DataTransfer | null; preventDefault: () => void }) => {
    setOverKey(null);
    // รูปจากเครื่อง → ป๊อปวางแผนแบบ Mass ขั้น "เริ่มจากรูป" (วันเริ่ม = ช่องที่วาง)
    const files = Array.from(ev?.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length && !dragRef.current && !albumDragRef.current) {
      ev?.preventDefault();
      if (mode === "content" && can("tasks.create" as never)) setMassPhotos({ files, date: dayKey });
      return;
    }
    const album = albumDragRef.current; albumDragRef.current = null;
    if (album) { void openAlbumPost(album, dayKey); return; }
    const d = dragRef.current; dragRef.current = null;
    if (!d) return;
    const e = entryById(d.id); if (!e) return;
    if (e.kind !== "content") { void reschedule(e, dayKey, d.time || defaultTimeFor(dayKey)); return; }
    void slotFor(dayKey, e, d.time).then((tm) => reschedule(e, dayKey, tm));
  };
  const onDropBacklog = () => {
    setOverKey(null);
    albumDragRef.current = null;
    const d = dragRef.current; dragRef.current = null;
    if (!d) return;
    const e = entryById(d.id); if (e) void reschedule(e, null);
  };
  const startDrag = (e: CalEntry) => { dragRef.current = { id: e.id, time: e.time }; };

  // สร้างใหม่ (ตามโหมด) — คอนเทนต์เติมวันให้ · งานเปิดฟอร์มงาน (ใส่กำหนดส่งในฟอร์ม)
  const openCreate = (date: string | null) => {
    if (mode === "content") { setCreateDate(date); setCreateOpen(true); return; }
    setTaskCreateOpen(true);
    if (date) pushToast("info", t(`ตั้งกำหนดส่งในฟอร์มเป็น ${new Date(`${date}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`, `Set due date to ${date} in the form`));
  };
  // กดช่องวัน → ป๊อปให้เลือก: สร้างใหม่วันนี้ หรือ หยิบจากกล่องค้างมาลงวันนี้ (คอนเทนต์: เวลา = เวลาแนะนำของวันนั้น ไม่มีก็ 10:00)
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [recTimes, setRecTimes] = useState<RecommendedTimes>({});
  useEffect(() => { getRecommendedTimes().then(setRecTimes).catch(() => {}); }, []);
  const defaultTimeFor = (dayKey: string) => { const day = new Date(`${dayKey}T00:00:00`).getDay(); return (recTimes[String(day)] ?? [])[0]?.time || "10:00"; };
  // ⏰ เวลาลงวันใหม่ (ของกลาง lib/content-post-slot · นับทุกแบรนด์): เวลาเดิมยังว่าง = คงไว้ · ชน/ไม่มีเวลา = เวลาแนะนำแรกที่ยังว่าง
  const slotFor = async (dayKey: string, e: CalEntry, keep?: string | null): Promise<string> => {
    const kind = e.isStory ? "story" : "post";
    if (keep) { const taken = await getDaySlots(dayKey, { excludeId: e.id, kind }).catch(() => []); if (!clashesAt(taken, keep).length) return keep; }
    return (await suggestPostSlot(dayKey, recTimes, { excludeId: e.id, kind, fallback: keep || "10:00" })).time || "10:00";
  };
  const pickIntoDay = (e: CalEntry, dayKey: string) => { setDayPick(null); if (e.kind !== "content") { void reschedule(e, dayKey, defaultTimeFor(dayKey)); return; } void slotFor(dayKey, e).then((tm) => reschedule(e, dayKey, tm)); };
  const dayPickLabel = dayPick ? new Date(`${dayPick}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "long", year: "numeric" }) : "";

  // ───── 🧭 แผน: เพิ่ม/แก้ · เมนูคลิกขวา (มือถือกดค้าง) · เลือกหลายใบ ─────
  const canPlan = can("tasks.create" as never);
  const canEditPlan = can("tasks.edit" as never);
  const canDelPlan = can("tasks.delete" as never);
  const itemById = (id: string) => planSwr.data.find((c) => c.id === id) ?? null;
  const openPlan = (date: string | null) => setPlanModal({ item: null, date });
  const editPlan = (id: string) => { const it = itemById(id); if (it) setPlanModal({ item: it, date: null }); };
  // กดการ์ดแผน = เปิด "ข้อมูลแผน" (อ่านอย่างเดียว) ก่อน · การ์ด AI (proposal) เปิดฟอร์มเหมือนเดิม
  const viewPlan = (id: string) => { const it = itemById(id); if (it) setPlanModal({ item: it, date: null, view: it.plan_state === "plan" }); };
  const planIdsOnScreen = useMemo(() => filtered.filter((e) => e.planKind === "plan" || e.planKind === "overdue" || e.planKind === "proposal").map((e) => e.id), [filtered]);
  const planSm = useSelectMode({ order: planIdsOnScreen, selected: planSel, onChange: setPlanSel, enabled: mode === "content" });
  const selKinds = useMemo(() => { const k = { plan: [] as string[], proposal: [] as string[] }; for (const id of planSel) { const e = entries.find((x) => x.id === id); if (e?.planKind === "proposal") k.proposal.push(id); else if (e && isPlanish(e)) k.plan.push(id); } return k; }, [planSel, entries]);
  const dayMenu = (key: string): ContextMenuItem[] => {
    if (mode !== "content") return [{ key: "add", label: L.createDay, icon: "i:plus", onSelect: () => openCreate(key) }];
    const albums = waitingAlbums.albums.slice(0, 12);
    return [
      ...(canPlan ? [{ key: "plan", label: t("เพิ่มแผน", "Add plan"), icon: "i:compass", shortcut: "P", onSelect: () => openPlan(key) } as ContextMenuItem] : []),
      ...(canPlan ? [{ key: "real", label: t("เพิ่มคอนเทนต์จริง", "Add real content"), icon: "i:plus", shortcut: "N", onSelect: () => openCreate(key) } as ContextMenuItem] : []),
      { type: "submenu", key: "album", label: t("สร้างจากอัลบั้ม", "Create from album"), icon: "i:library", disabled: !albums.length,
        items: albums.map((a) => ({ key: a.id, label: a.name, hint: `${a.file_count} ${t("ไฟล์", "files")}`, onSelect: () => void openAlbumPost(a, key) })) },
      { type: "divider", key: "d1" },
      { key: "open", label: t("ดูทั้งวัน", "Open day"), icon: "i:calendar", onSelect: () => setDayPick(key) },
    ];
  };
  // 🔁 รอบเทมเพลตประจำ: เปลี่ยนเป็นโพสต์จริง / สร้างงาน / ข้าม — ย้อนกลับได้จากแจ้งผล
  const occAct = async (o: PlanOccurrence, action: "make_real" | "create_task" | "skip") => {
    try {
      const res = await planOccurrenceAction(o.recurring_id, o.campaign_date, action);
      void occSWR.revalidate(true); if (action === "make_real") void itemsSWR.revalidate(true);
      const msg = action === "make_real" ? t("เปลี่ยนเป็นโพสต์จริงแล้ว", "Made into a real post") : action === "create_task" ? t(`สร้างงาน ${res.task_no ?? ""} แล้ว`, `Task ${res.task_no ?? ""} created`) : t("ข้ามรอบนี้แล้ว", "Skipped this round");
      toast.undo(msg, async () => {
        try { await planOccurrenceAction(o.recurring_id, o.campaign_date, "reset"); } catch (er) { pushToast("error", (er as Error).message); }
        void occSWR.revalidate(true); void itemsSWR.revalidate(true);
      }, { label: t("ย้อนกลับ", "Undo") });
    } catch (er) { pushToast("error", (er as Error).message); }
  };
  const occMenu = (o: PlanOccurrence): ContextMenuItem[] => [
    { key: "real", label: t("เปลี่ยนเป็นของจริง", "Make real"), icon: "i:circle-check", shortcut: "R", disabled: !canPlan, onSelect: () => void occAct(o, "make_real") },
    { key: "task", label: t("สร้างงาน (กระดาน WIP)", "Create task (WIP board)"), icon: "i:clipboard-list", disabled: !canPlan, onSelect: () => void occAct(o, "create_task") },
    { key: "skip", label: t("ข้ามรอบนี้", "Skip this round"), icon: "i:arrow-forward-up", disabled: !canEditPlan, onSelect: () => void occAct(o, "skip") },
    { type: "divider", key: "d" },
    { key: "tpl", label: t("แก้เทมเพลตประจำ", "Edit recurring templates"), icon: "i:repeat", onSelect: () => setRecurOpen(true) },
  ];
  const cardMenu = (e: CalEntry): ContextMenuItem[] | null => {
    if (e.kind !== "content") return null;
    const occ = occByEntryId.get(e.id);
    if (occ) return occMenu(occ);
    const pick: ContextMenuItem = { key: "sel", label: planSel.has(e.id) ? t("เอาออกจากที่เลือก", "Unselect") : t("เลือกหลายรายการ", "Select multiple"), icon: "i:list-check", shortcut: "S", onSelect: () => planSm.pick(e.id) };
    if (e.planKind === "proposal") return [
      { key: "acc", label: t("รับเป็นแผน", "Accept as plan"), icon: "i:check", shortcut: "A", disabled: !canEditPlan, onSelect: () => void planActions.acceptProposals([e.id]) },
      { key: "accr", label: t("รับแล้วเปลี่ยนเป็นของจริง", "Accept as real post"), icon: "i:circle-check", disabled: !canEditPlan, onSelect: () => void planActions.acceptProposals([e.id], true) },
      { key: "edit", label: t("แก้ก่อนรับ", "Edit then accept"), icon: "i:edit", disabled: !canEditPlan, onSelect: () => editPlan(e.id) },
      pick,
      { key: "rej", label: t("ไม่รับ", "Dismiss"), icon: "i:x", danger: true, disabled: !canDelPlan, onSelect: () => void planActions.remove([e.id], "proposal") },
    ];
    if (e.planKind === "plan" || e.planKind === "overdue") return [
      { key: "real", label: t("เปลี่ยนเป็นของจริง", "Make real"), icon: "i:circle-check", shortcut: "R", disabled: !canEditPlan, onSelect: () => void planActions.makeReal([e.id]) },
      { key: "edit", label: t("แก้แผน", "Edit plan"), icon: "i:edit", shortcut: "E", disabled: !canEditPlan, onSelect: () => editPlan(e.id) },
      { key: "unsched", label: t("เอาวันออก (ไปกล่องแผน)", "Unschedule"), icon: "i:calendar-off", disabled: !canEditPlan || !e.dateKey, onSelect: () => void reschedule(e, null) },
      pick,
      { key: "del", label: t("ลบแผน", "Delete plan"), icon: "i:trash", danger: true, disabled: !canDelPlan, onSelect: () => void planActions.remove([e.id]) },
    ];
    return [
      { key: "open", label: t("เปิดโพสต์", "Open post"), icon: "i:external-link", onSelect: () => setDetail({ kind: "content", id: e.id }) },
      ...(e.status === "draft" && canEditPlan ? [{ key: "toplan", label: t("เปลี่ยนกลับเป็นแผน", "Turn back into a plan"), icon: "i:compass", onSelect: () => void updateContent(e.id, { plan_state: "plan" }).then(() => { toast.undo(t("เปลี่ยนเป็นแผนแล้ว", "Turned into a plan"), async () => { await updateContent(e.id, { plan_state: null }); void planSwr.revalidate(); }, { label: t("ย้อนกลับ", "Undo") }); void planSwr.revalidate(); }).catch((er: Error) => pushToast("error", er.message)) } as ContextMenuItem] : []),
    ];
  };
  // คลิกการ์ด: โหมดเลือก = ติ๊ก · Ctrl/Shift+คลิกการ์ดแผน = เลือก · แผน/ข้อเสนอ = เปิดป๊อปแผน · ของจริง = ลิ้นชักโพสต์
  const clickEntry = (e: CalEntry, ev: React.MouseEvent) => {
    const occ = occByEntryId.get(e.id);
    if (occ) { ctx.open({ clientX: ev.clientX, clientY: ev.clientY }, occMenu(occ)); return; }
    if (isPlanish(e) && (planSm.mode || ev.ctrlKey || ev.metaKey || ev.shiftKey)) { planSm.pick(e.id, ev); return; }
    if (isPlanish(e)) { viewPlan(e.id); return; }
    setDetail({ kind: e.kind, id: e.id });
  };
  const onPlanSaved = (r: { id: string; real: boolean; created: boolean }) => {
    setPlanModal(null);
    if (r.created) toast.undo(r.real ? t("บันทึกเป็นของจริงแล้ว", "Saved as a real post") : t("เพิ่มแผนแล้ว", "Plan added"),
      async () => { try { if (r.real) await updateContent(r.id, { plan_state: "plan" }); else await planActions.remove([r.id]); } catch (e) { pushToast("error", (e as Error).message); } void planSwr.revalidate(); },
      { label: t("ย้อนกลับ", "Undo") });
    else if (r.real) toast.undo(t("บันทึกแล้วเปลี่ยนเป็นของจริงแล้ว", "Saved and made real"), async () => { await updateContent(r.id, { plan_state: "plan" }).catch(() => {}); void planSwr.revalidate(); }, { label: t("ย้อนกลับ", "Undo") });
    else toast.success(t("บันทึกแผนแล้ว", "Plan saved"));
    void planSwr.revalidate();
  };

  // ป้ายคำตามโหมด
  const L = mode === "content" ? {
    title: t("ปฏิทินคอนเทนต์", "Content Calendar"), icon: "i:calendar",
    desc: t("คอนเทนต์ทุกแบรนด์รวมที่เดียว · เรียงตามวันตั้งโพสต์ · ลากวางเปลี่ยนวันได้", "All content in one place · by scheduled date · drag to reschedule"),
    backlog: t("ยังไม่ลงวันที่", "Unscheduled"), backlogHint: t("ลากการ์ดไปวางในวันที่ต้องการโพสต์ · ลากจากปฏิทินมาที่นี่เพื่อเอาวันออก · กด ✕ = ไม่โพสต์แล้ว (เคลียร์งานเก่า)", "Drag a card onto a day · drop here to clear its date · ✕ = cancel"),
    create: t("สร้างคอนเทนต์", "Create content"), createDay: t("สร้างคอนเทนต์ใหม่ลงวันนี้", "Create new content on this day"),
    cancelQ: t("ไม่โพสต์คอนเทนต์นี้แล้ว?", "Cancel this content?"), cancelTip: t("ไม่โพสต์แล้ว (ยกเลิก) — เคลียร์งานเก่า", "Won't post (cancel)"),
    pick: t("หรือหยิบจาก “ยังไม่ลงวันที่”", "Or pick from “Unscheduled”"), addTip: t("เพิ่มคอนเทนต์วันนี้", "Add content"),
    legend: t("คลิกช่องวัน = เพิ่ม/หยิบจากค้าง · ลากการ์ดข้ามวัน = เปลี่ยนวัน · จุดสี = แบรนด์", "Click a day = add/pick · drag a card = reschedule · color dot = brand"),
    countTip: t("นับเฉพาะคอนเทนต์ที่ตั้งวันโพสต์ในเดือนนี้ (ไม่รวมกล่องยังไม่ลงวันที่)", "Only content scheduled in this month"),
  } : {
    title: t("ปฏิทินงาน", "Task Calendar"), icon: "i:clipboard-list",
    desc: t("งาน Creative ทุกแบรนด์ · เรียงตามกำหนดส่ง · ลากวางเปลี่ยนกำหนดส่งได้ · สีแดง = เลยกำหนด", "All creative tasks · by due date · drag to change due date · red = overdue"),
    backlog: t("ยังไม่กำหนดส่ง", "No due date"), backlogHint: t("ลากการ์ดไปวางในวันกำหนดส่ง · ลากจากปฏิทินมาที่นี่เพื่อเอากำหนดส่งออก · กด ✕ = ยกเลิกงาน", "Drag a card onto a due day · drop here to clear · ✕ = cancel task"),
    create: t("สร้างงาน", "Create task"), createDay: t("สร้างงานใหม่ (กำหนดส่งวันนี้)", "Create new task due this day"),
    cancelQ: t("ยกเลิกงานนี้?", "Cancel this task?"), cancelTip: t("ยกเลิกงาน — เคลียร์งานเก่า", "Cancel task"),
    pick: t("หรือหยิบจาก “ยังไม่กำหนดส่ง”", "Or pick from “No due date”"), addTip: t("เพิ่มงานกำหนดส่งวันนี้", "Add task"),
    legend: t("คลิกช่องวัน = เพิ่ม/หยิบจากค้าง · ลากการ์ดข้ามวัน = เปลี่ยนกำหนดส่ง · ขอบแดง = เลยกำหนด · รูป = ปกงาน", "Click a day = add/pick · drag = change due · red = overdue"),
    countTip: t("นับเฉพาะงานที่กำหนดส่งในเดือนนี้ (ไม่รวมงานที่ยังไม่กำหนดส่ง)", "Only tasks due in this month"),
  };

  const tabCls = (active: boolean) =>
    `inline-flex items-center gap-2 h-9 pl-3 pr-2 rounded-full text-sm font-medium border transition-colors ${
      active ? "bg-violet-600 text-white border-violet-600 shadow-sm" : "bg-white text-slate-700 border-slate-200 hover:border-violet-300 hover:bg-violet-50"
    }`;
  const segCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
      active ? "bg-slate-800 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
    }`;
  const countBadge = (n: number | undefined, active: boolean) => (
    <span className={`min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full text-[10px] tabular-nums ${active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-500"}`}>{n ?? 0}</span>
  );

  // รูปเล็กของรายการ (ปกงาน/รูปสินค้า) · ไม่มี = จุดสีแบรนด์
  const Thumb = ({ e, size }: { e: CalEntry; size: "xs" | "sm" }) => {
    const cls = size === "xs" ? "h-5 w-5 rounded" : "h-9 w-9 rounded";
    return e.thumb
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={e.thumb} alt="" className={`${cls} object-cover border border-slate-200 shrink-0`} />
      : size === "xs"
        ? <span className="h-2 w-2 rounded-full shrink-0" style={{ background: brandColor(e.brand_id) }} />
        : <span className={`${cls} bg-slate-100 flex items-center justify-center shrink-0`}><span className="h-2.5 w-2.5 rounded-full" style={{ background: brandColor(e.brand_id) }} /></span>;
  };

  // การ์ดในช่องวัน (ใช้ร่วม 2 โหมด) — งาน: มีรูปปก + ขอบแดงถ้าเลยกำหนด
  // big = การ์ดใหญ่ในแถว "สัปดาห์นี้" (รูปปกใหญ่ขึ้น · ชื่อ 2 บรรทัด) — เจ้าของเลือก 2026-12-15 (แบบ D + สัปดาห์ขยายของแบบ B)
  const Chip = ({ e, big = false }: { e: CalEntry; big?: boolean }) => {
    const tip = [e.title, e.sub, e.meta, e.platforms.slice(0, 3).map((p) => platformLabel(p)).join(" · "), e.statusLabel].filter(Boolean).join(" · ");
    const plats = e.kind === "content" ? platReadiness(e, pset) : [];
    const story = e.kind === "content" && e.isStory;   // Story = การ์ดเล็กจาง ๆ ไม่ให้เด่นกว่าโพสต์ปกติ
    const isQv = quickView?.id === e.id;
    const openQv = (el: HTMLElement) => { if (qvTimer.current) clearTimeout(qvTimer.current); qvTimer.current = setTimeout(() => setQuickView({ id: e.id, anchor: el, rect: el.getBoundingClientRect() }), 350); };
    const closeQv = () => { if (qvTimer.current) clearTimeout(qvTimer.current); qvTimer.current = setTimeout(() => setQuickView((q) => (q?.id === e.id ? null : q)), 200); };
    // 🧭 แผน / ข้อเสนอ AI / แผนเลยกำหนด — การ์ดเส้นประ ไม่มีไอคอนความพร้อม (ยังไม่ใช่โพสต์จริง)
    if (isPlanish(e)) {
      const sel = planSel.has(e.id);
      const jt = findJobType(jobTypesAll, e.jobType);
      const planTip = [PLAN_CARD_LABEL[e.planKind!] ? t(PLAN_CARD_LABEL[e.planKind!].th, PLAN_CARD_LABEL[e.planKind!].en) : "", jt ? `${t("ประเภทงาน", "Job type")}: ${jobTypeName(jt)}` : "", e.title, e.meta, e.planReason ? `${t("เหตุผล", "Why")}: ${e.planReason}` : "", e.brief ? `${t("บรีฟ", "Brief")}: ${e.brief}` : "", e.refKeys?.length ? t(`รูปอ้างอิง ${e.refKeys.length} รูป`, `${e.refKeys.length} reference image(s)`) : "", t("คลิกขวา/กดค้าง = เมนู", "Right-click / long-press = menu")].filter(Boolean).join(" · ");
      return (
        <div className={`relative ${trialCls(e)}`} {...ctx.bind(() => cardMenu(e), { title: e.title })}>
          <TrialBadge id={e.id} posted={false} />
          <button draggable={canEditPlan && e.planKind !== "recurring" && !readOnly(e)} onDragStart={() => { setQuickView(null); startDrag(e); }} onDragEnd={() => { dragRef.current = null; setOverKey(null); }}
            onClick={(ev) => { ev.stopPropagation(); setQuickView(null); clickEntry(e, ev); }} title={planTip}
            className={`w-full text-left text-[10px] leading-tight px-1.5 py-1 rounded border flex items-center gap-1.5 cursor-pointer ${PLAN_CARD_CLS[e.planKind!]} ${sel ? "ring-2 ring-blue-500" : ""}`}>
            {planSm.mode && <span className={`h-3 w-3 shrink-0 rounded-sm border text-[8px] leading-none flex items-center justify-center ${sel ? "bg-blue-600 border-blue-600 text-white" : "bg-white border-slate-400"}`}>{sel ? "✓" : ""}</span>}
            <Icon value={e.planKind === "proposal" ? "i:sparkles" : e.planKind === "overdue" ? "i:alert-triangle" : e.planKind === "recurring" ? "i:repeat" : "i:compass"} size={10} className="shrink-0 opacity-70" />
            <span className="flex-1 min-w-0">
              <span className="block truncate">{jt && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: jt.color }} />}{e.time && e.planKind !== "proposal" ? `${e.time} ` : ""}{e.title}</span>
              {/* บรีฟตามไปโชว์ (ข้อความย่อ + รูปเล็ก) — เจ้าของเลือก 2026-12-15 ข้อ 7 */}
              {(e.brief || !!e.refKeys?.length) && <span className="mt-0.5 flex items-center gap-1 opacity-75">
                {e.refKeys?.slice(0, 2).map((k) => <img key={k} src={r2ImageUrl(k, 60) ?? ""} alt="" className="h-3.5 w-3.5 shrink-0 rounded-sm object-cover" />)}
                {e.brief && <span className="truncate text-[9px]">{e.brief}</span>}
              </span>}
            </span>
            <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: brandColor(e.brand_id) }} />
          </button>
        </div>
      );
    }
    return (
      <div className={`relative group ${trialCls(e)}`} {...(e.kind === "content" ? ctx.bind(() => cardMenu(e), { title: e.title }) : {})}
        onMouseEnter={(ev) => { if (canHover && e.kind === "content") openQv(ev.currentTarget); }}
        onMouseLeave={() => { if (canHover) closeQv(); }}>
        <TrialBadge id={e.id} posted={Object.values(e.postStatus ?? {}).includes("posted")} />
        <button draggable={!readOnly(e)} onDragStart={() => { setQuickView(null); startDrag(e); }} onDragEnd={() => { dragRef.current = null; setOverKey(null); }}
          onClick={(ev) => { ev.stopPropagation(); setQuickView(null); setDetail({ kind: e.kind, id: e.id }); }} title={canHover ? undefined : tip}
          className={story
            ? "w-full text-left text-[9px] leading-tight px-1 py-px rounded border border-pink-100 bg-pink-50/50 text-pink-700/80 flex items-center gap-1 cursor-pointer hover:border-pink-300"
            : `w-full text-left text-[10px] leading-tight px-1.5 py-1 rounded border flex items-center gap-1.5 cursor-pointer ${big ? "flex-wrap gap-y-1" : ""} ${e.overdue ? "bg-red-50 border-red-300 text-red-700" : e.planKind === "real" && showPlans ? PLAN_CARD_CLS.real : e.statusCls}`}>
          {story ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: brandColor(e.brand_id) }} />
              <span className="truncate flex-1 min-w-0"><Icon value="i:book-2" className="mr-1" />{e.title}</span>
              {storyNoFile(e) && <NoFileBadge />}
              {storyPosted(e) && <span className="shrink-0 text-emerald-600">✓</span>}
            </>
          ) : (
            <>
              <Thumb e={e} size={big ? "sm" : "xs"} />
              {e.planKind === "real" && showPlans && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${e.statusDot}`} title={e.statusLabel} />}
              <span className={big ? "order-last basis-full line-clamp-2 whitespace-normal text-[11px] font-medium" : "truncate flex-1 min-w-0"}>{e.time ? `${e.time} ` : ""}{e.title}</span>
              {big && <span className="flex-1" />}
              {e.albumId && <span className="shrink-0 opacity-60" title={t("สร้างจากอัลบั้ม Contents", "Made from a Contents album")}><Icon name="library" size={10} /></span>}
              {/* โลโก้แบรนด์ หน้าโลโก้แพลตฟอร์ม (เจ้าของเลือก 2026-12-15) · ชี้ = ชื่อแบรนด์ */}
              <BrandMark brand={brandOf(e.brand_id)} size={14} className="!rounded" />
              {/* ไอคอนแพลตฟอร์ม วงสี = พร้อม/ขาด/โพสต์แล้ว */}
              <PlatIcons list={plats} onGo={(code) => void goPost(e.id, code)} postedLinks={e.postedLinks} />
              {/* สรุปผลลง: ✓ลงแล้ว/ทั้งหมด · ! = โพสต์อัตโนมัติล้ม */}
              {(() => { const live = plats.filter((p) => p.state !== "skip"); const done = live.filter((p) => p.state === "posted").length; const fail = live.some((p) => p.state === "failed");
                return live.length > 0 ? <span title={t(`ลงแล้ว ${done} จาก ${live.length} แพลตฟอร์ม`, `Posted ${done} of ${live.length} platforms`) + (fail ? t(" · มีที่โพสต์อัตโนมัติไม่สำเร็จ", " · some auto-posts failed") : "")} className={`shrink-0 rounded px-1 text-[9px] font-semibold tabular-nums ${fail ? "bg-rose-100 text-rose-700" : done === live.length ? "bg-emerald-100 text-emerald-700" : done ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{fail ? "!" : "✓"}{done}/{live.length}</span> : null; })()}
            </>
          )}
        </button>
        {/* จอสัมผัส: ปุ่ม ⓘ เปิด quick view (จอเมาส์ใช้ชี้ค้างแทน) · Story ไม่ต้องมี (การ์ดเล็ก แตะ = เปิดเลย) */}
        {!canHover && e.kind === "content" && !story && (
          <button type="button" onClick={(ev) => { ev.stopPropagation(); setQuickView(isQv ? null : { id: e.id, anchor: ev.currentTarget, rect: ev.currentTarget.getBoundingClientRect() }); }}
            className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-white border border-slate-300 text-[9px] text-slate-500 shadow-sm">ⓘ</button>
        )}
        <QuickView e={e} plats={plats} open={isQv} anchor={quickView?.anchor ?? null} rect={isQv ? quickView?.rect : null} onClose={closeQv} imagesOnly={canHover && !quickView?.sticky}
          actions={e.kind === "content" && !story ? {
            texts: (() => { const k = textKeyOf(e.id); return k ? qvTexts[k] : undefined; })(),
            busy: qvBusy?.startsWith(`${e.id}|`) ? qvBusy.slice(e.id.length + 1) : null,
            onCopy: (code) => void qvCopy(e.id, code), onTogglePosted: (code) => void togglePosted(e.id, code), onGo: (code) => void goPost(e.id, code),
          } : undefined} onOpen={() => { if (qvTimer.current) clearTimeout(qvTimer.current); }} />
      </div>
    );
  };

  const trialBrand = brandOf(brandFilter !== "all" ? brandFilter : null) ?? brands[0] ?? null;
  // 🖼 โหมดรูป: ช่องวันเป็นรูป (คลิก/ลาก/คลิกขวา ชุดเดียวกับการ์ดข้อความ)
  const pictureDay = (key: string, list: CalEntry[], o: { cap?: number; phone?: boolean }) => (
    <PictureDay list={list} {...o} brandColor={brandColor} bind={(e) => ctx.bind(() => cardMenu(e), { title: e.title }) as Record<string, unknown>}
      canDrag={(e) => !readOnly(e) && e.planKind !== "recurring" && (canEditPlan || !isPlanish(e))} onDragStart={(e) => { setQuickView(null); startDrag(e); }} onDragEnd={() => { dragRef.current = null; setOverKey(null); }}
      onOpen={clickEntry} onMore={() => setDayPick(key)} isSelected={(e) => planSel.has(e.id)} cls={trialCls} />
  );
  const trialBar = trial.on ? <TrialBar work={trial.work} storageFull={trial.storageFull} brand={trialBrand ? { id: trialBrand.id, name: trialBrand.name, color: trialBrand.color } : null} /> : null;
  const modeBtn = (m: CalMode) => `h-8 px-3 rounded-md text-sm font-medium transition inline-flex items-center gap-1.5 ${mode === m ? "bg-white text-violet-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`;
  const modeSwitch = (
    <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="group" aria-label={t("เลือกปฏิทิน", "Choose calendar")}>
      <button onClick={() => setMode("content")} className={modeBtn("content")}><Icon value="i:calendar" className="mr-1" />{t("คอนเทนต์", "Content")}</button>
      <button onClick={() => setMode("task")} className={modeBtn("task")}><Icon value="i:clipboard-list" className="mr-1" />{t("งาน", "Tasks")}</button>
      <button onClick={() => setMode("promote")} className={modeBtn("promote")}><Icon value="i:trending-up" className="mr-1" />{t("สินค้าน่าโปรโมท", "What to promote")}</button>
      <button onClick={() => setMode("storefront")} className={modeBtn("storefront")}><Icon value="i:building-store" className="mr-1" />{t("หน้าร้าน", "Storefront")}</button>
      {/* แท็บ "วางแผน" เดิมซ่อนแล้ว (2026-12-14 แผนรวมในปฏิทิน) — อยู่ในหน้าเดิมแล้ว ให้ปุ่มกลับ */}
      {mode === "plan" && <button onClick={() => setMode("plan")} className={modeBtn("plan")}><Icon value="i:compass" className="mr-1" />{t("วางแผน (เดิม)", "Plan (old)")}</button>}
    </div>
  );
  // แถบปุ่มบน (เจ้าของเลือกแบบ A 2027-01-03): เหลือ วางแผน ▾ · สร้าง · ⋯ — ปุ่มใหม่ให้เพิ่มเป็นรายการในเมนู ไม่เพิ่มปุ่มบนแถบ
  const openMenu = (el: HTMLElement, items: ContextMenuItem[], title: string) => { const r = el.getBoundingClientRect(); ctx.open({ clientX: r.left, clientY: r.bottom + 4 }, afterMenu(items), { title, width: 260 }); };
  // แผ่นเมนูมือถือเพิ่มก้าวในประวัติไว้ (useBackClose) ปิดแล้วถอยคืน — คำสั่งต้องรอถอยเสร็จก่อน ไม่งั้นหน้า/ป๊อปที่เพิ่งเปิดโดนถอยกลับ
  const afterMenu = (items: ContextMenuItem[]): ContextMenuItem[] => items.map((it) => {
    if ((it.type !== undefined && it.type !== "item") || !it.onSelect) return it;
    const run = it.onSelect;
    return { ...it, onSelect: () => {
      if ((window.history.state as { __backClose?: string } | null)?.__backClose !== "context-menu") { run(); return; }
      let done = false;
      const go = () => { if (done) return; done = true; window.removeEventListener("popstate", go); run(); };
      window.addEventListener("popstate", go);
      setTimeout(go, 400);   // กันก้าวเก่าค้าง (ไม่มีการถอยเกิดขึ้น) = ยังทำคำสั่งให้เสมอ
    } };
  });
  const planMenu = (): ContextMenuItem[] => [
    ...(can("tasks.create" as never) ? [
      { key: "mass", label: t("วางแผนแบบ Mass", "Mass plan"), icon: "i:robot", hint: t("หลายวันทีเดียว", "Many days at once"), onSelect: () => setMassOpen(true) },
      { key: "photos", label: t("รูป → แผน", "Photos → plans"), icon: "i:photo", onSelect: () => setMassPhotos({ files: [], date: null }) },
    ] : []),
    ...(canPlan ? [
      { key: "add", label: t("เพิ่มแผน", "Add plan"), icon: "i:compass", onSelect: () => openPlan(null) },
      { key: "ai", label: t("ให้ AI ช่วยคิด", "AI plan ideas"), icon: "i:sparkles", hint: proposals.length ? String(proposals.length) : undefined, onSelect: () => setIdeasOpen(true) },
    ] : []),
    { key: "recur", label: t("เทมเพลตประจำ", "Recurring templates"), icon: "i:repeat", onSelect: () => setRecurOpen(true) },
  ];
  const moreMenu = (): ContextMenuItem[] => [
    { key: "list", label: t("รายการคอนเทนต์", "Content list"), icon: "i:clipboard-list", onSelect: () => window.location.assign("/tasks/content") },
    { key: "queue", label: t("คิวโพสต์", "Post queue"), icon: "i:package-export", hint: queueFailed ? t(`โพสต์ไม่สำเร็จ ${queueFailed}`, `${queueFailed} failed`) : queueActive ? t(`รอโพสต์ ${queueActive}`, `${queueActive} waiting`) : undefined, onSelect: () => setQueueOpen(true) },
    ...(!trial.on ? [{ key: "trial", label: t("โหมดทดลอง", "Trial mode"), icon: "i:flask", hint: t("ลองได้ ไม่บันทึกจริง", "Nothing is saved"), onSelect: enterTrialMode }] : []),
    { type: "section", key: "s", label: t("ตั้งค่าแผน", "Plan settings") },
    { type: "toggle", key: "show", label: t("แสดงแผนในปฏิทิน", "Show plans on calendar"), on: showPlans, onSelect: () => setShowPlans(!showPlans) },
    { key: "jobtypes", label: t("จัดการประเภทงาน", "Manage job types"), icon: "i:settings", onSelect: () => setJobTypesOpen(true) },
    { key: "targets", label: t("ตั้งเป้ารายเดือน", "Monthly targets"), icon: "i:target", onSelect: () => window.open("/marketing/content-plan", "_blank", "noopener") },
    { key: "old", label: t("หน้าวางแผนแบบเดิม", "Old planning page"), icon: "i:compass", hint: refreshAlerts ? t(`รอบเปลี่ยน ${refreshAlerts}`, `${refreshAlerts} refresh`) : undefined, onSelect: () => setMode("plan") },
  ];
  const moreAlert = queueFailed || refreshAlerts;

  // แท็บวางแผน = หน้าวางแผนคอนเทนต์ทั้งหน้า (ข้อมูลชุดเดียวกัน · สิทธิ์ชุดเดิม tasks.* / แนว+ตั้งค่า = marketing.label.manage)
  if (mode === "plan") {
    return (
      <StandaloneShell title={t("วางแผนคอนเทนต์", "Content Plan")} icon="i:compass" accent="violet">
        {trialBar}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-8 py-6">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-900"><Icon value="i:compass" className="mr-1" />{t("วางแผนคอนเทนต์", "Content Plan")}</h1>
            {modeSwitch}
          </div>
          <p className="text-slate-500 mt-1">{t("จะลงอะไร แนวไหน ลงที่ไหน · เตือนว่าที่ไหนถึงรอบต้องเปลี่ยน · ข้อมูลชุดเดียวกับแท็บคอนเทนต์", "What, which pillar, where · reminders for recurring refreshes")}</p>
        </div>
        <PlanItemsPanel brands={brands} canCreate={can("tasks.create" as never)} />
        <RecurringPlanPanel canCreate={can("tasks.create" as never)} canEdit={can("tasks.edit" as never)} />
        <ContentPlanView embedded canCreate={can("tasks.create" as never)} canEdit={can("tasks.edit" as never)} canPillars={can("marketing.label.manage" as never)} />
      </StandaloneShell>
    );
  }

  if (mode === "promote" || mode === "storefront") {
    const promote = mode === "promote";
    const title = promote ? t("สินค้าน่าโปรโมท", "What to promote") : t("หน้าร้าน", "Storefront");
    return (
      <StandaloneShell title={title} icon={promote ? "i:trending-up" : "i:building-store"} accent="violet">
        {trialBar}
        <div className="border-b border-slate-200 bg-white px-4 py-5 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900"><Icon value={promote ? "i:trending-up" : "i:building-store"} className="mr-1" />{title}</h1>
            {modeSwitch}
          </div>
          <p className="mt-1 text-slate-500">{promote
            ? t("ดูว่าตัวไหนขายดี ตัวไหนขายไม่ออก แล้วหยิบไปวางแผนหรือโชว์หน้าร้าน · คำแนะนำคิดจากยอดขายและของบนร้าน", "See what sells and what doesn't, then plan it or show it on the storefront · suggestions use sales and shop stock")
            : t("แต่งหน้าร้าน Shopee / Lazada / TikTok ชุดเดียวใช้ทั้ง 3 ร้าน · ระบบไม่โพสต์ขึ้นร้านจริง", "Design Shopee / Lazada / TikTok storefronts in one go · nothing is posted to the real shops")}</p>
        </div>
        {promote
          ? <PromoTab brands={brands} defaultBrandId={brandFilter === "all" ? null : brandFilter} onPlan={(x) => { setMassInit(x); setMode("content"); setMassOpen(true); }} />
          : <StorefrontTab onDirty={onSfDirty} />}
        <ConfirmDialog open={!!leaveSf} onClose={() => setLeaveSf(null)} variant="danger"
          title={t("ออกโดยไม่บันทึก?", "Leave without saving?")} message={t("หน้าร้านที่แต่งอยู่ยังไม่ได้บันทึก", "Your storefront changes aren't saved yet")}
          confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} onConfirm={() => { const m = leaveSf; setLeaveSf(null); if (m) setMode(m, true); }} />
      </StandaloneShell>
    );
  }

  // ───── แผงซ้าย (จอคอม · แบบ D ที่เจ้าของเลือก 2026-12-15): ตัวกรอง / ยังไม่ลงวัน / อัลบั้ม / แผน ─────
  // มือถือ: ไม่มีแท็บ — ตัวกรองอยู่แถวบน · กล่องค้าง/อัลบั้ม/แผน เรียงใต้ปฏิทินแบบเดิม
  const side: "filter" | "backlog" | "albums" | "plans" | null = !isDesk ? null
    : mode !== "content" && (sideTab === "albums" || sideTab === "plans") ? "filter"
    : sideTab === "albums" && !waitingAlbums.available ? "filter" : sideTab;
  const showSide = (k: "backlog" | "albums" | "plans") => (side === null ? true : side === k);
  const pickGroup = (g: StatusGroup) => { setStatusGroup(g); setStatusSubs([]); };
  const toggleSub = (k: SubStatus) => setStatusSubs((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]));
  const groupLabel = (g: StatusGroup) => (g === "all" ? t("ทั้งหมด", "All") : t("กำลังทำ", "In progress"));
  const groupCount = (g: StatusGroup) => (g === "all" ? counts.groupAll : counts.groupActive);
  const sectionLbl = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400";
  const badge = (n: number) => n > 0 ? <span className="absolute -right-1 -top-1 min-w-[1rem] rounded-full bg-slate-700 px-1 text-[9px] font-semibold leading-4 text-white tabular-nums">{n}</span> : null;
  const allBtn = (on: boolean, onClick: () => void, n?: number) => (
    <button type="button" onClick={onClick} className={`h-8 px-2.5 rounded-lg border text-xs font-medium ${on ? "bg-violet-600 border-violet-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {t("ทั้งหมด", "All")}{n != null && <span className="ml-1 tabular-nums opacity-70">{n}</span>}
    </button>
  );
  // สถานะ 2 กลุ่ม (มือถือ · แถวบน)
  const groupSeg = (
    <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5">
      {(["all", "active"] as StatusGroup[]).map((g) => (
        <button key={g} type="button" onClick={() => pickGroup(g)} className={segCls(statusGroup === g && !statusSubs.length)}>
          {groupLabel(g)}<span className={`text-[10px] tabular-nums ${statusGroup === g && !statusSubs.length ? "text-white/80" : "text-slate-400"}`}>{groupCount(g)}</span>
        </button>
      ))}
    </div>
  );
  const plansContent = (
    <PlansTab targets={monthTargetRows(targetsSWR.data, items, ym, brandFilter)}
      plans={undatedPlans.map((e) => ({ id: e.id, title: e.title, meta: e.meta, brandColor: brandColor(e.brand_id), proposal: e.planKind === "proposal" }))}
      onDragStart={(id) => { albumDragRef.current = null; dragRef.current = { id, time: null }; }} onDragEnd={() => { dragRef.current = null; setOverKey(null); }}
      onOpenPlan={viewPlan} onOpenItem={(id, isPlan) => (isPlan ? viewPlan(id) : setDetail({ kind: "content", id }))}
      onAdd={canPlan ? () => openPlan(null) : undefined} onSetupTargets={() => window.open("/marketing/content-plan", "_blank", "noopener")} />
  );
  const filterPanel = (
    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-4">
      <div>
        <div className={`${sectionLbl} flex items-center justify-between`}><span>{t("แบรนด์", "Brand")}</span>{allBtn(brandFilter === "all", () => setBrandFilter("all"), counts.total)}</div>
        {/* โลโก้แบรนด์ใหญ่ แถวละ 6 (เจ้าของสั่ง 2026-12-15) */}
        <div className="grid grid-cols-6 gap-1">
          {brands.map((b) => {
            const on = brandFilter === b.id; const n = counts.brand[b.id] ?? 0;
            return (
              <button key={b.id} type="button" onClick={() => setBrandFilter(on ? "all" : b.id)} aria-pressed={on} title={`${b.name} · ${n} ${t("รายการ", "items")}`}
                className={`relative flex items-center justify-center rounded-lg p-0.5 ${on ? "bg-violet-100" : "hover:bg-slate-100"} ${n === 0 && !on ? "opacity-50" : ""}`}>
                <BrandMark brand={b} size={36} title={false} ring={on} />{badge(n)}
              </button>
            );
          })}
        </div>
        {brandFilter !== "all" && (
          <button type="button" onClick={() => setStyleBrandId(brandFilter)} className="mt-1.5 text-[11px] text-slate-400 hover:text-violet-700"><Icon value="i:palette" className="mr-1" />{t("แต่งหน้าแบรนด์", "Style brand")}</button>
        )}
      </div>
      <div>
        <div className={sectionLbl}>{t("แพลตฟอร์ม", "Platform")}</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {allBtn(platformFilter === "all", () => setPlatformFilter("all"))}
          {platforms.map((p) => {
            const on = platformFilter === p.value; const n = counts.plat[p.value] ?? 0;
            return (
              <button key={p.value} type="button" onClick={() => setPlatformFilter(on ? "all" : p.value)} aria-pressed={on} title={`${p.label} · ${n} ${t("รายการ", "items")}`}
                className={`relative rounded-lg border p-1 ${on ? "border-violet-500 bg-violet-50" : "border-transparent hover:bg-slate-100"} ${n === 0 && !on ? "opacity-50" : ""}`}>
                <PlatformIcon code={p.value} iconKey={p.icon_key || null} size={22} title={false} />{badge(n)}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <div className={sectionLbl}>{t("สถานะ", "Status")}</div>
        {mode === "content" ? (
          <div className="space-y-1">
            {(["all", "active"] as StatusGroup[]).map((g) => {
              const on = statusGroup === g;
              return (
                <div key={g}>
                  <button type="button" onClick={() => { pickGroup(g); setOpenGroups((s) => { const n = new Set(s); if (on && n.has(g)) n.delete(g); else n.add(g); return n; }); }} aria-expanded={openGroups.has(g)}
                    className={`w-full h-8 px-2.5 rounded-lg border text-sm font-medium flex items-center gap-2 ${on ? "bg-violet-600 border-violet-600 text-white" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                    {groupLabel(g)}<span className="text-xs tabular-nums opacity-75">{groupCount(g)}</span>
                    <span className="ml-auto text-xs">{openGroups.has(g) ? "▾" : "▸"}</span>
                  </button>
                  {on && openGroups.has(g) && (
                    <div className="mt-1 ml-1.5 space-y-0.5">
                      {subsOfGroup(g).filter((k) => k !== "cancelled").map((k) => {
                        const m = SUB_STATUS_META.find((x) => x.key === k)!;
                        return (
                          <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-50">
                            <input type="checkbox" className="accent-violet-600" checked={statusSubs.includes(k)} onChange={() => toggleSub(k)} />
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: m.color }} />
                            <span className="flex-1 truncate">{t(m.th, m.en)}</span><span className="tabular-nums text-slate-400">{counts.sub[k] ?? 0}</span>
                          </label>
                        );
                      })}
                      {g === "all" && (
                        <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-50">
                          <input type="checkbox" className="accent-violet-600" checked={withCancelled} onChange={() => setWithCancelled((v) => !v)} />
                          <span className="h-2 w-2 shrink-0 rounded-full bg-slate-400" />
                          <span className="flex-1">{t("รวมที่ยกเลิก", "Include cancelled")}</span><span className="tabular-nums text-slate-400">{counts.sub.cancelled ?? 0}</span>
                        </label>
                      )}
                      <p className="px-1.5 text-[10px] text-slate-400">{t("ไม่ติ๊ก = ทุกสถานะในกลุ่ม", "None ticked = everything in the group")}</p>
                    </div>
                  )}
                </div>
              );
            })}
            <button type="button" onClick={() => setNotReady((v) => !v)} title={t("โพสต์ที่ยังขาดแคปชั่นหรือรูปในแพลตฟอร์มใดแพลตฟอร์มหนึ่ง", "Posts missing caption or images on some platform")}
              className={`w-full h-8 px-2.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 ${notReady ? "bg-amber-500 border-amber-500 text-white" : counts.notReady > 0 ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100" : "bg-white border-slate-200 text-slate-400"}`}>
              <Icon value="i:alert-triangle" />{t("ยังไม่พร้อม (ขาดแคปชั่น/รูป)", "Not ready (missing caption/images)")}
              <span className="ml-auto tabular-nums">{counts.notReady}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1">
            {allBtn(statusFilter === "all", () => setStatusFilter("all"))}
            {statusChips.map((st) => {
              const on = statusFilter === st.key;
              return (
                <button key={st.key} type="button" onClick={() => setStatusFilter(on ? "all" : st.key)} className={`h-8 px-2 rounded-lg border text-xs inline-flex items-center gap-1.5 ${on ? "bg-violet-600 border-violet-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <span className={`h-2 w-2 rounded-full ${st.dot}`} />{st.label}<span className="tabular-nums opacity-70">{counts.stat[st.key] ?? 0}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {mode === "content" && jobTypesActive.length > 0 && (
        <div>
          <div className={sectionLbl}>{t("ประเภทงาน", "Job type")}</div>
          <SearchableSelect value={jobFilter} onChange={(v) => setJobFilter(v || "all")} className="w-full"
            options={[{ value: "all", label: t("ทั้งหมด", "All") }, { value: "none", label: t("— ไม่ระบุ —", "— Not set —") },
              ...jobTypesActive.map((x) => ({ value: x.id, label: jobTypeName(x) }))]} />
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
        <span title={L.countTip}>{t("เดือนนี้แสดง", "Showing this month")} <b className="tabular-nums text-slate-700">{scheduledThisMonth}</b> / {counts.total}</span>
        {hasFilter && <button type="button" onClick={clearFilters} className="ml-auto h-7 px-2.5 rounded-md border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-100">✕ {t("ล้างตัวกรอง", "Clear")}</button>}
      </div>
    </div>
  );

  return (
    <StandaloneShell title={L.title} icon={L.icon} accent="violet">
      {trialBar}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-8 py-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900"><Icon value={L.icon} className="mr-1" />{L.title}</h1>
              {/* สลับโหมด คอนเทนต์ ⇄ งาน (ปฏิทินเดียวกัน) */}
              {modeSwitch}
            </div>
            <p className="text-slate-500 mt-1">{L.desc}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {mode === "content" ? (
              <button type="button" onClick={(ev) => openMenu(ev.currentTarget, planMenu(), t("วางแผน", "Plan"))} aria-haspopup="menu"
                className="relative h-10 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-violet-700 border border-violet-200 bg-violet-50 rounded-lg hover:bg-violet-100">
                <Icon name="ai" /> {t("วางแผน", "Plan")} <Icon value="i:chevron-down" />
                {canPlan && proposals.length > 0 && <span title={t("แผนที่ AI เสนอ รอดู", "AI ideas to review")} className="absolute -top-1 -right-1 min-w-[1.1rem] rounded-full bg-pink-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">{proposals.length}</span>}
              </button>
            ) : <a href="/tasks?view=kanban" className="h-10 px-4 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:folders" className="mr-1" />{t("บอร์ดงาน", "Task board")}</a>}
            <button onClick={() => openCreate(null)} className="h-10 px-4 bg-violet-600 text-white text-sm font-medium rounded-lg hover:bg-violet-700">＋ {L.create}</button>
            {mode === "content" && (
              <button type="button" onClick={(ev) => openMenu(ev.currentTarget, moreMenu(), t("เพิ่มเติม", "More"))} aria-haspopup="menu" aria-label={t("เพิ่มเติม", "More")}
                title={t("รายการคอนเทนต์ · คิวโพสต์ · โหมดทดลอง · ตั้งค่า", "Content list · post queue · trial mode · settings")}
                className="relative h-10 w-10 inline-flex items-center justify-center text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50">
                <Icon value="i:dots-vertical" />
                {moreAlert > 0 && <span className={`absolute -top-1 -right-1 min-w-[1.1rem] rounded-full px-1 text-center text-[10px] font-semibold leading-4 text-white ${queueFailed > 0 ? "bg-rose-500" : "bg-amber-500"}`}>{moreAlert}</span>}
              </button>
            )}
          </div>
        </div>

        {/* ───── แถวแบรนด์: แท็บใหญ่ + จำนวน (สี = ที่แต่งไว้ต่อแบรนด์) ───── */}
        <div className="flex items-center gap-2 flex-wrap mt-5 lg:hidden">
          <button onClick={() => setBrandFilter("all")} className={tabCls(brandFilter === "all")}>{t("ทุกแบรนด์", "All brands")}{countBadge(counts.total, brandFilter === "all")}</button>
          {brands.map((b) => {
            const st = styleMap[b.id];
            const active = brandFilter === b.id;
            const accent = st?.accent_color || b.color || "#cbd5e1";
            return (
              <button key={b.id} onClick={() => setBrandFilter(b.id)} className={tabCls(active)}
                style={active && st?.accent_color ? { background: st.accent_color, borderColor: st.accent_color, color: "#fff" } : undefined}>
                <span className="h-2.5 w-2.5 rounded-full shrink-0 ring-2 ring-white/70" style={{ background: active ? "#fff" : accent }} />
                {b.name}{countBadge(counts.brand[b.id], active)}
              </button>
            );
          })}
          {brandFilter !== "all" && !(activeStyle?.accent_color || activeStyle?.bg_image_key) && (
            <button onClick={() => setStyleBrandId(brandFilter)} className="inline-flex items-center gap-1 h-9 px-3 rounded-full text-sm text-slate-400 border border-dashed border-slate-300 hover:border-violet-300 hover:text-violet-700"><Icon value="i:palette" className="mr-1" />{t("แต่งหน้าแบรนด์", "Style")}</button>
          )}
        </div>

        {/* ───── แถวตัวกรอง: แพลตฟอร์ม | สถานะ อยู่ในกล่องเดียว แบ่งส่วนชัด + ตัวเลข + ปุ่มล้าง ───── */}
        <div className="mt-3 flex items-center gap-x-4 gap-y-2 flex-wrap rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 lg:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide shrink-0">{t("แพลตฟอร์ม", "Platform")}</span>
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 flex-wrap">
              <button onClick={() => setPlatformFilter("all")} className={segCls(platformFilter === "all")}>{t("ทั้งหมด", "All")}</button>
              {platforms.map((p) => {
                const img = p.icon_key ? r2ImageUrl(p.icon_key, 32) : null;
                const active = platformFilter === p.value;
                return (
                  <button key={p.value} onClick={() => setPlatformFilter(active ? "all" : p.value)} className={segCls(active)} title={`${p.label} · ${counts.plat[p.value] ?? 0} ${t("รายการ", "items")}`}>
                    {img ? <img src={img} alt="" className="h-4 w-4 rounded-sm object-contain" /> : p.icon ? <span className="leading-none text-sm inline-flex"><Icon value={p.icon} /></span> : null}
                    <span className="hidden md:inline">{p.label}</span>
                    {(counts.plat[p.value] ?? 0) > 0 && <span className={`text-[10px] tabular-nums ${active ? "text-white/80" : "text-slate-400"}`}>{counts.plat[p.value]}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="hidden sm:block h-6 w-px bg-slate-200" />
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide shrink-0">{t("สถานะ", "Status")}</span>
            {mode === "content" && groupSeg}
            <div className={`${mode === "content" ? "hidden" : "inline-flex"} items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 flex-wrap`}>
              <button onClick={() => setStatusFilter("all")} className={segCls(statusFilter === "all")}>{t("ทั้งหมด", "All")}</button>
              {statusChips.map((st) => {
                const active = statusFilter === st.key;
                return (
                  <button key={st.key} onClick={() => setStatusFilter(active ? "all" : st.key)} className={segCls(active)} title={`${st.label} · ${counts.stat[st.key] ?? 0} ${t("รายการ", "items")}`}>
                    <span className={`h-2 w-2 rounded-full ${st.dot} ${active ? "ring-2 ring-white/60" : ""}`} />{st.label}
                    {(counts.stat[st.key] ?? 0) > 0 && <span className={`text-[10px] tabular-nums ${active ? "text-white/80" : "text-slate-400"}`}>{counts.stat[st.key]}</span>}
                  </button>
                );
              })}
            </div>
            {/* ⚠ ยังไม่พร้อม — กรองโพสต์ที่ยังขาดแคปชั่น/รูป (ใช้ซ้อนกับแบรนด์/แพลตฟอร์ม/สถานะได้) · เฉพาะโหมดคอนเทนต์ */}
            {mode === "content" && (
              <button onClick={() => setNotReady((v) => !v)} title={t("โพสต์ที่ยังขาดแคปชั่นหรือรูปในแพลตฟอร์มใดแพลตฟอร์มหนึ่ง (ชี้การ์ดดูว่าขาดอะไร)", "Posts missing caption or images on some platform")}
                className={`h-7 px-2.5 rounded-md text-xs font-medium border inline-flex items-center gap-1 ${notReady ? "bg-amber-500 border-amber-500 text-white shadow-sm" : counts.notReady > 0 ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100" : "bg-white border-slate-200 text-slate-400"}`}>
                <Icon value="i:alert-triangle" />{t("ยังไม่พร้อม", "Not ready")}
                {counts.notReady > 0 && <span className={`text-[10px] tabular-nums ${notReady ? "text-white/80" : "text-amber-600"}`}>{counts.notReady}</span>}
              </button>
            )}
          </div>
          {/* 🎯 ประเภทงาน — กรองตามวัตถุประสงค์ (สินค้าใหม่ · รีสต็อก · ประกาศ …) */}
          {mode === "content" && jobTypesActive.length > 0 && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide shrink-0">{t("ประเภทงาน", "Job type")}</span>
              <SearchableSelect value={jobFilter} onChange={(v) => setJobFilter(v || "all")} className="w-[170px]"
                options={[{ value: "all", label: t("ทั้งหมด", "All") }, { value: "none", label: t("— ไม่ระบุ —", "— Not set —") },
                  ...jobTypesActive.map((x) => ({ value: x.id, label: jobTypeName(x) }))]} />
            </div>
          )}
          <div className="ml-auto flex items-center gap-2 text-xs text-slate-500">
            <span title={L.countTip}>{t("เดือนนี้แสดง", "This month showing")} <b className="text-slate-700 tabular-nums">{scheduledThisMonth}</b> / {counts.total} {t("รายการ", "items")}</span>
            {hasFilter && (
              <button onClick={clearFilters} className="h-7 px-2.5 rounded-md border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-100">✕ {t("ล้างตัวกรอง", "Clear")}</button>
            )}
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-8 py-6">
        {/* สถานะโหลด/ผิดพลาด — โหลดพลาดต้องไม่โชว์เป็นปฏิทินว่าง */}
        {loading && <LoadingState />}
        {!loading && loadError && (
          <ErrorState onRetry={reload} />
        )}
        {!loading && !loadError && (<>
        {/* แบนเนอร์แบรนด์ (แต่งหน้า) */}
        {activeStyle && (activeStyle.accent_color || activeStyle.bg_image_key) && (() => {
          const accent = activeStyle.accent_color || "#7c3aed";
          const bg = activeStyle.bg_image_key ? r2ImageUrl(activeStyle.bg_image_key, 800) : null;
          return (
            <div className="rounded-xl overflow-hidden border border-slate-200 mb-4" style={{ background: accent }}>
              <div className="h-16 flex items-center justify-between px-4 relative" style={bg ? { backgroundImage: `url(${bg})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
                <div className="absolute inset-0" style={{ background: bg ? `linear-gradient(to top, ${accent}cc, ${accent}33)` : "transparent" }} />
                <span className="relative text-white font-semibold text-lg drop-shadow">{brands.find((b) => b.id === brandFilter)?.name}</span>
                <button onClick={() => setStyleBrandId(brandFilter)} className="relative text-white/90 hover:text-white text-xs border border-white/40 rounded-full px-2.5 py-1"><Icon value="i:palette" className="mr-1" />{t("แต่งหน้า", "Edit style")}</button>
              </div>
            </div>
          );
        })()}

        {/* แถบเดือน + สรุป */}
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <div className="flex flex-wrap items-center gap-2">
            {mode === "content" && (
              <Choice use="one" value={viewPref} onChange={setView} options={[
                { key: "text", label: "ข้อความ", label_en: "Text", icon: "i:list" },
                { key: "picture", label: "รูป", label_en: "Pictures", icon: "i:photo" },
                { key: "instagram", label: "Instagram", icon: "i:layout-grid" },
              ]} />
            )}
            {view !== "instagram" && <>
            <button onClick={() => setOffset((o) => o - 1)} aria-label={t("เดือนก่อน", "Previous month")} className="h-9 w-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">‹</button>
            <h2 className="text-lg font-semibold text-slate-800 min-w-[150px] text-center">{monthName}</h2>
            <button onClick={() => setOffset((o) => o + 1)} aria-label={t("เดือนถัดไป", "Next month")} className="h-9 w-9 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">›</button>
            </>}
            {mode === "content" && view !== "instagram" && (
              <button onClick={toggleStory} title={t("โหมด Story: แถบเล็กใต้ทุกวันบอกว่าทำ Story ของวันนั้นแล้วหรือยัง (กด ＋ สร้าง Story ลงวันนั้นได้เลย)", "Story mode: a strip under each day shows whether a Story exists")}
                className={`h-9 px-3 rounded-lg border text-sm font-medium inline-flex items-center gap-1.5 ${storyMode ? "bg-pink-600 border-pink-600 text-white shadow-sm" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <Icon value="i:book-2" />Story{storyMode && <span className={`text-[11px] tabular-nums ${storyDaysInMonth >= days ? "text-white/90" : "text-white/80"}`}>{storyDaysInMonth}/{days} {t("วัน", "days")}</span>}
              </button>
            )}
            {mode === "content" && (
              <button onClick={() => setShowPlans(!showPlans)} aria-pressed={showPlans} title={t("แสดง/ซ่อนการ์ดแผน (เส้นประ) — จำไว้ให้ทุกเครื่องของคุณ", "Show/hide plan cards — remembered on all your devices")}
                className={`h-9 px-3 rounded-lg border text-sm font-medium inline-flex items-center gap-1.5 ${showPlans ? "bg-violet-50 border-violet-300 text-violet-700" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                <Icon value={showPlans ? "i:eye" : "i:eye-off"} />{t("แสดงแผน", "Show plans")}
              </button>
            )}
            {offset !== 0 && view !== "instagram" && <button onClick={() => setOffset(0)} className="h-9 px-3 text-sm text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50">{t("วันนี้", "Today")}</button>}
          </div>
          {view !== "instagram" && <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 border border-violet-100 text-xs"><Icon value={L.icon} />{t("เดือนนี้", "This month")} {scheduledThisMonth}</span>}
        </div>
        {/* 📌 แผนโปรโมทของเดือนที่ดูอยู่ — กดเปิดแผน */}
        {mode === "content" && view !== "instagram" && <PlanStrip ym={ym} brandId={brandFilter === "all" ? null : brandFilter} brands={brands} />}
        {/* เลือกหลายแผน (โหมดเลือกกลาง) → เปลี่ยนเป็นของจริง / รับข้อเสนอ / ลบ ทีเดียว (เจ้าของเลือก 2026-12-14 ข้อ B) */}
        {mode === "content" && planSm.mode && (
          <div className="mb-3 space-y-1.5">
            <SelectModeBar count={planSel.size} total={planIdsOnScreen.length} onAll={() => setPlanSel(new Set(planIdsOnScreen))} onClear={() => setPlanSel(new Set())} unit={t("แผน", "plans")} />
            <div className="flex flex-wrap gap-2">
              {selKinds.plan.length > 0 && canEditPlan && <button type="button" onClick={() => { const ids = selKinds.plan; setPlanSel(new Set()); void planActions.makeReal(ids); }} className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"><Icon value="i:circle-check" className="mr-1" />{t(`เปลี่ยนเป็นของจริง (${selKinds.plan.length})`, `Make real (${selKinds.plan.length})`)}</button>}
              {selKinds.proposal.length > 0 && canEditPlan && <button type="button" onClick={() => { const ids = selKinds.proposal; setPlanSel(new Set()); void planActions.acceptProposals(ids); }} className="h-8 px-3 rounded-lg border border-pink-300 bg-pink-50 text-pink-800 text-xs font-medium hover:bg-pink-100"><Icon value="i:check" className="mr-1" />{t(`รับข้อเสนอเป็นแผน (${selKinds.proposal.length})`, `Accept ideas (${selKinds.proposal.length})`)}</button>}
              {canDelPlan && <button type="button" onClick={() => { const p = selKinds.plan, q = selKinds.proposal; setPlanSel(new Set()); if (p.length) void planActions.remove(p); if (q.length) void planActions.remove(q, "proposal"); }} className="h-8 px-3 rounded-lg border border-rose-200 text-rose-600 text-xs hover:bg-rose-50"><Icon value="i:trash" className="mr-1" />{t(`ลบที่เลือก (${planSel.size})`, `Delete selected (${planSel.size})`)}</button>}
            </div>
          </div>
        )}

        <div className="flex gap-4 items-start flex-col lg:flex-row">
          {/* ตารางปฏิทิน */}
          <div className="flex-1 min-w-0 w-full order-1 lg:order-2 bg-white rounded-xl border border-slate-200 shadow-sm p-3 sm:p-4">
            {view === "instagram" ? (
              <InstagramGrid entries={filtered} brands={brands} brandId={brandFilter === "all" ? null : brandFilter} onBrand={(id) => setBrandFilter(id ?? "all")}
                canMove={(e) => canEditPlan && !readOnly(e) && !swapLock(e)} onSwap={(a, b) => { if (readOnly(b)) return; void swapPosts(a, b); }} onOpen={clickEntry} />
            ) : (<>
            {/* 📱 มือถือ (จอแคบ) — รายการตามวัน (เฉพาะวันที่มีของ) แทนตาราง 7 ช่องที่แคบจนอ่านไม่ออก · กดหัววัน = เพิ่มลงวันนั้น */}
            <div className="sm:hidden divide-y divide-slate-100">
              {(() => {
                const filled = Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`).filter((k) => (byDay[k] ?? []).length > 0);
                if (!filled.length) return <p className="py-8 text-center text-sm text-slate-400">{t("เดือนนี้ยังไม่มีรายการ", "Nothing scheduled this month")}</p>;
                return filled.map((key) => (
                  <div key={key} className="py-2">
                    <button type="button" onClick={() => setDayPick(key)} {...ctx.bind(() => dayMenu(key))} className={`mb-1 text-xs font-semibold ${key === todayKey ? "text-violet-700" : "text-slate-500"}`}>
                      {weekdays[(first + Number(key.slice(8, 10)) - 1) % 7]} {Number(key.slice(8, 10))}{key === todayKey ? ` · ${t("วันนี้", "Today")}` : ""} <span className="text-slate-300">＋</span>
                    </button>
                    {view === "picture" ? pictureDay(key, byDay[key] ?? [], { phone: true }) : <div className="space-y-1">{(byDay[key] ?? []).map((e) => <Chip key={e.id} e={e} />)}</div>}
                  </div>
                ));
              })()}
            </div>
            <div className="hidden sm:grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-slate-400 mb-1.5">
              {weekdays.map((d) => <div key={d} className="py-1">{d}</div>)}
            </div>
            <div className="hidden sm:grid grid-cols-7 gap-1.5">
              {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} className={focusRow === 0 ? "rounded-lg bg-violet-50/40" : ""} />)}
              {Array.from({ length: days }).map((_, i) => {
                const day = i + 1;
                const key = `${ym}-${String(day).padStart(2, "0")}`;
                const list = byDay[key] ?? [];
                const isToday = key === todayKey;
                const isOver = overKey === key;
                const focus = Math.floor((first + i) / 7) === focusRow;   // แถว "สัปดาห์นี้" = ช่องสูง การ์ดใหญ่
                const cap = focus ? 8 : 4;
                return (
                  <div key={day} onClick={() => setDayPick(key)} {...ctx.bind(() => dayMenu(key), { title: new Date(`${key}T00:00:00`).toLocaleDateString(t("th-TH", "en-US"), { weekday: "short", day: "numeric", month: "short" }) })}
                    onDragOver={(e) => { e.preventDefault(); if (overKey !== key) setOverKey(key); }}
                    onDragLeave={() => setOverKey((k) => (k === key ? null : k))}
                    onDrop={(ev) => onDropDay(key, ev)}
                    className={`group relative ${focus ? "min-h-[200px] bg-violet-50/20" : "min-h-[104px]"} rounded-lg border p-1.5 align-top cursor-pointer transition-colors ${isOver ? "border-violet-400 bg-violet-50 ring-1 ring-violet-300" : isToday ? "border-violet-300 bg-violet-50/40" : "border-slate-100 hover:bg-slate-50"}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-xs px-0.5 ${isToday ? "font-semibold text-violet-700" : "text-slate-400"}`}>
                        {isToday ? <span className="inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full bg-violet-600 text-white">{day}</span> : day}
                      </span>
                      <span className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-violet-600 text-sm leading-none" title={L.addTip}>＋</span>
                    </div>
                    {view === "picture" ? pictureDay(key, list, { cap: 4 }) : <div className="space-y-1">
                      {list.slice(0, cap).map((e) => <Chip key={e.id} e={e} big={focus} />)}
                      {list.length > cap && <button type="button" onClick={(ev) => { ev.stopPropagation(); setDayPick(key); }} className="w-full rounded px-0.5 text-left text-[10px] text-violet-600 hover:bg-violet-50 hover:underline">+{list.length - cap} {t("อื่น ๆ", "more")}</button>}
                    </div>}
                    {/* 📖 แถบ Story ของวัน: มีแล้ว = จุดสีแบรนด์ (✓ ถ้าโพสต์แล้ว) · ยังไม่มี = ปุ่ม ＋ สร้าง Story ลงวันนี้ · วันที่ผ่านมาแล้วและไม่มี = ขีดแดงจาง */}
                    {mode === "content" && storyMode && (() => {
                      const st = storyByDay[key] ?? [];
                      const past = key < todayKey;
                      const noFile = st.filter(storyNoFile).length;   // Story ที่ยังไม่มีไฟล์ (ลงแผนไว้ก่อน)
                      return (
                        <div className={`mt-1 flex items-center gap-1 rounded-md px-1 py-0.5 text-[10px] ${st.length ? "bg-pink-50 text-pink-700" : past ? "bg-rose-50 text-rose-400" : "bg-slate-50 text-slate-400"}`}
                          title={st.length ? st.map((e) => `${e.brand_label ?? ""} ${e.title}${storyPosted(e) ? " ✓" : ""}${storyNoFile(e) ? ` (${t("ยังไม่มีไฟล์", "no file yet")})` : ""}`).join(" · ") : (past ? t("วันนี้ไม่ได้ทำ Story", "No story this day") : t("ยังไม่มี Story ของวันนี้", "No story yet"))}>
                          <span><Icon value="i:book-2" /></span>
                          {st.length ? (
                            <span className="flex items-center gap-0.5 flex-1 min-w-0">
                              {st.slice(0, 5).map((e) => (
                                <button key={e.id} type="button" onClick={(ev) => { ev.stopPropagation(); setDetail({ kind: "content", id: e.id }); }} title={`${e.brand_label ?? ""} · ${e.title} · ${e.statusLabel}${storyNoFile(e) ? ` · ${t("ยังไม่มีไฟล์ — กดเพื่อใส่", "no file yet — click to add")}` : ""}`}
                                  className={`h-3.5 min-w-3.5 px-0.5 rounded-full ring-1 ring-white text-[8px] leading-none text-white flex items-center justify-center ${storyPosted(e) ? "" : "opacity-60"}`} style={{ background: brandColor(e.brand_id) }}>
                                  {storyPosted(e) ? "✓" : ""}
                                </button>
                              ))}
                              {st.length > 5 && <span>+{st.length - 5}</span>}
                              {noFile > 0
                                ? <span className="ml-auto truncate text-amber-600">{t("ยังไม่มีไฟล์", "No file yet")}{st.length > 1 ? ` ${noFile}` : ""}</span>
                                : <span className="ml-auto truncate">{st.every(storyPosted) ? t("โพสต์แล้ว", "Posted") : t(`${st.length} Story`, `${st.length} story`)}</span>}
                            </span>
                          ) : (
                            <span className="flex-1 truncate">{past ? t("ไม่มี Story", "No story") : t("ยังไม่มี Story", "No story yet")}</span>
                          )}
                          {!past || !st.length ? (
                            <button type="button" onClick={(ev) => { ev.stopPropagation(); openStoryCreate(key); }} title={t("สร้าง Story ลงวันนี้", "Create a story for this day")}
                              className="h-4 w-4 rounded-full bg-white border border-pink-300 text-pink-600 leading-none hover:bg-pink-100">＋</button>
                          ) : null}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-2"><Icon value="i:bulb" className="mr-1" />{L.legend}</p>
            {mode === "content" && showPlans && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                {(["plan", "real", "overdue", "proposal"] as PlanCardKind[]).map((k) => (
                  <span key={k} className={`rounded border px-1.5 py-0.5 ${PLAN_CARD_CLS[k]}`}>{t(PLAN_CARD_LABEL[k].th, PLAN_CARD_LABEL[k].en)}</span>
                ))}
                <span className="text-slate-400">{t("คลิกขวา (มือถือกดค้าง) ที่วัน/การ์ด = เมนู · Ctrl+คลิกแผน = เลือกหลายใบ", "Right-click (long-press on phones) a day/card for the menu · Ctrl+click plans to multi-select")}</span>
              </div>
            )}
            </>)}
          </div>

          <div className="w-full lg:w-[272px] shrink-0 space-y-3 order-2 lg:order-1 lg:sticky lg:top-4">
          {/* แท็บแผงซ้าย (จอคอมเท่านั้น · ของกลาง ScrollTabs) */}
          {side !== null && (
            <ScrollTabs fill activeKey={side} onChange={(k) => setSideTab(k as "filter" | "backlog" | "albums" | "plans")} ariaLabel={t("แผงข้างปฏิทิน", "Calendar side panel")}
              items={[
                { key: "filter", label: t("ตัวกรอง", "Filters"), icon: "i:filter", dirty: hasFilter },
                { key: "backlog", label: mode === "content" ? t("ยังไม่ลงวัน", "Undated") : t("ยังไม่กำหนดส่ง", "No due"), icon: "i:inbox", count: unscheduled.length },
                { key: "albums", label: t("อัลบั้ม", "Albums"), icon: "i:photo", count: waitingAlbums.albums.length, hidden: mode !== "content" || !waitingAlbums.available },
                { key: "plans", label: t("แผน", "Plans"), icon: "i:compass", count: undatedPlans.length, hidden: mode !== "content" },
              ]} />
          )}
          {side === "filter" && filterPanel}
          {/* กล่องค้าง "ยังไม่ลงวันที่ / ยังไม่กำหนดส่ง" — ลากไปวางในวันได้ */}
          {showSide("backlog") && (
          <div onDragOver={(e) => { e.preventDefault(); if (overKey !== "backlog") setOverKey("backlog"); }}
            onDragLeave={() => setOverKey((k) => (k === "backlog" ? null : k))}
            onDrop={onDropBacklog}
            className={`rounded-xl border p-3 ${overKey === "backlog" ? "border-amber-400 bg-amber-50 ring-1 ring-amber-300" : "border-slate-200 bg-slate-50"}`}>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-semibold text-slate-700"><Icon value="i:inbox" className="mr-1" />{L.backlog}</span>
              <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">{unscheduled.length}</span>
            </div>
            <p className="text-[11px] text-slate-400 mb-2">{L.backlogHint}</p>
            {unscheduled.length === 0 ? (
              <div className="text-center text-xs text-slate-300 py-6">{t("ไม่มีงานค้าง", "All scheduled")}<Icon value="i:confetti" className="ml-1" /></div>
            ) : (
              <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-0.5">
                {unscheduled.map((e) => (
                  <div key={e.id} draggable onDragStart={() => startDrag(e)} onDragEnd={() => { dragRef.current = null; setOverKey(null); }}
                    data-qv-anchor
                    onClick={(ev) => { if (e.kind === "content" && !e.isStory) { const el = ev.currentTarget; setQuickView((q) => (q?.id === e.id ? null : { id: e.id, anchor: el, rect: el.getBoundingClientRect(), sticky: true })); } else setDetail({ kind: e.kind, id: e.id }); }}
                    className={`bg-white border rounded-lg p-1.5 cursor-pointer hover:border-violet-300 flex items-center gap-2 ${e.overdue ? "border-red-200" : "border-slate-200"}`}>
                    <span className="text-slate-300 shrink-0" title={t("ลากเพื่อจัดวัน", "Drag to schedule")}>⠿</span>
                    <Thumb e={e} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1"><span className="text-xs font-medium text-slate-700 truncate">{e.title}</span>{storyNoFile(e) && <NoFileBadge />}</div>
                      {e.sub && <div className="text-[10px] text-violet-500 truncate">{e.sub}</div>}
                      {e.meta && <div className="text-[10px] text-slate-400 truncate">{e.meta}</div>}
                      {cancelAsk === e.id && (
                        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap" onClick={(ev) => ev.stopPropagation()}>
                          <span className="text-[11px] text-rose-700">{L.cancelQ}</span>
                          <button type="button" onClick={() => void cancelEntry(e)} className="h-6 px-2 rounded-md bg-rose-600 text-white text-[11px] font-medium hover:bg-rose-700">{t("ใช่ ยกเลิก", "Yes, cancel")}</button>
                          <button type="button" onClick={() => setCancelAsk(null)} className="h-6 px-2 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50">{t("กลับ", "Back")}</button>
                        </div>
                      )}
                    </div>
                    {!e.hideInBacklog && cancelAsk !== e.id && (
                      <button type="button" onClick={(ev) => { ev.stopPropagation(); setCancelAsk(e.id); }} title={L.cancelTip}
                        className="h-7 w-7 shrink-0 rounded-md text-slate-300 hover:text-rose-600 hover:bg-rose-50 text-sm leading-none">✕</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
          {/* ป๊อปดูเร็วของโพสต์ในกล่อง "ยังไม่ลงวันที่" (กดเปิด · ค้างไว้จนกดข้างนอก) */}
          {(() => {
            const qe = quickView?.sticky ? unscheduled.find((x) => x.id === quickView.id) : null;
            if (!qe || !quickView) return null;
            return <QuickView e={qe} plats={platReadiness(qe, pset)} open anchor={quickView.anchor} rect={quickView.rect} onClose={() => {}} onOpen={() => {}}
              actions={{
                texts: (() => { const k = textKeyOf(qe.id); return k ? qvTexts[k] : undefined; })(),
                busy: qvBusy?.startsWith(`${qe.id}|`) ? qvBusy.slice(qe.id.length + 1) : null,
                onCopy: (code) => void qvCopy(qe.id, code), onTogglePosted: (code) => void togglePosted(qe.id, code), onGo: (code) => void goPost(qe.id, code),
              }}
              onFull={() => { setQuickView(null); setDetail({ kind: qe.kind, id: qe.id }); }} />;
          })()}
          {/* 🗂 อัลบั้มรอลง (คลังไฟล์ › Contents) — ลากลงวัน = ป๊อปสร้างโพสต์พร้อมไฟล์ในอัลบั้ม · กดอัลบั้ม = ป๊อปอัลบั้มในหน้านี้ */}
          {mode === "content" && side === null && (
            <CalendarAlbumsBox albums={waitingAlbums.albums} showAlbums={waitingAlbums.available} platformLabel={platformLabel} onOpen={(a) => setAlbumOpen(a.id)}
              onDragStart={(a) => { dragRef.current = null; albumDragRef.current = a; }} onDragEnd={() => { albumDragRef.current = null; setOverKey(null); }}
              plansTab={{ count: undatedPlans.length, content: plansContent }} />
          )}
          {mode === "content" && side === "albums" && (
            <CalendarAlbumsBox headless albums={waitingAlbums.albums} showAlbums={waitingAlbums.available} platformLabel={platformLabel} onOpen={(a) => setAlbumOpen(a.id)}
              onDragStart={(a) => { dragRef.current = null; albumDragRef.current = a; }} onDragEnd={() => { albumDragRef.current = null; setOverKey(null); }} />
          )}
          {mode === "content" && side === "plans" && <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3">{plansContent}</div>}
          </div>
        </div>
        </>)}
      </div>

      {albumOpen && (
        <AlbumDetailModal key={albumOpen} albumId={albumOpen} brands={brands} onClose={() => setAlbumOpen(null)}
          onChanged={() => { waitingAlbums.reload(); reload(); }} />
      )}

      {/* ป๊อปเลือกว่าจะทำอะไรกับวันที่กด */}
      <ERPModal open={!!dayPick} onClose={() => setDayPick(null)} size="sm" title={dayPickLabel}>
        {dayPick && (
          <div className="space-y-3">
            {(byDay[dayPick] ?? []).length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-600"><Icon value="i:pin" className="mr-1" />{t("มีอยู่แล้วในวันนี้", "Already on this day")}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">{(byDay[dayPick] ?? []).length}</span>
                </div>
                <div className="space-y-1.5 max-h-[30vh] overflow-y-auto pr-0.5">
                  {(byDay[dayPick] ?? []).map((e) => (
                    <button key={e.id} type="button" onClick={(ev) => { setDayPick(null); if (isPlanish(e)) clickEntry(e, ev); else setDetail({ kind: e.kind, id: e.id }); }} title={t("กดเพื่อเปิดดู/แก้", "Open")}
                      className="w-full text-left bg-white border border-slate-200 rounded-lg p-2 hover:border-violet-400 hover:bg-violet-50 flex items-center gap-2">
                      {e.time ? <span className="text-[11px] font-mono text-slate-500 shrink-0 w-11">{e.time}</span> : null}
                      <Thumb e={e} size="xs" />
                      <span className="min-w-0 flex-1 text-xs font-medium text-slate-700 truncate">{e.title}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full border shrink-0 ${e.overdue ? "bg-red-50 text-red-700 border-red-200" : e.statusCls}`}>{e.overdue ? t("เลยกำหนด", "Overdue") : e.statusLabel}</span>
                    </button>
                  ))}
                </div>
                <div className="border-t border-slate-100 mt-3" />
              </div>
            )}
            <button type="button" onClick={() => { const k = dayPick; setDayPick(null); openCreate(k); }}
              className="w-full h-11 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 flex items-center justify-center gap-2">＋ {L.createDay}</button>
            {mode === "content" && canPlan && (
              <button type="button" onClick={() => { const k = dayPick; setDayPick(null); openPlan(k); }}
                className="w-full h-10 rounded-lg border border-dashed border-violet-400 text-violet-700 text-sm font-medium hover:bg-violet-50 flex items-center justify-center gap-2"><Icon value="i:compass" />{t("เพิ่มแผนวันนี้", "Add a plan on this day")}</button>
            )}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-slate-600"><Icon value="i:inbox" className="mr-1" />{L.pick}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">{unscheduled.length}</span>
              </div>
              {unscheduled.length === 0 ? (
                <p className="text-xs text-slate-300 text-center py-4">{t("ไม่มีงานค้าง", "All scheduled")}<Icon value="i:confetti" className="ml-1" /></p>
              ) : (
                <div className="space-y-1.5 max-h-[50vh] overflow-y-auto pr-0.5">
                  {unscheduled.map((e) => (
                    <button key={e.id} type="button" onClick={() => pickIntoDay(e, dayPick)} title={t("กดเพื่อลงวันนี้", "Click to schedule on this day")}
                      className="w-full text-left bg-white border border-slate-200 rounded-lg p-2 hover:border-violet-400 hover:bg-violet-50 flex items-center gap-2">
                      <Thumb e={e} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-700 truncate">{e.title}</div>
                        {(e.sub || e.meta) && <div className="text-[10px] text-slate-400 truncate">{[e.sub, e.meta].filter(Boolean).join(" · ")}</div>}
                      </div>
                      <span className="text-[11px] text-violet-700 shrink-0">{t("ลงวันนี้", "Schedule")}{mode === "content" ? ` ${defaultTimeFor(dayPick)}` : ""} →</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* 🧭 หยิบแผนที่ยังไม่ลงวัน (มือถือลากไม่ได้ → กดจากตรงนี้) */}
            {mode === "content" && undatedPlans.length > 0 && canEditPlan && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1"><Icon value="i:compass" />{t("หรือหยิบจากแผนที่ยังไม่ลงวัน", "Or pick an unscheduled plan")}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">{undatedPlans.length}</span>
                </div>
                <div className="space-y-1.5 max-h-[30vh] overflow-y-auto pr-0.5">
                  {undatedPlans.map((e) => (
                    <button key={e.id} type="button" onClick={() => pickIntoDay(e, dayPick)}
                      className={`w-full text-left border border-dashed rounded-lg p-2 flex items-center gap-2 hover:bg-violet-100 ${PLAN_CARD_CLS[e.planKind ?? "plan"]}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium truncate">{e.title}</span>
                        {e.brief && <span className="block text-[10px] opacity-75 truncate">{e.brief}</span>}
                      </span>
                      {e.refKeys?.slice(0, 3).map((k) => <img key={k} src={r2ImageUrl(k, 80) ?? ""} alt="" className="h-6 w-6 shrink-0 rounded object-cover" />)}
                      <span className="text-[11px] shrink-0">{t("ลงวันนี้", "Schedule")} {defaultTimeFor(dayPick)} →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* หยิบจากอัลบั้ม Contents (มือถือลากไม่ได้ → กดจากตรงนี้) */}
            {mode === "content" && waitingAlbums.albums.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1"><Icon name="library" />{t("หรือสร้างโพสต์จากอัลบั้ม", "Or post from an album")}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">{waitingAlbums.albums.length}</span>
                </div>
                <div className="space-y-1.5 max-h-[30vh] overflow-y-auto pr-0.5">
                  {waitingAlbums.albums.map((a) => (
                    <button key={a.id} type="button" onClick={() => { const k = dayPick; setDayPick(null); void openAlbumPost(a, k); }}
                      className="w-full text-left bg-white border border-slate-200 rounded-lg p-2 hover:border-violet-400 hover:bg-violet-50 flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-700 truncate min-w-0 flex-1">{a.name}</span>
                      <span className="text-[11px] text-slate-400 shrink-0">{a.file_count} {t("ไฟล์", "files")}</span>
                      <span className="text-[11px] text-violet-700 shrink-0">{t("สร้างโพสต์", "Create post")} →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </ERPModal>

      {detail?.kind === "content" && <ContentDrawer contentId={detail.id} brands={brands} autoPost={autoPost} autoStory={autoStory} onClose={() => { setDetail(null); setAutoPost(null); setAutoStory(false); }} onChanged={reload} pushToast={pushToast} />}
      {detail?.kind === "task" && (
        <TaskDetailDrawer taskId={detail.id} brands={brands} campaigns={campaigns} onClose={() => setDetail(null)} onChanged={() => tasksSWR.revalidate(true)}
          onMove={async (task, toKey) => { const ok = await applyTaskTransition(task, toKey, { pushToast }); if (ok) await tasksSWR.revalidate(true); }}
          onDelete={async (id) => { try { await deleteTask(id); pushToast("info", t("ลบงานแล้ว", "Task deleted")); setDetail(null); await tasksSWR.revalidate(true); } catch (e) { pushToast("error", (e as Error).message); } }}
          pushToast={pushToast} />
      )}

      <StoryQuickModal open={storyDay !== null} onClose={() => setStoryDay(null)} day={storyDay} brands={brands} defaultBrandId={brandFilter === "all" ? null : brandFilter}
        onCreated={() => { setStoryDay(null); reload(); }} pushToast={pushToast} />
      <ContentCreateModal open={createOpen} onClose={() => { setCreateOpen(false); setCreatePreset(null); setCreateBrandId(null); }}
        onCreated={() => { const fromAlbum = !!createPreset?.album; setCreateOpen(false); setCreatePreset(null); setCreateBrandId(null); reload(); if (fromAlbum) waitingAlbums.reload(); }} preset={createPreset}
        brands={brands} campaigns={campaigns}
        defaultBrandId={createBrandId ?? (brandFilter === "all" ? null : brandFilter)} defaultDate={createDate} pushToast={pushToast} />
      {queueOpen && (
        <PublishQueueModal canEdit={can("tasks.edit" as never)} onClose={() => setQueueOpen(false)} pushToast={pushToast}
          brandName={(id) => brands.find((b) => b.id === id)?.name ?? ""}
          onOpenContent={(id) => { setQueueOpen(false); setDetail({ kind: "content", id }); }} />
      )}
      {massPhotos && (
        <MassPlanModal open onClose={() => setMassPhotos(null)} brands={brands} platforms={platforms} pset={pset} items={items}
          defaultBrandId={brandFilter === "all" ? null : brandFilter} defaultMonth={ym} onCreated={reload}
          startFromPhotos photoFiles={massPhotos.files} photoDate={massPhotos.date} />
      )}
      {massOpen && (
        <MassPlanModal open onClose={() => { setMassOpen(false); setMassInit(null); }} brands={brands} platforms={platforms} pset={pset} items={items} initial={massInit}
          defaultBrandId={massInit?.brandId ?? (brandFilter === "all" ? null : brandFilter)} defaultMonth={ym} onCreated={reload} />
      )}
      {planModal && (
        <PlanModal open onClose={() => setPlanModal(null)} item={planModal.item} defaultDate={planModal.date} view={!!planModal.view}
          defaultBrandId={brandFilter === "all" ? null : brandFilter} brands={brands} platforms={platforms} targets={targetsFor}
          onSaved={onPlanSaved} onDelete={canDelPlan ? (id) => { setPlanModal(null); void planActions.remove([id], planModal.item?.plan_state === "proposal" ? "proposal" : "plan"); } : undefined} />
      )}
      {jobTypesOpen && <ManageJobTypesModal open onClose={() => setJobTypesOpen(false)} />}
      {recurOpen && (
        <ERPModal open onClose={() => setRecurOpen(false)} size="xl" title={t("เทมเพลตประจำ", "Recurring templates")}>
          <p className="mb-3 text-xs text-slate-500">{t("ตั้งรอบโพสต์ประจำ (ทุกวัน · ทุกสัปดาห์ · ทุก 2 สัปดาห์ · ทุกเดือน · ทุก N วัน) — รอบจะขึ้นในปฏิทินเป็นการ์ดส้ม กดการ์ด = เปลี่ยนเป็นโพสต์จริง / สร้างงาน / ข้าม", "Set recurring posts — rounds show on the calendar as orange cards; click one to make it real, create a task or skip")}</p>
          <RecurringPlanPanel embedded canCreate={canPlan} canEdit={canEditPlan} platforms={platforms.map((p) => ({ key: p.value, label: p.label }))}
            onChanged={() => { void occSWR.revalidate(true); void itemsSWR.revalidate(true); }} />
        </ERPModal>
      )}
      {ideasOpen && (
        <AiIdeasModal open onClose={() => setIdeasOpen(false)} ym={ym} brandId={brandFilter === "all" ? null : brandFilter}
          brandName={brandFilter === "all" ? null : brands.find((b) => b.id === brandFilter)?.name ?? null}
          platforms={platforms.map((p) => ({ code: p.value, label: p.label }))} targets={brandFilter === "all" ? [] : targetsFor(brandFilter, ym)}
          proposals={proposals} canEdit={canEditPlan} canDelete={canDelPlan}
          onCreated={(n) => { void proposalsSWR.revalidate(true); toast.success(t(`AI เสนอ ${n} ไอเดีย — การ์ดชมพูในปฏิทิน`, `AI proposed ${n} ideas — pink cards on the calendar`)); }}
          onAccept={(ids, asReal) => void planActions.acceptProposals(ids, asReal)} onReject={(ids) => void planActions.remove(ids, "proposal")}
          onOpen={(id) => { setIdeasOpen(false); viewPlan(id); }} />
      )}
      {ctx.element}
      <CreateTaskModal open={taskCreateOpen} onClose={() => setTaskCreateOpen(false)} onCreated={() => { setTaskCreateOpen(false); void tasksSWR.revalidate(true); }} pushToast={pushToast} />

      {styleBrandId && (() => {
        const b = brands.find((x) => x.id === styleBrandId);
        return b ? (
          <BrandStyleModal brand={b} current={styleMap[styleBrandId] ?? null} onClose={() => setStyleBrandId(null)}
            onSaved={(s) => {
              const rest = (stylesSWR.data ?? []).filter((x) => x.brand_id !== s.brand_id);
              stylesSWR.mutate((s.accent_color || s.bg_image_key) ? [...rest, s] : rest);
              setStyleBrandId(null);
            }} pushToast={pushToast} />
        ) : null;
      })()}

    </StandaloneShell>
  );
}
