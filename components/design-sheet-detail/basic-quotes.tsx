"use client";
/**
 * 💰 เสนอราคาแบบง่าย (โหมดง่าย ของใบงานออกแบบ · เจ้าของเลือก 2026-12-11 ข้อ 3)
 *   ตาราง "จำนวน · ราคา/ใบ · รวม" ต่อไซส์ → กด "บันทึกการเสนอราคา" = 1 ครั้ง (batch) → ปุ่มเดียว "พิมพ์ใบเสนอราคา"
 *   ข้อมูลชุดเดิม (design_sheet_quotes) ผ่าน API เดิม: POST/PATCH/DELETE /api/design-sheets/[id]/quotes/batch · PATCH/DELETE quotes/[qid]
 *   เก็บเฉพาะ "ราคาที่เสนอ" (offered_price) — ไม่แตะ/ไม่โชว์ต้นทุน (price) · โหมดเต็มยังเห็นครั้งนี้ครบเหมือนเดิม
 *   แก้ได้ (ราคา/จำนวน/สถานะ) · ลบได้ (ยืนยันก่อน) · สร้างแล้วย้อนกลับได้ในแจ้งผลมุมจอ · audit ที่ API
 *   ของกลาง: useToast · Icon · QUOTE_STATUS · useT
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { QUOTE_STATUS } from "@/lib/design-sheets-meta";
import type { DesignSheetQuote } from "@/app/api/design-sheets/[id]/quotes/route";

type Draft = { k: number; qty: string; price: string };
const DEFAULT_QTYS = [100, 300, 500];
const money = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("th-TH", { maximumFractionDigits: 2 }));
const numOrNull = (s: string) => { const v = Number(String(s).replace(/,/g, "")); return s.trim() !== "" && Number.isFinite(v) ? v : null; };

export function BasicQuotes({ sheetId, quotes, sizes, canEdit, onReload }: {
  sheetId: string; quotes: DesignSheetQuote[]; sizes: { key: string; label: string }[]; canEdit: boolean; onReload: () => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const sizeList = sizes.length ? sizes : [{ key: "", label: t("ทั่วไป", "General") }];
  const [size, setSize] = useState(sizeList[0].key);
  const [rows, setRows] = useState<Draft[]>(() => DEFAULT_QTYS.map((q, i) => ({ k: i, qty: String(q), price: "" })));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const labelOf = (code: string | null) => sizeList.find((s) => s.key === (code ?? ""))?.label ?? (code || t("ทั่วไป", "General"));

  // ครั้งที่เสนอ (ใหม่สุดก่อน)
  const batches = useMemo(() => {
    const m = new Map<number, DesignSheetQuote[]>();
    for (const q of quotes) { const b = q.batch ?? q.round; m.set(b, [...(m.get(b) ?? []), q]); }
    return [...m.entries()].sort((a, b) => b[0] - a[0]).map(([b, cells]) => ({
      batch: b, date: cells[0]?.quote_date ?? null, note: cells[0]?.note ?? null,
      status: cells.every((c) => c.status === cells[0].status) ? cells[0].status : "pending",
      cells: [...cells].sort((a, b2) => (a.parent_code ?? "").localeCompare(b2.parent_code ?? "") || (a.qty ?? 0) - (b2.qty ?? 0)),
    }));
  }, [quotes]);
  const latest = batches[0];
  const formOpen = canEdit && (showForm || !latest);

  const run = async (fn: () => Promise<Response>, okMsg?: string) => {
    setBusy(true);
    try {
      const res = await fn();
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
      if (okMsg) toast.success(okMsg);
      await onReload();
      return j as Record<string, unknown>;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); return null; }
    finally { setBusy(false); }
  };

  const create = async () => {
    const cells = rows.map((r) => ({ parent_code: size, qty: numOrNull(r.qty), offered_price: numOrNull(r.price) })).filter((c) => c.offered_price != null);
    if (!cells.length) { toast.error(t("ใส่ราคาต่อใบอย่างน้อย 1 แถว", "Enter a price per piece in at least one row")); return; }
    if (cells.some((c) => c.qty != null && c.qty <= 0)) { toast.error(t("จำนวนต้องมากกว่า 0", "Quantity must be more than 0")); return; }
    const j = await run(() => apiFetch(`/api/design-sheets/${sheetId}/quotes/batch`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cells, note: note.trim() || null }) }));
    if (!j) return;
    const b = Number(j.batch);
    setShowForm(false); setNote(""); setRows(DEFAULT_QTYS.map((q, i) => ({ k: i, qty: String(q), price: "" })));
    toast.undo(t(`บันทึกการเสนอราคาครั้งที่ ${b} แล้ว`, `Saved quote #${b}`), async () => {
      await run(() => apiFetch(`/api/design-sheets/${sheetId}/quotes/batch?batch=${b}`, { method: "DELETE" }), t("ย้อนกลับแล้ว", "Undone"));
    });
  };

  const patchCell = (q: DesignSheetQuote, body: Record<string, unknown>) =>
    run(() => apiFetch(`/api/design-sheets/${sheetId}/quotes/${q.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

  const delCell = async (q: DesignSheetQuote) => {
    const ok = await askConfirm({ title: t("ลบแถวนี้?", "Delete this row?"), message: t(`${labelOf(q.parent_code)} · ${q.qty ?? "—"} ใบ · ${money(q.offered_price)} บาท`, `${labelOf(q.parent_code)} · ${q.qty ?? "—"} pcs · ${money(q.offered_price)} THB`), variant: "danger", confirmText: t("ลบ", "Delete") });
    if (ok) await run(() => apiFetch(`/api/design-sheets/${sheetId}/quotes/${q.id}`, { method: "DELETE" }), t("ลบแล้ว", "Deleted"));
  };
  const delBatch = async (b: number) => {
    const ok = await askConfirm({ title: t(`ลบการเสนอราคาครั้งที่ ${b}?`, `Delete quote #${b}?`), message: t("ราคาทุกแถวของครั้งนี้จะถูกลบ", "Every row of this quote will be deleted"), variant: "danger", confirmText: t("ลบ", "Delete") });
    if (ok) await run(() => apiFetch(`/api/design-sheets/${sheetId}/quotes/batch?batch=${b}`, { method: "DELETE" }), t("ลบแล้ว", "Deleted"));
  };

  const inputCls = "h-9 w-full rounded-lg border border-slate-200 px-2 text-right text-sm tabular-nums outline-none focus:border-blue-400";

  return (
    <div className="space-y-3">
      {latest && (
        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-800">{t(`เสนอราคาล่าสุด (ครั้งที่ ${latest.batch})`, `Latest quote (#${latest.batch})`)}</h4>
            {latest.date && <span className="text-xs text-slate-400">{new Date(`${latest.date}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })}</span>}
            <span className="flex-1" />
            {canEdit ? (
              <select value={latest.status} disabled={busy} aria-label={t("ผลการเสนอราคา", "Quote result")}
                onChange={(e) => void run(() => apiFetch(`/api/design-sheets/${sheetId}/quotes/batch`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batch: latest.batch, status: e.target.value }) }), t("บันทึกผลแล้ว", "Result saved"))}
                className={`h-8 rounded-full border-0 px-2 text-xs font-medium ${QUOTE_STATUS[latest.status]?.cls ?? ""}`}>
                {Object.entries(QUOTE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            ) : <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${QUOTE_STATUS[latest.status]?.cls ?? ""}`}>{QUOTE_STATUS[latest.status]?.label ?? latest.status}</span>}
          </div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] text-slate-500">
              <th className="py-1 font-medium">{t("ไซส์", "Size")}</th><th className="py-1 text-right font-medium">{t("จำนวน", "Qty")}</th>
              <th className="py-1 text-right font-medium">{t("ราคา/ใบ", "Price/pc")}</th><th className="py-1 text-right font-medium">{t("รวม", "Total")}</th><th className="w-8" />
            </tr></thead>
            <tbody>
              {latest.cells.map((q) => (
                <tr key={q.id} className="border-t border-slate-100">
                  <td className="py-1.5 text-slate-700">{labelOf(q.parent_code)}</td>
                  <td className="py-1 text-right">
                    {canEdit ? <input key={`q${q.id}${q.qty}`} defaultValue={q.qty ?? ""} inputMode="numeric" aria-label={t("จำนวน", "Qty")} className={`${inputCls} ml-auto max-w-[90px]`}
                      onBlur={(e) => { const v = numOrNull(e.target.value); if (v !== q.qty && (v == null || v > 0)) void patchCell(q, { qty: v }); }} /> : <span className="tabular-nums">{q.qty?.toLocaleString("th-TH") ?? "—"}</span>}
                  </td>
                  <td className="py-1 text-right">
                    {canEdit ? <input key={`p${q.id}${q.offered_price}`} defaultValue={q.offered_price ?? ""} inputMode="decimal" aria-label={t("ราคา/ใบ", "Price/pc")} className={`${inputCls} ml-auto max-w-[100px]`}
                      onBlur={(e) => { const v = numOrNull(e.target.value); if (v !== q.offered_price && (v == null || v >= 0)) void patchCell(q, { offered_price: v }); }} /> : <span className="tabular-nums">{money(q.offered_price)}</span>}
                  </td>
                  <td className="py-1.5 text-right tabular-nums text-slate-700">{q.qty != null && q.offered_price != null ? money(q.qty * q.offered_price) : "—"}</td>
                  <td className="text-right">{canEdit && <button type="button" onClick={() => void delCell(q)} disabled={busy} title={t("ลบแถว", "Delete row")} aria-label={t("ลบแถว", "Delete row")} className="h-8 w-8 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {latest.note && <p className="mt-2 text-xs text-slate-500">{latest.note}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={`/print/design-sheet-quote/${sheetId}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"><Icon name="printer" /> {t("พิมพ์ใบเสนอราคา", "Print quotation")}</a>
            {canEdit && !showForm && <button type="button" onClick={() => setShowForm(true)} className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="plus" /> {t("เสนอราคาครั้งใหม่", "New quote")}</button>}
            <span className="flex-1" />
            {canEdit && <button type="button" onClick={() => void delBatch(latest.batch)} disabled={busy} className="h-9 rounded-lg px-2 text-xs text-slate-400 hover:bg-rose-50 hover:text-rose-600">{t("ลบครั้งนี้", "Delete this quote")}</button>}
          </div>
          {batches.length > 1 && <p className="mt-2 text-[11px] text-slate-400">{t(`มีการเสนอราคาก่อนหน้าอีก ${batches.length - 1} ครั้ง — ดูครบได้ในโหมดเต็ม`, `${batches.length - 1} earlier quotes — see them all in Full mode`)}</p>}
        </section>
      )}

      {formOpen && (
        <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-800">{latest ? t("เสนอราคาครั้งใหม่", "New quote") : t("เสนอราคา", "Quote")}</h4>
            {sizeList.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {sizeList.map((s) => (
                  <button key={s.key || "_"} type="button" onClick={() => setSize(s.key)} aria-pressed={size === s.key}
                    className={`h-7 rounded-full border px-2.5 text-xs ${size === s.key ? "border-blue-300 bg-white font-semibold text-blue-700" : "border-slate-200 bg-white text-slate-600"}`}>{s.label}</button>
                ))}
              </div>
            )}
          </div>
          <p className="mb-2 text-xs text-slate-500">{t("กรอกราคาต่อใบตามจำนวนที่ลูกค้าอาจสั่ง (แถวที่ไม่ใส่ราคาจะไม่บันทึก)", "Enter a price per piece for each quantity (rows without a price aren't saved)")}</p>
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2 text-[11px] text-slate-500"><span>{t("จำนวน (ใบ)", "Qty (pcs)")}</span><span>{t("ราคา/ใบ (บาท)", "Price/pc (THB)")}</span><span className="text-right">{t("รวม", "Total")}</span><span /></div>
            {rows.map((r, i) => {
              const q = numOrNull(r.qty), p = numOrNull(r.price);
              return (
                <div key={r.k} className="grid grid-cols-[1fr_1fr_1fr_2rem] items-center gap-2">
                  <input value={r.qty} inputMode="numeric" onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} aria-label={t("จำนวน", "Qty")} className={inputCls} />
                  <input value={r.price} inputMode="decimal" placeholder="0" onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} aria-label={t("ราคา/ใบ", "Price/pc")} className={inputCls} />
                  <span className="text-right text-sm tabular-nums text-slate-600">{q != null && p != null ? money(q * p) : "—"}</span>
                  <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} title={t("เอาแถวนี้ออก", "Remove row")} aria-label={t("เอาแถวนี้ออก", "Remove row")} className="h-8 w-8 rounded-md text-slate-400 hover:bg-white hover:text-rose-600"><Icon name="x" /></button>
                </div>
              );
            })}
          </div>
          <button type="button" onClick={() => setRows((x) => [...x, { k: Date.now(), qty: "", price: "" }])} className="mt-2 inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="plus" /> {t("เพิ่มจำนวน", "Add quantity")}</button>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("หมายเหตุ (ถ้ามี) เช่น ราคานี้ยังไม่รวมค่าส่ง", "Note (optional), e.g. shipping not included")}
            className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-blue-400" />
          <div className="mt-3 flex justify-end gap-2">
            {latest && <button type="button" onClick={() => setShowForm(false)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600">{t("ยกเลิก", "Cancel")}</button>}
            <button type="button" onClick={() => void create()} disabled={busy} className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกการเสนอราคา", "Save quote")}</button>
          </div>
        </section>
      )}

      {!latest && !canEdit && <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400">{t("ยังไม่มีการเสนอราคา", "No quotes yet")}</p>}
    </div>
  );
}
