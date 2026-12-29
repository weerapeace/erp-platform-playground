"use client";
/**
 * แท็บ "สินค้าน่าโปรโมท" ในปฏิทินคอนเทนต์ (เจ้าของเลือก 2026-12-29 แบบ A + ข้อเสนอ 1-4) · คู่มือ docs/promo-picks.md
 *   สรุปขายดี/ขายไม่ออก ย้อนหลัง 1/3/6 เดือน → ระบบแนะนำวิธีโปรโมทพร้อมเหตุผล (แก้เองได้ ย้อนได้)
 *   ติ๊กสินค้า + เว้นช่องสินค้าใหม่ → "เอาไปวางแผน Mass" หรือ "ส่งเข้าหน้าร้าน"
 * ข้อมูล: /api/content-calendar/promo-picks · กติกา: lib/marketing/promo-picks (ไม่มีเงิน/ต้นทุน)
 * ของกลาง: MiniTable · ScrollTabs · BrandSelect · ERPSelect · ERPModal · ImageThumbnail · OrderItemsMatchView (จับคู่ยอดที่ไม่รู้จัก)
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { BrandSelect } from "@/components/brand-select";
import { ERPSelect } from "@/components/form";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { r2ImageUrl } from "@/lib/r2-image";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { MASS_MAX_PRODUCTS, NEW_SLOT_MAX, type MassProduct } from "@/lib/marketing/mass-plan";
import { LOW_COVER_DAYS, PROMO_PERIOD_DAYS, PROMO_ROLES, PROMO_ROLE_META, dayDiff, isLow, promoPeriods, roleOf, viewRows, type PromoData, type PromoPeriod, type PromoRole, type PromoRow, type PromoView } from "@/lib/marketing/promo-picks";
import type { BrandOption } from "../../data";
import { isContentTrialOn } from "../trial/gate";
import { NumberStepper } from "./number-stepper";

const OrderItemsMatchView = dynamic(() => import("@/components/sku-matcher/orders-view").then((m) => m.OrderItemsMatchView), { ssr: false, loading: () => <LoadingState className="py-8" /> });
const ToStorefrontModal = dynamic(() => import("./to-storefront-modal").then((m) => m.ToStorefrontModal), { ssr: false });

const PAGE = 60;
/** จำไว้ระหว่างสลับแท็บ (โหลดหน้าใหม่ = เริ่มใหม่ · เข้า/ออกโหมดทดลองโหลดหน้าใหม่เสมอ) */
const mem: { data: PromoData | null; picks: Set<string>; newSlots: number; period: PromoPeriod; view: PromoView; brand: string | null } = { data: null, picks: new Set(), newSlots: 0, period: "m3", view: "best", brand: null };

export function PromoTab({ brands, defaultBrandId, onPlan }: {
  brands: BrandOption[]; defaultBrandId: string | null;
  /** เปิดแผน Mass พร้อมสินค้าที่หยิบ */
  onPlan: (x: { brandId: string | null; products: MassProduct[]; newSlots: number }) => void;
}) {
  const t = useT(); const toast = useToast(); const { can, permsReady } = useAuth();
  const has = (p: string) => permsReady && can(p as Parameters<typeof can>[0]);
  const canEdit = has("tasks.edit"), canCreate = has("tasks.create"), canMatch = has("platform_orders.view");
  const desk = useMediaQuery("(min-width: 1024px)");
  const [data, setDataRaw] = useState<PromoData | null>(mem.data);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState<PromoPeriod>(mem.period);
  const [view, setView] = useState<PromoView>(mem.view);
  const [brand, setBrand] = useState<string>(mem.brand ?? defaultBrandId ?? "");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [picks, setPicks] = useState<Set<string>>(mem.picks);
  const [newSlots, setNewSlots] = useState(mem.newSlots);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" }>({ key: "", dir: "desc" });
  const [matchOpen, setMatchOpen] = useState(false);
  const [sfOpen, setSfOpen] = useState(false);
  useEffect(() => { Object.assign(mem, { picks, newSlots, period, view, brand }); }, [picks, newSlots, period, view, brand]);
  useEffect(() => { setShown(PAGE); }, [period, view, brand, q]);
  const setData = useCallback((f: (d: PromoData | null) => PromoData | null) => setDataRaw((d) => (mem.data = f(d))), []);

  const load = useCallback(async (fresh = false) => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/content-calendar/promo-picks${fresh ? "?fresh=1" : ""}`);
      const j = (await r.json().catch(() => ({}))) as { data?: PromoData | null; error?: string | null };
      if (!r.ok || j.error || !j.data) throw new Error(j.error || t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Couldn't load. Please try again."));
      const d = j.data; setData(() => d);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [t, setData]);
  useEffect(() => { void load(); }, [load]);

  /** ตั้งวิธีโปรโมทเอง (null = ใช้ที่ระบบแนะนำ) — เปลี่ยนบนจอก่อน บันทึกไม่ผ่านค่อยคืนค่า */
  const setRoles = async (items: { id: string; role: PromoRole | null }[], undoable = true) => {
    const before = items.flatMap((x) => { const r = data?.rows.find((y) => y.id === x.id); return r ? [{ id: r.id, role: r.override }] : []; });
    const put = (list: { id: string; role: PromoRole | null }[]) => { const m = new Map(list.map((x) => [x.id, x.role])); setData((d) => d && { ...d, rows: d.rows.map((r) => (m.has(r.id) ? { ...r, override: m.get(r.id)!, override_by: null } : r)) }); };
    put(items);
    try {
      const r = await apiFetch("/api/content-calendar/promo-picks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string | null };
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Couldn't save. Please try again."));
      if (undoable) toast.undo(t(`ตั้งวิธีโปรโมท ${items.length} รุ่นแล้ว`, `Updated ${items.length} model(s)`), () => setRoles(before, false));
    } catch (e) { put(before); toast.error((e as Error).message); }
  };

  const inBrand = useMemo(() => (data?.rows ?? []).filter((r) => !brand || r.brand_id === brand), [data, brand]);
  const counts = useMemo(() => Object.fromEntries((["best", "slow", "low", "all", ...PROMO_ROLES] as PromoView[]).map((v) => [v, viewRows(inBrand, v, period).length])) as Record<PromoView, number>, [inBrand, period]);

  const roleSelect = (r: PromoRow) => {
    const role = roleOf(r), m = PROMO_ROLE_META[role];
    return (
      <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
        <ERPSelect value={r.override ?? ""} disabled={!canEdit} aria-label={t(`วิธีโปรโมท ${r.code}`, `How to promote ${r.code}`)} className={`!h-8 !text-xs ${m.cls}`}
          onChange={(e) => void setRoles([{ id: r.id, role: (e.target.value || null) as PromoRole | null }])}
          options={[{ value: "", label: `${t("แนะนำ", "Suggested")}: ${t(PROMO_ROLE_META[r.suggest.role].th, PROMO_ROLE_META[r.suggest.role].en)}` }, ...PROMO_ROLES.map((k) => ({ value: k, label: t(PROMO_ROLE_META[k].th, PROMO_ROLE_META[k].en) }))]} />
        <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{r.override ? t(`เลือกเอง${r.override_by ? ` โดย ${r.override_by}` : ""} · ระบบแนะนำ: `, `Chosen${r.override_by ? ` by ${r.override_by}` : ""} · suggested: `) + t(PROMO_ROLE_META[r.suggest.role].th, PROMO_ROLE_META[r.suggest.role].en) : t(r.suggest.th, r.suggest.en)}</div>
      </div>
    );
  };
  const product = (r: PromoRow) => (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0"><ImageThumbnail url={r.image_key ? r2ImageUrl(r.image_key) : null} size={44} alt={r.code} /></span>
      <div className="min-w-0"><b className="block truncate text-sm font-medium text-slate-800">{r.code}</b><span className="line-clamp-1 text-xs text-slate-500" title={r.name}>{r.name}</span>{r.label && <span className="text-[10px] text-slate-400">{r.label}</span>}</div>
    </div>
  );
  const soldCell = (r: PromoRow) => {
    const up = r.sold.m1 > r.prev30 * 1.2, down = r.sold.m1 < r.prev30 * 0.8;
    return <div className="tabular-nums"><b className="text-sm text-slate-800">{r.sold[period].toLocaleString()}</b>
      {period === "m1" && r.prev30 + r.sold.m1 >= 5 && (up || down) && <Icon value={up ? "i:trending-up" : "i:trending-down"} className={`ml-1 ${up ? "text-emerald-600" : "text-rose-500"}`} title={t(`30 วันก่อนหน้า ${r.prev30} ชิ้น`, `Previous 30 days: ${r.prev30}`)} />}
      <div className="text-[11px] text-slate-400">{r.sold.m1} / {r.sold.m3} / {r.sold.m6}</div></div>;
  };
  const stockCell = (r: PromoRow) => {
    if (r.stock == null) return <span className="text-xs text-slate-400" title={t("ไม่พบจำนวนบนร้าน", "No shop stock found")}>—</span>;
    const low = isLow(r);
    return <div className={`tabular-nums ${low ? "text-rose-600" : "text-slate-700"}`}><b className="text-sm">{r.stock.toLocaleString()}</b>
      <div className="text-[11px]">{r.stock <= 0 ? t("หมด", "Out") : r.cover == null ? <span className="text-slate-400">{t("ไม่ขายเดือนนี้", "No sales this month")}</span> : r.cover > 365 ? t("เกิน 1 ปี", "Over a year") : t(`พอราว ${r.cover} วัน`, `~${r.cover} days`)}</div></div>;
  };
  const promoCell = (r: PromoRow) => (
    <div className="text-[11px] leading-snug text-slate-500">
      {r.last_promo ? <div>{t("ล่าสุด", "Last")} {r.last_promo}</div> : <div className="text-slate-400">{t("ยังไม่เคยลงในระบบ", "Not posted yet")}</div>}
      {r.next_promo && <div className="text-violet-700">{t("นัดไว้", "Planned")} {r.next_promo}</div>}
      {r.result && <div className={r.result.after > r.result.before ? "text-emerald-700" : "text-slate-600"} title={t("ประมาณจากยอดขายก่อนและหลังวันลง ช่วงเท่ากัน — ปัจจัยอื่นมีผลด้วย", "Estimate: sales before vs after the post over equal periods — other factors matter too")}>
        {t(`${r.result.days} วันก่อน ${r.result.before} → หลัง ${r.result.after} ชิ้น (ประมาณ)`, `${r.result.days} days before ${r.result.before} → after ${r.result.after} (estimate)`)}</div>}
    </div>
  );
  const cols: MiniColumn<PromoRow>[] = [
    { key: "code", header: t("สินค้า", "Product"), width: "minmax(15rem,1.6fr)", cell: product, sortValue: (r) => r.code },
    { key: "sold", header: t("ขาย (1/3/6 เดือน)", "Sold (1/3/6 mo)"), width: "8.5rem", align: "right", cell: soldCell, sortValue: (r) => r.sold[period] },
    { key: "stock", header: t("ของบนร้าน", "Shop stock"), width: "7rem", align: "right", cell: stockCell, sortValue: (r) => r.stock ?? -1 },
    { key: "role", header: t("วิธีโปรโมท", "How to promote"), width: "minmax(13rem,1.2fr)", cell: roleSelect },
    { key: "promo", header: t("โปรโมทล่าสุด · ผล", "Last promo · result"), width: "minmax(11rem,1fr)", cell: promoCell, sortValue: (r) => r.last_promo ?? "" },
  ];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const l = viewRows(inBrand, view, period).filter((r) => !s || `${r.code} ${r.name} ${r.label ?? ""}`.toLowerCase().includes(s));
    if (!sort.key) return l;
    const val = (r: PromoRow): string | number => (sort.key === "code" ? r.code : sort.key === "sold" ? r.sold[period] : sort.key === "stock" ? r.stock ?? -1 : r.last_promo ?? "");
    return l.sort((a, b) => { const x = val(a), y = val(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th", { numeric: true })) * (sort.dir === "asc" ? 1 : -1); });
  }, [inBrand, view, period, q, sort]);
  const rows = list.slice(0, shown);

  const chosen = useMemo(() => [...picks].map((id) => data?.rows.find((r) => r.id === id)).filter((r): r is PromoRow => !!r), [picks, data]);
  const onSelect = (next: Set<string>) => { const vis = new Set(rows.map((r) => r.id)); setPicks(new Set([...[...picks].filter((x) => !vis.has(x)), ...next])); };
  const plan = () => {
    // แผน Mass ทำทีละแบรนด์ → เอาเฉพาะแบรนด์ที่หยิบเยอะสุด (หรือแบรนด์ที่กรองอยู่) ที่เหลือค้างในถาดไว้
    const n = new Map<string, number>(); for (const r of chosen) if (r.brand_id) n.set(r.brand_id, (n.get(r.brand_id) ?? 0) + 1);
    const b = brand && (!chosen.length || n.has(brand)) ? brand : [...n].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
    const mine = chosen.filter((r) => !r.brand_id || !b || r.brand_id === b), use = mine.slice(0, MASS_MAX_PRODUCTS);
    if (use.length < chosen.length) toast.warning(mine.length > use.length
      ? t(`แผนละไม่เกิน ${MASS_MAX_PRODUCTS} รุ่น — ใช้ ${use.length} รุ่นแรก ที่เหลือยังอยู่ในถาด`, `Max ${MASS_MAX_PRODUCTS} models per plan — using the first ${use.length}, the rest stay in the tray`)
      : t(`แผน Mass ทำทีละแบรนด์ — ใช้ ${use.length} รุ่นของแบรนด์เดียว ที่เหลือยังอยู่ในถาด`, `Mass plans are per brand — using ${use.length} models of one brand, the rest stay in the tray`));
    onPlan({ brandId: b, newSlots, products: use.map((r) => ({ id: r.id, code: r.code, name: r.name, label: r.label, role: roleOf(r) })) });
  };

  if (!data) return err ? <div className="p-6"><ErrorState title={err} onRetry={() => void load()} retrying={busy} /></div> : <div className="space-y-3 px-4 py-6 sm:px-8"><p className="text-sm text-slate-500" role="status">{t("กำลังรวมยอดขายย้อนหลัง 6 เดือน อาจใช้เวลาสักครู่…", "Adding up 6 months of sales, this can take a moment…")}</p><LoadingState variant="table" rows={6} /></div>;

  const partial = data.full_since && dayDiff(data.today, data.full_since) < PROMO_PERIOD_DAYS[period] - 1 ? data.full_since : null;
  const lowPicked = chosen.filter(isLow);
  const tabs: { key: PromoView; label: string; icon?: string }[] = [
    { key: "best", label: t("ขายดี", "Best sellers"), icon: "i:trending-up" }, { key: "slow", label: t("ขายไม่ออก", "Not selling"), icon: "i:trending-down" },
    { key: "ads", label: t("ควรยิงโฆษณา", "Worth ads"), icon: PROMO_ROLE_META.ads.icon }, { key: "low", label: t("ของใกล้หมด", "Running low"), icon: "i:alert-triangle" },
    ...(["storefront", "post", "clearance", "hold"] as const).map((k) => ({ key: k, label: t(PROMO_ROLE_META[k].th, PROMO_ROLE_META[k].en), icon: PROMO_ROLE_META[k].icon })),
    { key: "all", label: t("ทั้งหมด", "All") },
  ];
  const seg = (on: boolean) => `h-8 rounded-md px-3 text-sm ${on ? "bg-white font-medium text-violet-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`;
  return (
    <div className="space-y-3 px-3 py-4 sm:px-8">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("ช่วงเวลา", "Period")} className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {promoPeriods().map((p) => <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className={seg(period === p.key)}>{p.label}</button>)}
        </div>
        <BrandSelect brands={brands} value={brand} onChange={setBrand} emptyLabel={t("ทุกแบรนด์", "All brands")} className="!h-9 !w-44" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นรหัส / ชื่อ / ป้าย", "Search code / name / label")} aria-label={t("ค้นหาสินค้า", "Search products")} className="h-9 min-w-[10rem] flex-1 rounded-lg border border-slate-200 px-3 text-sm sm:max-w-xs" />
        <button type="button" onClick={() => void load(true)} disabled={busy} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:refresh" />{busy ? t("กำลังโหลด…", "Loading…") : t("อัปเดตยอด", "Refresh")}</button>
      </div>
      <ScrollTabs items={tabs.map((x) => ({ ...x, count: counts[x.key] }))} activeKey={view} onChange={(k) => setView(k as PromoView)} ariaLabel={t("กลุ่มสินค้า", "Product groups")} />
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      {partial && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t(`ระบบมียอดขายเต็มตั้งแต่ ${partial} — ตัวเลขช่วงนี้ยังไม่ครบ ${promoPeriods().find((p) => p.key === period)?.label}`, `Full sales data starts ${partial} — this period isn't complete yet`)}</p>}
      {data.unmatched.qty > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <Icon value="i:link" /><span className="min-w-0 flex-1">{t(`ใน 6 เดือน ขายไป ${data.unmatched.qty.toLocaleString()} ชิ้น (${Math.round(data.unmatched.share * 100)}%) ที่ระบบยังไม่รู้ว่าเป็นรุ่นไหน — ยอดบางรุ่นอาจน้อยกว่าจริง`, `${data.unmatched.qty.toLocaleString()} items sold in 6 months (${Math.round(data.unmatched.share * 100)}%) aren't matched to a model — some totals may be low`)}</span>
          {canMatch && <button type="button" onClick={() => setMatchOpen(true)} className="h-7 rounded-md border border-amber-300 bg-white px-2.5 font-medium text-amber-900">{t("จับคู่สินค้า", "Match products")}</button>}
        </div>
      )}
      <MiniTable<PromoRow> rows={rows} columns={cols} rowKey={(r) => r.id} layout={desk ? "table" : "cards"} hideToolbar={desk}
        selectable selected={new Set(rows.filter((r) => picks.has(r.id)).map((r) => r.id))} onSelectedChange={onSelect}
        sortKey={sort.key} sortDir={sort.dir} onSortChange={(key, dir) => setSort({ key, dir })}
        emptyText={q ? t("ไม่พบสินค้า ลองเปลี่ยนคำค้น", "No products found, try another search") : t("ไม่มีสินค้าในกลุ่มนี้", "No products in this group")}
        renderCard={(r) => <div className="space-y-2">{product(r)}<div className="flex gap-6"><div><span className="text-[11px] text-slate-400">{t("ขาย", "Sold")}</span>{soldCell(r)}</div><div><span className="text-[11px] text-slate-400">{t("ของบนร้าน", "Shop stock")}</span>{stockCell(r)}</div></div>{roleSelect(r)}{promoCell(r)}</div>} />
      {list.length > rows.length && <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mx-auto block h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50">{t(`แสดงเพิ่ม (เหลือ ${list.length - rows.length})`, `Show more (${list.length - rows.length} left)`)}</button>}

      {/* ถาดสินค้าที่หยิบ — ติดล่างจอ */}
      <div className={`sticky bottom-0 z-20 -mx-3 border-t border-violet-200 bg-white/95 px-3 pt-2.5 ${isContentTrialOn() ? "pb-7" : "pb-2.5"} shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur sm:-mx-8 sm:px-8`}>
        {chosen.length > 0 && (
          <div className="mb-2 flex max-h-16 flex-wrap gap-1 overflow-y-auto">
            {chosen.map((r) => (
              <span key={r.id} title={r.name} className={`inline-flex items-center gap-1 rounded-full border py-0.5 pl-2 pr-1 text-xs ${PROMO_ROLE_META[roleOf(r)].cls}`}>
                {isLow(r) && <Icon value="i:alert-triangle" title={t("ของใกล้หมด", "Running low")} />}{r.code}
                <button type="button" onClick={() => setPicks((s) => { const n = new Set(s); n.delete(r.id); return n; })} aria-label={t(`เอา ${r.code} ออก`, `Remove ${r.code}`)} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-black/5">×</button>
              </span>
            ))}
          </div>
        )}
        {lowPicked.length > 0 && <p className="mb-2 text-xs text-rose-700"><Icon value="i:alert-triangle" /> {t(`${lowPicked.length} รุ่นของหมดหรือพอไม่เกิน ${LOW_COVER_DAYS} วัน — เติมของก่อนค่อยดัน`, `${lowPicked.length} model(s) are out or have under ${LOW_COVER_DAYS} days left — restock before pushing`)}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="font-medium text-slate-700">{chosen.length ? t(`หยิบแล้ว ${chosen.length} รุ่น`, `${chosen.length} picked`) : t("ติ๊กสินค้าที่จะโปรโมท", "Tick products to promote")}</span>
          <span className="inline-flex items-center gap-2 text-slate-600"><Icon value="i:package" />{t("ช่องสินค้าใหม่", "New-product slots")}<NumberStepper value={newSlots} max={NEW_SLOT_MAX} onChange={setNewSlots} label={t("ช่องสินค้าใหม่", "New-product slots")} /></span>
          {chosen.length > 0 && canEdit && (
            <ERPSelect value="" aria-label={t("ตั้งวิธีโปรโมทที่เลือก", "Set how to promote the picked")} className="!h-9 !w-48 !text-sm" onChange={(e) => { const v = e.target.value; if (v) void setRoles(chosen.map((r) => ({ id: r.id, role: v === "auto" ? null : (v as PromoRole) }))); }}
              options={[{ value: "", label: t("ตั้งวิธีโปรโมทที่เลือก…", "Set for picked…") }, ...PROMO_ROLES.map((k) => ({ value: k, label: t(PROMO_ROLE_META[k].th, PROMO_ROLE_META[k].en) })), { value: "auto", label: t("ใช้ที่ระบบแนะนำ", "Use suggestion") }]} />
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {chosen.length > 0 && <button type="button" onClick={() => { const old = picks; setPicks(new Set()); toast.undo(t("ล้างถาดแล้ว", "Tray cleared"), () => setPicks(old)); }} className="h-9 px-2 text-sm text-slate-500 hover:text-slate-800">{t("ล้าง", "Clear")}</button>}
            {(canCreate || canEdit) && <button type="button" disabled={!chosen.length} onClick={() => setSfOpen(true)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-800 disabled:opacity-40"><Icon value="i:building-store" />{t("ส่งเข้าหน้าร้าน", "Send to storefront")}</button>}
            {canCreate && <button type="button" disabled={!chosen.length && !newSlots} onClick={plan} className="inline-flex h-9 items-center gap-1 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon name="ai" />{t("เอาไปวางแผน Mass", "Use in Mass plan")}</button>}
          </div>
        </div>
      </div>

      {sfOpen && <ToStorefrontModal products={chosen.map((r) => ({ parent_sku_id: r.id, code: r.code, name: r.name, image_key: r.image_key }))} canCreate={canCreate} canEdit={canEdit}
        brandId={new Set(chosen.map((r) => r.brand_id)).size === 1 ? chosen[0].brand_id : brand || null} onClose={() => setSfOpen(false)} onDone={() => setSfOpen(false)} />}
      {matchOpen && (
        <ERPModal open onClose={() => { setMatchOpen(false); void load(true); }} size="xl" title={t("จับคู่ยอดขายที่ระบบยังไม่รู้จัก", "Match unrecognised sales")}
          description={t("จับคู่ครั้งเดียว ใช้กับทุกออเดอร์ของรหัสนั้น · ปิดแล้วยอดในหน้านี้อัปเดตให้", "Match once for every order with that code · totals refresh when you close this")}>
          <OrderItemsMatchView />
        </ERPModal>
      )}
    </div>
  );
}
