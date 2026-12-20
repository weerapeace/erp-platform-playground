"use client";
/**
 * ป๊อป "ชื่อแบรนด์บนร้าน" (ลิ้นชักแบรนด์ แท็บร้าน) — ต่อร้าน Lazada / Shopee / TikTok:
 *   - ชื่อแบรนด์ที่ส่งขึ้นร้าน (เจ้าของเลือกแบบ A + ข้อ 1, 2, 3 · 2026-12-04) — lib/shop-brand-names · ว่าง = ระบบเลือกให้
 *   - ขายผ่านร้านของแบรนด์ไหน = โชว์อย่างเดียว · ตั้งที่การ์ด "ลงขายในร้านของแบรนด์" บนแท็บร้าน (./shop-host-card)
 *     (ย้ายออกมา 2026-12-20 ตามที่เจ้าของเลือก — กันแก้ค่าเดียวกัน 2 ที่ แล้วค่าเก่าในป๊อปทับค่าใหม่)
 * API = /api/brands/shop-names · แบรนด์ใน ERP ไม่เปลี่ยน · บันทึกแล้วมีปุ่มย้อนกลับ (คืนชื่อ) · จด audit
 * ของกลาง: ERPModal · SaveButton · useToast (undo) · LoadingState / ErrorState · Icon · useT (2 ภาษา)
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { LoadingState, ErrorState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { ShopBrandNameRow, ShopHostOption } from "@/app/api/brands/shop-names/route";
import type { BrandShop } from "@/lib/shop-brand-names";

const SHOP_LABEL: Record<BrandShop, string> = { lazada: "Lazada", shopee: "Shopee", tiktok: "TikTok" };
type Names = Record<BrandShop, string>;
const EMPTY: Names = { lazada: "", shopee: "", tiktok: "" };
const SHOPS = Object.keys(EMPTY) as BrandShop[];

export function ShopBrandNamesModal({ brand, canEdit, onClose }: { brand: { id: string; name: string } | null; canEdit: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<ShopBrandNameRow[] | null>(null);
  const [opts, setOpts] = useState<ShopHostOption[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<Names>(EMPTY);
  const [orig, setOrig] = useState<Names>(EMPTY);

  const load = useCallback(async (id: string) => {
    setErr(null); setRows(null);
    try {
      const r = await apiFetch(`/api/brands/shop-names?brand_id=${encodeURIComponent(id)}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      const list = j.rows as ShopBrandNameRow[];
      const n = { ...EMPTY };
      for (const x of list) n[x.shop] = x.setting ?? "";
      setRows(list); setOpts((j.host_options ?? []) as ShopHostOption[]); setNames(n); setOrig(n);
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, [t]);
  useEffect(() => { if (brand) void load(brand.id); }, [brand, load]);

  const dirty = SHOPS.some((s) => names[s].trim() !== orig[s].trim());
  const put = async (id: string, body: { names: Partial<Record<BrandShop, string | null>> }) => {
    const r = await apiFetch("/api/brands/shop-names", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: id, ...body }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
    return j as { before: Record<BrandShop, string | null> | null; changed: boolean };
  };
  const save = async () => {
    if (!brand) return;
    try {
      const res = await put(brand.id, { names });
      const id = brand.id, label = brand.name;
      onClose();
      if (res.changed) toast.undo(t(`บันทึกชื่อบนร้านของ ${label} แล้ว`, `Saved shop brand names for ${label}`), async () => {
        try { if (res.before) await put(id, { names: res.before }); toast.success(t("ย้อนกลับแล้ว", "Undone")); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); }
      }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };

  const nameOf = (id: string) => { const o = opts.find((x) => x.id === id); return o ? t(o.name, o.name_en || o.name) : "—"; };

  return (
    <ERPModal
      open={!!brand} onClose={onClose} size="md" hasUnsavedChanges={dirty}
      title={t(`ชื่อแบรนด์บนร้าน · ${brand?.name ?? ""}`, `Brand names on shops · ${brand?.name ?? ""}`)}
      description={t("ชื่อแบรนด์ที่ส่งขึ้นแต่ละร้าน — แบรนด์ในระบบ/เว็บไซต์ไม่เปลี่ยน · เลือกว่าลงขายในร้านของแบรนด์ไหน ได้ที่การ์ด “ลงขายในร้านของแบรนด์” บนแท็บร้าน",
        "The brand name sent to each shop. The brand in the ERP and website stays the same. Pick which brand's shop to sell in on the “Sell in the shop of” card in the Shops tab.")}
      footer={canEdit ? (
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <SaveButton onSave={save} disabled={!dirty || !rows} />
        </div>
      ) : undefined}
    >
      {err ? <ErrorState title={t("โหลดชื่อบนร้านไม่สำเร็จ", "Couldn't load shop brand names")} hint={err} onRetry={() => brand && void load(brand.id)} />
        : !rows ? <LoadingState rows={3} />
        : (
          <div className="divide-y divide-slate-100">
            {rows.map((r) => {
              const auto = r.auto.noBrand ? t("ไม่มีแบรนด์ (No Brand)", "No brand") : r.auto.name ?? "—";
              const v = names[r.shop];
              const h = r.host;
              return (
                <div key={r.shop} className="grid gap-1.5 py-3 sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-3">
                  <div className="pt-0 text-sm font-medium text-slate-700 sm:pt-6">{SHOP_LABEL[r.shop]}</div>
                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <Icon name="store" />
                      {h ? t(`ลงขายในร้านของ ${nameOf(h)}`, `Sells in ${nameOf(h)}'s shop`)
                        : r.connected ? t("ลงขายในร้านของแบรนด์นี้เอง", "Sells in this brand's own shop")
                        : <span className="text-amber-700">{t("ยังไม่มีร้าน — ตั้งที่การ์ด “ลงขายในร้านของแบรนด์”", "No shop yet. Set it on the “Sell in the shop of” card.")}</span>}
                    </div>
                    <div>
                      <div className="mb-1 flex items-center gap-1 text-[11px] text-slate-500"><Icon name="tag" /> {t("ชื่อแบรนด์ที่ส่งขึ้นร้าน", "Brand name sent to the shop")}</div>
                      <div className="relative">
                        <input
                          value={v} disabled={!canEdit} maxLength={120}
                          onChange={(e) => setNames((n) => ({ ...n, [r.shop]: e.target.value }))}
                          placeholder={auto}
                          aria-label={t(`ชื่อแบรนด์บน ${SHOP_LABEL[r.shop]}`, `Brand name on ${SHOP_LABEL[r.shop]}`)}
                          className="h-9 w-full rounded-lg border border-slate-200 px-3 pr-8 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50"
                        />
                        {canEdit && v && (
                          <button type="button" onClick={() => setNames((n) => ({ ...n, [r.shop]: "" }))} title={t("ล้าง = กลับไปให้ระบบเลือก", "Clear = let the system pick")} aria-label={t("ล้างชื่อ", "Clear name")}
                            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon name="cancel" /></button>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] leading-snug text-slate-500">
                        {v.trim() ? <>{t("ส่ง", "Sends")} <b className="font-medium text-slate-700">{v.trim()}</b> · {t(`ตั้งเอง (ล้างช่อง = กลับไปอัตโนมัติ: ${auto})`, `set by you (clear = back to auto: ${auto})`)}</>
                          : <>{t("อัตโนมัติ", "Auto")}: <b className="font-medium text-slate-700">{auto}</b> · {r.auto.src}</>}
                      </div>
                      {r.shop === "shopee" && <div className="mt-0.5 flex items-start gap-1 text-[11px] text-slate-400"><Icon name="info" /> {t("Shopee รับแบรนด์ตามหมวด — ระบบหาชื่อนี้ในรายชื่อแบรนด์ของหมวดก่อนส่ง ไม่เจอ = ไม่มีแบรนด์ (ลงทะเบียนแบรนด์ในหมวดได้ที่ Seller Centre)", "Shopee accepts brands per category. The system looks this name up in the category's brand list; not found = no brand (register the brand in Seller Centre).")}</div>}
                      {r.shop === "tiktok" && <div className="mt-0.5 flex items-start gap-1 text-[11px] text-slate-400"><Icon name="info" /> {t("ใช้ค้นแบรนด์ในรายชื่อแบรนด์ของร้านบน TikTok", "Used to find the brand in the shop's TikTok brand list")}</div>}
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="pt-3 text-[11px] text-slate-400">{t("ตั้งเฉพาะสินค้าตัวเดียวได้ที่หน้าลงสินค้า (ช่องแบรนด์) — ค่าในร่างมาก่อนค่าที่ตั้งที่นี่ · ดึงออเดอร์/สต๊อกไม่เปลี่ยน (ตามบัญชีร้านที่เชื่อมอยู่)", "Set a single product on its listing page (brand field); the draft wins over this setting. Order and stock sync don't change (they follow connected shop accounts).")}</div>
          </div>
        )}
    </ERPModal>
  );
}
