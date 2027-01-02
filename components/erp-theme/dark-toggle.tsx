"use client";
/**
 * 🌙 ปุ่มสลับมืด/สว่าง (พระจันทร์/พระอาทิตย์) ของหน้าที่ลงทะเบียน look "graphite" ใน lib/dark-pages
 *   เก็บรายคนใน "หน้าตาของฉัน" ส่วน graphite · หน้าที่ไม่รองรับหรือหัวหน้าล็อกไว้ = ไม่โชว์ปุ่ม · ตัวทาสี = GraphiteLayer
 */
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useMyLook, useMyLookSection } from "@/components/my-look/store";
import { GRAPHITE_SECTION_ID as ID, darkPageFor, graphiteState } from "@/lib/dark-pages";
import { isLocked, setSectionField } from "@/lib/my-look";

export function DarkToggle({ className }: { className: string }) {
  const t = useT(), page = darkPageFor(usePathname()), { me, setMe, team } = useMyLook(), { on } = graphiteState(page, useMyLookSection(ID));
  if (page?.look !== "graphite" || isLocked(team, `section.${ID}.on`)) return null;
  const label = on ? t("เปลี่ยนเป็นพื้นสว่าง", "Switch to light") : t("เปลี่ยนเป็นพื้นมืด", "Switch to dark");
  return <button type="button" className={className} aria-pressed={on} aria-label={label} title={label} onClick={() => setMe(setSectionField(me, ID, "on", !on))}><Icon value={on ? "i:sun" : "i:moon"} /></button>;
}
