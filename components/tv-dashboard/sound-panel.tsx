"use client";
/**
 * 🔊 แท็บ "เสียง" ของหน้า /admin/tv — ชุดเสียงทีวี (อัด/อัปได้ ≤5 วิ · ความดังต่อเสียง · คืนค่าเดิม · ย้อนเสียงก่อนหน้า)
 *   ช่องกลาง 4 เสียง (งานใหม่ · งานเสร็จ · เตือนกล่องแดง · ข้อมูลไม่อัปเดต) + ตั้งเสียงเฉพาะแผนก (ว่าง = ใช้เสียงกลาง)
 *   แต่ละแถว = ของกลาง SoundSlotRow (components/sound-slot) · บันทึกผ่าน /api/tv/sounds (audit tv.sound_update)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { SoundSlotRow } from "@/components/sound-slot";
import { ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { deptByKey, type DeptKey } from "@/lib/dept-status";
import { blankSoundSlot, type SoundSlotMeta, type SoundSlotPatch } from "@/lib/sound-slot";
import { TV_SOUND_INFO, TV_SOUND_KINDS, TV_SOUND_MAX_SEC, tvSoundKey, type TvSoundKind } from "@/lib/tv-dashboard";
import { playTvSound, setTvSoundSlot, syncTvSounds, type TvSoundFetcher } from "./tv-sound";

const fetchAudio: TvSoundFetcher = async (key) => {
  const r = await apiFetch(`/api/tv/sounds?key=${encodeURIComponent(key)}`, { cache: "no-store" });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return j ? { audio: j.audio ?? null, updated_at: j.updated_at ?? null } : null;
};

export function TvSoundPanel({ masterVolume, depts }: { masterVolume: number; depts: DeptKey[] }) {
  const [list, setList] = useState<SoundSlotMeta[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dept, setDept] = useState<DeptKey | "">("");

  const load = useCallback(async () => {
    setErr(null);
    const r = await apiFetch("/api/tv/sounds", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "โหลดชุดเสียงไม่สำเร็จ"); return; }
    setList(j.sounds as SoundSlotMeta[]);
    void syncTvSounds(j.sounds as SoundSlotMeta[], fetchAudio);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const byKey = useMemo(() => new Map((list ?? []).map((m) => [m.key, m])), [list]);
  const customCount = (d: DeptKey) => TV_SOUND_KINDS.filter((k) => byKey.get(tvSoundKey(k, d))?.has_audio).length;

  const save = useCallback(async (key: string, patch: SoundSlotPatch): Promise<string | null> => {
    const r = await apiFetch("/api/tv/sounds", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, ...patch }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return j.error || "บันทึกไม่สำเร็จ";
    const rr = await apiFetch("/api/tv/sounds", { cache: "no-store" });
    const jj = await rr.json().catch(() => ({}));
    if (rr.ok) {
      const next = jj.sounds as SoundSlotMeta[];
      setList(next);
      const m = next.find((x) => x.key === key) ?? blankSoundSlot(key);
      await setTvSoundSlot(m, fetchAudio);   // ฟังเสียงใหม่ได้ทันทีหลังบันทึก
    }
    return null;
  }, []);

  if (err) return <ErrorState title={err} onRetry={() => void load()} />;
  if (!list) return <LoadingState variant="cards" rows={2} />;

  const row = (kind: TvSoundKind, d: DeptKey | null) => {
    const key = tvSoundKey(kind, d);
    const info = TV_SOUND_INFO[kind];
    const general = byKey.get(kind);
    return (
      <SoundSlotRow key={key} m={byKey.get(key) ?? blankSoundSlot(key)} label={info.label} when={info.when}
        baseLabel={d ? (general?.has_audio ? `ใช้เสียงกลาง · ${general.audio_name ?? "ไฟล์เสียง"}` : `ใช้เสียงกลาง · ${info.base}`) : `เสียงเดิม · ${info.base}`}
        canManage maxSec={TV_SOUND_MAX_SEC}
        play={(o) => playTvSound(kind, d, masterVolume, { volume: o?.volume, exactKey: key })}
        save={(patch) => save(key, patch)} />
    );
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="font-semibold text-slate-800">เสียงกลาง (ทุกแผนก)</div>
        <div className="text-xs text-slate-500">อัปไฟล์ mp3 / wav / ogg หรืออัดจากไมค์ — ตัดเงียบหัวและเหลือ {TV_SOUND_MAX_SEC} วิให้เอง · เปลี่ยนแล้วมีปุ่มย้อนกลับ · ทีวีได้เสียงใหม่ในรอบถัดไป (≤1 นาที)</div>
        <ul className="mt-1 divide-y divide-slate-100">{TV_SOUND_KINDS.map((k) => row(k, null))}</ul>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="font-semibold text-slate-800">เสียงเฉพาะแผนก</div>
          <select value={dept} onChange={(e) => setDept(e.target.value as DeptKey | "")} className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
            <option value="">— เลือกแผนก —</option>
            {depts.map((d) => <option key={d} value={d}>{deptByKey(d)?.label ?? d}{customCount(d) ? ` (ตั้งไว้ ${customCount(d)} เสียง)` : ""}</option>)}
          </select>
        </div>
        <div className="text-xs text-slate-500">ไม่ตั้ง = ใช้เสียงกลาง · ตั้งได้เช่น งานเสร็จของ QC เป็นเสียงคนพูด &quot;QC ผ่านแล้ว&quot;</div>
        {dept
          ? <ul className="mt-1 divide-y divide-slate-100">{TV_SOUND_KINDS.map((k) => row(k, dept))}</ul>
          : <div className="mt-2 flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-500"><Icon value="i:music" size={16} />เลือกแผนกด้านบนเพื่อตั้งเสียงของแผนกนั้น</div>}
      </div>
    </div>
  );
}
