"use client";

// ============================================================
// แถบ "เทรนด์ที่ยังใช้ได้" บนแดชบอร์ดงาน (สเปก 2026-12-06)
//   ไม่รับ props — กระดาน WIP ดึงไปวางด้วย dynamic import (ตกลงกับเซสชันกระดาน WIP)
//   โชว์ = ไม่อยู่ในกรุ + ยังไม่เลยวัน "ใช้ได้ถึง" · เรียงใหม่ก่อน · สูงสุด 8 ใบ · ไม่มี = "ยังไม่มีเทรนด์ เพิ่มเทรนด์"
// ของกลาง: TrendCard · useSWRLite (key เดียวกับหน้าเทรนด์ = แคชร่วม)
// ============================================================

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useSWRLite } from "@/lib/swr-lite";
import { listTrends } from "../data";
import { TrendCard, sortTrendsNewest } from "./trend-card";

const MAX_SHOWN = 8;

export function TrendStrip() {
  const t = useT();
  const router = useRouter();
  const swr = useSWRLite("creative:trends:active", () => listTrends());
  const valid = useMemo(() => (swr.data ?? []).filter((x) => x.is_valid).sort(sortTrendsNewest), [swr.data]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-800"><Icon value="i:flame" className="mr-1" />{t("เทรนด์ที่ยังใช้ได้", "Current trends")}</h3>
        {valid.length > 0 && <span className="text-xs text-slate-400">{valid.length}</span>}
        <Link href="/tasks/trends" className="ml-auto text-xs text-violet-600 hover:underline">{t("ดูทั้งหมด →", "All trends →")}</Link>
      </div>
      {swr.loading && !swr.data ? (
        <div className="flex gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-40 w-40 shrink-0 animate-pulse rounded-xl bg-slate-100" />)}</div>
      ) : swr.error && !swr.data ? (
        <button onClick={() => void swr.revalidate(true)} className="text-xs text-rose-600 hover:underline">{t("โหลดเทรนด์ไม่สำเร็จ — กดลองใหม่", "Couldn't load trends — retry")}</button>
      ) : valid.length === 0 ? (
        <p className="py-3 text-center text-sm text-slate-400">
          {t("ยังไม่มีเทรนด์", "No trends yet")} · <Link href="/tasks/trends" className="text-violet-600 hover:underline">{t("เพิ่มเทรนด์", "Add a trend")}</Link>
        </p>
      ) : (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {valid.slice(0, MAX_SHOWN).map((x) => (
            <div key={x.id} className="w-40 shrink-0">
              <TrendCard compact trend={x} onOpen={() => router.push(`/tasks/trends/${x.id}`)} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
