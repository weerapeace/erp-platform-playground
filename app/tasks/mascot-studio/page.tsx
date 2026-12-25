"use client";

/** /tasks/mascot-studio — 🎀 ทำตัวละครขยับได้: วางภาพ → จุดขยับ → ท่าและคำพูด → ส่งหน้าร้าน/เก็บไฟล์ · คู่มือ docs/mascot-studio.md */
import { StandaloneShell } from "@/components/standalone-shell";
import { MascotStudioApp } from "./studio-app";

export default function MascotStudioPage() {
  return (
    <StandaloneShell title="Mascot Studio" icon="i:sparkles" accent="violet">
      <MascotStudioApp />
    </StandaloneShell>
  );
}
