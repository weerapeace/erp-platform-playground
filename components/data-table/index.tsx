"use client";

import { computeTotal, formatTotal, isSummableColumn, nextTotalMode, type TotalMode } from "@/lib/table-totals";
import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { ERPModal, ConfirmDialog, Drawer } from "@/components/modal";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";   // ของกลาง: ติ๊กแล้วเข้าโหมดเลือก + Shift เลือกช่วง + กดค้าง
import { CardZoom, type GalleryCols } from "@/components/gallery-columns";   // โหมดการ์ด: ซูม Ctrl+ลูกกลิ้ง
import { useAuth, type Permission } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { peekSWR, mutateSWR, invalidateSWR } from "@/lib/swr-lite";
import { subscribeRefresh } from "@/lib/refresh-bus";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";   // รูปย่อแบบเบา (ไม่ดึงตัวจัดการรูปทั้งก้อน)
import { RelationPicker, type RelationConfig } from "@/components/relation-picker";
import { readRelationLabel } from "@/lib/relation";
import { formatDate } from "@/lib/date";
import { tr } from "@/lib/lang";
import { Icon } from "@/components/icon";   // ไอคอนเส้นกลาง (เจ้าของ 2026-12-10: ไอคอนในตารางกลางเป็นเส้นทั้งหมด)
import { formatAmount } from "@/lib/money";
import { getStatusStyle, isUrgentStatus } from "@/lib/status-config";
import type { TableLayoutSettings, RowColorRule } from "@/app/api/table-layouts/route";
import {
  type TableHeight, normalizeTableHeight, resolveTableMaxHeight, tableHeightLabel, clampPx,
  readStoredTableHeight, writeStoredTableHeight, TABLE_HEIGHT_ROW_CHOICES,
} from "@/lib/table-height";
import { Popover } from "@/components/popover";
import { useVoiceHandler } from "@/components/voice-assistant/page-handlers";
import { usePageStickyTable, topChromeBottom } from "./page-sticky";
import { type ToolbarPinKey, TOOLBAR_PIN_KEYS, toolbarPinLabel, readToolbarPins, writeToolbarPins, onToolbarPinsChange } from "@/lib/table-toolbar-pins";
import {
  getRowActionStorageKey,
  loadRowActionSettings,
  normalizeRowActionTableKey,
  renderStandardRowActionIcon,
  type StandardRowActionIconKey,
  type RowActionSetting,
} from "@/components/data-table/row-actions";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
  type VisibilityState,
  type RowSelectionState,
  type ColumnSizingState,
  type ColumnOrderState,
  type ColumnPinningState,
  type Column,
  type RowData,
} from "@tanstack/react-table";

// ---- Filter type (defined early — used in module augmentation) ----

export type FilterFieldType = "text" | "number" | "select" | "boolean";

// ---- TanStack Table ColumnMeta augmentation ----

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** แสดงใน Filter panel */
    filterable?: boolean;
    /** "text" | "number" | "select" — ถ้าไม่ระบุ auto-detect จากข้อมูล */
    filterType?: FilterFieldType;
    /** label ใน filter panel ถ้า header ไม่ใช่ string */
    filterLabel?: string;
    /** ตัวเลือกคงที่สำหรับ select — ถ้าไม่ระบุ auto-compute จากข้อมูล */
    filterOptions?: { label: string; value: string }[];
    /** จัดกลุ่มใน Column Manager เช่น "ข้อมูลหลัก" | "ราคา" | "ระบบ" */
    group?: string;
    /** ต้องมีสิทธิ์นี้ถึงเห็นคอลัมน์ (เช่น "products.cost.view") — ไม่มีสิทธิ์ = ซ่อน */
    permission?: string;
    /** สรุปท้ายตาราง: "sum" = รวมตัวเลข, หรือ function เอง */
    summary?: "sum" | "count" | ((rows: unknown[]) => React.ReactNode);
    /** "image" = แสดงค่าเป็น thumbnail รูป + hover ขยาย */
    type?: "image";
    /** คำอธิบายหัวคอลัมน์ภาษาคน — โชว์ไอคอน ? ข้างชื่อคอลัมน์ ชี้/แตะดูได้ (สเปก 6 ธ.ค. สต๊อกออนไลน์ ข้อ 2) */
    help?: string;
    /** คำอธิบายแบบกล่อง (มีป้ายสี/ตัวอย่าง) — กด ? แล้วเปิดกล่อง แทน tooltip ข้อความล้วน · ใช้คู่ help (help = ข้อความสำรอง/aria) */
    helpPanel?: React.ReactNode;
    /** ไม่ส่งออกคอลัมน์นี้ตอน Export (เช่น ช่องปุ่มท้ายแถวที่หน้าวาดเอง) */
    noExport?: boolean;
  }
}

// ---- Icons ----

function IconSearch() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>;
}
function IconSearchSm() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>;
}
function IconChevronUp() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m18 15-6-6-6 6" /></svg>;
}
function IconChevronDown() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>;
}
function IconChevronsUpDown() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></svg>;
}
function IconColumns() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M15 3v18" /></svg>;
}
function IconFilter() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>;
}
function IconDownload() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>;
}
function IconMoreVertical() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></svg>;
}
function IconX() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>;
}
function IconChevronLeft() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6" /></svg>;
}
function IconChevronRight() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6" /></svg>;
}
function IconRefreshCw() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></svg>;
}
function IconPlus() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>;
}
function IconBookmark() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>;
}

// ---- Status Badge ----

// ป้ายสถานะ + สี ย้ายไปแหล่งกลาง lib/status-config.ts (ใช้ร่วมกับการ์ดสรุปใน master-crud)

// ระบายสีแถวตามเงื่อนไข (ของกลาง) — กฎแรกที่เข้าเงื่อนไขชนะ
const ROW_COLOR_BG: Record<string, string> = {
  red: "#fef2f2", orange: "#fff7ed", amber: "#fffbeb", green: "#f0fdf4",
  blue: "#eff6ff", purple: "#faf5ff", slate: "#f8fafc",
};
const ROW_COLOR_BORDER: Record<string, string> = {
  red: "#ef4444", orange: "#f97316", amber: "#f59e0b", green: "#22c55e",
  blue: "#3b82f6", purple: "#a855f7", slate: "#94a3b8",
};
function evalRowColor(rules: RowColorRule[] | undefined, rowData: Record<string, unknown>): string | null {
  if (!rules?.length) return null;
  for (const r of rules) {
    if (!r?.column || !r?.color) continue;
    const v = rowData[r.column];
    let hit = false;
    switch (r.op) {
      case "empty":     hit = v == null || v === ""; break;
      case "not_empty": hit = v != null && v !== ""; break;
      case "eq":        hit = String(v ?? "") === String(r.value ?? ""); break;
      case "ne":        hit = String(v ?? "") !== String(r.value ?? ""); break;
      case "lt":        hit = Number(v) <  Number(r.value); break;
      case "lte":       hit = Number(v) <= Number(r.value); break;
      case "gt":        hit = Number(v) >  Number(r.value); break;
      case "gte":       hit = Number(v) >= Number(r.value); break;
    }
    if (hit) return r.color;
  }
  return null;
}

/** บอก "โมดูล" ให้ StatusBadge ที่อยู่ใน cell ของตาราง → ใช้ป้ายรายโมดูล (master-crud ตั้งค่าให้) */
export const StatusModuleContext = React.createContext<string | undefined>(undefined);

export function StatusBadge({ status, module }: { status: string; module?: string }) {
  const ctxModule = React.useContext(StatusModuleContext);
  const cfg = getStatusStyle(status, module ?? ctxModule);
  return (
    <span data-tm-badge="" data-tm-urgent={isUrgentStatus(status) ? "" : undefined} className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
      {cfg.label}
    </span>
  );
}

// ---- Field Registry type (export สำหรับ page ที่ใช้) ----

export type FieldRegistryEntry = {
  field_key:     string;
  field_label:   string;
  /** "text" | "currency" | "number" | "boolean" | "date" */
  ui_type:       string;
  /** "core" | "relation" | "product" | "pricing" | "status" | "system" | "content" | "supplier" */
  group_key:     string;
  is_visible:    boolean;
  is_filterable: boolean;
  is_sortable:   boolean;
  /** ถ้า true = ไม่มีข้อมูลจริงใน API response */
  is_sensitive:  boolean;
  col_width:     number;
};

// ---- Exported types ----

export type FilterableField = {
  key: string;
  label: string;
  type: FilterFieldType;
  options?: { label: string; value: string }[];
};

/** F30: ตัวเลือก field สำหรับปุ่ม "เลือก field กรอง" (registry-backed) */
export type FilterFieldOption = {
  fieldId: string;       // erp_module_fields.id — ใช้ตอน save is_filterable
  key: string;
  label: string;
  isFilterable: boolean; // สถานะปัจจุบันใน registry
};

export type ColumnFilterValue =
  | { type: "text";   value: string }
  | { type: "number"; min: string; max: string }
  | { type: "select"; selected: string[] }
  | { type: "boolean"; value: "true" | "false" };

export type FilterOperator =
  | "contains" | "not_contains" | "equals" | "not_equals"
  | "starts_with" | "is_empty" | "is_not_empty" | "gt" | "lt";

export type DataTableView = {
  id: string;
  label: string;
  filter?: (row: Record<string, unknown>) => boolean;
  /** server mode: ตัวกรองที่ส่งให้ server แทน filter() ฝั่งหน้าจอ (เช่น is_active) */
  serverFilter?: Record<string, ColumnFilterValue>;
};

export type RowAction<T> = {
  id?: string;
  label: string;
  icon?: React.ReactNode;
  onClick: (row: T) => void;
  /** success = ปุ่มเขียว (ปิดงาน/จ่ายแล้ว/รับแล้ว) · danger = ปุ่มแดง */
  variant?: "default" | "danger" | "success";
  group?: string;
  description?: string;
  defaultVisible?: boolean;
  defaultPlacement?: "inline" | "menu" | "hidden";
  iconKey?: StandardRowActionIconKey;
  /**
   * true = ปุ่มในแถวโชว์ "ไอคอน + ชื่อ" (ใช้กับปุ่มหลักที่คนต้องรู้ทันทีว่าคืออะไร เช่น จ่ายแล้ว / เลื่อนวัน)
   * ค่าเริ่ม = ไอคอนสี่เหลี่ยมเล็กอย่างเดียว ชี้ค้างถึงเห็นชื่อ · ใช้เฉพาะปุ่มที่วางในแถว (เมนูมีชื่ออยู่แล้ว)
   */
  showLabel?: boolean;
  /** แสดงปุ่มนี้เฉพาะแถวที่เงื่อนไขเป็นจริง (ไม่ระบุ = แสดงทุกแถว) */
  show?: (row: T) => boolean;
};

export type BulkAction<T> = {
  label: string;
  onClick: (rows: T[]) => void;
  variant?: "default" | "danger";
  /** true = กดแล้วไม่ล้างที่ติ๊กไว้ (เช่น เปิดป๊อปยืนยันก่อน — กดยกเลิกแล้วยังเลือกไว้เหมือนเดิม) */
  keepSelection?: boolean;
};

/** field ที่แก้แบบ bulk ได้ (ตาม CLAUDE.md §18 — เฉพาะ field ที่อนุญาต) */
export type BulkEditField = {
  key:      string;
  label:    string;
  type:     "text" | "number" | "select" | "boolean" | "relation";
  options?: { value: string; label: string }[];
  relationConfig?: RelationConfig;  // สำหรับ type "relation" — ใช้ RelationPicker
};

export type BulkEditResult = { success: number; failed: number };

/** Card view config — เลือก field + ปรับลุค */
export type CardConfig = {
  primary?:  string;        // ตัวใหญ่ (title)
  subtitle?: string;        // ตัวรองใต้ title
  image?:    string;        // รูป (auto-detect จาก meta.type=image)
  badges?:   string[];      // badge สี
  metrics?:  string[];      // ตัวเลขเด่น
  lines?:    string[];      // ข้อมูลอื่น
  active?:   string;        // ฟิลด์เปิด/ปิด (boolean) → ป้าย "● เปิด" / "● ปิดอยู่" (แทน ✓/— ที่อ่านยาก)
  // ---- ลุค (ปรับได้) ----
  layout?:       "vertical" | "horizontal" | "compact" | "detailed";
  imageHeight?:  "sm" | "md" | "lg" | "xl";
  imageAspect?:  "square" | "wide" | "tall" | "auto";
  imageFit?:     "cover" | "contain";
  columns?:      "auto" | "1" | "2" | "3" | "4" | "5";
  primarySize?:  "sm" | "md" | "lg" | "xl";
};

/** พารามิเตอร์ที่ DataTable ส่งให้ server เมื่อใช้ server-side mode */
export type ServerFetchParams = {
  page:     number;   // 1-based
  pageSize: number;
  search:   string;
  sortBy:   string | null;
  sortDir:  "asc" | "desc" | null;
  /** F27: server-side column filters — { fieldKey: ColumnFilterValue } */
  filters?: Record<string, ColumnFilterValue>;
};

/** เลือกเกินจำนวนนี้แล้วกดคำสั่งหลายรายการ ต้องยืนยันก่อน */
const BIG_SELECTION = 500;

export interface DataTableProps<T extends Record<string, unknown>> {
  data: T[];
  columns: ColumnDef<T>[];
  title?: string;
  description?: string;
  loading?: boolean;
  error?: string;
  emptyMessage?: string;
  searchPlaceholder?: string;
  /** ของที่วางติดขวาช่องค้นหาในแถบเครื่องมือ (เช่น ช่องช่วงวันที่) — ไม่ส่ง = เหมือนเดิม (เพิ่ม 2026-12-17 หน้าคำสั่งพิเศษ) */
  searchAddon?: React.ReactNode;
  searchableKeys?: (keyof T)[];
  /**
   * คำค้นจากช่องค้นของหน้า (ไม่ใส่ = ตารางใช้ช่องค้นของตัวเองเหมือนเดิม)
   * ใส่ = ตารางกรองตามค่านี้ + ซ่อนช่องค้นของตาราง (หน้ามีช่องค้นช่องเดียว เช่น คลังไฟล์ Vector ใช้ช่องเดียวทั้งโหมดการ์ด/รายการ)
   * คู่กับ onSearchChange เพื่อรับคำค้นที่ตารางเปลี่ยนเอง (เลือกมุมมองที่บันทึกไว้ · ผู้ช่วยเสียง "ค้นในหน้านี้")
   */
  search?: string;
  onSearchChange?: (q: string) => void;
  views?: DataTableView[];
  rowActions?: RowAction<T>[];
  /** ชื่อบนปุ่มเมนูท้ายแถว เช่น "อื่น ๆ" (ไม่ใส่ = ไอคอน ⋮ อย่างเดียวเหมือนเดิม) — ใช้คู่กับปุ่ม showLabel ให้ทั้งแถวอ่านออก */
  rowMenuLabel?: string;
  bulkActions?: BulkAction<T>[];
  /**
   * ตำแหน่งแถบคำสั่งหลายรายการ — "top" (ค่าเดิม: แถบฟ้าเหนือตาราง) · "bottom" = ของกลาง BulkActionBar ลอยติดขอบล่างจอ
   * (bottom มีลิงก์ "เลือกทั้งหมด N ที่ตรงตัวกรอง" ในโหมดข้อมูลฝั่งหน้าจอด้วย)
   */
  bulkBarPosition?: "top" | "bottom";
  /** หน่วยนับบนแถบล่าง เช่น "ใบ" (ค่าเริ่ม "รายการ") */
  bulkUnit?: string;
  /** เปลี่ยนค่า = ล้างแถวที่ติ๊กไว้ (เช่น หลังทำคำสั่งหลายรายการสำเร็จแล้ว) */
  selectionResetKey?: number;
  /** แสดง checkbox เลือกแถวเสมอ (แม้ไม่มี bulk action) — ใช้เลือกเพื่อ export ในหน้าอ่านอย่างเดียว */
  selectable?: boolean;
  pageSize?: number;
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  /** ของกลาง: แสดงรายละเอียดแบบ slide-down ใต้แถวหลัก */
  renderExpandedRow?: (row: T) => React.ReactNode;
  /** ของกลาง: บอกว่าแถวนี้กำลังเปิดรายละเอียดอยู่หรือไม่ */
  isRowExpanded?: (row: T) => boolean;
  /** สีพื้นทั้งแถวที่หน้าที่เรียกคิดเอง (เช่น โหมด "พื้นทั้งแถว" ของสีประเภท หน้ากระแสเงินสด) — แถวที่ติ๊กเลือกยังเป็นสีเลือก */
  rowStyle?: (row: T) => React.CSSProperties | undefined;
  drawerContent?: (row: T) => React.ReactNode;
  drawerTitle?: string | ((row: T) => string);
  /** ID สำหรับบันทึก saved views ลง localStorage เช่น "products" */
  tableId?: string;
  /**
   * Field Registry จาก Supabase — ถ้าระบุ DataTable จะ:
   * 1. ใช้ field_label / group_key แทนการ guess จากชื่อ field
   * 2. แสดง registry fields ที่ยังไม่มีใน API ใน Column Manager (grayed out)
   * 3. ตั้ง filter type จาก ui_type อัตโนมัติ
   */
  fieldRegistry?: FieldRegistryEntry[];
  /** ชื่อไฟล์ตอน Export (ไม่ต้องใส่ .csv/.xlsx) — default: "export" */
  exportFilename?: string;
  /** entity_type สำหรับ audit log การ export — ถ้าไม่ระบุจะใช้ exportFilename */
  exportEntityType?: string;
  /** คอลัมน์ที่ส่งออกเสมอแม้ไม่ได้โชว์ในตาราง (เช่น ยอดแต่ละร้านที่พับเก็บไว้) — key = ชื่อช่องในข้อมูลแถว */
  exportExtraColumns?: { key: string; header: string }[];
  /** function check permission (จาก useAuth.can) — ใช้กรอง column ที่ user ไม่มีสิทธิ์ดูตอน export */
  canCheck?: (perm: string) => boolean;
  /** field ที่อนุญาตให้แก้แบบ bulk — ถ้าระบุจะมีปุ่ม "แก้หลายรายการ" */
  bulkEditFields?: BulkEditField[];
  /** callback แก้ bulk — รับค่าต่อแถว (แต่ละแถวมี changes ของตัวเอง) */
  onBulkEdit?: (edits: { row: T; changes: Record<string, unknown> }[]) => Promise<BulkEditResult>;
  /** label แสดงชื่อแถวใน bulk edit grid (default: name/sku) */
  bulkRowLabel?: (row: T) => string;
  /**
   * (server mode) แก้ "ทั้งหมดที่ตรงตัวกรอง" ข้ามหน้า — รับค่าใหม่ชุดเดียว + ขอบเขตตัวกรองปัจจุบัน
   * ถ้าระบุ + อยู่ server mode จะมีปุ่ม "แก้ทั้งหมดที่ตรง (N)"
   */
  onBulkEditAllMatching?: (
    changes: Record<string, unknown>,
    scope: { search: string; filters: Record<string, unknown> },
  ) => Promise<{ affected: number }>;
  /** column id ที่ดับเบิลคลิกแก้ในตารางได้ (inline edit) */
  inlineEditFields?: string[];
  /** callback บันทึก inline edit — return error string ถ้าพลาด */
  onInlineEdit?: (row: T, field: string, value: string) => Promise<string | null>;
  /**
   * Server-side mode — ถ้าระบุ DataTable จะดึงข้อมูลทีละหน้าจาก server
   * (search/sort/pagination ทำที่ server) เหมาะกับข้อมูลหลักหมื่นแถว
   * เมื่อใช้โหมดนี้: ปิด filter panel / views / bulk (ทำงานข้ามหน้าไม่ได้)
   */
  serverFetch?: (params: ServerFetchParams) => Promise<{ rows: T[]; total: number }>;
  /** trigger refetch (เปลี่ยนค่า → โหลดใหม่) */
  serverRefreshKey?: number;
  /** แจ้งแถวที่แสดงอยู่ (ตามลำดับ) ออกไป — ใช้ทำปุ่มเลื่อนรายการก่อนหน้า/ถัดไปในป๊อปอัป */
  onVisibleRowsChange?: (rows: T[]) => void;
  /** ยุบปุ่มรองในแถบเครื่องมือ (ตรึง/รวม · ตั้งค่าฟิลด์ · ตาราง/การ์ด · แน่น/ปกติ · ความสูง · Export) ไว้หลังปุ่ม ⋯
   *  กดแล้วโผล่ในแถวเดิม · ค่าเริ่ม = เปิด (เจ้าของเลือก 2026-12-11 ให้ทุกตารางพับได้) · ส่ง false = โชว์ครบแบบเก่า */
  toolbarMore?: boolean;
  /** เปิด Card view (toggle table/cards) — ถ้าระบุจะมีปุ่มสลับ */
  enableCards?: boolean;
  /** Card config เริ่มต้น (ถ้าไม่ระบุ — auto-detect จาก columns) */
  cardConfig?: CardConfig;
  /**
   * การ์ดแบบกำหนดเอง (โหมดการ์ด) — หน้าวาดเนื้อการ์ดเองทั้งใบ (เช่น ป้ายสี/ปุ่มที่การ์ดอัตโนมัติทำไม่ได้)
   * ตารางกลางยังทำกรอบการ์ด · กดเปิด (onRowClick) · ช่องติ๊กเลือก + โหมดเลือก · สีแถว (rowStyle) ให้เหมือนเดิม
   * ใส่แล้ว = มีปุ่มสลับ ตาราง/การ์ด · มือถือเริ่มเป็นการ์ด · ไม่ใส่ = การ์ดอัตโนมัติเหมือนเดิม (หน้าเดิมไม่เปลี่ยน)
   * ปุ่ม/ลิงก์ในการ์ดต้อง stopPropagation เอง (ไม่งั้นกดแล้วเปิดแถวด้วย)
   */
  renderCard?: (row: T, ctx: { selected: boolean }) => React.ReactNode;
  /**
   * มือถือ: แถบเครื่องมือเหลือแค่ช่องค้นหา + searchAddon (ซ่อน Filter/ตรึง/Columns/Export …) — หน้าต้องมีทางเปิดกลับเอง
   * (ส่ง false เมื่อผู้ใช้ขอดูเครื่องมือครบ) · ไม่ใส่ = เหมือนเดิม
   */
  compactToolbar?: boolean;
  /** โหมดการ์ดบนจอสัมผัส: ซ่อนช่องติ๊กจนกว่าจะกดค้างเลือกใบแรก (select-mode กลาง) · เมาส์ = ยังเห็นช่องติ๊กเสมอ */
  hideCardCheckbox?: boolean;
  /** view เริ่มต้น */
  defaultViewMode?: "table" | "cards";
  /** F30: รายการ field ทั้งหมดที่เลือกกรองได้ (สำหรับปุ่ม "เลือก field กรอง") */
  filterFieldOptions?: FilterFieldOption[];
  /**
   * F30: บันทึก is_filterable เข้าทะเบียน field กลาง (กระทบทุกคน)
   * undefined = ไม่มีสิทธิ์/ไม่รองรับ → ซ่อนปุ่มเลือก field
   */
  onSetFilterable?: (fieldId: string, value: boolean) => Promise<void> | void;
  /** ดึง "ตัวเลือกที่มีจริง" ของคอลัมน์ (relation/select) เพื่อทำ dropdown filter — server mode ใช้แทนการเดาจากหน้าเดียว */
  fetchFilterOptions?: (fieldKey: string) => Promise<{ value: string; label: string }[]>;
  /**
   * วิธีเลื่อนตาราง (สเปกช่องทางขาย v2 · ล็อกหัวตาราง 2026-12-05)
   * "box" (ค่าเดิม) = กรอบสูงพอดีจอ เลื่อนในกรอบ หัวค้างในกรอบ · ปรับความสูงได้ (↕)
   * "page" = เลื่อนทั้งหน้า ไม่มีกรอบซ้อน: แถบเครื่องมือ + หัวคอลัมน์ติดใต้แถบเมนูบนสุด · แถวรวมติดล่างจอ ·
   *          ตารางกว้างกว่าจอ = ล็อกคอลัมน์แรกให้เอง (กด 📌 เลิกได้) — ดู components/data-table/page-sticky.ts
   */
  stickyMode?: "box" | "page";
  /** เปิดแถวรวม Σ ไว้ก่อน (ถ้าผู้ใช้ยังไม่เคยกดเปิด/ปิดเองในเครื่องนี้) */
  defaultTotals?: boolean;
}

// ---- Pinned column style (เฉพาะ pin ซ้าย) ----
function pinnedStyle<T>(column: Column<T, unknown>): { position?: "sticky"; left?: number } {
  if (column.getIsPinned() !== "left") return {};
  return { position: "sticky", left: column.getStart("left") };
}

// (ลบ downloadCsv ที่ไม่ถูกเรียกใช้แล้ว — การ export ทั้งหมดใช้ lib/export.ts)

// ---- Internal: saved view type ----

type StoredView = {
  id: string;
  label: string;
  baseViewId: string;
  colFilterValues: Record<string, ColumnFilterValue>;
  globalSearch: string;
  columnVisibility: VisibilityState;
  groupBy?: string | null;            // เฟส 3: จำการจัดกลุ่ม
  // จำหน้าตาตารางครบ (แบบ A): ลำดับ/ความกว้าง/ตรึง/เรียง/density/หน้า/โหมด
  columnOrder?: string[];
  columnSizing?: Record<string, number>;
  columnPinning?: { left?: string[]; right?: string[] };
  sorting?: { id: string; desc: boolean }[];
  density?: "normal" | "compact";
  pageSize?: number;
  viewMode?: "table" | "cards";
  rowColorRules?: RowColorRule[];     // สีแถวเฉพาะมุมมองนี้ (ทับค่าระดับตาราง)
  tableHeight?: TableHeight | null;   // ความสูงกรอบตาราง (lib/table-height)
  visibility?: "personal" | "team" | "system";
  is_default?: boolean;
  owner_name?: string | null;
};

// ---- Registry helpers ----

function uiTypeToFilterType(uiType: string): FilterFieldType {
  if (uiType === "currency" || uiType === "number") return "number";
  if (uiType === "boolean") return "boolean";
  return "text";
}

// R5: fieldKey ส่งเข้ามาเพื่อให้ relation column อ่าน label คู่ (`{base}_label`) อัตโนมัติ
function buildRegistryCell(uiType: string, fieldKey?: string) {
  // เป็น relation ถ้า ui_type = "relation" หรือ field ลงท้าย _id (convention)
  const isRelation = uiType === "relation" || (!!fieldKey && fieldKey.endsWith("_id"));
  return ({ getValue, row }: { getValue: () => unknown; row?: { original: Record<string, unknown> } }) => {
    // R5: relation → โชว์ชื่อ (จาก sibling _label/_name) แทน id ดิบ
    if (isRelation && fieldKey && row?.original) {
      const label = readRelationLabel(row.original, fieldKey);
      const raw = getValue();
      if (label) return <span className="text-sm text-slate-700 line-clamp-1">{label}</span>;
      if (raw == null || raw === "") return <span className="text-xs text-slate-400">—</span>;
      // ไม่มี label มาให้ → โชว์ id แบบย่อ + เตือนว่า relation ยัง resolve ไม่ได้
      return <span className="text-xs text-slate-400 font-mono" title="ยังไม่มีชื่อ (label) — ตรวจ relation_joins ใน API">{String(raw).slice(0, 8)}…</span>;
    }
    const val = getValue();
    if (val == null || val === "") return <span className="text-xs text-slate-400">—</span>;
    if ((uiType === "currency" || uiType === "number") && !isNaN(Number(val))) {
      const n = Number(val);
      // currency: ใช้ formatter กลาง (lib/money) — สกุลรายฟิลด์จัดการที่ master-crud (options.currency)
      return <span className="text-sm tabular-nums text-slate-700">
        {uiType === "currency" ? formatAmount(n) : n.toLocaleString("th-TH")}
      </span>;
    }
    if (uiType === "boolean") {
      return <span className={`text-xs font-medium ${val ? "text-emerald-600" : "text-slate-400"}`}>{val ? <Icon value="i:check" /> : "—"}</span>;
    }
    if (uiType === "date") {
      return <span className="text-xs text-slate-500">{formatDate(val)}</span>;
    }
    return <span className="text-xs text-slate-600 line-clamp-1">{String(val)}</span>;
  };
}

// ---- Helpers ----

function inferFilterType(key: string, data: Record<string, unknown>[]): FilterFieldType {
  const sample = data.slice(0, 100).map(r => r[key]).filter(v => v != null && v !== "" && v !== "—");
  if (sample.length === 0) return "text";
  if (sample.every(v => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v))))) return "number";
  const distinct = new Set(sample.map(v => String(v)));
  if (distinct.size <= 15) return "select";
  return "text";
}

function isColFilterActive(val: ColumnFilterValue | undefined): boolean {
  if (!val) return false;
  if (val.type === "text")    return val.value.length > 0;
  if (val.type === "number")  return val.min !== "" || val.max !== "";
  if (val.type === "select")  return val.selected.length > 0;
  if (val.type === "boolean") return val.value === "true" || val.value === "false";
  return false;
}

// ============================================================
// ---- Main DataTable ----
// ============================================================

export function DataTable<T extends Record<string, unknown>>({
  data,
  columns: columnsProp,
  title,
  description,
  loading = false,
  error,
  emptyMessage = "ไม่พบข้อมูล",
  searchPlaceholder = "ค้นหา...",
  searchAddon,
  searchableKeys = [],
  search: searchProp,
  onSearchChange,
  views = [],
  rowActions = [],
  rowMenuLabel,
  bulkActions = [],
  bulkBarPosition = "top",
  bulkUnit,
  selectionResetKey = 0,
  selectable = false,
  pageSize: initialPageSize = 10,
  onRetry,
  onRowClick,
  renderExpandedRow,
  isRowExpanded,
  rowStyle,
  drawerContent,
  drawerTitle,
  tableId,
  fieldRegistry = [],
  exportFilename = "export",
  exportEntityType,
  exportExtraColumns,
  canCheck,
  bulkEditFields = [],
  onBulkEdit,
  bulkRowLabel,
  onBulkEditAllMatching,
  inlineEditFields = [],
  onInlineEdit,
  serverFetch,
  serverRefreshKey = 0,
  onVisibleRowsChange,
  toolbarMore = true,
  enableCards,
  cardConfig,
  renderCard,
  compactToolbar = false,
  hideCardCheckbox = false,
  defaultViewMode = "table",
  filterFieldOptions,
  onSetFilterable,
  fetchFilterOptions,
  stickyMode = "box",
  defaultTotals = false,
}: DataTableProps<T>) {
  const pageSticky = stickyMode === "page";

  const isServer = !!serverFetch;
  const { can } = useAuth();

  // ---- Bootstrap gate (กันตารางกระพริบตอนโหลดครั้งแรก) ----
  // ค่าตั้งค่าโหลดแบบ async หลายชุด (table-layouts + saved-views) ทยอยมาไม่พร้อมกัน
  // ถ้าปล่อยให้ server fetch ยิงทันทีทุกครั้งที่ค่ามาถึง = โหลดซ้ำ 3 รอบ = กระพริบ 3 ที
  // → รอทั้งสองชุดมาครบ + apply มุมมองเริ่มต้นก่อน แล้วค่อยยิง fetch รอบเดียว
  const [layoutReady, setLayoutReady]   = useState(!tableId);   // ไม่มี tableId = ไม่มีอะไรต้องรอ
  const [viewsReady,  setViewsReady]    = useState(!tableId);
  const [bootstrapped, setBootstrapped] = useState(false);
  // มุมมองเริ่มต้น (default view) ถือเป็นแหล่งความจริงของ "คอลัมน์ที่โชว์" — ต้องชนะ admin layout เสมอ
  const defaultViewAppliedRef = useRef(false);  // apply default view แล้วหรือยัง (กันทำซ้ำ)
  const viewColsAppliedRef    = useRef(false);  // default view ตั้งคอลัมน์แล้ว → layout ห้ามมาทับ

  // ---- Permission by field: ซ่อนคอลัมน์ที่ไม่มีสิทธิ์ ----
  const columns = useMemo(
    () => columnsProp.filter(c => !c.meta?.permission || can(c.meta.permission as Permission)),
    [columnsProp, can]
  );

  // ---- Density (แน่น/ปกติ) ----
  // ค่าเริ่มต้นทั้งระบบ = แน่น (เจ้าของเลือก 2026-12-10 ตอนออกแบบหน้า Partners) · แอดมินตั้งรายตารางได้ที่ /admin/table-layouts
  const [density, setDensity] = useState<"normal" | "compact">("compact");
  // toolbarMore: ปุ่มรองซ่อนจนกด ⋯ (ค่าเริ่ม = โชว์ครบ)
  const [toolbarMoreOpen, setToolbarMoreOpen] = useState(false);
  // ปุ่มที่โชว์ตอนพับ = แต่ละคนเลือกเอง (ปุ่มหมุดข้าง ⋯ · ใช้กับทุกตาราง) — lib/table-toolbar-pins · เจ้าของเลือก 2026-12-11
  const [toolbarPins, setToolbarPins] = useState<ToolbarPinKey[]>(() => readToolbarPins());
  const [pinMenuOpen, setPinMenuOpen] = useState(false);
  useEffect(() => (toolbarMore ? onToolbarPinsChange(() => setToolbarPins(readToolbarPins())) : undefined), [toolbarMore]);
  const toolShown = (k: ToolbarPinKey) => !toolbarMore || toolbarMoreOpen || toolbarPins.includes(k);
  const cellPad = density === "compact" ? "px-3 py-1" : "px-4 py-3";

  // ---- Group by (จัดกลุ่ม) — ของกลาง (client mode เท่านั้น) ----
  const [groupBy, setGroupBy] = useState<string | null>(null);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [groupSort, setGroupSort] = useState<"label_asc" | "label_desc" | "count_desc" | "count_asc">("label_asc");
  const isGrouped = !!groupBy;

  // ---- Freeze header: ref/ความสูงของพื้นที่ตาราง (effect คำนวณอยู่ด้านล่าง หลัง state ครบ) ----
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const dtRootRef = useRef<HTMLDivElement>(null);
  const dtToolbarRef = useRef<HTMLDivElement>(null);
  const pinTouchedRef = useRef(false);   // ผู้ใช้กด 📌 เองแล้ว → ไม่ล็อกคอลัมน์ให้อัตโนมัติอีก
  const [tableMaxH, setTableMaxH] = useState<number | null>(null);
  // ---- ความสูงกรอบตาราง (ผู้ใช้ตั้งเอง · จำต่อคนต่อตารางในเครื่อง) — lib/table-height ----
  // userHeight = ค่าที่ผู้ใช้ตั้ง (null = ยังไม่ตั้ง → ใช้ค่าเริ่มต้นผู้ดูแล → พอดีจอ)
  const [userHeight, setUserHeight] = useState<TableHeight | null>(() => readStoredTableHeight(tableId));
  const [heightMenuOpen, setHeightMenuOpen] = useState(false);
  const [dragH, setDragH] = useState<number | null>(null);   // ระหว่างลากขอบล่าง
  const applyUserHeight = useCallback((p: TableHeight | null) => {
    setUserHeight(p);
    writeStoredTableHeight(tableId, p);
  }, [tableId]);

  // ---- View mode (table / cards) ----
  // มือถือ (จอ < 768px) เปิดโหมดการ์ดให้ทุกหน้า list อัตโนมัติ (ตารางอัด/UUID ยาว อ่านยากบนจอแคบ)
  // → ใช้ autoCardConfig (เลือกฟิลด์ชื่อ/รหัสเป็นหัวการ์ด) · PC ยังเป็นตารางเหมือนเดิม · สลับกลับได้
  const isNarrow = typeof window !== "undefined" && window.innerWidth < 768;
  const showCardToggle = !!enableCards || !!cardConfig || !!renderCard || isNarrow;
  // มือถือ (จอ < 768px) + มีการ์ด → เริ่มต้นเป็น "การ์ด" อัตโนมัติ (ไม่ต้องเลื่อนตารางซ้าย-ขวา)
  const [viewMode, setViewMode] = useState<"table" | "cards">(() =>
    (showCardToggle && typeof window !== "undefined" && window.innerWidth < 768) ? "cards" : defaultViewMode
  );
  // หมุนจอ/ย่อหน้าต่างข้าม 768px = สลับการ์ด↔ตารางเอง (เดิมตัดสินครั้งเดียวตอนเปิดหน้า) · กลับจอกว้าง = โหมดเดิมที่ใช้อยู่ก่อนย่อ
  const viewModeRef = useRef(viewMode); viewModeRef.current = viewMode;
  const defaultViewModeRef = useRef(defaultViewMode); defaultViewModeRef.current = defaultViewMode;
  const wideModeRef = useRef<"table" | "cards" | null>(null);
  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 767px)");
    if (!mq) return;
    let raf = 0;
    const onChange = () => {
      cancelAnimationFrame(raf);
      // รอ 1 เฟรม: หน้าที่ส่ง defaultViewMode ตามขนาดจอจะได้ค่าใหม่ก่อน
      raf = requestAnimationFrame(() => {
        if (mq.matches) { wideModeRef.current = viewModeRef.current; setViewMode("cards"); }
        else setViewMode(wideModeRef.current ?? defaultViewModeRef.current);
      });
    };
    mq.addEventListener("change", onChange);
    return () => { cancelAnimationFrame(raf); mq.removeEventListener("change", onChange); };
  }, []);

  // ---- Admin default layout (Tier 3I) ----
  // โหลด default คอลัมน์/ค่าตั้งจาก server (admin View default)
  // เก็บ "เวอร์ชัน" (updated_at) ที่เคยใช้ไว้ใน localStorage — ถ้า admin แก้ default (updated_at เปลี่ยน)
  // จะ "บังคับใช้ค่าใหม่ทับ" ให้อัตโนมัติในการโหลดครั้งถัดไป (ไม่ต้องรีเซ็ตเอง)
  const layoutAppliedRef = useRef(false);
  const layoutKey = tableId ? `erp-dt-${tableId}-layout-ver` : null;
  const [pendingDefaultPageSize, setPendingDefaultPageSize] = useState<number | null>(null);
  // ค่าเริ่มต้นตารางแบบขยายได้ (settings jsonb) — ใช้ทำสรุปคอลัมน์/สีแถว ตอน render
  const [layoutSettings, setLayoutSettings] = useState<TableLayoutSettings | null>(null);
  const [viewRowColorRules, setViewRowColorRules] = useState<RowColorRule[] | null>(null);   // สีแถวจากมุมมองที่เลือก (null = ใช้ค่าระดับตาราง)
  useEffect(() => {
    if (!tableId || layoutAppliedRef.current) return;
    let cancelled = false;
    type LayoutData = {
      columns: Array<{ key: string; visible: boolean; order: number; pinned?: "left" | "right" | null; width?: number }>;
      default_density: "normal" | "compact";
      default_page_size: number;
      default_view_mode: "table" | "cards";
      settings?: TableLayoutSettings | null;
      updated_at?: string;
    };
    const applyLayout = (layout: LayoutData) => {
      // เทียบเวอร์ชัน: ถ้า updated_at ต่างจากที่เคยเก็บ = admin แก้ default ใหม่ → บังคับทับ
      const layoutVer = String(layout.updated_at ?? "");
      let storedVer = "";
      try { storedVer = (layoutKey && localStorage.getItem(layoutKey)) || ""; } catch { /* ignore */ }
      const isNewVersion = !!layoutVer && storedVer !== layoutVer;

      const vis: VisibilityState = {};
      const order: ColumnOrderState = [];
      const pinned: ColumnPinningState = { left: [], right: [] };
      const sizing: ColumnSizingState = {};
      // กัน layout เพี้ยน (columns ไม่ใช่ array) → ไม่งั้น [...] throw ทั้งหน้า ("columns is not iterable")
      const cols = Array.isArray(layout.columns) ? layout.columns : [];
      const sortedCols = [...cols].sort((a, b) => a.order - b.order);
      sortedCols.forEach(c => {
        vis[c.key] = c.visible;
        order.push(c.key);
        if (c.pinned === "left")  pinned.left!.push(c.key);
        if (c.pinned === "right") pinned.right!.push(c.key);
        if (c.width) sizing[c.key] = c.width;
      });
      // ถ้า default view ตั้งคอลัมน์ไปแล้ว → admin layout ห้ามมาทับคอลัมน์ (default view เป็นแหล่งความจริง)
      // กันอาการ "บางทีโชว์ทุก field": admin layout (โชว์ ~62) แย่งชนะ default view (โชว์ ~36) เพราะลำดับโหลดไม่แน่นอน
      // (มีคอลัมน์จริงเท่านั้นถึงตั้ง — layout ว่าง/เพี้ยน → ปล่อยใช้ค่า default ไม่ทับเป็นว่าง)
      if (!viewColsAppliedRef.current && sortedCols.length > 0) {
        if (isNewVersion) {
          // เวอร์ชันใหม่จาก admin → ทับของเดิมทั้งหมด เพื่อให้ default ใหม่แสดงผลจริง
          setColumnVisibility(vis);
          setColumnOrder(order);
          setColumnPinning(pinned);
          setColumnSizing(sizing);
        } else {
          setColumnVisibility(prev => ({ ...vis, ...prev }));
          setColumnOrder(prev => prev.length ? prev : order);
          setColumnPinning(prev => (prev.left?.length || prev.right?.length) ? prev : pinned);
          setColumnSizing(prev => Object.keys(prev).length ? prev : sizing);
        }
      }
      setDensity(layout.default_density);
      // 📱 มือถือ (< 768px) คงโหมดการ์ดไว้ — ค่า "ตาราง" ที่แอดมินตั้งไว้สำหรับจอคอม ไม่ทับบนมือถือ (กดสลับเองได้)
      //   เดิมทับ → หน้า SKU/Parent ในมือถือเด้งกลับเป็นตารางกว้างทั้งที่ตั้งใจให้เป็นการ์ด (เจอ 2026-11-12)
      if (layout.default_view_mode && !(isNarrow && showCardToggle)) setViewMode(layout.default_view_mode);
      setPendingDefaultPageSize(layout.default_page_size);
      // ค่าเริ่มต้นแบบขยายได้: เรียง / เรียงรอง / จัดกลุ่ม (ตั้งเฉพาะตอนยังไม่มีค่าเดิม → Saved View override ได้)
      const s = layout.settings ?? null;
      setLayoutSettings(s);
      if (s?.default_sort?.column) {
        const srt = [{ id: s.default_sort.column, desc: s.default_sort.dir === "desc" }];
        if (s.secondary_sort?.column) srt.push({ id: s.secondary_sort.column, desc: s.secondary_sort.dir === "desc" });
        setSorting((prev) => (prev.length ? prev : srt));
      }
      if (s?.group_by) setGroupBy((prev) => prev ?? s.group_by ?? null);
      layoutAppliedRef.current = true;
      try { if (layoutKey && layoutVer) localStorage.setItem(layoutKey, layoutVer); } catch { /* ignore */ }
    };

    // SWR: revisit → apply ของเก่าทันที (bootstrap ไม่ต้องรอ network) แล้ว revalidate เงียบ ๆ
    const swKey = `tl:${tableId}`;
    const cached = peekSWR<LayoutData>(swKey);
    if (cached) { applyLayout(cached); setLayoutReady(true); }
    (async () => {
      try {
        const res = await apiFetch(`/api/table-layouts?table_id=${encodeURIComponent(tableId)}`);
        const json = await res.json();
        const layout = json.data as LayoutData | null;
        if (cancelled || !layout) return;
        mutateSWR(swKey, layout);
        if (!layoutAppliedRef.current) applyLayout(layout);   // ยังไม่เคย apply (ไม่มี cache) → apply ของสด
      } catch { /* silent — fallback to component defaults */ }
      finally { if (!cancelled) setLayoutReady(true); }   // ปลดล็อก bootstrap แม้ไม่มี/โหลด layout ไม่ได้
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  // ปุ่ม "reset to admin default" — เคลียร์ localStorage ของ table + reload page
  const resetToAdminDefault = useCallback(() => {
    if (!tableId) return;
    if (!confirm("รีเซ็ตกลับเป็น default ของระบบ? — การปรับแต่งของคุณ (columns, filter, density) จะหาย")) return;
    try {
      // clear ทุก key ที่เกี่ยวข้องกับ table นี้
      const prefix1 = `erp-dt-${tableId}`;
      const prefix2 = `erp-card-cfg-${tableId}`;
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith(prefix1) || k === prefix2) localStorage.removeItem(k);
      });
    } catch { /* ignore */ }
    window.location.reload();
  }, [tableId]);
  const [showCardCfg, setShowCardCfg] = useState(false);

  // auto-detect default card config
  const autoCardConfig = useMemo<CardConfig>(() => {
    const cols = columns.map(c => {
      const id = String((c as unknown as Record<string, unknown>).accessorKey ?? (c as unknown as Record<string, unknown>).id ?? "");
      return { id, header: typeof c.header === "string" ? c.header : id, type: c.meta?.type };
    }).filter(c => c.id);
    const imageCol = cols.find(c => c.type === "image")?.id;
    const nameCol  = cols.find(c => /name|title|ชื่อ|หัวข้อ/i.test(c.id) || c.header.includes("ชื่อ"))?.id ?? cols[0]?.id;
    const skuCol   = cols.find(c => /sku|number|code|เลขที่/i.test(c.id) || c.header.includes("SKU"))?.id;
    return { primary: nameCol, subtitle: skuCol !== nameCol ? skuCol : undefined, image: imageCol, badges: [], metrics: [], lines: [] };
  }, [columns]);

  // โหลด config จาก localStorage (per tableId) → fallback prop → auto-detect
  const cardCfgKey = tableId ? `erp-card-cfg-${tableId}` : null;
  const [cardCfg, setCardCfg] = useState<CardConfig>(() => {
    if (cardCfgKey) {
      try { const s = localStorage.getItem(cardCfgKey); if (s) return JSON.parse(s); } catch { /* ignore */ }
    }
    return cardConfig ?? autoCardConfig;
  });
  const persistCardCfg = (c: CardConfig) => {
    setCardCfg(c);
    if (cardCfgKey) { try { localStorage.setItem(cardCfgKey, JSON.stringify(c)); } catch { /* ignore */ } }
  };
  // config ที่ใช้ render จริง — ถ้า cardCfg ไม่มี primary (เช่น auto ตอนคอลัมน์ยังโหลดไม่เสร็จ → ค้างว่าง)
  // ให้ fallback ไป autoCardConfig สด (useMemo ตามคอลัมน์) → การ์ดมีหัวข้อ/ข้อมูลเสมอ ไม่ว่างเปล่า
  const effCardCfg: CardConfig = cardCfg && cardCfg.primary ? cardCfg : autoCardConfig;

  // ---- Core state ----
  const [sorting,          setSorting]         = useState<SortingState>([]);
  const [columnFilters,    setColumnFilters]    = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection,     setRowSelection]     = useState<RowSelectionState>({});
  // หน้าที่เรียกสั่งล้างที่ติ๊กไว้ (เช่น หลังคำสั่งหลายรายการสำเร็จ — แถวเดิมอาจหายจากรายการไปแล้ว)
  useEffect(() => { if (selectionResetKey) setRowSelection({}); }, [selectionResetKey]);
  const [columnSizing,     setColumnSizing]     = useState<ColumnSizingState>({});  // resize
  const [columnOrder,      setColumnOrder]       = useState<ColumnOrderState>([]);   // reorder
  const [columnPinning,    setColumnPinning]     = useState<ColumnPinningState>({ left: [], right: [] });
  // Σ แถวรวมยอดท้ายตาราง (ปุ่มบนแถบเครื่องมือ · 2026-11-17) — รวม/เฉลี่ยคอลัมน์ตัวเลขที่ "เห็นอยู่" เท่านั้น (คอลัมน์ไม่มีสิทธิ์ถูกซ่อนแล้ว)
  //   กดช่องรวม = สลับ รวม → เฉลี่ย → ไม่แสดง · จำต่อตาราง (tableId) ในเครื่อง
  const totalsKey = tableId ? `erp-dt-${tableId}-totals` : null;
  const [showTotals, setShowTotals] = useState(false);
  const [totalModes, setTotalModes] = useState<Record<string, TotalMode | "off">>({});
  useEffect(() => {
    if (!totalsKey) return;
    try { const o = JSON.parse(localStorage.getItem(totalsKey) ?? "null"); if (o) { setShowTotals(!!o.on); setTotalModes(o.modes ?? {}); } else if (defaultTotals) setShowTotals(true); } catch { /* ignore */ }
  }, [totalsKey, defaultTotals]);
  useEffect(() => { if (!totalsKey && defaultTotals) setShowTotals(true); }, [totalsKey, defaultTotals]);
  const saveTotals = (on: boolean, modes: Record<string, TotalMode | "off">) => {
    setShowTotals(on); setTotalModes(modes);
    if (totalsKey) { try { localStorage.setItem(totalsKey, JSON.stringify({ on, modes })); } catch { /* ignore */ } }
  };
  const [colDrag,          setColDrag]           = useState<string | null>(null);    // header drag
  // คำค้น: หน้าคุมเอง (prop search) หรือตารางเก็บเอง (ค่าเดิม) — setGlobalSearch แจ้งหน้าด้วยเสมอ
  const [innerSearch,      setInnerSearch]      = useState("");
  const searchControlled = searchProp !== undefined;
  const globalSearch = searchControlled ? searchProp : innerSearch;
  const onSearchChangeRef = useRef(onSearchChange);
  onSearchChangeRef.current = onSearchChange;
  const setGlobalSearch = useCallback((q: string) => {
    if (!searchControlled) setInnerSearch(q);
    onSearchChangeRef.current?.(q);
  }, [searchControlled]);
  // 🎙️ ผู้ช่วยเสียง "ค้นในหน้านี้" — ตารางกลางรับคำค้นจากเสียงได้ทุกหน้า (ชั้น 2 · components/voice-assistant/page-handlers)
  useVoiceHandler("search_here", (q) => setGlobalSearch(q));
  const [activeView,       setActiveView]       = useState(views[0]?.id ?? "all");
  const [showColumnMgr,    setShowColumnMgr]    = useState(false);
  const [actionSettings,   setActionSettings]   = useState<Record<string, RowActionSetting>>({});
  const [copiedField,      setCopiedField]      = useState<string | null>(null);  // F1: คัดลอกชื่อ field จริง
  const [exportOpen,       setExportOpen]       = useState(false);
  const [exporting,        setExporting]        = useState(false);  // กำลังดึงข้อมูลทุกหน้าเพื่อ export (server mode)
  const [rowMenu,          setRowMenu]          = useState<{ row: T; x: number; y: number } | null>(null);
  const [mounted,          setMounted]          = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const actionStorageKey = getRowActionStorageKey(tableId, exportEntityType, exportFilename);
  const actionOptions = useMemo(() => rowActions.map((action, index) => {
    const id = action.id || String(action.label || `action-${index}`);
    return {
      ...action,
      id,
      defaultIconKey: action.iconKey ?? "more",
    };
  }), [rowActions]);

  // ลายเซ็น string ของชุด action (คงที่ตามเนื้อหา) — ใช้เป็น dep แทน object actionOptions
  // กัน effect รันซ้ำทุก render เมื่อ rowActions ถูกส่งเป็น array ใหม่ทุกครั้ง (default [] / inline)
  // ไม่งั้น setActionSettings(object ใหม่) → re-render → effect รันอีก = วนไม่จบ (หน้าค้าง)
  const actionSig = actionOptions.map((a) => a.id).join("|");

  useEffect(() => {
    if (actionOptions.length === 0) { setActionSettings({}); return; }
    let alive = true;
    const localSettings = loadRowActionSettings(actionStorageKey, actionOptions);
    const tableKey = normalizeRowActionTableKey(tableId || exportEntityType || exportFilename);
    const swKey = tableKey ? `ras:${tableKey}` : "";
    // SWR: revisit → ใช้ค่าที่แคชไว้ทันที (ไม่ต้องรอ network) แล้ว revalidate เงียบ ๆ
    const cached = swKey ? peekSWR<Record<string, RowActionSetting>>(swKey) : undefined;
    setActionSettings(cached ? { ...localSettings, ...cached } : localSettings);
    if (!swKey) return () => { alive = false; };

    apiFetch(`/api/row-action-settings?key=${encodeURIComponent(tableKey)}`)
      .then((res) => res.ok ? res.json() : null)
      .then((json) => {
        if (!alive || !json?.settings) return;
        const settings = json.settings as Record<string, RowActionSetting>;
        mutateSWR(swKey, settings);
        setActionSettings({ ...localSettings, ...settings });
      })
      .catch(() => {});

    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionSig, actionStorageKey, tableId, exportEntityType, exportFilename]);

  const inlineRowActions = useMemo(
    () => actionOptions.filter((action) => actionSettings[action.id]?.placement === "inline"),
    [actionOptions, actionSettings],
  );
  const menuRowActions = useMemo(
    () => actionOptions.filter((action) => (actionSettings[action.id]?.placement ?? "menu") === "menu"),
    [actionOptions, actionSettings],
  );
  const activeRowActions = useMemo(
    () => actionOptions.filter((action) => (actionSettings[action.id]?.placement ?? "menu") !== "hidden"),
    [actionOptions, actionSettings],
  );

  // ---- Filter state ----
  const [colFilterValues, setColFilterValues] = useState<Record<string, ColumnFilterValue>>({});
  const [showFilterPanel, setShowFilterPanel] = useState(false);

  // ---- Drawer state ----
  const [drawerRow,  setDrawerRow]  = useState<T | null>(null);
  const [showDrawer, setShowDrawer] = useState(false);

  // ---- Bulk edit state ----
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkAllOpen,  setBulkAllOpen]  = useState(false);  // แก้ทั้งหมดที่ตรงตัวกรอง (server mode)

  // ---- Inline edit state ----
  const [editCell,  setEditCell]  = useState<{ rowId: string; colId: string } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  // ---- Server-side state ----
  const [srvRows,     setSrvRows]     = useState<T[]>([]);
  const [srvTotal,    setSrvTotal]    = useState(0);
  const [srvError,    setSrvError]    = useState(false);   // โหลด (server mode) พลาด + ไม่มีของเก่า → โชว์ "โหลดพลาด" แทน "ไม่พบข้อมูล"
  // เริ่มเป็น true ใน server mode → โชว์ skeleton ต่อเนื่องตั้งแต่ mount จนข้อมูลรอบแรกมา (ไม่มีตารางเปล่าแวบ)
  const [srvLoading,  setSrvLoading]  = useState(isServer);
  // เฟส 4 (แบบ A): batch ใหญ่สำหรับจัดกลุ่ม server mode
  const [srvGroupRows,    setSrvGroupRows]    = useState<T[]>([]);
  const [srvGroupLoading, setSrvGroupLoading] = useState(false);
  const [srvGroupCapped,  setSrvGroupCapped]  = useState(false);
  const [srvPage,     setSrvPage]     = useState(0);   // 0-based
  const [srvPageSize, setSrvPageSize] = useState(initialPageSize);
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // debounce search (server mode)
  useEffect(() => {
    if (!isServer) return;
    const t = setTimeout(() => setDebouncedSearch(globalSearch), 400);
    return () => clearTimeout(t);
  }, [globalSearch, isServer]);

  // F27: serialize filter values → stable dep + ส่งเฉพาะ filter ที่ active
  const activeServerFilters = useMemo(() => {
    const out: Record<string, ColumnFilterValue> = {};
    // system view tab (เปิดอยู่/ปิดอยู่) → ส่งเป็น server filter (server mode กรองฝั่งจอไม่ได้)
    const sv = views.find(v => v.id === activeView)?.serverFilter;
    if (sv) for (const [k, v] of Object.entries(sv)) out[k] = v;
    // ตัวกรองที่ user เลือกเอง — ทับ system view ได้ถ้าเป็น field เดียวกัน
    for (const [k, v] of Object.entries(colFilterValues)) {
      if (isColFilterActive(v)) out[k] = v;
    }
    return out;
  }, [colFilterValues, views, activeView]);
  const filtersKey = JSON.stringify(activeServerFilters);

  // reset to page 1 เมื่อ search/filter เปลี่ยน
  useEffect(() => { if (isServer) setSrvPage(0); }, [debouncedSearch, filtersKey, isServer]);

  // fetch จาก server
  // F-flicker: debounce 120ms — ตอนโหลดครั้งแรก deps หลายตัว (saved-view, layout, search)
  // ทยอยเปลี่ยนติดๆ กัน ทำให้ยิง fetch 4 รอบ = ตารางกระพริบ → รวบให้เหลือรอบเดียว
  // ของกลาง refresh-bus: ปิด Popup/Drawer หลังมีการแก้ → บังคับตาราง (server mode) โหลดสด
  const [busRefresh, setBusRefresh] = useState(0);
  useEffect(() => subscribeRefresh(() => setBusRefresh((x) => x + 1)), []);
  const effRefreshKey = serverRefreshKey + busRefresh;

  const prevRefreshRef = useRef(effRefreshKey);
  useEffect(() => {
    if (!isServer || !serverFetch) return;
    // ไม่รอ bootstrap แล้ว — ดึงข้อมูลทันทีขนานกับการโหลดตั้งค่า (เร็วขึ้น) ·
    // ถ้ามุมมอง/เลย์เอาต์เริ่มต้นมาเปลี่ยนค่าเรียง/กรองทีหลัง debounce 120ms จะรวบ/ยิงใหม่ให้เอง
    let active = true;
    const sort = sorting[0];
    const params = {
      page: srvPage + 1, pageSize: srvPageSize, search: debouncedSearch,
      sortBy: sort?.id ?? null, sortDir: sort ? (sort.desc ? "desc" : "asc") as "desc" | "asc" : null,
      filters: activeServerFilters,
    };
    // SWR: แคชผลตามชุดพารามิเตอร์ (หน้า/เรียง/ค้นหา/กรอง) → กลับเข้าหน้าเดิมโชว์ของเก่าทันที แล้ว revalidate เงียบ ๆ
    const cacheKey = tableId
      ? `dt:${tableId}:${JSON.stringify([params.page, params.pageSize, params.search, params.sortBy, params.sortDir, filtersKey])}`
      : null;
    // หลังบันทึก/ลบ (serverRefreshKey หรือกริ่งกลางเปลี่ยน) → บังคับโหลดสด + ล้างแคชทุกหน้าของตารางนี้ (กันเห็นของเก่าหลังแก้)
    const forceFresh = effRefreshKey !== prevRefreshRef.current;
    prevRefreshRef.current = effRefreshKey;
    if (forceFresh && tableId) invalidateSWR(`dt:${tableId}:`);
    const cached = (!forceFresh && cacheKey) ? peekSWR<{ rows: T[]; total: number }>(cacheKey) : undefined;
    if (cached) { setSrvRows(cached.rows); setSrvTotal(cached.total); setSrvLoading(false); }  // โชว์ของเก่าทันที (ไม่ขึ้น skeleton)
    else setSrvLoading(true);
    const t = setTimeout(() => {
      if (!active) return;
      serverFetch(params)
        .then(r => { if (!active) return; setSrvRows(r.rows); setSrvTotal(r.total); setSrvError(false); if (cacheKey) mutateSWR(cacheKey, r); })
        .catch(() => { if (active && !cached) { setSrvRows([]); setSrvTotal(0); setSrvError(true); } })   // มีของเก่าอยู่ → คงไว้ ไม่ล้างเป็นว่าง · ไม่มี → ตั้งธง error (ไม่โชว์เป็น "ไม่พบข้อมูล")
        .finally(() => { if (active) setSrvLoading(false); });
    }, cached ? 0 : 120);   // มีของเก่าแล้ว → revalidate ทันที ; ไม่มี → debounce 120ms กันยิงรัว
    return () => { active = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isServer, serverFetch, srvPage, srvPageSize, debouncedSearch, sorting, effRefreshKey, filtersKey, tableId]);

  // เฟส 4 (แบบ A): server mode + จัดกลุ่ม → ดึง batch ใหญ่ (cap) มาจัดกลุ่มในจอ
  useEffect(() => {
    if (!isServer || !serverFetch || !groupBy) { setSrvGroupRows([]); setSrvGroupCapped(false); return; }
    let active = true;
    setSrvGroupLoading(true);
    const sort = sorting[0];
    const t = setTimeout(() => {
      if (!active) return;
      serverFetch({
        page: 1, pageSize: 3000, search: debouncedSearch,
        sortBy: sort?.id ?? null, sortDir: sort ? (sort.desc ? "desc" : "asc") : null,
        filters: activeServerFilters,
      })
        .then(r => { if (active) { setSrvGroupRows(r.rows); setSrvGroupCapped(r.total > r.rows.length); } })
        .catch(() => { if (active) { setSrvGroupRows([]); setSrvGroupCapped(false); } })
        .finally(() => { if (active) setSrvGroupLoading(false); });
    }, 120);
    return () => { active = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isServer, serverFetch, groupBy, debouncedSearch, sorting, effRefreshKey, filtersKey]);

  // ---- Saved Views (Supabase — owner-based, ข้ามเครื่อง) ----
  const [userViews, setUserViews] = useState<StoredView[]>([]);
  const [savingView,    setSavingView]    = useState(false);
  const [saveViewName,  setSaveViewName]  = useState("");
  const [saveViewVis,   setSaveViewVis]   = useState<"personal" | "team">("personal");
  const [saveViewDefault, setSaveViewDefault] = useState(false);   // แบบ A: ตั้งเป็นค่าเริ่มต้นเลย
  const saveInputRef = useRef<HTMLInputElement>(null);

  // โหลด views จาก Supabase (ต้อง login) — SWR: revisit ใช้ของเก่าทันที (bootstrap ไม่ต้องรอ network)
  const fetchUserViews = useCallback(async () => {
    if (!tableId) return;
    const swKey = `sv:${tableId}`;
    const cachedViews = peekSWR<StoredView[]>(swKey);
    if (cachedViews) { setUserViews(cachedViews); setViewsReady(true); }   // revisit: มาทันที
    try {
      const res = await apiFetch(`/api/saved-views?table_id=${encodeURIComponent(tableId)}`);
      const json = await res.json();
      const rows = (json.data ?? []) as {
        id: string; label: string; config: Record<string, unknown>;
        visibility?: "personal" | "team" | "system"; is_default?: boolean; owner_name?: string | null;
      }[];
      const mapped: StoredView[] = rows.map(r => ({
        id: r.id, label: r.label,
        baseViewId:       (r.config.baseViewId as string) ?? "all",
        colFilterValues:  (r.config.colFilterValues as Record<string, ColumnFilterValue>) ?? {},
        globalSearch:     (r.config.globalSearch as string) ?? "",
        columnVisibility: (r.config.columnVisibility as VisibilityState) ?? {},
        groupBy:          (r.config.groupBy as string | null) ?? null,
        columnOrder:      r.config.columnOrder as string[] | undefined,
        columnSizing:     r.config.columnSizing as Record<string, number> | undefined,
        columnPinning:    r.config.columnPinning as { left?: string[]; right?: string[] } | undefined,
        sorting:          r.config.sorting as { id: string; desc: boolean }[] | undefined,
        density:          r.config.density as "normal" | "compact" | undefined,
        pageSize:         r.config.pageSize as number | undefined,
        viewMode:         r.config.viewMode as "table" | "cards" | undefined,
        rowColorRules:    r.config.row_color_rules as RowColorRule[] | undefined,
        tableHeight:      normalizeTableHeight(r.config.tableHeight),
        visibility:       r.visibility ?? "personal",
        is_default:       r.is_default ?? false,
        owner_name:       r.owner_name ?? null,
      }));
      setUserViews(mapped);
      mutateSWR(swKey, mapped);
    } catch { /* ignore */ }
    finally { setViewsReady(true); }   // ปลดล็อก bootstrap แม้ไม่มี/โหลด views ไม่ได้
  }, [tableId]);

  useEffect(() => { fetchUserViews(); }, [fetchUserViews]);

  // apply มุมมองเริ่มต้น "ทันทีที่ views โหลดเสร็จ" (ครั้งเดียว) — แยกจาก gate ของ fetch
  // → คอลัมน์ถูกตั้งตาม default view เสมอ แม้ fetch จะถูกปลดล็อกด้วย timeout ก่อนหน้า
  //   (กันอาการ "บางทีโชว์ทุก field" ตอน config โหลดช้า)
  useEffect(() => {
    if (defaultViewAppliedRef.current || !viewsReady) return;
    defaultViewAppliedRef.current = true;
    const def = userViews.find(v => v.is_default);
    if (def) applyUserView(def);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewsReady]);

  // Gate: รอ config ที่มีผลต่อ "คำสั่ง query" (ตัวกรอง/เรียง จาก layout+view) มาครบก่อนยิง fetch รอบเดียว
  // + safety timeout: ถ้า config ช้า/แขวน บังคับยิงหลัง 4 วิ (ไม่ค้างถาวร) — ตอนนั้น default view มัก apply แล้ว
  useEffect(() => {
    if (bootstrapped) return;
    if (layoutReady && viewsReady) { setBootstrapped(true); return; }
    const t = setTimeout(() => setBootstrapped(true), 4000);
    return () => clearTimeout(t);
  }, [layoutReady, viewsReady, bootstrapped]);

  // ---- Auto-detect fields from data not in defined columns ----
  const definedColumnKeys = useMemo(() => new Set(
    columns.map(c => String(
      (c as unknown as Record<string, unknown>).accessorKey ??
      (c as unknown as Record<string, unknown>).id ?? ""
    )).filter(k => k)
  ), [columns]);

  const extraDataKeys = useMemo(() => {
    if (data.length === 0) return [];
    return Object.keys(data[0] as Record<string, unknown>)
      .filter(k => !definedColumnKeys.has(k));
  }, [data, definedColumnKeys]);

  // Registry lookup map
  const registryMap = useMemo(() => {
    const m: Record<string, FieldRegistryEntry> = {};
    fieldRegistry.forEach(f => { m[f.field_key] = f; });
    return m;
  }, [fieldRegistry]);

  // Auto-generated columns for extra data keys (hidden by default)
  // ใช้ field_label / group_key / ui_type จาก Field Registry ถ้ามี
  const autoColumnDefs = useMemo<ColumnDef<T>[]>(() => {
    return extraDataKeys.map(key => {
      const reg = registryMap[key];
      return {
        id: key,
        accessorKey: key,
        header: reg?.field_label ?? key,
        size: reg?.col_width ?? 150,
        meta: {
          group:        reg?.group_key ?? "Supabase Fields",
          filterable:   reg?.is_filterable ?? false,
          filterType:   reg ? uiTypeToFilterType(reg.ui_type) : undefined,
        },
        cell: buildRegistryCell(reg?.ui_type ?? "text", key),
      } as ColumnDef<T>;
    });
  }, [extraDataKeys, registryMap]);

  // Registry fields NOT in data → แสดงใน Column Manager แบบ "ยังไม่มีใน API"
  const registryOnlyFields = useMemo<FieldRegistryEntry[]>(() => {
    return fieldRegistry.filter(f =>
      !definedColumnKeys.has(f.field_key) &&
      !extraDataKeys.includes(f.field_key) &&
      !f.is_sensitive
    );
  }, [fieldRegistry, definedColumnKeys, extraDataKeys]);

  // Merge user columns + auto columns
  const allDefinedColumns = useMemo(() => [...columns, ...autoColumnDefs], [columns, autoColumnDefs]);

  // Hide auto-detected columns by default (once on first detection)
  const autoHiddenRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const extraSet = new Set(extraDataKeys);
    const newKeys = extraDataKeys.filter(k => !autoHiddenRef.current.has(k));
    // แก้ race: คีย์ที่เรา "auto-ซ่อน" ไว้ตอน columns ยังโหลดไม่เสร็จ (registry มาทีหลัง data)
    // เมื่อกลายเป็นคอลัมน์จริงแล้ว (หลุดจาก extra) ต้องคืนให้โชว์ ไม่งั้นคอลัมน์หายถาวร
    const recovered = [...autoHiddenRef.current].filter(k => !extraSet.has(k));
    if (newKeys.length === 0 && recovered.length === 0) return;
    newKeys.forEach(k => autoHiddenRef.current.add(k));
    recovered.forEach(k => autoHiddenRef.current.delete(k));
    setColumnVisibility(prev => {
      const updated = { ...prev };
      let changed = false;
      newKeys.forEach(k => {
        if (!(k in updated)) { updated[k] = false; changed = true; }
      });
      recovered.forEach(k => {
        // คืนเฉพาะที่ยังเป็น false (เราซ่อนเอง) — ถ้าผู้ใช้ตั้งโชว์เองไว้แล้วไม่ต้องแตะ
        if (updated[k] === false) { delete updated[k]; changed = true; }
      });
      return changed ? updated : prev;
    });
  }, [extraDataKeys]);

  // ---- Filterable fields (auto-build from column meta) ----
  const filterableFromColumns = useMemo<FilterableField[]>(() => {
    // F27: server mode ก็ใช้ filter ได้ (ส่งไปกรองที่ server)
    // หมายเหตุ: การกรอง "ไม่ผูก" กับการโชว์คอลัมน์ — field ที่ตั้ง filterable ต้องขึ้นเป็นตัวกรองเสมอ
    // แม้คอลัมน์จะถูกซ่อน (เช่น เพศ/สัญชาติ ที่เลือกผ่านปุ่ม "เลือก field กรอง") ไม่งั้นติ๊กแล้วไม่โผล่
    return columns.reduce<FilterableField[]>((acc, col) => {
      if (!col.meta?.filterable) return acc;
      const colId = String(
        (col as unknown as Record<string, unknown>).accessorKey ??
        (col as unknown as Record<string, unknown>).id ?? ""
      );
      if (!colId) return acc;
      const label = typeof col.header === "string" ? col.header : (col.meta.filterLabel ?? colId);
      const type: FilterFieldType = col.meta.filterOptions ? "select"
        : (col.meta.filterType ?? inferFilterType(colId, data as Record<string, unknown>[]));
      acc.push({ key: colId, label, type, options: col.meta.filterOptions });
      return acc;
    }, []);
  }, [columns, data]);

  const activeFilterCount = useMemo(
    () => filterableFromColumns.filter(f => isColFilterActive(colFilterValues[f.key])).length,
    [filterableFromColumns, colFilterValues]
  );

  const setColFilter = (key: string, val: ColumnFilterValue) =>
    setColFilterValues(prev => ({ ...prev, [key]: val }));

  const clearColFilters = () => setColFilterValues({});

  // ---- Saved views helpers (Supabase) ----
  const saveView = async () => {
    if (!saveViewName.trim() || !tableId) return;
    // แบบ A: เก็บหน้าตาตารางครบ
    const config = {
      baseViewId: activeView, colFilterValues, globalSearch, columnVisibility, groupBy,
      // เก็บเฉพาะลำดับคอลัมน์ข้อมูล (ไม่เก็บ __select__/__actions__ — บังคับตำแหน่งคงที่อยู่แล้ว)
      columnOrder: columnOrder.filter((id) => id !== "__select__" && id !== "__actions__"),
      columnSizing, columnPinning, sorting, density, viewMode,
      pageSize: isServer ? srvPageSize : table.getState().pagination.pageSize,
      tableHeight: userHeight,   // ความสูงกรอบตาราง (null = ไม่ผูก ใช้ค่าของแต่ละคน)
    };
    const res = await apiFetch("/api/saved-views", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ table_id: tableId, label: saveViewName.trim(), visibility: saveViewVis, config }),
    });
    const j = await res.json().catch(() => ({}));
    // ติ๊ก "ตั้งเป็นค่าเริ่มต้น" → PATCH view ที่เพิ่งสร้าง (clear default ตัวอื่นให้อัตโนมัติ)
    const newId = typeof j.data === "string" ? j.data : (j.data?.id as string | undefined);
    if (saveViewDefault && newId) {
      await apiFetch(`/api/saved-views?id=${newId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_default: true }),
      }).catch(() => {});
    }
    setSavingView(false); setSaveViewName(""); setSaveViewVis("personal"); setSaveViewDefault(false);
    await fetchUserViews();
  };

  const deleteUserView = async (id: string) => {
    if (!confirm("ลบ view นี้?")) return;
    await apiFetch(`/api/saved-views?id=${id}`, { method: "DELETE" });
    await fetchUserViews();
  };

  // Toggle default flag — clear default ของ view อื่นใน table+owner เดียวกัน
  const setDefaultView = async (id: string, makeDefault: boolean) => {
    await apiFetch(`/api/saved-views?id=${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_default: makeDefault }),
    });
    await fetchUserViews();
  };

  const applyUserView = (view: StoredView) => {
    setActiveView(view.baseViewId);
    setColFilterValues(view.colFilterValues ?? {});
    setGlobalSearch(view.globalSearch ?? "");
    setColumnVisibility(view.columnVisibility ?? {});
    if (view.columnVisibility && Object.keys(view.columnVisibility).length) viewColsAppliedRef.current = true;
    setGroupBy(view.groupBy ?? null);   // เฟส 3: คืนค่าการจัดกลุ่ม
    setCollapsedGroups(new Set());
    // แบบ A: คืนหน้าตาตารางครบ (ถ้ามีเก็บไว้)
    if (view.columnOrder) setColumnOrder(view.columnOrder);
    if (view.columnSizing) setColumnSizing(view.columnSizing);
    if (view.columnPinning) setColumnPinning(view.columnPinning);
    if (view.sorting) setSorting(view.sorting);
    if (view.density) setDensity(view.density);
    if (view.viewMode && !(isNarrow && showCardToggle && view.viewMode === "table")) setViewMode(view.viewMode);   // มือถือ: มุมมองที่บันทึกจากจอคอมเป็น "ตาราง" ไม่ทับการ์ด
    if (view.pageSize) setPendingDefaultPageSize(view.pageSize);
    { const h = normalizeTableHeight(view.tableHeight); if (h) applyUserHeight(h); }   // มุมมองมีความสูง → ใช้ + จำ
    setViewRowColorRules(view.rowColorRules ?? null);   // มีกฎสีของมุมมอง → ใช้ทับ · ไม่มี → กลับไปใช้ค่าระดับตาราง
    setRowSelection({});
  };

  // ---- Row click ----
  const handleRowClick = (row: T) => {
    if (drawerContent) { setDrawerRow(row); setShowDrawer(true); }
    onRowClick?.(row);
  };
  const isRowClickable = !!(drawerContent || onRowClick);

  // ---- Filtered data ----
  const filteredData = useMemo(() => {
    if (isServer) return groupBy ? srvGroupRows : srvRows;   // server: จัดกลุ่ม=ใช้ batch ใหญ่, ปกติ=หน้าปัจจุบัน
    let d = data;
    const view = views.find(v => v.id === activeView);
    if (view?.filter) d = d.filter(row => view.filter!(row as Record<string, unknown>));

    const activeCFs = filterableFromColumns.filter(f => isColFilterActive(colFilterValues[f.key]));
    if (activeCFs.length > 0) {
      d = d.filter(row => activeCFs.every(field => {
        const fv = colFilterValues[field.key];
        if (!fv) return true;
        const rawVal = (row as Record<string, unknown>)[field.key];
        if (fv.type === "text") return !fv.value || String(rawVal ?? "").toLowerCase().includes(fv.value.toLowerCase());
        if (fv.type === "number") {
          const num = Number(rawVal);
          if (fv.min !== "" && !isNaN(Number(fv.min)) && num < Number(fv.min)) return false;
          if (fv.max !== "" && !isNaN(Number(fv.max)) && num > Number(fv.max)) return false;
          return true;
        }
        if (fv.type === "select") return fv.selected.length === 0 || fv.selected.includes(String(rawVal ?? ""));
        if (fv.type === "boolean") return Boolean(rawVal) === (fv.value === "true");
        return true;
      }));
    }

    if (globalSearch.trim()) {
      const q = globalSearch.trim().toLowerCase(); // ตัดช่องว่างหัว-ท้าย (วางเลขออเดอร์ที่ก๊อปมาติดช่องว่าง = เคยหาไม่เจอ · 2026-12-17)
      d = d.filter(row =>
        (searchableKeys.length > 0 ? searchableKeys : Object.keys(row) as (keyof T)[]).some(
          k => String(row[k] ?? "").toLowerCase().includes(q)
        )
      );
    }
    return d;
  }, [isServer, srvRows, srvGroupRows, groupBy, data, activeView, views, colFilterValues, filterableFromColumns, globalSearch, searchableKeys]);


  // ---- Column building ----
  // แสดง checkbox เลือกแถว เมื่อมี bulk actions หรือ bulk edit
  const hasBulk = bulkActions.length > 0 || (bulkEditFields.length > 0 && !!onBulkEdit);
  const showSelectCol = hasBulk || selectable;
  // เลือกหลายแถว (ของกลาง select-mode): Shift+กด = ทั้งช่วงตามลำดับที่เห็น · ติ๊กแล้วเข้าโหมดเลือกเอง (ไม่มีปุ่ม "เลือก") · มือถือกดค้าง · Ctrl+A
  //   ลำดับแถวรู้ตอนวาดเท่านั้น (จัดกลุ่ม/พับกลุ่ม) → renderOrderRef เติมตอนวาดแถว · ⚠️ ต้องประกาศก่อน withSelectCol (ช่องติ๊กเรียก sm.pick)
  const renderOrderRef = useRef<string[]>([]);
  const selIdSet = useMemo(() => new Set(Object.keys(rowSelection).filter((k) => rowSelection[k])), [rowSelection]);
  const sm = useSelectMode({
    order: () => renderOrderRef.current, selected: selIdSet, enabled: showSelectCol,
    onChange: (next) => setRowSelection(Object.fromEntries([...next].map((k) => [k, true]))),
  });
  const smPick = sm.pick;
  const withSelectCol = useMemo<ColumnDef<T>[]>(() => {
    if (!showSelectCol) return allDefinedColumns;
    return [
      {
        id: "__select__",
        size: 40,
        header: ({ table }) => (
          <input type="checkbox" className="rounded border-slate-300 text-blue-600"
            checked={table.getIsAllPageRowsSelected()}
            ref={el => { if (el) el.indeterminate = table.getIsSomePageRowsSelected(); }}
            onChange={table.getToggleAllPageRowsSelectedHandler()} />
        ),
        cell: ({ row }) => (
          // ของกลาง: กด "รอบ ๆ" checkbox (ทั้งช่อง) ก็ติ๊กได้ — พื้นที่กดกว้างขึ้น · Shift+กด = เลือกทั้งช่วง (select-mode)
          <label onClick={e => { e.stopPropagation(); e.preventDefault(); smPick(row.id, e); }} onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }}
            className="flex items-center justify-center -my-1.5 -mx-2 py-1.5 px-2 cursor-pointer">
            <input type="checkbox" className="rounded border-slate-300 text-blue-600"
              checked={row.getIsSelected()} readOnly />
          </label>
        ),
        enableSorting: false, enableHiding: false,
      },
      ...allDefinedColumns,
    ];
  }, [allDefinedColumns, showSelectCol, smPick]);

  const tableColumns = useMemo<ColumnDef<T>[]>(() => {
    // สรุปท้ายคอลัมน์ (ของกลาง) — ฉีด meta.summary จาก settings.summaries (sum/count/avg)
    const summaries = layoutSettings?.summaries ?? {};
    const injectSummary = (cols: ColumnDef<T>[]): ColumnDef<T>[] => {
      if (Object.keys(summaries).length === 0) return cols;
      return cols.map((c) => {
        const id = String((c as unknown as { accessorKey?: string }).accessorKey ?? c.id ?? "");
        const st = summaries[id];
        if (!st) return c;
        const summary: NonNullable<ColumnDef<T>["meta"]>["summary"] = st === "avg"
          ? (rows: unknown[]) => {
              const nums = (rows as Record<string, unknown>[]).map((r) => Number(r[id])).filter((n) => isFinite(n));
              return nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toLocaleString("th-TH", { maximumFractionDigits: 2 }) : "—";
            }
          : st;
        return { ...c, meta: { ...(c.meta ?? {}), summary } };
      });
    };
    const base = injectSummary(withSelectCol);
    if (activeRowActions.length === 0) return base;
    // ปุ่มมีชื่อ (showLabel) กว้างตามตัวหนังสือ · ไอคอนอย่างเดียว 34px
    const labelWidth = (label: string) => 30 + Math.ceil(label.length * 6.5);
    const inlineWidth = inlineRowActions.reduce((w, a) => w + (a.showLabel ? labelWidth(a.label) : 34), 0);
    const menuWidth = menuRowActions.length > 0 ? (rowMenuLabel ? labelWidth(rowMenuLabel) + 12 : 40) : 0;
    const anyLabel = !!rowMenuLabel || inlineRowActions.some((a) => a.showLabel);
    const variantCls = (v: RowAction<T>["variant"]) =>
      v === "danger" ? "border-red-200 text-red-600 bg-white hover:bg-red-50"
        : v === "success" ? "border-emerald-200 text-emerald-700 bg-white hover:bg-emerald-50"
          : "border-slate-200 text-slate-700 bg-white hover:bg-slate-50";
    return [
      ...base,
      {
        id: "__actions__",
        size: Math.min(anyLabel ? 400 : 320, Math.max(56, inlineWidth + menuWidth + 16)),
        header: () => <span className="text-xs font-medium text-slate-500">จัดการ</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            {inlineRowActions.filter((action) => !action.show || action.show(row.original)).map((action) => (
              <button
                key={action.id}
                onClick={(e) => {
                  e.stopPropagation();
                  action.onClick(row.original);
                }}
                className={`h-7 rounded-md border text-xs font-medium transition-colors inline-flex items-center justify-center ${
                  action.showLabel ? "px-2.5 gap-1 whitespace-nowrap" : "w-7"
                } ${variantCls(action.variant)}`}
                title={action.description || action.label}
                aria-label={action.label}
              >
                {action.icon ?? renderStandardRowActionIcon(actionSettings[action.id]?.iconKey ?? action.iconKey)}
                {action.showLabel && <span>{action.label}</span>}
              </button>
            ))}
            {menuRowActions.some((action) => !action.show || action.show(row.original)) && (
              <button
                onClick={e => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setRowMenu(prev =>
                    prev && prev.row === row.original ? null : { row: row.original, x: r.right, y: r.bottom }
                  );
                }}
                aria-label={rowMenuLabel || "คำสั่งอื่น"}
                className={rowMenuLabel
                  ? "h-7 px-2.5 gap-1 inline-flex items-center rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap transition-colors"
                  : "h-7 w-7 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"}>
                {rowMenuLabel
                  ? <>{rowMenuLabel}<svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6l6 -6" /></svg></>
                  : <IconMoreVertical />}
              </button>
            )}
          </div>
        ),
        enableSorting: false, enableHiding: false,
      },
    ];
  }, [withSelectCol, activeRowActions, inlineRowActions, menuRowActions, layoutSettings, rowMenuLabel]);

  // ของกลาง: บังคับ checkbox (__select__) ซ้ายสุด และปุ่ม ⋮ (__actions__) ขวาสุดเสมอ
  // กัน columnOrder ที่ถูกบันทึก/จัดเรียงไว้ (ซึ่งมักไม่รวมคอลัมน์พิเศษ 2 ตัวนี้)
  // ทำให้ checkbox หลุดไปอยู่ท้ายตาราง
  const effectiveColumnOrder = useMemo<ColumnOrderState>(() => {
    if (!columnOrder.length) return columnOrder;   // ไม่มี order → ใช้ลำดับตาม definition (select แรกอยู่แล้ว)
    const rest = columnOrder.filter((id) => id !== "__select__" && id !== "__actions__");
    return [
      ...(showSelectCol ? ["__select__"] : []),
      ...rest,
      ...(activeRowActions.length > 0 ? ["__actions__"] : []),
    ];
  }, [columnOrder, showSelectCol, activeRowActions]);

  // ---- TanStack Table instance ----
  const table = useReactTable({
    data: filteredData,
    columns: tableColumns,
    columnResizeMode: "onChange",  // column resize
    state: { sorting, columnFilters, columnVisibility, rowSelection, columnSizing, columnOrder: effectiveColumnOrder, columnPinning },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    onColumnSizingChange: setColumnSizing,
    onColumnOrderChange: setColumnOrder,
    onColumnPinningChange: setColumnPinning,
    manualPagination: isServer,
    manualSorting:    isServer,
    manualFiltering:  isServer,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: isServer ? undefined : getSortedRowModel(),
    getFilteredRowModel: isServer ? undefined : getFilteredRowModel(),
    getPaginationRowModel: isServer ? undefined : getPaginationRowModel(),
    // จำการ "ติ๊กเลือก" ด้วย id ของรายการจริง (ไม่ใช่ลำดับแถว) → เปลี่ยนหน้าแล้วการเลือกไม่เด้ง/ไม่หาย
    getRowId: (row, index) => (row.id != null ? String(row.id) : String(index)),
    // ⛔ ห้าม TanStack เด้งกลับหน้า 1 เองเวลา data เปลี่ยน "อ้างอิง" (identity)
    // ค่า default ของ TanStack = เด้งทุกครั้งที่ row model คำนวณใหม่ ซึ่งเกิดง่ายมาก:
    // หน้าแม่ re-render (เปิด drawer/ป๊อปอัป, toast, โหลดข้อมูลใหม่) + prop แบบ inline
    // (เช่น searchableKeys={[...]}) → filteredData เป็น array ใหม่ → เด้งหน้า 1 ทั้งที่ข้อมูลชุดเดิม
    // เราคุมการรีเซ็ตเองด้านล่างแทน (เปลี่ยนคำค้น/ตัวกรอง/มุมมอง เท่านั้น)
    autoResetPageIndex: false,
    initialState: { pagination: { pageSize: initialPageSize } },
  });

  // แจ้งแถวที่แสดงอยู่ออกไป (สำหรับปุ่มเลื่อนรายการในป๊อปอัป) — ตามลำดับที่เห็นบนจอ รวมการเรียงที่ผู้ใช้กดหัวคอลัมน์ (2026-12-14)
  //   getSortedRowModel จำผลไว้ (เปลี่ยนเมื่อข้อมูล/การเรียงเปลี่ยนเท่านั้น) · ไม่เรียง = ลำดับเดิมของ filteredData
  const sortedModel = isServer ? null : table.getSortedRowModel();
  useEffect(() => {
    onVisibleRowsChange?.(sortedModel ? sortedModel.rows.map((r) => r.original) : filteredData);
  }, [sortedModel, filteredData, onVisibleRowsChange]);

  // รีเซ็ตกลับหน้า 1 เฉพาะตอน "ชุดข้อมูลที่เห็นเปลี่ยนจริง" (client mode) — คำค้น / ตัวกรอง / แท็บมุมมอง
  // (server mode มีตัวรีเซ็ตของตัวเองอยู่แล้วที่ setSrvPage(0))
  useEffect(() => {
    if (isServer) return;
    table.setPageIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isServer, globalSearch, filtersKey, activeView]);

  // กันค้างหน้าที่ไม่มีอยู่แล้ว: ข้อมูลหดลง (ลบ/กรอง/โหลดใหม่) แล้วหน้าปัจจุบันเกินหน้าสุดท้าย → เลื่อนมาหน้าสุดท้าย
  useEffect(() => {
    if (isServer) return;
    const pageCount = table.getPageCount();
    const pageIndex = table.getState().pagination.pageIndex;
    if (pageCount > 0 && pageIndex > pageCount - 1) table.setPageIndex(pageCount - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isServer, filteredData]);

  // เก็บ "ข้อมูลแถวที่เลือก" สะสมข้ามหน้า (server mode โหลดทีละหน้า — getSelectedRowModel เห็นแค่หน้าปัจจุบัน)
  // → ตัวเลข "เลือกแล้ว N" + ปุ่ม bulk/จัดกลุ่ม/พิมพ์/export ใช้ของที่เลือกจากทุกหน้ารวมกัน
  const [selectedData, setSelectedData] = useState<Map<string, T>>(new Map());
  useEffect(() => {
    setSelectedData(prev => {
      const next = new Map(prev);
      for (const id of [...next.keys()]) if (!rowSelection[id]) next.delete(id);   // เอาที่ยกเลิกออก
      for (const r of table.getCoreRowModel().rows) if (rowSelection[r.id]) next.set(r.id, r.original);  // เก็บที่เลือกในหน้านี้
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowSelection, data]);

  const selectedRows  = useMemo(() => [...selectedData.values()], [selectedData]);
  const selectedCount = selectedRows.length;
  // เลือกทั้งหมดที่ตรงตัวกรอง (ทุกหน้า · ข้อมูลฝั่งหน้าจอ) / ย้อนกลับเหลือแค่หน้านี้
  const selectAllFiltered = () => setRowSelection(Object.fromEntries(table.getFilteredRowModel().rows.map((r) => [r.id, true])));
  const selectPageOnly = () => setRowSelection(Object.fromEntries(table.getRowModel().rows.map((r) => [r.id, true])));
  // เลือกเกิน BIG_SELECTION รายการแล้วกดคำสั่งหลายรายการ → ยืนยันก่อน (กันกดพลาดทีเดียวหลายพัน)
  const [bigAsk, setBigAsk] = useState<{ label: string; run: () => void } | null>(null);
  const guardBig = (label: string, run: () => void) => { if (selectedCount > BIG_SELECTION) setBigAsk({ label, run }); else run(); };
  // ติ๊กอยู่แล้ว (เดิม) หรืออยู่ในโหมดเลือก = กดแถว = ติ๊ก (ไม่เปิดรายละเอียด)
  const selMode = showSelectCol && sm.mode;
  const cardTick = showSelectCol && (selMode || !hideCardCheckbox || typeof window === "undefined" || !(window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0));
  const rowSelectClick = showSelectCol && (selMode || selectedCount > 0);
  const orderBuf: string[] = [];   // ลำดับแถวที่วาดรอบนี้ (เติมตอนวาดแถว) → Shift+กด / Ctrl+A ใช้
  renderOrderRef.current = orderBuf;

  // จำนวนคอลัมน์ของ skeleton — ตรึงให้นิ่งระหว่างโหลด ไม่ให้เด้งตอน registry/คอลัมน์ทยอยมา (กันกระพริบ)
  // อัปเดตเฉพาะตอน "ไม่โหลด" → ครั้งแรกใช้ค่า fallback 8, โหลดหน้าถัดไปใช้จำนวนคอลัมน์จริง (ตรงกับตาราง)
  const showSkeleton = loading || srvLoading || srvGroupLoading;
  const skeletonColsRef = useRef(8);
  if (!showSkeleton && tableColumns.length > 0) skeletonColsRef.current = tableColumns.length;

  // ---- Freeze header: ให้พื้นที่ตาราง scroll ในตัว (สูงพอดีจอ) → thead sticky ค้างได้จริง ----
  useEffect(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const recalc = () => {
      // ความสูงตามค่าที่ตั้ง (lib/table-height): ผู้ใช้ > ค่าเริ่มต้นผู้ดูแล > พอดีจอ
      // พอดีจอ = scroll ในตัว → หัวตาราง (thead sticky) ค้างจริง · ตารางอยู่ลึก (มีการ์ดข้างบน) ไม่ถูกบีบเหลือ 4 แถวแล้ว
      const top = el.getBoundingClientRect().top;          // ระยะจากบนจอถึงหัวตาราง
      const firstRow = el.querySelector("tbody tr") as HTMLElement | null;
      const head = el.querySelector("thead") as HTMLElement | null;
      const rowH = firstRow?.getBoundingClientRect().height || (density === "compact" ? 34 : 49);
      const headH = head?.getBoundingClientRect().height || 40;
      const pref = userHeight ?? normalizeTableHeight(layoutSettings?.table_height);
      setTableMaxH(resolveTableMaxHeight(pref, { viewportH: window.innerHeight, tableTop: top, rowH, headH }));
    };
    const raf = requestAnimationFrame(recalc);
    window.addEventListener("resize", recalc);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", recalc); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, loading, srvLoading, srvGroupLoading, showFilterPanel, selectedCount, userHeight, layoutSettings, density]);

  // ---- stickyMode="page": หัว/แถวรวมค้างตามการเลื่อนทั้งหน้า (page-sticky.ts) + ล็อกคอลัมน์แรกให้เองเมื่อตารางกว้างกว่าจอ ----
  // ทำงานทั้งมุมตารางและมุมการ์ด (มือถือ) — การ์ดไม่มีหัว/แถวรวม แต่แถบเครื่องมือต้องติดใต้แถบเมนูบนสุด ไม่จมหลังแถบเมนู
  // ---- ความสูง "สูงตามจำนวนแถว" (เลื่อนทั้งหน้า) · เจ้าของเลือกแบบ ก 2026-12-11 ----
  //   หัวคอลัมน์ค้างใต้แถบแอปบนสุด (ใช้ page-sticky ตัวเดิม) · เลื่อนจนแถบเครื่องมือพ้นจอ → แถบบางที่มีปุ่มเลื่อนหน้า + "ขึ้นบนสุด" โผล่ (fixed)
  //   แถบนี้วาง/ซ่อนด้วยโค้ดตรง ๆ ต่อเฟรม (ไม่ re-render ทั้งตาราง) · ประกาศก่อน usePageStickyTable → คำนวณก่อน หัวคอลัมน์จึงต่อใต้แถบได้ในเฟรมเดียวกัน
  const heightAll = !pageSticky && (userHeight ?? normalizeTableHeight(layoutSettings?.table_height))?.mode === "all";
  const stuckBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!heightAll) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const bar = stuckBarRef.current, tb = dtToolbarRef.current, box = tableScrollRef.current;
      if (!bar || !tb || !box) return;
      const topC = topChromeBottom();
      const b = box.getBoundingClientRect();
      const show = tb.getBoundingClientRect().bottom <= topC + 1 && b.bottom > topC + 120 && b.width > 0;
      const disp = show ? "flex" : "none";
      if (bar.style.display !== disp) bar.style.display = disp;
      if (show) {
        const t = `${Math.round(topC)}px`, l = `${Math.round(Math.max(0, b.left))}px`, w = `${Math.round(Math.min(b.width, window.innerWidth))}px`;
        if (bar.style.top !== t) bar.style.top = t;
        if (bar.style.left !== l) bar.style.left = l;
        if (bar.style.width !== w) bar.style.width = w;
      }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    if (tableScrollRef.current) ro?.observe(tableScrollRef.current);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
      if (stuckBarRef.current) stuckBarRef.current.style.display = "none";
    };
  }, [heightAll, viewMode, loading]);
  /** เปลี่ยนหน้าแล้ว ถ้าเลื่อนเลยหัวตารางไปแล้ว → พากลับไปหัวตาราง (ใต้แถบเลื่อนหน้าที่ล็อก) */
  const jumpToTableHead = () => {
    const el = tableScrollRef.current;
    if (!heightAll || !el) return;
    const topC = topChromeBottom();
    if (el.getBoundingClientRect().top >= topC) return;
    el.style.scrollMarginTop = `${Math.round(topC + (stuckBarRef.current?.offsetHeight || 40))}px`;
    el.scrollIntoView({ block: "start" });
  };
  /** ขึ้นบนสุด = กลับไปเห็นแท็บมุมมอง + แถบเครื่องมือเต็ม */
  const jumpToTableTop = () => {
    const el = dtRootRef.current;
    if (!el) return;
    el.style.scrollMarginTop = `${Math.round(topChromeBottom())}px`;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  usePageStickyTable(pageSticky || heightAll, tableScrollRef, dtRootRef, heightAll ? stuckBarRef : dtToolbarRef, { foot: !heightAll });
  useEffect(() => {
    if (!pageSticky || viewMode !== "table" || pinTouchedRef.current || (columnPinning.left?.length ?? 0) > 0) return;
    const el = tableScrollRef.current;
    if (!el) return;
    const check = () => {
      if (pinTouchedRef.current || el.scrollWidth <= el.clientWidth + 4) return;
      const firstData = table.getVisibleLeafColumns().find((c) => !isInternalCol(c.id));
      if (!firstData) return;
      const sel = table.getVisibleLeafColumns().some((c) => c.id === "__select__") ? ["__select__"] : [];
      setColumnPinning((p) => ((p.left?.length ?? 0) > 0 ? p : { left: [...sel, firstData.id], right: p.right ?? [] }));
    };
    const raf = requestAnimationFrame(check);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSticky, viewMode, columnPinning.left?.length, loading]);

  // apply pendingDefaultPageSize หลัง table create
  useEffect(() => {
    if (pendingDefaultPageSize == null) return;
    if (isServer) setSrvPageSize(pendingDefaultPageSize);
    else table.setPageSize(pendingDefaultPageSize);
    setPendingDefaultPageSize(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDefaultPageSize]);

  // Group hidable columns by meta.group for Column Manager
  const groupedHidableColumns = useMemo(() => {
    const map = new Map<string, ReturnType<typeof table.getAllColumns>>();
    table.getAllColumns().filter(c => c.getCanHide()).forEach(col => {
      const group = col.columnDef.meta?.group
        ?? (extraDataKeys.includes(col.id) ? "Supabase Fields" : "ทั่วไป");
      const arr = map.get(group) ?? [];
      arr.push(col);
      map.set(group, arr);
    });
    return map;
  }, [table, extraDataKeys]);

  // ---- Export — ผ่าน service กลาง ----
  // 3 modes: visible (filter + columns ที่แสดง), selected (เฉพาะที่ติ๊ก), filtered_all (ทุก column ของแถวที่กรอง)
  const buildExportColumns = (mode: "visible" | "filtered_all") => {
    const cols = mode === "visible"
      ? table.getVisibleLeafColumns().filter(c => c.id !== "__select__" && c.id !== "__actions__" && !c.columnDef.meta?.noExport)
      : table.getAllLeafColumns().filter(c => c.id !== "__select__" && c.id !== "__actions__" && !c.columnDef.meta?.noExport);
    const mapped = cols.map(c => {
      const reg = fieldRegistry.find(f => f.field_key === c.id);
      const meta = c.columnDef.meta as { permission?: string } | undefined;
      return {
        key: c.id,
        header: reg?.field_label
          ?? (typeof c.columnDef.header === "string" ? (c.columnDef.header as string) : c.id),
        permission: meta?.permission as string | undefined,
      };
    });
    // ใส่คอลัมน์ ID ไว้บนสุดเสมอ → Export ออกไปแก้แล้วนำเข้ากลับ (อัปเดตด้วย ID) ได้
    if (!mapped.some(m => m.key === "id")) mapped.unshift({ key: "id", header: "ID", permission: undefined });
    for (const x of exportExtraColumns ?? []) if (!mapped.some(m => m.key === x.key)) mapped.push({ key: x.key, header: x.header, permission: undefined });
    return mapped;
  };
  // server mode: ดึง "ทุกแถวที่ตรงตัวกรอง" ข้ามหน้า (ไล่ทีละ batch) — ไม่งั้น export ได้แค่หน้าปัจจุบัน
  const fetchAllMatchingRows = async (): Promise<Record<string, unknown>[]> => {
    if (!serverFetch) return [];
    const PAGE = 1000, MAX_ROWS = 50000;   // กันดึงไม่จบ/หน่วงจอ
    const sort = sorting[0];
    const out: Record<string, unknown>[] = [];
    let page = 1;
    while (out.length < MAX_ROWS) {
      const r = await serverFetch({
        page, pageSize: PAGE, search: debouncedSearch,
        sortBy: sort?.id ?? null, sortDir: sort ? (sort.desc ? "desc" : "asc") : null,
        filters: activeServerFilters,
      });
      out.push(...(r.rows as Record<string, unknown>[]));
      if (r.rows.length < PAGE || out.length >= r.total) break;
      page++;
    }
    return out;
  };
  const handleExportMode = async (format: "csv" | "excel", mode: "visible" | "selected" | "filtered_all") => {
    try {
      setExporting(true);
      const expCols = buildExportColumns(mode === "selected" ? "visible" : mode);
      const sourceRows = mode === "selected"
        ? (selectedRows as Record<string, unknown>[])   // ข้ามหน้า (สะสมไว้ใน selectedData)
        : isServer
          ? await fetchAllMatchingRows()                // server: ดึงครบทุกแถวที่ตรงตัวกรองก่อน
          : table.getFilteredRowModel().rows.map(r => r.original as Record<string, unknown>);
      if (sourceRows.length === 0) { setExportOpen(false); return; }
      const { exportTable } = await import("@/lib/export");
      const res = await exportTable({
        format, filename: exportFilename, rows: sourceRows, columns: expCols, can: canCheck,
        context: {
          entityType: exportEntityType ?? exportFilename,
          mode, totalRows: sourceRows.length,
          filterDesc: globalSearch ? `search: ${globalSearch}` : undefined,
        },
      });
      if (res.blocked.length > 0) {
        // ⚠ มีคอลัมน์ที่ user ไม่มีสิทธิ์ — แสดง toast แบบ inline ผ่าน console (ทำต่อใน UI ได้)
        console.warn("[export] blocked columns:", res.blocked);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "export ไม่สำเร็จ");
    } finally {
      setExporting(false);
      setExportOpen(false);
    }
  };

  // ---- Column reorder (drag header) ----
  const reorderColumn = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const current = table.getState().columnOrder.length
      ? [...table.getState().columnOrder]
      : table.getAllLeafColumns().map(c => c.id);
    const fromIdx = current.indexOf(fromId);
    const toIdx   = current.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) return;
    current.splice(fromIdx, 1);
    current.splice(toIdx, 0, fromId);
    table.setColumnOrder(current);
  };

  const isInternalCol = (id: string) => id === "__select__" || id === "__actions__";

  // ---- Inline edit save ----
  const saveInlineEdit = async (row: T, override?: string) => {
    if (!editCell || !onInlineEdit) { setEditCell(null); return; }
    setEditSaving(true);
    try {
      await onInlineEdit(row, editCell.colId, override ?? editValue);
    } finally {
      setEditSaving(false);
      setEditCell(null);
    }
  };

  // ---- ข้อมูลแบ่งหน้า (client + server) — ใช้ร่วมกัน: แถบเลื่อนหน้าใต้ตาราง + แถบที่ล็อกบนจอ (โหมดสูงตามจำนวนแถว) ----
  const pagerState = () => {
    const pageIndex = isServer ? srvPage : table.getState().pagination.pageIndex;
    const pageSize  = isServer ? srvPageSize : table.getState().pagination.pageSize;
    const pageCount = isServer ? Math.max(1, Math.ceil(srvTotal / srvPageSize)) : table.getPageCount();
    const totalRows = isServer ? srvTotal : filteredData.length;
    const goPage = (p: number) => { if (isServer) setSrvPage(p); else table.setPageIndex(p); jumpToTableHead(); };
    const setSize = (s: number) => { if (isServer) { setSrvPageSize(s); setSrvPage(0); } else table.setPageSize(s); };
    const canPrev = pageIndex > 0;
    const canNext = pageIndex < pageCount - 1;
    const rangeStart = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
    const rangeEnd   = Math.min(totalRows, (pageIndex + 1) * pageSize);
    return { pageIndex, pageSize, pageCount, totalRows, goPage, setSize, canPrev, canNext, rangeStart, rangeEnd };
  };

  // ---- Render ----
  return (
    <div ref={dtRootRef} className="flex flex-col h-full">

      {/* Header */}
      {(title || description) && (
        <div className="px-6 py-4 border-b border-slate-200 bg-white">
          {title && <h2 className="text-lg font-semibold text-slate-900">{title}</h2>}
          {description && <p className="text-sm text-slate-500 mt-0.5">{description}</p>}
        </div>
      )}

      {/* ---- View Tabs + Saved Views ---- (server mode: tabs ส่ง filter ให้ server) */}
      {/* แถบพับ (toolbarMore): ปุ่ม + ย้ายไปอยู่ในแถบเครื่องมือ (⋯ / หมุด) → ไม่มีแท็บ = ไม่มีแถวนี้ (โผล่เฉพาะตอนกำลังตั้งชื่อมุมมอง) */}
      {(views.length > 0 || userViews.length > 0 || (tableId && (!toolbarMore || savingView))) && (
        <div className="flex items-center border-b border-slate-200 bg-white px-4 overflow-x-auto gap-0">
          {/* System views (from props) — สไตล์ tab เดียวกับ saved view */}
          {views.map(view => {
            const isActive = activeView === view.id && userViews.every(uv => uv.id !== activeView);
            return (
              <button key={view.id} onClick={() => { setActiveView(view.id); setViewRowColorRules(null); setRowSelection({}); }}
                className={`h-10 px-4 text-sm font-medium border-b-2 whitespace-nowrap transition-colors inline-flex items-center ${
                  isActive
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}>
                {view.label}
              </button>
            );
          })}

          {/* User saved views — สูง h-10 เท่ากับ system views, ดาวกดได้ */}
          {userViews.map(view => {
            const visIcon = view.visibility === "system" ? "star"
                          : view.visibility === "team"   ? "users" : "";
            const visTitle = view.visibility === "system" ? "System view"
                          : view.visibility === "team"   ? `Team view${view.owner_name ? " · " + view.owner_name : ""}`
                          : "View ของฉัน";
            const isActive = activeView === view.baseViewId;
            return (
              <div key={view.id} className="relative group flex-shrink-0 inline-flex items-center">
                <button onClick={() => applyUserView(view)} title={visTitle}
                  className={`h-10 pl-3 pr-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors inline-flex items-center gap-1 ${
                    isActive
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-700"
                  }`}>
                  {visIcon && <span className="text-xs inline-flex"><Icon value={`i:${visIcon}`} /></span>}
                  <span>{view.label}</span>
                </button>
                {/* ดาว — กดสลับ default */}
                <button
                  onClick={(e) => { e.stopPropagation(); setDefaultView(view.id, !view.is_default); }}
                  title={view.is_default ? "ยกเลิก default" : "ตั้งเป็น default view"}
                  className={`h-10 w-6 inline-flex items-center justify-center transition-colors ${
                    view.is_default ? "text-amber-500 hover:text-amber-600" : "text-slate-300 hover:text-amber-500"
                  }`}
                ><Icon value="i:star" strokeWidth={view.is_default ? 2.25 : 1.75} /></button>
                {/* X delete — โผล่ตอน hover */}
                <button onClick={() => deleteUserView(view.id)}
                  title="ลบ view"
                  className="h-10 w-5 inline-flex items-center justify-center text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
                  <IconX />
                </button>
              </div>
            );
          })}

          {/* Save view button or inline input */}
          {tableId && (
            savingView ? (
              <div className="flex items-center gap-1 ml-3 flex-shrink-0">
                <input
                  ref={saveInputRef}
                  value={saveViewName}
                  onChange={e => setSaveViewName(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") saveView(); if (e.key === "Escape") { setSavingView(false); setSaveViewName(""); setSaveViewDefault(false); } }}
                  placeholder="ชื่อ View..."
                  autoFocus
                  className="h-7 w-28 px-2 text-xs border border-blue-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                {canCheck?.("saved_views.share") && (
                  <select value={saveViewVis} onChange={e => setSaveViewVis(e.target.value as "personal" | "team")}
                    title="การมองเห็น"
                    className="h-7 px-1 text-xs border border-blue-300 rounded-md bg-white">
                    <option value="personal">ส่วนตัว</option>
                    <option value="team">ทีม</option>
                  </select>
                )}
                <label className="flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap" title="เปิดหน้านี้ครั้งหน้าจะใช้มุมมองนี้อัตโนมัติ">
                  <input type="checkbox" checked={saveViewDefault} onChange={e => setSaveViewDefault(e.target.checked)} className="rounded border-slate-300" />
                  <Icon value="i:star" />ค่าเริ่มต้น
                </label>
                <button onClick={saveView} className="h-7 px-2 text-xs text-white bg-blue-600 rounded-md hover:bg-blue-700">บันทึก</button>
                <button onClick={() => { setSavingView(false); setSaveViewName(""); setSaveViewDefault(false); }} className="h-7 px-2 text-xs text-slate-500 hover:text-slate-700">ยกเลิก</button>
              </div>
            ) : !toolbarMore && (
              <button onClick={() => setSavingView(true)}
                title="บันทึก View ปัจจุบัน"
                className="ml-2 h-7 w-7 flex-shrink-0 flex items-center justify-center rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors">
                <IconPlus />
              </button>
            )
          )}
        </div>
      )}

      {/* Toolbar — ติดหนึบขอบบน (sticky) ให้ปุ่ม Filter/Columns/Export เห็นตลอด
          top = ความสูงของหัวหน้า (ส่งผ่าน --dt-sticky-top) เพื่อเรียงใต้แถบหัวหน้า ไม่ทับกัน */}
      <div ref={dtToolbarRef} className={`${heightAll ? "relative" : "sticky"} z-30 flex items-center gap-3 ${compactToolbar ? "px-3 py-2" : "px-4 py-3"} bg-white border-b border-slate-200 flex-wrap`}
        style={{ top: "var(--dt-sticky-top, 0px)" }}>
        {!searchControlled && <div className="relative flex-1 min-w-[200px] max-w-xs">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"><IconSearch /></span>
          <input type="text" placeholder={searchPlaceholder} value={globalSearch}
            onChange={e => setGlobalSearch(e.target.value)}
            className="w-full h-8 pl-8 pr-3 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
          {globalSearch && (
            <button onClick={() => setGlobalSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"><IconX /></button>
          )}
        </div>}
        {searchAddon}
        {!compactToolbar && <>
        <div className="flex-1" />

        {/* Filter — F30: โผล่แม้ยังไม่มี field กรอง ถ้ามีปุ่มเลือก field (onSetFilterable) */}
        {(filterableFromColumns.length > 0 || (!!onSetFilterable && (filterFieldOptions?.length ?? 0) > 0)) && (
          <button onClick={() => setShowFilterPanel(!showFilterPanel)}
            className={`flex items-center gap-1.5 h-8 px-3 text-sm border rounded-md transition-colors ${
              showFilterPanel || activeFilterCount > 0
                ? "bg-blue-50 border-blue-300 text-blue-700"
                : "text-slate-600 border-slate-200 bg-white hover:bg-slate-50"
            }`}>
            <IconFilter />
            <span className="hidden sm:inline">Filter</span>
            {activeFilterCount > 0 && (
              <span className="ml-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-blue-600 text-white text-xs font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>
        )}

        {/* 📌 ตรึงคอลัมน์แรก (ชื่อ/รหัส) ไว้ซ้ายตอนเลื่อนขวา · Σ แถวรวมยอด */}
        {(toolShown("pin") || toolShown("sum")) && (() => {
          const pinnedNow = (columnPinning.left?.length ?? 0) > 0;
          const firstData = table.getVisibleLeafColumns().find((c) => !isInternalCol(c.id));
          return (
            <>
              {toolShown("pin") && <button type="button"
                onClick={() => {
                  pinTouchedRef.current = true;
                  if (pinnedNow) { setColumnPinning({ left: [], right: columnPinning.right ?? [] }); return; }
                  if (!firstData) return;
                  const sel = table.getVisibleLeafColumns().some((c) => c.id === "__select__") ? ["__select__"] : [];
                  setColumnPinning({ left: [...sel, firstData.id], right: columnPinning.right ?? [] });
                }}
                title={pinnedNow ? "เลิกตรึงคอลัมน์" : `ตรึงคอลัมน์ "${typeof firstData?.columnDef.header === "string" ? firstData.columnDef.header : firstData?.id ?? ""}" ไว้ซ้ายตอนเลื่อนขวา (ตรึงคอลัมน์อื่นได้ที่ Columns → ปุ่มหมุด)`}
                className={`flex items-center gap-1 h-8 px-2.5 text-sm border rounded-md transition-colors ${pinnedNow ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                <Icon value="i:pin" /><span className="hidden md:inline">{pinnedNow ? "ตรึงอยู่" : "ตรึง"}</span>
              </button>}
              {toolShown("sum") && <button type="button" onClick={() => saveTotals(!showTotals, totalModes)}
                title={showTotals ? "ซ่อนแถวรวมยอด" : "แถวรวมยอดท้ายตาราง (คอลัมน์ตัวเลข · กดช่องรวมเพื่อสลับ รวม/เฉลี่ย)"}
                className={`flex items-center gap-1 h-8 px-2.5 text-sm border rounded-md transition-colors ${showTotals ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                Σ<span className="hidden md:inline">รวม</span>
              </button>}
            </>
          );
        })()}

        {/* Column Manager */}
        {toolShown("cols") && <div className="relative">
          <button onClick={() => setShowColumnMgr(!showColumnMgr)}
            className="flex items-center gap-1.5 h-8 px-3 text-sm text-slate-600 border border-slate-200 rounded-md bg-white hover:bg-slate-50 transition-colors">
            <IconColumns />
            <span className="hidden sm:inline">Columns</span>
            {extraDataKeys.length > 0 && (
              <span className="ml-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-amber-400 text-white text-xs font-bold" title={`${extraDataKeys.length} Supabase fields`}>
                +{extraDataKeys.length}
              </span>
            )}
          </button>

          {/* Column Manager dropdown — grouped */}
          {showColumnMgr && (
            <>
            {/* คลิกรอบนอกเพื่อปิด */}
            <div className="fixed inset-0 z-10" onClick={() => setShowColumnMgr(false)} />
            <div className="absolute right-0 top-10 z-20 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-2 max-h-[420px] overflow-y-auto">
              <div className="px-3 pb-1 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">คอลัมน์</span>
                <button onClick={() => table.getAllColumns().filter(c => c.getCanHide()).forEach(c => c.toggleVisibility(true))}
                  className="text-xs text-blue-600 hover:underline">Reset</button>
              </div>
              <div className="px-3 pb-2 text-[10px] text-slate-400"><Icon value="i:user" /> ปรับเฉพาะของคุณ · ไม่กระทบคนอื่น (ตั้ง default ทั้งระบบที่ &ldquo;ออกแบบหน้า&rdquo;)</div>

              {Array.from(groupedHidableColumns.entries()).map(([groupName, cols]) => (
                <div key={groupName}>
                  {groupedHidableColumns.size > 1 && (
                    <div className="px-3 pt-2 pb-1 flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{groupName}</span>
                      {groupName === "Supabase Fields" && (
                        <span className="text-xs bg-amber-100 text-amber-700 px-1.5 rounded-full">ยังไม่ตั้งค่า</span>
                      )}
                    </div>
                  )}
                  {cols.map(col => (
                    <div key={col.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-50">
                      <label className="flex items-center gap-2 flex-1 cursor-pointer min-w-0">
                        <input type="checkbox" checked={col.getIsVisible()}
                          onChange={col.getToggleVisibilityHandler()}
                          className="rounded border-slate-300 text-blue-600 shrink-0" />
                        <span className="flex flex-col min-w-0">
                          <span className="text-sm text-slate-700 truncate">
                            {typeof col.columnDef.header === "string" ? col.columnDef.header : col.id}
                          </span>
                          {/* ชื่อ field จริงในฐานข้อมูล (เอาไว้บอกตอนดึงข้อมูล) */}
                          <code className="text-[10px] text-slate-400 truncate font-mono">{col.id}</code>
                        </span>
                        {col.columnDef.meta?.filterable && <span className="text-xs text-slate-400 shrink-0" title="filterable"><Icon value="i:filter" /></span>}
                      </label>
                      {/* ปุ่มคัดลอกชื่อ field จริง */}
                      <button
                        onClick={() => { try { navigator.clipboard?.writeText(col.id); setCopiedField(col.id); setTimeout(() => setCopiedField(null), 1200); } catch { /* ignore */ } }}
                        title={`คัดลอกชื่อ field: ${col.id}`}
                        className={`text-xs shrink-0 ${copiedField === col.id ? "text-emerald-600" : "text-slate-300 hover:text-slate-600"}`}>
                        {copiedField === col.id ? <Icon value="i:check" /> : <Icon value="i:copy" />}
                      </button>
                      {/* ปุ่มตรึงคอลัมน์ (pin ซ้าย) */}
                      <button
                        onClick={() => col.pin(col.getIsPinned() === "left" ? false : "left")}
                        title={col.getIsPinned() === "left" ? "ยกเลิกตรึง" : "ตรึงคอลัมน์ (ติดซ้าย)"}
                        className={`text-xs shrink-0 ${col.getIsPinned() === "left" ? "text-blue-600" : "text-slate-300 hover:text-slate-500"}`}>
                        <Icon value="i:pin" />
                      </button>
                    </div>
                  ))}
                  {groupName !== Array.from(groupedHidableColumns.keys()).at(-1) && (
                    <div className="mx-3 my-1 border-t border-slate-100" />
                  )}
                </div>
              ))}

              {/* Registry-only fields (exist in Supabase but not yet in API response) */}
              {registryOnlyFields.length > 0 && (
                <div>
                  <div className="mx-3 my-1 border-t border-slate-100" />
                  <div className="px-3 pt-2 pb-1 flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">ยังไม่มีใน API</span>
                    <span className="text-xs bg-slate-100 text-slate-400 px-1.5 rounded-full">{registryOnlyFields.length}</span>
                  </div>
                  {registryOnlyFields.map(f => (
                    <div key={f.field_key} className="flex items-center gap-2 px-3 py-1.5 opacity-40" title="field นี้มีใน Supabase แต่ยังไม่ได้เพิ่มใน API">
                      <input type="checkbox" disabled className="rounded border-slate-300 w-4 h-4" />
                      <span className="text-sm text-slate-500 flex-1">{f.field_label}</span>
                      <span className="text-xs text-slate-400 bg-slate-50 px-1 rounded">{f.group_key}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="border-t border-slate-100 mt-1 pt-1 px-3 flex items-center justify-between">
                <button onClick={() => setShowColumnMgr(false)} className="text-xs text-slate-500 hover:text-slate-700">ปิด</button>
                {tableId && (
                  <button onClick={resetToAdminDefault}
                    title="รีเซ็ตกลับเป็น layout default ของระบบ"
                    className="text-xs text-amber-700 hover:text-amber-900 hover:bg-amber-50 px-2 py-0.5 rounded">
                    <Icon value="i:refresh" /> รีเซ็ต default
                  </button>
                )}
              </div>
            </div>
            </>
          )}
        </div>}

        {/* F2: ปุ่มเข้าหน้าตั้งค่าฟิลด์ (Field Registry) ของโมดูลนี้ */}
        {toolShown("fields") && tableId && (
          <a href={`/admin/module/${tableId.replace(/^master-/, "")}`}
            title="ตั้งค่าฟิลด์ของตารางนี้ (Field Registry)"
            className="flex items-center gap-1.5 h-8 px-3 text-sm text-slate-600 border border-slate-200 rounded-md bg-white hover:bg-slate-50 transition-colors">
            <Icon value="i:settings" /><span className="hidden sm:inline">ตั้งค่าฟิลด์</span>
          </a>
        )}

        {/* View Switcher (Table / Cards) */}
        {toolShown("view") && showCardToggle && (
          <div className="flex items-center h-8 border border-slate-200 rounded-md overflow-hidden">
            <button onClick={() => setViewMode("table")} title="แสดงแบบตาราง"
              className={`h-full px-2.5 text-sm transition-colors ${viewMode === "table" ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:table" /></button>
            <button onClick={() => setViewMode("cards")} title="แสดงแบบการ์ด"
              className={`h-full px-2.5 text-sm transition-colors border-l border-slate-200 ${viewMode === "cards" ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:layout-cards" /></button>
            {viewMode === "cards" && !renderCard && (
              <button onClick={() => setShowCardCfg(true)} title="ตั้งค่าการ์ด"
                className="h-full px-2.5 text-sm bg-white text-slate-500 hover:bg-slate-50 border-l border-slate-200"><Icon value="i:settings" /></button>
            )}
          </div>
        )}


        {/* Density toggle (เฉพาะ table) */}
        {toolShown("density") && viewMode === "table" && (
          <button
            onClick={() => setDensity(d => d === "normal" ? "compact" : "normal")}
            title={density === "normal" ? "แสดงแบบแน่น (เห็นข้อมูลมากขึ้น)" : "แสดงแบบปกติ"}
            className="flex items-center gap-1.5 h-8 px-2.5 text-sm text-slate-600 border border-slate-200 rounded-md bg-white hover:bg-slate-50 transition-colors">
            {density === "normal" ? <Icon value="i:list" /> : <Icon value="i:menu-2" />}
          </button>
        )}

        {/* ความสูงกรอบตาราง (lib/table-height) — เลือกแบบ / คืนค่าเดิม · ลากขอบล่างตารางก็ได้ */}
        {toolShown("height") && viewMode === "table" && !pageSticky && (() => {
          const adminH = normalizeTableHeight(layoutSettings?.table_height);
          const effH = userHeight ?? adminH;
          const isMode = (m: string, v?: number) => (effH?.mode ?? "fit") === m && (v == null || effH?.value === v);
          const item = (active: boolean) => `w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${active ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-700"}`;
          const pick = (p: TableHeight | null) => { applyUserHeight(p); setHeightMenuOpen(false); };
          return (
            <div className="relative">
              <button onClick={() => setHeightMenuOpen(o => !o)} title="ความสูงกรอบตาราง (ลากขอบล่างตารางเพื่อปรับเองก็ได้)"
                className={`flex items-center gap-1.5 h-8 px-2.5 text-sm border rounded-md transition-colors ${userHeight ? "bg-blue-50 text-blue-700 border-blue-200" : "text-slate-600 border-slate-200 bg-white hover:bg-slate-50"}`}>
                <Icon value="i:dimensions" />
                <span className="hidden sm:inline">{tableHeightLabel(effH)}</span>
                <span className="text-slate-400 inline-flex"><Icon value="i:chevron-down" /></span>
              </button>
              {heightMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setHeightMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-1 z-20 w-60 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden max-h-96 overflow-y-auto">
                    <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50 border-b border-slate-100">ความสูงตาราง</div>
                    <button onClick={() => pick({ mode: "fit" })} className={item(isMode("fit"))}>
                      พอดีจอ<div className="text-[11px] text-slate-400 font-normal">ยาวถึงล่างจอ หัวตารางค้าง</div>
                    </button>
                    <button onClick={() => pick({ mode: "all" })} className={item(isMode("all"))}>
                      สูงตามจำนวนแถว<div className="text-[11px] text-slate-400 font-normal">ไม่เลื่อนในกรอบ เลื่อนทั้งหน้าแทน</div>
                    </button>
                    <div className="px-3 pt-2 pb-1 text-[11px] text-slate-400">กำหนดเป็นจำนวนแถว</div>
                    <div className="px-3 pb-2 flex flex-wrap gap-1">
                      {TABLE_HEIGHT_ROW_CHOICES.map(n => (
                        <button key={n} onClick={() => pick({ mode: "rows", value: n })}
                          className={`h-7 px-2.5 text-xs rounded border ${isMode("rows", n) ? "bg-blue-50 text-blue-700 border-blue-200" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{n}</button>
                      ))}
                    </div>
                    {effH?.mode === "px" && <div className="px-3 pb-2 text-[11px] text-slate-500">ตอนนี้: ลากเอง {effH.value}px</div>}
                    <div className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">หรือลากแถบขีดใต้ตารางเพื่อปรับเอง</div>
                    {userHeight && (
                      <button onClick={() => pick(null)} className="w-full px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 border-t border-slate-100">
                        <Icon value="i:arrow-back-up" /> คืนค่าเดิม{adminH ? ` (${tableHeightLabel(adminH)} ตามที่ผู้ดูแลตั้ง)` : " (พอดีจอ)"}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* Group by (จัดกลุ่ม) — เฉพาะ table (client + server แบบ A) */}
        {toolShown("group") && viewMode === "table" && (
          <div className="relative">
            <button onClick={() => setGroupMenuOpen(o => !o)} title="จัดกลุ่มตาราง"
              className={`flex items-center gap-1.5 h-8 px-2.5 text-sm border rounded-md transition-colors ${groupBy ? "bg-blue-50 text-blue-700 border-blue-200" : "text-slate-600 border-slate-200 bg-white hover:bg-slate-50"}`}>
              <Icon value="i:layout-list" />
              <span className="hidden sm:inline">{groupBy ? "จัดกลุ่มแล้ว" : "จัดกลุ่ม"}</span>
              <span className="text-slate-400 inline-flex"><Icon value="i:chevron-down" /></span>
            </button>
            {groupMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setGroupMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1 z-20 w-56 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden max-h-72 overflow-y-auto">
                  <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50 border-b border-slate-100">จัดกลุ่มตาม</div>
                  <button onClick={() => { setGroupBy(null); setGroupMenuOpen(false); }}
                    className={`w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${!groupBy ? "text-blue-700 font-medium" : "text-slate-600"}`}>— ไม่จัดกลุ่ม —</button>
                  {table.getVisibleLeafColumns().filter(c => c.id !== "__select__" && c.id !== "__actions__").map(c => {
                    const label = typeof c.columnDef.header === "string" ? c.columnDef.header : c.id;
                    return (
                      <button key={c.id} onClick={() => { setGroupBy(c.id); setCollapsedGroups(new Set()); setGroupMenuOpen(false); }}
                        className={`w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${groupBy === c.id ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-700"}`}>{label}</button>
                    );
                  })}
                  {/* ข้อ 3a: เรียงกลุ่มตาม */}
                  {groupBy && (
                    <>
                      <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50 border-y border-slate-100">เรียงกลุ่มตาม</div>
                      {([
                        ["label_asc", "ชื่อกลุ่ม ก→ฮ"], ["label_desc", "ชื่อกลุ่ม ฮ→ก"],
                        ["count_desc", "จำนวนมาก→น้อย"], ["count_asc", "จำนวนน้อย→มาก"],
                      ] as [typeof groupSort, string][]).map(([val, lbl]) => (
                        <button key={val} onClick={() => setGroupSort(val)}
                          className={`w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${groupSort === val ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-700"}`}>{lbl}</button>
                      ))}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ⋯ ปุ่มรอง (toolbarMore) — กดแล้วปุ่ม ตรึง/รวม/ตั้งค่าฟิลด์/แน่น/ความสูง/Export โผล่ในแถวนี้ */}
        {/* + บันทึกมุมมอง — แถบพับ: ย้ายมาจากท้ายแถวแท็บ (อยู่ใน ⋯ หรือปักหมุดให้โชว์ตอนพับ) */}
        {toolbarMore && tableId && !savingView && toolShown("saveView") && (
          <button type="button" onClick={() => setSavingView(true)}
            title={tr("บันทึกมุมมองปัจจุบัน (คอลัมน์ · ตัวกรอง · การเรียง)", "Save current view (columns · filters · sort)")}
            className="flex items-center gap-1 h-8 px-2.5 text-sm text-blue-600 border border-slate-200 rounded-md bg-white hover:bg-blue-50 transition-colors">
            <IconPlus /><span className="hidden sm:inline">{tr("บันทึกมุมมอง", "Save view")}</span>
          </button>
        )}
        {/* 📌 เลือกปุ่มที่โชว์ตอนพับ (แต่ละคน · ทุกตาราง) — แยกจาก ⋯ · lib/table-toolbar-pins */}
        {toolbarMore && (
          <div className="relative">
            <button type="button" onClick={() => setPinMenuOpen((o) => !o)} aria-expanded={pinMenuOpen}
              title={tr("เลือกปุ่มที่โชว์ตอนพับแถบเครื่องมือ", "Choose which tools show when collapsed")}
              aria-label={tr("เลือกปุ่มที่โชว์ตอนพับ", "Choose collapsed tools")}
              className={`flex items-center h-8 px-2.5 text-sm border rounded-md transition-colors ${pinMenuOpen ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              <Icon value="i:pin" />
            </button>
            {pinMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setPinMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1 z-20 w-60 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
                  <div className="px-3 py-2 text-[11px] text-slate-400 bg-slate-50 border-b border-slate-100">{tr("ติ๊ก = โชว์ตอนพับ · ใช้กับทุกตาราง", "Ticked = shown when collapsed · all tables")}</div>
                  {TOOLBAR_PIN_KEYS.map((k) => (
                    <label key={k} className="flex items-center gap-2 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <input type="checkbox" checked={toolbarPins.includes(k)}
                        onChange={() => setToolbarPins(writeToolbarPins(toolbarPins.includes(k) ? toolbarPins.filter((x) => x !== k) : [...toolbarPins, k]))} />
                      {toolbarPinLabel(k)}
                    </label>
                  ))}
                  <button type="button" onClick={() => setToolbarPins(writeToolbarPins(null))}
                    className="w-full flex items-center gap-1.5 px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50 border-t border-slate-100">
                    <Icon value="i:arrow-back-up" /> {tr("คืนค่าเริ่มต้น (ตาราง/การ์ด + จัดกลุ่ม)", "Reset (table/cards + group)")}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {toolbarMore && (() => {
          // จุดเตือนบน ⋯: มีค่าที่ตั้งไว้อยู่ในปุ่มที่ซ่อน (ตรึงคอลัมน์ · แถวรวม · ความสูง · ความหนาแน่นไม่ใช่ค่าเริ่ม)
          const hiddenActive = !toolbarMoreOpen && (
            (!toolShown("pin") && (columnPinning.left?.length ?? 0) > 0)
            || (!toolShown("sum") && showTotals)
            || (!toolShown("height") && !!userHeight)
            || (!toolShown("density") && density !== "compact"));
          return (
            <button type="button" onClick={() => setToolbarMoreOpen((o) => !o)} aria-expanded={toolbarMoreOpen}
              title={toolbarMoreOpen ? tr("ซ่อนเครื่องมือเพิ่มเติม", "Hide more tools") : hiddenActive ? tr("เครื่องมือเพิ่มเติม — มีค่าที่ตั้งไว้ข้างใน", "More tools — some settings are active") : tr("เครื่องมือเพิ่มเติม (ตรึง · รวม · Columns · ตั้งค่าฟิลด์ · ความหนาแน่น · ความสูง · Export)", "More tools (pin · totals · columns · fields · density · height · export)")}
              className={`relative flex items-center h-8 px-2.5 text-sm border rounded-md transition-colors ${toolbarMoreOpen ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
              {hiddenActive && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden="true" />}
            </button>
          );
        })()}

        {/* Export — dropdown */}
        {toolShown("export") && <div className="relative">
          <button
            onClick={() => setExportOpen(o => !o)}
            disabled={filteredData.length === 0 || exporting}
            title={`Export ${filteredData.length} รายการ`}
            className="flex items-center gap-1.5 h-8 px-3 text-sm text-slate-600 border border-slate-200 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            <IconDownload />
            <span className="hidden sm:inline">{exporting ? "กำลังดึง…" : "Export"}</span>
            <span className="text-slate-400 inline-flex"><Icon value="i:chevron-down" /></span>
          </button>
          {exportOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
              <div className="absolute right-0 top-full mt-1 z-20 w-64 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
                <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50 border-b border-slate-100">
                  Excel (.xlsx)
                </div>
                <button onClick={() => handleExportMode("excel", "visible")}
                  className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5"><Icon value="i:table" /> ที่แสดง (filter + คอลัมน์)</span>
                  <span className="text-xs text-slate-400">{filteredData.length}</span>
                </button>
                {selectedCount > 0 && (
                  <button onClick={() => handleExportMode("excel", "selected")}
                    className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5"><Icon value="i:square-check" /> ที่เลือก</span>
                    <span className="text-xs text-slate-400">{selectedCount}</span>
                  </button>
                )}
                <button onClick={() => handleExportMode("excel", "filtered_all")}
                  className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5"><Icon value="i:columns" /> ทุกคอลัมน์ (ตามฟิลเตอร์)</span>
                  <span className="text-xs text-slate-400">{filteredData.length}</span>
                </button>
                <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50 border-y border-slate-100">
                  CSV (.csv)
                </div>
                <button onClick={() => handleExportMode("csv", "visible")}
                  className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5"><Icon value="i:file-text" /> ที่แสดง (CSV)</span>
                  <span className="text-xs text-slate-400">{filteredData.length}</span>
                </button>
              </div>
            </>
          )}
        </div>}
        </>}
      </div>

      {/* Filter Panel */}
      {showFilterPanel && (filterableFromColumns.length > 0 || (!!onSetFilterable && (filterFieldOptions?.length ?? 0) > 0)) && (
        <ColumnFilterPanel
          filterableFields={filterableFromColumns}
          colFilterValues={colFilterValues}
          data={data as Record<string, unknown>[]}
          onSetFilter={setColFilter}
          onClear={clearColFilters}
          onClose={() => setShowFilterPanel(false)}
          resultCount={isServer ? srvTotal : filteredData.length}
          filterFieldOptions={filterFieldOptions}
          onSetFilterable={onSetFilterable}
          fetchFilterOptions={fetchFilterOptions}
        />
      )}

      {/* Active filter chips */}
      {!showFilterPanel && activeFilterCount > 0 && (
        <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 border-b border-blue-100 flex-wrap">
          <span className="text-xs text-blue-600 font-medium flex items-center gap-1"><IconFilter /> กรองอยู่:</span>
          {filterableFromColumns.filter(f => isColFilterActive(colFilterValues[f.key])).map(f => {
            const fv = colFilterValues[f.key];
            let label = f.label;
            if (fv?.type === "text")   label = `${f.label}: "${fv.value}"`;
            if (fv?.type === "number") label = `${f.label}: ${fv.min || "0"} – ${fv.max || "∞"}`;
            if (fv?.type === "select") {
              const opts = f.options ?? [];
              label = `${f.label}: ${fv.selected.map(v => opts.find(o => o.value === v)?.label ?? v).join(", ")}`;
            }
            if (fv?.type === "boolean") label = `${f.label}: ${fv.value === "true" ? "ใช่" : "ไม่ใช่"}`;
            return (
              <span key={f.key} className="inline-flex items-center gap-1 bg-white border border-blue-200 text-blue-700 text-xs px-2 py-1 rounded-full">
                {label}
                <button onClick={() => {
                  if (fv?.type === "text")    setColFilter(f.key, { type: "text",   value: "" });
                  if (fv?.type === "number")  setColFilter(f.key, { type: "number", min: "", max: "" });
                  if (fv?.type === "select")  setColFilter(f.key, { type: "select", selected: [] });
                  if (fv?.type === "boolean") setColFilter(f.key, { type: "text",   value: "" });
                }} className="text-blue-400 hover:text-red-500 ml-0.5"><IconX /></button>
              </span>
            );
          })}
          <button onClick={clearColFilters} className="text-xs text-red-500 hover:text-red-700 ml-1">ล้างทั้งหมด</button>
          <button onClick={() => setShowFilterPanel(true)} className="text-xs text-blue-600 hover:text-blue-800 underline ml-auto">แก้ไข Filter</button>
        </div>
      )}

      {selMode && viewMode === "table" && (
        <div className="px-3 py-2 border-b border-slate-100">
          {(() => {
            // เลือกทั้งหมดที่ตรงตัวกรอง (ทุกหน้า) — เฉพาะข้อมูลฝั่งหน้าจอ (โหมดเซิร์ฟเวอร์ในเครื่องมีแค่หน้าที่เปิด)
            const pageRows = table.getRowModel().rows;
            const filteredTotal = isServer ? 0 : filteredData.length;
            const canAll = !isServer && filteredTotal > pageRows.length;
            const pageAll = pageRows.length > 0 && pageRows.every((r) => rowSelection[r.id]);
            const allPicked = canAll && selectedCount >= filteredTotal;
            const unit = bulkUnit ?? "รายการ";
            const linkCls = "underline font-medium hover:text-blue-900";
            const note = !canAll ? undefined
              : allPicked ? <>เลือกครบทั้ง {filteredTotal.toLocaleString()} {unit} (ทุกหน้า) · <button type="button" className={linkCls} onClick={selectPageOnly}>เลือกแค่หน้านี้</button></>
              : pageAll && selectedCount === pageRows.length ? <>เลือก {pageRows.length.toLocaleString()} {unit}ในหน้านี้แล้ว · <button type="button" className={linkCls} onClick={selectAllFiltered}>เลือกทั้งหมด {filteredTotal.toLocaleString()} {unit}ที่ตรงตัวกรอง</button></>
              : undefined;
            return (
              <SelectModeBar count={selectedCount} total={pageRows.length}
                onAll={sm.selectAll} onClear={() => setRowSelection({})}
                filteredTotal={canAll ? filteredTotal : undefined} onAllFiltered={canAll ? selectAllFiltered : undefined}
                unit={bulkUnit} note={note} />
            );
          })()}
        </div>
      )}

      {/* Bulk Action Bar (แถบบน — ค่าเดิม · bulkBarPosition="bottom" ใช้ BulkActionBar ท้ายตารางแทน) */}
      {selectedCount > 0 && bulkBarPosition !== "bottom" && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-blue-50 border-b border-blue-200">
          <span className="text-sm font-medium text-blue-700">เลือกแล้ว {selectedCount} รายการ</span>
          <div className="flex items-center gap-2">
            {bulkEditFields.length > 0 && onBulkEdit && (
              <button onClick={() => guardBig("แก้รายการที่เลือก", () => setBulkEditOpen(true))}
                className="h-7 px-3 text-xs font-medium rounded-md border bg-white border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors">
                <Icon value="i:pencil" /> แก้รายการที่เลือก
              </button>
            )}
            {isServer && onBulkEditAllMatching && bulkEditFields.length > 0 && srvTotal > selectedCount && (
              <button onClick={() => setBulkAllOpen(true)}
                className="h-7 px-3 text-xs font-medium rounded-md border bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 transition-colors">
                <Icon value="i:pencil" /> แก้ทั้งหมดที่ตรงตัวกรอง ({srvTotal.toLocaleString()})
              </button>
            )}
            {bulkActions.map((action, i) => (
              <button key={i} onClick={() => guardBig(action.label, () => { action.onClick(selectedRows); if (!action.keepSelection) setRowSelection({}); })}
                className={`h-7 px-3 text-xs font-medium rounded-md border transition-colors ${
                  action.variant === "danger"
                    ? "bg-white border-red-200 text-red-600 hover:bg-red-50"
                    : "bg-white border-blue-200 text-blue-700 hover:bg-blue-100"
                }`}>
                {action.label}
              </button>
            ))}
          </div>
          <button onClick={() => setRowSelection({})} className="ml-auto text-blue-500 hover:text-blue-700"><IconX /></button>
        </div>
      )}

      {/* แถบเลื่อนหน้าที่ล็อกบนจอ — โหมด "สูงตามจำนวนแถว" · โผล่เมื่อเลื่อนจนแถบเครื่องมือพ้นจอ (วาง/ซ่อนโดย effect heightAll) */}
      {heightAll && (() => {
        const { pageIndex, pageCount, totalRows, goPage, canPrev, canNext, rangeStart, rangeEnd } = pagerState();
        const pages = Array.from({ length: Math.min(pageCount, 5) }, (_, i) =>
          pageCount <= 5 || pageIndex < 3 ? i : pageIndex > pageCount - 3 ? pageCount - 5 + i : pageIndex - 2 + i);
        const navBtn = "h-7 w-7 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed";
        return (
          <div ref={stuckBarRef} style={{ display: "none", position: "fixed", zIndex: 30 }}
            className="items-center justify-between gap-2 px-3 py-1.5 bg-white/95 backdrop-blur border-b border-slate-200 shadow-[0_3px_6px_-3px_rgba(15,23,42,0.2)]">
            <span className="text-xs text-slate-500 truncate">
              {isGrouped || loading || error ? null
                : isServer ? <>{rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} {tr("จาก", "of")} <b className="text-slate-700">{totalRows.toLocaleString()}</b></>
                : <>{totalRows.toLocaleString()} {tr("รายการ", "items")}</>}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {!isGrouped && !loading && !error && pageCount > 1 && <>
                <button type="button" onClick={() => goPage(pageIndex - 1)} disabled={!canPrev} className={navBtn}
                  title={tr("หน้าก่อน", "Previous page")} aria-label={tr("หน้าก่อน", "Previous page")}><IconChevronLeft /></button>
                <span className="sm:hidden text-xs text-slate-600 tabular-nums px-1">{pageIndex + 1}/{pageCount}</span>
                {pages.map((p) => (
                  <button key={p} type="button" onClick={() => goPage(p)}
                    className={`hidden sm:flex h-7 min-w-7 px-1 items-center justify-center rounded text-sm ${pageIndex === p ? "bg-blue-600 text-white font-medium" : "text-slate-500 hover:bg-slate-100"}`}>{p + 1}</button>
                ))}
                <button type="button" onClick={() => goPage(pageIndex + 1)} disabled={!canNext} className={navBtn}
                  title={tr("หน้าถัดไป", "Next page")} aria-label={tr("หน้าถัดไป", "Next page")}><IconChevronRight /></button>
              </>}
              <button type="button" onClick={jumpToTableTop}
                className="ml-1 h-7 px-2 flex items-center gap-1 rounded-md border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
                title={tr("ขึ้นบนสุด (เห็นแถบเครื่องมือ)", "Back to top (show toolbar)")} aria-label={tr("ขึ้นบนสุด", "Back to top")}>
                <Icon value="i:chevron-up" /><span className="hidden sm:inline">{tr("ขึ้นบนสุด", "Top")}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Table / Cards — scroll ในตัว (สูงพอดีจอ) เพื่อให้ header (thead sticky) ค้างเวลาเลื่อน */}
      <div ref={tableScrollRef} className={pageSticky ? "overflow-x-auto" : "flex-1 overflow-auto"}
        style={pageSticky ? undefined : dragH != null ? { maxHeight: dragH, height: dragH } : tableMaxH ? { maxHeight: tableMaxH } : undefined}>
        {/* เฟส 4: เตือนเมื่อจัดกลุ่มจากตัวอย่าง (ข้อมูลเกิน cap) */}
        {isGrouped && srvGroupCapped && !srvGroupLoading && (
          <div className="mb-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
            <Icon value="i:alert-triangle" /> จัดกลุ่มจาก {srvGroupRows.length.toLocaleString()} แถวแรก (ข้อมูลมีมากกว่านี้) — กรองให้แคบลงเพื่อยอดที่ครบถ้วน
          </div>
        )}
        {showSkeleton ? (
          <LoadingSkeleton columns={skeletonColsRef.current} rows={initialPageSize} />
        ) : error ? (
          <ErrorState message={error} onRetry={onRetry} />
        ) : viewMode === "cards" ? (
          filteredData.length === 0 ? (
            <div className="py-16">{srvError ? <ErrorState message="โหลดข้อมูลไม่สำเร็จ — เชื่อมต่อไม่ได้หรือเครือข่ายมีปัญหา" onRetry={() => setBusRefresh((x) => x + 1)} /> : <EmptyState message={emptyMessage} />}</div>
          ) : renderCard ? (
            // การ์ดแบบกำหนดเอง — กรอบ/กดเปิด/ติ๊กเลือก/โหมดเลือก ของกลางเหมือนแถวตาราง · เนื้อการ์ดหน้าวาดเอง
            <div className="grid gap-2 p-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))" }}>
              {(isServer ? table.getCoreRowModel().rows : table.getRowModel().rows).map((row) => {
                orderBuf.push(row.id);
                const sel = row.getIsSelected();
                const own = sel ? undefined : rowStyle?.(row.original);
                return (
                  <div key={row.id}
                    onClick={(e) => { if (rowSelectClick) { smPick(row.id, e); return; } if (isRowClickable) handleRowClick(row.original); }}
                    {...(showSelectCol ? sm.pressProps(row.id) : {})}
                    style={own}
                    className={`relative overflow-hidden rounded-xl border transition-colors ${sel ? "border-blue-400 bg-blue-50 ring-1 ring-blue-300" : own ? "border-slate-200" : "border-slate-200 bg-white"} ${isRowClickable || rowSelectClick ? "cursor-pointer hover:border-blue-300" : ""} ${selMode ? "select-none" : ""}`}>
                    {cardTick && (
                      <label onClick={e => { e.stopPropagation(); e.preventDefault(); smPick(row.id, e); }} onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }}
                        className="absolute left-0 top-0 z-[1] flex h-10 w-9 cursor-pointer items-center justify-center">
                        <input type="checkbox" className="rounded border-slate-300 text-blue-600" checked={sel} readOnly aria-label="เลือก" />
                      </label>
                    )}
                    <div className={cardTick ? "pl-7" : ""}>{renderCard(row.original, { selected: sel })}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <CardsView<T>
              // F28: card ใช้ rows ที่ paginate แล้ว (เหมือน table) — ไม่ render ทั้ง 1,471
              rows={isServer ? filteredData : table.getRowModel().rows.map(r => r.original as T)}
              columns={columns}
              config={effCardCfg}
              zoomScope={`datatable-${tableId ?? "default"}`}
              onRowClick={isRowClickable ? handleRowClick : undefined}
            />
          )
        ) : (
          <table data-erp-table="" className="w-full text-sm" style={{ tableLayout: "fixed" }}>
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10 [&.dt-head-stuck>tr>th]:shadow-[0_3px_6px_-3px_rgba(15,23,42,0.25)]">
              {table.getHeaderGroups().map(headerGroup => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map(header => {
                    const isFiltered = header.column.columnDef.meta?.filterable
                      ? isColFilterActive(colFilterValues[header.column.id])
                      : false;
                    const colId = header.column.id;
                    const draggable = !isInternalCol(colId);
                    const pin = pinnedStyle(header.column);
                    const isPinned = !!header.column.getIsPinned();
                    return (
                      <th
                        key={header.id}
                        draggable={draggable}
                        onDragStart={draggable ? () => setColDrag(colId) : undefined}
                        onDragEnd={() => setColDrag(null)}
                        onDragOver={draggable ? e => { if (colDrag) e.preventDefault(); } : undefined}
                        onDrop={draggable ? () => { if (colDrag) reorderColumn(colDrag, colId); setColDrag(null); } : undefined}
                        style={{ width: header.getSize(), position: pin.position ?? "relative", left: pin.left, zIndex: isPinned ? 11 : undefined }}
                        className={`px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide select-none ${
                          isPinned ? "bg-slate-100 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]" : "bg-slate-50"
                        } ${colDrag === colId ? "opacity-40" : ""} ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
                      >
                        {header.isPlaceholder ? null : (
                          <div
                            className={`flex items-center gap-1 ${header.column.getCanSort() ? "cursor-pointer hover:text-slate-700" : ""}`}
                            onClick={header.column.getToggleSortingHandler()}
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {header.column.columnDef.meta?.helpPanel ? (
                              <span onClick={e => e.stopPropagation()} className="inline-flex normal-case">
                                <Popover align="left" panelClassName="w-80 max-w-[90vw] p-3 text-left text-[12px] font-normal text-slate-700"
                                  trigger={(toggle) => <button type="button" onClick={toggle} aria-label={header.column.columnDef.meta?.help ?? "?"}
                                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[10px] font-medium text-slate-500 hover:border-sky-400 hover:text-sky-700">?</button>}>
                                  {() => header.column.columnDef.meta?.helpPanel}
                                </Popover>
                              </span>
                            ) : header.column.columnDef.meta?.help && (
                              <span role="img" aria-label={header.column.columnDef.meta.help} title={header.column.columnDef.meta.help} onClick={e => e.stopPropagation()}
                                className="inline-flex h-3.5 w-3.5 shrink-0 cursor-help items-center justify-center rounded-full border border-slate-300 text-[9px] font-medium normal-case text-slate-400">?</span>
                            )}
                            {isFiltered && <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />}
                            {header.column.getCanSort() && (
                              <span className="text-slate-400 ml-0.5 flex items-center">
                                {header.column.getIsSorted() === "asc"  ? <IconChevronUp /> :
                                 header.column.getIsSorted() === "desc" ? <IconChevronDown /> : <IconChevronsUpDown />}
                                {/* ลำดับเมื่อเรียงหลายคอลัมน์ (shift+click) */}
                                {sorting.length > 1 && header.column.getSortIndex() >= 0 && (
                                  <span className="ml-0.5 text-[10px] font-bold text-blue-500">{header.column.getSortIndex() + 1}</span>
                                )}
                              </span>
                            )}
                          </div>
                        )}
                        {/* ---- Column resize handle ---- F4: mutex กับ reorder ---- */}
                        <div
                          draggable={false}
                          onMouseDown={(e) => {
                            e.stopPropagation();        // กัน HTML5 drag (reorder) trigger
                            e.preventDefault();          // กัน text selection
                            header.getResizeHandler()(e);
                          }}
                          onTouchStart={(e) => {
                            e.stopPropagation();
                            header.getResizeHandler()(e);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          // กว้าง 8px แทน 4px = grab ง่ายขึ้น + เส้นกลาง 1px เห็นชัด
                          className={`group/resize absolute right-0 top-0 h-full w-2 cursor-col-resize select-none touch-none z-20 flex items-center justify-center ${
                            header.column.getIsResizing() ? "" : "opacity-0 hover:opacity-100"
                          }`}
                          title="ลากเพื่อปรับขนาด"
                        >
                          <div className={`h-full transition-colors ${
                            header.column.getIsResizing()
                              ? "w-[2px] bg-blue-500"
                              : "w-[1px] bg-slate-300 group-hover/resize:bg-blue-400 group-hover/resize:w-[2px]"
                          }`} />
                        </div>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="bg-white divide-y divide-slate-100">
              {isGrouped ? (() => {
                // ---- จัดกลุ่ม (manual) — client: sorted model / server: core model (batch ใหญ่) ----
                const grows = (isServer ? table.getCoreRowModel() : table.getSortedRowModel()).rows;
                const leaf = table.getVisibleLeafColumns();
                if (grows.length === 0) return (
                  <tr><td colSpan={tableColumns.length} className="py-16 text-center">{srvError ? <ErrorState message="โหลดข้อมูลไม่สำเร็จ — เชื่อมต่อไม่ได้หรือเครือข่ายมีปัญหา" onRetry={() => setBusRefresh((x) => x + 1)} /> : <EmptyState message={emptyMessage} />}</td></tr>
                );
                const order: string[] = [];
                const groups = new Map<string, typeof grows>();
                for (const r of grows) {
                  const key = String(r.getValue(groupBy as string) ?? "");
                  let g = groups.get(key);
                  if (!g) { g = []; groups.set(key, g); order.push(key); }
                  g.push(r);
                }
                // ข้อ 3a: เรียงกลุ่มตามที่เลือก (ชื่อ/จำนวน)
                order.sort((a, b) =>
                  groupSort === "label_asc"  ? a.localeCompare(b, "th") :
                  groupSort === "label_desc" ? b.localeCompare(a, "th") :
                  groupSort === "count_asc"  ? (groups.get(a)!.length - groups.get(b)!.length) :
                                               (groups.get(b)!.length - groups.get(a)!.length));
                // ข้อ 1: ชื่อกลุ่มไปคอลัมน์แรก (คอลัมน์ data แรกที่ไม่ใช่ checkbox/actions)
                const firstDataCol = leaf.find(c => c.id !== "__select__" && c.id !== "__actions__");
                const gFieldLabel = (() => { const c = leaf.find(cc => cc.id === groupBy); return c && typeof c.columnDef.header === "string" ? c.columnDef.header : ""; })();
                return order.flatMap(key => {
                  const grp = groups.get(key)!;
                  const collapsed = collapsedGroups.has(key);
                  const headerCell = grp[0].getVisibleCells().find(cc => cc.column.id === groupBy);
                  // ข้อ 2: สถานะเลือกของทั้งกลุ่ม
                  const allSel = grp.length > 0 && grp.every(r => r.getIsSelected());
                  const someSel = grp.some(r => r.getIsSelected());
                  const out: React.ReactNode[] = [
                    <tr key={"grp_" + key}
                      onClick={() => setCollapsedGroups(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; })}
                      className="bg-slate-100/70 border-y border-slate-200 cursor-pointer hover:bg-slate-100">
                      {leaf.map(col => {
                        let content: React.ReactNode = null;
                        if (col.id === "__select__") {
                          // ข้อ 2: checkbox เลือกทั้งกลุ่ม
                          content = (
                            <input type="checkbox" checked={allSel}
                              ref={el => { if (el) el.indeterminate = someSel && !allSel; }}
                              onClick={e => e.stopPropagation()}
                              onChange={() => grp.forEach(r => r.toggleSelected(!allSel))}
                              className="rounded border-slate-300 text-blue-600" />
                          );
                        } else if (firstDataCol && col.id === firstDataCol.id) {
                          // ข้อ 1: ชื่อกลุ่ม (caret + field + ค่า + จำนวน) ที่คอลัมน์แรก
                          content = (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                              <span className="text-slate-400 text-xs inline-flex">{collapsed ? <Icon value="i:chevron-right" /> : <Icon value="i:chevron-down" />}</span>
                              {gFieldLabel && <span className="text-slate-400 font-normal">{gFieldLabel}:</span>}
                              {key === "" ? <span className="text-slate-400 font-normal">ไม่ระบุ</span> : (headerCell ? flexRender(headerCell.column.columnDef.cell, headerCell.getContext()) : key)}
                              <span className="text-xs font-normal text-slate-500">({grp.length})</span>
                              <span onClick={(e) => e.stopPropagation()} className="text-slate-300 hover:text-slate-500 text-xs cursor-help font-normal"
                                title={"นี่คือ “หัวกลุ่ม” จากการจัดกลุ่ม — แถวที่เยื้องด้านล่างคือสมาชิกกลุ่มเดียวกัน ไม่ใช่ “ลูก” ของแถวหัว\n(แถวหัว = สมาชิกตัวแรกที่ระบบหยิบมาโชว์)\n\nอยากเอาออก/ไม่ให้จัดกลุ่ม: กดปุ่ม “จัดกลุ่มแล้ว” ด้านบนตาราง → เลือก “— ไม่จัดกลุ่ม —”"}>ⓘ</span>
                            </span>
                          );
                        } else if (col.id !== "__actions__") {
                          // รวมยอดต่อกลุ่ม — เฉพาะคอลัมน์ที่ตั้งค่า summary ไว้ (ให้ตรงกับแถว "รวม" ท้ายตาราง)
                          // (เดิมรวมทุกคอลัมน์ตัวเลข → โชว์ยอดมั่ว เช่น รวม min_stock/รหัสตัวเลข)
                          const s = col.columnDef.meta?.summary;
                          if (typeof s === "function") {
                            content = <span className="font-semibold text-slate-700 tabular-nums">{s(grp.map(r => r.original))}</span>;
                          } else if (s === "sum") {
                            const sum = grp.reduce((a, r) => a + (Number(r.getValue(col.id)) || 0), 0);
                            content = <span className="font-semibold text-slate-700 tabular-nums">{sum.toLocaleString("th-TH")}</span>;
                          } else if (s === "count") {
                            const cnt = grp.filter(r => r.getValue(col.id) != null).length;
                            content = <span className="font-semibold text-slate-700 tabular-nums">{cnt.toLocaleString("th-TH")}</span>;
                          }
                        }
                        return <td key={col.id} className={`${cellPad} text-sm bg-slate-50`}>{content}</td>;
                      })}
                    </tr>,
                  ];
                  // D: รูปพี่น้องในกลุ่ม — variant ที่ไม่มีรูปของตัวเอง ดึงรูปของสมาชิกกลุ่มที่มีรูป
                  const imgColId = leaf.find(c => c.columnDef.meta?.type === "image")?.id;
                  const groupImageKey = imgColId
                    ? (grp.map(r => r.getValue(imgColId)).find(v => v && String(v).trim()) as string | undefined)
                    : undefined;
                  if (!collapsed) for (const row of grp) {
                    orderBuf.push(row.id);
                    out.push(
                      <React.Fragment key={row.id}>
                        <tr onClick={(e) => { if (rowSelectClick) { smPick(row.id, e); return; } if (isRowClickable) handleRowClick(row.original); }}
                    {...(showSelectCol ? sm.pressProps(row.id) : {})}
                          className={`group transition-colors ${row.getIsSelected() ? "bg-blue-50" : "hover:bg-slate-50"} ${isRowClickable || rowSelectClick ? "cursor-pointer" : ""} ${selMode ? "select-none" : ""}`}>
                          {row.getVisibleCells().map(cell => (
                            <td key={cell.id} className={`${cellPad} text-slate-700 overflow-hidden text-ellipsis`}>
                              {cell.column.columnDef.meta?.type === "image"
                                ? <ImageThumbnail url={(cell.getValue() as string | null) || groupImageKey || null} />
                                : flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                        {renderExpandedRow && isRowExpanded?.(row.original) && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={leaf.length} className="p-0">
                              {renderExpandedRow(row.original)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  }
                  return out;
                });
              })() : table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={tableColumns.length} className="py-16 text-center">
                    {srvError ? <ErrorState message="โหลดข้อมูลไม่สำเร็จ — เชื่อมต่อไม่ได้หรือเครือข่ายมีปัญหา" onRetry={() => setBusRefresh((x) => x + 1)} /> : <EmptyState message={emptyMessage} />}
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map(row => {
                  orderBuf.push(row.id);
                  const rc = evalRowColor(viewRowColorRules ?? layoutSettings?.row_color_rules, row.original as Record<string, unknown>);
                  const ownStyle = rowStyle?.(row.original);
                  const rcStyle: React.CSSProperties | undefined = rc
                    ? { boxShadow: `inset 3px 0 0 0 ${ROW_COLOR_BORDER[rc] ?? "#94a3b8"}`, ...(row.getIsSelected() ? {} : { backgroundColor: ROW_COLOR_BG[rc] ?? "#f8fafc" }) }
                    : ownStyle && !row.getIsSelected() ? ownStyle : undefined;
                  return (
                  <React.Fragment key={row.id}>
                  <tr
                    onClick={(e) => { if (rowSelectClick) { smPick(row.id, e); return; } if (isRowClickable) handleRowClick(row.original); }}
                    {...(showSelectCol ? sm.pressProps(row.id) : {})}
                    style={rcStyle}
                    className={`group transition-colors ${row.getIsSelected() ? "bg-blue-50" : "hover:bg-slate-50"} ${isRowClickable || rowSelectClick ? "cursor-pointer" : ""} ${selMode ? "select-none" : ""}`}>
                    {row.getVisibleCells().map(cell => {
                      const pin = pinnedStyle(cell.column);
                      const isPinned = !!cell.column.getIsPinned();
                      const selBg = row.getIsSelected() ? "bg-blue-50" : "bg-white group-hover:bg-slate-50";
                      const editable = !!onInlineEdit && inlineEditFields.includes(cell.column.id);
                      const isEditing = editCell?.rowId === row.id && editCell?.colId === cell.column.id;
                      return (
                        <td key={cell.id}
                          // กลุ่ม C UX: ช่องที่แก้ได้ "กินคลิกเดียว" ไว้ → ไม่เปิด drawer (ดับเบิลคลิกถึงแก้)
                          onClick={editable ? (e) => e.stopPropagation() : undefined}
                          onDoubleClick={editable ? (e) => {
                            e.stopPropagation();
                            setEditCell({ rowId: row.id, colId: cell.column.id });
                            setEditValue(String(cell.getValue() ?? ""));
                          } : undefined}
                          style={{ position: pin.position, left: pin.left, zIndex: isPinned ? 1 : undefined }}
                          className={`${cellPad} text-slate-700 overflow-hidden text-ellipsis ${isPinned ? `${selBg} shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)]` : ""} ${editable && !isEditing ? "cursor-text hover:bg-blue-50/40" : ""}`}
                          title={editable && !isEditing ? "ดับเบิลคลิกเพื่อแก้" : undefined}>
                          {cell.column.columnDef.meta?.type === "image" ? (
                            <ImageThumbnail url={cell.getValue() as string | null} />
                          ) : isEditing ? (
                            // field แบบ select → แก้เป็น dropdown (ไม่ใช่ช่องพิมพ์)
                            cell.column.columnDef.meta?.filterType === "select" && cell.column.columnDef.meta?.filterOptions ? (
                              <select
                                autoFocus
                                value={editValue}
                                disabled={editSaving}
                                onClick={e => e.stopPropagation()}
                                onChange={e => { setEditValue(e.target.value); saveInlineEdit(row.original, e.target.value); }}
                                onBlur={() => setEditCell(null)}
                                onKeyDown={e => { if (e.key === "Escape") setEditCell(null); }}
                                className="w-full h-7 px-1.5 -my-1 text-sm border border-blue-400 rounded bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <option value="">—</option>
                                {cell.column.columnDef.meta.filterOptions.map(o => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                            ) : (
                            <input
                              autoFocus
                              value={editValue}
                              disabled={editSaving}
                              onClick={e => e.stopPropagation()}
                              onChange={e => setEditValue(e.target.value)}
                              onBlur={() => saveInlineEdit(row.original)}
                              onKeyDown={e => {
                                if (e.key === "Enter") saveInlineEdit(row.original);
                                if (e.key === "Escape") setEditCell(null);
                              }}
                              className="w-full h-7 px-1.5 -my-1 text-sm border border-blue-400 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            )
                          ) : (
                            flexRender(cell.column.columnDef.cell, cell.getContext())
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  {renderExpandedRow && isRowExpanded?.(row.original) && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={table.getVisibleLeafColumns().length} className="p-0">
                        {renderExpandedRow(row.original)}
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                  );
                })
              )}
            </tbody>
            {/* แถวสรุป (Total row) — จาก meta.summary หรือ settings.summaries */}
            {(showTotals || columns.some(c => c.meta?.summary) || Object.keys(layoutSettings?.summaries ?? {}).length > 0) && table.getRowModel().rows.length > 0 && (
              <tfoot className="bg-slate-50 border-t-2 border-slate-200 sticky bottom-0 z-[2] [&.dt-head-stuck>tr>td]:shadow-[0_-3px_6px_-3px_rgba(15,23,42,0.25)]">
                <tr>
                  {table.getVisibleLeafColumns().map((col, i) => {
                    const s = col.columnDef.meta?.summary;
                    let content: React.ReactNode = i === 0 ? "รวม" : null;
                    const pin = pinnedStyle(col);
                    const footPin = { position: pin.position, left: pin.left, zIndex: col.getIsPinned() ? 3 : undefined };
                    // Σ ปุ่มรวมยอด: คอลัมน์ตัวเลขที่ไม่ได้ตั้งสรุปไว้เอง
                    if (!s && showTotals && !isInternalCol(col.id)) {
                      const vals = filteredData.map((r) => (r as Record<string, unknown>)[col.id]);
                      if (isSummableColumn(col.id, vals)) {
                        const mode = totalModes[col.id] ?? "sum";
                        const label = mode === "off" ? "·" : `${mode === "avg" ? "เฉลี่ย " : ""}${formatTotal(computeTotal(vals, mode))}`;
                        return (
                          <td key={col.id} style={footPin} className={`${cellPad} text-sm font-semibold text-slate-800 tabular-nums bg-slate-50`}>
                            <button type="button" onClick={() => saveTotals(true, { ...totalModes, [col.id]: nextTotalMode(mode) })}
                              title="กดเพื่อสลับ รวม → เฉลี่ย → ไม่แสดง" className="rounded px-1 -mx-1 hover:bg-emerald-100">{label}</button>
                          </td>
                        );
                      }
                    }
                    if (s) {
                      if (s === "sum") {
                        const sum = filteredData.reduce((a, r) => a + (Number((r as Record<string, unknown>)[col.id]) || 0), 0);
                        content = sum.toLocaleString("th-TH");
                      } else if (s === "count") {
                        content = filteredData.filter(r => (r as Record<string, unknown>)[col.id] != null).length.toLocaleString("th-TH");
                      } else if (typeof s === "function") {
                        content = s(filteredData as unknown[]);
                      }
                    }
                    return <td key={col.id} style={footPin} className={`${cellPad} text-sm font-semibold text-slate-800 tabular-nums bg-slate-50`}>{content}</td>;
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>

      {/* แถบลากปรับความสูงกรอบตาราง (lib/table-height) — ลาก = ตั้งเอง (จำไว้) · ดับเบิลคลิก = คืนค่าเดิม */}
      {viewMode === "table" && !pageSticky && (
        <div
          role="separator" aria-orientation="horizontal" aria-label="ลากเพื่อปรับความสูงตาราง"
          title="ลากเพื่อปรับความสูงตาราง · ดับเบิลคลิก = คืนค่าเดิม"
          className={`group flex items-center justify-center cursor-ns-resize select-none bg-white border-t border-slate-100 hover:bg-slate-50 ${isNarrow ? "h-5" : "h-2.5"}`}
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            const el = tableScrollRef.current;
            if (!el) return;
            e.preventDefault();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            const startY = e.clientY;
            const startH = el.getBoundingClientRect().height;
            let last = startH;
            const move = (ev: PointerEvent) => { last = clampPx(startH + ev.clientY - startY); setDragH(last); };
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
              window.removeEventListener("pointercancel", up);
              setDragH(null);
              if (Math.abs(last - startH) >= 4) applyUserHeight({ mode: "px", value: last });
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
            window.addEventListener("pointercancel", up);
          }}
          onDoubleClick={() => applyUserHeight(null)}
        >
          <span className={`rounded-full bg-slate-300 group-hover:bg-slate-400 ${isNarrow ? "w-12 h-1.5" : "w-10 h-1"}`} />
        </div>
      )}

      {/* Pagination (รองรับทั้ง client + server mode) — ซ่อนตอนจัดกลุ่ม (โชว์ทุกแถว) */}
      {!loading && !error && !isGrouped && (() => {
        const { pageIndex, pageSize, pageCount, totalRows, goPage, setSize, canPrev, canNext, rangeStart, rangeEnd } = pagerState();
        return (
        <div className="flex items-center justify-between px-4 py-3 bg-white border-t border-slate-200 flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-500">
              {isServer
                ? <>{rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} จาก <b className="text-slate-700">{totalRows.toLocaleString()}</b></>
                : <>{totalRows} รายการ</>}
              {activeFilterCount > 0 && <span className="text-blue-600 ml-1">(filtered)</span>}
              {selectedCount > 0 && <span className="text-blue-600 ml-1">({selectedCount} เลือก)</span>}
            </span>
            <select value={pageSize} onChange={e => setSize(Number(e.target.value))}
              className="h-7 px-2 text-xs border border-slate-200 rounded text-slate-600 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500">
              {[10, 20, 50, 100].map(size => <option key={size} value={size}>{size} / หน้า</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => goPage(pageIndex - 1)} disabled={!canPrev}
              className="h-7 w-7 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
              <IconChevronLeft />
            </button>
            {Array.from({ length: Math.min(pageCount, 7) }, (_, i) => {
              let page: number;
              if (pageCount <= 7) page = i;
              else if (pageIndex < 4) page = i;
              else if (pageIndex > pageCount - 4) page = pageCount - 7 + i;
              else page = pageIndex - 3 + i;
              return (
                <button key={page} onClick={() => goPage(page)}
                  className={`h-7 w-7 flex items-center justify-center rounded text-sm transition-colors ${
                    pageIndex === page ? "bg-blue-600 text-white font-medium" : "text-slate-500 hover:bg-slate-100"
                  }`}>{page + 1}</button>
              );
            })}
            <button onClick={() => goPage(pageIndex + 1)} disabled={!canNext}
              className="h-7 w-7 flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
              <IconChevronRight />
            </button>
          </div>
        </div>
        );
      })()}

      {/* Row Actions menu (portal — หลุดจากกรอบตาราง ไม่โดน overflow ตัด) */}
      {mounted && rowMenu && menuRowActions.length > 0 && createPortal(
        <>
          <div className="fixed inset-0 z-40" onClick={() => setRowMenu(null)} />
          <div
            className="fixed z-50 min-w-[150px] bg-white border border-slate-200 rounded-lg shadow-lg py-1"
            style={{ top: rowMenu.y + 4, left: Math.max(8, rowMenu.x - 150) }}
          >
            {menuRowActions.filter((action) => !action.show || action.show(rowMenu.row)).map((action) => (
              <button
                key={action.id}
                onClick={() => { action.onClick(rowMenu.row); setRowMenu(null); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                  action.variant === "danger" ? "text-red-600 hover:bg-red-50"
                    : action.variant === "success" ? "text-emerald-700 hover:bg-emerald-50" : "text-slate-700 hover:bg-slate-50"
                }`}>
                {action.icon ?? renderStandardRowActionIcon(actionSettings[action.id]?.iconKey ?? action.iconKey)}
                {action.label}
              </button>
            ))}
          </div>
        </>,
        document.body
      )}

      {/* Bulk Action Bar แบบลอยขอบล่างจอ (ของกลาง BulkActionBar) — เปิดด้วย bulkBarPosition="bottom" */}
      {bulkBarPosition === "bottom" && (
        <BulkActionBar count={selectedCount} unit={bulkUnit} onClear={() => setRowSelection({})}
          extra={!isServer && selectedCount < filteredData.length ? (
            <button type="button" className="underline hover:text-white"
              onClick={() => setRowSelection(Object.fromEntries(table.getFilteredRowModel().rows.map((r) => [r.id, true])))}>
              เลือกทั้งหมด {filteredData.length.toLocaleString("th-TH")} {bulkUnit ?? "รายการ"}ที่ตรงตัวกรอง
            </button>
          ) : undefined}>
          {bulkEditFields.length > 0 && onBulkEdit && (
            <button type="button" onClick={() => guardBig("แก้รายการที่เลือก", () => setBulkEditOpen(true))}
              className="h-8 px-3 text-sm font-medium rounded-lg bg-white/10 text-white hover:bg-white/20"><Icon value="i:pencil" /> แก้รายการที่เลือก</button>
          )}
          {bulkActions.map((action, i) => (
            <button key={i} type="button" onClick={() => guardBig(action.label, () => { action.onClick(selectedRows); if (!action.keepSelection) setRowSelection({}); })}
              className={`h-8 px-3 text-sm font-medium rounded-lg text-white ${action.variant === "danger" ? "bg-rose-600 hover:bg-rose-500" : "bg-white/10 hover:bg-white/20"}`}>
              {action.label}
            </button>
          ))}
        </BulkActionBar>
      )}

      {/* ยืนยันก่อนสั่งงานกับรายการจำนวนมาก (เลือกเกิน BIG_SELECTION) */}
      <ConfirmDialog open={!!bigAsk} onClose={() => setBigAsk(null)}
        title={`ยืนยัน "${bigAsk?.label ?? ""}" กับ ${selectedCount.toLocaleString()} ${bulkUnit ?? "รายการ"}`}
        message={`คุณเลือกไว้ ${selectedCount.toLocaleString()} ${bulkUnit ?? "รายการ"} (เกิน ${BIG_SELECTION}) — ตรวจให้แน่ใจว่าตั้งใจเลือกทั้งหมดนี้จริง`}
        confirmText="ยืนยัน ทำต่อ" variant="danger"
        onConfirm={() => { const a = bigAsk; setBigAsk(null); a?.run(); }} />

      {/* Bulk Edit Modal */}
      {bulkEditOpen && onBulkEdit && (
        <BulkEditGrid
          fields={bulkEditFields}
          rows={selectedRows}
          rowLabel={bulkRowLabel ?? ((r) => {
            const rec = r as Record<string, unknown>;
            // ของกลาง: หาชื่อที่อ่านง่ายก่อน (name_th/name/code/sku/label) แล้วค่อย fallback id
            return String(rec.name_th ?? rec.name ?? rec.code ?? rec.sku ?? rec.label ?? rec.title ?? rec.id ?? "");
          })}
          onClose={() => setBulkEditOpen(false)}
          onApply={async (edits) => {
            const res = await onBulkEdit(edits);
            setRowSelection({});
            setBulkEditOpen(false);
            return res;
          }}
        />
      )}

      {/* Bulk Edit ALL MATCHING (server mode, ข้ามหน้า) */}
      {bulkAllOpen && onBulkEditAllMatching && (
        <BulkEditAllModal
          fields={bulkEditFields}
          count={srvTotal}
          onClose={() => setBulkAllOpen(false)}
          onApply={async (changes) => {
            const res = await onBulkEditAllMatching(changes, { search: debouncedSearch, filters: activeServerFilters });
            setBulkAllOpen(false);
            setRowSelection({});
            return res;
          }}
        />
      )}

      {/* Card config panel */}
      {showCardCfg && (
        <CardConfigDialog
          columns={columns}
          config={effCardCfg}
          onClose={() => setShowCardCfg(false)}
          onSave={(c) => { persistCardCfg(c); setShowCardCfg(false); }}
        />
      )}

      {/* Detail Drawer */}
      {drawerContent && showDrawer && drawerRow && (() => {
        // ลิ้นชักกลาง (สเปกช่องทางขาย หัวข้อ 0 · 2026-12-05): เว้นขอบ · ปุ่ม X · Esc · ลากกว้าง · ก่อนหน้า/ถัดไป ↑↓ ตามแถวที่เห็นในหน้านี้
        const navRows = table.getRowModel().rows;
        const curId = navRows.find((r) => r.original === drawerRow)?.id;
        return (
          <DetailDrawer onClose={() => setShowDrawer(false)}
            title={drawerTitle ? (typeof drawerTitle === "function" ? drawerTitle(drawerRow) : drawerTitle) : "รายละเอียด"}
            nav={curId != null ? { ids: navRows.map((r) => r.id), id: curId, onNavigate: (id) => { const r = navRows.find((x) => x.id === id); if (r) setDrawerRow(r.original); } } : undefined}>
            {drawerContent(drawerRow)}
          </DetailDrawer>
        );
      })()}
    </div>
  );
}

// ============================================================
// ---- Column Filter Panel ----
// ============================================================

function ColumnFilterPanel({
  filterableFields, colFilterValues, data, onSetFilter, onClear, onClose, resultCount,
  filterFieldOptions, onSetFilterable, fetchFilterOptions,
}: {
  filterableFields: FilterableField[];
  colFilterValues: Record<string, ColumnFilterValue>;
  data: Record<string, unknown>[];
  onSetFilter: (key: string, val: ColumnFilterValue) => void;
  onClear: () => void;
  onClose: () => void;
  resultCount: number;
  fetchFilterOptions?: (fieldKey: string) => Promise<{ value: string; label: string }[]>;
  filterFieldOptions?: FilterFieldOption[];
  onSetFilterable?: (fieldId: string, value: boolean) => Promise<void> | void;
}) {
  // F30: popover เลือก field กรอง (บันทึกเข้าทะเบียนกลาง)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const canPick = !!onSetFilterable && (filterFieldOptions?.length ?? 0) > 0;

  const pickerList = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const list = filterFieldOptions ?? [];
    if (!q) return list;
    return list.filter(o => o.label.toLowerCase().includes(q) || o.key.toLowerCase().includes(q));
  }, [filterFieldOptions, pickerQuery]);

  const toggleFilterable = async (opt: FilterFieldOption) => {
    if (!onSetFilterable) return;
    setSavingId(opt.fieldId);
    try { await onSetFilterable(opt.fieldId, !opt.isFilterable); }
    finally { setSavingId(null); }
  };

  const autoDistinct = useMemo(() => {
    const result: Record<string, string[]> = {};
    filterableFields.forEach(f => {
      if (f.type === "select" && !f.options) {
        result[f.key] = [...new Set(data.map(r => String(r[f.key] ?? "")))].filter(v => v && v !== "—" && v !== "null").sort();
      }
    });
    return result;
  }, [data, filterableFields]);

  const getOpts = (f: FilterableField) => f.options ?? (autoDistinct[f.key] ?? []).map(v => ({ value: v, label: v }));

  // field เชื่อมตาราง (เช่น brand_id) → ทำเป็น dropdown เลือก "ชื่อ" แทนช่องพิมพ์ id
  // ดึงคู่ id→label จาก data ที่มี sibling เช่น brand_id ↔ brand_label
  const relLabelKey = (key: string) => (key.endsWith("_id") ? key.slice(0, -3) + "_label" : null);
  const relOptsByField = useMemo(() => {
    const out: Record<string, { value: string; label: string }[]> = {};
    if (data.length === 0) return out;
    const first = data[0] as Record<string, unknown>;
    filterableFields.forEach(f => {
      const lk = relLabelKey(f.key);
      if (!lk || !(lk in first)) return;
      const seen = new Map<string, string>();
      for (const r of data as Record<string, unknown>[]) {
        const id = r[f.key];
        if (id == null || id === "") continue;
        if (!seen.has(String(id))) seen.set(String(id), String(r[lk] ?? id));
      }
      if (seen.size > 0) out[f.key] = [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    });
    return out;
  }, [filterableFields, data]);

  const hasAnyActive = filterableFields.some(f => isColFilterActive(colFilterValues[f.key]));

  return (
    <div className="border-b border-blue-200 bg-blue-50/60 px-4 pt-3 pb-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><IconFilter /> กรองข้อมูล</span>
          <span className="text-xs text-blue-600 font-medium bg-blue-100 px-2 py-0.5 rounded-full">{resultCount} รายการ</span>
        </div>
        <div className="flex items-center gap-3">
          {hasAnyActive && <button onClick={onClear} className="text-xs text-red-500 hover:text-red-700">ล้างทั้งหมด</button>}
          {/* F30: ปุ่มเลือก field กรอง (บันทึกเข้าทะเบียนกลาง — กระทบทุกคน) */}
          {canPick && (
            <div className="relative">
              <button onClick={() => setPickerOpen(o => !o)}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md border transition-colors ${
                  pickerOpen ? "bg-blue-100 border-blue-300 text-blue-700" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}>
                <span className="text-sm leading-none inline-flex"><Icon value="i:plus" /></span> เลือก field กรอง
              </button>
              {pickerOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setPickerOpen(false)} />
                  <div className="absolute right-0 mt-1 z-30 w-72 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-slate-100">
                      <p className="text-[11px] text-slate-400 mb-1.5 px-0.5">ติ๊กเพื่อเพิ่ม/ลบ field ที่กรองได้ (มีผลกับทุกคน)</p>
                      <input type="text" value={pickerQuery} onChange={e => setPickerQuery(e.target.value)}
                        placeholder="ค้นหา field..." autoFocus
                        className="w-full h-7 px-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
                    </div>
                    <div className="max-h-72 overflow-y-auto py-1">
                      {pickerList.length === 0 ? (
                        <p className="px-3 py-4 text-xs text-slate-400 text-center">ไม่พบ field</p>
                      ) : pickerList.map(opt => (
                        <button key={opt.fieldId} onClick={() => toggleFilterable(opt)} disabled={savingId === opt.fieldId}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50 disabled:opacity-50">
                          <span className={`flex items-center justify-center w-4 h-4 rounded border ${
                            opt.isFilterable ? "bg-blue-600 border-blue-600 text-white" : "border-slate-300 bg-white"
                          }`}>{opt.isFilterable && <span className="text-[10px] leading-none inline-flex"><Icon value="i:check" /></span>}</span>
                          <span className="text-xs text-slate-700 flex-1 truncate">{opt.label}</span>
                          {savingId === opt.fieldId && <span className="text-[10px] text-slate-400">กำลังบันทึก…</span>}
                          <span className="text-[10px] text-slate-300 font-mono">{opt.key}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><IconX /></button>
        </div>
      </div>
      {filterableFields.length === 0 ? (
        <div className="text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-lg px-4 py-5 text-center">
          ยังไม่ได้เลือก field สำหรับกรอง — กดปุ่ม <span className="font-medium text-blue-600">+ เลือก field กรอง</span> ด้านบนเพื่อเพิ่ม
        </div>
      ) : (
      <div className="flex flex-wrap gap-3">
        {filterableFields.map(field => {
          const fv = colFilterValues[field.key];
          // field เชื่อมตาราง → dropdown เลือกชื่อ (PickUP) แทนช่องพิมพ์ id
          const relOpts = relOptsByField[field.key];
          if (relOpts) {
            return <SelectFilterCard key={field.key} field={field} opts={relOpts} fetchOptions={fetchFilterOptions} selected={fv?.type === "select" ? fv.selected : []} onChange={sel => onSetFilter(field.key, { type: "select", selected: sel })} />;
          }
          if (field.type === "text") {
            const val = fv?.type === "text" ? fv.value : "";
            return (
              <div key={field.key} className="bg-white border border-slate-200 rounded-lg p-3 min-w-[180px] shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{field.label}</p>
                <div className="relative">
                  <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"><IconSearchSm /></span>
                  <input type="text" value={val} onChange={e => onSetFilter(field.key, { type: "text", value: e.target.value })}
                    placeholder={`ค้นหา ${field.label}...`}
                    className="w-full h-7 pl-6 pr-6 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
                  {val && <button onClick={() => onSetFilter(field.key, { type: "text", value: "" })} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><IconX /></button>}
                </div>
              </div>
            );
          }
          if (field.type === "number") {
            const min = fv?.type === "number" ? fv.min : "";
            const max = fv?.type === "number" ? fv.max : "";
            return (
              <div key={field.key} className="bg-white border border-slate-200 rounded-lg p-3 min-w-[200px] shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{field.label}</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <p className="text-xs text-slate-400 mb-1">จาก</p>
                    <input type="number" value={min} onChange={e => onSetFilter(field.key, { type: "number", min: e.target.value, max })} placeholder="0" className="w-full h-7 px-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
                  </div>
                  <span className="text-slate-400 mt-4">—</span>
                  <div className="flex-1">
                    <p className="text-xs text-slate-400 mb-1">ถึง</p>
                    <input type="number" value={max} onChange={e => onSetFilter(field.key, { type: "number", min, max: e.target.value })} placeholder="∞" className="w-full h-7 px-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
                  </div>
                </div>
                {(min || max) && <button onClick={() => onSetFilter(field.key, { type: "number", min: "", max: "" })} className="mt-2 text-xs text-red-500 hover:text-red-700">ล้าง</button>}
              </div>
            );
          }
          if (field.type === "boolean") {
            const cur = fv?.type === "boolean" ? fv.value : "";
            const choose = (v: "" | "true" | "false") => {
              if (v === "") onSetFilter(field.key, { type: "text", value: "" }); // ล้าง
              else onSetFilter(field.key, { type: "boolean", value: v });
            };
            return (
              <div key={field.key} className="bg-white border border-slate-200 rounded-lg p-3 min-w-[160px] shadow-sm">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{field.label}</p>
                <div className="flex gap-1">
                  {([
                    { v: "", label: "ทั้งหมด" },
                    { v: "true", label: <span className="inline-flex items-center gap-1"><Icon value="i:check" /> ใช่</span> },
                    { v: "false", label: <span className="inline-flex items-center gap-1"><Icon value="i:x" /> ไม่ใช่</span> },
                  ] as const).map(opt => (
                    <button key={opt.v} type="button" onClick={() => choose(opt.v)}
                      className={`flex-1 h-7 px-2 text-xs rounded-md border transition-colors ${
                        cur === opt.v
                          ? "bg-blue-600 border-blue-600 text-white font-medium"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          }
          if (field.type === "select") {
            return <SelectFilterCard key={field.key} field={field} opts={getOpts(field)} fetchOptions={fetchFilterOptions} selected={fv?.type === "select" ? fv.selected : []} onChange={sel => onSetFilter(field.key, { type: "select", selected: sel })} />;
          }
          return null;
        })}
      </div>
      )}
    </div>
  );
}

function SelectFilterCard({ field, opts, selected, onChange, fetchOptions }: {
  field: FilterableField; opts: { value: string; label: string }[]; selected: string[]; onChange: (s: string[]) => void;
  fetchOptions?: (fieldKey: string) => Promise<{ value: string; label: string }[]>;
}) {
  const [search, setSearch] = useState("");
  // server mode / relation: ดึงตัวเลือกที่มีจริงจาก /distinct (ครบทุกค่า ไม่ใช่แค่หน้าเดียว)
  const [fetched, setFetched] = useState<{ value: string; label: string }[] | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!fetchOptions) return;
    let active = true;
    setLoading(true);
    fetchOptions(field.key)
      .then(o => { if (active) setFetched(o); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [fetchOptions, field.key]);
  // ใช้รายการจาก server เป็นหลัก · ถ้าดึงไม่ได้/ว่าง กลับไปใช้ค่าที่ได้จากหน้าปัจจุบัน · ค่าที่ติ๊กไว้แต่ไม่อยู่ในรายการ ก็ยังโชว์ (กันหาย)
  const effectiveOpts = (fetched && fetched.length) ? fetched : opts;
  const merged = effectiveOpts.length || !selected.length
    ? effectiveOpts
    : selected.map(v => ({ value: v, label: v }));
  const filtered = merged.filter(o => !search || o.label.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-3 min-w-[160px] max-w-[220px] shadow-sm">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 flex items-center justify-between">
        <span>{field.label}</span>
        {selected.length > 0 && <span className="text-blue-600 font-bold normal-case">({selected.length})</span>}
      </p>
      {merged.length > 5 && (
        <div className="relative mb-2">
          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"><IconSearchSm /></span>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหา..." className="w-full h-6 pl-6 pr-2 text-xs border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500" />
        </div>
      )}
      <div className="space-y-1 max-h-[140px] overflow-y-auto">
        {filtered.map(opt => (
          <label key={opt.value} className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded">
            <input type="checkbox" checked={selected.includes(opt.value)}
              onChange={e => onChange(e.target.checked ? [...selected, opt.value] : selected.filter(v => v !== opt.value))}
              className="rounded border-slate-300 text-blue-600 w-3.5 h-3.5" />
            <span className="text-xs text-slate-700 truncate">{opt.label}</span>
          </label>
        ))}
        {loading && merged.length === 0 && <p className="text-xs text-slate-400 py-2 text-center">กำลังโหลดตัวเลือก…</p>}
        {!loading && filtered.length === 0 && <p className="text-xs text-slate-400 py-2 text-center">ไม่พบ</p>}
      </div>
      {selected.length > 0 && <button onClick={() => onChange([])} className="mt-2 text-xs text-red-500 hover:text-red-700">ล้าง</button>}
    </div>
  );
}

// ============================================================
// ---- Bulk Edit Modal (CLAUDE.md §18) ----
// ============================================================

// แก้ "ทั้งหมดที่ตรงตัวกรอง" (server mode) — เลือก field + ใส่ค่าเดียวต่อ field → ใช้กับทุกแถวที่ตรง
// export = ของกลาง ใช้ซ้ำได้จากที่อื่น (เช่น SKU browser การ์ด — แก้ N รายการที่เลือก)
//   title/note/applyLabel = ปรับข้อความได้ (default = โหมด "ตรงตัวกรอง")
export function BulkEditAllModal({
  fields, count, onClose, onApply, title, note, applyLabel,
}: {
  fields: BulkEditField[];
  count: number;
  onClose: () => void;
  onApply: (changes: Record<string, unknown>) => Promise<{ affected: number }>;
  title?: string;
  note?: string;
  applyLabel?: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [typed, setTyped] = useState("");
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (k: string) => setSelected((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const needConfirm = count > 20;
  const canApply = selected.size > 0 && (!needConfirm || typed === "CONFIRM");

  const apply = async () => {
    setApplying(true); setErr(null);
    try {
      const changes: Record<string, unknown> = {};
      for (const f of fields) {
        if (!selected.has(f.key)) continue;
        const raw = vals[f.key] ?? "";
        changes[f.key] = f.type === "boolean" ? raw === "true"
          : f.type === "number" ? (raw === "" ? null : Number(raw))
          : f.type === "relation" ? (raw || null)
          : raw;
      }
      const r = await onApply(changes);
      setResult(r.affected);
    } catch (e) { setErr(String(e)); }
    finally { setApplying(false); }
  };

  const btn = "h-9 px-4 text-sm font-medium rounded-lg disabled:opacity-50";
  return (
    <ERPModal open onClose={onClose} title={title ?? `แก้ทั้งหมดที่ตรงตัวกรอง (${count.toLocaleString()} รายการ)`} size="md"
      footer={result != null ? (
        <button onClick={onClose} className={`${btn} text-white bg-blue-600 hover:bg-blue-700`}>เสร็จสิ้น</button>
      ) : (
        <>
          <button onClick={onClose} disabled={applying} className={`${btn} text-slate-700 border border-slate-200 hover:bg-slate-50`}>ยกเลิก</button>
          <button onClick={apply} disabled={applying || !canApply} className={`${btn} text-white bg-amber-600 hover:bg-amber-700`}>{applying ? "กำลังแก้..." : (applyLabel ?? "แก้ทั้งหมด")}</button>
        </>
      )}>
      {result != null ? (
        <div className="py-6 text-center text-sm text-emerald-700"><Icon value="i:circle-check" /> แก้สำเร็จ {result.toLocaleString()} รายการ</div>
      ) : (
        <div className="space-y-3">
          <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800">
            {note ?? <><Icon value="i:alert-triangle" /> จะแก้ <b>ทุกแถวที่ตรงตัวกรอง/ค้นหาปัจจุบัน</b> ({count.toLocaleString()} รายการ) ไม่ใช่แค่ที่เลือกในหน้านี้</>}
          </div>
          {err && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-700"><Icon value="i:alert-triangle" /> {err}</div>}
          <p className="text-xs font-medium text-slate-600">เลือกข้อมูลที่จะแก้ + ใส่ค่าใหม่:</p>
          <div className="space-y-2 max-h-[40vh] overflow-auto">
            {fields.map((f) => (
              <div key={f.key} className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 w-40 flex-shrink-0 text-sm text-slate-700">
                  <input type="checkbox" checked={selected.has(f.key)} onChange={() => toggle(f.key)} /> {f.label}
                </label>
                {selected.has(f.key) && (
                  f.type === "boolean" ? (
                    <select value={vals[f.key] ?? "false"} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className="flex-1 h-8 px-2 text-sm border border-slate-200 rounded bg-white"><option value="true">ใช่</option><option value="false">ไม่ใช่</option></select>
                  ) : f.type === "select" && f.options ? (
                    <select value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className="flex-1 h-8 px-2 text-sm border border-slate-200 rounded bg-white"><option value="">—</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                  ) : f.type === "relation" && f.relationConfig ? (
                    <div className="flex-1"><RelationPicker value={vals[f.key] || null} config={f.relationConfig} onChange={(rid) => setVals((v) => ({ ...v, [f.key]: rid ?? "" }))} /></div>
                  ) : (
                    <input type={f.type === "number" ? "number" : "text"} value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className="flex-1 h-8 px-2 text-sm border border-slate-200 rounded" />
                  )
                )}
              </div>
            ))}
          </div>
          {needConfirm && (
            <div>
              <p className="text-xs text-slate-500 mb-1">พิมพ์ <b>CONFIRM</b> เพื่อยืนยันแก้จำนวนมาก</p>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="CONFIRM"
                className="w-full h-8 px-2 text-sm border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-amber-500" />
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}

function BulkEditGrid<T extends Record<string, unknown>>({
  fields, rows, rowLabel, onClose, onApply,
}: {
  fields: BulkEditField[];
  rows: T[];
  rowLabel: (row: T) => string;
  onClose: () => void;
  onApply: (edits: { row: T; changes: Record<string, unknown> }[]) => Promise<BulkEditResult>;
}) {
  const count = rows.length;
  const rowId = (r: T) => String((r as Record<string, unknown>).id ?? rows.indexOf(r));

  // เลือกคอลัมน์ที่จะแก้
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickOpen, setPickOpen] = useState(false);   // dropdown เลือก field
  const [pickFilter, setPickFilter] = useState("");
  // ค่าต่อ cell: rowId → fieldKey → string ("true"/"false" สำหรับ boolean)
  const [cells, setCells] = useState<Record<string, Record<string, string>>>(() => {
    const c: Record<string, Record<string, string>> = {};
    rows.forEach(r => {
      const id = rowId(r);
      c[id] = {};
      fields.forEach(f => {
        const v = (r as Record<string, unknown>)[f.key];
        c[id][f.key] = f.type === "boolean" ? (v ? "true" : "false") : String(v ?? "");
      });
    });
    return c;
  });
  const [fillVals, setFillVals] = useState<Record<string, string>>({});
  const [typed,    setTyped]    = useState("");
  const [applying, setApplying] = useState(false);
  const [result,   setResult]   = useState<BulkEditResult | null>(null);

  const needsTyped = count > 20;
  const selCols = fields.filter(f => selected.has(f.key));
  const canApply = selected.size > 0 && (!needsTyped || typed === "CONFIRM");

  const toggle = (key: string) =>
    setSelected(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const setCell = (rid: string, key: string, val: string) =>
    setCells(c => ({ ...c, [rid]: { ...c[rid], [key]: val } }));

  // เติมค่าเดียวกันทั้งคอลัมน์
  const fillColumn = (key: string, val: string) =>
    setCells(c => {
      const next = { ...c };
      rows.forEach(r => { const id = rowId(r); next[id] = { ...next[id], [key]: val }; });
      return next;
    });

  const apply = async () => {
    setApplying(true);
    try {
      // ส่งเฉพาะแถวที่ "เปลี่ยนจริง" และเฉพาะ field ที่ค่าต่างจากเดิม → เร็วขึ้นมาก
      const edits = rows.map(r => {
        const id = rowId(r);
        const orig = r as Record<string, unknown>;
        const changes: Record<string, unknown> = {};
        selCols.forEach(f => {
          const raw = cells[id]?.[f.key] ?? "";
          const next = f.type === "boolean" ? raw === "true"
            : f.type === "number" ? (raw === "" ? null : Number(raw))
            : f.type === "relation" ? (raw || null)
            : raw;
          // เทียบกับค่าเดิม — ข้ามถ้าไม่เปลี่ยน
          const prev = f.type === "boolean" ? !!orig[f.key]
            : f.type === "number" ? (orig[f.key] == null || orig[f.key] === "" ? null : Number(orig[f.key]))
            : (orig[f.key] ?? (f.type === "relation" ? null : ""));
          if (next !== prev) changes[f.key] = next;
        });
        return { row: r, changes };
      }).filter(e => Object.keys(e.changes).length > 0);
      setResult(await onApply(edits));
    } finally { setApplying(false); }
  };

  return (
    <ERPModal open onClose={onClose} title="แก้ไขหลายรายการ (ตาราง)" size="xl"
      footer={result ? (
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">เสร็จสิ้น</button>
      ) : (
        <>
          {needsTyped && selCols.length > 0 && (
            <div className="flex items-center gap-2 mr-auto">
              <span className="text-xs text-red-700"><Icon value="i:alert-triangle" /> {count} รายการ — พิมพ์ <b className="font-mono">CONFIRM</b>:</span>
              <input value={typed} onChange={e => setTyped(e.target.value)} placeholder="CONFIRM" autoFocus
                className="h-9 w-28 px-2 text-sm font-mono border border-red-300 rounded focus:outline-none focus:ring-1 focus:ring-red-500" />
            </div>
          )}
          <button onClick={onClose} disabled={applying} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
          <button onClick={apply} disabled={applying || !canApply}
            title={selCols.length === 0 ? "เลือกข้อมูลที่จะแก้ก่อน" : (needsTyped && typed !== "CONFIRM" ? 'พิมพ์ CONFIRM เพื่อยืนยัน' : "")}
            className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {applying ? "กำลังบันทึก..." : `บันทึก ${count} รายการ`}
          </button>
        </>
      )}
    >
      {result ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center">
            <p className="text-3xl font-bold text-emerald-700">{result.success}</p>
            <p className="text-xs text-emerald-600 mt-1">สำเร็จ</p>
          </div>
          <div className={`rounded-xl p-4 text-center border ${result.failed > 0 ? "bg-red-50 border-red-200" : "bg-slate-50 border-slate-200"}`}>
            <p className={`text-3xl font-bold ${result.failed > 0 ? "text-red-600" : "text-slate-400"}`}>{result.failed}</p>
            <p className="text-xs text-slate-500 mt-1">ล้มเหลว</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* เลือกคอลัมน์ที่จะแก้ — dropdown ติ๊ก + ค้นหา */}
          <div>
            <p className="text-xs font-medium text-slate-600 mb-1.5">เลือกข้อมูลที่จะแก้ (เลือกได้หลายช่อง):</p>
            <div className="relative w-full md:w-96">
              <button type="button" onClick={() => setPickOpen((o) => !o)}
                className="w-full h-9 px-3 text-sm text-left border border-slate-200 rounded-md bg-white flex items-center justify-between gap-2">
                <span className={selected.size > 0 ? "text-slate-700" : "text-slate-400"}>
                  {selected.size > 0 ? `เลือกแล้ว ${selected.size} ช่อง` : "เลือกข้อมูลที่จะแก้..."}
                </span>
                <span className="text-slate-400 inline-flex"><Icon value="i:chevron-down" /></span>
              </button>
              {pickOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setPickOpen(false)} />
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-72 overflow-hidden flex flex-col">
                    <div className="p-2 border-b border-slate-100">
                      <input autoFocus value={pickFilter} onChange={(e) => setPickFilter(e.target.value)} placeholder="ค้นหา field..."
                        className="w-full h-8 px-2 text-sm border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500" />
                    </div>
                    <div className="overflow-y-auto">
                      {fields.filter((f) => { const q = pickFilter.trim().toLowerCase(); return !q || f.label.toLowerCase().includes(q) || f.key.toLowerCase().includes(q); }).map((f) => (
                        <label key={f.key} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-slate-50 cursor-pointer">
                          <input type="checkbox" checked={selected.has(f.key)} onChange={() => toggle(f.key)} className="rounded border-slate-300 text-blue-600" />
                          <span className="truncate text-slate-700">{f.label}</span>
                          <code className="ml-auto text-[10px] text-slate-400 flex-shrink-0">{f.key}</code>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
            {/* ที่เลือกแล้ว (chips) */}
            {selected.size > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {fields.filter((f) => selected.has(f.key)).map((f) => (
                  <span key={f.key} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    {f.label}<button type="button" onClick={() => toggle(f.key)} className="hover:text-blue-900 inline-flex"><Icon value="i:x" /></button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {selCols.length === 0 ? (
            <div className="text-center py-10 text-sm text-slate-400 border-2 border-dashed border-slate-200 rounded-lg">
              ติ๊กข้อมูลด้านบนเพื่อเริ่มแก้ไข
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-auto max-h-[50vh]">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 min-w-[160px] sticky left-0 bg-slate-50">รายการ ({count})</th>
                    {selCols.map(f => (
                      <th key={f.key} className="px-3 py-2 text-left min-w-[150px]">
                        <div className="text-xs font-semibold text-slate-600 mb-1">{f.label}</div>
                        {/* เติมทั้งคอลัมน์ */}
                        {f.type === "boolean" ? (
                          <div className="flex gap-1">
                            <button onClick={() => fillColumn(f.key, "true")} className="text-xs px-1.5 py-0.5 bg-white border border-slate-200 rounded hover:bg-emerald-50">เปิดหมด</button>
                            <button onClick={() => fillColumn(f.key, "false")} className="text-xs px-1.5 py-0.5 bg-white border border-slate-200 rounded hover:bg-slate-100">ปิดหมด</button>
                          </div>
                        ) : f.type === "select" ? (
                          <select value="" onChange={e => { if (e.target.value) fillColumn(f.key, e.target.value); }}
                            className="w-full h-6 px-1 text-xs border border-slate-200 rounded font-normal">
                            <option value="">เติมทั้งหมด...</option>
                            {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        ) : f.type === "relation" && f.relationConfig ? (
                          <div className="font-normal"><RelationPicker value={null} config={f.relationConfig}
                            placeholder="เติมทั้งหมด..." onChange={(id) => fillColumn(f.key, id ?? "")} /></div>
                        ) : (
                          <div className="flex gap-1">
                            <input value={fillVals[f.key] ?? ""} onChange={e => setFillVals(v => ({ ...v, [f.key]: e.target.value }))}
                              onKeyDown={e => { if (e.key === "Enter" && fillVals[f.key]) fillColumn(f.key, fillVals[f.key]); }}
                              placeholder="เติมทุกแถว" type={f.type === "number" ? "number" : "text"}
                              className="w-full h-6 px-1.5 text-xs border border-slate-200 rounded font-normal" />
                            <button onClick={() => fillColumn(f.key, fillVals[f.key] ?? "")} title="เติมลงทุกแถว"
                              className="text-xs px-1.5 bg-blue-50 text-blue-600 border border-blue-200 rounded hover:bg-blue-100 inline-flex items-center"><Icon value="i:bolt" /></button>
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(r => {
                    const id = rowId(r);
                    return (
                      <tr key={id} className="hover:bg-slate-50/50">
                        <td className="px-3 py-1.5 text-slate-700 truncate max-w-[200px] sticky left-0 bg-white" title={rowLabel(r)}>{rowLabel(r)}</td>
                        {selCols.map(f => (
                          <td key={f.key} className="px-2 py-1.5">
                            {f.type === "boolean" ? (
                              <input type="checkbox" checked={cells[id]?.[f.key] === "true"}
                                onChange={e => setCell(id, f.key, e.target.checked ? "true" : "false")}
                                className="rounded border-slate-300 text-blue-600" />
                            ) : f.type === "select" ? (
                              <select value={cells[id]?.[f.key] ?? ""} onChange={e => setCell(id, f.key, e.target.value)}
                                className="w-full h-7 px-1 text-sm border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500">
                                <option value="">—</option>
                                {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                              </select>
                            ) : f.type === "relation" && f.relationConfig ? (
                              <RelationPicker value={cells[id]?.[f.key] || null} config={f.relationConfig}
                                onChange={(rid) => setCell(id, f.key, rid ?? "")} />
                            ) : (
                              <input type={f.type === "number" ? "number" : "text"} value={cells[id]?.[f.key] ?? ""}
                                onChange={e => setCell(id, f.key, e.target.value)}
                                className="w-full h-7 px-1.5 text-sm border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500" />
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

        </div>
      )}
    </ERPModal>
  );
}

// ============================================================
// ---- Cards View ----
// ============================================================

type ColMeta = { id: string; header: string; type?: string; cell?: ColumnDef<unknown>["cell"]; col: ColumnDef<unknown> };

function getColMeta<T>(columns: ColumnDef<T>[]): ColMeta[] {
  return columns.map(c => {
    const id = String((c as unknown as Record<string, unknown>).accessorKey ?? (c as unknown as Record<string, unknown>).id ?? "");
    return { id, header: typeof c.header === "string" ? c.header : id, type: c.meta?.type, cell: (c as ColumnDef<unknown>).cell, col: c as ColumnDef<unknown> };
  }).filter(c => c.id && c.id !== "__select__" && c.id !== "__actions__");
}

function fmtValue(v: unknown, type?: string): React.ReactNode {
  if (v == null || v === "") return <span className="text-slate-300">—</span>;
  if (type === "image") return null; // handled separately
  if (typeof v === "boolean") return v ? <Icon value="i:check" /> : "—";
  if (typeof v === "number") return v.toLocaleString("th-TH");
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

// ---- style mappings (Tailwind classes คงที่ — Tailwind detect ได้) ----

const COLS_CLASS: Record<NonNullable<CardConfig["columns"]>, string> = {
  auto: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
  "1":  "grid-cols-1",
  "2":  "grid-cols-1 sm:grid-cols-2",
  "3":  "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  "4":  "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
  "5":  "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5",
};
const IMG_H: Record<NonNullable<CardConfig["imageHeight"]>, string> = {
  sm: "h-24", md: "h-32", lg: "h-48", xl: "h-64",
};
const IMG_ASPECT: Record<NonNullable<CardConfig["imageAspect"]>, string> = {
  square: "aspect-square", wide: "aspect-video", tall: "aspect-[3/4]", auto: "",
};
const PRIMARY_SIZE: Record<NonNullable<CardConfig["primarySize"]>, string> = {
  sm: "text-sm", md: "text-base", lg: "text-lg", xl: "text-xl",
};

function CardsView<T extends Record<string, unknown>>({
  rows, columns, config, onRowClick, zoomScope,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  config: CardConfig;
  onRowClick?: (row: T) => void;
  /** ชื่อจำขนาดการ์ด (มุมมองการ์ดกลาง: − N + / Ctrl+ลูกกลิ้ง) */
  zoomScope?: string;
}) {
  const meta = useMemo(() => getColMeta(columns), [columns]);
  const get = (key: string | undefined) => meta.find(m => m.id === key);

  const primary  = get(config.primary);
  const subtitle = get(config.subtitle);
  const image    = get(config.image);
  const badges   = (config.badges  ?? []).map(get).filter(Boolean) as ColMeta[];
  const metrics  = (config.metrics ?? []).map(get).filter(Boolean) as ColMeta[];
  const lines    = (config.lines   ?? []).map(get).filter(Boolean) as ColMeta[];
  const active   = get(config.active);

  const layout   = config.layout      ?? "vertical";
  const showImg  = layout !== "compact" && !!image;
  const imgH     = IMG_H[config.imageHeight ?? "md"];
  const imgAsp   = IMG_ASPECT[config.imageAspect ?? "auto"];
  const imgFit   = config.imageFit === "contain" ? "object-contain" : "object-cover";
  const colsCls  = COLS_CLASS[config.columns ?? "auto"];
  const priSize  = PRIMARY_SIZE[config.primarySize ?? "md"];
  const isHorizontal = layout === "horizontal";
  const isCompact    = layout === "compact";

  const renderContent = (v: (k: string) => unknown) => (
    <div className={`${isCompact ? "p-2 space-y-1" : "p-3 space-y-2"} flex-1 min-w-0`}>
      {(badges.length > 0 || active) && (
        <div className="flex flex-wrap items-center gap-1">
          {active && (v(active.id)
            ? <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />เปิด</span>
            : <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-full"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" />ปิดอยู่</span>)}
          {badges.map(b => {
            const val = v(b.id);
            if (val == null || val === "") return null;
            return <span key={b.id} className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full">{fmtValue(val, b.type)}</span>;
          })}
        </div>
      )}
      {primary && <h3 className={`${priSize} font-semibold text-slate-900 line-clamp-2`}>{fmtValue(v(primary.id), primary.type)}</h3>}
      {subtitle && <p className="text-xs font-mono text-slate-500">{fmtValue(v(subtitle.id), subtitle.type)}</p>}
      {metrics.length > 0 && (
        <div className={`grid gap-2 ${isCompact ? "" : "pt-2 border-t border-slate-100"} ${metrics.length === 1 ? "" : "grid-cols-2"}`}>
          {metrics.map(m => (
            <div key={m.id}>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide">{m.header}</p>
              <p className="text-sm font-bold text-slate-800 tabular-nums">{fmtValue(v(m.id), m.type)}</p>
            </div>
          ))}
        </div>
      )}
      {lines.length > 0 && (
        <div className={`space-y-0.5 ${isCompact ? "" : "pt-2 border-t border-slate-100"}`}>
          {lines.map(l => (
            <div key={l.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 shrink-0">{l.header}</span>
              <span className="text-slate-700 truncate">{fmtValue(v(l.id), l.type)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // มุมมองการ์ดกลาง (2026-11-20): ปุ่ม − N + และ Ctrl+ลูกกลิ้ง · ค่าเริ่มมาจาก "คอลัมน์ต่อแถว" ที่ตั้งไว้ · แต่ละคนปรับเองแล้วจำ
  // จอแคบลดจำนวนเอง (การ์ดไม่เล็กกว่า 220px → มือถือ 1 ใบต่อแถวเหมือนเดิม) · ตั้ง "1 คอลัมน์" = รายการยาวแบบเดิม ไม่มีซูม
  const cfgCols = config.columns ?? "auto";
  if (cfgCols !== "1") {
    const initial = (cfgCols === "auto" ? 4 : Number(cfgCols)) as GalleryCols;
    return (
      <div className="p-4">
        <CardZoom scope={zoomScope ?? "datatable-cards"} initial={initial} gap="0.75rem" minPx={220}>
          {(z) => <div className="grid gap-3" style={{ gridTemplateColumns: z.template }}>{rows.map((row, i) => cardOf(row, i))}</div>}
        </CardZoom>
      </div>
    );
  }
  return (
    <div className={`grid ${colsCls} gap-3 p-4`}>
      {rows.map((row, i) => cardOf(row, i))}
    </div>
  );

  function cardOf(row: T, i: number) {
        const v = (k: string) => (row as Record<string, unknown>)[k];
        // F29: image field เก็บ r2_key → แปลงเป็น proxy URL
        const rawImg = showImg && image ? v(image.id) : null;
        const url = rawImg
          ? (String(rawImg).startsWith("http") || String(rawImg).startsWith("/api/")
              ? String(rawImg)
              : `/api/r2-image?key=${encodeURIComponent(String(rawImg))}`)
          : null;
        const imgBox = showImg && image ? (
          isHorizontal ? (
            <div className={`shrink-0 w-24 ${imgAsp || "aspect-square"} bg-slate-50 flex items-center justify-center overflow-hidden`}>
              {url ? <img src={String(url)} alt="" className={`w-full h-full ${imgFit}`} /> : <span className="text-slate-300 text-2xl inline-flex"><Icon value="i:photo" /></span>}
            </div>
          ) : (
            <div className={`bg-slate-50 ${imgAsp || imgH} flex items-center justify-center overflow-hidden`}>
              {url ? <img src={String(url)} alt="" className={`w-full h-full ${imgFit}`} /> : <span className="text-slate-300 text-4xl inline-flex"><Icon value="i:photo" /></span>}
            </div>
          )
        ) : null;
        return (
          <div key={String(row.id ?? i)}
            onClick={() => onRowClick?.(row)}
            className={`bg-white border border-slate-200 rounded-xl overflow-hidden transition-all ${onRowClick ? "cursor-pointer hover:border-blue-300 hover:shadow-md" : ""} ${isHorizontal ? "flex" : ""}`}>
            {imgBox}
            {renderContent(v)}
          </div>
        );
  }
}

/* eslint-disable @next/next/no-img-element */

// ---- helper: select dropdown control ใน CardConfigDialog ----
function SelectCfg({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}
        className="w-full h-8 mt-0.5 px-2 text-sm border border-slate-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-500">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

// ============================================================
// ---- Card Config Dialog ----
// ============================================================

function CardConfigDialog<T>({
  columns, config, onClose, onSave,
}: {
  columns: ColumnDef<T>[];
  config: CardConfig;
  onClose: () => void;
  onSave: (c: CardConfig) => void;
}) {
  const meta = useMemo(() => getColMeta(columns), [columns]);
  const [draft, setDraft] = useState<CardConfig>(config);

  const toggleArr = (key: "badges" | "metrics" | "lines", id: string) => {
    setDraft(d => {
      const arr = new Set(d[key] ?? []);
      arr.has(id) ? arr.delete(id) : arr.add(id);
      return { ...d, [key]: [...arr] };
    });
  };

  const optionsForSingle = (label: string) => (
    <option value="">— {label} —</option>
  );

  const presets: { key: string; label: string; icon: string; cfg: Partial<CardConfig> }[] = [
    { key: "vertical",   label: "แนวตั้ง",  icon: "i:layout-cards", cfg: { layout: "vertical",   imageHeight: "md", imageAspect: "auto",   imageFit: "cover", columns: "auto", primarySize: "md" } },
    { key: "horizontal", label: "แนวนอน",  icon: "i:layout-list", cfg: { layout: "horizontal", imageAspect: "square", imageFit: "cover", columns: "2",   primarySize: "md" } },
    { key: "compact",    label: "แน่น",     icon: "i:list", cfg: { layout: "compact",    columns: "auto", primarySize: "sm" } },
    { key: "detailed",   label: "ละเอียด",  icon: "i:layout-grid", cfg: { layout: "vertical",   imageHeight: "lg", imageAspect: "wide",   imageFit: "cover", columns: "2",   primarySize: "lg" } },
  ];

  return (
    <ERPModal open onClose={onClose} title="ตั้งค่าการแสดงผล Card" size="lg"
      footer={
        <>
          <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">ยกเลิก</button>
          <button onClick={() => onSave(draft)} className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">บันทึก</button>
        </>
      }
    >
      <div className="space-y-4">

        {/* Preset */}
        <div>
          <p className="text-xs font-medium text-slate-600 mb-1.5">รูปแบบสำเร็จรูป (เลือกแล้วปรับต่อได้)</p>
          <div className="grid grid-cols-4 gap-2">
            {presets.map(p => {
              const active = (draft.layout ?? "vertical") === p.cfg.layout && (draft.columns ?? "auto") === (p.cfg.columns ?? "auto");
              return (
                <button key={p.key} onClick={() => setDraft(d => ({ ...d, ...p.cfg }))}
                  className={`h-16 flex flex-col items-center justify-center rounded-lg border text-xs font-medium transition-colors ${
                    active ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}>
                  <span className="text-xl mb-0.5 inline-flex"><Icon value={p.icon} /></span>{p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ลุค (advanced) */}
        <div className="bg-slate-50 rounded-lg p-3 grid grid-cols-3 gap-3">
          <SelectCfg label="คอลัมน์ต่อแถว" value={draft.columns ?? "auto"} onChange={v => setDraft({ ...draft, columns: v as CardConfig["columns"] })}
            options={[["auto","ปรับอัตโนมัติ"],["1","1"],["2","2"],["3","3"],["4","4"],["5","5"]]} />
          <SelectCfg label="ความสูงรูป" value={draft.imageHeight ?? "md"} onChange={v => setDraft({ ...draft, imageHeight: v as CardConfig["imageHeight"] })}
            options={[["sm","เล็ก"],["md","กลาง"],["lg","ใหญ่"],["xl","ใหญ่มาก"]]} />
          <SelectCfg label="อัตราส่วนรูป" value={draft.imageAspect ?? "auto"} onChange={v => setDraft({ ...draft, imageAspect: v as CardConfig["imageAspect"] })}
            options={[["auto","อัตโนมัติ"],["square","สี่เหลี่ยม 1:1"],["wide","กว้าง 16:9"],["tall","ตั้ง 3:4"]]} />
          <SelectCfg label="การจัดรูป" value={draft.imageFit ?? "cover"} onChange={v => setDraft({ ...draft, imageFit: v as CardConfig["imageFit"] })}
            options={[["cover","ครอบเต็ม (cover)"],["contain","โชว์ทั้งรูป (contain)"]]} />
          <SelectCfg label="ขนาดหัวข้อ" value={draft.primarySize ?? "md"} onChange={v => setDraft({ ...draft, primarySize: v as CardConfig["primarySize"] })}
            options={[["sm","เล็ก"],["md","กลาง"],["lg","ใหญ่"],["xl","ใหญ่มาก"]]} />
          <SelectCfg label="รูปแบบ" value={draft.layout ?? "vertical"} onChange={v => setDraft({ ...draft, layout: v as CardConfig["layout"] })}
            options={[["vertical","แนวตั้ง"],["horizontal","แนวนอน"],["compact","แน่น (ซ่อนรูป)"],["detailed","ละเอียด"]]} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">หัวข้อหลัก (ตัวใหญ่)</label>
            <select value={draft.primary ?? ""} onChange={e => setDraft({ ...draft, primary: e.target.value || undefined })}
              className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg">
              {optionsForSingle("ไม่แสดง")}
              {meta.map(m => <option key={m.id} value={m.id}>{m.header}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">หัวข้อรอง (ตัวเล็ก)</label>
            <select value={draft.subtitle ?? ""} onChange={e => setDraft({ ...draft, subtitle: e.target.value || undefined })}
              className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg">
              {optionsForSingle("ไม่แสดง")}
              {meta.map(m => <option key={m.id} value={m.id}>{m.header}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">รูปภาพ (ด้านบน card)</label>
            <select value={draft.image ?? ""} onChange={e => setDraft({ ...draft, image: e.target.value || undefined })}
              className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg">
              {optionsForSingle("ไม่แสดง")}
              {meta.filter(m => m.type === "image").map(m => <option key={m.id} value={m.id}>{m.header}</option>)}
            </select>
          </div>
        </div>

        {(["badges", "metrics", "lines"] as const).map(slot => {
          const labels = { badges: "ป้าย (badge)", metrics: "ตัวเลขเด่น (metric)", lines: "ข้อมูลรอง (line)" };
          const desc = { badges: "แสดงเป็น chip สี — เช่น สถานะ แผนก", metrics: "เน้นด้วยตัวใหญ่ — เช่น มูลค่า วันที่", lines: "บรรทัด label: value" };
          const sel = new Set(draft[slot] ?? []);
          return (
            <div key={slot}>
              <p className="text-xs font-medium text-slate-600">{labels[slot]}</p>
              <p className="text-xs text-slate-400 mb-1.5">{desc[slot]}</p>
              <div className="grid grid-cols-3 gap-1.5">
                {meta.map(m => {
                  const on = sel.has(m.id);
                  return (
                    <label key={m.id} className={`flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer text-xs ${on ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                      <input type="checkbox" checked={on} onChange={() => toggleArr(slot, m.id)} className="rounded border-slate-300" />
                      <span className="truncate">{m.header}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </ERPModal>
  );
}

// ============================================================
// ---- Detail Drawer ----
// ============================================================

// เดิมเขียนลิ้นชักเอง (ไม่มีระยะขอบ · ไม่มีปุ่ม X · Esc ไม่ปิด) → ใช้ Drawer กลางแทน 2026-12-05
function DetailDrawer({ onClose, title, nav, children }: {
  onClose: () => void; title: string; nav?: { ids: readonly string[]; id: string; onNavigate: (id: string) => void }; children: React.ReactNode;
}) {
  return (
    <Drawer open onClose={onClose} title={title} size="lg" storageKey="data-table-detail" nav={nav}>
      {children}
    </Drawer>
  );
}

// ============================================================
// ---- Loading / Empty / Error ----
// ============================================================

function LoadingSkeleton({ columns, rows }: { columns: number; rows: number }) {
  return (
    <table data-erp-table="" className="w-full text-sm" style={{ tableLayout: "fixed" }}>
      <thead className="bg-slate-50 border-b border-slate-200">
        <tr>{Array.from({ length: columns }).map((_, i) => (<th key={i} className="px-4 py-2.5"><div className="h-3 w-20 bg-slate-200 rounded animate-pulse" /></th>))}</tr>
      </thead>
      <tbody className="bg-white divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, ri) => (
          <tr key={ri}>
            {Array.from({ length: columns }).map((_, ci) => (
              // ความกว้างแบบคงที่ (อิง index) — ไม่ใช้ Math.random ไม่งั้นแท่งขยับทุก re-render = เห็นเป็นกระพริบ
              <td key={ci} className="px-4 py-3"><div className="h-4 bg-slate-100 rounded animate-pulse" style={{ width: `${65 + ((ri * 7 + ci * 13) % 30)}%`, animationDelay: `${ri * 50}ms` }} /></td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-4">
      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 9h6M9 13h4" /></svg>
      </div>
      <p className="text-sm text-slate-500">{message}</p>
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-red-400">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
      </div>
      <div>
        <p className="text-sm font-medium text-slate-700">เกิดข้อผิดพลาด</p>
        <p className="text-xs text-slate-500 mt-0.5">{message}</p>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="flex items-center gap-1.5 h-8 px-4 text-sm bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 transition-colors">
          <IconRefreshCw /> ลองใหม่
        </button>
      )}
    </div>
  );
}
