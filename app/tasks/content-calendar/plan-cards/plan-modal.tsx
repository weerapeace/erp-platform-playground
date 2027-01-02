"use client";
// ============================================================
// 🧭 ป๊อปแผนในปฏิทินคอนเทนต์
//   view = "ข้อมูลแผน" แบบอ่านอย่างเดียว (เจ้าของสั่ง 2026-12-15): ขวา = รูปจริง + รูปอ้างอิงใหญ่ + บรีฟ · ซ้าย = ข้อมูลย่อ → ปุ่ม แก้ไข · สร้างของจริง · ลบ · ปิด
//   แก้ไข = ป๊อปเดียวกับสร้างคอนเทนต์ (ContentCreateModal · เจ้าของสั่งรวมป๊อป 2027-01-02) — ห้ามทำฟอร์มแผนแยกอีก
// ============================================================
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { ImageLightbox } from "@/components/image-lightbox";
import { r2ImageUrl } from "@/lib/r2-image";
import { sanitizeRichHtml } from "@/lib/sanitize-html";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { splitPostTypes, postTypeLabel } from "@/lib/creative-tasks";
import { formatDate } from "@/lib/date";
import { noteToHtml, isEmptyNote } from "@/lib/rich-note";
import { updateContent, listContentAttachments, type BrandOption, type ContentItem } from "../../data";
import { findJobType } from "@/lib/content-job-types";
import { JobTypeTag, useJobTypes } from "./job-types";
import { RealMediaBox } from "../../content/real-media-box";
import { mediaFromAttachments, type RealMedia } from "@/lib/content-real-media";
import type { PlatformOpt } from "../../use-options";
import type { TargetRow } from "./use-plan-targets";
import { BriefRefSlots } from "../../content/brief-ref-slots";
import { ContentCreateModal } from "../../content/content-create-modal";

type Props = {
  onClose: () => void;
  item: ContentItem;
  brands: BrandOption[]; platforms: PlatformOpt[]; campaigns: { id: string; name: string }[];
  /** เป้าเดือนของวันที่เลือก (ทุกแบรนด์ — ป๊อปกรองเอง) */
  targets: (brandId: string, ym: string) => TargetRow[];
  onSaved: (r: { id: string; real: boolean; created: boolean }) => void;
  onDelete?: (id: string) => void;
  /** เปิดแบบอ่านอย่างเดียวก่อน · กด แก้ไข = สลับเป็นฟอร์ม */
  view?: boolean;
};

export function PlanModal({ view, ...p }: Props) {
  const toast = useToast();
  const [editing, setEditing] = useState(!view);
  useEffect(() => { setEditing(!view); }, [view, p.item]);
  if (!editing) return <PlanView {...p} setEditing={setEditing} />;
  return <ContentCreateModal open item={p.item} onClose={p.onClose} brands={p.brands} campaigns={p.campaigns} targets={p.targets} onDelete={p.onDelete} quiet
    pushToast={(type, m) => toast.show(m, type)} onCreated={(r) => p.onSaved({ id: r.id, real: !r.plan, created: false })} />;
}

function PlanView({ onClose, item, brands, platforms, onSaved, onDelete, setEditing }: Omit<Props, "view"> & { setEditing: (v: boolean) => void }) {
  const t = useT();
  const toast = useToast();
  const { all: jobTypesAll } = useJobTypes();
  const [viewImg, setViewImg] = useState(0);   // รูปที่เลือกอยู่
  const [lbIdx, setLbIdx] = useState(-1);      // ตัวดูรูปกลาง (-1 = ปิด)
  const [saving, setSaving] = useState(false);
  const [media, setMedia] = useState<RealMedia[]>([]);
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [mediaTry, setMediaTry] = useState(0);
  useEffect(() => {
    let alive = true;
    setMediaErr(null);
    listContentAttachments(item.id).then((a) => { if (alive) setMedia(mediaFromAttachments(a, item.platform_images?._order)); })
      .catch((e) => { if (alive) setMediaErr((e as Error).message); });
    return () => { alive = false; };
  }, [item, mediaTry]);
  const a = item.assignees?.[0];
  const f = {
    title: item.title ?? "", brand_id: item.brand_id ?? "", date: item.scheduled_at?.slice(0, 10) ?? "", time: item.scheduled_at?.slice(11, 16) ?? "", brief: noteToHtml(item.brief),
    post_types: splitPostTypes(item.post_type), platforms: item.platforms ?? [], refKeys: item.ref_image_keys ?? [], refLinks: item.ref_links ?? [], refNotes: item.ref_notes ?? {},
    assignee: { name: a?.name ?? item.assignee_label ?? "" }, due: item.due_date ?? "",
    products: (item.products ?? []).length
      ? item.products!.map((r) => ({ id: r.sku_id ?? r.parent_sku_id ?? "", code: r.sku_code ?? r.parent_code ?? "", name: r.sku_name ?? r.parent_name ?? "", image_url: r.parent_image_url ?? null }))
      : item.parent_sku_id ? [{ id: item.parent_sku_id, code: item.parent_sku_code ?? "", name: item.parent_sku_name ?? "", image_url: item.parent_sku_image_url ?? null }] : [],
  };
  const curJob = findJobType(jobTypesAll, item.job_type ?? null);
  const platLabel = (c: string) => platforms.find((x) => x.value === c)?.label ?? c;
  const makeReal = async () => {
    setSaving(true);
    try { await updateContent(item.id, { plan_state: null }); onSaved({ id: item.id, real: true, created: false }); }
    catch (e) { toast.error((e as Error).message); setSaving(false); }
  };
    // 🖼 ข้อมูลแผน (เจ้าของเลือก 2026-12-15): ขวา = รูปอ้างอิงใหญ่ + แถบรูปเล็ก + โน้ตต่อรูป + บรีฟเต็ม · ซ้าย = ข้อมูลแผนย่อตัวเล็ก · มือถือ = รูป/บรีฟขึ้นก่อน
    const k = "text-[10px] uppercase tracking-wide text-slate-400";
    const v = "text-xs text-slate-700";
    const brand = brands.find((b) => b.id === f.brand_id);
    const imgs = f.refKeys;
    const cur = imgs[Math.min(viewImg, Math.max(0, imgs.length - 1))];
    const curNote = cur ? f.refNotes[cur] : "";
    const hasBrief = !isEmptyNote(f.brief);
  return (
    <ERPModal open onClose={onClose} size="xl" title={t("ข้อมูลแผน", "Plan details")}
      footer={
        <div className="flex flex-wrap items-center gap-2 w-full">
          {onDelete && <button type="button" onClick={() => onDelete(item.id)} className="h-9 px-3 rounded-lg border border-rose-200 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" className="mr-1" />{t("ลบแผน", "Delete plan")}</button>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
          <button type="button" onClick={() => void makeReal()} disabled={saving} title={t("เปลี่ยนแผนนี้เป็นโพสต์จริงในปฏิทินทันที (ย้อนกลับได้จากแจ้งผลมุมจอ)", "Turns this plan into a real post on the calendar now (undo from the toast)")}
            className="h-9 px-3 rounded-lg border border-violet-300 bg-white text-sm font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-60">{saving ? t("กำลังบันทึก…", "Saving…") : t("สร้างของจริง", "Create real post")}</button>
          <button type="button" onClick={() => setEditing(true)} className="h-9 px-4 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:edit" className="mr-1" />{t("แก้ไข", "Edit")}</button>
        </div>
      }>
      <div className="grid grid-cols-1 lg:grid-cols-[210px_minmax(0,1fr)] gap-4">
        {/* ซ้าย: ข้อมูลแผนย่อ */}
        <div className="order-2 lg:order-1 space-y-2 lg:border-r lg:border-slate-100 lg:pr-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-dashed border-violet-400 bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700">{t("แผน · ยังไม่เป็นโพสต์จริง", "Plan · not a real post yet")}</span>
            {item.content_no && <span className="font-mono text-[10px] text-slate-400">{item.content_no}</span>}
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
          {item.task_id && (
            <div><div className={k}>{t("ผูกกับงาน", "Linked task")}</div>
              <a href={`/tasks?task=${encodeURIComponent(item.task_id)}`} target="_blank" rel="noopener" className="text-xs text-sky-700 hover:underline"><Icon value="i:link" className="mr-1" />{[item.task_no, item.task_label].filter(Boolean).join(" · ") || t("เปิดงาน", "Open task")}</a></div>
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
            <button type="button" onClick={() => setEditing(true)} className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-violet-400 hover:text-violet-700">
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
    </ERPModal>
  );
}
