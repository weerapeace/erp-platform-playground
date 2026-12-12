"use client";
// ไฟล์เล็กแยก: หน้าแดชบอร์ดผลิตโหลดตัวนับได้โดยไม่ลากโค้ดป๊อปเส้นทางงานมาด้วย
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

/** เลขการ์ดรอสร้าง (ปุ่มเมนูลัด) — โหลดทีหลัง ไม่ถ่วงหน้า · พังเงียบ */
export function useFlowInboxCount(refreshKey = 0): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let off = false;
    apiFetch("/api/flow-map/steps/inbox?count=1").then((r) => r.json()).then((j) => { if (!off && typeof j?.count === "number") setN(j.count); }).catch(() => {});
    return () => { off = true; };
  }, [refreshKey]);
  return n;
}

