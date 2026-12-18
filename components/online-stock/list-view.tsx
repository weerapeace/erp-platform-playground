"use client";

/**
 * มุมมอง "แบบรายการ" ของคลังสินค้าออนไลน์ — หน้าตาแบบ Zort ที่ทีมคุ้น (เจ้าของเลือกจาก artifact OnlineStock.dc.html 2026-12-18)
 *   ‹ คลังสินค้า/สาขา (กลับหน้าทางเข้า) · ชื่อคลังตัวใหญ่ + "ดูข้อมูล …" (= แบบละเอียดของคลังนี้) · จำนวน N รายการ, คงเหลือ N
 *   ช่องค้นหาโค้งมน (ส่งคำค้นให้ตารางกลาง) · แท็บ มีสินค้าในสต๊อก / สินค้าหมด · ตารางกลาง DataTable (ติ๊ก · ส่งออก · มือถือเป็นการ์ด)
 *   คอลัมน์: รหัส · รูป+ชื่อ · คงเหลือ · พร้อมขาย (เขียว) · โลโก้ร้านที่ลงขายไว้ · ⋮ (ปรับสต๊อก / โอนเข้าคลังออนไลน์ / ดูรายละเอียด)
 *   ปุ่มที่ยังไม่มีระบบรองรับ (Connect · Marketplace Dashboard · สินค้าเป็นชุด/บริการ · ราคาขาย) ซ่อนไว้ก่อน — รอเจ้าของตัดสิน
 *   2026-12-18 รอบ 2: ดับเบิลคลิก "คงเหลือ" แก้ยอดได้ (ข้อ 4) · แถบคำสั่งหลายรายการติดล่างจอ "ปรับหลายตัว" (ข้อ 5) · ลิ้นชักมีช่องแก้สต็อก (stock-edit-panel)
 *   ตรรกะ lib/online-stock-entry · ดูอย่างเดียว ไม่ส่งยอดขึ้นร้าน · 2 ภาษา (useT)
 */
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { PlatformIconRow } from "@/components/platform-icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { STOCK_SHOP_LABEL, suggestRefillQty, type OnlineStockRow } from "@/lib/online-stock";
import { entryWhLabel, inListTab, listTotals, type EntryWh, type ListRow, type ListTab } from "@/lib/online-stock-entry";
import type { AdjustRow } from "./adjust-modal";

const OnlineStockDrawer = dynamic(() => import("./sku-drawer").then((m) => m.OnlineStockDrawer), { ssr: false });
const StockAdjustModal = dynamic(() => import("./adjust-modal").then((m) => m.StockAdjustModal), { ssr: false });
const StockTransferModal = dynamic(() => import("./adjust-modal").then((m) => m.StockTransferModal), { ssr: false });

const WH_CODE: Record<EntryWh, string> = { online: "WH-ONLINE", fg: "WH-FG", shopee: "WH-SHOPEE", all: "WH-ONLINE" };
const n0 = (n: number) => n.toLocaleString("th-TH");
type Row = ListRow & { shops_text: string } & Record<string, unknown>;

function Qty({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-300">–</span>;
  return <span className={`tabular-nums font-semibold ${v > 0 ? "text-emerald-600" : "text-rose-600"}`}>{n0(v)}</span>;
}

export function OnlineStockListView({ wh, rows, brandName, loading, error, windowDays, onBack, onOpenDetail, onReload, onPatchRows }: {
  wh: EntryWh;
  /** แถวของคลัง+แบรนด์ที่เลือก (ยังไม่กรองแท็บ/คำค้น) */
  rows: ListRow[];
  brandName: string;
  loading: boolean;
  error: string | null;
  windowDays: number;
  onBack: () => void;
  /** เปิดแบบละเอียด (หน้าเดิม) ของคลังนี้ · tab = แท็บของหน้าเดิม เช่น "adjust" */
  onOpenDetail: (tab?: string) => void;
  onReload: () => void;
  /** ลิ้นชักแก้จุดเตือน/ยอดลอยแล้ว → อัปเดตแถวรุ่นเดียวกันในหน้า */
  onPatchRows: (parentId: string | null, patch: Partial<OnlineStockRow>) => void;
}) {
  const t = useT();
  const { can } = useAuth();
  const canAdjust = can("stock.adjust");
  const toast = useToast();
  const [tab, setTab] = useState<ListTab>("in");
  const [q, setQ] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [open, setOpen] = useState<OnlineStockRow | null>(null);
  const [adjustRows, setAdjustRows] = useState<AdjustRow[] | null>(null);
  const [transferRows, setTransferRows] = useState<AdjustRow[] | null>(null);

  const totals = useMemo(() => listTotals(rows), [rows]);
  const inCount = useMemo(() => rows.filter((r) => inListTab("in", r)).length, [rows]);
  const shown: Row[] = useMemo(() => rows.filter((r) => inListTab(tab, r))
    .map((r) => ({ ...r, shops_text: r.shops.map((s) => STOCK_SHOP_LABEL[s]).join(", ") })), [rows, tab]);
  const toAdjust = (r: ListRow): AdjustRow => ({ sku_id: r.sku_id, code: r.code, erp: r.src?.erp ?? null, fg: r.src?.fg ?? null });
  const canTransfer = (r: ListRow) => wh !== "shopee" && (r.src?.fg ?? 0) > 0;
  const whName = entryWhLabel(wh);

  const columns: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: t("รหัส", "Code"), size: 150, cell: ({ row }) => <span className="font-mono text-xs text-slate-800">{row.original.code}</span> },
    {
      id: "name_text", accessorKey: "name_text", header: t("ชื่อสินค้า", "Product name"), size: 360,
      cell: ({ row }) => (
        <div className="flex min-w-0 items-start gap-3">
          <HoverImage url={r2ImageUrl(row.original.image_key, 160)} size={56} />
          <span className="line-clamp-3 text-sm leading-snug text-slate-700">{row.original.name_text || "—"}</span>
        </div>
      ),
    },
    { id: "on_hand", accessorKey: "on_hand", header: t("คงเหลือ", "On hand"), size: 100, meta: { help: wh === "all" ? t("รวมทุกคลัง (แก้ยอดได้ในลิ้นชัก)", "All warehouses together (edit in the side panel)") : t(`ของที่มีใน${whName}ตอนนี้ · ดับเบิลคลิกเพื่อแก้ยอด (ย้อนกลับได้)`, `What is in the ${whName} now · double-click to edit (can be undone)`) }, cell: ({ row }) => <Qty v={row.original.on_hand} /> },
    {
      id: "ready", accessorKey: "ready", header: t("พร้อมขาย", "Available"), size: 100,
      meta: { help: wh === "online" || wh === "all" ? t("คงเหลือในคลังออนไลน์ − จองให้ออเดอร์รอส่ง", "Online warehouse on hand − reserved for orders to ship") : t("เท่ากับคงเหลือ (คลังนี้ไม่มีการจอง)", "Same as on hand (no reservations in this warehouse)") },
      cell: ({ row }) => <Qty v={row.original.ready} />,
    },
    ...(wh === "shopee" || wh === "all" ? [{
      id: "transit", accessorKey: "transit", header: t("ระหว่างทาง", "In transit"), size: 96,
      meta: { help: t("ของที่ส่งไปคลัง Shopee แล้ว ยังไม่ถึง", "Sent to the Shopee warehouse, not arrived yet") },
      cell: ({ row }) => row.original.transit ? <span className="tabular-nums text-blue-700">{n0(row.original.transit)}</span> : <span className="text-slate-300">–</span>,
    } as ColumnDef<Row>] : []),
    {
      id: "shops_text", accessorKey: "shops_text", header: "Marketplace", size: 150,
      meta: { help: t("ร้านที่ลงขาย SKU นี้ไว้ (จับรหัสได้แล้ว)", "Shops that list this SKU (code matched)") },
      cell: ({ row }) => row.original.shops.length ? <PlatformIconRow items={row.original.shops.map((code) => ({ code }))} size={20} /> : <span className="text-slate-300">–</span>,
    },
  ];

  const adjustActions: RowAction<Row>[] = [
    { id: "adjust", label: t("ปรับสต๊อก", "Adjust stock"), iconKey: "edit", defaultPlacement: "menu", onClick: (r) => setAdjustRows([toAdjust(r)]) },
    { id: "transfer", label: t("โอนเข้าคลังออนไลน์", "Move to online warehouse"), defaultPlacement: "menu", onClick: (r) => setTransferRows([toAdjust(r)]), show: canTransfer },
  ];
  const rowActions: RowAction<Row>[] = [
    ...(canAdjust ? adjustActions : []),
    { id: "detail", label: t("ดูรายละเอียด", "View details"), defaultPlacement: "menu", onClick: (r) => r.src && setOpen(r.src), show: (r) => !!r.src },
  ];
  const bulkActions: BulkAction<Row>[] = canAdjust ? [
    { label: t("ปรับหลายตัว", "Adjust selected"), keepSelection: true, onClick: (sel: Row[]) => setAdjustRows(sel.map(toAdjust)) },
    ...(wh !== "shopee" ? [{ label: t("โอนเข้าคลังออนไลน์", "Move to online warehouse"), keepSelection: true, onClick: (sel: Row[]) => setTransferRows(sel.filter(canTransfer).map(toAdjust)) }] : []),
  ] : [];
  const done = () => { onReload(); setResetKey((k) => k + 1); };
  /** ดับเบิลคลิกช่อง "คงเหลือ" แล้วพิมพ์ยอดใหม่ (ข้อ 4) = ตั้งยอดคลังนี้ · เหตุผล นับจริงแล้วไม่ตรง · ย้อนกลับได้ · ทุกคลัง (รวม) แก้ไม่ได้ เพราะเป็นผลรวม */
  const canInline = canAdjust && wh !== "all";
  const inlineEdit = async (r: Row, _field: string, value: string): Promise<string | null> => {
    const n = Number(String(value).replace(/,/g, "").trim());
    if (String(value).trim() === "" || !Number.isInteger(n) || n < 0) { toast.error(t("ยอดต้องเป็นจำนวนเต็ม 0 ขึ้นไป", "Quantity must be a whole number, 0 or more")); return "invalid"; }
    if (n === (r.on_hand ?? 0)) return null;
    try {
      const { postAdjust, notifyAdjustResult } = await import("./adjust-modal");
      const j = await postAdjust({ action: "apply", reason: "count", note: null, source: "inline", lines: [{ sku_id: r.sku_id, warehouse: WH_CODE[wh], mode: "set", qty: n }] });
      notifyAdjustResult(toast, t, j, onReload);
      onReload();
      return null;
    } catch (e) { const m = e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed"); toast.error(m); return m; }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="text-sm text-blue-600 hover:underline sm:text-base">‹ {t("คลังสินค้า/สาขา", "Warehouses / branches")}</button>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">{whName}</h1>
            <button type="button" onClick={() => onOpenDetail()} className="text-sm text-blue-600 hover:underline sm:text-base">{t(`ดูข้อมูล ${whName}`, `View ${whName} details`)}</button>
          </div>
          <div className="mt-2 text-base text-slate-800 sm:text-lg">
            {loading && !rows.length ? t("กำลังนับ…", "Counting…") : t(`จำนวน ${n0(totals.count)} รายการ, คงเหลือ ${n0(totals.onHand)}`, `${n0(totals.count)} items, ${n0(totals.onHand)} on hand`)}
            <span className="ml-1.5 text-sm text-slate-500">· {t("แบรนด์", "Brand")} {brandName}</span>
          </div>
        </div>
        {canAdjust && (
          <button type="button" onClick={() => onOpenDetail("adjust")}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-5 text-sm text-slate-600 hover:bg-white sm:h-11 sm:px-7">
            <Icon value="i:file-spreadsheet" />{t("นำเข้าไฟล์ (Excel)", "Import file (Excel)")}
          </button>
        )}
      </div>

      <label className="flex h-11 w-full max-w-xl items-center gap-2 rounded-full border border-slate-300 bg-white px-5 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:h-12">
        <Icon value="i:search" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา รหัส / ชื่อสินค้า", "Search code / product name")}
          className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 sm:text-base" />
        {q && <button type="button" onClick={() => setQ("")} aria-label={t("ล้างคำค้น", "Clear search")} className="text-slate-400 hover:text-slate-600"><Icon value="i:x" /></button>}
      </label>

      <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as ListTab); setResetKey((x) => x + 1); }}
        items={[
          { key: "in", label: t("มีสินค้าในสต๊อก", "In stock"), count: loading && !rows.length ? null : inCount },
          { key: "out", label: t("สินค้าหมด", "Out of stock"), count: loading && !rows.length ? null : rows.length - inCount },
        ]} />

      <DataTable<Row>
        data={shown}
        columns={columns}
        loading={loading && !rows.length}
        error={error ?? undefined}
        onRetry={onReload}
        emptyMessage={tab === "in" ? t("ไม่มีสินค้าที่มีของในคลังนี้", "No products with stock in this warehouse") : t("ไม่มีสินค้าหมดในคลังนี้", "Nothing out of stock in this warehouse")}
        search={q}
        onSearchChange={setQ}
        searchableKeys={["code", "name_text"]}
        onRowClick={(r) => r.src && setOpen(r.src)}
        rowActions={rowActions}
        selectable
        selectionResetKey={resetKey}
        bulkActions={bulkActions}
        bulkUnit="SKU"
        bulkBarPosition="bottom"
        inlineEditFields={canInline ? ["on_hand"] : []}
        onInlineEdit={canInline ? inlineEdit : undefined}
        bulkRowLabel={(r) => r.code}
        tableId={`online-stock-list-${wh}`}
        exportFilename={`online-stock-${wh}`}
        exportEntityType="online_stock"
        canCheck={(p) => can(p as Parameters<typeof can>[0])}
        pageSize={50}
        enableCards
        cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["on_hand", "ready"], lines: ["shops_text"] }}
      />

      {open && (
        <OnlineStockDrawer row={open} windowDays={windowDays} canEdit={can("products.platforms.edit")} onClose={() => setOpen(null)}
          onLowAt={(pid, lowAt, custom) => { onPatchRows(pid, { low_at: lowAt, low_at_custom: custom }); setOpen((o) => o && { ...o, low_at: lowAt, low_at_custom: custom }); }}
          onFloat={(pid, qty) => { onPatchRows(pid, { float_qty: qty }); setOpen((o) => o && { ...o, float_qty: qty }); }}
          suggestQty={suggestRefillQty(open)} onProductChanged={onReload} />
      )}
      {adjustRows && <StockAdjustModal rows={adjustRows} defaultWarehouse={WH_CODE[wh]} onClose={() => setAdjustRows(null)} onDone={done} />}
      {transferRows && <StockTransferModal rows={transferRows} onClose={() => setTransferRows(null)} onDone={done} />}
    </div>
  );
}
