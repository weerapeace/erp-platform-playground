"use client";

/**
 * ด่าน "ต้องเข้าสู่ระบบก่อน" สำหรับหน้าที่ไม่ได้อยู่ในเชลล์หลัก (PlaygroundShell มีด่านของมันเองอยู่แล้ว)
 *   ยังไม่ล็อกอิน → พาไป /login?next=<หน้านี้> · ล็อกอินแล้วหน้า login พากลับมาเอง
 *   ใช้ที่: app/page.tsx (หน้าแรก isgtrading.com) · app/apps/page.tsx (หน้ารวมแอป)
 *   ห้ามใช้กับหน้าสาธารณะ (/go, หน้าร้าน, /solo, /s, /offer, callback ฯลฯ)
 *   session เก็บในเบราว์เซอร์ (localStorage) → เซิร์ฟเวอร์รู้ไม่ได้ จึงต้องเช็กในหน้า
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { loginHref } from "@/lib/login-page-config";
import { useAuth } from "./index";

/** คืน true ระหว่างที่ยังไม่รู้ว่าเข้าระบบไหม หรือกำลังพาไปหน้า login (หน้าควรโชว์แค่หน้าโหลด) */
export function useRequireLogin(): boolean {
  const { user, ready } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (ready && !user) router.replace(loginHref(window.location.pathname + window.location.search));
  }, [ready, user, router]);
  return !ready || !user;
}
