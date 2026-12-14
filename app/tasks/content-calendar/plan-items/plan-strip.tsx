"use client";

// ============================================================
// 📌 แถบแผนบนปฏิทินคอนเทนต์ (โหมดคอนเทนต์) — เห็นว่าเดือนนี้มีแผนอะไร ความคืบหน้าเท่าไร กดแล้วเปิดลิ้นชักแผน
// เจ้าของเลือก 2026-12-07 (ข้อเสนอ 1) · ใช้แคชเดียวกับแผงแผนในแท็บวางแผน (key PLAN_ITEMS_SWR:list:<เดือน>:0)
// ============================================================
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useSWRLite } from "@/lib/swr-lite";
import { goalMeta, monthRange, pct, postGoal } from "@/lib/content-plan-items";
import type { BrandOption } from "../../data";
import { listPlanItems, PLAN_ITEMS_SWR } from "./api";
import dynamic from "next/dynamic";
import type { PlanDrawerOpen } from "./plan-item-drawer";
// ลิ้นชักแผน (มีตัวสร้างงาน/ตัวเลือกใบออกแบบ) โหลดเมื่อกดเปิดเท่านั้น — ไม่ถ่วงปฏิทิน
const PlanItemDrawer = dynamic(() => import("./plan-item-drawer").then((m) => m.PlanItemDrawer), { ssr: false });

const DOT: Record<string, string> = { violet: "bg-violet-500", emerald: "bg-emerald-500", orange: "bg-orange-500", slate: "bg-slate-400" };
const thShort = (k: string | null) => { if (!k) return "?"; const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }); };

export function PlanStrip({ ym, brandId, brands }: { ym: string; brandId: string | null; brands: BrandOption[] }) {
  const t = useT();
  const { from, to } = useMemo(() => monthRange(ym), [ym]);
  const swr = useSWRLite(`${PLAN_ITEMS_SWR}:list:${from}:0`, () => listPlanItems({ from, to, campaigns: true }));
  const [drawer, setDrawer] = useState<PlanDrawerOpen>(null);
  const plans = useMemo(() => (swr.data?.items ?? []).filter((p) => p.kind === "plan" && p.is_active && p.status !== "cancelled" && (!brandId || p.brand_id === brandId)), [swr.data, brandId]);

  if (!swr.data) return null;   // ยังโหลดไม่เสร็จ / โหลดพลาด = ไม่กวนปฏิทิน
  return (
    <div className="mb-3 flex items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white px-3 py-2">
      <a href="/tasks/content-calendar?cal=plan" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-600 hover:text-violet-700"><Icon value="i:target" />{t("แผนเดือนนี้", "Plans")}</a>
      {plans.length === 0 ? (
        <span className="text-xs text-slate-400">{t("ยังไม่มีแผนโปรโมท — กด \"แผนเดือนนี้\" เพื่อเปิดหน้าวางแผน", "No promo plans — click \"Plans\" to open the planning page")}</span>
      ) : plans.map((p) => {
        const goalN = postGoal(p.counts, p.post_target);
        const done = p.counts.posts_ready + p.counts.posts_published;
        return (
          <button key={p.id} type="button" onClick={() => setDrawer({ id: p.id })} title={`${p.name} · ${thShort(p.start_date)} – ${thShort(p.end_date)}`}
            className={`inline-flex max-w-[260px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:border-violet-300 hover:bg-violet-50 ${p.overdue_days > 0 ? "border-rose-200 bg-rose-50/50" : "border-slate-200 bg-white"}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[goalMeta(p.goal)?.tone ?? "slate"]}`} />
            <span className="truncate font-medium text-slate-700">{p.name}</span>
            <span className="shrink-0 text-slate-400">{thShort(p.start_date)}–{thShort(p.end_date)}</span>
            <span className={`shrink-0 tabular-nums ${goalN && done >= goalN ? "text-emerald-600" : "text-slate-500"}`} title={t("โพสต์พร้อม/ทั้งหมด", "Posts ready/total")}>{done}/{goalN} ({pct(done, goalN)}%)</span>
            {p.overdue_days > 0 && <span className="shrink-0 font-semibold text-rose-600">{t("เลย", "late")}</span>}
            {p.needs_posts && <span className="shrink-0 font-medium text-amber-600">{t("ยังไม่มีโพสต์", "no posts")}</span>}
          </button>
        );
      })}
      {drawer && <PlanItemDrawer open={drawer} onClose={() => setDrawer(null)} brands={brands} />}
    </div>
  );
}
