"use client";

/**
 * หน้าสต็อกขายออนไลน์ (/master/online-stock) — แบบ A ราย SKU (เจ้าของเลือก 2026-11-30)
 *   การ์ดตัวเลขด้านบน = ตัวกรองกลุ่ม (กดซ้ำ = กลับไปทั้งหมด) · ตารางกลาง DataTable (ค้น · ส่งออก Excel · มือถือเป็นการ์ด · ติ๊กหลายแถว)
 *   กดแถว = ลิ้นชัก SKU (ข้อเสนอ 1) · ติ๊กแล้ว "ขอซื้อ/สั่งเติม" = PrCreateModal กลาง (ข้อเสนอ 2) · "พิมพ์" = /print/online-stock (ข้อเสนอ 6)
 *   ปุ่ม "ดึงยอดจากร้าน" = RefreshShops (ข้อเสนอ 4) · จุดเตือนใกล้หมด ตั้งในลิ้นชัก (ข้อเสนอ 3)
 * ⚠️ ดูอย่างเดียว — โปรแกรมเดิม (Louis Montini = Zort · IG International = BigSeller) ยังเป็นคนส่งยอดขึ้นร้าน หน้านี้ไม่ส่งอะไรขึ้นร้าน
 * กติกา lib/online-stock · ข้อมูล GET /api/online-stock
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { ERPSelect } from "@/components/form";
import { useAuth } from "@/components/auth";
import { PrCreateModal, type PrCreateItem } from "@/components/pr-create-modal";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, STOCK_VIEWS, FLAG_META, COVER_WARN_DAYS, deriveStock, inView, countViews, coverLabel, suggestRefillQty,
  type OnlineStockRow, type StockView, type StockShop, type LowRules, type StockFlag,
} from "@/lib/online-stock";
import { OnlineStockDrawer } from "./sku-drawer";
import { FlagBadges } from "./flag-badges";
import { OnlineStockMatchView } from "./match-view";
import { OnlineStockSyncView } from "./sync-view";
import { OnlineStockAdjustView } from "./adjust-view";
import { OnlineStockCompareView } from "./compare-view";
import { StockAdjustModal, StockTransferModal, type AdjustRow } from "./adjust-modal";
import { RefreshShops } from "./refresh-shops";

export const PRINT_IDS_KEY = "online-stock-print-ids";
// สต๊อกรวม (เจ้าของเลือก 2026-12-03 ข้อ 1-6): สต๊อก · ปรับ/นำเข้า · เทียบโปรแกรมเดิม · จับคู่ · ย้ายระบบ/ส่งยอดขึ้นร้าน
type OnlineStockTab = "stock" | "adjust" | "compare" | "match" | "sync";
const TABS: { key: OnlineStockTab; label: string }[] = [
  { key: "stock", label: "สต๊อกรวม" },
  { key: "adjust", label: "ปรับ / นำเข้า" },
  { key: "compare", label: "เทียบโปรแกรมเดิม" },
  { key: "match", label: "จับคู่รหัสร้าน" },
  { key: "sync", label: "ย้ายระบบ / ส่งยอดขึ้นร้าน" },
];

type ApiResult = {
  rows: OnlineStockRow[]; unmatched: Partial<Record<StockShop, number>>; variants: Partial<Record<StockShop, number>>;
  fresh: Partial<Record<StockShop, string | null>>; rules: LowRules; window_days: number; erp_warehouse: string; generated_at: string; error?: string;
};
/** แถวแบนสำหรับตาราง/ส่งออก Excel (คอลัมน์ต่อร้าน = ตัวเลขตรง ๆ) */
type TableRow = OnlineStockRow & Record<StockShop, number | null> & {
  available: number | null;
  ref: number | null; cover_days: number | null; flags: StockFlag[]; flags_text: string; name_text: string;
} & Record<string, unknown>;

const n0 = (n: number) => n.toLocaleString("th-TH");
const sinceLabel = (iso: string | null | undefined) => {
  if (!iso) return "ยังไม่เคยดึง";
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} นาทีก่อน`;
  const h = Math.round(mins / 60); if (h < 48) return `${h} ชม.ก่อน`;
  return `${Math.round(h / 24)} วันก่อน`;
};
function StockCell({ v, lowAt }: { v: number | null | undefined; lowAt: number }) {
  if (v === undefined) return <span className="text-slate-300">–</span>;
  if (v === null) return <span className="text-slate-400">?</span>;
  const cls = v <= 0 ? "font-semibold text-rose-600" : v <= lowAt ? "font-semibold text-amber-700" : "text-slate-800";
  return <span className={`tabular-nums ${cls}`}>{n0(v)}</span>;
}

export function OnlineStockView() {
  const { can } = useAuth();
  const canEdit = can("products.platforms.edit");
  const [data, setData] = useState<ApiResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<StockView>("all");
  // ลิงก์จากหน้าแรก "งานวันนี้" (ศูนย์ร้านออนไลน์): ?view=low → เปิดมาที่มุมมองนั้นเลย
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v && STOCK_VIEWS.some((x) => x.key === v)) setView(v as StockView);
  }, []);
  const [brandId, setBrandId] = useState("");
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState<TableRow | null>(null);
  const [prItems, setPrItems] = useState<PrCreateItem[] | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const canAdjust = can("stock.adjust");
  const [adjustRows, setAdjustRows] = useState<AdjustRow[] | null>(null);
  const [transferRows, setTransferRows] = useState<AdjustRow[] | null>(null);
  const toAdjust = (r: TableRow): AdjustRow => ({ sku_id: r.sku_id, code: r.code, erp: r.erp, fg: r.fg ?? null });
  // แท็บ: สต็อก / จับคู่รหัสร้าน — จำใน URL (?tab=match) ให้ลิงก์ตรงเข้าแท็บได้
  const [tab, setTabState] = useState<OnlineStockTab>("stock");
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (TABS.some((x) => x.key === t)) setTabState(t as OnlineStockTab); }, []);
  const setTab = (t: OnlineStockTab) => {
    setTabState(t);
    try { const u = new URL(window.location.href); if (t === "stock") u.searchParams.delete("tab"); else u.searchParams.set("tab", t); window.history.replaceState(null, "", u.toString()); } catch { /* ไม่เป็นไร */ }
  };

  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock${fresh ? "?fresh=1" : ""}`);
      const j = (await r.json()) as ApiResult;
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j);
    } catch (e) { setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    apiFetch("/api/platform-accounts").then((r) => r.json())
      .then((j) => setBrands(((j.brands ?? []) as { id: string; name: string }[]).map((b) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, []);

  const byBrand = useMemo(() => (data?.rows ?? []).filter((r) => !brandId || r.brand_id === brandId), [data, brandId]);
  const counts = useMemo(() => countViews(byBrand), [byBrand]);
  const rows: TableRow[] = useMemo(() => byBrand.filter((r) => inView(view, r)).map((r) => {
    const d = deriveStock(r, data?.window_days);
    const shopVals = Object.fromEntries(ONLINE_STOCK_SHOPS.map((s) => [s, r.shops[s] ? r.shops[s]!.stock : null])) as Record<StockShop, number | null>;
    return { ...r, ...shopVals, available: r.erp == null ? null : r.erp - r.pending, ref: d.ref, cover_days: d.coverDays == null ? null : Math.floor(d.coverDays), flags: d.flags,
      flags_text: d.flags.map((f) => FLAG_META[f].label).join(", "), name_text: [r.name, r.color].filter(Boolean).join(" · ") };
  }), [byBrand, view, data]);
  // ?sku=<sku_id> → เปิดลิ้นชัก SKU นั้นทันทีหลังโหลด (ทางลัด "ดูสต๊อก" จากหน้าสินค้าที่ขายได้) · ครั้งเดียว
  const skuLinked = useRef(false);
  useEffect(() => {
    if (skuLinked.current || !data) return;
    const id = new URLSearchParams(window.location.search).get("sku");
    if (!id) { skuLinked.current = true; return; }
    const r = rows.find((x) => x.sku_id === id);
    if (r) { skuLinked.current = true; setOpen(r); } else if (view !== "all") setView("all"); else skuLinked.current = true;
  }, [data, rows, view]);

  /** ลิ้นชักแก้จุดเตือนแล้ว → อัปเดตแถวรุ่นเดียวกันในหน้าทันที (ไม่ต้องโหลดใหม่) */
  const applyLowAt = (parentId: string | null, lowAt: number, custom: boolean) => {
    if (!parentId) return;
    setData((d) => d && { ...d, rows: d.rows.map((r) => (r.parent_id === parentId ? { ...r, low_at: lowAt, low_at_custom: custom } : r)) });
    setOpen((o) => (o && o.parent_id === parentId ? { ...o, low_at: lowAt, low_at_custom: custom } : o));
  };
  const applyFloat = (parentId: string | null, qty: number | null) => {
    if (!parentId) return;
    setData((d) => d && { ...d, rows: d.rows.map((r) => (r.parent_id === parentId ? { ...r, float_qty: qty } : r)) });
    setOpen((o) => (o && o.parent_id === parentId ? { ...o, float_qty: qty } : o));
  };

  const shopCol = (s: StockShop): ColumnDef<TableRow> => ({
    id: s, accessorKey: s, header: STOCK_SHOP_LABEL[s], size: 82,
    cell: ({ row }) => {
      const c = row.original.shops[s];
      return <span title={c && c.listings > 1 ? `ลงไว้ ${c.listings} รายการ (โชว์ค่ามากสุด)` : undefined}><StockCell v={c ? c.stock : undefined} lowAt={row.original.low_at} />{c && c.listings > 1 && <span className="ml-0.5 text-[10px] text-slate-400">×{c.listings}</span>}</span>;
    },
  });
  const columns: ColumnDef<TableRow>[] = [
    {
      id: "code", accessorKey: "code", header: "สินค้า", size: 300,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex min-w-0 items-start gap-2">
            <HoverImage url={r2ImageUrl(r.image_key, 120)} size={36} />
            <div className="min-w-0">
              <div className="font-mono text-xs text-slate-800">{r.code}</div>
              <div className="truncate text-xs text-slate-500">{r.name_text || r.parent_code || "—"}</div>
              {r.flags.length > 0 && <div className="mt-0.5"><FlagBadges flags={r.flags} /></div>}
            </div>
          </div>
        );
      },
    },
    { id: "sold", accessorKey: "sold", header: `ขาย ${data?.window_days ?? 30} วัน`, size: 86, cell: ({ row }) => <span className="tabular-nums">{row.original.sold ? n0(row.original.sold) : <span className="text-slate-300">0</span>}</span> },
    { id: "pending", accessorKey: "pending", header: "รอส่ง", size: 70, cell: ({ row }) => row.original.pending ? <span className="tabular-nums font-medium text-blue-700" title={`${row.original.pending_orders} ออเดอร์`}>{n0(row.original.pending)}</span> : <span className="text-slate-300">–</span> },
    ...ONLINE_STOCK_SHOPS.map(shopCol),
    { id: "cover_days", accessorKey: "cover_days", header: "พอขายอีก", size: 86, cell: ({ row }) => {
      const d = row.original.cover_days;
      return <span className={`tabular-nums ${d != null && d < COVER_WARN_DAYS ? "font-semibold text-amber-700" : "text-slate-600"}`}>{coverLabel(d)}</span>;
    } },
    { id: "erp", accessorKey: "erp", header: "คลังออนไลน์", size: 84, cell: ({ row }) => row.original.erp == null ? <span className="text-slate-300" title={`คลัง ${data?.erp_warehouse ?? "WH-ONLINE"} ยังไม่มียอด`}>–</span> : <span className="tabular-nums">{n0(row.original.erp)}</span> },
    { id: "fg", accessorKey: "fg", header: "คลังสินค้าสำเร็จ", size: 96, cell: ({ row }) => row.original.fg ? <span className="tabular-nums text-slate-600">{n0(row.original.fg)}</span> : <span className="text-slate-300">–</span> },
    { id: "available", accessorKey: "available", header: "พร้อมขาย", size: 80, cell: ({ row }) => row.original.available == null ? <span className="text-slate-300">–</span> : <span className={`tabular-nums font-medium ${row.original.available <= 0 ? "text-rose-600" : row.original.available <= row.original.low_at ? "text-amber-700" : "text-slate-900"}`} title="คลังออนไลน์ − จองแล้ว (ออเดอร์ยังไม่ส่ง)">{n0(row.original.available)}</span> },
    { id: "bin", accessorKey: "bin", header: "ช่องหลัก", size: 84, cell: ({ row }) => row.original.bin ? <span className="font-mono text-xs">{row.original.bin}</span> : <span className="text-slate-300">–</span> },
    { id: "low_at", accessorKey: "low_at", header: "จุดเตือน", size: 72, cell: ({ row }) => <span className={`tabular-nums text-xs ${row.original.low_at_custom ? "font-medium text-slate-700" : "text-slate-400"}`} title={row.original.low_at_custom ? "ตั้งเองรายรุ่น" : "ค่าเริ่ม"}>≤ {row.original.low_at}</span> },
    { id: "flags_text", accessorKey: "flags_text", header: "ป้ายเตือน", size: 160, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.flags_text || "—"}</span> },
    { id: "parent_code", accessorKey: "parent_code", header: "รุ่น", size: 110 },
    { id: "name_text", accessorKey: "name_text", header: "ชื่อ/สี", size: 180 },
  ];

  const rowActions: RowAction<TableRow>[] = canAdjust ? [
    { id: "adjust", label: "ปรับสต๊อก", iconKey: "edit", showLabel: true, defaultPlacement: "inline", onClick: (r) => setAdjustRows([toAdjust(r)]) },
    { id: "transfer", label: "โอนเข้าคลังออนไลน์", defaultPlacement: "menu", onClick: (r) => setTransferRows([toAdjust(r)]), show: (r) => (r.fg ?? 0) > 0 },
  ] : [];
  const bulkActions: BulkAction<TableRow>[] = [
    ...(canAdjust ? [
      { label: "ปรับหลายตัว", keepSelection: true, onClick: (sel: TableRow[]) => setAdjustRows(sel.map(toAdjust)) },
      { label: "โอนเข้าคลังออนไลน์", keepSelection: true, onClick: (sel: TableRow[]) => setTransferRows(sel.filter((r) => (r.fg ?? 0) > 0).map(toAdjust)) },
    ] : []),
    ...(can("pr.create") ? [{
      label: "ขอซื้อ / สั่งเติม",
      onClick: (sel: TableRow[]) => setPrItems(sel.map((r) => ({ sku_id: r.sku_id, code: r.code, name: r.name_text || r.code, image: r2ImageUrl(r.image_key, 120), image_key: r.image_key }))),
    }] : []),
    {
      label: "พิมพ์รายการ",
      keepSelection: true,
      onClick: (sel: TableRow[]) => {
        try { sessionStorage.setItem(PRINT_IDS_KEY, JSON.stringify(sel.map((r) => r.sku_id))); } catch { /* เก็บไม่ได้ = พิมพ์ทั้งกลุ่ม */ }
        window.open(`/print/online-stock?view=${view}${brandId ? `&brand=${brandId}` : ""}&selected=1`, "_blank", "noopener");
      },
    },
  ];

  const unmatchedTotal = Object.values(data?.unmatched ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  const stale = ONLINE_STOCK_SHOPS.filter((s) => data?.fresh[s] && Date.now() - Date.parse(data.fresh[s]!) > 2 * 86400_000);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-900">สต๊อกรวม</h1>
          <p className="text-xs text-slate-500">ยอดทุกคลังทุกร้านในที่เดียว · ปรับ/นำเข้า/โอนคลังได้ (ย้อนกลับได้) · ตอนนี้ Zort ส่งยอดให้ Louis Montini · BigSeller ส่งยอดให้ IG International — ระบบนี้ยังไม่ส่งอะไรขึ้นร้านจนกว่าจะเปิดย้ายระบบรายร้าน</p>
          {data && (
            <p className="mt-0.5 text-[11px] text-slate-400">
              อัปเดตจากร้าน: {ONLINE_STOCK_SHOPS.map((s) => `${STOCK_SHOP_LABEL[s]} ${sinceLabel(data.fresh[s])}`).join(" · ")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40"><ERPSelect value={brandId} onChange={(e) => setBrandId(e.target.value)} options={[{ value: "", label: "ทุกแบรนด์" }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} /></div>
          {canEdit && <RefreshShops onDone={() => void load(true)} />}
          <button type="button" onClick={() => window.open(`/print/online-stock?view=${view}${brandId ? `&brand=${brandId}` : ""}`, "_blank", "noopener")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:printer" />พิมพ์</button>
          <Link href="/inventory/count" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:clipboard-check" />นับสต็อก</Link>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            {t.label}{t.key === "match" && data && unmatchedTotal > 0 ? <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-800">{n0(unmatchedTotal)}</span> : null}
          </button>
        ))}
      </div>

      {tab === "match" ? <OnlineStockMatchView onChanged={() => void load(true)} /> : tab === "sync" ? <OnlineStockSyncView onGoMatch={() => setTab("match")} />
        : tab === "adjust" ? <OnlineStockAdjustView onChanged={() => void load(true)} /> : tab === "compare" ? <OnlineStockCompareView onChanged={() => void load(true)} /> : (<>
      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 lg:grid-cols-7">
        {STOCK_VIEWS.map((v) => {
          const on = view === v.key;
          return (
            <button key={v.key} type="button" title={v.hint} onClick={() => { setView(on && v.key !== "all" ? "all" : v.key); setResetKey((k) => k + 1); }}
              className={`min-w-[112px] shrink-0 rounded-xl border px-3 py-2 text-left transition sm:min-w-0 ${on ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <div className={`text-lg font-semibold tabular-nums ${on ? "text-blue-800" : "text-slate-800"}`}>{data ? n0(counts[v.key]) : "…"}</div>
              <div className="text-[11px] leading-tight text-slate-500">{v.label}</div>
            </button>
          );
        })}
      </div>

      {data && (unmatchedTotal > 0 || stale.length > 0) && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {unmatchedTotal > 0 && (
            <div>
              <Icon value="i:alert-triangle" className="mr-1" />
              ตัวเลือกบนร้าน {n0(unmatchedTotal)} ตัว หา SKU ในระบบด้วยรหัสไม่เจอ (ไม่อยู่ในตาราง) — {ONLINE_STOCK_SHOPS.filter((s) => data.unmatched[s]).map((s) => `${STOCK_SHOP_LABEL[s]} ${n0(data.unmatched[s]!)}`).join(" · ")}
              {" · "}<button type="button" onClick={() => setTab("match")} className="underline">ไปจับคู่รหัสร้าน</button>
            </div>
          )}
          {stale.length > 0 && <div><Icon value="i:clock" className="mr-1" />ยอดจาก {stale.map((s) => STOCK_SHOP_LABEL[s]).join(", ")} เก่าเกิน 2 วัน — กด &quot;ดึงยอดจากร้าน&quot; เพื่ออัปเดต</div>}
        </div>
      )}

      <DataTable<TableRow>
        data={rows}
        columns={columns}
        loading={loading && !data}
        error={error ?? undefined}
        onRetry={() => void load(true)}
        emptyMessage={view === "all" ? "ยังไม่มีสินค้าบนร้านที่จับรหัสกับระบบได้" : "ไม่มีสินค้าในกลุ่มนี้"}
        searchPlaceholder="ค้นรหัส SKU / รุ่น / ชื่อ / สี"
        searchableKeys={["code", "parent_code", "name_text"]}
        onRowClick={(r) => setOpen(r)}
        rowActions={rowActions}
        selectable
        selectionResetKey={resetKey}
        bulkActions={bulkActions}
        bulkUnit="SKU"
        bulkRowLabel={(r) => r.code}
        tableId="online-stock"
        exportFilename="online-stock"
        exportEntityType="online_stock"
        canCheck={(p) => can(p as Parameters<typeof can>[0])}
        pageSize={50}
        enableCards
        cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["available", "erp", "fg", "pending", ...ONLINE_STOCK_SHOPS], lines: ["bin", "flags_text"] }}
      />
      </>)}

      {open && (
        <OnlineStockDrawer row={open} windowDays={data?.window_days ?? 30} canEdit={canEdit} onClose={() => setOpen(null)} onLowAt={applyLowAt} onFloat={applyFloat}
          onRefill={can("pr.create") ? () => setPrItems([{ sku_id: open.sku_id, code: open.code, name: open.name_text || open.code, image: r2ImageUrl(open.image_key, 120), image_key: open.image_key }]) : undefined}
          suggestQty={suggestRefillQty(open)} />
      )}
      {adjustRows && <StockAdjustModal rows={adjustRows} onClose={() => setAdjustRows(null)} onDone={() => { void load(true); setResetKey((k) => k + 1); }} />}
      {transferRows && <StockTransferModal rows={transferRows} onClose={() => setTransferRows(null)} onDone={() => { void load(true); setResetKey((k) => k + 1); }} />}
      {prItems && (
        <PrCreateModal items={prItems} sourceNote="จากหน้าสต็อกขายออนไลน์ (ใกล้หมด/ควรเติม)" onClose={() => setPrItems(null)}
          onCreated={() => { setPrItems(null); setResetKey((k) => k + 1); }} />
      )}
    </div>
  );
}
