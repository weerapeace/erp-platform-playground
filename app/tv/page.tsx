"use client";
/**
 * 📺 /tv?k=<โทเคน> — หน้าที่เปิดค้างบนกล่อง Mi Box
 *   โทเคนอ่านอย่างเดียว (สร้าง/ยกเลิกที่ ตั้งค่า › ทีวีโรงงาน) · ไม่ต้องล็อกอิน · ไม่เขียนข้อมูลใด ๆ
 *   เก็บโทเคนไว้ในเครื่อง → เปิดใหม่แบบไม่มี ?k= ก็ยังใช้ได้ (กล่องบางรุ่นตัด query ตอนเปิดเอง)
 */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TvKiosk } from "@/components/tv-dashboard/kiosk";

const LS_KEY = "erp_tv_key";

function TvInner() {
  const sp = useSearchParams();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  // บอกตัวเฝ้าจอ (app/tv/layout.tsx) ว่าหน้าขึ้นแล้ว → ไม่ต้องโชว์ "เปิดจอทีวีไม่สำเร็จ"
  useEffect(() => { (window as unknown as { __tvReady?: () => void }).__tvReady?.(); }, []);
  useEffect(() => {
    const fromUrl = sp.get("k");
    if (fromUrl) { try { localStorage.setItem(LS_KEY, fromUrl); } catch { /* ignore */ } setKey(fromUrl); return; }
    try { setKey(localStorage.getItem(LS_KEY)); } catch { setKey(null); }
  }, [sp]);

  const fetcher = useCallback(async () => {
    const res = await fetch("/api/tv/feed", { headers: { "x-tv-key": key ?? "" }, cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false as const, status: res.status, error: j.error ?? `โหลดไม่ได้ (${res.status})`, code: j.code };
    return { ok: true as const, data: j.data };
  }, [key]);
  const soundFetcher = useCallback(async (k: string) => {
    const res = await fetch(`/api/tv/sounds?key=${encodeURIComponent(k)}`, { headers: { "x-tv-key": key ?? "" }, cache: "no-store" });
    if (!res.ok) return null;
    const j = await res.json().catch(() => null);
    return j ? { audio: j.audio ?? null, updated_at: j.updated_at ?? null } : null;
  }, [key]);

  if (key === undefined) return <div className="fixed inset-0 bg-black" />;
  if (!key) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-slate-900 p-10 text-center text-white">
        <div className="text-5xl font-semibold">ยังไม่ได้ใส่ลิงก์ทีวี</div>
        <div className="text-2xl text-slate-300">เปิดลิงก์ที่ได้จากหน้า ตั้งค่า › ทีวีโรงงาน (ลิงก์จะมี ?k=… ต่อท้าย)</div>
      </div>
    );
  }
  return <TvKiosk key={key} fetcher={fetcher} soundFetcher={soundFetcher} />;
}

export default function TvPage() {
  return <Suspense fallback={<div className="fixed inset-0 bg-black" />}><TvInner /></Suspense>;
}
