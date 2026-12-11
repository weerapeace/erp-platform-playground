"use client";
/**
 * คลังโมเดล 3D กลาง — ป๊อปอัปรายละเอียดโมเดล: ภาพหมุนได้ · แก้ชื่อ (ไทย/อังกฤษ) หมวด ขนาดจริง (ซม.) · ใช้ที่ไหนบ้าง · ลบ (ถังขยะ) / กู้คืน
 *   โมเดลเก่าที่ยังไม่มีรูปตัวอย่าง → เปิดดูครั้งแรกแล้วสร้างรูปให้เอง (เฉพาะคนแก้ได้)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { SaveButton } from "@/components/save-button";
import { uploadFileByRule } from "@/lib/file-upload";
import { M3D_CATEGORIES, M3D_MANAGE, M3D_STORAGE, M3D_UPLOAD, fmtBytes, type M3dCategory, type Model3d, type Model3dUse } from "@/lib/models3d";
import { makeThumbnailer } from "@/lib/model3d-split";
import type { Three } from "@/lib/three-loader";
import { ModelViewer } from "./model-viewer";
import { m3dCall, useSignedRefs } from "./shared";

type Form = { name: string; name_en: string; category: M3dCategory; w: number; d: number; h: number; price: number; wind: boolean };
const formOf = (m: Model3d): Form => ({ name: m.name, name_en: m.name_en ?? "", category: m.category, w: Number(m.w), d: Number(m.d), h: Number(m.h), price: Number(m.price ?? 0), wind: !!m.wind });

export function ModelDetailModal({ model, canPrice, onClose, onChanged }: { model: Model3d; canPrice: boolean; onClose: () => void; onChanged: (m: Model3d | null, opts?: { removed?: boolean; restored?: boolean }) => void }) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can(M3D_UPLOAD) || can(M3D_MANAGE);
  const priceEdit = canPrice && can("shop_planner.edit");
  const trashed = !!model.deleted_at;
  const [f, setF] = useState<Form>(() => formOf(model));
  const [uses, setUses] = useState<Model3dUse[]>(model.uses ?? []);
  const urls = useSignedRefs([model.model_ref]);
  const thumbDone = useRef(false);
  useEffect(() => { setF(formOf(model)); setUses(model.uses ?? []); }, [model]);
  const dirty = JSON.stringify(f) !== JSON.stringify(formOf(model));

  const onLoaded = async (obj: Three, T: Three) => {
    if (model.thumb_ref || thumbDone.current || !canEdit || trashed) return;
    thumbDone.current = true;
    const shooter = makeThumbnailer(T);
    try {
      const blob = await shooter.shot(obj); if (!blob) return;
      const ext = blob.type === "image/webp" ? "webp" : "png";
      const ref = await uploadFileByRule({ category: M3D_STORAGE, r2Folder: M3D_STORAGE, file: new File([blob], `thumb-${model.id.slice(0, 8)}.${ext}`, { type: blob.type }) });
      const r = await m3dCall<Model3d>(`/api/models3d/${model.id}`, "PATCH", { thumb_ref: ref });
      if (r.data) onChanged({ ...model, ...r.data, uses: model.uses });
    } catch { /* ไม่มีรูปตัวอย่างก็ใช้งานได้ */ } finally { shooter.dispose(); }
  };

  const save = async () => {
    if (!f.name.trim()) { toast.error(t("ตั้งชื่อโมเดลก่อน", "Name the model first")); return; }
    const body: Record<string, unknown> = { name: f.name, name_en: f.name_en, category: f.category, w: f.w, d: f.d, h: f.h, wind: f.wind };
    if (priceEdit) body.price = f.price;
    const before = model;
    const r = await m3dCall<Model3d>(`/api/models3d/${model.id}`, "PATCH", body);
    if (r.error || !r.data) { toast.error(r.error ?? t("บันทึกไม่ได้", "Could not save")); return; }
    onChanged({ ...model, ...r.data, uses });
    toast.undo(t("บันทึกแล้ว", "Saved"), async () => {
      const back = await m3dCall<Model3d>(`/api/models3d/${model.id}`, "PATCH", { name: before.name, name_en: before.name_en ?? "", category: before.category, w: before.w, d: before.d, h: before.h, wind: !!before.wind, ...(priceEdit ? { price: before.price ?? 0 } : {}) });
      if (back.data) onChanged({ ...before, ...back.data, uses });
    });
  };
  const remove = async () => {
    const r = await m3dCall<{ uses?: Model3dUse[] }>(`/api/models3d/${model.id}`, "DELETE");
    if (r.status === 409) { if (r.data?.uses) setUses(r.data.uses); toast.error(r.error ?? t("ยังใช้อยู่ ลบไม่ได้", "Still in use")); return; }
    if (r.error) { toast.error(r.error); return; }
    onChanged(null, { removed: true });
    toast.undo(t(`ย้าย "${model.name}" ลงถังขยะแล้ว`, `Moved "${model.name_en || model.name}" to trash`), async () => {
      const back = await m3dCall<Model3d>(`/api/models3d/${model.id}`, "PATCH", { restore: true });
      if (back.data) onChanged({ ...model, ...back.data, uses: [] }, { restored: true });
    });
  };
  const restore = async () => {
    const r = await m3dCall<Model3d>(`/api/models3d/${model.id}`, "PATCH", { restore: true });
    if (r.error || !r.data) { toast.error(r.error ?? t("กู้คืนไม่ได้", "Could not restore")); return; }
    onChanged({ ...model, ...r.data, uses: [] }, { restored: true });
    toast.success(t("กู้คืนแล้ว", "Restored"));
  };

  const num = (k: "w" | "d" | "h" | "price", label: string, unit: string) => (
    <label className="block text-xs text-slate-500">{label}
      <div className="mt-0.5 flex items-center gap-1"><input type="number" min={k === "price" ? 0 : 1} value={f[k]} disabled={!canEdit || trashed} onChange={(e) => setF((p) => ({ ...p, [k]: Number(e.target.value) }))} className="h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 disabled:bg-slate-50" /><span className="shrink-0">{unit}</span></div>
    </label>
  );
  return (
    <ERPModal open onClose={onClose} title={t(model.name, model.name_en || model.name)} size="lg" hasUnsavedChanges={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {canEdit && !trashed && <button type="button" onClick={() => void remove()} className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 px-3 text-sm text-rose-600 hover:bg-rose-50"><Icon name="trash" />{t("ลบ", "Delete")}</button>}
          {canEdit && trashed && <button type="button" onClick={() => void restore()} className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-200 px-3 text-sm text-emerald-700 hover:bg-emerald-50"><Icon name="arrow-back-up" />{t("กู้คืน", "Restore")}</button>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("ปิด", "Close")}</button>
          {canEdit && !trashed && <SaveButton onSave={save} disabled={!dirty} />}
        </div>
      }>
      <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
        <div>
          <ModelViewer url={urls[model.model_ref]} height={320} wind={f.wind} onLoaded={(o, T) => void onLoaded(o, T)} />
          <div className="mt-1 text-[11px] text-slate-500">{t("ลากเพื่อหมุน · ลูกกลิ้ง/บีบเพื่อซูม", "Drag to rotate · scroll/pinch to zoom")}</div>
          <div className="mt-3 rounded-lg border border-slate-200 p-2.5">
            <div className="text-sm font-semibold">{t(`ใช้อยู่ ${uses.length} ที่`, `Used in ${uses.length} place(s)`)}</div>
            {uses.length ? (
              <ul className="mt-1 space-y-1 text-sm">{uses.map((u) => <li key={`${u.kind}-${u.id}`}><a href={u.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-700 hover:underline"><Icon name={u.kind === "shop_plan" ? "building-store" : "cube"} />{u.kind === "shop_plan" ? t("แผนร้าน", "Shop plan") : t("คลัง 3D", "3D warehouse")} · {u.label}</a></li>)}</ul>
            ) : <div className="mt-0.5 text-xs text-slate-500">{t("ยังไม่มีหน้าไหนใช้ — ลบได้", "Not used anywhere yet — safe to delete")}</div>}
          </div>
        </div>
        <div className="space-y-2.5">
          <label className="block text-xs text-slate-500">{t("ชื่อ (ไทย)", "Name (Thai)")}<input value={f.name} disabled={!canEdit || trashed} maxLength={120} onChange={(e) => setF((p) => ({ ...p, name: e.target.value }))} className="mt-0.5 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 disabled:bg-slate-50" /></label>
          <label className="block text-xs text-slate-500">{t("ชื่ออังกฤษ", "English name")}<input value={f.name_en} disabled={!canEdit || trashed} maxLength={120} onChange={(e) => setF((p) => ({ ...p, name_en: e.target.value }))} className="mt-0.5 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 disabled:bg-slate-50" /></label>
          <div className="text-xs text-slate-500">{t("หมวด", "Category")}</div>
          <div className="flex flex-wrap gap-1.5">{M3D_CATEGORIES.map((c) => (
            <button key={c.key} type="button" disabled={!canEdit || trashed} aria-pressed={f.category === c.key} onClick={() => setF((p) => ({ ...p, category: c.key }))}
              className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs ${f.category === c.key ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Icon name={c.icon} />{t(c.th, c.en)}</button>
          ))}</div>
          <div className="pt-1 text-xs font-medium text-slate-600">{t("ขนาดจริง (ตั้งครั้งเดียว ใช้ได้ทุกหน้า 3D)", "Real size (set once, used on every 3D page)")}</div>
          <div className="grid grid-cols-3 gap-2">{num("w", t("กว้าง", "Width"), t("ซม.", "cm"))}{num("d", t("ลึก", "Depth"), t("ซม.", "cm"))}{num("h", t("สูง", "Height"), t("ซม.", "cm"))}</div>
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-2 text-xs text-slate-600">
            <input type="checkbox" className="mt-0.5" checked={f.wind} disabled={!canEdit || trashed} onChange={(e) => setF((p) => ({ ...p, wind: e.target.checked }))} />
            <span><span className="font-medium text-slate-700">{t("ลมพัด (ยอดไหวเบา ๆ)", "Wind sway (top moves gently)")}</span><br />{t("เหมาะกับต้นไม้/พืช · ใช้ทุกหน้า 3D · ปิดเองบนมือถือและเมื่อซ่อนหน้า", "For trees/plants · used on every 3D page · off on phones and when the page is hidden")}</span>
          </label>
          {canPrice && <div className="grid grid-cols-2 gap-2">{priceEdit ? num("price", t("ราคาประมาณ", "Est. price"), "฿") : <div className="text-xs text-slate-500">{t("ราคาประมาณ", "Est. price")} <b className="text-slate-800">฿{Number(model.price ?? 0).toLocaleString()}</b></div>}</div>}
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
            <dt className="text-slate-500">{t("ขนาดไฟล์", "File size")}</dt><dd>{fmtBytes(model.size_bytes) || "—"}</dd>
            <dt className="text-slate-500">{t("จำนวนหน้า", "Triangles")}</dt><dd>{model.tris ? model.tris.toLocaleString() : "—"}</dd>
            {model.set_label && <><dt className="text-slate-500">{t("มาจากชุด", "From set")}</dt><dd className="truncate">{model.set_label}</dd></>}
            {model.source_file && <><dt className="text-slate-500">{t("ไฟล์ต้นฉบับ", "Source file")}</dt><dd className="truncate" title={model.source_file}>{model.source_file}</dd></>}
            <dt className="text-slate-500">{t("อัปโดย", "Uploaded by")}</dt><dd className="truncate">{model.created_by || "—"}</dd>
            <dt className="text-slate-500">{t("แก้ล่าสุด", "Last edited")}</dt><dd>{new Date(model.updated_at).toLocaleDateString("th-TH")}</dd>
          </dl>
        </div>
      </div>
    </ERPModal>
  );
}
