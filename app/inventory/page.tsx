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
import { Popover } from "@/components/popover";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useRememberedTab } from "@/lib/use-remembered-tab";
import { KIND_ORDER, fmtQty, type MinTarget, type MoveType, type Tab, type WhTab } from "./_shared/common";
import { BalanceHistoryModal, CreateMovementModal, LocationModal, MinStockModal, MoveDetailModal, ReverseConfirm } from "./_shared/modals";
import { OverviewTab } from "./tabs/overview";
import { MovementsTab } from "./tabs/movements";
import { BalancesTab } from "./tabs/balances";
import { ReorderTab } from "./tabs/reorder";

const ACTIONS: { key: MoveType; label: string; icon: string }[] = [
  { key: "in", label: "รับเข้า", icon: "i:download" },
  { key: "out", label: "เบิกออก", icon: "i:upload" },
  { key: "transfer", label: "โอน", icon: "i:arrows-exchange" },
  { key: "adjust", label: "ปรับ", icon: "i:adjustments" },
];
const TAB_KEYS = ["overview", "movements", "stock", "reorder"] as const;
// สีประจำแท็บ (สเปก "โครงร่วมทุกหน้า"): ภาพรวมเขียว · ประวัติน้ำเงิน · ยอดคงเหลือส้ม · จุดสั่งซื้อแดง
const TAB_COLOR: Record<Tab, string> = { overview: "#0F766E", movements: "#2563EB", stock: "#D97706", reorder: "#DC2626" };

// drawer ดูรายละเอียดสินค้า (ของกลาง MasterRecordDrawer) — dynamic กัน import วน
const SkuDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

export default function InventoryPage() {
  const canView   = usePermission("stock.view");
  const canCreate = usePermission("stock.create");
  const canAdjust = usePermission("stock.adjust");
  const canCost   = usePermission("products.cost.view");   // ดูราคาทุน (ของกลาง lib/cost-access) — ไม่มี = ซ่อนทุน/มูลค่า (server ตัดเป็น 0 แล้วด้วย)

  // จำแท็บล่าสุด + ลิงก์ ?tab= (เจ้าของเลือก 2026-12-08 ข้อ 3)
  const [tab, setTab] = useRememberedTab<Tab>("inventory", TAB_KEYS, "overview");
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
  // S5 (a0526b1f): flow "activity" = หน้างานไม่ได้บันทึกนาน (pending = วัน) — ไม่ใช่ "ระบบยังไม่ลงสต็อกเอง"
  const idleFlow = health?.flows.find((f) => f.key === "activity" && f.stalled) ?? null;
  const stalledFlows = health?.flows.filter((f) => f.stalled && f.key !== "activity") ?? [];
  const showBanner = !!health && (health.negative_total > 0 || stalledFlows.length > 0 || !!idleFlow);

  // F14 fix: early return หลัง hooks ทั้งหมด (กัน React #310)
  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  // ปุ่มทำรายการ (รับเข้า = ปุ่มหลักสีเขียว · ที่เหลือปุ่มขาว) — มือถือรวมเป็นปุ่ม "ทำรายการ" ปุ่มเดียว (เจ้าของเลือก 2026-12-08 ข้อ 1)
  const actions = ACTIONS.filter((a) => a.key !== "adjust" || canAdjust);

  return (
    <PlaygroundShell>
      <div className="max-w-7xl mx-auto px-3 md:px-6 py-4 md:py-6">
        <div className="flex items-end justify-between gap-3 flex-wrap mb-4">
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl font-semibold text-slate-800">คลังสินค้า</h1>
            <p className="text-sm text-slate-500 mt-0.5">ยอดคงเหลือต่อคลัง · ประวัติเข้า-ออก · ต้นทุนเฉลี่ย</p>
          </div>
          {canCreate && (
            <>
              <div className="hidden md:flex gap-2 flex-wrap">
                {actions.map((a, i) => (
                  <button key={a.key} type="button" onClick={() => openCreate(a.key)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-semibold ${i === 0 ? "border-teal-700 bg-teal-700 text-white hover:bg-teal-800" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}>
                    <Icon value={a.icon} /> {a.label}
                  </button>
                ))}
              </div>
              <div className="md:hidden">
                <Popover align="right" panelClassName="w-44 p-1"
                  trigger={(toggle, open) => (
                    <button type="button" onClick={toggle} aria-expanded={open}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-700 px-4 text-sm font-semibold text-white">
                      <Icon value="i:plus" /> ทำรายการ <Icon name={open ? "chevron-up" : "chevron-down"} />
                    </button>
                  )}>
                  {(close) => actions.map((a) => (
                    <button key={a.key} type="button" onClick={() => { close(); openCreate(a.key); }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50">
                      <Icon value={a.icon} /> {a.label}
                    </button>
                  ))}
                </Popover>
              </div>
            </>
          )}
        </div>

        {error && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">⚠ {error}</div>}

        {/* 🩺 ป้ายเตือน: ยอดติดลบ + การไหลอัตโนมัติที่หยุด (อ่านอย่างเดียว) */}
        {tab !== "overview" && health && showBanner && (
          <button onClick={() => setTab("overview")}
            className="mb-3 w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 text-left hover:bg-amber-100">
            <Icon name="warning" size={14} />
            <span className="flex-1">
              {[
                health.negative_total > 0 ? `ยอดติดลบ ${fmtQty(health.negative_total)} รายการ` : null,
                stalledFlows.length > 0 ? `ระบบยังไม่ลงสต็อกเอง ${stalledFlows.length} จุด` : null,
                idleFlow ? `หน้างานไม่ได้บันทึกในระบบ ${idleFlow.pending} วัน` : null,
              ].filter(Boolean).join(" · ")}
              {" — ตัวเลขยังไม่ตรงของจริง"}
            </span>
            <span className="text-amber-700 shrink-0">ดูภาพรวม →</span>
          </button>
        )}

        {/* แท็บ 4 สี (ของกลาง ScrollTabs variant="color") — มือถือเลื่อนข้าง ไม่ยุบเป็นเมนู (ข้อ 2) */}
        <ScrollTabs variant="color" className="mb-4" ariaLabel="มุมมองคลังสินค้า" activeKey={tab} onChange={(k) => setTab(k as Tab)}
          items={[
            { key: "overview", label: "ภาพรวม", color: TAB_COLOR.overview },
            { key: "movements", label: "ประวัติเคลื่อนไหว", color: TAB_COLOR.movements, count: fmtQty(movesTotal ?? health?.movements_total ?? 0) },
            { key: "stock", label: "ยอดคงเหลือ", color: TAB_COLOR.stock, count: fmtQty(balCount ?? (health?.balances_total ?? 0)) },
            { key: "reorder", label: "จุดสั่งซื้อ", color: TAB_COLOR.reorder, count: reorderCount > 0 ? fmtQty(reorderCount) : null },
          ]} />

        {tab === "overview" && (
          <OverviewTab health={health} canCost={canCost} refreshKey={refreshKey}
            reorderCount={reorderCount} onReorderCount={setReorderCount} onMovesTotal={onMovesTotalFromOverview}
            goStock={goStock} goTab={setTab} openMove={onOpenMove} />
        )}
        {tab === "movements" && (
          <MovementsTab filterWh={filterWh} setFilterWh={setFilterWh} whTabs={whTabs} canCost={canCost} canCreate={canCreate} refreshKey={refreshKey}
            onTotal={setMovesTotal} onReversedIds={setReversedIds} onError={setError}
            openMove={onOpenMove} askReverse={setRevTarget} peekSku={onPeek} />
        )}
        {tab === "stock" && (
          <BalancesTab filterWh={filterWh} setFilterWh={setFilterWh} whTabs={whTabs}
            showLowOnly={showLowOnly} setShowLowOnly={setShowLowOnly} negOnly={negOnly} setNegOnly={setNegOnly} health={health}
            canCost={canCost} canAdjust={canAdjust} refreshKey={refreshKey}
            onCount={setBalCount} onError={setError} peekSku={onPeek}
            openHistory={setBalHist} openLocation={setLocTarget}
            openMin={(b) => setMinTarget({ product_id: b.product_id, sku: b.product_sku, name: b.product_name, min_stock: 0, reorder_qty: 0 })} />
        )}
        {tab === "reorder" && (
          <ReorderTab filterWh={filterWh} setFilterWh={setFilterWh} whTabs={whTabs} canCost={canCost} canAdjust={canAdjust} refreshKey={refreshKey}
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
