"use client";
/**
 * 📺 ชั้นกล่องของ "หน้า" ในจอแผนก (ของกลางของตัวเล่นทีวี · TvScreenView + หน้าจัดจอ editor.tsx) — รอบ 1 หลายหน้า 2026-12-08
 *   เปลี่ยนหน้า = เปลี่ยน pageKey → ชั้นนี้วาดใหม่พร้อมแอนิเมชันเข้า (เลื่อน / จางหาย / ไม่มี)
 *   พื้นจอ/หัวจออยู่นอกชั้นนี้ → ไม่กระพริบ เห็นแค่กล่องเลื่อนเข้า
 *   ⚠️ กล่องทีวีรุ่นเก่า (Android 9 WebView): ขยับด้วย transform/opacity เท่านั้น · ไม่ใช้ flex gap
 */
import type { ReactNode } from "react";
import type { TvPageTransition } from "@/lib/tv-dashboard";

const CSS = `.tv-pg-slide{-webkit-animation:tvPgSlide .6s ease-out both;animation:tvPgSlide .6s ease-out both}
.tv-pg-fade{-webkit-animation:tvPgFade .6s ease-out both;animation:tvPgFade .6s ease-out both}
@-webkit-keyframes tvPgSlide{from{opacity:0;-webkit-transform:translate3d(120px,0,0)}to{opacity:1;-webkit-transform:translate3d(0,0,0)}}
@keyframes tvPgSlide{from{opacity:0;transform:translate3d(120px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}
@-webkit-keyframes tvPgFade{from{opacity:0}to{opacity:1}}
@keyframes tvPgFade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion: reduce){.tv-pg-slide,.tv-pg-fade{-webkit-animation:none;animation:none}}`;

/** pageKey เปลี่ยน = เล่นแอนิเมชันเข้า · animate false (เปิดหน้าแรก/เปลี่ยนแผนก/โหมดนิ่ง) = โผล่ทันที */
export function TvPageLayer({ pageKey, transition = "none", animate = false, children }: {
  pageKey: string;
  transition?: TvPageTransition;
  animate?: boolean;
  children: ReactNode;
}) {
  const cls = animate && transition !== "none" ? (transition === "fade" ? "tv-pg-fade" : "tv-pg-slide") : "";
  return (
    <>
      <div key={pageKey} className={cls} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>{children}</div>
      {cls && <style>{CSS}</style>}
    </>
  );
}
