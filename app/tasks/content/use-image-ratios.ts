"use client";
import { useEffect, useState } from "react";
import { r2ImageUrl } from "@/lib/r2-image";

/** สัดส่วนรูป (กว้าง/สูง) อ่านจากรูปย่อ w=240 ในเบราว์เซอร์ — ไม่ยิง API เพิ่ม · ใช้เตือนสัดส่วนก่อนโพสต์ */
export function useImageRatios(keys: string[]): Record<string, number> {
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const keySig = keys.join("|");
  useEffect(() => {
    let alive = true;
    for (const k of keySig ? keySig.split("|") : []) {
      if (ratios[k] != null) continue;
      const src = r2ImageUrl(k, 240); if (!src) continue;
      const img = new Image();
      img.onload = () => { if (alive && img.naturalHeight) setRatios((m) => ({ ...m, [k]: img.naturalWidth / img.naturalHeight })); };
      img.src = src;
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keySig]);
  return ratios;
}
