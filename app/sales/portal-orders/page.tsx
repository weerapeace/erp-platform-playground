"use client";

// ============================================================
// 🛒 คำสั่งซื้อจากลูกค้า (พอร์ทัลไลน์) — /sales/portal-orders · ดู so.view · ยืนยัน/ไม่รับ/รหัสลูกค้า so.create
//   ลูกค้าสั่งใน LIFF /a?me=portal&tab=order → ใบ "รอยืนยัน" → ยืนยัน = สร้างใบสั่งขายจริง (+ เปิดใบสั่งผลิตถ้าติ๊ก)
//   ไม่รับ = ต้องมีเหตุผล (ลูกค้าเห็น) · ย้อนเป็นรอยืนยันได้ · กรอง/จัดกลุ่มตามเดือนที่ลูกค้าอยากได้ + ยอดรวมรายเดือน
//   แท็บ "รหัสลูกค้า" = รหัสสินค้าของลูกค้าแต่ละร้าน (พิมพ์ทีละช่อง / วางจาก Excel · ว่าง = ลบ · ย้อนกลับได้)
//   API /api/portal-orders · โค้ด lib/customer-portal/order-staff.ts · คู่มือ docs/customer-portal-order.md
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { PlaygroundShell } from "@/components/playground-shell";
import { DataTable, type DataTableView } from "@/components/data-table";
import { useAuth, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ToneChip } from "@/components/tone-chip";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import type { CodeRow, CodeShop, StaffOrder } from "@/lib/customer-portal/order-staff";
import { PORTAL_ORDER_STATUS_TONE, parseCodePaste } from "@/lib/customer-portal/order-rules";

type Tab = "orders" | "codes";
const baht = (v: number | null | undefined) => (v == null ? "-" : `฿${Number(v).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
const when = (d: string | null) => (d ? new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "-");

async function post(body: Record<string, unknown>) {
  const r = await apiFetch("/api/portal-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  return j.data as Record<string, unknown>;
}

export default function PortalOrdersPage() {
  const { can, permsReady } = useAuth();
  const [tab, setTab] = useState<Tab>("orders");
  const mayView = can("so.view");
  if (permsReady && !mayView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับคนที่ดูใบสั่งขายได้ (so.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">คำสั่งซื้อจากลูกค้า (ไลน์)</h1>
          <p className="text-sm text-slate-500">ลูกค้าแบรนด์สั่งของผ่านพอร์ทัลในไลน์ · ยืนยัน = สร้างใบสั่งขายให้ · ลูกค้าแก้/ยกเลิกได้จนกว่าจะยืนยัน</p>
        </div>
        <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as Tab)} ariaLabel="คำสั่งซื้อจากลูกค้า"
          items={[{ key: "orders", label: "คำสั่งซื้อ", icon: "receipt" }, { key: "codes", label: "รหัสสินค้าของลูกค้า", icon: "tag" }]} />
        {permsReady && (tab === "orders" ? <OrdersTab canAct={can("so.create")} /> : <CodesTab canAct={can("so.create")} />)}
      </div>
    </PlaygroundShell>
  );
}

/* ── คำสั่งซื้อ ─────────────────────────────────────────── */

function OrdersTab({ canAct }: { canAct: boolean }) {
  const toast = useToast();
  const [orders, setOrders] = useState<StaffOrder[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState("");
  const [open, setOpen] = useState<StaffOrder | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [openMo, setOpenMo] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await apiFetch("/api/portal-orders");
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      const list = (j.data.orders ?? []) as StaffOrder[];
      setOrders(list);
      const want = new URLSearchParams(window.location.search).get("open");
      if (want) { const o = list.find((x) => x.id === want); if (o) setOpen(o); }
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = useCallback(async (body: Record<string, unknown>, okMsg: string, undo?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const d = await post(body);
      if (undo) toast.undo(okMsg, async () => { try { await post(undo); toast.success("ย้อนกลับแล้ว"); void load(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); } });
      else toast.success(okMsg);
      setOpen(null); void load();
      return d;
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return null; }
    finally { setBusy(false); }
  }, [load, toast]);

  const months = useMemo(() => [...new Set((orders ?? []).map((o) => o.want_month))].sort(), [orders]);
  const rows = useMemo(() => (orders ?? []).filter((o) => !month || o.want_month === month), [orders, month]);
  // ยอดรายเดือน (ไม่นับยกเลิก/ไม่รับ)
  const monthSum = useMemo(() => {
    const m = new Map<string, { label: string; pending: number; confirmed: number; pcs: number; total: number }>();
    for (const o of orders ?? []) {
      if (o.status === "cancelled" || o.status === "rejected") continue;
      const cur = m.get(o.want_month) ?? { label: o.want_month_label, pending: 0, confirmed: 0, pcs: 0, total: 0 };
      if (o.status === "pending") cur.pending++; else cur.confirmed++;
      cur.pcs += o.lines.reduce((s, l) => s + l.qty, 0); cur.total += o.total;
      m.set(o.want_month, cur);
    }
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [orders]);

  const columns = useMemo<ColumnDef<StaffOrder & Record<string, unknown>>[]>(() => [
    { accessorKey: "order_no", header: "เลขที่", cell: ({ row }) => <span className="font-medium">{row.original.order_no}</span> },
    { accessorKey: "shop", header: "ร้าน", cell: ({ row }) => <div><div>{row.original.shop}</div>{row.original.contact_name && <div className="text-xs text-slate-400">{row.original.contact_name}</div>}</div> },
    { accessorKey: "want_month", header: "อยากได้", cell: ({ row }) => <span>{row.original.want_month_label}{row.original.want_date ? <span className="block text-xs text-slate-400">{row.original.want_date}</span> : null}</span> },
    { id: "items", header: "รายการ", cell: ({ row }) => `${row.original.lines.length} · ${row.original.lines.reduce((s, l) => s + l.qty, 0).toLocaleString("th-TH")} ชิ้น` },
    { accessorKey: "total", header: "ยอด", cell: ({ row }) => baht(row.original.total) },
    { accessorKey: "status", header: "สถานะ", cell: ({ row }) => <ToneChip tone={PORTAL_ORDER_STATUS_TONE[row.original.status]} size="xs">{row.original.status_text}</ToneChip> },
    { accessorKey: "so_order_no", header: "ใบสั่งขาย", cell: ({ row }) => row.original.so_order_id
      ? <a href={`/sales/orders?open=${row.original.so_order_id}`} onClick={(e) => e.stopPropagation()} className="text-blue-600 hover:underline">{row.original.so_order_no}</a> : "-" },
    { accessorKey: "created_at", header: "ส่งเมื่อ", cell: ({ row }) => when(row.original.created_at) },
  ], []);
  const views = useMemo<DataTableView[]>(() => [
    { id: "pending", label: "รอยืนยัน", filter: (r) => r.status === "pending" },
    { id: "confirmed", label: "ยืนยันแล้ว", filter: (r) => r.status === "confirmed" },
    { id: "rejected", label: "ไม่รับ", filter: (r) => r.status === "rejected" },
    { id: "cancelled", label: "ลูกค้ายกเลิก", filter: (r) => r.status === "cancelled" },
    { id: "all", label: "ทั้งหมด" },
  ], []);

  if (err) return <ErrorState title="โหลดไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!orders && loading) return <LoadingState />;

  return (
    <div className="space-y-3">
      {monthSum.length > 0 && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-6">
          {monthSum.map(([k, s]) => (
            <button key={k} type="button" onClick={() => setMonth(month === k ? "" : k)}
              className={`rounded-xl border p-3 text-left ${month === k ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:border-blue-200"}`}>
              <div className="text-xs text-slate-500">{s.label}</div>
              <div className="text-lg font-semibold text-slate-900">{s.pcs.toLocaleString("th-TH")} ชิ้น</div>
              <div className="text-[11px] text-slate-500">{baht(s.total)} · รอ {s.pending} · ยืนยัน {s.confirmed}</div>
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="text-slate-600">เดือนที่อยากได้</label>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2">
          <option value="">ทุกเดือน</option>
          {months.map((m) => <option key={m} value={m}>{orders?.find((o) => o.want_month === m)?.want_month_label ?? m}</option>)}
        </select>
      </div>
      <DataTable<StaffOrder & Record<string, unknown>> tableId="portal-orders" data={rows as (StaffOrder & Record<string, unknown>)[]} columns={columns} loading={loading} views={views}
        searchPlaceholder="ค้นเลขที่ / ร้าน / ผู้สั่ง" searchableKeys={["order_no", "shop", "contact_name"]}
        onRowClick={(r) => { setOpen(r as StaffOrder); setRejecting(false); setReason(""); setOpenMo(true); }}
        emptyMessage="ยังไม่มีคำสั่งซื้อจากลูกค้า — ลูกค้าต้องผูกไลน์กับร้าน และร้านต้องเป็นลูกค้าประจำแบรนด์ก่อน" />

      <ERPModal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.order_no} · ${open.shop}` : ""} size="md"
        footer={open && canAct && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {open.status === "pending" && !rejecting && <>
              <label className="mr-auto flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={openMo} onChange={(e) => setOpenMo(e.target.checked)} /> เปิดใบสั่งผลิตให้เลย</label>
              <button type="button" onClick={() => setRejecting(true)} className="h-9 rounded-lg border border-rose-200 px-4 text-sm text-rose-700">ไม่รับ</button>
              <button type="button" disabled={busy} onClick={() => void act({ action: "confirm", id: open.id, open_mo: openMo }, `ยืนยัน ${open.order_no} แล้ว — สร้างใบสั่งขายให้แล้ว`, openMo ? undefined : { action: "reopen", id: open.id })}
                className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? "กำลังสร้างใบสั่งขาย…" : "ยืนยัน → สร้างใบสั่งขาย"}</button>
            </>}
            {open.status === "pending" && rejecting && <>
              <button type="button" onClick={() => setRejecting(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">กลับ</button>
              <button type="button" disabled={!reason.trim() || busy} onClick={() => void act({ action: "reject", id: open.id, reason }, `ไม่รับ ${open.order_no} แล้ว`, { action: "reopen", id: open.id })}
                className="h-9 rounded-lg bg-rose-600 px-4 text-sm font-medium text-white disabled:opacity-50">ยืนยันไม่รับ</button>
            </>}
            {(open.status === "confirmed" || open.status === "rejected") && (
              <button type="button" disabled={busy} onClick={() => void act({ action: "reopen", id: open.id }, `ย้อน ${open.order_no} เป็นรอยืนยันแล้ว`)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700">ย้อนเป็นรอยืนยัน</button>
            )}
          </div>
        )}>
        {open && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <ToneChip tone={PORTAL_ORDER_STATUS_TONE[open.status]}>{open.status_text}</ToneChip>
              <span className="text-slate-500">อยากได้ <b className="text-slate-800">{open.want_month_label}</b>{open.want_date ? ` · ${open.want_date}` : ""}</span>
              <span className="text-slate-500">ส่งโดย {open.contact_name ?? "ลูกค้า"} · {when(open.created_at)}</span>
            </div>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1">SKU</th><th>รหัสลูกค้า</th><th>สินค้า</th><th className="text-right">จำนวน</th><th className="text-right">ราคา</th></tr></thead>
              <tbody>
                {open.lines.map((l, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1 font-medium">{l.sku}</td><td className="text-slate-500">{l.my_code ?? "-"}</td><td>{l.name}</td>
                    <td className="text-right">{l.qty.toLocaleString("th-TH")}</td><td className="text-right">{l.unit_price == null ? <span className="text-amber-600">ยังไม่มีราคา</span> : baht(l.unit_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="text-right font-semibold">รวม {baht(open.total)} <span className="text-xs font-normal text-slate-400">(ก่อน VAT)</span></div>
            {open.note && <p className="rounded-lg bg-slate-50 p-2 text-slate-600">โน้ตจากลูกค้า: {open.note}</p>}
            {open.reject_reason && <p className="rounded-lg bg-rose-50 p-2 text-rose-700">เหตุผลที่ไม่รับ: {open.reject_reason}</p>}
            {open.decided_by_name && <p className="text-xs text-slate-400">จัดการโดย {open.decided_by_name} · {when(open.decided_at)}</p>}
            {open.so_order_id && <a href={`/sales/orders?open=${open.so_order_id}`} className="inline-flex items-center gap-1 text-blue-600 hover:underline"><Icon name="open" size={14} /> เปิดใบสั่งขาย {open.so_order_no}</a>}
            {open.status === "pending" && rejecting && (
              <label className="block"><span className="text-xs text-slate-600">เหตุผลที่ไม่รับ (ลูกค้าจะเห็นข้อความนี้)</span>
                <textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5" /></label>
            )}
            {open.status === "pending" && !rejecting && open.lines.some((l) => l.unit_price == null) && (
              <p className="text-xs text-amber-700">มีรายการที่ยังไม่มีราคา — ยืนยันแล้วไปเติมราคาในใบสั่งขายได้</p>
            )}
            {open.status === "confirmed" && <p className="text-xs text-slate-400">ย้อนได้เฉพาะตอนใบสั่งขายยังไม่เปิดใบสั่งผลิต/ยังไม่ส่งของ (ระบบยกเลิกใบสั่งขายให้)</p>}
            {!canAct && <p className="text-xs text-slate-400">ดูได้อย่างเดียว — ต้องมีสิทธิ์สร้างใบสั่งขาย (so.create) ถึงจะยืนยัน/ไม่รับได้</p>}
          </div>
        )}
      </ERPModal>
    </div>
  );
}

/* ── รหัสสินค้าของลูกค้า ───────────────────────────────── */

function CodesTab({ canAct }: { canAct: boolean }) {
  const toast = useToast();
  const [shops, setShops] = useState<CodeShop[]>([]);
  const [pid, setPid] = useState("");
  const [rows, setRows] = useState<CodeRow[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [paste, setPaste] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (want = pid) => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/portal-orders?view=codes${want ? `&partner_id=${want}` : ""}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setShops(j.data.shops); setPid(j.data.partner_id ?? ""); setRows(j.data.rows); setEdits({});
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [pid]);
  useEffect(() => { void load(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(async (pairs: { sku: string; code: string }[]) => {
    if (!pairs.length) return;
    setBusy(true);
    try {
      const d = await post({ action: "codes_save", partner_id: pid, pairs }) as { changed: number; undo: { sku: string; code: string }[]; unknown: string[] };
      if (d.unknown.length) toast.warning(`ไม่พบ SKU ในแบรนด์ของร้านนี้ ${d.unknown.length} รายการ: ${d.unknown.slice(0, 5).join(", ")}`);
      if (d.changed) toast.undo(`บันทึกรหัส ${d.changed} รายการแล้ว`, async () => {
        try { await post({ action: "codes_save", partner_id: pid, pairs: d.undo }); toast.success("ย้อนกลับแล้ว"); void load(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
      });
      else if (!d.unknown.length) toast.info("ไม่มีรหัสที่เปลี่ยน");
      setPaste(""); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  }, [load, pid, toast]);

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !k || [r.sku, r.name, r.my_code ?? ""].some((s) => s.toLowerCase().includes(k)));
  }, [rows, q]);
  const dirty = Object.entries(edits).filter(([sku, v]) => (rows ?? []).find((r) => r.sku === sku)?.my_code !== (v.trim() || null));
  const filled = (rows ?? []).filter((r) => r.my_code).length;

  if (err) return <ErrorState title="โหลดไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!rows) return <LoadingState />;
  if (!shops.length) return <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">ยังไม่มีร้านที่เป็นลูกค้าประจำแบรนด์ — ตั้งที่หน้าแบรนด์ก่อน</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
        <label className="block"><span className="text-xs text-slate-600">ร้าน</span>
          <select value={pid} onChange={(e) => void load(e.target.value)} className="mt-1 block h-10 min-w-[220px] rounded-lg border border-slate-200 px-2">
            {shops.map((s) => <option key={s.id} value={s.id}>{s.name}{s.code ? ` (${s.code})` : ""}</option>)}
          </select></label>
        <span className="pb-2 text-xs text-slate-500">ตั้งรหัสแล้ว {filled}/{rows.length} รายการ · ลูกค้าแก้เองในไลน์ได้ด้วย</span>
        <div className="relative ml-auto min-w-[200px]"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้น SKU / ชื่อ / รหัสลูกค้า" className="h-10 w-full rounded-lg border border-slate-200 px-3" /></div>
      </div>

      {canAct && (
        <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">วางจาก Excel (2 คอลัมน์: SKU · รหัสลูกค้า)</summary>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder={"GG-TOTE-BLK\tC-1001\nGG-TOTE-NAT\tC-1002"} className="mt-2 w-full rounded-lg border border-slate-200 p-2 font-mono text-xs" />
          <div className="mt-2 flex items-center gap-2">
            <button type="button" disabled={busy || !parseCodePaste(paste).length} onClick={() => void save(parseCodePaste(paste))} className="h-9 rounded-lg bg-blue-600 px-4 text-white disabled:opacity-50">บันทึก {parseCodePaste(paste).length} รายการ</button>
            <span className="text-xs text-slate-500">ช่องรหัสว่าง = ลบรหัสของ SKU นั้น</span>
          </div>
        </details>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500"><tr><th className="w-12 p-2" /><th className="p-2">SKU</th><th className="p-2">สินค้า</th><th className="w-56 p-2">รหัสของลูกค้า</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.sku_id} className="border-b border-slate-100 last:border-0">
                <td className="p-2">{r.image_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={r.image_url} alt="" loading="lazy" className="h-9 w-9 rounded object-cover" /> : <div className="h-9 w-9 rounded bg-slate-100" />}</td>
                <td className="p-2 font-medium">{r.sku}{r.is_new && <ToneChip tone="success" size="xs" className="ml-1">ใหม่</ToneChip>}</td>
                <td className="p-2 text-slate-600">{r.name}{r.color ? ` · ${r.color}` : ""}</td>
                <td className="p-2">{canAct
                  ? <input value={edits[r.sku] ?? r.my_code ?? ""} maxLength={60} onChange={(e) => setEdits((p) => ({ ...p, [r.sku]: e.target.value }))} placeholder="—" className="h-8 w-full rounded-md border border-slate-200 px-2" />
                  : (r.my_code ?? "-")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canAct && dirty.length > 0 && (
        <div className="sticky bottom-3 flex justify-end">
          <button type="button" disabled={busy} onClick={() => void save(dirty.map(([sku, code]) => ({ sku, code })))} className="h-10 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white shadow-lg disabled:opacity-50">บันทึกทั้งหมด ({dirty.length})</button>
        </div>
      )}
    </div>
  );
}
