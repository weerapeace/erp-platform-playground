"use client";

/**
 * /misc/characters — 🧍 ตัวละคร 3D · แอป "งานอื่นๆ"
 *   คลัง (ตัวตั้งต้น + ลุคที่บันทึกไว้ + ถังขยะ) → เปิดหน้าปั้น ปรับหน้า ผม ชุด กระเป๋า ท่า แสง → บันทึก / ถ่ายรูปส่งเข้าคลังไฟล์กลาง
 *   สิทธิ์ characters3d.view / characters3d.edit · กติกา lib/characters-3d · คู่มือ docs/characters-3d.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { CharactersApp } from "./characters-app";

export default function Characters3dPage() {
  return (
    <PlaygroundShell>
      <CharactersApp />
    </PlaygroundShell>
  );
}
