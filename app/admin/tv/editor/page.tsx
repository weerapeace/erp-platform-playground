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
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon value="i:device-tv" /> จัดจอทีวี</h1>
            <p className="mt-0.5 text-sm text-slate-500">ลากวางกล่องบนตาราง 16×9 ช่อง · บันทึกร่างก่อน แล้วกดเผยแพร่ ทีวีจะเปลี่ยนภายใน 1 นาที</p>
          </div>
          <Link href="/admin/tv" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><Icon value="i:arrow-left" size={16} className="mr-1" />ตั้งค่าทีวี</Link>
        </div>
        {!permsReady ? <LoadingState /> : <Suspense fallback={<LoadingState />}><Inner /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}
