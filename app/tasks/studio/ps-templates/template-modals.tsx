"use client";

/** 🖼 ป๊อปของคลังเทมเพลต: "สอนทำ" (บทเรียนเอฟเฟกต์ของแบบนั้น) + แก้ชื่อ/คำอธิบาย/บทเรียน */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { GuideReader } from "@/components/help-guides";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import type { PsdTemplate, TplLesson } from "@/lib/studio-psd-templates";
import { studioWrite } from "../use-studio";

export function LessonModal({ tpl, onClose }: { tpl: PsdTemplate; onClose: () => void }) {
  const t = useT();
  const guide = {
    id: tpl.id, guide_key: null, icon: null, category: null, sort_order: 0, title: "",
    description: t("ใช้ตอนอยากปรับเองใน Photoshop หรือทำเอฟเฟกต์เดียวกันกับงานอื่น", "For when you want to adjust things in Photoshop, or use the same effects elsewhere"),
    steps: tpl.lesson.map((l, i) => ({ id: String(i), guide_id: tpl.id, step_no: i + 1, title: t(l.title, l.title_en || l.title), body: t(l.body, l.body_en || l.body), image_r2_key: null, link_url: null, link_label: null })),
  };
  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="studio-tpl-lesson" title={t(`สอนทำ — ${tpl.name}`, `How it's made — ${tpl.name_en || tpl.name}`)}>
      <GuideReader guide={guide as unknown as Parameters<typeof GuideReader>[0]["guide"]} />
    </ERPModal>
  );
}

const IN = "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-violet-500 focus:outline-none";
export function EditTemplateModal({ tpl, onClose, onSaved }: { tpl: PsdTemplate; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const init = { name: tpl.name, name_en: tpl.name_en ?? "", note: tpl.note ?? "", note_en: tpl.note_en ?? "", lesson: tpl.lesson };
  const [v, setV] = useState(init);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(init);
  const les = (i: number, p: Partial<TplLesson>) => setV((x) => ({ ...x, lesson: x.lesson.map((l, k) => (k === i ? { ...l, ...p } : l)) }));
  const save = async () => {
    if (!v.name.trim()) { toast.warning(t("ใส่ชื่อเทมเพลตก่อน", "Enter a template name")); return; }
    setSaving(true);
    try {
      await studioWrite(`/api/studio/psd-templates/${tpl.id}`, "PATCH", v);
      toast.undo(t("บันทึกแล้ว", "Saved"), async () => { await studioWrite(`/api/studio/psd-templates/${tpl.id}`, "PATCH", init); onSaved(); });
      onSaved(); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="studio-tpl-edit" hasUnsavedChanges={dirty} title={t("แก้ข้อมูลเทมเพลต", "Edit template details")}
      footer={<><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} saving={saving} disabled={!dirty} /></>}>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <label className="space-y-1">{t("ชื่อ", "Name (Thai)")}<input className={IN} value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label className="space-y-1">{t("ชื่ออังกฤษ", "Name (English)")}<input className={IN} value={v.name_en} maxLength={80} onChange={(e) => setV({ ...v, name_en: e.target.value })} /></label>
        <label className="space-y-1">{t("เหมาะกับงานแบบไหน", "What it's for (Thai)")}<textarea rows={3} className={IN} value={v.note} maxLength={500} onChange={(e) => setV({ ...v, note: e.target.value })} /></label>
        <label className="space-y-1">{t("คำอธิบายอังกฤษ", "What it's for (English)")}<textarea rows={3} className={IN} value={v.note_en} maxLength={500} onChange={(e) => setV({ ...v, note_en: e.target.value })} /></label>
      </div>
      <h3 className="mb-2 mt-4 text-sm font-semibold text-slate-700">{t("บทเรียน \"สอนทำ\"", "How-to lessons")}</h3>
      <div className="space-y-2">
        {v.lesson.map((l, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
            <input aria-label={t("หัวข้อ", "Title (Thai)")} placeholder={t("หัวข้อ", "Title (Thai)")} className={IN} value={l.title} onChange={(e) => les(i, { title: e.target.value })} />
            <input aria-label={t("หัวข้ออังกฤษ", "Title (English)")} placeholder={t("หัวข้ออังกฤษ", "Title (English)")} className={IN} value={l.title_en} onChange={(e) => les(i, { title_en: e.target.value })} />
            <textarea aria-label={t("วิธีทำ", "Steps (Thai)")} placeholder={t("วิธีทำ", "Steps (Thai)")} rows={3} className={IN} value={l.body} onChange={(e) => les(i, { body: e.target.value })} />
            <textarea aria-label={t("วิธีทำอังกฤษ", "Steps (English)")} placeholder={t("วิธีทำอังกฤษ", "Steps (English)")} rows={3} className={IN} value={l.body_en} onChange={(e) => les(i, { body_en: e.target.value })} />
            <button type="button" className="justify-self-start text-[12px] text-rose-600 hover:underline" onClick={() => setV((x) => ({ ...x, lesson: x.lesson.filter((_, k) => k !== i) }))}><Icon name="trash" /> {t("เอาหัวข้อนี้ออก", "Remove this lesson")}</button>
          </div>
        ))}
        <button type="button" className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50" onClick={() => setV((x) => ({ ...x, lesson: [...x.lesson, { title: "", title_en: "", body: "", body_en: "" }] }))}>{t("＋ เพิ่มหัวข้อ", "＋ Add a lesson")}</button>
      </div>
    </ERPModal>
  );
}
