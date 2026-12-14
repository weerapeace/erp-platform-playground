"use client";

// ============================================================
// ContentCreateModal (ของกลาง) — ป๊อปอัปสร้างคอนเทนต์ใหม่
// ใช้ทั้งหน้า /tasks/content และ /tasks/content-calendar (คลิกวันในปฏิทิน)
// รองรับ prefill: แบรนด์ (จากแท็บ) + วันตั้งโพสต์ (จากช่องวันที่คลิก)
// ปุ่ม "เลือกจากปฏิทิน" ข้างช่องวัน (ContentDatePickModal) · สร้างเสร็จ = แจ้งเตือนมีปุ่ม "เปิดในปฏิทิน" (2026-11-22)
// สร้างจากกระดาน (preset.board): ล็อกแคมเปญ/ผูกงาน · รูป+แคปชั่นร่างจากกระดาน · เลือกแบบการ์ด (ผู้เรียกแนบรูป+วางการ์ดใน onCreated)
// ============================================================

import { useEffect, useRef, useState } from "react";
import { captionForPlatform, type AlbumCaptionDrafts } from "@/lib/content-album-captions";
import { ERPModal } from "@/components/modal";
import { ERPFormSection, ERPFormField, ERPInput, ERPSelect, ERPTextarea, ERPDateTime24 } from "@/components/form";
import { SkuPicker, ParentSkuPicker, type SkuPickerValue, type ParentSkuPickerValue } from "@/components/pickers";
import { useT } from "@/components/i18n";
import { useCreativeOptions } from "../use-options";
import { BrandPlatformsModal, getBrandPlatforms, type BrandPlatformMap, type BrandFormatMap } from "./brand-platforms-modal";
import { ExtraProductsEditor, extraToPayload, childToSkuValue, skuValueToChild, toggleChildSelection, type ExtraProduct } from "./content-products-editor";
import { BrandSelect } from "@/components/brand-select";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ContentDatePickModal } from "./content-date-pick";
import { PostSlotRow } from "./post-slot-row";
import { recTimesForDay } from "@/lib/content-post-slot";
import {
  createContent, getRecommendedTimes, suggestPostSlot, POST_TYPES, postTypeLabel, joinPostTypes,
  getParentSkuChildren, resolveBrandFromProduct, type ParentSkuChild,
  type ContentStatus, type BrandOption, type RecommendedTimes,
} from "../data";

type CampaignOpt = { id: string; name: string };
// post_types = เลือกได้หลายประเภท (เก็บลง DB เป็น text คั่น "," ผ่าน joinPostTypes) · สถานะตอนสร้าง = ร่างเสมอ (ไม่โชว์ให้เลือก)
// product = SKU สีเดียว · parent = Parent SKU (ทุกสี) — กฎเดียวกับการ์ดสินค้าใน drawer: เลือก SKU → เติม Parent ให้ · เลือก Parent → เลือกสีลูกได้ · เดาแบรนด์จากสินค้า
type Form = { title: string; post_types: string[]; status: ContentStatus; brand_id: string; campaign_id: string; scheduled_at: string; product: SkuPickerValue | null; parent: ParentSkuPickerValue | null; platforms: string[]; note: string };
const emptyForm = (): Form => ({ title: "", post_types: ["image"], status: "draft", brand_id: "", campaign_id: "", scheduled_at: "", product: null, parent: null, platforms: [], note: "" });

export type ContentCreatePreset = {
  title?: string; platforms?: string[]; platform_formats?: Record<string, string>; post_types?: string[];
  /** สร้างจากอัลบั้ม Contents (คลังไฟล์) — โพสต์ผูกอัลบั้ม + แนบไฟล์ที่เลือก (ชี้ไฟล์เดิมใน Drive) + แคปชั่นร่างลงทุกแพลตฟอร์ม */
  album?: { id: string; name: string; asset_ids: string[]; caption?: string | null; captions?: AlbumCaptionDrafts };
  /** สินค้าหลัก (Parent SKU) ตั้งต้น — เช่น สินค้าที่แท็กไว้ในอัลบั้ม */
  parent?: ParentSkuPickerValue;
  /** สร้างจากกล่องคอนเทนต์ในงาน → ผูกงานนี้ (ไม่ใช่กระดาน) */
  linkTask?: { id: string; label: string };
  /** สร้างจากกระดาน (แคมเปญ / บรีฟของงาน) */
  board?: {
    campaign?: { id: string; name: string } | null;      // กระดานแคมเปญ → ล็อกแคมเปญ
    task?: { id: string; brand_id: string | null } | null; // กระดานบรีฟของงาน → ผูกงาน + แบรนด์ของงาน
    images?: string[];                                    // รูปที่เลือกบนกระดาน (ผู้เรียกแนบหลังสร้าง) — แค่โชว์จำนวน
    caption?: string;                                     // แคปชั่นร่างจากกระดาน → บรีฟ + แคปชั่นทุกแพลตฟอร์ม
    cardModes?: boolean;                                  // โชว์ตัวเลือก การ์ดรวม / แยกรายแพลตฟอร์ม
  };
};
export type ContentCreatedResult = { id: string; content_no: string; title: string; platforms: string[]; scheduled_at: string | null; cardMode: "combined" | "per_platform" };
export function ContentCreateModal({ open, onClose, onCreated, brands, campaigns, defaultBrandId, defaultDate, preset = null, pushToast, warn }: {
  /** เตือนก่อนสร้าง (ยังสร้างได้) เช่น งานนี้มีโพสต์ช่องทางเดียวกันวันเดียวกันแล้ว — คืนข้อความ หรือ null */
  warn?: (f: { platforms: string[]; scheduled_at: string }) => string | null;
  preset?: ContentCreatePreset | null;   // เติมค่าตั้งต้น (เช่น ปฏิทินโหมด Story: ชื่อ + IG/FB + รูปแบบ story)
  open: boolean;
  onClose: () => void;
  onCreated: (r: ContentCreatedResult) => void;
  brands: BrandOption[];
  campaigns: CampaignOpt[];
  defaultBrandId?: string | null;   // เติมแบรนด์ให้ (เช่น แท็บแบรนด์ที่เลือกในปฏิทิน)
  defaultDate?: string | null;       // เติมวันตั้งโพสต์ให้ (YYYY-MM-DDTHH:mm) — เช่น คลิกช่องวัน
  pushToast: (type: "success" | "error" | "info", m: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const { platforms } = useCreativeOptions();
  const [form, setForm] = useState<Form>(emptyForm());
  const [calOpen, setCalOpen] = useState(false);
  const [cardMode, setCardMode] = useState<"combined" | "per_platform">("combined");
  const board = preset?.board ?? null;
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [bpMap, setBpMap] = useState<BrandPlatformMap>({});      // แบรนด์ไหนลงแพลตฟอร์มไหน (ตั้งค่าไว้ล่วงหน้า)
  const [bpFmt, setBpFmt] = useState<BrandFormatMap>({});        // รูปแบบโพสต์เริ่มต้นต่อแบรนด์ × แพลตฟอร์ม
  const [bpOpen, setBpOpen] = useState(false);
  const [recTimes, setRecTimes] = useState<RecommendedTimes>({});   // เวลาแนะนำการโพสต์ต่อวัน (จันทร์-อาทิตย์)
  const recRef = useRef<RecommendedTimes>({});
  useEffect(() => { getRecommendedTimes().then((r) => { setRecTimes(r); recRef.current = r; }).catch(() => {}); }, []);
  // ⏰ เลือกเวลาว่างแรกของวัน (ข้ามเวลาที่มีโพสต์แล้ว · นับทุกแบรนด์) — ตั้งให้เฉพาะถ้าผู้ใช้ยังอยู่วันเดิม · แก้ได้
  const [schedNote, setSchedNote] = useState<string | null>(null);
  const autoSlot = async (day: string, fallback: string) => {
    const rec = Object.keys(recRef.current).length ? recRef.current : await getRecommendedTimes().catch(() => ({} as RecommendedTimes));
    const p = await suggestPostSlot(day, rec, { fallback });
    if (!p.time) return;
    setForm((f) => (f.scheduled_at.slice(0, 10) === day ? { ...f, scheduled_at: `${day}T${p.time}` } : f));
    setSchedNote(p.clash ? null : t(`ระบบเลือก ${p.time} ให้ — เวลาแนะนำแรกที่ยังว่างของวันนั้น (นับทุกแบรนด์) · แก้ได้`, `Picked ${p.time} — the first free suggested time that day (all brands) · editable`));
  };
  useEffect(() => { getBrandPlatforms().then((r) => { setBpMap(r.map); setBpFmt(r.formats); }).catch(() => {}); }, []);

  // เปิดใหม่ทุกครั้ง → รีเซ็ตฟอร์ม + เติมค่า default (แบรนด์จากแท็บ / วันจากช่องที่คลิก + เวลาแนะนำ)
  useEffect(() => {
    if (!open) return;
    let sched = defaultDate ?? "";
    setSchedNote(null);
    if (sched && !sched.includes("T")) {   // ส่งมาเป็นวันล้วน → เติมเวลาแนะนำแรกที่ยังว่างของวันนั้นให้ (ไม่มีก็ 10:00)
      const day = sched;
      const rec = recTimesForDay(recRef.current, day)[0]?.time;
      sched = `${day}T${rec || "10:00"}`;
      void autoSlot(day, "10:00");
    }
    setForm({ ...emptyForm(), brand_id: defaultBrandId ?? "", scheduled_at: sched, ...(preset?.title ? { title: preset.title } : {}), ...(preset?.platforms ? { platforms: preset.platforms } : {}), ...(preset?.post_types ? { post_types: preset.post_types } : {}), ...(preset?.parent ? { parent: preset.parent } : {}),
      ...(preset?.board?.campaign ? { campaign_id: preset.board.campaign.id } : {}), ...(preset?.board?.task?.brand_id && !defaultBrandId ? { brand_id: preset.board.task.brand_id } : {}),
      ...(preset?.board?.caption?.trim() ? { note: preset.board.caption.trim() } : {}) });
    setCardMode("combined");
    setDirty(false); setFormErr(null); setChildren([]); setSkuIds([]); setExtras([]); brandTouchedRef.current = !!defaultBrandId;
  }, [open, defaultBrandId, defaultDate, preset]);

  const upd = (patch: Partial<Form>) => { setForm((p) => ({ ...p, ...patch })); setDirty(true); };
  // ลูก SKU ของ Parent ที่เลือก (ชิปสีให้กดเลือกสีเดียว หรือใช้ทุกสี)
  const [children, setChildren] = useState<ParentSkuChild[]>([]);
  const [skuIds, setSkuIds] = useState<string[]>([]);   // เลือกหลายสี (ว่าง = ทุกสี · form.product = สีเดียว)
  // สินค้าเพิ่มเติมในโพสต์ (นอกจากตัวหลักในช่อง SKU/Parent) — 1 โพสต์โปรโมทได้หลายตัว
  const [extras, setExtras] = useState<ExtraProduct[]>([]);
  // ⭐ สลับสินค้าเพิ่มเติมขึ้นเป็นตัวหลัก (ตัวหลักเดิมถอยไปอยู่หัวรายการเพิ่มเติม)
  const makePrimary = (i: number) => {
    const e = extras[i]; if (!e || (!e.parent && !e.sku)) return;
    const oldParent = form.parent ?? (form.product?.parent_sku_id ? { id: form.product.parent_sku_id, code: form.product.parent_code ?? "", name: form.product.parent_name ?? "" } : null);
    const old: ExtraProduct | null = (form.parent || form.product) ? { key: `old-${Date.now()}`, parent: oldParent, sku: form.product ? skuValueToChild(form.product) : null, skuIds: form.product ? [] : skuIds, children: form.parent ? children : [], childrenLoaded: !!form.parent, links: [] } : null;
    upd({ parent: e.parent, product: e.sku ? childToSkuValue(e.sku, e.parent) : null }); setSkuIds(e.sku ? [] : e.skuIds);
    setExtras((xs) => { const rest = xs.filter((_, j) => j !== i); return old ? [old, ...rest] : rest; });
  };
  useEffect(() => { if (!form.parent?.id) { setChildren([]); return; } let live = true; getParentSkuChildren(form.parent.id).then((cs) => { if (live) setChildren(cs); }).catch(() => {}); return () => { live = false; }; }, [form.parent?.id]);
  // เลือก SKU จาก picker → เติม Parent ให้ (เปลี่ยนเองได้)
  const pickSku = (v: SkuPickerValue | null) => {
    setSkuIds([]);
    const patch: Partial<Form> = { product: v };
    if (v?.parent_sku_id && form.parent?.id !== v.parent_sku_id) patch.parent = { id: v.parent_sku_id, code: v.parent_code ?? "", name: v.parent_name ?? "" };
    upd(patch);
  };
  // เปลี่ยน Parent → ถ้า SKU เดิมไม่ใช่ลูกของ Parent ใหม่ ให้ล้าง SKU
  const pickParent = (v: ParentSkuPickerValue | null) => { setSkuIds([]); upd({ parent: v, ...(v && form.product?.parent_sku_id && form.product.parent_sku_id !== v.id ? { product: null } : {}) }); };
  // กดชิปสี: เลือกได้หลายสี (1 สี = SKU เดี่ยว · ≥2 = skuIds · ไม่เลือก = ทุกสี)
  const pickChild = (c: ParentSkuChild | null) => {
    if (!c || !form.parent) { upd({ product: null }); setSkuIds([]); return; }
    const cur = form.product ? { sku: skuValueToChild(form.product), skuIds: [] as string[] } : { sku: null, skuIds };
    const nx = toggleChildSelection(cur, c, children);
    upd({ product: nx.sku ? childToSkuValue(nx.sku, form.parent) : null }); setSkuIds(nx.skuIds);
  };
  // เลือกสินค้าแล้วยังไม่มีแบรนด์ → เดาแบรนด์จากสินค้า (ติ๊กแพลตฟอร์มตามแบรนด์ให้ด้วย)
  const brandTouchedRef = useRef(false);
  useEffect(() => {
    if (!open || brandTouchedRef.current || form.brand_id) return;
    const pid = form.parent?.id ?? null; const sid = form.product?.id ?? null;
    if (!pid && !sid) return;
    let live = true;
    resolveBrandFromProduct({ parentSkuId: pid, skuId: sid }).then((bid) => { if (live && bid) pickBrand(bid); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.parent?.id, form.product?.id]);
  const togglePlatform = (v: string) => upd({ platforms: form.platforms.includes(v) ? form.platforms.filter((x) => x !== v) : [...form.platforms, v] });
  const togglePostType = (v: string) => upd({ post_types: form.post_types.includes(v) ? form.post_types.filter((x) => x !== v) : [...form.post_types, v] });
  // เลือกแบรนด์ → ติ๊กแพลตฟอร์มตามที่ตั้งไว้ของแบรนด์นั้น (ยังไม่ตั้ง = ไม่ยุ่ง) · ถ้าติ๊กไว้แล้ว = ตัดตัวที่แบรนด์นี้ไม่ลงออก
  const pickBrand = (brandId: string, byUser = false) => {
    if (byUser) brandTouchedRef.current = true;
    const allow = bpMap[brandId];
    if (!allow) { upd({ brand_id: brandId }); return; }
    const kept = form.platforms.filter((p) => allow.includes(p));
    upd({ brand_id: brandId, platforms: kept.length ? kept : [...allow] });
  };
  // แพลตฟอร์มที่แบรนด์นี้ตั้งไว้ว่า "ไม่ลง" — ยังกดเลือกได้ แต่ขึ้นสีจางบอกให้รู้
  const brandSkips = (p: string) => !!form.brand_id && Array.isArray(bpMap[form.brand_id]) && !bpMap[form.brand_id].includes(p);
  // เลือกวันจากปฏิทินคอนเทนต์ / เปลี่ยนวัน → เติมเวลาแนะนำแรกที่ยังว่างของวันนั้น (ของกลาง lib/content-post-slot · นับทุกแบรนด์)
  const pickCalDay = (day: string) => {
    upd({ scheduled_at: `${day}T${form.scheduled_at.slice(11, 16) || "10:00"}` });
    void autoSlot(day, form.scheduled_at.slice(11, 16) || "10:00");
    setCalOpen(false);
  };
  const changeSchedule = (v: string) => {
    const day = v.slice(0, 10);
    const sameDay = day === form.scheduled_at.slice(0, 10);
    setSchedNote(null);
    upd({ scheduled_at: v });
    if (day.length === 10 && !sameDay) void autoSlot(day, v.slice(11, 16) || "10:00");
  };
  const applyRecTime = (tm: string) => { setSchedNote(null); const d = form.scheduled_at.slice(0, 10) || new Date().toISOString().slice(0, 10); upd({ scheduled_at: `${d}T${tm}` }); };
  const save = async () => {
    if (!form.title.trim()) { setFormErr(t("กรุณาใส่ชื่อคอนเทนต์", "Please enter a content title")); return; }
    setSaving(true); setFormErr(null);
    try {
      const r = await createContent({
        title: form.title.trim(), campaign_id: form.campaign_id || null, brand_id: form.brand_id || null,
        sku_id: form.product?.id ?? null, parent_sku_id: form.parent?.id ?? null, product_name: form.product?.name ?? form.parent?.name ?? null, post_type: joinPostTypes(form.post_types),
        platforms: form.platforms, status: form.status, scheduled_at: form.scheduled_at || null, note: form.note.trim() || null,
        // สินค้าทุกตัวในโพสต์: ตัวหลัก (ช่อง SKU/Parent) ขึ้นก่อน แล้วตามด้วยสินค้าเพิ่มเติม
        products: [...((form.parent || form.product) ? [{ parent_sku_id: form.parent?.id ?? form.product?.parent_sku_id ?? null, sku_id: form.product?.id ?? null, sku_ids: form.product ? [] : skuIds }] : []), ...extras.map(extraToPayload)],
        // รูปแบบโพสต์เริ่มต้นของแบรนด์ (เอาเฉพาะแพลตฟอร์มที่เลือกไว้จริง)
        // รูปแบบโพสต์: ของแบรนด์ + ที่ preset บังคับ (เช่น story) — เฉพาะแพลตฟอร์มที่เลือกไว้จริง
        platform_formats: Object.fromEntries(Object.entries({ ...(bpFmt[form.brand_id] ?? {}), ...(preset?.platform_formats ?? {}) }).filter(([p]) => form.platforms.includes(p))),
        ...(board?.task ? { task_id: board.task.id } : preset?.linkTask ? { task_id: preset.linkTask.id } : {}),
        ...(board?.caption?.trim() && !preset?.album ? { brief: board.caption.trim(), captions: form.platforms.map((p) => ({ platform: p, caption: board.caption!.trim() })) } : {}),
        ...(preset?.album ? {
          album_id: preset.album.id, album_asset_ids: preset.album.asset_ids,
          // แคปชั่นจากอัลบั้ม: ของแต่ละแพลตฟอร์ม → ไม่มีใช้แคปชั่นกลาง (lib/content-album-captions)
          ...(() => {
            const caps = form.platforms.map((p) => ({ p, d: captionForPlatform(preset.album!.captions ?? {}, preset.album!.caption, p) }))
              .filter((x) => x.d && (x.d.caption || x.d.hashtags))
              .map(({ p, d }) => ({ platform: p, caption: d!.caption, hashtags: d!.hashtags, ...(d!.caption_type ? { caption_type: d!.caption_type } : {}) }));
            return caps.length ? { captions: caps } : {};
          })(),
        } : {}),
      });
      setDirty(false);
      if (r.warning) pushToast("error", r.warning);
      toast.action(t(`สร้างคอนเทนต์ ${r.content_no} แล้ว`, `Content ${r.content_no} created`), t("เปิดในปฏิทิน", "Open in calendar"),
        () => { window.open(`/tasks/content-calendar?content=${r.id}`, "_blank"); });
      onCreated({ id: r.id, content_no: r.content_no, title: form.title.trim(), platforms: form.platforms, scheduled_at: form.scheduled_at || null, cardMode });
    } catch (e) { setFormErr((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title={t("สร้างคอนเทนต์ใหม่", "Create New Content")} size="lg" hasUnsavedChanges={dirty}
      footer={<>
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button onClick={save} disabled={saving} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">{saving ? t("กำลังบันทึก...", "Saving...") : board ? t("สร้าง + วางการ์ด", "Create + place card") : t("สร้าง", "Create")}</button>
      </>}>
      {preset?.linkTask && <div className="mb-3 px-3 py-1.5 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-800"><Icon value="i:link" className="mr-1" />{t("ผูกกับงาน", "Linked to task")}: <span className="font-medium">{preset.linkTask.label}</span></div>}
      {(() => { const w = warn?.({ platforms: form.platforms, scheduled_at: form.scheduled_at }); return w ? <div className="mb-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800"><Icon value="i:alert-triangle" className="mr-1" />{w}</div> : null; })()}
      {formErr && <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700"><Icon value="i:alert-triangle" className="mr-1" />{formErr}</div>}
      {preset?.album && (
        <div className="mb-4 flex items-start gap-2 px-3 py-2 bg-violet-50 border border-violet-200 rounded-lg text-sm text-violet-800">
          <Icon name="library" className="mt-0.5" />
          <span>{t(`จากอัลบั้ม “${preset.album.name}” · แนบ ${preset.album.asset_ids.length} ไฟล์ให้ (ใช้ไฟล์เดิมใน Drive ไม่ก๊อปซ้ำ)${Object.keys(preset.album.captions ?? {}).length ? " · ใส่แคปชั่นตามแพลตฟอร์มให้" : preset.album.caption?.trim() ? " · ใส่แคปชั่นร่างให้ทุกแพลตฟอร์ม" : ""}`,
            `From album “${preset.album.name}” · ${preset.album.asset_ids.length} file(s) attached (same Drive files, no copies)${Object.keys(preset.album.captions ?? {}).length ? " · per-platform captions added" : preset.album.caption?.trim() ? " · draft caption added to every platform" : ""}`)}</span>
        </div>
      )}
      {board && ((board.images?.length ?? 0) > 0 || !!board.caption?.trim()) && (
        <div className="mb-4 flex items-start gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
          <Icon name="image" className="mt-0.5" />
          <span>{[board.images?.length ? t(`แนบรูปจากกระดาน ${board.images.length} รูป`, `${board.images.length} board image(s) attached`) : null, board.caption?.trim() ? t("แคปชั่นร่างจากกระดาน (บรีฟ + ทุกแพลตฟอร์ม)", "Draft caption from the board") : null].filter(Boolean).join(" · ")}</span>
        </div>
      )}
      <ERPFormSection title={t("ข้อมูลคอนเทนต์", "Content Details")} columns={2}>
        {/* ชื่อคอนเทนต์ — ช่องใหญ่/เด่น ให้เห็นชัดว่าต้องกรอกอะไรก่อน */}
        <ERPFormField label={t("ชื่อคอนเทนต์", "Content Title")} required span={2}>
          <ERPInput autoFocus value={form.title} onChange={(e) => upd({ title: e.target.value })} placeholder={t("เช่น โปรโมต Heart Bag สีชมพู 7.7", "e.g. Promote Heart Bag Pink 7.7")}
            className="!h-12 !text-lg font-semibold !border-2 !border-violet-300 focus:!ring-violet-400 placeholder:font-normal placeholder:text-slate-300 shadow-sm" />
        </ERPFormField>
        {/* ประเภทโพสต์ — ปุ่มกดเลือกได้หลายอย่าง (เช่น รูปภาพ + วิดีโอ) */}
        <ERPFormField label={t("ประเภทโพสต์", "Post Type")} span={2} hint={form.post_types.length > 1 ? t(`เลือกไว้ ${form.post_types.length} ประเภท: ${postTypeLabel(joinPostTypes(form.post_types))}`, `${form.post_types.length} selected: ${postTypeLabel(joinPostTypes(form.post_types))}`) : t("กดเลือกได้มากกว่า 1 ประเภท", "Pick one or more")}>
          <div className="flex flex-wrap gap-2">{POST_TYPES.map((p) => { const onSel = form.post_types.includes(p.value); return (
            <button key={p.value} type="button" onClick={() => togglePostType(p.value)} aria-pressed={onSel}
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm font-medium transition-colors ${onSel ? "bg-violet-600 text-white border-violet-600 shadow-sm" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300 hover:bg-violet-50"}`}>
              <span className="text-base leading-none"><Icon value={p.icon} /></span>{postTypeLabel(p.value)}{onSel && <span className="text-[10px] opacity-80">✓</span>}
            </button>
          ); })}</div>
        </ERPFormField>
        <ERPFormField label={t("แบรนด์", "Brand")}><BrandSelect brands={brands} value={form.brand_id} onChange={(v) => pickBrand(v, true)} emptyLabel={t("— ไม่ระบุ —", "— None —")} /></ERPFormField>
        <ERPFormField label="Campaign" hint={board?.campaign ? t("ล็อกตามกระดานแคมเปญนี้", "Locked to this campaign board") : undefined}>
          {board?.campaign
            ? <ERPInput value={board.campaign.name} disabled readOnly />
            : <ERPSelect value={form.campaign_id} options={[{ value: "", label: t("— ไม่ระบุ —", "— None —") }, ...campaigns.map((c) => ({ value: c.id, label: c.name }))]} onChange={(e) => upd({ campaign_id: e.target.value })} />}
        </ERPFormField>
        <ERPFormField label={t("ตั้งเวลาโพสต์", "Schedule Post")} span={2}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1"><ERPDateTime24 value={form.scheduled_at} onChange={changeSchedule} /></div>
            <button type="button" onClick={() => setCalOpen(true)} className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-violet-200 text-sm text-violet-700 hover:bg-violet-50 shrink-0"><Icon name="calendar" />{t("เลือกจากปฏิทิน", "Pick from calendar")}</button>
          </div>
          {!form.scheduled_at && <p className="mt-1 text-[11px] text-slate-400">{t("ไม่ใส่วัน = อยู่ในกล่อง “ยังไม่ตั้งวัน” ของปฏิทินคอนเทนต์", "No date = goes to “Unscheduled” in the content calendar")}</p>}
          <PostSlotRow value={form.scheduled_at} rec={recTimes} onPick={applyRecTime} autoNote={schedNote} />
        </ERPFormField>
        {/* สินค้า: SKU สีเดียว | Parent SKU ทุกสี (กฎเดียวกับ drawer) */}
        <ERPFormField label={t("สินค้า SKU (สีเดียว)", "SKU (single color)")} hint={t("เลือก SKU แล้วระบบเติม Parent + แบรนด์ให้", "Picking a SKU fills Parent + brand")}><SkuPicker value={form.product} onChange={pickSku} /></ERPFormField>
        <ERPFormField label={t("Parent SKU (ทุกสี)", "Parent SKU (all colors)")} hint={form.parent && children.length > 0 ? t("กดเลือกสีด้านล่างได้หลายสี หรือปล่อยว่าง = ใช้ทุกสี", "Pick colors below, or leave = all colors") : undefined}><ParentSkuPicker value={form.parent} onChange={pickParent} /></ERPFormField>
        {form.parent && children.length > 0 && (
          <div className="col-span-2 -mt-2">
            <div className="text-[11px] text-slate-400 mb-1">{t("SKU ลูกของ", "Child SKUs of")} <span className="font-mono">{form.parent.code}</span> · {t("กดเลือกได้หลายสี", "tap to pick colors")}{!form.product && skuIds.length > 0 && <span className="ml-1 text-violet-600 font-medium">{t(`เลือก ${skuIds.length} สี`, `${skuIds.length} selected`)}</span>}</div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5">
              <button type="button" onClick={() => pickChild(null)} className={`h-7 px-2.5 rounded-full border text-[11px] font-medium ${!form.product && !skuIds.length ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}><Icon value="i:palette" className="mr-1" />{t("ทุกสี", "All colors")} ({children.length})</button>
              {children.map((c) => { const on = form.product?.id === c.id || skuIds.includes(c.id); const col = c.color_th ?? c.color_en; const parentCode = form.parent?.code ?? ""; return (
                <button key={c.id} type="button" title={c.code} onClick={() => pickChild(c)}
                  className={`h-7 px-2.5 rounded-full border text-[11px] ${on ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}>
                  {col || c.code}{col && <span className={`ml-1 font-mono ${on ? "text-violet-200" : "text-slate-400"}`}>{c.code.replace(`${parentCode}-`, "")}</span>}
                </button>
              ); })}
            </div>
          </div>
        )}
        {/* สินค้าเพิ่มเติม — โปรโมทหลายตัวในโพสต์เดียว (⭐ สลับขึ้นเป็นตัวหลักได้) */}
        <div className="col-span-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-3 py-2">
          <ExtraProductsEditor items={extras} onChange={(xs) => { setExtras(xs); setDirty(true); }} onMakePrimary={(form.parent || form.product) ? makePrimary : undefined}
            excludeParentIds={[form.parent?.id, form.product?.parent_sku_id]} onDuplicate={() => pushToast("info", t("สินค้านี้อยู่ในโพสต์แล้ว", "Already in this post"))}
            hint={t("ตัวหลัก = ช่อง SKU/Parent ด้านบน (ใช้สี/ราคา/ลิงก์ในแคปชั่น) · มีหลายตัว → แคปชั่นจะแยกสี/ราคา/ลิงก์เป็นบรรทัดต่อสินค้า", "Primary = SKU/Parent above · with several products, captions list colors/prices/links per product")} />
        </div>
        <ERPFormField label={t("แพลตฟอร์ม", "Platforms")} span={2}>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] text-slate-400">
              {form.brand_id && Array.isArray(bpMap[form.brand_id])
                ? t(`ติ๊กตามที่ตั้งไว้ของแบรนด์นี้ (${bpMap[form.brand_id].length} แพลตฟอร์ม) — แก้ได้`, `Auto-selected from this brand (${bpMap[form.brand_id].length}) — editable`)
                : t("แบรนด์นี้ยังไม่ได้ตั้งว่าลงที่ไหน", "No default platforms for this brand yet")}
            </span>
            <button type="button" onClick={() => setBpOpen(true)} className="text-[11px] font-medium text-violet-700 hover:underline shrink-0"><Icon value="i:settings" className="mr-1" />{t("ตั้งค่าต่อแบรนด์", "Set per brand")}</button>
          </div>
          <div className="flex flex-wrap gap-1.5">{platforms.map((p) => { const onSel = form.platforms.includes(p.value); const skip = brandSkips(p.value); return (
            <button key={p.value} type="button" onClick={() => togglePlatform(p.value)} title={skip ? t("แบรนด์นี้ตั้งไว้ว่าไม่ลงที่นี่", "This brand skips this platform") : undefined}
              className={`px-2.5 py-1 rounded-full text-xs border ${onSel ? "bg-violet-600 text-white border-violet-600" : skip ? "bg-rose-50 text-rose-400 border-rose-200" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"}`}>{p.label}</button>
          ); })}</div>
        </ERPFormField>
        <ERPFormField label={t("โน้ต/บรีฟ", "Note/Brief")} span={2}><ERPTextarea value={form.note} rows={2} onChange={(e) => upd({ note: e.target.value })} /></ERPFormField>
        {board?.cardModes && (
          <ERPFormField label={t("แบบการ์ดบนกระดาน", "Card style on the board")} span={2} hint={cardMode === "per_platform" ? t("วาง 1 การ์ด/แพลตฟอร์ม · ทุกใบผูกคอนเทนต์เดียวกัน", "One card per platform · all linked to the same content") : undefined}>
            <div className="flex gap-1.5">
              {([["combined", t("การ์ดรวม", "Combined")], ["per_platform", t("แยกรายแพลตฟอร์ม", "Per platform")]] as const).map(([v, lbl]) => (
                <button key={v} type="button" onClick={() => setCardMode(v)} className={`px-2.5 py-1 rounded-full text-xs border ${cardMode === v ? "bg-amber-600 text-white border-amber-600" : "bg-white text-slate-600 border-slate-200"}`}>{lbl}</button>
              ))}
            </div>
          </ERPFormField>
        )}
      </ERPFormSection>
      <ContentDatePickModal open={calOpen} brandId={form.brand_id || null} selectedDay={form.scheduled_at || null} onPick={pickCalDay} onClose={() => setCalOpen(false)} />
      {bpOpen && <BrandPlatformsModal brands={brands} initial={bpMap} onClose={() => setBpOpen(false)} onSaved={(m, f) => { setBpMap(m); setBpFmt(f); setBpOpen(false); if (form.brand_id && m[form.brand_id]) upd({ platforms: [...m[form.brand_id]] }); }} initialFormats={bpFmt} pushToast={pushToast} />}
    </ERPModal>
  );
}
