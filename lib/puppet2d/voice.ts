"use client";
/** สตูดิโอขยับรูปวาด — เสียงพูด: วัดความดังให้ปากขยับตาม · เก็บไฟล์ที่กลาง · เล่นพร้อมไทม์ไลน์ · รวมลงวิดีโอ */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { fetchR2Blob, r2ImageUrl } from "@/lib/r2-image";
import type { PuppetDoc } from "./types";
import { voiceLevels } from "./voice-level";

const cache = new Map<string, Promise<AudioBuffer>>();
export function voiceBuffer(key: string, ctx: BaseAudioContext): Promise<AudioBuffer> {
  let p = cache.get(key); if (!p) { p = fetchR2Blob(r2ImageUrl(key)!).then((b) => b.arrayBuffer()).then((b) => ctx.decodeAudioData(b)); p.catch(() => cache.delete(key)); cache.set(key, p); }
  return p;
}
/** dataUrl = WAV จาก toSoundWav */
export async function saveVoice(dataUrl: string, ctx: BaseAudioContext): Promise<{ key: string; dur: number; level: number[] }> {
  const file = await (await fetch(dataUrl)).blob(), buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const fd = new FormData(); fd.append("file", new File([file], "voice.wav", { type: "audio/wav" }));
  const r = await apiFetch("/api/puppet/voice", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.data?.key) throw new Error(j.error || tr("เก็บไฟล์เสียงไม่สำเร็จ", "Couldn't store the sound"));
  cache.set(j.data.key, Promise.resolve(buf));
  return { key: j.data.key, dur: Math.round(buf.duration * 100) / 100, level: voiceLevels(buf.getChannelData(0), buf.sampleRate) };
}
/** เสียงทั้งไฟล์วิดีโอ (ทุกรอบ ตามความเร็ว) */
export async function voiceTrack(doc: PuppetDoc, loops: number): Promise<AudioBuffer | null> {
  const v = doc.voice; if (!v) return null;
  const rate = 44100, off = new OfflineAudioContext(1, Math.ceil((doc.dur / doc.speed) * loops * rate), rate), buf = await voiceBuffer(v.key, off);
  for (let i = 0; i < loops; i++) { const s = off.createBufferSource(), g = off.createGain(); s.buffer = buf; s.playbackRate.value = doc.speed; g.gain.value = v.volume; s.connect(g).connect(off.destination); s.start((i * doc.dur + v.at) / doc.speed); }
  return off.startRendering();
}
