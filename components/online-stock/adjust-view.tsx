"use client";
/**
 * แท็บ "ปรับ/นำเข้า" หน้าสต๊อกรวม (เจ้าของเลือก 2026-12-03 ข้อ 2, 3)
 *   นำเข้า Excel/CSV: ดาวน์โหลดแบบฟอร์ม → กรอก SKU · คลัง · จำนวน · แบบ → อัปโหลด → ตรวจก่อนบันทึก (แถวผิด/ไม่พบ SKU/ติดลบ)
 *   → เลือกเหตุผล → บันทึก (เกิน 50 แถวต้องพิมพ์ยืนยัน) → แจ้งผลมีปุ่มย้อน · ประวัติการปรับทุกชุด ย้อนทั้งชุดได้
 *   ของกลาง: DataTable · ConfirmDialog · useToast · parseImportFile (lib/import) · exportTable (lib/export) · กติกา lib/stock-adjust
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type RowAction } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { parseImportFile } from "@/lib/import";
import { exportTable } from "@/lib/export";
import { parseImportRows, ADJUST_MODES, ADJUST_MODE_LABEL, ADJUST_MODE_LABEL_EN, ADJUST_REASONS, ADJUST_REASON_LABEL, ADJUST_REASON_LABEL_EN, type AdjustMode, type AdjustReason } from "@/lib/stock-adjust";
import type { AdjustBatch, AdjustPreviewLine } from "@/lib/stock-adjust-server";
import { postAdjust } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
type PRow = AdjustPreviewLine & Record<string, unknown> & { key: string; row: number; mode_text: string; status_text: string };
type BRow = AdjustBatch & Record<string, unknown> & { reason_text: string; when_text: string };
const TYPED = () => tr("ยืนยัน", "CONFIRM");

export function OnlineStockAdjustView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
  const canAdjust = can("stock.adjust");
  const fileRef = useRef<HTMLInputElement>(null);
  const [fallback, setFallback] = useState<AdjustMode>("set");
  const [reason, setReason] = useState<AdjustReason | "">("opening");
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<PRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [batches, setBatches] = useState<BRow[] | null>(null);
  const [undoAsk, setUndoAsk] = useState<BRow | null>(null);

  const loadBatches = useCallback(async () => {
    try {
      const r = await apiFetch("/api/online-stock/adjust");
      const j = await r.json();
      setBatches(((j.batches ?? []) as AdjustBatch[]).map((b) => ({ ...b, reason_text: t(ADJUST_REASON_LABEL[b.reason] ?? b.reason, ADJUST_REASON_LABEL_EN[b.reason] ?? b.reason), when_text: when(b.at) })));
    } catch { setBatches([]); }
  }, [t]);
  useEffect(() => { void loadBatches(); }, [loadBatches]);

  const template = () => exportTable({
    format: "excel", filename: t("แบบฟอร์มปรับสต๊อก", "stock-adjust-template"), context: { entityType: "stock_adjust_template", mode: "visible", totalRows: 2 },
    columns: [{ key: "sku", header: "SKU", width: 18 }, { key: "wh", header: t("คลัง", "Warehouse"), width: 14 }, { key: "qty", header: t("จำนวน", "Qty"), width: 10 }, { key: "mode", header: t("แบบ", "Mode"), width: 12 }],
    rows: [{ sku: "MGN377-01L", wh: "WH-ONLINE", qty: 20, mode: t("ตั้งยอด", "set") }, { sku: "WL32-11", wh: "WH-ONLINE", qty: 5, mode: t("บวก", "add") }],
  });

  const onFile = async (f: File) => {
    setBusy(true); setPreview(null); setFileName(f.name);
    try {
      const parsed = await parseImportFile(f);
      const lines = parseImportRows(parsed.rows, fallback);
      if (!lines.length) throw new Error(t("ไฟล์ไม่มีรายการ — ต้องมีคอลัมน์ SKU และ จำนวน", "The file has no rows — it needs SKU and Qty columns"));
      const ok = lines.filter((l) => !l.error);
      const j = await postAdjust({ action: "preview", lines: ok.map((l) => ({ code: l.code, warehouse: l.warehouse, mode: l.mode, qty: l.qty })) }) as { lines: AdjustPreviewLine[] };
      const out: PRow[] = [];
      let k = 0;
      for (const l of lines) {
        if (l.error) { out.push({ key: `e${l.row}`, row: l.row, i: -1, sku_id: null, code: l.code, warehouse: l.warehouse ?? "WH-ONLINE", before: 0, after: 0, delta: 0, error: l.error, mode_text: t(ADJUST_MODE_LABEL[l.mode], ADJUST_MODE_LABEL_EN[l.mode]), status_text: l.error }); continue; }
        const p = j.lines[k++];
        out.push({ ...p, key: `r${l.row}`, row: l.row, mode_text: `${t(ADJUST_MODE_LABEL[l.mode], ADJUST_MODE_LABEL_EN[l.mode])} ${n0(l.qty)}`, status_text: p.error ?? (p.delta === 0 ? t("ไม่เปลี่ยน", "No change") : p.delta > 0 ? `+${n0(p.delta)}` : n0(p.delta)) });
      }
      setPreview(out);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("อ่านไฟล์ไม่สำเร็จ", "Couldn't read the file")); setFileName(null); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const ready = useMemo(() => (preview ?? []).filter((p) => !p.error && p.delta !== 0 && p.sku_id), [preview]);
  const bad = (preview ?? []).filter((p) => p.error).length;
  const save = async () => {
    if (!reason) { toast.error(t("เลือกเหตุผลก่อน", "Pick a reason first")); return; }
    setBusy(true);
    try {
      // ส่งเป็น "ตั้งยอด" ตามยอดหลังปรับที่ตรวจแล้ว (กันยอดเปลี่ยนระหว่างรอ)
      const j = await postAdjust({ action: "apply", reason, source: `import:${fileName ?? "file"}`.slice(0, 40), lines: ready.map((p) => ({ sku_id: p.sku_id, warehouse: p.warehouse, mode: "set", qty: p.after })) }) as { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
      if (j.batch) toast.undo(t(`นำเข้าแล้ว ${n0(j.applied)} รายการ${j.skipped.length ? ` · ข้าม ${j.skipped.length}` : ""}`, `Imported ${n0(j.applied)} items${j.skipped.length ? ` · skipped ${j.skipped.length}` : ""}`), () => void undo(j.batch!));
      setPreview(null); setFileName(null); setAsk(false);
      await loadBatches(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };
  const undo = async (id: string) => {
    try {
      const u = await postAdjust({ action: "undo", batch: id }) as { undone: number; skipped: { code: string; error: string }[] };
      if (u.skipped.length) toast.error(t(`ย้อนได้ ${u.undone} · ย้อนไม่ได้ ${u.skipped.length}: ${u.skipped.slice(0, 2).map((s) => `${s.code} ${s.error}`).join(" · ")}`, `Undone ${u.undone} · couldn't undo ${u.skipped.length}: ${u.skipped.slice(0, 2).map((s) => `${s.code} ${s.error}`).join(" · ")}`)); else toast.success(t(`ย้อนกลับแล้ว ${n0(u.undone)} รายการ`, `Undone ${n0(u.undone)} items`));
      await loadBatches(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Couldn't undo")); }
  };

  const pCols: ColumnDef<PRow>[] = [
    { id: "row", accessorKey: "row", header: t("แถว", "Row"), size: 56 },
    { id: "code", accessorKey: "code", header: "SKU", size: 160, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code || "—"}</span> },
    { id: "warehouse", accessorKey: "warehouse", header: t("คลัง", "Warehouse"), size: 100 },
    { id: "mode_text", accessorKey: "mode_text", header: t("ในไฟล์", "In file"), size: 110 },
    { id: "before", accessorKey: "before", header: t("เดิม", "Before"), size: 70, cell: ({ row }) => row.original.error ? "—" : <span className="tabular-nums">{n0(row.original.before)}</span> },
    { id: "after", accessorKey: "after", header: t("ใหม่", "After"), size: 70, cell: ({ row }) => row.original.error ? "—" : <span className="tabular-nums font-medium">{n0(row.original.after)}</span> },
    { id: "status_text", accessorKey: "status_text", header: t("ผล", "Result"), size: 160, cell: ({ row }) => { const p = row.original; return <span className={`text-xs ${p.error ? "text-red-600" : p.delta > 0 ? "text-emerald-700" : p.delta < 0 ? "text-rose-600" : "text-slate-400"}`}>{p.status_text}</span>; } },
  ];
  const bCols: ColumnDef<BRow>[] = [
    { id: "when_text", accessorKey: "when_text", header: t("เมื่อ", "When"), size: 120 },
    { id: "reason_text", accessorKey: "reason_text", header: t("เหตุผล", "Reason"), size: 160, cell: ({ row }) => <span className="text-xs">{row.original.reason_text}{row.original.note ? <span className="text-slate-400"> · {row.original.note}</span> : null}</span> },
    { id: "source", accessorKey: "source", header: t("จาก", "Source"), size: 140, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.source.startsWith("import:") ? t(`นำเข้า ${row.original.source.slice(7)}`, `Import ${row.original.source.slice(7)}`) : row.original.source === "bulk" ? t("ปรับหลายตัว", "Bulk adjust") : row.original.source === "compare" ? t("เทียบโปรแกรมเดิม", "Old program compare") : row.original.source === "migration_opening" ? t("หน้าย้ายระบบ (ยอดตั้งต้น)", "Migration page (opening stock)") : t("ปรับทีละตัว", "Single adjust")}</span> },
    { id: "lines", accessorKey: "lines", header: t("รายการ", "Items"), size: 70 },
    { id: "up", accessorKey: "up", header: t("เพิ่ม/ลด", "In/out"), size: 100, cell: ({ row }) => <span className="text-xs tabular-nums"><span className="text-emerald-700">+{n0(row.original.up)}</span> / <span className="text-rose-600">−{n0(row.original.down)}</span></span> },
    { id: "by", accessorKey: "by", header: t("ใคร", "Who"), size: 160, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.by ?? "—"}{row.original.undone_at ? <span className="ml-1 rounded bg-amber-50 px-1.5 text-amber-800">{t("ย้อนแล้ว", "Undone")}</span> : null}</span> },
  ];
  const bActions: RowAction<BRow>[] = canAdjust ? [{ id: "undo", label: t("ย้อนทั้งชุด", "Undo batch"), variant: "danger", showLabel: true, defaultPlacement: "inline", onClick: (b) => setUndoAsk(b), show: (b) => !b.undone_at && b.source !== "migration_opening" }] : [];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="mb-2 text-sm font-medium text-slate-800">{t("นำเข้าจาก Excel (ตั้งยอดตั้งต้น / ปรับหลายตัว)", "Import from Excel (opening stock / bulk adjust)")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void template()} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("ดาวน์โหลดแบบฟอร์ม", "Download template")}</button>
          <label className="text-xs text-slate-500">{t("แถวที่ไม่ระบุแบบ =", "Rows without a mode =")}</label>
          <select value={fallback} onChange={(e) => setFallback(e.target.value as AdjustMode)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
            {ADJUST_MODES.map((m) => <option key={m} value={m}>{t(ADJUST_MODE_LABEL[m], ADJUST_MODE_LABEL_EN[m])}</option>)}
          </select>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
          <button type="button" disabled={busy || !canAdjust} onClick={() => fileRef.current?.click()} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? t("กำลังอ่าน…", "Reading…") : t("เลือกไฟล์", "Choose file")}</button>
          {!canAdjust && <span className="text-xs text-amber-700">{t("ต้องมีสิทธิ์ปรับสต๊อก", "Needs stock adjust permission")}</span>}
        </div>
        <p className="mt-1 text-[11px] text-slate-400">{t("คอลัมน์: SKU · คลัง (ว่าง = คลังออนไลน์) · จำนวน · แบบ (ตั้งยอด / บวก / ลด) · ไม่ให้ยอดติดลบ · ยังไม่บันทึกจนกว่าจะกดยืนยัน", "Columns: SKU · Warehouse (blank = online warehouse) · Qty · Mode (set / add / sub) · Stock can't go negative · Nothing is saved until you confirm")}</p>
      </div>

      {preview && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/30 p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{fileName}</span>
            <span className="text-slate-600">{t(`· บันทึกได้ ${n0(ready.length)} รายการ${bad ? ` · ผิด ${n0(bad)} แถว (จะข้าม)` : ""}`, `· ${n0(ready.length)} items ready${bad ? ` · ${n0(bad)} bad rows (will be skipped)` : ""}`)}</span>
            <select value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)} className="ml-auto h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
              <option value="">{t("เลือกเหตุผล…", "Choose reason…")}</option>
              {ADJUST_REASONS.map((r) => <option key={r} value={r}>{t(ADJUST_REASON_LABEL[r], ADJUST_REASON_LABEL_EN[r])}</option>)}
            </select>
            <button type="button" onClick={() => { setPreview(null); setFileName(null); }} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={busy || !ready.length || !reason} onClick={() => setAsk(true)} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t(`บันทึก ${n0(ready.length)} รายการ`, `Save ${n0(ready.length)} items`)}</button>
          </div>
          <DataTable<PRow> data={preview} columns={pCols} emptyMessage={t("ไม่มีรายการ", "No items")} searchPlaceholder={t("ค้น SKU", "Search SKU")} searchableKeys={["code", "status_text"]} tableId="stock-import-preview" pageSize={50}
            enableCards cardConfig={{ primary: "code", subtitle: "status_text", lines: ["warehouse", "mode_text"] }} />
        </div>
      )}

      <div>
        <div className="mb-2 text-sm font-medium text-slate-800">{t("ประวัติการปรับสต๊อก", "Stock adjustment history")}</div>
        <DataTable<BRow> data={batches ?? []} columns={bCols} loading={!batches} rowActions={bActions} emptyMessage={t("ยังไม่มีการปรับสต๊อก", "No stock adjustments yet")} searchPlaceholder={t("ค้นเหตุผล / ใคร", "Search reason / who")} searchableKeys={["reason_text", "by", "source"]}
          tableId="stock-adjust-batches" pageSize={20} enableCards cardConfig={{ primary: "reason_text", subtitle: "when_text", lines: ["by"] }} />
      </div>

      <ConfirmDialog open={ask} onClose={() => setAsk(false)} loading={busy} title={t(`บันทึกการปรับ ${n0(ready.length)} รายการ?`, `Save ${n0(ready.length)} adjustments?`)} requireTyped={ready.length > 50 ? TYPED() : undefined}
        message={t(`ปรับยอดตามไฟล์ · เหตุผล: ${reason ? ADJUST_REASON_LABEL[reason] : "—"} · ย้อนทั้งชุดได้ภายหลัง`, `Adjust stock per the file · Reason: ${reason ? ADJUST_REASON_LABEL_EN[reason] : "—"} · You can undo the whole batch later`)}
        confirmText={t("บันทึก", "Save")} onConfirm={() => void save()} />
      <ConfirmDialog open={!!undoAsk} onClose={() => setUndoAsk(null)} variant="danger" title={t("ย้อนการปรับทั้งชุด?", "Undo the whole adjustment batch?")}
        message={undoAsk ? t(`${undoAsk.reason_text} · ${n0(undoAsk.lines)} รายการ (${undoAsk.when_text}) — ยอดจะกลับเป็นก่อนปรับ · รายการที่ของถูกใช้ไปแล้วจนย้อนไม่ได้จะแจ้งให้ทราบ`, `${undoAsk.reason_text} · ${n0(undoAsk.lines)} items (${undoAsk.when_text}) — stock goes back to before the adjustment · items already used up that can't be undone will be reported`) : ""}
        confirmText={t("ย้อนทั้งชุด", "Undo batch")} onConfirm={() => { const b = undoAsk!; setUndoAsk(null); void undo(b.id); }} />
    </div>
  );
}
