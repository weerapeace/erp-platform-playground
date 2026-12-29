"use client";

import { useShellCompact } from "@/lib/shell-compact";
import { shortcutKey } from "@/lib/shortcut-key";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useMemo, createContext, useContext } from "react";
import { useRouter } from "next/navigation";

/**
 * ShellPresentContext — บอกลูกหลานว่า "มี PlaygroundShell ครอบอยู่แล้ว"
 * ใช้โดย MasterCRUDPage/MasterPage เพื่อไม่เรนเดอร์ shell ซ้อน
 * เมื่อหน้าอยู่ใต้ layout ร่วม (app/master/layout.tsx, app/m/layout.tsx)
 * → sidebar อยู่นิ่ง ไม่ remount ตอนเปลี่ยนเมนู (ไม่เด้งขึ้นบนสุด)
 */
export const ShellPresentContext = createContext(false);
export const useShellPresent = () => useContext(ShellPresentContext);

/**
 * usePhoneBottomBarOverride — หน้าที่มีแถบล่างของตัวเองบนมือถือ (เช่น Vector Editor) เรียกตัวนี้
 *   → ซ่อนแถบเมนูล่างของแอปเฉพาะจอ < 768px ระหว่างที่หน้านั้นเปิดอยู่ (ออกจากหน้า = กลับมาเอง)
 *   → คืน openAppMenu() ไว้ใส่ปุ่ม "เมนูแอป" ในแถบของหน้า (ต้องมีทางกลับเมนูแอปเสมอ)
 *   ไม่เรียก = ทุกหน้าเหมือนเดิม · นอกเปลือก (ไม่มี shell) = ไม่ทำอะไร คืน null
 */
type ShellChromeControl = { claimPhoneBottomBar: () => () => void; openAppMenu: () => void };
const ShellChromeControlContext = createContext<ShellChromeControl | null>(null);
export function usePhoneBottomBarOverride(): { openAppMenu: (() => void) | null } {
  const ctl = useContext(ShellChromeControlContext);
  useEffect(() => (ctl ? ctl.claimPhoneBottomBar() : undefined), [ctl]);
  return { openAppMenu: ctl ? ctl.openAppMenu : null };
}
import { useAuth, AccessDenied } from "@/components/auth";
import { NotificationBell } from "@/components/notification-bell";
import { LangSync } from "@/components/lang-sync";
import { GlobalSearch } from "@/components/global-search";
import { getSearchScope } from "@/lib/search-scopes";
import { PageGuideLayer, usePageGuide } from "@/components/page-guide";
import { PageChromeBar, useChromeHost, useIsDesktopXl, usePageChromeHas } from "@/components/page-chrome";
import { AccountMenu } from "@/components/account-menu";
import { ThemeApplier, ThemeBanner } from "@/components/erp-theme/theme-applier";
import { Logo, BRAND } from "@/components/brand";
import { KeyboardShortcutsModal } from "@/components/keyboard-shortcuts";
import { cachedGetJson } from "@/lib/shell-cache";
import { apiFetch } from "@/lib/api";
import { toneClass } from "@/lib/tone";
import { menuVisibleTo } from "@/lib/menu-audience";
import { bottomBarItems, menuPlace, moreLabelOf, type AppMenuOverride } from "@/lib/app-menu-layout";
import { appHomeHref, appPickState, choosePageApp, visibleAppMenus } from "@/lib/app-orbit";
import { clearAppPick, initialActiveApp, isFullWidthApp, pendingAppPick, pickActiveApp, rememberLastApp, setTabActiveApp } from "@/lib/active-app";
import { Icon } from "@/components/icon";
import { AppBar, AppGridButton } from "@/components/app-bar";
import { ShortcutBackLink } from "@/components/shortcut-bar/back-link";
import { isLegacyIconValue, splitIconColor } from "@/lib/icon-registry";
import { erpIconDef } from "@/lib/erp-icons";
import { AnimatedIcon, isLottieKey } from "@/components/animated-icon";
import dynamic from "next/dynamic";

// ผู้ช่วยเสียง (ปุ่มไมค์มุมจอ) — โหลดแยกทีหลัง ไม่ถ่วงการเปิดหน้า · โชว์เฉพาะคนที่ศูนย์ AI ให้ใช้
const VoiceAssistant = dynamic(() => import("@/components/voice-assistant").then((m) => m.VoiceAssistant), { ssr: false });
// รูปโปรไฟล์ชุดเทศกาล (ตัวละครจิบิ) — เช็กเบื้องหลังเป็นช่วง ไม่มีหน้าจอ · components/avatar-maker/season-photo-sync
const SeasonPhotoSync = dynamic(() => import("@/components/avatar-maker/season-photo-sync").then((m) => m.SeasonPhotoSync), { ssr: false });

// โมดูลที่เปิดเป็น "แอปแยก" (แท็บใหม่ + หน้าโฟกัสเต็ม ใช้ StandaloneShell)
// เพิ่ม href ที่นี่เพื่อให้เมนูเปิดแท็บใหม่ + มีไอคอน ↗
export const STANDALONE_HREFS = new Set<string>(["/tasks"]);

// Sidebar structure ใหม่ — รวมตามการใช้งานจริง (ไม่ใช่ phase dev)
// = "เมนู default" (fallback) ถ้าทะเบียนเมนูใน DB ว่าง/โหลดไม่ได้
export const navGroups = [
  {
    phase: 0,
    label: "หน้าหลัก",
    items: [
      { href: "/apps",      icon: "🏠", labelTH: "App Launcher" },
      { href: "/dashboard", icon: "📊", labelTH: "Dashboard" },
      { href: "/tasks",     icon: "✅", labelTH: "จัดการงาน (Task Manager) ⭐" },
    ],
  },
  {
    phase: 1,
    label: "Master Data ⭐",
    items: [
      { href: "/master/parent-skus", icon: "🧬", labelTH: "Parent SKUs" },
      { href: "/master/skus",        icon: "🏷️", labelTH: "SKUs" },
      { href: "/master/brands",      icon: "🎨", labelTH: "แบรนด์ & ช่างเหมา" },
      { href: "/master/partners",    icon: "🤝", labelTH: "Partners (ลูกค้า/ซัพ)" },
      { href: "/master/customers",   icon: "🧑‍💼", labelTH: "ลูกค้า (Customers)" },
      { href: "/master/suppliers",   icon: "🏢", labelTH: "ผู้ขาย (Suppliers)" },
      { href: "/master/material-groups",   icon: "🧶", labelTH: "กลุ่มวัตถุดิบ (BOM)" },
      { href: "/master/material-slots",    icon: "🧩", labelTH: "Material Slots" },
      { href: "/master/material-families", icon: "🧵", labelTH: "Material Families" },
      { href: "/master/uoms",              icon: "📏", labelTH: "Units (UoM)" },
      { href: "/master/uom-conversions",   icon: "🔄", labelTH: "UoM Conversions" },
      { href: "/master/supplier-items",    icon: "🏷️", labelTH: "Supplier Items" },
      { href: "/master/customer-products", icon: "🧑‍💼", labelTH: "Customer Products" },
      { href: "/master/marketplace-skus",  icon: "🛒", labelTH: "Marketplace SKU Map" },
      { href: "/admin/customers",    icon: "🧑‍💼", labelTH: "ลูกค้า (legacy)" },
      { href: "/admin/suppliers",    icon: "🏢", labelTH: "ผู้จำหน่าย (legacy)" },
      { href: "/admin/employees",    icon: "🪪", labelTH: "พนักงาน" },
      { href: "/admin/warehouses",   icon: "🏭", labelTH: "คลังสินค้า" },
      { href: "/admin/departments",  icon: "🗃️", labelTH: "แผนก" },
      { href: "/admin/units",        icon: "📏", labelTH: "หน่วยนับ" },
      { href: "/admin/taxes",        icon: "💰", labelTH: "ภาษี" },
    ],
  },
  {
    phase: 1,
    label: "💰 Payroll (HR) ⭐",
    items: [
      { href: "/payroll/dashboard", icon: "📊", labelTH: "ภาพรวมเงินเดือน" },
      { href: "/payroll/employees", icon: "🪪", labelTH: "พนักงาน (Payroll)" },
      { href: "/payroll/contracts", icon: "📄", labelTH: "สัญญาจ้าง (Payroll)" },
      { href: "/payroll/periods",   icon: "🗓️", labelTH: "งวดเงินเดือน" },
      { href: "/payroll/review",    icon: "✅", labelTH: "ตรวจสอบเงินเดือน" },
      { href: "/payroll/calc-verify", icon: "🧮", labelTH: "เทียบยอดคำนวณ" },
      { href: "/payroll/calc-run", icon: "▶️", labelTH: "คำนวณงวด (พรีวิว)" },
      { href: "/payroll/payslips",  icon: "🧾", labelTH: "สลิปเงินเดือน" },
      { href: "/payroll/payments",  icon: "🏦", labelTH: "รอบจ่ายเงิน" },
      { href: "/payroll/attendance", icon: "⏰", labelTH: "เวลาเข้าออก" },
      { href: "/payroll/recurring", icon: "🔁", labelTH: "เงินประจำ" },
      { href: "/payroll/requests",  icon: "📨", labelTH: "คำขอพนักงาน" },
      { href: "/payroll/departments", icon: "🗂️", labelTH: "แผนก (Payroll)" },
      { href: "/payroll/companies", icon: "🏢", labelTH: "บริษัท (Payroll)" },
      { href: "/payroll/work-time-profiles", icon: "🕐", labelTH: "โปรไฟล์เวลาทำงาน" },
      { href: "/payroll/employee-settings", icon: "⚙️", labelTH: "ตั้งค่าเงินเดือนรายคน" },
    ],
  },
  {
    phase: 2,
    label: "Operations",
    items: [
      { href: "/purchasing",         icon: "🛍️", labelTH: "ขอซื้อ (ช้อปปิ้ง) ⭐" },
      { href: "/m/purchase-requests-v2", icon: "📋", labelTH: "ใบขอซื้อ v2 (PR)" },
      { href: "/m/purchase-orders-v2", icon: "🧾", labelTH: "ใบสั่งซื้อ v2 (PO) ⭐" },
      { href: "/purchasing/receive", icon: "📥", labelTH: "รับสินค้าเข้า ⭐" },
      { href: "/m/goods-receipts-v2", icon: "📦", labelTH: "ใบรับสินค้า v2 (GR)" },
      { href: "/purchasing/receive-history", icon: "📜", labelTH: "ประวัติการรับสินค้า" },
      { href: "/inventory/sku-stock", icon: "📊", labelTH: "ยอดคงเหลือ SKU ⭐" },
      { href: "/m/product-groups",   icon: "🧺", labelTH: "Product Groups" },
      { href: "/m/product-variations", icon: "🎨", labelTH: "Product Variations" },
      { href: "/quotations",        icon: "📄", labelTH: "ใบเสนอราคา (QT)" },
      { href: "/sales-orders",      icon: "🧾", labelTH: "ใบขาย (SO)" },
      { href: "/billing-notes",     icon: "📑", labelTH: "ใบวางบิล" },
      { href: "/master/carton-labels", icon: "🏷️", labelTH: "ใบปะหน้ากล่อง" },
      { href: "/inventory",         icon: "🗄️", labelTH: "คลังสินค้า/Stock" },
      { href: "/accounting",        icon: "📒", labelTH: "บัญชี (GL/งบทดลอง)" },
    ],
  },
  {
    phase: 2,
    label: "📐 BOM & MRP (Phase 4,6)",
    items: [
      { href: "/master/bom-headers",           icon: "📐", labelTH: "BOM (สูตรผลิต)" },
      { href: "/master/bom-lines",             icon: "📋", labelTH: "BOM Lines" },
      { href: "/master/material-requirements", icon: "📊", labelTH: "MRP / ของขาด" },
    ],
  },
  {
    phase: 2,
    label: "🛒 Sales/Purchase v2 (Phase 5)",
    items: [
      // ซ่อนหน้าเดโม่งานขายที่ซ้ำซ้อน (ตารางเปล่า ไม่มี line/workflow) — ใช้ "ใบขาย (SO)" ตัวจริงแทน
      // ตาราง quotations / sales_orders ใน DB ยังคงอยู่ (ไม่ลบ) — แค่ซ่อนลิงก์
      // { href: "/master/quotations",      icon: "📄", labelTH: "Quotations" },
      // { href: "/master/sales-orders-v2", icon: "🧾", labelTH: "Sales Orders (v2)" },
      { href: "/master/goods-receipts",  icon: "📥", labelTH: "Goods Receipts" },
      { href: "/master/deliveries",      icon: "🚚", labelTH: "Deliveries" },
    ],
  },
  {
    phase: 2,
    label: "🏭 Production (Phase 7,8)",
    items: [
      { href: "/master/manufacturing-orders", icon: "🏭", labelTH: "Manufacturing Orders" },
      { href: "/master/work-submissions",      icon: "📤", labelTH: "ตารางส่งงาน" },
      { href: "/master/production-jobs",       icon: "🧰", labelTH: "Production Jobs" },
      { href: "/master/work-centers",          icon: "🏗️", labelTH: "Work Centers" },
      { href: "/master/routings",              icon: "🔀", labelTH: "Routings" },
      { href: "/master/pattern-versions",      icon: "🧷", labelTH: "Pattern Versions" },
      { href: "/master/cutting-jobs",          icon: "✂️", labelTH: "Cutting Jobs" },
    ],
  },
  {
    phase: 2,
    label: "✅ QC & Tasks (Phase 9)",
    items: [
      { href: "/master/qc-warehouse",   icon: "🏭", labelTH: "โกดัง QC (simulator)" },
      { href: "/master/qc-inspections", icon: "✅", labelTH: "QC Inspections" },
      { href: "/master/defect-logs",    icon: "⚠️", labelTH: "Defect Logs" },
      { href: "/master/rework-jobs",    icon: "🔧", labelTH: "Rework Jobs" },
      { href: "/master/task-templates", icon: "📝", labelTH: "Task Templates" },
    ],
  },
  {
    phase: 3,
    label: "⚙️ Settings",
    items: [
      // Governance
      { href: "/master/logic",            icon: "📚", labelTH: "Logic Registry (ทะเบียนกฎ)" },
      { href: "/admin/create-table",      icon: "➕", labelTH: "สร้างโมดูลใหม่" },
      // Schema + Field config (sprint 1+)
      { href: "/admin/schema-sync",       icon: "🗂️", labelTH: "Schema Sync + Field Registry" },
      { href: "/admin/lookups",           icon: "📚", labelTH: "Lookups (relation values)" },
      { href: "/admin/form-builder",      icon: "🧩", labelTH: "ออกแบบฟอร์ม" },
      { href: "/admin/table-layouts",     icon: "🎚️", labelTH: "Table Layouts" },
      { href: "/admin/saved-views",       icon: "📑", labelTH: "Saved Views" },
      // Permissions
      { href: "/admin/users",             icon: "👥", labelTH: "ผู้ใช้ระบบ" },
      { href: "/admin/roles-permissions", icon: "🔐", labelTH: "Roles & Permissions" },
      { href: "/admin/menu",              icon: "🧭", labelTH: "จัดการเมนู" },
      // Business rules
      { href: "/admin/workflows",         icon: "⚙️", labelTH: "Workflow" },
      { href: "/admin/approval-rules",    icon: "✋", labelTH: "กฎการอนุมัติ" },
      { href: "/admin/validation-rules",  icon: "✅", labelTH: "Validation Rules" },
      { href: "/admin/numbering",         icon: "🔢", labelTH: "เลขที่เอกสาร" },
      { href: "/admin/notification-rules", icon: "📨", labelTH: "Notification Rules" },
      { href: "/admin/report-templates",  icon: "🖨️", labelTH: "Report Templates" },
      // Tools
      { href: "/admin/plugins",           icon: "🔌", labelTH: "Plugins" },
      { href: "/admin/import",            icon: "📥", labelTH: "Import ข้อมูล" },
      { href: "/admin/audit-log",         icon: "📜", labelTH: "ประวัติการใช้งาน" },
    ],
  },
  // F21: ลบ section "🧪 Playground (Dev)" — ย้าย demo ไป app/_demos (ไม่ build)
  // เพื่อลด worker bundle → cold start เร็วขึ้น → กัน 1102 (Free plan CPU 10ms)
];

// แถวเมนูจากทะเบียน (DB) — ของกลาง
export type MenuRow = {
  id?: string; section: string; section_order: number; sort_order: number;
  icon: string | null; icon_url?: string | null; label: string; href: string;
  show_in_sidebar: boolean; show_in_launcher: boolean;
  permission_key: string | null; is_active: boolean;
  app_keys?: string[];   // โมดูลใหญ่ (App) ที่เมนูนี้สังกัด — many-to-many
  /** ชื่อหมวด/ป้าย/ลำดับ เฉพาะแอป — เมนูเดียวกันโผล่หลายแอปแต่จัดหมวดต่างกัน (เช่น "สั่งซื้อ" อยู่หมวด "เงินออก" ในแอปการเงิน) */
  app_overrides?: Record<string, AppMenuOverride>;   // + place (more/hidden) = จัดเรียง/ซ่อนต่อแอป — lib/app-menu-layout
  module_key?: string | null;   // โมดูลที่เมนูนี้ผูก (สำหรับหมวด ⚙ ตั้งค่า) — ตั้งที่ /admin/menu
  parent_id?: string | null;   // เมนูแม่ — ถ้ามี เมนูนี้เป็นลูกโผล่ใน dropdown ของแม่ (null = เมนูหลัก)
  search_keywords?: string[];  // คำค้นเพิ่ม/คำพ้อง สำหรับ Global Search (เช่น "ค่าส่ง" → ร้านขนส่ง/เรทค่าส่ง) — ตั้งที่ /admin/menu
  /** 👁 ใครเห็นเมนูนี้ (ตำแหน่ง/รายคน) — lib/menu-audience · null = ทุกคน */
  audience?: unknown;
};

// โมดูลใหญ่ (App) — tabs บนสุด
export type AppGroup = { id?: string; key: string; label: string; label_en?: string | null; icon: string | null; icon_url?: string | null; sort_order: number; permission_key: string | null; is_active: boolean; default_href?: string | null; menu_more_label?: string | null };

// หมวดเมนู (ไอคอน/ลำดับ ต่อแอป) — จาก /api/menu/sections
export type MenuSectionRow = { app_key: string; name: string; icon: string | null; icon_url: string | null; sort_order: number };
type SectionMeta = { icon: string | null; iconUrl: string | null; order: number };

// map section (default nav) → app key — สำหรับ "นำเข้าเมนูเริ่มต้น"
function sectionToApp(label: string): string {
  if (label === "หน้าหลัก") return "home";
  if (label.includes("Master Data")) return "master";
  if (label === "Operations") return "purchasing";
  if (label.includes("Inventory")) return "inventory";
  if (label.includes("BOM") || label.includes("Production") || label.includes("QC")) return "production";
  if (label.includes("Sales/Purchase")) return "sales";
  if (label.includes("Settings")) return "settings";
  return "home";
}

// แปลง navGroups (default) → แถวสำหรับ "นำเข้าเมนูเริ่มต้น" ลงทะเบียน
export const DEFAULT_MENU_ITEMS: MenuRow[] = navGroups.flatMap((g, gi) =>
  g.items.map((it, ii) => ({
    section: g.label,
    section_order: (gi + 1) * 10,
    sort_order: (ii + 1) * 10,
    icon: it.icon,
    label: it.labelTH,
    href: it.href,
    show_in_sidebar: true,
    show_in_launcher: g.phase !== 3,   // Settings ไม่ขึ้น launcher โดย default
    permission_key: null,
    is_active: true,
    app_keys: [sectionToApp(g.label)],
  })),
);

// รายการเมนูใน sidebar — leaf หรือ "เมนูแม่" (มี children → กางเป็นชั้น)
type NavItem = { id?: string; href: string; icon: string; labelTH: string; permission?: string | null; children?: NavItem[] };
type NavGroup = { label: string; icon?: string | null; iconUrl?: string | null; items: NavItem[]; /** กลุ่มเมนู place "more" ของแอป — พับไว้ (กดหัวกลุ่มเพื่อกาง) */ collapsible?: boolean };

// จัด MenuRow[] (จากทะเบียน) → กลุ่มสำหรับ render sidebar
// ลำดับ + ไอคอนหมวด: ใช้ทะเบียนหมวด (secMeta ต่อแอป) ถ้ามี ไม่งั้น fallback section_order ของ item (ไม่มีไอคอน)
// เมนูซ้อนชั้น: เมนูที่มี parent_id (แม่อยู่ในลิสต์) → ไม่ขึ้น top-level แต่ไปเป็น children ของแม่
function groupMenuRows(rows: MenuRow[], secMeta?: Map<string, SectionMeta>): NavGroup[] {
  const toItem = (r: MenuRow): NavItem => ({ id: r.id, href: r.href, icon: r.icon ?? "•", labelTH: r.label, permission: r.permission_key });
  const childrenByParent = new Map<string, MenuRow[]>();
  const idSet = new Set(rows.map((r) => r.id));
  for (const r of rows) if (r.parent_id && idSet.has(r.parent_id)) { const a = childrenByParent.get(r.parent_id) ?? []; a.push(r); childrenByParent.set(r.parent_id, a); }
  const bySection = new Map<string, { order: number; items: MenuRow[] }>();
  for (const r of rows) {
    if (r.parent_id && idSet.has(r.parent_id)) continue;   // เป็นลูก → ข้าม (ไปอยู่ใต้แม่)
    const meta = secMeta?.get(r.section);
    const g = bySection.get(r.section) ?? { order: meta?.order ?? r.section_order, items: [] };
    g.items.push(r); bySection.set(r.section, g);
  }
  return [...bySection.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([label, g]) => ({
      label,
      icon: secMeta?.get(label)?.icon ?? null,
      iconUrl: secMeta?.get(label)?.iconUrl ?? null,
      items: g.items.sort((a, b) => a.sort_order - b.sort_order).map((r) => {
        const kids = (childrenByParent.get(r.id!) ?? []).sort((a, b) => a.sort_order - b.sort_order).map(toItem);
        return kids.length ? { ...toItem(r), children: kids } : toItem(r);
      }),
    }));
}

// หน้าที่เปิด "เต็มจอ" อัตโนมัติ (ซ่อน sidebar + แถบ App) — มีปุ่ม toggle กางคืน
const FOCUS_ROUTES = ["/master/work-board"];

// route → App สำรอง: สำหรับหน้าจริงที่ลิงก์ไม่ตรงกับ href ในเมนู (เช่น /master/quotations redirect → /quotations)
// ใช้ตอน sync แถบ App/sidebar ให้ตรงกับหน้าที่เปิด เมื่อหา match จากเมนูไม่เจอ
const ROUTE_APP_FALLBACK: { prefix: string; app: string }[] = [
  { prefix: "/quotations", app: "sales" },
  { prefix: "/sales-orders", app: "sales" },
  { prefix: "/billing-notes", app: "sales" },
  { prefix: "/purchase-requests", app: "purchasing" },
  { prefix: "/purchase-orders", app: "purchasing" },
  { prefix: "/purchasing", app: "purchasing" },
  { prefix: "/inventory", app: "inventory" },
  { prefix: "/payroll", app: "payroll" },
  { prefix: "/tasks", app: "tasks" },
  { prefix: "/app/china-pay", app: "china-pay" },
  { prefix: "/dashboard", app: "home" },
];

// default groups (fallback) → รูปแบบเดียวกับ groupMenuRows
const DEFAULT_GROUPS: NavGroup[] = navGroups.map((g) => ({
  label: g.label,
  items: g.items.map((it) => ({ href: it.href, icon: it.icon, labelTH: it.labelTH, permission: null as string | null })),
}));

const readySections = [
  "/apps",
  "/master/parent-skus",
  "/master/skus",
  "/master/brands",
  "/master/partners",
  "/master/customers",
  "/master/suppliers",
  "/master/logic",
  "/master/material-groups",
  "/master/material-slots",
  "/master/material-families",
  "/master/uoms",
  "/master/uom-conversions",
  "/master/supplier-items",
  "/master/customer-products",
  "/master/marketplace-skus",
  "/master/stock-locations",
  "/master/stock-lots",
  "/master/stock-lpns",
  "/master/stock-counts",
  "/master/stock-adjustments",
  "/master/bom-headers",
  "/master/bom-lines",
  "/master/material-requirements",
  "/master/quotations",
  "/master/sales-orders-v2",
  "/master/goods-receipts",
  "/master/deliveries",
  "/master/manufacturing-orders",
  "/master/work-submissions",
  "/master/production-jobs",
  "/master/work-centers",
  "/master/routings",
  "/master/pattern-versions",
  "/master/cutting-jobs",
  "/master/qc-warehouse",
  "/master/carton-labels",
  "/master/qc-inspections",
  "/master/defect-logs",
  "/master/rework-jobs",
  "/master/task-templates",
  "/purchasing",
  "/m/product-groups",
  "/m/product-variations",
  "/m/purchase-requests-v2",
  "/m/purchase-orders-v2",
  "/purchasing/receive",
  "/m/goods-receipts-v2",
  "/purchasing/receive-history",
  "/inventory/sku-stock",
  "/admin/create-table",
  "/admin/schema-sync",
  "/dashboard",
  "/purchase-requests",
  "/quotations",
  "/sales-orders",
  "/billing-notes",
  "/purchase-orders",
  "/inventory",
  "/admin/users",
  "/admin/roles-permissions",
  "/admin/menu",
  "/admin/customers",
  "/admin/suppliers",
  "/admin/employees",
  "/admin/warehouses",
  "/admin/departments",
  "/admin/units",
  "/admin/taxes",
  "/admin/field-registry",
  "/admin/form-builder",
  "/admin/numbering",
  "/admin/validation-rules",
  "/admin/notification-rules",
  "/admin/approval-rules",
  "/admin/workflows",
  "/admin/saved-views",
  "/admin/report-templates",
  "/admin/plugins",
  "/admin/table-layouts",
  "/admin/import",
  "/admin/calculator-preview",
  "/admin/audit-log",
];

// มีเชลล์ครอบอยู่แล้ว (layout /master, /m, embed ฯลฯ) → คืนแค่เนื้อหา ไม่วาด sidebar/topbar ซ้อน 2 ชั้น
// หน้าที่เผลอห่อ <PlaygroundShell> เองใต้ layout ร่วมจึงไม่พัง (กันที่เดียว ไม่ต้องไล่แก้ทุกหน้า)
export function PlaygroundShell({ children }: { children: React.ReactNode }) {
  if (useShellPresent()) return <>{children}</>;
  return <PlaygroundShellFrame>{children}</PlaygroundShellFrame>;
}

function PlaygroundShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { can, user, ready, permsReady } = useAuth();
  const router = useRouter();
  // ยังไม่ได้ login → เด้งไปหน้าเข้าสู่ระบบ (ของกลาง — ทุกหน้าในเชลล์)
  useEffect(() => {
    if (ready && !user && pathname !== "/login") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [ready, user, pathname, router]);
  const [searchOpen, setSearchOpen] = useState(false);
  // แถบบนแบบแอป (จอ < xl): หน้าลงทะเบียน ชื่อหน้า/ค้นหา/ปุ่ม ผ่าน usePageChrome → วาดแทนโลโก้ (ของกลาง components/page-chrome)
  const pageHasChrome = usePageChromeHas();   // boolean เท่านั้น — เชลล์ไม่ render ใหม่ทุกครั้งที่หน้า render (กันหน้าใหญ่กระตุก)
  const isXl = useIsDesktopXl();   // จอคอม: แถบนี้ซ่อนอยู่แล้ว (xl:hidden) → ไม่ต้องวาดของหน้า (หน้าวาดเองในตัว)
  const hasPageChrome = !isXl && pageHasChrome;
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // หน้าที่มีแถบล่างของตัวเองบนมือถือ (usePhoneBottomBarOverride) → ซ่อนแถบล่างของแอปเฉพาะจอ < md
  const [phoneBarClaims, setPhoneBarClaims] = useState(0);
  const chromeControl = useMemo<ShellChromeControl>(() => ({
    claimPhoneBottomBar: () => { setPhoneBarClaims((n) => n + 1); return () => setPhoneBarClaims((n) => Math.max(0, n - 1)); },
    openAppMenu: () => setMobileNavOpen(true),
  }), []);
  // พับเมนูซ้าย (desktop) — เหลือไอคอน เอาเมาส์วางแล้วกาง · จำค่าใน localStorage · จอเล็ก default พับ
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [navHover, setNavHover] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("nav_collapsed");
    if (saved === "1" || saved === "0") setNavCollapsed(saved === "1");
    else if (typeof window !== "undefined" && window.innerWidth < 1024) setNavCollapsed(true);   // จอเล็ก → พับให้
  }, []);
  // หน้าที่ขอจอกว้าง (สตูดิโอวิดีโอ) → พับชั่วคราว ไม่แตะค่าที่ผู้ใช้ตั้ง (lib/shell-compact)
  const compactReq = useShellCompact();
  const navFolded = navCollapsed || compactReq;
  const toggleNavCollapsed = () => setNavCollapsed((c) => { const n = !c; localStorage.setItem("nav_collapsed", n ? "1" : "0"); return n; });
  // เมนูแม่ที่กางอยู่ใน sidebar (accordion) — เก็บชุด id
  const [openNav, setOpenNav] = useState<Set<string>>(() => new Set());
  const toggleNav = (id: string) => setOpenNav((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // focus mode — บางหน้า (บอร์ดจ่ายงาน) ซ่อน sidebar + แถบ App ให้ทำงานเต็มจอ (มีปุ่ม toggle กางคืน)
  const onFocusRoute = FOCUS_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"));
  const [focus, setFocus] = useState(false);
  useEffect(() => { setFocus(FOCUS_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"))); }, [pathname]);
  const navExpanded = !navFolded || navHover;   // กางจริงเมื่อ ไม่พับ หรือ กำลัง hover
  // embed mode — เปิดหน้าในกรอบแอปเดี่ยว (?embed=1) → ซ่อน sidebar/แถบ App ของ shell (กันเมนูซ้อน)
  // "ติดหนึบ": จำโหมด embed ต่อแท็บ (sessionStorage เฉพาะตอนอยู่ใน iframe) → กดลิงก์ในหน้าไปหน้าอื่น
  // ในแอปเดี่ยวแล้ว embed ไม่หลุด (เดิม embed อยู่แค่ url แรก พอ navigate ในกรอบ chrome เต็มโผล่กลับ)
  const [embed, setEmbed] = useState(false);
  useEffect(() => {
    try {
      const inFrame = window.self !== window.top;                                  // อยู่ในกรอบแอปเดี่ยว
      const urlEmbed = new URLSearchParams(window.location.search).get("embed") === "1";
      if (inFrame && urlEmbed) sessionStorage.setItem("erp_shell_embed", "1");     // เจอครั้งแรก → จำไว้
      const sticky = inFrame && sessionStorage.getItem("erp_shell_embed") === "1"; // แท็บนี้เป็นแอปเดี่ยว
      setEmbed(urlEmbed || sticky);
    } catch { /* ignore */ }
  }, []);
  const [menuRows, setMenuRows] = useState<MenuRow[] | null>(null);
  const [appGroups, setAppGroups] = useState<AppGroup[]>([]);
  const [sections, setSections] = useState<MenuSectionRow[]>([]);   // ไอคอน/ลำดับหมวด (ต่อแอป)
  const [activeApp, setActiveAppState] = useState<string | null>(null);
  // แอปเต็มจอ (รายการ FULL_WIDTH_APPS ใน lib/active-app) → ใส่ data-app-wide ที่กล่องเนื้อหา · CSS ใน app/globals.css ปลด max-w ของกล่องบนสุดของหน้า
  //   ทำงานเฉพาะตอนเปิดจากแอปในรายการ (หน้าที่ใช้ร่วมกับแอปอื่น เปิดจากแอปอื่น = กว้างเท่าเดิม)
  const wideAttr = isFullWidthApp(activeApp) ? { "data-app-wide": "" } : {};
  // ผู้ใช้เข้าแอปนี้ได้ไหม (ไม่ล็อก หรือมีสิทธิ์)
  const canOpenApp = (k: string): boolean => {
    const ag = appGroups.find((a) => a.key === k);
    return !ag?.permission_key || can(ag.permission_key as Parameters<typeof can>[0]);
  };
  // เปลี่ยนแอปที่ไฮไลต์ + จำไว้ (แท็บนี้ในหน่วยความจำ — รอดตอนเชลล์ mount ใหม่ · แอปล่าสุดใน localStorage ให้แท็บใหม่)
  const setActiveApp = (k: string | null) => {
    setActiveAppState(k);
    setTabActiveApp(k);
  };

  // โหลดทะเบียนเมนู + โมดูลใหญ่ (App) จาก DB — ถ้าว่าง/พลาด ใช้ default ในโค้ด
  useEffect(() => {
    let alive = true;
    // แคชข้ามการเปลี่ยนหน้า (lib/shell-cache) — ไม่ยิง 3 API นี้ซ้ำทุกหน้า → เปลี่ยนหน้าไวขึ้น + ลด contention
    cachedGetJson<{ data?: MenuRow[] }>("/api/menu").then((j) => {
      if (alive && Array.isArray(j.data)) setMenuRows(j.data as MenuRow[]);
    }).catch(() => { if (alive) setMenuRows([]); });
    cachedGetJson<{ data?: MenuSectionRow[] }>("/api/menu/sections").then((j) => {
      if (alive && Array.isArray(j.data)) setSections(j.data as MenuSectionRow[]);
    }).catch(() => { /* ไม่มีหมวด = ใช้ section_order เดิม ไม่มีไอคอน */ });
    cachedGetJson<{ data?: AppGroup[] }>("/api/menu/apps").then((j) => {
      if (!alive || !Array.isArray(j.data)) return;
      const apps = (j.data as AppGroup[]).filter((a) => a.is_active);
      setAppGroups(apps);
      // เพิ่งกดเลือกแอป → แอปของแท็บนี้ → แอปล่าสุดที่ใช้ (lib/active-app)
      const saved = initialActiveApp();
      setActiveApp(saved && apps.some((a) => a.key === saved) ? saved : (apps[0]?.key ?? null));
    }).catch(() => { if (alive) setAppGroups([]); });
    return () => { alive = false; };
  }, []);


  // หน้าแรกของโมดูลใหญ่ (App) = "หน้าแรก" ที่ตั้งใน ⚙️ ตั้งค่าแอป (erp_app_groups.default_href — ตัวเดียวกับแอปเดี่ยว /app/<key>)
  //   → ไม่ได้ตั้ง/ผู้ใช้ไม่เห็นเมนูนั้น = เมนูย่อยตัวบนสุดของหมวด (ตามลำดับใน /admin/menu)
  //   เดิมไม่อ่าน default_href → กด "จัดซื้อ" เด้งไป SKUs (Master Data) เพราะลำดับ 10 เท่ากับแดชบอร์ด
  //   กฎเดียวกับปุ่ม "เปิดแอป" ในวงแอป /apps (lib/app-orbit)
  const firstHrefForApp = (key: string): string | null => {
    if (!menuRows) return null;
    const its = visibleAppMenus(menuRows, key, { can: (p) => can(p as Parameters<typeof can>[0]), user });
    return appHomeHref(its, appGroups.find((a) => a.key === key) ?? { key });
  };

  // หน้าที่อยู่หลายแอป (เช่น SKUs = Master Data + จัดซื้อ + จัดการงาน) ควรไฮไลต์แอปไหน — กฎกลาง lib/app-orbit choosePageApp:
  //   เพิ่งกดแท็บ → แอปที่เปิดอยู่ (ถ้ามีหน้านี้) → แอปเจ้าของหน้า (ตั้งหน้านี้เป็นหน้าแรก) → ตามลำดับ (เลือกแอปที่เข้าได้ก่อน)
  //   (เข้าได้ก่อน: เดิมพนักงานเปิด SKU การตลาดจากแอปจัดการงาน ถูกเช็กสิทธิ์แอป "การตลาด" ที่ไม่มี แล้วโดนกั้น)
  const pageApp = (keys: string[], pageHref: string, current: string | null, picked: string | null = null) =>
    choosePageApp({
      keys: keys.filter((k) => appGroups.some((a) => a.key === k)), pageHref, current, picked,
      canOpen: canOpenApp, homeOf: firstHrefForApp,
    });

  // กดแท็บแอปด้านบน → จำว่ากดแอปไหน (lib/active-app — รอดตอนเชลล์ mount ใหม่) แล้วไฮไลต์ทันที
  //   Ctrl/⌘/Shift+คลิก = เปิดแท็บใหม่ → แท็บนี้อยู่แอปเดิม แค่จำไว้ให้แท็บใหม่เปิดในแอปที่กด
  const onAppTabClick = (e: React.MouseEvent, key: string, href: string | null) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { rememberLastApp(key); return; }
    pickActiveApp(key, pathname, href);
    setActiveAppState(key);
  };
  // ข้อมูลของแถบแอป/ตารางแอป (components/app-bar) — แอปที่เข้าได้ตามลำดับแอดมิน
  const appBarProps = {
    apps: appGroups.filter((a) => !a.permission_key || can(a.permission_key as Parameters<typeof can>[0])),
    activeKey: activeApp,
    hrefOf: firstHrefForApp,
    onAppClick: onAppTabClick,
    onAppPick: (key: string, href: string) => { pickActiveApp(key, pathname, href); setActiveAppState(key); },
  };

  // ซิงก์ App ที่เลือก (หัวบน + sidebar) ให้ตรงกับ "หน้าที่เปิดอยู่" อัตโนมัติ
  // จับคู่ pathname กับเมนู (ตรงเป๊ะ หรือขึ้นต้นตรงกัน) → สลับ App ให้ตรงหน้า
  useEffect(() => {
    if (!menuRows || menuRows.length === 0 || appGroups.length === 0) return;
    // เพิ่งกดแท็บแอป: หน้าเก่ายังไม่เปลี่ยน → รอ ห้ามดึงแอปกลับ (บั๊ก "กด Master Data แต่ไฮไลต์จัดซื้อ")
    //   ถึงหน้าใหม่แล้ว → ใช้แอปที่กด (ครั้งเดียว)
    const pick = pendingAppPick();
    const pickState = appPickState(pick, pathname, Date.now());
    if (pickState === "wait") return;
    const picked = pickState === "use" && pick && appGroups.some((a) => a.key === pick.app) ? pick.app : null;
    if (pick) clearAppPick();
    const matches = menuRows.filter((r) =>
      r.is_active && r.href && (pathname === r.href || pathname.startsWith(r.href + "/")));
    let target: string | undefined;
    if (matches.length > 0) {
      const best = matches.sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0];
      // หน้าเดียวกันอาจมีเมนูหลายแถว (แต่ละแอปตั้งชื่อหมวดของตัวเอง เช่น "สั่งซื้อ" อยู่ทั้งแอปจัดซื้อและหมวด "เงินออก" ของแอปการเงิน)
      // → รวม app_keys ของทุกแถวที่ href เดียวกัน ไม่งั้นกดเมนูจากแอปการเงินแล้วเด้งไปแอปจัดซื้อ
      const keys = [...new Set(matches.filter((r) => r.href === best.href).flatMap((r) => r.app_keys ?? []))];
      target = pageApp(keys, best.href, activeApp, picked);
      if (target === activeApp) return;   // ถูกแล้ว → ไม่กระตุก
    } else if (picked) {
      target = picked;   // หน้าที่ไม่อยู่ในเมนู (เช่นหน้าแรกมี ?query) → เชื่อแท็บที่เพิ่งกด
    } else {
      // หา match จากตารางสำรอง (หน้าจริงที่ลิงก์ไม่ตรงเมนู)
      const fb = ROUTE_APP_FALLBACK
        .filter((f) => pathname === f.prefix || pathname.startsWith(f.prefix + "/"))
        .sort((a, b) => b.prefix.length - a.prefix.length)[0];
      if (!fb) return;                                     // หน้าไม่รู้จัก → คงค่าเดิม (ไม่สลับมั่ว)
      if (activeApp === fb.app) return;
      if (appGroups.some((a) => a.key === fb.app)) target = fb.app;
    }
    // ใช้ setActiveApp (จำไว้ใน lib/active-app ด้วย) — กัน "เด้งกลับแอปเดิม" ตอนเปลี่ยนหน้า
    // (เชลล์ mount ใหม่เมื่อข้ามโซนหน้า → อ่านแอปจาก lib/active-app; ถ้า effect แก้แล้วไม่จำ
    //  ค่าจะค้างที่แอปที่กดแท็บล่าสุด พอเข้าหน้าที่ใช้ได้หลายแอปเลยเด้งกลับ)
    if (target && target !== activeApp) setActiveApp(target);
  }, [pathname, menuRows, appGroups, activeApp]);

  // กลุ่มเมนูที่จะแสดง: จากทะเบียน (ถ้ามี) ไม่งั้น default — แล้วกรองตามสิทธิ์ + show_in_sidebar
  const navGroupsToShow = (() => {
    const fromRegistry = menuRows && menuRows.length > 0;
    let rows = fromRegistry ? menuRows!.filter((r) => r.is_active && r.show_in_sidebar && menuVisibleTo(r.audience, user)) : null;   // 👁 ใครเห็นเมนูไหน
    // กรองตามโมดูลใหญ่ (App) ที่เลือก — ถ้ามี App + เลือกอยู่
    if (rows && activeApp && appGroups.length > 0) {
      rows = rows.filter((r) => (r.app_keys ?? []).includes(activeApp));
      // ↕️ ซ่อนในแอปนี้ (⚙️ ตั้งค่าแอป → จัดเรียง/ซ่อนเมนู — lib/app-menu-layout) · เมนูย่อยของเมนูที่ซ่อนหายตาม
      const hid = new Set(rows.filter((r) => menuPlace(r, activeApp) === "hidden").map((r) => r.id));
      rows = rows.filter((r) => !hid.has(r.id) && !(r.parent_id && hid.has(r.parent_id)))
        // ใช้ชื่อหมวด/ป้าย/ลำดับที่แอปนี้กำหนดเอง (erp_menu_items.app_overrides) ถ้ามี
        .map((r) => {
          const ov = r.app_overrides?.[activeApp];
          return ov ? { ...r, section: ov.section ?? r.section, label: ov.label ?? r.label, sort_order: ov.sort ?? r.sort_order } : r;
        });
    }
    // ทะเบียนหมวด (ไอคอน/ลำดับ) ของแอปที่เปิดอยู่ → ใช้จัดลำดับ + แสดงไอคอนหัวหมวด
    const secMeta = new Map<string, SectionMeta>();
    if (activeApp) for (const s of sections) if (s.app_key === activeApp) secMeta.set(s.name, { icon: s.icon, iconUrl: s.icon_url, order: s.sort_order });
    // เมนู place "more" ในแอปนี้ → กลุ่มพับได้ท้ายสุด (ชื่อ = ชื่อปุ่ม "เพิ่มเติม" ของแอป เช่น "ตั้งค่า") — ตรงกับปุ่ม "เพิ่มเติม ▾" ของแอปเดี่ยว
    let moreRows: MenuRow[] = [];
    if (rows && activeApp && appGroups.length > 0) {
      const moreIds = new Set(rows.filter((r) => !r.parent_id && menuPlace(r, activeApp) === "more").map((r) => r.id));
      if (moreIds.size) {
        moreRows = rows.filter((r) => moreIds.has(r.id) || (r.parent_id && moreIds.has(r.parent_id)));
        rows = rows.filter((r) => !moreRows.includes(r));
      }
    }
    const groups: NavGroup[] = rows ? groupMenuRows(rows, secMeta) : DEFAULT_GROUPS;
    if (moreRows.length) {
      const moreLabel = moreLabelOf(appGroups.find((a) => a.key === activeApp));
      const flat = groupMenuRows(moreRows.map((r) => ({ ...r, section: moreLabel })), new Map()).flatMap((g) => g.items);
      groups.push({ label: moreLabel, items: flat, collapsible: true });
    }
    const okPerm = (p?: string | null) => !p || can(p as Parameters<typeof can>[0]);
    return groups
      .map((g) => ({
        label: g.label,
        collapsible: g.collapsible,
        icon: (g as { icon?: string | null }).icon ?? null,
        iconUrl: (g as { iconUrl?: string | null }).iconUrl ?? null,
        // กรองสิทธิ์: เมนูแม่กรองลูกด้วย (ลูกที่ไม่มีสิทธิ์ = ซ่อน) แล้วค่อยกรองตัวแม่/leaf เอง
        items: g.items
          .map((it) => it.children ? { ...it, children: it.children.filter((c) => okPerm(c.permission)) } : it)
          .filter((it) => okPerm(it.permission)),
      }))
      .filter((g) => g.items.length > 0);
  })();

  // เมนูของแอปปัจจุบัน (flatten) → ใช้ทำแถบล่างบนมือถือ/แท็บเล็ต (< xl) แทน side rail
  // แอปตั้งปุ่มเองได้ (app_overrides[app].bottom) · ไม่ตั้ง = 4 เมนูแรก
  const bottomItems = (() => {
    const flat = navGroupsToShow.flatMap((g) => g.items);
    if (!activeApp || !menuRows) return flat.slice(0, 4);
    const byId = new Map(menuRows.map((r) => [r.id, r]));
    return bottomBarItems(flat, (it) => (it.id ? byId.get(it.id)?.app_overrides?.[activeApp] : null));
  })();
  // เลขงานค้างข้างเมนู (เมนูที่ตั้ง app_overrides[app].counter — ตัวนับเดียวกับแอปพนักงาน /api/staff-apps/counters · แคช 60 วิ)
  // โหลดเมื่อเปลี่ยนแอป และอย่างน้อยทุก 2 นาทีตอนเปลี่ยนหน้า · ไม่มีเมนูไหนตั้งตัวนับ = ไม่ยิง
  const [menuBadges, setMenuBadges] = useState<{ app: string; at: number; counts: Record<string, number>; tones: Record<string, string> } | null>(null);
  const badgeApp = activeApp && menuRows?.some((r) => r.is_active && (r.app_keys ?? []).includes(activeApp) && r.app_overrides?.[activeApp]?.counter) ? activeApp : null;
  useEffect(() => {
    if (!badgeApp) return;
    if (menuBadges && menuBadges.app === badgeApp && Date.now() - menuBadges.at < 120_000) return;
    let alive = true;
    apiFetch(`/api/staff-apps/counters?app=${encodeURIComponent(badgeApp)}`).then((r) => r.json())
      .then((j: { counts?: Record<string, number>; tones?: Record<string, string> }) => { if (alive && j?.counts) setMenuBadges({ app: badgeApp, at: Date.now(), counts: j.counts, tones: j.tones ?? {} }); })
      .catch(() => { /* ไม่มีตัวเลข = ไม่โชว์ป้าย */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badgeApp, pathname]);
  const badgeOf = (id?: string): { n: number; tone: string } | null => {
    if (!id || !menuBadges || menuBadges.app !== activeApp) return null;
    const n = menuBadges.counts[id];
    return n && n > 0 ? { n, tone: menuBadges.tones[id] ?? "warning" } : null;
  };
  const badgeText = (n: number) => (n > 99 ? "99+" : String(n));
  // 🧭 คู่มือประจำหน้า + ทัวร์ครั้งแรก (erp_help_guides "page:<path>" — components/page-guide) · ไม่มีคู่มือ = ไม่โชว์อะไร
  const pageGuide = usePageGuide(pathname, !!user);
  // กลุ่มพับได้ (เมนู "more" ของแอป) — กางเมื่อกดหัวกลุ่ม หรือหน้าปัจจุบันอยู่ในกลุ่ม
  const [openMoreGroups, setOpenMoreGroups] = useState<Set<string>>(() => new Set());

  // วาดเมนู leaf (ลิงก์เดี่ยว) ใน sidebar — ใช้ทั้งเมนูปกติและลูกของเมนูแม่ (child = ย่อหน้าเข้า)
  const renderLeaf = (item: NavItem, child = false) => {
    const isActive = pathname === item.href;
    const isReady = readySections.includes(item.href);
    const isStandalone = STANDALONE_HREFS.has(item.href);
    return (
      <Link key={item.href} href={item.href}
        target={isStandalone ? "_blank" : undefined} rel={isStandalone ? "noopener" : undefined}
        title={!navExpanded ? item.labelTH : isStandalone ? "เปิดเป็นแอปแยกในแท็บใหม่" : undefined}
        className={`flex items-center gap-2.5 py-2 rounded-lg text-sm transition-colors ${navExpanded ? (child ? "px-2" : "px-2.5") : "px-0 justify-center"} ${
          isActive ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        }`}>
        <span className={`${child ? "text-sm" : "text-base"} leading-none relative`}><Icon value={item.icon} />
          {!navExpanded && isReady && !isActive && <span className="absolute -top-0.5 -right-1 w-1.5 h-1.5 bg-emerald-400 rounded-full" />}
          {!navExpanded && badgeOf(item.id) && <span className={`absolute -top-1 -right-1.5 w-2 h-2 rounded-full ${toneClass(badgeOf(item.id)!.tone, "dot")}`} aria-hidden />}
        </span>
        {navExpanded && <>
          <span className="flex-1 leading-tight">{item.labelTH}</span>
          {badgeOf(item.id) && <span className={`shrink-0 rounded-full border px-1.5 text-[10px] font-semibold tabular-nums leading-4 ${toneClass(badgeOf(item.id)!.tone, "chip")}`} title="งานค้าง">{badgeText(badgeOf(item.id)!.n)}</span>}
          {isStandalone && <span className="text-[11px] text-slate-400 flex-shrink-0" aria-hidden>↗</span>}
          {isReady && !isActive && <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full flex-shrink-0" />}
        </>}
      </Link>
    );
  };

  // ---- App access guard (เฟส 2) — กันเข้าตรง URL เข้า app ที่ไม่มีสิทธิ์ ----
  // หา "app ของหน้าที่เปิดอยู่" จาก pathname (เมนู → ROUTE_APP_FALLBACK)
  const currentAppKey: string | null = (() => {
    if (menuRows && menuRows.length > 0) {
      const matches = menuRows.filter((r) => r.is_active && r.href && (pathname === r.href || pathname.startsWith(r.href + "/")));
      if (matches.length > 0) {
        const best = matches.sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0];
        // หน้าที่อยู่หลายแอป (เช่น SKUs อยู่ทั้ง master+purchasing) → ยึดแอปที่เปิดอยู่ก่อน (กฎเดียวกับแถบแอป — pageApp)
        // (ไม่งั้น favicon/ชื่อแท็บ/ตัวกันสิทธิ์จะเดาเป็น app_key ตัวแรกเสมอ = เด้งเป็น Master Data)
        const allKeys = [...new Set(matches.filter((r) => r.href === best.href).flatMap((r) => r.app_keys ?? []))];
        const k = pageApp(allKeys, best.href, activeApp);
        if (k) return k;
      }
    }
    const fb = ROUTE_APP_FALLBACK
      .filter((f) => pathname === f.prefix || pathname.startsWith(f.prefix + "/"))
      .sort((a, b) => b.prefix.length - a.prefix.length)[0];
    return fb?.app ?? null;
  })();
  // บล็อกเฉพาะเมื่อ: login แล้ว + สิทธิ์ DB โหลดสำเร็จ (permsReady) + app นี้ล็อกด้วยสิทธิ์ + ไม่มีสิทธิ์
  // (permsReady = false → ไม่บล็อก กันพลาดตอนใช้ค่าสำรอง · ข้อมูลยังปลอดภัยที่ API guard)
  const blockedAppLabel: string | null = (() => {
    if (!user || !ready || !permsReady || !currentAppKey) return null;
    const ag = appGroups.find((a) => a.key === currentAppKey);
    if (!ag?.permission_key) return null;
    return can(ag.permission_key as Parameters<typeof can>[0]) ? null : ag.label;
  })();

  // ไอคอนแท็บ (favicon) + ชื่อแท็บ ตาม "แอปของหน้าปัจจุบัน" → เปิดหลายแท็บแยกออกได้
  useEffect(() => {
    if (typeof document === "undefined") return;
    const ag = currentAppKey ? appGroups.find((a) => a.key === currentAppKey) : null;
    document.title = ag ? `${ag.label} · ERP` : "ERP Platform";
    let href: string | null = null;
    if (ag?.icon_url) href = `/api/r2-image?key=${encodeURIComponent(ag.icon_url)}&w=64`;
    else if (ag?.icon) {
      // ไอคอนเส้นกลาง ("i:key#สี") วาดเป็นเส้น · อีโมจิเดิมวาดเป็นตัวอักษร · แบบอื่น (ไอคอนของฉัน) ข้าม
      const { value: v, color } = splitIconColor(ag.icon);
      const def = v.startsWith("i:") ? erpIconDef(v.slice(2)) : null;
      const svg = def
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color ?? "#334155"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${def.d.map((d) => `<path d="${d}"/>`).join("")}</svg>`
        : isLegacyIconValue(ag.icon) ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="34" font-size="52" text-anchor="middle" dominant-baseline="central">${ag.icon}</text></svg>` : null;
      if (svg) href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }
    if (!href) return;
    let link = document.querySelector<HTMLLinkElement>("link#dynamic-app-favicon");
    if (!link) { link = document.createElement("link"); link.id = "dynamic-app-favicon"; link.rel = "icon"; document.head.appendChild(link); }
    link.href = href;
  }, [currentAppKey, appGroups]);

  // ปิด mobile nav อัตโนมัติเมื่อเปลี่ยนหน้า
  useEffect(() => { setMobileNavOpen(false); }, [pathname]);

  // Global hotkeys
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const isInput = document.activeElement?.tagName === "INPUT"
        || document.activeElement?.tagName === "TEXTAREA"
        || (document.activeElement as HTMLElement)?.isContentEditable;
      const isCmdK = (e.metaKey || e.ctrlKey) && shortcutKey(e) === "k";

      if (isCmdK) {
        e.preventDefault();
        setSearchOpen(o => !o);
      } else if (shortcutKey(e) === "/" && !e.shiftKey && !isInput) {
        e.preventDefault();
        setSearchOpen(true);
      } else if ((shortcutKey(e) === "?" || (shortcutKey(e) === "/" && e.shiftKey)) && !isInput) {
        e.preventDefault();
        setHelpOpen(o => !o);
      } else if (e.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // ระหว่างเด้งไป /login (ยังไม่ login) — ไม่ต้องโชว์เชลล์
  if (ready && !user) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">กำลังไปหน้าเข้าสู่ระบบ…</div>;
  }

  // embed mode (เปิดในกรอบแอปเดี่ยว) — โชว์แค่เนื้อหา ไม่มี sidebar/แถบ App (เมนูมาจากเชลล์แอปเดี่ยวแทน)
  // ⚠️ ห้ามให้หน้าถูกสร้างใหม่ตอนสลับเป็น embed (รอบแรกวาดแบบเต็มเสมอ แล้วค่อยรู้ว่าอยู่ในกรอบ) — เดิมหน้าโหลดข้อมูล 2 รอบ
  //   → ทางจาก root ถึง children ต้องเป็นชนิด + key เดียวกับแบบเต็มข้างล่างทุกชั้น:
  //     div > main[shell-main] > div[shell-page] > ShellChromeControlContext > ShellPresentContext > children
  if (embed) {
    return (
      <div className="relative min-h-screen bg-slate-50" data-shell-root="" {...wideAttr}>
        <ThemeApplier key="shell-theme" appKey={activeApp} />
        <main key="shell-main" className="relative min-h-screen">
        <ThemeBanner key="shell-banner" appKey={activeApp} />
        <div key="shell-page" className="relative" data-tm-page="">
          {/* embed ไม่มีแถบล่าง/เมนูของเปลือกนี้ → ไม่ส่งตัวคุม (หน้าเว้นที่แถบของตัวเองเอง) */}
          <ShellChromeControlContext.Provider value={null}><ShellPresentContext.Provider value={true}>
            {blockedAppLabel
              ? <AccessDenied message={`คุณไม่มีสิทธิ์เข้าถึงแอป "${blockedAppLabel}" — ติดต่อผู้ดูแลระบบหากต้องการสิทธิ์`} />
              : children}
          </ShellPresentContext.Provider></ShellChromeControlContext.Provider>
        </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50" data-shell-root="">
      {/* Skip to content (a11y) */}
      <a href="#main-content" className="skip-to-content">ข้ามไปยังเนื้อหาหลัก</a>

      <PageGuideLayer state={pageGuide} bottomOffset={!focus && bottomItems.length > 0} />
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} scope={getSearchScope(activeApp)?.inShell ? activeApp ?? undefined : undefined} allowAll />
      <KeyboardShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <VoiceAssistant />

      {/* ปุ่มสลับเต็มจอ — โชว์เฉพาะหน้าที่เปิดเต็มจอได้ (เช่น บอร์ดจ่ายงาน) */}
      {onFocusRoute && (
        <button onClick={() => setFocus((f) => !f)} title={focus ? "แสดงเมนู (ออกจากเต็มจอ)" : "ซ่อนเมนู (เต็มจอ)"}
          className="fixed bottom-4 left-4 z-[60] h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-200 shadow-md hover:bg-slate-50 text-sm text-slate-600">
          {focus ? "☰ เมนู" : "⛶ เต็มจอ"}
        </button>
      )}

      <ChromeHostMark />
      {/* ธีมกลาง: ทาธีมของแอปที่เปิดอยู่ (lib/erp-theme-assign · เฟส 3) */}
      <ThemeApplier key="shell-theme" appKey={activeApp} />
      {/* Mobile topbar — มีของจากหน้า (usePageChrome) = แถบแบบแอป: ☰ · ชื่อหน้า/ค้นหา/ปุ่มของหน้า · ผู้ใช้ */}
      <header data-shell-topbar className="xl:hidden fixed top-0 left-0 right-0 z-30 bg-white border-b border-slate-200 h-12 flex items-center justify-between gap-1 px-3">
        <button onClick={() => setMobileNavOpen(true)} aria-label="เปิดเมนู"
          className="p-2 -ml-1 rounded hover:bg-slate-100">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        {/* ปุ่มกลับแดชบอร์ด — หน้าที่อยู่ในแถบเมนูลัดของคนนี้ (ของกลาง components/shortcut-bar/back-link) */}
        <ShortcutBackLink variant="icon" />
        {hasPageChrome ? (
          <PageChromeBar variant="shell" onGlobalSearch={() => setSearchOpen(true)} className="flex-1 min-w-0" />
        ) : (<>
          <Link href="/" className="flex items-center gap-1.5">
            <Logo size={22} />
            <span className="text-sm font-bold text-slate-900">{BRAND.name}</span>
          </Link>
          <button onClick={() => setSearchOpen(true)} aria-label="ค้นหา" className="p-2 -mr-1 ml-auto rounded hover:bg-slate-100">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
            </svg>
          </button>
        </>)}
        {/* ปุ่มผู้ใช้ — ในเมนูมี "มุมมองหน้านี้" ถ้าหน้าลงทะเบียนไว้ */}
        <AccountMenu compact />
      </header>

      {/* Backdrop (mobile only when nav open) */}
      {mobileNavOpen && (
        <div onClick={() => setMobileNavOpen(false)}
          className="xl:hidden fixed inset-0 z-40 bg-slate-900/40"
          aria-hidden="true" />
      )}

      {/* Sidebar */}
      <aside data-shell-chrome=""
        onMouseEnter={() => navFolded && setNavHover(true)}
        onMouseLeave={() => setNavHover(false)}
        className={`
        ${focus ? "!hidden" : ""}
        bg-white border-r border-slate-200 flex flex-col
        w-64 ${navExpanded ? "xl:w-56" : "xl:w-16"} flex-shrink-0
        fixed xl:sticky top-0 h-screen z-50 xl:z-auto
        overflow-y-auto overflow-x-hidden
        transition-[width,transform] duration-200 ease-out
        ${mobileNavOpen ? "translate-x-0" : "-translate-x-full xl:translate-x-0"}
      `} aria-label="เมนูหลัก">
        <div data-shell-sidehead="" className="p-4 border-b border-slate-100 flex items-center gap-2">
          <Link href="/" className="flex items-center gap-2.5 text-slate-600 hover:text-slate-900 transition-colors group min-w-0 flex-1">
            <Logo size={28} className="flex-shrink-0 group-hover:scale-105 transition-transform" />
            {navExpanded && <div className="leading-tight min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">{BRAND.name}</div>
              <div className="text-[10px] text-slate-400">Playground</div>
            </div>}
          </Link>
          {/* ปุ่มพับ/กาง (desktop) */}
          {navExpanded && <button onClick={toggleNavCollapsed} title={navCollapsed ? "ปักหมุดให้กางค้าง" : "พับเมนู"}
            className="hidden md:flex w-6 h-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0">{navCollapsed ? "»" : "«"}</button>}
        </div>

        {/* Global search + Help buttons */}
        <div className="px-3 pt-3 space-y-1.5">
          {/* มือถือ/แท็บเล็ต: เลือกแอป (ตารางแอปตัวเดียวกับแถบบนจอคอม) */}
          {!focus && appGroups.length > 0 && menuRows && menuRows.length > 0 && (
            <div className="xl:hidden"><AppGridButton {...appBarProps} variant="row" /></div>
          )}
          <button onClick={() => setSearchOpen(true)} title="ค้นหา (⌘K)"
            className={`w-full flex items-center gap-2 h-8 text-xs text-slate-500 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors ${navExpanded ? "px-2.5" : "justify-center px-0"}`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
            </svg>
            {navExpanded && <><span className="flex-1 text-left">ค้นหา...</span>
            <kbd className="text-[9px] font-mono bg-white border border-slate-200 px-1 rounded text-slate-400">⌘K</kbd></>}
          </button>
          {pageGuide.row && <button onClick={() => void pageGuide.open()} title="หน้านี้ใช้ยังไง"
            className={`w-full flex items-center gap-2 h-8 text-xs text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 rounded-lg transition-colors ${navExpanded ? "px-2.5" : "justify-center px-0"}`}>
            <span aria-hidden>🧭</span>{navExpanded && <span className="flex-1 text-left">หน้านี้ใช้ยังไง</span>}
          </button>}
          {navExpanded && <button onClick={() => setHelpOpen(true)}
            className="w-full flex items-center gap-2 h-7 px-2.5 text-[11px] text-slate-500 hover:bg-slate-50 rounded-lg transition-colors">
            <span>⌨️</span>
            <span className="flex-1 text-left">Keyboard Shortcuts</span>
            <kbd className="text-[9px] font-mono bg-slate-100 border border-slate-200 px-1 rounded text-slate-400">?</kbd>
          </button>}
        </div>

        <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
          {navGroupsToShow.map((group) => {
            const groupKey = `${activeApp ?? ""}:${group.label}`;
            const inGroup = group.items.some((it) => pathname === it.href || (it.children ?? []).some((c) => pathname === c.href));
            const folded = !!group.collapsible && navExpanded && !openMoreGroups.has(groupKey) && !inGroup;
            return (
            <div key={group.label}>
              {navExpanded && group.collapsible
                ? <button type="button" onClick={() => setOpenMoreGroups((s) => { const n = new Set(s); if (n.has(groupKey)) n.delete(groupKey); else n.add(groupKey); return n; })}
                    aria-expanded={!folded} className="w-full px-2 mb-1 flex items-center gap-1.5 text-left hover:text-slate-600">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex-1">{group.label} <span className="font-normal normal-case">({group.items.length})</span></span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`flex-shrink-0 text-slate-400 transition-transform ${folded ? "" : "rotate-180"}`}><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                : navExpanded
                ? <div className="px-2 mb-1 flex items-center gap-1.5">
                    {group.iconUrl
                      ? (isLottieKey(group.iconUrl)
                        ? <AnimatedIcon src={group.iconUrl} size={14} play="hover" className="shrink-0" />
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src={`/api/r2-image?key=${encodeURIComponent(group.iconUrl)}`} alt="" className="w-3.5 h-3.5 rounded object-contain shrink-0" />)
                      : group.icon ? <span className="text-xs leading-none shrink-0"><Icon value={group.icon} /></span> : null}
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{group.label}</span>
                  </div>
                : <div className="mx-2 mb-1 border-t border-slate-100" />}
              {!folded && <div className="space-y-0.5">
                {group.items.map((item) => {
                  const kids = item.children ?? [];
                  if (kids.length === 0) return renderLeaf(item);                       // leaf ปกติ
                  if (!navExpanded)                                                      // พับ → คลี่แม่+ลูกเป็นไอคอนเรียง
                    return <div key={item.id ?? item.href} className="space-y-0.5">{renderLeaf(item)}{kids.map((c) => renderLeaf(c))}</div>;
                  // เมนูแม่ (กางได้) — เปิดเมื่อกดค้าง หรือหน้าปัจจุบันเป็นลูก
                  const open = openNav.has(item.id ?? item.href) || kids.some((c) => pathname === c.href);
                  const parentActive = pathname === item.href;
                  return (
                    <div key={item.id ?? item.href}>
                      <button onClick={() => toggleNav(item.id ?? item.href)}
                        className={`w-full flex items-center gap-2.5 py-2 px-2.5 rounded-lg text-sm transition-colors ${parentActive ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
                        <span className="text-base leading-none"><Icon value={item.icon} /></span>
                        <span className="flex-1 leading-tight text-left">{item.labelTH}</span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`flex-shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
                      </button>
                      {open && <div className="ml-4 pl-2 mt-0.5 border-l border-slate-200 space-y-0.5">{kids.map((c) => renderLeaf(c, true))}</div>}
                    </div>
                  );
                })}
              </div>}
            </div>
            );
          })}

          {/* (เดิม) หมวด "⚙ ตั้งค่า" อัตโนมัติถูกเอาออกแล้ว — ให้เพิ่มเมนูตั้งค่าเองที่ /admin/menu */}
        </nav>

        {/* "ดูหน้านี้แบบมือถือ/แท็บเล็ต" ย้ายไปเมนูโปรไฟล์แล้ว (AccountMenu · เจ้าของสั่ง 2026-11-16) */}
        <UserSwitcher collapsed={!navExpanded} />
      </aside>

      {/* Content */}
      {/* หมายเหตุ: ห้ามใส่ overflow-y-auto ที่ main — root เป็น min-h-screen (เลื่อนที่ body)
          overflow บน main จะกลายเป็น scrollport ปลอมที่ไม่เคยเลื่อน ทำให้ sticky ทุกตัวข้างในตาย */}
      <main key="shell-main" id="main-content" className="relative flex-1 min-w-0 pt-12 xl:pt-0 pb-16 xl:pb-0 flex flex-col" tabIndex={-1}>
        {/* ธีมกลาง: แถบตกแต่งบนสุดของทุกหน้า (เนื้อหาลอยทับ · เฟส 4) */}
        <ThemeBanner key="shell-banner" appKey={activeApp} />
        {/* โมดูลใหญ่ (App) tabs — ข้างบนสุด (โชว์เมื่อมีทะเบียนเมนูแล้ว · ซ่อนตอน focus mode) */}
        {!focus && appGroups.length > 0 && menuRows && menuRows.length > 0 && (
          <div data-shell-topbar className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-200 px-2 hidden xl:flex items-center">
            {/* แถบแอป (ของกลาง components/app-bar · กฎ lib/app-bar) — ปักหมุดต่อคน · เลื่อนได้ไม่มีแถบเลื่อน · ปุ่มตารางแอป Alt+A */}
            <ShortcutBackLink variant="bar" />
            <AppBar {...appBarProps} />
          </div>
        )}
        <div key="shell-page" className="relative flex-1" data-tm-page="" {...wideAttr}>
          <ShellChromeControlContext.Provider value={chromeControl}><ShellPresentContext.Provider value={true}>
            {blockedAppLabel
              ? <AccessDenied message={`คุณไม่มีสิทธิ์เข้าถึงแอป "${blockedAppLabel}" — ติดต่อผู้ดูแลระบบหากต้องการสิทธิ์`} />
              : children}
          </ShellPresentContext.Provider></ShellChromeControlContext.Provider>
        </div>
      </main>

      {/* แถบเมนูล่าง (< xl: มือถือ/แท็บเล็ต) — เมนูของแอปปัจจุบันเป็นแท็บล่าง แทน side rail (เลือกหน้าได้ง่าย) */}
      {!focus && bottomItems.length > 0 && (
        <nav data-shell-chrome="" className={`${phoneBarClaims > 0 ? "max-md:hidden " : ""}xl:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 flex`} style={{ paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="เมนูล่าง">
          {bottomItems.map((it) => {
            const on = pathname === it.href || pathname.startsWith(it.href + "/");
            return (
              <Link key={it.href} href={it.href} className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 ${on ? "text-blue-600" : "text-slate-500"}`}>
                <span className="relative text-lg leading-none"><Icon value={it.icon} />
                  {badgeOf(it.id) && <span className={`absolute -right-3 -top-1.5 min-w-[16px] rounded-full border px-1 text-center text-[9px] font-semibold tabular-nums leading-[14px] ${toneClass(badgeOf(it.id)!.tone, "chip")}`}>{badgeText(badgeOf(it.id)!.n)}</span>}
                </span>
                <span className="text-[10px] truncate max-w-full px-1">{it.labelTH}</span>
              </Link>
            );
          })}
          <button onClick={() => setMobileNavOpen(true)} className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 text-slate-500" aria-label="เมนูทั้งหมด">
            <span className="text-lg leading-none">☰</span>
            <span className="text-[10px]">เพิ่มเติม</span>
          </button>
        </nav>
      )}
    </div>
  );
}

// ---- User box (Supabase Auth) ----

function UserSwitcher({ collapsed }: { collapsed?: boolean }) {
  const { user, ready } = useAuth();

  if (!ready) {
    return <div className="p-3 border-t border-slate-100"><div className="h-9 bg-slate-100 rounded-lg animate-pulse" /></div>;
  }

  if (!user) {
    return (
      <div className="p-3 border-t border-slate-100">
        <div className="text-xs text-slate-400 text-center mb-2">ยังไม่ได้เข้าสู่ระบบ</div>
        <Link href="/login" className="block w-full text-center h-8 leading-8 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
          เข้าสู่ระบบ
        </Link>
      </div>
    );
  }

  // เมนูโปรไฟล์ = ของกลาง AccountMenu ตัวเดียวกับแถบบน (เจ้าของสั่งรวม 2026-11-14) · sync={false}: สีธีมซิงก์ที่ AccountMenu แถบบนมือถืออยู่แล้ว
  return (
    <div className="p-3 border-t border-slate-100">
      <LangSync />
      <SeasonPhotoSync />
      <div className="flex items-center gap-1">
        <AccountMenu placement="sidebar" collapsed={collapsed} sync={false} />
        {!collapsed && <NotificationBell />}
      </div>
    </div>
  );
}

/** บอกของกลาง page-chrome ว่าเชลล์รับวาดแถบบนให้แล้ว (จอ < xl) — หน้าจะซ่อนแถบของตัวเองที่จอเล็ก */
function ChromeHostMark() {
  useChromeHost(true);
  return null;
}
