"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — หน้าแก้งาน (ระยะ 2: หลายฉาก · แถบเวลาง่าย/ละเอียด · พื้นที่ปลอดภัย · เส้นช่วย · ลากวาง · ล็อก)
 *   ระยะ 3-6 (วางตามบอร์ด Claude Design): แถบบน = แบรนด์ · ตรวจด้วย AI · ทำหลายคลิป · ส่งออก
 *     ของในงานนี้ = กดสินค้า → หน้าต่างสินค้า (ตัดพื้น/ราคา ERP/สต๊อก) · ป้ายหมดสต๊อก · ใส่ทั้งรุ่น
 *     แผงซ้าย = กล่อง AI ทำคลิปจากประโยค · ชุดเทศกาล · เทมเพลต | แผงขวา = AI คิดหัวข้อ 5 แบบ · ราคา ERP · ท่าเข้า
 *     แถบเวลา = แถวเพลง · ลงจังหวะ | หน้าต่างส่งออก = หลายขนาด · อัลบั้ม/คิวโพสต์/ตั้งเวลา · แคปชัน AI · ตรวจก่อนส่งออก
 *   PC: หัว + แถบ "ของในงานนี้" + [เทมเพลต (ใช้กับฉากที่เลือก) | จอ + เครื่องมือ + แถบเวลา | ข้อความ/สินค้าในฉาก/สี/เตือน]
 *   มือถือ: จอบนสุด · เครื่องมือ · แถบเวลา · ชิปเทมเพลต · ของในงาน · แผงข้อความ · ปุ่มส่งออกติดล่าง
 *   ข้อมูลฉากเก็บใน scenes (ว่าง = ฉากเดียวจาก template_key — งานจากระยะ 1) · ตำแหน่ง/ล็อก/พื้นที่ปลอดภัย เก็บใน options
 *   บันทึกอัตโนมัติ (~1 วิ) · ลบฉาก/เอาสินค้าออก/ทำฉากละสินค้า ย้อนกลับได้จากแจ้งเตือนมุมจอ
 */
import { UiModeToggle } from "@/components/ui-mode-toggle";
import { useShellCompactRequest } from "@/lib/shell-compact";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { removeBackground } from "@/lib/remove-bg";
import { QuickMode } from "./quick-mode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import type { SkuPickerValue } from "@/components/pickers";
import { r2ImageUrl } from "@/lib/r2-image";
import { useMediaQuery } from "@/lib/use-media-query";
import { getPromoProject, listPromoMotions, listPromoTemplates, updatePromoProject, getBrandStyle, saveBrandStyle, uploadPromoFile, type BrandMotionStyle } from "@/lib/promo-video/client";
import { listBrands, type BrandOption } from "@/app/tasks/data";
import { listContentAlbums } from "@/components/asset-library/contents/data";
import { useAuth } from "@/components/auth";
import { festivalOf, resolveMotion } from "@/lib/promo-video/motions";
import { motionMapOf, resolveSceneFx, sceneItemsOf } from "@/lib/promo-video/scenes";
import { itemExitLen, itemExitStart, setItemFx } from "@/lib/promo-video/item-fx";
import { reorder, stepTime } from "@/lib/promo-video/timeline-math";
import { EL_KIND_LABEL } from "@/lib/promo-video/elements";
import { BottomSheet } from "@/components/modal";
import { CAMPAIGN_MAX_ITEMS, CAMPAIGN_PARTS, TEMPLATE_EXTRA_TEXTS, TEMPLATE_HINT, engineUsesMotion } from "@/lib/promo-video/template-engines";
import {
  ANIM_LEN, ASPECT_SIZE, itemAnimLen, itemAt, ENGINE_NEEDS_PNG, minSceneDuration, resolveLayout, sceneLength, sceneTiming, unsafeBoxes, videoDuration, videoSpans,
  type BoxKey, type ElementBox, type PromoScene, fxTimes } from "@/lib/promo-video/render";
import {
  PROMO_ASPECTS, PROMO_MAX_ITEMS, PROMO_MAX_SCENES,
  type PromoAspect, type PromoItem, type PromoItemFx, type PromoLockKey, type PromoMotion, type PromoOptions, type PromoPoint, type PromoProject, type PromoSceneData, type PromoTemplate, type PromoTexts,
} from "@/lib/promo-video/types";
import { PromoStage, StageOverlay, useSceneItems, useStageFont } from "./stage";
import { Timeline, type TimelineScene, type TimingKey } from "./timeline";
import { ExportModal } from "./export-modal";
import { ErpPriceBox, FestivalSection, HeadlineAI, MotionSection, MusicRow, erpPriceOf, isOutOfStock, priceWarnings, useErpLive } from "./panels";
import { ItemInspector, cutoutItem } from "./item-inspector";
import { WholeModelModal } from "./whole-model-modal";
import { AiDraftModal, type AppliedDraft } from "./ai-draft-modal";
import { motionPreset, type FxSlot, type MotionCat, type PromoSceneFx } from "@/lib/promo-video/motion-catalog";
import { MotionLibraryModal } from "./motion-library-modal";
import { CheckModal, type PromoCheck } from "./check-panel";
import { BatchModal } from "./batch-modal";
import { RecordHistoryDrawer } from "@/components/activity-feed/record-history-drawer";
import { WorkStage, useFillHeight, useWorkStage } from "@/components/work-stage";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useUserPref } from "@/lib/use-user-pref";
import { CreateTab, type CreateSeed } from "./create-tab";
import { ElementInspector, ElementRail, ElementsOverlay, Fold, LayersPanel, MultiInspector, MySetsPanel, elBoxH, elementMenu, type RailTab } from "./elements-ui";
import { EL_MAX, MY_SETS_MAX, alignElements, cloneSet, distributeElements, duplicateElement, elementImageKeys, elementLoadWidth, moveLayer, newElId, parseMySets, preloadElementImages, type AlignCmd, type MyElementSet, type PromoElement } from "@/lib/promo-video/elements";
import { detectTransparency, loadPromoImage } from "@/lib/promo-video/media";
import { keyFromImageUrl } from "@/lib/promo-video/image-sources";
import { shortcutKey } from "@/lib/shortcut-key";
import { DEFAULT_PV_LAYOUT, PV_VIEWS, PV_VIEW_LABEL, parsePvLayout, pvPanels, pvTimelineShare, type PvLayoutPref } from "@/lib/promo-video/layout";

const btnLine = "h-9 shrink-0 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-9 shrink-0 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
const tool = (on: boolean) => `h-8 shrink-0 rounded-md border px-2 text-[12px] ${on ? "border-[var(--ui-info-text)] bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-text)] hover:bg-[var(--ui-page)]"} disabled:opacity-40`;
const card = "rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)]";
const newId = () => Math.random().toString(36).slice(2, 10);

export const FALLBACK_TEMPLATES: PromoTemplate[] = [
  { id: "pop", key: "pop", engine: "pop", name: "ป๊อปทีละชิ้น", name_en: "Pop one by one", description: null, description_en: null, is_system: true, sort_order: 1 },
  { id: "unbox", key: "unbox", engine: "unbox", name: "แกะกล่องโชว์ทีละชิ้น", name_en: "Unbox reveal", description: null, description_en: null, is_system: true, sort_order: 2 },
  { id: "slide", key: "slide", engine: "slide", name: "สไลด์เลื่อนไปเรื่อย ๆ", name_en: "Conveyor slide", description: null, description_en: null, is_system: true, sort_order: 3 },
  // เทมเพลตตามบอร์ดออกแบบ (ตัววาด template-engines.ts) — ใส่ไว้ให้ฉากวาดถูกตั้งแต่ก่อนโหลดรายการจากฐานข้อมูลเสร็จ
  ...([["price", "ราคาเด้ง / ลดราคา", "Price drop"], ["hero", "สินค้าลอย + ของตกแต่ง", "Hero + decorations"], ["kb", "ซูมช้า + ข้อความลอย", "Slow zoom + text"], ["ba", "ก่อน-หลัง", "Before / after"],
    ["campaign", "แคมเปญหลายฉาก", "Multi-scene campaign"], ["camp_open", "ฉากเปิดเทศกาล", "Festival opening"], ["camp_item", "ฉากสินค้า + ส่วนลด", "Product + discount"], ["camp_close", "ฉากปิดรวมสินค้า", "Closing with all products"]] as const)
    .map(([k, name, name_en], i) => ({ id: k, key: k, engine: k, name, name_en, description: null, description_en: null, is_system: true, sort_order: 4 + i })),
];

type SaveState = "saved" | "pending" | "saving" | "error";

export function Editor({ id, canEdit }: { id: string; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const isDesk = useMediaQuery("(min-width: 1024px)");
  const font = useStageFont();
  const [p, setP] = useState<PromoProject | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [templates, setTemplates] = useState<PromoTemplate[]>(FALLBACK_TEMPLATES);
  const [save, setSave] = useState<SaveState>("saved");
  const [pickOpen, setPickOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [sel, setSel] = useState(0);
  const [arrange, setArrange] = useState(false);
  const [guides, setGuides] = useState(false);
  const [boxes, setBoxes] = useState<ElementBox[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [motions, setMotions] = useState<PromoMotion[]>([]);
  const [albumName, setAlbumName] = useState("");
  const [itemOpen, setItemOpen] = useState<string | null>(null);
  const [wholeOpen, setWholeOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [checkOpen, setCheckOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  const [libCat, setLibCat] = useState<MotionCat>("in");
  const [cutAll, setCutAll] = useState<string | null>(null);
  /** โหมดด่วน 3 ขั้น (quick-mode.tsx) — งานใหม่จากหน้ารายการเปิดมาโหมดนี้ (?quick=1) · "แต่งละเอียด" = หน้าแก้เต็ม */
  const sp = useSearchParams();
  const [quick, setQuick] = useState(sp.get("quick") === "1");
  /** ช่องสินค้าที่กำลังเปลี่ยน (เลือกสินค้าอื่นจาก ERP) · ช่องที่กำลังตัดพื้นรูปจากเครื่อง */
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [slotBusy, setSlotBusy] = useState<string | null>(null);
  const [exportPack, setExportPack] = useState(false);
  /** ลากรูปจากเครื่องมาวางบนสินค้าบนจอ = เปลี่ยนรูปชิ้นนั้น (ตัวจัดการจริงตั้งค่าหลังโหลดงาน) */
  const stageDropRef = useRef<(files: File[], point?: { x: number; y: number }) => void>(() => {});
  const stageDrop = useFileDrop((files, _k, info) => stageDropRef.current(files, info?.point), { accept: ["image/"], disabled: !canEdit, paste: false });
  const { can } = useAuth();
  useShellCompactRequest();   // ยุบเมนูข้างตอนแต่งวิดีโอ ให้จอกว้าง (ออกจากหน้า = กลับเหมือนเดิม)
  const pending = useRef<Partial<PromoProject>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** สำเนาล่าสุดของงาน — งานที่ใช้เวลานาน (ตัดพื้น · อัปโหลดเพลง · แก้ให้ทั้งหมด) ต้องต่อจากค่าล่าสุด ไม่ใช่ค่าตอนกด */
  const latest = useRef<PromoProject | null>(null);
  latest.current = p;
  const saving = useRef<Promise<void>>(Promise.resolve());
  const failed = useRef(false);

  const load = useCallback(async () => {
    setErr(null);
    try { setP(await getPromoProject(id)); } catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { listPromoTemplates().then((ts) => { if (ts.length) setTemplates(ts); }).catch(() => { /* ใช้ชุดสำรอง */ }); }, []);
  useEffect(() => { listBrands().then(setBrands).catch(() => {}); listPromoMotions().then(setMotions).catch(() => {}); }, []);
  const albumId = p?.album_id ?? null;
  useEffect(() => {
    if (!albumId || !can("assets.upload")) { setAlbumName(""); return; }
    listContentAlbums().then((l) => setAlbumName(l.find((a) => a.id === albumId)?.name ?? "")).catch(() => {});
  }, [albumId, can]);

  /** บันทึกทีละรอบ (รอรอบก่อนเสร็จก่อน — กันรอบเก่าไปทับรอบใหม่) · พลาด = ลองใหม่เองใน 8 วิ (แจ้งครั้งเดียว) */
  const flush = useCallback((): Promise<void> => {
    const run = async () => {
      const patch = pending.current; pending.current = {};
      if (!Object.keys(patch).length) return;
      setSave("saving");
      try { await updatePromoProject(id, patch); failed.current = false; setSave(Object.keys(pending.current).length ? "pending" : "saved"); }
      catch (e) {
        setSave("error"); pending.current = { ...patch, ...pending.current };
        if (!failed.current) toast.error(t("บันทึกไม่สำเร็จ — จะลองใหม่เอง", "Couldn't save — retrying"), { details: (e as Error).message });
        failed.current = true;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { void flush(); }, 8000);
      }
    };
    saving.current = saving.current.then(run, run);
    return saving.current;
  }, [id, toast, t]);
  /** แก้งาน: ส่งค่าที่เปลี่ยน หรือฟังก์ชันที่คิดจากค่าล่าสุด (ใช้กับงานที่รอนาน) */
  const change = useCallback((patchOrFn: Partial<PromoProject> | ((cur: PromoProject) => Partial<PromoProject>)) => {
    if (!canEdit || !latest.current) return;
    const patch = typeof patchOrFn === "function" ? patchOrFn(latest.current) : patchOrFn;
    latest.current = { ...latest.current, ...patch };
    setP((x) => (x ? { ...x, ...patch } : x));
    pending.current = { ...pending.current, ...patch };
    setSave("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, 900);
  }, [canEdit, flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (Object.keys(pending.current).length) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (timer.current) { clearTimeout(timer.current); void flush(); } };
  }, [flush]);

  const { byId, loading: imgLoading } = useSceneItems(p?.items ?? []);
  const live = useErpLive(p?.items ?? []);
  const motionMap = useMemo(() => motionMapOf(motions), [motions]);
  const tplOf = useCallback((key: string) => templates.find((x) => x.key === key) ?? templates[0], [templates]);

  /* ข้อมูลฉาก (ว่าง = ฉากเดียวจาก template_key ของงาน) */
  const sceneData: PromoSceneData[] = useMemo(() => (p ? (p.scenes.length ? p.scenes : [{ id: "s1", template_key: p.template_key, item_ids: null, duration: null }]) : []), [p]);
  const itemsOf = useCallback((sd: PromoSceneData): PromoItem[] => {
    if (!p) return [];
    if (!sd.item_ids) return p.items;
    return sd.item_ids.map((i) => p.items.find((x) => x.sku_id === i)).filter((x): x is PromoItem => !!x);
  }, [p]);
  const scenes: PromoScene[] = useMemo(() => sceneData.map((sd) => ({
    engine: tplOf(sd.template_key)?.engine ?? "pop",
    items: p ? sceneItemsOf(p, sd, byId, motionMap) : [],   // + ท่าเข้า/ออกรายชิ้น (item_fx)
    texts: p?.texts ?? {}, options: p?.options ?? {}, font, timing: sd.timing, duration: sd.duration,
    motion: sd.motion ? resolveMotion(sd.motion, motionMap) : null,
    fx: resolveSceneFx(sd.fx, motionMap),
    elements: sd.elements,
  })), [sceneData, tplOf, p, byId, font, motionMap]);
  const spans = useMemo(() => videoSpans(scenes), [scenes]);
  const duration = videoDuration(scenes);
  const cur = Math.min(sel, Math.max(0, sceneData.length - 1));

  /** สไตล์ท่าประจำแบรนด์ (ข้อเสนอข้อ 7) — โหลดตามแบรนด์ที่เลือก */
  const [brandStyle, setBrandStyle] = useState<BrandMotionStyle | null>(null);
  const styleBrandId = p?.options.brandId ?? null;
  useEffect(() => {
    setBrandStyle(null); if (!styleBrandId) return;
    let alive = true; getBrandStyle(styleBrandId).then((s) => { if (alive) setBrandStyle(s); }).catch(() => {});
    return () => { alive = false; };
  }, [styleBrandId]);

  /** ล็อกจอ + มุมมอง (เรื่อง ก + ข · จำรายคน) — PC ล็อก = ทั้งชุดสูงพอดีจอ จอวิดีโอใน WorkStage (ซูม/เลื่อนได้) แผงข้างเลื่อนในตัวเอง */
  const [lay, setLay] = useUserPref<PvLayoutPref>("promo_video_layout", DEFAULT_PV_LAYOUT, parsePvLayout);
  const lockDesk = isDesk && lay.locked;
  const [stageCW, stageCH] = ASPECT_SIZE[p?.aspect ?? "9:16"];
  const ws = useWorkStage({ prefKey: "promo-video", content: { w: stageCW, h: stageCH }, pad: 20 });
  const fillRef = useRef<HTMLDivElement>(null);
  const fillH = useFillHeight(fillRef, { enabled: lockDesk, min: 460, gap: 0 });
  const [oneTab, setOneTab] = useState<"tpl" | "edit">("edit");
  /** ชิ้นอิสระแบบ Canva (เรื่อง ง + ข้อเสนอ 1-6) — เลือกอยู่ · แท็บแผงซ้าย · ชุดของฉัน (รายคน) · ประวัติ Ctrl+Z */
  const [sels, setSels] = useState<string[]>([]);
  const setElSel = (id: string | null) => setSels(id ? [id] : []);
  /** แตะ = เลือกชิ้นเดียว · add (Shift/Ctrl) = เพิ่ม/เอาออกจากที่เลือก */
  const selectEl = (id: string | null, add = false) => { if (id) setItemOpen(null); setSels((cur) => (!id ? [] : add ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id])); };
  const [railTab, setRailTab] = useState<RailTab>("tpl");
  /** ชิ้นจากคลังที่กด "แก้ต่อด้วย Claude" */
  const [seed, setSeed] = useState<CreateSeed | null>(null);
  const [mySets, setMySets] = useUserPref<MyElementSet[]>("promo_video_my_sets", [], parseMySets);
  /** ประวัติ Ctrl+Z ของ "ฉาก" ทั้งหมด (ชิ้นอิสระ · ย้าย/ลบ/ยืดฉาก · จังหวะ · ท่ารายชิ้น) — ตัวเดียวทั้งหน้า */
  const elPast = useRef<PromoSceneData[][]>([]);
  const elFuture = useRef<PromoSceneData[][]>([]);
  /** ลากในแถบเวลา: ลงประวัติครั้งเดียวต่อการลาก 1 ครั้ง */
  const dragRec = useRef(false);
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => { const f = (e: KeyboardEvent) => keyRef.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);
  const elImgKeys = useMemo(() => sceneData.flatMap((sd) => elementImageKeys(sd.elements)).join("|"), [sceneData]);
  useEffect(() => { if (elImgKeys) void preloadElementImages(elImgKeys.split("|"), (k) => loadPromoImage(k, elementLoadWidth(k))); }, [elImgKeys]);
  if (err) return <div className="p-6"><ErrorState title={err} onRetry={load} /></div>;
  if (!p) return <LoadingState />;
  if (p.deleted_at) return <div className="p-6"><ErrorState title={t("งานนี้อยู่ในถังขยะ", "This video is in the trash")} hint={<>{t("กู้คืนจากถังขยะในหน้ารายการก่อน จึงแก้ต่อได้", "Restore it from the trash on the list page to keep editing")} · <Link href="/marketing/promo-video" className="underline">{t("ไปหน้ารายการ", "Go to the list")}</Link></>} /></div>;

  /* ── ฉาก ── */
  /** rec = ลงประวัติ Ctrl+Z ก่อนเปลี่ยน (ค่าเริ่ม = ลง · ระหว่างลากต่อเนื่อง/ย้อน-ทำซ้ำ = ไม่ลง) */
  const setScenes = (next: PromoSceneData[], rec = true) => {
    if (rec) { elPast.current = [...elPast.current.slice(-49), sceneData]; elFuture.current = []; }
    change({ scenes: next, template_key: next[0]?.template_key ?? p.template_key });
  };
  const patchScene = (i: number, patch: Partial<PromoSceneData>, rec = true) => setScenes(sceneData.map((s, k) => (k === i ? { ...s, ...patch } : s)), rec);
  /** ลากต่อเนื่อง: ลงประวัติเฉพาะครั้งแรกของการลาก (done = ปล่อยเมาส์) */
  const recFor = (done: boolean) => { const rec = !dragRec.current; dragRec.current = !done; return rec; };

  /* ── ชิ้นอิสระแบบ Canva (เรื่อง ง + ข้อเสนอ 1-6) · ทุกการแก้ Ctrl+Z ย้อนได้ · ลบ = แจ้งเตือนมีปุ่มย้อนกลับ ── */
  const curEls: PromoElement[] = sceneData[cur]?.elements ?? [];
  const selIds = sels.filter((id) => curEls.some((e) => e.id === id));
  const elSel = selIds.length === 1 ? selIds[0] : null;
  const selEl = curEls.find((e) => e.id === elSel) ?? null;
  const remember = () => { elPast.current = [...elPast.current.slice(-49), sceneData]; elFuture.current = []; };
  const setEls = (next: PromoElement[], rec = true) => patchScene(cur, { elements: next }, rec);
  const patchEl = (id: string, patch: Partial<PromoElement>, rec = true) => setEls(curEls.map((e) => (e.id === id ? { ...e, ...patch } : e)), rec);
  const fullMsg = () => toast.error(t(`ใส่ได้สูงสุด ${EL_MAX} ชิ้นต่อฉาก`, `Up to ${EL_MAX} pieces per scene`));
  const addEl = (el: Omit<PromoElement, "id">) => {
    if (curEls.length >= EL_MAX) { fullMsg(); return; }
    const id = newElId(); setEls([...curEls, { ...el, id }]); setElSel(id);
    const sp = spans[cur];   // หยุดที่จังหวะที่ชิ้นใหม่โผล่แล้ว จะได้เห็นทันที
    if (sp) { setPlaying(false); setTime(Math.min(sp.end - 0.02, sp.start + (el.at ?? 0) + (el.dur ?? 0.4) + 0.05)); }
  };
  /** ใส่หลายชิ้นทีเดียว (แท็บสร้าง) · เต็มโควตาฉาก = ใส่เท่าที่ได้ · ย้อนกลับได้ทั้งชุด */
  const addEls = (els: Omit<PromoElement, "id">[]) => {
    const add = els.slice(0, Math.max(0, EL_MAX - curEls.length)).map((e) => ({ ...e, id: newElId() }));
    if (!add.length) { fullMsg(); return; }
    const before = sceneData;
    setEls([...curEls, ...add]); setElSel(add[add.length - 1].id);
    if (add.length < els.length) fullMsg();
    toast.undo(t(`ใส่ ${add.length} ชิ้นลงฉากแล้ว`, `Added ${add.length} piece(s)`), () => setScenes(before));
  };
  const removeEl = (id: string) => {
    if (!curEls.some((e) => e.id === id)) return;
    const before = sceneData;
    setEls(curEls.filter((e) => e.id !== id)); setSels((cur) => cur.filter((x) => x !== id));
    toast.undo(t("ลบชิ้นแล้ว", "Piece deleted"), () => setScenes(before));
  };
  /* หลายชิ้นพร้อมกัน */
  const removeEls = (ids: string[]) => {
    if (!ids.length) return; const before = sceneData;
    setEls(curEls.filter((e) => !ids.includes(e.id))); setSels([]);
    toast.undo(t(`ลบ ${ids.length} ชิ้นแล้ว`, `Deleted ${ids.length} pieces`), () => setScenes(before));
  };
  const dupEls = (ids: string[]) => {
    let list = curEls; const made: string[] = [];
    for (const id of ids) { const r = duplicateElement(list, id); if (!r.id) { fullMsg(); break; } list = r.els; made.push(r.id); }
    if (made.length) { setEls(list); setSels(made); }
  };
  const patchEls = (patches: Record<string, Partial<PromoElement>>, rec = true) => setEls(curEls.map((e) => (patches[e.id] ? { ...e, ...patches[e.id] } : e)), rec);
  const dupEl = (id: string) => { const r = duplicateElement(curEls, id); if (!r.id) { fullMsg(); return; } setEls(r.els); setElSel(r.id); };
  const layerEl = (id: string, to: 1 | -1 | "top" | "bottom") => setEls(moveLayer(curEls, id, to));
  const alignEl = (id: string, cmd: AlignCmd) => setEls(alignElements(curEls, [id], cmd, (e) => elBoxH(e, W, H, font)));
  const undoEls = () => { const prev = elPast.current.pop(); if (!prev) return false; elFuture.current.push(sceneData); setScenes(prev, false); if (cur >= prev.length) setSel(Math.max(0, prev.length - 1)); return true; };
  const redoEls = () => { const nx = elFuture.current.pop(); if (!nx) return false; elPast.current.push(sceneData); setScenes(nx, false); if (cur >= nx.length) setSel(Math.max(0, nx.length - 1)); return true; };
  const elMenu = (el: PromoElement) => elementMenu(t, el, canEdit, { duplicate: () => dupEl(el.id), remove: () => removeEl(el.id), layer: (to) => layerEl(el.id, to), patch: (pt) => patchEl(el.id, pt) });
  keyRef.current = (e) => {
    const tg = e.target as HTMLElement | null;
    if (tg?.closest?.("input, textarea, select, [contenteditable=\"true\"], [role=\"dialog\"]")) return;
    const k = shortcutKey(e); const mod = e.ctrlKey || e.metaKey;
    if (mod && k === "z" && !e.shiftKey) { if (canEdit && undoEls()) e.preventDefault(); return; }
    if (mod && (k === "y" || (k === "z" && e.shiftKey))) { if (canEdit && redoEls()) e.preventDefault(); return; }
    if (mod && k === "a" && curEls.length) { e.preventDefault(); setSels(curEls.filter((x) => !x.hidden).map((x) => x.id)); return; }
    // แถบเวลา (ข้อเสนอ 1): Space เล่น/หยุด · ←/→ ทีละ 0.1 วิ (Shift = 1 วิ) · Home/End · Delete ลบฉาก · Ctrl+D ทำซ้ำฉาก
    // Space: เมาส์อยู่บนจองาน = มือจับเลื่อนของ WorkStage (ไม่แย่ง) · กดค้าง (repeat) = ไม่สลับซ้ำ · โฟกัสปุ่ม = ให้ปุ่มทำงานตามปกติ
    if (e.key === " " && !mod) {
      if (e.repeat || e.defaultPrevented || tg?.closest?.("button, a") || document.querySelector("[data-work-stage]:hover")) return;
      e.preventDefault(); setPlaying((v) => !v); return;
    }
    if (e.key === "Escape" && itemOpen) { setItemOpen(null); return; }
    if (!selIds.length) {
      const jump = (tt: number) => { e.preventDefault(); setPlaying(false); setTime(tt); const i = spans.findIndex((s) => tt < s.end); if (i >= 0) setSel(i); };
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { jump(stepTime(time, (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 0.1), duration)); return; }
      if (e.key === "Home") { jump(0); return; }
      if (e.key === "End") { jump(Math.max(0, duration - 0.01)); return; }
      if (!canEdit || itemOpen) return;
      if (mod && k === "d") { e.preventDefault(); onDuplicate(cur); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && sceneData.length > 1) { e.preventDefault(); onDelete(cur); return; }
      return;
    }
    if (!canEdit) return;
    if (mod && k === "d") { e.preventDefault(); dupEls(selIds); return; }
    if (e.key === "Escape") { setSels([]); return; }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (selIds.length === 1) removeEl(selIds[0]); else removeEls(selIds); return; }
    const st = e.shiftKey ? 0.05 : 0.005;
    const mv = ({ ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] } as Record<string, number[]>)[e.key];
    if (mv) {
      e.preventDefault();
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      patchEls(Object.fromEntries(curEls.filter((x) => selIds.includes(x.id) && !x.locked).map((x) => [x.id, { x: r3(x.x + mv[0]), y: r3(x.y + mv[1]) }])), !e.repeat);
    }
  };
  /** ใส่/เอาออกท่าของช่องหนึ่งในฉาก i (key null = เอาออก · ของตกแต่ง = สลับมี/ไม่มี) */
  /** ฉาก sd หลังใส่/เอาออกท่าของช่องหนึ่ง (ของตกแต่ง: toggle = สลับมี/ไม่มี · ไม่ toggle = ใส่ถ้ายังไม่มี) */
  const withSlot = (sd: PromoSceneData, slot: FxSlot, key: string | null, toggle = true): PromoSceneData => {
    if (slot === "motion") return { ...sd, motion: key && key !== "pop" ? key : null };
    const fx: PromoSceneFx = { ...(sd.fx ?? {}) };
    if (slot === "deco") { const cur = fx.deco ?? []; const next = key ? (cur.includes(key) ? (toggle ? cur.filter((k) => k !== key) : cur) : [...cur, key].slice(0, 7)) : []; if (next.length) fx.deco = next; else delete fx.deco; }
    else if (key) fx[slot] = key; else delete fx[slot];
    return { ...sd, fx: Object.keys(fx).length ? fx : undefined };
  };
  const setSceneSlot = (i: number, slot: FxSlot, key: string | null) => { const sd = sceneData[i]; if (sd) patchScene(i, withSlot(sd, slot, key)); };
  /** ใช้ท่ากับทุกฉาก (ข้อเสนอข้อ 2) · ท่าเข้าข้ามเทมเพลตที่ใช้ท่าของตัวเอง · รอยต่อข้ามฉากแรก · ย้อนกลับได้ */
  const setSlotAll = (slot: FxSlot, key: string, label: string) => {
    const before = sceneData, selBefore = cur;
    setScenes(sceneData.map((sd, i) => {
      if (slot === "motion" && !engineUsesMotion(tplOf(sd.template_key)?.engine ?? "pop")) return sd;
      if (slot === "transition" && i === 0) return sd;
      return withSlot(sd, slot, key, false);
    }));
    undoScenes(t(`ใช้ท่า “${label}” กับทุกฉากแล้ว`, `Applied “${label}” to every scene`), before, selBefore);
  };
  /** ใส่ท่าชุดหนึ่ง (ชุดสำเร็จรูป/สไตล์แบรนด์) ทุกฉาก — แทนท่าเดิม · ย้อนกลับได้ */
  const applyStyleAll = (motion: string | null, sfx: PromoSceneFx | null, msg: string) => {
    const before = sceneData, selBefore = cur;
    setScenes(sceneData.map((sd, i) => {
      const fx: PromoSceneFx = { ...(sfx ?? {}), ...(sfx?.deco ? { deco: [...sfx.deco] } : {}) };
      if (i === 0) delete fx.transition;
      return { ...sd, motion: motion && motion !== "pop" && engineUsesMotion(tplOf(sd.template_key)?.engine ?? "pop") ? motion : null, fx: Object.keys(fx).length ? fx : undefined };
    }));
    undoScenes(msg, before, selBefore);
  };
  /** ชุดท่าสำเร็จรูป (ข้อเสนอข้อ 1) */
  const applyPreset = (key: string) => {
    if (key === "__brand") { if (brandStyle) applyStyleAll(brandStyle.motion, brandStyle.fx, t("ใส่สไตล์แบรนด์ทุกฉากแล้ว", "Applied the brand style to every scene")); return; }
    const pr = motionPreset(key); if (!pr) return;
    applyStyleAll(pr.motion, pr.fx, t(`ใส่ชุดท่า “${pr.name}” ทุกฉากแล้ว`, `Applied the “${pr.name_en}” style to every scene`));
  };
  /** สไตล์ท่าประจำแบรนด์ (ข้อเสนอข้อ 7) — โหลดตามแบรนด์ที่เลือก · บันทึกจากฉากที่เปิดอยู่ · ลบได้ (ย้อนกลับได้) */
  const saveSceneAsBrandStyle = async () => {
    const sd = sceneData[cur]; if (!sd || !styleBrandId) return;
    const prev = brandStyle;
    const custom = (k: string | null | undefined) => !!k && k.startsWith("c:");
    const fx: PromoSceneFx = { ...(sd.fx ?? {}) };
    for (const k of Object.keys(fx) as (keyof PromoSceneFx)[]) { const v = fx[k]; if (typeof v === "string" && custom(v)) delete fx[k]; }
    if (fx.deco) fx.deco = fx.deco.filter((k) => !custom(k));
    try {
      const saved = await saveBrandStyle(styleBrandId, { motion: custom(sd.motion) ? null : sd.motion ?? null, fx });
      setBrandStyle(saved);
      toast.undo(t("บันทึกท่าของฉากนี้เป็นสไตล์แบรนด์แล้ว — AI จะใช้เป็นค่าตั้งต้น", "Saved this scene's moves as the brand style — AI drafts will start from it"),
        () => { void saveBrandStyle(styleBrandId, prev).then(setBrandStyle).catch(() => {}); });
    } catch (e) { toast.error(t("บันทึกสไตล์แบรนด์ไม่สำเร็จ", "Couldn't save the brand style"), { details: (e as Error).message }); }
  };
  const clearBrandStyle = async () => {
    if (!styleBrandId || !brandStyle) return;
    const prev = brandStyle;
    try {
      await saveBrandStyle(styleBrandId, null); setBrandStyle(null);
      toast.undo(t("ลบสไตล์แบรนด์แล้ว", "Brand style removed"), () => { void saveBrandStyle(styleBrandId, prev).then(setBrandStyle).catch(() => {}); });
    } catch (e) { toast.error(t("ลบสไตล์แบรนด์ไม่สำเร็จ", "Couldn't remove the brand style"), { details: (e as Error).message }); }
  };
  /** คำบนป้าย/ริบบิ้นของฉากนี้ (ข้อเสนอข้อ 3) */
  const setBadge = (i: number, text: string) => {
    const sd = sceneData[i]; if (!sd) return;
    const fx: PromoSceneFx = { ...(sd.fx ?? {}) };
    if (text.trim()) fx.badge = text.slice(0, 12); else delete fx.badge;
    patchScene(i, { fx: Object.keys(fx).length ? fx : undefined });
  };
  const undoScenes = (msg: string, before: PromoSceneData[], selBefore: number) => toast.undo(msg, () => { setScenes(before); setSel(selBefore); });
  const seekScene = (i: number) => { setSel(i); setPlaying(false); setTime((spans[i]?.start ?? 0) + 0.01); };

  const onResize = (i: number, len: number, done = true) => patchScene(i, { duration: Math.round(len * 100) / 100 }, recFor(done));
  const onTiming = (i: number, key: TimingKey, start: number, done = true) => {
    const sd = sceneData[i]; const rec = recFor(done);
    if (key.startsWith("itemout:")) {   // ท่าออกรายชิ้น
      const it = itemsOf(sd)[Number(key.slice(8))]; if (!it) return;
      patchScene(i, { item_fx: setItemFx(sd.item_fx, it.sku_id, { ...(sd.item_fx?.[it.sku_id] ?? {}), out_at: start }) }, rec);
      return;
    }
    if (key.startsWith("el:")) {   // ชิ้นอิสระ (ข้อเสนอ 3)
      const id = key.slice(3);
      patchScene(i, { elements: (sd.elements ?? []).map((el) => (el.id === id ? { ...el, at: Math.round(start * 100) / 100 } : el)) }, rec);
      return;
    }
    const tm = { ...(sd.timing ?? {}) };
    if (key.startsWith("item:")) {
      const idx = Number(key.slice(5)); const n = itemsOf(sd).length;
      const arr = Array.from({ length: n }, (_, k) => tm.items?.[k] ?? null); arr[idx] = start; tm.items = arr;
    } else tm[key as "title" | "subtitle" | "price" | "cta" | "out" | "loop" | "deco"] = start;
    patchScene(i, { timing: tm }, rec);
  };
  const onResetTiming = (i: number) => { const before = sceneData, selBefore = cur; patchScene(i, { timing: undefined, duration: null }); undoScenes(t("คืนจังหวะตามเทมเพลตแล้ว", "Timing reset"), before, selBefore); };
  const onMove = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= sceneData.length) return;
    const next = [...sceneData]; [next[i], next[j]] = [next[j], next[i]]; setScenes(next); setSel(j);
  };
  /** ลากก้อนฉากไปวางที่ใหม่ (ย้อนได้ทั้ง Ctrl+Z และปุ่มในแจ้งเตือน) */
  const onReorder = (from: number, to: number) => {
    const next = reorder(sceneData, from, to); if (next === sceneData) return;
    const before = sceneData, selBefore = cur;
    setScenes(next); setSel(to); setPlaying(false); setTime((videoSpans(reorder(scenes, from, to))[to]?.start ?? 0) + 0.01);
    undoScenes(t(`ย้ายฉาก ${from + 1} ไปเป็นฉาก ${to + 1} แล้ว`, `Moved scene ${from + 1} to ${to + 1}`), before, selBefore);
  };
  const onDuplicate = (i: number) => {
    if (sceneData.length >= PROMO_MAX_SCENES) return;
    const next = [...sceneData]; next.splice(i + 1, 0, { ...sceneData[i], id: newId() }); setScenes(next); setSel(i + 1);
    setPlaying(false); setTime((spans[i]?.end ?? 0) + 0.01);   // เส้นแดงไปอยู่ฉากใหม่ (เดิมค้างที่ฉากเก่า)
  };
  const onDelete = (i: number) => {
    if (sceneData.length <= 1) return;
    const before = sceneData; const selBefore = cur;
    setScenes(sceneData.filter((_, k) => k !== i)); setSel(Math.max(0, i - 1));
    undoScenes(t(`ลบฉาก ${i + 1} แล้ว`, `Deleted scene ${i + 1}`), before, selBefore);
  };
  const onAddCopy = () => onDuplicate(cur);
  const onAddPerItem = () => {
    const sd = sceneData[cur]; const its = itemsOf(sd);
    if (its.length < 2) { toast.error(t("ต้องมีสินค้าอย่างน้อย 2 ชิ้นในฉากนี้", "This scene needs at least 2 products")); return; }
    const room = PROMO_MAX_SCENES - (sceneData.length - 1);
    // ท่าเคลื่อนไหวติดไปทุกฉากที่แยก (รอยต่อเข้าฉากเก็บไว้แค่ฉากแรก)
    const made = its.slice(0, room).map((it, k) => { const fx = sd.fx && k > 0 ? (({ transition: _x, ...r }) => (void _x, Object.keys(r).length ? r : undefined))(sd.fx) : sd.fx; return { id: newId(), template_key: sd.template_key, item_ids: [it.sku_id], duration: null, ...(sd.motion ? { motion: sd.motion } : {}), ...(fx ? { fx } : {}) }; });
    const before = sceneData; const selBefore = cur;
    const next = [...sceneData]; next.splice(cur, 1, ...made); setScenes(next);
    undoScenes(t(`แยกเป็น ${made.length} ฉากแล้ว`, `Split into ${made.length} scenes`), before, selBefore);
    if (made.length < its.length) toast.error(t(`ใส่ได้สูงสุด ${PROMO_MAX_SCENES} ฉาก — ทำให้ ${made.length} ชิ้นแรก`, `Up to ${PROMO_MAX_SCENES} scenes — made the first ${made.length}`));
  };
  /** แคมเปญหลายฉาก: เปิดเทศกาล → แกะกล่อง → ฉากละสินค้า → ปิดรวมสินค้า (แทนฉากเดิมทั้งหมด · ย้อนได้) */
  const makeCampaign = () => {
    if (!p.items.length) { toast.error(t("ใส่สินค้าก่อน แล้วค่อยกด \"แคมเปญหลายฉาก\"", "Add products first, then pick \"Campaign\"")); return; }
    const keyOf = (eng: string) => templates.find((x) => x.engine === eng)?.key;
    const k = { open: keyOf(CAMPAIGN_PARTS.open), unbox: keyOf(CAMPAIGN_PARTS.unbox), item: keyOf(CAMPAIGN_PARTS.item), close: keyOf(CAMPAIGN_PARTS.close) };
    if (!k.open || !k.unbox || !k.item || !k.close) { toast.error(t("ยังไม่มีเทมเพลตฉากแคมเปญในระบบ", "Campaign scene templates are not set up yet")); return; }
    const its = p.items.slice(0, CAMPAIGN_MAX_ITEMS);
    const ids = its.length === p.items.length ? null : its.map((x) => x.sku_id);
    const made: PromoSceneData[] = [
      { id: newId(), template_key: k.open, item_ids: [], duration: null },
      { id: newId(), template_key: k.unbox, item_ids: ids, duration: null },
      ...its.map((it) => ({ id: newId(), template_key: k.item as string, item_ids: [it.sku_id], duration: null })),
      { id: newId(), template_key: k.close, item_ids: ids, duration: null },
    ].slice(0, PROMO_MAX_SCENES);
    const before = sceneData; const selBefore = cur;
    setScenes(made); setSel(0); setTime(0); setPlaying(true);
    undoScenes(t(`สร้างแคมเปญ ${made.length} ฉากแล้ว`, `Created a ${made.length}-scene campaign`), before, selBefore);
  };
  const toggleSceneItem = (skuId: string, at = cur) => {
    const sd = sceneData[at]; if (!sd) return;
    const ids = (sd.item_ids ?? p.items.map((x) => x.sku_id));
    const nextIds = ids.includes(skuId) ? ids.filter((x) => x !== skuId) : p.items.map((x) => x.sku_id).filter((x) => x === skuId || ids.includes(x));
    patchScene(at, { item_ids: nextIds.length === p.items.length ? null : nextIds, timing: undefined });
  };

  /* ── ของในงาน ── */
  const setTexts = (k: keyof PromoTexts, v: string) => change((c) => ({ texts: { ...c.texts, [k]: v } }));
  const setOpt = (o: Partial<PromoOptions>) => change((c) => ({ options: { ...c.options, ...o } }));
  const addSkus = (skus: SkuPickerValue[]) => {
    const have = new Set(p.items.map((i) => i.sku_id));
    const add: PromoItem[] = skus.filter((s) => !have.has(s.id)).map((s) => ({ sku_id: s.id, code: s.code, name: s.name, image_key: s.image_key ?? null, color: s.color ?? null }));
    if (p.items.length + add.length > PROMO_MAX_ITEMS) toast.error(t(`ใส่ได้สูงสุด ${PROMO_MAX_ITEMS} ชิ้น`, `Up to ${PROMO_MAX_ITEMS} items`));
    change({ items: [...p.items, ...add].slice(0, PROMO_MAX_ITEMS) });
  };
  const removeItem = (idx: number) => {
    const before = p.items; const it = before[idx];
    change({ items: before.filter((_, i) => i !== idx) });
    toast.undo(t(`เอา ${it.code} ออกแล้ว`, `Removed ${it.code}`), () => change({ items: before }));
  };
  const moveItem = (idx: number, dir: -1 | 1) => {
    const j = idx + dir; if (j < 0 || j >= p.items.length) return;
    const next = [...p.items]; [next[idx], next[j]] = [next[j], next[idx]]; change({ items: next });
  };

  /* ── ระยะ 4: สินค้า (หน้าต่างสินค้า · ทั้งรุ่น · หมดสต๊อก · ตัดพื้น · ราคา ERP) ── */
  const patchItem = (skuId: string, patch: Partial<PromoItem>) => change((c) => ({ items: c.items.map((i) => (i.sku_id === skuId ? { ...i, ...patch } : i)) }));
  const outItems = p.items.filter((it) => isOutOfStock(live, it));
  const removeOut = () => {
    const before = latest.current?.items ?? p.items;
    change((c) => ({ items: c.items.filter((it) => !isOutOfStock(live, it)) }));
    toast.undo(t(`เอาสินค้าหมดสต๊อกออก ${outItems.length} ชิ้น`, `Removed ${outItems.length} out-of-stock item(s)`), () => change({ items: before }));
  };
  const erp = erpPriceOf(live, p.items);
  const useErpPrice = () => {
    if (!erp.list.length) return;
    const before = latest.current?.texts ?? p.texts;
    change((c) => ({ texts: { ...c.texts, price: erp.list.length > 1 ? t(`เริ่ม ฿${erp.list[0].toLocaleString("en-US")}`, `From ฿${erp.list[0].toLocaleString("en-US")}`) : `฿${erp.list[0].toLocaleString("en-US")}`, old_price: erp.fake.length ? `฿${erp.fake[erp.fake.length - 1].toLocaleString("en-US")}` : c.texts.old_price ?? "" } }));
    toast.undo(t("ใช้ราคาจาก ERP แล้ว", "Using the ERP price"), () => change({ texts: before }));
  };
  const cutAllOpaque = async (list: PromoItem[]) => {
    const keys: Record<string, string> = {}; let fail = 0;
    for (let i = 0; i < list.length; i++) {
      setCutAll(t(`กำลังตัดพื้น ${i + 1}/${list.length} · ${list[i].code}`, `Removing background ${i + 1}/${list.length} · ${list[i].code}`));
      try { keys[list[i].sku_id] = await cutoutItem(list[i], byId[list[i].sku_id]); } catch { fail++; }
    }
    setCutAll(null);
    if (Object.keys(keys).length) {
      const prev: Record<string, string | null> = {};
      change((c) => ({ items: c.items.map((it) => { if (!keys[it.sku_id]) return it; prev[it.sku_id] = it.cutout_key ?? null; return { ...it, cutout_key: keys[it.sku_id] }; }) }));
      // ย้อนกลับ = คืนรูปเดิมเฉพาะชิ้นที่ตัด (ไม่แตะสิ่งที่แก้ระหว่างนั้น)
      toast.undo(t(`ตัดพื้นแล้ว ${Object.keys(keys).length} ชิ้น`, `Removed background on ${Object.keys(keys).length}`), () => change((c) => ({ items: c.items.map((it) => (it.sku_id in prev ? { ...it, cutout_key: prev[it.sku_id] } : it)) })));
    }
    if (fail) toast.error(t(`ตัดพื้นไม่สำเร็จ ${fail} ชิ้น — ลองในหน้าต่างสินค้าทีละชิ้น`, `${fail} failed — try one by one in the product window`));
  };

  /* ── ระยะ 6: ชุดเทศกาล · เพลง + ลงจังหวะ ── */
  const pickFestival = (key: string | null) => {
    const before = { festival: p.options.festival ?? null, bg: p.options.bg, accent: p.options.accent };
    const fp = festivalOf(key);
    setOpt(fp ? { festival: fp.key, bg: fp.bg, accent: fp.accent } : { festival: null });
    toast.undo(fp ? t(`ใช้ชุดเทศกาล ${fp.name}`, `Using the ${fp.name_en} pack`) : t("เอาชุดเทศกาลออก", "Festival pack removed"), () => setOpt(before));
  };
  const beatSync = () => {
    const m = p.options.music; if (!m?.beats.length) return;
    const beats = m.beats.map((b) => b - m.offset).filter((b) => b >= 0);
    const near = (x: number, lo: number, hi: number) => { let best: number | null = null; for (const b of beats) { if (b < lo || b > hi) continue; if (best == null || Math.abs(b - x) < Math.abs(best - x)) best = b; } return best; };
    const before = sceneData; let cursor = 0;
    const next = sceneData.map((sd, i) => {
      const sc = scenes[i]; const len = sceneLength(sc); const min = minSceneDuration(sc.engine, sc.items.length, sc.timing);
      const end = near(cursor + len, cursor + min, cursor + len + 2.5);
      const newLen = end != null ? Math.round((end - cursor) * 100) / 100 : len;
      const tm = sceneTiming(sc.engine, sc.items.length, sc.timing, newLen);
      // ชิ้นต้องเข้าครบก่อนจบฉาก (ท่าเข้า + 0.6 วิ) ไม่งั้นฉากยืด → ฉากถัดไปหลุดจังหวะ
      const room = newLen - 0.6 - itemAnimLen(sc.engine);
      const items = tm.items.map((x) => { const b = near(cursor + x, cursor, cursor + room); return b != null ? Math.round((b - cursor) * 100) / 100 : x; });
      const timing = { ...(sd.timing ?? {}), items };
      const realLen = sceneTiming(sc.engine, sc.items.length, timing, newLen).end;
      cursor += realLen;
      return { ...sd, duration: realLen, timing };
    });
    setScenes(next);
    toast.undo(t("ลงจังหวะแล้ว — ความยาวฉากและจังหวะโผล่ตรงบีท", "Beat-synced scene lengths and entrances"), () => setScenes(before));
  };

  /* ── ระยะ 5: ใช้ร่างจาก AI ── */
  const applyDraft = (d: AppliedDraft) => {
    const before = { name: p.name, texts: p.texts, aspect: p.aspect, scenes: p.scenes, template_key: p.template_key, options: p.options, items: p.items };
    const have = new Set(p.items.map((i) => i.sku_id));
    const items = [...p.items, ...d.skus.filter((s) => !have.has(s.id)).map((s) => ({ sku_id: s.id, code: s.code, name: s.name, image_key: s.image_key ?? null, color: s.color ?? null }))].slice(0, PROMO_MAX_ITEMS);
    const tplKey = (eng: string) => templates.find((x) => x.engine === eng)?.key ?? templates[0].key;
    const made: PromoSceneData[] = [];
    for (const sc of d.scenes) {
      const mv = { ...(sc.motion && engineUsesMotion(sc.template) ? { motion: sc.motion } : {}), ...(sc.fx ? { fx: sc.fx } : {}) };   // ท่าที่ AI เลือก
      const dur = sc.duration ?? null;   // ความยาวตามคลิปตัวอย่าง (โหมดด่วน) · ไม่มี = ตามเทมเพลต
      if (sc.per_item && items.length > 1) for (const it of items) made.push({ id: newId(), template_key: tplKey(sc.template), item_ids: [it.sku_id], duration: dur, ...mv });
      else made.push({ id: newId(), template_key: tplKey(sc.template), item_ids: null, duration: dur, ...mv });
    }
    const sc = made.slice(0, PROMO_MAX_SCENES);
    if (sc[0]?.fx?.transition) { const { transition: _t, ...rest } = sc[0].fx; void _t; sc[0] = { ...sc[0], fx: Object.keys(rest).length ? rest : undefined }; }
    const fp = festivalOf(d.festival);
    change({
      name: d.name || p.name, texts: { ...p.texts, ...d.texts }, aspect: d.aspect ?? p.aspect, items, scenes: sc, template_key: sc[0]?.template_key ?? p.template_key,
      options: { ...p.options, brandId: d.brandId ?? p.options.brandId ?? null, ...(fp ? { festival: fp.key, bg: fp.bg, accent: fp.accent } : {}) },
    });
    setSel(0); setAiPrompt("");
    toast.undo(t("ใส่ร่างจาก AI แล้ว", "AI draft applied"), () => change(before));
  };

  /* ── แผงสินค้าทีละชิ้น (แบบ A · แทนหน้าต่างสินค้าเดิม) — PC = แผงขวา · มือถือ/มุมมองไม่มีแผงขวา = แผ่นล่าง ── */
  const itemSel = p.items.find((i) => i.sku_id === itemOpen) ?? null;
  const pvNow = pvPanels(lay.view);
  const itemInPanel = !quick && !!itemSel && isDesk && (!lockDesk || pvNow.right || pvNow.merged);
  const openItem = (sku: string) => { setSels([]); setItemOpen(sku); setOneTab("edit"); };
  const itemInspector = (sheet: boolean) => {
    if (!itemSel || !curData || !curScene) return null;
    const sku = itemSel.sku_id;
    const inList = itemsOf(curData); const idx = inList.findIndex((x) => x.sku_id === sku);
    const tm = sceneTiming(curScene.engine, curScene.items.length, curScene.timing, curScene.duration);
    const fx = curData.item_fx?.[sku];
    const withFx = (sd: PromoSceneData, f: PromoItemFx | undefined) => ({ ...sd, item_fx: setItemFx(sd.item_fx, sku, f) });
    return (
      <ItemInspector key={sku} item={itemSel} loaded={byId[sku]} live={live} texts={p.texts} canEdit={canEdit} custom={motions} sheet={sheet}
        scene={{ index: cur, length: sceneLength(curScene), supportsFx: engineUsesMotion(curScene.engine), inScene: idx >= 0, start: idx >= 0 ? tm.items[idx] ?? 0 : 0, fx,
          inScenes: sceneData.map((sd) => itemsOf(sd).some((x) => x.sku_id === sku)) }}
        onChange={(patch) => patchItem(sku, patch)}
        onBegin={remember}
        onFx={(f, rec) => patchScene(cur, { item_fx: setItemFx(curData.item_fx, sku, f) }, rec !== false)}
        onStart={(sec, rec) => { if (idx < 0) return; const t0 = { ...(curData.timing ?? {}) }; const arr = Array.from({ length: inList.length }, (_, k) => t0.items?.[k] ?? null); arr[idx] = sec; patchScene(cur, { timing: { ...t0, items: arr } }, rec !== false); }}
        onToggleScene={(i) => toggleSceneItem(sku, i)}
        onFxAllItems={() => {
          const before = sceneData, selBefore = cur;
          const pick = { in: fx?.in, out: fx?.out };
          patchScene(cur, { item_fx: inList.reduce((acc, it) => setItemFx(acc, it.sku_id, { ...(acc?.[it.sku_id] ?? {}), ...pick }), curData.item_fx) });
          undoScenes(t("ใช้ท่านี้กับทุกชิ้นในฉากแล้ว", "Applied to every product in this scene"), before, selBefore);
        }}
        onFxAllScenes={() => {
          const before = sceneData, selBefore = cur;
          setScenes(sceneData.map((sd) => (itemsOf(sd).some((x) => x.sku_id === sku) ? withFx(sd, { ...(sd.item_fx?.[sku] ?? {}), in: fx?.in, out: fx?.out }) : sd)));
          undoScenes(t(`ใช้ท่าของ ${itemSel.code} ทุกฉากแล้ว`, `Applied ${itemSel.code}'s moves to every scene`), before, selBefore);
        }}
        onRemove={() => { const i = p.items.findIndex((x) => x.sku_id === sku); setItemOpen(null); if (i >= 0) removeItem(i); }}
        onUsePrice={(tx) => { const before = p.texts; change({ texts: { ...p.texts, ...tx } }); toast.undo(t("ใช้ราคานี้ในคลิปแล้ว", "Price applied"), () => change({ texts: before })); }}
        onClose={() => setItemOpen(null)} />
    );
  };

  /* ── โหมดด่วน: เปลี่ยนช่องสินค้า (สินค้าอื่นใน ERP · รูปจากเครื่อง) — ย้อนกลับได้ทุกครั้ง ── */
  const swapSku = (oldSku: string, s: SkuPickerValue) => {
    if (p.items.some((i) => i.sku_id === s.id)) { toast.error(t(`${s.code} อยู่ในงานนี้แล้ว`, `${s.code} is already in this video`)); return; }
    const before = { items: p.items, scenes: p.scenes };
    const old = p.items.find((i) => i.sku_id === oldSku);
    const items = p.items.map((i) => (i.sku_id === oldSku ? { sku_id: s.id, code: s.code, name: s.name, image_key: s.image_key ?? null, color: s.color ?? null } : i));
    // ฉากที่ระบุสินค้าชิ้นนี้ + ท่ารายชิ้น ย้ายไปชิ้นใหม่ (ตำแหน่ง/จังหวะเหมือนเดิม)
    const scenesNext = p.scenes.map((sc) => {
      const ids = sc.item_ids?.map((x) => (x === oldSku ? s.id : x)) ?? null;
      const fx = sc.item_fx && sc.item_fx[oldSku] ? Object.fromEntries(Object.entries(sc.item_fx).map(([k, v]) => [k === oldSku ? s.id : k, v])) : sc.item_fx;
      return { ...sc, item_ids: ids, ...(fx ? { item_fx: fx } : {}) };
    });
    change({ items, scenes: scenesNext });
    toast.undo(t(`เปลี่ยน ${old?.code ?? ""} เป็น ${s.code} แล้ว`, `Swapped ${old?.code ?? ""} for ${s.code}`), () => change(before));
  };
  const swapFile = async (sku: string, file: File) => {
    const it = p.items.find((i) => i.sku_id === sku); if (!it) return;
    setSlotBusy(sku);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      // PNG/WebP พื้นใสอยู่แล้ว = ใช้เลย · รูปมีพื้น = ตัดพื้นให้ (lib/remove-bg ทำในเครื่อง ไม่เสียเงิน)
      const out = detectTransparency(img) ? file : await removeBackground(url, { trim: true });
      const k = await uploadPromoFile(new File([out], `${it.code}-swap.${out.name.split(".").pop() || "png"}`, { type: out.type }), "promo-video");
      const before = it.cutout_key ?? null;
      patchItem(sku, { cutout_key: k });
      toast.undo(t(`เปลี่ยนรูป ${it.code} แล้ว (ตัดพื้นให้แล้ว)`, `Swapped ${it.code}'s picture (background removed)`), () => patchItem(sku, { cutout_key: before }));
    } catch (e) { toast.error(t("เปลี่ยนรูปไม่สำเร็จ", "Couldn't swap the picture"), { details: (e as Error).message }); }
    finally { URL.revokeObjectURL(url); setSlotBusy(null); }
  };

  /* ── จัดวาง / พื้นที่ปลอดภัย ── */
  const [W, H] = ASPECT_SIZE[p.aspect];
  const L = resolveLayout(W, H, p.options.layout);
  const locks = p.options.locks ?? [];
  const is916 = p.aspect === "9:16";
  const safePf = is916 && p.options.safe && p.options.safe !== "off" ? p.options.safe : null;
  const unsafe = safePf ? unsafeBoxes(boxes, 1, 1, safePf) : [];
  const unsafeKeys = new Set<BoxKey>(unsafe.map((b) => b.key));
  const startArrange = () => {
    const on = !arrange; setArrange(on);
    if (on) { // หยุดที่จังหวะที่ทุกชิ้นโผล่ครบ จะได้เห็นและลากได้ทุกชิ้น
      const sc = scenes[cur]; const sp = spans[cur];
      if (sc && sp) { const tm = sceneTiming(sc.engine, sc.items.length, sc.timing, sc.duration); setPlaying(false); setTime(Math.min(sp.end - 0.02, sp.start + Math.max(tm.cta + ANIM_LEN.cta, tm.price + ANIM_LEN.price, ...tm.items.map((x) => x + 0.7)) + 0.05)); }
    }
  };
  const onMoveBox = (key: PromoLockKey, pt: PromoPoint) => {
    const layout = { ...(p.options.layout ?? {}) };
    layout[key] = key === "items" ? { ...pt, s: L.items.s } : pt;
    setOpt({ layout });
  };
  const onScale = (s: number) => setOpt({ layout: { ...(p.options.layout ?? {}), items: { x: L.items.x, y: L.items.y, s: Math.round(s * 10) / 10 } } });
  const onToggleLock = (key: PromoLockKey) => setOpt({ locks: locks.includes(key) ? locks.filter((k) => k !== key) : [...locks, key] });
  const fixUnsafe = () => {
    const before = p.options.layout ?? {};
    const layout = { ...before };
    for (const b of unsafe) { const k = (b.key === "subtitle" ? "title" : b.key) as PromoLockKey; if (!locks.includes(k)) delete layout[k]; }
    setOpt({ layout });
    toast.undo(t("ย้ายชิ้นที่โดนบังกลับตำแหน่งปลอดภัยแล้ว", "Moved covered pieces to safe spots"), () => setOpt({ layout: before }));
  };
  const resetLayout = () => {
    const before = p.options.layout ?? {};
    setOpt({ layout: {} });
    toast.undo(t("คืนตำแหน่งตั้งต้นแล้ว", "Positions reset"), () => setOpt({ layout: before }));
  };
  const cycleSafe = () => setOpt({ safe: !p.options.safe || p.options.safe === "off" ? "tiktok" : p.options.safe === "tiktok" ? "reels" : "off" });

  const tplName = (x: PromoTemplate) => t(x.name, x.name_en || x.name);
  const curScene = scenes[cur];
  const curData = sceneData[cur];
  const needsPng = !!ENGINE_NEEDS_PNG[curScene?.engine ?? "pop"];
  const opaque = p.items.filter((it) => !it.cutout_key && byId[it.sku_id]?.transparent === false);
  const saveLabel = save === "saving" ? t("กำลังบันทึก…", "Saving…") : save === "pending" ? t("ยังไม่บันทึก", "Unsaved") : save === "error" ? t("บันทึกไม่สำเร็จ", "Not saved") : t("บันทึกแล้ว", "Saved");
  const labelOf: Record<BoxKey, string> = { title: t("หัวข้อ", "Headline"), subtitle: t("ข้อความรอง", "Subheading"), price: t("ราคา", "Price"), cta: t("ปุ่มชวนซื้อ", "Call to action"), items: t("กลุ่มสินค้า", "Products") };

  const tlScenes: TimelineScene[] = sceneData.map((sd, i) => {
    const sc = scenes[i];
    const tm = sceneTiming(sc.engine, sc.items.length, sc.timing, sc.duration);
    const fxOk = engineUsesMotion(sc.engine);
    return {
      id: sd.id, label: tplName(tplOf(sd.template_key)), engine: sc.engine, itemNames: itemsOf(sd).map((x) => x.code), itemIds: itemsOf(sd).map((x) => x.sku_id),
      length: sceneLength(sc), minLength: minSceneDuration(sc.engine, sc.items.length, sc.timing),
      timing: tm, hasCustomTiming: !!sd.timing || sd.duration != null,
      fx: sc.fx ? fxTimes(sc, tm) : undefined,
      itemOut: fxOk ? sc.items.map((it) => (it.exit ? { start: itemExitStart(it.exit, tm.end), len: itemExitLen(it.exit.motion) } : null)) : undefined,
      elements: (sd.elements ?? []).filter((el) => !el.hidden).map((el) => ({
        id: el.id, label: el.name || el.text?.split("\n")[0]?.slice(0, 18) || t(EL_KIND_LABEL[el.kind][0], EL_KIND_LABEL[el.kind][1]),
        start: el.at ?? 0, len: el.dur ?? 0.4, timed: (el.anim ?? "none") !== "none",
      })),
    };
  });

  /* ── ตรวจก่อนส่งออก (ระบบตรวจเอง · ข้อที่แก้ได้มีปุ่ม "แก้ให้") ── */
  const floats = scenes.some((sc) => ENGINE_NEEDS_PNG[sc.engine]);
  const opaqueAll = p.items.filter((it) => !it.cutout_key && byId[it.sku_id]?.transparent === false);
  const pw = priceWarnings(t, p.texts, live, p.items);
  const firstAt = scenes[0] ? sceneTiming(scenes[0].engine, scenes[0].items.length, scenes[0].timing, scenes[0].duration).items[0] : undefined;
  const checks: PromoCheck[] = [];
  if (safePf) checks.push(unsafe.length
    ? { key: "safe", ok: false, text: t(`โดนปุ่ม/แคปชัน ${safePf === "tiktok" ? "TikTok" : "Reels"} บัง: ${[...unsafeKeys].map((k) => labelOf[k]).join(" · ")}`, `Covered by ${safePf === "tiktok" ? "TikTok" : "Reels"} buttons: ${[...unsafeKeys].map((k) => labelOf[k]).join(" · ")}`), fix: fixUnsafe }
    : { key: "safe", ok: true, text: t("ไม่มีชิ้นไหนโดนปุ่มแอปบัง", "Nothing is covered by app buttons") });
  if (floats && opaqueAll.length) checks.push({ key: "png", ok: false, text: t(`รูป ${opaqueAll.length} ชิ้นยังมีพื้นหลัง (สินค้าจะไม่ลอยสวย)`, `${opaqueAll.length} photos still have a background`), detail: opaqueAll.map((i) => i.code).join(" · "), fix: () => cutAllOpaque(opaqueAll), fixLabel: t("ลบพื้นให้", "Remove") });
  const emptyScenes = sceneData.map((sd, i) => ({ sd, i })).filter(({ sd, i }) => sd.item_ids?.length === 0 && scenes[i]?.engine !== "camp_open" && p.items.length > 0);
  if (emptyScenes.length) checks.push({ key: "empty", ok: false, text: t(`ฉาก ${emptyScenes.map((x) => x.i + 1).join(", ")} ไม่มีสินค้า (จอว่าง)`, `Scene ${emptyScenes.map((x) => x.i + 1).join(", ")} has no products (blank)`),
    fix: () => setScenes(sceneData.map((sd, i) => (emptyScenes.some((x) => x.i === i) ? { ...sd, item_ids: null } : sd))), fixLabel: t("ใส่สินค้าทุกชิ้น", "Add all products") });
  if (!p.texts.price && erp.list.length) checks.push({ key: "noprice", ok: false, text: t("ยังไม่ได้ใส่ราคาในคลิป", "No price in the clip yet"), fix: useErpPrice, fixLabel: t("ใช้ราคา ERP", "Use ERP price") });
  else if (pw.length) checks.push({ key: "price", ok: false, text: pw[0], detail: pw.slice(1).join(" · ") || undefined, fix: erp.list.length ? useErpPrice : undefined, fixLabel: t("ใช้ราคา ERP", "Use ERP price") });
  else if (erp.list.length) checks.push({ key: "price", ok: true, text: t("ราคาในคลิปตรงกับ ERP", "Clip price matches the ERP"), detail: t(`เช็กแล้ว ${p.items.filter((i) => live.prices[i.code]?.list_price).length}/${p.items.length} ชิ้น`, `checked ${p.items.filter((i) => live.prices[i.code]?.list_price).length}/${p.items.length}`) });
  if (outItems.length) checks.push({ key: "stock", ok: false, text: t(`หมดสต๊อก ${outItems.length} ชิ้น: ${outItems.map((i) => i.code).join(" · ")}`, `${outItems.length} out of stock: ${outItems.map((i) => i.code).join(" · ")}`), fix: removeOut, fixLabel: t("เอาออก", "Remove") });
  else if (Object.keys(live.stock).length) checks.push({ key: "stock", ok: true, text: t("สินค้าทุกชิ้นมีของ", "Every product is in stock") });
  if (firstAt != null && firstAt > 1.05) checks.push({ key: "late", ok: false, text: t(`สินค้าโผล่วินาทีที่ ${firstAt.toFixed(1)}`, `First product shows at ${firstAt.toFixed(1)}s`), detail: t("คลิปที่คนดูจบเยอะมักโชว์สินค้าภายใน 1 วิแรก", "Clips people finish usually show the product within 1s"),
    fix: () => { const sc = scenes[0]; const tm = sceneTiming(sc.engine, sc.items.length, sc.timing, sc.duration); const shift = firstAt - 0.4; patchScene(0, { timing: { ...(sceneData[0].timing ?? {}), items: tm.items.map((x) => Math.max(0.2, Math.round((x - shift) * 100) / 100)) } }); } });
  if (is916) checks.push(duration >= 7 && duration <= 15
    ? { key: "len", ok: true, text: t(`ความยาว ${duration.toFixed(0)} วิ เหมาะกับ Reels/TikTok`, `${duration.toFixed(0)}s suits Reels/TikTok`) }
    : { key: "len", ok: false, text: t(`ความยาว ${duration.toFixed(0)} วิ`, `Length ${duration.toFixed(0)}s`), detail: t("ช่วงที่คนดูจบเยอะคือ 7-15 วิ", "7–15s gets the most full views") });
  const aiItems = p.items.map((i) => ({ code: i.code, name: i.name, price: live.prices[i.code]?.list_price ?? null }));
  const brandId = p.options.brandId ?? null;

  /* ── ส่วนประกอบ (ใช้ทั้ง PC และมือถือ) ── */
  const header = (
    <div className="flex items-center gap-2 border-b border-[var(--ui-border-soft)] bg-[var(--ui-panel)] px-3 py-2">
      <Link href="/marketing/promo-video" className={btnLine + " flex items-center"} aria-label={t("กลับ", "Back")}><Icon name="arrow-left" /></Link>
      <input value={p.name} disabled={!canEdit} onChange={(e) => change({ name: e.target.value })} onBlur={() => { if (!p.name.trim()) change({ name: t("งานไม่มีชื่อ", "Untitled") }); }}
        className="h-9 min-w-0 flex-1 rounded-lg border border-transparent px-2 text-[15px] font-semibold text-[var(--ui-text)] hover:border-[var(--ui-border)] focus:border-[var(--ui-border)]" />
      <span className={`hidden shrink-0 text-[12px] sm:inline ${save === "error" ? "text-[var(--ui-danger-text)]" : "text-[var(--ui-muted)]"}`}>{saveLabel}</span>
      <select value={p.aspect} disabled={!canEdit} onChange={(e) => change({ aspect: e.target.value as PromoAspect })} className="h-9 shrink-0 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[13px]" aria-label={t("ขนาด", "Size")}>
        {PROMO_ASPECTS.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      <select value={brandId ?? ""} disabled={!canEdit} onChange={(e) => setOpt({ brandId: e.target.value || null })} className="hidden h-9 max-w-[160px] shrink-0 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[13px] md:block" aria-label={t("แบรนด์", "Brand")}>
        <option value="">{t("แบรนด์: —", "Brand: —")}</option>
        {brands.map((b) => <option key={b.id} value={b.id}>{t(`แบรนด์: ${b.name}`, `Brand: ${b.name}`)}</option>)}
      </select>

      <button className={btnLine} onClick={() => setCheckOpen(true)} disabled={!p.items.length} title={t("ตรวจด้วย AI", "AI check")}><Icon name="sparkles" /><span className="hidden lg:inline"> {t("ตรวจด้วย AI", "AI check")}</span>{checks.some((c) => !c.ok) && <span className="ml-1 rounded-full bg-[var(--ui-accent)] px-1.5 text-[11px] text-white">{checks.filter((c) => !c.ok).length}</span>}</button>
      <UiModeToggle area="promo-video" className={btnLine} />
      <button className={btnLine} onClick={() => setHistoryOpen(true)} title={t("ประวัติการแก้", "Edit history")} aria-label={t("ประวัติการแก้", "Edit history")}><Icon name="history" /><span className="hidden xl:inline"> {t("ประวัติ", "History")}</span></button>
      {canEdit && <button className={btnLine} onClick={() => setBatchOpen(true)} disabled={!p.items.length} title={t("ทำหลายคลิป", "Make many clips")}><Icon name="stack-2" /><span className="hidden lg:inline"> {t("ทำหลายคลิป", "Many clips")}</span></button>}
      <button className={btnLine} onClick={() => setQuick(true)} title={t("โหมดด่วน 3 ขั้น: คลิปตัวอย่าง → เปลี่ยนรูป → ส่งออก", "Quick mode: reference clip → swap pictures → export")}><Icon name="bolt" /><span className="hidden xl:inline"> {t("โหมดด่วน", "Quick mode")}</span></button>
      {isDesk && <button className={btnMain} onClick={() => setExportOpen(true)} disabled={!p.items.length}><Icon name="download" /> {t("ส่งออก MP4", "Export MP4")}</button>}
    </div>
  );

  const basket = (
    <div className="flex items-center gap-2 overflow-x-auto border-b border-[var(--ui-border-soft)] bg-[var(--ui-page-2)] px-3 py-2">
      <span className="shrink-0 text-[12px] font-semibold text-[var(--ui-text-2)]">{t("ของในงานนี้", "In this video")}</span>
      {p.items.map((it, i) => {
        const s = byId[it.sku_id];
        const dot = s?.transparent === true ? "#2E9E5B" : s?.transparent === false ? (needsPng ? "#E0A100" : "#B3B1AB") : "#D1D0CB";
        const dotTitle = s?.transparent === true ? t("PNG พื้นใส", "Transparent PNG") : s?.transparent === false ? t("รูปมีพื้นหลัง", "Has a background") : t("กำลังตรวจรูป", "Checking image");
        return (
          <div key={it.sku_id} className={`group flex shrink-0 items-center gap-1.5 rounded-full border bg-[var(--ui-panel)] py-1 pl-1 pr-2 ${isOutOfStock(live, it) ? "border-[var(--ui-danger-border)]" : "border-[var(--ui-border)]"}`} title={`${it.code} · ${it.name}`}>
            <button className="flex items-center gap-1.5" onClick={() => openItem(it.sku_id)} aria-label={t(`จัดการ ${it.code}`, `Manage ${it.code}`)}>
              {it.image_key
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={r2ImageUrl(it.cutout_key || it.image_key, 64) ?? ""} alt="" className="h-6 w-6 rounded-full object-cover" />
                : <span className="h-6 w-6 rounded-full bg-[var(--ui-raised)]" />}
              <span className="whitespace-nowrap text-[12px] text-[var(--ui-text)]">{it.code}</span>
              {isOutOfStock(live, it) && <span className="whitespace-nowrap rounded bg-[var(--ui-danger-bg)] px-1 text-[10.5px] font-semibold text-[var(--ui-danger-text)]">{t("หมดสต๊อก", "Out of stock")}</span>}
            </button>
            <span className="h-2 w-2 rounded-full" style={{ background: dot }} title={dotTitle} />
            {canEdit && <>
              <button className={`${isDesk ? "hidden group-hover:inline" : "inline px-0.5"} text-[var(--ui-muted)] hover:text-[var(--ui-text)]`} onClick={() => moveItem(i, -1)} aria-label={t("เลื่อนซ้าย", "Move left")}><Icon name="chevron-right" className="rotate-180" /></button>
              <button className={`${isDesk ? "hidden group-hover:inline" : "inline px-0.5"} text-[var(--ui-muted)] hover:text-[var(--ui-text)]`} onClick={() => moveItem(i, 1)} aria-label={t("เลื่อนขวา", "Move right")}><Icon name="chevron-right" /></button>
              <button className="text-[var(--ui-muted)] hover:text-[var(--ui-danger-text)]" onClick={() => removeItem(i)} aria-label={t("เอาออก", "Remove")}><Icon name="x" /></button>
            </>}
          </div>
        );
      })}
      {canEdit && p.items.length < PROMO_MAX_ITEMS && <button className={btnLine + " rounded-full"} onClick={() => setPickOpen(true)}><Icon name="plus" /> {t("เพิ่มสินค้า", "Add products")}</button>}
      {canEdit && p.items.length < PROMO_MAX_ITEMS && <button className={btnLine + " rounded-full"} onClick={() => setWholeOpen(true)}><Icon name="plus" /> {t("ใส่ทั้งรุ่น", "Whole model")}</button>}
      {p.items.length > 0 && <span className="shrink-0 whitespace-nowrap pl-1 text-[11px] text-[var(--ui-muted)]">{t("แตะรูป = จัดการ", "Tap = manage")}</span>}
      {!p.items.length && <span className="whitespace-nowrap text-[12px] text-[var(--ui-muted)]">{t("ยังไม่มีสินค้า — กด \"เพิ่มสินค้า\"", "No products yet — press \"Add products\"")}</span>}
    </div>
  );

  const templateList = (mini: boolean) => (
    <div className={mini ? "flex gap-2 overflow-x-auto px-3 py-2" : "grid grid-cols-2 gap-2"}>
      {templates.map((x) => {
        const on = x.key === curData?.template_key;
        return (
          <button key={x.key} disabled={!canEdit} onClick={() => (x.engine === "campaign" ? makeCampaign() : patchScene(cur, { template_key: x.key, timing: undefined,
            // ฉากเปิดแคมเปญไม่มีสินค้า (item_ids = []) → เปลี่ยนเป็นเทมเพลตที่ต้องมีสินค้า = กลับไปใช้สินค้าทุกชิ้น (ไม่งั้นฉากว่างเงียบ ๆ)
            ...(curData?.item_ids?.length === 0 && x.engine !== "camp_open" ? { item_ids: null } : {}) }))}
            className={`shrink-0 overflow-hidden rounded-lg border text-left ${on ? "border-[var(--ui-accent)] ring-2 ring-[var(--ui-accent)]/30" : "border-[var(--ui-border-soft)] hover:border-[var(--ui-border-strong)]"}`}>
            {!mini && curScene && <PromoStage scenes={[{ ...curScene, engine: x.engine, timing: undefined, duration: undefined }]} aspect={p.aspect} width={96} quality={0.2} />}
            <div className={`truncate px-2 py-1 text-[12px] ${on ? "font-semibold text-[var(--ui-accent-strong)]" : "text-[var(--ui-text)]"}`}>{tplName(x)}</div>
          </button>
        );
      })}
    </div>
  );

  const aiBox = canEdit && can("ai.caption") ? (
    <div className="space-y-1.5 rounded-xl border border-[var(--ui-ai-border)] bg-[var(--ui-ai-bg)] p-2.5">
      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ui-ai-text)]"><Icon name="sparkles" /> {t("ให้ AI ทำคลิปจากประโยคเดียว", "AI: a clip from one sentence")}</div>
      <textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} rows={2} placeholder={t("เช่น โปร 12.12 กระเป๋า Pixie ทุกสี เหลือ 990", "e.g. 12.12 sale, Pixie bags every color, 990")} className="w-full rounded-md border border-[var(--ui-ai-border)] bg-[var(--ui-panel)] p-1.5 text-[12.5px]" />
      <button className="h-8 w-full rounded-md bg-[var(--ui-ai-fill)] text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-40" disabled={!aiPrompt.trim()} onClick={() => setAiOpen(true)}>{t("ทำร่างให้ดู", "Draft it")}</button>
    </div>
  ) : null;
  const festival = <FestivalSection value={p.options.festival} canEdit={canEdit} onPick={pickFestival} />;

  const stageW = quick ? (isDesk ? (p.aspect === "16:9" ? 520 : p.aspect === "9:16" ? 320 : 400) : Math.min(300, typeof window !== "undefined" ? window.innerWidth - 32 : 300))
    : lockDesk ? Math.max(40, W * ws.scale) : isDesk ? (p.aspect === "16:9" ? 560 : p.aspect === "9:16" ? 300 : 420) : Math.min(320, typeof window !== "undefined" ? window.innerWidth - 32 : 320,
      lay.locked && typeof window !== "undefined" ? Math.max(120, (window.innerHeight * 0.42 * W) / H) : 320);
  const stageH = (stageW * H) / W;
  /** ปุ่มล็อกจอ + เลือกมุมมอง (มุมมองใช้กับ PC ตอนล็อก) */
  const layoutCtl = <>
    <button className={tool(lay.locked)} onClick={() => setLay({ ...lay, locked: !lay.locked })}
      title={lay.locked ? t("ล็อกจออยู่ — แถบบนและจอวิดีโออยู่กับที่ · กดเพื่อให้เลื่อนทั้งหน้า", "Screen locked — top bars and video stay put · tap to scroll the whole page") : t("กดเพื่อล็อกจอ — แถบบนและจอวิดีโออยู่กับที่", "Tap to lock — top bars and video stay put")}>
      <Icon name={lay.locked ? "lock" : "lock-open"} /> {lay.locked ? t("ล็อกจอ", "Locked") : t("ปลดล็อก", "Unlocked")}
    </button>
    {lockDesk && (
      <span className="inline-flex shrink-0 overflow-hidden rounded-md border border-[var(--ui-border)]" role="group" aria-label={t("มุมมอง", "View")}>
        {PV_VIEWS.map((v) => {
          const [th, en, ic] = PV_VIEW_LABEL[v]; const on = lay.view === v;
          return <button key={v} onClick={() => setLay({ ...lay, view: v })} aria-pressed={on} title={t(th, en)}
            className={`flex h-8 items-center gap-1 px-2 text-[12px] ${on ? "bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "bg-[var(--ui-panel)] text-[var(--ui-text)] hover:bg-[var(--ui-page)]"}`}>
            <Icon name={ic} /><span className="hidden 2xl:inline">{t(th, en)}</span>
          </button>;
        })}
      </span>
    )}
  </>;
  const tools = (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <button className={tool(false)} onClick={() => setPlaying((v) => !v)} aria-label={playing ? t("หยุด", "Pause") : t("เล่น", "Play")}><Icon name={playing ? "player-pause" : "player-play"} /></button>
      <span className="w-24 text-center text-[12px] tabular-nums text-[var(--ui-text-3)]">{Math.min(time, duration).toFixed(1)} / {duration.toFixed(1)} {t("วิ", "s")}</span>
      <button className={tool(!!safePf)} onClick={cycleSafe} disabled={!is916 || !canEdit} title={is916 ? t("กดสลับ: ปิด → TikTok → Reels", "Tap to switch: off → TikTok → Reels") : t("ใช้กับขนาด 9:16", "For 9:16 only")}>
        <Icon name="shield-check" /> {t("พื้นที่ปลอดภัย", "Safe zone")}{safePf ? `: ${safePf === "tiktok" ? "TikTok" : "Reels"}` : ""}
      </button>
      <button className={tool(guides)} onClick={() => setGuides((v) => !v)}><Icon name="layout-grid" /> {t("เส้นช่วย", "Guides")}</button>
      {canEdit && <button className={tool(arrange)} onClick={startArrange}><Icon name="grip-vertical" /> {arrange ? t("เสร็จจัดวาง", "Done arranging") : t("จัดวาง/ล็อก", "Arrange/lock")}</button>}
      {canEdit && arrange && p.options.layout && Object.keys(p.options.layout).length > 0 && <button className={tool(false)} onClick={resetLayout}><Icon name="arrow-back-up" /> {t("คืนตำแหน่ง", "Reset positions")}</button>}
      {layoutCtl}
    </div>
  );
  /** สินค้าที่จุดนี้บนจอ (พิกัดจอ) — ใช้ทั้งกดและลากรูปมาวาง */
  const skuAtPoint = (el: HTMLElement, x: number, y: number) => {
    if (!curScene || !curData) return null;
    const r = el.getBoundingClientRect();
    const k = itemAt(curScene, W, H, ((x - r.left) / stageW) * W, ((y - r.top) / stageH) * H);
    return k >= 0 ? itemsOf(curData)[k]?.sku_id ?? null : null;
  };
  stageDropRef.current = (files, point) => {
    const box = document.querySelector<HTMLElement>("[data-promo-stage-box]");
    const sku = box && point ? skuAtPoint(box, point.x, point.y) : null;
    if (!sku) { toast.error(t("วางรูปให้ตรงสินค้าบนจอ — หรือใช้ช่องสินค้าในขั้น 2", "Drop the picture right on a product — or use the product slots")); return; }
    void swapFile(sku, files[0]);
  };
  const stageBox = (
      <div data-promo-stage-box="" {...stageDrop.zone("stage")} className="relative rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)]" style={{ width: stageW + 2 }}
        onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("[data-el-box]")) setElSel(null); }}
        onClick={(e) => {   // กดสินค้าบนจอ = เปิดแผงสินค้า · โหมดด่วน = เปลี่ยนเป็นสินค้าอื่น (ไม่ใช่ตอนจัดวาง/กดชิ้นอิสระ)
          if (arrange || (e.target as HTMLElement).closest("[data-el-box]")) return;
          const sku = skuAtPoint(e.currentTarget as HTMLElement, e.clientX, e.clientY);
          if (sku) { if (quick) setSwapFor(sku); else openItem(sku); }
        }}>
        <FileDropHint show={stageDrop.over === "stage"} label={t("วางรูปบนสินค้าที่จะเปลี่ยน", "Drop on the product to swap")} />
        <div className="relative overflow-hidden rounded-xl">
          <PromoStage scenes={scenes} aspect={p.aspect} width={stageW} playing={playing} time={time} onTime={setTime} onBoxes={setBoxes} />
        </div>
        <StageOverlay width={stageW} height={stageH} boxes={boxes} safe={safePf} guides={guides} arrange={arrange}
          layout={{ title: L.title, price: L.price, cta: L.cta, items: L.items }} locks={locks} unsafeKeys={unsafeKeys} canEdit={canEdit}
          onMove={(k, pt) => onMoveBox(k, pt)} onToggleLock={onToggleLock} onScale={onScale} />
        {!arrange && <ElementsOverlay width={stageW} height={stageH} frameW={W} frameH={H} els={curEls} sels={selIds} font={font} canEdit={canEdit}
          onSelect={selectEl} onChange={(pts) => patchEls(pts, false)} onBeginChange={remember} menuFor={elMenu} />}
        {imgLoading && <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">{t("กำลังโหลดรูป…", "Loading images…")}</div>}
      </div>
  );
  const stageNotes = <>
      {unsafe.length > 0 && (
        <div className="flex max-w-[560px] flex-wrap items-center gap-2 rounded-lg border border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] px-3 py-2 text-[12.5px] text-[var(--ui-danger-text)]">
          <Icon name="alert-triangle" />
          <span>{t("โดนปุ่ม/แคปชันของแอปบัง:", "Covered by app buttons/caption:")} {[...unsafeKeys].map((k) => labelOf[k]).join(" · ")}</span>
          {canEdit && <button className="rounded-md border border-[var(--ui-danger-border)] bg-[var(--ui-panel)] px-2 py-0.5 text-[12px]" onClick={fixUnsafe}>{t("ย้ายเข้าที่ปลอดภัย", "Move to safe area")}</button>}
        </div>
      )}
      {arrange && <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("ลากกรอบเพื่อย้าย · ดูดเข้าเส้นกลาง/ขอบพื้นที่ปลอดภัย · แม่กุญแจ = ล็อก · ตำแหน่งใช้กับทุกฉาก", "Drag boxes to move · snaps to center and safe edges · lock icon = lock · positions apply to all scenes")}</div>}
  </>;
  const stage = (
    <div className="flex flex-col items-center gap-2">
      {stageBox}
      {tools}
      {stageNotes}
    </div>
  );

  const timeline = (
    <Timeline scenes={tlScenes} spans={spans} time={time} selected={cur} canEdit={canEdit} compact={!isDesk}
      hasTexts={{ title: !!p.texts.title, subtitle: !!p.texts.subtitle, price: !!p.texts.price, cta: !!p.texts.cta }}
      onSeek={(tt) => { setPlaying(false); setTime(tt); const i = spans.findIndex((s) => tt < s.end); if (i >= 0) setSel(i); }}
      onSelect={(i) => seekScene(i)} onResize={(i, len, done) => onResize(i, len, done)} onMove={onMove} onReorder={onReorder} onDuplicate={onDuplicate} onDelete={onDelete}
      onAddCopy={onAddCopy} onAddPerItem={onAddPerItem} onTiming={(i, k, s, done) => onTiming(i, k, s, done)} onResetTiming={onResetTiming}
      onMotionAll={(i) => applyStyleAll(sceneData[i]?.motion ?? null, sceneData[i]?.fx ?? null, t(`ใช้ท่าของฉาก ${i + 1} กับทุกฉากแล้ว`, `Applied scene ${i + 1}'s motion to every scene`))}
      onOpenItem={openItem}
      footer={<MusicRow music={p.options.music} duration={duration} canEdit={canEdit} playing={playing} time={time} onChange={(m) => setOpt({ music: m })} onBeatSync={beatSync}
        scenes={scenes} sfx={p.options.sfx} onSfx={(v) => setOpt({ sfx: v })} />} />
  );

  const field = (k: keyof PromoTexts, label: string, ph: string) => (
    <label className="block">
      <span className="text-[12px] text-[var(--ui-text-2)]">{label}</span>
      <input value={p.texts[k] ?? ""} disabled={!canEdit} onChange={(e) => setTexts(k, e.target.value)} placeholder={ph}
        className="mt-0.5 h-9 w-full rounded-lg border border-[var(--ui-border)] px-2.5 text-[14px]" />
    </label>
  );
  const sceneIds = curData?.item_ids ?? p.items.map((x) => x.sku_id);
  const extraTexts = new Set(scenes.flatMap((sc) => TEMPLATE_EXTRA_TEXTS[sc.engine] ?? []));
  const panel = (
    <div className="space-y-3">
      {itemInPanel && itemInspector(false)}
      {selEl && <ElementInspector el={selEl} canEdit={canEdit} sceneLen={curScene ? sceneLength(curScene) : 3}
        onPatch={(pt, rec) => patchEl(selEl.id, pt, rec !== false)} onBegin={remember} onDuplicate={() => dupEl(selEl.id)} onDelete={() => removeEl(selEl.id)}
        onLayer={(to) => layerEl(selEl.id, to)} onAlign={(cmd) => alignEl(selEl.id, cmd)} onClose={() => setElSel(null)} />}
      {selIds.length > 1 && <MultiInspector count={selIds.length} canEdit={canEdit} onClear={() => setSels([])}
        onAlign={(cmd) => setEls(alignElements(curEls, selIds, cmd, (e) => elBoxH(e, W, H, font)))}
        onDistribute={(axis) => setEls(distributeElements(curEls, selIds, axis))}
        onDuplicate={() => dupEls(selIds)} onDelete={() => removeEls(selIds)}
        onLock={(on) => patchEls(Object.fromEntries(selIds.map((id) => [id, { locked: on }])))} />}
      <div className={`${card} space-y-1.5 p-3`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-[var(--ui-text)]"><Icon name="stack" /> {t(`ชั้นในฉาก ${cur + 1}`, `Layers · scene ${cur + 1}`)}</span>
          <span className="flex gap-1">
            <button className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--ui-border)] disabled:opacity-30" disabled={!canEdit || !elPast.current.length} onClick={undoEls} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" /></button>
            <button className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--ui-border)] disabled:opacity-30" disabled={!canEdit || !elFuture.current.length} onClick={redoEls} title={t("ทำซ้ำคำสั่ง (Ctrl+Y)", "Redo (Ctrl+Y)")} aria-label={t("ทำซ้ำคำสั่ง", "Redo")}><Icon name="arrow-forward-up" /></button>
          </span>
        </div>
        <LayersPanel els={curEls} sels={selIds} canEdit={canEdit} onSelect={selectEl} onPatch={(id, pt) => patchEl(id, pt)} onLayer={layerEl} onDelete={removeEl} />
      </div>
      {needsPng && opaque.length > 0 && (
        <div className="rounded-lg border border-[var(--ui-warn-border)] bg-[var(--ui-warn-bg)] p-3 text-[12.5px] text-[var(--ui-warn-text)]">
          <div className="font-semibold">{t(`รูป ${opaque.length} ชิ้นยังมีพื้นหลัง`, `${opaque.length} images still have a background`)}</div>
          <div className="mt-0.5">{t("เทมเพลตนี้วางสินค้าลอยบนพื้น ควรใช้ PNG พื้นใส — ตอนนี้ระบบวางบนการ์ดขาวให้ก่อน", "This template floats products, so a transparent PNG looks best. For now they sit on a white card.")}</div>
          <div className="mt-1 text-[11.5px]">{opaque.map((it) => it.code).join(" · ")}</div>
          {canEdit && opaqueAll.length > 0 && <button className="mt-2 rounded-md border border-[var(--ui-warn-border)] bg-[var(--ui-panel)] px-2 py-1 text-[12px] font-medium" disabled={!!cutAll} onClick={() => void cutAllOpaque(opaqueAll)}><Icon name="scissors" /> {cutAll ?? t("ลบพื้นให้ทุกชิ้น", "Remove all backgrounds")}</button>}
        </div>
      )}
      {p.items.length > 0 && (
        <div className={`${card} p-3`}>
          <div className="mb-1.5 text-[13px] font-semibold text-[var(--ui-text)]">{t(`สินค้าในฉาก ${cur + 1}`, `Products in scene ${cur + 1}`)}</div>
          <div className="flex flex-wrap gap-1.5">
            {p.items.map((it) => {
              const on = sceneIds.includes(it.sku_id);
              return (
                <button key={it.sku_id} disabled={!canEdit} onClick={() => toggleSceneItem(it.sku_id)}
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent-strong)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-muted)]"}`}>
                  <Icon name={on ? "check" : "plus"} size={11} /> {it.code}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {curScene && TEMPLATE_HINT[curScene.engine] && (
        <div className="flex gap-1.5 rounded-lg border border-[var(--ui-info-border)] bg-[var(--ui-info-bg)] px-2.5 py-2 text-[12px] text-[var(--ui-info-text)]">
          <Icon name="info-circle" className="mt-0.5 shrink-0" /> <span>{t(...TEMPLATE_HINT[curScene.engine])}</span>
        </div>
      )}
      {curData && <MotionSection value={curData} engine={curScene?.engine ?? "pop"} custom={motions} canEdit={canEdit}
        onOpen={(c) => { setLibCat(c); setLibOpen(true); }} onClear={(slot, k) => setSceneSlot(cur, slot, slot === "deco" ? k : null)}
        onPreset={applyPreset} onBadge={(v) => setBadge(cur, v)}
        brandStyle={styleBrandId ? { has: !!brandStyle, onSave: () => void saveSceneAsBrandStyle(), onClear: () => void clearBrandStyle() } : undefined} />}
      <div className={`${card} space-y-2 p-3`}>
        <div className="text-[13px] font-semibold text-[var(--ui-text)]">{t("ข้อความ (ทุกฉาก)", "Text (all scenes)")}</div>
        {field("title", t("หัวข้อ", "Headline"), t("ลดแรง 12.12", "12.12 big sale"))}
        {can("ai.caption") && <HeadlineAI brandId={brandId} texts={p.texts} items={p.items} live={live} canEdit={canEdit} onPick={(h) => setTexts("title", h)} />}
        {field("subtitle", t("ข้อความรอง", "Subheading"), t("กระเป๋า Pixie ทุกสี", "Pixie bags, every color"))}
        <div className="grid grid-cols-2 gap-2">
          {field("price", t("ราคาโปร", "Promo price"), "฿990")}
          {field("old_price", t("ราคาเดิม", "Old price"), "฿1,290")}
        </div>
        <ErpPriceBox live={live} items={p.items} texts={p.texts} canEdit={canEdit} onApply={(tx) => { const before = p.texts; change({ texts: { ...p.texts, ...tx } }); toast.undo(t("ใช้ราคาจาก ERP แล้ว", "Using the ERP price"), () => change({ texts: before })); }} />
        {field("cta", t("ปุ่มชวนซื้อ", "Call to action"), t("สั่งซื้อเลย", "Shop now"))}
        {extraTexts.has("brand") && field("brand", t("ชื่อแบรนด์", "Brand name"), "Pixie")}
        {extraTexts.has("hl1") && <>
          {field("hl1", t("จุดเด่นที่ 1", "Highlight 1"), t("หนังแท้ นุ่มมือ", "Genuine soft leather"))}
          {field("hl2", t("จุดเด่นที่ 2", "Highlight 2"), t("ใส่ของได้เยอะ", "Roomy inside"))}
          {field("hl3", t("จุดเด่นที่ 3", "Highlight 3"), t("ส่งฟรีทั่วไทย", "Free shipping"))}
        </>}
      </div>
      <div className={`${card} space-y-2 p-3`}>
        <div className="text-[13px] font-semibold text-[var(--ui-text)]">{t("สี", "Colors")}</div>
        <div className="flex items-center gap-3 text-[12px] text-[var(--ui-text-2)]">
          <label className="flex items-center gap-1.5">{t("พื้น", "Background")}<input type="color" disabled={!canEdit} value={p.options.bg || "#F6E7DC"} onChange={(e) => setOpt({ bg: e.target.value })} className="h-8 w-10 rounded border border-[var(--ui-border)]" /></label>
          <label className="flex items-center gap-1.5">{t("สีเน้น", "Accent")}<input type="color" disabled={!canEdit} value={p.options.accent || "#F26B1D"} onChange={(e) => setOpt({ accent: e.target.value })} className="h-8 w-10 rounded border border-[var(--ui-border)]" /></label>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-[var(--ui-text)]">
          <input type="checkbox" disabled={!canEdit} checked={!!p.options.card} onChange={(e) => setOpt({ card: e.target.checked })} />
          {t("วางสินค้าบนการ์ดขาวทุกชิ้น", "Put every product on a white card")}
        </label>
      </div>
    </div>
  );

  const picker = (
    <SkuMultiPickerModal open={pickOpen} onClose={() => setPickOpen(false)} excludeIds={p.items.map((i) => i.sku_id)}
      title={t("เลือกสินค้าใส่วิดีโอ", "Pick products for the video")} description={t(`ใส่ได้สูงสุด ${PROMO_MAX_ITEMS} ชิ้น · รูปสินค้าดึงจาก ERP`, `Up to ${PROMO_MAX_ITEMS} items · photos come from the ERP`)}
      onConfirm={(skus) => { setPickOpen(false); addSkus(skus); }} />
  );
  const swapPicker = (
    <SkuMultiPickerModal open={!!swapFor} onClose={() => setSwapFor(null)} excludeIds={p.items.map((i) => i.sku_id)}
      title={t(`เปลี่ยน ${p.items.find((i) => i.sku_id === swapFor)?.code ?? ""} เป็นสินค้า…`, `Swap ${p.items.find((i) => i.sku_id === swapFor)?.code ?? ""} for…`)}
      description={t("เลือก 1 ชิ้น · ตำแหน่ง/จังหวะ/ท่าเหมือนเดิม", "Pick one · same spot, timing and moves")}
      onConfirm={(skus) => { const old = swapFor; setSwapFor(null); if (old && skus[0]) swapSku(old, skus[0]); }} />
  );

  const exporter = <>
    <ExportModal open={exportOpen} onClose={() => { setExportOpen(false); setExportPack(false); }} scenes={scenes} aspect={p.aspect} name={p.name} loading={imgLoading}
      products={p.items.map((i) => ({ code: i.code, key: i.cutout_key || i.image_key }))} startPack={exportPack}
      sizes={p.options.sizes ?? [p.aspect]} onSizes={(sz) => setOpt({ sizes: sz })}
      albumId={p.album_id} onAlbum={(id) => change({ album_id: id })} autoAlbum={!!p.options.autoAlbum} onAutoAlbum={(v) => setOpt({ autoAlbum: v })}
      music={p.options.music} checks={checks} texts={p.texts} aiItems={aiItems} brandId={brandId} caption={p.caption ?? ""} onCaption={(c) => change({ caption: c })} canEdit={canEdit} />
    {itemSel && !itemInPanel && (
      <BottomSheet open onClose={() => setItemOpen(null)} title={itemSel.code} subtitle={itemSel.name} backKey="promo-item">
        {itemInspector(true)}
      </BottomSheet>
    )}
    <WholeModelModal open={wholeOpen} onClose={() => setWholeOpen(false)} room={PROMO_MAX_ITEMS - p.items.length} haveIds={p.items.map((i) => i.sku_id)}
      onAdd={(skus) => { const before = p.items; addSkus(skus); toast.undo(t(`ใส่ทั้งรุ่นแล้ว ${skus.length} ชิ้น`, `Added ${skus.length} from the model`), () => change({ items: before })); }} />
    <AiDraftModal open={aiOpen} onClose={() => setAiOpen(false)} brands={brands} defaultBrandId={brandId} initialPrompt={aiPrompt} onApply={applyDraft} />
    <MotionLibraryModal open={libOpen} onClose={() => setLibOpen(false)} items={scenes[cur]?.items ?? []} font={font} aspect={p.aspect} canEdit={canEdit} onChanged={setMotions}
      startCat={libCat} value={curData ?? undefined} texts={scenes[cur]?.texts} options={scenes[cur]?.options}
      onApply={(d, key) => setSceneSlot(cur, d.slot, key)}
      onApplyAll={sceneData.length > 1 ? (d, key, label) => setSlotAll(d.slot, key, label) : undefined} />
    <CheckModal open={checkOpen} onClose={() => setCheckOpen(false)} checks={checks} scenes={scenes} aspect={p.aspect} texts={p.texts} aiItems={aiItems} brandId={brandId} />
    {historyOpen && <RecordHistoryDrawer target={{ entityType: "erp_promo_video_projects", entityId: p.id, title: p.name }} onClose={() => setHistoryOpen(false)} />}
    {batchOpen && <BatchModal open onClose={() => setBatchOpen(false)} project={p} templates={templates} font={font} motions={motionMap} sizes={p.options.sizes ?? [p.aspect]} albumId={p.album_id} albumName={albumName} />}
  </>;

  /* แผงซ้ายแบบ Canva: แถบไอคอน + เทมเพลตพับได้ + ของแต่ง + แบรนด์ + ชุดของฉัน */
  const brandRow = brands.find((b) => b.id === brandId);
  const brandKit = brandRow ? { name: brandRow.name, color: brandRow.color, logo_key: keyFromImageUrl(brandRow.logo_url) } : null;
  const tplBlock = (mini: boolean) => (
    <div className="space-y-2">
      {(aiBox || festival) && <Fold title={t("ให้ AI ร่าง · ชุดเทศกาล", "AI draft · festival sets")}>{aiBox}{festival}</Fold>}
      <Fold title={t(`เทมเพลต · ฉาก ${cur + 1}`, `Template · scene ${cur + 1}`)}>{templateList(mini)}</Fold>
    </div>
  );
  const mine = (
    <MySetsPanel sets={mySets} curCount={curEls.length} canEdit={canEdit}
      onSave={(name) => { setMySets([{ id: newElId(), name, elements: curEls, at: new Date().toISOString() }, ...mySets].slice(0, MY_SETS_MAX)); toast.success(t("บันทึกเป็นชุดของฉันแล้ว", "Saved to my sets")); }}
      onApply={(s) => { const add = cloneSet(s.elements, EL_MAX - curEls.length); if (!add.length) { fullMsg(); return; } const before = sceneData; setEls([...curEls, ...add]); toast.undo(t(`ใส่ชุด "${s.name}" แล้ว`, `Added "${s.name}"`), () => setScenes(before)); }}
      onRename={(id, name) => setMySets(mySets.map((x) => (x.id === id ? { ...x, name } : x)))}
      onDelete={(s) => { const before = mySets; setMySets(mySets.filter((x) => x.id !== s.id)); toast.undo(t("ลบชุดแล้ว", "Set deleted"), () => setMySets(before)); }} />
  );
  const rail = (mini: boolean) => (
    <ElementRail tab={railTab} onTab={setRailTab} templates={tplBlock(mini)} onAdd={addEl} items={p.items} brand={brandKit} font={font} canEdit={canEdit} mine={mine} compact={mini}
      onEditWithClaude={(it) => { setSeed({ key: Date.now(), item: it }); setRailTab("create"); }}
      create={<CreateTab canEdit={canEdit} canAi={can("ai.caption")} onAdd={addEls} seed={seed} brand={brandKit} brandId={brandId} brandColors={brandKit?.color && /^#[0-9a-f]{6}$/i.test(brandKit.color) ? [brandKit.color] : []} aspect={W / H} compact={mini} />} />
  );
  const leftCol = rail(false);
  if (quick) {
    return (
      <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[var(--ui-page)]">
        <div className="flex items-center gap-2 border-b border-[var(--ui-border-soft)] bg-[var(--ui-panel)] px-3 py-2">
          <Link href="/marketing/promo-video" className={btnLine + " flex items-center"} aria-label={t("กลับ", "Back")}><Icon name="arrow-left" /></Link>
          <input value={p.name} disabled={!canEdit} onChange={(e) => change({ name: e.target.value })} onBlur={() => { if (!p.name.trim()) change({ name: t("งานไม่มีชื่อ", "Untitled") }); }}
            className="h-9 min-w-0 flex-1 rounded-lg border border-transparent px-2 text-[15px] font-semibold text-[var(--ui-text)] hover:border-[var(--ui-border)] focus:border-[var(--ui-border)]" />
          <span className={`hidden shrink-0 text-[12px] sm:inline ${save === "error" ? "text-[var(--ui-danger-text)]" : "text-[var(--ui-muted)]"}`}>{saveLabel}</span>
          <span className="hidden shrink-0 rounded-full bg-[var(--ui-accent-soft)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--ui-accent)] sm:inline">{t("โหมดด่วน", "Quick mode")}</span>
          <button className={btnLine} onClick={() => setQuick(false)}><Icon name="adjustments" /><span className="hidden sm:inline"> {t("แต่งละเอียด", "Fine-tune")}</span></button>
        </div>
        <QuickMode name={p.name} items={p.items} sceneCount={scenes.length} duration={duration} canEdit={canEdit} brandId={brandId} brands={brands}
          stage={<div className="flex flex-col items-center gap-2">{stageBox}{stageNotes}</div>} slotBusy={slotBusy}
          onPlan={applyDraft} onSwapSku={(sku) => setSwapFor(sku)} onSwapFile={(sku, f) => void swapFile(sku, f)}
          onAddItems={() => setPickOpen(true)} onRemoveItem={(sku) => { const i = p.items.findIndex((x) => x.sku_id === sku); if (i >= 0) removeItem(i); }}
          onExport={(pack) => { setExportPack(pack); setExportOpen(true); }} onAdvanced={() => setQuick(false)} />
        {picker}{swapPicker}{exporter}
      </div>
    );
  }
  if (lockDesk) {
    // ล็อกจอ: ทั้งชุดสูงพอดีจอ (useFillHeight) · จอวิดีโอใน WorkStage · แผงซ้าย/ขวา/แถบเวลา เลื่อนในตัวเอง
    const pv = pvPanels(lay.view);
    const share = pvTimelineShare(lay.view);
    const scrollCol = "min-h-0 overflow-y-auto overscroll-contain";
    const cols = pv.left ? "grid-cols-[288px_minmax(0,1fr)_300px]" : pv.merged ? "grid-cols-[minmax(0,1fr)_320px]" : "grid-cols-[minmax(0,1fr)]";
    return (
      <div className="flex flex-col bg-[var(--ui-page)]">
        {header}{basket}
        <div ref={fillRef} style={{ height: fillH ?? undefined }} className={`grid min-h-[460px] grid-rows-[minmax(0,1fr)] gap-3 p-3 ${cols}`}>
          {pv.left && <div className="min-h-0">{leftCol}</div>}
          <div className="flex min-h-0 min-w-0 flex-col gap-2">
            <WorkStage ws={ws} className="min-h-[200px] flex-1 rounded-xl border border-[var(--ui-border-soft)]" viewportClassName="bg-[var(--ui-page-2)]">
              {stageBox}
            </WorkStage>
            {tools}
            {stageNotes}
            <div className={`${scrollCol} shrink-0`} style={lay.view === "timeline" ? { height: `${share * 100}%` } : { maxHeight: `${share * 100}%` }}>{timeline}</div>
          </div>
          {pv.right && <div className={`${scrollCol} pr-1`}>{panel}</div>}
          {pv.merged && (
            <div className="flex min-h-0 flex-col gap-2">
              <ScrollTabs ariaLabel={t("แผง", "Panel")} activeKey={oneTab} onChange={(k) => setOneTab(k as "tpl" | "edit")}
                items={[{ key: "edit", label: t("แต่งฉาก", "Edit scene") }, { key: "tpl", label: t("เทมเพลต · AI", "Templates · AI") }]} />
              {oneTab === "tpl" ? <div className="min-h-0 flex-1">{leftCol}</div> : <div className={`${scrollCol} flex-1 pr-1`}>{panel}</div>}
            </div>
          )}
        </div>
        {picker}{swapPicker}{exporter}
      </div>
    );
  }
  if (isDesk) {
    return (
      <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[var(--ui-page)]">
        {header}{basket}
        <div className="grid flex-1 grid-cols-[288px_minmax(0,1fr)_300px] gap-4 p-4">
          {leftCol}
          <div className="min-w-0 space-y-3">
            <div className="flex justify-center">{stage}</div>
            {timeline}
          </div>
          {panel}
        </div>
        {picker}{swapPicker}{exporter}
      </div>
    );
  }
  return (
    <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[var(--ui-page)] pb-20">
      {lay.locked ? (
        // มือถือ ล็อกจอ = แถบบน + จอวิดีโอ ติดบนสุดตอนเลื่อน (จอย่อให้ไม่เกิน ~42% ของความสูงจอ)
        <div className="sticky top-0 z-10 bg-[var(--ui-page)] shadow-sm">
          {header}
          <div className="flex justify-center px-4 py-2">{stageBox}</div>
        </div>
      ) : header}
      <div className="p-4">{lay.locked ? <div className="flex flex-col items-center gap-2">{tools}{stageNotes}</div> : stage}</div>
      <div className="px-3">{timeline}</div>
      <div className="space-y-2 px-3 pb-2 pt-2">
        <select value={brandId ?? ""} disabled={!canEdit} onChange={(e) => setOpt({ brandId: e.target.value || null })} className="h-9 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[13px] md:hidden" aria-label={t("แบรนด์", "Brand")}>
          <option value="">{t("แบรนด์: —", "Brand: —")}</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{t(`แบรนด์: ${b.name}`, `Brand: ${b.name}`)}</option>)}
        </select>
        {rail(true)}
      </div>
      {basket}
      <div className="p-3 pb-24">{panel}</div>
      {/* จอเล็กมีเมนูล่างของเชลล์ (สูง 3rem · z-30) → ยกแถบส่งออกขึ้นเหนือเมนู ไม่งั้นปุ่มโดนบังกดไม่ได้ (เหมือน BulkActionBar) */}
      <div className="fixed inset-x-0 bottom-[calc(3rem+env(safe-area-inset-bottom))] xl:bottom-0 z-20 border-t border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-3">
        <button className={btnMain + " h-11 w-full"} onClick={() => setExportOpen(true)} disabled={!p.items.length}><Icon name="download" /> {t("ส่งออกวิดีโอ", "Export video")}</button>
      </div>
      {picker}{swapPicker}{exporter}
    </div>
  );
}
