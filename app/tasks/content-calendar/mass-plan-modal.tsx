"use client";
/**
 * วางแผนแบบ Mass — ป๊อปในปฏิทินคอนเทนต์ (ปุ่ม "วางแผนแบบ Mass" ข้าง "+ สร้างคอนเทนต์")
 *   1) ตั้งโจทย์: แบรนด์ · ช่วงวัน · แพลตฟอร์ม + ความถี่ต่อแพลตฟอร์ม (ครั้ง/สัปดาห์ หรือ /เดือน · เริ่มที่ไม่ติ๊ก) · แนว · สินค้า/แคมเปญ
 *      การ์ดรู้จักแบรนด์ (ของกลาง ../content/brand-profile-modal) + เทรนด์: ให้ AI ข้างนอกค้นเว็บเอง (ติ๊ก) และ/หรือ เทรนด์จากบอร์ด 🔥
 *      สินค้า: เลือกรุ่นจาก SKU การตลาด (ป๊อปกลาง MarketingSkuPickerModal) → AI ใส่ "รหัสสินค้า" ต่อโพสต์ → ลงปฏิทินแล้วผูกสินค้าให้
 *      บอร์ดเทรนด์: ติ๊กเลือกเองได้ (ค่าตั้งต้น = มาแรง/กำลังมา ที่ยังไม่หมดอายุในช่วงนี้)
 *      จำชุดความถี่เป็นค่าประจำแบรนด์ได้ = เป้ารายเดือน "ทุกประเภท" (ตารางเดียวกับ 🎯 เป้าเดือนในแท็บวางแผน)
 *      วันที่ไม่ลง: กด/คลิกขวาวันในภาพรวมก่อนร่าง · ข้ามวันหยุดบริษัท · เลือกได้ว่าจำนวนโพสต์ย้ายไปวันอื่นหรือตัดทิ้ง → บอก AI ทั้งสองทาง + หน้าตรวจเตือน/ย้ายให้
 *      ชิ้นงานทีละช่องทาง (เจ้าของเลือก 2026-12-28 แบบ A + ข้อเสนอ 1-6 · mass-pieces): โพสต์ Reels สตอรี่ แบนเนอร์ ตั้งจำนวนต่อประเภท · สูตรใช้ซ้ำ · แบนเนอร์ประจำเข้าเอง
 *   ดราฟต์ (mass-drafts): เซฟอัตโนมัติ ทำต่อกันได้ · ใส่รูปในดราฟต์ก่อน (mass-photo-board) แล้วลงเฉพาะใบที่รูปครบ ใบที่เหลืออยู่ในดราฟต์
 *   รายละเอียดของวัน (mass-day-detail · เจ้าของเลือก 2027-01-02): กดวันในภาพรวม → เลือกไอเดียจาก AI / เขียนเอง / รูปอ้างอิง / สินค้าของวัน → ร่างจริงใช้ตามที่เลือก
 *   2) ร่าง 2 ทาง: ก๊อป prompt ไปถาม AI เอง (ฟรี) แล้ววางคำตอบ/อัปไฟล์  หรือ  ให้ AI ในระบบร่างเลย (มีค่าใช้จ่ายเล็กน้อย)
 *   3) ตรวจ (ใช้ร่วมกันทั้งสองทาง) → ลงปฏิทินเป็นร่าง · ย้อนทั้งชุดได้ทันทีหลังลง
 * ตัวคิดทั้งหมดอยู่ที่ lib/marketing/mass-plan · บันทึกผ่าน /api/marketing/content-plan/mass · ไม่ทับคอนเทนต์เดิมเด็ดขาด
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Choice } from "@/components/choice";
import { PlatformIcon } from "@/components/platform-icon";
import { MarketingSkuPickerModal, type SkuPickerCatalog } from "@/components/marketing-sku-picker-modal";
import { labelName } from "@/lib/marketing/sku-list";
import { copyText } from "@/components/copy-button";
import { AiModeSwitch, AiPromptDialog, useAiPrompt } from "@/components/ai-prompt-mode";
import { isContentTrialOn } from "./trial/gate";
import { renderPrompt, type PromptVars } from "@/lib/subtask-prompt";
import { usePushToast, useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { getLang } from "@/lib/lang";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { todayBangkok } from "@/lib/date";
import { parseImportFile } from "@/lib/import";
import { dateKeyOf } from "@/lib/marketing/content-plan";
import {
  addDaysKey, briefFromCaptions, buildMassPlanPrompt, briefCount, briefProduction, checkPost, countForPlan, daysInRange, freqFromMonthly, freqHint, freqHintTextEn, freqOverHint, groupMassPlan, photosReady, ratioIssues, recurringPost, matchPlatform, moveOffSkipDays, openDays,
  freqLabel, monthRange, monthlyFromFreq, normTime, normalizeHashtagText, parseMassPlanText, platformRule, postLevel, rowsFromGrid, specialDaysBetween,
  activeTrends, massPostBrief, trendSlotPosts, newProductSlotPosts, NEW_SLOT_MAX, photoRef, selectableTrends, thaiDateLabel, toMassTrend, trendInRange, trendLabel, weekdayOf,
  MASS_AI_MAX_ROWS, MASS_CONTEXT_SOURCES, type MassContextSource, MASS_MAX_POSTS, MASS_MAX_PRODUCTS, MASS_MAX_TRENDS,
  type MassProduct, type TrendRowLike,
  type MassFreq, type MassIssue, type MassPhoto, type MassPlanBrief, type MassPlatform, type MassPost, type MassRawRow, type MassSkipMode,
} from "@/lib/marketing/mass-plan";
import { activeLinks, pieceUnits, undoPlan, type PlanPieces } from "@/lib/marketing/mass-links";
import { activePieces, askedPieces, findPiece, pieceForRule, pieceFormat, pieceName, piecePostType, type MassRecipe } from "@/lib/marketing/mass-pieces";
import { IDEA_BATCH, IDEA_MAX_SLOTS, NO_IDEAS, addIdeas, attachFixed, clearUnused, fixedPosts, ideaPool, optionsOf, patchSlot, restoreIdeas, slotDone, slotFilled, spreadSlots, SLOT_MAX_PRODUCTS, type DaySlot, type IdeaAsk, type IdeaProduct, type MassIdeas } from "@/lib/marketing/mass-ideas";
import { readDraftData, type MassDraftData } from "@/lib/marketing/mass-drafts";
import { PROMO_ROLES, PROMO_ROLE_META, type PromoRole } from "@/lib/marketing/promo-picks";
import { NumberStepper } from "./promo/number-stepper";
import { joinPostTypes } from "@/lib/creative-tasks";
import {
  getMassDraft, listMassDrafts, listPlanRecurring, type PlanOccurrence, type PlanRule,
  addContentAttachment, aiMassIdeas, massIdeasPrompt, aiMassPlan, type AiMassPlanInput, type MassIdeaAnswer, bulkDeleteContent, defaultHashtags, getBrandMonthlyTargets, getBrandProfile, getCaptionConfig, getRecommendedTimes, massImportContent, resolvePrompt,
  saveBrandMonthlyTargets,
  type BrandOption, type CaptionConfig, type ContentItem, type MassImportResult, type PlatformSettings, type RecommendedTimes,
} from "../data";
import { getBrandPlatforms, type BrandFormatMap, type BrandPlatformMap } from "../content/brand-platforms-modal";
import { BrandProfileModal } from "../content/brand-profile-modal";
import { brandProfileFilled, brandProfileLines, type BrandProfile } from "@/lib/marketing/brand-profile";
import { platformMeta, type PlatformOpt } from "../use-options";
import { pickPostSlot, recTimesForDay, type SlotTaken } from "@/lib/content-post-slot";
import { useMassPlanPhotos } from "./mass-plan-photos";
import { MassPlanOverview, type OverviewUnit } from "./mass-plan-overview";
import { MassDayDetail, dayTitle, type MassDayDetailProps } from "./mass-day-detail";
import { useEscLayer } from "@/components/modal/esc-layer";
import { useMediaQuery } from "@/lib/use-media-query";
import { MassReviewBoard, useMassPhotoUpload } from "./mass-plan-review-board";
import { MassPiecePicker, MassRecipeBar, usePieceTypes } from "./mass-pieces";
import { DraftStatus, MassDraftsModal, useMassDraft } from "./mass-drafts";
import { MassPhotoBoard } from "./mass-photo-board";
import { ImageDropBox } from "@/components/upload-resize";
import { UploadProgress } from "@/components/upload-progress";
import { buildPhotoSheet, PHOTO_SHEET_MAX } from "@/lib/marketing/mass-photo-sheet";
import { r2ImageUrl } from "@/lib/r2-image";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { LabelManagerModal } from "@/app/marketing/skus/label-manager";
import type { MarketingSkuLabel } from "@/lib/marketing/sku-list";

type Step = "photos" | "setup" | "draft" | "review" | "done";
type Pillar = MarketingSkuLabel;

const WD_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"]; // ไทย (ไม่ห่อ — wd() เลือกตามภาษา)
const WD_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const wd = () => (getLang() === "en" ? WD_EN : WD_TH);
const LEVEL_CLS: Record<"error" | "warn" | "info" | "ok", string> = {
  error: "text-red-600", warn: "text-amber-600", info: "text-slate-400", ok: "text-emerald-600",
};
const LEVEL_ICON: Record<"error" | "warn" | "ok", string> = { error: "cancel", warn: "warning", ok: "done" };
const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-violet-400 focus:outline-none";
const chipCls = (on: boolean) => `inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-sm border transition ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300"}`;

export function MassPlanModal({ open, onClose, brands, platforms, pset, items, defaultBrandId, defaultMonth, onCreated, startFromPhotos, photoFiles, photoDate, initial }: {
  open: boolean;
  onClose: () => void;
  brands: BrandOption[];
  /** แพลตฟอร์มที่เปิดใช้ (useCreativeOptions().platforms) */
  platforms: PlatformOpt[];
  pset: PlatformSettings | undefined;
  /** คอนเทนต์ทั้งหมดที่ปฏิทินโหลดไว้ — ใช้เตือนวันชน (ไม่ต้องโหลดซ้ำ) */
  items: ContentItem[];
  defaultBrandId: string | null;
  /** เดือนที่ปฏิทินเปิดอยู่ "YYYY-MM" */
  defaultMonth: string;
  /** ลง/ย้อนเสร็จ → ให้ปฏิทินโหลดใหม่ */
  onCreated: () => void;
  /** เปิดมาพร้อมสินค้าที่หยิบจากแท็บสินค้าน่าโปรโมท + จำนวนช่องสินค้าใหม่ */
  initial?: { products: MassProduct[]; newSlots: number } | null;
  /** เปิดที่ขั้น "เริ่มจากรูป" (ปุ่ม รูป → แผน / ลากรูปลงช่องวัน) */
  startFromPhotos?: boolean;
  /** รูปที่ลากลงช่องวันมา (อัปทันทีที่เปิด) */
  photoFiles?: File[] | null;
  /** วันเริ่มของแผนจากรูป (ช่องวันที่วางรูป) */
  photoDate?: string | null;
}) {
  const t = useT();
  const pushToast = usePushToast();
  const toastApi = useToast();
  const { can } = useAuth();
  const canAi = can("ai.caption" as never) || isContentTrialOn();   // โหมดทดลอง = แผนตัวอย่าง ฿0 ลองได้ทุกคน
  // โหมด prompt กลาง: AI ปิด/งบหมด = ซ่อนปุ่ม AI ในระบบ (ใช้ปุ่มขอ prompt) · เลือกเองได้ (จำต่อคน) · prompt กลางแอดมินเติมก่อน/หลังได้
  const aiPrompt = useAiPrompt("ai.mass_plan");
  const aiReady = canAi && aiPrompt.mode === "api";
  const wrapPrompt = (x: string) => renderPrompt(aiPrompt.template?.trim() ? aiPrompt.template : "{{prompt}}", { prompt: x } as PromptVars);
  const canDelete = can("tasks.delete" as never) || isContentTrialOn();
  const canRemember = can("marketing.label.manage" as never);   // สิทธิ์เดียวกับแก้ 🎯 เป้าเดือน
  const canPickSku = can("marketing.sku.view" as never);         // ป๊อปเลือกรุ่นอ่านจาก /api/marketing/skus
  const canPieces = can("tasks.edit" as never) || isContentTrialOn();
  const { all: pieceTypes } = usePieceTypes();
  const today = todayBangkok();

  // ── ค่าตั้งต้นที่โหลดครั้งเดียวต่อการเปิด ──
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [allPillars, setAllPillars] = useState<Pillar[]>([]);   // รวมที่ปิดใช้ — ป๊อปจัดการแนว
  const [bpMap, setBpMap] = useState<BrandPlatformMap>({});
  const [bpFormats, setBpFormats] = useState<BrandFormatMap>({});
  const [capCfg, setCapCfg] = useState<CaptionConfig>({});
  const [recTimes, setRecTimes] = useState<RecommendedTimes>({});
  const [trendRows, setTrendRows] = useState<TrendRowLike[]>([]);
  const loadedRef = useRef(false);
  useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    void (async () => {
      const [pj, bp, cfg, rt, tj] = await Promise.all([
        apiFetch("/api/marketing/sku-labels?kind=pillar").then((r) => r.json()).catch(() => ({})),
        getBrandPlatforms(),
        getCaptionConfig().catch(() => ({} as CaptionConfig)),
        getRecommendedTimes().catch(() => ({} as RecommendedTimes)),
        apiFetch("/api/creative-trends").then((r) => r.json()).catch(() => ({})),
      ]);
      setTrendRows(((tj as { data?: TrendRowLike[] }).data ?? []));
      const ps = ((pj as { data?: Pillar[] }).data ?? []).filter((p) => p.is_active !== false);
      setPillars(ps); setAllPillars((pj as { data?: Pillar[] }).data ?? []);
      setSelPillars(new Set(ps.map((p) => p.name)));
      setBpMap(bp.map); setBpFormats(bp.formats); setCapCfg(cfg); setRecTimes(rt);
    })();
  }, [open]);

  // ── ขั้น 1: ตั้งโจทย์ ──
  // ช่วงตั้งต้น = เดือนที่ปฏิทินเปิดอยู่ (เดือนที่ผ่านไปแล้ว → เดือนนี้) · ตัดวันที่ผ่านแล้วออก
  const initRange = () => {
    const r = monthRange(defaultMonth).end < today ? monthRange(today.slice(0, 7)) : monthRange(defaultMonth);
    return { start: r.start < today ? today : r.start, end: r.end };
  };
  const [step, setStep] = useState<Step>(startFromPhotos ? "photos" : "setup");
  const [brandId, setBrandId] = useState<string>(defaultBrandId ?? brands[0]?.id ?? "");
  const [start, setStart] = useState(() => initRange().start);
  const [end, setEnd] = useState(() => initRange().end);
  // จำนวนต่อประเภทชิ้นงาน (id → ความถี่) เริ่มว่าง — ช่องทางที่ลง = ช่องทางที่มีอย่างน้อย 1 ประเภท
  const [pieces, setPieces] = useState<Record<string, MassFreq>>({});
  const [links, setLinks] = useState<string[][]>([]);   // ประเภทที่เชื่อมเป็นโพสต์เดียวกัน (ข้ามช่องทาง)
  const [share, setShare] = useState(true);
  const [remember, setRemember] = useState(false);
  const [saved, setSaved] = useState<Record<string, number>>({});   // เป้ารายเดือนที่จำไว้ของแบรนด์ { platform: ครั้ง/เดือน }
  // การ์ดรู้จักแบรนด์ + สินค้าเด่นตอนนี้ (ฝั่ง AI ในระบบ เซิร์ฟเวอร์โหลดเอง — ตรงนี้ไว้ใส่ prompt ที่ก๊อปไป + โชว์ว่ากรอกครบไหม)
  const [card, setCard] = useState<{ profile: BrandProfile; highlights: string[] } | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [searchTrends, setSearchTrends] = useState(true);
  // บอร์ดเทรนด์ที่ใช้: null = ยังไม่แตะ (ใช้ค่าตั้งต้นตามช่วงวัน) · Set = ติ๊กเอง
  const [trendSel, setTrendSel] = useState<Set<string> | null>(null);
  // สินค้าที่จะดันช่วงนี้ (เลือกจาก SKU การตลาด)
  const [products, setProducts] = useState<MassProduct[]>(() => (initial?.products ?? []).slice(0, MASS_MAX_PRODUCTS));
  const [skuOpen, setSkuOpen] = useState(false);
  const [skuTarget, setSkuTarget] = useState<string | null>(null);   // เลือกสินค้าให้โพสต์นี้ (หน้าตรวจ)
  const [reviewView, setReviewView] = useState<"photos" | "calendar" | "table">("photos");
  const [onlyReady, setOnlyReady] = useState(true);   // ลงเฉพาะใบที่รูปครบ (ข้อเสนอ 4)
  const [trendSlots, setTrendSlots] = useState(1);
  const [newSlots, setNewSlots] = useState(() => Math.min(NEW_SLOT_MAX, initial?.newSlots ?? 0));   // ช่องเว้นไว้ให้สินค้าใหม่ (ทั้งช่วง)
  // แผ่นรวมรูป R01… (แนบไปกับ prompt → AI ตอบเลขรูป → แจกรูปเข้าโพสต์เอง)
  // desc: undefined = ยังไม่ได้ถาม · null = ยังไม่มีคำบรรยาย · string = AI อ่านไว้แล้ว (เก็บที่คลังรูป)
  const [sheetPhotos, setSheetPhotos] = useState<(MassPhoto & { desc?: string | null })[]>([]);
  const [descBusy, setDescBusy] = useState<string | null>(null);   // "all" | r2_key
  const [descErr, setDescErr] = useState<string | null>(null);
  const [descOpen, setDescOpen] = useState(false);
  const descNotice = useAiCostNotice("ai.photo_describe");
  const mergeDescs = (items: { key: string; description: string | null }[]) => {
    const m = new Map(items.map((x) => [x.key, x.description]));
    setSheetPhotos((cur) => cur.map((p) => (m.has(p.key) ? { ...p, desc: m.get(p.key) ?? null } : p)));
  };
  // รูปที่เพิ่งใส่ → ถามคำบรรยายที่มีอยู่แล้ว (ฟรี ไม่เรียก AI)
  const askKeys = sheetPhotos.filter((p) => p.desc === undefined).map((p) => p.key).join(",");
  useEffect(() => {
    if (!askKeys) return;
    let alive = true;
    apiFetch(`/api/marketing/photo-describe?keys=${encodeURIComponent(askKeys)}`).then((r) => r.json())
      .then((j) => { if (alive) mergeDescs((j.data?.items ?? []) as { key: string; description: string | null }[]); })
      .catch(() => { if (alive) mergeDescs(askKeys.split(",").map((key) => ({ key, description: null }))); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askKeys]);
  const describeSheet = async (one?: string) => {
    const keys = one ? [one] : sheetPhotos.filter((p) => !p.desc).map((p) => p.key);
    if (!keys.length) return;
    setDescBusy(one ?? "all"); setDescErr(null);
    try {
      const r = await apiFetch("/api/marketing/photo-describe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys, force: !!one }) });
      const j = await r.json().catch(() => ({}));
      if (j.data?.items) mergeDescs(j.data.items);
      if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
      const read = Number(j.data?.read ?? 0);
      const failed = (j.data?.failed ?? []) as { key: string; error: string }[];
      if (failed.length) setDescErr(t(`อ่านไม่สำเร็จ ${failed.length} รูป: `, `${failed.length} photo(s) failed: `) + failed[0].error);
      setDescOpen(true);
      if (read > 0 && !(await descNotice.notify(read, t(`AI อ่านรูปแล้ว ${read} รูป`, `AI described ${read} photo(s)`)))) pushToast("success", t(`AI อ่านรูปแล้ว ${read} รูป — เก็บคำบรรยายไว้ใช้ครั้งหน้าฟรี`, `Described ${read} photo(s) — saved for next time`));
    } catch (e) { setDescErr((e as Error).message); }
    finally { setDescBusy(null); }
  };
  const [sheetBusy, setSheetBusy] = useState(false);
  const sheetUp = useMassPhotoUpload();   // T1: เว้นช่องให้เทรนด์ ช่อง/สัปดาห์
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const catalogRef = useRef<SkuPickerCatalog | null>(null);
  const loadCatalog = useCallback(async (): Promise<SkuPickerCatalog> => {
    let j: { data?: SkuPickerCatalog; error?: string };
    try { j = await (await apiFetch("/api/marketing/skus")).json(); }
    catch { throw new Error(t("โหลดรายการรุ่นไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the models. Please try again.")); }
    if (j.error || !j.data) throw new Error(j.error || t("โหลดรายการรุ่นไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the models. Please try again."));
    catalogRef.current = j.data;
    return j.data;
  }, [t]);
  const fromCatalog = (ids: string[]): MassProduct[] => {
    const cat = catalogRef.current;
    const labelOf = (id: string | null) => { const l = cat?.labels.find((x) => x.id === id); return l ? labelName(l) : null; };
    return ids.map((id) => cat?.items.find((it) => it.parent_sku_id === id)).filter((it): it is NonNullable<typeof it> => !!it?.code)
      .map((it) => ({ id: it.parent_sku_id, code: it.code, name: it.name, label: labelOf(it.label_id) }));
  };
  const addProducts = async (ids: string[]) => {
    const picked = fromCatalog(ids);
    const next = [...products, ...picked.filter((x) => !products.some((y) => y.id === x.id))];
    if (next.length > MASS_MAX_PRODUCTS) pushToast("warning", t(`เลือกได้ไม่เกิน ${MASS_MAX_PRODUCTS} รุ่นต่อครั้ง — ตัดส่วนเกินออก`, `Max ${MASS_MAX_PRODUCTS} models — extra ones dropped`));
    setProducts(next.slice(0, MASS_MAX_PRODUCTS));
  };
  const [selPillars, setSelPillars] = useState<Set<string>>(new Set());
  const [campaign, setCampaign] = useState("");
  const [extra, setExtra] = useState("");
  const [setupErr, setSetupErr] = useState<string | null>(null);
  // แนวคอนเทนต์: เพิ่มเองได้ · แก้/ลบ/ชื่ออังกฤษ ในป๊อปกลาง LabelManagerModal (ป้ายการตลาดชนิด pillar · ใช้ร่วมทุกแบรนด์)
  const [pillarMgr, setPillarMgr] = useState(false);
  const [newPillar, setNewPillar] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // ข้อมูลจริงที่ AI อ่านก่อนวางแผน (P1–P6 + ความจำ AI) — ใช้ทั้งปุ่มขอ prompt และ AI ในระบบ
  const [srcSel, setSrcSel] = useState<Set<MassContextSource>>(() => new Set(MASS_CONTEXT_SOURCES));
  const [ctxData, setCtxData] = useState<{ key: string; lines: string[]; counts: Partial<Record<MassContextSource, number>>; notes: string[] } | null>(null);
  const [ctxBusy, setCtxBusy] = useState(false);
  const reloadPillars = async (selectName?: string) => {
    const j = await apiFetch("/api/marketing/sku-labels?kind=pillar").then((r) => r.json()).catch(() => ({}));
    const all = ((j as { data?: Pillar[] }).data ?? []);
    const ps = all.filter((p) => p.is_active !== false);
    setAllPillars(all); setPillars(ps);
    setSelPillars((cur) => { const n = new Set([...cur].filter((x) => ps.some((p) => p.name === x))); if (selectName) n.add(selectName); return n; });
  };
  const addPillar = async () => {
    const name = (newPillar ?? "").trim();
    if (!name) return;
    if (pillars.some((p) => p.name === name)) { setSelPillars((s0) => new Set(s0).add(name)); setNewPillar(null); return; }
    const r = await apiFetch("/api/marketing/sku-labels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "pillar", name }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { pushToast("error", j.error || t("เพิ่มแนวไม่สำเร็จ", "Couldn't add the style")); return; }
    setNewPillar(null);
    await reloadPillars(name);
    pushToast("success", t(`เพิ่มแนว "${name}" แล้ว — แก้ชื่อ/ชื่ออังกฤษ/ลบ ได้ที่ ⚙ จัดการแนว`, `Added "${name}" — edit or delete in ⚙ Manage`));
  };
  // ปุ่มลัดช่วงวัน
  const setRange = (kind: "week" | "2w" | "next") => {
    if (kind === "week") { const toSun = (7 - weekdayOf(today)) % 7; setStart(today); setEnd(addDaysKey(today, toSun)); }
    else if (kind === "2w") { setStart(today); setEnd(addDaysKey(today, 13)); }
    else { const [y, m] = today.slice(0, 7).split("-").map(Number); const ym = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; const r = monthRange(ym); setStart(r.start); setEnd(r.end); }
  };
  useEffect(() => { if (!brandId && brands[0]) setBrandId(defaultBrandId ?? brands[0].id); }, [brands, brandId, defaultBrandId]);

  useEffect(() => {
    if (!open || !brandId) return;
    let alive = true;
    setSaved({});
    getBrandMonthlyTargets(brandId).then((m) => { if (alive) setSaved(m); }).catch(() => {});
    setCard(null);
    getBrandProfile(brandId).then((r) => { if (alive) setCard({ profile: r.profile, highlights: r.highlights }); }).catch(() => {});
    return () => { alive = false; };
  }, [open, brandId]);

  const massPlatforms: MassPlatform[] = useMemo(() => platforms.map((p) => ({
    code: p.value, label: p.label,
    useCaption: pset?.[p.value]?.use_caption !== false, useHashtags: pset?.[p.value]?.use_hashtags !== false, note: pset?.[p.value]?.note ?? null,
  })), [platforms, pset]);
  const asked = useMemo(() => askedPieces(pieceTypes, pieces).filter((x) => massPlatforms.some((p) => p.code === x.platform)), [pieceTypes, pieces, massPlatforms]);
  const linked = useMemo(() => activeLinks(asked, links), [asked, links]);
  const chosen = useMemo(() => massPlatforms.filter((p) => asked.some((x) => x.platform === p.code)), [massPlatforms, asked]);
  const savedFreq = useMemo(() => Object.fromEntries(Object.entries(saved)
    .filter(([c]) => massPlatforms.some((p) => p.code === c)).map(([c, m]) => [c, freqFromMonthly(m)])) as Record<string, MassFreq>, [saved, massPlatforms]);
  // ปุ่มลัด: ค่าที่จำไว้ (มีความถี่) → ไม่มี = แพลตฟอร์มที่ตั้งไว้ต่อแบรนด์ (⚙️ ตั้งค่าต่อแบรนด์ · ความถี่ตั้งต้น)
  const preset = useMemo((): { saved: boolean; codes: string[] } | null => {
    if (Object.keys(savedFreq).length) return { saved: true, codes: massPlatforms.map((p) => p.code).filter((c) => savedFreq[c]) };
    const mine = bpMap[brandId];
    const codes = mine?.length ? massPlatforms.map((p) => p.code).filter((c) => mine.includes(c)) : [];
    return codes.length ? { saved: false, codes } : null;
  }, [savedFreq, bpMap, brandId, massPlatforms]);
  /** ความถี่รวมของช่องทาง = รวมทุกประเภท (หน่วยเดียวกันบวกตรง · ปนกัน = คิดเป็นต่อเดือน) */
  const freqOf = (code: string): MassFreq => {
    const mine = asked.filter((x) => x.platform === code).map((x) => x.freq);
    if (!mine.length) return savedFreq[code] ?? freqHint(code).def;
    return mine.every((f) => f.unit === mine[0].unit) ? { unit: mine[0].unit, n: mine.reduce((n, f) => n + f.n, 0) } : { unit: "month", n: mine.reduce((n, f) => n + monthlyFromFreq(f), 0) };
  };
  /** เปลี่ยนชุดชิ้นงานทั้งชุด — ย้อนได้ */
  const planRef = useRef<PlanPieces>({ freq: pieces, links }); planRef.current = { freq: pieces, links };
  const setPlan = (next: PlanPieces, undo?: string) => {
    const before = { freq: pieces, links };
    setPieces(next.freq); setLinks(next.links);
    if (undo) toastApi.undo(undo, () => { const back = undoPlan(planRef.current, before, next); setPieces(back.freq); setLinks(back.links); });
  };
  const replacePieces = (next: Record<string, MassFreq>, msg: string, nextLinks: string[][] = []) => setPlan({ freq: next, links: nextLinks }, Object.keys(pieces).length ? msg : undefined);
  // ค่าที่จำไว้ของแบรนด์เป็นตัวเลขต่อช่องทาง → ลงที่ประเภทแรกของช่องทางนั้น แล้วค่อยแบ่งเอง
  const applyPreset = () => {
    if (!preset) return;
    const next: Record<string, MassFreq> = {};
    for (const code of preset.codes) { const x = activePieces(pieceTypes).find((y) => y.platform === code); if (x) next[x.id] = savedFreq[code] ?? freqHint(code).def; }
    replacePieces(next, t("ใส่ค่าของแบรนด์แล้ว", "Brand set applied"));
  };
  const applyRecipe = (r: MassRecipe) => { setShare(r.share); replacePieces(r.pieces, t(`ใช้สูตร "${r.name}" แล้ว`, `Applied "${r.name}"`), r.links); };
  const labelOf = (code: string) => massPlatforms.find((p) => p.code === code)?.label ?? code;
  const brandName = brands.find((b) => b.id === brandId)?.name ?? "";
  const recTimesText = useMemo(() => [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => recTimes[String(d)]?.length)
    .map((d) => `${wd()[d]} ${recTimes[String(d)].map((x) => x.time).join("/")}`).join(" · "), [recTimes, t]);
  const rangeOk = !!start && !!end && start <= end;
  const trendOptions = useMemo(() => (rangeOk ? selectableTrends(trendRows, brandId || null, start, end) : []), [trendRows, brandId, start, end, rangeOk]);
  const defaultTrendIds = useMemo(() => {
    const auto = new Set(activeTrends(trendRows, brandId || null, start, end).map((x) => x.title));
    return new Set(trendOptions.filter((r) => auto.has(r.title.trim())).map((r) => r.id as string));
  }, [trendOptions, trendRows, brandId, start, end]);
  const selTrendIds = trendSel ?? defaultTrendIds;
  const chosenTrends = trendOptions.filter((r) => r.id && selTrendIds.has(r.id));
  const toggleTrend = (id: string) => setTrendSel(() => {
    const n = new Set(selTrendIds);
    if (n.has(id)) n.delete(id);
    else if (n.size >= MASS_MAX_TRENDS) { pushToast("warning", t(`เลือกบอร์ดเทรนด์ได้ไม่เกิน ${MASS_MAX_TRENDS}`, `Max ${MASS_MAX_TRENDS} trends`)); return n; }
    else n.add(id);
    return n;
  });
  // ── วันที่ไม่ลง: เก็บเป็นวันที่ตรง ๆ · เปลี่ยนช่วงวันแล้วใช้เฉพาะที่อยู่ในช่วง (ขยายกลับ = ยังจำ) ──
  const [skipSel, setSkipSel] = useState<Set<string>>(new Set());
  const [skipMode, setSkipMode] = useState<MassSkipMode>("move");
  const [holBusy, setHolBusy] = useState(false);
  const overviewRef = useRef<HTMLDivElement>(null);
  const planStart = start < today ? today : start;
  const planOk = rangeOk && planStart <= end;
  const skipDays = useMemo(() => new Set(planOk ? [...skipSel].filter((d) => d >= planStart && d <= end).sort() : []), [skipSel, planStart, end, planOk]);
  const openCount = planOk ? openDays(planStart, end, skipDays).length : 0;
  const toggleSkip = (days: string[], skip: boolean) => {
    const changed = days.filter((d) => skipSel.has(d) !== skip);
    if (!changed.length) return;
    const apply = (on: boolean) => setSkipSel((cur) => { const n = new Set(cur); changed.forEach((d) => { if (on) n.add(d); else n.delete(d); }); return n; });
    apply(skip);
    // วันเดียวกดซ้ำก็กลับ · หลายวันพร้อมกัน = มีปุ่มย้อน
    if (changed.length > 1) toastApi.undo(skip ? t(`ไม่ลง ${changed.length} วันแล้ว`, `${changed.length} days skipped`) : t(`เอากลับมาลง ${changed.length} วันแล้ว`, `${changed.length} days restored`), () => apply(!skip));
  };
  const skipHolidays = async () => {
    if (!planOk) return;
    setHolBusy(true);
    try {
      const r = await apiFetch(`/api/calendar-holidays?from=${planStart}&to=${end}`);
      const j = await r.json().catch(() => ({})) as { data?: { date: string; name: string }[]; error?: string | null };
      if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
      const hol = j.data ?? [];
      const fresh = hol.filter((h) => !skipDays.has(h.date));
      if (!hol.length) pushToast("warning", t("ช่วงนี้ยังไม่มีวันหยุดบริษัทในระบบ — เพิ่มที่หน้าเงินเดือน หรือกดเลือกวันเอง", "No company holidays in this range — add them in payroll, or pick days yourself"));
      else if (!fresh.length) pushToast("success", t("ข้ามวันหยุดบริษัทครบแล้ว", "Company holidays are already skipped"));
      else {
        toggleSkip(fresh.map((h) => h.date), true);
        if (fresh.length === 1) pushToast("success", t(`ไม่ลงวันหยุดบริษัท: ${fresh[0].name}`, `Skipped company holiday: ${fresh[0].name}`));
      }
    } catch (e) { pushToast("error", t("โหลดวันหยุดบริษัทไม่สำเร็จ: ", "Couldn't load company holidays: ") + (e as Error).message); }
    finally { setHolBusy(false); }
  };
  // ── แบนเนอร์ประจำ: รอบจากเทมเพลตประจำในช่วงนี้ (ข้อเสนอ 3) ──
  const [recur, setRecur] = useState<{ key: string; rules: PlanRule[]; occ: PlanOccurrence[]; failed: boolean } | null>(null);
  const [recurOff, setRecurOff] = useState<Set<string>>(new Set());
  const recurKey = planOk && step === "setup" ? `${planStart}|${end}` : null;
  useEffect(() => {
    if (!recurKey) return;
    const [from, to] = recurKey.split("|");
    let alive = true;
    listPlanRecurring({ from, to }).then((r) => { if (alive) setRecur({ key: recurKey, rules: r.rules, occ: r.occurrences, failed: false }); })
      .catch(() => { if (alive) setRecur({ key: recurKey, rules: [], occ: [], failed: true }); });
    return () => { alive = false; };
  }, [recurKey]);
  const recurRows = useMemo(() => {
    if (!recur || recur.key !== `${planStart}|${end}`) return [];
    const types = activePieces(pieceTypes);
    const banners = (codes: string[]) => codes.filter((c) => types.some((x) => x.platform === c && x.kind === "banner" && x.regular));
    // เทมเพลตไม่ได้บอกช่องทาง = ช่องทางที่เลือกไว้ → ของแบรนด์ → ทุกที่ ที่มีแบนเนอร์ประจำ
    const all = massPlatforms.map((p) => p.code);
    const auto = [chosen.map((p) => p.code), all.filter((c) => bpMap[brandId]?.includes(c)), all].map(banners).find((x) => x.length) ?? [];
    return recur.occ.filter((o) => o.status === "planned" && o.campaign_date >= planStart && o.campaign_date <= end && (!o.brand_id || o.brand_id === brandId))
      .map((o) => {
        const rule = recur.rules.find((r) => r.id === o.recurring_id);
        const codes = rule?.platforms?.length ? rule.platforms.filter((c) => all.includes(c)) : auto;
        return { ...o, note: rule?.note ?? null, pieces: codes.map((c) => ({ platform: c, piece: pieceForRule(c, rule?.rule_kind ?? "", types)?.id ?? null })) };
      });
  }, [recur, planStart, end, pieceTypes, massPlatforms, chosen, bpMap, brandId]);
  const recurOn = recurRows.filter((o) => o.pieces.length && !recurOff.has(o.key) && !skipDays.has(o.campaign_date));
  const specialDays = useMemo(() => (rangeOk ? specialDaysBetween(start, end) : []), [rangeOk, start, end]);
  const srcText: Record<MassContextSource, string> = {
    stock: t("ยอดขาย + สต็อก", "Sales + stock"), posts: t("โพสต์เดิมดี/ไม่ดี", "Past post results"), promos: t("โปรบนร้าน", "Shop promos"),
    albums: t("รูปในอัลบั้ม", "Album photos"), reviews: t("รีวิว + คำถามลูกค้า", "Reviews + questions"), ratio: t("สัดส่วนแนว", "Style mix"), memory: t("ความจำ AI ชอบ/ไม่ชอบ", "AI memory"),
  };
  const ctxKey = `${brandId}|${start < today ? today : start}|${end}|${MASS_CONTEXT_SOURCES.filter((s0) => srcSel.has(s0)).join(",")}`;
  const ctxReady = ctxData?.key === ctxKey;
  // ── รายละเอียดของวัน: โพสต์ไหนตกวันไหน + ไอเดีย/รูปอ้างอิง/สินค้าที่เลือก (lib/marketing/mass-ideas) ──
  const [ideas, setIdeas] = useState<MassIdeas>(NO_IDEAS);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [skuSlot, setSkuSlot] = useState<string | null>(null);   // เลือกสินค้าให้โพสต์ของวันนี้
  const units: (OverviewUnit & { ids: string[] })[] = useMemo(() => pieceUnits(asked, links).map((u) => ({
    id: u.id, ids: u.pieces.map((x) => x.id), kind: u.pieces[0].kind, platforms: u.pieces.map((x) => x.platform),
    count: planOk ? countForPlan(u.pieces[0].freq, planStart, end, { days: skipDays, mode: skipMode }) : 0,
  })), [asked, links, planOk, planStart, end, skipDays, skipMode]);
  const slots = useMemo(() => (planOk && daysInRange(planStart, end) <= 62 ? spreadSlots(units, openDays(planStart, end, skipDays), ideas.slots, { start: planStart, end }) : []), [units, planOk, planStart, end, skipDays, ideas.slots]);
  const fixed = useMemo(() => fixedPosts(ideas, slots, units), [ideas, slots, units]);
  const hasIdeas = ideas.ideas.length > 0 || ideas.slots.some(slotFilled);
  /** สินค้าทั้งแผน + ที่เลือกเฉพาะวัน (ไว้จับรหัส/โชว์ชื่อในหน้าตรวจ) */
  const allProducts = useMemo(() => [...products, ...fixed.flatMap((f) => f.products).filter((x, i, l) => !products.some((y) => y.id === x.id) && l.findIndex((y) => y.id === x.id) === i)], [products, fixed]);
  const brief: MassPlanBrief = {
    fixed, brandName, start, end, freq: Object.fromEntries(chosen.map((p) => [p.code, freqOf(p.code)])), pieces: asked, share, links: linked, platforms: chosen, pillars: pillars.filter((p) => selPillars.has(p.name)).map((p) => p.name),
    campaign, specialDays, skipDays: [...skipDays], skipMode, recommendedTimes: recTimesText, tone: resolvePrompt(capCfg, brandId || null), extra,
    brandProfile: brandProfileLines(card?.profile, { highlights: card?.highlights }),
    trends: chosenTrends.map(toMassTrend),
    products,
    searchTrends,
    dataLines: ctxReady ? ctxData!.lines : [],
    photoCount: sheetPhotos.length,
    photoDescs: sheetPhotos.map((p) => p.desc ?? null),
  };
  const cardFilled = brandProfileFilled(card?.profile);
  const pieceCount = (f: MassFreq) => (planOk ? countForPlan(f, planStart, end, { days: skipDays, mode: skipMode }) : 0);
  const platCount = (code: string) => (planOk ? briefCount(brief, code, planStart, end) : 0);
  const planCounts = chosen.map((p) => platCount(p.code));
  const planTotal = planCounts.reduce((a, b) => a + b, 0);
  const production = planOk ? briefProduction(brief, planStart, end) : { min: 0, max: 0 };

  /** ติ๊ก "จำชุดนี้" → แทนที่เป้ารายเดือนทั่วไปของแบรนด์ (ทำเบื้องหลังตอนกดไปขั้นถัดไป · ไม่ขวางการร่าง) */
  const rememberIfAsked = () => {
    if (!remember || !canRemember || !brandId || !chosen.length) return;
    const keep = Object.fromEntries(Object.entries(saved).filter(([c]) => !massPlatforms.some((p) => p.code === c)));   // แพลตฟอร์มที่ปิดใช้อยู่ ไม่แตะ
    const next: Record<string, number> = { ...keep, ...Object.fromEntries(chosen.map((p) => [p.code, monthlyFromFreq(freqOf(p.code))])) };
    const same = Object.keys(next).length === Object.keys(saved).length && Object.entries(next).every(([c, m]) => saved[c] === m);
    if (same) return;
    saveBrandMonthlyTargets(brandId, next)
      .then(() => { setSaved(next); pushToast("success", t(`จำค่าประจำของ ${brandName} แล้ว`, `Saved as ${brandName} defaults`)); })
      .catch((e) => pushToast("error", t("จำค่าประจำแบรนด์ไม่สำเร็จ: ", "Could not save brand defaults: ") + (e as Error).message));
  };

  const validateSetup = (): boolean => {
    if (!brandId) { setSetupErr(t("เลือกแบรนด์ก่อน", "Pick a brand first")); return false; }
    if (!start || !end || end < start) { setSetupErr(t("ช่วงวันที่ไม่ถูกต้อง", "Invalid date range")); return false; }
    if (end < today) { setSetupErr(t("ช่วงวันที่ผ่านไปแล้วทั้งช่วง", "The whole range is in the past")); return false; }
    if (daysInRange(start, end) > 62) { setSetupErr(t("ช่วงยาวเกินไป — วางได้ครั้งละไม่เกิน 62 วัน", "Range too long — max 62 days")); return false; }
    if (!openCount) { setSetupErr(t("ตั้งไม่ลงครบทุกวันในช่วงแล้ว — เอาบางวันกลับมาก่อน", "Every day is skipped — restore at least one day")); return false; }
    if (!chosen.length) { setSetupErr(t("ใส่จำนวนอย่างน้อย 1 ประเภท (กดช่องทางแล้วกด +)", "Set at least one piece type (pick a channel, then +)")); return false; }
    setSetupErr(null);
    return true;
  };

  // ── ขั้น 2: ร่าง ──
  const [paste, setPaste] = useState("");
  const [draftErr, setDraftErr] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<{ model: string; warnings: string[] } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showEach, setShowEach] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const copy = async (key: string, text: string) => {
    if (await copyText(text)) { setCopied(key); setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500); }
    else pushToast("error", t("คัดลอกไม่สำเร็จ — ลากคลุมข้อความแล้วกด Ctrl+C แทน", "Copy failed — select the text and press Ctrl+C"));
  };

  useEffect(() => {
    if (step !== "draft" || !brandId || !rangeOk || ctxReady) return;
    if (!srcSel.size) { setCtxData({ key: ctxKey, lines: [], counts: {}, notes: [] }); return; }
    let alive = true;
    setCtxBusy(true);
    apiFetch("/api/marketing/mass-plan-context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: brandId, start: start < today ? today : start, end, sources: [...srcSel] }) })
      .then((r) => r.json())
      .then((j) => { if (alive) setCtxData({ key: ctxKey, lines: j.lines ?? [], counts: j.counts ?? {}, notes: j.notes ?? [] }); })
      .catch(() => { if (alive) setCtxData({ key: ctxKey, lines: [], counts: {}, notes: [t("โหลดข้อมูลประกอบไม่สำเร็จ — prompt ยังใช้ได้ แต่ไม่มีข้อมูลจริง", "Couldn't load data — prompt still works without it")] }); })
      .finally(() => { if (alive) setCtxBusy(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, ctxKey]);

  const downloadSheet = async () => {
    if (!sheetPhotos.length) return;
    setSheetBusy(true);
    try {
      const blob = await buildPhotoSheet(sheetPhotos);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `photo-sheet-${brandName || "plan"}-${start}.jpg`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { pushToast("error", t("ทำแผ่นรวมรูปไม่สำเร็จ: ", "Couldn't build the photo sheet: ") + (e as Error).message); }
    finally { setSheetBusy(false); }
  };
  const removeSheetPhoto = (key: string) => {
    const before = sheetPhotos;
    setSheetPhotos(before.filter((x) => x.key !== key));
    toastApi.undo(t("เอารูปออกแล้ว — เลข R ของรูปถัดไปเลื่อนขึ้น (ดาวน์โหลดแผ่นใหม่ก่อนส่ง)", "Removed — later R numbers shift (download again)"), () => setSheetPhotos(before));
  };

  // ── ขั้น 3: ตรวจ ──
  const [posts, setPosts] = useState<MassPost[]>([]);
  const [rowErrors, setRowErrors] = useState<MassIssue[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<MassImportResult | null>(null);
  const [undoAsk, setUndoAsk] = useState(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const [batch, setBatch] = useState<MassPost[]>([]);   // ใบที่เพิ่งลง — ย้อนแล้วกลับเข้าแผน
  const photoUp = useMassPhotoUpload();

  const existing = useMemo(() => items
    .filter((c) => c.brand_id === brandId && !c.is_template && c.status !== "cancelled" && c.scheduled_at)
    .map((c) => ({ date: dateKeyOf(c.scheduled_at), title: c.title, platforms: c.platforms ?? [] })), [items, brandId]);
  const checkCtx = useMemo(() => ({ platforms: massPlatforms, todayKey: today, existing, skipDays, pieces: { types: activePieces(pieceTypes), asked, links: linked } }), [massPlatforms, today, existing, skipDays, pieceTypes, asked, linked]);

  /** แถวดิบ → เติมแฮชแท็กเริ่มต้นของแบรนด์/แพลตฟอร์ม (แบบเดียวกับสร้างคอนเทนต์ใหม่) → รวมเป็นโพสต์ + ตรวจ → หน้าตรวจ */
  const review = (rows: MassRawRow[]) => {
    const withTags = rows.map((r) => {
      const code = matchPlatform(r.platform, massPlatforms);
      const plat = massPlatforms.find((p) => p.code === code);
      if (!code || plat?.useHashtags === false || !(r.caption.trim() || r.hashtags.trim())) return r;
      return { ...r, hashtags: normalizeHashtagText(r.hashtags, defaultHashtags(capCfg, brandId || null, code)) };
    });
    // ⏰ เวลาที่ AI ไม่ได้ใส่ = เวลาแนะนำแรกที่ยังว่าง (ของกลาง lib/content-post-slot · นับโพสต์ทุกแบรนด์ + ที่เพิ่งจัดในชุดนี้)
    const batch = new Map<string, SlotTaken[]>();
    const takenOn = (d: string): SlotTaken[] => [
      ...items.filter((c) => !c.is_template && c.status !== "cancelled" && c.plan_state !== "proposal" && c.scheduled_at && dateKeyOf(c.scheduled_at) === d && c.scheduled_at.length >= 16)
        .map((c) => ({ id: c.id, time: c.scheduled_at!.slice(11, 16), title: c.title })),
      ...(batch.get(d) ?? []),
    ];
    const g = groupMassPlan(withTags, {
      ...checkCtx, pillars: pillars.map((p) => ({ id: p.id, name: p.name })),
      defaultTime: (d) => {
        const tm = pickPostSlot(recTimesForDay(recTimes, d), takenOn(d), recTimes[String(weekdayOf(d))]?.[0]?.time ?? null).time;
        if (tm) batch.set(d, [...(batch.get(d) ?? []), { id: `new:${d}:${tm}`, time: tm }]);
        return tm;
      },
      products: allProducts, photos: sheetPhotos,
    });
    const usual = recTimes[String(weekdayOf(today))]?.[0]?.time ?? "19:00";
    if (!g.posts.length) { setDraftErr(g.errors[0]?.text ?? t("ไม่พบแถวที่อ่านได้ — ตรวจว่าวางทั้งตาราง (มีวันที่ แพลตฟอร์ม หัวข้อ)", "No readable rows — paste the whole table")); return false; }
    // ไอเดียที่เลือกไว้รายวัน → หัวข้อ บรีฟ รูปอ้างอิง และสินค้าตามไปกับใบที่ตรงกัน
    const drafted = fixed.length ? attachFixed(g.posts, fixed, { platformOf: (id) => findPiece(pieceTypes, id)?.platform ?? null, isStory: (id) => findPiece(pieceTypes, id)?.kind === "story", time: usual }).map((p) => checkPost(p, checkCtx)) : g.posts;
    const trendPosts = trendSlotPosts(drafted, { start: start < today ? today : start, end, todayKey: today, skipDays, perWeek: trendSlots, platforms: chosen.map((p) => p.code), time: recTimes[String(weekdayOf(today))]?.[0]?.time ?? "19:00", title: t("ช่องเทรนด์ (เลือกเทรนด์ใส่ทีหลัง)", "Trend slot (pick a trend later)") });
    const fresh = newProductSlotPosts([...drafted, ...trendPosts], { start: start < today ? today : start, end, count: newSlots, skipDays, platforms: chosen.map((p) => p.code), time: recTimes[String(weekdayOf(today))]?.[0]?.time ?? "19:00", title: t("สินค้าใหม่ (ใส่รหัสทีหลัง)", "New product (add code later)") });
    const regular = recurOn.map((o) => recurringPost({ ruleId: o.recurring_id, date: o.campaign_date, name: o.name, note: o.note, pieces: o.pieces }));
    const before = posts;
    setPosts([...drafted, ...[...trendPosts, ...fresh, ...regular].map((s0) => checkPost(s0, checkCtx))]); setRowErrors(g.errors);
    if (before.length) toastApi.undo(t(`ร่างใหม่แทน ${before.length} ใบเดิมแล้ว`, `Replaced ${before.length} earlier posts`), () => setPosts(before), { ms: 10000 }); setExpanded(new Set()); setDraftErr(null); setStep("review");
    return true;
  };
  const checkPaste = () => {
    if (!paste.trim()) { setDraftErr(t("ยังไม่มีข้อมูล — วางคำตอบจาก AI หรืออัปไฟล์ก่อน", "Paste the AI answer or upload a file first")); return; }
    setAiNote(null);
    review(parseMassPlanText(paste));
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const pf = await parseImportFile(f);
      setAiNote(null);
      review(rowsFromGrid([pf.headers, ...pf.rows.map((r) => pf.headers.map((h) => r[h] ?? ""))]));
    } catch (e) { setDraftErr(t("อ่านไฟล์ไม่สำเร็จ: ", "Could not read file: ") + (e as Error).message); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  };
  const aiInput = (): AiMassPlanInput => ({
    brand_id: brandId, start: planStart, end, skip_days: brief.skipDays, skip_mode: skipMode, freq: brief.freq, pieces: Object.fromEntries(asked.map((x) => [x.id, x.freq])), share, links: linked, platforms: chosen.map((p) => p.code),
    sources: [...srcSel], photo_keys: sheetPhotos.map((p) => p.key), product_ids: products.map((x) => x.id), product_roles: Object.fromEntries(products.flatMap((x) => (x.role ? [[x.id, x.role]] : []))), trend_ids: chosenTrends.map((x) => x.id as string),
    pillars: brief.pillars, campaign, extra, tone: brief.tone, recommended_times: recTimesText,
  });

  // ── AI หาไอเดียรายวัน: ทั้งช่วง (เฉพาะโพสต์ที่ยังไม่มีไอเดีย) หรือเฉพาะวัน · ไม่ลงปฏิทิน ──
  const [ideaBusy, setIdeaBusy] = useState(false);
  const [ideaAsk, setIdeaAsk] = useState<{ slots: DaySlot[]; input: AiMassPlanInput & { asks: IdeaAsk[]; taken: string[] } } | null>(null);   // ป๊อปขอ prompt
  const ideaCost = useAiCostNotice("ai.mass_plan");
  const planKey = useRef(""); planKey.current = brandId;
  const noIdea = slots.filter((s) => !slotDone(s.plan) && !optionsOf(ideas, s.key).length);
  const askSlots = noIdea.slice(0, IDEA_MAX_SLOTS);
  const poolCount = ideaPool(ideas, slots).length;
  const ideaInput = (want: DaySlot[]) => {
    const keys = new Set(want.map((s) => s.key));
    const asks = want.map((s): IdeaAsk => ({
      key: s.key, date: s.date, label: (units.find((u) => u.id === s.unit)?.ids ?? []).map((id) => findPiece(pieceTypes, id)).filter((x): x is NonNullable<typeof x> => !!x).map((x) => `${labelOf(x.platform)} ${x.name}`).join(" + "),
      products: s.plan?.products ?? [], note: s.plan?.note ?? "", avoid: optionsOf(ideas, s.key).map((x) => x.title),
    }));
    return { ...aiInput(), fixed: [], asks, taken: [...new Set([...slots.filter((s) => !keys.has(s.key)).map((s) => s.plan?.title.trim() ?? ""), ...ideas.ideas.map((x) => x.title)])].filter(Boolean) };
  };
  const takeIdeas = (want: DaySlot[], r: MassIdeaAnswer) => {
    setIdeas((cur) => addIdeas(cur, want, r.ideas, () => crypto.randomUUID().slice(0, 13)));
    if (r.missing) pushToast("warning", t(`ยังไม่ได้ไอเดียอีก ${r.missing} โพสต์ — กดอีกครั้ง ระบบทำต่อเฉพาะที่ขาด`, `${r.missing} posts still need ideas — press again to continue`));
    r.warnings.forEach((w) => pushToast("warning", w));
    return t(`ได้ไอเดียใหม่ ${r.ideas.length} แบบ — กดวันในปฏิทินเพื่อเลือก`, `${r.ideas.length} new ideas — click a day to choose`);
  };
  const askIdeas = async (want: DaySlot[], viaPrompt: boolean) => {
    if (ideaBusy || !want.length || !validateSetup()) return;
    const input = ideaInput(want);
    if (viaPrompt) { setIdeaAsk({ slots: want, input }); return; }
    setIdeaBusy(true);
    try {
      const r = await aiMassIdeas(input);
      if (planKey.current !== brandId) return;   // เปลี่ยนแบรนด์ระหว่างรอ = ไม่เอาไอเดียของแบรนด์เดิมมาปน
      const msg = takeIdeas(want, r);
      if (!r.calls || !(await ideaCost.notify(r.calls, msg))) pushToast("success", msg);
    } catch (e) { pushToast("error", (e as Error).message); }
    finally { setIdeaBusy(false); }
  };
  const desk = useMediaQuery("(min-width: 1024px)");
  const dayOpen = step === "setup" && planOk && !!openDay && openDay >= planStart && openDay <= end ? openDay : null;
  const setupRef = useRef<HTMLDivElement>(null);
  const scrollBack = useRef<{ el: HTMLElement; top: number } | null>(null);
  const showDay = (d: string) => {
    if (!dayOpen && desk) {   // จำตำแหน่งเลื่อนของช่องตั้งค่า ปิดแผงแล้วกลับที่เดิม
      let el = setupRef.current?.parentElement ?? null;
      while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      scrollBack.current = el ? { el, top: el.scrollTop } : null;
    }
    setOpenDay((cur) => (cur === d && desk ? null : d));
  };
  useEffect(() => { if (!dayOpen && scrollBack.current) { const s = scrollBack.current; scrollBack.current = null; s.el.scrollTop = s.top; } }, [dayOpen]);
  useEscLayer(!!dayOpen && desk, () => setOpenDay(null));
  const dayProps: MassDayDetailProps | null = dayOpen ? {
    date: dayOpen, slots, units, ideas, onIdeas: setIdeas, skipped: skipDays.has(dayOpen), onRestoreDay: () => toggleSkip([dayOpen], false),
    special: specialDays.find((d) => d.date === dayOpen)?.label, existing: existing.filter((x) => x.date === dayOpen).map((x) => x.title), labelOf, products, canPickSku: canPickSku && !!brandId,
    onPickSku: (key) => { setSkuSlot(key); setSkuOpen(true); }, aiReady, busy: ideaBusy, onAsk: (want, viaPrompt) => void askIdeas(want, viaPrompt),
  } : null;
  const stepDay = (n: number) => { if (dayOpen) { const d = addDaysKey(dayOpen, n); if (d >= planStart && d <= end) setOpenDay(d); } };
  const dayNav = dayOpen && (
    <span className="inline-flex gap-1">
      <button type="button" onClick={() => stepDay(-1)} disabled={dayOpen <= planStart} aria-label={t("วันก่อนหน้า", "Previous day")} className="h-9 w-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:chevron-left" /></button>
      <button type="button" onClick={() => stepDay(1)} disabled={dayOpen >= end} aria-label={t("วันถัดไป", "Next day")} className="h-9 w-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:chevron-right" /></button>
    </span>
  );

  const runAi = async () => {
    if (!validateSetup()) return;
    if (planTotal > MASS_AI_MAX_ROWS) {
      setSetupErr(t(`รวม ≈ ${planTotal} โพสต์ เกินที่ AI ในระบบร่างได้ต่อครั้ง (${MASS_AI_MAX_ROWS}) — ลดความถี่หรือช่วงวัน หรือใช้ปุ่ม "ขอ prompt" แทน`, `≈ ${planTotal} posts is over the AI limit (${MASS_AI_MAX_ROWS}) — lower frequency/range or use the prompt button`));
      return;
    }
    rememberIfAsked();
    setAiBusy(true); setSetupErr(null);
    try {
      const r = await aiMassPlan({ ...aiInput(), fixed: fixed.map(({ images: _i, links: _l, ...f }) => { void _i; void _l; return f; }) });
      setAiNote({ model: r.model, warnings: r.warnings });
      if (!review(r.rows)) setStep("draft");
    } catch (e) { setSetupErr((e as Error).message); }
    finally { setAiBusy(false); }
  };

  const updatePost = (key: string, patch: Partial<MassPost>, recheck = false) => setPosts((list) => list.map((p) => {
    if (p.key !== key) return p;
    const next = { ...p, ...patch };
    return recheck ? checkPost(next, checkCtx) : next;
  }));
  const updateCaption = (key: string, platform: string, patch: { caption?: string; hashtags?: string }) =>
    setPosts((list) => list.map((p) => (p.key !== key ? p : { ...p, captions: p.captions.map((c) => (c.platform === platform ? { ...c, ...patch } : c)) })));

  // โพสต์ที่ตกวันที่ตั้งไม่ลง (AI ข้างนอกไม่ทำตาม / ลากไปวันนั้น) → ย้ายไปวันที่ลงได้ใกล้สุด · ย้อนได้
  const onSkipped = posts.filter((p) => skipDays.has(p.date) && !p.blocked);
  const moveOffSkip = (key?: string) => {
    const r = moveOffSkipDays(posts, { start: planStart, end, skip: skipDays, existingDates: existing.map((e) => e.date), only: (p) => !p.blocked && (!key || p.key === key) });
    if (!r.moved) { pushToast("warning", t("ไม่มีวันที่ลงได้เหลือในช่วงนี้", "No open day left in this range")); return; }
    const before = new Map(posts.filter((p, i) => r.items[i] !== p).map((p) => [p.key, p]));
    setPosts(r.items.map((p) => (before.has(p.key) ? checkPost(p, checkCtx) : p)));
    toastApi.undo(t(`ย้าย ${r.moved} โพสต์ไปวันที่ลงได้ใกล้สุดแล้ว`, `Moved ${r.moved} posts to the nearest open day`), () =>
      setPosts((list) => list.map((p) => { const b = before.get(p.key); return b ? { ...p, date: b.date, include: b.include, issues: b.issues, blocked: b.blocked } : p; })));
  };

  const removePost = (key: string) => {
    const at = posts.findIndex((p) => p.key === key), gone = posts[at];
    if (!gone) return;
    setPosts((l) => l.filter((p) => p.key !== key));
    toastApi.undo(t(`ลบ "${gone.title}" ออกจากแผนแล้ว`, `Removed "${gone.title}"`), () => setPosts((l) => (l.some((p) => p.key === key) ? l : [...l.slice(0, at), gone, ...l.slice(at)])));
  };
  /** เปลี่ยนประเภทของช่องทางในใบ — สตอรี่อยู่ใบเดียวกับโพสต์ไม่ได้ (ปฏิทินนับทั้งใบเป็นสตอรี่) → แยกเป็นอีกใบ */
  const setPiece = (key: string, platform: string, piece: string) => {
    const p = posts.find((x) => x.key === key); if (!p) return;
    const story = (id?: string) => findPiece(pieceTypes, id)?.kind === "story";
    const others = p.captions.filter((c) => c.platform !== platform);
    const mine = p.captions.filter((c) => c.platform === platform).map((c) => ({ ...c, piece: piece || undefined }));
    if (!others.some((c) => story(c.piece) !== story(piece))) { updatePost(key, { captions: p.captions.map((c) => (c.platform === platform ? mine[0] : c)) }); return; }
    const title = story(piece) ? `${p.title} · Story` : p.title.replace(/ · Story$/, "") + ` · ${pieceName(findPiece(pieceTypes, piece) ?? { name: labelOf(platform) })}`;
    const { recurring: _r, ...rest } = p; void _r;
    setPosts((l) => l.flatMap((x) => (x.key === key ? [{ ...x, captions: others }, checkPost({ ...rest, key: `${key}|${platform}|${Date.now()}`, title, captions: mine }, checkCtx)] : [x])));
    pushToast("success", t("แยกเป็นอีกใบแล้ว — สตอรี่ต้องอยู่คนละใบกับโพสต์", "Split into its own post — stories stay separate"));
  };

  const ticked = posts.filter((p) => p.include && !p.blocked);
  const readyCount = ticked.filter((p) => photosReady(p, pieceTypes)).length;
  const included = onlyReady ? ticked.filter((p) => photosReady(p, pieceTypes)) : ticked;
  const selected = useMemo(() => new Set(posts.filter((p) => p.include && !p.blocked).map((p) => p.key)), [posts]);
  const counts = {
    posts: included.length,
    captions: included.reduce((s, p) => s + p.captions.length, 0),
    warn: included.filter((p) => postLevel(p) === "warn").length,
    skip: posts.length - included.length,
    ratio: included.filter((p) => ratioIssues(p, pieceTypes, labelOf).length).length,
  };

  const save = async () => {
    if (!included.length) { pushToast("warning", t("ยังไม่มีโพสต์ที่ติ๊กไว้", "No posts selected")); return; }
    if (included.length > MASS_MAX_POSTS) { pushToast("warning", t(`ลงได้ครั้งละไม่เกิน ${MASS_MAX_POSTS} โพสต์`, `Max ${MASS_MAX_POSTS} posts at once`)); return; }
    setSaving(true);
    try {
      const fmt = bpFormats[brandId] ?? {};
      const r = await massImportContent(brandId, included.map((p) => {
        return {
          date: p.date, time: normTime(p.time) || "10:00", title: p.title.trim(), pillar_id: p.pillarId,
          brief: massPostBrief(p, labelOf, pieceTypes),
          post_type: joinPostTypes([...new Set(p.captions.map((c) => { const x = findPiece(pieceTypes, c.piece); return x ? piecePostType(x.kind) : null; }).filter((x): x is string => !!x))]),
          recurring: p.recurring,
          parent_sku_ids: p.productIds, ref_image_keys: p.refImages ?? [], ref_links: p.refLinks ?? [],
          // ประเภทที่เลือก → รูปแบบโพสต์จริง · ไม่ได้เลือกประเภท = ค่าประจำของแบรนด์
          platform_formats: Object.fromEntries(p.captions.flatMap((c) => { const x = findPiece(pieceTypes, c.piece); const v = x ? pieceFormat(x) : fmt[c.platform]; return v ? [[c.platform, v]] : []; })),
          captions: p.captions.map((c) => ({ platform: c.platform, caption: c.caption, hashtags: c.hashtags })),
          ref: p.key,
        };
      }));
      // C3: แนบรูปต่อโพสต์ (จับคู่ด้วย ref) · พลาดบางรูป = บอก ไม่ทำให้ทั้งชุดล้ม
      const byRef = new Map((r.refs ?? []).map((x) => [x.ref, x.id]));
      let photoFail = 0, photoOk = 0;
      for (const p of included) {
        const id = byRef.get(p.key);
        if (!id || !p.photos?.length) continue;
        for (const ph of p.photos) {
          try { await addContentAttachment(id, { kind: "image", r2_key: ph.key, file_name: ph.name }); photoOk++; } catch { photoFail++; }
        }
      }
      setPhotoErr(photoFail ? t(`แนบรูปไม่สำเร็จ ${photoFail} รูป (แนบแล้ว ${photoOk}) — เปิดการ์ดในปฏิทินแล้วแนบเพิ่มได้`, `${photoFail} photo(s) failed (${photoOk} attached) — attach from the calendar card`) : null);
      // ใบที่ลงแล้วออกจากแผน · ที่เหลืออยู่ในดราฟต์ต่อ
      setBatch(included.filter((p) => byRef.has(p.key)));
      setPosts((l) => l.filter((p) => !byRef.has(p.key)));
      setResult(r); setStep("done"); onCreated();
      pushToast("success", t(`ลงปฏิทินเป็นร่างแล้ว ${r.created} โพสต์`, `${r.created} draft posts added`));
    } catch (e) { pushToast("error", (e as Error).message); }
    finally { setSaving(false); }
  };
  const undo = async () => {
    if (!result?.ids.length) return;
    setUndoBusy(true);
    try {
      const r = await bulkDeleteContent(result.ids);
      pushToast("success", t(`ย้อนแล้ว — ยกเลิก ${r.success} โพสต์ที่เพิ่งลง`, `Undone — removed ${r.success} posts`));
      setUndoAsk(false); onCreated();
      setPosts((l) => [...batch.filter((b) => !l.some((p) => p.key === b.key)), ...l]); setBatch([]); setResult(null); setStep("review");   // กลับเข้าแผน รูปที่ใส่ไว้ยังอยู่
    } catch (e) { pushToast("error", (e as Error).message); }
    finally { setUndoBusy(false); }
  };

  // ── ขั้น 0: เริ่มจากรูป (mass-plan-photos · 1 กลุ่มรูป = 1 แผน) ──
  const photos = useMassPlanPhotos({ active: step === "photos", brands, brandId, setBrandId, platforms, items, recTimes, startDate: photoDate, onCreated, onClose });
  const photoFilesDone = useRef(false);
  const addPhotoFiles = photos.addFiles;
  useEffect(() => {
    if (!open || photoFilesDone.current || !photoFiles?.length) return;
    photoFilesDone.current = true;
    void addPhotoFiles(photoFiles);
  }, [open, photoFiles, addPhotoFiles]);

  // ── ดราฟต์: เซฟอัตโนมัติเมื่อมีแผนร่างแล้ว หรือเคยกดเซฟ (ข้อเสนอ 1) ──
  const [draftTitle, setDraftTitle] = useState("");
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [openDrafts, setOpenDrafts] = useState(0);
  const autoName = `${brandName || t("แผน Mass", "Mass plan")} ${thaiDateLabel(start)} – ${thaiDateLabel(end)}`;
  const draftStep: MassDraftData["step"] = step === "setup" || step === "draft" ? step : posts.length ? "review" : "setup";
  const finished = step === "done" && !posts.length && !!result?.created;
  const snap = useMemo(() => {
    const data: MassDraftData = {
      v: 1, step: draftStep, start, end, pieces, share, links, ideas, skip: [...skipSel].sort(), skipMode, recurOff: [...recurOff], pillars: [...selPillars], campaign, extra,
      products, trendSlots, newSlots, paste, sheetPhotos, posts, rowErrors,
    };
    const live = posts.filter((p) => !p.blocked);
    return { name: draftTitle.trim() || autoName, brand_id: brandId || null, data, post_count: live.length, ready_count: live.filter((p) => photosReady(p, pieceTypes)).length, status: finished ? "done" as const : "open" as const };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStep, start, end, pieces, share, links, ideas, skipSel, skipMode, recurOff, selPillars, campaign, extra, products, trendSlots, newSlots, paste, sheetPhotos, posts, rowErrors, draftTitle, autoName, brandId, finished]);
  const draft = useMassDraft(snap, posts.length > 0 || hasIdeas);
  useEffect(() => { if (open) listMassDrafts().then((l) => setOpenDrafts(l.filter((r) => !r.deleted_at && r.status === "open").length)).catch(() => {}); }, [open, draftsOpen, draft.id]);
  const openDraft = async (id: string) => {
    if (draft.id && draft.pending && draft.state !== "conflict" && !(await draft.save())) { pushToast("error", t("ดราฟต์ปัจจุบันยังเซฟไม่ได้ — ลองใหม่ก่อนเปิดแผนอื่น", "The current draft isn't saved — retry first")); return; }
    try {
      const full = await getMassDraft(id), d = readDraftData(full.data);
      if (!d) throw new Error(t("ดราฟต์นี้อ่านไม่ได้", "This draft can't be read"));
      const b = full.brand_id && brands.some((x) => x.id === full.brand_id) ? full.brand_id : brandId;
      const had = items.filter((c) => c.brand_id === b && !c.is_template && c.status !== "cancelled" && c.scheduled_at).map((c) => ({ date: dateKeyOf(c.scheduled_at), title: c.title, platforms: c.platforms ?? [] }));
      setBrandId(b); setStart(d.start); setEnd(d.end); setPieces(d.pieces); setShare(d.share); setLinks(d.links); setIdeas(d.ideas); setOpenDay(null); setSkipSel(new Set(d.skip)); setSkipMode(d.skipMode); setRecurOff(new Set(d.recurOff));
      setSelPillars(new Set(d.pillars)); setCampaign(d.campaign); setExtra(d.extra); setProducts(d.products); setTrendSlots(d.trendSlots); setNewSlots(d.newSlots); setPaste(d.paste); setSheetPhotos(d.sheetPhotos); setRowErrors(d.rowErrors);
      setPosts(d.posts.map((p) => checkPost(p, { ...checkCtx, existing: had, skipDays: new Set(d.skip) })));   // ตรวจวันชน/วันผ่านใหม่กับปฏิทินวันนี้
      setDraftTitle(full.name); setResult(null); setBatch([]); setAiNote(null); setDraftErr(null); setSetupErr(null); setPhotoErr(null);
      setStep(d.step === "review" && !d.posts.length ? "setup" : d.step);
      draft.attach({ id: full.id, rev: full.rev }); setDraftsOpen(false);
    } catch (e) { pushToast("error", (e as Error).message); }
  };
  const saveDraft = async () => { if (await draft.save()) pushToast("success", t("เซฟดราฟต์แล้ว — เปิดต่อได้จากปุ่ม แผนที่ทำค้าง", "Draft saved — reopen it from Plans in progress")); };
  /** ปิดหน้า: มีดราฟต์อยู่แล้ว = เซฟของล่าสุดให้ก่อน */
  const close = () => { if (draft.pending && (draft.id || posts.length || hasIdeas) && draft.state !== "conflict" && draft.state !== "not_ready") void draft.save().then((ok) => { if (!ok) pushToast("error", t("เซฟดราฟต์ล่าสุดไม่สำเร็จ", "The latest draft changes weren't saved")); }); onClose(); };

  const draftSafe = !!draft.id && draft.state !== "conflict" && draft.state !== "error" && draft.state !== "not_ready";
  const dirty = (step === "photos" && photos.dirty) || (step !== "photos" && !draftSafe && (posts.length > 0 || hasIdeas || (step !== "done" && paste.trim() !== "")));

  // ── ตารางตรวจ (MiniTable กลาง: ค้นหา/เรียง/ติ๊ก) ──
  const columns: MiniColumn<MassPost>[] = [
    {
      key: "date", header: t("วัน/เวลา", "Date/time"), width: "8.5rem", sortValue: (p) => `${p.date}${p.time}`,
      cell: (p) => (
        <div className="space-y-1">
          <input type="date" value={p.date} onChange={(e) => updatePost(p.key, { date: e.target.value }, true)} className="h-7 w-full rounded border border-slate-200 px-1 text-xs" aria-label={t("วันที่", "Date")} />
          <input type="time" value={p.time} onChange={(e) => updatePost(p.key, { time: e.target.value })} className="h-7 w-full rounded border border-slate-200 px-1 text-xs" aria-label={t("เวลา", "Time")} />
        </div>
      ),
    },
    {
      key: "title", header: t("หัวข้อ · แนว", "Title · pillar"), width: "1fr", sortValue: (p) => p.title,
      cell: (p) => (
        <div className="min-w-0">
          <input value={p.title} onChange={(e) => updatePost(p.key, { title: e.target.value }, true)} className="h-8 w-full rounded border border-slate-200 px-2 text-sm font-medium" aria-label={t("หัวข้อ", "Title")} />
          <div className="mt-1 text-xs text-slate-500 truncate">
            {p.pillarId ? pillars.find((x) => x.id === p.pillarId)?.name : <span className="text-slate-400">{t("ไม่ระบุแนว", "No pillar")}</span>}
            {p.productIds.length > 0 && <span className="text-emerald-700"> · {t("สินค้า", "Products")}: {p.productIds.map((id) => allProducts.find((x) => x.id === id)?.code ?? "").filter(Boolean).join(", ")}</span>}
            {p.trend && <span className="text-amber-700"> · <Icon name="hot" /> {p.trend}</span>}
            {briefFromCaptions(p.captions, labelOf) && <span className="text-slate-400"> · {briefFromCaptions(p.captions, labelOf)?.replace(/\n/g, " · ")}</span>}
          </div>
        </div>
      ),
    },
    {
      key: "platforms", header: t("ลงที่", "Platforms"), width: "9.5rem", sortValue: (p) => p.captions.length,
      cell: (p) => (
        <div>
          <div className="flex flex-wrap gap-1">
            {p.captions.map((c) => (
              <span key={c.platform} title={labelOf(c.platform)} className={`inline-flex items-center rounded-md border px-1 py-0.5 ${c.caption.trim() || !massPlatforms.find((x) => x.code === c.platform)?.useCaption ? "border-slate-200" : "border-amber-300 bg-amber-50"}`}>
                <PlatformIcon code={c.platform} iconKey={platformMeta(c.platform)?.icon_key ?? null} size={16} />
              </span>
            ))}
          </div>
          {p.captions.length > 0 && (
            <button type="button" onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(p.key)) n.delete(p.key); else n.add(p.key); return n; })}
              className="mt-1 text-xs text-violet-600 hover:underline">
              {expanded.has(p.key) ? t("ซ่อนแคปชั่น", "Hide captions") : t(`ดู/แก้แคปชั่น (${p.captions.length})`, `Captions (${p.captions.length})`)}
            </button>
          )}
        </div>
      ),
    },
    {
      key: "check", header: t("ผลตรวจ", "Check"), width: "13rem", sortValue: (p) => ({ error: 0, warn: 1, ok: 2 })[postLevel(p)],
      cell: (p) => {
        const lv = postLevel(p);
        return (
          <div className="text-xs leading-5">
            {lv === "ok" && <div className={LEVEL_CLS.ok}><Icon name={LEVEL_ICON.ok} /> {t("พร้อมลง", "Ready")}</div>}
            {p.issues.map((i, n) => (
              <div key={n} className={LEVEL_CLS[i.level]}>{i.level !== "info" && <Icon name={i.level === "error" ? LEVEL_ICON.error : LEVEL_ICON.warn} />} {i.text}</div>
            ))}
            {!p.blocked && skipDays.has(p.date) && <button type="button" onClick={() => moveOffSkip(p.key)} className="text-violet-700 hover:underline">{t("ย้ายไปวันว่างใกล้สุด", "Move to nearest open day")}</button>}
          </div>
        );
      },
    },
  ];

  const renderCaptions = (p: MassPost) => (
    <div className="grid gap-2 bg-slate-50 px-3 py-2 sm:grid-cols-2">
      {p.captions.map((c) => {
        const plat = massPlatforms.find((x) => x.code === c.platform);
        return (
          <div key={c.platform} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <PlatformIcon code={c.platform} iconKey={platformMeta(c.platform)?.icon_key ?? null} size={14} /> {labelOf(c.platform)}
              {plat?.useCaption === false && <span className="font-normal text-slate-400">· {t("ไม่ใช้แคปชั่น", "No caption")}</span>}
            </div>
            <textarea value={c.caption} onChange={(e) => updateCaption(p.key, c.platform, { caption: e.target.value })} rows={3}
              placeholder={plat?.useCaption === false ? t("แพลตฟอร์มนี้ลงแค่รูป", "Image-only platform") : t("ยังไม่มีแคปชั่น", "No caption yet")}
              className="w-full rounded border border-slate-200 px-2 py-1 text-xs" />
            {plat?.useHashtags !== false && (
              <input value={c.hashtags} onChange={(e) => updateCaption(p.key, c.platform, { hashtags: e.target.value })} placeholder="#hashtag"
                className="mt-1 h-7 w-full rounded border border-slate-200 px-2 text-xs text-violet-700" />
            )}
            {c.idea && <div className="mt-1 text-[11px] text-slate-500">{t("ไอเดียรูป/คลิป", "Visual idea")}: {c.idea}</div>}
          </div>
        );
      })}
    </div>
  );

  // ปฏิทินย่อของช่วงที่ลง (จุดสี = แพลตฟอร์มที่จะลงใหม่ · จุดเทา = ของเดิม · กรอบเหลือง = มีคำเตือน)
  const miniCal = useMemo(() => {
    if (!posts.length) return null;
    const dates = posts.map((p) => p.date).filter((d) => d >= today).sort();
    if (!dates.length) return null;
    const first = dates[0] < start ? dates[0] : start;
    const last = dates[dates.length - 1] > end ? dates[dates.length - 1] : end;
    const n = Math.min(daysInRange(first, last), 93);
    const lead = weekdayOf(first);
    return { first, n, lead };
  }, [posts, start, end, today]);

  const draftBtn = <button type="button" onClick={() => void saveDraft()} disabled={draft.state === "saving" || draft.state === "conflict"} className="h-9 px-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"><Icon name="bookmark" /> {t("เซฟดราฟต์", "Save draft")}</button>;
  const footer = (
    <div className="flex w-full flex-wrap items-center gap-2">
      {draft.state === "conflict" && <DraftStatus d={draft} onReload={() => { if (draft.id) void openDraft(draft.id); }} />}
      {step === "setup" && <>
        <button onClick={close} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button>
        {draftBtn}
        {canAi && <AiModeSwitch ai={aiPrompt} apiLabel={t("ให้ AI ในระบบร่าง", "In-system AI")} />}
        <div className="flex-1" />
        <button onClick={() => { if (validateSetup()) { rememberIfAsked(); setStep("draft"); } }}
          className={`h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium rounded-lg ${aiReady ? "text-slate-700 border border-slate-200 hover:bg-slate-50" : "text-white bg-violet-600 hover:bg-violet-700"}`}>
          <Icon name="list" /> {t("ขอ prompt ไปถาม AI เอง (ฟรี)", "Get prompt for your own AI (free)")}
        </button>
        {aiReady && chosen.length > 0 && <AiPriceTag k="ai.mass_plan" times={1 + chosen.length} />}
        {aiReady && <button onClick={runAi} disabled={aiBusy}
          className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">
          <Icon value="i:robot" /> {aiBusy ? t("AI กำลังวางแผน…", "AI is planning…") : t("ให้ AI ในระบบร่างเลย", "Let AI draft it")}
        </button>}
      </>}
      {step === "draft" && <>
        <button onClick={() => setStep("setup")} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon name="back" /> {t("แก้โจทย์", "Back")}</button>
        {draftBtn}
        <div className="flex-1" />
        <button onClick={checkPaste} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"><Icon name="done" /> {t("ตรวจข้อมูล", "Check")}</button>
      </>}
      {step === "review" && <>
        <button onClick={() => setStep(aiNote ? "setup" : "draft")} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon name="back" /> {t("ย้อนกลับ", "Back")}</button>
        <button onClick={() => { void draft.save().then((ok) => { if (ok) { pushToast("success", t("เซฟแล้ว — เปิดต่อได้จากปุ่ม แผนที่ทำค้าง", "Saved — reopen it from Plans in progress")); onClose(); } }); }} disabled={draft.state === "conflict"} className="h-9 px-3 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">{t("เซฟแล้วทำต่อทีหลัง", "Save for later")}</button>
        <div className="min-w-[10rem] flex-1 text-xs text-slate-500">
          <div>{t(`รูปครบ ${readyCount}/${ticked.length} ใบ`, `Images done ${readyCount}/${ticked.length}`)}{counts.warn > 0 && t(` · มีคำเตือน ${counts.warn}`, ` · ${counts.warn} warnings`)}{counts.ratio > 0 && t(` · สัดส่วนรูปไม่ตรง ${counts.ratio}`, ` · ${counts.ratio} wrong ratio`)}</div>
          <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={onlyReady} onChange={(e) => setOnlyReady(e.target.checked)} className="h-3.5 w-3.5 accent-violet-600" />{t("ลงเฉพาะใบที่รูปครบ", "Only posts with images")}</label>
        </div>
        <button onClick={save} disabled={saving || !counts.posts} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">
          <Icon name="calendar" /> {saving ? t("กำลังลง…", "Saving…") : onlyReady ? t(`ลงปฏิทินจริง ${counts.posts} ใบที่พร้อม`, `Add ${counts.posts} ready posts`) : t(`ลงปฏิทินจริง ${counts.posts} ใบ`, `Add ${counts.posts} posts`)}
        </button>
      </>}
      {step === "done" && <>
        {canDelete && !!result?.ids.length && (
          <button onClick={() => setUndoAsk(true)} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"><Icon name="back" /> {t("ยกเลิกทั้งชุดนี้", "Undo this batch")}</button>
        )}
        <div className="flex-1" />
        {posts.length > 0 && <button onClick={() => setStep("review")} className="h-9 px-4 text-sm font-medium text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50">{t(`ทำต่ออีก ${posts.length} ใบ`, `Continue with ${posts.length} left`)}</button>}
        <button onClick={close} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700">{t("ไปดูในปฏิทิน", "Back to calendar")}</button>
      </>}
    </div>
  );

  return (
    <>
      {pillarMgr && (
        <LabelManagerModal open onClose={() => setPillarMgr(false)} kinds={["pillar"]} pillars={allPillars} canEdit={canRemember}
          title={t("แนวคอนเทนต์", "Content styles")} onChanged={() => void reloadPillars()} />
      )}
      <ERPModal open={open} onClose={close} size="xl" storageKey="content-mass-plan" hasUnsavedChanges={dirty}
        title={t("วางแผนแบบ Mass", "Mass planning")}
        description={t("ตั้งโจทย์ → ให้ AI ร่างหลายวันหลายแพลตฟอร์ม → ตรวจ → ลงปฏิทินเป็นร่างทีเดียว (ไม่ทับของเดิม)", "Brief → AI drafts many posts → review → add as drafts (never overwrites)")}
        footer={step === "photos" ? photos.footer : footer}>
        {/* ตัวบอกขั้น */}
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
          {([["photos", t("0 เริ่มจากรูป", "0 Start from photos")], ["setup", t("1 ตั้งโจทย์", "1 Brief")], ["draft", t("2 ร่างกับ AI", "2 Draft with AI")], ["review", t("3 ตรวจก่อนลง", "3 Review")], ["done", t("4 ลงแล้ว", "4 Done")]] as [Step, string][]).map(([s, label], i) => (
            <span key={s} className="inline-flex items-center gap-2">
              {i > 0 && <span className="text-slate-300">›</span>}
              {(s === "photos" || s === "setup") && (step === "photos" || step === "setup") && step !== s
                ? <button type="button" onClick={() => setStep(s)} className="rounded-full px-2.5 py-1 text-violet-600 underline-offset-2 hover:bg-violet-50 hover:underline">{label}</button>
                : s === "review" && posts.length > 0 && (step === "setup" || step === "draft")
                ? <button type="button" onClick={() => setStep("review")} className="rounded-full px-2.5 py-1 text-violet-600 hover:bg-violet-50">{label} ({posts.length})</button>
                : <span className={step === s ? "rounded-full bg-violet-100 px-2.5 py-1 font-medium text-violet-700" : "text-slate-400"}>{label}</span>}
            </span>
          ))}
          {step !== "photos" && <span className="ml-auto flex flex-wrap items-center gap-2">
            {draft.state !== "conflict" && <DraftStatus d={draft} onReload={() => {}} />}
            <button type="button" onClick={() => setDraftsOpen(true)} className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50"><Icon name="bookmark" /> {t("แผนที่ทำค้าง", "Plans in progress")}{openDrafts > 0 && <span className="ml-1 rounded-full bg-violet-600 px-1.5 text-[11px] text-white">{openDrafts}</span>}</button>
          </span>}
        </div>
        {(draft.id || posts.length > 0) && step !== "photos" && step !== "done" && (
          <input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} placeholder={autoName} maxLength={120} aria-label={t("ชื่อดราฟต์", "Draft name")} className="mb-3 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm font-medium" />
        )}

        {step === "photos" && photos.body}
        {step === "setup" && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          {dayProps && desk && (
            <div className="min-w-0 space-y-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setOpenDay(null)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="back" /> {t("กลับไปตั้งค่าแผน", "Back to plan settings")}</button>
                <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-800">{dayTitle(dayProps.date)}</h3>{dayNav}
              </div>
              <MassDayDetail {...dayProps} />
            </div>
          )}
          <div ref={setupRef} className={`min-w-0 space-y-4 ${dayProps && desk ? "hidden" : ""}`}>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <label className="block">
                <span className="mb-1 block text-xs text-slate-500">{t("แบรนด์", "Brand")}</span>
                <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className={inputCls}>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-slate-500">{t("ตั้งแต่วันที่", "From")}</span>
                <input type="date" value={start} min={today} onChange={(e) => setStart(e.target.value)} className={inputCls} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-slate-500">{t("ถึงวันที่", "To")}</span>
                <input type="date" value={end} min={start || today} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
              </label>
            </div>
            <div className="-mt-2 flex flex-wrap items-center gap-1.5">
              {([["week", t("สัปดาห์นี้", "This week")], ["2w", t("2 สัปดาห์", "2 weeks")], ["next", t("เดือนหน้า", "Next month")]] as ["week" | "2w" | "next", string][]).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setRange(k)} className="h-7 px-2.5 rounded-full border border-slate-200 bg-white text-xs text-slate-600 hover:border-violet-300 hover:text-violet-700">{l}</button>
              ))}
              {rangeOk && <span className="text-[11px] text-slate-400">{t(`${daysInRange(start, end)} วัน`, `${daysInRange(start, end)} days`)}</span>}
              {brandId && card != null && (
                <button type="button" onClick={() => setCardOpen(true)}
                  className={`ml-auto inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-[11px] ${cardFilled.done ? "border-slate-200 bg-slate-50 text-slate-600" : "border-amber-200 bg-amber-50 text-amber-800"}`}
                  title={cardFilled.done ? t("AI ใช้ข้อมูลนี้วางแผนและเขียนแคปชั่น", "AI uses it to plan and write") : t("ยังไม่ได้ทำ — AI จะรู้จักแบรนด์น้อย แผนออกมากลาง ๆ", "Not set — AI knows little about this brand")}>
                  <Icon name={cardFilled.done ? "note" : "warning"} />
                  {cardFilled.done ? t(`การ์ดแบรนด์ ${cardFilled.done}/${cardFilled.total}`, `Brand card ${cardFilled.done}/${cardFilled.total}`) : t("การ์ดรู้จักแบรนด์ยังไม่ทำ · ทำการ์ด", "No brand card · set up")}
                  {!!card?.highlights.length && <span className="text-slate-500">· {t(`เด่น ${card.highlights.length}`, `${card.highlights.length} hero`)}</span>}
                </button>
              )}
            </div>
            {planOk && (
              <div className="rounded-xl border border-slate-200 p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-600">{t("วันที่ไม่ลง", "Days to skip")}</span>
                  <span className="text-[11px] text-slate-500">{skipDays.size
                    ? t(`ข้าม ${skipDays.size} วัน · เหลือลงได้ ${openCount} วัน`, `${skipDays.size} skipped · ${openCount} days left`)
                    : desk ? t("คลิกขวาที่วันในปฏิทินภาพรวม แล้วเลือกไม่ลง", "Right-click a day in the preview calendar, then Skip") : t("กดค้างที่วันในปฏิทินภาพรวม แล้วเลือกไม่ลง", "Long-press a day in the preview calendar, then Skip")}</span>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => overviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="h-7 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 lg:hidden">{t("เลือกในปฏิทิน", "Pick on calendar")}</button>
                    <button type="button" onClick={() => void skipHolidays()} disabled={holBusy} className="h-7 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">{holBusy ? t("กำลังโหลด…", "Loading…") : t("ข้ามวันหยุดบริษัท", "Skip company holidays")}</button>
                    {skipDays.size > 0 && <button type="button" onClick={() => toggleSkip([...skipDays], false)} className="h-7 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50">{t("ล้าง", "Clear")}</button>}
                  </div>
                </div>
                {skipDays.size > 0 && (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap gap-1">
                      {[...skipDays].slice(0, 14).map((d) => (
                        <button key={d} type="button" onClick={() => toggleSkip([d], false)} title={t("เอากลับมาลง", "Post on this day again")}
                          className="h-6 rounded-md border border-rose-200 bg-rose-50 px-1.5 text-[11px] text-rose-700 hover:bg-rose-100">{wd()[weekdayOf(d)]} {Number(d.slice(8))}/{Number(d.slice(5, 7))} ×</button>
                      ))}
                      {skipDays.size > 14 && <span className="self-center text-[11px] text-slate-500">{t(`+อีก ${skipDays.size - 14} วัน`, `+${skipDays.size - 14} more`)}</span>}
                    </div>
                    <Choice use="one" label={t("โพสต์ของวันที่ข้าม", "Posts from skipped days")} value={skipMode} onChange={setSkipMode}
                      options={[
                        { key: "move", label: "ย้ายไปวันอื่น", label_en: "Move to other days", title: t("จำนวนโพสต์รวมเท่าเดิม", "Same total posts") },
                        { key: "drop", label: "ตัดทิ้ง", label_en: "Drop them", title: t("จำนวนโพสต์ลดลงตามวันที่ข้าม", "Fewer posts") },
                      ]} />
                  </div>
                )}
              </div>
            )}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">{t("จะลงอะไร ที่ไหน กี่ชิ้น", "What to post, where, how many")}</span>
                <div className="flex items-center gap-1.5">
                  {preset && (
                    <button type="button" onClick={applyPreset} className="h-7 px-2.5 inline-flex items-center gap-1 text-xs text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50">
                      <Icon name="bookmark" /> {preset.saved ? t(`ใช้ค่าที่จำไว้ของแบรนด์ (${preset.codes.length})`, `Use saved brand set (${preset.codes.length})`) : t(`ติ๊กตามแพลตฟอร์มของแบรนด์ (${preset.codes.length})`, `Tick brand platforms (${preset.codes.length})`)}
                    </button>
                  )}
                  {chosen.length > 0 && <button type="button" onClick={() => replacePieces({}, t("ล้างจำนวนแล้ว", "Counts cleared"))} className="h-7 px-2.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ล้าง", "Clear")}</button>}
                </div>
              </div>
              <div className="mb-1.5"><MassRecipeBar pieces={pieces} links={links} share={share} onApply={applyRecipe} canEdit={canPieces} /></div>
              <MassPiecePicker plats={massPlatforms} plan={{ freq: pieces, links }} onPlan={setPlan} countOf={pieceCount} canEdit={canPieces}
                noteOf={(code) => { const th = freqHint(code).text; if (!th) return null; const h = t(th, freqHintTextEn(th)); const warn = chosen.some((p) => p.code === code) && freqOverHint(code, freqOf(code)); return { warn, text: warn ? t(`รวมเกินช่วงทั่วไป (${h})`, `Above typical (${h})`) : `${t("ทั่วไป", "typical")} ${h}` }; }} />
              {chosen.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>{t(`${chosen.length} ช่องทาง`, `${chosen.length} channels`)}</span>
                  <span>{t(`ลงรวม ≈ ${planTotal} ครั้ง`, `≈ ${planTotal} posts in total`)}</span>
                  <span className="font-medium text-slate-800"><Icon name="camera" /> {t(`ทีมต้องทำรูป/คลิปจริง ≈ ${production.min === production.max ? production.max : `${production.min}–${production.max}`} ชิ้น`, `Team makes ≈ ${production.min === production.max ? production.max : `${production.min}–${production.max}`} visuals`)}</span>
                </div>
              ) : (
                <div className="mt-2 text-xs text-slate-400">{t("กดช่องทางทางซ้าย แล้วใส่จำนวนที่จะลง", "Pick a channel, then set how many")}</div>
              )}
              {planTotal > MASS_AI_MAX_ROWS && (
                <div className="mt-1 text-xs text-amber-700"><Icon name="warning" /> {t(`รวมเกิน ${MASS_AI_MAX_ROWS} — ปุ่ม AI ในระบบร่างครั้งเดียวไม่ไหว ลดความถี่/ช่วงวัน หรือใช้ปุ่มขอ prompt (ลงปฏิทินได้ครั้งละไม่เกิน ${MASS_MAX_POSTS} โพสต์)`, `Over ${MASS_AI_MAX_ROWS} — too many for the in-system AI`)}</div>
              )}
              {linked.length > 0 && <div className="mt-2 text-xs text-slate-600"><Icon value="i:link" /> {t("ที่เชื่อมไว้ = โพสต์เดียวกัน · ที่ไม่ได้เชื่อม = คนละเรื่อง", "Linked = the same post · not linked = different stories")}</div>}
              {chosen.length > 1 && !linked.length && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="h-4 w-4 accent-violet-600" />
                  {t("เรื่องเดียวกันลงหลายช่องทางได้ (ประหยัดงานถ่าย)", "Same story can go to several platforms (less shooting)")}
                </label>
              )}
              {canRemember && chosen.length > 0 && (
                <label className="mt-1.5 flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-4 w-4 accent-violet-600" />
                  <span>
                    {t(`จำชุดนี้เป็นค่าประจำของ ${brandName}`, `Remember this set for ${brandName}`)}
                    <span className="block text-[11px] text-slate-400">{t("ครั้งหน้ากดปุ่มเดียวได้ชุดเดิม · ใช้เป็นเป้ารายเดือนในแท็บวางแผนด้วย · แพลตฟอร์มที่ไม่ได้ติ๊กจะออกจากค่าประจำ · บันทึกตอนกดไปขั้นถัดไป", "Also used as monthly targets in the Plan tab · unticked platforms are removed · saved when you continue")}</span>
                  </span>
                </label>
              )}
            </div>
            {planOk && (recurRows.length > 0 || recur?.failed) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-2.5">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs"><span className="font-medium text-slate-700">{t("แบนเนอร์ประจำในช่วงนี้", "Regular banners in this range")}</span>
                  <span className="text-[11px] text-slate-500">{t("จากเทมเพลตประจำ · เข้าแผนให้เอง", "From recurring templates · added automatically")}</span></div>
                {recur?.failed ? <div className="text-xs text-amber-800">{t("โหลดเทมเพลตประจำไม่สำเร็จ — แผนจะยังไม่มีแบนเนอร์ประจำ", "Couldn't load recurring templates — they won't be in the plan")}</div> : (
                  <div className="space-y-1">{recurRows.map((o) => {
                    const off = skipDays.has(o.campaign_date);
                    return (
                      <label key={o.key} className={`flex cursor-pointer flex-wrap items-center gap-x-2 text-sm ${off ? "text-slate-400" : "text-slate-700"}`}>
                        <input type="checkbox" checked={!off && !recurOff.has(o.key)} disabled={off} onChange={(e) => setRecurOff((s0) => { const n = new Set(s0); if (e.target.checked) n.delete(o.key); else n.add(o.key); return n; })} className="h-4 w-4 accent-violet-600" />
                        <span className="text-xs text-slate-500">{getLang() === "en" ? o.campaign_date : thaiDateLabel(o.campaign_date)}</span><span>{o.name}</span>
                        <span className="inline-flex gap-1">{o.pieces.map((x) => <PlatformIcon key={x.platform} code={x.platform} iconKey={platformMeta(x.platform)?.icon_key ?? null} size={14} />)}</span>
                        {off && <span className="text-[11px]">{t("ตรงวันที่ไม่ลง", "On a skipped day")}</span>}
                      </label>
                    );
                  })}</div>
                )}
              </div>
            )}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-600">{t("แนวคอนเทนต์", "Content styles")}</span>
                {canRemember && <button type="button" onClick={() => setPillarMgr(true)} className="ml-auto h-7 px-2 inline-flex items-center gap-1 text-[11px] text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon name="settings" /> {t("จัดการแนว (แก้ชื่อ/อังกฤษ/ลบ)", "Manage styles")}</button>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {pillars.map((p) => {
                  const on = selPillars.has(p.name);
                  return (
                    <button key={p.id} type="button" className={chipCls(on)}
                      onClick={() => setSelPillars((s0) => { const n = new Set(s0); if (n.has(p.name)) n.delete(p.name); else n.add(p.name); return n; })}>
                      {on && <Icon name="done" />} {t(p.name, p.name_en || p.name)}
                    </button>
                  );
                })}
                {canRemember && (newPillar == null ? (
                  <button type="button" onClick={() => setNewPillar("")} className="h-8 px-3 rounded-full border border-dashed border-violet-300 text-sm text-violet-700 hover:bg-violet-50">＋ {t("เพิ่มแนว", "Add style")}</button>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <input autoFocus value={newPillar} maxLength={60} onChange={(e) => setNewPillar(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addPillar(); } if (e.key === "Escape") setNewPillar(null); }}
                      placeholder={t("เช่น แกะกล่อง", "e.g. Unboxing")} className="h-8 w-36 rounded-full border border-violet-300 px-3 text-sm focus:outline-none" />
                    <button type="button" onClick={() => void addPillar()} disabled={!newPillar.trim()} className="h-8 px-3 rounded-full bg-violet-600 text-sm text-white disabled:opacity-50">{t("เพิ่ม", "Add")}</button>
                    <button type="button" onClick={() => setNewPillar(null)} className="h-8 px-2 text-sm text-slate-500">{t("ยกเลิก", "Cancel")}</button>
                  </span>
                ))}
                {!pillars.length && !canRemember && <span className="text-xs text-slate-400">{t("ยังไม่มีแนวคอนเทนต์", "No styles yet")}</span>}
              </div>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs text-slate-500">{t("สินค้า / แคมเปญช่วงนี้", "Products / campaign")}</span>
              <textarea value={campaign} onChange={(e) => setCampaign(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-violet-400 focus:outline-none"
                placeholder={t("เช่น กระเป๋าหนังรุ่นใหม่ + โปร 11.11 ลด 11% ทั้งร้าน", "e.g. new leather bag + 11.11 sale 11% off")} />
            </label>
            <div className="-mt-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {products.map((x) => (
                  <span key={x.id} className="inline-flex max-w-full items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 py-0.5 pl-2.5 pr-1 text-xs text-emerald-800" title={x.name}>
                    <b className="font-medium">{x.code}</b><span className="max-w-[14rem] truncate text-emerald-700">{x.name}</span>
                    {x.role && (
                      <select value={x.role} onChange={(e) => setProducts((l) => l.map((y) => (y.id === x.id ? { ...y, role: e.target.value as PromoRole } : y)))} title={t("วิธีโปรโมท (บอก AI) — เปลี่ยนเฉพาะแผนนี้", "How to promote (told to the AI) — this plan only")}
                        aria-label={t("วิธีโปรโมท", "How to promote")} className={`h-5 rounded-full border px-1 text-[11px] ${PROMO_ROLE_META[x.role].cls}`}>
                        {PROMO_ROLES.map((k) => <option key={k} value={k}>{t(PROMO_ROLE_META[k].th, PROMO_ROLE_META[k].en)}</option>)}
                      </select>
                    )}
                    <button type="button" onClick={() => setProducts((l) => l.filter((y) => y.id !== x.id))} aria-label={t("เอาออก", "Remove")} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-emerald-100">×</button>
                  </span>
                ))}
                {canPickSku ? (
                  <button type="button" onClick={() => setSkuOpen(true)} disabled={!brandId}
                    className="h-7 px-2.5 inline-flex items-center gap-1 text-xs text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50 disabled:opacity-50">
                    <Icon name="add" /> {t("เลือกสินค้าจาก SKU การตลาด", "Pick from marketing SKUs")}{products.length ? ` (${products.length}/${MASS_MAX_PRODUCTS})` : ""}
                  </button>
                ) : <span className="text-[11px] text-slate-400">{t("เลือกจาก SKU การตลาดได้เมื่อมีสิทธิ์ดูหน้า SKU การตลาด", "Picking from marketing SKUs needs marketing SKU access")}</span>}
                {products.length > 1 && <button type="button" onClick={() => setProducts([])} className="h-7 px-2 text-xs text-slate-500 hover:text-slate-800">{t("ล้าง", "Clear")}</button>}
              </div>
              {products.length > 0 && <p className="mt-1 text-[11px] text-slate-400">{t("AI จะใส่รหัสสินค้าต่อโพสต์ → ลงปฏิทินแล้วระบบผูกสินค้าให้เอง (ตัวแรก = สินค้าหลัก)", "AI tags each post with product codes → products get linked when added")}</p>}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-600">{t("ข้อมูลจริงที่ AI อ่านก่อนวางแผน", "Real data the AI reads first")} <span className="font-normal text-slate-400">{t("· ใช้ทั้งสองปุ่ม · ไม่มีต้นทุน", "· both buttons · no cost data")}</span></div>
              <div className="flex flex-wrap gap-1.5">
                {MASS_CONTEXT_SOURCES.map((k) => {
                  const on = srcSel.has(k);
                  return (
                    <button key={k} type="button" className={chipCls(on)} onClick={() => setSrcSel((s0) => { const n = new Set(s0); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>
                      <input type="checkbox" checked={on} readOnly tabIndex={-1} aria-hidden className="pointer-events-none h-3.5 w-3.5 accent-violet-600" /> {srcText[k]}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <Icon name="hot" /> {t("เว้นช่องว่างให้เทรนด์", "Leave trend slots")}
              {[0, 1, 2].map((n) => (
                <button key={n} type="button" onClick={() => setTrendSlots(n)} className={chipCls(trendSlots === n)}>{n === 0 ? t("ไม่เว้น", "None") : t(`${n} ช่อง/สัปดาห์`, `${n}/week`)}</button>
              ))}
              <span className="text-[11px] text-slate-400">{t("เว้นใบว่างไว้ในแผน · เทรนด์มาเมื่อไหร่ กดเลือกใส่ได้คลิกเดียว", "Empty posts in the plan · pick a trend in one click later")}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <Icon value="i:package" /> {t("เว้นช่องให้สินค้าใหม่", "Leave new-product slots")}
              <NumberStepper value={newSlots} max={NEW_SLOT_MAX} onChange={setNewSlots} label={t("ช่องสินค้าใหม่", "New-product slots")} />
              <span className="text-[11px] text-slate-400">{t("กระจายทั้งช่วง · ยังไม่มีรหัสก็วางแผนได้ กดที่ใบแล้วเลือกสินค้าใส่ทีหลัง", "Spread over the range · plan before the code exists, then pick the product later")}</span>
            </div>
            <button type="button" onClick={() => setMoreOpen((v) => !v)} className="flex w-full items-center gap-2 text-left text-sm font-medium text-slate-700">
              <Icon value={moreOpen ? "i:chevron-down" : "i:chevron-right"} /> {t("ตั้งค่าเพิ่ม", "More settings")}
              <span className="truncate text-xs font-normal text-slate-500">
                {[chosenTrends.length ? t(`เทรนด์ ${chosenTrends.length}`, `${chosenTrends.length} trends`) : "", specialDays.length ? t(`วันสำคัญ ${specialDays.length}`, `${specialDays.length} key dates`) : "", extra.trim() ? t("มีคำสั่งเพิ่ม", "extra notes") : "", brief.tone ? t("พรอมต์แคปชั่นแบรนด์ ✓", "brand caption prompt ✓") : ""].filter(Boolean).join(" · ")}
              </span>
            </button>
            {moreOpen && (
              <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs text-slate-500">{t("สั่งเพิ่ม (ไม่บังคับ)", "Extra instructions (optional)")}</span>
              <input value={extra} onChange={(e) => setExtra(e.target.value)} className={inputCls} placeholder={t("เช่น เน้นลูกค้าผู้หญิงวัยทำงาน · ห้ามใช้คำว่าถูกที่สุด", "e.g. target working women")} />
            </label>
            <div className="rounded-lg border border-slate-200 px-3 py-2 space-y-1.5">
              <div className="text-xs font-medium text-slate-600"><Icon name="hot" /> {t("เทรนด์", "Trends")}</div>
              <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={searchTrends} onChange={(e) => setSearchTrends(e.target.checked)} className="mt-0.5 h-4 w-4 accent-violet-600" />
                <span>
                  {t("ให้ AI หาเทรนด์ล่าสุดก่อนวางแผน (ค้นเว็บ + แนบลิงก์ที่มา)", "Ask the AI to search current trends first (with sources)")}
                  <span className="block text-[11px] text-slate-400">{t("ใช้กับปุ่มขอ prompt — ChatGPT / Gemini ค้นเว็บให้ · AI ในระบบค้นเว็บเองไม่ได้ ใช้เฉพาะเทรนด์จากบอร์ด", "Prompt button only — ChatGPT/Gemini search the web · the in-system AI can't browse, it uses board trends only")}</span>
                </span>
              </label>
              <div className="text-xs text-slate-600">
                {t("บอร์ดเทรนด์ที่ใช้ (ติ๊กเลือกได้ · ใช้ได้ทั้งสองปุ่ม)", "Trend boards to use (both buttons)")}
                {" "}<a href="/tasks/trends" target="_blank" rel="noreferrer" className="text-violet-700 hover:underline">{t("จัดการบอร์ดเทรนด์", "Manage trends")}</a>
              </div>
              {trendOptions.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {trendOptions.map((r) => {
                    const on = !!r.id && selTrendIds.has(r.id);
                    const expired = !trendInRange(r, start, end);
                    return (
                      <button key={r.id ?? r.title} type="button" onClick={() => r.id && toggleTrend(r.id)} className={chipCls(on)}>
                        <input type="checkbox" checked={on} readOnly tabIndex={-1} aria-hidden className="pointer-events-none h-3.5 w-3.5 accent-violet-600" />
                        {trendLabel(toMassTrend(r))}
                        {expired && r.end_date && <span className="text-[11px] text-slate-400">{t(`หมดอายุ ${thaiDateLabel(r.end_date)}`, `ended ${r.end_date}`)}</span>}
                      </button>
                    );
                  })}
                </div>
              ) : <div className="text-xs text-slate-400">{t("ยังไม่มีบอร์ดเทรนด์ — เพิ่มที่หน้าเทรนด์แล้วกลับมาเลือกได้", "No trend boards yet")}</div>}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 space-y-1">
              <div><Icon name="calendar" /> {t("วันสำคัญที่ใส่ให้อัตโนมัติ", "Key dates included")}: {specialDays.length ? specialDays.map((d) => `${thaiDateLabel(d.date)} ${d.label}`).join(" · ") : t("ไม่มีในช่วงนี้", "none in range")}</div>
              {recTimesText && <div><Icon name="clock" /> {t("เวลาโพสต์ประจำ (ใช้เมื่อ AI ไม่ระบุเวลา)", "Usual posting times")}: {recTimesText}</div>}
              {brief.tone && <div><Icon name="note" /> {t("ใช้แนวทางการเขียนของแบรนด์ที่ตั้งไว้ (พรอมต์แคปชั่น) ด้วย", "Uses the brand's caption prompt as tone")}</div>}
              <div><Icon name="ai" /> {t("ปุ่ม AI ในระบบ: ใช้เวลาประมาณ 30–90 วินาที · ค่าใช้จ่ายราว 1–3 บาทต่อครั้ง ตามจำนวนโพสต์ (ไม่ส่งรูป) · ยังไม่ลงปฏิทินจนกว่าจะกดยืนยันในหน้าตรวจ", "AI in system: ~30–90s · about 1–3 THB per run · nothing is saved until you confirm")}</div>
            </div>
              </div>
            )}
            {setupErr && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{setupErr}</div>}
          </div>
          <div ref={overviewRef} className="min-w-0 scroll-mt-2 lg:sticky lg:top-0 lg:self-start">
            {chosen.length > 0 && planOk && (
              <div className="mb-2 space-y-1.5 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => void askIdeas(askSlots, !aiReady)} disabled={ideaBusy || !askSlots.length}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
                    <Icon value="i:robot" /> {ideaBusy ? t("AI กำลังหาไอเดีย…", "AI is finding ideas…") : !askSlots.length ? t("มีไอเดียครบแล้ว", "Every post has ideas") : aiReady ? t(`ให้ AI หาไอเดีย ${askSlots.length} โพสต์`, `AI ideas for ${askSlots.length} posts`) : t("ขอ prompt หาไอเดีย (ฟรี)", "Get an idea prompt (free)")}
                  </button>
                  {aiReady && askSlots.length > 0 && <AiPriceTag k="ai.mass_plan" times={Math.ceil(askSlots.length / IDEA_BATCH)} />}
                  {aiReady && askSlots.length > 0 && <button type="button" onClick={() => void askIdeas(askSlots, true)} disabled={ideaBusy} className="h-8 px-1 text-xs text-violet-700 hover:underline disabled:opacity-50">{t("หรือขอ prompt ฟรี", "or a free prompt")}</button>}
                </div>
                <div className="text-[11px] text-slate-600">{ideaBusy ? t("อ่านยอดขาย ของค้าง เทรนด์ วันสำคัญ และโพสต์เดิม แล้วคิดให้โพสต์ละ 3 แบบ · ราว 1 นาที", "Reading sales, slow stock, trends, key dates and past posts — 3 ideas per post, about a minute")
                  : hasIdeas ? <>{t(`เลือกเรื่องแล้ว ${slots.filter((s) => slotDone(s.plan)).length}/${slots.length} โพสต์`, `${slots.filter((s) => slotDone(s.plan)).length}/${slots.length} posts chosen`)}{poolCount > 0 && <> · {t(`ไอเดียที่ยังไม่ใช้ ${poolCount}`, `${poolCount} unused ideas`)} <button type="button" className="text-violet-700 hover:underline" onClick={() => { const before = ideas; setIdeas(clearUnused); toastApi.undo(t(`ล้างไอเดียที่ไม่ใช้ ${poolCount} อันแล้ว`, `Cleared ${poolCount} unused ideas`), () => setIdeas((cur) => restoreIdeas(cur, before))); }}>{t("ล้างที่ไม่ใช้", "Clear unused")}</button></>}</>
                  : t("AI ดูสินค้าขายดี ของค้าง เทรนด์ วันสำคัญ แล้วเสนอโพสต์ละ 3 แบบ เรากดวันเพื่อเลือกเอง", "The AI checks best sellers, slow stock, trends and key dates, then offers 3 ideas per post for you to choose")}{noIdea.length > IDEA_MAX_SLOTS && <> · {t(`ครั้งละไม่เกิน ${IDEA_MAX_SLOTS} โพสต์ กดซ้ำเพื่อทำต่อ`, `up to ${IDEA_MAX_SLOTS} posts per press`)}</>}</div>
              </div>
            )}
            <MassPlanOverview units={units} slots={slots} ideas={ideas} openDay={dayOpen} onOpenDay={showDay} start={planStart} end={end} skipDays={skipDays} onToggleDays={toggleSkip}
              plats={chosen.map((p) => ({ code: p.code, label: p.label, count: platCount(p.code) }))}
              existingDates={existing.map((x) => x.date).filter((d): d is string => !!d)} specialDays={specialDays} production={production} />
          </div>
          </div>
        )}

        {step === "draft" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <Icon name="ai" /> {t("ข้อมูลจริงใน prompt:", "Real data in prompt:")}
              {ctxBusy || !ctxReady ? <span className="text-slate-400">{t("กำลังโหลด… (คัดลอกตอนนี้ได้ แต่ยังไม่มีข้อมูลจริง)", "Loading… (copying now leaves it out)")}</span>
                : MASS_CONTEXT_SOURCES.filter((k) => srcSel.has(k)).map((k) => (
                  <span key={k} className={`rounded-full px-2 py-0.5 ${ctxData?.counts[k] ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>{srcText[k]} {ctxData?.counts[k] ? "✓" : t("— ไม่มีข้อมูล", "— none")}</span>
                ))}
              {ctxReady && !!ctxData?.notes.length && <span className="text-amber-700">{ctxData.notes[0]}</span>}
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-medium text-slate-800"><Icon name="image" /> {t("แผ่นรวมรูปมีเลข (ไม่บังคับ)", "Numbered photo sheet (optional)")}</div>
                <span className="text-xs text-slate-500">{t("ใส่รูปที่จะใช้ → ดาวน์โหลดแผ่นรวม R01… แนบไปพร้อม prompt → AI ตอบเลขรูป → วางกลับแล้วรูปเข้าแต่ละโพสต์เอง", "Add photos → download the R01… sheet → attach with the prompt → paste back and photos go to each post")}</span>
                <div className="flex-1" />
                {sheetPhotos.length > 0 && (() => {
                  const left = sheetPhotos.filter((p) => !p.desc).length;
                  return (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => void describeSheet()} disabled={!!descBusy || left === 0}
                        title={t("AI อ่านแต่ละรูปครั้งเดียว เก็บคำบรรยายไว้ที่คลังรูป — ใช้กับ AI ในระบบและใส่ใน prompt · รูปที่อ่านแล้วไม่อ่านซ้ำ", "AI reads each photo once and saves a description — used by in-system AI and the prompt · already-read photos are skipped")}
                        className="h-8 px-3 inline-flex items-center gap-1.5 text-sm text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50 disabled:opacity-50">
                        <Icon name="ai" /> {descBusy === "all" ? t("กำลังอ่านรูป…", "Reading photos…") : left ? t(`AI อ่านรูป (${left} รูปที่ยังไม่อ่าน)`, `AI describe (${left} unread)`) : t("อ่านครบทุกรูปแล้ว", "All photos described")}
                      </button>
                      {left > 0 && <AiPriceTag k="ai.photo_describe" times={left} />}
                    </span>
                  );
                })()}
                {sheetPhotos.length > 0 && (
                  <button type="button" onClick={() => void downloadSheet()} disabled={sheetBusy} className="h-8 px-3 inline-flex items-center gap-1.5 text-sm text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50 disabled:opacity-50">
                    <Icon name="download" /> {sheetBusy ? t("กำลังทำ…", "Building…") : t(`ดาวน์โหลดแผ่นรวม (${sheetPhotos.length} รูป)`, `Download sheet (${sheetPhotos.length})`)}
                  </button>
                )}
              </div>
              {sheetPhotos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {sheetPhotos.map((ph, i) => (
                    <span key={ph.key} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r2ImageUrl(ph.key, 160) ?? ""} alt={ph.name} className="h-16 w-16 rounded-md border border-slate-200 object-cover" />
                      <span className="absolute left-0 top-0 rounded-br-md rounded-tl-md bg-violet-600 px-1 text-[10px] font-medium text-white">{photoRef(i + 1)}</span>
                      {ph.desc && <span title={ph.desc} className="absolute bottom-0 right-0 rounded-tl-md rounded-br-md bg-emerald-600 px-1 text-[10px] text-white"><Icon name="done" /></span>}
                      <button type="button" onClick={() => removeSheetPhoto(ph.key)} aria-label={t("เอาออก", "Remove")} className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs text-slate-600 shadow">×</button>
                    </span>
                  ))}
                </div>
              )}
              {descErr && <div className="mt-2 text-xs text-rose-600">{descErr}</div>}
              {sheetPhotos.some((p) => p.desc) && (
                <div className="mt-2">
                  <button type="button" onClick={() => setDescOpen((v) => !v)} className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900">
                    <Icon value={descOpen ? "i:chevron-up" : "i:chevron-down"} /> {t(`คำบรรยายรูปที่ AI อ่านไว้ (${sheetPhotos.filter((p) => p.desc).length}/${sheetPhotos.length})`, `Saved photo descriptions (${sheetPhotos.filter((p) => p.desc).length}/${sheetPhotos.length})`)}
                  </button>
                  {descOpen && (
                    <ul className="mt-1 space-y-1">
                      {sheetPhotos.map((ph, i) => ph.desc ? (
                        <li key={ph.key} className="flex items-start gap-2 rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-700">
                          <span className="shrink-0 font-medium text-violet-700">{photoRef(i + 1)}</span>
                          <span className="min-w-0 flex-1">{ph.desc}</span>
                          <button type="button" onClick={() => void describeSheet(ph.key)} disabled={!!descBusy}
                            title={t("ให้ AI อ่านรูปนี้ใหม่ (คิดเงิน 1 ครั้ง · คำเดิมเก็บในประวัติ)", "Re-read this photo (1 paid run · old text kept in history)")}
                            className="shrink-0 inline-flex items-center gap-1 text-violet-700 hover:underline disabled:opacity-50">
                            <Icon name="refresh" /> {descBusy === ph.key ? t("กำลังอ่าน…", "Reading…") : t("อ่านใหม่", "Re-read")}
                          </button>
                        </li>
                      ) : null)}
                    </ul>
                  )}
                </div>
              )}
              {sheetPhotos.length < PHOTO_SHEET_MAX && (
                <div className="mt-2">
                  <ImageDropBox rz={sheetUp.rz} busy={sheetUp.busy} camera={false}
                    onFiles={(fs) => void sheetUp.upload(fs, PHOTO_SHEET_MAX - sheetPhotos.length).then((got) => setSheetPhotos((cur) => [...cur, ...got.filter((x) => !cur.some((y) => y.key === x.key))]))}
                    title={t(`ลากรูปมาวาง (สูงสุด ${PHOTO_SHEET_MAX} รูป)`, `Drop photos (max ${PHOTO_SHEET_MAX})`)} />
                  {sheetUp.prog && <UploadProgress {...sheetUp.prog} />}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-medium text-slate-800">{t("Prompt รวมทุกแพลตฟอร์ม (แนะนำ — ถามรอบเดียว เรื่องตรงกันข้ามแพลตฟอร์ม)", "Combined prompt (recommended)")}</div>
                <div className="flex-1" />
                <button onClick={() => copy("all", wrapPrompt(buildMassPlanPrompt(brief)))} className="h-8 px-3 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700">
                  <Icon name={copied === "all" ? "done" : "list"} /> {copied === "all" ? t("คัดลอกแล้ว", "Copied") : t("คัดลอก prompt", "Copy prompt")}
                </button>
              </div>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-2 text-xs text-slate-600">{wrapPrompt(buildMassPlanPrompt(brief))}</pre>
              <div className="mt-2 text-xs text-slate-500">{t("ก๊อปไปวางใน ChatGPT / Claude / Gemini → คัดลอกตารางคำตอบทั้งตาราง → วางในช่องด้านล่าง", "Paste into ChatGPT / Claude / Gemini → copy the whole answer table → paste below")}</div>
            </div>

            <div>
              <div className="mb-1.5 text-xs text-slate-500">{t("หรือถามแยกทีละแพลตฟอร์ม (แต่ละที่เขียนต่างกัน)", "Or ask per platform")}</div>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {chosen.map((p) => (
                  <div key={p.code} className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <PlatformIcon code={p.code} iconKey={platformMeta(p.code)?.icon_key ?? null} size={16} />
                      <span className="text-sm font-medium text-slate-700 w-28">{p.label}</span>
                      <span className="flex-1 min-w-[12rem] text-xs text-slate-500">
                        <b className="font-medium text-slate-700">{freqLabel(freqOf(p.code))} ≈ {platCount(p.code)} {t("โพสต์", "posts")}</b> · {platformRule(p)}
                      </span>
                      <button onClick={() => setShowEach((s) => (s === p.code ? null : p.code))} className="h-7 px-2 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50">{showEach === p.code ? t("ซ่อน", "Hide") : t("ดู prompt", "View")}</button>
                      <button onClick={() => copy(p.code, wrapPrompt(buildMassPlanPrompt(brief, [p])))} className="h-7 px-2 inline-flex items-center gap-1 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50">
                        <Icon name={copied === p.code ? "done" : "list"} /> {copied === p.code ? t("คัดลอกแล้ว", "Copied") : t("คัดลอก", "Copy")}
                      </button>
                    </div>
                    {showEach === p.code && <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{wrapPrompt(buildMassPlanPrompt(brief, [p]))}</pre>}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{t("วางคำตอบของ AI (ตาราง | ของ ChatGPT, Tab จาก Excel หรือ CSV ได้หมด)", "Paste the AI answer (markdown, Excel or CSV table)")}</span>
                <div className="flex-1" />
                <button onClick={() => fileRef.current?.click()} className="h-7 px-2 inline-flex items-center gap-1 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"><Icon name="upload" /> {t("อัปไฟล์ .xlsx / .csv", "Upload .xlsx / .csv")}</button>
                <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
              </div>
              <textarea value={paste} onChange={(e) => { setPaste(e.target.value); setDraftErr(null); }} rows={8}
                placeholder={"| วันที่ | เวลา | แพลตฟอร์ม | แนว | หัวข้อ | แคปชั่น | แฮชแท็ก | ไอเดียรูป/คลิป |\n| 3/11/2569 | 19:00 | Facebook | โชว์สินค้า | กระเป๋าใหม่ | ... | #... | ... |"}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs focus:border-violet-400 focus:outline-none" />
              {draftErr && <div className="mt-1 text-sm text-red-600">{draftErr}</div>}
            </div>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-3">
            {aiNote && (
              <div className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">
                <Icon name="ai" /> {t(`AI ในระบบร่างให้แล้ว (${aiNote.model}) — ตรวจ/แก้ได้ก่อนลง ยังไม่ได้บันทึก`, `Drafted by AI (${aiNote.model}) — review before saving`)}
                {aiNote.warnings.map((w, i) => <div key={i} className="mt-1 text-amber-700"><Icon name="warning" /> {w}</div>)}
              </div>
            )}
            {rowErrors.length > 0 && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 space-y-0.5">
                {rowErrors.slice(0, 6).map((e, i) => <div key={i}>{e.text}</div>)}
                {rowErrors.length > 6 && <div>{t(`…และอีก ${rowErrors.length - 6} แถว`, `…and ${rowErrors.length - 6} more`)}</div>}
              </div>
            )}
            {onSkipped.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <span className="min-w-0 flex-1"><Icon name="warning" /> {t(`${onSkipped.length} โพสต์ตรงวันที่ตั้งว่าไม่ลง`, `${onSkipped.length} posts are on skipped days`)}</span>
                <button type="button" onClick={() => moveOffSkip()} className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs font-medium text-amber-900 hover:bg-amber-100">{t("ย้ายไปวันว่างใกล้สุด", "Move to nearest open day")}</button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs">
                {([["photos", t("ใส่รูป", "Images")], ["calendar", t("ปฏิทิน", "Calendar")], ["table", t("ตาราง", "Table")]] as ["photos" | "calendar" | "table", string][]).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setReviewView(k)} className={`h-7 rounded-md px-3 ${reviewView === k ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{l}</button>
                ))}
              </div>
              <span className="text-xs font-medium text-amber-800">{t("ยังไม่ลงปฏิทินจริง", "Not on the calendar yet")}</span>
              <span className="text-xs text-slate-500">{reviewView === "photos" ? t("ใส่รูปแล้วติ๊กเขียวเอง · คลิปใส่รูปปกก่อน แล้วแนบไฟล์คลิปในการ์ดหลังลงปฏิทิน", "Add images here · for clips add a cover now and the file later in the card") : reviewView === "calendar" ? t("ลากย้ายวัน · กดการ์ดแก้/แนบรูป/เปลี่ยนสินค้า", "Drag to move · click to edit") : t("แก้แคปชั่นเต็ม ๆ · ติ๊กเลือกลง", "Edit captions · tick to include")}</span>
            </div>
            {reviewView === "photos" && <MassPhotoBoard posts={posts} types={pieceTypes} labelOf={labelOf} up={photoUp} onPatch={updatePost} onPiece={setPiece} onRemove={removePost} />}
            {reviewView === "calendar" && (
              <MassReviewBoard types={pieceTypes} up={photoUp} onPiece={setPiece} onRemove={removePost} posts={posts} pillars={pillars} products={allProducts} labelOf={labelOf}
                trends={(chosenTrends.length ? chosenTrends : trendOptions).map((r) => ({ title: r.title.trim(), summary: r.summary ?? null }))}
                onPatch={(key, patch, recheck) => updatePost(key, patch, recheck)} skipDays={skipDays} onMoveOffSkip={moveOffSkip}
                onPickProducts={(key) => { setSkuTarget(key); setSkuOpen(true); }} />
            )}
            {reviewView === "table" && <MiniTable<MassPost>
              rows={posts} columns={columns} rowKey={(p) => p.key}
              searchText={(p) => `${p.title} ${p.captions.map((c) => `${labelOf(c.platform)} ${c.caption}`).join(" ")}`}
              searchPlaceholder={t("ค้นหาหัวข้อ/แคปชั่น", "Search title/caption")}
              selectable selected={selected}
              onSelectedChange={(next) => setPosts((list) => list.map((p) => (p.blocked ? p : { ...p, include: next.has(p.key) })))}
              expandedKeys={expanded} renderExpanded={renderCaptions}
              countUnit={t("โพสต์", "posts")} dense
              title={<span className="text-sm font-medium">{t("เรื่องเดียวกันหลายแพลตฟอร์ม = รวมเป็น 1 โพสต์ (แคปชั่นแยกตามแพลตฟอร์ม)", "Same topic across platforms = 1 post")}</span>}
            />}
            {reviewView === "table" && miniCal && (
              <div>
                <div className="mb-1 text-xs text-slate-500">{t("ภาพรวม: จุดสี = แพลตฟอร์มที่จะลงใหม่ · จุดเทา = ของเดิม · กรอบเหลือง = มีคำเตือน", "Overview: colored = new · gray = existing · yellow = warning")}</div>
                <div className="grid grid-cols-7 gap-1">
                  {wd().map((w) => <div key={w} className="text-center text-[11px] text-slate-400">{w}</div>)}
                  {Array.from({ length: miniCal.lead }).map((_, i) => <div key={`b${i}`} />)}
                  {Array.from({ length: miniCal.n }).map((_, i) => {
                    const d = addDaysKey(miniCal.first, i);
                    const mine = included.filter((p) => p.date === d);
                    const old = existing.filter((e) => e.date === d).length;
                    const warn = mine.some((p) => postLevel(p) === "warn");
                    return (
                      <div key={d} className={`min-h-[2.4rem] rounded-md border px-1 py-0.5 ${warn ? "border-amber-300 bg-amber-50" : "border-slate-200"} ${d < today ? "opacity-40" : ""}`} title={mine.map((p) => p.title).join("\n")}>
                        <div className={`text-[11px] ${mine.length ? "font-medium text-slate-700" : "text-slate-400"}`}>{Number(d.slice(8))}{d.slice(8) === "01" ? ` ${thaiDateLabel(d).split(" ")[1]}` : ""}</div>
                        <div className="flex flex-wrap gap-0.5">
                          {mine.flatMap((p) => p.captions).slice(0, 8).map((c, n) => <span key={n} className="h-1.5 w-1.5 rounded-full" style={{ background: platformMeta(c.platform)?.color || "#7c3aed" }} />)}
                          {Array.from({ length: Math.min(old, 4) }).map((_, n) => <span key={`o${n}`} className="h-1.5 w-1.5 rounded-full bg-slate-300" />)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {step === "done" && result && (
          <div className="space-y-3">
            <div className="rounded-xl bg-emerald-50 px-4 py-3 text-emerald-800">
              <div className="font-medium"><Icon name="done" /> {t(`ลงปฏิทินแล้ว ${result.created} โพสต์ สถานะ "ร่าง"`, `${result.created} draft posts added`)}</div>
              <div className="mt-1 text-sm">{t("โพสต์เดิมไม่ถูกแตะ · เปิดการ์ดในปฏิทินเพื่อใส่รูป/ให้ AI เขียนแคปชั่นที่ยังว่าง · กด \"ยกเลิกทั้งชุดนี้\" ได้ถ้าลงผิด", "Existing posts untouched · open a card to add images or AI captions")}</div>
              {result.content_nos.length > 0 && <div className="mt-1 text-xs text-emerald-700">{result.content_nos[0]}{result.content_nos.length > 1 ? ` – ${result.content_nos[result.content_nos.length - 1]}` : ""}</div>}
            </div>
            {result.caption_error && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Icon name="warning" /> {result.caption_error}</div>}
            {result.product_error && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Icon name="warning" /> {result.product_error}</div>}
            {result.recurring_error && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Icon name="warning" /> {result.recurring_error}</div>}
            {posts.length > 0 && <div className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">{draft.state === "not_ready"
              ? t(`ยังเหลือ ${posts.length} ใบในแผนนี้ แต่ที่เก็บดราฟต์ยังไม่เปิดใช้ — ปิดหน้านี้แล้วจะหาย`, `${posts.length} posts left, but draft storage isn't on — closing loses them`)
              : t(`อีก ${posts.length} ใบอยู่ในดราฟต์ ใส่รูปแล้วค่อยลงเพิ่มได้`, `${posts.length} posts stay in the draft for later`)}</div>}
            {photoErr && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Icon name="warning" /> {photoErr}</div>}
            {(() => {
              // ยังต้องทำต่อ (นับจากโพสต์ที่ลงไป) — ให้ทีมรู้ว่าเหลืออะไร
              const kindOf = (id?: string) => findPiece(pieceTypes, id)?.kind;
              const noPhoto = batch.filter((p) => !photosReady(p, pieceTypes)).length;
              const noCap = batch.filter((p) => p.captions.some((c) => !c.caption.trim() && !["story", "banner"].includes(kindOf(c.piece) ?? ""))).length;
              const clips = batch.filter((p) => p.captions.some((c) => ["reel", "video"].includes(kindOf(c.piece) ?? ""))).length;
              const noProd = batch.filter((p) => !p.productIds.length).length;
              const todo = [
                clips ? t(`${clips} ใบเป็นคลิป — แนบไฟล์คลิปในการ์ด`, `${clips} clips — attach the video in the card`) : "",
                noPhoto ? t(`${noPhoto} โพสต์ยังไม่มีรูป — ถ่าย/แนบในการ์ด`, `${noPhoto} posts need photos`) : "",
                noCap ? t(`${noCap} โพสต์ยังมีแพลตฟอร์มที่ไม่มีแคปชั่น — กด AI เขียนในการ์ด`, `${noCap} posts missing captions`) : "",
                noProd ? t(`${noProd} โพสต์ยังไม่ผูกสินค้า`, `${noProd} posts without products`) : "",
              ].filter(Boolean);
              return todo.length ? (
                <div className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <div className="mb-1 font-medium text-slate-700">{t("ยังต้องทำต่อ", "Still to do")}</div>
                  <ul className="list-disc space-y-0.5 pl-5 text-slate-600">{todo.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              ) : null;
            })()}
            {!!result.product_links && <div className="text-sm text-slate-600"><Icon name="link" /> {t(`ผูกสินค้าให้แล้ว ${result.product_links} รายการ`, `${result.product_links} product links added`)}</div>}
            {result.skipped.length > 0 && (
              <div className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <div className="font-medium text-slate-700">{t(`ข้าม ${result.skipped.length} โพสต์`, `${result.skipped.length} skipped`)}</div>
                {result.skipped.slice(0, 10).map((s, i) => <div key={i} className="text-xs text-slate-500">{s.date} · {s.title} — {s.reason}</div>)}
              </div>
            )}
          </div>
        )}
      </ERPModal>
      {draftsOpen && <MassDraftsModal onClose={() => setDraftsOpen(false)} onOpen={(id) => void openDraft(id)} currentId={draft.id} brandName={(id) => brands.find((b) => b.id === id)?.name ?? ""}
        onRemoved={(id) => { if (id === draft.id) draft.attach(null); }} onRenamed={(r) => { if (r.id === draft.id) { setDraftTitle(r.name); draft.rebase(r.rev); } }} />}
      {dayProps && !desk && (
        <ERPModal open onClose={() => setOpenDay(null)} size="lg" title={dayTitle(dayProps.date)}
          footer={<div className="flex w-full items-center gap-2"><button type="button" onClick={() => setOpenDay(null)} className="h-10 flex-1 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white">{t("กลับปฏิทิน", "Back to calendar")}</button>{dayNav}</div>}>
          <MassDayDetail {...dayProps} />
        </ERPModal>
      )}
      {ideaAsk && (
        <AiPromptDialog ai={aiPrompt} open title={t("ขอ prompt หาไอเดีย", "Idea prompt")} onClose={() => setIdeaAsk(null)}
          description={t("ฟรี — คัดลอกไปถาม ChatGPT / Gemini แล้ววางคำตอบกลับ ไอเดียจะเข้าแต่ละวันให้เลือก", "Free — copy it to ChatGPT / Gemini, paste the answer back, and the ideas land on each day")}
          load={async () => ({ prompt: wrapPrompt(await massIdeasPrompt(ideaAsk.input)) })}
          onText={async (text) => { try { pushToast("success", takeIdeas(ideaAsk.slots, await aiMassIdeas(ideaAsk.input, text))); } catch (e) { return (e as Error).message; } }} />
      )}
      {skuOpen && (
        <MarketingSkuPickerModal open onClose={() => { setSkuOpen(false); setSkuTarget(null); setSkuSlot(null); }}
          title={skuSlot ? t("เลือกสินค้าของโพสต์นี้", "Pick products for this post") : t("เลือกสินค้าที่จะดันช่วงนี้", "Pick products to push")}
          description={t("ติ๊กได้หลายรุ่น (จำข้ามแท็บ/ข้ามหน้า) แล้วกดยืนยันทีเดียว · AI จะวางโพสต์ให้ครอบคลุมรุ่นที่เลือก", "Tick models, then confirm once · the AI spreads posts across them")}
          load={loadCatalog} takenIds={(skuSlot ? slots.find((s) => s.key === skuSlot)?.plan?.products ?? [] : products).map((x) => x.id)} startBrandId={brandId || null}
          taken={{ badge: t("เลือกแล้ว", "Picked"), short: t("เลือกแล้ว", "Picked"), hide: t("ซ่อนที่เลือกแล้ว", "Hide picked"), row: t("✓ เลือกแล้ว", "✓ Picked") }}
          warn={{ label: /out\s*of\s*stock/i, note: t("รุ่นนี้ติดป้าย Out Of Stock — ยังเลือกได้ แต่อาจไม่ควรดัน", "Marked Out Of Stock") }}
          confirmText={(n) => (n ? t(`ใช้ ${n} รุ่นนี้`, `Use ${n} models`) : t("เลือกรุ่น", "Pick models"))}
          onConfirm={async (ids) => {
            const slot = skuSlot ? slots.find((s) => s.key === skuSlot) : null;
            if (slot) {
              const add: IdeaProduct[] = fromCatalog(ids).map(({ id, code, name }) => ({ id, code, name })), cur = slot.plan?.products ?? [];
              if (cur.length + add.length > SLOT_MAX_PRODUCTS) pushToast("warning", t(`เลือกได้ไม่เกิน ${SLOT_MAX_PRODUCTS} รุ่นต่อโพสต์ — ตัดส่วนเกินออก`, `Max ${SLOT_MAX_PRODUCTS} models per post — extra ones dropped`));
              setIdeas((m) => patchSlot(m, slot, { products: [...cur, ...add].slice(0, SLOT_MAX_PRODUCTS) })); setSkuSlot(null);
              return;
            }
            await addProducts(ids);
            if (skuTarget) setPosts((list) => list.map((p) => (p.key === skuTarget ? { ...p, productIds: [...new Set([...p.productIds, ...ids])] } : p)));
            setSkuTarget(null);
          }} tabPrefKey="mass_plan_sku_tab" colsPrefKey="mass-plan-sku" showFullPageLink={false} />
      )}
      {cardOpen && brandId && (
        <BrandProfileModal brandId={brandId} brandName={brandName} onClose={() => setCardOpen(false)}
          onSaved={(p) => setCard((c) => ({ profile: p, highlights: c?.highlights ?? [] }))} />
      )}
      <ConfirmDialog open={undoAsk} onClose={() => setUndoAsk(false)} onConfirm={undo} loading={undoBusy} variant="danger"
        title={t("ยกเลิกทั้งชุดนี้?", "Undo this batch?")}
        message={t(`จะลบ ${result?.ids.length ?? 0} โพสต์ที่เพิ่งลงจากชุดนี้ (โพสต์อื่นไม่โดน)`, `Removes the ${result?.ids.length ?? 0} posts just added (nothing else)`)}
        confirmText={t("ยกเลิกทั้งชุด", "Undo batch")} />
    </>
  );
}
