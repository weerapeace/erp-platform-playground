"use client";
/**
 * 📥 ชุดหน้าต่างจัดการอัลบั้ม "ไฟล์จากลูกค้า" — ใช้ร่วมกันระหว่างคลังไฟล์ และหน้าใบสั่งขาย
 *   เปลี่ยนชื่อ · ระบุ/ย้ายลูกค้า · ผูกใบสั่งขาย · ลบ (ลงถังขยะ) · กู้คืน — ทุกอย่างกด "ย้อนกลับ" ในแจ้งผลได้
 */
import { useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { CustomerPicker, type CustomerPickerValue } from "@/components/pickers";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { CustomerFileAlbumView } from "@/lib/customer-files-api";

type Kind = "rename" | "customer" | "order" | "delete";
export type AlbumAction = { kind: Kind; album: CustomerFileAlbumView } | null;

export async function patchAlbum(id: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await apiFetch(`/api/customer-files/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  return j;
}

export type SoOption = { id: string; order_no: string; order_date: string | null; status: string };
export function useCustomerOrders(partnerId: string | null | undefined): SoOption[] {
  const [orders, setOrders] = useState<SoOption[]>([]);
  useEffect(() => {
    if (!partnerId) { setOrders([]); return; }
    let off = false;
    apiFetch(`/api/customer-files/groups?orders_for=${partnerId}`).then((r) => r.json()).then((j) => { if (!off) setOrders(j.orders ?? []); }).catch(() => {});
    return () => { off = true; };
  }, [partnerId]);
  return orders;
}

export function SoSelect({ partnerId, value, onChange }: { partnerId: string | null; value: string; onChange: (v: string) => void }) {
  const orders = useCustomerOrders(partnerId);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} disabled={!partnerId}
      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-[13px] disabled:bg-slate-50">
      <option value="">— ไม่ผูกใบสั่งขาย —</option>
      {orders.map((o) => <option key={o.id} value={o.id}>{o.order_no}{o.order_date ? ` · ${o.order_date}` : ""}{o.status === "shipped" ? " (ส่งแล้ว)" : ""}</option>)}
    </select>
  );
}

export function AlbumActionModals({ action, onClose, onDone }: { action: AlbumAction; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [cust, setCust] = useState<CustomerPickerValue | null>(null);
  const [so, setSo] = useState("");
  const a = action?.album;

  useEffect(() => {
    if (!a) return;
    setTitle(a.custom_title ?? a.title);
    setCust(a.partner ? ({ id: a.partner.id, code: null, name: a.partner.name } as CustomerPickerValue) : null);
    setSo(a.so?.id ?? "");
  }, [a]);

  const run = async (body: Record<string, unknown>, msg: string) => {
    if (!a) return;
    setBusy(true);
    try {
      const j = await patchAlbum(a.id, body);
      const prev = j.prev as Record<string, unknown> | undefined;
      onClose(); onDone();
      if (body.action === "delete") toast.undo(msg, async () => { await patchAlbum(a.id, { action: "restore" }); onDone(); });
      else if (prev) toast.undo(msg, async () => { await patchAlbum(a.id, prev); onDone(); });
      else toast.success(msg);
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  if (!a || !action) return null;
  const btn = "h-9 rounded-lg px-4 text-[13px] font-medium";
  const footer = (save: () => void, ok: boolean) => (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onClose} className={`${btn} border border-slate-300 text-slate-600`}>ยกเลิก</button>
      <button type="button" onClick={save} disabled={busy || !ok} className={`${btn} bg-indigo-600 text-white disabled:opacity-50`}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
    </div>
  );

  if (action.kind === "delete") return (
    <ConfirmDialog open onClose={onClose} variant="danger" loading={busy} title="ลบอัลบั้มนี้?" confirmText="ลบลงถังขยะ"
      message={`"${a.title}" (${a.items.length} ไฟล์) จะย้ายไปถังขยะของคลัง — กู้คืนได้ · ไฟล์ใน Google Drive ไม่ถูกลบ`}
      onConfirm={() => run({ action: "delete" }, "ลบอัลบั้มแล้ว")} />
  );
  if (action.kind === "rename") return (
    <ERPModal open onClose={onClose} size="sm" title="เปลี่ยนชื่ออัลบั้ม" footer={footer(() => run({ title: title.trim() || null }, "เปลี่ยนชื่อแล้ว"), true)}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus className="h-10 w-full rounded-lg border border-slate-300 px-3 text-[14px]" />
      <p className="mt-1.5 text-[12px] text-slate-500">เว้นว่าง = ใช้ชื่ออัตโนมัติ "ลูกค้า + วันที่"</p>
    </ERPModal>
  );
  if (action.kind === "customer") return (
    <ERPModal open onClose={onClose} size="md" title={a.partner ? "ย้ายไปลูกค้าอื่น" : "ระบุลูกค้า"}
      description="เปลี่ยนเฉพาะอัลบั้มนี้ — ถ้าจะให้ไฟล์ต่อไปจากกลุ่มนี้เข้าลูกค้าอัตโนมัติ ให้ผูกกลุ่มในหน้าตั้งค่า"
      footer={footer(() => run({ partner_id: cust?.id ?? null, so_order_id: cust?.id === a.partner?.id ? (a.so?.id ?? null) : null }, "ย้ายลูกค้าแล้ว"), true)}>
      <CustomerPicker value={cust} onChange={(v) => setCust(v)} placeholder="ค้นหาลูกค้า…" />
    </ERPModal>
  );
  return (
    <ERPModal open onClose={onClose} size="md" title="ผูกใบสั่งขาย" description={`ใบสั่งขายของ ${a.partner?.name ?? "ลูกค้า"}`}
      footer={footer(() => run({ so_order_id: so || null }, so ? "ผูกใบสั่งขายแล้ว" : "เลิกผูกใบสั่งขายแล้ว"), true)}>
      <SoSelect partnerId={a.partner?.id ?? null} value={so} onChange={setSo} />
    </ERPModal>
  );
}
