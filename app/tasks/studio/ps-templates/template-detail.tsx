"use client";

/** 🖼 แผงใช้เทมเพลต: เลือกขนาด → ใส่รูป → เลือกคำ → สีหลัก → ส่งไป Photoshop หรือโหลด PSD จาก Google Drive */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { AssetPicker } from "@/components/asset-picker";
import { SkuPicker } from "@/components/pickers";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { SearchableSelect } from "@/components/searchable-select";
import { ListDetailBody, ListDetailFooter } from "@/components/list-detail-layout";
import { ImageDropBox, resizeAndCap, useUploadResize } from "@/components/upload-resize";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { StudioListRow } from "@/lib/creative-studio";
import { psdDownloadHref, type JobPhoto, type PsdJob, type PsdTemplate } from "@/lib/studio-psd-templates";
import { bkkToday, mergeTheme, sortFestivals, themeWhen, type StudioTheme } from "@/lib/studio-themes";
import { studioWrite } from "../use-studio";
import { WhenBadge } from "../themes/when-badge";
import { TemplatePreview } from "./template-preview";
import { WordBank } from "./word-bank";
import type { TplCan } from "./use-ps-templates";

const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const IN = "w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-violet-500 focus:outline-none";
export type Draft = { jobId: string | null; size_key: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; project_id: string; title: string; brand_theme_id: string; festival_id: string };
export const newDraft = (tpl: PsdTemplate): Draft => ({ jobId: null, size_key: tpl.sizes[0]?.key ?? "", photos: {}, words: {}, color: null, project_id: "", title: "", brand_theme_id: "", festival_id: "" });
export const draftOfJob = (j: PsdJob, edit: boolean): Draft => ({ jobId: edit ? j.id : null, size_key: j.size_key, photos: j.photos, words: j.words, color: j.color, project_id: j.project_id ?? "", title: j.title, brand_theme_id: j.theme?.brand_theme_id ?? "", festival_id: j.theme?.festival_id ?? "" });

export function TemplateDetail({ tpl, draft, onDraft, can, projects, themes, onSent, onLesson, onEdit, onApprove, onUnpublish, onDelete }: {
  tpl: PsdTemplate; draft: Draft; onDraft: (d: Draft) => void; can: TplCan; projects: StudioListRow[]; themes: StudioTheme[];
  onSent: () => void; onLesson: () => void; onEdit: () => void; onApprove: () => void; onUnpublish: () => void; onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  const rz = useUploadResize("gift_card", { initial: 2400 });
  const size = tpl.sizes.find((s) => s.key === draft.size_key) ?? tpl.sizes[0];
  const [slot, setSlot] = useState("1");
  const [lib, setLib] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const project = projects.find((p) => p.id === draft.project_id) ?? null;
  const set = (p: Partial<Draft>) => onDraft({ ...draft, ...p });
  useEffect(() => { setSlot("1"); setMore(false); }, [tpl.id]);
  const brandThemes = themes.filter((x) => x.kind === "brand"), festivals = sortFestivals(themes.filter((x) => x.kind === "festival"), bkkToday());
  const brandTheme = brandThemes.find((x) => x.id === draft.brand_theme_id) ?? null, festival = festivals.find((x) => x.id === draft.festival_id) ?? null, theme = mergeTheme(brandTheme, festival);
  const themeWords = [...(festival?.words ?? []), ...(brandTheme?.words ?? [])];

  const putPhotos = (add: Record<string, JobPhoto>) => {
    const photos = { ...draft.photos, ...add };
    set({ photos });
    const empty = size.slots.find((s) => !photos[s.n]);
    if (empty) setSlot(empty.n);
  };
  const upload = async (files: File[]) => {
    const d = await rz.resolve();
    if (!d) return;
    // รูปแรกลงช่องที่เลือก รูปถัดไปลงช่องว่างที่เหลือ
    const order = [slot, ...size.slots.map((s) => s.n).filter((n) => n !== slot && !draft.photos[n])];
    const add: Record<string, JobPhoto> = {};
    setBusy("upload");
    try {
      for (let i = 0; i < Math.min(files.length, order.length); i++) {
        const out = await resizeAndCap(files[i], d, "long"), fd = new FormData();
        fd.append("file", out.file); fd.append("title", files[i].name); fd.append("tags", "Creative Studio");
        const res = await apiFetch("/api/assets", { method: "POST", body: fd }), j = await res.json().catch(() => ({}));
        if (!res.ok || j.error || !j.data?.r2_key) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
        add[order[i]] = { key: j.data.r2_key as string, label: files[i].name };
      }
      if (files.length > order.length) toast.info(t(`แบบนี้ใช้ ${size.slots.length} รูป ที่เกินมาไม่ได้ใช้`, `This design uses ${size.slots.length} photo(s); the extra ones were not used`));
    } catch (e) { toast.error((e as Error).message); }
    finally { if (Object.keys(add).length) putPhotos(add); setBusy(null); }
  };

  const urls = useMemo(() => Object.fromEntries(Object.entries(draft.photos).map(([n, p]) => [n, r2ImageUrl(p.key, 1200) ?? ""])), [draft.photos]);
  const missing = size?.slots.filter((s) => !draft.photos[s.n]) ?? [];
  const send = async () => {
    if (missing.length) { toast.warning(t(`ใส่รูปช่อง ${missing.map((s) => s.n).join(", ")} ก่อน`, `Add photo ${missing.map((s) => s.n).join(", ")} first`)); setSlot(missing[0].n); return; }
    setBusy("send");
    const body = { template_id: tpl.id, size_key: size.key, title: draft.title, project_id: draft.project_id || null, photos: draft.photos, words: draft.words, color: draft.color, brand_theme_id: brandTheme?.id ?? null, festival_id: festival?.id ?? null };
    try {
      if (draft.jobId) { await studioWrite(`/api/studio/psd-jobs/${draft.jobId}`, "PATCH", { action: "edit", ...body }); toast.success(t("แก้งานแล้ว รออยู่ในคิว Photoshop", "Job updated and waiting for Photoshop")); }
      else {
        const j = await studioWrite<{ data: PsdJob }>("/api/studio/psd-jobs", "POST", body);
        toast.undo(phone ? t("ส่งไปรอที่คอมแล้ว เปิดแผง ISG Studio ใน Photoshop", "Sent. Open the ISG Studio panel in Photoshop on your computer") : t("ส่งแล้ว เปิดแผง ISG Studio ใน Photoshop แล้วกด \"ใส่รูปให้\"", "Sent. Open the ISG Studio panel in Photoshop and press \"ใส่รูปให้\""),
          async () => { await studioWrite(`/api/studio/psd-jobs/${j.data.id}`, "PATCH", { action: "cancel" }); onSent(); });
      }
      onDraft({ ...draft, jobId: null });
      onSent();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  if (!size) return <ListDetailBody><p className="text-sm text-slate-500">{t("เทมเพลตนี้ยังไม่มีไฟล์", "This template has no files yet")}</p></ListDetailBody>;
  const main = size.texts.filter((x) => /หัวเรื่อง|คำกลาง|ตัวอักษรสติกเกอร์|คอลเลกชัน/.test(x.label)), rest = size.texts.filter((x) => !main.includes(x));
  const field = (x: (typeof size.texts)[number]) => {
    const v = draft.words[x.id] ?? x.text, on = (val: string) => { const words = { ...draft.words }; if (!val.trim() || val === x.text) delete words[x.id]; else words[x.id] = val; set({ words }); };
    return (
      <label key={x.id} className="min-w-0 text-[12px] text-slate-500">{t(x.label, x.label_en || x.label)}
        {x.text.includes("\n") ? <textarea rows={3} className={IN} maxLength={300} defaultValue={v} key={`${x.id}${v}`} onBlur={(e) => on(e.target.value)} /> : <TextBox value={v} onChange={on} />}
      </label>
    );
  };
  return (
    <>
      <ListDetailBody className="space-y-4 p-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-800">{t(tpl.name, tpl.name_en || tpl.name)}{tpl.status === "draft" && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-normal text-amber-800">{t("ร่าง รออนุมัติ", "Draft, waiting for approval")}</span>}</h2>
            {tpl.note && <p className="text-[13px] text-slate-500">{t(tpl.note, tpl.note_en || tpl.note)}</p>}
          </div>
          {tpl.lesson.length > 0 && <button type="button" className={BTN} onClick={onLesson}><Icon name="sparkles" /> {t("สอนทำ", "How it's made")}</button>}
        </div>
        {(can.edit || can.approve) && (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            {can.approve && tpl.status === "draft" && <button type="button" onClick={onApprove} className="rounded-lg bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-700">{t("เปิดให้ทีมใช้", "Make available to the team")}</button>}
            {can.approve && tpl.status === "live" && <button type="button" onClick={onUnpublish} className="text-slate-500 hover:text-violet-700">{t("เอากลับเป็นร่าง", "Turn back into a draft")}</button>}
            {can.edit && <button type="button" onClick={onEdit} className="text-slate-500 hover:text-violet-700"><Icon name="edit" /> {t("แก้ชื่อ/คำอธิบาย", "Edit details")}</button>}
            {can.edit && (tpl.status === "draft" || can.approve) && <button type="button" onClick={onDelete} className="text-rose-600 hover:underline"><Icon name="trash" /> {t("ลบ", "Delete")}</button>}
          </div>
        )}
        {draft.jobId && <p className="rounded-lg bg-sky-50 p-2 text-[13px] text-sky-800">{t("กำลังแก้งานที่ส่งไว้", "Editing a job you already sent")} · <button type="button" className="underline" onClick={() => onDraft(newDraft(tpl))}>{t("เริ่มงานใหม่แทน", "Start a new job instead")}</button></p>}

        <Choice use="one" value={size.key} onChange={(k) => set({ size_key: k })} options={tpl.sizes.map((s) => ({ key: s.key, label: s.label, hint: `${s.w}×${s.h}` }))} />
        <TemplatePreview templateId={tpl.id} size={size} photos={urls} words={draft.words} color={draft.color} theme={theme} />

        {can.edit && themes.length > 0 && <section className="space-y-1.5">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("ธีม (ไม่เลือกก็ได้)", "Theme (optional)")}</h3><Link href="/tasks/studio/themes" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700"><Icon name="palette" /> {t("ตั้งธีมประจำ", "Set up themes")}</Link></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 text-[12px] text-slate-500">{t("แบรนด์", "Brand")}<SearchableSelect value={brandTheme?.id ?? ""} onChange={(v) => set({ brand_theme_id: v, color: null })} options={[{ value: "", label: t("ไม่ใช้", "None") }, ...brandThemes.map((x) => ({ value: x.id, label: t(x.name, x.name_en || x.name) }))]} /></div>
            <div className="min-w-0 text-[12px] text-slate-500">{t("เทศกาล", "Festival")}<SearchableSelect value={festival?.id ?? ""} onChange={(v) => set({ festival_id: v, color: null })} options={[{ value: "", label: t("ไม่ใช้", "None") }, ...festivals.map((x) => ({ value: x.id, label: `${t(x.name, x.name_en || x.name)}${themeWhen(x, bkkToday()).when === "now" ? t(" · ช่วงนี้", " · now") : ""}` }))]} /></div>
          </div>
          {festival && <WhenBadge theme={festival} />}
          {brandTheme && festival && <p className="text-[12px] text-slate-500">{festival.font_from_brand ? t("สีและแสงตามเทศกาล ฟอนต์ตามแบรนด์", "Festival colours and light, brand fonts") : t("ใช้ทั้งสี แสง และฟอนต์ตามเทศกาล", "Colours, light and fonts all come from the festival")}</p>}
        </section>}

        {can.edit && <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-700">{t("1. ใส่รูป", "1. Add photos")}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {size.slots.map((s) => {
              const p = draft.photos[s.n];
              return (
                <div key={s.n} className={`flex items-center gap-2 rounded-lg border p-1.5 ${slot === s.n ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-pressed={slot === s.n} onClick={() => setSlot(s.n)}>
                    {p // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r2ImageUrl(p.key, 160) ?? ""} alt="" className="h-14 w-11 shrink-0 rounded object-cover" />
                      : <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-slate-400">{s.n}</span>}
                    <span className="min-w-0 text-[13px] text-slate-700">{t(s.th, s.en)}</span>
                  </button>
                  {p && <button type="button" aria-label={t("เอารูปออก", "Remove photo")} title={t("เอารูปออก", "Remove photo")} className="p-1 text-slate-400 hover:text-rose-600" onClick={() => { const photos = { ...draft.photos }; delete photos[s.n]; set({ photos }); setSlot(s.n); toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => set({ photos: draft.photos })); }}><Icon name="x" /></button>}
                </div>
              );
            })}
          </div>
          <ImageDropBox rz={rz} busy={busy === "upload"} onFiles={(f) => void upload(f)} title={busy === "upload" ? t("กำลังอัปโหลด…", "Uploading…") : t(`โยนรูปลงช่อง ${slot}`, `Drop a photo for slot ${slot}`)}
            extra={<button type="button" className={BTN} onClick={() => setLib(true)}><Icon name="library" /> {t("จากคลังรูป", "From the library")}</button>} />
          <SkuPicker value={null} placeholder={t("หรือใช้รูปสินค้า: ค้นรหัส SKU", "Or use a product photo: search SKU")} onChange={(v) => {
            if (!v) return;
            if (!v.image_key) { toast.error(t(`${v.code} ยังไม่มีรูป`, `${v.code} has no photo yet`)); return; }
            putPhotos({ [slot]: { key: v.image_key, label: v.code } });
          }} />
          {!!project?.products.some((p) => p.image_key) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">{t("รูปในโปรเจกต์นี้", "Photos in this project")}
              {project.products.filter((p) => p.image_key).map((p) => (
                <button key={p.id} type="button" title={`${p.code} ${p.name}`} onClick={() => putPhotos({ [slot]: { key: p.image_key as string, label: p.code } })} className="h-12 w-12 overflow-hidden rounded border border-slate-200 hover:border-violet-500">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r2ImageUrl(p.image_key, 120) ?? ""} alt={p.code} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </section>}

        {can.edit && <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("2. เลือกคำ", "2. Choose the words")}</h3>
            {Object.keys(draft.words).length > 0 && <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700" onClick={() => { set({ words: {} }); toast.undo(t("กลับไปใช้คำของแบบแล้ว", "Back to the original words"), () => set({ words: draft.words })); }}>{t("ใช้คำของแบบ", "Use the original words")}</button>}</div>
          <WordBank texts={size.texts} canEdit={can.edit} themeWords={themeWords} themeName={theme ? t(theme.name, theme.name_en) : ""} onApply={(w, title) => { const words = { ...draft.words, ...w }; for (const x of size.texts) if (words[x.id] === x.text) delete words[x.id]; set({ words, title: draft.title || title }); }} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{main.map(field)}</div>
          {rest.length > 0 && <button type="button" className="text-[13px] text-violet-700 hover:underline" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? t("ซ่อนคำเล็ก ๆ", "Hide small text") : t(`แก้คำเล็ก ๆ อีก ${rest.length} จุด`, `Edit ${rest.length} smaller texts`)}</button>}
          {more && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{rest.map(field)}</div>}
        </section>}

        {can.edit && <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("3. สีหลัก", "3. Main colour")}</h3><span className="h-5 w-5 rounded border border-slate-300" style={{ background: draft.color ?? theme?.colors.main ?? size.color ?? "#fff" }} />
            {draft.color && <button type="button" className="text-[12px] text-slate-500 hover:text-violet-700" onClick={() => set({ color: null })}>{theme ? t("ใช้สีของธีม", "Use the theme colour") : t("ใช้สีของแบบ", "Use the original colour")}</button>}</div>
          <ColorFamilyPicker set="general" value={draft.color ? { color: draft.color, th: "", en: "" } : null} allowClear={false} onChange={(v) => set({ color: v ? v.color.toLowerCase() : null })} />
        </section>}

        {can.edit && <section className="grid gap-2 sm:grid-cols-2">
          <label className="text-[12px] text-slate-500">{t("ชื่องาน", "Job name")}<input className={IN} maxLength={80} value={draft.title} placeholder={t(tpl.name, tpl.name_en || tpl.name)} onChange={(e) => set({ title: e.target.value })} /></label>
          <div className="text-[12px] text-slate-500">{t("โปรเจกต์ (ไม่เลือกก็ได้)", "Project (optional)")}<SearchableSelect value={draft.project_id} placeholder={t("ไม่ผูกโปรเจกต์", "No project")} onChange={(v) => set({ project_id: v })} options={[{ value: "", label: t("ไม่ผูกโปรเจกต์", "No project") }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} /></div>
        </section>}
      </ListDetailBody>
      <ListDetailFooter>
        <div className="flex flex-wrap items-center gap-2">
          <a className={BTN} href={psdDownloadHref(size.psd_file_id, `${tpl.code} ${size.key}`)} title={t("โหลดจาก Google Drive มีรูปนางแบบใส่มาให้ดูเป็นตัวอย่าง", "Downloads from Google Drive, with the model photo already in place")}><Icon name="download" /> {t("โหลด PSD", "Download PSD")}{size.psd_bytes ? <span className="text-[11px] text-slate-400">{Math.round(size.psd_bytes / 1048576)} MB</span> : null}</a>
          {can.edit && <button type="button" disabled={!!busy} onClick={() => void send()} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">
            <Icon name="send" /> {busy === "send" ? t("กำลังส่ง…", "Sending…") : draft.jobId ? t("บันทึกงานที่แก้", "Save changes") : phone ? t("ส่งไปรอที่คอม", "Send to my computer") : t("ส่งไป Photoshop", "Send to Photoshop")}
          </button>}
        </div>
      </ListDetailFooter>
      {lib && <AssetPicker open typeFilter="image" title={t("เลือกรูปใส่เทมเพลต", "Pick a photo for the template")} favoriteKey="studio-template" onClose={() => setLib(false)}
        onSelect={(a) => { setLib(false); const x = a[0]; if (x?.r2_key) putPhotos({ [slot]: { key: x.r2_key, label: x.title ?? x.file_name } }); }} />}
    </>
  );
}

/** ช่องพิมพ์ที่ลบว่างระหว่างพิมพ์ได้ — ส่งค่าเมื่อไม่ว่าง · ออกจากช่องตอนว่าง = กลับคำเดิม */
function TextBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input className={IN} maxLength={120} value={v} onChange={(e) => { setV(e.target.value); if (e.target.value.trim()) onChange(e.target.value); }} onBlur={() => { if (!v.trim()) { onChange(""); setV(value); } }} />;
}
