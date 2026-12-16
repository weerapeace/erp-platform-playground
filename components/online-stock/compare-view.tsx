"use client";
/**
 * แท็บ "เทียบโปรแกรมเดิม" หน้าสต๊อกรวม (เจ้าของเลือก 2026-12-03 ข้อ 4) — อ่านอย่างเดียว ไม่ต้องใช้รหัส/API key
 *   Louis Montini = Zort · IG International = BigSeller → อัปโหลดไฟล์ Export (เลือกคอลัมน์รหัส + ยอด) → เทียบกับคลังออนไลน์
 *   ไม่ตรง → "ใช้ยอดนี้เป็นยอดตั้งต้น" ทีละตัว/หลายตัว (ปรับสต๊อก เหตุผล = ยอดตั้งต้น · ย้อนได้)
 *   ของกลาง: DataTable · ConfirmDialog · useToast · parseImportFile · ข้อมูล /api/online-stock/adjust (compare) · หน้าซิงค์สต๊อก BigSeller เดิมยังใช้ได้
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { parseImportFile, type ParsedFile } from "@/lib/import";
import type { CompareRow, CompareSummary, CompareTool } from "@/lib/stock-compare-server";
import { postAdjust } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
const TOOLS: { key: CompareTool; label: string; brand: string }[] = [{ key: "zort", label: "Zort", brand: "Louis Montini" }, { key: "bigseller", label: "BigSeller", brand: "IG International" }];
type Row = CompareRow & Record<string, unknown> & { key: string; status_text: string };
type Filter = "diff" | "same" | "no_sku" | "all";
const guess = (headers: string[], re: RegExp) => headers.find((h) => re.test(h.trim())) ?? "";

export function OnlineStockCompareView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const canAdjust = can("stock.adjust");
  const fileRef = useRef<HTMLInputElement>(null);
  const [tool, setTool] = useState<CompareTool>("zort");
  const [parsed, setParsed] = useState<(ParsedFile & { name: string }) | null>(null);
  const [codeCol, setCodeCol] = useState(""); const [qtyCol, setQtyCol] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [summary, setSummary] = useState<CompareSummary | null>(null);
  const [last, setLast] = useState<Partial<Record<CompareTool, CompareSummary>>>({});
  const [filter, setFilter] = useState<Filter>("diff");
  const [busy, setBusy] = useState(false);
  const [useAsk, setUseAsk] = useState<Row[] | null>(null);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => { void apiFetch("/api/online-stock/adjust").then((r) => r.json()).then((j) => setLast(j.compare ?? {})).catch(() => {}); }, []);

  const onFile = async (f: File) => {
    setBusy(true); setRows(null); setSummary(null);
    try {
      const p = await parseImportFile(f);
      if (!p.rows.length) throw new Error("ไฟล์ไม่มีรายการ");
      setParsed({ ...p, name: f.name });
      setCodeCol(guess(p.headers, /^(sku|seller ?sku|รหัส|รหัสสินค้า|รหัส sku|product ?code|code|merchant ?sku)$/i) || guess(p.headers, /sku|รหัส/i));
      setQtyCol(guess(p.headers, /^(พร้อมขาย|available|available ?stock|คงเหลือ|stock|qty|quantity|จำนวน|ยอด)$/i) || guess(p.headers, /พร้อมขาย|available|คงเหลือ|stock/i));
    } catch (e) { toast.error(e instanceof Error ? e.message : "อ่านไฟล์ไม่สำเร็จ"); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const run = async () => {
    if (!parsed || !codeCol || !qtyCol) { toast.error("เลือกคอลัมน์รหัสและยอดก่อน"); return; }
    setBusy(true);
    try {
      // ช่องยอดว่าง/ไม่ใช่ตัวเลข = ข้ามแถวนั้น (เดิมนับเป็น 0 → ขึ้น "ไม่ตรง" ผิด ๆ และกดใช้ยอดแล้วสต๊อกกลายเป็น 0)
      const all = parsed.rows.map((r) => { const raw = String(r[qtyCol] ?? "").replace(/,/g, "").trim(); return { code: String(r[codeCol] ?? "").trim(), qty: raw === "" ? NaN : Number(raw) }; }).filter((r) => r.code);
      const data = all.filter((r) => Number.isFinite(r.qty));
      if (!data.length) throw new Error("คอลัมน์ยอดว่างทุกแถว — เลือกคอลัมน์ยอดใหม่");
      if (data.length < all.length) toast.info(`ข้าม ${n0(all.length - data.length)} แถวที่ช่องยอดว่างหรือไม่ใช่ตัวเลข`);
      const j = await postAdjust({ action: "compare", tool, rows: data, file: parsed.name }) as { rows: CompareRow[]; summary: CompareSummary };
      setRows(j.rows.map((r) => ({ ...r, key: r.code, status_text: r.status === "same" ? "ตรง" : r.status === "diff" ? `ต่าง ${r.diff! > 0 ? "+" : ""}${n0(r.diff!)}` : "ไม่พบ SKU ในระบบ" })));
      setSummary(j.summary); setLast((p) => ({ ...p, [tool]: j.summary })); setFilter(j.summary.diff ? "diff" : "all"); setResetKey((k) => k + 1);
    } catch (e) { toast.error(e instanceof Error ? e.message : "เทียบไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const useExternal = async (rs: Row[]) => {
    const lines = rs.filter((r) => r.sku_id && r.status === "diff" && r.ext >= 0).map((r) => ({ sku_id: r.sku_id, warehouse: "WH-ONLINE", mode: "set", qty: Math.max(0, Math.floor(r.ext)) }));
    if (!lines.length) return;
    setBusy(true);
    try {
      const j = await postAdjust({ action: "apply", reason: "opening", note: `ยอดจาก ${TOOLS.find((t) => t.key === tool)?.label}`, source: "compare", lines }) as { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
      if (j.batch) toast.undo(`ตั้งยอดตามโปรแกรมเดิมแล้ว ${n0(j.applied)} รายการ`, async () => { await postAdjust({ action: "undo", batch: j.batch }); toast.success("ย้อนกลับแล้ว"); onChanged(); });
      const done = new Set(lines.map((l) => l.sku_id));
      setRows((p) => (p ?? []).map((r) => r.sku_id && done.has(r.sku_id) ? { ...r, erp: r.ext, diff: 0, status: "same", status_text: "ตรง (เพิ่งตั้งยอด)" } : r));
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); setUseAsk(null); }
  };

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.status === filter), [rows, filter]);
  const cols: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: "รหัสในโปรแกรมเดิม", size: 170, cell: ({ row }) => <div><div className="font-mono text-xs">{row.original.code}</div>{row.original.sku_code && row.original.sku_code !== row.original.code && <div className="text-[11px] text-slate-400">→ {row.original.sku_code}</div>}</div> },
    { id: "erp", accessorKey: "erp", header: "ในระบบ (คลังออนไลน์)", size: 120, cell: ({ row }) => row.original.erp == null ? <span className="text-slate-300">–</span> : <span className="tabular-nums">{n0(row.original.erp)}</span> },
    { id: "ext", accessorKey: "ext", header: TOOLS.find((t) => t.key === tool)?.label ?? "โปรแกรมเดิม", size: 100, cell: ({ row }) => <span className="tabular-nums">{n0(row.original.ext)}</span> },
    { id: "status_text", accessorKey: "status_text", header: "ผล", size: 150, cell: ({ row }) => { const r = row.original; return <span className={`rounded px-1.5 py-px text-[11px] ${r.status === "same" ? "bg-emerald-50 text-emerald-700" : r.status === "diff" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{r.status_text}</span>; } },
  ];
  const actions: RowAction<Row>[] = canAdjust ? [{ id: "use", label: "ใช้ยอดนี้", showLabel: true, defaultPlacement: "inline", onClick: (r) => setUseAsk([r]), show: (r) => r.status === "diff" && !!r.sku_id }] : [];
  const bulk: BulkAction<Row>[] = canAdjust ? [{ label: "ใช้ยอดโปรแกรมเดิมเป็นยอดตั้งต้น", keepSelection: true, onClick: (rs) => { const x = rs.filter((r) => r.status === "diff" && r.sku_id); if (x.length) setUseAsk(x); } }] : [];
  const chip = (f: Filter, label: string, n: number) => (
    <button key={f} type="button" onClick={() => { setFilter(f); setResetKey((k) => k + 1); }} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label} {n0(n)}</button>
  );

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          {TOOLS.map((t) => (
            <button key={t.key} type="button" onClick={() => { setTool(t.key); setRows(null); setSummary(null); }} className={`rounded-lg border px-3 py-1.5 text-left text-sm ${tool === t.key ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <span className="font-medium">{t.label}</span> <span className="text-xs text-slate-500">· {t.brand}</span>
              {last[t.key] && <span className="block text-[11px] text-slate-400">เทียบล่าสุด {when(last[t.key]!.at)} · ตรง {last[t.key]!.pct_same}%</span>}
            </button>
          ))}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="ml-auto h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">อัปโหลดไฟล์ Export จาก {TOOLS.find((t) => t.key === tool)?.label}</button>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">อ่านอย่างเดียว ไม่ส่งอะไรไปที่ {TOOLS.find((t) => t.key === tool)?.label} · ไฟล์ต้องมีคอลัมน์รหัสสินค้า + ยอดพร้อมขาย{tool === "bigseller" && <> · หรือใช้ <Link href="/master/stock-sync" className="underline">หน้าซิงค์สต๊อก BigSeller</Link> เดิม</>}</p>
        {parsed && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
            <span className="font-medium">{parsed.name}</span><span className="text-slate-500">({n0(parsed.rows.length)} แถว)</span>
            <label className="ml-2">คอลัมน์รหัส</label>
            <select value={codeCol} onChange={(e) => setCodeCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || "เลือก…"}</option>)}</select>
            <label>คอลัมน์ยอด</label>
            <select value={qtyCol} onChange={(e) => setQtyCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || "เลือก…"}</option>)}</select>
            <button type="button" disabled={busy || !codeCol || !qtyCol} onClick={() => void run()} className="ml-auto h-8 rounded bg-slate-800 px-3 font-medium text-white disabled:opacity-50">{busy ? "กำลังเทียบ…" : "เทียบยอด"}</button>
          </div>
        )}
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["ตรงกัน", summary.same, `${summary.pct_same}%`], ["ไม่ตรง", summary.diff, ""], ["ไม่พบ SKU ในระบบ", summary.no_sku, ""], ["ทั้งหมดในไฟล์", summary.total, ""]].map(([l, v, s]) => (
              <div key={String(l)} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-xl font-semibold tabular-nums text-slate-900">{n0(Number(v))} <span className="text-xs font-normal text-slate-400">{s}</span></div><div className="text-[11px] text-slate-500">{l}</div></div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">{chip("diff", "ไม่ตรง", summary.diff)}{chip("same", "ตรง", summary.same)}{chip("no_sku", "ไม่พบ SKU", summary.no_sku)}{chip("all", "ทั้งหมด", summary.total)}</div>
          <DataTable<Row> data={shown} columns={cols} rowActions={actions} bulkActions={bulk} selectable={canAdjust} selectionResetKey={resetKey} bulkUnit="รายการ" bulkRowLabel={(r) => r.code}
            emptyMessage="ไม่มีรายการในกลุ่มนี้" searchPlaceholder="ค้นรหัส" searchableKeys={["code", "sku_code"]} tableId="stock-compare" exportFilename={`stock-compare-${tool}`} exportEntityType="stock_compare" pageSize={50}
            enableCards cardConfig={{ primary: "code", subtitle: "status_text", metrics: ["erp", "ext"] }} />
          <p className="text-[11px] text-slate-400">&quot;ไม่พบ SKU&quot; = รหัสในโปรแกรมเดิมยังไม่ได้จับคู่ — จับคู่ที่หน้าจับคู่รหัส SKU แล้วเทียบใหม่ · ใช้ยอดโปรแกรมเดิม = ตั้งยอดคลังออนไลน์ให้เท่ากัน (เหตุผล: ยอดตั้งต้น · ย้อนได้)</p>
        </>
      )}

      <ConfirmDialog open={!!useAsk} onClose={() => setUseAsk(null)} loading={busy} title={`ตั้งยอด ${n0(useAsk?.length ?? 0)} รายการตามโปรแกรมเดิม?`} requireTyped={(useAsk?.length ?? 0) > 50 ? "ยืนยัน" : undefined}
        message="ตั้งยอดคลังออนไลน์ให้เท่ากับยอดในโปรแกรมเดิม (เหตุผล: ยอดตั้งต้น ย้ายระบบ) · ลงประวัติ · ย้อนทั้งชุดได้ · ไม่ส่งอะไรขึ้นร้าน"
        confirmText="ตั้งยอด" onConfirm={() => void useExternal(useAsk ?? [])} />
    </div>
  );
}
