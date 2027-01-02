"use client";
/**
 * BrandLogoPicker — ของกลาง: เลือกแบรนด์ 1 แบรนด์ด้วยการกดโลโก้ (เจ้าของเลือก 2027-01-02)
 *   <BrandLogoPicker label={t("แบรนด์", "Brand")} brands={brands} value={brandId} onChange={setBrandId} />
 * - กดโลโก้ที่เลือกอยู่ซ้ำ = ไม่ระบุแบรนด์ ("") · ชื่อแบรนด์ที่เลือกโชว์ข้างป้าย
 * - โลโก้ = BrandMark (ไม่มีโลโก้ = ตัวย่อ + สีแบรนด์) · ผู้เรียกโหลด brands เอง
 * - แบรนด์เยอะ / พื้นที่แคบ / ใช้เป็นตัวกรอง → ใช้ BrandSelect
 */
import { BrandMark } from "@/components/brand-mark";
import { useT } from "@/components/i18n";

export type BrandLogoOption = { id: string; name: string; color?: string | null; logo_url?: string | null };

export function BrandLogoPicker({ label, brands, value, onChange, fallbackName }: {
  label: string;
  brands: BrandLogoOption[];
  value: string | null | undefined;
  onChange: (id: string) => void;
  /** ชื่อของแบรนด์ที่เลือกไว้แต่ไม่อยู่ในรายการแล้ว (เช่น ปิดใช้) */
  fallbackName?: string | null;
}) {
  const t = useT();
  const cur = brands.find((b) => b.id === value);
  return (
    <div role="group" aria-label={label}>
      <div className="flex min-h-6 items-center gap-1 text-xs font-medium text-slate-600">
        {label}: <span className={`truncate font-normal ${value ? "text-slate-900" : "text-slate-400"}`}>{cur?.name ?? (value ? fallbackName || t("แบรนด์นี้ไม่อยู่ในรายการ", "Brand not in the list") : t("ไม่ระบุ", "None"))}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-2">
        {brands.map((b) => {
          const on = b.id === value;
          return (
            <button key={b.id} type="button" onClick={() => onChange(on ? "" : b.id)} aria-pressed={on} aria-label={b.name}
              title={on ? t(`${b.name} (กดซ้ำ = ไม่ระบุ)`, `${b.name} (tap again to clear)`) : b.name}
              className={`inline-flex rounded-md transition ${on || !value ? "" : "opacity-60 hover:opacity-100"}`}>
              <BrandMark brand={b} size={40} title={false} ring={on} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
