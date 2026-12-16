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
import { parseImportFile } from "@/lib/import";
import { exportTable } from "@/lib/export";
import { parseImportRows, ADJUST_MODES, ADJUST_MODE_LABEL, ADJUST_REASONS, ADJUST_REASON_LABEL, type AdjustMode, type AdjustReason } from "@/lib/stock-adjust";
import type { AdjustBatch, AdjustPreviewLine } from "@/lib/stock-adjust-server";
import { postAdjust } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
type PRow = AdjustPreviewLine & Record<string, unknown> & { key: string; row: number; mode_text: string; status_text: string };
type BRow = AdjustBatch & Record<string, unknown> & { reason_text: string; when_text: string };
const TYPED = "ยืนยัน";

export function OnlineStockAdjustView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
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
      setBatches(((j.batches ?? []) as AdjustBatch[]).map((b) => ({ ...b, reason_text: ADJUST_REASON_LABEL[b.reason] ?? b.reason, when_text: when(b.at) })));
    } catch { setBatches([]); }
  }, []);
  useEffect(() => { void loadBatches(); }, [loadBatches]);

  const template = () => exportTable({
    format: "excel", filename: "แบบฟอร์มปรับสต๊อก", context: { entityType: "stock_adjust_template", mode: "visible", totalRows: 2 },
    columns: [{ key: "sku", header: "SKU", width: 18 }, { key: "wh", header: "คลัง", width: 14 }, { key: "qty", header: "จำนวน", width: 10 }, { key: "mode", header: "แบบ", width: 12 }],
    rows: [{ sku: "MGN377-01L", wh: "WH-ONLINE", qty: 20, mode: "ตั้งยอด" }, { sku: "WL32-11", wh: "WH-ONLINE", qty: 5, mode: "บวก" }],
  });

  const onFile = async (f: File) => {
    setBusy(true); setPreview(null); setFileName(f.name);
    try {
      const parsed = await parseImportFile(f);
      const lines = parseImportRows(parsed.rows, fallback);
      if (!lines.length) throw new Error("ไฟล์ไม่มีรายการ — ต้องมีคอลัมน์ SKU และ จำนวน");
      const ok = lines.filter((l) => !l.error);
      const j = await postAdjust({ action: "preview", lines: ok.map((l) => ({ code: l.code, warehouse: l.warehouse, mode: l.mode, qty: l.qty })) }) as { lines: AdjustPreviewLine[] };
      const out: PRow[] = [];
      let k = 0;
      for (const l of lines) {
        if (l.error) { out.push({ key: `e${l.row}`, row: l.row, i: -1, sku_id: null, code: l.code, warehouse: l.warehouse ?? "WH-ONLINE", before: 0, after: 0, delta: 0, error: l.error, mode_text: ADJUST_MODE_LABEL[l.mode], status_text: l.error }); continue; }
        const p = j.lines[k++];
        out.push({ ...p, key: `r${l.row}`, row: l.row, mode_text: `${ADJUST_MODE_LABEL[l.mode]} ${n0(l.qty)}`, status_text: p.error ?? (p.delta === 0 ? "ไม่เปลี่ยน" : p.delta > 0 ? `+${n0(p.delta)}` : n0(p.delta)) });
      }
      setPreview(out);
    } catch (e) { toast.error(e instanceof Error ? e.message : "อ่านไฟล์ไม่สำเร็จ"); setFileName(null); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const ready = useMemo(() => (preview ?? []).filter((p) => !p.error && p.delta !== 0 && p.sku_id), [preview]);
  const bad = (preview ?? []).filter((p) => p.error).length;
  const save = async () => {
    if (!reason) { toast.error("เลือกเหตุผลก่อน"); return; }
    setBusy(true);
    try {
      // ส่งเป็น "ตั้งยอด" ตามยอดหลังปรับที่ตรวจแล้ว (กันยอดเปลี่ยนระหว่างรอ)
      const j = await postAdjust({ action: "apply", reason, source: `import:${fileName ?? "file"}`.slice(0, 40), lines: ready.map((p) => ({ sku_id: p.sku_id, warehouse: p.warehouse, mode: "set", qty: p.after })) }) as { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
      if (j.batch) toast.undo(`นำเข้าแล้ว ${n0(j.applied)} รายการ${j.skipped.length ? ` · ข้าม ${j.skipped.length}` : ""}`, () => void undo(j.batch!));
      setPreview(null); setFileName(null); setAsk(false);
      await loadBatches(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  const undo = async (id: string) => {
    try {
      const u = await postAdjust({ action: "undo", batch: id }) as { undone: number; skipped: { code: string; error: string }[] };
      if (u.skipped.length) toast.error(`ย้อนได้ ${u.undone} · ย้อนไม่ได้ ${u.skipped.length}: ${u.skipped.slice(0, 2).map((s) => `${s.code} ${s.error}`).join(" · ")}`); else toast.success(`ย้อนกลับแล้ว ${n0(u.undone)} รายการ`);
      await loadBatches(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
  };

  const pCols: ColumnDef<PRow>[] = [
    { id: "row", accessorKey: "row", header: "แถว", size: 56 },
    { id: "code", accessorKey: "code", header: "SKU", size: 160, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code || "—"}</span> },
    { id: "warehouse", accessorKey: "warehouse", header: "คลัง", size: 100 },
    { id: "mode_text", accessorKey: "mode_text", header: "ในไฟล์", size: 110 },
    { id: "before", accessorKey: "before", header: "เดิม", size: 70, cell: ({ row }) => row.original.error ? "—" : <span className="tabular-nums">{n0(row.original.before)}</span> },
    { id: "after", accessorKey: "after", header: "ใหม่", size: 70, cell: ({ row }) => row.original.error ? "—" : <span className="tabular-nums font-medium">{n0(row.original.after)}</span> },
    { id: "status_text", accessorKey: "status_text", header: "ผล", size: 160, cell: ({ row }) => { const p = row.original; return <span className={`text-xs ${p.error ? "text-red-600" : p.delta > 0 ? "text-emerald-700" : p.delta < 0 ? "text-rose-600" : "text-slate-400"}`}>{p.status_text}</span>; } },
  ];
  const bCols: ColumnDef<BRow>[] = [
    { id: "when_text", accessorKey: "when_text", header: "เมื่อ", size: 120 },
    { id: "reason_text", accessorKey: "reason_text", header: "เหตุผล", size: 160, cell: ({ row }) => <span className="text-xs">{row.original.reason_text}{row.original.note ? <span className="text-slate-400"> · {row.original.note}</span> : null}</span> },
    { id: "source", accessorKey: "source", header: "จาก", size: 140, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.source.startsWith("import:") ? `นำเข้า ${row.original.source.slice(7)}` : row.original.source === "bulk" ? "ปรับหลายตัว" : row.original.source === "compare" ? "เทียบโปรแกรมเดิม" : row.original.source === "migration_opening" ? "หน้าย้ายระบบ (ยอดตั้งต้น)" : "ปรับทีละตัว"}</span> },
    { id: "lines", accessorKey: "lines", header: "รายการ", size: 70 },
    { id: "up", accessorKey: "up", header: "เพิ่ม/ลด", size: 100, cell: ({ row }) => <span className="text-xs tabular-nums"><span className="text-emerald-700">+{n0(row.original.up)}</span> / <span className="text-rose-600">−{n0(row.original.down)}</span></span> },
    { id: "by", accessorKey: "by", header: "ใคร", size: 160, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.by ?? "—"}{row.original.undone_at ? <span className="ml-1 rounded bg-amber-50 px-1.5 text-amber-800">ย้อนแล้ว</span> : null}</span> },
  ];
  const bActions: RowAction<BRow>[] = canAdjust ? [{ id: "undo", label: "ย้อนทั้งชุด", variant: "danger", showLabel: true, defaultPlacement: "inline", onClick: (b) => setUndoAsk(b), show: (b) => !b.undone_at && b.source !== "migration_opening" }] : [];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="mb-2 text-sm font-medium text-slate-800">นำเข้าจาก Excel (ตั้งยอดตั้งต้น / ปรับหลายตัว)</div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void template()} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">ดาวน์โหลดแบบฟอร์ม</button>
          <label className="text-xs text-slate-500">แถวที่ไม่ระบุแบบ =</label>
          <select value={fallback} onChange={(e) => setFallback(e.target.value as AdjustMode)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
            {ADJUST_MODES.map((m) => <option key={m} value={m}>{ADJUST_MODE_LABEL[m]}</option>)}
          </select>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
          <button type="button" disabled={busy || !canAdjust} onClick={() => fileRef.current?.click()} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "กำลังอ่าน…" : "เลือกไฟล์"}</button>
          {!canAdjust && <span className="text-xs text-amber-700">ต้องมีสิทธิ์ปรับสต๊อก</span>}
        </div>
        <p className="mt-1 text-[11px] text-slate-400">คอลัมน์: SKU · คลัง (ว่าง = คลังออนไลน์) · จำนวน · แบบ (ตั้งยอด / บวก / ลด) · ไม่ให้ยอดติดลบ · ยังไม่บันทึกจนกว่าจะกดยืนยัน</p>
      </div>

      {preview && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/30 p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{fileName}</span>
            <span className="text-slate-600">· บันทึกได้ {n0(ready.length)} รายการ{bad ? ` · ผิด ${n0(bad)} แถว (จะข้าม)` : ""}</span>
            <select value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)} className="ml-auto h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
              <option value="">เลือกเหตุผล…</option>
              {ADJUST_REASONS.map((r) => <option key={r} value={r}>{ADJUST_REASON_LABEL[r]}</option>)}
            </select>
            <button type="button" onClick={() => { setPreview(null); setFileName(null); }} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">ยกเลิก</button>
            <button type="button" disabled={busy || !ready.length || !reason} onClick={() => setAsk(true)} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">บันทึก {n0(ready.length)} รายการ</button>
          </div>
          <DataTable<PRow> data={preview} columns={pCols} emptyMessage="ไม่มีรายการ" searchPlaceholder="ค้น SKU" searchableKeys={["code", "status_text"]} tableId="stock-import-preview" pageSize={50}
            enableCards cardConfig={{ primary: "code", subtitle: "status_text", lines: ["warehouse", "mode_text"] }} />
        </div>
      )}

      <div>
        <div className="mb-2 text-sm font-medium text-slate-800">ประวัติการปรับสต๊อก</div>
        <DataTable<BRow> data={batches ?? []} columns={bCols} loading={!batches} rowActions={bActions} emptyMessage="ยังไม่มีการปรับสต๊อก" searchPlaceholder="ค้นเหตุผล / ใคร" searchableKeys={["reason_text", "by", "source"]}
          tableId="stock-adjust-batches" pageSize={20} enableCards cardConfig={{ primary: "reason_text", subtitle: "when_text", lines: ["by"] }} />
      </div>

      <ConfirmDialog open={ask} onClose={() => setAsk(false)} loading={busy} title={`บันทึกการปรับ ${n0(ready.length)} รายการ?`} requireTyped={ready.length > 50 ? TYPED : undefined}
        message={`ปรับยอดตามไฟล์ · เหตุผล: ${reason ? ADJUST_REASON_LABEL[reason] : "—"} · ย้อนทั้งชุดได้ภายหลัง`}
        confirmText="บันทึก" onConfirm={() => void save()} />
      <ConfirmDialog open={!!undoAsk} onClose={() => setUndoAsk(null)} variant="danger" title="ย้อนการปรับทั้งชุด?"
        message={undoAsk ? `${undoAsk.reason_text} · ${n0(undoAsk.lines)} รายการ (${undoAsk.when_text}) — ยอดจะกลับเป็นก่อนปรับ · รายการที่ของถูกใช้ไปแล้วจนย้อนไม่ได้จะแจ้งให้ทราบ` : ""}
        confirmText="ย้อนทั้งชุด" onConfirm={() => { const b = undoAsk!; setUndoAsk(null); void undo(b.id); }} />
    </div>
  );
}
