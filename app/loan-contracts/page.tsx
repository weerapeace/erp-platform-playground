"use client";

/**
 * สัญญาเงินกู้ (Loan Contracts) — Master Data v2 (Phase 1a)
 * URL: /loan-contracts · ตาราง loan_contracts · จัดการ field ที่ /admin/schema-sync (โมดูล: สัญญาเงินกู้)
 * ใช้ของกลาง MasterCRUDPage → ตาราง/ฟอร์ม/ค้นหา/สิทธิ์/ประวัติ/Export ครบ · เลขรันอัตโนมัติจาก trigger
 */

import { LoadingState } from "@/components/state-views";
import dynamic from "next/dynamic";
import { LOAN_CONTRACTS_CONFIG } from "./config";

const MasterCRUDPage = dynamic(
  () => import("@/components/master-crud").then((m) => m.MasterCRUDPage),
  { ssr: false, loading: () => <LoadingState /> },
);

export default function LoanContractsPage() {
  return <MasterCRUDPage config={LOAN_CONTRACTS_CONFIG} />;
}
