"use client";
/**
 * ผลจับคู่อัตโนมัติ (แท็บ "ผลจับคู่อัตโนมัติ" หน้า /master/sku-match · เจ้าของเลือก 2026-12-02 ข้อ 1-6)
 *   ดูทุกแถวของชุด: ร้าน · รหัสบนร้าน · ชื่อตัวเลือก · SKU ที่จับคู่ (ใหม่/เดิม) · เหตุผล · สถานะปัจจุบัน · รูปบนร้านคู่กับรูป SKU (ชี้ดูรูปใหญ่)
 *   ขายอยู่ไหม (2026-12-02): สถานะรายการบนร้าน · สต็อกบนร้าน · ขายล่าสุด/ยอด 1 ปี · กรอง "ไม่ได้ขาย" · ปุ่ม "ไม่ต้องจับคู่" (ย้อนได้)
 *   รายตัว/หลายแถว: ตรวจแล้ว · แก้ SKU ใหม่ (ฟอร์ม SKU กลาง) · เปลี่ยน SKU (ป๊อปจับคู่กลาง) · ย้อน · ทำกลับ
 *   ของกลาง: DataTable (การ์ดบนมือถือ + Excel) · SkuMatchDialog · SkuFormModal · HoverImage · ConfirmDialog · useToast (ย้อนกลับ)
 *   ข้อมูล /api/sku-match/auto?detail=1 · เขียนผ่าน POST review / undo_rows / redo_rows · เปลี่ยน SKU บันทึกผ่าน /api/online-stock/match
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { SkuMatchDialog } from "@/components/sku-matcher";
import { SkuFormModal } from "@/components/sku-form-modal";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { postAuto, undoAutoBatch } from "@/components/sku-matcher/auto-match";
import type { BatchDetail, DetailRow } from "@/lib/sku-auto-match-server";

const n0 = (n: number) => n.toLocaleString("th-TH");
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
type Filter = "all" | "new" | "old" | "todo" | "ok" | "notsell" | "ignored" | "changed" | "undone" | "skipped";
type Row = DetailRow & { sku_text: string; state_text: string; kind_text: string; sale_text: string };
const LISTING_STATE_LABEL: Record<string, string> = { open: "เปิดขาย", closed: "ปิดขาย", unknown: "ร้านไม่บอกสถานะ" };

export function AutoMatchResultsView({ initialBatch }: { initialBatch?: string | null }) {
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can("products.platforms.edit");
  const [batchId, setBatchId] = useState<string | null>(initialBatch ?? null);
  const [d, setD] = useState<BatchDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [shop, setShop] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [editSku, setEditSku] = useState<string | null>(null);
  const [changeFor, setChangeFor] = useState<Row | null>(null);
  const [undoAsk, setUndoAsk] = useState<Row[] | null>(null);
  const [undoAllAsk, setUndoAllAsk] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const r = await apiFetch(`/api/sku-match/auto?detail=1${batchId ? `&batch=${encodeURIComponent(batchId)}` : ""}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setD(j as BatchDetail);
      if (!batchId && j.batch?.id) setBatchId(j.batch.id);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, [batchId]);
  useEffect(() => { void load(); }, [load]);
  const pickBatch = (id: string) => {
    setBatchId(id); setResetKey((k) => k + 1);
    try { const u = new URL(window.location.href); u.searchParams.set("batch", id); window.history.replaceState(null, "", u.toString()); } catch { /* ไม่เป็นไร */ }
  };

  const rows: Row[] = useMemo(() => (d?.rows ?? []).map((r) => ({
    ...r,
    sku_text: `${r.batch_sku_code ?? ""} ${r.sku_name ?? ""}`,
    kind_text: r.action === "ignore" ? "ไม่ต้องจับคู่" : r.action === "new_color" ? "สีใหม่" : r.is_new ? "SKU ใหม่" : "SKU เดิม",
    state_text: r.status === "ignored" ? "ไม่ต้องจับคู่" : r.status === "undone" ? "ย้อนแล้ว" : r.status === "changed" ? `เปลี่ยนเป็น ${r.current_sku_code ?? "SKU อื่น"}` : r.ok_by ? "ตรวจแล้ว" : "ยังไม่ตรวจ",
    sale_text: `${LISTING_STATE_LABEL[r.listing_state]}${r.shop_stock != null ? ` · สต็อกบนร้าน ${r.shop_stock}` : ""} · ${r.sold_365 ? `ขาย 1 ปี ${r.sold_365} ชิ้น` : "ไม่มีขายใน 1 ปี"}`,
  })), [d]);
  const shops = useMemo(() => [...new Set(rows.map((r) => r.shop_label))], [rows]);
  const count = (f: Filter) => rows.filter((r) => match(r, f)).length;
  const shown = useMemo(() => rows.filter((r) => match(r, filter) && (!shop || r.shop_label === shop)), [rows, filter, shop]);
  const batch = d?.batch ?? null;
  const locked = !!batch?.undone_at || !canEdit;

  const run = async (body: Record<string, unknown>, msg: string, undo?: () => Promise<void>) => {
    if (!batch) return false;
    setBusy(true);
    try {
      await postAuto({ ...body, batch: batch.id });
      if (undo) toast.undo(msg, undo); else toast.success(msg);
      await load(true); setResetKey((k) => k + 1);
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return false; }
    finally { setBusy(false); }
  };
  const review = (rs: Row[], on: boolean) => run({ action: "review", keys: rs.map((r) => r.key), on }, on ? `ติ๊กตรวจแล้ว ${n0(rs.length)} รายการ` : `เอาตรวจแล้วออก ${n0(rs.length)} รายการ`,
    async () => { await run({ action: "review", keys: rs.map((r) => r.key), on: !on }, "ย้อนกลับแล้ว"); });
  const undoRows = (rs: Row[]) => run({ action: "undo_rows", keys: rs.map((r) => r.key) }, `ย้อน ${n0(rs.length)} รายการแล้ว`,
    async () => { await run({ action: "redo_rows", keys: rs.map((r) => r.key) }, "ทำกลับแล้ว"); });
  const redoRows = (rs: Row[]) => run({ action: "redo_rows", keys: rs.map((r) => r.key) }, `ทำกลับ ${n0(rs.length)} รายการแล้ว`,
    async () => { await run({ action: "undo_rows", keys: rs.map((r) => r.key) }, "ย้อนแล้ว"); });
  /** ไม่ต้องจับคู่ (ตัวที่ไม่ได้ขาย) · ย้อน = กลับไปเหมือนตอนชุดทำ */
  const ignoreRows = (rs: Row[]) => run({ action: "ignore_rows", keys: rs.map((r) => r.key) }, `ตั้ง ${n0(rs.length)} รหัสเป็นไม่ต้องจับคู่แล้ว`,
    async () => { await run({ action: "redo_rows", keys: rs.map((r) => r.key) }, "ย้อนแล้ว"); });
  /** เลิก "ไม่ต้องจับคู่": แถวที่ชุดจับคู่ไว้ = กลับไปจับคู่ SKU เดิม · แถวที่ชุดตั้งไม่ต้องจับคู่เอง = กลับเป็นยังไม่จับคู่ */
  const unignoreRows = (rs: Row[]) => {
    const back = rs.filter((r) => r.action !== "ignore"); const free = rs.filter((r) => r.action === "ignore");
    if (back.length) void redoRows(back);
    if (free.length) void undoRows(free);
  };
  const [ignoreAsk, setIgnoreAsk] = useState<Row[] | null>(null);
  const saveChange = async (r: Row, skuId: string, skuCode: string) => {
    const res = await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ shop: r.shop, code: r.code, brand_id: null, sku_id: skuId }] }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error ?? "บันทึกไม่สำเร็จ");
    const prev = r.current_sku_id;
    toast.undo(`เปลี่ยน ${r.code} เป็น ${skuCode} แล้ว`, async () => {
      await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ shop: r.shop, code: r.code, brand_id: null, sku_id: prev }] }) });
      await load(true);
    });
    await load(true);
  };

  const cols: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: "ร้าน · รหัสบนร้าน", size: 190, cell: ({ row }) => (
      <div className="flex items-start gap-2">
        <HoverImage url={row.original.shop_image} size={36} previewSize={320} alt={row.original.code} />
        <div className="min-w-0"><div className="text-[11px] text-slate-500">{row.original.shop_label}</div><div className="truncate font-mono text-xs">{row.original.code}</div></div>
      </div>
    ) },
    { id: "shop_label", accessorKey: "shop_label", header: "ร้าน", size: 70 },
    { id: "label", accessorKey: "label", header: "ตัวเลือกบนร้าน", size: 230, cell: ({ row }) => <span className="text-xs text-slate-700">{row.original.label || "—"}</span> },
    { id: "sku_text", accessorKey: "sku_text", header: "→ SKU ในระบบ", size: 260, cell: ({ row }) => {
      const r = row.original;
      return (
        <div className="flex items-start gap-2">
          <HoverImage url={r.sku_image} size={36} previewSize={320} alt={r.batch_sku_code ?? ""} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1"><span className="font-mono text-xs text-slate-800">{r.batch_sku_code ?? "—"}</span>
              <span className={`rounded px-1.5 py-px text-[10px] ${r.is_new ? "bg-blue-50 text-blue-700" : "bg-emerald-50 text-emerald-700"}`}>{r.action === "new_color" ? "สีใหม่" : r.is_new ? "ใหม่" : "เดิม"}</span>
              {r.sku_active === false && <span className="rounded bg-slate-100 px-1.5 py-px text-[10px] text-slate-500">ปิดอยู่</span>}</div>
            <div className="truncate text-[11px] text-slate-500">{r.sku_name ?? ""}{r.sku_price != null ? ` · ฿${n0(r.sku_price)}` : ""}</div>
          </div>
        </div>
      );
    } },
    { id: "sale_text", accessorKey: "sale_text", header: "ขายอยู่ไหม", size: 180, cell: ({ row }) => {
      const r = row.original;
      const cls = r.listing_state === "closed" ? "bg-red-50 text-red-700" : r.listing_state === "open" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500";
      return (
        <div className="text-[11px] leading-snug">
          <span className={`rounded px-1.5 py-px ${cls}`} title={r.listing_status ?? ""}>{LISTING_STATE_LABEL[r.listing_state]}</span>
          {r.not_selling && <span className="ml-1 rounded bg-amber-50 px-1.5 py-px text-amber-800">ไม่ได้ขาย</span>}
          <div className="mt-0.5 text-slate-500">{r.shop_stock != null ? `สต็อกบนร้าน ${n0(r.shop_stock)} · ` : ""}{r.sold_365 ? `ขาย 1 ปี ${n0(r.sold_365)} ชิ้น · ล่าสุด ${when(r.last_sold)}` : "ไม่มีขายใน 1 ปี"}</div>
        </div>
      );
    } },
    { id: "reason", accessorKey: "reason", header: "เหตุผล", size: 190, cell: ({ row }) => <span className="text-[11px] text-slate-500">{row.original.reason}</span> },
    { id: "state_text", accessorKey: "state_text", header: "สถานะ", size: 150, cell: ({ row }) => {
      const r = row.original;
      if (r.status === "ignored") return <span className="text-[11px] text-amber-800">ไม่ต้องจับคู่{r.ignored_by ? <><br /><span className="text-slate-400">{r.ignored_by} · {when(r.ignored_at)}</span></> : null}</span>;
      if (r.status === "undone") return <span className="text-[11px] text-amber-700">ย้อนแล้ว{r.undone_by ? <><br /><span className="text-slate-400">{r.undone_by} · {when(r.undone_at)}</span></> : null}</span>;
      if (r.status === "changed") return <span className="text-[11px] text-violet-700">เปลี่ยนเป็น <span className="font-mono">{r.current_sku_code ?? "SKU อื่น"}</span></span>;
      return r.ok_by ? <span className="text-[11px] text-emerald-700">ตรวจแล้ว<br /><span className="text-slate-400">{r.ok_by} · {when(r.ok_at)}</span></span> : <span className="text-[11px] text-slate-400">ยังไม่ตรวจ</span>;
    } },
  ];
  const actions: RowAction<Row>[] = locked ? [] : [
    { id: "ok", label: "ตรวจแล้ว", variant: "success", iconKey: "check", showLabel: true, defaultPlacement: "inline", onClick: (r) => void review([r], true), show: (r) => r.status !== "undone" && !r.ok_by },
    { id: "ignore", label: "ไม่ต้องจับคู่", showLabel: true, defaultPlacement: "inline", onClick: (r) => void ignoreRows([r]), show: (r) => r.status === "active" || r.status === "changed" },
    { id: "unignore", label: "เลิกไม่ต้องจับคู่", showLabel: true, defaultPlacement: "inline", onClick: (r) => unignoreRows([r]), show: (r) => r.status === "ignored" },
    { id: "unok", label: "เอาตรวจแล้วออก", defaultPlacement: "menu", onClick: (r) => void review([r], false), show: (r) => !!r.ok_by },
    { id: "edit", label: "แก้ SKU (ชื่อ · ไซซ์ · ราคา)", iconKey: "edit", defaultPlacement: "inline", onClick: (r) => setEditSku(r.current_sku_id ?? r.batch_sku_id), show: (r) => (r.status === "active" || r.status === "changed") && (r.is_new || r.status === "changed") },
    { id: "change", label: "เปลี่ยน SKU", defaultPlacement: "menu", onClick: (r) => setChangeFor(r), show: (r) => r.status !== "undone" && r.status !== "ignored" },
    { id: "undo", label: "ย้อน", variant: "danger", iconKey: "x", defaultPlacement: "inline", onClick: (r) => void undoRows([r]), show: (r) => r.status === "active" },
    { id: "redo", label: "ทำกลับ", showLabel: true, defaultPlacement: "inline", onClick: (r) => void redoRows([r]), show: (r) => r.status === "undone" },
  ];
  const bulk: BulkAction<Row>[] = locked ? [] : [
    { label: "ตรวจแล้ว", onClick: (rs) => void review(rs.filter((r) => r.status !== "undone"), true) },
    { label: "เอาตรวจแล้วออก", onClick: (rs) => void review(rs.filter((r) => r.ok_by), false) },
    { label: "ทำกลับที่เลือก", onClick: (rs) => { const x = rs.filter((r) => r.status === "undone"); if (x.length) void redoRows(x); } },
    { label: "ไม่ต้องจับคู่", keepSelection: true, onClick: (rs) => { const x = rs.filter((r) => r.status === "active" || r.status === "changed"); if (x.length) setIgnoreAsk(x); } },
    { label: "เลิกไม่ต้องจับคู่", onClick: (rs) => { const x = rs.filter((r) => r.status === "ignored"); if (x.length) unignoreRows(x); } },
    { label: "ย้อนที่เลือก", variant: "danger", keepSelection: true, onClick: (rs) => { const x = rs.filter((r) => r.status === "active"); if (x.length) setUndoAsk(x); } },
  ];
  const chip = (f: Filter, label: string) => (
    <button key={f} type="button" onClick={() => { setFilter(f); setResetKey((k) => k + 1); }}
      className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
      {label} {f === "skipped" ? n0(batch?.failed_notes?.length ?? 0) : d ? n0(count(f)) : "…"}
    </button>
  );

  if (!loading && !error && !batch) return (
    <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">ยังไม่เคยจับคู่อัตโนมัติ — กดปุ่ม &quot;จับคู่อัตโนมัติ&quot; ในแท็บรหัสบนร้าน แล้วผลจะมาแสดงที่นี่</div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select value={batchId ?? ""} onChange={(e) => pickBatch(e.target.value)} className="h-9 min-w-[240px] rounded-lg border border-slate-300 bg-white px-2 text-sm">
          {(d?.batches ?? []).map((b) => <option key={b.id} value={b.id}>{when(b.at)} · {b.scope ?? "ทั้งหมด"} · จับคู่ {n0(b.mapped)}{b.undone_at ? " (ย้อนแล้ว)" : ""}</option>)}
        </select>
        {batch && <span className="text-xs text-slate-500">ทำโดย {batch.by ?? "—"}</span>}
        {batch && !batch.undone_at && canEdit && (
          <button type="button" onClick={() => setUndoAllAsk(true)} className="ml-auto h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50">ย้อนทั้งชุด</button>
        )}
        {batch?.undone_at && <span className="ml-auto rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">ชุดนี้ย้อนทั้งชุดแล้ว {when(batch.undone_at)} — ดูได้อย่างเดียว</span>}
      </div>

      {!!d?.unsaved_skus && batch && !batch.undone_at && canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span className="flex-1">ชุดนี้สร้าง SKU ไซซ์แล้ว {n0(d.unsaved_skus)} ตัว แต่ยังบันทึกคู่ไม่สำเร็จ — กดเพื่อจับคู่กับรหัสบนร้านที่ตรงกันให้ครบ (ย้อนได้เหมือนเดิม)</span>
          <button type="button" disabled={busy} onClick={() => void run({ action: "repair" }, "บันทึกคู่ที่ค้างแล้ว")} className="h-8 rounded-lg bg-amber-600 px-3 font-medium text-white hover:bg-amber-700 disabled:opacity-50">บันทึกคู่ที่ค้าง</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["จับคู่กับ SKU เดิม", count("old")], ["จับคู่กับ SKU ไซซ์ใหม่", count("new")], ["SKU ใหม่ที่สร้าง", batch?.created ?? 0], ["ตรวจแล้ว", count("ok")]].map(([l, v]) => (
          <div key={String(l)} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-xl font-semibold tabular-nums text-slate-900">{d ? n0(Number(v)) : "…"}</div><div className="text-[11px] text-slate-500">{l}</div></div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {chip("all", "ทั้งหมด")}{chip("new", "SKU ใหม่")}{chip("old", "SKU เดิม")}{chip("todo", "ยังไม่ตรวจ")}{chip("ok", "ตรวจแล้ว")}{chip("notsell", "ไม่ได้ขาย")}{chip("ignored", "ไม่ต้องจับคู่")}{chip("changed", "เปลี่ยนแล้ว")}{chip("undone", "ย้อนแล้ว")}{chip("skipped", "ข้าม")}
        {shops.length > 1 && (
          <select value={shop} onChange={(e) => setShop(e.target.value)} className="ml-auto h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs">
            <option value="">ทุกร้าน</option>{shops.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
      </div>

      {filter === "skipped" ? (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
          {(batch?.failed_notes ?? []).length ? <ul className="space-y-1">{batch!.failed_notes!.map((x, i) => <li key={i}>• {x}</li>)}</ul> : "ไม่มีสีที่ข้าม"}
          <p className="mt-2 text-[11px] text-slate-400">รหัสของสีที่ข้ามยังอยู่ในคิว &quot;ยังไม่จับคู่&quot; — จับคู่ทีละตัวในแท็บรหัสบนร้านได้</p>
        </div>
      ) : (
        <DataTable<Row> data={shown} columns={cols} loading={loading} error={error ?? undefined} onRetry={() => void load()}
          emptyMessage="ไม่มีรายการในกลุ่มนี้" searchPlaceholder="ค้นรหัสบนร้าน / ชื่อตัวเลือก / SKU" searchableKeys={["code", "label", "sku_text", "reason"]}
          rowActions={actions} selectable={!locked && !busy} selectionResetKey={resetKey} bulkActions={bulk} bulkUnit="รายการ" bulkRowLabel={(r) => r.code}
          tableId="sku-auto-match-results" exportFilename={`auto-match-${batch?.id ?? ""}`} exportEntityType="sku_auto_match_results" canCheck={(p) => can(p as Parameters<typeof can>[0])} pageSize={50}
          enableCards cardConfig={{ primary: "code", subtitle: "label", badges: ["kind_text"], lines: ["shop_label", "sku_text", "sale_text", "state_text", "reason"] }} />
      )}

      <p className="text-[11px] text-slate-400">ย้อนรายตัว = ยกเลิกคู่ + คืนรายการออเดอร์ของรหัสนั้น + ปิด SKU ใหม่ถ้าไม่มีรหัสร้านอื่นใช้แล้ว (ไม่ลบ · กดทำกลับได้) · เปลี่ยน SKU/แก้ SKU ลงประวัติทุกครั้ง · ไม่แตะอะไรบนร้าน</p>

      <ConfirmDialog open={!!ignoreAsk} onClose={() => setIgnoreAsk(null)} loading={busy} title={`ตั้ง ${n0(ignoreAsk?.length ?? 0)} รหัสเป็นไม่ต้องจับคู่?`}
        message="ระบบจะไม่ส่งยอดสต็อกไปรหัสเหล่านี้ และไม่ขึ้นในคิวให้จับคู่อีก · คืนรายการออเดอร์ที่เติม SKU ให้ · SKU ใหม่ที่ไม่มีรหัสร้านอื่นใช้จะถูกปิด (ไม่ลบ) · กด &quot;เลิกไม่ต้องจับคู่&quot; ได้ภายหลัง"
        confirmText="ไม่ต้องจับคู่" onConfirm={() => { const x = ignoreAsk ?? []; setIgnoreAsk(null); void ignoreRows(x); }} />
      <ConfirmDialog open={!!undoAsk} onClose={() => setUndoAsk(null)} variant="danger" loading={busy} title={`ย้อน ${n0(undoAsk?.length ?? 0)} รายการ?`}
        message="ยกเลิกคู่ของรายการที่เลือก · คืนรายการออเดอร์ที่เติม SKU ให้ · SKU ใหม่ที่ไม่มีรหัสร้านอื่นใช้แล้วจะถูกปิด (ไม่ลบ) · กด &quot;ทำกลับ&quot; ได้ภายหลัง"
        confirmText="ย้อน" onConfirm={() => { const x = undoAsk ?? []; setUndoAsk(null); void undoRows(x); }} />
      <ConfirmDialog open={undoAllAsk} onClose={() => setUndoAllAsk(false)} variant="danger" title="ย้อนจับคู่อัตโนมัติทั้งชุด?"
        message={batch ? `ยกเลิกคู่ ${n0(batch.mapped)} รหัส · ปิด SKU ที่ชุดนี้สร้าง ${n0(batch.created)} ตัว (ไม่ลบ) · คืนรายการออเดอร์ · คู่ที่มีคนเปลี่ยนทีหลังจะไม่ถูกแตะ` : ""}
        confirmText="ย้อนทั้งชุด" onConfirm={() => { setUndoAllAsk(false); if (batch) undoAutoBatch(batch.id, () => void load(true)); }} />

      {editSku && <SkuFormModal mode="edit" skuId={editSku} onClose={() => setEditSku(null)} onSaved={() => { setEditSku(null); toast.success("บันทึก SKU แล้ว"); void load(true); }} />}

      <SkuMatchDialog title="เปลี่ยน SKU" item={changeFor ? {
          code: changeFor.code, label: changeFor.label || null, source: changeFor.shop_label, suggestion: null,
          current: changeFor.current_sku_id ? { sku_id: changeFor.current_sku_id, code: changeFor.current_sku_code ?? changeFor.batch_sku_code ?? "" } : null,
        } : null}
        onClose={() => setChangeFor(null)}
        onMatch={(skuId, skuCode) => saveChange(changeFor!, skuId, skuCode)} />
    </div>
  );
}

function match(r: Row, f: Filter): boolean {
  switch (f) {
    case "new": return r.is_new && r.status !== "undone" && r.status !== "ignored";
    case "old": return !r.is_new && r.action !== "ignore" && r.status !== "undone" && r.status !== "ignored";
    case "todo": return r.status !== "undone" && r.status !== "ignored" && !r.ok_by;
    case "ok": return r.status !== "undone" && !!r.ok_by;
    case "notsell": return r.not_selling && r.status !== "ignored";
    case "ignored": return r.status === "ignored";
    case "changed": return r.status === "changed";
    case "undone": return r.status === "undone";
    case "skipped": return false;
    default: return true;
  }
}
