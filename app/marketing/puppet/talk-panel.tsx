"use client";
/** แผง "พูด": พิมพ์คำพูด → กล่องคำพูด + ปากขยับ · ใส่ไฟล์เสียง/อัดไมค์ → ปากขยับตามความดัง */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { SoundSlotRow, type SoundSlotPatch } from "@/components/sound-slot";
import { getAudioCtx } from "@/components/sound-slot/player";
import { useToast } from "@/components/toast";
import { addSay, growTo, sayLength, stepRange } from "@/lib/puppet2d/poses";
import { DUR_MAX, type PuppetDoc, type Say } from "@/lib/puppet2d/types";
import { saveVoice } from "@/lib/puppet2d/voice";
import { blankSoundSlot } from "@/lib/sound-slot";
import type { Clock } from "./clock";
import { H } from "./pose-panel";
import { btnLine, btnMain, card, field, lab } from "./ui";

export function TalkPanel({ doc, clock, canEdit, selStep, onChange, onUndo }: { doc: PuppetDoc; clock: Clock; canEdit: boolean; selStep: string | null; onChange: (n: (d: PuppetDoc) => PuppetDoc) => void; onUndo: () => void }) {
  const t = useT(), toast = useToast(), [th, setTh] = useState(""), [en, setEn] = useState(""), [edit, setEdit] = useState<Say | null>(null);
  const says = doc.says ?? [], v = doc.voice, r = stepRange(doc, selStep), clear = () => { setTh(""); setEn(""); setEdit(null); };
  const say = () => {
    if (!th.trim() && !en.trim()) return;
    const at = edit ? edit.t : r ? r[0] : Math.min(clock.t, DUR_MAX - 2), dur = sayLength(th || en);
    if (at + dur > DUR_MAX) { toast.warning(t("คำพูดยาวเกินรอบ 30 วินาที ตัดให้สั้นลงหรือเริ่มเร็วขึ้น", "That runs past the 30-second loop. Shorten it or start earlier.")); return; }
    onChange((d) => addSay(edit ? { ...d, says: (d.says ?? []).filter((s) => s.id !== edit.id) } : d, at, th.trim(), en.trim()));
    clear(); clock.seek(at); clock.play();
  };
  const save = async (p: SoundSlotPatch): Promise<string | null> => {
    if (p.restore_prev) { onUndo(); return null; }
    if (p.audio === null) { onChange((d) => ({ ...d, voice: null })); toast.undo(t("เอาเสียงออกแล้ว", "Sound removed"), onUndo); return null; }
    if (p.volume != null && !p.audio) { onChange((d) => (d.voice ? { ...d, voice: { ...d.voice, volume: p.volume! } } : d)); return null; }
    const c = getAudioCtx(); if (!p.audio || !c) return t("เครื่องนี้เล่นเสียงไม่ได้", "This device can't play sound");
    try { const s = await saveVoice(p.audio, c), at = r && r[0] + s.dur <= DUR_MAX ? r[0] : 0; onChange((d) => growTo({ ...d, voice: { ...s, name: p.audio_name ?? "", at, volume: d.voice?.volume ?? 1 } }, at + s.dur)); return null; }
    catch (e) { return e instanceof Error ? e.message : t("เก็บไฟล์เสียงไม่สำเร็จ", "Couldn't store the sound"); }
  };
  return (
    <div className="space-y-5 text-[13px] text-[var(--ui-text)]">
      <section><H>{edit ? t("แก้คำพูด", "Edit line") : t("ให้พูด", "Say something")}</H>
        <fieldset disabled={!canEdit} className="space-y-2">
          <textarea rows={2} maxLength={160} className={`${field} !h-auto py-2`} value={th} onChange={(e) => setTh(e.target.value)} placeholder={t("เช่น สวัสดีค่ะ ยินดีต้อนรับ", "Thai text")} aria-label={t("คำพูดภาษาไทย", "Thai line")} />
          <input maxLength={160} className={field} value={en} onChange={(e) => setEn(e.target.value)} placeholder={t("ภาษาอังกฤษ (ว่างได้)", "English (optional)")} aria-label={t("คำพูดภาษาอังกฤษ", "English line")} />
          <div className="flex items-center gap-2"><span className="flex-1 text-[12px] text-[var(--ui-text-3)]">{edit ? "" : r ? t("เริ่มพร้อมท่าที่เลือก", "Starts with the selected motion") : t("เริ่มตรงเส้นเวลาตอนนี้", "Starts at the playhead")}</span>
            {edit && <button type="button" className={btnLine} onClick={clear}>{t("ยกเลิก", "Cancel")}</button>}<button type="button" className={btnMain} disabled={!th.trim() && !en.trim()} onClick={say}><Icon name="message-circle" /> {edit ? t("ใช้คำพูดนี้", "Use this line") : t("ให้พูด", "Say it")}</button></div>
        </fieldset>
        {says.length > 0 && <ul className="mt-3 space-y-2">{says.map((s) => (
          <li key={s.id} className={`${card} flex items-center gap-1 p-2`}>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { clock.seek(s.t); clock.play(); }}><span className="block truncate">{t(s.th || s.en, s.en || s.th)}</span><span className="text-[12px] text-[var(--ui-text-3)]">{t(`วินาทีที่ ${s.t.toFixed(1)}`, `At ${s.t.toFixed(1)} s`)}</span></button>
            {canEdit && <><button type="button" className={btnLine} aria-label={t("แก้คำพูด", "Edit line")} onClick={() => { setEdit(s); setTh(s.th); setEn(s.en); }}><Icon name="pencil" /></button>
              <button type="button" className={btnLine} aria-label={t("ลบคำพูด", "Delete line")} onClick={() => { onChange((d) => ({ ...d, says: (d.says ?? []).filter((x) => x.id !== s.id) })); if (edit?.id === s.id) clear(); toast.undo(t("ลบคำพูดแล้ว", "Line deleted"), onUndo); }}><Icon name="trash" /></button></>}
          </li>))}</ul>}
      </section>
      <section><H>{t("เสียงพูด (ปากขยับตามเสียง)", "Voice (the mouth follows it)")}</H>
        <ul className="list-none"><SoundSlotRow stack m={{ ...blankSoundSlot("puppet"), volume: v?.volume ?? 1, audio_name: v?.name ?? null, duration_ms: v ? Math.round(v.dur * 1000) : null, has_audio: !!v }} label={t("เสียงพูด", "Voice")} baseLabel={t("ยังไม่มีเสียง · อัดได้ยาว 30 วินาที", "No sound yet · up to 30 seconds")} canManage={canEdit} maxSec={DUR_MAX - 1} play={() => { clock.stop(); clock.seek(doc.voice?.at ?? 0); clock.play(); }} save={save} /></ul>
        {v && <div className="mt-3"><RangeInput label={t("เริ่มพูดวินาทีที่", "Voice starts at (seconds)")} min={0} max={Math.max(0.1, Math.floor((DUR_MAX - v.dur) * 10) / 10)} step={0.1} value={v.at} disabled={!canEdit} onChange={() => {}} onCommit={(at) => { if (at !== v.at) onChange((d) => (d.voice ? growTo({ ...d, voice: { ...d.voice, at } }, at + d.voice.dur) : d)); }} /></div>}
        <p className={`${lab} mt-2`}>{t("เสียงติดไปกับไฟล์วิดีโอ · บนหน้าร้านจะเห็นกล่องคำพูดและปากขยับ ไม่เปิดเสียงใส่ลูกค้า", "The voice is included in video files. On shop pages customers see the bubble and moving mouth, without sound.")}</p>
      </section>
    </div>
  );
}
