"use client";

// 📦 ศูนย์ออเดอร์ออนไลน์ (เดิม "ออเดอร์จากแพลตฟอร์ม" เฟส 1a) — เจ้าของเลือกหน้าตาจาก widget 2026-11-10 + "Approve, start" เฟส A
//   การ์ดตัวเลขกดกรอง · ตารางเลือกหลายใบ → พิมพ์ใบหยิบรวม/ใบแพ็ก/ใบปะหน้า · แพ็กแล้วทีละหลายใบ · แผงรายละเอียด · ใบกำกับภาษี (ผ่านใบขาย)
//   แท็บ "ต้องจัดการ" ไม่รวมออเดอร์จากเมล (ยอดขายที่ส่งแล้วนอกระบบ → แท็บ "ยอดขายจากเมล" ดูอย่างเดียว)
//   โหมดทดลอง (?demo=1) = ออเดอร์ตัวอย่างหน้าตาแบบ Shopee ไม่บันทึกอะไร — ลองทุกปุ่มได้ระหว่างรอ Shopee อนุมัติ
// ของกลาง: StatFilterCards · MiniTable · Pager · BulkActionBar · Drawer/ERPModal/ConfirmDialog · PlatformBadge · HoverImage · กติกา lib/platform-order-status
//   2026-11-30 พร้อมส่ง (เจ้าของเลือก widget แบบ A + ข้อ 1–5): ปุ่ม "พร้อมส่ง + ใบปะหน้า" ในแถบเลือก / เมนู ⋮ / การ์ดมือถือ · แท็บ "รอนัดส่ง" "รอพิมพ์ใบปะหน้า"
//     ป๊อป = components/ship-arrange (ของกลาง) · กติกา = lib/ship-arrange · API /api/platform-orders/arrange · คู่มือ docs/ship-arrange.md
//   2026-11-19 (เจ้าของเลือกจาก widget): คอลัมน์ "สินค้า" มีรูป · การ์ด "จองขนส่งแล้ว รอรับ" + จองเสร็จพาไปการ์ดนั้นและติดป้าย "เพิ่งจอง" · ค้นชื่อสินค้า/SKU ได้ · มือถือ = การ์ด

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toneClass } from "@/lib/tone";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { ERPInput } from "@/components/form";
import { ConfirmDialog } from "@/components/modal";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { ScrollTabs } from "@/components/scroll-tabs";
import { OrderDetailDrawer } from "./order-detail-drawer";
import { PlatformBadge, PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ErrorState } from "@/components/state-views";
import { HoverImage } from "@/components/hover-image";
import { r2ImageUrl } from "@/lib/r2-image";
import { useMediaQuery } from "@/lib/use-media-query";
import { formatDateTime } from "@/lib/date";
import { isSellingPlatform } from "@/lib/selling-platforms";
import { SHIP_DUE_LABEL, carrierLabelTh, platformStatusExtra, platformStatusWarning, shipDue, type PlatformOrderRow } from "@/lib/platform-order-status";
import { courierLabel, shippopStatusLabel } from "@/lib/shippop";
import { manualChannelLabel } from "@/lib/order-shipping";
import { StatusChip } from "./status-chip";
import { InvoiceModal } from "./invoice-modal";
import { ShipModal } from "./ship-modal";
import { ManualOrderModal } from "./manual-order-modal";
import { ShippingProfileModal } from "./shipping-profile-modal";
import { BrandCards } from "./brand-cards";
import { usePullAll } from "./use-pull-all";
import { MenuBar, type MenuItem } from "@/components/menu-bar";
import { PAYMENT_STATE_META, paymentState, shortOrderDate, type PlatformBrandCard } from "@/lib/platform-order-status";
import { ArrangeModal } from "@/components/ship-arrange/arrange-modal";
import { canArrangeNow } from "@/lib/ship-arrange";
import { RiskyBuyerChip, useOrderRisks, type OrderRisk } from "@/components/risky-buyer";
import { useColumnPrefs, ColumnChooser } from "@/components/mini-table";
import { useUserPref } from "@/lib/use-user-pref";
import { useT } from "@/components/i18n";
import { StatFilterDropdown } from "@/components/stat-filter-cards/dropdown";
import type { StatFilterCard } from "@/components/stat-filter-cards";
import { DateRangeInput } from "@/components/date-input/range";
import { bangkokDayKey } from "@/lib/platform-order-settings";
import { platformWhChannelLabel } from "@/lib/platform-warehouse";

// มุมมอง (2026-12-17 เจ้าของเลือก widget ข้อ 1,2,3,4,6): "normal" = มุมมองเดิม (หน้าตาเหมือนเดิมทุกอย่าง) · "compact" = มุมมองกะทัดรัด
//   ตารางแน่น ไม่มีรูป เห็น 12+ แถว · ป้ายจิ๋วพิมพ์แล้ว หยิบ/แพ็ก/ปะหน้า · บรรทัดสรุปจำนวน+มูลค่ารวม · การ์ดแบรนด์เป็นชิป · เลือกคอลัมน์เองได้
//   จำต่อคน ตามไปทุกเครื่อง (useUserPref) · ตารางยังเป็น MiniTable ตัวเดิม
type ViewMode = "normal" | "compact";
const parseViewMode = (v: unknown): ViewMode | null => (v === "normal" || v === "compact" ? v : null);
const parseBool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
/** หัวกองวันที่: วันนี้ / เมื่อวาน / ศ. 12 ธ.ค. 69 (key = YYYY-MM-DD เวลาไทย) */
function dayHeadLabel(key: string, t: (th: string, en: string) => string): string {
  const today = bangkokDayKey(new Date().toISOString());
  const y = bangkokDayKey(new Date(Date.now() - 86400_000).toISOString());
  const d = new Date(`${key}T00:00:00Z`);
  const th = d.toLocaleDateString("th-TH", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "2-digit" });
  const en = d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
  if (key === today) return `${t("วันนี้", "Today")} · ${t(th, en)}`;
  if (key === y) return `${t("เมื่อวาน", "Yesterday")} · ${t(th, en)}`;
  return t(th, en);
}

type Platform = { id: string; code: string; name_th: string; icon_key: string | null };
type Brand = { id: string; name: string };
type Summary = { toship?: number; ready?: number; pickup?: number; cod?: number; rush?: number; risky?: number; unpaid?: number; urgent?: number; arrange_need?: number; to_print?: number; by_status: Record<string, number>; todo: number; late: number; today: number; invoice_requested: number; booked?: number; view_total: { todo: number; history: number }; brand_cards?: PlatformBrandCard[] };
// วงกลมแพลตฟอร์มที่ปิดไว้ — จำต่อเครื่อง/ผู้ใช้ (เจ้าของเลือก 2026-11-22 ข้อ 2) · เปิดในโหมดส่วนตัว/ล้างข้อมูลเว็บ = เริ่มใหม่ (เปิดทุกวง)
const OFF_KEY = "platform-orders.off.v1";
const readOff = (): string[] => { try { const v = JSON.parse(localStorage.getItem(OFF_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 40) : []; } catch { return []; } };
const saveOff = (v: string[]) => { try { localStorage.setItem(OFF_KEY, JSON.stringify(v)); } catch { /* เก็บไม่ได้ก็ยังใช้ได้ (แค่ไม่จำ) */ } };
type CardKey = "toship" | "ready" | "pickup" | "risky" | "all" | "todo" | "arrange" | "toprint" | "unpaid" | "cod" | "rush" | "urgent" | "late" | "today" | "invoice" | "booked" | "shipped" | "cancelled";
const PAGE_SIZE = 50;
/** การ์ดที่เปิดตรงจากลิงก์ ?card= ได้ (แท็บของมุม "ต้องจัดส่ง") */
const URL_CARDS = new Set<CardKey>(["toship", "ready", "pickup", "all", "todo", "arrange", "toprint", "unpaid", "cod", "rush", "urgent", "late", "today", "booked", "invoice", "risky", "shipped", "cancelled"]);
/** แท็บหลักแบบ Zort (เจ้าของเลือกแบบ B 2026-12-17 · + รอส่ง/รอรถเข้ารับ 2026-12-18) — ที่เหลืออยู่ในปุ่ม "ตัวกรองเพิ่ม" */
const MAIN_CARDS: CardKey[] = ["all", "toship", "ready", "pickup", "cod", "shipped", "rush"];

/** การ์ด → ตัวกรองที่ส่งให้ API */
function cardParams(k: CardKey): Record<string, string> {
  switch (k) {
    case "todo": return { active: "1" };
    case "arrange": return { arrange: "need" };                    // พร้อมส่ง (2026-11-30): รอนัดส่ง
    case "toprint": return { arrange: "done", label: "none" };     // นัดแล้ว ยังไม่พิมพ์ใบปะหน้า
    case "late": return { due: "late" };
    case "today": return { due: "today" };
    case "unpaid": return { unpaid: "1" };
    case "toship": return { toship: "1" };                       // รอโอน แบบ Zort = จ่ายแล้ว ยังไม่ได้นัดส่ง (+ ใบคลัง Shopee) (2026-12-18)
    case "ready": return { ready: "1" };                         // รอส่ง = นัดส่งกับร้านแล้ว ยังไม่แพ็ค (2026-12-18)
    case "pickup": return { pickup: "1" };                       // รอรถเข้ารับ = แพ็คแล้ว ยังไม่ส่ง (2026-12-18)
    case "cod": return { cod: "1" };                               // รอชำระ = เก็บปลายทาง ยังไม่ส่ง (2026-12-17)
    case "rush": return { rush: "1" };                             // จัดส่งด่วน = Instant + เลยกำหนด + ต้องส่งวันนี้
    case "urgent": return { urgent: "1" };
    case "invoice": return { invoice: "requested" };
    case "booked": return { booked: "1" };
    case "shipped": return { status: "shipped" };
    case "cancelled": return { status: "cancelled" };
    case "risky": return { risky: "1", active: "1" };              // ผู้ซื้อเสี่ยง (2026-12-03 · /order-ops/risky-buyers): ยังต้องจัดส่ง
    default: return {};
  }
}

/** คอลัมน์ "สินค้า": รูป (ชี้ขยาย) + ชื่อ × จำนวน + รหัส · หลายรายการ = "+n รายการ" */
function ProductCell({ o }: { o: PlatformOrderRow }) {
  const f = o.products?.[0];
  if (!f) return <span className="text-slate-300">—</span>;
  const more = Math.max(0, (o.item_count ?? o.products!.length) - 1);
  return (
    <div className="flex min-w-0 items-center gap-2" title={o.products!.map((p) => `${p.name ?? p.sku_code} ×${p.qty}`).join("\n")}>
      {f.image_key
        ? <span onClick={(e) => e.stopPropagation()}><HoverImage url={r2ImageUrl(f.image_key, 480)} size={34} previewSize={280} rounded="rounded-md" fallback="" /></span>
        : <NoImageBox />}
      <div className="min-w-0">
        <div className="truncate text-xs text-slate-800">{f.name || f.sku_code || "สินค้า"} <span className="text-slate-500">×{f.qty}</span></div>
        <div className="truncate font-mono text-[11px] text-slate-400">{f.sku_code ?? ""}{more > 0 && <span className="ml-1 font-sans text-slate-500">· +{more} รายการ</span>}</div>
      </div>
    </div>
  );
}

/** สินค้าที่ยังไม่มีรูปในระบบ (2026-12-06 ภาคผนวกข้อ 1.2) — ไอคอนแทนช่องเทาเปล่า · เพิ่มรูปที่หน้าสินค้า */
function NoImageBox({ size = 34 }: { size?: number }) {
  return <span title="สินค้านี้ยังไม่มีรูปในระบบ — เพิ่มรูปที่หน้าสินค้า" className="flex shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400" style={{ width: size, height: size }}><Icon value="i:photo-off" /></span>;
}

/** ป้ายใต้เลขออเดอร์ — เจ้าของเลือก 2026-12-06 (แบบ X): เหลือ "แพ็กแล้ว" อย่างเดียว ขึ้นเฉพาะใบที่แพ็กเสร็จ (สถานีแพ็ค/กดแพ็กแล้ว) · ไม่ขึ้น = ยังไม่แพ็ก
 *   ใบหยิบ/ใบปะหน้าที่พิมพ์แล้ว ดูได้ในลิ้นชักออเดอร์ (ประวัติ) */
//   2026-12-18: ขึ้นเฉพาะใบที่แพ็คจริง (packed_at) — status packed อย่างเดียว = ร้านนัดส่ง ยังไม่แพ็ค (ป้ายสถานะขึ้น "นัดส่งแล้ว" แทน)
function PackedTag({ o }: { o: PlatformOrderRow }) {
  const t = useT();
  if (!o.packed_at) return null;
  return <span className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 text-[11px] leading-[18px] text-emerald-700" title={t(`แพ็กเสร็จ ${formatDateTime(o.packed_at)}`, `Packed ${formatDateTime(o.packed_at)}`)}><Icon value="i:check" />{t("แพ็กแล้ว", "Packed")}</span>;
}
/** ขนส่งภาษาไทย (lib/platform-order-status carrierLabelTh) — Instant = ป้ายแดงสายฟ้า */
function CarrierText({ carrier }: { carrier: string | null }) {
  const c = carrierLabelTh(carrier);
  if (!c) return <span className="text-slate-300">—</span>;
  return c.instant
    ? <span className="inline-block rounded bg-rose-50 px-1.5 text-[11px] font-medium leading-[18px] text-rose-700" title={carrier ?? undefined}><Icon value="i:bolt" className="mr-0.5" />{c.label}</span>
    : <span title={carrier ?? undefined}>{c.label}</span>;
}
/** คอลัมน์สต๊อก — ยอดพร้อมใช้จากคลังกลาง (API ส่ง o.stock) */
function StockCell({ o }: { o: PlatformOrderRow }) {
  const s = o.stock;
  if (!s || s.state === "nodata") return <span className="text-[11px] text-slate-400" title="คลังกลางยังไม่มียอดของสินค้านี้ (หรือยังไม่ได้จับคู่รหัส)">ยังไม่มียอด</span>;
  if (s.state === "short") return <span className="text-xs font-medium text-rose-600" title="มีสินค้าในออเดอร์ที่ของในคลังไม่พอ">ไม่พอ ({s.min ?? 0})</span>;
  return <span className={`text-xs tabular-nums ${s.state === "partial" ? "text-amber-700" : "text-emerald-700"}`} title={s.state === "partial" ? "รู้ยอดแค่บางรายการ" : "ของพอทุกรายการ"}>{s.state === "partial" ? "บางรายการ" : "พอ"} · {s.min}</span>;
}
/** ป้ายใต้แถว: ส่งด่วน · ข้อความถึงร้าน */
function OrderTags({ o }: { o: PlatformOrderRow }) {
  const opt = o.delivery_option && !/standard/i.test(o.delivery_option) ? carrierLabelTh(o.delivery_option) : null;
  if (!o.buyer_message && !opt) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px]">
      {opt && <span className={opt.instant ? "text-rose-600" : "text-slate-500"} title={o.delivery_option ?? undefined}><Icon value={opt.instant ? "i:bolt" : "i:tag"} className="mr-0.5" />{opt.label}</span>}
      {/* 💌 ทางลัดไปหน้าเขียนการ์ด (ข้อความลูกค้าใส่ให้แล้ว) — /order-ops/gift-cards */}
      {o.buyer_message && <Link href={`/order-ops/gift-cards/edit?order=${o.id}`} onClick={(e) => e.stopPropagation()} className="max-w-[220px] truncate text-amber-700 hover:underline" title={`${o.buyer_message}\n— กดเพื่อเขียนการ์ดจากข้อความนี้`}><Icon value="i:message-circle" className="mr-0.5" />{o.buyer_message}</Link>}
    </span>
  );
}
// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย)
const PAY_TONE: Record<string, string> = { success: toneClass("success"), warning: toneClass("warning"), info: toneClass("info"), muted: toneClass("neutral") };
function PayPill({ o }: { o: PlatformOrderRow }) {
  const m = PAYMENT_STATE_META[paymentState(o)];
  return m.label === "—" ? <span className="text-slate-300">—</span> : <span className={`rounded-full px-2 py-0.5 text-[11px] ${PAY_TONE[m.tone]}`}>{m.label}</span>;
}

/** มุมมองกะทัดรัด: ป้ายจิ๋วใต้เลขออเดอร์ หยิบ · แพ็ก · ปะหน้า — สีเขียว = พิมพ์แล้ว (API ส่ง o.docs จากประวัติพิมพ์กลาง print_logs)
 *  ปะหน้า โชว์เฉพาะตอนเปิด "ใช้ใบปะหน้าของระบบเรา" (2026-12-17 ข้อ 2.1 — ตอนนี้ใช้ใบปะหน้าจากแพลตฟอร์ม) */
function DocTags({ o, label = false }: { o: PlatformOrderRow; label?: boolean }) {
  const t = useT();
  if (!o.docs) return null;
  const items: [keyof NonNullable<PlatformOrderRow["docs"]>, string, string][] = [["pick", "หยิบ", "Pick"], ["pack", "แพ็ก", "Pack"], ...(label ? [["label", "ปะหน้า", "Label"] as [keyof NonNullable<PlatformOrderRow["docs"]>, string, string]] : [])];
  return (
    <span className="mt-0.5 flex gap-0.5">
      {items.map(([k, th, en]) => {
        const on = o.docs![k];
        return <span key={k} title={on ? t(`${th} — พิมพ์แล้ว`, `${en} — printed`) : t(`${th} — ยังไม่พิมพ์`, `${en} — not printed`)}
          className={`rounded-[3px] border px-1 text-[10px] leading-[14px] ${on ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-400"}`}>{t(th, en)}</span>;
      })}
    </span>
  );
}
/** ชี้ที่เลขออเดอร์ (มุมมองกะทัดรัดไม่มีคอลัมน์สินค้า) = เห็นรายการสินค้า */
const productsTip = (o: PlatformOrderRow) => (o.products ?? []).map((p) => `${p.name ?? p.sku_code ?? ""} ×${p.qty}`).join("\n") || undefined;

/** มือถือ มุมมองกะทัดรัด: แถวละ 2 บรรทัด · ปุ่มพร้อมส่งอยู่ในรายละเอียด (กดแถว) */
function CompactCard({ o, platform, risk, ownLabel }: { o: PlatformOrderRow; platform: Platform | null; risk?: OrderRisk | null; ownLabel: boolean }) {
  return (
    <div className="min-w-0 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[11px] text-sky-700" title={productsTip(o)}>{o.order_no || o.external_order_id || "—"}</span>
        <span className="shrink-0 font-medium tabular-nums text-slate-800">{o.total != null ? o.total.toLocaleString("th-TH") : "—"}</span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="flex min-w-0 items-center gap-1">
          {platform ? <span title={platformWhChannelLabel(o.wh_flag) ?? platform.name_th} className="inline-flex"><PlatformIcon code={platform.code} iconKey={platform.icon_key} size={14} /></span> : null}
          {platformWhChannelLabel(o.wh_flag) && <span className="shrink-0 rounded bg-orange-50 px-1 text-[10px] text-orange-700">{platformWhChannelLabel(o.wh_flag)}</span>}
          <span className="truncate">{o.customer_name || "—"} · {shortOrderDate(o.ordered_at ?? o.created_at)}</span>
        </span>
        <StatusChip s={o.status} packedAt={o.packed_at ?? null} small />
      </div>
      <DocTags o={o} label={ownLabel} />
      <RiskyBuyerChip risk={risk} />
    </div>
  );
}

/** มือถือ: 1 ออเดอร์ = 1 การ์ด */
function OrderCard({ o, fresh, platform, onArrange, risk }: { o: PlatformOrderRow; fresh: boolean; platform: Platform | null; onArrange?: (id: string) => void; risk?: OrderRisk | null }) {
  const arrangeOn = !!onArrange && canArrangeNow(o);
  return (
    <div className="space-y-1.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5"><span className="truncate font-mono text-slate-800">{o.order_no || o.external_order_id || "—"}</span>{fresh && <span className="shrink-0 rounded bg-emerald-50 px-1.5 text-[10px] font-medium text-emerald-700">เพิ่งจอง</span>}</span>
        {platform ? <PlatformBadge code={platform.code} name={platformWhChannelLabel(o.wh_flag) ?? platform.name_th} iconKey={platform.icon_key} size="xs" /> : <span className="rounded-full border border-slate-200 px-1.5 text-[11px] text-slate-600">{manualChannelLabel(o.channel) || "สร้างเอง"}</span>}
      </div>
      <ProductCell o={o} />
      <div className="flex items-center justify-between gap-2"><span className="flex flex-wrap items-center gap-1.5"><PackedTag o={o} /><span className="text-[11px] text-slate-500">สต๊อก</span> <StockCell o={o} /></span><PayPill o={o} /></div>
      {(o.carrier || o.ship_by_at) && <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600"><CarrierText carrier={o.carrier} />{o.ship_by_at && <span className="text-slate-500">ส่งภายใน {formatDateTime(o.ship_by_at)}</span>}</div>}
      <OrderTags o={o} />
      <RiskyBuyerChip risk={risk} />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-slate-500">
        <span className="truncate">{shortOrderDate(o.ordered_at ?? o.created_at)} · {o.customer_name || "—"}{o.total != null ? ` · ${o.total.toLocaleString("th-TH")} ฿` : ""}</span>
        <span className="flex items-center gap-1.5"><StatusChip s={o.status} packedAt={o.packed_at ?? null} />{o.shipping_status && o.shipping_status !== "cancel" && <span>{o.shipping_courier ? courierLabel(o.shipping_courier) : "SHIPPOP"}</span>}</span>
      </div>
      {arrangeOn && <button type="button" onClick={(e) => { e.stopPropagation(); onArrange!(o.id); }} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 text-sm font-medium text-sky-800"><Icon value="i:truck-delivery" />พร้อมส่ง</button>}
    </div>
  );
}

function PlatformOrdersInner() {
  const sp = useSearchParams();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("platform_orders.manage");
  const fileRef = useRef<HTMLInputElement>(null);

  const [demo, setDemo] = useState(sp.get("demo") === "1");
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  // ลิงก์จากหน้าแบรนด์ (/brand-hub): ?brand=<id> → เปิดมาเห็นออเดอร์ของแบรนด์นั้นเลย
  const [brandId, setBrandId] = useState(() => sp.get("brand") ?? "");
  // วงกลมแพลตฟอร์มที่ปิดไว้ (การ์ดแบรนด์) — ส่งเป็น ?off= · โหลดค่าที่จำไว้หลังเปิดหน้า
  const [off, setOffState] = useState<string[]>([]);
  useEffect(() => { setOffState(readOff()); }, []);
  const setOff = useCallback((v: string[]) => { setOffState(v); saveOff(v); }, []);
  const importPlatform = useRef<string>("");   // อัปไฟล์ออเดอร์: แพลตฟอร์มที่เลือกจากเมนู ⋯
  const [view, setView] = useState<"todo" | "history">("todo");
  // ?card=urgent = เปิดการ์ด "ส่งด่วน" เลย (ปุ่ม "ดูออเดอร์" ในป๊อปเตือนงานด่วนของแอปแพ็คกิ้ง) · ?card=today|late = การ์ด "ต้องส่งวันนี้" ในหน้าแรกแอปช่องทางขาย
  // + ?card=shipped|cancelled|unpaid|arrange|toprint|all = กดชิ้นโดนัท "สถานะออเดอร์" ในแดชบอร์ดช่องทางขาย (2026-12-05)
  // ค่าเริ่ม = ทั้งหมด (แท็บแบบ Zort 2026-12-17) · ลิงก์เก่า ?card=todo ยังเปิดได้ (อยู่ในตัวกรองเพิ่ม)
  const [card, setCard] = useState<CardKey>(() => { const c = sp.get("card") as CardKey | null; return c && URL_CARDS.has(c) ? c : "all"; });
  // ช่วงวันสั่ง (2026-12-17 ข้อ 3.3) — ตัวเลขทุกแท็บนับในช่วงนี้ · ว่าง = ทุกวัน
  const [range, setRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
  // ใบปะหน้าของระบบเรา (ข้อ 2.1) — ค่ากลางทั้งทีม · API ส่งมาพร้อมรายการ · ค่าเริ่ม = ปิด
  const [ownLabel, setOwnLabel] = useState(false);
  // กองวันที่ (ข้อ 3.4-3.5) — เปิด/ปิดจำต่อคน · ค่าเริ่ม = เปิด
  const [dateGroups, setDateGroups] = useUserPref<boolean>("platform_orders_date_groups", true, parseBool);
  const [tblSort, setTblSort] = useState<{ key: string; dir: "asc" | "desc" }>({ key: "", dir: "asc" });
  // ตัวกรองใบปะหน้า (2026-11-26): "" ทุกใบ · none ยังไม่พิมพ์ · done พิมพ์แล้ว (นับเฉพาะออเดอร์ที่ยังไม่ส่ง)
  const [labelF, setLabelF] = useState<"" | "none" | "done">("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PlatformOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  // กดแถว = เปิดรายละเอียดในแผงข้าง (เจ้าของขอ 2026-11-23) · หน้าเต็มเปิดได้จากหัวแผง/เมนู ⋮
  const [openId, setOpenId] = useState<string | null>(null);
  const openOrder = useCallback((id: string) => setOpenId(id), []);
  const fullUrl = (id: string) => `/master/platform-orders/${encodeURIComponent(id)}`;
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [askPacked, setAskPacked] = useState(false);
  const [shipIds, setShipIds] = useState<string[] | null>(null);
  const [arrangeIds, setArrangeIds] = useState<string[] | null>(null);   // ป๊อปพร้อมส่ง (นัดส่ง) — components/ship-arrange
  const [showManual, setShowManual] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [ttsSyncing, setTtsSyncing] = useState(false);
  const [shpSyncing, setShpSyncing] = useState(false);
  const reqSeq = useRef(0);   // กันคำตอบเก่ามาทับ (สลับร้าน/การ์ดเร็ว ๆ)
  const [justBooked, setJustBooked] = useState<Set<string>>(new Set());   // ออเดอร์ที่เพิ่งจองในรอบนี้ → ติดป้าย "เพิ่งจอง"
  const isPhone = useMediaQuery("(max-width: 640px)");
  const t = useT();
  const [viewMode, setViewMode] = useUserPref<ViewMode>("platform_orders_view_mode", "normal", parseViewMode);
  const compact = viewMode === "compact";
  // รอให้ค่ามุมมองที่จำไว้ (อ่านจากเครื่องใน effect ของ useUserPref) เข้ามาก่อนค่อยโหลด — ไม่งั้นคนที่ใช้กะทัดรัดโหลด 2 รอบทุกครั้งที่เปิดหน้า
  const [prefReady, setPrefReady] = useState(false);
  useEffect(() => { setPrefReady(true); }, []);
  const [sumTotal, setSumTotal] = useState<number | null>(null);   // มูลค่ารวมตามตัวกรอง (มุมมองกะทัดรัด) · null = ไม่โชว์

  useEffect(() => { (async () => {
    try {
      const j = await apiFetch("/api/platform-accounts").then((r) => r.json());
      setPlatforms(((j.platforms ?? []) as Platform[]).filter((p) => isSellingPlatform(p.code)));
      setBrands((j.brands ?? []) as Brand[]);
    } catch { /* ไม่มีรายการร้านก็ยังดูออเดอร์ทั้งหมดได้ */ }
  })(); }, []);

  // คำค้นพิมพ์แล้วรอ 350ms ค่อยค้น
  useEffect(() => { const t = setTimeout(() => { setQ(qInput.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [qInput]);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ view, page: String(page), page_size: String(PAGE_SIZE), ...cardParams(card) });
      if (demo) params.set("demo", "1");
      if (brandId) params.set("brand_id", brandId);
      if (off.length) params.set("off", off.join(","));
      if (q) params.set("q", q);
      if (labelF && ownLabel && view === "todo" && card !== "toprint") params.set("label", labelF);
      if (range.from) params.set("from", range.from);
      if (range.to) params.set("to", range.to);
      if (compact && !demo) params.set("sum", "1");   // บรรทัดสรุปมูลค่ารวม — ขอเฉพาะมุมมองกะทัดรัด (มุมมองเดิมไม่ช้าลง)
      const j = await apiFetch(`/api/platform-orders?${params}`).then((r) => r.json());
      if (seq !== reqSeq.current) return;
      if (j.error) { setError(j.error); return; }
      setRows((j.orders ?? []) as PlatformOrderRow[]); setTotal(Number(j.total) || 0); setSummary(j.summary ?? null);
      setSumTotal(typeof j.sum_total === "number" ? j.sum_total : null);
      setOwnLabel(j.own_label === true);
    } catch { if (seq === reqSeq.current) setError("โหลดออเดอร์ไม่สำเร็จ กรุณาลองใหม่"); }
    finally { if (seq === reqSeq.current) setLoading(false); }
  }, [view, page, card, demo, brandId, off, q, labelF, compact, range, ownLabel]);
  useEffect(() => { if (prefReady) void load(); }, [load, prefReady]);
  // เปลี่ยนตัวกรอง = กลับหน้าแรก + ล้างที่ติ๊กไว้
  useEffect(() => { setPage(1); setSel(new Set()); }, [view, card, demo, brandId, off, labelF, range]);
  const pull = usePullAll({ canManage: canManage && !demo, onDone: () => void load() });

  const toggleDemo = () => {
    setDemo((d) => {
      const next = !d;
      try { const u = new URL(window.location.href); if (next) u.searchParams.set("demo", "1"); else u.searchParams.delete("demo"); window.history.replaceState(null, "", u.toString()); } catch { /* ignore */ }
      return next;
    });
    setView("todo"); setCard("all");
  };
  // เปิด/ปิดใบปะหน้าของระบบเรา (ข้อ 2.1) — ลงประวัติที่ API · ย้อนกลับได้จากแจ้งผลมุมจอ
  const saveOwnLabel = async (on: boolean, undo = true) => {
    try {
      const j = await apiFetch("/api/platform-orders", { method: "PATCH", body: JSON.stringify({ t: "settings", own_label: on }) }).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      setOwnLabel(on); if (!on) setLabelF("");
      if (!on && card === "toprint") setCard("all");
      const msg = on ? t("เปิดใช้ใบปะหน้าของระบบเราแล้ว", "Own shipping labels turned on") : t("ปิดใบปะหน้าของระบบเราแล้ว (ใช้ของแพลตฟอร์ม)", "Own shipping labels turned off (using platform labels)");
      if (undo) toast.undo(msg, () => saveOwnLabel(!on, false)); else toast.success(msg);
    } catch { toast.error(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Couldn’t save. Try again.")); }
  };

  // แท็บแบบ Zort — เจ้าของเลือกแบบ B 2026-12-17: เหลือ 5 แท็บ ทั้งหมด · รอโอน · รอชำระ · สำเร็จ · จัดส่งด่วน
  //   ตัวกรองที่เหลือย้ายเข้าปุ่ม "ตัวกรองเพิ่ม" (ข้อ 3.1 — ไม่มีอะไรหาย · ลิงก์เก่า ?card= ยังเปิดได้) · ตัวเลขในวงเล็บ = จำนวนในแท็บ
  const rushN = summary?.rush ?? 0;
  const tabs: { key: CardKey; label: string; n?: number; tone?: string; tip?: string; info?: boolean }[] = useMemo(() => view === "history"
    ? [{ key: "all", label: t("ยอดขายจากเมล", "Email sales"), n: summary?.view_total.history }, { key: "cancelled", label: t("ยกเลิก", "Cancelled"), n: summary?.by_status.cancelled }]
    : [
      { key: "all", label: t("ทั้งหมด", "All"), n: summary?.view_total.todo },
      // รอโอน แบบ Zort (เจ้าของสั่ง 2026-12-17): จ่ายแล้ว ยังไม่ส่ง · "ลูกค้ายังไม่จ่าย" ย้ายไปตัวกรองเพิ่ม
      { key: "toship", label: t("รอโอน", "To hand over"), n: summary?.toship, tip: t("จ่ายแล้ว ยังไม่ได้นัดส่งกับร้าน (รวมเก็บปลายทาง) · รวมใบที่คลัง Shopee ส่งเอง (ป้าย Shopee Warehouse ไม่ต้องแพ็ค) · นัดส่งแล้วย้ายไป \"รอส่ง\"", "Paid, not arranged with the shop yet (incl. COD) · includes Shopee Warehouse orders (no packing needed) · moves to \"Ready to pack\" once arranged") },
      // รอส่ง (เจ้าของเลือก 2026-12-18): นัดส่งกับร้านแล้ว (ร้านออกใบปะหน้าให้) ยังไม่แพ็ค → แพ็คเสร็จไป "รอรถเข้ารับ"
      { key: "ready", label: t("รอส่ง", "Ready to pack"), n: summary?.ready, tip: t("นัดส่งกับร้านแล้ว (พิมพ์ใบปะหน้าได้) แต่ยังไม่แพ็ค · แพ็คเสร็จแล้วย้ายไป \"รอรถเข้ารับ\"", "Arranged with the shop (label ready) but not packed yet · moves to \"Awaiting pickup\" once packed") },
      // รอรถเข้ารับ (เจ้าของเลือก 2026-12-18): แพ็คจริงแล้ว รอร้าน/ขนส่งรับ → ร้านแจ้งส่งแล้วไป "สำเร็จ"
      { key: "pickup", label: t("รอรถเข้ารับ", "Awaiting pickup"), n: summary?.pickup, tip: t("แพ็คเสร็จแล้ว รอขนส่งมารับ · พอร้านแจ้งว่าส่งแล้วจะย้ายไป \"สำเร็จ\"", "Packed, waiting for the courier · moves to \"Completed\" once the shop marks it shipped") },
      { key: "cod", label: t("รอชำระ", "COD pending"), n: summary?.cod, tip: t("เก็บเงินปลายทาง ยังไม่ส่ง (ยังไม่ได้เงิน)", "Cash on delivery, not shipped yet (not collected)") },
      { key: "shipped", label: t("สำเร็จ", "Completed"), n: summary?.by_status.shipped },
      // ข้อ 3.2: ตัวแดงเมื่อมีงาน + ⓘ บอกว่ารวมอะไร
      { key: "rush", label: t("จัดส่งด่วน", "Urgent shipping"), n: summary?.rush, tone: rushN > 0 ? "text-rose-600" : undefined, info: true,
        tip: t("รวม Instant 2 ชม. + เลยกำหนดส่ง + ต้องส่งวันนี้ (เฉพาะที่ยังไม่ส่ง)", "Instant 2 hr + overdue + ship today (not shipped yet)") },
    ], [summary, view, t, rushN]);
  const moreCards: StatFilterCard[] = useMemo(() => [
    { key: "", label: t("ไม่เลือก", "None"), value: summary?.view_total.todo ?? null },
    { key: "todo", label: t("ต้องจัดส่ง", "To ship"), value: summary?.todo ?? null, keep: true },
    { key: "unpaid", label: t("ลูกค้ายังไม่จ่าย", "Awaiting payment"), value: summary?.unpaid ?? null, tone: "warning" },
    { key: "arrange", label: t("รอนัดส่ง", "Awaiting arrange"), value: summary?.arrange_need ?? null, tone: "info" },
    ...(ownLabel || card === "toprint" ? [{ key: "toprint", label: t("รอพิมพ์ใบปะหน้า", "Label to print"), value: summary?.to_print ?? null }] : []),
    { key: "urgent", label: t("Instant 2 ชม.", "Instant 2 hr"), value: summary?.urgent ?? null, tone: "danger", alert: true },
    { key: "late", label: t("เลยกำหนดส่ง", "Overdue"), value: summary?.late ?? null, tone: "danger" },
    { key: "today", label: t("ต้องส่งวันนี้", "Ship today"), value: summary?.today ?? null, tone: "warning" },
    { key: "booked", label: t("จองขนส่งแล้ว", "Courier booked"), value: summary?.booked ?? null },
    { key: "invoice", label: t("ขอใบกำกับ", "Tax invoice requested"), value: summary?.invoice_requested ?? null },
    ...(summary?.risky ? [{ key: "risky", label: t("ผู้ซื้อเสี่ยง", "Risky buyers"), value: summary.risky, tone: "danger" as const }] : []),
    { key: "cancelled", label: t("ยกเลิก", "Cancelled"), value: summary?.by_status.cancelled ?? null, keep: true },
  ], [summary, t, ownLabel, card]);
  // กองวันที่ (ข้อ 3.4): แบ่งตามวันที่ที่เรียงอยู่ — การ์ดเลยกำหนด/ต้องส่งวันนี้ หรือเรียงตาม "ส่งภายใน" = วันกำหนดส่ง · อื่น ๆ = วันสั่ง
  const groupByShip = tblSort.key === "due" || card === "late" || card === "today";
  const groupAsc = tblSort.key === (groupByShip ? "due" : "date") ? tblSort.dir === "asc" : groupByShip;
  const groupKeyOf = useCallback((o: PlatformOrderRow) => bangkokDayKey(groupByShip ? o.ship_by_at : (o.ordered_at ?? o.created_at)), [groupByShip]);
  const groupOrder = useCallback((name: string) => { const n = Date.parse(`${name}T00:00:00Z`); return Number.isNaN(n) ? Number.MAX_SAFE_INTEGER : groupAsc ? n : -n; }, [groupAsc]);

  const pf = useMemo(() => new Map(platforms.map((p) => [p.id, p])), [platforms]);
  // ⚠️ ผู้ซื้อเสี่ยง: ป้ายในแถว (ของกลาง components/risky-buyer · ข้อเสนอ 4)
  const risks = useOrderRisks(useMemo(() => rows.map((r) => r.id), [rows]));
  const brandName = useMemo(() => new Map(brands.map((b) => [b.id, b.name])), [brands]);
  const rowNo = new Map(rows.map((r, i) => [r.id, (page - 1) * PAGE_SIZE + i + 1]));
  // คอลัมน์แบบ Zort (2026-11-23): # · วันที่ · รายการ (+ป้ายเอกสาร/ส่งด่วน) · สินค้า · ลูกค้า · ช่องทาง · ขนส่ง · มูลค่า · สถานะ · ชำระเงิน · ⋮
  const cols: MiniColumn<PlatformOrderRow>[] = [
    { key: "n", header: "#", width: "2.5rem", align: "center", cell: (o) => <span className="text-[11px] text-slate-400">{rowNo.get(o.id)}</span> },
    { key: "date", header: t("วันที่", "Date"), width: "6.5rem", sortValue: (o) => o.ordered_at ?? o.created_at, cell: (o) => <span className="text-xs text-slate-600" title={formatDateTime(o.ordered_at ?? o.created_at)}>{shortOrderDate(o.ordered_at ?? o.created_at)}</span> },
    { key: "no", header: t("รายการ", "Order"), width: "1.5fr", locked: true, sortValue: (o) => o.order_no ?? "", cell: (o) => (
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-mono text-xs text-sky-700 hover:underline">{o.order_no || o.external_order_id || "—"}</span>
          {justBooked.has(o.id) && <span className="shrink-0 rounded bg-emerald-50 px-1.5 text-[10px] font-medium text-emerald-700">เพิ่งจอง</span>}
        </div>
        <PackedTag o={o} />
        <OrderTags o={o} />
      </div>
    ) },
    { key: "prod", header: t("สินค้า", "Products"), width: "1.6fr", cell: (o) => <ProductCell o={o} /> },
    { key: "cust", header: t("ลูกค้า", "Customer"), width: "0.9fr", cell: (o) => <span className="flex min-w-0 flex-col items-start gap-0.5"><span className="max-w-full truncate text-sky-700">{o.customer_name || "—"}</span><RiskyBuyerChip risk={risks.get(o.id)} /></span> },
    { key: "ch", header: t("ช่องทาง", "Channel"), width: "1fr", cell: (o) => {
      const p = o.platform_id ? pf.get(o.platform_id) : null;
      return (
        <div className="min-w-0 text-xs">
          {p ? <PlatformBadge code={p.code} name={platformWhChannelLabel(o.wh_flag) ?? p.name_th} iconKey={p.icon_key} size="xs" />
            : (o.source === "manual" || (o.source === "demo" && o.channel)) ? <span className="rounded-full border border-slate-200 px-1.5 text-[11px] text-slate-600">{manualChannelLabel(o.channel) || "สร้างเอง"}{o.source === "demo" ? " (ตัวอย่าง)" : ""}</span>
            : o.source === "demo" ? <PlatformBadge code="shopee" name="Shopee (ตัวอย่าง)" size="xs" /> : <span className="text-slate-300">—</span>}
          {o.brand_id && brandName.get(o.brand_id) && <div className="mt-0.5 truncate text-[11px] text-slate-400">{brandName.get(o.brand_id)}</div>}
        </div>
      );
    } },
    { key: "ship", header: t("ขนส่ง", "Carrier"), width: "1fr", cell: (o) => {
      const d = shipDue(o);
      const booked = o.shipping_status && o.shipping_status !== "cancel";
      return (
        <div className="min-w-0 text-xs">
          <div className="truncate text-slate-700">{booked ? (o.shipping_courier ? courierLabel(o.shipping_courier) : "SHIPPOP") : <CarrierText carrier={o.carrier} />}{booked && o.shipping_mode === "sim" && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-800">จำลอง</span>}</div>
          {o.tracking_no && <div className="truncate font-mono text-[11px] text-slate-400">{o.tracking_no}</div>}
          <div className="mt-0.5 flex flex-wrap gap-1">
            {(o.cod_amount ?? 0) > 0 && <span className="rounded-full bg-sky-50 px-1.5 text-[10px] text-sky-700">COD</span>}
            {o.ship_by_at && (d === "late" || d === "today") && <span className={`rounded px-1.5 text-[10px] ${d === "late" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`} title={`ส่งภายใน ${formatDateTime(o.ship_by_at)}`}>{SHIP_DUE_LABEL[d]}</span>}
            {booked && <span className="text-[10px] text-slate-500">{shippopStatusLabel(o.shipping_status!)}</span>}
          </div>
        </div>
      );
    } },
    { key: "total", header: t("มูลค่า", "Amount"), width: "0.7fr", align: "right", sortValue: (o) => o.total ?? -1, cell: (o) => o.total != null ? <span className="tabular-nums">{o.total.toLocaleString("th-TH")}</span> : "—" },
    { key: "st", header: t("สถานะ", "Status"), width: "1.1fr", sortValue: (o) => o.status, cell: (o) => {
      const w = platformStatusWarning(o.platform_status);
      const extra = platformStatusExtra(o.status, o.platform_status);   // ข้อ 1.6: ความหมายเดียวกับสถานะในระบบ = ไม่ขึ้นซ้ำ
      return (
        <div className="flex flex-col items-start gap-0.5">
          <StatusChip s={o.status} packedAt={o.packed_at ?? null} />
          {extra && <span className={`text-[11px] ${w ? "text-amber-700" : "text-slate-400"}`} title={w ?? undefined}>{w ? <Icon name="warning" className="mr-0.5" /> : null}บนร้าน: {extra}</span>}
        </div>
      );
    } },
    { key: "pay", header: t("ชำระเงิน", "Payment"), width: "6rem", cell: (o) => <PayPill o={o} /> },
    { key: "due", header: t("ส่งภายใน", "Ship by"), width: "1fr", defaultHidden: true, sortValue: (o) => o.ship_by_at ?? "", cell: (o) => o.ship_by_at ? <span className="text-xs text-slate-700">{formatDateTime(o.ship_by_at)}</span> : <span className="text-slate-300">—</span> },
    { key: "stock", header: t("สต๊อก", "Stock"), width: "6rem", align: "center", defaultHidden: true, cell: (o) => <StockCell o={o} /> },
    { key: "menu", header: "", width: "2.5rem", align: "center", cell: (o) => (
      <span onClick={(e) => e.stopPropagation()}>
        <MenuBar floating menus={[{ key: "row", label: "ตัวเลือก", icon: "dots-vertical", iconOnly: true, align: "end", width: 220, items: [
          { key: "open", label: "เปิดรายละเอียด", icon: "layout-sidebar-right", onSelect: () => openOrder(o.id) },
          { key: "full", label: "เปิดเต็มหน้า (แท็บใหม่)", icon: "external-link", onSelect: () => window.open(fullUrl(o.id), "_blank", "noopener") },
          { key: "copy", label: "คัดลอกเลขออเดอร์", icon: "copy", onSelect: () => { void navigator.clipboard?.writeText(o.order_no ?? o.external_order_id ?? "").then(() => toast.success("คัดลอกแล้ว"), () => toast.error("คัดลอกไม่ได้")); } },
          { type: "divider", key: "d" },
          ...(canManage && canArrangeNow(o) ? [{ key: "arrange", label: "พร้อมส่ง (นัดส่ง)", icon: "truck-delivery", onSelect: () => setArrangeIds([o.id]) }] : []),
          { key: "pick", label: "พิมพ์ใบหยิบ", icon: "list-check", onSelect: () => window.open(`/print/platform-orders?kind=pick&ids=${encodeURIComponent(o.id)}`, "_blank", "noopener") },
          { key: "pack", label: "พิมพ์ใบแพ็ก", icon: "package", onSelect: () => window.open(`/print/platform-orders?kind=pack&ids=${encodeURIComponent(o.id)}`, "_blank", "noopener") },
          ...(ownLabel ? [{ key: "label", label: t("พิมพ์ใบปะหน้า", "Print shipping label"), icon: "printer", onSelect: () => window.open(`/print/platform-orders?kind=label&ids=${encodeURIComponent(o.id)}`, "_blank", "noopener") }] : []),
          ...(o.status !== "cancelled" ? [{ key: "inv", label: o.invoice_so_id ? "ดูใบกำกับภาษี" : "ออกใบกำกับภาษี", icon: "file-invoice", onSelect: () => setInvoiceId(o.id) }] : []),
        ] }]} />
      </span>
    ) },
  ];

  // มุมมองกะทัดรัด (2026-12-17): ตารางแน่น ไม่มีรูป · เลขออเดอร์ + ป้ายพิมพ์แล้ว · ช่องทาง = ไอคอนเล็ก + ชื่อ · ป้ายเล็ก
  //   คอลัมน์ "สินค้า" / "สต๊อก" ซ่อนไว้ก่อน เปิดเองได้จากปุ่มเลือกคอลัมน์ (จำต่อคน — ColumnChooser) · เมนู ⋮ ใช้ตัวเดียวกับมุมมองเดิม
  const colOf = (k: string) => cols.find((c) => c.key === k)!;
  const compactCols: MiniColumn<PlatformOrderRow>[] = [
    { ...colOf("n"), locked: true, label: "#" },
    { key: "date", header: t("วันที่", "Date"), label: t("วันที่", "Date"), width: "6.5rem", sortValue: (o) => o.ordered_at ?? o.created_at, cell: (o) => <span className="text-[11px] text-slate-600" title={formatDateTime(o.ordered_at ?? o.created_at)}>{shortOrderDate(o.ordered_at ?? o.created_at)}</span> },
    { key: "no", header: t("เลขรายการ", "Order no."), label: t("เลขรายการ", "Order no."), width: "1.3fr", locked: true, sortValue: (o) => o.order_no ?? "", cell: (o) => (
      <div className="min-w-0" title={productsTip(o)}>
        <div className="flex items-center gap-1.5">
          <span className="truncate font-mono text-[11px] text-sky-700 hover:underline">{o.order_no || o.external_order_id || "—"}</span>
          {justBooked.has(o.id) && <span className="shrink-0 rounded bg-emerald-50 px-1 text-[10px] font-medium text-emerald-700">{t("เพิ่งจอง", "Just booked")}</span>}
        </div>
        <DocTags o={o} label={ownLabel} />
      </div>
    ) },
    { key: "prod", header: t("สินค้า", "Products"), label: t("สินค้า", "Products"), width: "1.4fr", defaultHidden: true, cell: (o) => {
      const f = o.products?.[0];
      if (!f) return <span className="text-slate-300">—</span>;
      const more = Math.max(0, (o.item_count ?? o.products!.length) - 1);
      return <span className="block truncate text-[11px] text-slate-700" title={productsTip(o)}>{f.name || f.sku_code} ×{f.qty}{more > 0 ? <span className="text-slate-400"> · +{more}</span> : null}</span>;
    } },
    { key: "cust", header: t("ลูกค้า", "Customer"), label: t("ลูกค้า", "Customer"), width: "1fr", cell: (o) => <span className="flex min-w-0 items-center gap-1"><span className="truncate text-xs text-sky-700">{o.customer_name || "—"}</span><RiskyBuyerChip risk={risks.get(o.id)} /></span> },
    { key: "ch", header: t("ช่องทาง", "Channel"), label: t("ช่องทาง", "Channel"), width: "1fr", cell: (o) => {
      const p = o.platform_id ? pf.get(o.platform_id) : null;
      const name = p ? (platformWhChannelLabel(o.wh_flag) ?? p.name_th) : o.source === "demo" && !o.channel ? "Shopee" : manualChannelLabel(o.channel) || (o.source === "manual" ? t("สร้างเอง", "Manual") : "");
      return (
        <span className="flex min-w-0 items-center gap-1 text-xs text-slate-700" title={o.brand_id ? brandName.get(o.brand_id) : undefined}>
          {p ? <PlatformIcon code={p.code} iconKey={p.icon_key} size={14} /> : o.source === "demo" && !o.channel ? <PlatformIcon code="shopee" size={14} /> : null}
          <span className="truncate">{name || "—"}</span>
        </span>
      );
    } },
    { key: "ship", header: t("ขนส่ง", "Carrier"), label: t("ขนส่ง", "Carrier"), width: "1fr", cell: (o) => {
      const booked = o.shipping_status && o.shipping_status !== "cancel";
      return <span className="block truncate text-[11px] text-slate-600">{booked ? (o.shipping_courier ? courierLabel(o.shipping_courier) : "SHIPPOP") : <CarrierText carrier={o.carrier} />}{(o.cod_amount ?? 0) > 0 && <span className="ml-1 rounded-full bg-sky-50 px-1 text-[10px] text-sky-700">COD</span>}</span>;
    } },
    { key: "due", header: t("ส่งภายใน", "Ship by"), label: t("ส่งภายใน", "Ship by"), width: "6.5rem", sortValue: (o) => o.ship_by_at ?? "", cell: (o) => {
      if (!o.ship_by_at) return <span className="text-slate-300">—</span>;
      const d = shipDue(o);
      return <span className={`text-[11px] ${d === "late" ? "font-medium text-rose-600" : d === "today" ? "text-amber-700" : "text-slate-600"}`} title={formatDateTime(o.ship_by_at)}>{shortOrderDate(o.ship_by_at)}</span>;
    } },
    { key: "total", header: t("มูลค่า", "Amount"), label: t("มูลค่า", "Amount"), width: "5rem", align: "right", sortValue: (o) => o.total ?? -1, cell: (o) => o.total != null ? <span className="text-xs tabular-nums">{o.total.toLocaleString("th-TH")}</span> : "—" },
    { key: "st", header: t("สถานะ", "Status"), label: t("สถานะ", "Status"), width: "6.5rem", align: "center", sortValue: (o) => o.status, cell: (o) => {
      const w = platformStatusWarning(o.platform_status);
      const extra = platformStatusExtra(o.status, o.platform_status);
      return <span className="flex flex-col items-center" title={extra ? t(`บนร้าน: ${extra}`, `On shop: ${extra}`) + (w ? `\n${w}` : "") : undefined}><StatusChip s={o.status} packedAt={o.packed_at ?? null} small />{extra && <span className={`max-w-full truncate text-[10px] ${w ? "text-amber-700" : "text-slate-400"}`}>{extra}</span>}</span>;
    } },
    { key: "pay", header: t("ชำระเงิน", "Payment"), label: t("ชำระเงิน", "Payment"), width: "5.5rem", align: "center", cell: (o) => <PayPill o={o} /> },
    { ...colOf("stock"), header: t("สต๊อก", "Stock"), label: t("สต๊อก", "Stock") },
    { ...colOf("menu"), locked: true, label: t("เมนู", "Menu") },
  ];
  const compactPrefs = useColumnPrefs("platform_orders_cols_compact", compactCols);

  const selIds = [...sel];
  const openPrint = (kind: "pick" | "pack" | "label") => {
    if (!selIds.length) return toast.warning("เลือกออเดอร์ก่อน");
    const u = new URLSearchParams({ kind, ids: selIds.join(",") });
    window.open(`/print/platform-orders?${u}`, "_blank", "noopener");
  };
  const markPacked = async () => {
    setAskPacked(false); setBusy(true);
    try {
      const j = await apiFetch("/api/platform-orders", { method: "PATCH", body: JSON.stringify({ ids: selIds, status: "packed" }) }).then((r) => r.json());
      if (j.error) toast.error(j.error);
      else if (j.demo) toast.info(`โหมดทดลอง — ${j.done} ออเดอร์ (ไม่ได้บันทึกจริง)`);
      else if (j.failed?.length) toast.warning(`แพ็กแล้ว ${j.done} ออเดอร์ · ไม่สำเร็จ ${j.failed.length}: ${j.failed[0].error}`);
      else toast.success(`แพ็กแล้ว ${j.done} ออเดอร์`);
      setSel(new Set()); await load();
    } catch { toast.error("บันทึกไม่สำเร็จ กรุณาลองใหม่"); } finally { setBusy(false); }
  };

  const importFile = async (file: File) => {
    const platformId = importPlatform.current;
    if (!platformId) { toast.warning("เลือกร้านจากเมนู ⋯ › อัปไฟล์ออเดอร์ ก่อน"); return; }
    setImporting(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" });
      const headers = ((aoa[0] ?? []) as unknown[]).map((h) => String(h ?? "").trim()).filter(Boolean);
      if (!headers.length) { toast.error("ไม่พบหัวคอลัมน์ในไฟล์"); return; }
      const data = (aoa.slice(1) as unknown[][]).filter((r) => r.some((c) => String(c ?? "").trim() !== "")).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
      const j = await apiFetch("/api/platform-orders/import", { method: "POST", body: JSON.stringify({ platform_id: platformId, brand_id: brandId || undefined, headers, rows: data }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      toast.success(`นำเข้าแล้ว ${j.created} ออเดอร์ (ข้ามซ้ำ ${j.skipped}) · จับคู่สินค้า ${j.matched}/${j.items}`);
      await load();
    } catch (e) { toast.error(`นำเข้าไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  // ดึงออเดอร์ TikTok 30 วันล่าสุด (อ่านอย่างเดียว · สถานะตามร้าน) — เรียกต่อเองจนครบด้วย page_token
  const syncTiktokOrders = async () => {
    setTtsSyncing(true);
    let token = "", sum = { fetched: 0, created: 0, updated: 0, items_matched: 0, items_created: 0 }, total = 0;
    try {
      for (let round = 0; round < 40; round++) {
        type R = { error?: string | null; api_total?: number; fetched?: number; created?: number; updated?: number; items_matched?: number; items_created?: number; next_page_token?: string | null; done?: boolean; stop_reason?: string | null };
        const j = await apiFetch("/api/tiktok-shop/sync-orders", { method: "POST", body: JSON.stringify({ brand_id: brandId || undefined, days: 30, page_token: token || undefined }) })
          .then((r) => r.json()).catch(() => ({ error: "ระบบตอบผิดพลาด กรุณาลองใหม่" })) as R;
        if (j.error) { toast.error(j.error); break; }
        if (j.api_total) total = j.api_total;
        sum = { fetched: sum.fetched + (j.fetched ?? 0), created: sum.created + (j.created ?? 0), updated: sum.updated + (j.updated ?? 0), items_matched: sum.items_matched + (j.items_matched ?? 0), items_created: sum.items_created + (j.items_created ?? 0) };
        if (j.done) { toast.success(`ดึงออเดอร์ TikTok 30 วันครบแล้ว (${total.toLocaleString("th-TH")} ใบ) · ใหม่ ${sum.created} · อัปเดตสถานะ ${sum.updated} · จับคู่สินค้า ${sum.items_matched}/${sum.items_created}${j.stop_reason ? ` · ⚠️ ${j.stop_reason}` : ""}`); break; }
        if (j.stop_reason || !j.next_page_token) { toast.warning(`ดึงได้ ${sum.fetched} ใบแล้วหยุด: ${j.stop_reason ?? "ไม่มีหน้าถัดไป"} — กดดึงอีกครั้งได้ (ใบที่ได้แล้วไม่ซ้ำ)`); break; }
        token = j.next_page_token;
      }
      await load();
    } finally { setTtsSyncing(false); }
  };

  // ดึงออเดอร์ Shopee 30 วันล่าสุด (อ่านอย่างเดียว · สถานะตามร้าน) — Shopee ให้ถามทีละ ≤15 วัน → server ไล่ช่วง + หน้า แล้วส่งจุดต่อ (next) กลับมา
  //   ใบที่เคยมาจากเมล (เลขเดียวกัน) ถูกอัปเดตเป็นสถานะจริงจาก Shopee (เจ้าของเลือก 2026-11-14) · ปกติไม่ต้องกด — ระบบดึงเองทุก 15 นาที
  const syncShopeeOrders = async () => {
    setShpSyncing(true);
    let next: { wi: number; cursor: string; anchor: number } | null = null;
    let sum = { fetched: 0, created: 0, updated: 0, from_email: 0, items_matched: 0, items_created: 0 };
    try {
      for (let round = 0; round < 40; round++) {
        type R = { error?: string | null; fetched?: number; created?: number; updated?: number; from_email?: number; items_matched?: number; items_created?: number; next?: { wi: number; cursor: string; anchor: number } | null; done?: boolean; stop_reason?: string | null };
        const j = await apiFetch("/api/shopee/sync-orders", { method: "POST", body: JSON.stringify({ brand_id: brandId || undefined, days: 30, ...(next ?? {}) }) })
          .then((r) => r.json()).catch(() => ({ error: "ระบบตอบผิดพลาด กรุณาลองใหม่" })) as R;
        if (j.error) { toast.error(j.error); break; }
        sum = { fetched: sum.fetched + (j.fetched ?? 0), created: sum.created + (j.created ?? 0), updated: sum.updated + (j.updated ?? 0), from_email: sum.from_email + (j.from_email ?? 0), items_matched: sum.items_matched + (j.items_matched ?? 0), items_created: sum.items_created + (j.items_created ?? 0) };
        if (j.done) { toast.success(`ดึงออเดอร์ Shopee 30 วันครบแล้ว (${sum.fetched.toLocaleString("th-TH")} ใบ) · ใหม่ ${sum.created} · อัปเดตสถานะ ${sum.updated}${sum.from_email ? ` (ใบจากเมล ${sum.from_email})` : ""} · จับคู่สินค้า ${sum.items_matched}/${sum.items_created}${j.stop_reason ? ` · ⚠️ ${j.stop_reason}` : ""}`); break; }
        if (j.stop_reason || !j.next) { toast.warning(`ดึงได้ ${sum.fetched} ใบแล้วหยุด: ${j.stop_reason ?? "ไม่มีหน้าถัดไป"} — กดดึงอีกครั้งได้ (ใบที่ได้แล้วไม่ซ้ำ)`); break; }
        next = j.next;
      }
      await load();
    } finally { setShpSyncing(false); }
  };

  // เมนู ⋯ (ปุ่มรอง · เจ้าของเลือก 2026-11-22 ข้อ 4)
  const uploadPlatforms = platforms.filter((p) => p.code !== "website");
  const moreItems: MenuItem[] = [
    ...(canManage && !demo ? [
      { type: "section" as const, key: "s-pull", label: "ดึงย้อนหลัง 30 วัน" },
      { key: "tts", label: ttsSyncing ? "กำลังดึง TikTok…" : "ดึงออเดอร์ TikTok 30 วัน", icon: "refresh", disabled: ttsSyncing, onSelect: () => void syncTiktokOrders() },
      { key: "shp", label: shpSyncing ? "กำลังดึง Shopee…" : "ดึงออเดอร์ Shopee 30 วัน", icon: "refresh", disabled: shpSyncing, onSelect: () => void syncShopeeOrders() },
      { type: "submenu" as const, key: "upload", label: importing ? "กำลังนำเข้า…" : "อัปไฟล์ออเดอร์ (Excel/CSV)", icon: "upload", disabled: importing,
        items: uploadPlatforms.length
          ? uploadPlatforms.map((p) => ({ key: `up-${p.id}`, label: p.name_th, onSelect: () => { importPlatform.current = p.id; fileRef.current?.click(); } }))
          : [{ key: "up-none", label: "ยังไม่มีร้าน", disabled: true }] },
      { type: "divider" as const, key: "d1" },
    ] : []),
    { key: "ship", label: "ตั้งค่าการส่ง", icon: "settings", onSelect: () => setShowProfile(true) },
    ...(canManage && !demo ? [{ type: "toggle" as const, key: "own-label", label: t("ใช้ใบปะหน้าของระบบเรา", "Use our own shipping labels"), icon: "printer", on: ownLabel, onSelect: () => void saveOwnLabel(!ownLabel) }] : []),
    { type: "toggle", key: "demo", label: "โหมดทดลอง", icon: "flask", on: demo, onSelect: toggleDemo },
  ];

  const viewTab = (k: "todo" | "history", label: string, n: number | undefined, tip?: string) => (
    <button type="button" title={tip} onClick={() => { setView(k); setCard("all"); }}
      className={`h-9 rounded-lg border px-3 text-sm ${view === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
      {label}{n != null ? <span className="ml-1.5 opacity-70">{n.toLocaleString("th-TH")}</span> : null}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900"><Icon value="i:truck-delivery" className="mr-1.5" />{t("ศูนย์ออเดอร์ออนไลน์", "Online order hub")}</h1>
          {compact
            ? <p className="mt-0.5 text-sm text-slate-500">{loading && !rows.length ? t("กำลังนับ…", "Counting…") : <>
                {t(`จำนวน ${total.toLocaleString("th-TH")} ออเดอร์`, `${total.toLocaleString("en-US")} orders`)}
                {sumTotal != null && <span>{t(` · มูลค่ารวม ${sumTotal.toLocaleString("th-TH", { maximumFractionDigits: 2 })} บาท`, ` · total ${sumTotal.toLocaleString("en-US", { maximumFractionDigits: 2 })} THB`)}</span>}
              </>}</p>
            : <p className="mt-0.5 text-sm text-slate-500">{ownLabel
                ? t("ออเดอร์จากทุกร้านในที่เดียว · เลือกหลายใบแล้วพิมพ์ใบหยิบ/ใบแพ็ก/ใบปะหน้า · ออกใบกำกับภาษีได้จากออเดอร์", "Orders from every shop in one place · select several to print pick lists / packing slips / shipping labels · issue tax invoices from orders")
                : t("ออเดอร์จากทุกร้านในที่เดียว · เลือกหลายใบแล้วพิมพ์ใบหยิบ/ใบแพ็ก · ออกใบกำกับภาษีได้จากออเดอร์", "Orders from every shop in one place · select several to print pick lists / packing slips · issue tax invoices from orders")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* 2026-11-22 เจ้าของเลือก widget: ปุ่มหลัก 3 ปุ่ม (ดึงทุกร้าน · สถานะดึง+ไฟสถานะ · สร้างออเดอร์) + ปุ่มรองรวมในเมนู ⋯ */}
          {pull.pullButton}
          {!demo && (
            <Link href="/master/platform-orders/pull-status" title="ดูว่าแต่ละร้านดึงออเดอร์อัตโนมัติปกติไหม · ไฟสี = ร้านที่แย่สุดตอนนี้"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
              {pull.statusDot}สถานะดึงออเดอร์
            </Link>
          )}
          {canManage && !demo && <button type="button" onClick={() => setShowManual(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:plus" />สร้างออเดอร์</button>}
          {demo && (
            <button type="button" onClick={toggleDemo} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm text-amber-800"><Icon value="i:flask" />ออกจากโหมดทดลอง</button>
          )}
          <MenuBar menus={[{ key: "more", label: "เมนูเพิ่มเติม", icon: "dots-vertical", iconOnly: true, align: "end", width: 260, items: moreItems }]} />
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); }} />
        </div>
      </div>

      {demo && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">โหมดทดลอง — ออเดอร์ตัวอย่างหน้าตาแบบ Shopee กดได้ทุกปุ่ม แต่ไม่บันทึกอะไรและไม่ส่งอะไรขึ้นร้าน</p>}
      {pull.progress}
      {(importing || ttsSyncing || shpSyncing) && <div className="mb-3 text-xs text-slate-500"><Icon value="i:refresh" className="mr-1" />{importing ? "กำลังนำเข้าไฟล์ออเดอร์…" : ttsSyncing ? "กำลังดึงออเดอร์ TikTok 30 วัน…" : "กำลังดึงออเดอร์ Shopee 30 วัน…"}</div>}

      {!demo && <BrandCards cards={summary?.brand_cards ?? []} platforms={pf} brandId={brandId} onBrand={setBrandId} off={off} onOff={setOff} compact={compact} />}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {/* 2026-12-06 ข้อ 1.4: เดิมชื่อ "ต้องจัดการ" แต่ตัวเลขคือทุกใบที่ดึงจากร้าน (ไม่ใช่งานค้าง — งานค้างอยู่แท็บ ต้องจัดส่ง) */}
        {!demo && viewTab("todo", t("ออเดอร์จากร้าน", "Shop orders"), summary?.view_total.todo, t("ทุกออเดอร์ที่ดึงจากร้าน (ทุกสถานะ) · งานที่ต้องแพ็ก/ส่ง ดูแท็บ ต้องจัดส่ง", "Every order pulled from shops (any status) · work to pack/ship is in the To ship tab"))}
        {/* E2 (เจ้าของเลือก 2026-11-22): แท็บนี้โชว์เฉพาะร้านที่ยังไม่ได้ดึงจาก API (ตอนนี้ IG International · Shopee) — ร้านที่เชื่อม API แล้วซ่อนยอดจากเมล */}
        {!demo && viewTab("history", t("ยอดขายจากเมล", "Email sales"), summary?.view_total.history)}
        {/* ช่วงวันสั่ง (ข้อ 3.3 · ของกลาง DateRangeInput) */}
        <DateRangeInput value={range} placeholder={t("ทุกวันที่", "All dates")} className="w-[13.5rem] max-w-full"
          onChange={(r) => setRange(r.from || r.to ? { from: r.from || r.to, to: r.to || r.from } : { from: "", to: "" })} />
        <div className="min-w-[180px] flex-1"><ERPInput value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder={t("ค้นเลขออเดอร์ ชื่อลูกค้า หรือชื่อสินค้า/รหัส SKU", "Search order no., customer, product name or SKU")} leftIcon={<Icon value="i:search" />} /></div>
        {/* สลับมุมมอง (2026-12-17) — จำต่อคน ตามไปทุกเครื่อง */}
        <span className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white text-sm" role="group" aria-label={t("มุมมอง", "View")}>
          {([["normal", t("มุมมองเดิม", "Standard"), "i:layout-list"], ["compact", t("กะทัดรัด", "Compact"), "i:list"]] as const).map(([k, label, icon]) => (
            <button key={k} type="button" onClick={() => setViewMode(k)} aria-pressed={viewMode === k}
              title={k === "compact" ? t("ตารางแน่น ไม่มีรูป เห็นหลายแถวต่อจอ", "Dense table without photos — more rows per screen") : t("แถวสูง มีรูปสินค้า", "Tall rows with product photos")}
              className={`inline-flex h-9 items-center gap-1 px-3 ${viewMode === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}><Icon value={icon} />{label}</button>
          ))}
        </span>
        {compact && !isPhone && <ColumnChooser state={compactPrefs} />}
      </div>

      <div className="mb-3 flex items-end gap-2 border-b border-slate-200">
        <ScrollTabs activeKey={card} className="min-w-0 flex-1">
          {tabs.map((tb) => (
            <button key={tb.key} type="button" data-tab-key={tb.key} onClick={() => setCard(tb.key)} title={tb.tip}
              className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${card === tb.key ? `border-sky-600 font-medium ${tb.tone ?? "text-sky-700"}` : `border-transparent hover:text-slate-800 ${tb.tone ?? "text-slate-500"}`}`}>
              {tb.label}{tb.n != null ? <span className="ml-1 tabular-nums opacity-80">({tb.n.toLocaleString("th-TH")})</span> : null}
              {tb.info && <Icon value="i:info-circle" className="ml-1 opacity-60" />}
            </button>
          ))}
        </ScrollTabs>
        {/* ตัวกรองที่รวบออกจากแท็บ (ข้อ 3.1 · ของกลาง StatFilterDropdown) */}
        {view === "todo" && <span className="mb-1.5 shrink-0"><StatFilterDropdown label={t("ตัวกรองเพิ่ม", "More filters")} cards={moreCards} value={MAIN_CARDS.includes(card) ? "" : card} onChange={(k) => setCard((k || "all") as CardKey)} /></span>}
      </div>

      {view === "todo" && !demo && ownLabel && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500"><Icon value="i:printer" className="mr-1" />ใบปะหน้า</span>
          <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white">
            {([["", "ทุกใบ"], ["none", "ยังไม่พิมพ์"], ["done", "พิมพ์แล้ว"]] as const).map(([k, label]) => (
              <button key={k || "all"} type="button" onClick={() => setLabelF(k)} aria-pressed={labelF === k}
                className={`h-8 px-3 ${labelF === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{label}</button>
            ))}
          </span>
          {labelF && <span className="text-xs text-slate-500">นับเฉพาะออเดอร์ที่ยังไม่ส่ง</span>}
        </div>
      )}

      {view === "history" && <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><Icon value="i:mail" className="mr-1" />ยอดขายที่อ่านจากอีเมลแจ้งของ Shopee/Lazada — ร้านส่งของไปแล้วผ่าน Seller Centre จึงดูได้อย่างเดียว (ไม่นับเป็นงานที่ต้องจัดส่ง ไม่ตัดสต๊อกจากหน้านี้)</p>}

      {error ? <ErrorState title={error} onRetry={() => void load()} /> : (
        <MiniTable rows={rows} columns={compact ? compactPrefs.visible : cols} rowKey={(o) => o.id} hideSearch dense countUnit={t("ออเดอร์", "orders")} stickyHeader="page"
          layout={isPhone ? "cards" : "table"} renderCard={(o) => compact ? <CompactCard o={o} platform={o.platform_id ? pf.get(o.platform_id) ?? null : null} risk={risks.get(o.id)} ownLabel={ownLabel} /> : <OrderCard o={o} fresh={justBooked.has(o.id)} platform={o.platform_id ? pf.get(o.platform_id) ?? null : null} onArrange={canManage && view === "todo" ? (id) => setArrangeIds([id]) : undefined} risk={risks.get(o.id)} />}
          selectable={view === "todo"} selected={sel} onSelectedChange={setSel} onRowClick={(o) => openOrder(o.id)}
          sortKey={tblSort.key} sortDir={tblSort.dir} onSortChange={(key, dir) => setTblSort({ key, dir })}
          groupBy={groupKeyOf} groupLabel={t("กองวันที่", "Date groups")} grouped={dateGroups} onGroupedChange={setDateGroups} groupOrder={groupOrder} groupCollapsible
          groupHead={(key) => <span className="text-xs font-semibold text-slate-700"><Icon value="i:calendar" className="mr-1 text-slate-400" />{key && key !== t("ไม่ระบุ", "Unspecified") ? dayHeadLabel(key, t) : t("ไม่มีวันที่", "No date")}</span>}
          groupExtra={(rs) => { const s = rs.reduce((a, r) => a + (r.total ?? 0), 0); return s > 0 ? `฿${s.toLocaleString("th-TH", { maximumFractionDigits: 2 })}` : null; }}
          emptyText={loading ? t("กำลังโหลด…", "Loading…") : (card === "todo" || card === "all") && view === "todo" && !demo && !range.from ? t("ไม่มีออเดอร์ที่ต้องจัดส่ง — ออเดอร์จะเข้ามาเองเมื่อเชื่อม Shopee แล้ว (ลองกด โหมดทดลอง เพื่อดูตัวอย่าง)", "No orders to ship — orders arrive automatically once shops are connected (try Demo mode for a sample)") : t("ไม่มีออเดอร์ในกลุ่มนี้", "No orders in this group")} />
      )}
      {/* Pager นับหน้าเริ่ม 0 · state ในหน้านี้ (และ API) เริ่ม 1 */}
      <div className="mt-3"><Pager page={page - 1} pageSize={PAGE_SIZE} total={total} onPage={(p) => setPage(p + 1)} unitLabel="ออเดอร์" loading={loading} hideWhenSingle /></div>

      {sel.size > 0 && view === "todo" && (
        <BulkActionBar count={sel.size} unit="ออเดอร์" onClear={() => setSel(new Set())}>
          {canManage && <button type="button" onClick={() => setArrangeIds(selIds)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700" title="นัดส่งกับร้าน (Shopee · TikTok · Lazada) แล้วพิมพ์ใบปะหน้าจริงต่อเลย · ยืนยันก่อนทุกครั้ง"><Icon value="i:truck-delivery" />พร้อมส่ง + ใบปะหน้า</button>}
          <button type="button" onClick={() => openPrint("pick")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:list-check" />ใบหยิบรวม</button>
          <button type="button" onClick={() => openPrint("pack")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:package" />ใบแพ็ก</button>
          {ownLabel && <button type="button" onClick={() => openPrint("label")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:printer" />{t("ใบปะหน้า", "Label")}</button>}
          {canManage && <button type="button" onClick={() => setAskPacked(true)} disabled={busy} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm text-white hover:bg-slate-800 disabled:opacity-50"><Icon value="i:box" />แพ็กแล้ว</button>}
          {canManage && <button type="button" onClick={() => setShipIds(selIds)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50" title="เทียบราคาขนส่ง → เรียกเข้ารับ (ออเดอร์ช่องทางของเรา · ออเดอร์แพลตฟอร์มใช้ขนส่งของแพลตฟอร์ม)"><Icon value="i:truck" />จัดส่ง</button>}
        </BulkActionBar>
      )}

      {arrangeIds && <ArrangeModal ids={arrangeIds} onClose={() => setArrangeIds(null)} onDone={() => { setSel(new Set()); void load(); }} />}
      {shipIds && <ShipModal ids={shipIds} onClose={() => setShipIds(null)} onBooked={(ids) => { setSel(new Set()); setJustBooked(new Set(ids)); setView("todo"); if (card === "booked") void load(); else setCard("booked"); }} onOpenSettings={() => { setShipIds(null); setShowProfile(true); }} />}
      {showManual && <ManualOrderModal brands={brands} defaultBrandId={brandId} onClose={() => setShowManual(false)} onBatchChanged={() => void load()} onCreated={(id) => { setShowManual(false); openOrder(id); }} />}
      {showProfile && <ShippingProfileModal brands={brands} defaultBrandId={brandId} canManage={canManage} onClose={() => setShowProfile(false)} />}

      {openId && (
        <OrderDetailDrawer id={openId} ids={rows.map((r) => r.id)} onNavigate={setOpenId} title={rows.find((r) => r.id === openId)?.order_no ?? null}
          onClose={() => setOpenId(null)} onChanged={() => void load()} />
      )}
      {invoiceId && <InvoiceModal orderId={invoiceId} canManage={canManage} onClose={() => setInvoiceId(null)} onIssued={() => void load()} />}
      <ConfirmDialog open={askPacked} onClose={() => setAskPacked(false)} onConfirm={() => void markPacked()} loading={busy}
        title={`ทำเครื่องหมาย "แพ็กแล้ว" ${sel.size} ออเดอร์?`} message="ออเดอร์ที่ส่งแล้ว/ยกเลิกแล้ว หรือมาจากอีเมล จะถูกข้าม (ระบบแจ้งจำนวนที่ไม่สำเร็จ)" confirmText="แพ็กแล้ว" />
    </div>
  );
}

export default function PlatformOrdersPage() {
  return <Suspense fallback={<div className="py-20 text-center text-slate-400">กำลังโหลด…</div>}><PlatformOrdersInner /></Suspense>;
}
