"use client";

// ============================================================
// 🤝 ตัวแทนจำหน่าย (/sales/dealers) — เจ้าของเลือก 2026-11-30 ข้อ 1,2,3,4 · สิทธิ์ dealers.manage
//   คำสั่งซื้อ (ยืนยัน = ใบขาย + จองสต็อก · ไม่รับ + เหตุผล · ย้อนกลับเป็นรอยืนยันได้)
//   ร้านตัวแทน (เปิด/ปิด · ระดับ) · สินค้าและราคา (รุ่นที่เปิดขาย + ราคาพิเศษรายระดับ) · ระดับ (% ส่วนลด) · ตั้งค่า (คลัง/บริษัท/ลิงก์ไลน์)
//   API /api/dealers · กติกา lib/dealer-portal.ts · คู่มือ docs/dealer-portal-pos.md
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { PlaygroundShell } from "@/components/playground-shell";
import { DataTable, type DataTableView, type RowAction } from "@/components/data-table";
import { LoadingState } from "@/components/state-views";
import { useAuth, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { CustomerPicker } from "@/components/pickers/master";
import { ParentSkuMultiPickerModal } from "@/components/parent-sku-multi-picker";
import { apiFetch } from "@/lib/api";
import { liffId } from "@/lib/liff-client";
import { DEALER_ORDER_STATUS_TEXT, STOCK_BADGE_TEXT, dealerUnitPrice, type DealerOrderStatus, type StockBadge } from "@/lib/dealer-portal";
import type { CatalogParent, DealerOrder, DealerSettings } from "@/lib/dealer-portal-server";
import type { DealerAccountRow, DealerTier } from "@/app/api/dealers/route";

type Opt = { id: string; label: string };
type Data = {
  settings: DealerSettings; tiers: DealerTier[]; accounts: DealerAccountRow[]; catalog: CatalogParent[]; catalog_tier_id: string | null;
  catalog_hidden: { id: string; code: string; name: string }[]; orders: DealerOrder[]; warehouses: Opt[]; companies: Opt[];
};
type Tab = "orders" | "accounts" | "catalog" | "tiers" | "settings";
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "orders", label: "คำสั่งซื้อ", icon: "receipt" }, { key: "accounts", label: "ร้านตัวแทน", icon: "partner" },
  { key: "catalog", label: "สินค้าและราคา", icon: "tag" }, { key: "tiers", label: "ระดับราคา", icon: "star" }, { key: "settings", label: "ตั้งค่า", icon: "settings" },
];
const STATUS_CLS: Record<DealerOrderStatus, string> = {
  pending: "bg-amber-50 text-amber-700", confirmed: "bg-emerald-50 text-emerald-700", rejected: "bg-rose-50 text-rose-700", cancelled: "bg-slate-100 text-slate-500",
};
const BADGE_CLS: Record<StockBadge, string> = { ok: "bg-emerald-50 text-emerald-700", low: "bg-amber-50 text-amber-700", out: "bg-rose-50 text-rose-700", unknown: "bg-slate-100 text-slate-500" };
const baht = (v: number | null | undefined) => (v == null ? "-" : `฿${Number(v).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
const when = (d: string | null) => (d ? new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "-");

export default function DealersPage() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("orders");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tierView, setTierView] = useState("");
  const mayView = can("dealers.manage");

  const load = useCallback(async (tier = tierView) => {
    setLoading(true); setErr(null);
    try {
      const r = await apiFetch(`/api/dealers${tier ? `?tier=${tier}` : ""}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j.data as Data);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, [tierView]);
  useEffect(() => { if (permsReady && mayView) void load(); }, [permsReady, mayView, load]);

  /** ส่งคำสั่ง → โหลดใหม่ · คืนผล (null = พลาด แจ้งแล้ว) */
  const act = useCallback(async (body: Record<string, unknown>, okMsg?: string, undo?: Record<string, unknown>) => {
    try {
      const r = await apiFetch("/api/dealers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      if (okMsg) {
        if (undo) toast.undo(okMsg, () => void act(undo, "ย้อนกลับแล้ว"));
        else toast.success(okMsg);
      }
      void load();
      return j as Record<string, unknown>;
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return null; }
  }, [load, toast]);

  if (permsReady && !mayView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับคนที่มีสิทธิ์จัดการตัวแทนจำหน่าย (dealers.manage)" /></PlaygroundShell>;
  const pending = data?.orders.filter((o) => o.status === "pending").length ?? 0;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ตัวแทนจำหน่าย</h1>
          <p className="text-sm text-slate-500">ตัวแทนสั่งซื้อเองผ่านไลน์ ด้วยราคาส่งของตัวเอง · ยืนยันที่นี่แล้วระบบเปิดใบขายและจองสต็อกให้</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {TABS.map((x) => (
            <button key={x.key} type="button" onClick={() => setTab(x.key)}
              className={`flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm ${tab === x.key ? "border-blue-600 font-semibold text-blue-700" : "border-transparent text-slate-500"}`}>
              <Icon name={x.icon} /> {x.label}
              {x.key === "orders" && pending > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[11px] text-white">{pending}</span>}
            </button>
          ))}
        </nav>
        {!data && loading ? <LoadingState /> : !data ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{err} <button type="button" onClick={() => void load()} className="ml-2 underline">ลองใหม่</button></div>
        ) : tab === "orders" ? <OrdersTab data={data} loading={loading} act={act} />
          : tab === "accounts" ? <AccountsTab data={data} loading={loading} act={act} />
          : tab === "catalog" ? <CatalogTab data={data} act={act} tierView={data.catalog_tier_id ?? ""} setTierView={(t) => { setTierView(t); void load(t); }} />
          : tab === "tiers" ? <TiersTab data={data} act={act} />
          : <SettingsTab data={data} act={act} />}
      </div>
    </PlaygroundShell>
  );
}

type Act = (body: Record<string, unknown>, okMsg?: string, undo?: Record<string, unknown>) => Promise<Record<string, unknown> | null>;

/* ── คำสั่งซื้อ ───────────────────────────────────────── */
function OrdersTab({ data, loading, act }: { data: Data; loading: boolean; act: Act }) {
  const [open, setOpen] = useState<DealerOrder | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = data.orders as unknown as (DealerOrder & Record<string, unknown>)[];
  const columns = useMemo<ColumnDef<DealerOrder & Record<string, unknown>>[]>(() => [
    { accessorKey: "order_no", header: "เลขที่", cell: ({ row }) => <span className="font-medium">{row.original.order_no}</span> },
    { accessorKey: "shop", header: "ร้าน" },
    { accessorKey: "created_at", header: "สั่งเมื่อ", cell: ({ row }) => when(row.original.created_at) },
    { id: "items", header: "รายการ", cell: ({ row }) => `${row.original.lines.length} รายการ · ${row.original.lines.reduce((a, l) => a + l.qty, 0).toLocaleString()} ชิ้น` },
    { accessorKey: "total", header: "ยอด", cell: ({ row }) => <span className="tabular-nums">{baht(row.original.total)}</span> },
    { accessorKey: "status", header: "สถานะ", cell: ({ row }) => <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[row.original.status]}`}>{DEALER_ORDER_STATUS_TEXT[row.original.status]}</span> },
    { accessorKey: "bill_no", header: "ใบขาย", cell: ({ row }) => row.original.bill_no ?? "-" },
  ], []);
  const views = useMemo<DataTableView[]>(() => [
    { id: "pending", label: "รอยืนยัน", filter: (r) => r.status === "pending" },
    { id: "confirmed", label: "ยืนยันแล้ว", filter: (r) => r.status === "confirmed" },
    { id: "closed", label: "ไม่รับ/ยกเลิก", filter: (r) => r.status === "rejected" || r.status === "cancelled" },
    { id: "all", label: "ทั้งหมด" },
  ], []);
  async function confirm(o: DealerOrder) {
    setBusy(true);
    const r = await act({ action: "order_confirm", id: o.id }, `ยืนยัน ${o.order_no} แล้ว — เปิดใบขายและจองสต็อกให้แล้ว`, { action: "order_reopen", id: o.id });
    setBusy(false);
    if (r) setOpen(null);
  }
  return (
    <>
      <DataTable<DealerOrder & Record<string, unknown>> tableId="dealer-orders" data={rows} columns={columns} loading={loading} views={views}
        searchPlaceholder="ค้นเลขที่ / ร้าน" searchableKeys={["order_no", "shop"]} onRowClick={(r) => { setOpen(r); setRejecting(false); setReason(""); }}
        emptyMessage="ยังไม่มีคำสั่งซื้อจากตัวแทน — เปิดร้านเป็นตัวแทนในแท็บร้านตัวแทน แล้วส่งลิงก์ไลน์จากแท็บตั้งค่าให้ร้าน" />
      <ERPModal open={!!open} onClose={() => setOpen(null)} title={open ? `คำสั่งซื้อ ${open.order_no} · ${open.shop}` : ""} size="md"
        footer={open && <div className="flex flex-wrap justify-end gap-2">
          {open.status === "pending" && !rejecting && <>
            <button type="button" onClick={() => setRejecting(true)} className="h-9 rounded-lg border border-rose-200 px-4 text-sm text-rose-700">ไม่รับ</button>
            <button type="button" disabled={busy} onClick={() => void confirm(open)} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? "กำลังเปิดใบขาย…" : "ยืนยัน (เปิดใบขาย + จองสต็อก)"}</button>
          </>}
          {open.status === "pending" && rejecting && <>
            <button type="button" onClick={() => setRejecting(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">กลับ</button>
            <button type="button" disabled={!reason.trim()} onClick={async () => { if (await act({ action: "order_reject", id: open.id, reason }, `ไม่รับ ${open.order_no} แล้ว`, { action: "order_reopen", id: open.id })) setOpen(null); }}
              className="h-9 rounded-lg bg-rose-600 px-4 text-sm font-medium text-white disabled:opacity-50">ยืนยันไม่รับ</button>
          </>}
          {(open.status === "confirmed" || open.status === "rejected") && (
            <button type="button" onClick={async () => {
              if (open.status === "confirmed" && !window.confirm(`ย้อน ${open.order_no} กลับเป็นรอยืนยัน?\nระบบจะยกเลิกใบขาย ${open.bill_no ?? ""} และคืนการจองสต็อก (ทำได้ถ้ายังไม่จัดส่ง)`)) return;
              if (await act({ action: "order_reopen", id: open.id }, "ย้อนกลับเป็นรอยืนยันแล้ว")) setOpen(null);
            }} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ย้อนกลับเป็นรอยืนยัน</button>
          )}
        </div>}>
        {open && <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CLS[open.status]}`}>{DEALER_ORDER_STATUS_TEXT[open.status]}</span>
            <span>สั่ง {when(open.created_at)}</span>{open.tier_name && <span>ระดับ {open.tier_name}</span>}
            {open.decided_by_name && <span>โดย {open.decided_by_name} · {when(open.decided_at)}</span>}
            {open.bill_no && <span>ใบขาย <b>{open.bill_no}</b></span>}
          </div>
          <table className="w-full text-left">
            <thead className="text-xs text-slate-500"><tr><th className="py-1">สินค้า</th><th className="text-right">จำนวน</th><th className="text-right">ราคา/ชิ้น</th><th className="text-right">รวม</th></tr></thead>
            <tbody>{open.lines.map((l, i) => (
              <tr key={i} className="border-t border-slate-100"><td className="py-1.5"><div className="font-medium">{l.sku_code}</div><div className="text-xs text-slate-500">{l.name}</div></td>
                <td className="text-right tabular-nums">{l.qty}</td><td className="text-right tabular-nums">{baht(l.unit_price)}{l.list_price && l.list_price > l.unit_price ? <div className="text-[11px] text-slate-400 line-through">{baht(l.list_price)}</div> : null}</td>
                <td className="text-right tabular-nums">{baht(l.qty * l.unit_price)}</td></tr>
            ))}</tbody>
            <tfoot><tr className="border-t border-slate-200 font-semibold"><td colSpan={3} className="py-1.5 text-right">รวม (รวม VAT)</td><td className="text-right tabular-nums">{baht(open.total)}</td></tr></tfoot>
          </table>
          {open.note && <p className="rounded-lg bg-slate-50 p-2 text-slate-600">หมายเหตุจากร้าน: {open.note}</p>}
          {open.reject_reason && <p className="rounded-lg bg-rose-50 p-2 text-rose-700">เหตุผลที่ไม่รับ: {open.reject_reason}</p>}
          {open.status === "pending" && !rejecting && <p className="text-xs text-slate-500">ยืนยันแล้วระบบเปิดใบขายจาก {data.settings.company_name ?? "-"} · จองสต็อกคลัง {data.settings.warehouse_name ?? "-"} · ใบขายจัดส่ง/ตัดสต็อกตามขั้นตอนเดิมที่หน้าใบขาย</p>}
          {rejecting && <div><label className="text-xs text-slate-600">เหตุผลที่ไม่รับ (ร้านจะเห็นในไลน์)</label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="mt-1 h-20 w-full rounded-lg border border-slate-200 p-2" placeholder="สินค้าบางรายการหมด รบกวนสั่งใหม่โดยตัด LM-88 ออก" /></div>}
        </div>}
      </ERPModal>
    </>
  );
}

/* ── ร้านตัวแทน ───────────────────────────────────────── */
function AccountsTab({ data, loading, act }: { data: Data; loading: boolean; act: Act }) {
  const [addTier, setAddTier] = useState(data.tiers.find((t) => t.is_active)?.id ?? "");
  const tiers = data.tiers.filter((t) => t.is_active);
  const rows = data.accounts as unknown as (DealerAccountRow & Record<string, unknown>)[];
  const columns = useMemo<ColumnDef<DealerAccountRow & Record<string, unknown>>[]>(() => [
    { accessorKey: "shop", header: "ร้าน", cell: ({ row }) => <div><div className="font-medium">{row.original.shop}</div><div className="text-xs text-slate-500">{row.original.code}</div></div> },
    { id: "tier", header: "ระดับราคา", cell: ({ row }) => (
      <select value={row.original.tier_id ?? ""} onClick={(e) => e.stopPropagation()}
        onChange={(e) => void act({ action: "account_save", id: row.original.id, shop: row.original.shop, tier_id: e.target.value || null }, `เปลี่ยนระดับ ${row.original.shop} แล้ว`, { action: "account_save", id: row.original.id, tier_id: row.original.tier_id })}
        className="h-8 rounded-md border border-slate-200 px-2 text-sm">
        <option value="">ราคากลาง (ไม่ลด)</option>
        {data.tiers.map((t) => <option key={t.id} value={t.id} disabled={!t.is_active}>{t.name} −{t.discount_pct}%{t.is_active ? "" : " (ปิด)"}</option>)}
      </select>) },
    { accessorKey: "line_linked", header: "ไลน์ที่ผูก", cell: ({ row }) => row.original.line_linked ? `${row.original.line_linked} คน` : <span className="text-amber-700">ยังไม่ผูก — ส่ง QR ร้านให้</span> },
    { accessorKey: "credit_limit", header: "วงเงิน", cell: ({ row }) => baht(row.original.credit_limit) },
    { accessorKey: "is_active", header: "สถานะ", cell: ({ row }) => row.original.is_active ? <span className="text-emerald-700">เปิดสั่งซื้อ</span> : <span className="text-slate-400">ปิดอยู่</span> },
  ], [act, data.tiers]);
  const actions = useMemo<RowAction<DealerAccountRow & Record<string, unknown>>[]>(() => [
    { label: "ปิด/เปิดสั่งซื้อ", onClick: (r) => void act({ action: "account_save", id: r.id, shop: r.shop, is_active: !r.is_active }, r.is_active ? `ปิดตัวแทน ${r.shop} แล้ว` : `เปิดตัวแทน ${r.shop} แล้ว`, { action: "account_save", id: r.id, is_active: r.is_active }) },
  ], [act]);
  const views = useMemo<DataTableView[]>(() => [
    { id: "on", label: "เปิดอยู่", filter: (r) => r.is_active === true }, { id: "nolink", label: "ยังไม่ผูกไลน์", filter: (r) => !r.line_linked }, { id: "off", label: "ปิดแล้ว", filter: (r) => r.is_active !== true }, { id: "all", label: "ทั้งหมด" },
  ], []);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="min-w-[240px] flex-1"><label className="text-xs text-slate-600">เพิ่มร้านเป็นตัวแทน (เลือกได้หลายร้าน)</label>
          <CustomerPicker value={null} placeholder="ค้นร้านจากทะเบียนลูกค้า…" exclude={data.accounts.filter((a) => a.is_active).map((a) => a.partner_id)}
            onChange={(v) => { if (v) void act({ action: "account_add", partner_ids: [v.id], tier_id: addTier || null }, `เพิ่ม ${v.name} เป็นตัวแทนแล้ว`); }}
            onPickMany={(vs) => void act({ action: "account_add", partner_ids: vs.map((v) => v.id), tier_id: addTier || null }, `เพิ่ม ${vs.length} ร้านเป็นตัวแทนแล้ว`)} /></div>
        <div><label className="text-xs text-slate-600">ระดับเริ่มต้น</label>
          <select value={addTier} onChange={(e) => setAddTier(e.target.value)} className="block h-10 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="">ราคากลาง (ไม่ลด)</option>{tiers.map((t) => <option key={t.id} value={t.id}>{t.name} −{t.discount_pct}%</option>)}
          </select></div>
      </div>
      <DataTable<DealerAccountRow & Record<string, unknown>> tableId="dealer-accounts" data={rows} columns={columns} loading={loading} views={views} rowActions={actions}
        searchPlaceholder="ค้นชื่อร้าน / รหัส" searchableKeys={["shop", "code"]} emptyMessage="ยังไม่มีร้านตัวแทน — เลือกร้านจากช่องด้านบน" />
      <p className="text-xs text-slate-500">ร้านต้องผูกไลน์กับบริษัทก่อน (สแกน QR ร้านจากหน้าจัดการ LINE) ถึงจะเปิดหน้าสั่งซื้อได้ · ปิดสั่งซื้อ = ร้านเปิดหน้าไม่ได้ทันที คำสั่งซื้อเก่ายังอยู่</p>
    </div>
  );
}

/* ── สินค้าและราคา ───────────────────────────────────── */
function CatalogTab({ data, act, tierView, setTierView }: { data: Data; act: Act; tierView: string; setTierView: (t: string) => void }) {
  const [picker, setPicker] = useState(false);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const tier = data.tiers.find((t) => t.id === tierView) ?? null;
  const savePrice = async (skuId: string, code: string, old: number | null, raw: string) => {
    const next = raw.trim() === "" ? null : Number(raw.replace(/,/g, ""));
    if (next === old || (next !== null && !Number.isFinite(next))) return;
    if (!tier) { return; }
    await act({ action: "price_set", tier_id: tier.id, sku_id: skuId, code, price: next }, next === null ? `${code} กลับไปใช้ส่วนลดระดับแล้ว` : `ตั้งราคาพิเศษ ${code} แล้ว`, { action: "price_set", tier_id: tier.id, sku_id: skuId, code, price: old });
    setEdit((e) => { const n = { ...e }; delete n[skuId]; return n; });
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setPicker(true)} className="flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white"><Icon name="add" /> เพิ่มรุ่นที่เปิดให้ตัวแทน</button>
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">ดูราคาของระดับ
          <select value={tierView} onChange={(e) => setTierView(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2">
            {data.tiers.length === 0 && <option value="">ยังไม่มีระดับ</option>}
            {data.tiers.map((t) => <option key={t.id} value={t.id}>{t.name} −{t.discount_pct}%</option>)}
          </select></label>
      </div>
      {!tier && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">ยังไม่มีระดับราคา — สร้างที่แท็บ "ระดับราคา" ก่อน แล้วค่อยตั้งราคาพิเศษรายสินค้า</p>}
      {data.catalog.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">ยังไม่ได้เปิดสินค้าให้ตัวแทน — กด "เพิ่มรุ่นที่เปิดให้ตัวแทน"</div>
        : data.catalog.map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 p-3">
              {p.image_url ? <img src={p.image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-slate-100" />}
              <div className="min-w-0"><div className="font-medium">{p.name}</div><div className="text-xs text-slate-500">{p.code} · {p.skus.length} แบบ</div></div>
              <button type="button" onClick={() => void act({ action: "catalog_active", parent_id: p.id, code: p.code, is_active: false }, `ซ่อน ${p.code} จากตัวแทนแล้ว`, { action: "catalog_active", parent_id: p.id, code: p.code, is_active: true })}
                className="ml-auto h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600">ซ่อนจากตัวแทน</button>
            </div>
            <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="px-3 py-1.5 text-left">แบบ</th><th className="text-right">ราคากลาง</th><th className="text-right">ราคาตัวแทน</th><th className="px-2 text-right">ราคาพิเศษ{tier ? ` (${tier.name})` : ""}</th><th className="text-right">พร้อมขาย</th><th className="px-3 text-left">ตัวแทนเห็น</th></tr></thead>
              <tbody>{p.skus.map((s) => {
                const old = s.special ? s.price : null;
                const base = dealerUnitPrice(s.list_price, tier?.discount_pct ?? 0);
                return (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="px-3 py-1.5"><div className="font-medium">{s.code}</div><div className="text-xs text-slate-500">{s.color ?? s.name}</div></td>
                    <td className="text-right tabular-nums">{s.list_price ? baht(s.list_price) : <span className="text-rose-600">ไม่มี</span>}</td>
                    <td className="text-right tabular-nums">{s.price === null ? <span className="text-rose-600">ขายไม่ได้</span> : baht(s.price)}{s.special && <div className="text-[11px] text-blue-600">ราคาพิเศษ</div>}</td>
                    <td className="px-2 text-right">
                      <MoneyInput value={edit[s.id] ?? (old == null ? "" : String(old))} onChange={(v) => setEdit((e) => ({ ...e, [s.id]: v }))} disabled={!tier}
                        onBlur={() => { if (s.id in edit) void savePrice(s.id, s.code, old, edit[s.id]); }} placeholder={base == null ? "ใส่ราคา" : `ใช้ ${baht(base)}`} className="h-8 w-28 rounded-md border border-slate-200 px-2 text-right" />
                    </td>
                    <td className="text-right tabular-nums">{s.available == null ? <span className="text-slate-400">ไม่มีข้อมูล</span> : s.available.toLocaleString()}</td>
                    <td className="px-3"><span className={`rounded px-1.5 py-0.5 text-xs ${BADGE_CLS[s.badge]}`}>{s.price === null ? "ไม่แสดง" : STOCK_BADGE_TEXT[s.badge]}</span></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          </div>
        ))}
      {data.catalog_hidden.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm"><summary className="cursor-pointer text-slate-600">ซ่อนจากตัวแทนอยู่ {data.catalog_hidden.length} รุ่น</summary>
          <ul className="mt-2 space-y-1">{data.catalog_hidden.map((h) => (
            <li key={h.id} className="flex items-center gap-2"><span className="font-medium">{h.code}</span><span className="text-slate-500">{h.name}</span>
              <button type="button" onClick={() => void act({ action: "catalog_active", parent_id: h.id, code: h.code, is_active: true }, `เปิด ${h.code} ให้ตัวแทนแล้ว`)} className="ml-auto h-7 rounded border border-slate-200 px-2 text-xs">เปิดคืน</button></li>
          ))}</ul></details>
      )}
      <p className="text-xs text-slate-500">ราคาตัวแทน = ราคาพิเศษ (ถ้าใส่) ไม่งั้น = ราคากลางลดตาม % ของระดับ · ลบตัวเลขในช่องราคาพิเศษ = กลับไปใช้ส่วนลดระดับ · ยอดพร้อมขาย = คงเหลือ − จอง ในคลัง {data.settings.warehouse_name ?? "-"} (ตัวแทนเห็นแค่ป้าย)</p>
      <ParentSkuMultiPickerModal open={picker} onClose={() => setPicker(false)} title="เลือกรุ่นที่เปิดให้ตัวแทนสั่ง" excludeCodes={data.catalog.map((p) => p.code)}
        onConfirm={(items) => { setPicker(false); if (items.length) void act({ action: "catalog_add", parent_ids: items.map((i) => i.id) }, `เปิด ${items.length} รุ่นให้ตัวแทนแล้ว`); }} />
    </div>
  );
}

/* ── ระดับราคา ───────────────────────────────────────── */
function TiersTab({ data, act }: { data: Data; act: Act }) {
  const [form, setForm] = useState<{ id?: string; name: string; discount_pct: string; note: string; sort_order: string } | null>(null);
  const used = (id: string) => data.accounts.filter((a) => a.tier_id === id && a.is_active).length;
  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setForm({ name: "", discount_pct: "", note: "", sort_order: String(data.tiers.length + 1) })} className="flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white"><Icon name="add" /> เพิ่มระดับ</button>
      {data.tiers.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">ยังไม่มีระดับราคา — เช่น Gold ลด 35% · Silver ลด 25%</div> : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {data.tiers.map((t) => (
            <div key={t.id} className={`flex flex-wrap items-center gap-3 p-3 ${t.is_active ? "" : "opacity-60"}`}>
              <div className="min-w-0 flex-1"><div className="font-medium">{t.name} <span className="text-blue-700">−{t.discount_pct}%</span>{!t.is_active && <span className="ml-2 text-xs text-slate-500">(ปิดใช้งาน)</span>}</div>
                <div className="text-xs text-slate-500">{used(t.id)} ร้านใช้อยู่{t.note ? ` · ${t.note}` : ""}</div></div>
              <button type="button" onClick={() => setForm({ id: t.id, name: t.name, discount_pct: String(t.discount_pct), note: t.note ?? "", sort_order: String(t.sort_order) })} className="h-8 rounded-lg border border-slate-200 px-3 text-xs">แก้ไข</button>
              <button type="button" onClick={() => void act({ action: "tier_active", id: t.id, name: t.name, is_active: !t.is_active }, t.is_active ? `ปิดระดับ ${t.name} แล้ว (ร้านในระดับนี้กลับไปใช้ราคากลาง)` : `เปิดระดับ ${t.name} แล้ว`, { action: "tier_active", id: t.id, name: t.name, is_active: t.is_active })}
                className="h-8 rounded-lg border border-slate-200 px-3 text-xs">{t.is_active ? "ปิดใช้งาน" : "เปิดคืน"}</button>
            </div>
          ))}
        </div>
      )}
      <ERPModal open={!!form} onClose={() => setForm(null)} title={form?.id ? "แก้ไขระดับ" : "เพิ่มระดับ"} size="sm"
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ยกเลิก</button>
          <button type="button" onClick={async () => { if (form && await act({ action: "tier_save", ...form, discount_pct: Number(form.discount_pct || 0), sort_order: Number(form.sort_order || 0) }, form.id ? "บันทึกระดับแล้ว" : "เพิ่มระดับแล้ว", form.id ? { action: "tier_save", ...(data.tiers.find((t) => t.id === form.id) ?? {}) } : undefined)) setForm(null); }}
            className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white">บันทึก</button></div>}>
        {form && <div className="space-y-3 text-sm">
          <label className="block"><span className="text-xs text-slate-600">ชื่อระดับ</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Gold" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3" /></label>
          <label className="block"><span className="text-xs text-slate-600">ส่วนลดจากราคากลาง (%)</span><MoneyInput value={form.discount_pct} onChange={(v) => setForm({ ...form, discount_pct: v })} placeholder="35" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-right" /></label>
          <label className="block"><span className="text-xs text-slate-600">หมายเหตุ</span><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="ยอดสั่งขั้นต่ำ 50,000 / เดือน" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3" /></label>
          <label className="block"><span className="text-xs text-slate-600">ลำดับ</span><input inputMode="numeric" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value.replace(/\D/g, "") })} className="mt-1 h-10 w-24 rounded-lg border border-slate-200 px-3" /></label>
        </div>}
      </ERPModal>
    </div>
  );
}

/* ── ตั้งค่า ─────────────────────────────────────────── */
function SettingsTab({ data, act }: { data: Data; act: Act }) {
  const toast = useToast();
  const [wh, setWh] = useState(data.settings.warehouse_id ?? "");
  const [co, setCo] = useState(data.settings.company_id ?? "");
  const [low, setLow] = useState(String(data.settings.low_qty));
  const link = `https://liff.line.me/${liffId()}?me=dealer`;
  const dirty = wh !== (data.settings.warehouse_id ?? "") || co !== (data.settings.company_id ?? "") || low !== String(data.settings.low_qty);
  return (
    <div className="max-w-2xl space-y-4">
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <label className="block"><span className="text-xs text-slate-600">คลังที่ใช้โชว์สต็อกและจองของให้ตัวแทน</span>
          <select value={wh} onChange={(e) => setWh(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2">
            <option value="">— เลือกคลัง —</option>{data.warehouses.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></label>
        <label className="block"><span className="text-xs text-slate-600">บริษัทที่ออกใบขายให้ตัวแทน</span>
          <select value={co} onChange={(e) => setCo(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2">
            <option value="">— เลือกบริษัท —</option>{data.companies.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="block"><span className="text-xs text-slate-600">ขึ้นป้าย "เหลือน้อย" เมื่อพร้อมขายน้อยกว่า (ชิ้น)</span>
          <input inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value.replace(/\D/g, ""))} className="mt-1 h-10 w-28 rounded-lg border border-slate-200 px-3" /></label>
        <button type="button" disabled={!dirty || !wh || !co} onClick={() => void act({ action: "settings", warehouse_id: wh, company_id: co, low_qty: Number(low || 0) }, "บันทึกค่าตั้งแล้ว",
          { action: "settings", warehouse_id: data.settings.warehouse_id, company_id: data.settings.company_id, low_qty: data.settings.low_qty })}
          className="h-9 rounded-lg bg-blue-600 px-4 font-medium text-white disabled:opacity-50">บันทึก</button>
      </div>
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm">
        <div className="font-medium">ลิงก์หน้าสั่งซื้อในไลน์</div>
        <p className="text-slate-600">ส่งลิงก์นี้ให้ตัวแทนในแชตไลน์บริษัท (หรือเพิ่มเป็นปุ่มในเมนูไลน์ของลูกค้า) — เปิดได้เฉพาะไลน์ที่ผูกกับร้านที่เปิดเป็นตัวแทนแล้ว</p>
        <div className="flex gap-2"><input readOnly value={link} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs" />
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(link).then(() => toast.success("คัดลอกลิงก์แล้ว"), () => toast.error("คัดลอกไม่ได้ — กดค้างที่ช่องแล้วคัดลอกเอง")); }} className="h-9 rounded-lg border border-slate-200 px-3 text-xs">คัดลอก</button></div>
      </div>
    </div>
  );
}
