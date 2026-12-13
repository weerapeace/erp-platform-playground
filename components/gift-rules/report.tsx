"use client";

/**
 * 🎁 รายงานของแถมที่แจกไป (ข้อเสนอ 4) — จากบันทึกการแพ็ค (packing_sessions.gifts) · ต่อกติกา / ขั้น / วัน
 * ต้นทุนของแถม = เฉพาะคนมีสิทธิ์ products.cost.view (API ไม่ส่งมาเลยถ้าไม่มีสิทธิ์)
 */
import { useCallback, useEffect, useState } from "react";
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useT, useLang } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { GiftItemTotal } from "@/lib/gift-rules";
import { baht, shortDay, thDay } from "./parts";

type ReportRow = { rule_id: string; rule_name: string; orders: number; given: number; skipped: number; tiers: { min: number; orders: number }[]; items: (GiftItemTotal & { unit_cost: number | null })[]; days: { day: string; orders: number }[]; cost: number | null; cost_partial: boolean };
type Report = { from: string; to: string; rows: ReportRow[]; can_cost: boolean; totals: { orders: number; given: number; skipped: number; cost: number | null } };

export function GiftReport() {
  const t = useT();
  const { lang } = useLang();
  const [from, setFrom] = useState(() => thDay(new Date(Date.now() - 29 * 86_400_000).toISOString()));
  const [to, setTo] = useState(() => thDay(new Date().toISOString()));
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: Report | null }>({ loading: true, error: null, data: null });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await apiFetch(`/api/gift-rules?${new URLSearchParams({ report: "1", from, to })}`);
      const j = await r.json();
      setState({ loading: false, error: !r.ok || j.error ? (j.error ?? t("โหลดรายงานไม่สำเร็จ", "Couldn't load the report")) : null, data: !r.ok || j.error ? null : j });
    } catch { setState({ loading: false, error: t("เชื่อมต่อไม่ได้ ลองใหม่", "Connection failed — try again"), data: null }); }
  }, [from, to, t]);
  useEffect(() => { void load(); }, [load]);
  const d = state.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="text-[12px] text-slate-600">{t("ตั้งแต่", "From")}<DateInput value={from} onChange={(v) => v && setFrom(v)} className="mt-1" /></div>
        <div className="text-[12px] text-slate-600">{t("ถึง", "To")}<DateInput value={to} onChange={(v) => v && setTo(v)} className="mt-1" /></div>
        <p className="pb-2 text-[11.5px] text-slate-400">{t("นับตามวันที่แพ็คเสร็จ · ไม่นับบันทึกที่ยกเลิก", "By packing date · voided records excluded")}</p>
      </div>
      {state.loading && !d && <LoadingState rows={3} />}
      {state.error && <ErrorState title={state.error} onRetry={() => void load()} />}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Card label={t("ออเดอร์ที่แถม", "Orders with gifts")} value={d.totals.orders.toLocaleString("en-US")} />
            <Card label={t("ใส่ของแถมแล้ว", "Gifts given")} value={d.totals.given.toLocaleString("en-US")} sub={t("ชิ้น", "pcs")} tone="rose" />
            <Card label={t("ข้าม (ของหมด/อื่น ๆ)", "Skipped (out of stock etc.)")} value={d.totals.skipped.toLocaleString("en-US")} sub={t("ชิ้น", "pcs")} />
            {d.can_cost && <Card label={t("ต้นทุนของแถม", "Gift cost")} value={baht(d.totals.cost)} />}
          </div>
          {!d.rows.length ? (
            <EmptyState icon={<Icon name="gift" size={28} />} title={t("ยังไม่มีของแถมที่แจกในช่วงนี้", "No gifts given in this period")} hint={t("ของแถมจะถูกบันทึกเมื่อพนักงานแพ็คเสร็จที่หน้าแพ็ค", "Gifts are recorded when packers finish at the packing station")} />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {d.rows.map((r) => {
                const maxDay = Math.max(1, ...r.days.map((x) => x.orders));
                return (
                  <div key={r.rule_id} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-[14px] font-bold text-slate-800">{r.rule_name}</h3>
                      <div className="text-[12px] text-slate-500">{r.orders.toLocaleString("en-US")} {t("ออเดอร์", "orders")} · {t("ใส่", "given")} {r.given} · {t("ข้าม", "skipped")} {r.skipped}{d.can_cost && r.cost != null ? ` · ${t("ทุน", "cost")} ${baht(r.cost)}${r.cost_partial ? "*" : ""}` : ""}</div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.tiers.map((x) => <span key={x.min} className="rounded-full bg-rose-50 px-2 py-0.5 text-[11.5px] text-rose-700">{baht(x.min)}+ · {x.orders}</span>)}
                    </div>
                    <ul className="mt-2 space-y-0.5 text-[12.5px]">
                      {r.items.map((i) => (
                        <li key={i.sku_id ?? i.code} className="flex justify-between gap-2">
                          <span className="truncate"><span className="font-mono">{i.code}</span> {i.name}</span>
                          <span className="shrink-0 tabular-nums">{i.qty}{d.can_cost && i.unit_cost != null ? <span className="ml-1.5 text-slate-400">{baht(i.unit_cost * i.qty)}</span> : null}</span>
                        </li>
                      ))}
                    </ul>
                    {r.days.length > 1 && (
                      <div className="mt-2.5 flex h-12 items-end gap-0.5" aria-label={t("ออเดอร์ต่อวัน", "Orders per day")}>
                        {r.days.map((x) => <div key={x.day} title={`${shortDay(x.day, lang)} · ${x.orders}`} className="flex-1 rounded-t bg-rose-300" style={{ height: `${Math.max(8, (x.orders / maxDay) * 100)}%` }} />)}
                      </div>
                    )}
                    {r.cost_partial && d.can_cost && <p className="mt-1 text-[11px] text-slate-400">* {t("บางรายการยังไม่มีต้นทุน", "Some items have no cost yet")}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Card({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "rose" }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${tone === "rose" ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white"}`}>
      <div className="truncate text-[11.5px] text-slate-500">{label}</div>
      <div className="text-xl font-bold tabular-nums text-slate-800">{value}{sub && <span className="ml-1 text-[11px] font-normal text-slate-500">{sub}</span>}</div>
    </div>
  );
}
