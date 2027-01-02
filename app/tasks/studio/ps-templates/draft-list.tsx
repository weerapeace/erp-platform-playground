"use client";

/** 🗂 รายการดราฟต์ย่อยของเทมเพลต 1 แบบ — ใช้ในเมนูบนแถบหน้าตัวแก้ และบนการ์ดหน้าแรก · เปิด ทำสำเนา เปลี่ยนชื่อ ลบ กู้คืน */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { getLang } from "@/lib/lang";
import { DRAFT_NAME_MAX, type TplDraftRow } from "@/lib/studio-tpl-drafts";
import { draftApi, useDraftRows } from "./use-tpl-drafts";

export type DraftEvents = {
  onOpen: (id: string) => void; /** จำนวนหรือชื่อเปลี่ยน */ onChanged: () => void; onRenamed?: (id: string, name: string) => void; onRemoved?: (id: string) => void;
  /** บันทึกดราฟต์ที่เปิดอยู่ให้เสร็จก่อนทำสำเนา/ลบ · false = บันทึกไม่ได้ */ flush?: (id: string) => Promise<boolean>;
};
const TOOL = "flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-40";

export function DraftList({ code, current = null, canEdit, close, onOpen, onChanged, onRenamed, onRemoved, flush }: { code: string; /** ดราฟต์ที่เปิดอยู่ */ current?: string | null; canEdit: boolean; close: () => void } & DraftEvents) {
  const t = useT(), toast = useToast();
  const [trash, setTrash] = useState(false), { rows, error, reload } = useDraftRows(code, trash);
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null), [busy, setBusy] = useState(false);
  const when = (iso: string) => {
    const m = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return t("เมื่อสักครู่", "just now");
    if (m < 60) return t(`${m} นาทีที่แล้ว`, `${m} min ago`);
    if (m < 1440) return t(`${Math.floor(m / 60)} ชั่วโมงที่แล้ว`, `${Math.floor(m / 60)} h ago`);
    return new Date(iso).toLocaleDateString(getLang() === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit" });
  };
  const act = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const changed = async () => { onChanged(); await reload(); };
  const rename = () => { const e = edit, was = rows?.find((r) => r.id === e?.id); setEdit(null); if (!e || !was || !e.name.trim() || e.name.trim() === was.name) return; void act(async () => { await draftApi.rename(e.id, e.name); onRenamed?.(e.id, e.name.trim()); await changed(); }); };
  const copy = (r: TplDraftRow) => act(async () => {
    if (flush && !(await flush(r.id))) throw new Error(t("บันทึกดราฟต์นี้ให้ได้ก่อน แล้วค่อยทำสำเนา", "Save this draft first, then duplicate it"));
    const tail = t(" (สำเนา)", " (copy)"), x = await draftApi.copy(r.id, r.name.slice(0, DRAFT_NAME_MAX - tail.length) + tail);
    await changed(); toast.action(t("ทำสำเนาแล้ว", "Duplicated"), t("เปิดสำเนา", "Open the copy"), () => onOpen(x.id));
  });
  const remove = (r: TplDraftRow) => act(async () => {
    await flush?.(r.id); await draftApi.remove(r.id); onRemoved?.(r.id); await changed();
    toast.undo(t(`ย้ายดราฟต์ "${r.name}" เข้าถังขยะแล้ว`, `Draft "${r.name}" moved to trash`), async () => { try { await draftApi.restore(r.id); onChanged(); await reload(); if (r.id === current) onOpen(r.id); } catch (e) { toast.error((e as Error).message); } });
  });

  return (
    <div>
      <div className="flex items-center gap-2 px-2 py-1 text-[12px] text-slate-500"><span className="min-w-0 flex-1">{trash ? t("ดราฟต์ในถังขยะ", "Drafts in trash") : t("ดราฟต์ย่อย ทั้งทีมเห็นและแก้ต่อได้", "Drafts, shared with the whole team")}</span>
        {canEdit && <button type="button" onClick={() => setTrash((v) => !v)} className="shrink-0 rounded px-1.5 py-0.5 hover:bg-slate-100 hover:text-slate-800">{trash ? t("กลับ", "Back") : <><Icon name="trash" /> {t("ถังขยะ", "Trash")}</>}</button>}</div>
      {error ? <ErrorState title={t("โหลดดราฟต์ไม่สำเร็จ", "Couldn't load the drafts")} hint={error} onRetry={() => void reload()} /> : !rows ? <div className="p-2"><LoadingState rows={2} /></div>
        : !rows.length ? <EmptyState icon={<Icon name="file" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีดราฟต์ย่อย", "No drafts yet")} />
        : <ul className="space-y-0.5">{rows.map((r) => (
          <li key={r.id} className={`flex items-center gap-1 rounded-lg pr-1 ${r.id === current ? "bg-violet-50" : "hover:bg-slate-50"}`}>
            {edit?.id === r.id
              ? <input autoFocus value={edit.name} maxLength={DRAFT_NAME_MAX} aria-label={t("ชื่อดราฟต์", "Draft name")} onFocus={(e) => e.target.select()} onChange={(e) => setEdit({ id: r.id, name: e.target.value })} onBlur={rename}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} className="m-1 min-w-0 flex-1 rounded border border-violet-400 px-2 py-1.5 text-sm focus:outline-none" />
              : <button type="button" disabled={trash} aria-current={r.id === current || undefined} onClick={() => { close(); if (r.id !== current) onOpen(r.id); }} className="flex min-w-0 flex-1 items-center gap-2 p-1 text-left">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-100 text-slate-400">{r.thumb // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={r.thumb} alt="" className="h-full w-full object-contain" /> : <Icon name="image" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-800">{r.name}</span><span className="block truncate text-[12px] text-slate-500">{r.updated_by_name ? `${r.updated_by_name} · ` : ""}{when(r.updated_at)}</span></span>
                </button>}
            {canEdit && (trash ? <button type="button" disabled={busy} onClick={() => void act(async () => { await draftApi.restore(r.id); await changed(); toast.success(t("กู้คืนดราฟต์แล้ว", "Draft restored")); })} className="shrink-0 px-2 text-[13px] text-violet-700 hover:underline">{t("กู้คืน", "Restore")}</button>
              : edit?.id !== r.id && <span className="flex shrink-0">
                <button type="button" className={TOOL} disabled={busy} title={t("เปลี่ยนชื่อ", "Rename")} aria-label={t(`เปลี่ยนชื่อ ${r.name}`, `Rename ${r.name}`)} onClick={() => setEdit({ id: r.id, name: r.name })}><Icon name="edit" /></button>
                <button type="button" className={TOOL} disabled={busy} title={t("ทำสำเนา", "Duplicate")} aria-label={t(`ทำสำเนา ${r.name}`, `Duplicate ${r.name}`)} onClick={() => void copy(r)}><Icon value="i:copy" /></button>
                <button type="button" className={`${TOOL} hover:text-rose-600`} disabled={busy} title={t("ลบ", "Delete")} aria-label={t(`ลบ ${r.name}`, `Delete ${r.name}`)} onClick={() => void remove(r)}><Icon name="trash" /></button>
              </span>)}
          </li>))}</ul>}
    </div>
  );
}
