"use client";

/**
 * 📦 Box Studio — ชิ้นเล็กของคลังแบบที่ตัวแก้แบบใช้ด้วย (ภาพย่อ · เลือกวัสดุ · ป๊อปบันทึกแบบของบริษัท)
 *   แยกจาก library-tab.tsx เพื่อให้แท็บคลังแบบโหลดเฉพาะตอนเปิด (หน้าเบาลง)
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { generateParts, round, type BoxDoc, type Part } from "@/lib/box-studio";
import { applyMaterial, materialOf, type BoxMaterial, type CompanyTemplate } from "@/lib/box-library";
import { bsCall } from "./use-box-studio";

export const inp = "h-9 w-full rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none";

/** ภาพย่อแบบคลี่ตัวกล่อง (วาดจาก generateParts ของแบบนั้นจริง ไม่ใช่รูปคงที่) */
export function PatternThumb({ doc, h = 96 }: { doc: BoxDoc; h?: number }) {
  const body = useMemo<Part | null>(() => { try { return generateParts(doc).body; } catch { return null; } }, [doc]);
  if (!body) return <div className="rounded-lg bg-slate-50" style={{ height: h }} />;
  const pad = Math.max(body.w, body.h) * 0.04;
  const pts = (ps: [number, number][]) => ps.map((p) => `${round(p[0], 2)},${round(p[1], 2)}`).join(" ");
  return (
    <div className="flex items-center justify-center rounded-lg bg-slate-50 p-1.5" style={{ height: h }}>
      <svg viewBox={`${-pad} ${-pad} ${body.w + 2 * pad} ${body.h + 2 * pad}`} className="h-full w-full" aria-hidden>
        <polygon points={pts(body.outline)} fill="#f6ecdc" stroke="#cf392c" strokeWidth={Math.max(body.w, body.h) / 220} strokeLinejoin="round" />
        {(body.holes ?? []).map((hh, i) => <polygon key={i} points={pts(hh)} fill="#f8fafc" stroke="#cf392c" strokeWidth={Math.max(body.w, body.h) / 260} />)}
        {body.creases.map((c) => <line key={c.id} x1={c.a[0]} y1={c.a[1]} x2={c.b[0]} y2={c.b[1]} stroke="#1164bb" strokeWidth={Math.max(body.w, body.h) / 320} strokeDasharray={`${Math.max(body.w, body.h) / 90} ${Math.max(body.w, body.h) / 180}`} />)}
      </svg>
    </div>
  );
}

/** เลือกวัสดุจากตาราง (ใช้ในป๊อปสร้างงาน + แผงซ้าย) · ว่าง = ไม่เปลี่ยน · พิมพ์ชื่อเองได้ในแผงซ้าย */
export function MaterialSelect({ doc, onChange, disabled, materials }: { doc: BoxDoc; onChange: (d: BoxDoc) => void; disabled?: boolean; materials: BoxMaterial[] }) {
  const t = useT();
  const cur = materialOf(materials, doc.material);
  return (
    <select disabled={disabled} value={cur?.id ?? ""} onChange={(e) => { const m = materials.find((x) => x.id === e.target.value); if (m) onChange(applyMaterial(doc, m)); }} className={inp}>
      <option value="">{cur ? "" : `${doc.material || t("ไม่ระบุ", "Not set")} (${t("ไม่อยู่ในตาราง", "not in the table")})`}</option>
      {materials.map((m) => <option key={m.id} value={m.id}>{t(m.name, m.name_en || m.name)} · {m.thickness} {t("มม.", "mm")}</option>)}
    </select>
  );
}

/** บันทึก/แก้แบบของบริษัท — mode "new" ส่ง doc ของงานมาด้วย · "edit" แก้ชื่อ/โน้ต */
export function CompanyTemplateModal({ mode, initial, doc, onClose, onSaved }: { mode: "new" | "edit"; initial?: Partial<CompanyTemplate>; doc?: BoxDoc; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? ""), [nameEn, setNameEn] = useState(initial?.name_en ?? ""), [note, setNote] = useState(initial?.note ?? "");
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (!name.trim()) { toast.error(t("ใส่ชื่อแบบก่อน", "Name the template first")); return; }
    setSaving(true);
    const body = { name, name_en: nameEn, note };
    const r = mode === "edit" && initial?.id
      ? await bsCall(`/api/box-studio/company-templates/${initial.id}`, "PATCH", body)
      : await bsCall("/api/box-studio/company-templates", "POST", { ...body, template_id: doc?.templateId, doc: doc ? { ...doc, artwork: undefined } : undefined });
    setSaving(false);
    if (r.error) { toast.error(r.error); return; }
    toast.success(mode === "edit" ? t("แก้แบบของบริษัทแล้ว", "Company template updated") : t("บันทึกเป็นแบบของบริษัทแล้ว — ดูในแท็บคลังแบบ", "Saved as a company template — see the Library tab"));
    onSaved();
  };
  return (
    <ERPModal open onClose={onClose} size="sm" storageKey="box-studio-company-tpl" title={mode === "edit" ? t("แก้แบบของบริษัท", "Edit company template") : t("บันทึกเป็นแบบของบริษัท", "Save as company template")}
      hasUnsavedChanges={name !== (initial?.name ?? "") || nameEn !== (initial?.name_en ?? "") || note !== (initial?.note ?? "")}
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={submit} saving={saving} label={t("บันทึก", "Save")} /></div>}>
      <div className="space-y-3">
        {doc && <><PatternThumb doc={doc} h={120} /><div className="text-[11px] text-slate-500">{t(`เก็บแบบ ขนาด ${doc.parameters.W}×${doc.parameters.D}×${doc.parameters.H} มม. และวัสดุ “${doc.material}” (ไม่รวมลาย) — ทุกคนที่แก้แบบได้ใช้ร่วมกัน`, `Keeps the style, ${doc.parameters.W}×${doc.parameters.D}×${doc.parameters.H} mm and “${doc.material}” (no artwork) — shared with everyone who can edit`)}</div></>}
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่อแบบ *", "Template name *")}</span><input autoFocus className={inp} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("เช่น กล่องส่งของ ไซซ์ M", "e.g. Shipping box M")} /></label>
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่ออังกฤษ", "English name")}</span><input className={inp} value={nameEn ?? ""} onChange={(e) => setNameEn(e.target.value)} /></label>
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("โน้ต (ใช้กับสินค้าอะไร)", "Note (what it's for)")}</span><textarea className={`${inp} h-14 py-1`} value={note ?? ""} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
    </ERPModal>
  );
}
