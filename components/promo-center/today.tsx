"use client";

/**
 * ศูนย์โปรโมชัน — ส่วน "ต้องดูวันนี้" (การ์ดภาษาง่าย กดแล้วไปจัดการได้) + ลิ้นชัก "ขายขาดทุน" + แผง "สถานะการดึง"
 * เจ้าของเลือก 2026-12-05 (สเปก 4.2 ข้อ 1, 7, 8 · 4.3 การ์ดขายขาดทุน · 4.4 ครอบคลุมร้าน)
 * ของกลาง: Drawer · DataTable · Icon
 */
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Drawer } from "@/components/modal";
import { DataTable } from "@/components/data-table";
import { Icon } from "@/components/icon";
import { EmptyState } from "@/components/state-views";
import { PLATFORM_CAPS, PROMO_PLATFORMS, PROMO_PLATFORM_LABEL, type PromoPlatform } from "@/lib/promo-center";
import type { CenterPromo, KeyHealth, LossItem, PromoSyncState } from "@/lib/promo-center-server";
import { ShopBadge, fmtDT, money } from "./parts";

export type TodayCard = { id: string; tone: "danger" | "warn"; icon: string; title: string; hint: string; cta: string; onClick: () => void };
const CARD_CLS = { danger: "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100", warn: "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100" };

export function TodayCards({ cards }: { cards: TodayCard[] }) {
  return (
    <section aria-label="ต้องดูวันนี้" className="space-y-1.5">
      <h2 className="text-sm font-medium text-slate-700">ต้องดูวันนี้</h2>
      {cards.length ? (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {cards.map((c) => (
            <button key={c.id} type="button" onClick={c.onClick} className={`rounded-xl border p-3 text-left transition-colors ${CARD_CLS[c.tone]}`}>
              <div className="flex items-start gap-1.5 text-sm font-medium"><Icon name={c.icon} className="mt-0.5 shrink-0" /> <span>{c.title}</span></div>
              <div className="mt-0.5 line-clamp-2 text-xs opacity-80">{c.hint}</div>
              <div className="mt-1 text-xs font-medium">{c.cta} ›</div>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><Icon name="circle-check" /> วันนี้ไม่มีเรื่องต้องดู — ไม่มีโปรขาดทุน ไม่มีโปรใกล้หมด ทุกร้านดึงได้ปกติ</div>
      )}
    </section>
  );
}

/** ลิ้นชัก "ขายขาดทุน" — สินค้าที่ราคาโปรต่ำกว่าทุน (กดแถว = เปิดโปรนั้น) */
export function LossDrawer({ open, items, promoByKey, nameOf, onClose, onOpenPromo }: {
  open: boolean; items: LossItem[]; promoByKey: Map<string, CenterPromo>; nameOf: (p: CenterPromo) => string;
  onClose: () => void; onOpenPromo: (p: CenterPromo) => void;
}) {
  type Row = LossItem & { promo: CenterPromo | null };
  const rows = useMemo<Row[]>(() => items.map((i) => ({ ...i, promo: promoByKey.get(i.promo_key) ?? null })).filter((r) => r.promo && ["ongoing", "upcoming"].includes(r.promo.phase)), [items, promoByKey]);
  const cols = useMemo<ColumnDef<Row>[]>(() => [
    { id: "promo", header: "โปร", accessorFn: (r) => (r.promo ? nameOf(r.promo) : r.promo_key), cell: ({ row: { original: r } }) => r.promo ? (
      <div className="min-w-[120px]"><ShopBadge platform={r.promo.platform} brand={r.promo.brand_name} /><div className="mt-0.5 text-sm">{nameOf(r.promo)}</div></div>
    ) : r.promo_key },
    { id: "product", header: "สินค้า", accessorFn: (r) => `${r.listing_title ?? ""} ${r.variant_label ?? ""} ${r.sku_code ?? ""}`, cell: ({ row: { original: r } }) => (
      <div className="min-w-[160px]"><div className="line-clamp-1">{r.listing_title ?? "—"}</div><div className="text-xs text-slate-500">{[r.variant_label, r.sku_code].filter(Boolean).join(" · ") || "—"}</div></div>
    ) },
    { id: "orig", header: "ราคาปกติ", accessorFn: (r) => r.original_price ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums text-slate-500">{money(r.original_price)}</span> },
    { id: "price", header: "ราคาโปร", accessorFn: (r) => r.price, cell: ({ row: { original: r } }) => <span className="tabular-nums font-medium">{money(r.price)}</span> },
    { id: "cost", header: "ทุน/ชิ้น", accessorFn: (r) => r.unit_cost, cell: ({ row: { original: r } }) => <span className="tabular-nums">{money(r.unit_cost)}</span> },
    { id: "loss", header: "ขาดทุน/ชิ้น", accessorFn: (r) => r.loss, cell: ({ row: { original: r } }) => <span className="tabular-nums font-medium text-rose-700">-{money(r.loss)}</span> },
  ], [nameOf]);
  if (!open) return null;
  return (
    <Drawer open onClose={onClose} title="ขายขาดทุน" description="สินค้าที่ราคาโปรต่ำกว่าทุน · ยังไม่หักค่าธรรมเนียมร้าน (ขาดทุนจริงมากกว่านี้)" size="lg" storageKey="promo-center-loss">
      {rows.length ? (
        <>
          <DataTable<Row> stickyMode="page" tableId="promo-center-loss" data={rows} columns={cols} pageSize={25} onRowClick={(r) => r.promo && onOpenPromo(r.promo)}
            searchableKeys={["listing_title", "variant_label", "sku_code"]} searchPlaceholder="ค้นชื่อ / รหัส…" exportFilename="promo-loss-items" emptyMessage="ไม่มีรายการ"
            cardConfig={{ primary: "product", badges: ["loss"], lines: ["promo", "price", "cost"] }} />
          <p className="mt-2 text-xs text-slate-500">กดแถวเพื่อเปิดโปรนั้น → ปรับราคา/ปิดโปรได้ที่ “เปิดใน Seller Center” · ทุน = ตัวเดียวกับหน้ากำไร-ขาดทุน</p>
        </>
      ) : <EmptyState title="ไม่มีสินค้าขายขาดทุนในโปรที่ยังไม่จบ" hint="ระบบเทียบราคาโปรกับทุนทุกครั้งที่ดึงโปร" />}
    </Drawer>
  );
}

/** สถานะการดึง — ร้านไหนดึงได้/ติดอะไร/ต้องทำอะไรต่อ (สเปก 4.2 ข้อ 8 · 4.4) */
export function SyncPanel({ sync, keys }: { sync: PromoSyncState | null; keys: KeyHealth[] }) {
  const byPlatform = (pf: PromoPlatform) => (sync?.results ?? []).filter((r) => r.platform === pf);
  const keyOf = (pf: string, brand: string) => keys.find((k) => k.platform === pf && k.brand_id === brand);
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="text-xs text-slate-600">ดึงล่าสุด {sync ? fmtDT(sync.at) : "ยังไม่เคยดึง"} · ดึงอัตโนมัติทุกเช้า 08:50 และเมื่อเปิดหน้านี้ถ้าข้อมูลเก่ากว่า 1 ชม.</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {PROMO_PLATFORMS.map((pf) => {
          const res = byPlatform(pf); const cap = PLATFORM_CAPS[pf];
          return (
            <div key={pf} className="rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="mb-1 font-medium">{PROMO_PLATFORM_LABEL[pf]}</div>
              {pf === "line_shopping" ? <div className="text-xs text-slate-500">เร็ว ๆ นี้ — LINE ไม่มีช่องทางดึงโปร (ส่วนลดทันทีรายสินค้าใช้หน้าราคาเดิม)</div>
                : !res.length ? <div className="text-xs text-slate-500">{pf === "tiktok" ? "เร็ว ๆ นี้ — " : ""}ยังไม่มีร้านที่เชื่อมไว้{sync ? "" : " · ยังไม่เคยดึง"}</div>
                : res.map((r) => {
                  const k = keyOf(r.platform, r.brand_id);
                  const ok = r.ok && !r.errors?.length;
                  return (
                    <div key={`${r.platform}|${r.brand_id}`} className="mb-1.5 text-xs">
                      <div className={ok ? "text-emerald-700" : "text-amber-800"}>
                        <Icon name={ok ? "circle-check" : "warning"} /> {r.brand_name ?? "—"}: {r.ok ? (r.saved ? `ได้ ${r.saved} โปร${r.items ? ` · สินค้า ${r.items} ตัวเลือก` : ""}` : "ไม่มีโปรในร้านนี้") : "ดึงไม่ได้"}
                      </div>
                      {(r.errors ?? []).slice(0, 3).map((e, i) => <div key={i} className="text-slate-600">• {e}</div>)}
                      {k && <div className={k.state === "expired" ? "text-rose-700" : "text-amber-800"}>• กุญแจเชื่อมร้าน{k.state === "expired" ? "หมดอายุแล้ว" : ` เหลือ ${k.days_left} วัน`} → <a href="/admin/platform-accounts" className="underline">เชื่อมต่อใหม่</a></div>}
                      {!r.ok && r.need_scope && <div className="text-slate-600">• ทำต่อ: เปิดสิทธิ์ในแอปร้าน แล้วเชื่อมต่อใหม่ที่ <a href="/admin/platform-accounts" className="underline">บัญชีแพลตฟอร์ม</a></div>}
                    </div>
                  );
                })}
              <div className="mt-1 border-t border-slate-100 pt-1 text-[11px] text-slate-500">อ่านได้: {cap.read} · {cap.limit}</div>
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-slate-500">เว็บไซต์: เร็ว ๆ นี้ (ยังไม่ทำรอบนี้)</div>
    </div>
  );
}
