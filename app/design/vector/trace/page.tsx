"use client";
/**
 * /design/vector/trace — แปลงรูป PNG/JPG เป็นเวกเตอร์ (Vector Editor เซสชัน 8)
 *   สิทธิ์ vector.view (ใช้/ดาวน์โหลด) · vector.edit (บันทึกเข้าคลัง + เปิดตัวแก้ไข) · คู่มือ docs/vector-trace.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { TraceView } from "./trace-view";

export default function VectorTracePage() {
  return (
    <PlaygroundShell>
      <TraceView />
    </PlaygroundShell>
  );
}
