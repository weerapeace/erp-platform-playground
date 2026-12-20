"use client";
/**
 * แท็บพิเศษของ Parent SKU (ของกลาง — ชุดเดียว) — ใช้ทั้งหน้า /master/parent-skus และ MasterRecordDrawer ที่เปิดจากที่อื่น
 *   เดิมสองที่ตั้งไม่เหมือนกัน (หน้า = ภาพรวม/เว็บไซต์ · drawer = เว็บไซต์/แพลตฟอร์ม/ปัญหา) → เปิดคนละที่เห็นคนละแท็บ
 *   และตัวออกแบบหน้า (Studio) ไม่ตรงกับหน้าจริง (เจ้าของบ่น 2026-10-18 "ไม่เห็นตรงกันเลย ไม่มี website")
 * ลำดับ/ซ่อนแท็บเหล่านี้ตั้งได้ในตัวออกแบบหน้า (layout เก็บเป็นแท็บว่าง key "x:<key>") — ไม่ตั้ง = ต่อท้ายแท็บฟิลด์ตามลำดับนี้
 * ตัวเนื้อหาโหลดเฉพาะตอนเปิดแท็บ (dynamic)
 */
import dynamic from "next/dynamic";
import { tr } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import type { MasterCRUDConfig } from "./index";

/**
 * 🖼 ช่องใหญ่ "รูปตัดพื้น (PNG)" ในคอลัมน์ซ้ายของ Parent SKU (ชุดกลาง — หน้า /master/parent-skus + MasterRecordDrawer)
 *   บันทึกผ่าน /api/website/product-png (สิทธิ์ + audit + ล้างแคชเว็บร้าน) — ที่เดียวกับแผง PNG ในตัวจัดหน้า (การ์ดบนฉาก)
 */
export function parentSkuPngSlots(): NonNullable<MasterCRUDConfig["sidePngSlots"]> {
  return [
    {
      field: "png_image_r2_key",
      label: tr("รูปตัดพื้น (PNG)", "Cut-out image (PNG)"),
      hint: tr("พื้นใส · ใช้กับการ์ดบนฉากของเว็บร้าน (ไม่มี = สินค้านี้ไม่โชว์ใน Section นั้น)", "Transparent background · used by the website scene cards (none = not shown there)"),
      save: async (parentId, key) => {
        const res = await apiFetch("/api/website/product-png", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ parentId, key }),
        });
        const j = await res.json().catch(() => ({}));
        return !res.ok || j.error ? j.error || tr(`บันทึกไม่สำเร็จ (${res.status})`, `Save failed (${res.status})`) : null;
      },
    },
  ];
}

const Parent360Overview = dynamic(() => import("@/components/parent-360-overview").then((m) => m.Parent360Overview), { ssr: false });
const ParentWebListings = dynamic(() => import("@/components/parent-web-listings").then((m) => m.ParentWebListings), { ssr: false });
const ParentPlatformsTab = dynamic(() => import("@/components/parent-platforms-tab").then((m) => m.ParentPlatformsTab), { ssr: false });
// แท็บ "ผลิต" (เดิม "ปัญหา" — เจ้าของขอ 2026-11-11): สูตรผลิตทุกเวอร์ชัน + รายการปัญหาเดิม + ประวัติการผลิต
const ParentProductionTab = dynamic(() => import("@/components/parent-production-tab").then((m) => m.ParentProductionTab), { ssr: false });
// แท็บ "ราคา" (ใหม่ 2026-11-11): ราคากลาง/เต็ม/เว็บ/ทุกร้าน + ต้นทุน/กำไร (เฉพาะคนมีสิทธิ์ต้นทุน)
// 📦 สต็อก: ยอดแยกคลัง · จอง · ยอดบนร้าน · ขาย 30 วัน (เจ้าของขอ 2026-12-01)
const SkuWhereList = dynamic(() => import("@/components/warehouse-where").then((m) => m.SkuWhereList), { ssr: false });
const ParentStockTab = dynamic(() => import("@/components/parent-stock-tab").then((m) => m.ParentStockTab), { ssr: false });
const ParentPriceTab = dynamic(() => import("@/components/parent-price-tab").then((m) => m.ParentPriceTab), { ssr: false });
// แท็บ "แพ็ค" (ใหม่ 2026-11-19): บรรจุภัณฑ์ที่ต้องใส่ + ป้ายเตือน + โน้ตตอนแพ็ค — สถานีแพ็คโชว์ใต้สินค้า
const ParentPackingTab = dynamic(() => import("@/components/packing-station/packaging").then((m) => m.ParentPackingTab), { ssr: false });
// ป้าย "ต้องแก้ N อย่าง" ท้ายแถบเครื่องมือ (ใหม่ 2026-11-11) — กฎ lib/parent-health
const ParentHealthBadge = dynamic(() => import("@/components/parent-health-badge").then((m) => m.ParentHealthBadge), { ssr: false });
// แถบเตือนหลังบันทึก "ลงอยู่ N ร้าน · ไม่ตรงระบบ M ร้าน — ส่งการแก้ไขไปด้วยไหม?" (ใหม่ 2026-11-21)
const ParentShopDriftNotice = dynamic(() => import("@/components/platform-catalog/parent-shop-drift-notice").then((m) => m.ParentShopDriftNotice), { ssr: false });

/** ของเสริมท้ายแถบเครื่องมือของ Parent SKU (ชุดกลาง — หน้า /master/parent-skus + MasterRecordDrawer) */
export function parentSkuToolbarExtra(): NonNullable<MasterCRUDConfig["toolbarExtra"]> {
  return ({ recordId, version, goto }) => (
    <>
      <ParentHealthBadge parentId={recordId} version={version} goto={goto} />
      <ParentShopDriftNotice parentId={recordId} version={version} goto={goto} />
    </>
  );
}

/** ภาษาเริ่มต้นรายช่องของ Parent SKU (เจ้าของขอ 2026-12-20): หน้าเว็บอังกฤษ → ชื่อ/Introduction/Description เปิดแท็บอังกฤษก่อน ·
 *  Platform Description คงไทย (ให้พนักงานไทยตรวจ) · ช่องอื่นตามโหมดฟอร์มเดิม */
export const PARENT_SKU_FIELD_LANG_DEFAULT: NonNullable<MasterCRUDConfig["fieldLangDefault"]> = {
  name_th: "app", introduction: "app", description: "app", platform_description: "th",
};

export function parentSkuExtraTabs(): NonNullable<MasterCRUDConfig["extraTabs"]> {
  return [
    { key: "overview", label: tr("ภาพรวม", "Overview"), icon: "📊", render: ({ recordId }) => <Parent360Overview parentId={recordId} /> },
    { key: "web", label: tr("เว็บไซต์", "Website"), icon: "🛍", render: ({ recordId }) => <ParentWebListings parentId={recordId} /> },
    { key: "platforms", label: tr("แพลตฟอร์ม", "Platforms"), icon: "🏬", render: ({ recordId }) => <ParentPlatformsTab parentId={recordId} /> },
    // ยังไม่ได้วางในตัวออกแบบหน้า → อยู่ต่อจาก "รายละเอียด Platform" (key content) · ทีมย้ายเองได้ในตัวออกแบบหน้า
    { key: "prices", label: tr("ราคา", "Prices"), icon: "💰", after: "content", render: ({ recordId }) => <ParentPriceTab parentId={recordId} /> },
    // key ยังเป็น "issues" ตั้งใจ — ตำแหน่ง/การซ่อนแท็บที่ทีมตั้งไว้ในตัวออกแบบหน้า (x:issues) และที่แต่ละคนซ่อนไว้ ใช้ต่อได้ไม่ต้องย้ายข้อมูล
    { key: "stock", label: tr("สต็อก", "Stock"), icon: "🗃", render: ({ recordId }) => <ParentStockTab parentId={recordId} /> },
    // ของอยู่ไหนในคลัง (ทุก SKU ลูก · components/warehouse-where) — ต่อจากแท็บสต็อก
    { key: "where", label: tr("อยู่ที่ไหน", "Where is it?"), icon: "📍", after: "stock", render: ({ recordId }) => <div className="p-3"><SkuWhereList parentId={recordId} /></div> },
    { key: "issues", label: tr("ผลิต", "Production"), icon: "🏭", render: ({ recordId }) => <ParentProductionTab parentId={recordId} /> },
    { key: "packing", label: tr("แพ็ค", "Packing"), icon: "📦", render: ({ recordId }) => (recordId ? <ParentPackingTab parentId={recordId} /> : <p className="p-3 text-sm text-slate-500">{tr("บันทึกรุ่นนี้ก่อน แล้วค่อยตั้งการแพ็ค", "Save this model first, then set up packing")}</p>) },
  ];
}
