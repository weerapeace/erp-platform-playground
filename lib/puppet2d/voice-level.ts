import { VOICE_HZ } from "./types";

/** ความดัง 0-1 ทุก 1/VOICE_HZ วินาที · เทียบกับช่วงดังของไฟล์เอง (อัดเบาก็อ้าปากเต็ม) · เสียงซ่าเบา ๆ = ปิดปาก (pure) */
export function voiceLevels(s: Float32Array, rate: number): number[] {
  const step = rate / VOICE_HZ, n = Math.max(1, Math.ceil(s.length / step)), raw: number[] = [];
  for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let j = Math.floor(i * step); j < Math.min(s.length, (i + 1) * step); j++) { a += s[j] * s[j]; c++; } raw.push(Math.sqrt(a / (c || 1))); }
  const top = [...raw].sort((a, b) => a - b)[Math.floor(n * 0.95)] || 0; if (top < 1e-4) return raw.map(() => 0);
  return raw.map((v) => { const q = v / top; return Math.round(Math.min(1, q < 0.12 ? 0 : (q - 0.12) / 0.75) * 100) / 100; });
}
