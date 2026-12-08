"use client";
/**
 * ป๊อปแก้ผลตรวจ 1 แถว (ไอคอนดินสอต่อท้ายป้ายสถานะ · สเปกข้อ 6) — ป๊อปกลางจอ ไม่กางต่อท้ายแถว
 *   แก้ยอดตามระบบ (ใช้ในการตรวจนี้) · เปลี่ยนสถานะ · หมายเหตุ · ปุ่ม "เปิดรายการต้นทาง" · ย้อนกลับการแก้ทั้งหมด
 *   ทุกการบันทึกมีกล่องยืนยัน (ค่าเดิม → ค่าใหม่) · audit + log ที่ API (/api/reconcile/action edit / clear)
 */
import { useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { formatDate } from "@/lib/date";
import { RECON_STATUSES, RECON_STATUS_LABEL, RESOLUTION_LABEL, lineAmount, type ReconRow, type ReconStatus } from "@/lib/reconcile";
import { baht, systemText, tint, type StatusColors } from "./shared";

export type EditPayload = { status: ReconStatus | "auto"; amount: number | null; note: string };

export function ReconEditModal({ row, colors, open, onClose, onSave, onClear, busy }: {
  row: ReconRow | null; colors: StatusColors; open: boolean; onClose: () => void;
  onSave: (p: EditPayload) => void; onClear: () => void; busy: boolean;
}) {
  const [status, setStatus] = useState<ReconStatus | "auto">("auto");
  const [amount, setAmount] = useState<string>("");
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState<"save" | "clear" | null>(null);

  useEffect(() => {
    if (!row) return;
    setStatus(row.decision?.status ?? "auto");
    setAmount(row.decision?.override_amount != null ? String(row.decision.override_amount) : row.systemAmount != null ? String(Math.abs(row.systemAmount)) : "");
    setNote(row.decision?.note ?? "");
    setAsk(null);
  }, [row]);
  if (!row) return null;

  const origAmount = row.systemAmount != null ? Math.abs(row.systemAmount) : null;
  const newAmount = amount.trim() === "" ? null : Math.abs(Number(amount));
  const amountChanged = newAmount != null && (origAmount == null || Math.abs(newAmount - origAmount) > 0.004);
  const dirty = status !== (row.decision?.status ?? "auto") || amountChanged || note !== (row.decision?.note ?? "");
  const shownStatus = status === "auto" ? row.autoStatus : status;
  const href = row.system?.href ?? null;

  return (
    <>
      <ERPModal open={open} onClose={onClose} title="แก้ผลตรวจรายการนี้" size="md" defaultExpanded={false} hasUnsavedChanges={dirty} storageKey="reconcile-edit"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>{row.decision && <button type="button" onClick={() => setAsk("clear")} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700"><span className="inline-flex items-center gap-1"><Icon value="i:arrow-back-up" size={16} />ย้อนกลับการแก้ทั้งหมด</span></button>}</div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-4 text-sm">ยกเลิก</button>
              <button type="button" disabled={!dirty || busy} onClick={() => setAsk("save")} className="min-h-[40px] rounded-md bg-slate-900 px-4 text-sm font-medium text-white disabled:opacity-50">บันทึก</button>
            </div>
          </div>
        }>
        <div className="space-y-4 text-sm">
          <div className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
            <div>
              <div className="text-xs text-slate-500">ตามสเตทเมนต์</div>
              {row.line ? <>
                <div className="font-medium">{row.line.description || "-"}</div>
                <div className="text-xs text-slate-500">{formatDate(row.line.date)} · <b className={lineAmount(row.line) > 0 ? "text-emerald-700" : "text-slate-800"}>{baht(lineAmount(row.line), true)}</b></div>
              </> : <div className="text-slate-500">ไม่พบในสเตทเมนต์</div>}
            </div>
            <div>
              <div className="text-xs text-slate-500">ตามระบบ</div>
              <div className="font-medium">{systemText(row)}</div>
              {row.system?.party && <div className="text-xs text-slate-500">{row.system.party} · {formatDate(row.system.date)}</div>}
            </div>
          </div>
          {row.decision?.resolution && <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">แก้ไว้แล้ว: {RESOLUTION_LABEL[row.decision.resolution]}{row.decision.resolved_by ? ` · โดย ${row.decision.resolved_by}` : ""}</div>}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">ยอดตามระบบ (ใช้ในการตรวจนี้)</span>
            <MoneyInput value={amount} onChange={setAmount} className="w-full rounded-md border border-slate-300 px-3 py-2 text-right" />
            <span className="mt-1 block text-xs text-slate-500">แก้ตรงนี้ = แก้ในผลตรวจ · ถ้าต้องแก้เอกสารจริง ใช้ปุ่ม "แก้ยอดในระบบ" ที่แถว หรือเปิดรายการต้นทาง</span>
          </label>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600">สถานะ</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setStatus("auto")} className={`min-h-[36px] rounded-full border px-3 text-xs ${status === "auto" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}>ตามที่ระบบตรวจ ({RECON_STATUS_LABEL[row.autoStatus]})</button>
              {RECON_STATUSES.map((s) => (
                <button key={s} type="button" onClick={() => setStatus(s)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs"
                  style={status === s ? { background: tint(colors[s], 0.15), borderColor: colors[s], color: colors[s] } : { borderColor: "#cbd5e1" }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: colors[s] }} />{RECON_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">หมายเหตุ</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} placeholder="เช่น เรตจริง 5.31 ต่างจากเรตแผน" className="w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>

          {href && (
            <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 hover:bg-slate-50">
              <Icon value="i:external-link" size={16} />เปิดรายการต้นทาง
            </a>
          )}
        </div>
      </ERPModal>
      <ConfirmDialog open={ask === "save"} onClose={() => setAsk(null)} loading={busy} title="บันทึกการแก้ไข?" confirmText="บันทึก"
        onConfirm={() => { setAsk(null); onSave({ status, amount: amountChanged ? newAmount : row.decision?.override_amount ?? null, note }); }}
        message={<div className="space-y-1 text-sm">
          {status !== (row.decision?.status ?? "auto") && <div>สถานะ: {RECON_STATUS_LABEL[row.decision?.status ?? row.autoStatus]} → <b>{RECON_STATUS_LABEL[shownStatus]}</b></div>}
          {amountChanged && <div>ยอดตามระบบ: {origAmount != null ? baht(origAmount) : "-"} → <b>{baht(newAmount)}</b></div>}
          {note !== (row.decision?.note ?? "") && <div>หมายเหตุ: <b>{note || "(ว่าง)"}</b></div>}
          <div className="text-xs text-slate-500">ย้อนกลับได้ภายหลัง · เก็บประวัติว่าใครแก้</div>
        </div>} />
      <ConfirmDialog open={ask === "clear"} onClose={() => setAsk(null)} loading={busy} title="ย้อนกลับการแก้ทั้งหมด?" confirmText="ย้อนกลับ" variant="danger"
        onConfirm={() => { setAsk(null); onClear(); }}
        message="แถวนี้จะกลับไปใช้ผลที่ระบบตรวจเอง (สถานะ ยอด หมายเหตุ ปล่อยผ่าน จับคู่เอง) — รายการที่ตัดยอดไปแล้วจะไม่ถูกยกเลิก ถ้าต้องการให้กดยกเลิกการตัดยอดแยก" />
    </>
  );
}
