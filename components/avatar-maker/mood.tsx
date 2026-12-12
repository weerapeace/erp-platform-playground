"use client";
/**
 * อารมณ์ตัวละครจิบิ (รอบ 5)
 *   <ChibiMoodFrame mood note animate>…ตัวละคร…</ChibiMoodFrame>  ท่าขยับ + สติ๊กเกอร์ข้างหัว + ข้อความเหนือหัว
 *   <MoodEmote emote size />                                      สติ๊กเกอร์ (วาดเอง SVG — เป็นภาพประกอบตัวละคร ไม่ใช่ไอคอนปุ่ม)
 *   <AvatarMoodPicker />                                          ตั้ง "อารมณ์วันนี้" ของฉัน (การ์ดโปรไฟล์) · หมดอายุเที่ยงคืน
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  AVATAR_MOODS, AVATAR_NOTE_MAX, applyAvatarMood, avatarMoodDef,
  type AvatarConfig, type AvatarEmote, type AvatarExtraPart, type AvatarMoodKey, type AvatarMoodState,
} from "@/lib/avatar-parts";
import { AvatarPartThumb } from "./index";

export function MoodEmote({ emote, size = 20 }: { emote: AvatarEmote; size?: number }) {
  const s = { width: size, height: size };
  const stroke = { stroke: "#3b2a2a", strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (emote) {
    case "sparkle": return <svg viewBox="0 0 24 24" style={s}><path d="M12 2l2.2 6.3L20 10l-5.8 1.9L12 18l-2.2-6.1L4 10l5.8-1.7z" fill="#ffd23f" {...stroke} /><path d="M19 16l.8 2 2 .8-2 .7L19 22l-.8-2.5-2-.7 2-.8z" fill="#ffd23f" {...stroke} /></svg>;
    case "heart": return <svg viewBox="0 0 24 24" style={s}><path d="M12 20s-7-4.4-8.6-8.7C2.2 8 4.2 5 7.3 5c2 0 3.4 1.2 4.7 2.9C13.3 6.2 14.7 5 16.7 5c3.1 0 5.1 3 3.9 6.3C19 15.6 12 20 12 20z" fill="#ff7a9a" {...stroke} /></svg>;
    case "zzz": return <svg viewBox="0 0 24 24" style={s}><g fill="none" {...stroke} stroke="#4b6ea8" strokeWidth={2}><path d="M3 9h6l-6 7h6" /><path d="M13 4h4l-4 5h4" /><path d="M18 13h3l-3 4h3" /></g></svg>;
    case "sweat": return <svg viewBox="0 0 24 24" style={s}><path d="M12 3c3 4.5 5.5 7.6 5.5 10.6A5.5 5.5 0 0 1 6.5 13.6C6.5 10.6 9 7.5 12 3z" fill="#9fd7ff" {...stroke} /><path d="M9.5 14.5a2.6 2.6 0 0 0 2 2.4" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" /></svg>;
    case "flame": return <svg viewBox="0 0 24 24" style={s}><path d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.6 1.4-4.2 2.6-5.3.2 1.6.9 2.6 1.9 3.1C11 8.3 11 5 12 2z" fill="#ff8a3d" {...stroke} /><path d="M12 13c1 1.4 2 2 2 3.4a2 2 0 0 1-4 0c0-1.2.9-2 2-3.4z" fill="#ffd23f" /></svg>;
    case "bang": return <svg viewBox="0 0 24 24" style={s}><path d="M10 3h4l-.8 11h-2.4z" fill="#ff5a5a" {...stroke} /><circle cx="12" cy="19" r="2" fill="#ff5a5a" {...stroke} /></svg>;
    case "bulb": return <svg viewBox="0 0 24 24" style={s}><path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.7.5 1.1 1.3 1.1 2.2h5.4c0-.9.4-1.7 1.1-2.2A6.5 6.5 0 0 0 12 2.5z" fill="#ffe066" {...stroke} /><path d="M9.5 19h5M10.5 21.5h3" fill="none" {...stroke} /></svg>;
  }
}

/** กรอบตัวละคร: ท่าขยับ + สติ๊กเกอร์มุมขวาบน + ข้อความเหนือหัว (ลูกอยู่ใน relative) */
export function ChibiMoodFrame({ mood, note, animate = true, emoteSize = 18, children, className = "" }: {
  mood?: AvatarMoodKey | null; note?: string | null; animate?: boolean; emoteSize?: number; children: React.ReactNode; className?: string;
}) {
  const d = avatarMoodDef(mood);
  return (
    <span className={`relative inline-block ${className}`}>
      <span className={`block ${animate && d ? `chibi-anim-${d.anim}` : ""}`}>{children}</span>
      {d && <span className="chibi-emote pointer-events-none absolute -right-1 -top-1 drop-shadow-sm" aria-hidden><MoodEmote emote={d.emote} size={emoteSize} /></span>}
      {note && (
        <span className="pointer-events-none absolute -top-5 left-1/2 z-10 max-w-[120px] -translate-x-1/2 truncate whitespace-nowrap rounded-full border border-slate-200 bg-white px-1.5 py-px text-[10px] font-medium text-slate-700 shadow-sm">{note}</span>
      )}
    </span>
  );
}

/** ตั้งอารมณ์วันนี้ของฉัน — บันทึกผ่าน /api/admin/users (avatar_mood) · ล้างได้ · หมดอายุเที่ยงคืน */
export function AvatarMoodPicker({ userId, config, extra, value, onSaved }: {
  userId: string; config: AvatarConfig; extra: AvatarExtraPart[]; value: AvatarMoodState | null; onSaved: (v: AvatarMoodState | null) => void;
}) {
  const t = useT(); const toast = useToast();
  const [mood, setMood] = useState<AvatarMoodKey | null>(value?.mood ?? null);
  const [note, setNote] = useState(value?.note ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = mood !== (value?.mood ?? null) || note.trim() !== (value?.note ?? "");
  const put = async (v: AvatarMoodState | null) => {
    const res = await apiFetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: userId, avatar_mood: v }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
  };
  const save = async (v: AvatarMoodState | null) => {
    setBusy(true);
    const before = value;
    try {
      await put(v); onSaved(v);
      if (!v) { setMood(null); setNote(""); }
      toast.undo(v ? t("ตั้งอารมณ์วันนี้แล้ว · หมดอายุเที่ยงคืน", "Today's mood set. It resets at midnight.") : t("ล้างอารมณ์วันนี้แล้ว", "Today's mood cleared"),
        async () => { await put(before); onSaved(before); setMood(before?.mood ?? null); setNote(before?.note ?? ""); });
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {AVATAR_MOODS.map((m) => (
          <button key={m.key} type="button" onClick={() => setMood(mood === m.key ? null : m.key)} aria-pressed={mood === m.key}
            className={`flex w-[64px] flex-col items-center gap-1 text-[11px] leading-tight ${mood === m.key ? "font-semibold text-slate-900" : "text-slate-500"}`}>
            <ChibiMoodFrame mood={m.key} animate={mood === m.key} emoteSize={16}>
              <AvatarPartThumb config={applyAvatarMood(config, m.key)} cat="eyes" extra={extra} size={52} className={mood === m.key ? "ring-4 ring-blue-500" : ""} />
            </ChibiMoodFrame>
            {t(m.th, m.en)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={note} maxLength={AVATAR_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder={t("ข้อความสั้นเหนือหัว เช่น ลาบ่าย / ลุย!", "Short note above your head, like 'Off this afternoon'")}
          className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm" />
        <span className="text-[11px] text-slate-400">{note.length}/{AVATAR_NOTE_MAX}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !dirty || (!mood && !note.trim())} onClick={() => void save({ mood, note: note.trim() })}
          className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("ตั้งอารมณ์วันนี้", "Set today's mood")}</button>
        {value && <button type="button" disabled={busy} onClick={() => void save(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-600">{t("ล้าง", "Clear")}</button>}
        <span className="text-[11px] text-slate-400">{t("โชว์ในผังพนักงาน / ผังที่นั่ง · หมดอายุเที่ยงคืน", "Shows on the employee board and seat map. Resets at midnight.")}</span>
      </div>
    </div>
  );
}
