"use client";

/**
 * 🎨 Creative Studio — ป๊อปสร้าง / แก้ / ดูโปรเจกต์ (ERPModal กลาง · ถามก่อนปิดถ้ายังไม่บันทึก)
 *   เลือกใบงาน Creative → เติมชื่อ/แบรนด์ให้ถ้ายังว่าง (ข้อเสนอ 1)
 *   ขนาด = ชุดจาก ⚙️ ขนาดแพลตฟอร์ม · โปรเจกต์จำสำเนาขนาดของตัวเอง
 *   readOnly = มือถือ / ไม่มีสิทธิ์แก้ → ดูอย่างเดียว
 */
import { useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { BrandSelect } from "@/components/brand-select";
import { CreativeTaskPicker, ParentSkuPicker, type CreativeTaskPickerValue, type ParentSkuPickerValue } from "@/components/pickers";
import { SaveButton } from "@/components/save-button";
import { ToneChip } from "@/components/tone-chip";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { STUDIO_STATUSES, canSetStatus, sizeText, statusInfo, type StudioListRow, type StudioSize, type StudioStatus } from "@/lib/creative-studio";
import { studioWrite } from "./use-studio";

type Draft = {
  name: string; brand_id: string; sizes: StudioSize[]; products: ParentSkuPickerValue[];
  task: CreativeTaskPickerValue | null; status: StudioStatus; note: string;
};

function draftOf(row: StudioListRow | null, sizes: StudioSize[], initialTask?: CreativeTaskPickerValue | null, initialProducts?: ParentSkuPickerValue[]): Draft {
  if (!row) {
    return {
      name: initialTask?.name ?? "", brand_id: (initialTask?.brand_id as string | null) ?? "", sizes: sizes.slice(0, 1), products: initialProducts ?? [],
      task: initialTask ?? null, status: "draft", note: "",
    };
  }
  return {
    name: row.name, brand_id: row.brand_id ?? "", sizes: row.sizes,
    products: row.products.map((p) => ({ id: p.id, code: p.code, name: p.name, image_key: p.image_key })),
    task: row.creative_task ? { id: row.creative_task.id, code: row.creative_task.task_no, name: row.creative_task.title } : null,
    status: row.status, note: row.note ?? "",
  };
}

const sig = (d: Draft) => JSON.stringify([d.name.trim(), d.brand_id, d.sizes.map((s) => s.key + s.w + s.h), d.products.map((p) => p.id), d.task?.id ?? null, d.status, d.note.trim()]);

export function ProjectFormModal({ open, onClose, row, sizes, brands, readOnly, canApprove, initialTask, initialProducts, onSaved, onTrash }: {
  open: boolean; onClose: () => void; row: StudioListRow | null; sizes: StudioSize[]; brands: { id: string; name: string }[];
  readOnly: boolean; canApprove: boolean; initialTask?: CreativeTaskPickerValue | null;
  /** สินค้าที่เติมให้ตอนสร้างใหม่ (ลิงก์ ?parent= จากหน้าอื่น) */ initialProducts?: ParentSkuPickerValue[];
  onSaved: (row: StudioListRow, created: boolean) => void; onTrash?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [initial] = useState(() => draftOf(row, sizes, initialTask, initialProducts));
  const [d, setD] = useState<Draft>(initial);
  const [nameErr, setNameErr] = useState(false);
  const [sizeErr, setSizeErr] = useState(false);
  const dirty = sig(d) !== sig(initial);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  // ขนาดให้เลือก = ชุดปัจจุบัน + ขนาดเดิมของโปรเจกต์ที่ไม่อยู่ในชุดแล้ว (ไม่หายเงียบ)
  const sizeOptions = useMemo(() => {
    const all = [...sizes];
    for (const s of d.sizes) if (!all.some((x) => x.key === s.key)) all.push(s);
    return all;
  }, [sizes, d.sizes]);
  const toggleSize = (s: StudioSize) => {
    setSizeErr(false);
    set({ sizes: d.sizes.some((x) => x.key === s.key) ? d.sizes.filter((x) => x.key !== s.key) : [...d.sizes, s] });
  };

  // สถานะที่เลือกได้ตามสิทธิ์ (กติกาเดียวกับ API — lib/creative-studio canSetStatus)
  const from = row?.status ?? "draft";
  const statusOptions = STUDIO_STATUSES.filter((s) => canSetStatus(from, s.key, { approve: canApprove }).ok).map((s) => ({ value: s.key, label: t(s.th, s.en) }));

  const pickTask = (tk: CreativeTaskPickerValue | null) => {
    const p: Partial<Draft> = { task: tk };
    if (tk && !d.name.trim()) p.name = tk.name;
    if (tk && !d.brand_id && tk.brand_id) p.brand_id = String(tk.brand_id);
    set(p);
  };

  async function save() {
    const name = d.name.trim();
    if (!name) { setNameErr(true); toast.warning(t("ใส่ชื่อโปรเจกต์ก่อน", "Enter a project name first")); return; }
    if (!d.sizes.length) { setSizeErr(true); toast.warning(t("เลือกขนาดอย่างน้อย 1 แบบ", "Pick at least 1 size")); return; }
    const body: Record<string, unknown> = {
      name, brand_id: d.brand_id || null, sizes: d.sizes, parent_sku_ids: d.products.map((p) => p.id),
      creative_task_id: d.task?.id ?? null, note: d.note,
    };
    try {
      if (row) {
        if (d.status !== row.status) body.status = d.status;
        const { data } = await studioWrite<{ data: StudioListRow }>(`/api/studio/${row.id}`, "PATCH", body);
        toast.success(t("บันทึกแล้ว", "Saved"));
        onSaved(data, false);
      } else {
        const { data } = await studioWrite<{ data: StudioListRow }>("/api/studio", "POST", body);
        toast.success(t(`สร้าง "${name}" แล้ว`, `Created "${name}"`));
        onSaved(data, true);
      }
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    }
  }

  const title = row ? (readOnly ? row.name : t(`แก้โปรเจกต์ — ${row.name}`, `Edit project — ${row.name}`)) : t("โปรเจกต์ใหม่", "New project");

  return (
    <ERPModal open={open} onClose={onClose} title={title} size="md" defaultExpanded={false} storageKey="studio-project-form"
      hasUnsavedChanges={!readOnly && dirty}
      footer={readOnly ? (
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
      ) : (
        <div className="flex w-full items-center gap-2">
          {onTrash && (
            <button type="button" onClick={onTrash} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-rose-50 hover:text-rose-600">
              <Icon name="trash" /> {t("ย้ายไปถังขยะ", "Move to trash")}
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <SaveButton onSave={save} disabled={!!row && !dirty} label={row ? t("บันทึก", "Save") : t("สร้าง", "Create")} />
        </div>
      )}>
      {readOnly ? <ReadView d={d} /> : (
        <div className="space-y-3">
          <ERPFormField label={t("ใบงาน Creative (ไม่บังคับ)", "Creative task (optional)")} hint={t("เลือกใบงานแล้ว ระบบเติมชื่อและแบรนด์ให้ถ้ายังว่าง", "Picking a task fills in the name and brand if empty")}>
            <CreativeTaskPicker value={d.task} onChange={pickTask} />
          </ERPFormField>
          <ERPFormField label={t("ชื่อโปรเจกต์", "Project name")} required error={nameErr ? t("ใส่ชื่อโปรเจกต์ก่อน", "Enter a project name first") : undefined}>
            <ERPInput value={d.name} maxLength={200} error={nameErr} placeholder={t("เช่น Holiday Sale ธ.ค.", "e.g. Holiday Sale Dec")}
              onChange={(e) => { setNameErr(false); set({ name: e.target.value }); }} />
          </ERPFormField>
          <ERPFormField label={t("แบรนด์", "Brand")}>
            <BrandSelect brands={brands} value={d.brand_id} onChange={(id) => set({ brand_id: id })} emptyLabel={t("— ไม่ระบุ —", "— None —")} />
          </ERPFormField>
          <ERPFormField label={t("ขนาด (เลือกได้หลายแบบ)", "Sizes (pick several)")} required error={sizeErr ? t("เลือกขนาดอย่างน้อย 1 แบบ", "Pick at least 1 size") : undefined}>
            <div className="flex flex-wrap gap-1.5">
              {sizeOptions.map((s) => {
                const on = d.sizes.some((x) => x.key === s.key);
                return (
                  <button key={s.key} type="button" onClick={() => toggleSize(s)} aria-pressed={on}
                    className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
                    {on && <Icon name="check" className="mr-0.5" />}{sizeText(s)}
                  </button>
                );
              })}
            </div>
          </ERPFormField>
          <ERPFormField label={t("สินค้า (รุ่น)", "Products (models)")}>
            <div className="space-y-1.5">
              {d.products.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {d.products.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      {p.code}
                      <button type="button" aria-label={t(`เอา ${p.code} ออก`, `Remove ${p.code}`)} onClick={() => set({ products: d.products.filter((x) => x.id !== p.id) })} className="text-slate-400 hover:text-rose-600"><Icon name="x" /></button>
                    </span>
                  ))}
                </div>
              )}
              <ParentSkuPicker value={null} disableCreate placeholder={t("ค้นรหัส / ชื่อรุ่นสินค้า แล้วกดเพิ่ม…", "Search code / model name, then add…")}
                onChange={(v) => { if (v && !d.products.some((p) => p.id === v.id)) set({ products: [...d.products, v] }); }} />
            </div>
          </ERPFormField>
          {row && (
            <ERPFormField label={t("สถานะ", "Status")} hint={canApprove ? undefined : t("อนุมัติ / ส่งคอนเทนต์ ต้องให้หัวหน้าเป็นคนเปลี่ยน", "Only a lead can set Approved / Sent to content")}>
              <ERPSelect value={d.status} onChange={(e) => set({ status: e.target.value as StudioStatus })} options={statusOptions} />
            </ERPFormField>
          )}
          <ERPFormField label={t("โน้ต", "Note")}>
            <ERPTextarea value={d.note} maxLength={2000} rows={3} placeholder={t("ไอเดีย / ข้อความที่อยากใส่ / สิ่งที่ต้องระวัง", "Ideas / copy to include / things to watch out for")}
              onChange={(e) => set({ note: e.target.value })} />
          </ERPFormField>
        </div>
      )}
    </ERPModal>
  );
}

function ReadView({ d }: { d: Draft }) {
  const t = useT();
  const st = statusInfo(d.status);
  const line = (label: string, value: React.ReactNode) => (
    <div className="flex gap-3 py-1.5 text-sm"><span className="w-24 shrink-0 text-slate-500">{label}</span><span className="min-w-0 flex-1 text-slate-800">{value || "—"}</span></div>
  );
  return (
    <div className="divide-y divide-slate-100">
      {line(t("สถานะ", "Status"), <ToneChip tone={st.tone}>{t(st.th, st.en)}</ToneChip>)}
      {line(t("ขนาด", "Sizes"), d.sizes.map(sizeText).join(" · "))}
      {line(t("สินค้า", "Products"), d.products.map((p) => `${p.code} ${p.name}`).join(", "))}
      {line(t("ใบงาน", "Task"), d.task ? `${d.task.code ?? ""} ${d.task.name}` : "")}
      {line(t("โน้ต", "Note"), d.note ? <span className="whitespace-pre-wrap">{d.note}</span> : "")}
    </div>
  );
}
