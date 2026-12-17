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
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { parseImportFile, type ParsedFile } from "@/lib/import";
import type { CompareRow, CompareSummary, CompareTool } from "@/lib/stock-compare-server";
import { postAdjust } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
const TOOLS: { key: CompareTool; label: string; brand: string }[] = [{ key: "zort", label: "Zort", brand: "Louis Montini" }, { key: "bigseller", label: "BigSeller", brand: "IG International" }];
type Row = CompareRow & Record<string, unknown> & { key: string; status_text: string };
type Filter = "diff" | "same" | "no_sku" | "all";
const guess = (headers: string[], re: RegExp) => headers.find((h) => re.test(h.trim())) ?? "";

export function OnlineStockCompareView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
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
      const p = await parseImportFile(f, { detectHeader: true });
      if (!p.rows.length) throw new Error(t("ไฟล์ไม่มีรายการ", "The file has no rows"));
      setParsed({ ...p, name: f.name });
      setCodeCol(guess(p.headers, /^(sku|seller ?sku|รหัส|รหัสสินค้า|รหัส sku|product ?code|code|merchant ?sku)$/i) || guess(p.headers, /sku|รหัส/i));
      setQtyCol(guess(p.headers, /^(พร้อมขาย|available|available ?stock|คงเหลือ|stock|qty|quantity|จำนวน|ยอด)$/i) || guess(p.headers, /พร้อมขาย|available|คงเหลือ|stock/i));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("อ่านไฟล์ไม่สำเร็จ", "Couldn't read the file")); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const run = async () => {
    if (!parsed || !codeCol || !qtyCol) { toast.error(t("เลือกคอลัมน์รหัสและยอดก่อน", "Pick the code and quantity columns first")); return; }
    setBusy(true);
    try {
      // ช่องยอดว่าง/ไม่ใช่ตัวเลข = ข้ามแถวนั้น (เดิมนับเป็น 0 → ขึ้น "ไม่ตรง" ผิด ๆ และกดใช้ยอดแล้วสต๊อกกลายเป็น 0)
      const all = parsed.rows.map((r) => { const raw = String(r[qtyCol] ?? "").replace(/,/g, "").trim(); return { code: String(r[codeCol] ?? "").trim(), qty: raw === "" ? NaN : Number(raw) }; }).filter((r) => r.code);
      const data = all.filter((r) => Number.isFinite(r.qty));
      if (!data.length) throw new Error(t("คอลัมน์ยอดว่างทุกแถว — เลือกคอลัมน์ยอดใหม่", "The quantity column is empty in every row — pick another column"));
      if (data.length < all.length) toast.info(t(`ข้าม ${n0(all.length - data.length)} แถวที่ช่องยอดว่างหรือไม่ใช่ตัวเลข`, `Skipped ${n0(all.length - data.length)} rows with an empty or non-numeric quantity`));
      const j = await postAdjust({ action: "compare", tool, rows: data, file: parsed.name }) as { rows: CompareRow[]; summary: CompareSummary };
      setRows(j.rows.map((r) => ({ ...r, key: r.code, status_text: r.status === "same" ? t("ตรง", "Match") : r.status === "diff" ? t(`ต่าง ${r.diff! > 0 ? "+" : ""}${n0(r.diff!)}`, `Diff ${r.diff! > 0 ? "+" : ""}${n0(r.diff!)}`) : t("ไม่พบ SKU ในระบบ", "SKU not in system") })));
      setSummary(j.summary); setLast((p) => ({ ...p, [tool]: j.summary })); setFilter(j.summary.diff ? "diff" : "all"); setResetKey((k) => k + 1);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เทียบไม่สำเร็จ", "Couldn't compare")); }
    finally { setBusy(false); }
  };

  const useExternal = async (rs: Row[]) => {
    const lines = rs.filter((r) => r.sku_id && r.status === "diff" && r.ext >= 0).map((r) => ({ sku_id: r.sku_id, warehouse: "WH-ONLINE", mode: "set", qty: Math.max(0, Math.floor(r.ext)) }));
    if (!lines.length) return;
    setBusy(true);
    try {
      const j = await postAdjust({ action: "apply", reason: "opening", note: `ยอดจาก ${TOOLS.find((o) => o.key === tool)?.label}`, source: "compare", lines }) as { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
      if (j.batch) toast.undo(t(`ตั้งยอดตามโปรแกรมเดิมแล้ว ${n0(j.applied)} รายการ`, `Set ${n0(j.applied)} items to the old program's stock`), async () => { await postAdjust({ action: "undo", batch: j.batch }); toast.success(t("ย้อนกลับแล้ว", "Undone")); onChanged(); });
      const done = new Set(lines.map((l) => l.sku_id));
      setRows((p) => (p ?? []).map((r) => r.sku_id && done.has(r.sku_id) ? { ...r, erp: r.ext, diff: 0, status: "same", status_text: t("ตรง (เพิ่งตั้งยอด)", "Match (just set)") } : r));
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); setUseAsk(null); }
  };

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.status === filter), [rows, filter]);
  const cols: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: t("รหัสในโปรแกรมเดิม", "Code in old program"), size: 170, cell: ({ row }) => <div><div className="font-mono text-xs">{row.original.code}</div>{row.original.sku_code && row.original.sku_code !== row.original.code && <div className="text-[11px] text-slate-400">→ {row.original.sku_code}</div>}</div> },
    { id: "erp", accessorKey: "erp", header: t("ในระบบ (คลังออนไลน์)", "System (online warehouse)"), size: 120, cell: ({ row }) => row.original.erp == null ? <span className="text-slate-300">–</span> : <span className="tabular-nums">{n0(row.original.erp)}</span> },
    { id: "ext", accessorKey: "ext", header: TOOLS.find((o) => o.key === tool)?.label ?? t("โปรแกรมเดิม", "Old program"), size: 100, cell: ({ row }) => <span className="tabular-nums">{n0(row.original.ext)}</span> },
    { id: "status_text", accessorKey: "status_text", header: t("ผล", "Result"), size: 150, cell: ({ row }) => { const r = row.original; return <span className={`rounded px-1.5 py-px text-[11px] ${r.status === "same" ? "bg-emerald-50 text-emerald-700" : r.status === "diff" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{r.status_text}</span>; } },
  ];
  const actions: RowAction<Row>[] = canAdjust ? [{ id: "use", label: t("ใช้ยอดนี้", "Use this stock"), showLabel: true, defaultPlacement: "inline", onClick: (r) => setUseAsk([r]), show: (r) => r.status === "diff" && !!r.sku_id }] : [];
  const bulk: BulkAction<Row>[] = canAdjust ? [{ label: t("ใช้ยอดโปรแกรมเดิมเป็นยอดตั้งต้น", "Use old program's stock as opening stock"), keepSelection: true, onClick: (rs) => { const x = rs.filter((r) => r.status === "diff" && r.sku_id); if (x.length) setUseAsk(x); } }] : [];
  const chip = (f: Filter, label: string, n: number) => (
    <button key={f} type="button" onClick={() => { setFilter(f); setResetKey((k) => k + 1); }} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label} {n0(n)}</button>
  );

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          {TOOLS.map((o) => (
            <button key={o.key} type="button" onClick={() => { setTool(o.key); setRows(null); setSummary(null); }} className={`rounded-lg border px-3 py-1.5 text-left text-sm ${tool === o.key ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <span className="font-medium">{o.label}</span> <span className="text-xs text-slate-500">· {o.brand}</span>
              {last[o.key] && <span className="block text-[11px] text-slate-400">{t(`เทียบล่าสุด ${when(last[o.key]!.at)} · ตรง ${last[o.key]!.pct_same}%`, `Last compared ${when(last[o.key]!.at)} · ${last[o.key]!.pct_same}% match`)}</span>}
            </button>
          ))}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="ml-auto h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("อัปโหลดไฟล์ Export จาก", "Upload export file from")} {TOOLS.find((o) => o.key === tool)?.label}</button>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">{t(`อ่านอย่างเดียว ไม่ส่งอะไรไปที่ ${TOOLS.find((o) => o.key === tool)?.label} · ไฟล์ต้องมีคอลัมน์รหัสสินค้า + ยอดพร้อมขาย`, `Read only — nothing is sent to ${TOOLS.find((o) => o.key === tool)?.label} · The file needs a product code column + an available stock column`)}{tool === "bigseller" && <> · {t("หรือใช้", "or use the old")} <Link href="/master/stock-sync" className="underline">{t("หน้าซิงค์สต๊อก BigSeller", "BigSeller stock sync page")}</Link>{t(" เดิม", "")}</>}</p>
        {parsed && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
            <span className="font-medium">{parsed.name}</span><span className="text-slate-500">({n0(parsed.rows.length)} {t("แถว", "rows")})</span>
            <label className="ml-2">{t("คอลัมน์รหัส", "Code column")}</label>
            <select value={codeCol} onChange={(e) => setCodeCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || t("เลือก…", "Choose…")}</option>)}</select>
            <label>{t("คอลัมน์ยอด", "Quantity column")}</label>
            <select value={qtyCol} onChange={(e) => setQtyCol(e.target.value)} className="h-8 rounded border border-slate-300 bg-white px-1">{["", ...parsed.headers].map((h) => <option key={h} value={h}>{h || t("เลือก…", "Choose…")}</option>)}</select>
            <button type="button" disabled={busy || !codeCol || !qtyCol} onClick={() => void run()} className="ml-auto h-8 rounded bg-slate-800 px-3 font-medium text-white disabled:opacity-50">{busy ? t("กำลังเทียบ…", "Comparing…") : t("เทียบยอด", "Compare")}</button>
          </div>
        )}
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[[t("ตรงกัน", "Match"), summary.same, `${summary.pct_same}%`], [t("ไม่ตรง", "Mismatch"), summary.diff, ""], [t("ไม่พบ SKU ในระบบ", "SKU not in system"), summary.no_sku, ""], [t("ทั้งหมดในไฟล์", "Total in file"), summary.total, ""]].map(([l, v, s]) => (
              <div key={String(l)} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-xl font-semibold tabular-nums text-slate-900">{n0(Number(v))} <span className="text-xs font-normal text-slate-400">{s}</span></div><div className="text-[11px] text-slate-500">{l}</div></div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">{chip("diff", t("ไม่ตรง", "Mismatch"), summary.diff)}{chip("same", t("ตรง", "Match"), summary.same)}{chip("no_sku", t("ไม่พบ SKU", "No SKU"), summary.no_sku)}{chip("all", t("ทั้งหมด", "All"), summary.total)}</div>
          <DataTable<Row> data={shown} columns={cols} rowActions={actions} bulkActions={bulk} selectable={canAdjust} selectionResetKey={resetKey} bulkUnit={t("รายการ", "items")} bulkRowLabel={(r) => r.code}
            emptyMessage={t("ไม่มีรายการในกลุ่มนี้", "No items in this group")} searchPlaceholder={t("ค้นรหัส", "Search code")} searchableKeys={["code", "sku_code"]} tableId="stock-compare" exportFilename={`stock-compare-${tool}`} exportEntityType="stock_compare" pageSize={50}
            enableCards cardConfig={{ primary: "code", subtitle: "status_text", metrics: ["erp", "ext"] }} />
          <p className="text-[11px] text-slate-400">{t("\"ไม่พบ SKU\" = รหัสในโปรแกรมเดิมยังไม่ได้จับคู่ — จับคู่ที่หน้าจับคู่รหัส SKU แล้วเทียบใหม่ · ใช้ยอดโปรแกรมเดิม = ตั้งยอดคลังออนไลน์ให้เท่ากัน (เหตุผล: ยอดตั้งต้น · ย้อนได้)", "\"No SKU\" = the old program's code isn't matched yet — match it on the SKU code matching page, then compare again · Use old program's stock = set the online warehouse stock to the same number (reason: opening stock · can be undone)")}</p>
        </>
      )}

      <ConfirmDialog open={!!useAsk} onClose={() => setUseAsk(null)} loading={busy} title={t(`ตั้งยอด ${n0(useAsk?.length ?? 0)} รายการตามโปรแกรมเดิม?`, `Set ${n0(useAsk?.length ?? 0)} items to the old program's stock?`)} requireTyped={(useAsk?.length ?? 0) > 50 ? t("ยืนยัน", "CONFIRM") : undefined}
        message={t("ตั้งยอดคลังออนไลน์ให้เท่ากับยอดในโปรแกรมเดิม (เหตุผล: ยอดตั้งต้น ย้ายระบบ) · ลงประวัติ · ย้อนทั้งชุดได้ · ไม่ส่งอะไรขึ้นร้าน", "Sets the online warehouse stock to match the old program (reason: opening stock, migration) · Logged in history · Undo the whole batch · Nothing is sent to the shops")}
        confirmText={t("ตั้งยอด", "Set stock")} onConfirm={() => void useExternal(useAsk ?? [])} />
    </div>
  );
}
