"use client";

/**
 * MasterCRUDPage — config-driven page สำหรับ master data
 *
 * ใช้สำหรับสร้างหน้า admin ของ customers / employees / warehouses / departments / units / taxes
 * แต่ละหน้าแค่ pass config object → ได้หน้าครบ list + create + edit + soft delete + bulk + export + audit
 */

import { useState, useEffect, useCallback, useMemo, useRef, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { useUserPref } from "@/lib/use-user-pref";
import { Popover } from "@/components/popover";
import { Icon } from "@/components/icon";
import { formHiddenTabsKey, parseHiddenTabs, toggleHiddenTab, visibleTabKeys } from "@/lib/form-tab-prefs";
import { FORM_LANG_TEAM_KEY, effectiveLangMode, formLangsKey, parseLangList, resolveShownLangs, teamLangsFor, toggleLang, withTeamLangs } from "@/lib/form-lang-prefs";
import { LangSettingsButton } from "@/components/master-crud/lang-settings";
import { ParentSkuPicker, SkuPicker } from "@/components/pickers";   // เลือกต้นทางในป๊อป "คัดลอกจากรุ่นอื่น" (ของกลาง)
import { PlaygroundShell, useShellPresent } from "@/components/playground-shell";
import { takeVoicePrefill } from "@/components/voice-assistant/page-handlers";
import { matchFormFields } from "@/lib/voice-assistant";
import { DataTable, StatusModuleContext, type CardConfig, type DataTableView, type RowAction, type BulkAction, type BulkEditField, type BulkEditResult, type ServerFetchParams, type FilterFieldOption } from "@/components/data-table";
import { getStatusStyle } from "@/lib/status-config";
import { Drawer, ConfirmDialog, ERPModal, DrawerFooterBar } from "@/components/modal";
import { FooterSaveProvider, FooterSaveButton, FooterSaveRegistrar, useFooterSaveHost } from "@/components/footer-save";
import { useSaveShortcut } from "@/components/save-bar/use-save-shortcut";
import { escLayerCount } from "@/lib/esc-stack";
import { isTypingTarget, navArrowDir } from "@/lib/record-nav-keys";
import { buildDuplicateValues } from "@/lib/record-duplicate";
import { useFormDraft } from "@/components/form/use-form-draft";
import { draftDiffers } from "@/lib/form-draft";
import { DateInput } from "@/components/date-input";
import { formatDate } from "@/lib/date";
import { useAuth, usePermission, AccessDenied, type Permission } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { AiPriceTag } from "@/components/ai-price-tag";
import { isBlankText, issueText, PLACEHOLDER_TEXT, staleTranslation, type TextPair } from "@/lib/field-translate";
import { translateFormText } from "@/lib/field-translate-client";
import { AI_FIELD_PARTS } from "@/lib/ai-field-parts";
import { useNewParam, useOpenParam } from "@/lib/open-param";
import { AiNewProductDraftBanner, type AiNewDraftBanner } from "@/components/ai-draft-review/new-product-banner";
import { CopyFromRecordButton } from "./copy-from-record";
import { pushDrawerHistory, type DrawerHistoryHandle } from "@/lib/drawer-history";
import { useRefresh } from "@/lib/refresh-bus";
import { cachedJson, primeCache } from "@/lib/client-cache";
import { resolveRelationLabels } from "@/lib/relation";
import { loadValidationRules, validateValue, type ValidationRule } from "@/lib/validation";
import type { ColumnDef } from "@tanstack/react-table";
import type { FormField, FieldRegistryV2Response, FormLayout } from "@/app/api/admin/field-registry-v2/route";
import { RelationPicker, type RelationConfig } from "@/components/relation-picker";
import { registryFieldType } from "@/lib/registry-fields";
import { ImageInput, ImageCell, ImageGallery } from "@/components/image-input";
import { PngSlot } from "@/components/png-slot";
import { RecordFilesField } from "@/components/record-files";
import { ProductDriveFiles } from "@/components/product-drive-files";
import { FieldCreatorModal } from "@/components/field-creator";
import { LayoutEditorModal } from "@/components/layout-editor";
import { RelationMany2Many, RelationOne2Many, MasterDetailRelation } from "@/components/relation-multi";
import { Related360Grid, useRelated360Count } from "./related-360";   // 🧩 แท็บ "ข้อมูลที่เกี่ยวข้อง (360)" + ตัวเลข
import { ImportWizard } from "@/components/import-wizard";
import { buildImportSchemaFromRegistry } from "@/lib/import";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr, getLang } from "@/lib/lang";
import { hasFieldHistory } from "@/lib/history-fields";
import { PARENT_SKU_FIELD_LANG_DEFAULT, parentSkuExtraTabs, parentSkuPngSlots, parentSkuToolbarExtra } from "./parent-sku-extra-tabs";
import { resolveDefault, evaluateCondition } from "@/lib/field-helpers";
import { computeField, formatComputed, type ComputeFormat } from "@/lib/formula";
import { formatAmount, currencyLabel } from "@/lib/money";
import { MoneyInput } from "@/components/money-input";
import { computedTextValue, textComputeDescribe, textComputeConfigKind } from "@/lib/computed-text";
import { EXTRA_LANGS } from "@/lib/record-translations";
import { ScrollTabs } from "@/components/scroll-tabs";   // แถบแท็บยาวเกิน: กดแล้วเลื่อนให้อยู่กลาง + ปุ่ม ‹ ›
import { useViewportLayout } from "@/components/device-view";   // 📱 จอมือถือ → ลิ้นชักจัดแบบมือถือ
import { useSwipeNav } from "@/lib/use-swipe-nav";             // 📱 ปัดซ้าย-ขวาเปลี่ยนแท็บ (ของกลาง)
import { ScanInput } from "@/components/scan-input";             // 📷 ปุ่มสแกนเปิดระเบียน (ของกลาง: กล้อง/เครื่องยิง/พิมพ์)
import type { ScanHit } from "@/app/api/scan/resolve/route";
import dynamic from "next/dynamic";
import type { StudioField } from "@/components/master-crud/studio-panel";
// 🧩 ทะเบียนหน้าดูเฉพาะโมดูล (config.detailView ตาม moduleKey) — ตัวหน้าโหลดเฉพาะตอนเปิดโมดูลนั้น
import { RECORD_DETAIL_VIEWS } from "@/components/record-detail-views";
import { CodeCheckMessages, useCodeCheck } from "@/components/code-check-hint";
import { CODE_RULE_MODULES } from "@/lib/code-rules";
// 📝 โหมดลงรายละเอียด (ของกลาง) — ปุ่มเลือกโหมด + หน้าจอในโหมด · ตั้งค่าโหมดโหลดเฉพาะตอนเปิด
import { EntryModeExitButton, EntryModeMenu, EntryModePanel, fetchEntryModeStats, lastEntryMode, rememberEntryMode, type EntryModeField } from "@/components/entry-modes";
import { focusFieldWhenReady, type FieldFocusTarget } from "@/lib/field-focus";
import { computeModeProgress, entryModeListHref, isModeIncomplete, modeAppliesTo, modeVisibleTo, resolveEntryModes, type EntryMode, type EntryModeStat } from "@/lib/entry-modes";
// ตัวจัดการรูปเต็ม (คลังรูป · วาดกำกับ · ตรวจรูปซ้ำ) หนัก — ใช้แค่ตอนเปิดแก้รายการ → โหลดตอนเปิดลิ้นชัก (เจ้าของ "ลดไซส์" 2026-11-25)
const ImageManager = dynamic(() => import("@/components/image-manager").then((m) => m.ImageManager), { ssr: false, loading: () => <div className="h-40 animate-pulse rounded-lg bg-slate-50" /> });
// ป้ายนับตัวอักษรต่อร้าน ใต้ชื่อลงขาย (ของกลาง · โหลดเมื่อมีช่องที่ต้องเช็ก)
const PlatformTextCheck = dynamic(() => import("@/components/platform-text-check").then((m) => m.PlatformTextCheck), { ssr: false });
const EntryModeSettings = dynamic(() => import("@/components/entry-modes/settings").then((m) => m.EntryModeSettings), { ssr: false });
// ปุ่ม "📝 ความครบตามโหมด" หัวตาราง (นับทั้งระบบ + กรอง + รายงาน/พิมพ์) — โหลดเฉพาะหน้าที่มีโหมด
const EntryModeStatusButton = dynamic(() => import("@/components/entry-modes/status").then((m) => m.EntryModeStatusButton), { ssr: false });
// ช่อง "รูป Description" ของ Parent SKU — ใส่อัตโนมัติใน MasterRecordDrawer (โหลดเฉพาะตอนใช้)
const ParentDescriptionImages = dynamic(() => import("@/components/parent-description-images").then((m) => m.ParentDescriptionImages), { ssr: false });
// ส่วน "รูป SAMPLE" (อัลบั้ม SAMPLE ที่เชื่อมกับสินค้า · แยกจากรูปขาย) — Parent + SKU ลูก (2026-11-17)
const ProductSampleImages = dynamic(() => import("@/components/sample-images/product-samples").then((m) => m.ProductSampleImages), { ssr: false });
// 🕘 ประวัติเวอร์ชันของสินค้า (Parent/SKU) — ดู/เทียบ/ย้อนกลับ (ของกลาง components/record-versions · lib/record-versions)
const RecordVersionsPanel = dynamic(() => import("@/components/record-versions").then((m) => m.RecordVersionsPanel), { ssr: false });
// 🕘 ไอคอนประวัติรายช่อง (ข้างชื่อช่องที่ระบบจดประวัติ — lib/history-fields)
const FieldHistoryButton = dynamic(() => import("@/components/field-history").then((m) => m.FieldHistoryButton), { ssr: false });
// 📝 ร่างจาก AI (Claude/Codex) รอตรวจ — โหลดเฉพาะ Parent SKU ที่บันทึกแล้ว · ไม่มีร่าง = ไม่แสดงอะไร (components/ai-draft-review)
const AiDraftReview = dynamic(() => import("@/components/ai-draft-review").then((m) => m.AiDraftReview), { ssr: false });
const VERSIONED_ENTITIES = new Set(["parent_skus_v2", "skus_v2"]);
// ตัวเลือกธนาคารกลาง — ใช้กับฟิลด์ข้อความที่ตั้ง options.picker = "bank" (โหลดเฉพาะโมดูลที่ใช้)
const BankPicker = dynamic(() => import("@/components/bank-picker").then((m) => m.BankPicker), { ssr: false });
// เพิ่มหลายรายการแบบ inline (โหลดตอนกดปุ่มเท่านั้น)
const InlineCreatePanel = dynamic(() => import("@/components/master-crud/inline-create").then((m) => m.InlineCreatePanel), { ssr: false });
// ⚙ ตั้ง "ชื่อประกอบจากอะไร" ข้างหัวข้อฟิลด์ computed ที่ตั้งได้ (เช่น Name Platform) — แอดมินเท่านั้น
const NamePartsButton = dynamic(() => import("@/components/name-parts-editor").then((m) => m.NamePartsButton), { ssr: false });
// ⚙ แก้สูตรคำอธิบายเป็นบล็อก (เช่น Platform Description) — เปิด/ปิด/เรียง/แก้ข้อความ
const DescBlocksButton = dynamic(() => import("@/components/desc-blocks-editor").then((m) => m.DescBlocksButton), { ssr: false });
const SkuSupplierList = dynamic(() => import("@/components/sku-supplier-list").then((m) => m.SkuSupplierList), { ssr: false });
// แถบ "🛒 มาจาก Taobao" — ลิงก์ย้อนกลับไปยังรายการในกล่องพักที่จับคู่มาเป็นสินค้าตัวนี้
const SkuTaobaoSource = dynamic(() => import("@/components/sku-taobao-source").then((m) => m.SkuTaobaoSource), { ssr: false });
// "ย้อน BOM" — สินค้าชิ้นนี้ถูกใช้เป็นวัตถุดิบในสูตรของสินค้าตัวไหนบ้าง (แปะในแท็บ BOM)
const BomWhereUsed = dynamic(() => import("@/components/bom-where-used").then((m) => m.BomWhereUsed), { ssr: false });
const SkuSwatchLinks = dynamic(() => import("@/components/sku-swatch-links").then((m) => m.SkuSwatchLinks), { ssr: false });
const SkuTradeHistory = dynamic(() => import("@/components/sku-trade-history").then((m) => m.SkuTradeHistory), { ssr: false });
const AiProductDetailModal = dynamic(() => import("@/components/ai-product-detail").then((m) => m.AiProductDetailModal), { ssr: false });
// หมวดกลางสำหรับลงขาย — picker ค้นหา + เพิ่มหมวดใหม่พร้อมจับคู่ร้านในตัว (ของกลาง)
const CentralCategoryPicker = dynamic(() => import("@/components/central-category-picker").then((m) => m.CentralCategoryPicker), { ssr: false });
const InlineCentralCategoryPicker = dynamic(() => import("@/components/central-category-picker").then((m) => m.InlineCentralCategoryPicker), { ssr: false });
// "ใส่อะไรได้บ้าง" ของ Parent SKU (fits) — ชิปเลือกจากรายการกลาง product_fit_items
const ParentFitField = dynamic(() => import("@/components/parent-fit-picker").then((m) => m.ParentFitField), { ssr: false });
const ParentHighlightField = dynamic(() => import("@/components/parent-fit-picker").then((m) => m.ParentHighlightField), { ssr: false });
// 📐 ช่องใส่ของ (ขนาดด้านใน) ของ Parent SKU — คำนวณว่าใส่ตุ๊กตา/ของอะไรได้ (lib/fit-check)
const ParentCompartmentsField = dynamic(() => import("@/components/compartments-editor").then((m) => m.ParentCompartmentsField), { ssr: false });
// 📝 ปุ่ม "＋ แทรก" ข้างหัวข้อช่องคำอธิบาย (ทะเบียนฟิลด์ ui_style.insert_details) — ข้อความสำเร็จรูป/วัสดุ/ช่อง+ตัวเลข
const DetailInsertButton = dynamic(() => import("@/components/detail-insert").then((m) => m.DetailInsertButton), { ssr: false });

// ✨ ปุ่ม "AI คิด" รายช่อง + กล่องผลใต้ช่อง (ชื่อสินค้า / Introduction / Description ของ Parent SKU)
const TranslateFieldButton = dynamic(() => import("@/components/field-translate").then((m) => m.TranslateFieldButton), { ssr: false });
const TranslateFieldPanel = dynamic(() => import("@/components/field-translate").then((m) => m.TranslateFieldPanel), { ssr: false });
const AiFieldButton = dynamic(() => import("@/components/ai-field-draft").then((m) => m.AiFieldButton), { ssr: false });
const AiFieldPanel = dynamic(() => import("@/components/ai-field-draft").then((m) => m.AiFieldPanel), { ssr: false });

// F20: lazy-load Studio (dnd-kit ~30kb) — โหลดเฉพาะตอนกด "ออกแบบหน้า"
// → ลด bundle ของ master page → startup เร็วขึ้น → กัน Worker 1102
const StudioPanel = dynamic(
  () => import("@/components/master-crud/studio-panel").then((m) => m.StudioPanel),
  { ssr: false },
);

// ---- Helper: map FormField (Registry) → FieldDef (MasterCRUDPage internal) ----

// ของกลาง: แสดงชื่อ relation ที่ "หาเองได้" เมื่อ row ไม่มี {base}_label มาให้
// (กันอาการค้าง skeleton "กำลังโหลดชื่อ…" ถาวร เช่นตอน full-fetch ติด RLS หรือ field ไม่ได้ join ใน list)
function RelationLabelValue({ id, config, style }: { id: string; config?: RelationConfig; style?: React.CSSProperties }) {
  const [label, setLabel] = useState<string | null>(null);
  const [done, setDone]   = useState(false);
  useEffect(() => {
    let alive = true;
    const cfg = (config ?? {}) as RelationConfig;
    const url = cfg.lookup_type
      ? `/api/lookups?type=${encodeURIComponent(cfg.lookup_type)}&include_ids=${encodeURIComponent(id)}&limit=1`
      : cfg.target_table
        ? `/api/admin/picker?table=${encodeURIComponent(cfg.target_table)}&label=${encodeURIComponent(cfg.target_label_field ?? "name")}&include_ids=${encodeURIComponent(id)}&limit=1`
        : null;
    if (!url) { setDone(true); return; }
    apiFetch(url).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const row = ((j.data ?? []) as Array<Record<string, unknown>>).find((o) => String(o.id) === String(id));
      setLabel(row ? String(row.label ?? row.name ?? "") || null : null);
    }).catch(() => {}).finally(() => { if (alive) setDone(true); });
    return () => { alive = false; };
  }, [id, config]);
  if (label) return <span className="text-sm text-slate-800" style={style}>{label}</span>;
  if (!done)  return <span className="inline-block h-3.5 w-24 rounded bg-slate-100 animate-pulse align-middle" title={tr("กำลังโหลดชื่อ…", "Loading name…")} />;
  // โหลดแล้วไม่พบชื่อ (เช่น record ถูกลบ) → โชว์รหัสสั้น ๆ ไม่ค้าง skeleton
  return <span className="text-sm text-slate-400" style={style} title={id}>{String(id).slice(0, 8)}…</span>;
}

// Default render สำหรับ relation field — อ่าน label จาก row[`{key}_label`] หรือ row[`{key}_name`]
function defaultRelationCellRender(key: string) {
  // strip _id suffix สำหรับหา key ของ label
  const base = key.endsWith("_id") ? key.slice(0, -3) : key;
  return (value: unknown, row?: Record<string, unknown>): React.ReactNode => {
    if (!row) return value ? <span className="inline-block h-3.5 w-20 rounded bg-slate-100 animate-pulse align-middle" title={tr("กำลังโหลดชื่อ…", "Loading name…")} /> : <span className="text-slate-300">—</span>;
    const label = row[`${base}_label`] ?? row[`${base}_name`];
    const secondary = row[`${base}_secondary`];
    if (label) return (
      <span className="text-sm text-slate-700">
        {String(label)}
        {secondary != null && String(secondary) !== "" && <span className="ml-1 text-xs text-slate-400">· {String(secondary)}</span>}
      </span>
    );
    if (value) return <span className="inline-block h-3.5 w-20 rounded bg-slate-100 animate-pulse align-middle" title={tr("กำลังโหลดชื่อ…", "Loading name…")} />;
    return <span className="text-slate-300">—</span>;
  };
}

// ข้อ 3: passthrough wrapper ระดับโมดูล (identity คงที่) — ใช้เมื่ออยู่ใต้ layout ร่วม
// เพื่อไม่ให้ subtree (ตาราง) remount ทุก render
function ShellPassthrough({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function registryToFieldDef(
  rf: FormField,
  cellRenderers?: Record<string, (v: unknown, row?: Record<string, unknown>) => React.ReactNode>,
): FieldDef {
  // map ui_field_type → FieldDef.type (ของกลาง lib/registry-fields — ตารางแก้ไขแบบตารางของเว็บใช้ตัวเดียวกัน)
  const fieldType: FieldDef["type"] = registryFieldType(rf.ui_field_type);

  const opts = (rf.options as { options?: string[] })?.options;
  // ป้ายภาษาไทยของตัวเลือก (ของกลาง) — เก็บที่ทะเบียน field: options.labels = { "ค่าที่เก็บ": "ป้ายที่คนเห็น" }
  const rawLabels = (rf.options as { labels?: Record<string, string> })?.labels;
  const optLabels = rawLabels && typeof rawLabels === "object" && !Array.isArray(rawLabels) ? rawLabels : undefined;
  const optLabel  = (v: string) => optLabels?.[v] || v;
  const relCfg = rf.relation_config as RelationConfig | undefined;
  const key = rf.column_name ?? rf.field_key;
  const customRender = cellRenderers?.[key];

  // สกุลเงินของฟิลด์ (ทะเบียนกลาง options.currency / options.currency_field) — currency type ไม่ตั้ง = THB
  const curOpt = rf.options as { currency?: string; currency_field?: string } | null;
  const currencyCode  = curOpt?.currency || (rf.ui_field_type === "currency" && !curOpt?.currency_field ? "THB" : undefined);
  const currencyField = curOpt?.currency_field || undefined;
  const hasCurrency   = !!(currencyCode || currencyField);

  // computed: อ่านสูตร/รูปแบบจาก relation_config (เก็บไว้ที่นั่นเพื่อเลี่ยง migrate DB)
  const compCfg = rf.relation_config as { kind?: string; formula?: string; format?: ComputeFormat; decimals?: number; summary?: boolean; text_compute?: string } | undefined;
  const isComputed = fieldType === "computed";
  const compFormula  = isComputed ? compCfg?.formula : undefined;
  const compFormat   = isComputed ? (compCfg?.format ?? "number") : undefined;
  const compDecimals = isComputed ? (compCfg?.decimals ?? 2) : undefined;
  const textCompute  = isComputed ? compCfg?.text_compute : undefined;   // computed ที่ให้ผลเป็นข้อความ

  // default cellRender
  const effectiveCellRender: ((v: unknown, row?: Record<string, unknown>) => React.ReactNode) | undefined =
    customRender
      ?? (isComputed
          ? (_v: unknown, row?: Record<string, unknown>) => {
              if (textCompute) return <span className="text-sm text-slate-800">{computedTextValue(textCompute, (row ?? {}) as Record<string, unknown>, compCfg as Record<string, unknown> | undefined) ?? "—"}</span>;
              const n = computeField(compFormula, (row ?? {}) as Record<string, unknown>);
              return <span className="text-sm tabular-nums text-slate-800">{formatComputed(n, compFormat, compDecimals)}</span>;
            }
          : fieldType === "relation"
          ? defaultRelationCellRender(key)
          : fieldType === "image"
            ? (v: unknown) => <ImageCell r2Key={v as string | null} size={40} />
          : fieldType === "date"
            ? (v: unknown) => v ? <span className="text-sm tabular-nums text-slate-700">{formatDate(v)}</span> : <span className="text-slate-300">—</span>
          : fieldType === "select" && optLabels
            // select ที่ตั้งป้ายไทยไว้ → ตารางโชว์ป้าย ไม่ใช่ค่าดิบอังกฤษ
            ? (v: unknown) => {
                const k = String(v ?? "");
                return k ? <span className="text-sm text-slate-700">{optLabel(k)}</span> : <span className="text-slate-300">—</span>;
              }
          : hasCurrency && fieldType === "number"
            // ฟิลด์เงิน: โชว์สกุลถูกต้องตามทะเบียน (ตายตัว หรือตามฟิลด์อื่นในแถว เช่น currency)
            ? (v: unknown, row?: Record<string, unknown>) => {
                if (v == null || v === "" || isNaN(Number(v))) return <span className="text-slate-300">—</span>;
                const cur = currencyCode ?? (currencyField ? row?.[currencyField] : undefined);
                return <span className="text-sm tabular-nums text-slate-700">{formatAmount(Number(v), cur)}</span>;
              }
            : undefined);

  // Sprint 9: validation_rules → validations array
  const valRules = rf.validation_rules as { rules?: string[] } | undefined;

  return {
    key,
    fieldId:     rf.id,            // F11B: registry id สำหรับ Studio save
    label:       tr(rf.field_label, rf.field_label_en || rf.field_label),
    labelTh:     rf.field_label,
    labelEn:     rf.field_label_en ?? "",
    type:        fieldType,
    required:    rf.is_required,
    options:     opts,
    optionLabels: optLabels,
    placeholder: rf.placeholder ?? undefined,
    // คำอธิบายช่อง 2 ภาษา (ทะเบียนฟิลด์ help_text_en · ว่าง = ใช้ไทย)
    helpText:    rf.help_text ? tr(rf.help_text, rf.help_text_en || rf.help_text) : undefined,
    colSize:     rf.is_visible ? rf.width : undefined,
    isVisible:   rf.is_visible,          // F23: Studio column toggle
    width:       rf.width,
    showInForm:  rf.show_in_form,         // F23: Studio form toggle
    // Sprint 9: เปลี่ยน is_editable=false → readonly (แสดงแต่ disable) ไม่ใช่ซ่อน
    hideInForm:  !rf.show_in_form,
    readonly:    !rf.is_editable,
    formSpan:    (Math.min(3, Math.max(1, Number(rf.form_column_span) || 1))) as 1 | 2 | 3,
    filterable:  rf.is_filterable,
    sortable:    rf.is_sortable,
    cellRender:  effectiveCellRender,
    relationConfig: relCfg && relCfg.target_table ? relCfg : undefined,
    currencyCode, currencyField,
    optionsRaw:  (rf.options as Record<string, unknown>) ?? {},
    groupKey:    rf.group_key,
    order:       rf.display_order,
    validations: Array.isArray(valRules?.rules) ? valRules.rules : undefined,
    // Sprint 12
    defaultValue:      rf.default_value,
    defaultExpression: rf.default_expression,
    inlineEditable:    rf.is_inline_editable,
    bulkEditable:      rf.is_bulk_editable,
    sensitive:         rf.is_sensitive,
    // Sprint 13
    conditionRules:    rf.condition_rules ?? null,
    // Studio style presets
    uiStyle:           (rf.ui_style as Record<string, unknown>) ?? undefined,
    // computed field
    formula:         compFormula,
    computeFormat:   compFormat,
    computeDecimals: compDecimals,
    textCompute:     textCompute,
    textComputeCfg:  textCompute ? (compCfg as Record<string, unknown> | undefined) : undefined,
    summarize:       isComputed ? !!compCfg?.summary : undefined,
  };
}


// เทมเพลตต่อแท็ก (product_families.template) — ใช้คุมการแสดงฟิลด์ + ค่าตั้งต้น (รวมแบบ union)
type FamilyTemplate = {
  show_fields?:     string[];
  hide_fields?:     string[];
  hide_sections?:   string[];
  required_fields?: string[];
  defaults?:        Record<string, unknown>;
};
// template ใน DB อาจเป็นแบบใหม่ { parent_sku, sku } หรือแบบเก่า (flat = ของ Parent SKU)
type FamilyTemplateRaw = FamilyTemplate & { parent_sku?: FamilyTemplate; sku?: FamilyTemplate };
function scopedTpl(raw: FamilyTemplateRaw | undefined | null, scope: "parent_sku" | "sku"): FamilyTemplate {
  if (!raw) return {};
  if (raw.parent_sku !== undefined || raw.sku !== undefined) return (raw[scope] ?? {}) as FamilyTemplate;
  return scope === "parent_sku" ? (raw as FamilyTemplate) : {};   // legacy flat = Parent SKU
}

// resolveDefault + evaluateCondition: ย้ายไป @/lib/field-helpers (Sprint 14)

// ---- Group config (Sprint 7) ----
// defaultOpen = true ทุก section — user ขอ "ดึงมาไม่ครบ" ปัญหามาจาก collapse
// ปุ่ม "ยุบทั้งหมด" มีอยู่ใน FormSections header
// คำยืนยันการลบถาวร — รับทั้งไทยและอังกฤษ (โหมด EN พิมพ์ไทยไม่ได้) · เทียบแบบตัวพิมพ์ใหญ่
const CONFIRM_DELETE_WORDS = ["ลบ", "DELETE"];

// ชื่อกลุ่ม/หัวข้อในฟอร์ม — เก็บทั้ง 2 ภาษา แล้วเลือกภาษาตอนอ่าน (getGroupConfig)
// ห้ามใส่ tr() ตรงนี้ เพราะค่าคงที่ระดับไฟล์ถูกคำนวณตอน import — ก่อนระบบรู้ภาษาที่ผู้ใช้เลือก
const GROUP_CONFIG: Record<string, { label: string; labelEn: string; icon: string; defaultOpen: boolean; order: number }> = {
  core:      { label: "ข้อมูลหลัก",     labelEn: "Main info",            icon: "📋", defaultOpen: true, order: 10 },
  relations: { label: "ความสัมพันธ์",  labelEn: "Relations",            icon: "🔗", defaultOpen: true, order: 20 },
  product:   { label: "คุณสมบัติ",      labelEn: "Attributes",           icon: "✨", defaultOpen: true, order: 25 },
  specs:     { label: "ขนาด/สเปก",     labelEn: "Size / specs",         icon: "📐", defaultOpen: true, order: 30 },
  supplier:  { label: "ผู้จำหน่าย",     labelEn: "Supplier",             icon: "🏭", defaultOpen: true, order: 35 },
  content:   { label: "เนื้อหา",        labelEn: "Content",              icon: "📝", defaultOpen: true, order: 40 },
  pricing:   { label: "ราคา & ต้นทุน",  labelEn: "Price & cost",         icon: "💰", defaultOpen: true, order: 50 },
  money:     { label: "เงินต้น & ดอกเบี้ย", labelEn: "Principal & interest", icon: "💰", defaultOpen: true, order: 51 },
  period:    { label: "ระยะเวลา",        labelEn: "Period",               icon: "📅", defaultOpen: true, order: 53 },
  progress:  { label: "ความคืบหน้าการผ่อน", labelEn: "Repayment progress",  icon: "📊", defaultOpen: true, order: 52 },
  pay:       { label: "ค่าจ้าง",         labelEn: "Wages",                icon: "💰", defaultOpen: true, order: 52 },
  term:      { label: "ระยะเวลา/สถานะ", labelEn: "Term / status",        icon: "📅", defaultOpen: true, order: 54 },
  media:     { label: "รูปภาพ/ไฟล์",    labelEn: "Images / files",       icon: "🖼️", defaultOpen: true, order: 55 },
  bom:       { label: "BOM (สูตรผลิต)", labelEn: "BOM (recipe)",         icon: "📐", defaultOpen: true, order: 58 },
  status:    { label: "สถานะ",          labelEn: "Status",               icon: "🟢", defaultOpen: true, order: 60 },
  other:     { label: "อื่น ๆ",         labelEn: "Other",                icon: "📦", defaultOpen: true, order: 80 },
  system:    { label: "ระบบ",           labelEn: "System",               icon: "⚙️", defaultOpen: false, order: 90 },
};

function getGroupConfig(key: string) {
  const g = GROUP_CONFIG[key];
  // แปลตอนอ่าน (ไม่ใช่ตอน import) → ตรงกับภาษาที่ผู้ใช้เลือกจริง
  // หมวดที่ตั้งชื่อเองใน Studio (ไม่อยู่ในรายการ) → ใช้ชื่อที่ตั้งไว้ทั้ง 2 ภาษา
  if (!g) return { label: key, icon: "📁", defaultOpen: false, order: 99 };
  return { ...g, label: tr(g.label, g.labelEn) };
}

// ---- Status summary cards (ของกลาง) ----
// ป้าย/สีสถานะใช้แหล่งกลาง lib/status-config.ts (ชุดเดียวกับ StatusBadge ในตาราง — กันป้ายขัดกัน)
// รองรับป้ายรายโมดูลผ่าน getStatusStyle(code, moduleKey)

function StatusCards({
  options, counts, total, active, onPick, moduleKey,
}: {
  options: string[];
  counts: Record<string, number>;
  total: number;
  active: string | null;
  onPick: (v: string | null) => void;
  moduleKey?: string;
}) {
  const trCards = useT();
  const card = (key: string | null, label: string, count: number, m?: ReturnType<typeof getStatusStyle>) => {
    const on = active === key;
    return (
      <button key={key ?? "__all__"} type="button" onClick={() => onPick(on ? null : key)}
        className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl border bg-white transition-all
          ${on ? `ring-2 ${m?.ring ?? "ring-blue-400"} border-transparent` : "border-slate-200 hover:border-slate-300"}`}>
        {m ? <span className={`w-2 h-2 rounded-full ${m.dot}`} /> : <span className="w-2 h-2 rounded-full bg-slate-300" />}
        <div className="text-left leading-tight">
          <div className={`text-lg font-semibold tabular-nums ${m?.text ?? "text-slate-700"}`}>{count.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500">{label}</div>
        </div>
      </button>
    );
  };
  return (
    <div className="flex flex-wrap gap-2 mb-3">
      {card(null, trCards("ทั้งหมด", "All"), total)}
      {options.map((o) => { const m = getStatusStyle(o, moduleKey); return card(o, m.label, counts[o] ?? 0, m); })}
    </div>
  );
}

// ---- Field types ----

export type FieldDef = {
  key:        string;
  /** F11B: erp_module_fields.id — ใช้ตอน Studio บันทึก layout (group/order) */
  fieldId?:   string;
  /** ชื่อที่แสดงตามภาษาปัจจุบัน (แปลแล้ว) — ห้ามเอาไปบันทึกลงทะเบียน ใช้ labelTh/labelEn */
  label:      string;
  /** ชื่อดิบจากทะเบียน (ไทย/อังกฤษ) — Studio ต้องใช้ค่าดิบ ไม่ใช่ค่าที่แปลแล้ว */
  labelTh?:   string;
  labelEn?:   string;
  /** ของเสริมใต้ช่อง (ฟอร์ม+หน้าดู) — เช่น ป้ายนับตัวอักษรต่อร้านใต้ Name Platform (ใส่ตอนประกอบช่อง) */
  belowAddon?: React.ReactNode;
  /** ของเสริมต่อท้ายหัวข้อช่อง (ฟอร์ม+หน้าดู) — ตอนนี้ใช้กับปุ่มสลับ TH/EN รายช่อง (ใส่ตอนประกอบช่องที่จะโชว์ ไม่ได้มาจากทะเบียน) */
  labelAddon?: React.ReactNode;
  type:       "text" | "number" | "date" | "boolean" | "select" | "textarea" | "relation" | "image" | "many2many" | "one2many" | "computed";
  /** computed: สูตรคำนวณ เช่น "qty * price_est" (อ้างชื่อ field ในระเบียนเดียวกัน) */
  formula?:   string;
  /** computed: สูตรข้อความสำเร็จรูป (lib/computed-text) — ให้ผลเป็นข้อความ */
  textCompute?: string;
  /** computed: relation_config ทั้งก้อนของฟิลด์ (สูตรที่ตั้งค่าได้ เช่น name_parts ของ Name Platform) */
  textComputeCfg?: Record<string, unknown>;
  /** computed: รูปแบบผลลัพธ์ */
  computeFormat?: ComputeFormat;
  /** computed: จำนวนทศนิยม */
  computeDecimals?: number;
  /** computed: แสดงผลรวม (sum) ท้ายคอลัมน์ในตาราง */
  summarize?: boolean;
  required?:  boolean;
  options?:   string[];                   // สำหรับ select
  /** ป้ายที่คนเห็นของแต่ละตัวเลือก (ค่าที่เก็บ → ป้ายไทย) — ตั้งที่ Studio หรือ options.labels ในทะเบียน field */
  optionLabels?: Record<string, string>;
  placeholder?: string;
  /** help text แสดงใต้ label ใน form */
  helpText?:  string;
  /** ขนาดในตาราง (ไม่ระบุ = ซ่อนจาก table) */
  colSize?:   number;
  /** F23: แสดงใน list table (Studio toggle) */
  isVisible?: boolean;
  /** F23: ความกว้าง column (px) */
  width?:     number;
  /** F23: แสดงใน form drawer (Studio toggle) */
  showInForm?: boolean;
  /** ซ่อนใน form drawer */
  hideInForm?: boolean;
  /** Sprint 9: แสดงใน form แต่แก้ไม่ได้ (disabled) */
  readonly?:  boolean;
  /** custom cell render ใน table (row available เพื่ออ่าน sibling fields เช่น *_label สำหรับ relation) */
  cellRender?: (value: unknown, row?: Record<string, unknown>) => React.ReactNode;
  /** กว้างใน form drawer: 1 / 2 / 3 (default 1) */
  formSpan?:  1 | 2 | 3;
  /** validation rule keys ที่จะรัน (เช่น ['required','email']) */
  validations?: string[];
  /** เปิด column filter ใน DataTable */
  filterable?: boolean;
  /** filter type override (default: auto จาก type) */
  filterType?: "text" | "number" | "select";
  /** เปิด sort ใน DataTable (default: true) */
  sortable?: boolean;
  /** เปิด bulk edit สำหรับ field นี้ */
  bulkEditable?: boolean;
  /** ฟิลด์ข้อมูลลับ (ไม่ให้ bulk edit อัตโนมัติ) */
  sensitive?: boolean;
  /** config สำหรับ relation field (FK picker) */
  relationConfig?: RelationConfig;
  /** สกุลเงินตายตัวของฟิลด์ (เช่น "THB"/"RMB") — จาก options.currency ในทะเบียนฟิลด์ */
  currencyCode?: string;
  /** สกุลเงินตามฟิลด์อื่นในรายการ (เช่น "currency") — จาก options.currency_field */
  currencyField?: string;
  /** options ดิบจากทะเบียน (ไว้ merge ตอน Studio save — ไม่ทับ select choices) */
  optionsRaw?: Record<string, unknown>;
  /** Studio style presets (ขนาด/หนา/เอียง/ขีดเส้นใต้/สี/ฟอนต์/จัดชิด/ไฮไลต์) */
  uiStyle?:   Record<string, unknown>;
  /** Sprint 7: section group สำหรับ form layout */
  groupKey?:  string;
  /** Sprint 7: lower number = ขึ้นก่อนใน group + section ordering */
  order?:     number;
  /** Sprint 12: static default ตอน Create */
  defaultValue?: string | null;
  /** Sprint 12: dynamic default — 'now()' | 'today()' | 'current_user()' | 'uuid()' */
  defaultExpression?: string | null;
  /** Sprint 12: เปิดดับเบิ้ลคลิก cell แก้ในตารางได้ */
  inlineEditable?: boolean;
  /** Sprint 13: เงื่อนไขแสดงในฟอร์ม — {show_if: {field, operator, value}} */
  conditionRules?: Record<string, unknown> | null;
  /** render field พิเศษในฟอร์ม เช่น รายการลูกที่ต้องเก็บชั่วคราวก่อนบันทึก parent */
  renderForm?: (ctx: {
    value: unknown;
    onChange: (value: unknown) => void;
    recordId: string | null;
    disabled: boolean;
    mode: "view" | "edit";
    form: Record<string, unknown>;
  }) => React.ReactNode;
  /** render field พิเศษในหน้า detail */
  renderDetail?: (ctx: {
    value: unknown;
    recordId: string | null;
    editable: boolean;
    /** widget ที่บันทึกเองจากหน้า "ดู" (เช่น ป๊อปเลือก) แจ้งค่าใหม่ → ฟอร์ม/ค่าตั้งต้นตรงกับ DB (กดแก้ไขต่อไม่เห็นค่าเก่า) */
    onSaved?: (value: unknown) => void;
    form: Record<string, unknown>;
  }) => React.ReactNode;
};

export type MasterCRUDSaveContext = {
  id: string;
  form: Record<string, unknown>;
  isCreate: boolean;
  actor?: string | null;
};

/** ของที่หน้าดูเฉพาะโมดูล (config.detailView) ได้รับ — อ่านค่า + บันทึกผ่านเส้นทางกลาง (PATCH + audit ที่ API) */
export type DetailViewCtx = {
  recordId: string;
  /** ค่าปัจจุบันของระเบียน (อัปเดตทันทีหลังบันทึก) */
  values: Record<string, unknown>;
  fields: FieldDef[];
  canEdit: boolean;
  /** กำลังโหลดค่าเต็มของระเบียน (ตอนเปิด/เลื่อนรายการ) */
  loading: boolean;
  /** บันทึกหลายช่องในครั้งเดียว → null = สำเร็จ (ค่าในหน้าเปลี่ยนตามที่ระบบบันทึกจริง) · ข้อความ = ไม่สำเร็จ */
  save: (patch: Record<string, unknown>) => Promise<string | null>;
  /** เปิดฟอร์มแก้ไขเต็ม (ของกลาง) */
  edit: () => void;
  /** โฟลเดอร์อัปโหลดรูปของโมดูลนี้ (ImageInput folder) */
  uploadFolder: string;
};

export type MasterCRUDConfig = {
  /** ภาษาเริ่มต้นรายช่อง (ช่องไทยที่มีคู่ ui_style.lang_en) — "app" = ตามภาษาหน้าเว็บ · "th" = ไทยก่อนเสมอ
   *  ใช้จนกว่าผู้ใช้กดเลือกภาษาเอง (ปุ่มบนฟอร์ม หรือปุ่ม TH/EN ของช่อง) */
  fieldLangDefault?: Record<string, "app" | "th">;
  /** entity path (เช่น 'customers' → /api/master/customers) */
  apiPath:        string;
  /** ID สำหรับ DataTable saved views + table layout */
  tableId:        string;
  /** title display */
  title:          string;
  description?:   string;
  icon?:          string;
  /** เลย์เอาต์ฟอร์ม: "tabs" (ค่าเริ่มต้น = แบ่งกลุ่มเป็นแท็บ) หรือ "sections" (ทุกกลุ่มเรียงลงมาหน้าเดียว เลื่อนดู) */
  formLayout?:    "tabs" | "sections";
  /**
   * คลิกแถวแล้วไป "หน้าเต็มของ record นั้น" แทนเปิด drawer ฟอร์มยาว
   * ใช้กับโมดูลที่มีหน้ารายละเอียดอ่านง่ายกว่าอยู่แล้ว (เช่น พนักงาน → /payroll/employees/<id>)
   * ไม่ใส่ = พฤติกรรมเดิม (เปิด drawer) → โมดูลอื่นไม่กระทบ
   */
  recordHref?:    (row: Record<string, unknown>) => string;
  /** permission keys */
  permissions: {
    view:   Permission;
    create: Permission;
    edit:   Permission;
  };
  /**
   * field schema — สอง mode:
   *   - static: ให้ fields[] array (legacy)
   *   - dynamic: ให้ moduleKey → MasterCRUDPage โหลดจาก Field Registry (sprint 2+)
   * ระบุได้ทั้งสอง (dynamic จะ override static)
   */
  fields?:   FieldDef[];
  /** dynamic field loading จาก erp_module_fields */
  moduleKey?: string;
  /** ฟังก์ชัน custom สำหรับ cellRender override (key → fn) — ใช้กับ dynamic mode */
  cellRenderers?: Record<string, (value: unknown, row?: Record<string, unknown>) => React.ReactNode>;
  /** custom field ในฟอร์ม (key → renderForm) — merge เข้า field จาก Registry ได้ (คู่กับ cellRenderers) */
  formRenderers?: Record<string, FieldDef["renderForm"]>;
  /** ปิดปุ่ม "เพิ่มหลายรายการ (inline)" ของโมดูลนี้ (ค่าเริ่มต้น = เปิด ถ้ามีสิทธิ์สร้าง) */
  inlineCreate?: boolean;
  /**
   * ตรวจแต่ละแถวในตาราง "เพิ่มหลายรายการ" ก่อนบันทึก (ของกลาง)
   * เช่น ใบจ่ายเงินกู้: ยอดที่แยกต้องรวมได้เท่ากับยอดจ่ายรวม
   * คืน { ok:false, message } → แถวนั้นขึ้น ⚠ และปุ่มบันทึกจะกดไม่ได้
   */
  inlineRowCheck?: (data: Record<string, unknown>) => { ok: boolean; message?: string } | null;
  /**
   * ของกลาง — บรรทัดข้อความ "สด" ใต้ช่องกรอก ที่คิดจากค่าอื่นในฟอร์มตอนนั้น
   * (ต่างจาก help_text ในทะเบียนฟิลด์ ซึ่งเป็นข้อความตายตัว)
   * เช่น "เบิกได้อีก ฿1,200,000" ใต้ช่องยอดเบิก · "สต๊อกคงเหลือ 25 ชิ้น" ใต้ช่องจำนวน
   * key = ชื่อฟิลด์ · คืน null ถ้ายังไม่มีอะไรจะบอก
   */
  fieldHints?: Record<string, (ctx: {
    value: unknown;
    form: Record<string, unknown>;
    recordId: string | null;
    mode: "view" | "edit";
  }) => React.ReactNode>;
  /** custom field ในหน้า "ดู" (key → renderDetail) — คู่กับ formRenderers */
  detailRenderers?: Record<string, FieldDef["renderDetail"]>;
  /** กล่องลบ: โชว์ "สิ่งที่ผูกอยู่" + ตัวเลือกลบพ่วง (เช่น Parent SKU: รูป/ตัวลูก) · apply เรียกก่อนลบตัวหลัก */
  deleteExtras?: {
    fetch: (id: string) => Promise<{ items: { icon: string; label: string; count: number }[]; options: { key: string; label: string }[] }>;
    apply: (id: string, selected: Record<string, boolean>, mode: "soft" | "hard") => Promise<void>;
  };
  /** แถบ custom เหนือฟอร์ม "ตอนสร้างใหม่" เท่านั้น (เช่น แม่แบบ) — รับค่าฟอร์มปัจจุบัน + setter */
  createFormHeader?: (ctx: { form: Record<string, unknown>; updateForm: (patch: Partial<Record<string, unknown>>) => void }) => React.ReactNode;
  /** ปุ่ม/ลิงก์เพิ่มเติมบนหัวหน้า (ซ้ายของ ปรับแต่ง/นำเข้า/เพิ่ม) เช่น "พิมพ์ฟอร์ม" */
  headerActions?: () => React.ReactNode;
  /** unique key field (default: 'code') */
  uniqueKey?: string;
  /** 💾 กู้ข้อมูลที่พิมพ์ค้าง (เก็บในเครื่อง) — ค่าเริ่ม เปิด · false = ปิด (เช่น ฟอร์มที่มีข้อมูลลับมาก) */
  formDraft?: boolean;
  /** ปุ่ม "⧉ ทำสำเนา" ในลิ้นชัก (ค่าเริ่ม เปิด เมื่อมีสิทธิ์สร้าง) · false = ปิด (เช่น โมดูลมีปุ่มคัดลอกของตัวเองแล้ว) */
  duplicate?: boolean;
  /** ช่องที่ไม่ต้องคัดลอกตอนทำสำเนา (นอกจากรหัส/ช่องห้ามซ้ำที่ระบบตัดให้อยู่แล้ว) */
  duplicateExcludeKeys?: string[];
  /** entity_type สำหรับ audit log export */
  exportEntityType?: string;
  /** searchableKeys */
  searchKeys?: string[];
  /**
   * Base URL ก่อน apiPath
   * default = "/api/master/"  → RPC pattern (legacy: customers/employees/etc.)
   * override = "/api/master-v2/" → REST pattern (Master Data v2: parent-skus/skus/partners)
   */
  apiBase?: string;
  /**
   * API ของโมดูลนี้เป็นแบบ REST เดียวกับ master-v2 (GET list/{id} · POST · PATCH {id} · DELETE {id}?hard=1 · ส่ง number/boolean จริง)
   * ใช้กับ apiBase ที่ไม่ใช่ master-v2 เช่น "/api/belt-builder/" — ไม่ใส่ = เดาจากชื่อ apiBase (เดิม)
   */
  restApi?: boolean;
  /** field ที่เป็น soft-delete (default 'active' for RPC, 'is_active' for v2) */
  activeField?: string;
  /** ซ่อนคอลัมน์ "สถานะ เปิด/ปิดใช้งาน" + แท็บ เปิดอยู่/ปิดอยู่ — ใช้กับตารางผลลัพธ์ที่ไม่มีฟิลด์ active
   *  (เช่น payroll_lines/payslips ที่มีแต่ status เอกสาร ไม่มี active boolean) */
  hideActiveStatus?: boolean;
  /** ปิดปุ่มลบถาวรสำหรับเอกสารที่ต้องเก็บประวัติ เช่น Payroll Periods */
  allowPermanentDelete?: boolean;
  /** จำนวน row ที่ดึงตอนโหลด (client mode, default 200) */
  pageLimit?: number;
  /** hook หลังบันทึก parent สำเร็จ ใช้กับข้อมูลลูกที่มากับฟอร์ม เช่น วันหยุดประจำงวด */
  afterSave?: (ctx: MasterCRUDSaveContext) => Promise<void> | void;
  /** รูป/ไฟล์แนบหลายรายการแบบของกลาง ใช้ erp_playground_attachments + R2 */
  mediaGallery?: {
    entityType?: string;
    title?: string;
    description?: string;
    maxItems?: number;
    maxSizeBytes?: number;
    imageOnly?: boolean;
    /** เลย์เอาต์: grid (ค่าเริ่มต้น) หรือ gallery (รูปหลักใหญ่บน + รูปย่อยล่าง แบบ Design Sheet) */
    layout?: "grid" | "gallery";
  };
  /**
   * 🖼 ช่องใหญ่ใส่ PNG พื้นใส ในคอลัมน์ซ้ายใต้รูป (ของกลาง PngSlot) — เช่น "รูปตัดพื้น (PNG)" ของ Parent SKU
   * field = คอลัมน์ r2 key (ไม่โชว์ซ้ำในฟอร์มขวา) · save = บันทึกเอง (ไม่ส่ง = PATCH ของกลาง) → คืนข้อความผิดพลาด/null
   * ใส่/เปลี่ยน/เอาออกได้เลยในโหมดดู (กั้นด้วยสิทธิ์แก้) · โมดูลต้องมีรูปปก (cover_image_r2_key) ถึงมีคอลัมน์ซ้าย
   */
  sidePngSlots?: { field: string; label: string; hint?: string; save?: (recordId: string, key: string | null) => Promise<string | null> }[];
  /** ไฟล์แนบราย record (ของกลาง) — เก็บใน Supabase Storage · ลบ record ถาวร → ลบไฟล์ตามไปด้วย */
  fileAttachments?: {
    entityType?: string;
    title?: string;
    description?: string;
    maxItems?: number;
    maxSizeBytes?: number;
    /** "drive" = เก็บใน Google Drive โฟลเดอร์ของรายการ (ใหญ่ถึง 5GB + เลือกจากโฟลเดอร์กลาง) — ตอนนี้รองรับเฉพาะสินค้า parent_skus_v2 / skus_v2 (ProductDriveFiles) · ไม่ใส่ = Supabase เหมือนเดิม */
    storage?: "drive";
  };
  /** section พิเศษในฟอร์ม (เช่น รูป Description ของ Parent SKU) — render เมื่อเปิดฟอร์ม */
  extraFormSection?: (ctx: { recordId: string | null; readonly: boolean }) => React.ReactNode;
  /** section พิเศษเต็มความกว้าง ใต้ฟอร์ม (โหมดดู) — เช่น ตารางร้านที่จำหน่ายในหน้า SKU (ของกลาง) */
  recordSections?: { key: string; title?: string; render: (ctx: { recordId: string; row: Record<string, unknown>; readonly: boolean; refresh: () => Promise<void> }) => React.ReactNode }[];
  /** section พิเศษ "บนสุด" ของหน้าดู (เหนือแท็บ) — เช่น การ์ดยอดหนี้ + ควรตรวจ + ในหน้ากระแสเงินสด (สเปกการเงิน 0.1) */
  drawerTopSections?: { key: string; render: (ctx: { recordId: string; row: Record<string, unknown>; readonly: boolean; refresh: () => Promise<void> }) => React.ReactNode }[];
  /**
   * หัว drawer ตอนดูระเบียน (สเปกการเงิน 0.1) — title = ชื่อรายการแทนชื่อโมดูล · subtitle = รหัส · ประเภท · badges = ป้ายสถานะ/บริษัท
   * ไม่ส่ง = หัวเดิม (ชื่อโมดูล)
   */
  drawerHeader?: (row: Record<string, unknown>) => { title?: string; subtitle?: React.ReactNode; badges?: React.ReactNode } | null;
  /** ความกว้าง drawer [ปกติ, ตอนกดขยาย] px เช่น [540, 860] · ไม่ส่ง = ขนาดเดิม + ขยาย 80% จอ */
  drawerExpandWidths?: [number, number];
  /** แท็บพิเศษต่อโมดูล — โผล่ในแถบแท็บ (ต่อจากแท็บจาก Field Registry) เช่น "🛍 เว็บไซต์" ของ Parent SKU */
  //   after = ตำแหน่งตั้งต้นเมื่อตัวออกแบบหน้ายังไม่ได้วาง (ต่อท้ายแท็บ key นี้ · ไม่ใส่ = ต่อท้ายสุด)
  extraTabs?: { key: string; label: string; icon?: string; inTab?: string; after?: string; render: (ctx: { recordId: string | null; readonly: boolean }) => React.ReactNode }[];
  /**
   * 🧩 หน้า "ดูรายละเอียด" ที่ออกแบบเฉพาะโมดูล (จุดเสียบของกลาง) — แทนแถบสลับภาษา + แท็บฟิลด์ เฉพาะตอน "ดู" ระเบียนที่บันทึกแล้ว
   * ฟอร์มแก้ไข/สร้างใหม่ + แถบหัว/แถบล่าง (ก่อนหน้า/ถัดไป/ลบ/แก้ไข) ยังเป็นของกลางเหมือนเดิม
   * ไม่ส่ง = ดูทะเบียน components/record-detail-views ตาม moduleKey · ไม่มีทั้งคู่ = หน้าดูมาตรฐาน
   */
  detailView?: (ctx: DetailViewCtx) => React.ReactNode;
  /**
   * ปุ่ม "✨ ให้ AI คิดรายละเอียดสินค้า" ในฟอร์ม (ของกลาง) — ใช้กับโมดูลที่มีช่อง
   * name_th / introduction / description (+ คู่อังกฤษ) และมีรูปสินค้าให้ AI ดู
   * AI ไม่แตะช่องขนาด/น้ำหนักโดยตั้งใจ · ตั้งคำสั่งรายแบรนด์ได้ที่ งาน → ตั้งค่า → คำสั่ง AI
   */
  aiProductDetail?: boolean;
  /**
   * ปุ่ม "📋 คัดลอกจากตัวอื่น" ข้างหัวข้อแต่ละกลุ่มในฟอร์ม (ของกลาง)
   * กดแล้วค้นหาระเบียนอื่นในโมดูลเดียวกัน → เอาค่าเฉพาะกลุ่มนั้นมาเติมในฟอร์ม (ยังไม่บันทึก)
   * ไม่คัดลอก: รหัส/บาร์โค้ด/รูปปก/สถานะ/วันเวลา (ดู NEVER_COPY ใน copy-from-record.tsx)
   */
  copyFromRecord?: boolean;
  /** คีย์ที่ห้ามคัดลอกเพิ่มเติมเฉพาะโมดูลนี้ */
  copyExcludeKeys?: string[];
  /**
   * ปุ่ม "📋 คัดลอกจากรุ่นอื่น" บนแถบเครื่องมือของลิ้นชัก — ทุกกลุ่มในครั้งเดียว (ตารางเทียบ ตอนนี้ ↔ จะได้ + ติ๊กเลือก)
   * กดได้ทั้งโหมดดู (เติมแล้วสลับเป็นโหมดแก้ให้) และโหมดแก้ · ยังไม่บันทึกจนกดบันทึก (เจ้าของขอ 2026-11-11)
   */
  copyFromRecordToolbar?: boolean;
  /**
   * หน้าตาการ์ดในโหมดการ์ด (มือถือเปิดเป็นการ์ดเอง) — ทับค่าตั้งต้น { รูปปก · ชื่อ · รหัส }
   *   เช่น SKU: layout "horizontal" + ป้ายสี + ราคา + สถานะ (เจ้าของขอ 2026-11-12 "phone responsive")
   *   ใส่ได้เฉพาะช่องที่เป็นคอลัมน์ของตาราง (ช่องลับที่ผู้ใช้ไม่มีสิทธิ์ = ไม่โชว์เอง)
   */
  cardConfig?: Partial<CardConfig>;
  /**
   * 📷 ปุ่ม "สแกน" บนหัวหน้ารายการ (กล้องมือถือ / เครื่องยิงบาร์โค้ด / พิมพ์รหัส) → หาผ่าน /api/scan/resolve (ของกลาง) แล้วเปิดลิ้นชักเลย
   *   resolve(hit) คืน id ของระเบียนในโมดูลนี้ · คืน null = ของที่สแกนไม่ได้อยู่หน้านี้ (โชว์ลิงก์ไปหน้าของมันแทน)
   */
  scanOpen?: { resolve: (hit: ScanHit) => string | null };
  /**
   * ของเสริมท้ายแถบเครื่องมือของลิ้นชัก (ชิดขวา) เช่น ป้าย "ต้องแก้ N อย่าง" ของ Parent SKU
   *   goto({ tab }) = ไปแท็บพิเศษ · goto({ field }) = ไปแท็บที่มีช่องนี้ (หาจาก layout) · คืน false = หาแท็บไม่เจอ
   *   version = updated_at ของระเบียน (เปลี่ยนเมื่อบันทึก → ของเสริมโหลดใหม่ได้)
   */
  toolbarExtra?: (ctx: { recordId: string; version: string; goto: (t: { tab?: string; field?: string }) => boolean }) => React.ReactNode;
  /**
   * F19: server-side pagination — ดึงทีละหน้าจาก server (กัน Worker 1102 ถาวร)
   * เหมาะกับ dataset ใหญ่ (>500 rows เช่น parent-skus, skus)
   * Trade-off: ปิด client filter/saved-views (search + pagination ทำที่ server)
   */
  serverMode?: boolean;
  /**
   * อ่านอย่างเดียว — ซ่อนปุ่มสร้าง/แก้/ลบ (ใช้กับหน้าแสดงข้อมูลที่คำนวณแล้ว
   * เช่น payroll lines / payslips ที่ห้ามแก้ตรง ๆ) — ของกลาง
   */
  readOnly?: boolean;
  /**
   * กลุ่ม A: โชว์ทุก column ที่ลงทะเบียนไว้เป็น default (ไม่สนใจ is_visible)
   * เหมาะกับหน้าที่ field ไม่เยอะ (skeleton/operation) — ผู้ใช้ยังซ่อนเองได้ทีหลังผ่าน Column Manager
   */
  defaultShowAllColumns?: boolean;
  /**
   * ตัวกรองตายตัว (baseFilter) — ใช้ทำ "มุมมองกรองไว้แล้ว" ของตารางเดียวกัน
   * เช่น Customers = partners ที่ is_customer=true (ผู้ใช้ลบตัวกรองนี้ไม่ได้)
   * รูปแบบเดียวกับ column filter ที่ส่งให้ API: { col: { type, value/min/max/selected } }
   */
  baseFilter?: Record<string, unknown>;
  /** query string เพิ่มเติมที่ต้องส่งไปกับ list API เช่น period_id ของหน้า payroll */
  extraQuery?: Record<string, string | number | boolean | null | undefined>;
  /**
   * ค่าเริ่มต้นตอนกดสร้างใหม่ (ทับค่า default จาก Field Registry)
   * เช่น สร้างจากหน้า Customers → ตั้ง is_customer=true ให้อัตโนมัติ
   */
  createDefaults?: Record<string, unknown>;
  /**
   * bulk action เพิ่มเติม (เช่น "สร้างใบสั่งซื้อ" บนหน้า PR) — ของกลาง
   * ระบบจะ refresh ตารางให้อัตโนมัติหลัง onClick เสร็จ
   */
  extraBulkActions?: Array<{
    label: string;
    onClick: (selected: Record<string, unknown>[]) => Promise<void> | void;
    variant?: "default" | "danger";
  }>;
  /**
   * แทนที่ฟอร์ม "เพิ่ม" มาตรฐานด้วย UI เอง (เช่น SKU Wizard) — ของกลาง
   * ปุ่ม "+ เพิ่ม" จะเรียก node นี้แทน drawer ปกติ · เรียก onCreated เมื่อสร้างเสร็จ (refresh ตารางให้เอง)
   * label = ข้อความบนปุ่ม (ไม่ใส่ = "+ เพิ่ม{title}")
   */
  customCreate?: {
    label?: string;
    render: (args: { open: boolean; onClose: () => void; onCreated: () => void }) => React.ReactNode;
  };
  /**
   * ปุ่ม/แผงเสริมข้างหัวข้อกลุ่มในฟอร์ม (key = group_key) — ของกลาง ใช้ได้ทุกโมดูล
   * เช่น กลุ่ม "ความคืบหน้าการผ่อน" มีปุ่ม "บันทึกการจ่าย" เปิด popup ได้จากในหน้าเลย
   * ctx.refresh() = โหลดค่าของระเบียนนี้ใหม่ + refresh ตาราง (ช่องที่ผู้ใช้กำลังพิมพ์ค้างไว้จะไม่ถูกทับ)
   */
  sectionActions?: Record<string, (ctx: {
    recordId: string | null;
    form: Record<string, unknown>;
    mode: "view" | "edit";
    refresh: () => Promise<void>;
  }) => React.ReactNode>;
  /**
   * ปุ่มรายแถวเพิ่มเติม (เช่น "คัดลอก") — ของกลาง · refresh ตารางให้อัตโนมัติหลัง onClick
   */
  extraRowActions?: Array<{
    label: string;
    icon?: string;
    variant?: "default" | "danger";
    onClick: (row: Record<string, unknown>) => Promise<void> | void;
    show?: (row: Record<string, unknown>) => boolean;
  }>;
};

type Row = Record<string, unknown> & { id: string; active?: boolean };

// ข้อความ "ขีดไว้" ที่ถือว่าเท่ากับว่าง (ข้อมูลนำเข้าเก่ามักใส่ขีดแทนค่าว่าง) — ใช้กับตัวแปลภาษา

// SWR-lite cache สำหรับ "แถวในตาราง" (client mode) — อยู่ข้ามการสลับโมดูลใน session เดียว
// เปลี่ยนโมดูลแล้วกลับเข้ามาใหม่ → โชว์ของเดิมทันที (ไม่เห็น "กำลังโหลด" กระพริบ) แล้วแอบโหลดสดเบื้องหลัง
// key = URL เต็ม (รวม filter) · เก็บแถวที่ enrich label แล้ว · จำกัดจำนวน key กันบวม
const listRowCache = new Map<string, Row[]>();
function setListCache(url: string, rows: Row[]) {
  if (listRowCache.size > 30 && !listRowCache.has(url)) {
    const first = listRowCache.keys().next().value;
    if (first) listRowCache.delete(first);
  }
  listRowCache.set(url, rows);
}
function buildListUrl(
  apiBase: string, apiPath: string, pageLimit: number | undefined,
  baseFilter: Record<string, unknown> | undefined, extraQueryString: string,
  urlFilter: Record<string, unknown>,
): string {
  const limit = pageLimit ?? 200;  // F19: ลด default 500 → 200 (กัน Worker 1102)
  const mergedBf = { ...urlFilter, ...(baseFilter ?? {}) };
  const bf = Object.keys(mergedBf).length > 0
    ? `&filters=${encodeURIComponent(JSON.stringify(mergedBf))}` : "";
  return `${apiBase}${apiPath}?limit=${limit}&include_inactive=true${bf}${extraQueryString}`;
}

// ============================================================
// MasterCRUDPage component
// ============================================================

/**
 * โหมด embedded (drawer-only): เปิด "drawer เก่าตัวจริง" ของ MasterCRUD เดี่ยวๆ จากที่อื่น (เช่น SKU browser)
 * โดยไม่ render ตาราง — auto-open record ที่ส่งมา + แจ้ง onClose/onChanged กลับ
 */
export type EmbeddedDrawer = {
  recordId: string | null;        // null = โหมดสร้างใหม่
  onClose: () => void;
  onChanged?: () => void;
  navIds?: string[];              // รายการ id สำหรับปุ่ม ◀ ก่อนหน้า / ถัดไป ▶
  startInEdit?: boolean;          // เปิดมาในโหมดแก้เลย (เช่นกดปุ่ม ✎ จากการ์ด)
  entryMode?: string | null;      // 📝 เปิดแล้วเข้าโหมดลงรายละเอียดนี้เลย (key ของโหมด · เช่นงานในโหมดทำงาน)
  focusTarget?: FieldFocusTarget | null; // 🎯 เปิดแล้วพาไปแท็บ/ช่องนี้ + ใส่เคอร์เซอร์ + กะพริบ (lib/field-focus)
};

export function MasterCRUDPage({ config, embedded }: { config: MasterCRUDConfig; embedded?: EmbeddedDrawer }) {
  const canView   = usePermission(config.permissions.view);
  const canCreate = usePermission(config.permissions.create) && !config.readOnly;
  const canEdit   = usePermission(config.permissions.edit)   && !config.readOnly;
  // ไฟล์แนบเก็บ Google Drive (สินค้า Parent/SKU) → ProductDriveFiles · อื่น ๆ = RecordFilesField (Supabase) เหมือนเดิม
  const fileDriveEntity = (() => {
    const fa = config.fileAttachments;
    if (fa?.storage !== "drive") return null;
    const et = fa.entityType ?? config.exportEntityType ?? config.moduleKey ?? config.apiPath;
    return et === "parent_skus_v2" || et === "skus_v2" ? et : null;
  })();
  const { user, can } = useAuth();
  const apiBase    = config.apiBase ?? "/api/master/";
  const activeField = config.activeField ?? "active";
  // REST pattern = master-v2 หรือโมดูลที่ประกาศ restApi เอง (เช่น /api/belt-builder/*) → ส่ง number/boolean จริง + มี GET /[id]
  const isRest     = !!config.restApi || (config.apiBase ?? "").includes("master-v2");
  const allowPermanentDelete = config.allowPermanentDelete !== false;
  const extraQueryString = useMemo(() => {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(config.extraQuery ?? {})) {
      if (value == null || value === "") continue;
      qs.set(key, String(value));
    }
    const s = qs.toString();
    return s ? `&${s}` : "";
  }, [config.extraQuery]);

  // ---- Dynamic field loading (Sprint 2) ----
  // ถ้ามี moduleKey — load fields config จาก Field Registry
  // ไม่งั้นใช้ config.fields ที่ส่งมา (static legacy)
  const [registryFields, setRegistryFields] = useState<FormField[] | null>(null);
  const [registryLayout, setRegistryLayout] = useState<FormLayout>(null);  // กลุ่ม B
  const [primaryField, setPrimaryField] = useState<string | null>(null);   // ฟิลด์แสดงชื่อหลัก (ปัก 🎯) — ของกลาง
  const [registryLoading, setRegistryLoading] = useState(!!config.moduleKey);
  // กฎ section โชว์เฉพาะแท็ก (whitelist): sectionKey → tagId[]
  const [sectionTagRules, setSectionTagRules] = useState<Record<string, string[]>>({});
  // 📝 โหมดลงรายละเอียดที่ตั้งไว้ (ดิบจาก erp_modules.config.entry_modes · undefined = ใช้ชุดตั้งต้นในโค้ด)
  const [entryModesRaw, setEntryModesRaw] = useState<unknown>(undefined);

  useEffect(() => {
    if (!config.moduleKey) return;
    setRegistryLoading(true);
    // Phase 3a — ใช้ cache (สลับ module ไปมาไม่ดึงใหม่)
    cachedJson<FieldRegistryV2Response>(`/api/admin/field-registry-v2?module=${encodeURIComponent(config.moduleKey)}`)
      .then((res) => {
        if (res.error) console.error("Field Registry load error:", res.error);
        else { setRegistryFields(res.fields); setRegistryLayout(res.layout ?? null); setSectionTagRules(res.section_tag_rules ?? {}); setPrimaryField(res.primary_field ?? null); setEntryModesRaw(res.entry_modes); }
      })
      .catch((e) => console.error("Field Registry load failed:", e))
      .finally(() => setRegistryLoading(false));
  }, [config.moduleKey]);

  // F30: โหลดทะเบียน field ใหม่ (ใช้ซ้ำ — Studio save + toggle filterable) — ต้องสด + อัปเดต cache
  const refreshRegistry = useCallback(async () => {
    if (!config.moduleKey) return;
    setRegistryLoading(true);
    try {
      const url = `/api/admin/field-registry-v2?module=${encodeURIComponent(config.moduleKey)}`;
      // no-store: registry GET ตั้ง Cache-Control max-age=300 → หลังเพิ่ง toggle/save ต้องดึงสด
      // ไม่งั้น browser คืนของเก่า → ติ๊ก "เลือก field กรอง" แล้ว checkbox/facet ไม่อัปเดตจนกว่า reload
      const r = await apiFetch(url, { cache: "no-store" });
      const res = (await r.json()) as FieldRegistryV2Response;
      if (!res.error) {
        setRegistryFields(res.fields); setRegistryLayout(res.layout ?? null); setSectionTagRules(res.section_tag_rules ?? {}); setPrimaryField(res.primary_field ?? null); setEntryModesRaw(res.entry_modes);
        primeCache(url, res);   // อัปเดต cache ให้ตรงกับของใหม่
      }
    } finally {
      setRegistryLoading(false);
    }
  }, [config.moduleKey]);

  // F30: toggle is_filterable เข้าทะเบียนกลาง (กระทบทุกคน) — จากปุ่ม "เลือก field กรอง"
  const handleSetFilterable = useCallback(async (fieldId: string, value: boolean) => {
    const r = await apiFetch("/api/admin/field-registry-v2/bulk", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [fieldId], patch: { is_filterable: value } }),
    });
    if ((await r.json()).error) throw new Error("set filterable failed");
    await refreshRegistry();
  }, [refreshRegistry]);

  // คำนวณ effective fields — Registry มาก่อน, fallback ไป static config.fields
  // Sprint 8: filter sensitive fields ที่ user ไม่มี permission
  // + สิทธิ์ระดับฟิลด์ตาม role (ของกลาง): ซ่อนฟิลด์ที่ไม่มีสิทธิ์เห็น / ทำ read-only ถ้าแก้ไม่ได้
  //   ว่าง = ทุกคน · admin เห็น/แก้ได้เสมอ (server ก็บังคับซ้ำอีกชั้น)
  const roleOk = useCallback((roles: string[] | null | undefined) => {
    if (!roles || roles.length === 0) return true;
    const role = user?.role;
    return role === "admin" || (!!role && roles.includes(role));
  }, [user]);

  const effectiveFields: FieldDef[] = useMemo(() => {
    // ของกลาง: merge custom renderForm/renderDetail จาก config เข้าทุก field (รวมที่มาจาก Registry)
    const applyFormRenderers = (fields: FieldDef[]): FieldDef[] => {
      const { formRenderers: fr, detailRenderers: dr } = config;
      if (!fr && !dr) return fields;
      return fields.map((f) => {
        const patch: Partial<FieldDef> = {};
        if (fr?.[f.key]) patch.renderForm = fr[f.key];
        if (dr?.[f.key]) patch.renderDetail = dr[f.key];
        return Object.keys(patch).length ? { ...f, ...patch } : f;
      });
    };
    if (registryFields && registryFields.length > 0) {
      const fromRegistry = registryFields
        .filter((rf) => {
          if (rf.is_sensitive && rf.sensitive_permission && !can(rf.sensitive_permission as Parameters<typeof can>[0])) return false;
          if (!roleOk(rf.view_roles)) return false;   // role นี้ไม่มีสิทธิ์เห็น → ซ่อนคอลัมน์/ฟิลด์
          return true;
        })
        .map((rf) => {
          const fd = registryToFieldDef(rf, config.cellRenderers);
          if (!roleOk(rf.edit_roles)) fd.readonly = true;   // แก้ไม่ได้ → read-only ในฟอร์ม
          return fd;
        });
      const registryKeys = new Set(fromRegistry.map((f) => f.key));
      const configOnlyFields = (config.fields ?? []).filter((f) => (f.renderForm || f.renderDetail) && !registryKeys.has(f.key));
      return applyFormRenderers([...fromRegistry, ...configOnlyFields]);
    }
    return applyFormRenderers(config.fields ?? []);
  }, [registryFields, config.fields, config.cellRenderers, config.formRenderers, config.detailRenderers, can, roleOk]);

  // auto-derive searchKeys จาก Registry ถ้ามี
  const effectiveSearchKeys: string[] = useMemo(() => {
    if (registryFields && registryFields.length > 0) {
      return registryFields
        .filter((f) => f.is_searchable)
        .map((f) => f.column_name ?? f.field_key);
    }
    return config.searchKeys ?? ["name", "code"];
  }, [registryFields, config.searchKeys]);

  // ข้อ 2: related fields — field ที่ดึงค่าจากตารางที่เชื่อมมาโชว์ (read-only, ไม่มี column จริง)
  const relatedFields = useMemo(
    () => (registryFields ?? []).filter((f) => f.ui_field_type === "related"),
    [registryFields],
  );
  // cache: key = "<target_module_key>.<target_field>" → { [target_id]: value }
  const relatedMapsRef = useRef<Record<string, Record<string, unknown>>>({});
  // เก็บ relatedFields ใน ref → ให้ ensureRelatedMaps/enrichRelated มี identity คงที่
  // (ไม่งั้น serverFetch/fetchList จะเปลี่ยน identity ตอน registry โหลด → DataTable refetch ซ้ำ = กระพริบ)
  const relatedFieldsRef = useRef(relatedFields);
  relatedFieldsRef.current = relatedFields;
  // สำหรับ "ตาราง list": resolve เฉพาะ related field ที่โชว์เป็นคอลัมน์จริง (is_visible)
  // → ไม่เสียเวลายิง Tokyo หาค่าของคอลัมน์ที่ซ่อนอยู่ (เคยทำให้ตารางค้าง 6-7 วิ)
  // ฟอร์ม/รายละเอียดยังใช้ relatedFieldsRef เต็ม (โชว์ค่าได้แม้ซ่อนในตาราง)
  const visibleRelatedFieldsRef = useRef(relatedFields);
  visibleRelatedFieldsRef.current = useMemo(() => relatedFields.filter((f) => f.is_visible), [relatedFields]);

  // โหลดค่า related "เฉพาะ id ที่อยู่ในแถวหน้านี้" (เร็ว ไม่โหลดทั้งตาราง) + cache ต่อ id
  // เรียกก่อน enrich เพื่อกันกระพริบ — id ที่เคยโหลดแล้วจะไม่ดึงซ้ำ
  const ensureRelatedMaps = useCallback(async (rowsToResolve: Row[], fields?: typeof relatedFields) => {
    const CHUNK = 80;  // กัน URL ยาวเกิน (include_ids)
    const resolveInChunks = async (cfg: { target_table: string; target_label_field: string }, ids: string[]) => {
      const out = new Map<string, { label: string }>();
      for (let i = 0; i < ids.length; i += CHUNK) {
        const part = await resolveRelationLabels(apiFetch, cfg, ids.slice(i, i + CHUNK));
        part.forEach((v, k) => out.set(k, v));
      }
      return out;
    };
    // แปลงทุกคอลัมน์ relation "พร้อมกัน" (parallel) — เดิมทำทีละตัวเรียงกัน ทำให้รอ Tokyo
    // หลายรอบบวกกัน (หน้าที่มี relation หลายคอลัมน์ค้าง ~5 วิ) · แต่ละคอลัมน์เขียน cache คนละ key → ปลอดภัย
    await Promise.all((fields ?? relatedFieldsRef.current).map(async (f) => {
      const rc = (f.relation_config ?? {}) as Record<string, unknown>;
      const targetTable = String(rc.target_table ?? "");
      const tmk = String(rc.target_module_key ?? rc.target_table ?? "");
      const tf  = String(rc.target_field ?? "");
      const viaCol = String(rc.via_column ?? rc.via_field ?? "");
      if (!targetTable || !tf || !viaCol) return;
      const ck = `${tmk}.${tf}`;
      const cache = (relatedMapsRef.current[ck] ??= {} as Record<string, unknown>);
      // id ที่ต้องการ (เฉพาะแถวหน้านี้) ที่ยังไม่มีใน cache
      const need = Array.from(new Set(
        rowsToResolve.map((r) => r[viaCol]).filter((v) => v != null && v !== "").map((v) => String(v)),
      )).filter((id) => !(id in cache));
      if (need.length === 0) return;
      try {
        // hop 1: parent id → ค่า target_field (เช่น brand_id)
        const parentMap = await resolveInChunks({ target_table: targetTable, target_label_field: tf }, need);
        const idToVal: Record<string, string | null> = {};
        need.forEach((id) => { idToVal[id] = parentMap.get(id)?.label ?? null; });
        // hop 2 (ถ้ามี resolve_table): ค่า FK → ชื่อ (เช่น brand_id → brands.name)
        const resolveTable = String(rc.resolve_table ?? "");
        const resolveLabel = String(rc.resolve_label ?? "");
        if (resolveTable && resolveLabel) {
          const vals = Array.from(new Set(Object.values(idToVal).filter(Boolean).map((v) => String(v))));
          const valMap = vals.length ? await resolveInChunks({ target_table: resolveTable, target_label_field: resolveLabel }, vals) : new Map();
          for (const id of need) { const v = idToVal[id]; idToVal[id] = v ? (valMap.get(String(v))?.label ?? null) : null; }
        }
        Object.assign(cache, idToVal);
      } catch { /* related จะว่างไว้ */ }
    }));
  }, []);

  // เติมค่า related ลงใน row (ใช้ทั้ง list + detail) จาก map ที่โหลดไว้
  const enrichRelated = useCallback((list: Row[], fields?: typeof relatedFields): Row[] => {
    const rfs = fields ?? relatedFieldsRef.current;
    if (rfs.length === 0) return list;
    return list.map((r) => {
      const o: Row = { ...r };
      for (const f of rfs) {
        const rc = (f.relation_config ?? {}) as Record<string, unknown>;
        const viaCol = String(rc.via_column ?? rc.via_field ?? "");
        const ck = `${rc.target_module_key ?? rc.target_table}.${rc.target_field}`;
        const m = relatedMapsRef.current[ck];
        const id = r[viaCol];
        o[f.field_key] = m && id != null ? (m[String(id)] ?? null) : (r[f.field_key] ?? null);
      }
      return o;
    });
  }, []);

  // โหลดเริ่มต้นจาก cache ถ้ามี (กันจอกระพริบ "กำลังโหลด" ตอนกลับเข้าโมดูลเดิม)
  const initialCached = config.serverMode
    ? undefined
    : listRowCache.get(buildListUrl(apiBase, config.apiPath, config.pageLimit, config.baseFilter, extraQueryString, {}));
  const [rows,    setRows]    = useState<Row[]>(initialCached ?? []);
  const [loading, setLoading] = useState(!initialCached);
  const [error,   setError]   = useState<string | null>(null);
  const [validationRules, setValidationRules] = useState<Record<string, ValidationRule>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // load validation rules once
  useEffect(() => { loadValidationRules().then(setValidationRules); }, []);

  // form drawer
  const [modalOpen,   setModalOpen]   = useState(false);
  const [editingId,   setEditingId]   = useState<string | null>(null);
  // Parent SKU ไม่มีรูปของตัวเอง → รูปตัวอย่างจาก SKU ลูกตัวแรก (โชว์ในกล่องแกลเลอรีตอนว่าง)
  const [parentFallbackImg, setParentFallbackImg] = useState<string | null>(null);
  const [mediaRev, setMediaRev] = useState(0);   // 🕘 กู้รูปจากประวัติเวอร์ชันแล้ว → เปลี่ยนเลขให้แกลเลอรี/รูป Description โหลดใหม่
  useEffect(() => {
    if (config.mediaGallery?.entityType !== "parent_skus_v2" || !editingId) { setParentFallbackImg(null); return; }
    let cancelled = false;
    apiFetch(`/api/parent-skus/${editingId}/first-child-image`).then((r) => r.json())
      .then((j) => { if (!cancelled) setParentFallbackImg((j.url as string) ?? null); }).catch(() => {});
    return () => { cancelled = true; };
  }, [editingId, config.mediaGallery?.entityType]);
  // แถวที่แสดงในตาราง (ตามลำดับ) — ใช้ปุ่มเลื่อนรายการก่อนหน้า/ถัดไปในป๊อปอัป
  const navRowsRef = useRef<Row[]>([]);

  // ---- ค่า many2many ในตาราง (ของกลาง): โหลดลิงก์ junction ของแถวที่โชว์ → แสดงเป็นป้ายในคอลัมน์ ----
  const m2mFields = useMemo(() => effectiveFields.filter((f) => f.type === "many2many" && (f.relationConfig as Record<string, unknown> | undefined)?.junction_table), [effectiveFields]);
  const [m2mMap, setM2mMap] = useState<Record<string, Record<string, string[]>>>({});   // rowId → fieldKey → [labels]
  const m2mLabelRef = useRef<Record<string, Record<string, string>>>({});                 // fieldKey → tgtId → label
  const m2mSigRef = useRef("");
  const loadM2mForRows = useCallback(async (rows: Row[]) => {
    if (m2mFields.length === 0 || rows.length === 0) return;
    const ids = rows.map((r) => String(r.id));
    const sig = m2mFields.map((f) => f.key).join(",") + "|" + ids.join(",");
    if (sig === m2mSigRef.current) return;   // แถว/ฟิลด์เดิม → ไม่โหลดซ้ำ
    m2mSigRef.current = sig;
    const next: Record<string, Record<string, string[]>> = {};
    for (const f of m2mFields) {
      const rc = (f.relationConfig ?? {}) as Record<string, string>;
      const junction = rc.junction_table; if (!junction) continue;
      // โหลด label ของตารางปลายทาง (ครั้งเดียวต่อฟิลด์)
      if (!m2mLabelRef.current[f.key]) {
        const labels: Record<string, string> = {};
        try {
          const mk = rc.target_module_key ?? rc.target_table ?? "";
          const lf = rc.target_label_field || "name";
          const url = mk === "product_families"
            ? `/api/master-v2/product_families?limit=1000`
            : `/api/admin/picker?table=${encodeURIComponent(rc.target_table ?? "")}&label=${encodeURIComponent(lf)}&limit=1000`;
          const j = await apiFetch(url).then((r) => r.json());
          for (const o of ((j.data ?? j.rows ?? []) as Record<string, unknown>[])) labels[String(o.id)] = String(o.label ?? o[lf] ?? o.name ?? o.id);
        } catch { /* ignore */ }
        m2mLabelRef.current[f.key] = labels;
      }
      const labels = m2mLabelRef.current[f.key];
      try {
        const j = await apiFetch(`/api/admin/schema/m2m-links?junction=${junction}&src_ids=${ids.join(",")}`).then((r) => r.json());
        const map = (j.map ?? {}) as Record<string, string[]>;
        for (const id of ids) (next[id] ??= {})[f.key] = (map[id] ?? []).map((t) => labels[t] ?? t.slice(0, 6));
      } catch { /* ignore */ }
    }
    setM2mMap(next);
  }, [m2mFields]);

  const onVisibleRowsChange = useCallback((rows: Row[]) => { navRowsRef.current = rows; void loadM2mForRows(rows); }, [loadM2mForRows]);
  const [form,        setForm]        = useState<Record<string, unknown>>({});
  // ref ที่ชี้ค่า form ล่าสุดเสมอ — ใช้ใน save() เพื่อกัน stale closure (โดยเฉพาะ m2m sync)
  const formRef = useRef<Record<string, unknown>>({});
  // ค่าตั้งต้นตอนเปิด record (จาก DB) — ตอนบันทึกจะส่งเฉพาะฟิลด์ที่ "เปลี่ยนจริง"
  // กันเคส: ระหว่างเปิด drawer มีการแก้ค่าจากที่อื่น (เช่นแนบรูป → ระบบตั้งรูปปกให้)
  // แล้วกดบันทึกฟอร์ม → เดิมส่งทุกฟิลด์ทับ ทำให้ค่าที่เพิ่งเปลี่ยนหายกลับเป็นค่าเก่า
  const baseSnapRef = useRef<Record<string, unknown>>({});
  const trSyncRef = useRef<Record<string, TextPair>>({});   // คู่ไทย/คำแปลล่าสุดที่แปลในรอบนี้ (key = ช่องคำแปล) — จุดส้ม "ไทยแก้แล้วยังไม่แปลใหม่"
  // ลิงก์ m2m (เช่น แท็ก) ที่โหลดมาตอนเปิด/บันทึกล่าสุด — เทียบกับค่าบนจอ เพื่อรู้ว่า "แก้แท็กในหน้าดูแล้วยังไม่บันทึก"
  const m2mBaseRef = useRef<Record<string, string[]>>({});
  const [m2mVer, setM2mVer] = useState(0);            // ขยับเมื่อ m2mBaseRef เปลี่ยน (ให้จอคำนวณใหม่)
  const [m2mSaving, setM2mSaving] = useState(false);
  const openIdRef = useRef<string | null>(null);      // record ที่เปิดอยู่ล่าสุด (กันผลโหลดของ record ก่อนหน้ามาทับ)
  formRef.current = form;
  const [formErr,     setFormErr]     = useState<string | null>(null);
  const [dupHit, setDupHit] = useState<{ field: string; value: string } | null>(null);   // ค่าซ้ำล่าสุด → ปุ่ม "ดูตัวที่ซ้ำ"
  const [dirty,       setDirty]       = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // 💾 ปุ่มบันทึกของแท็บย่อย (ฝากไว้แถบล่าง) + รายการที่รอเลื่อนไปถ้าแท็บมีของค้าง
  const footerSave = useFooterSaveHost();
  const [pendingNav, setPendingNav] = useState<Row | null>(null);
  // F11: drawer mode — "view" (อ่านอย่างเดียว) | "edit" (ฟอร์ม)
  const [drawerMode,  setDrawerMode]  = useState<"view" | "edit">("view");
  const drawerNow = useRef({ id: editingId, mode: drawerMode });          // ค่าล่าสุด — ปุ่มย้อนกลับ/งาน AI ที่เสร็จทีหลังต้องไม่ลงผิดรายการ
  drawerNow.current = { id: editingId, mode: drawerMode };
  const [dblEditKey,  setDblEditKey]  = useState<string | null>(null);   // ฟิลด์ที่เพิ่งดับเบิลคลิกเพื่อแก้ตรงนั้น
  // สลับภาษา (ของกลาง: ui_style.lang_en / lang_<ภาษาเพิ่ม> เช่น lang_ja) — "th" / "en" / "ja" = ภาษาเดียว · "th|en" = ดูคู่กัน 2 คอลัมน์
  //   เจ้าของขอ 2026-11-22: โหมดคู่ + ภาษาญี่ปุ่น · จำโหมดที่เลือกไว้ต่อคน (เครื่องนี้) ต่อโมดูล
  const langStoreKey = `mc.lang.${config.moduleKey ?? config.apiPath}`;
  // ยังไม่เคยเลือกเอง + หน้าเว็บเป็นอังกฤษ = โชว์ช่องอังกฤษก่อน (ช่องอังกฤษว่าง = ใช้ไทยแทน) · เจ้าของสั่ง 2026-12-14
  const [langAuto, setLangAuto] = useState<boolean>(() => { try { return !localStorage.getItem(langStoreKey); } catch { return true; } });
  const [langMode,    setLangModeRaw] = useState<string>(() => { let v: string | null = null; try { v = localStorage.getItem(langStoreKey); } catch { /* ไม่มีที่เก็บ */ } return v || (getLang() === "en" ? "en" : "th"); });
  const [langPicked, setLangPicked] = useState(false);   // กดเลือกภาษาทั้งฟอร์มเองแล้ว (รอบนี้) → ไม่ใช้ fieldLangDefault
  const setLangMode = useCallback((m: string) => { setLangModeRaw(m); setLangAuto(false); setLangPicked(true); try { localStorage.setItem(langStoreKey, m); } catch { /* ไม่จำก็ใช้ได้ */ } }, [langStoreKey]);
  // ⚙ ภาษาที่แสดง (เจ้าของขอ 2026-11-22 "จะได้ดูไม่รก") — ของฉัน (บัญชี) > ค่าแอดมิน > ทุกภาษา · lib/form-lang-prefs
  const langScope = config.moduleKey ?? config.apiPath;
  const availLangs = useMemo(() => LANG_ORDER.filter((l) => effectiveFields.some((f) => langPairsOf(f).includes(l))), [effectiveFields]);
  const [myLangs, setMyLangs] = useUserPref<string[] | null>(formLangsKey(langScope), null, parseLangList);
  const [teamLangValue, setTeamLangValue] = useState<unknown>(null);
  const [teamLangSaving, setTeamLangSaving] = useState(false);
  const hasLangPairs = availLangs.length > 0;
  useEffect(() => {
    if (!hasLangPairs) return;
    let alive = true;
    apiFetch(`/api/ui-config?key=${FORM_LANG_TEAM_KEY}`).then((r) => r.json()).then((j) => { if (alive) setTeamLangValue(j?.value ?? null); }).catch(() => {});
    return () => { alive = false; };
  }, [hasLangPairs]);
  const teamLangs = teamLangsFor(teamLangValue, langScope);
  const shownLangs = useMemo(() => resolveShownLangs(availLangs, myLangs, teamLangs), [availLangs, myLangs, teamLangs]);
  const effLangMode = effectiveLangMode(langMode, shownLangs);
  const [langField,   setLangField]   = useState<Record<string, string>>({});   // สลับรายช่อง (key = ช่องไทย) ทับค่าตั้งต้น — ปุ่ม TH/EN ที่หัวข้อช่อง (โหมดภาษาเดียว)
  /** ภาษาที่ช่องนี้กำลังแสดง (โหมดภาษาเดียว) — ภาษาที่ถูกปิดไว้ = ไทย */
  const fieldLang = (k: string): string => {
    const def = langPicked ? undefined : config.fieldLangDefault?.[k];
    const byDef = def === "th" ? "th" : def === "app" ? (getLang() === "en" ? "en" : "th") : undefined;
    const v = langField[k] ?? byDef ?? effLangMode; return v === "th" || shownLangs.includes(v) ? v : "th"; };
  /** แอดมินตั้งค่าเริ่มต้นของทุกคน (ui_config admin_form_langs) — อ่านค่าล่าสุดก่อนเขียน ไม่ทับฟอร์มอื่น · audit ที่ API */
  const saveTeamLangs = async (langs: string[] | null) => {
    setTeamLangSaving(true);
    try {
      const cur = await apiFetch(`/api/ui-config?key=${FORM_LANG_TEAM_KEY}`).then((r) => r.json()).catch(() => null);
      const next = withTeamLangs(cur?.value ?? teamLangValue, langScope, langs);
      const res = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: FORM_LANG_TEAM_KEY, value: next }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j?.error) throw new Error(j?.error || tr("บันทึกไม่สำเร็จ", "Save failed"));
      setTeamLangValue(next);
      notify.success(langs ? tr("ตั้งค่าเริ่มต้นภาษาของทุกคนแล้ว", "Default languages set for everyone") : tr("ล้างค่าเริ่มต้นแล้ว — ทุกคนเห็นทุกภาษา", "Default cleared — everyone sees all languages"));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed"));
    } finally {
      setTeamLangSaving(false);
    }
  };
  const [translating, setTranslating] = useState(false);
  const [aiDetailOpen, setAiDetailOpen] = useState(false);              // ✨ ป๊อป "ให้ AI คิดรายละเอียดสินค้า"
  const [detailLoading, setDetailLoading] = useState(false);
  // ⏭ ป๊อป "＋ แทรก": ไปรายการถัดไปที่ช่องยังว่าง แล้วเปิดป๊อปให้เอง (รอโหลดค่าเต็มของรายการก่อน — fullReadyId)
  //    field "*" = ช่องแรกที่มีปุ่มแทรก · start "ai" = เปิดที่ขั้นจุดเด่น (AI ดูรูป) · auto = ให้ AI ร่างทันที (มาจากผู้ช่วยเสียง ?insert=ai&insert_auto=1)
  const [insertNext, setInsertNext] = useState<{ id: string; field: string; start?: "ai"; auto?: boolean } | null>(null);
  const [fullReadyId, setFullReadyId] = useState<string | null>(null);
  const [insertScanning, setInsertScanning] = useState(false);

  // อัปเดตค่า "related" สด เมื่อเปลี่ยน FK ต้นทางในฟอร์ม (เช่น เลือก size_description_id → size_description/how_to_size อัปเดตตาม)
  const relViaKey = relatedFields
    .map((f) => { const rc = (f.relation_config ?? {}) as Record<string, unknown>; return String(rc.via_column ?? rc.via_field ?? ""); })
    .map((c) => String(form[c] ?? "")).join("|");
  useEffect(() => {
    if (!modalOpen || relatedFieldsRef.current.length === 0) return;
    let alive = true;
    (async () => {
      await ensureRelatedMaps([form as Row]);
      if (!alive) return;
      const enriched = enrichRelated([form as Row])[0];
      setForm((prev) => {
        const patch: Record<string, unknown> = {};
        for (const f of relatedFieldsRef.current) patch[f.field_key] = enriched[f.field_key] ?? null;
        return { ...prev, ...patch };
      });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relViaKey, modalOpen]);

  // ---- เทมเพลตต่อแท็ก (Product Family Template) ----
  // หา m2m field ที่ชี้ไปตาราง product_families (ปกติมีตัวเดียว = product_family)
  const familyM2mFields = useMemo(
    () => effectiveFields.filter((f) => {
      if (f.type !== "many2many") return false;
      const rc = (f.relationConfig ?? {}) as Record<string, unknown>;
      return rc.target_module_key === "product_families" || rc.target_table === "product_families";
    }),
    [effectiveFields],
  );
  // scope ของฟอร์มนี้ (parent_sku / sku) — เลือก sub-template ที่ถูกตัว (ของเก่า flat = parent)
  const tplScope: "parent_sku" | "sku" = useMemo(() => {
    const k = (config.moduleKey ?? config.apiPath ?? "").toLowerCase();
    return k.includes("sku") && !k.includes("parent") ? "sku" : "parent_sku";
  }, [config.moduleKey, config.apiPath]);
  const [familyTemplates, setFamilyTemplates] = useState<Record<string, FamilyTemplate>>({});
  const familyNameToIdRef = useRef<Record<string, string>>({});   // ชื่อ family (lowercase) → id (สำหรับ auto-fill จาก Brand/หมวด)
  useEffect(() => {
    if (familyM2mFields.length === 0) return;
    cachedJson<{ data?: Record<string, unknown>[]; rows?: Record<string, unknown>[] }>(`/api/master-v2/product_families?limit=500&include_inactive=true`)
      .then((j) => {
        const m: Record<string, FamilyTemplate> = {};
        const nameMap: Record<string, string> = {};
        for (const r of (j.data ?? j.rows ?? []) as Record<string, unknown>[]) {
          m[String(r.id)] = scopedTpl(r.template as FamilyTemplateRaw, tplScope);
          const nm = String(r.name ?? "").trim().toLowerCase();
          if (nm && !nameMap[nm]) nameMap[nm] = String(r.id);
        }
        setFamilyTemplates(m);
        familyNameToIdRef.current = nameMap;
      })
      .catch(() => {});
  }, [familyM2mFields.length, tplScope]);
  // Auto-fill Product Family จาก Brand + หมวด (จับคู่ "ชื่อ") — เติมให้เมื่อเลือก แต่ผู้ใช้ลบเองได้
  const pickedLabelsRef = useRef<Record<string, string>>({});   // label ที่ "เพิ่งเลือก" จาก RelationPicker ในเซสชันนี้
  const prevRelRef = useRef<Record<string, string>>({});        // ค่า id ครั้งก่อนของ brand_id/category_id (กันเติมซ้ำ + เคารพการลบเอง)

  // ids ของแท็กที่เลือกในฟอร์มปัจจุบัน → รวมเทมเพลต union (โชว์ชนะซ่อน)
  const selectedFamilyIds = useMemo(() => {
    const ids: string[] = [];
    for (const f of familyM2mFields) { const v = form[f.key]; if (Array.isArray(v)) ids.push(...v.map(String)); }
    return ids;
  }, [familyM2mFields, form]);
  const familyKey = selectedFamilyIds.join("|");
  const mergedTemplate = useMemo(() => {
    const show = new Set<string>(), hide = new Set<string>(), hideSec = new Set<string>(), req = new Set<string>();
    const defaults: Record<string, unknown> = {};
    for (const id of selectedFamilyIds) {
      const t = familyTemplates[id]; if (!t) continue;
      (t.show_fields ?? []).forEach((k) => show.add(k));
      (t.hide_fields ?? []).forEach((k) => hide.add(k));
      (t.hide_sections ?? []).forEach((k) => hideSec.add(k));
      (t.required_fields ?? []).forEach((k) => req.add(k));
      for (const [k, vv] of Object.entries(t.defaults ?? {})) if (!(k in defaults)) defaults[k] = vv;
    }
    return { show, hide, hideSec, req, defaults };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyKey, familyTemplates]);

  // เติมค่าตั้งต้นจากเทมเพลต เมื่อเลือกแท็ก (เฉพาะ field ที่ยังว่าง + อยู่ในโหมดแก้ไข)
  useEffect(() => {
    if (!modalOpen || drawerMode !== "edit") return;
    const patch: Record<string, unknown> = {};
    for (const [k, vv] of Object.entries(mergedTemplate.defaults)) {
      const cur = form[k];
      if (cur === undefined || cur === null || cur === "") patch[k] = vv;
    }
    if (Object.keys(patch).length) setForm((p) => ({ ...p, ...patch }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyKey, modalOpen, drawerMode]);

  // รีเซ็ต label/prev ที่จำไว้ เมื่อเปิด record ใหม่ (กันเอา label ของ record ก่อนมาใช้ผิด)
  useEffect(() => { pickedLabelsRef.current = {}; prevRelRef.current = {}; }, [editingId, modalOpen]);

  // Auto-fill Product Family: เลือก Brand/หมวด (Category Id) → เติมแท็กที่ "ชื่อตรงกัน" ให้อัตโนมัติ (ลบเองได้)
  // เติมเฉพาะตอนผู้ใช้ "เพิ่งเลือก" ในเซสชันนี้ (มี label สดใน pickedLabelsRef) — ไม่เติมตอนเปิด record + ไม่ทับการลบเอง
  useEffect(() => {
    if (!modalOpen || drawerMode !== "edit" || familyM2mFields.length === 0) return;
    const fkey = familyM2mFields[0].key;
    const loaded = Array.isArray(form[fkey]);
    const current = loaded ? (form[fkey] as unknown[]).map(String) : [];
    const nameMap = familyNameToIdRef.current;
    const add: string[] = [];
    for (const relKey of ["brand_id", "category_id"]) {
      const idStr = form[relKey] == null ? "" : String(form[relKey]);
      if (prevRelRef.current[relKey] === idStr) continue;   // ฟิลด์นี้ไม่เปลี่ยน → ข้าม (เคารพการลบเอง)
      prevRelRef.current[relKey] = idStr;
      if (!loaded || !idStr) continue;                       // ยังไม่โหลด m2m / ไม่มีค่า → แค่จำ prev
      const label = (pickedLabelsRef.current[relKey] ?? "").trim().toLowerCase();  // เฉพาะที่ "เพิ่งเลือก"
      if (!label) continue;
      const famId = nameMap[label];
      if (famId && !current.includes(famId) && !add.includes(famId)) add.push(famId);
    }
    if (add.length) updateForm({ [fkey]: [...current, ...add] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.brand_id, form.category_id, modalOpen, drawerMode]);

  // field ถูกซ่อน/บังคับโดยเทมเพลตไหม (โชว์ชนะซ่อน)
  const tplHidden = useCallback((f: FieldDef) => {
    if (mergedTemplate.show.has(f.key)) return false;
    if (mergedTemplate.hide.has(f.key)) return true;
    if (f.groupKey && mergedTemplate.hideSec.has(f.groupKey)) return true;
    // section whitelist: "โชว์เฉพาะแท็ก…" → มีกฎ + SKU ไม่มีแท็กในรายการ = ซ่อน
    if (f.groupKey) {
      const allow = sectionTagRules[f.groupKey];
      if (allow && allow.length > 0 && !selectedFamilyIds.some((id) => allow.includes(id))) return true;
    }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedTemplate, sectionTagRules, familyKey]);
  const tplRequired = useCallback((f: FieldDef) => !!f.required || mergedTemplate.req.has(f.key), [mergedTemplate]);

  // 📝 โหมดลงรายละเอียด (ของกลาง lib/entry-modes + components/entry-modes · docs/entry-modes.md)
  //   เข้าโหมด → ฝั่งขวาของป๊อปโชว์เฉพาะช่องของโหมด + นับความครบ + เตือนช่องที่ขาด · แก้แล้วกดบันทึกที่แถบล่าง (เตือนอย่างเดียว ไม่กันบันทึก)
  //   ช่องที่ประเภทสินค้าซ่อน / เงื่อนไขโชว์ไม่ผ่าน / ไม่มีสิทธิ์เห็น (ไม่อยู่ใน effectiveFields) → ไม่นับ
  const [activeModeKey, setActiveModeKey] = useState<string | null>(null);
  const [modeSettingsOpen, setModeSettingsOpen] = useState(false);
  const [modeSettingsDirty, setModeSettingsDirty] = useState(false);
  const [modeSaving, setModeSaving] = useState(false);
  const [modeScanning, setModeScanning] = useState(false);
  const [galleryCount, setGalleryCount] = useState<number | null>(null);   // จำนวนรูปในแกลเลอรี (เงื่อนไข "อย่างน้อย N รูป")
  // 📱 มือถือ (≤639px) — ลิ้นชักจัดแบบมือถือ: หัวสั้น · เครื่องมือพับ · รูปพับ · ปัดเปลี่ยนแท็บ · แถบล่างปุ่มใหญ่ (เจ้าของขอ 2026-11-12)
  const isPhone = useViewportLayout() === "phone";
  const [phoneToolsOpen, setPhoneToolsOpen] = useState(false);
  const [phoneMediaOpen, setPhoneMediaOpen] = useState(false);
  // 📷 สแกนเปิดระเบียน (config.scanOpen)
  const [scanModal, setScanModal] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMiss, setScanMiss] = useState<{ msg: string; href?: string; title?: string } | null>(null);
  const [modeBadgeKey] = useState<string | null>(() => (config.moduleKey ? lastEntryMode(config.moduleKey) : null));
  const canEditModes = !!config.moduleKey && can("admin.module_layout.edit");
  const allEntryModes = useMemo(() => resolveEntryModes(config.moduleKey, entryModesRaw), [config.moduleKey, entryModesRaw]);
  const entryModes = useMemo(
    () => allEntryModes.filter((m) => modeVisibleTo(m, user?.role) && modeAppliesTo(m, selectedFamilyIds)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allEntryModes, user?.role, familyKey],
  );
  const fieldByKey = useMemo(() => new Map(effectiveFields.map((f) => [f.key, f])), [effectiveFields]);
  // ช่องที่เลือกใส่โหมดได้ (หน้าตั้งค่า) — ช่องในฟอร์ม เว้น id
  const modeSettingFields = useMemo<EntryModeField[]>(
    () => effectiveFields.filter((f) => !f.hideInForm && f.key !== "id").map((f) => ({ key: f.key, label: f.label, type: f.type, helpText: f.helpText })),
    [effectiveFields],
  );
  const modeSkip = useCallback((key: string) => {
    const f = fieldByKey.get(key);
    return !f || f.type === "one2many" || tplHidden(f) || !evaluateCondition(f.conditionRules, form);
  }, [fieldByKey, tplHidden, form]);
  const modeImageCount = config.mediaGallery ? galleryCount : null;
  const modeProgressOf = useCallback(
    (m: EntryMode) => computeModeProgress(m, form, { skip: modeSkip, imageCount: modeImageCount }),
    [form, modeSkip, modeImageCount],
  );
  const activeMode = entryModes.find((m) => m.key === activeModeKey) ?? null;
  const activeModeProgress = activeMode ? modeProgressOf(activeMode) : null;
  // ทั้งระบบเหลือกี่ตัวที่ยังไม่ครบ (นับฝั่งเซิร์ฟเวอร์ · โหลดตอนเข้าโหมดครั้งแรกของป๊อปนี้ · บันทึกแล้วนับใหม่)
  const [modeStats, setModeStats] = useState<EntryModeStat[] | null>(null);
  const [modeStatsErr, setModeStatsErr] = useState(false);
  const loadModeStats = useCallback(() => {
    if (!config.moduleKey) return;
    fetchEntryModeStats(config.moduleKey).then((s) => { setModeStats(s); setModeStatsErr(false); }).catch(() => setModeStatsErr(true));
  }, [config.moduleKey]);
  useEffect(() => { if (activeModeKey && !modeStats && !modeStatsErr) loadModeStats(); }, [activeModeKey, modeStats, modeStatsErr, loadModeStats]);
  useEffect(() => { if (!modalOpen) { setActiveModeKey(null); autoModeOffRef.current = false; } }, [modalOpen]);
  useEffect(() => { setGalleryCount(null); }, [editingId]);
  // ช่องในโหมดที่แก้ค้าง (เทียบค่าตอนเปิด) — แท็ก/หลายรายการบันทึกผ่านปุ่มแท็กเดิม · ช่องคำนวณไม่มีให้บันทึก
  const sameModeVal = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
  const modeDirtyKeys = activeMode && drawerMode === "view" && editingId
    ? activeMode.items.map((it) => it.field).filter((k) => {
        const f = fieldByKey.get(k);
        return !!f && !["many2many", "one2many", "computed"].includes(f.type) && !sameModeVal(form[k], baseSnapRef.current[k]);
      })
    : [];
  // ออก/สลับโหมดตอนยังไม่บันทึก → ถามก่อน (undefined = ไม่มีป๊อป · null = ออกจากโหมด · key = สลับไปโหมดนั้น)
  const [modeExitTarget, setModeExitTarget] = useState<string | null | undefined>(undefined);
  const exitEntryMode = () => { autoModeOffRef.current = true; if (modeDirtyKeys.length) setModeExitTarget(null); else setActiveModeKey(null); };
  const discardModeAndGo = () => {
    const target = modeExitTarget ?? null;
    const back: Record<string, unknown> = {};
    for (const k of modeDirtyKeys) back[k] = baseSnapRef.current[k];
    setForm((p) => ({ ...p, ...back }));
    setModeExitTarget(undefined);
    setActiveModeKey(target);
    if (target && config.moduleKey) rememberEntryMode(config.moduleKey, target);
  };

  // archive (soft) — เก็บไว้เผื่อ flow อื่น
  const [archiveTarget, setArchiveTarget] = useState<Row | null>(null);
  // delete dialog (ลบชั่วคราว / ลบถาวร)
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleteMode, setDeleteMode] = useState<"soft" | "hard">("soft");
  const [deleteText, setDeleteText] = useState("");
  const [deleting, setDeleting] = useState(false);
  // สิ่งที่ผูกอยู่ + ตัวเลือกลบพ่วง (config.deleteExtras)
  const [deleteInfo, setDeleteInfo] = useState<{ items: { icon: string; label: string; count: number }[]; options: { key: string; label: string }[] } | null>(null);
  const [deleteOpts, setDeleteOpts] = useState<Record<string, boolean>>({});

  // toast กลาง (ของกลาง) — flash = สำเร็จ, fail = ผิดพลาด
  const notify = useToast();
  const tr = useT();   // แปลข้อความของกลาง (ปุ่ม AI ฯลฯ)
  const flash = (m: string) => notify.success(m);
  const fail = (m: string) => notify.error(m);

  // 📏 รูปตารางไซส์ของ Parent (จากคำอธิบายขนาด) ต่อท้ายแกลเลอรีอัตโนมัติ · ซ่อน/แสดงรายสินค้า (hide_size_image) ย้อนกลับได้ (เจ้าของเลือก 2026-12-01)
  const [sizeChart, setSizeChart] = useState<{ r2_key: string; name: string | null; hidden: boolean } | null>(null);
  const sizeDescId = (form as Record<string, unknown>).size_description_id ?? null;
  useEffect(() => {
    if (config.mediaGallery?.entityType !== "parent_skus_v2" || !editingId) { setSizeChart(null); return; }
    let cancelled = false;
    apiFetch(`/api/parent-skus/${editingId}/size-chart-image`).then((r) => r.json())
      .then((j) => { if (!cancelled) setSizeChart(j?.r2_key ? { r2_key: String(j.r2_key), name: (j.name as string) ?? null, hidden: j.hidden === true } : null); })
      .catch(() => { if (!cancelled) setSizeChart(null); });
    return () => { cancelled = true; };
  }, [editingId, config.mediaGallery?.entityType, sizeDescId, mediaRev]);
  const setSizeChartHidden = useCallback(async (hide: boolean, withUndo = true) => {
    if (!editingId) return;
    const res = await apiFetch(`/api/master-v2/${config.apiPath}/${editingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hide_size_image: hide }) }).catch(() => null);
    if (!res?.ok) { fail(tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not save. Try again")); return; }
    setSizeChart((s) => (s ? { ...s, hidden: hide } : s));
    const msg = hide ? tr("ซ่อนรูปตารางไซส์ของสินค้านี้แล้ว", "Size chart hidden for this product") : tr("แสดงรูปตารางไซส์แล้ว", "Size chart shown");
    if (withUndo) notify.undo(msg, () => setSizeChartHidden(!hide, false), { label: tr("ย้อนกลับ", "Undo") });
    else flash(msg);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, config.apiPath]);
  const sizeChartTiles = sizeChart ? [{
    key: "size-chart", r2Key: sizeChart.r2_key, muted: sizeChart.hidden,
    label: sizeChart.hidden ? tr("ไซส์ (ซ่อนอยู่)", "Size (hidden)") : tr("ตารางไซส์ · อัตโนมัติ", "Size chart · auto"),
    hint: tr(`รูปตารางไซส์จาก "${sizeChart.name ?? ""}" — ต่อท้ายรูปสินค้าให้เอง ไม่นับในจำนวนสูงสุด · แก้รูปที่คำอธิบายขนาด`, `Size chart from "${sizeChart.name ?? ""}" — added automatically, not counted in the limit`),
    actionLabel: sizeChart.hidden ? tr("แสดง", "Show") : tr("ซ่อน", "Hide"),
    onAction: () => { void setSizeChartHidden(!sizeChart.hidden); },
  }] : undefined;

  // F19: refresh trigger สำหรับ server mode (เพิ่มค่า → DataTable โหลดหน้าใหม่)
  const [serverRefresh, setServerRefresh] = useState(0);

  // กดดู record ที่เชื่อม (relation) แบบ popup ซ้อน → เปิด "drawer เก่าตัวจริง" ของโมดูลปลายทาง (MasterRecordDrawer)
  const [peek, setPeek] = useState<{ moduleKey: string; id: string } | null>(null);
  // 🔤 รหัสสินค้า (Parent/SKU): เช็กซ้ำสดแบบไม่สนตัวพิมพ์ + เตือนพิมพ์เล็ก (ของกลาง lib/code-rules · components/code-check-hint)
  const codeRuleOn = !!config.moduleKey && (CODE_RULE_MODULES as readonly string[]).includes(config.moduleKey);
  const codeCheck = useCodeCheck(`${apiBase}${config.apiPath}/check-code`, String(form.code ?? ""), editingId ? String(editingId) : null, codeRuleOn && drawerMode === "edit");

  // การ์ดสรุปสถานะ (ของกลาง) — กรองตาราง client-side ตามสถานะที่กด
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  // reverse one2many อัตโนมัติ (ของกลาง) — relation จากโมดูลอื่นที่ชี้กลับมาหาโมดูลนี้
  type ReverseRel = { source_module_key: string; source_label: string; fk_column: string; label_field: string; sub_fields: string[]; image_field: string | null };
  const [reverseRels, setReverseRels] = useState<ReverseRel[]>([]);
  useEffect(() => {
    if (!config.moduleKey) { setReverseRels([]); return; }
    let alive = true;
    cachedJson<{ data?: ReverseRel[] }>(`/api/admin/reverse-relations?module=${config.moduleKey}`).then((j) => {
      if (alive && Array.isArray(j.data)) setReverseRels(j.data as ReverseRel[]);
    }).catch(() => {});
    return () => { alive = false; };
  }, [config.moduleKey]);
  // ตัดอันที่ตั้งเป็น one2many field ไว้แล้วในโมดูลนี้ (กันซ้ำ เช่น Parent SKU → SKUs)
  const rels360 = useMemo(() => {
    const explicit = new Set(
      effectiveFields.filter((f) => f.type === "one2many").map((f) => {
        const rc = (f.relationConfig ?? {}) as Record<string, unknown>;
        return `${rc.target_module_key ?? rc.target_table}|${rc.target_fk_column}`;
      }),
    );
    return reverseRels.filter((rr) => !explicit.has(`${rr.source_module_key}|${rr.fk_column}`));
  }, [reverseRels, effectiveFields]);
  const related360Count = useRelated360Count(rels360, editingId ? String(editingId) : null, modalOpen && drawerMode === "view");

  // F11B: Studio v1 (drag-drop layout builder)
  const [studioOpen, setStudioOpen] = useState(false);
  const [fieldCreatorOpen, setFieldCreatorOpen] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);   // นำเข้าข้อมูล (ของกลาง)
  const [inlineCreateOpen, setInlineCreateOpen] = useState(false);   // เพิ่มหลายรายการแบบ inline (ของกลาง)
  const [customCreateOpen, setCustomCreateOpen] = useState(false);   // UI สร้างเอง (เช่น SKU Wizard)
  const [toolsOpen, setToolsOpen] = useState(false);     // เมนู "ปรับแต่ง" (ยุบปุ่ม admin)
  // หัวหน้า (title + ปุ่ม เพิ่ม/นำเข้า/ปรับแต่ง) ติดหนึบขอบบน → วัดความสูงส่งให้ toolbar ตารางเรียงใต้
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerH, setHeaderH] = useState(0);
  useEffect(() => {
    const el = headerRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setHeaderH(el.offsetHeight));
    ro.observe(el); setHeaderH(el.offsetHeight);
    return () => ro.disconnect();
  }, [canView]);

  // ตัวกรองจากลิงก์ (?flt=<json>) — เปิดหน้าแบบกรองไว้ล่วงหน้า เช่นจากปุ่ม "จัดการกลุ่ม"
  // ต่างจาก baseFilter ตรงที่ "ล้างได้" (ผู้ใช้กดล้างเพื่อดู/เพิ่มสมาชิกนอกกลุ่มได้)
  const [urlFilter, setUrlFilter] = useState<Record<string, unknown>>({});
  // 📝 กรองเฉพาะ "ยังลงไม่ครบโหมด X" (?mode_incomplete=<โหมด>) — ฝั่ง API ตัดสินด้วยกฎเดียวกับป๊อป (lib/entry-modes-server)
  const [modeFilter, setModeFilter] = useState<string | null>(null);
  const modeFilterQs = modeFilter ? `&mode_incomplete=${encodeURIComponent(modeFilter)}` : "";
  const autoModeOffRef = useRef(false);   // ผู้ใช้กดออกจากโหมดเองระหว่างกรอง → ไม่ดึงกลับเข้าโหมดอัตโนมัติ

  // ---- Fetch (client mode) ----
  const fetchList = useCallback(async () => {
    if (config.serverMode) { setLoading(false); return; }  // server mode ไม่โหลดทั้งก้อน
    const url = buildListUrl(apiBase, config.apiPath, config.pageLimit, config.baseFilter, extraQueryString + modeFilterQs, urlFilter);
    // SWR-lite: ถ้าเคยโหลด url นี้แล้ว → โชว์ทันที ไม่ต้องรอ Tokyo (แล้วค่อยโหลดสดทับเบื้องหลัง)
    const cached = listRowCache.get(url);
    if (cached) { setRows(cached); setLoading(false); } else { setLoading(true); }
    setError(null);
    try {
      const res = await apiFetch(url);
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      const raw = (json.data ?? []) as Row[];
      const vis = visibleRelatedFieldsRef.current;
      await ensureRelatedMaps(raw, vis);
      const enriched = enrichRelated(raw, vis);
      setRows(enriched);
      setListCache(url, enriched);
    } catch (err) { if (!cached) setError(err instanceof Error ? err.message : tr("โหลดไม่ได้", "Couldn't load")); }
    finally { setLoading(false); }
  }, [config.apiPath, apiBase, config.pageLimit, config.serverMode, config.baseFilter, extraQueryString, modeFilterQs, urlFilter, enrichRelated, ensureRelatedMaps]);

  useEffect(() => { if (canView) fetchList(); }, [canView, fetchList]);
  // ปิด drawer (หรือป๊อปที่บันทึกแล้ว) → กริ่งกลางดัง → ตาราง client mode โหลดใหม่เงียบ ๆ (โชว์ของเดิมจาก cache ไว้ก่อน)
  // server mode ไม่ต้อง — DataTable ฟังกริ่งเองอยู่แล้ว · โหมด embedded ไม่มีตาราง
  useRefresh(() => { if (!embedded && canView && !config.serverMode) void fetchList(); });

  // F19: refresh ที่ทำงานทั้ง 2 mode — client โหลดใหม่ / server bump key
  const refreshData = useCallback(async () => {
    if (config.serverMode) setServerRefresh((n) => n + 1);
    else await fetchList();
  }, [config.serverMode, fetchList]);

  // ---- Server fetch (server mode — ดึงทีละหน้า) ----
  const serverFetch = useCallback(async (params: ServerFetchParams): Promise<{ rows: Row[]; total: number }> => {
    const offset = (params.page - 1) * params.pageSize;
    const qs = new URLSearchParams({
      limit:  String(params.pageSize),
      offset: String(offset),
      include_inactive: "true",
    });
    if (params.search) qs.set("search", params.search);
    if (params.sortBy)  { qs.set("sort_by", params.sortBy); qs.set("sort_dir", params.sortDir ?? "asc"); }
    // F27: ส่ง column filters → server (encode เป็น JSON) + urlFilter (จากลิงก์) + baseFilter ตายตัว (ทับไม่ได้)
    const merged = { ...(params.filters ?? {}), ...urlFilter, ...(config.baseFilter ?? {}) };
    if (Object.keys(merged).length > 0) {
      qs.set("filters", JSON.stringify(merged));
    }
    for (const [key, value] of Object.entries(config.extraQuery ?? {})) {
      if (value == null || value === "") continue;
      qs.set(key, String(value));
    }
    if (modeFilter) qs.set("mode_incomplete", modeFilter);
    const res = await apiFetch(`${apiBase}${config.apiPath}?${qs}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    const raw = (json.data ?? []) as Row[];
    const vis = visibleRelatedFieldsRef.current;
    await ensureRelatedMaps(raw, vis);
    return { rows: enrichRelated(raw, vis), total: (json.total as number) ?? 0 };
  }, [apiBase, config.apiPath, config.baseFilter, config.extraQuery, urlFilter, modeFilter, enrichRelated, ensureRelatedMaps]);

  // ของกลาง: ดึง "ตัวเลือกที่มีจริง" ของคอลัมน์ (พร้อมชื่อ relation) เพื่อทำ dropdown filter — ไม่ต้อง hardcode
  const fetchFilterOptions = useCallback(async (fieldKey: string): Promise<{ value: string; label: string }[]> => {
    try {
      const j = await apiFetch(`${apiBase}${config.apiPath}/distinct?column=${encodeURIComponent(fieldKey)}&limit=1000`).then((r) => r.json());
      if (Array.isArray(j.options)) return j.options as { value: string; label: string }[];
      if (Array.isArray(j.values)) return (j.values as string[]).map((v) => ({ value: v, label: v }));
      return [];
    } catch { return []; }
  }, [apiBase, config.apiPath]);

  // ⚠ ห้าม early return ที่นี่ — จะทำให้ hooks ด้านล่าง (useMemo/useCallback อีก 8+ ตัว)
  // ไม่ถูกเรียก → React error #310 'Rendered fewer hooks than expected'
  // → ย้ายเช็ค canView ไปก่อน return JSX หลัก

  // ---- Form ops ----
  // Sprint 12: prefill defaults (static + dynamic expression)
  const emptyForm = useMemo(() => {
    const e: Record<string, unknown> = {};
    effectiveFields.forEach(f => {
      // many2many/one2many/computed ไม่มี default ที่ resolveDefault รองรับ → fallback เป็น text
      const dtype = (f.type === "many2many" || f.type === "one2many" || f.type === "computed" || f.type === "date") ? "text" : f.type;
      e[f.key] = resolveDefault(dtype, f.defaultValue, f.defaultExpression, user?.email ?? null);
    });
    return e;
  }, [effectiveFields, user?.email]);

  const updateForm = (patch: Partial<Record<string, unknown>>) => {
    setForm(p => ({ ...p, ...patch })); setDirty(true);
  };

  const openCreate = () => {
    // ของกลาง: รายการใหม่ default เป็น "เปิดอยู่" (active=true) ทุกโมดูล
    // — createDefaults ของแต่ละโมดูล override ได้ถ้าต้องการค่าอื่น
    setEditingId(null); setForm({ ...emptyForm, [activeField]: true, ...(config.createDefaults ?? {}) }); setFormErr(null); setDirty(false);
    setDrawerMode("edit");   // F24: กดเพิ่ม → เข้าฟอร์มกรอกเลย (ไม่ใช่ view)
    setModalOpen(true);
  };
  // ?new=1 → เปิดฟอร์มเพิ่มใหม่ · มาจากผู้ช่วยเสียง "สร้างใหม่พร้อมค่า" = เติมค่าที่พูดลงช่องที่ชื่อตรงกัน (ยังไม่บันทึก · คนกดเอง)
  // 🆕 ร่างสินค้าใหม่จาก Claude (?new=1&ai_draft=<id>) → เติมค่าจากร่าง + แถบร่าง · บันทึก = อนุมัติ (lib/ai-new-product-drafts-server)
  const [aiNewDraft, setAiNewDraft] = useState<AiNewDraftBanner | null>(null);
  const clearAiDraftParam = () => {
    if (typeof window === "undefined") return;
    const u = new URL(window.location.href);
    if (!u.searchParams.has("ai_draft")) return;
    u.searchParams.delete("ai_draft"); u.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", u.toString());
  };
  useNewParam(canCreate, () => {
    openCreate();
    const draftId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("ai_draft") : null;
    if (draftId && /^[0-9a-f-]{36}$/i.test(draftId)) {
      void apiFetch(`/api/ai-drafts/${draftId}/new-product`).then((r) => r.json()).then((j) => {
        if (!j?.data) { if (j?.error) notify.error(j.error); return; }
        setForm((p) => ({ ...p, ...(j.data.values as Record<string, unknown>) })); setDirty(true);
        setAiNewDraft(j.data.banner as AiNewDraftBanner);
      }).catch(() => notify.error(tr("โหลดร่างไม่สำเร็จ", "Couldn't load the draft")));
      return;
    }
    const said = typeof window !== "undefined" ? takeVoicePrefill(window.location.pathname) : null;
    if (!said) return;
    const editable = effectiveFields.filter((f) => !f.readonly).map((f) => ({ key: f.key, label: String(f.label ?? f.key) }));
    const { patch, unmatched } = matchFormFields(said, editable);
    if (Object.keys(patch).length) { setForm((p) => ({ ...p, ...patch })); setDirty(true); }
    if (unmatched.length) notify.info(tr(`ผู้ช่วยเสียงเติมช่อง "${unmatched.join(", ")}" ไม่ได้ (ไม่เจอช่องชื่อนี้) — กรอกเองได้เลย`, `Voice assistant couldn't fill "${unmatched.join(", ")}" — please fill it in`));
  });
  /** ⧉ ทำสำเนา — เปิดฟอร์ม "เพิ่มใหม่" พร้อมค่าจากรายการที่ดูอยู่ (รหัส/ช่องห้ามซ้ำ เว้นว่าง) · ยังไม่บันทึกจนกดเอง */
  const startDuplicate = () => {
    if (!canCreate) return;
    const { values, cleared } = buildDuplicateValues(form, effectiveFields, { uniqueKey: config.uniqueKey ?? "code", excludeKeys: config.duplicateExcludeKeys });
    setEditingId(null); openIdRef.current = null;
    setForm({ ...emptyForm, ...values, [activeField]: true });
    setFormErr(null); setDirty(true);
    setDrawerMode("edit");
    const names = effectiveFields.filter((f) => cleared.includes(f.key)).map((f) => f.label);
    flash(names.length
      ? tr(`สำเนาแล้ว — เว้นว่างให้ใส่ใหม่: ${names.join(", ")} · ยังไม่บันทึกจนกด "บันทึก"`, `Copied — left blank: ${names.join(", ")} · not saved yet`)
      : tr(`สำเนาแล้ว — ยังไม่บันทึกจนกด "บันทึก"`, "Copied — not saved yet"));
  };
  // 💾 กู้ข้อมูลที่พิมพ์ค้าง (เผลอปิด/รีเฟรช) — เก็บในเครื่อง ไม่เก็บช่องลับ (sensitive + ชื่อแนวรหัสผ่าน/บัญชี) · ปิดได้ config.formDraft = false
  const draftKey = config.formDraft === false ? null : `${user?.id ?? "anon"}:${config.moduleKey ?? config.apiPath}:${editingId ?? "new"}`;
  const formDraft = useFormDraft({
    key: draftKey, values: form, dirty: dirty && drawerMode === "edit", active: modalOpen,
    sensitiveKeys: effectiveFields.filter((f) => f.sensitive).map((f) => f.key),
  });
  const draftUseful = !!formDraft.pending && draftDiffers(formDraft.pending.values, form);
  const restoreDraft = () => {
    const v = formDraft.take();
    if (!v) return;
    setForm((p) => ({ ...p, ...v })); setDirty(true); setDrawerMode("edit");
    flash(tr("กู้ข้อมูลที่พิมพ์ค้างไว้แล้ว — ตรวจแล้วกด \"บันทึก\"", "Draft restored — review and press Save"));
  };
  const draftBannerEl = draftUseful && formDraft.pending ? (
    <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center gap-2 flex-wrap">
      <span className="flex-1 min-w-0">💾 {tr("มีข้อมูลที่พิมพ์ค้างไว้ (ยังไม่ได้บันทึก) เมื่อ", "You have unsaved typing from")} {new Date(formDraft.pending.at).toLocaleString("th-TH", { hour12: false, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      <button type="button" onClick={restoreDraft} className="h-7 px-3 rounded-md bg-amber-600 text-white font-medium hover:bg-amber-700">{tr("กู้คืน", "Restore")}</button>
      <button type="button" onClick={formDraft.discard} className="h-7 px-2 rounded-md text-amber-700 hover:bg-amber-100">{tr("ทิ้ง", "Discard")}</button>
    </div>
  ) : null;
  const hasOwnCopyAction = (config.extraRowActions ?? []).some((a) => /คัดลอก|สำเนา|duplicate|clone/i.test(String(a.label ?? "")));
  const canDuplicate = canCreate && config.duplicate !== false && !hasOwnCopyAction;   // ลิงก์ `?new=1` (คำสั่งลัดจาก Global Search) → เปิดฟอร์มสร้างใหม่ให้เลย
  // F10a: open edit drawer — fetch full row จาก /[id] เพื่อได้ทุก field
  // (sync wrapper เพื่อให้ rowActions/onRowClick type ตรง — fetch ผ่าน .then ภายใน)
  const openEdit = (r: Row) => {
    setEditingId(r.id);
    setFormErr(null); setDirty(false); setModalOpen(true); setDblEditKey(null);
    trSyncRef.current = {};
    baseSnapRef.current = {};   // เริ่มจับค่าตั้งต้นใหม่ (ใช้ส่งเฉพาะฟิลด์ที่แก้จริงตอนบันทึก)
    m2mBaseRef.current = {}; setM2mVer((v) => v + 1); openIdRef.current = String(r.id);

    // เริ่มด้วยค่าจาก list (compact projection) — กันฟอร์มว่างขณะรอ full row
    const partial: Record<string, unknown> = {};
    effectiveFields.forEach(field => {
      // m2m/o2m ไม่ใช่คอลัมน์จริง — ปล่อยให้ widget โหลดเอง (อย่า set เป็นค่าว่างทับ)
      if (field.type === "many2many" || field.type === "one2many") return;
      const v = r[field.key];
      partial[field.key] = v == null ? (field.type === "boolean" ? false : "") : v;
      // relation: ยกชื่อ (label) จากแถวใน list มาด้วย — list มี {base}_label อยู่แล้ว
      // ไม่งั้น detail จะค้าง "กำลังโหลดชื่อ…" จนกว่า full fetch จะกลับมา (และพังถ้า full fetch ติด RLS/ช้า)
      if (field.type === "relation") {
        const base = field.key.endsWith("_id") ? field.key.slice(0, -3) : field.key;
        for (const suf of ["_label", "_name"]) { const lk = base + suf; if (lk in r) partial[lk] = r[lk]; }
      }
    });
    setForm(partial);
    baseSnapRef.current = { ...partial };   // ค่าตั้งต้นจาก list (จะถูกทับด้วย full row เมื่อโหลดเสร็จ)

    // โหลดลิงก์ m2m เข้า form (รันทุกครั้งที่เปิด record — กันค้าง "กำลังโหลด" ตอนเปิดซ้ำ)
    // guard: เขียนเฉพาะตอน field ยังว่าง (undefined) → ถ้า fetch ช้ามาทีหลัง จะไม่ revert ค่าที่ผู้ใช้แก้
    // (widget ล็อกคลิกระหว่าง value===undefined อยู่แล้ว → ผู้ใช้แก้ไม่ได้จนกว่าจะโหลดเสร็จ)
    effectiveFields.filter(fd => fd.type === "many2many").forEach(fd => {
      const rc = (fd.relationConfig ?? {}) as Record<string, unknown>;
      const junction = String(rc.junction_table ?? "");
      if (!junction) return;
      apiFetch(`/api/admin/schema/m2m-links?junction=${junction}&src_id=${r.id}`)
        .then(res => res.json())
        .then(j => {
          if (openIdRef.current !== String(r.id)) return;   // เลื่อนไป record อื่นแล้ว
          const links = ((j.links ?? []) as unknown[]).map(String);
          m2mBaseRef.current = { ...m2mBaseRef.current, [fd.key]: links }; setM2mVer((v) => v + 1);
          setForm(p => (p[fd.key] === undefined ? { ...p, [fd.key]: links } : p));
        })
        .catch(() => setForm(p => (p[fd.key] === undefined ? { ...p, [fd.key]: [] } : p)));
    });

    // fetch full row ใน background — master-v2 + payroll (master/core) มี GET /[id]
    // (กันฟอร์มว่างตอนเปิดแก้ผ่าน ?open ที่ไม่มีค่าจาก row เช่น แก้งวด/สัญญาจากตัวเลือกด้านบน)
    setFullReadyId(null);
    if (!isRest && !(apiBase ?? "").includes("/payroll/")) { setFullReadyId(String(r.id)); return; }
    apiFetch(`${apiBase}${config.apiPath}/${r.id}`)
      .then((res) => res.json())
      .then(async (json) => {
        if (json.error || !json.data) return;
        // ข้อ 2: เติมค่า related ลง full row ก่อน (full row ไม่มี column related)
        await ensureRelatedMaps([json.data as Row]);
        const [full] = enrichRelated([json.data as Row]);
        const f: Record<string, unknown> = {};
        effectiveFields.forEach((field) => {
          // m2m/o2m ไม่ใช่คอลัมน์จริง — ข้าม (กันเขียนทับค่าที่ widget โหลดมา)
          if (field.type === "many2many" || field.type === "one2many") return;
          const v = full[field.key];
          f[field.key] = v == null ? (field.type === "boolean" ? false : "") : v;
          // เก็บชื่อ (label) ของ relation ไว้โชว์ใน detail (ไม่ใช่รหัส) — รองรับคอลัมน์ที่ไม่ลงท้าย _id ด้วย (เช่น product_group)
          if (field.type === "relation") {
            const base = field.key.endsWith("_id") ? field.key.slice(0, -3) : field.key;
            for (const suf of ["_label", "_name"]) {
              const lk = base + suf;
              if (lk in full) f[lk] = full[lk];
            }
          }
        });
        // merge (ไม่ replace) → ค่า m2m/o2m ที่ widget โหลดไว้ไม่หาย
        setForm((prev) => ({ ...prev, ...f }));
        baseSnapRef.current = { ...baseSnapRef.current, ...f };   // ค่าตั้งต้น = ค่าจริงจาก DB ตอนเปิด
        setFullReadyId(String(r.id));
      })
      .catch(() => { setFullReadyId(String(r.id)); /* keep partial — ดีกว่าค้าง */ });
  };
  // เปิด record อัตโนมัติจาก ?open=<id> (เช่นกด "เปิดหน้าเต็ม" จาก popup relation / ผลจาก Global Search)
  // ของกลาง useOpenParam: อ่านจาก URL ตอน mount + ฟัง event ตอนอยู่หน้าเดิมแล้วมีคนสั่งเปิดใบอื่น
  //   + ?entry_mode=<โหมด> (ลิงก์ ↗ จากรายงานข้อมูลค้าง) → เปิดแล้วเข้าโหมดลงรายละเอียดเลย
  //   + ?insert=ai[&insert_auto=1] (ผู้ช่วยเสียง "ทำรายละเอียดสินค้า") → เปิดป๊อป "＋ แทรก" ที่ขั้นจุดเด่นให้เอง แล้วลบพารามิเตอร์ออกจาก URL (กันเปิดซ้ำ)
  useOpenParam(canView, (id) => {
    setDrawerMode("view"); openEdit({ id } as Row);
    const sp = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const em = sp?.get("entry_mode");
    if (em) setActiveModeKey(em);
    if (sp?.get("insert") === "ai") {
      setInsertNext({ id: String(id), field: "*", start: "ai", auto: sp.get("insert_auto") === "1" });
      const u = new URL(window.location.href); u.searchParams.delete("insert"); u.searchParams.delete("insert_auto");
      window.history.replaceState(window.history.state, "", u.toString());
    }
  });
  // 📷 สแกนแล้วเปิดลิ้นชัก — ถามของกลาง /api/scan/resolve (POST: รหัสมี # ได้) แล้วให้โมดูลบอกว่าเปิด id ไหน
  const onScanned = async (code: string) => {
    if (!config.scanOpen) return;
    setScanBusy(true); setScanMiss(null);
    try {
      const res = await apiFetch("/api/scan/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const json = await res.json() as { data: ScanHit | null; error: string | null };
      if (!json.data) { setScanMiss({ msg: json.error || tr(`ไม่พบรหัส "${code}"`, `Code "${code}" not found`) }); return; }
      const id = config.scanOpen.resolve(json.data);
      if (!id) { setScanMiss({ msg: tr(`"${json.data.code}" ไม่ได้อยู่ในหน้านี้`, `"${json.data.code}" is not on this page`), href: json.data.href, title: json.data.title }); return; }
      setScanModal(false); setDrawerMode("view"); openEdit({ id } as Row);
    } catch { setScanMiss({ msg: tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Couldn't connect — please try again") }); }
    finally { setScanBusy(false); }
  };

  // โหมด embedded (drawer-only): เปิด record/สร้างใหม่ทันทีหลัง registry พร้อม + ป้อนรายการ nav
  const embeddedOpenedRef = useRef(false);
  useEffect(() => {
    if (!embedded || embeddedOpenedRef.current || registryLoading) return;
    embeddedOpenedRef.current = true;
    if (embedded.navIds) navRowsRef.current = embedded.navIds.map((id) => ({ id })) as Row[];
    if (embedded.recordId) {
      setDrawerMode(embedded.startInEdit ? "edit" : "view"); openEdit({ id: embedded.recordId } as Row);
      if (embedded.entryMode && !embedded.startInEdit) setActiveModeKey(embedded.entryMode);
    }
    else openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, registryLoading]);
  // navIds เปลี่ยน → อัปเดตรายการเลื่อนก่อนหน้า/ถัดไป
  useEffect(() => {
    if (embedded?.navIds) navRowsRef.current = embedded.navIds.map((id) => ({ id })) as Row[];
  }, [embedded?.navIds]);
  // ปิด drawer (ทุกทาง: ปิด/backdrop/บันทึกสร้างเสร็จ) ในโหมด embedded → แจ้งตัวเรียกให้ unmount
  useEffect(() => {
    if (embedded && embeddedOpenedRef.current && !modalOpen) embedded.onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalOpen]);

  // อ่านตัวกรองจากลิงก์ ?flt=<json> ครั้งเดียวตอนเข้า → กรองไว้ล่วงหน้า (ล้างได้)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const flt = new URLSearchParams(window.location.search).get("flt");
    if (!flt) return;
    try {
      const parsed = JSON.parse(flt);
      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) setUrlFilter(parsed as Record<string, unknown>);
    } catch { /* ignore */ }
  }, []);
  // เมื่อ urlFilter เปลี่ยน (ตั้ง/ล้าง) → ดึงข้อมูลใหม่ (server mode bump key / client refetch)
  const urlFilterKey = JSON.stringify(urlFilter);
  useEffect(() => {
    if (urlFilterKey !== "{}") void refreshData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlFilterKey]);
  const clearUrlFilter = () => {
    setUrlFilter({});
    if (typeof window !== "undefined") {
      const u = new URL(window.location.href); u.searchParams.delete("flt");
      window.history.replaceState({}, "", u.toString());
    }
    void refreshData();
  };

  // 📝 ตัวกรอง "ยังลงไม่ครบโหมด" — อ่านจากลิงก์ ?mode_incomplete= ตอนเข้า · ตั้ง/ล้างแล้วเขียนกลับ URL (แชร์ลิงก์ได้)
  useEffect(() => {
    if (typeof window === "undefined" || embedded) return;
    const mi = new URLSearchParams(window.location.search).get("mode_incomplete");
    if (mi) setModeFilter(mi);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const modeFilterSkip = useRef(true);   // ไม่ยิงซ้ำตอนเริ่ม (โหลดครั้งแรกเห็น modeFilter อยู่แล้ว)
  useEffect(() => {
    if (modeFilterSkip.current) { modeFilterSkip.current = false; return; }
    if (config.serverMode) void refreshData();   // client mode: fetchList เปลี่ยนแล้วโหลดใหม่เอง
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeFilter]);
  const applyModeFilter = (key: string | null) => {
    setModeFilter(key);
    autoModeOffRef.current = false;
    if (typeof window !== "undefined" && !embedded) {
      const u = new URL(window.location.href);
      if (key) u.searchParams.set("mode_incomplete", key); else u.searchParams.delete("mode_incomplete");
      window.history.replaceState({}, "", u.toString());
    }
  };
  // ลิงก์ "ดูรายการในตาราง" จากหน้าจอโหมด: อยู่หน้าตารางเอง = ปิดป๊อปแล้วกรอง · ป๊อปที่เปิดจากที่อื่น = ไปหน้าตารางของโมดูล
  const showModeList = activeMode ? () => {
    if (!embedded) {
      if (footerSave.anyDirty) { notify.error(tr("บันทึกช่องที่แก้ก่อน แล้วค่อยไปดูรายการ", "Save your changes first, then open the list")); return; }
      applyModeFilter(activeMode.key);
      setModalOpen(false);
      return;
    }
    const href = config.moduleKey ? entryModeListHref(config.moduleKey, activeMode.key) : null;
    if (href) window.location.href = href;
  } : undefined;
  // กรองตามโหมดอยู่ แล้วเปิดรายการ → เข้าโหมดนั้นให้เลย (ถ้าผู้ใช้กดออกจากโหมดเอง ไม่ดึงกลับเข้าอีก)
  useEffect(() => {
    if (modalOpen && editingId && modeFilter && !activeModeKey && !autoModeOffRef.current) setActiveModeKey(modeFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalOpen, editingId, modeFilter]);

  // F11: เตือน unsaved เฉพาะโหมด edit ที่มีการแก้
  const tryClose = () => { if (drawerMode === "edit" && dirty) setConfirmDiscard(true); else setModalOpen(false); };
  const discard  = () => { setConfirmDiscard(false); setModalOpen(false); setDirty(false); };
  // F11: สลับเข้าโหมดแก้ไข
  const switchToEdit = () => { setDrawerMode("edit"); setFormErr(null); setFieldErrors({}); setDupHit(null); };

  // เปิดดู "รายการที่ซ้ำ" กับค่าที่กรอก (หา id จากค่าที่ซ้ำ → เปิด drawer ตัวนั้น)
  const gotoDup = async () => {
    const mk = config.moduleKey;
    if (!dupHit || !mk) return;
    try {
      const flt = encodeURIComponent(JSON.stringify({ [dupHit.field]: { type: "text", value: dupHit.value } }));
      const j = await apiFetch(`${apiBase}${config.apiPath}?limit=20&filters=${flt}`).then((r) => r.json());
      const rows = (j.data ?? j.rows ?? []) as Record<string, unknown>[];
      const hit = rows.find((r) => String(r[dupHit.field]) === String(dupHit.value)) ?? rows[0];
      if (hit?.id) setPeek({ moduleKey: mk, id: String(hit.id) });
      else fail(tr("ไม่พบรายการที่ซ้ำ (อาจถูกปิดใช้งาน/ลบไปแล้ว)", "Duplicate not found (may be inactive/deleted)"));
    } catch { fail(tr("ค้นหารายการที่ซ้ำไม่สำเร็จ", "Couldn't look up the duplicate")); }
  };
  const dupBtn = dupHit && config.moduleKey ? (
    <button type="button" onClick={gotoDup} className="flex-shrink-0 h-6 px-2 rounded border border-red-300 bg-white text-red-700 hover:bg-red-100 font-medium">
      {tr("👁 ดูตัวที่ซ้ำ", "👁 View duplicate")}
    </button>
  ) : null;

  /**
   * ผูก/ถอดลิงก์ m2m (เช่น แท็ก) ให้ตรงกับค่าในฟอร์ม — ใช้ทั้งปุ่มบันทึกหลัก และปุ่ม 💾 ตอนแก้แท็กในหน้าดู
   * เทียบกับลิงก์จริงใน DB ทุกครั้ง (ไม่เชื่อค่าในเครื่อง) · คืนจำนวนที่ทำไม่สำเร็จ
   */
  const syncM2mLinks = async (srcId: string, onlyKeys?: string[]): Promise<number> => {
    let failed = 0;
    for (const fd of effectiveFields) {
      if (fd.type !== "many2many") continue;
      if (onlyKeys && !onlyKeys.includes(fd.key)) continue;
      const rc = (fd.relationConfig ?? {}) as Record<string, unknown>;
      const junction = String(rc.junction_table ?? "");
      if (!junction) continue;
      const want = Array.isArray(formRef.current[fd.key]) ? (formRef.current[fd.key] as string[]).map(String) : [];
      let have: string[] = [];
      try {
        const gr = await apiFetch(`/api/admin/schema/m2m-links?junction=${junction}&src_id=${srcId}`).then((r) => r.json());
        have = ((gr.links ?? []) as unknown[]).map(String);
      } catch { /* ถือว่ายังไม่มีลิงก์ */ }
      const send = async (method: "POST" | "DELETE", tgt: string) => {
        const res = await apiFetch("/api/admin/schema/m2m-links", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ junction, src_id: srcId, tgt_id: tgt }) }).catch(() => null);
        if (!res || !res.ok) failed++;
      };
      for (const tgt of want.filter((x) => !have.includes(x))) await send("POST", tgt);
      for (const tgt of have.filter((x) => !want.includes(x))) await send("DELETE", tgt);
      m2mBaseRef.current = { ...m2mBaseRef.current, [fd.key]: want };
    }
    setM2mVer((v) => v + 1);
    return failed;
  };

  // แก้แท็ก (m2m) ในหน้าดูแล้วยังไม่บันทึก → มีปุ่ม 💾 บันทึก ที่แถบล่าง + ถามก่อนปิด/เลื่อนรายการ
  void m2mVer;   // ค่านี้ขยับเมื่อ m2mBaseRef เปลี่ยน → render ใหม่ให้เทียบค่าใหม่
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  // ฟิลด์ m2m ที่ค่าบนจอต่างจากที่โหลดมา (เฉพาะที่โหลดสำเร็จ — โหลดพลาดจะไม่ถูกนับ กันบันทึกค่าว่างทับแท็กจริง)
  const m2mChangedKeys = () => effectiveFields.filter((fd) => fd.type === "many2many" && Array.isArray(formRef.current[fd.key]) && m2mBaseRef.current[fd.key] !== undefined
    && !sameSet((formRef.current[fd.key] as unknown[]).map(String), m2mBaseRef.current[fd.key])).map((fd) => fd.key);
  const inlineM2mDirtyKeys = drawerMode === "view" && editingId ? m2mChangedKeys() : [];
  const saveInlineM2m = async () => {
    if (!editingId || !inlineM2mDirtyKeys.length) return;
    setM2mSaving(true);
    try {
      const failed = await syncM2mLinks(String(editingId), inlineM2mDirtyKeys);
      if (failed) notify.error(tr(`บันทึกไม่สำเร็จ ${failed} รายการ — ลองกดบันทึกอีกครั้ง`, `${failed} link(s) failed to save — try again`));
      else { flash(tr("บันทึกแล้ว", "Saved")); setDirty(false); void refreshData(); }
    } finally { setM2mSaving(false); }
  };
  const inlineM2mLabel = effectiveFields.filter((fd) => inlineM2mDirtyKeys.includes(fd.key)).map((fd) => fd.label).join(", ");
  // ⌨️ ลูกศร ← → ในโหมดดู = เปิดรายการก่อนหน้า/ถัดไปในลิสต์ที่แสดงอยู่ (เหมือนกดปุ่ม ◀ ▶ ล่างลิ้นชัก)
  //   ไม่ทำงาน: กำลังพิมพ์ในช่อง · มีป๊อป/ดูรูปซ้อนอยู่ข้างบน (นับชั้นจากกอง Esc กลาง) · กดพร้อม Ctrl/Alt/Shift
  const navKeyRef = useRef<(dir: 1 | -1) => void>(() => {});
  navKeyRef.current = (dir) => {
    const list = navRowsRef.current;
    const idx = list.findIndex((r) => String(r.id) === String(editingId));
    const nxt = idx >= 0 ? list[idx + dir] : undefined;
    if (!nxt) return;
    if (footerSave.anyDirty) setPendingNav(nxt); else openEdit(nxt);
  };
  const navKeysOn = modalOpen && drawerMode === "view" && !!editingId;
  useEffect(() => {
    if (!navKeysOn) return;
    const base = escLayerCount();   // ชั้นของลิ้นชักนี้ (ลูกวาดก่อน → ลงทะเบียนแล้ว)
    const onKey = (e: KeyboardEvent) => {
      const dir = navArrowDir(e);
      if (!dir || e.defaultPrevented || isTypingTarget(e.target) || escLayerCount() > base) return;
      e.preventDefault();
      navKeyRef.current(dir);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navKeysOn]);
  // Ctrl+S (⌘S) ในโหมดแก้ไข = กดปุ่ม "บันทึก" ล่างลิ้นชัก (ของกลาง useSaveShortcut · แป้นไทยใช้ได้) — โหมดดู ใช้ FooterSaveButton แทน
  useSaveShortcut(async () => { await footerSave.saveDirty(); await save(); }, { enabled: !saving && !footerSave.saving, active: modalOpen && drawerMode === "edit" });

  const save = async () => {
    // 1. รัน validation rules per field — Sprint 13: skip field ที่ condition ไม่ผ่าน
    const fErr: Record<string, string[]> = {};
    let hasErr = false;
    for (const f of effectiveFields) {
      // m2m/o2m: ค่าไม่ได้อยู่ใน form (จัดการที่ widget/DB) → ข้าม validation (กัน required เด้ง "ห้ามว่าง" ผิด)
      if (f.type === "many2many" || f.type === "one2many") continue;
      // ถ้า condition rule ซ่อนอยู่ หรือถูกเทมเพลตซ่อน → ไม่ต้อง validate (รวม required)
      if (!evaluateCondition(f.conditionRules, form) || tplHidden(f)) continue;
      const keys = [
        ...(tplRequired(f) ? ["required"] : []),
        ...(f.validations ?? []),
      ];
      if (keys.length === 0) continue;
      const errs = validateValue(form[f.key], keys, validationRules);
      if (errs.length > 0) { fErr[f.key] = errs; hasErr = true; }
    }
    // 🔤 รหัสซ้ำ (เช็กสดแล้วเจอ) → ไม่ต้องรอ DB ปฏิเสธ
    if (codeRuleOn && codeCheck.duplicate) {
      fErr.code = [...(fErr.code ?? []), tr(`รหัสซ้ำกับ ${codeCheck.duplicate.code} ที่มีอยู่แล้ว`, `Code duplicates ${codeCheck.duplicate.code}`)];
      hasErr = true;
    }
    setFieldErrors(fErr);
    if (hasErr) {
      setFormErr(tr("มี field ที่ยังไม่ผ่านการตรวจ — ดูข้อความใต้แต่ละ field", "Some fields didn't pass validation — see the message under each field"));
      return;
    }
    setSaving(true); setFormErr(null); setDupHit(null);
    try {
      // serialize fields:
      //   REST mode (v2): proper types (number → number, boolean → boolean)
      //   RPC mode (legacy): everything → string (for jsonb cast)
      const serialized: Record<string, unknown> = {};
      // field เสมือน (ไม่มีคอลัมน์จริงในตาราง) — ห้ามส่งไป insert/update ไม่งั้น PostgREST error
      const VIRTUAL_TYPES = new Set(["computed", "one2many", "many2many"]);
      effectiveFields.forEach((f) => {
        if (f.hideInForm) return;
        if (f.readonly) return;            // read-only / related (เช่น seller_country_rel) = ค่าที่ดึงมาโชว์ ไม่ใช่คอลัมน์ที่แก้ได้
        if (VIRTUAL_TYPES.has(f.type)) return;
        const v = form[f.key];
        if (f.type === "number") {
          if (v === "" || v == null) serialized[f.key] = null;
          else serialized[f.key] = isRest ? Number(v) : String(v);
        } else if (f.type === "boolean") {
          serialized[f.key] = isRest ? !!v : String(!!v);
        } else {
          serialized[f.key] = (v as string) || (isRest ? null : "");
        }
      });

      const url    = editingId
        ? `${apiBase}${config.apiPath}/${editingId}`
        : `${apiBase}${config.apiPath}`;
      const method = editingId ? "PATCH" : "POST";

      // แก้ไข (PATCH): ส่งเฉพาะฟิลด์ที่ค่าต่างจากตอนเปิด — ฟิลด์ที่ไม่ได้แตะจะไม่ถูกเขียนทับ
      // (เดิมส่งทุกฟิลด์ → ถ้าระหว่างนั้นมีการแก้จากที่อื่น เช่นแนบรูปแล้วระบบตั้งรูปปกให้ จะโดนทับหาย)
      let payload = serialized;
      if (editingId) {
        const snap = baseSnapRef.current;
        const norm = (v: unknown) => (v === null || v === undefined || v === "" ? "" : typeof v === "boolean" ? (v ? "1" : "") : Array.isArray(v) ? JSON.stringify(v) : typeof v === "object" ? JSON.stringify(v) : String(v));
        const diff: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(serialized)) if (norm(snap[k]) !== norm(v)) diff[k] = v;
        payload = diff;
        if (Object.keys(payload).length === 0) {
          // คอลัมน์ไม่เปลี่ยน แต่แก้แท็ก (m2m) → บันทึกแท็กอย่างเดียว (เดิมขึ้น "ไม่มีการเปลี่ยนแปลง" แล้วแท็กที่แก้ไม่ถูกบันทึก)
          const changed = m2mChangedKeys();
          if (changed.length) {
            const failed = await syncM2mLinks(String(editingId), changed);
            if (failed) notify.error(tr(`บันทึกไม่สำเร็จ ${failed} รายการ — ลองกดบันทึกอีกครั้ง`, `${failed} link(s) failed to save — try again`));
            else flash(tr("บันทึกแล้ว", "Saved"));
            setDirty(false); setSaving(false); setDrawerMode("view"); void refreshData();
            return;
          }
          // ไม่มีอะไรเปลี่ยน → ไม่ต้องยิง (กัน API ตอบ "ไม่มี field ที่ต้อง update")
          flash(tr("ไม่มีการเปลี่ยนแปลง", "No changes")); setDirty(false); setSaving(false); setDrawerMode("view");
          return;
        }
      }

      const res = await apiFetch(url, {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) {
        // ค่าซ้ำ (23505): server แนบ dup:{field,value} → ไฮไลต์ช่องที่ซ้ำในฟอร์ม (เดิมโชว์แค่ข้อความรวม)
        const dup = json.dup as { field?: string; value?: string } | undefined;
        if (dup?.field) setFieldErrors((prev) => ({ ...prev, [dup.field as string]: [tr("ค่านี้ซ้ำกับที่มีอยู่แล้ว", "This value already exists") + (dup.value ? ` ("${dup.value}")` : "")] }));
        if (dup?.field) setDupHit({ field: dup.field, value: String(dup.value ?? "") });
        throw new Error(json.error);
      }
      flash(editingId ? tr("บันทึกแล้ว", "Saved") : tr("สร้างใหม่แล้ว", "Created"));
      setDirty(false);
      // ผูก/ถอดลิงก์ m2m ให้ตรงกับที่เลือก (widget mirror ค่าเข้า form แล้ว) — ทั้งสร้างและแก้ไข
      const srcId = String((json.data as Record<string, unknown> | undefined)?.id ?? editingId ?? "");
      // แก้ไข = เฉพาะ m2m ที่เปลี่ยนจริง (โหลดลิงก์พลาด → ไม่แตะ กันลบแท็กจริงทิ้ง) · สร้างใหม่ = ทุก m2m ที่เลือก
      if (srcId) await syncM2mLinks(srcId, editingId ? m2mChangedKeys() : undefined);
      // ร่างสินค้าใหม่จาก Claude: สร้าง Parent แล้ว → สร้าง SKU ลูก + ผูกงาน + ปิดร่าง
      if (srcId && !editingId && aiNewDraft) {
        try {
          const ar = await apiFetch(`/api/ai-drafts/${aiNewDraft.id}/new-product`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: srcId }) });
          const aj = await ar.json().catch(() => ({}));
          if (!ar.ok) notify.error(aj.error || tr("ปิดร่างไม่สำเร็จ", "Couldn't finish the draft"));
          else {
            const d = aj.data as { created_skus: string[]; skipped_skus: string[]; linked_task: string | null };
            flash(tr(`อนุมัติร่างแล้ว${d.created_skus.length ? ` · สร้าง SKU ${d.created_skus.length} ตัว` : ""}${d.linked_task ? ` · ผูกงาน ${d.linked_task}` : ""}${d.skipped_skus.length ? ` · ข้าม ${d.skipped_skus.join(", ")} (มีแล้ว)` : ""}`, "Draft approved"));
          }
        } finally { setAiNewDraft(null); clearAiDraftParam(); }
      }
      if (srcId && config.afterSave) {
        await config.afterSave({
          id: srcId,
          form: formRef.current,
          isCreate: !editingId,
          actor: user?.name ?? null,
        });
      }

      // F11: แก้ของเดิม → กลับไปโหมดดู (ไม่ปิด) | สร้างใหม่ → ปิด drawer
      if (editingId) {
        // update form จาก response → detail view โชว์ค่าใหม่ทันที
        if (json.data) {
          const full = json.data as Record<string, unknown>;
          const f: Record<string, unknown> = {};
          effectiveFields.forEach((fd) => {
            if (fd.type === "many2many" || fd.type === "one2many") return;  // m2m/o2m ไม่ใช่คอลัมน์ — กันเขียนทับ
            const v = full[fd.key];
            f[fd.key] = v == null ? (fd.type === "boolean" ? false : "") : v;
            // เก็บชื่อ relation มาโชว์หลังบันทึก (รองรับคอลัมน์ที่ไม่ลงท้าย _id)
            if (fd.type === "relation") {
              const base = fd.key.endsWith("_id") ? fd.key.slice(0, -3) : fd.key;
              for (const suf of ["_label", "_name"]) { const lk = base + suf; if (lk in full) f[lk] = full[lk]; }
            }
          });
          setForm((prev) => ({ ...prev, ...f }));
          baseSnapRef.current = { ...baseSnapRef.current, ...f };   // ค่าตั้งต้นใหม่ = ค่าหลังบันทึก
        }
        setDrawerMode("view");
      } else {
        setModalOpen(false);
      }
      await refreshData();
      embedded?.onChanged?.();   // โหมด embedded: ให้ตัวเรียก (เช่น SKU browser) รีเฟรชการ์ด
    } catch (err) { const m = err instanceof Error ? err.message : tr("บันทึกไม่สำเร็จ", "Save failed"); setFormErr(m); fail(m); }
    finally { setSaving(false); }
  };

  const rowLabel = (r: Row) => String(r.name_th ?? r.name ?? r.code ?? r.sku ?? r.label ?? r.title ?? r.id);

  // ลบชั่วคราว (soft) / ลบถาวร (hard) — จากกล่อง deleteTarget
  const doDelete = async () => {
    if (!deleteTarget) return;
    if (deleteMode === "hard" && !allowPermanentDelete) { setError(tr("ตารางนี้ไม่อนุญาตให้ลบถาวร", "This table does not allow permanent delete")); return; }
    // รับคำยืนยันได้ทั้ง "ลบ" และ "DELETE" — คนที่ใช้โหมดอังกฤษพิมพ์ไทยไม่ได้
    if (deleteMode === "hard" && !CONFIRM_DELETE_WORDS.includes(deleteText.trim().toUpperCase())) {
      setError(tr('พิมพ์คำว่า "ลบ" เพื่อยืนยันการลบถาวร', 'Type "DELETE" to confirm permanent delete')); return;
    }
    setDeleting(true); setError(null);
    try {
      // ลบพ่วง (รูป/ตัวลูก) ก่อนลบตัวหลัก — สำคัญตอนลบถาวร (ลูกต้องไปก่อน กัน FK)
      if (config.deleteExtras && Object.values(deleteOpts).some(Boolean)) {
        await config.deleteExtras.apply(String(deleteTarget.id), deleteOpts, deleteMode);
      }
      const url = `${apiBase}${config.apiPath}/${deleteTarget.id}?actor=${encodeURIComponent(user?.name ?? "")}${deleteMode === "hard" ? "&hard=1" : ""}`;
      const res = await apiFetch(url, { method: "DELETE" });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      // ลบชั่วคราว (ไม่ได้ลบของพ่วง) = แจ้ง + ปุ่ม "ย้อนกลับ" นับ 5 วินาที (ของกลาง toast.undo) — กด = เปิดใช้งานคืน
      const undoable = deleteMode !== "hard" && !(config.deleteExtras && Object.values(deleteOpts).some(Boolean));
      const removed = deleteTarget;
      if (deleteMode === "hard") flash(tr("ลบถาวรแล้ว", "Permanently deleted"));
      else if (undoable) notify.undo(tr(`ลบ "${rowLabel(removed)}" แล้ว (อยู่ในถังขยะ)`, `Deleted "${rowLabel(removed)}" (in trash)`), () => restore(removed), { label: tr("ย้อนกลับ", "Undo") });
      else flash(tr("ลบแล้ว (กู้คืนได้)", "Deleted (can be restored)"));
      // ถ้ากำลังลบ record ที่เปิดใน drawer อยู่ → ปิด drawer หลังลบเสร็จ
      if (modalOpen && editingId != null && String(deleteTarget.id) === String(editingId)) setModalOpen(false);
      setDeleteTarget(null); setDeleteMode("soft"); setDeleteText("");
      await refreshData();
    } catch (err) { const m = err instanceof Error ? err.message : tr("ลบไม่สำเร็จ", "Delete failed"); setError(m); fail(m); }
    finally { setDeleting(false); }
  };
  const openDelete = (r: Row) => {
    setDeleteTarget(r); setDeleteMode("soft"); setDeleteText(""); setError(null); setDeleteInfo(null); setDeleteOpts({});
    if (config.deleteExtras) config.deleteExtras.fetch(String(r.id)).then(setDeleteInfo).catch(() => {});   // โชว์สิ่งที่ผูก + ตัวเลือกลบพ่วง
  };
  const restore = async (r: Row) => {
    try {
      const res = await apiFetch(`${apiBase}${config.apiPath}/${r.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [activeField]: isRest ? true : "true", actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      flash(tr("เปิดใช้งานแล้ว", "Restored"));
      await refreshData();
    } catch (err) { setError(err instanceof Error ? err.message : tr("เปิดไม่สำเร็จ", "Restore failed")); }
  };

  // ---- Columns ----
  const columns: ColumnDef<Row>[] = useMemo(() => {
    // default ทุกตาราง = โชว์ทุกคอลัมน์ (owner ต้องการเห็นครบ) — หน้าไหนอยากจำกัดให้ตั้ง defaultShowAllColumns:false
    const showAll = config.defaultShowAllColumns !== false;
    // one2many = ลิสต์ลูกหนัก → ไม่เหมาะเป็นคอลัมน์ (ดูเต็มในหน้า detail) · many2many = โชว์เป็นป้าย (โหลดผ่าน m2mMap)
    const tableFields = effectiveFields
      .filter(f => f.type !== "one2many")
      // กัน column id ซ้ำ: ถ้ามีคอลัมน์ "สถานะ" (activeField) เติมท้ายอยู่แล้ว → ไม่เอา field activeField จาก registry มาเป็นคอลัมน์ซ้ำ
      .filter(f => config.hideActiveStatus ? true : f.key !== activeField)
      .filter(f => showAll ? true : f.colSize !== undefined);
    const cols: ColumnDef<Row>[] = tableFields.map(f => ({
      id: f.key, accessorKey: f.key, header: f.label, size: f.colSize ?? f.width ?? 150,
      enableSorting: f.type === "many2many" ? false : f.sortable !== false,
      meta: {
        filterable: f.type === "many2many" ? false : (f.filterable ?? false),
        // relation → select (ติ๊กเลือกชื่อจริง) · ตัวเลือกดึงจาก /distinct แบบ lazy · ไม่ hardcode เป็น text อีกต่อไป
        filterType: f.filterType ?? (f.type === "number" ? "number" : f.type === "boolean" ? "boolean" : (f.type === "select" || f.type === "relation") ? "select" : "text"),
        ...(f.type === "select" && f.options ? { filterOptions: f.options.map(o => ({ value: o, label: f.optionLabels?.[o] || o })) } : {}),
        // computed + ตั้ง "แสดงผลรวมท้ายตาราง" → sum สูตรทุกแถวในหน้านี้
        ...(f.type === "computed" && f.summarize
          ? { summary: (rows: unknown[]) => formatComputed(
              (rows as Record<string, unknown>[]).reduce((a, r) => a + (computeField(f.formula, r) ?? 0), 0),
              f.computeFormat, f.computeDecimals) }
          : f.type === "number" && f.summarize ? { summary: "sum" as const } : {}),
      },
      cell: f.type === "many2many"
        ? ({ row }) => {
            const vals = m2mMap[String((row.original as Record<string, unknown>).id)]?.[f.key] ?? [];
            return <M2mChipsCell vals={vals} />;
          }
        : f.cellRender
        ? ({ getValue, row }) => f.cellRender!(getValue(), row.original as Record<string, unknown>)
        : ({ getValue }) => {
            const v = getValue();
            if (v == null || v === "") return <span className="text-slate-300">—</span>;
            if (typeof v === "boolean") return v ? "✓" : "—";
            return String(v);
          },
    }));
    // active column สุดท้ายเสมอ (รองรับทั้ง 'active' และ 'is_active')
    // ข้ามถ้า hideActiveStatus — ตารางผลลัพธ์ที่ไม่มีฟิลด์ active จะได้ไม่ขึ้น "ปิดอยู่" ทุกแถว
    if (!config.hideActiveStatus) {
      cols.push({
        id: activeField, accessorKey: activeField, header: tr("สถานะ", "Status"), size: 90,
        cell: ({ getValue }) => {
          const a = getValue() as boolean;
          return a ? (
            <span className="inline-flex items-center gap-1.5 text-xs"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"/>{tr("เปิด", "On")}</span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-300"/>{tr("ปิดอยู่", "Off")}</span>
          );
        },
      });
    }
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveFields, activeField, config.hideActiveStatus, m2mMap]);

  // F30: ตัวเลือก field สำหรับปุ่ม "เลือก field กรอง"
  // จำกัดเฉพาะ field ที่เป็น column ในตาราง (colSize) — เพราะการ์ดกรองสร้างจาก column ที่โชว์
  const filterFieldOptions: FilterFieldOption[] = useMemo(() =>
    effectiveFields
      .filter(f => f.fieldId && f.colSize !== undefined)
      .map(f => ({
        fieldId:      f.fieldId!,
        key:          f.key,
        label:        f.label,
        isFilterable: f.filterable ?? false,
      })),
  [effectiveFields]);

  // กลุ่ม B: section (group) ที่มีอยู่จริง สำหรับ Layout Editor
  const sectionsForLayout = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of effectiveFields) {
      const k = f.groupKey ?? "other";
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return Array.from(m.entries()).map(([key, count]) => ({ key, label: getGroupConfig(key).label, count }));
  }, [effectiveFields]);

  // ---- Views ----
  // ⚠️ DataTableView field คือ "filter" (ไม่ใช่ "predicate")
  const views: DataTableView[] = useMemo(() => (
    config.hideActiveStatus
      ? [{ id: "all", label: tr("ทั้งหมด", "All"), filter: () => true }]   // ไม่มีฟิลด์ active → แท็บเดียวพอ
      : [
          { id: "active",   label: tr("เปิดอยู่", "Active"),  filter: (r) => r[activeField] === true,
            serverFilter: { [activeField]: { type: "boolean", value: "true" } } },
          { id: "all",      label: tr("ทั้งหมด", "All"),   filter: () => true },
          { id: "inactive", label: tr("🗑 ถังขยะ", "🗑 Trash"), filter: (r) => r[activeField] === false,
            serverFilter: { [activeField]: { type: "boolean", value: "false" } } },
        ]
  ), [activeField, config.hideActiveStatus, tr]);

  // ---- Row actions ----
  const rowActions: RowAction<Row>[] = useMemo(() => {
    const acts: RowAction<Row>[] = [{ label: tr("ดู / แก้", "View / edit"), icon: "✎", onClick: openEdit }];
    // ปุ่มรายแถวเพิ่มเติมจาก config (เช่น คัดลอก) — wrap ให้ refresh อัตโนมัติ
    for (const a of (config.extraRowActions ?? [])) {
      acts.push({
        label: a.label, icon: a.icon, variant: a.variant,
        show: a.show as ((r: Row) => boolean) | undefined,
        onClick: async (r: Row) => { await a.onClick(r); await refreshData(); },
      });
    }
    if (canEdit) {
      acts.push({ label: tr("กู้คืน", "Restore"), icon: "↩", onClick: restore, show: (r: Row) => !r[activeField] });
      acts.push({ label: tr("ลบ", "Delete"), icon: "🗑", onClick: openDelete, variant: "danger" });
    }
    const extraCount = config.extraRowActions?.length ?? 0;
    return acts.map((action, index) => {
      if (action.id) return action;
      if (index === 0) return { ...action, id: "open-edit", iconKey: "edit", defaultPlacement: "inline" };
      if (canEdit && index === extraCount + 1) return { ...action, id: "restore", iconKey: "convert", defaultPlacement: "menu" };
      if (canEdit && index === extraCount + 2) return { ...action, id: "delete", iconKey: "ban", defaultPlacement: "menu" };
      return action;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, activeField, config.extraRowActions]);

  // ---- Bulk archive ----
  const bulkActions: BulkAction<Row>[] = useMemo(() => {
    // bulk action เพิ่มเติมจาก config (เช่น สร้างใบสั่งซื้อ) — wrap ให้ refresh อัตโนมัติ
    const extra: BulkAction<Row>[] = (config.extraBulkActions ?? []).map((a) => ({
      label: a.label,
      variant: a.variant,
      onClick: async (selected: Row[]) => { await a.onClick(selected); await refreshData(); },
    }));
    // ปุ่มลบถาวร — ประกอบแยกตามสิทธิ์ของตาราง (เดิมกรองด้วยการหาคำว่า "ถาวร" ในชื่อปุ่ม
    // ซึ่งพอชื่อปุ่มเป็นภาษาอังกฤษจะหาไม่เจอ → ปุ่มลบถาวรจะหลุดไปโผล่ในตารางที่ห้ามลบถาวร)
    const permanentActions: BulkAction<Row>[] = (canEdit && allowPermanentDelete) ? [
      {
        label: tr("🔴 ลบถาวรที่เลือก", "🔴 Permanently delete selected"),
        variant: "danger",
        onClick: async (selected: Row[]) => {
          const ans = window.prompt(tr(
            `⚠ ลบถาวร ${selected.length} ราย — ลบจริงออกจากระบบ กู้คืนไม่ได้!\n\nพิมพ์ "ลบ" เพื่อยืนยัน:`,
            `⚠ Permanently delete ${selected.length} item(s) — removed from the system for good!\n\nType "DELETE" to confirm:`));
          if (ans == null) return;
          if (!CONFIRM_DELETE_WORDS.includes(ans.trim().toUpperCase())) {
            setError(tr('ยกเลิก: ต้องพิมพ์ "ลบ" ให้ตรงเพื่อยืนยันลบถาวร', 'Cancelled: type "DELETE" exactly to confirm')); return;
          }
          let ok = 0; const fails: string[] = [];
          for (const r of selected) {
            try {
              const res = await apiFetch(`${apiBase}${config.apiPath}/${r.id}?hard=1&actor=${encodeURIComponent(user?.name ?? "")}`, { method: "DELETE" });
              const j = await res.json();
              if (j.error) fails.push(j.error); else ok++;
            } catch (e) { fails.push(String((e as Error).message ?? e)); }
          }
          flash(tr(`ลบถาวร ${ok} ราย`, `Permanently deleted ${ok} item(s)`) + (fails.length ? tr(` · ล้มเหลว ${fails.length}`, ` · failed ${fails.length}`) : ""));
          if (fails.length) fail(tr(`ลบถาวรไม่สำเร็จ ${fails.length} ราย: ${fails[0]}`, `Permanent delete failed for ${fails.length} item(s): ${fails[0]}`));
          await refreshData();
        },
      },
    ] : [];

    const base: BulkAction<Row>[] = canEdit ? [
      {
        label: tr("🗑 ลบที่เลือก (ชั่วคราว)", "🗑 Delete selected (temporary)"),
        onClick: async (selected: Row[]) => {
          if (!confirm(tr(`ลบชั่วคราว ${selected.length} ราย? (ซ่อนไว้ กู้คืนได้)`, `Delete ${selected.length} item(s) temporarily? (hidden, can be restored)`))) return;
          // เก็บผลรายตัว — พังบางรายต้องบอก (เดิมขึ้น "สำเร็จ" เสมอแม้พัง)
          let ok = 0; const fails: string[] = []; const done: Row[] = [];
          for (const r of selected) {
            try {
              const res = await apiFetch(`${apiBase}${config.apiPath}/${r.id}?actor=${encodeURIComponent(user?.name ?? "")}`, { method: "DELETE" });
              const j = await res.json().catch(() => ({}));
              if (j.error) fails.push(String(j.error)); else { ok++; done.push(r); }
            } catch (e) { fails.push(String((e as Error).message ?? e)); }
          }
          const msg = tr(`ลบชั่วคราว ${ok} ราย`, `Deleted ${ok} item(s) temporarily`) + (fails.length ? tr(` · ล้มเหลว ${fails.length}`, ` · failed ${fails.length}`) : "");
          // ปุ่ม "ย้อนกลับ" 5 วินาที = เปิดใช้งานคืนทุกตัวที่เพิ่งลบ
          if (done.length) notify.undo(msg, async () => { for (const r of done) await restore(r); }, { label: tr("ย้อนกลับ", "Undo") });
          else flash(msg);
          if (fails.length) fail(tr(`ลบไม่สำเร็จ ${fails.length} ราย: ${fails[0]}`, `Delete failed for ${fails.length} item(s): ${fails[0]}`));
          await refreshData();
        },
      },
      // ถังขยะ: กู้คืนหลายรายการพร้อมกัน (เฉพาะที่ถูกลบ/ปิดอยู่ — รายการที่เปิดอยู่อยู่แล้วข้าม)
      {
        label: tr("↩ กู้คืนที่เลือก", "↩ Restore selected"),
        onClick: async (selected: Row[]) => {
          const targets = selected.filter((r) => !r[activeField]);
          if (targets.length === 0) { fail(tr("ไม่มีรายการที่ถูกลบในรายการที่เลือก", "No deleted items in your selection")); return; }
          if (!confirm(tr(`กู้คืน ${targets.length} ราย กลับมาใช้งาน?`, `Restore ${targets.length} item(s) back to active?`))) return;
          let ok = 0; const fails: string[] = [];
          for (const r of targets) {
            try {
              const res = await apiFetch(`${apiBase}${config.apiPath}/${r.id}`, {
                method: "PATCH", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ [activeField]: isRest ? true : "true", actor: user?.name }),
              });
              const j = await res.json().catch(() => ({}));
              if (j.error) fails.push(String(j.error)); else ok++;
            } catch (e) { fails.push(String((e as Error).message ?? e)); }
          }
          flash(tr(`กู้คืน ${ok} ราย`, `Restored ${ok} item(s)`) + (fails.length ? tr(` · ล้มเหลว ${fails.length}`, ` · failed ${fails.length}`) : ""));
          if (fails.length) fail(tr(`กู้คืนไม่สำเร็จ ${fails.length} ราย: ${fails[0]}`, `Restore failed for ${fails.length} item(s): ${fails[0]}`));
          await refreshData();
        },
      },
      ...permanentActions,
    ] : [];

    // ล้างถังขยะ — ลบถาวร "ทุกใบที่อยู่ในถัง" (ปิดอยู่) ทีเดียว · เฉพาะตารางที่มี soft-delete
    const emptyTrash: BulkAction<Row>[] = (canEdit && allowPermanentDelete && !config.hideActiveStatus) ? [{
      label: tr("🧹 ล้างถังขยะ (ลบถาวรทุกใบในถัง)", "🧹 Empty trash (permanently delete everything in it)"),
      variant: "danger",
      onClick: async () => {
        const flt = encodeURIComponent(JSON.stringify({ [activeField]: { type: "boolean", value: "false" } }));
        let ids: string[] = [];
        try {
          const j = await apiFetch(`${apiBase}${config.apiPath}?include_inactive=true&limit=2000&filters=${flt}`).then((r) => r.json());
          ids = ((j.data ?? j.rows ?? []) as Row[]).map((r) => String(r.id));
        } catch { fail(tr("โหลดรายการในถังไม่สำเร็จ", "Couldn't load the trash list")); return; }
        if (ids.length === 0) { flash(tr("ถังขยะว่างอยู่แล้ว", "Trash is already empty")); return; }
        const ans = window.prompt(tr(
          `⚠ ล้างถังขยะ — ลบถาวร ${ids.length} ใบที่อยู่ในถังทั้งหมด กู้คืนไม่ได้!\n\nพิมพ์ "ลบ" เพื่อยืนยัน:`,
          `⚠ Empty trash — permanently delete all ${ids.length} item(s) in it!\n\nType "DELETE" to confirm:`));
        if (ans == null) return;
        if (!CONFIRM_DELETE_WORDS.includes(ans.trim().toUpperCase())) {
          setError(tr('ยกเลิก: ต้องพิมพ์ "ลบ" ให้ตรงเพื่อยืนยัน', 'Cancelled: type "DELETE" exactly to confirm')); return;
        }
        let ok = 0; const fails: string[] = [];
        for (const id of ids) {
          try {
            const res = await apiFetch(`${apiBase}${config.apiPath}/${id}?hard=1&actor=${encodeURIComponent(user?.name ?? "")}`, { method: "DELETE" });
            const j = await res.json();
            if (j.error) fails.push(j.error); else ok++;
          } catch (e) { fails.push(String((e as Error).message ?? e)); }
        }
        flash(tr(`ล้างถังขยะ — ลบถาวร ${ok} ใบ`, `Trash emptied — permanently deleted ${ok} item(s)`) + (fails.length ? tr(` · ล้มเหลว ${fails.length}`, ` · failed ${fails.length}`) : ""));
        if (fails.length) fail(tr(`ลบไม่สำเร็จ ${fails.length} ใบ: ${fails[0]}`, `Delete failed for ${fails.length} item(s): ${fails[0]}`));
        await refreshData();
      },
    }] : [];

    return [...extra, ...base, ...emptyTrash];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, user?.name, apiBase, config.apiPath, config.extraBulkActions, refreshData, activeField, isRest, config.hideActiveStatus, allowPermanentDelete]);

  // ---- Sprint 12: Inline editing ----
  // เปิดเฉพาะ field ที่ admin tick is_inline_editable + user มีสิทธิ์ edit + ไม่ใช่ sensitive
  const inlineEditFields = useMemo(() => {
    if (!canEdit) return [];
    return effectiveFields
      .filter((f) => f.inlineEditable && !f.readonly && f.type !== "image" && f.type !== "relation" && f.type !== "textarea")
      .map((f) => f.key);
  }, [canEdit, effectiveFields]);

  const onInlineEdit = useCallback(async (
    row: Row,
    field: string,
    value: string,
  ): Promise<string | null> => {
    // หา field def เพื่อ coerce type
    const def = effectiveFields.find((f) => f.key === field);
    if (!def) return tr("field ไม่พบ", "Field not found");
    let coerced: unknown = value;
    if (def.type === "number") {
      if (value === "" || value == null) coerced = null;
      else {
        const n = Number(value);
        if (isNaN(n)) return tr("ต้องเป็นตัวเลข", "Must be a number");
        coerced = isRest ? n : String(n);
      }
    } else if (def.type === "boolean") {
      coerced = isRest ? (value === "true") : value;
    } else {
      coerced = isRest ? (value === "" ? null : value) : value;
    }
    try {
      const res = await apiFetch(`${apiBase}${config.apiPath}/${row.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: coerced, actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) return json.error;
      // optimistic update local
      setRows((prev) => prev.map((r) => r.id === row.id ? { ...r, [field]: coerced } as Row : r));
      flash(tr(`✓ บันทึก ${def.label}`, `✓ Saved ${def.label}`));
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed");
    }
  }, [effectiveFields, apiBase, config.apiPath, user?.name, isRest]);

  // 🌐 แปลช่องไทย → ช่องอังกฤษที่จับคู่ไว้ (ui_style.lang_en + lang_translate)
  //   เติมเฉพาะช่องอังกฤษที่ยังว่าง (ไม่ทับของที่เขียนเอง) · ช่องคำนวณไม่ต้องแปล (lang_translate=false)
  //   ข้อมูลเก่าที่ใส่ขีดไว้ ("-") ถือว่าว่าง → แปลทับให้เลย
  //   to = ภาษาปลายทาง ("en" ค่าตั้งต้น · "ja" = ช่องญี่ปุ่น ui_style.lang_ja — เก็บในคอลัมน์ translations)
  const translateAll = useCallback(async (opts?: { onlyKey?: string; overwrite?: boolean; to?: string }) => {
    const to = opts?.to || "en";
    const pairs = effectiveFields
      .map((f) => ({ f, us: (f.uiStyle ?? {}) as Record<string, unknown> }))
      .filter(({ us }) => us[`lang_${to}`] && us.lang_translate !== false)
      .filter(({ f }) => !opts?.onlyKey || f.key === opts.onlyKey);
    if (pairs.length === 0) { flash(tr("ไม่มีช่องที่ตั้งค่าให้แปล", "No fields are set up for translation")); return; }

    setTranslating(true);
    // โหมดดู = ไม่มีปุ่มบันทึกให้กด → บันทึกทีละช่องทันที (เหมือน quick edit)
    const autoSave = drawerMode === "view" && !!editingId;
    let done = 0, skipped = 0, failed = 0;
    let lastErr = "";
    try {
      for (const { f, us } of pairs) {
        const enKey = String(us[`lang_${to}`]);
        const src = String(formRef.current[f.key] ?? "").trim();
        const cur = String(formRef.current[enKey] ?? "").trim();
        if (!src || PLACEHOLDER_TEXT.has(src)) { skipped++; continue; }
        // "-" / "—" ถือว่าว่าง (ข้อมูลเก่านำเข้ามาแบบขีดไว้) → แปลทับได้เลย
        if (cur && !PLACEHOLDER_TEXT.has(cur) && !opts?.overwrite) { skipped++; continue; }
        let out = "";
        try {
          const got = await translateFormText(src, to);
          // รหัส/ตัวเลข/แบรนด์ไม่ครบ = ไม่ใส่ให้เอง → ให้คนดูด้วยปุ่มแปลรายช่อง
          if (got.issues.length) { failed++; lastErr = tr(`"${f.label}" ${got.issues.map((i) => issueText(i, tr)).join(" · ")} — กดปุ่มแปลข้างช่องเพื่อดูก่อนใช้`, `"${f.label}" ${got.issues.map((i) => issueText(i, tr)).join(" · ")} — use the button beside the field to review it`); continue; }
          out = got.text;
        } catch (e) { failed++; lastErr = e instanceof Error ? e.message : tr("แปลไม่สำเร็จ", "Translation failed"); continue; }
        // โหมด "ดู" ไม่มีปุ่มบันทึก → ต้องเขียนลงระบบทันที ไม่งั้นปิดหน้าแล้วคำแปลหาย
        if (autoSave) {
          const err = await onInlineEdit({ id: editingId } as Row, enKey, out);
          if (err) { failed++; lastErr = err; continue; }
          setForm((p) => ({ ...p, [enKey]: out }));
        } else {
          setForm((p) => ({ ...p, [enKey]: out }));
          setDirty(true);
        }
        trSyncRef.current[enKey] = { src, dst: out };
        done++;
      }
      const extra = (skipped ? tr(` · ข้าม ${skipped}`, ` · skipped ${skipped}`) : "")
                  + (failed ? tr(` · ล้มเหลว ${failed}`, ` · failed ${failed}`) : "");
      if (failed && !done) setFormErr(tr(`แปลไม่สำเร็จ ${failed} ช่อง — ${lastErr}`, `Translation failed for ${failed} field(s) — ${lastErr}`));
      else if (failed) setFormErr(tr(`แปลได้ ${done} ช่อง · อีก ${failed} ช่องยังไม่ได้ใส่ — ${lastErr}`, `Translated ${done}; ${failed} not filled — ${lastErr}`));
      else if (done) flash(autoSave
        ? tr(`แปลและบันทึกแล้ว ${done} ช่อง`, `Translated and saved ${done} field(s)`) + extra
        : tr(`แปลแล้ว ${done} ช่อง`, `Translated ${done} field(s)`) + extra + tr(" — กดบันทึกเพื่อเก็บ", " — press Save to keep it"));
      else flash(tr("ไม่มีช่องที่ต้องแปล (มีข้อความอังกฤษอยู่แล้ว — กด ↻ แปลทับ ถ้าต้องการแปลใหม่)",
                    "Nothing to translate (English text already filled — press ↻ to translate over it)"));
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : tr("แปลไม่สำเร็จ", "Translation failed"));
    } finally { setTranslating(false); }
  }, [effectiveFields, drawerMode, editingId, onInlineEdit]);

  // Quick edit ในหน้า detail (view mode) — บันทึกทันทีผ่าน onInlineEdit + อัปเดต form
  const quickSave = useCallback(async (field: string, value: string): Promise<string | null> => {
    if (!editingId) return tr("ยังไม่มีระเบียน", "No record yet");
    const err = await onInlineEdit({ id: editingId } as Row, field, value);
    if (!err) {
      const def = effectiveFields.find((f) => f.key === field);
      const coerced: unknown = def?.type === "boolean" ? (value === "true")
        : def?.type === "number" ? (value === "" ? null : Number(value))
        : (value === "" ? "" : value);
      setForm((p) => ({ ...p, [field]: coerced }));
    }
    return err;
  }, [editingId, onInlineEdit, effectiveFields]);

  // 🧩 หน้าดูเฉพาะโมดูล (config.detailView / ทะเบียน record-detail-views) — บันทึกหลายช่องครั้งเดียว (PATCH + audit ที่ API)
  //   ค่าในหน้า = แถวที่ระบบคืนมา (เช่น slug ที่ DB จัดรูปให้) · ไม่ toast เอง ให้หน้านั้นแจ้งผลตามบริบท
  const customDetailView = config.detailView ?? (config.moduleKey ? RECORD_DETAIL_VIEWS[config.moduleKey] : undefined);
  const saveDetailPatch = useCallback(async (patch: Record<string, unknown>): Promise<string | null> => {
    if (!editingId) return tr("ยังไม่มีระเบียน", "No record yet");
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
      const def = effectiveFields.find((x) => x.key === k);
      body[k] = def?.type === "number" && v != null && v !== "" && !isRest ? String(v) : v;
    }
    try {
      const res = await apiFetch(`${apiBase}${config.apiPath}/${editingId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, actor: user?.name }),
      });
      const json = await res.json().catch(() => ({})) as { data?: unknown; error?: string };
      if (!res.ok || json.error) return json.error || tr(`บันทึกไม่สำเร็จ (${res.status})`, `Save failed (${res.status})`);
      const saved = json.data && typeof json.data === "object" ? (json.data as Record<string, unknown>) : patch;
      setForm((p) => ({ ...p, ...saved }));
      baseSnapRef.current = { ...baseSnapRef.current, ...saved };
      setRows((prev) => prev.map((r) => (r.id === editingId ? ({ ...r, ...saved } as Row) : r)));
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed");
    }
  }, [editingId, effectiveFields, isRest, apiBase, config.apiPath, user?.name]);

  // 📝 โหมดลงรายละเอียด: บันทึกช่องที่แก้ในโหมด (PATCH ครั้งเดียว + audit ที่ API) — ปุ่มบันทึกแถบล่าง
  const saveModeChanges = async () => {
    if (!modeDirtyKeys.length) return;
    // แปลงชนิดค่าแบบเดียวกับปุ่มบันทึกปกติ (save) — ตัวเลข/ติ๊ก/ช่องว่าง → null
    const patch: Record<string, unknown> = {};
    for (const k of modeDirtyKeys) {
      const f = fieldByKey.get(k);
      if (!f || f.readonly) continue;
      const v = form[k];
      if (f.type === "number") patch[k] = v === "" || v == null ? null : isRest ? Number(v) : String(v);
      else if (f.type === "boolean") patch[k] = isRest ? !!v : String(!!v);
      else patch[k] = v === "" || v == null ? (isRest ? null : "") : v;
    }
    if (!Object.keys(patch).length) return;
    setModeSaving(true);
    try {
      const err = await saveDetailPatch(patch);
      if (err) { notify.error(err); return; }
      // relation ที่เปลี่ยน → ล้างชื่อเก่าที่จำไว้ ให้หน้าดูหาชื่อใหม่เอง
      const stale: Record<string, undefined> = {};
      for (const k of modeDirtyKeys) {
        if (fieldByKey.get(k)?.type !== "relation") continue;
        const base = k.endsWith("_id") ? k.slice(0, -3) : k;
        stale[`${base}_label`] = undefined; stale[`${base}_name`] = undefined;
      }
      if (Object.keys(stale).length) setForm((p) => ({ ...p, ...stale }));
      setDirty(false);
      flash(tr(`บันทึกแล้ว ${Object.keys(patch).length} ช่อง`, `Saved ${Object.keys(patch).length} field(s)`));
      loadModeStats();
      if (modeFilter) void refreshData();   // ตารางกำลังกรอง "ยังไม่ครบ" → ตัวที่เพิ่งครบหลุดจากรายการ
    } finally { setModeSaving(false); }
  };

  // 📝 ปุ่ม "แปลจากไทย" ข้างช่องอังกฤษในโหมด — ใส่คำแปลลงช่อง (ยังไม่บันทึก ให้ตรวจก่อนกดบันทึก)
  const modeThSourceOf = (enKey: string) =>
    effectiveFields.find((f) => String((f.uiStyle as Record<string, unknown> | undefined)?.lang_en ?? "") === enKey);
  const translateModeField = async (enKey: string) => {
    const th = modeThSourceOf(enKey);
    const src = th ? String(form[th.key] ?? "").trim() : "";
    if (!th || !src || PLACEHOLDER_TEXT.has(src)) { notify.error(tr(`ช่อง "${th?.label ?? "ภาษาไทย"}" ยังว่าง — ใส่ภาษาไทยก่อน`, `"${th?.label ?? "Thai"}" is empty — fill the Thai text first`)); return; }
    try {
      const { text: out, issues } = await translateFormText(src, "en");
      setForm((p) => ({ ...p, [enKey]: out }));
      trSyncRef.current[enKey] = { src, dst: out };
      if (issues.length) { notify.warning(tr(`แปลแล้ว แต่ต้องตรวจก่อนบันทึก: ${issues.map((i) => issueText(i, tr)).join(" · ")}`, `Translated, but check before saving: ${issues.map((i) => issueText(i, tr)).join(" · ")}`)); return; }
      flash(tr("แปลแล้ว — ตรวจคำแล้วกดบันทึก", "Translated — check it, then press Save"));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : tr("แปลไม่สำเร็จ", "Translation failed"));
    }
  };

  // ⏭ "แทรก + ตัวถัดไปที่ยังว่าง" (ป๊อปแทรก Description) — ไล่รายการถัดไปในลิสต์ที่แสดงอยู่ (ตามตัวกรอง/เรียง) หาตัวที่ช่องนี้ยังว่าง
  //    แถวในลิสต์ไม่มีค่าช่องนี้ = โหลดรายการนั้นมาดู (สูงสุด 80 รายการต่อครั้ง) · เจอ = เปิดรายการนั้น + เปิดป๊อปให้เอง
  const goNextEmptyForInsert = async (fieldKey: string) => {
    if (insertScanning) return;
    const list = navRowsRef.current;
    const idx = list.findIndex((r) => String(r.id) === String(editingId));
    const emptyText = (v: unknown) => !String(v ?? "").replace(/<[^>]*>/g, "").trim();
    setInsertScanning(true);
    try {
      for (let i = idx + 1, n = 0; i < list.length && n < 80; i++, n++) {
        let v: unknown = (list[i] as Record<string, unknown>)[fieldKey];
        if (!(fieldKey in (list[i] as Record<string, unknown>))) {
          const j = await apiFetch(`${apiBase}${config.apiPath}/${list[i].id}`).then((r) => r.json()).catch(() => null) as { data?: Record<string, unknown> } | null;
          v = j?.data?.[fieldKey];
        }
        if (!emptyText(v)) continue;
        setInsertNext({ id: String(list[i].id), field: fieldKey });
        openEdit(list[i]);
        return;
      }
      flash(tr("รายการต่อจากนี้มีข้อความในช่องนี้แล้ว (หรือสุดรายการ)", "Every item after this one already has text here (or end of list)"));
    } finally { setInsertScanning(false); }
  };

  // 📝 "ตัวถัดไปที่ยังไม่ครบ" — ไล่รายการถัดไปในลิสต์ที่เปิดอยู่ (เช็กเฉพาะช่องข้อมูล · รูป/แท็กต้องเปิดดูถึงรู้)
  const nextIncompleteInMode = async () => {
    if (!activeMode || modeScanning) return;
    const list = navRowsRef.current;
    const idx = list.findIndex((r) => String(r.id) === String(editingId));
    setModeScanning(true);
    try {
      for (let i = idx + 1, n = 0; i < list.length && n < 60; i++, n++) {
        const j = await apiFetch(`${apiBase}${config.apiPath}/${list[i].id}`).then((r) => r.json()).catch(() => null) as { data?: Record<string, unknown> } | null;
        const row = j?.data;
        if (!row) continue;
        const p = computeModeProgress(activeMode, row, {
          skip: (k) => { const f = fieldByKey.get(k); return !f || f.type === "one2many" || f.type === "many2many" || !evaluateCondition(f.conditionRules, row); },
        });
        if (!isModeIncomplete(p)) continue;   // ขาดแค่ช่องแนะนำ = ถือว่าครบ (กฎเดียวกับตัวนับทั้งระบบ)
        if (footerSave.anyDirty) setPendingNav(list[i]); else openEdit(list[i]);
        return;
      }
      flash(tr("รายการต่อจากนี้ลงครบแล้ว (หรือสุดรายการ)", "Everything after this one is complete (or end of list)"));
    } finally { setModeScanning(false); }
  };

  // ลบรูปปกในหน้า detail — ล้าง field + ย้ายไฟล์เข้าถังขยะ R2 (backend trash อัตโนมัติเมื่อ cover_image_r2_key ถูกล้าง)
  const [coverDeleteOpen, setCoverDeleteOpen] = useState(false);
  const deleteCover = useCallback(async () => {
    setCoverDeleteOpen(false);
    if (!editingId) return;
    const key = (form["cover_image_r2_key"] as string) || null;
    if (!key) return;
    try {
      const res = await apiFetch(`${apiBase}${config.apiPath}/${editingId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cover_image_r2_key: null, actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) { fail(json.error); return; }
      setForm((p) => ({ ...p, cover_image_r2_key: null }));
      void refreshData();
      flash(tr("ลบรูปแล้ว — ย้ายเข้าถังขยะ", "Image deleted — moved to trash"));
    } catch (e) {
      fail(e instanceof Error ? e.message : tr("ลบรูปไม่สำเร็จ", "Couldn't delete the image"));
    }
  }, [editingId, form, apiBase, config.apiPath, user?.name, refreshData]);

  // ---- Bulk edit fields ----
  // Bulk edit (ของกลาง): ปรับรายฟิลด์ได้ใน Studio (toggle is_bulk_editable)
  // ถ้าโมดูลยังไม่เปิดฟิลด์ไหนเลย → ใช้ค่าเริ่มต้นอัตโนมัติ = ฟิลด์ที่แก้ได้ + ไม่ลับ + ไม่ใช่รหัส (uniqueKey)
  // → ทุกตารางมี bulk edit ทันที แต่ admin ยังคุมรายฟิลด์ทีหลังได้ (พอ tick ฟิลด์ใดฟิลด์หนึ่ง = ใช้เฉพาะที่ tick)
  const bulkEditFields: BulkEditField[] = useMemo(() => {
    if (!canEdit) return [];
    const simple = (f: typeof effectiveFields[number]) => ["text", "number", "boolean", "select", "relation"].includes(f.type) && (f.type !== "relation" || !!f.relationConfig);
    const anyFlagged = effectiveFields.some((f) => f.bulkEditable === true);
    const uniq = config.uniqueKey ?? "code";
    return effectiveFields
      .filter((f) => simple(f) && (anyFlagged
        ? f.bulkEditable === true
        : (!f.readonly && !f.sensitive && f.key !== uniq)))
      .map((f) => ({
        key: f.key,
        label: f.label,
        type: (["number", "select", "boolean", "relation"].includes(f.type) ? f.type : "text") as BulkEditField["type"],
        options: f.type === "select" && f.options ? f.options.map((o) => ({ value: o, label: f.optionLabels?.[o] || o })) : undefined,
        relationConfig: f.type === "relation" ? f.relationConfig : undefined,
      }));
  }, [canEdit, effectiveFields, config.uniqueKey]);

  const onBulkEdit = useCallback(async (
    edits: { row: Row; changes: Record<string, unknown> }[]
  ): Promise<BulkEditResult> => {
    const total = edits.length;
    if (total === 0) { flash(tr("ไม่มีรายการที่เปลี่ยน", "Nothing changed")); return { success: 0, failed: 0 }; }
    // 1) ลองยิง bulk-update (เร็ว — ครั้งเดียว) ถ้า surface นี้มี route
    try {
      const res = await apiFetch(`${apiBase}${config.apiPath}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edits: edits.map((e) => ({ id: e.row.id, changes: e.changes })), actor: user?.name }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json && json.error) {
          // server พังกลางคัน — อ่านจำนวนที่ทำสำเร็จไปแล้ว (affected) มารายงานจริง (เดิมบอกล้มเหลวทั้งหมด)
          const done = Number(json.affected ?? 0);
          setError(json.error); fail(json.error);
          if (done > 0) await refreshData();
          return { success: done, failed: total - done };
        }
        if (json) {
          const success = (json.affected as number) ?? total;
          await refreshData();
          flash(tr(`แก้ ${success} ราย`, `Updated ${success} item(s)`));
          return { success, failed: total - success };
        }
      } else {
        // 400 จาก route จริง (พังกลางคัน) จะมี affected แนบมา → รายงานตามจริง ไม่ fallback ยิงซ้ำ
        const json = await res.json().catch(() => null);
        if (json && json.error && typeof json.affected === "number") {
          const done = Number(json.affected);
          setError(json.error); fail(json.error);
          if (done > 0) await refreshData();
          return { success: done, failed: total - done };
        }
      }
      // res ไม่ ok (เช่น 404/405 — surface ไม่มี route bulk-update) หรือ body ว่าง → fall back
    } catch { /* network/parse — ลอง fallback ต่อ */ }
    // 2) ของกลาง fallback: PATCH ราย id (ทุก surface มี [id] PATCH) → bulk edit ใช้ได้ทุกตาราง
    let success = 0; let lastErr = "";
    for (const e of edits) {
      try {
        const r = await apiFetch(`${apiBase}${config.apiPath}/${e.row.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...e.changes, actor: user?.name }),
        });
        const j = await r.json().catch(() => ({} as { error?: string }));
        if (r.ok && !j.error) success++; else lastErr = j.error || `HTTP ${r.status}`;
      } catch (err) { lastErr = err instanceof Error ? err.message : tr("บันทึกไม่สำเร็จ", "Save failed"); }
    }
    if (success === 0 && lastErr) { setError(lastErr); fail(lastErr); }
    else { await refreshData(); flash(tr(`แก้ ${success} ราย`, `Updated ${success} item(s)`)); }
    return { success, failed: total - success };
  }, [apiBase, config.apiPath, user?.name, refreshData]);

  // แก้ "ทั้งหมดที่ตรงตัวกรอง" (server mode) — ยิง bulk-update ฝั่ง server
  const onBulkEditAllMatching = useCallback(async (
    changes: Record<string, unknown>,
    scope: { search: string; filters: Record<string, unknown> },
  ): Promise<{ affected: number }> => {
    const res = await apiFetch(`${apiBase}${config.apiPath}/bulk-update`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes, search: scope.search, filters: scope.filters, base_filter: config.baseFilter, actor: user?.name }),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j) throw new Error(tr(
      "โหมด “แก้ทั้งหมดที่ตรงตัวกรอง” ยังไม่รองรับตารางนี้ — เลือกแถวที่ต้องการแล้วแก้แทน",
      "“Edit all matching the filter” isn't supported for this table — select the rows you want instead"));
    if (j.error) throw new Error(j.error);
    await refreshData();
    flash(tr(`แก้ ${j.affected ?? 0} รายการ (ทั้งหมดที่ตรง)`, `Updated ${j.affected ?? 0} item(s) (all matching)`));
    return { affected: (j.affected as number) ?? 0 };
  }, [apiBase, config.apiPath, config.baseFilter, user?.name, refreshData]);

  // ---- Render form field ----
  // ---- Status summary cards (ของกลาง) ----
  // หา field สถานะ (select ที่ชื่อ 'status') + นับจำนวนจาก rows ที่โหลด (client mode)
  const statusField = useMemo(
    () => effectiveFields.find((f) => f.key === "status" && f.type === "select" && (f.options?.length ?? 0) > 0),
    [effectiveFields],
  );
  const showStatusCards = !config.serverMode && !!statusField;
  const statusCounts = useMemo(() => {
    const c: Record<string, number> = {};
    if (!statusField) return c;
    for (const r of rows) { const v = String(r[statusField.key] ?? ""); if (v) c[v] = (c[v] ?? 0) + 1; }
    return c;
  }, [rows, statusField]);
  const displayRows = useMemo(
    () => (showStatusCards && statusFilter && statusField)
      ? rows.filter((r) => String(r[statusField.key] ?? "") === statusFilter)
      : rows,
    [rows, showStatusCards, statusFilter, statusField],
  );

  /**
   * โหลดค่าของระเบียนที่เปิดอยู่ใหม่ + refresh ตาราง — ใช้หลังมีการเขียนข้อมูลจากปุ่มเสริม
   * (เช่น บันทึกการจ่าย → ยอด/งวดที่ระบบคิดให้เปลี่ยน) · ทับเฉพาะช่องที่ผู้ใช้ยังไม่ได้แก้ค้างไว้
   */
  const reloadRecord = useCallback(async () => {
    await refreshData();
    if (!editingId) return;
    try {
      const res  = await apiFetch(`${apiBase}${config.apiPath}/${editingId}`);
      const json = await res.json();
      if (json.error || !json.data) return;
      const full = json.data as Row;
      setForm((prev) => {
        const next = { ...prev };
        for (const field of effectiveFields) {
          if (field.type === "many2many" || field.type === "one2many") continue;
          const k = field.key;
          if (!(k in full)) continue;
          // ช่องที่ผู้ใช้แก้ค้างไว้ (ต่างจากค่าตั้งต้น) → ไม่ทับ
          if (prev[k] !== baseSnapRef.current[k]) continue;
          const v = full[k];
          next[k] = v == null ? (field.type === "boolean" ? false : "") : v;
          baseSnapRef.current[k] = next[k];
        }
        return next;
      });
    } catch { /* เงียบไว้ — ค่าเดิมยังใช้ได้ */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, apiBase, config.apiPath, refreshData, effectiveFields]);

  /**
   * ปุ่มข้างหัวข้อกลุ่มในฟอร์ม (ของกลาง) — รวม 2 แหล่ง:
   *   1) "📋 คัดลอกจากตัวอื่น" (config.copyFromRecord) — คัดลอกเฉพาะช่องที่แก้ได้ในกลุ่มนั้น (ยังไม่บันทึก)
   *   2) ปุ่มเฉพาะโมดูลจาก config.sectionActions[group_key] เช่น "บันทึกการจ่าย"
   */
  // ไปแท็บของฟอร์ม/หน้าดู (ใช้กับป้าย "ต้องแก้" ฯลฯ) — field → แท็บที่มีกลุ่มของช่องนั้นใน layout
  //   + พาไปถึงช่อง (เลื่อน · ใส่เคอร์เซอร์ · กะพริบ — lib/field-focus) · rowText = แถวในตาราง เช่น รหัส SKU
  const gotoTab = (t: FieldFocusTarget): boolean => {
    let key = t.tab ?? null;
    if (!key && t.field) {
      const g = fieldByKey.get(t.field)?.groupKey ?? "other";
      key = registryLayout?.tabs?.find((tb) => tb.sections.some((sec) => sec.key === g))?.key ?? null;
    }
    if (key) requestFormTab(config.moduleKey ?? config.tableId ?? null, key);
    if (t.field) focusFieldWhenReady(t);
    return !!key || !!t.field;
  };
  // 🎯 เปิดจากที่อื่นพร้อมเป้าหมาย (เช่น กดข้อที่ขาดในแถบความพร้อมงาน) — ไปครั้งเดียวเมื่อเรคคอร์ด + layout พร้อม
  const focusDoneRef = useRef<string | null>(null);
  useEffect(() => {
    const ft = embedded?.focusTarget;
    if (!ft || !editingId || registryLoading) return;
    const sig = `${editingId}|${ft.tab ?? ""}|${ft.field ?? ""}|${ft.rowText ?? ""}`;
    if (focusDoneRef.current === sig) return;
    focusDoneRef.current = sig;
    gotoTab(ft);
  }, [embedded?.focusTarget, editingId, registryLoading, registryLayout]); // eslint-disable-line react-hooks/exhaustive-deps

  const sectionAction = (config.copyFromRecord || config.sectionActions)
    ? (groupKey: string, groupLabel: string, groupFields: FieldDef[]) => {
      const custom = config.sectionActions?.[groupKey]?.({
        recordId: editingId ? String(editingId) : null,
        form,
        mode: drawerMode,
        refresh: reloadRecord,
      });
      const keys = groupFields.filter(isCopyableField).map((f) => f.key);
      const copyBtn = (config.copyFromRecord && drawerMode === "edit" && canEdit && keys.length > 0) ? (
        <CopyFromRecordButton
          apiBase={apiBase} apiPath={config.apiPath} currentId={editingId ? String(editingId) : null}
          sectionLabel={groupLabel} fieldKeys={keys}
          labelKeys={["code", "name_th", "name", "title"]}
          currentValues={form} excludeKeys={config.copyExcludeKeys ?? []}
          fields={groupFields.map((f) => ({ key: f.key, label: f.label }))} renderValue={copyPreviewValue} renderPicker={copyPicker}
          onApply={(values) => setForm((p) => ({ ...p, ...values }))}
        />
      ) : null;
      if (!custom && !copyBtn) return null;
      return <span className="inline-flex items-center gap-2">{custom}{copyBtn}</span>;
    }
    : undefined;

  /**
   * ขั้นเลือกต้นทางของป๊อป "คัดลอกจากรุ่นอื่น" = ตัวเลือกกลางของสินค้า (เจ้าของย้ำ 2026-11-11 "ใช้ของกลางสิ pickup Parent SKU")
   *   Parent SKU → ParentSkuPicker · SKU → SkuPicker · โมดูลอื่น = ช่องค้นหาในตัวป๊อป
   */
  const copyPicker = config.apiPath === "parent-skus"
    ? (pick: (r: { id: string; code?: string; name?: string }) => void) => (
      <ParentSkuPicker value={null} disableCreate placeholder={tr("เลือกรุ่นสินค้าที่จะคัดลอกมา…", "Pick the model to copy from…")}
        onChange={(v) => { if (v) pick({ id: v.id, code: v.code, name: v.name }); }} />
    )
    : config.apiPath === "skus"
    ? (pick: (r: { id: string; code?: string; name?: string }) => void) => (
      <SkuPicker value={null} placeholder={tr("เลือกสินค้า (SKU) ที่จะคัดลอกมา…", "Pick the SKU to copy from…")}
        onChange={(v) => { if (v) pick({ id: String(v.id), code: v.code, name: v.name }); }} />
    )
    : undefined;

  /** ค่าในตารางเทียบของป๊อป "คัดลอกจากรุ่นอื่น" — อ่านง่าย (id อ้างอิง → ชื่อ · HTML → ข้อความ · รายการ → คั่นจุลภาค) */
  function copyPreviewValue(key: string, v: unknown, rec: Record<string, unknown>): React.ReactNode {
    const f = fieldByKey.get(key);
    if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) return <span className="text-slate-300">—</span>;
    if (f?.type === "boolean") return v ? tr("เปิด", "On") : tr("ปิด", "Off");
    if (f?.type === "relation") {
      const base = key.endsWith("_id") ? key.slice(0, -3) : key;
      const lbl = rec[`${base}_label`] ?? rec[`${base}_name`];
      return lbl ? String(lbl) : <RelationLabelValue id={String(v)} config={f.relationConfig as RelationConfig | undefined} />;
    }
    if (f?.cellRender && typeof v !== "object") return f.cellRender(v, rec);
    if (typeof v === "string") return <span className="whitespace-pre-wrap">{v.includes("<") ? v.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|div)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() : v}</span>;
    const one = (x: unknown) => (x && typeof x === "object"
      ? Object.values(x as Record<string, unknown>).filter((y) => y != null && typeof y !== "object" && String(y) !== "").join(" ")
      : String(x));
    if (Array.isArray(v)) return v.map(one).join(" · ");
    if (typeof v === "object") return one(v);
    return String(v);
  }

  /** bare = ไม่วาดหัวข้อ/คำอธิบาย (ผู้เรียกวาดเอง เช่น หน้าจอโหมดลงรายละเอียด) */
  const renderField = (f: FieldDef, maxSpan = 3, bare = false) => {
    const v = form[f.key];
    const errs = fieldErrors[f.key];
    const hasErr = errs && errs.length > 0;
    const disabled = !!f.readonly;
    const common = `w-full h-9 mt-0.5 px-3 text-sm border rounded-md focus:outline-none focus:ring-1 ${
      hasErr ? "border-red-300 focus:ring-red-500"
      : disabled ? "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
      : "border-slate-200 focus:ring-orange-500 focus:border-orange-500"
    }`;
    // Studio style presets → CSS (ปรับขนาด/หนา/เอียง/สี/ฟอนต์/จัดชิด/ไฮไลต์ จาก ui_style)
    const us = (f.uiStyle ?? {}) as Record<string, unknown>;
    const SZ: Record<string, string> = { sm: "12px", base: "14px", lg: "16px", xl: "20px" };
    const FF: Record<string, string> = { serif: "Georgia, 'Times New Roman', serif", mono: "ui-monospace, 'Courier New', monospace" };
    const baseStyle: React.CSSProperties = {
      fontWeight: us.bold ? 700 : undefined,
      fontStyle: us.italic ? "italic" : undefined,
      textDecoration: us.underline ? "underline" : undefined,
      color: typeof us.color === "string" && us.color ? us.color : undefined,
      fontFamily: FF[String(us.font ?? "")] || undefined,
      textAlign: (["left", "center", "right"].includes(String(us.align)) ? (us.align as "left" | "center" | "right") : undefined),
    };
    const tStyle: React.CSSProperties = { ...baseStyle, fontSize: SZ[String(us.value_size ?? us.size ?? "")] || undefined };   // ค่า
    const labelStyle: React.CSSProperties = { ...baseStyle, fontSize: SZ[String(us.label_size ?? us.size ?? "")] || undefined };  // หัวข้อ
    const highlight = !!us.highlight;
    const hlColor = (us.highlightColor as string) || "#fef08a";
    if (f.renderForm) {
      return (
        <div key={f.key} data-field-key={f.key} style={{ gridColumn: `span ${gw12(f, maxSpan)}` }}>
          {f.renderForm({
            value: v,
            onChange: (val) => updateForm({ [f.key]: val }),
            recordId: editingId,
            disabled,
            mode: drawerMode,
            form,
          })}
          {hasErr && (
            <div className="text-[11px] text-red-600 mt-1 space-y-0.5 flex flex-col">
              {errs.map((m, i) => <span key={i} className="flex items-center gap-1">⚠ <span>{m}</span></span>)}
            </div>
          )}
        </div>
      );
    }
    // ฟิลด์ที่มี control หลายตัว (m2m/o2m) ห้ามครอบด้วย <label> — เพราะคลิกที่ชื่อ label เบราว์เซอร์จะไปกด control ตัวแรก (แท็กอันแรกหลุด)
    // ของกลาง: ฟิลด์ข้อความที่ให้ "เลือกจากทะเบียนกลาง" แทนพิมพ์เอง (ทะเบียนฟิลด์ options.picker)
    // ตอนนี้รองรับ "bank" — เพิ่มชนิดอื่นได้ที่นี่ที่เดียว แล้วทุกโมดูลใช้ได้ทันที
    const pickerKind = f.type === "text" ? String((f.optionsRaw as { picker?: unknown } | undefined)?.picker ?? "") : "";
    // options.picker_free_text = true → ตัวเลือกธนาคารยอมให้ใช้ชื่อที่พิมพ์ได้เลย (เจ้าหนี้ที่ไม่ใช่ธนาคาร)
    const pickerFreeText = (f.optionsRaw as { picker_free_text?: unknown } | undefined)?.picker_free_text === true;
    // ช่องที่มี control ซ้อน (dropdown) ห้ามครอบด้วย <label> — คลิกในรายการจะไปโดน control ตัวแรก
    const FieldWrap: "label" | "div" = (f.type === "many2many" || f.type === "one2many" || pickerKind) ? "div" : "label";
    return (
      <FieldWrap key={f.key} data-field-key={f.key} style={{ gridColumn: `span ${gw12(f, maxSpan)}`, ...(highlight ? { background: hlColor, borderColor: hlColor } : {}) }} className={`block ${highlight ? "border rounded-lg p-2" : ""}`}>
        {!bare && <span className="text-xs font-medium text-slate-600" style={labelStyle}>
          {f.label}
          {tplRequired(f) && <span className="text-red-500 ml-0.5">*</span>}
          {f.readonly && f.type !== "one2many" && f.type !== "many2many" && <span className="ml-1 text-[10px] text-slate-400">(read-only)</span>}
          {fieldHelpTip(f) && <InfoTip tip={fieldHelpTip(f)!} />}
          {f.labelAddon}
        </span>}
        {!bare && f.helpText && <div className="text-[11px] text-slate-400 mt-0.5">{f.helpText}</div>}
        {f.type === "computed" ? (
          <div className="min-h-9 mt-0.5 flex items-start gap-2 px-3 py-1.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-md">
            <span className={`flex-1 ${f.textCompute ? "whitespace-pre-wrap break-words" : "tabular-nums"}`}>
              {f.textCompute ? (computedTextValue(f.textCompute, form, f.textComputeCfg) ?? "—") : formatComputed(computeField(f.formula, form), f.computeFormat, f.computeDecimals)}
            </span>
            <span className="text-[10px] text-slate-400 shrink-0 mt-0.5">{tr("∑ คำนวณอัตโนมัติ", "∑ Auto-calculated")}</span>
          </div>
        ) : f.type === "image" ? (
          <ImageInput
            value={(v as string) || null}
            onChange={(val) => updateForm({ [f.key]: val })}
            folder={config.apiPath}
            required={f.required}
            disabled={disabled}
            hasError={hasErr}
          />
        ) : f.type === "relation" && f.relationConfig ? (
          <div className="mt-0.5">
            <RelationPicker
              value={(v as string) || null}
              onChange={(val, opt) => { updateForm({ [f.key]: val }); if (opt?.label) pickedLabelsRef.current[f.key] = opt.label; }}
              config={f.relationConfig}
              placeholder={f.placeholder ?? tr(`— เลือก ${f.label} —`, `— select ${f.label} —`)}
              required={f.required}
              disabled={disabled}
              hasError={hasErr}
              siblingValues={form}
            />
          </div>
        ) : f.type === "many2many" ? (
          <div className="mt-0.5">
            <RelationMany2Many config={(f.relationConfig ?? {}) as Record<string, string>} recordId={editingId} editable={!disabled}
              value={Array.isArray(form[f.key]) ? (form[f.key] as string[]) : undefined}
              onChange={(ids) => updateForm({ [f.key]: ids })} siblingValues={form} />
          </div>
        ) : f.type === "one2many" ? (
          <div className="mt-0.5">
            {((f.relationConfig ?? {}) as Record<string, unknown>).list_display_mode === "master_detail" ? (
              <MasterDetailRelation config={(f.relationConfig ?? {}) as Record<string, string>} recordId={editingId} configurable={canEdit} parentValues={form} />
            ) : (
              <RelationOne2Many config={(f.relationConfig ?? {}) as Record<string, string>} recordId={editingId} fieldId={f.fieldId} configurable={canEdit} parentCode={detailCode} parentValues={form} />
            )}
          </div>
        ) : f.type === "select" ? (
          <select value={(v as string) || ""} disabled={disabled}
            onChange={e => updateForm({ [f.key]: e.target.value })}
            style={tStyle}
            className={`${common} bg-white`}>
            <option value="">{tr("— เลือก —", "— select —")}</option>
            {f.options?.map(opt => <option key={opt} value={opt}>{f.optionLabels?.[opt] || opt}</option>)}
            {/* ค่าที่อยู่ในฟอร์มแต่ไม่มีในตัวเลือก (ค่าเก่า / ค่าตั้งต้นที่ส่งมา) — โชว์ตามจริง ไม่ให้จอขึ้น "เลือก" ทั้งที่มีค่า */}
            {!!v && !(f.options ?? []).includes(String(v)) && <option value={String(v)}>{f.optionLabels?.[String(v)] || String(v)}</option>}
          </select>
        ) : f.type === "textarea" ? (
          <textarea value={(v as string) || ""} disabled={disabled}
            onChange={e => updateForm({ [f.key]: e.target.value })}
            rows={Number((f.uiStyle ?? {}).rows) || 3} placeholder={f.placeholder} style={tStyle}
            className={`w-full mt-0.5 px-3 py-2 text-sm border rounded-md focus:outline-none focus:ring-1 ${
              hasErr ? "border-red-300 focus:ring-red-500"
              : disabled ? "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
              : "border-slate-200 focus:ring-orange-500 focus:border-orange-500"
            }`} />
        ) : f.type === "boolean" ? (
          <div className="h-9 mt-0.5 flex items-center">
            <input type="checkbox" disabled={disabled} checked={!!v}
              onChange={e => updateForm({ [f.key]: e.target.checked })}
              className="rounded border-slate-300" />
            <span className="ml-2 text-xs text-slate-500">{v ? tr("เปิด", "On") : tr("ปิด", "Off")}</span>
          </div>
        ) : f.type === "date" ? (
          <DateInput
            value={(v as string | null | undefined) ?? ""}
            onChange={(iso) => updateForm({ [f.key]: iso })}
            disabled={disabled}
          />
        ) : f.type === "number" && (f.currencyCode || f.currencyField) ? (
          /* ฟิลด์เงิน: โชว์ลูกน้ำคั่นหลักพันขณะพิมพ์ (ของกลาง MoneyInput) + ป้ายสกุลกำกับท้ายช่อง */
          <div className="relative">
            <MoneyInput
              disabled={disabled}
              value={(v as string | number | undefined) ?? ""}
              onChange={(raw) => updateForm({ [f.key]: raw })}
              placeholder={f.placeholder}
              style={tStyle}
              className={`${common} pr-14 tabular-nums`}
            />
            <span className="absolute right-3 bottom-2 text-[11px] font-medium text-slate-400 pointer-events-none">
              {currencyLabel(f.currencyCode ?? (f.currencyField ? form[f.currencyField] : undefined))}
            </span>
          </div>
        ) : pickerKind === "bank" ? (
          /* ช่องข้อความที่ตั้ง options.picker = "bank" ในทะเบียนฟิลด์
             → ใช้ตัวเลือกธนาคารกลาง (ค้นหาได้ + เพิ่มธนาคารใหม่ได้) แทนการพิมพ์เอง
             กันชื่อธนาคารสะกดไม่ตรงกันจนจับคู่ข้ามโมดูลไม่ได้ */
          <div className="mt-0.5">
            <BankPicker
              value={(v as string) || ""}
              onChange={(name) => updateForm({ [f.key]: name })}
              disabled={disabled}
              allowFreeText={pickerFreeText}
              placeholder={f.placeholder ?? (pickerFreeText ? tr("เลือกธนาคาร หรือพิมพ์ชื่อผู้ให้กู้", "Pick a bank or type a lender name") : tr("เลือกธนาคาร / พิมพ์ค้นหา", "Pick a bank / type to search"))}
            />
          </div>
        ) : (
          <input
            type={f.type === "number" ? "number" : "text"}
            disabled={disabled}
            value={(v as string | number | undefined) ?? ""}
            onChange={e => updateForm({ [f.key]: e.target.value })}
            placeholder={f.placeholder}
            style={tStyle}
            className={common}
          />
        )}
        {/* บรรทัดข้อความสดใต้ช่อง (ของกลาง config.fieldHints) เช่น "เบิกได้อีก ฿1,200,000" */}
        {config.fieldHints?.[f.key]?.({ value: v, form, recordId: editingId, mode: drawerMode })}
        {/* 🔤 รหัสสินค้า: เช็กซ้ำสด (ไม่สนตัวพิมพ์) + เตือนพิมพ์เล็ก/ช่องว่าง (ของกลาง lib/code-rules) */}
        {f.key === "code" && codeRuleOn && drawerMode === "edit" && (
          <CodeCheckMessages check={codeCheck} onFix={(nv) => updateForm({ code: nv })}
            onViewDup={(id) => setPeek({ moduleKey: config.moduleKey!, id })} />
        )}
        {hasErr && (
          <div className="text-[11px] text-red-600 mt-1 space-y-0.5 flex flex-col">
            {errs.map((m, i) => <span key={i} className="flex items-center gap-1">⚠ <span>{m}</span></span>)}
          </div>
        )}
        {f.belowAddon}
      </FieldWrap>
    );
  };

  // F11: render ค่าแบบอ่านอย่างเดียว (detail view)
  // wrapper: เติมปุ่มคัดลอกค่า ถ้า field ตั้ง ui_style.copyable
  // ดับเบิลคลิกที่ค่าในหน้ารายละเอียด → เปิดแก้ตรงนั้นเลย (ไม่ต้องกดปุ่มแก้ไข/ไม่ต้องตั้งค่า field ก่อน)
  const QUICK_TYPES = new Set(["text", "number", "boolean", "select", "textarea"]);
  const canQuickEdit = (f: FieldDef) =>
    drawerMode === "view" && !!editingId && canEdit && !f.readonly && !f.hideInForm
    && (QUICK_TYPES.has(f.type) || (f.type === "relation" && !!f.relationConfig));

  const renderDetailValue = (f: FieldDef): React.ReactNode => {
    const node = renderDetailValueInner(f);
    const copyable = !!(f.uiStyle as Record<string, unknown> | undefined)?.copyable;
    // ยังไม่ได้เปิดแก้ + แก้ได้ → ห่อ double-click (คลุมทุกชนิดที่รองรับ)
    const wrapDbl = (n: React.ReactNode) =>
      canQuickEdit(f) && !f.inlineEditable && dblEditKey !== f.key
        ? <span onDoubleClick={() => setDblEditKey(f.key)} title={tr("ดับเบิลคลิกเพื่อแก้ไข", "Double-click to edit")} className="block cursor-text rounded -mx-1 px-1 hover:bg-blue-50/50">{n}</span>
        : n;
    if (!copyable) return wrapDbl(node);
    // ค่าที่จะคัดลอก: computed → ค่าที่คำนวณได้ (ที่แสดงจริง), อื่น ๆ → ค่าที่เก็บ
    let copyText = "";
    if (f.type === "computed") {
      copyText = f.textCompute
        ? (computedTextValue(f.textCompute, form, f.textComputeCfg) ?? "")
        : formatComputed(computeField(f.formula, form), f.computeFormat, f.computeDecimals);
    } else {
      copyText = form[f.key] != null ? String(form[f.key]) : "";
    }
    if (!copyText || copyText === "—") return wrapDbl(node);
    return <span className="inline-flex items-start gap-1">{wrapDbl(node)}<CopyValueBtn text={copyText} /></span>;
  };

  const renderDetailValueInner = (f: FieldDef): React.ReactNode => {
    const v = form[f.key];
    const vs = fieldStyleCss(f.uiStyle);   // สไตล์จาก Studio (ใช้กับค่าในหน้า detail)
    if (f.renderDetail) {
      return f.renderDetail({
        value: v,
        recordId: editingId,
        editable: !!(drawerMode === "view" && editingId && canEdit && !f.readonly),
        form,
        onSaved: (nv) => {
          setForm((p) => ({ ...p, [f.key]: nv }));
          baseSnapRef.current = { ...baseSnapRef.current, [f.key]: nv };
        },
      });
    }
    // Quick edit: field ที่ตั้ง inline ไว้ (กดครั้งเดียวแก้ได้) หรือ field ที่เพิ่งดับเบิลคลิก
    if (canQuickEdit(f) && (f.inlineEditable || dblEditKey === f.key)) {
      return <QuickEditCell key={dblEditKey === f.key ? "dbl" : "inline"} field={f} value={v} siblingValues={form}
        autoOpen={dblEditKey === f.key}
        onDone={() => { if (dblEditKey === f.key) setDblEditKey(null); }}
        onSave={(val) => quickSave(f.key, val)} />;
    }
    if (f.type === "computed") {
      if (f.textCompute) return <div className="text-sm text-slate-800 whitespace-pre-wrap break-words" style={vs}>{computedTextValue(f.textCompute, form, f.textComputeCfg) ?? "—"}</div>;
      const n = computeField(f.formula, form);
      return <span className="text-sm tabular-nums font-medium text-slate-800" style={vs}>{formatComputed(n, f.computeFormat, f.computeDecimals)}</span>;
    }
    if (f.type === "image") {
      return <ImageCell r2Key={(v as string) || null} size={160} />;
    }
    // textarea/หลายบรรทัด → คงการขึ้นบรรทัด (\n) ในหน้า detail
    if (f.type === "textarea") {
      if (v == null || v === "") return <span className="text-slate-300">—</span>;
      return <div className="text-sm text-slate-700 whitespace-pre-wrap break-words" style={vs}>{String(v)}</div>;
    }
    if (f.type === "many2many") {
      // inline edit: เปิดแก้แท็กได้เลยในหน้า detail → ค่าเข้า form แล้วมีปุ่ม 💾 บันทึก ที่แถบล่าง (saveInlineM2m)
      //   (เดิมเขียนว่า "บันทึกทันที" แต่จริง ๆ ไม่ได้บันทึก — ปิด drawer แล้วแท็กที่แก้หาย · แก้ 2026-10-18)
      const inlineM2M = drawerMode === "view" && !!editingId && canEdit && !!f.inlineEditable && !f.readonly;
      return <RelationMany2Many config={(f.relationConfig ?? {}) as Record<string, string>} recordId={editingId} editable={inlineM2M}
        value={Array.isArray(form[f.key]) ? (form[f.key] as string[]) : undefined}
        onChange={(ids) => updateForm({ [f.key]: ids })} />;
    }
    if (f.type === "one2many") {
      return ((f.relationConfig ?? {}) as Record<string, unknown>).list_display_mode === "master_detail"
        ? <MasterDetailRelation config={(f.relationConfig ?? {}) as Record<string, string>} recordId={editingId} configurable={canEdit} parentValues={form} />
        : <RelationOne2Many config={(f.relationConfig ?? {}) as Record<string, string>} recordId={editingId} fieldId={f.fieldId} configurable={canEdit} parentCode={detailCode} parentValues={form} />;
    }
    if (f.type === "boolean") {
      return v
        ? <span className="inline-flex items-center gap-1 text-sm text-emerald-600"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{tr("เปิด", "On")}</span>
        : <span className="inline-flex items-center gap-1 text-sm text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" />{tr("ปิด", "Close")}</span>;
    }
    if (f.cellRender && f.type !== "relation") {
      if (v == null || v === "") return <span className="text-slate-300 text-sm">—</span>;
      return <span className="inline-flex items-center min-h-6" style={vs}>{f.cellRender(v, form)}</span>;
    }
    if (f.type === "relation") {
      const base = f.key.endsWith("_id") ? f.key.slice(0, -3) : f.key;
      const label = form[`${base}_label`] ?? form[`${base}_name`];
      const content: React.ReactNode = f.cellRender ? f.cellRender(v, form)
        : label ? <span className="text-sm text-slate-800" style={vs}>{String(label)}</span>
        : v ? <RelationLabelValue id={String(v)} config={f.relationConfig as RelationConfig | undefined} style={vs} />
        : <span className="text-slate-300">—</span>;
      const tgt = (f.relationConfig as RelationConfig | undefined)?.target_module_key
        ?? (f.relationConfig as RelationConfig | undefined)?.target_table;
      // กดเพื่อเด้ง popup ดูรายละเอียด record ที่เชื่อม (เช่น กด Parent SKU)
      if (v && tgt) {
        return (
          <button type="button" onClick={() => setPeek({ moduleKey: String(tgt), id: String(v) })}
            className="text-left inline-flex items-center gap-1 text-blue-600 hover:underline">
            {content}<span className="text-[10px] opacity-60">🔗</span>
          </button>
        );
      }
      return content;
    }
    if (v == null || v === "") return <span className="text-slate-300 text-sm">—</span>;
    if (f.type === "date") {
      return <span className="text-sm tabular-nums text-slate-800" style={vs}>{formatDate(v)}</span>;
    }
    if (f.type === "number") {
      const n = Number(v);
      return <span className="text-sm tabular-nums text-slate-800" style={vs}>{isNaN(n) ? String(v) : n.toLocaleString("th-TH")}</span>;
    }
    // jsonb/array (เช่น attribute_values) → แปลงให้อ่านได้ (กัน [object Object])
    if (Array.isArray(v)) return v.length
      ? <span className="text-sm text-slate-800" style={vs}>{v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ")}</span>
      : <span className="text-slate-300 text-sm">—</span>;
    if (typeof v === "object") {
      const ents = Object.entries(v as Record<string, unknown>).filter(([, vv]) => vv != null && vv !== "");
      return ents.length
        ? <span className="text-xs text-slate-600" style={vs}>{ents.map(([k, vv]) => `${k}: ${typeof vv === "object" ? JSON.stringify(vv) : String(vv)}`).join(" · ")}</span>
        : <span className="text-slate-300 text-sm">—</span>;
    }
    // ค่าที่เป็นลิงก์ (http/https) → กดเปิดหน้านั้นได้เลยในหน้ารายละเอียด (ของกลาง — ใช้กับทุกโมดูล เช่น "ลิงก์ซื้อ" ของสินค้า)
    if (typeof v === "string" && /^https?:\/\//i.test(v.trim())) {
      return (
        <a href={v.trim()} target="_blank" rel="noopener noreferrer" style={vs}
          className="text-sm text-blue-600 hover:underline inline-flex items-start gap-1">
          <span className="break-all">{String(v)}</span><span className="text-[10px] opacity-60 shrink-0">↗</span>
        </a>
      );
    }
    return <span className="text-sm text-slate-800 whitespace-pre-wrap break-words" style={vs}>{String(v)}</span>;
  };

  // F11: header ของ detail view
  // ของกลาง: ป้ายชื่อแถว/เรื่อง — ฟิลด์ปัก 🎯 ก่อน → ชื่อ → ชื่อจริง+สกุล → รหัส (ไม่โชว์ UUID)
  const pickRowLabel = (rec: Record<string, unknown>): string => {
    const val = (k?: string | null) => { if (!k) return ""; const v = rec[k]; return v != null && v !== "" ? String(v) : ""; };
    const first = (...ks: (string | null | undefined)[]) => { for (const k of ks) { const s = val(k); if (s) return s; } return ""; };
    const byPrimary = val(primaryField); if (byPrimary) return byPrimary;
    const name = first("name_th", "name", "full_name", "sku_name"); if (name) return name;
    const fn = first("first_name", "first_name_th"), ln = first("last_name", "last_name_th");
    if (fn || ln) return `${fn} ${ln}`.trim();
    return first(config.uniqueKey, "code", "employee_code", "sku");   // "" = ไม่มีชื่อ/รหัส (ผู้เรียกเติม fallback เอง)
  };
  const detailTitle = (pickRowLabel(form) || config.title) as string;
  const detailCode  = (form["code"] ?? form["sku"] ?? "") as string;
  // หัว drawer ที่โมดูลกำหนดเอง (ชื่อรายการ + รหัส · ประเภท + ป้าย) — ไม่กำหนด = หัวเดิม
  const customHead  = editingId && config.drawerHeader ? config.drawerHeader({ ...form, id: editingId } as Record<string, unknown>) : null;
  const coverKey    = (form["cover_image_r2_key"] as string) || null;
  // หัว detail แบบ compact (บรรทัดเดียว: code + สถานะ) — ไม่เอา hero box ใหญ่
  const renderDetailHero = (_visibleFields: FieldDef[]) => (
    <div className="flex items-center gap-3">
      {detailCode && <code className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{detailCode}</code>}
      {form[activeField]
        ? <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{tr("เปิดอยู่", "On")}</span>
        : <span className="inline-flex items-center gap-1 text-xs text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" />{tr("ปิดอยู่", "Off")}</span>}
    </div>
  );

  // F14: early return AFTER all hooks — กัน React error #310
  // ข้อ 3: ถ้าอยู่ใต้ layout ร่วม (มี shell แล้ว) → ไม่เรนเดอร์ shell ซ้อน (sidebar นิ่ง ไม่เด้ง)
  // ⚠ ต้องใช้ component ที่ "identity คงที่" (ShellPassthrough ระดับโมดูล) ไม่ใช่ arrow inline
  //   ไม่งั้น React เห็น type ใหม่ทุก render → remount ทั้ง subtree (ตาราง reload + search หาย)
  const insideShell = useShellPresent();
  const Wrap = (insideShell || embedded) ? ShellPassthrough : PlaygroundShell;   // embedded = drawer-only ไม่ครอบ shell

  // embedded (drawer-only): ข้ามด่านสิทธิ์ระดับจอ — ปล่อยให้ "ด่าน API" (guardApi) เป็นตัวคุมจริง
  // (ผู้ใช้กดมาจาก context ที่ดูได้อยู่แล้ว · เปิดได้ทุกโมดูลโดยไม่ต้องตั้ง permission รายโมดูล)
  if (!canView && !embedded) return <Wrap><AccessDenied /></Wrap>;

  // 🧩 แท็บ 360 ถูกวางในแถบแท็บของหน้าดูแล้วหรือยัง (ตั้งระหว่าง render ส่วนเนื้อหา → ก้อนสำรองท้ายหน้าเช็กค่านี้ · JSX ประเมินตามลำดับ)
  let related360InTab = false;

  return (
    <TabPrefScope.Provider value={config.moduleKey ?? config.tableId ?? null}>
    <Wrap>
      {!embedded && (
      <div className="w-full px-3 py-3 sm:px-6 sm:py-6" style={{ "--dt-sticky-top": `${headerH}px` } as React.CSSProperties}>
        {/* 📱 มือถือ: หัวเตี้ย (ชื่อเล็กลง ซ่อนคำอธิบาย) · ปุ่มงานโต๊ะทำงาน (ปรับแต่ง/นำเข้า/เพิ่มหลายรายการ) ซ่อน — ปุ่มไม่ล้นจอ */}
        <div ref={headerRef} className="sticky top-0 z-40 bg-white pb-2 mb-2 sm:pb-3 sm:mb-3 border-b border-slate-100 flex items-start justify-between gap-2 sm:gap-4 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-semibold text-slate-800">
              {config.icon && <span className="mr-2"><Icon value={config.icon} /></span>}{config.title}
            </h1>
            {config.description && <p className="hidden sm:block text-sm text-slate-500 mt-0.5">{config.description}</p>}
          </div>
          <div className="flex items-center gap-2 flex-wrap min-w-0 sm:flex-shrink-0">
            {config.headerActions?.()}
            {config.scanOpen && (
              <button onClick={() => { setScanMiss(null); setScanModal(true); }}
                title={tr("สแกนบาร์โค้ด / QR หรือพิมพ์รหัส แล้วเปิดรายการนั้นเลย", "Scan a barcode / QR or type a code to open that record")}
                className="h-9 px-3 text-sm font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap">
                <Icon name="camera" size={16} />{tr("สแกน", "Scan")}
              </button>
            )}
            {/* 📝 ทั้งระบบเหลือกี่ตัวที่ยังไม่ครบแต่ละโหมด + กรองตาราง + รายงาน/พิมพ์ (โมดูลที่มีโหมดลงรายละเอียด) */}
            {config.moduleKey && allEntryModes.some((m) => modeVisibleTo(m, user?.role)) && (
              <EntryModeStatusButton moduleKey={config.moduleKey} activeFilter={modeFilter} onFilter={applyModeFilter} />
            )}
            {/* เมนู "ปรับแต่ง" — ยุบปุ่ม admin (ออกแบบหน้า / Layout / เพิ่ม Field) ให้สะอาด */}
            {config.moduleKey && canEdit && !isPhone && (
              <div className="relative">
                <button onClick={() => setToolsOpen((o) => !o)}
                  className="h-9 px-3 text-sm font-medium border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap">
                  ⚙ {tr("ปรับแต่ง", "Tools")} <span className="text-slate-400">▾</span>
                </button>
                {toolsOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setToolsOpen(false)} />
                    <div className="absolute right-0 z-40 mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1">
                      {/* ประตูหลัก: ออกแบบหน้า (ตาราง+ฟอร์ม+ฟิลด์ มี preview) */}
                      <button onClick={() => { setToolsOpen(false); setStudioOpen(true); }} className="w-full text-left px-3 py-2.5 hover:bg-orange-50 border-b border-slate-100">
                        <div className="text-sm font-semibold text-orange-600 inline-flex items-center gap-2">{tr("🎨 ออกแบบหน้า", "🎨 Page designer")}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{tr("จัดตาราง · ฟอร์ม · ฟิลด์ ที่เดียว — เห็น preview สด", "Table · form · fields in one place — live preview")}</div>
                      </button>
                      <button onClick={() => { setToolsOpen(false); setFieldCreatorOpen(true); }} className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2">{tr("＋ เพิ่ม Field ใหม่ ", "＋ Add new field ")}<span className="text-[11px] text-slate-400">{tr("(ทางลัด)", "(shortcut)")}</span></button>
                      {familyM2mFields.length > 0 && (
                        <a href="/admin/family-template" onClick={() => setToolsOpen(false)} className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 border-t border-slate-100">{tr("🧩 เทมเพลตประเภทสินค้า", "🧩 Product type template")}</a>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            {config.moduleKey && canCreate && registryFields && registryFields.length > 0 && !isPhone && (
              <button onClick={() => setImportOpen(true)}
                title={tr("นำเข้าข้อมูลจาก CSV / Excel", "Import from CSV / Excel")}
                className="h-9 px-3 text-sm font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap">
                📥 {tr("นำเข้า", "Import")}
              </button>
            )}
            {/* เพิ่มหลายรายการรวดเดียว (ของกลาง) — ปิดต่อโมดูลได้ด้วย config.inlineCreate = false */}
            {config.moduleKey && canCreate && config.inlineCreate !== false && registryFields && registryFields.length > 0 && !isPhone && (
              <button onClick={() => setInlineCreateOpen(true)}
                title={tr("กรอกหลายแถวรวดเดียว / วางจาก Excel", "Fill many rows at once / paste from Excel")}
                className="h-9 px-3 text-sm font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap">
                ➕ {tr("เพิ่มหลายรายการ", "Add many")}
              </button>
            )}
            {canCreate && (
              <button onClick={() => config.customCreate ? setCustomCreateOpen(true) : openCreate()}
                className="h-9 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap">
                {config.customCreate?.label ?? `＋ ${tr("เพิ่ม", "Add")}${config.title}`}
              </button>
            )}
          </div>
        </div>

        {/* UI สร้างเอง (เช่น SKU Wizard) — แทนฟอร์มมาตรฐาน */}
        {config.customCreate?.render({
          open: customCreateOpen,
          onClose: () => setCustomCreateOpen(false),
          onCreated: () => { setCustomCreateOpen(false); void refreshData(); },
        })}

        {/* นำเข้าข้อมูล (ของกลาง) — schema สร้างจากทะเบียน field, commit ผ่าน endpoint กลาง */}
        {importOpen && config.moduleKey && registryFields && (
          <div className="fixed inset-0 z-[150] bg-black/40 flex items-center justify-center p-4" onClick={() => setImportOpen(false)}>
            <div className="w-full max-w-3xl max-h-[92vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
              <ImportWizard
                schema={buildImportSchemaFromRegistry(config.moduleKey, config.title, registryFields as Parameters<typeof buildImportSchemaFromRegistry>[2])}
                commitUrl={`${apiBase}${config.apiPath}/import`}
                actor={user?.name}
                onClose={() => setImportOpen(false)}
                onDone={() => { void refreshData(); }}
              />
            </div>
          </div>
        )}

        {/* เพิ่มหลายรายการแบบ inline (ของกลาง) — กรอกหลายแถว/วางจาก Excel แล้วส่งผ่าน endpoint นำเข้าเดียวกัน */}
        {inlineCreateOpen && (
          <InlineCreatePanel
            open={inlineCreateOpen}
            onClose={() => setInlineCreateOpen(false)}
            onSaved={() => { void refreshData(); }}
            fields={effectiveFields}
            apiBase={apiBase}
            apiPath={config.apiPath}
            title={config.title}
            rowCheck={config.inlineRowCheck}
          />
        )}

        {error && (
          <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center gap-2">
            <span className="flex-1">⚠ {/(not valid JSON|Unexpected token|Failed to fetch|<!DOCTYPE)/i.test(error)
              ? tr("โหลดข้อมูลไม่สำเร็จ (เซิร์ฟเวอร์อาจทำงานหนักชั่วคราว) — กดลองใหม่",
                   "Couldn't load the data (the server may be busy) — press retry")
              : error}</span>
            <button onClick={() => { setError(null); void refreshData(); }} className="flex-shrink-0 h-7 px-3 text-xs font-medium border border-red-300 rounded bg-white hover:bg-red-100">{tr("🔄 ลองใหม่", "🔄 Retry")}</button>
          </div>
        )}

        {showStatusCards && statusField && !loading && (
          <StatusCards
            options={statusField.options ?? []}
            counts={statusCounts}
            total={rows.length}
            active={statusFilter}
            onPick={setStatusFilter}
            moduleKey={config.moduleKey}
          />
        )}

        {modeFilter && (
          <div className="mb-2 flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
            📝 {tr("กำลังแสดงเฉพาะรายการที่ยังลงไม่ครบโหมด", "Showing only records still incomplete for mode")}: <b>{allEntryModes.find((m) => m.key === modeFilter)?.label ?? modeFilter}</b>
            <span className="text-xs text-blue-600">{tr("· กดเปิดรายการแล้วเข้าโหมดให้เลย · ลงครบแล้วจะหลุดจากรายการเอง", "· opening a record enters the mode · completed ones drop off")}</span>
            <button onClick={() => applyModeFilter(null)} className="ml-auto text-xs font-medium px-2 py-1 rounded bg-white border border-blue-300 hover:bg-blue-100">{tr("✕ ดูทั้งหมด", "✕ Show all")}</button>
          </div>
        )}

        {Object.keys(urlFilter).length > 0 && (
          <div className="mb-2 flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
            🔎 {tr("กำลังแสดงเฉพาะรายการที่กรองจากลิงก์ที่เปิดมา", "Showing only items filtered by the link you opened")}
            <button onClick={clearUrlFilter} className="ml-auto text-xs font-medium px-2 py-1 rounded bg-white border border-amber-300 hover:bg-amber-100">{tr("✕ ล้างตัวกรอง (ดูทั้งหมด)", "✕ Clear filters (show all)")}</button>
          </div>
        )}

        <StatusModuleContext.Provider value={config.moduleKey}>
        <DataTable
          tableId={config.tableId}
          data={displayRows}
          columns={columns}
          loading={loading || registryLoading}
          searchableKeys={effectiveSearchKeys as (keyof Row)[]}
          searchPlaceholder={tr(`ค้นหา ${config.title}...`, `Search ${config.title}...`)}
          views={views}
          rowActions={rowActions}
          bulkActions={bulkActions}
          selectable
          bulkEditFields={bulkEditFields.length > 0 ? bulkEditFields : undefined}
          onBulkEdit={bulkEditFields.length > 0 ? onBulkEdit : undefined}
          onBulkEditAllMatching={config.serverMode && bulkEditFields.length > 0 ? onBulkEditAllMatching : undefined}
          inlineEditFields={inlineEditFields.length > 0 ? inlineEditFields : undefined}
          onInlineEdit={inlineEditFields.length > 0 ? onInlineEdit : undefined}
          exportFilename={config.apiPath}
          exportEntityType={config.exportEntityType}
          canCheck={(p) => can(p as Parameters<typeof can>[0])}
          pageSize={config.serverMode ? 50 : 20}
          onRowClick={config.recordHref
            ? (r: Row) => { const href = config.recordHref?.(r); if (href) window.location.href = href; }
            : openEdit}
          onVisibleRowsChange={onVisibleRowsChange}
          serverFetch={config.serverMode ? serverFetch : undefined}
          serverRefreshKey={config.serverMode ? serverRefresh : undefined}
          enableCards={true}
          cardConfig={{
            image:    "cover_image_r2_key",
            primary:  primaryField ?? effectiveSearchKeys[0] ?? "name_th",
            subtitle: "code",
            ...config.cardConfig,
          }}
          // ของกลาง: ป้ายระบุแถวใน bulk edit ใช้ฟิลด์ปัก 🎯 → ชื่อ → รหัส (ไม่โชว์ UUID)
          bulkRowLabel={(r) => { const rec = r as Record<string, unknown>; return pickRowLabel(rec) || String(rec.id ?? ""); }}
          filterFieldOptions={config.moduleKey ? filterFieldOptions : undefined}
          onSetFilterable={config.moduleKey && canEdit ? handleSetFilterable : undefined}
          fetchFilterOptions={fetchFilterOptions}
        />
        </StatusModuleContext.Provider>

      </div>
      )}

      {/* 📷 สแกนเปิดระเบียน (config.scanOpen) — ช่องรับรหัสของกลาง ScanInput */}
      {config.scanOpen && (
        <ERPModal open={scanModal} onClose={() => setScanModal(false)} size="sm" title={tr(`สแกนเปิด ${config.title}`, `Scan to open ${config.title}`)}>
          <div className="space-y-3">
            <ScanInput paused={!scanModal || scanBusy} onScan={(c) => void onScanned(c)} />
            {scanBusy && <div className="text-sm text-slate-500">{tr("กำลังค้นหา…", "Searching…")}</div>}
            {scanMiss && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <div>{scanMiss.msg}</div>
                {scanMiss.href && (
                  <a href={scanMiss.href} className="mt-1 inline-flex items-center gap-1 font-medium text-blue-700 hover:underline">
                    {tr("เปิดหน้าของรายการนี้", "Open this item's page")}{scanMiss.title ? ` — ${scanMiss.title}` : ""} ↗
                  </a>
                )}
              </div>
            )}
          </div>
        </ERPModal>
      )}

      {/* F11: Drawer (slide จากขวา) — สลับ view/edit */}
      <Drawer
        open={modalOpen}
        onClose={discard}
        size="lg"
        hasUnsavedChanges={(drawerMode === "edit" && dirty) || footerSave.anyDirty}
        headerActions={config.moduleKey && canEdit && drawerMode === "view" && !isPhone ? () => (
          <button type="button" onClick={() => setStudioOpen(true)}
            title={tr("ออกแบบฟิลด์/ฟอร์มของโมดูลนี้ (เพิ่ม/แก้/ซ่อนฟิลด์ · แอดมิน)", "Design this module's fields/form (add/edit/hide · admin)")}
            className="h-8 px-2.5 text-xs font-medium rounded-md border border-orange-200 text-orange-600 hover:bg-orange-50 inline-flex items-center gap-1 whitespace-nowrap"><Icon name="palette" size={14} />{tr("ออกแบบฟิลด์", "Field designer")}</button>
        ) : undefined}
        title={
          drawerMode === "view"
            ? (editingId ? (customHead?.title || (isPhone && detailCode ? `${config.title} · ${detailCode}` : `${config.title}`)) : tr(`เพิ่ม ${config.title}`, `Add ${config.title}`))
            : (editingId ? tr(`แก้ไข ${config.title}`, `Edit ${config.title}`) : tr(`เพิ่ม ${config.title}ใหม่`, `Add new ${config.title}`))
        }
        subtitle={drawerMode === "view" && editingId ? customHead?.subtitle : undefined}
        badges={drawerMode === "view" && editingId ? customHead?.badges : undefined}
        expandWidths={config.drawerExpandWidths}
        footer={
          drawerMode === "view" ? (
            <>
              {/* แถบล่างกลาง (สเปกการเงิน 0.1) — ◀ ก่อนหน้า / ถัดไป ▶ · ปุ่มของโมดูล · ทำสำเนา · ลบ · ปิด · แก้ไข (ส้ม) · มือถือรวมไว้ใน ⋯ */}
              {(() => {
                const list = navRowsRef.current;
                const idx = editingId ? list.findIndex((r) => String(r.id) === String(editingId)) : -1;
                const go = (dir: 1 | -1) => { const nxt = list[idx + dir]; if (!nxt) return; if (footerSave.anyDirty) setPendingNav(nxt); else openEdit(nxt); };
                const extras = editingId ? (config.extraRowActions ?? []).filter((a) => !a.show || a.show({ ...form, id: editingId })) : [];
                const canDel = !!editingId && canEdit && !config.hideActiveStatus;
                return (
                  <DrawerFooterBar
                    nav={editingId && idx >= 0 ? { index: idx, total: list.length, onPrev: () => go(-1), onNext: () => go(1) } : undefined}
                    moreActions={extras.map((a, i) => ({
                      key: `x${i}`, label: `${a.icon ? `${a.icon} ` : ""}${a.label}`, danger: a.variant === "danger",
                      onClick: () => { void (async () => { await a.onClick({ ...form, id: editingId }); await refreshData(); })(); },
                    }))}
                    onDuplicate={editingId && canDuplicate ? startDuplicate : undefined}
                    onDelete={canDel ? () => openDelete({ ...form, id: editingId }) : undefined}
                    onClose={() => (footerSave.anyDirty ? setConfirmDiscard(true) : setModalOpen(false))}
                    onEdit={canEdit ? switchToEdit : undefined}
                    editVariant={footerSave.has ? "secondary" : "primary"}
                  />
                );
              })()}
              {/* 💾 บันทึกของแท็บที่เปิดอยู่ (เช่น 🛍 เว็บไซต์) — ปุ่มหลักตัวขวาสุดเมื่อมี */}
              <FooterSaveButton host={footerSave} />
            </>
          ) : (
            <>
              <button
                onClick={() => { if (editingId) { setDrawerMode("view"); setDirty(false); } else tryClose(); }}
                disabled={saving}
                className={`${isPhone ? "h-11 flex-1" : "h-9"} px-4 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50`}>
                {editingId ? tr("ยกเลิก", "Cancel") : tr("ปิด", "Close")}
              </button>
              <button onClick={async () => { await footerSave.saveDirty(); await save(); }} disabled={saving || footerSave.saving}
                className={`${isPhone ? "h-11 flex-[2]" : "h-9"} px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50`}>
                {saving ? tr("กำลังบันทึก...", "Saving...") : tr("บันทึก", "Save")}
              </button>
            </>
          )
        }
      >
        {/* 💾 แท็บที่บันทึกแยกเอง (เช่น 🛍 เว็บไซต์) ฝากปุ่มบันทึกไว้ที่แถบล่าง — ของกลาง components/footer-save */}
        <FooterSaveProvider value={footerSave.register}>
        {/* 💾 แก้แท็ก/ความสัมพันธ์หลายรายการในหน้าดู (ไม่ต้องกด "แก้ไข") → ปุ่มบันทึกที่แถบล่าง · ไม่มีอะไรเปลี่ยน = ไม่มีปุ่ม */}
        <FooterSaveRegistrar slot={inlineM2mDirtyKeys.length || m2mSaving
          ? { label: inlineM2mLabel || tr("แท็ก", "Tags"), dirty: inlineM2mDirtyKeys.length > 0, saving: m2mSaving, onSave: saveInlineM2m }
          : null} />
        {/* 📝 โหมดลงรายละเอียด — ช่องที่แก้ในโหมด บันทึกด้วยปุ่มแถบล่าง */}
        <FooterSaveRegistrar slot={activeMode && drawerMode === "view" && editingId
          ? { label: tr(`โหมด ${activeMode.label}`, `${activeMode.label} mode`), dirty: modeDirtyKeys.length > 0, saving: modeSaving, onSave: saveModeChanges }
          : null} />
        {/* 🧩 section บนสุดที่โมดูลกำหนด (เช่น การ์ดยอดหนี้ + ควรตรวจ + ในหน้ากระแสเงินสด) — เฉพาะตอนดูระเบียนที่บันทึกแล้ว */}
        {drawerMode === "view" && editingId && (config.drawerTopSections?.length ?? 0) > 0 && (
          <div className="mb-4 space-y-2">
            {config.drawerTopSections!.map((s) => (
              <div key={s.key}>{s.render({ recordId: String(editingId), row: form as Record<string, unknown>, readonly: !canEdit, refresh: reloadRecord })}</div>
            ))}
          </div>
        )}
        {/* 🧩 หน้าดูเฉพาะโมดูล (เช่น 🧵 วัสดุ) — แทนแถบภาษา + แท็บฟิลด์ เฉพาะตอนดูระเบียนที่บันทึกแล้ว · key = รีเซ็ตสถานะเมื่อเลื่อนรายการ */}
        {customDetailView && drawerMode === "view" && editingId ? (
          <div key={String(editingId)}>
            {customDetailView({
              recordId: String(editingId), values: form, fields: effectiveFields, canEdit, loading: detailLoading,
              save: saveDetailPatch, edit: switchToEdit, uploadFolder: config.apiPath,
            })}
          </div>
        ) : (<>
        {/* สลับภาษา TH/EN + แปลอัตโนมัติ + ✨ ให้ AI คิดรายละเอียด — โผล่เฉพาะโมดูลที่ตั้งค่าไว้ */}
        {(() => {
          const pairFields = effectiveFields.filter((f) => langPairsOf(f).length > 0);
          // ภาษาที่มีให้เลือก = ไทย + ทุกภาษาที่มีช่องคู่ (en / ja ...) · โหมดคู่ = ไทยซ้าย + อีกภาษาขวา
          //   ⚙ ภาษาที่ปิดไว้ (shownLangs) ไม่มีปุ่ม · เหลือไทยภาษาเดียว = ซ่อนแถบปุ่มภาษา เหลือแค่ ⚙
          const langOpts = ["th", ...shownLangs];
          const langButtons = [...langOpts, ...langOpts.filter((l) => l !== "th").map((l) => `th|${l}`)];
          const transTo = effLangMode.includes("|") ? effLangMode.split("|")[1] : (effLangMode !== "th" ? effLangMode : (shownLangs[0] ?? "en"));
          const langGear = availLangs.length > 0 ? (
            <LangSettingsButton langs={availLangs} shown={shownLangs} isMine={myLangs !== null} label={langShort}
              onToggle={(l) => setMyLangs(toggleLang(availLangs, shownLangs, l))}
              onReset={() => setMyLangs(null)}
              team={teamLangs} canTeam={can("admin.users")} teamSaving={teamLangSaving}
              onTeamToggle={(l) => void saveTeamLangs(toggleLang(availLangs, teamLangs ?? availLangs, l))}
              onTeamClear={() => void saveTeamLangs(null)} />
          ) : null;
          const aiBtn = !!config.aiProductDetail && !!editingId && canEdit;
          const modeBtn = drawerMode === "view" && !!editingId && (entryModes.length > 0 || canEditModes);
          // 📋 คัดลอกจากรุ่นอื่น (ทุกกลุ่ม) — ช่องเรียงตาม layout (แท็บ → หัวข้อ) ป้ายกลุ่ม = ชื่อหัวข้อ
          const copyFields = (config.copyFromRecordToolbar && editingId && canEdit) ? (() => {
            const secs = (registryLayout?.tabs ?? []).flatMap((tb) => tb.sections.map((s) => ({ key: s.key, label: s.label ? tr(s.label, layoutLabelEn(s.label, (s as { label_en?: string | null }).label_en)) : getGroupConfig(s.key).label })));
            const secIdx = new Map(secs.map((s, i) => [s.key, i]));
            return effectiveFields
              .filter((f) => isCopyableField(f) && !f.hideInForm && f.key !== "cover_image_r2_key")
              .map((f) => ({ f, g: f.groupKey ?? "other" }))
              .sort((a, b) => (secIdx.get(a.g) ?? 999) - (secIdx.get(b.g) ?? 999) || (a.f.order ?? 999) - (b.f.order ?? 999))
              .map(({ f, g }) => ({ key: f.key, label: f.label, group: secs.find((s) => s.key === g)?.label ?? getGroupConfig(g).label }));
          })() : [];
          const copyAllBtn = copyFields.length > 0;
          const extraEl = config.toolbarExtra && editingId ? config.toolbarExtra({ recordId: String(editingId), version: String(form.updated_at ?? ""), goto: gotoTab }) : null;
          if (pairFields.length === 0 && !aiBtn && !modeBtn && !copyAllBtn && !extraEl) return null;
          const canTranslate = pairFields.some((f) => (f.uiStyle as Record<string, unknown> | undefined)?.lang_translate !== false);
          // แถบเครื่องมือ: จัดเป็นกลุ่ม กรอบเส้นสี (เจ้าของขอ 2026-11-11 "เป็นเส้นสี จัดกลุ่มสวยๆ")
          //   ภาษา (คราม) · เนื้อหา = โหมดลงรายละเอียด + AI + คัดลอกจากรุ่นอื่น (ม่วง) · แปล (ฟ้า) — ปุ่มในกลุ่มเป็นแบบโปร่ง ไม่มีพื้นสี
          //   ห้ามใส่ overflow-hidden ที่กล่องกลุ่ม — เมนูโหมดลงรายละเอียดเป็น dropdown ลอยออกนอกกล่อง
          const contentGroup = modeBtn || aiBtn || copyAllBtn;
          // 📱 มือถือ: กลุ่มเนื้อหา + แปล พับไว้ใต้ปุ่ม "เครื่องมือ" (กดแล้วกางเป็นแถวใหม่ในหน้า — ไม่ลอย เมนูโหมด/ป๊อปคัดลอกยังทำงานปกติ)
          //   ภาษา + ป้ายสุขภาพ (extraEl) เห็นตลอด · อยู่ในโหมดลงรายละเอียด = กางให้เอง จะได้เห็นโหมดที่ใช้อยู่
          const toolGroups = (contentGroup ? 1 : 0) + (canTranslate && canEdit ? 1 : 0);
          const showTools = !isPhone || phoneToolsOpen || !!activeMode;
          return (
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              {pairFields.length > 0 && langOpts.length > 1 && isPhone && (
                <select value={effLangMode} onChange={(e) => { setLangMode(e.target.value); setLangField({}); }} aria-label={tr("ภาษา", "Language")}
                  className="h-8 rounded-lg border border-indigo-300 bg-white px-2 text-[12.5px] font-semibold text-indigo-800">
                  {langButtons.map((m) => <option key={m} value={m}>{tr("ภาษา: ", "Lang: ")}{m.includes("|") ? `${langShort("th")} | ${langShort(m.split("|")[1])}` : langShort(m)}</option>)}
                </select>
              )}
              {pairFields.length > 0 && langOpts.length > 1 && !isPhone && (
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-indigo-300 bg-white p-0.5" role="group" aria-label={tr("ภาษา", "Language")}>
                {langButtons.map((m) => {
                  const two = m.includes("|");
                  const on = two ? effLangMode === m : !effLangMode.includes("|") && pairFields.every((f) => fieldLang(f.key) === m);
                  return (
                    <button key={m} type="button" onClick={() => { setLangMode(m); setLangField({}); }}
                      title={two ? tr(`ดูคู่กัน 2 คอลัมน์ — ไทยซ้าย ${langName(m.split("|")[1])}ขวา (จำไว้ให้ครั้งหน้า)`, `Side by side — Thai left, ${langName(m.split("|")[1])} right (remembered)`)
                        : m === "th" ? tr("สลับทุกช่องเป็นภาษาไทย (สลับทีละช่องได้ที่ปุ่มข้างหัวข้อ)", "Switch every field to Thai (or switch one field with the button by its label)")
                        : tr(`สลับทุกช่องเป็น${langName(m)} (สลับทีละช่องได้ที่ปุ่มข้างหัวข้อ)`, `Switch every field to ${langName(m)} (or switch one field with the button by its label)`)}
                      className={`h-7 px-2.5 rounded-md text-[12.5px] font-semibold inline-flex items-center gap-1 ${on ? "bg-indigo-100 text-indigo-800" : "text-slate-500 hover:bg-indigo-50"} ${two && m === langButtons.find((b) => b.includes("|")) ? "ml-1 border-l border-indigo-200 pl-2 rounded-l-none" : ""}`}>
                      {two ? `${langShort("th")} | ${langShort(m.split("|")[1])}` : langShort(m)}
                    </button>
                  );
                })}
              </div>
              )}
              {langGear}
              {isPhone && toolGroups > 0 && (
                <button type="button" onClick={() => setPhoneToolsOpen((o) => !o)} aria-expanded={showTools}
                  className={`h-8 px-2.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1 ${showTools ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600"}`}>
                  <Icon name="settings" size={14} />{tr("เครื่องมือ", "Tools")}<span className="text-[10px]">{showTools ? "▴" : "▾"}</span>
                </button>
              )}
              {isPhone && extraEl && <span className="ml-auto">{extraEl}</span>}
              {isPhone && showTools && toolGroups > 0 && <div className="basis-full h-0" aria-hidden="true" />}
              {contentGroup && showTools && (
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-violet-300 bg-white p-0.5" role="group" aria-label={tr("เครื่องมือเนื้อหา", "Content tools")}>
                {/* 📝 โหมดลงรายละเอียด — โชว์เฉพาะช่องที่งานนั้นต้องลง + เตือนช่องที่ขาด */}
                {modeBtn && (
                  <EntryModeMenu ghost modes={entryModes} progressOf={modeProgressOf} activeKey={activeMode?.key ?? null} badgeKey={modeBadgeKey}
                    onPick={(k) => { if (k === activeMode?.key) return; if (modeDirtyKeys.length) setModeExitTarget(k); else { setActiveModeKey(k); if (config.moduleKey) rememberEntryMode(config.moduleKey, k); } }}
                    onExit={() => exitEntryMode()}
                    onSettings={canEditModes ? () => setModeSettingsOpen(true) : undefined}
                    systemStat={!activeMode || modeStatsErr ? undefined : (modeStats ? (modeStats.find((s) => s.key === activeMode.key) ?? undefined) : null)}
                    onShowList={showModeList} />
                )}
                {modeBtn && activeMode && <EntryModeExitButton ghost onExit={exitEntryMode} />}
                {aiBtn && (
                  <button type="button" onClick={() => setAiDetailOpen(true)}
                    title={tr("ให้ AI ดูรูปสินค้าแล้วเขียนชื่อสินค้า / Introduction / Description ให้ทั้งไทยและอังกฤษ (ไม่แตะช่องขนาด)", "Let AI look at the product images and write name / introduction / description in Thai and English (never touches size fields)")}
                    className="h-7 px-2.5 rounded-md text-[12.5px] font-medium text-fuchsia-700 hover:bg-fuchsia-50">
                    <Icon value="✨" size={15} className="inline-block align-[-2px] mr-1" />{tr("ให้ AI คิดรายละเอียด", "Let AI draft details")}
                  </button>
                )}
                {copyAllBtn && (
                  <CopyFromRecordButton variant="toolbar"
                    apiBase={apiBase} apiPath={config.apiPath} currentId={editingId ? String(editingId) : null}
                    sectionLabel={config.title} fieldKeys={copyFields.map((f) => f.key)} fields={copyFields}
                    labelKeys={["code", "name_th", "name", "title"]}
                    currentValues={form} excludeKeys={config.copyExcludeKeys ?? []} renderValue={copyPreviewValue} renderPicker={copyPicker}
                    onApply={(values) => {
                      // โหมดดู → เติมแล้วสลับเป็นโหมดแก้ (แถบบันทึกขึ้น) · ยังไม่บันทึกจนกดบันทึกเอง
                      //   อยู่ในโหมดลงรายละเอียด = เติมลงช่องของโหมดเลย (หน้าจอโหมดเป็นช่องกรอกอยู่แล้ว ไม่สลับ)
                      setForm((p) => ({ ...p, ...values }));
                      if (drawerMode === "view" && !activeMode) switchToEdit();
                    }} />
                )}
              </div>
              )}
              {canTranslate && canEdit && showTools && (
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-sky-300 bg-white p-0.5" role="group" aria-label={tr("แปลภาษา", "Translate")}>
                  <button type="button" onClick={() => void translateAll({ to: transTo })} disabled={translating}
                    title={tr(`แปลช่องไทย → ช่อง${langName(transTo)}ที่ยังว่าง (ช่องที่กรอกไว้แล้วจะไม่ถูกทับ) · เปลี่ยนภาษาปลายทาง = กดปุ่มภาษาด้านซ้าย`, `Translate Thai → empty ${langName(transTo)} fields (filled ones are kept) · pick the target with the language buttons`)}
                    className="h-7 px-2.5 rounded-md text-[12.5px] font-medium text-sky-700 hover:bg-sky-50 disabled:opacity-50">
                    {translating ? tr("กำลังแปล…", "Translating…") : <><Icon value="🌐" size={15} className="inline-block align-[-2px] mr-1" />{tr("แปลทั้งหมด", "Translate all")}{transTo !== "en" ? ` → ${langShort(transTo)}` : ""}</>}
                  </button>
                  <span className="h-4 w-px bg-sky-200" aria-hidden="true" />
                  <button type="button" onClick={() => void translateAll({ overwrite: true, to: transTo })} disabled={translating}
                    title={tr("แปลใหม่ทับของเดิมทุกช่อง", "Re-translate and overwrite every field")}
                    className="h-7 px-2.5 rounded-md text-[12px] text-slate-500 hover:bg-sky-50 disabled:opacity-50">
                    <Icon name="refresh" size={14} className="inline-block align-[-2px] mr-1" />{tr("แปลทับ", "Overwrite")}
                  </button>
                  <AiPriceTag k="ai.translate" place="form" />
                </div>
              )}
              {!effLangMode.includes("|") && pairFields.some((f) => fieldLang(f.key) === "en") && <span className="text-[11.5px] text-slate-400">{tr("กำลังดูช่องภาษาอังกฤษ · ช่องคำนวณ [EN] สร้างจากช่องอังกฤษให้อัตโนมัติ", "Viewing English fields · [EN] computed fields are built from the English ones")}</span>}
              {!isPhone && extraEl && <span className="ml-auto">{extraEl}</span>}
            </div>
          );
        })()}

        {/* F25: layout 2 คอลัมน์ — ซ้าย=รูป+core, ขวา=tabs (responsive: แคบ→ซ้อนบนล่าง) */}
        {(() => {
          // ช่อง PNG ในคอลัมน์ซ้าย (sidePngSlots) โชว์เฉพาะโมดูลที่มีรูปปก (มีคอลัมน์ซ้าย) → ไม่ซ้ำในฟอร์มขวา
          const sidePng = new Set(effectiveFields.some((f) => f.key === "cover_image_r2_key") ? (config.sidePngSlots ?? []).map((s) => s.field) : []);
          const baseVisible = effectiveFields.filter(f =>
            !f.hideInForm && f.key !== "cover_image_r2_key" && !sidePng.has(f.key) && evaluateCondition(f.conditionRules, form) && !tplHidden(f)
          );
          // สลับภาษา (ของกลาง): field ฝั่งไทยตั้ง ui_style.lang_en = ชื่อ field อังกฤษที่คู่กัน
          //   โหมด TH = ซ่อนช่องอังกฤษ · โหมด EN = ช่องอังกฤษ "มานั่งแทนที่" ช่องไทย (ยืมกลุ่ม/ลำดับ/ความกว้าง)
          //   → ตำแหน่งช่องทั้งสองโหมดตรงกันเป๊ะ ไม่ว่าจะตั้ง display_order ของช่องอังกฤษไว้ตรงไหน
          //   สลับได้ทั้งฟอร์ม (ปุ่มบน) หรือทีละช่อง (ปุ่ม TH/EN ข้างหัวข้อ — เจ้าของขอ 2026-10-17 "บางช่องไม่ต้องมี 2 ภาษา")
          //   โหมดคู่ "th|xx" (เจ้าของขอ 2026-11-22) = ช่องไทย + ช่องภาษา xx วางคู่กัน ครึ่งแถวต่อช่อง (มือถือเรียงลงมาเอง)
          const langPair = (f: FieldDef, lang = "en") => String((f.uiStyle as Record<string, unknown> | undefined)?.[`lang_${lang}`] ?? "");
          /** ไทยแก้แล้วแต่คำแปลยังเป็นของเดิม (เฉพาะตอนแก้ไข) */
          const isStale = (srcKey: string, dstKey: string) => drawerMode === "edit" && !!editingId && staleTranslation(
            { src: String(form[srcKey] ?? ""), dst: String(form[dstKey] ?? "") },
            { src: String(baseSnapRef.current[srcKey] ?? ""), dst: String(baseSnapRef.current[dstKey] ?? "") }, trSyncRef.current[dstKey]);
          const enKeys = new Set(baseVisible.flatMap((f) => LANG_ORDER.map((l) => langPair(f, l))).filter(Boolean));
          const twoCol = effLangMode.includes("|") ? effLangMode.split("|")[1] : null;
          // 📝 ปุ่ม "＋ แทรก" ข้างหัวข้อ (ทะเบียนฟิลด์ ui_style.insert_details) → แทรกช่องไทย + คู่อังกฤษ (ถ้ามี) ในคราวเดียว
          //   + แท็บขนาด/น้ำหนัก/ใส่อะไรได้/ขนาดช่อง (compartments) บันทึกกลับช่องของระเบียน (fields) — เฉพาะช่องที่ฟอร์มนี้มีและแก้ได้ (writable)
          //   หน้าแก้ไข = ใส่ค่าในฟอร์ม · หน้าดู = บันทึกทันที (PATCH ครั้งเดียวทุกช่อง · audit ของกลางที่ API)
          const INSERT_WRITABLE = ["size_length_cm", "size_height_cm", "size_thickness_cm", "weight_g", "handle_drop_cm", "strap_drop_cm", "strap_drop_max_cm", "fits", "compartments"];
          const firstInsertKey = effectiveFields.find((x) => (x.uiStyle as Record<string, unknown> | undefined)?.insert_details)?.key;
          const insertBtn = (f: FieldDef, enKey: string): React.ReactNode => {
            if (!(f.uiStyle as Record<string, unknown> | undefined)?.insert_details) return null;
            if (!canEdit || f.readonly || (drawerMode === "view" && !editingId)) return null;
            const viewMode = drawerMode === "view";
            const writable = INSERT_WRITABLE.filter((k) => effectiveFields.some((x) => x.key === k && !x.readonly));
            return (
              <DetailInsertButton thText={String(form[f.key] ?? "")} enText={enKey ? String(form[enKey] ?? "") : ""} hasEn={!!enKey}
                saveLabel={viewMode ? tr("แทรกและบันทึก", "Insert & save") : undefined}
                values={form} writable={writable}
                fieldKey={f.key} enFieldKey={enKey || undefined}
                copyFromApi={config.moduleKey === "parent-skus-v2" ? `${apiBase}${config.apiPath}` : undefined} currentId={editingId ?? null}
                aiParentId={config.moduleKey === "parent-skus-v2" ? editingId ?? null : null}
                onApplyNext={viewMode && editingId ? () => void goNextEmptyForInsert(f.key) : undefined}
                autoOpen={!!insertNext && !!editingId && insertNext.id === String(editingId) && (insertNext.field === f.key || (insertNext.field === "*" && f.key === firstInsertKey)) && fullReadyId === String(editingId)}
                autoStart={insertNext?.start ? { ai: true, run: !!insertNext.auto } : undefined}
                onAutoOpened={() => setInsertNext(null)}
                onApply={async ({ th, en, fields }) => {
                  const withEn = !!enKey && en !== undefined;
                  const patch: Record<string, unknown> = { [f.key]: th, ...(withEn ? { [enKey]: en } : {}), ...(fields ?? {}) };
                  if (!viewMode) { updateForm(patch); return true; }
                  // ตัวเลข: REST = number · แบบเก่า = string (เหมือน onInlineEdit)
                  const body: Record<string, unknown> = {};
                  for (const [k, v] of Object.entries(patch)) {
                    const def = effectiveFields.find((x) => x.key === k);
                    body[k] = def?.type === "number" && v != null && !isRest ? String(v) : v;
                  }
                  try {
                    const res = await apiFetch(`${apiBase}${config.apiPath}/${editingId}`, {
                      method: "PATCH", headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ ...body, actor: user?.name }),
                    });
                    const json = await res.json();
                    if (json.error) { fail(json.error); return false; }
                  } catch (e) {
                    fail(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed"));
                    return false;
                  }
                  setForm((p) => ({ ...p, ...patch }));
                  setRows((prev) => prev.map((r) => (r.id === editingId ? ({ ...r, ...patch } as Row) : r)));
                  const extra = Object.keys(fields ?? {}).length;
                  flash(extra ? tr(`แทรกรายละเอียดแล้ว + อัปเดต ${extra} ช่อง`, `Details inserted + ${extra} fields updated`) : tr("แทรกรายละเอียดแล้ว", "Details inserted"));
                  return true;
                }} />
            );
          };
          // ⚙ แก้สูตร computed ที่ตั้งได้ — แอดมิน · บันทึกทั้งช่องไทย + คู่อังกฤษ → โหลดทะเบียนใหม่
          //   name_parts = ชื่อประกอบจากอะไร (Name Platform) · desc_blocks = คำอธิบายเป็นบล็อก (Platform Description)
          const namePartsBtn = (f: FieldDef, en?: FieldDef): React.ReactNode => {
            const kind = textComputeConfigKind(f.textCompute);
            if (!kind || !f.fieldId || !can("admin.field_registry.edit")) return null;
            const enRef = en?.fieldId && textComputeConfigKind(en.textCompute) === kind ? { id: en.fieldId, cfg: en.textComputeCfg } : undefined;
            if (kind === "desc_blocks") {
              // แทรก/ตั้งเงื่อนไขได้ทุกฟิลด์ของโมดูล (จากทะเบียน) — เว้นฟิลด์ลับ (ต้นทุน ฯลฯ) และชนิดที่เป็นตาราง/รูป/สูตร
              const descFields = effectiveFields
                .filter((x) => !x.sensitive && !["one2many", "many2many", "image", "computed"].includes(x.type))
                .map((x) => ({ key: x.key, label: x.label, type: x.type, options: x.options, optionLabels: x.optionLabels }));
              return <DescBlocksButton field={{ id: f.fieldId, cfg: f.textComputeCfg }} enField={enRef} sample={form} fields={descFields} fieldLabel={f.label} onSaved={() => refreshRegistry()} />;
            }
            return <NamePartsButton field={{ id: f.fieldId, cfg: f.textComputeCfg }} enField={enRef} sample={form} fieldLabel={f.label} onSaved={() => refreshRegistry()} />;
          };
          const visibleFields = baseVisible.flatMap((f) => {
                if (enKeys.has(f.key)) return [];             // ช่องภาษาอื่น: ไม่โชว์ที่ตำแหน่งเดิมของมัน
                const enPair = langPair(f, "en");
                const en = enPair ? baseVisible.find((x) => x.key === enPair) : undefined;
                const btn = insertBtn(f, en ? enPair : "");
                // คู่ของแต่ละภาษาที่ช่องนี้มี (เฉพาะที่โชว์ในฟอร์ม)
                const pairs = shownLangs.map((l) => ({ l, key: langPair(f, l) })).map((p) => ({ ...p, field: p.key ? baseVisible.find((x) => x.key === p.key) : undefined }))   // ⚙ ภาษาที่ปิดไว้ = ไม่มีป้าย/ไม่โชว์ช่อง
                  .filter((p): p is { l: string; key: string; field: FieldDef } => !!p.field);
                // ช่องคำนวณ (Name Platform [EN]/ญี่ปุ่น) = คำนวณสดจากฟอร์ม · ช่องปกติ = มีข้อความไหม
                const filled = (p: { key: string; field: FieldDef }) => p.field.type === "computed" && p.field.textCompute
                  ? !!(computedTextValue(p.field.textCompute, form, p.field.textComputeCfg) ?? "").trim()
                  : String(form[p.key] ?? "").trim() !== "";
                if (!pairs.length) { const gear = namePartsBtn(f, undefined); return [btn || gear ? { ...f, labelAddon: <>{btn}{gear}</> } : f]; }   // ไม่มีคู่ (หรือยังไม่โชว์) → คงช่องไทยไว้
                // 🀄 โหมดคู่: ไทยครึ่งซ้าย + อีกภาษาครึ่งขวา (ช่องที่ไม่มีคู่ภาษานั้น = แถวเดิม)
                if (twoCol) {
                  const other = pairs.find((p) => p.l === twoCol);
                  const gear = namePartsBtn(f, en);
                  if (!other) return [{ ...f, labelAddon: <>{btn}{gear}</> }];
                  const half = (x: FieldDef) => ({ ...(x.uiStyle ?? {}), gw: 6 });
                  const empty = !filled(other);
                  const otherAddon = <>
                    <LangTag lang={twoCol} />
                    {isStale(f.key, other.key) && <StaleDot />}
                    {other.field.type === "computed" && empty && <span className="ml-1.5 align-middle text-[10px] font-normal text-slate-400">{tr("สร้างอัตโนมัติเมื่อมีช่องภาษานี้", "Built automatically once this language is filled")}</span>}
                  </>;
                  return [
                    { ...f, uiStyle: half(f), labelAddon: <><LangTag lang="th" />{btn}{gear}</> },
                    { ...other.field, label: f.label, groupKey: f.groupKey, order: f.order, uiStyle: half(other.field), labelAddon: otherAddon },
                  ];
                }
                // ภาษาเดียว: ช่องภาษาที่เลือก "มานั่งแทนที่" ช่องไทย (ยืมกลุ่ม/ลำดับ/ความกว้าง) · ช่องที่ไม่มีคู่ภาษานั้น = ไทย
                const m0 = fieldLang(f.key);
                const cur0 = m0 === "th" ? undefined : pairs.find((p) => p.l === m0);
                // โหมดอังกฤษอัตโนมัติ: ช่องอังกฤษยังว่าง (และยังไม่ได้กดเลือกภาษาช่องนี้เอง) → โชว์ไทยแทน
                const fallback = !!cur0 && (langAuto || (!langPicked && config.fieldLangDefault?.[f.key] === "app")) && !langField[f.key] && !filled(cur0);
                const m = fallback ? "th" : m0;
                const cur = fallback ? undefined : cur0;
                const gear = namePartsBtn(f, en);
                const pill = <LangPill mode={cur ? m : "th"} langs={["th", ...pairs.map((p) => p.l)]} filled={Object.fromEntries(pairs.map((p) => [p.l, filled(p)]))}
                  stale={Object.fromEntries(pairs.map((p) => [p.l, isStale(f.key, p.key)]))}
                  onChange={(nm) => setLangField((p) => ({ ...p, [f.key]: nm }))} />;
                const addon = <>{pill}{btn}{gear}</>;
                return !cur
                  ? [{ ...f, labelAddon: addon }]
                  : [{ ...cur.field, groupKey: f.groupKey, order: f.order, formSpan: f.formSpan ?? cur.field.formSpan, labelAddon: addon }];
              });
          // ✓ เช็กความยาว/สัญลักษณ์ต่อร้าน — ui_style.text_check = "title" | "option" · Name Platform (TH/EN) เปิดให้เอง (เจ้าของสั่ง 2026-12-14)
          for (let i = 0; i < visibleFields.length; i++) {
            const vf = visibleFields[i];
            const kind = String((vf.uiStyle as Record<string, unknown> | undefined)?.text_check ?? "") || (vf.key === "name_platform" || vf.key === "name_platform_en" ? "title" : "");
            if (kind !== "title" && kind !== "option") continue;
            const val = vf.type === "computed" && vf.textCompute ? (computedTextValue(vf.textCompute, form, vf.textComputeCfg) ?? "") : String(form[vf.key] ?? "");
            // ปกติซ่อน = ไอคอน ✓ เล็กข้างชื่อช่อง (ชี้ดูตัวเลขทุกร้าน) · เกินเพดาน/สัญลักษณ์ไม่รับ/คำต้องห้าม = ป้ายเด่นข้างชื่อ + ระบายส่วนล้นใต้ช่อง (เจ้าของเลือก 2026-12-14)
            const lang = /_en$/.test(vf.key) ? "en" : "th";
            visibleFields[i] = { ...vf,
              labelAddon: <>{vf.labelAddon}<PlatformTextCheck text={val} kind={kind} lang={lang} part="badge" /></>,
              belowAddon: drawerMode === "view" ? undefined : <PlatformTextCheck text={val} kind={kind} lang={lang} part="marks" /> };
          }
          // ✨ ปุ่ม "AI คิด" รายช่อง + กล่องผลใต้ช่อง (components/ai-field-draft · เจ้าของสั่ง 2027-01-01) — ช่องอังกฤษที่มานั่งแทน = ช่องไทยตัวเดียวกัน
          if (canEdit || !editingId) {
            const recId = editingId ? String(editingId) : null;
            const canWrite = (k: string) => effectiveFields.some((x) => x.key === k && !x.readonly && x.type !== "computed");
            const applyAi = async (patch: Record<string, unknown>): Promise<boolean> => {
              const now = { id: drawerNow.current.id ? String(drawerNow.current.id) : null, mode: drawerNow.current.mode };
              // ใส่ในฟอร์มแก้ไขแล้วเปลี่ยนไปสินค้าอื่น = ไม่รู้ว่าของเดิมถูกบันทึกหรือยัง → ไม่เขียนทับเอง
              if (now.id !== recId && drawerMode === "edit") { fail(tr("เปลี่ยนไปสินค้าอื่นแล้ว จึงไม่ได้แก้ให้", "You moved to another product, so nothing was changed")); return false; }
              if (now.id === recId && (now.mode === "edit" || !recId)) { updateForm(patch); return true; }
              if (!recId) return false;
              try {
                const res = await apiFetch(`${apiBase}${config.apiPath}/${recId}`, {
                  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...patch, actor: user?.name }),
                });
                const json = await res.json();
                if (!res.ok || json.error) { fail(json.error || tr("บันทึกไม่สำเร็จ", "Save failed")); return false; }
              } catch (e) { fail(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); return false; }
              if (drawerNow.current.id === recId) setForm((p) => ({ ...p, ...patch }));
              setRows((prev) => prev.map((r) => (r.id === recId ? ({ ...r, ...patch } as Row) : r)));
              return true;
            };
            if (recId && config.aiProductDetail && can("ai.caption")) for (let i = 0; i < visibleFields.length; i++) {
              const vf = visibleFields[i];
              if (twoCol && enKeys.has(vf.key)) continue;
              const key = AI_FIELD_PARTS[vf.key] ? vf.key : Object.keys(AI_FIELD_PARTS).find((k) => LANG_ORDER.some((l) => { const b = baseVisible.find((x) => x.key === k); return !!b && langPair(b, l) === vf.key; }));
              if (!key || !canWrite(key)) continue;
              const common = { parentId: recId, fieldKey: key, values: form };
              visibleFields[i] = { ...vf,
                labelAddon: <>{vf.labelAddon}<AiFieldButton {...common} /></>,
                belowAddon: <>{vf.belowAddon}<AiFieldPanel {...common} canWrite={canWrite} savesNow={drawerMode === "view"} apply={applyAi} /></> };
            }
            // 🌐 ปุ่มแปลรายช่อง (components/field-translate · แบบ A 2027-01-01) — ช่องแปล = "แปลจากไทย" · ช่องไทยที่มีอังกฤษ = "แปลจากอังกฤษ"
            for (let i = 0; i < visibleFields.length; i++) {
              const vf = visibleFields[i];
              const srcOf = enKeys.has(vf.key) ? baseVisible.find((x) => LANG_ORDER.some((l) => langPair(x, l) === vf.key)) : undefined;
              const thField = srcOf ?? vf;
              if ((thField.uiStyle as Record<string, unknown> | undefined)?.lang_translate === false || !canWrite(vf.key)) continue;
              const to = srcOf ? LANG_ORDER.find((l) => langPair(srcOf, l) === vf.key)! : "th";
              const srcKey = srcOf ? srcOf.key : langPair(vf, "en");
              const src = srcKey ? String(form[srcKey] ?? "").trim() : "";
              if (isBlankText(src) || (!srcOf && twoCol)) continue;
              const mode = drawerMode;
              const tp = {
                id: `${config.moduleKey ?? config.apiPath}:${recId ?? "new"}:${vf.key}`, to, src, fromLabel: srcOf ? tr("ไทย", "Thai") : tr("อังกฤษ", "English"), savesNow: !!recId && mode === "view",
                current: () => ((drawerNow.current.id ? String(drawerNow.current.id) : null) === recId && drawerNow.current.mode === mode ? String(formRef.current[vf.key] ?? "") : null),
                apply: async (text: string) => {
                  const before = trSyncRef.current[vf.key];
                  const undoing = before?.dst !== undefined && String(formRef.current[vf.key] ?? "") === before.dst && text !== before.dst;
                  const ok = await applyAi({ [vf.key]: text });
                  if (ok && srcOf) { if (undoing) delete trSyncRef.current[vf.key]; else trSyncRef.current[vf.key] = { src, dst: text }; }
                  return ok;
                },
              };
              visibleFields[i] = { ...vf,
                labelAddon: <>{vf.labelAddon}<TranslateFieldButton {...tp} /></>,
                belowAddon: <>{vf.belowAddon}<TranslateFieldPanel {...tp} /></> };
            }
          }
          // 🕘 ไอคอนประวัติรายช่อง (ของกลาง components/field-history) — ทุกช่องในทะเบียน lib/history-fields · ปิดรายช่อง ui_style.history = false
          //   รวมไทย + ภาษาอื่นของช่องเดียวกันในป๊อปเดียว · โหมดคู่ (ไทย|อังกฤษ) โชว์ที่ช่องไทยอันเดียว
          const histEntity = config.mediaGallery?.entityType && VERSIONED_ENTITIES.has(config.mediaGallery.entityType) ? config.mediaGallery.entityType : null;
          if (histEntity && editingId) {
            for (let i = 0; i < visibleFields.length; i++) {
              const vf = visibleFields[i];
              if ((vf.uiStyle as Record<string, unknown> | undefined)?.history === false) continue;
              if (twoCol && enKeys.has(vf.key)) continue;
              const base = enKeys.has(vf.key) ? baseVisible.find((x) => LANG_ORDER.some((l) => langPair(x, l) === vf.key)) ?? vf : vf;
              const keys = [base.key, ...LANG_ORDER.map((l) => langPair(base, l)).filter(Boolean)].filter((k) => hasFieldHistory(histEntity, k));
              if (!keys.length) continue;
              visibleFields[i] = { ...vf, labelAddon: <>{vf.labelAddon}<FieldHistoryButton entityType={histEntity} entityId={String(editingId)} fieldKeys={keys}
                title={base.label} canRestore={canEdit && drawerMode === "view"} onRestored={async () => { await reloadRecord(); }} /></> };
            }
          }
          const hasCover = !!effectiveFields.find(f => f.key === "cover_image_r2_key");
          // ปุ่มลบรูป (เฉพาะตอนดู + มีสิทธิ์แก้ + มีรูป) — โผล่ตอน hover
          const coverDeleteBtn = (coverKey && drawerMode === "view" && canEdit) ? (
            <button type="button" onClick={() => setCoverDeleteOpen(true)} title={tr("ลบรูป (ย้ายไปถังขยะ R2)", "Delete image (moved to R2 trash)")}
              className="absolute top-2 right-2 z-10 h-8 w-8 flex items-center justify-center rounded-lg bg-white/90 border border-slate-200 text-rose-500 shadow-sm opacity-0 group-hover:opacity-100 transition-opacity hover:bg-rose-50 hover:border-rose-300"><Icon name="trash" size={16} /></button>
          ) : null;
          // layout=gallery (เช่น Parent SKU) → ย้าย "รูปสินค้า" + Description ขึ้นคอลัมน์ซ้ายให้เห็นเด่น (ไม่ต้องเลื่อนหา)
          const galleryLeft = config.mediaGallery?.layout === "gallery";
          // 📱 มือถือ + ดูระเบียนที่บันทึกแล้ว → พับรูปเป็นแถบเล็ก (โหมดแก้/สร้างใหม่ = โชว์เต็มเหมือนเดิม เพราะต้องอัปรูปปก)
          const mediaFold = isPhone && drawerMode === "view" && !!editingId && hasCover;
          const mediaHidden = mediaFold && !phoneMediaOpen;
          const imgTotal = galleryCount ? galleryCount + (!galleryLeft && coverKey ? 1 : 0) : null;   // 0/ยังไม่รู้ = "ดูรูป" (กันขึ้น 0 ทั้งที่มีรูปปก)
          // 🕘 ประวัติเวอร์ชัน — เฉพาะสินค้า (Parent/SKU) ที่บันทึกแล้ว · โหมดดู (โหมดแก้มีค่าที่ยังไม่บันทึกค้าง ย้อนแล้วจะสับสน)
          const versionEntity = config.mediaGallery?.entityType && VERSIONED_ENTITIES.has(config.mediaGallery.entityType) ? config.mediaGallery.entityType : null;
          const versionsEl = versionEntity && editingId && drawerMode === "view" ? (
            <RecordVersionsPanel entityType={versionEntity} entityId={String(editingId)} canRestore={canEdit}
              fieldLabel={(k) => effectiveFields.find((f) => f.key === k)?.label ?? k}
              onRestored={async (fk) => { if (fk === "gallery" || fk === "description_images" || fk === "cover") setMediaRev((n) => n + 1); await reloadRecord(); }} />
          ) : null;
          // 📝 ร่างจาก AI รอตรวจ (พนักงานให้ Claude/Codex เขียนแล้วบันทึกเป็นร่าง) — โหมดดูของ Parent SKU เท่านั้น
          const aiDraftEl = config.mediaGallery?.entityType === "parent_skus_v2" && editingId && drawerMode === "view" ? (
            <AiDraftReview entityId={String(editingId)} canEdit={canEdit} meId={user?.id ?? null} onApplied={reloadRecord} />
          ) : null;
          // แถบ custom เหนือฟอร์ม (เฉพาะตอนสร้างใหม่) เช่น แม่แบบสัญญา
          const createHeaderEl = (drawerMode === "edit" && !editingId && config.createFormHeader)
            ? <div className="mb-3">{config.createFormHeader({ form, updateForm })}</div>
            : null;
          // 🕘 ประวัติเวอร์ชัน → ท้ายแท็บ "ระบบ" (เจ้าของขอ 2026-11-11 "เอาไปอยู่ในหน้าระบบ")
          //   ใช้ได้เมื่อ layout มีแท็บ key "system" ที่มีช่องจริงให้โชว์ (แท็บว่างถูกซ่อน) · ไม่มี = ที่เดิม (คอลัมน์ซ้าย/ล่าง)
          const versionsInSystemTab = !!versionsEl && !!registryLayout?.tabs?.some((t) =>
            t.key === "system" && t.sections.some((s) => visibleFields.some((f) => (f.groupKey ?? "other") === s.key)));
          // แท็บพิเศษต่อโมดูล (เช่น "🛍 เว็บไซต์" ของ Parent SKU) — ผูก ctx แล้วส่งเข้า Form/DetailSections
          const boundExtraTabs = [
            ...(config.extraTabs ?? []).map((t) => ({
              key: t.key, label: t.label, icon: t.icon, inTab: t.inTab, after: t.after,
              node: t.render({ recordId: editingId ? String(editingId) : null, readonly: drawerMode === "view" || !canEdit }),
            })),
            // label ว่าง = ไม่ใส่หัวข้อซ้ำ (แผงประวัติเวอร์ชันมีหัวข้อของตัวเองแล้ว)
            ...(versionsInSystemTab ? [{ key: "__record_versions", label: "", inTab: "system", node: versionsEl }] : []),
          ];
          // 📝 อยู่ในโหมดลงรายละเอียด → ฝั่งรายละเอียดเปลี่ยนเป็นหน้าจอโหมด (ช่องกรอกจริงของฟอร์มกลาง · ไม่มีหัวข้อซ้ำ)
          const modePanelEl = drawerMode === "view" && editingId && activeMode && activeModeProgress ? (
            <EntryModePanel key={`${activeMode.key}:${editingId}`} mode={activeMode} progress={activeModeProgress}
              fields={Object.fromEntries(activeMode.items.map((it) => {
                const f = fieldByKey.get(it.field);
                return [it.field, { key: it.field, label: f?.label ?? it.field, type: f?.type, helpText: f?.helpText } satisfies EntryModeField];
              }))}
              renderInput={(k, hint) => { const f = fieldByKey.get(k); return f ? renderField({ ...f, readonly: !!f.readonly || !canEdit, placeholder: hint || f.placeholder }, 1, true) : null; }}
              imageCount={modeImageCount}
              translatable={(k) => canEdit && !!modeThSourceOf(k)}
              onTranslate={translateModeField}
              onNextIncomplete={isRest && navRowsRef.current.length > 1 ? () => void nextIncompleteInMode() : undefined}
              scanning={modeScanning} />
          ) : null;
          // 🧩 แท็บ "ข้อมูลที่เกี่ยวข้อง (360)" (มีตัวเลข) — เฉพาะหน้าดูที่มีแถบแท็บของช่องข้อมูล · ไม่เข้าเงื่อนไข = ก้อนสำรองท้ายหน้า
          related360InTab = drawerMode === "view" && !!editingId && rels360.length > 0 && !modePanelEl && visibleFields.length > 0;
          const relatedTab: BoundTab | undefined = related360InTab ? {
            key: "__related360", label: tr("ข้อมูลที่เกี่ยวข้อง (360)", "Related records (360)"), icon: "i:hierarchy-2",
            count: related360Count, node: <Related360Grid rels={rels360} recordId={String(editingId)} />,
          } : undefined;

          // กลุ่ม B: ถ้าจัด Layout ไว้ "และไม่มีรูปปก" → รูป/field เต็มกว้างตาม Layout
          // (โมดูลที่มีรูปปก เช่น Parent SKU/SKU → ใช้เลย์เอาต์ "รูปซ้าย" ด้านล่างเสมอ)
          const hasLayout = !!registryLayout?.tabs?.length;
          if (hasLayout && !hasCover) {
            const imageField = effectiveFields.find(f => f.key === "cover_image_r2_key");
            return (
              <div className="space-y-4">
                {/* รูปบนสุด เต็มกว้าง (เฉพาะหน้าที่มีรูป) */}
                {(coverKey || (drawerMode === "edit" && imageField)) && (
                  <div className="relative group rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex items-center justify-center" style={{ maxHeight: 260 }}>
                    {coverKey
                      ? <ImageGallery r2Key={coverKey} />
                      : imageField ? renderField(imageField) : null}
                    {coverDeleteBtn}
                  </div>
                )}
                {renderDetailHero(visibleFields)}
                {drawerMode === "edit" && formErr && (
                  <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2 flex-wrap"><span className="flex-1 min-w-0">⚠ {formErr}</span>{dupBtn}</div>
                )}
                {/* Layout คุมทุก field (รวม core) */}
                {draftBannerEl}
                {!editingId && aiNewDraft && <AiNewProductDraftBanner banner={aiNewDraft} onClosed={() => { setAiNewDraft(null); clearAiDraftParam(); setDirty(false); setModalOpen(false); }} />}
                {aiDraftEl}
                {createHeaderEl}
                {drawerMode === "view"
                  ? (modePanelEl ?? <DetailSections fields={visibleFields} renderValue={renderDetailValue} layout={registryLayout} values={form} extraTabs={boundExtraTabs} relatedTab={relatedTab} sectionMode={config.formLayout === "sections"} />)
                  : <FormSections fields={visibleFields} renderField={renderField} layout={registryLayout} extraTabs={boundExtraTabs} sectionMode={config.formLayout === "sections"} sectionAction={sectionAction} />}
              </div>
            );
          }

          // โมดูลไม่มีรูปปก (ไม่มี cover_image_r2_key) → ฟอร์มเต็มกว้างปกติ (ไม่มีคอลัมน์รูปซ้าย)
          if (!hasCover) {
            return (
              <div className="space-y-4">
                {renderDetailHero(visibleFields)}
                {drawerMode === "edit" && formErr && (
                  <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2 flex-wrap"><span className="flex-1 min-w-0">⚠ {formErr}</span>{dupBtn}</div>
                )}
                {draftBannerEl}
                {!editingId && aiNewDraft && <AiNewProductDraftBanner banner={aiNewDraft} onClosed={() => { setAiNewDraft(null); clearAiDraftParam(); setDirty(false); setModalOpen(false); }} />}
                {aiDraftEl}
                {createHeaderEl}
                {drawerMode === "view"
                  ? (modePanelEl ?? <DetailSections fields={visibleFields} renderValue={renderDetailValue} layout={registryLayout} values={form} extraTabs={boundExtraTabs} relatedTab={relatedTab} sectionMode={config.formLayout === "sections"} />)
                  : <FormSections fields={visibleFields} renderField={renderField} layout={registryLayout} extraTabs={boundExtraTabs} sectionMode={config.formLayout === "sections"} sectionAction={sectionAction} />}
              </div>
            );
          }

          return (
            <div className={`flex flex-col md:flex-row md:flex-wrap ${mediaFold ? "gap-3" : "gap-5"}`}>
              {/* ซ้าย: รูป + core */}
              <div className={`md:flex-shrink-0 md:order-1 space-y-4 ${galleryLeft ? "md:w-96" : "md:w-72"}`}>
                {/* 📱 มือถือ (ดูระเบียน): รูปพับเป็นแถบเล็ก = รูปย่อ + รหัส + สถานะ + "รูปทั้งหมด N · จัดการรูป" → ช่องข้อมูลขึ้นมาให้เห็นทันที ไม่ต้องเลื่อนผ่านรูป */}
                {mediaFold && (
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
                    <button type="button" onClick={() => setPhoneMediaOpen((o) => !o)} aria-label={tr("ดูรูป", "Show images")}
                      className="shrink-0 w-16 h-16 rounded-lg overflow-hidden bg-slate-50 border border-slate-100 flex items-center justify-center">
                      {coverKey
                        ? <ImageCell r2Key={coverKey} size={64} />
                        : parentFallbackImg
                          ? <img src={parentFallbackImg} alt="" className="w-full h-full object-cover" />
                          : <span className="text-[10px] text-slate-300">{tr("ไม่มีรูป", "No image")}</span>}
                    </button>
                    <div className="min-w-0 flex-1">
                      {detailCode && <code className="inline-block max-w-full truncate text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{detailCode}</code>}
                      <div className="mt-0.5">
                        {form[activeField]
                          ? <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{tr("เปิดอยู่", "On")}</span>
                          : <span className="inline-flex items-center gap-1 text-xs text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" />{tr("ปิดอยู่", "Off")}</span>}
                      </div>
                      <button type="button" onClick={() => setPhoneMediaOpen((o) => !o)} aria-expanded={phoneMediaOpen}
                        className="mt-1 text-xs font-medium text-orange-600 inline-flex items-center gap-1">
                        {phoneMediaOpen
                          ? tr("ซ่อนรูป ▴", "Hide images ▴")
                          : imgTotal != null ? tr(`รูปทั้งหมด ${imgTotal} · จัดการรูป ▾`, `All images ${imgTotal} · Manage ▾`) : tr("ดูรูป · จัดการรูป ▾", "Images · Manage ▾")}
                      </button>
                    </div>
                  </div>
                )}
                <div className={mediaHidden ? "hidden" : "space-y-4"}>
                {/* รูปหลัก: layout=gallery → "รูปสินค้า" (แกลเลอรีจริง รูปหลักใหญ่+รูปย่อย+อัป แบบ Design Sheet) แทนรูปปก · ไม่งั้น = รูปปกเดิม */}
                {galleryLeft && config.mediaGallery && editingId ? (
                  // quick edit: จัดรูปได้เลยไม่ต้องกด "แก้ไข" (readonly = แค่ไม่มีสิทธิ์)
                  <ImageManager
                    key={`gallery-${mediaRev}`}
                    entityType={config.mediaGallery.entityType ?? config.exportEntityType ?? config.moduleKey ?? config.apiPath}
                    entityId={String(editingId)}
                    actor={user?.name ?? user?.email ?? undefined}
                    readonly={!canEdit}
                    title={config.mediaGallery.title}
                    description={config.mediaGallery.description}
                    maxItems={config.mediaGallery.maxItems ?? 9}
                    maxSizeBytes={config.mediaGallery.maxSizeBytes ?? 2 * 1024 * 1024}
                    imageOnly={config.mediaGallery.imageOnly ?? true}
                    layout="gallery"
                    fallbackImageUrl={parentFallbackImg}
                    fallbackLabel={tr("รูปตัวอย่างจาก SKU ลูก", "Sample image from a child SKU")}
                    onCountChange={setGalleryCount}
                    extraTiles={sizeChartTiles}
                  />
                ) : (
                  <div className="relative group rounded-xl border border-slate-200 overflow-hidden bg-slate-50 aspect-square flex items-center justify-center">
                    {coverKey
                      ? <ImageGallery r2Key={coverKey} />
                      : drawerMode === "edit"
                        ? renderField(effectiveFields.find(f => f.key === "cover_image_r2_key")!)
                        : <div className="text-slate-300 text-sm">{tr("ไม่มีรูป", "No image")}</div>}
                    {coverDeleteBtn}
                  </div>
                )}

                {/* 🖼 ช่องใหญ่ใส่ PNG พื้นใส (config.sidePngSlots เช่น "รูปตัดพื้น (PNG)" ของ Parent SKU) — ใส่/เปลี่ยน/เอาออกได้เลย ไม่ต้องกดแก้ไข
                    ยังไม่บันทึกระเบียน = เก็บค่าในฟอร์ม (บันทึกพร้อมกันตอนกดบันทึก) */}
                {(config.sidePngSlots ?? []).map((s) => (
                  <div key={s.field} className="rounded-xl border border-slate-200 bg-white p-3">
                    <PngSlot
                      label={s.label}
                      hint={s.hint}
                      value={(form[s.field] as string) || null}
                      readonly={!canEdit}
                      onSave={async (key) => {
                        if (!editingId) { updateForm({ [s.field]: key }); return null; }
                        const err = s.save ? await s.save(String(editingId), key) : await saveDetailPatch({ [s.field]: key });
                        if (!err && s.save) {
                          setForm((p) => ({ ...p, [s.field]: key }));
                          baseSnapRef.current = { ...baseSnapRef.current, [s.field]: key };
                          setRows((prev) => prev.map((r) => (r.id === editingId ? ({ ...r, [s.field]: key } as Row) : r)));
                        }
                        return err;
                      }}
                    />
                  </div>
                ))}

                {/* code + status — บอกว่ากำลังดูใบไหน (ข้อมูลหลักย้ายไปเป็นแท็บทางขวา) · มือถือพับรูป = อยู่ในแถบเล็กด้านบนแล้ว */}
                <div className={mediaFold ? "hidden" : ""}>
                  {detailCode && <code className="inline-block text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600 mb-1">{detailCode}</code>}
                  <div>
                    {form[activeField]
                      ? <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{tr("เปิดอยู่", "On")}</span>
                      : <span className="inline-flex items-center gap-1 text-xs text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" />{tr("ปิดอยู่", "Off")}</span>}
                  </div>
                </div>

                {/* layout=gallery: ช่อง "รูป Description" อยู่ใต้แกลเลอรีในคอลัมน์ซ้าย (เห็นเด่น ไม่ต้องเลื่อน) */}
                {galleryLeft && config.extraFormSection && (
                  <div key={`extra-${mediaRev}`} className="rounded-xl border border-slate-200 bg-white p-3">
                    {/* quick edit: เพิ่ม/จัดรูป Description ได้เลยในโหมดดู (เหมือนแกลเลอรีรูปสินค้า) — กั้นด้วยสิทธิ์อย่างเดียว */}
                    {config.extraFormSection({ recordId: editingId ? String(editingId) : null, readonly: !canEdit })}
                  </div>
                )}

                {/* 🕘 ประวัติเวอร์ชัน (ชื่อ/คำอธิบาย · รูปปก · รูปที่ถูกลบ) — ใต้รูป เห็นคู่กับของที่เปลี่ยน */}
                {galleryLeft && !versionsInSystemTab && versionsEl}
                </div>
              </div>

              {/* ขวา: tabs (หมวดที่เหลือ) — gallery/description ปกติ (โมดูลที่ไม่ใช่ gallery layout) */}
              {config.mediaGallery && !galleryLeft && (
                <div className={`w-full md:order-3 rounded-xl border border-slate-200 bg-white p-3 ${mediaHidden ? "hidden" : ""}`}>
                  {editingId ? (
                    <ImageManager
                      key={`gallery-${mediaRev}`}
                      entityType={config.mediaGallery.entityType ?? config.exportEntityType ?? config.moduleKey ?? config.apiPath}
                      entityId={String(editingId)}
                      actor={user?.name ?? user?.email ?? undefined}
                      readonly={drawerMode === "view" || !canEdit}
                      title={config.mediaGallery.title}
                      description={config.mediaGallery.description}
                      maxItems={config.mediaGallery.maxItems ?? 9}
                      maxSizeBytes={config.mediaGallery.maxSizeBytes ?? 2 * 1024 * 1024}
                      imageOnly={config.mediaGallery.imageOnly ?? true}
                      layout={config.mediaGallery.layout ?? "grid"}
                      fallbackImageUrl={parentFallbackImg}
                      fallbackLabel={tr("รูปตัวอย่างจาก SKU ลูก", "Sample image from a child SKU")}
                      onCountChange={setGalleryCount}
                      extraTiles={sizeChartTiles}
                    />
                  ) : (
                    <div className="text-xs text-slate-400 text-center py-3">
                      {tr("บันทึกรายการก่อน แล้วค่อยเพิ่มรูปภาพเพิ่มเติม", "Save the record first, then add more images")}
                    </div>
                  )}
                </div>
              )}

              {/* section พิเศษต่อโมดูล (โมดูลที่ไม่ใช่ gallery layout — gallery layout ย้ายไปคอลัมน์ซ้ายแล้ว) */}
              {config.extraFormSection && !galleryLeft && (
                <div key={`extra-${mediaRev}`} className={`w-full md:order-4 rounded-xl border border-slate-200 bg-white p-3 ${mediaHidden ? "hidden" : ""}`}>
                  {config.extraFormSection({ recordId: editingId ? String(editingId) : null, readonly: drawerMode === "view" || !canEdit })}
                </div>
              )}
              {!galleryLeft && !versionsInSystemTab && versionsEl && <div className={`w-full md:order-4 ${mediaHidden ? "hidden" : ""}`}>{versionsEl}</div>}

              {/* ไฟล์แนบราย record (ของกลาง) — เก็บใน Supabase Storage, ลบ record ถาวร=ลบไฟล์ตาม */}
              {config.fileAttachments && (
                <div className={`w-full md:order-5 rounded-xl border border-slate-200 bg-white p-3 ${mediaFold ? "order-2" : ""}`}>
                  {editingId && fileDriveEntity ? (
                    <ProductDriveFiles entity={fileDriveEntity} entityId={String(editingId)} canEdit={canEdit}
                      actor={user?.name ?? user?.email ?? undefined} title={config.fileAttachments.title} />
                  ) : editingId ? (
                    <RecordFilesField
                      entityType={config.fileAttachments.entityType ?? config.exportEntityType ?? config.moduleKey ?? config.apiPath}
                      entityId={String(editingId)}
                      actor={user?.name ?? user?.email ?? undefined}
                      readonly={!canEdit}
                      title={config.fileAttachments.title}
                      description={config.fileAttachments.description}
                      maxItems={config.fileAttachments.maxItems}
                      maxSizeBytes={config.fileAttachments.maxSizeBytes}
                    />
                  ) : (
                    <div className="text-xs text-slate-400 text-center py-3">{tr("บันทึกรายการก่อน แล้วค่อยแนบไฟล์", "Save the record first, then attach files")}</div>
                  )}
                </div>
              )}

              <div className="flex-1 min-w-0 md:order-2">
                {detailLoading && drawerMode === "view" && <div className="text-xs text-slate-400 mb-2">{tr("⏳ กำลังโหลด...", "⏳ Loading...")}</div>}
                {drawerMode === "edit" && formErr && (
                  <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2 flex-wrap"><span className="flex-1 min-w-0">⚠ {formErr}</span>{dupBtn}</div>
                )}
                {draftBannerEl}
                {!editingId && aiNewDraft && <AiNewProductDraftBanner banner={aiNewDraft} onClosed={() => { setAiNewDraft(null); clearAiDraftParam(); setDirty(false); setModalOpen(false); }} />}
                {aiDraftEl}
                {createHeaderEl}
                {visibleFields.length > 0 ? (
                  drawerMode === "view"
                    ? (modePanelEl ?? <DetailSections fields={visibleFields} renderValue={renderDetailValue} layout={registryLayout} values={form} extraTabs={boundExtraTabs} relatedTab={relatedTab} sectionMode={config.formLayout === "sections"} />)
                    : <FormSections fields={visibleFields} renderField={renderField} layout={registryLayout} extraTabs={boundExtraTabs} sectionMode={config.formLayout === "sections"} sectionAction={sectionAction} />
                ) : (
                  <div className="text-sm text-slate-300 py-8 text-center">{tr("ไม่มีข้อมูลเพิ่มเติม", "No extra details")}</div>
                )}
              </div>
            </div>
          );
        })()}
        </>)}

        {/* reverse one2many อัตโนมัติ (ของกลาง) — ปกติอยู่ในแท็บ "ข้อมูลที่เกี่ยวข้อง (360)" · ตรงนี้ = สำรองเมื่อหน้านั้นไม่มีแถบแท็บ (หน้าดูเฉพาะโมดูล / โหมดลงรายละเอียด / ไม่มีช่อง) */}
        {drawerMode === "view" && editingId && !related360InTab && rels360.length > 0 && (
          <div className="mt-6 pt-4 border-t border-slate-100 space-y-4">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Icon name="hierarchy-2" size={16} />{tr("ข้อมูลที่เกี่ยวข้อง (360)", "Related records (360)")}{related360Count != null && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-medium tabular-nums text-slate-500">{related360Count}</span>}</div>
            <Related360Grid rels={rels360} recordId={String(editingId)} />
          </div>
        )}

        {/* recordSections — section พิเศษต่อโมดูล (ของกลาง) เช่น ตารางร้านที่จำหน่ายในหน้า SKU */}
        {drawerMode === "view" && editingId && config.recordSections?.map((s) => (
          <div key={s.key} className="mt-6 pt-4 border-t border-slate-100">
            {s.title && <div className="text-sm font-semibold text-slate-700 mb-2">{s.title}</div>}
            {s.render({ recordId: String(editingId), row: form as Record<string, unknown>, readonly: !canEdit, refresh: reloadRecord })}
          </div>
        ))}
        </FooterSaveProvider>
      </Drawer>

      {/* เลื่อนไปรายการอื่นตอนแท็บย่อยมีของค้าง → ถามก่อน (ของที่แก้ในแท็บจะหาย) */}
      <ConfirmDialog open={!!pendingNav} onClose={() => setPendingNav(null)}
        title={tr("ยังไม่บันทึก", "Unsaved")} message={tr("มีข้อมูลที่ยังไม่ได้บันทึก ไปรายการอื่นโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Go to another record without saving?")}
        confirmText={tr("ไปโดยไม่บันทึก", "Leave")} cancelText={tr("อยู่ต่อ", "Stay")} variant="danger"
        onConfirm={() => { const r = pendingNav; setPendingNav(null); if (r) openEdit(r); }} />

      <ConfirmDialog open={confirmDiscard} onClose={() => setConfirmDiscard(false)}
        title={tr("ยังไม่บันทึก", "Unsaved")} message={tr("ออกโดยไม่บันทึกหรือไม่?", "Leave without saving?")}
        confirmText={tr("ออก", "Leave")} cancelText={tr("อยู่ต่อ", "Stay")} onConfirm={discard} variant="danger" />

      <ConfirmDialog open={coverDeleteOpen} onClose={() => setCoverDeleteOpen(false)}
        title={tr("ลบรูป", "Delete image")}
        message={tr("ลบรูปนี้ออกจากรายการ? ไฟล์จะถูกย้ายไปถังขยะ แล้วลบถาวรอัตโนมัติภายหลัง (กู้คืนได้ก่อนถูกลบ)",
                    "Remove this image? The file goes to trash and is deleted for good later (restorable until then)")}
        confirmText={tr("ลบรูป", "Delete image")} cancelText={tr("ยกเลิก", "Cancel")} variant="danger" onConfirm={deleteCover} />

      {/* ✨ AI คิดรายละเอียดสินค้า — ค่าที่เลือกลงฟอร์มเฉย ๆ ต้องกดบันทึกเอง */}
      {aiDetailOpen && editingId && (
        <AiProductDetailModal parentId={editingId} current={form} onClose={() => setAiDetailOpen(false)}
          brandId={(form.brand_id as string | null) ?? null}
          suggestKeyword={String(form.name_th ?? "").trim().split(/\s+/)[0] ?? ""}
          onApply={(vals) => {
            const keys = Object.keys(vals);
            if (keys.length === 0) return;
            // ช่องตัวเลข (ขนาด/น้ำหนัก) ต้องเก็บเป็นตัวเลข ไม่ใช่ข้อความ — ไม่งั้นบันทึกแล้ว type เพี้ยน
            const coerced: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(vals)) {
              const def = effectiveFields.find((f) => f.key === k);
              coerced[k] = def?.type === "number" && typeof v === "string" ? (v === "" ? null : Number(v)) : v;
            }
            setForm((p) => ({ ...p, ...coerced }));
            // โหมดดูไม่มีปุ่มบันทึก → เขียนลงระบบทันที (ไม่งั้นปิดหน้าแล้วหาย)
            //   ข้อความ = ทีละช่องเหมือนแก้ในตาราง · ค่าที่ไม่ใช่ข้อความ (ใส่อะไรได้ = รายการ · ล้างค่า = null) = PATCH ก้อนเดียว
            if (drawerMode === "view" && editingId) {
              void (async () => {
                let ok = 0; let err0 = "";
                const complex = keys.filter((k) => typeof vals[k] !== "string");
                for (const k of keys.filter((x) => typeof vals[x] === "string")) {
                  const e = await onInlineEdit({ id: editingId } as Row, k, String(vals[k] ?? ""));
                  if (e) { if (!err0) err0 = e; } else ok++;
                }
                if (complex.length) {
                  try {
                    const body = Object.fromEntries(complex.map((k) => [k, coerced[k]]));
                    const j = await apiFetch(`${apiBase}${config.apiPath}/${editingId}`, {
                      method: "PATCH", headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ ...body, actor: user?.name }),
                    }).then((r) => r.json());
                    if (j.error) { if (!err0) err0 = String(j.error); }
                    else { ok += complex.length; setRows((prev) => prev.map((r) => (r.id === editingId ? ({ ...r, ...body } as Row) : r))); }
                  } catch (e) { if (!err0) err0 = e instanceof Error ? e.message : String(e); }
                }
                if (ok) flash(tr(`AI เขียนให้และบันทึกแล้ว ${ok} ช่อง`, `AI wrote and saved ${ok} field(s)`));
                if (err0) setFormErr(tr(`บันทึกบางช่องไม่สำเร็จ — ${err0}`, `Some fields didn't save — ${err0}`));
              })();
            } else {
              setDirty(true);
              flash(tr(`ใส่ข้อความจาก AI แล้ว ${keys.length} ช่อง — ตรวจแล้วกดบันทึก`, `Filled ${keys.length} field(s) from AI — review then press Save`));
            }
          }} />
      )}

      <ConfirmDialog open={archiveTarget !== null} onClose={() => setArchiveTarget(null)}
        title={tr("ปิดบัญชี", "Deactivate")}
        message={tr(`ปิดบัญชี "${archiveTarget?.name as string}" ใช่ไหม?`, `Deactivate "${archiveTarget?.name as string}"?`)}
        confirmText={tr("ปิดบัญชี", "Deactivate")} cancelText={tr("ยกเลิก", "Cancel")} variant="danger"
        onConfirm={() => { if (archiveTarget) { void apiFetch(`${apiBase}${config.apiPath}/${archiveTarget.id}?actor=${encodeURIComponent(user?.name ?? "")}`, { method: "DELETE" }).then(() => refreshData()); setArchiveTarget(null); } }} />

      {/* กล่องลบ — เลือกลบชั่วคราว / ลบถาวร (ของกลาง) · portal ไป body: กันเด้ง "หลัง" drawer (Drawer ใช้ portal z-50) */}
      {deleteTarget && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[150] bg-black/40 flex items-center justify-center p-4" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800">{tr("ลบรายการ", "Delete record")}</h3>
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{rowLabel(deleteTarget)}</p>
            </div>
            <div className="p-5 space-y-2">
              <label className={`flex gap-3 items-start p-3 rounded-lg border cursor-pointer ${deleteMode === "soft" ? "border-amber-300 bg-amber-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <input type="radio" name="delmode" checked={deleteMode === "soft"} onChange={() => { setDeleteMode("soft"); setDeleteText(""); }} className="mt-0.5" />
                <div><div className="text-sm font-medium text-slate-800">{tr("🟡 ลบชั่วคราว (แนะนำ)", "🟡 Move to trash (recommended)")}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{tr("ซ่อนจากตาราง แต่ข้อมูลยังอยู่ — กู้คืนได้ภายหลัง", "Hidden from the table but kept — restorable later")}</div></div>
              </label>
              {allowPermanentDelete && <label className={`flex gap-3 items-start p-3 rounded-lg border cursor-pointer ${deleteMode === "hard" ? "border-red-300 bg-red-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <input type="radio" name="delmode" checked={deleteMode === "hard"} onChange={() => setDeleteMode("hard")} className="mt-0.5" />
                <div><div className="text-sm font-medium text-red-700">{tr("🔴 ลบถาวร (กู้คืนไม่ได้)", "🔴 Delete permanently (no undo)")}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{tr("ลบจริงออกจากฐานข้อมูล Supabase — ไม่สามารถกู้คืน", "Really removed from the database — cannot be undone")}</div></div>
              </label>}
              {deleteMode === "hard" && (
                <div className="pt-1">
                  <label className="text-xs text-slate-600">{tr("พิมพ์ ", "Type ")}<code className="px-1 bg-slate-100 rounded text-red-600 font-mono">{tr("ลบ", "DELETE")}</code>{tr(" เพื่อยืนยัน", " to confirm")}</label>
                  <input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoFocus placeholder={tr("ลบ", "DELETE")}
                    className="mt-1 w-full h-9 px-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-red-400" />
                </div>
              )}
              {deleteInfo && (deleteInfo.items.length > 0 || deleteInfo.options.length > 0) && (
                <div className="pt-1 space-y-2">
                  {deleteInfo.items.length > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-[11px] font-medium text-slate-500 mb-1">{tr("สิ่งที่ผูกอยู่กับรายการนี้", "Linked to this record")}</div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {deleteInfo.items.map((it) => (
                          <span key={it.label} className="text-xs text-slate-600">{it.icon} {it.label} <b className="text-slate-800">{it.count}</b></span>
                        ))}
                      </div>
                    </div>
                  )}
                  {deleteInfo.options.map((opt) => (
                    <label key={opt.key} className="flex gap-2 items-start px-1 cursor-pointer">
                      <input type="checkbox" checked={!!deleteOpts[opt.key]} onChange={(e) => setDeleteOpts((p) => ({ ...p, [opt.key]: e.target.checked }))} className="mt-0.5" />
                      <span className="text-xs text-slate-700">{opt.label}</span>
                    </label>
                  ))}
                </div>
              )}
              {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">⚠ {error}</div>}
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} disabled={deleting} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{tr("ยกเลิก", "Cancel")}</button>
              <button onClick={doDelete} disabled={deleting || (deleteMode === "hard" && !CONFIRM_DELETE_WORDS.includes(deleteText.trim().toUpperCase()))}
                className={`h-9 px-5 text-sm font-medium text-white rounded-lg disabled:opacity-50 ${deleteMode === "hard" ? "bg-red-600 hover:bg-red-700" : "bg-amber-500 hover:bg-amber-600"}`}>
                {deleting ? tr("กำลังลบ...", "Deleting...") : deleteMode === "hard" ? tr("ลบถาวร", "Delete permanently") : tr("ลบชั่วคราว", "Delete (temporary)")}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* กลุ่ม C: Field Creator — เพิ่ม column จริงใน Supabase */}
      {fieldCreatorOpen && config.moduleKey && (
        <FieldCreatorModal
          moduleKey={config.moduleKey}
          moduleTitle={config.title}
          onClose={() => setFieldCreatorOpen(false)}
          onCreated={() => { void refreshRegistry(); refreshData(); }}
        />
      )}

      {/* กลุ่ม B: Layout Editor — Tab/Section/columns */}
      {layoutEditorOpen && config.moduleKey && (
        <LayoutEditorModal
          moduleKey={config.moduleKey}
          moduleTitle={config.title}
          layout={registryLayout}
          sections={sectionsForLayout}
          onClose={() => setLayoutEditorOpen(false)}
          onSaved={() => { void refreshRegistry(); }}
        />
      )}

      {/* 📝 ออก/สลับโหมดลงรายละเอียดตอนยังไม่บันทึก → ถามก่อน */}
      <ConfirmDialog open={modeExitTarget !== undefined} onClose={() => setModeExitTarget(undefined)} onConfirm={discardModeAndGo}
        title={tr("คุณมีข้อมูลที่ยังไม่ได้บันทึก", "You have unsaved changes")}
        message={tr("ต้องการออกโดยไม่บันทึกหรือไม่? (ช่องที่แก้ในโหมดนี้จะกลับเป็นค่าเดิม)", "Leave without saving? (fields changed in this mode go back to their old values)")}
        confirmText={tr("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={tr("อยู่ต่อ", "Stay")} variant="danger" />

      {/* 📝 ตั้งค่าโหมดลงรายละเอียด (แอดมิน) — เปิดจากปุ่มโหมดในป๊อปรายการ */}
      {modeSettingsOpen && config.moduleKey && (
        <ERPModal open onClose={() => { setModeSettingsOpen(false); setModeSettingsDirty(false); }} size="xl" storageKey="entry-mode-settings"
          title={tr(`📝 ตั้งค่าโหมดลงรายละเอียด — ${config.title}`, `📝 Entry mode settings — ${config.title}`)}
          description={tr("แต่ละโหมดเลือกได้ว่าต้องลงช่องไหน (ต้องมี/แนะนำ) + คำแนะนำของแต่ละช่อง", "Pick which fields each mode needs (required/recommended) + a tip per field")}
          hasUnsavedChanges={modeSettingsDirty}>
          <EntryModeSettings moduleKey={config.moduleKey} modes={allEntryModes} isDefault={!Array.isArray(entryModesRaw)}
            fields={modeSettingFields} familyFilter={familyM2mFields.length > 0} canEdit={canEditModes} actor={user?.name}
            onDirtyChange={setModeSettingsDirty} onSaved={() => void refreshRegistry()} />
        </ERPModal>
      )}

      {/* F11B: Studio v1 — drag-drop layout builder (full-screen) · portal ทับ drawer (z-200) กัน stacking-context บีบ z-60 ให้จมใต้ layout */}
      {studioOpen && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[200]">
        <StudioPanel
          moduleLabel={config.title}
          moduleKey={config.moduleKey}
          tableId={config.tableId}
          extraTabs={(config.extraTabs ?? []).map(({ key, label, icon, inTab }) => ({ key, label, icon, inTab }))}
          layout={registryLayout}
          sampleRows={rows.slice(0, 5) as Record<string, unknown>[]}
          searchSample={async (q: string) => {
            try {
              const url = `${apiBase}${config.apiPath}?limit=10&include_inactive=true${q ? `&search=${encodeURIComponent(q)}` : ""}`;
              const j = await apiFetch(url).then((r) => r.json());
              return ((j.data ?? []) as Row[]).map((r) => ({ id: String(r.id), label: String(r.code ?? r.name_th ?? r.name ?? r.id) }));
            } catch { return []; }
          }}
          loadSample={async (id: string) => {
            try {
              const j = await apiFetch(`${apiBase}${config.apiPath}/${id}`).then((r) => r.json());
              if (!j.data) return null;
              await ensureRelatedMaps([j.data as Row]);
              return enrichRelated([j.data as Row])[0] as Record<string, unknown>;
            } catch { return null; }
          }}
          fields={effectiveFields
            .filter((f) => f.fieldId)
            .map<StudioField>((f) => ({
              fieldId:    f.fieldId,
              key:        f.key,
              // ค่าดิบเสมอ — ถ้าส่ง f.label (แปลแล้ว) ไป ตอนอยู่โหมด EN แล้วกดบันทึก
              // ข้อความอังกฤษจะถูกเขียนทับช่องชื่อไทย และชื่ออังกฤษเดิมจะหายไป
              label:      f.labelTh ?? f.label,
              labelEn:    f.labelEn ?? "",
              groupKey:   f.groupKey ?? "other",
              order:      f.order ?? 999,
              type:       f.type,
              isVisible:  f.isVisible ?? false,   // F23: column toggle
              width:      f.width,                // ความกว้างคอลัมน์ (ลากปรับใน Studio preview)
              showInForm: f.showInForm ?? false,  // F23: form toggle
              inlineEditable: f.inlineEditable ?? false,  // ⚡ quick edit toggle
              bulkEditable: f.bulkEditable ?? false,      // ∑ bulk edit toggle
              // ตั้งค่า field (styling)
              formSpan:    f.formSpan ?? 1,
              helpText:    f.helpText ?? "",
              placeholder: f.placeholder ?? "",
              required:    f.required ?? false,
              editable:    !f.readonly,
              defaultValue: (f.defaultValue as string | null) ?? "",
              uiStyle:     f.uiStyle ?? {},
              // สกุลเงิน (ค่าดิบจาก options — ไม่เอาค่า default THB ที่เติมตอน render)
              currency:      (f.optionsRaw?.currency as string) ?? "",
              currencyField: (f.optionsRaw?.currency_field as string) ?? "",
              optionsRaw:    f.optionsRaw ?? {},
            }))}
          onClose={() => { setStudioOpen(false); void refreshRegistry(); }}
          onSaved={() => { setStudioOpen(false); void refreshRegistry(); }}
          entryModesTab={config.moduleKey ? (
            <EntryModeSettings moduleKey={config.moduleKey} modes={allEntryModes} isDefault={!Array.isArray(entryModesRaw)}
              fields={modeSettingFields} familyFilter={familyM2mFields.length > 0} canEdit={canEditModes} actor={user?.name}
              onSaved={() => void refreshRegistry()} />
          ) : undefined}
        />
        </div>,
        document.body,
      )}

      {/* กดค่า relation (เช่น Brand/Category) → เปิด "drawer เก่าตัวจริง" ของโมดูลปลายทาง (เปิดด้วย moduleKey อย่างเดียว) */}
      {peek && (
        <MasterRecordDrawer key={`${peek.moduleKey}|${peek.id}`} moduleKey={peek.moduleKey} recordId={peek.id} onClose={() => setPeek(null)} />
      )}
    </Wrap>
    </TabPrefScope.Provider>
  );
}

// ============================================================
// MasterRecordDrawer — เปิด "drawer เก่าตัวจริง" ของ MasterCRUD เดี่ยวๆ (ไม่ต้องมีตาราง)
// ใช้จากที่อื่น (เช่น SKU browser, การ์ด) → ได้ drawer หน้าตา/ความสามารถเดียวกับหน้า master เป๊ะ
// ============================================================
// ชื่อโมดูลสวยๆ จาก moduleKey (fallback ตอนไม่ส่ง title) เช่น "parent-skus-v2" → "Parent Skus"
function prettifyModuleKey(k: string): string {
  return k.replace(/-v\d+$/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim() || k;
}

export function MasterRecordDrawer({
  moduleKey, recordId, onClose, onChanged, startInEdit, createDefaults, createTitle,
  apiPath, apiBase, title, icon, mediaGallery, permissions, extraRowActions, cellRenderers, navIds,
  formRenderers, fileAttachments, entryMode, initialTab, configExtra, focusTarget,
}: {
  moduleKey: string;
  recordId: string | null;        // null = สร้างใหม่
  onClose: () => void;
  onChanged?: () => void;
  startInEdit?: boolean;          // เปิดมาในโหมดแก้เลย
  createDefaults?: MasterCRUDConfig["createDefaults"];
  createTitle?: string;
  // ออปชัน — ถ้าไม่ส่ง เดาจาก moduleKey (apiPath=moduleKey, ชื่อ=prettify, สิทธิ์=ด่าน API คุม)
  apiPath?: string;
  apiBase?: string;
  title?: string;
  icon?: string;
  mediaGallery?: MasterCRUDConfig["mediaGallery"];
  permissions?: MasterCRUDConfig["permissions"];
  extraRowActions?: MasterCRUDConfig["extraRowActions"];
  cellRenderers?: MasterCRUDConfig["cellRenderers"];
  navIds?: string[];
  formRenderers?: MasterCRUDConfig["formRenderers"];
  fileAttachments?: MasterCRUDConfig["fileAttachments"];
  /** 📝 เปิดแล้วเข้าโหมดลงรายละเอียดนี้เลย (key ของโหมด · ว่าง = หน้าปกติ) — ◀ ▶ ไปรุ่นอื่นยังอยู่ในโหมดเดิม */
  entryMode?: string | null;
  /** 🎯 เปิดแล้วพาไปแท็บ/ช่องนี้ + ใส่เคอร์เซอร์ + กะพริบ (lib/field-focus · เช่น กดข้อที่ขาดในแถบความพร้อมงาน) */
  focusTarget?: FieldFocusTarget | null;
  /** เปิดมาที่แท็บนี้เลย (key ของแท็บ เช่น "platforms") — ไม่มีแท็บนี้/ซ่อนไว้ = แท็บแรกตามปกติ */
  initialTab?: string;
  /**
   * ค่าตั้งเพิ่มของโมดูล (ทับค่าที่ drawer เดาเอง) — ให้ drawer ที่เปิดจากหน้าอื่นหน้าตาเหมือนหน้าโมดูลจริง
   * เช่น หน้าหนี้เปิดสัญญาเงินกู้ → ส่ง recordSections / sectionActions / mediaGallery ชุดเดียวกับหน้า /loan-contracts
   * ⚠️ ควร useMemo ฝั่งผู้เรียก (ค่าใหม่ทุกรอบ = drawer ประกอบ config ใหม่ทุกรอบ)
   */
  configExtra?: Partial<MasterCRUDConfig>;
}) {
  const { user } = useAuth();
  // ฝากแท็บไว้ก่อน LayoutTabs โผล่ (ข้อมูลยังโหลด) — LayoutTabs หยิบไปใช้ตอนมีแท็บนั้นแล้ว
  useEffect(() => { if (initialTab) requestFormTab(moduleKey, initialTab); }, [moduleKey, recordId, initialTab]);
  const actor = user?.name ?? user?.email ?? undefined;
  const config: MasterCRUDConfig = useMemo(() => {
    // สินค้า (Parent/SKU) → ใช้แกลเลอรี "รูปสินค้า" อัตโนมัติทุกที่ที่เปิด drawer (ของกลาง) แม้ผู้เรียกไม่ได้ส่งมา
    const productEntity = moduleKey === "parent-skus-v2" ? "parent_skus_v2" : moduleKey === "skus-v2" ? "skus_v2" : null;
    const mg: MasterCRUDConfig["mediaGallery"] = mediaGallery
      ? { ...mediaGallery, layout: mediaGallery.layout ?? (productEntity ? "gallery" : undefined) }
      : (productEntity ? { entityType: productEntity, title: tr("รูปสินค้า", "Product images"), maxItems: 9, imageOnly: true, layout: "gallery" } : undefined);
    return {
      apiBase: apiBase ?? "/api/master-v2/",
      // v2 API รับ moduleKey ตรงๆ ได้ ยกเว้นสินค้า: entity ที่มี join ครบชื่อ "skus"/"parent-skus"
      // (ส่ง "skus-v2" จะตกไปทาง generic → ไม่มี join ชื่อ Parent/ร้าน/หน่วย และค่าบางช่องหาย)
      apiPath: apiPath ?? (moduleKey === "skus-v2" ? "skus" : moduleKey === "parent-skus-v2" ? "parent-skus" : moduleKey),
      moduleKey, tableId: `embed-${moduleKey}`,
      title: title ?? createTitle ?? prettifyModuleKey(moduleKey),
      icon, activeField: "is_active", serverMode: true,
      permissions: permissions ?? { view: "products.view", create: "products.create", edit: "products.edit" },
      // ✨ ปุ่ม "ให้ AI คิดรายละเอียดสินค้า" — ต้องเปิดที่นี่ด้วย เพราะ drawer สร้าง config เอง
      // (ไม่ได้ใช้ CONFIG ของหน้า /master/parent-skus) ซึ่งเป็นทางที่ผู้ใช้เปิดจริงจากหน้าแท็ก/การ์ด
      aiProductDetail: moduleKey === "parent-skus-v2",
      // 📋 "คัดลอกจากรุ่นอื่น" บนแถบเครื่องมือ (ทุกกลุ่ม + ตารางเทียบ) — Parent SKU (ต้องตั้งที่นี่ด้วยเหมือน aiProductDetail)
      copyFromRecordToolbar: moduleKey === "parent-skus-v2",
      toolbarExtra: moduleKey === "parent-skus-v2" ? parentSkuToolbarExtra() : undefined,
      // 📋 "คัดลอกจากตัวอื่น" รายกลุ่มฟิลด์ — เปิดให้ทุกโมดูลที่เปิดผ่าน drawer (ยังไม่บันทึกจนกด "บันทึก")
      copyFromRecord: true,
      mediaGallery: mg, extraRowActions, cellRenderers, createDefaults,
      // ช่อง "หมวดกลางสำหรับลงขาย" — ใช้ picker ของกลางที่ค้นหาได้ + เพิ่มหมวดใหม่พร้อมจับคู่ร้านในตัว
      // ต้องตั้งที่นี่ด้วย เพราะ drawer ประกอบ config เอง ไม่ได้ใช้ของหน้า /master/parent-skus
      // ถ้าไม่ตั้ง ปุ่ม "+ เพิ่มใหม่" จะเปิดฟอร์มดิบที่ต้องกรอกรหัสหมวดของแต่ละแพลตฟอร์มเอง (ไม่มีใครรู้รหัส)
      formRenderers: productEntity
        ? {
            // Parent SKU (มี id แล้ว) → ใต้ช่องมีกล่อง 🌐 หมวดบนเว็บ (แก้หมวดเว็บแต่ละร้านได้ตรงนี้)
            platform_category_id: ({ value, onChange, disabled, recordId }) => (
              <>
                <CentralCategoryPicker value={(value as string) || null} onChange={(id) => onChange(id)} disabled={disabled} placeholder={tr("— เลือกหมวดกลาง —", "— select central category —")}
                  webParentId={moduleKey === "parent-skus-v2" ? recordId : null} />
                {/* Parent ใหม่ต้องเลือก (lib/create-required · API กลางตรวจซ้ำ) */}
                {moduleKey === "parent-skus-v2" && !recordId && !value && <p className="text-[11px] text-red-500 mt-0.5">{tr("* ต้องเลือกก่อนสร้าง (ใช้เลือกเช็กลิสต์รูปถ่าย + หมวดตอนลงร้าน)", "* Required to create (used for the photo checklist and shop categories)")}</p>}
              </>
            ),
            ...(moduleKey === "parent-skus-v2"
              ? {
                fits: ({ value, onChange, disabled }: { value: unknown; onChange: (v: unknown) => void; disabled: boolean }) => <ParentFitField mode="edit" value={value} onChange={onChange} canEdit={!disabled} />,
                highlights: ({ value, onChange, disabled }: { value: unknown; onChange: (v: unknown) => void; disabled: boolean }) => <ParentHighlightField mode="edit" value={value} onChange={onChange} canEdit={!disabled} />,
                compartments: ({ value, onChange, disabled, recordId, form }: { value: unknown; onChange: (v: unknown) => void; disabled: boolean; recordId: string | null; form: Record<string, unknown> }) => <ParentCompartmentsField mode="edit" value={value} onChange={onChange} canEdit={!disabled} recordId={recordId} form={form} />,
              }
              : {}),
            ...(formRenderers ?? {}),
          }
        : formRenderers,
      detailRenderers: productEntity
        ? {
            platform_category_id: ({ value, recordId }) => (
              <InlineCentralCategoryPicker recordId={recordId} value={(value as string) || null}
                apiPath={moduleKey === "parent-skus-v2" ? "parent-skus" : "skus"} />
            ),
            ...(moduleKey === "parent-skus-v2" ? {
              fits: ({ value, recordId, editable, onSaved }: { value: unknown; recordId: string | null; editable: boolean; onSaved?: (v: unknown) => void }) => <ParentFitField mode="view" value={value} recordId={recordId} canEdit={editable} onSaved={onSaved} />,
              highlights: ({ value, recordId, editable, onSaved }: { value: unknown; recordId: string | null; editable: boolean; onSaved?: (v: unknown) => void }) => <ParentHighlightField mode="view" value={value} recordId={recordId} canEdit={editable} onSaved={onSaved} />,
              compartments: ({ value, recordId, editable, onSaved, form }: { value: unknown; recordId: string | null; editable: boolean; onSaved?: (v: unknown) => void; form: Record<string, unknown> }) => <ParentCompartmentsField mode="view" value={value} recordId={recordId} canEdit={editable} onSaved={onSaved} form={form} />,
            } : {}),
          }
        : undefined,
      // ไฟล์แนบ: ผู้เรียกส่ง fileAttachments มาได้ตรงๆ (เช่น payroll พนักงาน) · fallback = สินค้า (Parent/SKU)
      fileAttachments: fileAttachments ?? (productEntity ? { entityType: productEntity, title: tr("ไฟล์แนบ", "Attachments"), storage: "drive" } : undefined),
      // Parent SKU → ช่องใหญ่ "รูปตัดพื้น (PNG)" ใต้รูปสินค้า (ชุดกลางเดียวกับหน้า /master/parent-skus)
      sidePngSlots: moduleKey === "parent-skus-v2" ? parentSkuPngSlots() : undefined,
      // Parent SKU → ช่อง "รูป Description" ในฟอร์ม (เหมือนหน้า master page โดยตรง)
      extraFormSection: moduleKey === "parent-skus-v2"
        ? ({ recordId, readonly }) => <><ParentDescriptionImages parentId={recordId} readonly={readonly} actor={actor} /><div className="mt-4"><ProductSampleImages kind="parent" recordId={recordId} /></div></>
        : moduleKey === "skus-v2"
        ? ({ recordId }) => <ProductSampleImages kind="sku" recordId={recordId} />
        : undefined,
      // Parent SKU → แท็บ "🛍 เว็บไซต์" · SKU → แท็บ "🏪 ร้านที่จำหน่าย" (ของกลาง: โผล่ทุก drawer SKU ไม่ว่าเปิดจากตาราง/แท็ก/การ์ด)
      ...(moduleKey === "parent-skus-v2" ? { fieldLangDefault: PARENT_SKU_FIELD_LANG_DEFAULT } : {}),
      extraTabs: moduleKey === "parent-skus-v2"
        ? parentSkuExtraTabs()   // ชุดกลาง — ตรงกับหน้า /master/parent-skus (components/master-crud/parent-sku-extra-tabs)
        : moduleKey === "skus-v2"
        ? [
            // ฝังอยู่ในแท็บ "ราคา" (ข้อมูลซื้อทั้งหมดอยู่ที่เดียว) — ดู inTab ใน LayoutTabs
            { key: "suppliers", label: tr("ร้านที่จำหน่าย + ราคาซื้อ", "Suppliers + buying price"), icon: "🏪", inTab: "tab_ราคา", render: ({ recordId }) => recordId
              ? <div className="pt-1 space-y-3"><SkuSupplierList skuId={recordId} defaultOpen /><SkuTaobaoSource skuId={recordId} /></div>
              : <div className="p-3 text-sm text-slate-400">{tr("บันทึกสินค้าก่อน แล้วค่อยเพิ่มร้านที่จำหน่าย", "Save the product first, then add suppliers")}</div> },
            // ฝังท้ายแท็บ "BOM (สูตรผลิต)" — ย้อนกลับว่าของชิ้นนี้ไปอยู่ในสูตรของใครบ้าง
            { key: "bom_where_used", label: tr("ใช้ในสูตรของสินค้าอื่น", "Used in other products' BOM"), icon: "🔎", inTab: "bom", render: ({ recordId }) => recordId
              ? <div className="pt-1"><BomWhereUsed skuId={recordId} /></div>
              : null },
            // 🎨 ชิ้นนี้อยู่บนแผ่น Swatch ไหน — แปะท้ายแท็บ "ความสัมพันธ์" (ไม่มี = ไม่โชว์)
            { key: "swatch_links", label: tr("อยู่บนแผ่น Swatch", "On swatch sheets"), icon: "🎨", inTab: "relations", render: ({ recordId }) => recordId
              ? <div className="pt-2"><SkuSwatchLinks skuId={recordId} /></div>
              : null },
            // 📜 ประวัติซื้อ-ขาย — แท็บของตัวเอง (PO/ใบขอซื้อ + ใบขาย/ใบเสนอราคา ของ SKU นี้)
            { key: "trade_history", label: tr("ประวัติซื้อ-ขาย-ผลิต", "Buy / sell / production history"), icon: "📜", render: ({ recordId }) => recordId
              ? <div className="p-3"><SkuTradeHistory skuId={recordId} /></div>
              : <div className="p-3 text-sm text-slate-400">{tr("บันทึกสินค้าก่อน แล้วประวัติจะมาแสดงที่นี่", "Save the product first — history shows up here")}</div> },
          ]
        : undefined,
      ...(configExtra ?? {}),
    };
  }, [apiBase, apiPath, moduleKey, title, createTitle, icon, permissions, mediaGallery, extraRowActions, cellRenderers, createDefaults, actor, formRenderers, fileAttachments, configExtra]);

  // ผูก drawer กับปุ่มย้อนกลับเบราว์เซอร์ (ของกลาง): กด Back ปิด drawer ทีละชั้น ไม่หลุดออกจากหน้า
  // ปุ่มปิด/Esc/แตะนอก → requestClose() (วิ่งผ่านประวัติ) → ปิดชั้นบนสุด
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;
  // ปิดแล้ว "ให้หน้าที่เปิด drawer โหลดใหม่ทุกครั้ง" (ของกลาง · เจ้าของขอ 2026-11-03) — onChanged เดิมดังแค่ตอนกดบันทึกฟอร์ม
  // แต่ใน drawer มีหลายอย่างที่บันทึกเองทันที (รูป · SKU ลูก · แท็บแพลตฟอร์ม/เว็บ · AI/แปล) → หน้าข้างล่างเคยค้างของเก่า
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  const closeAndRefresh = () => { onCloseRef.current(); onChangedRef.current?.(); };
  const histRef = useRef<DrawerHistoryHandle | null>(null);
  useEffect(() => {
    const h = pushDrawerHistory(() => closeAndRefresh());
    histRef.current = h;
    return () => h.dispose();
  }, []);
  const handleClose = useCallback(() => {
    if (histRef.current) histRef.current.requestClose();
    else closeAndRefresh();
  }, []);

  return <MasterCRUDPage config={config} embedded={{ recordId, navIds, onClose: handleClose, onChanged, startInEdit, entryMode, focusTarget }} />;
}

// ============================================================
// QuickEditCell — แก้ค่าเร็วในหน้า detail (view mode) บันทึกทันที
// ============================================================
function QuickEditCell({ field, value, onSave, siblingValues, autoOpen, onDone }: { field: FieldDef; value: unknown; onSave: (v: string) => Promise<string | null>; siblingValues?: Record<string, unknown>; autoOpen?: boolean; onDone?: () => void }) {
  // autoOpen = มาจากดับเบิลคลิก → เปิดช่องแก้ทันที (ไม่ต้องกดซ้ำ)
  const [editing, setEditing] = useState(!!autoOpen);
  const [val, setVal] = useState(autoOpen ? (value == null ? "" : String(value)) : "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const commit = async (newVal: string) => {
    setSaving(true); setErr(null);
    const e = await onSave(newVal);
    setSaving(false);
    if (e) { setErr(e); return; }
    setEditing(false);
    onDone?.();
  };

  // relation: แก้ inline ด้วย picker (เลือกแล้วบันทึกทันที)
  if (field.type === "relation" && field.relationConfig) {
    return (
      <div className="w-full">
        <RelationPicker
          value={(value as string) || null}
          onChange={(val) => commit(val ?? "")}
          config={field.relationConfig}
          siblingValues={siblingValues ?? {}}
        />
        {err && <span className="text-[10px] text-red-500">{err}</span>}
      </div>
    );
  }

  if (field.type === "boolean") {
    return (
      <button type="button" disabled={saving} onClick={() => commit(value ? "false" : "true")}
        className="inline-flex items-center gap-1.5 text-sm group">
        <span className={`w-1.5 h-1.5 rounded-full ${value ? "bg-emerald-500" : "bg-slate-300"}`} />
        <span className={value ? "text-emerald-600" : "text-slate-400"}>{value ? tr("เปิด", "On") : tr("ปิด", "Off")}</span>
        <span className="text-[10px] text-blue-400 opacity-0 group-hover:opacity-100">{tr("✎ แตะเพื่อสลับ", "✎ Tap to toggle")}</span>
        {err && <span className="text-[10px] text-red-500 ml-1">{err}</span>}
      </button>
    );
  }

  if (!editing) {
    const empty = value == null || value === "";
    const isArea = field.type === "textarea";
    // คลิกได้เต็มความกว้างช่อง (ตาม span) + ถ้าว่างก็ยังกดเพิ่มได้
    return (
      <button type="button" onClick={() => { setVal(value == null ? "" : String(value)); setEditing(true); }}
        className={`block w-full text-left text-sm rounded px-2 py-1 -mx-2 border border-transparent hover:border-blue-200 hover:bg-blue-50/60 group ${empty ? "text-slate-300 italic" : "text-slate-800"}`}>
        <span className="flex items-start gap-1 max-w-full">
          <span className={`flex-1 ${isArea ? "whitespace-pre-wrap break-words" : "truncate"}`}>{empty ? tr("คลิกเพื่อเพิ่มข้อมูล", "Click to add") : (field.optionLabels?.[String(value)] || String(value))}</span>
          <span className="text-[10px] text-blue-400 opacity-0 group-hover:opacity-100 flex-shrink-0">✎</span>
        </span>
      </button>
    );
  }

  // ช่องแก้กว้างเต็มช่อง (ตามจำนวนคอลัมน์ที่ตั้งให้ field)
  const inputCls = "w-full h-8 px-2 text-sm border border-blue-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500";
  return (
    <div className="flex items-start gap-1 w-full">
      {field.type === "select" && field.options ? (
        <select autoFocus value={val} disabled={saving} onChange={(e) => setVal(e.target.value)} onBlur={() => commit(val)} className={`${inputCls} bg-white`}>
          <option value="">—</option>
          {field.options.map((o) => <option key={o} value={o}>{field.optionLabels?.[o] || o}</option>)}
        </select>
      ) : field.type === "textarea" ? (
        <textarea autoFocus value={val} disabled={saving} rows={4}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { setEditing(false); onDone?.(); } }}
          onBlur={() => commit(val)}
          className="w-full px-2 py-1.5 text-sm border border-blue-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
      ) : field.type === "number" && (field.currencyCode || field.currencyField) ? (
        /* ฟิลด์เงิน → ช่องกลาง MoneyInput (โชว์ลูกน้ำขณะพิมพ์) */
        <MoneyInput autoFocus value={val} disabled={saving}
          onChange={(raw) => setVal(raw)}
          onKeyDown={(e) => { if (e.key === "Enter") commit(val); if (e.key === "Escape") { e.preventDefault(); setEditing(false); onDone?.(); } }}
          onBlur={(raw) => commit(raw)} className={`${inputCls} tabular-nums`} />
      ) : (
        <input autoFocus type={field.type === "number" ? "number" : "text"} value={val} disabled={saving}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") commit(val); if (e.key === "Escape") { setEditing(false); onDone?.(); } }}
          onBlur={() => commit(val)} className={inputCls} />
      )}
      {saving && <span className="text-[10px] text-slate-400">…</span>}
      {err && <span className="text-[10px] text-red-500">{err}</span>}
    </div>
  );
}

// ============================================================
// FormSections — Sprint 7: group fields by groupKey + collapsible
// ============================================================

// กลุ่ม B: คลาส grid ต่อจำนวน column (static string → Tailwind ไม่ purge)
const COLS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

// ความกว้าง field บนกริด 12 ช่อง: ใช้ ui_style.gw (1-12) ถ้ามี ; ไม่งั้นแปลงจาก span/คอลัมน์เดิม (คงหน้าตาเดิม)
function gw12(f: { uiStyle?: Record<string, unknown>; formSpan?: number; type?: string }, cols: number): number {
  const g = Number((f.uiStyle ?? {}).gw);
  if (g >= 1 && g <= 12) return Math.round(g);
  const c = cols || 2;
  const eff = (f.formSpan && f.formSpan > 1) ? f.formSpan : ((f.type === "textarea" || f.type === "image") && c > 1 ? c : 1);
  return Math.max(1, Math.min(12, Math.round((12 * Math.min(eff, c)) / c)));
}

// คำอธิบายสูตร/คำนวณ (tooltip ภาษาคน) สำหรับ computed / readonly-ที่มี help text
function fieldHelpTip(f: FieldDef): string | null {
  if (f.type === "computed") {
    const auto = tr("ช่องคำนวณอัตโนมัติ", "Calculated automatically");
    if (f.textCompute) return textComputeDescribe(f.textCompute, f.textComputeCfg) ?? auto;
    if (f.formula) return tr(`คำนวณอัตโนมัติจากสูตร: ${f.formula}`, `Calculated from formula: ${f.formula}`);
    return auto;
  }
  return f.helpText ?? null;
}
function InfoTip({ tip }: { tip: string }) {
  return <span title={tip} className="ml-1 text-[11px] text-slate-300 hover:text-blue-500 cursor-help align-middle">ⓘ</span>;
}

// ปุ่มสลับภาษารายช่อง TH | EN ข้างหัวข้อ (เฉพาะช่องที่ตั้งคู่อังกฤษ ui_style.lang_en) · จุดเขียว = มีภาษาอังกฤษแล้ว
//   ภาษาเพิ่ม (ญี่ปุ่น ฯลฯ) ตามทะเบียน lib/record-translations — ช่องไทยตั้ง ui_style.lang_<ภาษา>
/** จุดส้ม = ไทยแก้แล้ว แต่ภาษานี้ยังเป็นคำแปลเดิม */
const staleHint = () => tr("ไทยแก้แล้ว แต่ภาษานี้ยังเป็นคำแปลเดิม", "Thai was edited, but this is still the old translation");
function StaleDot() {
  return <span role="img" aria-label={staleHint()} title={staleHint()} data-lang-stale className="ml-1 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle" />;
}
function LangPill({ mode, langs, filled, stale = {}, onChange }: { mode: string; langs: string[]; filled: Record<string, boolean>; stale?: Record<string, boolean>; onChange: (m: string) => void }) {
  return (
    <span className="ml-1.5 inline-flex align-middle overflow-hidden rounded border border-slate-200 text-[10px] font-semibold leading-none" data-lang-pill>
      {langs.map((m, i) => (
        <button key={m} type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onChange(m); }}
          title={m === "th" ? tr("ดูช่องนี้เป็นภาษาไทย", "Show this field in Thai") : filled[m] ? tr(`ดูช่องนี้เป็น${langName(m)}`, `Show this field in ${langName(m)}`) : tr(`ดูช่องนี้เป็น${langName(m)} (ยังว่าง)`, `Show this field in ${langName(m)} (empty)`)}
          className={`px-1.5 py-[3px] ${i > 0 ? "border-l border-slate-200" : ""} ${mode === m ? "bg-indigo-50 text-indigo-700" : "bg-white text-slate-400 hover:text-slate-600"}`}>
          {m === "th" ? "TH" : m === "en" ? "EN" : langShort(m)}
          {m !== "th" && (stale[m] ? <StaleDot /> : <span className={`ml-0.5 ${filled[m] ? "text-emerald-500" : "text-slate-300"}`}>•</span>)}
        </button>
      ))}
    </span>
  );
}

/** ภาษาคู่ที่ระบบรู้จัก (ลำดับปุ่ม) — อังกฤษ + ภาษาเพิ่มจาก lib/record-translations */
const LANG_ORDER: string[] = ["en", ...EXTRA_LANGS.map((l) => l.code)];
/** ช่องนี้มีคู่ภาษาไหนบ้าง (ui_style.lang_en / lang_ja …) */
function langPairsOf(f: { uiStyle?: Record<string, unknown> }): string[] {
  const us = (f.uiStyle ?? {}) as Record<string, unknown>;
  return LANG_ORDER.filter((l) => !!us[`lang_${l}`]);
}
/** ชื่อภาษาในประโยค (ภาษาไทย/อังกฤษตามหน้าจอ) */
function langName(code: string): string {
  if (code === "th") return tr("ภาษาไทย", "Thai");
  if (code === "en") return tr("ภาษาอังกฤษ", "English");
  const x = EXTRA_LANGS.find((l) => l.code === code);
  return x ? tr(`ภาษา${x.labelTh}`, x.aiTarget) : code;
}
/** ชื่อสั้นบนปุ่ม: ไทย / EN / 日本語 */
function langShort(code: string): string {
  if (code === "th") return tr("ไทย", "TH");
  if (code === "en") return "EN";
  return EXTRA_LANGS.find((l) => l.code === code)?.label ?? code.toUpperCase();
}
/** ป้ายภาษาเล็กข้างหัวข้อช่อง (โหมดดูคู่กัน) */
function LangTag({ lang }: { lang: string }) {
  return <span className="ml-1.5 inline-flex rounded bg-slate-100 px-1.5 py-[2px] align-middle text-[10px] font-semibold leading-none text-slate-500">{langShort(lang)}</span>;
}

// ไอคอนหมวด — รองรับ emoji หรือรูปอัปโหลด "r2:<key>"
function sectionIconNode(icon?: string | null): React.ReactNode {
  if (!icon) return null;
  if (icon.startsWith("r2:")) return <img src={`/api/r2-image?key=${encodeURIComponent(icon.slice(3))}`} alt="" className="w-4 h-4 object-contain inline-block align-[-2px]" />;
  // ไอคอนกลาง (components/icon): อีโมจิเดิม → ไอคอนเส้น/มีสี ตามโหมดที่แอดมินตั้ง (เจ้าของขอ 2026-11-12 "icon แบบเส้น")
  return <Icon value={icon} size={16} className="shrink-0" />;
}

// ปุ่มคัดลอกค่า field (เปิดผ่าน ui_style.copyable ใน Studio)
function CopyValueBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" title={tr("คัดลอกค่า", "Copy value")}
      onClick={(e) => { e.stopPropagation(); try { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200); } catch { /* ignore */ } }}
      className={`text-xs shrink-0 ${done ? "text-emerald-600" : "text-slate-300 hover:text-blue-600"}`}>
      {done ? "✓" : "⧉"}
    </button>
  );
}

/** จัด field เป็น Map<group_key, FieldDef[]> (sort ตาม order) */
function groupByKey(fields: FieldDef[]): Map<string, FieldDef[]> {
  const map = new Map<string, FieldDef[]>();
  for (const f of fields) {
    const k = f.groupKey ?? "other";
    const list = map.get(k) ?? [];
    list.push(f);
    map.set(k, list);
  }
  for (const [, list] of map) list.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  return map;
}

/** กลุ่ม B: render ตาม layout (Tab → Section → columns) ใช้ทั้ง form + detail */
/** ชื่อแท็บ/หัวข้อที่ตั้งในตัวออกแบบหน้า (เก็บไทยอย่างเดียว) → อังกฤษ · ลำดับ: label_en ที่ตั้งไว้ → คำที่รู้จัก → ชื่อหมวดกลาง → ไทยเดิม (2026-12-14) */
const LAYOUT_LABEL_EN: Record<string, string> = {
  "รายละเอียด Platform": "Platform details", "เว็บไซต์": "Website", "แพลตฟอร์ม": "Platforms", "ภาพรวม": "Overview",
  "ปัญหา": "Issues", "ราคา": "Price", "ซื้อ": "Purchasing", "อื่นๆ": "Other", "รายละเอียด": "Details", "สต็อก": "Stock",
  "ขาย": "Sales", "ผลิต": "Production", "ไฟล์": "Files", "รูปภาพ": "Images", "ประวัติ": "History", "ขนาด": "Size",
};
function layoutLabelEn(label: string, labelEn?: string | null): string {
  const th = String(label ?? "").trim();
  if (labelEn && labelEn.trim()) return labelEn.trim();
  if (LAYOUT_LABEL_EN[th]) return LAYOUT_LABEL_EN[th];
  const g = Object.values(GROUP_CONFIG).find((x) => x.label.trim() === th);
  return g ? g.labelEn : th;
}
function localizeLayout(layout: NonNullable<FormLayout>): NonNullable<FormLayout> {
  type L = { label: string; label_en?: string | null };
  return { ...layout, tabs: (layout.tabs ?? []).map((tb) => ({
    ...tb, label: tr(tb.label, layoutLabelEn(tb.label, (tb as L).label_en)),
    sections: (tb.sections ?? []).map((sec) => ({ ...sec, label: tr(sec.label, layoutLabelEn(sec.label, (sec as L).label_en)) })),
  })) };
}

function LayoutTabs({
  layout: rawLayout, byGroup, renderGrid, extraTabs = [], sectionAction,
}: {
  layout: NonNullable<FormLayout>;
  byGroup: Map<string, FieldDef[]>;
  renderGrid: (fields: FieldDef[], columns: number) => React.ReactNode;
  extraTabs?: BoundTab[];
  sectionAction?: (groupKey: string, groupLabel: string, groupFields: FieldDef[]) => React.ReactNode;
}) {
  // ชื่อแท็บ/หัวข้อตามภาษา (สลับภาษา = โหลดหน้าใหม่ → memo ตาม layout พอ)
  const layout = useMemo(() => localizeLayout(rawLayout), [rawLayout]);
  // ซ่อนแท็บที่ไม่มี field จริง (เช่นแท็บ core ฝั่งขวาที่ core ถูกเรนเดอร์แยกซ้ายแล้ว)
  const tabs = (layout.tabs ?? []).filter((t) => !isExtraLayoutTab(t) && t.sections.some((s) => (byGroup.get(s.key)?.length ?? 0) > 0));
  // แท็บพิเศษ (config.extraTabs): ตำแหน่ง/ซ่อน ตามแท็บว่าง "x:<key>" ใน layout (ตั้งในตัวออกแบบหน้า) · ไม่ได้ตั้ง = ต่อท้ายแบบเดิม
  const extraPos = new Map((layout.tabs ?? []).filter(isExtraLayoutTab).map((t) => [extraKeyOf(t), t]));
  const ownTabs = extraTabs.filter((t) => !t.inTab && !extraPos.get(t.key)?.hidden);
  const ordered: ({ kind: "field"; t: NonNullable<FormLayout>["tabs"][number] } | { kind: "extra"; t: BoundTab })[] = [];
  const placed = new Set<string>();
  for (const t of layout.tabs ?? []) {
    if (isExtraLayoutTab(t)) {
      const ex = ownTabs.find((e) => e.key === extraKeyOf(t));
      if (ex && !placed.has(ex.key)) { ordered.push({ kind: "extra", t: ex }); placed.add(ex.key); }
    } else if (tabs.includes(t)) ordered.push({ kind: "field", t });
  }
  // แท็บพิเศษที่ตัวออกแบบหน้ายังไม่ได้วาง: มี after → แทรกต่อจากแท็บนั้น · ไม่มี/หาไม่เจอ → ต่อท้ายสุด
  for (const ex of ownTabs) {
    if (placed.has(ex.key)) continue;
    const at = ex.after ? ordered.findIndex((o) => o.t.key === ex.after || o.t.key === `x:${ex.after}`) : -1;
    if (at >= 0) ordered.splice(at + 1, 0, { kind: "extra", t: ex }); else ordered.push({ kind: "extra", t: ex });
    placed.add(ex.key);
  }
  // 👁 แท็บที่ "ฉัน" ซ่อนไว้ (ต่อคน ต่อโมดูล — lib/form-tab-prefs) · ค่าตั้งต้นของทีมยังมาจากตัวออกแบบหน้า
  const prefScope = useContext(TabPrefScope);
  const [hiddenMine, setHiddenMine] = useUserPref<string[]>(formHiddenTabsKey(prefScope ?? "_"), [], parseHiddenTabs);
  const allKeys = ordered.map((o) => o.t.key);
  const shownKeys = prefScope ? visibleTabKeys(allKeys, hiddenMine) : allKeys;
  const shownOrdered = ordered.filter((o) => shownKeys.includes(o.t.key));
  const orderedKeys = shownOrdered.map((o) => o.t.key);
  const [active, setActive] = useState<string>(orderedKeys[0] ?? "");
  // แท็บที่ฝากไว้ (requestFormTab) — สลับครั้งเดียวเมื่อแท็บนั้นมีแล้ว
  useEffect(() => {
    const want = pendingFormTab.get(prefScope);
    if (!want || !allKeys.includes(want)) return;
    pendingFormTab.delete(prefScope);
    if (hiddenMine.includes(want)) setHiddenMine(hiddenMine.filter((k) => k !== want));
    setActive(want);
  }, [prefScope, allKeys.join("|")]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ฟังคำสั่ง "ไปแท็บ" (gotoFormTab) — แท็บที่ฉันซ่อนไว้ = เปิดกลับให้ด้วย
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ scope: string | null; key: string }>).detail;
      if (!d || d.scope !== prefScope || !allKeys.includes(d.key)) return;
      if (pendingFormTab.get(prefScope) === d.key) pendingFormTab.delete(prefScope);
      if (hiddenMine.includes(d.key)) setHiddenMine(hiddenMine.filter((k) => k !== d.key));
      setActive(d.key);
    };
    window.addEventListener(GOTO_TAB_EVENT, on);
    return () => window.removeEventListener(GOTO_TAB_EVENT, on);
  }, [prefScope, allKeys.join("|"), hiddenMine.join("|")]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (orderedKeys.length > 0 && !orderedKeys.includes(active)) setActive(orderedKeys[0]);
  }, [orderedKeys.join("|"), active]);   // eslint-disable-line react-hooks/exhaustive-deps
  // 📱 มือถือ: ปัดซ้าย-ขวาตรงเนื้อหา = ไปแท็บถัดไป/ก่อนหน้า (ของกลาง useSwipeNav) · แถบแท็บติดหนึบด้านบนตอนเลื่อน
  const isPhoneTabs = useViewportLayout() === "phone";
  const activeIdx = orderedKeys.indexOf(active);
  // เปลี่ยนแท็บตอนเลื่อนลงไปลึก (แถบแท็บติดหนึบอยู่) → พากลับไปต้นแท็บใหม่ ไม่ค้างกลางหน้า
  const tabsRootRef = useRef<HTMLDivElement>(null);
  const tabsBarRef = useRef<HTMLDivElement>(null);
  const pickTab = (k: string) => {
    setActive(k);
    const root = tabsRootRef.current, bar = tabsBarRef.current;
    if (root && bar && bar.getBoundingClientRect().top - root.getBoundingClientRect().top > 2) root.scrollIntoView({ block: "start" });
  };
  const swipe = useSwipeNav({
    enabled: isPhoneTabs && orderedKeys.length > 1,
    canNext: activeIdx >= 0 && activeIdx < orderedKeys.length - 1,
    canPrev: activeIdx > 0,
    onNext: () => { const k = orderedKeys[activeIdx + 1]; if (k) pickTab(k); },
    onPrev: () => { const k = orderedKeys[activeIdx - 1]; if (k) pickTab(k); },
  });

  const assigned = new Set<string>();
  tabs.forEach((t) => t.sections.forEach((s) => assigned.add(s.key)));
  const leftover: FieldDef[] = [];
  byGroup.forEach((fs, g) => { if (!assigned.has(g)) leftover.push(...fs); });

  // แท็บพิเศษที่ตั้ง inTab → ไม่เป็นแท็บของตัวเอง แต่ไปแปะท้าย "แท็บที่ระบุ" (เช่นตารางร้านที่จำหน่ายอยู่ในแท็บราคา)
  const activeExtra = shownOrdered.some((o) => o.t.key === active) ? ownTabs.find((t) => t.key === active) : undefined;
  const cur = tabs.find((t) => t.key === active && orderedKeys.includes(t.key))
    ?? (activeExtra ? undefined : (tabs.find((t) => orderedKeys.includes(t.key)) ?? tabs[0]));
  if (!cur && !activeExtra) return null;
  const inlineExtras = cur ? extraTabs.filter((t) => t.inTab && t.inTab === cur.key) : [];
  const hiddenCount = ordered.length - shownOrdered.length;

  return (
    <div ref={tabsRootRef}>
      {ordered.length > 1 && (
        <div ref={tabsBarRef} className="flex items-end border-b border-slate-200 max-sm:sticky max-sm:-top-3 max-sm:z-20 max-sm:bg-white">
        <ScrollTabs activeKey={active} className="flex-1 min-w-0">
          {shownOrdered.map((o) => (
            <button key={o.t.key} data-tab-key={o.t.key} type="button" onClick={() => pickTab(o.t.key)}
              className={`flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap border-b-2 transition-colors ${
                o.t.key === active ? "border-orange-500 text-orange-600 font-medium" : "border-transparent text-slate-500 hover:text-slate-700"
              }`}>
              {sectionIconNode(o.t.icon)}<span>{o.t.label}</span>
              {o.kind === "extra" && o.t.count != null && <TabCount n={o.t.count} on={o.t.key === active} />}
            </button>
          ))}
        </ScrollTabs>
        {/* ⚙ เลือกแท็บที่เห็น (เฉพาะตัวเอง) */}
        {prefScope && (
          <Popover align="right" panelClassName="w-60 p-2"
            trigger={(toggle, open) => (
              <button type="button" onClick={toggle} aria-label={tr("เลือกแท็บที่เห็น", "Choose visible tabs")}
                title={tr("เลือกแท็บที่เห็น (เฉพาะตัวคุณ)", "Choose which tabs you see (just for you)")}
                className={`shrink-0 mb-1 ml-1 h-7 px-2 rounded-md text-xs inline-flex items-center gap-1 ${open ? "bg-slate-100 text-slate-700" : "text-slate-400 hover:text-slate-700 hover:bg-slate-50"}`}>
                <Icon name="settings" size={14} />{hiddenCount > 0 && <span className="tabular-nums">{tr(`ซ่อน ${hiddenCount}`, `${hiddenCount} hidden`)}</span>}
              </button>
            )}>
            {() => (
              <div className="text-sm">
                <div className="px-1 pb-1.5 mb-1 border-b border-slate-100 text-[11.5px] text-slate-500">{tr("แท็บที่เห็น — ตั้งเฉพาะตัวคุณ", "Visible tabs — just for you")}</div>
                {ordered.map((o) => {
                  const on = shownKeys.includes(o.t.key);
                  const lastOne = on && shownKeys.length <= 1;
                  return (
                    <label key={o.t.key} className={`flex items-center gap-2 px-1 py-1 rounded hover:bg-slate-50 ${lastOne ? "opacity-60" : "cursor-pointer"}`}>
                      <input type="checkbox" checked={on} disabled={lastOne}
                        onChange={() => setHiddenMine(toggleHiddenTab(allKeys, hiddenMine, o.t.key))} />
                      <span className="truncate">{o.t.label}</span>
                    </label>
                  );
                })}
                {hiddenCount > 0 && (
                  <button type="button" onClick={() => setHiddenMine([])}
                    className="mt-1 w-full text-left px-1 py-1 text-xs text-violet-700 hover:underline">{tr("แสดงทุกแท็บ", "Show all tabs")}</button>
                )}
                <div className="px-1 pt-1.5 mt-1 border-t border-slate-100 text-[11px] text-slate-400">{tr("ลำดับ/ค่าตั้งต้นของทั้งทีม ตั้งที่ตัวออกแบบหน้า", "Team order and defaults are set in the page designer")}</div>
              </div>
            )}
          </Popover>
        )}
        </div>
      )}
      <div ref={swipe.ref} {...(isPhoneTabs ? swipe.bind : {})} style={isPhoneTabs ? swipe.style : undefined}>
      {activeExtra ? (
        <div className="pt-3">{activeExtra.node}</div>
      ) : (
      <div className="pt-3 space-y-4">
        {cur!.sections.map((sec) => {
          const fs = byGroup.get(sec.key) ?? [];
          if (fs.length === 0) return null;
          return (
            <div key={sec.key}>
              <div className="flex items-center gap-2 mb-2">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{sec.label}</h4>
                {sectionAction?.(sec.key, sec.label, fs)}
              </div>
              {renderGrid(fs, sec.columns || 2)}
            </div>
          );
        })}
        {active === tabs[0]?.key && leftover.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">{tr("อื่นๆ", "Other")}</h4>
            {renderGrid(leftover, 2)}
          </div>
        )}
        {/* section พิเศษที่ฝังในแท็บนี้ (inTab) */}
        {inlineExtras.map((t) => (
          <div key={t.key} className="pt-1">
            {t.label && <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2"><span className="inline-flex items-center gap-1">{sectionIconNode(t.icon)}{t.label}</span></h4>}
            {t.node}
          </div>
        ))}
      </div>
      )}
      </div>
    </div>
  );
}

// ช่องที่คัดลอกจากระเบียนอื่นได้ (ปุ่มข้างหัวข้อกลุ่ม + ปุ่มแถบเครื่องมือ "คัดลอกจากรุ่นอื่น") — ค่าเก็บตรงในระเบียน แก้ได้
function isCopyableField(f: FieldDef): boolean {
  return !f.readonly && f.type !== "computed" && f.type !== "image" && f.type !== "one2many" && f.type !== "many2many";
}
// ขอบเขตของค่า "แท็บที่ฉันซ่อน" (= moduleKey/tableId ของ MasterCRUD) — LayoutTabs อ่านผ่าน context ไม่ต้องส่ง prop ผ่าน Form/DetailSections
//   ไม่มี Provider (ใช้ LayoutTabs นอก MasterCRUD) = ไม่มีปุ่มเลือกแท็บ
const TabPrefScope = createContext<string | null>(null);
/** สั่งลิ้นชัก/ฟอร์มกลางของโมดูล scope ให้เปิดแท็บ key (LayoutTabs ฟังอยู่) */
const GOTO_TAB_EVENT = "erp:goto-tab";
export function gotoFormTab(scope: string | null, key: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(GOTO_TAB_EVENT, { detail: { scope, key } }));
}
// แท็บที่ขอไว้ก่อนฟอร์ม/ลิ้นชักจะโหลดเสร็จ (เช่น เปิดลิ้นชักไปแท็บแพลตฟอร์ม) — LayoutTabs หยิบไปครั้งเดียว
const pendingFormTab = new Map<string | null, string>();
/** เหมือน gotoFormTab แต่ "ฝากไว้" ด้วย ถ้าแท็บยังไม่ขึ้น (ลิ้นชักเพิ่งเปิด) จะสลับให้ทันทีที่แท็บนั้นโผล่ */
export function requestFormTab(scope: string | null, key: string): void {
  pendingFormTab.set(scope, key);
  gotoFormTab(scope, key);
}
// แท็บพิเศษที่ผูก ctx แล้ว (พร้อม node) — ใช้ส่งเข้า LayoutTabs
type BoundTab ={ key: string; label: string; icon?: string; node: React.ReactNode; inTab?: string; after?: string; /** ป้ายตัวเลขท้ายชื่อแท็บ (null/undefined = ไม่โชว์) */ count?: number | null };
// แท็บว่างใน layout ที่จำตำแหน่ง/ซ่อน ของแท็บพิเศษ (ตั้งในตัวออกแบบหน้า) — key "x:<key>"
const isExtraLayoutTab = (t: { key: string; extra?: boolean }) => !!t.extra || t.key.startsWith("x:");
const extraKeyOf = (t: { key: string }) => t.key.replace(/^x:/, "");

function FormSections({
  fields, renderField, layout, extraTabs, sectionMode, sectionAction,
}: {
  fields: FieldDef[];
  renderField: (f: FieldDef, maxSpan?: number) => React.ReactNode;
  layout?: FormLayout;
  extraTabs?: BoundTab[];
  /** true = แสดงทุกกลุ่มเรียงลงมาเป็น section (หน้าเดียว เลื่อนดู) แทนแท็บ */
  sectionMode?: boolean;
  /** ปุ่มเสริมข้างหัวข้อกลุ่ม (เช่น "คัดลอกจากตัวอื่น") — ของกลาง ใช้ได้ทุกโมดูล */
  sectionAction?: (groupKey: string, groupLabel: string, groupFields: FieldDef[]) => React.ReactNode;
}) {
  // hooks ทั้งหมดเรียกก่อน return เสมอ (Rules of Hooks)
  const byGroup = useMemo(() => groupByKey(fields), [fields]);
  const grouped = useMemo(() =>
    Array.from(byGroup.entries()).sort(([a], [b]) => getGroupConfig(a).order - getGroupConfig(b).order),
  [byGroup]);
  const [activeTab, setActiveTab] = useState<string>(grouped[0]?.[0] ?? "");
  useEffect(() => {
    if (grouped.length > 0 && !grouped.some(([k]) => k === activeTab)) setActiveTab(grouped[0][0]);
  }, [grouped, activeTab]);

  // กลุ่ม B: ถ้ามี layout → ใช้ Tab → Section → columns
  if (layout?.tabs?.length) {
    return <LayoutTabs layout={layout} byGroup={byGroup} extraTabs={extraTabs} sectionAction={sectionAction} renderGrid={(fs, cols) => (
      <div className="grid grid-cols-12 gap-3 max-sm:[&>*]:![grid-column:1/-1]">{fs.map((f) => renderField(f, cols))}</div>
    )} />;
  }

  // sectionMode: ทุกกลุ่มเรียงลงมาเป็น section หัวข้อ (ไม่มีแท็บ) — เลื่อนดูหน้าเดียว
  if (sectionMode && grouped.length > 1) {
    return (
      <div className="space-y-6 pt-1">
        {grouped.map(([groupKey, groupFields]) => {
          const cfg = getGroupConfig(groupKey);
          return (
            <section key={groupKey}>
              <div className="flex items-center gap-1.5 pb-2 mb-3 border-b border-slate-100">
                {sectionIconNode(cfg.icon)}
                <span className="text-sm font-semibold text-slate-700">{cfg.label}</span>
                <span className="ml-auto">{sectionAction?.(groupKey, cfg.label, groupFields)}</span>
              </div>
              <div className="grid grid-cols-12 gap-3 max-sm:[&>*]:![grid-column:1/-1]">
                {groupFields.map((f) => renderField(f, 2))}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  // fallback (เดิม): group_key = tab, grid 2 คอลัมน์
  const single = grouped.length <= 1;
  const current = grouped.find(([k]) => k === activeTab) ?? grouped[0];
  return (
    <div>
      {!single && <SectionTabBar grouped={grouped} active={activeTab} onSelect={setActiveTab} />}
      {current && (
        <div className="grid grid-cols-12 gap-3 pt-3 max-sm:[&>*]:![grid-column:1/-1]">
          {current[1].map((f) => renderField(f, 2))}
        </div>
      )}
    </div>
  );
}

// ============================================================
// SectionTabBar — F24: tabs แนวนอน (ขีดเส้นล่าง) ใช้ทั้ง form + detail
// ============================================================

function SectionTabBar({
  grouped, active, onSelect, extra,
}: {
  grouped: [string, FieldDef[]][];
  active: string;
  onSelect: (k: string) => void;
  /** แท็บพิเศษต่อท้าย (เช่น ข้อมูลที่เกี่ยวข้อง 360) */
  extra?: BoundTab;
}) {
  return (
    <ScrollTabs activeKey={active} className="border-b border-slate-200">
      {grouped.map(([groupKey, groupFields]) => {
        const cfg = getGroupConfig(groupKey);
        const isActive = groupKey === active;
        return (
          <button
            key={groupKey}
            data-tab-key={groupKey}
            type="button"
            onClick={() => onSelect(groupKey)}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap border-b-2 transition-colors ${
              isActive
                ? "border-orange-500 text-orange-600 font-medium"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            {sectionIconNode(cfg.icon)}
            <span>{cfg.label}</span>
            <span className={`text-[10px] ${isActive ? "text-orange-400" : "text-slate-400"}`}>{groupFields.length}</span>
          </button>
        );
      })}
      {extra && (
        <button key={extra.key} data-tab-key={extra.key} type="button" onClick={() => onSelect(extra.key)}
          className={`flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap border-b-2 transition-colors ${
            extra.key === active ? "border-orange-500 text-orange-600 font-medium" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
          {sectionIconNode(extra.icon)}<span>{extra.label}</span>
          {extra.count != null && <TabCount n={extra.count} on={extra.key === active} />}
        </button>
      )}
    </ScrollTabs>
  );
}

/** ป้ายตัวเลขบนแท็บ (แท็บที่เลือก = พื้นส้ม) */
function TabCount({ n, on }: { n: number; on: boolean }) {
  return <span className={`min-w-[18px] rounded-full px-1.5 text-center text-[11px] font-medium leading-[18px] tabular-nums ${on ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-500"}`}>{n}</span>;
}

// ============================================================
// DetailSections — F11: read-only detail view (group by section)
// ============================================================

// ui_style preset → CSS (ใช้ทั้ง form, detail, preview)
// sizeKey: "label_size"/"value_size" → ปรับขนาดหัวข้อ/ค่า แยกกัน (fallback ไป us.size)
function fieldStyleCss(uiStyle?: Record<string, unknown>, sizeKey?: "label_size" | "value_size"): React.CSSProperties {
  const us = uiStyle ?? {};
  const SZ: Record<string, string> = { sm: "12px", base: "14px", lg: "16px", xl: "20px" };
  const FF: Record<string, string> = { serif: "Georgia, 'Times New Roman', serif", mono: "ui-monospace, 'Courier New', monospace" };
  const sizeVal = sizeKey ? (us[sizeKey] ?? us.size) : us.size;
  return {
    fontSize: SZ[String(sizeVal ?? "")] || undefined,
    fontWeight: us.bold ? 700 : undefined,
    fontStyle: us.italic ? "italic" : undefined,
    textDecoration: us.underline ? "underline" : undefined,
    color: typeof us.color === "string" && us.color ? us.color : undefined,
    fontFamily: FF[String(us.font ?? "")] || undefined,
    textAlign: (["left", "center", "right"].includes(String(us.align)) ? (us.align as "left" | "center" | "right") : undefined),
  };
}

// แถบความครบของข้อมูล — นับจากฟิลด์ที่มาร์ก ui_style.count = true
function CompletenessBar({ fields, values }: { fields: FieldDef[]; values: Record<string, unknown> }) {
  const marked = fields.filter((f) => (f.uiStyle ?? {}).count === true);
  if (marked.length === 0) return null;
  const isFilled = (f: FieldDef) => {
    const v = values[f.key];
    if (v == null) return false;
    if (typeof v === "string") return v.trim() !== "";
    if (Array.isArray(v)) return v.length > 0;
    return true;
  };
  const filled = marked.filter(isFilled);
  const pct = Math.round((filled.length / marked.length) * 100);
  const txt = pct >= 100 ? "text-emerald-600" : pct >= 50 ? "text-amber-600" : "text-rose-600";
  const bar = pct >= 100 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-rose-500";
  const missing = marked.filter((f) => !isFilled(f));
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-medium text-slate-600">{tr("📊 ความครบของข้อมูล", "📊 Data completeness")}</span>
        <span className={`text-xs font-bold ${txt}`}>{pct}% ({filled.length}/{marked.length})</span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${bar} transition-all`} style={{ width: `${pct}%` }} /></div>
      {missing.length > 0 && <div className="mt-1.5 text-[11px] text-slate-400">{tr("ยังขาด", "Missing")}: {missing.map((f) => f.label).join(", ")}</div>}
    </div>
  );
}

function DetailSections({
  fields, renderValue, layout, values, extraTabs, sectionMode, relatedTab,
}: {
  fields: FieldDef[];
  renderValue: (f: FieldDef) => React.ReactNode;
  layout?: FormLayout;
  values?: Record<string, unknown>;
  extraTabs?: BoundTab[];
  /** แท็บ "ข้อมูลที่เกี่ยวข้อง (360)" — ต่อท้ายแถบแท็บ (แบบหัวข้อเรียงลง = ต่อท้ายเป็นหัวข้อ) */
  relatedTab?: BoundTab;
  /** true = แสดงทุกกลุ่มเรียงลงมาเป็นหัวข้อ (หน้าเดียว เลื่อนดู) แทนแท็บ — ให้ตรงกับหน้าแก้ไข */
  sectionMode?: boolean;
}) {
  const byGroup = useMemo(() => groupByKey(fields), [fields]);
  const grouped = useMemo(() =>
    Array.from(byGroup.entries()).sort(([a], [b]) => getGroupConfig(a).order - getGroupConfig(b).order),
  [byGroup]);
  const [activeTab, setActiveTab] = useState<string>(grouped[0]?.[0] ?? "");
  useEffect(() => {
    if (grouped.length > 0 && !grouped.some(([k]) => k === activeTab) && activeTab !== relatedTab?.key) setActiveTab(grouped[0][0]);
  }, [grouped, activeTab, relatedTab?.key]);

  // dl grid ตามจำนวน column
  const renderDl = (fs: FieldDef[], cols: number) => (
    <dl className="grid grid-cols-12 gap-x-4 gap-y-3 max-sm:[&>*]:![grid-column:1/-1]">
      {fs.map((f) => {
        const us = (f.uiStyle ?? {}) as Record<string, unknown>;
        const labelCss = fieldStyleCss(f.uiStyle, "label_size");
        const valueCss = fieldStyleCss(f.uiStyle, "value_size");
        const hl = !!us.highlight;
        const hlColor = (us.highlightColor as string) || "#fef08a";
        const labelLeft = String(us.labelPos ?? "top") === "left";
        return (
          <div key={f.key} data-field-key={f.key} style={{ gridColumn: `span ${gw12(f, cols)}`, ...(hl ? { background: hlColor, borderColor: hlColor } : {}) }}
            className={`${hl ? "border rounded-md p-1.5 -m-0.5" : ""} ${labelLeft ? "flex items-baseline gap-2" : ""}`}>
            <dt className={`text-[11px] text-slate-400 mb-0.5 ${labelLeft ? "w-32 shrink-0" : ""}`} style={labelCss}>{f.label}{fieldHelpTip(f) && <InfoTip tip={fieldHelpTip(f)!} />}{f.labelAddon}</dt>
            <dd style={valueCss} className={labelLeft ? "flex-1 min-w-0" : ""}>{renderValue(f)}{f.belowAddon}</dd>
          </div>
        );
      })}
    </dl>
  );

  // กลุ่ม B: layout mode
  if (layout?.tabs?.length) {
    return (
      <div className="space-y-4">
        {values && <CompletenessBar fields={fields} values={values} />}
        <LayoutTabs layout={layout} byGroup={byGroup} extraTabs={relatedTab ? [...(extraTabs ?? []), relatedTab] : extraTabs} renderGrid={renderDl} />
      </div>
    );
  }

  // sectionMode: ทุกกลุ่มเรียงลงมาเป็นหัวข้อ (ไม่มีแท็บ) — หน้ารายละเอียดหน้าตาเดียวกับหน้าแก้ไข
  if (sectionMode && grouped.length > 1) {
    return (
      <div className="space-y-4">
        {values && <CompletenessBar fields={fields} values={values} />}
        <div className="space-y-6 pt-1">
          {grouped.map(([groupKey, groupFields]) => {
            const cfg = getGroupConfig(groupKey);
            return (
              <section key={groupKey}>
                <div className="flex items-center gap-1.5 pb-2 mb-3 border-b border-slate-100">
                  {sectionIconNode(cfg.icon)}
                  <span className="text-sm font-semibold text-slate-700">{cfg.label}</span>
                </div>
                {renderDl(groupFields, 2)}
              </section>
            );
          })}
          {relatedTab && (
            <section>
              <div className="flex items-center gap-1.5 pb-2 mb-3 border-b border-slate-100">
                {sectionIconNode(relatedTab.icon)}
                <span className="text-sm font-semibold text-slate-700">{relatedTab.label}</span>
                {relatedTab.count != null && <TabCount n={relatedTab.count} on={false} />}
              </div>
              {relatedTab.node}
            </section>
          )}
        </div>
      </div>
    );
  }

  // fallback (เดิม)
  const single = grouped.length <= 1 && !relatedTab;
  const onRelated = !!relatedTab && (activeTab === relatedTab.key || grouped.length === 0);
  const current = grouped.find(([k]) => k === activeTab) ?? grouped[0];
  return (
    <div className="space-y-4">
      {values && <CompletenessBar fields={fields} values={values} />}
      <div>
        {!single && <SectionTabBar grouped={grouped} active={activeTab} onSelect={setActiveTab} extra={relatedTab} />}
        {onRelated ? <div className="pt-4">{relatedTab!.node}</div> : current && <div className="pt-4">{renderDl(current[1], 2)}</div>}
      </div>
    </div>
  );
}

// ป้าย many2many ในตาราง (ของกลาง): น้อย → โชว์ chips · เยอะ → ยุบเป็นปุ่ม "📎 N รายการ" กดดูทั้งหมดใน popover
// (กันแถวสูงเวอร์เมื่อผูกหลายสิบ/ร้อยตัว เช่น SKU ในวัสดุตีราคา)
function M2mChipsCell({ vals }: { vals: string[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const chip = (v: string, i: number) => (
    <span key={i} className="px-1.5 py-0.5 rounded-full text-[11px] bg-blue-50 text-blue-700 border border-blue-100">{v}</span>
  );
  if (vals.length === 0) return <span className="text-slate-300">—</span>;
  if (vals.length <= 4) return <div className="flex flex-wrap gap-1">{vals.map(chip)}</div>;
  const openPop = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 380) });
    setOpen(true);
  };
  return (
    <>
      <button ref={btnRef} type="button" onClick={openPop} title={tr("กดดูรายการทั้งหมด", "Click to see all")}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100">
        📎 {tr(`${vals.length} รายการ ▾`, `${vals.length} items ▾`)}
      </button>
      {open && pos && createPortal(
        <>
          <div className="fixed inset-0 z-[998]" onClick={() => setOpen(false)} />
          <div className="fixed z-[999] w-[360px] max-h-[320px] overflow-auto bg-white border border-slate-200 rounded-lg shadow-xl p-2"
            style={{ top: pos.top, left: pos.left }}>
            <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-slate-100 sticky top-0 bg-white">
              <span className="text-xs font-medium text-slate-600">📎 {tr(`${vals.length} รายการ`, `${vals.length} items`)}</span>
              <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600 text-base leading-none">✕</button>
            </div>
            <div className="flex flex-wrap gap-1">{vals.map(chip)}</div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
