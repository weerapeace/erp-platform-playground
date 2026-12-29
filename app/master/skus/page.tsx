"use client";

/**
 * Master Data v2 — SKUs (Product Variants)
 *
 * URL: /master/skus  · 3 แท็บ: ตาราง / เลือกดูตามแท็ก (drill-down) / Tags Manager
 * Field config: /admin/schema-sync (เลือก module: SKUs)
 */

import { LoadingState } from "@/components/state-views";
import dynamic from "next/dynamic";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import type { MasterCRUDConfig } from "@/components/master-crud";
import { useToast } from "@/components/toast";
import { useT, LangToggle } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import type { PlanSource } from "@/components/team-plan/add-to-plan";

// ⚡ ป๊อปและแท็บในลิ้นชัก — โหลดตอนเปิดใช้เท่านั้น (เดิมติดมากับหน้า ทำให้เปิดครั้งแรกช้า · 2026-12-29)
const SkuWizard = dynamic(() => import("./sku-wizard").then((m) => m.SkuWizard), { ssr: false });
const SkuSupplierList = dynamic(() => import("@/components/sku-supplier-list").then((m) => m.SkuSupplierList), { ssr: false });
const SkuTaobaoSource = dynamic(() => import("@/components/sku-taobao-source").then((m) => m.SkuTaobaoSource), { ssr: false });
const BomWhereUsed = dynamic(() => import("@/components/bom-where-used").then((m) => m.BomWhereUsed), { ssr: false });
const SkuTradeHistory = dynamic(() => import("@/components/sku-trade-history").then((m) => m.SkuTradeHistory), { ssr: false });
const SkuSwatchLinks = dynamic(() => import("@/components/sku-swatch-links").then((m) => m.SkuSwatchLinks), { ssr: false });
const AddToPlanModal = dynamic(() => import("@/components/team-plan/add-to-plan").then((m) => m.AddToPlanModal), { ssr: false });

// ของอยู่ไหนในคลัง — โหลดตอนเปิดแท็บเท่านั้น
const SkuWhereList = dynamic(() => import("@/components/warehouse-where").then((m) => m.SkuWhereList), { ssr: false });

// F20: client-only render — กัน Worker 1102 (SSR component หนัก)
const MasterCRUDPage = dynamic(
  () => import("@/components/master-crud").then((m) => m.MasterCRUDPage),
  { ssr: false, loading: () => <LoadingState /> },
);
// แท็บแรกที่เปิดมาเจอ → เริ่มโหลดทันทีที่โค้ดหน้ามาถึง ไม่รอเปลือก/ล็อกอินวาดเสร็จก่อน
const loadTagBrowser = () => import("@/components/sku-tag-browser");
if (typeof window !== "undefined") void loadTagBrowser().catch(() => { /* โหลดพลาด = ตัวจริงด้านล่างลองใหม่ตอนวาด */ });
const SkuTagBrowser = dynamic(
  () => loadTagBrowser().then((m) => m.SkuTagBrowser),
  { ssr: false, loading: () => <LoadingState /> },
);
const TagsManagerPage = dynamic(
  () => import("@/app/master/tags-manager/page"),
  { ssr: false, loading: () => <LoadingState /> },
);

/** ตัวช่วยเพิ่ม SKU: เริ่มโหลดตอนกดเปิดครั้งแรก แล้วค้างไว้ (ปิด-เปิดใหม่ได้เหมือนเดิม) */
function LazySkuWizard(props: ComponentProps<typeof SkuWizard> & { open: boolean }) {
  const seen = useRef(false);
  if (props.open) seen.current = true;
  return seen.current ? <SkuWizard {...props} /> : null;
}

const CONFIG: MasterCRUDConfig = {
  apiBase:     "/api/master-v2/",
  apiPath:     "skus",
  moduleKey:   "skus-v2",
  tableId:     "master-skus-v2",
  title:       "SKUs",
  description: "Product Variants — 12,609 records (จัดการ field ที่ /admin/schema-sync)",
  icon:        "🏷️",
  activeField: "is_active",
  serverMode:  true,   // F19: server-side pagination (12,609 rows) — กัน Worker 1102
  // 📱 การ์ดในมือถือ: รูปซ้าย + ชื่อ/รหัส + ป้ายสี + สถานะ + ราคา (ราคาเป็นช่องลับ — ไม่มีสิทธิ์ = ไม่โชว์เอง) · หาด้วยบาร์โค้ด = ปุ่มสแกน
  cardConfig: { layout: "horizontal", imageAspect: "square", columns: "2", primary: "name_th", subtitle: "code", badges: ["color"], active: "is_active", metrics: ["list_price"] },
  // 📷 สแกนบาร์โค้ด/รหัส → เปิด SKU นั้นเลย (สแกนได้ Parent/เอกสารอื่น = โชว์ลิงก์ไปหน้าของมัน)
  scanOpen: { resolve: (h) => (h.kind === "sku" && h.entity !== "parent" ? h.id : null) },
  exportEntityType: "skus_v2",
  // ไฟล์แนบ (PDF/AI/PSD) → Google Drive โฟลเดอร์ของ SKU · เลือกจากโฟลเดอร์กลางของแบรนด์ได้ (ProductDriveFiles)
  fileAttachments: { entityType: "skus_v2", title: "ไฟล์แนบ", storage: "drive" },
  // รูปสินค้า SKU — แกลเลอรี (รูปหลักใหญ่ + รูปย่อย + อัป ≤9) แบบเดียวกับ Parent → ไปโผล่ใน album
  mediaGallery: {
    entityType: "skus_v2",
    title: "รูปสินค้า",
    description: "รูปหลักโชว์ใหญ่ · กด ⭐ ตั้งรูปหลัก · ลากเรียงลำดับ · เพิ่มได้สูงสุด 9 รูป",
    maxItems: 9,
    maxSizeBytes: 2 * 1024 * 1024,
    imageOnly: true,
    layout: "gallery",
  },
  permissions: {
    view:   "products.view",
    create: "products.create",
    edit:   "products.edit",
  },
  cellRenderers: {
    code: (v) => {
      const code = String(v ?? "");
      const isDup    = code.includes("_DUP_");
      const isNoSku  = code.startsWith("_NOSKU_");
      const badge = isNoSku ? "bg-red-100 text-red-700"
                  : isDup   ? "bg-amber-100 text-amber-700"
                  :           "bg-slate-100 text-slate-700";
      return (
        <span className={`font-mono text-xs px-1.5 py-0.5 rounded ${badge}`}
              title={isNoSku ? "ยังไม่มี SKU code" : isDup ? "ซ้ำ — ต้องตรวจสอบ" : undefined}>
          {code}
        </span>
      );
    },
    list_price:     fmtPrice,
    standard_price: fmtPrice,
    fake_price:     fmtPrice,
    rmb_cost:       (v) => {
      const n = v as number | null;
      return n != null && Number(n) > 0
        ? <span className="text-sm tabular-nums text-slate-600">¥{Number(n).toLocaleString("zh-CN", { minimumFractionDigits: 2 })}</span>
        : <span className="text-xs text-slate-300">—</span>;
    },
  },
  // แทนฟอร์มเพิ่มมาตรฐานด้วย Wizard (เพิ่มเดี่ยว/เป็นชุด + ตัวช่วยรหัส) — กันส่งผิด/มั่ว/พลาด
  customCreate: {
    label: "＋ เพิ่ม SKU",
    render: ({ open, onClose, onCreated }) => (
      <LazySkuWizard open={open} onClose={onClose} onCreated={onCreated} />
    ),
  },
};

function fmtPrice(v: unknown) {
  const n = v as number | null;
  return n != null && Number(n) > 0
    ? <span className="text-sm tabular-nums font-medium text-slate-800">฿{Number(n).toLocaleString("th-TH", { minimumFractionDigits: 2 })}</span>
    : <span className="text-xs text-slate-300">—</span>;
}

const TABS = [
  { key: "table",  th: "ตาราง SKU",      en: "SKU table",     icon: "a:lt-table",  color: "#0891b2" },
  { key: "browse", th: "เลือกดูตามแท็ก", en: "Browse by tag", icon: "a:lt-folder", color: "#4f46e5" },
  { key: "tags",   th: "Tags Manager",   en: "Tags Manager",  icon: "a:lt-tag",    color: "#f97316" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export default function SkusV2Page() {
  const toast = useToast();
  const tr = useT();
  const [tab, setTab] = useState<TabKey>("browse");   // เปิดมาเจอ "เลือกดูตามแท็ก" ก่อน (ตามที่เจ้าของขอ)
  const { can } = useAuth();
  const canPlan = can("tasks.create");
  // 📝 ใส่แผนงาน (ของกลาง) — ปุ่มรายแถว → ป๊อปตั้งงาน + ลิงก์กลับ SKU นี้
  const [planFor, setPlanFor] = useState<{ title: string; source: PlanSource } | null>(null);

  // เพิ่มปุ่ม "คัดลอก" รายแถว — ก๊อปทุกฟิลด์ไปเป็น SKU ใหม่ + (copy) ท้ายชื่อ + รหัสใหม่
  const config = useMemo<MasterCRUDConfig>(() => ({
    ...CONFIG,
    extraRowActions: [...(canPlan ? [{
      label: tr("ใส่แผนงาน", "Add to plan"), icon: "📝",
      onClick: (row: Record<string, unknown>) => {
        const code = String(row.code ?? "").trim();
        const name = String(row.name ?? "").trim();
        setPlanFor({ title: [code, name].filter(Boolean).join(" "), source: { label: code || name || "SKU", href: `/master/skus?open=${encodeURIComponent(String(row.id))}` } });
      },
    }] : []), {
      label: tr("คัดลอก", "Duplicate"), icon: "⧉",
      onClick: async (row) => {
        try {
          const res = await apiFetch("/api/skus/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id }) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || j.error) throw new Error(j.error ?? "คัดลอกไม่สำเร็จ");
          toast.success(`คัดลอกเป็น ${j.code} แล้ว — แก้ไขรายละเอียดได้`);
        } catch (e) { toast.error(e instanceof Error ? e.message : "คัดลอกไม่สำเร็จ"); }
      },
    }],
    // ตารางร้านที่จำหน่าย (1 สินค้าหลายร้าน) — เป็น "แท็บ" ในป๊อป SKU: รหัสร้าน/ราคา/ตั้งร้านหลัก ★
    extraTabs: [{
      key: "suppliers", label: "ร้านที่จำหน่าย + ราคาซื้อ", icon: "🏪", inTab: "tab_ราคา",
      render: ({ recordId }) => recordId
        ? <div className="pt-1 space-y-3"><SkuSupplierList skuId={recordId} defaultOpen /><SkuTaobaoSource skuId={recordId} /></div>
        : <div className="p-3 text-sm text-slate-400">บันทึกสินค้าก่อน แล้วค่อยเพิ่มร้านที่จำหน่าย</div>,
    }, {
      // ย้อน BOM: ของชิ้นนี้ถูกใช้ในสูตรของสินค้าตัวไหนบ้าง (แปะท้ายแท็บ BOM)
      key: "bom_where_used", label: "ใช้ในสูตรของสินค้าอื่น", icon: "🔎", inTab: "bom",
      render: ({ recordId }) => recordId ? <div className="pt-1"><BomWhereUsed skuId={recordId} /></div> : null,
    }, {
      // 🎨 ชิ้นนี้อยู่บนแผ่น Swatch ไหน (แปะท้ายแท็บ "ความสัมพันธ์" · ไม่มี = ไม่โชว์)
      key: "swatch_links", label: "อยู่บนแผ่น Swatch", icon: "🎨", inTab: "relations",
      render: ({ recordId }) => recordId ? <div className="pt-2"><SkuSwatchLinks skuId={recordId} /></div> : null,
    }, {
      // 📍 ของอยู่ไหนในคลัง (ทุกตึก/ชั้น · components/warehouse-where) — กดแถว = เปิดผัง 3D ที่ช่องนั้น
      key: "where", label: tr("อยู่ที่ไหน", "Where is it?"), icon: "📍",
      render: ({ recordId }) => <div className="p-3"><SkuWhereList skuId={recordId} /></div>,
    }, {
      // 📜 ประวัติซื้อ-ขาย ของ SKU นี้ (ใบสั่งซื้อ/ใบขอซื้อ + ใบขาย/ใบเสนอราคา)
      key: "trade_history", label: "ประวัติซื้อ-ขาย-ผลิต", icon: "📜",
      render: ({ recordId }) => recordId ? <div className="p-3"><SkuTradeHistory skuId={recordId} /></div> : <div className="p-3 text-sm text-slate-400">บันทึกสินค้าก่อน แล้วประวัติจะมาแสดงที่นี่</div>,
    }],
  }), [toast, tr, canPlan]);

  return (
    <div>
      {/* แท็บบนสุด = ไอคอนใหญ่ (ของกลาง ScrollTabs tiles · Lottie ชี้แล้วขยับ · เจ้าของเลือก 2026-12-20) */}
      <div className="flex items-center gap-1 border-b border-slate-200 px-3 pb-1.5">
        <div className="min-w-0 flex-1"><ScrollTabs variant="tiles" items={TABS.map((tb) => ({ key: tb.key, label: tr(tb.th, tb.en), icon: tb.icon, color: tb.color }))} activeKey={tab} onChange={(k) => setTab(k as TabKey)} ariaLabel={tr("หน้า SKU", "SKU page")} /></div>
        <div className="ml-auto pb-1"><LangToggle /></div>
      </div>

      {tab === "table"  && <MasterCRUDPage config={config} />}
      {tab === "browse" && <div className="max-w-[1200px] mx-auto px-5 py-5"><SkuTagBrowser /></div>}
      {tab === "tags"   && <TagsManagerPage />}
      {planFor && <AddToPlanModal open defaultTitle={planFor.title} source={planFor.source} onClose={() => setPlanFor(null)} />}
    </div>
  );
}
