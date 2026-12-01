"use client";

/**
 * RecordFormModal — ฟอร์มสร้างเรคคอร์ดใหม่แบบ popup (ของกลาง)
 * ดึง field จากทะเบียน field ของ module นั้น → ฟอร์มชุดเดียวกับหน้าจริง (ไม่ hardcode)
 * ใช้ตอนกด "＋ สร้างใหม่" ใน RelationPicker — สร้างค่าที่ relation ชี้ไปได้เลย
 *
 * create เท่านั้น: POST /api/master-v2/<moduleKey>
 */
import { useEffect, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useAuth } from "@/components/auth";
import { RelationPicker, type RelationConfig } from "@/components/relation-picker";
import { ImageInput } from "@/components/image-input";
import { useBackdropDismiss } from "@/components/modal";

type RF = {
  field_key: string;
  field_label: string;
  field_label_en?: string | null;
  ui_field_type: string;
  is_editable: boolean;
  show_in_form: boolean;
  is_required: boolean;
  options: { options?: string[] } | null;
  relation_config: RelationConfig | null;
  display_order: number;
  form_column_span?: number | null;
};

export function RecordFormModal({
  moduleKey, title, presetLabelField, presetValue, preset, editId, onClose, onSaved,
}: {
  moduleKey: string;
  title?: string;
  presetLabelField?: string;
  presetValue?: string;
  preset?: Record<string, unknown>;   // เติมค่าตายตัว เช่น FK (group_id) — ส่งเสมอแม้ไม่ได้โชว์เป็น field
  editId?: string;                     // ถ้ามี = โหมดแก้ไข (โหลดค่าเดิม + PATCH) ไม่งั้น = สร้างใหม่ (POST)
  onClose: () => void;
  onSaved: (id: string, label: string) => void;
}) {
  const { user } = useAuth();
  const [fields, setFields] = useState<RF[]>([]);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const set = (k: string, v: unknown) => setForm((p) => ({ ...p, [k]: v }));

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const reg = await apiFetch(`/api/admin/field-registry-v2?module=${moduleKey}`).then((r) => r.json());
      const ff: RF[] = (reg.fields ?? [])
        .filter((f: RF) => f.show_in_form && f.is_editable
          && !["one2many", "many2many", "related", "computed"].includes(f.ui_field_type)
          && f.field_key !== "id")
        .sort((a: RF, b: RF) => a.display_order - b.display_order);
      setFields(ff);
      const f: Record<string, unknown> = {};
      ff.forEach((fd) => { f[fd.field_key] = fd.ui_field_type === "boolean" ? false : ""; });
      // โหมดแก้ไข → โหลดค่าเดิมของเรคคอร์ดมาเติม
      if (editId) {
        const rec = await apiFetch(`/api/master-v2/${moduleKey}/${editId}`).then((r) => r.json()).catch(() => ({}));
        const data = (rec.data ?? {}) as Record<string, unknown>;
        ff.forEach((fd) => { if (data[fd.field_key] !== undefined && data[fd.field_key] !== null) f[fd.field_key] = data[fd.field_key]; });
      }
      if (presetLabelField && presetValue) f[presetLabelField] = presetValue;  // เติมค่าจากคำที่พิมพ์ค้นหา
      if (preset) Object.assign(f, preset);
      setForm(f);
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    finally { setLoading(false); }
  }, [moduleKey, presetLabelField, presetValue, editId]);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    setSaving(true); setErr(null);
    try {
      const body: Record<string, unknown> = { actor: user?.name };
      fields.forEach((fd) => {
        const v = form[fd.field_key];
        // ช่องว่าง "" → null (กัน error ฟิลด์ตัวเลข/วันที่ที่ไม่ได้กรอก: invalid input syntax for type numeric)
        body[fd.field_key] = v === "" ? null : v;
      });
      if (preset) Object.assign(body, preset);   // FK ตายตัว (เช่น group_id) ต้องถูกส่งเสมอ
      const res = await apiFetch(
        editId ? `/api/master-v2/${moduleKey}/${editId}` : `/api/master-v2/${moduleKey}`,
        { method: editId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      );
      const j = await res.json();
      if (j.error) { setErr(j.error); return; }
      const row = (j.data ?? {}) as Record<string, unknown>;
      const labelKey = presetLabelField ?? "name";
      const label = String(row[labelKey] ?? presetValue ?? row.code ?? "");
      onSaved(String(row.id ?? editId ?? ""), label);
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  const renderField = (fd: RF) => {
    const v = form[fd.field_key];
    const lbl = tr(fd.field_label, fd.field_label_en || fd.field_label);   // ไม่มีชื่ออังกฤษในทะเบียน = ใช้ไทย
    if (fd.ui_field_type === "boolean") {
      return <label className="flex items-center gap-2 text-sm text-slate-700 h-9"><input type="checkbox" checked={!!v} onChange={(e) => set(fd.field_key, e.target.checked)} /> {lbl}</label>;
    }
    if (fd.ui_field_type === "relation" && fd.relation_config?.target_table) {
      return (
        <div>
          <label className="text-xs font-medium text-slate-600">{lbl}{fd.is_required && " *"}</label>
          <div className="mt-0.5"><RelationPicker value={(v as string) || null} onChange={(id) => set(fd.field_key, id)} config={fd.relation_config} siblingValues={form} /></div>
        </div>
      );
    }
    if (fd.ui_field_type === "textarea") {
      // ข้อความยาว (คำอธิบาย/วิธีวัด ฯลฯ) = กล่องใหญ่เต็มความกว้าง พิมพ์หลายบรรทัดได้ (เจ้าของขอ 2026-12-01)
      return (
        <div>
          <label className="text-xs font-medium text-slate-600">{lbl}{fd.is_required && " *"}</label>
          <textarea value={(v as string) ?? ""} rows={7} onChange={(e) => set(fd.field_key, e.target.value)}
            className="mt-0.5 w-full min-h-[9rem] px-3 py-2 text-sm leading-relaxed border border-slate-200 rounded-md resize-y" />
        </div>
      );
    }
    if (fd.ui_field_type === "image") {
      return <div><label className="text-xs font-medium text-slate-600">{lbl}</label><div className="mt-0.5"><ImageInput value={(v as string) || null} onChange={(k) => set(fd.field_key, k)} folder={moduleKey} /></div></div>;
    }
    if (fd.ui_field_type === "select" && fd.options?.options?.length) {
      return (
        <div>
          <label className="text-xs font-medium text-slate-600">{lbl}{fd.is_required && " *"}</label>
          <select value={(v as string) ?? ""} onChange={(e) => set(fd.field_key, e.target.value)} className="mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-md bg-white">
            <option value="">—</option>{fd.options.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      );
    }
    const isNum = fd.ui_field_type === "number";
    return (
      <div>
        <label className="text-xs font-medium text-slate-600">{lbl}{fd.is_required && " *"}</label>
        <input type={isNum ? "number" : "text"} value={(v as string | number) ?? ""} step={isNum ? "any" : undefined}
          onChange={(e) => set(fd.field_key, isNum ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)}
          className="mt-0.5 w-full h-9 px-3 text-sm border border-slate-200 rounded-md" />
      </div>
    );
  };

  const dismiss = useBackdropDismiss(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[150] bg-black/40 flex items-center justify-center p-4" {...dismiss}>
      <div data-tm-pop="modal" className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">{editId ? "✎ " : "＋ "}{title ?? (editId ? tr("แก้ไข", "Edit") : tr("สร้างใหม่", "Create new"))}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl">✕</button>
        </div>
        <div className="p-5 overflow-auto flex-1">
          {loading ? <div className="py-10 text-center text-slate-400 text-sm">{tr("กำลังโหลดฟอร์ม…", "Loading form…")}</div> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{fields.map((fd) => <div key={fd.field_key} className={fd.ui_field_type === "textarea" || Number(fd.form_column_span) >= 2 ? "sm:col-span-2" : ""}>{renderField(fd)}</div>)}</div>
          )}
          {err && <div className="mt-3 px-3 py-2 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">⚠ {err}</div>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} disabled={saving} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{tr("ยกเลิก", "Cancel")}</button>
          <button onClick={save} disabled={saving || loading} className="h-9 px-5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? tr("กำลังบันทึก...", "Saving...") : tr("บันทึก", "Save")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
