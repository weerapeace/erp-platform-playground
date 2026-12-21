"use client";

/**
 * /misc/box-studio/materials — 📦 ตารางวัสดุกล่อง (Box Studio รอบ 1 คลังแบบ · เจ้าของเลือกข้อ 1 = แอดมินแก้เองได้)
 *   หน้าตารางกลาง MasterCRUD + API ตารางกลาง (/api/box-studio/materials → lib/crud-resource-api) — แก้ · ลบเก็บไว้ก่อน + ย้อนกลับ · ประวัติ (audit)
 *   สิทธิ์: ดู box_studio.view · เพิ่ม/แก้/ลบ box_studio.settings · สูตร/ตรวจค่า lib/box-library.ts
 */
import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import type { MasterCRUDConfig } from "@/components/master-crud";
import { BOX_STUDIO_VIEW } from "@/lib/box-studio";
import { BOX_STUDIO_SETTINGS, MATERIAL_KINDS, type MaterialKind } from "@/lib/box-library";

const MasterCRUDPage = dynamic(() => import("@/components/master-crud").then((m) => m.MasterCRUDPage), { ssr: false, loading: () => <LoadingState /> });
const KINDS = Object.keys(MATERIAL_KINDS) as MaterialKind[];

export default function BoxMaterialsPage() {
  const t = useT();
  const config = useMemo<MasterCRUDConfig>(() => {
    const kindLabel = (k: unknown) => { const m = MATERIAL_KINDS[k as MaterialKind]; return m ? t(m.th, m.en) : String(k ?? "—"); };
    return {
      apiBase: "/api/box-studio/", apiPath: "materials", restApi: true,
      tableId: "box-materials",
      title: t("วัสดุกล่อง", "Box materials"), icon: "📦",
      description: t(
        "วัสดุที่เลือกได้ตอนสร้าง/แก้แบบกล่อง — ความหนาใช้คำนวณแบบคลี่ · ค่าเผื่อพับใช้แปลงขนาดด้านใน/ด้านนอก (ว่าง = ใช้ความหนา) · ชื่อวัสดุให้ตรงกับตารางราคาเพื่อคิดต้นทุน",
        "Materials people pick when creating or editing a box — thickness drives the flat pattern · fold allowance converts inside/outside sizes (blank = thickness) · keep names matching the cost rates",
      ),
      exportEntityType: "box_materials", searchKeys: ["name", "name_en", "flute", "note"],
      permissions: { view: BOX_STUDIO_VIEW, create: BOX_STUDIO_SETTINGS, edit: BOX_STUDIO_SETTINGS },
      activeField: "is_active", allowPermanentDelete: true, inlineCreate: false, formLayout: "sections",
      fields: [
        { key: "kind", label: t("ชนิด", "Type"), type: "select", colSize: 140, required: true, options: [...KINDS],
          optionLabels: Object.fromEntries(KINDS.map((k) => [k, kindLabel(k)])), cellRender: (v) => kindLabel(v) },
        { key: "name", label: t("ชื่อวัสดุ", "Name"), type: "text", colSize: 220, required: true, placeholder: t("ลูกฟูก 3 ชั้น ลอน B", "Single wall B-flute") },
        { key: "name_en", label: t("ชื่ออังกฤษ", "English name"), type: "text", colSize: 180 },
        { key: "flute", label: t("ลอน", "Flute"), type: "text", colSize: 70, placeholder: "B / C / E / BC" },
        { key: "gsm", label: t("แกรม", "gsm"), type: "number", colSize: 70 },
        { key: "thickness", label: t("หนา (มม.)", "Thickness (mm)"), type: "number", colSize: 90, required: true },
        { key: "fold_allow", label: t("เผื่อพับ (มม.)", "Fold allowance (mm)"), type: "number", colSize: 100,
          cellRender: (v, row) => (v == null || v === "" ? <span className="text-xs text-slate-400">{t("= หนา", "= thickness")} {String(row?.thickness ?? "")}</span> : String(v)) },
        { key: "sort_order", label: t("ลำดับ", "Order"), type: "number", colSize: 70, defaultValue: "100" },
        { key: "note", label: t("หมายเหตุ", "Note"), type: "textarea", formSpan: 3 },
      ],
      createDefaults: { kind: "corrugated", sort_order: 100, is_active: true },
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
