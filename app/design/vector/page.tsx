"use client";

import { PlaygroundShell } from "@/components/playground-shell";
import { VectorLibraryView } from "./library-view";

/** /design/vector — คลังไฟล์ Vector Editor (ไฟล์งานลูกค้า ผูกใบสั่งขาย · เก็บใน Google Drive) */
export default function VectorLibraryPage() {
  return (
    <PlaygroundShell>
      <VectorLibraryView />
    </PlaygroundShell>
  );
}
