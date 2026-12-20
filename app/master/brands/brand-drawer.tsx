"use client";

/**
 * ลิ้นชักศูนย์รวมแบรนด์ (หน้า /master/brands · 2026-12-10) — ทุกอย่างที่ผูกกับแบรนด์ ดู/แก้ได้ที่เดียว
 * แท็บตามชนิดแบรนด์ (เจ้าของสั่ง: แบรนด์ที่ไม่ใช่ของเรา ไม่ต้องมีร้าน/คอนเทนต์ AI):
 *   แบรนด์เรา        = ภาพรวม · ร้าน/ช่องทางขาย · คอนเทนต์·AI · ประวัติ
 *   งานลูกค้า / OEM = ภาพรวม · ลูกค้า/สาขา · ประวัติ
 * แท็บแบ่งกว้างเท่ากัน ไม่มีแถบเลื่อน (Drawer tabsFill — เจ้าของเลือกแบบ A)
 * ตัวเลขสรุป/ช่องทาง = หน้าศูนย์แบรนด์เดิม (/api/brand-hub · lib/brand-hub) ไม่คำนวณซ้ำ
 * ตัวแก้ในแท็บคอนเทนต์ = ป๊อปเดิมของแต่ละระบบ (บัตรแบรนด์ AI · แฮชแท็ก · แม่แบบแคปชัน · ธีมแบรนด์) — ส่วนที่แก้ทุกแบรนด์รวมกันเป็นลิงก์ไปหน้าเดิม
 * ลบ = เก็บไว้ในถังขยะ (is_active=false) + ปุ่มย้อนกลับ · ทุกการแก้ลงประวัติที่ /api/brands
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Drawer, DrawerSection, DrawerRow, DrawerFooterBar, type DrawerTabDef } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast, type ToastVariant } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { useT, useLang } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ImageInput } from "@/components/image-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { CustomerPicker, type CustomerPickerValue } from "@/components/pickers";
import { LoadingState } from "@/components/state-views";
import { RecordHistoryInline } from "@/components/activity-feed/record-history-drawer";
import { apiFetch } from "@/lib/api";
import { groupByCompany } from "@/lib/company-branch";
import { formatCreditTerm } from "@/lib/credit-term";
import type { BrandSummary, BrandSummaryCustomer } from "@/app/api/brands/summary/route";
import { BRAND_CUSTOMER_MAX, type BrandCustomer } from "@/lib/brand-customers";
import { HUB_CONN_LABEL, type HubDetail } from "@/lib/brand-hub";
import { channelHref } from "@/components/brand-hub/sections";
import type { Brand } from "@/app/api/brands/route";
import { ShopBrandNamesModal } from "./shop-names-modal";
import { ShopHostCard, ShopGuestsList, useShopHosts, hostNamesOf } from "./shop-host-card";
import { isCustomerBrand } from "./brand-utils";

// ป๊อปของระบบอื่น — โหลดตอนกดเท่านั้น (หน้านี้ไม่หนักขึ้น)
const BrandProfileModal = dynamic(() => import("@/app/tasks/content/brand-profile-modal").then((m) => m.BrandProfileModal), { ssr: false });
const HashtagLibraryModal = dynamic(() => import("@/app/tasks/content/content-settings-modals").then((m) => m.HashtagLibraryModal), { ssr: false });
const CaptionTemplateSettings = dynamic(() => import("@/app/tasks/content/content-settings-modals").then((m) => m.CaptionTemplateSettings), { ssr: false });
const EmbedModal = dynamic(() => import("@/components/embed-modal").then((m) => m.EmbedModal), { ssr: false });
const BrandThemeBuilder = dynamic(() => import("@/components/brand-theme-builder").then((m) => m.BrandThemeBuilder), { ssr: false });

type TabKey = "overview" | "customers" | "shops" | "content" | "history";
type Popup = null | "shop_names" | "profile" | "hashtags" | "captions" | "theme";
/** หน้าเดิมฝังในป๊อป (รายการ Parent SKU / SKU กรองแบรนด์ · ข้อมูลคู่ค้า) */
type Embed = { url: string; title: string } | null;
const brandFilterQs = (brandId: string) => encodeURIComponent(JSON.stringify({ brand_id: { type: "text", value: brandId } }));

export function BrandDrawer({ brand, navIds, onClose, onNavigate, onPatched, onDeleted, onRestored, initialTab }: {
  brand: Brand | null;
  /** เปิดมาที่แท็บนี้ (ลิงก์ตรง ?tab=) */
  initialTab?: string | null;
  navIds: string[];
  onClose: () => void;
  onNavigate: (id: string) => void;
  onPatched: (id: string, p: Partial<Brand>) => void;
  onDeleted: (id: string) => void;
  /** ข้อมูลต้องโหลดใหม่ (บันทึกพลาด / กู้คืน) */
  onRestored: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const canSeeShops = usePermission("products.platforms.view");
  const canEditShops = usePermission("products.platforms.edit");
  const [tab, setTab] = useState<TabKey>("overview");
  useEffect(() => { if (initialTab && ["overview", "customers", "shops", "content", "history"].includes(initialTab)) setTab(initialTab as TabKey); }, [initialTab]);
  const [popup, setPopup] = useState<Popup>(null);
  const [hub, setHub] = useState<Record<string, HubDetail | "error">>({});
  const [embed, setEmbed] = useState<Embed>(null);
  // ตัวเลขสรุป + ลูกค้าละเอียด (/api/brands/summary) — โหลดใหม่เมื่อเปลี่ยนแบรนด์/รายการลูกค้า
  const [summary, setSummary] = useState<{ key: string; data: BrandSummary | "error" } | null>(null);
  const cust = brand ? isCustomerBrand(brand) : false;
  const id = brand?.id ?? null;

  const tabs: (DrawerTabDef & { key: TabKey })[] = cust
    ? [
      { key: "overview", label: t("ภาพรวม", "Overview"), icon: "layout-grid" },
      { key: "customers", label: t("ลูกค้า/สาขา", "Customers"), icon: "users", count: brand?.default_customers?.length || null },
      { key: "history", label: t("ประวัติ", "History"), icon: "history" },
    ]
    : [
      { key: "overview", label: t("ภาพรวม", "Overview"), icon: "layout-grid" },
      { key: "shops", label: t("ร้าน/ช่องทาง", "Shops"), icon: "building-store", count: brand?.shop_count || null },
      { key: "content", label: t("คอนเทนต์·AI", "Content·AI"), icon: "sparkles" },
      { key: "history", label: t("ประวัติ", "History"), icon: "history" },
    ];
  const activeTab: TabKey = tabs.some((x) => x.key === tab) ? tab : "overview";

  const sumKey = id ? `${id}|${(brand?.default_customer_ids ?? []).join(",")}` : "";
  useEffect(() => {
    if (!id) return;
    let alive = true;
    apiFetch(`/api/brands/summary?id=${encodeURIComponent(id)}`).then((r) => r.json())
      .then((j) => { if (alive) setSummary({ key: sumKey, data: j.error ? "error" : (j as BrandSummary) }); })
      .catch(() => { if (alive) setSummary({ key: sumKey, data: "error" }); });
    return () => { alive = false; };
  }, [id, sumKey]);
  const sum = summary && summary.key.split("|")[0] === id ? summary.data : undefined;   // ข้อมูลแบรนด์อื่น = ยังไม่โหลด
  // มีแท็กแบรนด์ = เปิด "เลือกดูตามแท็ก" ที่แท็กนั้นเลย (เจ้าของขอ 2026-12-11) · ยังไม่มีแท็ก = ตารางกรองตามแบรนด์
  const tagId = sum && sum !== "error" ? sum.tag_id : null;
  const openParents = () => brand && setEmbed({
    url: tagId ? `/master/skus?tag=${encodeURIComponent(tagId)}&en=parent-skus` : `/master/parent-skus?flt=${brandFilterQs(brand.id)}`,
    title: `Parent SKU · ${t(brand.name, brand.name_en || brand.name)}` });
  const openSkus = () => brand && setEmbed({
    url: tagId ? `/master/skus?tag=${encodeURIComponent(tagId)}&en=skus` : `/master/skus?flt=${brandFilterQs(brand.id)}`,
    title: `SKU · ${t(brand.name, brand.name_en || brand.name)}` });
  const openPartner = (c: { id: string; name: string }) => setEmbed({ url: `/master/partners?open=${encodeURIComponent(c.id)}`, title: c.name });

  // ตัวเลขจากหน้าศูนย์แบรนด์ — เฉพาะแบรนด์เรา + มีสิทธิ์ดูร้าน · โหลดครั้งเดียวต่อแบรนด์
  const hubData = id ? hub[id] : undefined;
  useEffect(() => {
    if (!id || cust || !canSeeShops || hub[id]) return;
    let alive = true;
    apiFetch(`/api/brand-hub?brand_id=${encodeURIComponent(id)}`).then((r) => r.json())
      .then((j) => { if (alive) setHub((h) => ({ ...h, [id]: j.brand ?? "error" })); })
      .catch(() => { if (alive) setHub((h) => ({ ...h, [id]: "error" })); });
    return () => { alive = false; };
  }, [id, cust, canSeeShops, hub]);

  const patchBrand = useCallback(async (p: Partial<Brand>) => {
    if (!brand) return;
    onPatched(brand.id, p);
    const { default_customer: _dc, default_customers: _dcs, ...send } = p; void _dc; void _dcs;   // ชื่อลูกค้าไว้โชว์อย่างเดียว
    try {
      const r = await apiFetch("/api/brands", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: brand.id, ...send }) });
      const j = await r.json(); if (j.error) throw new Error(j.error);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); onRestored(); }
  }, [brand, onPatched, onRestored, toast, t]);

  const deleteBrand = async () => {
    if (!brand) return;
    const nm = t(brand.name, brand.name_en || brand.name);
    const ok = await askConfirm({ title: t(`ลบแบรนด์ “${nm}”?`, `Delete brand “${nm}”?`), confirmText: t("ลบแบรนด์", "Delete brand"), variant: "danger",
      message: t("ย้ายไปถังขยะ — กู้คืนได้ · สินค้า ร้าน และข้อมูลเดิมที่อ้างถึงแบรนด์นี้ยังอยู่ครบ", "Moves to the trash — you can restore it. Products, shops and records that use this brand stay as they are.") });
    if (!ok) return;
    const bid = brand.id;
    try {
      const r = await apiFetch(`/api/brands?id=${encodeURIComponent(bid)}`, { method: "DELETE" }); const j = await r.json(); if (j.error) throw new Error(j.error);
      onDeleted(bid);
      toast.undo(t("ลบแบรนด์แล้ว", "Brand deleted"), async () => {
        const rr = await apiFetch("/api/brands", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: bid, restore: true }) });
        const jj = await rr.json(); if (jj.error) { toast.error(jj.error); return; }
        onRestored();
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Couldn't delete")); }
  };

  const pushToast = useCallback((type: ToastVariant, m: string) => { toast[type](m); }, [toast]);
  const navIndex = id ? navIds.indexOf(id) : -1;

  return (
    <>
      <Drawer open={!!brand} onClose={onClose} size="md" expandWidths={[460, 760]}
        title={brand ? t(brand.name, brand.name_en || brand.name) : ""}
        badges={brand ? (
          <>
            <span className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ background: brand.color || "transparent" }} />
            <span className={`rounded px-1.5 py-0.5 text-[11px] ${cust ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{cust ? t("งานลูกค้า·OEM", "Customer job·OEM") : t("แบรนด์เรา", "Our brand")}</span>
          </>
        ) : undefined}
        nav={id && navIndex >= 0 ? { ids: navIds, id, onNavigate } : undefined}
        tabs={tabs} tabsFill activeTab={activeTab} onTabChange={(k) => setTab(k as TabKey)}
        footer={brand ? (
          <DrawerFooterBar onClose={onClose} onDelete={() => void deleteBrand()} deleteLabel={t("ลบแบรนด์", "Delete brand")}
            nav={navIndex >= 0 ? { index: navIndex, total: navIds.length, onPrev: () => navIndex > 0 && onNavigate(navIds[navIndex - 1]), onNext: () => navIndex < navIds.length - 1 && onNavigate(navIds[navIndex + 1]) } : undefined} />
        ) : undefined}>
        {brand && activeTab === "overview" && (
          <OverviewTab key={brand.id} brand={brand} cust={cust} hub={hubData} canSeeShops={canSeeShops} patch={patchBrand}
            sum={sum} onOpenParents={openParents} onOpenSkus={openSkus} />
        )}
        {brand && activeTab === "customers" && (
          <DrawerSection title={t("ลูกค้าประจำแบรนด์", "Default customers")}>
            <p className="mb-2 text-xs text-slate-500">{t("ตอนสร้างใบสั่งผลิต/ลงออเดอร์ รายเดียว = เติมให้เอง · หลายราย = มีปุ่มให้เลือกสาขา", "When creating a work order or sales order: one customer is filled in for you, several give you buttons to pick the branch")}</p>
            <BrandCustomers list={brand.default_customers ?? []} detail={sum} onOpen={openPartner}
              onChange={(list) => void patchBrand({ default_customer_ids: list.map((c) => c.id), default_customers: list, default_customer: list[0] ?? null })} />
          </DrawerSection>
        )}
        {brand && activeTab === "shops" && (
          <ShopsTab brand={brand} hub={hubData} canSeeShops={canSeeShops} canEditShops={canEditShops} onShopNames={() => setPopup("shop_names")} onOpenBrand={onNavigate} />
        )}
        {brand && activeTab === "content" && <ContentTab brandId={brand.id} onOpen={setPopup} />}
        {brand && activeTab === "history" && (
          <RecordHistoryInline entityType="brand" entityId={brand.id} emptyMessage={t("ยังไม่มีประวัติ", "No history yet")} />
        )}
      </Drawer>

      {/* ป๊อปของระบบอื่น เปิดจากในลิ้นชัก */}
      <ShopBrandNamesModal brand={popup === "shop_names" && brand ? { id: brand.id, name: brand.name } : null} canEdit={canEditShops} onClose={() => setPopup(null)} />
      {popup === "profile" && brand && <BrandProfileModal brandId={brand.id} brandName={brand.name} onClose={() => setPopup(null)} onSaved={() => toast.success(t("บันทึกบัตรแบรนด์แล้ว", "Brand card saved"))} />}
      {popup === "hashtags" && brand && <HashtagLibraryModal brandId={brand.id} onClose={() => setPopup(null)} pushToast={pushToast} />}
      {popup === "captions" && brand && <CaptionTemplateSettings brandId={brand.id} brandLabel={brand.name} onClose={() => setPopup(null)} onSaved={() => {}} pushToast={pushToast} />}
      {embed && <EmbedModal url={embed.url} title={embed.title} onClose={() => setEmbed(null)} storageKey="brand_drawer_embed" zClass="z-[260]" portal />}
      {popup === "theme" && brand && <BrandThemeBuilder brandId={brand.id} brandName={brand.name} open onClose={() => setPopup(null)} />}
    </>
  );
}

/* ───────── แท็บภาพรวม ───────── */
function OverviewTab({ brand, cust, hub, canSeeShops, patch, sum, onOpenParents, onOpenSkus }: {
  brand: Brand; cust: boolean; hub: HubDetail | "error" | undefined; canSeeShops: boolean; patch: (p: Partial<Brand>) => Promise<void>;
  sum: BrandSummary | "error" | undefined; onOpenParents: () => void; onOpenSkus: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState(brand.name);
  const [nameEn, setNameEn] = useState(brand.name_en ?? "");
  useEffect(() => { setName(brand.name); setNameEn(brand.name_en ?? ""); }, [brand.name, brand.name_en]);
  const saveName = () => {
    const v = name.trim();
    if (!v) { setName(brand.name); toast.error(t("ชื่อแบรนด์ห้ามว่าง", "Brand name can't be empty")); return; }
    if (v !== brand.name) void patch({ name: v });
  };
  const saveNameEn = () => { const v = nameEn.trim(); if (v !== (brand.name_en ?? "")) void patch({ name_en: v || null }); };
  const parents = (brand as Brand & { parent_count?: number }).parent_count;
  const s = sum && sum !== "error" ? sum : null;
  const loadingTxt = sum === "error" ? "–" : "…";
  const todos = hub && hub !== "error" ? hub.todos.reduce((s, x) => s + x.count, 0) : null;
  const input = "h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500";

  return (
    <>
      <DrawerSection title={t("ข้อมูลแบรนด์", "Brand details")}>
        <div className="flex gap-3">
          <div className="shrink-0" title={t("โลโก้แบรนด์", "Brand logo")}>
            <ImageInput value={brand.logo_url ?? null} onChange={(key) => void patch({ logo_url: key })} folder="brands" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <label className="block text-xs text-slate-500">{t("ชื่อแบรนด์ (ไทย)", "Brand name (Thai)")}
              <input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className={`${input} mt-0.5`} />
            </label>
            <label className="block text-xs text-slate-500">{t("ชื่ออังกฤษ", "English name")}
              <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} onBlur={saveNameEn} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                placeholder={t("ว่าง = ใช้ชื่อไทย", "Empty = use the Thai name")} className={`${input} mt-0.5`} />
            </label>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-slate-600">{t("สีประจำแบรนด์", "Brand colour")} <span className="text-xs text-slate-400">· {t("กรอบการ์ดบนบอร์ด/โกดัง QC", "card frame on boards and QC")}</span></span>
          <label className="relative h-7 w-7 cursor-pointer rounded-full border border-slate-300" style={{ background: brand.color ?? "transparent" }} title={t("กดเพื่อเปลี่ยนสี", "Click to change colour")}>
            <input type="color" value={brand.color ?? "#94a3b8"} onChange={(e) => void patch({ color: e.target.value })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={t("สีแบรนด์", "Brand colour")} />
          </label>
        </div>
      </DrawerSection>

      <DrawerSection title={t("ตั้งค่า", "Settings")}>
        <SwitchRow label={t("งานลูกค้า", "Customer job")} hint={t("ป้าย “งานลูกค้า” บนโกดัง QC/บอร์ด · ตั้งลูกค้าประจำได้", "“Customer job” badge on QC and boards · set default customers")}
          on={!!brand.is_customer_job} onChange={(v) => {
            // เปิดงานลูกค้า = ซ่อนในช่องทางขายให้ด้วย (พฤติกรรมเดิม · ปิดเองได้)
            if (v && !brand.hide_in_sales_channels) { void patch({ is_customer_job: true, hide_in_sales_channels: true }); toast.info(t("ซ่อนในช่องทางขายให้ด้วย — ถ้าขายออนไลน์ ปิดสวิตช์นี้ได้", "Also hidden in sales channels — turn that switch off if you sell online")); }
            else void patch({ is_customer_job: v });
          }} />
        <SwitchRow label="OEM" hint={t("รับจ้างผลิต ราคาคิดต่อออเดอร์ — ไม่เตือนว่ายังไม่ตั้งราคาขาย", "Made to order, priced per order — no “no selling price” warning")}
          on={brand.pricing_mode === "oem"} onChange={(v) => void patch({ pricing_mode: v ? "oem" : "own" })} />
        <SwitchRow label={t("ซ่อนใน Artwork", "Hide in Artwork")} hint={t("ไม่โชว์ในตัวเลือกของคลัง Artwork", "Not shown in the Artwork library picker")}
          on={!!brand.hide_in_artwork} onChange={(v) => void patch({ hide_in_artwork: v })} />
        <SwitchRow label={t("ซ่อนในช่องทางขาย", "Hide in sales channels")} hint={t("ไม่โชว์ในตัวเลือกแบรนด์ของหน้าแพลตฟอร์ม — ร้าน/ออเดอร์เดิมไม่หาย", "Not shown in the platform pages' brand picker — shops and orders stay")}
          on={!!brand.hide_in_sales_channels} onChange={async (v) => {
            if (v && (brand.shop_count ?? 0) > 0) {
              const ok = await askConfirm({ title: t("ซ่อนในช่องทางขาย?", "Hide in sales channels?"), confirmText: t("ซ่อน", "Hide"),
                message: t(`แบรนด์นี้มีร้านผูกอยู่ ${brand.shop_count} ร้าน — ซ่อนแล้วจะไม่เห็นในตัวเลือกแบรนด์ของหน้าแพลตฟอร์ม แต่ร้าน ออเดอร์ และสินค้าเดิมยังอยู่ครบ`, `This brand has ${brand.shop_count} linked shops — it will disappear from the platform pages' brand picker, but shops, orders and products stay`) });
              if (!ok) return;
            }
            void patch({ hide_in_sales_channels: v });
          }} />
        {cust && <p className="mt-1 text-[11px] text-slate-400">{t("ปิดทั้ง “งานลูกค้า” และ “OEM” = กลายเป็นแบรนด์เรา (มีแท็บร้านและคอนเทนต์)", "Turn off both “Customer job” and “OEM” to make it our brand (adds the shops and content tabs)")}</p>}
      </DrawerSection>

      <DrawerSection title={t("สรุป", "Summary")}>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Parent SKU" value={s ? s.parents.all : parents ?? loadingTxt} onClick={onOpenParents} big
            sub={s ? t(`เปิดใช้ ${s.parents.active.toLocaleString()} · ปิด ${(s.parents.all - s.parents.active).toLocaleString()}`, `${s.parents.active.toLocaleString()} active · ${(s.parents.all - s.parents.active).toLocaleString()} off`) : undefined}
            title={t("กดเพื่อเปิดรายการ Parent SKU ของแบรนด์นี้", "Open this brand’s Parent SKU list")} />
          <Stat label={t("SKU (ตัวลูก)", "SKU (variants)")} value={s ? s.skus.all : loadingTxt} onClick={onOpenSkus} big
            sub={s ? t(`เปิดใช้ ${s.skus.active.toLocaleString()} · ปิด ${(s.skus.all - s.skus.active).toLocaleString()}`, `${s.skus.active.toLocaleString()} active · ${(s.skus.all - s.skus.active).toLocaleString()} off`) : undefined}
            title={t("กดเพื่อเปิดรายการ SKU ของแบรนด์นี้", "Open this brand’s SKU list")} />
          {cust
            ? <Stat label={t("ลูกค้า/สาขา", "Customers")} value={brand.default_customers?.length ?? 0} />
            : <Stat label={t("ร้าน", "Shops")} value={brand.shop_count ?? 0} />}
          {!cust && canSeeShops && <Stat label={t("งานที่ต้องทำ", "To do")} value={todos ?? (hub === "error" ? "–" : "…")} tone={todos ? "warn" : undefined} />}
        </div>
        {!cust && hub && hub !== "error" && hub.todos.length > 0 && (
          <div className="mt-2 space-y-1">
            {hub.todos.slice(0, 4).map((x) => (
              <Link key={x.key} href={x.href} className="flex items-center justify-between rounded-lg px-2 py-1 text-sm text-slate-700 hover:bg-slate-50">
                <span>{x.label}</span><span className="text-xs font-medium text-amber-700">{x.count.toLocaleString()}</span>
              </Link>
            ))}
          </div>
        )}
        {!cust && canSeeShops && (
          <Link href={`/brand-hub/${brand.id}`} className="mt-2 inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline">
            {t("เปิดหน้าศูนย์แบรนด์เต็ม", "Open the full brand hub")} <Icon name="external-link" />
          </Link>
        )}
      </DrawerSection>
    </>
  );
}

function SwitchRow({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 last:border-b-0">
      <div className="min-w-0"><div className="text-sm text-slate-700">{label}</div><div className="text-[11px] text-slate-400">{hint}</div></div>
      <ToggleSwitch size="sm" on={on} onChange={onChange} title={label} />
    </div>
  );
}

function Stat({ label, value, href, tone, onClick, sub, big, title }: {
  label: string; value: ReactNode; href?: string; tone?: "warn"; onClick?: () => void; sub?: ReactNode; big?: boolean; title?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-center gap-1 text-[11px] text-slate-500">{label}{(onClick || href) && <Icon name="external-link" className="text-slate-400" />}</div>
      <div className={`${big ? "text-xl" : "text-lg"} font-semibold ${tone === "warn" ? "text-amber-700" : "text-slate-800"}`}>{typeof value === "number" ? value.toLocaleString() : value}</div>
      {sub && <div className="truncate text-[11px] text-slate-500">{sub}</div>}
    </>
  );
  const cls = "block w-full rounded-lg bg-slate-50 px-2 py-1.5 text-center";
  if (onClick) return <button type="button" onClick={onClick} title={title} className={`${cls} border border-transparent hover:border-indigo-200 hover:bg-indigo-50/40`}>{body}</button>;
  return href ? <Link href={href} title={title} className={`${cls} hover:bg-slate-100`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/* ───────── แท็บร้าน/ช่องทางขาย ───────── */
function ShopsTab({ brand, hub, canSeeShops, canEditShops, onShopNames, onOpenBrand }: { brand: Brand; hub: HubDetail | "error" | undefined; canSeeShops: boolean; canEditShops: boolean; onShopNames: () => void; onOpenBrand: (id: string) => void }) {
  const t = useT();
  // ลงขายในร้านของแบรนด์อื่น (./shop-host-card · 2026-12-20) — ช่องทางที่ตั้งไว้ขึ้น "ใช้ร้าน X" แทน "ยังไม่เชื่อม"
  const hostQ = useShopHosts(brand.id, canSeeShops);
  const hostName = hostNamesOf(hostQ.data, t) as Partial<Record<string, string>>;
  if (!canSeeShops) return <p className="py-6 text-center text-sm text-slate-500">{t("คุณไม่มีสิทธิ์ดูร้าน/ช่องทางขาย", "You don't have permission to view shops")}</p>;
  const b = encodeURIComponent(brand.id);
  return (
    <>
      <DrawerSection title={t("ช่องทางขาย", "Sales channels")}>
        {hub === undefined && <LoadingState />}
        {hub === "error" && <p className="text-sm text-slate-500">{t("โหลดสถานะช่องทางไม่สำเร็จ", "Couldn't load channel status")}</p>}
        {hub && hub !== "error" && hub.channels.map((c) => {
          const via = c.state === "connected" ? undefined : hostName[c.code];
          const ok = c.state === "connected" || c.state === "file" || !!via;
          return (
            <Link key={c.code} href={channelHref(brand.id, c.code, ok, c.selling)} className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-slate-50">
              <span className="text-sm text-slate-700">{c.label}{c.listings > 0 && <span className="ml-1 text-xs text-slate-400">· {t(`${c.listings.toLocaleString()} รายการ`, `${c.listings.toLocaleString()} listings`)}</span>}</span>
              <span className={`rounded px-1.5 py-0.5 text-[11px] ${ok ? "bg-emerald-50 text-emerald-700" : c.state === "expired" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-500"}`}>
                {via ? t(`ใช้ร้าน ${via}`, `Uses ${via}'s shop`) : c.state === "none" ? t("ยังไม่เชื่อม", "Not connected") : HUB_CONN_LABEL[c.state]}
              </span>
            </Link>
          );
        })}
      </DrawerSection>
      <ShopHostCard brand={brand} data={hostQ.data} err={hostQ.err} canEdit={canEditShops} onReload={() => void hostQ.reload()} />
      {hostQ.data && hostQ.data !== "error" && <ShopGuestsList guests={hostQ.data.guests} onOpenBrand={onOpenBrand} />}
      <DrawerSection title={t("ตั้งค่าร้าน", "Shop settings")}>
        <LinkRow icon="tag" label={t("ชื่อแบรนด์บนร้าน (Lazada / Shopee / TikTok)", "Brand name on each shop (Lazada / Shopee / TikTok)")} onClick={onShopNames} />
        <LinkRow icon="building-store" label={t("ร้าน/บัญชีแพลตฟอร์ม", "Platform shops and accounts")} href={`/admin/platform-accounts?brand=${b}`} />
        <LinkRow icon="list" label={t("ออเดอร์ของแบรนด์นี้", "This brand's orders")} href={`/master/platform-orders?brand=${b}`} />
        <LinkRow icon="layout-grid" label={t("สินค้าบนร้าน", "Products on shops")} href={`/master/platform-catalog?brand=${b}`} />
      </DrawerSection>
    </>
  );
}

/* ───────── แท็บคอนเทนต์·AI ───────── */
function ContentTab({ brandId, onOpen }: { brandId: string; onOpen: (p: Popup) => void }) {
  const t = useT();
  const b = encodeURIComponent(brandId);
  return (
    <>
      <DrawerSection title={t("ตั้งค่าของแบรนด์นี้", "This brand's settings")}>
        <LinkRow icon="notes" label={t("บัตรแบรนด์ AI", "AI brand card")} hint={t("ข้อมูลแบรนด์ที่ปุ่ม AI ทุกตัวใช้ร่วมกัน", "Brand info every AI button uses")} onClick={() => onOpen("profile")} />
        <LinkRow icon="hash" label={t("แฮชแท็กประจำแบรนด์", "Brand hashtags")} onClick={() => onOpen("hashtags")} />
        <LinkRow icon="file-text" label={t("แม่แบบแคปชัน", "Caption templates")} onClick={() => onOpen("captions")} />
        <LinkRow icon="palette" label={t("ธีมแบรนด์", "Brand theme")} hint={t("สี/ฟอนต์ของงานดีไซน์", "Colours and fonts for design work")} onClick={() => onOpen("theme")} />
      </DrawerSection>
      <DrawerSection title={t("ตั้งค่าที่แก้ทุกแบรนด์รวมกัน", "Settings shared across brands")} tone="muted">
        <LinkRow icon="sparkles" label={t("คำสั่ง AI แคปชัน", "AI caption prompts")} href="/tasks/settings?tab=ai_prompt" />
        <LinkRow icon="notes" label={t("Prompt งานย่อยต่อแบรนด์", "Sub-task prompts per brand")} href="/tasks/settings?tab=brand_prompts" />
        <LinkRow icon="folder" label={t("โฟลเดอร์ Drive ต่อแบรนด์", "Drive folders per brand")} href="/tasks/settings?tab=brand_drive" />
        <LinkRow icon="share" label={t("คอนเทนต์ของแบรนด์นี้", "This brand's content")} href={`/tasks/content?brand=${b}`} />
      </DrawerSection>
    </>
  );
}

function LinkRow({ icon, label, hint, href, onClick }: { icon: string; label: string; hint?: string; href?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="text-slate-400"><Icon name={icon} /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm text-slate-700">{label}</span>{hint && <span className="block text-[11px] text-slate-400">{hint}</span>}</span>
      <span className="text-slate-400"><Icon name={href ? "external-link" : "chevron-right"} /></span>
    </>
  );
  const cls = "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-slate-50";
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

/* ───────── ลูกค้าประจำแบรนด์ — รายละเอียดต่อสาขา (เจ้าของขอ 2026-12-10 รอบ 3) ─────────
 * รายการ (ลำดับ/สมาชิก) = brand.default_customers · รายละเอียด = /api/brands/summary (ทะเบียนคู่ค้า + ยอดสั่งจาก SO)
 * แถบสรุป · ค้น/เรียง · กดแถว = เปิดข้อมูลคู่ค้าในป๊อป (แก้เบอร์/ที่อยู่ได้) · × เอาออก + ย้อนกลับ */
type CustSort = "branch" | "last" | "amount";
function BrandCustomers({ list, detail, onChange, onOpen }: {
  list: BrandCustomer[]; detail: BrandSummary | "error" | undefined;
  onChange: (list: BrandCustomer[]) => void; onOpen: (c: { id: string; name: string }) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<CustSort>("branch");
  const full = list.length >= BRAND_CUSTOMER_MAX;
  const info = useMemo(() => new Map((detail && detail !== "error" ? detail.customers : []).map((c) => [c.id, c])), [detail]);
  const canSales = !!(detail && detail !== "error" && detail.can_see_sales);

  const addMany = (vs: CustomerPickerValue[]) => {
    const fresh = vs.filter((c) => !list.some((x) => x.id === c.id)).map((c) => ({ id: c.id, code: c.code, name: c.name }));
    const room = BRAND_CUSTOMER_MAX - list.length;
    if (fresh.length > room) toast.error(t(`ตั้งได้สูงสุด ${BRAND_CUSTOMER_MAX} ราย — เพิ่มให้ ${room} รายแรก`, `Up to ${BRAND_CUSTOMER_MAX} customers — added the first ${room}`));
    if (fresh.length && room > 0) onChange([...list, ...fresh.slice(0, room)]);
  };
  const remove = (c: BrandCustomer) => {
    const before = list;
    onChange(list.filter((x) => x.id !== c.id));
    toast.undo(t(`เอา ${c.name} ออกแล้ว`, `Removed ${c.name}`), () => onChange(before));
  };

  // จัดกลุ่มตามบริษัท · สาขาชื่อซ้ำในบริษัทเดียวกัน = น่าจะลงซ้ำในทะเบียน → ป้าย "ซ้ำ?"
  const groups = groupByCompany(list, (c) => c.name);
  const branchOf = new Map<string, string>();
  const companyOf = new Map<string, string>();
  const dupIds = new Set<string>();
  for (const g of groups) {
    const seen = new Map<string, string>();
    for (const { item, branch } of g.items) {
      branchOf.set(item.id, branch); companyOf.set(item.id, g.company);
      const k = branch.toLowerCase();
      const first = seen.get(k);
      if (branch && first) { dupIds.add(item.id); dupIds.add(first); } else seen.set(k, item.id);
    }
  }

  const needle = q.trim().toLowerCase();
  const match = (c: BrandCustomer) => {
    if (!needle) return true;
    const d = info.get(c.id);
    return [c.name, c.code, d?.branch_no, d?.province, d?.phone, d?.display_name].some((v) => String(v ?? "").toLowerCase().includes(needle));
  };
  const totals = useMemo(() => {
    let n = 0, amt = 0;
    for (const c of info.values()) { n += c.orders_12m ?? 0; amt += c.amount_12m ?? 0; }
    return { n, amt };
  }, [info]);

  const fmtDate = (d: string | null) => d ? new Date(`${d}T00:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "–";
  const fmtMoney = (n: number) => n >= 1_000_000 ? t(`${(n / 1_000_000).toFixed(1)} ล.`, `${(n / 1_000_000).toFixed(1)}M`) : Math.round(n).toLocaleString();
  const creditTxt = (term: string | null) => {
    if (!term) return null;
    const m = /^days:(\d+)$/.exec(term);
    return t(`เครดิต ${formatCreditTerm(term)}`, m ? `Credit ${m[1]} days` : `Credit ${formatCreditTerm(term)}`);
  };
  const branchLabel = (no: string) => no === "HQ" ? t("สำนักงานใหญ่", "Head office") : no ? t(`สาขา ${no}`, `Branch ${no}`) : null;

  const renderRow = (c: BrandCustomer, showCompany: boolean) => {
    const d: BrandSummaryCustomer | undefined = info.get(c.id);
    const bl = d ? branchLabel(d.branch_no) : null;
    const title = branchOf.get(c.id) || c.name;
    const line2 = [d?.province, d?.phone, d?.contact, creditTxt(d?.credit_term ?? null)].filter(Boolean) as string[];
    return (
      <div key={c.id} className="group flex items-start gap-2 border-t border-slate-100 py-2 first:border-t-0">
        <button type="button" onClick={() => onOpen({ id: c.id, name: c.name })} title={t("เปิดข้อมูลคู่ค้า (แก้เบอร์/ที่อยู่ได้)", "Open partner record (edit phone/address)")}
          className="min-w-0 flex-1 rounded-md px-1 py-0.5 text-left hover:bg-slate-50">
          <div className="flex flex-wrap items-center gap-1.5">
            {bl && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{bl}</span>}
            <span className="min-w-0 break-words text-sm text-slate-800">{title}</span>
            {dupIds.has(c.id) && <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-700" title={t("สาขาชื่อนี้มี 2 รายในทะเบียนคู่ค้า — อาจลงซ้ำ", "Two partners share this branch name — may be a duplicate")}>{t("ซ้ำ?", "Dup?")}</span>}
            <Icon name="external-link" className="text-slate-300 group-hover:text-slate-500" />
          </div>
          {showCompany && <div className="truncate text-[11px] text-slate-400">{companyOf.get(c.id)}</div>}
          {d && (
            <div className="mt-0.5 text-[11px] text-slate-500">
              {line2.length ? line2.join(" · ") : <span className="text-slate-400">{t("ยังไม่มีจังหวัด/เบอร์ในทะเบียนคู่ค้า", "No province/phone in the partner record yet")}</span>}
            </div>
          )}
          {d && canSales && (
            <div className="text-[11px] text-slate-600">
              {d.last_order
                ? t(`ซื้อล่าสุด ${fmtDate(d.last_order)} · ${d.orders_12m ?? 0} ใบ/12 เดือน · ยอด ${fmtMoney(d.amount_12m ?? 0)}`, `Last order ${fmtDate(d.last_order)} · ${d.orders_12m ?? 0} in 12 months · ${fmtMoney(d.amount_12m ?? 0)}`)
                : <span className="text-slate-400">{t("ยังไม่มีใบสั่งขาย", "No sales orders yet")}</span>}
            </div>
          )}
        </button>
        <button type="button" onClick={() => remove(c)} aria-label={t(`เอา ${c.name} ออก`, `Remove ${c.name}`)} title={t("เอาออกจากแบรนด์นี้", "Remove from this brand")}
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700">×</button>
      </div>
    );
  };

  const flat = sort !== "branch" ? list.filter(match).sort((a, b) => {
    const da = info.get(a.id), db = info.get(b.id);
    if (sort === "last") return String(db?.last_order ?? "").localeCompare(String(da?.last_order ?? ""));
    return (db?.amount_12m ?? 0) - (da?.amount_12m ?? 0);
  }) : null;
  const shown = flat ? flat.length : list.filter(match).length;

  return (
    <div className="space-y-2">
      {list.length > 0 && (
        <div className={`grid gap-2 ${canSales ? "grid-cols-3" : "grid-cols-1"}`}>
          <Stat label={t("สาขา", "Branches")} value={list.length} />
          {canSales && <Stat label={t("ออเดอร์ 12 เดือน", "Orders, 12 months")} value={t(`${totals.n} ใบ`, `${totals.n}`)} />}
          {canSales && <Stat label={t("ยอดสั่ง 12 เดือน", "Order value, 12 months")} value={fmtMoney(totals.amt)} />}
        </div>
      )}
      {list.length > 3 && (
        <div className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นสาขา / เลขสาขา / จังหวัด / เบอร์", "Search branch / number / province / phone")}
            className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <select value={sort} onChange={(e) => setSort(e.target.value as CustSort)} aria-label={t("เรียง", "Sort")}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700">
            <option value="branch">{t("ตามบริษัท/สาขา", "By company/branch")}</option>
            {canSales && <option value="last">{t("ซื้อล่าสุดก่อน", "Latest order first")}</option>}
            {canSales && <option value="amount">{t("ยอดสั่งมากก่อน", "Highest value first")}</option>}
          </select>
        </div>
      )}
      {detail === undefined && list.length > 0 && <p className="text-[11px] text-slate-400">{t("กำลังโหลดรายละเอียด…", "Loading details…")}</p>}
      {detail === "error" && <p className="text-[11px] text-rose-600">{t("โหลดรายละเอียดลูกค้าไม่สำเร็จ — รายชื่อยังแก้ได้ตามปกติ", "Couldn't load customer details — you can still edit the list")}</p>}
      {list.length === 0 && <p className="text-sm text-slate-400">{t("ยังไม่ได้ตั้งลูกค้าประจำแบรนด์", "No default customers yet")}</p>}
      {needle && shown === 0 && <p className="text-sm text-slate-400">{t("ไม่พบสาขาที่ค้น", "No branch matches")}</p>}

      {flat
        ? <div>{flat.map((c) => renderRow(c, true))}</div>
        : groups.map((g) => {
          const items = g.items.map((x) => x.item).filter(match);
          if (!items.length) return null;
          return (
            <div key={g.company} className="rounded-lg border border-slate-100 px-2 py-1">
              <div className="flex items-center justify-between py-1 text-[11px] font-medium text-slate-500">
                <span className="min-w-0 truncate">{g.company}</span><span className="shrink-0 text-slate-400">{t(`${g.items.length} สาขา`, `${g.items.length} branches`)}</span>
              </div>
              {items.map((c) => renderRow(c, false))}
            </div>
          );
        })}

      <div className="text-[11px] text-slate-400">{t(`${list.length} / ${BRAND_CUSTOMER_MAX} ราย`, `${list.length} / ${BRAND_CUSTOMER_MAX} customers`)}</div>
      {!full && (
        <CustomerPicker placeholder={list.length ? t("+ เพิ่มลูกค้า / สาขา…", "+ Add customer / branch…") : t("เลือกลูกค้าประจำแบรนด์…", "Pick default customers…")} value={null} onChange={() => {}}
          exclude={list.map((c) => c.id)} onPickMany={addMany} />
      )}
    </div>
  );
}
