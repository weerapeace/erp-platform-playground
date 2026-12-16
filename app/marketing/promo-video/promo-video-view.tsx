"use client";
/**
 * สตูดิโอวิดีโอโปรโมท ระยะ 1 — รายการงาน (ไม่มี ?id) · หน้าแก้งาน (?id=...)
 *   PC: หัว + แถบ "ของในงานนี้" + [เทมเพลตพร้อมพรีวิวจริง | จอวิดีโอ + แถบเวลา | ข้อความ/สี/เตือน PNG]
 *   มือถือ: จอวิดีโอบนสุด · ชิปเทมเพลตเลื่อนข้าง · ของในงาน · ข้อความ · ปุ่มส่งออกติดล่าง
 *   บันทึกอัตโนมัติ (รอหยุดพิมพ์ ~1 วิ) · ลบ = ลงถังขยะ + ย้อนกลับได้ · คู่มือ docs/promo-video.md
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import type { SkuPickerValue } from "@/components/pickers";
import { r2ImageUrl } from "@/lib/r2-image";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  createPromoProject, deletePromoProject, duplicatePromoProject, getPromoProject, listPromoProjects, listPromoTemplates, restorePromoProject, updatePromoProject,
} from "@/lib/promo-video/client";
import { ENGINE_NEEDS_PNG, promoDuration, type PromoScene } from "@/lib/promo-video/render";
import { PROMO_ASPECTS, PROMO_MAX_ITEMS, type PromoAspect, type PromoItem, type PromoProject, type PromoTemplate, type PromoTexts } from "@/lib/promo-video/types";
import { PromoStage, useSceneItems, useStageFont } from "./stage";
import { ExportModal } from "./export-modal";

const btnLine = "h-9 shrink-0 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] hover:bg-[#F6F5F2] disabled:opacity-40";
const btnMain = "h-9 shrink-0 rounded-lg bg-[#F26B1D] px-3 text-[13px] font-semibold text-white hover:bg-[#DB5C12] disabled:opacity-40";
const card = "rounded-xl border border-[#E6E5E1] bg-white";

const FALLBACK_TEMPLATES: PromoTemplate[] = [
  { id: "pop", key: "pop", engine: "pop", name: "ป๊อปทีละชิ้น", name_en: "Pop one by one", description: null, description_en: null, is_system: true, sort_order: 1 },
  { id: "unbox", key: "unbox", engine: "unbox", name: "แกะกล่องโชว์ทีละชิ้น", name_en: "Unbox reveal", description: null, description_en: null, is_system: true, sort_order: 2 },
  { id: "slide", key: "slide", engine: "slide", name: "เลื่อนสไลด์", name_en: "Slide show", description: null, description_en: null, is_system: true, sort_order: 3 },
];

export function PromoVideoView() {
  const sp = useSearchParams();
  const id = sp.get("id");
  const t = useT();
  const { can, permsReady } = useAuth();
  if (!permsReady) return <LoadingState />;
  if (!can("tasks.view")) return <div className="p-8 text-sm text-[#6B6B66]">{t("คุณไม่มีสิทธิ์ใช้สตูดิโอวิดีโอ (ต้องมีสิทธิ์ดูงาน Creative)", "You don't have access to the video studio (needs Creative work view).")}</div>;
  return id ? <Editor id={id} canEdit={can("tasks.edit")} /> : <ProjectList canEdit={can("tasks.edit")} />;
}

/* ───────── รายการงาน ───────── */
function ProjectList({ canEdit }: { canEdit: boolean }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<PromoProject[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await listPromoProjects(trash)); } catch (e) { setErr((e as Error).message); }
  }, [trash]);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    if (!newName.trim()) { toast.error(t("กรุณาตั้งชื่องาน", "Enter a name")); return; }
    setBusy(true);
    try {
      const p = await createPromoProject({ name: newName.trim(), template_key: "pop", aspect: "9:16", texts: { title: newName.trim(), cta: t("สั่งซื้อเลย", "Shop now") } });
      router.push(`/marketing/promo-video?id=${p.id}`);
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };
  const remove = async (p: PromoProject) => {
    try {
      await deletePromoProject(p.id);
      setRows((xs) => (xs ?? []).filter((x) => x.id !== p.id));
      toast.undo(t(`ย้าย "${p.name}" ลงถังขยะแล้ว`, `Moved "${p.name}" to trash`), async () => { await restorePromoProject(p.id); void load(); }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (p: PromoProject) => {
    try { await restorePromoProject(p.id); setRows((xs) => (xs ?? []).filter((x) => x.id !== p.id)); toast.success(t(`กู้ "${p.name}" คืนแล้ว`, `Restored "${p.name}"`)); }
    catch (e) { toast.error((e as Error).message); }
  };
  const duplicate = async (p: PromoProject) => {
    try { const c = await duplicatePromoProject(p.id); toast.success(t("ทำสำเนาแล้ว", "Duplicated")); setRows((xs) => [c, ...(xs ?? [])]); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-[#1C1C1B]">{trash ? t("วิดีโอในถังขยะ", "Videos in trash") : t("สตูดิโอวิดีโอโปรโมท", "Promo video studio")}</h1>
          <p className="text-[13px] text-[#6B6B66]">{t("เลือกเทมเพลต ใส่สินค้าจาก ERP แล้วส่งออกเป็นไฟล์วิดีโอ", "Pick a template, add products from the ERP, and export a video file")}</p>
        </div>
        <button className={btnLine} onClick={() => setTrash((v) => !v)}>
          <Icon name={trash ? "arrow-left" : "trash-2"} /> {trash ? t("กลับรายการ", "Back to list") : t("ถังขยะ", "Trash")}
        </button>
        {!trash && canEdit && <button className={btnMain} onClick={() => { setNewName(""); setNewOpen(true); }}><Icon name="plus" /> {t("งานวิดีโอใหม่", "New video")}</button>}
      </div>
      {err ? <ErrorState title={err} onRetry={load} /> : !rows ? <LoadingState /> : rows.length === 0 ? (
        <div className={`${card} p-10 text-center`}>
          <div className="text-[15px] font-semibold text-[#1C1C1B]">{trash ? t("ถังขยะว่าง", "Trash is empty") : t("เริ่มวิดีโอแรกของคุณ", "Start your first video")}</div>
          {!trash && <p className="mt-1 text-[13px] text-[#6B6B66]">{t("กด \"งานวิดีโอใหม่\" แล้วเลือกสินค้าที่จะโปรโมท", "Press \"New video\" and pick the products to promote")}</p>}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map((p) => (
            <div key={p.id} className={`${card} overflow-hidden`}>
              <Link href={trash ? "#" : `/marketing/promo-video?id=${p.id}`} onClick={(e) => { if (trash) e.preventDefault(); }} className="block">
                <div className="grid aspect-[4/3] grid-cols-3 gap-0.5 bg-[#F6E7DC] p-2">
                  {p.items.slice(0, 6).map((it) => it.image_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img key={it.sku_id} src={r2ImageUrl(it.image_key, 160) ?? ""} alt={it.code} className="aspect-square w-full rounded object-cover" loading="lazy" />
                    : <div key={it.sku_id} className="flex aspect-square items-center justify-center rounded bg-white text-[10px] text-[#8A8984]">{it.code}</div>)}
                  {p.items.length === 0 && <div className="col-span-3 flex items-center justify-center text-[12px] text-[#8A8984]">{t("ยังไม่มีสินค้า", "No products yet")}</div>}
                </div>
                <div className="p-3">
                  <div className="truncate text-[14px] font-semibold text-[#1C1C1B]">{p.name}</div>
                  <div className="text-[12px] text-[#6B6B66]">{p.aspect} · {p.items.length} {t("ชิ้น", "items")} · {new Date(p.updated_at).toLocaleDateString("th-TH")}</div>
                </div>
              </Link>
              {canEdit && (
                <div className="flex gap-1 border-t border-[#E6E5E1] p-2">
                  {trash ? <button className={`${btnLine} flex-1`} onClick={() => restore(p)}><Icon name="rotate-ccw" /> {t("กู้คืน", "Restore")}</button> : <>
                    <button className={`${btnLine} flex-1`} onClick={() => duplicate(p)} title={t("ทำสำเนา", "Duplicate")}><Icon name="copy" /> {t("สำเนา", "Copy")}</button>
                    <button className={btnLine} onClick={() => remove(p)} title={t("ลบ (ลงถังขยะ)", "Delete (to trash)")} aria-label={t("ลบ", "Delete")}><Icon name="trash-2" /></button>
                  </>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <ERPModal open={newOpen} onClose={() => setNewOpen(false)} title={t("งานวิดีโอใหม่", "New video")} size="sm"
        footer={<><button className={btnLine} onClick={() => setNewOpen(false)}>{t("ยกเลิก", "Cancel")}</button><button className={btnMain} disabled={busy} onClick={create}>{t("สร้าง", "Create")}</button></>}>
        <label className="block text-[13px] text-[#55534E]">{t("ชื่องาน", "Name")}</label>
        <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void create(); }}
          placeholder={t("โปร 12.12 Pixie", "12.12 Pixie promo")} className="mt-1 h-10 w-full rounded-lg border border-[#DCDBD6] px-3 text-[14px]" />
      </ERPModal>
    </div>
  );
}

/* ───────── หน้าแก้งาน ───────── */
type SaveState = "saved" | "pending" | "saving" | "error";

function Editor({ id, canEdit }: { id: string; canEdit: boolean }) {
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

  const { items: sceneItems, loading: imgLoading } = useSceneItems(p?.items ?? []);
  const tpl = templates.find((x) => x.key === p?.template_key) ?? templates[0];
  const engine = tpl?.engine ?? "pop";
  const scene: PromoScene = useMemo(() => ({ engine, items: sceneItems, texts: p?.texts ?? {}, options: p?.options ?? {}, font }), [engine, sceneItems, p?.texts, p?.options, font]);
  const duration = promoDuration(engine, sceneItems.length);

  if (err) return <div className="p-6"><ErrorState title={err} onRetry={load} /></div>;
  if (!p) return <LoadingState />;

  const setTexts = (k: keyof PromoTexts, v: string) => change({ texts: { ...p.texts, [k]: v } });
  const addSkus = (skus: SkuPickerValue[]) => {
    const have = new Set(p.items.map((i) => i.sku_id));
    const add: PromoItem[] = skus.filter((s) => !have.has(s.id)).map((s) => ({ sku_id: s.id, code: s.code, name: s.name, image_key: s.image_key ?? null, color: s.color ?? null }));
    const next = [...p.items, ...add].slice(0, PROMO_MAX_ITEMS);
    if (p.items.length + add.length > PROMO_MAX_ITEMS) toast.error(t(`ใส่ได้สูงสุด ${PROMO_MAX_ITEMS} ชิ้น`, `Up to ${PROMO_MAX_ITEMS} items`));
    change({ items: next });
  };
  const removeItem = (idx: number) => {
    const before = p.items;
    const it = before[idx];
    change({ items: before.filter((_, i) => i !== idx) });
    toast.undo(t(`เอา ${it.code} ออกแล้ว`, `Removed ${it.code}`), () => change({ items: before }));
  };
  const moveItem = (idx: number, dir: -1 | 1) => {
    const j = idx + dir; if (j < 0 || j >= p.items.length) return;
    const next = [...p.items]; [next[idx], next[j]] = [next[j], next[idx]]; change({ items: next });
  };

  const needsPng = !!ENGINE_NEEDS_PNG[engine];
  const opaque = sceneItems.map((s, i) => ({ s, i })).filter(({ s }) => s.transparent === false);
  const tplName = (x: PromoTemplate) => t(x.name, x.name_en || x.name);
  const saveLabel = save === "saving" ? t("กำลังบันทึก…", "Saving…") : save === "pending" ? t("ยังไม่บันทึก", "Unsaved") : save === "error" ? t("บันทึกไม่สำเร็จ", "Not saved") : t("บันทึกแล้ว", "Saved");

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
        const s = sceneItems[i];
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
              <button className="hidden text-[#8A8984] hover:text-[#1C1C1B] group-hover:inline" onClick={() => moveItem(i, -1)} aria-label={t("เลื่อนซ้าย", "Move left")}><Icon name="chevron-left" /></button>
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
        const on = x.key === p.template_key;
        return (
          <button key={x.key} disabled={!canEdit} onClick={() => change({ template_key: x.key })}
            className={`shrink-0 overflow-hidden rounded-lg border text-left ${on ? "border-[#F26B1D] ring-2 ring-[#F26B1D]/30" : "border-[#E6E5E1] hover:border-[#BDBBB5]"}`}>
            {!mini && <PromoStage scene={{ ...scene, engine: x.engine }} aspect={p.aspect} width={96} quality={0.2} />}
            <div className={`truncate px-2 py-1 text-[12px] ${on ? "font-semibold text-[#C4520F]" : "text-[#1C1C1B]"}`}>{tplName(x)}</div>
          </button>
        );
      })}
    </div>
  );

  const stageW = isDesk ? (p.aspect === "16:9" ? 560 : p.aspect === "9:16" ? 300 : 420) : Math.min(320, typeof window !== "undefined" ? window.innerWidth - 32 : 320);
  const stage = (
    <div className="flex flex-col items-center gap-2">
      <div className="relative overflow-hidden rounded-xl border border-[#E6E5E1] bg-white">
        <PromoStage scene={scene} aspect={p.aspect} width={stageW} playing={playing} time={time} onTime={setTime} />
        {imgLoading && <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">{t("กำลังโหลดรูป…", "Loading images…")}</div>}
      </div>
      <div className="flex w-full max-w-[560px] items-center gap-2">
        <button className={btnLine} onClick={() => setPlaying((v) => !v)} aria-label={playing ? t("หยุด", "Pause") : t("เล่น", "Play")}><Icon name={playing ? "pause" : "play"} /></button>
        <input type="range" min={0} max={duration} step={0.05} value={Math.min(time, duration)} onChange={(e) => { setPlaying(false); setTime(Number(e.target.value)); }} className="flex-1" aria-label={t("เวลา", "Time")} />
        <span className="w-20 shrink-0 text-right text-[12px] tabular-nums text-[#6B6B66]">{Math.min(time, duration).toFixed(1)} / {duration.toFixed(1)} {t("วิ", "s")}</span>
      </div>
    </div>
  );

  const field = (k: keyof PromoTexts, label: string, ph: string) => (
    <label className="block">
      <span className="text-[12px] text-[#55534E]">{label}</span>
      <input value={p.texts[k] ?? ""} disabled={!canEdit} onChange={(e) => setTexts(k, e.target.value)} placeholder={ph}
        className="mt-0.5 h-9 w-full rounded-lg border border-[#DCDBD6] px-2.5 text-[14px]" />
    </label>
  );
  const panel = (
    <div className="space-y-3">
      {needsPng && opaque.length > 0 && (
        <div className="rounded-lg border border-[#F3D48A] bg-[#FFF8E6] p-3 text-[12.5px] text-[#7A5A00]">
          <div className="font-semibold">{t(`รูป ${opaque.length} ชิ้นยังมีพื้นหลัง`, `${opaque.length} images still have a background`)}</div>
          <div className="mt-0.5">{t("เทมเพลตนี้วางสินค้าลอยบนพื้น ควรใช้ PNG พื้นใส — ตอนนี้ระบบวางบนการ์ดขาวให้ก่อน", "This template floats products, so a transparent PNG looks best. For now they sit on a white card.")}</div>
          <div className="mt-1 text-[11.5px]">{opaque.map(({ i }) => p.items[i]?.code).join(" · ")}</div>
        </div>
      )}
      <div className={`${card} space-y-2 p-3`}>
        <div className="text-[13px] font-semibold text-[#1C1C1B]">{t("ข้อความ", "Text")}</div>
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
          <label className="flex items-center gap-1.5">{t("พื้น", "Background")}<input type="color" disabled={!canEdit} value={p.options.bg || "#F6E7DC"} onChange={(e) => change({ options: { ...p.options, bg: e.target.value } })} className="h-8 w-10 rounded border border-[#DCDBD6]" /></label>
          <label className="flex items-center gap-1.5">{t("สีเน้น", "Accent")}<input type="color" disabled={!canEdit} value={p.options.accent || "#F26B1D"} onChange={(e) => change({ options: { ...p.options, accent: e.target.value } })} className="h-8 w-10 rounded border border-[#DCDBD6]" /></label>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-[#1C1C1B]">
          <input type="checkbox" disabled={!canEdit} checked={!!p.options.card} onChange={(e) => change({ options: { ...p.options, card: e.target.checked } })} />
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
  const exporter = <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} scene={scene} aspect={p.aspect} name={p.name} loading={imgLoading} />;

  if (isDesk) {
    return (
      <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[#F6F5F2]">
        {header}{basket}
        <div className="grid flex-1 grid-cols-[232px_minmax(0,1fr)_300px] gap-4 p-4">
          <div className="space-y-2">
            <div className="text-[13px] font-semibold text-[#1C1C1B]">{t("เทมเพลต", "Templates")}</div>
            {templateList(false)}
          </div>
          <div className="flex justify-center">{stage}</div>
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
