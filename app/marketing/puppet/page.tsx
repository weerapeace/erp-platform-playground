"use client";
/**
 * /marketing/puppet — สตูดิโอขยับรูปวาด: ใส่กระดูกให้รูปวาดแล้วทำให้ขยับตามเวลา (เจ้าของเลือกแบบ B + ข้อ 1-4 · 2026-12-25)
 *   ไม่มี ?id = งานของฉัน · ?id=<id> = หน้าแก้ · สิทธิ์ tasks.view (ดู) / tasks.edit (แก้) · คู่มือ docs/puppet2d.md
 */
import dynamic from "next/dynamic";
import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState } from "@/components/state-views";

const PuppetView = dynamic(() => import("./puppet-view").then((m) => m.PuppetView), { ssr: false, loading: () => <LoadingState /> });

export default function PuppetPage() {
  return (
    <PlaygroundShell>
      <Suspense fallback={<LoadingState />}>
        <PuppetView />
      </Suspense>
    </PlaygroundShell>
  );
}
