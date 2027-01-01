"use client";

// ============================================================
// 📦 แพ็คสินค้า — /packing (ช่วงทดลอง · docs/packing-station.md)
// ยิงใบปะหน้า → เช็กของ → กล่อง/หมายเหตุ → กล้องอัด ≤ 60 วิ → จบเร็วด้วยใบถัดไป/การ์ด/แป้นเหยียบ/ปุ่มใหญ่
// ตัวสถานี = components/packing-station · กติกา = lib/packing · API = /api/packing
// ⚠️ ไม่ตัดสต๊อก ไม่ส่งสถานะไปร้านค้า · คลิปเก็บในเครื่องโต๊ะแพ็คจนกว่าจะเชื่อม NAS (§13)
// ============================================================

import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { PackingStation } from "@/components/packing-station";
import { LangToggle, useT } from "@/components/i18n";
import { PackLowStockChip } from "@/components/packing-station/low-stock-chip";

export default function PackingPage() {
  const { user, permsReady } = useAuth();
  const canPack = usePermission("packing.pack");
  const t = useT();
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 py-3 sm:px-4">
        <div className="mb-3 flex items-start gap-3 max-lg:hidden">{/* ครึ่งจอ: หัวนี้ย้ายไปแถบพับของสถานีแพ็ค · มือถือ: หัวแถวเดียว + เมนู ⋮ (phone-shell) */}
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold text-slate-900">{t("แพ็คสินค้า", "Pack orders")}</h1>
            <p className="text-sm text-slate-500">{t("ยิงใบปะหน้า → เช็กของ → ปิดกล่อง · กล้องอัดคลิปไว้เป็นหลักฐาน · จับเวลาคนแพ็ค", "Scan label → check items → close box · the camera records a clip as proof · packing is timed")}</p>
          </div>
          {/* 🌐 สลับภาษา (ของกลาง · จำต่อเครื่อง) — เจ้าของเลือก 2026-12-06 ข้อเสนอ 1, 2 */}
          {/* ของใกล้หมด (เฉพาะหัวหน้า · เจ้าของเลือก 2026-12-17) → ไปแท็บสั่งซื้อเติมคลังออนไลน์ */}
          <PackLowStockChip className="shrink-0" />
          <LangToggle className="shrink-0 bg-white" />
        </div>
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking permissions…")} />
          : !canPack ? <AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์แพ็คสินค้า (packing.pack)", "This page is for people with packing permission (packing.pack)")} />
          : <PackingStation packerName={user?.name || user?.email || t("ไม่ทราบชื่อ", "Unknown")} packerId={user?.id ?? null} />}
      </div>
    </PlaygroundShell>
  );
}
