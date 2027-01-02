"use client";

// ============================================================
// หน้าเทรนด์แบบแยกประเภท (เจ้าของเลือกแบบ A 2027-01-02): แท็บประเภท → การ์ดหมวดย่อย (ปก · ชื่อ · จำนวนรูป) → เปิดหมวด
// ของกลาง: ScrollTabs · CardGrid/CardViewBar · Choice (ช่วง) · OptionTreeManager · useRememberedTab · EmptyState/ErrorState
// ============================================================
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { CardGrid, CardViewBar, useGalleryColumns } from "@/components/gallery-columns";
import { r2ImageUrl } from "@/lib/r2-image";
import { useRememberedTab } from "@/lib/use-remembered-tab";
import { countImages, type TrendImage } from "@/lib/trend-themes";
import type { OptionItem } from "@/lib/option-kinds";
import { PeriodFilter } from "./period-filter";
import { SearchTermButton } from "./search-terms";
import { useTrendThemes } from "./use-trend-themes";

const OptionTreeManager = dynamic(() => import("@/components/option-manager/tree-manager").then((m) => m.OptionTreeManager), { ssr: false });

export function ThemeBrowse({ canEdit }: { canEdit: boolean }) {
  const t = useT();
  const gallery = useGalleryColumns("trend-themes", 4, "1rem");
  const [period, setPeriod] = useState("all");
  const [manage, setManage] = useState(false);
  const [q, setQ] = useState("");
  const d = useTrendThemes(period);
  const [tab, setTab] = useRememberedTab<string>(d.types.length ? "trend-type" : "trend-type:loading", ["all", ...d.types.map((x) => x.id)], "all", { param: "type" });
  const active = d.types.some((x) => x.id === tab) ? tab : "all";

  const s = q.trim().toLowerCase();
  const hit = (x: OptionItem) => !s || [x.name, x.name_en, x.detail?.summary, x.detail?.how_to_use, ...(x.detail?.search_terms ?? [])].some((v) => (v ?? "").toLowerCase().includes(s));
  const typeIds = (id: string) => d.subs.filter((x) => x.group_id === id).map((x) => x.id);
  const sections = d.types.filter((x) => active === "all" || x.id === active)
    .map((type) => ({ type, subs: d.subs.filter((x) => x.group_id === type.id && hit(x)) })).filter((x) => !s || x.subs.length);
  const suffix = period === "all" ? "" : `?period=${encodeURIComponent(period)}`;
  const showUnsorted = active === "all" && !s && d.unsorted.length > 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาหมวด...", "Search categories...")} aria-label={t("ค้นหาหมวด", "Search categories")}
          className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-200 sm:w-56" />
        <PeriodFilter images={d.allImages} value={period} onChange={setPeriod} />
        <button type="button" onClick={() => setManage(true)} className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">
          <Icon name="settings" />{t("จัดการประเภท", "Manage types")}</button>
      </div>
      {d.types.length > 0 && (
        <ScrollTabs className="mb-4" activeKey={active} onChange={setTab} ariaLabel={t("ประเภทเทรนด์", "Trend types")} items={[
          { key: "all", label: t("ทั้งหมด", "All"), count: d.images.length },
          ...d.types.map((x) => ({ key: x.id, label: t(x.name, x.name_en || x.name), icon: x.detail?.icon || null, count: countImages(d.byTheme, typeIds(x.id)) })),
        ]} />
      )}

      {d.error ? <ErrorState title={t("โหลดประเภทเทรนด์ไม่สำเร็จ", "Couldn't load trend types")} hint={d.error} onRetry={() => void d.reload()} />
        : d.loading ? <LoadingState />
        : !d.types.length ? <EmptyState icon={<Icon value="i:flame" />} title={t("ยังไม่มีประเภท", "No types yet")}
            action={canEdit ? { label: t("เพิ่มประเภท", "Add type"), onClick: () => setManage(true) } : undefined} />
        : !sections.length ? <EmptyState icon={<Icon value="i:flame" />} title={t("ไม่พบหมวดที่ตรงกับคำค้น", "No categories match")} onClearFilters={() => setQ("")} />
        : (
          <>
            {/* มือถือ = 2 ใบต่อแถวเสมอ (ชื่อหมวดอ่านออก) */}
            <div className="max-sm:hidden"><CardViewBar gallery={gallery} count={t(`${sections.reduce((n, x) => n + x.subs.length, 0)} หมวด`, `${sections.reduce((n, x) => n + x.subs.length, 0)} categories`)} /></div>
            <div className="space-y-6">
              {sections.map(({ type, subs }) => (
                <section key={type.id}>
                  <h2 className="mb-2 flex flex-wrap items-center gap-1.5 text-base font-semibold text-slate-800">
                    {type.detail?.icon && <Icon value={type.detail.icon} />}{t(type.name, type.name_en || type.name)}
                    <span className="text-xs font-normal text-slate-400">{subs.length ? t(`${subs.length} หมวด`, `${subs.length} categories`) : t("ยังไม่มีหมวดย่อย", "No subcategories yet")}</span>
                    {!subs.length && canEdit && <button type="button" onClick={() => setManage(true)} className="h-8 px-1 text-xs font-normal text-violet-600 hover:underline">＋ {t("เพิ่มหมวดย่อย", "Add subcategory")}</button>}
                  </h2>
                  {subs.length > 0 && (
                    <CardGrid gallery={gallery} className="max-sm:!grid-cols-2">
                      {subs.map((x) => <ThemeCard key={x.id} href={`/tasks/trends/theme/${x.id}${suffix}`} name={t(x.name, x.name_en || x.name)} sub={t(x.name_en ?? "", x.name)} colors={x.detail?.colors ?? []} terms={x.detail?.search_terms} images={d.byTheme.get(x.id) ?? []} w={gallery.thumbW(480)} />)}
                    </CardGrid>
                  )}
                </section>
              ))}
              {showUnsorted && (
                <section>
                  <h2 className="mb-2 text-base font-semibold text-slate-800">{t("ยังไม่แยกหมวด", "Uncategorised")}</h2>
                  <CardGrid gallery={gallery} className="max-sm:!grid-cols-2">
                    <ThemeCard href={`/tasks/trends/theme/none${suffix}`} name={t("รูปที่ยังไม่แยกหมวด", "Uncategorised images")} sub={t("เปิดแล้วเลือกรูปเพื่อจัดเข้าหมวด", "Open and pick images to sort")} colors={[]} images={d.unsorted} w={gallery.thumbW(480)} />
                  </CardGrid>
                </section>
              )}
            </div>
          </>
        )}
      {manage && <OptionTreeManager open onClose={() => setManage(false)} canEdit={canEdit} />}
    </div>
  );
}

function ThemeCard({ href, name, sub, colors, terms = [], images, w }: { href: string; name: string; sub: string; colors: string[]; terms?: string[]; images: TrendImage[]; w: number }) {
  const t = useT();
  const shown = images.length >= 4 ? images.slice(0, 4) : images.slice(0, 1);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-colors hover:border-violet-300 hover:shadow">
    <Link href={href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400">
      <div className={`aspect-[4/3] bg-slate-100 ${shown.length === 4 ? "grid grid-cols-2 grid-rows-2 gap-0.5" : "flex items-center justify-center"}`}>
        {shown.length
          // eslint-disable-next-line @next/next/no-img-element
          ? shown.map((x) => <img key={x.id} src={r2ImageUrl(x.key, shown.length === 4 ? 400 : w) ?? ""} alt="" loading="lazy" className="h-full min-h-0 w-full object-cover" />)
          : <span className="text-xs text-slate-400">{t("ยังไม่มีรูป", "No images yet")}</span>}
      </div>
      <div className="p-3">
        <p className="line-clamp-2 text-sm font-semibold leading-snug text-slate-800">{name}</p>
        {sub && sub !== name && <p className="line-clamp-1 text-[11px] text-slate-400">{sub}</p>}
        {colors.length > 0 && <div className="mt-1.5 flex gap-1">{colors.map((c) => <span key={c} title={c} className="h-3.5 w-5 rounded border border-slate-200" style={{ background: c }} />)}</div>}
        <p className="mt-1.5 text-[11px] text-slate-500">{t(`${images.length} รูป`, `${images.length} image(s)`)}</p>
      </div>
    </Link>
    <SearchTermButton terms={terms} />
    </div>
  );
}
