"use client";

/**
 * ตัวช่วยลงสินค้าขึ้นร้าน (ของกลาง) — เจ้าของเลือก flow "เข้าได้ 2 ทาง ใช้ตัวช่วยตัวเดียว" (2026-11-08)
 * --------------------------------------------------------------------------
 * ใช้ที่: หน้าสินค้าบนแพลตฟอร์ม (มุมมองหน้าร้าน แท็บ "ยังไม่ลง") · Parent SKU (แท็บแพลตฟอร์ม "ลงร้านนี้" + ติ๊กหลายตัวในหน้ารายการ)
 * 3 ขั้น (เจ้าของขอ 2026-11-10 "ต้องบอกว่ารายละเอียดจะดึงอะไรไปบ้าง แก้ได้ด้วย ทำให้ดูง่าย"):
 *   1 เลือกร้าน — ร้านที่ลงจริงได้ (LINE) เด่น · ร้านอื่น (บันทึกร่าง) พับไว้ พร้อมตัวเลือกราคา/ร่างเดิม
 *   2 ดูและแก้รายละเอียด — LINE: LineCreatePreviewEditor (ทุกช่องที่จะส่ง + มาจากไหน + แก้ได้ · ราคาแก้ = ราคาในระบบ)
 *       ร้านอื่น: ความครบ + แก้เลย / สร้างงานเติม / ข้าม (เหมือนเดิม)
 *   3 สต๊อก (เจ้าของเลือก 2026-12-07 แบบ A) — หลังลงเสร็จ ปิดไว้ก่อน/เปิดขายเลย ต่อร้าน (TikTok: ร่างใน Seller Center/เปิดขายเลย)
 *       + ยอดที่จะใส่ = ยอดพร้อมขายจากสต๊อกรวม + เพิ่มสต๊อกในหน้านี้ (./open-stock-step) · ไม่มีร้านลงจริง = ข้ามขั้นนี้
 *       เปิดขาย = ส่ง stock:"erp" ให้ตัวส่งของ (คิดยอดใหม่ฝั่ง server · ยอด 0 ทั้งหมด = ลงแบบปิด/ร่างแทน · lib/listing-open-stock)
 *   4 ยืนยัน + ติดตามผล (ผล: ปุ่ม "จัดการในระบบ" + "เปิดในหลังร้าน")
 *   เข้าขั้น 2 = บันทึกร่าง LINE ให้ก่อน (เติมเฉพาะช่องที่ว่าง) เพื่อให้เห็นหมวด/รูปที่ระบบเติมให้ และแก้ลงร่างได้ · ตอนลงจริงไม่เขียนทับสิ่งที่แก้
 *
 * ของเดิมที่ใช้ (ไม่ทำซ้ำ):
 *   ตรวจ = GET /api/product-platforms/readiness?parent_sku_ids= (+on_shop) · บันทึกร่าง = POST /api/product-platforms/prepare
 *   ลงจริง = POST /api/line-shopping/create-product (เฉพาะร้านที่มีตัวเชื่อมจริง — ตอนนี้ LINE) · แก้ = ProductPlatformManager
 *   สร้างงาน = CreateTaskModal (presetProducts) · ป๊อป = ERPModal · กฎตัดสิน = lib/platform-add-plan (pure + เทสต์)
 * ลงร้านอื่นจากรายการบนร้าน (prop sources — เปิดจากลิ้นชักสินค้าบนร้าน / ติ๊กหลายรายการในมุมมองหน้าร้าน · เจ้าของอนุมัติเฟส 1 2026-11-10):
 *   ไม่ให้เลือกร้านต้นทางเป็นปลายทาง · เข้าขั้น 2 = คัดลอกข้อมูลจากร้านต้นทางลงร่าง LINE (ค่าเริ่ม) ทีละตัว
 *   → ตารางจับคู่ CopyMappingTable (เปลี่ยนแหล่งรายช่อง / เติมราคาที่ว่าง) อยู่เหนือหน้าดูก่อนส่ง · ลงจริงใช้ create-product เดิม (อ่านร่าง)
 * ลงทุกร้านในครั้งเดียว (เจ้าของอนุมัติ 2026-11-10 เฟส A+B): ร้านที่ลงจริงได้/ดูก่อนส่งได้ มาจากทะเบียนกลาง lib/platform-create-registry
 *   ขั้น 2 = แท็บต่อร้าน (LINE: LineCreatePreviewEditor · Lazada: LazadaCreatePreviewEditor · TikTok: TiktokCreatePreviewEditor — ลงเป็นฉบับร่าง · Shopee: ShopeeCreatePreviewEditor — ปิดขาย + สต๊อก 0) · ขั้น 3 ลงทุกร้านในรอบเดียว + ผลแยกร้าน
 *   Lazada ยังไม่เปิดลงจริง (LAZADA_CREATE_LIVE) → ดูก่อนส่ง + บันทึกร่าง · ร้านใหม่ = เพิ่มแถวในทะเบียน + หน้าดูก่อนส่งของร้านนั้น
 * ขาดหมวด (ร้านอื่น — บันทึกร่าง): แก้ได้ในแถวเลย ./category-fix (เลือก/เพิ่มหมวดกลาง · จับคู่หมวดกลางกับร้าน + ปุ่มแนะนำฟรี) · ตั้งหมวดกลางทีเดียวหลายตัว
 *   = BulkCategoryDialog เดิม · บันทึกแล้วตรวจใหม่ให้เอง + "ย้อนกลับ" ในแจ้งผล (เจ้าของเลือก 2026-11-24)
 * ลงร้านเดียว (เจ้าของเลือก 2027-01-01 แบบ A + ข้อ 1-4): ปุ่ม "ลงร้านนี้" ส่ง skipPick + initialPlatformCodes 1 ร้าน → เหลือ 3 ขั้น (ไม่มีหน้าติ๊กร้าน)
 *   ชื่อหน้าต่างบอกร้าน · วิธีลง (ลงบนร้าน / บันทึกร่าง) อยู่แถบชื่อร้าน · "ลงทุกร้าน"/หลายสินค้า = มีหน้าเลือกร้านตามเดิม · 2 ภาษา t()/tr()
 * กันซ้ำ: ข้ามตัวที่มีบนร้านแล้ว (on_shop / ร่างมีรหัส) · ลงจริงทีละตัว · server ล็อกระหว่างสร้าง · ลงจริง > 20 ต้องพิมพ์ยืนยัน
 * สิทธิ์: บันทึกร่าง = products.platforms.edit · ลงจริง = products.platforms.publish · สร้างงาน = tasks.create
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { LineCreatePreviewEditor } from "./line-create-preview";
import { LineStorefrontPreview } from "./line-storefront-preview";
import type { LineCreatePreview } from "@/lib/line-create-payload";
import type { LazCreatePreview } from "@/lib/lazada-create-plan";
import type { TtsCreatePreview } from "@/lib/tiktok-create-plan";
import type { ShopeeCreatePreview } from "@/lib/shopee-create-plan";
import { isSellingPlatform } from "@/lib/selling-platforms";
import { normalizePriceRule } from "@/lib/platform-listing-builder";
import { creatorOf, hasCreatePreview, liveCreateEndpoint, type CreateStep } from "@/lib/platform-create-registry";
import { erpListingUrl, listingLinks } from "@/lib/platform-links";
import { afterDisplayLabels, isOpenStockShop, openStockFallbackLabel, type OpenStockApiParent } from "@/lib/listing-open-stock";
import { useUserPref } from "@/lib/use-user-pref";
import { PushOpenGearButton, usePushOpen } from "@/components/push-open";
import type { PushedState } from "@/lib/push-open";
import { ResultBurst, resultTone } from "@/components/result-burst";
import type { ParentSkuPickerValue } from "@/components/pickers";
import {
  ADD_CONFIRM_WORD, addDecisionLabel, ADD_MAX_ITEMS, categoryGap, decideAdd, isCategoryMissingLabel, isOnShop, missingList, needsTypedConfirm, parseAfterDisplayPref, summarizePlan,
  type AddDecision, type AddReadinessRow, type AfterDisplay,
} from "@/lib/platform-add-plan";
import { CategoryFix, patchProductPlatforms, type FixSaved } from "./category-fix";
import { WordHitsBanner } from "@/components/platform-catalog/banned-words-check";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { publishNeedsStockFill } from "@/lib/online-stock-fill";
import type { WordHit } from "@/lib/banned-words";

const ProductPlatformManager = dynamic(() => import("@/components/product-platform-manager").then((m) => m.ProductPlatformManager), { ssr: false });
const CreateTaskModal = dynamic(() => import("@/app/tasks/create-task-modal").then((m) => m.CreateTaskModal), { ssr: false });
// ตารางจับคู่ช่อง (ลงร้านอื่นจากรายการนี้) — โหลดเมื่อใช้โหมดคัดลอกเท่านั้น (ไม่ถ่วงหน้าที่ใช้ตัวช่วยแบบปกติ)
// ผลลงสินค้า: ปุ่ม "ตั้งยอดคลังออนไลน์ตามนี้ด้วยไหม" (เจ้าของเลือก 2026-12-18 ข้อเสนอ 3) — โหลดเมื่อมีผลลง
const PublishStockFill = dynamic(() => import("@/components/online-stock/publish-stock-fill").then((m) => m.PublishStockFill), { ssr: false });
const CopyMappingTable = dynamic(() => import("./copy-mapping-table").then((m) => m.CopyMappingTable), { ssr: false });
// หน้าดูก่อนส่งของ Lazada — โหลดเมื่อเลือก Lazada เท่านั้น
const LazadaCreatePreviewEditor = dynamic(() => import("./lazada-create-preview").then((m) => m.LazadaCreatePreviewEditor), { ssr: false });
// หน้าดูก่อนส่งของ TikTok (ลงเป็นฉบับร่าง) — โหลดเมื่อเลือก TikTok เท่านั้น
const TiktokCreatePreviewEditor = dynamic(() => import("./tiktok-create-preview").then((m) => m.TiktokCreatePreviewEditor), { ssr: false });
const ShopeeCreatePreviewEditor = dynamic(() => import("./shopee-create-preview").then((m) => m.ShopeeCreatePreviewEditor), { ssr: false });
// ขั้น "สต๊อก" (ตาราง + ป๊อปเพิ่มสต๊อก) — โหลดเมื่อถึงขั้นนี้
const OpenStockStep = dynamic(() => import("./open-stock-step").then((m) => m.OpenStockStep), { ssr: false });
const ShopeeBulkCategoryDialog = dynamic(() => import("./shopee-bulk-category").then((m) => m.ShopeeBulkCategoryDialog), { ssr: false });
// ตั้งหมวดกลางทีเดียวหลายตัว (ป๊อปเดิมของหน้าลงสินค้าบนแพลตฟอร์ม) — เปิดจากรายการ "ตัวที่ข้อมูลยังไม่ครบ"
const BulkCategoryDialog = dynamic(() => import("./bulk-category-dialog").then((m) => m.BulkCategoryDialog), { ssr: false });

type Pf = { id: string; code: string; name_th: string; icon_key: string | null; can_publish?: boolean };
export type AddWizardParent = { id: string; code: string; name: string | null };
/** รายการบนร้านต้นทางที่ใช้เป็นต้นแบบ (ลงร้านอื่นจากรายการนี้) */
export type CopySourceRef = { listing_id: string; platform_code: string; platform_name?: string | null };
/** code + product_id = ลงบนร้านแล้ว → ปุ่ม "เปิดในหลังร้าน" (เจ้าของเลือก 2026-11-21 ข้อ 3 · ลิงก์จาก lib/platform-links) */
type Outcome = { parent_id: string; platform: string; ok: boolean; text: string; steps?: CreateStep[]; code?: string; productId?: string | null; state?: PushedState; /** ยอดบนร้านมาจากคลังออนไลน์ (ลงแบบเปิดขายด้วยยอดระบบ) */ stockFromErp?: boolean };

/** ร้านที่เลือก "หลังลงเสร็จ เปิด/ปิดขาย" ได้ = มีตัวสร้างที่ลงขายจริง (LINE · Shopee · Lazada) + TikTok (ร่างใน Seller Center / เปิดขายเลย · เจ้าของเลือก 2026-12-07 ข้อ 4) */
const hasDisplayChoice = (code: string): boolean => { const c = creatorOf(code); return !!c && (c.mode !== "draft" || code === "tiktok"); };

/** ตัวเลือก "หลังลงร้านเสร็จ" ของร้านหนึ่ง (ปิดไว้ก่อน / เปิดขายทันที) */
function AfterDisplayChoice({ value, onChange, label }: { value: AfterDisplay; onChange: (v: AfterDisplay) => void; label: string }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap" role="radiogroup" aria-label={t(`${label}: เปิดหรือปิดขายหลังลง`, `${label}: open or hide after listing`)}>
      {([["hide", t("ปิดไว้ก่อน (ตรวจบนร้านแล้วค่อยเปิด)", "Keep hidden (check on the shop, then open)")], ["onsale", t("เปิดขายทันที", "Open for sale right away")]] as const).map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs ${value === v ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
          <span className={`h-3 w-3 shrink-0 rounded-full border ${value === v ? "border-[4px] border-violet-600" : "border-slate-300"}`} />{l}
        </button>
      ))}
    </div>
  );
}
/** ชื่อขั้น (เรียกตอนวาด = สลับภาษาได้) · จำนวนขั้นคงที่ใช้ STEP_LAST */
const stepLabels = () => [tr("เลือกร้าน", "Choose shops"), tr("ดูและแก้รายละเอียด", "Review and edit"), tr("สต๊อก", "Stock"), tr("ยืนยัน", "Confirm")];
const STEP_LAST = 4;

/** ทำไมร้านนี้ยังไม่เปิดลงจริง (ทะเบียนตัวสร้าง · 2 ภาษา) */
const creatorReason = (code: string): string => { const c = creatorOf(code); return tr(c?.notLiveReason ?? "", c?.notLiveReasonEn ?? c?.notLiveReason ?? ""); };

/** ผลการลง → ปุ่ม "ไปร้านถัดไป" (ลงทีละร้าน · เจ้าของเลือก 2026-12-16 ข้อ ข3) · สำเร็จหมด = นับถอยหลัง 4 วิ แล้วไปเอง (กด "อยู่หน้านี้" ได้) */
function NextShopFooter({ next, auto, onClose }: { next?: { label: string; onGo: () => void }; auto: boolean; onClose: () => void }) {
  const t = useT();
  const [left, setLeft] = useState<number | null>(next && auto ? 4 : null);
  useEffect(() => {
    if (left == null || !next) return;
    if (left <= 0) { next.onGo(); return; }
    const id = setTimeout(() => setLeft((s) => (s == null ? s : s - 1)), 1000);
    return () => clearTimeout(id);
  }, [left, next]);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {next && left != null && <button type="button" onClick={() => setLeft(null)} className="h-9 px-3 text-sm rounded-lg text-slate-500 hover:bg-slate-50">{t("อยู่หน้านี้", "Stay here")}</button>}
      <button type="button" onClick={onClose} className={next ? "h-9 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50" : "h-9 px-4 text-sm rounded-lg bg-violet-600 text-white hover:bg-violet-700"}>{t("ปิด", "Close")}</button>
      {next && (
        <button type="button" onClick={next.onGo} className="h-9 px-4 text-sm rounded-lg bg-violet-600 text-white hover:bg-violet-700">
          {t(`ไปร้านถัดไป: ${next.label}`, `Next shop: ${next.label}`)}{left != null ? ` (${left})` : ""} →
        </button>
      )}
    </div>
  );
}

export function AddToPlatformWizard({ open, onClose, onDone, parents, brandId, initialPlatformCodes = [], sources, next, skipPick = false }: {
  open: boolean;
  onClose: () => void;
  /** ลงเสร็จ (มีอะไรเปลี่ยน) — ให้หน้าแม่โหลดใหม่ */
  onDone?: () => void;
  parents: AddWizardParent[];
  /** แบรนด์ของสินค้า (ใช้เลือกไว้ให้ในป๊อปสร้างงาน) */
  brandId?: string | null;
  /** ร้านที่ติ๊กไว้ให้ก่อน (code) */
  initialPlatformCodes?: string[];
  /** ลงร้านอื่นจากรายการบนร้าน: parent id → รายการต้นทาง (ไม่ส่ง = ลงจากข้อมูลในระบบตามเดิม) */
  sources?: Record<string, CopySourceRef>;
  /** ลงทีละร้าน: ร้านถัดไปที่ยังไม่ลง → ปุ่มในหน้าผล (ไม่ส่ง = ปุ่มปิดอย่างเดียวตามเดิม) · auto = นับถอยหลังแล้วไปเองเมื่อสำเร็จหมด */
  next?: { label: string; onGo: () => void; auto?: boolean };
  /** กดลงร้านเดียว (ส่ง initialPlatformCodes มา 1 ร้าน): ข้ามขั้น "เลือกร้าน" → เหลือ 3 ขั้น · วิธีลง (ลงบนร้าน/บันทึกร่าง) ย้ายไปแถบชื่อร้าน */
  skipPick?: boolean;
}) {
  const t = useT();
  const { can } = useAuth();
  const toast = useToast();
  // เปิดหน้าใหม่ให้เช็กหลังส่งขึ้นร้าน (ของกลาง components/push-open · เจ้าของเลือก 2026-11-21 แบบ A) · Shop ID ต่อร้าน = ลิงก์หน้าสินค้า Shopee
  const pushOpen = usePushOpen();
  const [shopRefs, setShopRefs] = useState<Record<string, string | null>>({});
  const canEdit = can("products.platforms.edit");
  const canPublish = can("products.platforms.publish" as Parameters<typeof can>[0]);
  const canTask = can("tasks.create" as Parameters<typeof can>[0]);
  const canEditPrice = can("products.edit");

  const list = useMemo(() => parents.slice(0, ADD_MAX_ITEMS), [parents]);
  const [step, setStep] = useState(1);
  const [pfs, setPfs] = useState<Pf[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());          // platform code
  const [real, setReal] = useState<Set<string>>(new Set());              // code ที่เลือก "ลงจริง"
  const [overwrite, setOverwrite] = useState(false);
  const [rows, setRows] = useState<Record<string, AddReadinessRow[]>>({}); // code → แถว
  const [checking, setChecking] = useState(false);
  const [checkErr, setCheckErr] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());       // parent id ที่ผู้ใช้กดข้าม
  const [typed, setTyped] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string; current?: string; hint?: string }>({ done: 0, total: 0, label: "" });
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [fixFor, setFixFor] = useState<{ parentId: string; platformId: string } | null>(null);
  const [taskFor, setTaskFor] = useState<ParentSkuPickerValue[] | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);                     // ขั้น 1: กล่องร้านอื่น (บันทึกร่าง)
  const [focus, setFocus] = useState<string | null>(null);                 // ขั้น 2: สินค้าที่กำลังดู
  const [tab, setTab] = useState<string | null>(null);                     // ขั้น 2: แท็บร้าน (code)
  const [pvState, setPvState] = useState<Record<string, number>>({});      // "code:parent id" → จำนวนข้อที่ขาด (จากหน้าดูก่อนส่ง)
  const [preparing, setPreparing] = useState(false);
  // ขั้น 3: หลังลง เปิด/ปิดขาย "ต่อร้าน" (ค่าเริ่ม ปิดไว้ก่อน) · จำค่าล่าสุดของแต่ละร้าน ต่อคน (เจ้าของเลือก 2026-11-21 แบบ A + ข้อ 1)
  const [afterDisplayBy, setAfterDisplayBy] = useUserPref<Record<string, AfterDisplay>>("platform_add_after_display", {}, parseAfterDisplayPref);
  const displayOf = (code: string): AfterDisplay => (afterDisplayBy[code] === "onsale" ? "onsale" : "hide");
  const setDisplayOf = (code: string, v: AfterDisplay) => setAfterDisplayBy({ ...afterDisplayBy, [code]: v });
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const [stockData, setStockData] = useState<OpenStockApiParent[]>([]);           // ขั้น 3: ยอดสต๊อกล่าสุด (สรุปในขั้นยืนยัน + แบรนด์ของลิงก์จัดการในระบบ)              // ขั้น 3: ดูแบบหน้าร้าน (parent id)
  const preparedRef = useRef<Set<string>>(new Set());                      // บันทึกร่าง LINE ไปแล้ว (ไม่ทำซ้ำตอนย้อนไปมา)
  const stopRef = useRef(false);
  // ลงร้านอื่นจากรายการบนร้าน: คัดลอกลงร่าง LINE แล้ว (ไม่ทำซ้ำ — ไม่ทับที่ผู้ใช้เลือกใหม่ในตาราง) · ผลต่อสินค้า · ความคืบหน้า
  const copyMode = !!sources && Object.keys(sources).length > 0;
  const sourceCodes = useMemo(() => new Set(Object.values(sources ?? {}).map((s) => s.platform_code)), [sources]);
  const sourceNames = useMemo(() => [...new Set(Object.values(sources ?? {}).map((s) => s.platform_name || s.platform_code))].join(" · "), [sources]);
  const copiedRef = useRef<Set<string>>(new Set());
  const [copyErr, setCopyErr] = useState<Record<string, string>>({});
  const [copying, setCopying] = useState<{ done: number; total: number } | null>(null);
  const [pvNonce, setPvNonce] = useState(0);                               // หน้าดูก่อนส่งโหลดใหม่หลังใช้ตารางจับคู่
  const [spBulkCat, setSpBulkCat] = useState(false);                       // Shopee: ป๊อปยืนยันหมวดทีละหลายตัว (เฟส 5C)
  const [bulkCentral, setBulkCentral] = useState<{ id: string; code: string }[] | null>(null);   // ตั้งหมวดกลางทีเดียวหลายตัว (ร้านอื่น)

  // เปิดใหม่ = เริ่มขั้น 1 · ติ๊กร้านที่ส่งมาให้ · ร้านลงจริงได้ + มีสิทธิ์ = ติ๊ก "ลงจริง" ไว้ให้
  useEffect(() => {
    if (!open) return;
    setStep(1); setRows({}); setSkipped(new Set()); setTyped(""); setStockData([]); setOutcomes(null); setCheckErr(null); setProgress({ done: 0, total: 0, label: "" });
    setFocus(null); setTab(null); setPvState({}); preparedRef.current = new Set(); setOthersOpen(false); setPreviewFor(null);   // เปิด/ปิดขายหลังลง = จำค่าล่าสุดต่อร้าน (ไม่รีเซ็ต)
    copiedRef.current = new Set(); setCopyErr({}); setCopying(null);
    let alive = true;
    apiFetch(`/api/platform-accounts${brandId ? `?brand_id=${encodeURIComponent(brandId)}` : ""}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      // ลงร้านอื่น: ร้านต้นทางไม่ใช่ปลายทาง
      const sel = ((j.platforms ?? []) as Pf[]).filter((p) => isSellingPlatform(p.code) && !sourceCodes.has(p.code));
      setPfs(sel);
      const accts = (j.accounts ?? {}) as Record<string, { external_shop_id?: string | null }>;
      setShopRefs(Object.fromEntries(sel.map((p) => [p.code, accts[p.id]?.external_shop_id ?? null])));
      const init = new Set(initialPlatformCodes.filter((c) => sel.some((p) => p.code === c)));
      setPicked(init);
      setReal(new Set(sel.filter((p) => init.has(p.code) && liveCreateEndpoint(p.code) && canPublish).map((p) => p.code)));
    }).catch(() => { if (alive) setPfs([]); });
    return () => { alive = false; };
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps

  const pickedPfs = useMemo(() => (pfs ?? []).filter((p) => picked.has(p.code)), [pfs, picked]);
  // ลงจริงได้ = ทะเบียนกลางเปิดตัวสร้างของร้านนั้นแล้ว (lib/platform-create-registry) + มีสิทธิ์ลงขาย
  const realOk = (p: Pf) => !!liveCreateEndpoint(p.code) && canPublish;

  const realOn = (p: Pf) => real.has(p.code) && realOk(p);
  // ลงร้านเดียว (เจ้าของเลือก 2027-01-01 แบบ A): ไม่มีขั้นเลือกร้าน · หาร้านที่ส่งมาไม่เจอ = กลับไปใช้หน้าเลือกร้านตามเดิม
  const soloCode = skipPick && initialPlatformCodes.length === 1 ? initialPlatformCodes[0] : null;
  const soloPf = soloCode ? (pfs ?? []).find((p) => p.code === soloCode) ?? null : null;
  const solo = !!soloCode && (!pfs || !!soloPf);
  /** เปลี่ยนวิธีลง ลงบนร้าน/บันทึกร่าง · เปลี่ยนหลังผ่านขั้นสต๊อกแล้ว = พากลับไปดูขั้นสต๊อก (บันทึกร่างอย่างเดียวระบบข้ามขั้นนั้นให้เอง) */
  const setMode = (code: string, v: string) => {
    setReal((s) => { const n = new Set(s); if (v === "real") n.add(code); else n.delete(code); return n; });
    if (step > 3) setStep(3);
  };
  // ร้านที่มีหน้า "ดูก่อนส่ง": เลือกลงจริงไว้ (LINE) หรือมีตัวสร้างแต่ยังไม่เปิดลงจริง (Lazada — ดูก่อนส่ง + บันทึกร่าง)
  // ลงร้านเดียว: คงหน้าดู/แก้ไว้เสมอ (สลับเป็น "บันทึกร่าง" แล้วช่องที่กำลังแก้ต้องไม่หาย)
  const showPreview = (p: Pf) => hasCreatePreview(p.code) && (realOn(p) || !creatorOf(p.code)?.live || solo);
  const previewPfs = pickedPfs.filter(showPreview);
  const linePf = previewPfs.find((p) => p.code === "line_shopping" && realOn(p)) ?? null;
  const othersPfs = pickedPfs.filter((p) => !previewPfs.includes(p));
  const activePf = previewPfs.find((p) => p.code === tab) ?? previewPfs[0] ?? null;

  // ---------- ตรวจความครบ (เฉพาะสินค้าที่เลือก ทีละร้าน) ----------
  const check = useCallback(async (): Promise<Record<string, AddReadinessRow[]> | null> => {
    setChecking(true); setCheckErr(null);
    try {
      const ids = list.map((p) => p.id).join(",");
      const res = await Promise.all(pickedPfs.map(async (p) => {
        const j = await apiFetch(`/api/product-platforms/readiness?platform_code=${encodeURIComponent(p.code)}&parent_sku_ids=${encodeURIComponent(ids)}`).then((r) => r.json());
        if (j.error) throw new Error(`${p.name_th}: ${j.error}`);
        return [p.code, (j.data ?? []) as AddReadinessRow[]] as const;
      }));
      const m = Object.fromEntries(res);
      setRows(m);
      return m;
    } catch (e) { setCheckErr((e as Error).message || tr("ตรวจไม่สำเร็จ", "Check failed")); return null; }
    finally { setChecking(false); }
  }, [list, pickedPfs]);

  // บันทึกร่างของร้านที่มีหน้าดูก่อนส่งให้ก่อน (เติมเฉพาะช่องที่ว่าง — ไม่ทับที่เคยแก้) → เห็นหมวด/รูปที่ระบบเติมให้ และแก้ลงร่างได้
  const prepareLine = async (pf: Pf, ids: string[]) => {
    const todo = ids.filter((id) => !preparedRef.current.has(`${pf.code}:${id}`));
    if (!todo.length || !canEdit) return;
    setPreparing(true);
    try {
      for (let i = 0; i < todo.length; i += 100) {
        const chunk = todo.slice(i, i + 100);
        const j = await apiFetch("/api/product-platforms/prepare", { method: "POST", body: JSON.stringify({ platform_code: pf.code, parent_sku_ids: chunk, price_rule: normalizePriceRule({ mode: "same", pct: 0 }), overwrite: false }) }).then((r) => r.json());
        if (!j.error) for (const id of chunk) preparedRef.current.add(`${pf.code}:${id}`);
      }
    } catch { /* ดูก่อนส่งยังเปิดได้ — แค่หมวด/รูปอาจยังไม่ถูกเติม */ }
    finally { setPreparing(false); }
  };

  // ลงร้านอื่น: คัดลอกข้อมูลจากรายการต้นทางลงร่าง LINE (ค่าเริ่มของตารางจับคู่) ทีละตัว — Lazada ต้องดึงสดทีละรายการ
  const copyLine = async (ids: string[]) => {
    const todo = ids.filter((id) => sources?.[id] && !copiedRef.current.has(id));
    if (!todo.length || !canEdit) return;
    setCopying({ done: 0, total: todo.length });
    for (let i = 0; i < todo.length; i++) {
      const id = todo[i]; const src = sources![id];
      try {
        const j = await apiFetch("/api/platform-listing/copy", { method: "POST", body: JSON.stringify({ listing_id: src.listing_id, target: "line_shopping", action: "apply" }) }).then((r) => r.json()) as { error: string | null };
        if (j.error) setCopyErr((m) => ({ ...m, [id]: j.error as string }));
        else { copiedRef.current.add(id); setCopyErr((m) => { const n = { ...m }; delete n[id]; return n; }); }
      } catch (e) { setCopyErr((m) => ({ ...m, [id]: (e as Error).message || t("คัดลอกไม่สำเร็จ", "Copy failed") })); }
      setCopying({ done: i + 1, total: todo.length });
      // เว้นจังหวะ — Lazada จำกัดความถี่การดึงสด
      if (src.platform_code === "lazada" && i < todo.length - 1) await new Promise((r) => setTimeout(r, 400));
    }
    setCopying(null);
  };

  const goNext = async () => {
    if (step === 1) {
      if (!pickedPfs.length) { toast.warning(t("เลือกร้านอย่างน้อย 1 ร้าน", "Choose at least 1 shop")); return; }
      setStep(2);
      const m = await check();
      // ทุกร้านที่มีหน้าดูก่อนส่ง (LINE / Lazada …): เตรียมร่างก่อน
      if (m) for (const pf of previewPfs) {
        const todo = (m[pf.code] ?? []).filter((r) => !isOnShop(r)).map((r) => r.id);
        await prepareLine(pf, todo);
        setFocus((f) => f ?? todo[0] ?? (m[pf.code] ?? [])[0]?.id ?? null);
      }
      // ลงร้านอื่น: คัดลอกจากร้านต้นทางลงร่าง LINE (ทั้งลงจริงและบันทึกร่าง) — หลังเตรียมร่าง เพื่อให้ค่าจากร้านต้นทางอยู่บนสุด
      const copyPf = pickedPfs.find((p) => p.code === "line_shopping");
      if (m && copyMode && copyPf) await copyLine((m[copyPf.code] ?? []).filter((r) => !isOnShop(r)).map((r) => r.id));
      return;
    }
    if (step === 2) {
      // ตรวจใหม่หลังแก้ (ราคา/หมวด/รูป) → ขั้นยืนยันตัดสิน "ลงจริง/ข้าม" จากข้อมูลล่าสุด
      const m = await check();
      if (m) setStep(3);
      return;
    }
    if (step === 3) setStep(4);
  };

  // ลงทีละร้าน: ร้านเลือกมาแล้ว → เข้าขั้นดู/แก้เลย (ครั้งเดียวต่อการเปิด)
  const autoPickRef = useRef(false);
  useEffect(() => {
    if (!skipPick || autoPickRef.current || step !== 1 || !pfs || !pickedPfs.length) return;
    autoPickRef.current = true;
    void goNext();
  }, [skipPick, step, pfs, pickedPfs.length]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- แผน (ต่อร้าน × สินค้า) ----------
  const plan = useMemo(() => {
    const out: { pf: Pf; row: AddReadinessRow; decision: AddDecision }[] = [];
    for (const p of pickedPfs) for (const r of rows[p.code] ?? []) out.push({ pf: p, row: r, decision: decideAdd(r, real.has(p.code) && realOk(p), skipped.has(r.id)) });
    return out;
  }, [pickedPfs, rows, real, skipped]);   // eslint-disable-line react-hooks/exhaustive-deps
  const summary = summarizePlan(plan.map((x) => x.decision));
  // เปิดขายทันที (ร้านที่ลงจริงได้ + เลือกเปิดขาย) — เกิน 5 ตัวต้องพิมพ์ยืนยัน (ข้อ 4)
  const onsaleCount = plan.filter((x) => x.decision === "publish" && hasDisplayChoice(x.pf.code) && displayOf(x.pf.code) === "onsale").length;
  const needTyped = needsTypedConfirm(summary.publish, onsaleCount);
  // ขั้น "สต๊อก": ร้านที่ลงจริงรอบนี้ + สินค้าที่จะลงจริง · ไม่มีร้านลงจริง (บันทึกร่างอย่างเดียว) = ข้ามขั้นนี้ทั้งไปและกลับ
  const stockShops = useMemo(() => pickedPfs.filter((p) => isOpenStockShop(p.code) && hasDisplayChoice(p.code) && !!liveCreateEndpoint(p.code) && plan.some((x) => x.pf === p && x.decision === "publish")), [pickedPfs, plan]);
  const stockParents = useMemo(() => { const ids = new Set(plan.filter((x) => x.decision === "publish" && stockShops.includes(x.pf)).map((x) => x.row.id)); return list.filter((p) => ids.has(p.id)); }, [plan, stockShops, list]);
  useEffect(() => { if (step === 3 && !checking && !outcomes && stockShops.length === 0) setStep(4); }, [step, checking, outcomes, stockShops.length]);
  const goBack = () => setStep((s) => (s === 4 && stockShops.length === 0 ? 2 : Math.max(1, s - 1)));
  // คำต้องห้าม (2026-12-01 ข้อ 8): ขั้นยืนยัน → ตรวจชื่อ/รายละเอียดของตัวที่จะลง · คำที่ร้านแบน = ต้องติ๊กยอมรับก่อนลง
  const [wordHits, setWordHits] = useState<Record<string, WordHit[]>>({});
  const [wordsOk, setWordsOk] = useState(false);
  const scanKey = step === STEP_LAST ? plan.filter((x) => x.decision === "publish" || x.decision === "prepare").map((x) => `${x.row.id}|${x.pf.code}`).join(",") : "";
  useEffect(() => {
    setWordsOk(false);
    if (!scanKey) { setWordHits({}); return; }
    const pairs = scanKey.split(",").map((k) => { const [parent_sku_id, platform_code] = k.split("|"); return { parent_sku_id, platform_code }; });
    let alive = true;
    void apiFetch("/api/platform-catalog/banned-words", { method: "POST", body: JSON.stringify({ action: "scan", pairs }) })
      .then((r) => r.json()).then((j) => { if (alive) setWordHits((j.hits ?? {}) as Record<string, WordHit[]>); }).catch(() => { if (alive) setWordHits({}); });
    return () => { alive = false; };
  }, [scanKey]);
  const wordRows = Object.entries(wordHits);
  const banWordCount = wordRows.filter(([, h]) => h.some((x) => x.kind === "ban")).length;
  const problemParents = useMemo(() => {
    const m = new Map<string, { row: AddReadinessRow; pfs: { pf: Pf; missing: string[]; row: AddReadinessRow }[] }>();
    for (const x of plan) {
      if (previewPfs.includes(x.pf)) continue;   // ร้านที่มีหน้าดูก่อนส่ง = แก้ในแท็บของร้านนั้น (ไม่อยู่ในรายการนี้)
      if (isOnShop(x.row) || x.row.ready_now) continue;
      const cur = m.get(x.row.id) ?? { row: x.row, pfs: [] };
      cur.pfs.push({ pf: x.pf, missing: missingList(x.row.missing), row: x.row });
      m.set(x.row.id, cur);
    }
    return [...m.values()];
  }, [plan, previewPfs]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ตัวที่ยังไม่มีหมวดกลาง (ไม่นับที่กดข้าม) → ปุ่ม "ตั้งหมวดกลางทีเดียว" เมื่อมีตั้งแต่ 2 ตัว (ข้อเสนอ 1)
  const noCentralRows = problemParents.filter((x) => !skipped.has(x.row.id) && x.pfs.some((s) => categoryGap(s.row) === "no_central")).map((x) => ({ id: x.row.id, code: x.row.code }));

  // แก้หมวดในแถวเสร็จ (ข้อเสนอ 3): ตรวจใหม่ให้เอง → ร่างที่เตรียมไว้ก่อนแต่ยังว่างหมวด (จับคู่แล้ว) ใส่หมวดมาตรฐานให้ → แจ้งผลพร้อม "ย้อนกลับ"
  const afterFix = async ({ message, undo }: FixSaved) => {
    const filled: { parentId: string; platformId: string }[] = [];
    const m = await check();
    if (m && canEdit) {
      for (const p of othersPfs) for (const r of m[p.code] ?? []) {
        if (skipped.has(r.id) || categoryGap(r) !== "draft_empty" || !r.mapped_category) continue;
        try { await patchProductPlatforms({ parent_sku_id: r.id, platform_id: p.id, category_path: r.mapped_category }); filled.push({ parentId: r.id, platformId: p.id }); }
        catch { /* ข้าม — ปุ่ม "ใช้หมวดมาตรฐาน" ยังอยู่ในแถว */ }
      }
      if (filled.length) await check();
    }
    toast.action(filled.length ? t(`${message} · ใส่หมวดลงร่างที่เตรียมไว้ ${filled.length.toLocaleString()} รายการ`, `${message} · category added to ${filled.length.toLocaleString()} prepared drafts`) : message, t("ย้อนกลับ", "Undo"), () => {
      void (async () => {
        try {
          await undo();
          for (const f of filled) await patchProductPlatforms({ parent_sku_id: f.parentId, platform_id: f.platformId, category_path: "" });
          toast.success(t("ย้อนกลับแล้ว", "Undone"));
        } catch (e) { toast.error(t(`ย้อนกลับไม่สำเร็จ: ${(e as Error).message}`, `Undo failed: ${(e as Error).message}`)); }
        await check();
      })();
    });
  };

  // ขั้น 1: ร้านที่ลงจริงได้ (เด่น) · ร้านที่ดูก่อนส่งได้แต่ยังไม่เปิดลงจริง (เด่น + บอกเหตุผล) · ร้านอื่น (บันทึกร่าง · พับไว้)
  const realPfs = (pfs ?? []).filter((p) => !!liveCreateEndpoint(p.code));
  const soonPfs = (pfs ?? []).filter((p) => hasCreatePreview(p.code) && !liveCreateEndpoint(p.code));
  const draftPfs = (pfs ?? []).filter((p) => !hasCreatePreview(p.code));
  const pickedDraftN = draftPfs.filter((p) => picked.has(p.code)).length;
  const togglePick = (code: string) => setPicked((s) => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });
  const toggleSkip = (id: string) => setSkipped((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // ขั้น 2: แท็บร้าน → สินค้าที่กำลังดูก่อนส่ง
  const lineRows = activePf ? rows[activePf.code] ?? [] : [];
  const focusRow = lineRows.find((r) => r.id === focus) ?? lineRows[0] ?? null;
  // ต้องคงที่ (หน้าดูก่อนส่งโหลดใหม่เมื่อ onLoaded เปลี่ยน)
  const onLazLoaded = useCallback((pv: LazCreatePreview, blockers: string[]) => {
    setPvState((s) => ({ ...s, [`lazada:${pv.parent_id}`]: pv.missing.length + blockers.filter((b) => !b.startsWith("มีบน Lazada")).length }));
  }, []);
  const onTtLoaded = useCallback((pv: TtsCreatePreview, blockers: string[]) => {
    setPvState((s) => ({ ...s, [`tiktok:${pv.parent_id}`]: pv.missing.length + blockers.filter((b) => !b.startsWith("มีบน TikTok")).length }));
  }, []);
  const onSpLoaded = useCallback((pv: ShopeeCreatePreview, blockers: string[]) => {
    setPvState((s) => ({ ...s, [`shopee:${pv.parent_id}`]: pv.missing.length + blockers.filter((b) => !b.startsWith("มีบน Shopee")).length }));
  }, []);
  const onPvLoaded = useCallback((pv: LineCreatePreview) => {
    setPvState((s) => ({ ...s, [`line_shopping:${pv.parent_id}`]: pv.missing.length + pv.blockers.filter((b) => !b.startsWith("มีบน LINE")).length }));
  }, []);

  const confirmWord = t(ADD_CONFIRM_WORD, "CONFIRM");
  // ---------- ขั้น 3: ลง ----------
  const run = async () => {
    if (needTyped && typed.trim() !== confirmWord) { toast.warning(t(`พิมพ์ "${confirmWord}" ก่อนลงจริง`, `Type "${confirmWord}" before listing`)); return; }
    if (banWordCount && !wordsOk) { toast.warning(t("มีคำที่ร้านแบน — แก้ข้อความก่อน หรือติ๊ก \"ลงต่อทั้งที่มีคำนี้\"", "Contains words the shop bans — edit the text or tick \"List anyway\"")); return; }
    // ⚠️ ต้องอยู่ก่อน await แรก (ยังอยู่ในจังหวะกด) — เปิดแท็บรอไว้ ส่งเสร็จพาไปหน้าที่เลือก (ปิดฟีเจอร์ = ไม่เปิดอะไร)
    const pushSession = pushOpen.prepare(plan.filter((x) => x.decision === "publish" && liveCreateEndpoint(x.pf.code)).map((x) => ({ code: x.pf.code })));
    setRunning(true); stopRef.current = false;
    const res: Outcome[] = [];
    const rule = normalizePriceRule(null);   // ร้านได้ราคา ERP เสมอ (เลิก +% 2026-12-16)
    const toCreate: { pf: Pf; id: string }[] = [];
    try {
      // 1) บันทึกร่าง (ทุกตัวที่ไม่ข้าม) — ร่างคือสิ่งที่ "ลงจริง" ใช้ส่งขึ้นร้าน
      const prepTotal = plan.filter((x) => x.decision === "prepare" || x.decision === "publish").length;
      let done = 0;
      setProgress({ done: 0, total: prepTotal, label: t("กำลังบันทึกร่าง", "Saving drafts") });
      for (const p of pickedPfs) {
        const mine = plan.filter((x) => x.pf.code === p.code && (x.decision === "prepare" || x.decision === "publish"));
        for (let i = 0; i < mine.length; i += 100) {
          const chunk = mine.slice(i, i + 100);
          // ร้านที่มีหน้าดูก่อนส่ง (LINE / Lazada) ห้ามเขียนทับ — ผู้ใช้แก้ร่างไว้แล้วในขั้น 2 · ลงร้านอื่น: ร่าง LINE มีค่าที่คัดลอกมา ห้ามทับ
          const keepDraft = previewPfs.includes(p) || (copyMode && p.code === "line_shopping");
          const r = await apiFetch("/api/product-platforms/prepare", { method: "POST", body: JSON.stringify({ platform_code: p.code, parent_sku_ids: chunk.map((x) => x.row.id), price_rule: rule, overwrite: keepDraft ? false : overwrite }) });
          const j = await r.json();
          if (j.error) { for (const x of chunk) res.push({ parent_id: x.row.id, platform: p.name_th, ok: false, text: t(`บันทึกร่างไม่สำเร็จ: ${j.error}`, `Draft not saved: ${j.error}`) }); }
          else {
            for (const it of (j.results ?? []) as { parent_sku_id: string; result: string; ready: boolean; blockers?: string[] }[]) {
              const x = chunk.find((c) => c.row.id === it.parent_sku_id);
              if (!x) continue;
              if (it.result === "skipped_listed") { res.push({ parent_id: x.row.id, platform: p.name_th, ok: true, text: t("มีบนร้านแล้ว — ข้าม", "Already on the shop — skipped") }); continue; }
              if (x.decision === "publish" && it.ready) toCreate.push({ pf: p, id: x.row.id });
              else res.push({ parent_id: x.row.id, platform: p.name_th, ok: true, text: it.ready ? t("บันทึกร่างแล้ว · พร้อมลง", "Draft saved · ready to list") : ((it.blockers ?? []).length ? t(`บันทึกร่างแล้ว · ยังขาด ${(it.blockers ?? []).length} ข้อ`, `Draft saved · ${(it.blockers ?? []).length} items missing`) : t("บันทึกร่างแล้ว · ยังขาดข้อมูล", "Draft saved · information missing")) });
            }
          }
          done += chunk.length; setProgress({ done, total: prepTotal, label: t("กำลังบันทึกร่าง", "Saving drafts") });
        }
      }
      // 2) ลงจริง ทีละตัว (กันกดรัว + server ล็อกซ้ำอีกชั้น) · กดหยุดได้ระหว่างทาง
      setProgress({ done: 0, total: toCreate.length, label: t("กำลังลงบนร้าน", "Listing on the shop") });
      for (let i = 0; i < toCreate.length; i++) {
        const { pf, id } = toCreate[i];
        if (stopRef.current) { res.push({ parent_id: id, platform: pf.name_th, ok: false, text: t("หยุดก่อนลง (บันทึกร่างไว้แล้ว)", "Stopped before listing (draft saved)") }); continue; }
        const endpoint = liveCreateEndpoint(pf.code);
        if (!endpoint) { res.push({ parent_id: id, platform: pf.name_th, ok: true, text: t("บันทึกร่างแล้ว · ร้านนี้ยังไม่เปิดลงจริง", "Draft saved · live listing is not open for this shop") }); continue; }
        // กำลังทำตัวไหน (โชว์ระหว่างรอ) — TikTok ฝากรูป + สร้างฉบับร่าง ใช้เวลาหลายวินาที
        setProgress({ done: i, total: toCreate.length, label: t("กำลังลงบนร้าน", "Listing on the shop"), current: `${nameOf(id)} → ${pf.name_th}`, hint: creatorOf(pf.code)?.mode === "draft" ? t("ตรวจข้อมูล → ฝากรูป → สร้างฉบับร่าง → บันทึกในระบบ (ประมาณ 10–20 วินาทีต่อสินค้า)", "Check data → upload images → create draft → save in the system (about 10–20 seconds per product)")
          : pf.code === "shopee" ? t(`ตรวจข้อมูล → ฝากรูป → สร้างสินค้า (ปิดขาย) → รอ Shopee 6 วิ → สร้างตัวเลือก → บันทึกในระบบ (ประมาณ 20–30 วินาทีต่อสินค้า · เหลือ ${toCreate.length - i} ตัว ≈ ${Math.ceil(((toCreate.length - i) * 25) / 60)} นาที · เปิดหน้านี้ค้างไว้)`, `Check data → upload images → create product (hidden) → wait 6 s for Shopee → create options → save in the system (about 20–30 seconds per product · ${toCreate.length - i} left ≈ ${Math.ceil(((toCreate.length - i) * 25) / 60)} min · keep this page open)`) : undefined });
        try {
          const r = await apiFetch(endpoint, { method: "POST", body: JSON.stringify({ parent_sku_id: id, display: displayOf(pf.code), ...(displayOf(pf.code) === "onsale" ? { stock: "erp" } : {}) }) });
          const j = await r.json();
          const steps = Array.isArray(j.steps) ? (j.steps as CreateStep[]) : undefined;
          if (j.error || j.ok === false) res.push({ parent_id: id, platform: pf.name_th, ok: false, text: t(`ลงไม่สำเร็จ: ${j.error ?? "ไม่ทราบสาเหตุ"}`, `Not listed: ${j.error ?? "unknown reason"}`), steps });
          else {
            // รูปในรายละเอียด (ทดลอง) — พลาดไม่ทำให้ลงไม่สำเร็จ แค่บอกให้รู้
            const di = j.desc_images as { ok: boolean; present: number; total: number; error: string | null } | null | undefined;
            const diText = di ? (di.ok ? t(` · รูปในรายละเอียด ${di.present} รูป`, ` · ${di.present} images in the description`) : t(` · รูปในรายละเอียดไม่สำเร็จ (${di.error ?? "ไม่ทราบสาเหตุ"})`, ` · description images failed (${di.error ?? "unknown reason"})`)) : "";
            // ของขวัญ: LINE ไม่รับผ่าน API (ทดสอบ 2026-11-10) → เตือนให้ไปติ๊กเอง พร้อมค่าที่ตั้งใจไว้
            const gf = j.gift as { manual?: boolean; want?: { status: string; categories: string[] } } | null | undefined;
            const gfText = gf?.manual && gf.want ? t(` · ของขวัญ: ไปติ๊กเองใน LINE (${gf.want.status === "gift_only" ? "เฉพาะของขวัญ" : "เปิด"}${gf.want.categories.length ? ` · ${gf.want.categories.join(", ")}` : ""})`, ` · Gift: tick it yourself in LINE (${gf.want.status === "gift_only" ? "gift only" : "on"}${gf.want.categories.length ? ` · ${gf.want.categories.join(", ")}` : ""})`) : "";
            const dp = j.display as { ok: boolean; status: "onsale" | "hide"; error?: string | null } | null | undefined;
            const dpText = dp ? (dp.ok ? (dp.status === "onsale" ? (pf.code === "tiktok" ? t(" · ส่งเปิดขายแล้ว (TikTok ตรวจสินค้าก่อนขึ้นขาย)", " · sent for sale (TikTok reviews it before it goes live)") : t(" · เปิดขายแล้ว", " · on sale")) : t(" · ปิดขายไว้", " · hidden")) : t(` · เปิดขายไม่สำเร็จ (ยังปิดขายอยู่)${dp.error ? `: ${dp.error}` : ""}`, ` · could not open for sale (still hidden)${dp.error ? `: ${dp.error}` : ""}`)) : "";
            // สถานะบนร้านหลังส่ง → หน้าสินค้าพร้อมไหม (ร่าง/ปิดขาย/Lazada รอตรวจ = เปิด Seller Center แทน)
            // สต๊อกจากระบบ (ขั้น "สต๊อก") — ใช้ยอดเท่าไร / ทำไมไม่ได้เปิดขาย
            const os = j.open_stock as { used: boolean; summary: string; reason: string | null } | null | undefined;
            const osText = os ? (os.used ? t(` · สต๊อกจากระบบ: ${os.summary}`, ` · system stock: ${os.summary}`) : t(` · ไม่ได้เปิดขาย: ${os.reason ?? "ยอดสต๊อกไม่พอ"}`, ` · not opened for sale: ${os.reason ?? "not enough stock"}`)) : "";
            const state: PushedState = j.draft ? "draft" : pf.code === "lazada" || pf.code === "tiktok" ? "review" : !dp ? "live" : dp.ok && dp.status === "onsale" ? "live" : "hidden";
            const link = { code: pf.code, productId: j.product_id ? String(j.product_id) : null, state, stockFromErp: !!os?.used };
            if (j.draft) { res.push({ parent_id: id, platform: pf.name_th, ok: true, steps, ...link, text: `${t("สร้างฉบับร่างบนร้านแล้ว", "Draft created on the shop")}${j.product_id ? ` (#${j.product_id})` : ""}${t(" · ยังไม่ขึ้นขาย — ตรวจ/กรอกช่องที่เหลือ/แก้สต๊อกเป็นจำนวนจริง (ร่างใส่ไว้ 1 ชิ้น) แล้วกดเผยแพร่ในหลังร้าน", " · not on sale yet — check it, fill in the rest, set the real stock (the draft has 1 piece), then publish in the seller center")}${osText}${Array.isArray(j.warnings) && j.warnings.length ? ` · ${(j.warnings as string[]).slice(0, 2).join(" · ")}` : ""}` }); }
            else res.push({ parent_id: id, platform: pf.name_th, ok: true, steps, ...link, text: `${t("ลงบนร้านแล้ว", "Listed on the shop")}${j.product_id ? ` (#${j.product_id})` : ""}${dpText}${osText}${gfText}${diText}` });
          }
        } catch (e) { res.push({ parent_id: id, platform: pf.name_th, ok: false, text: t(`ลงไม่สำเร็จ: ${(e as Error).message}`, `Not listed: ${(e as Error).message}`) }); }
        setProgress({ done: i + 1, total: toCreate.length, label: t("กำลังลงบนร้าน", "Listing on the shop") });
      }
      for (const x of plan) if (x.decision.startsWith("skip")) res.push({ parent_id: x.row.id, platform: x.pf.name_th, ok: x.decision === "skip_listed", text: addDecisionLabel(x.decision) });
    } finally {
      setRunning(false);
      setOutcomes(res);
      pushSession.finish(res.filter((o) => o.ok && o.code && o.productId).map((o) => ({
        code: o.code!, shopName: o.platform, productId: o.productId!, label: nameOf(o.parent_id), state: o.state, shopRef: shopRefs[o.code!] ?? null,
      })));
      onDone?.();
    }
  };

  // ---------- แสดงผล ----------
  const brandOf = (id: string) => stockData.find((d) => d.parent_id === id)?.brand_id ?? brandId ?? null;
  const nameOf = (id: string) => { const p = list.find((x) => x.id === id); return p ? `${p.code}${p.name ? ` · ${p.name}` : ""}` : id; };
  const fails = outcomes?.filter((o) => !o.ok) ?? [];
  const stockFillParents = [...new Set((outcomes ?? []).filter((o) => publishNeedsStockFill({ ok: o.ok, code: o.code, stock_from_erp: o.stockFromErp }) && o.productId).map((o) => o.parent_id))];
  const lineFail = fails.some((o) => o.text.startsWith("ลงไม่สำเร็จ") || o.text.startsWith("Not listed"));
  const title = outcomes ? (soloPf ? t(`ผลการลงสินค้า: ${soloPf.name_th}`, `Listing result: ${soloPf.name_th}`) : t("ผลการลงสินค้า", "Listing result"))
    : copyMode ? t(`ลงร้านอื่นจาก ${sourceNames} · ${list.length.toLocaleString()} สินค้า`, `List on another shop from ${sourceNames} · ${list.length.toLocaleString()} products`)
    : soloPf ? t(`ลงสินค้า: ${soloPf.name_th}`, `List product: ${soloPf.name_th}`)
    : t(`ลงสินค้า · ${list.length.toLocaleString()} สินค้า`, `List products · ${list.length.toLocaleString()}`);
  const STEPS = stepLabels();
  // ลงร้านเดียว = ตัดขั้น "เลือกร้าน" ออกจากแถบขั้นตอน (เลขขั้นในโค้ดยังเป็น 2-4 เหมือนเดิม)
  const firstStep = solo ? 2 : 1;
  const visSteps = STEPS.slice(firstStep - 1);
  const visStep = Math.max(1, step - firstStep + 1);

  const footer = outcomes ? (
    <NextShopFooter next={next} auto={next?.auto !== false && fails.length === 0} onClose={onClose} />
  ) : (
    <div className="flex items-center justify-between gap-2">
      {solo && step <= 2
        ? <button type="button" onClick={onClose} className="h-9 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">{t("ปิด", "Close")}</button>
        : <button type="button" onClick={goBack} disabled={step === 1 || running} className="h-9 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50 disabled:invisible">{t("ย้อนกลับ", "Back")}</button>}
      <span className="text-xs text-slate-500">{t("ขั้น", "Step")} {visStep}/{visSteps.length} · {visSteps[visStep - 1]}</span>
      {step < STEP_LAST ? (
        <button type="button" onClick={() => void goNext()} disabled={checking || preparing || !!copying || (step === 1 && (!pfs || solo))} className="h-9 shrink-0 whitespace-nowrap px-4 text-sm rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">{step === 2 ? (stockShops.length ? t("ถัดไป: สต๊อก", "Next: Stock") : t("ถัดไป: ยืนยัน", "Next: Confirm")) : step === 3 ? t("ถัดไป: ยืนยัน", "Next: Confirm") : t("ถัดไป", "Next")}</button>
      ) : running ? (
        <button type="button" onClick={() => { stopRef.current = true; }} className="h-9 px-4 text-sm rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50">{t("หยุด", "Stop")}</button>
      ) : (
        <button type="button" onClick={() => void run()} disabled={!canEdit || summary.publish + summary.prepare === 0} className="h-9 px-4 text-sm rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">
          {summary.publish > 0 ? t(`ลงสินค้า (${summary.publish.toLocaleString()} ลงจริง)`, `List (${summary.publish.toLocaleString()} live)`) : t(`บันทึกร่าง (${summary.prepare.toLocaleString()})`, `Save drafts (${summary.prepare.toLocaleString()})`)}
        </button>
      )}
    </div>
  );

  return (
    <>
      <ERPModal open={open} onClose={() => { if (!running) onClose(); }} title={title} size="lg" footer={footer}
        closeOnBackdrop={false} hasUnsavedChanges={running} storageKey="add-to-platform-wizard"
        description={parents.length > ADD_MAX_ITEMS ? t(`เลือกมา ${parents.length.toLocaleString()} ตัว — ลงได้ครั้งละ ${ADD_MAX_ITEMS} ตัว (ใช้ ${ADD_MAX_ITEMS} ตัวแรก)`, `${parents.length.toLocaleString()} selected — up to ${ADD_MAX_ITEMS} at a time (the first ${ADD_MAX_ITEMS} are used)`) : undefined}>
        {!outcomes && (
          <ol className="flex flex-wrap items-center gap-1.5 mb-3 text-xs">
            {visSteps.map((s, i) => (
              <li key={s} className={`inline-flex items-center gap-1.5 ${i + 1 === visStep ? "text-violet-700 font-medium" : i + 1 < visStep ? "text-emerald-700" : "text-slate-400"}`}>
                <span className={`h-5 w-5 rounded-full border inline-flex items-center justify-center ${i + 1 === visStep ? "border-violet-400 bg-violet-50" : i + 1 < visStep ? "border-emerald-300 bg-emerald-50" : "border-slate-200"}`}>{i + 1 < visStep ? <Icon name="done" /> : i + 1}</span>
                {s}{i < visSteps.length - 1 && <span className="w-4 h-px bg-slate-200 ml-1" />}
              </li>
            ))}
          </ol>
        )}
        {/* ลงร้านเดียว: ชื่อร้าน + วิธีลง (เดิมอยู่ในขั้นเลือกร้าน) */}
        {!outcomes && soloPf && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/40 px-3 py-2">
            <span className="inline-flex min-w-fit flex-1 items-center gap-2 whitespace-nowrap text-sm font-medium"><PlatformIcon code={soloPf.code} iconKey={soloPf.icon_key} size={20} />{soloPf.name_th}</span>
            {realOk(soloPf) && canEdit ? (
              <select value={real.has(soloPf.code) ? "real" : "draft"} disabled={running || checking || preparing} onChange={(e) => setMode(soloPf.code, e.target.value)}
                aria-label={t("วิธีลง", "How to list")} className="h-10 rounded-md border border-slate-200 bg-white px-2 text-sm disabled:opacity-50 sm:h-8 sm:text-xs">
                <option value="real">{creatorOf(soloPf.code)?.mode === "draft" ? t("ลงเป็นฉบับร่างบนร้าน", "Create a draft on the shop") : t("ลงบนร้านจริง", "List on the shop")}</option>
                <option value="draft">{t("บันทึกร่างอย่างเดียว", "Save draft only")}</option>
              </select>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{liveCreateEndpoint(soloPf.code) && !canPublish ? t("บันทึกร่าง · ลงจริงต้องมีสิทธิ์ลงขาย", "Draft only · listing needs the publish permission") : t("บันทึกร่าง", "Save draft")}</span>
            )}
            {!hasCreatePreview(soloPf.code) && canEdit && (
              <label className="flex items-center gap-2 text-xs text-slate-500">{t("ร่างเดิม", "Existing draft")}
                <select value={overwrite ? "1" : "0"} disabled={running} onChange={(e) => setOverwrite(e.target.value === "1")} className="h-10 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800 sm:h-8 sm:text-xs">
                  <option value="0">{t("เติมเฉพาะช่องที่ว่าง", "Fill empty fields only")}</option>
                  <option value="1">{t("เขียนทับด้วยข้อมูลในระบบ", "Overwrite with system data")}</option>
                </select>
              </label>
            )}
            {creatorOf(soloPf.code) && !creatorOf(soloPf.code)!.live && <p className="basis-full text-[11px] text-slate-500">{creatorReason(soloPf.code)}</p>}
            {!canEdit && <p className="basis-full text-xs text-rose-700">{t("คุณไม่มีสิทธิ์บันทึกร่าง/ลงสินค้า (ดูได้อย่างเดียว)", "You can't save drafts or list products (view only)")}</p>}
          </div>
        )}

        {outcomes ? (
          <div className="space-y-2">
            {/* แอนิเมชันบอกผล (ของกลาง ResultBurst) — สำเร็จหมด / ไม่สำเร็จหมด / บางส่วน */}
            <ResultBurst key={`rb-${outcomes.length}-${fails.length}`} tone={resultTone(outcomes.length - fails.length, fails.length)}
              title={fails.length === 0 ? t("ลงสำเร็จทั้งหมด", "All listed") : fails.length === outcomes.length ? t("ลงไม่สำเร็จ", "Not listed") : t(`สำเร็จ ${(outcomes.length - fails.length).toLocaleString()} · ไม่สำเร็จ ${fails.length.toLocaleString()}`, `${(outcomes.length - fails.length).toLocaleString()} succeeded · ${fails.length.toLocaleString()} failed`)}
              detail={fails.length > 0 ? t("ดูเหตุผลของแต่ละตัวด้านล่าง", "See the reason for each one below") : undefined} />
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="text-emerald-700">{t("สำเร็จ", "Succeeded")} {(outcomes.length - fails.length).toLocaleString()}</span>
              {fails.length > 0 && <span className="text-rose-700">{t("ไม่สำเร็จ", "Failed")} {fails.length.toLocaleString()}</span>}
            </div>
            {lineFail && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{t("ตัวที่ลงไม่สำเร็จ: ถ้าไม่แน่ใจว่าร้านสร้างไปแล้วหรือยัง ให้กด \"ดึงสินค้าจากร้าน\" ก่อนลองใหม่ — ระบบจะไม่สร้างซ้ำตัวที่จับคู่บนร้านแล้ว", "Not listed: if you are not sure whether the shop already created it, press \"Pull products from shop\" before trying again — products already matched on the shop are not created twice")}</p>
            )}
            {stockFillParents.length > 0 && <PublishStockFill parentIds={stockFillParents} />}
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[50vh] overflow-auto">
              {outcomes.map((o, i) => (
                <div key={`${o.parent_id}-${o.platform}-${i}`} className="rb-row flex items-start gap-2 px-3 py-2 text-sm" style={{ animationDelay: `${Math.min(i, 12) * 50}ms` }}>
                  <span className={o.ok ? "text-emerald-600" : "text-rose-600"}><Icon name={o.ok ? "done" : "warning"} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{nameOf(o.parent_id)}</div>
                    <div className="text-xs text-slate-500">{o.platform} · {o.text}</div>
                    {o.steps && o.steps.length > 0 && <CreateStepsLine steps={o.steps} />}
                    {o.code && o.productId && (() => {
                      const lk = listingLinks(o.code, o.productId);
                      return (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          <a href={erpListingUrl(o.code, o.productId, brandOf(o.parent_id))} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 px-2 text-xs text-violet-700 hover:bg-violet-50">
                            <Icon name="list" />{t("จัดการในระบบ", "Manage in the system")}
                          </a>
                          {lk.sellerCenter && (
                            <a href={lk.sellerCenter} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50">
                              <Icon name="open" />{t("เปิดในหลังร้าน", "Open in seller center")}{lk.sellerExact ? "" : t(` (ค้นรหัส #${o.productId})`, ` (search #${o.productId})`)}
                            </a>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : step === 1 ? (
          !pfs || solo ? <LoadingState label={t("กำลังโหลดร้าน...", "Loading shop...")} /> : (
            <div className="space-y-3">
              {copyMode && (
                <p className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
                  <Icon name="documents" /> {t(`ใช้รายการบน ${sourceNames} เป็นต้นแบบ — ขั้นถัดไปจะดึงชื่อ รายละเอียด รูป และน้ำหนักจากร้านต้นทางมาใส่ให้ (ช่องที่ร้านไม่มีใช้ข้อมูลในระบบ) และเลือกเปลี่ยนได้ทีละช่อง · ตอนนี้คัดลอกได้เฉพาะไป LINE SHOPPING · สต๊อกไม่คัดลอก`, `Using the ${sourceNames} listing as the template — the next step copies its title, description, images and weight (system data fills anything missing), and you can change each field · copying currently works to LINE SHOPPING only · stock is not copied`)}
                </p>
              )}
              {/* ร้านที่ลงจริงได้ (มีตัวเชื่อม) — เด่น */}
              {realPfs.map((p) => {
                const on = picked.has(p.code);
                return (
                  <div key={p.id} className={`rounded-xl border px-3 py-2.5 ${on ? "border-violet-400 bg-violet-50/40" : "border-slate-200"}`}>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="flex min-w-[10rem] flex-1 cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={on} onChange={() => togglePick(p.code)} />
                        <PlatformIcon code={p.code} iconKey={p.icon_key} size={20} /><span className="text-sm font-medium">{p.name_th}</span>
                        <span className="text-[11px] text-emerald-700">{creatorOf(p.code)?.mode === "draft" ? t("ลงเป็นฉบับร่างบนร้านได้", "Can create a draft on the shop") : t("ลงบนร้านจริงได้", "Can list on the shop")}</span>
                      </label>
                      {canPublish ? (
                        <select value={real.has(p.code) ? "real" : "draft"} disabled={!on}
                          onChange={(e) => setMode(p.code, e.target.value)}
                          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs disabled:opacity-50">
                          <option value="real">{creatorOf(p.code)?.mode === "draft" ? t("ลงเป็นฉบับร่างบนร้าน", "Create a draft on the shop") : t("ลงบนร้านจริง", "List on the shop")}</option>
                          <option value="draft">{t("บันทึกร่างอย่างเดียว", "Save draft only")}</option>
                        </select>
                      ) : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{t("บันทึกร่าง · ลงจริงต้องมีสิทธิ์ลงขาย", "Draft only · listing needs the publish permission")}</span>}
                    </div>
                    {creatorOf(p.code)?.note && <p className="mt-1 pl-6 text-[11px] text-sky-700">{t(creatorOf(p.code)!.note!, creatorOf(p.code)!.noteEn ?? creatorOf(p.code)!.note!)}</p>}
                    {on && realOn(p) && <p className="mt-1 pl-6 text-[11px] text-slate-500">{t("ขั้นถัดไปจะเห็นทุกอย่างที่จะส่งขึ้นร้าน (รูป ชื่อ หมวด รายละเอียด ราคา สต๊อก) ว่ามาจากไหน และแก้ได้ก่อนลง", "The next step shows everything that will be sent (images, title, category, description, price, stock), where it comes from, and lets you edit it first")}</p>}
                  </div>
                );
              })}

              {/* ร้านที่ดูก่อนส่งได้ แต่ยังไม่เปิดลงจริง (เช่น Lazada ช่วงแคมเปญ) — เด่น + บอกเหตุผล · ลงรอบนี้ = บันทึกร่าง */}
              {soonPfs.map((p) => {
                const on = picked.has(p.code);
                return (
                  <div key={p.id} className={`rounded-xl border px-3 py-2.5 ${on ? "border-violet-400 bg-violet-50/40" : "border-slate-200"}`}>
                    <label className="flex cursor-pointer flex-wrap items-center gap-2">
                      <input type="checkbox" checked={on} onChange={() => togglePick(p.code)} />
                      <PlatformIcon code={p.code} iconKey={p.icon_key} size={20} /><span className="text-sm font-medium">{p.name_th}</span>
                      <span className="text-[11px] text-sky-700">{t("ดูก่อนส่งได้ · บันทึกร่าง", "Preview available · saves a draft")}</span>
                    </label>
                    <p className="mt-1 pl-6 text-[11px] text-slate-500">{creatorReason(p.code)}</p>
                  </div>
                );
              })}

              {/* ร้านอื่น (ยังลงจริงไม่ได้) — พับไว้ */}
              {draftPfs.length > 0 && (
                <div className="rounded-xl border border-dashed border-slate-300">
                  <button type="button" onClick={() => setOthersOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-600">
                    <Icon name="store" />{t(`ร้านอื่น ${draftPfs.length.toLocaleString()} ร้าน`, `${draftPfs.length.toLocaleString()} other shops`)}
                    <span className="text-xs text-slate-400">{t("· บันทึกร่างไว้ก่อน (ยังลงจริงไม่ได้)", "· drafts only (can't list live yet)")}</span>
                    <span className="ml-auto text-xs text-violet-700">{pickedDraftN > 0 ? t(`เลือก ${pickedDraftN} · `, `${pickedDraftN} selected · `) : ""}{othersOpen ? t("ซ่อน", "Hide") : t("แสดง", "Show")}</span>
                  </button>
                  {othersOpen && (
                    <div className="space-y-2 border-t border-slate-100 px-3 py-2.5">
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                        {draftPfs.map((p) => (
                          <label key={p.id} className="inline-flex cursor-pointer items-center gap-1.5 text-sm">
                            <input type="checkbox" checked={picked.has(p.code)} onChange={() => togglePick(p.code)} />
                            <PlatformIcon code={p.code} iconKey={p.icon_key} size={16} />{p.name_th}
                          </label>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-slate-500">{t("ร่างเดิม", "Existing draft")}</span>
                        <select value={overwrite ? "1" : "0"} onChange={(e) => setOverwrite(e.target.value === "1")} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-sm">
                          <option value="0">{t("เติมเฉพาะช่องที่ว่าง", "Fill empty fields only")}</option>
                          <option value="1">{t("เขียนทับด้วยข้อมูลในระบบ", "Overwrite with system data")}</option>
                        </select>
                      </div>
                      <p className="text-[11px] text-slate-400">{t("ร่าง = เตรียมข้อมูลไว้ในระบบ ยังไม่ขึ้นร้าน · ลงจริงได้เมื่อต่อตัวเชื่อมของร้านนั้นแล้ว", "Draft = prepared in the system, not on the shop yet · live listing works once that shop is connected")}</p>
                    </div>
                  )}
                </div>
              )}
              {!canEdit && <p className="text-xs text-rose-700">{t("คุณไม่มีสิทธิ์บันทึกร่าง/ลงสินค้า (ดูได้อย่างเดียว)", "You can't save drafts or list products (view only)")}</p>}
            </div>
          )
        ) : step === 2 ? (
          checking && Object.keys(rows).length === 0 ? <LoadingState label={t("กำลังตรวจความครบ...", "Checking for missing information...")} /> : checkErr ? (
            <div className="space-y-2 text-sm text-rose-700"><p>{checkErr}</p><button type="button" onClick={() => void check()} className="h-8 rounded-lg border border-slate-200 px-3 text-sm">{t("ลองใหม่", "Try again")}</button></div>
          ) : preparing ? <LoadingState label={t("กำลังเตรียมข้อมูลที่จะส่งขึ้นร้าน...", "Preparing what will be sent to the shop...")} /> : copying ? (
            <LoadingState label={t(`กำลังดึงข้อมูลจาก ${sourceNames} ${copying.done.toLocaleString()}/${copying.total.toLocaleString()}...`, `Fetching from ${sourceNames} ${copying.done.toLocaleString()}/${copying.total.toLocaleString()}...`)} />
          ) : (
            <div className="space-y-4">
              {activePf && (
                <div className="space-y-2">
                  {previewPfs.length > 1 ? (
                    <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-2" role="tablist" aria-label={t("ร้านที่จะลง", "Shops to list on")}>
                      {previewPfs.map((p) => (
                        <button key={p.id} type="button" role="tab" aria-selected={p === activePf} onClick={() => setTab(p.code)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm ${p === activePf ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                          <PlatformIcon code={p.code} iconKey={p.icon_key} size={16} />{p.name_th}
                          {!realOn(p) && <span className="text-[10px] text-sky-700">{t("ร่าง", "Draft")}</span>}
                        </button>
                      ))}
                    </div>
                  ) : <div className="flex items-center gap-1.5 text-sm font-medium">{!solo && <><PlatformIcon code={activePf.code} iconKey={activePf.icon_key} size={16} />{activePf.name_th} — </>}{t("สิ่งที่จะส่งขึ้นร้าน", "What will be sent to the shop")}</div>}
                  {activePf.code === "shopee" && canEdit && lineRows.filter((r) => !isOnShop(r) && !skipped.has(r.id)).length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
                      <Icon name="info" /><span className="min-w-0 flex-1">{t("หมวดที่ระบบเดาต้องยืนยันก่อนลง — ยืนยันทีละหลายตัวได้ในตารางเดียว", "Guessed categories must be confirmed before listing — confirm many at once in one table")}</span>
                      <button type="button" onClick={() => setSpBulkCat(true)} className="h-7 rounded-md bg-violet-600 px-2.5 text-xs text-white hover:bg-violet-700">{t("ยืนยันหมวด Shopee ทีละหลายตัว", "Confirm Shopee categories in bulk")} ({lineRows.filter((r) => !isOnShop(r) && !skipped.has(r.id)).length.toLocaleString()})</button>
                    </div>
                  )}
                  {activePf.code === "shopee" && spBulkCat && (
                    <ShopeeBulkCategoryDialog open parentIds={lineRows.filter((r) => !isOnShop(r) && !skipped.has(r.id)).map((r) => r.id)} canEdit={canEdit}
                      onClose={() => setSpBulkCat(false)} onSaved={() => { setPvNonce((n) => n + 1); void check(); }} />
                  )}
                  {lineRows.length > 1 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {lineRows.map((r) => {
                        const shop = isOnShop(r); const sk = skipped.has(r.id);
                        const miss = pvState[`${activePf.code}:${r.id}`] ?? (r.ready_now ? 0 : 1);
                        return (
                          <button key={r.id} type="button" onClick={() => setFocus(r.id)}
                            className={`max-w-[12rem] shrink-0 rounded-lg border px-2 py-1 text-left text-xs ${focus === r.id ? "border-violet-400 bg-violet-50" : "border-slate-200 hover:bg-slate-50"} ${shop || sk ? "opacity-60" : ""}`}>
                            <div className="flex items-center gap-1">
                              <span className={shop || sk ? "text-slate-400" : miss ? "text-rose-600" : "text-emerald-600"}><Icon name={shop ? "store" : sk ? "cancel" : miss ? "warning" : "done"} /></span>
                              <span className="truncate font-mono">{r.code}</span>
                            </div>
                            <div className="truncate text-slate-500">{shop ? t("มีบนร้านแล้ว", "On the shop") : sk ? t("ข้ามตัวนี้", "Skipped") : miss ? t(`ขาด ${miss} อย่าง`, `${miss} missing`) : t("พร้อมลง", "Ready")}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {focusRow && (isOnShop(focusRow) ? (
                    <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">{focusRow.name || focusRow.code} {t("มีบนร้านแล้ว — ไม่ลงซ้ำ", "is already on the shop — it won't be listed again")}</p>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 text-sm"><span className="font-medium">{focusRow.name || focusRow.code}</span> <span className="font-mono text-[11px] text-slate-400">{focusRow.code}</span></div>
                        <div className="flex gap-1">
                          {canTask && <button type="button" onClick={() => setTaskFor([{ id: focusRow.id, code: focusRow.code, name: focusRow.name || focusRow.code }])} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50"><Icon name="add" />{t("สร้างงานให้ทีมเติม", "Create a task to fill it in")}</button>}
                          <button type="button" onClick={() => toggleSkip(focusRow.id)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{skipped.has(focusRow.id) ? t("เอากลับมา", "Bring back") : t("ข้ามตัวนี้", "Skip this one")}</button>
                        </div>
                      </div>
                      {skipped.has(focusRow.id)
                        ? <p className="py-3 text-center text-xs text-slate-500">{t("ข้ามตัวนี้ — จะไม่ลงร้าน", "Skipped — it won't be listed")}</p>
                        : activePf.code === "lazada" ? (
                          <LazadaCreatePreviewEditor key={`laz:${focusRow.id}:${pvNonce}`} parentId={focusRow.id} canEdit={canEdit} onLoaded={onLazLoaded} />
                        ) : activePf.code === "tiktok" ? (
                          <TiktokCreatePreviewEditor key={`tts:${focusRow.id}:${pvNonce}`} parentId={focusRow.id} canEdit={canEdit} onLoaded={onTtLoaded} />
                        ) : activePf.code === "shopee" ? (
                          <ShopeeCreatePreviewEditor key={`spe:${focusRow.id}:${pvNonce}`} parentId={focusRow.id} canEdit={canEdit} onLoaded={onSpLoaded} />
                        ) : (
                          <>
                            {/* ลงร้านอื่น: ตารางจับคู่ช่อง (ร้านต้นทาง / ข้อมูลในระบบ) — ใช้แล้วหน้าดูก่อนส่งด้านล่างโหลดใหม่ */}
                            {sources?.[focusRow.id] && (
                              <>
                                {copyErr[focusRow.id] && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"><Icon name="warning" /> {t("คัดลอกจากร้านต้นทางไม่สำเร็จ:", "Could not copy from the source shop:")} {copyErr[focusRow.id]} {t("— ด้านล่างเป็นข้อมูลในระบบ", "— system data is shown below")}</p>}
                                <CopyMappingTable key={`copy-${focusRow.id}`} listingId={sources[focusRow.id].listing_id} canEdit={canEdit} canEditPrice={canEditPrice}
                                  onApplied={() => { copiedRef.current.add(focusRow.id); setCopyErr((m) => { const n = { ...m }; delete n[focusRow.id]; return n; }); setPvNonce((n) => n + 1); }} />
                              </>
                            )}
                            <LineCreatePreviewEditor key={`${focusRow.id}:${pvNonce}`} parentId={focusRow.id} canEdit={canEdit} canEditPrice={canEditPrice} onLoaded={onPvLoaded} />
                          </>
                        )}
                    </div>
                  ))}
                </div>
              )}

              {othersPfs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-medium text-slate-700">{previewPfs.length ? t("ร้านอื่น — บันทึกร่างไว้ก่อน", "Other shops — save drafts for now") : t("ความครบของข้อมูล", "Information check")}</div>
                  {copyMode && othersPfs.some((p) => p.code === "line_shopping") && (
                    <p className="text-xs text-violet-700">{t(`คัดลอกข้อมูลจาก ${sourceNames} ลงร่าง LINE แล้ว ${copiedRef.current.size.toLocaleString()} ตัว`, `Copied ${copiedRef.current.size.toLocaleString()} from ${sourceNames} to LINE drafts`)}{Object.keys(copyErr).length ? t(` · ไม่สำเร็จ ${Object.keys(copyErr).length.toLocaleString()} ตัว (${Object.values(copyErr)[0]})`, ` · ${Object.keys(copyErr).length.toLocaleString()} failed (${Object.values(copyErr)[0]})`) : ""}</p>
                  )}
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {othersPfs.map((p) => {
                      const rs = rows[p.code] ?? [];
                      const shop = rs.filter(isOnShop).length;
                      const ok = rs.filter((r) => !isOnShop(r) && r.ready_now).length;
                      return (
                        <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                          <PlatformIcon code={p.code} iconKey={p.icon_key} size={16} /><span>{p.name_th}</span>
                          <span className="text-xs text-emerald-700">{t("พร้อม", "Ready")} {ok.toLocaleString()}</span>
                          {rs.length - ok - shop > 0 && <span className="text-xs text-rose-700">{t("ขาดข้อมูล", "Missing info")} {(rs.length - ok - shop).toLocaleString()}</span>}
                          {shop > 0 && <span className="text-xs text-slate-500">{t("มีบนร้านแล้ว", "On the shop")} {shop.toLocaleString()} {t("(ข้ามให้)", "(skipped)")}</span>}
                        </div>
                      );
                    })}
                  </div>
                  {problemParents.length > 0 && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-500">{t("ตัวที่ข้อมูลยังไม่ครบ — ", "Missing information — ")}{canEdit ? t("เลือกหมวดได้ในแถวเลย · ", "pick a category right in the row · ") : ""}{t("แก้เลย หรือส่งงานให้ทีมเติม แล้วกด \"ตรวจใหม่\"", "edit it now or send a task to the team, then press \"Check again\"")}</p>
                        <div className="flex flex-wrap gap-2">
                          {canEdit && noCentralRows.length >= 2 && (
                            <button type="button" onClick={() => setBulkCentral(noCentralRows)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 px-3 text-xs text-violet-700 hover:bg-violet-50">
                              <Icon name="folder" />{t("ตั้งหมวดกลางทีเดียว", "Set central category for all")} ({noCentralRows.length.toLocaleString()})
                            </button>
                          )}
                          {canTask &&<button type="button" onClick={() => setTaskFor(problemParents.map((x) => ({ id: x.row.id, code: x.row.code, name: x.row.name || x.row.code })))} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50"><Icon name="add" />{t("สร้างงานเติมทั้งหมด", "Create a task for all")} ({problemParents.length})</button>}
                          <button type="button" onClick={() => void check()} disabled={checking} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50 disabled:opacity-50"><Icon name="refresh" />{t("ตรวจใหม่", "Check again")}</button>
                        </div>
                      </div>
                      {/* ไม่จำกัดความสูงในกล่องนี้ (ป๊อปเลื่อนเองอยู่แล้ว) — ช่องเลือกหมวดในแถวจะได้ไม่ถูกตัด */}
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {problemParents.map(({ row, pfs: ps }) => {
                          const sk = skipped.has(row.id);
                          // ร้านที่ "ขาดหมวด" แก้ได้ในแถว (CategoryFix) — บรรทัดสีแดงเหลือเฉพาะข้ออื่น
                          const gaps = canEdit && !sk ? ps.filter((s) => categoryGap(s.row)) : [];
                          return (
                            <div key={row.id} className={`flex flex-wrap items-start gap-2 px-3 py-2 text-sm ${sk ? "opacity-50" : ""}`}>
                              <span className="mt-0.5 text-rose-600"><Icon name="warning" /></span>
                              <div className="min-w-0 flex-1">
                                <div className="truncate">{row.name || row.code} <span className="font-mono text-[11px] text-slate-400">{row.code}</span></div>
                                {ps.map(({ pf, missing }) => {
                                  const shown = gaps.some((g) => g.pf.code === pf.code) ? missing.filter((x) => !isCategoryMissingLabel(x)) : missing;
                                  return shown.length > 0 ? <div key={pf.code} className="text-xs text-rose-700">{pf.name_th}: {t("ขาด", "missing")} {shown.join(" · ")}</div> : null;
                                })}
                                {gaps.length > 0 && <CategoryFix parentId={row.id} shops={gaps.map((g) => ({ pf: g.pf, row: g.row }))} onSaved={afterFix} />}
                              </div>
                              <div className="flex flex-wrap justify-end gap-1">
                                {canEdit && <button type="button" onClick={() => setFixFor({ parentId: row.id, platformId: ps[0].pf.id })} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50"><Icon name="edit" />{t("แก้เลย", "Edit now")}</button>}
                                {canTask && <button type="button" onClick={() => setTaskFor([{ id: row.id, code: row.code, name: row.name || row.code }])} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50"><Icon name="add" />{t("สร้างงานเติม", "Create a task")}</button>}
                                <button type="button" onClick={() => toggleSkip(row.id)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{sk ? t("เอากลับมา", "Bring back") : t("ข้ามตัวนี้", "Skip this one")}</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        ) : step === 3 ? (
          <OpenStockStep parents={stockParents} shops={stockShops} displayOf={displayOf} setDisplayOf={setDisplayOf} onData={setStockData} />
        ) : (
          <div className="space-y-3 text-sm">
            {running ? (
              <div className="space-y-2 py-4">
                <div className="text-slate-600">{progress.label} {progress.done.toLocaleString()}/{progress.total.toLocaleString()}</div>
                {progress.current && <div className="flex items-center gap-1.5 text-xs text-slate-700"><Icon name="refresh" className="animate-spin" />{t("กำลังทำ:", "Working on:")} {progress.current}</div>}
                {progress.hint && <div className="text-[11px] text-slate-400">{progress.hint}</div>}
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-violet-500 transition-all" style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }} /></div>
                <p className="text-xs text-slate-400">{t("ห้ามปิดหน้าระหว่างลง · กด \"หยุด\" ได้ (ตัวที่ยังไม่ลงจะบันทึกร่างไว้)", "Don't close this page while listing · you can press \"Stop\" (the rest stay as drafts)")}</p>
              </div>
            ) : (
              <>
                {/* ข้อ 3: เปลี่ยนการเปิดหน้าให้เช็กได้ทันที (ค่าตั้งต่อคน · เมนูโปรไฟล์ก็มี) */}
                {summary.publish > 0 && <div className="flex justify-end"><PushOpenGearButton /></div>}
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {pickedPfs.map((p) => {
                    const mine = plan.filter((x) => x.pf.code === p.code);
                    const s = summarizePlan(mine.map((x) => x.decision));
                    return (
                      <div key={p.id} className="px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1.5 font-medium"><PlatformIcon code={p.code} iconKey={p.icon_key} size={16} />{p.name_th}</span>
                        {s.publish > 0 && <span className="text-emerald-700">{creatorOf(p.code)?.mode === "draft" ? t("ลงบนร้าน", "List on shop") : t("ลงบนร้านจริง", "List on shop")} {s.publish.toLocaleString()}</span>}
                        {s.prepare > 0 && <span className="text-sky-700">{t("บันทึกร่าง", "Save draft")} {s.prepare.toLocaleString()}</span>}
                        {s.prepare > 0 && creatorOf(p.code) && !creatorOf(p.code)!.live && <span className="text-[11px] text-slate-400">{t(`· ลงจริงเปิดเมื่อ ${p.name_th} ให้สร้างสินค้าอีกครั้ง`, `· live listing opens when ${p.name_th} allows new products again`)}</span>}
                        {s.skip_listed > 0 && <span className="text-slate-500">{t("มีบนร้านแล้ว", "On the shop")} {s.skip_listed.toLocaleString()}</span>}
                        {s.skip_missing > 0 && <span className="text-rose-700">{t("ข้าม (ไม่ครบ)", "Skipped (incomplete)")} {s.skip_missing.toLocaleString()}</span>}
                        {s.skip_user > 0 && <span className="text-slate-500">{t("เลือกไม่ลง", "Not listing")} {s.skip_user.toLocaleString()}</span>}
                        {/* หลังลงร้านเสร็จ: ร้านที่ลงจริง = เลือกในขั้น "สต๊อก" (สรุป + ปุ่มแก้) · ร้านที่ยังไม่เปิดลงจริง = เลือกเก็บไว้ใช้ทีหลัง */}
                        {s.publish > 0 && stockShops.includes(p) && (() => {
                          const on = displayOf(p.code) === "onsale";
                          const mineStock = stockData.filter((d) => mine.some((x) => x.decision === "publish" && x.row.id === d.parent_id));
                          const blocked = on ? mineStock.filter((d) => d.plans[p.code] && !d.plans[p.code].canOpen) : [];
                          const pieces = mineStock.reduce((a, d) => a + (d.plans[p.code]?.canOpen ? d.plans[p.code].total : 0), 0);
                          return (
                            <div className="basis-full flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-xs">
                              <span className="text-slate-500">{t("หลังลงร้านเสร็จ:", "After listing:")}</span>
                              <span className={on ? "font-medium text-emerald-700" : "text-violet-700"}>{afterDisplayLabels(p.code)[displayOf(p.code)]}</span>
                              {on && mineStock.length > 0 && <span className="text-slate-500">{t(`· ใส่สต๊อกจากระบบ รวม ${pieces.toLocaleString()} ชิ้น`, `· system stock, ${pieces.toLocaleString()} pieces in total`)}</span>}
                              <button type="button" onClick={() => setStep(3)} className="h-6 rounded-md border border-slate-200 px-2 text-[11px] hover:bg-slate-50">{t("แก้", "Edit")}</button>
                              {blocked.length > 0 && <span className="basis-full text-amber-800"><Icon name="warning" /> {t(`${blocked.length.toLocaleString()} สินค้ายังไม่มียอดพอ`, `${blocked.length.toLocaleString()} products don't have enough stock`)} — {openStockFallbackLabel(p.code)}</span>}
                            </div>
                          );
                        })()}
                        {hasDisplayChoice(p.code) && !stockShops.includes(p) && s.prepare > 0 && !creatorOf(p.code)!.live && (
                          <div className="basis-full space-y-1 pt-1">
                            <div className="text-xs text-slate-500">{t("หลังลงร้านเสร็จ", "After listing")}</div>
                            <AfterDisplayChoice value={displayOf(p.code)} onChange={(v) => setDisplayOf(p.code, v)} label={p.name_th} />
                            <p className="text-[11px] text-slate-400">{t(`ใช้ได้เมื่อ ${p.name_th} เปิดให้สร้างสินค้า · รอบนี้ยังบันทึกร่าง (ระบบจำค่าที่เลือกไว้)`, `Applies once ${p.name_th} allows new products · this time a draft is saved (your choice is remembered)`)}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {/* LINE: ตัวที่จะลง (ดูแบบหน้าร้าน) + ตัวที่ข้ามพร้อมเหตุผล (กลับไปแก้) + เปิด/ปิดขายหลังลง */}
                {linePf && (() => {
                  const mine = plan.filter((x) => x.pf === linePf);
                  const pub = mine.filter((x) => x.decision === "publish");
                  const miss = mine.filter((x) => x.decision === "skip_missing");
                  return (pub.length > 0 || miss.length > 0) && (
                    <div className="space-y-2 rounded-xl border border-slate-200 px-3 py-2">
                      {pub.length > 0 && (
                        <div className="max-h-56 divide-y divide-slate-100 overflow-auto">
                          {pub.map((x) => (
                            <div key={x.row.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                              <span className="text-emerald-600"><Icon name="done" /></span>
                              <span className="min-w-0 flex-1 truncate">{x.row.name || x.row.code} <span className="font-mono text-[11px] text-slate-400">{x.row.code}</span></span>
                              <button type="button" onClick={() => setPreviewFor(x.row.id)} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50"><Icon name="mobile" />{t("ดูแบบหน้าร้าน", "Shop preview")}</button>
                            </div>
                          ))}
                        </div>
                      )}
                      {miss.length > 0 && (
                        <div className="divide-y divide-slate-100 border-t border-slate-100">
                          {miss.map((x) => (
                            <div key={x.row.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                              <span className="text-rose-600"><Icon name="warning" /></span>
                              <span className="min-w-0 flex-1">{x.row.name || x.row.code} <span className="text-xs text-rose-700">{t("· ข้าม — ขาด:", "· skipped — missing:")} {missingList(x.row.missing).join(" · ") || t("ข้อมูลไม่ครบ", "incomplete information")}</span></span>
                              <button type="button" onClick={() => { setFocus(x.row.id); setStep(2); }} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("กลับไปแก้", "Go back and edit")}</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <p className="text-xs text-slate-500">{t("ตัวที่มีบนร้านแล้ว/กำลังลงอยู่ ระบบข้ามให้เอง · ทุกตัวบันทึกประวัติว่าใครลงอะไร", "Products already on the shop or being listed are skipped · every listing is logged with who did it")}{summary.publish > 0 ? t(" · ลงจริงทีละตัว (ร้านใหญ่อาจใช้เวลาหลายนาที)", " · listed one at a time (may take several minutes)") : ""}</p>
                {wordRows.length > 0 && (
                  <div className="space-y-1.5">
                    {wordRows.slice(0, 20).map(([k, h]) => {
                      const [id, code] = k.split("|");
                      const row = list.find((x) => x.id === id);
                      const pfName = pfs?.find((x) => x.code === code)?.name_th ?? code;
                      return (
                        <div key={k}>
                          <div className="mb-0.5 text-xs text-slate-600">{row ? `${row.code}${row.name ? ` · ${row.name}` : ""}` : id} · {pfName}</div>
                          <WordHitsBanner hits={h} compact />
                        </div>
                      );
                    })}
                    {wordRows.length > 20 && <div className="text-xs text-slate-500">{t(`และอีก ${(wordRows.length - 20).toLocaleString()} รายการ`, `and ${(wordRows.length - 20).toLocaleString()} more`)}</div>}
                    <div className="text-[11px] text-slate-500">{t("แก้ข้อความได้ที่ขั้น \"ดูและแก้รายละเอียด\" หรือแท็บแพลตฟอร์มของสินค้า · คลังคำ: เช็กข้ามร้าน › คำต้องห้าม", "Edit the text in \"Review and edit\" or the product's Platforms tab · word list: cross-shop check › banned words")}</div>
                    {banWordCount > 0 && (
                      <label className="flex items-center gap-2 text-sm text-rose-700">
                        <input type="checkbox" checked={wordsOk} onChange={(e) => setWordsOk(e.target.checked)} />
                        {t(`ลงต่อทั้งที่มีคำที่ร้านแบน (${banWordCount.toLocaleString()} รายการ)`, `List anyway with banned words (${banWordCount.toLocaleString()})`)}
                      </label>
                    )}
                  </div>
                )}
                {needTyped && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-rose-700">{t(`ลงจริง ${summary.publish.toLocaleString()} ตัว`, `Listing ${summary.publish.toLocaleString()} products`)}{onsaleCount > 0 ? t(` · เปิดขายทันที ${onsaleCount.toLocaleString()} ตัว`, ` · ${onsaleCount.toLocaleString()} on sale right away`) : ""} — {t(`พิมพ์ "${confirmWord}" เพื่อเริ่ม`, `type "${confirmWord}" to start`)}</span>
                    <input value={typed} onChange={(e) => setTyped(e.target.value)} className="h-8 w-32 border border-slate-200 rounded-md px-2 text-sm" aria-label={t("พิมพ์คำยืนยัน", "Type the confirmation word")} />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </ERPModal>

      {previewFor && (
        <ERPModal open onClose={() => setPreviewFor(null)} title={t("ดูแบบหน้าร้าน LINE (จำลอง)", "LINE shop preview (simulated)")} size="sm">
          <LineStorefrontPreview parentId={previewFor} />
        </ERPModal>
      )}
      {bulkCentral && (
        <BulkCategoryDialog open rows={bulkCentral} platformName={othersPfs.map((p) => p.name_th).join(" · ") || t("ร้าน", "Shop")} onClose={() => setBulkCentral(null)}
          onDone={(msg) => {
            const ids = bulkCentral.map((r) => r.id);
            setBulkCentral(null);
            // ทุกตัวในรายการนี้ยังไม่มีหมวดกลาง → ย้อนกลับ = ล้างหมวดกลางคืน
            void afterFix({ message: t(`${msg} · ตรวจใหม่ให้แล้ว`, `${msg} · checked again`), undo: async () => { await patchProductPlatforms({ set_platform_category: true, parent_sku_ids: ids, platform_category_id: null }); } });
          }} />
      )}
      {fixFor && (
        <ProductPlatformManager parentSkuId={fixFor.parentId} initialPlatformId={fixFor.platformId} canEdit={canEdit} canPublish={false}
          onClose={() => { setFixFor(null); void check(); }} />
      )}
      {taskFor && (
        <CreateTaskModal open onClose={() => setTaskFor(null)} pushToast={(type, m) => toast.show(m, type)}
          onCreated={(r) => { setTaskFor(null); toast.action(t(`สร้างงาน ${r.task_no} แล้ว`, `Task ${r.task_no} created`), t("เปิดงาน", "Open task"), () => window.open(`/tasks?task=${r.id}`, "_blank")); }}
          presetProducts={{ brandId: brandId || null, parents: taskFor, platforms: pickedPfs.map((p) => p.code) }} />
      )}
    </>
  );
}

/** สถานะทีละขั้นของการลง 1 ตัว (ตัวสร้างส่งกลับ — lib/platform-create-registry CreateStep) · ผ่าน / ไม่ผ่าน (เหตุผล) / ข้าม */
function CreateStepsLine({ steps }: { steps: CreateStep[] }) {
  const failed = steps.find((x) => x.state === "fail");
  return (
    <div className="mt-1 space-y-0.5">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
        {steps.map((x, i) => (
          <span key={`${x.key}-${i}`} className={`inline-flex items-center gap-0.5 ${x.state === "ok" ? "text-emerald-700" : x.state === "fail" ? "font-medium text-rose-700" : "text-slate-400"}`} title={x.detail}>
            {i > 0 && <span className="mr-1 text-slate-300">›</span>}
            <Icon name={x.state === "ok" ? "done" : x.state === "fail" ? "warning" : "info"} />{x.label}
          </span>
        ))}
      </div>
      {failed?.detail && <div className="text-[11px] text-rose-700">{tr(`ติดที่ "${failed.label}":`, `Stopped at "${failed.label}":`)} {failed.detail}</div>}
      {steps.filter((x) => x.state !== "fail" && x.detail).map((x) => <div key={`d-${x.key}`} className="text-[11px] text-slate-400">{x.label}: {x.detail}</div>)}
    </div>
  );
}
