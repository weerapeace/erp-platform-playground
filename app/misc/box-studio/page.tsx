"use client";

/**
 * /misc/box-studio — 📦 ออกแบบกล่อง (บล็อกตัด) · แอป "งานอื่นๆ"
 *   เลือกทรง → กรอกขนาด → ตรวจแบบคลี่ → ทดลองพับ 3D → พิมพ์ต้นแบบ A4 / ส่งไฟล์ร้านทำบล็อกมีด (SVG/PDF 1:1 · CSV)
 *   สิทธิ์ box_studio.view / box_studio.edit · สูตร lib/box-studio · คู่มือ docs/box-studio.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { BoxStudioApp } from "./box-app";

export default function BoxStudioPage() {
  return (
    <PlaygroundShell>
      <BoxStudioApp />
    </PlaygroundShell>
  );
}
