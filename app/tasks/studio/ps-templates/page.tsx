"use client";

/** ลิงก์เดิมของคลังเทมเพลต (/tasks/studio/ps-templates · ?lettering=<id>) — หน้าเดียวกับ /tasks/studio */
import { Suspense } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { LoadingState } from "@/components/state-views";
import { TemplatesView } from "./templates-view";

// TemplatesView อ่าน ?t= ?d= จากที่อยู่เว็บ → ต้องอยู่ใน Suspense ไม่งั้นสร้างเว็บจริงไม่ผ่าน (tsc และเทสต์จับไม่ได้)
export default function Page() {
  return <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet"><Suspense fallback={<div className="p-4"><LoadingState variant="cards" rows={6} /></div>}><TemplatesView /></Suspense></StandaloneShell>;
}
