"use client";

/**
 * SkuTradeHistory — ของกลาง: แท็บ "📜 ประวัติซื้อ-ขาย" ในหน้า SKU
 *
 * บนสุด = สรุป (ซื้อไปกี่ชิ้น/กี่ใบ · ราคาซื้อล่าสุด · ขายไปกี่ชิ้น/กี่ใบ · ราคาขายล่าสุด)
 * ตาราง 1 = ประวัติซื้อ: ใบสั่งซื้อ (PO) + ใบขอซื้อที่ยังไม่ออก PO
 * ตาราง 2 = ประวัติขาย: ใบขาย (บิล) + ใบเสนอราคา
 * กดเลขใบ = เปิดใบนั้นในแท็บใหม่ (ลิงก์กลาง openLink)
 *
 * ใช้ที่: MasterRecordDrawer (moduleKey=skus-v2) และหน้า /master/skus
 * ของกลางที่ใช้: MiniTable · apiFetch · formatAmount · soStatusLabel · openLink
 * สิทธิ์: ราคาซื้อโชว์เฉพาะคนมี products.cost.view (server ตัดให้ — ฝั่งนี้แค่ซ่อนคอลัมน์)
 */

import { useCallback, useEffect, useState } from "react";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { apiFetch } from "@/lib/api";
import { formatAmount } from "@/lib/money";
import { soStatusLabel, soStatusColor } from "@/lib/so-status";
import { openLink } from "@/lib/open-link";
import { MO_STATUS_TONE_CLASS, type MoStatusTone } from "@/lib/mo-status";
import { useT } from "@/components/i18n";
import type { TradeRow, TradeSummary, ProductionRow } from "@/app/api/sku-trade-history/route";

const KIND: Record<TradeRow["kind"], { label: string; en: string; cls: string; path: string | null }> = {
  po:    { label: "ใบสั่งซื้อ", en: "PO", cls: "bg-indigo-50 text-indigo-700 border-indigo-100", path: "/purchasing/po-list" },
  pr:    { label: "ใบขอซื้อ", en: "PR", cls: "bg-amber-50 text-amber-700 border-amber-100",   path: null },
  so:    { label: "ใบขาย", en: "Sale", cls: "bg-emerald-50 text-emerald-700 border-emerald-100", path: "/sales-orders" },
  quote: { label: "ใบเสนอราคา", en: "Quote", cls: "bg-sky-50 text-sky-700 border-sky-100",         path: "/quotations" },
};
// สถานะฝั่งซื้อ (PO/PR) — ป้ายไทยสั้น ๆ
const BUY_STATUS: Record<string, [string, string]> = {
  draft: ["ร่าง", "Draft"], purchase: ["สั่งซื้อแล้ว", "Ordered"], partial: ["รับบางส่วน", "Partly received"], done: ["รับครบ", "Received"], cancelled: ["ยกเลิก", "Cancelled"],
  waiting: ["รออนุมัติ", "Awaiting approval"], approved: ["อนุมัติแล้ว", "Approved"], rfq_created: ["ออกใบสั่งซื้อแล้ว", "PO created"], rejected: ["ไม่อนุมัติ", "Rejected"],
};
const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—";
const fmtQty = (n: number | null) => n == null ? "—" : n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const fmtMoney = (n: number | null, cur: string | null) => n == null ? "—" : formatAmount(n, cur ?? "THB");

export function SkuTradeHistory({ skuId }: { skuId: string }) {
  const t = useT();
  const [purchases, setPurchases] = useState<TradeRow[]>([]);
  const [sales, setSales] = useState<TradeRow[]>([]);
  const [production, setProduction] = useState<ProductionRow[]>([]);
  const [summary, setSummary] = useState<TradeSummary | null>(null);
  const [costAllowed, setCostAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const j = await apiFetch(`/api/sku-trade-history?sku_id=${encodeURIComponent(skuId)}`).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setPurchases(j.purchases ?? []); setSales(j.sales ?? []); setProduction(j.production ?? []); setSummary(j.summary ?? null); setCostAllowed(j.cost_allowed === true);
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดประวัติไม่สำเร็จ", "Couldn't load history")); }
    finally { setLoading(false); }
  }, [skuId, t]);
  useEffect(() => { void load(); }, [load]);

  const docCell = (r: TradeRow) => {
    const k = KIND[r.kind];
    const href = k.path && r.doc_id ? openLink(k.path, r.doc_id) : null;
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${k.cls}`}>{t(k.label, k.en)}</span>
        {href
          ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-[12.5px] font-medium text-blue-600 hover:underline truncate" title={t("เปิดใบนี้ (แท็บใหม่)", "Open this document (new tab)")}>{r.doc_no ?? "—"} ↗</a>
          : <span className="text-[12.5px] font-medium text-slate-700 truncate">{r.doc_no ?? "—"}</span>}
        {/* ใบสำคัญรับ (ใบซื้อ) — ราคาซื้อจริงหลังรับของ · ร่าง = ยังไม่ออกเลข */}
        {r.pv_id && (
          <a href={`/purchasing/vouchers/${r.pv_id}`} target="_blank" rel="noopener noreferrer" title={t("เปิดใบสำคัญรับ (ใบซื้อ)", "Open purchase voucher")}
            className="text-[10px] px-1.5 py-0.5 rounded border shrink-0 bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100">🧾 {r.pv_no ?? t("ร่าง", "Draft")}</a>
        )}
      </div>
    );
  };
  const statusCell = (r: TradeRow, side: "buy" | "sell") => {
    if (!r.status) return <span className="text-slate-400">—</span>;
    if (side === "sell") return <span className="text-[11px] px-1.5 py-0.5 rounded text-white" style={{ background: soStatusColor(r.status) }}>{soStatusLabel(r.status)}</span>;
    return <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{BUY_STATUS[r.status] ? t(...BUY_STATUS[r.status]) : r.status}</span>;
  };
  const baseCols = (side: "buy" | "sell", showPrice: boolean): MiniColumn<TradeRow>[] => [
    { key: "doc", header: t("เอกสาร", "Document"), width: "1.6fr", sortValue: (r) => r.doc_no ?? "", sortLabel: t("เลขที่", "No."), cell: docCell },
    { key: "date", header: t("วันที่", "Date"), width: "6.5rem", sortValue: (r) => r.date ?? "", sortLabel: t("วันที่", "Date"), cell: (r) => <span className="text-[12px] text-slate-600 tabular-nums">{fmtDate(r.date)}</span> },
    { key: "partner", header: side === "buy" ? t("ร้าน", "Supplier") : t("ลูกค้า", "Customer"), width: "1.4fr", sortValue: (r) => r.partner ?? "", cell: (r) => <span className="text-[12px] text-slate-700 truncate block" title={r.partner ?? ""}>{r.partner ?? "—"}</span> },
    { key: "qty", header: t("จำนวน", "Qty"), align: "right", width: "6rem", sortValue: (r) => r.qty ?? 0, sortLabel: t("จำนวน", "Qty"), cell: (r) => <span className="tabular-nums text-[12.5px]">{fmtQty(r.qty)} <span className="text-[11px] text-slate-400">{r.uom ?? ""}</span></span> },
    ...(showPrice ? [
      { key: "price", header: t("ราคา/หน่วย", "Unit price"), align: "right", width: "7rem", sortValue: (r) => r.price ?? 0, sortLabel: t("ราคา", "Price"), cell: (r) => <span className="tabular-nums text-[12.5px]">{fmtMoney(r.price, r.currency)}</span> } as MiniColumn<TradeRow>,
      { key: "total", header: t("รวม", "Total"), align: "right", width: "7rem", sortValue: (r) => r.total ?? 0, sortLabel: t("รวม", "Total"), cell: (r) => <span className="tabular-nums text-[12.5px] text-slate-700">{fmtMoney(r.total, r.currency)}</span> } as MiniColumn<TradeRow>,
    ] : []),
    { key: "status", header: t("สถานะ", "Status"), width: "7rem", sortValue: (r) => r.status ?? "", cell: (r) => statusCell(r, side) },
    { key: "extra", header: "", width: "8rem", cell: (r) => <span className="text-[11px] text-slate-400 truncate block" title={r.extra ?? ""}>{r.extra ?? ""}</span> },
  ];

  // 🏭 คอลัมน์ประวัติผลิต (ใบสั่งผลิต 1 แถว = 1 ใบ) — role=product ผลิตสินค้านี้ · role=material ใช้สินค้านี้เป็นวัตถุดิบ
  const moCols = (role: ProductionRow["role"]): MiniColumn<ProductionRow>[] => [
    { key: "mo", header: t("ใบสั่งผลิต", "MO"), width: "1.3fr", sortValue: (r) => r.mo_no, sortLabel: t("เลขที่", "No."), cell: (r) => (
      <div className="min-w-0">
        {r.mo_id
          ? <a href={`/master/work-board?mo=${encodeURIComponent(r.mo_id)}`} target="_blank" rel="noopener noreferrer" className="text-[12.5px] font-medium text-blue-600 hover:underline" title={t("เปิดในบอร์ดจ่ายงาน (แท็บใหม่)", "Open in work board (new tab)")}>{r.mo_no} ↗</a>
          : <span className="text-[12.5px] font-medium text-slate-700">{r.mo_no}</span>}
        {r.so_order_no && <span className="block text-[10.5px] text-slate-400 truncate">{t("จากใบสั่งขาย", "From SO")} {r.so_order_no}</span>}
      </div>
    ) },
    ...(role === "material" ? [{ key: "product", header: t("ผลิตสินค้า", "Product made"), width: "1.5fr", sortValue: (r: ProductionRow) => r.product_sku ?? "", sortLabel: t("สินค้า", "Product"), cell: (r: ProductionRow) => (
      <div className="min-w-0"><span className="block text-[12px] font-medium text-slate-700 truncate">{r.product_sku ?? "—"}</span><span className="block text-[11px] text-slate-400 truncate" title={r.product_name ?? ""}>{r.product_name ?? ""}</span></div>
    ) } as MiniColumn<ProductionRow>] : []),
    { key: "date", header: t("วันที่สั่ง", "Order date"), width: "6.5rem", sortValue: (r) => r.order_date ?? "", sortLabel: t("วันที่สั่ง", "Order date"), cell: (r) => <span className="text-[12px] text-slate-600 tabular-nums">{fmtDate(r.order_date)}</span> },
    { key: "due", header: t("กำหนดส่ง", "Due date"), width: "6.5rem", sortValue: (r) => r.due_date ?? "", sortLabel: t("กำหนดส่ง", "Due date"), cell: (r) => <span className="text-[12px] text-slate-600 tabular-nums">{fmtDate(r.due_date)}</span> },
    { key: "qty", header: role === "product" ? t("สั่งผลิต", "Ordered") : t("ต้องใช้", "Required"), align: "right", width: "6rem", sortValue: (r) => r.qty ?? 0, sortLabel: t("จำนวน", "Qty"), cell: (r) => <span className="tabular-nums text-[12.5px]">{fmtQty(r.qty)} <span className="text-[11px] text-slate-400">{r.uom ?? ""}</span></span> },
    ...(role === "product" ? [
      { key: "disp", header: t("จ่ายงาน", "Dispatched"), align: "right", width: "5.5rem", sortValue: (r: ProductionRow) => r.dispatched, sortLabel: t("จ่ายงาน", "Dispatched"), cell: (r: ProductionRow) => <span className="tabular-nums text-[12px] text-slate-600">{fmtQty(r.dispatched)}</span> } as MiniColumn<ProductionRow>,
      { key: "recv", header: t("รับคืน", "Received"), align: "right", width: "5.5rem", sortValue: (r: ProductionRow) => r.received, sortLabel: t("รับคืน", "Received"), cell: (r: ProductionRow) => <span className={`tabular-nums text-[12px] ${r.qty && r.received >= r.qty ? "text-emerald-700 font-medium" : "text-slate-600"}`}>{fmtQty(r.received)}</span> } as MiniColumn<ProductionRow>,
    ] : []),
    { key: "status", header: t("สถานะ", "Status"), width: "8rem", sortValue: (r) => r.status_label, cell: (r) => <span className={`text-[10.5px] px-1.5 py-0.5 rounded-full border whitespace-nowrap ${MO_STATUS_TONE_CLASS[r.status_tone as MoStatusTone] ?? MO_STATUS_TONE_CLASS.gray}`}>{r.status_label}</span> },
    { key: "extra", header: "", width: "6rem", cell: (r) => <span className="text-[11px] text-slate-400">{r.extra ?? ""}</span> },
  ];
  const madeRows = production.filter((r) => r.role === "product");
  const matRows = production.filter((r) => r.role === "material");

  if (loading) return <div className="text-xs text-slate-400 py-2">{t("กำลังโหลดประวัติซื้อ-ขาย-ผลิต…", "Loading purchase, sales & production history…")}</div>;
  if (err) return <div className="text-xs text-rose-600 py-2">⚠ {err} <button onClick={() => void load()} className="underline ml-1">{t("ลองใหม่", "Retry")}</button></div>;

  return (
    <div className="space-y-4">
      {/* สรุป */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <Stat label={t("ซื้อแล้ว", "Purchased")} value={`${fmtQty(summary.buy_qty)} ${t("ชิ้น", "pcs")}`} sub={`${summary.buy_docs} ${t("ใบสั่งซื้อ", "POs")}`} tone="indigo" />
          <Stat label={t("ราคาซื้อล่าสุด", "Last purchase price")} value={costAllowed ? (summary.last_buy ? formatAmount(summary.last_buy.price, summary.last_buy.currency) : "—") : "🔒"} sub={costAllowed ? (summary.last_buy?.date ? fmtDate(summary.last_buy.date) : t("ยังไม่มี PO", "No PO yet")) : t("ไม่มีสิทธิ์ดูต้นทุน", "No permission to view cost")} tone="indigo" />
          <Stat label={t("ขายแล้ว", "Sold")} value={`${fmtQty(summary.sell_qty)} ${t("ชิ้น", "pcs")}`} sub={`${summary.sell_docs} ${t("ใบขาย", "sales")}`} tone="emerald" />
          <Stat label={t("ราคาขายล่าสุด", "Last selling price")} value={summary.last_sell ? formatAmount(summary.last_sell.price, "THB") : "—"} sub={summary.last_sell?.date ? fmtDate(summary.last_sell.date) : t("ยังไม่มีใบขาย", "No sales yet")} tone="emerald" />
          <Stat label={t("ผลิตแล้ว (รับคืน)", "Produced (received)")} value={`${fmtQty(summary.made_qty)} ${t("ชิ้น", "pcs")}`} sub={`${summary.made_docs} ${t("ใบสั่งผลิต", "MOs")}`} tone="amber" />
          <Stat label={t("ใช้เป็นวัตถุดิบ", "Used as material")} value={`${summary.material_docs} ${t("ใบ", "MOs")}`} sub={summary.material_docs > 0 ? t("ใบสั่งผลิตที่ใช้ของชิ้นนี้", "MOs using this item") : t("ยังไม่ถูกใช้ในใบสั่งผลิต", "Not used in any MO yet")} tone="amber" />
        </div>
      )}

      {/* ซื้อ */}
      {purchases.length === 0
        ? <p className="text-[12.5px] text-slate-500 rounded-lg border border-slate-150 bg-slate-50/60 px-3 py-2.5">🛒 <span className="font-medium">{t("ประวัติซื้อ", "Purchase history")}</span> — {t("ยังไม่เคยมีใบสั่งซื้อ/ใบขอซื้อของสินค้าตัวนี้", "No POs or PRs for this product yet")}</p>
        : <MiniTable rows={purchases} rowKey={(r) => r.id} columns={baseCols("buy", costAllowed)}
            title={<span className="text-[13px] font-medium text-slate-700">🛒 {t("ประวัติซื้อ", "Purchase history")}</span>} countUnit={t("รายการ", "items")}
            searchText={(r) => `${r.doc_no ?? ""} ${r.partner ?? ""} ${r.status ?? ""}`} searchPlaceholder={t("ค้นหาเลขใบ / ร้าน…", "Search doc no. / supplier…")}
            dense maxHeightClass="max-h-[320px]"
            footnote={costAllowed ? t("ใบสั่งซื้อ (PO) ทุกสถานะ + ใบขอซื้อที่ยังไม่ออก PO · ราคาเป็นสกุลเงินตามใบ", "POs in every status + PRs not yet turned into a PO · prices in each document's currency") : t("ราคาซื้อซ่อนไว้ — ต้องมีสิทธิ์ดูต้นทุน (products.cost.view)", "Purchase prices hidden — requires cost permission (products.cost.view)")} />}

      {/* ขาย */}
      {sales.length === 0
        ? <p className="text-[12.5px] text-slate-500 rounded-lg border border-slate-150 bg-slate-50/60 px-3 py-2.5">🧾 <span className="font-medium">{t("ประวัติขาย", "Sales history")}</span> — {t("ยังไม่เคยมีใบขาย/ใบเสนอราคาของสินค้าตัวนี้", "No sales or quotations for this product yet")}</p>
        : <MiniTable rows={sales} rowKey={(r) => r.id} columns={baseCols("sell", true)}
            title={<span className="text-[13px] font-medium text-slate-700">🧾 {t("ประวัติขาย", "Sales history")}</span>} countUnit={t("รายการ", "items")}
            searchText={(r) => `${r.doc_no ?? ""} ${r.partner ?? ""} ${r.status ?? ""} ${r.extra ?? ""}`} searchPlaceholder={t("ค้นหาเลขใบ / ลูกค้า…", "Search doc no. / customer…")}
            dense maxHeightClass="max-h-[320px]"
            footnote={t("ใบขาย (บิล) ทุกสถานะ + ใบเสนอราคา · ยอดสรุปด้านบนนับเฉพาะใบขายที่ไม่ใช่ร่าง/ยกเลิก", "Sales (bills) in every status + quotations · the summary above counts only non-draft, non-cancelled sales")} />}

      {/* ผลิต — สินค้านี้ถูกสั่งผลิต */}
      {madeRows.length === 0
        ? <p className="text-[12.5px] text-slate-500 rounded-lg border border-slate-150 bg-slate-50/60 px-3 py-2.5">🏭 <span className="font-medium">{t("ประวัติผลิต", "Production history")}</span> — {t("ยังไม่เคยมีใบสั่งผลิตของสินค้าตัวนี้", "No MOs for this product yet")}</p>
        : <MiniTable rows={madeRows} rowKey={(r) => r.mo_no} columns={moCols("product")}
            title={<span className="text-[13px] font-medium text-slate-700">🏭 {t("ประวัติผลิต — ใบสั่งผลิตสินค้านี้", "Production history — MOs for this product")}</span>} countUnit={t("ใบ", "MOs")}
            searchText={(r) => `${r.mo_no} ${r.so_order_no ?? ""} ${r.status_label}`} searchPlaceholder={t("ค้นหาเลขใบสั่งผลิต…", "Search MO no.…")}
            dense maxHeightClass="max-h-[320px]"
            footnote={t("สถานะคิดแบบเดียวกับบอร์ดจ่ายงาน (เตรียม → ตัด → จ่ายงาน → รับคืน) · กดเลขใบเปิดเช็กลิสต์ในบอร์ดจ่ายงาน (เฉพาะใบที่ยังค้างอยู่บนบอร์ด)", "Status works like the work board (prep → cut → dispatch → receive) · click a number to open its checklist on the work board (open MOs only)")} />}

      {/* ผลิต — สินค้านี้ถูกใช้เป็นวัตถุดิบ */}
      {matRows.length > 0 && (
        <MiniTable rows={matRows} rowKey={(r) => r.mo_no} columns={moCols("material")}
          title={<span className="text-[13px] font-medium text-slate-700">🧵 {t("ใช้เป็นวัตถุดิบในใบสั่งผลิต", "Used as material in MOs")}</span>} countUnit={t("ใบ", "MOs")}
          searchText={(r) => `${r.mo_no} ${r.product_sku ?? ""} ${r.product_name ?? ""} ${r.status_label}`} searchPlaceholder={t("ค้นหาเลขใบ / สินค้าที่ผลิต…", "Search doc no. / product made…")}
          dense maxHeightClass="max-h-[320px]"
          footnote={t("จำนวน 'ต้องใช้' รวมทุกไซส์ในใบนั้น · ดูว่าของชิ้นนี้ไปอยู่ในสูตรของอะไรบ้างได้ที่แท็บ BOM", "'Required' totals every size in that MO · see which recipes use this item in the BOM tab")} />
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "indigo" | "emerald" | "amber" }) {
  const cls = tone === "indigo" ? "border-indigo-100 bg-indigo-50/60" : tone === "amber" ? "border-amber-100 bg-amber-50/60" : "border-emerald-100 bg-emerald-50/60";
  return (
    <div className={`rounded-lg border px-3 py-2 ${cls}`}>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="text-[15px] font-semibold text-slate-800 tabular-nums truncate" title={value}>{value}</div>
      <div className="text-[11px] text-slate-400 truncate">{sub}</div>
    </div>
  );
}
