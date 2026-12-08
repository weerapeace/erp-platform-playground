"use client";

/**
 * หน้าคลังสินค้า (/inventory) — โครงหน้า (shell)
 *   แท็บแยกไฟล์ (2026-12-08) เพื่อให้แก้แต่ละแท็บได้ไม่ชนกัน:
 *     tabs/overview.tsx   ภาพรวม
 *     tabs/movements.tsx  ประวัติเคลื่อนไหว
 *     tabs/balances.tsx   ยอดคงเหลือ
 *     tabs/reorder.tsx    จุดสั่งซื้อ
 *   ของที่ใช้ร่วม: _shared/common.ts (ค่าคงที่/ตัวจัดรูปแบบ) · _shared/modals.tsx (ป๊อปรับเข้า/เบิก/โอน/ปรับ ฯลฯ)
 *   shell เก็บ: แท็บที่เปิด · คลังที่กรอง · health · ตัวเลขบนแท็บ · ป๊อปที่เปิดอยู่
 */
import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { StockMovement } from "@/app/api/inventory/movements/route";
import type { StockBalance } from "@/app/api/inventory/balances/route";
import type { InventoryHealth } from "@/app/api/inventory/health/route";
import { Icon } from "@/components/icon";
import { KIND_EMOJI, KIND_ORDER, fmtQty, type MinTarget, type MoveType, type Tab, type WhTab } from "./_shared/common";
import { BalanceHistoryModal, CreateMovementModal, LocationModal, MinStockModal, MoveDetailModal, ReverseConfirm } from "./_shared/modals";
import { OverviewTab } from "./tabs/overview";
import { MovementsTab } from "./tabs/movements";
import { BalancesTab } from "./tabs/balances";
import { ReorderTab } from "./tabs/reorder";

// drawer ดูรายละเอียดสินค้า (ของกลาง MasterRecordDrawer) — dynamic กัน import วน
const SkuDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

export default function InventoryPage() {
  const canView   = usePermission("stock.view");
  const canCreate = usePermission("stock.create");
  const canAdjust = usePermission("stock.adjust");
  const canCost   = usePermission("products.cost.view");   // ดูราคาทุน (ของกลาง lib/cost-access) — ไม่มี = ซ่อนทุน/มูลค่า (server ตัดเป็น 0 แล้วด้วย)

  const [tab, setTab] = useState<Tab>("overview");
  // ยอดจริงทั้งระบบ (เดิมเลขบนแท็บ = แค่จำนวนที่โหลดมา → แท็บที่ยังไม่เปิดขึ้น 0)
  const [health, setHealth]     = useState<InventoryHealth | null>(null);
  const [movesTotal, setMovesTotal] = useState<number | null>(null);
  const [balCount, setBalCount] = useState<number | null>(null);   // null = ยังไม่เคยโหลดแท็บยอดคงเหลือ
  const [reorderCount, setReorderCount] = useState(0);
  const [reversedIds, setReversedIds] = useState<Set<string>>(() => new Set());
  const [negOnly, setNegOnly]   = useState(false);   // ดูเฉพาะยอดติดลบ (จากป้ายเตือน)
  const [error,   setError]     = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);   // +1 = โหลดแท็บที่เปิดอยู่ใหม่ (หลังบันทึก)

  // filter
  const [filterWh, setFilterWh] = useState<string | null>(null);   // warehouse id (null = ทั้งหมด)
  const [whTabs, setWhTabs] = useState<WhTab[]>([]);
  const [showLowOnly, setShowLowOnly] = useState(false);

  // ป๊อปที่เปิดอยู่
  const [createType, setCreateType] = useState<MoveType | null>(null);
  const [lastCreateType, setLastCreateType] = useState<MoveType>("in");
  const [minTarget, setMinTarget] = useState<MinTarget | null>(null);
  const [locTarget, setLocTarget] = useState<StockBalance | null>(null);
  const [moveDetail, setMoveDetail] = useState<StockMovement | null>(null);
  const [revTarget, setRevTarget] = useState<StockMovement | null>(null);
  const [balHist, setBalHist] = useState<StockBalance | null>(null);
  const [peekSku, setPeekSku] = useState<string | null>(null);   // คลิกสินค้า → เปิด drawer

  // toast
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2500); };

  const loadHealth = useCallback(() => {
    apiFetch("/api/inventory/health").then((r) => r.json())
      .then((j: InventoryHealth) => { if (!j.error) setHealth(j); }).catch(() => {});
  }, []);
  useEffect(() => { if (canView) { setError(null); loadHealth(); } }, [canView, tab, filterWh, showLowOnly, refreshKey, loadHealth]);

  /** หลังบันทึก: แจ้งผล + โหลดแท็บที่เปิดอยู่ใหม่ */
  const afterSave = (msg: string) => { flash(msg); setRefreshKey((k) => k + 1); };

  // โหลดรายชื่อคลังไว้ทำแท็บกรอง (ครั้งเดียว) — เรียงตามประเภทโซน RAW→WIP→FG→SCRAP→ขาย
  useEffect(() => {
    apiFetch("/api/master/warehouses?limit=100").then((r) => r.json())
      .then((j) => {
        const rows = ((j.data ?? []) as Array<Record<string, unknown>>)
          .filter((w) => w.active !== false)
          .map((w) => ({ id: String(w.id), code: String(w.code ?? ""), name: String(w.name ?? w.code ?? ""), kind: String(w.kind ?? "general") }));
        rows.sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || a.code.localeCompare(b.code));
        setWhTabs(rows);
      }).catch(() => {});
  }, []);

  const openCreate = (type: MoveType) => { setLastCreateType(type); setCreateType(type); };
  const onMovesTotalFromOverview = useCallback((n: number) => setMovesTotal((t) => t ?? n), []);
  const onPeek = useCallback((id: string) => setPeekSku(id), []);
  const onOpenMove = useCallback((m: StockMovement) => setMoveDetail(m), []);
  const goStock = (whId: string | null, neg = false) => { setTab("stock"); setFilterWh(whId); setNegOnly(neg); };
  const stalledFlows = health?.flows.filter((f) => f.stalled) ?? [];

  // F14 fix: early return หลัง hooks ทั้งหมด (กัน React #310)
  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="max-w-7xl mx-auto px-3 md:px-6 py-4 md:py-6">
        <div className="flex items-start md:items-center justify-between gap-3 flex-wrap mb-4">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold text-slate-800">📦 คลังสินค้า</h1>
            <p className="text-sm text-slate-500 mt-0.5">ยอดคงเหลือต่อคลัง · ประวัติเข้า-ออก · ต้นทุนเฉลี่ย</p>
          </div>
          {canCreate && (
            <div className="flex gap-2 flex-wrap">
              <button onClick={() => openCreate("in")}
                className="h-9 px-3 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">📥 รับเข้า</button>
              <button onClick={() => openCreate("out")}
                className="h-9 px-3 text-sm font-medium bg-rose-600 text-white rounded-lg hover:bg-rose-700">📤 เบิกออก</button>
              <button onClick={() => openCreate("transfer")}
                className="h-9 px-3 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700">🔄 โอน</button>
              {canAdjust && (
                <button onClick={() => openCreate("adjust")}
                  className="h-9 px-3 text-sm font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700">⚖️ ปรับ</button>
              )}
            </div>
          )}
        </div>

        {error && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">⚠ {error}</div>}

        {/* 🩺 ป้ายเตือน: ยอดติดลบ + การไหลอัตโนมัติที่หยุด (อ่านอย่างเดียว) */}
        {tab !== "overview" && health && (health.negative_total > 0 || stalledFlows.length > 0) && (
          <button onClick={() => setTab("overview")}
            className="mb-3 w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 text-left hover:bg-amber-100">
            <Icon name="warning" size={14} />
            <span className="flex-1">
              {health.negative_total > 0 && <>ยอดติดลบ {fmtQty(health.negative_total)} รายการ</>}
              {health.negative_total > 0 && stalledFlows.length > 0 && " · "}
              {stalledFlows.length > 0 && <>ระบบยังไม่ลงสต็อกเอง {stalledFlows.length} จุด</>}
              {" — ตัวเลขยังไม่ตรงของจริง"}
            </span>
            <span className="text-amber-700 shrink-0">ดูภาพรวม →</span>
          </button>
        )}

        {tab === "overview" && (
          <OverviewTab health={health} canCost={canCost} refreshKey={refreshKey}
            reorderCount={reorderCount} onReorderCount={setReorderCount} onMovesTotal={onMovesTotalFromOverview}
            goStock={goStock} goTab={setTab} openMove={onOpenMove} />
        )}

        {/* Tabs + filter bar */}
        <div className="mb-4 flex items-center gap-3 flex-wrap">
          <div className="flex border border-slate-200 rounded-lg overflow-x-auto max-w-full">
            <button onClick={() => setTab("overview")}
              className={`h-9 px-4 text-sm font-medium whitespace-nowrap ${tab === "overview" ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              ภาพรวม
            </button>
            <button onClick={() => setTab("movements")}
              className={`h-9 px-4 text-sm font-medium whitespace-nowrap border-l border-slate-200 ${tab === "movements" ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              📜 ประวัติเคลื่อนไหว ({fmtQty(movesTotal ?? health?.movements_total ?? 0)})
            </button>
            <button onClick={() => setTab("stock")}
              className={`h-9 px-4 text-sm font-medium whitespace-nowrap border-l border-slate-200 ${tab === "stock" ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              📊 ยอดคงเหลือ ({fmtQty(balCount ?? (health?.balances_total ?? 0))})
            </button>
            <button onClick={() => setTab("reorder")}
              className={`h-9 px-4 text-sm font-medium whitespace-nowrap border-l border-slate-200 ${tab === "reorder" ? "bg-amber-600 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              ⚠️ จุดสั่งซื้อ {reorderCount > 0 && <span className={`ml-1 px-1.5 rounded-full text-[10px] ${tab === "reorder" ? "bg-white/25" : "bg-amber-100 text-amber-700"}`}>{reorderCount}</span>}
            </button>
          </div>

          <div className="flex-1" />
          {tab === "stock" && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={showLowOnly} onChange={e => setShowLowOnly(e.target.checked)} className="rounded border-slate-300" />
              เฉพาะ Out of Stock
            </label>
          )}
          {tab === "stock" && (
            <label className="flex items-center gap-2 text-xs text-red-700">
              <input type="checkbox" checked={negOnly} onChange={e => setNegOnly(e.target.checked)} className="rounded border-slate-300" />
              เฉพาะยอดติดลบ
            </label>
          )}
        </div>

        {/* แท็บกรองคลัง (โซน) — คลิกง่ายกว่า dropdown */}
        {tab !== "overview" && <div className="mb-4 flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-slate-400 mr-0.5">คลัง:</span>
          <button onClick={() => setFilterWh(null)}
            className={`h-8 px-3 text-xs font-medium rounded-lg border transition-colors ${filterWh === null ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
            ทั้งหมด
          </button>
          {whTabs.map((w) => (
            <button key={w.id} onClick={() => setFilterWh(w.id)} title={w.code}
              className={`h-8 px-3 text-xs font-medium rounded-lg border transition-colors ${filterWh === w.id ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
              {KIND_EMOJI[w.kind] ?? "📦"} {w.name}
            </button>
          ))}
        </div>}

        {tab === "movements" && (
          <MovementsTab filterWh={filterWh} canCost={canCost} canCreate={canCreate} refreshKey={refreshKey}
            onTotal={setMovesTotal} onReversedIds={setReversedIds} onError={setError}
            openMove={onOpenMove} askReverse={setRevTarget} peekSku={onPeek} />
        )}
        {tab === "stock" && (
          <BalancesTab filterWh={filterWh} showLowOnly={showLowOnly} negOnly={negOnly} health={health}
            canCost={canCost} canAdjust={canAdjust} refreshKey={refreshKey}
            onCount={setBalCount} onError={setError} peekSku={onPeek}
            openHistory={setBalHist} openLocation={setLocTarget}
            openMin={(b) => setMinTarget({ product_id: b.product_id, sku: b.product_sku, name: b.product_name, min_stock: 0, reorder_qty: 0 })} />
        )}
        {tab === "reorder" && (
          <ReorderTab canCost={canCost} canAdjust={canAdjust} refreshKey={refreshKey}
            onCount={setReorderCount} onError={setError} openMin={setMinTarget} />
        )}

        {toast && <div className="fixed bottom-6 right-6 px-4 py-3 bg-emerald-600 text-white rounded-lg shadow-lg text-sm">✓ {toast}</div>}
      </div>

      <CreateMovementModal open={createType !== null} movType={createType ?? lastCreateType}
        onClose={() => setCreateType(null)} onSaved={afterSave} />
      <MinStockModal target={minTarget} onClose={() => setMinTarget(null)} onSaved={afterSave} onError={setError} />
      <LocationModal target={locTarget} onClose={() => setLocTarget(null)} onSaved={afterSave} onError={setError} />
      <MoveDetailModal move={moveDetail} onClose={() => setMoveDetail(null)} canCreate={canCreate}
        reversedIds={reversedIds} onAskReverse={setRevTarget} />
      <ReverseConfirm target={revTarget} onClose={() => setRevTarget(null)} onError={setError}
        onDone={(msg) => { setRevTarget(null); setMoveDetail(null); afterSave(msg); }} />
      <BalanceHistoryModal balance={balHist} onClose={() => setBalHist(null)} />

      {peekSku && <SkuDrawer moduleKey="skus-v2" recordId={peekSku} onClose={() => setPeekSku(null)} />}
    </PlaygroundShell>
  );
}
