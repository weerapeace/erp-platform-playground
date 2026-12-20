"use client";
/**
 * 🧭 ผังวางแผนระบบ — /tasks/system-map?dept=qc[&node=<id>]
 *   (เจ้าของเลือก 2026-12-20 แบบ A + ข้อ 1-6) 1 ผังต่อแผนก ไว้วางแผนว่าแผนกนี้ "ระบบต้องมีอะไร · ของเข้า/ออกทางไหน · อะไรมีแล้ว อะไรยังไม่มี"
 *   เนื้อหาทั้งหมดอยู่ที่ของกลาง components/system-map (SystemMapView) — ใช้ร่วมกับแท็บ "ผังวางแผนระบบ" ในหน้าแผนงาน /tasks/plan
 *   ไม่มี ?dept= → เปิดแผนกล่าสุดที่คนนี้เปิด (จำร่วมกับแท็บในแผนงาน)
 *   ใช้ของกลาง: SystemMapView · StandaloneShell
 */
import { Suspense } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { useT } from "@/components/i18n";
import { SystemMapView } from "@/components/system-map";

export default function SystemMapPage() {
  return <Suspense fallback={null}><SystemMap /></Suspense>;
}

function SystemMap() {
  const t = useT();
  return (
    <StandaloneShell title={t("ผังวางแผนระบบ", "System planning map")} icon="i:sitemap" accent="violet">
      <SystemMapView variant="page" />
    </StandaloneShell>
  );
}
