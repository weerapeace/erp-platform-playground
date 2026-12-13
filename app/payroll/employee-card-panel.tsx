"use client";

/**
 * การ์ด "บัตรพนักงาน (RFID)" ในหน้าข้อมูลพนักงาน — เจ้าของเลือก 2026-12-13 (จ่ายงานเหมา: แตะบัตรที่จุดจ่ายงาน = รู้ว่าใคร)
 *   ผูกบัตร: กด "ผูกบัตร" แล้วแตะบัตรที่เครื่องอ่าน (เครื่องอ่าน USB พิมพ์เลขบัตรให้เอง) · บัตรผูกกับคนอื่นอยู่ = ถามก่อนย้าย
 *   เปลี่ยนบัตร = บัตรเดิมถูกยกเลิกให้อัตโนมัติ (เก็บประวัติ) · บัตรหาย/คืนบัตร = ยกเลิก · ทุกอย่างมีปุ่มย้อนกลับในแจ้งผล
 *   โชว์เลขบัตรแบบปิดบัง ••••1234 เท่านั้น · สิทธิ์ผูก/ยกเลิก = employees.edit · API /api/payroll/employee-cards
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { ScanInput } from "@/components/scan-input";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { EmployeeCardView } from "@/app/api/payroll/employee-cards/route";

const when = (s: string | null) => (s ? new Date(s).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const post = (body: Record<string, unknown>) => apiFetch("/api/payroll/employee-cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

export function EmployeeCardPanel({ employeeId, employeeName }: { employeeId: string; employeeName: string }) {
  const t = useT();
  const toast = useToast();
  const canEdit = usePermission("employees.edit");
  const [data, setData] = useState<{ active: EmployeeCardView | null; history: EmployeeCardView[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [binding, setBinding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showHist, setShowHist] = useState(false);
  const load = useCallback(() => {
    apiFetch(`/api/payroll/employee-cards?employee_id=${encodeURIComponent(employeeId)}`).then((r) => r.json())
      .then((j) => { if (j.error) setErr(j.error); else { setErr(null); setData(j.data); } })
      .catch(() => setErr(t("โหลดข้อมูลบัตรไม่ได้", "Couldn't load the card")));
  }, [employeeId, t]);
  useEffect(() => { load(); }, [load]);

  const bind = async (raw: string, move = false) => {
    setBusy(true);
    try {
      const j = await post({ action: "bind", employee_id: employeeId, card_uid: raw, move });
      if (j.code === "taken") {
        const ok = await askConfirm({ title: tr("บัตรนี้มีเจ้าของแล้ว", "This card is already linked"), variant: "danger",
          message: tr(`บัตรนี้ผูกกับ ${j.owner || "คนอื่น"} อยู่ — ย้ายมาให้ ${employeeName} ไหม? (บัตรของคนเดิมจะใช้ไม่ได้)`, `This card belongs to ${j.owner || "someone else"} — move it to ${employeeName}? (it stops working for them)`),
          confirmText: tr("ย้ายบัตรมาคนนี้", "Move the card here") });
        if (ok) await bind(raw, true);
        return;
      }
      if (j.error) { toast.error(j.error); return; }
      setBinding(false);
      if (j.data?.same) { toast.info(t("บัตรนี้ผูกกับคนนี้อยู่แล้ว", "This card is already linked to this person")); return; }
      const card = j.data?.card as EmployeeCardView | undefined; const revoked = (j.data?.revoked ?? []) as string[];
      load();
      toast.undo(t(`ผูกบัตร ${card?.masked ?? ""} แล้ว`, `Linked card ${card?.masked ?? ""}`), async () => {
        await post({ action: "revoke", employee_id: employeeId, reason: "ย้อนกลับ" });
        for (const id of revoked) await post({ action: "restore", id });
        load();
      });
    } catch { toast.error(t("ผูกบัตรไม่สำเร็จ", "Couldn't link the card")); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    const reason = await askText({ title: tr("ยกเลิกบัตรนี้", "Cancel this card"), message: tr("บัตรนี้จะแตะที่จุดจ่ายงานไม่ได้อีก (ดูประวัติได้)", "The card stops working at the station (kept in history)"),
      placeholder: tr("เหตุผล เช่น บัตรหาย / คืนบัตร", "Reason, e.g. lost / returned"), initial: tr("บัตรหาย", "Lost card"), confirmText: tr("ยกเลิกบัตร", "Cancel card"), variant: "danger" });
    if (reason == null) return;
    setBusy(true);
    try {
      const j = await post({ action: "revoke", employee_id: employeeId, reason });
      if (j.error) { toast.error(j.error); return; }
      load();
      toast.undo(t("ยกเลิกบัตรแล้ว", "Card cancelled"), async () => { const r = await post({ action: "restore", id: j.data?.id }); if (r.error) toast.error(r.error); load(); });
    } finally { setBusy(false); }
  };
  const restore = async (id: string) => {
    const j = await post({ action: "restore", id });
    if (j.error) { toast.error(j.error); return; }
    toast.success(t("ใช้บัตรนี้อีกครั้งแล้ว", "Card re-activated")); load();
  };

  const a = data?.active;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="flex-1 text-[13px] font-semibold text-slate-700"><Icon value="i:id-badge-2" /> {t("บัตรพนักงาน (แตะที่จุดจ่ายงาน)", "Staff card (tap at the dispatch station)")}</h3>
        {canEdit && !binding && <button type="button" disabled={busy} onClick={() => setBinding(true)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">{a ? t("เปลี่ยนบัตร", "Change card") : t("ผูกบัตร", "Link a card")}</button>}
      </div>
      {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err} <button type="button" onClick={load} className="ml-1 underline">{t("ลองใหม่", "Retry")}</button></div>}
      {!data && !err && <div className="h-10 animate-pulse rounded-lg bg-slate-100" />}
      {binding && (
        <div className="mb-3 space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-3">
          <div className="text-sm font-medium text-violet-800">{t("แตะบัตรที่เครื่องอ่านตอนนี้", "Tap the card on the reader now")}</div>
          <ScanInput compact scanGun noCamera keepFocus={false} paused={busy} onScan={(r) => void bind(r)} placeholder={t("แตะบัตร (หรือพิมพ์เลขบัตรแล้วกด Enter)", "Tap the card (or type its number + Enter)")} />
          <div className="flex justify-end"><button type="button" onClick={() => setBinding(false)} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600">{t("ยกเลิก", "Cancel")}</button></div>
        </div>
      )}
      {data && (a ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono font-semibold text-emerald-700">{a.masked}</span>
          <span className="text-xs text-slate-500">{t("ผูกเมื่อ", "Linked")} {when(a.bound_at)}{a.bound_by_name ? ` · ${a.bound_by_name}` : ""}</span>
          <span className="text-xs text-slate-500">{a.last_used_at ? `${t("ใช้ล่าสุด", "Last used")} ${when(a.last_used_at)}` : t("ยังไม่เคยแตะ", "Not used yet")}</span>
          {canEdit && <button type="button" disabled={busy} onClick={() => void revoke()} className="ml-auto text-xs text-slate-400 hover:text-rose-600 hover:underline disabled:opacity-50">{t("ยกเลิกบัตร (หาย/คืน)", "Cancel card (lost/returned)")}</button>}
        </div>
      ) : !binding && <div className="text-sm text-slate-500">{t("ยังไม่มีบัตร — ยังแตะเลือกหน้าที่จุดจ่ายงานแทนได้", "No card yet — they can still tap their face at the station")}</div>)}
      {!!data?.history.length && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowHist((v) => !v)} className="text-xs text-slate-500 hover:underline">{t(`บัตรเดิม (${data.history.length})`, `Old cards (${data.history.length})`)} {showHist ? "▴" : "▾"}</button>
          {showHist && (
            <ul className="mt-2 space-y-1.5">
              {data.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                  <span className="font-mono text-slate-600">{h.masked}</span>
                  <span>{when(h.bound_at)} → {when(h.revoked_at)}</span>
                  {h.revoke_reason && <span>· {h.revoke_reason}</span>}
                  {h.revoked_by_name && <span>· {h.revoked_by_name}</span>}
                  {canEdit && !a && <button type="button" onClick={() => void restore(h.id)} className="ml-auto text-violet-600 hover:underline">{t("ใช้บัตรนี้อีกครั้ง", "Use this card again")}</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
