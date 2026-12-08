"use client";

/**
 * บัตรเครดิต & วงเงินหมุนเวียน (debt_cards) — หนี้แบบเบา
 * URL: /debt-cards · ตาราง debt_cards · จัดการ field ที่ /admin/schema-sync (โมดูล: บัตรเครดิต & วงเงินหมุนเวียน)
 *
 * แนวคิด: ไม่มีตารางผ่อน/ใบเบิก — 1 แถว = 1 บัตร เก็บ "ยอดตามใบแจ้งยอดล่าสุด + วันครบกำหนด + จ่ายแล้วเท่าไหร่"
 * ทุกเดือนแก้ยอด/วันตามใบใหม่ · โผล่ที่หน้าหนี้ธนาคาร (/bank-debts) และกระดานเงินสด (การ์ด 🔒 วันครบกำหนด)
 * ใช้ของกลาง MasterCRUDPage ทั้งหมด (ตาราง/ฟอร์ม/ตัวเลือกธนาคาร/บริษัท/ประวัติ)
 */
import { LoadingState } from "@/components/state-views";
import dynamic from "next/dynamic";
import { DEBT_CARDS_CONFIG } from "./config";

const MasterCRUDPage = dynamic(
  () => import("@/components/master-crud").then((m) => m.MasterCRUDPage),
  { ssr: false, loading: () => <LoadingState /> },
);

export default function DebtCardsPage() {
  return <MasterCRUDPage config={DEBT_CARDS_CONFIG} />;
}
