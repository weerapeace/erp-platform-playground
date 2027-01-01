"use client";

/**
 * ⏳ useIdlePreload — ของกลาง: โหลดโค้ดของป๊อป/แท็บที่แยกไว้ (next/dynamic) "ตอนหน้าว่าง" หลังหน้าแรกขึ้นแล้ว
 *
 *   const loadForm = () => import("./form");                       // ระดับไฟล์ — ตัวเดียวกับที่ส่งให้ dynamic()
 *   const Form = dynamic(() => loadForm().then((m) => m.Form), { ssr: false });
 *   useIdlePreload(PRELOAD);                                       // PRELOAD = [loadForm, …] ระดับไฟล์
 *
 * ได้อะไร: หน้าเปิดไว (ไม่ต้องรอโค้ดป๊อป) แต่กดครั้งแรกไม่ต้องรอ · หน้าที่เปิดค้างทั้งวัน (แพ็ค) มีโค้ดครบก่อนเว็บขึ้นรุ่นใหม่
 * โหลดทีละตัว · โหลดไม่สำเร็จ = เงียบ (ตอนกดจริง dynamic ลองเองอีกที)
 * ห้ามใช้กับของหนักที่แทบไม่มีใครเปิด (three.js · ตัวออกแบบการ์ด) — ปล่อยให้โหลดตอนกด
 */
import { useEffect } from "react";

export function useIdlePreload(loaders: readonly (() => Promise<unknown>)[]) {
  useEffect(() => {
    let stop = false;
    const run = async () => {
      for (const load of loaders) {
        if (stop) return;
        try { await load(); } catch { /* เน็ตสะดุด — ตอนกดจริงค่อยโหลด */ }
      }
    };
    const start = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => void run(), { timeout: 4000 });
      else void run();
    }, 1500);
    return () => { stop = true; window.clearTimeout(start); };
  }, [loaders]);
}
