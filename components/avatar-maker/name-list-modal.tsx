"use client";
/**
 * ป๊อป "วางรายชื่อจาก ChatGPT" — วางข้อความรายชื่อ (1. ชื่อไทย | English name) → ดูก่อนว่ารูปไหนได้ชื่ออะไร → ยืนยัน
 *   เติมตามลำดับรูปในคิว เฉพาะช่องที่ยังว่าง (ตัวแกะ: lib/avatar-name-list)
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { parseNameList, type PartName } from "@/lib/avatar-name-list";
import { curOf, type QItem } from "./part-queue";

export function NameListModal({ items, onClose, onApply }: { items: QItem[]; onClose: () => void; onApply: (names: PartName[]) => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const names = useMemo(() => parseNameList(text), [text]);
  const willFill = items.filter((it, i) => names[i] && ((!it.nameTh.trim() && names[i].th) || (!it.nameEn.trim() && names[i].en))).length;
  return (
    <ERPModal open onClose={onClose} title={t("วางรายชื่อจาก ChatGPT", "Paste names from ChatGPT")} size="lg" hasUnsavedChanges={!!text.trim()} defaultExpanded={false} storageKey="avatar-name-list"
      footer={<div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-slate-500">{names.length ? t(`อ่านได้ ${names.length} ชื่อ · จะเติม ${willFill} รูป`, `Read ${names.length} names · fills ${willFill} images`) : t("ยังอ่านชื่อไม่ได้", "No names read yet")}</span>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!willFill} onClick={() => onApply(names)} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{t("เติมชื่อ", "Fill names")}</button>
      </div>}>
      <div className="space-y-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} autoFocus
          placeholder={t("วางรายชื่อที่ ChatGPT ตอบ เช่น\n1. ผมบ็อบ | Bob cut\n2. ผมหางม้า | Ponytail", "Paste the list ChatGPT replied, like\n1. ผมบ็อบ | Bob cut\n2. ผมหางม้า | Ponytail")}
          className="w-full rounded-lg border border-slate-300 p-2 font-mono text-sm" />
        <p className="text-[11px] text-slate-500">{t("ชื่อที่ 1 ไปรูปที่ 1 ในคิว ตามลำดับ · รูปที่ตั้งชื่อไว้แล้วไม่ถูกทับ", "Name 1 goes to image 1 in the queue, in order. Names you already typed are kept.")}</p>
        {names.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((it, i) => {
              const n = names[i]; const c = curOf(it);
              const thNew = n && !it.nameTh.trim() && n.th, enNew = n && !it.nameEn.trim() && n.en;
              return (
                <div key={it.id} className="flex items-center gap-3 px-2 py-1.5 text-sm">
                  <span className="w-5 text-right text-xs text-slate-400">{i + 1}</span>
                  <span className="block h-9 w-9 shrink-0 overflow-hidden rounded bg-slate-50">{/* eslint-disable-next-line @next/next/no-img-element */}{c && <img src={c.url} alt="" className="h-full w-full object-contain" />}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {thNew ? <b className="text-emerald-700">{n.th}</b> : <span className="text-slate-600">{it.nameTh || "—"}</span>}
                    <span className="text-slate-400"> · </span>
                    {enNew ? <b className="text-emerald-700">{n.en}</b> : <span className="text-slate-600">{it.nameEn || "—"}</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-400">{!n ? t("ไม่มีชื่อในรายการ", "No name in list") : thNew || enNew ? t("เติมใหม่", "New") : t("มีชื่อแล้ว ข้าม", "Has a name, skipped")}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
