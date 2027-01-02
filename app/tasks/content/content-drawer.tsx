"use client";
// Drawer แก้คอนเทนต์ (ของกลางในโมดูล — เปิดจากหน้าคอนเทนต์ / ปฏิทิน / งาน / แคมเปญ) · แยกจาก content.tsx — Y1
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mutateSWR, invalidateSWR } from "@/lib/swr-lite";
import { renderCaption, type ShopChannel } from "@/lib/caption-template";
import { ERPModal, ConfirmDialog, DrawerShell } from "@/components/modal";
import { ERPInput, ERPDateTime24 } from "@/components/form";
import { SkuPicker, ParentSkuPicker } from "@/components/pickers";
import type { SkuPickerValue, ParentSkuPickerValue, UserPickerValue } from "@/components/pickers";
import { ImageLightbox } from "@/components/image-lightbox";
import { r2ImageUrl } from "@/lib/r2-image";
import { runBackgroundTask } from "@/lib/background-tasks";
import { Icon } from "@/components/icon";
import { uploadFileToDrive } from "@/lib/drive-chunk-upload";
import { getContentDriveInfo, startContentDriveUpload, finishContentDriveUpload, driveFileViewUrl, driveFileDownloadUrl, type ContentDriveInfo } from "../data";
import { getContent, createContent, updateContent, deleteContent, restoreContent, getTask, listSubtasks, getCaptionTemplates, getParentSkuChildren, type ParentSkuChild, getRecommendedTimes, suggestPostSlot, type RecommendedTimes, listContentAttachments, addContentAttachment, deleteContentAttachment, getPlatformSettings, savePlatformSettings, getLinkPreview, PLATFORM_SETTINGS_SWR_KEY, getMetaStatus, publishToPlatform, igFinalize, type MetaConnStatus, type PostMediaRef, getCaptionConfig, defaultHashtags, resolvePrompt, resolveBrandFromProduct, type ContentItem, type ContentDetail, type ContentCaption, type ContentStatus, type BrandOption, type CaptionTemplate, type CaptionConfig, type ContentAttachment, type PlatformSettings, type DriveFileRef, listPublishJobs, queuePublishJobs, PUBLISH_JOBS_SWR_KEY, type PublishJob, type PublishJobInput } from "../data";
import { useCreativeOptions, platformLabel, platformMeta } from "../use-options";
import { PlatformChip } from "../platform-chip";
import { PostConfirmModal, loadPostFit, type PostImage } from "./post-confirm-modal";
import { AddPathForm, isLocalPath, type PathItem } from "@/components/copy-path-button";
import { buildCaptionVars, captionsForDetail, assembleCaption, loadTplLinks } from "./caption-assemble";
import { extractUrls, SHORT_LINK_DISPLAY } from "@/lib/short-links";
import { useAutoShortLinks, useShortLinkMap } from "@/lib/short-links-client";
import { PublishQueueBox, QueueAllModal, type QueuePlatformOption } from "./publish-queue";
import { PostReadinessBox } from "@/components/post-readiness-box";
import { StoryPostModal } from "./story-post-modal";
import { useStoryChips } from "./story-chips";
import { RecordHistoryInline } from "@/components/activity-feed/record-history-drawer";
import { PostSlotRow } from "./post-slot-row";
import { LineBroadcastModal } from "./line-broadcast-modal";
import type { FitSpec } from "@/lib/social-publish/fit";
import { CopyButton } from "@/components/copy-button";
import { apiFetch } from "@/lib/api";
import { isStorefrontPlan } from "@/lib/storefront-plan";
import { PlanUsedBadge } from "@/components/storefront-designer/plan-used-badge";
import { useAuth } from "@/components/auth";
import { useMediaQuery } from "@/lib/use-media-query";
import { useDrawerResize } from "@/lib/use-drawer-resize";
import { pushDrawerHistory, type DrawerHistoryHandle } from "@/lib/drawer-history";
import { useDragReorder, moveItem } from "@/components/sortable-list";
import { getBrandPlatforms } from "./brand-platforms-modal";
import { ExtraProductsEditor, extrasFromDetail, extraToPayload, childToSkuValue, skuValueToChild, toggleChildSelection, type ExtraProduct } from "./content-products-editor";
import { useDrawerTheme, DrawerThemeButton, drawerZoom, isHidden, densityCls, densityPad, densityGap, drawerBgStyle, orderedKeys, accentCss, btnBg, isCollapsed, toggleCollapsedList } from "../drawer-theme";
import dynamic from "next/dynamic";
import { useT } from "@/components/i18n";
import { type ToastVariant, useToast } from "@/components/toast";
import { InfoHint } from "@/components/info-hint";
import { ScrollTabs } from "@/components/scroll-tabs";
import { MediaPlatformCheck } from "./media-platform-check";
import { uploadPreparedImage } from "@/components/image-attach";
const ImageEditor = dynamic(() => import("@/components/image-editor").then((m) => m.ImageEditor), { ssr: false });
import { subStatusDot, subStatusLabel } from "../subtask-status";
import { BrandSelect } from "@/components/brand-select";
import { BrandChip, BrandChangeModal, BrandMismatchBar, type BrandChangeResult } from "./content-brand-change";
import { updateContentAlbum } from "@/components/asset-library/contents/api";
import { RowMenu, CSection } from "./content-ui";
import { HashtagLibraryModal, RecommendedTimesModal, PlatformSettingsModal, CaptionTemplateSettings, CaptionConfigModal } from "./content-settings-modals";
import { CaptionToolbar, CaptionCard, PullCaptionModal } from "./caption-card";
import { AiCaptionStudio } from "./ai-caption-studio";
import { ContentAttachments } from "./content-attachments";
import { useContentAlbumSync } from "./content-album-sync";
import { ContentBriefCard } from "./content-brief";
import { ShopLinkChips, useShopLinks } from "./shop-link-chips";
import { LINK_ORDER, LINK_LABEL } from "@/lib/caption-links";
import { postPageTarget } from "@/lib/platform-post-pages";
import { isContentTrialOn } from "../content-calendar/trial/gate";
import { AddToPlanModal } from "@/components/team-plan/add-to-plan";
import { PlanLinkedBadge } from "@/components/team-plan/linked-badge";
import { useCaptionDraft } from "./caption-draft-panel";
import { useFileDrop, FileDropHint, filePathOf } from "@/components/file-drop";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { typeFromName } from "@/lib/media-upload-limits";
import { resolveDriveLink } from "../data";


// drawer สินค้ากลาง (ของกลาง) — เปิดดู Parent SKU จากในคอนเทนต์ · dynamic กัน import วน
export const MasterRecordDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

// ============================================================
// Content detail drawer — caption หลายแพลตฟอร์ม + คลัง hashtag + ลิงก์
// ============================================================
// หมายเหตุ: export ไว้เพราะ tasks/campaigns ฝังใช้ (.next/types route-export warning 1 จุด — ไม่กระทบ build)
type DrawerTab = "overview" | "media" | "product" | "caption" | "history";

export function ContentDrawer({ contentId, brands, onClose, onChanged, onDelete, onDeleted, pushToast, autoPost, autoStory }: {
  contentId: string; brands: BrandOption[];
  /** เปิดป๊อปยืนยันโพสต์ให้เลยตอนโหลดเสร็จ (ลิงก์จากผู้ช่วยเสียง/LINE/Claude ?post=facebook,instagram&at=YYYY-MM-DDTHH:mm) · คนกดโพสต์/ตั้งคิวเอง */
  autoPost?: { platforms: string[]; at?: string | null } | null;
  autoStory?: boolean;   // ลิงก์ ?story=1 (เตือน Story แบบกดเอง) → เปิดป๊อป Story ให้
  onClose: () => void; onChanged: () => void; onDelete?: (c: ContentItem) => void;
  onDeleted?: (contentId: string) => void;   // ลบสำเร็จแล้ว → ให้ผู้เรียกจัดการต่อ (เช่น เอาการ์ดออกจากกระดาน)
  pushToast: (type: ToastVariant, m: string) => void;
}) {
  const t = useT();
  const { platforms } = useCreativeOptions();
  const [d, setD] = useState<ContentDetail | null>(null);
  const [titleEdit, setTitleEdit] = useState<string | null>(null);   // ดับเบิลคลิกหัว drawer = แก้ชื่อ (null = ไม่ได้แก้อยู่)
  const { can } = useAuth();
  const canAiCaption = can("ai.caption") || isContentTrialOn();   // สิทธิ์กดปุ่มให้ AI เขียนแคปชั่น (มีค่าใช้จ่าย)
  const [caps, setCaps] = useState<ContentCaption[]>([]);
  const [touchedCaps, setTouchedCaps] = useState<Set<string>>(new Set());   // ช่องที่ผู้ใช้ "แก้เอง" (platform|caption / platform|hashtags)
  const [pullTo, setPullTo] = useState<string | null>(null);                // ป๊อป "ดึงแคปชั่นจากแพลตฟอร์มอื่น" — แพลตฟอร์มปลายทาง
  const [applyFrom, setApplyFrom] = useState<string | null>(null);          // ป๊อป "ใช้ทั้งหมด" — แพลตฟอร์มต้นทาง
  const [links, setLinks] = useState<{ platform: string; url: string; off?: boolean; on?: boolean }[]>([]);   // ลิงก์ที่พิมพ์เอง + เปิด/ปิดรายร้าน (lib/caption-links)
  const [status, setStatus] = useState<ContentStatus>("draft");
  const [scheduledAt, setScheduledAt] = useState("");
  const [publishedUrl, setPublishedUrl] = useState("");
  // สถานะ/ลิงก์การโพสต์ต่อแพลตฟอร์ม (บันทึกทันทีที่กด — ไม่ต้องรอปุ่มบันทึก)
  const [storyOpen, setStoryOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");   // แท็บซ้าย (จอกว้าง) — เปิดที่ภาพรวมก่อนเสมอ
  const [pubOpen, setPubOpen] = useState(false);
  const toast = useToast();
  const [editImg, setEditImg] = useState<{ key: string; name: string } | null>(null);   // แต่งรูป (ครอป/เติมพื้น/ยางลบ) → บันทึกเป็นไฟล์ใหม่ เก็บต้นฉบับไว้   // ป๊อป "โพสต์ / ตั้งเวลา" (แทนกล่องตั้งเวลาเดิม)
  const [lineOpen, setLineOpen] = useState(false);   // ป๊อป "ร่าง LINE Broadcast"   // ป๊อป "ลง Story" (FB + IG)
  const [postStatus, setPostStatus] = useState<Record<string, string>>({});   // platform → 'posted' | 'skip' (ไม่มี = ยังไม่โพสต์)
  const [postedLinks, setPostedLinks] = useState<Record<string, string>>({});   // platform → ลิงก์โพสต์ที่ลงแล้ว
  const [platformFormats, setPlatformFormats] = useState<Record<string, string>>({});   // platform → รูปแบบโพสต์ (โพสต์เดี่ยว/อัลบั้ม/Reels/Story)
  const [platformImages, setPlatformImages] = useState<Record<string, string[]>>({});   // platform → รูป(r2 key)ที่เลือกไว้ต่อแพลตฟอร์ม (โชว์บนการ์ดย่อย + default ตอนโพสต์)
  const [metaStatus, setMetaStatus] = useState<MetaConnStatus>({});   // เชื่อมต่อ Facebook/IG ของแบรนด์นี้แล้วหรือยัง (กด "โพสต์เลย" ยิงจริงได้ไหม)
  const [posting, setPosting] = useState<string | null>(null);   // แพลตฟอร์มที่กำลังยิงโพสต์จริง
  const [jobs, setJobs] = useState<PublishJob[]>([]);             // 📤 คิวโพสต์อัตโนมัติของคอนเทนต์นี้
  const [queueAllOpen, setQueueAllOpen] = useState(false);
  const [postModal, setPostModal] = useState<{ platform: string; captionText: string; voice?: { also: boolean; at: string } } | null>(null);   // ป๊อปอัปยืนยันก่อนโพสต์
  const [assignees, setAssignees] = useState<UserPickerValue[]>([]);   // ผู้รับผิดชอบคอนเทนต์ (หลายคน m2m)
  const [saving, setSaving] = useState(false);
  // ปุ่มย้อนกลับ (เบราว์เซอร์/ปัดบนแท็บเล็ต) = ปิด "ชั้นบนสุด" ทีละชั้น — ใช้สแต็กกลาง lib/drawer-history ร่วมกับ MasterRecordDrawer
  // (เดิมใช้ useBackClose ที่ฟัง popstate แยกต่างหาก → เปิด drawer สินค้าซ้อนแล้วปิด = คอนเทนต์ปิดตามไปด้วย)
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;
  const histRef = useRef<DrawerHistoryHandle | null>(null);
  useEffect(() => { const h = pushDrawerHistory(() => onCloseRef.current()); histRef.current = h; return () => h.dispose(); }, []);
  const requestClose = useCallback(() => { if (histRef.current) histRef.current.requestClose(); else onCloseRef.current(); }, []);
  // แถวติ๊กแพลตฟอร์ม (ทุกตัวในระบบ) — ติ๊ก = ลงที่นี่ (มีการ์ดแคปชั่น) · บันทึกทันทีที่กด
  const [bpMap, setBpMap] = useState<Record<string, string[]>>({});   // แพลตฟอร์มประจำของแต่ละแบรนด์ (เรียงขึ้นก่อน + ปุ่มติ๊กตามแบรนด์)
  useEffect(() => { getBrandPlatforms().then((r) => setBpMap(r.map)).catch(() => {}); }, []);
  const [platRemoveAsk, setPlatRemoveAsk] = useState<string | null>(null);   // ถามก่อนเอาแพลตฟอร์มที่มีแคปชั่นแล้วออก
  const [platBusy, setPlatBusy] = useState(false);
  // ลบไฟล์ที่อัปเองจากคลังรูป (ยืนยันก่อน)
  const [delAtt, setDelAtt] = useState<{ id: string; label: string; drive?: boolean; album?: boolean } | null>(null);
  const [delDrive, setDelDrive] = useState(false);   // ลบแล้วย้ายต้นฉบับใน Drive ไปถังขยะด้วย (ค่าเริ่ม = เก็บไว้ — เจ้าของเลือก)
  // แม่แบบ + ส่วนลด
  const [templates, setTemplates] = useState<CaptionTemplate[]>([]);
  const [shopChannels, setShopChannels] = useState<ShopChannel[]>([]);
  const [discountValue, setDiscountValue] = useState<string>("");
  const [discountPct, setDiscountPct] = useState(false);
  const [tplSettingsOpen, setTplSettingsOpen] = useState(false);
  // แพลตฟอร์มที่กางอยู่ (แบบพับเก็บ) — เริ่มต้นกางตัวแรกที่ยังไม่ได้โพสต์
  const [aiAllBusy] = useState(false);   // (ป๊อป AI ใหม่จัดการสถานะเอง — คงไว้ให้ปุ่ม/การ์ดเดิม)
  const [aiModal, setAiModal] = useState<{ platforms: string[] } | null>(null);
  // ปุ่มบนหัวคอลัมน์แคปชั่นที่ "โชว์" (สูงสุด 3) — จำรายคนที่ user_ui_prefs
  const [pinnedTools, setPinnedTools] = useState<string[]>(["ai", "expand", "copy_prompt"]);
  useEffect(() => {
    apiFetch("/api/user-prefs?key=content_caption_toolbar").then((r) => r.json()).then((j) => {
      const v = (j?.value as { pinned?: unknown } | undefined)?.pinned;
      if (Array.isArray(v) && v.length) setPinnedTools(v.filter((x): x is string => typeof x === "string").slice(0, 3));
    }).catch(() => { /* ไม่ขึ้นก็ใช้ค่าเริ่มต้น */ });
  }, []);
  const savePinnedTools = (keys: string[]) => {
    setPinnedTools(keys);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "content_caption_toolbar", value: { pinned: keys } }) }).catch(() => { /* ไม่เป็นไร */ });
  };   // ป๊อป AI (ทั้งหมด / ช่องเดียว)
  const [openPlats, setOpenPlats] = useState<Set<string>>(new Set());
  const [capTab, setCapTab] = useState<string | null>(null);   // แท็บแคปชั่น (จอกว้าง): แพลตฟอร์มที่เปิดดูอยู่ · null = อันแรก
  const [openInit, setOpenInit] = useState(false);
  useEffect(() => {
    if (openInit || caps.length === 0) return;
    const first = caps.find((c) => !["posted", "skip", "scheduled"].includes(postStatus[c.platform] ?? "todo")) ?? caps[0];
    setOpenPlats(new Set(first ? [first.platform] : []));
    setOpenInit(true);
  }, [caps, postStatus, openInit]);
  const togglePlat = (k: string) => setOpenPlats((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const [psOpen, setPsOpen] = useState(false);   // โมดอลตั้งค่าแพลตฟอร์ม
  const [capCfg, setCapCfg] = useState<CaptionConfig>({});   // พรอมต์ + แฮชแท็กเริ่มต้น
  const [cfgOpen, setCfgOpen] = useState(false);   // โมดอลตั้งค่าพรอมต์/แฮชแท็ก
  const [hashOpen, setHashOpen] = useState(false);   // โมดอลจัดการคลังแฮชแท็ก
  // แบรนด์ของคอนเทนต์ — ดึงจากสินค้าอัตโนมัติ (เมื่อยังว่าง) แต่แก้เองได้
  const [brandId, setBrandId] = useState<string | null>(null);
  const [brandTouched, setBrandTouched] = useState(false);   // ผู้ใช้เลือกแบรนด์เอง → ไม่ให้ auto-fill ทับ
  // สินค้า: SKU เดี่ยว + Parent SKU + สีที่มี
  const [sku, setSku] = useState<SkuPickerValue | null>(null);
  const [parent, setParent] = useState<ParentSkuPickerValue | null>(null);
  const [children, setChildren] = useState<ParentSkuChild[]>([]);   // ลูก SKU ของ Parent (สี 2 ภาษา + ราคา)
  const [skuIds, setSkuIds] = useState<string[]>([]);   // เลือกหลายสี (ว่าง = ทุกสี · sku เดี่ยว = สีเดียว) — เก็บที่ erp_creative_content_products.sku_ids ของตัวหลัก
  const [extras, setExtras] = useState<ExtraProduct[]>([]);   // สินค้าเพิ่มเติมในโพสต์ (นอกจากตัวหลัก sku/parent) — erp_creative_content_products
  const [colorSource, setColorSource] = useState<"th" | "en">("th");   // {color} ใช้ไทย/อังกฤษ (จำต่อคอนเทนต์)
  const [priceSkuId, setPriceSkuId] = useState<string>("");   // เลือกราคาจาก SKU ลูกตัวไหน (Parent)
  const [recTimes, setRecTimes] = useState<RecommendedTimes>({});   // เวลาแนะนำการโพสต์ต่อวัน (จันทร์-อาทิตย์)
  const [recOpen, setRecOpen] = useState(false);   // โมดอลตั้งเวลาแนะนำ
  const [pullBusy, setPullBusy] = useState(false);
  const [openParentId, setOpenParentId] = useState<string | null>(null);   // เปิด drawer Parent SKU
  // แนบงาน (รูป/วิดีโอ/ลิงก์) + ตั้งค่าแพลตฟอร์มกลาง
  const [attachments, setAttachments] = useState<ContentAttachment[]>([]);
  const [pset, setPset] = useState<PlatformSettings>({});
  // รูป/ลิงก์ที่ "ส่งมาแล้ว" จากงานย่อยที่อนุมัติแล้ว (ของงานที่ผูกไว้) — ไว้หยิบไปโพสต์
  const [taskMedia, setTaskMedia] = useState<{ images: { key: string; label: string | null; status: string }[]; links: { label: string | null; url: string | null }[] }>({ images: [], links: [] });
  const [tmLb, setTmLb] = useState(-1);   // ดูรูปเต็มจอ (คลังรูปรวม)
  const [prodEdit, setProdEdit] = useState(false);   // การ์ดสินค้า: โหมดแก้ (ปกติโชว์สรุปสั้น ๆ)
  const [mediaAdd, setMediaAdd] = useState(false);   // การ์ดรูป: กางตัวเพิ่ม/จัดการไฟล์
  // แบ่ง 2 ฝั่ง ปรับขนาดได้ (ลากเส้นกลาง) — จำสัดส่วนใน localStorage
  // ลากขอบซ้ายปรับความกว้าง drawer (ของกลาง · จำค่าต่อเครื่อง · ดับเบิลคลิกหูจับ = กลับค่าเริ่มต้น)
  const { width: drawerW, startResize, resetWidth } = useDrawerResize("contentDrawerWidth", 1180, 640);
  const wideScreen = useMediaQuery("(min-width: 1024px)");
  const isWide = wideScreen && drawerW >= 900;   // จอกว้าง + drawer กว้างพอ → 2 ฝั่ง · แคบ (มือถือ/ลากให้แคบ) → เรียงบน-ล่าง
  const { theme: dth, update: dthUpdate } = useDrawerTheme("content");   // ธีม drawer คอนเทนต์ (ต่อคน)
  // 2026-11: ซ้าย = รายการงานที่ต้องการ (บรีฟ + Ref) + สินค้า · ขวา = ตั้งเวลา + รูป/วิดีโอ (งานจริง) + แพลตฟอร์ม + ลิงก์สินค้า
  const CONTENT_SECTIONS = [
    { key: "brief", label: t("รายการงานที่ต้องการ", "Work brief") },
    { key: "product", label: t("สินค้า", "Product") }, { key: "media", label: t("งานจริงที่ใช้ลง (รูป / วิดีโอ)", "Final media") }, { key: "links", label: t("ลิงก์สินค้า", "Links") },
  ];
  const cSecOrder = orderedKeys(dth, CONTENT_SECTIONS.map((s) => s.key));
  const cOrderOf = (k: string) => cSecOrder.indexOf(k);   // ลำดับส่วน (CSS order) ตามที่ผู้ใช้จัด
  const cLabelOf = (k: string) => CONTENT_SECTIONS.find((s) => s.key === k)?.label ?? k;
  const coll = (k: string) => isCollapsed(dth, k);
  const toggleColl = (k: string) => dthUpdate({ collapsed: toggleCollapsedList(dth, k) });
  const tmBadge = (s: string) => ({ label: subStatusLabel(s), cls: subStatusDot(s) });   // ป้ายสถานะงานย่อยบนรูป — ของกลาง
  const bodyRef = useRef<HTMLDivElement>(null);
  const leftPctRef = useRef(38);
  const [leftPct, setLeftPctState] = useState(38);
  const setLeftPct = useCallback((v: number) => { leftPctRef.current = v; setLeftPctState(v); }, []);
  const draggingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const detail = await getContent(contentId);
      setD(detail); setStatus(detail.status); setScheduledAt(detail.scheduled_at ? detail.scheduled_at.slice(0, 16) : ""); setPublishedUrl(detail.published_url ?? "");
      setPostStatus(detail.post_status ?? {}); setPostedLinks(detail.posted_links ?? {}); setPlatformImages(detail.platform_images ?? {}); setPlatformFormats(detail.platform_formats ?? {});
      setAssignees((detail.assignees && detail.assignees.length ? detail.assignees : (detail.assignee_id ? [{ id: detail.assignee_id, name: detail.assignee_label ?? "" }] : [])).map((a) => ({ id: a.id, name: a.name } as UserPickerValue)));
      // ลิงก์สินค้า: ของคอนเทนต์เอง · ยังไม่มี → เติมจากที่เก็บไว้ที่ Parent SKU (บันทึกครั้งหน้าจะเขียนกลับ Parent ด้วย)
      setLinks(Array.isArray(detail.product_links) && detail.product_links.length ? detail.product_links : (detail.parent_links ?? []));
      setDiscountValue(detail.discount_value != null ? String(detail.discount_value) : "");
      setDiscountPct(!!detail.discount_is_percent);
      setSku(detail.sku_id ? { id: detail.sku_id, code: detail.sku_code ?? "", name: detail.sku_name ?? detail.product_name ?? "", color: detail.sku_color, list_price: detail.sku_price, fake_price: detail.sku_fake_price ?? null } : null);
      setParent(detail.parent_sku_id ? { id: detail.parent_sku_id, code: detail.parent_sku_code ?? "", name: detail.parent_sku_name ?? "" } : null);
      setExtras(extrasFromDetail(detail.products));
      { const prim = (detail.products ?? []).find((p) => p.is_primary); setSkuIds(detail.sku_id ? [] : (prim?.sku_ids ?? [])); }
      setBrandId(detail.brand_id ?? null); setBrandTouched(false);
      setColorSource(detail.color_source === "en" ? "en" : "th");
      // เตรียม caption ให้ครบทุกแพลตฟอร์มของคอนเทนต์ — แพลตฟอร์มที่ยังไม่มีแคปชั่น เติมแฮชแท็กเริ่มต้นให้
      const cfg = await getCaptionConfig().catch(() => ({} as CaptionConfig));
      setCapCfg(cfg);
      setCaps(captionsForDetail(detail, cfg));
    } catch (e) { pushToast("error", (e as Error).message); }
  }, [contentId, pushToast]);
  useEffect(() => { load(); }, [load]);

  // โหลดไฟล์แนบ + ตั้งค่าแพลตฟอร์มกลาง
  const loadAttachments = useCallback(async () => { try { setAttachments(await listContentAttachments(contentId)); } catch { /* ว่าง */ } }, [contentId]);
  useEffect(() => { loadAttachments(); }, [loadAttachments]);
  const loadPset = useCallback(async () => { try { setPset(await getPlatformSettings()); } catch { /* ว่าง */ } }, []);
  useEffect(() => { loadPset(); }, [loadPset]);
  // เชื่อมต่อ Meta ของแบรนด์นี้ (รู้ว่าปุ่ม "โพสต์เลย" ยิง Facebook จริงได้ไหม)
  useEffect(() => { const b = brandId; if (!b) { setMetaStatus({}); return; } let live = true; getMetaStatus(b).then((s) => { if (live) setMetaStatus(s); }); return () => { live = false; }; }, [brandId]);

  // ดึงรูป/ลิงก์จากงานย่อยของงานที่ผูกไว้ — โชว์ทั้งที่ยังไม่อนุมัติ (มีป้ายสถานะกำกับ), ตัดซ้ำ
  const loadTaskMedia = useCallback(async () => {
    if (!d?.task_id) { setTaskMedia({ images: [], links: [] }); return; }
    try {
      const subs = await listSubtasks(d.task_id);
      const seen = new Set<string>();
      const images: { key: string; label: string | null; status: string }[] = [];
      const links: { label: string | null; url: string | null }[] = [];
      // เรียงให้ "อนุมัติแล้ว" ขึ้นก่อน แล้วค่อยที่เหลือ
      const ordered = [...subs].sort((a, b) => (a.status === "approved" ? 0 : 1) - (b.status === "approved" ? 0 : 1));
      for (const s of ordered) {
        for (const a of (s.attachments ?? [])) {
          if (a.kind === "image" && a.r2_key) { if (!seen.has(a.r2_key)) { seen.add(a.r2_key); images.push({ key: a.r2_key, label: s.title, status: s.status }); } }
          else if (a.kind !== "image" && a.url) {
            const lb = (a.label ?? "").trim();
            links.push({ label: lb && !["path", "video", "link"].includes(lb) && !isLocalPath(lb) ? `${s.title} · ${lb}` : lb === "video" ? `${s.title} · ${t("วิดีโอ", "video")}` : s.title, url: a.url });
          }
        }
        for (const arr of Object.values(s.image_sync_targets?.sku_images ?? {})) for (const k of (arr as string[])) { if (k && !seen.has(k)) { seen.add(k); images.push({ key: k, label: s.title, status: s.status }); } }
      }
      setTaskMedia({ images, links });
    } catch { /* ว่าง */ }
  }, [d?.task_id]);
  useEffect(() => { loadTaskMedia(); }, [loadTaskMedia]);

  // ก๊อปลิงก์รูป (URL เต็ม) ไปใช้ลงโพสต์
  const copyImageUrl = async (key: string) => {
    const rel = r2ImageUrl(key); if (!rel) return;
    const abs = typeof window !== "undefined" ? window.location.origin + rel : rel;
    try { await navigator.clipboard.writeText(abs); pushToast("success", t("ก๊อปลิงก์รูปแล้ว", "Image link copied")); }
    catch { pushToast("error", t("ก๊อปไม่สำเร็จ", "Copy failed")); }
  };

  // ปรับสัดส่วน 2 ฝั่งด้วยการลากเส้นแบ่ง
  useEffect(() => {
    try { const s = Number(localStorage.getItem("content_drawer_left_pct")); if (s >= 28 && s <= 60) setLeftPct(s); } catch { /* ไม่มีค่าเก็บไว้ */ }
    const move = (e: MouseEvent) => {
      if (!draggingRef.current || !bodyRef.current) return;
      const rect = bodyRef.current.getBoundingClientRect();
      const pct = Math.max(28, Math.min(60, ((e.clientX - rect.left) / rect.width) * 100));
      setLeftPct(pct);
    };
    const up = () => { if (!draggingRef.current) return; draggingRef.current = false; document.body.style.userSelect = ""; try { localStorage.setItem("content_drawer_left_pct", String(Math.round(leftPctRef.current))); } catch { /* noop */ } };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
    return () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
  }, [setLeftPct]);
  const startDrag = (e: React.MouseEvent) => { draggingRef.current = true; document.body.style.userSelect = "none"; e.preventDefault(); };

  // โหลดแม่แบบ + ช่องทางร้านของแบรนด์คอนเทนต์
  const loadTemplates = useCallback(async () => {
    try { const r = await getCaptionTemplates(brandId); setTemplates(r.templates); setShopChannels(r.shop_channels); } catch { /* ใช้ค่าว่าง */ }
  }, [brandId]);
  useEffect(() => { if (d) loadTemplates(); }, [d, loadTemplates]);

  const setCap = (platform: string, patch: Partial<ContentCaption>) => setCaps((cs) => cs.map((c) => c.platform === platform ? { ...c, ...patch } : c));
  // สถานะโพสต์ต่อแพลตฟอร์ม — เปลี่ยนแล้วบันทึกทันที (partial PATCH ไม่แตะแคปชั่น/ฟิลด์อื่น)
  const setPlatStatus = (platform: string, s: string) => {
    const next = { ...postStatus }; if (s === "todo") delete next[platform]; else next[platform] = s;
    setPostStatus(next);
    void updateContent(contentId, { post_status: next }).catch((e) => pushToast("error", (e as Error).message));
  };
  const setPlatPostedUrl = (platform: string, url: string) =>
    setPostedLinks((prev) => { const n = { ...prev }; if (url.trim()) n[platform] = url; else delete n[platform]; return n; });
  const persistPostedLinks = () => void updateContent(contentId, { posted_links: postedLinks }).catch((e) => pushToast("error", (e as Error).message));
  // เลือก/ยกเลิกรูปต่อแพลตฟอร์ม — เปลี่ยนแล้วบันทึกทันที (ไม่แตะแคปชั่น) · รูปที่เลือกไปโชว์บนการ์ดย่อย + เป็น default ตอนโพสต์
  const allPostKeysRef = useRef<string[]>([]);
  const togglePlatformImage = (platform: string, key: string) => {
    setPlatformImages((prev) => {
      const cur = prev[platform]?.length ? prev[platform] : allPostKeysRef.current;   // ยังไม่เคยเลือก = ทั้งหมด
      const arr = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
      const next = { ...prev }; if (arr.length) next[platform] = arr; else delete next[platform];
      void updateContent(contentId, { platform_images: next }).catch((e) => pushToast("error", (e as Error).message));
      return next;
    });
  };
  // ตั้งรูปที่เลือกให้เป็น "รูปใหญ่" (ย้ายไปหน้าสุด · [0]=รูปใหญ่บนการ์ดย่อย) — บันทึกทันที
  const setPlatformMainImage = (platform: string, key: string) => {
    setPlatformImages((prev) => {
      const cur = prev[platform]?.length ? prev[platform] : allPostKeysRef.current; if (!cur.includes(key) || cur[0] === key) return prev;
      const next = { ...prev, [platform]: [key, ...cur.filter((k) => k !== key)] };
      void updateContent(contentId, { platform_images: next }).catch((e) => pushToast("error", (e as Error).message));
      return next;
    });
  };
  // media ที่เลือกลงโพสต์ได้ (รูป/วิดีโอแนบ + รูปจากงาน · ตัดซ้ำ) + ชนิดต่อ key
  // ลิงก์สินค้าบนร้าน (Shopee/Lazada/TikTok/LINE/เว็บ) — ชิปในการ์ดสินค้า + {link} ในแคปชั่นเติมทุกร้านที่ลงขายให้เอง (พิมพ์เองใช้ก่อน · ปิดรายร้านได้ · เจ้าของสั่ง 2026-11-29)
  const shopLinks = useShopLinks(parent?.id ?? sku?.parent_sku_id ?? null, brandId);
  // ค่าเริ่มของแม่แบบ: ร้านไหนโชว์ใน {link} (ตั้งในตัวแก้แม่แบบ)
  const [linkTpl, setLinkTpl] = useState<Record<string, Record<string, string[]>>>({});
  useEffect(() => { void loadTplLinks().then(setLinkTpl); }, []);
  const postImages: PostImage[] = (() => {
    const seen = new Set<string>(); const out: PostImage[] = [];
    // รูปที่อัปเอง: r2_key = รูปย่อ (โชว์เร็ว) · original = ต้นฉบับเต็มบน Drive (ถ้าระบบส่งขึ้นแล้ว) — ตอนโพสต์ใช้ต้นฉบับได้
    for (const a of attachments) if ((a.kind === "image" || a.kind === "video") && a.r2_key && !seen.has(a.r2_key)) { seen.add(a.r2_key); out.push({ key: a.r2_key, label: a.label ?? a.file_name ?? null, type: a.kind === "video" ? "video" : "image", ...(a.kind === "image" && a.drive_file_id ? { original: `drive:${a.drive_file_id}` } : {}) }); }
    // รูป/วิดีโอที่อยู่บน Google Drive (ไม่มีไฟล์ในระบบ) — คีย์เป็น drive:<fileId>
    for (const a of attachments) if ((a.kind === "image" || a.kind === "video") && !a.r2_key && (a.url ?? "").startsWith("drive:") && !seen.has(a.url as string)) { seen.add(a.url as string); out.push({ key: a.url as string, label: a.label ?? a.file_name ?? null, type: a.kind === "video" ? "video" : "image" }); }
    for (const im of taskMedia.images) if (im.key && !seen.has(im.key)) { seen.add(im.key); out.push({ key: im.key, label: im.label ?? null, type: "image" }); }
    return out;
  })();
  // ลำดับรูปในคลัง (ลากสลับ) — เก็บใน platform_images ภายใต้คีย์พิเศษ "_order" (ไม่ใช่รหัสแพลตฟอร์ม ตัวอ่านรายแพลตฟอร์มไม่เห็น) → ไม่ต้องเพิ่มคอลัมน์
  const mediaOrder = (platformImages._order as string[] | undefined) ?? [];
  if (mediaOrder.length) postImages.sort((a, b) => { const ia = mediaOrder.indexOf(a.key), ib = mediaOrder.indexOf(b.key); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
  const reorderMedia = (from: number, to: number) => {
    const keys = moveItem(postImages.map((m) => m.key), from, to);
    setPlatformImages((prev) => { const next = { ...prev, _order: keys }; void updateContent(contentId, { platform_images: next }).catch((e) => pushToast("error", (e as Error).message)); return next; });
  };
  const mediaDrag = useDragReorder(reorderMedia);
  // 📚 ซิงก์รูปโพสต์ ↔ อัลบั้ม Contents (เลือกจากอัลบั้ม · รูปที่อัปเก็บเข้าอัลบั้ม · ป้าย "อัลบั้ม") — content-album-sync
  const albumSync = useContentAlbumSync({ contentId, albumId: d?.album_id ?? null, title: d?.title ?? "", brandId: d?.brand_id ?? null,
    existingKeys: postImages.map((m) => m.key), reloadPost: load, reloadAttachments: loadAttachments, pushToast });
  const platformImageEntries = Object.entries(platformImages).filter(([k]) => k !== "_order");   // ใช้นับว่ารูปถูกเลือกกี่แพลตฟอร์ม
  const mediaTypeOf = (k: string): "image" | "video" => postImages.find((m) => m.key === k)?.type ?? "image";
  // รูปที่ใช้ต่อแพลตฟอร์ม: ยังไม่เคยเลือก = ทุกไฟล์ในงานจริง (เจ้าของสั่ง 2026-11-20 · รูปแรก = ปก) — การ์ด/ป๊อปโพสต์/ปุ่มโพสต์ใช้ค่าเดียวกัน
  const allPostKeys = postImages.map((m) => m.key);
  allPostKeysRef.current = allPostKeys;
  const selectedFor = (p: string): string[] => (platformImages[p]?.length ? platformImages[p] : allPostKeys);
  const contentImageKeys = attachments.filter((a) => a.kind === "image" && (a.r2_key || (a.url ?? "").startsWith("drive:"))).map((a) => (a.r2_key || a.url) as string);

  // ยิงโพสต์จริง (Facebook/Instagram) จากป๊อปยืนยัน · รูป/วิดีโอ/อัลบั้ม + ตั้งเวลา(FB) · IG Reels = ตามเช็กสถานะ
  // ยิงโพสต์จริง = งานเบื้องหลัง (ของกลาง lib/background-tasks · เจ้าของสั่ง 2026-11-29): ป๊อปปิดทันที · กล่องมุมขวาล่างบอกขั้น + เวลา
  //   ส่งไปเซิร์ฟเวอร์เป็นก้อนเดียว (ไม่รู้ % จริง) → ขั้น 1 เตรียมรูป → ขั้น 2 ส่งขึ้นแพลตฟอร์ม (เลื่อนตามเวลา) → IG Reels มีขั้นรอประมวลผล
  //   เสร็จ = ปุ่ม "เปิดโพสต์" + การ์ดเปลี่ยนสถานะเอง · พลาด = กล่องค้าง + เหตุผล + ปุ่ม "ลองใหม่" · ปิดแท็บระหว่างส่ง = เตือนก่อน (host)
  const [publishing, setPublishing] = useState<string[]>([]);
  const runPublish = (platform: string, captionText: string, selectedKeys: string[], scheduledUnix: number | null, fmtOverride?: string, fit?: FitSpec | null, useOriginal = true) => {
    const label = platform === "facebook" ? "Facebook" : "Instagram";
    // เลือกวิดีโอ → โพสต์เป็นวิดีโอ (ตัวแรก) · ไม่งั้น = รูปทั้งหมด (+ ค่าปรับขอบ + ต้นฉบับ Drive ที่เลือกในป๊อป)
    const media = toPostMedia(selectedKeys, fit, useOriginal);
    const fmt = fmtOverride ?? platformFormats[platform];
    const isVideo = media[0]?.type === "video";
    const who = d?.parent_sku_code ?? d?.sku_code ?? d?.title ?? "";
    setPublishing((p) => [...p, platform]);
    runBackgroundTask({
      label: t(`โพสต์ขึ้น ${label}${who ? ` · ${who}` : ""}`, `Post to ${label}${who ? ` · ${who}` : ""}`),
      icon: "i:send", total: 3, showElapsed: true, keepOnError: true,
      errorAction: { label: t("ลองใหม่", "Try again"), run: () => runPublish(platform, captionText, selectedKeys, scheduledUnix, fmtOverride, fit, useOriginal) },
      run: async (report) => {
        report(1, 3, isVideo ? t("เตรียมวิดีโอ", "Preparing video") : t(`เตรียมรูป ${media.length} รูป`, `Preparing ${media.length} image(s)`));
        const stepTimer = setTimeout(() => report(2, 3, t(`ส่งขึ้น ${label}`, `Sending to ${label}`)), 3000);
        try {
          const res = await publishToPlatform(contentId, platform, captionText, media, scheduledUnix ?? undefined, fmt);
          clearTimeout(stepTimer);
          if (res.processing && res.creationId) {
            // IG Reels: ตามเช็กสถานะจนพร้อม (สูงสุด ~2.5 นาที) — ในกล่องเดียวกัน
            const cid = res.creationId;
            for (let i = 0; i < 30; i++) {
              report(3, 3, t("Instagram กำลังประมวลผลวิดีโอ", "Instagram is processing the video"));
              await new Promise((r) => setTimeout(r, 5000));
              const f = await igFinalize(contentId, cid);
              if (f.url) {
                const url = f.url as string;
                setPostStatus((p) => ({ ...p, [platform]: "posted" })); setPostedLinks((p) => ({ ...p, [platform]: url }));
                return { ok: 1, message: t("โพสต์ Reels ขึ้น Instagram แล้ว", "Reel posted to Instagram"), action: { label: t("เปิดโพสต์", "Open post"), run: () => window.open(url, "_blank", "noopener,noreferrer") } };
              }
            }
            return { ok: 1, message: t("วิดีโอยังประมวลผลอยู่ — IG จะโพสต์ให้เมื่อพร้อม (เช็กที่ IG ภายหลัง)", "Still processing — IG will post it once ready") };
          }
          setPostStatus((prev) => ({ ...prev, [platform]: res.scheduled ? "scheduled" : "posted" }));
          setPostedLinks((prev) => ({ ...prev, [platform]: res.url }));
          return {
            ok: 1,
            message: res.scheduled ? t(`ตั้งเวลาโพสต์บน ${label} แล้ว`, `Scheduled on ${label}`) : t(`โพสต์ขึ้น ${label} แล้ว`, `Posted to ${label}`),
            action: res.url ? { label: t("เปิดโพสต์", "Open post"), run: () => window.open(res.url, "_blank", "noopener,noreferrer") } : undefined,
          };
        } finally {
          clearTimeout(stepTimer);
          setPublishing((p) => { const i = p.indexOf(platform); return i < 0 ? p : [...p.slice(0, i), ...p.slice(i + 1)]; });
        }
      },
    });
  };
  // โพสต์แพลตฟอร์มคู่ (FB ↔ IG) พร้อมกันจากป๊อปเดียว: รูปชุดเดียวกัน · แคปชั่น/รูปแบบของการ์ดแพลตฟอร์มนั้น · IG ใช้ค่าปรับขอบล่าสุด
  const otherPlatform = (p: string) => (p === "facebook" ? "instagram" : p === "instagram" ? "facebook" : null);
  const alsoBlocked = (p: string): string | null => {
    if (!caps.some((c) => c.platform === p)) return t("โพสต์นี้ยังไม่มีการ์ดแคปชั่นของแพลตฟอร์มนี้", "No caption card for this platform");
    if (!autoConnected(p)) return t("แบรนด์นี้ยังไม่ได้เชื่อมต่อ", "Not connected for this brand");
    if (!(latestCaptions[p] ?? "").trim()) return t("แคปชั่นของแพลตฟอร์มนี้ยังว่าง", "This platform's caption is empty");
    return null;
  };
  const alsoFit = (p: string): FitSpec | null => (p === "instagram" ? loadPostFit("instagram") : null);
  // โหมดมือ (ยังไม่เชื่อม): คัดลอกแคปชั่น + เปิดหน้าโพสต์ให้
  // X (Twitter): ใช้ web intent เติมข้อความให้เลย (ฟรี ไม่ใช้ API) → พี่แค่แนบรูป+โพสต์
  const manualPost = (platform: string, captionText: string) => {
    navigator.clipboard.writeText(captionText).catch(() => {});
    if (platform === "x") {
      window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(captionText)}`, "_blank", "noopener,noreferrer");
      pushToast("success", t("เปิด X พร้อมเติมข้อความแล้ว — แนบรูปแล้วโพสต์ได้เลย", "Opened X with text prefilled — attach images & post"));
      setPostModal(null); return;
    }
    const u = postPageTarget({ platform, setting: pset[platform], brandId })?.url ?? "";   // ลิงก์รายแบรนด์ → กลาง → หน้ามาตรฐานของแอป (lib/platform-post-pages)
    if (u) { window.open(u, "_blank", "noopener,noreferrer"); pushToast("success", t("คัดลอกแคปชั่น + เปิดหน้าโพสต์แล้ว", "Caption copied + post page opened")); }
    else pushToast("info", t("คัดลอกแคปชั่นแล้ว · ยังไม่ได้ตั้งลิงก์หน้าโพสต์ (⚙️ ตั้งค่าแพลตฟอร์ม)", "Caption copied · no post link set (⚙️ Platform settings)"));
    setPostModal(null);
  };
  // 📤 คิวโพสต์อัตโนมัติ (ระบบโพสต์ให้ตามเวลา — ของกลาง lib/social-publish/queue) · สื่อเลือกแบบเดียวกับ runPublish
  const loadJobs = useCallback(async () => { try { setJobs(await listPublishJobs(contentId)); } catch { /* ไม่มีคิว/โหลดไม่ได้ = กล่องว่าง */ } }, [contentId]);
  useEffect(() => { void loadJobs(); }, [loadJobs]);
  // keys = รูปที่เลือก (คีย์รูปย่อ) → สื่อที่จะส่ง: useOriginal = ใช้ต้นฉบับ Drive ถ้ามี (รูปย่อเป็นสำรองเผื่อต้นฉบับเปิดไม่ได้)
  const toPostMedia = (keys: string[], fit?: FitSpec | null, useOriginal = true): PostMediaRef[] => {
    const videoKey = keys.find((k) => mediaTypeOf(k) === "video");
    if (videoKey) return [{ key: videoKey, type: "video" }];
    return keys.map((k) => {
      const orig = useOriginal ? postImages.find((m) => m.key === k)?.original : undefined;
      return { key: orig ?? k, type: "image" as const, ...(fit ? { fit } : {}), ...(orig ? { fallback: k } : {}) };
    });
  };
  const queuePosts = async (items: PublishJobInput[]): Promise<boolean> => {
    setPosting("queue");
    try {
      await queuePublishJobs(contentId, items);
      setPostStatus((prev) => { const n = { ...prev }; for (const it of items) n[it.platform] = "scheduled"; return n; });
      await loadJobs(); invalidateSWR(PUBLISH_JOBS_SWR_KEY);
      pushToast("success", t(`ตั้งคิวแล้ว ${items.length} แพลตฟอร์ม — ระบบจะโพสต์ให้ตามเวลา ⏰`, `Queued ${items.length} platform(s) ⏰`));
      return true;
    } catch (e) { pushToast("error", (e as Error).message); return false; }
    finally { setPosting(null); }
  };
  const runQueue = async (platform: string, captionText: string, keys: string[], runAtLocal: string, fmt: string, fit?: FitSpec | null, useOriginal = true) => {
    const ok = await queuePosts([{ platform, format: fmt || null, caption_text: captionText, media: toPostMedia(keys, fit, useOriginal), run_at: new Date(runAtLocal).toISOString() }]);
    if (ok) setPostModal(null);
  };
  // ยิงอัตโนมัติได้ = เชื่อมแล้ว + Meta ยืนยันว่าการเชื่อมต่อยังใช้ได้ (problem = เช่น บัญชีที่กดเชื่อมติดด่านตรวจ → ปุ่มกลับเป็นโหมดมือ)
  const metaProblem = metaStatus.facebook?.problem ?? null;
  const autoConnected = (p: string) => !metaProblem && ((p === "facebook" && !!metaStatus.facebook?.connected) || (p === "instagram" && !!metaStatus.instagram?.connected));
  // "ใช้ทั้งหมด": เปิดป๊อปให้เลือกโหมด (ถ้าช่องต้นทางยังว่างก็ไม่ต้องเปิด)
  const openApplyAll = (fromPlatform: string) => {
    const src = caps.find((c) => c.platform === fromPlatform);
    if (!src || (!src.caption?.trim() && !src.hashtags?.trim())) { pushToast("info", t("ช่องนี้ยังว่าง — กรอกก่อนแล้วค่อยกด", "This field is empty — fill it first")); return; }
    setApplyFrom(fromPlatform);
  };
  // เอา caption/hashtags ของช่องต้นทางไปแพลตฟอร์มอื่นตามโหมด: empty=เฉพาะช่องว่าง · except_edited=ทุกอันยกเว้นที่แก้เอง · all=ทับหมด
  const applyCapToAll = (fromPlatform: string, mode: "empty" | "except_edited" | "all") => {
    const src = caps.find((c) => c.platform === fromPlatform);
    if (!src) return;
    setCaps((cs) => cs.map((c) => {
      if (c.platform === fromPlatform) return c;
      const next = { ...c };
      if (src.caption?.trim()) {
        const keep = mode === "empty" ? !!c.caption?.trim() : mode === "except_edited" ? touchedCaps.has(`${c.platform}|caption`) : false;
        if (!keep) next.caption = src.caption;
      }
      if (src.hashtags?.trim()) {
        const keep = mode === "empty" ? !!c.hashtags?.trim() : mode === "except_edited" ? touchedCaps.has(`${c.platform}|hashtags`) : false;
        if (!keep) next.hashtags = src.hashtags;
      }
      return next;
    }));
    pushToast("success", t("ใช้กับแพลตฟอร์มอื่นแล้ว", "Applied to other platforms"));
    setApplyFrom(null);
  };

  // ⇈ ดึงแคปชั่น/แฮชแท็กจากแพลตฟอร์มอื่นมาใส่ช่องนี้ (ทางกลับของ "ใช้แคปชั่นนี้กับแพลตฟอร์มอื่น") — เหมือนพิมพ์เอง: กดบันทึกตามปกติ
  const pullCaption = (toPlatform: string, fromPlatform: string, opts: { caption: boolean; hashtags: boolean }) => {
    const src = caps.find((c) => c.platform === fromPlatform); if (!src) return;
    const patch: Partial<ContentCaption> = {};
    if (opts.caption) patch.caption = src.caption ?? "";
    if (opts.hashtags) patch.hashtags = src.hashtags ?? "";
    setCap(toPlatform, patch);
    setTouchedCaps((st) => { const n = new Set(st); if (opts.caption) n.add(`${toPlatform}|caption`); if (opts.hashtags) n.add(`${toPlatform}|hashtags`); return n; });
    setOpenPlats((st) => new Set(st).add(toPlatform));   // กางแถวปลายทางให้เห็นผลทันที
    pushToast("success", t(`ดึงจาก ${platformLabel(fromPlatform)} มาใส่ ${platformLabel(toPlatform)} แล้ว — กดบันทึกเพื่อเก็บ`, `Pulled from ${platformLabel(fromPlatform)} into ${platformLabel(toPlatform)} — press Save to keep`));
    setPullTo(null);
  };

  // เลือก Parent SKU → ดึงสีของ SKU ลูกทั้งหมดมารวม
  useEffect(() => { if (!parent?.id) { setChildren([]); return; } let live = true; getParentSkuChildren(parent.id).then((cs) => { if (live) { setChildren(cs); setPriceSkuId((prev) => prev || cs[0]?.id || ""); } }).catch(() => {}); return () => { live = false; }; }, [parent?.id]);
  // รีเฟรชข้อมูลสินค้า (ราคา/สี/รูป) หลังแก้ใน drawer Parent/SKU — เจ้าของขอ: แก้ราคาหรือสีแล้ว หน้านี้ + ตัวอย่างแคปชั่นต้องเปลี่ยนตามทันที
  const reloadProduct = useCallback(async () => {
    try {
      if (parent?.id) {
        const cs = await getParentSkuChildren(parent.id);
        setChildren(cs);
        setSku((cur) => {
          if (!cur) return cur;
          const c = cs.find((x) => x.id === cur.id);
          return c ? { ...cur, code: c.code, name: c.name, color: c.color_th ?? c.color_en ?? cur.color, list_price: c.list_price, fake_price: c.fake_price, image_key: c.image_key ?? cur.image_key, image_url: c.image_key ? r2ImageUrl(c.image_key, 80) : cur.image_url } : cur;
        });
      } else if (sku?.id) {
        const j = await apiFetch(`/api/master-v2/skus-v2/${encodeURIComponent(sku.id)}`).then((r) => r.json());
        const row = (j?.data ?? null) as Record<string, unknown> | null;
        if (row) setSku((cur) => (cur ? { ...cur, list_price: row.list_price == null ? null : Number(row.list_price), fake_price: row.fake_price == null ? null : Number(row.fake_price), color: (row.color_th as string | null) ?? (row.color as string | null) ?? cur.color } : cur));
      }
    } catch { /* เงียบ — ข้อมูลเดิมยังอยู่ */ }
  }, [parent?.id, sku?.id]);

  // เลือกสินค้า → เดาแบรนด์ให้อัตโนมัติ (เฉพาะตอนยังไม่มีแบรนด์ + ผู้ใช้ยังไม่ได้เลือกเอง)
  useEffect(() => {
    if (brandTouched || brandId) return;
    const pid = parent?.id ?? null; const sid = sku?.id ?? null;
    if (!pid && !sid) return;
    let live = true;
    resolveBrandFromProduct({ parentSkuId: pid, skuId: sid }).then((bid) => { if (live && bid) setBrandId(bid); });
    return () => { live = false; };
  }, [parent?.id, sku?.id, brandTouched, brandId]);
  // แบรนด์ของสินค้าหลัก — ไว้เตือนเมื่อไม่ตรงกับแบรนด์โพสต์
  const [productBrandId, setProductBrandId] = useState<string | null>(null);
  useEffect(() => {
    const pid = parent?.id ?? null; const sid = sku?.id ?? null;
    setProductBrandId(null);
    if (!pid && !sid) return;
    let live = true;
    resolveBrandFromProduct({ parentSkuId: pid, skuId: sid }).then((bid) => { if (live) setProductBrandId(bid ?? null); }).catch(() => {});
    return () => { live = false; };
  }, [parent?.id, sku?.id]);
  // เปลี่ยนแบรนด์จากป้ายบนหัว (content-brand-change) — บันทึกทันทีหลังยืนยัน · ย้อนกลับได้จากแจ้งผล
  const [brandAsk, setBrandAsk] = useState<{ pick: string | null } | null>(null);
  const capsRef = useRef(caps); capsRef.current = caps;
  const changeBrand = async (r: BrandChangeResult) => {
    const oldBrand = brandId; const oldCaps = caps;
    const payload = (cs: ContentCaption[]) => cs.map((c) => ({ platform: c.platform, caption: c.caption, hashtags: c.hashtags, caption_type: c.caption_type ?? "short" }));
    const show = (id: string | null, cs: ContentCaption[] | null) => { setBrandTouched(true); setBrandId(id); setD((x) => (x ? { ...x, brand_id: id } : x)); if (cs) setCaps(cs); };
    const name = brands.find((b) => b.id === r.brandId)?.name ?? "";
    try { await updateContent(contentId, { brand_id: r.brandId, ...(r.captions ? { captions: payload(r.captions) } : {}) }); }
    catch (e) { pushToast("error", (e as Error).message); return; }
    show(r.brandId, r.captions); setBrandAsk(null); onChanged();
    let albumDone = false;
    if (r.album) {
      try { await updateContentAlbum(r.album.id, { brand_id: r.brandId }); albumDone = true; }
      catch (e) { pushToast("error", t(`เปลี่ยนแบรนด์โพสต์แล้ว แต่เปลี่ยนที่อัลบั้มไม่สำเร็จ: ${(e as Error).message}`, `Post brand changed, but the album failed: ${(e as Error).message}`)); }
    }
    toast.undo(t(`เปลี่ยนแบรนด์เป็น ${name} แล้ว`, `Brand changed to ${name}`), async () => {
      try {
        // คืนเฉพาะช่องที่ยังเป็นข้อความหลังเปลี่ยนแบรนด์ — ช่องที่แก้ต่อเองแล้วไม่ทับ
        const back = r.captions ? capsRef.current.map((c) => {
          const o = oldCaps.find((x) => x.platform === c.platform); const n = r.captions?.find((x) => x.platform === c.platform);
          return o && n ? { ...c, caption: c.caption === n.caption ? o.caption : c.caption, hashtags: c.hashtags === n.hashtags ? o.hashtags : c.hashtags } : c;
        }) : null;
        await updateContent(contentId, { brand_id: oldBrand, ...(back ? { captions: payload(back) } : {}) });
        show(oldBrand, back); onChanged();
        if (albumDone && r.album) await updateContentAlbum(r.album.id, { brand_id: r.album.brandId });
        pushToast("success", t("ย้อนกลับแล้ว", "Undone"));
      } catch (e) { pushToast("error", (e as Error).message); }
    });
  };
  useEffect(() => { getRecommendedTimes().then(setRecTimes).catch(() => {}); }, []);

  // ดึงสินค้า (SKU/Parent) จากงานที่ผูกไว้
  const pullFromTask = async () => {
    if (!d?.task_id) return;
    setPullBusy(true);
    try {
      const task = await getTask(d.task_id);
      const s = task.skus?.[0]; const p = task.parent_skus?.[0];
      if (s) setSku({ id: s.id, code: s.code ?? "", name: s.name ?? "", color: s.color ?? null, list_price: s.price ?? null });
      if (p) setParent({ id: p.id, code: p.code ?? "", name: p.name ?? "" });
      pushToast(s || p ? "success" : "info", s || p ? t("ดึงสินค้าจากงานแล้ว", "Pulled product from task") : t("งานนี้ยังไม่ได้ผูกสินค้า", "This task has no linked product"));
    } catch (e) { pushToast("error", (e as Error).message); }
    finally { setPullBusy(false); }
  };

  // ไฟล์แนบ: รูป (ย่อก่อนอัป) / วิดีโอสั้น (อัปตรง) / ลิงก์ (พรีวิว OG)
  // ── ต้นฉบับขึ้น Google Drive (เจ้าของเลือก 2026-11-02): รูป = รูปย่ออยู่ R2 + ต้นฉบับเต็มไป Drive · วิดีโอ = ไป Drive ที่เดียว (url drive:<id>)
  //    อัปทีละชิ้นเป็นงานเบื้องหลัง (กล่องมุมขวาล่าง) — ปิดป๊อปได้ระหว่างรอ · โฟลเดอร์: งานที่ผูก → ไม่งั้น แบรนด์ › Content › เลขโพสต์ (lib/content-drive)
  const [driveInfo, setDriveInfo] = useState<ContentDriveInfo | null>(null);
  const loadDriveInfo = useCallback(async () => { try { setDriveInfo(await getContentDriveInfo(contentId)); } catch { setDriveInfo(null); } }, [contentId]);
  useEffect(() => { void loadDriveInfo(); }, [loadDriveInfo, d?.task_id, d?.brand_id]);
  const sendOriginalToDrive = (file: File, opts: { attachmentId?: string; kind: "image" | "video" }) => {
    const mb = (n: number) => Math.round((n / 1048576) * 10) / 10;
    runBackgroundTask({
      label: t(`ต้นฉบับ → Drive: ${file.name}`, `Original → Drive: ${file.name}`), total: mb(file.size), unit: "MB",
      run: async (report) => {
        const { upload_url } = await startContentDriveUpload(contentId, { name: file.name, mime: file.type || "application/octet-stream", size: file.size });
        const fileId = await uploadFileToDrive(file, upload_url, (sent, total) => report(mb(sent), mb(total)));
        const finished = await finishContentDriveUpload(contentId, opts.kind === "video"
          ? { file_id: fileId, kind: "video", name: file.name, mime: file.type || "video/mp4", size: file.size }
          : { file_id: fileId, attachment_id: opts.attachmentId ?? null });
        if (opts.kind === "video") albumSync.afterUpload([finished?.id]);   // วิดีโอเพิ่งมีไฟล์แนบตอนอัปเสร็จ → เก็บเข้าอัลบั้มตอนนี้
        void loadAttachments(); void loadDriveInfo();
        return { ok: 1, message: opts.kind === "video" ? t("อัปวิดีโอขึ้น Drive แล้ว", "Video uploaded to Drive") : t("เก็บต้นฉบับใน Drive แล้ว", "Original saved to Drive") };
      },
    });
  };
  const onAttachImage = async (r: { r2_key: string; file_name: string; content_type: string; size_bytes: number }, original?: File) => {
    const att = await addContentAttachment(contentId, { kind: "image", r2_key: r.r2_key, file_name: r.file_name, content_type: r.content_type, size_bytes: r.size_bytes });
    await loadAttachments();
    albumSync.afterUpload([att.id]);
    if (original && driveInfo?.ok) sendOriginalToDrive(original, { attachmentId: att.id, kind: "image" });
  };
  const onDelAttachment = async (id: string, trashDrive = false) => { await deleteContentAttachment(contentId, id, { trashDrive }); await loadAttachments(); };
  const onUploadVideo = async (file: File) => {
    if (driveInfo?.ok) {   // ไป Drive ทั้งไฟล์ (ไม่จำกัด 25MB) — ไฟล์แนบสร้างให้ตอนอัปเสร็จ
      sendOriginalToDrive(file, { kind: "video" });
      pushToast("info", t("กำลังอัปวิดีโอขึ้น Drive — ดูความคืบหน้ามุมขวาล่าง ปิดป๊อปได้", "Uploading the video to Drive — see progress bottom-right"));
      return;
    }
    if (file.size > 25 * 1024 * 1024) { pushToast("error", t("วิดีโอเกิน 25MB — ตั้งโฟลเดอร์ Drive ของแบรนด์ก่อน หรือวางลิงก์ Google Drive แทน", "Video over 25MB — set the brand's Drive folder or paste a Drive link")); return; }
    const fd = new FormData(); fd.append("file", file); fd.append("folder", "creative-content");
    const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
    const j = await res.json().catch(() => ({ error: t("อัปโหลดไม่สำเร็จ", "Upload failed") }));
    if (j.error) { pushToast("error", j.error as string); return; }
    const vAtt = await addContentAttachment(contentId, { kind: "video", r2_key: j.r2_key as string, file_name: file.name, content_type: j.content_type as string, size_bytes: j.size as number });
    await loadAttachments();
    albumSync.afterUpload([vAtt.id]);
  };
  const onAddLink = async (url: string) => {
    const pv = await getLinkPreview(url);
    await addContentAttachment(contentId, { kind: "link", url: pv.url, label: pv.title, file_name: pv.image });
    await loadAttachments();
  };
  // 🎬 วิดีโอที่อยู่บน Google Drive — เก็บแค่ลิงก์ ไม่ก็อปไฟล์ลง R2 (คลิปใหญ่อยู่ที่ Drive ที่เดียว)
  const onAddDriveVideo = async (link: string) => {
    try {
      const j = await apiFetch("/api/drive-video/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      const dvAtt = await addContentAttachment(contentId, { kind: "video", url: `drive:${j.file_id}`, label: j.name || "Google Drive", file_name: j.name ?? null, content_type: j.mime_type ?? null, size_bytes: j.size ?? null });
      await loadAttachments();
      albumSync.afterUpload([dvAtt.id]);
      pushToast("success", t("เพิ่มวิดีโอจาก Drive แล้ว (ไม่ได้ก็อปไฟล์ลงระบบ)", "Added Drive video (no copy stored)"));
    } catch (e) { pushToast("error", (e as Error).message); }
  };

  // 🖼 รูปจาก Google Drive — เก็บแค่ drive:<fileId> (ไม่ก็อปลง R2) · ยิงโพสต์แล้วระบบดึงจาก Drive + แปลง JPEG ให้
  const onAddDriveImages = async (files: DriveFileRef[]) => {
    const driveAttIds: string[] = [];
    for (const f of files) driveAttIds.push((await addContentAttachment(contentId, { kind: "image", url: `drive:${f.file_id}`, label: f.name || "Google Drive", file_name: f.name || null, content_type: f.mime_type, size_bytes: f.size })).id);
    await loadAttachments();
    albumSync.afterUpload(driveAttIds);
    pushToast("success", t(`เพิ่มรูปจาก Drive ${files.length} รูปแล้ว (ไม่ได้ก็อปไฟล์ลงระบบ)`, `Added ${files.length} Drive image(s) (no copy stored)`));
  };

  // 📂 path ของโพสต์นี้ (ที่อยู่โฟลเดอร์/ไฟล์ในเครื่อง เช่น Z:\Work In Process\…) — เก็บเป็นไฟล์แนบ kind "path" (ตารางเดิม ไม่ต้องแก้ DB)
  //    ไว้กด 📂 คัดลอกไปวางในช่องเลือกไฟล์ตอนอัปขึ้น Shopee/TikTok ฯลฯ — ใช้กับโพสต์ที่ไม่ได้ผูกงาน (งานที่ผูกส่ง path มาให้อยู่แล้ว)
  const onAddPath = async (path: string) => { await addContentAttachment(contentId, { kind: "path", url: path }); await loadAttachments(); };

  // 📥 โยนไฟล์อะไรก็ได้ลงการ์ด "งานจริงที่ใช้ลง" (ลากวาง · ลากโฟลเดอร์ · Ctrl+V · เลือกหลายไฟล์) → แยกให้เอง (เจ้าของขอ 2026-12-17)
  //    รูป → ส่งเข้า ImageAttach (ย่อ/ตรวจรูปซ้ำ/ต้นฉบับขึ้น Drive ทางเดิม) · วิดีโอ → onUploadVideo ทางเดิม · ชนิดอื่น → แจ้งชื่อไฟล์ที่ไม่รับ
  //    วางข้อความ: ลิงก์ Google Drive → รูป/วิดีโอจาก Drive · ลิงก์อื่น → ลิงก์พรีวิว · path ในเครื่อง → Path ไฟล์
  const [imageInbox, setImageInbox] = useState<{ files: File[]; n: number } | null>(null);
  const [vidUp, setVidUp] = useState<UploadProgressState | null>(null);
  const mediaPickRef = useRef<HTMLInputElement>(null);
  const isTouch = useMediaQuery("(pointer: coarse)");
  const openMediaPanel = () => { setMediaAdd(true); if (coll("media")) toggleColl("media"); };
  const kindOf = (f: File): "image" | "video" | null => {
    const ty = f.type && f.type !== "application/octet-stream" ? f.type : typeFromName(f.name);
    return ty.startsWith("image/") ? "image" : ty.startsWith("video/") ? "video" : null;
  };
  const takeMediaFiles = async (files: File[]) => {
    const imgs = files.filter((f) => kindOf(f) === "image");
    const vids = files.filter((f) => kindOf(f) === "video");
    const bad = files.filter((f) => !kindOf(f));
    if (bad.length) {
      const names = bad.slice(0, 3).map((f) => filePathOf(f)).join(", ") + (bad.length > 3 ? t(` และอีก ${bad.length - 3} ไฟล์`, ` and ${bad.length - 3} more`) : "");
      pushToast("warning", t(`ไม่รับ ${bad.length} ไฟล์ (รับเฉพาะรูป/วิดีโอ): ${names}`, `Skipped ${bad.length} file(s) — only images/videos: ${names}`));
    }
    if (!imgs.length && !vids.length) return;
    if (imgs.length) { openMediaPanel(); setImageInbox({ files: imgs, n: Date.now() }); }
    for (const [i, v] of vids.entries()) {
      // ไป Drive = กล่องงานเบื้องหลังมุมขวาล่างมี % ให้อยู่แล้ว · อัปตรง = โชว์ UploadProgress ในการ์ด
      if (!driveInfo?.ok) setVidUp({ label: t("กำลังอัปวิดีโอ", "Uploading video"), name: v.name, size: v.size, pct: null, count: vids.length > 1 ? { current: i + 1, total: vids.length } : undefined });
      try { await onUploadVideo(v); }
      catch (e) { pushToast("error", t("อัปวิดีโอไม่สำเร็จ: ", "Video upload failed: ") + (e as Error).message); }
    }
    setVidUp(null);
  };
  const takeRef = useRef(takeMediaFiles); takeRef.current = takeMediaFiles;
  const mediaDrop = useFileDrop((files) => { void takeRef.current(files); });
  // วางลิงก์/ข้อความตอนเมาส์อยู่บนการ์ด (ไม่ได้พิมพ์อยู่ในช่องกรอก)
  const mediaCardRef = useRef<HTMLDivElement>(null);
  const mediaHover = useRef(false);
  const pasteTextRef = useRef<(text: string) => Promise<void>>(async () => {});
  pasteTextRef.current = async (text: string) => {
    const items = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
    let added = 0;
    for (const it of items) {
      try {
        if (/^https?:\/\/(drive|docs)\.google\.com\//i.test(it)) {
          try {
            const r = await resolveDriveLink(it, "image");
            const fs = r.file ? [r.file] : r.files ?? [];
            if (fs.length) { await onAddDriveImages(fs); added++; continue; }
          } catch { /* ไม่ใช่รูป → ลองเป็นวิดีโอ */ }
          await onAddDriveVideo(it); added++;
        } else if (/^https?:\/\//i.test(it)) { await onAddLink(it); added++; }
        else if (isLocalPath(it)) { await onAddPath(it); added++; }
      } catch (e) { pushToast("error", (e as Error).message); }
    }
    if (added) openMediaPanel();
    else if (items.length) pushToast("info", t("ข้อความที่วางไม่ใช่ลิงก์หรือไฟล์ — วางได้: รูป/วิดีโอ · ลิงก์ · ลิงก์ Google Drive · path ไฟล์", "Pasted text isn't a link or file — paste images/videos, links, Drive links or file paths"));
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || !mediaHover.current || !mediaCardRef.current?.isConnected) return;
      const a = document.activeElement as HTMLElement | null;
      if (a && (["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName) || a.isContentEditable)) return;
      if ((e.clipboardData?.files?.length ?? 0) > 0) return;   // ไฟล์ = useFileDrop รับ
      const text = e.clipboardData?.getData("text/plain")?.trim();
      if (!text) return;
      e.preventDefault();
      void pasteTextRef.current(text);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  // โน้ตต่อแพลตฟอร์ม (แก้ในตัว) — บันทึกตอนเลิกโฟกัส
  const setPlatNote = (platform: string, note: string) => setPset((ps) => ({ ...ps, [platform]: { ...ps[platform], note } }));
  const persistPset = async () => { try { await savePlatformSettings(pset); } catch (e) { pushToast("error", (e as Error).message); } };

  // ราคาเต็ม = ราคา SKU ที่เลือก · ราคาขาย = ราคา − ส่วนลด · สี = SKU เดี่ยว หรือ รวมสีลูกของ Parent
  // สี: Parent → รวมสีลูก (เลือกภาษาไทย/อังกฤษได้) · SKU เดี่ยว → สีของตัวเอง (ตามภาษาที่มี)
  // ราคา/สี/ลิงก์ → ตัวแปรแม่แบบแคปชั่น — ของกลาง caption-assemble (การ์ดลอยในปฏิทินใช้ตัวเดียวกัน → คัดลอกที่ไหนก็ได้ข้อความเดียวกัน)
  // หลายสินค้าในโพสต์ → {product}/{color}/{price}/{link} แยกเป็นบรรทัดต่อสินค้า (สินค้าเดียว = ค่าเดิม)
  const { vars: sharedVars0, usedChildren, colorText, realSelling, fakeVal } = useMemo(() => buildCaptionVars({
    sku, parent, productName: d?.product_name ?? null, skuColorTh: d?.sku_color_th ?? null, skuColorEn: d?.sku_color_en ?? null,
    children, skuIds, priceSkuId, colorSource, links, shopLinks: shopLinks ?? [], extras, shopChannels,
  }), [sku, parent, d?.product_name, d?.sku_color_th, d?.sku_color_en, children, skuIds, priceSkuId, colorSource, links, shopLinks, extras, shopChannels]);
  const sharedVars = useMemo(() => ({ ...sharedVars0, link_tpl: linkTpl, brand_id: brandId }), [sharedVars0, linkTpl, brandId]);
  // 📤 แคปชั่นที่ประกอบแล้ว "ตอนนี้" ต่อแพลตฟอร์ม (ต้องอยู่หลัง sharedVars — กัน TDZ) (ข้อความเดียวกับพรีวิวในการ์ด) — ใช้ตั้งคิวทีเดียว + เตือนว่าคิวใช้ข้อความเก่า
  // 🔗 ย่อลิงก์ร้านอัตโนมัติ (ของกลาง lib/short-links) — ลิงก์ร้านในข้อความที่จะโพสต์ → ${SHORT_LINK_DISPLAY}xxxxx · ปิดสวิตช์ = ลิงก์ยาวเหมือนเดิม
  const [autoShort, setAutoShort] = useAutoShortLinks();
  const captionUrls = useMemo(() => caps.flatMap((c) => extractUrls(assembleCaption(c, pset[c.platform], templates, sharedVars))), [caps, pset, templates, sharedVars]);
  const shortMap = useShortLinkMap(captionUrls, { enabled: autoShort, sourceModule: "content", sourceId: contentId, label: d?.content_no ?? d?.title ?? null });
  const shortCount = Object.keys(shortMap).filter((u) => captionUrls.includes(u)).length;
  const captionVars = useMemo(() => ({ ...sharedVars, short_links: shortMap }), [sharedVars, shortMap]);
  const latestCaptions = useMemo(() => Object.fromEntries(caps.map((c) => [c.platform, assembleCaption(c, pset[c.platform], templates, captionVars)])), [caps, pset, templates, captionVars]);
  // 🎙 ลิงก์สั่งโพสต์ (ผู้ช่วยเสียง/LINE/Claude) → เปิดป๊อปยืนยันให้ครั้งเดียว หลังโหลดแคปชั่น/แม่แบบเสร็จ (รอสั้น ๆ ให้ลิงก์สั้น/แม่แบบเข้าที่) · ไม่โพสต์เอง
  const autoStoryDone = useRef(false);
  useEffect(() => { if (autoStory && d && !autoStoryDone.current) { autoStoryDone.current = true; setStoryOpen(true); } }, [autoStory, d]);
  const latestCaptionsRef = useRef(latestCaptions); latestCaptionsRef.current = latestCaptions;
  const autoPostDone = useRef(false);
  const capsReady = !!d && caps.length > 0;
  useEffect(() => {
    if (!autoPost || autoPostDone.current || !capsReady) return;
    const tm = setTimeout(() => {
      if (autoPostDone.current) return;
      autoPostDone.current = true;
      const want = autoPost.platforms.filter((p) => p === "facebook" || p === "instagram");
      const first = want.find((p) => p in latestCaptionsRef.current);
      if (!first) { pushToast("warning", t("คอนเทนต์นี้ยังไม่ได้เลือก Facebook/Instagram — ติ๊กแพลตฟอร์มในการ์ดก่อน", "This post has no Facebook/Instagram card yet")); return; }
      const other = first === "facebook" ? "instagram" : "facebook";
      setPostModal({ platform: first, captionText: latestCaptionsRef.current[first] ?? "", voice: { also: want.includes(other), at: autoPost.at ?? "" } });
    }, 1500);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPost, capsReady]);
  const queueOptions: QueuePlatformOption[] = caps.filter((c) => c.platform === "facebook" || c.platform === "instagram").map((c) => {
    const p = c.platform; const fmt = platformFormats[p] ?? "";
    const keys = selectedFor(p).filter((k) => postImages.some((m) => m.key === k));
    // ตั้งคิวทีเดียว: ใช้ต้นฉบับ Drive (ถ้ามี) + IG ใช้ค่าปรับขอบล่าสุดที่เลือกไว้ในป๊อปโพสต์ (ไม่มี = เติมขอบขาวเฉพาะรูปที่ไม่ผ่าน)
    const media = toPostMedia(keys, p === "instagram" ? loadPostFit("instagram") : null, true);
    const blocked = metaProblem ? metaProblem
      : !autoConnected(p) ? t("แบรนด์นี้ยังไม่ได้เชื่อมต่อ — ไปเชื่อมที่หน้าบัญชีแพลตฟอร์ม", "Not connected for this brand")
      : media.length === 0 ? t("ยังไม่ได้เลือกรูป/วิดีโอในการ์ดของแพลตฟอร์มนี้", "No media selected in this platform's card")
      : (fmt === "video" || fmt === "reels") && media[0].type !== "video" ? t("ตั้งเป็นวิดีโอ/Reels แต่ยังไม่ได้เลือกวิดีโอ", "Video/Reels format but no video selected")
      : null;
    return { platform: p, captionText: latestCaptions[p] ?? "", media, format: fmt || undefined, blocked };
  });

  const discountAmt = (fakeVal != null && realSelling != null && fakeVal > realSelling) ? fakeVal - realSelling : null;  // ส่วนลด = ปลอม − จริง
  // ⏰ เวลาแนะนำ + สถานะว่าง/มีโพสต์แล้ว = PostSlotRow (ของกลาง lib/content-post-slot · นับทุกแบรนด์)
  const [schedNote, setSchedNote] = useState<string | null>(null);
  const applyRecommendedTime = (tm: string) => { setSchedNote(null); setScheduledAt(`${scheduledAt.slice(0, 10)}T${tm}`); };
  // เปลี่ยนวันโพสต์ → เลือกเวลาแนะนำแรกที่ยังว่างของวันใหม่ให้ (แก้เองได้) · เปลี่ยนแค่เวลา = ไม่ยุ่ง
  const changeSchedule = (v: string) => {
    const day = v.slice(0, 10);
    setSchedNote(null);
    setScheduledAt(v);
    if (day.length < 10 || day === scheduledAt.slice(0, 10)) return;
    void suggestPostSlot(day, recTimes, { excludeId: contentId, fallback: v.slice(11, 16) || "10:00" }).then((p) => {
      if (!p.time) return;
      setScheduledAt((cur) => (cur.slice(0, 10) === day ? `${day}T${p.time}` : cur));
      if (!p.clash) setSchedNote(t(`ระบบเลือก ${p.time} ให้ — เวลาแนะนำแรกที่ยังว่างของวันนั้น (นับทุกแบรนด์) · แก้ได้`, `Picked ${p.time} — the first free suggested time that day (all brands) · editable`));
    });
  };
  // 📖 ชิป Story FB/IG + การ์ด Story (แบบ A: เก็บใน story_settings ของโพสต์นี้)
  const storyCtl = useStoryChips({ contentId, scheduledAt, recTimes, canEdit: can("tasks.edit") });
  const [storyFull, setStoryFull] = useState<{ runAt: string | null; platforms: ("facebook" | "instagram")[] } | null>(null);

  // คัดลอกพรอมต์ตั้งต้น (เติมตัวแปรสินค้าให้แล้ว) ไปวางใน AI เขียนแคปชั่นต่อ
  const copyPrompt = async () => {
    const raw = resolvePrompt(capCfg, brandId);
    if (!raw.trim()) { pushToast("info", t("ยังไม่ได้ตั้งพรอมต์ — กด ✍️ ตั้งค่า", "No prompt set — click ✍️ Config")); setCfgOpen(true); return; }
    const text = renderCaption(raw, { caption: "", hashtags: "", ...sharedVars });
    try { await navigator.clipboard.writeText(text); pushToast("success", t("คัดลอกพรอมต์แล้ว", "Prompt copied")); }
    catch { pushToast("error", t("คัดลอกไม่สำเร็จ", "Copy failed")); }
  };

  // ✨ ใส่แคปชั่นที่เลือกจากป๊อป AI (AiCaptionStudio) — แฮชแท็กที่ AI แนะนำต่อท้ายเฉพาะที่ยังไม่มี · คืนตัวย้อนกลับ (ป๊อปโชว์ปุ่ม "ย้อนกลับ")
  const applyAiCaptions = (items: { platform: string; caption: string; hashtags: string[] }[]) => {
    const before = caps.map((c) => ({ ...c }));
    for (const it of items) {
      const cur = caps.find((c) => c.platform === it.platform);
      const old = (cur?.hashtags ?? "").trim();
      const have = new Set(old.split(/\s+/).filter(Boolean).map((x) => x.toLowerCase()));
      const add = it.hashtags.filter((h) => !have.has(h.toLowerCase()));
      setCap(it.platform, { caption: it.caption, ...(add.length ? { hashtags: [old, ...add].filter(Boolean).join(" ") } : {}) });
      setTouchedCaps((s) => { const n = new Set(s); n.add(`${it.platform}|caption`); if (add.length) n.add(`${it.platform}|hashtags`); return n; });
    }
    return () => { for (const c of before) if (items.some((it) => it.platform === c.platform)) setCap(c.platform, { caption: c.caption, hashtags: c.hashtags }); };
  };

  // ✨ ให้ AI ร่าง (ตั้งค่าต่อแบรนด์/โพสต์) + ป้ายเตือนลิงก์/ข้อมูลสินค้า + เครื่องมือท้ายการ์ด — app/tasks/content/caption-draft-panel.tsx
  const capDraft = useCaptionDraft({
    contentId: contentId || null, brandId, brandLabel: brands.find((b) => b.id === brandId)?.name ?? "",
    allPlatforms: platforms.map((p) => p.value),
    onMulti: (ps) => setAiModal({ platforms: ps }),
    caps, draftPlatforms: caps.filter((c) => pset[c.platform]?.use_caption !== false && (postStatus[c.platform] ?? "todo") !== "skip").map((c) => c.platform),
    links, setLinks, liveShopLinks: shopLinks ?? null, templates: templates.map((tp) => ({ key: tp.key, label: tp.label })), platformLabel, canAi: canAiCaption,
    onApply: (items) => {
      const before = caps.map((c) => ({ ...c }));
      for (const it of items) {
        const { platform, ...patch } = it;
        setCap(platform, patch);
        setTouchedCaps((s) => { const n = new Set(s); if (patch.caption != null) n.add(`${platform}|caption`); if (patch.hashtags != null) n.add(`${platform}|hashtags`); return n; });
        setOpenPlats((st) => new Set(st).add(platform));
      }
      return () => { for (const c of before) if (items.some((it) => it.platform === c.platform)) setCap(c.platform, { caption: c.caption, hashtags: c.hashtags, caption_type: c.caption_type }); };
    },
    onOpenLinks: () => { if (coll("links")) toggleColl("links"); setTimeout(() => document.getElementById("content-links-section")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); },
  });

  // เปลี่ยนชุดแพลตฟอร์มของคอนเทนต์ (บันทึกทันที): เพิ่ม = สร้างช่องแคปชั่น+แฮชแท็กเริ่มต้น · เอาออก = ลบช่องแคปชั่น
  const applyPlatforms = async (next: string[]) => {
    if (!d) return;
    const cur = d.platforms ?? [];
    const added = next.filter((p) => !cur.includes(p)); const removed = cur.filter((p) => !next.includes(p));
    setPlatBusy(true);
    try {
      const nextCaps = next.map((p) => caps.find((c) => c.platform === p) ?? { platform: p, caption: "", hashtags: defaultHashtags(capCfg, brandId, p) });
      await updateContent(contentId, { platforms: next, captions: nextCaps.map((c) => ({ platform: c.platform, caption: c.caption, hashtags: c.hashtags, caption_type: c.caption_type ?? "short" })) });
      setCaps(nextCaps); setD((x) => (x ? { ...x, platforms: next } : x));
      setOpenPlats((st) => { const n = new Set(st); for (const p of added) n.add(p); for (const p of removed) n.delete(p); return n; });
      if (added.length === 1 && removed.length === 0) pushToast("success", t(`เพิ่ม ${platformLabel(added[0])} แล้ว`, `Added ${platformLabel(added[0])}`));
      else if (removed.length === 1 && added.length === 0) pushToast("success", t(`เอา ${platformLabel(removed[0])} ออกแล้ว`, `Removed ${platformLabel(removed[0])}`));
      else pushToast("success", t(`อัปเดตแพลตฟอร์มแล้ว (${next.length})`, `Platforms updated (${next.length})`));
      onChanged();
    } catch (e) { pushToast("error", (e as Error).message); } finally { setPlatBusy(false); }
  };
  const togglePlatform = (p: string) => {
    if (platBusy || !d) return;
    const cur = d.platforms ?? [];
    if (!cur.includes(p)) { void applyPlatforms([...cur, p]); return; }
    const c = caps.find((x) => x.platform === p);
    if (c?.caption?.trim() || (postStatus[p] ?? "todo") !== "todo") { setPlatRemoveAsk(p); return; }   // มีแคปชั่น/มีสถานะแล้ว → ถามก่อน
    void applyPlatforms(cur.filter((x) => x !== p));
  };

  const save = async () => {
    setSaving(true);
    try {
      // 📤 คิวโพสต์อาจโพสต์ให้ระหว่างเปิดหน้านี้ค้างไว้ → อย่าเอาค่าเก่าในหน้า ("ตั้งเวลาแล้ว") ไปทับผลของคิว (โพสต์แล้ว/ล้ม + ลิงก์)
      let saveStatus = postStatus; let saveLinks = postedLinks;
      if (Object.values(postStatus).includes("scheduled")) {
        try {
          const fresh = await getContent(contentId);
          const fs = (fresh.post_status ?? {}) as Record<string, string>; const fl = (fresh.posted_links ?? {}) as Record<string, string>;
          saveStatus = { ...postStatus }; saveLinks = { ...postedLinks };
          for (const [p, v] of Object.entries(fs)) if ((v === "posted" || v === "failed") && postStatus[p] === "scheduled") { saveStatus[p] = v; if (fl[p] && !postedLinks[p]) saveLinks[p] = fl[p]; }
        } catch { /* โหลดไม่ได้ = บันทึกตามหน้าเดิม */ }
      }
      await updateContent(contentId, {
        status, scheduled_at: scheduledAt || null, published_url: publishedUrl.trim() || null, assignee_ids: assignees.map((a) => a.id), color_source: colorSource,
        post_status: saveStatus, posted_links: saveLinks, platform_images: platformImages, platform_formats: platformFormats,
        brand_id: brandId || null, sku_id: sku?.id ?? null, parent_sku_id: parent?.id ?? null, product_name: sku?.name ?? d?.product_name ?? null,
        // สินค้าทุกตัวในโพสต์ — ตัวหลักขึ้นก่อน (API ทับ sku_id/parent_sku_id จากแถวแรกให้ตรงกัน)
        products: [...((parent || sku) ? [{ parent_sku_id: parent?.id ?? sku?.parent_sku_id ?? null, sku_id: sku?.id ?? null, sku_ids: sku ? [] : skuIds }] : []), ...extras.map(extraToPayload)],
        discount_value: discountValue === "" ? null : Number(discountValue), discount_is_percent: discountPct,
        product_links: links.filter((l) => l.url.trim() || l.off || l.on), captions: caps.map((c) => ({ platform: c.platform, caption: c.caption, hashtags: c.hashtags, caption_type: c.caption_type ?? "short" })),
      });
      pushToast("success", t("บันทึกแล้ว", "Saved")); await load(); onChanged();
    } catch (e) { pushToast("error", (e as Error).message); }
    finally { setSaving(false); }
  };

  const saveAsTemplate = async () => {
    if (!d) return;
    try {
      await createContent({ is_template: true, title: `${d.title} (เทมเพลต)`, post_type: d.post_type, platforms: d.platforms ?? [], brand_id: brandId, captions: caps.map((c) => ({ platform: c.platform, caption: c.caption, hashtags: c.hashtags, caption_type: c.caption_type ?? "short" })) });
      pushToast("success", t("บันทึกเป็นเทมเพลตแล้ว ✓ (เลือกใช้ได้ตอนสร้างคอนเทนต์)", "Saved as template ✓ (available when creating content)")); onChanged();
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  // ลบคอนเทนต์นี้ (มีปุ่มใน footer เมื่อไม่ได้ส่ง onDelete มาจากหน้า list) — ยืนยันก่อนลบเสมอ
  const [confirmDel, setConfirmDel] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);   // 📝 ใส่แผนงาน (ของกลาง) — ลิงก์กลับโพสต์นี้
  const [deleting, setDeleting] = useState(false);
  const doDelete = async () => {
    setDeleting(true);
    try { await deleteContent(contentId); toast.undo(t("ย้ายโพสต์ไปถังขยะแล้ว", "Post moved to trash"), async () => { await restoreContent(contentId); onChanged(); }); onDeleted?.(contentId); onChanged(); requestClose(); }
    catch (e) { pushToast("error", (e as Error).message); }
    finally { setDeleting(false); setConfirmDel(false); }
  };

  if (!d) return (<DrawerShell onClose={requestClose} width={drawerW} className="items-center justify-center text-slate-400">{t("กำลังโหลด...", "Loading...")}</DrawerShell>);

  const contentPlatforms = d.platforms ?? [];
  const brandLabel = brands.find((b) => b.id === brandId)?.name ?? null;   // ชื่อแบรนด์ที่เลือกสด ๆ (ให้โมดอลตั้งค่าแคปชั่น/แฮชแท็กตามแบรนด์นี้)
  const canEditBrand = can("tasks.edit") && d.status !== "published";
  // ความคืบหน้าการโพสต์ (หัว drawer): โพสต์แล้ว/ตั้งเวลาแล้ว ÷ แพลตฟอร์มที่ไม่ได้ข้าม
  const doneCount = caps.filter((c) => ["posted", "scheduled"].includes(postStatus[c.platform] ?? "todo")).length;
  const totalCount = caps.filter((c) => (postStatus[c.platform] ?? "todo") !== "skip").length;
  const schedLabel = scheduledAt ? `${new Date(scheduledAt).toLocaleDateString("th-TH", { day: "numeric", month: "short" })} · ${scheduledAt.slice(11, 16)}` : null;
  const hasProduct = !!(sku || parent);
  // ⭐ สลับสินค้าเพิ่มเติมขึ้นเป็นตัวหลัก: ตัวหลักเดิม (พร้อม SKU ลูก + ลิงก์ที่กรอกไว้) ถอยไปหัวรายการเพิ่มเติม · ลิงก์สินค้าเปลี่ยนเป็นของ Parent ใหม่
  const makePrimary = (i: number) => {
    const e = extras[i]; if (!e || (!e.parent && !e.sku)) return;
    const oldParent = parent ?? (sku?.parent_sku_id ? { id: sku.parent_sku_id, code: sku.parent_code ?? "", name: sku.parent_name ?? "" } : null);
    const old: ExtraProduct | null = hasProduct ? { key: `old-${Date.now()}`, parent: oldParent, sku: sku ? skuValueToChild(sku) : null, skuIds: sku ? [] : skuIds, children: parent ? children : [], childrenLoaded: !!parent, links: links.filter((l) => l.url.trim()) } : null;
    setParent(e.parent); setSku(e.sku ? childToSkuValue(e.sku, e.parent) : null); setSkuIds(e.sku ? [] : e.skuIds); setPriceSkuId("");
    setLinks(e.links.length ? e.links.map((l) => ({ ...l })) : []);
    setExtras((xs) => { const rest = xs.filter((_, j) => j !== i); return old ? [old, ...rest] : rest; });
  };
  const productCover = sku?.image_url ?? parent?.image_url ?? d.parent_sku_image_url ?? d.cover_image_url ?? null;
  const discountPctLabel = discountAmt != null && fakeVal ? Math.round((discountAmt / fakeVal) * 100) : null;
  const taskKeySet = new Set(taskMedia.images.map((im) => im.key));
  const lbImages = postImages.filter((m) => m.type === "image");   // รูปที่กดดูเต็มจอได้ (ไม่รวมวิดีโอ)
  const ownFiles = attachments.filter((a) => a.kind !== "link" && a.kind !== "path").length;
  // path ทั้งหมดที่คัดลอกได้: ที่ใส่ในโพสต์นี้เอง + ที่งานย่อยแนบมาตอนส่งงาน (ตัดซ้ำ)
  const pathItems: (PathItem & { attId?: string })[] = (() => {
    const seen = new Set<string>(); const out: (PathItem & { attId?: string })[] = [];
    for (const a of attachments) if (a.kind === "path" && a.url && !seen.has(a.url)) { seen.add(a.url); out.push({ path: a.url, label: a.label || t("ใส่ในโพสต์นี้", "Added on this post"), attId: a.id }); }
    for (const l of taskMedia.links) if (l.url && !seen.has(l.url)) { seen.add(l.url); out.push({ path: l.url, label: `${t("จากงาน", "From task")} · ${l.label ?? ""}` }); }
    return out;
  })();
  const linkFiles = attachments.filter((a) => a.kind === "link").length;

  return (
    <>
      {/* โครง drawer กลาง (พื้นหลัง/Esc ปิด/ขึ้นบนสุด) — ด่าน "ยังไม่บันทึก" อยู่ใน requestClose */}
      <DrawerShell onClose={requestClose} width={drawerW}>
        {/* หูจับขอบซ้าย — ลากปรับความกว้าง · ดับเบิลคลิก = กลับค่าเริ่มต้น */}
        {wideScreen && <div onMouseDown={startResize} onDoubleClick={resetWidth} title={t("ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = ค่าเริ่มต้น", "Drag to resize · double-click to reset")}
          className="absolute left-0 top-0 h-full w-1.5 cursor-ew-resize hover:bg-violet-400/40 active:bg-violet-400/60 z-[60]" />}
        <div className="h-1 shrink-0" style={{ background: accentCss(dth) }} />
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            {/* ดับเบิลคลิกชื่อ = แก้ชื่อได้ทันที (Enter/คลิกนอกช่อง = บันทึก · Esc = ยกเลิก) */}
            {titleEdit === null ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 onDoubleClick={() => setTitleEdit(d.title ?? "")} title={t("ดับเบิลคลิกเพื่อแก้ชื่อ", "Double-click to rename")}
                  className="text-base font-semibold text-slate-900 truncate cursor-text hover:bg-slate-50 rounded px-1 -mx-1">{d.title}</h3>
                <button type="button" onClick={() => setTitleEdit(d.title ?? "")} title={t("แก้ชื่อคอนเทนต์", "Rename")} className="shrink-0 h-6 w-6 rounded text-slate-400 hover:text-violet-700 hover:bg-violet-50 text-xs inline-flex items-center justify-center"><Icon value="i:pencil" /></button>
              </div>
            ) : (
              <input autoFocus value={titleEdit} onChange={(e) => setTitleEdit(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } if (e.key === "Escape") { e.preventDefault(); setTitleEdit(null); } }}
                onBlur={async () => {
                  const v = (titleEdit ?? "").trim();
                  setTitleEdit(null);
                  if (!v || v === d.title) return;
                  setD((x) => (x ? { ...x, title: v } : x));   // optimistic
                  try { await updateContent(contentId, { title: v }); pushToast("success", t("เปลี่ยนชื่อแล้ว", "Renamed")); onChanged?.(); }
                  catch (e) { pushToast("error", (e as Error).message); setD((x) => (x ? { ...x, title: d.title } : x)); }
                }}
                className="text-base font-semibold text-slate-900 border-b-2 border-violet-400 outline-none bg-transparent w-full px-1 -mx-1" />
            )}
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span className="font-mono text-[11px] text-slate-500 border border-slate-200 rounded-full px-2 py-0.5">{d.content_no}</span>
              <BrandChip brand={brands.find((b) => b.id === brandId) ?? null} editable={canEditBrand} lockedReason={d.status === "published" ? t("เผยแพร่แล้ว — ต้องเปลี่ยนสถานะกลับก่อนถึงจะแก้แบรนด์ได้", "Published — change the status back before editing the brand") : null} onEdit={() => setBrandAsk({ pick: null })} />
              <span className={`inline-flex items-center gap-1 text-[11px] rounded-full px-2 py-0.5 border ${schedLabel ? "text-slate-600 border-slate-200" : "text-amber-700 bg-amber-50 border-amber-200"}`}><Icon value="i:calendar" />{schedLabel ?? t("ยังไม่ตั้งเวลา", "Not scheduled")}</span>
              {/* ผูกกับงานอยู่ → กดไปดูงานนั้นได้เลย (เปิดแท็บใหม่ ไม่หลุดจากคอนเทนต์ที่กำลังแก้) */}
              {d.task_id && (
                <a href={`/tasks?task=${d.task_id}`} target="_blank" rel="noreferrer" title={t("เปิดงานที่ผูกกับคอนเทนต์นี้ (แท็บใหม่)", "Open the linked task (new tab)")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:underline whitespace-nowrap"><Icon value="i:eye" />{t("ดูงาน", "View task")} ↗</a>
              )}
              {/* มาจากแผนโปรโมท (หน้าวางแผน) → กดเปิดแผนนั้น (แท็บใหม่) */}
              {d.campaign_id && d.campaign_kind === "plan" && (
                <a href={`/tasks/content-calendar?cal=plan&plan=${d.campaign_id}`} target="_blank" rel="noreferrer" title={t("เปิดแผนที่โพสต์นี้มาจาก (แท็บใหม่)", "Open the plan this post came from (new tab)")}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:underline max-w-[220px]"><Icon value="i:target" /><span className="truncate">{t("มาจากแผน", "From plan")} {d.campaign_label}</span> ↗</a>
              )}
              {/* ถูกดึงไปเป็นบล็อกในตัวแต่งหน้าร้านแล้ว → กดเปิดหน้าร้านนั้น */}
              {isStorefrontPlan(d) && <PlanUsedBadge contentId={contentId} />}
              {/* สร้างจากอัลบั้ม Contents (คลังไฟล์) → กดกลับไปดูไฟล์ทั้งชุดในอัลบั้ม */}
              {d.album_id && (
                <a href={`/master/assets?source=contents&album=${d.album_id}`} target="_blank" rel="noreferrer" title={t("เปิดอัลบั้มที่โพสต์นี้มาจาก (แท็บใหม่)", "Open the album this post came from (new tab)")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:underline whitespace-nowrap"><Icon name="library" />{t("จากอัลบั้ม", "From album")} ↗</a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {/* ความคืบหน้า: โพสต์ไปแล้วกี่แพลตฟอร์ม */}
            {caps.length > 0 && (
              <div className="hidden sm:block text-right" title={t("โพสต์แล้ว/ตั้งเวลาแล้ว ÷ แพลตฟอร์มที่ไม่ได้ข้าม", "Posted or scheduled ÷ platforms not skipped")}>
                <div className="text-[10px] text-slate-400">{t("ความคืบหน้า", "Progress")}</div>
                <div className="flex items-center gap-2">
                  <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${totalCount ? Math.round((doneCount / totalCount) * 100) : 0}%` }} /></div>
                  <span className="text-xs font-semibold text-slate-700 tabular-nums">{t("โพสต์แล้ว", "Posted")} {doneCount}/{totalCount}</span>
                </div>
              </div>
            )}
            <div className="flex items-center gap-1">
              <DrawerThemeButton theme={dth} update={dthUpdate} sections={CONTENT_SECTIONS} />
              <button onClick={requestClose} className="h-8 w-8 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100">✕</button>
            </div>
          </div>
        </div>

        <BrandMismatchBar postBrand={brands.find((b) => b.id === brandId) ?? null} productBrand={brands.find((b) => b.id === productBrandId) ?? null} editable={canEditBrand} onUse={() => setBrandAsk({ pick: productBrandId })} />
        {/* ===== จอกว้าง: 3 คอลัมน์ (รูปจากงาน | ข้อมูล | แคปชั่น) ปรับขนาดได้ · มือถือ: เรียงบน-ล่าง ===== */}
        {(() => {
          // ชิ้นส่วนของลิ้นชัก — จอกว้าง = แท็บซ้าย (เปิดที่ "ภาพรวม" ก่อน) · จอแคบ/มือถือ = เรียงบน-ล่างแบบเดิม (เจ้าของเลือก 2026-12-15)
          const briefEl = (<>
            {!isHidden(dth, "brief") && (
              <ContentBriefCard key={d.id} style={{ order: -1 }} contentId={contentId} brief={d.brief} refImageKeys={d.ref_image_keys ?? []} refLinks={d.ref_links ?? []} brandId={brandId} brands={brands} pushToast={pushToast} autoCollapse={postImages.length > 0} />
            )}
          </>);
          const productEl = (<>
            {!isHidden(dth, "product") && (
            <div style={{ order: cOrderOf("product") }} className="border border-slate-200 rounded-xl bg-white p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-sm font-semibold text-slate-700"><Icon value="i:shopping-bag" className="mr-1" />{cLabelOf("product")}</span>
                <div className="flex items-center gap-3">
                  {d.task_id && <button onClick={pullFromTask} disabled={pullBusy} className="text-[11px] text-violet-700 hover:underline disabled:opacity-50">{pullBusy ? t("กำลังดึง…", "Pulling…") : t("⬇ ดึงจากงาน", "⬇ Pull from task")}</button>}
                  {hasProduct && <button onClick={() => setProdEdit((v) => !v)} className="text-xs font-medium text-violet-700 hover:underline">{prodEdit ? `✓ ${t("เสร็จ", "Done")}` : <><Icon value="i:pencil" className="mr-1" />{t("แก้ไข", "Edit")}</>}</button>}
                </div>
              </div>
              {/* โหมดดู */}
              {hasProduct && !prodEdit && (
                <div className="flex gap-3 items-start">
                  {productCover
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={productCover} alt="" className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0" />
                    : <div className="h-14 w-14 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-300 text-xl shrink-0"><Icon value="i:shopping-bag" /></div>}
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[11px] text-slate-500 truncate">{sku?.code ?? parent?.code}{sku && parent ? <span className="text-slate-300"> · Parent {parent.code}</span> : null}</div>
                    <div className="text-sm text-slate-800 leading-snug line-clamp-2">{sku?.name ?? parent?.name}</div>
                    {/* ลิงก์ร้านแบบย่อ — สีเข้มกดเปิดหน้าร้าน · เทา = ยังไม่ลงร้านนี้ */}
                    <ShopLinkChips links={shopLinks} className="mt-1.5" />
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 flex-wrap">
                      {sku ? <span>{t("SKU สีเดี่ยว", "Single SKU")}</span> : <span>{t("Parent SKU ทุกสี", "Parent (all colors)")}</span>}
                      {parent && <button onClick={() => setOpenParentId(parent.id)} className="text-violet-700 hover:underline">↗ {t("เปิดดูสินค้า", "Open product")}</button>}
                    </div>
                  </div>
                </div>
              )}
              {/* โหมดแก้ (หรือยังไม่เลือกสินค้า) */}
              {(prodEdit || !hasProduct) && (
                <div className="space-y-2">
                  {!hasProduct && <p className="text-[11px] text-slate-400">{t("เลือก SKU (สีเดียว) หรือ Parent SKU (รวมทุกสี) → ระบบเติมแบรนด์ สี และราคาให้", "Pick a SKU (single color) or Parent SKU (all colors) → brand, colors and price fill in")}</p>}
                  <div className="grid grid-cols-2 gap-2 items-start">
                    <div><label className="text-[11px] text-slate-400">SKU ({t("สีเดี่ยว", "single color")})</label>
                      <SkuPicker value={sku} onChange={(v) => { setSku(v); setSkuIds([]); if (v?.parent_sku_id && parent?.id !== v.parent_sku_id) setParent({ id: v.parent_sku_id, code: v.parent_code ?? "", name: v.parent_name ?? "" }); }} /></div>
                    <div>
                      <div className="flex items-center justify-between h-4">
                        <label className="text-[11px] text-slate-400">Parent SKU ({t("ทุกสี", "all colors")})</label>
                        {parent?.id && <button type="button" onClick={() => setOpenParentId(parent.id)} className="text-[11px] text-violet-700 hover:underline">↗ {t("เปิด drawer Parent", "Open Parent")}</button>}
                      </div>
                      <ParentSkuPicker value={parent} onChange={(v) => { setParent(v); setSkuIds([]); }} />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">{t("แบรนด์", "Brand")}</label>
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full border border-slate-200 shrink-0" style={{ background: (brands.find((b) => b.id === brandId)?.color) || "#e2e8f0" }} />
                      <BrandSelect plain brands={brands} value={brandId} onChange={(v) => { setBrandTouched(true); setBrandId(v || null); }} emptyLabel={t("— เดาจากสินค้าอัตโนมัติ —", "— Auto from product —")} className="flex-1 h-8 border border-slate-200 rounded-lg px-2 text-xs bg-white" />
                    </div>
                  </div>
                </div>
              )}
              {/* เลือก Parent แล้ว → ชิป SKU ลูกให้กดเลือกสีเดียว (หรือ "ทุกสี" = ใช้ Parent ทั้งชุด) */}
              {parent && children.length > 0 && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                  <div className="text-[11px] text-slate-400 mb-1">{t("SKU ลูกของ", "Child SKUs of")} <span className="font-mono">{parent.code}</span> · {t("กดเลือกได้หลายสี · ไม่เลือก = ทุกสี", "tap to pick colors · none = all")}{!sku && skuIds.length > 0 && <span className="ml-1 text-violet-600 font-medium">{t(`เลือก ${skuIds.length} สี`, `${skuIds.length} selected`)}</span>}</div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-0.5">
                    <button type="button" onClick={() => { setSku(null); setSkuIds([]); }} className={`h-7 px-2.5 rounded-full border text-[11px] font-medium ${!sku && !skuIds.length ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}>🎨 {t("ทุกสี", "All colors")} ({children.length})</button>
                    {children.map((c) => { const on = sku?.id === c.id || skuIds.includes(c.id); const col = (colorSource === "en" ? c.color_en : c.color_th) ?? c.color_th ?? c.color_en; return (
                      <button key={c.id} type="button" title={c.code}
                        onClick={() => { const cur = sku ? { sku: skuValueToChild(sku), skuIds: [] as string[] } : { sku: null, skuIds }; const nx = toggleChildSelection(cur, c, children); setSku(nx.sku ? childToSkuValue(nx.sku, parent) : null); setSkuIds(nx.skuIds); setPriceSkuId(""); }}
                        className={`h-7 px-2.5 rounded-full border text-[11px] ${on ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}>
                        {col || c.code}{col && <span className={`ml-1 font-mono ${on ? "text-violet-200" : "text-slate-400"}`}>{c.code.replace(`${parent.code}-`, "")}</span>}
                      </button>
                    ); })}
                  </div>
                </div>
              )}
              {/* สินค้าเพิ่มเติมในโพสต์ — โปรโมทหลายตัว (⭐ สลับขึ้นเป็นตัวหลัก · ↗ เปิด Parent · ลากสลับลำดับ) */}
              {hasProduct && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                  <ExtraProductsEditor items={extras} onChange={setExtras} colorSource={colorSource} onMakePrimary={makePrimary} onOpenParent={(id) => setOpenParentId(id)}
                    excludeParentIds={[parent?.id, sku?.parent_sku_id]} onDuplicate={() => pushToast("info", t("สินค้านี้อยู่ในโพสต์แล้ว", "Already in this post"))}
                    hint={extras.length > 0 ? t("แคปชั่น: {color} {price} {link} จะแยกเป็นบรรทัดต่อสินค้า · กดบันทึกเพื่อเก็บ", "Captions list colors/prices/links per product · Save to keep") : undefined} />
                </div>
              )}
              {/* สี + ราคา — บรรทัดละเรื่อง (เดิมเป็นกล่องใหญ่ 3 ใบ) */}
              {hasProduct && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 shrink-0 w-10">{t("สี", "Color")}</span>
                    <span className="flex-1 min-w-0 truncate text-slate-700" title={colorText ?? ""}>{colorText || <span className="text-slate-300">—</span>}</span>
                    <div className="inline-flex rounded-md border border-slate-200 overflow-hidden text-[10px] shrink-0" title={t("ภาษาที่ใช้แสดงสีใน {color}", "Language for {color}")}>
                      <button type="button" onClick={() => setColorSource("th")} className={`px-1.5 h-5 ${colorSource === "th" ? "bg-violet-600 text-white" : "text-slate-500 hover:bg-slate-50"}`}>{t("ไทย", "TH")}</button>
                      <button type="button" onClick={() => setColorSource("en")} className={`px-1.5 h-5 border-l border-slate-200 ${colorSource === "en" ? "bg-violet-600 text-white" : "text-slate-500 hover:bg-slate-50"}`}>Eng</button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-slate-400 shrink-0 w-10">{t("ราคา", "Price")}</span>
                    {!sku && usedChildren.length > 1 && (
                      <select value={priceSkuId} onChange={(e) => setPriceSkuId(e.target.value)} title={t("ราคาจาก SKU ลูกตัวไหน", "Price from which child SKU")} className="h-6 border border-slate-200 rounded-md px-1 text-[11px] bg-white max-w-[150px]">
                        {usedChildren.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                      </select>
                    )}
                    <span className="flex items-center gap-1.5">
                      {fakeVal != null && discountAmt != null && <s className="text-slate-400">฿{Number(fakeVal).toLocaleString("th-TH")}</s>}
                      <span className="text-sm font-semibold text-emerald-700">{realSelling != null ? `฿${Number(realSelling).toLocaleString("th-TH")}` : t("— ยังไม่มีราคา", "— no price")}</span>
                      {discountPctLabel != null && <span className="px-1.5 py-px rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">-{discountPctLabel}%</span>}
                    </span>
                  </div>
                </div>
              )}
            </div>)}
          </>);
          const mediaEl = (<>
            {!isHidden(dth, "media") && (
            <div ref={mediaCardRef} {...mediaDrop.zone("media")} onMouseEnter={() => { mediaHover.current = true; }} onMouseLeave={() => { mediaHover.current = false; }}
              style={{ order: cOrderOf("media") }} className={`relative border rounded-xl bg-white p-3 ${mediaDrop.over ? "border-violet-400 ring-2 ring-violet-200" : "border-slate-200"}`}>
              <FileDropHint show={!!mediaDrop.over} label={mediaDrop.count > 1 ? t(`ปล่อยเพื่ออัป ${mediaDrop.count} ไฟล์ — แยกรูป/วิดีโอให้เอง`, `Drop to upload ${mediaDrop.count} files — sorted automatically`) : t("ปล่อยเพื่ออัป — แยกรูป/วิดีโอให้เอง", "Drop to upload — sorted automatically")} />
              <input ref={mediaPickRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void takeMediaFiles(fs); }} />
              <div className="flex items-center justify-between gap-2 mb-2">
                <button onClick={() => toggleColl("media")} className="text-sm font-semibold text-slate-700 flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] text-slate-300">{coll("media") ? "▸" : "▾"}</span><Icon value="i:photo" className="mr-1" />{cLabelOf("media")}
                  <span className="text-[11px] font-normal text-slate-400">{postImages.length} {t("ไฟล์", "files")}</span>
                </button>
                <button onClick={() => { setMediaAdd((v) => !v); if (coll("media")) toggleColl("media"); }} className="text-xs font-medium text-violet-700 hover:underline shrink-0">{mediaAdd ? `✓ ${t("เสร็จ", "Done")}` : `＋ ${t("เพิ่ม / จัดการ", "Add / manage")}`}</button>
              </div>
              {!coll("media") && (
                <>
                  {albumSync.bar}
                  {/* ต้นฉบับเก็บที่ Drive (โฟลเดอร์ของงานที่ผูก หรือ แบรนด์ › Content › เลขโพสต์) */}
                  {driveInfo && (driveInfo.ok ? (
                    <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-100 px-2 py-1 text-[11px] text-emerald-800">
                      <Icon name="folder" /><span className="shrink-0">{t("ต้นฉบับเก็บที่ Drive:", "Originals in Drive:")}</span>
                      <span className="min-w-0 truncate font-medium" title={driveInfo.label}>{driveInfo.label}</span>
                      {driveInfo.folder_url
                        ? <a href={driveInfo.folder_url} target="_blank" rel="noreferrer" className="ml-auto shrink-0 inline-flex items-center gap-0.5 text-emerald-700 hover:underline"><Icon name="open" /> {t("เปิดโฟลเดอร์", "Open folder")}</a>
                        : <span className="ml-auto shrink-0 text-emerald-600/70">{t("สร้างให้ตอนอัปไฟล์แรก", "Created on first upload")}</span>}
                    </div>
                  ) : (
                    <div className="mb-2 flex items-start gap-1.5 rounded-lg bg-amber-50 border border-amber-100 px-2 py-1 text-[11px] text-amber-800">
                      <Icon name="warning" /><span>{t("ยังเก็บต้นฉบับใน Drive ไม่ได้ — อัปได้ แต่จะเก็บแค่รูปย่อ:", "Originals can't go to Drive yet — only previews are kept:")} {driveInfo.reason}</span>
                    </div>
                  ))}
                  {/* 📥 กล่องรับไฟล์ — ลากวางได้ทั้งการ์ด · มือถือ = แตะเลือกหลายไฟล์ */}
                  {!mediaAdd && (
                    <button type="button" onClick={() => mediaPickRef.current?.click()}
                      className="mb-2 w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-[11px] text-slate-500 hover:border-violet-300 hover:bg-violet-50/40 hover:text-violet-700">
                      <Icon name="upload" className="mr-1" />
                      {isTouch
                        ? t("แตะเพื่อเลือกรูป/วิดีโอ (เลือกได้หลายไฟล์)", "Tap to pick images/videos (multiple)")
                        : t("ลากไฟล์หรือโฟลเดอร์มาวางที่การ์ดนี้ · Ctrl+V วางรูปหรือลิงก์ · กดเพื่อเลือกไฟล์", "Drop files or folders on this card · Ctrl+V to paste images or links · click to choose")}
                      <span className="block text-[10px] text-slate-400">{t("รูป → ย่อ + ต้นฉบับเข้า Drive · วิดีโอ → อัปเข้า Drive · ไฟล์ชนิดอื่นจะแจ้งว่าไม่รับ", "Images → resized + original to Drive · videos → Drive · other files are skipped")}</span>
                    </button>
                  )}
                  {vidUp && <UploadProgress {...vidUp} className="mb-2" />}
                  {postImages.length === 0 && !mediaAdd ? (
                    Object.values(platformFormats).includes("story") && attachments.length === 0 ? (
                      // Story ที่ลงแผนไว้ก่อน (สร้างจากแถบ 📖 ในปฏิทินโดยยังไม่ใส่ไฟล์)
                      <button onClick={() => setMediaAdd(true)} className="w-full rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs text-amber-800 hover:bg-amber-100">
                        <Icon value="i:paperclip" className="mr-1" />{t("Story นี้ยังไม่มีไฟล์ — กดที่นี่เพื่ออัปโหลดรูป/วิดีโอ หรือวางลิงก์ Google Drive", "This story has no file yet — click to upload an image/video or paste a Google Drive link")}
                      </button>
                    ) : (
                    <p className="text-xs text-slate-400 italic">{t("ยังไม่มีรูป — กด ＋ เพิ่ม หรือผูกงานที่มีรูปส่งมาแล้ว", "No media yet — click ＋ or link a task that has images")}</p>
                    )
                  ) : postImages.length > 0 && (
                    <div className="grid grid-cols-4 gap-1.5">
                      {postImages.slice(0, mediaAdd ? postImages.length : 8).map((im) => {
                        const src = taskMedia.images.find((x) => x.key === im.key); const isTask = taskKeySet.has(im.key); const bd = src ? tmBadge(src.status) : null;
                        const usedBy = platformImageEntries.filter(([, arr]) => arr.includes(im.key)).length;
                        const lbIdx = lbImages.findIndex((x) => x.key === im.key);
                        const ownAtt = attachments.find((a) => a.r2_key === im.key || a.url === im.key);   // ไฟล์ที่อัปเอง = ลบได้
                        const driveId = ownAtt?.drive_file_id || ((ownAtt?.url ?? "").startsWith("drive:") ? (ownAtt?.url as string).slice(6) : null);   // มีต้นฉบับใน Drive
                        const gi = postImages.indexOf(im);
                        const inAlbum = albumSync.albumKeys.has(im.key) || (!!ownAtt?.drive_file_id && albumSync.albumKeys.has(`drive:${ownAtt.drive_file_id}`));
                        return (
                          <div key={im.key} {...mediaDrag.rowProps(gi)} {...mediaDrag.handleProps(gi)} title={t("ลากเพื่อสลับตำแหน่ง", "Drag to reorder")}
                            className={`relative group aspect-square cursor-grab active:cursor-grabbing ${mediaDrag.rowCls(gi)}`}>
                            {im.type === "video"
                              ? <div className="w-full h-full rounded-lg border border-slate-200 bg-slate-800 text-white flex items-center justify-center text-lg" title={im.label ?? ""}><Icon value="i:movie" /></div>
                              // eslint-disable-next-line @next/next/no-img-element
                              : <img src={r2ImageUrl(im.key, 240) ?? ""} alt={im.label ?? ""} onClick={() => setTmLb(lbIdx)} title={`${im.label ?? ""}${bd ? ` · ${bd.label}` : ""}`} className="w-full h-full object-cover rounded-lg border border-slate-200 cursor-zoom-in" />}
                            <span className={`absolute top-0.5 left-0.5 text-[8px] text-white px-1 py-px rounded ${isTask ? (bd?.cls ?? "bg-slate-400") : inAlbum ? "bg-fuchsia-600" : "bg-violet-500"}`} title={inAlbum && !isTask ? t("ไฟล์นี้อยู่ในอัลบั้มของโพสต์", "This file is in the post's album") : undefined}>{isTask ? t("งาน", "task") : inAlbum ? t("อัลบั้ม", "album") : t("อัปเอง", "own")}</span>
                            {usedBy > 0 && <span className="absolute bottom-0.5 right-0.5 text-[8px] bg-emerald-600 text-white px-1 py-px rounded" title={t(`เลือกใช้ใน ${usedBy} แพลตฟอร์ม`, `Used by ${usedBy} platform(s)`)}>✓{usedBy}</span>}
                            {ownAtt?.drive_file_id && <span className="absolute bottom-0.5 left-0.5 text-[8px] bg-white/95 text-emerald-700 px-1 py-px rounded inline-flex items-center gap-0.5" title={t("มีต้นฉบับเต็มใน Google Drive", "Full original in Google Drive")}><Icon name="folder" size={8} />{t("ต้นฉบับ", "orig")}</span>}
                            <div className="absolute top-0.5 right-0.5 flex gap-0.5 opacity-0 group-hover:opacity-100">
                              {im.type !== "video" && <button onClick={() => copyImageUrl(im.key)} title={t("ก๊อปลิงก์รูป", "Copy image link")} className="h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-slate-600 text-[10px] shadow hover:text-violet-700"><Icon value="i:link" /></button>}
                              {driveId
                                ? <>
                                    <a href={driveFileViewUrl(driveId)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={t("เปิดต้นฉบับใน Google Drive", "Open the original in Google Drive")} className="h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-emerald-700 text-[10px] shadow hover:text-emerald-900"><Icon name="open" size={11} /></a>
                                    <a href={driveFileDownloadUrl(driveId, ownAtt?.file_name)} onClick={(e) => e.stopPropagation()} title={t("ดาวน์โหลดต้นฉบับ (ไฟล์เต็ม)", "Download the original (full file)")} className="h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-slate-600 text-[10px] shadow hover:text-violet-700"><Icon name="download" size={11} /></a>
                                  </>
                                : im.type !== "video" && <a href={r2ImageUrl(im.key) ?? "#"} download target="_blank" rel="noreferrer" title={t("ดาวน์โหลด", "Download")} className="h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-slate-600 text-[10px] shadow hover:text-violet-700">⬇</a>}
                              {im.type !== "video" && !im.key.startsWith("drive:") && <button onClick={(e) => { e.stopPropagation(); setEditImg({ key: im.key, name: ownAtt?.file_name ?? im.label ?? "image.jpg" }); }} title={t("แก้รูป: ครอป · เติมพื้น · ยางลบ (ได้ไฟล์ใหม่ ต้นฉบับยังอยู่)", "Edit: crop · fill · erase (saves a new file, keeps the original)")} className="h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-slate-600 hover:text-violet-700"><Icon value="i:pencil" /></button>}
                              {ownAtt && <button onClick={(e) => { e.stopPropagation(); setDelAtt({ id: ownAtt.id, label: ownAtt.file_name ?? ownAtt.label ?? im.key, drive: !!driveId && !inAlbum, album: inAlbum }); }} title={t("ลบไฟล์นี้ (เฉพาะที่อัปเอง)", "Delete this file (own uploads only)")} className="h-5 w-5 flex items-center justify-center bg-white/90 rounded-full text-rose-600 text-[10px] shadow hover:bg-rose-50">✕</button>}
                            </div>
                          </div>
                        ); })}
                      {!mediaAdd && postImages.length > 8 && (
                        <button onClick={() => setMediaAdd(true)} className="aspect-square rounded-lg border border-dashed border-slate-300 text-xs text-slate-500 hover:border-violet-300 hover:text-violet-700">+{postImages.length - 8}</button>
                      )}
                    </div>
                  )}
                  {(pathItems.length > 0 || mediaAdd) && (
                    <div className="mt-2 space-y-1">
                      <p className="text-[11px] text-slate-400"><Icon value="i:folder-open" className="mr-1" />{t("Path ไฟล์ — คัดลอกไปวางในช่องเลือกไฟล์ตอนอัปขึ้นแพลตฟอร์ม", "File paths — copy & paste into the upload file picker")}</p>
                      {pathItems.map((p) => (
                        <div key={p.path} className="group/pt flex items-center gap-1.5 text-[11px]">
                          {/^https?:\/\//i.test(p.path)
                            ? <a href={p.path} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-violet-700 hover:underline" title={p.path}><Icon value="i:link" className="mr-1" />{p.path}</a>
                            : <span className="min-w-0 flex-1 truncate font-mono text-slate-700" title={p.path}><Icon value="i:folder-open" className="mr-1" />{p.path}</span>}
                          <span className="shrink-0 max-w-[40%] truncate text-[10px] text-slate-400" title={p.label ?? ""}>{p.label}</span>
                          <CopyButton value={p.path} title={t(`คัดลอก path: ${p.path}`, `Copy path: ${p.path}`)} className="!w-5 !h-5" />
                          {p.attId && <button onClick={() => setDelAtt({ id: p.attId as string, label: p.path })} title={t("เอา path นี้ออก", "Remove this path")} className="shrink-0 text-slate-300 hover:text-rose-600 opacity-0 group-hover/pt:opacity-100">✕</button>}
                        </div>
                      ))}
                      {mediaAdd && <AddPathForm onAdd={onAddPath} say={(type, m) => pushToast(type, m)} />}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500 flex-wrap">
                    <span className="bg-slate-100 rounded-full px-2 py-0.5">{t("จากงาน", "From task")} {taskMedia.images.length}</span>
                    <span className="bg-slate-100 rounded-full px-2 py-0.5">{t("อัปเอง", "Own")} {ownFiles}</span>
                    {linkFiles > 0 && <span className="bg-slate-100 rounded-full px-2 py-0.5">{t("ลิงก์", "Links")} {linkFiles}</span>}
                    {pathItems.length > 0 && <span className="bg-slate-100 rounded-full px-2 py-0.5">Path {pathItems.length}</span>}
                    <span className="ml-auto text-slate-300">{t("เลือกรูปที่จะลงแต่ละแพลตฟอร์มได้ที่การ์ดด้านล่าง", "Pick images per platform in the cards below")}</span>
                  </div>
                  {mediaAdd && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <ContentAttachments attachments={attachments} hideImageList onAttachImage={onAttachImage} onUploadVideo={onUploadVideo} onAddLink={onAddLink} onAddDriveVideo={onAddDriveVideo} onAddDriveImages={onAddDriveImages} onDelete={(id) => onDelAttachment(id)} pushToast={pushToast} driveReady={!!driveInfo?.ok} imageInbox={imageInbox} onImageInboxTaken={() => setImageInbox(null)} parentDrop />
                    </div>
                  )}
                </>
              )}
            </div>)}
          </>);
          const platRowEl = (<>
            {(() => {
              const brandAllow = brandId ? bpMap[brandId] : undefined;
              // แพลตฟอร์มที่คอนเทนต์นี้ "ลงอยู่แล้ว" แต่ถูกปิดใช้ในตั้งค่า (เช่น Instagram/X/Pinterest) ต้องยังโผล่ในแถวนี้ ไม่งั้นมีการ์ดแต่กดเอาออกไม่ได้
              const inUseHidden = contentPlatforms.filter((v) => !platforms.some((p) => p.value === v)).map((v) => { const m = platformMeta(v); return { value: v, label: platformLabel(v), color: m?.color ?? null, icon: m?.icon ?? null, icon_key: m?.icon_key ?? null, inactive: true }; });
              const ordered = [...platforms.map((p) => ({ ...p, inactive: false })), ...inUseHidden].sort((a, b) => {
                const ra = contentPlatforms.includes(a.value) ? 0 : brandAllow?.includes(a.value) ? 1 : 2;
                const rb = contentPlatforms.includes(b.value) ? 0 : brandAllow?.includes(b.value) ? 1 : 2;
                return ra - rb;
              });
              return (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-slate-400 mr-0.5">{t("ลงที่:", "Post to:")}</span>
                  {ordered.map((p) => {
                    const on = contentPlatforms.includes(p.value); const st = postStatus[p.value] ?? "todo"; const isBrand = !!brandAllow?.includes(p.value);
                    return (
                      <button key={p.value} type="button" disabled={platBusy} onClick={() => togglePlatform(p.value)}
                        title={p.inactive ? t(`${p.label} ถูกปิดใช้ในตั้งค่าแพลตฟอร์ม — ยังเอาออกจากคอนเทนต์นี้ได้ · เปิดใช้ที่ ตั้งค่า → แพลตฟอร์ม`, `${p.label} is disabled in settings — you can still remove it here`) : on ? t("กดเพื่อเอาออก (ไม่ลงที่นี่)", "Click to remove") : t(`กดเพื่อลงที่ ${p.label}${isBrand ? " (แบรนด์นี้ลงประจำ)" : ""}`, `Click to add ${p.label}`)}
                        className={`h-8 pl-1.5 pr-2.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${on ? "bg-violet-600 text-white border-violet-600 shadow-sm" : isBrand ? "bg-white text-slate-700 border-violet-200 hover:border-violet-400" : "bg-white text-slate-500 border-slate-200 hover:border-slate-400"}`}>
                        {(p.icon_key || p.icon) && <PlatformChip code={p.value} iconOnly />}
                        {p.label}{p.inactive && <span className="text-[9px] opacity-70">({t("ปิดใช้", "off")})</span>}
                        {on
                          ? <span className={`h-2 w-2 rounded-full ${st === "posted" || st === "scheduled" ? "bg-emerald-400" : st === "failed" ? "bg-rose-500" : st === "skip" ? "bg-slate-300" : "bg-amber-300"}`} title={st === "posted" ? t("โพสต์แล้ว", "Posted") : st === "scheduled" ? t("ตั้งเวลาแล้ว", "Scheduled") : st === "failed" ? t("โพสต์อัตโนมัติไม่สำเร็จ", "Auto-post failed") : st === "skip" ? t("ข้าม", "Skipped") : t("ยังไม่โพสต์", "Not posted")} />
                          : <span className="text-[10px] text-slate-300">＋</span>}
                      </button>
                    );
                  })}
                  {brandAllow && brandAllow.length > 0 && (
                    <button type="button" disabled={platBusy} onClick={() => void applyPlatforms([...new Set([...brandAllow, ...contentPlatforms.filter((p) => caps.find((c) => c.platform === p)?.caption?.trim())])])}
                      title={t("ติ๊กแพลตฟอร์มประจำของแบรนด์นี้ (ตัวที่มีแคปชั่นแล้วคงไว้)", "Select this brand's default platforms (keeps ones with captions)")}
                      className="h-8 px-2.5 rounded-full text-[11px] text-violet-700 border border-dashed border-violet-300 hover:bg-violet-50 disabled:opacity-60"><Icon value="i:sparkles" className="mr-1" />{t("ติ๊กตามแบรนด์", "Brand defaults")}</button>
                  )}
                </div>
              );
            })()}
          </>);
          const platHeadEl = (<>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-sm font-semibold text-slate-700">{t("แพลตฟอร์ม", "Platforms")} <span className="text-[11px] font-normal text-slate-400">{caps.length} {t("ช่อง", "channels")} · {t("โพสต์แล้ว", "posted")} {doneCount}/{totalCount}</span></p>
              <CaptionToolbar pinned={pinnedTools} onSavePinned={savePinnedTools} actions={[
                ...(caps.length > 0 ? capDraft.actions : []),
                // ปุ่ม "AI เขียนหลายแบบ" ย้ายไปรวมที่ปุ่มใหญ่ + ⚙ ตั้งค่า AI (เลือก เขียนกี่แบบ) — 2026-12-15
                ...(caps.length > 1 ? [{
                  key: "expand",
                  label: openPlats.size === caps.length ? t("⊟ พับทั้งหมด", "⊟ Collapse all") : t("⊞ กางทั้งหมด", "⊞ Expand all"),
                  onClick: () => setOpenPlats(openPlats.size === caps.length ? new Set() : new Set(caps.map((c) => c.platform))),
                }] : []),
                { key: "copy_prompt", icon: "i:clipboard-list", label: t("คัดลอกพรอมต์", "Copy prompt"), onClick: copyPrompt },
                { key: "prompt_cfg", icon: "i:pencil", label: t("พรอมต์/แฮชแท็ก", "Prompt/Hashtags"), onClick: () => setCfgOpen(true) },
                { key: "platform_cfg", icon: "i:settings", label: t("ตั้งค่าแพลตฟอร์ม", "Platform settings"), onClick: () => setPsOpen(true) },
                { key: "templates", icon: "i:notes", label: t("แม่แบบ", "Templates"), onClick: () => setTplSettingsOpen(true) },
                { key: "hashtags", icon: "i:tag", label: t("คลังแฮชแท็ก", "Hashtag library"), onClick: () => setHashOpen(true) },
              ]} />
            </div>
          </>);
          const capsEl = (<>
            {caps.length > 0 && capDraft.banner}
            {captionUrls.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none" title={t(`ลิงก์ร้าน (TikTok/Shopee/Lazada/LINE) ในข้อความที่จะโพสต์ → ${SHORT_LINK_DISPLAY}xxxxx · ปิด = ใช้ลิงก์ยาวเหมือนเดิม`, `Shop links in the post text become ${SHORT_LINK_DISPLAY}xxxxx · off = keep long links`)}>
                  <input type="checkbox" className="accent-violet-600" checked={autoShort} onChange={(e) => setAutoShort(e.target.checked)} />
                  <Icon name="link" /> {t("ย่อลิงก์ร้านอัตโนมัติ", "Auto-shorten shop links")}
                </label>
                {autoShort && shortCount > 0 && <span className="rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5">{t(`ย่อแล้ว ${shortCount} ลิงก์`, `${shortCount} shortened`)}</span>}
                <a href="/tasks/short-links" target="_blank" rel="noreferrer" className="text-violet-600 hover:underline">{t("ดูยอดคลิก", "View clicks")}</a>
              </div>
            )}
            {caps.length === 0 ? (
              <div className="text-sm text-slate-400 italic rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center"><Icon value="i:pointer" className="mr-1" />{t("ยังไม่ได้เลือกว่าจะลงที่ไหน — กดปุ่มแพลตฟอร์มด้านบนเพื่อเพิ่มการ์ดแคปชั่น", "Nothing selected yet — click a platform above to add its caption card")}</div>
            ) : (
              <div className="space-y-1.5">
                {isWide && caps.length > 1 && (
                  <ScrollTabs activeKey={caps.some((c) => c.platform === capTab) ? capTab : caps[0].platform} onChange={setCapTab} ariaLabel={t("แคปชั่นแต่ละแพลตฟอร์ม", "Caption per platform")}
                    items={caps.map((c) => ({ key: c.platform, label: platformLabel(c.platform), count: (c.caption ?? "").trim() ? "✓" : "•" }))} />
                )}
                {(isWide ? caps.filter((c, i) => (caps.some((x) => x.platform === capTab) ? c.platform === capTab : i === 0)) : caps).map((c) => <CaptionCard key={c.platform} open={isWide || openPlats.has(c.platform)} onToggle={() => { if (!isWide) togglePlat(c.platform); }} contentId={contentId} canAi={canAiCaption} aiBusy={aiAllBusy} onAiWrite={() => setAiModal({ platforms: [c.platform] })} format={platformFormats[c.platform]} onSetFormat={(v) => setPlatformFormats((m) => { const n = { ...m }; if (v) n[c.platform] = v; else delete n[c.platform]; return n; })} cap={c} templates={templates} sharedVars={captionVars} brandId={brandId} setting={pset[c.platform]} onChange={(patch) => { setCap(c.platform, patch); setTouchedCaps((s) => { const n = new Set(s); if ("caption" in patch) n.add(`${c.platform}|caption`); if ("hashtags" in patch) n.add(`${c.platform}|hashtags`); return n; }); }} onOpenSettings={() => setPsOpen(true)} onApplyAll={caps.length > 1 ? openApplyAll : undefined} onPullFrom={caps.length > 1 ? () => setPullTo(c.platform) : undefined} paths={pathItems} onAddPath={onAddPath} fallbackImages={contentImageKeys} postStatus={postStatus[c.platform] ?? "todo"} postedUrl={postedLinks[c.platform] ?? ""} onSetStatus={(s) => setPlatStatus(c.platform, s)} onSetPostedUrl={(url) => setPlatPostedUrl(c.platform, url)} onCommitPostedUrl={persistPostedLinks} onRequestPost={(text) => setPostModal({ platform: c.platform, captionText: text })} canAuto={autoConnected(c.platform)} autoLabel={c.platform === "facebook" ? "Facebook" : c.platform === "instagram" ? "Instagram" : undefined}
                  connInfo={metaProblem && (c.platform === "facebook" || c.platform === "instagram")
                    ? { connected: false, label: t(`การเชื่อมต่อใช้ไม่ได้ตอนนี้ — ปุ่มโพสต์เป็นโหมดมือ · ${metaProblem}`, `Connection broken — manual mode · ${metaProblem}`), href: "/admin/platform-accounts" }
                    : c.platform === "facebook"
                    ? (metaStatus.facebook?.connected
                      ? { connected: true, label: t(`เชื่อมเพจแล้ว: ${metaStatus.facebook.page_name ?? "-"} — กดโพสต์ขึ้นเพจนี้ได้เลย`, `Connected page: ${metaStatus.facebook.page_name ?? "-"}`), href: "/admin/platform-accounts" }
                      : { connected: false, label: brandId ? t("ยังไม่เชื่อมเพจ Facebook ของแบรนด์นี้ — ปุ่มโพสต์จะเป็นโหมดมือ (คัดลอก+เปิดหน้า)", "Facebook page not connected for this brand — manual mode") : t("เลือกแบรนด์ก่อน ระบบถึงจะรู้ว่าเชื่อมเพจไหน", "Pick a brand first"), href: "/admin/platform-accounts" })
                    : c.platform === "instagram"
                      ? (metaStatus.instagram?.connected
                        ? { connected: true, label: t(`เชื่อม Instagram แล้ว (ผ่านเพจ ${metaStatus.facebook?.page_name ?? "-"})`, `Instagram connected (via page ${metaStatus.facebook?.page_name ?? "-"})`), href: "/admin/platform-accounts" }
                        : { connected: false, label: t("ยังไม่เชื่อม Instagram — ต้องเชื่อมเพจ Facebook ที่ผูกบัญชี IG ธุรกิจ", "Instagram not connected — link an FB page with an IG business account"), href: "/admin/platform-accounts" })
                      : undefined}
                  footer={capDraft.cardTools(c, { useCaption: pset[c.platform]?.use_caption !== false, useHashtags: pset[c.platform]?.use_hashtags !== false, posted: ["posted", "scheduled"].includes(postStatus[c.platform] ?? ""), onChange: (patch) => { setCap(c.platform, patch); setTouchedCaps((st) => { const n = new Set(st); if ("caption" in patch) n.add(`${c.platform}|caption`); if ("hashtags" in patch) n.add(`${c.platform}|hashtags`); return n; }); } })} postImages={postImages} selectedImages={selectedFor(c.platform)} onToggleImage={(key) => togglePlatformImage(c.platform, key)} onSetMain={(key) => setPlatformMainImage(c.platform, key)} pushToast={pushToast}
                  pageName={(c.platform === "facebook" || c.platform === "instagram") ? (metaStatus.facebook?.page_name ?? brandLabel) : brandLabel} avatarUrl={brands.find((b) => b.id === brandId)?.logo_url ?? null} />)}
              </div>
            )}
          </>);
          const linksEl = (<>
            {!isHidden(dth, "links") && (<div id="content-links-section">
            <CSection title={cLabelOf("links")} order={cOrderOf("links")} collapsed={coll("links")} onToggle={() => toggleColl("links")}
              right={(sharedVars0.link_items?.length ?? 0) > 0 ? <span className="text-[11px] text-slate-400">{sharedVars0.link_items?.length}</span> : undefined}>
              <div className="space-y-1.5">
                {/* ร้านหลัก: สวิตช์ = โชว์ในแคปชั่นโพสต์นี้ · ช่องลิงก์ว่าง = ใช้ลิงก์จากร้านให้เอง · ร้านที่ไม่ได้ลงขาย = เทา */}
                {LINK_ORDER.map((pf) => {
                  const e = links.find((x) => x.platform === pf);
                  const auto = shopLinks?.find((x) => x.platform === pf)?.url ?? null;
                  const has = !!(auto || (e?.url ?? "").trim());
                  const onNow = has && !e?.off;
                  const patch = (p: Partial<{ url: string; off: boolean }>) => setLinks((ls) => {
                    const i = ls.findIndex((x) => x.platform === pf);
                    const next = { platform: pf, url: "", ...(i >= 0 ? ls[i] : {}), ...p };
                    if (!next.url.trim() && !next.off) return ls.filter((_, j) => j !== i);
                    return i >= 0 ? ls.map((x, j) => (j === i ? next : x)) : [...ls, next];
                  });
                  return (
                    <div key={pf} className={`flex items-center gap-2 ${has ? "" : "opacity-50"}`}>
                      <button type="button" role="switch" aria-checked={onNow} disabled={!has} onClick={() => patch({ off: onNow })} title={has ? (onNow ? t("โชว์ในแคปชั่นโพสต์นี้ — กดเพื่อซ่อน", "Shown in this post — click to hide") : t("ซ่อนในโพสต์นี้ — กดเพื่อโชว์", "Hidden in this post — click to show")) : t("สินค้านี้ยังไม่ลงร้านนี้", "Not listed on this shop")}
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${onNow ? "bg-violet-600" : "bg-slate-300"} disabled:cursor-not-allowed`}>
                        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${onNow ? "left-[18px]" : "left-0.5"}`} />
                      </button>
                      <span className="w-24 shrink-0 text-xs font-medium text-slate-600">{pf === "website" ? t("เว็บไซต์", "Website") : LINK_LABEL[pf]}</span>
                      <ERPInput value={e?.url ?? ""} onChange={(ev) => patch({ url: ev.target.value })} placeholder={auto ? t(`อัตโนมัติ: ${auto}`, `Auto: ${auto}`) : t("ยังไม่ลงร้านนี้ — วางลิงก์เองได้", "Not listed — paste a link")} />
                    </div>
                  );
                })}
                {/* ลิงก์อื่นที่พิมพ์เอง (แพลตฟอร์มนอกรายการหลัก) */}
                {links.map((l, i) => (LINK_ORDER as readonly string[]).includes(l.platform) ? null : (
                  <div key={i} className="flex gap-2">
                    <select value={l.platform} onChange={(e) => setLinks((ls) => ls.map((x, j) => j === i ? { ...x, platform: e.target.value } : x))} className="h-9 border border-slate-200 rounded-lg px-2 text-sm w-32">
                      {platforms.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                    <ERPInput value={l.url} onChange={(e) => setLinks((ls) => ls.map((x, j) => j === i ? { ...x, url: e.target.value } : x))} placeholder="https://..." />
                    <button onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))} className="h-9 px-2 text-slate-400 hover:text-red-500">✕</button>
                  </div>
                ))}
                <button onClick={() => setLinks((ls) => [...ls, { platform: platforms.find((p) => !(LINK_ORDER as readonly string[]).includes(p.value))?.value ?? "instagram", url: "" }])} className="text-sm text-violet-700 hover:underline">＋ {t("เพิ่มลิงก์อื่น", "Add another link")}</button>
                <div className="flex justify-end"><InfoHint label={t("ลิงก์เหล่านี้ใช้ทำอะไร", "What are these links for")}><span>{t("ใช้ใน {link} ของแคปชั่น · แม่แบบตั้งค่าเริ่มได้ว่าโชว์ร้านไหน · ย่อลิงก์ตามสวิตช์ “ย่อลิงก์ร้านอัตโนมัติ”", "Used in {link} · templates set default shops · shortened by the auto-shorten switch")}</span></InfoHint></div>
                {parent && <p className="text-[11px] text-slate-400"><Icon value="i:link" className="mr-1" />{t(`ลิงก์ Shopee / Lazada / TikTok จะบันทึกกลับไปที่ Parent ${parent.code} ด้วย — คอนเทนต์ครั้งหน้าของสินค้านี้มีลิงก์ให้ทันที`, `Shopee / Lazada / TikTok links are saved back to Parent ${parent.code} — future content gets them automatically`)}</p>}
              </div>
            </CSection></div>)}
          </>);
          const publishedEl = (<>
            {(status === "published") && <div><label className="text-xs text-slate-400">{t("ลิงก์โพสต์ที่เผยแพร่", "Published Post URL")}</label><ERPInput value={publishedUrl} onChange={(e) => setPublishedUrl(e.target.value)} placeholder="https://..." /></div>}
          </>);
          if (!isWide) return (
            <div className="flex-1 overflow-y-auto" style={{ ...drawerBgStyle(dth), zoom: drawerZoom(dth.size) }}>
              <div className={`flex flex-col ${densityPad(dth.density)} ${densityGap(dth.density)}`}>{briefEl}{productEl}</div>
              <div className={`${densityCls(dth.density)} bg-slate-50/40 border-t border-slate-200`}>
                <div className="space-y-3 mb-3">{mediaEl}</div>
                {capDraft.bigButton}{platHeadEl}{platRowEl}{capsEl}
                <div className="mt-3 space-y-3">{linksEl}{publishedEl}</div>
              </div>
            </div>
          );
          const enabledCaps = caps.filter((c) => (postStatus[c.platform] ?? "todo") !== "skip");
          const TABS: { key: DrawerTab; icon: string; label: string; badge?: string; warn?: boolean }[] = [
            { key: "overview", icon: "i:layout-grid", label: t("ภาพรวม", "Overview") },
            { key: "media", icon: "i:photo", label: t("รูป / วิดีโอ", "Media"), badge: postImages.length ? String(postImages.length) : undefined, warn: postImages.length === 0 },
            { key: "product", icon: "i:shopping-bag", label: t("สินค้า & ลิงก์", "Product & links"), warn: !hasProduct },
            { key: "caption", icon: "i:notes", label: t("แคปชั่น", "Caption"), badge: caps.length ? `${caps.filter((c) => (c.caption ?? "").trim()).length}/${caps.length}` : undefined },
            { key: "history", icon: "i:history", label: t("ประวัติ", "History") },
          ];
          return (
            <div className="flex-1 flex min-h-0" style={{ ...drawerBgStyle(dth), zoom: drawerZoom(dth.size) }}>
              <nav className="w-[176px] shrink-0 border-r border-slate-200 bg-slate-50/70 p-2 space-y-0.5 overflow-y-auto" aria-label={t("ส่วนของโพสต์", "Post sections")}>
                {TABS.map((tb) => (
                  <button key={tb.key} type="button" onClick={() => setDrawerTab(tb.key)}
                    className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${drawerTab === tb.key ? "bg-violet-100 text-violet-800 font-semibold" : "text-slate-600 hover:bg-white"}`}>
                    <Icon value={tb.icon} /><span className="flex-1 truncate">{tb.label}</span>
                    {tb.warn ? <span className="h-4 min-w-4 px-1 rounded-full bg-amber-100 text-amber-700 text-[10px] font-semibold inline-flex items-center justify-center">!</span>
                      : tb.badge ? <span className="rounded-full bg-slate-200 text-slate-600 text-[10px] font-semibold px-1.5">{tb.badge}</span> : null}
                  </button>
                ))}
              </nav>
              <div className={`flex-1 overflow-y-auto min-w-0 ${densityCls(dth.density)}`}>
                {drawerTab === "overview" && (<>
                  {briefEl}
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-700">{t("ลงที่ไหนบ้าง", "Where to post")}</p>
                    {platRowEl}
                  </div>
                  {enabledCaps.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                      {enabledCaps.map((c) => { const st = postStatus[c.platform] ?? "todo"; const hasCap = !!(c.caption ?? "").trim(); const nImg = selectedFor(c.platform).length || postImages.length; return (
                        <div key={c.platform} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
                          <PlatformChip code={c.platform} iconOnly /><span className="w-28 font-medium text-slate-700 truncate">{platformLabel(c.platform)}</span>
                          <button type="button" onClick={() => setDrawerTab("caption")} className={hasCap ? "text-emerald-700" : "text-amber-700"}>{hasCap ? t("แคปชั่น ✓", "Caption ✓") : t("ยังไม่มีแคปชั่น", "No caption")}</button>
                          <button type="button" onClick={() => setDrawerTab("media")} className={nImg ? "text-emerald-700" : "text-amber-700"}>{nImg ? t(`รูป ${nImg} ✓`, `${nImg} media ✓`) : t("ยังไม่มีรูป", "No media")}</button>
                          <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${st === "posted" ? "bg-emerald-50 text-emerald-700" : st === "scheduled" ? "bg-blue-50 text-blue-700" : st === "failed" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-500"}`}>
                            {st === "posted" ? t("โพสต์แล้ว", "Posted") : st === "scheduled" ? t("ตั้งคิวแล้ว", "Scheduled") : st === "failed" ? t("โพสต์ไม่สำเร็จ", "Failed") : t("ยังไม่โพสต์", "Not posted")}
                          </span>
                        </div>
                      ); })}
                    </div>
                  )}
                  <PostReadinessBox contentId={contentId} reloadKey={`${d?.updated_at ?? ""}|${jobs.length}`} />
                </>)}
                {drawerTab === "media" && (<>{mediaEl}
                  <MediaPlatformCheck platforms={enabledCaps.map((c) => c.platform)} allKeys={allPostKeys} selectedFor={selectedFor} onToggle={togglePlatformImage} mediaType={mediaTypeOf} platformLabel={platformLabel} />
                </>)}
                {drawerTab === "product" && (<>{productEl}{linksEl}</>)}
                {drawerTab === "caption" && (<>
                  {capDraft.bigButton}
                  {platHeadEl}
                  {enabledCaps.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[12px] text-slate-600">
                      <span className="font-medium">{t("แม่แบบเริ่มต้น:", "Default template:")}</span>
                      {enabledCaps.map((c) => { const k = pset[c.platform]?.template_key; const tp = k ? templates.find((x) => x.key === k) : null; return (
                        <span key={c.platform} className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2 py-0.5"><PlatformChip code={c.platform} iconOnly />{tp ? tp.label : t("ไม่ใช้แม่แบบ", "None")}</span>
                      ); })}
                      <button type="button" onClick={() => setPsOpen(true)} className="ml-auto text-violet-700 hover:underline"><Icon value="i:settings" className="mr-1" />{t("ตั้งแม่แบบต่อแพลตฟอร์ม", "Set per platform")}</button>
                      <button type="button" onClick={() => setTplSettingsOpen(true)} className="text-violet-700 hover:underline">{t("จัดการแม่แบบ", "Manage templates")}</button>
                      <InfoHint label={t("แม่แบบคืออะไร", "What is a template")}>{t("แม่แบบ = โครงแคปชั่นที่ระบบเติมชื่อสินค้า ราคา ลิงก์ให้ · แต่ละแพลตฟอร์มตั้งแม่แบบเริ่มต้นของตัวเองได้", "A template is a caption skeleton the system fills with product name, price and links · each platform can have its own default")}</InfoHint>
                    </div>
                  )}
                  {capsEl}{publishedEl}
                </>)}
                {drawerTab === "history" && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <RecordHistoryInline entityType="creative_content" entityId={contentId} emptyMessage={t("ยังไม่มีประวัติ", "No history yet")} />
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        <div className="border-t border-slate-200 px-6 py-4 shrink-0 flex items-center gap-2">
          <RowMenu up label={`⋯ ${t("เพิ่มเติม", "More")}`} items={[
            ...(!d.is_template ? [{ icon: "i:device-floppy", label: t("บันทึกเป็นเทมเพลต", "Save as template"), onClick: saveAsTemplate }] : []),
            ...(can("tasks.create") ? [{ icon: "i:notes", label: t("ใส่แผนงาน", "Add to plan"), onClick: () => setPlanOpen(true) }] : []),
            { icon: "i:trash", label: t("ลบคอนเทนต์นี้", "Delete this content"), onClick: () => (onDelete ? onDelete(d) : setConfirmDel(true)) },
          ]} />
          {/* 🔗 โพสต์นี้อยู่ในแผนงานทีมกี่งาน (ผูกจากกระดานแผนงาน / ใส่แผนงาน) — ไม่มี = ไม่โชว์ */}
          <PlanLinkedBadge kind="content" id={contentId} />
          <button onClick={requestClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 ml-auto">{t("ปิด", "Close")}</button>
          <button onClick={save} disabled={saving} title={t("เก็บงานไว้ก่อน ยังไม่โพสต์ (Ctrl+S)", "Keep as draft, not posted yet (Ctrl+S)")} style={{ color: btnBg(dth) }} className="h-9 px-4 text-sm font-semibold bg-white border border-violet-300 rounded-lg hover:bg-violet-50 disabled:opacity-50">{saving ? t("กำลังบันทึก...", "Saving...") : t("บันทึกร่าง", "Save draft")}</button>
          <button type="button" onClick={() => setPubOpen(true)} title={t("ตั้งเวลา / ตั้งคิว / โพสต์ — จบงานโพสต์นี้", "Schedule, queue or post")}
            className={`h-9 px-4 text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 ${jobs.some((j) => j.status === "queued") ? "border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100" : "bg-orange-600 text-white hover:bg-orange-700"}`}>
            <Icon value={jobs.some((j) => j.status === "queued") ? "i:clock" : "i:send"} />
            {jobs.some((j) => j.status === "queued") ? t(`ตั้งคิวแล้ว${schedLabel ? ` · ${schedLabel}` : ""}`, `Queued${schedLabel ? ` · ${schedLabel}` : ""}`) : t("โพสต์ / ตั้งเวลา", "Post / schedule")}
          </button>
        </div>
      </DrawerShell>

      {brandAsk && <BrandChangeModal brands={brands} current={brandId} initialPick={brandAsk.pick} caps={caps} postedPlatforms={contentPlatforms.filter((p) => postStatus[p] === "posted")}
        albumId={albumSync.albumId} canEditAlbum={can("assets.upload")} queued={jobs.some((j) => ["queued", "running", "processing"].includes(j.status))}
        onClose={() => setBrandAsk(null)} onConfirm={changeBrand} />}
      <ConfirmDialog open={!!platRemoveAsk} onClose={() => setPlatRemoveAsk(null)} variant="danger"
        onConfirm={() => { const p = platRemoveAsk; setPlatRemoveAsk(null); if (p && d) void applyPlatforms((d.platforms ?? []).filter((x) => x !== p)); }}
        title={t(`เอา ${platRemoveAsk ? platformLabel(platRemoveAsk) : ""} ออกจากคอนเทนต์นี้`, `Remove ${platRemoveAsk ? platformLabel(platRemoveAsk) : ""}`)}
        message={<span>{t("แพลตฟอร์มนี้มีแคปชั่น/สถานะโพสต์อยู่แล้ว — ถ้าเอาออก แคปชั่นที่เขียนไว้จะถูกลบด้วย (เพิ่มกลับได้ แต่ต้องเขียนใหม่)", "This platform already has a caption or post status — removing it deletes the caption (you can re-add, but will need to rewrite)")}</span>}
        confirmText={t("เอาออก", "Remove")} />
      {albumSync.ui}
      {editImg && (
        <ImageEditor open src={r2ImageUrl(editImg.key, 2400) ?? ""} fileName={editImg.name} zIndex={10000} onClose={() => setEditImg(null)}
          onSave={async (r) => {
            const up = await uploadPreparedImage(new File([r.blob], r.fileName, { type: r.type }), { fileName: r.fileName });
            await onAttachImage(up);
            setEditImg(null);
            pushToast("success", t("บันทึกรูปที่แก้เป็นไฟล์ใหม่แล้ว (ต้นฉบับยังอยู่)", "Saved the edit as a new file (original kept)"));
          }} />
      )}
      {pubOpen && (
        <ERPModal open onClose={() => setPubOpen(false)} size="lg" title={t("โพสต์ / ตั้งเวลา", "Post / schedule")}>
          <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:calendar" />{t("เวลาโพสต์", "Post time")}</label>
                <button type="button" onClick={() => setRecOpen(true)} className="text-[11px] text-violet-700 hover:underline"><Icon value="i:settings" className="mr-1" />{t("เวลาแนะนำ", "Suggested times")}</button>
              </div>
              <div className="mt-1.5"><ERPDateTime24 value={scheduledAt} onChange={changeSchedule} /></div>
              <PostSlotRow value={scheduledAt} rec={recTimes} excludeId={contentId} onPick={applyRecommendedTime} autoNote={schedNote} />
              {/* ✅ เช็คความพร้อมก่อนโพสต์ (ตัวเดียวกับผู้ช่วย AI) — เช็คจากข้อมูลที่บันทึกแล้ว · โหลดใหม่เมื่อบันทึก/คิวเปลี่ยน */}
              <div className="mt-2"><PostReadinessBox contentId={contentId} reloadKey={`${d?.updated_at ?? ""}|${jobs.length}`} /></div>
              <PublishQueueBox jobs={jobs} latestCaptions={latestCaptions} canEdit={can("tasks.edit")} canQueueAll={queueOptions.some((o) => !o.blocked)}
                onChanged={() => { void loadJobs(); void getContent(contentId).then((dd) => setPostStatus((dd.post_status ?? {}) as Record<string, string>)).catch(() => {}); }}
                onQueueAll={() => setQueueAllOpen(true)} pushToast={pushToast} />
              {/* 📲 ลง Story เพิ่ม (FB + IG) — แยกจากโพสต์ปกติ · ผลเก็บ post_status.<platform>_story · 💬 ร่าง LINE Broadcast */}
              {can("tasks.edit") && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setLineOpen(true)} title={t("ระบบร่างข้อความ+รูปให้ แล้วคัดลอกไปส่งเองใน LINE OA", "Draft text + images to send in LINE OA")}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100"><Icon value="i:message-circle" />{t("ร่าง LINE Broadcast", "Draft LINE broadcast")}</button>
                </div>
              )}
            <div className="flex justify-end pt-1"><button type="button" onClick={() => setPubOpen(false)} className="h-9 px-4 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button></div>
          </div>
        </ERPModal>
      )}
      <ConfirmDialog open={!!delAtt} onClose={() => { setDelAtt(null); setDelDrive(false); }} onConfirm={async () => { if (!delAtt) return; const id = delAtt.id; const trash = !!delAtt.drive && delDrive; setDelAtt(null); setDelDrive(false); try { await onDelAttachment(id, trash); pushToast("success", trash ? t("ลบไฟล์แล้ว · ต้นฉบับใน Drive ไปอยู่ถังขยะ", "Deleted · Drive original moved to trash") : t("ลบไฟล์แล้ว", "File deleted")); } catch (e) { pushToast("error", (e as Error).message); } }}
        title={t("ลบไฟล์ออกจากคอนเทนต์", "Remove file")} confirmText={t("ลบ", "Delete")} variant="danger"
        message={<span className="block space-y-2">
          <span className="block">{t("ลบ", "Delete")} <span className="font-medium">{delAtt?.label}</span> {t("ออกจากคอนเทนต์นี้? (รูปจากงานไม่ได้รับผลกระทบ)", "from this content? (task images are unaffected)")}</span>
          {delAtt?.album && <span className="block text-sm text-emerald-700">{t("เอาออกจากโพสต์นี้อย่างเดียว — รูปในอัลบั้มยังอยู่", "Removed from this post only — the album copy stays")}</span>}
          {delAtt?.drive && (
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={delDrive} onChange={(e) => setDelDrive(e.target.checked)} className="mt-0.5" />
              <span>{t("ย้ายต้นฉบับใน Google Drive ไปถังขยะด้วย (กู้คืนได้ใน Drive) — ไม่ติ๊ก = เก็บต้นฉบับไว้", "Also move the Drive original to trash (recoverable in Drive) — unticked = keep it")}</span>
            </label>
          )}
        </span>} />
      {planOpen && <AddToPlanModal open defaultTitle={t(`โพสต์: ${d.title}`, `Post: ${d.title}`)} source={{ label: d.title || t("โพสต์", "Post"), href: `/tasks/content-calendar?content=${encodeURIComponent(contentId)}` }} onClose={() => setPlanOpen(false)} />}
      {cfgOpen && <CaptionConfigModal cfg={capCfg} brandId={brandId} brandLabel={brandLabel} platforms={platforms} onClose={() => setCfgOpen(false)} onSaved={(v) => { setCapCfg(v); setCfgOpen(false); }} pushToast={pushToast} />}
      {tplSettingsOpen && <CaptionTemplateSettings brandId={brandId} brandLabel={brandLabel} liveVars={sharedVars0} onClose={() => setTplSettingsOpen(false)} onSaved={() => { setTplSettingsOpen(false); loadTemplates(); }} pushToast={pushToast} />}
      {psOpen && <PlatformSettingsModal platforms={platforms} templates={templates} settings={pset} brands={brands} onClose={() => setPsOpen(false)} onSaved={(v) => { setPset(v); mutateSWR(PLATFORM_SETTINGS_SWR_KEY, v); setPsOpen(false); }} pushToast={pushToast} />}
      {recOpen && <RecommendedTimesModal initial={recTimes} onClose={() => setRecOpen(false)} onSaved={(v) => { setRecTimes(v); setRecOpen(false); }} pushToast={pushToast} />}
      {hashOpen && <HashtagLibraryModal brandId={brandId} onClose={() => setHashOpen(false)} pushToast={pushToast} />}
      {/* ป๊อป AI เขียนแคปชั่น (ใส่คำสั่งเพิ่มได้) — เปิดจากปุ่มหัวคอลัมน์ หรือปุ่ม ✨ ของช่องใดช่องหนึ่ง */}
      {capDraft.modals}
      {aiModal && contentId && (
        <AiCaptionStudio contentId={contentId} brandId={brandId}
          platforms={aiModal.platforms.map((p) => ({ code: p, label: platformLabel(p) }))}
          onClose={() => setAiModal(null)}
          onApply={applyAiCaptions} />
      )}
      {lineOpen && (
        <LineBroadcastModal open title={d?.title ?? ""} captions={latestCaptions} media={postImages}
          link={postedLinks.facebook || postedLinks.website || null} pushToast={pushToast} onClose={() => setLineOpen(false)} />
      )}
      {(storyOpen || storyFull) && (
        <StoryPostModal open contentId={contentId} media={postImages}
          canPost={{ facebook: autoConnected("facebook"), instagram: autoConnected("instagram") }}
          initialRunAt={storyFull?.runAt ?? null} initialPlats={storyFull?.platforms}
          storyStatus={postStatus} pushToast={pushToast} onClose={() => { setStoryOpen(false); setStoryFull(null); void storyCtl.reload(); }}
          onDone={() => { void storyCtl.reload(); void getContent(contentId).then((dd) => { setPostStatus((dd.post_status ?? {}) as Record<string, string>); setPostedLinks((dd.posted_links ?? {}) as Record<string, string>); }).catch(() => {}); onChanged?.(); }} />
      )}
      {queueAllOpen && (
        <QueueAllModal options={queueOptions} defaultRunAt={scheduledAt} busy={posting === "queue"} onClose={() => setQueueAllOpen(false)}
          onSubmit={(items) => { void queuePosts(items).then((ok) => { if (ok) setQueueAllOpen(false); }); }} />
      )}
      {postModal && (
        <PostConfirmModal
          platform={postModal.platform}
          connected={autoConnected(postModal.platform)}
          pageName={metaStatus.facebook?.page_name}
          avatarUrl={brands.find((b) => b.id === brandId)?.logo_url ?? null}
          captionText={postModal.captionText}
          images={postImages}
          defaultSelected={selectedFor(postModal.platform)}
          scheduledAtLocal={postModal.voice?.at || scheduledAt}
          initialAlso={postModal.voice?.also}
          initialMode={postModal.voice?.at ? "queue" : undefined}
          format={platformFormats[postModal.platform]}
          busy={publishing.includes(postModal.platform) || posting === "queue"}
          also={(() => { const o = otherPlatform(postModal.platform); return o ? { platform: o, label: o === "facebook" ? "Facebook" : "Instagram", blocked: alsoBlocked(o) ?? (publishing.includes(o) ? t("กำลังโพสต์อยู่", "Already posting") : null) } : null; })()}
          onClose={() => setPostModal(null)}
          onPublish={(keys, sched, fmt, fit, useOriginal, alsoP) => {
            setPlatformFormats((m) => { const n = { ...m }; if (fmt) n[postModal.platform] = fmt; else delete n[postModal.platform]; return n; });
            runPublish(postModal.platform, postModal.captionText, keys, sched, fmt, fit, useOriginal);
            if (alsoP) runPublish(alsoP, latestCaptions[alsoP] ?? "", keys, null, platformFormats[alsoP], alsoFit(alsoP), useOriginal);
            setPostModal(null);   // ปิดทันที — ดูความคืบหน้าที่กล่องมุมขวาล่าง
          }}
          onQueue={(keys, runAtLocal, fmt, fit, useOriginal, alsoP) => {
            setPlatformFormats((m) => { const n = { ...m }; if (fmt) n[postModal.platform] = fmt; else delete n[postModal.platform]; return n; });
            if (alsoP) {
              const runAt = new Date(runAtLocal).toISOString();
              void queuePosts([
                { platform: postModal.platform, format: fmt || null, caption_text: postModal.captionText, media: toPostMedia(keys, fit, useOriginal), run_at: runAt },
                { platform: alsoP, format: platformFormats[alsoP] || null, caption_text: latestCaptions[alsoP] ?? "", media: toPostMedia(keys, alsoFit(alsoP), useOriginal), run_at: runAt },
              ]).then((ok) => { if (ok) setPostModal(null); });
            } else void runQueue(postModal.platform, postModal.captionText, keys, runAtLocal, fmt, fit, useOriginal);
          }}
          onAddDriveImages={onAddDriveImages} pushToast={pushToast}
          onManual={() => manualPost(postModal.platform, postModal.captionText)}
        />
      )}
      {applyFrom && (
        <ERPModal open onClose={() => setApplyFrom(null)} size="sm" title={t("ใช้แคปชั่น/แฮชแท็กนี้กับแพลตฟอร์มอื่น", "Apply to other platforms")}>
          <div className="space-y-2">
            <p className="text-[11px] text-slate-400">{t("คัดลอกจาก", "Copy from")} <span className="font-medium text-slate-600">{platformLabel(applyFrom)}</span></p>
            <button onClick={() => applyCapToAll(applyFrom, "empty")} className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:bg-violet-50 hover:border-violet-300 text-sm"><Icon value="i:circle-check" className="mr-1" />{t("แทนแค่ช่องที่ยังว่าง", "Only empty fields")}<span className="block text-[11px] text-slate-400">{t("ปลอดภัยสุด — ไม่ทับที่มีข้อความแล้ว", "Safest — won't touch filled fields")}</span></button>
            <button onClick={() => applyCapToAll(applyFrom, "except_edited")} className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:bg-violet-50 hover:border-violet-300 text-sm"><Icon value="i:pencil" className="mr-1" />{t("แทนทุกอัน ยกเว้นอันที่แก้เอง", "All except manually edited")}<span className="block text-[11px] text-slate-400">{t("ทับค่าจากแม่แบบ/อัตโนมัติ แต่เก็บที่พิมพ์เอง", "Overwrite auto/template values, keep your edits")}</span></button>
            <button onClick={() => applyCapToAll(applyFrom, "all")} className="w-full text-left px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-sm"><Icon value="i:alert-triangle" className="mr-1" />{t("แทนทุกอัน", "Replace all")}<span className="block text-[11px] text-red-400">{t("ทับทุกช่อง รวมที่กรอกไว้แล้ว", "Overwrites everything, including filled")}</span></button>
            <div className="flex justify-end pt-1"><button onClick={() => setApplyFrom(null)} className="h-9 px-4 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button></div>
          </div>
        </ERPModal>
      )}
      {pullTo && <PullCaptionModal target={pullTo} caps={caps} settings={pset} onClose={() => setPullTo(null)} onApply={(from, opts) => pullCaption(pullTo, from, opts)} />}
      <ImageLightbox images={lbImages.map((im) => ({ url: r2ImageUrl(im.key, 1600) ?? "", label: im.label }))} index={tmLb} onClose={() => setTmLb(-1)} onIndex={setTmLb} />
      {/* แก้สินค้าใน drawer แล้ว → โหลดราคา/สี/รูปใหม่ทั้งตอนบันทึกและตอนปิด (เผื่อแก้ SKU ลูกใน drawer ซ้อน) */}
      {openParentId && <MasterRecordDrawer moduleKey="parent-skus-v2" apiPath="parent-skus" recordId={openParentId} onClose={() => { setOpenParentId(null); void reloadProduct(); }} onChanged={() => void reloadProduct()} />}
      <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} onConfirm={doDelete}
        title={t("ลบคอนเทนต์", "Delete Content")} message={<span>{t("ต้องการลบ", "Delete")} <span className="font-semibold">{d.title}</span> {t("ใช่ไหม? (ย้ายไปถังขยะ — กด ย้อนกลับ ในแจ้งผลได้ทันที)", "? (moves to trash — you can undo right after)")}</span>} confirmText={deleting ? "..." : t("ลบ", "Delete")} variant="danger" />
    </>
  );
}
