"use client";
/**
 * ⚙ สีสถานะ (ตรวจตามสเตทเมนต์ · สเปกข้อ 6) — เลือกสีสำเร็จรูปหรือเลือกเอง · รีเซ็ตได้ · เก็บต่อผู้ใช้ (/api/reconcile/colors)
 *   ใช้เป็นจุดสีที่แท็บกรอง + แถบสีซ้ายของแถว + ป้ายสถานะ
 */
import { useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { DEFAULT_STATUS_COLORS, RECON_STATUSES, RECON_STATUS_LABEL, STATUS_COLOR_PRESETS } from "@/lib/reconcile";
import { tint, type StatusColors } from "./shared";

export function StatusColorsModal({ open, onClose, colors, onSave, busy }: {
  open: boolean; onClose: () => void; colors: StatusColors; onSave: (c: StatusColors | "reset") => void; busy: boolean;
}) {
  const [draft, setDraft] = useState<StatusColors>(colors);
  const [ask, setAsk] = useState<"save" | "reset" | null>(null);
  useEffect(() => { if (open) setDraft(colors); }, [open, colors]);
  const dirty = RECON_STATUSES.some((s) => draft[s].toUpperCase() !== colors[s].toUpperCase());

  return (
    <>
      <ERPModal open={open} onClose={onClose} title="สีสถานะ (เฉพาะของคุณ)" size="sm" storageKey="reconcile-colors" hasUnsavedChanges={dirty}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setAsk("reset")} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 text-sm"><span className="inline-flex items-center gap-1"><Icon value="i:refresh" size={16} />รีเซ็ตเป็นสีเริ่มต้น</span></button>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-4 text-sm">ยกเลิก</button>
              <button type="button" disabled={!dirty || busy} onClick={() => setAsk("save")} className="min-h-[40px] rounded-md bg-slate-900 px-4 text-sm font-medium text-white disabled:opacity-50">บันทึก</button>
            </div>
          </div>
        }>
        <div className="space-y-4">
          {RECON_STATUSES.map((s) => (
            <div key={s} className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm">
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: tint(draft[s], 0.15), color: draft[s] }}>{RECON_STATUS_LABEL[s]}</span>
                {draft[s].toUpperCase() !== DEFAULT_STATUS_COLORS[s] && <span className="text-xs text-slate-400">(เริ่มต้น {DEFAULT_STATUS_COLORS[s]})</span>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_COLOR_PRESETS.map((c) => (
                  <button key={c} type="button" title={c} onClick={() => setDraft((d) => ({ ...d, [s]: c }))}
                    className={`h-8 w-8 rounded-full border-2 ${draft[s].toUpperCase() === c ? "border-slate-900" : "border-white ring-1 ring-slate-200"}`} style={{ background: c }} />
                ))}
                <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-slate-300 px-2 text-xs" title="เลือกสีเอง">
                  <input type="color" value={draft[s]} onChange={(e) => setDraft((d) => ({ ...d, [s]: e.target.value.toUpperCase() }))} className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0" />
                  เลือกเอง
                </label>
              </div>
            </div>
          ))}
        </div>
      </ERPModal>
      <ConfirmDialog open={ask === "save"} onClose={() => setAsk(null)} loading={busy} title="บันทึกสีสถานะ?" confirmText="บันทึก"
        onConfirm={() => { setAsk(null); onSave(draft); }} message="สีใหม่ใช้เฉพาะบัญชีผู้ใช้ของคุณ คนอื่นยังเห็นสีของตัวเอง" />
      <ConfirmDialog open={ask === "reset"} onClose={() => setAsk(null)} loading={busy} title="กลับเป็นสีเริ่มต้น?" confirmText="รีเซ็ต"
        onConfirm={() => { setAsk(null); onSave("reset"); }} message="สีของทั้ง 4 สถานะจะกลับเป็นค่าเริ่มต้นของระบบ" />
    </>
  );
}
