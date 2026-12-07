"use client";
/**
 * ลิ้นชักสินค้าบนร้าน (หน้าสินค้าบนแพลตฟอร์ม — แท็บจับคู่ + มุมมองหน้าร้าน) · แบบ Seller Center ของ LINE
 *
 * แท็บ: ข้อมูลสินค้า (ชื่อ · แบรนด์ · หมวด LINE · รายละเอียดจัดรูปแบบ) · รูป · ตัวเลือก & ราคา · จับคู่ · ประวัติ
 * แก้แล้วกด "บันทึกขึ้น LINE" → โชว์ก่อน → หลัง ทุกช่องให้ยืนยัน → ส่งขึ้นร้านจริง (ส่งเฉพาะที่เปลี่ยน) → แก้สำเนาในระบบ + ประวัติ
 * เปิด/ปิดขาย = สวิตช์ที่หัว (useLineDisplay — ถามก่อนเสมอ)
 * เฟส 2: รูปสินค้า (ลากเรียง · ตั้งปก · ลบ · เพิ่มจากรูปในระบบ ≤7) · น้ำหนัก/บาร์โค้ด/SKU/รูปต่อตัวเลือก
 * ยังไม่ทำ: เพิ่ม/ลบตัวเลือก · สต๊อก (ระบบซิงค์สต๊อกกลาง)
 *
 * Lazada: แท็บข้อมูล/รูป/ตัวเลือก ดึงสดจาก Lazada → ./lazada-listing-panels (GET /api/lazada/listing-detail)
 *   เฟส 2: แก้ชื่อ/รายละเอียด/จุดเด่น (useLazadaEdit → /api/lazada/listing-edit) + เปิด/ปิดขาย ทั้งสินค้า/ทีละตัวเลือก (useLazadaDisplay → /listing-display)
 *   หัว/แท็บจับคู่/ประวัติ ใช้ร่วมกับ LINE · แผนเปิดให้แก้ขึ้น Lazada ทีละเฟส: docs/lazada-connector.md
 * TikTok Shop: แท็บข้อมูล/รูป/ตัวเลือก ดึงสดจาก TikTok → ./tiktok-listing-panels (GET /api/tiktok-shop/listing-detail)
 *   เฟส A: แก้ชื่อ (useTiktokEdit → /api/tiktok-shop/listing-edit) + เปิด/ปิดขายทั้งสินค้า (useTiktokDisplay → /listing-display) · เฟส B: ราคาต่อตัวเลือก (→ /listing-prices) · ที่เหลือดูอย่างเดียว
 *   แผนเฟส + กติกา TikTok: docs/tiktok-shop-connector.md
 * Shopee (เฉพาะรายการที่ดึงผ่าน API · source = "api" — ไฟล์ export ใช้แท็บทั่วไปเหมือนเดิม): ดึงสด → ./shopee-listing-panels (GET /api/shopee/listing-detail)
 *   เฟส 4A: แก้ชื่อ + รายละเอียด (useShopeeEdit → /api/shopee/listing-edit) + เปิด/ปิดขายทั้งสินค้า (useShopeeDisplay → /listing-display) · เฟส 4B: ราคาตั้งต่อตัวเลือก (→ /listing-prices) · เฟส 4C: รูปสินค้า (ส่งพร้อมชื่อ) · docs/shopee-connector.md
 *
 * ข้อมูล: GET /api/platform-catalog?view=listing (รายละเอียด+ประวัติ) + ?view=variants (ตัวเลือก↔SKU + ราคาที่ระบบจะส่ง)
 * ส่ง: POST /api/line-shopping/listing-edit · กฎกลาง lib/line-listing-edit (planLineEdit — หน้าเว็บกับ API ใช้ตัวเดียวกัน)
 * ของกลางที่ใช้: Drawer · ConfirmDialog · ScrollTabs · MiniTable · MoneyInput · RichTextEditor · ToggleSwitch · ImageLightbox · PlatformCategoryPicker · state-views
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { Drawer, ConfirmDialog } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { MoneyInput } from "@/components/money-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PlatformCategoryPicker, parseCategoryLabel } from "@/components/platform-category-picker";
import { ImageLightbox } from "@/components/image-lightbox";
import { ListingVariantMap } from "./listing-variants";
import { ListingImageGrid, ListingImagePicker, listingImgSrc, useSystemImages } from "./listing-images";
import { useLineDisplay } from "./use-line-display";
import { VariantStructureEditor } from "./variant-structure-editor";
import { DescImagesTest } from "./desc-images-test";
import { LineGiftSection } from "./line-gift-section";
import { ListingLinks } from "./listing-links";
import { LazadaAttrsPanel, LazadaEditFooter, LazadaHeaderStatus, LazadaImagesPanel, LazadaInfoPanel, LazadaOptionsPanel, useLazadaAttrDefs, useLazadaDisplay, useLazadaEdit, useLazadaListing } from "./lazada-listing-panels";
import { TiktokEditFooter, TiktokHeaderStatus, TiktokImagesPanel, TiktokInfoPanel, TiktokOptionsPanel, TiktokSpecsPanel, useTiktokDisplay, useTiktokEdit, useTiktokListing, useTiktokPublish } from "./tiktok-listing-panels";
import { ShopeeEditFooter, ShopeeHeaderStatus, ShopeeImagesPanel, ShopeeInfoPanel, ShopeeOptionsPanel, ShopeeSpecsPanel, useShopeeDisplay, useShopeeEdit, useShopeeListing } from "./shopee-listing-panels";
import { CheckSummaryBar, CheckTabBlock, CheckToggleButton, SysThumbs, useListingCheck, type CheckFill } from "./listing-check";
import { DRIFT_LABEL, plainText } from "@/lib/platform-listing-drift";
import { shopeeImagesMax, shopeeRowsWithSysPrices } from "@/lib/shopee-listing-edit";
import { sysOptionName, sysVariantOfOption } from "@/lib/listing-option-sync";
import type { DriftKey } from "@/lib/platform-listing-drift";
import type { TtsAttrState } from "@/lib/tiktok-attrs";
import { applyBulkPrice, planLineEdit, MAX_LINE_IMAGES, type LineEditState, type LineEditVariant, type ListingDetail, type ListingDetailResponse } from "@/lib/line-listing-edit";
import type { ListingVariantsResponse } from "@/lib/platform-variant-match";
import { copySourceName, isCopySourcePlatform } from "@/lib/listing-copy-source";
import { isRemoveShop } from "@/lib/platform-listing-remove";
import { useListingRemove } from "./listing-remove";
import { ToneChip } from "@/components/tone-chip";

// ตัวช่วยลงสินค้า (ลงร้านอื่นจากรายการนี้) — โหลดเมื่อกดปุ่มเท่านั้น
const AddToPlatformWizard = dynamic(() => import("@/components/platform-listing/add-to-platform-wizard").then((m) => m.AddToPlatformWizard), { ssr: false });
// กล่องข้อความจัดรูปแบบหนัก (tiptap) — โหลดเมื่อเปิดลิ้นชักเท่านั้น
const RichTextEditor = dynamic(() => import("@/components/rich-text").then((m) => m.RichTextEditor), { ssr: false, loading: () => <div className="h-40 rounded-lg bg-slate-50" /> });

type Tab = "info" | "attrs" | "images" | "options" | "match" | "history";
const baht = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}฿`);
const thDateTime = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }); };
const numOrNull = (raw: string) => { const n = Number(raw); return raw.trim() === "" || !Number.isFinite(n) ? null : n; };
/** รูปในฟอร์ม: "r2:<key>" = รูปจากระบบ (ย่อจาก R2) · อื่น ๆ = ลิงก์ของร้าน — ของกลาง ./listing-images */
const imgSrc = listingImgSrc;
// หน้าอัปเดตให้ตรง (ของกลาง) — เรื่องที่เติมฟอร์มในลิ้นชักไม่ได้ เช่น รูปตัวเลือก (โหลดตอนกด)
const MatchSystemDialog = dynamic(() => import("./match-system-dialog").then((m) => m.MatchSystemDialog), { ssr: false });
/** เรื่องที่เทียบในแต่ละแท็บ (ร้านที่ใช้กล่องเทียบบนสุดของแท็บ — TikTok / Lazada / LINE) */
const TAB_CHECK_KEYS: Partial<Record<string, readonly DriftKey[]>> = {
  info: ["title", "description", "desc_images"], images: ["images"], options: ["price", "options", "variant_images"], attrs: ["attrs"],
};
const SHOP_NAME: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };
/** ราคาของระบบ → แถวราคาที่มีรหัส SKU บนร้าน (TikTok / Lazada) */
function withSysPrice<T extends { sellerSku: string | null; price: number | null }>(rows: T[], prices: readonly { code: string; price: number | null }[]): T[] {
  const by = new Map(prices.map((p) => [p.code.trim().toUpperCase(), p.price]));
  return rows.map((r) => { const p = r.sellerSku ? by.get(r.sellerSku.trim().toUpperCase()) : undefined; return p != null ? { ...r, price: Math.round(p) } : r; });
}

export function ListingDrawer({ listingId, onClose, onChanged, canPublish, matchTab }: {
  listingId: string | null;
  onClose: () => void;
  /** ส่งขึ้น LINE / เปิดปิดขาย สำเร็จ → หน้าแม่อัปเดตแถว */
  onChanged?: (id: string, patch: { title?: string; display?: boolean }) => void;
  /** สิทธิ์ส่งขึ้นร้านจริง (products.platforms.publish) — ไม่มี = ดูอย่างเดียว */
  canPublish: boolean;
  /** เนื้อหาแท็บจับคู่จากหน้าแม่ (กล่องจับคู่ / ตัวซ้ำ / ส่งตามข้อมูลในระบบ) */
  matchTab?: ReactNode;
}) {
  const toast = useToast();
  const { can } = useAuth();
  // ลงร้านอื่นจากรายการนี้ (ตัวช่วยลงสินค้า โหมดคัดลอก) — เฉพาะรายการที่จับคู่สินค้าแล้ว
  const [copyOpen, setCopyOpen] = useState(false);
  const [detail, setDetail] = useState<ListingDetail | null>(null);
  const [variants, setVariants] = useState<ListingVariantsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState<LineEditState | null>(null);
  const [tab, setTab] = useState<Tab>("info");
  const [ask, setAsk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lightbox, setLightbox] = useState(-1);
  const [descEdit, setDescEdit] = useState(false);
  // เฟส 2: ป๊อปเลือกรูป (คลังรูปของสินค้าที่จับคู่ — useSystemImages ด้านล่าง ผูกกับสินค้าที่จับคู่ สลับรายการ = โหลดใหม่เอง) · ตัวเลือกราคา / รายละเอียด
  const [picker, setPicker] = useState<null | { mode: "product" } | { mode: "variant"; id: string }>(null);
  const [optMode, setOptMode] = useState<"price" | "detail" | "structure">("price");
  // แก้ราคาหลายตัวเลือกพร้อมกัน (ติ๊กบางตัว = เฉพาะที่ติ๊ก · ไม่ติ๊ก = ทุกตัว) — เติมฟอร์มอย่างเดียว ยังไม่ส่ง
  const [priceSel, setPriceSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ full: string; pay: string; pct: string }>({ full: "", pay: "", pct: "" });
  const [bulkErr, setBulkErr] = useState<string | null>(null);

  // โหลดรายละเอียด + ตัวเลือก↔SKU พร้อมกัน · สลับรายการ = เริ่มใหม่ (ล้างของเดิม + กลับแท็บแรก) · โหลดซ้ำหลังส่ง = คงแท็บไว้
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!listingId) { loadedFor.current = null; return; }
    let alive = true;
    const fresh = loadedFor.current !== listingId;
    loadedFor.current = listingId;
    setError(null);
    if (fresh) { setDetail(null); setVariants(null); setForm(null); setDescEdit(false); setPicker(null); setPriceSel(new Set()); setBulk({ full: "", pay: "", pct: "" }); setBulkErr(null); }
    const q = encodeURIComponent(listingId);
    Promise.all([
      apiFetch(`/api/platform-catalog?view=listing&listing_id=${q}`).then((r) => r.json() as Promise<ListingDetailResponse>),
      apiFetch(`/api/platform-catalog?view=variants&listing_id=${q}`).then((r) => r.json() as Promise<ListingVariantsResponse>).catch(() => null),
    ]).then(([d, v]) => {
      if (!alive) return;
      if (d.error || !d.detail) { setError(d.error ?? "โหลดไม่สำเร็จ"); return; }
      setDetail(d.detail);
      setVariants(v && !v.error ? v : null);
      setForm(d.detail.line ? structuredClone(d.detail.line.edit) : null);
      if (fresh) setTab(d.detail.line || d.detail.platform_code === "lazada" || d.detail.platform_code === "tiktok" || (d.detail.platform_code === "shopee" && d.detail.source === "api") ? "info" : "match");
    }).catch(() => { if (alive) setError("โหลดรายละเอียดไม่สำเร็จ ลองใหม่อีกครั้ง"); });
    return () => { alive = false; };
  }, [listingId, reload]);

  const base = detail?.line?.edit ?? null;
  const plan = useMemo(() => (base && form ? planLineEdit(base, form) : null), [base, form]);
  const dirty = !!plan && plan.changes.length > 0;
  const canEdit = canPublish && !!detail?.line && detail.status !== "removed";
  const rowByKey = useMemo(() => new Map((variants?.rows ?? []).map((r) => [r.key, r])), [variants]);

  // Lazada: ดึงสดจากร้านเมื่อเปิด (ข้อมูลเต็มไม่ได้เก็บในระบบ) · กดดึงตัวนี้ = อัปเดตสำเนาในระบบ → โหลดรายละเอียด/ตัวเลือก↔SKU ใหม่
  const isLazada = detail?.platform_code === "lazada" && detail.id === listingId;
  const laz = useLazadaListing(isLazada ? listingId : null, useCallback(() => setReload((n) => n + 1), []));
  // เฟส 2 (แก้ร้านจริง · ถามก่อนเสมอ): สิทธิ์เดียวกับ LINE (products.platforms.publish) · รายการที่ไม่อยู่บนร้านแล้วแก้ไม่ได้
  const lazCanEdit = canPublish && isLazada && detail?.status !== "removed";
  // เฟส B: รายการช่องข้อมูลเฉพาะของหมวด (โหลดเมื่อเปิดแท็บข้อมูลเฉพาะ)
  const lazDefs = useLazadaAttrDefs(isLazada ? detail?.brand_id ?? null : null, isLazada ? laz.view?.categoryId ?? null : null);
  const lazEdit = useLazadaEdit(laz, lazCanEdit, useCallback((name: string) => { if (listingId) onChanged?.(listingId, { title: name }); setReload((n) => n + 1); }, [listingId, onChanged]), lazDefs.defs);
  const lazDisp = useLazadaDisplay(laz, useCallback(() => { if (listingId) onChanged?.(listingId, {}); setReload((n) => n + 1); }, [listingId, onChanged]));

  // TikTok Shop: ดึงสดเหมือน Lazada · เฟส A แก้ชื่อ + เปิด/ปิดขาย (ถามก่อนเสมอ · สิทธิ์ products.platforms.publish)
  const isTiktok = detail?.platform_code === "tiktok" && detail.id === listingId;
  const tt = useTiktokListing(isTiktok ? listingId : null, useCallback(() => setReload((n) => n + 1), []));
  const ttCanEdit = canPublish && isTiktok && detail?.status !== "removed";
  const ttEdit = useTiktokEdit(tt, ttCanEdit, useCallback((title: string) => { if (listingId) onChanged?.(listingId, { title }); setReload((n) => n + 1); }, [listingId, onChanged]));
  const ttDisp = useTiktokDisplay(tt, useCallback(() => { if (listingId) onChanged?.(listingId, {}); setReload((n) => n + 1); }, [listingId, onChanged]));
  // ฉบับร่าง: ปุ่มเผยแพร่ (ตั้งสต๊อกจริง → ส่งตรวจ)
  const ttPub = useTiktokPublish(tt, ttEdit.meta, useCallback(() => { if (listingId) onChanged?.(listingId, {}); setReload((n) => n + 1); }, [listingId, onChanged]));

  // Shopee: ดึงสดเหมือน TikTok · เฉพาะรายการที่ดึงผ่าน API (ไฟล์ export = แท็บทั่วไป) · เฟส 4A แก้ชื่อ/รายละเอียด + เปิด/ปิดขาย (ถามก่อนเสมอ · สิทธิ์ products.platforms.publish)
  const isShopee = detail?.platform_code === "shopee" && detail.source === "api" && detail.id === listingId;
  const sp = useShopeeListing(isShopee ? listingId : null, useCallback(() => setReload((n) => n + 1), []));
  const spCanEdit = canPublish && isShopee && detail?.status !== "removed";
  const spEdit = useShopeeEdit(sp, spCanEdit, useCallback((name: string) => { if (listingId) onChanged?.(listingId, { title: name }); setReload((n) => n + 1); }, [listingId, onChanged]));
  const spDisp = useShopeeDisplay(sp, useCallback(() => { if (listingId) onChanged?.(listingId, {}); setReload((n) => n + 1); }, [listingId, onChanged]));
  // ข้อ 4: ปิดการขาย / ลบถาวร / กู้คืน (TikTok) จากลิ้นชัก — เฉพาะ admin (./listing-remove)
  const rm = useListingRemove(useCallback(() => { if (listingId) onChanged?.(listingId, {}); setReload((n) => n + 1); }, [listingId, onChanged]));

  // โหมด "เช็กกับระบบ" (ของกลาง ./listing-check · เจ้าของเลือก 2026-11-23 แบบ A) — เริ่มที่ Shopee · ต้องจับคู่สินค้าในระบบแล้ว
  const chk = useListingCheck(listingId, {
    available: (isShopee || isLazada || isTiktok || !!detail?.line) && !!detail?.matched_parent_sku_id && detail?.status !== "removed",
    canAdopt: can("products.platforms.edit"),
  });
  const [matchOpen, setMatchOpen] = useState(false);
  // บันทึกขึ้นร้านเสร็จ → เทียบใหม่ (ป้ายจะได้ตรงกับของบนร้านล่าสุด)
  const spWasSaving = useRef(false);
  useEffect(() => {
    if (spWasSaving.current && !spEdit.saving && chk.on) chk.reload();
    spWasSaving.current = spEdit.saving;
  }, [spEdit.saving, chk]);
  // ยกเลิกที่แก้ = ล้างป้าย "ใช้ตามระบบแล้ว" ด้วย (ทุกร้าน)
  const anyDirty = spEdit.dirty || ttEdit.dirty || lazEdit.dirty;
  useEffect(() => { if (!anyDirty) chk.clearFilled(); }, [anyDirty]); // eslint-disable-line react-hooks/exhaustive-deps
  const ttWasSaving = useRef(false), lazWasSaving = useRef(false);
  useEffect(() => { if (ttWasSaving.current && !ttEdit.saving && chk.on) chk.reload(); ttWasSaving.current = ttEdit.saving; }, [ttEdit.saving, chk]);
  useEffect(() => { if (lazWasSaving.current && !lazEdit.saving && chk.on) chk.reload(); lazWasSaving.current = lazEdit.saving; }, [lazEdit.saving, chk]);

  const disp = useLineDisplay((results) => {
    const r = results.find((x) => x.listing_id === listingId);
    if (r?.ok && listingId) { onChanged?.(listingId, { display: !!r.display }); setReload((n) => n + 1); }
  });

  const setField = <K extends keyof LineEditState>(k: K, v: LineEditState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setVariant = (id: string, patch: Partial<LineEditVariant>) => setForm((f) => (f ? { ...f, variants: f.variants.map((v) => (v.id === id ? { ...v, ...patch } : v)) } : f));
  const applyErpPrice = (ids?: string[]) => setForm((f) => (f ? {
    ...f, variants: f.variants.map((v) => {
      if (ids && !ids.includes(v.id)) return v;
      const r = rowByKey.get(v.id);
      return r && r.erp_pay != null && r.erp_price != null ? { ...v, price: r.erp_price, pay: r.erp_pay } : v;
    }),
  } : f));
  const resetForm = () => { if (base) setForm(structuredClone(base)); setDescEdit(false); };
  const applyBulk = () => {
    if (!form) return;
    const r = applyBulkPrice(form.variants, priceSel, { full: numOrNull(bulk.full), pay: numOrNull(bulk.pay), discountPct: numOrNull(bulk.pct) });
    setBulkErr(r.error);
    if (!r.error) {
      setForm((f) => (f ? { ...f, variants: r.variants } : f));
      if (r.changed === 0) setBulkErr("ราคาเท่าเดิมทุกตัว — ไม่มีอะไรเปลี่ยน");
    }
  };
  // รูปสินค้า: ของกลาง ./listing-images (ลากเรียง · ตั้งปก · ลบ · เพิ่มจากคลังรูปในระบบ) — ใช้ร่วมกับ Lazada
  const setImages = (fn: (imgs: string[]) => string[]) => setForm((f) => (f ? { ...f, images: fn(f.images) } : f));
  const matchedParent = detail?.matched_parent_sku_id ?? null;
  const sys = useSystemImages(matchedParent);
  const sysImages = sys.images;
  const openPicker = (p: { mode: "product" } | { mode: "variant"; id: string }) => { setPicker(p); sys.load(); };
  // ดึงข้อมูลสินค้าตัวนี้ตัวเดียวจาก LINE (POST /api/line-shopping/listing-refresh)
  const [refreshing, setRefreshing] = useState(false);
  const refreshOne = async () => {
    if (!listingId) return;
    setRefreshing(true);
    try {
      const r = await apiFetch("/api/line-shopping/listing-refresh", { method: "POST", body: JSON.stringify({ listing_id: listingId }) });
      const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` })) as { ok?: boolean; error: string | null };
      if (j.ok) { toast.success("ดึงข้อมูลจาก LINE แล้ว"); setReload((n) => n + 1); }
      else toast.error(j.error || "ดึงไม่สำเร็จ");
    } catch (e) { toast.error((e as Error).message); }
    finally { setRefreshing(false); }
  };

  const save = useCallback(async () => {
    if (!listingId || !form) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/line-shopping/listing-edit", { method: "POST", body: JSON.stringify({ listing_id: listingId, edit: form }) });
      const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
      if (j.ok) {
        toast.success("ส่งขึ้น LINE แล้ว — บันทึกประวัติแล้ว");
        onChanged?.(listingId, { title: form.name });
        setAsk(false); setDescEdit(false); setReload((n) => n + 1);
      } else {
        toast.error(`ส่งขึ้น LINE ไม่สำเร็จ: ${j.error ?? `HTTP ${r.status}`}`);
        if (j.details === "ok" || j.prices === "ok") { onChanged?.(listingId, { title: form.name }); setAsk(false); setReload((n) => n + 1); }
      }
    } catch (e) { toast.error(`ส่งขึ้น LINE ไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setSaving(false); }
  }, [listingId, form, onChanged, toast]);

  const line = detail?.line ?? null;
  const lazView = isLazada ? laz.view : null;
  const ttView = isTiktok ? tt.view : null;
  // ── โหมดเช็กกับระบบ: "ใช้ตามระบบ" ต่อเรื่อง ต่อร้าน (เติมฟอร์มในลิ้นชัก · ยังไม่ส่ง) — เรื่องที่ไม่มีตัวเติม = ไปหน้าอัปเดตให้ตรง ──
  const sysV = chk.sys;
  const fill: CheckFill = !sysV ? {} : isShopee && sp.view && spEdit.canEdit ? {
    ...(sysV.title ? { title: () => spEdit.setName(sysV.title!) } : {}),
    description: () => spEdit.setDescription(sysV.description),
    ...(sysV.descImageRefs.length ? { desc_images: () => spEdit.setDescImages(sysV.descImageRefs.slice(0, 12)) } : {}),
    ...(sysV.imageRefs.length ? { images: () => spEdit.setImages(sysV.imageRefs.slice(0, shopeeImagesMax(sp.view!))) } : {}),
    ...(sysV.attrs ? { attrs: () => spEdit.setAttrs({ ...(spEdit.attrs ?? sp.view!.attrs), ...(sysV.attrs as TtsAttrState) }) } : {}),
    ...(spEdit.prices ? { price: () => spEdit.setPrices(shopeeRowsWithSysPrices(sp.view!, spEdit.prices!, sysV.prices)) } : {}),
    // ชื่อ/รูปตัวเลือกตามระบบ (2026-11-24) — จับตัวเลือกบนร้าน ↔ สีในระบบด้วยรหัส
    ...(sp.view.optionTiers.length && sysV.variants?.length ? {
      options: () => sp.view!.optionTiers[0].options.forEach((o, i) => { const n = sysOptionName(sysVariantOfOption(sp.view!.models, i, sysV.variants)); if (n && n !== o.name) spEdit.setOptName(i, n); }),
      variant_images: () => sp.view!.optionTiers[0].options.forEach((_, i) => { const s = sysVariantOfOption(sp.view!.models, i, sysV.variants); if (s?.image) spEdit.setOptImage(i, s.image); }),
    } : {}),
  } : isTiktok && ttView && ttEdit.canEdit ? {
    ...(sysV.title ? { title: () => ttEdit.setTitle(sysV.title!) } : {}),
    description: () => { ttEdit.setDescEdit(true); ttEdit.setDescription(sysV.description); },
    ...(sysV.imageRefs.length ? { images: () => ttEdit.setImages(sysV.imageRefs) } : {}),
    ...(ttEdit.prices ? { price: () => ttEdit.setPrices(withSysPrice(ttEdit.prices!, sysV.prices)) } : {}),
  } : isLazada && laz.view && lazEdit.canEdit ? {
    ...(sysV.title ? { title: () => lazEdit.setField("name", sysV.title!) } : {}),
    description: () => { lazEdit.setDescEdit(true); lazEdit.setField("description", sysV.description); },
    ...(sysV.imageRefs.length ? { images: () => lazEdit.setImages(sysV.imageRefs) } : {}),
    ...(lazEdit.prices ? { price: () => lazEdit.setPrices(withSysPrice(lazEdit.prices!, sysV.prices)) } : {}),
  } : detail?.line && form && canEdit ? {
    ...(sysV.title ? { title: () => setField("name", sysV.title!) } : {}),
    description: () => setField("description", sysV.description),
    ...(sysV.imageRefs.length ? { images: () => setImages(() => sysV.imageRefs) } : {}),
  } : {};
  const fillKeys = Object.keys(fill) as DriftKey[];
  /** ข้อ 2: เติมค่าระบบลงทุกช่องที่ไม่ตรง (ยังไม่ส่ง) */
  const useAllSys = () => {
    const done = fillKeys.filter((k) => { const it = chk.item(k); return !!it && it.state === "diff" && it.sendable && !chk.filled.has(k); });
    done.forEach((k) => fill[k]!());
    chk.markFilled(done);
    if (done.length) toast.info(`เติมค่าระบบแล้ว ${done.length} เรื่อง — ตรวจแล้วกดบันทึกขึ้นร้าน (ยังไม่ส่ง · กดยกเลิกที่แก้เพื่อย้อน)`);
  };
  // เรื่องที่ไม่ตรง + ส่งได้ แต่เติมในลิ้นชักไม่ได้ (เช่น รูปตัวเลือก · รูปในรายละเอียดของ TikTok/Lazada/LINE) → หน้าอัปเดตให้ตรง
  const dialogKeys = (chk.check?.items ?? []).filter((i) => i.state === "diff" && i.sendable && !fill[i.key]).map((i) => i.key);
  const sysOf: Partial<Record<DriftKey, ReactNode>> = !sysV ? {} : {
    title: sysV.title ? <div className="text-slate-800">{sysV.title}</div> : null,
    description: <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded border border-violet-100 bg-white px-2 py-1.5 text-slate-700">{plainText(sysV.description, { keepBlank: true }) || "—"}</div>,
    images: sysV.imageRefs.length ? <SysThumbs refs={sysV.imageRefs} /> : null,
    desc_images: sysV.descImageRefs.length ? <SysThumbs refs={sysV.descImageRefs} /> : null,
  };
  const spView = isShopee ? sp.view : null;
  const imgCount = line ? line.images.length : lazView ? lazView.images.length : ttView ? (ttEdit.images ?? ttView.images).length : spView ? (spEdit.images ?? spView.images).length : null;
  const optCount = form ? form.variants.length : lazView ? lazView.skus.length : ttView ? ttView.skus.length : spView ? (spView.hasModel ? spView.models.length : 1) : null;
  const tabs: { key: Tab; label: string }[] = [
    { key: "info", label: "ข้อมูลสินค้า" },
    // ข้อมูลจำเพาะ (เจ้าของ 2026-11-23 "มีข้อมูลจำเพาะด้วยสิ Shopee, Tiktok") — Lazada · Shopee
    ...(isLazada || isShopee || isTiktok ? [{ key: "attrs" as Tab, label: "ข้อมูลจำเพาะ" }] : []),
    { key: "images", label: `รูป${imgCount != null ? ` (${imgCount})` : ""}` },
    { key: "options", label: `ตัวเลือก & ราคา${optCount != null ? ` (${optCount})` : ""}` },
    { key: "match", label: "จับคู่" },
    { key: "history", label: `ประวัติ${detail ? ` (${detail.history.length})` : ""}` },
  ];

  // ---------- ตัวเลือก & ราคา ----------
  const optCols: MiniColumn<LineEditVariant>[] = [
    {
      key: "opt", header: "ตัวเลือก", width: "1.6fr",
      cell: (v) => { const r = rowByKey.get(v.id); return (
        <div className="min-w-0">
          <div className="truncate" title={v.label}>{v.label}</div>
          <div className="truncate font-mono text-[11px] text-slate-400">{v.sku ?? "ไม่มีรหัส"}{r?.erp_code && r.erp_code !== v.sku ? ` → ${r.erp_code}` : ""}{r && (r.kind === "none" || r.kind === "nosku") ? " · ไม่เจอ SKU" : ""}</div>
        </div>
      ); },
    },
    {
      key: "erp", header: "ระบบจะส่ง", width: "6.5rem", align: "right",
      cell: (v) => { const r = rowByKey.get(v.id); if (!r || r.erp_pay == null) return <span className="text-slate-300">—</span>;
        const diff = v.pay != null && Math.abs(v.pay - r.erp_pay) >= 1;
        return (
          <span className={`leading-tight ${diff ? "text-rose-600" : "text-slate-500"}`} title={diff ? "ราคาที่ลูกค้าจ่ายไม่ตรงกับในระบบ" : "ตรงกับในระบบ"}>
            <span className="block">{baht(r.erp_pay)}</span>
            {r.erp_price != null && r.erp_price !== r.erp_pay && <span className="block text-[11px] text-slate-400 line-through">{baht(r.erp_price)}</span>}
            {canEdit && diff && <button type="button" onClick={() => applyErpPrice([v.id])} className="text-[11px] text-violet-700 hover:underline">ใช้ราคานี้</button>}
          </span>
        ); },
    },
    {
      key: "price", header: "ราคาเต็ม", width: "6.5rem", align: "right",
      cell: (v) => canEdit
        ? <MoneyInput value={v.price} onChange={(raw) => setVariant(v.id, { price: numOrNull(raw) })} className="h-8 w-full rounded-md border border-slate-200 px-2 text-right text-sm" />
        : <span>{baht(v.price)}</span>,
    },
    {
      key: "pay", header: "ลูกค้าจ่าย", width: "6.5rem", align: "right",
      cell: (v) => canEdit
        ? <MoneyInput value={v.pay} onChange={(raw) => setVariant(v.id, { pay: numOrNull(raw) })} className="h-8 w-full rounded-md border border-slate-200 px-2 text-right text-sm" />
        : <span>{baht(v.pay)}</span>,
    },
    {
      key: "disc", header: "ส่วนลด", width: "4.5rem", align: "right",
      cell: (v) => (v.price != null && v.pay != null && v.pay < v.price ? <span className="text-rose-600">-{Math.round((1 - v.pay / v.price) * 100)}%</span> : <span className="text-slate-300">—</span>),
    },
    {
      key: "stock", header: "สต๊อก", width: "4rem", align: "right",
      cell: (v) => { const s = rowByKey.get(v.id)?.stock; return s == null ? <span className="text-slate-300">—</span> : <span className={s === 0 ? "text-rose-600" : ""}>{s.toLocaleString()}</span>; },
    },
  ];
  const priceDiffN = form ? form.variants.filter((v) => { const r = rowByKey.get(v.id); return r?.erp_pay != null && v.pay != null && Math.abs(v.pay - r.erp_pay) >= 1; }).length : 0;

  // ---------- หัวลิ้นชัก ----------
  // 🐛 2026-11-23 เจ้าของ "โชว์รูปด้วยสิ (รูปหาย)" — เดิมลืมรูปของ Shopee
  const cover = line?.images[0] ?? lazView?.images[0] ?? ttView?.images[0] ?? (spView ? (spEdit.images ?? spView.images)[0] : null) ?? null;
  const rmSelling = line ? line.display === true : spView ? spView.status === "NORMAL" : ttView ? (ttView.productStatus ?? ttView.status) === "ACTIVATE" : lazView ? lazView.skus.some((s) => s.status !== "inactive") : null;
  const rmItem = detail && listingId && isRemoveShop(detail.platform_code)
    ? { id: listingId, title: form?.name || lazView?.name || ttView?.title || detail.title || null, externalId: detail.external_product_id, code: detail.matched_code ?? null, shop: detail.platform_code, selling: rmSelling }
    : null;
  const header = detail && (
    <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
      {cover
        ? <button type="button" onClick={() => setLightbox(0)} className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-50"><img src={imgSrc(cover, 200)} alt="" className="h-full w-full object-cover" /></button>
        : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-300"><Icon name="image" /></div>}
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-sm font-medium text-slate-800" title={detail.title ?? ""}>{form?.name || lazView?.name || ttView?.title || detail.title || "—"}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
          <span className="font-mono">#{detail.external_product_id ?? "—"}</span>
          {detail.matched_code ? <span className="font-mono text-emerald-700">จับคู่ {detail.matched_code}</span> : <span className="text-amber-700">ยังไม่จับคู่</span>}
          {detail.status === "removed" && <span className="rounded bg-slate-100 px-1.5 text-slate-500">ไม่อยู่บนร้านแล้ว</span>}
          {/* ข้อ 5 (2026-12-07): ลงขายด้วยยอดจากสต๊อกรวม — วันย้ายระบบจะซิงก์สต๊อกตัวนี้อัตโนมัติ (ตอนนี้ยังปิด) */}
          {detail.erp_stock && detail.status !== "removed" && (
            <ToneChip tone="info" size="xs" title={`ลงขายด้วยยอดจากสต๊อกรวม${detail.erp_stock.at ? ` เมื่อ ${new Date(detail.erp_stock.at).toLocaleDateString("th-TH")}` : ""} · ยอดตอนลง: ${Object.entries(detail.erp_stock.initial).map(([k, v]) => `${k} ${v}`).join(", ") || "—"} · ซิงก์อัตโนมัติยังปิดจนกว่าจะย้ายระบบ`}>สต๊อกดูแลโดยระบบ</ToneChip>
          )}
        </div>
        {/* ดูหน้าร้าน / หลังร้าน — ทุกแพลตฟอร์ม (lib/platform-links) */}
        {detail.status !== "removed" && <ListingLinks platformCode={detail.platform_code} externalProductId={detail.external_product_id} shopRef={detail.shop_ref} className="mt-1.5" />}
        {chk.available && <div className="mt-1.5"><CheckToggleButton chk={chk} /></div>}
        {/* ลงร้านอื่นจากรายการนี้ — ใช้ข้อมูลรายการนี้เป็นต้นแบบ (เฟส 1: ไป LINE) */}
        {detail.status !== "removed" && detail.matched_parent_sku_id && isCopySourcePlatform(detail.platform_code) && can("products.platforms.edit") && (
          <button type="button" onClick={() => setCopyOpen(true)} title="ใช้ชื่อ รายละเอียด รูป จากรายการนี้ ลงสินค้าเดียวกันบนร้านอื่น"
            className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 text-xs text-violet-800 hover:bg-violet-100"><Icon name="documents" />ลงร้านอื่นจากรายการนี้</button>
        )}
        {rm.canRemove && rmItem && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {detail.status !== "removed" && rmSelling !== false && !(line && line.display != null) && (
              <button type="button" disabled={rm.busy} onClick={() => rm.request("unlist", [rmItem])} title="ขั้นที่ 1 — ลูกค้าไม่เห็น · ย้อนกลับได้ (เฉพาะ admin)"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="hide" />ปิดการขาย</button>
            )}
            {detail.status !== "removed" && (
              <button type="button" disabled={rm.busy} onClick={() => rm.request("delete", [rmItem])} title={rmSelling ? "ปิดการขายก่อน แล้วค่อยลบ (เฉพาะ admin)" : "ลบออกจากร้านจริง ย้อนไม่ได้ (เฉพาะ admin)"}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-200 px-2 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Icon name="delete" />ลบถาวร</button>
            )}
            {detail.status === "removed" && detail.platform_code === "tiktok" && (
              <button type="button" disabled={rm.busy} onClick={() => rm.request("recover", [rmItem])} title="กู้สินค้าที่ลบบน TikTok กลับมา (เป็นปิดขาย)"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 px-2 text-xs text-violet-800 hover:bg-violet-50 disabled:opacity-50"><Icon name="history" />กู้คืน (TikTok)</button>
            )}
          </div>
        )}
      </div>
      {line && line.display != null && detail.status !== "removed" && (
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <ToggleSwitch on={line.display} disabled={!canPublish || disp.busy} label={<span className="text-xs text-slate-600">{line.display ? "เปิดขาย" : "ปิดขาย"}</span>}
            title={canPublish ? "เปิด/ปิดขายบน LINE (ถามก่อน)" : "ไม่มีสิทธิ์ส่งขึ้นร้าน"}
            onChange={(v) => listingId && disp.request([listingId], v ? "onsale" : "hide", [form?.name || detail.title || ""])} />
        </div>
      )}
      {isLazada && detail.status !== "removed" && <LazadaHeaderStatus state={laz} disp={lazCanEdit ? lazDisp : null} dirty={lazEdit.dirty} />}
      {isTiktok && detail.status !== "removed" && <TiktokHeaderStatus state={tt} disp={ttCanEdit ? ttDisp : null} pub={ttCanEdit ? ttPub : null} dirty={ttEdit.dirty} />}
      {isShopee && detail.status !== "removed" && <ShopeeHeaderStatus state={sp} disp={spCanEdit ? spDisp : null} dirty={spEdit.dirty} />}
    </div>
  );

  // ---------- เนื้อหาแท็บ ----------
  // ยังไม่มีข้อมูลจาก LINE (เช่น ลงจากระบบแล้วแต่ยังไม่ดึง) → ปุ่มดึง "ตัวนี้ตัวเดียว" ไม่ต้องดึงทั้งร้าน
  const canRefreshOne = detail?.platform_code === "line_shopping" && !!detail.external_product_id && detail.status !== "removed";
  const noLine = (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
      <span className="min-w-[12rem] flex-1">
        {detail?.platform_code && detail.platform_code !== "line_shopping"
          ? "แก้จากหน้านี้ได้เฉพาะสินค้าบน LINE ตอนนี้ — ร้านนี้ดูข้อมูลได้ที่แท็บจับคู่"
          : canRefreshOne ? "ยังไม่มีข้อมูลสินค้านี้จาก LINE ในระบบ — กดดึงตัวนี้ได้เลย" : "ยังไม่มีข้อมูลสินค้านี้จาก LINE — กด “ดึงสินค้าจาก LINE” ด้านบนหนึ่งครั้ง แล้วเปิดใหม่"}
      </span>
      {canRefreshOne && (
        <button type="button" disabled={refreshing} onClick={() => void refreshOne()} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50">
          <Icon name="refresh" />{refreshing ? "กำลังดึง..." : `ดึงตัวนี้จาก LINE (#${detail?.external_product_id})`}
        </button>
      )}
    </div>
  );
  const infoTab = !form || !line ? noLine : (
    <div className="space-y-3 text-sm">
      <label className="block">
        <span className="mb-1 block text-xs text-slate-500">ชื่อสินค้าบน LINE</span>
        <input value={form.name} disabled={!canEdit} onChange={(e) => setField("name", e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-50" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">แบรนด์</span>
          <input value={form.brand} disabled={!canEdit} onChange={(e) => setField("brand", e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-50" />
        </label>
        <div>
          <span className="mb-1 block text-xs text-slate-500">หมวดบน LINE</span>
          <div className="mb-1 truncate rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700" title={form.categoryName ?? ""}>
            {form.categoryId ? <><span className="font-mono text-slate-400">{form.categoryId}</span> {form.categoryName ?? ""}</> : <span className="text-amber-700">ยังไม่มีหมวด</span>}
          </div>
          {canEdit && detail && <PlatformCategoryPicker platformId={detail.platform_id} placeholder="เปลี่ยนหมวด — พิมพ์ค้น เช่น กระเป๋า"
            onPick={(label) => { const c = parseCategoryLabel(label); if (c.id) setForm((f) => (f ? { ...f, categoryId: c.id, categoryName: c.name } : f)); }} />}
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs text-slate-500">รายละเอียดสินค้า</span>
          {canEdit && !descEdit && <button type="button" onClick={() => setDescEdit(true)} className="inline-flex items-center gap-1 text-xs text-violet-700 hover:underline"><Icon name="edit" />แก้รายละเอียด</button>}
        </div>
        {descEdit
          ? <RichTextEditor value={form.description} onChange={(html) => setField("description", html)} minHeight={220} />
          : <div className="tiptap-content max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm [&_img]:max-w-full [&_img]:rounded"
              dangerouslySetInnerHTML={{ __html: form.description || "<p class=\"text-slate-400\">(ไม่มีรายละเอียด)</p>" }} />}
      </div>
      {/* ใส่รูปจากระบบลงในรายละเอียด (เฉพาะสินค้าปิดขาย) */}
      {line.gift && <LineGiftSection current={line.gift} />}
      {canEdit && listingId && (
        <DescImagesTest listingId={listingId} matchedParent={matchedParent} display={line.display}
          blocked={dirty ? "มีการแก้ที่ยังไม่ได้ส่งขึ้น LINE — ส่งหรือยกเลิกก่อน" : null}
          onDone={() => setReload((n) => n + 1)} />
      )}
    </div>
  );
  const imagesTab = !form || !line ? noLine : (
    <ListingImageGrid images={form.images} onChange={(next) => setImages(() => next)} canEdit={canEdit} max={MAX_LINE_IMAGES} platformName="LINE"
      onOpen={setLightbox} onAdd={() => openPicker({ mode: "product" })} canAdd={!!matchedParent} />
  );
  const detailCols: MiniColumn<LineEditVariant>[] = [
    { key: "opt", header: "ตัวเลือก", width: "1.5fr", cell: (v) => <div className="min-w-0"><div className="truncate" title={v.label}>{v.label}</div><div className="truncate font-mono text-[11px] text-slate-400">{v.sku ?? "ไม่มีรหัส"}</div></div> },
    {
      key: "img", header: "รูป", width: "5.5rem",
      cell: (v) => (
        <div className="flex items-center gap-1.5">
          {v.imageUrl ? <img src={imgSrc(v.imageUrl, 120)} alt="" className="h-9 w-9 rounded object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded bg-slate-50 text-slate-300"><Icon name="image" /></span>}
          {canEdit && <button type="button" onClick={() => openPicker({ mode: "variant", id: v.id })} className="text-[11px] text-violet-700 hover:underline">เปลี่ยน</button>}
        </div>
      ),
    },
    {
      key: "w", header: "น้ำหนัก (กก.)", width: "6rem", align: "right",
      cell: (v) => canEdit
        ? <input type="number" step="0.01" min="0.01" max="999.99" value={v.weight ?? ""} onChange={(e) => setVariant(v.id, { weight: numOrNull(e.target.value) })} className="h-8 w-full rounded-md border border-slate-200 px-2 text-right text-sm" />
        : <span>{v.weight ?? "—"}</span>,
    },
    {
      key: "bc", header: "บาร์โค้ด", width: "1fr",
      cell: (v) => canEdit
        ? <input value={v.barcode ?? ""} onChange={(e) => setVariant(v.id, { barcode: e.target.value })} className="h-8 w-full rounded-md border border-slate-200 px-2 font-mono text-xs" />
        : <span className="font-mono text-xs">{v.barcode || "—"}</span>,
    },
    {
      key: "sku", header: "SKU บนร้าน", width: "1fr",
      cell: (v) => canEdit
        ? <input value={v.sku ?? ""} onChange={(e) => setVariant(v.id, { sku: e.target.value })} title="ระบบจับตัวเลือกกับ SKU ในระบบด้วยรหัสนี้ — เปลี่ยนแล้วตรวจให้ตรง" className="h-8 w-full rounded-md border border-slate-200 px-2 font-mono text-xs" />
        : <span className="font-mono text-xs">{v.sku || "—"}</span>,
    },
  ];
  const optionsTab = !form || !line ? noLine : (
    <div className="space-y-2">
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm">
        {([["price", "ราคา"], ["detail", "น้ำหนัก · บาร์โค้ด · รูป · SKU"], ["structure", "ชื่อ · เพิ่ม/ลบตัวเลือก"]] as const).map(([k, label], i) => (
          <button key={k} type="button" onClick={() => setOptMode(k)} aria-pressed={optMode === k}
            className={`h-8 px-3 ${i ? "border-l border-slate-200" : ""} ${optMode === k ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>
      {optMode === "price" && canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/50 px-2.5 py-2 text-xs text-violet-900">
          <span className="font-medium">แก้{priceSel.size ? `ตัวที่ติ๊ก (${priceSel.size})` : `ทุกตัวเลือก (${form.variants.length})`}พร้อมกัน:</span>
          <label className="inline-flex items-center gap-1">ราคาเต็ม<MoneyInput value={bulk.full} onChange={(raw) => { setBulk((b) => ({ ...b, full: raw })); setBulkErr(null); }} placeholder="ไม่เปลี่ยน" className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2 text-right" /></label>
          <label className="inline-flex items-center gap-1">ลูกค้าจ่าย<MoneyInput value={bulk.pay} onChange={(raw) => { setBulk((b) => ({ ...b, pay: raw })); setBulkErr(null); }} placeholder="ไม่เปลี่ยน" className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2 text-right" /></label>
          <label className="inline-flex items-center gap-1">หรือ ลด<input type="number" min="0" max="99" value={bulk.pct} onChange={(e) => { setBulk((b) => ({ ...b, pct: e.target.value })); setBulkErr(null); }} className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-right" />%</label>
          <button type="button" onClick={applyBulk} className="h-8 rounded-md bg-violet-600 px-2.5 text-white hover:bg-violet-700">ใช้กับ{priceSel.size ? `ที่ติ๊ก ${priceSel.size} ตัว` : "ทุกตัว"}</button>
          {bulkErr && <span className="w-full text-rose-600">{bulkErr}</span>}
          <span className="w-full text-[11px] text-violet-700/80">ช่องที่ว่าง = ไม่เปลี่ยน · ลด % คิดจากราคาเต็ม · กดแล้วยังไม่ส่ง — ต้องกด “บันทึกขึ้น LINE” (โชว์ก่อน → หลัง ให้ตรวจ)</span>
        </div>
      )}
      {optMode === "price"
        ? <MiniTable rows={form.variants} columns={optCols} rowKey={(v) => v.id} dense hideToolbar emptyText="ไม่มีตัวเลือก" resizable storageKey="listing-drawer-options"
            selectable={canEdit} selected={priceSel} onSelectedChange={setPriceSel} />
        : optMode === "detail"
          ? <MiniTable rows={form.variants} columns={detailCols} rowKey={(v) => v.id} dense hideToolbar emptyText="ไม่มีตัวเลือก" resizable storageKey="listing-drawer-options-detail" />
          : listingId && <VariantStructureEditor listingId={listingId} structure={line.structure} display={line.display} canEdit={canEdit}
              blockedReason={dirty ? "มีที่แก้ค้างยังไม่ได้บันทึก — กด “บันทึกขึ้น LINE” หรือ “ยกเลิกที่แก้” ก่อน แล้วค่อยเพิ่ม/ลบตัวเลือก" : null}
              defaults={{ price: form.variants[0]?.price ?? null, weight: form.variants[0]?.weight ?? null }} matchedParent={matchedParent}
              onDone={() => { setReload((n) => n + 1); if (listingId) onChanged?.(listingId, {}); }} />}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {priceDiffN > 0 && <span className="text-rose-600">ลูกค้าจ่ายไม่ตรงในระบบ {priceDiffN.toLocaleString()} ตัวเลือก</span>}
        {canEdit && priceDiffN > 0 && <button type="button" onClick={() => applyErpPrice()} className="rounded-md border border-violet-200 px-2 py-1 text-violet-700 hover:bg-violet-50">ใช้ราคาในระบบทั้งหมด</button>}
        <span className="ml-auto text-slate-400">สต๊อกดูอย่างเดียว (แก้ผ่านระบบซิงค์สต๊อก)</span>
      </div>
    </div>
  );
  const matchTabBody = (
    <div className="space-y-3">
      {matchTab}
      {detail && (detail.platform_code === "line_shopping" || detail.platform_code === "lazada") && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
          <div className="text-xs font-semibold text-slate-600">ตัวเลือกบนร้าน ↔ SKU ในระบบ</div>
          {listingId && <ListingVariantMap listingId={listingId} data={variants ?? undefined} />}
        </div>
      )}
    </div>
  );
  const historyTab = !detail ? null : detail.history.length === 0 ? <p className="text-xs text-slate-500">ยังไม่มีประวัติ</p> : (
    <ul className="divide-y divide-slate-100 text-xs">
      {detail.history.map((h, i) => (
        <li key={i} className="flex gap-3 py-1.5">
          <span className="w-28 shrink-0 text-slate-400">{thDateTime(h.at)}</span>
          <span className="w-32 shrink-0 truncate text-slate-500" title={h.actor ?? ""}>{h.actor ?? "ระบบ"}</span>
          <span className="min-w-0 flex-1 text-slate-700">{h.text}</span>
        </li>
      ))}
    </ul>
  );

  const footer = canEdit && plan ? (
    <div className="flex w-full flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1 text-xs text-slate-500">
        {plan.errors.length ? <span className="text-rose-600">{plan.errors[0]}</span>
          : dirty ? `แก้แล้ว ${plan.changes.length.toLocaleString()} ช่อง — ยังไม่ได้ส่งขึ้น LINE` : "ยังไม่ได้แก้อะไร"}
      </span>
      {dirty && <button type="button" onClick={resetForm} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ยกเลิกที่แก้</button>}
      <button type="button" disabled={!dirty || plan.errors.length > 0 || saving} onClick={() => setAsk(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm text-white hover:bg-emerald-700 disabled:opacity-40"><Icon name="upload" />บันทึกขึ้น LINE</button>
    </div>
  ) : detail?.line && !canPublish ? <span className="text-xs text-slate-400">ดูอย่างเดียว — ไม่มีสิทธิ์ส่งขึ้นร้าน</span>
    : isLazada ? (detail?.status === "removed" ? <span className="text-xs text-slate-400">ไม่อยู่บนร้าน Lazada แล้ว — แก้ไม่ได้</span> : <LazadaEditFooter edit={lazEdit} state={laz} />)
    : isTiktok ? (detail?.status === "removed" ? <span className="text-xs text-slate-400">ไม่อยู่บนร้าน TikTok แล้ว — แก้ไม่ได้</span> : <TiktokEditFooter edit={ttEdit} state={tt} />)
    : isShopee ? (detail?.status === "removed" ? <span className="text-xs text-slate-400">ไม่อยู่บนร้าน Shopee แล้ว — แก้ไม่ได้</span> : <ShopeeEditFooter edit={spEdit} state={sp} />) : undefined;

  return (
    <>
      <Drawer open={!!listingId} onClose={onClose} title="สินค้าบนร้าน" size="xl" storageKey="platform-listing-drawer" hasUnsavedChanges={dirty || (isLazada && lazEdit.dirty) || (isTiktok && ttEdit.dirty) || (isShopee && spEdit.dirty)} footer={footer}>
        {error ? <ErrorState title={error} onRetry={() => setReload((n) => n + 1)} />
          : !detail ? <LoadingState label="กำลังโหลดสินค้าจากร้าน…" />
          : (
            <div className="space-y-3">
              {header}
              {/* โหมดเช็กกับระบบ: สรุป + ใช้ตามระบบทั้งหมด (ข้อ 2) · เรื่องที่เติมฟอร์มไม่ได้ (รูปตัวเลือก) → หน้าอัปเดตให้ตรง */}
              <CheckSummaryBar chk={chk} fillable={fillKeys} onUseAll={fillKeys.length ? useAllSys : undefined}
                extra={dialogKeys.length && canPublish
                  ? <button type="button" onClick={() => setMatchOpen(true)} title="เรื่องที่เติมในลิ้นชักไม่ได้ ส่งจากหน้าอัปเดตให้ตรง (ติ๊กเลือก → ยืนยัน)"
                      className="h-7 rounded-md border border-violet-300 bg-white px-2 text-violet-800 hover:bg-violet-50">{dialogKeys.map((k) => DRIFT_LABEL[k]).join(" · ")} → หน้าอัปเดตให้ตรง</button> : null} />
              {!isShopee && <CheckTabBlock chk={chk} keys={TAB_CHECK_KEYS[tab] ?? []} fill={fill} sysOf={sysOf} />}
              <ScrollTabs activeKey={tab} className="border-b border-slate-200">
                {tabs.map((t) => (
                  <button key={t.key} type="button" data-tab-key={t.key} onClick={() => setTab(t.key)} aria-pressed={tab === t.key}
                    className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-violet-500 font-medium text-violet-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{t.label}</button>
                ))}
              </ScrollTabs>
              {tab === "match" ? matchTabBody : tab === "history" ? historyTab
                : tab === "attrs" ? (isLazada ? <LazadaAttrsPanel state={laz} edit={lazEdit} defsState={lazDefs} /> : isShopee ? <ShopeeSpecsPanel state={sp} edit={spEdit} chk={chk} /> : isTiktok ? <TiktokSpecsPanel state={tt} edit={ttEdit} /> : null)
                : isLazada ? (tab === "info" ? <LazadaInfoPanel state={laz} edit={lazEdit} /> : tab === "images" ? <LazadaImagesPanel state={laz} onOpen={setLightbox} edit={lazEdit} matchedParent={matchedParent} matchedCode={detail?.matched_code} />
                  : <LazadaOptionsPanel state={laz} disp={lazCanEdit ? lazDisp : null} edit={lazEdit} matchedParent={matchedParent} matchedCode={detail?.matched_code} />)
                : isTiktok ? (tab === "info" ? <TiktokInfoPanel state={tt} edit={ttEdit} matchedParent={matchedParent} matchedCode={detail?.matched_code} /> : tab === "images" ? <TiktokImagesPanel state={tt} onOpen={setLightbox} edit={ttEdit} matchedParent={matchedParent} matchedCode={detail?.matched_code} /> : <TiktokOptionsPanel state={tt} edit={ttEdit} erpRows={variants?.supported && variants.fetched ? rowByKey : null} matchedParent={matchedParent} matchedCode={detail?.matched_code} />)
                : isShopee ? (tab === "info" ? <ShopeeInfoPanel state={sp} edit={spEdit} matchedParent={matchedParent} matchedCode={detail?.matched_code ?? null} chk={chk} /> : tab === "images" ? <ShopeeImagesPanel state={sp} onOpen={setLightbox} edit={spEdit} matchedParent={matchedParent} matchedCode={detail?.matched_code} chk={chk} /> : <ShopeeOptionsPanel state={sp} edit={spEdit} chk={chk} matchedParent={matchedParent} matchedCode={detail?.matched_code ?? null} />)
                : tab === "info" ? infoTab : tab === "images" ? imagesTab : optionsTab}
            </div>
          )}
      </Drawer>

      <ConfirmDialog open={ask && !!plan} onClose={() => { if (!saving) setAsk(false); }} onConfirm={() => void save()} loading={saving}
        title={`ส่งการแก้ไข ${plan?.changes.length ?? 0} ช่องขึ้นร้าน LINE?`} confirmText="ส่งขึ้น LINE"
        message={plan ? (
          <div className="space-y-2 text-sm">
            <p>ระบบจะแก้สินค้าบนร้าน LINE จริงตามนี้ (ส่งเฉพาะที่เปลี่ยน) · มีประวัติว่าใครแก้อะไร</p>
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
              {plan.changes.map((c, i) => (
                <li key={i}><span className="font-medium text-slate-700">{c.label}:</span> <span className="text-slate-400 line-through">{c.before}</span> → <span className="text-slate-800">{c.after}</span></li>
              ))}
            </ul>
            {plan.warnings.map((w, i) => <p key={i} className="flex items-start gap-1 text-xs text-amber-700"><Icon name="warning" className="mt-0.5 shrink-0" />{w}</p>)}
          </div>
        ) : ""} />

      {disp.dialog}
      {isLazada && lazEdit.dialog}
      {isLazada && lazDisp.dialog}
      {isTiktok && ttEdit.dialog}
      {isTiktok && ttDisp.dialog}
      {isTiktok && ttPub.dialog}
      {isShopee && spEdit.dialog}
      {rm.dialog}
      {matchOpen && listingId && <MatchSystemDialog open listingId={listingId} shopName={SHOP_NAME[detail?.platform_code ?? ""] ?? "ร้าน"} canPublish={canPublish} onClose={() => setMatchOpen(false)}
        onSent={() => { if (isShopee) sp.reload(); if (isTiktok) tt.reload(); if (isLazada) laz.reload(); setReload((n) => n + 1); chk.reload(); }} />}
      {isShopee && spDisp.dialog}
      {line && <ImageLightbox images={(form?.images ?? line.images).map((u) => ({ url: imgSrc(u, 1600) }))} index={lightbox} onClose={() => setLightbox(-1)} onIndex={setLightbox} />}
      {!line && ttView && <ImageLightbox images={(ttEdit.images ?? ttView.images).map((u) => ({ url: imgSrc(u, 1600) }))} index={lightbox} onClose={() => setLightbox(-1)} onIndex={setLightbox} />}
      {!line && lazView && <ImageLightbox images={(lazEdit.form?.images ?? lazView.images).map((u) => ({ url: imgSrc(u, 1600) }))} index={lightbox} onClose={() => setLightbox(-1)} onIndex={setLightbox} />}
      {!line && spView && <ImageLightbox images={(spEdit.images ?? spView.images).map((u) => ({ url: imgSrc(u, 1600) }))} index={lightbox} onClose={() => setLightbox(-1)} onIndex={setLightbox} />}

      {/* เลือกรูป: เพิ่มรูปสินค้าจากคลังรูปในระบบ / เลือกรูปให้ตัวเลือก (รูปสินค้าบนร้าน + คลังรูปในระบบ) */}
      <ListingImagePicker open={!!picker && !!form} onClose={() => setPicker(null)} mode={picker?.mode ?? "product"}
        title={picker?.mode === "variant" ? `เลือกรูปให้ตัวเลือก ${form?.variants.find((v) => v.id === (picker as { id: string }).id)?.label ?? ""}` : "เพิ่มรูปสินค้าจากคลังรูปในระบบ"}
        description={picker?.mode === "product" ? `เลือกได้อีก ${Math.max(0, MAX_LINE_IMAGES - (form?.images.length ?? 0))} รูป (LINE รับไม่เกิน ${MAX_LINE_IMAGES}) · ส่งขึ้นร้านตอนกดบันทึก` : "กดรูปที่ต้องการ · ส่งขึ้นร้านตอนกดบันทึก"}
        shopImages={form?.images} matchedParent={matchedParent} matchedCode={detail?.matched_code} sysImages={sysImages}
        isUsed={(ref) => !!form?.images.includes(ref)} full={(form?.images.length ?? 0) >= MAX_LINE_IMAGES}
        onPick={(ref) => { if (!picker) return; if (picker.mode === "product") setImages((imgs) => [...imgs, ref]); else { setVariant(picker.id, { imageUrl: ref }); setPicker(null); } }} />
      {copyOpen && detail?.matched_parent_sku_id && (
        <AddToPlatformWizard open onClose={() => setCopyOpen(false)} brandId={detail.brand_id}
          parents={[{ id: detail.matched_parent_sku_id, code: detail.matched_code ?? "", name: detail.matched_name ?? detail.title }]}
          sources={{ [detail.matched_parent_sku_id]: { listing_id: detail.id, platform_code: detail.platform_code, platform_name: copySourceName(detail.platform_code) } }}
          initialPlatformCodes={["line_shopping"]} />
      )}
    </>
  );
}

