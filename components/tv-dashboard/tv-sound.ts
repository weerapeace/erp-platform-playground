"use client";
/**
 * 🔊 เสียงทีวีโรงงาน — งานเข้าใหม่ · งานเสร็จ · เตือนกล่องแดง · ข้อมูลไม่อัปเดต
 *   ลำดับเล่น: ไฟล์ช่องแผนก ("done@qc") → ไฟล์ช่องกลาง ("done") → เสียงสังเคราะห์ของระบบ
 *   ความดัง = ความดังรวมทีวี (0–100 · ค่าตั้ง) × ความดังของช่อง (0–150%)
 *   ไฟล์โหลดทีละช่อง + เก็บแคชในเครื่อง (localStorage ตาม updated_at) — ใช้ตัวเล่นของกลาง components/sound-slot/player
 */
import { decodeSound, getAudioCtx, playBuffer, playTone } from "@/components/sound-slot/player";
import { pickTvSoundKey, type TvSoundKind } from "@/lib/tv-dashboard";
import type { SoundSlotMeta } from "@/lib/sound-slot";
import type { DeptKey } from "@/lib/dept-status";

export type TvSoundFetcher = (key: string) => Promise<{ audio: string | null; updated_at: string | null } | null>;
type Entry = { buffer: AudioBuffer | null; volume: number; sig: string };
const bank = new Map<string, Entry>();
const CACHE = "erp.tv.sound.";

export const unlockTvSound = () => { getAudioCtx(); };

/** เสียงสังเคราะห์ของระบบ (s = ความดังรวม 0–1.5) */
function playBase(kind: TvSoundKind, s: number) {
  if (kind === "done") { playTone(s, 660, 0, 0.45, "sine", 0.3); playTone(s, 880, 0.16, 0.45, "sine", 0.3); playTone(s, 1320, 0.32, 0.5, "sine", 0.3); }
  else if (kind === "new") { playTone(s, 880, 0, 0.4, "sine", 0.3); playTone(s, 1175, 0.16, 0.45, "sine", 0.3); }
  else if (kind === "alert") { for (let i = 0; i < 3; i++) { playTone(s, 440, i * 0.5, 0.22, "square", 0.18); playTone(s, 330, i * 0.5 + 0.24, 0.22, "square", 0.18); } }
  else playTone(s, 196, 0, 0.9, "triangle", 0.35);
}

async function audioFor(m: SoundSlotMeta, fetchAudio: TvSoundFetcher): Promise<string | null> {
  try {
    const hit = JSON.parse(localStorage.getItem(CACHE + m.key) ?? "null") as { at: string; audio: string } | null;
    if (hit && hit.at === m.updated_at) return hit.audio;
  } catch { /* ไม่มีแคช */ }
  const r = await fetchAudio(m.key).catch(() => null);
  if (!r?.audio) return null;
  try { localStorage.setItem(CACHE + m.key, JSON.stringify({ at: r.updated_at, audio: r.audio })); } catch { /* เต็ม — โหลดใหม่ครั้งหน้า */ }
  return r.audio;
}

async function loadOne(m: SoundSlotMeta, fetchAudio: TvSoundFetcher) {
  const sig = `${m.updated_at}|${m.has_audio ? 1 : 0}`;
  const cur = bank.get(m.key);
  if (cur && cur.sig === sig) { cur.volume = m.volume; return; }
  const audio = m.has_audio ? await audioFor(m, fetchAudio) : null;
  const buffer = audio ? await decodeSound(audio) : null;
  bank.set(m.key, { buffer, volume: m.volume, sig });
}

/** ตั้งชุดเสียงตามรายการล่าสุด — ถอดไฟล์ใหม่เฉพาะช่องที่เปลี่ยน (เรียกทุกรอบดึงข้อมูลได้) */
export async function syncTvSounds(metas: SoundSlotMeta[], fetchAudio: TvSoundFetcher): Promise<void> {
  const keep = new Set(metas.map((m) => m.key));
  for (const k of [...bank.keys()]) if (!keep.has(k)) bank.delete(k);
  await Promise.all(metas.map((m) => loadOne(m, fetchAudio)));
}

/** ตั้งช่องเดียว (หน้าตั้งค่า — เพิ่งอัป/อัด จะได้ฟังเสียงใหม่ทันที) */
export const setTvSoundSlot = (m: SoundSlotMeta, fetchAudio: TvSoundFetcher) => loadOne(m, fetchAudio);

/** เล่นเสียง · masterVol 0–100 · override.volume = ลองฟังความดังที่ยังไม่บันทึก · exactKey = ฟังช่องนี้ตรง ๆ (หน้าตั้งค่า) */
export function playTvSound(kind: TvSoundKind, dept: DeptKey | null, masterVol: number, override?: { volume?: number; exactKey?: string }) {
  const master = Math.max(0, Math.min(100, masterVol)) / 100;
  const key = override?.exactKey && bank.get(override.exactKey)?.buffer ? override.exactKey : pickTvSoundKey((k) => !!bank.get(k)?.buffer, kind, dept);
  const e = key ? bank.get(key) : bank.get(override?.exactKey ?? kind);
  const s = master * (override?.volume ?? e?.volume ?? 1);
  if (key && e?.buffer) playBuffer(e.buffer, s);
  else playBase(kind, s);
}
