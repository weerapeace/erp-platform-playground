"use client";

/**
 * 🔊 แถวตั้งเสียง 1 ช่อง (ของกลาง sound-slot) — ▶ ฟัง · อัปโหลด/อัปทับ · อัดจากไมค์ · ความดัง 0–150% · คืนค่าเดิม · ย้อนเสียงก่อนหน้า
 *   ทุกครั้งที่เปลี่ยน → แจ้งผลมีปุ่ม "ย้อนกลับ" 10 วิ (ฝั่งเซิร์ฟเวอร์ลงประวัติให้ — lib/sound-slot-server)
 *   ใช้ที่: สถานีแพ็ค (components/packing-station/sound-settings) · ทีวีโรงงาน (app/admin/tv) · เสียงพูดตัวละคร (app/marketing/puppet)
 *   ห้ามใช้: เสียงที่ไม่ต้องเก็บในฐานข้อมูล (เล่นเสียงสังเคราะห์อย่างเดียว → ใช้ playTone ใน ./player)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { SOUND_UPLOAD_MAX_BYTES } from "@/lib/packing-sound";
import type { SoundSlotMeta, SoundSlotPatch } from "@/lib/sound-slot";
import { toSoundWav } from "./convert";

export type { SoundSlotMeta, SoundSlotPatch } from "@/lib/sound-slot";
const pct = (v: number) => `${Math.round(v * 100)}%`;

export type SoundSlotRowProps = {
  m: SoundSlotMeta;
  label: string;
  when?: string;
  /** ข้อความตอนยังไม่มีไฟล์ เช่น "เสียงเดิม · ติ๊ง" หรือ "ใช้เสียงกลาง" */
  baseLabel: string;
  canManage: boolean;
  /** อัด/อัปได้ยาวสุดกี่วิ (ตัดเงียบหัวแล้วตัดท้ายให้เอง) */
  maxSec: number;
  play: (override?: { volume?: number }) => void;
  /** คืนข้อความผิดพลาด หรือ null = สำเร็จ */
  save: (patch: SoundSlotPatch) => Promise<string | null>;
  /** วางในแผงแคบ → เรียงลงมาเสมอ ไม่แบ่งคอลัมน์ตามความกว้างจอ */
  stack?: boolean;
};

export function SoundSlotRow({ m, label, when, baseLabel, canManage, maxSec, play, save, stack = false }: SoundSlotRowProps) {
  const toast = useToast();
  const t = useT();
  const recMax = (maxSec + 1) * 1000;
  const [vol, setVol] = useState(m.volume);
  const [busy, setBusy] = useState(false);
  const [recMs, setRecMs] = useState<number | null>(null);
  const recRef = useRef<{ mr: MediaRecorder; stream: MediaStream; t: number; timer: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setVol(m.volume); }, [m.volume]);
  useEffect(() => () => { const r = recRef.current; if (r) { window.clearInterval(r.timer); r.stream.getTracks().forEach((tk) => tk.stop()); } }, []);

  const undoable = (msg: string) => toast.action(msg, t("ย้อนกลับ", "Undo"), () => {
    void save({ restore_prev: true }).then((err) => (err ? toast.error(err) : toast.success(t(`ย้อนเสียง "${label}" แล้ว`, `"${label}" sound restored`))));
  }, { ms: 10_000 });

  const putAudio = async (blob: Blob, name: string) => {
    setBusy(true);
    try {
      const { dataUrl, durationMs } = await toSoundWav(blob, maxSec);
      const err = await save({ audio: dataUrl, audio_name: name.slice(0, 120), duration_ms: durationMs });
      if (err) { toast.error(err); return; }
      play();
      undoable(t(`ตั้งเสียง "${label}" แล้ว (${(durationMs / 1000).toFixed(1)} วิ)`, `"${label}" sound set (${(durationMs / 1000).toFixed(1)} s)`));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("แปลงไฟล์เสียงไม่สำเร็จ", "Couldn't convert the sound file")); }
    finally { setBusy(false); }
  };

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > SOUND_UPLOAD_MAX_BYTES) { toast.error(t("ไฟล์ใหญ่เกิน 5 MB — เลือกเสียงสั้น ๆ", "File is over 5 MB — pick a short sound")); return; }
    void putAudio(f, f.name);
  };

  const stopRec = () => {
    const r = recRef.current;
    if (r && r.mr.state !== "inactive") r.mr.stop();
  };
  const startRec = async () => {
    if (recRef.current) { stopRec(); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast.error(t("เปิดไมค์ไม่ได้ — กดอนุญาตไมค์ในเบราว์เซอร์ หรือเสียบไมค์ก่อน", "Can't open the mic — allow mic access in the browser or plug in a mic")); return; }
    const chunks: Blob[] = [];
    const mr = new MediaRecorder(stream);
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      const r = recRef.current; recRef.current = null; setRecMs(null);
      if (r) window.clearInterval(r.timer);
      stream.getTracks().forEach((tk) => tk.stop());
      if (chunks.length) void putAudio(new Blob(chunks, { type: mr.mimeType }), `อัดจากไมค์ ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false })}`);
    };
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      const ms = Date.now() - t0; setRecMs(ms);
      if (ms >= recMax) stopRec();
    }, 100);
    recRef.current = { mr, stream, t: t0, timer };
    setRecMs(0); mr.start();
  };

  const saveVol = async () => {
    if (vol === m.volume) return;
    const before = m.volume;
    const err = await save({ volume: vol });
    if (err) { toast.error(err); setVol(before); return; }
    toast.action(t(`ความดัง "${label}" ${pct(vol)}`, `"${label}" volume ${pct(vol)}`), t("ย้อนกลับ", "Undo"), () => { void save({ volume: before }); }, { ms: 10_000 });
  };

  const reset = async () => {
    setBusy(true);
    const err = await save({ audio: null });
    setBusy(false);
    if (err) { toast.error(err); return; }
    play();
    undoable(t(`"${label}" กลับไปใช้เสียงเดิมแล้ว`, `"${label}" reset to the original sound`));
  };

  const restorePrev = async () => {
    setBusy(true);
    const err = await save({ restore_prev: true });
    setBusy(false);
    if (err) { toast.error(err); return; }
    play();
    undoable(t(`ย้อนเสียง "${label}" เป็นแบบก่อนหน้าแล้ว`, `"${label}" switched back to the previous sound`));
  };

  const btn = "inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs hover:border-slate-400 disabled:opacity-50";
  return (
    <li className={`grid gap-2 py-2.5 ${stack ? "" : "lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-center"}`}>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{label}</p>
        {when && <p className="truncate text-xs text-slate-500">{when}</p>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-2.5 py-0.5 text-xs ${m.has_audio ? "bg-sky-50 text-sky-800" : "bg-slate-100 text-slate-600"}`}>
          <Icon name={m.has_audio ? "music" : "volume"} /> <span className="truncate">{m.has_audio ? m.audio_name ?? t("ไฟล์เสียง", "Sound file") : baseLabel}</span>
        </span>
        {canManage ? (
          <label className="flex min-w-[9rem] flex-1 items-center gap-1.5 text-xs text-slate-500">
            <input type="range" min={0} max={150} step={5} value={Math.round(vol * 100)} onChange={(e) => setVol(Number(e.target.value) / 100)}
              onPointerUp={() => { play({ volume: vol }); void saveVol(); }} onKeyUp={() => void saveVol()} className="min-w-0 flex-1" aria-label={t(`ความดัง ${label}`, `${label} volume`)} />
            <span className="w-9 text-right tabular-nums">{pct(vol)}</span>
          </label>
        ) : <span className="text-xs text-slate-400">{t("ดัง", "Volume")} {pct(m.volume)}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => play()} className={btn} aria-label={t(`ฟังเสียง ${label}`, `Play ${label}`)}><Icon name="play" /> {t("ฟัง", "Play")}</button>
        {canManage && (
          <>
            <button type="button" disabled={busy || recMs !== null} onClick={() => fileRef.current?.click()} className={btn}><Icon name="upload" /> {m.has_audio ? t("อัปทับ", "Replace") : t("อัปโหลด", "Upload")}</button>
            <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" disabled={busy} onClick={() => void startRec()} className={`${btn} ${recMs !== null ? "border-red-300 bg-red-50 text-red-700" : ""}`}>
              <Icon name="mic" /> {recMs !== null ? t(`หยุด (${(recMs / 1000).toFixed(1)} วิ)`, `Stop (${(recMs / 1000).toFixed(1)} s)`) : t("อัดเสียง", "Record")}
            </button>
            {m.has_audio && <button type="button" disabled={busy} onClick={() => void reset()} className={btn}><Icon name="refresh" /> {t("คืนค่าเดิม", "Reset")}</button>}
            {m.has_prev && <button type="button" disabled={busy} onClick={() => void restorePrev()} className={btn} title={t(`ก่อนหน้า: ${m.prev_audio_name ?? "ไฟล์เสียง"}`, `Previous: ${m.prev_audio_name ?? "Sound file"}`)}><Icon name="back" /> {t("ย้อนเสียงก่อนหน้า", "Previous sound")}</button>}
          </>
        )}
      </div>
    </li>
  );
}
