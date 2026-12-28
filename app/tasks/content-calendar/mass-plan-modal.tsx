"use client";
/**
 * วางแผนแบบ Mass — ป๊อปในปฏิทินคอนเทนต์ (ปุ่ม "วางแผนแบบ Mass" ข้าง "+ สร้างคอนเทนต์")
 *   1) ตั้งโจทย์: แบรนด์ · ช่วงวัน · แพลตฟอร์ม + ความถี่ต่อแพลตฟอร์ม (ครั้ง/สัปดาห์ หรือ /เดือน · เริ่มที่ไม่ติ๊ก) · แนว · สินค้า/แคมเปญ
 *      การ์ดรู้จักแบรนด์ (ของกลาง ../content/brand-profile-modal) + เทรนด์: ให้ AI ข้างนอกค้นเว็บเอง (ติ๊ก) และ/หรือ เทรนด์จากบอร์ด 🔥
 *      สินค้า: เลือกรุ่นจาก SKU การตลาด (ป๊อปกลาง MarketingSkuPickerModal) → AI ใส่ "รหัสสินค้า" ต่อโพสต์ → ลงปฏิทินแล้วผูกสินค้าให้
 *      บอร์ดเทรนด์: ติ๊กเลือกเองได้ (ค่าตั้งต้น = มาแรง/กำลังมา ที่ยังไม่หมดอายุในช่วงนี้)
 *      จำชุดความถี่เป็นค่าประจำแบรนด์ได้ = เป้ารายเดือน "ทุกประเภท" (ตารางเดียวกับ 🎯 เป้าเดือนในแท็บวางแผน)
 *      วันที่ไม่ลง: กด/คลิกขวาวันในภาพรวมก่อนร่าง · ข้ามวันหยุดบริษัท · เลือกได้ว่าจำนวนโพสต์ย้ายไปวันอื่นหรือตัดทิ้ง → บอก AI ทั้งสองทาง + หน้าตรวจเตือน/ย้ายให้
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
import { StepInput } from "@/components/step-input";
import { MarketingSkuPickerModal, type SkuPickerCatalog } from "@/components/marketing-sku-picker-modal";
import { labelName } from "@/lib/marketing/sku-list";
import { copyText } from "@/components/copy-button";
import { AiModeSwitch, useAiPrompt } from "@/components/ai-prompt-mode";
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
  addDaysKey, briefFromCaptions, buildMassPlanPrompt, checkPost, countForPlan, daysInRange, freqFromMonthly, freqHint, freqHintTextEn, freqOverHint, groupMassPlan, matchPlatform, moveOffSkipDays, openDays,
  freqLabel, monthRange, monthlyFromFreq, normTime, normalizeHashtagText, parseMassPlanText, platformRule, postLevel, productionRange, rowsFromGrid, specialDaysBetween,
  activeTrends, massPostBrief, trendSlotPosts, photoRef, selectableTrends, thaiDateLabel, toMassTrend, trendInRange, trendLabel, weekdayOf,
  FREQ_MAX, MASS_AI_MAX_ROWS, MASS_CONTEXT_SOURCES, type MassContextSource, MASS_MAX_POSTS, MASS_MAX_PRODUCTS, MASS_MAX_TRENDS,
  type MassProduct, type TrendRowLike,
  type MassFreq, type MassFreqUnit, type MassIssue, type MassPlanBrief, type MassPlatform, type MassPost, type MassRawRow, type MassSkipMode,
} from "@/lib/marketing/mass-plan";
import {
  addContentAttachment, aiMassPlan, bulkDeleteContent, defaultHashtags, getBrandMonthlyTargets, getBrandProfile, getCaptionConfig, getRecommendedTimes, massImportContent, resolvePrompt,
  saveBrandMonthlyTargets,
  type BrandOption, type CaptionConfig, type ContentItem, type MassImportResult, type PlatformSettings, type RecommendedTimes,
} from "../data";
import { getBrandPlatforms, type BrandFormatMap, type BrandPlatformMap } from "../content/brand-platforms-modal";
import { BrandProfileModal } from "../content/brand-profile-modal";
import { brandProfileFilled, brandProfileLines, type BrandProfile } from "@/lib/marketing/brand-profile";
import { platformMeta, type PlatformOpt } from "../use-options";
import { pickPostSlot, recTimesForDay, type SlotTaken } from "@/lib/content-post-slot";
import { useMassPlanPhotos } from "./mass-plan-photos";
import { MassPlanOverview } from "./mass-plan-overview";
import { MassReviewBoard, useMassPhotoUpload } from "./mass-plan-review-board";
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

export function MassPlanModal({ open, onClose, brands, platforms, pset, items, defaultBrandId, defaultMonth, onCreated, startFromPhotos, photoFiles, photoDate }: {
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
  const canDelete = can("tasks.delete" as never);
  const canRemember = can("marketing.label.manage" as never);   // สิทธิ์เดียวกับแก้ 🎯 เป้าเดือน
  const canPickSku = can("marketing.sku.view" as never);         // ป๊อปเลือกรุ่นอ่านจาก /api/marketing/skus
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
  // แพลตฟอร์มเริ่มที่ "ไม่ติ๊กเลย" (เจ้าของขอ 2026-11-01) — กดเลือกทีละอัน หรือกดปุ่มใช้ค่าที่จำไว้ของแบรนด์
  const [selPlats, setSelPlats] = useState<Set<string>>(new Set());
  const [freq, setFreq] = useState<Record<string, MassFreq>>({});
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
  const [products, setProducts] = useState<MassProduct[]>([]);
  const [skuOpen, setSkuOpen] = useState(false);
  const [skuTarget, setSkuTarget] = useState<string | null>(null);   // เลือกสินค้าให้โพสต์นี้ (หน้าตรวจ)
  const [reviewView, setReviewView] = useState<"calendar" | "table">("calendar");
  const [trendSlots, setTrendSlots] = useState(1);
  // แผ่นรวมรูป R01… (แนบไปกับ prompt → AI ตอบเลขรูป → แจกรูปเข้าโพสต์เอง)
  // desc: undefined = ยังไม่ได้ถาม · null = ยังไม่มีคำบรรยาย · string = AI อ่านไว้แล้ว (เก็บที่คลังรูป)
  const [sheetPhotos, setSheetPhotos] = useState<{ key: string; name: string; desc?: string | null }[]>([]);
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
  const addProducts = async (ids: string[]) => {
    const cat = catalogRef.current;
    const labelOf = (id: string | null) => { const l = cat?.labels.find((x) => x.id === id); return l ? labelName(l) : null; };
    const picked = ids.map((id) => cat?.items.find((it) => it.parent_sku_id === id)).filter((it): it is NonNullable<typeof it> => !!it?.code)
      .map((it) => ({ id: it.parent_sku_id, code: it.code, name: it.name, label: labelOf(it.label_id) }));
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
  const chosen = useMemo(() => massPlatforms.filter((p) => selPlats.has(p.code)), [massPlatforms, selPlats]);
  const savedFreq = useMemo(() => Object.fromEntries(Object.entries(saved)
    .filter(([c]) => massPlatforms.some((p) => p.code === c)).map(([c, m]) => [c, freqFromMonthly(m)])) as Record<string, MassFreq>, [saved, massPlatforms]);
  // ปุ่มลัด: ค่าที่จำไว้ (มีความถี่) → ไม่มี = แพลตฟอร์มที่ตั้งไว้ต่อแบรนด์ (⚙️ ตั้งค่าต่อแบรนด์ · ความถี่ตั้งต้น)
  const preset = useMemo((): { saved: boolean; codes: string[] } | null => {
    if (Object.keys(savedFreq).length) return { saved: true, codes: massPlatforms.map((p) => p.code).filter((c) => savedFreq[c]) };
    const mine = bpMap[brandId];
    const codes = mine?.length ? massPlatforms.map((p) => p.code).filter((c) => mine.includes(c)) : [];
    return codes.length ? { saved: false, codes } : null;
  }, [savedFreq, bpMap, brandId, massPlatforms]);
  const freqOf = (code: string): MassFreq => freq[code] ?? savedFreq[code] ?? freqHint(code).def;
  const setPlatFreq = (code: string, patch: Partial<MassFreq>) => setFreq((all) => {
    const cur = all[code] ?? savedFreq[code] ?? freqHint(code).def;
    const unit = patch.unit ?? cur.unit;
    return { ...all, [code]: { unit, n: Math.min(FREQ_MAX[unit], Math.max(1, Math.round(patch.n ?? cur.n))) } };
  });
  const togglePlat = (code: string) => setSelPlats((s) => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });
  const applyPreset = () => {
    if (!preset) return;
    setSelPlats(new Set(preset.codes));
    if (preset.saved) setFreq((all) => ({ ...all, ...savedFreq }));
  };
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
  const specialDays = useMemo(() => (rangeOk ? specialDaysBetween(start, end) : []), [rangeOk, start, end]);
  const srcText: Record<MassContextSource, string> = {
    stock: t("ยอดขาย + สต็อก", "Sales + stock"), posts: t("โพสต์เดิมดี/ไม่ดี", "Past post results"), promos: t("โปรบนร้าน", "Shop promos"),
    albums: t("รูปในอัลบั้ม", "Album photos"), reviews: t("รีวิว + คำถามลูกค้า", "Reviews + questions"), ratio: t("สัดส่วนแนว", "Style mix"), memory: t("ความจำ AI ชอบ/ไม่ชอบ", "AI memory"),
  };
  const ctxKey = `${brandId}|${start < today ? today : start}|${end}|${MASS_CONTEXT_SOURCES.filter((s0) => srcSel.has(s0)).join(",")}`;
  const ctxReady = ctxData?.key === ctxKey;
  const brief: MassPlanBrief = {
    brandName, start, end, freq: Object.fromEntries(chosen.map((p) => [p.code, freqOf(p.code)])), share, platforms: chosen, pillars: pillars.filter((p) => selPillars.has(p.name)).map((p) => p.name),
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
  const platCount = (code: string) => (planOk ? countForPlan(freqOf(code), planStart, end, { days: skipDays, mode: skipMode }) : 0);
  const planCounts = chosen.map((p) => platCount(p.code));
  const planTotal = planCounts.reduce((a, b) => a + b, 0);
  const production = productionRange(planCounts, share);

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
    if (!chosen.length) { setSetupErr(t("เลือกแพลตฟอร์มอย่างน้อย 1 อัน (กดชื่อแพลตฟอร์ม หรือปุ่มใช้ค่าของแบรนด์)", "Pick at least one platform")); return false; }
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

  const existing = useMemo(() => items
    .filter((c) => c.brand_id === brandId && !c.is_template && c.status !== "cancelled" && c.scheduled_at)
    .map((c) => ({ date: dateKeyOf(c.scheduled_at), title: c.title, platforms: c.platforms ?? [] })), [items, brandId]);
  const checkCtx = useMemo(() => ({ platforms: massPlatforms, todayKey: today, existing, skipDays }), [massPlatforms, today, existing, skipDays]);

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
      products, photos: sheetPhotos,
    });
    if (!g.posts.length) { setDraftErr(g.errors[0]?.text ?? t("ไม่พบแถวที่อ่านได้ — ตรวจว่าวางทั้งตาราง (มีวันที่ แพลตฟอร์ม หัวข้อ)", "No readable rows — paste the whole table")); return false; }
    const slots = trendSlotPosts(g.posts, { start: start < today ? today : start, end, todayKey: today, skipDays, perWeek: trendSlots, platforms: chosen.map((p) => p.code), time: recTimes[String(weekdayOf(today))]?.[0]?.time ?? "19:00", title: t("ช่องเทรนด์ (เลือกเทรนด์ใส่ทีหลัง)", "Trend slot (pick a trend later)") });
    setPosts([...g.posts, ...slots.map((s0) => checkPost(s0, checkCtx))]); setRowErrors(g.errors); setExpanded(new Set()); setDraftErr(null); setStep("review");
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
  const runAi = async () => {
    if (!validateSetup()) return;
    if (planTotal > MASS_AI_MAX_ROWS) {
      setSetupErr(t(`รวม ≈ ${planTotal} โพสต์ เกินที่ AI ในระบบร่างได้ต่อครั้ง (${MASS_AI_MAX_ROWS}) — ลดความถี่หรือช่วงวัน หรือใช้ปุ่ม "ขอ prompt" แทน`, `≈ ${planTotal} posts is over the AI limit (${MASS_AI_MAX_ROWS}) — lower frequency/range or use the prompt button`));
      return;
    }
    rememberIfAsked();
    setAiBusy(true); setSetupErr(null);
    try {
      const r = await aiMassPlan({
        brand_id: brandId, start: start < today ? today : start, end, skip_days: brief.skipDays, skip_mode: skipMode, freq: brief.freq, share, platforms: chosen.map((p) => p.code),
        sources: [...srcSel], photo_keys: sheetPhotos.map((p) => p.key), product_ids: products.map((x) => x.id), trend_ids: chosenTrends.map((x) => x.id as string),
        pillars: brief.pillars, campaign, extra, tone: brief.tone, recommended_times: recTimesText,
      });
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

  const included = posts.filter((p) => p.include && !p.blocked);
  const selected = useMemo(() => new Set(posts.filter((p) => p.include && !p.blocked).map((p) => p.key)), [posts]);
  const counts = {
    posts: included.length,
    captions: included.reduce((s, p) => s + p.captions.length, 0),
    warn: included.filter((p) => postLevel(p) === "warn").length,
    skip: posts.length - included.length,
  };

  const save = async () => {
    if (!included.length) { pushToast("warning", t("ยังไม่มีโพสต์ที่ติ๊กไว้", "No posts selected")); return; }
    if (included.length > MASS_MAX_POSTS) { pushToast("warning", t(`ลงได้ครั้งละไม่เกิน ${MASS_MAX_POSTS} โพสต์`, `Max ${MASS_MAX_POSTS} posts at once`)); return; }
    setSaving(true);
    try {
      const fmt = bpFormats[brandId] ?? {};
      const r = await massImportContent(brandId, included.map((p) => {
        const plats = p.captions.map((c) => c.platform);
        return {
          date: p.date, time: normTime(p.time) || "10:00", title: p.title.trim(), pillar_id: p.pillarId,
          brief: massPostBrief(p, labelOf),
          parent_sku_ids: p.productIds,
          platform_formats: Object.fromEntries(Object.entries(fmt).filter(([k]) => plats.includes(k))),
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
      setUndoAsk(false); onCreated(); onClose();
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

  const dirty = (step === "photos" && photos.dirty) || (step !== "done" && step !== "photos" && (posts.length > 0 || paste.trim() !== ""));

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
            {p.productIds.length > 0 && <span className="text-emerald-700"> · {t("สินค้า", "Products")}: {p.productIds.map((id) => products.find((x) => x.id === id)?.code ?? "").filter(Boolean).join(", ")}</span>}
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

  const footer = (
    <div className="flex w-full flex-wrap items-center gap-2">
      {step === "setup" && <>
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        {canAi && <AiModeSwitch ai={aiPrompt} apiLabel={t("ให้ AI ในระบบร่าง", "In-system AI")} />}
        <div className="flex-1" />
        <button onClick={() => { if (validateSetup()) { rememberIfAsked(); setStep("draft"); } }}
          className={`h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium rounded-lg ${aiReady ? "text-slate-700 border border-slate-200 hover:bg-slate-50" : "text-white bg-violet-600 hover:bg-violet-700"}`}>
          <Icon name="list" /> {t("ขอ prompt ไปถาม AI เอง (ฟรี)", "Get prompt for your own AI (free)")}
        </button>
        {aiReady && <button onClick={runAi} disabled={aiBusy}
          className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">
          <Icon name="ai" /> {aiBusy ? t("AI กำลังวางแผน…", "AI is planning…") : t("ให้ AI ในระบบร่างเลย", "Let AI draft it")}
        </button>}
      </>}
      {step === "draft" && <>
        <button onClick={() => setStep("setup")} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon name="back" /> {t("แก้โจทย์", "Back")}</button>
        <div className="flex-1" />
        <button onClick={checkPaste} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"><Icon name="done" /> {t("ตรวจข้อมูล", "Check")}</button>
      </>}
      {step === "review" && <>
        <button onClick={() => setStep(aiNote ? "setup" : "draft")} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon name="back" /> {t("ย้อนกลับ", "Back")}</button>
        <div className="flex-1 text-xs text-slate-500">
          {t(`จะลง ${counts.posts} โพสต์ · การ์ดแคปชั่น ${counts.captions} · มีคำเตือน ${counts.warn} · ข้าม ${counts.skip}`, `${counts.posts} posts · ${counts.captions} captions · ${counts.warn} warnings · ${counts.skip} skipped`)}
        </div>
        <button onClick={save} disabled={saving || !counts.posts} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">
          <Icon name="calendar" /> {saving ? t("กำลังลง…", "Saving…") : t(`ลงปฏิทินเป็นร่าง ${counts.posts} โพสต์`, `Add ${counts.posts} draft posts`)}
        </button>
      </>}
      {step === "done" && <>
        {canDelete && !!result?.ids.length && (
          <button onClick={() => setUndoAsk(true)} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"><Icon name="back" /> {t("ยกเลิกทั้งชุดนี้", "Undo this batch")}</button>
        )}
        <div className="flex-1" />
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700">{t("ไปดูในปฏิทิน", "Back to calendar")}</button>
      </>}
    </div>
  );

  return (
    <>
      {pillarMgr && (
        <LabelManagerModal open onClose={() => setPillarMgr(false)} kinds={["pillar"]} pillars={allPillars} canEdit={canRemember}
          title={t("แนวคอนเทนต์", "Content styles")} onChanged={() => void reloadPillars()} />
      )}
      <ERPModal open={open} onClose={onClose} size="xl" storageKey="content-mass-plan" hasUnsavedChanges={dirty}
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
                : <span className={step === s ? "rounded-full bg-violet-100 px-2.5 py-1 font-medium text-violet-700" : "text-slate-400"}>{label}</span>}
            </span>
          ))}
        </div>

        {step === "photos" && photos.body}
        {step === "setup" && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="min-w-0 space-y-4">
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
                    : t("กดวันในปฏิทินภาพรวมเพื่อข้าม", "Click days in the preview calendar to skip them")}</span>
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
                <span className="text-xs font-medium text-slate-600">{t("แพลตฟอร์ม & ความถี่ (กดโลโก้เพื่อเลือก)", "Platforms & frequency (click a logo)")}</span>
                <div className="flex items-center gap-1.5">
                  {preset && (
                    <button type="button" onClick={applyPreset} className="h-7 px-2.5 inline-flex items-center gap-1 text-xs text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50">
                      <Icon name="bookmark" /> {preset.saved ? t(`ใช้ค่าที่จำไว้ของแบรนด์ (${preset.codes.length})`, `Use saved brand set (${preset.codes.length})`) : t(`ติ๊กตามแพลตฟอร์มของแบรนด์ (${preset.codes.length})`, `Tick brand platforms (${preset.codes.length})`)}
                    </button>
                  )}
                  {selPlats.size > 0 && (
                    <button type="button" onClick={() => setSelPlats(new Set())} className="h-7 px-2.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ล้าง", "Clear")}</button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {massPlatforms.map((p) => {
                  const on = selPlats.has(p.code);
                  const f = freqOf(p.code);
                  const hintTh = freqHint(p.code).text;
                  const hint = hintTh ? t(hintTh, freqHintTextEn(hintTh)) : "";
                  const over = on && freqOverHint(p.code, f);
                  return (
                    <div key={p.code} className={`rounded-xl border-[1.5px] p-2 transition ${on ? "border-violet-300 bg-white" : "border-slate-200 bg-slate-50/70"}`}>
                      <button type="button" onClick={() => togglePlat(p.code)} className="flex w-full min-w-0 items-center gap-1.5 text-left" aria-pressed={on}>
                        <span className={on ? "" : "opacity-50 grayscale"}><PlatformIcon code={p.code} iconKey={platformMeta(p.code)?.icon_key ?? null} size={20} /></span>
                        <span className={`min-w-0 flex-1 truncate text-xs ${on ? "font-medium text-slate-800" : "text-slate-500"}`}>{p.label}</span>
                        {on && <span className="shrink-0 whitespace-nowrap rounded-full bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">{t(`≈${platCount(p.code)} โพสต์`, `≈${platCount(p.code)} posts`)}</span>}
                        <input type="checkbox" checked={on} readOnly tabIndex={-1} aria-hidden className="pointer-events-none h-3.5 w-3.5 shrink-0 accent-violet-600" />
                      </button>
                      {on ? (
                        <div className="mt-2 space-y-1.5">
                          <StepInput value={f.n} onChange={(v) => { if (v != null) setPlatFreq(p.code, { n: v }); }} min={1} max={FREQ_MAX[f.unit]} integer
                            className={`h-8 w-full [&_input]:text-base [&_input]:font-medium ${over ? "[&_input]:text-amber-600" : ""}`} ariaLabel={t(`จำนวนครั้ง ${p.label}`, `${p.label} count`)} />
                          <div role="radiogroup" aria-label={t("หน่วย", "Unit")} className="flex h-7 overflow-hidden rounded-md border border-slate-200 text-[11px]">
                            {([["week", t("ต่อสัปดาห์", "per week")], ["month", t("ต่อเดือน", "per month")]] as [MassFreqUnit, string][]).map(([u, l]) => (
                              <button key={u} type="button" role="radio" aria-checked={f.unit === u} onClick={() => setPlatFreq(p.code, { unit: u })}
                                className={`min-w-0 flex-1 truncate px-1 ${f.unit === u ? "bg-violet-50 font-medium text-violet-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
                            ))}
                          </div>
                          {(hint || over) && (
                            <div className={`truncate text-[10px] ${over ? "text-amber-600" : "text-slate-400"}`} title={hint}>
                              {over ? t(`เกินช่วงทั่วไป (${hint})`, `Above typical (${hint})`) : `${t("ทั่วไป", "typical")} ${hint}`}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 truncate text-[10px] text-slate-400">{!p.useCaption ? t("ลงแค่รูป", "image only") : ""}{!p.useCaption && hint ? " · " : ""}{hint ? `${t("ทั่วไป", "typical")} ${hint}` : ""}</div>
                      )}
                    </div>
                  );
                })}
              </div>
              {chosen.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>{t(`เลือก ${chosen.length} แพลตฟอร์ม`, `${chosen.length} platforms`)}</span>
                  <span>{t(`แคปชั่น/โพสต์ทั้งช่วง ≈ ${planTotal}`, `≈ ${planTotal} posts in range`)}</span>
                  <span className="font-medium text-slate-800"><Icon name="camera" /> {t(`ทีมต้องทำรูป/คลิปจริง ≈ ${production.min === production.max ? production.max : `${production.min}–${production.max}`} ชิ้น`, `Team makes ≈ ${production.min === production.max ? production.max : `${production.min}–${production.max}`} visuals`)}</span>
                </div>
              ) : (
                <div className="mt-2 text-xs text-slate-400">{t("ยังไม่ได้เลือกแพลตฟอร์ม", "No platform picked yet")}</div>
              )}
              {planTotal > MASS_AI_MAX_ROWS && (
                <div className="mt-1 text-xs text-amber-700"><Icon name="warning" /> {t(`รวมเกิน ${MASS_AI_MAX_ROWS} — ปุ่ม AI ในระบบร่างครั้งเดียวไม่ไหว ลดความถี่/ช่วงวัน หรือใช้ปุ่มขอ prompt (ลงปฏิทินได้ครั้งละไม่เกิน ${MASS_MAX_POSTS} โพสต์)`, `Over ${MASS_AI_MAX_ROWS} — too many for the in-system AI`)}</div>
              )}
              {chosen.length > 1 && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="h-4 w-4 accent-violet-600" />
                  {t("เรื่องเดียวกันลงหลายแพลตฟอร์มได้ (ประหยัดงานถ่าย)", "Same story can go to several platforms (less shooting)")}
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
              <span className="text-[11px] text-slate-400">{t("ลงเป็นร่างว่าง ๆ · เทรนด์มาเมื่อไหร่ กดเลือกเทรนด์ใส่ได้คลิกเดียว", "Empty drafts · pick a trend in one click later")}</span>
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
            <MassPlanOverview start={planStart} end={end} skipDays={skipDays} onToggleDays={toggleSkip}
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
                {([["calendar", t("ปฏิทิน", "Calendar")], ["table", t("ตาราง", "Table")]] as ["calendar" | "table", string][]).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setReviewView(k)} className={`h-7 rounded-md px-3 ${reviewView === k ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{l}</button>
                ))}
              </div>
              <span className="text-xs text-slate-500">{reviewView === "calendar" ? t("ลากย้ายวัน · กดการ์ดแก้/แนบรูป/เปลี่ยนสินค้า", "Drag to move · click to edit") : t("แก้แคปชั่นเต็ม ๆ · ติ๊กเลือกลง", "Edit captions · tick to include")}</span>
            </div>
            {reviewView === "calendar" && (
              <MassReviewBoard posts={posts} pillars={pillars} products={products} labelOf={labelOf}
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
            {photoErr && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Icon name="warning" /> {photoErr}</div>}
            {(() => {
              // ยังต้องทำต่อ (นับจากโพสต์ที่ลงไป) — ให้ทีมรู้ว่าเหลืออะไร
              const noPhoto = included.filter((p) => !p.photos?.length).length;
              const noCap = included.filter((p) => p.captions.some((c) => !c.caption.trim())).length;
              const noProd = included.filter((p) => !p.productIds.length).length;
              const todo = [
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
      {skuOpen && (
        <MarketingSkuPickerModal open onClose={() => { setSkuOpen(false); setSkuTarget(null); }}
          title={t("เลือกสินค้าที่จะดันช่วงนี้", "Pick products to push")}
          description={t("ติ๊กได้หลายรุ่น (จำข้ามแท็บ/ข้ามหน้า) แล้วกดยืนยันทีเดียว · AI จะวางโพสต์ให้ครอบคลุมรุ่นที่เลือก", "Tick models, then confirm once · the AI spreads posts across them")}
          load={loadCatalog} takenIds={products.map((x) => x.id)} startBrandId={brandId || null}
          taken={{ badge: t("เลือกแล้ว", "Picked"), short: t("เลือกแล้ว", "Picked"), hide: t("ซ่อนที่เลือกแล้ว", "Hide picked"), row: t("✓ เลือกแล้ว", "✓ Picked") }}
          warn={{ label: /out\s*of\s*stock/i, note: t("รุ่นนี้ติดป้าย Out Of Stock — ยังเลือกได้ แต่อาจไม่ควรดัน", "Marked Out Of Stock") }}
          confirmText={(n) => (n ? t(`ใช้ ${n} รุ่นนี้`, `Use ${n} models`) : t("เลือกรุ่น", "Pick models"))}
          onConfirm={async (ids) => {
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
