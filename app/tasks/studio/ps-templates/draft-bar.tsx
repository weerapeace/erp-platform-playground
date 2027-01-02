"use client";

/** 🗂 เมนูดราฟต์ + ปุ่มบันทึก บนแถบหน้าตัวแก้ (แบบ A) · ตัวหลัก = ของแบบ ไม่เปลี่ยน */
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { Popover } from "@/components/popover";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { DRAFT_NAME_MAX, type OpenDraft } from "@/lib/studio-tpl-drafts";
import type { Draft } from "./detail-parts";
import { DraftList, type DraftEvents } from "./draft-list";

export function DraftBar({ code, count, open, dirty, canEdit, sentJob, onMain, onSave, onCreate, onReload, ...ev }: {
  code: string; count: number; open: OpenDraft<Draft> | null; dirty: boolean; canEdit: boolean; /** กำลังแก้งานที่ส่งไปแล้ว (บันทึกด้วยปุ่มล่าง ไม่ใช่ดราฟต์) */ sentJob: boolean;
  onMain: () => void; onSave: () => Promise<boolean>; onCreate: (name: string) => Promise<void>; /** โหลดของล่าสุดแทนที่แก้อยู่ */ onReload: () => void;
} & DraftEvents) {
  const t = useT(), toast = useToast();
  const [name, setName] = useState<string | null>(null), box = useRef<HTMLInputElement>(null);
  const ask = () => setName(open ? `${open.name} 2`.slice(-DRAFT_NAME_MAX) : t(`ดราฟต์ ${count + 1}`, `Draft ${count + 1}`));
  const create = async () => { const n = name?.trim(); if (!n) return; try { await onCreate(n); setName(null); } catch (e) { toast.error((e as Error).message); } };
  const save = async () => { if (await onSave()) toast.success(t("บันทึกดราฟต์แล้ว", "Draft saved")); else toast.error(t("บันทึกไม่ได้ เปิดเมนูดราฟต์เพื่อดูวิธีแก้", "Couldn't save. Open the draft menu to see what to do")); };
  const bad = open && (open.state === "conflict" || open.state === "gone" || open.state === "error");
  const note = !open ? null : open.state === "conflict" ? t("มีคนแก้ไปก่อน", "Changed by someone else") : open.state === "gone" ? t("ดราฟต์ถูกลบ", "Draft deleted") : open.state === "error" ? t("บันทึกไม่ได้ กำลังลองใหม่", "Not saved, retrying") : open.state === "saving" ? t("กำลังบันทึก…", "Saving…") : dirty ? t("ยังไม่บันทึก", "Not saved yet") : t("บันทึกแล้ว", "Saved");
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <Popover width={340} panelClassName="w-[340px] max-w-[calc(100vw-16px)] p-1.5" trigger={(toggle, on) => (
        <button type="button" onClick={toggle} aria-expanded={on} title={t("ดราฟต์ย่อยของแบบนี้", "Drafts of this design")} className={`inline-flex h-8 max-w-[46vw] items-center gap-1.5 rounded-lg border px-2.5 text-[13px] sm:max-w-64 ${open ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
          <span className="min-w-0 truncate">{open ? open.name : t("ตัวหลัก", "Main")}</span>{!open && count > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-600">{count}</span>}<Icon value="i:chevron-down" />
        </button>)}>
        {(close) => <div role="dialog" aria-label={t("ดราฟต์ย่อย", "Drafts")} className="space-y-1">
          {bad && <div className="space-y-1.5 rounded-lg bg-amber-50 p-2 text-[13px] text-amber-900">
            <p>{open.state === "conflict" ? t(`${open.by ?? "เพื่อนในทีม"} บันทึกดราฟต์นี้ไปก่อน ที่คุณแก้ยังอยู่บนจอ`, `${open.by ?? "A teammate"} saved this draft first. Your changes are still on screen`) : open.state === "gone" ? t("ดราฟต์นี้ถูกลบไปแล้ว ที่คุณแก้ยังอยู่บนจอ", "This draft was deleted. Your changes are still on screen") : t("บันทึกไม่ได้ เช็กอินเทอร์เน็ต ระบบจะลองใหม่เอง", "Couldn't save. Check your connection; we'll keep trying")}</p>
            <div className="flex flex-wrap gap-3">{canEdit && <button type="button" className="font-medium underline" onClick={() => { close(); ask(); }}>{t("บันทึกของฉันเป็นดราฟต์ใหม่", "Save mine as a new draft")}</button>}
              {open.state === "conflict" && <button type="button" className="underline" onClick={() => { close(); onReload(); }}>{t("ทิ้งที่ฉันแก้ ใช้ของล่าสุด", "Discard mine, use the latest")}</button>}</div>
          </div>}
          <button type="button" aria-current={!open || undefined} onClick={() => { close(); if (open) onMain(); }} className={`flex w-full items-center gap-2 rounded-lg p-2 text-left ${open ? "hover:bg-slate-50" : "bg-violet-50"}`}><Icon name="lock" className="text-slate-400" /><span className="min-w-0"><span className="block text-sm text-slate-800">{t("ตัวหลัก", "Main")}</span><span className="block text-[12px] text-slate-500">{t("ของแบบ ไม่เปลี่ยน", "The original design, never changes")}</span></span></button>
          <div className="border-t border-slate-100 pt-1"><DraftList code={code} current={open?.id ?? null} canEdit={canEdit} close={close} {...ev} /></div>
          {canEdit && !sentJob && <button type="button" onClick={() => { close(); ask(); }} className="flex w-full items-center gap-2 rounded-lg border-t border-slate-100 p-2 text-sm font-medium text-violet-700 hover:bg-violet-50"><Icon name="plus" /> {t("บันทึกเป็นดราฟต์ใหม่", "Save as a new draft")}</button>}
        </div>}
      </Popover>
      {canEdit && !sentJob && (open
        ? <><SaveButton size="sm" variant="subtle" disabled={!dirty || open.state === "conflict" || open.state === "gone"} onSave={save} className="shrink-0" /><span aria-live="polite" className={`min-w-0 truncate text-[12px] ${bad ? "text-rose-600" : "text-slate-500"}`}>{note}</span></>
        : <SaveButton size="sm" variant="subtle" disabled={!dirty} onSave={ask} label={t("บันทึกเป็นดราฟต์", "Save as draft")} className="shrink-0" />)}
      <ERPModal open={name !== null} onClose={() => setName(null)} size="sm" title={t("บันทึกเป็นดราฟต์ใหม่", "Save as a new draft")}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setName(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={create} disabled={!name?.trim()} /></div>}>
        <label className="block text-[13px] text-slate-600">{t("ชื่อดราฟต์", "Draft name")}
          <input ref={box} autoFocus value={name ?? ""} maxLength={DRAFT_NAME_MAX} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); const b = box.current?.closest("[data-erp-modal]")?.querySelector<HTMLButtonElement>("button[data-no-save-shortcut]"); b?.click(); } }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none" /></label>
        <p className="mt-2 text-[12px] text-slate-500">{t("ตัวหลักของแบบไม่เปลี่ยน หลังจากนี้แก้อะไรในดราฟต์ ระบบบันทึกให้เอง", "The main design stays as it is. From now on, changes in this draft save by themselves")}</p>
      </ERPModal>
    </span>
  );
}
