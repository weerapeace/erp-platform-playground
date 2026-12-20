"use client";
/**
 * ป๊อป "แก้ใบรับ" แท็บ "รับแล้ว" หน้ารับสินค้าเข้า (ออนไลน์) — หัวหน้าแก้ได้ทุกเวลา (เจ้าของเลือก 2026-12-20 ข้อ 3)
 *   เพิ่มจำนวน · ลดจำนวน (กันติดลบ: ลดได้ไม่เกินที่คลังออนไลน์เหลือ) · เปลี่ยนรหัส (ย้อนใบเดิม + รับเข้าใบสั่งงานที่ถูก)
 *   ตัวกลางเดียวกับหน้าเล็กในไลน์: lib/online-receive-edit ผ่าน POST /api/online-stock/receive {action:"qc_edit_info" | "qc_edit"}
 *   เพิ่ม/ลด แล้วมีปุ่ม "ย้อนการแก้" ในแจ้งผลมุมจอ (ทำกลับด้าน) · ของกลาง: ERPModal · useToast
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";

export type ReceiptEditMo = { mo_id: string; mo_no: string; code: string; name: string; qc_pending: number };
type Info = { receipt_id: string; mo_id: string; mo_no: string; code: string; name: string; qty: number; bad: number; checked: boolean; to_online: boolean; max_reduce: number; why_reduce: string | null;
  edits: { kind: string; from: number; to: number; to_code?: string; at: string; by: string | null }[] };
type Kind = "add" | "reduce" | "move";

const post = async (payload: Record<string, unknown>) => {
  const res = await apiFetch("/api/online-stock/receive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
};

export function ReceiptEditModal({ receiptId, mos, onClose, onDone }: { receiptId: string; mos: ReceiptEditMo[]; onClose: () => void; onDone: () => void | Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState<Kind>("add");
  const [qty, setQty] = useState(1);
  const [q, setQ] = useState("");
  const [moveTo, setMoveTo] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    post({ action: "qc_edit_info", receipt_id: receiptId }).then((j) => setInfo(j as Info)).catch((e) => setErr((e as Error).message));
  }, [receiptId]);

  const options = useMemo(() => {
    const k = q.trim().toLowerCase();
    return mos.filter((m) => m.qc_pending > 0 && m.mo_id !== info?.mo_id && (!k || `${m.code} ${m.name} ${m.mo_no}`.toLowerCase().includes(k))).slice(0, 30);
  }, [mos, q, info?.mo_id]);
  const target = mos.find((m) => m.mo_id === moveTo) ?? null;
  const dirty = kind === "move" ? !!moveTo : qty !== 1;

  const run = async () => {
    if (!info) return;
    if (kind !== "move" && qty < 1) { toast.warning(t("ใส่จำนวนอย่างน้อย 1", "Enter at least 1")); return; }
    if (kind === "reduce" && qty > info.max_reduce) { toast.warning(t(`ลดได้สูงสุด ${info.max_reduce} ชิ้น`, `Max ${info.max_reduce}`)); return; }
    if (kind === "move" && !target) { toast.warning(t("เลือกใบสั่งงานที่ถูกก่อน", "Pick the correct order first")); return; }
    setSaving(true);
    try {
      const j = await post({ action: "qc_edit", receipt_id: info.receipt_id, kind, qty: kind === "move" ? undefined : qty, to_mo_id: target?.mo_id }) as { receipt_id: string; from: number; to: number; code: string; from_code: string | null; problems: string[] };
      const msg = kind === "move" ? t(`ย้ายแล้ว ${j.from_code ?? info.code} → ${j.code} · ${j.to} ชิ้น`, `Moved ${j.from_code ?? info.code} → ${j.code} · ${j.to} pcs`)
        : t(`แก้แล้ว ${j.code}: ${j.from} → ${j.to} ชิ้น`, `Edited ${j.code}: ${j.from} → ${j.to} pcs`);
      if (j.problems?.length) toast.warning(`${msg} · ${j.problems[0]}`);
      else if (kind === "move") toast.success(msg);
      else {
        const back = { action: "qc_edit", receipt_id: info.receipt_id, kind: kind === "add" ? "reduce" : "add", qty: Math.abs(j.to - j.from) };
        toast.undo(msg, () => void post(back).then(() => onDone()).catch((e) => toast.error(t("ย้อนการแก้ไม่สำเร็จ", "Couldn't revert"), { details: e })), { ms: 10000 });
      }
      onClose(); await onDone();
    } catch (e) { toast.error(t("แก้ไม่สำเร็จ", "Couldn't edit"), { details: e }); }
    finally { setSaving(false); }
  };

  const tabs: { k: Kind; th: string; en: string }[] = [
    { k: "add", th: "เพิ่มจำนวน (ใส่ขาด)", en: "Add (too few)" },
    { k: "reduce", th: "ลดจำนวน (ใส่เกิน)", en: "Reduce (too many)" },
    { k: "move", th: "เปลี่ยนรหัส (ใส่ผิดตัว)", en: "Wrong code" },
  ];
  const btn = kind === "add" ? t(`เพิ่ม ${qty} ชิ้น`, `Add ${qty}`) : kind === "reduce" ? t(`ลด ${qty} ชิ้น`, `Reduce ${qty}`) : target ? t(`ย้ายไป ${target.code}`, `Move to ${target.code}`) : t("เลือกใบที่ถูก", "Pick the order");
  const blocked = !info || info.checked || (kind === "reduce" && info.max_reduce < 1);

  return (
    <ERPModal open onClose={() => !saving && onClose()} size="sm" storageKey="online-receive-edit" hasUnsavedChanges={dirty}
      title={t("แก้ใบรับ", "Edit receipt")}
      description={info ? `${info.code} · ${info.name} · ${info.mo_no}` : undefined}
      footer={<>
        <button type="button" onClick={onClose} disabled={saving} className="px-4 h-9 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
        <button type="button" onClick={() => void run()} disabled={saving || blocked || (kind === "move" && !target)} className="px-5 h-9 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : btn}</button>
      </>}>
      {err ? <ErrorState title={t("เปิดใบรับไม่ได้", "Couldn't open the receipt")} hint={err} /> : !info ? <LoadingState /> : (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <span className="flex-1 text-slate-600">{t("ตอนนี้", "Now")}</span>
            <b className="text-slate-900">{info.qty.toLocaleString()} {t("ชิ้น", "pcs")}</b>
            {info.bad > 0 && <span className="text-xs text-rose-700">· {t("เสีย", "defect")} {info.bad}</span>}
          </div>
          {info.checked && <p className="text-xs text-amber-700">{t("ใบนี้ตรวจ QC แล้ว — ย้อนผลตรวจก่อนแล้วค่อยแก้", "QC already checked — undo the check first")}</p>}
          <div className="grid grid-cols-3 gap-1.5">
            {tabs.map((x) => (
              <button key={x.k} type="button" onClick={() => { setKind(x.k); setQty(1); }} className={`h-9 rounded-lg border text-xs ${kind === x.k ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{t(x.th, x.en)}</button>
            ))}
          </div>
          {kind !== "move" && (kind === "reduce" && info.max_reduce < 1 ? <p className="text-xs text-amber-700">{info.why_reduce}</p> : (
            <div className="space-y-1">
              <label className="flex items-center gap-2">
                <span className="flex-1 text-slate-600">{kind === "add" ? t("เพิ่มอีก", "Add") : t(`ลดออก (สูงสุด ${info.max_reduce})`, `Reduce by (max ${info.max_reduce})`)}</span>
                <input type="number" min={1} max={kind === "reduce" ? info.max_reduce : undefined} value={qty || ""} onChange={(e) => setQty(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="h-9 w-24 rounded-lg border border-slate-200 px-2 text-right" />
              </label>
              <p className="text-right text-xs text-slate-500">{t("รวมใหม่", "New total")} <b className="text-slate-800">{(kind === "add" ? info.qty + qty : info.qty - qty).toLocaleString()}</b></p>
            </div>
          ))}
          {kind === "move" && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">{t(`ย้อน ${info.code} แล้วรับเข้าใบที่เลือกในครั้งเดียว (${info.qty} ชิ้น${info.bad ? ` + เสีย ${info.bad}` : ""})`, `Undo ${info.code} and receive into the picked order in one step`)}</p>
              <input value={q} onChange={(e) => setQ(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-2" placeholder={t("ค้นรหัส / ชื่อ / เลขใบสั่งงาน", "Search code / name / order no.")} />
              <div className="max-h-56 space-y-1 overflow-auto">
                {options.length === 0 && <p className="text-xs text-slate-400">{t("ไม่มีใบสั่งงานที่รอ QC ตรงคำค้น", "No orders waiting for QC match")}</p>}
                {options.map((m) => (
                  <button key={m.mo_id} type="button" onClick={() => setMoveTo(m.mo_id)} className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${moveTo === m.mo_id ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                    <span className="font-mono text-xs">{m.code}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{m.name}</span>
                    <span className="text-[11px] text-slate-400">{m.mo_no} · {t("รอ QC", "waiting")} {m.qc_pending}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {info.edits.length > 0 && (
            <div className="border-t border-slate-100 pt-2">
              <p className="mb-1 text-xs text-slate-500">{t("ประวัติการแก้", "Edit history")}</p>
              <ul className="space-y-0.5 text-[11px] text-slate-500">
                {info.edits.slice(-6).map((e, i) => <li key={i}>{new Date(e.at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {e.by ?? "—"} · {e.kind === "add" ? t("เพิ่ม", "added") : e.kind === "reduce" ? t("ลด", "reduced") : t(`ย้ายไป ${e.to_code ?? ""}`, `moved to ${e.to_code ?? ""}`)} {e.from} → {e.to}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}
