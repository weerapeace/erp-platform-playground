"use client";
/**
 * แถบโหมดทดลอง + เช็กลิสต์ฝึก + กรอบเหลืองรอบจอ (ลอยเหนือป๊อป ให้เห็นตลอดว่าไม่ใช่ของจริง) · docs/content-trial.md
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { TRIAL_KEEP_DAYS, TRIAL_STEPS, isTrialId, type TrialState } from "@/lib/content-trial-core";
import { enterTrial, exitTrial, trialActions } from "./gate";

export function TrialEnterButton() {
  const t = useT(); const toast = useToast();
  return (
    <button type="button" onClick={() => { if (!enterTrial()) toast.error(t("เบราว์เซอร์นี้ปิดที่เก็บข้อมูล จึงเปิดโหมดทดลองไม่ได้", "This browser blocks storage, so trial mode can't start")); }}
      title={t("ลองวางแผน แก้ ย้าย และโพสต์ได้ทุกอย่าง โดยไม่บันทึกจริง ไม่โพสต์จริง", "Try planning, editing, moving and posting — nothing is saved or posted")}
      className="h-10 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-amber-800 border border-amber-300 bg-amber-50 rounded-lg hover:bg-amber-100">
      <Icon name="test" />{t("โหมดทดลอง", "Trial mode")}
    </button>
  );
}

/** ป้ายเล็กบนการ์ดในปฏิทิน: ลอง / จำลอง (โพสต์แล้วแบบจำลอง) */
export function TrialBadge({ id, posted }: { id: string; posted: boolean }) {
  const t = useT();
  if (!isTrialId(id)) return null;
  return <span data-trial-badge className="pointer-events-none absolute -top-1.5 left-1 z-[1] rounded bg-amber-400 px-1 text-[9px] font-semibold leading-3 text-amber-950">{posted ? t("จำลอง", "Simulated") : t("ลอง", "Trial")}</span>;
}

const btn = "h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50";

export function TrialBar({ work, storageFull, brand }: { work: TrialState; storageFull: boolean; brand: { id: string; name: string; color?: string | null } | null }) {
  const t = useT(); const toast = useToast();
  const done = TRIAL_STEPS.filter((s) => work.steps[s.key]).length;
  const next = TRIAL_STEPS.find((s) => !work.steps[s.key]);
  const [open, setOpen] = useState(false);   // พับไว้ก่อน อยากดูค่อยกด (เจ้าของสั่ง 2026-12-28)
  const items = work.items.filter((x) => !x.deleted).length;
  const queued = work.jobs.filter((j) => j.status === "queued").length;
  const undo = { label: t("ย้อนกลับ", "Undo"), ms: 10000 };
  return (
    <>
      {createPortal(
        <div data-trial-frame className="pointer-events-none fixed inset-0 z-[290] border-4 border-amber-400">
          <span className="absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-t-md bg-amber-400 px-2 py-0.5 text-[11px] font-semibold text-amber-950">{t("โหมดทดลอง ไม่บันทึกจริง", "Trial mode — nothing is saved")}</span>
        </div>, document.body)}
      <div data-trial-bar className="border-b border-amber-300 bg-amber-50 px-4 py-2 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-950"><Icon name="test" />{t("โหมดทดลอง ไม่บันทึกจริง ไม่โพสต์จริง", "Trial mode — not saved, not posted")}</span>
          <span className="text-xs text-amber-800">{t(`ที่ลองไว้ ${items} โพสต์ · AI ฿0`, `${items} trial posts · AI ฿0`)}</span>
          <span className="flex-1" />
          <button type="button" className={btn} onClick={() => setOpen((v) => !v)} aria-expanded={open}><Icon name="done" />{t("เช็กลิสต์ฝึก", "Checklist")} {done}/{TRIAL_STEPS.length}</button>
          <button type="button" className={btn} onClick={async () => { const back = await trialActions.sample(brand).catch(() => null); if (!back) { toast.error(t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Couldn't load — please try again")); return; } toast.undo(t("ใส่ข้อมูลตัวอย่าง 8 โพสต์แล้ว", "Added 8 sample posts"), back, undo); }}><Icon value="i:calendar-plus" />{t("ใส่ข้อมูลตัวอย่าง", "Add samples")}</button>
          {queued > 0 && <button type="button" className={btn} title={t("ของจริงระบบจะโพสต์เองเมื่อถึงเวลา — ตรงนี้ข้ามเวลาให้เห็นผลเลย", "The real system posts on time — this skips ahead so you see the result")}
            onClick={async () => { const r = await trialActions.runQueue().catch(() => null); if (!r) { toast.error(t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Couldn't load — please try again")); return; } (r.failed ? toast.warning : toast.success)(t(`จำลองโพสต์แล้ว ${r.posted}`, `Simulated ${r.posted} posted`) + (r.failed ? t(` · ไม่ผ่าน ${r.failed} — เปิด "คิวโพสต์" ดูเหตุผลแล้วส่งใหม่`, ` · ${r.failed} failed — see why in Post queue, then resend`) : "")); }}>
            <Icon value="i:player-track-next" />{t(`ถึงเวลาโพสต์ (${queued})`, `Post now (${queued})`)}</button>}
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 text-xs text-amber-900" title={t("โพสต์ครั้งแรกจะไม่ผ่าน ให้ฝึกดูเหตุผลและส่งใหม่ — ส่งใหม่แล้วผ่าน", "The first try fails so you can practise reading the reason and resending")}>
            <input type="checkbox" checked={work.failMode} onChange={(e) => trialActions.setFail(e.target.checked)} className="accent-amber-600" />{t("จำลองโพสต์ไม่ผ่าน", "Simulate failures")}
          </label>
          <button type="button" className={btn} disabled={!items && !done} onClick={() => { const back = trialActions.clear(); toast.undo(t("ล้างที่ลองแล้ว", "Trial cleared"), back, undo); }}><Icon name="trash" />{t("ล้างที่ลอง", "Clear trial")}</button>
          <button type="button" onClick={exitTrial} className="h-8 px-3 inline-flex items-center gap-1 rounded-lg bg-amber-500 text-xs font-semibold text-amber-950 hover:bg-amber-400"><Icon value="i:logout" />{t("ออก", "Exit")}</button>
        </div>
        {open && (
          <ol className="mt-2 flex gap-1 overflow-x-auto pb-0.5">
            {TRIAL_STEPS.map((s, i) => { const ok = !!work.steps[s.key]; const cur = next?.key === s.key; return (
              <li key={s.key} data-trial-step={s.key} data-done={ok ? "1" : "0"} title={t(s.hint_th, s.hint_en)}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium ${ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : cur ? "border-amber-500 bg-white text-amber-950" : "border-amber-200 bg-white text-slate-600"}`}>
                {ok ? <Icon value="i:check" /> : <span className="tabular-nums text-amber-700">{i + 1}</span>}{t(s.th, s.en)}
              </li>); })}
          </ol>
        )}
        {open && <p className="mt-1 text-xs font-medium text-amber-950">{next ? <>{t("ขั้นต่อไป", "Next")}: {t(next.hint_th, next.hint_en)}</> : t("ฝึกครบทุกขั้นแล้ว", "All steps practised")}</p>}
        {(open || storageFull) && <p className="mt-0.5 text-[11px] text-amber-800">{storageFull
          ? t("พื้นที่เก็บในเครื่องเต็ม — ที่ลองจะหายเมื่อปิดหน้า (ล้างที่ลองหรือลบรูปออกเพื่อให้จำได้)", "This device's storage is full — trial work is lost when you close the page")
          : t(`ที่ลองจำไว้ในเครื่องนี้ ${TRIAL_KEEP_DAYS} วันหลังแก้ล่าสุด เครื่องอื่นไม่เห็น · การ์ดสีจาง = โพสต์จริง ดูได้อย่างเดียว`, `Kept on this device for ${TRIAL_KEEP_DAYS} days after your last change · faded cards are real posts, view only`)}</p>}
      </div>
    </>
  );
}
