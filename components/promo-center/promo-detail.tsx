"use client";

/**
 * ลิ้นชักรายละเอียดโปร 1 ตัว (ศูนย์โปรโมชันทุกร้าน) — ข้อมูลโปร + เตือน + สินค้าในโปร (ราคาโปร · ทุน · ทับกับโปรไหน)
 *   ปุ่ม "ทำชุดปกให้โปรนี้" (ข้อ 2) = สร้างชุดเปลี่ยนปกโปร (ร่าง) ใช้ชื่อ/เวลา/ร้านของโปรนี้ → เปิดหน้าเปลี่ยนปกโปรให้เลือกรุ่นต่อ · ย้อนกลับได้ (ลงถังขยะ)
 *   ⚠️ อ่านอย่างเดียว — ไม่แก้/ปิดโปรบนร้าน (รอบ 2)
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Drawer } from "@/components/modal";
import { DataTable } from "@/components/data-table";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { PHASE_META, PROMO_KIND_META, PROMO_PLATFORM_LABEL, PRICE_KINDS, coverNoteOf, type CostFlag, type PromoPlatform } from "@/lib/promo-center";
import { createCampaign, deleteCampaign, patchCampaign } from "@/components/promo-covers/api";
import type { CenterPromo } from "@/lib/promo-center-server";
import { PhaseBadge, KindBadge, fmtDT, money } from "./parts";

type Item = {
  key: string; item_id: string; model_id: string; listing_title: string | null; variant_label: string | null; sku_code: string | null; parent_code: string | null;
  image: string | null; original_price: number | null; price: number | null; unit_cost: number | null; flag: CostFlag; discount_pct: number | null; promo_stock: number | null;
  status: string | null; overlap_with: string[];
};
type Resp = { items: Item[]; with_cost: boolean; promo: { items_synced_at: string | null } };

const FLAG_META: Record<CostFlag, { label: string; cls: string }> = {
  below_cost: { label: "ต่ำกว่าทุน", cls: "bg-rose-100 text-rose-700" },
  thin: { label: "กำไรบาง (<15%)", cls: "bg-amber-100 text-amber-800" },
  ok: { label: "ปกติ", cls: "bg-emerald-50 text-emerald-700" },
  no_cost: { label: "ยังไม่มีทุน", cls: "bg-slate-100 text-slate-500" },
  no_price: { label: "ไม่รู้ราคาโปร", cls: "bg-slate-100 text-slate-500" },
};

export function PromoDetailDrawer({ promo, onClose, onCoverMade }: { promo: CenterPromo | null; onClose: () => void; onCoverMade: () => void }) {
  const toast = useToast();
  const canCover = usePermission("products.platforms.publish");
  const [d, setD] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const priceKind = promo ? PRICE_KINDS.has(promo.kind) : false;

  useEffect(() => {
    setD(null); setErr(null);
    if (!promo || !priceKind) return;
    let alive = true;
    apiFetch(`/api/promotions/items?key=${encodeURIComponent(promo.key)}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ"); if (alive) setD(j as Resp); })
      .catch((e) => { if (alive) setErr((e as Error).message); });
    return () => { alive = false; };
  }, [promo, priceKind]);

  const cols = useMemo<ColumnDef<Item>[]>(() => {
    const c: ColumnDef<Item>[] = [
      { id: "product", header: "สินค้า", accessorFn: (r) => `${r.listing_title ?? ""} ${r.variant_label ?? ""} ${r.sku_code ?? ""}`, cell: ({ row: { original: r } }) => (
        <div className="min-w-[180px]">
          <div className="line-clamp-1 text-slate-800">{r.listing_title ?? `สินค้า #${r.item_id}`}</div>
          <div className="text-xs text-slate-500">{[r.variant_label, r.sku_code].filter(Boolean).join(" · ") || "—"}</div>
          {r.overlap_with.length > 0 && <div className="mt-0.5 text-xs text-amber-700">ทับกับ: {r.overlap_with.join(", ")}</div>}
        </div>
      ) },
      { id: "orig", header: "ราคาตั้ง", accessorFn: (r) => r.original_price ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums text-slate-500">{money(r.original_price)}</span> },
      { id: "price", header: "ราคาโปร", accessorFn: (r) => r.price ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums font-medium">{money(r.price)}{r.discount_pct != null && <span className="ml-1 text-xs text-slate-500">(-{Math.round(r.discount_pct)}%)</span>}</span> },
    ];
    if (d?.with_cost) {
      c.push({ id: "cost", header: "ทุน/ชิ้น", accessorFn: (r) => r.unit_cost ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums">{money(r.unit_cost)}</span> });
      c.push({ id: "flag", header: "เทียบทุน", accessorFn: (r) => r.flag, cell: ({ row: { original: r } }) => <span className={`rounded px-1.5 py-0.5 text-xs ${FLAG_META[r.flag].cls}`}>{FLAG_META[r.flag].label}</span> });
    }
    return c;
  }, [d?.with_cost]);

  if (!promo) return null;
  const meta = PROMO_KIND_META[promo.kind];
  const makeCover = async () => {
    setMaking(true);
    try {
      const c = await createCampaign({ name: `ปก: ${promo.title}`.slice(0, 120), starts_at: promo.start_at, ends_at: promo.end_at, platforms: [promo.platform] });
      await patchCampaign(c.id, { note: `ทำจากศูนย์โปรโมชัน ${coverNoteOf(promo)}` });
      onCoverMade();
      toast.undo("สร้างชุดปกโปรแล้ว (ร่าง) — ไปเลือกรุ่น + ใส่ปกต่อ", async () => { await deleteCampaign(c.id); onCoverMade(); }, { ms: 8000 });
      window.open(`/master/promo-covers?id=${c.id}`, "_blank", "noopener");
    } catch (e) { toast.error((e as Error).message); }
    finally { setMaking(false); }
  };
  const usage = promo.usage_quantity ? `${promo.current_usage ?? 0} / ${promo.usage_quantity}` : null;

  return (
    <Drawer open onClose={onClose} title={promo.title} description={`${PROMO_PLATFORM_LABEL[promo.platform as PromoPlatform] ?? promo.platform}${promo.brand_name ? ` · ${promo.brand_name}` : ""} · ${meta.label}`} size="lg" storageKey="promo-center-detail">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><KindBadge kind={promo.kind} /><PhaseBadge phase={promo.phase} />
          {promo.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{promo.code}</span>}
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">เริ่ม</dt><dd>{fmtDT(promo.start_at)}</dd></div>
          <div><dt className="text-xs text-slate-500">จบ</dt><dd>{fmtDT(promo.end_at)}</dd></div>
          {promo.detail && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">เงื่อนไข</dt><dd>{promo.detail}</dd></div>}
          {usage && <div><dt className="text-xs text-slate-500">ใช้ไปแล้ว / สิทธิ์ทั้งหมด</dt><dd className="tabular-nums">{usage}</dd></div>}
          {promo.item_count != null && <div><dt className="text-xs text-slate-500">จำนวนสินค้าในโปร</dt><dd>{promo.item_count}</dd></div>}
          <div><dt className="text-xs text-slate-500">สถานะจากร้าน</dt><dd>{promo.status ?? "—"} <span className="text-xs text-slate-400">({PHASE_META[promo.phase].label})</span></dd></div>
          <div><dt className="text-xs text-slate-500">ดึงข้อมูลล่าสุด</dt><dd>{fmtDT(promo.updated_at)}</dd></div>
        </dl>

        {(promo.overlap || (promo.cost && promo.cost.below > 0)) && (
          <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {promo.overlap && <div className="flex gap-1.5"><Icon name="warning" className="mt-0.5 shrink-0" /> สินค้า {promo.overlap.items} ตัวเลือก อยู่ในโปรตั้งราคาอื่นช่วงเวลาเดียวกันด้วย ({promo.overlap.with.length} โปร) — ร้านจะใช้ราคาตามกติกาของร้าน ตรวจว่าตั้งใจไหม</div>}
            {promo.cost && promo.cost.below > 0 && <div className="flex gap-1.5 text-rose-800"><Icon name="warning" className="mt-0.5 shrink-0" /> ราคาโปรต่ำกว่าทุน {promo.cost.below} ตัวเลือก (ยังไม่หักค่าธรรมเนียมร้าน)</div>}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {promo.cover_ids.length > 0
            ? promo.cover_ids.map((id, i) => <a key={id} href={`/master/promo-covers?id=${id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"><Icon name="image" /> เปิดชุดปกของโปรนี้{promo.cover_ids.length > 1 ? ` (${i + 1})` : ""}</a>)
            : canCover && promo.phase !== "ended" && promo.phase !== "off" && (
              <button type="button" disabled={making} onClick={() => void makeCover()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">
                <Icon name="image" /> {making ? "กำลังสร้าง…" : "ทำชุดปกให้โปรนี้"}
              </button>
            )}
        </div>

        {priceKind ? (
          <section>
            <h3 className="mb-2 text-sm font-medium text-slate-700">สินค้าในโปร</h3>
            {err ? <ErrorState title="โหลดสินค้าในโปรไม่สำเร็จ" hint={err} />
              : !d ? <LoadingState label="กำลังโหลดสินค้าในโปร…" />
              : d.items.length ? (
                <DataTable<Item> tableId="promo-center-items" data={d.items} columns={cols} pageSize={25} searchableKeys={["listing_title", "variant_label", "sku_code"]}
                  searchPlaceholder="ค้นชื่อ / รหัส…" exportFilename={`promo-${promo.promo_id}`} emptyMessage="ไม่มีสินค้า" />
              ) : <EmptyState title="ยังไม่มีรายการสินค้าของโปรนี้" hint={promo.phase === "ended" ? "เก็บสินค้าเฉพาะโปรที่ยังไม่จบ" : "กด “ดึงโปรตอนนี้” ด้านบนเพื่อดึงสินค้าในโปร"} />}
            {d && !d.with_cost && <p className="mt-2 text-xs text-slate-500">ต้นทุนแสดงเฉพาะผู้มีสิทธิ์ดูต้นทุน</p>}
          </section>
        ) : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">โปรชนิดนี้ไม่ได้ตั้งราคารายสินค้า (ลดตามยอดซื้อ/จำนวนชิ้น) — ดูเงื่อนไขด้านบน</p>}
      </div>
    </Drawer>
  );
}
