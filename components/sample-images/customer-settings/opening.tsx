"use client";
/** ฉากเปิด Good Goods ในหน้าตั้งค่า: เลือกแบบขยับ + แก้คำพูดของคนในภาพ (ไทย/อังกฤษ) · กติกา lib/sample-gallery-settings.ts */
import { Choice } from "@/components/choice";
import { useT } from "@/components/i18n";
import { ToggleSwitch } from "@/components/toggle-switch";
import { INTRO_MAX, INTRO_MIN, NIGHT_MAX, NIGHT_MIN, SPEECH, SPEECH_MAX, speechText, type GalleryMotion, type GalleryPan, type GallerySettings, type GallerySpeech, type SpeechKey } from "@/lib/sample-gallery-settings";
import { field } from "./shared";

/** แถบเลื่อนตั้งวินาที */
function Seconds({ label, min, max, value, disabled, onChange }: { label: string; min: number; max: number; value: number; disabled: boolean; onChange: (n: number) => void }) {
  const t = useT();
  return (
    <label className="flex flex-wrap items-center gap-3"><span className="min-w-[180px] flex-1 text-[13px] text-slate-600">{label}</span>
      <input type="range" min={min} max={max} step={1} value={value} disabled={disabled} aria-valuetext={t(`${value} วินาที`, `${value} seconds`)} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-44 accent-[#12395b]" />
      <span className="w-20 text-right text-[13px] tabular-nums text-slate-800">{t(`${value} วินาที`, `${value} seconds`)}</span></label>
  );
}

/** เวลาฉากเปิด (ใช้ได้ทุกแบรนด์) */
export function OpeningSeconds(p: { value: number; disabled: boolean; onChange: (n: number) => void }) {
  const t = useT();
  return <Seconds {...p} min={INTRO_MIN} max={INTRO_MAX} label={t("ฉากเปิดเล่นกี่วินาทีจนจบ", "How long the opening plays")} />;
}

export function OpeningSettings({ motion, pan, speech, night, nightAfter, canEdit, onChange }: { motion: GalleryMotion; pan: GalleryPan; speech: GallerySpeech; night: boolean; nightAfter: number; canEdit: boolean; onChange: (d: Partial<GallerySettings>) => void }) {
  const t = useT();
  const put = (key: SpeechKey, lang: "th" | "en", v: string) => {
    const now = { th: null, en: null, ...speech[key], [lang]: v || null };
    // เรียงตามลำดับเดิมเสมอ (เทียบว่าแก้หรือยังได้ถูก) · ว่างทั้งคู่ = กลับไปใช้คำเริ่มต้น
    onChange({ speech: Object.fromEntries(SPEECH.flatMap((s) => { const x = s.key === key ? now : speech[s.key]; return x && (x.th || x.en) ? [[s.key, { th: x.th, en: x.en }]] : []; })) });
  };
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 text-[13px] text-slate-600">{t("ภาพฉากเปิดขยับแบบไหน", "How the opening picture moves")}</div>
        <Choice<GalleryMotion> use="one" value={motion} disabled={!canEdit} onChange={(v) => onChange({ motion: v })} options={[{ key: "parts", label: t("ขยับจริง ผลัดกันเด่น", "Real motion, taking turns") }, { key: "soft", label: t("แบบเดิม ภาพไหวเบา ๆ", "Original, gentle sway") }]} />
      </div>
      <div>
        <div className="mb-1.5 text-[13px] text-slate-600">{t("เลื่อนภาพขึ้นลงให้ชมวิวเอง", "Slowly scroll the picture up and down")}</div>
        <Choice<GalleryPan> use="one" value={pan} disabled={!canEdit} onChange={(v) => onChange({ pan: v })} options={[{ key: "slow", label: t("ช้า รอบละ 80 วินาที", "Slow, 80 seconds a round") }, { key: "medium", label: t("ปานกลาง รอบละ 50 วินาที", "Medium, 50 seconds a round") }, { key: "off", label: t("ไม่เลื่อน", "Off") }]} />
      </div>
      <div className="flex items-center gap-3"><span className="min-w-0 flex-1 text-[13px] text-slate-600">{t("กลางวันสลับกลางคืนเอง มีแสงไฟ โคมลอย กระทง", "Day turns to night, with lights, sky lanterns and krathong")}</span><ToggleSwitch on={night} disabled={!canEdit} onChange={(v) => onChange({ night: v })} title={t("สลับกลางคืน", "Day and night")} /></div>
      {night && <Seconds label={t("เปิดค้างกี่วินาทีแล้วเริ่มมืด", "Seconds before night falls")} min={NIGHT_MIN} max={NIGHT_MAX} value={nightAfter} disabled={!canEdit} onChange={(v) => onChange({ night_after: v })} />}
      {motion === "parts" && (
        <div>
          <div className="mb-1.5 text-[13px] text-slate-600">{t("คำพูดในภาพ (เว้นว่าง = ใช้คำที่เห็นจาง ๆ)", "Speech in the picture (blank = the faded text)")}</div>
          <div className="space-y-2">{SPEECH.map((s) => (
            <div key={s.key} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)]">
              <span className="text-[13px] text-slate-800">{t(s.who, s.who_en)}</span>
              {(["th", "en"] as const).map((l) => { const name = l === "th" ? t("ภาษาไทย", "Thai") : t("ภาษาอังกฤษ", "English"); return <input key={l} className={field} value={speech[s.key]?.[l] ?? ""} maxLength={SPEECH_MAX} disabled={!canEdit} aria-label={`${t(s.who, s.who_en)} · ${name}`} placeholder={speechText(speech, s.key, l === "en")} onChange={(e) => put(s.key, l, e.target.value)} />; })}
            </div>
          ))}</div>
        </div>
      )}
    </div>
  );
}
