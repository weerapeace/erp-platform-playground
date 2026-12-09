"use client";

/**
 * /design/vector/fonts — คลังฟอนต์แบบใหม่ของ Vector Editor (R-D · แบบ RedesignFonts 2026-12-09) · PC + มือถือ
 *   ฟอนต์ 1 ตระกูล หลายน้ำหนัก · ประเภท 6 แบบ + ใช้กับงาน สลัก/ปัก/พิมพ์ · ฟอนต์โปรดต่อคน · อัปไฟล์เดียว/ทั้งตระกูล (.zip)
 *   คลังกลางเดียวกับ Creative Studio + การ์ดของขวัญ (gift_card_fonts) — หน้า /tasks/studio/fonts ยังใช้ของเดิม (font-library.tsx) ไม่เปลี่ยน
 *   ตัวหน้า: components/vector-editor/fonts/font-library-view.tsx
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { FontLibraryView } from "@/components/vector-editor/fonts/font-library-view";

export default function VectorFontsPage() {
  return (
    <PlaygroundShell>
      <FontLibraryView />
    </PlaygroundShell>
  );
}
