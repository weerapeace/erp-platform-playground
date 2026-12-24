"use client";
/** ส่วน "หมวดหมู่": เปิด/ปิดโชว์ · จัดลำดับ · หมวดของทีม (ชื่อไทย/อังกฤษ เลือกชุด ลบ-เอากลับ) — แก้ในร่าง กดบันทึกทีเดียว */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { CAT_NAME_MAX, isSystemCat, type GalleryCategory } from "@/lib/sample-gallery-settings";
import { btn, catCount, catName, field, type NumberedCard } from "./shared";

export function CategoriesSection({ categories, cards, canEdit, onChange, onPick, onSuggest, suggestCount }: {
  categories: GalleryCategory[]; cards: readonly NumberedCard[]; canEdit: boolean;
  onChange: (fn: (c: GalleryCategory[]) => GalleryCategory[]) => void;
  onPick: (key: string) => void; onSuggest: () => void; suggestCount: number;
}) {
  const t = useT(), toast = useToast();
  const [name, setName] = useState(""), [nameEn, setNameEn] = useState("");
  const live = categories.filter((c) => !c.deleted), gone = categories.filter((c) => c.deleted);
  const move = (from: number, to: number) => onChange((all) => [...moveItem(all.filter((c) => !c.deleted), from, to), ...all.filter((c) => c.deleted)]);
  const { rowProps, handleProps, rowCls } = useDragReorder(move);
  const patch = (key: string, d: Partial<GalleryCategory>) => onChange((all) => all.map((c) => (c.key === key ? { ...c, ...d } : c)));
  const remove = (c: GalleryCategory) => {
    patch(c.key, { deleted: true });
    toast.undo(t(`ลบหมวด "${catName(c, t)}" แล้ว ชุดข้างในยังอยู่`, `Deleted "${catName(c, t)}". Its sets are kept.`), () => patch(c.key, { deleted: false }), { label: t("ย้อนกลับ", "Undo") });
  };
  const purge = (c: GalleryCategory) => {
    onChange((all) => all.filter((x) => x.key !== c.key));
    toast.undo(t("เอาออกจากรายการที่ลบแล้ว", "Removed for good"), () => onChange((all) => (all.some((x) => x.key === c.key) ? all : [...all, c])), { label: t("ย้อนกลับ", "Undo") });
  };
  const add = () => {
    const th = name.trim(), en = nameEn.trim();
    if (!th && !en) return;
    if (live.some((c) => c.name?.trim().toLowerCase() === (th || en).toLowerCase())) { toast.error(t("มีหมวดชื่อนี้แล้ว", "This category already exists")); return; }
    const key = `own:${crypto.randomUUID()}`, row: GalleryCategory = { key, show: true, name: th || en, name_en: en || null, refs: [] };
    onChange((all) => { const at = all.findIndex((c) => c.key === "months"); return at < 0 ? [...all, row] : [...all.slice(0, at), row, ...all.slice(at)]; });
    setName(""); setNameEn(""); onPick(key);
  };
  const count = (c: GalleryCategory) => {
    if (c.key === "liked") return t("ขึ้นเมื่อลูกค้ากดหัวใจแล้ว", "Appears once the customer likes a set");
    if (c.key === "months") return t("เดือนละ 1 ปุ่ม", "One button per month");
    const n = catCount(c.key, cards, categories);
    return n ? t(`${n} ชุด`, `${n} sets`) : t("ยังไม่มีชุด ลูกค้าจะยังไม่เห็น", "No sets yet, hidden from the customer");
  };
  const arrow = (i: number, to: number, icon: string, label: string) => <button type="button" aria-label={label} title={label} disabled={!canEdit || to < 0 || to >= live.length} onClick={() => move(i, to)} className="hidden h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 sm:flex"><Icon value={icon} /></button>;
  return (
    <div className="space-y-4">
      {suggestCount > 0 && canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-[13px] text-violet-900">
          <span className="min-w-[200px] flex-1">{t(`ระบบเสนอหมวดให้ ${suggestCount} ชุดจากชื่อรุ่น ตรวจแล้วค่อยกดยืนยัน`, `Categories suggested for ${suggestCount} sets from their names. Check before confirming.`)}</span>
          <button type="button" className={btn} onClick={onSuggest}><Icon value="i:list-check" />{t("ตรวจที่เสนอ", "Review")}</button>
        </div>
      )}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {live.map((c, i) => {
          const own = !isSystemCat(c.key), label = catName(c, t) || t("หมวดใหม่", "New category");
          return (
            <li key={c.key} {...rowProps(i)} className={`flex items-start gap-2 p-2.5 ${rowCls(i)}`}>
              {canEdit && <DragHandle {...handleProps(i)} title={t("ลากจัดลำดับ", "Drag to reorder")} className="mt-1.5" />}
              <div className="min-w-0 flex-1">
                {own ? (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <input className={field} value={c.name ?? ""} maxLength={CAT_NAME_MAX} disabled={!canEdit} aria-label={t("ชื่อหมวด", "Category name")} placeholder={t("ชื่อหมวด", "Category name")} onChange={(e) => patch(c.key, { name: e.target.value })} />
                    <input className={field} value={c.name_en ?? ""} maxLength={CAT_NAME_MAX} disabled={!canEdit} aria-label={t("ชื่ออังกฤษ", "English name")} placeholder={t("ชื่ออังกฤษ", "English name")} onChange={(e) => patch(c.key, { name_en: e.target.value })} />
                  </div>
                ) : <div className="pt-1.5 text-sm font-medium text-slate-800">{label}</div>}
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-slate-500"><span>{count(c)}</span>
                  {own && <button type="button" className={btn} onClick={() => onPick(c.key)}><Icon value="i:photo" />{t("เลือกชุด", "Choose sets")}</button>}
                  {own && canEdit && <button type="button" className={`${btn} !text-rose-600`} onClick={() => remove(c)}><Icon value="i:trash" />{t("ลบ", "Delete")}</button>}
                </div>
              </div>
              {canEdit && <div className="flex">{arrow(i, i - 1, "i:chevron-up", t(`เลื่อน ${label} ขึ้น`, `Move ${label} up`))}{arrow(i, i + 1, "i:chevron-down", t(`เลื่อน ${label} ลง`, `Move ${label} down`))}</div>}
              <ToggleSwitch className="mt-1.5" on={c.show} disabled={!canEdit || c.key === "all"} onChange={(show) => patch(c.key, { show })} title={c.key === "all" ? t("หมวดนี้ต้องมีเสมอ", "Always shown") : t(`โชว์ ${label} ให้ลูกค้า`, `Show ${label} to the customer`)} />
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <form className="grid gap-2 rounded-xl border border-dashed border-slate-300 p-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className={field} value={name} maxLength={CAT_NAME_MAX} onChange={(e) => setName(e.target.value)} aria-label={t("ชื่อหมวดใหม่", "New category name")} placeholder={t("ชื่อหมวดใหม่ เช่น กระเป๋าถือ", "New category, e.g. Handbags")} />
          <input className={field} value={nameEn} maxLength={CAT_NAME_MAX} onChange={(e) => setNameEn(e.target.value)} aria-label={t("ชื่ออังกฤษของหมวดใหม่", "English name of the new category")} placeholder={t("ชื่ออังกฤษ", "English name")} />
          <button type="submit" className={`${btn} !h-10 justify-center max-sm:!h-11`} disabled={!name.trim() && !nameEn.trim()}><Icon value="i:plus" />{t("เพิ่มหมวด", "Add")}</button>
        </form>
      )}
      {gone.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-3 text-[13px] text-slate-600">
          <summary className="cursor-pointer">{t(`หมวดที่ลบไว้ ${gone.length}`, `Deleted categories: ${gone.length}`)}</summary>
          {gone.map((c) => <div key={c.key} className="mt-2 flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 truncate">{catName(c, t)} · {t(`${c.refs?.length ?? 0} ชุด`, `${c.refs?.length ?? 0} sets`)}</span>
            {canEdit && <><button type="button" className={btn} onClick={() => patch(c.key, { deleted: false })}><Icon value="i:refresh" />{t("เอากลับ", "Restore")}</button><button type="button" className={`${btn} !text-rose-600`} onClick={() => purge(c)}>{t("ลบถาวร", "Delete for good")}</button></>}</div>)}
        </details>
      )}
    </div>
  );
}
