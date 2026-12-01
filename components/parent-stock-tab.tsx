"use client";

/**
 * ParentStockTab — แท็บ "📦 สต็อก" ในตัวแก้ Parent SKU (เจ้าของขอ 2026-12-01)
 *   การ์ดสรุป (ในคลัง · จอง/รอส่ง · พร้อมขาย · ขาย 30 วัน · พอขายกี่วัน [· มูลค่า ถ้ามีสิทธิ์ดูต้นทุน])
 *   ตาราง SKU ลูก: ยอดแยกคลัง · จอง · พร้อมขาย · ยอดบนร้าน (จุดเหลือง = ไม่ตรงกับในระบบ) · ขาย 30 วัน — ไซซ์รวมใต้สี กาง/พับได้
 *   กดแถว = ประวัติเข้า-ออก 90 วัน (GET /api/online-stock/sku ตัวเดียวกับลิ้นชักหน้าสต็อกออนไลน์)
 *   "สั่งผลิต/สั่งซื้อ" = PrCreateModal กลาง (เติม SKU ที่เหลือน้อยให้)
 *   ข้อมูล: GET /api/parent-skus/[id]/stock · ตัวช่วย pure lib/parent-stock · อ่านอย่างเดียว (ปรับยอด/ตรวจนับทำที่หน้า /inventory)
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { r2ImageUrl } from "@/lib/r2-image";
import { STOCK_SHOP_LABEL, EVENT_META, type StockEvent } from "@/lib/online-stock";
import { groupBySize, isLow, readyOf, onHandOf, shopMismatch, stockSummary, coverDays, type ParentStockData, type ParentStockRow } from "@/lib/parent-stock";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { Spinner } from "@/components/spinner";
import type { PrCreateItem } from "@/components/pr-create-modal";

const PrCreateModal = dynamic(() => import("@/components/pr-create-modal").then((m) => m.PrCreateModal), { ssr: false });

const fmt = (n: number | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("th-TH", { maximumFractionDigits: 0 }));
const money = (n: number | null | undefined) => (n == null ? "—" : `฿${Number(n).toLocaleString("th-TH", { maximumFractionDigits: 0 })}`);

export function ParentStockTab({ parentId }: { parentId: string | null }) {
  const [data, setData] = useState<ParentStockData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [hist, setHist] = useState<string | null>(null);   // sku_id ที่เปิดประวัติ
  const [prItems, setPrItems] = useState<PrCreateItem[] | null>(null);

  const load = useCallback(() => {
    if (!parentId) return;
    setLoading(true); setErr(null);
    apiFetch(`/api/parent-skus/${encodeURIComponent(parentId)}/stock`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || tr("โหลดสต็อกไม่สำเร็จ", "Couldn't load stock"));
      setData(j.data as ParentStockData);
    }).catch((e) => setErr(e instanceof Error ? e.message : tr("โหลดสต็อกไม่สำเร็จ", "Couldn't load stock")))
      .finally(() => setLoading(false));
  }, [parentId]);
  useEffect(() => { load(); }, [load]);

  const groups = useMemo(() => groupBySize(data?.rows ?? []), [data]);
  const sum = useMemo(() => stockSummary(data?.rows ?? [], data?.window_days), [data]);

  if (!parentId) return <p className="p-3 text-sm text-slate-500">{tr("บันทึกรุ่นนี้ก่อน แล้วค่อยดูสต็อก", "Save this model first to see stock")}</p>;
  if (loading && !data) return <div className="p-6 flex items-center gap-2 text-sm text-slate-500"><Spinner />{tr("กำลังโหลดสต็อก…", "Loading stock…")}</div>;
  if (err) return (
    <div className="p-4 text-sm text-rose-600">{err} <button type="button" onClick={load} className="ml-2 underline">{tr("ลองใหม่", "Retry")}</button></div>
  );
  if (!data) return null;
  if (!data.rows.length) return <p className="p-4 text-sm text-slate-500">{tr("รุ่นนี้ยังไม่มี SKU ลูก — เพิ่ม SKU ก่อนแล้วยอดสต็อกจะขึ้นที่นี่", "No child SKUs yet — add SKUs and their stock shows here")}</p>;

  const win = data.window_days;
  const anyOpen = groups.some((g) => g.sizes.length && open[g.key]);
  const lowRows = data.rows.filter((r) => isLow(readyOf(r), r.sold30, win));
  const openPr = () => {
    const pick = (lowRows.length ? lowRows : data.rows).filter((r) => r.is_active);
    setPrItems(pick.map((r) => ({ sku_id: r.sku_id, code: r.code, name: [r.code, r.color].filter(Boolean).join(" "), image_key: r.image_key, image: r.image_key ? r2ImageUrl(r.image_key) : null })));
  };
  const shopCell = (r: ParentStockRow, s: (typeof data.shops)[number]) => {
    if (!(s in r.shops)) return <span className="text-slate-300">—</span>;
    const v = r.shops[s];
    const mis = shopMismatch(r, s);
    return <span className={mis ? "text-amber-700" : ""} title={mis ? tr("ยอดบนร้านไม่ตรงกับในระบบ", "Shop stock differs from system") : undefined}>{mis && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />}{v == null ? "?" : fmt(v)}</span>;
  };
  const cells = (r: ParentStockRow) => {
    const ready = readyOf(r);
    const low = isLow(ready, r.sold30, win);
    return (
      <>
        {data.warehouses.map((w) => <td key={w} className="px-2 py-1.5 text-right tabular-nums">{r.wh[w] != null ? fmt(r.wh[w]) : <span className="text-slate-300">—</span>}</td>)}
        <td className="px-2 py-1.5 text-right tabular-nums">{fmt(r.reserved)}{r.pending > 0 && <span className="block text-[10.5px] text-slate-400">{tr(`รอส่ง ${r.pending}`, `${r.pending} pending`)}</span>}</td>
        <td className={`px-2 py-1.5 text-right tabular-nums font-medium ${low ? "text-rose-600" : ""}`}>{fmt(ready)}</td>
        {data.shops.map((s) => <td key={s} className="px-2 py-1.5 text-right tabular-nums">{shopCell(r, s)}</td>)}
        <td className="px-2 py-1.5 text-right tabular-nums">{fmt(r.sold30)}</td>
        {data.can_cost && <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{money(r.avg_cost != null ? r.avg_cost * onHandOf(r) : null)}</td>}
      </>
    );
  };
  const colCount = 1 + data.warehouses.length + 2 + data.shops.length + 1 + (data.can_cost ? 1 : 0);
  const skuLabel = (r: ParentStockRow) => (
    <span className="inline-flex items-center gap-2 min-w-0">
      <ImageThumbnail url={r.image_key ? r2ImageUrl(r.image_key) : null} size={28} />
      <span className="min-w-0">
        <span className={`block font-mono text-[12px] ${r.is_active ? "text-slate-800" : "text-slate-400 line-through"}`}>{r.code}</span>
        {r.color && <span className="block text-[11px] text-slate-500 truncate">{r.color}</span>}
      </span>
    </span>
  );

  return (
    <div className="p-3 space-y-3" data-parent-stock-tab>
      {/* การ์ดสรุป */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {[
          { k: tr("ในคลัง (รวม)", "On hand"), v: fmt(sum.onHand) },
          { k: tr("จองแล้ว / รอส่ง", "Reserved / pending"), v: `${fmt(sum.reserved)} / ${fmt(sum.pending)}` },
          { k: tr("พร้อมขาย", "Available"), v: fmt(sum.ready) },
          { k: tr(`ขาย ${win} วัน`, `Sold ${win}d`), v: fmt(sum.sold) },
          { k: tr("พอขายอีก", "Cover"), v: sum.cover == null ? "—" : tr(`~${fmt(sum.cover)} วัน`, `~${fmt(sum.cover)} days`), warn: sum.cover != null && sum.cover < 14 },
          ...(data.can_cost ? [{ k: tr("มูลค่าสต็อก (ทุน)", "Stock value (cost)"), v: money(sum.value) }] : []),
        ].map((c) => (
          <div key={c.k} className={`rounded-lg border px-2.5 py-2 ${"warn" in c && c.warn ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
            <span className="block text-[11px] text-slate-500">{c.k}</span>
            <b className="block text-lg tabular-nums">{c.v}</b>
          </div>
        ))}
      </div>
      {!sum.hasSystemStock && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
          {tr("รุ่นนี้ยังไม่มียอดในคลังของระบบ — ยอดจะขึ้นเมื่อรับของ/รับจากผลิต/ตรวจนับที่หน้าคลังสินค้า", "No system stock yet — it appears after receiving, production receipts or a stock count")}
          {data.shops.length > 0 && tr(" · ตอนนี้โชว์ยอดบนร้านอย่างเดียว", " · showing shop stock only for now")}
        </p>
      )}

      {/* เครื่องมือ */}
      <div className="flex flex-wrap items-center gap-1.5">
        {groups.some((g) => g.sizes.length) && (
          <button type="button" onClick={() => setOpen(Object.fromEntries(groups.filter((g) => g.sizes.length).map((g) => [g.key, !anyOpen])))}
            className="h-8 px-3 text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">{anyOpen ? tr("▾ พับไซซ์ทั้งหมด", "▾ Collapse sizes") : tr("▸ กางไซซ์ทั้งหมด", "▸ Expand sizes")}</button>
        )}
        <button type="button" onClick={openPr} className="h-8 px-3 text-[12px] rounded-lg bg-orange-600 text-white hover:bg-orange-700">
          ＋ {lowRows.length ? tr(`สั่งผลิต/สั่งซื้อ (เหลือน้อย ${lowRows.length})`, `Reorder (${lowRows.length} low)`) : tr("สั่งผลิต/สั่งซื้อ", "Reorder")}
        </button>
        <a href="/master/online-stock" target="_blank" rel="noreferrer" className="h-8 px-3 inline-flex items-center text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">{tr("หน้าสต็อกออนไลน์ ↗", "Online stock page ↗")}</a>
        <a href="/inventory" target="_blank" rel="noreferrer" className="h-8 px-3 inline-flex items-center text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">{tr("ตรวจนับ/ปรับยอด ↗", "Count / adjust ↗")}</a>
        <button type="button" onClick={load} disabled={loading} className="h-8 px-2.5 text-[12px] rounded-lg text-slate-500 hover:bg-slate-50 disabled:opacity-50">{loading ? <Spinner /> : "↻"}</button>
      </div>

      {/* PC: ตาราง */}
      <div className="hidden sm:block overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-[12.5px]">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">{tr("SKU / สี", "SKU / colour")}</th>
              {data.warehouses.map((w) => <th key={w} className="px-2 py-1.5 text-right font-medium whitespace-nowrap">{w}</th>)}
              <th className="px-2 py-1.5 text-right font-medium">{tr("จอง", "Reserved")}</th>
              <th className="px-2 py-1.5 text-right font-medium whitespace-nowrap">{tr("พร้อมขาย", "Available")}</th>
              {data.shops.map((s) => <th key={s} className="px-2 py-1.5 text-right font-medium">{STOCK_SHOP_LABEL[s]}</th>)}
              <th className="px-2 py-1.5 text-right font-medium whitespace-nowrap">{tr(`ขาย ${win}ว.`, `Sold ${win}d`)}</th>
              {data.can_cost && <th className="px-2 py-1.5 text-right font-medium whitespace-nowrap">{tr("มูลค่า", "Value")}</th>}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const isGroup = g.sizes.length > 0;
              const isOpen = !!open[g.key];
              const subRows = isGroup ? [...(g.head ? [g.head] : []), ...g.sizes] : [];
              return (
                <Fragment key={g.key}>
                  <tr className={`border-t border-slate-100 cursor-pointer hover:bg-orange-50/40 ${isGroup ? "bg-orange-50/30 font-medium" : ""}`}
                    onClick={() => (isGroup ? setOpen((p) => ({ ...p, [g.key]: !p[g.key] })) : setHist((h) => (h === g.total.sku_id ? null : g.total.sku_id)))}>
                    <td className="px-2 py-1.5"><span className="inline-flex items-center gap-1">{isGroup && <span className="w-3 text-slate-400">{isOpen ? "▾" : "▸"}</span>}{skuLabel(g.total)}{isGroup && <span className="ml-1 text-[10.5px] text-slate-400">{tr(`${g.sizes.length} ไซซ์`, `${g.sizes.length} sizes`)}</span>}</span></td>
                    {cells(g.total)}
                  </tr>
                  {!isGroup && hist === g.total.sku_id && <tr><td colSpan={colCount} className="bg-slate-50 px-3 py-2"><StockHistory skuId={g.total.sku_id} /></td></tr>}
                  {isGroup && isOpen && subRows.map((r) => (
                    <Fragment key={r.sku_id}>
                      <tr className="border-t border-slate-100 cursor-pointer hover:bg-orange-50/40" onClick={() => setHist((h) => (h === r.sku_id ? null : r.sku_id))}>
                        <td className="py-1.5 pl-8 pr-2">{skuLabel(r)}</td>
                        {cells(r)}
                      </tr>
                      {hist === r.sku_id && <tr><td colSpan={colCount} className="bg-slate-50 px-3 py-2"><StockHistory skuId={r.sku_id} /></td></tr>}
                    </Fragment>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* มือถือ: การ์ดทีละ SKU */}
      <div className="sm:hidden space-y-2">
        {data.rows.slice().sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })).map((r) => {
          const ready = readyOf(r); const low = isLow(ready, r.sold30, win);
          const cd = coverDays(ready, r.sold30, win);
          return (
            <div key={r.sku_id} className="rounded-lg border border-slate-200 p-2" onClick={() => setHist((h) => (h === r.sku_id ? null : r.sku_id))}>
              <div className="flex items-center justify-between gap-2">{skuLabel(r)}<span className={`text-[12.5px] font-medium ${low ? "text-rose-600" : ""}`}>{tr(`พร้อมขาย ${fmt(ready)}`, `Avail. ${fmt(ready)}`)}</span></div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-slate-500">
                <span>{tr(`คลัง ${fmt(onHandOf(r))}`, `On hand ${fmt(onHandOf(r))}`)}</span>
                <span>{tr(`จอง ${fmt(r.reserved)}`, `Reserved ${fmt(r.reserved)}`)}</span>
                {data.shops.map((s) => <span key={s}>{STOCK_SHOP_LABEL[s]} {shopCell(r, s)}</span>)}
                <span>{tr(`ขาย ${win}ว. ${fmt(r.sold30)}`, `Sold ${fmt(r.sold30)}`)}</span>
                {cd != null && <span>{tr(`พอ ~${fmt(cd)} วัน`, `~${fmt(cd)} days`)}</span>}
              </div>
              {hist === r.sku_id && <div className="mt-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}><StockHistory skuId={r.sku_id} /></div>}
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-400">
        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />{tr("ยอดบนร้านไม่ตรงกับในระบบ", "Shop stock differs from system")}
        {" · "}<span className="text-rose-600">{tr("แดง", "Red")}</span>{tr(" = พอขายไม่ถึง 14 วัน · กดแถวดูประวัติเข้า-ออก 90 วัน", " = under 14 days of cover · click a row for 90-day history")}
      </p>

      {prItems && (
        <PrCreateModal items={prItems} sourceNote={tr("จากแท็บสต็อกของ Parent SKU", "From the Parent SKU stock tab")} onClose={() => setPrItems(null)} onCreated={() => setPrItems(null)} />
      )}
    </div>
  );
}

/** ประวัติเข้า-ออก 90 วันของ SKU (ตัวเดียวกับลิ้นชักหน้าสต็อกออนไลน์) */
function StockHistory({ skuId }: { skuId: string }) {
  const [events, setEvents] = useState<StockEvent[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    apiFetch(`/api/online-stock/sku?id=${encodeURIComponent(skuId)}`).then(async (r) => {
      if (r.status === 401 || r.status === 403) throw new Error(tr("ไม่มีสิทธิ์ดูประวัติสต็อก", "No permission to view stock history"));
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || tr("โหลดประวัติไม่สำเร็จ", "Couldn't load history"));
      if (!off) setEvents(((j.events ?? []) as StockEvent[]).slice(0, 30));
    }).catch((e) => { if (!off) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { off = true; };
  }, [skuId]);
  if (err) return <p className="text-[12px] text-rose-600">{err}</p>;
  if (!events) return <p className="text-[12px] text-slate-400 flex items-center gap-1.5"><Spinner />{tr("กำลังโหลดประวัติ…", "Loading history…")}</p>;
  if (!events.length) return <p className="text-[12px] text-slate-400">{tr("ไม่มีความเคลื่อนไหวใน 90 วัน", "No movement in 90 days")}</p>;
  return (
    <ul className="space-y-0.5 text-[12px]" data-stock-history>
      {events.map((e, i) => (
        <li key={i} className="flex items-baseline gap-2">
          <span className="w-20 shrink-0 text-slate-400 tabular-nums">{e.at ? new Date(e.at).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—"}</span>
          <span className="w-14 shrink-0 text-slate-500">{EVENT_META[e.kind]?.label ?? e.kind}</span>
          <span className={`w-12 shrink-0 text-right tabular-nums font-medium ${e.qty > 0 ? "text-emerald-700" : e.qty < 0 ? "text-rose-600" : "text-slate-400"}`}>{e.qty > 0 ? `+${e.qty}` : e.qty || ""}</span>
          <span className="min-w-0 truncate text-slate-700">{e.label}{e.sub && <span className="text-slate-400"> · {e.sub}</span>}</span>
        </li>
      ))}
    </ul>
  );
}
