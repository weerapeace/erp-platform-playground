"use client";
/**
 * 🎙️ แปลงไฟล์เสียงที่อัป/อัดจากไมค์ (ของกลาง sound-slot) → WAV โมโน 22.05kHz · ตัดเงียบหัว · ยาวไม่เกิน maxSec
 *   สถานีแพ็ค = 2 วิ · ทีวีโรงงาน = 5 วิ (อัดคำพูดได้) · ถอดไม่ได้ = throw ข้อความภาษาคน
 */
import { tr } from "@/lib/lang";
import { encodeWav, trimSamples, SOUND_RATE } from "@/lib/packing-sound";
import { getAudioCtx } from "./player";

const toBase64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function toSoundWav(blob: Blob, maxSec: number): Promise<{ dataUrl: string; durationMs: number }> {
  const c = getAudioCtx();
  if (!c) throw new Error(tr("เครื่องนี้เล่นเสียงไม่ได้", "This device can't play sound"));
  let decoded: AudioBuffer;
  try { decoded = await c.decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error(tr("เปิดไฟล์เสียงนี้ไม่ได้ — ลองไฟล์ mp3 หรือ wav", "Can't open this sound file — try an mp3 or wav file")); }
  // ตัดเผื่อก่อนแปลง (ไฟล์ยาวมากจะได้ไม่หนัก) แล้วค่อยตัดละเอียดหลังข้ามเงียบหัว
  const len = Math.min(decoded.length, Math.round(decoded.sampleRate * (maxSec + 3)));
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(len * SOUND_RATE / decoded.sampleRate)), SOUND_RATE);
  const src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const mono = (await off.startRendering()).getChannelData(0);
  const trimmed = trimSamples(mono, SOUND_RATE, maxSec);
  if (!trimmed.length) throw new Error(tr("ไฟล์นี้ไม่มีเสียง", "This file has no sound"));
  return { dataUrl: `data:audio/wav;base64,${toBase64(encodeWav(trimmed, SOUND_RATE))}`, durationMs: Math.round(trimmed.length / SOUND_RATE * 1000) };
}
