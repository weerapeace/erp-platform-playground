"use client";
/** /admin/tv/announce?tab=tv|urgent — หน้า "ประกาศ" ของทีวีโรงงาน (สิทธิ์ tv.manage) · ตัวจริงอยู่ components/tv-dashboard/announce-page */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { TvAnnouncePage, type TvAnnounceKind } from "@/components/tv-dashboard/announce-page";
import { apiFetch } from "@/lib/api";
import { DEFAULT_TV_LOOK, announceAt, lookFlags, type TvLive, type TvSettings } from "@/lib/tv-dashboard";
import type { TvDevice } from "@/lib/tv-dashboard-server";

type Data = { settings: TvSettings; devices: TvDevice[]; live?: TvLive };

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const kind: TvAnnounceKind = sp.get("tab") === "urgent" ? "urgent" : "tv";
  const load = useCallback(async () => {
    setErr(null);
    const r = await apiFetch("/api/tv/admin", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "โหลดไม่สำเร็จ"); return; }
    setData(j as Data);
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <ErrorState title="โหลดข้อมูลทีวีไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!data) return <LoadingState />;
  return (
    <TvAnnouncePage live={data.live} devices={data.devices} look={lookFlags(data.settings?.look ?? DEFAULT_TV_LOOK, "full")} at={announceAt(data.settings.head)}
      kind={kind} onKind={(k) => router.replace(`/admin/tv/announce${k === "urgent" ? "?tab=urgent" : ""}`, { scroll: false })}
      onBack={() => router.push("/admin/tv")}
      onLive={(patch) => setData((d) => (d ? { ...d, live: { ...(d.live ?? { announce: null, soundTest: null }), ...patch } } : d))} />
  );
}

export default function TvAnnounceRoute() {
  const { can, permsReady } = useAuth();
  if (permsReady && !can("tv.manage")) return <PlaygroundShell><AccessDenied message="ต้องมีสิทธิ์ จัดการทีวีโรงงาน (tv.manage)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1120px] px-3 py-4 sm:px-6 sm:py-6">
        {!permsReady ? <LoadingState /> : <Suspense fallback={<LoadingState />}><Inner /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}
