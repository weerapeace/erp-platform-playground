"use client";

/** 🖼 งานที่ส่งไปใส่รูปลงเทมเพลต — สถานะ · เปิดไฟล์ใน Drive · แก้ (ก่อน Photoshop หยิบ) · ทำซ้ำ · ยกเลิก/ส่งใหม่ · ถังขยะ */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ToneChip } from "@/components/tone-chip";
import { ConfirmDialog } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { r2ImageUrl } from "@/lib/r2-image";
import { psJobStatusInfo } from "@/lib/creative-studio-ps";
import { canEditJob, psdDownloadHref, type PsdJob } from "@/lib/studio-psd-templates";
import { studioWrite } from "../use-studio";
import { useTplJobs } from "./use-ps-templates";

const BTN = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const STATUS_EN: Record<PsdJob["status"], string> = { queued: "Waiting for Photoshop", building: "In progress", done: "PSD ready", failed: "Failed", cancelled: "Cancelled" };

export function TplJobList({ canEdit, canManage, onUse }: { canEdit: boolean; canManage: boolean; onUse: (job: PsdJob, mode: "edit" | "copy") => void }) {
  const t = useT();
  const toast = useToast();
  const [who, setWho] = useState<"mine" | "all">("mine");
  const [trash, setTrash] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [hard, setHard] = useState<PsdJob | null>(null);
  const api = useTplJobs(true, who === "all", trash);
  const run = async (j: PsdJob, fn: () => Promise<void>) => { setBusy(j.id); try { await fn(); await api.reload(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); } };
  const patch = (j: PsdJob, action: string) => studioWrite(`/api/studio/psd-jobs/${j.id}`, "PATCH", { action });
  const cancel = (j: PsdJob) => run(j, async () => { await patch(j, "cancel"); toast.undo(t("ยกเลิกแล้ว", "Cancelled"), async () => { await patch(j, "requeue"); void api.reload(); }); });
  /** งานที่ส่งพร้อมกันหลายขนาดและยังยกเลิกได้ */
  const mates = (j: PsdJob) => (j.batch_id ? api.jobs.filter((x) => x.batch_id === j.batch_id && (x.status === "queued" || x.status === "building")) : []);
  const cancelAll = (j: PsdJob) => run(j, async () => {
    const list = mates(j), r = await Promise.allSettled(list.map((x) => patch(x, "cancel"))), ok = list.filter((_, i) => r[i].status === "fulfilled"), left = list.length - ok.length;
    if (ok.length) toast.undo(t(`ยกเลิกทั้งชุดแล้ว ${ok.length} ขนาด`, `${ok.length} size(s) cancelled`), async () => { const b = await Promise.allSettled(ok.map((x) => patch(x, "requeue"))); if (b.some((x) => x.status === "rejected")) toast.error(t("ส่งกลับเข้าคิวได้ไม่ครบ กด \"ส่งใหม่\" ที่งานนั้น", "Some jobs weren't queued again. Press \"Resend\" on them")); void api.reload(); });
    if (left) toast.error(t(`ยกเลิกไม่ได้ ${left} ขนาด`, `${left} size(s) couldn't be cancelled`));
  });
  const remove = (j: PsdJob) => run(j, async () => { await studioWrite(`/api/studio/psd-jobs/${j.id}`, "DELETE"); toast.undo(t("ย้ายเข้าถังขยะแล้ว", "Moved to trash"), async () => { await patch(j, "restore"); void api.reload(); }); });
  const when = (iso: string) => new Date(iso).toLocaleString(t("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Choice use="one" value={who} onChange={setWho} options={[{ key: "mine", label: "งานของฉัน", label_en: "My jobs" }, { key: "all", label: "ทั้งทีม", label_en: "Whole team" }]} />
        <button type="button" className={`${BTN} ml-auto`} onClick={() => void api.reload()}><Icon name="refresh" /> {t("โหลดใหม่", "Reload")}</button>
        <button type="button" className={BTN} onClick={() => setTrash((v) => !v)}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>
      </div>
      {api.loading && !api.jobs.length ? <LoadingState rows={4} />
        : api.error ? <ErrorState title={t("โหลดงานไม่สำเร็จ", "Couldn't load jobs")} hint={api.error} onRetry={() => void api.reload()} />
        : !api.jobs.length ? <EmptyState icon={<Icon name="document" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีงาน", "No jobs yet")} hint={trash ? undefined : t("เลือกเทมเพลต ใส่รูป แล้วกดส่งไป Photoshop", "Pick a template, add photos and send it to Photoshop")} />
        : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
            {api.jobs.map((j) => {
              const st = psJobStatusInfo(j.status), first = Object.values(j.photos)[0], off = busy === j.id;
              return (
                <li key={j.id} className="flex flex-wrap items-start gap-2 p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r2ImageUrl(j.png_url ?? first?.key, 160) ?? ""} alt="" className="h-16 w-12 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover" />
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-1.5"><span className="font-medium text-slate-800">{j.title}</span><ToneChip tone={st.tone}>{t(st.th, STATUS_EN[j.status])}</ToneChip>{j.batch_id && <span className="text-[12px] text-slate-500">{t("ส่งพร้อมกันหลายขนาด", "Sent with other sizes")}</span>}</div>
                    <div className="text-[12px] text-slate-500">{t(j.template_name, j.template_name_en || j.template_name)} · {j.size_label}{j.pages ? t(` · ${j.pages.length} แผ่น`, ` · ${j.pages.length} pages`) : ""}{j.project_name ? ` · ${j.project_name}` : ""}</div>
                    <div className="text-[12px] text-slate-500">{t("ส่ง", "Sent")} {when(j.created_at)}{j.requested_by_name ? ` · ${j.requested_by_name}` : ""}{j.machine && j.status !== "queued" ? ` · ${j.machine}` : ""}</div>
                    {j.error && <div className="text-[12px] text-rose-600">{j.error}</div>}
                    {j.fonts_missing.length > 0 && <div className="text-[12px] text-amber-700">{t("เครื่องนั้นไม่มีฟอนต์", "Fonts missing on that computer")}: {j.fonts_missing.join(", ")}</div>}
                    {j.page_pngs.length > 1 && <div className="mt-1 flex gap-1 overflow-x-auto">{j.page_pngs.map((k, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <a key={k} href={r2ImageUrl(k) ?? ""} target="_blank" rel="noreferrer" title={t(`แผ่น ${i + 1}`, `Page ${i + 1}`)} className="shrink-0"><img src={r2ImageUrl(k, 160) ?? ""} alt={t(`แผ่น ${i + 1}`, `Page ${i + 1}`)} className="h-16 rounded border border-slate-200" /></a>
                    ))}</div>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {j.psd_link && <a className={BTN} href={j.psd_link} target="_blank" rel="noreferrer"><Icon name="open" /> {t("เปิดใน Drive", "Open in Drive")}</a>}
                    {j.psd_file_id && <a className={BTN} href={psdDownloadHref(j.psd_file_id, `${j.title} ${j.size_key}`)}><Icon name="download" /> PSD</a>}
                    {canEdit && !trash && <>
                      {canEditJob(j.status) && <button type="button" className={BTN} disabled={off} onClick={() => onUse(j, "edit")}><Icon name="edit" /> {t("แก้", "Edit")}</button>}
                      <button type="button" className={BTN} disabled={off} onClick={() => onUse(j, "copy")}>{t("ทำซ้ำ", "Duplicate")}</button>
                      {(j.status === "queued" || j.status === "building") && <button type="button" className={BTN} disabled={off} onClick={() => void cancel(j)}>{t("ยกเลิก", "Cancel")}</button>}
                      {(j.status === "queued" || j.status === "building") && mates(j).length > 1 && <button type="button" className={BTN} disabled={off} onClick={() => void cancelAll(j)}>{t(`ยกเลิกทั้งชุด (${mates(j).length})`, `Cancel the set (${mates(j).length})`)}</button>}
                      {(j.status === "failed" || j.status === "cancelled") && <button type="button" className={BTN} disabled={off} onClick={() => void run(j, async () => { await patch(j, "requeue"); toast.success(t("ส่งเข้าคิวใหม่แล้ว", "Queued again")); })}>{t("ส่งใหม่", "Resend")}</button>}
                      <button type="button" className={`${BTN} text-rose-600`} disabled={off} aria-label={t("ลบ", "Delete")} title={t("ลบเข้าถังขยะ (ไฟล์ใน Drive ยังอยู่)", "Move to trash (the Drive file is kept)")} onClick={() => void remove(j)}><Icon name="trash" /></button>
                    </>}
                    {canEdit && trash && <>
                      <button type="button" className={BTN} disabled={off} onClick={() => void run(j, async () => { await patch(j, "restore"); toast.success(t("กู้คืนแล้ว", "Restored")); })}>{t("กู้คืน", "Restore")}</button>
                      {canManage && <button type="button" className={`${BTN} text-rose-600`} disabled={off} onClick={() => setHard(j)}>{t("ลบถาวร", "Delete permanently")}</button>}
                    </>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <ConfirmDialog open={!!hard} onClose={() => setHard(null)} variant="danger" title={t("ลบงานนี้ถาวร?", "Delete this job permanently?")}
        message={t(`"${hard?.title ?? ""}" จะกู้คืนไม่ได้ · ไฟล์ PSD ใน Google Drive ยังอยู่`, `"${hard?.title ?? ""}" can't be restored. The PSD in Google Drive is kept.`)} confirmText={t("ลบถาวร", "Delete permanently")}
        onConfirm={() => { const j = hard; setHard(null); if (j) void run(j, async () => { await studioWrite(`/api/studio/psd-jobs/${j.id}?hard=1`, "DELETE"); toast.success(t("ลบถาวรแล้ว", "Deleted permanently")); }); }} />
    </div>
  );
}
