"use client";

/** ป๊อปแก้หมวดย่อยของเทรนด์: ชื่อไทย/อังกฤษ · ประเภท · รายละเอียด · เราจะใช้ยังไง · โทนสี — บันทึกแล้วกดย้อนกลับได้ */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast, type ToastVariant } from "@/components/toast";
import { OptionPicker, postOp, reloadOptions, undoOption } from "@/components/option-manager";
import { SearchTermsInput } from "@/components/option-manager/search-terms-input";
import type { OptionItem } from "@/lib/option-kinds";
import { TrendColors } from "./trend-form";

export function ThemeEditModal({ theme, imageKey, onClose, onMessage }: { theme: OptionItem; imageKey?: string; onClose: () => void; onMessage: (type: ToastVariant, m: string) => void }) {
  const t = useT();
  const toast = useToast();
  const initial = { name: theme.name, name_en: theme.name_en ?? "", group_id: theme.group_id ?? null, summary: theme.detail?.summary ?? "", how_to_use: theme.detail?.how_to_use ?? "", colors: theme.detail?.colors ?? [], search_terms: theme.detail?.search_terms ?? [] };
  const [first] = useState(initial);
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(first);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));

  const save = async () => {
    if (!v.name.trim()) { setErr(t("ใส่ชื่อหมวดก่อน", "Enter a name")); return; }
    if (!v.group_id) { setErr(t("เลือกประเภทก่อน", "Choose a type")); return; }
    setBusy(true); setErr(null);
    try {
      const j = await postOp({ op: "set_detail", kind: "trend_theme", id: theme.id, ...v });
      await reloadOptions("trend_theme");
      onClose();
      if (j.audit_id) toast.undo(t("บันทึกแล้ว", "Saved"), async () => {
        try { await undoOption(String(j.audit_id), "trend_theme"); toast.success(t("ย้อนแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); }
      }, { ms: 8000 });
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  const input = "mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300";
  const text = (k: "name" | "name_en", label: string) => (
    <label className="block text-xs text-slate-500">{label}<input value={v[k]} maxLength={80} onChange={(e) => set({ [k]: e.target.value })} className={`${input} h-9`} /></label>
  );
  const area = (k: "summary" | "how_to_use", label: string, rows: number) => (
    <label className="block text-xs text-slate-500">{label}<textarea value={v[k]} maxLength={2000} rows={rows} onChange={(e) => set({ [k]: e.target.value })} className={`${input} resize-y py-1.5 leading-relaxed`} /></label>
  );
  return (
    <ERPModal open onClose={() => !busy && onClose()} size="lg" hasUnsavedChanges={dirty} title={t("แก้ไขหมวด", "Edit category")}
      footer={<div className="flex w-full justify-end"><SaveButton onSave={save} saving={busy} disabled={!dirty} /></div>}>
      <div className="space-y-3">
        {err && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{text("name", `${t("ชื่อไทย", "Thai name")} *`)}{text("name_en", t("ชื่ออังกฤษ", "English name"))}</div>
        <div><p className="mb-0.5 text-xs text-slate-500">{t("ประเภท", "Type")} *</p><OptionPicker kind="trend_type" noManage value={v.group_id} onChange={(id) => set({ group_id: id })} /></div>
        <div><p className="mb-0.5 text-xs text-slate-500">{t("คำค้น Pinterest", "Pinterest search terms")}</p><SearchTermsInput value={v.search_terms} onChange={(search_terms) => set({ search_terms })} /></div>
        {area("summary", t("รายละเอียด", "Details"), 6)}
        {area("how_to_use", t("เราจะใช้ยังไง", "How we use it"), 3)}
        <TrendColors value={v.colors} onChange={(colors) => set({ colors })} imageKey={imageKey} onMessage={onMessage} />
      </div>
    </ERPModal>
  );
}
