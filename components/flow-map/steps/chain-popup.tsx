"use client";
/**
 * ⚡ ป๊อปตั้งกฎอัตโนมัติ — เปิดซ้อนจากป๊อปขั้นงาน ไม่ต้องไปหน้า /master/automation (เจ้าของเลือก 2026-12-13 ข้อ 1 + 5)
 *   ตัวแก้ตัวเดียวกับหน้าระบบอัตโนมัติ (ChainRules embedded) · บันทึกแล้วรายการในป๊อปขั้นงานอัปเดตทันที (useFlowSteps ตัวเดียวกัน) · ย้อนกลับได้
 *   หัวป๊อป: "เปิดหน้าเต็ม" ไปหน้าระบบอัตโนมัติ (กรองเอกสาร + เปิดกฎนี้)
 *   ใช้ของกลาง: ERPModal · ChainRules · Icon · useT
 */
import Link from "next/link";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ChainRules } from "@/components/automation/chain-rules";
import type { EvDoc } from "@/lib/doc-events";
import type { FlowStepsApi } from "./use-flow-steps";

export const automationHref = (doc?: EvDoc, rule?: string) => {
  const q = [doc ? `doc=${doc}` : "", rule && rule !== "new" ? `rule=${rule}` : ""].filter(Boolean).join("&");
  return `/master/automation${q ? `?${q}` : ""}`;
};

/** rule = id ของกฎ หรือ "new" (กฎใหม่ เลือกเอกสารของขั้นไว้ให้) */
export function ChainRulePopup({ rule, doc, api, onClose }: { rule: string; doc?: EvDoc; api: FlowStepsApi; onClose: () => void }) {
  const t = useT();
  return (
    <ERPModal open onClose={onClose} size="xl" bodyFlush defaultExpanded={false} storageKey="flow-chain-popup" zIndex={60}
      title={rule === "new" ? t("กฎอัตโนมัติใหม่", "New automation rule") : t("แก้กฎอัตโนมัติ", "Edit automation rule")}
      headerActions={
        <Link href={automationHref(doc, rule)} className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-[12px] text-amber-800 hover:bg-amber-50">
          {t("เปิดหน้าเต็ม", "Open full page")}<Icon value="i:external-link" size={13} />
        </Link>
      }>
      <ChainRules key={rule} api={api} embedded initialDoc={doc} initialRule={rule} onDone={onClose} />
    </ERPModal>
  );
}
