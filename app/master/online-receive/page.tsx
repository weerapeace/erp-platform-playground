"use client";

/**
 * รับสินค้าเข้า (ออนไลน์) — /master/online-receive (แอป "ช่องทางขาย" › สินค้า & สต๊อก)
 *   รับสินค้าสำเร็จรูปของแบรนด์ขายออนไลน์ Louis Montini + Pixie Dustie เข้าคลังออนไลน์ (WH-ONLINE)
 *   คนละหน้ากับรับวัตถุดิบ (/purchasing/receive) — เจ้าของสั่ง 2026-12-19 (แบบ A · ที่มา 3 ทาง · ข้อเสนอ 1-5)
 *   แท็บ: ตามใบสั่งงาน (หลัก · ผ่าน QC แล้ว) · ตามใบสั่งซื้อ · ของค้างในคลังสินค้าสำเร็จ · รับแล้ว (ย้อนกลับได้)
 *   ข้อมูล GET /api/online-stock/receive · กติกา lib/online-receive · คู่มือ docs/online-receive.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied, useAuth } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { OnlineReceiveView } from "./receive-view";

export default function OnlineReceivePage() {
  const t = useT();
  const canView = usePermission("stock.view");
  const { permsReady } = useAuth();
  // รอสิทธิ์จริงโหลดเสร็จก่อน — กันหน้า "ไม่มีสิทธิ์" กระพริบตอนเปิด
  if (!canView && !permsReady) return <PlaygroundShell><LoadingState /></PlaygroundShell>;
  if (!canView) return <PlaygroundShell><AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูสต๊อก (stock.view)", "This page needs the stock view permission (stock.view)")} /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <OnlineReceiveView />
    </PlaygroundShell>
  );
}
