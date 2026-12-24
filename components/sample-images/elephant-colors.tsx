"use client";
/** ElephantColors — ทีมตั้งช้างชุดเริ่มต้นของลิงก์ (จำนวน + สี) · ลูกค้าปรับต่อได้เฉพาะเครื่องตัวเอง · เฉพาะ Good Goods · ของกลาง ColorFamilyPicker */
import { useState } from "react";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { Elephant } from "@/components/customer-gallery/decor";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ELEPHANT_COLORS, ELEPHANT_DEFAULT, ELEPHANT_MAX, nextElephantColor } from "@/lib/sample-gallery";

const BRAND_FAMILY = [{ key: "good-goods", label: "Good Goods", shades: ELEPHANT_COLORS.map((c) => ({ ...c })) }];

export function ElephantColors({ value, onChange }: {
  /** null = ชุดเริ่มต้นของระบบ */
  value: string[] | null;
  onChange: (v: string[] | null) => void;
}) {
  const t = useT();
  const [at, setAt] = useState<number | null>(null);
  const colors = value ?? [...ELEPHANT_DEFAULT], cur = at !== null ? colors[at] : undefined;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50 max-sm:h-11";
  return (
    <div>
      <div className="mb-1.5 text-[13px] text-slate-600">{t("ช้างบนหน้าอัลบั้ม (แตะช้างเพื่อเปลี่ยนสี)", "Elephants on the album page (tap one to change its colour)")}</div>
      <div className="flex flex-wrap items-center gap-2">
        {colors.map((c, i) => (
          <button key={i} type="button" aria-pressed={at === i} aria-label={t(`ช้างตัวที่ ${i + 1}`, `Elephant ${i + 1}`)} onClick={() => setAt(at === i ? null : i)}
            className={`rounded-lg border-2 bg-white p-1.5 ${at === i ? "border-violet-500" : "border-slate-200 hover:border-slate-300"}`} style={{ color: c }}><Elephant className="h-auto w-12" /></button>
        ))}
        {!colors.length && <span className="text-[13px] text-slate-500">{t("ไม่มีช้าง", "No elephants")}</span>}
        <button type="button" className={btn} disabled={colors.length >= ELEPHANT_MAX} onClick={() => { onChange([...colors, nextElephantColor(colors)]); setAt(colors.length); }}><Icon value="i:plus" />{t("เพิ่มช้าง", "Add elephant")}</button>
        {value && <button type="button" className={btn} onClick={() => { onChange(null); setAt(null); }}><Icon value="i:refresh" />{t("ค่าเริ่มต้น", "Default")}</button>}
      </div>
      {cur !== undefined && at !== null && (
        <div className="mt-2 rounded-xl bg-slate-50 p-3">
          <ColorFamilyPicker set="general" extra={BRAND_FAMILY} value={{ color: cur, th: cur, en: cur }} allowClear={false} onChange={(v) => v && onChange(colors.map((c, i) => (i === at ? v.color : c)))} />
          <button type="button" className={`${btn} mt-2 !text-rose-600`} onClick={() => { onChange(colors.filter((_, i) => i !== at)); setAt(null); }}><Icon value="i:trash" />{t("เอาตัวนี้ออก", "Remove")}</button>
        </div>
      )}
    </div>
  );
}
