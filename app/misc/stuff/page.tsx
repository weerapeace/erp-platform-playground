"use client";

/**
 * /misc/stuff — 📦 ของของฉัน (แอป "งานอื่นๆ") · ของส่วนตัว เห็นแค่ของตัวเอง
 *   3 มุมมอง: กริดรูป · แยกตามกล่อง · เปิดทีละกล่อง · ป้าย QR ติดกล่อง · AI ดูรูป · ประวัติ · ถังขยะ
 *   สั่งผ่านแชตได้ทุกอย่าง (เครื่องมือ stuff_find / stuff_item / stuff_box / stuff_status) · สิทธิ์ stuff.use · กติกา lib/stuff.ts
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { StuffApp } from "./stuff-app";

export default function StuffPage() {
  return (
    <PlaygroundShell>
      <StuffApp />
    </PlaygroundShell>
  );
}
