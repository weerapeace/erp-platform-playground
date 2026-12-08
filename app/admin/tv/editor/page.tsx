"use client";
/** /admin/tv/editor?dept=<แผนก> — จัดจอทีวีแบบลากวาง (สิทธิ์ tv.manage) · ตัวจัดจริงอยู่ components/tv-dashboard/editor */
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { TvLayoutEditor } from "@/components/tv-dashboard/editor";
import { deptByKey } from "@/lib/dept-status";

function Inner() {
  const sp = useSearchParams();
  const dept = deptByKey(sp.get("dept") ?? "")?.key ?? "production";
  return <TvLayoutEditor initialDept={dept} />;
}

export default function TvEditorPage() {
  const { can, permsReady } = useAuth();
  if (permsReady && !can("tv.manage")) return <PlaygroundShell><AccessDenied message="ต้องมีสิทธิ์ จัดการทีวีโรงงาน (tv.manage)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1600px] space-y-3 px-3 py-4 sm:px-6">
        <Link href="/admin/tv" className="inline-flex items-center gap-1 text-sm text-[#2563EB]"><Icon value="i:chevron-left" size={16} />กลับหน้าแรกทีวีโรงงาน</Link>
        {!permsReady ? <LoadingState /> : <Suspense fallback={<LoadingState />}><Inner /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}
