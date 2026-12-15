"use client";

// ============================================================
// แต่งหน้าร้าน (หน้าเต็ม) — เปิดจากแท็บ "แต่งหน้าร้าน" ในกล่องแคมเปญหน้า /tasks
// ตัวแต่งจริงอยู่ที่ของกลาง components/storefront-designer/editor.tsx · คู่มือ docs/storefront-designer.md
// ============================================================

import { useParams } from "next/navigation";
import { StandaloneShell } from "@/components/standalone-shell";
import { useT } from "@/components/i18n";
import { StorefrontEditor } from "@/components/storefront-designer/editor";

export default function StorefrontDesignPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  return (
    <StandaloneShell title={t("แต่งหน้าร้าน", "Storefront designer")} icon="i:building-store" accent="violet">
      <StorefrontEditor id={String(id)} />
    </StandaloneShell>
  );
}
