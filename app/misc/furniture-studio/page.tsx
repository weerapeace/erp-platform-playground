"use client";

/**
 * /misc/furniture-studio — 🪑 ออกแบบเฟอร์นิเจอร์ · แอป "งานอื่นๆ"
 *   เลือกแบบ → ใส่ขนาด → ดู 3D/ดึงแยก/ประกอบทีละขั้น → รายการตัดไม้ + ผังจัดลงแผ่น → คู่มือประกอบ + ต้นทุน
 *   รอบแรก (2026-12-21) ทดลองในเครื่อง: เก็บแบบในเบราว์เซอร์ · สูตร lib/furniture-studio · คู่มือ docs/furniture-studio.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { FurnitureStudioApp } from "./studio-app";

export default function FurnitureStudioPage() {
  return (
    <PlaygroundShell>
      <FurnitureStudioApp />
    </PlaygroundShell>
  );
}
