"use client";
// พอร์ทัลลูกค้า — ส่วน "สั่งของ" · หลังบ้าน lib/customer-portal/order-server.ts · กติกา lib/customer-portal/order-rules.ts · คู่มือ docs/customer-portal-order.md
// เจ้าของเลือก 2026-12-03 (widget 3 รอบ): เลือกเดือนที่อยากได้ของก่อน → ตารางสินค้ามีรูป เรียงได้ (PC) / การ์ด (มือถือ) · ตะกร้าขวามือบน PC
//   รหัสของคุณแทน SKU (แตะดินสอแก้ได้) · +20 / −10 / พิมพ์เอง · ป้าย "ใหม่" · สั่งซ้ำจากใบสั่งขายเก่า · ใบที่ส่งแล้ว แก้/ยกเลิก/ย้อนได้จนกว่าพนักงานยืนยัน
//   readOnly (พนักงาน/แอดมินดูแทน) = ซ่อนปุ่มทำรายการทั้งหมด
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import type { OrderCatalogItem } from "@/lib/customer-portal/order-catalog";
import type { PortalOrderView, ReorderSource } from "@/lib/customer-portal/order-server";
import { cartTotal, monthLabel, type SortKey } from "@/lib/customer-portal/order-rules";
import { CartPanel, CatalogCards, CatalogTable, OrderCards, ReorderList, baht, sortCatalog } from "./order-parts";
import type { PortalSectionProps } from "./types";

type Data = {
  ready: true; no_brand: boolean; months: { value: string; label: string; short: string }[]; this_month: string;
  catalog: OrderCatalogItem[]; orders: PortalOrderView[]; history: ReorderSource[]; has_price: boolean;
};
type Tab = "shop" | "reorder" | "mine";
type Cart = Record<string, number>;
type Draft = { month: string; cart: Cart; date: string; note: string; editing: { id: string; no: string } | null };
const LS_KEY = "portal.order.draft.v1";
const EMPTY: Draft = { month: "", cart: {}, date: "", note: "", editing: null };

function readDraft(): Draft {
  try { const raw = localStorage.getItem(LS_KEY); return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) } : EMPTY; } catch { return EMPTY; }
}
function writeDraft(d: Draft) { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch { /* โหมดส่วนตัว — ไม่เป็นไร */ } }

export function OrderSection({ data, readOnly, call, reload }: PortalSectionProps) {
  const d = data as Data;
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("shop");
  const [draft, setDraftState] = useState<Draft>(EMPTY);
  const [pickMonth, setPickMonth] = useState(false);
  const [q, setQ] = useState("");
  const [onlyNew, setOnlyNew] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "code", dir: 1 });
  const [cartOpen, setCartOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // ร่างตะกร้าจำไว้ในเครื่อง (สลับแท็บล่าง/ปิดหน้าแล้วไม่หาย) · เดือนที่หมดช่วงแล้วต้องเลือกใหม่
  useEffect(() => {
    const r = readDraft();
    const valid = new Set(d.catalog.map((c) => c.id));
    const cart = Object.fromEntries(Object.entries(r.cart).filter(([id, n]) => valid.has(id) && n > 0));
    const month = r.editing || d.months.some((m) => m.value === r.month) ? r.month : "";
    setDraftState({ ...r, cart, month });
  }, [d.catalog, d.months]);
  const setDraft = useCallback((fn: (p: Draft) => Draft) => setDraftState((p) => { const n = fn(p); writeDraft(n); return n; }), []);
  const setQty = useCallback((id: string, qty: number) => setDraft((p) => {
    const cart = { ...p.cart };
    if (qty > 0) cart[id] = qty; else delete cart[id];
    return { ...p, cart };
  }), [setDraft]);

  const byId = useMemo(() => new Map(d.catalog.map((c) => [c.id, c])), [d.catalog]);
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    const list = d.catalog.filter((c) => (!onlyNew || c.is_new) && (!k || [c.code, c.sku, c.name, c.color ?? ""].some((s) => s.toLowerCase().includes(k))));
    return sortCatalog(list, sort.key, sort.dir);
  }, [d.catalog, q, onlyNew, sort]);
  const cartCount = Object.keys(draft.cart).length;
  const cartSum = cartTotal(Object.entries(draft.cart).map(([id, n]) => ({ qty: n, unit_price: byId.get(id)?.price ?? null })));
  const pending = d.orders.filter((o) => o.status === "pending").length;
  const newCount = d.catalog.filter((c) => c.is_new).length;
  const month = draft.month;
  const mLabel = d.months.find((m) => m.value === month)?.label ?? monthLabel(month);

  const saveCode = useCallback(async (it: OrderCatalogItem, code: string) => {
    try {
      const r = await call("set_my_code", { sku_id: it.id, code }) as { before: string | null; after: string | null };
      if (r.before === r.after) return;
      toast.undo(r.after ? `ตั้งรหัส ${r.after} แล้ว` : "ลบรหัสของคุณแล้ว", async () => {
        try { await call("set_my_code", { sku_id: it.id, code: r.before ?? "" }); toast.success("ย้อนกลับแล้ว"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
      });
      reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกรหัสไม่สำเร็จ"); }
  }, [call, reload, toast]);

  const submit = useCallback(async () => {
    if (!month) { setPickMonth(true); return; }
    const lines = Object.entries(draft.cart).map(([sku_id, qty]) => ({ sku_id, qty }));
    setBusy(true);
    try {
      if (draft.editing) {
        const r = await call("update_order", { id: draft.editing.id, month, date: draft.date || null, note: draft.note, lines }) as { undo?: Record<string, unknown> };
        const undo = r.undo;
        toast.undo(`บันทึกการแก้ไขใบ ${draft.editing.no} แล้ว`, async () => {
          if (!undo) return;
          try { await call("update_order", undo); toast.success("ย้อนกลับแล้ว"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
        });
      } else {
        const r = await call("submit", { month, date: draft.date || null, note: draft.note, lines }) as { id: string; order_no: string };
        toast.undo(`ส่งใบ ${r.order_no} ให้พนักงานแล้ว`, async () => {
          try { await call("cancel_order", { id: r.id }); toast.success("ยกเลิกใบแล้ว"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "ยกเลิกไม่สำเร็จ"); }
        }, { label: "ยกเลิกใบ" });
      }
      setDraft((p) => ({ ...EMPTY, month: p.month }));
      setCartOpen(false);
      setTab("mine");
      reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setBusy(false); }
  }, [call, draft, month, reload, setDraft, toast]);

  const editOrder = useCallback((o: PortalOrderView) => {
    const cart: Cart = {};
    for (const l of o.lines) if (l.sku_id && byId.has(l.sku_id)) cart[l.sku_id] = (cart[l.sku_id] ?? 0) + l.qty;
    setDraft(() => ({ month: o.want_month, cart, date: o.want_date ?? "", note: o.note ?? "", editing: { id: o.id, no: o.order_no } }));
    setTab("shop"); setCartOpen(true);
    if (o.lines.some((l) => !l.sku_id || !byId.has(l.sku_id))) toast.warning("บางรายการไม่มีในรายการสินค้าของร้านแล้ว — ถ้าบันทึก รายการนั้นจะหลุดออก");
  }, [byId, setDraft, toast]);

  const setStatus = useCallback(async (o: PortalOrderView, op: "cancel_order" | "restore_order") => {
    try {
      await call(op, { id: o.id });
      if (op === "cancel_order") {
        toast.undo(`ยกเลิกใบ ${o.order_no} แล้ว`, async () => {
          try { await call("restore_order", { id: o.id }); toast.success("เอาใบกลับมาแล้ว"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
        });
        if (draft.editing?.id === o.id) setDraft((p) => ({ ...EMPTY, month: p.month }));
      } else toast.success(`เอาใบ ${o.order_no} กลับมาแล้ว (รอพนักงานยืนยัน)`);
      reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); }
  }, [call, draft.editing, reload, setDraft, toast]);

  const reorder = useCallback((h: ReorderSource) => {
    const prev = draft.cart;
    setDraft((p) => {
      const cart = { ...p.cart };
      for (const l of h.lines) cart[l.sku_id] = (cart[l.sku_id] ?? 0) + l.qty;
      return { ...p, cart };
    });
    setTab("shop"); setCartOpen(true);
    toast.undo(`ใส่ ${h.lines.length} รายการจาก ${h.order_no} ลงตะกร้าแล้ว`, () => setDraft((p) => ({ ...p, cart: prev })));
  }, [draft.cart, setDraft, toast]);

  if (d.no_brand) {
    return <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">ร้านนี้ยังไม่ได้ผูกแบรนด์ — ติดต่อพนักงานเพื่อเปิดรายการสินค้า</p>;
  }

  // ── ขั้นที่ 1: เลือกเดือน ──
  if (!readOnly && (!month || pickMonth) && tab === "shop") {
    return (
      <div className="space-y-3">
        <div>
          <div className="text-base font-semibold text-slate-800">อยากได้ของเดือนไหน?</div>
          <div className="text-xs text-slate-500">เลือกก่อน แล้วค่อยเลือกสินค้า · เปลี่ยนทีหลังได้</div>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {d.months.map((m) => (
            <button key={m.value} type="button" onClick={() => { setDraft((p) => ({ ...p, month: m.value })); setPickMonth(false); }}
              className={`rounded-xl border px-3 py-3 text-sm ${m.value === month ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-800" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300"}`}>
              {m.label}{m.value === d.this_month && <div className="text-[11px] font-normal text-slate-400">เดือนนี้</div>}
            </button>
          ))}
        </div>
        {month && <button type="button" onClick={() => setPickMonth(false)} className="text-xs text-slate-500 underline">กลับไปเลือกสินค้า</button>}
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={() => setTab("mine")} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600">ใบที่ส่งแล้ว{pending ? ` (${pending} รอยืนยัน)` : ""}</button>
          {d.history.length > 0 && <button type="button" onClick={() => setTab("reorder")} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600">สั่งซ้ำจากใบเก่า</button>}
        </div>
      </div>
    );
  }

  const cartPanel = (onClose?: () => void) => (
    <CartPanel items={d.catalog} cart={draft.cart} setQty={setQty} monthLabel={mLabel} date={draft.date} setDate={(v) => setDraft((p) => ({ ...p, date: v }))}
      note={draft.note} setNote={(v) => setDraft((p) => ({ ...p, note: v }))} showPrice={d.has_price} busy={busy} editingNo={draft.editing?.no ?? null}
      onSubmit={() => void submit()} onClose={onClose} onChangeMonth={() => setPickMonth(true)}
      onCancelEdit={() => { setDraft((p) => ({ ...EMPTY, month: p.month })); setCartOpen(false); }} />
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <ScrollTabs className="min-w-0 flex-1" activeKey={tab} onChange={(k) => setTab(k as Tab)} ariaLabel="สั่งของ"
          items={[
            { key: "shop", label: "เลือกสินค้า", icon: "cart" },
            { key: "reorder", label: "สั่งซ้ำ", icon: "repeat", count: d.history.length || null },
            { key: "mine", label: "ใบที่ส่งแล้ว", icon: "receipt", count: pending || null },
          ]} />
        {!readOnly && month && (
          <button type="button" onClick={() => { setTab("shop"); setPickMonth(true); }} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-sky-50 px-2 text-xs text-sky-800">
            <Icon name="calendar" size={14} /> <span className="hidden sm:inline">{mLabel}</span><span className="sm:hidden">{d.months.find((m) => m.value === month)?.short ?? mLabel}</span>
          </button>
        )}
      </div>

      {draft.editing && tab === "shop" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">กำลังแก้ใบ {draft.editing.no} — ปรับจำนวนแล้วกด "บันทึกการแก้ไข" ในตะกร้า</p>
      )}

      {tab === "reorder" && <ReorderList history={d.history} readOnly={readOnly} onReorder={reorder} />}
      {tab === "mine" && <OrderCards orders={d.orders} readOnly={readOnly} showPrice={d.has_price} onEdit={editOrder} onCancel={(o) => void setStatus(o, "cancel_order")} onRestore={(o) => void setStatus(o, "restore_order")} />}

      {tab === "shop" && (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[160px] flex-1">
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={15} /></span>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารหัสของคุณ / ชื่อ / SKU" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-sm" />
              </div>
              <button type="button" onClick={() => setOnlyNew((v) => !v)} aria-pressed={onlyNew}
                className={`h-9 rounded-lg border px-3 text-xs ${onlyNew ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600"}`}>
                ใหม่{newCount ? ` (${newCount})` : ""}
              </button>
              <select value={`${sort.key}:${sort.dir}`} onChange={(e) => { const [k, dir] = e.target.value.split(":"); setSort({ key: k as SortKey, dir: Number(dir) as 1 | -1 }); }}
                aria-label="เรียง" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 md:hidden">
                <option value="code:1">รหัส ก→ฮ</option><option value="name:1">ชื่อ ก→ฮ</option><option value="price:1">ราคาต่ำ→สูง</option><option value="price:-1">ราคาสูง→ต่ำ</option><option value="new:1">ใหม่ก่อน</option>
              </select>
            </div>
            {rows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-400">{d.catalog.length ? "ไม่พบสินค้า ลองเปลี่ยนคำค้นหา" : "ยังไม่มีสินค้าของแบรนด์ร้านนี้"}</p>
            ) : (
              <>
                <div className="hidden md:block"><CatalogTable rows={rows} cart={draft.cart} setQty={setQty} readOnly={readOnly} showPrice={d.has_price} sort={sort} setSort={setSort} onSaveCode={saveCode} /></div>
                <div className="md:hidden"><CatalogCards rows={rows} cart={draft.cart} setQty={setQty} readOnly={readOnly} showPrice={d.has_price} onSaveCode={saveCode} /></div>
              </>
            )}
            <p className="text-[11px] text-slate-400">{rows.length.toLocaleString("th-TH")} รายการ{d.has_price ? " · ราคาต่อชิ้น ยังไม่รวม VAT" : ""}</p>
          </div>

          {/* ตะกร้า PC — ขวามือ โผล่เมื่อมีของ */}
          {!readOnly && (cartCount > 0 || draft.editing) && (
            <aside className="sticky top-24 hidden w-64 shrink-0 rounded-xl border border-slate-200 bg-white p-3 md:block">{cartPanel()}</aside>
          )}
        </div>
      )}

      {/* ตะกร้า มือถือ — แถบลอยเหนือแถบล่าง → แผ่นตะกร้า */}
      {!readOnly && tab === "shop" && (cartCount > 0 || draft.editing) && (
        cartOpen ? (
          <div className="fixed inset-x-0 bottom-14 z-20 max-h-[75vh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-4 shadow-2xl md:hidden">{cartPanel(() => setCartOpen(false))}</div>
        ) : (
          <div className="fixed inset-x-0 bottom-14 z-20 flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2 md:hidden">
            <span className="text-sm text-slate-700">{cartCount} รายการ{d.has_price ? ` · ${baht(cartSum)}` : ""}</span>
            <button type="button" onClick={() => setCartOpen(true)} className="h-9 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white">ดูตะกร้า</button>
          </div>
        )
      )}
    </div>
  );
}
