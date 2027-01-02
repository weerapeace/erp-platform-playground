"use client";

/** ข้อมูลหน้าเทรนด์ 2 ชั้น: ประเภท · หมวดย่อย · รูปของทุกช่วง (แบ่งตามหมวด) + คำสั่งเปลี่ยนหมวดรูป (ย้อนกลับได้) */
import { useCallback, useMemo } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { postOp, reloadOptions, undoOption, useOptions } from "@/components/option-manager";
import { invalidateSWR, useSWRLite } from "@/lib/swr-lite";
import { flattenTrendImages, groupByTheme, nextThemes, type TrendImage } from "@/lib/trend-themes";
import { listTrends } from "../data";
import { sortTrendsNewest } from "./trend-card";

export function useTrendThemes(period: string = "all") {
  const t = useT();
  const toast = useToast();
  const types = useOptions("trend_type"), subs = useOptions("trend_theme");
  const swr = useSWRLite("creative:trends:all", () => listTrends({ all: true }));
  const trends = useMemo(() => [...(swr.data ?? [])].filter((x) => x.is_active).sort(sortTrendsNewest), [swr.data]);
  const allImages = useMemo(() => flattenTrendImages(trends), [trends]);
  const images = useMemo(() => (period === "all" ? allImages : allImages.filter((x) => x.trendId === period)), [allImages, period]);
  const groups = useMemo(() => groupByTheme(images, subs.items.map((s) => s.id)), [images, subs.items]);

  const { revalidate } = swr;
  const reload = useCallback(async () => {
    invalidateSWR("creative:trends");
    await Promise.all([revalidate(true), reloadOptions("trend_type"), reloadOptions("trend_theme")]);
  }, [revalidate]);

  /** เพิ่ม/เอาออกหมวดของหลายรูปครั้งเดียว + ปุ่มย้อนกลับ */
  const assign = useCallback(async (list: TrendImage[], add: string[], remove: string[], msg: string): Promise<boolean> => {
    try {
      const j = await postOp({ op: "trend_assign", kind: "trend_theme", items: list.map((x) => ({ trend_id: x.trendId, key: x.key, themes: nextThemes(x.themes, add, remove) })) });
      await reload();
      if (Number(j.failed) > 0) toast.warning(t(`บันทึกไม่ได้ ${j.failed} รูป ลองใหม่อีกครั้ง`, `${j.failed} image(s) not saved. Try again`));
      if (j.audit_id) toast.undo(msg, async () => {
        try { await undoOption(String(j.audit_id), "trend_theme"); await reload(); toast.success(t("ย้อนแล้ว", "Undone")); }
        catch (e) { toast.error((e as Error).message); }
      }, { ms: 8000 });
      return true;
    } catch (e) { toast.error((e as Error).message); return false; }
  }, [reload, t, toast]);

  return {
    types: types.items, subs: subs.items, trends, allImages, images, ...groups, assign, reload,
    loading: !types.loaded || !subs.loaded || (swr.loading && !swr.data),
    error: types.error ?? subs.error ?? (swr.error && !swr.data ? swr.error.message : null),
  };
}
