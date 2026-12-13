"use client";
/**
 * ตัวแก้คู่มือ (แอดมิน) ของ Help Guides — แยกไฟล์จาก components/help-guides เพราะดึงช่องรูป (ImageInput → คลังรูป/ถ่ายรูป/อัปโหลด)
 * กับช่องไอคอนมาด้วย ซึ่งหนัก ~150KB · คู่มืออยู่ในเปลือกหน้า (ค้นหารวม) ทุกหน้า → โหลดไฟล์นี้ตอนกด "แก้คู่มือ" เท่านั้น (วัดแล้ว 2026-12-13)
 * ห้าม import ไฟล์นี้ตรงจากหน้า — ใช้ผ่าน HelpGuideModal / HelpGuideInline / HelpGuidesManager
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ImageInput } from "@/components/image-input";
import { IconField } from "@/components/icon/icon-field";
import type { HelpGuide, HelpStep } from "@/app/api/help-guides/route";

type StepDraft = { title: string; body: string; image_r2_key: string; link_url: string };
const toDraft = (s: HelpStep): StepDraft => ({ title: s.title, body: s.body ?? "", image_r2_key: s.image_r2_key ?? "", link_url: s.link_url ?? "" });

// ── แก้ขั้นตอน (แอดมิน) ──
export function GuideEditor({ guide, onSaved, onCancel }: { guide: HelpGuide; onSaved: () => void; onCancel: () => void }) {
  const t = useT();
  const toast = useToast();
  const [title, setTitle] = useState(guide.title);
  const [icon, setIcon] = useState(guide.icon ?? "");
  const [description, setDescription] = useState(guide.description ?? "");
  const [steps, setSteps] = useState<StepDraft[]>(guide.steps.map(toDraft));
  const [busy, setBusy] = useState(false);

  const patchStep = (i: number, p: Partial<StepDraft>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, dir: -1 | 1) => setSteps((s) => { const j = i + dir; if (j < 0 || j >= s.length) return s; const n = [...s]; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const save = async () => {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/help-guides/${guide.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), icon: icon.trim(), description: description.trim(), steps }),
      });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
      toast.success(t("บันทึกคู่มือแล้ว", "Guide saved")); onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };

  const inp = "w-full h-9 px-3 text-[13px] border border-slate-200 rounded-lg";
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <IconField value={icon} onChange={setIcon} suggestFrom={title} placeholderIcon="i:book" title={t("ไอคอน", "Icon")} />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("ชื่อคู่มือ", "Guide name")} className={inp} />
      </div>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("คำอธิบายสั้น ๆ (ไม่ใส่ก็ได้)", "Short description (optional)")} rows={2}
        className="w-full px-3 py-2 text-[12px] border border-slate-200 rounded-lg" />

      <div className="space-y-2">
        {steps.map((s, i) => (
          <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-[12px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
              <input value={s.title} onChange={(e) => patchStep(i, { title: e.target.value })} placeholder={t("หัวข้อขั้นตอน", "Step title")} className={`${inp} flex-1`} />
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="text-slate-400 hover:text-indigo-600 disabled:opacity-30 text-sm px-1" title={t("เลื่อนขึ้น", "Move up")}>▲</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === steps.length - 1} className="text-slate-400 hover:text-indigo-600 disabled:opacity-30 text-sm px-1" title={t("เลื่อนลง", "Move down")}>▼</button>
              <button type="button" onClick={() => setSteps((x) => x.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-500 text-sm px-1" title={t("ลบขั้นตอน", "Delete step")}>🗑</button>
            </div>
            <textarea value={s.body} onChange={(e) => patchStep(i, { body: e.target.value })} placeholder={t("รายละเอียด (พิมพ์อธิบายได้หลายบรรทัด)", "Details (multiple lines allowed)")} rows={2}
              className="w-full px-3 py-2 text-[12px] border border-slate-200 rounded-lg" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-1.5">
              <div><p className="text-[10px] text-slate-400 mb-0.5">🖼 {t("รูปประกอบ (ไม่ใส่ก็ได้)", "Image (optional)")}</p><ImageInput value={s.image_r2_key} onChange={(k) => patchStep(i, { image_r2_key: k ?? "" })} folder="help-guides" compact /></div>
              <div><p className="text-[10px] text-slate-400 mb-0.5">🔗 {t("ลิงก์ (ไม่ใส่ก็ได้)", "Link (optional)")}</p><input value={s.link_url} onChange={(e) => patchStep(i, { link_url: e.target.value })} placeholder="https://…" className="w-full h-9 px-3 text-[12px] border border-slate-200 rounded-lg" /></div>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setSteps((s) => [...s, { title: "", body: "", image_r2_key: "", link_url: "" }])}
          className="w-full h-9 text-[12px] border border-dashed border-slate-300 rounded-lg text-slate-500 hover:bg-slate-50">+ {t("เพิ่มขั้นตอน", "Add step")}</button>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onCancel} disabled={busy} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button onClick={save} disabled={busy} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
      </div>
    </div>
  );
}
