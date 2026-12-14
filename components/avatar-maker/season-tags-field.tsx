"use client";
/**
 * ช่อง "แท็กเทศกาล" ของชิ้นส่วน (ชุด/ของบนหัว/ของในมือ/ของบนหน้า) + ติ๊ก "ใช้ได้ตลอดปีด้วย"
 * ใช้ร่วม: ป๊อปแก้ชิ้น (part-edit-modal) · หน้าอัปโหลดชิ้น (part-studio)
 * ไม่ใช่หมวดเทศกาล หรือยังไม่มีแท็กที่ใช้อยู่ = ไม่แสดง · บันทึกจริงที่ /api/avatar-parts/seasons part_tags
 */
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import type { AvatarCategory } from "@/lib/avatar-parts";
import { isSeasonCat } from "@/lib/avatar-seasons";
import { useAvatarSeason } from "./use-season";

export function SeasonTagsField({ cat, tags, seasonOnly, onChange }: {
  cat: AvatarCategory; tags: string[]; seasonOnly: boolean;
  onChange: (tags: string[], seasonOnly: boolean) => void;
}) {
  const t = useT();
  const on = isSeasonCat(cat);
  const { tags: all } = useAvatarSeason("use", on);
  if (!on || !all.some((g) => g.status === "active")) return null;
  const options = all.filter((g) => g.status === "active" || tags.includes(g.id)).map((g) => ({ key: g.id, label: g.name_th, label_en: g.name_en }));
  return (
    <div className="space-y-1 rounded-xl border border-rose-100 bg-rose-50/40 p-2">
      <Choice use="few" label={t("แท็กเทศกาล", "Festive tags")} note={t("ช่วงเทศกาลของแท็กนี้ ทุกคนสุ่มใส่ชิ้นนี้", "During the season of this tag, everyone may get this part")}
        options={options} values={tags} onChange={(v) => onChange(v, v.length > 0 && seasonOnly)} />
      {tags.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={!seasonOnly} onChange={(e) => onChange(tags, !e.target.checked)} />
          {t("ใช้ได้ตลอดปีด้วย (ไม่ติ๊ก = โผล่เฉพาะช่วงเทศกาล)", "Also wearable all year (unticked = only shows during the season)")}
        </label>
      )}
    </div>
  );
}
