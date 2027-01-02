"use client";
// ============================================================
// 🧭 ป๊อปเพิ่ม/แก้แผน (ปฏิทินคอนเทนต์) — ปรับใหม่ตามที่เจ้าของเลือก 2026-12-15 (ชื่อหลายสินค้าแบบ A · บรีฟแบบ C · ข้อเสนอ 1-7, 9)
//   ล่าสุด 2027-01-02: เวลาแนะนำเหนือช่องเวลา · โลโก้แบรนด์ · ประเภทงาน+สินค้ากล่องเดียว · ชื่อไม่บังคับ · รูป/ลิงก์อ้างอิงมีพรีวิว (docs/marketing-content-plan.md)
//   จัดหน้าเดิม "แบบ A หน้าเดียว + ข้อเสนอ 1-5" (เจ้าของเลือก 2026-12-15 รอบ 2):
//     วันที่ · แบรนด์ · สินค้า (บนสุด) → ชิปเวลาแนะนำ (PostSlotRow ของกลาง · นับทุกแบรนด์ · มีแล้ว = ขีดฆ่า · เลือกเวลาว่างแรกให้)
//     → ประเภทงาน (6 ที่ใช้บ่อยของฉัน + "ดูทั้งหมด") → ประเภท + ช่องทาง (มือถือ 2 การ์ด + "+N") → ชื่อแผน → บรีฟ
//     → คนทำ (UserPicker + แจ้งกระดิ่ง · ทุกแผน) → ยกเลิก · บันทึก + สร้างโพสต์จริง · บันทึกแผน
//   กดการ์ดแผนในปฏิทิน (prop view) = เปิด "ข้อมูลแผน" แบบอ่านอย่างเดียวก่อน → ปุ่ม แก้ไข สลับเป็นฟอร์มเดียวกันนี้ · สร้างโพสต์จริง · ลบ · ปิด (เจ้าของสั่ง 2026-12-15)
//   วันส่ง (due_date) โชว์เฉพาะมอบจากกล่องคอนเทนต์ในงาน หรือแผนที่มีวันส่งอยู่แล้ว (เจ้าของไม่เอาวันส่ง/รูปอ้างอิงเพิ่มในป๊อปปกติ)
//   จำชุดที่ใช้ล่าสุดต่อผู้ใช้ (useUserPref) · แก้แผนเดิม = ไฮไลต์ชุดที่ตรง / ไม่ตรง = กำหนดเอง · ไม่เขียนทับชื่อเดิม
//   ชุดมีเวลาโพสต์แนะนำ → เติมให้เมื่อยังไม่ได้แก้เวลาเอง (ใช้ timeTouched ตัวเดียวกับเวลาแนะนำของระบบ)
//   มาจากกล่องคอนเทนต์ในงาน (prop task) = เติมจากงาน + ผูกงาน + มอบให้พนักงาน (คน · วันส่ง · แจ้งกระดิ่ง) + รูปอ้างอิงจากกระดานบรีฟ
//   แก้ = ทุกช่องแก้ได้ + ลบ (เก็บไว้ก่อน ย้อนกลับได้) · ออกโดยไม่บันทึก = ถามก่อน (ERPModal hasUnsavedChanges)
// บันทึกผ่าน createContent / updateContent กลาง (audit ฝั่งเซิร์ฟเวอร์) · แผน = plan_state 'plan' (lib/content-plan-cards)
// ============================================================
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { SaveButton } from "@/components/save-button";
import { BrandLogoPicker } from "@/components/brand-logo-picker";
import { ERPTime24 } from "@/components/form";
import { RichTextEditor } from "@/components/rich-text";
import { DateInput } from "@/components/date-input";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { ImageLightbox } from "@/components/image-lightbox";
import { r2ImageUrl } from "@/lib/r2-image";
import { sanitizeRichHtml } from "@/lib/sanitize-html";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { splitPostTypes, joinPostTypes, postTypeLabel } from "@/lib/creative-tasks";
import { todayBangkok, formatDate } from "@/lib/date";
import { noteToHtml, isEmptyNote } from "@/lib/rich-note";
import { useUserPref } from "@/lib/use-user-pref";
import { MAX_PLAN_REF_IMAGES, refNotesFor } from "@/lib/content-plan-refs";
import { autoPlanTitle, fallbackPlanTitle, matchPreset, type PlanPreset } from "@/lib/content-plan-presets";
import { createContent, updateContent, listContentAttachments, getRecommendedTimes, suggestPostSlot, newInParentIds, type RecommendedTimes, type BrandOption, type ContentItem, type ContentProduct } from "../../data";
import { JOB_TYPE_NEW_IN, findJobType, jobTypeName } from "@/lib/content-job-types";
import { JOB_TOP, JobTypePicker, JobTypeTag, ManageJobTypesModal, useJobTypes, useJobUsage } from "./job-types";
import { PostSlotField } from "../../content/post-slot-row";
import { RefBox } from "../../content/ref-box";
import { RealMediaBox } from "../../content/real-media-box";
import { saveRealMedia } from "../../content/save-real-media";
import { diffMedia, mediaFromAttachments, type RealMedia } from "@/lib/content-real-media";
import { AutoTitle } from "../../content/auto-title";
import type { PlatformOpt } from "../../use-options";
import type { TargetRow } from "./use-plan-targets";
import { BriefRefSlots, type BriefRefLink } from "../../content/brief-ref-slots";
import { PresetCards, PresetEditModal, ManagePresetsModal, TypePlatformChips, usePlanPresets } from "./plan-presets";

type Form = { jobType: string | null; title: string; brand_id: string; post_types: string[]; date: string; time: string; platforms: string[]; products: ParentSkuPickerValue[]; brief: string;
  assignee: UserPickerValue | null; due: string; refKeys: string[]; refLinks: BriefRefLink[]; refNotes: Record<string, string> };

/** งานต้นทาง (กล่องคอนเทนต์ในลิ้นชักงาน) — เติมค่าให้ + ผูกงาน + รูปอ้างอิงจากกระดานบรีฟ */
export type PlanTaskSource = {
  id: string; title: string; brand_id: string | null; parent?: ParentSkuPickerValue | null; brief?: string;
  refImages?: { key: string; url: string }[];
};

const LAST_PRESET_PREF = "content_plan_last_preset";
const parsePref = (v: unknown) => (typeof v === "string" ? v : null);
/** สินค้าของแผนเดิม — ตารางสินค้าหลายตัว (products) ก่อน · ไม่มี = ตัวหลัก parent_sku_id */
const productsOf = (c: ContentItem): ParentSkuPickerValue[] => {
  const rows = (c.products ?? []).filter((p) => p.parent_sku_id);
  if (rows.length) return rows.map((p) => ({ id: p.parent_sku_id!, code: p.parent_code ?? "", name: p.parent_name ?? p.parent_code ?? "", image_url: p.parent_image_url ?? null }));
  return c.parent_sku_id ? [{ id: c.parent_sku_id, code: c.parent_sku_code ?? "", name: c.parent_sku_name ?? "", image_url: c.parent_sku_image_url ?? null }] : [];
};

const fromItem = (c: ContentItem): Form => ({
  jobType: c.job_type ?? null, title: c.title ?? "", brand_id: c.brand_id ?? "", post_types: splitPostTypes(c.post_type),
  date: c.scheduled_at ? c.scheduled_at.slice(0, 10) : "", time: c.scheduled_at ? c.scheduled_at.slice(11, 16) : "10:00",
  platforms: c.platforms ?? [], products: productsOf(c), brief: noteToHtml(c.brief),
  assignee: (() => { const a = c.assignees?.[0] ?? (c.assignee_id ? { id: c.assignee_id, name: c.assignee_label ?? "" } : null); return a ? ({ id: a.id, code: null, name: a.name } as UserPickerValue) : null; })(),
  due: c.due_date ?? "", refKeys: c.ref_image_keys ?? [], refLinks: c.ref_links ?? [], refNotes: c.ref_notes ?? {},
});

export function PlanModal({ open, onClose, item, defaultDate, defaultBrandId, brands, platforms, targets, onSaved, onDelete, task, view }: {
  open: boolean; onClose: () => void;
  /** แก้แผนเดิม · ไม่ส่ง = เพิ่มใหม่ */
  item?: ContentItem | null;
  defaultDate?: string | null; defaultBrandId?: string | null;
  brands: BrandOption[]; platforms: PlatformOpt[];
  /** เป้าเดือนของวันที่เลือก (ทุกแบรนด์ — ป๊อปกรองเอง) */
  targets: (brandId: string, ym: string) => TargetRow[];
  onSaved: (r: { id: string; real: boolean; created: boolean }) => void;
  onDelete?: (id: string) => void;
  /** เปิดจากกล่องคอนเทนต์ในงาน → เติมจากงาน + ผูกงาน + ช่องมอบงาน */
  task?: PlanTaskSource | null;
  /** เปิดแผนเดิมแบบ "ข้อมูลแผน" (อ่านอย่างเดียว) ก่อน · กด แก้ไข = สลับเป็นฟอร์ม */
  view?: boolean;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const { active: presets, loading: presetsLoading } = usePlanPresets();
  const { all: jobTypesAll, active: jobTypes, loading: jobTypesLoading } = useJobTypes();
  const [manageJobsOpen, setManageJobsOpen] = useState(false);
  const [lastPreset, setLastPreset] = useUserPref<string>(LAST_PRESET_PREF, "", parsePref);
  const [jobUsage, countJob] = useJobUsage();
  const enabled = useMemo(() => platforms.map((p) => p.value), [platforms]);

  const blank = useMemo<Form>(() => ({ jobType: null, title: "", brand_id: defaultBrandId ?? task?.brand_id ?? "", post_types: [], date: defaultDate ?? "", time: "10:00", platforms: [],
    products: task?.parent ? [task.parent] : [], brief: noteToHtml(task?.brief ?? ""),
    assignee: null, due: "", refKeys: (task?.refImages ?? []).map((x) => x.key).slice(0, MAX_PLAN_REF_IMAGES), refLinks: [], refNotes: {} }), [defaultBrandId, defaultDate, task]);
  // คนทำ = ทุกแผน · วันส่ง = เฉพาะมอบจากงาน หรือแผนที่มีวันส่งอยู่แล้ว
  const showDue = !!task || !!item?.due_date;
  const [notifyOn, setNotifyOn] = useState(true);
  useEffect(() => { if (open) setNotifyOn(true); }, [open]);
  const [f, setF] = useState<Form>(blank);
  const [mode, setMode] = useState<"view" | "edit">(view && item ? "view" : "edit");
  useEffect(() => { if (open) setMode(view && item ? "view" : "edit"); }, [open, view, item]);
  const viewing = mode === "view" && !!item;
  const [viewImg, setViewImg] = useState(0);   // รูปที่เลือกอยู่ในหน้าข้อมูลแผน
  const [lbIdx, setLbIdx] = useState(-1);      // ตัวดูรูปกลาง (-1 = ปิด)
  useEffect(() => { if (open) { setViewImg(0); setLbIdx(-1); } }, [open, item]);
  const [orig, setOrig] = useState<Form>(blank);
  const [saving, setSaving] = useState<"plan" | "real" | null>(null);
  // ชุดที่เลือก: id ชุด · "custom" = กำหนดเอง · null = ยังไม่เลือก
  const [presetSel, setPresetSel] = useState<string | null>(null);
  const [titleAuto, setTitleAuto] = useState(!item);
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const presetInit = useRef(false);   // แก้แผน: เลือกชุดที่ตรงแล้วหรือยัง (รอรายการชุดโหลด)
  const userPicked = useRef(false);   // ผู้ใช้เลือก/ปรับชุดเองแล้ว → ค่าชุดล่าสุดที่โหลดมาทีหลังไม่ทับ

  useEffect(() => {
    if (!open) return;
    const v = item ? fromItem(item) : blank;
    setF(v); setOrig(v); setTitleAuto(!item); presetInit.current = false; userPicked.current = false;
  }, [open, item, blank]);

  // 🖼 รูปจริงที่จะโพสต์ = ไฟล์แนบของโพสต์ · แผนเดิมโหลดมาก่อน (mediaOrig null = ยังไม่รู้ของเดิม → ไม่แตะตอนบันทึก)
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
  }, [open, item?.id, mediaTry]);
  const mediaDirty = !!mediaOrig && diffMedia(mediaOrig, media).changed;

  const applyPreset = (p: PlanPreset, base: Form): Form => ({ ...base, post_types: p.post_types, platforms: p.platforms.filter((x) => enabled.includes(x)), ...(p.job_type ? { jobType: p.job_type } : {}) });

  // เลือกชุดตอนเปิด: แก้ = ชุดที่ตรงกับค่าจริง (ไม่ตรง = กำหนดเอง) · เพิ่มใหม่ = ชุดที่ใช้ล่าสุด (ไม่นับเป็น "ยังไม่ได้บันทึก")
  useEffect(() => {
    if (!open || presetsLoading) return;
    if (item) {
      if (presetInit.current) return;
      presetInit.current = true;
      const v = fromItem(item);
      const m = matchPreset(presets, v.post_types, v.platforms, enabled);
      setPresetSel(m ? m.id : v.post_types.length || v.platforms.length ? "custom" : null);
      return;
    }
    if (userPicked.current) return;
    const last = lastPreset === "custom" ? null : presets.find((p) => p.id === lastPreset);
    if (last) { setPresetSel(last.id); setF((x) => applyPreset(last, x)); setOrig((x) => applyPreset(last, x)); }
    else setPresetSel(lastPreset === "custom" ? "custom" : null);
  }, [open, presetsLoading, presets, item, lastPreset, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const curPreset = presetSel && presetSel !== "custom" ? presets.find((p) => p.id === presetSel) ?? null : null;
  const pickPreset = (p: PlanPreset | "custom") => {
    userPicked.current = true;
    if (p === "custom") { setPresetSel("custom"); setLastPreset("custom"); return; }
    setPresetSel(p.id); setLastPreset(p.id);
    setF((x) => applyPreset(p, x));
  };

  const dirtyKeys = (a: Form) => (titleAuto && !item ? { ...a, title: "" } : a);   // ชื่ออัตโนมัติคำนวณจากช่องอื่น ไม่นับแยก
  const dirty = JSON.stringify(dirtyKeys(f)) !== JSON.stringify(dirtyKeys(orig)) || mediaDirty;
  const upd = (p: Partial<Form>) => { setF((x) => ({ ...x, ...p })); };

  // ✏️ ชื่อแผนอัตโนมัติ = ประเภทงาน + สินค้า (แบบ A: ตัวแรก + อีก N รุ่น) — ชุดประเภท+ช่องทางไม่เอามาตั้งชื่อ (เจ้าของสั่ง 2026-12-15)
  const curJob = findJobType(jobTypesAll, f.jobType);
  const autoHead = curJob ? jobTypeName(curJob) : "";
  const autoTitle = autoPlanTitle(autoHead, f.products, lang === "en" ? "en" : "th") || task?.title || fallbackPlanTitle(f.post_types[0] ? postTypeLabel(f.post_types[0]) : "", f.date, lang === "en" ? "en" : "th");
  useEffect(() => { if (open && titleAuto) setF((x) => (x.title === autoTitle ? x : { ...x, title: autoTitle })); }, [open, titleAuto, autoTitle]);

  // ⏰ เวลาเริ่มต้น = เวลาของชุด (ถ้าตั้งไว้) · ไม่งั้นเวลาแนะนำแรกที่ยังว่างของวันนั้น (ของกลาง lib/content-post-slot) — ผู้ใช้แก้เวลาเองแล้วไม่ทับ
  const [timeTouched, setTimeTouched] = useState(false);
  useEffect(() => { if (open) setTimeTouched(!!item?.scheduled_at); }, [open, item]);
  const presetTime = curPreset?.time ?? null;
  const [rec, setRec] = useState<RecommendedTimes | null>(null);
  useEffect(() => { if (open && !rec) void getRecommendedTimes().catch(() => ({} as RecommendedTimes)).then(setRec); }, [open, rec]);
  useEffect(() => {
    if (!open || timeTouched || !f.date || (!presetTime && !rec)) return;
    let off = false;
    const day = f.date;
    const apply = (time: string) => {
      setF((x) => (x.date === day ? { ...x, time } : x));
      // เวลาที่ระบบเติมเอง ไม่นับเป็น "ยังไม่ได้บันทึก" (ไม่งั้นเปิดแล้วปิดเฉย ๆ ก็ถูกถาม)
      setOrig((o) => (o.date === day ? { ...o, time } : o));
    };
    if (presetTime) { apply(presetTime); return; }
    void suggestPostSlot(day, rec ?? {}, { excludeId: item?.id ?? null, kind: "post", fallback: "10:00" })
      .then((s) => { if (!off && s.time) apply(s.time); }).catch(() => {});
    return () => { off = true; };
  }, [open, timeTouched, f.date, item?.id, presetTime, rec]);

  const ym = (f.date || todayBangkok()).slice(0, 7);
  // เป้าเดือนนี้ของประเภทที่เลือก (เป้าที่ไม่ระบุประเภท = นับทุกประเภท) — ยังไม่เลือกประเภท = โชว์ทุกเป้าของแบรนด์
  const hints = useMemo(() => {
    if (!f.brand_id) return [];
    return targets(f.brand_id, ym).filter((r) => !f.post_types.length || !r.target.post_type || f.post_types.includes(r.target.post_type)).slice(0, 4);
  }, [targets, f.brand_id, f.post_types, ym]);

  // สินค้าหลายตัว → payload ของตารางสินค้า (แถวแรก = ตัวหลัก) · รุ่นที่มีอยู่เดิมคงสีที่เลือกไว้ · แถวที่เป็น SKU ล้วน (ไม่มีรุ่น) คงไว้ท้าย
  const productsPayload = () => {
    const old: ContentProduct[] = item?.products ?? [];
    const rows = f.products.map((p) => { const o = old.find((r) => r.parent_sku_id === p.id); return o ? { parent_sku_id: p.id, sku_id: o.sku_id, sku_ids: o.sku_ids ?? [] } : { parent_sku_id: p.id, sku_id: null }; });
    return [...rows, ...old.filter((r) => !r.parent_sku_id && r.sku_id).map((r) => ({ parent_sku_id: null, sku_id: r.sku_id }))];
  };

  // เพิ่มรุ่นที่ติดป้ายการตลาด NEW IN และยังไม่ได้เลือกประเภทงาน → ติ๊ก "สินค้าใหม่" ให้เอง
  const addProducts = (vs: ParentSkuPickerValue[]) => {
    const added = vs.filter((v) => !f.products.some((x) => x.id === v.id));
    upd({ products: [...f.products, ...added] });
    if (f.jobType || !added.length || !jobTypes.some((x) => x.id === JOB_TYPE_NEW_IN)) return;
    void newInParentIds(added.map((v) => v.id)).then((ids) => {
      if (!ids.length) return;
      setF((x) => (x.jobType ? x : { ...x, jobType: JOB_TYPE_NEW_IN }));
      toast.info(t("รุ่นนี้ติดป้าย NEW IN — ตั้งประเภทงานเป็น \"สินค้าใหม่\" ให้แล้ว", "This model is tagged NEW IN — job type set to \"New in\""));
    }).catch(() => {});
  };

  const save = async (asReal: boolean) => {
    setSaving(asReal ? "real" : "plan");
    const first = f.products[0] ?? null;
    const briefVal = isEmptyNote(f.brief) ? null : f.brief;
    const full: Record<string, unknown> = {
      job_type: f.jobType, title: f.title.trim() || autoTitle, brand_id: f.brand_id || null, post_type: joinPostTypes(f.post_types), platforms: f.platforms,
      scheduled_at: f.date ? `${f.date}T${f.time || "10:00"}` : null,
      parent_sku_id: first?.id ?? null, product_name: first?.name ?? null, products: productsPayload(),
      brief: briefVal, ref_image_keys: f.refKeys, ref_links: f.refLinks,
      ref_notes: refNotesFor({ images: f.refKeys, links: f.refLinks, notes: f.refNotes }),
      assignee_ids: f.assignee ? [f.assignee.id] : [], ...(showDue ? { due_date: f.due || null } : {}),
      ...(task ? { task_id: task.id } : {}),
    };
    // แก้แผนเดิม = ส่งเฉพาะช่องที่เปลี่ยน
    const body: Record<string, unknown> = { plan_state: asReal ? null : "plan" };
    if (!item) Object.assign(body, full);
    else {
      if (f.jobType !== orig.jobType) body.job_type = full.job_type;
      if (f.title !== orig.title) body.title = full.title;
      if (f.brand_id !== orig.brand_id) body.brand_id = full.brand_id;
      if (f.post_types.join() !== orig.post_types.join()) body.post_type = full.post_type;
      if (f.platforms.join() !== orig.platforms.join()) body.platforms = full.platforms;
      if (f.date !== orig.date || f.time !== orig.time) body.scheduled_at = full.scheduled_at;
      if (f.products.map((p) => p.id).join() !== orig.products.map((p) => p.id).join()) {
        body.parent_sku_id = full.parent_sku_id; body.product_name = full.product_name; body.products = full.products;
      }
      if (f.brief !== orig.brief) body.brief = full.brief;
      if (f.refKeys.join() !== orig.refKeys.join()) body.ref_image_keys = full.ref_image_keys;
      if (JSON.stringify(f.refLinks) !== JSON.stringify(orig.refLinks)) body.ref_links = full.ref_links;
      if (JSON.stringify(f.refNotes) !== JSON.stringify(orig.refNotes) || f.refKeys.join() !== orig.refKeys.join() || JSON.stringify(f.refLinks) !== JSON.stringify(orig.refLinks)) body.ref_notes = full.ref_notes;
      if ((f.assignee?.id ?? null) !== (orig.assignee?.id ?? null)) body.assignee_ids = full.assignee_ids;
      if (showDue && f.due !== orig.due) body.due_date = full.due_date;
    }
    if (notifyOn && f.assignee && f.assignee.id !== orig.assignee?.id) body.notify_assignees = true;
    else if (!item && !f.assignee) delete body.assignee_ids;
    try {
      const id = item ? item.id : (await createContent(body)).id;
      if (item) await updateContent(item.id, body);
      if (mediaDirty) {
        try { await saveRealMedia(id, mediaOrig ?? [], media, item?.platform_images); }
        catch (e) { toast.error(t("บันทึกแผนแล้ว แต่ใส่รูปจริงไม่ครบ — เปิดแผนนี้แล้วตรวจรูปอีกครั้ง (", "Plan saved, but some images weren't — reopen it and check (") + `${(e as Error).message})`); }
      }
      onSaved({ id, real: asReal, created: !item });
      // นับประเภทงานที่ใช้ (เฉพาะตอนเลือกใหม่/เปลี่ยน) → 6 อันดับที่ใช้บ่อยของฉัน
      if (f.jobType && (!item || f.jobType !== orig.jobType)) countJob(f.jobType);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(null); }
  };

  // ยกเลิก = ถามก่อนถ้ามีที่ยังไม่ได้บันทึก (ข้อความเดียวกับตอนปิดป๊อป)
  const cancel = async () => {
    if (dirty && !(await askConfirm({ title: t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?"), variant: "danger" }))) return;
    onClose();
  };
  const label = "text-xs font-medium text-slate-600";
  const platLabel = (c: string) => platforms.find((p) => p.value === c)?.label ?? c;
  return (
    <ERPModal open={open} onClose={onClose} hasUnsavedChanges={!viewing && dirty} size={viewing ? "xl" : "lg"}
      title={viewing ? t("ข้อมูลแผน", "Plan details") : item ? t("แก้แผน", "Edit plan") : t("เพิ่มแผน", "Add plan")}
      footer={viewing ? (
        <div className="flex flex-wrap items-center gap-2 w-full">
          {onDelete && (
            <button type="button" onClick={() => onDelete(item!.id)} className="h-9 px-3 rounded-lg border border-rose-200 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" className="mr-1" />{t("ลบแผน", "Delete plan")}</button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
          <button type="button" onClick={() => void save(true)} disabled={!!saving}
            title={t("เปลี่ยนแผนนี้เป็นโพสต์จริงในปฏิทินทันที (ย้อนกลับได้จากแจ้งผลมุมจอ)", "Turns this plan into a real post on the calendar now (undo from the toast)")}
            className="h-9 px-3 rounded-lg border border-emerald-300 bg-emerald-50 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60">
            {saving === "real" ? t("กำลังบันทึก…", "Saving…") : <><Icon value="i:calendar-plus" className="mr-1" />{t("สร้างโพสต์จริง", "Create real post")}</>}
          </button>
          <button type="button" onClick={() => setMode("edit")} className="h-9 px-4 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:edit" className="mr-1" />{t("แก้ไข", "Edit")}</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 w-full">
          {item && onDelete && (
            <button type="button" onClick={() => onDelete(item.id)} className="h-9 px-3 rounded-lg border border-rose-200 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" className="mr-1" />{t("ลบแผน", "Delete plan")}</button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={() => void cancel()} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void save(true)} disabled={!!saving}
            title={t("บันทึกแผนนี้ แล้วสร้างเป็นโพสต์จริงในปฏิทินทันที (การ์ดเส้นประจะกลายเป็นโพสต์ร่างพร้อมทำต่อ)", "Saves this plan and creates the real post on the calendar now (the dashed card becomes a draft post)")}
            className="h-9 px-3 rounded-lg border border-emerald-300 bg-emerald-50 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60">
            {saving === "real" ? t("กำลังบันทึก…", "Saving…") : <><Icon value="i:calendar-plus" className="mr-1" />{t("บันทึก + สร้างโพสต์จริง", "Save + create real post")}</>}
          </button>
          <SaveButton onSave={() => save(false)} saving={saving === "plan"}
            label={f.assignee && notifyOn && (f.assignee.id !== orig.assignee?.id) ? t("บันทึกแผน + แจ้งคนทำ", "Save plan + notify") : t("บันทึกแผน", "Save plan")} />
        </div>
      )}>
      {viewing ? (() => {
        // 🖼 ข้อมูลแผน (เจ้าของเลือก 2026-12-15): ขวา = รูปอ้างอิงใหญ่ + แถบรูปเล็ก + โน้ตต่อรูป + บรีฟเต็ม · ซ้าย = ข้อมูลแผนย่อตัวเล็ก · มือถือ = รูป/บรีฟขึ้นก่อน
        const k = "text-[10px] uppercase tracking-wide text-slate-400";
        const v = "text-xs text-slate-700";
        const brand = brands.find((b) => b.id === f.brand_id);
        const imgs = f.refKeys;
        const cur = imgs[Math.min(viewImg, Math.max(0, imgs.length - 1))];
        const curNote = cur ? f.refNotes[cur] : "";
        const hasBrief = !isEmptyNote(f.brief);
        return (
          <div className="grid grid-cols-1 lg:grid-cols-[210px_minmax(0,1fr)] gap-4">
            {/* ซ้าย: ข้อมูลแผนย่อ */}
            <div className="order-2 lg:order-1 space-y-2 lg:border-r lg:border-slate-100 lg:pr-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-dashed border-violet-400 bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700">{t("แผน · ยังไม่เป็นโพสต์จริง", "Plan · not a real post yet")}</span>
                {item!.content_no && <span className="font-mono text-[10px] text-slate-400">{item!.content_no}</span>}
              </div>
              <div className="text-sm font-semibold text-slate-900 leading-snug">{f.title || "—"}</div>
              <div><div className={k}>{t("วันที่", "Date")}</div><div className={v}>{f.date ? `${formatDate(f.date)} · ${f.time}` : <span className="text-slate-400">{t("ยังไม่ลงวัน", "Not scheduled")}</span>}</div></div>
              <div><div className={k}>{t("แบรนด์", "Brand")}</div><div className={v}>{brand?.name ?? "—"}</div></div>
              {f.products.length > 0 && (
                <div><div className={k}>{t("สินค้า", "Products")}</div>
                  <div className="mt-0.5 space-y-1">{f.products.map((p) => (
                    <div key={p.id} className="flex items-center gap-1.5 text-[11px]"><ImageThumbnail url={p.image_url} size={20} alt={p.name} /><span className="font-mono text-slate-500">{p.code}</span><span className="truncate text-slate-700">{p.name}</span></div>
                  ))}</div></div>
              )}
              <div><div className={k}>{t("ประเภทงาน", "Job type")}</div><div className="mt-0.5">{curJob ? <JobTypeTag jt={curJob} size="xs" /> : <span className={v}>—</span>}</div></div>
              <div><div className={k}>{t("ประเภท + ช่องทาง", "Type + channels")}</div>
                <div className={v}>{postTypeLabel(f.post_types.join(",")) || "—"}</div>
                <div className="mt-0.5 flex flex-wrap gap-1">{f.platforms.map((c) => <span key={c} title={platLabel(c)} aria-label={platLabel(c)} className="inline-flex"><PlatformIcon code={c} iconKey={platforms.find((p) => p.value === c)?.icon_key ?? null} size={14} /></span>)}</div></div>
              <div><div className={k}>{t("คนทำ", "Assignee")}</div><div className={v}>{f.assignee?.name || <span className="text-slate-400">{t("ยังไม่มอบ", "Unassigned")}</span>}{f.due && <span className="block text-[11px] text-slate-500">{t("ส่งภายใน", "Due")} {formatDate(f.due)}</span>}</div></div>
              {item!.task_id && (
                <div><div className={k}>{t("ผูกกับงาน", "Linked task")}</div>
                  <a href={`/tasks?task=${encodeURIComponent(item!.task_id)}`} target="_blank" rel="noopener" className="text-xs text-sky-700 hover:underline"><Icon value="i:link" className="mr-1" />{[item!.task_no, item!.task_label].filter(Boolean).join(" · ") || t("เปิดงาน", "Open task")}</a></div>
              )}
            </div>
            {/* ขวา: รูปใหญ่ + บรีฟ */}
            <div className="order-1 lg:order-2 min-w-0 space-y-2.5">
              {(media.length > 0 || mediaErr) && <div className="rounded-xl border border-slate-200 p-3"><RealMediaBox readOnly value={media} onChange={() => {}} platforms={f.platforms} story={f.post_types.length > 0 && f.post_types.every((x) => x === "story")} error={mediaErr} onRetry={() => setMediaTry((n) => n + 1)} /></div>}
              {cur ? (
                <>
                  <button type="button" onClick={() => setLbIdx(imgs.indexOf(cur))} title={t("กดดูรูปใหญ่", "Click to view full size")}
                    className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r2ImageUrl(cur, 1200) ?? ""} alt={curNote || t("รูปอ้างอิง", "Reference image")} className="mx-auto max-h-[52vh] w-full object-contain" />
                    <span className="absolute bottom-2 right-2 rounded-md bg-white/90 px-2 py-0.5 text-[11px] text-slate-600 shadow-sm group-hover:text-violet-700"><Icon value="i:zoom-in" className="mr-1" />{t("กดดูรูปใหญ่", "View full size")}{imgs.length > 1 ? ` · ${imgs.indexOf(cur) + 1}/${imgs.length}` : ""}</span>
                  </button>
                  {imgs.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">{imgs.map((key, i) => (
                      <button key={key} type="button" onClick={() => setViewImg(i)} onDoubleClick={() => setLbIdx(i)} aria-label={t(`รูปที่ ${i + 1}`, `Image ${i + 1}`)}
                        className={`h-14 w-14 overflow-hidden rounded-lg border-2 ${key === cur ? "border-violet-500" : "border-transparent opacity-70 hover:opacity-100"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r2ImageUrl(key, 200) ?? ""} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}</div>
                  )}
                  {curNote && <div className="text-xs text-slate-600"><Icon value="i:message" className="mr-1 text-slate-400" />{curNote}</div>}
                </>
              ) : (
                <button type="button" onClick={() => setMode("edit")} className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-violet-400 hover:text-violet-700">
                  <Icon value="i:photo" size={24} /><span className="text-sm">{t("ยังไม่มีรูปอ้างอิง", "No reference images yet")}</span><span className="text-xs font-medium">{t("+ เพิ่มรูป", "+ Add images")}</span>
                </button>
              )}
              <div className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                <div className="mb-1 text-[11px] font-medium text-slate-500">{t("บรีฟ / โน้ต", "Brief / notes")}</div>
                {hasBrief
                  ? <div className="prose prose-sm max-w-none text-slate-800 leading-relaxed" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(f.brief) }} />
                  : <div className="text-sm text-slate-400">{t("ยังไม่มีบรีฟ — กด แก้ไข เพื่อเขียน", "No brief yet — click Edit to write one")}</div>}
                {f.refLinks.length > 0 && (
                  <div className="mt-2"><BriefRefSlots board disabled images={[]} links={f.refLinks} notes={f.refNotes} onImages={() => {}} onLinks={() => {}} onMessage={() => {}} /></div>
                )}
              </div>
              <ImageLightbox images={imgs.map((key) => ({ url: r2ImageUrl(key, 1600) ?? "", label: f.refNotes[key] || null }))} index={lbIdx} onClose={() => setLbIdx(-1)} onIndex={(i) => { setLbIdx(i); setViewImg(i); }} thumbnails={imgs.length > 1} />
            </div>
          </div>
        );
      })() : (
      <div className="space-y-3">
        {/* ① วันที่ + เวลา (เวลาแนะนำเป็นชิปเหนือช่อง) · โลโก้แบรนด์ */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PostSlotField label={t("วันที่ + เวลา", "Date + time")} value={f.date ? `${f.date}T${f.time}` : ""} rec={rec ?? {}} excludeId={item?.id ?? null} onPick={(time) => { setTimeTouched(true); upd({ time }); }}>
            <div className="flex gap-2">
              <DateInput value={f.date} onChange={(v) => upd({ date: v })} className="flex-1" />
              {f.date && <ERPTime24 value={f.time} onChange={(time) => { setTimeTouched(true); upd({ time }); }} />}
            </div>
            {!f.date && <p className="mt-1 text-[11px] text-slate-400">{t("เว้นว่าง = ยังไม่ลงวัน", "Empty = not scheduled yet")}</p>}
          </PostSlotField>
          <BrandLogoPicker label={t("แบรนด์", "Brand")} brands={brands} value={f.brand_id} onChange={(v) => upd({ brand_id: v })} fallbackName={item?.brand_label} />
        </div>

        {/* ② ประเภทงาน + สินค้า ในกล่องเดียว (ไม่บังคับทั้งคู่) → ตั้งชื่อแผนให้เอง */}
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className={label}>{t("ทำเรื่องอะไร + สินค้าไหน", "What it's for + which product")}</span>
            <button type="button" onClick={() => setManageJobsOpen(true)} className="ml-auto text-[11px] text-violet-700 hover:underline"><Icon value="i:adjustments" size={11} className="mr-0.5" />{t("จัดการ", "Manage")}</button>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <JobTypePicker value={f.jobType} onChange={(v) => upd({ jobType: v })} list={curJob && curJob.deleted_at ? [...jobTypes, curJob] : jobTypes} loading={jobTypesLoading} usage={jobUsage} top={JOB_TOP} />
            <div className="mt-3 border-t border-slate-100 pt-3">
              {f.products.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {f.products.map((p, i) => (
                    <span key={p.id} className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border py-0.5 pl-0.5 pr-1 text-xs ${i === 0 ? "border-violet-300 bg-violet-50" : "border-slate-200 bg-white"}`} title={i === 0 ? t("ตัวหลัก", "Primary") : undefined}>
                      <ImageThumbnail url={p.image_url} size={22} alt={p.name} />
                      <span className="font-mono text-[11px] text-slate-500">{p.code}</span>
                      <span className="truncate max-w-[160px] text-slate-700">{p.name}</span>
                      <button type="button" onClick={() => upd({ products: f.products.filter((x) => x.id !== p.id) })} title={t("เอาออก", "Remove")} aria-label={t("เอาออก", "Remove")} className="text-slate-400 hover:text-rose-600"><Icon value="i:x" size={12} /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-1">
                <ParentSkuPicker value={null} onChange={() => {}} disableCreate exclude={f.products.map((p) => p.id)}
                  onPickMany={addProducts}
                  placeholder={f.products.length ? t("+ เพิ่มรุ่นอื่น…", "+ Add another model…") : t("เลือกรุ่นสินค้า (ติ๊กได้หลายรุ่น)…", "Pick models (tick several)…")} />
              </div>
            </div>
          </div>
        </div>
        <AutoTitle label={t("ชื่อแผน", "Title")} value={f.title} auto={titleAuto} autoValue={autoTitle}
          onChange={(v) => { setTitleAuto(false); upd({ title: v }); }} onAuto={() => setTitleAuto(true)} />

        {/* ④ ชุดประเภท + ช่องทาง (มือถือ 2 การ์ด + "+N") */}
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className={label}>{t("ประเภท + ช่องทาง", "Type + channels")}</span>
            <button type="button" onClick={() => setManageOpen(true)} className="ml-auto text-[11px] text-violet-700 hover:underline"><Icon value="i:adjustments" size={11} className="mr-0.5" />{t("จัดการชุด", "Manage sets")}</button>
          </div>
          <PresetCards presets={presets} selected={presetSel} onPick={pickPreset} platforms={platforms} loading={presetsLoading} mobileLimit={2} />
          {curPreset && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-violet-50/60 border border-violet-100 px-2.5 py-1.5 text-xs text-slate-700">
              <span className="font-medium">{postTypeLabel(f.post_types.join(",")) || "—"}</span>
              <span className="text-slate-400">→</span>
              {f.platforms.map((c) => <span key={c} title={platLabel(c)} aria-label={platLabel(c)} className="inline-flex"><PlatformIcon code={c} iconKey={platforms.find((p) => p.value === c)?.icon_key ?? null} size={14} /></span>)}
              {curPreset.time && <span className="text-slate-400">· {curPreset.time}</span>}
              <button type="button" onClick={() => { userPicked.current = true; setPresetSel("custom"); }} className="ml-auto font-medium text-violet-700 hover:underline">{t("ปรับเอง", "Adjust")}</button>
            </div>
          )}
          {presetSel === "custom" && (
            <div className="mt-2 rounded-lg border border-slate-200 p-2.5">
              <TypePlatformChips postTypes={f.post_types} platforms={f.platforms} all={platforms} onChange={(v) => { userPicked.current = true; upd(v); }} />
              <div className="mt-2 flex justify-end">
                <button type="button" onClick={() => setSavePresetOpen(true)} disabled={!f.post_types.length && !f.platforms.length}
                  className="h-7 px-2.5 rounded-lg border border-violet-300 text-[11px] font-medium text-violet-800 hover:bg-violet-50 disabled:opacity-40"><Icon value="i:plus" size={11} className="mr-0.5" />{t("บันทึกเป็นชุดใหม่", "Save as a new set")}</button>
              </div>
            </div>
          )}
          {hints.length > 0 && (
            <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 space-y-0.5">
              {hints.map((h) => { const left = Math.max(0, h.goal - h.count); return (
                <div key={h.target.id} className="flex items-center gap-2 text-xs">
                  <Icon value="i:target" className="text-slate-400" />
                  <span className="text-slate-600 truncate">{t("เป้าเดือนนี้", "This month")} · {h.label}</span>
                  <span className={`ml-auto shrink-0 tabular-nums font-medium ${left ? "text-amber-700" : "text-emerald-700"}`}>
                    {h.count}/{h.goal} {left ? t(`· ขาด ${left}`, `· ${left} to go`) : "✓"}
                  </span>
                </div>
              ); })}
            </div>
          )}
        </div>

        {/* ④ ซ้าย = รูปที่จะโพสต์จริง · ขวา = อ้างอิง (Ctrl+V วางได้ทุกที่ในป๊อป เข้าช่องอ้างอิง) · มือถือเรียงลงมา รูปจริงก่อน */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-slate-200 p-3"><RealMediaBox value={media} onChange={setMedia} platforms={f.platforms} story={f.post_types.length > 0 && f.post_types.every((x) => x === "story")} productCode={f.products[0]?.code}
          loading={!mediaOrig && !mediaErr} error={mediaErr} onRetry={() => setMediaTry((n) => n + 1)} /></div>
        <div className="min-w-0 rounded-xl border border-slate-200 p-3"><RefBox productCode={f.products[0]?.code} value={{ images: f.refKeys, links: f.refLinks, notes: f.refNotes }} brandId={f.brand_id || null}
          onChange={(p) => upd({ ...(p.images ? { refKeys: p.images } : {}), ...(p.links ? { refLinks: p.links } : {}), ...(p.notes ? { refNotes: p.notes } : {}) })} /></div>
        </div>

        {/* ⑤ บรีฟ / ไอเดีย */}
        <div>
          <span className={label}>{t("บรีฟ / ไอเดีย", "Brief / idea")}</span>
          <div className="mt-1"><RichTextEditor toolbar="compact" value={f.brief} onChange={(v) => upd({ brief: v })} minHeight={66} placeholder={t("ถ่ายอะไร เล่าอะไร ใช้มุมไหน", "What to shoot, what to say")} /></div>
        </div>

        {task && (
          <div className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1.5 text-xs text-sky-800 flex items-center gap-1.5">
            <Icon value="i:link" />{t("ผูกกับงาน", "Linked to task")}: <span className="font-medium truncate">{task.title}</span>
          </div>
        )}
        {/* ⑦ คนทำ — ทุกแผน (UserPicker · แจ้งกระดิ่งเมื่อเปลี่ยนคน) · วันส่งเฉพาะมอบจากงาน */}
        <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2.5 space-y-2">
          <div className={`grid grid-cols-1 gap-2 ${showDue ? "sm:grid-cols-2" : ""}`}>
            <div>
              <span className={label}>{t("คนทำ", "Assignee")}</span>
              <div className="mt-1"><UserPicker value={f.assignee} onChange={(v) => upd({ assignee: v })} disableCreate placeholder={t("เลือกคนทำ… (ไม่บังคับ)", "Pick a person… (optional)")} /></div>
            </div>
            {showDue && (
              <div>
                <span className={label}>{t("ส่งงานภายใน", "Due by")}</span>
                <div className="mt-1"><DateInput value={f.due} onChange={(v) => upd({ due: v })} className="w-full" /></div>
              </div>
            )}
          </div>
          {f.assignee && (f.assignee.id !== orig.assignee?.id) && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={notifyOn} onChange={(e) => setNotifyOn(e.target.checked)} />
              {t("แจ้งเตือนคนทำ (กระดิ่ง) — กดแล้วเปิดการ์ดในปฏิทิน", "Notify the assignee (bell) — opens the card in the calendar")}
            </label>
          )}
        </div>
      </div>
      )}
      {savePresetOpen && <PresetEditModal open platforms={platforms} onClose={() => setSavePresetOpen(false)}
        initial={{ post_types: f.post_types, platforms: f.platforms, time: timeTouched && f.date ? f.time : "", job_type: f.jobType ?? "" }}
        onSaved={(p) => { setPresetSel(p.id); setLastPreset(p.id); }} />}
      {manageOpen && <ManagePresetsModal open platforms={platforms} onClose={() => setManageOpen(false)} />}
      {manageJobsOpen && <ManageJobTypesModal open onClose={() => setManageJobsOpen(false)} />}
    </ERPModal>
  );
}
