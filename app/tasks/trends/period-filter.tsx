"use client";

/** กรองรูปตามช่วง (= เทรนด์เดิม เช่น "2027 Q1") — ช่วงที่มีรูปเท่านั้น · เกิน 6 ช่วงยุบเป็นดรอปดาวน์เอง (Choice กลาง) */
import { Choice } from "@/components/choice";
import type { TrendImage } from "@/lib/trend-themes";

export function PeriodFilter({ images, value, onChange }: { images: TrendImage[]; value: string; onChange: (id: string) => void }) {
  const periods = new Map<string, { title: string; n: number }>();
  for (const x of images) { const p = periods.get(x.trendId); if (p) p.n++; else periods.set(x.trendId, { title: x.trendTitle, n: 1 }); }
  if (!periods.size) return null;
  return <Choice use="one" value={value} onChange={onChange} collapseAtMobile={3} options={[
    { key: "all", label: "ทุกช่วง", label_en: "All periods", count: images.length },
    ...[...periods].map(([key, p]) => ({ key, label: p.title, count: p.n })),
  ]} />;
}
