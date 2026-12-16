"use client";
/**
 * /marketing/promo-video — สตูดิโอวิดีโอโปรโมท (ระยะ 1)
 *   ไม่มี ?id = รายการงาน · ?id=<uuid> = หน้าแก้งาน · สิทธิ์ tasks.view (ดู) / tasks.edit (แก้) · คู่มือ docs/promo-video.md
 */
import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState } from "@/components/state-views";
import { PromoVideoView } from "./promo-video-view";

export default function PromoVideoPage() {
  return (
    <PlaygroundShell>
      <Suspense fallback={<LoadingState />}>
        <PromoVideoView />
      </Suspense>
    </PlaygroundShell>
  );
}
