"use client";

// ============================================================
// ⭐ รีวิวสินค้า (ทุกร้าน) — /order-ops/reviews (แอปช่องทางขาย · เจ้าของเลือก 2026-12-01 แบบในตัวอย่าง + ข้อเสนอ 1, 2, 3, 6)
// แท็บ: รีวิว (ค่าเริ่ม) · ลูกค้าบ่นอะไร (?tab=issues) · ตอบอัตโนมัติ (?tab=auto)
// ชิ้นส่วน components/review-center · API /api/reviews · กติกา lib/review-center · คู่มือ docs/review-center.md
// ⚠️ ตอบบนร้าน = ลูกค้าเห็นทันที (Shopee ตอบได้ครั้งเดียว) → มีหน้ายืนยันทุกครั้ง · ตอบอัตโนมัติค่าเริ่ม "ปิด"
// ============================================================

import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { ReviewCenter } from "@/components/review-center";

export default function ReviewsPage() {
  const { permsReady } = useAuth();
  const canView = usePermission("reviews.view");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 py-3 sm:px-4">
        {!permsReady ? <LoadingState label="กำลังตรวจสิทธิ์…" />
          : !canView ? <AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูรีวิวสินค้า (reviews.view)" />
          : <Suspense fallback={<LoadingState />}><ReviewCenter /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}
