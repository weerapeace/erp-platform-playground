"use client";

/** 🖼 ชิ้นส่วนที่หน้าใช้เทมเพลตแผ่นเดียว (template-detail) กับอัลบั้ม (album-detail) ใช้ร่วมกัน */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { SearchableSelect } from "@/components/searchable-select";
import type { StudioListRow } from "@/lib/creative-studio";
import { firstPages } from "@/lib/studio-album";
import { NO_ADJUST, type JobLettering, type Lettering, type LetteringAdjust } from "@/lib/studio-lettering";
import type { JobPage, JobPhoto, PsdJob, PsdTemplate, PvScene } from "@/lib/studio-psd-templates";
import { bkkToday, mergeTheme, sortFestivals, themeWhen, type AppliedTheme, type StudioTheme } from "@/lib/studio-themes";
import { WhenBadge } from "../themes/when-badge";
import type { TplCan } from "./use-ps-templates";

export const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
export const IN = "w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-violet-500 focus:outline-none";
export type Draft = { jobId: string | null; size_key: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; project_id: string; title: string; brand_theme_id: string; festival_id: string; pages: JobPage[]; lettering: DraftLettering | null; /** ขนาดที่จะส่งพร้อมกัน · null = ค่าเริ่ม (startSizes) */ send: string[] | null };
/** ตัวหนังสือแต่งที่เลือกในร่าง (ตำแหน่งจริงคิดตอนวาด/ส่ง ตามขนาดที่เลือก) · by = ปรับแยกแต่ละขนาด · typed = วาดใหม่เปลี่ยนสีได้ */
export type DraftLettering = Pick<JobLettering, "id" | "key" | "label" | "width" | "height"> & { by: Record<string, LetteringAdjust>; typed: boolean };
export const adjustFor = (l: DraftLettering, size: string): LetteringAdjust => l.by[size] ?? NO_ADJUST;
export const draftLettering = (x: Lettering): DraftLettering => ({ id: x.id, key: x.r2_key, label: [x.line1, x.line2].filter(Boolean).join(" "), width: x.width, height: x.height, by: {}, typed: x.kind === "typed" });
export const newDraft = (tpl: PsdTemplate): Draft => ({ jobId: null, size_key: tpl.sizes[0]?.key ?? "", photos: {}, words: {}, color: null, project_id: "", title: "", brand_theme_id: "", festival_id: "", pages: firstPages(tpl.sizes[0]?.pages ?? []), lettering: null, send: null });
export const draftOfJob = (j: PsdJob, edit: boolean): Draft => ({ jobId: edit ? j.id : null, size_key: j.size_key, photos: j.photos, words: j.words, color: j.color, project_id: j.project_id ?? "", title: j.title, brand_theme_id: j.theme?.brand_theme_id ?? "", festival_id: j.theme?.festival_id ?? "", pages: j.pages ?? [], lettering: j.lettering && { id: j.lettering.id, key: j.lettering.key, label: j.lettering.label, width: j.lettering.width, height: j.lettering.height, by: { [j.size_key]: j.lettering.adjust }, typed: false }, send: [j.size_key] });

/** ธีมที่เลือกในร่าง → ธีมรวม + คำประจำธีม */
export function useDraftTheme(themes: StudioTheme[], draft: Draft) {
  const brandThemes = themes.filter((x) => x.kind === "brand"), festivals = sortFestivals(themes.filter((x) => x.kind === "festival"), bkkToday());
  const brandTheme = brandThemes.find((x) => x.id === draft.brand_theme_id) ?? null, festival = festivals.find((x) => x.id === draft.festival_id) ?? null, theme = mergeTheme(brandTheme, festival);
  const themeWords = [...(festival?.words ?? []), ...(brandTheme?.words ?? [])];
  return { brandThemes, festivals, brandTheme, festival, theme, themeWords };
}

export function DetailHead({ tpl, can, editing, onNew, onLesson, onEdit, onApprove, onUnpublish, onDelete }: { tpl: PsdTemplate; can: TplCan; editing: boolean; onNew: () => void; onLesson: () => void; onEdit: () => void; onApprove: () => void; onUnpublish: () => void; onDelete: () => void }) {
  const t = useT();
  return (
    <>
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
      {editing && <p className="rounded-lg bg-sky-50 p-2 text-[13px] text-sky-800">{t("กำลังแก้งานที่ส่งไว้", "Editing a job you already sent")} · <button type="button" className="underline" onClick={() => onNew()}>{t("เริ่มงานใหม่แทน", "Start a new job instead")}</button></p>}
    </>
  );
}

export function ThemePick({ th, draft, set }: { th: ReturnType<typeof useDraftTheme>; draft: Draft; set: (p: Partial<Draft>) => void }) {
  const t = useT(), { brandThemes, festivals, brandTheme, festival } = th;
  return (
        <section className="space-y-1.5">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("ธีม (ไม่เลือกก็ได้)", "Theme (optional)")}</h3><Link href="/tasks/studio/themes" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700"><Icon name="palette" /> {t("ตั้งธีมประจำ", "Set up themes")}</Link></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 text-[12px] text-slate-500">{t("แบรนด์", "Brand")}<SearchableSelect value={brandTheme?.id ?? ""} onChange={(v) => set({ brand_theme_id: v, color: null })} options={[{ value: "", label: t("ไม่ใช้", "None") }, ...brandThemes.map((x) => ({ value: x.id, label: t(x.name, x.name_en || x.name) }))]} /></div>
            <div className="min-w-0 text-[12px] text-slate-500">{t("เทศกาล", "Festival")}<SearchableSelect value={festival?.id ?? ""} onChange={(v) => set({ festival_id: v, color: null })} options={[{ value: "", label: t("ไม่ใช้", "None") }, ...festivals.map((x) => ({ value: x.id, label: `${t(x.name, x.name_en || x.name)}${themeWhen(x, bkkToday()).when === "now" ? t(" · ช่วงนี้", " · now") : ""}` }))]} /></div>
          </div>
          {festival && <WhenBadge theme={festival} />}
          {brandTheme && festival && <p className="text-[12px] text-slate-500">{festival.font_from_brand ? t("สีและแสงตามเทศกาล ฟอนต์ตามแบรนด์", "Festival colours and light, brand fonts") : t("ใช้ทั้งสี แสง และฟอนต์ตามเทศกาล", "Colours, light and fonts all come from the festival")}</p>}
        </section>
  );
}

/** scenes = สีฉากแนะนำของแบบที่เปลี่ยนสีฉากได้ */
export function ColorPick({ draft, set, theme, base, scenes = [] }: { draft: Draft; set: (p: Partial<Draft>) => void; theme: AppliedTheme | null; base: string | null; scenes?: PvScene[] }) {
  const t = useT(), now = (draft.color ?? theme?.colors.main ?? base ?? "").toLowerCase();
  return (
        <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{scenes.length ? t("3. สีฉาก", "3. Scene colour") : t("3. สีหลัก", "3. Main colour")}</h3><span className="h-5 w-5 rounded border border-slate-300" style={{ background: draft.color ?? theme?.colors.main ?? base ?? "#fff" }} />
            {draft.color && <button type="button" className="text-[12px] text-slate-500 hover:text-violet-700" onClick={() => set({ color: null })}>{theme ? t("ใช้สีของธีม", "Use the theme colour") : t("ใช้สีของแบบ", "Use the original colour")}</button>}</div>
          {scenes.length > 0 && <div className="flex flex-wrap gap-1.5">{scenes.map((c) => (
            <button key={c.color} type="button" aria-pressed={now === c.color} onClick={() => set({ color: c.color === base && !theme ? null : c.color })} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] ${now === c.color ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-300 bg-white text-slate-700 hover:border-violet-400"}`}><span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: c.color }} />{t(c.th, c.en)}</button>
          ))}</div>}
          {scenes.length > 0 && <p className="text-[12px] text-slate-500">{t("เลือกสีที่ต่างจากสินค้า สินค้าจะเด่นขึ้น ตัวหนังสือสลับอ่อน/เข้มให้เอง", "Pick a colour that differs from the product so it stands out. The text turns light or dark by itself.")}</p>}
          <ColorFamilyPicker set="general" value={draft.color ? { color: draft.color, th: "", en: "" } : null} allowClear={false} onChange={(v) => set({ color: v ? v.color.toLowerCase() : null })} />
        </section>
  );
}

export function JobFields({ tpl, draft, set, projects }: { tpl: PsdTemplate; draft: Draft; set: (p: Partial<Draft>) => void; projects: StudioListRow[] }) {
  const t = useT();
  return (
        <section className="grid gap-2 sm:grid-cols-2">
          <label className="text-[12px] text-slate-500">{t("ชื่องาน", "Job name")}<input className={IN} maxLength={80} value={draft.title} placeholder={t(tpl.name, tpl.name_en || tpl.name)} onChange={(e) => set({ title: e.target.value })} /></label>
          <div className="text-[12px] text-slate-500">{t("โปรเจกต์ (ไม่เลือกก็ได้)", "Project (optional)")}<SearchableSelect value={draft.project_id} placeholder={t("ไม่ผูกโปรเจกต์", "No project")} onChange={(v) => set({ project_id: v })} options={[{ value: "", label: t("ไม่ผูกโปรเจกต์", "No project") }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} /></div>
        </section>
  );
}

/** ช่องพิมพ์ที่ลบว่างระหว่างพิมพ์ได้ — ส่งค่าเมื่อไม่ว่าง · ออกจากช่องตอนว่าง = กลับคำเดิม */
export function TextBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input className={IN} maxLength={120} value={v} onChange={(e) => { setV(e.target.value); if (e.target.value.trim()) onChange(e.target.value); }} onBlur={() => { if (!v.trim()) { onChange(""); setV(value); } }} />;
}
