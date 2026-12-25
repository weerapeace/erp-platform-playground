"use client";

// 📄 รายละเอียดออเดอร์แบบ Zort (ชิ้นเดียว ใช้ 2 ที่) — เจ้าของเลือก widget 2026-11-23 + ข้อ 1-4
//   layout="drawer" = กดแถวในศูนย์ออเดอร์แล้วเปิดแผงข้าง (เจ้าของขอ 2026-11-23 "อยากกดแล้วเปิดเป็น drawer ดีกว่า") · layout="page" = หน้าเต็ม /master/platform-orders/[id] (ลิงก์ส่งต่อ)
//   ซ้าย: ข้อมูล · ลูกค้า · สินค้า · การจัดส่ง · การชำระเงิน (รายได้จริงจากร้าน) · เอกสาร · ประวัติ
//   ขวา: แผง "จัดการออเดอร์" = ปุ่มสถานะ/ผู้รับ/ขนส่ง/ใบกำกับ ชุดเดียวกับแผงข้างเดิม (OrderDrawer variant="panel" — ไม่เขียนซ้ำ)
// ข้อมูล: GET /api/platform-orders?id= (+ชื่อแบรนด์/ร้าน · เอกสารที่พิมพ์ · คนแพ็ก · ประวัติ) · รายได้: GET /api/platform-orders/income?id= (Shopee · อ่านอย่างเดียว)
// ไม่เก็บ/ไม่โชว์ที่อยู่ลูกค้าของออเดอร์ร้านค้า (ข้อมูลส่วนตัว · เจ้าของยังไม่อนุญาต) — ออเดอร์ช่องทางของเราแก้ที่อยู่ได้ในแผงขวา

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toneClass } from "@/lib/tone";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { PlatformBadge } from "@/components/platform-icon";
import { platformWhChannelLabel } from "@/lib/platform-warehouse";
import { HoverImage } from "@/components/hover-image";
import { MiniTable } from "@/components/mini-table";
import { ErrorState, LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import { formatDateTime } from "@/lib/date";
import {
  PAYMENT_STATE_META, SHIP_DUE_LABEL, carrierLabelTh, isUrgentCarrier, orderMoney, paymentState, platformStatusExtra, platformStatusWarning, shipDue,
  type PlatformOrderItemRow,
} from "@/lib/platform-order-status";
import { manualChannelLabel } from "@/lib/order-shipping";
import { buyerNoteOf } from "@/lib/order-buyer-note";
import { StatusChip } from "./status-chip";
import { OrderDrawer } from "./order-drawer";
import { RiskyBuyerButton } from "@/components/risky-buyer";
import { InvoiceModal } from "./invoice-modal";
import { ShipModal } from "./ship-modal";
import { OrderProfitSection } from "./order-profit-section";
import { OrderSwapCard } from "./order-swap-card";

type Order = Record<string, unknown> & {
  id: string; status: string; source: string | null; platform_code: string | null; platform_name: string | null; brand_name: string | null;
  docs?: { pick: string | null; pack: string | null; label: string | null };
  packed_by_name?: string | null;
  history?: { at: string; action: string; by: string | null; status: string | null; note: string | null }[];
};
type Item = PlatformOrderItemRow & { raw?: { variant?: string | null; original_price?: number | null; paid_price?: number | null } | null };
type Income = { buyer_paid: number | null; escrow: number | null; lines: { key: string; label: string; amount: number }[]; at?: string; paid?: boolean; rows?: number };

const THB = (n: number | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("th-TH", { maximumFractionDigits: 2 }));
// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย)
const PAY_TONE: Record<string, string> = { success: toneClass("success"), warning: toneClass("warning"), info: toneClass("info"), muted: toneClass("neutral") };

function Box({ icon, title, right, children }: { icon: string; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon value={icon} className="text-slate-400" />{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}
function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
      {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-400">{k}</dt><dd className="min-w-0 break-words text-slate-800">{v ?? "—"}</dd></div>)}
    </dl>
  );
}

export function OrderDetailView({ id, layout = "page", onChanged }: { id: string; layout?: "page" | "drawer"; onChanged?: () => void }) {
  const isDrawer = layout === "drawer";
  const router = useRouter();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("platform_orders.manage");
  const [order, setOrder] = useState<Order | null>(null);
  // ใบปะหน้าของระบบเรา (2026-12-17 ข้อ 2.1 · ค่าเริ่ม = ปิด) — ปิดอยู่ = ไม่มีปุ่ม/รายการ "ใบปะหน้า" ของเรา (ใช้ของแพลตฟอร์ม)
  const [ownLabel, setOwnLabel] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [income, setIncome] = useState<{ loading: boolean; data?: Income; reason?: string; error?: string }>({ loading: false });
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/platform-orders?id=${encodeURIComponent(id)}`).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setOrder(j.order as Order); setItems((j.items ?? []) as Item[]); setErr(null); setOwnLabel(j.own_label === true);
    } catch (e) { setErr((e as Error).message || "โหลดออเดอร์ไม่สำเร็จ"); }
  }, [id]);
  useEffect(() => { void load(); }, [load, reloadKey]);

  const loadIncome = useCallback(async (fresh = false) => {
    setIncome((p) => ({ ...p, loading: true }));
    try {
      const j = await apiFetch(`/api/platform-orders/income?id=${encodeURIComponent(id)}${fresh ? "&fresh=1" : ""}`).then((r) => r.json());
      setIncome({ loading: false, data: j.income as Income | undefined, reason: j.supported === false ? j.reason : undefined, error: j.error ?? undefined });
    } catch { setIncome({ loading: false, error: "โหลดรายได้ไม่สำเร็จ" }); }
  }, [id]);
  useEffect(() => { if (order && (order.platform_code === "shopee" || order.platform_code === "lazada") && !String(order.id).startsWith("demo-")) void loadIncome(); }, [order?.id, order?.platform_code, loadIncome]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => { setReloadKey((k) => k + 1); onChanged?.(); };
  const orderNo = String(order?.order_no ?? order?.external_order_id ?? "");
  const raw = (order?.raw ?? {}) as { shopee?: { payment_method?: string; pay_time?: number; message_to_seller?: string | null; packages?: { package_number?: string }[] }; channel?: string };
  const itemsSum = useMemo(() => items.reduce((a, it) => a + (Number(it.price) || 0) * (Number(it.qty) || 0), 0), [items]);
  const qtySum = items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
  const total = order?.total == null ? null : Number(order.total);
  const discount = total != null && itemsSum > total + 0.5 ? itemsSum - total : 0;

  if (err) return <div className={isDrawer ? "py-6" : "mx-auto max-w-6xl p-6"}><ErrorState title={err} onRetry={() => void load()} /></div>;
  if (!order) return <div className={isDrawer ? "py-2" : "mx-auto max-w-6xl p-6"}><LoadingState variant="cards" rows={4} /></div>;

  const pStatus = (order.platform_status as string | null) ?? null;
  const warn = platformStatusWarning(pStatus);
  const due = shipDue({ status: order.status, ship_by_at: (order.ship_by_at as string | null) ?? null, wh_flag: ((order.raw as { shopee?: { fulfillment_flag?: string | null } } | null)?.shopee?.fulfillment_flag) ?? null });
  const carrier = (order.carrier as string | null) ?? null;
  const carrierTh = carrierLabelTh(carrier);   // ชื่อขนส่งภาษาไทย (2026-12-06 ภาคผนวกข้อ 1.3)
  const pExtra = platformStatusExtra(order.status, pStatus);   // สถานะบนร้านที่บอกอะไรเพิ่ม (ไม่ขึ้นซ้ำ · ข้อ 1.6)
  const pay = PAYMENT_STATE_META[paymentState({ status: order.status, platform_status: pStatus, cod_amount: Number(order.cod_amount) || 0 })];
  const printUrl = (kind: string) => `/print/platform-orders?kind=${kind}&ids=${encodeURIComponent(order.id)}`;
  const channel = order.platform_code
    ? <PlatformBadge code={order.platform_code} name={platformWhChannelLabel(((order.raw as { shopee?: { fulfillment_flag?: string | null } } | null)?.shopee?.fulfillment_flag) ?? null) ?? order.platform_name ?? order.platform_code} size="xs" />
    : <span>{manualChannelLabel(raw.channel) || "สร้างเอง"}</span>;
  // ยอดเงินแบบ Zort จากข้อมูลออเดอร์ (Lazada/TikTok ครบ · Shopee ส่วนลด/ค่าธรรมเนียมจริงมาจาก escrow) — lib/platform-order-status orderMoney
  const money = orderMoney(order.platform_code, (order.raw ?? null) as Record<string, unknown> | null, total);
  const isShopee = order.platform_code === "shopee";
  const vatOn = isShopee ? total : money.net ?? total;
  const vatBase = vatOn != null ? vatOn / 1.07 : null;
  // แผงจัดการออเดอร์ (ปุ่มสถานะ/ผู้รับ/ขนส่ง/ใบกำกับ — ชุดเดียวกับแผงข้างเดิม)
  const manage = (
    <div>
      <h2 className="mb-2 text-sm font-semibold text-slate-800">จัดการออเดอร์</h2>
      <OrderDrawer id={order.id} variant="panel" reloadKey={reloadKey} canManage={canManage} onClose={() => router.push("/master/platform-orders")}
        onChanged={refresh} onInvoice={() => setInvoiceOpen(true)} onShip={() => setShipOpen(true)} />
    </div>
  );

  // ประวัติ: เวลาจากออเดอร์ + การพิมพ์ + ประวัติการแก้ (audit)
  const timeline: { at: string; text: string }[] = [
    order.ordered_at ? { at: String(order.ordered_at), text: "สั่งซื้อ" } : null,
    raw.shopee?.pay_time ? { at: new Date(raw.shopee.pay_time * 1000).toISOString(), text: `ชำระเงิน${raw.shopee.payment_method ? ` (${raw.shopee.payment_method})` : ""}` } : null,
    order.docs?.pick ? { at: order.docs.pick, text: "พิมพ์ใบหยิบ" } : null,
    order.docs?.pack ? { at: order.docs.pack, text: "พิมพ์ใบแพ็ก" } : null,
    order.packed_at ? { at: String(order.packed_at), text: `แพ็กเสร็จ${order.packed_by_name ? ` · ${order.packed_by_name}` : ""} (สถานีแพ็ค)` } : null,
    ownLabel && order.docs?.label ? { at: order.docs.label, text: "พิมพ์ใบปะหน้า" } : null,
    ...(order.history ?? []).map((h) => ({ at: h.at, text: `${h.status ? `เปลี่ยนสถานะเป็น ${h.status}` : h.action === "import" ? "ดึงออเดอร์" : h.action === "create" ? "สร้างออเดอร์" : `แก้ไข (${h.action})`}${h.by ? ` · ${h.by}` : ""}` })),
  ].filter((x): x is { at: string; text: string } => !!x).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  return (
    <div className={isDrawer ? "" : "mx-auto max-w-6xl p-4 sm:p-6"}>
      {/* หัว */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {!isDrawer && <Link href="/master/platform-orders" className="mb-1 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"><Icon value="i:arrow-left" />ศูนย์ออเดอร์</Link>}
          <h1 className={`flex flex-wrap items-center gap-2 font-semibold text-slate-900 ${isDrawer ? "text-base" : "text-xl"}`}>
            <span className="font-mono">{orderNo || "ออเดอร์"}</span>
            <button type="button" title="คัดลอกเลขออเดอร์" onClick={() => void navigator.clipboard?.writeText(orderNo).then(() => toast.success("คัดลอกแล้ว"), () => toast.error("คัดลอกไม่ได้"))} className="text-slate-400 hover:text-slate-600"><Icon value="i:copy" /></button>
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <StatusChip s={order.status} packedAt={order.packed_at ? String(order.packed_at) : null} />
            {pExtra && <span className="rounded-full border border-slate-200 px-2 py-0.5 text-slate-600">บนร้าน: {pExtra}</span>}
            {isUrgentCarrier(carrier) && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700" title={carrier ?? undefined}><Icon value="i:bolt" className="mr-0.5" />{carrierTh?.label ?? carrier}</span>}
            {due !== "none" && due !== "later" && <span className={`rounded-full px-2 py-0.5 ${due === "late" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>{SHIP_DUE_LABEL[due]}</span>}
            <span className={`rounded-full px-2 py-0.5 ${PAY_TONE[pay.tone]}`}>{pay.label}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(ownLabel ? (["pick", "pack", "label"] as const) : (["pick", "pack"] as const)).map((k) => (
            <a key={k} href={printUrl(k)} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
              <Icon value={k === "pick" ? "i:list-check" : k === "pack" ? "i:package" : "i:printer"} />{k === "pick" ? "ใบหยิบ" : k === "pack" ? "ใบแพ็ก" : "ใบปะหน้า"}
            </a>
          ))}
        </div>
      </div>
      {warn && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon name="warning" className="mr-1" />{warn}</p>}
      {/* 🔁 สินค้าที่ส่งจริง + สต๊อกของใบนี้ (เปลี่ยนสินค้า) — เจ้าของเลือกแบบ A 2026-12-25 */}
      {!String(order.id).startsWith("demo-") && <OrderSwapCard orderId={order.id} reloadKey={reloadKey} onChanged={refresh} items={items.map((i) => ({ id: i.id, sku_code: i.sku_code ?? null, name: i.name ?? null, qty: Number(i.qty) || 1, image_key: i.image_key ?? null }))} />}
      {/* 💰 กำไรของออเดอร์ (วงกลม + ร้านหัก + ต้นทุน) — เจ้าของเลือก 2026-12-05 · โชว์ทุกที่ที่เปิด drawer/หน้านี้ */}
      {order.platform_code && <div className="mb-4"><OrderProfitSection orderId={order.id} platform={order.platform_code} reloadKey={reloadKey} /></div>}

      {isDrawer && manage}
      <div className={isDrawer ? "mt-4" : "grid grid-cols-1 gap-4 lg:grid-cols-3"}>
        <div className={isDrawer ? "space-y-4" : "space-y-4 lg:col-span-2"}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Box icon="i:file-text" title="ข้อมูล">
              <KV rows={[
                ["รายการ", <span key="n" className="font-mono">{orderNo}</span>],
                ["วันที่สั่ง", formatDateTime(order.ordered_at ?? order.created_at) || "—"],
                ["ช่องทาง", <span key="c" className="flex flex-wrap items-center gap-1.5">{channel}{order.brand_name && <span className="text-xs text-slate-500">{order.brand_name}</span>}</span>],
                ["ชำระเงิน", money.method ? `${money.method}${raw.shopee?.pay_time ? ` · ${formatDateTime(new Date(raw.shopee.pay_time * 1000).toISOString())}` : ""}` : pay.label],
              ]} />
            </Box>
            <Box icon="i:user" title="ลูกค้า">
              <KV rows={[
                // ⚠️ ผู้ซื้อเสี่ยง (2026-12-03 ข้อเสนอ 5): ป้าย/ปุ่ม "เพิ่มผู้ซื้อเสี่ยง" — ของกลาง components/risky-buyer
                ["ชื่อผู้ซื้อ", <span key="b" className="inline-flex flex-wrap items-center gap-1.5">{String(order.customer_name ?? "—")}{order?.id && !String(order.id).startsWith("demo-") && !!order.platform_id && <RiskyBuyerButton orderId={String(order.id)} buyerName={order.customer_name ? String(order.customer_name) : null} />}</span>],
                // ข้อความลูกค้าทุกร้าน (Shopee/TikTok/Lazada/LINE/สร้างเอง — lib/order-buyer-note buyerNoteOf) + ทางลัดไปหน้าเขียนการ์ด
                ["ข้อความถึงร้าน", buyerNoteOf(order?.raw) ? <span key="m" className="text-amber-800">{buyerNoteOf(order?.raw)} {order?.id && !String(order.id).startsWith("demo-") && <Link href={`/order-ops/gift-cards/edit?order=${order.id}`} className="ml-1 whitespace-nowrap text-[12px] text-violet-700 hover:underline"><Icon value="i:gift-card" className="mr-0.5" />เขียนการ์ด</Link>}</span> : "—"],
                ["ใบกำกับภาษี", order.invoice_so_id ? "ออกแล้ว" : order.tax_invoice_request != null ? "ผู้ซื้อขอใบกำกับ" : "—"],
              ]} />
            </Box>
          </div>

          <Box icon="i:package" title={`สินค้า (${items.length})`}>
            {/* ตารางเล็กกลาง (MiniTable) — สเปกช่องทางขาย v2 ล็อกหัวตาราง 2026-12-05: ล็อกคอลัมน์ # + สินค้า ตอนเลื่อนซ้าย-ขวา · ความกว้างคงที่ ไม่ซ้อนกัน */}
            <MiniTable<Item> rows={items} rowKey={(it) => it.id} hideSearch hideToolbar dense stickyHeader stickyCols={2} emptyText="ไม่มีรายการสินค้า"
              columns={[
                { key: "no", header: "#", width: "2rem", cell: (it) => <span className="text-xs text-slate-400">{items.indexOf(it) + 1}</span> },
                { key: "product", header: "สินค้า", width: "minmax(220px, 1fr)", cell: (it) => (
                  <div className="flex gap-2">
                    {it.image_key ? <HoverImage url={r2ImageUrl(it.image_key, 600)} size={40} previewSize={300} rounded="rounded-md" fallback="" />
                      : <span title="สินค้านี้ยังไม่มีรูปในระบบ — เพิ่มรูปที่หน้าสินค้า" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400"><Icon value="i:photo-off" /></span>}
                    <div className="min-w-0 text-xs text-slate-800">
                      <div className="font-mono text-sky-700">{it.sku_code || "—"}{!it.matched_sku_id && !it.matched_parent_sku_id && <span className="ml-1 font-sans text-[10px] text-rose-500">ยังไม่จับคู่สินค้า</span>}</div>
                      <div className="truncate" title={it.name ?? undefined}>{it.name || "—"}</div>
                      {(it.raw?.variant || it.color) && <div className="truncate text-slate-400">{[it.raw?.variant, it.color].filter(Boolean).join(" · ")}</div>}
                    </div>
                  </div>
                ) },
                { key: "qty", header: "จำนวน", align: "right", width: "4rem", cell: (it) => <span className="tabular-nums">{it.qty}</span> },
                { key: "unit", header: "ต่อหน่วย", align: "right", width: "6rem", cell: (it) => <span className="tabular-nums">{THB(it.raw?.original_price ?? it.price)}</span> },
                { key: "disc", header: "ส่วนลด/หน่วย", align: "right", width: "6.5rem", cell: (it) => {
                  const orig = it.raw?.original_price ?? it.price, paid = it.raw?.paid_price ?? it.price;
                  const disc = orig != null && paid != null && Number(orig) - Number(paid) > 0.005 ? Number(orig) - Number(paid) : 0;
                  return <span className="tabular-nums text-slate-500">{disc ? THB(disc) : "—"}</span>;
                } },
                { key: "total", header: "รวม", align: "right", width: "6.5rem", cell: (it) => { const paid = it.raw?.paid_price ?? it.price; return <span className="tabular-nums">{paid != null ? THB(Number(paid) * Number(it.qty)) : "—"}</span>; } },
              ]} />
            <div className="mt-3 flex justify-end">
              <dl className="grid min-w-[240px] grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
                <dt className="text-slate-500">จำนวนทั้งหมด</dt><dd className="text-right tabular-nums">{qtySum}</dd>
                {itemsSum > 0 && <><dt className="text-slate-500">รวมค่าสินค้า</dt><dd className="text-right tabular-nums">{THB(itemsSum)}</dd></>}
                {discount > 0 && <><dt className="text-slate-500">ส่วนลด</dt><dd className="text-right tabular-nums">−{THB(discount)}</dd></>}
                <dt className="rounded-l bg-slate-100 px-2 py-1 font-semibold text-slate-800">มูลค่ารวม (ผู้ซื้อจ่าย)</dt><dd className="rounded-r bg-slate-100 px-2 py-1 text-right text-base font-semibold tabular-nums">{THB(total)}</dd>
              </dl>
            </div>
          </Box>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Box icon="i:truck" title="การจัดส่ง">
              <KV rows={[
                ["ต้องส่งภายใน", order.ship_by_at ? formatDateTime(order.ship_by_at) : "—"],
                ["ขนส่ง", carrierTh ? <span key="cr" title={carrier ?? undefined} className={carrierTh.instant ? "font-medium text-rose-700" : ""}>{carrierTh.instant && <Icon value="i:bolt" className="mr-0.5" />}{carrierTh.label}</span> : "—"],
                ...(money.delivery ? [["ตัวเลือกจัดส่ง", carrierLabelTh(money.delivery)?.label ?? money.delivery] as [string, string]] : []),
                ["Tracking No.", order.tracking_no ? <span key="t" className="font-mono">{String(order.tracking_no)}</span> : "—"],
                ["เลขพัสดุร้าน", raw.shopee?.packages?.[0]?.package_number ?? (order.package_no ? String(order.package_no) : "—")],
                ["แพ็กเสร็จ", order.packed_at ? `${formatDateTime(order.packed_at)}${order.packed_by_name ? ` · ${order.packed_by_name}` : ""}` : "—"],
                ["เก็บปลายทาง", Number(order.cod_amount) > 0 ? `฿${THB(Number(order.cod_amount))}` : "—"],
              ]} />
            </Box>
            <Box icon="i:coin" title="การชำระเงิน" right={income.data?.at ? <button type="button" onClick={() => void loadIncome(true)} className="text-xs text-sky-700 hover:underline" title={`ดึงล่าสุด ${formatDateTime(income.data.at)}`}>{income.loading ? "กำลังดึง…" : "ดึงใหม่"}</button> : null}>
              {!isShopee && money.original != null ? (
                <div className="space-y-2">
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-slate-500">ราคาสินค้า (ก่อนส่วนลด)</dt><dd className="text-right tabular-nums">{THB(money.original)}</dd>
                    {!!money.seller_discount && <><dt className="text-slate-500">ส่วนลดจากร้าน</dt><dd className="text-right tabular-nums text-rose-600">−{THB(money.seller_discount)}</dd></>}
                    {!!money.platform_discount && <><dt className="text-slate-500">ส่วนลดจากแพลตฟอร์ม (แพลตฟอร์มออกให้)</dt><dd className="text-right tabular-nums">{THB(money.platform_discount)}</dd></>}
                    {!!money.shipping && <><dt className="text-slate-500">ค่าส่งที่ผู้ซื้อจ่าย</dt><dd className="text-right tabular-nums">{THB(money.shipping)}</dd></>}
                    <dt className="text-slate-500">ผู้ซื้อจ่าย</dt><dd className="text-right tabular-nums">{THB(money.buyer_paid)}</dd>
                    <dt className="font-semibold text-slate-800">มูลค่าสุทธิของร้าน</dt><dd className="text-right font-semibold tabular-nums text-emerald-700">{THB(money.net)}</dd>
                  </dl>
                  {order.platform_code === "lazada" && (
                    income.loading && !income.data ? <p className="text-xs text-slate-400">กำลังดึงค่าธรรมเนียมจาก Lazada…</p>
                    : income.data && income.data.lines.length ? (
                      <div className="border-t border-slate-100 pt-2">
                        <p className="mb-1 text-xs font-medium text-slate-600">รายการเงินจาก Lazada {income.data.paid ? <span className="ml-1 rounded bg-emerald-50 px-1.5 text-[10px] text-emerald-700">โอนเข้าบัญชีแล้ว</span> : <span className="ml-1 rounded bg-amber-50 px-1.5 text-[10px] text-amber-800">รอรอบโอน</span>}</p>
                        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                          {income.data.lines.map((l) => <div key={l.key} className="contents"><dt className="text-slate-500" title={l.key}>{l.label}</dt><dd className={`text-right tabular-nums ${l.amount < 0 ? "text-rose-600" : ""}`}>{l.amount < 0 ? "−" : ""}{THB(Math.abs(l.amount))}</dd></div>)}
                          {income.data.escrow != null && <><dt className="font-semibold text-slate-800">เงินเข้าร้าน (หลังหักค่าธรรมเนียม)</dt><dd className="text-right font-semibold tabular-nums text-emerald-700">{THB(income.data.escrow)}</dd></>}
                        </dl>
                      </div>
                    ) : null
                  )}
                  {order.platform_code === "lazada" && income.reason && <p className="text-xs text-slate-500">{income.reason}</p>}
                  {order.platform_code === "lazada" && income.error && <p className="text-xs text-amber-700">ดึงค่าธรรมเนียมจาก Lazada ไม่ได้: {income.error}</p>}
                  <p className="text-[11px] text-slate-400">{order.platform_code === "tiktok" ? "ค่าธรรมเนียม TikTok ยังดึงไม่ได้ — ต้องเปิดสิทธิ์การเงิน (Finance) ในแอป TikTok แล้วต่อร้านใหม่ · " : ""}มูลค่าสุทธิของร้าน = ก่อนหักค่าธรรมเนียม</p>
                  {vatBase != null && (
                    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                      <dt>มูลค่าก่อนภาษี</dt><dd className="text-right tabular-nums">{THB(vatBase)}</dd>
                      <dt>ภาษีมูลค่าเพิ่ม (7%)</dt><dd className="text-right tabular-nums">{THB((vatOn ?? 0) - vatBase)}</dd>
                    </dl>
                  )}
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${PAY_TONE[pay.tone]}`}>{pay.label}</span>
                </div>
              ) : income.loading && !income.data ? <p className="text-xs text-slate-400">กำลังดึงรายได้จากร้าน…</p> : (
                <div className="space-y-2">
                  {income.data && (
                    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                      {income.data.buyer_paid != null && <><dt className="text-slate-500">ผู้ซื้อจ่าย</dt><dd className="text-right tabular-nums">{THB(income.data.buyer_paid)}</dd></>}
                      {income.data.lines.map((l) => <div key={l.key} className="contents"><dt className="text-slate-500">{l.label}</dt><dd className={`text-right tabular-nums ${l.amount < 0 ? "text-rose-600" : ""}`}>{l.amount < 0 ? "−" : ""}{THB(Math.abs(l.amount))}</dd></div>)}
                      {income.data.escrow != null && <><dt className="font-semibold text-slate-800">รายได้จากร้าน (เงินเข้า)</dt><dd className="text-right font-semibold tabular-nums text-emerald-700">{THB(income.data.escrow)}</dd></>}
                    </dl>
                  )}
                  {income.reason && <p className="text-xs text-slate-500">{income.reason}</p>}
                  {income.error && <p className="text-xs text-amber-700">ดึงรายได้จากร้านไม่ได้: {income.error}</p>}
                  {vatBase != null && (
                    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                      <dt>มูลค่าก่อนภาษี</dt><dd className="text-right tabular-nums">{THB(vatBase)}</dd>
                      <dt>ภาษีมูลค่าเพิ่ม (7%)</dt><dd className="text-right tabular-nums">{THB((vatOn ?? 0) - vatBase)}</dd>
                    </dl>
                  )}
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${PAY_TONE[pay.tone]}`}>{pay.label}</span>
                </div>
              )}
            </Box>
          </div>

          <Box icon="i:history" title="ประวัติ">
            {timeline.length ? (
              <ol className="space-y-1.5 text-sm">
                {timeline.map((t, i) => <li key={i} className="flex gap-3"><span className="w-32 shrink-0 text-xs text-slate-400">{formatDateTime(t.at)}</span><span className="text-slate-700">{t.text}</span></li>)}
              </ol>
            ) : <p className="text-xs text-slate-400">ยังไม่มีประวัติ</p>}
          </Box>
        </div>

        {!isDrawer && <div className="lg:sticky lg:top-4 lg:self-start">{manage}</div>}
      </div>

      {invoiceOpen && <InvoiceModal orderId={order.id} canManage={canManage} onClose={() => setInvoiceOpen(false)} onIssued={refresh} />}
      {shipOpen && <ShipModal ids={[order.id]} onClose={() => setShipOpen(false)} onBooked={() => { setShipOpen(false); refresh(); }} onOpenSettings={() => { setShipOpen(false); router.push("/master/platform-orders"); }} />}
    </div>
  );
}
