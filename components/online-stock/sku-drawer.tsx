"use client";

/**
 * ลิ้นชัก SKU ในหน้าสต็อกขายออนไลน์ (ข้อเสนอ 1 + 3)
 *   ยอดแต่ละรายการบนร้าน · ออเดอร์รอส่ง · ประวัติ 90 วัน (ขายออก/ยกเลิก/รับคืน/ปรับ-โอนคลัง) · ยอดในระบบรายคลัง
 *   จุดเตือนใกล้หมดของรุ่นนี้ — แก้ได้ · ล้างกลับค่าเริ่มได้ · ย้อนกลับได้จากแจ้งผลมุมจอ (toast.undo) · audit ที่ API
 *   กด "รุ่น XXX" / "เปิด SKU" = ลิ้นชักซ้อน Parent/SKU (useProductPeek · ไม่ออกจากหน้า) — เจ้าของเลือก 2026-12-17
 * ของกลาง: Drawer · MasterRecordDrawer (ผ่าน product-peek) · HoverImage · Icon · useToast · apiFetch · ข้อมูล GET /api/online-stock/sku · บันทึก PATCH /api/online-stock/rules
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { PLATFORM_ORDER_STATUS_META, isPlatformOrderStatus, type PlatformOrderStatus } from "@/lib/platform-order-status";
import {
  ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, EVENT_META, LOW_AT_MAX, deriveStock, coverLabel, isStockShop,
  type OnlineStockRow, type StockEvent, type StockShop,
  centralStock, shopGaps, displayName,
} from "@/lib/online-stock";
import type { OnlineStockSkuDetail } from "@/lib/online-stock-server";
import { FlagBadges } from "./flag-badges";
import { useProductPeek, PeekChip } from "./product-peek";
import { StockEditPanel } from "./stock-edit-panel";
import { useAuth } from "@/components/auth";

const n0 = (n: number) => n.toLocaleString("th-TH");
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "—");
/** สถานะ "ขายปกติ" ของแต่ละร้าน — ไม่ต้องโชว์ (โชว์เฉพาะปิดขาย/รอตรวจ ฯลฯ) */
const NORMAL_STATUS = new Set(["normal", "active", "activate", "live", "approved"]);
/** ป้ายสถานะออเดอร์ภาษาอังกฤษ (ของกลาง PLATFORM_ORDER_STATUS_META ยังไม่มี label_en) */
const ORDER_STATUS_EN: Record<PlatformOrderStatus, string> = { new: "To ship", confirmed: "Confirmed (stock deducted)", packed: "Packed, awaiting carrier", shipped: "Shipped", cancelled: "Cancelled" };
const shopLabel = (c: string | null) => (c && isStockShop(c) ? STOCK_SHOP_LABEL[c] : c ?? "—");

export function OnlineStockDrawer({ row, windowDays, canEdit, onClose, onLowAt, onFloat, onRefill, suggestQty, onProductChanged }: {
  row: OnlineStockRow; windowDays: number; canEdit: boolean; onClose: () => void;
  /** แก้ Parent/SKU ในลิ้นชักซ้อนแล้ว — ให้หน้าโหลดยอดใหม่ */
  onProductChanged?: () => void;
  onLowAt: (parentId: string | null, lowAt: number, custom: boolean) => void;
  onFloat: (parentId: string | null, qty: number | null) => void;
  onRefill?: () => void; suggestQty: number;
}) {
  const toast = useToast();
  const t = useT();
  const { can } = useAuth();
  const [detail, setDetail] = useState<OnlineStockSkuDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lowInput, setLowInput] = useState(String(row.low_at));
  const [saving, setSaving] = useState(false);
  const d = deriveStock(row, windowDays);
  const central = centralStock(row);
  const gaps = shopGaps(row);

  const loadDetail = () => {
    setDetail(null); setErr(null);
    apiFetch(`/api/online-stock/sku?id=${row.sku_id}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setDetail(j as OnlineStockSkuDetail);
    }).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดประวัติไม่สำเร็จ", "Couldn't load history")));
  };
  useEffect(loadDetail, [row.sku_id]);   // eslint-disable-line react-hooks/exhaustive-deps
  // เปิด Parent / SKU ลูก เป็นลิ้นชักซ้อน (ไม่ออกจากหน้า) · แก้แล้วโหลดยอดในป๊อป + ตารางใหม่
  const peek = useProductPeek(() => { loadDetail(); onProductChanged?.(); });
  useEffect(() => { setLowInput(String(row.low_at)); }, [row.low_at]);

  /** ตั้งจุดเตือน (value null = กลับค่าเริ่ม) · คืนค่าก่อนแก้ไว้ย้อนกลับ */
  const saveLowAt = async (value: number | null, opts: { undo?: boolean } = {}) => {
    if (!row.parent_id) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: row.parent_id, low_at: value }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      const rules = j.rules as { default: number; parents: Record<string, number> };
      const custom = rules.parents[row.parent_id] != null;
      const lowAt = custom ? rules.parents[row.parent_id] : rules.default;
      onLowAt(row.parent_id, lowAt, custom);
      const prev = (j.previous as { low_at: number | null }).low_at;
      if (!opts.undo) toast.undo(value == null ? t("กลับไปใช้จุดเตือนค่าเริ่มแล้ว", "Back to the default alert level") : t(`ตั้งจุดเตือนรุ่นนี้เป็น ≤ ${value} ชิ้นแล้ว`, `Alert level for this model set to ≤ ${value}`), () => saveLowAt(prev, { undo: true }));
      else toast.success(t("ย้อนกลับแล้ว", "Undone"));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSaving(false); }
  };
  const lowValid = /^\d+$/.test(lowInput.trim()) && Number(lowInput) <= LOW_AT_MAX;
  const [floatInput, setFloatInput] = useState(row.float_qty == null ? "" : String(row.float_qty));
  useEffect(() => { setFloatInput(row.float_qty == null ? "" : String(row.float_qty)); }, [row.float_qty]);
  /** ยอดลอย (สินค้าสั่งผลิต) — ตอนส่งยอดขึ้นร้านใช้ค่านี้แทนยอดจริง · null = เลิกใช้ */
  const saveFloat = async (value: number | null, opts: { undo?: boolean } = {}) => {
    if (!row.parent_id) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: row.parent_id, float_qty: value }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      onFloat(row.parent_id, j.float_qty ?? null);
      const prev = (j.previous as { float_qty: number | null }).float_qty;
      if (!opts.undo) toast.undo(value == null ? t("เลิกใช้ยอดลอยแล้ว", "Fixed display qty turned off") : t(`ตั้งยอดลอยรุ่นนี้เป็น ${value} ชิ้นแล้ว`, `Fixed display qty for this model set to ${value}`), () => saveFloat(prev, { undo: true }));
      else toast.success(t("ย้อนกลับแล้ว", "Undone"));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSaving(false); }
  };

  return (
    <>
    <Drawer open onClose={onClose} title={row.code} description={displayName(row) || undefined} size="lg" storageKey="online-stock-sku">
      <div className="space-y-4 text-sm">
        <div className="flex items-start gap-3">
          <HoverImage url={r2ImageUrl(row.image_key, 240)} size={64} previewSize={320} />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs text-slate-500">{t("รุ่น", "Model")} {row.parent_id && row.parent_code
              ? <PeekChip label={row.parent_code} title={t("เปิด Parent SKU (ซ้อนบนหน้านี้)", "Open Parent SKU (on top of this page)")} onClick={() => peek.open("parent", row.parent_id!)} />
              : row.parent_code ?? "—"} · {t(`ขาย ${windowDays} วัน`, `Sold in ${windowDays} days`)} <b className="text-slate-700">{n0(row.sold)}</b> {t("ชิ้น", "pcs")} · {t(`เฉลี่ย ${d.perDay.toFixed(1)}/วัน`, `avg ${d.perDay.toFixed(1)}/day`)}</div>
            <div className="text-xs text-slate-500">{t("พอขายอีก", "Enough for")} <b className="text-slate-700">{coverLabel(d.coverDays)}</b> ({t("คิดจากยอดสูงสุดที่ร้านโชว์", "based on highest shop stock")} {d.ref == null ? "—" : n0(d.ref)} − {t("รอส่ง", "to ship")} {n0(row.pending)})</div>
            {d.flags.length > 0 && <FlagBadges flags={d.flags} max={8} />}
            <div><PeekChip tone="slate" label={t(`เปิด SKU ${row.code}`, `Open SKU ${row.code}`)} title={t("ดู/แก้ SKU นี้ (ซ้อนบนหน้านี้)", "View / edit this SKU (on top of this page)")} onClick={() => peek.open("sku", row.sku_id)} /></div>
          </div>
        </div>

        {/* แก้สต็อกบนสุด (เจ้าของเลือก 2026-12-18 ข้อ 1, 2, 3, 6) */}
        {can("stock.adjust") && <StockEditPanel skuId={row.sku_id} code={row.code} pending={row.pending} onSaved={() => { loadDetail(); onProductChanged?.(); }} />}

        {/* สต๊อกกลาง + ที่มาของเลข (สเปก 6 ธ.ค. ข้อ 1) · คลังสินค้าสำเร็จ/ช่องหลักย้ายจากตารางมาไว้ตรงนี้ */}
        <section className="rounded-lg border border-slate-200 px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xs text-slate-500">{t("สต๊อกกลาง (ขายได้ตอนนี้)", "Central stock (sellable now)")}</span>
            {central == null
              ? <span className="text-sm text-slate-500">{t("ยังไม่ตั้งยอด — ตั้งจากไฟล์ Zort/BigSeller ที่แท็บ \"เทียบโปรแกรมเดิม\"", "Not set yet — set it from a Zort/BigSeller file in the \"Compare old system\" tab")}</span>
              : <span className={`text-xl font-semibold tabular-nums ${central <= 0 ? "text-rose-600" : "text-slate-900"}`}>{n0(central)}</span>}
          </div>
          {central != null && <div className="mt-0.5 text-xs text-slate-500">{t("มีในคลังออนไลน์", "Online warehouse")} {n0(row.erp ?? 0)} − {t("จองให้ออเดอร์รอส่ง", "reserved for orders to ship")} {n0(row.pending)} = {n0(central)}{row.float_qty != null ? t(` · ยอดลอยที่ส่งขึ้นร้าน ${n0(row.float_qty)}`, ` · fixed display qty sent to shops ${n0(row.float_qty)}`) : ""}</div>}
          {gaps.length > 0 && <div className="mt-1 text-xs text-amber-800">{t("ร้านไม่ตรง:", "Shops differ:")} {gaps.map((g) => g.diff > 0 ? t(`${STOCK_SHOP_LABEL[g.shop]} สูงกว่า ${n0(g.diff)} ชิ้น`, `${STOCK_SHOP_LABEL[g.shop]} ${n0(g.diff)} higher`) : t(`${STOCK_SHOP_LABEL[g.shop]} ต่ำกว่า ${n0(-g.diff)} ชิ้น`, `${STOCK_SHOP_LABEL[g.shop]} ${n0(-g.diff)} lower`)).join(" · ")}</div>}
          <div className="mt-1 text-[11px] text-slate-400">{t("คลังสินค้าสำเร็จ (WH-FG)", "Finished goods (WH-FG)")} {row.fg ? n0(row.fg) : "–"} · {t("ช่องหลัก", "Main bin")} {row.bin || "–"}</div>
        </section>

        <section>
          <h3 className="mb-1.5 text-xs font-semibold text-slate-600">{t("ยอดที่แต่ละร้านแสดง", "Stock shown on each shop")}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ONLINE_STOCK_SHOPS.map((s) => {
              const c = row.shops[s];
              return (
                <div key={s} className="rounded-lg bg-slate-50 px-2.5 py-2">
                  <div className="text-[11px] text-slate-500">{STOCK_SHOP_LABEL[s]}</div>
                  <div className={`text-lg font-semibold tabular-nums ${c?.stock === 0 ? "text-rose-600" : c?.stock != null && c.stock <= row.low_at ? "text-amber-700" : "text-slate-800"}`}>{c ? (c.stock == null ? "?" : n0(c.stock)) : <span className="text-sm font-normal text-slate-400">{t("ไม่ได้ลง", "Not listed")}</span>}</div>
                  {c && c.listings > 1 && <div className="text-[10px] text-slate-400">{t(`ลง ${c.listings} รายการ`, `${c.listings} listings`)}</div>}
                </div>
              );
            })}
          </div>
          {detail && detail.listings.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {detail.listings.map((l) => (
                <li key={`${l.shop}-${l.listing_id}-${l.label}`} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                  <span className="w-14 shrink-0 text-slate-500">{STOCK_SHOP_LABEL[l.shop as StockShop]}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-700" title={l.title ?? ""}>{l.title ?? "—"} <span className="text-slate-400">· {l.label}</span></span>
                  {l.status && !NORMAL_STATUS.has(l.status.toLowerCase()) && <span className="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500" title={t("สถานะบนร้าน", "Status on shop")}>{l.status}</span>}
                  <span className="w-12 shrink-0 text-right font-medium tabular-nums">{l.stock == null ? "?" : n0(l.stock)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold text-slate-600">{t(`จุดเตือนใกล้หมดของรุ่น ${row.parent_code ?? ""}`, `Low-stock alert level for model ${row.parent_code ?? ""}`)}</h3>
            <span className="text-[11px] text-slate-400">{row.low_at_custom ? t("ตั้งเองแล้ว", "Custom") : t("ใช้ค่าเริ่ม", "Default")} · {t("ใช้กับทุกสีในรุ่นนี้", "applies to every colour in this model")}</span>
          </div>
          {row.parent_id ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-slate-500">{t("เหลือ ≤", "Left ≤")}</span>
              <input value={lowInput} onChange={(e) => setLowInput(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" disabled={!canEdit || saving}
                className="h-8 w-20 rounded-md border border-slate-300 px-2 text-right tabular-nums disabled:bg-slate-50" aria-label={t("จุดเตือนใกล้หมด (ชิ้น)", "Low-stock alert level (pcs)")} />
              <span className="text-slate-500">{t("ชิ้น = ใกล้หมด", "pcs = low stock")}</span>
              {canEdit && (
                <>
                  <button type="button" disabled={!lowValid || saving || Number(lowInput) === row.low_at && row.low_at_custom} onClick={() => void saveLowAt(Number(lowInput))}
                    className="h-8 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
                  {row.low_at_custom && <button type="button" disabled={saving} onClick={() => void saveLowAt(null)} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">{t("กลับไปใช้ค่าเริ่ม", "Use default")}</button>}
                </>
              )}
              {!canEdit && <span className="text-[11px] text-slate-400">{t("(ต้องมีสิทธิ์แก้สินค้าบนแพลตฟอร์ม)", "(needs permission to edit platform products)")}</span>}
            </div>
          ) : <p className="mt-1 text-xs text-slate-400">{t("SKU นี้ยังไม่ผูกกับรุ่น — ตั้งจุดเตือนเองไม่ได้ (ใช้ค่าเริ่ม)", "This SKU isn't linked to a model — can't set its own alert level (uses default)")}</p>}
          {row.parent_id && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs font-semibold text-slate-600">{t("ยอดลอย (สินค้าสั่งผลิต)", "Fixed display qty (made to order)")}</span>
              <input value={floatInput} onChange={(e) => setFloatInput(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" disabled={!canEdit || saving} placeholder={t("ไม่ใช้", "Off")}
                className="h-8 w-20 rounded-md border border-slate-300 px-2 text-right tabular-nums disabled:bg-slate-50" aria-label={t("ยอดลอย (ชิ้น)", "Fixed display qty (pcs)")} />
              <span className="text-xs text-slate-500">{t("ชิ้น · ตอนส่งยอดขึ้นร้านจะส่งเลขนี้แทนยอดจริง (ไม่ขึ้นหมด)", "pcs · this number is sent to shops instead of real stock (never shows sold out)")}</span>
              {canEdit && (
                <>
                  <button type="button" disabled={saving || floatInput === "" || Number(floatInput) === row.float_qty} onClick={() => void saveFloat(Number(floatInput))}
                    className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs hover:bg-slate-50 disabled:opacity-50">{t("บันทึก", "Save")}</button>
                  {row.float_qty != null && <button type="button" disabled={saving} onClick={() => void saveFloat(null)} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">{t("เลิกใช้ยอดลอย", "Turn off fixed qty")}</button>}
                </>
              )}
            </div>
          )}
          {onRefill && (
            <button type="button" onClick={onRefill} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50">
              <Icon value="i:shopping-cart-plus" />{t("เปิดใบขอซื้อ / สั่งเติม", "Open purchase request / refill")}
              {d.perDay > 0 && d.flags.some((f) => f === "refill" || f === "low" || f === "out_all") && <span className="text-slate-400">{t(`(แนะนำ ~${n0(suggestQty)} ชิ้น ให้พอขาย 4 สัปดาห์)`, `(suggest ~${n0(suggestQty)} pcs for 4 weeks of sales)`)}</span>}
            </button>
          )}
        </section>

        {!detail && !err && <LoadingState />}
        {err && <ErrorState title={t("โหลดประวัติไม่สำเร็จ", "Couldn't load history")} hint={err} onRetry={loadDetail} />}
        {detail && (
          <>
            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-600">{t("ออเดอร์รอส่ง", "Orders to ship")} ({detail.pending.length})</h3>
              {detail.pending.length ? (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.pending.map((o) => (
                    <li key={o.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                      <span className="font-mono text-slate-700 select-all">{o.order_no ?? "—"}</span>
                      <span className="text-slate-400">{shopLabel(o.shop)} · {dt(o.ordered_at)}</span>
                      <span className="ml-auto text-slate-500">{isPlatformOrderStatus(o.status) ? t(PLATFORM_ORDER_STATUS_META[o.status].label, ORDER_STATUS_EN[o.status]) : o.status}</span>
                      <span className="w-10 text-right font-medium tabular-nums">×{n0(o.qty)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-slate-400">{t("ไม่มีออเดอร์ค้างส่ง", "No orders waiting to ship")}</p>}
            </section>

            {detail.erp.length > 0 && (
              <section>
                <h3 className="mb-1.5 text-xs font-semibold text-slate-600">{t("ยอดในระบบ (คลังของเรา)", "System stock (our warehouses)")}</h3>
                <div className="flex flex-wrap gap-2">{detail.erp.map((b) => <span key={b.warehouse} className="rounded-md bg-slate-100 px-2 py-1 text-xs">{b.warehouse} <b className="tabular-nums">{n0(b.qty)}</b></span>)}</div>
              </section>
            )}

            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-600">{t("ประวัติเคลื่อนไหว 90 วัน", "Movement history, 90 days")}</h3>
              {detail.events.length ? <Timeline events={detail.events} /> : <p className="text-xs text-slate-400">{t("ยังไม่มีการขาย/รับคืน/ปรับยอดในช่วงนี้", "No sales, returns or adjustments in this period")}</p>}
              <p className="mt-1.5 text-[11px] text-slate-400">{t("ขายออก = ออเดอร์จากร้าน (รวมยอดขายจากเมล) · รับคืน = หน้ารับคืน & ยกเลิก · ปรับ/โอน = บัญชีคลังของระบบ", "Sold = shop orders (incl. email sales) · Returned = Returns & cancels page · Adjust/transfer = system stock ledger")}</p>
              <div className="mt-1 flex gap-3 text-[11px]">
                <Link href="/order-ops/returns" className="text-blue-600 hover:underline">{t("รับคืน & ยกเลิก", "Returns & cancels")}</Link>
                <Link href="/inventory" className="text-blue-600 hover:underline">{t("คลังสินค้า", "Inventory")}</Link>
              </div>
            </section>
          </>
        )}
      </div>
    </Drawer>
    {peek.drawer}
    </>
  );
}

function Timeline({ events }: { events: StockEvent[] }) {
  const t = useT();
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
          <Icon value={EVENT_META[e.kind].icon} className={e.kind === "sale" ? "text-slate-500" : e.kind === "return" ? "text-emerald-600" : e.kind === "cancel" ? "text-slate-400" : "text-blue-600"} />
          <span className="w-24 shrink-0 text-slate-400">{dt(e.at)}</span>
          <span className="min-w-0 flex-1 truncate">
            <span className="text-slate-500">{t(EVENT_META[e.kind].label, EVENT_META[e.kind].label_en)}</span> · <span className="select-all text-slate-700">{e.label}</span>
            {e.sub && <span className="text-slate-400"> · {isStockShop(e.sub) ? STOCK_SHOP_LABEL[e.sub] : e.sub}</span>}
          </span>
          <span className={`w-12 shrink-0 text-right font-medium tabular-nums ${e.qty < 0 ? "text-slate-700" : e.qty > 0 ? "text-emerald-700" : "text-slate-300"}`}>{e.qty > 0 ? `+${n0(e.qty)}` : e.qty < 0 ? n0(e.qty) : "–"}</span>
        </li>
      ))}
    </ul>
  );
}
