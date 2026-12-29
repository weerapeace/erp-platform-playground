"use client";

/**
 * แท็บ "รายการในออเดอร์" ในหน้าจับคู่สินค้า (/master/sku-match · 2026-12-01)
 *   รายการในออเดอร์ร้าน (Shopee/Lazada/TikTok/LINE) ที่ยังไม่รู้ว่าเป็น SKU ไหน รวมตามร้าน+รหัส + ตัวเดา
 *   จับคู่ด้วยป๊อปกลาง SkuMatchDialog → บันทึกคู่ที่เดียวกับรหัสบนร้าน (/api/online-stock/match) → ระบบเติม SKU ให้รายการออเดอร์ทุกใบของรหัสนั้น
 *   ย้อนกลับได้จากแจ้งผลมุมจอ (ยกเลิกคู่ · รายการออเดอร์ที่เติมไปแล้วคงไว้)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { STOCK_SHOP_LABEL, ONLINE_STOCK_SHOPS, type StockShop } from "@/lib/online-stock";
import { CONFIDENCE_LABEL, CONFIDENCE_LABEL_EN } from "@/lib/online-stock-match";
import type { OrderMatchItem } from "@/lib/sku-match-orders-server";
import { SkuMatchDialog } from "./index";

type Row = OrderMatchItem & Record<string, unknown> & { shop_label: string; sug_code: string };
const n0 = (n: number) => n.toLocaleString("th-TH");

/** onMatched = เรียกหลังจับคู่/ย้อนกลับสำเร็จ (เช่น หน้ากำไรคิดใหม่ · /master/platform-profit 2026-12-05) */
export function OrderItemsMatchView({ onMatched }: { onMatched?: () => void } = {}) {
  const { can } = useAuth();
  const t = useT();
  const toast = useToast();
  const canEdit = can("products.platforms.edit");
  const [items, setItems] = useState<OrderMatchItem[] | null>(null);
  const [emailCount, setEmailCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shop, setShop] = useState<StockShop | "">("");
  const [open, setOpen] = useState<Row | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/sku-match/orders"); const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      setItems(j.items as OrderMatchItem[]); setEmailCount(j.email_unmatched ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  /** บันทึกคู่ (ที่เดียวกับรหัสบนร้าน) — โยน error ให้ป๊อปโชว์ · ย้อนกลับ = ยกเลิกคู่ */
  const save = async (list: { shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; ignore?: boolean }[], msg: string, undo = false) => {
    const r = await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: list }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
    const prev = (j.previous ?? []) as { shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; ignore: boolean }[];
    if (undo) toast.success(t("ย้อนกลับแล้ว", "Undone"));
    else toast.undo(`${msg}${j.order_items ? t(` · เติม SKU ให้รายการออเดอร์ ${n0(j.order_items)} รายการ`, ` · filled ${n0(j.order_items)} order lines`) : ""}`, async () => { await save(prev.map((p) => ({ ...p })), "", true); }, { ms: 10000 });
    setResetKey((k) => k + 1);
    await load();
    onMatched?.();
  };

  const rows: Row[] = useMemo(() => (items ?? []).filter((x) => !shop || x.shop === shop)
    .map((x) => ({ ...x, shop_label: STOCK_SHOP_LABEL[x.shop], sug_code: x.suggestion?.code ?? "" })), [items, shop]);

  const cols: ColumnDef<Row>[] = [
    { id: "shop_label", accessorKey: "shop_label", header: t("ร้าน", "Shop"), size: 70 },
    { id: "code", accessorKey: "code", header: t("รหัสในออเดอร์", "Code in order"), size: 170, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "name", accessorKey: "name", header: t("ชื่อในออเดอร์", "Name in order"), size: 300, cell: ({ row }) => <span className="line-clamp-2 text-xs text-slate-600">{row.original.name ?? "—"}</span> },
    { id: "qty", accessorKey: "qty", header: t("ชิ้น", "Qty"), size: 60 },
    { id: "orders", accessorKey: "orders", header: t("ออเดอร์", "Orders"), size: 70 },
    { id: "sug_code", accessorKey: "sug_code", header: t("ระบบเดาว่าเป็น", "Best guess"), size: 210, cell: ({ row }) => {
      const s = row.original.suggestion;
      return s ? <span className="text-xs"><span className="font-mono">{s.code}</span> <span className="rounded bg-amber-50 px-1 text-[11px] text-amber-800">{t(CONFIDENCE_LABEL[s.confidence], CONFIDENCE_LABEL_EN[s.confidence])}</span> <span className="text-[11px] text-slate-400">{s.why}</span></span> : <span className="text-xs text-slate-400">{t("เดาไม่ได้", "No guess")}</span>;
    } },
    { id: "last_order_no", accessorKey: "last_order_no", header: t("ออเดอร์ล่าสุด", "Latest order"), size: 140, cell: ({ row }) => <span className="font-mono text-[11px] text-slate-500 select-all">{row.original.last_order_no ?? "—"}</span> },
  ];
  const actions: RowAction<Row>[] = canEdit ? [
    { id: "accept", label: t("ยืนยันตามที่เดา", "Accept guess"), variant: "success", showLabel: true, onClick: (r) => void save([{ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: r.suggestion!.sku_id }], t(`จับคู่ ${r.code} → ${r.suggestion!.code} แล้ว`, `Matched ${r.code} → ${r.suggestion!.code}`)).catch((e) => toast.error(e.message)), show: (r) => !!r.suggestion },
    { id: "match", label: t("จับคู่ / สร้าง SKU ใหม่", "Match / create SKU"), showLabel: true, onClick: (r) => setOpen(r) },
  ] : [];
  const bulk: BulkAction<Row>[] = canEdit ? [
    { label: t("ยืนยันตามที่เดา", "Accept guess"), onClick: (sel) => void save(sel.filter((r) => r.suggestion).map((r) => ({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: r.suggestion!.sku_id })), t("จับคู่แล้ว", "Matched")).catch((e) => toast.error(e.message)) },
  ] : [];
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
        {t("รายการในออเดอร์ที่ระบบยังไม่รู้ว่าเป็น SKU ไหน (ยอดขาย/สต็อก/แพ็กของตัวนี้จะไม่แม่น) · จับคู่ครั้งเดียว ระบบเติมให้ทุกออเดอร์ของรหัสนั้น + ออเดอร์ใหม่ทุก 10 นาที · ใช้คู่เดียวกับแท็บรหัสบนร้าน", "Order lines with no known SKU (their sales, stock and packing won't be accurate) · match once and every order with that code is filled in, new orders every 10 minutes · shares matches with the shop codes tab")}
        {emailCount != null && emailCount > 0 && <> {t(`· ออเดอร์จากเมลยังไม่รู้ SKU ${n0(emailCount)} รายการ`, `· ${n0(emailCount)} email order lines have no SKU`)} → <Link href="/admin/platform-email?tab=pending" className="text-blue-700 underline">{t("ไปยืนยันสินค้าจากเมล", "Confirm products from email")}</Link></>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={chip(!shop)} onClick={() => setShop("")}>{t("ทุกร้าน", "All shops")} {items ? n0(items.length) : "…"}</button>
        {ONLINE_STOCK_SHOPS.map((s) => <button key={s} type="button" className={chip(shop === s)} onClick={() => setShop(shop === s ? "" : s)}>{STOCK_SHOP_LABEL[s]} {items ? n0(items.filter((x) => x.shop === s).length) : ""}</button>)}
      </div>
      <DataTable<Row> data={rows} columns={cols} loading={items == null && !error} error={error ?? undefined} onRetry={() => void load()}
        emptyMessage={t("ไม่มีรายการในออเดอร์ที่ต้องจับคู่", "Nothing to match")} searchPlaceholder={t("ค้นรหัส / ชื่อ / เลขออเดอร์", "Search code / name / order no.")} searchableKeys={["code", "name", "last_order_no", "sug_code"]}
        rowActions={actions} selectable={canEdit} selectionResetKey={resetKey} bulkActions={bulk} bulkUnit={t("รหัส", "codes")} tableId="sku-match-orders" pageSize={50}
        exportFilename="sku-match-orders" exportEntityType="sku_match_orders" canCheck={(p) => can(p as Parameters<typeof can>[0])}
        enableCards cardConfig={{ primary: "code", subtitle: "name", metrics: ["qty", "orders"], lines: ["shop_label", "sug_code"] }} />
      <SkuMatchDialog
        item={open ? { code: open.code, label: open.name, source: `ออเดอร์ ${STOCK_SHOP_LABEL[open.shop]} · ${open.orders} ออเดอร์`, suggestion: open.suggestion ? { sku_id: open.suggestion.sku_id, code: open.suggestion.code, color: open.suggestion.color, confidence: CONFIDENCE_LABEL[open.suggestion.confidence], why: open.suggestion.why } : null } : null}
        onClose={() => setOpen(null)}
        onMatch={(skuId, skuCode) => save([{ shop: open!.shop, code: open!.code, brand_id: open!.brand_id, sku_id: skuId }], t(`จับคู่ ${open!.code} → ${skuCode} แล้ว`, `Matched ${open!.code} → ${skuCode}`))}
        onIgnore={() => save([{ shop: open!.shop, code: open!.code, brand_id: open!.brand_id, sku_id: null, ignore: true }], t("ตั้งเป็นไม่ต้องจับคู่", "Marked as no match needed"))} />
    </div>
  );
}
