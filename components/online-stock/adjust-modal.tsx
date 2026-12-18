"use client";
/**
 * ป๊อปปรับสต๊อก / โอนเข้าคลังออนไลน์ (หน้าสต๊อกรวม · เจ้าของเลือก 2026-12-03 ข้อ 2, 3, 6)
 *   ปรับ: เพิ่ม / ลด / ตั้งยอด · เลือกคลัง · เหตุผล (บังคับ) · ทีละตัวหรือหลายตัว (จำนวนแยกต่อแถว) → ดูยอดเดิม→ใหม่ก่อนบันทึก → แจ้งผลมีปุ่มย้อนกลับ
 *   โอน: คลังสินค้าสำเร็จ → คลังออนไลน์ (ค่าเริ่ม = ทั้งหมดที่มี) → ย้อน = โอนกลับ
 *   ของกลาง: ERPModal · useToast · ข้อมูล /api/online-stock/adjust · กติกา lib/stock-adjust
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import { ADJUST_MODES, ADJUST_MODE_LABEL, ADJUST_MODE_LABEL_EN, ADJUST_REASONS, ADJUST_REASON_LABEL, ADJUST_REASON_LABEL_EN, adjustDelta, type AdjustMode, type AdjustReason } from "@/lib/stock-adjust";

const n0 = (n: number) => n.toLocaleString("th-TH");
export type AdjustRow = { sku_id: string; code: string; erp: number | null; fg?: number | null };
export const WAREHOUSE_OPTIONS = [{ code: "WH-ONLINE", label: "คลังออนไลน์", label_en: "Online warehouse" }, { code: "WH-FG", label: "คลังสินค้าสำเร็จ", label_en: "Finished goods warehouse" }, { code: "WH-SHOPEE", label: "คลัง Shopee (ฝากขาย)", label_en: "Shopee warehouse (consigned)" }];

export async function postAdjust(body: Record<string, unknown>) {
  const r = await apiFetch("/api/online-stock/adjust", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? tr("ทำรายการไม่สำเร็จ", "Action failed"));
  return j;
}

export type AdjustApplyResult = { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
/** แจ้งผลปรับสต๊อก + ปุ่มย้อนกลับ (ใช้ร่วม: ป๊อปปรับสต๊อก · ช่องแก้สต็อกในลิ้นชัก SKU · แก้ในตารางแบบรายการ) */
export function notifyAdjustResult(toast: ReturnType<typeof useToast>, t: (th: string, en: string) => string, j: AdjustApplyResult, onDone: () => void) {
  if (j.batch) toast.undo(t(`ปรับสต๊อกแล้ว ${n0(j.applied)} รายการ${j.skipped.length ? ` · ข้าม ${j.skipped.length}` : ""}`, `Stock adjusted: ${n0(j.applied)} items${j.skipped.length ? ` · skipped ${j.skipped.length}` : ""}`), async () => {
    const u = await postAdjust({ action: "undo", batch: j.batch }) as { undone: number; skipped: { code: string; error: string }[] };
    if (u.skipped.length) toast.error(t(`ย้อนได้ ${u.undone} · ย้อนไม่ได้ ${u.skipped.length}: ${u.skipped.slice(0, 2).map((s) => `${s.code} ${s.error}`).join(" · ")}`, `Undone ${u.undone} · couldn't undo ${u.skipped.length}: ${u.skipped.slice(0, 2).map((s) => `${s.code} ${s.error}`).join(" · ")}`)); else toast.success(t("ย้อนกลับแล้ว", "Undone"));
    onDone();
  });
  else toast.error(t(`บันทึกไม่ได้: ${j.skipped.slice(0, 3).map((s) => `${s.code} ${s.error}`).join(" · ")}`, `Couldn't save: ${j.skipped.slice(0, 3).map((s) => `${s.code} ${s.error}`).join(" · ")}`));
}

/**
 * ของกลาง: ใช้ได้จากหน้าอื่น (เช่น ตัวช่วยลงสินค้า › เพิ่มสต๊อก) — defaultMode/defaultReason/defaultNote ตั้งค่าเริ่ม · source = ป้ายในประวัติการปรับ
 *   ผลลง ledger กลาง · แจ้งผลมุมจอมีปุ่มย้อน · ประวัติดูที่หน้าสต๊อกรวม › ปรับ/นำเข้า
 */
export function StockAdjustModal({ rows, onClose, onDone, defaultReason, defaultMode, defaultNote, source, defaultWarehouse }: { rows: AdjustRow[]; onClose: () => void; onDone: () => void; defaultReason?: AdjustReason; defaultMode?: AdjustMode; defaultNote?: string; source?: string; /** คลังเริ่มต้น (ค่าเริ่ม WH-ONLINE) เช่น WH-SHOPEE จากแท็บคลัง Shopee */ defaultWarehouse?: string }) {
  const toast = useToast();
  const t = useT();
  const [mode, setMode] = useState<AdjustMode>(defaultMode ?? (rows.length > 1 ? "set" : "add"));
  const [wh, setWh] = useState(defaultWarehouse ?? "WH-ONLINE");
  const [reason, setReason] = useState<AdjustReason | "">(defaultReason ?? "");
  const [note, setNote] = useState(defaultNote ?? "");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [allQty, setAllQty] = useState("");
  const [before, setBefore] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // ยอดเดิมของคลังที่เลือก (ถามเซิร์ฟเวอร์ — คลังสินค้าสำเร็จไม่ได้อยู่ในแถว)
  useEffect(() => {
    let off = false;
    void postAdjust({ action: "preview", lines: rows.map((r) => ({ sku_id: r.sku_id, warehouse: wh, mode: "add", qty: 1 })) })
      .then((j: { lines: { sku_id: string | null; before: number }[] }) => { if (!off) setBefore(Object.fromEntries(j.lines.filter((l) => l.sku_id).map((l) => [l.sku_id!, l.before]))); })
      .catch(() => { /* โชว์จากแถวแทน */ });
    return () => { off = true; };
  }, [rows, wh]);

  const lines = useMemo(() => rows.map((r) => {
    const b = before[r.sku_id] ?? (wh === "WH-ONLINE" ? r.erp ?? 0 : wh === "WH-FG" ? r.fg ?? 0 : 0);
    const raw = qty[r.sku_id] ?? "";
    const q = raw === "" ? NaN : Number(raw);
    const res = raw === "" ? null : adjustDelta(mode, q, b);
    return { r, b, raw, q, res };
  }), [rows, before, wh, qty, mode]);
  const ready = lines.filter((l) => l.res && !l.res.error && l.res.delta !== 0);
  const bad = lines.filter((l) => l.res?.error);

  const save = async () => {
    if (!reason) { setErr(t("เลือกเหตุผลก่อน", "Pick a reason first")); return; }
    if (!ready.length) { setErr(t("ยังไม่มีรายการที่เปลี่ยนยอด", "No rows change the stock yet")); return; }
    setBusy(true); setErr(null);
    try {
      const j = await postAdjust({ action: "apply", reason, note: note || null, source: source ?? (rows.length > 1 ? "bulk" : "manual"), lines: ready.map((l) => ({ sku_id: l.r.sku_id, warehouse: wh, mode, qty: l.q })) }) as AdjustApplyResult;
      notifyAdjustResult(toast, t, j, onDone);
      onDone(); onClose();
    } catch (e) { setErr(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={() => !busy && onClose()} size={rows.length > 1 ? "lg" : "md"} title={rows.length > 1 ? t(`ปรับสต๊อก ${n0(rows.length)} รายการ`, `Adjust stock: ${n0(rows.length)} items`) : t(`ปรับสต๊อก ${rows[0]?.code ?? ""}`, `Adjust stock ${rows[0]?.code ?? ""}`)}
      description={t("ลงประวัติทุกครั้ง · ย้อนกลับได้จากแจ้งผลมุมจอ หรือแท็บ ปรับ/นำเข้า › ประวัติ · ไม่ส่งอะไรขึ้นร้าน", "Always logged · undo from the corner notice or the Adjust/Import › History tab · nothing is sent to shops")}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        {err && <span className="mr-auto text-xs text-red-600">{err}</span>}
        <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy || !ready.length} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("บันทึก", "Save")} {ready.length ? t(`${n0(ready.length)} รายการ`, `${n0(ready.length)} items`) : ""}</button>
      </div>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {ADJUST_MODES.map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`h-9 rounded-lg border px-3 text-sm ${mode === m ? "border-blue-400 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              {m === "add" ? "+ " : m === "sub" ? "− " : ""}{t(ADJUST_MODE_LABEL[m], ADJUST_MODE_LABEL_EN[m])}
            </button>
          ))}
          <select value={wh} onChange={(e) => setWh(e.target.value)} className="ml-auto h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
            {WAREHOUSE_OPTIONS.map((w) => <option key={w.code} value={w.code}>{t(w.label, w.label_en)}</option>)}
          </select>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <select value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)} className={`h-9 rounded-lg border bg-white px-2 text-sm ${reason ? "border-slate-300" : "border-amber-400"}`}>
            <option value="">{t("เลือกเหตุผล…", "Pick a reason…")}</option>
            {ADJUST_REASONS.map((r) => <option key={r} value={r}>{t(ADJUST_REASON_LABEL[r], ADJUST_REASON_LABEL_EN[r])}</option>)}
          </select>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("หมายเหตุ (ไม่บังคับ)", "Note (optional)")} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" />
        </div>
        <div className="max-h-[50vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-1.5 text-left font-medium">SKU</th><th className="px-3 py-1.5 text-right font-medium">{t("มีอยู่", "On hand")}</th><th className="px-3 py-1.5 text-right font-medium">{mode === "set" ? t("ตั้งเป็น", "Set to") : t("จำนวน", "Qty")}</th><th className="px-3 py-1.5 text-right font-medium">{t("หลังปรับ", "After")}</th></tr></thead>
            <tbody>{lines.map(({ r, b, raw, res }) => (
              <tr key={r.sku_id} className="border-t border-slate-100">
                <td className="px-3 py-1.5 font-mono text-xs">{r.code}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{n0(b)}</td>
                <td className="px-3 py-1.5 text-right"><input type="number" min={0} inputMode="numeric" value={raw} onChange={(e) => setQty((p) => ({ ...p, [r.sku_id]: e.target.value }))}
                  className="h-8 w-24 rounded border border-slate-300 px-2 text-right text-sm" autoFocus={rows.length === 1} /></td>
                <td className="px-3 py-1.5 text-right text-xs">{!res ? <span className="text-slate-300">–</span> : res.error ? <span className="text-red-600">{res.error}</span> : <span className="tabular-nums">{n0(res.after)} <span className={res.delta > 0 ? "text-emerald-700" : res.delta < 0 ? "text-rose-600" : "text-slate-400"}>({res.delta > 0 ? "+" : ""}{n0(res.delta)})</span></span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {rows.length > 1 && (
          <div className="flex items-center justify-end gap-2 text-xs text-slate-600">
            {t("ใส่จำนวนเดียวกันทุกแถว", "Same qty for all rows")}
            <input type="number" min={0} value={allQty} onChange={(e) => setAllQty(e.target.value)} className="h-8 w-20 rounded border border-slate-300 px-2 text-right text-sm" />
            <button type="button" onClick={() => setQty(Object.fromEntries(rows.map((r) => [r.sku_id, allQty])))} className="h-8 rounded border border-slate-200 px-2 hover:bg-slate-50">{t("ใส่", "Apply")}</button>
          </div>
        )}
        {bad.length > 0 && <p className="text-xs text-red-600">{t(`${n0(bad.length)} แถวบันทึกไม่ได้ (ดูคอลัมน์หลังปรับ) — จะข้ามแถวนั้น`, `${n0(bad.length)} rows can't be saved (see the After column) — they will be skipped`)}</p>}
      </div>
    </ERPModal>
  );
}

export function StockTransferModal({ rows, onClose, onDone }: { rows: AdjustRow[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const t = useT();
  const usable = rows.filter((r) => (r.fg ?? 0) > 0);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(usable.map((r) => [r.sku_id, String(r.fg ?? 0)])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lines = usable.map((r) => ({ r, q: Math.floor(Number(qty[r.sku_id] ?? 0)) })).filter((l) => l.q > 0);

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const j = await postAdjust({ action: "transfer", from: "WH-FG", to: "WH-ONLINE", lines: lines.map((l) => ({ sku_id: l.r.sku_id, qty: l.q })) }) as { batch: string; moved: number; skipped: { sku_id: string; error: string }[] };
      const movedLines = lines.filter((l) => !j.skipped.some((s) => s.sku_id === l.r.sku_id));
      toast.undo(t(`โอนเข้าคลังออนไลน์ ${n0(j.moved)} รายการ${j.skipped.length ? ` · ข้าม ${j.skipped.length}` : ""}`, `Moved to online warehouse: ${n0(j.moved)} items${j.skipped.length ? ` · skipped ${j.skipped.length}` : ""}`), async () => {
        await postAdjust({ action: "transfer", from: "WH-ONLINE", to: "WH-FG", undo_of: j.batch, lines: movedLines.map((l) => ({ sku_id: l.r.sku_id, qty: l.q })) });
        toast.success(t("โอนกลับแล้ว", "Moved back")); onDone();
      });
      onDone(); onClose();
    } catch (e) { setErr(e instanceof Error ? e.message : t("โอนไม่สำเร็จ", "Transfer failed")); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={() => !busy && onClose()} size="md" title={t("โอนเข้าคลังออนไลน์", "Move to online warehouse")} description={t("จากคลังสินค้าสำเร็จ (WH-FG) → คลังออนไลน์ (WH-ONLINE) · ลงประวัติ · ย้อน = โอนกลับ", "From finished goods (WH-FG) → online warehouse (WH-ONLINE) · logged · undo = move back")}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        {err && <span className="mr-auto text-xs text-red-600">{err}</span>}
        <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy || !lines.length} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("โอน", "Move")} {lines.length ? t(`${n0(lines.length)} รายการ`, `${n0(lines.length)} items`) : ""}</button>
      </div>}>
      {usable.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("รายการที่เลือกไม่มีของในคลังสินค้าสำเร็จ", "The selected items have no finished goods stock")}</p> : (
        <div className="max-h-[55vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-1.5 text-left font-medium">SKU</th><th className="px-3 py-1.5 text-right font-medium">{t("คลังสินค้าสำเร็จ", "Finished goods")}</th><th className="px-3 py-1.5 text-right font-medium">{t("คลังออนไลน์", "Online")}</th><th className="px-3 py-1.5 text-right font-medium">{t("โอน", "Move")}</th></tr></thead>
            <tbody>{usable.map((r) => (
              <tr key={r.sku_id} className="border-t border-slate-100">
                <td className="px-3 py-1.5 font-mono text-xs">{r.code}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{n0(r.fg ?? 0)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{n0(r.erp ?? 0)}</td>
                <td className="px-3 py-1.5 text-right"><input type="number" min={0} max={r.fg ?? 0} value={qty[r.sku_id] ?? ""} onChange={(e) => setQty((p) => ({ ...p, [r.sku_id]: e.target.value }))} className="h-8 w-20 rounded border border-slate-300 px-2 text-right text-sm" /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </ERPModal>
  );
}
