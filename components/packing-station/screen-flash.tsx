"use client";

/**
 * 🚦 ไฟเต็มจอ (ข้อเสนอ 4 รอบมือถือ · 2026-11-19) — ยิงถูก = ขอบจอเขียว · ผิด = แดง (+ สั่น) · เตือน = เหลือง
 *   เห็นจากไกล ๆ ไม่ต้องอ่านตัวหนังสือ · ไม่บังการกด (pointer-events-none) · ปิดได้ในตั้งค่าสถานี
 */
import { useEffect, useState } from "react";
import type { PackSound } from "@/lib/packing-sound";
import { vibratePattern } from "@/lib/packing-phone";

export type FlashPulse = { kind: PackSound; at: number };
type Tone = "green" | "red" | "amber";

export const pulseTone = (k: PackSound): Tone => (k === "ok" || k === "done" ? "green" : k === "warn" || k === "dup" ? "amber" : "red");
/** สั่น (Android) — ถูก = สั้น · เสร็จ = 2 จังหวะ · เตือน = กลาง · ผิด = ยาว 2 ครั้ง (แบบสั่น: lib/packing-phone · 2026-12-16 ข้อเสนอ 4) */
export function vibrateFor(k: PackSound) {
  if (typeof navigator === "undefined" || !navigator.vibrate) return;
  const p = vibratePattern(k);
  if (p != null) { try { navigator.vibrate(p); } catch { /* บางเครื่องไม่มี */ } }
}

const COLOR: Record<Tone, { ring: string; tint: string }> = {
  green: { ring: "rgba(5,150,105,0.85)", tint: "rgba(16,185,129,0.10)" },
  red: { ring: "rgba(220,38,38,0.9)", tint: "rgba(239,68,68,0.18)" },
  amber: { ring: "rgba(217,119,6,0.85)", tint: "rgba(245,158,11,0.12)" },
};

/** สีตอนยิงของคนนี้ (หน้าตาของฉัน → แอปนี้ · ชุดตาบอดสี/เลือกเอง) — ไม่ส่ง = เขียว/แดง/เหลืองเดิม */
export type FlashColors = { ok: string; bad: string; warn: string };
const rgba = (hex: string, a: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export function ScreenFlash({ pulse, colors }: { pulse: FlashPulse | null; colors?: FlashColors }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!pulse) return;
    setOn(true);
    const t = window.setTimeout(() => setOn(false), pulseTone(pulse.kind) === "green" ? 260 : 700);
    return () => window.clearTimeout(t);
  }, [pulse]);
  if (!pulse) return null;
  const tone = pulseTone(pulse.kind);
  const hex = colors ? (tone === "green" ? colors.ok : tone === "red" ? colors.bad : colors.warn) : null;
  const c = hex && rgba(hex, 0.88) ? { ring: rgba(hex, 0.88)!, tint: rgba(hex, tone === "red" ? 0.18 : 0.11)! } : COLOR[tone];
  return (
    <div aria-hidden data-pk-keep-color className="pointer-events-none fixed inset-0 z-[70] transition-opacity duration-300"
      style={{ opacity: on ? 1 : 0, boxShadow: `inset 0 0 0 10px ${c.ring}`, background: c.tint }} />
  );
}
