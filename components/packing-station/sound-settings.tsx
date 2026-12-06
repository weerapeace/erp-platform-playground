"use client";

/**
 * 🔊 ตั้งค่าเสียงตอบรับ (เจ้าของเลือก 2026-11-19: แบบตามตัวอย่าง + ข้อเสนอ 1,2,3,4,6)
 *   ชุดเสียงใช้ร่วมทุกโต๊ะ (หัวหน้า packing.manage แก้ได้) · เปิด/ปิด + ความดังรวม = ตั้งต่อเครื่อง
 *   ต่อเสียง: ▶ ฟัง · อัปโหลด/อัปทับ · อัดจากไมค์ · ความดัง 0–150% · คืนค่าเดิม · ย้อนเสียงก่อนหน้า
 *   ทุกครั้งที่เปลี่ยน → แจ้งผลมีปุ่ม "ย้อนกลับ" 10 วิ · ลงประวัติ (packing.sound_update)
 */
import { Icon } from "@/components/icon";
import { SoundSlotRow } from "@/components/sound-slot";
import { useT, useLang } from "@/components/i18n";
import { packSoundInfo, SOUND_MAX_SEC } from "@/lib/packing-sound";
import { playPackSound } from "./sounds";
import type { SoundMeta, usePackSoundBank } from "./sound-bank";

type Bank = ReturnType<typeof usePackSoundBank>;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function SoundSettings({ bank, enabled, volume, onEnabled, onVolume }: { bank: Bank; enabled: boolean; volume: number; onEnabled: (v: boolean) => void; onVolume: (v: number) => void }) {
  const t = useT();
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-800">{t("เสียงตอบรับ", "Feedback sounds")}</p>
          <p className="text-xs text-slate-500">{t("ชุดเสียงใช้ร่วมทุกโต๊ะ", "Sound set is shared by all stations")}{bank.canManage ? t(` · อัปไฟล์ mp3 / wav / ogg หรืออัดจากไมค์ — ตัดเหลือ ${SOUND_MAX_SEC} วิให้เอง`, ` · Upload mp3 / wav / ogg or record from mic — trimmed to ${SOUND_MAX_SEC} s automatically`) : t(" · หัวหน้าเป็นคนเปลี่ยนเสียง", " · A supervisor changes the sounds")}</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} className="h-4 w-4" /> {t("เปิดเสียงที่เครื่องนี้", "Sound on for this device")}</label>
      </div>
      <label className="mt-3 flex items-center gap-3 text-sm text-slate-600">
        <Icon name="volume" /> <span className="shrink-0">{t("ความดังรวม (เครื่องนี้)", "Master volume (this device)")}</span>
        <input type="range" min={0} max={100} step={5} value={Math.round(volume * 100)} onChange={(e) => onVolume(Number(e.target.value) / 100)} onPointerUp={() => playPackSound("ok")} className="min-w-0 flex-1" />
        <span className="w-10 text-right tabular-nums">{pct(volume)}</span>
      </label>
      {bank.error && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{bank.error}</p>}
      <ul className="mt-2 divide-y divide-slate-100">
        {bank.sounds.map((m) => <SoundRow key={m.key} m={m} bank={bank} />)}
      </ul>
      <p className="mt-2 text-xs text-slate-400">{t("แก้ได้ทุกเมื่อ (อัปทับ) · คืนค่าเดิม = กลับไปใช้เสียงของระบบ · เปลี่ยนแล้วมีปุ่มย้อนกลับ และ \"ย้อนเสียงก่อนหน้า\" ได้ภายหลัง", "Change anytime (upload over) · Reset = go back to the system sound · Every change has Undo, and \"Previous sound\" later")}</p>
    </div>
  );
}

function SoundRow({ m, bank }: { m: SoundMeta; bank: Bank }) {
  const t = useT();
  const { lang } = useLang();
  const info = packSoundInfo(m.key, lang);
  return (
    <SoundSlotRow m={m} label={info.label} when={info.when} baseLabel={t(`เสียงเดิม · ${info.base}`, `Original · ${info.base}`)}
      canManage={bank.canManage} maxSec={SOUND_MAX_SEC}
      play={(o) => playPackSound(m.key, o)} save={(patch) => bank.save(m.key, patch)} />
  );
}
