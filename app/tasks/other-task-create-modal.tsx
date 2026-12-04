"use client";

/**
 * ➕ ป๊อปเพิ่ม "งานอื่นๆ" (เจ้าของขอ 2026-12-04) — งานที่ไม่ใช่งานรูปสินค้า เช่น Banner / เรียงพิมพ์ / วิดีโอ
 *  • เลือกประเภทเป็นกล่องไอคอน (ไอคอนขยับตามประเภท · ของกลาง task-type-icon) → ชื่องาน · ผู้รับผิดชอบ · กำหนดส่ง · แบรนด์ · รายละเอียด
 *  • บันทึกผ่าน createTask (= /api/creative-tasks · guard tasks.create + audit ฝั่งเซิร์ฟเวอร์) — ไม่มีขั้นงานย่อย/สินค้า (งานซับซ้อนใช้ตัวสร้างงานเดิม)
 *  • ใช้ของกลาง: ERPModal (ถามก่อนปิดถ้ากรอกค้าง) · ERPForm* · UserPicker · DateInput · BrandSelect
 *  • สร้างแล้ว → หน้าเป็นคนแจ้งผล + ปุ่มย้อนกลับ (ลบงานที่เพิ่งสร้าง) · แก้/ลบภายหลังได้ในลิ้นชักงานเหมือนงานอื่น
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { ERPFormSection, ERPFormField, ERPInput, ERPTextarea } from "@/components/form";
import { UserPicker, type UserPickerValue } from "@/components/pickers";
import { DateInput } from "@/components/date-input";
import { BrandSelect } from "@/components/brand-select";
import { Icon } from "@/components/icon";
import { createTask, type BrandOption } from "./data";
import { useCreativeOptions } from "./use-options";
import { TaskTypeIcon } from "./task-type-icon";

type Form = { type: string; title: string; assignee: UserPickerValue | null; due: string; brand_id: string; note: string };

export function OtherTaskCreateModal({ open, onClose, onCreated, otherTypes, brands }: {
  open: boolean;
  onClose: () => void;
  onCreated: (r: { id: string; task_no: string; title: string }) => void;
  /** ประเภทที่นับเป็นงานอื่นๆ (จาก ⚙️ ตั้งค่า WIP) — โชว์เป็นกล่องให้เลือก */
  otherTypes: string[];
  brands: BrandOption[];
}) {
  const t = useT();
  const { taskTypes } = useCreativeOptions();
  const types = useMemo(() => {
    const label = new Map(taskTypes.map((o) => [o.value, o.label]));
    return otherTypes.filter((k) => label.has(k)).map((k) => ({ value: k, label: label.get(k)! }));
  }, [taskTypes, otherTypes]);
  const blank = (): Form => ({ type: types[0]?.value ?? "other", title: "", assignee: null, due: "", brand_id: "", note: "" });
  const [form, setForm] = useState<Form>(blank);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setForm(blank()); setDirty(false); setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && !dirty && types.length && !types.some((x) => x.value === form.type)) setForm((f) => ({ ...f, type: types[0].value })); }, [types]); // eslint-disable-line react-hooks/exhaustive-deps
  const up = (p: Partial<Form>) => { setForm((f) => ({ ...f, ...p })); setDirty(true); setErr(null); };

  const save = async () => {
    if (saving) return;
    if (!form.title.trim()) { setErr(t("ใส่ชื่องานก่อน", "Enter a task name")); return; }
    setSaving(true);
    try {
      const r = await createTask({
        title: form.title.trim(), task_type: form.type || null, assignee_id: form.assignee?.id ?? null,
        due_date: form.due || null, brand_id: form.brand_id || null, description: form.note.trim() || null,
      } as Parameters<typeof createTask>[0]);
      setDirty(false);
      onCreated({ ...r, title: form.title.trim() });
      onClose();
    } catch (e) { setErr((e as Error).message || t("สร้างงานไม่สำเร็จ ลองใหม่", "Couldn't create the task. Try again.")); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title={t("เพิ่มงานอื่นๆ", "Add other task")} description={t("งานที่ไม่ใช่งานรูปสินค้า — เลือกประเภทแล้วกรอกชื่องาน", "Tasks that aren't product photos — pick a type and name it")}
      size="md" defaultExpanded={false} hasUnsavedChanges={dirty}
      footer={<>
        <button type="button" onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={saving} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">{saving ? t("กำลังสร้าง...", "Creating...") : t("สร้างงาน", "Create task")}</button>
      </>}>
      {err && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700"><Icon value="i:alert-triangle" className="mr-1" />{err}</div>}
      <div className="mb-3">
        <p className="mb-1.5 text-xs font-medium text-slate-500">{t("ประเภทงาน", "Task type")}</p>
        {types.length === 0 ? (
          <p className="text-xs text-slate-400">{t("ยังไม่ได้เลือกประเภทงานอื่นๆ — ตั้งได้ที่ ⚙️ ตั้งค่า บนบอร์ด WIP", "No other-task types yet — set them in ⚙️ Settings on the WIP board")}</p>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={t("ประเภทงาน", "Task type")}>
            {types.map((o) => {
              const on = form.type === o.value;
              return (
                <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => up({ type: o.value })}
                  className={`tt-host flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2.5 text-center text-xs transition-colors ${on ? "tt-play border-violet-400 bg-violet-50 font-medium text-violet-700 ring-1 ring-violet-300" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <TaskTypeIcon type={o.value} className="text-2xl" />
                  <span className="line-clamp-2 leading-tight">{o.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <ERPFormSection columns={2}>
        <ERPFormField label={t("ชื่องาน", "Task name")} required span={2}>
          <ERPInput value={form.title} autoFocus onChange={(e) => up({ title: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }}
            placeholder={t("เช่น Banner โปร 12.12", "e.g. 12.12 promo banner")} />
        </ERPFormField>
        <ERPFormField label={t("ผู้รับผิดชอบ", "Assignee")}><UserPicker value={form.assignee} onChange={(v) => up({ assignee: v })} disableCreate /></ERPFormField>
        <ERPFormField label={t("กำหนดส่ง", "Due date")}><DateInput value={form.due} onChange={(v) => up({ due: v })} /></ERPFormField>
        {brands.length > 0 && <ERPFormField label={t("แบรนด์", "Brand")} span={2}><BrandSelect brands={brands} value={form.brand_id} onChange={(v) => up({ brand_id: v })} emptyLabel={t("— ไม่ระบุ —", "— None —")} /></ERPFormField>}
        <ERPFormField label={t("รายละเอียด", "Details")} span={2}><ERPTextarea value={form.note} rows={3} onChange={(e) => up({ note: e.target.value })} placeholder={t("ขนาด ข้อความ ที่ใช้ ฯลฯ (ไม่บังคับ)", "Size, copy, where it's used… (optional)")} /></ERPFormField>
      </ERPFormSection>
    </ERPModal>
  );
}
