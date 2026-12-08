"use client";

/**
 * แท็บ "ยอดคงเหลือ" ของหน้าคลัง (/inventory) — แยกจาก page.tsx 2026-12-08 (หน้าตาเดิม)
 * ออกแบบใหม่ (จัดการยอดติดลบ 3 วิธี + จุดสั่งซื้อ) = งาน S3 · แก้ไฟล์นี้ได้เลยโดยไม่ชนแท็บอื่น
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { StockBalance, BalancesResponse } from "@/app/api/inventory/balances/route";
import type { InventoryHealth } from "@/app/api/inventory/health/route";
import { FilterPanel } from "@/components/filter-panel";
import { COST_COLS, fmtMoney, fmtQty, type WhTab } from "../_shared/common";
import { WarehouseFilter, warehouseLabel } from "../_shared/warehouse-filter";

export function BalancesTab({ filterWh, setFilterWh, whTabs, showLowOnly, setShowLowOnly, negOnly, setNegOnly, health, canCost, canAdjust, refreshKey, onCount, onError, peekSku, openHistory, openLocation, openMin }: {
  filterWh: string | null;
  setFilterWh: (id: string | null) => void;
  whTabs: WhTab[];
  showLowOnly: boolean;
  setShowLowOnly: (v: boolean) => void;
  negOnly: boolean;
  setNegOnly: (v: boolean) => void;
  health: InventoryHealth | null;
  canCost: boolean;
  canAdjust: boolean;
  refreshKey: number;
  /** จำนวนแถวที่โหลดมา (เลขบนแท็บ) */
  onCount: (n: number) => void;
  onError: (msg: string | null) => void;
  peekSku: (productId: string) => void;
  openHistory: (b: StockBalance) => void;
  openLocation: (b: StockBalance) => void;
  openMin: (b: StockBalance) => void;
}) {
  const { can } = useAuth();
  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true); onError(null);
    const params = new URLSearchParams();
    if (filterWh) params.set("warehouse_id", filterWh);
    if (showLowOnly) params.set("low_stock", "true");
    params.set("limit", "1000");
    apiFetch(`/api/inventory/balances?${params}`).then((r) => r.json() as Promise<BalancesResponse>)
      .then((json) => {
        if (!active) return;
        if (json.error) throw new Error(json.error);
        setBalances(json.data); setLoaded(true); onCount(json.data.length);
      })
      .catch((err) => { if (active) onError(err instanceof Error ? err.message : "โหลดไม่ได้"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterWh, showLowOnly, refreshKey]);

  // ---- Columns: balances ----
  const balanceColumns: ColumnDef<StockBalance>[] = useMemo(() => [
    {
      id: "image_url", accessorKey: "image_url", header: "รูป", size: 56, enableSorting: false,
      meta: { type: "image" },
      cell: ({ row }) => <HoverImage url={row.original.image_url} size={36} previewSize={240} />,
    },
    {
      id: "warehouse_name", accessorKey: "warehouse_name", header: "คลัง", size: 160,
      cell: ({ row }) => (
        <div>
          <code className="text-[10px] text-slate-400">{row.original.warehouse_code}</code>
          <div className="text-sm">{row.original.warehouse_name}</div>
        </div>
      ),
    },
    {
      id: "product_name", accessorKey: "product_name", header: "สินค้า", size: 260,
      cell: ({ row }) => (
        <button onClick={() => peekSku(row.original.product_id)} className="text-left group">
          <code className="text-[10px] text-slate-400 font-mono group-hover:text-blue-500">{row.original.product_sku}</code>
          <div className="text-sm text-slate-700 group-hover:text-blue-600 underline decoration-dotted decoration-slate-300 group-hover:decoration-blue-400">{row.original.product_name}</div>
        </button>
      ),
    },
    {
      id: "parent_code", accessorKey: "parent_code", header: "รุ่น (Parent)", size: 120,
      cell: ({ getValue }) => <span className="font-mono text-xs text-slate-600">{(getValue() as string | null) ?? "—"}</span>,
    },
    {
      id: "qty_on_hand", accessorKey: "qty_on_hand", header: "คงเหลือ", size: 110,
      cell: ({ getValue, row }) => {
        const n = getValue() as number;
        const cls = n <= 0 ? "text-red-700" : n < 10 ? "text-amber-700" : "text-slate-800";
        return <span className={`tabular-nums font-mono ${cls}`}>{fmtQty(n)}{row.original.uom && <span className="text-[10px] text-slate-400 ml-1 font-sans">{row.original.uom}</span>}</span>;
      },
    },
    {
      id: "qty_reserved", accessorKey: "qty_reserved", header: "จองไว้", size: 90,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-xs text-slate-500">{fmtQty(getValue() as number)}</span>,
    },
    {
      id: "qty_available", accessorKey: "qty_available", header: "ใช้ได้", size: 100,
      cell: ({ getValue }) => {
        const n = getValue() as number;
        return <span className={`tabular-nums font-mono font-semibold ${n <= 0 ? "text-red-700" : "text-emerald-700"}`}>{fmtQty(n)}</span>;
      },
    },
    {
      id: "avg_cost", accessorKey: "avg_cost", header: "ทุน/หน่วย", size: 110,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-xs">{fmtMoney(getValue() as number)}</span>,
    },
    {
      id: "total_value", accessorKey: "total_value", header: "มูลค่ารวม", size: 130,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-xs font-semibold">{fmtMoney(getValue() as number)}</span>,
    },
    {
      id: "location_code", accessorKey: "location_code", header: "ชั้นวาง", size: 110,
      cell: ({ getValue }) => {
        const v = getValue() as string | null;
        return v
          ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-mono">📍 {v}</span>
          : <span className="text-slate-300 text-xs">—</span>;
      },
    },
  ], [peekSku]);

  const balanceCols = useMemo(() => canCost ? balanceColumns : balanceColumns.filter((c) => !COST_COLS.has(String(c.id))), [canCost, balanceColumns]);

  // summary
  const summary = useMemo(() => {
    const totalValue = balances.reduce((s, b) => s + b.total_value, 0);
    const outOfStock = balances.filter(b => b.qty_available <= 0).length;
    return { totalValue, outOfStock };
  }, [balances]);

  return (
    <>
      <FilterPanel className="mb-4" rememberKey="inventory-balances" active={(filterWh ? 1 : 0) + (showLowOnly ? 1 : 0) + (negOnly ? 1 : 0)}
        summary={[`คลัง: ${warehouseLabel(whTabs, filterWh)}`, showLowOnly && "เฉพาะ Out of Stock", negOnly && "เฉพาะยอดติดลบ"].filter(Boolean).join(" · ")}>
        <WarehouseFilter whTabs={whTabs} value={filterWh} onChange={setFilterWh} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={showLowOnly} onChange={e => setShowLowOnly(e.target.checked)} className="rounded border-slate-300" />
            เฉพาะ Out of Stock
          </label>
          <label className="flex items-center gap-2 text-xs text-red-700">
            <input type="checkbox" checked={negOnly} onChange={e => setNegOnly(e.target.checked)} className="rounded border-slate-300" />
            เฉพาะยอดติดลบ
          </label>
        </div>
      </FilterPanel>
      {/* Summary cards (stock tab) */}
      <div className={`grid ${canCost ? "grid-cols-3" : "grid-cols-2"} gap-2 md:gap-3 mb-4`}>
        <div className="p-3 bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-xl">
          <p className="text-[10px] text-blue-600 uppercase">SKU ที่มี stock</p>
          <p className="text-xl font-bold text-blue-700 tabular-nums">{balances.length}</p>
        </div>
        {canCost && <div className="p-3 bg-gradient-to-br from-emerald-50 to-white border border-emerald-200 rounded-xl">
          <p className="text-[10px] text-emerald-600 uppercase">มูลค่ารวม</p>
          <p className="text-base md:text-xl font-bold text-emerald-700 tabular-nums font-mono truncate">{fmtMoney(summary.totalValue)}</p>
        </div>}
        <div className="p-3 bg-gradient-to-br from-red-50 to-white border border-red-200 rounded-xl">
          <p className="text-[10px] text-red-600 uppercase">Out of Stock</p>
          <p className="text-xl font-bold text-red-700 tabular-nums">{summary.outOfStock}</p>
        </div>
      </div>

      {!filterWh && !showLowOnly && health && health.balances_total > balances.length && loaded && (
        <p className="mb-2 text-xs text-slate-500">แสดง {fmtQty(balances.length)} จาก {fmtQty(health.balances_total)} รายการ — เลือกคลังด้านบนเพื่อดูครบ</p>
      )}
      <DataTable
        tableId="inventory-balances"
        enableCards
        cardConfig={{ primary: "product_name", subtitle: "product_sku", image: "image_url", metrics: ["qty_on_hand", "qty_available"], lines: ["warehouse_name", "parent_code", "location_code"], layout: "horizontal", imageHeight: "sm", imageAspect: "square", columns: "1" }}
        data={negOnly ? balances.filter((b) => b.qty_on_hand < 0) : balances}
        columns={balanceCols}
        loading={loading}
        searchableKeys={["product_sku", "product_name", "parent_code", "warehouse_name"]}
        searchPlaceholder="ค้นหา SKU / สินค้า / รุ่น / คลัง..."
        exportFilename="stock-balances"
        exportEntityType="erp_playground_stock_balance"
        canCheck={(p) => can(p as Parameters<typeof can>[0])}
        rowActions={[
          { label: "ดูที่มา/ประวัติ", icon: "📜", onClick: (b: StockBalance) => openHistory(b) },
          ...(canAdjust ? [
            { label: "ตั้งชั้นวาง", icon: "📍", onClick: (b: StockBalance) => openLocation(b) },
            { label: "ตั้งจุดสั่งซื้อ", icon: "⚙", onClick: (b: StockBalance) => openMin(b) },
          ] : []),
        ]}
        pageSize={30}
      />
    </>
  );
}
