"use client";

/**
 * /design/vector/fonts — คลังฟอนต์ (เมนูแอป "ฟอนต์" · เปลือก FontPageLayout · แบบ A 2026-12-10) · PC + มือถือ
 *   ?tab=trash = ถังขยะฟอนต์ · สร้างฟอนต์เอง = /design/vector/font-creator (แท็บเดียวกัน)
 *   คลังกลางเดียวกับ Creative Studio + การ์ดของขวัญ (gift_card_fonts) — หน้า /tasks/studio/fonts ยังใช้ของเดิม (font-library.tsx) ไม่เปลี่ยน
 *   ตัวหน้า: components/vector-editor/fonts/font-library-view.tsx
 */
import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState } from "@/components/state-views";
import { FontLibraryView } from "@/components/vector-editor/fonts/font-library-view";

export default function VectorFontsPage() {
  return (
    <PlaygroundShell>
      <Suspense fallback={<LoadingState />}>
        <FontLibraryView />
      </Suspense>
    </PlaygroundShell>
  );
}
