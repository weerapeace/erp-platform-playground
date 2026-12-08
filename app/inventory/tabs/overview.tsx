"use client";

/**
 * แท็บ "ภาพรวม" ของหน้าคลัง (/inventory) — แยกจาก page.tsx 2026-12-08 (หน้าตาเดิม)
 * ออกแบบใหม่ (3D + กราฟ) = งาน S4 · แก้ไฟล์นี้ได้เลยโดยไม่ชนแท็บอื่น
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import type { StockMovement, MovementsResponse } from "@/app/api/inventory/movements/route";
import type { ReorderResponse } from "@/app/api/inventory/reorder/route";
import type { InventoryHealth, ZoneSummary } from "@/app/api/inventory/health/route";
import { KIND_BAR, KIND_LABEL, KIND_ORDER, MOVE_TYPE, agoText, fmtMoney, fmtQty, type Tab } from "../_shared/common";

export function OverviewTab({ health, canCost, refreshKey, reorderCount, onReorderCount, onMovesTotal, goStock, goTab, openMove }: {
  health: InventoryHealth | null;
  canCost: boolean;
  refreshKey: number;
  /** จำนวนถึงจุดสั่งซื้อ (shell เก็บไว้ให้ป้ายบนแท็บ) */
  reorderCount: number;
  onReorderCount: (n: number) => void;
  /** จำนวนเคลื่อนไหวทั้งหมด (ใช้เลขบนแท็บ ถ้ายังไม่เคยมี) */
  onMovesTotal: (n: number) => void;
  goStock: (whId: string | null, neg?: boolean) => void;
  goTab: (t: Tab) => void;
  openMove: (m: StockMovement) => void;
}) {
  const [recent, setRecent] = useState<StockMovement[]>([]);   // ภาพรวม: เคลื่อนไหวล่าสุด
  const [loading, setLoading] = useState(true);

  // ภาพรวม: เคลื่อนไหวล่าสุด 8 รายการ + จำนวนถึงจุดสั่งซื้อ (ตัวเลขอื่นมาจาก health)
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiFetch(`/api/inventory/movements?limit=8`).then((r) => r.json() as Promise<MovementsResponse>),
      apiFetch(`/api/inventory/reorder`).then((r) => r.json() as Promise<ReorderResponse>),
    ]).then(([mv, ro]) => {
      if (!active) return;
      if (!mv.error) { setRecent(mv.data); onMovesTotal(mv.total); }
      if (!ro.error) onReorderCount(ro.data.length);
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  // ภาพรวม: รวมตามโซน (kind) สำหรับแถบ + การ์ดคลัง
  const overview = useMemo(() => {
    const zones = health?.zones ?? [];
    const byKind = new Map<string, { kind: string; value: number; in_stock: number; negative: number; whs: ZoneSummary[] }>();
    for (const z of zones) {
      const k = byKind.get(z.kind) ?? { kind: z.kind, value: 0, in_stock: 0, negative: 0, whs: [] };
      k.value += z.value; k.in_stock += z.in_stock; k.negative += z.negative; k.whs.push(z);
      byKind.set(z.kind, k);
    }
    const kinds = [...byKind.values()].sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9));
    const totalValue = kinds.reduce((s, k) => s + k.value, 0);
    const inStock = kinds.reduce((s, k) => s + k.in_stock, 0);
    const noLoc = zones.reduce((s, z) => s + z.no_location, 0);
    return { kinds, totalValue, inStock, noLoc };
  }, [health]);
  const stalledFlows = health?.flows.filter((f) => f.stalled) ?? [];

  return (
    <div className="space-y-4 mb-4">
      {/* การ์ดตัวเลข */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 md:gap-3">
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          <p className="text-[11px] text-slate-500">มูลค่าคลัง (ยอดบวก)</p>
          {canCost
            ? <p className="text-lg md:text-xl font-semibold text-slate-800 tabular-nums">{health ? fmtMoney(overview.totalValue) : "…"}</p>
            : <p className="mt-1 text-xs text-slate-400 flex items-center gap-1"><Icon name="lock" size={12} /> เห็นเฉพาะคนมีสิทธิ์ดูราคาทุน</p>}
        </div>
        <button onClick={() => goStock(null)} className="p-3 rounded-xl border border-slate-200 bg-white text-left hover:border-blue-300">
          <p className="text-[11px] text-slate-500">รายการที่มีของ</p>
          <p className="text-lg md:text-xl font-semibold text-slate-800 tabular-nums">{health ? fmtQty(overview.inStock) : "…"}</p>
        </button>
        <button onClick={() => goStock(null, true)} className={`p-3 rounded-xl border text-left ${(health?.negative_total ?? 0) > 0 ? "border-red-200 bg-red-50 hover:bg-red-100" : "border-slate-200 bg-white"}`}>
          <p className="text-[11px] text-red-700">ยอดติดลบ</p>
          <p className="text-lg md:text-xl font-semibold text-red-700 tabular-nums">{health ? fmtQty(health.negative_total) : "…"}</p>
        </button>
        <button onClick={() => goTab("reorder")} className={`p-3 rounded-xl border text-left ${reorderCount > 0 ? "border-amber-200 bg-amber-50 hover:bg-amber-100" : "border-slate-200 bg-white"}`}>
          <p className="text-[11px] text-amber-700">ถึงจุดสั่งซื้อ</p>
          <p className="text-lg md:text-xl font-semibold text-amber-700 tabular-nums">{fmtQty(reorderCount)}</p>
        </button>
      </div>

      {/* แถบโซน: สัดส่วนมูลค่าแต่ละโซน + การ์ดคลัง (กด = ดูยอดของคลังนั้น) */}
      {health && overview.kinds.length > 0 && (
        <div className="p-3 md:p-4 rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-slate-700">แต่ละโซน</p>
            <p className="text-[11px] text-slate-400">{canCost ? "แถบ = สัดส่วนมูลค่า" : "แถบ = สัดส่วนจำนวนรายการ"} · กดคลังเพื่อดูยอด</p>
          </div>
          <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
            {overview.kinds.filter((k) => (canCost ? k.value : k.in_stock) > 0).map((k) => (
              <div key={k.kind} className={KIND_BAR[k.kind] ?? "bg-slate-400"}
                style={{ width: `${((canCost ? k.value : k.in_stock) / ((canCost ? overview.totalValue : overview.inStock) || 1)) * 100}%` }}
                title={`${KIND_LABEL[k.kind] ?? k.kind} ${canCost ? fmtMoney(k.value) : `${fmtQty(k.in_stock)} รายการ`}`} />
            ))}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {overview.kinds.flatMap((k) => k.whs.filter((z) => z.rows > 0).map((z) => (
              <button key={z.warehouse_id} onClick={() => goStock(z.warehouse_id)}
                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-slate-50 text-left">
                <span className={`w-2 self-stretch rounded-full ${KIND_BAR[z.kind] ?? "bg-slate-400"}`} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-slate-800 truncate">{z.name || z.code}</span>
                  <span className="block text-[11px] text-slate-500">{KIND_LABEL[z.kind] ?? z.kind} · มีของ {fmtQty(z.in_stock)} รายการ</span>
                </span>
                <span className="text-right shrink-0">
                  {canCost && <span className="block text-sm font-medium tabular-nums text-slate-800">{fmtMoney(z.value)}</span>}
                  {z.negative > 0 && <span className="block text-[11px] text-red-600">ติดลบ {fmtQty(z.negative)}</span>}
                </span>
              </button>
            )))}
          </div>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {/* กล่อง "ต้องจัดการ" */}
        <div className="p-3 md:p-4 rounded-xl border border-slate-200 bg-white">
          <p className="text-sm font-medium text-slate-700 mb-2">ต้องจัดการ</p>
          {!health ? <p className="text-xs text-slate-400">กำลังโหลด…</p> : (
            <ul className="space-y-2">
              {health.negative_total > 0 && (
                <li className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                  <div className="flex items-center gap-1.5 font-medium"><Icon name="warning" size={16} /> ยอดติดลบ {fmtQty(health.negative_total)} รายการ</div>
                  <p className="text-xs text-red-700 mt-0.5">เบิกของออกไปแล้วแต่ไม่มีรับเข้า/ยอดยกมา → ต้องตั้งยอดยกมาหรือนับใหม่ก่อน</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {health.negative_by_wh.map((w) => (
                      <button key={w.warehouse_id} onClick={() => goStock(w.warehouse_id, true)}
                        className="h-7 px-2.5 text-xs rounded-lg bg-white border border-red-200 hover:bg-red-100">
                        {w.name || w.code} · {fmtQty(w.count)} →
                      </button>
                    ))}
                  </div>
                </li>
              )}
              {stalledFlows.map((f) => (
                <li key={f.key} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
                  <div className="flex items-center gap-1.5 font-medium"><Icon name="waiting" size={16} /> {f.label}</div>
                  <p className="text-xs text-amber-800 mt-0.5">ลงสต็อกล่าสุด {agoText(f.last_at)} · {f.pending_label} {fmtQty(f.pending)}</p>
                </li>
              ))}
              {reorderCount > 0 && (
                <li>
                  <button onClick={() => goTab("reorder")} className="w-full p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 text-left hover:bg-amber-100">
                    <span className="flex items-center gap-1.5 font-medium"><Icon name="cart" size={16} /> ถึงจุดสั่งซื้อ {fmtQty(reorderCount)} รายการ →</span>
                  </button>
                </li>
              )}
              {overview.noLoc > 0 && (
                <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">
                  <div className="flex items-center gap-1.5"><Icon name="pin" size={16} /> มีของแต่ยังไม่ระบุชั้นวาง {fmtQty(overview.noLoc)} รายการ</div>
                  <p className="text-xs text-slate-500 mt-0.5">ตั้งได้ที่แท็บยอดคงเหลือ → เมนูแถว &ldquo;ตั้งชั้นวาง&rdquo;</p>
                </li>
              )}
              {health.negative_total === 0 && stalledFlows.length === 0 && reorderCount === 0 && overview.noLoc === 0 && (
                <li className="flex items-center gap-1.5 text-sm text-emerald-700"><Icon name="done" size={16} /> ไม่มีเรื่องค้าง</li>
              )}
            </ul>
          )}
        </div>

        {/* เคลื่อนไหวล่าสุด */}
        <div className="p-3 md:p-4 rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-slate-700">เคลื่อนไหวล่าสุด</p>
            <button onClick={() => goTab("movements")} className="text-xs text-blue-600 hover:underline">ดูทั้งหมด →</button>
          </div>
          {loading && recent.length === 0 ? <p className="text-xs text-slate-400">กำลังโหลด…</p>
            : recent.length === 0 ? <p className="text-xs text-slate-400">ยังไม่มีรายการ</p> : (
            <ul className="divide-y divide-slate-100">
              {recent.map((m) => {
                const t = MOVE_TYPE[m.movement_type] ?? MOVE_TYPE.adjust;
                return (
                  <li key={m.id}>
                    <button onClick={() => openMove(m)} className="w-full flex items-center gap-2 py-2 text-left hover:bg-slate-50">
                      <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] ${t.color}`}>{t.label}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm text-slate-700 truncate">{m.product_name}</span>
                        <span className="block text-[11px] text-slate-400 truncate">{m.reference_label || m.movement_number} · {agoText(m.created_at)}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums font-mono text-slate-700">{fmtQty(m.qty)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
