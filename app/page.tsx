"use client";

/**
 * หน้าแรก (isgtrading.com/) — ยังไม่เข้าระบบ → หน้าเข้าสู่ระบบ · เข้าแล้ว → App Launcher (/apps)
 * (เจ้าของสั่ง 2026-12-03 · ด่านกลาง components/auth/require-login)
 * F21: หน้า "Preview ของกลาง" เดิมย้ายไป app/_demos แล้ว
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth";
import { useRequireLogin } from "@/components/auth/require-login";

export default function RootPage() {
  const checking = useRequireLogin();
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!checking && user) router.replace("/apps"); }, [checking, user, router]);
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50" aria-live="polite">
      <span className="w-7 h-7 border-[3px] border-slate-200 border-t-slate-500 rounded-full animate-spin" aria-label="กำลังโหลด" />
    </div>
  );
}
