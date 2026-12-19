"use client";
/**
 * 🎨 หน้าตาของฉัน → แท็บ "แอปนี้: โหมดแพนดอร่า" (ส่วน "pandora" ใน lib/my-look · lib/dark-pages)
 *   เปิด/ปิด · ความมืดของพื้นหลัง · แสงเรืองตามเมาส์ · คืนค่าเริ่มต้น — ทุกการเปลี่ยนมีปุ่มย้อนกลับในแจ้งผล
 *   ตัวทา = components/erp-theme/pandora-layer (ปุ่มลอยมุมขวาล่างของหน้าที่รองรับ)
 */
import { useState } from "react";
import { useT, useLang } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { effectiveSection, isLocked, resetSection, setSectionField } from "@/lib/my-look";
import { DARK_PAGES, DIM_DEFAULT, DIM_MAX, DIM_MIN, DIM_STEP, PANDORA_SECTION_ID as ID } from "@/lib/dark-pages";
import { useMyLook } from "../store";
import { LookRow, useLookSave } from "../parts";

export function PandoraLookSection() {
  const t = useT();
  const { lang } = useLang();
  const { me, team } = useMyLook();
  const save = useLookSave();
  const v = effectiveSection(ID, me, team);
  const set = (key: string, val: unknown, msg: string) => save(setSectionField(me, ID, key, val), msg);
  const lk = (key: string) => isLocked(team, `section.${ID}.${key}`);
  // ลากแถบความมืด = ดูสดผ่านตัวแปร CSS (--pd-veil-live) · ปล่อยแล้วค่อยบันทึก 1 ครั้ง → แจ้งผล/ย้อนกลับ 1 ครั้ง กลับไปค่าก่อนลาก
  const [dimLive, setDimLive] = useState<number | null>(null);
  const previewDim = (x: number) => { setDimLive(x); document.documentElement.style.setProperty("--pd-veil-live", String(x / 100)); };
  const commitDim = (x: number) => {
    setDimLive(null);
    document.documentElement.style.removeProperty("--pd-veil-live");
    if (x !== Number(v.dim)) set("dim", x, t(`ความมืด ${x}%`, `Darkness ${x}%`));
  };
  const dim = dimLive ?? Number(v.dim);
  const pages = DARK_PAGES.map((p) => (lang === "en" ? p.label_en : p.label)).join(" · ");

  const toggle = (k: string, label: string, hint?: string) => (
    <label key={k} className={`flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 ${lk(k) ? "opacity-60" : ""}`}>
      <span>
        {label}{lk(k) && <Icon name="lock" className="ml-1 text-amber-700" />}
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <input type="checkbox" checked={!!v[k]} disabled={lk(k)} onChange={(e) => set(k, e.target.checked, label)} className="h-4 w-4" />
    </label>
  );

  return (
    <div className="grid gap-4">
      <LookRow label={t("ทะเลมืดแพลงก์ตอนเรืองแสง", "Dark ocean with glowing plankton")}
        hint={t(`ใช้ได้ที่: ${pages} · เห็นคนเดียว ไม่กระทบคนอื่น`, `Works on: ${pages} · only you see it`)}>
        <div className="grid gap-1">
          {toggle("on", t("เปิดโหมดแพนดอร่า", "Turn on Pandora mode"))}
          {toggle("glow", t("แสงเรืองตามเมาส์", "Glow under the mouse"), t("กดหรือเลื่อนเมาส์แล้วแพลงก์ตอนเรือง · มือถือไม่แสดง", "Plankton glows where you move or click · not on phones"))}
        </div>
      </LookRow>

      <LookRow label={`${t("ความมืดของพื้นหลัง", "Background darkness")} · ${dim}%`} locked={lk("dim")}
        hint={t("มืดมาก = ตัวหนังสืออ่านง่ายขึ้น · มืดน้อย = เห็นทะเลชัดขึ้น", "Darker = easier to read · lighter = more ocean")}>
        <RangeInput value={dim} min={DIM_MIN} max={DIM_MAX} step={DIM_STEP} unit="%" defaultValue={DIM_DEFAULT}
          onChange={previewDim} onCommit={commitDim} ariaLabel={t("ความมืดของพื้นหลัง", "Background darkness")} />
        {dim < 20 && <p className="mt-1 text-xs text-amber-700"><Icon name="warning" /> {t("พื้นหลังสว่าง ตัวหนังสือบางจุดอาจอ่านยาก", "Bright background: some text may be hard to read")}</p>}
      </LookRow>

      <p className="text-xs text-slate-500">{t("มือถือ · ปิดแอนิเมชัน · โหมดประหยัดเน็ต → ใช้ภาพนิ่งแทนวิดีโอให้เอง", "Phones, animations off or data saver → a still picture instead of the video")}</p>

      <div className="flex justify-end">
        <button type="button" onClick={() => save(resetSection(me, ID), t("คืนค่าโหมดแพนดอร่าแล้ว", "Pandora mode reset"))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-400">
          <Icon name="refresh" /> {t("คืนค่าเริ่มต้น (แพนดอร่า)", "Reset Pandora mode")}
        </button>
      </div>
    </div>
  );
}
