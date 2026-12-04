"use client";

/**
 * 🎨 Creative Studio — /tasks/studio (แอปจัดการงาน)
 *   รอบ 1: หน้าโปรเจกต์แบนเนอร์ (การ์ดรูป · ตัวกรอง · สร้าง/แก้/ทำซ้ำ/ถังขยะ · มือถือ = ดู + อนุมัติ)
 *   รอบถัดไป: แบบร่างจาก AI + ผืนผ้าใบ + ส่ง Photoshop (แผน memory ai_creative_studio_plan)
 *   สิทธิ์ studio.view / edit / approve / manage · กติกา lib/creative-studio.ts
 */
import { StandaloneShell } from "@/components/standalone-shell";
import { StudioProjects } from "./studio-projects";

export default function CreativeStudioPage() {
  return (
    <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet">
      <StudioProjects />
    </StandaloneShell>
  );
}
