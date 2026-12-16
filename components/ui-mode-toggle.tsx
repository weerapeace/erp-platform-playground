"use client";
/**
 * 🌙 ปุ่มสลับ สว่าง → มืด → ตามเครื่อง (ของกลาง · ui-mode) — จำรายคน (lib/ui-mode → user_ui_prefs key ui_mode)
 *   <UiModeToggle area="promo-video" className={btnLine} /> · หน้าที่ใช้ต้องเรียก useUiDarkScope(useUiMode(area).dark) ด้วย
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useUiMode, type UiModePref } from "@/lib/ui-mode";

const NEXT: Record<UiModePref, UiModePref> = { light: "dark", dark: "system", system: "light" };

export function UiModeToggle({ area, className = "", fallback = "light" }: { area: string; className?: string; fallback?: UiModePref }) {
  const t = useT();
  const { pref, setPref } = useUiMode(area, fallback);
  const label = pref === "dark" ? t("มืด", "Dark") : pref === "system" ? t("ตามเครื่อง", "System") : t("สว่าง", "Light");
  const next = NEXT[pref];
  const nextLabel = next === "dark" ? t("มืด", "Dark") : next === "system" ? t("ตามเครื่อง", "System") : t("สว่าง", "Light");
  return (
    <button type="button" className={className} onClick={() => setPref(next)}
      title={t(`โหมด: ${label} · กดเพื่อเปลี่ยนเป็น ${nextLabel}`, `Mode: ${label} · click for ${nextLabel}`)} aria-label={t(`โหมดสี: ${label}`, `Color mode: ${label}`)}>
      <Icon name={pref === "dark" ? "moon" : pref === "system" ? "device-desktop" : "sun"} />
      <span className="hidden lg:inline"> {label}</span>
    </button>
  );
}
