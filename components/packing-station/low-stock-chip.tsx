"use client";

/**
 * ป้าย "ของใกล้หมด" บนหัวหน้าแพ็คสินค้า (/packing) — เจ้าของเลือก 2026-12-17 ข้อเสนอ 4
 *   เห็นเฉพาะคนที่สั่งซื้อได้ (pr.create) + ดูสต็อกออนไลน์ได้ (products.platforms.view) = หัวหน้า · คนแพ็คทั่วไปไม่เห็น (ไม่มีราคา)
 *   นับเฉพาะตัวที่ "มีออเดอร์รอส่ง" และใกล้หมด/หมดในคลังออนไลน์ (กติกาเดียวกับแท็บสั่งซื้อเติม: refillCandidates · lib/online-stock)
 *   กด = ป๊อปรายการ + ปุ่ม "สั่งซื้อเติม" ไปแท็บสั่งซื้อเติม (/master/online-stock?tab=refill) — ไม่สร้างใบที่นี่
 *   โหลดช้ากว่าหน้า 3 วินาที (ไม่แย่งโหลดกับสถานีแพ็ค) · ข้อมูลจาก GET /api/online-stock (เก็บผล 60 วิ)
 *   กดรหัส SKU / รุ่น = ลิ้นชักซ้อน SKU/Parent (useProductPeek) ไม่ออกจากแอปแพ็ค — เจ้าของเลือก 2026-12-17 ข้อเสนอ 6
 * ของกลาง: ERPModal · MasterRecordDrawer (ผ่าน online-stock/product-peek) · HoverImage · Icon · useT
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { refillCandidates, type OnlineStockRow } from "@/lib/online-stock";
import { useProductPeek, PeekChip } from "@/components/online-stock/product-peek";

export function PackLowStockChip({ className = "" }: { className?: string }) {
  const { can, permsReady } = useAuth();
  const t = useT();
  const allowed = permsReady && can("pr.create") && can("products.platforms.view");
  const [rows, setRows] = useState<OnlineStockRow[] | null>(null);
  const [windowDays, setWindowDays] = useState(30);
  const [open, setOpen] = useState(false);
  const peek = useProductPeek();

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    const timer = setTimeout(() => {
      apiFetch("/api/online-stock").then((r) => r.json())
        .then((j: { rows?: OnlineStockRow[]; window_days?: number }) => { if (alive) { setRows(j.rows ?? []); setWindowDays(j.window_days ?? 30); } })
        .catch(() => { if (alive) setRows([]); });
    }, 3000);
    return () => { alive = false; clearTimeout(timer); };
  }, [allowed]);

  const list = useMemo(() => (rows ? refillCandidates(rows.filter((r) => r.pending > 0), windowDays) : []), [rows, windowDays]);
  if (!allowed || !rows || list.length === 0) return null;
  const out = list.filter((c) => c.left <= 0).length;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm ${out ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-800"} ${className}`}
        title={t("สินค้าที่มีออเดอร์รอส่ง แต่ในคลังออนไลน์ใกล้หมด/หมด", "Items with orders to ship that are low / out in the online warehouse")}>
        <Icon value="i:alert-triangle" />{t(`ของใกล้หมด ${list.length}`, `Low stock ${list.length}`)}{out ? <span className="text-xs">· {t(`หมด ${out}`, `out ${out}`)}</span> : null}
      </button>
      {open && (
        <ERPModal open onClose={() => setOpen(false)} size="md" title={t("ของใกล้หมด (มีออเดอร์รอส่ง)", "Low stock (orders waiting)")}
          footer={<>
            <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
            <Link href="/master/online-stock?tab=refill" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"><Icon value="i:shopping-cart-plus" />{t("สั่งซื้อเติม", "Buy to refill")}</Link>
          </>}>
          {list.some((c) => c.from_shop) && <p className="mb-2 text-[11px] text-slate-500">{t("\"(ร้าน)\" = คลังออนไลน์ยังไม่ตั้งยอด ใช้ยอดบนร้านแทน", "\"(shop)\" = online warehouse not set yet, using shop stock")}</p>}
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {list.slice(0, 100).map((c) => (
              <li key={c.sku_id} className="flex items-center gap-2 px-2.5 py-2">
                <HoverImage url={r2ImageUrl(c.row.image_key, 120)} size={36} rounded="rounded-md" />
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-1"><PeekChip tone="slate" label={c.code} title={t("เปิด SKU (ซ้อนบนหน้านี้)", "Open SKU (on top of this page)")} onClick={() => peek.open("sku", c.sku_id)} />{c.row.parent_id && c.row.parent_code ? <PeekChip label={t(`รุ่น ${c.row.parent_code}`, `Model ${c.row.parent_code}`)} title={t("เปิด Parent SKU (ซ้อนบนหน้านี้)", "Open Parent SKU (on top of this page)")} onClick={() => peek.open("parent", c.row.parent_id!)} /> : null}</div><div className="truncate text-xs text-slate-500">{c.name_text}</div></div>
                <div className="shrink-0 text-right text-xs">
                  <div className={c.left <= 0 ? "font-medium text-rose-600" : "font-medium text-amber-700"}>{c.left <= 0 ? t("หมด", "Out") : t(`เหลือ ${c.left}`, `${c.left} left`)}{c.from_shop ? <span className="ml-1 font-normal text-slate-400">{t("(ร้าน)", "(shop)")}</span> : null}</div>
                  <div className="text-slate-500">{t(`รอส่ง ${c.row.pending}`, `${c.row.pending} to ship`)}</div>
                </div>
              </li>
            ))}
          </ul>
        </ERPModal>
      )}
      {peek.drawer}
    </>
  );
}
