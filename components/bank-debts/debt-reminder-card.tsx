"use client";

/**
 * การ์ด "ตั้งค่าการเตือน" หน้า /bank-debts (สเปก 7.5 · ดีไซน์ภาพ 1)
 *   สวิตช์: เตือนล่วงหน้า 7 วัน / 1 วัน / เตือนซ้ำทุกสัปดาห์เมื่อเลยกำหนด · ช่องทางแจ้งเตือน: ในแอป · LINE
 *   ทุกการเปลี่ยน = ยืนยันก่อน (ConfirmDialog) → บันทึก /api/bank-debts/reminder-settings (audit + changes) → แจ้งผลมีปุ่มย้อนกลับ
 *   ค่าเก็บทั้งบริษัท (ไม่ใช่ต่อคน) · cron /api/cron/debt-due อ่านค่าชุดนี้ทุกเช้า 08:10
 * ของกลาง: ToggleSwitch · ConfirmDialog · useToast().undo · apiFetch
 */
import { useCallback, useEffect, useState } from "react";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { DEBT_REMINDER_LABELS, DEFAULT_DEBT_REMINDER_SETTINGS, type DebtReminderSettings } from "@/lib/debt-reminders";

type Key = keyof DebtReminderSettings;
const ROWS: Key[] = ["before7", "before1", "repeatOverdue"];

export function DebtReminderCard() {
  const toast = useToast();
  const canEdit = usePermission("loan_contracts.edit");
  const [s, setS] = useState<DebtReminderSettings | null>(null);
  const [line, setLine] = useState<{ hasBot: boolean; groupEnabled: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState<{ key: Key; to: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch("/api/bank-debts/reminder-settings");
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || "โหลดไม่สำเร็จ");
      setS(j.data); setLine(j.line ?? null); setErr("");
    } catch { setErr("โหลดค่าการเตือนไม่สำเร็จ"); setS(DEFAULT_DEBT_REMINDER_SETTINGS); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const patch = async (p: Partial<DebtReminderSettings>) => {
    const r = await apiFetch("/api/bank-debts/reminder-settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error || "บันทึกไม่สำเร็จ");
    setS(j.data);
  };

  const apply = async () => {
    if (!ask) return;
    const { key, to } = ask;
    setBusy(true);
    try {
      await patch({ [key]: to });
      toast.undo(`${to ? "เปิด" : "ปิด"} "${DEBT_REMINDER_LABELS[key]}" แล้ว`, async () => {
        try { await patch({ [key]: !to }); } catch { toast.error("ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    setBusy(false); setAsk(null);
  };

  const v = s ?? DEFAULT_DEBT_REMINDER_SETTINGS;
  const want = (key: Key) => { if (canEdit && s) setAsk({ key, to: !v[key] }); };

  return (
    <section className="rounded-2xl border border-[#ECE7DA] bg-white p-4 md:p-5">
      <h2 className="border-b border-[#ECE7DA] pb-3 text-base font-bold text-slate-900">ตั้งค่าการเตือน</h2>
      {ROWS.map((k) => (
        <div key={k} className="flex min-h-[48px] items-center justify-between gap-3 border-b border-[#F1EDE3] py-2 text-sm text-slate-800">
          <span>{DEBT_REMINDER_LABELS[k]}</span>
          <ToggleSwitch on={v[k]} onChange={() => want(k)} disabled={!canEdit || !s} size="lg" tone="navy"
            title={canEdit ? undefined : "ต้องมีสิทธิ์แก้สัญญาเงินกู้"} />
        </div>
      ))}
      <div className="flex min-h-[48px] items-center justify-between gap-3 border-b border-[#F1EDE3] py-2 text-sm text-slate-800">
        <span>ช่องทางแจ้งเตือน</span>
        <span className="flex items-center gap-1 font-semibold">
          {(["inApp", "line"] as Key[]).map((k, i) => (
            <span key={k} className="inline-flex items-center gap-1">
              {i > 0 && <span className="text-slate-400">·</span>}
              <button type="button" onClick={() => want(k)} disabled={!canEdit || !s} aria-pressed={v[k]}
                title={`${v[k] ? "กดเพื่อปิด" : "กดเพื่อเปิด"}${k === "line" && line && !line.hasBot ? " · ยังไม่ได้ตั้งบอท LINE ในศูนย์ LINE" : ""}`}
                className={`min-h-[36px] rounded-md px-1.5 ${v[k] ? "text-slate-900" : "text-slate-400 line-through"} enabled:hover:bg-slate-100 disabled:cursor-default`}>
                {k === "inApp" ? "ในแอป" : "LINE"}
              </button>
            </span>
          ))}
        </span>
      </div>
      {v.line && line && (
        <p className="pt-2 text-[11px] text-slate-500">
          {line.hasBot
            ? `LINE ส่งตรงถึงคนรับเตือนหนี้ที่ผูก LINE กับบัญชีแล้ว${line.groupEnabled ? " + กลุ่มหลัก" : " (กลุ่มหลักปิดอยู่ — เปิดได้ที่ศูนย์ LINE เหตุการณ์ \"หนี้ครบกำหนด\")"}`
            : "ยังไม่ได้ตั้งบอท LINE — ตอนนี้จะเตือนแค่ในแอป"}
        </p>
      )}
      {err && <p className="pt-2 text-xs text-red-600">{err}</p>}
      <div className="mt-3 rounded-lg border border-[#C9DBEE] bg-[#EEF4FA] px-3 py-2.5 text-xs text-[#1F4E79]">
        ยอดงวดที่ต้องจ่ายส่งไปหน้ากระแสเงินสดอัตโนมัติ ไม่ต้องกรอกซ้ำ
      </div>
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} onConfirm={apply} loading={busy}
        title={ask ? `${ask.to ? "เปิด" : "ปิด"} "${DEBT_REMINDER_LABELS[ask.key]}"?` : ""}
        message="ค่านี้ใช้ทั้งบริษัท — มีผลกับการเตือนหนี้รอบเช้าพรุ่งนี้ (08:10) · ย้อนกลับได้ในแจ้งผล 10 วินาที"
        confirmText={ask?.to ? "เปิด" : "ปิด"} />
    </section>
  );
}
