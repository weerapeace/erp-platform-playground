"use client";
/**
 * /design/vector/font-creator — สร้างฟอนต์เอง (Vector Editor · รอบ R-E)
 *   ไม่มี ?id = รายการฟอนต์ · ?id=<uuid> = หน้าทำฟอนต์ · สิทธิ์ vector.view (ดู) / vector.edit (แก้)
 *   คู่มือ: docs/font-creator.md
 */
import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState } from "@/components/state-views";
import { FontCreatorView } from "./font-creator-view";

export default function FontCreatorPage() {
  return (
    <PlaygroundShell>
      <Suspense fallback={<LoadingState />}>
        <FontCreatorView />
      </Suspense>
    </PlaygroundShell>
  );
}
