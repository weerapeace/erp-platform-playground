"use client";

/**
 * เปิด Parent SKU / SKU ลูก เป็นลิ้นชักซ้อนบนหน้าเดิม (ไม่เปลี่ยนหน้า · ไม่เปิดแท็บใหม่ — อยู่ในแอป Packing ก็ไม่หลุดแอป)
 *   เจ้าของเลือก 2026-12-17: แบบ A (กด "รุ่น XXX" ในป๊อป SKU) + ข้อเสนอ 1 (เปิด SKU ลูก) · 3 (แก้แล้วโหลดใหม่) · 6 (ป๊อปใกล้หมดในแอป Packing)
 *   ใช้ใน: ป๊อป SKU หน้าสต็อกขายออนไลน์ (sku-drawer) · ป๊อป "ของใกล้หมด" หน้าแพ็ค (packing-station/low-stock-chip)
 * ของกลาง: MasterRecordDrawer (ตัวเดียวกับหน้า Parent SKU / SKU · โหลดเฉพาะตอนกด) · useT
 */
import { useState, type ReactNode } from "react";
import nextDynamic from "next/dynamic";
import { useT } from "@/components/i18n";

// drawer ตัวจริงของ MasterCRUD — โหลดเฉพาะตอนเปิด (ไม่ถ่วงหน้าแพ็ค) + dynamic กัน import วน
const MasterRecordDrawer = nextDynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

type Peek = { kind: "parent" | "sku"; id: string } | null;

/** คืน open(kind,id) + ตัวลิ้นชัก (วางไว้ท้าย JSX) · onChanged = แก้ข้อมูลในลิ้นชักแล้ว (เช่น โหลดยอดใหม่) */
export function useProductPeek(onChanged?: () => void): { open: (kind: "parent" | "sku", id: string) => void; drawer: ReactNode } {
  const t = useT();
  const [peek, setPeek] = useState<Peek>(null);
  const drawer = peek ? (
    peek.kind === "parent" ? (
      <MasterRecordDrawer key={"parent-" + peek.id} moduleKey="parent-skus-v2" apiPath="parent-skus" title="Parent SKUs"
        mediaGallery={{ entityType: "parent_skus_v2", title: t("รูปภาพเพิ่มเติม", "More images"), maxItems: 9, maxSizeBytes: 2 * 1024 * 1024, imageOnly: true }}
        recordId={peek.id} onClose={() => setPeek(null)} onChanged={onChanged} />
    ) : (
      <MasterRecordDrawer key={"sku-" + peek.id} moduleKey="skus-v2" apiPath="skus" title="SKU"
        recordId={peek.id} onClose={() => setPeek(null)} onChanged={onChanged} />
    )
  ) : null;
  return { open: (kind, id) => setPeek({ kind, id }), drawer };
}

/** ป้ายกดได้ (รหัส + ›) — เปิดลิ้นชัก ไม่ใช่ลิงก์ (กันออกจากแอป) */
export function PeekChip({ label, title, onClick, tone = "amber" }: { label: string; title?: string; onClick: () => void; tone?: "amber" | "slate" }) {
  const cls = tone === "amber"
    ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50";
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} title={title}
      className={`inline-flex max-w-full items-center gap-0.5 rounded-md border px-1.5 py-px align-baseline text-[11px] font-medium ${cls}`}>
      <span className="truncate">{label}</span><span aria-hidden className="shrink-0">›</span>
    </button>
  );
}
