"use client";

/**
 * ขั้น "สต๊อก" ในตัวช่วยลงสินค้า (เจ้าของเลือก 2026-12-07 แบบ A + ข้อ 1, 2, 4)
 * --------------------------------------------------------------------------
 *   1) หลังลงร้านเสร็จ ต่อร้าน: ปิดไว้ก่อน / เปิดขายเลย (TikTok: ร่างใน Seller Center / เปิดขายเลย)
 *   2) ตารางยอดที่จะใส่ขึ้นร้าน ต่อสินค้า = ยอดพร้อมขายจากสต๊อกรวม (คลังออนไลน์ − รอส่ง − ยอดกันไว้ของร้าน)
 *      ป้าย พร้อม / หมด / ยังไม่ตั้ง / ชุด (คิดจากชิ้น) · ร้านที่เปิดขายไม่ได้ (ยอด 0 ทั้งหมด · TikTok ขาดบางตัว) บอกว่าจะลงแบบไหนแทน
 *   3) ข้อ 1: "เพิ่มสต๊อก" ในหน้านี้เลย = ป๊อปปรับสต๊อกกลาง (StockAdjustModal · ลงสมุดสต๊อกกลาง · ย้อนได้จากแจ้งผล)
 *      ไม่มีสิทธิ์ stock.adjust = ปุ่มพาไปหน้าสต๊อกรวม + "โหลดยอดใหม่"
 *   ข้อมูล = GET /api/platform-listing/open-stock (อ่านอย่างเดียว) · ตอนลงจริง ตัวส่งของแต่ละร้านคิดยอดใหม่อีกรอบ (ไม่เชื่อยอดจากหน้าจอ)
 *   ของกลาง: MiniTable · StockAdjustModal · LoadingState/ErrorState · กติกา lib/listing-open-stock
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { LoadingState, ErrorState } from "@/components/state-views";
import { StockAdjustModal, type AdjustRow } from "@/components/online-stock/adjust-modal";
import { useMediaQuery } from "@/lib/use-media-query";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { OPEN_STOCK_ADJUST_HREF, OPEN_STOCK_ADJUST_NOTE, OPEN_STOCK_ADJUST_REASON, OPEN_STOCK_ADJUST_SOURCE, afterDisplayLabels, isOpenStockShop, openStockFallbackLabel, openStockSummaryUi, type OpenStockApiParent, type OpenStockApiRow } from "@/lib/listing-open-stock";
import type { AfterDisplay } from "@/lib/platform-add-plan";

export type OpenStockShopRef = { code: string; name_th: string; icon_key: string | null };
export type OpenStockParentRef = { id: string; code: string; name: string | null };

const n0 = (n: number) => n.toLocaleString("th-TH");
const API_CHUNK = 50;   // ตรงกับ MAX_PARENTS ของ API

/** ตัวเลือก ปิดไว้ก่อน / เปิดขายเลย ของร้านหนึ่ง (ปุ่มกลม) */
export function DisplayChoice({ code, value, onChange, label }: { code: string; value: AfterDisplay; onChange: (v: AfterDisplay) => void; label: string }) {
  const t = useT();
  const l = afterDisplayLabels(code);
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t(`${label}: หลังลงร้านเสร็จ`, `${label}: after listing`)}>
      {(["hide", "onsale"] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs ${value === v ? (v === "onsale" ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-violet-400 bg-violet-50 text-violet-800") : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
          <span className={`h-3 w-3 shrink-0 rounded-full border ${value === v ? `border-[4px] ${v === "onsale" ? "border-emerald-600" : "border-violet-600"}` : "border-slate-300"}`} />{l[v]}
        </button>
      ))}
    </div>
  );
}

type RowStatus = "ready" | "zero" | "unset";
const statusOf = (r: OpenStockApiRow, send: number): RowStatus => (r.on_hand == null ? "unset" : send >= 1 ? "ready" : "zero");
const statusChip = (s: RowStatus): { label: string; cls: string } => ({
  ready: { label: tr("พร้อม", "Ready"), cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  zero: { label: tr("หมด", "Out"), cls: "bg-amber-50 text-amber-800 border-amber-200" },
  unset: { label: tr("ยังไม่ตั้ง", "Not set"), cls: "bg-rose-50 text-rose-700 border-rose-200" },
})[s];

/** โหลดยอดของหลายสินค้า (แบ่งรอบละ 50) */
async function fetchOpenStock(parentIds: string[], shops: string[]): Promise<OpenStockApiParent[]> {
  const out: OpenStockApiParent[] = [];
  for (let i = 0; i < parentIds.length; i += API_CHUNK) {
    const q = new URLSearchParams({ parent_ids: parentIds.slice(i, i + API_CHUNK).join(","), shops: shops.join(",") });
    const j = await apiFetch(`/api/platform-listing/open-stock?${q}`).then((r) => r.json()) as { parents?: OpenStockApiParent[]; error?: string | null };
    if (j.error) throw new Error(j.error);
    out.push(...(j.parents ?? []));
  }
  return out;
}

export function OpenStockStep({ parents, shops, displayOf, setDisplayOf, onData }: {
  /** สินค้าที่จะลงจริง (ตัวที่ข้าม/บันทึกร่างไม่ต้องส่งมา) */
  parents: OpenStockParentRef[];
  /** ร้านที่ลงจริงรอบนี้ */
  shops: OpenStockShopRef[];
  displayOf: (code: string) => AfterDisplay;
  setDisplayOf: (code: string, v: AfterDisplay) => void;
  /** ยอดล่าสุด (ให้ขั้นยืนยัน/ผลลัพธ์ใช้สรุป) */
  onData?: (rows: OpenStockApiParent[]) => void;
}) {
  const t = useT();
  const { can } = useAuth();
  const canAdjust = can("stock.adjust" as Parameters<typeof can>[0]);
  const wide = useMediaQuery("(min-width: 640px)");
  const stockShops = useMemo(() => shops.filter((s) => isOpenStockShop(s.code)), [shops]);
  const parentKey = parents.map((p) => p.id).join(",");
  const shopKey = stockShops.map((s) => s.code).join(",");
  const [data, setData] = useState<OpenStockApiParent[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [adjust, setAdjust] = useState<AdjustRow[] | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!parentKey || !shopKey) { setData([]); onData?.([]); return; }
    setLoading(true); setErr(null);
    try {
      const rows = await fetchOpenStock(parentKey.split(","), shopKey.split(","));
      setData(rows); onData?.(rows);
    } catch (e) { setErr((e as Error).message || tr("โหลดยอดสต๊อกไม่สำเร็จ", "Could not load stock")); }
    finally { setLoading(false); }
  }, [parentKey, shopKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const onsaleShops = stockShops.filter((s) => displayOf(s.code) === "onsale");
  // คอลัมน์ "ใส่ขึ้นร้าน": ยอดเท่ากันทุกร้านที่เปิดขาย = คอลัมน์เดียว · ยอดกันไว้ต่างกัน = แยกต่อร้าน
  const colShops = onsaleShops.length ? onsaleShops : stockShops;
  const uniform = (data ?? []).every((p) => p.rows.every((r) => colShops.every((s) => (r.send[s.code] ?? 0) === (r.send[colShops[0]?.code ?? ""] ?? 0))));
  const firstShop = colShops[0]?.code ?? "";

  // สินค้าที่มีปัญหา (มีตัวที่ยังไม่มียอด) กางไว้ก่อน · สินค้าน้อย (≤ 3) กางทั้งหมด
  useEffect(() => {
    if (!data) return;
    setOpen(new Set(data.filter((p) => data.length <= 3 || p.rows.some((r) => statusOf(r, r.send[firstShop] ?? 0) !== "ready")).map((p) => p.parent_id)));
  }, [data]);   // eslint-disable-line react-hooks/exhaustive-deps

  const emptyRowsOf = (p: OpenStockApiParent) => p.rows.filter((r) => !r.is_set && statusOf(r, r.send[firstShop] ?? 0) !== "ready");
  const allEmpty = (data ?? []).flatMap(emptyRowsOf);
  const toAdjust = (rs: OpenStockApiRow[]): AdjustRow[] => rs.map((r) => ({ sku_id: r.sku_id, code: r.code, erp: r.on_hand }));

  const columns: MiniColumn<OpenStockApiRow>[] = [
    { key: "opt", header: t("ตัวเลือก", "Option"), width: "1.6fr", cell: (r) => (
      <div className="min-w-0">
        <div className="truncate">{r.label || r.code}</div>
        <div className="font-mono text-[11px] text-slate-400">{r.code}{r.is_set ? t(" · ชุด (คิดจากชิ้น)", " · set (from its pieces)") : ""}</div>
      </div>
    ) },
    { key: "on_hand", header: t("คลังออนไลน์", "Online stock"), align: "right", width: "6rem", cell: (r) => r.on_hand == null ? <span className="text-slate-300">—</span> : <span className="tabular-nums">{n0(r.on_hand)}</span> },
    ...(wide ? [{ key: "pending", header: t("รอส่ง", "To ship"), align: "right", width: "5rem", cell: (r: OpenStockApiRow) => r.on_hand == null ? <span className="text-slate-300">—</span> : <span className="tabular-nums text-slate-500">{n0(r.pending)}</span> } as MiniColumn<OpenStockApiRow>] : []),
    ...(uniform || !wide
      ? [{ key: "send", header: t("ใส่ขึ้นร้าน", "Send to shop"), align: "right", width: "6rem", cell: (r: OpenStockApiRow) => <span className="font-medium tabular-nums">{n0(r.send[firstShop] ?? 0)}</span> } as MiniColumn<OpenStockApiRow>]
      : colShops.map((s) => ({ key: `send_${s.code}`, header: s.name_th, align: "right", width: "5.5rem", cell: (r: OpenStockApiRow) => <span className="font-medium tabular-nums">{n0(r.send[s.code] ?? 0)}</span> }) as MiniColumn<OpenStockApiRow>)),
    { key: "st", header: "", width: "5.5rem", align: "right", cell: (r) => { const c = statusChip(statusOf(r, r.send[firstShop] ?? 0)); return <span className={`inline-flex h-6 items-center rounded-full border px-2 text-[11px] ${c.cls}`}>{c.label}</span>; } },
  ];

  return (
    <div className="space-y-4 text-sm">
      {/* 1) หลังลงร้านเสร็จ ต่อร้าน */}
      <section className="space-y-2">
        <div className="text-xs font-medium text-slate-500">{t("หลังลงร้านเสร็จ", "After listing")}</div>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {stockShops.map((s) => {
            const bad = displayOf(s.code) === "onsale" ? (data ?? []).filter((p) => p.plans[s.code] && !p.plans[s.code].canOpen) : [];
            return (
              <div key={s.code} className="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium"><PlatformIcon code={s.code} iconKey={s.icon_key} size={16} />{s.name_th}</span>
                <DisplayChoice code={s.code} value={displayOf(s.code)} onChange={(v) => setDisplayOf(s.code, v)} label={s.name_th} />
                {bad.length > 0 && (
                  <p className="basis-full text-xs text-amber-800">
                    <Icon name="warning" /> {bad.length === (data ?? []).length && bad.length > 1 ? t("ทุกสินค้า", "All products") : bad.slice(0, 3).map((p) => p.code).join(", ") + (bad.length > 3 ? t(` และอีก ${bad.length - 3}`, ` and ${bad.length - 3} more`) : "")}: {bad[0].plans[s.code].reason} — {openStockFallbackLabel(s.code)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {!onsaleShops.length && <p className="text-xs text-slate-500">{t("ไม่ได้เลือกเปิดขาย — ลงแบบปิดไว้ (ไม่ใส่สต๊อกขึ้นร้าน) · ดูยอดด้านล่างไว้ก่อนได้", "Not opening for sale — listed as hidden (no stock sent) · you can still check the stock below")}</p>}
      </section>

      {/* 2) ยอดที่จะใส่ขึ้นร้าน */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 text-xs text-slate-500">{t("ยอดที่จะใส่ = ยอดพร้อมขายจากสต๊อกรวม (คลังออนไลน์ − รอส่ง − ยอดกันไว้ของร้าน) · ตอนลงจริงระบบคิดยอดใหม่อีกรอบ", "Stock to send = sellable stock (online stock − to ship − reserved for the shop) · it is calculated again when listing")}</div>
          {allEmpty.length > 0 && (canAdjust ? (
            <button type="button" onClick={() => setAdjust(toAdjust(allEmpty))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-xs text-white hover:bg-violet-700"><Icon name="add" />{t("เพิ่มสต๊อก", "Add stock")} ({n0(allEmpty.length)})</button>
          ) : (
            <a href={OPEN_STOCK_ADJUST_HREF} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50"><Icon name="open" />{t("ไปเพิ่มที่หน้าสต๊อกรวม", "Add it on the stock page")}</a>
          ))}
          <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50 disabled:opacity-50"><Icon name="refresh" className={loading ? "animate-spin" : ""} />{t("โหลดยอดใหม่", "Reload stock")}</button>
        </div>
        {!canAdjust && allEmpty.length > 0 && <p className="text-[11px] text-slate-400">{t("คุณไม่มีสิทธิ์ปรับสต๊อก — ให้ผู้ดูแลสต๊อกเพิ่มยอด แล้วกด \"โหลดยอดใหม่\"", "You can't adjust stock — ask the stock manager to add it, then press \"Reload stock\"")}</p>}

        {err ? <ErrorState title={t("โหลดยอดสต๊อกไม่สำเร็จ", "Could not load stock")} hint={err} onRetry={() => void load()} retrying={loading} />
          : !data ? <LoadingState label={t("กำลังคิดยอดสต๊อก...", "Calculating stock...")} />
          : !data.length ? <p className="text-xs text-slate-500">{t("ไม่มีสินค้าที่จะลงจริงรอบนี้", "No products to list this time")}</p>
          : (
            <div className="space-y-2">
              {data.map((p) => {
                const ref = parents.find((x) => x.id === p.parent_id);
                const empty = emptyRowsOf(p);
                const plan = firstShop ? p.plans[firstShop] : null;
                const isOpen = open.has(p.parent_id);
                return (
                  <div key={p.parent_id} className="rounded-xl border border-slate-200">
                    <button type="button" onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(p.parent_id)) n.delete(p.parent_id); else n.add(p.parent_id); return n; })}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left" aria-expanded={isOpen}>
                      <Icon name={isOpen ? "chevron-down" : "chevron-right"} />
                      <span className="min-w-0 flex-1 truncate"><span className="font-medium">{p.code}</span>{ref?.name ? <span className="text-slate-500"> · {ref.name}</span> : null}</span>
                      {plan && <span className={`shrink-0 text-xs ${plan.total > 0 ? "text-slate-500" : "text-rose-700"}`}>{openStockSummaryUi(plan)}</span>}
                    </button>
                    {isOpen && (
                      <div className="space-y-2 border-t border-slate-100 px-3 py-2">
                        {empty.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                            <Icon name="warning" />
                            <span className="min-w-0 flex-1">{t(`${n0(empty.length)} ใน ${n0(p.rows.length)} ตัวเลือกยังไม่มียอด — เพิ่มสต๊อกก่อน แล้วระบบลงตามยอดที่มี (ตัวที่ยอด 0 ลงไปด้วยแต่ขึ้น "หมด")`, `${n0(empty.length)} of ${n0(p.rows.length)} options have no stock — add stock first and it is listed as is (options with 0 are listed but show as sold out)`)}</span>
                            {canAdjust && <button type="button" onClick={() => setAdjust(toAdjust(empty))} className="h-7 rounded-md border border-amber-300 bg-white px-2 hover:bg-amber-100">{t("เพิ่มสต๊อกตัวนี้", "Add stock for this")}</button>}
                          </div>
                        )}
                        {p.rows.some((r) => r.is_set) && <p className="text-[11px] text-slate-500">{t("ชุดสินค้า: ยอดคิดจากชิ้นในชุด — เพิ่มสต๊อกที่ชิ้น ไม่ใช่ที่ชุด", "Product set: stock comes from its pieces — add stock to the pieces, not the set")}</p>}
                        <MiniTable rows={p.rows} rowKey={(r) => r.sku_id} columns={columns} dense hideToolbar emptyText={t("ไม่มีตัวเลือกที่ขายได้ (ปิดใช้/ไม่ขายทั้งหมด)", "No sellable options (all disabled or not for sale)")} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
      </section>

      {adjust && (
        <StockAdjustModal rows={adjust} defaultReason={OPEN_STOCK_ADJUST_REASON} defaultMode="add" defaultNote={OPEN_STOCK_ADJUST_NOTE} source={OPEN_STOCK_ADJUST_SOURCE} onClose={() => setAdjust(null)} onDone={() => void load()} />
      )}
    </div>
  );
}
