"use client";

/** ช่องกรอกคำค้น Pinterest (หลายคำ) — ใช้ PlanTagInput ตัวเดียวกับแท็กแผนงาน ต่างแค่กฎและข้อความ */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { PlanTagInput } from "@/components/team-plan/tag-input";
import { SEARCH_TERM_MAX, cleanSearchTerms } from "@/lib/trend-themes";

export function SearchTermsInput({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const t = useT();
  return <PlanTagInput value={value} onChange={onChange} disabled={disabled} words={{
    clean: cleanSearchTerms, max: SEARCH_TERM_MAX, chipClass: "bg-rose-50 text-rose-700",
    icon: <Icon name="search" className="mx-1 shrink-0 text-rose-500" />,
    label: t("เพิ่มคำค้น Pinterest", "Add a Pinterest search term"), placeholder: t("พิมพ์คำค้น Pinterest แล้วกด Enter", "Type a Pinterest search, then Enter"),
    fullText: t(`ใส่ได้สูงสุด ${SEARCH_TERM_MAX} คำ`, `Up to ${SEARCH_TERM_MAX} terms`), removeLabel: (w) => t(`ลบคำค้น ${w}`, `Remove ${w}`),
  }} />;
}
