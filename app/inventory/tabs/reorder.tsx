"use client";

/**
 * แท็บ "จุดสั่งซื้อ" ของหน้าคลัง (/inventory) — แยกจาก page.tsx 2026-12-08 (หน้าตาเดิม)
 * ออกแบบใหม่ = งาน S3 · แก้ไฟล์นี้ได้เลยโดยไม่ชนแท็บอื่น
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { ReorderItem, ReorderResponse } from "@/app/api/inventory/reorder/route";
import { FilterPanel } from "@/components/filter-panel";
import { COST_COLS, fmtMoney, fmtQty, type WhTab } from "../_shared/common";
import { WarehouseFilter, warehouseLabel } from "../_shared/warehouse-filter";

export function ReorderTab({ filterWh, setFilterWh, whTabs, canCost, canAdjust, refreshKey, onCount, onError, openMin }: {
  /** ตัวกรองคลัง (ตอนนี้ API จุดสั่งซื้อยังไม่กรองตามคลัง — แสดงไว้ให้หน้าตาเหมือนแท็บอื่น · งาน S3) */
  filterWh: string | null;
  setFilterWh: (id: string | null) => void;
  whTabs: WhTab[];
  canCost: boolean;
  canAdjust: boolean;
  refreshKey: number;
  onCount: (n: number) => void;
  onError: (msg: string | null) => void;
  openMin: (r: ReorderItem) => void;
}) {
  const { can } = useAuth();
  const [reorder, setReorder] = useState<ReorderItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true); onError(null);
    apiFetch(`/api/inventory/reorder`).then((r) => r.json() as Promise<ReorderResponse>)
      .then((json) => {
        if (!active) return;
        if (json.error) throw new Error(json.error);
        setReorder(json.data); onCount(json.data.length);
      })
      .catch((err) => { if (active) onError(err instanceof Error ? err.message : "โหลดไม่ได้"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  // ---- Columns: reorder (จุดสั่งซื้อ) ----
  const reorderColumns = useMemo<ColumnDef<ReorderItem>[]>(() => [
    { id: "sku", accessorKey: "sku", header: "SKU", size: 110,
      cell: ({ getValue }) => <span className="font-mono text-xs text-slate-600">{String(getValue() ?? "")}</span> },
    { id: "name", accessorKey: "name", header: "สินค้า", size: 220 },
    { id: "total_available", accessorKey: "total_available", header: "คงเหลือ", size: 100,
      cell: ({ getValue }) => {
        const n = getValue() as number;
        return <span className={`tabular-nums font-mono font-semibold ${n <= 0 ? "text-red-700" : "text-amber-700"}`}>{fmtQty(n)}</span>;
      } },
    { id: "min_stock", accessorKey: "min_stock", header: "จุดสั่งซื้อ", size: 100,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-xs text-slate-500">{fmtQty(getValue() as number)}</span> },
    { id: "suggested_qty", accessorKey: "suggested_qty", header: "แนะนำสั่ง", size: 110,
      cell: ({ getValue, row }) => (
        <span className="tabular-nums font-mono font-semibold text-blue-700">
          {fmtQty(getValue() as number)} <span className="text-[10px] text-slate-400">{row.original.uom_name}</span>
        </span>
      ) },
    { id: "avg_cost", accessorKey: "avg_cost", header: "ทุน/หน่วย", size: 100,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-xs">{fmtMoney(getValue() as number)}</span> },
  ], []);

  const reorderCols = useMemo(() => canCost ? reorderColumns : reorderColumns.filter((c) => !COST_COLS.has(String(c.id))), [canCost, reorderColumns]);

  return (
    <>
      <FilterPanel className="mb-4" rememberKey="inventory-reorder" active={filterWh ? 1 : 0}
        summary={`คลัง: ${warehouseLabel(whTabs, filterWh)}`}>
        <WarehouseFilter whTabs={whTabs} value={filterWh} onChange={setFilterWh} />
      </FilterPanel>
      {!loading && reorder.length === 0 && (
        <div className="px-4 py-12 bg-white border border-dashed border-emerald-300 rounded-xl text-center">
          <div className="text-3xl mb-2">✅</div>
          <p className="text-sm text-emerald-700 font-medium">ไม่มีสินค้าที่ถึงจุดสั่งซื้อ</p>
          <p className="text-xs text-slate-400 mt-1">ตั้งค่า &ldquo;จุดสั่งซื้อ&rdquo; ในแท็บ Stock Balance หรือกดปุ่ม ⚙ ในรายการเพื่อเริ่มเฝ้าระวัง</p>
        </div>
      )}
      {(loading || reorder.length > 0) && (
        <DataTable
          tableId="inventory-reorder"
          data={reorder}
          columns={reorderCols}
          loading={loading}
          searchableKeys={["sku", "name"]}
          searchPlaceholder="ค้นหา SKU / สินค้า..."
          exportFilename="reorder-list"
          exportEntityType="erp_playground_reorder"
          canCheck={(p) => can(p as Parameters<typeof can>[0])}
          rowActions={canAdjust ? [
            { label: "ตั้งจุดสั่งซื้อ", icon: "⚙", onClick: (r) => openMin(r) },
          ] : []}
          pageSize={30}
        />
      )}
    </>
  );
}
