"use client";
/**
 * ป๊อปแก้ผลอ่านสลิป (PayConfirm) — ยอด · ชื่อปลายทาง · วันที่โอน · เลขอ้างอิง · บัญชีต้นทาง
 *   บันทึก = กล่องยืนยัน → PATCH /api/payconfirm/[id] → ระบบหาคู่ใหม่ (ยังไม่ตัด) · audit ที่ API
 */
import { useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { DateInput } from "@/components/date-input";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { readJson, type BankAccount, type PayRow } from "./shared";

const dateOf = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10) : "");

export function EditReadModal({ open, row, accounts, onClose, onSaved }: { open: boolean; row: PayRow; accounts: BankAccount[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const init = { amount: row.amount != null ? String(row.amount) : "", to_name: row.to_name, paid_date: dateOf(row.paid_at), ref_no: row.ref_no, from_account_id: row.from_account_id ?? "" };
  const [f, setF] = useState(init);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);

  const save = async () => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = {};
      (Object.keys(f) as (keyof typeof f)[]).forEach((k) => { if (f[k] !== init[k]) body[k] = k === "amount" ? Number(f[k]) : f[k] || null; });
      const res = await apiFetch(`/api/payconfirm/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
      toast.success("แก้ผลอ่านแล้ว ระบบหาคู่ใหม่ให้");
      onSaved();
    } catch (e) { toast.error((e as Error).message); setAsk(false); }
    finally { setBusy(false); }
  };

  const field = "w-full rounded border border-slate-300 px-2 py-1.5 text-sm";
  return (
    <ERPModal open={open} onClose={onClose} title="แก้ผลอ่านสลิป" size="sm" storageKey="payconfirm-edit-read" hasUnsavedChanges={dirty}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">ยกเลิก</button>
        <button type="button" disabled={!dirty} onClick={() => { if (!(Number(f.amount) > 0)) { toast.warning("ใส่ยอดเงินมากกว่า 0"); return; } setAsk(true); }} className="rounded-md px-3 py-1.5 text-sm text-white disabled:opacity-50" style={{ background: "#E8590C" }}>บันทึก</button>
      </div>}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="text-xs text-slate-500">ยอดเงินที่โอน (บาท)</span>
          <MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} className={field} /></label>
        <label className="block"><span className="text-xs text-slate-500">ชื่อผู้รับเงิน (ปลายทาง)</span>
          <input value={f.to_name} onChange={(e) => setF({ ...f, to_name: e.target.value })} className={field} /></label>
        <label className="block"><span className="text-xs text-slate-500">วันที่โอน</span>
          <DateInput value={f.paid_date} onChange={(v) => setF({ ...f, paid_date: v })} className={field} /></label>
        <label className="block"><span className="text-xs text-slate-500">เลขอ้างอิง</span>
          <input value={f.ref_no} onChange={(e) => setF({ ...f, ref_no: e.target.value })} className={field} /></label>
        <label className="block"><span className="text-xs text-slate-500">จ่ายจากบัญชี</span>
          <select value={f.from_account_id} onChange={(e) => setF({ ...f, from_account_id: e.target.value })} className={field}>
            <option value="">ไม่ระบุ</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select></label>
      </div>
      {ask && <ConfirmDialog open onClose={() => { if (!busy) setAsk(false); }} onConfirm={save} title="บันทึกผลอ่านสลิป?" message="ระบบจะหารายการที่ตรงใหม่ (ยังไม่ตัดยอด)" confirmText="บันทึก" cancelText="ยกเลิก" loading={busy} />}
    </ERPModal>
  );
}
