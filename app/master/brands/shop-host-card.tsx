"use client";
/**
 * "ลงขายในร้านของแบรนด์" (ลิ้นชักแบรนด์ แท็บร้าน · เจ้าของเลือกข้อ 3, 4, 5 · 2026-12-20)
 *   useShopHosts  = โหลดค่าตั้งครั้งเดียว ใช้ร่วมกันทั้งป้ายช่องทาง + การ์ด + รายชื่อแบรนด์ที่ฝากขาย
 *   ShopHostCard  = เลือกต่อร้าน Shopee / Lazada / TikTok ว่าสินค้าแบรนด์นี้ลงในร้านของแบรนด์ไหน (ว่าง = ร้านของตัวเอง)
 *                   เช่น Pixie Dustie → ร้านของ Louis Montini · วันที่มีร้านเอง = เปลี่ยนเป็น "ร้านของตัวเอง" ทีละร้าน
 *   ShopGuestsList = ฝั่งเจ้าของร้าน: แบรนด์ไหนฝากขายในร้านนี้ (+จำนวน Parent) กดเปิดลิ้นชักแบรนด์นั้น
 * ค่าเก็บที่ ui_config "shop_host_brands" (lib/shop-host-brand) ผ่าน /api/brands/shop-names (guard products.platforms.* · audit changes)
 * บันทึกแล้วมีปุ่มย้อนกลับ (คืนค่าเดิมทุกร้าน) · ชื่อแบรนด์ที่ส่งขึ้นร้าน = ป๊อปเดิม ./shop-names-modal
 * ของกลาง: DrawerSection · SaveButton · useToast (undo) · LoadingState / ErrorState · Icon · useT (2 ภาษา)
 */
import { useCallback, useEffect, useState } from "react";
import { DrawerSection } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { LoadingState, ErrorState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { ShopBrandNameRow, ShopHostGuest, ShopHostOption } from "@/app/api/brands/shop-names/route";
import type { HostShop } from "@/lib/shop-host-brand";

const SHOP_LABEL: Record<HostShop, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok" };
const SHOPS: HostShop[] = ["shopee", "lazada", "tiktok"];
type Hosts = Record<HostShop, string>;
const EMPTY: Hosts = { shopee: "", lazada: "", tiktok: "" };

export type ShopHostsData = { rows: ShopBrandNameRow[]; opts: ShopHostOption[]; guests: ShopHostGuest[] };

/** โหลดค่า "ลงขายในร้านของแบรนด์" ของแบรนด์หนึ่ง (undefined = กำลังโหลด · "error" = พลาด) */
export function useShopHosts(brandId: string | null, enabled: boolean) {
  const [data, setData] = useState<ShopHostsData | "error" | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!brandId || !enabled) return;
    setData(undefined); setErr(null);
    try {
      const r = await apiFetch(`/api/brands/shop-names?brand_id=${encodeURIComponent(brandId)}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "load");
      setData({ rows: (j.rows ?? []) as ShopBrandNameRow[], opts: (j.host_options ?? []) as ShopHostOption[], guests: (j.guests ?? []) as ShopHostGuest[] });
    } catch (e) { setErr(e instanceof Error ? e.message : null); setData("error"); }
  }, [brandId, enabled]);
  useEffect(() => { void load(); }, [load]);
  return { data, err, reload: load };
}

/** ชื่อแบรนด์เจ้าของร้านที่ตั้งไว้ต่อร้าน (ไม่ตั้ง = ไม่มีคีย์) */
export function hostNamesOf(d: ShopHostsData | "error" | undefined, t: (th: string, en: string) => string): Partial<Record<HostShop, string>> {
  if (!d || d === "error") return {};
  const out: Partial<Record<HostShop, string>> = {};
  for (const r of d.rows) {
    if (!r.host) continue;
    const o = d.opts.find((x) => x.id === r.host);
    out[r.shop as HostShop] = o ? t(o.name, o.name_en || o.name) : t("แบรนด์ที่ตั้งไว้", "Saved brand");
  }
  return out;
}

export function ShopHostCard({ brand, data, err, canEdit, onReload }: {
  brand: { id: string; name: string; name_en?: string | null };
  data: ShopHostsData | "error" | undefined; err: string | null; canEdit: boolean; onReload: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [hosts, setHosts] = useState<Hosts>(EMPTY);
  const [orig, setOrig] = useState<Hosts>(EMPTY);
  useEffect(() => {
    if (!data || data === "error") return;
    const h = { ...EMPTY };
    for (const r of data.rows) if ((SHOPS as string[]).includes(r.shop)) h[r.shop as HostShop] = r.host ?? "";
    setHosts(h); setOrig(h);
  }, [data]);

  const own = t(brand.name, brand.name_en || brand.name);
  const dirty = SHOPS.some((s) => hosts[s] !== orig[s]);
  const put = async (h: Partial<Record<HostShop, string | null>>) => {
    const r = await apiFetch("/api/brands/shop-names", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: brand.id, hosts: h }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
    return j as { before_hosts?: Record<HostShop, string | null>; hosts_changed?: boolean };
  };
  const save = async () => {
    try {
      const res = await put(hosts);
      onReload();
      if (res.hosts_changed && res.before_hosts) {
        const before = res.before_hosts;
        toast.undo(t(`บันทึกร้านที่ลงขายของ ${own} แล้ว`, `Saved where ${own} sells`), async () => {
          try { await put(before); onReload(); toast.success(t("ย้อนกลับแล้ว", "Undone")); }
          catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); }
        }, { ms: 10000 });
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };

  const opts = data && data !== "error" ? data.opts : [];
  const nameOf = (id: string) => { const o = opts.find((x) => x.id === id); return o ? t(o.name, o.name_en || o.name) : "—"; };
  const firstHost = SHOPS.map((s) => hosts[s]).find(Boolean) ?? "";
  const hasShop = (id: string, s: HostShop) => opts.find((o) => o.id === id)?.shops[s] !== undefined;
  const canAllSame = canEdit && !!firstHost && SHOPS.some((s) => hosts[s] !== firstHost && hasShop(firstHost, s));

  return (
    <DrawerSection title={t("ลงขายในร้านของแบรนด์", "Sell in the shop of")}>
      <p className="mb-2 text-xs text-slate-500">{t("แบรนด์ที่ยังไม่มีร้านของตัวเอง เลือกให้ลงในร้านของแบรนด์อื่นได้ — แท็บแพลตฟอร์ม ร่างลงขาย และการส่งขึ้นร้าน ใช้ร้านนี้ · มีร้านเองเมื่อไหร่ เปลี่ยนเป็น “ร้านของตัวเอง” ทีละร้าน",
        "A brand with no shops of its own can sell in another brand's shop. The Platforms tab, listing drafts and sending to shops use that shop. Once it has its own shop, switch each one back to “own shop”.")}</p>
      {data === undefined ? <LoadingState rows={3} />
        : data === "error" ? <ErrorState title={t("โหลดร้านที่ลงขายไม่สำเร็จ", "Couldn't load shops")} hint={err ?? undefined} onRetry={onReload} />
        : (
          <>
            <div className="space-y-2">
              {data.rows.filter((r) => (SHOPS as string[]).includes(r.shop)).map((r) => {
                const s = r.shop as HostShop;
                const h = hosts[s];
                const others = opts.filter((o) => o.id !== brand.id && o.shops[s] !== undefined);
                return (
                  <div key={s} className="grid items-center gap-1 sm:grid-cols-[80px_minmax(0,1fr)] sm:gap-3">
                    <span className="text-sm font-medium text-slate-700">{SHOP_LABEL[s]}</span>
                    <div className="min-w-0">
                      <select value={h} disabled={!canEdit} onChange={(e) => setHosts((x) => ({ ...x, [s]: e.target.value }))}
                        aria-label={t(`${SHOP_LABEL[s]} ลงขายในร้านของแบรนด์`, `${SHOP_LABEL[s]}: sell in the shop of`)}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50">
                        <option value="">{t(`ร้านของตัวเอง (${own})`, `Own shop (${own})`)}{r.connected ? "" : t(" · ยังไม่เชื่อมร้าน", " · not connected")}</option>
                        {others.map((o) => <option key={o.id} value={o.id}>{t(`ร้านของ ${o.name}`, `${o.name_en || o.name}'s shop`)}{o.shops[s] ? ` · ${o.shops[s]}` : ""}</option>)}
                        {h && !others.some((o) => o.id === h) && <option value={h}>{t("แบรนด์ที่ตั้งไว้ (ร้านหลุดการเชื่อมต่อ)", "Saved brand (shop disconnected)")}</option>}
                      </select>
                      {!h && !r.connected && <p className="mt-0.5 text-[11px] text-amber-700">{t("ยังลงสินค้าร้านนี้ไม่ได้ — เชื่อมร้านของตัวเอง หรือเลือกร้านของแบรนด์อื่น", "Can't list on this shop yet. Connect its own shop or pick another brand's shop.")}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
            {canEdit && (
              <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  {canAllSame && (
                    <button type="button" onClick={() => setHosts((h) => Object.fromEntries(SHOPS.map((s) => [s, hasShop(firstHost, s) ? firstHost : h[s]])) as Hosts)}
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 sm:w-auto">{t(`ใช้ร้าน ${nameOf(firstHost)} ทุกร้าน`, `Use ${nameOf(firstHost)} for every shop`)}</button>
                  )}
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  {dirty && <button type="button" onClick={() => setHosts(orig)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>}
                  <SaveButton onSave={save} disabled={!dirty} />
                </div>
              </div>
            )}
          </>
        )}
    </DrawerSection>
  );
}

/** ฝั่งเจ้าของร้าน: แบรนด์ที่ฝากขายในร้านของแบรนด์นี้ (ไม่มี = ไม่โชว์) */
export function ShopGuestsList({ guests, onOpenBrand }: { guests: ShopHostGuest[]; onOpenBrand: (id: string) => void }) {
  const t = useT();
  if (!guests.length) return null;
  return (
    <DrawerSection title={t("แบรนด์ที่ฝากขายในร้านนี้", "Brands selling in these shops")}>
      {guests.map((g) => (
        <button key={g.id} type="button" onClick={() => onOpenBrand(g.id)}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left hover:bg-slate-50">
          <span className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
            <span className="text-slate-400"><Icon name="users" /></span>
            <span className="truncate">{t(g.name, g.name_en || g.name)}</span>
            <span className="shrink-0 text-xs text-slate-400">· {g.shops.map((s) => SHOP_LABEL[s]).join(", ")} · {t(`${g.parents.toLocaleString()} สินค้า`, `${g.parents.toLocaleString()} products`)}</span>
          </span>
          <span className="shrink-0 text-slate-400"><Icon name="chevron-right" /></span>
        </button>
      ))}
    </DrawerSection>
  );
}
