/**
 * สตูดิโอวิดีโอโปรโมท — เสียงประกอบท่า (ข้อเสนอข้อ 6 · 2026-12-16)
 *   สังเคราะห์เสียงในเบราว์เซอร์ทั้งหมด (ไม่มีไฟล์เสียง ไม่ติดลิขสิทธิ์):
 *     วูบ = เปลี่ยนฉาก (ฉากที่ตั้งท่าเปลี่ยนฉาก ยกเว้นตัดตรง) · ป๊อป = สินค้าโผล่ · ติ๊ง = ราคาโผล่ · ตุบ = ท่าปั๊มตรา
 *   buildSoundtrack = ผสมเพลง + เสียงประกอบเป็นเสียงก้อนเดียว (OfflineAudioContext) → จอตัวอย่างกับไฟล์ส่งออกได้ยินเหมือนกัน
 *   ตั้งค่าใน PromoOptions.sfx { on, volume } · ปิด/ไม่มี = เงียบแบบเดิม
 */
import { sceneTiming, videoDuration, videoSpans, type PromoScene } from "./render";

export type SfxKind = "whoosh" | "pop" | "ding" | "thud";
export type SfxEvent = { t: number; kind: SfxKind };

/** เวลาที่ต้องมีเสียง (วินาทีในคลิป) */
export function sfxEvents(scenes: PromoScene[]): SfxEvent[] {
  const spans = videoSpans(scenes), out: SfxEvent[] = [];
  scenes.forEach((sc, i) => {
    const at = spans[i]?.start ?? 0;
    const tm = sceneTiming(sc.engine, sc.items.length, sc.timing, sc.duration);
    const tr = sc.fx?.transition;
    if (i > 0 && tr && tr.base !== "tr_cut") out.push({ t: at, kind: "whoosh" });
    let last = -1;
    for (const s of [...tm.items].sort((a, b) => a - b)) { if (s - last >= 0.12) out.push({ t: at + s + 0.05, kind: "pop" }); last = s; }
    if (sc.texts.price) out.push({ t: at + tm.price + (sc.fx?.price?.base === "pr_count" ? 0.85 : 0.1), kind: sc.fx?.price?.base === "pr_stamp" ? "thud" : "ding" });
  });
  return out.sort((a, b) => a.t - b.t).slice(0, 200);
}

/** วางเสียงหนึ่งเสียงลงใน ctx ที่เวลา when */
function play(ctx: BaseAudioContext, dest: AudioNode, kind: SfxKind, when: number, vol: number) {
  const g = ctx.createGain(); g.connect(dest);
  if (kind === "whoosh") {
    const len = 0.45, buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.2;
    f.frequency.setValueAtTime(400, when); f.frequency.exponentialRampToValueAtTime(3200, when + len * 0.7);
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.5 * vol, when + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    n.connect(f); f.connect(g); n.start(when); n.stop(when + len);
    return;
  }
  const o = ctx.createOscillator();
  if (kind === "pop") {
    o.type = "sine"; o.frequency.setValueAtTime(520, when); o.frequency.exponentialRampToValueAtTime(980, when + 0.06);
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.45 * vol, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.12);
    o.connect(g); o.start(when); o.stop(when + 0.14);
  } else if (kind === "ding") {
    o.type = "triangle"; o.frequency.setValueAtTime(1318, when);
    const o2 = ctx.createOscillator(); o2.type = "sine"; o2.frequency.setValueAtTime(1976, when); o2.connect(g); o2.start(when); o2.stop(when + 0.9);
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.35 * vol, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.85);
    o.connect(g); o.start(when); o.stop(when + 0.9);
  } else {
    o.type = "sine"; o.frequency.setValueAtTime(140, when); o.frequency.exponentialRampToValueAtTime(48, when + 0.22);
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.9 * vol, when + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.3);
    o.connect(g); o.start(when); o.stop(when + 0.32);
  }
}

type MusicIn = { buffer: AudioBuffer; offset: number; volume: number } | null;
type SfxIn = { on: boolean; volume: number } | null | undefined;
/** ผสมเพลง + เสียงประกอบตามเวลาที่กำหนดเอง (งานที่ไม่มีฉาก เช่น ภาพขยับใน Creative Studio) · คืน null ถ้าไม่มีทั้งคู่ */
export async function mixAudio(dur: number, events: SfxEvent[], music: MusicIn, sfx: SfxIn): Promise<AudioBuffer | null> {
  const useSfx = !!sfx?.on && sfx.volume > 0;
  if (!music && !useSfx) return null;
  const rate = 44100, ctx = new OfflineAudioContext(2, Math.ceil(Math.max(0.5, dur) * rate), rate);
  if (music) {
    const s = ctx.createBufferSource(); s.buffer = music.buffer;
    const g = ctx.createGain(); g.gain.value = music.volume; s.connect(g); g.connect(ctx.destination);
    s.start(0, Math.max(0, Math.min(music.offset, music.buffer.duration)));
  }
  if (useSfx) for (const e of events) if (e.t < dur) play(ctx, ctx.destination, e.kind, e.t, sfx!.volume);
  return ctx.startRendering();
}

/** เสียงทั้งคลิป = เพลง (ตามจุดเริ่ม/ระดับเสียงที่ตั้ง) + เสียงประกอบท่า · คืน null ถ้าไม่มีทั้งคู่ */
export const buildSoundtrack = async (scenes: PromoScene[], music: MusicIn, sfx: SfxIn): Promise<AudioBuffer | null> =>
  mixAudio(videoDuration(scenes), sfx?.on ? sfxEvents(scenes) : [], music, sfx);
