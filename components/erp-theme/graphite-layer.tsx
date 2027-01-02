"use client";
/**
 * 🌙 ตัวทาโหมดมืดเทาเข้ม (look "graphite" ใน lib/dark-pages) — ตั้ง <html data-erp-dark="graphite"> + data-dark-gray (พื้นรอบภาพเทากลาง)
 *   วางใน layout ของกลุ่มหน้า (app/tasks/studio/layout.tsx) เพราะ StandaloneShell ไม่มี ThemeApplier · มีตัวเปิดแผง "หน้าตาของฉัน" ให้ด้วย
 *   ไม่มีฉากหลัง/แสง/ปุ่มลอย — ปุ่มสลับ = DarkToggle บนแถบของหน้า
 */
import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { MyLookHost } from "@/components/my-look/host";
import { useMyLookSection } from "@/components/my-look/store";
import { GRAPHITE_SECTION_ID, darkPageFor, graphiteState } from "@/lib/dark-pages";

export function GraphiteLayer({ appKey }: { appKey: string }) {
  const page = darkPageFor(usePathname());
  const { on, gray } = graphiteState(page, useMyLookSection(GRAPHITE_SECTION_ID));
  useLayoutEffect(() => {
    const d = document.documentElement.dataset;
    if (!on) return;
    d.erpDark = "graphite";
    if (gray) d.darkGray = "1";
    return () => { delete d.erpDark; delete d.darkGray; };
  }, [on, gray]);
  return <MyLookHost appKey={appKey} />;
}
