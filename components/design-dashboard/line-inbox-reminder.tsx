"use client";

/**
 * 🔔 ป๊อปเตือน "มีงานจากไลน์รอเปิดใบงาน" — เด้งตอนเปิด Design Dashboard (โหมดเต็ม + โหมดง่าย · PC/มือถือ) (เจ้าของเลือก 2026-12-13)
 *   ใครเห็น: คนที่เปิดใบงานได้ (products.edit) และมีร่างรอในกล่องงานจากไลน์ — หน้าแม่เช็กก่อนโหลดไฟล์นี้
 *   ต่อแถว: เปิดใบงาน · รวมกับงานที่มีอยู่แล้ว (เปิดกล่อง + ป๊อปรวมงานเดิม) · ไม่ต้องเพิ่ม (ยืนยันก่อน → แท็บ "ไม่ใช่งาน" + ปุ่มย้อนกลับ)
 *   ท้ายป๊อป: ไม่ต้องเตือนวันนี้ (มีงานใหม่ = เด้งอีก · ย้อนกลับได้ในแจ้งผล) · เปิดกล่องงานจากไลน์
 *   ของกลาง: ERPModal · ConfirmDialog · toast.action · HoverImage · state-views · API /api/design-sheets/line-inbox
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { ErrorState, LoadingState } from "@/components/state-views";
import type { LineInboxItem } from "@/lib/design-line-inbox-shared";
import { LINE_INBOX_API, restoreLineReminder, snoozeLineReminder } from "./line-inbox-button";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export function LineInboxReminder({ open, latest, onClose, onOpenInbox, onConvert, onMerge, onChanged }: {
  open: boolean;
  /** เวลางานใหม่สุดที่รอ (จาก ?count=1) — จำตอนกด "ไม่ต้องเตือนวันนี้" */
  latest: string | null;
  onClose: () => void;
  onOpenInbox: () => void;
  onConvert: (item: LineInboxItem) => void;
  /** รวมกับงานที่มีอยู่แล้ว → หน้าแม่เปิดกล่องงานจากไลน์ + ป๊อปรวมงานของร่างนี้ */
  onMerge: (item: LineInboxItem) => void;
  /** ตีตก/ย้อนกลับ → หน้าแม่โหลดป้ายจำนวนใหม่ */
  onChanged: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState<LineInboxItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmSkip, setConfirmSkip] = useState<LineInboxItem | null>(null);

  const load = async () => {
    setError(null);
    try {
      const r = await apiFetch(`${LINE_INBOX_API}?tab=pending`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setItems((j.items ?? []) as LineInboxItem[]);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Load failed")); }
  };
  useEffect(() => { if (open) void load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // ทำครบทุกงานแล้ว (ตีตกหมด) → ปิดเอง
  useEffect(() => { if (open && items && items.length === 0 && !error) onClose(); }, [open, items, error]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (id: string, action: "reject" | "restore") => {
    const r = await apiFetch(LINE_INBOX_API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) });
    const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ทำรายการไม่สำเร็จ", "Action failed"));
  };
  /** ไม่ต้องเพิ่ม (หลังยืนยัน) → แท็บ "ไม่ใช่งาน" + ปุ่มย้อนกลับ */
  const skip = async (it: LineInboxItem) => {
    setBusyId(it.id);
    try {
      await patch(it.id, "reject");
      setConfirmSkip(null);
      setItems((xs) => (xs ?? []).filter((x) => x.id !== it.id));
      onChanged();
      toast.action(t(`"${it.name || it.text?.slice(0, 30) || "งานนี้"}" ไม่ต้องเพิ่ม — ย้ายไปแท็บ "ไม่ใช่งาน" แล้ว`, `"${it.name || it.text?.slice(0, 30) || "This job"}" skipped — moved to "Not a job"`),
        t("ย้อนกลับ", "Undo"), () => {
          void patch(it.id, "restore").then(() => { toast.success(t("กู้คืนเข้ากล่องแล้ว", "Restored to the inbox")); onChanged(); void load(); })
            .catch((e) => toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")));
        }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusyId(null); }
  };
  const snoozeToday = () => {
    const prev = snoozeLineReminder(latest);
    onClose();
    toast.action(t("วันนี้จะไม่เตือนอีก (ถ้ามีงานใหม่จากไลน์ จะเตือนอีกครั้ง)", "No more reminders today (a new LINE job will remind you again)"),
      t("ย้อนกลับ", "Undo"), () => { restoreLineReminder(prev); toast.success(t("เปิดการเตือนกลับแล้ว", "Reminders back on")); }, { ms: 10000 });
  };

  const count = items?.length ?? 0;
  return (
    <>
      <ERPModal open={open} onClose={onClose} size="md" defaultExpanded={false} storageKey="design-line-inbox-reminder"
        title={items ? t(`มีงานจากไลน์รอเปิดใบงาน ${count} งาน`, `${count} LINE job${count === 1 ? "" : "s"} waiting for a design sheet`) : t("งานจากไลน์รอเปิดใบงาน", "LINE jobs waiting")}
        description={t("ส่งมาจากกลุ่มไลน์ส่งงานออกแบบ · อย่าลืมเปิดใบงาน · งานไหนไม่ต้องทำ กด \"ไม่ต้องเพิ่ม\"", "Sent from the design LINE group · don't forget to open sheets · not needed? tap \"Skip\"")}
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <button type="button" onClick={snoozeToday}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ไม่ต้องเตือนวันนี้", "Don't remind me today")}</button>
            <span className="hidden flex-1 sm:block" />
            <button type="button" onClick={onOpenInbox}
              className="h-9 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"><Icon name="chat" /> {t("เปิดกล่องงานจากไลน์", "Open LINE inbox")}</button>
          </div>
        }>
        {error ? <ErrorState hint={error} onRetry={() => void load()} />
          : !items ? <LoadingState />
          : (
            <ul className="divide-y divide-slate-100">
              {items.map((it) => {
                const busy = busyId === it.id;
                return (
                  <li key={it.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                      {it.images[0] ? <HoverImage url={it.images[0]} size={48} previewSize={360} rounded="rounded-lg" />
                        : <Icon name={it.files.length ? "document" : "chat"} />}
                    </div>
                    <div className="min-w-0 flex-1 basis-40">
                      <div className="truncate text-sm font-medium text-slate-900">{it.name || (it.text ? `"${it.text}"` : t("(ไม่มีข้อความ)", "(no text)"))}</div>
                      <div className="truncate text-xs text-slate-500">
                        {[it.sender_name, when(it.last_message_at), it.brand_name,
                          it.images.length > 1 ? t(`รูป ${it.images.length}`, `${it.images.length} images`) : "",
                          it.files.length ? t(`ไฟล์ ${it.files.length}`, `${it.files.length} file(s)`) : ""].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <div className="flex w-full flex-wrap justify-end gap-1.5 sm:w-auto">
                      <button type="button" disabled={busy} onClick={() => setConfirmSkip(it)}
                        className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50">{t("ไม่ต้องเพิ่ม", "Skip")}</button>
                      <button type="button" disabled={busy} onClick={() => onMerge(it)}
                        title={t("แนบรูป/ข้อความเข้าใบงานที่มีอยู่แล้ว", "Attach images/text to an existing sheet")}
                        className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="link" /> {t("รวมกับงานที่มีอยู่แล้ว", "Merge into existing job")}</button>
                      <button type="button" disabled={busy} onClick={() => onConvert(it)}
                        className="h-8 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"><Icon name="add" /> {t("เปิดใบงาน", "Open sheet")}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </ERPModal>
      <ConfirmDialog open={!!confirmSkip} onClose={() => setConfirmSkip(null)} variant="danger" loading={!!confirmSkip && busyId === confirmSkip.id}
        onConfirm={() => { if (confirmSkip) void skip(confirmSkip); }}
        title={t("ไม่ต้องเพิ่มงานนี้?", "Skip this job?")}
        message={t(`"${confirmSkip?.name || confirmSkip?.text?.slice(0, 40) || "งานนี้"}" จะไม่ต้องเปิดใบงาน — ย้ายไปแท็บ "ไม่ใช่งาน" (กู้คืนได้ภายหลัง)`,
          `"${confirmSkip?.name || confirmSkip?.text?.slice(0, 40) || "This job"}" won't need a sheet — it moves to "Not a job" (can be restored later)`)}
        confirmText={t("ยืนยัน ไม่ต้องเพิ่ม", "Yes, skip it")} />
    </>
  );
}
