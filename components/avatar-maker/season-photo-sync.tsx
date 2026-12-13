"use client";
/**
 * ตัวเช็กรูปโปรไฟล์ชุดเทศกาลเบื้องหลัง (วางใน shell · โหลดแบบ dynamic) — ไม่มีหน้าจอ
 *   เช็กเป็นช่วง (ใช้ตัวละครเป็นรูป = ทุก 2 ชม. · ไม่ใช้ = วันละครั้ง) · ต้องทำรูปใหม่จึงโหลดตัววาด (season-photo.ts)
 */
import { useEffect } from "react";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";

const KEY = "avatar-season-photo-check:";
/** วางได้หลายจุดในหน้า (แถบข้าง PC/มือถือ) — ให้ทำงานรอบเดียวต่อแท็บ */
let running = false;

export function SeasonPhotoSync() {
  const { user, refreshProfile } = useAuth();
  const uid = user?.id;
  useEffect(() => {
    if (!uid || typeof window === "undefined") return;
    let next = 0;
    try { next = Number(localStorage.getItem(KEY + uid)) || 0; } catch { /* ไม่มีที่เก็บ */ }
    if (Date.now() < next || running) return;
    let live = true;
    const t = window.setTimeout(() => {
      if (running) return;
      running = true;
      try { localStorage.setItem(KEY + uid, String(Date.now() + 10 * 60_000)); } catch { /* แท็บอื่นไม่ซ้ำภายใน 10 นาที */ }
      void (async () => {
        const r = await apiFetch("/api/avatar-parts/seasons?photo=1");
        const j = await r.json().catch(() => ({}));
        const c = r.ok && !j.error ? j.data : null;
        if (!c || !live) return;
        try { localStorage.setItem(KEY + uid, String(Date.now() + (c.uses_chibi ? 2 : 24) * 3600_000)); } catch { /* ไม่มีที่เก็บ */ }
        if (c.restored && !c.need) { await refreshProfile?.(); return; }
        if (!c.need) return;
        const m = await import("./season-photo");
        const url = await m.syncSeasonPhoto(c);
        if (url !== undefined && live) await refreshProfile?.();
      })().catch(() => { /* ลองใหม่รอบหน้า */ }).finally(() => { running = false; });
    }, 8000);   // หลังหน้าโหลดเสร็จ ไม่แย่งงานแรก
    return () => { live = false; window.clearTimeout(t); };
  }, [uid, refreshProfile]);
  return null;
}
