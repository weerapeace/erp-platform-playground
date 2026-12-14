"use client";
/**
 * ShopeeConvertDialog — "เปลี่ยนเป็นสินค้ามีสี" (สินค้าเดี่ยวบน Shopee → มีตัวเลือก สี / สี × ไซซ์) · เปิดจากลิ้นชักสินค้าบนร้าน แท็บ "ตัวเลือก & ราคา"
 * เจ้าของเลือก 2026-12-14 "รอบ 2 · ข้อเสนอ 1, 2, 3, 5, 6, 7":
 *   1 ล็อกปุ่มส่งถ้ายังติดโปร · 2 ติ๊กเฉพาะสีที่เปิดขายในระบบ (ที่ปิดไม่ขึ้นร้าน — บอกไว้ท้ายตาราง) · 3 คัดลอกรหัสใหม่ไปผูก BigSeller
 *   5 รองรับ 2 ชั้น · 7 กล่องโปร: ชื่อโปร + คัดลอกชื่อ + ลิงก์ Seller Centre + ตรวจใหม่ · (6 ร้านอื่น = รอบถัดไป)
 * ตัวเลือก/ราคา/รูป จากแผนลงสินค้าใหม่ (ตัวช่วยลงสินค้า) · กติกา = lib/shopee-convert-plan (ตัวเดียวกับฝั่ง API)
 * ⚠️ ย้อนกลับเป็นสินค้าเดี่ยวไม่ได้ → ยืนยันแบบพิมพ์ก่อนส่ง · ชื่อ/รูป/ราคาตัวเลือกแก้ภายหลังได้ (แท็บตัวเลือก / "อัปเดตให้ตรง")
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { MoneyInput } from "@/components/money-input";
import { CopyButton } from "@/components/copy-button";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { planShopeeConvert, type ShopeeConvertWant } from "@/lib/shopee-convert-plan";
import type { ShopeeListingView } from "@/lib/shopee-listing-edit";
import type { ShopeeConvertLoadResponse, ShopeeConvertSendResponse } from "@/app/api/shopee/listing-convert/route";
import { listingImgSrc } from "./listing-images";

const CONFIRM_WORD = "ยืนยัน";
const numOrNull = (raw: string) => { const n = Number(String(raw).replace(/,/g, "")); return raw === "" || !Number.isFinite(n) ? null : n; };
const dateTh = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }) : null);

export function ShopeeConvertDialog({ open, listingId, onClose, onDone }: {
  open: boolean; listingId: string | null; onClose: () => void;
  /** ส่งสำเร็จ → มุมมองล่าสุดจาก Shopee (ให้ลิ้นชักอัปเดต) */
  onDone: (view: ShopeeListingView | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<ShopeeConvertLoadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [tierNames, setTierNames] = useState<Record<number, string>>({});
  const [valueNames, setValueNames] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, number | null>>({});
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ShopeeConvertSendResponse | null>(null);

  const reload = useCallback(() => setN((x) => x + 1), []);
  useEffect(() => {
    if (!open || !listingId) return;
    let alive = true;
    setLoading(true);
    apiFetch(`/api/shopee/listing-convert?listing_id=${encodeURIComponent(listingId)}`)
      .then((r) => r.json().catch(() => null) as Promise<ShopeeConvertLoadResponse | null>)
      .then((j) => {
        if (!alive) return;
        setData(j ?? { ok: false, item: null, dims: [], variants: [], skipped: [], promos: [], promoCheck: "synced", promoBlocked: false, sellerPromoUrl: "", sellerProductUrl: null, error: t("โหลดไม่สำเร็จ", "Couldn't load") });
        // ข้อ 2: ติ๊กทุกตัวที่ขายได้ในระบบ (ตัวที่ปิดขายไม่อยู่ในรายการ) · ตรวจใหม่ = เก็บที่ติ๊กไว้
        if (j?.ok) setPicked((cur) => (cur.size ? new Set([...cur].filter((id) => j.variants.some((v) => v.sku_id === id))) : new Set(j.variants.map((v) => v.sku_id))));
      })
      .catch(() => { if (alive) setData((d) => d ?? null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, listingId, n, t]);
  useEffect(() => { if (!open) { setData(null); setPicked(new Set()); setTierNames({}); setValueNames({}); setPrices({}); setResult(null); setN(0); } }, [open]);

  const want: ShopeeConvertWant = useMemo(() => ({ picked: [...picked], tierNames, valueNames, prices }), [picked, tierNames, valueNames, prices]);
  const plan = useMemo(() => (data?.ok && data.item ? planShopeeConvert({ view: data.item, dims: data.dims, variants: data.variants, want, promoBlocked: data.promoBlocked }) : null), [data, want]);
  const dirty = picked.size > 0 && (Object.keys(tierNames).length + Object.keys(valueNames).length + Object.keys(prices).length > 0);

  const send = async () => {
    if (!listingId) return;
    setSending(true);
    try {
      const r = await apiFetch("/api/shopee/listing-convert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listing_id: listingId, want }) });
      const j = (await r.json().catch(() => ({ ok: false, view: null, error: `HTTP ${r.status}` }))) as ShopeeConvertSendResponse;
      setAsking(false);
      if (!j.ok) { toast.error(j.error ?? t("ส่งไม่สำเร็จ", "Couldn't send"), { details: j }); if (r.status === 409 || r.status === 400) reload(); return; }
      setResult(j);
      toast.success(j.summary ?? t("เปลี่ยนเป็นสินค้ามีสีแล้ว", "Converted to a product with options"));
      onDone(j.view);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSending(false); }
  };

  const d = data;
  const dims = d?.dims ?? [];
  const nameOf = (ti: number, raw: string) => valueNames[`${ti}|${raw}`] ?? raw;
  const setName = (ti: number, raw: string, v: string) => setValueNames((m) => { const k = `${ti}|${raw}`; const next = { ...m }; if (v === raw) delete next[k]; else next[k] = v; return next; });
  const toggle = (id: string) => setPicked((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const allOn = !!d && d.variants.length > 0 && d.variants.every((v) => picked.has(v.sku_id));
  const blocked = !!d?.promoBlocked;
  const canSend = !!plan?.body && !sending && !result;
  const newSkusText = (result?.newSkus ?? plan?.newSkus ?? []).join("\n");

  const footer = result ? (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      <CopyButton value={newSkusText} label={t(`คัดลอกรหัสใหม่ ${result.newSkus?.length ?? 0} รหัส`, `Copy ${result.newSkus?.length ?? 0} new codes`)} />
      <button type="button" onClick={onClose} className="h-9 rounded-lg bg-slate-900 px-4 text-sm text-white hover:bg-slate-800">{t("เสร็จ", "Done")}</button>
    </div>
  ) : (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      {plan && plan.newSkus.length > 0 && <span className="mr-auto"><CopyButton value={newSkusText} label={t(`คัดลอกรหัสใหม่ (${plan.newSkus.length})`, `Copy new codes (${plan.newSkus.length})`)} /></span>}
      <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
      <button type="button" disabled={!canSend} onClick={() => setAsking(true)}
        title={blocked ? t("ยังติดโปรโมชัน — เอาออกก่อน", "Still in a promotion — remove it first") : plan?.errors[0] ?? undefined}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-orange-600 px-4 text-sm text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">
        <Icon name={blocked ? "lock" : "upload"} />{blocked ? t("ส่งขึ้น Shopee (ติดโปร)", "Send to Shopee (in promotion)") : t(`ส่งขึ้น Shopee · ${picked.size} ตัวเลือก`, `Send to Shopee · ${picked.size} options`)}
      </button>
    </div>
  );

  return (
    <>
      <ERPModal open={open} onClose={onClose} size="xl" storageKey="shopee-convert-dialog" hasUnsavedChanges={dirty && !result}
        title={t("เปลี่ยนเป็นสินค้ามีสี · Shopee", "Convert to a product with options · Shopee")}
        description={d?.item ? `${d.item.itemSku ?? t("ไม่มีรหัส", "no code")} · #${d.item.itemId} · ${t("ตอนนี้เป็นสินค้าเดี่ยว", "currently a single product")}` : undefined}
        footer={footer}>
        {loading && !d ? <LoadingState label={t("กำลังดึงข้อมูลจาก Shopee และระบบ…", "Loading from Shopee and the system…")} />
          : d && !d.ok ? <ErrorState title={d.error ?? t("โหลดไม่สำเร็จ", "Couldn't load")} onRetry={reload} />
          : !d ? null
          : result ? (
            <div className="space-y-3">
              <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><Icon name="check" className="mt-0.5" />{result.summary}</p>
              {(result.warnings ?? []).map((w, i) => <p key={i} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800"><Icon name="warning" className="mt-0.5 shrink-0" />{w}</p>)}
              <div className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="mb-1 font-medium text-slate-700">{t("ต่อไปทำที่ BigSeller", "Next, in BigSeller")}</div>
                <p className="text-xs text-slate-500">{t("ผูกรหัสใหม่ด้านล่างกับสต๊อก (ทุกตัวเลือกขึ้นร้านด้วยสต๊อก 0) · กดคัดลอกที่ท้ายหน้าต่าง", "Map the new codes below to stock (all options start at 0) · copy them at the bottom")}</p>
                <div className="mt-2 flex flex-wrap gap-1">{(result.newSkus ?? []).map((c) => <span key={c} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">{c}</span>)}</div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* ข้อ 7: กล่องโปร · ข้อ 1: ล็อกปุ่มส่ง */}
              {blocked && (
                <div className="rounded-lg border border-orange-200 bg-orange-50 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-orange-900">
                    <Icon name="discount" />{d.promos.length ? t(`ติดโปรโมชัน ${d.promos.length} รายการ — เอาออกก่อนถึงจะส่งได้`, `In ${d.promos.length} promotion(s) — remove before sending`) : t("Shopee บอกว่าสินค้านี้ติดโปรโมชัน — เอาออกก่อนถึงจะส่งได้", "Shopee says this product is in a promotion — remove it before sending")}
                  </div>
                  {d.promos.map((p, i) => (
                    <div key={`${p.id ?? i}`} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-white px-2.5 py-2 text-sm">
                      <div className="min-w-0">
                        <div className="truncate text-slate-800">{p.name ?? p.kind}{p.id && <span className="ml-1 font-mono text-[11px] text-slate-400">#{p.id}</span>}</div>
                        <div className="text-[11px] text-slate-500">{p.name ? p.kind : null}{p.endAt ? `${p.name ? " · " : ""}${t("ถึง", "until")} ${dateTh(p.endAt)}` : ""}</div>
                      </div>
                      {(p.name || p.id) && <CopyButton value={p.name ?? p.id ?? ""} label={t("คัดลอกชื่อโปร", "Copy promo name")} />}
                    </div>
                  ))}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <a href={d.sellerPromoUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-orange-300 bg-white px-2.5 text-xs text-orange-800 hover:bg-orange-100"><Icon name="external-link" />{t("เปิดหน้าโปรโมชันใน Seller Centre", "Open promotions in Seller Centre")}</a>
                    {d.sellerProductUrl && <a href={d.sellerProductUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-orange-200 bg-white px-2.5 text-xs text-orange-800 hover:bg-orange-100"><Icon name="external-link" />{t("เปิดสินค้านี้ใน Seller Centre", "Open this product in Seller Centre")}</a>}
                    <button type="button" onClick={reload} disabled={loading} className="inline-flex h-8 items-center gap-1 rounded-md bg-orange-600 px-2.5 text-xs text-white hover:bg-orange-700 disabled:opacity-60"><Icon name="refresh" />{loading ? t("กำลังตรวจ…", "Checking…") : t("เอาออกแล้ว · ตรวจใหม่", "Removed · check again")}</button>
                  </div>
                  {d.promoCheck === "synced" && <p className="mt-1.5 text-[11px] text-orange-700">{t("ถามรายชื่อโปรจาก Shopee ไม่ได้ — ใช้ข้อมูลที่ซิงก์ไว้ (อาจไม่ครบ)", "Couldn't ask Shopee for the promotion list — showing synced data (may be incomplete)")}</p>}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                {dims.map((dm, ti) => (
                  <label key={ti} className="flex items-center gap-1.5 text-slate-600">{t(`ชั้นที่ ${ti + 1}`, `Tier ${ti + 1}`)}
                    <input value={tierNames[ti] ?? dm.name} onChange={(e) => setTierNames((m) => ({ ...m, [ti]: e.target.value }))} className="h-8 w-28 rounded-md border border-slate-200 px-2 text-sm" aria-label={t(`ชื่อชั้นที่ ${ti + 1}`, `Tier ${ti + 1} name`)} />
                  </label>
                ))}
                <span className="text-xs text-slate-500">{t(`ติ๊ก ${picked.size}/${d.variants.length}`, `${picked.size}/${d.variants.length} ticked`)}</span>
                {d.variants.length > 1 && <button type="button" onClick={() => setPicked(allOn ? new Set() : new Set(d.variants.map((v) => v.sku_id)))} className="text-xs text-violet-700 underline">{allOn ? t("ไม่ติ๊กทั้งหมด", "Untick all") : t("ติ๊กทั้งหมด", "Tick all")}</button>}
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200">
                <div className="hidden grid-cols-[1.5rem_2.5rem_minmax(0,1fr)_9rem_7rem] gap-2 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500 sm:grid">
                  <span /><span>{t("รูป", "Image")}</span><span>{dims.map((dm, ti) => tierNames[ti] ?? dm.name).join(" / ") || t("ตัวเลือก", "Option")}</span><span>{t("รหัส SKU", "SKU code")}</span><span className="text-right">{t("ราคาตั้ง", "Price")}</span>
                </div>
                {d.variants.map((v) => {
                  const on = picked.has(v.sku_id);
                  const price = v.sku_id in prices ? prices[v.sku_id] : v.price;
                  return (
                    <div key={v.sku_id} className={`flex flex-wrap items-center gap-2 border-t border-slate-100 px-2.5 py-2 first:border-t-0 sm:grid sm:grid-cols-[1.5rem_2.5rem_minmax(0,1fr)_9rem_7rem] ${on ? "" : "opacity-60"}`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(v.sku_id)} aria-label={v.code} />
                      {v.image_ref ? <img src={listingImgSrc(v.image_ref, 120)} alt="" className="h-9 w-9 rounded object-cover" /> : <div className="h-9 w-9 rounded border border-dashed border-slate-200" />}
                      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                        {dims.map((dm, ti) => {
                          const raw = v.attrs[dm.name] ?? "";
                          return <input key={ti} value={nameOf(ti, raw)} disabled={!on} onChange={(e) => setName(ti, raw, e.target.value)} aria-label={tierNames[ti] ?? dm.name}
                            className={`h-8 min-w-0 rounded-md border px-2 text-sm ${ti === 0 ? "flex-1" : "w-20"} ${nameOf(ti, raw) !== raw ? "border-violet-400 bg-violet-50" : "border-slate-200"}`} />;
                        })}
                      </div>
                      <span className="font-mono text-[11px] text-slate-600 sm:text-xs">{v.code}</span>
                      <MoneyInput value={price ?? null} onChange={(raw) => setPrices((m) => ({ ...m, [v.sku_id]: numOrNull(raw) }))}
                        className={`ml-auto h-8 w-24 rounded-md border px-2 text-right text-sm sm:ml-0 sm:w-full ${price !== v.price ? "border-violet-400 bg-violet-50" : "border-slate-200"}`} />
                    </div>
                  );
                })}
                {!d.variants.length && <p className="px-3 py-4 text-center text-sm text-slate-500">{t("ไม่มี SKU ที่ขายได้ในระบบ", "No sellable SKUs in the system")}</p>}
              </div>
              {d.skipped.length > 0 && (
                <p className="text-xs text-slate-500">{t(`ไม่ขึ้นร้าน ${d.skipped.length} รหัส: `, `Not sent (${d.skipped.length}): `)}{d.skipped.map((s) => `${s.code} (${s.reason})`).join(" · ")}</p>
              )}

              {plan && plan.errors.filter((e) => !blocked || !e.includes("โปร")).map((e, i) => <p key={`e${i}`} className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700"><Icon name="alert-circle" className="mt-0.5 shrink-0" />{e}</p>)}
              {plan && plan.warnings.map((w, i) => <p key={`w${i}`} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800"><Icon name="warning" className="mt-0.5 shrink-0" />{w}</p>)}
              <p className="text-xs text-slate-500">
                {t("หลังส่ง: ทุกตัวเลือกเริ่มที่สต๊อก 0 (BigSeller เติมให้เมื่อผูกรหัส) · ชื่อ/รูป/ราคาตัวเลือกแก้ภายหลังได้ · ", "After sending: every option starts at stock 0 (BigSeller fills it once codes are mapped) · names/images/prices can be edited later · ")}
                <b className="font-medium text-rose-700">{t("เปลี่ยนกลับเป็นสินค้าเดี่ยวไม่ได้", "It can't be turned back into a single product")}</b>
              </p>
            </div>
          )}
      </ERPModal>
      <ConfirmDialog open={asking} onClose={() => setAsking(false)} onConfirm={() => void send()} loading={sending} variant="danger" requireTyped={CONFIRM_WORD}
        title={t("เปลี่ยนเป็นสินค้ามีตัวเลือกบน Shopee?", "Convert to a product with options on Shopee?")}
        confirmText={t("ส่งขึ้น Shopee", "Send to Shopee")}
        message={(
          <div className="space-y-1.5 text-sm">
            <p>{plan?.tiers.map((x) => `${x.name} ${x.values.length}`).join(" × ")} · {t(`${plan?.rows.length ?? 0} ตัวเลือก`, `${plan?.rows.length ?? 0} options`)}</p>
            <p className="text-rose-700">{t("ย้อนกลับเป็นสินค้าเดี่ยวไม่ได้ · รหัสเดิมจะไม่ใช้แล้ว · สต๊อกเริ่ม 0", "Can't be undone · the old code stops being used · stock starts at 0")}</p>
            <p className="text-slate-500">{t(`พิมพ์ “${CONFIRM_WORD}” เพื่อส่ง`, `Type “${CONFIRM_WORD}” to send`)}</p>
          </div>
        )} />
    </>
  );
}
