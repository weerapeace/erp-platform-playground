"use client";

/**
 * แท็บ "สั่งซื้อเติม" ในหน้าสต็อกขายออนไลน์ (/master/online-stock?tab=refill) — เจ้าของเลือก 2026-12-17 แบบ A + ข้อเสนอ 1, 2, 3, 6
 *   ซื้อสินค้าสำเร็จรูปเข้าคลังออนไลน์ (WH-ONLINE) ด้วยระบบขอซื้อ/สั่งซื้อ/รับของเดิม — ไม่ใช่ระบบซื้อชุดใหม่
 *   รายการ = ตัวที่ขายได้ (มียอดขาย 30 วัน) และใกล้หมด/ควรเติม/หมด · จำนวนแนะนำ = suggestRefillQty (lib/online-stock)
 *   ติ๊กแล้ว "สั่งซื้อเข้าคลังออนไลน์" → PrCreateModal กลาง (stockTarget) ซึ่งเลือกบริษัทผู้ซื้อ + ร้านประจำบริษัท (หลุยส์ → ISG)
 *     และหักที่สั่งค้างออกให้ · ใบจำคลังปลายทาง → รับของแล้วเข้า WH-ONLINE เอง (app/api/purchasing/receive)
 *   คลังออนไลน์ยังไม่ตั้งยอด → แถบบอกให้นับของจริง / นำเข้าไฟล์ก่อน (ข้อเสนอ 6 · ของกลางที่มีอยู่แล้ว)
 * ของกลาง: DataTable · HoverImage · PrCreateModal (ผู้เรียกเปิด) · กติกา lib/online-stock · 2 ภาษา useT
 */
import { useMemo } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { toneClass } from "@/lib/tone";
import { refillCandidates, coverLabel, type OnlineStockRow, type RefillCandidate } from "@/lib/online-stock";
import type { PrCreateItem } from "@/components/pr-create-modal";

type Row = RefillCandidate & { name_text: string } & Record<string, unknown>;
const n0 = (n: number) => n.toLocaleString("th-TH");

export function OnlineStockRefillView({ loading, rows, windowDays, canBuy, onBuy, onGoAdjust }: {
  loading?: boolean;
  rows: OnlineStockRow[];
  windowDays: number;
  /** มีสิทธิ์สร้างใบขอซื้อ (pr.create) */
  canBuy: boolean;
  /** เปิดป๊อปสร้างใบขอซื้อ (ผู้เรียกใส่ stockTarget คลังออนไลน์) */
  onBuy: (items: PrCreateItem[]) => void;
  onGoAdjust: () => void;
}) {
  const t = useT();
  const data: Row[] = useMemo(() => refillCandidates(rows, windowDays).map((c) => ({ ...c, name_text: c.name_text })), [rows, windowDays]);
  const noCentral = useMemo(() => rows.length > 0 && rows.every((r) => r.erp == null), [rows]);

  const cols: ColumnDef<Row>[] = [
    { id: "img", header: "", size: 48, enableSorting: false, cell: ({ row }) => <HoverImage url={r2ImageUrl(row.original.row.image_key, 120)} size={36} rounded="rounded-md" /> },
    { id: "code", accessorKey: "code", header: t("สินค้า", "Product"), size: 260, cell: ({ row }) => (
      <div className="min-w-0"><div className="font-mono text-xs text-slate-700">{row.original.code}</div><div className="truncate text-xs text-slate-500" title={row.original.name_text}>{row.original.name_text}</div></div>
    ) },
    { id: "left", accessorKey: "left", header: t("เหลือขายได้", "Left to sell"), size: 90, meta: { help: t("คลังออนไลน์ − จองให้ออเดอร์รอส่ง · ยังไม่ตั้งยอดคลัง = ยอดบนร้าน − รอส่ง", "Online warehouse − reserved for orders · warehouse not set yet = shop stock − to ship") },
      cell: ({ row }) => <span className={`tabular-nums font-medium ${row.original.left <= 0 ? "text-rose-600" : "text-amber-700"}`}>{n0(row.original.left)}{row.original.from_shop ? <span className="ml-1 text-[10px] font-normal text-slate-400">{t("(ร้าน)", "(shop)")}</span> : null}</span> },
    { id: "sold", accessorKey: "sold", header: t(`ขาย ${windowDays} วัน`, `Sold ${windowDays}d`), size: 80, cell: ({ row }) => <span className="tabular-nums">{n0(row.original.sold)}</span> },
    { id: "cover", accessorKey: "cover_days", header: t("พอขาย", "Covers"), size: 80, cell: ({ row }) => <span className={`tabular-nums ${row.original.left <= 0 ? "text-rose-600" : ""}`}>{row.original.left <= 0 ? t("หมด", "Out") : coverLabel(row.original.cover_days)}</span> },
    { id: "suggest", accessorKey: "suggest", header: t("แนะนำสั่ง", "Suggested"), size: 90, meta: { help: t("ให้พอขาย 28 วัน (ขายต่อวัน × 28 − ที่เหลือ) · ในป๊อปจะหักที่สั่งค้างอยู่ออกให้อีกที แก้จำนวนได้", "Enough for 28 days (daily sales × 28 − left) · the next step also subtracts what's already on order; you can edit it") },
      cell: ({ row }) => <span className={`rounded px-1.5 py-px text-xs font-medium tabular-nums ${toneClass("info")}`}>{n0(row.original.suggest)}</span> },
  ];
  const toItems = (sel: Row[]): PrCreateItem[] => sel.map((r) => ({ sku_id: r.sku_id, code: r.code, name: r.name_text || r.code, image: r2ImageUrl(r.row.image_key, 120), image_key: r.row.image_key, qty: r.suggest }));
  const bulk: BulkAction<Row>[] = canBuy ? [{ label: t("สั่งซื้อเข้าคลังออนไลน์", "Buy into online warehouse"), onClick: (sel: Row[]) => onBuy(toItems(sel)) }] : [];

  return (
    <div className="space-y-3">
      {noCentral && (
        <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${toneClass("warning")}`}>
          <Icon value="i:alert-triangle" />
          <span className="min-w-0 flex-1">{t("คลังออนไลน์ยังไม่ตั้งยอด — ตอนนี้จำนวนแนะนำคิดจากยอดบนร้านแทน · นับของจริงรอบแรกก่อน ตัวเลขจะแม่นขึ้น", "The online warehouse has no stock set yet — suggestions use shop stock for now · do a first real count to make them accurate")}</span>
          <Link href="/inventory/count" className="rounded-md border border-current/30 bg-white px-2 py-1 text-xs">{t("นับคลังออนไลน์", "Count online warehouse")}</Link>
          <button type="button" onClick={onGoAdjust} className="rounded-md border border-current/30 bg-white px-2 py-1 text-xs">{t("นำเข้าไฟล์ Zort / BigSeller", "Import Zort / BigSeller file")}</button>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("ตัวที่ขายได้และใกล้หมด/หมด · ติ๊กแล้วกด \"สั่งซื้อเข้าคลังออนไลน์\" → เลือกบริษัท/ร้าน (หลุยส์ใช้ ISG เป็นค่าตั้งต้น) → ได้ใบขอซื้อ · รับของแล้วเข้าคลังออนไลน์อัตโนมัติ", "Selling items that are low or out · tick and press \"Buy into online warehouse\" → pick company / supplier (Louis defaults to ISG) → purchase requests are created · received goods go into the online warehouse automatically")}</p>
      <DataTable<Row> data={data} columns={cols} loading={loading} selectable={canBuy} bulkActions={bulk} bulkUnit={t("รายการ", "items")} bulkRowLabel={(r) => r.code}
        emptyMessage={t("ไม่มีตัวที่ต้องเติมตอนนี้", "Nothing needs a refill right now")} searchPlaceholder={t("ค้นรหัส / ชื่อ", "Search code / name")} searchableKeys={["code", "name_text"]}
        tableId="online-stock-refill" exportFilename="online-stock-refill" pageSize={50}
        enableCards cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["left", "sold", "suggest"] }} />
    </div>
  );
}
