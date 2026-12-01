"use client";

/**
 * ป๊อปอัป "✎ แก้ไขใบเสร็จที่แนบไว้" — เดือน / รายการที่ผูก / ยอด / สกุลเงิน / วันที่ตัด / เปลี่ยนไฟล์
 * ใช้ร่วม: แท็บใบเสร็จรวม (all-invoices-view) + แผงบิลในฟอร์ม (sub-bills-panel)
 * API: PATCH /api/subscriptions/[id]/invoices/[invId] (JSON หรือ multipart เมื่อเปลี่ยนไฟล์)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { INVOICE_ACCEPT_ATTR, invoiceFileIcon, invoiceFileKind, type SubInvoice } from "@/lib/subscriptions";

export type EditableInvoice = SubInvoice & { sub_name?: string | null };
type EditForm = { subscription_id: string; month: string; amount: string; currency: string; invoice_date: string };

export function InvoiceEditModal({ inv, subOptions, onClose, onSaved }: {
  inv: EditableInvoice | null;
  /** ตัวเลือก "ย้ายไปรายการอื่น" — ไม่ส่ง = ซ่อน (แก้ได้เฉพาะเดือน/ยอด/ไฟล์) */
  subOptions?: { id: string; name: string }[] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [ef, setEf] = useState<EditForm>({ subscription_id: "", month: "", amount: "", currency: "THB", invoice_date: "" });
  const [saving, setSaving] = useState(false);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [detecting, setDetecting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!inv) return;
    setNewFile(null);
    if (fileRef.current) fileRef.current.value = "";
    setEf({
      subscription_id: inv.subscription_id,
      month: inv.month ?? "",
      amount: inv.amount != null ? String(inv.amount) : "",
      currency: inv.currency || "THB",
      invoice_date: inv.invoice_date ?? "",
    });
  }, [inv]);

  /** เลือกไฟล์ใหม่ → ถ้าเป็น PDF อ่านยอด/วันที่มาเติมให้ (แก้ต่อได้ก่อนบันทึก) */
  const pickNewFile = async (f: File) => {
    setNewFile(f);
    if (invoiceFileKind(f.name, f.type) !== "pdf") return;
    setDetecting(true);
    try {
      const fd = new FormData(); fd.append("file", f);
      const res = await apiFetch("/api/subscriptions/parse-invoice", { method: "POST", body: fd });
      const j = await res.json();
      setEf((p) => ({
        ...p,
        month: j.month || p.month,
        amount: j.amount != null ? String(j.amount) : p.amount,
        currency: j.currency || p.currency,
        invoice_date: j.dateISO || p.invoice_date,
      }));
    } catch { /* อ่านไม่ได้ก็กรอกเอง */ }
    finally { setDetecting(false); }
  };

  const save = async () => {
    if (!inv) return;
    if (!/^\d{4}-\d{2}$/.test(ef.month)) { toast.warning("กรุณาเลือกเดือนของใบเสร็จ"); return; }
    setSaving(true);
    try {
      const fields = {
        subscription_id: ef.subscription_id,
        month: ef.month,
        amount: ef.amount.trim() === "" ? null : Number(ef.amount),
        currency: ef.currency,
        invoice_date: ef.invoice_date || null,
      };
      // มีไฟล์ใหม่ → ส่งเป็น multipart (API เดียวกัน) · ไม่มี → ส่ง JSON
      const init: RequestInit = newFile
        ? (() => {
            const fd = new FormData();
            fd.append("file", newFile);
            Object.entries(fields).forEach(([k, v]) => fd.append(k, v == null ? "" : String(v)));
            return { method: "PATCH", body: fd };
          })()
        : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) };
      const res = await apiFetch(`/api/subscriptions/${inv.subscription_id}/invoices/${inv.id}`, init);
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success("แก้ไขใบเสร็จแล้ว");
      setNewFile(null);
      onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "แก้ไขไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={!!inv} onClose={() => !saving && onClose()} size="md"
      title="✎ แก้ไขใบเสร็จที่แนบไว้" description={inv ? `${inv.sub_name ? `${inv.sub_name} · ` : ""}${inv.file_name}` : undefined}
      footer={
        <>
          <button onClick={onClose} disabled={saving} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
          <button onClick={save} disabled={saving} className="h-9 px-5 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
        </>
      }>
      {inv && (
        <div className="space-y-3">
          {/* รายการ + เดือน — แก้ตอนแนบผิดรายการ/ผิดเดือน */}
          <div className="grid grid-cols-3 gap-2">
            {subOptions ? (
              <label className="col-span-2 block">
                <span className="text-xs font-medium text-slate-600">รายการ (ใบเสร็จนี้เป็นของอะไร)</span>
                <select value={ef.subscription_id} onChange={(e) => setEf({ ...ef, subscription_id: e.target.value })}
                  className="mt-1 h-10 w-full px-2 rounded-lg border border-slate-200 text-sm bg-white outline-none focus:border-indigo-400">
                  {subOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            ) : <span className="col-span-2" />}
            <label className="block">
              <span className="text-xs font-medium text-slate-600">เดือนของใบเสร็จ</span>
              <input type="month" value={ef.month} onChange={(e) => setEf({ ...ef, month: e.target.value })}
                className="mt-1 h-10 w-full px-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-indigo-400" />
            </label>
          </div>
          {ef.subscription_id !== inv.subscription_id && (
            <p className="text-[11px] text-amber-600">⚠️ ย้ายใบเสร็จนี้ไปอยู่ใต้รายการใหม่ (ไฟล์จะถูกย้ายตามไปด้วย)</p>
          )}

          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block">
              <span className="text-xs font-medium text-slate-600">จำนวนเงิน</span>
              <input type="number" step="0.01" value={ef.amount} onChange={(e) => setEf({ ...ef, amount: e.target.value })}
                placeholder="เว้นว่าง = ไม่ระบุ"
                className="mt-1 h-10 w-full px-3 rounded-lg border border-slate-200 text-sm tabular-nums outline-none focus:border-indigo-400" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">สกุลเงิน</span>
              <select value={ef.currency} onChange={(e) => setEf({ ...ef, currency: e.target.value })}
                className="mt-1 h-10 w-full px-2 rounded-lg border border-slate-200 text-sm bg-white outline-none focus:border-indigo-400">
                {["THB", "USD", "EUR"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">วันที่ตัด (ในบิล)</span>
            <input type="date" value={ef.invoice_date} onChange={(e) => setEf({ ...ef, invoice_date: e.target.value })}
              className="mt-1 h-10 w-full px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-indigo-400" />
          </label>

          {/* เปลี่ยนไฟล์ (แนบผิดไฟล์/ได้ไฟล์ที่ชัดกว่า) */}
          <div className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="text-xs font-medium text-slate-600">ไฟล์บิล</div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <span>{invoiceFileIcon(inv.file_name)}</span>
              <span className="flex-1 min-w-0 truncate" title={inv.file_name}>{inv.file_name}</span>
              {inv.url && (
                <a href={inv.url} target="_blank" rel="noopener noreferrer"
                  className="h-7 px-2.5 inline-flex items-center rounded-md border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 flex-shrink-0">🔗 เปิด</a>
              )}
            </div>
            <label className="block">
              <span className="block text-[11px] text-slate-500 mb-1">เปลี่ยนเป็นไฟล์อื่น (ไม่เลือก = ใช้ไฟล์เดิม)</span>
              <input ref={fileRef} type="file" accept={INVOICE_ACCEPT_ATTR}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickNewFile(f); else setNewFile(null); }}
                className="h-9 w-full text-sm file:mr-2 file:h-7 file:rounded-md file:border-0 file:bg-indigo-100 file:px-2 file:text-indigo-700 file:text-xs" />
            </label>
            {detecting && <p className="text-[11px] text-slate-400">🔍 กำลังอ่านไฟล์ใหม่…</p>}
            {newFile && !detecting && (
              <p className="text-[11px] text-emerald-600">
                จะแทนที่ด้วย <b>{newFile.name}</b>
                {invoiceFileKind(newFile.name, newFile.type) === "pdf" ? " (อ่านค่าจากบิลมาเติมให้แล้ว — แก้ได้)" : " (เป็นรูป อ่านยอดอัตโนมัติไม่ได้)"}
                <br /><span className="text-slate-400">ไฟล์เดิมจะถูกลบเมื่อกดบันทึก</span>
              </p>
            )}
          </div>

          <p className="text-[11px] text-slate-400">แก้เองแล้วปุ่ม &ldquo;🔄 อ่านบิลที่แนบ&rdquo; จะไม่ทับค่านี้</p>
        </div>
      )}
    </ERPModal>
  );
}
