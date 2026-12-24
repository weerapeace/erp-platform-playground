"use client";
/** เลือกชุดเข้าหมวด — ติ๊กการ์ด (Shift = เป็นช่วง) กด "ใช้ชุดที่เลือก" แล้วค่าไปอยู่ในร่าง · ของกลาง ERPModal · useSelectMode · Choice */
import { useMemo, useState } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { EmptyState } from "@/components/state-views";
import { catsOf, pickedRefs, type GalleryCategory } from "@/lib/sample-gallery-settings";
import { sampleImgUrl } from "../parts";
import { btn, cardName, catName, field, type NumberedCard } from "./shared";

export function SetTile({ card, name, note, on, onClick, press }: { card: NumberedCard; name: string; note?: string; on: boolean; onClick: (e: React.MouseEvent) => void; press?: object }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} {...press} className={`relative min-w-0 overflow-hidden rounded-xl border-2 bg-white text-left [content-visibility:auto] [contain-intrinsic-size:auto_190px] ${on ? "border-violet-500" : "border-slate-200 hover:border-slate-300"}`}>
      <img src={sampleImgUrl(card.photo.key, 320)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
      <span className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md border ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300 bg-white/90 text-transparent"}`}><Icon value="i:check" /></span>
      <span className="block truncate px-2 pt-1.5 text-[12.5px] text-slate-800">{name}</span>
      <span className="block truncate px-2 pb-1.5 text-[11px] text-slate-500">{note ?? card.label}</span>
    </button>
  );
}
export const tileGrid = "grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6";

/** เปิด = ติดตั้งใหม่ทุกครั้ง (ใส่ key ที่ผู้เรียก) */
export function PickSetsDialog({ category, categories, cards, canEdit, onClose, onDone }: {
  category: GalleryCategory; categories: readonly GalleryCategory[]; cards: readonly NumberedCard[]; canEdit: boolean; onClose: () => void; onDone: (refs: string[]) => void;
}) {
  const t = useT();
  const start = useMemo(() => new Set(cards.filter((c) => catsOf(c, categories).includes(category.key)).map((c) => c.ref)), [cards, categories, category.key]);
  const [sel, setSel] = useState<Set<string>>(start);
  const [view, setView] = useState<"all" | "free" | "in">("all"), [q, setQ] = useState("");
  const free = useMemo(() => new Set(cards.filter((c) => !catsOf(c, categories).length).map((c) => c.ref)), [cards, categories]);
  const need = q.trim().toLowerCase();
  const shown = cards.filter((c) => (view === "all" || (view === "free" ? free.has(c.ref) : start.has(c.ref))) && (!need || `${cardName(c, t)} ${c.name ?? ""} ${c.name_en ?? ""} ${c.label}`.toLowerCase().includes(need)));
  const sm = useSelectMode({ order: shown.map((c) => c.ref), selected: sel, onChange: setSel, enabled: canEdit });
  const changed = sel.size !== start.size || [...sel].some((r) => !start.has(r));
  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="sample-cat-sets" hasUnsavedChanges={changed} title={t(`เลือกชุดในหมวด "${catName(category, t)}"`, `Sets in "${catName(category, t)}"`)} description={t("ชุดหนึ่งอยู่ได้หลายหมวด", "A set can be in more than one category")}
      footer={canEdit ? <div className="flex flex-wrap items-center justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!changed} onClick={() => onDone(pickedRefs(category.refs ?? [], cards, sel))} className="inline-flex h-9 items-center rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50 max-sm:h-11">{t(`ใช้ชุดที่เลือก (${sel.size})`, `Use selected (${sel.size})`)}</button></div> : undefined}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Choice use="one" value={view} onChange={setView} options={[{ key: "all" as const, label: t("ทุกชุด", "All sets"), count: cards.length }, { key: "free" as const, label: t("ยังไม่มีหมวด", "No category"), count: free.size }, { key: "in" as const, label: t("อยู่ในหมวดนี้", "In this category"), count: start.size }]} />
          <input type="search" className={`${field} sm:!w-64`} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("ค้นหาชุด", "Search sets")} placeholder={t("ค้นหาชื่อรุ่น / อัลบั้ม", "Search name / album")} />
        </div>
        {sm.mode && <SelectModeBar count={sel.size} total={shown.length} onAll={sm.selectAll} onClear={sm.exit} />}
        {!shown.length ? <EmptyState title={t("ไม่มีชุดตรงนี้", "No sets here")} /> : <div className={tileGrid}>{shown.map((c) => <SetTile key={c.ref} card={c} name={cardName(c, t)} on={sel.has(c.ref)} press={sm.pressProps(c.ref)} onClick={(e) => canEdit && sm.pick(c.ref, e)} />)}</div>}
      </div>
    </ERPModal>
  );
}
