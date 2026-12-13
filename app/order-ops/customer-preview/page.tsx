"use client";
// 🪄 ทำตัวอย่างให้ลูกค้า — /order-ops/customer-preview · เนื้อหาหน้า = ./view.tsx (เจ้าของสั่ง 2026-12-13)
import { Suspense } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { CustomerPreviewView } from "./view";

export default function CustomerPreviewPage() {
  const t = useT();
  const { permsReady } = useAuth();
  const canView = usePermission("order_ops.view");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 py-3 sm:px-4">
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking permissions…")} />
          : !canView ? <AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูงานหลังขาย (order_ops.view)", "This page needs the after-sales view permission (order_ops.view)")} />
          : <Suspense fallback={<LoadingState />}><CustomerPreviewView /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}
