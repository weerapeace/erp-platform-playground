"use client";

import { useParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { VectorEditorView } from "./editor-view";

/** /design/vector/[id] — ตัวแก้ไข Vector (เซสชัน 0: ผ้าใบเปล่า + เปิดไฟล์ + เวอร์ชัน · เครื่องมือวาดมาในเซสชันถัดไป) */
export default function VectorEditorPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <PlaygroundShell>
      <VectorEditorView id={id} />
    </PlaygroundShell>
  );
}
