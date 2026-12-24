// เสียงระนาด + น้ำเบา ๆ ของหน้าลิงก์ลูกค้า — สร้างเสียงในเบราว์เซอร์ (ไม่มีไฟล์เสียง ไม่ติดลิขสิทธิ์)
//   ปิดไว้เสมอจนกว่าลูกค้ากดเปิดเอง · บันไดเสียงไทย = แบ่งช่วงเสียงเป็น 7 ส่วนเท่ากัน เล่นแบบ 5 เสียง
const SCALE = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12];
const note = (i: number) => 392 * 2 ** (SCALE[i] / 7);

export function startAmbience(): () => void {
  const ctx = new AudioContext();
  const out = ctx.createGain();
  out.gain.value = 0; out.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 1.5); out.connect(ctx.destination);

  // น้ำ: เสียงซ่ากรองต่ำ ดังเบาเป็นคลื่น
  const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0, last = 0; i < d.length; i++) { last = (last + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = last * 3; }
  const water = ctx.createBufferSource(), low = ctx.createBiquadFilter(), wg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
  water.buffer = buf; water.loop = true; low.type = "lowpass"; low.frequency.value = 700; wg.gain.value = 0.1; lfo.frequency.value = 0.16; lg.gain.value = 0.05;
  water.connect(low).connect(wg).connect(out); lfo.connect(lg).connect(wg.gain); water.start(); lfo.start();

  const strike = (freq: number, at: number, vol: number) => {
    for (const [mul, v, len] of [[1, 1, 0.9], [3.9, 0.22, 0.18]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq * mul;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol * v, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.05);
    }
  };
  let i = 4, next = ctx.currentTime + 0.4;
  const timer = setInterval(() => {
    while (next < ctx.currentTime + 0.5) {
      const roll = Math.random() < 0.12;
      i = Math.min(SCALE.length - 1, Math.max(0, i + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
      if (roll) for (let k = 0; k < 6; k++) strike(note(i), next + k * 0.075, 0.07);
      else if (Math.random() > 0.18) strike(note(i), next, 0.13);
      next += roll ? 0.9 : 0.45;
    }
  }, 150);
  return () => { clearInterval(timer); out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, 0.15); setTimeout(() => void ctx.close(), 700); };
}
