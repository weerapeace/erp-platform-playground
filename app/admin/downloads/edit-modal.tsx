"use client";

// ป๊อปเพิ่ม/แก้โปรแกรม (หน้า /admin/downloads) — ทุกช่องที่กรอกตอนสร้างแก้ได้ · บันทึกผ่าน /api/admin/programs (audit changes)

import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { DateInput } from "@/components/date-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Choice } from "@/components/choice";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { Program, ProgramKind } from "@/lib/programs";

type Form = {
  kind: ProgramKind; name: string; name_en: string; description: string; description_en: string; url: string; nas_path: string;
  platform: string; version: string; updated_on: string; howto: string; howto_en: string; howto_url: string; desktop_app: string;
  verified: boolean; sort_order: string;
};
const s = (v: string | null | undefined) => v ?? "";
const toForm = (p: Program | null, kind: ProgramKind): Form => ({
  kind: p?.kind ?? kind, name: s(p?.name), name_en: s(p?.name_en), description: s(p?.description), description_en: s(p?.description_en),
  url: s(p?.url), nas_path: s(p?.nas_path), platform: s(p?.platform), version: s(p?.version), updated_on: s(p?.updated_on),
  howto: s(p?.howto), howto_en: s(p?.howto_en), howto_url: s(p?.howto_url), desktop_app: s(p?.desktop_app),
  verified: p ? p.verified : true, sort_order: String(p?.sort_order ?? 100),
});

export function ProgramEditModal({ open, program, defaultKind, desktopApps, onClose, onSaved }: {
  open: boolean; program: Program | null; defaultKind: ProgramKind; desktopApps: string[];
  onClose: () => void; onSaved: (p: Program, created: boolean) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [f, setF] = useState<Form>(() => toForm(program, defaultKind));
  const [base, setBase] = useState<Form>(f);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { const x = toForm(program, defaultKind); setF(x); setBase(x); } }, [open, program, defaultKind]);
  const dirty = JSON.stringify(f) !== JSON.stringify(base);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!f.name.trim()) { toast.error(t("ต้องใส่ชื่อโปรแกรม", "Program name is required")); return; }
    setSaving(true);
    try {
      const body = { ...f, sort_order: Number(f.sort_order) || 100 };
      const res = await apiFetch(program ? `/api/admin/programs/${program.id}` : "/api/admin/programs", {
        method: program ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => null) as { data?: Program; error?: string } | null;
      if (!res.ok || !j?.data) throw new Error(j?.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      onSaved(j.data, !program);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} hasUnsavedChanges={dirty} size="lg" storageKey="program-edit"
      title={program ? t("แก้โปรแกรม", "Edit program") : t("เพิ่มโปรแกรม", "Add program")}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 px-4 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={saving || !dirty} className="h-9 px-4 text-sm rounded-lg bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-40">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
      </div>}>
      <div className="space-y-3">
        <Choice use="one" value={f.kind} onChange={(v) => set("kind")(v as ProgramKind)}
          options={[{ key: "download", label: "ดาวน์โหลดจาก ERP", label_en: "Download from ERP", icon: "i:download" }, { key: "nas", label: "อยู่บน NAS (Z:)", label_en: "On the NAS (Z:)", icon: "i:folder" }]} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <ERPFormField label={t("ชื่อ (ไทย)", "Name (Thai)")} required><ERPInput value={f.name} onChange={(e) => set("name")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("ชื่ออังกฤษ", "English name")}><ERPInput value={f.name_en} onChange={(e) => set("name_en")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("ใช้ทำอะไร (ไทย)", "What it does (Thai)")}><ERPTextarea rows={2} value={f.description} onChange={(e) => set("description")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("ใช้ทำอะไร (อังกฤษ)", "What it does (English)")}><ERPTextarea rows={2} value={f.description_en} onChange={(e) => set("description_en")(e.target.value)} /></ERPFormField>
        </div>
        {f.kind === "download"
          ? <ERPFormField label={t("ลิงก์ไฟล์", "File link")} required hint={t("เช่น /downloads/chat-capture.zip หรือ https://…", "e.g. /downloads/chat-capture.zip or https://…")}><ERPInput value={f.url} onChange={(e) => set("url")(e.target.value)} /></ERPFormField>
          : <ERPFormField label={t("ที่อยู่โฟลเดอร์บน NAS", "NAS folder path")} required hint={t("วางจาก \"Copy as path\" ของ Windows ได้", "Paste from Windows \"Copy as path\"")}><ERPInput value={f.nas_path} onChange={(e) => set("nas_path")(e.target.value)} className="font-mono" /></ERPFormField>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <ERPFormField label={t("ใช้กับ", "Runs on")}><ERPInput value={f.platform} placeholder="Windows / Chrome / Photoshop" onChange={(e) => set("platform")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("เวอร์ชัน", "Version")}><ERPInput value={f.version} onChange={(e) => set("version")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("อัปเดตเมื่อ", "Updated on")}><DateInput value={f.updated_on} onChange={set("updated_on")} /></ERPFormField>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <ERPFormField label={t("วิธีใช้ (ไทย)", "How to use (Thai)")}><ERPTextarea rows={4} value={f.howto} onChange={(e) => set("howto")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("วิธีใช้ (อังกฤษ)", "How to use (English)")}><ERPTextarea rows={4} value={f.howto_en} onChange={(e) => set("howto_en")(e.target.value)} /></ERPFormField>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <ERPFormField label={t("หน้าที่ใช้ร่วมใน ERP", "Related ERP page")} hint={t("ไม่บังคับ เช่น /order-ops/instructions", "Optional, e.g. /order-ops/instructions")}><ERPInput value={f.howto_url} onChange={(e) => set("howto_url")(e.target.value)} /></ERPFormField>
          <ERPFormField label={t("เชื่อมบัญชี ERP ในโปรแกรม", "Links an ERP account")} hint={t("เลือก = นับคนที่เชื่อมบัญชีแล้ว", "Pick = count who linked")}>
            <ERPSelect value={f.desktop_app} onChange={(e) => set("desktop_app")(e.target.value)}
              options={[{ value: "", label: t("— ไม่มี —", "— None —") }, ...desktopApps.map((a) => ({ value: a, label: a }))]} />
          </ERPFormField>
          <ERPFormField label={t("ลำดับ", "Order")}><ERPInput type="number" value={f.sort_order} onChange={(e) => set("sort_order")(e.target.value)} /></ERPFormField>
        </div>
        <ToggleSwitch on={f.verified} onChange={set("verified")} label={t("ตรวจข้อมูลแล้ว (เอาป้าย \"ยังไม่ยืนยัน\" ออก)", "Checked (removes the \"unverified\" tag)")} />
      </div>
    </ERPModal>
  );
}
