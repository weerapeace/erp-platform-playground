"use client";

/**
 * แท็บ "ประวัติเคลื่อนไหว" ของหน้าคลัง (/inventory) — แยกจาก page.tsx 2026-12-08 (หน้าตาเดิม)
 * ออกแบบใหม่ (แบ่งหน้าฝั่งเซิร์ฟเวอร์ · จัดกลุ่มตามวัน) = งาน S2 · แก้ไฟล์นี้ได้เลยโดยไม่ชนแท็บอื่น
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { StockMovement, MovementsResponse } from "@/app/api/inventory/movements/route";
import { FilterPanel } from "@/components/filter-panel";
import { COST_COLS, MOVES_PAGE, MOVE_TYPE, canReverseMove, fmtMoney, fmtQty, reversedIdsOf, type WhTab } from "../_shared/common";
import { WarehouseFilter, warehouseLabel } from "../_shared/warehouse-filter";

export function MovementsTab({ filterWh, setFilterWh, whTabs, canCost, canCreate, refreshKey, onTotal, onReversedIds, onError, openMove, askReverse, peekSku }: {
  filterWh: string | null;
  setFilterWh: (id: string | null) => void;
  whTabs: WhTab[];
  canCost: boolean;
  canCreate: boolean;
  refreshKey: number;
  /** จำนวนทั้งหมดจาก API (เลขบนแท็บ) */
  onTotal: (n: number) => void;
  /** รายการที่ถูกกลับแล้ว (ให้ป๊อปรายละเอียดรู้) */
  onReversedIds: (s: Set<string>) => void;
  onError: (msg: string | null) => void;
  openMove: (m: StockMovement) => void;
  askReverse: (m: StockMovement) => void;
  peekSku: (productId: string) => void;
}) {
  const { can } = useAuth();
  const [moves, setMoves] = useState<StockMovement[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreBusy, setMoreBusy] = useState(false);

  const reversedIds = useMemo(() => reversedIdsOf(moves), [moves]);
  useEffect(() => { onReversedIds(reversedIds); }, [reversedIds, onReversedIds]);

  useEffect(() => {
    let active = true;
    setLoading(true); onError(null);
    const qs = new URLSearchParams({ limit: String(MOVES_PAGE) });
    if (filterWh) qs.set("warehouse_id", filterWh);
    apiFetch(`/api/inventory/movements?${qs}`).then((r) => r.json() as Promise<MovementsResponse>)
      .then((json) => {
        if (!active) return;
        if (json.error) throw new Error(json.error);
        setMoves(json.data); setTotal(json.total); onTotal(json.total);
      })
      .catch((err) => { if (active) onError(err instanceof Error ? err.message : "โหลดไม่ได้"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterWh, refreshKey]);

  // โหลดประวัติเพิ่ม (ต่อท้าย) — เดิมเห็นแค่ 200 รายการล่าสุด
  const loadMoreMoves = async () => {
    setMoreBusy(true);
    try {
      const qs = new URLSearchParams({ limit: String(MOVES_PAGE), offset: String(moves.length) });
      if (filterWh) qs.set("warehouse_id", filterWh);
      const res = await apiFetch(`/api/inventory/movements?${qs}`);
      const json: MovementsResponse = await res.json();
      if (json.error) throw new Error(json.error);
      setMoves((prev) => [...prev, ...json.data]);
      setTotal(json.total); onTotal(json.total);
    } catch (err) { onError(err instanceof Error ? err.message : "โหลดเพิ่มไม่ได้"); }
    finally { setMoreBusy(false); }
  };

  // ---- Columns: movements ----
  const moveColumns: ColumnDef<StockMovement>[] = useMemo(() => [
    {
      id: "movement_number", accessorKey: "movement_number", header: "เลข SM", size: 130,
      cell: ({ getValue }) => <code className="font-mono text-xs">{getValue() as string}</code>,
    },
    { id: "movement_date", accessorKey: "movement_date", header: "วันที่", size: 100 },
    {
      id: "movement_type", accessorKey: "movement_type", header: "ประเภท", size: 130,
      cell: ({ getValue }) => {
        const t = getValue() as string;
        const cfg = MOVE_TYPE[t];
        return <span className={`text-xs px-2 py-0.5 rounded ${cfg?.color}`}>{cfg?.icon} {cfg?.label}</span>;
      },
    },
    {
      id: "product_name", accessorKey: "product_name", header: "สินค้า", size: 240,
      cell: ({ row }) => (
        <button onClick={() => peekSku(row.original.product_id)} className="text-left group">
          {row.original.product_sku && <code className="text-[10px] text-slate-400 font-mono group-hover:text-blue-500">{row.original.product_sku}</code>}
          <div className="text-sm text-slate-700 group-hover:text-blue-600 underline decoration-dotted decoration-slate-300 group-hover:decoration-blue-400">{row.original.product_name}</div>
        </button>
      ),
    },
    {
      id: "warehouses", header: "คลัง", size: 200,
      cell: ({ row }) => {
        const f = row.original.from_warehouse_code, t = row.original.to_warehouse_code;
        const label = f && t ? `${f} → ${t}` : t ? `→ ${t}` : f ? `${f} →` : null;
        if (!label) return <span className="text-slate-300">—</span>;
        return <button onClick={() => openMove(row.original)} className="text-xs text-slate-600 hover:text-blue-600 underline decoration-dotted decoration-slate-300 hover:decoration-blue-400">{label}</button>;
      },
    },
    {
      id: "qty", accessorKey: "qty", header: "จำนวน", size: 90,
      cell: ({ getValue, row }) => (
        <span className="tabular-nums font-mono">{fmtQty(getValue() as number)} {row.original.unit}</span>
      ),
    },
    {
      id: "total_cost", accessorKey: "total_cost", header: "มูลค่า", size: 110,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-xs">{fmtMoney(getValue() as number)}</span>,
    },
    { id: "reference_label", accessorKey: "reference_label", header: "อ้างอิง", size: 140 },
    { id: "performed_by", accessorKey: "performed_by", header: "ผู้ทำ", size: 120 },
  ], [peekSku, openMove]);

  const moveCols = useMemo(() => canCost ? moveColumns : moveColumns.filter((c) => !COST_COLS.has(String(c.id))), [canCost, moveColumns]);

  return (
    <>
      <FilterPanel className="mb-4" rememberKey="inventory-movements" active={filterWh ? 1 : 0}
        summary={`คลัง: ${warehouseLabel(whTabs, filterWh)}`}>
        <WarehouseFilter whTabs={whTabs} value={filterWh} onChange={setFilterWh} />
      </FilterPanel>
      {total !== null && total > moves.length && (
        <div className="mb-2 flex items-center gap-2 flex-wrap text-xs text-slate-600">
          <span>โหลดมาแล้ว {fmtQty(moves.length)} จาก {fmtQty(total)} รายการ (ล่าสุดก่อน) · ช่องค้นหาค้นเฉพาะที่โหลดแล้ว</span>
          <button onClick={() => void loadMoreMoves()} disabled={moreBusy}
            className="h-7 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50">
            {moreBusy ? "กำลังโหลด…" : `โหลดเพิ่มอีก ${fmtQty(Math.min(MOVES_PAGE, total - moves.length))}`}
          </button>
        </div>
      )}
      <DataTable
        tableId="inventory-movements"
        data={moves}
        columns={moveCols}
        loading={loading}
        searchableKeys={["movement_number", "product_sku", "product_name", "reference_label"]}
        searchPlaceholder="ค้นหา SM / SKU / สินค้า / อ้างอิง..."
        exportFilename="stock-movements"
        exportEntityType="erp_playground_stock_movement"
        canCheck={(p) => can(p as Parameters<typeof can>[0])}
        rowActions={[
          { label: "ดูรายละเอียด", icon: "📜", onClick: (m: StockMovement) => openMove(m) },
          ...(canCreate ? [
            { label: "กลับรายการ (ลงผิด)", icon: "↩", onClick: (m: StockMovement) => askReverse(m), show: (m: StockMovement) => canReverseMove(m, canCreate, reversedIds) },
          ] : []),
        ]}
        pageSize={20}
      />
    </>
  );
}
