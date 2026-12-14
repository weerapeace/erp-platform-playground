"use client";
/** พลุกระดาษเล็ก ๆ (แอนิเมชัน party · รอบ 4) — ไฟล์เล็กแยก ให้ทีวี/กระดิ่งใช้ร่วมโดยไม่ลากโค้ดอื่นมา */
import { useMemo, type CSSProperties } from "react";
import { confettiPieces } from "@/lib/notif-style";

export function Confetti() {
  const pieces = useMemo(() => confettiPieces(), []);
  return (
    <span aria-hidden className="notif-confetti pointer-events-none absolute left-1/2 top-3 z-10">
      {pieces.map((p, i) => (
        <i key={i} className="absolute block h-2 w-1.5 rounded-sm" style={{ background: p.color, animation: `notifConfetti 1.1s ease-out ${p.delay}ms forwards`, "--dx": `${p.dx}px`, "--dy": `${p.dy}px`, "--rot": `${p.rot}deg` } as CSSProperties} />
      ))}
    </span>
  );
}
