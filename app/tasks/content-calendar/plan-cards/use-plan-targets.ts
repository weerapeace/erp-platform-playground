"use client";
// ============================================================
// 🎯 เป้ารายเดือน (ตารางเป้าเดิมของหน้าวางแผน · /api/marketing/content-plan/targets) → ความคืบหน้าของเดือนที่ดูอยู่
// นับ "แผน + ของจริง" รวมกัน (เจ้าของเลือก 2026-12-14) · ข้อเสนอ AI ที่ยังไม่รับ ไม่นับ · ตัวนับกลาง = targetProgress (lib/marketing/content-plan)
// ใช้ที่: แท็บ "แผน" ในกล่องข้างปฏิทิน (แถบเป้า) · ป๊อปเพิ่มแผน (เป้าของประเภทที่เลือก)
// ============================================================
import { useMemo } from "react";
import { useSWRLite } from "@/lib/swr-lite";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { targetProgress, type PlanTarget } from "@/lib/marketing/content-plan";
import { postTypeLabel } from "@/lib/creative-tasks";
import { platformLabel } from "../../use-options";
import type { ContentItem } from "../../data";

export const PLAN_TARGETS_SWR = "content-plan:targets:all";

export function usePlanTargets() {
  return useSWRLite(PLAN_TARGETS_SWR, async () => {
    const j = await apiFetch("/api/marketing/content-plan/targets").then((r) => r.json());
    if (j.error) throw new Error(String(j.error));
    return (j.data ?? []) as PlanTarget[];
  });
}

export type TargetRow = { target: PlanTarget; label: string; count: number; goal: number; items: ContentItem[] };

/** ป้ายเป้า เช่น "Reel/Short · Instagram" (ประเภทว่าง = ทุกประเภท) */
export const targetLabel = (t: PlanTarget) => [t.post_type ? postTypeLabel(t.post_type) : tr("ทุกประเภท", "All types"), platformLabel(t.platform)].join(" · ");

/** รายการที่นับเข้าเป้านี้ (ตรงกับตัวนับกลาง targetProgress — เอาไว้กดดูรายการ) */
function itemsForTarget(t: PlanTarget, items: ContentItem[], ym: string): ContentItem[] {
  return items.filter((c) => targetProgress(t, [c], ym).planned > 0);
}

/** เป้าของเดือน ym (แบรนด์ที่เลือก · "all" = ทุกแบรนด์) พร้อมจำนวนที่มีแล้ว — นับแผน + ของจริง ไม่นับข้อเสนอ AI · เรียงที่ขาดมากไว้บน */
export function monthTargetRows(targets: PlanTarget[] | undefined | null, items: ContentItem[], ym: string, brandId: string | "all"): TargetRow[] {
  const counted = items.filter((c) => !c.is_template && c.plan_state !== "proposal");
  return (targets ?? [])
    .filter((t) => t.monthly_count > 0 && (brandId === "all" || t.brand_id === brandId))
    .map((t) => { const list = itemsForTarget(t, counted, ym); return { target: t, label: targetLabel(t), count: list.length, goal: t.monthly_count, items: list }; })
    .sort((a, b) => (a.count / a.goal) - (b.count / b.goal));
}
export function useMonthTargets(targets: PlanTarget[] | undefined | null, items: ContentItem[], ym: string, brandId: string | "all"): TargetRow[] {
  return useMemo(() => monthTargetRows(targets, items, ym, brandId), [targets, items, ym, brandId]);
}
