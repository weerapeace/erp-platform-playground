"use client";
// ป้าย "ลูกค้าพิมพ์จากพอร์ทัล" บนคอมเมนต์ใบงานออกแบบ (หน้าพนักงาน PC + มือถือ) — เจ้าของเลือก 2026-12-11
// คอมเมนต์เดิมทั้งหมด = พนักงานบันทึก (ไม่โชว์ป้าย) · อนุมัติ/ขอแก้ = ป้ายสี ให้พนักงานรู้ว่าต้องเปลี่ยนสถานะเอง
import { ToneChip } from "@/components/tone-chip";
import { useT } from "@/components/i18n";

export function PortalCommentBadge({ source, author, kind }: { source?: string | null; author?: string | null; kind?: string | null }) {
  const t = useT();
  if (source !== "customer") return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <ToneChip tone="info" size="xs">{t("ลูกค้าพิมพ์เอง", "From customer")}{author ? ` · ${author}` : ""}</ToneChip>
      {kind === "approve" && <ToneChip tone="success" size="xs">{t("อนุมัติ", "Approved")}</ToneChip>}
      {kind === "revise" && <ToneChip tone="warning" size="xs">{t("ขอแก้", "Revision")}</ToneChip>}
    </span>
  );
}
