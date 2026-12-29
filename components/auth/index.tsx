"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { clearProfileCache, readProfileCache, shouldReloadProfile, writeProfileCache, writeProfilePerms, type CachedProfile } from "@/lib/auth-profile-cache";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import dynamic from "next/dynamic";
import { extractPermissionKey } from "@/lib/permission-request";

// ปุ่มขอสิทธิ์ (ของกลาง components/permission-request) — โหลดตอนใช้ · กันวนกัน import (ตัวนั้นใช้ useAuthOptional จากไฟล์นี้)
const RequestPermissionButton = dynamic(() => import("@/components/permission-request").then((m) => m.RequestPermissionButton), { ssr: false });

// ============================================================
// Auth — Supabase Auth จริง (email/password)
// role/permission อ่านจาก user_profiles
// ============================================================

export type Permission =
  | "products.view" | "products.create" | "products.edit" | "products.delete"
  | "products.cost.view" | "products.images.delete"   // ลบรูปแกลเลอรี Parent/SKU — lib/attachment-delete-perm
  | "pr.view" | "pr.create" | "pr.edit" | "pr.submit" | "pr.approve" | "pr.reject" | "pr.cancel"
  | "suppliers.view" | "suppliers.create" | "suppliers.edit"
  | "fields.view" | "admin.field_registry.edit" | "admin.field_registry.bulk_edit"
  | "admin.schema.view" | "admin.schema.create_table" | "admin.schema.add_field" | "admin.schema.delete_field"
  | "admin.module_layout.edit"
  | "numbering.view" | "admin.numbering"
  | "approval.view" | "admin.approval_rules"
  | "notifications.view"
  | "goals.view" | "goals.edit"
  | "assets.view" | "assets.upload" | "assets.edit" | "assets.delete" | "assets.manage"
  | "nesting.view" | "nesting.run" | "nesting.delete"
  | "ai.caption"
  | "saved_views.share" | "admin.saved_views"
  | "workflow.view" | "admin.workflow"
  | "reports.view" | "admin.reports"
  | "plugins.view" | "admin.plugins"
  | "table_layouts.view" | "admin.table_layouts"
  | "customers.view" | "customers.create" | "customers.edit"
  | "employees.view" | "employees.create" | "employees.edit" | "payroll.calculate"
  | "warehouses.view" | "warehouses.create" | "warehouses.edit"
  | "departments.view" | "departments.create" | "departments.edit"
  | "units.view" | "units.create"
  | "taxes.view" | "taxes.create"
  | "validation.view" | "admin.validation"
  | "roles.view" | "admin.roles"
  | "comments.view" | "comments.create" | "comments.edit"
  | "notification_rules.view" | "admin.notification_rules"
  | "admin.email_reports"
  | "tv.manage"   // ทีวีโรงงาน: จัดจอ · ลิงก์ทีวี · ค่าตั้ง (/admin/tv)
  | "admin.paid_services"   // ศูนย์ AI / API ที่เสียเงิน (/admin/paid-services · lib/paid-services)
  | "so.view" | "so.price.view" | "so.create" | "so.edit" | "so.confirm" | "so.ship" | "so.complete" | "so.cancel" | "so.delete"
  | "qt.view" | "qt.create" | "qt.edit" | "qt.send" | "qt.accept" | "qt.reject" | "qt.cancel" | "qt.edit_sent" | "sales.unlock_printed"
  | "cn.view" | "cn.create" | "cn.cancel"
  | "dealers.manage" | "pos.sell"   // ตัวแทนจำหน่าย /sales/dealers · POS /sales/pos (docs/dealer-portal-pos.md)
  | "stock.view" | "stock.create" | "stock.adjust" | "stock.layout_edit"   // layout_edit = จัดผังคลัง 3D (แค่หัวหน้า)
  | "stock.count.approve_new" | "products.options.manage"   // อนุมัติสินค้าใหม่จากหน้านับ · จัดการตัวเลือก แท็ก/ประเภท/สี/หน่วย (DB migration 202701110400)
  | "po.view" | "po.create" | "po.edit" | "po.confirm" | "po.receive" | "po.complete" | "po.cancel" | "po.receive_backfill" | "pv.edit_confirmed"
  | "attachments.view" | "attachments.upload" | "attachments.delete"
  | "files.upload" | "files.delete"
  | "accounting.view" | "accounting.manage" | "accounting.post"
  | "subscriptions.view" | "subscriptions.edit"
  | "books.view" | "books.edit"
  | "loan_contracts.view" | "loan_contracts.create" | "loan_contracts.edit" | "loan_contracts.delete" | "loan_contracts.export" | "loan_contracts.restructure"
  | "loan_drawdowns.view" | "loan_drawdowns.create" | "loan_drawdowns.edit" | "loan_drawdowns.delete"
  | "loan_schedules.view" | "loan_schedules.create" | "loan_schedules.edit" | "loan_schedules.delete"
  | "loan_installments.view"
  | "loan_payments.view" | "loan_payments.create" | "loan_payments.edit" | "loan_payments.delete"
  | "od_facilities.view" | "od_facilities.create" | "od_facilities.edit" | "od_facilities.delete"
  | "od_statements.import" | "od_transactions.view" | "od_daily.view"
  | "od_interest.view" | "od_interest.reconcile"
  | "cashflow.view" | "cashflow.manage"
  | "flow_map.finance.view"   // แท็บผังการเงินในแผนผังการทำงาน (/master/flow-map) — lib/flow-map FLOW_FINANCE_PERM
  | "ai_office.view" | "ai_office.edit"   // ออฟฟิศทีม AI (/master/ai-office) ดู / ตกแต่งฉาก — lib/ai-office
  | "receipts.view" | "receipts.create" | "receipts.edit" | "receipts.cancel"
  | "belt_builder.view" | "belt_builder.edit"
  | "configurator.view" | "configurator.edit"
  | "design_library.view" | "design_library.edit" | "design_library.manage"
  | "block_print.view" | "block_print.edit"   // 🧱 บล็อกพิมพ์ (/master/block-print)
  | "embroidery.view" | "embroidery.edit"   // 🧵 ไฟล์ปัก (/master/embroidery)
  | "fabric_lay.view" | "fabric_lay.edit"   // ✂️ วางแบบบนผ้าลาย (/master/fabric-lay)
  | "cats.view" | "cats.edit"   // 🐾 ทะเบียนแมว (/misc/cats · แอปงานอื่นๆ)
  | "stuff.use"   // 📦 ของของฉัน (/misc/stuff · แอปงานอื่นๆ · ของส่วนตัว เห็นแค่ของตัวเอง)
  | "studio.view" | "studio.edit" | "studio.approve" | "studio.manage"   // 🎨 Creative Studio (/tasks/studio · แอปจัดการงาน)
  | "learn.view" | "learn.manage"   // 🎓 ศูนย์เรียนรู้ (/misc/learn · แอปงานอื่นๆ)
  | "shop_planner.view" | "shop_planner.edit"   // 🛋️ จัดร้าน ผัง 2D/3D (/misc/shop-planner · แอปงานอื่นๆ)
  | "box_studio.view" | "box_studio.edit"   // 📦 ออกแบบบล็อกตัดกล่อง (/misc/box-studio · แอปงานอื่นๆ)
  | "box_studio.cost_view" | "box_studio.cost_edit"   // 💰 ต้นทุน/ตารางราคากล่อง (Box Studio รอบ 4 · ข้อมูลอ่อนไหว)
  | "box_studio.settings"   // 📦 ตารางวัสดุกล่อง (Box Studio รอบ 1 คลังแบบ · แอดมิน)
  | "furniture_studio.view" | "furniture_studio.edit"   // 🪑 ออกแบบเฟอร์นิเจอร์ 3D (/misc/furniture-studio · แอปงานอื่นๆ)
  | "avatar3d.real"   // 👩 โหมด 3D สมจริงในหน้าแต่งตัวละคร — เปิดเป็นรายคน (เซิร์ฟเวอร์เช็กแถว grant ซ้ำ · lib/avatar3d-real)
  | "characters3d.view" | "characters3d.edit"   // 🧍 ตัวละคร 3D (/misc/characters · แอปงานอื่นๆ · แอดมินก่อน)
  | "mascot.view" | "mascot.edit"   // 🎀 ทำตัวละครขยับได้ (/tasks/mascot-studio · แอปจัดการงาน)
  | "network_map.view" | "network_map.edit"     // 🌐 ผังอินเทอร์เน็ต (/misc/network-map · แอปงานอื่นๆ)
  | "models3d.view" | "models3d.upload" | "models3d.manage"   // คลังโมเดล 3D กลาง (คลังไฟล์กลาง → โมเดล 3D · 2026-12-11)
  | "short_links.create" | "short_links.manage"   // ลิงก์สั้น louismontini.co.th/go/ (lib/short-links)
  | "tasks.view" | "tasks.create" | "tasks.edit" | "tasks.delete"   // แอปจัดการงาน (แผนงานทีม / Creative) — สิทธิ์จริงอ่านจาก DB
  // ↓ คืนจาก commit 6895c54d (ไฟล์นี้เคยถูกทับด้วยฉบับเก่า 2026-07-01) — ใช้จริงในหลายหน้า · สิทธิ์จริงอ่านจาก DB (erp_my_permissions)
  | "products.platforms.view" | "products.platforms.edit" | "products.platforms.publish" | "products.platforms.delete" | "products.platforms.manage_accounts" | "platform_orders.view" | "platform_orders.manage"
  | "sku_sets.edit"   // ชุดสินค้า Bundle: สร้าง/แก้/ลบ (/master/sku-sets · migration 202702252100)
  | "gift_rules.view" | "gift_rules.manage"   // ของแถมตามยอด (/master/gift-rules · migration 202702141300)
  | "packing.pack" | "packing.view_video" | "packing.dashboard" | "packing.manage"   // สถานีแพ็คสินค้า (/packing) — สิทธิ์จริงอ่านจาก DB (migration 202612190300)
  | "order_ops.view" | "order_ops.edit" | "order_ops.delete" | "order_ops.manage"   // คำสั่งพิเศษ / ซ่อม-คืน (/order-ops · migration 202612250300)
  | "work_board.dispatch" | "production.piecework" | "qc.view" | "qc.receive" | "qc.move" | "qc.ship"
  | "work_board.catch_up" | "work_board.catch_up_direct" | "work_board.catch_up_approve"
  | "qc.defect" | "qc.repair" | "app.tasks" | "app.master" | "app.purchasing" | "app.inventory"
  | "app.production" | "app.sales" | "app.china_pay" | "app.payroll" | "app.settings" | "app.design"
  | "app.misc" | "offers.view" | "offers.edit" | "report.create" | "report.manage" | "task_template.view"
  | "pattern.view" | "pattern.create" | "pattern.work" | "pattern.manage"
  | "design.basic_only"   // แดชบอร์ดงานออกแบบ: บังคับโหมดง่าย (lib/design-basic-mode · migration 202702141700)
  | "vector.view" | "vector.edit" | "vector.export" | "vector.manage"   // Vector Editor (docs/vector-editor/HANDOFF.md)
  | "task_template.create" | "task_template.edit" | "task_template.delete" | "task_subtask.approve" | "task_subtask.revise" | "task_subtask.cancel"
  | "product_media.sync" | "sku_description.sync"
  | "admin.users" | "admin.audit_log"
  // 💬 ห้องแชทรวม /chat (lib/chat · docs/chat-inbox.md) — สิทธิ์จริงอ่านจาก DB
  | "chat.view" | "chat.reply" | "chat.assign" | "chat.settings"
  // 📥 ไฟล์จากลูกค้า (คลังไฟล์ · lib/customer-files · migration 202701070300)
  | "customer_files.view" | "customer_files.manage"
  // ⭐ หน้ารีวิวสินค้า /order-ops/reviews (lib/review-center · docs/review-center.md)
  | "reviews.view" | "reviews.reply" | "reviews.settings"
  // 🎨 ธีมกลาง ERP (/admin/themes · lib/erp-theme-config · docs/erp-theme.md)
  | "theme.view" | "theme.edit" | "theme.publish" | "theme.assign"
  // 🔐 สิทธิ์เว็บไซต์ (lib/website-access): website.access / website.<กลุ่ม>.view|edit / website.shop.<slug>
  | `website.${string}`;

export type Role = "admin" | "manager" | "staff" | "viewer";

// role → permissions (ตรงกับ backend erp_can — แก้แล้วต้อง sync ทั้ง 2 ที่)
const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: [
    "products.view", "products.create", "products.edit", "products.delete", "products.cost.view", "products.images.delete",
    "pr.view", "pr.create", "pr.edit", "pr.submit", "pr.approve", "pr.reject", "pr.cancel",
    "suppliers.view", "suppliers.create", "suppliers.edit",
    "fields.view", "admin.field_registry.edit", "admin.field_registry.bulk_edit",
    "admin.schema.view", "admin.schema.create_table", "admin.schema.add_field", "admin.schema.delete_field",
    "admin.module_layout.edit",
    "numbering.view", "admin.numbering",
    "approval.view", "admin.approval_rules",
    "notifications.view", "saved_views.share", "admin.saved_views",
    "goals.view", "goals.edit",
    "workflow.view", "admin.workflow",
    "reports.view", "admin.reports",
    "plugins.view", "admin.plugins",
    "table_layouts.view", "admin.table_layouts",
    "customers.view", "customers.create", "customers.edit",
    "employees.view", "employees.create", "employees.edit", "payroll.calculate",
    "warehouses.view", "warehouses.create", "warehouses.edit",
    "departments.view", "departments.create", "departments.edit",
    "units.view", "units.create",
    "taxes.view", "taxes.create",
    "validation.view", "admin.validation",
    "roles.view", "admin.roles",
    "comments.view", "comments.create", "comments.edit",
    "notification_rules.view", "admin.notification_rules", "admin.email_reports", "tv.manage",
    "so.view", "so.price.view", "so.create", "so.edit", "so.confirm", "so.ship", "so.complete", "so.cancel", "so.delete",
    "qt.view", "qt.create", "qt.edit", "qt.send", "qt.accept", "qt.reject", "qt.cancel", "qt.edit_sent", "sales.unlock_printed",   // ปลดล็อกใบที่พิมพ์แล้ว (migration 202701240100)
    "cn.view", "cn.create", "cn.cancel",
    "stock.view", "stock.create", "stock.adjust", "stock.layout_edit",
    "stock.count.approve_new", "products.options.manage",   // ตรงกับ DB migration 202701110400
    "po.view", "po.create", "po.edit", "po.confirm", "po.receive", "po.complete", "po.cancel", "po.receive_backfill", "pv.edit_confirmed",
    "attachments.view", "attachments.upload", "attachments.delete",
    "files.upload", "files.delete",
    "accounting.view", "accounting.manage", "accounting.post",
    "subscriptions.view", "subscriptions.edit",
    "books.view", "books.edit",
    "admin.users", "admin.audit_log",
    // คืนจาก 6895c54d
    "products.platforms.view", "products.platforms.edit", "products.platforms.publish", "products.platforms.delete", "products.platforms.manage_accounts", "platform_orders.view", "platform_orders.manage", "work_board.dispatch", "production.piecework", "qc.view", "qc.receive", "qc.move", "qc.ship", "qc.defect", "qc.repair", "task_template.view", "task_template.create", "task_template.edit", "task_template.delete", "task_subtask.approve", "task_subtask.revise", "task_subtask.cancel", "product_media.sync", "sku_description.sync",
  ],
  manager: [
    "chat.view", "chat.reply", "chat.assign", "chat.settings",   // ห้องแชทรวม (ตรงกับ DB migration 202612180200)
    "customer_files.view", "customer_files.manage",   // ไฟล์จากลูกค้า (ตรงกับ DB migration 202701070300)
    "reviews.view", "reviews.reply", "reviews.settings",   // หน้ารีวิวสินค้า (ตรงกับ DB migration 202612311000)
    "products.view", "products.create", "products.edit", "products.cost.view", "products.images.delete",
    "pr.view", "pr.create", "pr.edit", "pr.submit", "pr.approve", "pr.reject", "pr.cancel",
    "suppliers.view", "suppliers.create", "suppliers.edit",
    "fields.view", "numbering.view", "approval.view", "notifications.view", "saved_views.share",
    "goals.view", "goals.edit",
    "workflow.view", "reports.view", "plugins.view", "table_layouts.view",
    "customers.view", "customers.create", "customers.edit",
    "employees.view", "employees.create", "employees.edit",
    "warehouses.view", "warehouses.create", "warehouses.edit",
    "departments.view", "departments.create", "departments.edit",
    "units.view", "units.create", "taxes.view", "taxes.create",
    "attachments.view", "attachments.upload", "attachments.delete",
    "accounting.view", "accounting.manage", "accounting.post",
    "admin.audit_log", "po.receive_backfill", "pv.edit_confirmed",
    "stock.layout_edit",   // จัดผังคลัง 3D (ตรงกับ DB migration 202612311420)
    "stock.count.approve_new", "products.options.manage",   // อนุมัติสินค้าใหม่จากหน้านับ · จัดการตัวเลือก (ตรงกับ DB migration 202701110400)
    // คืนจาก 6895c54d
    "products.platforms.view", "products.platforms.edit", "products.platforms.publish", "products.platforms.manage_accounts", "platform_orders.view", "platform_orders.manage", "work_board.dispatch", "production.piecework", "qc.view", "qc.receive", "qc.move", "qc.ship", "qc.defect", "qc.repair", "task_template.view", "task_template.create", "task_template.edit", "task_template.delete", "task_subtask.approve", "task_subtask.revise", "task_subtask.cancel", "product_media.sync", "sku_description.sync",
  ],
  staff: [
    "products.view", "products.create", "products.edit", "products.images.delete",
    "pr.view", "pr.create", "pr.edit", "pr.submit", "pr.cancel",
    "suppliers.view", "suppliers.create",
    "fields.view", "numbering.view", "approval.view", "notifications.view", "workflow.view", "reports.view", "plugins.view", "table_layouts.view",
    "goals.view", "goals.edit",
    "customers.view", "customers.create", "employees.view", "employees.create",
    "warehouses.view", "departments.view", "units.view", "taxes.view", "validation.view", "roles.view",
    "comments.view", "comments.create", "comments.edit",
    "notification_rules.view",
    "so.view", "so.create", "so.edit", "so.confirm", "so.ship", "so.cancel", "so.delete",
    "qt.view", "qt.create", "qt.edit", "qt.send", "qt.accept", "qt.reject", "qt.cancel",
    "cn.view", "cn.create", "cn.cancel",
    "stock.view", "stock.create",
    "po.view", "po.create", "po.edit", "po.receive", "po.cancel",
    "attachments.view", "attachments.upload",
    // คืนจาก 6895c54d
    "products.platforms.view", "products.platforms.edit", "platform_orders.view", "platform_orders.manage", "qc.view", "qc.receive", "qc.move", "qc.ship", "qc.defect", "qc.repair", "task_template.view",
  ],
  viewer: ["goals.view", "products.view", "pr.view", "suppliers.view", "fields.view", "numbering.view", "approval.view", "notifications.view", "workflow.view", "reports.view", "plugins.view", "table_layouts.view",
    "customers.view", "employees.view", "warehouses.view", "departments.view", "units.view", "taxes.view", "validation.view", "roles.view",
    "comments.view", "notification_rules.view",
    "so.view", "qt.view", "cn.view", "stock.view", "po.view",
    "attachments.view",
    // คืนจาก 6895c54d
    "qc.view",
  ],
};

const ROLE_LABELS: Record<Role, string> = {
  get admin() { return tr("ผู้ดูแลระบบ", "Admin"); }, get manager() { return tr("ผู้จัดการ", "Manager"); },
  get staff() { return tr("พนักงาน", "Staff"); }, get viewer() { return tr("ผู้ชม (ดูอย่างเดียว)", "Viewer (read-only)"); },
};
const ROLE_COLORS: Record<Role, string> = {
  admin:   "bg-purple-100 text-purple-700 border-purple-200",
  manager: "bg-blue-100 text-blue-700 border-blue-200",
  staff:   "bg-emerald-100 text-emerald-700 border-emerald-200",
  viewer:  "bg-slate-100 text-slate-600 border-slate-200",
};
export function roleLabel(role: string) { return ROLE_LABELS[role as Role] ?? role; }
export function roleColor(role: string) { return ROLE_COLORS[role as Role] ?? ROLE_COLORS.viewer; }

// user ที่ login (name = display_name เพื่อ compat กับโค้ดเดิม)
export type AuthUser = {
  id:    string;
  email: string;
  name:  string;
  role:  Role;
  avatar: string | null;
};

type AuthState = {
  user: AuthUser | null;
  ready: boolean;
  permsReady: boolean;   // สิทธิ์จริงจาก DB โหลดเสร็จหรือยัง (app-lock บล็อกเฉพาะเมื่อ true)
  loginError: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  loginWithMagicLink: (email: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  /** ส่งอีเมล "ลืมรหัสผ่าน" → ผู้ใช้คลิกแล้วไปหน้า /auth/set-password เพื่อตั้งรหัสใหม่ */
  resetPassword: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  can: (perm: Permission) => boolean;
  /** โหลดโปรไฟล์ใหม่ (หลังแก้ชื่อ/รูปของตัวเอง) */
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/**
 * บันทึก "ใครเข้าใช้ระบบ จากเครื่องไหน ที่ไหน แอปอะไร" → /api/auth/login-event
 * (ฝั่ง server เตือนอัตโนมัติเมื่อเข้าจากเครื่องใหม่ + ให้แอดมินดูย้อนหลังได้)
 * throttle 30 นาที/เครื่อง กันยิงซ้ำทุกแท็บ/ทุก refresh
 */
async function recordLoginEvent(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    let deviceId = localStorage.getItem("erp_device_id");
    if (!deviceId) {
      deviceId = (crypto?.randomUUID?.() ?? `d${Date.now()}${Math.round(Math.random() * 1e6)}`);
      localStorage.setItem("erp_device_id", deviceId);
    }
    const last = Number(localStorage.getItem("erp_login_event_at") ?? 0);
    if (last && Date.now() - last < 30 * 60 * 1000) return;
    localStorage.setItem("erp_login_event_at", String(Date.now()));

    // แอปที่กำลังเข้า: /app/<key>/... หรือ /<key>/... (เช่น /payroll/dashboard → payroll)
    const path = window.location.pathname;
    const seg = path.split("/").filter(Boolean);
    const appKey = seg[0] === "app" ? (seg[1] ?? "") : (seg[0] ?? "");

    const { supabaseBrowser: sb } = await import("@/lib/supabase-browser");
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    await fetch("/api/auth/login-event", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ device_id: deviceId, app_key: appKey, path }),
    });
  } catch { /* บันทึกไม่ได้ก็ไม่ควรทำให้ล็อกอินพัง */ }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser]   = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [perms, setPerms] = useState<Set<string> | null>(null);   // สิทธิ์จริงจาก DB (null = ยังไม่โหลด)
  const [loginError, setLoginError] = useState<string | null>(null);

  // ⚡ กันถามโปรไฟล์/สิทธิ์ซ้ำ (เจอ 2026-11-07: หลัง deploy เครื่องเดียวถาม erp_current_user 150+ ครั้ง/นาที → DB ช้าทั้งระบบ)
  //   • เดิมถาม 2 รอบทุกการเปิดหน้า (getSession + INITIAL_SESSION) + ทุกครั้งที่ต่ออายุล็อกอิน · เปิดหลายแท็บ/กรอบ = คูณเพิ่ม
  //   • ตอนนี้: คนเดิมในหน้านี้โหลดแล้ว = ไม่ถามซ้ำ (เว้นแก้โปรไฟล์ / ค้างเกิน 15 นาที) · คำขอที่กำลังวิ่งใช้ร่วมกัน
  //     · แท็บ/กรอบอื่นเพิ่งถามไป (≤ 60 วิ) = หยิบจากที่จดไว้ใน localStorage (lib/auth-profile-cache)
  //   เซิร์ฟเวอร์ยังตรวจสิทธิ์ทุก API เหมือนเดิม — ตรงนี้แค่ข้อมูลโชว์หน้าจอ
  const loadedRef = useRef<{ uid: string; at: number } | null>(null);
  const inflightRef = useRef<{ uid: string; p: Promise<void> } | null>(null);

  const applyProfile = useCallback((p: CachedProfile, fallbackEmail: string) => {
    setUser({ id: p.id, email: p.email ?? fallbackEmail, name: p.display_name ?? p.email ?? fallbackEmail, role: (p.role ?? "viewer") as Role, avatar: p.avatar_url ?? null });
  }, []);
  // โหลดสิทธิ์จริงจาก DB (รวม app.* + grant/revoke รายคน) → can() ใช้ตัวนี้แทน ROLE_PERMISSIONS ที่ hardcode
  // โหลดพลาด = perms คงเป็น null → can() ใช้ค่าสำรอง + app-lock ไม่บล็อก (ไม่ค้าง)
  const loadPerms = useCallback((uid: string) => {
    supabaseBrowser.rpc("erp_my_permissions").then(({ data: pr, error }) => {
      if (!error && Array.isArray(pr)) { setPerms(new Set(pr as string[])); writeProfilePerms(uid, pr as string[]); }
    }, () => { /* เงียบ — ใช้ค่าสำรอง (ตัวที่ 2 ของ then = จับ error · rpc() คืน PromiseLike ไม่มี .catch) */ });
  }, []);

  // โหลด profile (role) ผ่าน erp_current_user() — SECURITY DEFINER เลี่ยง RLS · force = ข้ามที่จดไว้ (หลังแก้ชื่อ/รูป)
  const loadProfile = useCallback(async (uid: string, fallbackEmail: string, force = false): Promise<void> => {
    if (!force) {
      const c = readProfileCache(uid);
      if (c) {
        applyProfile(c.profile, fallbackEmail);
        if (c.perms) setPerms(new Set(c.perms)); else loadPerms(uid);   // แท็บที่จดยังโหลดสิทธิ์ไม่เสร็จ = ถามสิทธิ์เอง
        loadedRef.current = { uid, at: Date.now() };
        return;
      }
      if (inflightRef.current?.uid === uid) return inflightRef.current.p;   // กำลังถามอยู่ = รอคำตอบเดียวกัน
    }
    const p = (async () => {
      const { data } = await supabaseBrowser.rpc("erp_current_user");
      const prof = data as CachedProfile | null;
      if (prof && prof.active !== false) {
        applyProfile(prof, fallbackEmail);
        loadedRef.current = { uid, at: Date.now() };
        writeProfileCache(prof, null);
        loadPerms(prof.id);
      } else {
        setUser(null);
        setPerms(null);
        loadedRef.current = null;
        clearProfileCache();
      }
    })();
    inflightRef.current = { uid, p };
    try { await p; } finally { if (inflightRef.current?.p === p) inflightRef.current = null; }
  }, [applyProfile, loadPerms]);

  // โหลดโปรไฟล์ตัวเองใหม่ (หลังแก้ชื่อ/รูป)
  // (ตัวบันทึกการเข้าใช้ประกาศไว้นอก component — ดู recordLoginEvent ด้านบนไฟล์)
  const refreshProfile = useCallback(async () => {
    const { data } = await supabaseBrowser.auth.getSession();
    const s = data.session;
    if (s?.user) await loadProfile(s.user.id, s.user.email ?? "", true);
  }, [loadProfile]);

  useEffect(() => {
    supabaseBrowser.auth.getSession().then(({ data }) => {
      const s = data.session;
      if (s?.user) loadProfile(s.user.id, s.user.email ?? "").finally(() => setReady(true));
      else setReady(true);
    });
    const { data: sub } = supabaseBrowser.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        // คนเดิม + ต่ออายุล็อกอิน / แจ้งเริ่มซ้ำ = ไม่ต้องถามโปรไฟล์ใหม่ (lib/auth-profile-cache shouldReloadProfile)
        if (shouldReloadProfile(event, session.user.id, loadedRef.current)) void loadProfile(session.user.id, session.user.email ?? "", event === "USER_UPDATED");
        void recordLoginEvent();
      } else {
        setUser(null); setPerms(null); loadedRef.current = null;
        if (event === "SIGNED_OUT") clearProfileCache();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const login = useCallback(async (email: string, password: string) => {
    setLoginError(null);
    const { error } = await supabaseBrowser.auth.signInWithPassword({ email, password });
    if (error) {
      setLoginError(error.message === "Invalid login credentials" ? tr("อีเมลหรือรหัสผ่านไม่ถูกต้อง", "Incorrect email or password") : error.message);
      return false;
    }
    return true;
  }, []);

  // Magic Link — ส่ง link เข้า email, user คลิก → login เสร็จ
  const loginWithMagicLink = useCallback(async (email: string) => {
    setLoginError(null);
    const redirectTo = typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback`
      : undefined;
    const { error } = await supabaseBrowser.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) {
      setLoginError(error.message);
      return false;
    }
    return true;
  }, []);

  // Google OAuth — redirect ไป Google login → กลับมาที่ /auth/callback
  const loginWithGoogle = useCallback(async () => {
    setLoginError(null);
    const redirectTo = typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback`
      : undefined;
    const { error } = await supabaseBrowser.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      setLoginError(error.message);
      return false;
    }
    return true;
  }, []);

  // ลืมรหัสผ่าน — ส่งลิงก์ไปอีเมล, ปลายทาง = /auth/set-password (ตั้งรหัสใหม่)
  const resetPassword = useCallback(async (email: string) => {
    setLoginError(null);
    const redirectTo = typeof window !== "undefined"
      ? `${window.location.origin}/auth/set-password`
      : undefined;
    const { error } = await supabaseBrowser.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      setLoginError(error.message);
      return false;
    }
    return true;
  }, []);

  const logout = useCallback(async () => {
    await supabaseBrowser.auth.signOut();
    clearProfileCache();
    loadedRef.current = null;
    setUser(null);
    setPerms(null);
  }, []);

  const can = useCallback((perm: Permission) => {
    if (!user) return false;
    if (user.role === "admin") return true;   // admin = superuser: มีทุกสิทธิ์ (กันพลาดถ้า perms โหลดไม่ทัน)
    if (perms) return perms.has(perm);          // สิทธิ์จริงจาก DB (erp_my_permissions รวม app.* + grant/revoke รายคน)
    return ROLE_PERMISSIONS[user.role]?.includes(perm) ?? false;   // ค่าสำรองระหว่างโหลด/โหลดพลาด
  }, [user, perms]);

  return (
    <AuthContext.Provider value={{ user, ready, permsReady: perms !== null, loginError, login, loginWithMagicLink, loginWithGoogle, resetPassword, logout, can, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/** แบบไม่บังคับ — อยู่นอก AuthProvider (หน้าสาธารณะ) ได้ null แทนการพัง · ของกลางที่ใช้ได้ทั้งในและนอกระบบใช้ตัวนี้ */
export function useAuthOptional(): AuthState | null {
  return useContext(AuthContext);
}

export function usePermission(perm: Permission): boolean {
  return useAuth().can(perm);
}

// ---- PermissionGate ----
export function PermissionGate({
  perm, children, fallback = null,
}: { perm: Permission; children: React.ReactNode; fallback?: React.ReactNode }) {
  return <>{usePermission(perm) ? children : fallback}</>;
}

// ---- AccessDenied ----
/** permission = ชื่อสิทธิ์ที่หน้านี้ต้องใช้ (ไม่ส่ง = ดึงจากข้อความ ถ้าไม่มีอีก เซิร์ฟเวอร์หาจากเมนูของหน้า) · hideRequest = ซ่อนปุ่มขอสิทธิ์ */
export function AccessDenied({ message, permission, hideRequest = false }: { message?: string; permission?: string; hideRequest?: boolean }) {
  const t = useT();   // หน้าไม่มีสิทธิ์ (ของกลางทุกหน้า) — 2 ภาษา
  const key = permission ?? extractPermissionKey(message);
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center text-red-400 mb-4">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </div>
      <h2 className="text-lg font-semibold text-slate-800">{t("คุณไม่มีสิทธิ์เข้าถึงหน้านี้", "You don't have access to this page")}</h2>
      <p className="text-sm text-slate-500 mt-1">{message ?? t("กรุณาติดต่อผู้ดูแลระบบ", "Please contact your administrator")}</p>
      {!hideRequest && <RequestPermissionButton permissionKey={key} className="mt-4 w-full max-w-md justify-center" />}
    </div>
  );
}
