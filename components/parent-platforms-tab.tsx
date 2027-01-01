"use client";

/**
 * ParentPlatformsTab — แท็บ "🏬 แพลตฟอร์ม" ใน Parent SKU (drawer/หน้าเต็ม)
 * แสดงทุกแพลตฟอร์มที่เปิดใช้เป็นแถว: สถานะ (ยังไม่ทำ/มีร่าง/ลงขายแล้ว) + ฟิลด์สรุป
 * (ชื่อ/หมวดหมู่/รูปที่จะส่ง/ร้าน) + ปุ่ม "จัดการ"
 *
 * หมวดกลางสำหรับลงขาย (platform_category_id → platform_central_categories):
 *   เลือกครั้งเดียวที่หัวแท็บ → หมวดของแต่ละร้านเติมอัตโนมัติตามที่จับคู่ไว้
 *   (/master/platform-categories) · ร่างต่อร้านยัง override ได้
 *
 * เจ้าของขอ 2026-11-11: ร้านที่แบรนด์นี้ยังไม่เชื่อม → ซ่อน (พับเป็นบรรทัดเดียว กด "แสดง" ได้) จะได้ไม่รก
 *   · ลงขายแล้ว → ปุ่ม "ดูหน้าร้าน/หลังร้าน" (ของกลาง ListingLinks) + "จัดการบนร้าน" เปิดลิ้นชักสินค้าบนร้าน (ListingDrawer)
 *   กฎแบ่งแถว = lib/platform-visibility (pure + เทสต์)
 * เจ้าของขอ 2026-11-15 (3 ข้อ):
 *   1) "จัดการ →" ของร้านที่มีหน้าดูก่อนส่ง (LINE/Shopee/Lazada/TikTok · lib/platform-create-registry) = หน้าเดียวกับตัวช่วยลงสินค้า
 *      (PlatformDraftEditorModal — ดึงชื่อ/รายละเอียด/รูปจากสินค้าให้เลย · แก้ลงร่าง ไม่ส่งขึ้นร้าน) · ร้านอื่นยังใช้ ProductPlatformManager
 *   2) "ซ่อนร้านนี้" ทั้งแบรนด์ (เช่น Instagram ที่เชื่อมไว้แค่โพสต์) — lib/listing-hidden-platforms · ร้านที่ซ่อนไม่อยู่ใน "ลงทุกร้าน"
 *   3) ป้ายต่อแถว "พร้อมลง / ขาด N: …" — GET /api/product-platforms/create-readiness (ตัวประกอบข้อมูลตัวเดียวกับตัวช่วย · คำขอเดียวทุกร้าน)
 *      กดป้าย = เปิดหน้าแก้ของร้านนั้น · ตรวจตอนเปิดแท็บ / หลังแก้ / กดรีเฟรช (ไม่ตรวจซ้ำตอนสลับหน้าต่าง — ตัวตรวจถามร้านจริง)
 * เจ้าของขอ 2026-11-21 ("ถ้าเปลี่ยนรูป/รายละเอียด/สี/ราคา แล้วร้านไม่ตรง เช็กได้ไหม + ปุ่มเปลี่ยนให้เลย"):
 *   ร้านที่ลงขายแล้ว → ป้าย "ไม่ตรงระบบ: รูป · ราคา …" / "ตรงกับระบบ" + ปุ่ม "อัปเดตให้ตรง" (MatchSystemDialog — เทียบก่อน/หลังแล้วค่อยยืนยันส่ง)
 *   ผลตรวจ = /api/platform-catalog/drift (ของกลาง lib/platform-listing-drift-server) · เปิดแท็บแล้วผลเก่าเกิน 20 ชม. = ตรวจใหม่เอง
 * เจ้าของเลือก 2026-11-21 ข้อ 3 (บั๊ก LY22 ลง Lazada ทางอื่นแล้วแต่ขึ้น "พร้อมลง"): แถวร้านที่เช็กได้ (Lazada/Shopee/TikTok) บอก "ข้อมูลร้าน X ก่อน"
 *      + ปุ่ม "เช็กกับร้าน" (POST /api/product-platforms/shop-check · ดึงเฉพาะตัวที่เปลี่ยนแล้วจับคู่) · ข้อมูลเก่าเกิน 2 ชม. → "ลงร้านนี้" เป็น "เช็กกับร้านก่อนลง"
 * เจ้าของอนุมัติแบบ 2026-12-15 ("แท็บแพลตฟอร์มรกและงง — แบบมินิมอล"): การ์ด 2 คอลัมน์ → รายการแถวละร้าน
 *   แถว = โลโก้ร้าน · รูปจากร้านจริง (ไม่มี = กรอบเส้นประ) · ชื่อร้าน · ราคา · "ไม่ตรง N เรื่อง"/"ตรงกับระบบ"/สถานะยังไม่ลง
 *   กดแถว = กาง/พับ (หลายร้านได้): บุลเลตเรื่องที่ไม่ตรง + ปุ่มหลัก "อัปเดตให้ตรง" (MatchSystemDialog) + เปิดในร้าน/คัดลอกลิงก์ + ปุ่มไอคอนเดิมทุกตัว
 *   หัว: ตัวตั้งเทียบ (รูป/ชื่อ/ราคาในระบบ) + "N จาก M ร้านข้อมูลไม่ตรง" + "อัปเดตทั้งหมด" (เปิดหน้าอัปเดตให้ตรงทีละร้านที่ไม่ตรงต่อกันไป)
 * เจ้าของเลือก 2026-12-16 (ลงทีละร้าน ข1-ข4 · เปิดจากงาน app/tasks/task-listing-shops-modal → perShop):
 *   perShop = ซ่อน "ลงทุกร้าน" · ลงร้านนี้เสร็จ → ตัวช่วยมีปุ่ม "ไปร้านถัดไป" (นับถอยหลังเมื่อสำเร็จหมด)
 *   ทุกโหมด (เจ้าของเลือก 2027-01-01): "ลงร้านนี้" ข้ามหน้าเลือกร้าน + มีปุ่ม "ไปร้านถัดไป" (นอกหน้างาน = กดเอง ไม่นับถอยหลัง) · ร้านถัดไปข้อมูลเก่า = เช็กกับร้านก่อน
 *   ทุกโหมด: ร้านที่ยังไม่ลง → ป้าย "ต่างจาก <ร้านที่ลงแล้ว>: ชื่อ · รายละเอียด" + "ใช้เหมือน…" · ปุ่มคัดลอกชื่อ/รายละเอียดไปร้านที่ยังไม่ลง
 *     (เขียนลงร่างผ่าน PATCH /api/product-platforms เดิม · ประวัติ auditDiff ฝั่ง API · ย้อนกลับในแจ้งผล · ไม่ส่งขึ้นร้าน)
 * ของกลาง: /api/product-platforms (guardApi products.platforms.view) · MatchSystemDialog · ProductPlatformManager · PlatformDraftEditorModal · AddToPlatformWizard · ListingDrawer · ListingLinks
 */
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { PlatformIcon } from "@/components/platform-icon";
import { CentralCategoryPicker } from "@/components/central-category-picker";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { isSellingPlatform } from "@/lib/selling-platforms";
import { hasCreatePreview } from "@/lib/platform-create-registry";
import { isListingOnSale, splitPlatformsByConnection } from "@/lib/platform-visibility";
import { readinessText, type CreateReadiness } from "@/lib/platform-create-readiness";
import { catalogAgeText, isCatalogStale } from "@/lib/catalog-refresh-plan";
import { ListingLinks } from "@/components/platform-catalog/listing-links";
import { AllShareLinksButton, type ShareLinkItem } from "@/components/platform-catalog/share-links";
import { copyText } from "@/components/copy-button";
import { useT } from "@/components/i18n";
import { listingLinks } from "@/lib/platform-links";
import { useAutoShortLinks, useShortLinkMap } from "@/lib/short-links-client";
import { tr } from "@/lib/lang";
import { driftLabel, DRIFT_STALE_HOURS, type DriftItem, type DriftKey } from "@/lib/platform-listing-drift";
import type { ListingImage, ListingVariant, MatchedListing } from "@/lib/product-listing-context";
import type { ListingShopVariant } from "@/lib/platform-listing-health";
import { r2ImageUrl } from "@/lib/r2-image";
import { ImageLightbox } from "@/components/image-lightbox";

/** ร้านที่เทียบกับระบบได้ (ตรงกับ DRIFT_PLATFORMS ฝั่งเซิร์ฟเวอร์) */
const DRIFT_CODES = ["shopee", "lazada", "tiktok", "line_shopping"];
type DriftRow = { listing_id: string; platform_code: string; issues: DriftKey[]; items: DriftItem[] | null; error: string | null; checked_at: string };

// dynamic กัน import วน (ProductPlatformManager → master-crud → ParentPlatformsTab)
const ProductPlatformManager = dynamic(() => import("@/components/product-platform-manager").then((m) => m.ProductPlatformManager), { ssr: false });
// ตัวช่วยลงสินค้า (ของกลาง) — ปุ่ม "ลงร้านนี้" (ทาง 2 ของ flow ลงสินค้า · ทาง 1 = หน้าสินค้าบนแพลตฟอร์ม)
const AddToPlatformWizard = dynamic(() => import("@/components/platform-listing/add-to-platform-wizard").then((m) => m.AddToPlatformWizard), { ssr: false });
// หน้าแก้ร่าง = หน้าดูก่อนส่งตัวเดียวกับตัวช่วย (ร้านที่มีตัวสร้าง)
const PlatformDraftEditorModal = dynamic(() => import("@/components/platform-listing/draft-editor-modal").then((m) => m.PlatformDraftEditorModal), { ssr: false });
// ลิ้นชักสินค้าบนร้าน (ของกลาง — ตัวเดียวกับหน้าสินค้าบนแพลตฟอร์ม) · เปิดเมื่อสินค้านี้มีรายการบนร้านจับคู่อยู่
const ListingDrawer = dynamic(() => import("@/components/platform-catalog/listing-drawer").then((m) => m.ListingDrawer), { ssr: false });
// หน้าเทียบ "บนร้าน → ตามระบบ" แล้วส่งให้ตรง (ของกลาง)
const MatchSystemDialog = dynamic(() => import("@/components/platform-catalog/match-system-dialog").then((m) => m.MatchSystemDialog), { ssr: false });

type Platform = { id: string; code: string; name_th: string; icon_key: string | null };
/** ป้าย "แบรนด์เปลี่ยน" ของร่าง (DB trigger parent_brand_changed · supabase/migrations/202701260500) */
type BrandChanged = { from?: string | null; from_id?: string | null; to?: string | null; to_id?: string | null; at?: string | null; on_shop?: boolean } | null;
type Draft = { title?: string | null; description?: string | null; category_path?: string | null; image_keys?: string[]; status?: string | null; platform_product_id?: string | null; last_sync_status?: string | null; brand_changed?: BrandChanged };
/** host_brand_* = ร้านนี้เป็นของแบรนด์อื่น (ตั้งที่หน้าแบรนด์ · lib/shop-host-brand) */
type Account = { label: string | null; is_active: boolean; external_shop_id?: string | null; host_brand_id?: string | null; host_brand_name?: string | null };
type Parent = { code?: string; name_platform?: string; name_th?: string; platform_category_id?: string | null; platform_category_name?: string | null; brand_id?: string | null; brand_name?: string | null };
type Matched = Record<string, MatchedListing>;
/** พรีวิวหน้าร้านของ 1 การ์ด — รูป (ลิงก์พร้อมใช้) + ราคา + ตัวเลือก · fromSystem = ยังไม่มีรูปจากร้าน ใช้รูปในระบบแทน */
type ShopPreview = { images: string[]; price: number | null; sale: number | null; variants: ListingShopVariant[]; fromSystem: boolean };
/** ร้านที่เช็กกับร้านจริงได้ (ดึงเฉพาะตัวที่เปลี่ยน · app/api/platform-catalog/refresh-changed) */
const SHOP_CHECKABLE = new Set(["lazada", "shopee", "tiktok", "line_shopping"]);

/** ลงขายแล้ว — กฎกลาง lib/platform-visibility (ผู้ช่วยเสียงใช้ตัวเดียวกัน) */
const isOnSaleOf = (d: Draft | undefined, m: Matched[string] | undefined) => isListingOnSale(d, m);

export function ParentPlatformsTab({ parentId, perShop = false }: { parentId: string | null; /** ลงทีละร้าน (เปิดจากงาน) — ซ่อน "ลงทุกร้าน" + ปุ่มไปร้านถัดไป */ perShop?: boolean }) {
  const [loading, setLoading] = useState(true);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [accounts, setAccounts] = useState<Record<string, Account>>({});
  const [mappings, setMappings] = useState<Record<string, string>>({});   // platform_id → หมวดของร้าน (จากหมวดกลาง)
  const [parent, setParent] = useState<Parent | null>(null);
  const [savingCat, setSavingCat] = useState(false);
  const [manage, setManage] = useState<string | null>(null); // platform id ที่เปิดตัวจัดการรุ่นแรกอยู่ (ร้านที่ไม่มีหน้าดูก่อนส่ง)
  const [draftFor, setDraftFor] = useState<string | null>(null);  // platform id ที่เปิดหน้าแก้ร่าง (หน้าดูก่อนส่งของร้าน)
  const [matched, setMatched] = useState<Matched>({});   // platform_id → รายการบนร้านที่จับคู่สินค้านี้อยู่
  const [addOn, setAddOn] = useState<string | null>(null);    // platform code ที่เปิดตัวช่วยลงสินค้า
  const [triedCodes, setTriedCodes] = useState<string[]>([]);  // ลงทีละร้าน: ร้านที่ลง/บันทึกร่างไปแล้วรอบนี้ (ไม่วนกลับมาเป็น "ร้านถัดไป")
  const [copyingDraft, setCopyingDraft] = useState(false);
  const [openListing, setOpenListing] = useState<string | null>(null);   // id รายการบนร้าน (platform_catalog_listings) ที่เปิดลิ้นชักอยู่
  const [showHidden, setShowHidden] = useState(false);        // กด "แสดง" ร้านที่ยังไม่เชื่อม
  const [showBrandHidden, setShowBrandHidden] = useState(false);   // กด "แสดง" ร้านที่แบรนด์สั่งซ่อน
  const [hiddenCodes, setHiddenCodes] = useState<string[]>([]);    // ร้านที่แบรนด์สั่งซ่อน (platform code)
  const [hidingCode, setHidingCode] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<Record<string, CreateReadiness>>({});   // platform code → ความพร้อมลง
  const [checkingReady, setCheckingReady] = useState(false);
  const [drift, setDrift] = useState<Record<string, DriftRow>>({});      // listing id → ผลเทียบกับระบบล่าสุด
  const [checkingDrift, setCheckingDrift] = useState(false);
  const [matchFor, setMatchFor] = useState<{ listingId: string; name: string } | null>(null);
  const driftSeqRef = useRef(0);
  const [freshness, setFreshness] = useState<Record<string, string | null>>({});   // platform code → ข้อมูลร้านสดถึงเมื่อไร
  const [checkingShop, setCheckingShop] = useState<string | null>(null);              // platform code ที่กำลังเช็กกับร้าน
  const [pool, setPool] = useState<ListingImage[]>([]);                               // รูปสินค้าในระบบ (พรีวิวร้านที่ยังไม่ลง / ร้านที่ไม่ส่งรูปมา)
  const [sysVariants, setSysVariants] = useState<ListingVariant[]>([]);               // ตัวเลือกในระบบ (ราคาพรีวิวร้านที่ยังไม่ลง)
  const [preview, setPreview] = useState<{ p: Platform; pv: ShopPreview } | null>(null);   // การ์ดที่เปิดดูใหญ่
  const [previewIdx, setPreviewIdx] = useState(0);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());                 // platform id ที่กางอยู่
  const [matchQ, setMatchQ] = useState<{ items: { listingId: string; name: string }[]; i: number } | null>(null);   // "อัปเดตทั้งหมด" ทีละร้าน
  /** "ใช้ชุดนี้กับร้านอื่นด้วย" (2026-12-18): ลิงก์รูประบบเรียงตามที่จัดในร้าน from → ร้านถัดไปเปิดมาพร้อมชุดนี้ (ยังไม่ส่งเอง) */
  const [pairPreset, setPairPreset] = useState<{ from: string; sets: Partial<Record<"images" | "desc_images", string[]>> } | null>(null);
  const t = useT();
  // ผลตรวจใหม่จากหน้าอัปเดตให้ตรง → อัปเดตสถานะแถว
  const onDriftChanged = useCallback((c: { listing_id: string; platform_code: string; issues: DriftKey[]; items: DriftItem[]; checked_at: string }) =>
    setDrift((m) => ({ ...m, [c.listing_id]: { listing_id: c.listing_id, platform_code: c.platform_code, issues: c.issues, items: c.items, error: null, checked_at: c.checked_at } })), []);
  const { can } = useAuth();
  const toast = useToast();
  const canAdd = can("products.platforms.edit");
  const canPublish = can("products.platforms.publish");
  const canEditPrice = can("products.edit");
  const lastLoadRef = useRef(0);                              // เวลาที่โหลดล่าสุด (ใช้หน่วง auto-refresh)
  // สินค้าที่โหลดเสร็จล่าสุด — โหลดซ้ำของสินค้าเดิม (กดรีเฟรช / ตัวช่วยลงสินค้าเสร็จ) ต้องไม่ซ่อนทั้งแท็บ
  // 🐛 2026-11-15: เดิมโหลดซ้ำ = แสดง "กำลังโหลด…" แทนทั้งแท็บ → ตัวช่วยลงสินค้าถูกถอดแล้วเปิดใหม่ที่ขั้น 1 (ผลการลงหาย · เจ้าของเห็นว่า "เด้งกลับ")
  const loadedForRef = useRef<string | null>(null);
  const readySeqRef = useRef(0);                              // กันผลตรวจรอบเก่ามาทับรอบใหม่

  // ตรวจความพร้อมลง (คำขอเดียวทุกร้าน) — ไม่บล็อกแท็บ แถวโชว์ก่อน ป้ายตามมา
  const loadReadiness = useCallback(async (codes: string[]) => {
    if (!parentId) return;
    const seq = ++readySeqRef.current;
    if (!codes.length) { setReadiness({}); setCheckingReady(false); return; }
    setCheckingReady(true);
    try {
      const j = await apiFetch(`/api/product-platforms/create-readiness?parent_sku_id=${encodeURIComponent(parentId)}&codes=${encodeURIComponent(codes.join(","))}`).then((r) => r.json());
      if (seq === readySeqRef.current) setReadiness((j.data ?? {}) as Record<string, CreateReadiness>);
    } catch { if (seq === readySeqRef.current) setReadiness({}); }
    finally { if (seq === readySeqRef.current) setCheckingReady(false); }
  }, [parentId]);

  // ร้านที่ลงขายแล้ว ตรงกับระบบไหม — อ่านผลที่จดไว้ก่อน · ผลเก่า/ยังไม่เคยตรวจ = ตรวจสด (ดึงจากร้านจริง) ตามหลัง ไม่บล็อกแท็บ
  const loadDrift = useCallback(async (listed: string[]) => {
    if (!parentId || !listed.length) { setDrift({}); return; }
    const seq = ++driftSeqRef.current;
    const toMap = (rows: DriftRow[]) => Object.fromEntries(rows.map((r) => [r.listing_id, r]));
    try {
      const j = await apiFetch(`/api/platform-catalog/drift?parent_sku_id=${encodeURIComponent(parentId)}`).then((r) => r.json());
      if (seq !== driftSeqRef.current) return;
      const m = toMap((j.rows ?? []) as DriftRow[]);
      setDrift(m);
      const stale = listed.some((id) => !m[id] || Date.now() - Date.parse(m[id].checked_at) > DRIFT_STALE_HOURS * 3600_000);
      if (!stale) return;
      setCheckingDrift(true);
      const k = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "recheck", parent_sku_id: parentId }) }).then((r) => r.json());
      if (seq === driftSeqRef.current && !k.error) setDrift(toMap((k.rows ?? []) as DriftRow[]));
    } catch { /* ป้ายไม่ขึ้นก็ยังใช้แท็บได้ */ }
    finally { if (seq === driftSeqRef.current) setCheckingDrift(false); }
  }, [parentId]);

  const load = useCallback(async (opts?: { readiness?: boolean }) => {
    if (!parentId) return;
    setLoading(true);
    try {
      const j = await apiFetch(`/api/product-platforms?parent_sku_id=${encodeURIComponent(parentId)}&with=freshness`).then((r) => r.json());
      const pfs = (j.platforms ?? []) as Platform[];
      const ds = (j.drafts ?? {}) as Record<string, Draft>;
      const accts = (j.accounts ?? {}) as Record<string, Account>;
      const ms = (j.matchedListings ?? {}) as Matched;
      const hid = (j.hiddenPlatformCodes ?? []) as string[];
      setPlatforms(pfs); setDrafts(ds); setAccounts(accts); setMatched(ms); setHiddenCodes(hid);
      setMappings((j.mappings ?? {}) as Record<string, string>);
      setPool((j.images ?? []) as ListingImage[]);
      setSysVariants((j.variants ?? []) as ListingVariant[]);
      setParent((j.parent ?? null) as Parent | null);
      setFreshness((j.catalog_freshness ?? {}) as Record<string, string | null>);
      lastLoadRef.current = Date.now();
      loadedForRef.current = parentId;
      // ตรวจเฉพาะร้านที่โชว์ + มีตัวสร้าง + สินค้านี้ยังไม่อยู่บนร้าน
      if (opts?.readiness !== false) {
        void loadReadiness(pfs.filter((p) => hasCreatePreview(p.code) && !!accts[p.id]?.is_active && !hid.includes(p.code) && !isOnSaleOf(ds[p.id], ms[p.id])).map((p) => p.code));
        void loadDrift(pfs.filter((p) => DRIFT_CODES.includes(p.code) && !!ms[p.id]?.id).map((p) => ms[p.id]!.id!));
      }
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [parentId, loadReadiness, loadDrift]);
  const refreshAll = useCallback(() => { void load(); }, [load]);
  useEffect(() => { setReadiness({}); void load(); }, [load]);

  // โหลดใหม่เมื่อกลับมาที่แท็บ — หน่วง 15 วิ กัน spam (เบา ไม่กระทบความเร็ว) · ไม่ตรวจความพร้อมซ้ำ (ตัวตรวจถามร้านจริง)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastLoadRef.current < 15000) return;
      void load({ readiness: false });
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", onVis); };
  }, [load]);

  const saveCat = useCallback(async (v: string) => {
    if (!parentId) return;
    setSavingCat(true);
    try {
      await apiFetch("/api/product-platforms", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ set_platform_category: true, parent_sku_id: parentId, platform_category_id: v || null }),
      });
      await load();
    } finally { setSavingCat(false); }
  }, [parentId, load]);

  // "รับทราบ" ป้ายแบรนด์เปลี่ยน (ติดโดย DB trigger เมื่อแบรนด์สินค้าเปลี่ยน) — ล้างป้าย · ย้อนกลับได้ในแจ้งผล · ไม่ส่งอะไรขึ้นร้าน
  const ackBrandChanged = useCallback(async (p: Platform, prev: BrandChanged) => {
    const send = (body: Record<string, unknown>) => apiFetch("/api/product-platforms", { method: "PATCH", body: JSON.stringify({ parent_sku_id: parentId, platform_id: p.id, ...body }) }).then((r) => r.json());
    try {
      const j = await send({ clear_brand_changed: true });
      if (j.error) { toast.error(tr(`บันทึกไม่สำเร็จ: ${j.error}`, `Save failed: ${j.error}`)); return; }
      setDrafts((m) => ({ ...m, [p.id]: { ...(m[p.id] ?? {}), brand_changed: null } }));
      toast.undo(tr(`รับทราบแล้ว — ${p.name_th}`, `Acknowledged — ${p.name_th}`), async () => {
        const k = await send({ restore_brand_changed: prev });
        if (k.error) { toast.error(tr(`ย้อนกลับไม่สำเร็จ: ${k.error}`, `Undo failed: ${k.error}`)); return; }
        setDrafts((m) => ({ ...m, [p.id]: { ...(m[p.id] ?? {}), brand_changed: prev } }));
      });
    } catch (e) { toast.error(tr(`บันทึกไม่สำเร็จ: ${(e as Error).message}`, `Save failed: ${(e as Error).message}`)); }
  }, [parentId, toast]);

  // ซ่อน/เลิกซ่อนร้านนี้ทั้งแบรนด์
  const setBrandHidden = useCallback(async (p: Platform, hidden: boolean) => {
    const brandId = parent?.brand_id;
    if (!brandId) return;
    setHidingCode(p.code);
    try {
      const j = await apiFetch("/api/product-platforms", { method: "PATCH", body: JSON.stringify({ set_platform_hidden: true, brand_id: brandId, platform_code: p.code, hidden }) }).then((r) => r.json());
      if (j.error) { toast.error(tr(`บันทึกไม่สำเร็จ: ${j.error}`, `Save failed: ${j.error}`)); return; }
      setHiddenCodes((j.hidden_codes ?? []) as string[]);
      const brand = parent?.brand_name ? `แบรนด์ ${parent.brand_name}` : "แบรนด์นี้";
      const brandEn = parent?.brand_name ? `brand ${parent.brand_name}` : "this brand";
      toast.success(hidden
        ? tr(`ซ่อน ${p.name_th} สำหรับทุกสินค้าของ${brand}แล้ว — กด "แสดง" ด้านล่างเพื่อดู/เลิกซ่อน`, `${p.name_th} hidden for every product of ${brandEn} — use "show" below to view/unhide`)
        : tr(`แสดง ${p.name_th} สำหรับทุกสินค้าของ${brand}แล้ว`, `${p.name_th} shown for every product of ${brandEn}`));
      if (!hidden) void load();
    } catch (e) { toast.error(tr(`บันทึกไม่สำเร็จ: ${(e as Error).message}`, `Save failed: ${(e as Error).message}`)); }
    finally { setHidingCode(null); }
  }, [parent, toast, load]);

  // เช็กกับร้านตอนนี้ (ดึงเฉพาะตัวที่เปลี่ยน แล้วดูว่าสินค้านี้อยู่บนร้านไหม) · thenAdd = ไม่เจอแล้วเปิดตัวช่วยลงสินค้าต่อ
  const checkShop = useCallback(async (p: Platform, thenAdd = false) => {
    if (!parentId) return;
    setCheckingShop(p.code);
    try {
      const j = await apiFetch("/api/product-platforms/shop-check", { method: "POST", body: JSON.stringify({ parent_sku_id: parentId, platform_code: p.code }) }).then((r) => r.json()) as
        { error: string | null; on_shop: { external_id: string | null } | null; fresh_at: string | null; refreshed: { ok: boolean; done: boolean; error: string | null } | null };
      if (j.error) { toast.error(tr(`เช็กกับ ${p.name_th} ไม่สำเร็จ: ${j.error}`, `Check with ${p.name_th} failed: ${j.error}`)); return; }
      if (j.fresh_at) setFreshness((f) => ({ ...f, [p.code]: j.fresh_at }));
      if (j.on_shop) { toast.success(tr(`เจอสินค้านี้บน ${p.name_th} แล้ว${j.on_shop.external_id ? ` (#${j.on_shop.external_id})` : ""} — จับคู่ให้แล้ว ไม่ต้องลงซ้ำ`, `Found this product on ${p.name_th}${j.on_shop.external_id ? ` (#${j.on_shop.external_id})` : ""} — matched, no need to list again`)); void load(); return; }
      if (j.refreshed && !j.refreshed.ok) { toast.error(tr(`เช็กกับ ${p.name_th} ไม่สำเร็จ: ${j.refreshed.error ?? "ไม่ทราบสาเหตุ"} — ยังไม่แน่ใจว่ามีบนร้านหรือยัง`, `Check with ${p.name_th} failed: ${j.refreshed.error ?? "unknown reason"} — not sure yet whether it's on the shop`)); return; }
      // ยังดึงตามรายการร้านไม่ครบ (ของเก่าค้าง) = ยังบอกไม่ได้ว่าไม่มี — ไม่เปิดตัวช่วยลงสินค้า (กันลงซ้ำ · บั๊ก BSAC008 2026-11-22)
      if (j.refreshed && !j.refreshed.done && isCatalogStale(j.fresh_at, Date.now())) { toast.warning(tr(`ระบบกำลังดึงรายการสินค้าจาก ${p.name_th} ให้ครบ (ยังไม่ครบ) — ยังบอกไม่ได้ว่ามีสินค้านี้แล้วหรือยัง กดเช็กอีกครั้งในอีกสักครู่`, `Still fetching the full product list from ${p.name_th} — can't tell yet whether this product is there. Check again in a moment`)); void load(); return; }
      toast.success(tr(`ยังไม่มีบน ${p.name_th} (เช็กกับร้านเมื่อสักครู่)`, `Not on ${p.name_th} yet (just checked with the shop)`));
      if (thenAdd) setAddOn(p.code);
    } catch (e) { toast.error(tr(`เช็กกับ ${p.name_th} ไม่สำเร็จ: ${(e as Error).message}`, `Check with ${p.name_th} failed: ${(e as Error).message}`)); }
    finally { setCheckingShop(null); }
  }, [parentId, toast, load]);

  // 🔗 ลิงก์หน้าสินค้าของแต่ละร้าน (เต็ม + ย่อ) — เจ้าของเลือก 2026-12-14 · ลิงก์ = lib/platform-links · ย่อ = ของกลาง lib/short-links-client
  const shareLinkOf = useCallback((p: Platform): { full: string | null; hint: string | null } => {
    const d = drafts[p.id]; const m = matched[p.id];
    if (!isOnSaleOf(d, m)) return { full: null, hint: tr("ยังไม่ได้ลงขายร้านนี้", "Not listed on this shop yet") };
    const ext = d?.platform_product_id || m?.external_id || null;
    const l = listingLinks(p.code, ext, accounts[p.id]?.external_shop_id ?? null);
    return { full: l.storefront, hint: l.storefrontHint };
  }, [drafts, matched, accounts]);
  const shareUrls = useMemo(() => platforms.map((p) => shareLinkOf(p).full).filter((u): u is string => !!u), [platforms, shareLinkOf]);
  const [autoShort] = useAutoShortLinks();
  const shortMap = useShortLinkMap(shareUrls, { label: parent?.code ?? null, sourceModule: "parent_sku", sourceId: parentId, enabled: autoShort });

  if (!parentId) return <div className="text-sm text-slate-400 py-8 text-center">{t("บันทึกสินค้าก่อน แล้วค่อยตั้งค่าการขายแต่ละแพลตฟอร์ม", "Save the product first, then set up each platform")}</div>;
  if (loading && loadedForRef.current !== parentId) return <div className="text-sm text-slate-400 py-8 text-center">{t("กำลังโหลด…", "Loading…")}</div>;
  if (platforms.length === 0) return <div className="text-sm text-slate-400 py-8 text-center">{t("ยังไม่มีแพลตฟอร์มที่เปิดใช้ — เพิ่มที่ตั้งค่า", "No platforms enabled yet — add them in settings")}</div>;

  const isOnSale = (p: Platform) => isOnSaleOf(drafts[p.id], matched[p.id]);
  // ร้านที่แบรนด์ยังไม่เชื่อม / แบรนด์สั่งซ่อน → พับซ่อน (กฎ lib/platform-visibility · ของที่ขายอยู่ยังโชว์)
  const { shown, hidden, brandHidden } = splitPlatformsByConnection(platforms, (p) => !!accounts[p.id]?.is_active, isOnSale, (p) => hiddenCodes.includes(p.code));
  const rows = [...shown, ...(showBrandHidden ? brandHidden : []), ...(showHidden ? hidden : [])];
  // ร้านที่เป็นของแบรนด์อื่น (ขายผ่านร้านของแบรนด์ · lib/shop-host-brand) → แถบบอกด้านบน
  const hostNames = [...new Set(shown.map((p) => accounts[p.id]).filter((a) => a?.host_brand_id).map((a) => a?.host_brand_name || tr("แบรนด์อื่น", "another brand")))];
  // ลงทุกร้านในครั้งเดียว: ร้านที่โชว์ (เชื่อมแล้ว · ไม่ถูกซ่อน) + มีตัวสร้างสินค้า (lib/platform-create-registry) + สินค้านี้ยังไม่อยู่บนร้านนั้น
  const allCodes = shown.filter((p) => hasCreatePreview(p.code) && !isOnSale(p)).map((p) => p.code);
  const draftPf = draftFor ? platforms.find((p) => p.id === draftFor) ?? null : null;
  const parentLabel = [parent?.code, parent?.name_th || parent?.name_platform].filter(Boolean).join(" · ") || null;
  const openEditor = (p: Platform) => { if (hasCreatePreview(p.code) && !isOnSale(p)) setDraftFor(p.id); else setManage(p.id); };
  // พรีวิวหน้าร้าน: ลงแล้ว = ข้อมูลจากร้านรอบล่าสุด (ร้านที่ไม่ส่งรูป เช่น Lazada = รูปในระบบแทน) · ยังไม่ลง = รูปในร่าง → รูปสินค้า + ราคาในระบบ
  const previewOf = (shop: MatchedListing | undefined, d: Draft): ShopPreview => {
    const sysKeys = d.image_keys?.length ? d.image_keys : pool.map((i) => i.key);
    const sysImgs = sysKeys.map((k) => r2ImageUrl(k, 400)).filter((u): u is string => !!u).slice(0, 20);
    const sold = sysVariants.filter((v) => v.is_active !== false && v.sale_ok !== false);
    const minOf = (xs: (number | null)[]) => { const ns = xs.filter((n): n is number => n != null && n > 0); return ns.length ? Math.min(...ns) : null; };
    if (shop) {
      const shopImgs = shop.images ?? [];
      return { images: shopImgs.length ? shopImgs : sysImgs, price: shop.summary?.price ?? null, sale: shop.summary?.salePrice ?? null, variants: shop.shop_variants ?? [], fromSystem: !shopImgs.length };
    }
    const sale = minOf(sold.map((v) => v.sale_price));
    const full = minOf(sold.map((v) => v.fake_price));
    return {
      images: sysImgs, price: full != null && sale != null && full > sale ? full : sale, sale: full != null && sale != null && full > sale ? sale : null,
      variants: sold.map((v) => ({ label: v.color || v.name || v.code, sku: v.code, price: v.fake_price && v.sale_price && v.fake_price > v.sale_price ? v.fake_price : v.sale_price, salePrice: v.fake_price && v.sale_price && v.fake_price > v.sale_price ? v.sale_price : null, stock: null, image: v.image_key ? r2ImageUrl(v.image_key, 200) : null })),
      fromSystem: true,
    };
  };
  // ตัวตั้งเทียบ: รูป + ชื่อ + ราคาสินค้าในระบบ
  const sysPv = previewOf(undefined, {});
  const sysName = parent?.name_th || parent?.name_platform || parent?.code || "—";
  // ผลเทียบกับระบบของแต่ละแถว (ร้านที่ลงขายแล้ว + เทียบได้)
  const driftOf = (p: Platform) => { const m = matched[p.id]; return m?.id && DRIFT_CODES.includes(p.code) ? drift[m.id] : undefined; };
  const comparable = rows.filter((p) => isOnSale(p) && !!matched[p.id]?.id && DRIFT_CODES.includes(p.code));
  const mismatched = comparable.filter((p) => { const dr = driftOf(p); return !!dr && !dr.error && dr.issues.length > 0; });
  const queueItems = mismatched.map((p) => ({ listingId: matched[p.id]!.id!, name: p.name_th }));
  const headline = comparable.length === 0
    ? t("ยังไม่มีร้านที่ลงขายสินค้านี้ให้เทียบกับระบบ", "Not listed on any shop that can be compared yet")
    : mismatched.length
      ? t(`${mismatched.length} จาก ${comparable.length} ร้านข้อมูลไม่ตรงกับระบบ · กดแถวร้านเพื่อกางดู`, `${mismatched.length} of ${comparable.length} shops differ from the system · click a row to expand`)
      : checkingDrift ? t("กำลังเทียบกับระบบ…", "Comparing with the system…") : t("ทุกร้านที่ลงขายตรงกับระบบ · กดแถวร้านเพื่อกางดู", "Every listed shop matches the system · click a row to expand");
  const toggleRow = (id: string) => setOpenRows((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const copyLink = async (url: string) => { if (await copyText(url)) toast.success(t("คัดลอกลิงก์แล้ว", "Link copied")); else toast.error(t("คัดลอกไม่สำเร็จ", "Couldn't copy")); };
  const matchCur = matchQ ? matchQ.items[matchQ.i] : null;
  const applyOthers = (from: string) => (key: "images" | "desc_images", urls: string[]) => {
    setPairPreset((p) => ({ from, sets: { ...(p?.from === from ? p.sets : {}), [key]: urls } }));
    toast.success(t("จำชุดรูปนี้แล้ว — ร้านถัดไปจะเปิดมาพร้อมชุดนี้ให้ตรวจก่อนส่ง", "Set remembered — the next shops open with it to check before sending"));
  };
  const presetOthers = matchFor && pairPreset?.from === matchFor.listingId ? queueItems.filter((x) => x.listingId !== matchFor.listingId) : [];
  // ── ข2: เทียบกับร้านที่ลงแล้ว + คัดลอกชื่อ/รายละเอียดไปร้านที่ยังไม่ลง (ลงร่างเท่านั้น) ──
  const refPf = shown.find((p) => isOnSale(p) && !!(matched[p.id]?.title ?? "").trim()) ?? null;
  const refTitle = refPf ? (matched[refPf.id]?.title ?? "").trim() : "";
  const refDesc = refPf ? (drafts[refPf.id]?.description ?? "").trim() : "";
  const unsentPfs = shown.filter((p) => !isOnSale(p) && isSellingPlatform(p.code) && !!accounts[p.id]?.is_active && !hiddenCodes.includes(p.code));
  const patchDraft = async (p: Platform, body: Record<string, unknown>) => {
    const j = await apiFetch("/api/product-platforms", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_sku_id: parentId, platform_id: p.id, ...body }) }).then((r) => r.json());
    if (j.error) throw new Error(String(j.error));
  };
  const copyDraftTo = async (vals: { title?: string; description?: string }, targets: Platform[], fromName: string) => {
    if (!parentId || !targets.length || copyingDraft) return;
    const keys = (["title", "description"] as const).filter((k) => (vals[k] ?? "").trim());
    if (!keys.length) return;
    const what = keys.map((k) => (k === "title" ? t("ชื่อ", "title") : t("รายละเอียด", "description"))).join(" + ");
    const before = targets.map((p) => ({ p, v: Object.fromEntries(keys.map((k) => [k, drafts[p.id]?.[k] ?? ""])) }));
    setCopyingDraft(true);
    let okN = 0;
    try {
      for (const p of targets) { await patchDraft(p, Object.fromEntries(keys.map((k) => [k, vals[k]]))); okN++; }
      toast.action(t(`คัดลอก${what}จาก ${fromName} ไป ${targets.map((p) => p.name_th).join(", ")} แล้ว (ลงร่าง · ยังไม่ส่งขึ้นร้าน)`, `Copied ${what} from ${fromName} to ${targets.map((p) => p.name_th).join(", ")} (draft only · not sent)`), t("ย้อนกลับ", "Undo"), () => {
        void (async () => {
          try { for (const b of before) await patchDraft(b.p, b.v); toast.success(t("ย้อนกลับแล้ว", "Undone")); }
          catch (e) { toast.error(t(`ย้อนกลับไม่สำเร็จ: ${(e as Error).message}`, `Undo failed: ${(e as Error).message}`)); }
          await load();
        })();
      });
    } catch (e) {
      toast.error(t(`คัดลอกไม่สำเร็จ${okN ? ` (สำเร็จ ${okN} ร้าน)` : ""}: ${(e as Error).message}`, `Copy failed${okN ? ` (${okN} shops done)` : ""}: ${(e as Error).message}`));
    } finally { setCopyingDraft(false); await load(); }
  };

  return (
    <div className="space-y-4">
      {/* หัว: สรุป + อัปเดตทั้งหมด (เปิดหน้าอัปเดตให้ตรงทีละร้านที่ไม่ตรง ต่อกันไป) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-900">{t("ช่องทางขาย", "Sales channels")}</h3>
          <p className="text-sm text-slate-500">{headline}</p>
        </div>
        {queueItems.length > 0 && (
          <button type="button" onClick={() => setMatchQ({ items: queueItems, i: 0 })} title={t("เปิดหน้าอัปเดตให้ตรงทีละร้านที่ไม่ตรง ต่อกันไป (ทุกเรื่องเริ่มที่ข้าม · ถามยืนยันก่อนส่ง)", "Open the match page for each differing shop in turn (everything starts on skip · asks before sending)")}
            className="hidden h-10 shrink-0 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-black sm:inline-flex">{t("อัปเดตทั้งหมด", "Update all")}</button>
        )}
      </div>

      {/* ตัวตั้งเทียบ = สินค้าในระบบ */}
      <div className="flex items-center gap-3">
        {sysPv.images[0]
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={sysPv.images[0]} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg border border-slate-100 object-cover sm:h-14 sm:w-14" />
          : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-dashed border-slate-300 text-[10px] text-slate-400 sm:h-14 sm:w-14">{t("ไม่มีรูป", "No image")}</span>}
        <div className="min-w-0">
          <p className="text-xs text-slate-400">{t("รูปและข้อมูลในระบบ · รูปแต่ละแถวดึงมาจากร้านจริง", "System image & data · each row's image comes from the shop")}</p>
          <p className="truncate text-sm font-medium text-slate-800" title={sysName}>{sysName}{(sysPv.sale ?? sysPv.price) != null ? ` · ${fmtBaht(sysPv.sale ?? sysPv.price)}` : ""}</p>
        </div>
      </div>

      {/* เครื่องมือ: หมวดกลาง · ลงทุกร้าน · ลิงก์ทุกร้าน · รีเฟรช */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="shrink-0 text-slate-500" title={t("เลือกครั้งเดียว → หมวดของแต่ละร้านจะเติมให้อัตโนมัติตามที่จับคู่ไว้ (ยังแก้เองรายร้านได้)", "Pick once → each shop's category fills in from the mapping (still editable per shop)")}>{t("หมวดกลาง", "Central category")}</span>
        <CentralCategoryPicker value={parent?.platform_category_id ?? null} disabled={savingCat}
          onChange={(id) => void saveCat(id ?? "")} placeholder={t("— ยังไม่เลือก —", "— not set —")} className="min-w-[12rem] flex-1 max-w-sm" webParentId={parentId ?? null} />
        <span className="ml-auto" />
        {canAdd && !perShop && allCodes.length > 1 && (
          <button type="button" onClick={() => setAddOn("__all")} title={t("ดูก่อนส่งทีละร้าน แล้วลงทุกร้านในครั้งเดียว (ร้านที่ยังไม่เปิดลงจริงจะบันทึกร่างไว้ · ไม่รวมร้านที่ซ่อน)", "Preview each shop, then list on all at once (shops not live yet save a draft · hidden shops excluded)")}
            className="h-8 shrink-0 rounded-lg border border-slate-200 px-2.5 text-slate-700 hover:bg-slate-50">{t(`ลงทุกร้าน (${allCodes.length})`, `List on all (${allCodes.length})`)}</button>
        )}
        <AllShareLinksButton label={parent?.code ?? null} sourceId={parentId} webParentId={parentId}
          items={shown.filter((p) => isSellingPlatform(p.code) || isOnSale(p)).map((p): ShareLinkItem => ({ key: p.id, name: p.name_th, platformCode: p.code, iconKey: p.icon_key, ...shareLinkOf(p) }))} />
        <button type="button" onClick={refreshAll} disabled={loading || checkingReady} title={t("โหลดข้อมูลล่าสุด + ตรวจความพร้อมลงใหม่", "Reload + re-check readiness")}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          <span className={loading || checkingReady ? "inline-flex animate-spin" : "inline-flex"}><Icon name="refresh" /></span> {t("รีเฟรช", "Refresh")}
        </button>
      </div>

      {shown.length === 0 && !showHidden && !showBrandHidden && (
        <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          {t("แบรนด์ของสินค้านี้ยังไม่ได้เชื่อมร้านไหน — เชื่อมร้านได้ที่ตั้งค่าบัญชีร้านของแบรนด์", "This product's brand isn't connected to any shop yet — connect shops in the brand's shop account settings")}
        </div>
      )}

      {/* ลงในร้านของแบรนด์อื่น (เจ้าของเลือก 2026-12-20 · เช่น Pixie Dustie → ร้าน Louis Montini) — ตั้ง/แยกร้านที่ลิ้นชักแบรนด์ แท็บร้าน */}
      {hostNames.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-800">
          <Icon name="store" />
          <span className="min-w-0 flex-1">{parent?.brand_name
            ? t(`สินค้าแบรนด์ ${parent.brand_name} ลงในร้านของ ${hostNames.join(", ")}`, `${parent.brand_name} products sell in ${hostNames.join(", ")}'s shop`)
            : t(`ลงในร้านของ ${hostNames.join(", ")}`, `Sells in ${hostNames.join(", ")}'s shop`)}</span>
          {parent?.brand_id && (
            <a href={`/master/brands?brand=${encodeURIComponent(parent.brand_id)}&tab=shops`} target="_blank" rel="noreferrer"
              className="shrink-0 text-xs text-indigo-700 underline-offset-2 hover:underline">{t("ตั้งที่หน้าแบรนด์ ›", "Set on the brand page ›")}</a>
          )}
        </div>
      )}

      {/* รายการแถวละร้าน (เจ้าของอนุมัติแบบมินิมอล 2026-12-15) — กดแถว = กาง/พับ · กางได้หลายร้าน */}
      <div className="border-b border-slate-100">
      {rows.map((p) => {
        const d = drafts[p.id] ?? {};
        const acct = accounts[p.id];
        const onShop = matched[p.id];   // มีรายการบนร้านจับคู่อยู่ (เช่น นำเข้า/ดึงจากร้าน) แม้ร่างยังไม่มีรหัส
        const onSale = isOnSale(p);
        const extId = d.platform_product_id || onShop?.external_id || null;
        const showAdd = canAdd && !onSale && isSellingPlatform(p.code);
        const hasDraft = !!(d.title || d.category_path || (d.image_keys?.length));
        const isBrandHidden = hiddenCodes.includes(p.code) && !onSale;
        const isOpen = openRows.has(p.id);
        // สถานะบนร้านจริง (ปิดขาย/ซ่อน · ร้านลบแล้ว · รอตรวจ · ของหมด) — lib/platform-listing-health · 🐛 2026-11-21 LY22: ร้านซ่อนไว้แต่เดิมขึ้น "ลงขายแล้ว"
        const st = onShop?.summary?.state;
        const shopState = !onSale ? null
          : st === "hidden" ? t("ซ่อนอยู่บนร้าน", "Hidden on the shop") : st === "gone" ? t("ไม่อยู่บนร้านแล้ว", "No longer on the shop")
          : st === "review" ? t("รอร้านตรวจ", "Under shop review") : st === "out" ? t("ของหมด", "Out of stock") : null;
        // ยังไม่ลง: ความพร้อมลง (ตัวประกอบข้อมูลตัวเดียวกับตัวช่วย)
        const rd = !onSale && hasCreatePreview(p.code) ? readiness[p.code] : undefined;
        const rdv = rd && !rd.error ? rd : null;
        const badge = rd ? readinessText(rd) : null;
        // ลงขายแล้ว = ชื่อบนร้านจริง (รอบดึงสินค้าล่าสุด) · ยังไม่ลง = ชื่อที่จะส่ง (🐛 2026-11-21 LY22)
        const shopTitle = onSale && onShop?.title ? onShop.title : null;
        // ข2: ร้านที่ยังไม่ลง เทียบกับร้านที่ลงแล้ว (ชื่อบนร้านจริง · รายละเอียดในร่างของร้านนั้น)
        const myTitle = (rdv?.title || d.title || parent?.name_platform || parent?.name_th || "").trim();
        const myDesc = (d.description ?? "").trim();
        const diffKeys: ("title" | "description")[] = refPf && refPf.id !== p.id && !onSale && unsentPfs.includes(p)
          ? [...(refTitle && myTitle !== refTitle ? ["title" as const] : []), ...(refDesc && myDesc !== refDesc ? ["description" as const] : [])] : [];
        const copyTargets = unsentPfs.filter((x) => x.id !== p.id);
        const copySrc = onSale ? { title: (onShop?.title ?? "").trim() || undefined, description: (d.description ?? "").trim() || undefined }
          : { title: (d.title ?? "").trim() || undefined, description: myDesc || undefined };
        const canCopyOut = canAdd && copyTargets.length > 0 && !!(copySrc.title || copySrc.description) && (onSale || unsentPfs.includes(p));
        const name = shopTitle || rdv?.title || d.title || parent?.name_platform || parent?.name_th || "—";
        const auto = (mappings[p.id] ?? "").trim();            // หมวดของร้านนี้จากหมวดกลาง
        const catValue = rdv?.category || d.category_path || auto || null;
        const fromCentral = !rdv && !d.category_path && !!auto;
        const imgCount = rdv ? rdv.images : d.image_keys?.length ?? 0;
        // ลงขายแล้ว → ตรงกับระบบไหม
        const dr = driftOf(p);
        const drIssues = dr && !dr.error ? dr.issues : [];
        const drDiff = dr && !dr.error ? (dr.items ?? []).filter((i) => i.state === "diff") : [];
        const openMatch = () => { if (onShop?.id) setMatchFor({ listingId: onShop.id, name: p.name_th }); };
        // เช็กกับร้านจริงได้ (ยังไม่อยู่บนร้าน · เชื่อมร้านแล้ว) — ข้อมูลร้านเก่าเกิน 2 ชม. = เตือน + ต้องเช็กก่อนลง
        const checkable = SHOP_CHECKABLE.has(p.code) && !onSale && !!acct?.is_active && !isBrandHidden;
        const freshAt = freshness[p.code] ?? null;
        const stale = checkable && isCatalogStale(freshAt, Date.now());
        const pv = previewOf(onSale ? onShop : undefined, d);
        const shopImg = onSale ? (onShop?.images ?? [])[0] ?? null : null;   // รูปจากร้านจริงเท่านั้น
        const link = onSale ? shareLinkOf(p).full : null;
        const shortUrl = link ? shortMap[link] : null;
        // ข้อความสถานะบนแถว
        const status: { text: string; tone: "warn" | "muted" | "ok" } = onSale
          ? dr ? (dr.error ? { text: t("เทียบกับระบบไม่ได้", "Can't compare"), tone: "muted" }
              : drIssues.length ? { text: t(`ไม่ตรง ${drIssues.length} เรื่อง`, `${drIssues.length} differ`), tone: "warn" }
              : { text: t("ตรงกับระบบ", "Matches the system"), tone: "ok" })
            : DRIFT_CODES.includes(p.code) && checkingDrift ? { text: t("กำลังเทียบกับระบบ…", "Comparing…"), tone: "muted" }
            : { text: t("ลงขายแล้ว", "Listed"), tone: "ok" }
          : isBrandHidden ? { text: t("ซ่อนอยู่ (ทั้งแบรนด์)", "Hidden (whole brand)"), tone: "muted" }
          : !acct?.is_active ? { text: t("ยังไม่มีร้าน", "No shop yet"), tone: "muted" }
          : badge ? { text: badge.tone === "ok" ? t("ยังไม่ลง · พร้อมลง", "Not listed · ready") : badge.tone === "warn" ? t(`ยังไม่ลง · ขาด ${rd?.missing.length ?? 0} อย่าง`, `Not listed · ${rd?.missing.length ?? 0} missing`) : badge.text, tone: "muted" }
          : { text: hasDraft ? t("ยังไม่ลง · มีร่าง", "Not listed · draft") : t("ยังไม่ลง", "Not listed"), tone: "muted" };
        const statusCls = status.tone === "warn" ? "text-amber-700" : status.tone === "ok" ? "text-slate-500" : "text-slate-400";
        const thumb = shopImg ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shopImg} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-lg border border-slate-100 object-cover sm:h-11 sm:w-11" />
        ) : (
          <span title={onSale ? t("ร้านไม่ได้ส่งรูปมา", "The shop didn't send an image") : undefined}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-dashed border-slate-300 text-center text-[10px] leading-tight text-slate-400 sm:h-11 sm:w-11">{t("ไม่มีรูป", "No image")}</span>
        );
        return (
          <div key={p.id} className={`border-t border-slate-100 ${isBrandHidden ? "opacity-70" : ""}`}>
            <button type="button" onClick={() => toggleRow(p.id)} aria-expanded={isOpen}
              className={`flex w-full min-w-0 items-center gap-3 px-1 py-3 text-left sm:gap-4 sm:px-3 ${isOpen ? "bg-slate-50" : "hover:bg-slate-50/60"}`}>
              <PlatformIcon code={p.code} iconKey={p.icon_key} size={16} />
              {thumb}
              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-4">
                <span className="flex min-w-0 flex-col sm:w-40 sm:shrink-0">
                  <span className="truncate font-medium text-slate-800">{p.name_th}</span>
                  {acct?.host_brand_id && (
                    <span className="truncate text-[11px] text-slate-500">{acct.label
                      ? t(`ร้าน: ${acct.label}`, `Shop: ${acct.label}`)
                      : t(`ร้านของ ${acct.host_brand_name ?? "แบรนด์อื่น"}`, `${acct.host_brand_name ?? "another brand"}'s shop`)}</span>
                  )}
                </span>
                <span className="hidden w-28 shrink-0 text-slate-700 sm:block">{onSale ? fmtBaht(pv.sale ?? pv.price) : "—"}</span>
                <span className={`truncate text-[13px] sm:flex-1 sm:text-sm ${statusCls}`}>
                  {status.text}{shopState ? ` · ${shopState}` : ""}{diffKeys.length && refPf ? t(` · ต่างจาก ${refPf.name_th}`, ` · differs from ${refPf.name_th}`) : ""}{d.brand_changed ? t(" · แบรนด์เปลี่ยน", " · brand changed") : ""}{stale ? t(" · ข้อมูลร้านเก่า", " · shop data stale") : ""}
                </span>
              </span>
              <span className="shrink-0 text-sm text-slate-700 sm:hidden">{onSale ? fmtBaht(pv.sale ?? pv.price) : ""}</span>
              <span className="hidden shrink-0 items-center gap-1 text-sm text-slate-400 sm:inline-flex">{isOpen ? t("พับ", "Hide") : t("ดู", "View")}<Icon name={isOpen ? "chevron-up" : "chevron-down"} /></span>
            </button>

            {isOpen && (
              <div className="space-y-3 pb-4 pl-7 pr-1 pt-1 sm:pl-[5.75rem] sm:pr-3">
                {/* เรื่องที่ไม่ตรง (บุลเลต) / สิ่งที่ยังขาด */}
                {onSale && drDiff.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                    {drDiff.map((i) => <li key={i.key}><span className="font-medium">{driftLabel(i.key)}</span> <span className="text-slate-500">— {i.summary}</span></li>)}
                  </ul>
                )}
                {diffKeys.length > 0 && refPf && (
                  <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <p className="font-medium">{t(`ต่างจาก ${refPf.name_th} (ที่ลงแล้ว)`, `Differs from ${refPf.name_th} (already listed)`)}</p>
                    {diffKeys.includes("title") && <p className="text-xs break-words">{t("ชื่อ", "Title")}: <span className="text-slate-700">{myTitle || "—"}</span> · {refPf.name_th}: <span className="text-slate-700">{refTitle}</span></p>}
                    {diffKeys.includes("description") && <p className="text-xs">{t("รายละเอียดเขียนไม่เหมือนกัน", "The descriptions are written differently")}</p>}
                    {canAdd && (
                      <button type="button" disabled={copyingDraft} onClick={() => void copyDraftTo({ title: diffKeys.includes("title") ? refTitle : undefined, description: diffKeys.includes("description") ? refDesc : undefined }, [p], refPf.name_th)}
                        className="mt-1 h-8 rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-amber-900 hover:bg-amber-100 disabled:opacity-50">{t(`ใช้เหมือน ${refPf.name_th} (ลงร่าง)`, `Use ${refPf.name_th}'s (draft)`)}</button>
                    )}
                  </div>
                )}
                {canCopyOut && (
                  <button type="button" disabled={copyingDraft} onClick={() => void copyDraftTo(copySrc, copyTargets, p.name_th)}
                    title={t("เขียนลงร่างของร้านที่ยังไม่ลง (ยังไม่ส่งขึ้นร้าน · ย้อนกลับได้)", "Writes into the drafts of shops not listed yet (not sent · undoable)")}
                    className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    {t(`คัดลอก${copySrc.title ? "ชื่อ" : ""}${copySrc.title && copySrc.description ? "/" : ""}${copySrc.description ? "รายละเอียด" : ""}นี้ไปร้านที่ยังไม่ลง (${copyTargets.map((x) => x.name_th).join(", ")})`,
                       `Copy this ${[copySrc.title ? "title" : "", copySrc.description ? "description" : ""].filter(Boolean).join("/")} to shops not listed (${copyTargets.map((x) => x.name_th).join(", ")})`)}
                  </button>
                )}
                {onSale && dr?.error && <p className="text-sm text-slate-500">{t("เทียบไม่สำเร็จ", "Compare failed")}: {dr.error}</p>}
                {!onSale && rd && rd.missing.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                    {rd.missing.map((m) => <li key={m}><span className="text-slate-500">{t("ยังขาด", "Missing")}</span> {m}</li>)}
                  </ul>
                )}
                {!onSale && rd?.error && <p className="text-sm text-slate-500">{badge?.text}</p>}
                {!onSale && !rd && checkingReady && hasCreatePreview(p.code) && !!acct?.is_active && !isBrandHidden && <p className="text-sm text-slate-400">{t("กำลังตรวจความครบ…", "Checking readiness…")}</p>}
                {/* แบรนด์สินค้าเปลี่ยนหลังทำร่าง/ลงร้าน — ตรวจก่อนส่ง (ระบบไม่ส่งเอง) · รับทราบ = ล้างป้าย */}
                {d.brand_changed && (
                  <p className="flex flex-wrap items-center gap-1 text-sm text-amber-800">
                    <Icon name="warning" />
                    {t(`แบรนด์เปลี่ยนจาก ${d.brand_changed.from ?? "?"} เป็น ${d.brand_changed.to ?? "ไม่มีแบรนด์"} — ตรวจก่อนส่ง (ระบบไม่ส่งขึ้นร้านเอง)`, `Brand changed from ${d.brand_changed.from ?? "?"} to ${d.brand_changed.to ?? "none"} — check before sending`)}
                    {canAdd && <button type="button" onClick={() => void ackBrandChanged(p, d.brand_changed ?? null)} className="ml-1 text-slate-600 underline">{t("รับทราบ", "Acknowledge")}</button>}
                  </p>
                )}
                {stale && (
                  <p className="text-sm text-amber-800" title={t("ถ้าเพิ่งลงสินค้านี้ทางอื่น (เช่น BigSeller) ระบบอาจยังไม่รู้ กดเช็กกับร้านก่อน", "If you just listed this elsewhere (e.g. BigSeller) the system may not know yet — check with the shop first")}>
                    {t(`ข้อมูลร้าน ${catalogAgeText(freshAt, Date.now())} — เช็กกับร้านก่อนลง`, `Shop data from ${catalogAgeText(freshAt, Date.now())} — check with the shop before listing`)}
                  </p>
                )}
                {/* ข้อมูลย่อ (ชื่อ · หมวด · รูป · ร้าน) */}
                <div className="space-y-0.5 text-xs text-slate-500">
                  <p className="line-clamp-2" title={name}>{onSale ? t("ชื่อบนร้าน", "Title on shop") : t("ชื่อที่จะส่ง", "Title to send")}: <span className="text-slate-700">{name}</span></p>
                  <p>
                    {t("หมวด", "Category")}: <span className={catValue ? "" : "text-amber-700"}>{catValue ?? t("ยังไม่ตั้ง", "not set")}</span>{fromCentral && t(" (จากหมวดกลาง)", " (from central)")}
                    {" · "}{onSale && onShop?.images.length ? t(`${onShop.images.length} รูปบนร้าน`, `${onShop.images.length} images on shop`) : t(`${imgCount} รูป${rdv ? "ที่จะส่ง" : "ที่เลือกส่ง"}`, `${imgCount} images to send`)}
                    {" · "}{acct?.is_active ? (acct.label || t("มีร้าน", "Shop connected")) : t("ยังไม่มีร้าน", "No shop yet")}
                  </p>
                  {onSale && onShop?.imported_at && <p>{t(`ข้อมูลร้าน ${catalogAgeText(onShop.imported_at, Date.now())}`, `Shop data ${catalogAgeText(onShop.imported_at, Date.now())}`)}{extId ? ` · #${extId}` : ""}</p>}
                  {checkable && !stale && <p>{t(`ข้อมูลร้าน ${catalogAgeText(freshAt, Date.now())}`, `Shop data ${catalogAgeText(freshAt, Date.now())}`)}</p>}
                </div>

                {/* ปุ่ม: หลักสีดำ 1 ปุ่ม + ลิงก์ตัวหนังสือ + ปุ่มไอคอนเดิมทุกตัว */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                  {onShop?.id && drIssues.length > 0 ? (
                    <button type="button" onClick={openMatch} title={t("เลือกทีละเรื่องว่าจะยึดร้านหรือยึดระบบ (ทุกเรื่องเริ่มที่ข้าม · ถามยืนยันก่อนส่ง)", "Pick per item: keep shop or keep system (everything starts on skip · asks before sending)")}
                      className="h-10 rounded-lg bg-slate-900 px-4 font-medium text-white hover:bg-black">{t("อัปเดตให้ตรง", "Update to match")}</button>
                  ) : onShop?.id ? (
                    <button type="button" onClick={() => setOpenListing(onShop.id ?? null)} title={t("เปิดสินค้าบนร้าน — แก้ชื่อ/รูป/ราคา/เปิด-ปิดขาย (ร้านที่รองรับ)", "Open the shop listing — edit title/images/price/visibility")}
                      className="h-10 rounded-lg bg-slate-900 px-4 font-medium text-white hover:bg-black">{t("จัดการบนร้าน", "Manage on shop")}</button>
                  ) : showAdd && !isBrandHidden ? (stale ? (
                    <button type="button" disabled={checkingShop === p.code} onClick={() => void checkShop(p, true)} title={t("ข้อมูลร้านยังไม่อัปเดต — เช็กกับร้านก่อนว่ายังไม่มีสินค้านี้ แล้วเปิดตัวช่วยลงสินค้า (กันลงซ้ำ)", "Shop data is stale — check the shop first, then open the listing wizard")}
                      className="h-10 rounded-lg bg-slate-900 px-4 font-medium text-white hover:bg-black disabled:opacity-50">{t("เช็กก่อนลง", "Check, then list")}</button>
                  ) : (
                    <button type="button" onClick={() => setAddOn(p.code)} title={t("ตรวจความครบ แล้วลงสินค้านี้ขึ้นร้าน (หรือบันทึกร่าง)", "Check, then list this product (or save a draft)")}
                      className="h-10 rounded-lg bg-slate-900 px-4 font-medium text-white hover:bg-black">{t("ลงร้านนี้", "List on this shop")}</button>
                  )) : (
                    <button type="button" onClick={() => openEditor(p)} title={t("ดู/แก้ชื่อ หมวดหมู่ รูป ราคา ที่จะส่งขึ้นร้าน", "View/edit title, category, images, price to send")}
                      className="h-10 rounded-lg bg-slate-900 px-4 font-medium text-white hover:bg-black">{t("จัดการ", "Manage")}</button>
                  )}
                  {link && <a href={link} target="_blank" rel="noopener noreferrer" className="text-slate-500 underline hover:text-slate-900">{t("เปิดในร้าน ↗", "Open on shop ↗")}</a>}
                  {link && <button type="button" onClick={() => void copyLink(shortUrl || link)} className="text-xs text-slate-500 underline hover:text-slate-900">{t("คัดลอกลิงก์", "Copy link")}</button>}
                  {onSale && !link && shareLinkOf(p).hint && <span className="text-xs text-slate-400">{t("ยังทำลิงก์ไม่ได้ — ", "No link yet — ")}{shareLinkOf(p).hint}</span>}
                  {/* ปุ่มรองเดิม (ไอคอน · ชื่ออยู่ใน tooltip) */}
                  <span className="inline-flex items-center gap-1">
                    {onSale && extId && <ListingLinks compact platformCode={p.code} externalProductId={extId} shopRef={acct?.external_shop_id ?? null} />}
                    {pv.images.length > 0 && <IconBtn icon="photo" onClick={() => setPreview({ p, pv })} title={onSale ? t("ดูรูป + ราคาแต่ละตัวเลือกบนร้าน", "View shop images + option prices") : t("ถ้าลง จะหน้าตาประมาณนี้ (รูป/ราคาในระบบ)", "Preview if listed (system images/prices)")} />}
                    {checkable && canAdd && (
                      <IconBtn icon="refresh" spin={checkingShop === p.code} disabled={checkingShop === p.code} onClick={() => void checkShop(p)}
                        title={checkingShop === p.code ? t("กำลังเช็กกับร้าน…", "Checking the shop…") : t(`เช็กกับร้าน — ถาม ${p.name_th} ตอนนี้ว่ามีสินค้านี้แล้วหรือยัง (อ่านจากร้านอย่างเดียว · เจอแล้วจับคู่ให้)`, `Check with ${p.name_th} whether this product is already there (read-only · matches it if found)`)} />
                    )}
                    {onShop?.id && <IconBtn icon="edit" onClick={() => setManage(p.id)} title={t("ร่างในระบบ (ชื่อ/หมวด/รูป ที่จะส่งขึ้นร้าน)", "System draft (title/category/images to send)")} />}
                    {onShop?.id && drIssues.length > 0 && <IconBtn icon="external-link" onClick={() => setOpenListing(onShop.id ?? null)} title={t("จัดการบนร้าน — แก้ชื่อ/รูป/ราคา/เปิด-ปิดขาย", "Manage on shop — edit title/images/price/visibility")} />}
                    {!onShop?.id && showAdd && !isBrandHidden && <IconBtn icon="settings" onClick={() => openEditor(p)} title={t("จัดการ — ดู/แก้ชื่อ หมวดหมู่ รูป ราคา ที่จะส่งขึ้นร้าน", "Manage — view/edit what will be sent")} />}
                    {/* ซ่อน/แสดงร้านนี้ทั้งแบรนด์ (ไม่โชว์กับร้านที่สินค้านี้ขายอยู่ — ของที่ขายอยู่ห้ามหาย) */}
                    {canAdd && parent?.brand_id && !onSale && (
                      <IconBtn icon={isBrandHidden ? "view" : "hide"} disabled={hidingCode === p.code} onClick={() => void setBrandHidden(p, !isBrandHidden)}
                        title={isBrandHidden ? t(`แสดงร้านนี้อีกครั้งในทุกสินค้าของ${parent.brand_name ? `แบรนด์ ${parent.brand_name}` : "แบรนด์นี้"}`, "Show this shop again for every product of this brand") : t(`ซ่อนร้านนี้ในทุกสินค้าของ${parent.brand_name ? `แบรนด์ ${parent.brand_name}` : "แบรนด์นี้"} (เช่น ร้านที่ไม่ได้ขายของ) — กด "แสดง" ด้านล่างเพื่อเลิกซ่อน`, "Hide this shop for every product of this brand — use “show” below to undo")} />
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>
        );
      })}
      </div>

      {/* มือถือ: ปุ่มอัปเดตทั้งหมดเต็มแถวด้านล่าง */}
      {queueItems.length > 0 && (
        <button type="button" onClick={() => setMatchQ({ items: queueItems, i: 0 })} className="h-12 w-full rounded-xl bg-slate-900 text-[15px] font-medium text-white sm:hidden">{t("อัปเดตทั้งหมด", "Update all")}</button>
      )}

      {brandHidden.length > 0 && (
        <button type="button" onClick={() => setShowBrandHidden((v) => !v)}
          className="w-full text-left text-xs text-slate-500 hover:text-slate-900 px-1 py-1">
          {showBrandHidden
            ? t(`▴ ซ่อน ${brandHidden.length} ร้านที่แบรนด์นี้สั่งซ่อน`, `▴ Hide ${brandHidden.length} shops hidden by this brand`)
            : t(`▾ แบรนด์นี้ซ่อนไว้ ${brandHidden.length} ร้าน (${brandHidden.map((p) => p.name_th).join(", ")}) · แสดง`, `▾ This brand hides ${brandHidden.length} shops (${brandHidden.map((p) => p.name_th).join(", ")}) · show`)}
        </button>
      )}
      {hidden.length > 0 && (
        <button type="button" onClick={() => setShowHidden((v) => !v)}
          className="w-full text-left text-xs text-slate-500 hover:text-slate-900 px-1 py-1">
          {showHidden
            ? t(`▴ ซ่อน ${hidden.length} ช่องทางที่ยังไม่เชื่อมร้าน`, `▴ Hide ${hidden.length} unconnected channels`)
            : t(`▾ ซ่อนไว้ ${hidden.length} ช่องทางที่แบรนด์นี้ยังไม่เชื่อมร้าน (${hidden.map((p) => p.name_th).join(", ")}) · แสดง`, `▾ ${hidden.length} channels not connected for this brand (${hidden.map((p) => p.name_th).join(", ")}) · show`)}
        </button>
      )}
      {matchFor && (
        <MatchSystemDialog open listingId={matchFor.listingId} shopName={matchFor.name} canPublish={canPublish}
          onChanged={onDriftChanged} onClose={() => { setMatchFor(null); setPairPreset(null); }}
          onApplyOthers={applyOthers(matchFor.listingId)}
          footerExtra={presetOthers.length > 0 ? (
            <button type="button" onClick={() => { setMatchFor(null); setMatchQ({ items: presetOthers, i: 0 }); }} className="h-9 rounded-lg border border-violet-300 px-2.5 text-xs text-violet-700 hover:bg-violet-50">
              {t(`ร้านอื่นด้วยชุดรูปนี้ (${presetOthers.length}) →`, `Other shops with this set (${presetOthers.length}) →`)}
            </button>
          ) : undefined} />
      )}
      {/* อัปเดตทั้งหมด = หน้าอัปเดตให้ตรงทีละร้านที่ไม่ตรง ต่อกันไป */}
      {matchQ && matchCur && (
        <MatchSystemDialog key={matchCur.listingId} open listingId={matchCur.listingId} shopName={matchCur.name} canPublish={canPublish}
          onChanged={onDriftChanged} onClose={() => { setMatchQ(null); setPairPreset(null); }}
          onApplyOthers={applyOthers(matchCur.listingId)}
          presetSysUrls={pairPreset && pairPreset.from !== matchCur.listingId ? pairPreset.sets : null}
          footerExtra={matchQ.items.length > 1 ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <span>{t(`ร้าน ${matchQ.i + 1}/${matchQ.items.length}`, `Shop ${matchQ.i + 1}/${matchQ.items.length}`)}</span>
              {matchQ.i + 1 < matchQ.items.length && (
                <button type="button" onClick={() => setMatchQ((q) => (q ? { ...q, i: q.i + 1 } : q))} className="h-9 rounded-lg border border-slate-200 px-2.5 hover:bg-slate-50">
                  {t(`ถัดไป: ${matchQ.items[matchQ.i + 1].name} →`, `Next: ${matchQ.items[matchQ.i + 1].name} →`)}
                </button>
              )}
            </span>
          ) : undefined} />
      )}
      {openListing && (
        <ListingDrawer listingId={openListing} canPublish={canPublish} onClose={() => { setOpenListing(null); void load(); }} />
      )}
      {addOn && parentId && (
        <AddToPlatformWizard key={addOn} open skipPick={addOn !== "__all"} parents={[{ id: parentId, code: parent?.code ?? "", name: parent?.name_th || parent?.name_platform || null }]}
          initialPlatformCodes={addOn === "__all" ? allCodes : [addOn]} onClose={() => setAddOn(null)}
          onDone={() => { const c = addOn; setTriedCodes((s) => (s.includes(c) ? s : [...s, c])); void load(); }}
          next={(() => {
            // ลงทีละร้าน: ร้านถัดไปที่ยังไม่ลง (ไม่นับร้านที่เพิ่งทำรอบนี้)
            if (addOn === "__all") return undefined;
            const nx = shown.find((p) => allCodes.includes(p.code) && p.code !== addOn && !triedCodes.includes(p.code));
            if (!nx) return undefined;
            // ข้อมูลร้านเก่าเกิน 2 ชม. = เช็กกับร้านก่อนเหมือนปุ่ม "เช็กก่อนลง" (กันลงซ้ำ) · นับถอยหลังไปเอง = เฉพาะที่เปิดจากงาน
            const nxStale = SHOP_CHECKABLE.has(nx.code) && !!accounts[nx.id]?.is_active && isCatalogStale(freshness[nx.code] ?? null, Date.now());
            return { label: nx.name_th, auto: perShop, onGo: () => {
              if (!nxStale) { setAddOn(nx.code); return; }
              setAddOn(null); toast.info(tr(`กำลังเช็กกับ ${nx.name_th} ก่อนลง…`, `Checking with ${nx.name_th} before listing…`)); void checkShop(nx, true);
            } };
          })()} />
      )}
      {draftPf && parentId && (
        <PlatformDraftEditorModal open parentId={parentId} parentLabel={parentLabel} platform={draftPf} canEdit={canAdd} canEditPrice={canEditPrice}
          onAdd={canAdd && isSellingPlatform(draftPf.code) ? () => { const code = draftPf.code; setDraftFor(null); setAddOn(code); } : undefined}
          onClose={() => { setDraftFor(null); void load(); }} />
      )}
      {manage && parentId && (
        <ProductPlatformManager parentSkuId={parentId} initialPlatformId={manage} onClose={() => { setManage(null); void load(); }} />
      )}
      {/* ดูพรีวิวหน้าร้านใหญ่ — เลื่อนดูรูปทั้งหมด + ราคาแต่ละตัวเลือก (ImageLightbox ของกลาง) */}
      {preview && (
        <ImageLightbox images={preview.pv.images.map((u) => ({ url: u.startsWith("/api/") ? u.replace(/([?&]w=)\d+/, "$11600") : u, label: `${preview.p.name_th}${preview.pv.fromSystem ? t(" · รูปในระบบ", " · system image") : ""}` }))}
          index={previewIdx} onIndex={setPreviewIdx} thumbnails onClose={() => { setPreview(null); setPreviewIdx(0); }}
          footer={() => (
            <div className="max-h-40 w-full max-w-xl overflow-y-auto rounded-lg bg-white/95 p-2 text-left text-xs text-slate-700">
              <PriceLine price={preview.pv.price} sale={preview.pv.sale} />
              {preview.pv.variants.length > 0 ? (
                <table className="mt-1 w-full">
                  <tbody>
                    {preview.pv.variants.map((v, i) => (
                      <tr key={`${v.sku ?? ""}-${i}`} className="border-t border-slate-100">
                        <td className="py-0.5 pr-2">{v.label || v.sku || "—"}</td>
                        <td className="py-0.5 pr-2 text-right whitespace-nowrap">
                          {v.salePrice != null ? <><span className="text-slate-400 line-through">{fmtBaht(v.price)}</span> <span className="font-medium text-rose-600">{fmtBaht(v.salePrice)}</span></> : fmtBaht(v.price)}
                        </td>
                        <td className="py-0.5 text-right text-slate-400 whitespace-nowrap">{v.stock != null ? t(`เหลือ ${v.stock}`, `${v.stock} left`) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-slate-400">{t("ร้านนี้ไม่ได้ส่งราคาแต่ละตัวเลือกมา", "This shop didn't send per-option prices")}</p>}
            </div>
          )} />
      )}
    </div>
  );
}

const fmtBaht = (n: number | null | undefined) => (n == null ? "—" : `฿${n.toLocaleString(tr("th-TH", "en-GB"), { maximumFractionDigits: 2 })}`);

/** ราคาแบบหน้าร้าน: มีราคาลด = ขีดฆ่าราคาเต็ม + ราคาลดตัวแดง */
function PriceLine({ price, sale }: { price: number | null; sale: number | null }) {
  if (price == null && sale == null) return <p className="text-[11px] text-slate-400">{tr("ยังไม่รู้ราคา", "Price unknown")}</p>;
  return (
    <p className="text-sm font-medium text-slate-800">
      {sale != null ? <><span className="text-rose-600">{fmtBaht(sale)}</span> <span className="text-[11px] font-normal text-slate-400 line-through">{fmtBaht(price)}</span></> : fmtBaht(price)}
    </p>
  );
}

/** ปุ่มไอคอนล้วนในแถวปุ่มของการ์ด (ชื่อปุ่มอยู่ใน tooltip) */
function IconBtn({ icon, title, onClick, disabled, spin }: { icon: string; title: string; onClick: () => void; disabled?: boolean; spin?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} aria-label={title}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-violet-700 disabled:opacity-50">
      <span className={spin ? "inline-flex animate-spin" : "inline-flex"}><Icon name={icon} /></span>
    </button>
  );
}
