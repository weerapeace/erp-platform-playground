"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — หน้าแก้งาน (ระยะ 2: หลายฉาก · แถบเวลาง่าย/ละเอียด · พื้นที่ปลอดภัย · เส้นช่วย · ลากวาง · ล็อก)
 *   PC: หัว + แถบ "ของในงานนี้" + [เทมเพลต (ใช้กับฉากที่เลือก) | จอ + เครื่องมือ + แถบเวลา | ข้อความ/สินค้าในฉาก/สี/เตือน]
 *   มือถือ: จอบนสุด · เครื่องมือ · แถบเวลา · ชิปเทมเพลต · ของในงาน · แผงข้อความ · ปุ่มส่งออกติดล่าง
 *   ข้อมูลฉากเก็บใน scenes (ว่าง = ฉากเดียวจาก template_key — งานจากระยะ 1) · ตำแหน่ง/ล็อก/พื้นที่ปลอดภัย เก็บใน options
 *   บันทึกอัตโนมัติ (~1 วิ) · ลบฉาก/เอาสินค้าออก/ทำฉากละสินค้า ย้อนกลับได้จากแจ้งเตือนมุมจอ
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import type { SkuPickerValue } from "@/components/pickers";
import { r2ImageUrl } from "@/lib/r2-image";
import { useMediaQuery } from "@/lib/use-media-query";
import { getPromoProject, listPromoTemplates, updatePromoProject } from "@/lib/promo-video/client";
import {
  ANIM_LEN, ASPECT_SIZE, ENGINE_NEEDS_PNG, minSceneDuration, resolveLayout, sceneLength, sceneTiming, unsafeBoxes, videoDuration, videoSpans,
  type BoxKey, type ElementBox, type PromoScene,
} from "@/lib/promo-video/render";
import {
  PROMO_ASPECTS, PROMO_MAX_ITEMS, PROMO_MAX_SCENES,
  type PromoAspect, type PromoItem, type PromoLockKey, type PromoOptions, type PromoPoint, type PromoProject, type PromoSceneData, type PromoTemplate, type PromoTexts,
} from "@/lib/promo-video/types";
import { PromoStage, StageOverlay, useSceneItems, useStageFont } from "./stage";
import { Timeline, type TimelineScene, type TimingKey } from "./timeline";
import { ExportModal } from "./export-modal";

const btnLine = "h-9 shrink-0 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] hover:bg-[#F6F5F2] disabled:opacity-40";
const btnMain = "h-9 shrink-0 rounded-lg bg-[#F26B1D] px-3 text-[13px] font-semibold text-white hover:bg-[#DB5C12] disabled:opacity-40";
const tool = (on: boolean) => `h-8 shrink-0 rounded-md border px-2 text-[12px] ${on ? "border-[#2563EB] bg-[#EEF4FF] text-[#1D4ED8]" : "border-[#DCDBD6] bg-white text-[#1C1C1B] hover:bg-[#F6F5F2]"} disabled:opacity-40`;
const card = "rounded-xl border border-[#E6E5E1] bg-white";
const newId = () => Math.random().toString(36).slice(2, 10);

export const FALLBACK_TEMPLATES: PromoTemplate[] = [
  { id: "pop", key: "pop", engine: "pop", name: "ป๊อปทีละชิ้น", name_en: "Pop one by one", description: null, description_en: null, is_system: true, sort_order: 1 },
  { id: "unbox", key: "unbox", engine: "unbox", name: "แกะกล่องโชว์ทีละชิ้น", name_en: "Unbox reveal", description: null, description_en: null, is_system: true, sort_order: 2 },
  { id: "slide", key: "slide", engine: "slide", name: "เลื่อนสไลด์", name_en: "Slide show", description: null, description_en: null, is_system: true, sort_order: 3 },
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
  const pending = useRef<Partial<PromoProject>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { setP(await getPromoProject(id)); } catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { listPromoTemplates().then((ts) => { if (ts.length) setTemplates(ts); }).catch(() => { /* ใช้ชุดสำรอง */ }); }, []);

  const flush = useCallback(async () => {
    const patch = pending.current; pending.current = {};
    if (!Object.keys(patch).length) return;
    setSave("saving");
    try { await updatePromoProject(id, patch); setSave(Object.keys(pending.current).length ? "pending" : "saved"); }
    catch (e) { setSave("error"); toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: (e as Error).message }); pending.current = { ...patch, ...pending.current }; }
  }, [id, toast, t]);
  const change = useCallback((patch: Partial<PromoProject>) => {
    if (!canEdit) return;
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
    items: itemsOf(sd).map((it) => byId[it.sku_id]).filter(Boolean),
    texts: p?.texts ?? {}, options: p?.options ?? {}, font, timing: sd.timing, duration: sd.duration,
  })), [sceneData, tplOf, itemsOf, byId, p?.texts, p?.options, font]);
  const spans = useMemo(() => videoSpans(scenes), [scenes]);
  const duration = videoDuration(scenes);
  const cur = Math.min(sel, Math.max(0, sceneData.length - 1));

  if (err) return <div className="p-6"><ErrorState title={err} onRetry={load} /></div>;
  if (!p) return <LoadingState />;

  /* ── ฉาก ── */
  const setScenes = (next: PromoSceneData[]) => change({ scenes: next, template_key: next[0]?.template_key ?? p.template_key });
  const patchScene = (i: number, patch: Partial<PromoSceneData>) => setScenes(sceneData.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const undoScenes = (msg: string, before: PromoSceneData[], selBefore: number) => toast.undo(msg, () => { setScenes(before); setSel(selBefore); });
  const seekScene = (i: number) => { setSel(i); setPlaying(false); setTime((spans[i]?.start ?? 0) + 0.01); };

  const onResize = (i: number, len: number) => patchScene(i, { duration: Math.round(len * 100) / 100 });
  const onTiming = (i: number, key: TimingKey, start: number) => {
    const sd = sceneData[i]; const tm = { ...(sd.timing ?? {}) };
    if (key.startsWith("item:")) {
      const idx = Number(key.slice(5)); const n = itemsOf(sd).length;
      const arr = Array.from({ length: n }, (_, k) => tm.items?.[k] ?? null); arr[idx] = start; tm.items = arr;
    } else tm[key as "title" | "subtitle" | "price" | "cta"] = start;
    patchScene(i, { timing: tm });
  };
  const onResetTiming = (i: number) => patchScene(i, { timing: undefined, duration: null });
  const onMove = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= sceneData.length) return;
    const next = [...sceneData]; [next[i], next[j]] = [next[j], next[i]]; setScenes(next); setSel(j);
  };
  const onDuplicate = (i: number) => {
    if (sceneData.length >= PROMO_MAX_SCENES) return;
    const next = [...sceneData]; next.splice(i + 1, 0, { ...sceneData[i], id: newId() }); setScenes(next); setSel(i + 1);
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
    const made = its.slice(0, room).map((it) => ({ id: newId(), template_key: sd.template_key, item_ids: [it.sku_id], duration: null }));
    const before = sceneData; const selBefore = cur;
    const next = [...sceneData]; next.splice(cur, 1, ...made); setScenes(next);
    undoScenes(t(`แยกเป็น ${made.length} ฉากแล้ว`, `Split into ${made.length} scenes`), before, selBefore);
    if (made.length < its.length) toast.error(t(`ใส่ได้สูงสุด ${PROMO_MAX_SCENES} ฉาก — ทำให้ ${made.length} ชิ้นแรก`, `Up to ${PROMO_MAX_SCENES} scenes — made the first ${made.length}`));
  };
  const toggleSceneItem = (skuId: string) => {
    const sd = sceneData[cur]; const ids = (sd.item_ids ?? p.items.map((x) => x.sku_id));
    const nextIds = ids.includes(skuId) ? ids.filter((x) => x !== skuId) : p.items.map((x) => x.sku_id).filter((x) => x === skuId || ids.includes(x));
    patchScene(cur, { item_ids: nextIds.length === p.items.length ? null : nextIds, timing: undefined });
  };

  /* ── ของในงาน ── */
  const setTexts = (k: keyof PromoTexts, v: string) => change({ texts: { ...p.texts, [k]: v } });
  const setOpt = (o: Partial<PromoOptions>) => change({ options: { ...p.options, ...o } });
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
  const opaque = p.items.filter((it) => byId[it.sku_id]?.transparent === false);
  const saveLabel = save === "saving" ? t("กำลังบันทึก…", "Saving…") : save === "pending" ? t("ยังไม่บันทึก", "Unsaved") : save === "error" ? t("บันทึกไม่สำเร็จ", "Not saved") : t("บันทึกแล้ว", "Saved");
  const labelOf: Record<BoxKey, string> = { title: t("หัวข้อ", "Headline"), subtitle: t("ข้อความรอง", "Subheading"), price: t("ราคา", "Price"), cta: t("ปุ่มชวนซื้อ", "Call to action"), items: t("กลุ่มสินค้า", "Products") };

  const tlScenes: TimelineScene[] = sceneData.map((sd, i) => {
    const sc = scenes[i];
    return {
      id: sd.id, label: tplName(tplOf(sd.template_key)), engine: sc.engine, itemNames: itemsOf(sd).map((x) => x.code),
      length: sceneLength(sc), minLength: minSceneDuration(sc.engine, sc.items.length, sc.timing),
      timing: sceneTiming(sc.engine, sc.items.length, sc.timing, sc.duration), hasCustomTiming: !!sd.timing || sd.duration != null,
    };
  });

  /* ── ส่วนประกอบ (ใช้ทั้ง PC และมือถือ) ── */
  const header = (
    <div className="flex items-center gap-2 border-b border-[#E6E5E1] bg-white px-3 py-2">
      <Link href="/marketing/promo-video" className={btnLine + " flex items-center"} aria-label={t("กลับ", "Back")}><Icon name="arrow-left" /></Link>
      <input value={p.name} disabled={!canEdit} onChange={(e) => change({ name: e.target.value })} onBlur={() => { if (!p.name.trim()) change({ name: t("งานไม่มีชื่อ", "Untitled") }); }}
        className="h-9 min-w-0 flex-1 rounded-lg border border-transparent px-2 text-[15px] font-semibold text-[#1C1C1B] hover:border-[#DCDBD6] focus:border-[#DCDBD6]" />
      <span className={`hidden shrink-0 text-[12px] sm:inline ${save === "error" ? "text-[#C0392B]" : "text-[#8A8984]"}`}>{saveLabel}</span>
      <select value={p.aspect} disabled={!canEdit} onChange={(e) => change({ aspect: e.target.value as PromoAspect })} className="h-9 shrink-0 rounded-lg border border-[#DCDBD6] bg-white px-2 text-[13px]" aria-label={t("ขนาด", "Size")}>
        {PROMO_ASPECTS.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      {isDesk && <button className={btnMain} onClick={() => setExportOpen(true)} disabled={!p.items.length}><Icon name="download" /> {t("ส่งออก MP4", "Export MP4")}</button>}
    </div>
  );

  const basket = (
    <div className="flex items-center gap-2 overflow-x-auto border-b border-[#E6E5E1] bg-[#FBFAF8] px-3 py-2">
      <span className="shrink-0 text-[12px] font-semibold text-[#55534E]">{t("ของในงานนี้", "In this video")}</span>
      {p.items.map((it, i) => {
        const s = byId[it.sku_id];
        const dot = s?.transparent === true ? "#2E9E5B" : s?.transparent === false ? (needsPng ? "#E0A100" : "#B3B1AB") : "#D1D0CB";
        const dotTitle = s?.transparent === true ? t("PNG พื้นใส", "Transparent PNG") : s?.transparent === false ? t("รูปมีพื้นหลัง", "Has a background") : t("กำลังตรวจรูป", "Checking image");
        return (
          <div key={it.sku_id} className="group flex shrink-0 items-center gap-1.5 rounded-full border border-[#DCDBD6] bg-white py-1 pl-1 pr-2" title={`${it.code} · ${it.name}`}>
            {it.image_key
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r2ImageUrl(it.image_key, 64) ?? ""} alt="" className="h-6 w-6 rounded-full object-cover" />
              : <span className="h-6 w-6 rounded-full bg-[#E8E6E1]" />}
            <span className="whitespace-nowrap text-[12px] text-[#1C1C1B]">{it.code}</span>
            <span className="h-2 w-2 rounded-full" style={{ background: dot }} title={dotTitle} />
            {canEdit && <>
              <button className="hidden text-[#8A8984] hover:text-[#1C1C1B] group-hover:inline" onClick={() => moveItem(i, -1)} aria-label={t("เลื่อนซ้าย", "Move left")}><Icon name="chevron-right" className="rotate-180" /></button>
              <button className="hidden text-[#8A8984] hover:text-[#1C1C1B] group-hover:inline" onClick={() => moveItem(i, 1)} aria-label={t("เลื่อนขวา", "Move right")}><Icon name="chevron-right" /></button>
              <button className="text-[#8A8984] hover:text-[#C0392B]" onClick={() => removeItem(i)} aria-label={t("เอาออก", "Remove")}><Icon name="x" /></button>
            </>}
          </div>
        );
      })}
      {canEdit && p.items.length < PROMO_MAX_ITEMS && <button className={btnLine + " rounded-full"} onClick={() => setPickOpen(true)}><Icon name="plus" /> {t("เพิ่มสินค้า", "Add products")}</button>}
      {!p.items.length && <span className="whitespace-nowrap text-[12px] text-[#8A8984]">{t("ยังไม่มีสินค้า — กด \"เพิ่มสินค้า\"", "No products yet — press \"Add products\"")}</span>}
    </div>
  );

  const templateList = (mini: boolean) => (
    <div className={mini ? "flex gap-2 overflow-x-auto px-3 py-2" : "grid grid-cols-2 gap-2"}>
      {templates.map((x) => {
        const on = x.key === curData?.template_key;
        return (
          <button key={x.key} disabled={!canEdit} onClick={() => patchScene(cur, { template_key: x.key, timing: undefined })}
            className={`shrink-0 overflow-hidden rounded-lg border text-left ${on ? "border-[#F26B1D] ring-2 ring-[#F26B1D]/30" : "border-[#E6E5E1] hover:border-[#BDBBB5]"}`}>
            {!mini && curScene && <PromoStage scenes={[{ ...curScene, engine: x.engine, timing: undefined, duration: undefined }]} aspect={p.aspect} width={96} quality={0.2} />}
            <div className={`truncate px-2 py-1 text-[12px] ${on ? "font-semibold text-[#C4520F]" : "text-[#1C1C1B]"}`}>{tplName(x)}</div>
          </button>
        );
      })}
    </div>
  );

  const stageW = isDesk ? (p.aspect === "16:9" ? 560 : p.aspect === "9:16" ? 300 : 420) : Math.min(320, typeof window !== "undefined" ? window.innerWidth - 32 : 320);
  const stageH = (stageW * H) / W;
  const tools = (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <button className={tool(false)} onClick={() => setPlaying((v) => !v)} aria-label={playing ? t("หยุด", "Pause") : t("เล่น", "Play")}><Icon name={playing ? "player-pause" : "player-play"} /></button>
      <span className="w-24 text-center text-[12px] tabular-nums text-[#6B6B66]">{Math.min(time, duration).toFixed(1)} / {duration.toFixed(1)} {t("วิ", "s")}</span>
      <button className={tool(!!safePf)} onClick={cycleSafe} disabled={!is916 || !canEdit} title={is916 ? t("กดสลับ: ปิด → TikTok → Reels", "Tap to switch: off → TikTok → Reels") : t("ใช้กับขนาด 9:16", "For 9:16 only")}>
        <Icon name="shield-check" /> {t("พื้นที่ปลอดภัย", "Safe zone")}{safePf ? `: ${safePf === "tiktok" ? "TikTok" : "Reels"}` : ""}
      </button>
      <button className={tool(guides)} onClick={() => setGuides((v) => !v)}><Icon name="layout-grid" /> {t("เส้นช่วย", "Guides")}</button>
      {canEdit && <button className={tool(arrange)} onClick={startArrange}><Icon name="move" /> {arrange ? t("เสร็จจัดวาง", "Done arranging") : t("จัดวาง/ล็อก", "Arrange/lock")}</button>}
      {canEdit && arrange && p.options.layout && Object.keys(p.options.layout).length > 0 && <button className={tool(false)} onClick={resetLayout}><Icon name="arrow-back-up" /> {t("คืนตำแหน่ง", "Reset positions")}</button>}
    </div>
  );
  const stage = (
    <div className="flex flex-col items-center gap-2">
      <div className="relative rounded-xl border border-[#E6E5E1] bg-white" style={{ width: stageW + 2 }}>
        <div className="relative overflow-hidden rounded-xl">
          <PromoStage scenes={scenes} aspect={p.aspect} width={stageW} playing={playing} time={time} onTime={setTime} onBoxes={setBoxes} />
        </div>
        <StageOverlay width={stageW} height={stageH} boxes={boxes} safe={safePf} guides={guides} arrange={arrange}
          layout={{ title: L.title, price: L.price, cta: L.cta, items: L.items }} locks={locks} unsafeKeys={unsafeKeys} canEdit={canEdit}
          onMove={(k, pt) => onMoveBox(k, pt)} onToggleLock={onToggleLock} onScale={onScale} />
        {imgLoading && <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">{t("กำลังโหลดรูป…", "Loading images…")}</div>}
      </div>
      {tools}
      {unsafe.length > 0 && (
        <div className="flex max-w-[560px] flex-wrap items-center gap-2 rounded-lg border border-[#F5B5B5] bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#991B1B]">
          <Icon name="alert-triangle" />
          <span>{t("โดนปุ่ม/แคปชันของแอปบัง:", "Covered by app buttons/caption:")} {[...unsafeKeys].map((k) => labelOf[k]).join(" · ")}</span>
          {canEdit && <button className="rounded-md border border-[#F5B5B5] bg-white px-2 py-0.5 text-[12px]" onClick={fixUnsafe}>{t("ย้ายเข้าที่ปลอดภัย", "Move to safe area")}</button>}
        </div>
      )}
      {arrange && <div className="text-[11.5px] text-[#6B6B66]">{t("ลากกรอบเพื่อย้าย · ดูดเข้าเส้นกลาง/ขอบพื้นที่ปลอดภัย · แม่กุญแจ = ล็อก · ตำแหน่งใช้กับทุกฉาก", "Drag boxes to move · snaps to center and safe edges · lock icon = lock · positions apply to all scenes")}</div>}
    </div>
  );

  const timeline = (
    <Timeline scenes={tlScenes} spans={spans} time={time} selected={cur} canEdit={canEdit} compact={!isDesk}
      hasTexts={{ title: !!p.texts.title, subtitle: !!p.texts.subtitle, price: !!p.texts.price, cta: !!p.texts.cta }}
      onSeek={(tt) => { setPlaying(false); setTime(tt); const i = spans.findIndex((s) => tt < s.end); if (i >= 0) setSel(i); }}
      onSelect={(i) => seekScene(i)} onResize={(i, len) => onResize(i, len)} onMove={onMove} onDuplicate={onDuplicate} onDelete={onDelete}
      onAddCopy={onAddCopy} onAddPerItem={onAddPerItem} onTiming={(i, k, s) => onTiming(i, k, s)} onResetTiming={onResetTiming} />
  );

  const field = (k: keyof PromoTexts, label: string, ph: string) => (
    <label className="block">
      <span className="text-[12px] text-[#55534E]">{label}</span>
      <input value={p.texts[k] ?? ""} disabled={!canEdit} onChange={(e) => setTexts(k, e.target.value)} placeholder={ph}
        className="mt-0.5 h-9 w-full rounded-lg border border-[#DCDBD6] px-2.5 text-[14px]" />
    </label>
  );
  const sceneIds = curData?.item_ids ?? p.items.map((x) => x.sku_id);
  const panel = (
    <div className="space-y-3">
      {needsPng && opaque.length > 0 && (
        <div className="rounded-lg border border-[#F3D48A] bg-[#FFF8E6] p-3 text-[12.5px] text-[#7A5A00]">
          <div className="font-semibold">{t(`รูป ${opaque.length} ชิ้นยังมีพื้นหลัง`, `${opaque.length} images still have a background`)}</div>
          <div className="mt-0.5">{t("เทมเพลตนี้วางสินค้าลอยบนพื้น ควรใช้ PNG พื้นใส — ตอนนี้ระบบวางบนการ์ดขาวให้ก่อน", "This template floats products, so a transparent PNG looks best. For now they sit on a white card.")}</div>
          <div className="mt-1 text-[11.5px]">{opaque.map((it) => it.code).join(" · ")}</div>
        </div>
      )}
      {p.items.length > 0 && (
        <div className={`${card} p-3`}>
          <div className="mb-1.5 text-[13px] font-semibold text-[#1C1C1B]">{t(`สินค้าในฉาก ${cur + 1}`, `Products in scene ${cur + 1}`)}</div>
          <div className="flex flex-wrap gap-1.5">
            {p.items.map((it) => {
              const on = sceneIds.includes(it.sku_id);
              return (
                <button key={it.sku_id} disabled={!canEdit} onClick={() => toggleSceneItem(it.sku_id)}
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] ${on ? "border-[#F26B1D] bg-[#FFF1E8] text-[#C4520F]" : "border-[#DCDBD6] bg-white text-[#8A8984]"}`}>
                  <Icon name={on ? "check" : "plus"} size={11} /> {it.code}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className={`${card} space-y-2 p-3`}>
        <div className="text-[13px] font-semibold text-[#1C1C1B]">{t("ข้อความ (ทุกฉาก)", "Text (all scenes)")}</div>
        {field("title", t("หัวข้อ", "Headline"), t("ลดแรง 12.12", "12.12 big sale"))}
        {field("subtitle", t("ข้อความรอง", "Subheading"), t("กระเป๋า Pixie ทุกสี", "Pixie bags, every color"))}
        <div className="grid grid-cols-2 gap-2">
          {field("price", t("ราคาโปร", "Promo price"), "฿990")}
          {field("old_price", t("ราคาเดิม", "Old price"), "฿1,290")}
        </div>
        {field("cta", t("ปุ่มชวนซื้อ", "Call to action"), t("สั่งซื้อเลย", "Shop now"))}
      </div>
      <div className={`${card} space-y-2 p-3`}>
        <div className="text-[13px] font-semibold text-[#1C1C1B]">{t("สี", "Colors")}</div>
        <div className="flex items-center gap-3 text-[12px] text-[#55534E]">
          <label className="flex items-center gap-1.5">{t("พื้น", "Background")}<input type="color" disabled={!canEdit} value={p.options.bg || "#F6E7DC"} onChange={(e) => setOpt({ bg: e.target.value })} className="h-8 w-10 rounded border border-[#DCDBD6]" /></label>
          <label className="flex items-center gap-1.5">{t("สีเน้น", "Accent")}<input type="color" disabled={!canEdit} value={p.options.accent || "#F26B1D"} onChange={(e) => setOpt({ accent: e.target.value })} className="h-8 w-10 rounded border border-[#DCDBD6]" /></label>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-[#1C1C1B]">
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
  const exporter = <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} scenes={scenes} aspect={p.aspect} name={p.name} loading={imgLoading} />;

  if (isDesk) {
    return (
      <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[#F6F5F2]">
        {header}{basket}
        <div className="grid flex-1 grid-cols-[232px_minmax(0,1fr)_300px] gap-4 p-4">
          <div className="space-y-2">
            <div className="text-[13px] font-semibold text-[#1C1C1B]">{t(`เทมเพลต · ฉาก ${cur + 1}`, `Template · scene ${cur + 1}`)}</div>
            {templateList(false)}
          </div>
          <div className="min-w-0 space-y-3">
            <div className="flex justify-center">{stage}</div>
            {timeline}
          </div>
          {panel}
        </div>
        {picker}{exporter}
      </div>
    );
  }
  return (
    <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[#F6F5F2] pb-20">
      {header}
      <div className="p-4">{stage}</div>
      <div className="px-3">{timeline}</div>
      <div className="px-3 pt-2 text-[12px] font-semibold text-[#55534E]">{t(`เทมเพลต · ฉาก ${cur + 1}`, `Template · scene ${cur + 1}`)}</div>
      {templateList(true)}
      {basket}
      <div className="p-3">{panel}</div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E6E5E1] bg-white p-3">
        <button className={btnMain + " h-11 w-full"} onClick={() => setExportOpen(true)} disabled={!p.items.length}><Icon name="download" /> {t("ส่งออกวิดีโอ", "Export video")}</button>
      </div>
      {picker}{exporter}
    </div>
  );
}
