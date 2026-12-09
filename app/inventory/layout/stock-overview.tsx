"use client";

/**
 * แท็บ "ภาพรวมคลัง" ในหน้าคลังสินค้า (ผัง) — ย้ายมาจาก /inventory/map เดิม (เจ้าของเลือกแบบ A · 2026-12-09)
 * ภาพการไหลของสต๊อกตามโซน ซัพพลายเออร์ → RAW → WIP → FG → ขาย · ของเสีย → SCRAP · โกดังขาย
 * เพิ่ม: การ์ดโซนบอก "วางในช่องแล้ว / ยังไม่มีช่อง" + ปุ่ม "ดูในผัง 3D" · รายการสินค้าในโซนมีคอลัมน์ "อยู่ช่องไหน" (กดพาไปช่อง)
 * ราคาทุน: ไม่มีสิทธิ์ products.cost.view = ไม่เห็นมูลค่า (เซิร์ฟเวอร์ตัดเป็น 0 ด้วย)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { LoadingState, ErrorState } from "@/components/state-views";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { WhBinLoc } from "@/lib/warehouse-layout";
import type { ZoneSummary } from "@/app/api/inventory/zones/route";
import type { StockBalance, BalancesResponse } from "@/app/api/inventory/balances/route";

const fmtQty = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const fmtMoney = (n: number) => "฿" + Number(n || 0).toLocaleString("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 0 });

// สไตล์ต่อประเภทโซน (kind)
const KIND: Record<string, { dot: string; bg: string; ring: string; text: string }> = {
  raw:     { dot: "bg-amber-500",   bg: "bg-amber-50",   ring: "border-amber-300",   text: "text-amber-800" },
  wip:     { dot: "bg-blue-500",    bg: "bg-blue-50",    ring: "border-blue-300",    text: "text-blue-800" },
  fg:      { dot: "bg-emerald-500", bg: "bg-emerald-50", ring: "border-emerald-300", text: "text-emerald-800" },
  scrap:   { dot: "bg-red-500",     bg: "bg-red-50",     ring: "border-red-300",     text: "text-red-800" },
  sales:   { dot: "bg-indigo-500",  bg: "bg-indigo-50",  ring: "border-indigo-300",  text: "text-indigo-800" },
  general: { dot: "bg-slate-400",   bg: "bg-slate-50",   ring: "border-slate-300",   text: "text-slate-700" },
};

type LocatedResponse = { error: string | null; placed?: Record<string, number>; bins?: WhBinLoc[] };

export function StockOverview({ zones, loading, error, onReload, canCost, onShowIn3D, onGoBin }: {
  zones: ZoneSummary[]; loading: boolean; error: string | null; onReload: () => void; canCost: boolean;
  /** ปุ่ม "ดูในผัง 3D" ของการ์ดโซน → สลับแท็บ + กรองผังเฉพาะโซนนั้น */
  onShowIn3D: (zoneId: string) => void;
  /** กดรหัสช่องในรายการสินค้า → เปิดผัง 3D ที่ช่องนั้น */
  onGoBin: (code: string) => void;
}) {
  // ยอดที่วางในช่องแล้ว ต่อโซน (โหลดแยก ไม่ถ่วงยอดหลัก · โหลดไม่ได้ = ไม่โชว์บรรทัดนี้)
  const [placed, setPlaced] = useState<Record<string, number> | null>(null);
  const loadPlaced = useCallback(async () => {
    try {
      const json: LocatedResponse = await (await apiFetch("/api/inventory/layout?located=all")).json();
      setPlaced(json.error ? null : json.placed ?? {});
    } catch { setPlaced(null); }
  }, []);
  useEffect(() => { void loadPlaced(); }, [loadPlaced]);
  const reload = () => { onReload(); void loadPlaced(); };

  // drill: คลิกโซน → รายการสินค้าในโซน + อยู่ช่องไหน
  const [drill, setDrill] = useState<ZoneSummary | null>(null);
  const [drillRows, setDrillRows] = useState<StockBalance[]>([]);
  const [drillBins, setDrillBins] = useState<WhBinLoc[] | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);
  const [openSku, setOpenSku] = useState<string | null>(null);
  const openDrill = useCallback(async (z: ZoneSummary) => {
    setDrill(z); setDrillRows([]); setDrillBins(null); setOpenSku(null); setDrillLoading(true);
    const [bal, loc] = await Promise.allSettled([
      apiFetch(`/api/inventory/balances?warehouse_id=${z.id}`).then((r) => r.json() as Promise<BalancesResponse>),
      apiFetch(`/api/inventory/layout?located=${z.id}`).then((r) => r.json() as Promise<LocatedResponse>),
    ]);
    setDrillRows(bal.status === "fulfilled" && !bal.value.error ? bal.value.data : []);
    setDrillBins(loc.status === "fulfilled" && !loc.value.error ? loc.value.bins ?? [] : null);
    setDrillLoading(false);
  }, []);
  const binsOf = useMemo(() => {
    const m = new Map<string, WhBinLoc[]>();
    for (const b of drillBins ?? []) { const a = m.get(b.sku_id) ?? []; a.push(b); m.set(b.sku_id, a); }
    return m;
  }, [drillBins]);
  const goBin = (code: string) => { setDrill(null); onGoBin(code); };

  const byKind = (kind: string) => zones.find((z) => z.kind === kind) ?? null;
  const salesZones = zones.filter((z) => z.kind === "sales");
  const totalValue = zones.filter((z) => z.kind !== "general").reduce((s, z) => s + z.total_value, 0);

  // การ์ดโซน: กดตัวการ์ด = ดูรายการ · ปุ่มล่าง = ดูในผัง 3D
  const ZoneCard = ({ z, sub }: { z: ZoneSummary | null; sub?: string }) => {
    const st = KIND[z?.kind ?? "general"] ?? KIND.general;
    const neg = (z?.total_qty ?? 0) < 0;
    const inBin = z && placed ? placed[z.id] ?? 0 : null;
    const noBin = z && inBin != null ? Math.max(0, Math.round(((z.total_qty ?? 0) - inBin) * 1000) / 1000) : null;
    return (
      <div className={`min-w-[150px] flex-1 rounded-2xl border ${st.ring} ${st.bg} transition-shadow hover:shadow-md ${z ? "" : "opacity-60"}`}>
        <button type="button" onClick={() => z && openDrill(z)} disabled={!z} className="w-full p-3 pb-2 text-left">
          <div className="flex items-center justify-between">
            <span className={`h-3 w-3 rounded-full ${st.dot}`} aria-hidden />
            <span className="font-mono text-[10px] text-slate-400">{z?.code}</span>
          </div>
          <div className={`mt-1 text-sm font-semibold leading-tight ${st.text}`}>{z?.name ?? "—"}</div>
          {sub && <div className="text-[10px] text-slate-400">{sub}</div>}
          <div className="mt-2 flex items-baseline gap-1">
            <span className={`text-xl font-bold tabular-nums ${neg ? "text-red-600" : st.text}`}>{fmtQty(z?.total_qty ?? 0)}</span>
            <span className="text-[10px] text-slate-400">ชิ้น</span>
          </div>
          <div className="mt-0.5 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">{z?.sku_count ?? 0} SKU</span>
            {canCost && (z?.total_value ?? 0) > 0 && <span className="font-mono text-[11px] text-slate-500">{fmtMoney(z!.total_value)}</span>}
          </div>
          {inBin != null && noBin != null && ((z?.total_qty ?? 0) > 0 || inBin > 0) && (
            <div className="mt-1 text-[11px] leading-snug">
              <span className="text-emerald-700">วางในช่องแล้ว {fmtQty(inBin)}</span>
              <span className="text-slate-400"> · </span>
              <span className={noBin > 0 ? "text-amber-700" : "text-slate-400"}>ยังไม่มีช่อง {fmtQty(noBin)}</span>
            </div>
          )}
          {neg && <div className="mt-1 flex items-center gap-1 text-[10px] text-red-600"><Icon name="alert-triangle" />ติดลบ = ต้องซื้อ/รับของ</div>}
        </button>
        {z && (
          <button type="button" onClick={() => onShowIn3D(z.id)} className="flex w-full items-center gap-1 border-t border-black/5 px-3 py-1.5 text-left text-[11px] text-blue-700 hover:bg-white/60">
            <Icon name="cube" />ดูในผัง 3D
          </button>
        )}
      </div>
    );
  };

  // ลูกศรเชื่อม + จุดวิ่ง (animation)
  const Flow = ({ label, effect, color }: { label: string; effect: string; color: string }) => (
    <div className="flex min-w-[68px] flex-col items-center justify-center self-center px-1">
      <span className="whitespace-nowrap text-[11px] text-slate-600">{label}</span>
      <div className="relative my-1.5 h-[3px] w-full rounded bg-slate-200">
        <span className="wh-dot absolute -top-[3.5px] h-[9px] w-[9px] rounded-full" style={{ background: color }} />
      </div>
      <span className="whitespace-nowrap text-[10px] text-slate-400">{effect}</span>
    </div>
  );
  const DownFlow = ({ label, tone }: { label: string; tone?: "out" }) => (
    <div className={`flex items-center gap-2 py-0.5 pl-4 text-[11px] ${tone === "out" ? "text-orange-700" : "text-slate-500"}`}><Icon name="chevron-down" />{label}</div>
  );
  const Endpoint = ({ icon, label }: { icon: string; label: string }) => (
    <div className="flex min-w-[76px] flex-col items-center justify-center gap-1 self-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-2xl text-slate-500"><Icon name={icon} /></div>
      <span className="text-[11px] text-slate-500">{label}</span>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6">
      <style>{`@keyframes whflow{0%{left:0;opacity:0}15%{opacity:1}85%{opacity:1}100%{left:calc(100% - 9px);opacity:0}} .wh-dot{animation:whflow 2.6s linear infinite}`}</style>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">การไหลของสต๊อกตามโซน — กดการ์ดเพื่อดูรายการสินค้า · "ดูในผัง 3D" = เห็นชั้นวางของโซนนั้น</p>
        <div className="flex items-center gap-2">
          <a href="/inventory" className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="package" />รายการสต๊อก</a>
          <button type="button" onClick={reload} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="refresh" />รีเฟรช</button>
        </div>
      </div>
      {canCost && <p className="mb-4 text-xs text-slate-400">มูลค่ารวมทุกโซน: <span className="font-mono font-semibold text-slate-600">{fmtMoney(totalValue)}</span></p>}

      {error ? (
        <ErrorState title="โหลดภาพรวมคลังไม่ได้" hint={error} onRetry={reload} />
      ) : loading ? (
        <LoadingState label="กำลังโหลดภาพรวมคลัง…" boxClassName="py-16 text-center text-slate-400" />
      ) : (
        <>
          {/* วงจรผลิตหลัก — มือถือ: การ์ดเรียงลงพร้อมลูกศร · จอใหญ่: เรียงแนวนอน */}
          <div className="flex flex-col gap-1 md:hidden">
            <DownFlow label="ซัพพลายเออร์ → รับของ" />
            <ZoneCard z={byKind("raw")} />
            <DownFlow label="จ่ายงาน (RAW → WIP)" />
            <ZoneCard z={byKind("wip")} />
            <DownFlow label="รับเข้า QC (WIP → FG)" />
            <ZoneCard z={byKind("fg")} sub="= โกดัง QC" />
            <DownFlow label="ขาย → ลูกค้า" tone="out" />
          </div>
          <div className="hidden overflow-x-auto pb-2 md:block">
            <div className="flex min-w-[900px] items-stretch gap-1">
              <Endpoint icon="truck" label="ซัพพลายเออร์" />
              <Flow label="รับของ" effect="+ วัตถุดิบ" color="#1D9E75" />
              <ZoneCard z={byKind("raw")} />
              <Flow label="จ่ายงาน" effect="RAW → WIP" color="#1D9E75" />
              <ZoneCard z={byKind("wip")} />
              <Flow label="รับเข้า QC" effect="WIP → FG" color="#1D9E75" />
              <ZoneCard z={byKind("fg")} sub="= โกดัง QC" />
              <Flow label="ขาย" effect="− ตัดออก" color="#D85A30" />
              <Endpoint icon="shopping-cart" label="ลูกค้า" />
            </div>
          </div>

          {/* โซนรอง: ของเสีย + โกดังขาย */}
          <div className="mt-6">
            <div className="mb-2 text-xs text-slate-400">โซนปลายทางอื่น ๆ</div>
            <div className="flex flex-wrap gap-3">
              <div className="min-w-[150px] max-w-[230px] flex-1"><ZoneCard z={byKind("scrap")} sub="ของเสียจาก QC" /></div>
              {salesZones.map((z) => (
                <div key={z.id} className="min-w-[150px] max-w-[230px] flex-1"><ZoneCard z={z} sub="ส่งออกจาก QC" /></div>
              ))}
              {salesZones.length === 0 && <div className="self-center text-xs text-slate-300">— ยังไม่มีคลังขาย —</div>}
            </div>
          </div>
        </>
      )}

      {/* drill: รายการสินค้าในโซน + อยู่ช่องไหน */}
      <ERPModal open={drill !== null} onClose={() => setDrill(null)} size="lg"
        title={drill ? drill.name : ""}
        description={drill ? `${drill.sku_count} SKU · ${fmtQty(drill.total_qty)} ชิ้น` : undefined}>
        {drillLoading ? (
          <LoadingState />
        ) : drillRows.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">ไม่มีสินค้าในโซนนี้</div>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            {drillBins === null && <p className="mx-2 mb-2 text-xs text-amber-700">โหลดที่อยู่ช่องไม่ได้ — ยอดยังถูกต้อง แต่คอลัมน์ "อยู่ช่องไหน" ว่างไว้ก่อน</p>}
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] text-slate-400">
                  <th className="px-2 py-1.5 text-left font-medium">SKU</th>
                  <th className="px-2 py-1.5 text-left font-medium">สินค้า</th>
                  <th className="px-2 py-1.5 text-right font-medium">คงเหลือ</th>
                  <th className="px-2 py-1.5 text-left font-medium">อยู่ช่องไหน</th>
                  {canCost && <th className="px-2 py-1.5 text-right font-medium">มูลค่า</th>}
                </tr>
              </thead>
              <tbody>
                {drillRows.map((b) => {
                  const bins = binsOf.get(b.product_id) ?? [];
                  const open = openSku === b.product_id;
                  return (
                    <tr key={b.product_id} className="border-b border-slate-50 align-top">
                      <td className="px-2 py-1.5 font-mono text-[11px] text-slate-500">{b.product_sku}</td>
                      <td className="px-2 py-1.5">{b.product_name}</td>
                      <td className={`px-2 py-1.5 text-right font-mono tabular-nums ${b.qty_on_hand < 0 ? "text-red-600" : "text-slate-700"}`}>{fmtQty(b.qty_on_hand)}</td>
                      <td className="px-2 py-1.5 text-xs">
                        {drillBins === null ? <span className="text-slate-300">—</span> : bins.length === 0 ? <span className="text-amber-700">ยังไม่มีช่อง</span> : (
                          <div className="flex flex-col items-start gap-0.5">
                            {(open ? bins : bins.slice(0, 1)).map((x) => (
                              <button key={x.code} type="button" onClick={() => goBin(x.code)} title="เปิดผัง 3D ที่ช่องนี้"
                                className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline"><Icon name="map-pin" />{x.code}<span className="text-slate-400">×{fmtQty(x.qty)}</span></button>
                            ))}
                            {bins.length > 1 && (
                              <button type="button" onClick={() => setOpenSku(open ? null : b.product_id)} className="text-slate-500 hover:underline">{open ? "ย่อ" : `+ อีก ${bins.length - 1} ช่อง`}</button>
                            )}
                          </div>
                        )}
                      </td>
                      {canCost && <td className="px-2 py-1.5 text-right font-mono text-xs tabular-nums text-slate-500">{fmtMoney(b.total_value)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </ERPModal>
    </div>
  );
}
