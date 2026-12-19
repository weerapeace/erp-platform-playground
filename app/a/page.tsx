"use client";

// Endpoint ของ LIFF (/a) — ?me=tasks = งานของฉัน (Task · อนุมัติ/เปลี่ยนสถานะ) · ?me= = หน้าเล็กพนักงาน (payslip/warning/piecework) หรือลูกค้า (orders/schedule) หรือตัวแทนสั่งซื้อ (dealer) หรือพอร์ทัลลูกค้า (portal · app/a/portal-view) · ?orl= = รับของเข้า (บอทรับของ · app/a/orl-view) · ?cq= = สแกน QR ไลน์บริษัท · ?join= = สมัครรับสลิปด้วยบัตร QR · นอกนั้น = หน้าอนุมัติเล็ก (อ่าน token จาก ?token= หรือ liff.state)
import { useEffect, useState } from "react";
import { liffParam, loadLiff } from "@/lib/liff-client";
import { isLineSelfPage } from "@/lib/line-self-view";
import { isLineCustomerPage } from "@/lib/line-customer-view";
import { LINE_TASK_PAGE } from "@/lib/line-task-view";
import dynamic from "next/dynamic";
import { LoadingState } from "@/components/state-views";

// แต่ละคนเปิดเห็นหน้าเดียว → โหลดเฉพาะหน้าที่เปิดจริง (เดิมโหลดทุกหน้ารวมกัน หน้าโตขึ้นทุกครั้งที่เพิ่มหน้าใหม่)
// หน้าใหม่ใน /a ให้เพิ่มแบบนี้ ห้าม import ตรง
const wait = () => <LoadingState className="py-16" />;
const ApproveView = dynamic(() => import("./approve-view").then((m) => m.ApproveView), { ssr: false, loading: wait });
const CompanyQrView = dynamic(() => import("./company-qr-view").then((m) => m.CompanyQrView), { ssr: false, loading: wait });
const CustomerView = dynamic(() => import("./customer-view").then((m) => m.CustomerView), { ssr: false, loading: wait });
const DealerView = dynamic(() => import("./dealer-view").then((m) => m.DealerView), { ssr: false, loading: wait });
const PortalView = dynamic(() => import("./portal-view").then((m) => m.PortalView), { ssr: false, loading: wait });
const JoinView = dynamic(() => import("./join-view").then((m) => m.JoinView), { ssr: false, loading: wait });
const SelfView = dynamic(() => import("./self-view").then((m) => m.SelfView), { ssr: false, loading: wait });
const OrlMiniPage = dynamic(() => import("./orl-view").then((m) => m.OrlMiniPage), { ssr: false, loading: wait });
const TasksView = dynamic(() => import("./tasks-view").then((m) => m.TasksView), { ssr: false, loading: wait });

export default function ApprovePage() {
  const [p, setP] = useState<{ join: string; cq: string; me: string; orl: string } | null>(null);
  useEffect(() => {
    const orl = liffParam("orl");
    if (orl) loadLiff().catch(() => undefined);   // หน้ารับของ: โหลด LINE SDK พร้อมกับโค้ดหน้า (ไม่ต้องรอกัน)
    setP({ join: liffParam("join"), cq: liffParam("cq"), me: liffParam("me"), orl });
  }, []);
  if (p === null) return null;
  if (p.orl) return <OrlMiniPage />;
  if (isLineSelfPage(p.me)) return <SelfView initial={p.me} />;
  if (isLineCustomerPage(p.me)) return <CustomerView initial={p.me} />;
  if (p.me === "dealer") return <DealerView />;
  if (p.me === "portal") return <PortalView />;
  if (p.me === LINE_TASK_PAGE) return <TasksView />;
  if (p.cq) return <CompanyQrView code={p.cq} />;
  return p.join ? <JoinView token={p.join} /> : <ApproveView />;
}
