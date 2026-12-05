"use client";

/**
 * ลิ้นชักแตกยอด "ร้านหัก" + "ต้นทุน" ของกลุ่มออเดอร์ (ทั้งช่วง / วัน / ร้าน) — หน้า /master/platform-profit
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3.1 · widget แบบที่ 3): กดการ์ด/ช่องร้านหัก-ต้นทุน → เปิดลิ้นชักนี้แล้วเลื่อนไปส่วนนั้น
 *   ร้านหัก: แยกหมวดจากใบที่ร้านส่งค่าจริง + ป้าย จริง/รอตัดรอบ/ประมาณ/ไม่รู้ + % ที่ใช้ประมาณ + ลิงก์ตั้งค่า + เวลาที่ดึงล่าสุด
 *   ต้นทุน: ต่อสินค้า (โหลดตอนเปิด /api/platform-profit/costs) · ที่มา · สูตรผลิตเกินราคาขาย (ตรวจสูตร) · ช่องกรอกต้นทุนที่ขาด (useSkuCostSave · ย้อนกลับได้)
 *   ผลรวมทุกบรรทัด = ตัวเลขในแถว (ร้านหักจริง + ประมาณ = ร้านหักในแถว · ต้นทุนในแถว = เฉพาะใบที่รู้ครบทุกรายการ)
 * กดออเดอร์ทีละใบ = ลิ้นชักออเดอร์ตัวกลาง (app/master/platform-orders/order-detail-drawer.tsx)
 */
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { MoneyInput } from "@/components/money-input";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useSkuCostSave } from "./missing-cost-panel";
import { baht, num, pct, thDateTime, type Agg, type Cat } from "./types";

type CostLine = { skuId: string; code: string; name: string; parentName: string; image: string | null; qty: number; sales: number; orders: number;
  unit: number | null; total: number | null; src: string | null; bomSuspect: number | null; standardPrice: number | null; href: string | null };
type CostResp = { orders: number; costedOrders: number; costedTotal: number; pack: number; lines: CostLine[];
  profitPart: { orders: number; sales: number; ded: number; cost: number; pack: number; profit: number }; unmatched: { code: string; name: string; qty: number; sales: number; orders: number }[]; error: string | null };

const SRC_LABEL: Record<string, { t: string; cls: string }> = {
  sku: { t: "ราคาซื้อ", cls: "bg-emerald-50 text-emerald-700" }, parent: { t: "ต้นทุนรุ่น", cls: "bg-sky-50 text-sky-700" },
  bom: { t: "ประมาณจากสูตรผลิต", cls: "bg-amber-50 text-amber-700" }, set: { t: "รวมจากชุด", cls: "bg-violet-50 text-violet-700" },
};
export const Badge = ({ cls, children, title }: { cls: string; children: React.ReactNode; title?: string }) => <span title={title} className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
/** ป้ายความน่าเชื่อถือของร้านหัก (ใช้ทั้งลิ้นชัก การ์ด และแท็บค่าธรรมเนียม) */
export function FeeBadges({ a }: { a: Pick<Agg, "feeReal" | "feeEst" | "feeUnknown" | "feePending" | "feePartial"> }) {
  const wait = (a.feePending ?? 0) + (a.feePartial ?? 0);
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge cls="bg-emerald-50 text-emerald-700" title="ร้านส่งค่าธรรมเนียมจริงของใบนี้มาแล้ว">จริง {num(a.feeReal)}</Badge>
      {wait > 0 && <Badge cls="bg-sky-50 text-sky-700" title="ร้านยังไม่ตัดรอบ (หรือตัดมาบางส่วน) — ระหว่างนี้ใช้ % ประมาณ ระบบถามร้านซ้ำให้เอง">รอตัดรอบ {num(wait)}</Badge>}
      {a.feeEst > 0 && <Badge cls="bg-amber-50 text-amber-700" title="ใช้ % จริงของร้านเดียวกันในช่วงนี้ หรือ % ที่ตั้งเอง">ประมาณ {num(a.feeEst)}</Badge>}
      {a.feeUnknown > 0 && <Badge cls="bg-slate-100 text-slate-600" title="ยังไม่มี % ให้ประมาณ — ตั้ง % ได้ที่ปุ่มตั้งค่า">ไม่รู้ {num(a.feeUnknown)}</Badge>}
    </span>
  );
}

export function AggBreakdown({ agg, cats, restricted, query, group, groupKey, section, feeAt, canEditCost, canSettings, onOpenSettings, onSaved, onMatch }: {
  agg: Agg; cats: Cat[]; restricted: boolean;
  /** from/to/platform_id/brand_id ของหน้า */ query: string;
  group: "all" | "day" | "shop"; groupKey: string; section: "ded" | "cost" | null; feeAt: string | null | undefined;
  canEditCost: boolean; canSettings: boolean; onOpenSettings: () => void; onSaved: () => void; onMatch?: () => void;
}) {
  const costRef = useRef<HTMLElement | null>(null);
  const [cost, setCost] = useState<CostResp | null>(null);
  const [costErr, setCostErr] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const { vals, setVals, busy, saveMany } = useSkuCostSave(() => { onSaved(); setReload((n) => n + 1); });

  useEffect(() => {
    if (restricted) return;
    let alive = true;
    setCostErr(null);
    (async () => {
      try {
        const q = new URLSearchParams(query); q.set("group", group); if (group !== "all") q.set("key", groupKey);
        const r = await apiFetch(`/api/platform-profit/costs?${q}`); const j = (await r.json()) as CostResp;
        if (!r.ok || j.error) throw new Error(j.error || "โหลดต้นทุนไม่สำเร็จ");
        if (alive) setCost(j);
      } catch (e) { if (alive) setCostErr(e instanceof Error ? e.message : "โหลดต้นทุนไม่สำเร็จ"); }
    })();
    return () => { alive = false; };
  }, [query, group, groupKey, restricted, reload]);
  useEffect(() => { if (section === "cost" && (cost || restricted)) costRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [section, cost, restricted]);

  const base = agg.salesReal > 0 ? agg.salesReal : null;
  const line = (label: React.ReactNode, v: number, note?: React.ReactNode, color?: string) => (
    <li className="flex items-start justify-between gap-2 py-1.5">
      <span className="inline-flex items-center gap-1.5 text-slate-600">{color && <span className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: color }} />}{label}</span>
      <span className="text-right tabular-nums"><span className={v < 0 ? "text-emerald-600" : "text-slate-800"}>{v < 0 ? "+" : ""}{baht(Math.abs(v))}</span>{note && <span className="block text-[11px] text-slate-400">{note}</span>}</span>
    </li>
  );
  const payout = agg.sales - agg.ded;
  const fetched = thDateTime(feeAt);

  return (
    <div className="space-y-5 text-sm">
      {/* ── ร้านหัก ── */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium text-slate-800">ร้านหัก <span className="text-rose-600 tabular-nums">{baht(agg.ded)}</span> <span className="text-xs font-normal text-slate-400">{pct(agg.sales ? agg.ded / agg.sales : null, 1)} ของยอดขาย</span></h3>
          <FeeBadges a={agg} />
        </div>
        <ul className="mt-1 divide-y divide-slate-100">
          {cats.filter((c) => c.key !== "other" && Math.abs(agg.byCat[c.key] || 0) >= 0.01).map((c) => <div key={c.key}>{line(c.label, agg.byCat[c.key], base ? pct(agg.byCat[c.key] / base, 1) : undefined, c.color)}</div>)}
          {Math.abs(agg.otherPrice) >= 0.01 && line("ราคาในรายการไม่ตรงกับที่ร้านคิด", agg.otherPrice, agg.otherPrice < 0 ? "ร้านคิดสูงกว่าราคาในรายการ" : "ราคาในรายการสูงกว่าที่ร้านคิด", "#d6d3d1")}
          {Math.abs(agg.otherUnexplained) >= 0.01 && line("อื่น ๆ ที่ร้านไม่บอกรายละเอียด", agg.otherUnexplained, "ยอดหักจริง − หมวดที่ร้านบอก", "#a8a29e")}
          {agg.dedEst > 0 && line(<>ประมาณ (ยังไม่แยกประเภท) <span className="text-xs text-amber-600">{num(agg.feeEst)} ใบ</span></>, agg.dedEst, "% จริงของร้านเดียวกันในช่วงนี้ หรือ % ที่ตั้งเอง")}
          <li className="flex justify-between border-t-2 border-slate-200 py-2 font-medium"><span>รวมร้านหัก</span><span className="text-rose-600 tabular-nums">{baht(agg.ded)}</span></li>
          <li className="flex justify-between py-1 text-slate-500"><span>เงินที่ร้านได้ (ใบที่รู้ร้านหัก)</span><span className="tabular-nums">{baht(payout)}</span></li>
        </ul>
        <p className="mt-1 text-xs text-slate-400">
          {agg.feeReal > 0 && <>แยกหมวดจาก {num(agg.feeReal)} ใบที่ร้านส่งค่าจริงแล้ว · </>}
          {agg.feeUnknown > 0 && <span className="text-slate-500">{num(agg.feeUnknown)} ใบยังไม่รู้ร้านหัก (ไม่นับในยอดนี้) · </span>}
          {fetched && <>ดึงจากร้านล่าสุด {fetched} · </>}
          {canSettings && <button type="button" onClick={onOpenSettings} className="text-violet-700 underline">ตั้ง % ประมาณ</button>}
        </p>
      </section>

      {/* ── ต้นทุน ── */}
      <section ref={costRef} className="scroll-mt-4">
        <h3 className="font-medium text-slate-800">ต้นทุนสินค้า {!restricted && agg.cost != null && <span className="tabular-nums">{baht(agg.cost)}</span>}</h3>
        {restricted ? <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Icon name="lock" /> ต้องมีสิทธิ์ดูต้นทุน</p>
          : costErr ? <ErrorState title="โหลดต้นทุนไม่สำเร็จ" hint={costErr} onRetry={() => setReload((n) => n + 1)} />
          : !cost ? <LoadingState label="กำลังแตกต้นทุนรายสินค้า…" />
          : (
            <>
              <ul className="mt-1 divide-y divide-slate-100">
                {cost.lines.map((l) => {
                  const s = l.src ? SRC_LABEL[l.src] : null;
                  return (
                    <li key={l.skuId} className="flex flex-wrap items-center gap-2 py-2">
                      <HoverImage url={l.image} size={36} previewSize={240} fallback={<span className="flex h-9 w-9 items-center justify-center rounded bg-slate-100 text-slate-300"><Icon name="package" /></span>} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-slate-800">{l.code}</span>
                        <span className="flex flex-wrap items-center gap-1 text-xs text-slate-500">{num(l.qty)} ชิ้น · {num(l.orders)} ใบ {s && <Badge cls={s.cls}>{s.t}</Badge>}</span>
                        {l.bomSuspect != null && <span className="block text-xs text-rose-600"><Icon name="alert-triangle" /> สูตรผลิตคิดได้ {baht(l.bomSuspect)}/ชิ้น สูงกว่าราคาขาย{l.href && <> · <a href={l.href} target="_blank" rel="noopener" className="underline">ตรวจสูตร</a></>}</span>}
                      </span>
                      {l.unit != null ? (
                        <span className="text-right tabular-nums"><span className="block text-slate-800">{baht(l.total ?? 0)}</span><span className="text-xs text-slate-400">{baht(l.unit)}/ชิ้น</span></span>
                      ) : canEditCost ? (
                        <span className="flex items-center gap-1">
                          <Badge cls="bg-rose-50 text-rose-700">ไม่มีต้นทุน</Badge>
                          <MoneyInput value={vals[l.skuId] ?? ""} onChange={(v) => setVals((m) => ({ ...m, [l.skuId]: v }))} placeholder="ต้นทุน/ชิ้น"
                            className="h-8 w-24 rounded-lg border border-rose-300 bg-white px-2 text-right text-sm"
                            onKeyDown={(e) => { if (e.key === "Enter" && (vals[l.skuId] ?? "").trim()) void saveMany([{ skuId: l.skuId, code: l.code, standard_price: l.standardPrice }]); }} />
                          <button type="button" disabled={!(vals[l.skuId] ?? "").trim() || !!busy} onClick={() => void saveMany([{ skuId: l.skuId, code: l.code, standard_price: l.standardPrice }])}
                            className="h-8 rounded-lg bg-rose-600 px-2.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-40">{busy === l.skuId ? "…" : "บันทึก"}</button>
                        </span>
                      ) : <Badge cls="bg-rose-50 text-rose-700">ไม่มีต้นทุน</Badge>}
                    </li>
                  );
                })}
              </ul>
              {cost.unmatched.length > 0 && (
                <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><Icon name="alert-triangle" /> ยังไม่จับคู่สินค้า {num(cost.unmatched.length)} รหัส ({baht(cost.unmatched.reduce((a, u) => a + u.sales, 0))}) — คิดต้นทุนไม่ได้</span>
                    {onMatch && <button type="button" onClick={onMatch} className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-amber-800 hover:bg-amber-100">จับคู่สินค้า</button>}
                  </div>
                  <span className="mt-1 block text-amber-700/80">{cost.unmatched.slice(0, 6).map((u) => u.code || u.name).join(" · ")}{cost.unmatched.length > 6 ? " …" : ""}</span>
                </div>
              )}
              <ul className="mt-3 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3 text-xs">
                <li className="py-1.5 font-medium text-slate-700">สรุปเฉพาะใบที่คิดกำไรได้ ({num(cost.profitPart.orders)} จาก {num(cost.orders)} ใบ)</li>
                <li className="flex justify-between py-1.5"><span>ยอดขาย</span><span className="tabular-nums">{baht(cost.profitPart.sales)}</span></li>
                <li className="flex justify-between py-1.5"><span>− ร้านหัก</span><span className="tabular-nums">− {baht(cost.profitPart.ded)}</span></li>
                <li className="flex justify-between py-1.5"><span>− ต้นทุน</span><span className="tabular-nums">− {baht(cost.profitPart.cost)}</span></li>
                {cost.profitPart.pack > 0 && <li className="flex justify-between py-1.5"><span>− ค่าแพ็ก/กล่อง</span><span className="tabular-nums">− {baht(cost.profitPart.pack)}</span></li>}
                <li className="flex justify-between py-1.5 font-medium"><span>= กำไร</span><span className={`tabular-nums ${cost.profitPart.profit < 0 ? "text-rose-600" : "text-emerald-600"}`}>{baht(cost.profitPart.profit)} {pct(cost.profitPart.sales ? cost.profitPart.profit / cost.profitPart.sales : null, 1)}</span></li>
                <li className="flex justify-between py-1.5 text-slate-500"><span>ต้นทุนทั้งหมดในแถว (ใบที่รู้ต้นทุนครบ {num(cost.costedOrders)} ใบ)</span><span className="tabular-nums">{baht(cost.costedTotal)}</span></li>
                {(agg.costMissing ?? 0) > 0 && <li className="py-1.5 text-amber-700">ไม่คิดกำไร {num(agg.costMissing ?? 0)} ใบ — ต้นทุนไม่ครบทุกรายการ (กรอกต้นทุนหรือจับคู่สินค้าด้านบน)</li>}
              </ul>
            </>
          )}
      </section>
    </div>
  );
}
