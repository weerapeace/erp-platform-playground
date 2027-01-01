"use client";

/**
 * มุมมองหน้าร้าน (แบบ Seller Center) ของหน้า "สินค้าบนแพลตฟอร์ม" — /master/platform-catalog?view=shop
 * เจ้าของเลือกแบบ A (แท็บสถานะ + แถวสินค้า) + การ์ดกองงานแบบ D ด้านบน (2026-11-08) · เมนูในแอปจัดการงานเปิดมุมมองนี้
 *
 * ข้อมูล: GET /api/platform-catalog?view=shop (สรุปฝั่ง server ด้วย lib/platform-listing-health) — อ่านอย่างเดียว
 * ของกลางที่ใช้: StatFilterCards (ผ่าน ShopQueues) · ScrollTabs · MiniTable · Pager · BulkActionBar · HoverImage · state-views · Icon
 * สร้างงาน: ป๊อปสร้างงานเดิมของแอปจัดการงาน (CreateTaskModal + presetProducts) — ได้งาน 1 ใบรวมสินค้าที่เลือก
 * ปุ่มท้ายแถว (เจ้าของเลือกแบบ B 2026-11-25): ปุ่มเดียวตามสถานะ (จับคู่ · ปิดขาย · ดูสต๊อก · ปกติไม่มี) + ↗ เปิดบนร้าน + ⋮ เมนู
 *   สร้างงานย้ายไปเมนู ⋮ และแถบติ๊กหลายรายการ · ป้าย "งานค้าง" กดเปิดงานได้
 * ร้านเลือก/แบรนด์/ปุ่มดึงสินค้า อยู่ที่หน้าแม่ (ใช้ร่วมกับมุมมองจับคู่)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { mutateSWR, peekSWR, useSWRLite } from "@/lib/swr-lite";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { MiniTable, LayoutSwitch, useMiniTableLayout, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { ScrollTabs } from "@/components/scroll-tabs";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { useListingRemove, type RemoveItem } from "./listing-remove";
import { isRemoveShop } from "@/lib/platform-listing-remove";
import { HoverImage } from "@/components/hover-image";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { listingLinks } from "@/lib/platform-links";
import { Popover } from "@/components/popover";
import { StatFilterDropdown, type StatFilterCard } from "@/components/stat-filter-cards";
import type { ParentSkuPickerValue } from "@/components/pickers";
import {
  DEFAULT_SHOP_TAB, NOT_LISTED_MISSING_LABEL, SHOP_STATE_LABEL, SHOP_TABS, compareListedOrder, inShopQueue, inShopTab, notListedGroup, notListedTrustworthy, shopStateOf,
  type NotListedGroup,
  type OpenTaskRef, type ShopItem, type ShopParent, type ShopTab, type ShopViewResponse,
} from "@/lib/platform-listing-health";
import { ShopQueues, queueLabel, queueWhy, type QueueKey } from "./shop-queues";
import { ListingCard, SHOP_STATE_CLS } from "./listing-card";
import { useLineDisplay } from "./use-line-display";
import { ToggleSwitch } from "@/components/toggle-switch";
import type { AddWizardParent, CopySourceRef } from "@/components/platform-listing/add-to-platform-wizard";
// ตัวช่วยลงสินค้า (ใหญ่ · รวมจำลองหน้าร้าน LINE / ตารางคัดลอก) — โหลดตอนกดลงสินค้าเท่านั้น (เจ้าของ "ลดไซส์" 2026-11-25)
const AddToPlatformWizard = dynamic(() => import("@/components/platform-listing/add-to-platform-wizard").then((m) => m.AddToPlatformWizard), { ssr: false });
import { copySourceName, isCopySourcePlatform } from "@/lib/listing-copy-source";
import { COPY_MAX_ITEMS } from "@/lib/listing-copy-map";
import { useUserPref } from "@/lib/use-user-pref";
import { useMediaQuery } from "@/lib/use-media-query";
import { GalleryColumnsControl, galleryTemplate, useGalleryColumns } from "@/components/gallery-columns";

/** สถานะที่เลือกไว้ จำต่อคน (เจ้าของ 2026-11-19) · กุญแจ v2 (2026-11-23): ทุกคนเริ่มใหม่ที่ "ขายอยู่" แล้วจำต่อจากนั้น */
const parseShopTab = (v: unknown): ShopTab | null => (SHOP_TABS.some((t) => t.key === v) ? v as ShopTab : null);
/** การเรียง จำต่อคน (เจ้าของเลือก 2026-11-23 ข้อ 2) */
const parseSort = (v: unknown): SortKey | null => (SORTS.some((s) => s.key === v) ? v as SortKey : null);
/** ช่องว่างระหว่างการ์ด — ต้องตรงกับ gap-2 ของ MiniTable โหมดการ์ด */
const CARD_GAP = "0.5rem";

// ป๊อปสร้างงาน (หนัก) — โหลดตอนกดเท่านั้น
// ลิ้นชักสินค้าบนร้าน (หนัก) — โหลดแยก ไม่รวมในหน้า
const ListingDrawer = dynamic(() => import("./listing-drawer").then((m) => m.ListingDrawer), { ssr: false });
const CreateTaskModal = dynamic(() => import("@/app/tasks/create-task-modal").then((m) => m.CreateTaskModal), { ssr: false });

const IMG_STATE_LABEL: Record<ShopParent["image_state"], string> = { ok: "มีรูปปก", sku_only: "มีรูป SKU · ยังไม่ตั้งปก", none: "ไม่มีรูปเลย" };

// เรียงตามลำดับที่ลงบนร้าน (เจ้าของ 2026-11-23) — จากรหัสสินค้าบนร้าน ใช้ได้ทุกร้าน (lib/platform-listing-health compareListedOrder)
type SortKey = "listed_desc" | "listed_asc" | "stock_desc" | "stock_asc" | "price_desc" | "price_asc" | "name";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "listed_desc", label: "ลงล่าสุดก่อน" },
  { key: "listed_asc", label: "ลงเก่าสุดก่อน" },
  { key: "stock_desc", label: "สต๊อก มาก → น้อย" },
  { key: "stock_asc", label: "สต๊อก น้อย → มาก" },
  { key: "price_desc", label: "ราคา สูง → ต่ำ" },
  { key: "price_asc", label: "ราคา ต่ำ → สูง" },
  { key: "name", label: "ชื่อ ก → ฮ" },
];
const effPrice = (it: ShopItem): number | null => it.salePrice ?? it.price;
const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
function thDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
}

export function PlatformShopView({ platformId, platformCode, brandId, brandName, where, reloadKey, onCounts, onGoMatch, statusSlot, sidebarCollapsed = false }: {
  platformId: string;
  platformCode: string;
  brandId: string;
  brandName: string | null;
  /** ชื่อร้าน · แบรนด์ (ไว้ในข้อความ) */
  where: string;
  /** เปลี่ยนค่า = โหลดใหม่ (เช่น หลังกดดึงสินค้าจากร้าน) */
  reloadKey: number;
  /** ส่งจำนวนสินค้าต่อร้านกลับให้ปุ่มเลือกร้านของหน้าแม่ */
  onCounts?: (c: Record<string, number>) => void;
  /** ไปมุมมองจับคู่ (รายการที่ยังไม่จับคู่) */
  onGoMatch: () => void;
  /** จอใหญ่: กล่องในแถบซ้ายของหน้าแม่ → รายการสถานะไปอยู่ที่นั่นแทนแท็บบนตาราง (null = แท็บบนตารางเหมือนเดิม) */
  statusSlot?: HTMLElement | null;
  /** แถบซ้ายพับเหลือไอคอน → การ์ดต่อแถว +1 (ขนาดการ์ดเท่าเดิม) และรายการสถานะเหลือแค่ตัวเลข */
  sidebarCollapsed?: boolean;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const canCreateTask = can("tasks.create" as Parameters<typeof can>[0]);
  // ข้อมูลหน้าร้าน — แคชกลาง useSWRLite ต่อร้าน+แบรนด์: เปิดซ้ำ/สลับแบรนด์กลับมา = เห็นของเดิมทันที แล้วโหลดใหม่เงียบ ๆ
  //   (แคชอยู่ในหน้าเว็บที่เปิดอยู่ · รีเฟรชหน้า = โหลดสด) · เปลี่ยนแบรนด์ระหว่างโหลด = ไม่ทับกันเพราะแยกกุญแจ
  const swrKey = platformId ? `platform-shop:${platformId}:${brandId}` : null;
  const [refreshing, setRefreshing] = useState(false);
  const swr = useSWRLite<ShopViewResponse>(swrKey, async () => {
    setRefreshing(true);
    try {
      const qs = new URLSearchParams({ platform_id: platformId, view: "shop", with_counts: "1" });
      if (brandId) qs.set("brand_id", brandId);
      const j = await apiFetch(`/api/platform-catalog?${qs}`).then((r) => r.json()) as ShopViewResponse;
      if (j.error) throw new Error(j.error);
      return j;
    } finally { setRefreshing(false); }
  }, { focusStaleMs: 5 * 60_000 });
  const data = swr.data ?? null;
  const error = swr.error ? (swr.error.message || "โหลดข้อมูลไม่สำเร็จ") : null;
  const reload = swr.revalidate;
  const load = useCallback(() => { void reload(true); }, [reload]);
  const [tabPref, setTabPref] = useUserPref<ShopTab>("platform_catalog_shop_tab_v2", DEFAULT_SHOP_TAB, parseShopTab);
  // แท็บ "ยังไม่ลง" (สเปก 6 ธ.ค. ส่วน 2 ข้อ 4) แยกจากสถานะที่จำต่อคน — ผูกกับ URL ?view=notlisted (ลิงก์ตรงได้ · รีเฟรชแล้วอยู่ที่เดิม · ไม่จำข้ามการเปิดหน้า)
  const [nlOn, setNlOn] = useState(false);
  useEffect(() => { try { setNlOn(new URLSearchParams(window.location.search).get("view") === "notlisted"); } catch { /* ไม่มี URL */ } }, []);
  const tab: ShopTab = nlOn ? "notlisted" : (tabPref === "notlisted" ? DEFAULT_SHOP_TAB : tabPref);
  const setTab = useCallback((t: ShopTab) => {
    const on = t === "notlisted";
    setNlOn(on);
    if (!on) setTabPref(t);
    try {
      const u = new URL(window.location.href);
      if (on) u.searchParams.set("view", "notlisted"); else if (u.searchParams.get("view") === "notlisted") u.searchParams.delete("view");
      window.history.replaceState(window.history.state, "", u.toString());
    } catch { /* เขียน URL ไม่ได้ก็ไม่เป็นไร */ }
  }, [setTabPref]);
  const [nlGroup, setNlGroup] = useState<"" | NotListedGroup>("");   // กองในแท็บยังไม่ลง ("" = ทั้งหมดที่ยังไม่ลง ไม่รวมที่ตั้งใจไม่ลง)
  const [skipBusy, setSkipBusy] = useState(false);
  const [queue, setQueue] = useState<QueueKey>("none");
  const [q, setQ] = useState("");
  const [sort, setSort] = useUserPref<SortKey>("platform_catalog_shop_sort", "listed_desc", parseSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [taskFor, setTaskFor] = useState<ParentSkuPickerValue[] | null>(null);
  const [addFor, setAddFor] = useState<AddWizardParent[] | null>(null);   // ตัวช่วยลงสินค้า (ของกลาง)
  const [copySources, setCopySources] = useState<Record<string, CopySourceRef> | undefined>(undefined);   // ลงร้านอื่นจากรายการที่ติ๊ก (โหมดคัดลอกของตัวช่วยเดียวกัน)
  const [cat, setCat] = useState("");   // หมวดกลาง ("" = ทุกหมวด · "__none" = ไม่รู้หมวด เช่น ยังไม่จับคู่)
  const canAdd = can("products.platforms.edit");
  // ปิดขาย / ลบถาวร (เฉพาะ admin · ./listing-remove) — ทำเสร็จ = โหลดใหม่ + ล้างที่ติ๊ก
  const rm = useListingRemove(() => { setSelected(new Set()); void load(); });
  const [layout, setLayout] = useMiniTableLayout("platform-shop-items");   // ตาราง / การ์ด (การ์ดใบเดียวกับแท็บจับคู่)
  // การ์ดต่อแถว (ของกลาง GalleryColumns · Ctrl + ลูกกลิ้งบนกริด = ย่อ/ขยาย · จำต่อคน · ใช้ค่าเดียวกับแท็บจับคู่)
  const gallery = useGalleryColumns("platform-catalog-cards", 6, CARD_GAP);
  const isPhone = useMediaQuery("(max-width: 639px)");   // มือถือ: การ์ดกว้างอย่างน้อย 150px (≈2 ใบต่อแถว) อ่านชื่อ/ราคาได้
  const cardGrid = galleryTemplate(sidebarCollapsed ? gallery.cols + 1 : gallery.cols, CARD_GAP, isPhone ? 150 : undefined);
  // ลิ้นชักสินค้าบนร้าน (กดแถว/การ์ด) + เปิด/ปิดขายบน LINE
  const canPublish = can("products.platforms.publish");
  const isLine = platformCode === "line_shopping";
  const [openId, setOpenId] = useState<string | null>(null);
  const patchItem = useCallback((id: string, p: { title?: string; display?: boolean }) => {
    const d = peekSWR<ShopViewResponse>(swrKey);
    if (!swrKey || !d) return;
    mutateSWR<ShopViewResponse>(swrKey, { ...d, items: d.items.map((it) => {
      if (it.id !== id) return it;
      const display = p.display ?? it.display;
      return { ...it, ...(p.title ? { title: p.title } : {}), display, state: p.display != null ? shopStateOf(display, it.stock, true) : it.state };
    }) });
  }, [swrKey]);
  const disp = useLineDisplay((results) => { for (const r of results) if (r.ok) patchItem(r.listing_id, { display: !!r.display }); });

  // หน้าแม่สั่งโหลดใหม่ (หลังกดดึงสินค้าจากร้าน) → โหลดสด แต่ยังโชว์ของเดิมระหว่างรอ
  const lastReload = useRef(reloadKey);
  useEffect(() => {
    if (lastReload.current === reloadKey) return;
    lastReload.current = reloadKey;
    void reload(true);
  }, [reloadKey, reload]);
  // จำนวนสินค้าต่อร้าน → ปุ่มเลือกร้านของหน้าแม่
  useEffect(() => { if (data?.platform_counts) onCounts?.(data.platform_counts); }, [data, onCounts]);
  // เปลี่ยนร้าน/แบรนด์ → ล้างกอง/ค้นหา/หมวด/หน้า (สถานะที่เลือกไว้คงเดิม — จำต่อคน)
  useEffect(() => { setQueue("none"); setPage(1); setQ(""); setCat(""); setSelected(new Set()); }, [platformId, brandId]);

  const allItems = useMemo(() => data?.items ?? [], [data]);
  const noData = allItems.length > 0 && allItems.every((it) => it.state === "nodata");
  const trustNotListed = useMemo(() => notListedTrustworthy(allItems), [allItems]);
  // ชิปหมวดกลาง → กรองทั้งการ์ดกองงาน แท็บ และตาราง
  const inCat = useCallback((id: string | null) => !cat || (cat === "__none" ? !id : id === cat), [cat]);
  const items = useMemo(() => allItems.filter((it) => inCat(it.category_id)), [allItems, inCat]);
  const notListedAll = useMemo(() => data?.not_listed ? data.not_listed.filter((p) => inCat(p.category_id)) : null, [data, inCat]);
  // ยังไม่ลง = ไม่นับตัวที่ตั้ง "ไม่ลงร้านนี้" · กอง พร้อมลง / ขาดข้อมูล / ตั้งใจไม่ลง
  const nlCounts = useMemo(() => {
    const c = { ready: 0, missing: 0, skipped: 0 };
    for (const p of notListedAll ?? []) c[notListedGroup(p)]++;
    return c;
  }, [notListedAll]);
  const notListed = useMemo(() => notListedAll ? notListedAll.filter((p) => (nlGroup ? notListedGroup(p) === nlGroup : !p.skipped)) : null, [notListedAll, nlGroup]);
  const noImage = useMemo(() => data?.no_image ? data.no_image.filter((p) => inCat(p.category_id)) : null, [data, inCat]);

  // โหมดตาราง: รายการบนร้าน หรือ สินค้าของเรา (แท็บยังไม่ลง / กองไม่มีรูปในระบบ)
  const parentMode = tab === "notlisted" || queue === "noimg_erp";
  const parentRowsAll: ShopParent[] | null = queue === "noimg_erp"
    ? noImage?.slice().sort((a, b) => (a.image_state === b.image_state ? 0 : a.image_state === "none" ? -1 : 1)) ?? null
    : tab === "notlisted" ? notListed : null;

  const needle = q.trim().toLowerCase();
  const shownItems = useMemo(() => {
    if (parentMode) return [];
    let rows = items.filter((it) => queue !== "none" ? inShopQueue(it, queue as Exclude<QueueKey, "none" | "noimg_erp">) : inShopTab(it, tab));
    if (needle) rows = rows.filter((it) => `${it.title ?? ""} ${it.sku_code ?? ""} ${it.external_product_id ?? ""} ${it.matched_code ?? ""}`.toLowerCase().includes(needle));
    const nz = (n: number | null, dir: 1 | -1) => (n == null ? Number.POSITIVE_INFINITY : n * dir);
    const cmp: Record<SortKey, ((a: ShopItem, b: ShopItem) => number) | null> = {
      listed_desc: (a, b) => compareListedOrder(a.external_product_id, b.external_product_id, "desc"),
      listed_asc: (a, b) => compareListedOrder(a.external_product_id, b.external_product_id, "asc"),
      stock_desc: (a, b) => nz(a.stock, -1) - nz(b.stock, -1),
      stock_asc: (a, b) => nz(a.stock, 1) - nz(b.stock, 1),
      price_desc: (a, b) => nz(effPrice(a), -1) - nz(effPrice(b), -1),
      price_asc: (a, b) => nz(effPrice(a), 1) - nz(effPrice(b), 1),
      name: (a, b) => (a.title ?? "").localeCompare(b.title ?? "", "th"),
    };
    const c = cmp[sort];
    return c ? rows.slice().sort(c) : rows;
  }, [items, parentMode, queue, tab, needle, sort]);
  const shownParents = useMemo(() => {
    if (!parentMode || !parentRowsAll) return [];
    return needle ? parentRowsAll.filter((p) => `${p.code} ${p.name ?? ""}`.toLowerCase().includes(needle)) : parentRowsAll;
  }, [parentMode, parentRowsAll, needle]);
  const total = parentMode ? shownParents.length : shownItems.length;
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => { if (page > maxPage) setPage(maxPage); }, [page, maxPage]);
  const pageItems = shownItems.slice((page - 1) * pageSize, page * pageSize);
  const pageParents = shownParents.slice((page - 1) * pageSize, page * pageSize);

  const tabCount = (t: ShopTab): number | null => {
    if (t === "notlisted") return notListedAll ? nlCounts.ready + nlCounts.missing : null;
    // ไฟล์ export ไม่มีสถานะ → หมด/ปิดขาย/รอตรวจ ไม่รู้ ("?") · "ขายอยู่" นับตัวที่ไม่รู้สถานะด้วย (ไม่รู้ก็ไม่ซ่อน)
    if (noData && (t === "out" || t === "hidden" || t === "review")) return null;
    return items.filter((it) => inShopTab(it, t)).length;
  };
  const pickTab = (t: ShopTab) => { setTab(t); setQueue("none"); setPage(1); setSelected(new Set()); };
  // เลือกกอง: ไม่เปลี่ยนแท็บที่จำไว้ (กองกรองแทนแท็บอยู่แล้ว) · ยกเว้นอยู่แท็บ "ยังไม่ลง" (เป็นสินค้าของเรา ไม่ใช่รายการบนร้าน)
  const pickQueue = (k: QueueKey) => { setQueue(k); if (tab === "notlisted") setTab(DEFAULT_SHOP_TAB); setPage(1); setSelected(new Set()); };
  const filtersOn = queue !== "none" || !!cat || (tab !== DEFAULT_SHOP_TAB && tab !== "notlisted") || (tab === "notlisted" && !!nlGroup);
  const clearFilters = () => { setQueue("none"); setCat(""); setNlGroup(""); if (tab !== "notlisted") setTab(DEFAULT_SHOP_TAB); setPage(1); setSelected(new Set()); };

  // ---------- ไม่ลงร้านนี้ (platform_listing_skips · ย้อนได้จากแจ้งผลมุมจอ) ----------
  const setSkip = async (ids: string[], skip: boolean, undo = true) => {
    if (!ids.length || skipBusy) return;
    setSkipBusy(true);
    try {
      const j = await apiFetch("/api/platform-catalog/listing-skips", { method: skip ? "POST" : "DELETE", body: JSON.stringify({ platform_id: platformId, parent_sku_ids: ids }) }).then((r) => r.json()) as { error?: string | null };
      if (j.error) { toast.error(j.error); return; }
      // อัปเดตในหน้าเลย ไม่ต้องโหลดใหม่
      const d = peekSWR<ShopViewResponse>(swrKey);
      const idSet = new Set(ids);
      if (swrKey && d?.not_listed) mutateSWR<ShopViewResponse>(swrKey, { ...d, not_listed: d.not_listed.map((p) => (idSet.has(p.id) ? { ...p, skipped: skip } : p)) });
      setSelected(new Set());
      const msg = skip ? `ตั้ง "ไม่ลงร้านนี้" ${ids.length.toLocaleString()} สินค้า — ไม่นับใน "ยังไม่ลง" แล้ว` : `เอากลับมานับใน "ยังไม่ลง" ${ids.length.toLocaleString()} สินค้า`;
      if (undo) toast.action(msg, "ย้อนกลับ", () => void setSkip(ids, !skip, false)); else toast.success(msg);
    } catch { toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSkipBusy(false); }
  };

  // ---------- สร้างงาน ----------
  const pickerOf = (id: string, code: string | null, name: string | null, coverKey: string | null): ParentSkuPickerValue =>
    ({ id, code: code ?? "", name: name ?? code ?? "", image_key: coverKey });
  const selItems = items.filter((it) => selected.has(it.id));
  const selLive = isLine && !parentMode ? selItems.filter((it) => it.display != null && it.state !== "gone") : [];
  const selToOpen = selLive.filter((it) => !it.display);
  const selToHide = selLive.filter((it) => it.display);
  const selParents = (parentRowsAll ?? []).filter((p) => selected.has(p.id));
  const canRm = rm.canRemove && !parentMode && isRemoveShop(platformCode);
  const selRm: RemoveItem[] = canRm ? selItems.filter((it) => it.state !== "gone").map((it) => ({ id: it.id, title: it.title, externalId: it.external_product_id, code: it.matched_code, shop: isRemoveShop(platformCode) ? platformCode : null, selling: it.display === true || it.state === "selling" || it.state === "low" || it.state === "out" })) : [];
  const selTargets: ParentSkuPickerValue[] = parentMode
    ? selParents.map((p) => pickerOf(p.id, p.code, p.name, p.cover_key))
    : [...new Map(selItems.filter((it) => it.matched_parent_sku_id).map((it) => [it.matched_parent_sku_id as string, pickerOf(it.matched_parent_sku_id as string, it.matched_code, it.matched_name, it.matched_cover_key)])).values()];
  const selUnmatched = parentMode ? 0 : selItems.filter((it) => !it.matched_parent_sku_id).length;
  // ลงร้านอื่นจากรายการที่ติ๊ก: เฉพาะที่จับคู่แล้วและยังอยู่บนร้าน · 1 สินค้า = รายการแรกที่ติ๊ก
  const canCopy = canAdd && !parentMode && isCopySourcePlatform(platformCode);
  const selCopy = canCopy ? [...new Map(selItems.filter((it) => it.matched_parent_sku_id && it.state !== "gone").map((it) => [it.matched_parent_sku_id as string, it])).values()] : [];
  const openCopy = () => {
    if (selCopy.length > COPY_MAX_ITEMS) { toast.warning(`ลงร้านอื่นได้ครั้งละไม่เกิน ${COPY_MAX_ITEMS} สินค้า (เลือกไว้ ${selCopy.length.toLocaleString()})`); return; }
    setCopySources(Object.fromEntries(selCopy.map((it) => [it.matched_parent_sku_id as string, { listing_id: it.id, platform_code: platformCode, platform_name: copySourceName(platformCode) }])));
    setAddFor(selCopy.map((it) => ({ id: it.matched_parent_sku_id as string, code: it.matched_code ?? "", name: it.matched_name ?? it.title })));
  };

  const onCreated = (res: { id: string; task_no: string }) => {
    setTaskFor(null); setSelected(new Set());
    toast.action(`สร้างงาน ${res.task_no} แล้ว`, "เปิดงาน", () => window.open(`/tasks?task=${res.id}`, "_blank"));
    void load();   // อัปเดตป้าย "งานค้าง"
  };

  // ---------- คอลัมน์ ----------
  const badgeCls = "text-[11px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100 whitespace-nowrap";
  const taskBadge = (n: number, list?: OpenTaskRef[]) => {
    if (n <= 0) return null;
    if (!list?.length) return <span className={badgeCls}>งานค้าง {n}</span>;
    if (list.length === 1 && n === 1) return (
      <a href={`/tasks?task=${list[0].id}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title={`เปิดงาน ${list[0].no ?? ""} ${list[0].title ?? ""}`} className={`${badgeCls} hover:bg-violet-100`}>งานค้าง 1 ↗</a>
    );
    return (
      <span onClick={(e) => e.stopPropagation()}>
        <Popover panelClassName="w-64 p-1" trigger={(toggle) => <button type="button" onClick={toggle} className={`${badgeCls} hover:bg-violet-100`}>งานค้าง {n} ▾</button>}>
          {(close) => (
            <div className="text-xs">
              {list.map((t) => <a key={t.id} href={`/tasks?task=${t.id}`} target="_blank" rel="noopener noreferrer" onClick={close} className="block truncate rounded px-2 py-1.5 hover:bg-slate-50"><span className="font-mono text-slate-500">{t.no ?? "งาน"}</span> {t.title ?? ""}</a>)}
              {n > list.length && <div className="px-2 py-1 text-[11px] text-slate-400">และอีก {n - list.length} งาน</div>}
            </div>
          )}
        </Popover>
      </span>
    );
  };
  // ---------- ปุ่มท้ายแถว (แบบ B) ----------
  const iconBtn = "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800";
  const menuItem = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-50";
  const rowActs = (it: ShopItem) => {
    const lk = listingLinks(platformCode, it.external_product_id, data?.shop_ref);
    const ext = it.state !== "gone" ? (lk.storefront ?? lk.sellerCenter) : null;
    const matched = !!it.matched_parent_sku_id;
    let smart: React.ReactNode = null;
    if (!matched && !it.match_ignored) smart = <button type="button" onClick={onGoMatch} className="h-7 px-2 text-xs text-white bg-violet-600 rounded-md hover:bg-violet-700 whitespace-nowrap">จับคู่</button>;
    else if (it.state === "out" && isLine && canPublish && it.display) smart = <button type="button" disabled={disp.busy} onClick={() => disp.request([it.id], "hide", [it.title || it.sku_code || ""])} title="ของหมดแต่ยังเปิดขาย — ปิดขายบน LINE (ถามก่อน)" className="h-7 px-2 text-xs text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 whitespace-nowrap disabled:opacity-50">ปิดขาย</button>;
    else if (it.state === "out" && !isLine && lk.sellerCenter) smart = <a href={lk.sellerCenter} target="_blank" rel="noopener noreferrer" title={`ของหมดแต่ยังเปิดขาย — ปิดที่${lk.sellerLabel}`} className="inline-flex h-7 items-center px-2 text-xs text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 whitespace-nowrap">ปิดขาย ↗</a>;
    else if (it.state === "low") smart = <button type="button" onClick={() => setOpenId(it.id)} title="ดูสต๊อกแต่ละตัวเลือก" className="h-7 px-2 text-xs text-amber-800 border border-amber-200 rounded-md hover:bg-amber-50 whitespace-nowrap">ดูสต๊อก</button>;
    const canTask = canCreateTask && matched;
    const canCopyOne = canCopy && matched && it.state !== "gone";
    return (
      <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {smart}
        {ext && <a href={ext} target="_blank" rel="noopener noreferrer" title={lk.storefront ? "เปิดหน้าสินค้าบนร้าน" : `เปิด${lk.sellerLabel}`} aria-label="เปิดบนร้าน" className={iconBtn}><Icon name="external-link" /></a>}
        <Popover align="right" panelClassName="w-56 p-1" trigger={(toggle) => <button type="button" onClick={toggle} aria-label="คำสั่งอื่น" title="คำสั่งอื่น" className={iconBtn}><Icon name="dots-vertical" /></button>}>
          {(close) => (
            <div className="text-xs text-slate-700">
              <button type="button" onClick={() => { close(); setOpenId(it.id); }} className={menuItem}><Icon name="view" />ดูรายละเอียด</button>
              {canTask && <button type="button" onClick={() => { close(); setTaskFor([pickerOf(it.matched_parent_sku_id as string, it.matched_code, it.matched_name, it.matched_cover_key)]); }} className={menuItem}><Icon name="add" />สร้างงาน</button>}
              {canCopyOne && <button type="button" onClick={() => { close(); setCopySources({ [it.matched_parent_sku_id as string]: { listing_id: it.id, platform_code: platformCode, platform_name: copySourceName(platformCode) } }); setAddFor([{ id: it.matched_parent_sku_id as string, code: it.matched_code ?? "", name: it.matched_name ?? it.title }]); }} className={menuItem}><Icon name="documents" />ลงร้านอื่นจากรายการนี้</button>}
              {matched && <button type="button" onClick={() => { close(); onGoMatch(); }} className={menuItem}><Icon name="link" />เปลี่ยนสินค้าที่จับคู่</button>}
              {lk.storefront && lk.sellerCenter && <a href={lk.sellerCenter} target="_blank" rel="noopener noreferrer" onClick={close} className={menuItem}><Icon name="open" />{lk.sellerLabel}</a>}
            </div>
          )}
        </Popover>
      </span>
    );
  };
  const parentActs = (p: ShopParent) => (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {canAdd && tab === "notlisted" && !p.skipped && (
        <button type="button" onClick={() => { setCopySources(undefined); setAddFor([{ id: p.id, code: p.code, name: p.name }]); }} title="ลงสินค้านี้ขึ้นร้าน (ตัวช่วยลงสินค้า)"
          className="h-7 px-2 text-xs text-white bg-violet-600 rounded-md hover:bg-violet-700 inline-flex items-center gap-1 whitespace-nowrap">
          <Icon name="upload" />ลงร้าน
        </button>
      )}
      <Popover align="right" panelClassName="w-52 p-1" trigger={(toggle) => <button type="button" onClick={toggle} aria-label="คำสั่งอื่น" title="คำสั่งอื่น" className={iconBtn}><Icon name="dots-vertical" /></button>}>
        {(close) => (
          <div className="text-xs text-slate-700">
            {canCreateTask && <button type="button" onClick={() => { close(); setTaskFor([pickerOf(p.id, p.code, p.name, p.cover_key)]); }} className={menuItem}><Icon name="add" />สร้างงาน</button>}
            <a href={`/master/parent-skus?open=${encodeURIComponent(p.id)}`} target="_blank" rel="noopener noreferrer" onClick={close} className={menuItem}><Icon name="open" />เปิดสินค้าในระบบ</a>
            {canAdd && tab === "notlisted" && (p.skipped
              ? <button type="button" disabled={skipBusy} onClick={() => { close(); void setSkip([p.id], false); }} className={menuItem}><Icon name="refresh" />เอากลับมานับ</button>
              : <button type="button" disabled={skipBusy} onClick={() => { close(); void setSkip([p.id], true); }} className={menuItem} title={`ไม่นับใน "ยังไม่ลง" ของร้านนี้ · ย้อนได้`}><Icon name="hide" />ไม่ลงร้านนี้</button>)}
          </div>
        )}
      </Popover>
    </span>
  );
  const itemCols: MiniColumn<ShopItem>[] = [
    {
      key: "product", header: "สินค้าบนร้าน", width: "2.6fr", locked: true,
      cell: (it) => {
        const shopImg = it.image;
        const erpImg = r2ImageUrl(it.matched_cover_key, 160);
        return (
          <div className="flex items-center gap-2.5 min-w-0">
            <HoverImage url={shopImg ?? erpImg} size={44} previewSize={300} rounded="rounded-md" fallback="—" />
            <div className="min-w-0">
              <div className="truncate" title={it.title ?? ""}>{it.title || "—"}</div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                {it.sku_code || "ไม่มี SKU"}{it.variants > 0 ? ` · ${it.variants.toLocaleString()} ตัวเลือก` : ""}{it.category ? ` · ${it.category}` : ""}
              </div>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {taskBadge(it.open_tasks, it.open_task_list)}
                {it.dup_count > 1 && <span className="text-[11px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-100">ชื่อ+รหัสซ้ำ ×{it.dup_count}</span>}
                {it.imageKnown && !shopImg && <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-100">{erpImg ? "ร้านไม่มีรูป · โชว์รูปในระบบ" : "ไม่มีรูปบนร้าน"}</span>}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "price", header: "ราคา", width: "0.8fr", align: "right",
      cell: (it) => it.salePrice != null ? (
        <div className="leading-tight"><div className="text-rose-600">{baht(it.salePrice)}</div>{it.price != null && <div className="text-[11px] text-slate-400 line-through">{baht(it.price)}</div>}</div>
      ) : it.price != null ? <span>{baht(it.price)}</span> : <span className="text-slate-300">—</span>,
    },
    {
      key: "stock", header: "สต๊อก", width: "0.6fr", align: "right",
      cell: (it) => it.stock == null ? <span className="text-slate-300">—</span>
        : <span className={`tabular-nums ${it.state === "out" ? "text-rose-600 font-medium" : it.state === "low" ? "text-amber-600 font-medium" : ""}`}>{it.stock.toLocaleString()}</span>,
    },
    ...(isLine ? [{
      key: "disp", header: "เปิดขาย", width: "4.5rem", align: "center" as const,
      cell: (it: ShopItem) => (it.display == null || it.state === "gone" ? <span className="text-slate-300">—</span>
        : <ToggleSwitch size="sm" on={it.display} disabled={!canPublish || disp.busy} title={canPublish ? "เปิด/ปิดขายบน LINE (ถามก่อน)" : "ไม่มีสิทธิ์ส่งขึ้นร้าน"}
            onChange={(v) => disp.request([it.id], v ? "onsale" : "hide", [it.title || it.sku_code || ""])} />),
    }] : []),
    {
      key: "state", header: "สถานะ", width: "0.8fr", align: "center",
      cell: (it) => <span className={`text-[11px] px-2 py-0.5 rounded-full border whitespace-nowrap ${SHOP_STATE_CLS[it.state]}`}>{SHOP_STATE_LABEL[it.state]}</span>,
    },
    {
      key: "match", header: "สินค้าในระบบ", width: "1fr",
      cell: (it) => it.matched_parent_sku_id
        ? <span className="text-xs font-mono text-emerald-700 truncate" title={it.matched_name ?? ""}>{it.matched_code || "จับคู่แล้ว"}</span>
        : it.match_ignored ? <span className="text-xs text-slate-400">ไม่ต้องจับคู่</span>
        : <button type="button" onClick={onGoMatch} className="text-xs text-amber-700 hover:underline">ยังไม่จับคู่ — ไปจับคู่</button>,
    },
    { key: "act", header: "", width: "9rem", align: "right", locked: true, cell: (it) => rowActs(it) },
  ];
  const parentCols: MiniColumn<ShopParent>[] = [
    {
      key: "product", header: "สินค้าของเรา", width: "2.6fr", locked: true,
      cell: (p) => (
        <div className="flex items-center gap-2.5 min-w-0">
          <HoverImage url={r2ImageUrl(p.cover_key, 160)} size={44} previewSize={300} rounded="rounded-md" fallback="—" />
          <div className="min-w-0">
            <div className="truncate" title={p.name ?? ""}>{p.name || p.code}</div>
            <div className="text-[11px] text-slate-400 font-mono truncate">{p.code}</div>
            <div className="flex flex-wrap gap-1 mt-0.5">{taskBadge(p.open_tasks, p.open_task_list)}</div>
          </div>
        </div>
      ),
    },
    {
      key: "img", header: "รูปในระบบ", width: "1.2fr",
      cell: (p) => <span className={`text-xs ${p.image_state === "none" ? "text-rose-600" : p.image_state === "sku_only" ? "text-amber-700" : "text-slate-500"}`}>{IMG_STATE_LABEL[p.image_state]}</span>,
    },
    ...(tab === "notlisted" ? [
      {
        key: "price", header: "ราคา", width: "0.7fr", align: "right" as const,
        cell: (p: ShopParent) => p.price_min != null ? <span className="tabular-nums">{baht(p.price_min)}</span> : <span className="text-slate-300">—</span>,
      },
      {
        key: "stock", header: "สต๊อก", width: "0.6fr", align: "right" as const,
        cell: (p: ShopParent) => p.stock == null ? <span className="text-slate-300">—</span>
          : <span className={`tabular-nums ${p.stock <= 0 ? "text-rose-600" : ""}`}>{p.stock.toLocaleString()}</span>,
      },
      {
        key: "ready", header: "ความพร้อม", width: "1.4fr",
        cell: (p: ShopParent) => p.skipped
          ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">ตั้งใจไม่ลง</span>
          : !p.missing?.length
          ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-100">พร้อมลง</span>
          : <span className="flex flex-wrap gap-1">{p.missing.map((m) => <span key={m} className="text-[11px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-100 whitespace-nowrap">{NOT_LISTED_MISSING_LABEL[m]}</span>)}</span>,
      },
    ] satisfies MiniColumn<ShopParent>[] : []),
    { key: "act", header: "", width: tab === "notlisted" ? "7.5rem" : "3rem", align: "right", locked: true, cell: (p) => parentActs(p) },
  ];

  // ---------- แสดงผล ----------
  // กำลังโหลด (รวมกรณีเคยพังกับแบรนด์ก่อน แล้วสลับมาแบรนด์ใหม่) → จอรอ · พังและไม่ได้โหลดอยู่ → จอลองใหม่
  if (!data && swrKey && (refreshing || !error)) return <LoadingState label={`กำลังโหลดสินค้าของ ${where}...`} />;
  if (error && !data) return <ErrorState hint={error} onRetry={load} />;
  if (!data) return null;
  if (items.length === 0 && !data.not_listed?.length) {
    return <EmptyState title={`ยังไม่มีสินค้าจาก ${where}`} hint="กดดึงสินค้าจากร้าน หรือนำเข้าไฟล์ export ด้านบนก่อน" />;
  }

  const queueOn = queue !== "none";
  // ตัวเลขในชิปหมวด = นับตามที่กำลังดู (แท็บ/กอง) — เปิดมาที่ "ขายอยู่" ก็นับเฉพาะตัวที่ขายอยู่ ไม่ปนตัวปิดขาย
  //   (ตารางสินค้าของเรา — ยังไม่ลง / ไม่มีรูปในระบบ — นับรายการบนร้านทั้งหมดเหมือนเดิม)
  const catBase = parentMode ? allItems
    : allItems.filter((it) => (queueOn ? inShopQueue(it, queue as Exclude<QueueKey, "none" | "noimg_erp">) : inShopTab(it, tab)));
  // รายการสถานะในแถบซ้ายของหน้าแม่ (จอใหญ่) — พับแถบ = เหลือตัวเลข (ชื่อขึ้นตอนชี้)
  const statusList = statusSlot ? createPortal(
    <div className="space-y-0.5">
      {SHOP_TABS.map((t) => {
        const on = !queueOn && t.key === tab;
        const n = tabCount(t.key);
        if (t.key === "gone" && !n && !on) return null;
        const num = n == null ? "?" : n.toLocaleString();
        return (
          <button key={t.key} type="button" onClick={() => pickTab(t.key)} aria-pressed={on} title={sidebarCollapsed ? `${t.label} ${num}` : undefined}
            className={`flex w-full items-center gap-2 rounded-lg text-sm ${sidebarCollapsed ? "justify-center px-1 py-1.5" : "px-2.5 py-1.5"} ${on ? "bg-violet-50 font-medium text-violet-800" : "text-slate-600 hover:bg-slate-50"}`}>
            {!sidebarCollapsed && <span className="min-w-0 flex-1 truncate text-left">{t.label}</span>}
            <span className={`text-xs tabular-nums ${on ? "text-violet-600" : "text-slate-400"}`}>{num}</span>
          </button>
        );
      })}
    </div>, statusSlot) : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><Icon name="history" />ข้อมูลจากร้านล่าสุด {thDate(data.last_imported_at)}</span>
        {refreshing && <span className="text-slate-400">กำลังโหลดใหม่…</span>}
        {!brandId && <span className="text-amber-700">เลือกแบรนด์ด้านบน เพื่อดู "ยังไม่ลง" และ "ไม่มีรูปในระบบ"</span>}
      </div>
      {noData && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
          <Icon name="warning" className="mt-0.5 shrink-0" />
          <span>ข้อมูลของร้านนี้มาจากไฟล์ export ที่มีแค่ชื่อกับรหัส — ยังไม่รู้ราคา สต๊อก และเปิด/ปิดขาย (ขึ้น &quot;—&quot; ไว้ก่อน) · รูปที่เห็นคือรูปในระบบของตัวที่จับคู่แล้ว · จะครบเมื่อเชื่อมร้านแบบ API</span>
        </div>
      )}

      {statusList}
      {/* แท็บบน: รายการบนร้าน | ยังไม่ลง (สเปก 6 ธ.ค. ส่วน 2 ข้อ 4) */}
      <ScrollTabs activeKey={tab === "notlisted" ? "notlisted" : "shop"} className="border-b border-slate-200">
        {[{ key: "shop", label: `สินค้าบน ${where}`, n: items.length as number | null }, { key: "notlisted", label: "ยังไม่ลง", n: tabCount("notlisted") }].map((t) => {
          const on = (tab === "notlisted") === (t.key === "notlisted");
          return (
            <button key={t.key} type="button" data-tab-key={t.key} aria-pressed={on}
              onClick={() => (t.key === "notlisted" ? pickTab("notlisted") : on ? undefined : pickTab(tabPref === "notlisted" ? DEFAULT_SHOP_TAB : tabPref))}
              className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${on ? "border-violet-500 text-violet-700 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
              {t.label} <span className={`text-xs tabular-nums ${on ? "text-violet-500" : "text-slate-400"}`}>{t.n == null ? "?" : t.n.toLocaleString()}</span>
            </button>
          );
        })}
      </ScrollTabs>

      {/* ตัวกรองแบบ dropdown (ของกลาง StatFilterDropdown · สเปก 6 ธ.ค. ส่วน 2 ข้อ 3) */}
      <div className="flex flex-wrap items-center gap-2">
        {tab === "notlisted" ? (
          <StatFilterDropdown label="กลุ่ม" value={nlGroup || "all"} onChange={(k) => { setNlGroup(k === "all" ? "" : k as NotListedGroup); setPage(1); setSelected(new Set()); }}
            cards={[
              { key: "all", label: "ยังไม่ลงทั้งหมด", value: nlCounts.ready + nlCounts.missing, hint: "ไม่รวมตัวที่ตั้ง \"ไม่ลงร้านนี้\"", keep: true },
              { key: "ready", label: "พร้อมลง", value: nlCounts.ready, tone: "success", hint: "มี SKU · รูป · ราคา · หมวด · น้ำหนักครบ" },
              { key: "missing", label: "ขาดข้อมูล", value: nlCounts.missing, tone: "warning", hint: "ต้องเติมข้อมูลก่อนลงร้าน" },
              { key: "skipped", label: "ตั้งใจไม่ลง", value: nlCounts.skipped, tone: "neutral", hint: "ตั้ง \"ไม่ลงร้านนี้\" ไว้ — เอากลับมานับได้", keep: true },
            ] satisfies StatFilterCard[]} />
        ) : (
          <ShopQueues items={items} noImage={noImage} value={queue} tab={tab} onChange={pickQueue} onPickTab={pickTab} dropdown />
        )}
        {data.categories.length > 0 && (
          <StatFilterDropdown label="หมวด" value={cat || "all"} onChange={(k) => { setCat(k === "all" ? "" : k); setPage(1); setSelected(new Set()); }}
            cards={(() => {
              const base: { category_id: string | null }[] = tab === "notlisted" ? (data.not_listed ?? []) : catBase;
              return [
                { key: "all", label: "ทุกหมวด", value: base.length, keep: true },
                ...data.categories.map((c) => ({ key: c.id, label: c.name, value: base.filter((it) => it.category_id === c.id).length })),
                ...(base.some((it) => !it.category_id) ? [{ key: "__none", label: "ไม่รู้หมวด (ยังไม่จับคู่)", value: base.filter((it) => !it.category_id).length }] : []),
              ] satisfies StatFilterCard[];
            })()} />
        )}
        {filtersOn && (
          <button type="button" onClick={clearFilters} className="h-8 px-2.5 text-xs text-slate-600 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1"><Icon name="cancel" />ล้างตัวกรอง</button>
        )}
      </div>

      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">

        <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
          {queueOn && (
            <span className="inline-flex items-center gap-1.5 text-xs bg-violet-50 text-violet-700 border border-violet-200 rounded-full pl-2.5 pr-1 py-0.5">
              กอง: {queueLabel(queue)}
              <button type="button" onClick={() => pickQueue("none")} aria-label="เลิกกรองกองงาน" className="h-5 w-5 rounded-full hover:bg-violet-100 inline-flex items-center justify-center"><Icon name="cancel" /></button>
            </span>
          )}
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="ค้นชื่อ / SKU / รหัสบนร้าน / รหัสในระบบ"
            className="flex-1 min-w-[12rem] h-9 border border-slate-200 rounded-lg px-3 text-sm" />
          {!parentMode && (
            <select value={sort} onChange={(e) => { setSort(e.target.value as SortKey); setPage(1); }} className="h-9 border border-slate-200 rounded-lg px-2 text-sm bg-white">
              {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          )}
          {!parentMode && layout === "cards" && <GalleryColumnsControl as="select" cols={gallery.cols} onChange={gallery.setCols} />}
          {!parentMode && <LayoutSwitch value={layout} onChange={setLayout} />}
          {queueOn && queue === "unmatched" && (
            <button type="button" onClick={onGoMatch} className="h-9 px-3 text-sm text-violet-700 border border-violet-200 rounded-lg hover:bg-violet-50 inline-flex items-center gap-1.5"><Icon name="link" />ไปหน้าจับคู่</button>
          )}
        </div>
        {queueOn && <p className="px-3 pb-2 -mt-1 text-xs text-slate-500">{queueWhy(queue)}</p>}
        {tab === "notlisted" && !queueOn && brandId && !trustNotListed && (
          <div className="mx-3 mb-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
            <Icon name="warning" className="mt-0.5 shrink-0" />
            <span>รายการบนร้านนี้ยังจับคู่ไม่ครบ — สินค้าที่ลงร้านแล้วแต่ยังไม่จับคู่จะถูกนับว่า &quot;ยังไม่ลง&quot; ด้วย · <button type="button" onClick={onGoMatch} className="underline">ไปจับคู่ก่อน</button> แล้วตัวเลขนี้จะแม่นขึ้น</span>
          </div>
        )}

        {tab === "notlisted" && !queueOn && !brandId ? (
          <EmptyState title="เลือกแบรนด์ก่อน" hint={`ต้องรู้ว่าสินค้าแบรนด์ไหนควรอยู่บน ${where} ถึงจะบอกได้ว่าตัวไหนยังไม่ลง`} />
        ) : parentMode ? (
          <MiniTable rows={pageParents} columns={parentCols} rowKey={(p) => p.id}
            selectable={canCreateTask || (canAdd && tab === "notlisted")} selected={selected} onSelectedChange={setSelected}
            emptyText={needle ? "ไม่พบสินค้าที่ค้นหา" : tab === "notlisted" ? `สินค้า${brandName ? ` ${brandName}` : ""} ลงร้านนี้ครบแล้ว` : "ทุกสินค้ามีรูปแล้ว"} dense
            resizable storageKey="platform-shop-parents" />
        ) : (
          <div ref={layout === "cards" ? gallery.wheelRef : undefined}>
          <MiniTable rows={pageItems} columns={itemCols} rowKey={(it) => it.id} onRowClick={(it) => setOpenId(it.id)}
            selectable={canCreateTask || (canPublish && isLine) || canCopy || canRm} selected={selected} onSelectedChange={setSelected}
            layout={layout} cardPick cardGrid={cardGrid}
            renderCard={(it) => (
              <ListingCard badges={(
                <>
                  {it.open_tasks > 0 && <div className="flex flex-wrap gap-1">{taskBadge(it.open_tasks, it.open_task_list)}</div>}
                  {isLine && it.display != null && it.state !== "gone" && (
                    <div className="flex items-center justify-between text-[11px] text-slate-500" onClick={(e) => e.stopPropagation()}>
                      <span>{it.display ? "เปิดขายบน LINE" : "ปิดขายอยู่"}</span>
                      <ToggleSwitch size="sm" on={it.display} disabled={!canPublish || disp.busy} title={canPublish ? "เปิด/ปิดขายบน LINE (ถามก่อน)" : "ไม่มีสิทธิ์ส่งขึ้นร้าน"}
                        onChange={(v) => disp.request([it.id], v ? "onsale" : "hide", [it.title || it.sku_code || ""])} />
                    </div>
                  )}
                </>
              )} data={{
                image: it.image ?? r2ImageUrl(it.matched_cover_key, 400), title: it.title, sku: it.sku_code, externalId: it.external_product_id,
                state: it.state, stock: it.stock, price: it.price, salePrice: it.salePrice, variants: it.variants, dupCount: it.dup_count,
              }} footer={(
                <div className="flex min-w-0 items-center gap-1.5 text-xs">
                  {it.matched_parent_sku_id
                    ? <span className="truncate font-mono text-emerald-700" title={it.matched_name ?? ""}>✓ {it.matched_code || "จับคู่แล้ว"}</span>
                    : it.match_ignored ? <span className="text-slate-400">ไม่ต้องจับคู่</span>
                    : <span className="truncate text-amber-700">ยังไม่จับคู่</span>}
                  <span className="ml-auto shrink-0">{rowActs(it)}</span>
                </div>
              )} />
            )}
            emptyText={needle ? "ไม่พบสินค้าที่ค้นหา" : "ไม่มีสินค้าในกลุ่มนี้"} dense
            resizable storageKey="platform-shop-items" />
          </div>
        )}
        <div className="px-3 py-2 border-t border-slate-100">
          <Pager page={page} pageSize={pageSize} total={total} onPage={setPage} unitLabel={parentMode ? "สินค้า" : "รายการ"}
            onPageSize={(s) => { setPageSize(s); setPage(1); }} pageSizes={[25, 50, 100]} />
        </div>
      </div>

      {(canCreateTask || (canAdd && parentMode) || (canPublish && isLine) || canCopy || canRm) && (
        <BulkActionBar count={selected.size} unit={parentMode ? "สินค้า" : "รายการ"} onClear={() => setSelected(new Set())}
          extra={selUnmatched > 0 ? `${selUnmatched.toLocaleString()} รายการยังไม่จับคู่ จะไม่ถูกใส่ในงาน` : undefined}>
          {canPublish && selToOpen.length > 0 && (
            <button type="button" disabled={disp.busy} onClick={() => disp.request(selToOpen.map((it) => it.id), "onsale", selToOpen.map((it) => it.title || it.sku_code || ""))} className="h-8 px-3 text-sm rounded-lg bg-white text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">เปิดขาย ({selToOpen.length.toLocaleString()})</button>
          )}
          {canPublish && selToHide.length > 0 && (
            <button type="button" disabled={disp.busy} onClick={() => disp.request(selToHide.map((it) => it.id), "hide", selToHide.map((it) => it.title || it.sku_code || ""))} className="h-8 px-3 text-sm rounded-lg border border-white/30 text-white hover:bg-white/10 disabled:opacity-50">ปิดขาย ({selToHide.length.toLocaleString()})</button>
          )}
          {canAdd && tab === "notlisted" && selParents.some((p) => !p.skipped) && (
            <button type="button" disabled={skipBusy} onClick={() => void setSkip(selParents.filter((p) => !p.skipped).map((p) => p.id), true)} title={`ไม่นับใน "ยังไม่ลง" ของร้านนี้ · ย้อนได้`}
              className="h-8 px-3 text-sm rounded-lg border border-white/30 text-white hover:bg-white/10 disabled:opacity-50 inline-flex items-center gap-1.5">
              <Icon name="hide" />ไม่ลงร้านนี้ ({selParents.filter((p) => !p.skipped).length.toLocaleString()})
            </button>
          )}
          {canAdd && tab === "notlisted" && selParents.some((p) => p.skipped) && (
            <button type="button" disabled={skipBusy} onClick={() => void setSkip(selParents.filter((p) => p.skipped).map((p) => p.id), false)}
              className="h-8 px-3 text-sm rounded-lg border border-white/30 text-white hover:bg-white/10 disabled:opacity-50 inline-flex items-center gap-1.5">
              <Icon name="refresh" />เอากลับมานับ ({selParents.filter((p) => p.skipped).length.toLocaleString()})
            </button>
          )}
          {canAdd && tab === "notlisted" && selParents.length > 0 && (
            <button type="button" onClick={() => { setCopySources(undefined); setAddFor(selParents.map((p) => ({ id: p.id, code: p.code, name: p.name }))); }} className="h-8 px-3 text-sm rounded-lg bg-violet-500 text-white hover:bg-violet-400 inline-flex items-center gap-1.5">
              <Icon name="upload" />ลงสินค้า ({selParents.length.toLocaleString()})
            </button>
          )}
          {canCopy && selCopy.length > 0 && (
            <button type="button" onClick={openCopy} title={`ใช้รายการบน ${copySourceName(platformCode)} ที่ติ๊กเป็นต้นแบบ ลงสินค้าเดียวกันบนร้านอื่น`} className="h-8 px-3 text-sm rounded-lg bg-violet-500 text-white hover:bg-violet-400 inline-flex items-center gap-1.5">
              <Icon name="documents" />ลงร้านอื่น ({selCopy.length.toLocaleString()})
            </button>
          )}
          {canRm && selRm.length > 0 && !isLine && (
            <button type="button" disabled={rm.busy} onClick={() => rm.request("unlist", selRm)} title="ขั้นที่ 1 — ลูกค้าไม่เห็น · ย้อนกลับได้ (เฉพาะ admin)"
              className="h-8 px-3 text-sm rounded-lg border border-white/30 text-white hover:bg-white/10 disabled:opacity-50 inline-flex items-center gap-1.5"><Icon name="hide" />ปิดการขาย ({selRm.length.toLocaleString()})</button>
          )}
          {canRm && selRm.length > 0 && (
            <button type="button" disabled={rm.busy} onClick={() => rm.request("delete", selRm)} title="ขั้นที่ 2 — ลบออกจากร้านจริง ย้อนไม่ได้ · ต้องปิดการขายก่อน (เฉพาะ admin)"
              className="h-8 px-3 text-sm rounded-lg bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 inline-flex items-center gap-1.5"><Icon name="delete" />ลบถาวร ({selRm.length.toLocaleString()})</button>
          )}
          {canCreateTask && selTargets.length > 0 && (
            <button type="button" onClick={() => setTaskFor(selTargets)} className="h-8 px-3 text-sm rounded-lg bg-white text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5">
              <Icon name="add" />สร้างงาน ({selTargets.length.toLocaleString()} สินค้า)
            </button>
          )}
        </BulkActionBar>
      )}

      {rm.dialog}
      {addFor && (
        <AddToPlatformWizard open parents={addFor} brandId={brandId || null} sources={copySources} skipPick={!copySources && !!platformCode && addFor.length === 1}
          initialPlatformCodes={copySources ? ["line_shopping"] : platformCode ? [platformCode] : []}
          onClose={() => { setAddFor(null); setCopySources(undefined); setSelected(new Set()); }} onDone={() => void load()} />
      )}

      {disp.dialog}
      <ListingDrawer listingId={openId} onClose={() => setOpenId(null)} canPublish={canPublish} onChanged={patchItem}
        matchTab={(() => {
          const it = allItems.find((x) => x.id === openId);
          if (!it) return null;
          return (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
              <div className="text-xs font-semibold text-slate-600">จับคู่กับสินค้าในระบบ</div>
              {it.matched_parent_sku_id
                ? <div className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-700">จับคู่อยู่กับ <span className="font-mono">{it.matched_code}</span>{it.matched_name ? ` · ${it.matched_name}` : ""}</div>
                : it.match_ignored ? <div className="text-xs text-slate-500">ตั้งไว้ว่าไม่ต้องจับคู่</div>
                : <button type="button" onClick={() => { setOpenId(null); onGoMatch(); }} className="text-xs text-amber-700 hover:underline">ยังไม่จับคู่ — ไปหน้าจับคู่</button>}
              {canCreateTask && it.matched_parent_sku_id && (
                <button type="button" onClick={() => setTaskFor([pickerOf(it.matched_parent_sku_id as string, it.matched_code, it.matched_name, it.matched_cover_key)])}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50"><Icon name="add" />สร้างงานของสินค้านี้</button>
              )}
            </div>
          );
        })()} />

      {taskFor && (
        <CreateTaskModal open onClose={() => setTaskFor(null)} onCreated={onCreated}
          pushToast={(type, m) => toast.show(m, type)}
          presetProducts={{ brandId: brandId || null, parents: taskFor, platforms: platformCode ? [platformCode] : [] }} />
      )}
    </div>
  );
}
