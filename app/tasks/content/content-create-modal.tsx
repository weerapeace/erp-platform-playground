"use client";

// ============================================================
// ContentCreateModal (ของกลาง) — ป๊อปเดียวสำหรับ "เพิ่มแผน" และ "สร้างคอนเทนต์" (เจ้าของเลือกแบบ A + ข้อเสนอ 1-5 · 2027-01-02)
//   ท้ายป๊อปมี 2 ปุ่ม: เก็บเป็นแผน (การ์ดเส้นประ · Ctrl+S) · สร้างของจริง
//   แก้แผนเดิม = ป๊อปเดียวกันนี้ (prop item · ส่งเฉพาะช่องที่เปลี่ยน) — หน้า "ข้อมูลแผน" แบบอ่านอยู่ที่ content-calendar/plan-cards/plan-modal
//   ลำดับ: วันที่+เวลา (เวลาแนะนำเหนือช่อง) · โลโก้แบรนด์ → สินค้า+สี → ชื่อ (ตั้งให้เอง) → ชุดประเภท+ช่องทาง → รูปจริง | อ้างอิง → บรีฟ
//     → เพิ่มเติม (พับไว้ · จำต่อคน): ประเภทงาน · คนทำ · วันส่ง · แคมเปญ
//   ใช้ที่: ปฏิทินคอนเทนต์ · หน้าคอนเทนต์ · แดชบอร์ด · งาน · อัลบั้ม · กระดาน · วิดีโอโปรโมท (เติมค่าผ่าน preset)
//   กติกา: lib/content-create-form · คู่มือ: docs/marketing-content-plan.md
// ============================================================

import { useEffect, useMemo, useRef, useState } from "react";
import { captionForPlatform, type AlbumCaptionDrafts } from "@/lib/content-album-captions";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { ERPSelect, ERPTime24 } from "@/components/form";
import { RichTextEditor } from "@/components/rich-text";
import { DateInput } from "@/components/date-input";
import { SaveButton } from "@/components/save-button";
import type { ParentSkuPickerValue } from "@/components/pickers";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { BrandLogoPicker } from "@/components/brand-logo-picker";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useUserPref } from "@/lib/use-user-pref";
import { todayBangkok } from "@/lib/date";
import { noteToHtml, isEmptyNote } from "@/lib/rich-note";
import { splitPostTypes } from "@/lib/creative-tasks";
import { MAX_PLAN_REF_IMAGES, refNotesFor, type RefSet } from "@/lib/content-plan-refs";
import { autoPlanTitle, fallbackPlanTitle, matchPreset, type PlanPreset } from "@/lib/content-plan-presets";
import { JOB_TYPE_NEW_IN, findJobType, jobTypeName } from "@/lib/content-job-types";
import { diffMedia, mediaFromAttachments, type RealMedia } from "@/lib/content-real-media";
import { changedFields, fitBrandPlatforms, missingForReal, type MissingForReal } from "@/lib/content-create-form";
import { useCreativeOptions } from "../use-options";
import { BrandPlatformsModal, getBrandPlatforms, type BrandPlatformMap, type BrandFormatMap } from "./brand-platforms-modal";
import { ExtraProductsEditor, extraToPayload, extrasFromDetail, type ExtraProduct } from "./content-products-editor";
import { ContentDatePickModal } from "./content-date-pick";
import { PostSlotField } from "./post-slot-row";
import { RefBox } from "./ref-box";
import { RealMediaBox } from "./real-media-box";
import { saveRealMedia } from "./save-real-media";
import { AutoTitle } from "./auto-title";
import { JOB_TOP, JobTypePicker, ManageJobTypesModal, useJobTypes, useJobUsage } from "../content-calendar/plan-cards/job-types";
import { PresetCards, PresetEditModal, ManagePresetsModal, TypePlatformChips, usePlanPresets } from "../content-calendar/plan-cards/plan-presets";
import type { TargetRow } from "../content-calendar/plan-cards/use-plan-targets";
import {
  createContent, updateContent, listContentAttachments, getRecommendedTimes, suggestPostSlot, newInParentIds, postTypeLabel, joinPostTypes, resolveBrandFromProduct,
  type BrandOption, type ContentItem, type RecommendedTimes,
} from "../data";

type CampaignOpt = { id: string; name: string };
type Form = {
  jobType: string | null; title: string; brand_id: string; campaign_id: string; post_types: string[]; platforms: string[];
  date: string; time: string; items: ExtraProduct[]; brief: string; refs: RefSet; assignee: UserPickerValue | null; due: string;
};
const LAST_PRESET_PREF = "content_plan_last_preset";
const MORE_PREF = "content_create_more_open";
const parseStr = (v: unknown) => (typeof v === "string" ? v : null);
const parseBool = (v: unknown) => (typeof v === "boolean" ? v : null);

export type ContentCreatePreset = {
  title?: string; platforms?: string[]; platform_formats?: Record<string, string>; post_types?: string[];
  /** สร้างจากอัลบั้ม Contents (คลังไฟล์) — โพสต์ผูกอัลบั้ม + แนบไฟล์ที่เลือก (ชี้ไฟล์เดิมใน Drive) + แคปชั่นร่างลงทุกแพลตฟอร์ม */
  album?: { id: string; name: string; asset_ids: string[]; caption?: string | null; captions?: AlbumCaptionDrafts };
  /** สินค้าหลัก (Parent SKU) ตั้งต้น — เช่น สินค้าที่แท็กไว้ในอัลบั้ม */
  parent?: ParentSkuPickerValue;
  /** สร้างจากกล่องคอนเทนต์ในงาน → ผูกงานนี้ (ไม่ใช่กระดาน) */
  linkTask?: { id: string; label: string };
  /** บรีฟตั้งต้น (ข้อความ) · รูปอ้างอิงตั้งต้น (r2 key) — เช่น จากกระดานบรีฟของงาน */
  brief?: string; ref_keys?: string[];
  /** โชว์ช่องวันส่งงาน (มอบงานจากลิ้นชักงาน) + เปิดส่วนเพิ่มเติมให้เลย */
  showDue?: boolean;
  /** สร้างจากกระดาน (แคมเปญ / บรีฟของงาน) */
  board?: {
    campaign?: { id: string; name: string } | null;      // กระดานแคมเปญ → ล็อกแคมเปญ
    task?: { id: string; brand_id: string | null } | null; // กระดานบรีฟของงาน → ผูกงาน + แบรนด์ของงาน
    images?: string[];                                    // รูปที่เลือกบนกระดาน (ผู้เรียกแนบหลังสร้าง) — แค่โชว์จำนวน
    caption?: string;                                     // แคปชั่นร่างจากกระดาน → บรีฟ + แคปชั่นทุกแพลตฟอร์ม
    cardModes?: boolean;                                  // โชว์ตัวเลือก การ์ดรวม / แยกรายแพลตฟอร์ม
  };
};
/** plan = เก็บเป็นแผน (ยังไม่ใช่โพสต์จริง) — ผู้เรียกที่จะตั้งคิวโพสต์ต่อ ต้องเช็กช่องนี้ก่อน */
export type ContentCreatedResult = { id: string; content_no: string; title: string; platforms: string[]; scheduled_at: string | null; cardMode: "combined" | "per_platform"; plan: boolean };

const productOf = (p: ParentSkuPickerValue): ExtraProduct => ({ key: `n-${p.id}`, parent: p, sku: null, skuIds: [], children: [], childrenLoaded: false, links: [] });
/** สินค้าของแผนเดิม — ตารางสินค้าหลายตัวก่อน (ตัวหลักขึ้นต้น · คงสีที่เลือก) · ไม่มี = ตัวหลัก parent_sku_id */
const itemsOf = (c: ContentItem): ExtraProduct[] => {
  const rows = [...(c.products ?? [])].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary));
  if (rows.length) return extrasFromDetail(rows.map((r) => ({ ...r, is_primary: false })));
  return c.parent_sku_id ? [productOf({ id: c.parent_sku_id, code: c.parent_sku_code ?? "", name: c.parent_sku_name ?? "", image_url: c.parent_sku_image_url ?? null })] : [];
};
const fromItem = (c: ContentItem): Form => {
  const a = c.assignees?.[0] ?? (c.assignee_id ? { id: c.assignee_id, name: c.assignee_label ?? "" } : null);
  return {
    jobType: c.job_type ?? null, title: c.title ?? "", brand_id: c.brand_id ?? "", campaign_id: c.campaign_id ?? "", post_types: splitPostTypes(c.post_type), platforms: c.platforms ?? [],
    date: c.scheduled_at?.slice(0, 10) ?? "", time: c.scheduled_at?.slice(11, 16) || "10:00", items: itemsOf(c), brief: noteToHtml(c.brief),
    refs: { images: c.ref_image_keys ?? [], links: c.ref_links ?? [], notes: c.ref_notes ?? {} },
    assignee: a ? ({ id: a.id, code: null, name: a.name } as UserPickerValue) : null, due: c.due_date ?? "",
  };
};
const blankForm = (brandId: string | null | undefined, date: string | null | undefined, p: ContentCreatePreset | null): Form => ({
  jobType: null, title: p?.title ?? "", brand_id: brandId || p?.board?.task?.brand_id || "", campaign_id: p?.board?.campaign?.id ?? "", post_types: p?.post_types ?? [], platforms: p?.platforms ?? [],
  date: date?.slice(0, 10) ?? "", time: date?.slice(11, 16) || "10:00", items: p?.parent ? [productOf(p.parent)] : [], brief: noteToHtml(p?.brief?.trim() || p?.board?.caption?.trim() || ""),
  refs: { images: (p?.ref_keys ?? []).slice(0, MAX_PLAN_REF_IMAGES), links: [], notes: {} }, assignee: null, due: "",
});

export function ContentCreateModal({ open, onClose, onCreated, brands, campaigns, defaultBrandId, defaultDate, preset = null, pushToast, warn, item = null, targets, onDelete, quiet = false }: {
  /** เตือนก่อนสร้าง (ยังสร้างได้) เช่น งานนี้มีโพสต์ช่องทางเดียวกันวันเดียวกันแล้ว — คืนข้อความ หรือ null */
  warn?: (f: { platforms: string[]; scheduled_at: string }) => string | null;
  preset?: ContentCreatePreset | null;   // เติมค่าตั้งต้น (เช่น ปฏิทินโหมด Story: ชื่อ + IG/FB + รูปแบบ story)
  open: boolean;
  onClose: () => void;
  /** บันทึกแล้ว (สร้างใหม่ หรือแก้แผน) */
  onCreated: (r: ContentCreatedResult) => void;
  brands: BrandOption[];
  campaigns: CampaignOpt[];
  defaultBrandId?: string | null;   // เติมแบรนด์ให้ (เช่น แท็บแบรนด์ที่เลือกในปฏิทิน)
  defaultDate?: string | null;       // เติมวันตั้งโพสต์ให้ (YYYY-MM-DD = เติมเวลาว่างแนะนำให้ · YYYY-MM-DDTHH:mm = ใช้เวลานี้)
  pushToast: (type: "success" | "error" | "info", m: string) => void;
  /** แก้แผนเดิม */
  item?: ContentItem | null;
  /** เป้าเดือนของแบรนด์ (ปฏิทินส่งมา) */
  targets?: (brandId: string, ym: string) => TargetRow[];
  /** แก้แผน: ปุ่มลบ */
  onDelete?: (id: string) => void;
  /** ผู้เรียกแจ้งผลเอง (เช่น มีปุ่มย้อนกลับของตัวเอง) */
  quiet?: boolean;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const { platforms } = useCreativeOptions();
  // platforms เป็นรายการใหม่ทุกครั้งที่วาด → ยึดจากข้อความ ไม่งั้น effect เลือกชุดด้านล่างวนไม่จบ
  const enabledKey = platforms.map((p) => p.value).join("|");
  const enabled = useMemo(() => (enabledKey ? enabledKey.split("|") : []), [enabledKey]);
  const { all: jobTypesAll, active: jobTypes, loading: jobTypesLoading } = useJobTypes();
  const [jobUsage, countJob] = useJobUsage();
  const { active: presets, loading: presetsLoading } = usePlanPresets();
  const [lastPreset, setLastPreset] = useUserPref<string>(LAST_PRESET_PREF, "", parseStr);
  const [moreOpen, setMoreOpen] = useUserPref<boolean>(MORE_PREF, false, parseBool);
  const board = preset?.board ?? null;
  const showDue = !!preset?.showDue || !!item?.due_date;

  const [f, setF] = useState<Form>(() => (item ? fromItem(item) : blankForm(defaultBrandId, defaultDate, preset)));
  const [orig, setOrig] = useState<Form>(f);
  const [touched, setTouched] = useState(false);   // สร้างใหม่: ผู้ใช้กรอกอะไรแล้ว (ค่าที่ระบบเติมเองไม่นับ)
  const [titleAuto, setTitleAuto] = useState(true);
  const [timeTouched, setTimeTouched] = useState(false);
  const [presetSel, setPresetSel] = useState<string | null>(null);   // id ชุด · "custom" · null = ยังไม่เลือก
  const [notifyOn, setNotifyOn] = useState(true);
  const [cardMode, setCardMode] = useState<"combined" | "per_platform">("combined");
  const [saving, setSaving] = useState<"plan" | "real" | null>(null);
  const [forceMore, setForceMore] = useState(false);
  const [sub, setSub] = useState<"jobs" | "presets" | "savePreset" | "brand" | "date" | null>(null);
  const channelsPicked = useRef(false);   // ผู้ใช้เลือกชุด/ช่องทางเองแล้ว → ค่าที่โหลดมาทีหลังไม่ทับ
  const brandTouched = useRef(false);
  const presetInit = useRef(false);

  const upd = (p: Partial<Form>) => { setF((x) => ({ ...x, ...p })); setTouched(true); };

  // เปิดใหม่ทุกครั้ง → เริ่มจากค่าตั้งต้น
  useEffect(() => {
    if (!open) return;
    const v = item ? fromItem(item) : blankForm(defaultBrandId, defaultDate, preset);
    setF(v); setOrig(v); setTouched(false); setTitleAuto(!item && !preset?.title?.trim()); setTimeTouched(item ? !!item.scheduled_at : !!defaultDate?.includes("T"));
    setPresetSel(null); setNotifyOn(true); setCardMode("combined"); setForceMore(!!preset?.showDue); setSub(null);
    channelsPicked.current = false; presetInit.current = false; brandTouched.current = !!v.brand_id;
  }, [open, item, defaultBrandId, defaultDate, preset]);

  // 🖼 รูปจริง = ไฟล์แนบของโพสต์ · แผนเดิมโหลดมาก่อน (mediaOrig null = ยังไม่รู้ของเดิม → ไม่แตะตอนบันทึก)
  const [media, setMedia] = useState<RealMedia[]>([]);
  const [mediaOrig, setMediaOrig] = useState<RealMedia[] | null>([]);
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [mediaTry, setMediaTry] = useState(0);
  const itemRef = useRef(item); itemRef.current = item;
  useEffect(() => {
    if (!open) return;
    const it = itemRef.current;
    setMedia([]); setMediaErr(null); setMediaOrig(it ? null : []);
    if (!it) return;
    let alive = true;
    listContentAttachments(it.id).then((a) => { if (!alive) return; const m = mediaFromAttachments(a, it.platform_images?._order); setMedia(m); setMediaOrig(m); })
      .catch((e) => { if (alive) setMediaErr((e as Error).message); });
    return () => { alive = false; };
  }, [open, item?.id, preset, mediaTry]);
  const mediaDirty = !!mediaOrig && diffMedia(mediaOrig, media).changed;

  // แบรนด์ไหนลงแพลตฟอร์มไหน + รูปแบบโพสต์เริ่มต้น
  const [bpMap, setBpMap] = useState<BrandPlatformMap>({});
  const [bpFmt, setBpFmt] = useState<BrandFormatMap>({});
  useEffect(() => { getBrandPlatforms().then((r) => { setBpMap(r.map); setBpFmt(r.formats); }).catch(() => {}); }, []);
  const allowOf = (brandId: string): string[] | undefined => (brandId ? bpMap[brandId] : undefined);

  // ชุดประเภท+ช่องทางตอนเปิด: แก้ = ชุดที่ตรงกับค่าจริง · ใหม่ = ชุดที่ใช้ล่าสุด (ตัดช่องทางที่แบรนด์ไม่ลง) · ผู้เรียกกำหนดมา = กำหนดเอง
  const forced = !!(preset?.platforms?.length || preset?.post_types?.length);
  useEffect(() => {
    if (!open || presetsLoading || channelsPicked.current) return;
    if (item) {
      if (presetInit.current) return;
      presetInit.current = true;
      const v = fromItem(item), m = matchPreset(presets, v.post_types, v.platforms, enabled);
      setPresetSel(m ? m.id : v.post_types.length || v.platforms.length ? "custom" : null);
      return;
    }
    if (forced) { setPresetSel("custom"); if (!preset?.platforms?.length) setF((x) => ({ ...x, platforms: fitBrandPlatforms([], bpMap[x.brand_id]) })); return; }
    const last = lastPreset === "custom" ? null : presets.find((p) => p.id === lastPreset);
    setPresetSel(last ? last.id : lastPreset === "custom" ? "custom" : null);
    setF((x) => ({ ...x, platforms: fitBrandPlatforms((last?.platforms ?? []).filter((c) => enabled.includes(c)), bpMap[x.brand_id]), post_types: last?.post_types ?? [], ...(last?.job_type && !x.jobType ? { jobType: last.job_type } : {}) }));
  }, [open, presetsLoading, presets, item, lastPreset, enabled, forced, bpMap, preset]);

  const curPreset = presetSel && presetSel !== "custom" ? presets.find((p) => p.id === presetSel) ?? null : null;
  const showChips = presetSel === "custom" || (!curPreset && (f.platforms.length > 0 || f.post_types.length > 0));
  const pickPreset = (p: PlanPreset | "custom") => {
    channelsPicked.current = true;
    if (p === "custom") { setPresetSel("custom"); setLastPreset("custom"); return; }
    setPresetSel(p.id); setLastPreset(p.id);
    upd({ post_types: p.post_types, platforms: fitBrandPlatforms(p.platforms.filter((x) => enabled.includes(x)), allowOf(f.brand_id)), ...(p.job_type ? { jobType: p.job_type } : {}) });
  };
  // เลือกแบรนด์ → ช่องทางตามที่แบรนด์ตั้งไว้ (แก้แผนเดิม = ไม่ยุ่งกับช่องทางที่เลือกไว้ แค่เตือน)
  const pickBrand = (brandId: string, byUser: boolean) => {
    if (byUser) { brandTouched.current = true; setTouched(true); }
    setF((x) => ({ ...x, brand_id: brandId, ...(item ? {} : { platforms: fitBrandPlatforms(curPreset ? curPreset.platforms.filter((c) => enabled.includes(c)) : x.platforms, allowOf(brandId)) }) }));
  };
  const allow = allowOf(f.brand_id);
  const skipped = Array.isArray(allow) ? f.platforms.filter((p) => !allow.includes(p)) : [];
  const platLabel = (c: string) => platforms.find((p) => p.value === c)?.label ?? c;
  const platIcon = (c: string) => <span key={c} title={platLabel(c)} aria-label={platLabel(c)} className="inline-flex"><PlatformIcon code={c} iconKey={platforms.find((p) => p.value === c)?.icon_key ?? null} size={14} /></span>;

  // เลือกสินค้าแล้วยังไม่มีแบรนด์ → เดาแบรนด์จากสินค้าตัวหลัก
  const first = f.items[0] ?? null;
  const firstParent = first?.parent?.id ?? null, firstSku = first?.sku?.id ?? null;
  const pickBrandRef = useRef(pickBrand); pickBrandRef.current = pickBrand;
  useEffect(() => {
    if (!open || item || brandTouched.current || f.brand_id || (!firstParent && !firstSku)) return;
    let live = true;
    resolveBrandFromProduct({ parentSkuId: firstParent, skuId: firstSku }).then((bid) => { if (live && bid && !brandTouched.current) pickBrandRef.current(bid, false); }).catch(() => {});
    return () => { live = false; };
  }, [open, item, firstParent, firstSku, f.brand_id]);

  // เพิ่มรุ่นที่ติดป้าย NEW IN และยังไม่ได้เลือกประเภทงาน → ติ๊ก "สินค้าใหม่" ให้เอง
  const changeItems = (next: ExtraProduct[]) => {
    const old = new Set(f.items.map((x) => x.key)), added = next.filter((x) => !old.has(x.key) && x.parent);
    setF((x) => ({ ...x, items: next }));
    if (added.length || next.length !== f.items.length || JSON.stringify(next.map(extraToPayload)) !== JSON.stringify(f.items.map(extraToPayload))) setTouched(true);
    if (f.jobType || !added.length || !jobTypes.some((x) => x.id === JOB_TYPE_NEW_IN)) return;
    void newInParentIds(added.map((x) => x.parent!.id)).then((ids) => {
      if (!ids.length) return;
      setF((x) => (x.jobType ? x : { ...x, jobType: JOB_TYPE_NEW_IN }));
      toast.info(t("รุ่นนี้ติดป้าย NEW IN ตั้งประเภทงานเป็น \"สินค้าใหม่\" ให้แล้ว", "This model is tagged NEW IN. Job type set to \"New in\"."));
    }).catch(() => {});
  };

  // ⏰ เวลา = ของชุด (ถ้าตั้งไว้) · ไม่งั้นเวลาแนะนำแรกที่ยังว่างของวันนั้น (นับทุกแบรนด์) — ผู้ใช้แก้เวลาเองแล้วไม่ทับ
  const [rec, setRec] = useState<RecommendedTimes | null>(null);
  useEffect(() => { if (open && !rec) void getRecommendedTimes().catch(() => ({} as RecommendedTimes)).then(setRec); }, [open, rec]);
  const presetTime = curPreset?.time ?? null;
  useEffect(() => {
    if (!open || timeTouched || !f.date || (!presetTime && !rec)) return;
    let off = false;
    const day = f.date;
    const apply = (time: string) => setF((x) => (x.date === day ? { ...x, time } : x));
    if (presetTime) { apply(presetTime); return; }
    void suggestPostSlot(day, rec ?? {}, { excludeId: item?.id ?? null, kind: "post", fallback: "10:00" }).then((s) => { if (!off && s.time) apply(s.time); }).catch(() => {});
    return () => { off = true; };
  }, [open, timeTouched, f.date, item?.id, presetTime, rec]);
  const scheduled = f.date ? `${f.date}T${f.time || "10:00"}` : "";

  // ✏️ ชื่ออัตโนมัติ = ประเภทงาน + สินค้า · ไม่มี = ชื่องานที่ผูก · ไม่มีอีก = ประเภทโพสต์ + วันที่
  const L = lang === "en" ? "en" : "th";
  const curJob = findJobType(jobTypesAll, f.jobType);
  const autoTitle = autoPlanTitle(curJob ? jobTypeName(curJob) : "", f.items.map((e) => ({ code: e.sku?.code ?? e.parent?.code ?? "", name: e.sku?.name ?? e.parent?.name ?? "" })), L)
    || preset?.linkTask?.label || fallbackPlanTitle(f.post_types[0] ? postTypeLabel(f.post_types[0]) : "", f.date, L);
  const title = titleAuto ? autoTitle : f.title;

  const fieldsOf = (x: Form, ttl: string): Record<string, unknown> => {
    const p = x.items[0];
    return {
      job_type: x.jobType, title: ttl.trim() || autoTitle, brand_id: x.brand_id || null, campaign_id: x.campaign_id || null, post_type: joinPostTypes(x.post_types), platforms: x.platforms,
      scheduled_at: x.date ? `${x.date}T${x.time || "10:00"}` : null,
      sku_id: p?.sku?.id ?? null, parent_sku_id: p?.parent?.id ?? null, product_name: p?.sku?.name ?? p?.parent?.name ?? null, products: x.items.map(extraToPayload),
      brief: isEmptyNote(x.brief) ? null : x.brief, ref_image_keys: x.refs.images, ref_links: x.refs.links, ref_notes: refNotesFor(x.refs),
      assignee_ids: x.assignee ? [x.assignee.id] : [], ...(showDue ? { due_date: x.due || null } : {}),
    };
  };
  const changes = item ? changedFields(fieldsOf(f, title), fieldsOf(orig, orig.title)) : {};
  const dirty = item ? Object.keys(changes).length > 0 || mediaDirty : touched || media.length > 0;

  const mediaCount = media.length + (preset?.album?.asset_ids.length ?? 0) + (board?.images?.length ?? 0);
  const missing = mediaErr || !mediaOrig ? [] : missingForReal({ mediaCount, platforms: f.platforms, post_types: f.post_types, brand_id: f.brand_id, date: f.date });
  const missLabel: Record<MissingForReal, string> = { media: t("รูปจริง", "final images"), platforms: t("ช่องทาง", "channels"), post_types: t("ประเภทโพสต์", "post type"), brand: t("แบรนด์", "brand"), date: t("วันที่", "date") };
  const newAssignee = !!f.assignee && f.assignee.id !== (item ? orig.assignee?.id : undefined);

  const save = async (real: boolean) => {
    if (saving) return;
    setSaving(real ? "real" : "plan");
    try {
      let id = item?.id ?? "", no = item?.content_no ?? "";
      const finalTitle = title.trim() || autoTitle;
      const notify = notifyOn && newAssignee ? { notify_assignees: true } : {};
      if (item) await updateContent(item.id, { ...changes, ...notify, plan_state: real ? null : "plan" });
      else {
        const album = preset?.album;
        const caps = album
          ? f.platforms.flatMap((p) => { const d = captionForPlatform(album.captions ?? {}, album.caption, p); return d && (d.caption || d.hashtags) ? [{ platform: p, caption: d.caption, hashtags: d.hashtags, ...(d.caption_type ? { caption_type: d.caption_type } : {}) }] : []; })
          : board?.caption?.trim() ? f.platforms.map((p) => ({ platform: p, caption: board.caption!.trim() })) : [];
        const taskId = board?.task?.id ?? preset?.linkTask?.id;
        const r = await createContent({
          ...fieldsOf(f, title), ...notify, status: "draft", plan_state: real ? null : "plan",
          // รูปแบบโพสต์: ของแบรนด์ + ที่ผู้เรียกบังคับ (เช่น story) — เฉพาะแพลตฟอร์มที่เลือกไว้จริง
          platform_formats: Object.fromEntries(Object.entries({ ...(bpFmt[f.brand_id] ?? {}), ...(preset?.platform_formats ?? {}) }).filter(([p]) => f.platforms.includes(p))),
          ...(taskId ? { task_id: taskId } : {}), ...(caps.length ? { captions: caps } : {}), ...(album ? { album_id: album.id, album_asset_ids: album.asset_ids } : {}),
        });
        id = r.id; no = r.content_no;
        if (r.warning) toast.error(r.warning);
      }
      if (mediaDirty) {
        try { await saveRealMedia(id, mediaOrig ?? [], media, item?.platform_images); }
        catch (e) { toast.error(t(`บันทึก ${no} แล้ว แต่ใส่รูปจริงไม่ครบ เปิดแล้วตรวจรูปอีกครั้ง (`, `${no} was saved, but some images weren't. Open it and check (`) + `${(e as Error).message})`); }
      }
      if (f.jobType && (!item || f.jobType !== orig.jobType)) countJob(f.jobType);
      if (!quiet) toast.action(real ? t(`สร้างคอนเทนต์ ${no} แล้ว`, `Content ${no} created`) : t(`เก็บเป็นแผน ${no} แล้ว`, `Plan ${no} saved`), t("เปิดในปฏิทิน", "Open in calendar"),
        () => { window.open(`/tasks/content-calendar?content=${id}`, "_blank"); });
      onCreated({ id, content_no: no, title: finalTitle, platforms: f.platforms, scheduled_at: scheduled || null, cardMode, plan: !real });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(null); }
  };
  const cancel = async () => {
    if (dirty && !(await askConfirm({ title: t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?"), variant: "danger" }))) return;
    onClose();
  };

  const hints = useMemo(() => (targets && f.brand_id ? targets(f.brand_id, (f.date || todayBangkok()).slice(0, 7)) : [])
    .filter((r) => !f.post_types.length || !r.target.post_type || f.post_types.includes(r.target.post_type)).slice(0, 4), [targets, f.brand_id, f.post_types, f.date]);
  const productCode = first?.parent?.code || first?.sku?.code || null;   // คลังรูปเปิดมาค้นรุ่นนี้
  const isStory = f.post_types.length > 0 && f.post_types.every((x) => x === "story");
  const campaignOpts = f.campaign_id && !campaigns.some((c) => c.id === f.campaign_id) ? [...campaigns, { id: f.campaign_id, name: item?.campaign_label ?? board?.campaign?.name ?? "" }] : campaigns;
  const filled = [f.jobType, f.assignee, showDue && f.due, f.campaign_id].filter(Boolean).length;
  const showMore = moreOpen || forceMore;
  const warnText = warn?.({ platforms: f.platforms, scheduled_at: scheduled });
  const label = "text-xs font-medium text-slate-600";
  const note = "mb-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs";
  const linkBtn = "text-[11px] text-violet-700 hover:underline";

  return (
    <ERPModal open={open} onClose={onClose} title={item ? t("แก้แผน", "Edit plan") : t("สร้างคอนเทนต์", "Create content")} size="lg" hasUnsavedChanges={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {missing.length > 0 && <p className="w-full text-[11px] text-amber-700"><Icon value="i:alert-triangle" size={12} className="mr-1" />{t("ถ้าจะสร้างของจริง ยังขาด: ", "Still missing for a real post: ")}{missing.map((m) => missLabel[m]).join(" · ")}<span className="text-slate-500">{t(" (สร้างได้ ใส่ทีหลังได้)", " (you can still create it and add these later)")}</span></p>}
          {item && onDelete && <button type="button" onClick={() => onDelete(item.id)} title={t("ลบแผน", "Delete plan")} aria-label={t("ลบแผน", "Delete plan")} className="h-9 rounded-lg border border-rose-200 px-3 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" /><span className="ml-1 hidden sm:inline">{t("ลบแผน", "Delete plan")}</span></button>}
          <span className="flex-1" />
          <button type="button" onClick={() => void cancel()} className="hidden h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 sm:block">{t("ยกเลิก", "Cancel")}</button>
          <SaveButton onSave={() => save(false)} saving={saving === "plan"} disabled={saving === "real"} noIcon variant="subtle" className="border-dashed !border-violet-400 !text-violet-700 hover:!bg-violet-50"
            title={t("การ์ดเส้นประในปฏิทิน เปลี่ยนเป็นของจริงทีหลังได้", "A dashed card on the calendar. Turn it into a real post later.")}
            label={item ? t("บันทึกแผน", "Save plan") : t("เก็บเป็นแผน", "Save as plan")} />
          <button type="button" onClick={() => void save(true)} disabled={!!saving} title={t("เป็นโพสต์ร่างในปฏิทิน พร้อมทำต่อ ยังไม่โพสต์ออกไป", "Becomes a draft post on the calendar. Nothing is published yet.")}
            className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">{saving === "real" ? t("กำลังบันทึก…", "Saving…") : t("สร้างของจริง", "Create real post")}</button>
        </div>
      }>
      {(preset?.linkTask || item?.task_id) && <div className={`${note} border-sky-200 bg-sky-50 text-sky-800`}><Icon value="i:link" className="mt-0.5" /><span className="min-w-0 truncate">{t("ผูกกับงาน", "Linked to task")}: <span className="font-medium">{preset?.linkTask?.label || item?.task_label || item?.task_no}</span></span></div>}
      {warnText && <div className={`${note} border-amber-200 bg-amber-50 text-amber-800`}><Icon value="i:alert-triangle" className="mt-0.5" /><span>{warnText}</span></div>}
      {preset?.album && (
        <div className={`${note} border-violet-200 bg-violet-50 text-violet-800`}><Icon name="library" className="mt-0.5" />
          <span>{t(`จากอัลบั้ม “${preset.album.name}” · แนบ ${preset.album.asset_ids.length} ไฟล์ให้ (ใช้ไฟล์เดิมใน Drive ไม่ก๊อปซ้ำ)${Object.keys(preset.album.captions ?? {}).length ? " · ใส่แคปชั่นตามแพลตฟอร์มให้" : preset.album.caption?.trim() ? " · ใส่แคปชั่นร่างให้ทุกแพลตฟอร์ม" : ""}`,
            `From album “${preset.album.name}” · ${preset.album.asset_ids.length} file(s) attached (same Drive files, no copies)${Object.keys(preset.album.captions ?? {}).length ? " · per-platform captions added" : preset.album.caption?.trim() ? " · draft caption added to every platform" : ""}`)}</span></div>
      )}
      {board && ((board.images?.length ?? 0) > 0 || !!board.caption?.trim()) && (
        <div className={`${note} border-emerald-200 bg-emerald-50 text-emerald-800`}><Icon name="image" className="mt-0.5" />
          <span>{[board.images?.length ? t(`แนบรูปจากกระดาน ${board.images.length} รูป`, `${board.images.length} board image(s) attached`) : null, board.caption?.trim() ? t("แคปชั่นร่างจากกระดาน (บรีฟ + ทุกแพลตฟอร์ม)", "Draft caption from the board") : null].filter(Boolean).join(" · ")}</span></div>
      )}
      <div className="space-y-3">
        {/* ① วันที่ + เวลา · แบรนด์ */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PostSlotField label={t("วันที่ + เวลา", "Date + time")} value={scheduled} rec={rec ?? {}} excludeId={item?.id ?? null} onPick={(time) => { setTimeTouched(true); upd({ time }); }}>
            <div className="flex gap-2">
              <DateInput value={f.date} onChange={(v) => upd({ date: v })} className="flex-1" />
              {f.date && <ERPTime24 value={f.time} onChange={(time) => { setTimeTouched(true); upd({ time }); }} />}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <button type="button" onClick={() => setSub("date")} className={linkBtn}><Icon name="calendar" size={12} className="mr-0.5" />{t("เลือกจากปฏิทิน", "Pick from calendar")}</button>
              {!f.date && <span className="text-[11px] text-slate-400">{t("เว้นว่าง = ยังไม่ลงวัน", "Empty = not scheduled yet")}</span>}
            </div>
          </PostSlotField>
          <BrandLogoPicker label={t("แบรนด์", "Brand")} brands={brands} value={f.brand_id} onChange={(v) => pickBrand(v, true)} fallbackName={item?.brand_label} />
        </div>

        {/* ② สินค้า + สี */}
        <div className="rounded-xl border border-slate-200 p-3">
          <ExtraProductsEditor items={f.items} onChange={changeItems} title={t("สินค้า", "Products")} multi firstIsMain
            onMakePrimary={(i) => upd({ items: [f.items[i], ...f.items.filter((_, j) => j !== i)] })}
            placeholder={f.items.length ? t("+ เพิ่มรุ่นอื่น…", "+ Add another model…") : t("เลือกรุ่นสินค้า ค้นด้วยรหัสรุ่นหรือรหัส SKU ได้ (ไม่บังคับ)…", "Pick models, search by model or SKU code (optional)…")} />
        </div>

        {/* ③ ชื่อ */}
        <AutoTitle label={t("ชื่อคอนเทนต์", "Title")} value={title} auto={titleAuto} autoValue={autoTitle}
          onChange={(v) => { setTitleAuto(false); upd({ title: v }); }} onAuto={() => { setTitleAuto(true); setTouched(true); }} />

        {/* ④ ชุดประเภท + ช่องทาง */}
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`${label} mr-auto`}>{t("ประเภท + ช่องทาง", "Type + channels")}</span>
            <button type="button" onClick={() => setSub("brand")} className={linkBtn}><Icon value="i:settings" size={11} className="mr-0.5" />{t("ช่องทางต่อแบรนด์", "Channels per brand")}</button>
            <button type="button" onClick={() => setSub("presets")} className={linkBtn}><Icon value="i:adjustments" size={11} className="mr-0.5" />{t("จัดการชุด", "Manage sets")}</button>
          </div>
          <PresetCards presets={presets} selected={showChips ? "custom" : presetSel} onPick={pickPreset} platforms={platforms} loading={presetsLoading} mobileLimit={2} />
          {curPreset && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-violet-100 bg-violet-50/60 px-2.5 py-1.5 text-xs text-slate-700">
              <span className="font-medium">{postTypeLabel(f.post_types.join(",")) || "—"}</span><span className="text-slate-400">→</span>
              {f.platforms.map(platIcon)}
              {curPreset.time && <span className="text-slate-400">· {curPreset.time}</span>}
              <button type="button" onClick={() => { channelsPicked.current = true; setPresetSel("custom"); }} className="ml-auto font-medium text-violet-700 hover:underline">{t("ปรับเอง", "Adjust")}</button>
            </div>
          )}
          {showChips && (
            <div className="mt-2 rounded-lg border border-slate-200 p-2.5">
              <TypePlatformChips postTypes={f.post_types} platforms={f.platforms} all={platforms} onChange={(v) => { channelsPicked.current = true; setPresetSel("custom"); upd(v); }} />
              <div className="mt-2 flex justify-end">
                <button type="button" onClick={() => setSub("savePreset")} disabled={!f.post_types.length && !f.platforms.length}
                  className="h-7 rounded-lg border border-violet-300 px-2.5 text-[11px] font-medium text-violet-800 hover:bg-violet-50 disabled:opacity-40"><Icon value="i:plus" size={11} className="mr-0.5" />{t("บันทึกเป็นชุดใหม่", "Save as a new set")}</button>
              </div>
            </div>
          )}
          {skipped.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
              <Icon value="i:alert-triangle" size={12} />{t("แบรนด์นี้ตั้งไว้ว่าไม่ลง", "This brand normally skips")} {skipped.map(platIcon)}
              <button type="button" onClick={() => upd({ platforms: f.platforms.filter((p) => !skipped.includes(p)) })} className="ml-auto font-medium hover:underline">{t("เอาออก", "Remove")}</button>
            </div>
          )}
          {hints.length > 0 && (
            <div className="mt-2 space-y-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              {hints.map((h) => { const left = Math.max(0, h.goal - h.count); return (
                <div key={h.target.id} className="flex items-center gap-2 text-xs">
                  <Icon value="i:target" className="text-slate-400" />
                  <span className="truncate text-slate-600">{t("เป้าเดือนนี้", "This month")} · {h.label}</span>
                  <span className={`ml-auto shrink-0 font-medium tabular-nums ${left ? "text-amber-700" : "text-emerald-700"}`}>{h.count}/{h.goal} {left ? t(`· ขาด ${left}`, `· ${left} to go`) : "✓"}</span>
                </div>
              ); })}
            </div>
          )}
        </div>

        {/* ⑤ ซ้าย = รูปที่จะโพสต์จริง · ขวา = อ้างอิง (Ctrl+V วางได้ทุกที่ในป๊อป เข้าช่องอ้างอิง) · มือถือเรียงลงมา */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-slate-200 p-3"><RealMediaBox value={media} onChange={setMedia} platforms={f.platforms} story={isStory} productCode={productCode} brandId={f.brand_id || null}
            loading={!mediaOrig && !mediaErr} error={mediaErr} onRetry={() => setMediaTry((n) => n + 1)}
            hint={preset?.album ? t("ไฟล์จากอัลบั้มแนบให้อยู่แล้ว ใส่ตรงนี้เฉพาะที่อยากเพิ่ม", "Album files are attached already. Add extras only.") : board?.images?.length ? t("รูปจากกระดานแนบให้อยู่แล้ว ใส่ตรงนี้เฉพาะที่อยากเพิ่ม", "Board images are attached already. Add extras only.") : undefined} /></div>
          <div className="min-w-0 rounded-xl border border-slate-200 p-3"><RefBox value={f.refs} brandId={f.brand_id || null} productCode={productCode} campaignId={f.campaign_id || null}
            onChange={(p) => { setF((x) => ({ ...x, refs: { ...x.refs, ...p } })); setTouched(true); }} /></div>
        </div>

        {/* ⑥ บรีฟ */}
        <div>
          <span className={label}>{t("บรีฟ / โน้ต", "Brief / notes")}</span>
          <div className="mt-1"><RichTextEditor toolbar="compact" value={f.brief} onChange={(v) => upd({ brief: v })} minHeight={66} placeholder={t("ถ่ายอะไร เล่าอะไร ใช้มุมไหน", "What to shoot, what to say")} /></div>
        </div>

        {/* ⑦ เพิ่มเติม (พับไว้) */}
        <div className="rounded-xl border border-slate-200">
          <button type="button" onClick={() => { const v = !showMore; setForceMore(false); setMoreOpen(v); }} aria-expanded={showMore} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-slate-700">
            {t("เพิ่มเติม", "More")}
            <span className="min-w-0 truncate text-xs font-normal text-slate-500">{[t("ประเภทงาน", "Job type"), t("คนทำ", "Assignee"), ...(showDue ? [t("วันส่ง", "Due date")] : []), ...(campaignOpts.length ? [t("แคมเปญ", "Campaign")] : [])].join(" · ")}</span>
            {filled > 0 && <span className="shrink-0 rounded-full bg-violet-100 px-2 text-[11px] font-medium leading-5 text-violet-700">{t(`กรอกแล้ว ${filled}`, `${filled} filled`)}</span>}
            <Icon value="i:chevron-down" size={16} className={`ml-auto shrink-0 text-slate-400 transition-transform ${showMore ? "rotate-180" : ""}`} />
          </button>
          {showMore && (
            <div className="space-y-3 border-t border-slate-100 p-3">
              <div>
                <div className="mb-1 flex items-center"><span className={`${label} mr-auto`}>{t("ประเภทงาน", "Job type")}</span><button type="button" onClick={() => setSub("jobs")} className={linkBtn}><Icon value="i:adjustments" size={11} className="mr-0.5" />{t("จัดการ", "Manage")}</button></div>
                <JobTypePicker value={f.jobType} onChange={(v) => upd({ jobType: v })} list={curJob?.deleted_at ? [...jobTypes, curJob] : jobTypes} loading={jobTypesLoading} usage={jobUsage} top={JOB_TOP} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><span className={label}>{t("คนทำ", "Assignee")}</span><div className="mt-1"><UserPicker value={f.assignee} onChange={(v) => upd({ assignee: v })} disableCreate placeholder={t("เลือกคนทำ… (ไม่บังคับ)", "Pick a person… (optional)")} /></div>
                  {newAssignee && <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={notifyOn} onChange={(e) => setNotifyOn(e.target.checked)} />{t("แจ้งเตือนคนทำ (กระดิ่ง)", "Notify the assignee (bell)")}</label>}</div>
                {showDue && <div><span className={label}>{t("ส่งงานภายใน", "Due by")}</span><div className="mt-1"><DateInput value={f.due} onChange={(v) => upd({ due: v })} className="w-full" /></div></div>}
                {campaignOpts.length > 0 && <div><span className={label}>{t("แคมเปญ", "Campaign")}</span><div className="mt-1"><ERPSelect value={f.campaign_id} disabled={!!board?.campaign} options={[{ value: "", label: t("ไม่ระบุ", "None") }, ...campaignOpts.map((c) => ({ value: c.id, label: c.name }))]} onChange={(e) => upd({ campaign_id: e.target.value })} /></div>
                  {board?.campaign && <p className="mt-1 text-[11px] text-slate-500">{t("ล็อกตามกระดานแคมเปญนี้", "Locked to this campaign board")}</p>}</div>}
              </div>
            </div>
          )}
        </div>

        {board?.cardModes && (
          <div>
            <span className={label}>{t("แบบการ์ดบนกระดาน", "Card style on the board")}</span>
            <div className="mt-1 flex gap-1.5">
              {([["combined", t("การ์ดรวม", "Combined")], ["per_platform", t("แยกรายแพลตฟอร์ม", "Per platform")]] as const).map(([v, lbl]) => (
                <button key={v} type="button" onClick={() => setCardMode(v)} aria-pressed={cardMode === v} className={`rounded-full border px-2.5 py-1 text-xs ${cardMode === v ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{lbl}</button>
              ))}
            </div>
            {cardMode === "per_platform" && <p className="mt-1 text-[11px] text-slate-500">{t("วาง 1 การ์ดต่อแพลตฟอร์ม ทุกใบผูกคอนเทนต์เดียวกัน", "One card per platform, all linked to the same content")}</p>}
          </div>
        )}
      </div>

      <ContentDatePickModal open={sub === "date"} brandId={f.brand_id || null} selectedDay={scheduled || null} onPick={(day) => { upd({ date: day }); setSub(null); }} onClose={() => setSub(null)} />
      {sub === "savePreset" && <PresetEditModal open platforms={platforms} onClose={() => setSub(null)}
        initial={{ post_types: f.post_types, platforms: f.platforms, time: timeTouched && f.date ? f.time : "", job_type: f.jobType ?? "" }} onSaved={(p) => { channelsPicked.current = true; setPresetSel(p.id); setLastPreset(p.id); }} />}
      {sub === "presets" && <ManagePresetsModal open platforms={platforms} onClose={() => setSub(null)} />}
      {sub === "jobs" && <ManageJobTypesModal open onClose={() => setSub(null)} />}
      {sub === "brand" && <BrandPlatformsModal brands={brands} initial={bpMap} initialFormats={bpFmt} onClose={() => setSub(null)} pushToast={pushToast}
        onSaved={(m, fm) => { setBpMap(m); setBpFmt(fm); setSub(null); if (!item && f.brand_id && m[f.brand_id]) setF((x) => ({ ...x, platforms: fitBrandPlatforms(x.platforms, m[x.brand_id]) })); }} />}
    </ERPModal>
  );
}
