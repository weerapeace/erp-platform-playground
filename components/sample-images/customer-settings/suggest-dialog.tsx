"use client";
/** ตรวจหมวดที่ระบบเสนอ — ชุดที่รู้ชื่อแน่ติ๊กไว้ให้ ชุดที่เดาจากรูปไม่ติ๊ก · กดยืนยันแล้วค่าไปอยู่ในร่าง (ยังต้องกดบันทึก) */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { EmptyState } from "@/components/state-views";
import { CAT_NAME_MAX, type CatSuggestion } from "@/lib/sample-gallery-settings";
import { SetTile, tileGrid } from "./pick-sets-dialog";
import { btn, cardName, field, type NumberedCard } from "./shared";

export type ConfirmedCat = { key: string | null; name: string; name_en: string | null; refs: string[] };
export function SuggestDialog({ suggestions, cards, onClose, onConfirm }: { suggestions: readonly CatSuggestion[]; cards: readonly NumberedCard[]; onClose: () => void; onConfirm: (cats: ConfirmedCat[]) => void }) {
  const t = useT();
  const byRef = useMemo(() => new Map(cards.map((c) => [c.ref, c])), [cards]);
  const [rows, setRows] = useState(() => suggestions.map((s) => ({ ...s, on: new Set(s.items.filter((i) => i.sure).map((i) => i.ref)) })));
  const [touched, setTouched] = useState(false);
  const edit = (at: number, d: Partial<(typeof rows)[number]>) => { setTouched(true); setRows((r) => r.map((x, i) => (i === at ? { ...x, ...d } : x))); };
  const picked = rows.filter((r) => r.on.size), total = picked.reduce((n, r) => n + r.on.size, 0), nameless = picked.some((r) => !r.name.trim() && !r.name_en.trim());
  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="sample-cat-suggest" hasUnsavedChanges={touched} title={t("หมวดที่ระบบเสนอ", "Suggested categories")}
      description={t("ดูจากคำในชื่อรุ่น เอาติ๊กออกจากชุดที่ไม่ใช่ แล้วกดยืนยัน", "Based on words in the names. Untick sets that don't belong, then confirm.")}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">{nameless && <span className="text-[13px] text-rose-600">{t("มีหมวดที่ยังไม่มีชื่อ", "A category has no name")}</span>}<button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!total || nameless} onClick={() => onConfirm(picked.map((r) => ({ key: r.key, name: r.name.trim() || r.name_en.trim(), name_en: r.name_en.trim() || null, refs: [...r.on] })))}
          className="inline-flex h-9 items-center rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50 max-sm:h-11">{t(`ยืนยัน ${total} ชุด`, `Confirm ${total} sets`)}</button></div>}>
      {!rows.length ? <EmptyState title={t("ยังไม่มีหมวดให้เสนอ", "Nothing to suggest yet")} hint={t("ตั้งชื่อรุ่นหรือจับคู่รูปกับ SKU ก่อน ระบบจะเสนอหมวดจากชื่อให้", "Name the sets or match photos to SKUs first.")} /> : (
        <div className="space-y-5">
          {rows.map((r, at) => { const all = r.on.size === r.items.length; return (
            <section key={at}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {r.key ? <h3 className="text-sm font-semibold text-slate-800">{t(r.name, r.name_en)} <span className="font-normal text-slate-500">{t("(เพิ่มเข้าหมวดเดิม)", "(adds to existing)")}</span></h3> : <>
                  <input className={`${field} sm:!w-52`} value={r.name} maxLength={CAT_NAME_MAX} aria-label={t("ชื่อหมวด", "Category name")} onChange={(e) => edit(at, { name: e.target.value })} />
                  <input className={`${field} sm:!w-52`} value={r.name_en} maxLength={CAT_NAME_MAX} aria-label={t("ชื่ออังกฤษ", "English name")} onChange={(e) => edit(at, { name_en: e.target.value })} /></>}
                <span className="text-[13px] text-slate-500">{t(`เลือก ${r.on.size} จาก ${r.items.length} ชุด`, `${r.on.size} of ${r.items.length} sets`)}</span>
                <button type="button" className={btn} onClick={() => edit(at, { on: all ? new Set() : new Set(r.items.map((i) => i.ref)) })}>{all ? t("ไม่เอาหมวดนี้", "Skip this one") : t("เลือกทั้งหมวด", "Select all")}</button>
              </div>
              <div className={tileGrid}>{r.items.map((i) => { const c = byRef.get(i.ref); return c && <SetTile key={i.ref} card={c} name={cardName(c, t)} note={i.sure ? undefined : t(`ไม่แน่ใจ · คล้าย ${c.guess ?? ""}`, `Unsure · looks like ${c.guess ?? ""}`)} on={r.on.has(i.ref)}
                onClick={() => { const on = new Set(r.on); if (!on.delete(i.ref)) on.add(i.ref); edit(at, { on }); }} />; })}</div>
            </section>
          ); })}
        </div>
      )}
    </ERPModal>
  );
}
