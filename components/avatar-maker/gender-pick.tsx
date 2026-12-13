"use client";

/**
 * เลือกเพศของชิ้นส่วน (ผู้หญิง / ผู้ชาย / ทั้งสองเพศ) + ปุ่มสลับดูบนตัวผู้หญิง/ตัวผู้ชาย
 *   ใช้ที่: อัปโหลดชิ้นส่วน (PartStudio) · ป๊อปแก้ชิ้นส่วน (PartEditModal) · ตัวแต่งเต็มจอ (PartEditor)
 *   ทั้งสองเพศ = gender null (lib/avatar-parts.partFitsGender) — ผม/ชุดวาดบนตัวหนึ่งอาจไม่พอดีอีกตัว จึงมีปุ่มสลับดู
 */
import { useT } from "@/components/i18n";
import type { AvatarCategory, AvatarGender } from "@/lib/avatar-parts";

export type PartWear = AvatarGender | "both";

/** ปุ่มเลือก ใช้กับ: ผู้หญิง / ผู้ชาย / ทั้งสองเพศ */
export function WearPick({ value, onChange, size = "md" }: { value: PartWear; onChange: (v: PartWear) => void; size?: "sm" | "md" }) {
  const t = useT();
  const opts: [PartWear, string][] = [["f", t("ผู้หญิง", "Female")], ["m", t("ผู้ชาย", "Male")], ["both", t("ทั้งสองเพศ", "Both")]];
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("ใช้กับเพศ", "Who can wear it")}>
      {opts.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`${size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-sm"} rounded-full ${value === v ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{l}</button>
      ))}
    </div>
  );
}

/** สลับดูบนตัวผู้หญิง / ตัวผู้ชาย (เฉพาะชิ้นทั้งสองเพศ) */
export function BaseViewToggle({ value, onChange }: { value: AvatarGender; onChange: (g: AvatarGender) => void }) {
  const t = useT();
  return (
    <div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-xs" role="radiogroup" aria-label={t("ดูบนตัว", "View on")}>
      {(["f", "m"] as const).map((g) => (
        <button key={g} type="button" role="radio" aria-checked={value === g} onClick={() => onChange(g)}
          className={`h-8 rounded-md px-2.5 ${value === g ? "bg-white font-semibold text-blue-700 shadow-sm" : "text-slate-600"}`}>
          {g === "f" ? t("ดูบนตัวผู้หญิง", "On female") : t("ดูบนตัวผู้ชาย", "On male")}
        </button>
      ))}
    </div>
  );
}

/** คำเตือนเล็ก ๆ: ผม/ชุดทั้งสองเพศ อาจไม่พอดีอีกตัว */
export function UnisexFitHint({ cat }: { cat: AvatarCategory }) {
  const t = useT();
  if (cat !== "hair" && cat !== "outfit") return null;
  return (
    <p className="text-[11px] leading-relaxed text-amber-700">
      {cat === "outfit"
        ? t("ชุดที่วาดบนตัวหนึ่ง อาจไม่พอดีกับอีกตัว (ไหล่/เอวไม่เท่ากัน) · กดดูบนตัวผู้หญิงและตัวผู้ชายก่อนส่ง", "An outfit drawn on one body may not fit the other (shoulders and waist differ). Check it on both bodies before sending.")
        : t("ผมที่วาดบนหัวหนึ่ง อาจไม่พอดีกับอีกหัว · กดดูบนตัวผู้หญิงและตัวผู้ชายก่อนส่ง", "Hair drawn on one head may not fit the other. Check it on both bodies before sending.")}
    </p>
  );
}

export const wearOf = (uni: boolean, g: AvatarGender): PartWear => (uni ? "both" : g);
