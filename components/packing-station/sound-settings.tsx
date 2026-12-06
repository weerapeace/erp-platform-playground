"use client";

/**
 * 🔊 ตั้งค่าเสียงตอบรับ (เจ้าของเลือก 2026-11-19: แบบตามตัวอย่าง + ข้อเสนอ 1,2,3,4,6)
 *   ชุดเสียงใช้ร่วมทุกโต๊ะ (หัวหน้า packing.manage แก้ได้) · เปิด/ปิด + ความดังรวม = ตั้งต่อเครื่อง
 *   ต่อเสียง: ▶ ฟัง · อัปโหลด/อัปทับ · อัดจากไมค์ · ความดัง 0–150% · คืนค่าเดิม · ย้อนเสียงก่อนหน้า
 *   ทุกครั้งที่เปลี่ยน → แจ้งผลมีปุ่ม "ย้อนกลับ" 10 วิ · ลงประวัติ (packing.sound_update)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { packSoundInfo, SOUND_MAX_SEC, SOUND_UPLOAD_MAX_BYTES, type PackSound } from "@/lib/packing-sound";
import { playPackSound } from "./sounds";
import { toPackSoundWav, type SoundMeta, type usePackSoundBank } from "./sound-bank";

type Bank = ReturnType<typeof usePackSoundBank>;
const REC_MAX_MS = (SOUND_MAX_SEC + 1) * 1000;   // อัดได้ 3 วิ แล้วตัดเงียบหัวเหลือ 2 วิ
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
  const toast = useToast();
  const t = useT();
  const { lang } = useLang();
  const info = packSoundInfo(m.key, lang);
  const [vol, setVol] = useState(m.volume);
  const [busy, setBusy] = useState(false);
  const [recMs, setRecMs] = useState<number | null>(null);
  const recRef = useRef<{ mr: MediaRecorder; stream: MediaStream; t: number; timer: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setVol(m.volume); }, [m.volume]);
  useEffect(() => () => { const r = recRef.current; if (r) { window.clearInterval(r.timer); r.stream.getTracks().forEach((tk) => tk.stop()); } }, []);

  const undoable = (msg: string) => toast.action(msg, t("ย้อนกลับ", "Undo"), () => {
    void bank.save(m.key, { restore_prev: true }).then((err) => (err ? toast.error(err) : toast.success(t(`ย้อนเสียง "${info.label}" แล้ว`, `"${info.label}" sound restored`))));
  }, { ms: 10_000 });

  const putAudio = async (blob: Blob, name: string) => {
    setBusy(true);
    try {
      const { dataUrl, durationMs } = await toPackSoundWav(blob);
      const err = await bank.save(m.key, { audio: dataUrl, audio_name: name.slice(0, 120), duration_ms: durationMs });
      if (err) { toast.error(err); return; }
      playPackSound(m.key);
      undoable(t(`ตั้งเสียง "${info.label}" แล้ว (${(durationMs / 1000).toFixed(1)} วิ)`, `"${info.label}" sound set (${(durationMs / 1000).toFixed(1)} s)`));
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
      if (ms >= REC_MAX_MS) stopRec();
    }, 100);
    recRef.current = { mr, stream, t: t0, timer };
    setRecMs(0); mr.start();
  };

  const saveVol = async () => {
    if (vol === m.volume) return;
    const before = m.volume;
    const err = await bank.save(m.key, { volume: vol });
    if (err) { toast.error(err); setVol(before); return; }
    toast.action(t(`ความดัง "${info.label}" ${pct(vol)}`, `"${info.label}" volume ${pct(vol)}`), t("ย้อนกลับ", "Undo"), () => { void bank.save(m.key, { volume: before }); }, { ms: 10_000 });
  };

  const reset = async () => {
    setBusy(true);
    const err = await bank.save(m.key, { audio: null });
    setBusy(false);
    if (err) { toast.error(err); return; }
    playPackSound(m.key);
    undoable(t(`"${info.label}" กลับไปใช้เสียงเดิมแล้ว`, `"${info.label}" reset to the original sound`));
  };

  const restorePrev = async () => {
    setBusy(true);
    const err = await bank.save(m.key, { restore_prev: true });
    setBusy(false);
    if (err) { toast.error(err); return; }
    playPackSound(m.key);
    undoable(t(`ย้อนเสียง "${info.label}" เป็นแบบก่อนหน้าแล้ว`, `"${info.label}" switched back to the previous sound`));
  };

  const btn = "inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs hover:border-slate-400 disabled:opacity-50";
  return (
    <li className="grid gap-2 py-2.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{info.label}</p>
        <p className="truncate text-xs text-slate-500">{info.when}</p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-2.5 py-0.5 text-xs ${m.has_audio ? "bg-sky-50 text-sky-800" : "bg-slate-100 text-slate-600"}`}>
          <Icon name={m.has_audio ? "music" : "volume"} /> <span className="truncate">{m.has_audio ? m.audio_name ?? t("ไฟล์เสียง", "Sound file") : t(`เสียงเดิม · ${info.base}`, `Original · ${info.base}`)}</span>
        </span>
        {bank.canManage ? (
          <label className="flex min-w-[9rem] flex-1 items-center gap-1.5 text-xs text-slate-500">
            <input type="range" min={0} max={150} step={5} value={Math.round(vol * 100)} onChange={(e) => setVol(Number(e.target.value) / 100)}
              onPointerUp={() => { playPackSound(m.key, { volume: vol }); void saveVol(); }} onKeyUp={() => void saveVol()} className="min-w-0 flex-1" aria-label={t(`ความดัง ${info.label}`, `${info.label} volume`)} />
            <span className="w-9 text-right tabular-nums">{pct(vol)}</span>
          </label>
        ) : <span className="text-xs text-slate-400">{t("ดัง", "Volume")} {pct(m.volume)}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => playPackSound(m.key)} className={btn} aria-label={t(`ฟังเสียง ${info.label}`, `Play ${info.label}`)}><Icon name="play" /> {t("ฟัง", "Play")}</button>
        {bank.canManage && (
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
