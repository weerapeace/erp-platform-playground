/** เล่นเสียงพูดให้ตรงกับไทม์ไลน์: กดเล่น/หยุด/ข้ามเวลา/วนรอบ เสียงตามเสมอ */
import { useEffect } from "react";
import { getAudioCtx } from "@/components/sound-slot/player";
import type { Voice } from "@/lib/puppet2d/types";
import { voiceBuffer } from "@/lib/puppet2d/voice";
import type { Clock } from "./clock";

export function useVoice(clock: Clock, voice: Voice | null | undefined, onError: (e: unknown) => void) {
  const key = voice?.key, at = voice?.at ?? 0, dur = voice?.dur ?? 0, volume = voice?.volume ?? 1;
  useEffect(() => {
    if (!key) return;
    let buf: AudioBuffer | null = null, src: AudioBufferSourceNode | null = null, off = false, last = clock.t, speed = clock.speed;
    const c = getAudioCtx(); if (!c) return;
    const stop = () => { try { src?.stop(); } catch { /* จบไปแล้ว */ } src = null; };
    const tick = () => {
      const t = clock.t, jump = t < last - 0.001 || t > last + 0.25 || speed !== clock.speed, inside = t >= at && t < at + dur; last = t; speed = clock.speed;
      if (!clock.playing || !inside) { stop(); return; }
      if (jump) stop();
      if (!src && buf) { const g = c.createGain(); src = c.createBufferSource(); src.buffer = buf; src.playbackRate.value = clock.speed; g.gain.value = volume; src.connect(g).connect(c.destination); src.start(0, Math.min(t - at, buf.duration)); }
    };
    voiceBuffer(key, c).then((b) => { if (!off) buf = b; }).catch((e) => { if (!off) onError(e); });
    const un = clock.sub(tick); return () => { off = true; un(); stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, key, at, dur, volume]);
}
