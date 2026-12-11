/**
 * 🔊 เสียงบรรยากาศหมู่บ้าน — สังเคราะห์สดด้วย Web Audio (ไม่มีไฟล์เสียง ไม่โหลดอะไรเพิ่ม)
 *   กลางวัน = ลมเบา ๆ + นกร้องเป็นช่วง · แดดเย็น = ลมเบากว่า นกน้อยลง · กลางคืน = จิ้งหรีด
 *   ค่าเริ่ม "ปิด" (เจ้าของเลือก ข้อ 11) — เริ่มได้หลังผู้ใช้กดปุ่มเท่านั้น (นโยบายเบราว์เซอร์) · ดังเบา (gain ≤ 0.08)
 */
import type { VillageTime } from "@/lib/flow-village";

export type Ambience = { setTime: (t: VillageTime) => void; stop: () => void };

export function startAmbience(time: VillageTime): Ambience | null {
  const Ctx = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
  if (!Ctx) return null;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.gain.linearRampToValueAtTime(0.08, ctx.currentTime + 1.5);
  master.connect(ctx.destination);

  // ลม = brown noise → lowpass + LFO ขึ้นลงช้า ๆ
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520;
  const wind = ctx.createGain(); wind.gain.value = 0.5;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08; const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.25;
  lfo.connect(lfoGain).connect(wind.gain);
  noise.connect(lp).connect(wind).connect(master);
  noise.start(); lfo.start();

  let cur = time;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const chirp = () => {
    const t0 = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const base = 2200 + Math.random() * 1800;
    o.type = "sine";
    o.frequency.setValueAtTime(base, t0);
    o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.5), t0 + 0.07);
    o.frequency.exponentialRampToValueAtTime(base * 0.9, t0 + 0.14);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
    o.connect(g).connect(master); o.start(t0); o.stop(t0 + 0.18);
  };
  const cricket = () => {
    const t0 = ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), s = t0 + k * 0.09;
      o.type = "triangle"; o.frequency.value = 4300 + Math.random() * 300;
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.12, s + 0.015); g.gain.linearRampToValueAtTime(0, s + 0.06);
      o.connect(g).connect(master); o.start(s); o.stop(s + 0.07);
    }
  };
  const loop = () => {
    if (cur === "night") { cricket(); timer = setTimeout(loop, 700 + Math.random() * 900); return; }
    const n = 1 + Math.floor(Math.random() * (cur === "day" ? 4 : 2));
    for (let i = 0; i < n; i++) setTimeout(chirp, i * 170);
    timer = setTimeout(loop, (cur === "day" ? 2500 : 5000) + Math.random() * 5000);
  };
  const apply = (t: VillageTime) => {
    cur = t;
    wind.gain.linearRampToValueAtTime(t === "night" ? 0.25 : t === "dusk" ? 0.35 : 0.5, ctx.currentTime + 1);
  };
  apply(time);
  timer = setTimeout(loop, 600);
  return {
    setTime: apply,
    stop: () => {
      if (timer) clearTimeout(timer);
      master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
      setTimeout(() => { try { noise.stop(); lfo.stop(); void ctx.close(); } catch { /* ปิดไปแล้ว */ } }, 500);
    },
  };
}
