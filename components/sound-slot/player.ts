"use client";
/**
 * 🔊 ตัวเล่นเสียงกลาง (ของกลาง sound-slot) — AudioContext ตัวเดียวทั้งแอป + ถอดไฟล์ + เล่นไฟล์
 *   ใช้ที่: สถานีแพ็ค (components/packing-station/sounds) · ทีวีโรงงาน (components/tv-dashboard/kiosk)
 *   เบราว์เซอร์ต้องมีการกด/แตะครั้งแรกก่อนถึงจะมีเสียง (เรียก getAudioCtx() ในตัวจับปุ่มเพื่อปลดล็อก)
 */
let ctx: AudioContext | null = null;
export const getAudioCtx = (): AudioContext | null => {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      ctx = C ? new C() : null;
    }
    if (ctx?.state === "suspended") void ctx.resume();
    return ctx;
  } catch { return null; }
};

/** data URL → AudioBuffer (ถอดไม่ได้ = null → ผู้เรียกใช้เสียงเดิม) */
export async function decodeSound(dataUrl: string): Promise<AudioBuffer | null> {
  const c = getAudioCtx();
  if (!c) return null;
  try {
    const buf = await (await fetch(dataUrl)).arrayBuffer();
    return await c.decodeAudioData(buf);
  } catch { return null; }
}

/** เล่นไฟล์ที่ถอดแล้ว · gain 1 = ดังเท่าไฟล์ */
export function playBuffer(buffer: AudioBuffer, gain: number): boolean {
  const c = getAudioCtx();
  if (!c || gain <= 0) return false;
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = buffer; g.gain.value = gain;
  src.connect(g).connect(c.destination); src.start();
  return true;
}

/** เสียงสังเคราะห์สั้น ๆ (โน้ตเดียว) — ใช้ทำ "เสียงเดิมของระบบ" */
export function playTone(gainScale: number, freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = 0.25) {
  const c = getAudioCtx();
  if (!c || gainScale <= 0) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  const t0 = c.currentTime + start;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * gainScale), t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
