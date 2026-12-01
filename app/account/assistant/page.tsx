"use client";

/**
 * /account/assistant — ผู้ช่วยของฉัน (ความจำ · สั่งอะไรได้ · ตั้งค่า)
 * เนื้อหาอยู่ในของกลาง <AssistantPage /> (components/assistant) · คู่มือ docs/assistant-memory.md
 */
import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { AssistantPage } from "@/components/assistant";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";

export default function AssistantRoute() {
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-5">
        <h1 className="mb-1 flex items-center gap-2 text-xl font-semibold text-slate-900"><Icon value="i:robot" /> ผู้ช่วยของฉัน</h1>
        <p className="mb-4 text-sm text-slate-500">ความจำและคำสั่งของผู้ช่วย ใช้ร่วมกันทุกช่องทาง: Claude (แอป/เสียง) · ไมค์ใน ERP · LINE</p>
        <Suspense fallback={<LoadingState rows={6} />}><AssistantPage /></Suspense>
      </div>
    </PlaygroundShell>
  );
}
