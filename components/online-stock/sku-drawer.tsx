"use client";

/**
 * ลิ้นชัก SKU ในหน้าสต็อกขายออนไลน์ (ข้อเสนอ 1 + 3)
 *   ยอดแต่ละรายการบนร้าน · ออเดอร์รอส่ง · ประวัติ 90 วัน (ขายออก/ยกเลิก/รับคืน/ปรับ-โอนคลัง) · ยอดในระบบรายคลัง
 *   จุดเตือนใกล้หมดของรุ่นนี้ — แก้ได้ · ล้างกลับค่าเริ่มได้ · ย้อนกลับได้จากแจ้งผลมุมจอ (toast.undo) · audit ที่ API
 * ของกลาง: Drawer · HoverImage · Icon · useToast · apiFetch · ข้อมูล GET /api/online-stock/sku · บันทึก PATCH /api/online-stock/rules
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { PLATFORM_ORDER_STATUS_META, isPlatformOrderStatus } from "@/lib/platform-order-status";
import {
  ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, EVENT_META, LOW_AT_MAX, deriveStock, coverLabel, isStockShop,
  type OnlineStockRow, type StockEvent, type StockShop,
  centralStock, shopGaps, displayName,
} from "@/lib/online-stock";
import type { OnlineStockSkuDetail } from "@/lib/online-stock-server";
import { FlagBadges } from "./flag-badges";

const n0 = (n: number) => n.toLocaleString("th-TH");
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "—");
/** สถานะ "ขายปกติ" ของแต่ละร้าน — ไม่ต้องโชว์ (โชว์เฉพาะปิดขาย/รอตรวจ ฯลฯ) */
const NORMAL_STATUS = new Set(["normal", "active", "activate", "live", "approved"]);
const shopLabel = (c: string | null) => (c && isStockShop(c) ? STOCK_SHOP_LABEL[c] : c ?? "—");

export function OnlineStockDrawer({ row, windowDays, canEdit, onClose, onLowAt, onFloat, onRefill, suggestQty }: {
  row: OnlineStockRow; windowDays: number; canEdit: boolean; onClose: () => void;
  onLowAt: (parentId: string | null, lowAt: number, custom: boolean) => void;
  onFloat: (parentId: string | null, qty: number | null) => void;
  onRefill?: () => void; suggestQty: number;
}) {
  const toast = useToast();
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
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setDetail(j as OnlineStockSkuDetail);
    }).catch((e) => setErr(e instanceof Error ? e.message : "โหลดประวัติไม่สำเร็จ"));
  };
  useEffect(loadDetail, [row.sku_id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLowInput(String(row.low_at)); }, [row.low_at]);

  /** ตั้งจุดเตือน (value null = กลับค่าเริ่ม) · คืนค่าก่อนแก้ไว้ย้อนกลับ */
  const saveLowAt = async (value: number | null, opts: { undo?: boolean } = {}) => {
    if (!row.parent_id) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: row.parent_id, low_at: value }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const rules = j.rules as { default: number; parents: Record<string, number> };
      const custom = rules.parents[row.parent_id] != null;
      const lowAt = custom ? rules.parents[row.parent_id] : rules.default;
      onLowAt(row.parent_id, lowAt, custom);
      const prev = (j.previous as { low_at: number | null }).low_at;
      if (!opts.undo) toast.undo(value == null ? "กลับไปใช้จุดเตือนค่าเริ่มแล้ว" : `ตั้งจุดเตือนรุ่นนี้เป็น ≤ ${value} ชิ้นแล้ว`, () => saveLowAt(prev, { undo: true }));
      else toast.success("ย้อนกลับแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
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
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      onFloat(row.parent_id, j.float_qty ?? null);
      const prev = (j.previous as { float_qty: number | null }).float_qty;
      if (!opts.undo) toast.undo(value == null ? "เลิกใช้ยอดลอยแล้ว" : `ตั้งยอดลอยรุ่นนี้เป็น ${value} ชิ้นแล้ว`, () => saveFloat(prev, { undo: true }));
      else toast.success("ย้อนกลับแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  return (
    <Drawer open onClose={onClose} title={row.code} description={displayName(row) || undefined} size="lg" storageKey="online-stock-sku">
      <div className="space-y-4 text-sm">
        <div className="flex items-start gap-3">
          <HoverImage url={r2ImageUrl(row.image_key, 240)} size={64} previewSize={320} />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs text-slate-500">รุ่น {row.parent_code ?? "—"} · ขาย {windowDays} วัน <b className="text-slate-700">{n0(row.sold)}</b> ชิ้น · เฉลี่ย {d.perDay.toFixed(1)}/วัน</div>
            <div className="text-xs text-slate-500">พอขายอีก <b className="text-slate-700">{coverLabel(d.coverDays)}</b> (คิดจากยอดสูงสุดที่ร้านโชว์ {d.ref == null ? "—" : n0(d.ref)} − รอส่ง {n0(row.pending)})</div>
            {d.flags.length > 0 && <FlagBadges flags={d.flags} max={8} />}
          </div>
        </div>

        {/* สต๊อกกลาง + ที่มาของเลข (สเปก 6 ธ.ค. ข้อ 1) · คลังสินค้าสำเร็จ/ช่องหลักย้ายจากตารางมาไว้ตรงนี้ */}
        <section className="rounded-lg border border-slate-200 px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xs text-slate-500">สต๊อกกลาง (ขายได้ตอนนี้)</span>
            {central == null
              ? <span className="text-sm text-slate-500">ยังไม่ตั้งยอด — ตั้งจากไฟล์ Zort/BigSeller ที่แท็บ &quot;เทียบโปรแกรมเดิม&quot;</span>
              : <span className={`text-xl font-semibold tabular-nums ${central <= 0 ? "text-rose-600" : "text-slate-900"}`}>{n0(central)}</span>}
          </div>
          {central != null && <div className="mt-0.5 text-xs text-slate-500">มีในคลังออนไลน์ {n0(row.erp ?? 0)} − จองให้ออเดอร์รอส่ง {n0(row.pending)} = {n0(central)}{row.float_qty != null ? ` · ยอดลอยที่ส่งขึ้นร้าน ${n0(row.float_qty)}` : ""}</div>}
          {gaps.length > 0 && <div className="mt-1 text-xs text-amber-800">ร้านไม่ตรง: {gaps.map((g) => `${STOCK_SHOP_LABEL[g.shop]} ${g.diff > 0 ? `สูงกว่า ${n0(g.diff)}` : `ต่ำกว่า ${n0(-g.diff)}`} ชิ้น`).join(" · ")}</div>}
          <div className="mt-1 text-[11px] text-slate-400">คลังสินค้าสำเร็จ (WH-FG) {row.fg ? n0(row.fg) : "–"} · ช่องหลัก {row.bin || "–"}</div>
        </section>

        <section>
          <h3 className="mb-1.5 text-xs font-semibold text-slate-600">ยอดที่แต่ละร้านแสดง</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ONLINE_STOCK_SHOPS.map((s) => {
              const c = row.shops[s];
              return (
                <div key={s} className="rounded-lg bg-slate-50 px-2.5 py-2">
                  <div className="text-[11px] text-slate-500">{STOCK_SHOP_LABEL[s]}</div>
                  <div className={`text-lg font-semibold tabular-nums ${c?.stock === 0 ? "text-rose-600" : c?.stock != null && c.stock <= row.low_at ? "text-amber-700" : "text-slate-800"}`}>{c ? (c.stock == null ? "?" : n0(c.stock)) : <span className="text-sm font-normal text-slate-400">ไม่ได้ลง</span>}</div>
                  {c && c.listings > 1 && <div className="text-[10px] text-slate-400">ลง {c.listings} รายการ</div>}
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
                  {l.status && !NORMAL_STATUS.has(l.status.toLowerCase()) && <span className="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500" title="สถานะบนร้าน">{l.status}</span>}
                  <span className="w-12 shrink-0 text-right font-medium tabular-nums">{l.stock == null ? "?" : n0(l.stock)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold text-slate-600">จุดเตือนใกล้หมดของรุ่น {row.parent_code ?? ""}</h3>
            <span className="text-[11px] text-slate-400">{row.low_at_custom ? "ตั้งเองแล้ว" : "ใช้ค่าเริ่ม"} · ใช้กับทุกสีในรุ่นนี้</span>
          </div>
          {row.parent_id ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-slate-500">เหลือ ≤</span>
              <input value={lowInput} onChange={(e) => setLowInput(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" disabled={!canEdit || saving}
                className="h-8 w-20 rounded-md border border-slate-300 px-2 text-right tabular-nums disabled:bg-slate-50" aria-label="จุดเตือนใกล้หมด (ชิ้น)" />
              <span className="text-slate-500">ชิ้น = ใกล้หมด</span>
              {canEdit && (
                <>
                  <button type="button" disabled={!lowValid || saving || Number(lowInput) === row.low_at && row.low_at_custom} onClick={() => void saveLowAt(Number(lowInput))}
                    className="h-8 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">บันทึก</button>
                  {row.low_at_custom && <button type="button" disabled={saving} onClick={() => void saveLowAt(null)} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">กลับไปใช้ค่าเริ่ม</button>}
                </>
              )}
              {!canEdit && <span className="text-[11px] text-slate-400">(ต้องมีสิทธิ์แก้สินค้าบนแพลตฟอร์ม)</span>}
            </div>
          ) : <p className="mt-1 text-xs text-slate-400">SKU นี้ยังไม่ผูกกับรุ่น — ตั้งจุดเตือนเองไม่ได้ (ใช้ค่าเริ่ม)</p>}
          {row.parent_id && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs font-semibold text-slate-600">ยอดลอย (สินค้าสั่งผลิต)</span>
              <input value={floatInput} onChange={(e) => setFloatInput(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" disabled={!canEdit || saving} placeholder="ไม่ใช้"
                className="h-8 w-20 rounded-md border border-slate-300 px-2 text-right tabular-nums disabled:bg-slate-50" aria-label="ยอดลอย (ชิ้น)" />
              <span className="text-xs text-slate-500">ชิ้น · ตอนส่งยอดขึ้นร้านจะส่งเลขนี้แทนยอดจริง (ไม่ขึ้นหมด)</span>
              {canEdit && (
                <>
                  <button type="button" disabled={saving || floatInput === "" || Number(floatInput) === row.float_qty} onClick={() => void saveFloat(Number(floatInput))}
                    className="h-8 rounded-md border border-slate-300 bg-white px-3 text-xs hover:bg-slate-50 disabled:opacity-50">บันทึก</button>
                  {row.float_qty != null && <button type="button" disabled={saving} onClick={() => void saveFloat(null)} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">เลิกใช้ยอดลอย</button>}
                </>
              )}
            </div>
          )}
          {onRefill && (
            <button type="button" onClick={onRefill} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50">
              <Icon value="i:shopping-cart-plus" />เปิดใบขอซื้อ / สั่งเติม
              {d.perDay > 0 && d.flags.some((f) => f === "refill" || f === "low" || f === "out_all") && <span className="text-slate-400">(แนะนำ ~{n0(suggestQty)} ชิ้น ให้พอขาย 4 สัปดาห์)</span>}
            </button>
          )}
        </section>

        {!detail && !err && <LoadingState />}
        {err && <ErrorState title="โหลดประวัติไม่สำเร็จ" hint={err} onRetry={loadDetail} />}
        {detail && (
          <>
            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-600">ออเดอร์รอส่ง ({detail.pending.length})</h3>
              {detail.pending.length ? (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.pending.map((o) => (
                    <li key={o.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                      <span className="font-mono text-slate-700 select-all">{o.order_no ?? "—"}</span>
                      <span className="text-slate-400">{shopLabel(o.shop)} · {dt(o.ordered_at)}</span>
                      <span className="ml-auto text-slate-500">{isPlatformOrderStatus(o.status) ? PLATFORM_ORDER_STATUS_META[o.status].label : o.status}</span>
                      <span className="w-10 text-right font-medium tabular-nums">×{n0(o.qty)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-slate-400">ไม่มีออเดอร์ค้างส่ง</p>}
            </section>

            {detail.erp.length > 0 && (
              <section>
                <h3 className="mb-1.5 text-xs font-semibold text-slate-600">ยอดในระบบ (คลังของเรา)</h3>
                <div className="flex flex-wrap gap-2">{detail.erp.map((b) => <span key={b.warehouse} className="rounded-md bg-slate-100 px-2 py-1 text-xs">{b.warehouse} <b className="tabular-nums">{n0(b.qty)}</b></span>)}</div>
              </section>
            )}

            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-600">ประวัติเคลื่อนไหว 90 วัน</h3>
              {detail.events.length ? <Timeline events={detail.events} /> : <p className="text-xs text-slate-400">ยังไม่มีการขาย/รับคืน/ปรับยอดในช่วงนี้</p>}
              <p className="mt-1.5 text-[11px] text-slate-400">ขายออก = ออเดอร์จากร้าน (รวมยอดขายจากเมล) · รับคืน = หน้ารับคืน &amp; ยกเลิก · ปรับ/โอน = บัญชีคลังของระบบ</p>
              <div className="mt-1 flex gap-3 text-[11px]">
                <Link href="/order-ops/returns" className="text-blue-600 hover:underline">รับคืน &amp; ยกเลิก</Link>
                <Link href="/inventory" className="text-blue-600 hover:underline">คลังสินค้า</Link>
              </div>
            </section>
          </>
        )}
      </div>
    </Drawer>
  );
}

function Timeline({ events }: { events: StockEvent[] }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
          <Icon value={EVENT_META[e.kind].icon} className={e.kind === "sale" ? "text-slate-500" : e.kind === "return" ? "text-emerald-600" : e.kind === "cancel" ? "text-slate-400" : "text-blue-600"} />
          <span className="w-24 shrink-0 text-slate-400">{dt(e.at)}</span>
          <span className="min-w-0 flex-1 truncate">
            <span className="text-slate-500">{EVENT_META[e.kind].label}</span> · <span className="select-all text-slate-700">{e.label}</span>
            {e.sub && <span className="text-slate-400"> · {isStockShop(e.sub) ? STOCK_SHOP_LABEL[e.sub] : e.sub}</span>}
          </span>
          <span className={`w-12 shrink-0 text-right font-medium tabular-nums ${e.qty < 0 ? "text-slate-700" : e.qty > 0 ? "text-emerald-700" : "text-slate-300"}`}>{e.qty > 0 ? `+${n0(e.qty)}` : e.qty < 0 ? n0(e.qty) : "–"}</span>
        </li>
      ))}
    </ul>
  );
}
