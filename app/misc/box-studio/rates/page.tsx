"use client";

/**
 * /misc/box-studio/rates — 💰 ตารางราคาคิดต้นทุนกล่อง (Box Studio รอบ 4 · เจ้าของเลือก R1 = หน้าข้อมูลหลักมาตรฐาน)
 *   หน้าตารางกลาง MasterCRUD + API ตารางกลาง (/api/box-studio/rates → lib/crud-resource-api) — แก้ · ลบเก็บไว้ก่อน + ย้อนกลับ · ประวัติ (audit)
 *   สิทธิ์: ดู box_studio.cost_view · เพิ่ม/แก้/ลบ box_studio.cost_edit (ข้อมูลอ่อนไหว) · ชนิด/หน่วยคิดเงิน lib/box-costing.ts
 */
import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import type { MasterCRUDConfig } from "@/components/master-crud";
import { BOX_COST_EDIT, BOX_COST_VIEW, PER_LABEL, RATE_KINDS, RATE_KIND_ORDER, type RateKind } from "@/lib/box-costing";

const MasterCRUDPage = dynamic(() => import("@/components/master-crud").then((m) => m.MasterCRUDPage), { ssr: false, loading: () => <LoadingState /> });

const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : "—"; };

export default function BoxCostRatesPage() {
  const t = useT();
  const config = useMemo<MasterCRUDConfig>(() => {
    const kindLabel = (k: unknown) => { const m = RATE_KINDS[k as RateKind]; return m ? t(m.th, m.en) : String(k ?? "—"); };
    const perLabel = (k: unknown) => { const m = RATE_KINDS[k as RateKind]; return m ? t(PER_LABEL[m.per].th, PER_LABEL[m.per].en) : ""; };
    return {
      apiBase: "/api/box-studio/", apiPath: "rates", restApi: true,
      tableId: "box-cost-rates",
      title: t("ตารางราคากล่อง", "Box cost rates"), icon: "💰",
      description: t(
        "ราคาที่ใช้คิดต้นทุนในแท็บ \"จัดแผ่น · ต้นทุน\" ของ Box Studio — กระดาษต่อแผ่น (ใส่ขนาดแผ่น) · พิมพ์/ปั๊มต่อแผ่น · ตั้งเครื่องต่อล็อต · บล็อกต่อเมตรเส้น · ปะกาวต่อชุด · เผื่อเสีย % · ช่องวัสดุว่าง = ใช้ได้ทุกวัสดุ",
        "Prices used by the Box Studio \"Sheet · Cost\" tab — board per sheet (with sheet size) · print/die-cut per sheet · setup per lot · die block per metre of line · gluing per set · spoilage % · blank material = any material",
      ),
      exportEntityType: "box_cost_rates", searchKeys: ["name", "name_en", "material", "note"],
      permissions: { view: BOX_COST_VIEW, create: BOX_COST_EDIT, edit: BOX_COST_EDIT },
      activeField: "is_active", allowPermanentDelete: true, inlineCreate: false, formLayout: "sections",
      fields: [
        { key: "kind", label: t("ชนิดราคา", "Rate type"), type: "select", colSize: 140, required: true, options: [...RATE_KIND_ORDER],
          optionLabels: Object.fromEntries(RATE_KIND_ORDER.map((k) => [k, kindLabel(k)])), cellRender: (v) => kindLabel(v) },
        { key: "name", label: t("ชื่อรายการ", "Name"), type: "text", colSize: 180, required: true, placeholder: t("ลูกฟูก B 1000×1200 / พิมพ์ 1 สี", "B-flute 1000×1200 / 1-colour print") },
        { key: "name_en", label: t("ชื่ออังกฤษ", "English name"), type: "text", colSize: 160 },
        { key: "material", label: t("วัสดุ (ว่าง = ทุกวัสดุ)", "Material (blank = any)"), type: "text", colSize: 160, placeholder: t("ให้ตรงกับชื่อวัสดุในแบบกล่อง", "Match the material name in the box design"),
          cellRender: (v) => (String(v ?? "").trim() ? String(v) : <span className="text-xs text-emerald-600">{t("ทุกวัสดุ", "Any")}</span>) },
        { key: "sheet_w", label: t("กว้างแผ่น (มม.)", "Sheet width (mm)"), type: "number", colSize: 100 },
        { key: "sheet_h", label: t("ยาวแผ่น (มม.)", "Sheet length (mm)"), type: "number", colSize: 100 },
        { key: "price", label: t("ราคา (บาท / %)", "Price (THB / %)"), type: "number", colSize: 130, required: true,
          cellRender: (v, row) => <span className="tabular-nums">{money(v)} <span className="text-[11px] text-slate-400">/ {perLabel(row?.kind)}</span></span> },
        { key: "sort_order", label: t("ลำดับ", "Order"), type: "number", colSize: 70, defaultValue: "100" },
        { key: "note", label: t("หมายเหตุ", "Note"), type: "textarea", formSpan: 3 },
      ],
      createDefaults: { kind: "paper", sort_order: 100, price: 0, is_active: true },
    };
  }, [t]);

  return (
    <div>
      <div className="px-4 pt-3">
        <Link href="/misc/box-studio" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><Icon value="i:arrow-left" />{t("กลับ Box Studio", "Back to Box Studio")}</Link>
      </div>
      <MasterCRUDPage config={config} />
    </div>
  );
}
