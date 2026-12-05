"use client";

/**
 * ลิ้นชักรายละเอียดโปร 1 ตัว (ศูนย์โปรโมชันทุกร้าน)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปก 4.2–4.4 ข้อ 1,2,3,4,8):
 *   ชื่อเรียกเอง (แก้ได้ · ลบ = กลับไปใช้ชื่อบนร้าน · ย้อนกลับได้ · ลงประวัติ) · ผลลัพธ์ (ออเดอร์/ชิ้น/ยอด/กำไรขั้นต้น เทียบช่วงก่อนโปร + รายวัน + ขายดี + "คุ้มไหม")
 *   · สินค้าในโปร (ราคาโปร · ทุน · ขายขาดทุน · โปรซ้อน) · ปุ่ม "ทำปกโปร" = ลิงก์ไปหน้าเปลี่ยนปกโปร · "เปิดใน Seller Center"
 * ของกลาง: Drawer · DataTable · CountUp · useBackClose (ปุ่มย้อนกลับของเครื่อง = ปิดลิ้นชัก) · useToast (ย้อนกลับชื่อ)
 * ⚠️ ไม่แก้/ปิดโปรบนร้าน (ปุ่มสร้าง/แก้โปร = รอบถัดไป)
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Drawer } from "@/components/modal";
import { DataTable } from "@/components/data-table";
import { Icon } from "@/components/icon";
import { CountUp } from "@/components/count-up";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useBackClose } from "@/lib/use-back-close";
import { apiFetch } from "@/lib/api";
import { ALIAS_MAX, PHASE_META, PROMO_KIND_META, PROMO_PLATFORM_LABEL, PRICE_KINDS, RESULT_MAX_DAYS, SELLER_CENTER_PROMO_URL, pctChange, type CostFlag, type PromoPlatform } from "@/lib/promo-center";
import type { CenterPromo, PromoResult } from "@/lib/promo-center-server";
import { ChangeTag, HelpTip, KindBadge, PhaseBadge, ShopBadge, baht0, fmtDT, leftLabel, money } from "./parts";

type Item = {
  key: string; item_id: string; model_id: string; listing_title: string | null; variant_label: string | null; sku_code: string | null; parent_code: string | null;
  image: string | null; original_price: number | null; price: number | null; unit_cost: number | null; flag: CostFlag; discount_pct: number | null; promo_stock: number | null;
  status: string | null; overlap_with: string[];
};
type Resp = { items: Item[]; with_cost: boolean; promo: { items_synced_at: string | null } };

const FLAG_META: Record<CostFlag, { label: string; cls: string }> = {
  below_cost: { label: "ขายขาดทุน", cls: "bg-rose-100 text-rose-700" },
  thin: { label: "กำไรบาง (<15%)", cls: "bg-amber-100 text-amber-800" },
  ok: { label: "ปกติ", cls: "bg-emerald-50 text-emerald-700" },
  no_cost: { label: "ยังไม่มีทุน", cls: "bg-slate-100 text-slate-500" },
  no_price: { label: "ไม่รู้ราคาโปร", cls: "bg-slate-100 text-slate-500" },
};
const VERDICT_CLS = { good: "border-emerald-200 bg-emerald-50 text-emerald-800", warn: "border-amber-200 bg-amber-50 text-amber-900", bad: "border-rose-200 bg-rose-50 text-rose-800", muted: "border-slate-200 bg-slate-50 text-slate-600" };

export function PromoDetailDrawer({ promo, alias, onAliasSaved, onClose }: {
  promo: CenterPromo | null;
  alias: string | null;
  /** บันทึกชื่อเรียกแล้ว → หน้าแม่อัปเดตรายการชื่อทั้งหมด */
  onAliasSaved: (aliases: Record<string, string>) => void;
  onClose: () => void;
}) {
  useBackClose(!!promo, onClose, "promo");
  if (!promo) return null;
  return <DetailBody key={promo.key} promo={promo} alias={alias} onAliasSaved={onAliasSaved} onClose={onClose} />;
}

function DetailBody({ promo, alias, onAliasSaved, onClose }: { promo: CenterPromo; alias: string | null; onAliasSaved: (a: Record<string, string>) => void; onClose: () => void }) {
  const priceKind = PRICE_KINDS.has(promo.kind);
  const [d, setD] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<PromoResult | null>(null);
  const [resErr, setResErr] = useState<string | null>(null);

  useEffect(() => {
    if (!priceKind) return;
    let alive = true;
    apiFetch(`/api/promotions/items?key=${encodeURIComponent(promo.key)}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ"); if (alive) setD(j as Resp); })
      .catch((e) => { if (alive) setErr((e as Error).message); });
    apiFetch(`/api/promotions/results?detail=1&keys=${encodeURIComponent(promo.key)}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "คำนวณไม่สำเร็จ"); if (alive) setRes((j.results ?? {})[promo.key] ?? null); })
      .catch((e) => { if (alive) setResErr((e as Error).message); });
    return () => { alive = false; };
  }, [promo.key, priceKind]);

  const cols = useMemo<ColumnDef<Item>[]>(() => {
    const c: ColumnDef<Item>[] = [
      { id: "product", header: "สินค้า", accessorFn: (r) => `${r.listing_title ?? ""} ${r.variant_label ?? ""} ${r.sku_code ?? ""}`, cell: ({ row: { original: r } }) => (
        <div className="min-w-[180px]">
          <div className="line-clamp-1 text-slate-800">{r.listing_title ?? `สินค้า #${r.item_id}`}</div>
          <div className="text-xs text-slate-500">{[r.variant_label, r.sku_code].filter(Boolean).join(" · ") || "—"}</div>
          {r.overlap_with.length > 0 && <div className="mt-0.5 text-xs text-amber-700">ซ้อนกับโปร: {r.overlap_with.join(", ")}</div>}
        </div>
      ) },
      { id: "orig", header: "ราคาปกติ", accessorFn: (r) => r.original_price ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums text-slate-500">{money(r.original_price)}</span> },
      { id: "price", header: "ราคาโปร", accessorFn: (r) => r.price ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums font-medium">{money(r.price)}{r.discount_pct != null && <span className="ml-1 text-xs text-slate-500">(-{Math.round(r.discount_pct)}%)</span>}</span> },
    ];
    if (d?.with_cost) {
      c.push({ id: "cost", header: "ทุน/ชิ้น", accessorFn: (r) => r.unit_cost ?? -1, cell: ({ row: { original: r } }) => <span className="tabular-nums">{money(r.unit_cost)}</span> });
      c.push({ id: "per", header: "กำไร/ชิ้น", accessorFn: (r) => (r.price != null && r.unit_cost != null ? r.price - r.unit_cost : -1e9), cell: ({ row: { original: r } }) => r.price != null && r.unit_cost != null
        ? <span className={`tabular-nums ${r.price < r.unit_cost ? "text-rose-700" : "text-slate-700"}`}>{money(Math.round((r.price - r.unit_cost) * 100) / 100)}</span> : <span className="text-slate-300">—</span> });
      c.push({ id: "flag", header: "เทียบทุน", accessorFn: (r) => r.flag, cell: ({ row: { original: r } }) => <span className={`rounded px-1.5 py-0.5 text-xs ${FLAG_META[r.flag].cls}`}>{FLAG_META[r.flag].label}</span> });
    }
    return c;
  }, [d?.with_cost]);

  const meta = PROMO_KIND_META[promo.kind];
  const usage = promo.usage_quantity ? { used: promo.current_usage, total: promo.usage_quantity } : null;
  const left = leftLabel(promo);
  const seller = SELLER_CENTER_PROMO_URL[promo.platform as PromoPlatform];

  return (
    <Drawer open onClose={onClose} title={alias || promo.title} description={`${PROMO_PLATFORM_LABEL[promo.platform as PromoPlatform] ?? promo.platform}${promo.brand_name ? ` · ${promo.brand_name}` : ""} · ${meta.label}`} size="lg" storageKey="promo-center-detail">
      <div className="space-y-4">
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-sm text-slate-600 hover:bg-slate-50">
          <Icon name="back" /> กลับ
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <ShopBadge platform={promo.platform} brand={promo.brand_name} /><KindBadge kind={promo.kind} /><PhaseBadge phase={promo.phase} />
          {promo.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{promo.code}</span>}
          <span className={`text-xs ${left.tone === "warn" ? "text-amber-700" : "text-slate-500"}`}>{left.text}</span>
        </div>

        <AliasEditor promo={promo} alias={alias} onSaved={onAliasSaved} />

        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">เริ่ม</dt><dd>{fmtDT(promo.start_at)}</dd></div>
          <div><dt className="text-xs text-slate-500">จบ</dt><dd>{fmtDT(promo.end_at)}</dd></div>
          {promo.detail && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">เงื่อนไข</dt><dd>{promo.detail}</dd></div>}
          {promo.item_count != null && <div><dt className="text-xs text-slate-500">จำนวนสินค้าในโปร</dt><dd>{promo.item_count}</dd></div>}
          <div><dt className="text-xs text-slate-500">สถานะจากร้าน</dt><dd>{promo.status ?? "—"} <span className="text-xs text-slate-400">({PHASE_META[promo.phase].label})</span></dd></div>
          <div><dt className="text-xs text-slate-500">ดึงข้อมูลล่าสุด</dt><dd>{fmtDT(promo.updated_at)}</dd></div>
        </dl>

        {(promo.overlap || (promo.cost && promo.cost.below > 0)) && (
          <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {promo.overlap && <div className="flex gap-1.5"><Icon name="warning" className="mt-0.5 shrink-0" /> <span>โปรซ้อนกันกับสินค้าเดียวกัน: สินค้า {promo.overlap.items} ตัวเลือก อยู่ในโปรตั้งราคาอื่นช่วงเวลาเดียวกันด้วย ({promo.overlap.with.length} โปร) — ร้านจะใช้ราคาตามกติกาของร้าน ตรวจว่าตั้งใจไหม</span></div>}
            {promo.cost && promo.cost.below > 0 && <div className="flex gap-1.5 text-rose-800"><Icon name="warning" className="mt-0.5 shrink-0" /> ขายขาดทุน {promo.cost.below} ตัวเลือก (ราคาโปรต่ำกว่าทุน · ยังไม่หักค่าธรรมเนียมร้าน)</div>}
          </div>
        )}

        {priceKind
          ? <ResultSection res={res} err={resErr} />
          : usage && (
            <section className="rounded-lg border border-slate-200 p-3">
              <div className="mb-1 text-sm font-medium text-slate-700">ใช้ไปแล้ว</div>
              <UsageBar used={usage.used} total={usage.total} />
              <p className="mt-2 text-xs text-slate-500">ออเดอร์จากร้านไม่ได้บอกว่าใช้คูปองไหน จึงโชว์ได้แค่จำนวนที่ร้านนับให้</p>
            </section>
          )}

        <div className="flex flex-wrap gap-2">
          {promo.cover_ids.map((id, i) => (
            <a key={id} href={`/master/promo-covers?id=${id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"><Icon name="image" /> เปิดชุดปกของโปรนี้{promo.cover_ids.length > 1 ? ` (${i + 1})` : ""}</a>
          ))}
          {promo.phase !== "ended" && promo.phase !== "off" && (
            <a href="/master/promo-covers" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"><Icon name="image" /> ทำปกโปร</a>
          )}
          {seller && <a href={seller} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"><Icon name="external-link" /> เปิดใน Seller Center</a>}
        </div>

        {priceKind ? (
          <section>
            <h3 className="mb-2 text-sm font-medium text-slate-700">สินค้าในโปร</h3>
            {err ? <ErrorState title="โหลดสินค้าในโปรไม่สำเร็จ" hint={err} />
              : !d ? <LoadingState label="กำลังโหลดสินค้าในโปร…" />
              : d.items.length ? (
                <DataTable<Item> tableId="promo-center-items" data={d.items} columns={cols} pageSize={25} searchableKeys={["listing_title", "variant_label", "sku_code"]}
                  searchPlaceholder="ค้นชื่อ / รหัส…" exportFilename={`promo-${promo.promo_id}`} emptyMessage="ไม่มีสินค้า"
                  cardConfig={{ primary: "product", lines: ["price", "orig"], badges: d.with_cost ? ["flag"] : [] }} />
              ) : <EmptyState title="ยังไม่มีรายการสินค้าของโปรนี้" hint={promo.phase === "ended" ? "เก็บสินค้าเฉพาะโปรที่ยังไม่จบ" : "กด “ดึงโปรตอนนี้” ด้านบนเพื่อดึงสินค้าในโปร"} />}
            {d && !d.with_cost && <p className="mt-2 text-xs text-slate-500">ต้นทุนแสดงเฉพาะผู้มีสิทธิ์ดูต้นทุน</p>}
          </section>
        ) : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">โปรชนิดนี้ไม่ได้ตั้งราคารายสินค้า (ลดตามยอดซื้อ/จำนวนชิ้น) — ดูเงื่อนไขด้านบน</p>}
      </div>
    </Drawer>
  );
}

/** ชื่อเรียกเอง — แก้ได้ · ลบ = กลับไปใช้ชื่อบนร้าน · ย้อนกลับได้จากแจ้งผลมุมจอ */
function AliasEditor({ promo, alias, onSaved }: { promo: CenterPromo; alias: string | null; onSaved: (a: Record<string, string>) => void }) {
  const toast = useToast();
  const canEdit = usePermission("products.platforms.publish");
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(alias ?? "");
  const [saving, setSaving] = useState(false);
  const save = async (next: string | null, quiet = false): Promise<void> => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/promotions", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: promo.key, alias: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      onSaved(j.aliases ?? {});
      setEditing(false);
      if (!quiet) {
        const before = (j.before as string | null) ?? null;
        toast.undo(next ? "บันทึกชื่อเรียกแล้ว" : "ลบชื่อเรียกแล้ว — ใช้ชื่อบนร้าน", () => save(before, true), { ms: 8000 });
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  if (editing) return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save(val.trim() || null); }}>
      <input autoFocus value={val} maxLength={ALIAS_MAX} onChange={(e) => setVal(e.target.value)} placeholder={promo.title} aria-label="ชื่อเรียกเอง"
        className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm" />
      <button type="submit" disabled={saving} className="h-9 rounded-lg bg-slate-900 px-3 text-sm text-white disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
      <button type="button" onClick={() => { setVal(alias ?? ""); setEditing(false); }} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
    </form>
  );
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">ชื่อเรียก</span>
        <span className="font-medium text-slate-800">{alias || <span className="font-normal text-slate-400">ยังไม่ตั้ง (ใช้ชื่อบนร้าน)</span>}</span>
        {canEdit && <button type="button" onClick={() => { setVal(alias ?? ""); setEditing(true); }} className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"><Icon name="edit" /> {alias ? "แก้" : "ตั้งชื่อเรียก"}</button>}
        {canEdit && alias && <button type="button" disabled={saving} onClick={() => void save(null)} className="text-xs text-slate-500 hover:underline">ลบชื่อเรียก</button>}
      </div>
      {alias && <div className="mt-0.5 text-xs text-slate-500">ชื่อบนร้าน: {promo.title}</div>}
    </div>
  );
}

export function UsageBar({ used, total, compact }: { used: number | null; total: number; compact?: boolean }) {
  const u = used ?? 0; const pct = total > 0 ? Math.min(100, (u / total) * 100) : 0;
  return (
    <div className={compact ? "min-w-[96px]" : ""}>
      <div className="text-xs tabular-nums text-slate-700">{used == null ? "ร้านไม่ส่งตัวเลข" : `${u.toLocaleString("th-TH")} / ${total.toLocaleString("th-TH")}`}{used != null && <span className="ml-1 text-slate-400">({pct < 1 && u > 0 ? "<1" : Math.round(pct)}%)</span>}</div>
      {used != null && <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${pct >= 90 ? "bg-amber-500" : "bg-blue-500"}`} style={{ width: `${u > 0 ? Math.max(2, pct) : 0}%` }} /></div>}
    </div>
  );
}

function ResultSection({ res, err }: { res: PromoResult | null; err: string | null }) {
  if (err) return <ErrorState title="คำนวณผลลัพธ์โปรไม่สำเร็จ" hint={err} />;
  if (!res) return <LoadingState label="กำลังคำนวณผลลัพธ์จากออเดอร์…" />;
  if (!res.during || !res.window) return <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{res.verdict.text}</p>;
  const a = res.during, b = res.before;
  const maxUnits = Math.max(1, ...(res.series ?? []).map((s) => s.units));
  const kpis: { label: string; v: number; fmt?: (n: number) => string; ch: number | null; hint?: string }[] = [
    { label: "ออเดอร์", v: a.orders, ch: b ? pctChange(a.orders, b.orders) : null },
    { label: "ชิ้น", v: a.units, ch: b ? pctChange(a.units, b.units) : null },
    { label: "ยอดขาย", v: a.sales, fmt: baht0, ch: b ? pctChange(a.sales, b.sales) : null },
    res.with_cost && a.profit != null
      ? { label: "กำไรขั้นต้น", v: a.profit, fmt: baht0, ch: b?.profit != null ? pctChange(a.profit, b.profit) : null, hint: "ยอดขาย − ทุน (ยังไม่หักค่าธรรมเนียมร้าน)" }
      : { label: "ส่วนลดที่ให้ไป", v: a.discount, fmt: baht0, ch: null, hint: "(ราคาปกติ − ราคาขาย) × จำนวน" },
  ];
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-slate-700">ผลลัพธ์ <HelpTip text="ออเดอร์จากร้านไม่ได้บอกว่าใช้โปรไหน — ระบบนับสินค้าในโปรที่ขายในช่วงโปร (ไม่รวมออเดอร์ยกเลิก) เทียบช่วงก่อนโปรที่ยาวเท่ากัน" /></h3>
        <span className="text-xs text-slate-500">{res.window.clipped ? `${RESULT_MAX_DAYS} วันล่าสุด` : `${res.window.days} วันของโปร`}{b ? ` · เทียบ ${res.window.days} วันก่อนโปร` : ""}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-lg bg-slate-50 p-2" title={k.hint}>
            <div className="text-[11px] text-slate-500">{k.label}</div>
            <div className={`text-lg font-semibold tabular-nums ${k.label === "กำไรขั้นต้น" && k.v < 0 ? "text-rose-700" : "text-slate-900"}`}><CountUp value={k.v} format={k.fmt} /></div>
            {k.ch != null && <ChangeTag pct={k.ch} suffix=" จากก่อนโปร" />}
          </div>
        ))}
      </div>
      {res.series && res.series.length > 1 && (
        <div>
          <div className="flex h-16 items-end gap-[2px]" role="img" aria-label="ชิ้นที่ขายรายวัน ก่อนและระหว่างโปร">
            {res.series.map((s) => <div key={s.day} title={`${s.day} · ${s.units} ชิ้น · ${baht0(s.sales)}`} className={`flex-1 rounded-t ${s.during ? "bg-blue-500" : "bg-slate-300"}`} style={{ height: `${Math.max(2, (s.units / maxUnits) * 100)}%` }} />)}
          </div>
          <div className="mt-1 flex gap-3 text-[11px] text-slate-500"><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-slate-300" />ก่อนโปร</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-500" />ระหว่างโปร</span><span>ชิ้นต่อวัน</span></div>
        </div>
      )}
      <div className={`rounded-lg border px-3 py-2 text-sm ${VERDICT_CLS[res.verdict.tone]}`}>{res.verdict.text}</div>
      {res.with_cost && a.units > 0 && a.profit == null && <p className="text-xs text-slate-500">กำไรยังคิดไม่ได้: รู้ทุน {a.costUnits.toLocaleString("th-TH")} จาก {a.units.toLocaleString("th-TH")} ชิ้น (ตั้งทุนสินค้าที่เหลือก่อน)</p>}
      {a.discount > 0 && res.with_cost && a.profit != null && <p className="text-xs text-slate-500">ส่วนลดที่ให้ไป {baht0(a.discount)} (ราคาปกติ − ราคาขาย)</p>}
      {res.top && res.top.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-slate-600">ขายดีในโปร</div>
          <ul className="divide-y divide-slate-100 text-sm">
            {res.top.map((t, i) => (
              <li key={t.sku_id ?? i} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 truncate">{t.code ?? "ยังไม่จับคู่ SKU"}{t.name && t.name !== t.code ? <span className="text-slate-500"> · {t.name}</span> : null}</span>
                <span className="shrink-0 tabular-nums text-slate-600">{t.units} ชิ้น · {baht0(t.sales)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
