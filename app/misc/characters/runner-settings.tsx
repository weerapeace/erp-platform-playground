"use client";

/**
 * 🏃 ตั้งตัววิ่งตอนโหลด — กี่ตัว (0 = ไม่มี) และตัวไหนวิ่งตามบ้าง · จำต่อคน ทุกเครื่อง (useUserPref char3d_runners)
 *   เปลี่ยนแล้วเห็นผลในตัวอย่างและบันทึกทันที · ตัวที่กำลังเปิดวิ่งนำเสมอ
 */
import { Choice, ChoiceLabel } from "@/components/choice";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { QtyStepper } from "@/components/qty-stepper";
import { CHARACTERS, RUNNER_DEFAULT, runnerMax, type RunnerPref } from "@/lib/characters-3d";
import { RunLoader } from "./run-loader";

export function RunnerSettings({ value, onChange, onClose }: { value: RunnerPref; onChange: (v: RunnerPref) => void; onClose: () => void }) {
  const t = useT();
  const max = runnerMax(value.off), on = CHARACTERS.filter((c) => !value.off.includes(c.key)).map((c) => c.key);
  const same = value.n === RUNNER_DEFAULT.n && !value.off.length;
  const put = (n: number, off: string[]) => onChange({ n: Math.max(0, Math.min(runnerMax(off), Math.round(n))), off });
  return (
    <ERPModal open size="sm" onClose={onClose} title={t("ตัววิ่งตอนโหลด", "Loading runners")}
      footer={<div className="flex items-center justify-between gap-2">
        <button type="button" disabled={same} onClick={() => onChange(RUNNER_DEFAULT)} className="h-9 rounded-lg px-2.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("คืนค่าเริ่มต้น", "Reset")}</button>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">{t("เสร็จ", "Done")}</button>
      </div>}>
      <div className="space-y-4">
        <div className="relative h-52 overflow-hidden rounded-xl border border-slate-200">
          <RunLoader lead={on[0] ?? CHARACTERS[0].key} runners={value} value={0.48} stage="load" heavy={false} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <ChoiceLabel note={t(`0 ถึง ${max} ตัว · 0 = ไม่มีตัววิ่ง`, `0 to ${max} · 0 = none`)}>{t("วิ่งกี่ตัว", "How many")}</ChoiceLabel>
          <QtyStepper value={value.n} onChange={(n) => put(n, value.off)} ariaLabel={t("จำนวนตัววิ่ง", "Number of runners")} />
        </div>
        <Choice use="switches" collapseAt={false} collapseAtMobile={false} label={t("ให้ตัวไหนวิ่งบ้าง", "Who can run")} note={t("ตัวที่กำลังเปิดวิ่งนำเสมอ", "The one you open always leads")}
          options={CHARACTERS.map((c) => ({ key: c.key, label: c.th, label_en: c.en }))} values={on}
          onChange={(keys) => put(value.n, CHARACTERS.map((c) => c.key).filter((k) => !keys.includes(k)))} />
      </div>
    </ERPModal>
  );
}
