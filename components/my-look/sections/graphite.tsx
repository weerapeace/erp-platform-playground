"use client";
/** 🌙 หน้าตาของฉัน → แท็บ "แอปนี้: โหมดมืด" (ส่วน "graphite" ใน lib/my-look · lib/dark-pages) — เทาเข้มเรียบ สำหรับหน้าที่ต้องดูสีรูป */
import { useT } from "@/components/i18n";
import { ToggleSwitch } from "@/components/toggle-switch";
import { GRAPHITE_SECTION_ID as ID } from "@/lib/dark-pages";
import { effectiveSection, isLocked, setSectionField } from "@/lib/my-look";
import { useMyLook } from "../store";
import { LookRow, useLookSave } from "../parts";

export function GraphiteLookSection() {
  const t = useT(), { me, team } = useMyLook(), save = useLookSave(), v = effectiveSection(ID, me, team);
  const row = (key: string, label: string, hint: string) => (
    <LookRow label={label} hint={hint} locked={isLocked(team, `section.${ID}.${key}`)}>
      <ToggleSwitch on={v[key] === true} onChange={(x) => save(setSectionField(me, ID, key, x), label)} label={v[key] === true ? t("เปิด", "On") : t("ปิด", "Off")} />
    </LookRow>
  );
  return (
    <div className="grid gap-4">
      {row("on", t("โหมดมืด", "Dark mode"), t("เทาเข้มทุกหน้าใน Creative Studio · เห็นคนเดียว ไม่กระทบคนอื่น", "Dark gray on every Creative Studio page · only you see it"))}
      {row("gray", t("พื้นรอบภาพเป็นเทากลาง", "Neutral gray around the picture"), t("ดูสีรูปไม่เพี้ยน เหมือนใน Photoshop · ปิด = พื้นเข้มกลืนกับหน้า", "Judge colours accurately, like in Photoshop · off = dark like the page"))}
    </div>
  );
}
