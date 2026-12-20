"use client";

/**
 * Master Data v2 — Parent SKUs (Product Templates)
 *
 * URL: /master/parent-skus
 *
 * F20: client-only render (ssr: false) — Worker ไม่ต้อง SSR component หนัก
 * → กัน Error 1102 (Worker exceeded resource limits ตอน render)
 * → Worker ส่ง HTML เปล่า + JS ไป render ที่ browser
 *
 * ⭐ ใช้ Field Registry แบบ dynamic — field config จาก /admin/schema-sync
 */

import { LoadingState } from "@/components/state-views";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { MasterCRUDConfig } from "@/components/master-crud";
import { PARENT_SKU_FIELD_LANG_DEFAULT, parentSkuExtraTabs, parentSkuPngSlots, parentSkuToolbarExtra } from "@/components/master-crud/parent-sku-extra-tabs";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { AddToPlanModal, type PlanSource } from "@/components/team-plan/add-to-plan";
import { apiFetch } from "@/lib/api";
import { CREATOR_CODES } from "@/lib/platform-create-registry";
import { SPEC_EXPORT_IDS_KEY, SPEC_EXPORT_PATH } from "@/lib/spec-export";
import { useRouter } from "next/navigation";

const MasterCRUDPage = dynamic(
  () => import("@/components/master-crud").then((m) => m.MasterCRUDPage),
  { ssr: false, loading: () => <LoadingState /> },
);
const ProductPlatformManager = dynamic(
  () => import("@/components/product-platform-manager").then((m) => m.ProductPlatformManager),
  { ssr: false },
);
// ตัวช่วยลงสินค้า (ของกลาง) — ติ๊กหลายรุ่นแล้ว "ลงบนแพลตฟอร์ม" (ทาง 2 ของ flow ลงสินค้า)
const AddToPlatformWizard = dynamic(() => import("@/components/platform-listing/add-to-platform-wizard").then((m) => m.AddToPlatformWizard), { ssr: false });
const CentralCategoryPicker = dynamic(
  () => import("@/components/central-category-picker").then((m) => m.CentralCategoryPicker),
  { ssr: false },
);
const InlineCentralCategoryPicker = dynamic(
  () => import("@/components/central-category-picker").then((m) => m.InlineCentralCategoryPicker),
  { ssr: false },
);
const ParentHighlightField = dynamic(
  () => import("@/components/parent-fit-picker").then((m) => m.ParentHighlightField),
  { ssr: false },
);
const ParentFitField = dynamic(
  () => import("@/components/parent-fit-picker").then((m) => m.ParentFitField),
  { ssr: false },
);
// 📐 ช่องใส่ของ (ขนาดด้านใน) — คำนวณว่าใส่ตุ๊กตา/ของอะไรได้ (ต้องตั้งคู่กับ MasterRecordDrawer ใน master-crud ด้วย)
const ParentCompartmentsField = dynamic(
  () => import("@/components/compartments-editor").then((m) => m.ParentCompartmentsField),
  { ssr: false },
);
const ProductSampleImages = dynamic(() => import("@/components/sample-images/product-samples").then((m) => m.ProductSampleImages), { ssr: false });
const ParentDescriptionImages = dynamic(
  () => import("@/components/parent-description-images").then((m) => m.ParentDescriptionImages),
  { ssr: false },
);
// 📂 จัดรูปหลายโฟลเดอร์ (หลายรุ่นทีเดียว — หารุ่นจากชื่อโฟลเดอร์)
// 🏷️ รายงานสินค้าที่ยังไม่มีแบรนด์ (ทุกตัว) + ตั้งแบรนด์หลายตัว — แอดมินตั้งได้ (2026-12-10)
const MissingBrandModal = dynamic(() => import("@/components/missing-brand-modal").then((m) => m.MissingBrandModal), { ssr: false });
const ProductImageRouter = dynamic(
  () => import("@/components/product-image-router").then((m) => m.ProductImageRouter),
  { ssr: false },
);

const FAMILY_LABEL: Record<string, string> = {
  general: "🏷️ ทั่วไป",
  bag:     "👜 กระเป๋า",
  belt:    "🎀 เข็มขัด",
  jewelry: "💎 จิวเวลรี",
  spare:   "🔧 อะไหล่",
};

function fmtPrice(v: unknown) {
  const n = v as number | null;
  return n != null && Number(n) > 0
    ? <span className="text-sm tabular-nums font-medium text-slate-800">฿{Number(n).toLocaleString("th-TH", { minimumFractionDigits: 2 })}</span>
    : <span className="text-xs text-slate-300">—</span>;
}

const CONFIG: MasterCRUDConfig = {
  apiBase:     "/api/master-v2/",
  apiPath:     "parent-skus",
  moduleKey:   "parent-skus-v2",
  tableId:     "master-parent-skus-v2",
  title:       "Parent SKUs",
  description: "Product Templates — จัดการ visible/filter/search/required ที่ /admin/schema-sync",
  icon:        "📦",
  activeField: "is_active",
  // ✨ ปุ่มให้ AI ดูรูปสินค้าแล้วเขียน ชื่อ/Introduction/Description (ไทย+อังกฤษ) — ไม่แตะช่องขนาด
  aiProductDetail: true,
  copyFromRecord: true,   // 📋 คัดลอกค่าทั้งกลุ่ม (เช่น รายละเอียด Platform) จากสินค้าตัวอื่น
  copyFromRecordToolbar: true,   // 📋 "คัดลอกจากรุ่นอื่น" บนแถบเครื่องมือ — ทุกกลุ่ม + ตารางเทียบ ติ๊กเลือกได้
  toolbarExtra: parentSkuToolbarExtra(),   // ป้าย "ต้องแก้ N อย่าง" (กดแล้วพาไปแท็บที่ต้องแก้)
  // server mode — โหลดทีละหน้า (smooth + กัน 1102) เหมือนหน้า SKU; card view เปิดได้ใน server mode แล้ว
  serverMode:  true,
  pageLimit:   200,
  // 📱 การ์ดในมือถือ: รูปซ้าย + ชื่อ/รหัส + สถานะ (ช่องที่ตารางโหลดมาจริง — ไม่ใส่ช่องผูกที่เป็นเลข id)
  cardConfig: { layout: "horizontal", imageAspect: "square", columns: "2", primary: "name_th", subtitle: "code", active: "is_active" },
  // 📷 สแกนบาร์โค้ด SKU ลูก หรือรหัส Parent → เปิด Parent นั้นเลย (SKU ที่ไม่มีแม่/เอกสารอื่น = โชว์ลิงก์ไปหน้าของมัน)
  scanOpen: { resolve: (h) => (h.kind !== "sku" ? null : h.entity === "parent" ? h.id : (h.parentId ?? null)) },
  exportEntityType: "parent_skus_v2",
  // กล่องลบ: โชว์สิ่งที่ผูก (ลูก/รูป/แท็ก/ลงขาย) + ติ๊กลบรูป/ตัวลูกพ่วง
  deleteExtras: {
    fetch: async (id) => {
      const j = await apiFetch(`/api/parent-skus/${id}/delete-related`).then((r) => r.json());
      return { items: j.items ?? [], options: j.options ?? [] };
    },
    apply: async (id, sel, mode) => {
      if (!sel.images && !sel.children) return;
      const res = await apiFetch(`/api/parent-skus/${id}/delete-related`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: !!sel.images, children: !!sel.children, mode }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "ลบพ่วงไม่สำเร็จ");
    },
  },
  mediaGallery: {
    entityType: "parent_skus_v2",
    title: "รูปสินค้า",
    description: "รูปหลักโชว์ใหญ่ด้านบน · กด ⭐ ตั้งเป็นรูปหลัก · เพิ่มได้สูงสุด 10 รูป · รูปตารางไซส์ต่อท้ายให้เอง",
    maxItems: 10,   // เจ้าของขอ 2026-12-01 (เดิม 9) — บางร้านรับ 9 รูป ตอนส่งขึ้นร้านตัดส่วนเกินตามกติการ้าน
    maxSizeBytes: 2 * 1024 * 1024,
    imageOnly: true,
    layout: "gallery",   // รูปหลักใหญ่บน + รูปย่อยล่าง (แบบ Design Sheet) ตามที่เจ้าของขอ
  },
  fileAttachments: {
    entityType: "parent_skus_v2",
    title: "ไฟล์แนบ",
    description: "แนบไฟล์งาน (PDF/AI/PSD ฯลฯ) เก็บใน Google Drive ใหญ่ได้ถึง 5GB · เลือกไฟล์จากโฟลเดอร์กลางได้",
    storage: "drive",
  },
  permissions: {
    view:   "products.view",
    create: "products.create",
    edit:   "products.edit",
  },
  cellRenderers: {
    product_family: (v) => {
      const s = (v as string) ?? "general";
      return (
        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-medium bg-orange-50 text-orange-700">
          {FAMILY_LABEL[s] ?? s}
        </span>
      );
    },
    code: (v) => {
      const code = String(v ?? "");
      const isDup = code.includes("_DUP_");
      return (
        <span className={`font-mono text-xs px-1.5 py-0.5 rounded ${isDup ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-700"}`}
              title={isDup ? "ซ้ำ — ต้องตรวจสอบ" : undefined}>
          {code}
        </span>
      );
    },
    sale_price:  fmtPrice,
    final_price: fmtPrice,
    fake_price:  fmtPrice,
  },
};

export default function ParentSKUsV2Page() {
  const { can, user } = useAuth();
  const [mgrId, setMgrId] = useState<string | null>(null);
  const [addRows, setAddRows] = useState<{ parents: { id: string; code: string; name: string | null }[]; brandId: string | null } | null>(null);
  const canAddPf = can("products.platforms.edit");
  // null = ยังไม่เคยเปิด · เปิดแล้วคงไว้ (อัปเบื้องหลังต่อได้ + กลับมาดูผล/ย้อนทั้งชุดได้)
  const [routerOpen, setRouterOpen] = useState<boolean | null>(null);
  const [noBrandOpen, setNoBrandOpen] = useState(false);
  // 📝 ใส่แผนงาน (ของกลาง) — ปุ่มรายแถว → ป๊อปตั้งงาน + ลิงก์กลับรุ่นนี้
  const [planFor, setPlanFor] = useState<{ title: string; source: PlanSource } | null>(null);
  const canPlan = can("tasks.create");
  const actor = user?.name ?? user?.email ?? undefined;
  // เพิ่ม row action "ลงขายหลายแพลตฟอร์ม" + ช่อง "รูป Description" ในฟอร์ม — config สร้างใน component เพื่อ setState/actor
  const canRoute = can("products.edit") && can("files.upload");
  const router = useRouter();
  const tt = useT();
  // 📤 ส่งออกรายละเอียด (หลายรุ่น → Excel) — ส่งรุ่นที่ติ๊กไปหน้าส่งออก
  const openSpecExport = (ids: string[]) => {
    try { sessionStorage.setItem(SPEC_EXPORT_IDS_KEY, JSON.stringify(ids)); } catch { /* เปิดหน้าเปล่าแล้วเลือกเอง */ }
    router.push(SPEC_EXPORT_PATH);
  };
  const config = useMemo<MasterCRUDConfig>(() => ({
    ...CONFIG,
    // ชื่อ/คำอธิบายกล่องรูป + ไฟล์แนบ 2 ภาษา (CONFIG อยู่นอก component สลับภาษาไม่ได้ → ทับที่นี่)
    mediaGallery: CONFIG.mediaGallery ? { ...CONFIG.mediaGallery, title: tt("รูปสินค้า", "Product images"), description: tt("รูปหลักโชว์ใหญ่ด้านบน · กด ⭐ ตั้งเป็นรูปหลัก · เพิ่มได้สูงสุด 10 รูป · รูปตารางไซส์ต่อท้าย", "The main image shows large on top · press ⭐ to set the main image · up to 10 images · size-chart image goes last") } : undefined,
    fileAttachments: CONFIG.fileAttachments ? { ...CONFIG.fileAttachments, title: tt("ไฟล์แนบ", "Attachments"), description: tt(String(CONFIG.fileAttachments.description ?? ""), "Attach work files (PDF/AI/PSD etc.) stored in Google Drive, up to 5 GB · you can pick files from the shared folder") } : undefined,
    headerActions: () => (
      <>
        <button type="button" onClick={() => router.push(SPEC_EXPORT_PATH)}
          title={tt("รวมรายละเอียดหลายรุ่น (ไทย/อังกฤษ) เป็นไฟล์ Excel ส่งลูกค้า/ตัวแทน — ติ๊กหลายแถวแล้วกด \"ส่งออกรายละเอียด\" ได้ด้วย", "Combine many models' details (TH/EN) into an Excel file for customers/dealers — you can also tick rows and press \"Export details\"")}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">{tt("ส่งออกรายละเอียด", "Export details")}</button>
        <button type="button" onClick={() => setNoBrandOpen(true)}
          title={tt("สินค้าที่ยังไม่มีแบรนด์ลงร้านไม่ได้ — ดูรายการทั้งหมด แล้วติ๊กหลายตัวตั้งแบรนด์ทีเดียว (แอดมิน)", "Products without a brand can't be listed — see them all, tick several and set the brand at once (admin)")}
          className="h-9 rounded-lg border border-amber-200 bg-white px-3 text-sm font-medium text-amber-700 hover:bg-amber-50"><span className="inline-flex items-center gap-1.5"><Icon name="tag" />{tt("สินค้าไม่มีแบรนด์", "No brand")}</span></button>
        {canRoute && (
          <button type="button" onClick={() => setRouterOpen(true)}
            title={tt("ลากหลายโฟลเดอร์ (ชื่อโฟลเดอร์ = รหัส SKU ลูก / รหัสรุ่น) หลายรุ่นทีเดียว แล้วเลือกว่ารูปไหนลงช่องไหน", "Drop many folders (folder name = child SKU / model code) for many models at once, then choose which image goes in which slot")}
            className="h-9 rounded-lg border border-blue-200 bg-white px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">📂 {tt("จัดรูปหลายโฟลเดอร์", "Sort images from folders")}</button>
        )}
      </>
    ),
    // ติ๊กหลายรุ่น → ตัวช่วยลงสินค้า (ตรวจความครบ → แก้/ส่งงาน → ลงจริงหรือบันทึกร่าง)
    extraBulkActions: [
      ...(CONFIG.extraBulkActions ?? []),
      { label: tt("ส่งออกรายละเอียด", "Export details"), onClick: (rows: Record<string, unknown>[]) => openSpecExport(rows.map((r) => String(r.id))) },
      ...(canAddPf ? [{ label: tt("ลงบนแพลตฟอร์ม", "List on platforms"), onClick: (rows: Record<string, unknown>[]) => {
        const brands = [...new Set(rows.map((r) => (r.brand_id as string) ?? "").filter(Boolean))];
        setAddRows({ parents: rows.map((r) => ({ id: String(r.id), code: String(r.code ?? ""), name: (r.name as string) || (r.name_th as string) || null })), brandId: brands.length === 1 ? brands[0] : null });
      } }] : []),
    ],
    extraRowActions: [
      ...(CONFIG.extraRowActions ?? []),
      { label: tt("ลงขายหลายแพลตฟอร์ม", "Sell on many platforms"), icon: "🏬", onClick: (row) => setMgrId(String(row.id)) },
      ...(canPlan ? [{ label: tt("ใส่แผนงาน", "Add to plan"), icon: "📝", onClick: (row: Record<string, unknown>) => {
        const code = String(row.code ?? "").trim();
        const name = String(row.name ?? "").trim();
        setPlanFor({ title: [code, name].filter(Boolean).join(" "), source: { label: code || name || "Parent SKU", href: `/master/parent-skus?open=${encodeURIComponent(String(row.id))}` } });
      } }] : []),
    ],
    // ช่อง "หมวดกลางสำหรับลงขาย" (platform_category_id) — picker ค้นหา+เพิ่มในตัว บนแท็บข้อมูลหลัก
    formRenderers: {
      ...(CONFIG.formRenderers ?? {}),
      // มี id แล้ว → ใต้ช่องมีกล่อง 🌐 หมวดบนเว็บ (แก้หมวดเว็บแต่ละร้านได้ตรงนี้ · ต้องตั้งคู่กับ master-crud)
      platform_category_id: ({ value, onChange, disabled, recordId }) => (
        <>
          <CentralCategoryPicker value={(value as string) || null} onChange={(id) => onChange(id)} disabled={disabled} placeholder={tt("— เลือกหมวดกลาง —", "— select central category —")} webParentId={recordId} />
          {/* บังคับตอนสร้างใหม่ (lib/create-required · API กลางตรวจซ้ำ) — Parent เดิมที่ยังว่างแก้/บันทึกได้ตามเดิม */}
          {!recordId && !value && <p className="text-[11px] text-red-500 mt-0.5">{tt("* ต้องเลือกก่อนสร้าง (ใช้เลือกเช็กลิสต์รูปถ่าย + หมวดตอนลงร้าน)", "* Required to create (used for the photo checklist and shop categories)")}</p>}
        </>
      ),
      // "ใส่อะไรได้บ้าง" — ชิปจากรายการกลาง (ต้องตั้งคู่กับ MasterRecordDrawer ใน master-crud ด้วย)
      fits: ({ value, onChange, disabled }) => <ParentFitField mode="edit" value={value} onChange={onChange} canEdit={!disabled} />,
      highlights: ({ value, onChange, disabled }) => <ParentHighlightField mode="edit" value={value} onChange={onChange} canEdit={!disabled} />,
      compartments: ({ value, onChange, disabled, recordId, form }) => <ParentCompartmentsField mode="edit" value={value} onChange={onChange} canEdit={!disabled} recordId={recordId} form={form} />,
    },
    detailRenderers: {
      ...(CONFIG.detailRenderers ?? {}),
      platform_category_id: ({ value, recordId }) => (
        <InlineCentralCategoryPicker recordId={recordId} value={(value as string) || null} apiPath="parent-skus" />
      ),
      fits: ({ value, recordId, editable, onSaved }) => <ParentFitField mode="view" value={value} recordId={recordId} canEdit={editable} onSaved={onSaved} />,
      highlights: ({ value, recordId, editable, onSaved }) => <ParentHighlightField mode="view" value={value} recordId={recordId} canEdit={editable} onSaved={onSaved} />,
      compartments: ({ value, recordId, editable, onSaved, form }) => <ParentCompartmentsField mode="view" value={value} recordId={recordId} canEdit={editable} onSaved={onSaved} form={form} />,
    },
    // section พิเศษในฟอร์ม: รูป Description (มีลำดับ)
    extraFormSection: ({ recordId, readonly }) => (
      <>
        <ParentDescriptionImages parentId={recordId} readonly={readonly} actor={actor} />
        {/* รูป SAMPLE — อัลบั้ม SAMPLE ที่เชื่อมกับรุ่นนี้ (แยกจากรูปขาย · 2026-11-17) */}
        <div className="mt-4"><ProductSampleImages kind="parent" recordId={recordId} /></div>
      </>
    ),
    // แท็บ "📊 ภาพรวม" + "🛍 เว็บไซต์"
    // แท็บพิเศษชุดกลาง (ภาพรวม/เว็บไซต์/แพลตฟอร์ม/ปัญหา) — ชุดเดียวกับ drawer ที่เปิดจากที่อื่น · เรียง/ซ่อนได้ในตัวออกแบบหน้า
    extraTabs: parentSkuExtraTabs(),
    fieldLangDefault: PARENT_SKU_FIELD_LANG_DEFAULT,
    // 🖼 ช่องใหญ่ "รูปตัดพื้น (PNG)" ใต้รูปสินค้า (การ์ดบนฉากของเว็บร้านใช้) — ชุดเดียวกับ drawer
    sidePngSlots: parentSkuPngSlots(),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- openSpecExport ใช้ router (คงที่)
  }), [actor, canRoute, canPlan, canAddPf, router, tt]);
  return (
    <>
      <MasterCRUDPage config={config} />
      {noBrandOpen && <MissingBrandModal scope="all" open onClose={() => setNoBrandOpen(false)} />}
      {routerOpen !== null && <ProductImageRouter open={routerOpen} onClose={() => setRouterOpen(false)} />}
      {planFor && <AddToPlanModal open defaultTitle={planFor.title} source={planFor.source} onClose={() => setPlanFor(null)} />}
      {addRows && <AddToPlatformWizard open parents={addRows.parents} brandId={addRows.brandId} initialPlatformCodes={CREATOR_CODES} onClose={() => setAddRows(null)} />}
      {mgrId && <ProductPlatformManager parentSkuId={mgrId} onClose={() => setMgrId(null)} canEdit={can("products.platforms.edit")} canPublish={can("products.platforms.publish")} />}
    </>
  );
}
