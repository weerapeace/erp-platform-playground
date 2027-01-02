"use client";
/**
 * 🏪 ตัวแต่งหน้าร้าน (ของกลาง · หน้าเต็ม /tasks/storefront/[id]) — คู่มือ docs/storefront-designer.md
 *
 * PC 3 คอลัมน์ / มือถือเรียงลง:
 *   ซ้าย  = สลับ "คลังบล็อก | จากแผน | เลเยอร์" (จากแผน = ดึงแผนคอนเทนต์ที่ลงร้านมาเป็นบล็อก) (เลเยอร์ลากสลับลำดับด้วย useDragReorder)
 *   กลาง  = หน้าร้านจำลอง สลับดู Shopee / Lazada / TikTok (ร้านไม่มีบล็อก = จาง + "ข้าม") · ลากบล็อกในหน้าจำลองได้ (กดค้าง)
 *   ขวา   = สลับ "รายละเอียด | AI" · ติดจอเลื่อนตาม
 * แต่งชุดเดียวใช้ทุกร้าน · ระบบไม่โพสต์ขึ้นร้าน (พนักงานดูแล้วไปแต่งในหน้าผู้ขายเอง)
 * ย้อนกลับ Ctrl+Z / ทำซ้ำ Ctrl+Y · บันทึก Ctrl+S · ประวัติการบันทึก (กู้ได้ · เปิดตรงด้วย ?history=1) · ออกโดยยังไม่บันทึก = ถามก่อน
 * โหลดรูปทั้งชุด (zip โฟลเดอร์ละร้าน + อ่านก่อน.txt) · บันทึกแล้วตั้งรูปปกให้เอง (รูปแรกของหน้าร้าน) ไว้โชว์ในรายการ
 * สิทธิ์: แก้ = tasks.edit (ไม่มีสิทธิ์ = ดูอย่างเดียว)
 * ของกลาง: StandaloneShell · useDragReorder/DragHandle · BrandSelect · ERPSelect · ERPModal · ConfirmDialog · useToast · shortcutKey
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ERPSelect } from "@/components/form";
import { Choice } from "@/components/choice";
import { BrandSelect } from "@/components/brand-select";
import { PlatformIcon } from "@/components/platform-icon";
import { LoadingState } from "@/components/state-views";
import { useDragReorder, DragHandle, moveItem } from "@/components/sortable-list";
import { shortcutKey } from "@/lib/shortcut-key";
import { listBrands, listCampaigns, type BrandOption, type Campaign } from "@/app/tasks/data";
import {
  STOREFRONT_PLATFORMS, PLATFORM_LABEL, blockDef, newBlock, quotaOverflows, quotaUse, storefrontStatusLabel,
  type StorefrontBlock, type StorefrontBlockDef, type StorefrontPlatform,
} from "@/lib/storefront-blocks";
import { blockFromPlan, planFallbacks, storefrontPeriod, type StorefrontPlanItem } from "@/lib/storefront-plan";
import { PlanLibrary } from "./plan-library";
import { getStorefront, listStorefrontPlans, updateStorefront, type StorefrontDesign, type StorefrontHistoryItem } from "./api";
import { BlockLibrary } from "./block-library";
import { BlockPreview } from "./block-preview";
import { BlockDetail } from "./block-detail";
import { downloadStorefrontZip } from "./download";
import { StorefrontAiPanel } from "./ai-panel";

const UNDO_MAX = 60;
type Meta = Pick<StorefrontDesign, "name" | "name_en" | "design_date" | "brand_id" | "campaign_id" | "note">;

export function StorefrontEditor({ id, onBack, onDirty, startHistory }: {
  id: string;
  /** ฝังในหน้าอื่น (แท็บหน้าร้านในปฏิทินคอนเทนต์): กดกลับ = เรียกตัวนี้แทนไป /tasks */
  onBack?: () => void;
  /** แจ้งว่ามีแก้ค้างไหม — หน้าที่ฝังใช้ถามก่อนสลับแท็บ */
  onDirty?: (dirty: boolean) => void;
  startHistory?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const { can, permsReady } = useAuth();
  const canEdit = permsReady && can("tasks.edit" as Parameters<typeof can>[0]);
  const readOnly = !canEdit;

  const [design, setDesign] = useState<StorefrontDesign | null>(null);
  const [history, setHistory] = useState<StorefrontHistoryItem[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [blocks, setBlocksRaw] = useState<StorefrontBlock[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [saving, setSaving] = useState(false);
  const [platform, setPlatform] = useState<StorefrontPlatform>("shopee");
  const [leftTab, setLeftTab] = useState<"library" | "plan" | "layers">("library");
  const [plans, setPlans] = useState<StorefrontPlanItem[] | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"detail" | "ai">("detail");
  const [selId, setSelId] = useState<string | null>(null);
  const [histOpen, setHistOpen] = useState(() => !!startHistory || (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("history") === "1"));
  const [zipMsg, setZipMsg] = useState<string | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const undo = useRef<StorefrontBlock[][]>([]);
  const redo = useRef<StorefrontBlock[][]>([]);
  const typingAt = useRef(0);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await getStorefront(id);
      setDesign(r.data); setHistory(r.history);
      setBlocksRaw(r.data.blocks);
      const m: Meta = { name: r.data.name, name_en: r.data.name_en, design_date: r.data.design_date, brand_id: r.data.brand_id, campaign_id: r.data.campaign_id, note: r.data.note };
      setMeta(m);
      setSavedJson(JSON.stringify({ blocks: r.data.blocks, meta: m }));
      undo.current = []; redo.current = [];
    } catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    listBrands().then(setBrands).catch(() => setBrands([]));
    listCampaigns().then((l) => setCampaigns(l.filter((c) => c.kind !== "plan"))).catch(() => setCampaigns([]));
  }, []);

  // แผนคอนเทนต์ที่ลงร้าน (ตามแบรนด์ของเวอร์ชันนี้)
  const planBrand = meta ? meta.brand_id : undefined;
  const planReq = useRef(0);
  const loadPlans = useCallback(async () => {
    if (planBrand === undefined) return;
    const no = ++planReq.current;
    setPlans(null); setPlanErr(null);
    try { const l = await listStorefrontPlans(planBrand); if (no === planReq.current) setPlans(l); }
    catch (e) { if (no === planReq.current) setPlanErr((e as Error).message); }
  }, [planBrand]);
  useEffect(() => { void loadPlans(); }, [loadPlans]);

  // ช่องรูปที่ยังว่าง → ยืมรูปจากแผนมาโชว์ (ไม่บันทึก)
  const camp = meta?.campaign_id ? campaigns.find((c) => c.id === meta.campaign_id) : null;
  const designDate = meta?.design_date ?? "";
  const borrowed = useMemo(() => planFallbacks(blocks, plans ?? [], platform, storefrontPeriod(designDate, camp ? { start: camp.start_date, end: camp.end_date } : null)), [blocks, plans, platform, designDate, camp]);

  const dirty = !!meta && JSON.stringify({ blocks, meta }) !== savedJson;
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  /** เปลี่ยนบล็อก + จดลงกองย้อนกลับ (พิมพ์ต่อเนื่อง < 0.8 วิ = รวมเป็นครั้งเดียว) */
  const setBlocks = useCallback((next: StorefrontBlock[], opts: { typing?: boolean } = {}) => {
    setBlocksRaw((cur) => {
      const now = Date.now();
      if (!(opts.typing && now - typingAt.current < 800)) {
        undo.current = [...undo.current.slice(-(UNDO_MAX - 1)), cur];
        redo.current = [];
      }
      typingAt.current = opts.typing ? now : 0;
      return next;
    });
  }, []);
  const doUndo = useCallback(() => {
    const prev = undo.current.pop();
    if (!prev) return;
    setBlocksRaw((cur) => { redo.current.push(cur); return prev; });
    typingAt.current = 0;
  }, []);
  const doRedo = useCallback(() => {
    const nx = redo.current.pop();
    if (!nx) return;
    setBlocksRaw((cur) => { undo.current.push(cur); return nx; });
    typingAt.current = 0;
  }, []);

  const save = useCallback(async () => {
    if (!meta || readOnly || saving) return;
    setSaving(true);
    try {
      // รูปปก (ไว้โชว์รูปย่อในรายการ) = รูปแรกของหน้าร้าน
      const cover = blocks.flatMap((b) => b.images?.all ?? [])[0] ?? null;
      await updateStorefront(id, { ...meta, blocks, cover_r2_key: cover });
      setSavedJson(JSON.stringify({ blocks, meta }));
      toast.success(t("บันทึกแล้ว", "Saved"));
      const r = await getStorefront(id).catch(() => null);
      if (r) { setHistory(r.history); setDesign(r.data); }
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }, [blocks, id, meta, readOnly, saving, t, toast]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = shortcutKey(e);
      const el = e.target as HTMLElement | null;
      const inField = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (k === "s") { e.preventDefault(); void save(); return; }
      if (inField || readOnly) return;
      if (k === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); doRedo(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [doRedo, doUndo, readOnly, save]);

  const selIdx = blocks.findIndex((b) => b.id === selId);
  const sel = selIdx >= 0 ? blocks[selIdx] : null;

  const addBlock = (def: StorefrontBlockDef) => insertBlock(def, newBlock(def.kind));
  const addFromPlan = (item: StorefrontPlanItem) => {
    const b = blockFromPlan(item);
    const def = blockDef(b.kind);
    if (!def || readOnly) return;
    insertBlock(def, b);
    toast.undo(t(`ใส่ "${item.title}" จากแผนแล้ว`, `Added "${item.title}" from the plan`), () => doUndo());
  };
  const insertBlock = (def: StorefrontBlockDef, b: StorefrontBlock) => {
    if (readOnly) return;
    const slot = def.platforms[platform];
    const used = quotaUse(blocks, platform).get(def.kind)?.used ?? 0;
    if (slot && used >= slot.max) toast.warning(t(`${PLATFORM_LABEL[platform]} ใส่ "${def.th}" ได้สูงสุด ${slot.max} อัน — เกินแล้ว ร้านนี้จะใส่ไม่ได้`, `${PLATFORM_LABEL[platform]} allows at most ${slot.max} "${def.en}" — this one is over the limit`));
    else if (!slot) toast.info(t(`${PLATFORM_LABEL[platform]} ไม่มีบล็อกนี้ — ร้านนี้จะข้าม`, `${PLATFORM_LABEL[platform]} doesn't have this block — it will be skipped there`));
    const at = selIdx >= 0 ? selIdx + 1 : blocks.length;
    setBlocks([...blocks.slice(0, at), b, ...blocks.slice(at)]);
    setSelId(b.id); setRightTab("detail");
  };
  const patchSel = (patch: Partial<StorefrontBlock>) => {
    if (!sel) return;
    const typing = Object.keys(patch).some((k) => ["title", "title_en", "text", "text_en", "video_url"].includes(k));
    setBlocks(blocks.map((b) => (b.id === sel.id ? { ...b, ...patch } : b)), { typing });
  };
  const deleteBlock = (bid: string) => {
    const idx = blocks.findIndex((b) => b.id === bid);
    if (idx < 0) return;
    const name = blockDef(blocks[idx].kind);
    setBlocks(blocks.filter((b) => b.id !== bid));
    if (selId === bid) setSelId(null);
    toast.undo(t(`ลบบล็อก "${name?.th ?? ""}" แล้ว`, `Deleted "${name?.en ?? ""}"`), () => doUndo());
  };
  const reorder = (from: number, to: number) => { if (!readOnly) setBlocks(moveItem(blocks, from, to)); };
  const layerDrag = useDragReorder(reorder, { group: "sf-layers" });
  const previewDrag = useDragReorder(reorder, { group: "sf-preview" });

  const overflows = useMemo(() => quotaOverflows(blocks), [blocks]);
  const campaign = campaigns.find((c) => c.id === meta?.campaign_id) ?? null;
  const campaignEnd = campaign?.end_date ?? design?.campaign_end ?? null;

  if (err) return <div className="p-8 text-center"><p className="text-red-600">{err}</p><button type="button" onClick={() => void load()} className="mt-2 text-sm text-violet-700 underline">{t("ลองใหม่", "Retry")}</button></div>;
  if (!design || !meta) return <LoadingState className="py-16" />;

  const backClick = (e: React.MouseEvent) => { if (dirty) { e.preventDefault(); setLeaveOpen(true); } else if (onBack) { e.preventDefault(); onBack(); } };

  return (
    <div className="mx-auto max-w-[1500px] px-3 pb-10 pt-3 lg:px-5">
      {/* ── หัว: กลับ · ชื่อ 2 ภาษา · วันที่ · แบรนด์ · แคมเปญ · ย้อน/ทำซ้ำ · ประวัติ · บันทึก ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        {onBack
          ? <button type="button" onClick={backClick} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กลับ", "Back")}</button>
          : <Link href="/tasks" onClick={backClick} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กลับ", "Back")}</Link>}
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${design.status === "live" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : design.status === "old" ? "border-slate-200 bg-slate-50 text-slate-500" : "border-blue-200 bg-blue-50 text-blue-700"}`}>{storefrontStatusLabel(design.status)}</span>
        <input value={meta.name} disabled={readOnly} onChange={(e) => setMeta({ ...meta, name: e.target.value })} placeholder={t("ชื่อเวอร์ชัน (ไทย)", "Version name (Thai)")}
          className="h-9 min-w-[10rem] flex-1 rounded-lg border border-slate-200 px-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-100" />
        <input value={meta.name_en ?? ""} disabled={readOnly} onChange={(e) => setMeta({ ...meta, name_en: e.target.value || null })} placeholder={t("ชื่ออังกฤษ", "English name")}
          className="h-9 min-w-[8rem] flex-1 rounded-lg border border-slate-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-100" />
        <input type="date" value={meta.design_date} disabled={readOnly} onChange={(e) => e.target.value && setMeta({ ...meta, design_date: e.target.value })}
          title={t("วันที่ของเวอร์ชัน", "Version date")} className="h-9 rounded-lg border border-slate-200 px-2 text-sm" />
        <BrandSelect brands={brands} value={meta.brand_id} disabled={readOnly} emptyLabel={t("— ไม่ระบุแบรนด์ —", "— No brand —")}
          onChange={(v) => setMeta({ ...meta, brand_id: v || null })} className="!h-9 !w-40" title={t("แบรนด์ (ใช้อยู่ได้ทีละเวอร์ชันต่อแบรนด์)", "Brand (one live version per brand)")} />
        <ERPSelect value={meta.campaign_id ?? ""} disabled={readOnly} onChange={(e) => setMeta({ ...meta, campaign_id: e.target.value || null })}
          className="!h-9 !w-48" title={t("แคมเปญที่ผูก (วันจบใช้กับนับถอยหลัง)", "Linked campaign (end date drives countdowns)")}
          options={[{ value: "", label: t("— ไม่ผูกแคมเปญ —", "— No campaign —") }, ...campaigns.map((c) => ({ value: c.id, label: c.name }))]} />
        <div className="ml-auto flex items-center gap-1">
          {!readOnly && <>
            <button type="button" onClick={doUndo} disabled={!undo.current.length} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:arrow-back-up" /></button>
            <button type="button" onClick={doRedo} disabled={!redo.current.length} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:arrow-forward-up" /></button>
          </>}
          <button type="button" disabled={!!zipMsg || !blocks.length}
            onClick={async () => {
              setZipMsg(t("กำลังเตรียม…", "Preparing…"));
              try {
                const r = await downloadStorefrontZip(blocks, `${meta.design_date} ${meta.name || "storefront"}`, (d, n) => setZipMsg(`${d}/${n}`));
                if (r.total && !r.images) toast.error(t("โหลดรูปไม่สำเร็จ", "Couldn't download the images"));
                else toast.success(t(`โหลดแล้ว ${r.images} รูป (โฟลเดอร์ละร้าน + อ่านก่อน.txt)`, `Downloaded ${r.images} images (one folder per shop + read-me)`));
              } catch { toast.error(t("โหลดไม่สำเร็จ", "Download failed")); }
              finally { setZipMsg(null); }
            }}
            title={t("โหลดรูปทั้งชุดเป็น zip — โฟลเดอร์ละร้าน เรียงตามลำดับบล็อก + รายการรหัสสินค้าที่ต้องลิงก์ (ยังไม่ได้บันทึกก็โหลดตามที่เห็นได้)", "Download all images as a zip — one folder per shop, in block order, plus the product codes to link")}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            <Icon value="i:download" /><span className="hidden sm:inline">{zipMsg ?? t("โหลดรูปทั้งชุด", "Download set")}</span>
          </button>
          <button type="button" onClick={() => setHistOpen(true)} title={t("ประวัติการบันทึก", "Save history")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:history" /><span className="hidden sm:inline">{t("ประวัติ", "History")}</span></button>
          {!readOnly && (
            <button type="button" onClick={() => void save()} disabled={!dirty || saving}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
              <Icon value="i:device-floppy" />{saving ? t("กำลังบันทึก…", "Saving…") : dirty ? t("บันทึก", "Save") : t("บันทึกแล้ว", "Saved")}
            </button>
          )}
        </div>
      </div>
      {readOnly && <p className="mb-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{t("ดูอย่างเดียว — คุณไม่มีสิทธิ์แก้หน้าร้าน", "View only — you don't have permission to edit")}</p>}
      {overflows.length > 0 && (
        <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Icon value="i:alert-triangle" className="mr-1" />{t("เกินโควต้าร้านจริง:", "Over the real shop quota:")}{" "}
          {overflows.map((o) => `${PLATFORM_LABEL[o.platform]} · ${t(blockDef(o.kind)?.th ?? o.kind, blockDef(o.kind)?.en ?? o.kind)} ${o.used}/${o.max}`).join(" · ")}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)_340px]">
        {/* ── ซ้าย: คลังบล็อก | เลเยอร์ ── */}
        <aside className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:self-start lg:overflow-y-auto">
          <Choice use="one" fill collapseAt={false} collapseAtMobile={false} className="mb-2" value={leftTab} onChange={setLeftTab}
            options={[
              { key: "library", label: "คลังบล็อก", label_en: "Blocks" },
              { key: "plan", label: "จากแผน", label_en: "Plans", count: plans?.length || null, title: t("แผนคอนเทนต์ที่ลงร้าน — กด + ใส่เป็นบล็อก", "Content plans for shops — press + to add as a block") },
              { key: "layers", label: "เลเยอร์", label_en: "Layers", count: blocks.length || null },
            ]} />
          {leftTab === "plan" ? (
            <PlanLibrary items={plans} error={planErr} onRetry={() => void loadPlans()} blocks={blocks} designId={id} disabled={readOnly} onAdd={addFromPlan}
              onShow={(bid) => { setSelId(bid); setRightTab("detail"); }} />
          ) : leftTab === "library" ? <BlockLibrary blocks={blocks} platform={platform} onAdd={addBlock} disabled={readOnly} /> : (
            !blocks.length ? <p className="py-6 text-center text-xs text-slate-400">{t("ยังไม่มีบล็อก — เพิ่มจากคลังบล็อก", "No blocks yet — add some from Blocks")}</p> : (
              <div className="space-y-1">
                {blocks.map((b, i) => {
                  const d = blockDef(b.kind);
                  const has = !!d?.platforms[platform];
                  return (
                    <div key={b.id} {...layerDrag.rowProps(i)} onClick={() => { setSelId(b.id); setRightTab("detail"); }}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-1.5 py-1 text-[12px] ${b.id === selId ? "border-violet-400 bg-violet-50" : "border-slate-100 hover:bg-slate-50"} ${layerDrag.rowCls(i)}`}>
                      {!readOnly && <DragHandle {...layerDrag.handleProps(i)} title={t("ลากเพื่อสลับลำดับ", "Drag to reorder")} />}
                      <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{i + 1}</span>
                      <span className={`min-w-0 flex-1 truncate ${has ? "text-slate-700" : "text-slate-400 line-through"}`}>{d ? t(d.th, d.en) : b.kind}{b.title ? ` · ${t(b.title, b.title_en || b.title)}` : ""}</span>
                      {!readOnly && <button type="button" onClick={(e) => { e.stopPropagation(); deleteBlock(b.id); }} title={t("ลบ", "Delete")} className="rounded p-0.5 text-slate-300 hover:text-red-600"><Icon value="i:trash" /></button>}
                    </div>
                  );
                })}
              </div>
            )
          )}
        </aside>

        {/* ── กลาง: หน้าร้านจำลอง ── */}
        <section className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-center gap-1">
            {STOREFRONT_PLATFORMS.map((p) => {
              const on = platform === p;
              const skip = blocks.filter((b) => !blockDef(b.kind)?.platforms[p]).length;
              return (
                <button key={p} type="button" onClick={() => setPlatform(p)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium ${on ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`}>
                  <PlatformIcon code={p} size={16} title={false} />{PLATFORM_LABEL[p]}
                  {skip > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">{t(`ข้าม ${skip}`, `${skip} skipped`)}</span>}
                </button>
              );
            })}
          </div>
          <div className="mx-auto w-full max-w-[420px] rounded-[1.6rem] border-[6px] border-slate-800 bg-slate-100 shadow-lg">
            <div className="flex items-center gap-2 rounded-t-[1.1rem] bg-white px-3 py-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-slate-500"><Icon value="i:building-store" /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-slate-800">{brands.find((b) => b.id === meta.brand_id)?.name ?? t("ชื่อร้าน", "Shop name")}</div>
                <div className="text-[10px] text-slate-400">{PLATFORM_LABEL[platform]} · {t("ตัวอย่าง", "preview")}</div>
              </div>
            </div>
            <div className="space-y-2 p-2">
              {!blocks.length && <div className="rounded-lg border border-dashed border-slate-300 bg-white py-16 text-center text-xs text-slate-400">{t("กดบล็อกจากคลังด้านซ้ายเพื่อเริ่มแต่ง", "Click a block on the left to start")}</div>}
              {blocks.map((b, i) => (
                <div key={b.id} {...previewDrag.rowProps(i)} {...(readOnly ? {} : previewDrag.holdProps(i))}
                  onClick={() => { setSelId(b.id); setRightTab("detail"); }}
                  className={`relative cursor-pointer rounded-lg ring-offset-1 transition-shadow ${b.id === selId ? "ring-2 ring-violet-500" : "hover:ring-2 hover:ring-violet-200"} ${previewDrag.rowCls(i)}`}>
                  <BlockPreview block={b} platform={platform} campaignEnd={campaignEnd} fallback={borrowed.get(b.id)}
                    onUseImage={readOnly ? undefined : (f) => { setBlocks(blocks.map((x) => (x.id === b.id ? { ...x, images: { ...x.images, all: f.keys }, plan_content_id: f.plan_id } : x))); toast.undo(t("ใส่รูปจากแผนแล้ว", "Added the plan's image"), () => doUndo()); }} />
                </div>
              ))}
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">{t("กดค้างที่บล็อกแล้วลากเพื่อสลับลำดับ · ระบบไม่โพสต์ขึ้นร้านจริง", "Press and drag a block to reorder · nothing is posted to the real shops")}</p>
        </section>

        {/* ── ขวา: รายละเอียด | AI (ติดจอ) ── */}
        <aside className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:self-start lg:overflow-y-auto">
          <div className="mb-3 grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-xs">
            {([["detail", t("รายละเอียด", "Details")], ["ai", "AI"]] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setRightTab(k)} className={`h-7 rounded-md font-medium ${rightTab === k ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>{label}</button>
            ))}
          </div>
          {rightTab === "ai" ? (
            <StorefrontAiPanel designId={id} brandId={meta.brand_id} campaignId={meta.campaign_id} blocks={blocks} selected={sel} readOnly={readOnly}
              onApply={(next, msg) => { setBlocks(next); toast.undo(msg, () => doUndo()); }}
              onAddProducts={(ps) => {
                if (!sel) return;
                const have = new Set((sel.products ?? []).map((p) => p.parent_sku_id));
                const add = ps.filter((p) => !have.has(p.parent_sku_id));
                if (!add.length) { toast.info(t("สินค้าเหล่านี้อยู่ในบล็อกแล้ว", "Already in the block")); return; }
                patchSel({ products: [...(sel.products ?? []), ...add].slice(0, 60) });
                toast.undo(t(`เพิ่มสินค้า ${add.length} ตัวเข้าบล็อก`, `Added ${add.length} products to the block`), () => doUndo());
              }} />
          ) : sel ? (
            <BlockDetail block={sel} blocks={blocks} readOnly={readOnly} brandId={meta.brand_id} campaignEnd={campaignEnd}
              onChange={patchSel} onDelete={() => deleteBlock(sel.id)} />
          ) : (
            <div className="py-8 text-center text-xs text-slate-400">
              <div className="mb-1 text-2xl text-slate-300"><Icon value="i:layout-list" /></div>
              {t("กดบล็อกในหน้าร้านหรือในเลเยอร์เพื่อแก้รายละเอียด", "Click a block in the preview or layers to edit it")}
            </div>
          )}
        </aside>
      </div>

      {/* ประวัติการบันทึก — กู้บล็อกจากครั้งก่อน */}
      <ERPModal open={histOpen} onClose={() => setHistOpen(false)} size="md" defaultExpanded={false} storageKey="storefront-history"
        title={t("ประวัติการบันทึก", "Save history")} description={t("ทุกครั้งที่บันทึก ระบบเก็บบล็อกก่อนแก้ไว้ 30 ครั้งล่าสุด", "Each save keeps the previous blocks (last 30 saves)")}>
        {!history.length ? <p className="py-6 text-center text-sm text-slate-400">{t("ยังไม่มีประวัติ", "No history yet")}</p> : (
          <div className="divide-y divide-slate-100">
            {history.map((h) => (
              <div key={h.id} className="flex items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-700">{new Date(h.saved_at).toLocaleString(t("th-TH", "en-GB"), { dateStyle: "medium", timeStyle: "short" })}</div>
                  <div className="text-xs text-slate-400">{h.saved_by_name ?? "—"} · {h.block_count} {t("บล็อก", "blocks")}</div>
                </div>
                {!readOnly && <button type="button" onClick={() => setRestoreId(h.id)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:arrow-back-up" />{t("กู้แบบนี้", "Restore")}</button>}
              </div>
            ))}
          </div>
        )}
      </ERPModal>
      <ConfirmDialog open={!!restoreId} onClose={() => setRestoreId(null)} variant="default"
        title={t("กู้บล็อกจากประวัตินี้?", "Restore blocks from this save?")}
        message={t("บล็อกตอนนี้จะถูกเก็บลงประวัติก่อน แล้วแทนด้วยชุดที่เลือก (กู้กลับได้)", "The current blocks are saved to history first, then replaced (you can restore back)")}
        confirmText={t("กู้", "Restore")}
        onConfirm={async () => {
          const hid = restoreId; setRestoreId(null);
          if (!hid) return;
          try { await updateStorefront(id, { restore_history_id: hid }); setHistOpen(false); await load(); toast.success(t("กู้แล้ว", "Restored")); }
          catch (e) { toast.error((e as Error).message); }
        }} />
      <ConfirmDialog open={leaveOpen} onClose={() => setLeaveOpen(false)} variant="danger"
        title={t("ยังไม่ได้บันทึก", "Unsaved changes")}
        message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")}
        confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")}
        onConfirm={() => { setSavedJson(JSON.stringify({ blocks, meta })); if (onBack) onBack(); else window.location.href = "/tasks"; }} />
    </div>
  );
}
