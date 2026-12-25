/** นาฬิกาของไทม์ไลน์ — จอกับเส้นเวลาอ่านเองทุกเฟรม ไม่ต้องวาดแผงทั้งหน้าใหม่ */
import { useSyncExternalStore } from "react";
import { mod } from "@/lib/puppet2d/anim";

export class Clock {
  t = 0; playing = false; dur = 2; speed = 1;
  private subs = new Set<() => void>(); private raf = 0; private last = 0;
  sub = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private emit() { this.subs.forEach((f) => f()); }
  seek(t: number) { this.t = Math.max(0, Math.min(this.dur, t)); this.emit(); }
  play() { if (this.playing) return; this.playing = true; if (this.t >= this.dur) this.t = 0; this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); this.emit(); }
  stop = () => { cancelAnimationFrame(this.raf); if (this.playing) { this.playing = false; this.emit(); } };
  private tick = (n: number) => { this.t = mod(this.t + Math.min(0.1, (n - this.last) / 1000) * this.speed, this.dur); this.last = n; this.emit(); if (this.playing) this.raf = requestAnimationFrame(this.tick); };
}
export const useClockTime = (c: Clock) => useSyncExternalStore(c.sub, () => c.t, () => 0);
export const useClockPlaying = (c: Clock) => useSyncExternalStore(c.sub, () => c.playing, () => false);
