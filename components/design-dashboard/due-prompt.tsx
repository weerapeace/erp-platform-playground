"use client";
/**
 * ⏰ ป๊อปถามงานถึงกำหนดส่ง (เจ้าของเลือก 2026-12-13 · ข้อเสนอ 1-4)
 * ถึง/เลยวันส่งแล้ว แต่ยังอยู่ขั้นทำตัวอย่าง → ถามทีละงาน:
 *   ส่งลูกค้าแล้ว (ยืนยันก่อน) · ยังไม่ส่ง = เลื่อนวัน (ติ๊กวันใหม่ในปฏิทินกลาง) · ยกเลิกงาน (ยืนยัน · ย้อนได้)
 * + ส่งลูกค้าแล้วทั้งหมด · ถามอีกทีพรุ่งนี้ · ช่องเหตุผล (ลงคอมเมนต์ใบงาน)
 * บันทึกจริงทำที่หน้าแม่ (onApply → PATCH ใบงานเดิม = ตรวจสถานะ + ลงประวัติ) · กฎอยู่ lib/design-due-prompt
 */
import { useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DocCalendar, type CalDoc } from "@/components/doc-calendar";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import type { StatusMeta } from "@/lib/design-sheets-meta";
import { addDaysYmd, daysLate, dueCancelTarget, dueSentTarget } from "@/lib/design-due-prompt";
import { sheetCoverUrl, sheetIsOwn } from "./dashboard-helpers";

export type DueAction = { id: string; patch: { status?: string; deadline?: string }; reason?: string; kind: "sent" | "postpone" | "cancel" };
/** คืนฟังก์ชันย้อนกลับ (null = บันทึกไม่สำเร็จ) */
export type DueApply = (actions: DueAction[]) => Promise<(() => Promise<void>) | null>;

type RowMode = null | "sent" | "postpone" | "cancel";
type RowDone = { text: string; undo: () => Promise<void> };

export function DueDatePrompt({ open, onClose, ids, sheets, statusMeta, calDocs, today, onApply, onSnooze, onOpenSheet }: {
  open: boolean;
  onClose: () => void;
  /** ใบที่ถาม (จับไว้ตอนเปิด — ทำแล้วไม่หายจากรายการ จะได้เห็นผล + ย้อนได้) */
  ids: string[];
  sheets: DesignSheetListItem[];
  statusMeta: StatusMeta;
  /** งานในปฏิทินกำหนดส่ง (โชว์ในปฏิทินเลือกวันใหม่ ดูว่าวันไหนงานแน่น) */
  calDocs: CalDoc[];
  today: string;
  onApply: DueApply;
  /** ถามอีกทีพรุ่งนี้ (ไม่ส่ง = ซ่อนปุ่ม) */
  onSnooze?: () => void;
  onOpenSheet: (id: string) => void;
}) {
  const t = useT();
  const byId = useMemo(() => new Map(sheets.map((s) => [s.id, s])), [sheets]);
  const rows = ids.map((id) => byId.get(id)).filter((s): s is DesignSheetListItem => !!s);
  const [mode, setMode] = useState<Record<string, RowMode>>({});
  const [done, setDone] = useState<Record<string, RowDone>>({});
  const [day, setDay] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const cancelKey = dueCancelTarget(statusMeta);
  const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short" });

  const pending = rows.filter((s) => !done[s.id]);
  const bulkTargets = pending.map((s) => ({ s, to: dueSentTarget(statusMeta, sheetIsOwn(s), s.status) })).filter((x) => x.to);

  async function run(s: DesignSheetListItem, action: DueAction, text: string) {
    setBusy(s.id);
    const undo = await onApply([action]);
    setBusy(null);
    if (!undo) return;
    setDone((d) => ({ ...d, [s.id]: { text, undo } }));
    setMode((m) => ({ ...m, [s.id]: null }));
  }
  async function undoRow(id: string) {
    const d = done[id]; if (!d) return;
    setBusy(id);
    await d.undo();
    setBusy(null);
    setDone((x) => { const n = { ...x }; delete n[id]; return n; });
  }
  async function runBulk() {
    setBulkOpen(false);
    setBusy("__bulk");
    const acts = bulkTargets.map(({ s, to }) => ({ id: s.id, kind: "sent" as const, patch: { status: to!.key } }));
    const undo = await onApply(acts);
    setBusy(null);
    if (!undo) return;
    // ย้อนทีละใบจากแถว = ย้อนทั้งชุดไม่ได้ทีละใบ → แถวทุกใบชี้ไปที่ย้อนทั้งชุด (ปุ่มย้อนในแจ้งผลมุมจอก็ย้อนทั้งชุด)
    let undone = false;
    const undoAll = async () => { if (undone) return; undone = true; await undo(); setDone((x) => { const n = { ...x }; for (const a of acts) delete n[a.id]; return n; }); };
    setDone((d) => ({ ...d, ...Object.fromEntries(bulkTargets.map(({ s, to }) => [s.id, { text: t(`ย้ายไป "${to!.label}" แล้ว (ทั้งชุด)`, `Moved to "${to!.label}" (batch)`), undo: undoAll }])) }));
  }

  const btn = "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs disabled:opacity-50";
  return (
    <>
      <ERPModal open={open} onClose={onClose} size="lg" defaultExpanded={false} storageKey="ds-due-prompt"
        title={t(`ถึงกำหนดส่งแล้ว ${rows.length} งาน`, `${rows.length} job(s) due`)}
        description={t("งานยังอยู่ขั้นทำตัวอย่าง — ส่งลูกค้าแล้วหรือยัง?", "These jobs are still at the sample stage — sent to the customer yet?")}
        footer={<div className="flex w-full flex-wrap items-center justify-end gap-2">
          {onSnooze && <button type="button" onClick={onSnooze} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}>
            <Icon name="calendar" size={13} />{t("ถามอีกทีพรุ่งนี้", "Ask again tomorrow")}</button>}
          <button type="button" onClick={onClose} className={`${btn} border-slate-200 text-slate-700 hover:bg-slate-50`}>{t("ปิด", "Close")}</button>
        </div>}>
        {bulkTargets.length > 1 && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button type="button" disabled={!!busy} onClick={() => setBulkOpen(true)} className={`${btn} border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}>
              <Icon name="send" size={13} />{t(`ส่งลูกค้าแล้วทั้งหมด (${bulkTargets.length})`, `All sent (${bulkTargets.length})`)}</button>
          </div>
        )}
        {rows.length === 0 && <p className="py-6 text-center text-sm text-slate-500">{t("ไม่มีงานค้างแล้ว", "Nothing left to check")}</p>}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((s) => {
            const own = sheetIsOwn(s);
            const to = dueSentTarget(statusMeta, own, s.status);
            const late = s.deadline ? daysLate(s.deadline, today) : 0;
            const m = mode[s.id] ?? null;
            const d = done[s.id];
            const cover = sheetCoverUrl(s);
            const picked = day[s.id] ?? null;
            const rs = reason[s.id] ?? "";
            const setM = (v: RowMode) => setMode((x) => ({ ...x, [s.id]: v }));
            const reasonBox = (
              <input value={rs} onChange={(e) => setReason((x) => ({ ...x, [s.id]: e.target.value }))} maxLength={300}
                placeholder={t("เหตุผล (ไม่บังคับ · ลงคอมเมนต์ในใบงาน)", "Reason (optional · added as a comment)")}
                className="mt-2 h-8 w-full rounded-lg border border-slate-200 px-2 text-xs" />
            );
            return (
              <div key={s.id} className={`p-3 ${d ? "bg-slate-50/60" : ""}`}>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => onOpenSheet(s.id)} title={t("เปิดใบงาน", "Open job")}
                    className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                    {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <Icon name="image" className="m-auto text-slate-300" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => onOpenSheet(s.id)} className="block max-w-full truncate text-left text-sm font-medium text-slate-800 hover:underline">{s.name}</button>
                    <div className="truncate text-[11px] text-slate-500">{s.code}{s.brand_name ? ` · ${s.brand_name}` : ""} · {statusMeta.map[s.status]?.label ?? s.status}</div>
                  </div>
                  {s.deadline && !d && (
                    <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                      {late <= 0 ? t("ครบกำหนดวันนี้", "Due today") : t(`เลยกำหนด ${late} วัน (${fmt(s.deadline.slice(0, 10))})`, `${late}d late (${fmt(s.deadline.slice(0, 10))})`)}
                    </span>
                  )}
                </div>

                {d ? (
                  <div className="mt-2 flex items-center gap-2 text-xs text-emerald-700">
                    <Icon name="check" size={13} />{d.text}
                    <button type="button" disabled={!!busy} onClick={() => void undoRow(s.id)} className="ml-1 text-indigo-600 underline disabled:opacity-50">{t("ย้อนกลับ", "Undo")}</button>
                  </div>
                ) : m === "sent" && to ? (
                  <div className="mt-2 rounded-lg bg-blue-50 p-2 text-xs text-blue-800">
                    {t(`ยืนยันย้ายไป "${to.label}"?`, `Move to "${to.label}"?`)}
                    <div className="mt-2 flex gap-2">
                      <button type="button" disabled={!!busy} onClick={() => void run(s, { id: s.id, kind: "sent", patch: { status: to.key } }, t(`ย้ายไป "${to.label}" แล้ว`, `Moved to "${to.label}"`))}
                        className={`${btn} border-blue-300 bg-white text-blue-700`}>{t("ยืนยัน", "Confirm")}</button>
                      <button type="button" onClick={() => setM(null)} className={`${btn} border-slate-200 bg-white text-slate-600`}>{t("ไม่ใช่", "No")}</button>
                    </div>
                  </div>
                ) : m === "postpone" ? (
                  <div className="mt-2 rounded-lg border border-slate-200 p-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      {t("วันส่งใหม่", "New due date")}:
                      {([1, 3, 7] as const).map((n) => (
                        <button key={n} type="button" onClick={() => setDay((x) => ({ ...x, [s.id]: addDaysYmd(today, n) }))}
                          className={`${btn} ${picked === addDaysYmd(today, n) ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>
                          {n === 7 ? t("+1 สัปดาห์", "+1 week") : t(`+${n} วัน`, `+${n} day${n > 1 ? "s" : ""}`)}</button>
                      ))}
                      {picked && <span className="font-medium text-indigo-700">→ {fmt(picked)}</span>}
                    </div>
                    <div className="mt-2">
                      <DocCalendar compact zoom={false} docs={calDocs} cursor={cursor} onCursor={setCursor} unit={t("งาน", "jobs")}
                        disablePast selectedDay={picked} onPickDay={(k) => setDay((x) => ({ ...x, [s.id]: k }))} />
                    </div>
                    {reasonBox}
                    <div className="mt-2 flex gap-2">
                      <button type="button" disabled={!!busy || !picked}
                        onClick={() => picked && void run(s, { id: s.id, kind: "postpone", patch: { deadline: picked }, reason: rs.trim() || undefined }, t(`เลื่อนกำหนดส่งเป็น ${fmt(picked)} แล้ว`, `Now due ${fmt(picked)}`))}
                        className={`${btn} border-indigo-300 bg-indigo-600 text-white`}>{picked ? t(`บันทึกวันใหม่ (${fmt(picked)})`, `Save (${fmt(picked)})`) : t("เลือกวันก่อน", "Pick a date first")}</button>
                      <button type="button" onClick={() => setM(null)} className={`${btn} border-slate-200 text-slate-600`}>{t("ยกเลิก", "Cancel")}</button>
                    </div>
                  </div>
                ) : m === "cancel" && cancelKey ? (
                  <div className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
                    {t("ยกเลิกงานนี้? (ย้อนกลับได้ · ข้อมูลไม่หาย)", "Cancel this job? (can be undone · nothing is deleted)")}
                    {reasonBox}
                    <div className="mt-2 flex gap-2">
                      <button type="button" disabled={!!busy}
                        onClick={() => void run(s, { id: s.id, kind: "cancel", patch: { status: cancelKey }, reason: rs.trim() || undefined }, t("ยกเลิกงานแล้ว", "Job cancelled"))}
                        className={`${btn} border-rose-300 bg-white text-rose-700`}>{t("ยืนยันยกเลิกงาน", "Cancel job")}</button>
                      <button type="button" onClick={() => setM(null)} className={`${btn} border-slate-200 bg-white text-slate-600`}>{t("ไม่ใช่", "No")}</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {to && <button type="button" disabled={!!busy} onClick={() => setM("sent")} className={`${btn} border-blue-200 text-blue-700 hover:bg-blue-50`}>
                      <Icon name="send" size={13} />{to.own ? t(`ทำตัวอย่างเสร็จ → ${to.label}`, `Sample done → ${to.label}`) : t("ส่งลูกค้าแล้ว", "Sent to customer")}</button>}
                    <button type="button" disabled={!!busy} onClick={() => setM("postpone")} className={`${btn} border-slate-200 text-slate-700 hover:bg-slate-50`}>
                      <Icon name="calendar" size={13} />{t("ยังไม่ส่ง · เลื่อนวัน", "Not yet · postpone")}</button>
                    {cancelKey && <button type="button" disabled={!!busy} onClick={() => setM("cancel")} className={`${btn} border-rose-200 text-rose-700 hover:bg-rose-50`}>
                      <Icon name="x" size={13} />{t("ยกเลิกงาน", "Cancel job")}</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ERPModal>
      <ConfirmDialog open={bulkOpen} onClose={() => setBulkOpen(false)} onConfirm={() => void runBulk()}
        title={t("ส่งลูกค้าแล้วทั้งหมด?", "Mark all as sent?")}
        message={t(`ย้าย ${bulkTargets.length} งานไปขั้นส่งลูกค้า (งานแบรนด์เราไปขั้นถัดไป) · กดย้อนกลับได้`, `Move ${bulkTargets.length} job(s) to the sent step (own-brand jobs go to their next step) · can be undone`)}
        confirmText={t("ย้ายทั้งหมด", "Move all")} />
    </>
  );
}
