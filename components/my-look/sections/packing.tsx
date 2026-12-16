"use client";
/**
 * 🎨 หน้าตาของฉัน → แท็บ "แอปนี้: แพ็คสินค้า" (ส่วนแรกที่ลงทะเบียนใน lib/my-look MY_LOOK_SECTIONS "packing")
 *   สีตอนยิงถูก/ผิด (ชุดปกติ · ตาบอดสี · เลือกเอง ด้วย ColorFamilyPicker) · ความดังเสียงของฉัน · ขนาดรูป · พื้นมืด · โชว์กล้อง/บรรจุภัณฑ์
 *   หน้าแพ็คอ่านค่าด้วย useMyLookSection("packing") (components/packing-station)
 */
import { useT } from "@/components/i18n";
import { useLang } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { FLASH_SETS, effectiveSection, flashColors, isLocked, resetSection, setSectionField } from "@/lib/my-look";
import { useMyLook } from "../store";
import { LookChips, LookRow, useLookSave } from "../parts";

const ID = "packing";

export function PackingLookSection() {
  const t = useT();
  const { lang } = useLang();
  const { me, team } = useMyLook();
  const save = useLookSave();
  const v = effectiveSection(ID, me, team);
  const set = (key: string, val: unknown, msg: string) => save(setSectionField(me, ID, key, val), msg);
  const lk = (key: string) => isLocked(team, `section.${ID}.${key}`);
  const fc = flashColors(v);
  const shade = (hex: string) => ({ color: hex, th: hex, en: hex });

  return (
    <div className="grid gap-4">
      <LookRow label={t("สีตอนยิงถูก / ผิด", "Scan right / wrong colours")} locked={lk("flash")}
        hint={t("ขอบจอกระพริบตอนยิง · ชุดตาบอดสีใช้ฟ้า/ส้ม เห็นชัดทุกคน", "Screen edge flashes on each scan · colour-blind set uses blue/orange")}>
        <LookChips value={String(v.flash)} onChange={(x) => set("flash", x, t("เปลี่ยนสีตอนยิงแล้ว", "Scan colours changed"))}
          options={Object.entries(FLASH_SETS).map(([k, s]) => ({ value: k, label: lang === "en" ? s.label_en : s.label, swatch: k === "custom" ? undefined : s.ok }))} />
        <div className="mt-2 flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-white" style={{ background: fc.ok }}><Icon name="done" /> {t("ยิงถูก", "Right")}</span>
          <span className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-white" style={{ background: fc.bad }}><Icon value="i:x" /> {t("ยิงผิด", "Wrong")}</span>
        </div>
        {v.flash === "custom" && (
          <div className="mt-2 grid gap-2">
            <div><p className="mb-1 text-xs text-slate-500">{t("สียิงถูก", "Right colour")}</p>
              <ColorFamilyPicker set="general" value={shade(String(v.flashOk))} allowClear={false} ro={lk("flashOk")} onChange={(s) => s && set("flashOk", s.color, t("เปลี่ยนสียิงถูกแล้ว", "Right colour changed"))} /></div>
            <div><p className="mb-1 text-xs text-slate-500">{t("สียิงผิด", "Wrong colour")}</p>
              <ColorFamilyPicker set="general" value={shade(String(v.flashBad))} allowClear={false} ro={lk("flashBad")} onChange={(s) => s && set("flashBad", s.color, t("เปลี่ยนสียิงผิดแล้ว", "Wrong colour changed"))} /></div>
          </div>
        )}
      </LookRow>

      <LookRow label={`${t("ความดังเสียงของฉัน", "My sound volume")} · ${v.volume}%`} locked={lk("volume")}
        hint={t("คูณกับความดังของเครื่อง · ชุดเสียงยังเป็นของทีม", "Multiplies the machine volume · the sound set stays the team's")}>
        <RangeInput value={Number(v.volume)} min={0} max={100} step={10} unit="%" defaultValue={100} onChange={(x) => set("volume", x, t(`ความดัง ${x}%`, `Volume ${x}%`))} ariaLabel={t("ความดังเสียง", "Sound volume")} />
      </LookRow>

      <LookRow label={t("ขนาดรูปสินค้า", "Product image size")} locked={lk("imgSize")}>
        <LookChips value={String(v.imgSize)} onChange={(x) => set("imgSize", x, t("เปลี่ยนขนาดรูปแล้ว", "Image size changed"))}
          options={[{ value: "s", label: t("เล็ก", "Small") }, { value: "m", label: t("กลาง", "Medium") }, { value: "l", label: t("ใหญ่", "Large") }]} />
      </LookRow>

      <LookRow label={t("แสดงบนหน้าแพ็ค", "Show on the packing screen")}>
        <div className="grid gap-1">
          {([["dark", t("พื้นมืด (โต๊ะแสงน้อย)", "Dark background (low light)")], ["showCam", t("ภาพกล้อง", "Camera view")], ["showPack", t("บรรจุภัณฑ์ที่ต้องใส่", "Packaging to include")]] as const).map(([k, label]) => (
            <label key={k} className={`flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 ${lk(k) ? "opacity-60" : ""}`}>
              <span>{label}{lk(k) && <Icon name="lock" className="ml-1 text-amber-700" />}</span>
              <input type="checkbox" checked={!!v[k]} disabled={lk(k)} onChange={(e) => set(k, e.target.checked, label)} className="h-4 w-4" />
            </label>
          ))}
        </div>
      </LookRow>

      <div className="flex justify-end">
        <button type="button" onClick={() => save(resetSection(me, ID), t("คืนค่าหน้าแพ็คแล้ว", "Packing look reset"))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-400">
          <Icon name="refresh" /> {t("คืนค่าเริ่มต้น (หน้าแพ็ค)", "Reset packing look")}
        </button>
      </div>
    </div>
  );
}
