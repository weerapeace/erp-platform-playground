"use client";

/**
 * 🎨 Creative Studio รอบ 4 — "ส่งไป Photoshop" ในแท็บแบบร่าง (เจ้าของเลือก 2026-12-04: แบบ A + ข้อ 1–5 · แยกไฟล์ต่อขนาด)
 *   ส่งจากเว็บ → เข้าคิว → แผง "ISG Studio" ใน Photoshop (เครื่องที่ล็อกอินชื่อเดียวกัน) กดสร้าง PSD
 *   ป๊อปนี้: บนสุด = เลือกขนาดแล้วส่ง · ล่าง = ไฟล์ PSD / คิวของเวอร์ชันนี้ (เปิด PSD ใน Drive · ดู PNG งานจบ · ยกเลิก · ส่งใหม่ · ลบ)
 *   ส่งซ้ำ = ไฟล์ใหม่ ไม่ทับของเก่า · ลบ = ถังขยะ (ย้อนได้จากแจ้งผลมุมจอ · กู้จากถังได้) · มือถือส่งเข้าคิวได้ ไปเปิดที่คอมทีหลัง
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ToneChip } from "@/components/tone-chip";
import { BottomSheet, ConfirmDialog, ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { StudioDraft } from "@/lib/creative-studio-drafts";
import { psJobStatusInfo, type PsJob } from "@/lib/creative-studio-ps";
import { docColors, type PaletteColor } from "@/lib/creative-studio-palette";
import { studioWrite } from "./use-studio";
import { studioSizeLabel } from "@/lib/creative-studio";

const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const mb = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : "");

export function usePsJobs(draftId: string | null, open: boolean) {
  const [jobs, setJobs] = useState<PsJob[]>([]);
  const [trash, setTrash] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!draftId) return;
    setLoading(true); setError(null);
    try {
      const res = await apiFetch(`/api/studio/drafts/${draftId}/ps${trash ? "?trash=1" : ""}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดไฟล์ PSD ไม่สำเร็จ", "Couldn't load PSD files"));
      setJobs(j.data ?? []);
    } catch (e) { setError((e as Error).message || tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Error loading data, please try again")); }
    finally { setLoading(false); }
  }, [draftId, trash]);
  useEffect(() => { if (open) void reload(); }, [open, reload]);
  // มีงานรออยู่ = ถามซ้ำทุก 15 วินาทีตอนเปิดป๊อป (เห็นแผงรับงาน/อัป PSD กลับแบบไม่ต้องกดโหลด)
  useEffect(() => {
    if (!open || trash || !jobs.some((j) => j.status === "queued" || j.status === "building")) return;
    const t = setInterval(() => void reload(), 15000);
    return () => clearInterval(t);
  }, [open, trash, jobs, reload]);
  return { jobs, setJobs, trash, setTrash, loading, error, reload };
}

export function PsModal({ open, onClose, draft, dirty, canEdit, canManage, phone, palette = null }: {
  open: boolean; onClose: () => void; draft: StudioDraft; dirty: boolean; canEdit: boolean; canManage: boolean; phone: boolean;
  /** รอบ 12: ชุดสีจากป๊อปโทนสี (ไม่ส่ง = สีที่แบบร่างใช้) */
  palette?: PaletteColor[] | null;
}) {
  const t = useT();
  const toast = useToast();
  const api = usePsJobs(draft.id, open);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [hardJob, setHardJob] = useState<PsJob | null>(null);
  useEffect(() => { if (open) setPicked(draft.sizes.map((s) => s.key)); }, [open, draft.sizes]);
  // รอบ 12 ข้อ 3–4: ชุดสีใน Photoshop — Swatches + แถบสี เปิดไว้ก่อน · ปรับโทนรูปปิดไว้ (เปิดเองได้)
  const colors: PaletteColor[] = palette?.length ? palette.slice(0, 10) : docColors(draft.docs).slice(0, 8).map((c) => ({ hex: c.hex, name: "" }));
  const [pSw, setPSw] = useState(true);
  const [pBar, setPBar] = useState(true);
  const [pTone, setPTone] = useState(false);
  const [pStrength, setPStrength] = useState(35);
  useEffect(() => { if (open) { setPSw(true); setPBar(true); setPTone(false); } }, [open]);
  const psPalette = colors.length >= 2 && (pSw || pBar || pTone)
    ? { name: draft.name, colors, swatches: pSw, bar: pBar, tone: pTone ? pStrength : null } : null;

  const send = async () => {
    if (!picked.length) { toast.warning(t("เลือกขนาดอย่างน้อย 1 ขนาด", "Pick at least 1 size")); return; }
    setBusy("send");
    try {
      const j = await studioWrite<{ data: PsJob[] }>(`/api/studio/drafts/${draft.id}/ps`, "POST", { size_keys: picked, palette: psPalette });
      const ids = j.data.map((x) => x.id);
      if (!api.trash) api.setJobs((list) => [...j.data, ...list]);
      toast.undo(t(`ส่ง ${ids.length} ขนาดเข้าคิว Photoshop แล้ว — เปิดแผง ISG Studio ใน Photoshop`, `Queued ${ids.length} sizes for Photoshop — open the ISG Studio panel in Photoshop`), async () => {
        for (const id of ids) await studioWrite(`/api/studio/ps/${id}`, "PATCH", { action: "cancel" }).catch(() => null);
        void api.reload();
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const act = async (job: PsJob, action: "cancel" | "requeue" | "restore") => {
    setBusy(job.id);
    try {
      const j = await studioWrite<{ data: PsJob }>(`/api/studio/ps/${job.id}`, "PATCH", { action });
      if (action === "restore") { api.setJobs((l) => l.filter((x) => x.id !== job.id)); toast.success(t("กู้คืนแล้ว", "Restored")); }
      else {
        api.setJobs((l) => l.map((x) => (x.id === job.id ? j.data : x)));
        if (action === "cancel") toast.undo(t("ยกเลิกคิวแล้ว", "Job cancelled"), async () => { await studioWrite(`/api/studio/ps/${job.id}`, "PATCH", { action: "requeue" }); void api.reload(); });
        else toast.success(t("ส่งเข้าคิวใหม่แล้ว", "Re-queued"));
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const remove = async (job: PsJob, hard = false) => {
    setBusy(job.id);
    try {
      await studioWrite(`/api/studio/ps/${job.id}${hard ? "?hard=1" : ""}`, "DELETE");
      api.setJobs((l) => l.filter((x) => x.id !== job.id));
      if (hard) toast.success(t("ลบถาวรแล้ว (ไฟล์ใน Drive ยังอยู่)", "Permanently deleted (file in Drive is kept)"));
      else toast.undo(t("ย้ายเข้าถังขยะแล้ว", "Moved to trash"), async () => { await studioWrite(`/api/studio/ps/${job.id}`, "PATCH", { action: "restore" }); void api.reload(); });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const body = (
    <div className="space-y-4 text-sm">
      {canEdit && !api.trash && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1.5 text-[13px] font-medium text-slate-700">{t(`ส่ง ${draft.name} — เลือกขนาด (แยก 1 ไฟล์ต่อขนาด)`, `Send ${draft.name} — pick sizes (1 file per size)`)}</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {draft.sizes.map((s) => (
              <label key={s.key} className="inline-flex items-center gap-1.5 text-[13px] text-slate-700">
                <input type="checkbox" checked={picked.includes(s.key)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.key] : p.filter((k) => k !== s.key)))} />
                {studioSizeLabel(s)} {s.w}×{s.h}
              </label>
            ))}
          </div>
          {colors.length >= 2 && <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
            <div className="mb-1 flex items-center gap-2 text-[12px] font-medium text-slate-700">
              {t("ชุดสีใน Photoshop", "Palette in Photoshop")}
              <span className="flex">{colors.map((c) => <span key={c.hex} className="h-4 w-4 first:rounded-l last:rounded-r" style={{ background: c.hex }} title={c.hex} />)}</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-700">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={pSw} onChange={(e) => setPSw(e.target.checked)} />{t("สร้างชุดสีในแผง Swatches", "Add to Swatches")}</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={pBar} onChange={(e) => setPBar(e.target.checked)} />{t("วางแถบสีกลุ่ม \"Palette\" ที่มุมงาน", "Palette bar in a corner")}</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={pTone} onChange={(e) => setPTone(e.target.checked)} />{t("ปรับโทนรูปให้เข้าชุดสี", "Tone photos to the palette")}</label>
              {pTone && <span className="inline-flex items-center gap-1.5">{t("ความแรง", "Strength")}<input type="range" min={5} max={100} step={5} value={pStrength} onChange={(e) => setPStrength(Number(e.target.value))} />{pStrength}%</span>}
            </div>
            <p className="mt-1 text-[11px] text-slate-400">{t("ปรับโทนรูป = Gradient Map ทับรูปแต่ละรูป ปรับแรงได้ที่ความทึบของเลเยอร์ · ต้องอัปเดตแผง ISG Studio รุ่น 1.1 ขึ้นไป", "Photo toning = a Gradient Map over each photo (adjust with layer opacity) · needs ISG Studio panel 1.1+")}</p>
          </div>}
          {dirty && <p className="mt-2 rounded bg-amber-50 p-2 text-[12px] text-amber-800">{t("มีงานที่ยังไม่บันทึก — Photoshop จะได้แบบที่บันทึกล่าสุด (กดบันทึกก่อนถ้าอยากได้งานล่าสุด)", "Unsaved changes — Photoshop gets the last saved version (save first to send the latest)")}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-40" disabled={busy === "send" || !picked.length} onClick={() => void send()}>
              <Icon name="send" /> {busy === "send" ? t("กำลังส่ง…", "Sending…") : t(`ส่งเข้าคิว (${picked.length})`, `Add to queue (${picked.length})`)}
            </button>
            <span className="text-[12px] text-slate-500">{t("แผง ISG Studio ในเครื่องที่ล็อกอินชื่อคุณจะเห็นงานนี้ · ส่งซ้ำได้ ไฟล์เก่าไม่ถูกทับ", "The ISG Studio panel on machines logged in as you will see this job · you can resend, old files aren't overwritten")}</span>
          </div>
        </div>
      )}

      <div>
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[13px] font-medium text-slate-700">{api.trash ? t("ถังขยะ", "Trash") : t("ไฟล์ PSD ของเวอร์ชันนี้", "PSD files for this version")}</span>
          <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-600" onClick={() => void api.reload()}><Icon name="refresh" /> {t("โหลดใหม่", "Reload")}</button>
          <button type="button" className="text-[12px] text-slate-500 hover:text-violet-600" onClick={() => api.setTrash((v) => !v)}>{api.trash ? t("← กลับ", "← Back") : <><Icon name="trash" /> {t("ถังขยะ", "Trash")}</>}</button>
        </div>
        {api.loading && !api.jobs.length ? <LoadingState variant="list" rows={2} />
          : api.error ? <ErrorState title={t("โหลดไฟล์ PSD ไม่สำเร็จ", "Couldn't load PSD files")} hint={api.error} onRetry={() => void api.reload()} />
          : !api.jobs.length ? <EmptyState icon={<Icon name="document" />} title={api.trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่เคยส่งไป Photoshop", "Nothing sent to Photoshop yet")} hint={api.trash ? undefined : t("เลือกขนาดแล้วกด \"ส่งเข้าคิว\" — แผงใน Photoshop จะสร้าง PSD ที่แก้ต่อได้ทีละชั้น", "Pick sizes and press \"Add to queue\" — the Photoshop panel builds a layered, editable PSD")} />
          : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {api.jobs.map((j) => {
                const st = psJobStatusInfo(j.status);
                return (
                  <li key={j.id} className="flex flex-wrap items-start gap-2 p-2.5">
                    {j.png_url
                      ? <a href={r2ImageUrl(j.png_url) ?? "#"} target="_blank" rel="noreferrer" title={t("PNG งานจบจาก Photoshop", "Final PNG from Photoshop")} className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={r2ImageUrl(j.png_url, 160) ?? ""} alt="PNG" className="h-full w-full object-cover" />
                        </a>
                      : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><Icon name="document" /></div>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-800">{studioSizeLabel(j.size)} {j.size.w}×{j.size.h}</span>
                        <ToneChip tone={st.tone}>{t(st.th, st.en)}</ToneChip>
                        {j.png_url && <ToneChip tone="success">{t("มี PNG ให้ตรวจ", "PNG ready to review")}</ToneChip>}
                      </div>
                      <div className="text-[12px] text-slate-500">
                        {t("ส่ง", "Sent")} {when(j.created_at)}{j.requested_by_name ? t(` โดย ${j.requested_by_name}`, ` by ${j.requested_by_name}`) : ""}
                        {j.claimed_by_name && j.status !== "queued" ? t(` · ${j.claimed_by_name}${j.machine ? ` (${j.machine})` : ""} รับไป ${when(j.claimed_at)}`, ` · picked up by ${j.claimed_by_name}${j.machine ? ` (${j.machine})` : ""} ${when(j.claimed_at)}`) : ""}
                        {j.psd_bytes ? ` · ${mb(j.psd_bytes)}` : ""}
                      </div>
                      {j.error && <div className="mt-0.5 text-[12px] text-rose-600">{j.error}</div>}
                      {j.fonts_missing.length > 0 && <div className="mt-0.5 text-[12px] text-amber-700">{t("ฟอนต์ที่เครื่องนั้นไม่มี (ใช้ Kanit แทน)", "Fonts missing on that machine (Kanit used instead)")}: {j.fonts_missing.join(", ")}</div>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {j.psd_link && <a href={j.psd_link} target="_blank" rel="noreferrer" className={btn}><Icon name="open" /> {t("เปิด PSD", "Open PSD")}</a>}
                      {canEdit && !api.trash && <>
                        {(j.status === "queued" || j.status === "building" || j.status === "failed") && <button type="button" className={btn} disabled={busy === j.id} onClick={() => void act(j, "cancel")}>{t("ยกเลิก", "Cancel")}</button>}
                        {(j.status === "failed" || j.status === "cancelled") && <button type="button" className={btn} disabled={busy === j.id} onClick={() => void act(j, "requeue")}>{t("ส่งใหม่", "Resend")}</button>}
                        <button type="button" className={`${btn} text-rose-600`} disabled={busy === j.id} title={t("ลบเข้าถังขยะ (ไฟล์ใน Drive ยังอยู่)", "Move to trash (file in Drive is kept)")} onClick={() => void remove(j)}><Icon name="trash" /></button>
                      </>}
                      {canEdit && api.trash && <>
                        <button type="button" className={btn} disabled={busy === j.id} onClick={() => void act(j, "restore")}>{t("กู้คืน", "Restore")}</button>
                        {canManage && <button type="button" className={`${btn} text-rose-600`} disabled={busy === j.id} onClick={() => setHardJob(j)}>{t("ลบถาวร", "Delete permanently")}</button>}
                      </>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
      <p className="text-[12px] text-slate-500">
        {t("ยังไม่มีแผงในเครื่อง? ติดตั้งแผง ISG Studio (ดูคู่มือ docs/creative-studio.md) แล้วเปิด Photoshop → Window → Extensions (Legacy) → ISG Studio", "No panel on this machine? Install the ISG Studio panel (see docs/creative-studio.md), then open Photoshop → Window → Extensions (Legacy) → ISG Studio")}
      </p>
      <ConfirmDialog open={!!hardJob} onClose={() => setHardJob(null)} variant="danger" loading={!!hardJob && busy === hardJob.id}
        onConfirm={() => { const j = hardJob; setHardJob(null); if (j) void remove(j, true); }}
        title={t("ลบรายการนี้ถาวร?", "Delete this item permanently?")} message={t("ย้อนไม่ได้ · ไฟล์ PSD ใน Drive ยังอยู่ (ลบใน Drive เองถ้าไม่ใช้แล้ว)", "Can't be undone · the PSD in Drive is kept (delete it in Drive yourself if unused)")} confirmText={t("ลบถาวร", "Delete permanently")} />
    </div>
  );

  return phone
    ? <BottomSheet open={open} onClose={onClose} title={t("ส่งไป Photoshop", "Send to Photoshop")}>{body}</BottomSheet>
    : <ERPModal open={open} onClose={onClose} title={t("ส่งไป Photoshop", "Send to Photoshop")} size="lg">{body}</ERPModal>;
}
