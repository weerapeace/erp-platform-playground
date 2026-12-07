"use client";
/**
 * BomHealthBadge — ป้าย "ต้องแก้ N · ควรดู N" ของสูตรเดียว (ของกลาง · เจ้าของเลือก 2026-12-07 ข้อเสนอ 1)
 *   วางที่หัวสูตรในหน้าแก้ BOM · กดป้าย = เปิดหน้าตรวจสุขภาพเฉพาะสูตรนี้ (/master/bom/health?bom=<รหัส>) แท็บใหม่
 *   ไม่มีปัญหา = ป้ายเขียว "สูตรผ่าน" · โหลดไม่ได้ = ไม่โชว์ (ป้ายเสริม ไม่บังงานหลัก)
 *   ส่ง version (เช่น updated_at หลังบันทึก) เพื่อให้ตรวจใหม่
 * ข้อมูล: GET /api/bom/health?bom_code=<รหัส>&summary=1 · กติกา lib/bom-health
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { BomHealthTotals } from "@/lib/bom-health";

export function BomHealthBadge({ bomCode, version, className = "" }: { bomCode: string | null | undefined; version?: string | number | null; className?: string }) {
  const [t, setT] = useState<BomHealthTotals | null>(null);
  useEffect(() => {
    if (!bomCode) { setT(null); return; }
    let alive = true;
    apiFetch(`/api/bom/health?bom_code=${encodeURIComponent(bomCode)}&summary=1`).then((r) => r.json())
      .then((j) => { if (alive && !j.error && j.totals) setT(j.totals as BomHealthTotals); })
      .catch(() => { /* ป้ายเสริม — โหลดไม่ได้ก็ไม่โชว์ */ });
    return () => { alive = false; };
  }, [bomCode, version]);

  if (!bomCode || !t) return null;
  const href = `/master/bom/health?bom=${encodeURIComponent(bomCode)}`;
  if (t.error === 0 && t.warning === 0) {
    return <span className={`inline-flex h-7 items-center rounded-md bg-emerald-50 px-2 text-[11.5px] text-emerald-700 ${className}`} title="ตรวจแล้วไม่พบจุดผิดในสูตรนี้">✓ สูตรผ่าน</span>;
  }
  const red = t.error > 0;
  return (
    <a href={href} target="_blank" rel="noreferrer"
      title="จุดที่ควรแก้ในสูตรนี้ — กดดูรายละเอียด"
      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[12px] font-medium ${red ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100" : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"} ${className}`}>
      {t.error > 0 && <span>ต้องแก้ {t.error}</span>}
      {t.error > 0 && t.warning > 0 && <span className="opacity-60">·</span>}
      {t.warning > 0 && <span className={red ? "text-amber-700" : ""}>ควรดู {t.warning}</span>}
      <span aria-hidden>↗</span>
    </a>
  );
}

export default BomHealthBadge;
