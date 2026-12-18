"use client";

/**
 * MatchSystemDialog — "ทำให้ร้านกับระบบตรงกัน" (ของกลาง) · เทียบ "บนร้านตอนนี้ ↔ ในระบบ" แล้วเลือกยึดฝั่งไหนทีละเรื่อง/ทีละรายการ
 * ใช้: แท็บแพลตฟอร์มของ Parent SKU (ปุ่ม "อัปเดตให้ตรง" / "อัปเดตทั้งหมด") · เช็กข้ามร้าน (ไล่แก้ทีละรุ่นตามคิว) · ลิ้นชักสินค้าบนร้าน
 *
 * ขั้นตอน:
 *   1) เปิด = GET /api/platform-catalog/drift?listing_id (ดึงสดทั้งร้าน + ระบบ)
 *   2) ทุกเรื่องเริ่มที่ "ข้าม" — เลือกเอง: ยึดร้าน (ดึงค่าบนร้านเข้าระบบ) / ยึดระบบ (ส่งค่าในระบบขึ้นร้าน) / ข้าม · กดปุ่มเดิมซ้ำ = กลับเป็นข้าม
 *      ราคา/ชื่อตัวเลือก/รูปตัวเลือก = ทีละตัวเลือก · รูป = ทีละช่อง · ข้อมูลจำเพาะ = ทีละช่อง · เรื่องอื่น = ทั้งเรื่อง
 *   3) ปุ่มล่าง "ส่งขึ้นร้าน N รายการ · ดึงเข้าระบบ M รายการ" → หน้ายืนยัน (ConfirmDialog) → ทำ: ดึงเข้าระบบก่อน (ย้อนได้จากแจ้งผล) แล้วค่อย POST build → ยิงไป API แก้สินค้าบนร้านเดิมทีละคำสั่ง
 *   4) สำเร็จ = POST mark → ตรวจใหม่ให้เห็นผล
 * การส่งขึ้นร้านย้อนอัตโนมัติไม่ได้ → ต้องผ่านหน้ายืนยันเสมอ · ไม่แตะสต๊อก
 *
 * ประวัติ: 2026-11-21 เทียบรูป/รายละเอียด · 2026-12-14 เลือกฝั่งทีละแถว · 2026-12-15 รอบ 2 รูปทีละช่อง + ดึงรูปร้านเข้าระบบ · รอบ 3 พิมพ์ราคาเอง
 * รอบ 4 (เจ้าของอนุมัติแบบ 2026-12-15 "หน้าอัปเดตให้ตรง แบบมินิมอล"): แถวละเรื่อง กดกางดู · ทุกเรื่องเริ่มที่ข้าม · ข้อมูลจำเพาะทีละช่อง
 *   (ส่ง/ดึงทีละช่องได้เฉพาะ Shopee — ร้านอื่นส่งข้อมูลจำเพาะจากระบบไม่ได้อยู่แล้ว) · ปุ่มล่างสรุปจำนวน แล้วค่อยถามยืนยัน
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useBannedWords, WordHitsBanner } from "./banned-words-check";
import { findBannedWords, type WordHit } from "@/lib/banned-words";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ImageLightbox, type LightboxImage } from "@/components/image-lightbox";
import { PushOpenGearButton, usePushOpen } from "@/components/push-open";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { sanitizeRichHtml } from "@/lib/sanitize-html";
import { DRIFT_LABEL, SLOT_KEYS, descImages, descLines, lineDiff, looksHtml, type AttrField, type DriftItem, type DriftKey, type RowKeepKey, type SlotKey, type VariantTableRow } from "@/lib/platform-listing-drift";
import { useT } from "@/components/i18n";
import { MoneyInput } from "@/components/money-input";

type Check = { listing_id: string; platform_code: string; items: DriftItem[]; issues: DriftKey[]; checked_at: string; external_product_id?: string | null; shop_ref?: string | null; listing_status?: string | null };
/** ชื่อร้านสั้น (แจ้งผลของตัวเปิดหน้าให้เช็ก) */
const SHOP_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };
type Call = { url: string; body: Record<string, unknown>; label: string };
type Step = { label: string; state: "wait" | "run" | "ok" | "fail"; error?: string; warnings?: string[] };
/** คำเตือนจากร้านที่ต้องรีบดู (โชว์กรอบแดงใหญ่ + แจ้งผลมุมจอ) */
const URGENT = /ถูกสร้างใหม่|BigSeller ด่วน|structure/i;

const REVIEW_NOTE: Record<string, [string, string]> = {
  tiktok: ["TikTok: ส่งชื่อ/รูป/รายละเอียด/ชื่อตัวเลือก แล้ว TikTok ต้องตรวจใหม่ (ปกติไม่เกิน 1 วัน) ระหว่างนั้นร้านยังขายของเดิม · ราคามีผลทันที · ส่งหลายเรื่องพร้อมกัน = ตรวจรอบเดียว", "TikTok: title/images/description/option names go through TikTok review again (usually within a day); the shop keeps selling the old version meanwhile · prices apply immediately"],
  lazada: ["Lazada: แก้ชื่อ/รูป/รายละเอียดแล้วอาจต้องรอ Lazada ตรวจ (Pending QC) · ราคามีผลทันที", "Lazada: title/image/description edits may wait for Lazada QC · prices apply immediately"],
};
/** เรื่องรูป: "บอกไม่ได้" ก็ส่งครั้งแรกได้ (ระบบจำชุดที่ส่งไว้เทียบรอบหน้า) */
const FIRST_SEND: DriftKey[] = ["images", "desc_images", "variant_images"];
const canTick = (it: DriftItem) => it.sendable && (it.state === "diff" || (FIRST_SEND.includes(it.key) && it.state === "unknown"));
/** "ยึดร้าน" ทั้งเรื่อง (ลงร่างของร้านนี้ · ย้อนได้) — ตรงกับ ADOPT_KEYS ฝั่งเซิร์ฟเวอร์ */
const ADOPT_IN_DIALOG: DriftKey[] = ["title", "description", "attrs"];
/** ร้านที่เก็บชื่อสีแยกร้านในร่างได้ (ไม่มี = "ใช้ของร้าน" ต้องแก้ที่ SKU กลาง) */
const OPT_DRAFT_SHOPS = ["shopee", "lazada"];
/** ร้านที่มีราคาแยกร้านในระบบ (ร่าง) — "ใช้ราคาของร้าน" บันทึกลงระบบได้ (ตรงกับ PRICE_DRAFT_EXTRA ฝั่งเซิร์ฟเวอร์) */
const PRICE_DRAFT_SHOPS = ["shopee", "lazada"];
/** เรื่องที่เลือกทีละแถวในตารางตัวเลือก */
const ROW_KEYS: RowKeepKey[] = ["price", "options", "variant_images"];
type Side = "shop" | "sys";
type RowPick = Record<RowKeepKey, Record<string, Side>>;
const NO_PICK: RowPick = { price: {}, options: {}, variant_images: {} };
type Look = "same" | "diff" | "unknown";
type SlotPick = Record<SlotKey, Record<number, Side>>;
const NO_SLOT: SlotPick = { images: {}, desc_images: {} };
/**
 * สลับ/แทนรูปทีละช่อง (เจ้าของเลือก 2026-12-18 แบบ B): ช่อง → รูปที่จะใส่ (รูปร้าน/รูประบบ ช่องไหนก็ได้)
 * s="shop" และ i = ช่องเดิม = คงรูปบนร้านไว้ (eq = รูประบบช่องที่หน้าตาเหมือน จาก "จับคู่ตามหน้าตา")
 */
/** + prev = รูปบนร้านก่อนส่งครั้งล่าสุด (ใส่รูปเดิมกลับ) · none = เอาช่องนี้ออก (2026-12-18 รอบต่อยอด) */
type SlotSrc = { s: Side | "prev" | "none"; i: number; eq?: number };
type SlotArr = Record<SlotKey, Record<number, SlotSrc>>;
const NO_ARR: SlotArr = { images: {}, desc_images: {} };
const NO_HIST: Record<SlotKey, { arr: Record<number, SlotSrc>; pick: Record<number, Side> }[]> = { images: [], desc_images: [] };
const isKeep = (x: SlotSrc | undefined, i: number) => !!x && x.s === "shop" && x.i === i;
/** วางรูปลงช่อง (แก้ arr/pick ที่ส่งมา): รูประบบช่องเดียวกัน = ส่งตามระบบ · รูปร้านช่องเดียวกัน = คงของร้าน · อื่น ๆ = ส่งรูปที่เลือก */
function placeSlot(arr: Record<number, SlotSrc>, pick: Record<number, Side>, at: number, src: SlotSrc) {
  if (src.s === "sys" && src.i === at) { delete arr[at]; pick[at] = "sys"; }
  else if (isKeep(src, at)) { arr[at] = src; delete pick[at]; }
  else { arr[at] = { s: src.s, i: src.i }; pick[at] = "sys"; }
}
/** สิ่งที่จะทำ 1 ครั้ง: ฝั่งที่เลือกทีละแถว/ช่อง/ช่องข้อมูลจำเพาะ + เรื่องที่ยึดทั้งเรื่อง (sys = ส่ง · adopt = ดึงเข้าระบบ) + ราคาที่พิมพ์เอง */
type Plan = { row: RowPick; slot: SlotPick; arr: SlotArr; plain: DriftKey[]; adopt: DriftKey[]; attr: Record<string, Side>; prices: Record<string, number> };
/** ร้านที่มีรูปตัวเลือกแยกร้านในร่าง (ไม่มี = ดึงรูปเข้าระบบต้องแก้ที่ระบบกลาง) */
const VIMG_DRAFT_SHOPS = ["shopee", "lazada"];

export function MatchSystemDialog({ open, listingId, shopName, canPublish, onClose, onChanged, onSent, footerExtra, presetSysUrls, onApplyOthers }: {
  open: boolean;
  listingId: string | null;
  shopName: string;
  canPublish: boolean;
  onClose: () => void;
  /** ตรวจใหม่/ส่งแล้ว → ผลล่าสุด (ให้หน้าที่เรียกอัปเดตป้าย) */
  onChanged?: (check: Check) => void;
  /** ส่งขึ้นร้านไปแล้ว (สำเร็จทั้งหมดหรือบางส่วน) */
  onSent?: () => void;
  /** ปุ่มเพิ่มท้ายหน้าต่าง (เช่น "ถัดไป" ในคิวของเช็กข้ามร้าน / อัปเดตทั้งหมด) */
  footerExtra?: React.ReactNode;
  /**
   * เปิดมาพร้อมชุดรูประบบจากร้านอื่น ("ใช้ชุดนี้กับร้านอื่นด้วย" 2026-12-18) — ลิงก์รูประบบเรียงตามลำดับต่อเรื่อง
   * จับคู่ด้วยลิงก์ (ไม่ใช่ลำดับ) เพราะรูปในระบบของแต่ละร้านอาจต่างกัน (ร่างแยกร้าน) · ร้านนี้ไม่มีรูปไหน = ข้ามรูปนั้น
   */
  presetSysUrls?: Partial<Record<SlotKey, string[]>> | null;
  /** กด "ใช้ชุดนี้กับร้านอื่นด้วย" (ลิงก์รูประบบเรียงตามแถว "หลังส่ง") */
  onApplyOthers?: (key: SlotKey, urls: string[]) => void;
}) {
  const toast = useToast();
  const pushOpen = usePushOpen();
  const { can } = useAuth();
  const canEdit = can("products.platforms.edit");
  const canProd = can("products.edit");
  const t = useT();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [sending, setSending] = useState(false);
  /** เรื่องที่กางอยู่ */
  const [openKeys, setOpenKeys] = useState<Set<DriftKey>>(new Set());
  /** ยึดฝั่งไหน ทั้งเรื่อง (ไม่มี = ข้าม) — เจ้าของ 2026-12-15: ทุกเรื่องเริ่มที่ข้าม */
  const [whole, setWhole] = useState<Partial<Record<DriftKey, Side>>>({});
  /** ข้อมูลจำเพาะทีละช่อง (รหัสช่อง → ฝั่ง) */
  const [attrPick, setAttrPick] = useState<Record<string, Side>>({});
  /** ราคา / ชื่อตัวเลือก / รูปตัวเลือก ทีละแถว — ค่าเริ่มไม่เลือก */
  const [rowPick, setRowPick] = useState<RowPick>(NO_PICK);
  /** ราคา "ใช้ของร้าน" → บันทึกเป็นราคาของร้านนี้ในระบบด้วย (Shopee/Lazada · ไม่ติ๊ก = จำไว้เฉย ๆ) */
  const [priceToSys, setPriceToSys] = useState(true);
  /** ยืนยันก่อนทำ — ปุ่มเดียวรวมทุกอย่าง */
  const [ask, setAsk] = useState<Plan | null>(null);
  /** ราคาที่พิมพ์เอง { รหัส: บาท } */
  const [priceEdit, setPriceEdit] = useState<Record<string, number>>({});
  /** ผลเทียบหน้าตารูปตัวเลือก (รหัส → same/diff/unknown) · null = ยังไม่เทียบ */
  const [looks, setLooks] = useState<Record<string, Look> | null>(null);
  const [lookBusy, setLookBusy] = useState(false);
  /** รูปหลัก/รูปในรายละเอียด: ฝั่งที่เลือกทีละช่อง · ผลเทียบหน้าตาทีละช่อง · ร้านนี้ส่งทีละช่องได้ไหม */
  const [slotPick, setSlotPick] = useState<SlotPick>(NO_SLOT);
  const [slotLooks, setSlotLooks] = useState<Record<SlotKey, Look[]> | null>(null);
  const [slotable, setSlotable] = useState<Record<SlotKey, boolean>>({ images: true, desc_images: true });
  /** สลับ/แทนรูปทีละช่อง + ประวัติไว้ย้อน · บันทึกลำดับเข้าระบบด้วยไหม (ร่างของร้านนี้) · กำลังจับคู่ตามหน้าตา */
  const [slotArr, setSlotArr] = useState<SlotArr>(NO_ARR);
  const [arrHist, setArrHist] = useState(NO_HIST);
  const [orderToSys, setOrderToSys] = useState(false);
  /** รูปบนร้านก่อนส่งรูปครั้งล่าสุด (ปุ่ม "ใส่รูปเดิมกลับ") · ชุดรูปจากร้านอื่นเติมแล้วหรือยัง (ต่อการเปิด) */
  const [slotPrev, setSlotPrev] = useState<Partial<Record<SlotKey, { urls: string[]; at: string }>>>({});
  const presetDone = useRef<string | null>(null);
  const [matchBusy, setMatchBusy] = useState<SlotKey | null>(null);
  /** รูปที่ดึงจากร้าน ใช้กับทุกร้าน (แทนรูปเดิมในระบบกลาง) · ค่าเริ่ม = เฉพาะร่างของร้านนี้ */
  const [imgCentral, setImgCentral] = useState(false);
  /** รูปตัวเลือก "ใช้ของร้าน" = ดึงรูปเข้าระบบ (ไม่ติ๊ก = จำไว้เฉย ๆ) */
  const [vimgToSys, setVimgToSys] = useState(true);
  /** ใช้ชื่อร้านกับทุกร้าน (แก้ Color Th ของ SKU กลาง · ต้องมีสิทธิ์แก้สินค้า) */
  const [optCentral, setOptCentral] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // คำต้องห้าม (2026-12-01 ข้อ 8, 10): เช็กชื่อ/รายละเอียดที่จะส่ง · คำที่ร้านแบน = ถามก่อนส่ง
  const words = useBannedWords(open);

  // 🐛 2026-11-21: เก็บ onChanged ไว้ใน ref · โหลดใหม่เฉพาะตอนเปิด/เปลี่ยนรายการ (กันโหลดวนไม่จบ)
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const clearPicks = useCallback(() => {
    setWhole({}); setAttrPick({}); setRowPick(NO_PICK); setSlotPick(NO_SLOT); setPriceEdit({});
    setSlotArr(NO_ARR); setArrHist(NO_HIST);
  }, []);
  const apply = useCallback((c: Check) => {
    setCheck(c);
    // เจ้าของ 2026-12-14 / 2026-12-15: ค่าเริ่มไม่เลือกอะไรเลย (ทุกเรื่อง = ข้าม) — ดูแล้วเลือกเอง
    clearPicks();
    onChangedRef.current?.(c);
  }, [clearPicks]);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    if (!listingId) return;
    const my = ++loadSeq.current;
    setLoading(true); setError(null); setSteps(null);
    try {
      const j = await apiFetch(`/api/platform-catalog/drift?listing_id=${encodeURIComponent(listingId)}`).then((r) => r.json());
      if (my !== loadSeq.current) return;
      if (j.error || !j.check) throw new Error(j.error || "ตรวจไม่สำเร็จ");
      apply(j.check as Check);
    } catch (e) { if (my === loadSeq.current) { setError((e as Error).message); setCheck(null); } }
    finally { if (my === loadSeq.current) setLoading(false); }
  }, [listingId, apply]);
  useEffect(() => { if (open) void load(); else { setCheck(null); setSteps(null); setError(null); setLooks(null); setSlotLooks(null); setOpenKeys(new Set()); setSlotPrev({}); } }, [open, load]);
  // เทียบหน้าตารูป (ดึงรูปทั้ง 2 ฝั่ง · ช้ากว่าตรวจปกติ → ทำแยกหลังเปิด ไม่บังหน้า)
  const hasTable = !!check?.items.some((i) => (i.key === "options" && (i.table?.length ?? 0) > 0 && i.table!.some((r) => r.shop?.image && r.sys.image))
    || ((i.key === "images" || i.key === "desc_images") && (i.media?.before.length ?? 0) > 0 && (i.media?.after.length ?? 0) > 0));
  const lookCheckAt = useRef<string | null>(null);   // ผลตรวจที่มาจากการเทียบหน้าตารูปเอง — ไม่ต้องเทียบซ้ำ
  useEffect(() => {
    if (!open || !listingId || !hasTable) return;
    if (check?.checked_at && check.checked_at === lookCheckAt.current) return;
    let alive = true;
    setLookBusy(true);
    apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "image_look", listing_id: listingId }) })
      .then((r) => r.json()).then((j) => {
        if (!alive) return;
        setLooks((j?.looks ?? {}) as Record<string, Look>);
        if (j?.slots) setSlotLooks(j.slots as Record<SlotKey, Look[]>);
        if (j?.slotable) setSlotable(j.slotable as Record<SlotKey, boolean>);
        setSlotPrev((j?.prev ?? {}) as Partial<Record<SlotKey, { urls: string[]; at: string }>>);
        // รูปที่หน้าตาเหมือนกันจริง ระบบจำว่าตรงแล้ว → ผลตรวจใหม่ (ไม่ล้างที่เลือกไว้) + ป้ายบนแถวร้านเปลี่ยนตาม
        if (j?.check) { lookCheckAt.current = (j.check as Check).checked_at; setCheck(j.check as Check); onChangedRef.current?.(j.check as Check); }
      })
      .catch(() => { if (alive) { setLooks({}); setSlotLooks({ images: [], desc_images: [] }); } })
      .finally(() => { if (alive) setLookBusy(false); });
    return () => { alive = false; };
  }, [open, listingId, hasTable, check?.checked_at]);

  const items = check?.items ?? [];
  const diffN = items.filter((i) => i.state === "diff").length;
  const canPriceToSys = !!check && PRICE_DRAFT_SHOPS.includes(check.platform_code) && canEdit;
  const imgCentralOn = imgCentral && canProd;
  const optCentralOn = optCentral && canProd;
  /** รูปตัวเลือก TikTok/LINE ไม่มีรูปแยกร้าน → ดึงเข้าระบบได้เฉพาะแบบทุกร้าน */
  const vimgNeedCentral = !!check && !VIMG_DRAFT_SHOPS.includes(check.platform_code);
  const optTable = items.find((i) => i.key === "options")?.table ?? [];
  const itemOf = (k: DriftKey) => items.find((i) => i.key === k);
  /** ส่งรูปช่องที่เลือกแล้ว บนร้านจะตรงระบบครบทุกช่องไหม (ครบ = จำว่าส่งแล้ว · ไม่ครบ = ยังเตือนต่อ) */
  const slotN = (k: SlotKey) => { const it = itemOf(k); return Math.max(it?.media?.before.length ?? 0, it?.media?.after.length ?? 0); };
  const slotFull = (k: SlotKey, sp: SlotPick, arr: SlotArr = NO_ARR) => {
    if (!slotable[k]) return true;
    for (let i = 0; i < slotN(k); i++) if (sp[k][i] !== "sys" && slotLooks?.[k]?.[i] !== "same" && !isKeep(arr[k][i], i)) return false;
    return true;
  };
  /** ราคา: แถวเดียวผิดกติการ้าน อย่าล็อกทั้งเรื่อง — เลือกทีละแถว/พิมพ์เองได้ ส่งจริงตรวจเฉพาะแถวที่เลือก */
  const priceItem = itemOf("price");
  const priceOpen = !!priceItem && canPublish && !priceItem.ignored && (priceItem.sendable || (priceItem.state === "diff" && !!priceItem.cannot));
  /** แถวที่ยังต่าง (ไม่นับแถวที่จำไว้ว่าใช้ของร้าน) */
  const rowDiff = (k: RowKeepKey) => optTable.filter((r) => r.shop && !r.unmatched && !(k === "price" ? r.kept?.price : k === "options" ? r.kept?.name : r.kept?.image)
    && (k === "price" ? r.priceDiff : k === "options" ? r.nameDiff : r.imageMissing || (!!r.shop.image && !r.sys.image) || looks?.[r.code.trim().toUpperCase()] === "diff")).map((r) => r.code);
  const slotDiff = (k: SlotKey) => { const n = slotN(k); const lk = slotLooks?.[k]; return Array.from({ length: n }, (_, i) => i).filter((i) => !lk || lk[i] !== "same"); };

  /** เรื่องนี้เลือกทีละรายการไหม (rows = ตารางตัวเลือก · slots = รูปทีละช่อง · attrs = ข้อมูลจำเพาะทีละช่อง · null = ทั้งเรื่อง) */
  const perOf = (it: DriftItem): "rows" | "slots" | "attrs" | null =>
    ROW_KEYS.includes(it.key as RowKeepKey) ? (optTable.length ? "rows" : null)
    : SLOT_KEYS.includes(it.key as SlotKey) ? (it.media && (it.media.before.length || it.media.after.length) ? "slots" : null)
    : it.key === "attrs" ? (it.fields?.length ? "attrs" : null) : null;
  /** ยึดระบบ (ส่งขึ้นร้าน) ได้ไหม */
  const canSysOf = (it: DriftItem) => canPublish && !it.ignored && (canTick(it) || (it.key === "price" && priceOpen));
  /** ยึดร้าน ทั้งเรื่อง/ทีละช่องข้อมูลจำเพาะ ได้ไหม */
  const canAdoptOf = (it: DriftItem) => canEdit && !it.ignored && it.state === "diff" && ADOPT_IN_DIALOG.includes(it.key) && (it.key !== "attrs" || check?.platform_code === "shopee");

  /** สรุปจากฝั่งที่เลือก (ใช้ทั้งหน้าจอ และตอนทำจริงตาม Plan) */
  const derive = (pl: Plan) => {
    const codesOf = (k: RowKeepKey, v: Side) => Object.entries(pl.row[k]).filter(([, x]) => x === v).map(([c]) => c);
    const slotIdx = (k: SlotKey, v: Side) => Object.entries(pl.slot[k]).filter(([, x]) => x === v).map(([i]) => Number(i)).sort((a, b) => a - b);
    const attrIds = (v: Side) => Object.entries(pl.attr).filter(([, x]) => x === v).map(([id]) => id);
    const shopCodes = codesOf("options", "shop");
    const priceShop = codesOf("price", "shop"), vimgShop = codesOf("variant_images", "shop");
    const typed = Object.keys(pl.prices);
    const attrSys = attrIds("sys"), attrShop = attrIds("shop");
    const imgShopN = slotIdx("images", "shop").length + slotIdx("desc_images", "shop").length;
    const vimgAdopt = vimgShop.length > 0 && vimgToSys && canEdit && (!vimgNeedCentral || imgCentralOn);
    /** ติ๊ก "บันทึกลำดับนี้เข้าระบบด้วย" = เรื่องรูปที่จัดลำดับไว้ (ร่างของร้านนี้) */
    //   เฉพาะรูปหลัก — รูปในรายละเอียดเทียบกับรูป Description ของสินค้า (ไม่ใช่ร่างร้าน) บันทึกร่างไปก็ไม่เห็นผล
    //   ใส่รูปเดิมกลับ (prev) = รูปนั้นไม่ใช่รูปของสินค้า → ไม่บันทึกลำดับเรื่องนั้น
    const orderKeys = orderToSys && canEdit ? SLOT_KEYS.filter((k) => k === "images" && slotable[k] && Object.keys(pl.arr[k]).length > 0 && !Object.values(pl.arr[k]).some((x) => x.s === "prev")) : [];
    const shopN = shopCodes.length + priceShop.length + vimgShop.length + imgShopN + pl.adopt.length + attrShop.length + orderKeys.length;
    const keys = [...new Set<DriftKey>([
      ...pl.plain,
      ...ROW_KEYS.filter((k) => codesOf(k, "sys").length > 0 || (k === "price" && typed.length > 0)),
      ...SLOT_KEYS.filter((k) => slotIdx(k, "sys").length > 0),
      ...(attrSys.length ? (["attrs"] as DriftKey[]) : []),
    ])];
    const sysN = pl.plain.length + ROW_KEYS.reduce((n, k) => n + (k === "price" ? new Set([...codesOf(k, "sys"), ...typed]).size : codesOf(k, "sys").length), 0)
      + SLOT_KEYS.reduce((n, k) => n + slotIdx(k, "sys").length, 0) + attrSys.length;
    return { codesOf, slotIdx, shopCodes, priceShop, vimgShop, typed, attrSys, attrShop, imgShopN, vimgAdopt, shopN, sysN, keys, orderKeys };
  };
  const curPlan = (): Plan => ({
    row: rowPick, slot: slotPick, arr: slotArr, attr: attrPick, prices: priceEdit,
    plain: (Object.entries(whole) as [DriftKey, Side][]).filter(([, v]) => v === "sys").map(([k]) => k),
    adopt: (Object.entries(whole) as [DriftKey, Side][]).filter(([, v]) => v === "shop").map(([k]) => k),
  });
  const D = derive(curPlan());

  /** "เลือกยึดระบบทุกเรื่องที่ต่าง" — แค่เลือกให้ (ยังไม่ส่ง) · ไม่รวมเรื่องที่มีคำเตือน "ตรวจก่อนส่ง" */
  const fillAllSys = () => {
    const nw = { ...whole }; const nr: RowPick = { price: { ...rowPick.price }, options: { ...rowPick.options }, variant_images: { ...rowPick.variant_images } };
    const ns: SlotPick = { images: { ...slotPick.images }, desc_images: { ...slotPick.desc_images } }; const na = { ...attrPick };
    for (const it of items) {
      if (it.state !== "diff" || !canSysOf(it) || it.note?.startsWith("ตรวจก่อนส่ง")) continue;
      const per = perOf(it);
      if (per === "rows") { const k = it.key as RowKeepKey; for (const c of rowDiff(k)) if (!nr[k][c] && !(k === "price" && priceEdit[c] != null)) nr[k][c] = "sys"; }
      else if (per === "slots") { const k = it.key as SlotKey; for (const i of (slotable[k] ? slotDiff(k) : Array.from({ length: slotN(k) }, (_, x) => x))) if (!ns[k][i]) ns[k][i] = "sys"; }
      else if (per === "attrs") { for (const f of it.fields ?? []) if (!f.same && !na[f.id]) na[f.id] = "sys"; }
      else if (!nw[it.key]) nw[it.key] = "sys";
    }
    setWhole(nw); setRowPick(nr); setSlotPick(ns); setAttrPick(na);
  };
  const excludedAll = items.filter((i) => canTick(i) && i.note?.startsWith("ตรวจก่อนส่ง")).map((i) => DRIFT_LABEL[i.key]);

  const pickSlot = (k: SlotKey, idx: number[], v: Side | null) => {
    const m = { ...slotPick[k] }; const gone: number[] = [];
    for (const i of idx) { if (v == null || (idx.length === 1 && m[i] === v)) { delete m[i]; gone.push(i); } else m[i] = v; }
    setSlotPick((p) => ({ ...p, [k]: m }));
    // เลิกส่งช่องนั้น / เลือกใช้รูปร้าน = ทิ้งการสลับ/แทนของช่องนั้น
    const drop = v === "shop" ? idx : gone;
    if (drop.some((i) => slotArr[k][i])) setSlotArr((a) => { const n = { ...a[k] }; for (const i of drop) delete n[i]; return { ...a, [k]: n }; });
  };
  /** สลับ/แทนรูปทีละช่อง (2026-12-18 แบบ B) — เก็บสถานะก่อนแก้ไว้ย้อน (สูงสุด 30 ครั้ง) */
  const arrEdit = (k: SlotKey, fn: (arr: Record<number, SlotSrc>, pick: Record<number, Side>) => void) => {
    const arr = { ...slotArr[k] }, pick = { ...slotPick[k] };
    setArrHist((h) => ({ ...h, [k]: [...h[k].slice(-29), { arr: slotArr[k], pick: slotPick[k] }] }));
    fn(arr, pick);
    setSlotArr((a) => ({ ...a, [k]: arr })); setSlotPick((p) => ({ ...p, [k]: pick }));
  };
  const arrangeSlot = (k: SlotKey, at: number, src: SlotSrc) => arrEdit(k, (arr, pick) => placeSlot(arr, pick, at, src));
  const swapSlots = (k: SlotKey, a: number, b: number) => arrEdit(k, (arr, pick) => {
    const sa = arr[a] ?? { s: "sys" as Side, i: a }, sb = arr[b] ?? { s: "sys" as Side, i: b };
    placeSlot(arr, pick, a, sb); placeSlot(arr, pick, b, sa);
  });
  const undoArr = (k: SlotKey) => {
    const last = arrHist[k][arrHist[k].length - 1];
    if (!last) return;
    setArrHist((h) => ({ ...h, [k]: h[k].slice(0, -1) }));
    setSlotArr((a) => ({ ...a, [k]: last.arr })); setSlotPick((p) => ({ ...p, [k]: last.pick }));
  };
  /** ใส่รูปเดิมกลับ (2026-12-18): ทุกช่อง = รูปบนร้านก่อนส่งครั้งล่าสุด · ช่องที่เกิน = เอาออก */
  const restorePrev = (k: SlotKey) => {
    const p = slotPrev[k]; if (!p?.urls.length) return;
    const n = Math.max(slotN(k), p.urls.length);
    arrEdit(k, (arr, pick) => {
      for (const key of Object.keys(arr)) delete arr[Number(key)];
      for (let i = 0; i < n; i++) placeSlot(arr, pick, i, i < p.urls.length ? { s: "prev", i } : { s: "none", i: 0 });
    });
  };
  /** ชุดรูปจากร้านอื่น: วางรูประบบตามลิงก์ · ช่องที่เกิน = เอาออก */
  const applySysUrls = (k: SlotKey, urls: string[]) => {
    const after = itemOf(k)?.media?.after ?? [];
    const order = urls.map((u) => after.indexOf(u)).filter((j) => j >= 0);
    if (!order.length) return false;
    const n = Math.max(slotN(k), order.length);
    arrEdit(k, (arr, pick) => {
      for (const key of Object.keys(arr)) delete arr[Number(key)];
      for (let i = 0; i < n; i++) placeSlot(arr, pick, i, i < order.length ? { s: "sys", i: order[i] } : { s: "none", i: 0 });
    });
    return true;
  };
  // ชุดรูปจากร้านอื่น: เติมครั้งเดียวต่อการเปิด เมื่อผลตรวจมาแล้ว (ยังไม่ส่ง — ต้องกดยืนยันเหมือนเดิม)
  useEffect(() => {
    if (!open) { presetDone.current = null; return; }
    if (!presetSysUrls || !listingId || !check || presetDone.current === listingId) return;
    presetDone.current = listingId;
    const done = SLOT_KEYS.filter((k) => slotable[k] && (presetSysUrls[k]?.length ?? 0) > 0 && applySysUrls(k, presetSysUrls[k]!));
    if (done.length) {
      setOpenKeys((s) => new Set([...s, ...(done as DriftKey[])]));
      toast.info(t("ใส่ชุดรูปจากร้านก่อนหน้าให้แล้ว — ตรวจแล้วกดส่ง", "Filled in the image set from the previous shop — check, then send"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presetSysUrls, listingId, check]);
  /** จับคู่ตามหน้าตา (ข้อ 1): ช่องบนร้านที่มีรูประบบหน้าตาเหมือน = คงของร้าน · ช่องที่เหลือ = ใส่รูประบบที่ยังไม่ได้ใช้ตามลำดับ */
  const autoMatch = async (k: SlotKey) => {
    const media = itemOf(k)?.media;
    if (!listingId || !media) return;
    setMatchBusy(k);
    try {
      const j = await postDrift({ action: "image_match" }) as { match?: Record<SlotKey, (number | null)[]> | null };
      const m = j.match?.[k] ?? [];
      const n = Math.max(media.before.length, media.after.length);
      const used = new Set(m.filter((x): x is number => x != null));
      if (!used.size) { toast.info(t("ไม่เจอรูปที่หน้าตาเหมือนกันระหว่างร้านกับระบบ — เลือกเองทีละช่องได้", "No look-alike images found — pick slot by slot instead")); return; }
      const left = media.after.map((_, x) => x).filter((x) => !used.has(x));
      let kept = 0, placed = 0;
      arrEdit(k, (arr, pick) => {
        for (const key of Object.keys(arr)) delete arr[Number(key)];
        for (let i = 0; i < n; i++) {
          const eq = m[i];
          if (eq != null) { placeSlot(arr, pick, i, { s: "shop", i, eq }); kept++; }
          else if (left.length) { placeSlot(arr, pick, i, { s: "sys", i: left.shift()! }); placed++; }
        }
      });
      toast.success(t(`จับคู่ได้ ${kept} ช่อง (คงรูปบนร้าน)${placed ? ` · ใส่รูประบบที่เหลือ ${placed} ช่อง` : ""} — ตรวจแล้วกดส่งได้ · กด “ย้อน” ถ้าไม่ถูก`, `Matched ${kept} slots${placed ? ` · filled ${placed} with remaining system images` : ""} — check, then send · “Undo” if wrong`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setMatchBusy(null); }
  };
  /** เลือกฝั่งทีละแถว · v null = ไม่เลือก (กดซ้ำ = ยกเลิก) */
  const pickRow = (key: RowKeepKey, codes: string[], v: Side | null) => setRowPick((p) => {
    const m = { ...p[key] };
    for (const c of codes) { if (v == null || (codes.length === 1 && m[c] === v)) delete m[c]; else m[c] = v; }
    return { ...p, [key]: m };
  });
  const pickAttr = (ids: string[], v: Side | null) => setAttrPick((p) => {
    const m = { ...p };
    for (const id of ids) { if (v == null || (ids.length === 1 && m[id] === v)) delete m[id]; else m[id] = v; }
    return m;
  });
  /** ทั้งเรื่อง: กดปุ่มเดิมซ้ำ = กลับเป็นข้าม */
  const pickWhole = (k: DriftKey, v: Side | null) => setWhole((w) => { const n = { ...w }; if (v == null || n[k] === v) delete n[k]; else n[k] = v; return n; });

  // คำที่ร้านแบน: เช็กชื่อ/รายละเอียดที่ยังไม่ตรง
  const wordHits = useMemo<WordHit[]>(() => {
    if (!check || !words.length) return [];
    const out: WordHit[] = [];
    for (const k of ["title", "description"] as const) {
      const it = (check.items ?? []).find((i) => i.key === k);
      if (!it || it.state !== "diff") continue;
      out.push(...findBannedWords(k === "title" ? it.after : (it.text?.after ?? it.after), words, check.platform_code, k === "title" ? "ชื่อ" : "รายละเอียด"));
    }
    return out;
  }, [check, words]);
  const banHitsOf = (keys: DriftKey[]) => wordHits.filter((h) => h.kind === "ban" && ((h.where === "ชื่อ" && keys.includes("title")) || (h.where === "รายละเอียด" && keys.includes("description"))));

  const postDrift = async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ listing_id: listingId, ...body }) });
    const j = await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    return j as { check?: Check | null; before?: unknown; changed?: { code: string; name: string }[]; warnings?: string[] };
  };
  /** ถือว่าตรงแล้ว (จำไว้จนกว่าฝั่งร้านหรือระบบเปลี่ยน) / เลิกจำ */
  const setIgnore = async (key: DriftKey, on: boolean) => {
    setBusyKey(`ig-${key}`);
    try {
      const j = await postDrift({ action: on ? "ignore" : "unignore", key });
      if (j.check) apply(j.check);
      if (on) toast.undo(t(`จำว่า “${DRIFT_LABEL[key]}” ตรงแล้ว — ถ้าบนร้านหรือในระบบเปลี่ยนอีกจะเตือนใหม่`, `Marked “${DRIFT_LABEL[key]}” as matching — you'll be warned again if either side changes`), () => void setIgnore(key, false), { ms: 8000 });
      else toast.success(t(`เลิกจำ “${DRIFT_LABEL[key]}” แล้ว`, `Stopped ignoring “${DRIFT_LABEL[key]}”`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyKey(null); }
  };
  /** เลิกจำ "ใช้ของร้าน" ของแถวนี้ */
  const unkeep = async (key: RowKeepKey, code: string) => {
    setBusyKey(`uk-${key}-${code}`);
    try { const j = await postDrift({ action: "keep_rows", key, codes: [code], on: false }); if (j.check) apply(j.check); toast.success(t(`เลิกจำ ${code} แล้ว`, `Stopped keeping ${code}`)); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusyKey(null); }
  };
  /** แทนคำต้องห้ามด้วยคำแนะนำ — เขียนลงร่างของร้านนี้ (ร้านอื่นไม่เปลี่ยน) · ย้อนได้ */
  const replaceWords = async () => {
    const keys = [...new Set(wordHits.filter((h) => h.suggestion).map((h) => (h.where === "ชื่อ" ? "title" : "description")))] as DriftKey[];
    setBusyKey("words");
    try {
      for (const key of keys) {
        const j = await postDrift({ action: "replace_words", key }) as { check?: Check | null; before?: unknown; replaced?: string[] };
        if (j.check) apply(j.check);
        const before = j.before;
        toast.undo(t(`แทนคำใน${DRIFT_LABEL[key]}แล้ว: ${(j.replaced ?? []).join(", ")} (ร่างของร้านนี้)`, `Replaced words: ${(j.replaced ?? []).join(", ")} (this shop's draft)`), () => {
          void postDrift({ action: "adopt_undo", key, before }).then((u) => { if (u.check) apply(u.check); toast.success(t("ย้อนกลับแล้ว", "Undone")); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 10000 });
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyKey(null); }
  };

  /** ปุ่มล่าง → หน้ายืนยัน (ทุกครั้ง) */
  const request = (plan: Plan) => {
    const d = derive(plan);
    if (!d.keys.length && !d.shopN) { toast.info(t("ยังไม่ได้เลือกเรื่องไหน — ทุกเรื่องเป็น “ข้าม” อยู่", "Nothing picked yet — everything is on “Skip”")); return; }
    setAsk(plan);
  };

  /** ทำตามแผน (ยืนยันแล้ว): ดึงเข้าระบบก่อน (ย้อนได้) แล้วค่อยส่งขึ้นร้าน */
  const send = async (plan: Plan) => {
    const { codesOf, slotIdx, shopCodes, priceShop, vimgShop, imgShopN, vimgAdopt, typed, attrSys, attrShop, shopN, keys, orderKeys } = derive(plan);
    if (!listingId || !check || (!keys.length && !shopN)) return;
    // เปิดหน้าให้เช็กหลังส่ง (ของกลาง push-open · ตั้งค่าต่อคน ค่าเริ่มต้นปิด) — ต้องเรียกก่อน await (ยังอยู่ในจังหวะกด)
    const session = pushOpen.prepare(keys.length ? [{ code: check.platform_code }] : []);
    let opened = false;
    setSending(true); setSteps(null);
    let last: Check | null = null;
    try {
      // ชื่อตัวเลือก "ของร้าน" → ระบบใช้ชื่อร้าน (ไม่แตะร้าน)
      if (shopCodes.length) {
        const j = await postDrift({ action: "adopt_options", codes: shopCodes, central: optCentralOn });
        last = j.check ?? last;
        (j.warnings ?? []).forEach((w) => toast.warning(w));
        const before = j.before;
        toast.undo(t(`ระบบใช้ชื่อตัวเลือกของร้านแล้ว ${(j.changed ?? []).length} ชื่อ${optCentralOn ? " (แก้ Color Th ที่ SKU กลาง — ทุกร้านเปลี่ยนตาม)" : " (ร่างของร้านนี้)"}`, `Using ${(j.changed ?? []).length} shop option names${optCentralOn ? " (central SKU)" : " (this shop's draft)"}`), () => {
          void postDrift({ action: "adopt_options_undo", before }).then((u) => { if (u.check) apply(u.check); toast.success(t("ย้อนชื่อตัวเลือกแล้ว", "Option names restored")); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 12000 });
      }
      // ยึดร้านทั้งเรื่อง (ชื่อ/รายละเอียด/ข้อมูลจำเพาะ) + ข้อมูลจำเพาะทีละช่อง → ร่างของร้านนี้ · ย้อนได้
      const adoptOne = async (key: DriftKey, fields?: string[]) => {
        const j = await postDrift({ action: "adopt", key, ...(fields ? { fields } : {}) });
        last = j.check ?? last;
        const before = j.before;
        toast.undo(t(`ระบบใช้${DRIFT_LABEL[key]}ของร้านแล้ว${fields ? ` ${fields.length} ช่อง` : ""} (ร่างของร้านนี้ · ร้านอื่นไม่เปลี่ยน)`, `Now using the shop's ${DRIFT_LABEL[key]}${fields ? ` (${fields.length} fields)` : ""} (this shop's draft)`), () => {
          void postDrift({ action: "adopt_undo", key, before }).then((u) => { if (u.check) apply(u.check); toast.success(t("ย้อนกลับแล้ว", "Undone")); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 12000 });
      };
      for (const k of plan.adopt) await adoptOne(k);
      if (attrShop.length && !plan.adopt.includes("attrs")) await adoptOne("attrs", attrShop);
      // ราคา "ใช้ของร้าน": บันทึกเป็นราคาของร้านนี้ในระบบ หรือจำไว้เฉย ๆ
      if (priceShop.length) {
        if (priceToSys && canPriceToSys) {
          const j = await postDrift({ action: "adopt_prices", codes: priceShop }) as { check?: Check | null; before?: unknown; changed?: { code: string; price: number }[] };
          last = j.check ?? last;
          const before = j.before;
          toast.undo(t(`บันทึกราคาของร้านลงระบบแล้ว ${(j.changed ?? []).length} ตัว (ราคาร้านนี้ · Fake/ราคาขายกลางไม่เปลี่ยน)`, `Saved ${(j.changed ?? []).length} shop prices to the system (this shop only)`), () => {
            void postDrift({ action: "adopt_prices_undo", before }).then((u) => { if (u.check) apply(u.check); toast.success(t("ย้อนราคาแล้ว", "Prices restored")); }).catch((e) => toast.error((e as Error).message));
          }, { ms: 12000 });
        } else {
          const j = await postDrift({ action: "keep_rows", key: "price", codes: priceShop, on: true });
          last = j.check ?? last;
          const before = j.before;
          toast.undo(t(`จำว่าใช้ราคาร้าน ${priceShop.length} แถว — ไม่เตือนซ้ำจนกว่าราคาเปลี่ยน`, `Keeping shop price for ${priceShop.length} rows`), () => {
            void postDrift({ action: "keep_rows_undo", key: "price", before }).then((u) => { if (u.check) apply(u.check); }).catch((e) => toast.error((e as Error).message));
          }, { ms: 10000 });
        }
      }
      // รูป "ใช้ของร้าน" → ดึงเข้าคลังรูป + ตั้งเป็นรูปในระบบ (ร่างของร้านนี้ / ทุกร้าน) · ย้อนได้
      const adoptImgs = async (key: SlotKey | "variant_images", picks: (number | string)[], central: boolean) => {
        const j = await postDrift({ action: "adopt_images", key, picks, central }) as { check?: Check | null; before?: unknown; changed?: number; failed?: string[] };
        last = j.check ?? last;
        const before = j.before;
        if (j.failed?.length) toast.warning(t(`ดึงรูปไม่ได้: ${j.failed.join(", ")}`, `Couldn't fetch: ${j.failed.join(", ")}`));
        toast.undo(t(`ดึงรูปร้านเข้าระบบแล้ว ${j.changed ?? 0} รูป (${DRIFT_LABEL[key]}${central ? " · ทุกร้าน" : " · เฉพาะร้านนี้"})`, `Saved ${j.changed ?? 0} shop images to the system (${central ? "all shops" : "this shop"})`), () => {
          void postDrift({ action: "adopt_images_undo", before }).then((u) => { if (u.check) apply(u.check); toast.success(t("คืนรูปเดิมแล้ว", "Images restored")); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 15000 });
      };
      // ลำดับรูปที่จัดไว้ → ร่างของร้านนี้ (ติ๊ก "บันทึกลำดับนี้เข้าระบบด้วย" · 2026-12-18 ข้อ 4) · ตามแถว "หลังส่ง" ที่เห็นบนจอ · ย้อนได้
      //   ทำหลังส่งขึ้นร้านสำเร็จ (ส่งใช้ลำดับระบบเดิม + ที่มาที่เลือก) · ไม่มีอะไรต้องส่ง = ทำเลย
      const saveOrders = async () => { for (const k of orderKeys) {
        const n = slotN(k);
        const order = Array.from({ length: n }, (_, i) => { const x = plan.arr[k][i]; return x ? (isKeep(x, i) && x.eq != null ? ["sys", x.eq] : [x.s, x.i]) : ["sys", i]; });
        const j = await postDrift({ action: "slot_order", key: k, order }) as { check?: Check | null; before?: unknown; failed?: string[] };
        last = j.check ?? last;
        if (j.failed?.length) toast.warning(t(`ดึงรูปไม่ได้: ${j.failed.join(", ")}`, `Couldn't fetch: ${j.failed.join(", ")}`));
        const before = j.before;
        toast.undo(t(`บันทึกลำดับ${DRIFT_LABEL[k]}เข้าระบบแล้ว (ร่างของร้านนี้)`, `Saved the ${DRIFT_LABEL[k]} order to the system (this shop's draft)`), () => {
          void postDrift({ action: "slot_order_undo", before }).then((u) => { if (u.check) apply(u.check); toast.success(t("คืนลำดับรูปเดิมแล้ว", "Image order restored")); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 15000 });
      } };
      for (const k of SLOT_KEYS) { const idx = slotIdx(k, "shop"); if (idx.length) await adoptImgs(k, idx, imgCentralOn); }
      if (vimgShop.length && vimgAdopt) await adoptImgs("variant_images", vimgShop, imgCentralOn || vimgNeedCentral);
      else if (vimgShop.length) {
        const j = await postDrift({ action: "keep_rows", key: "variant_images", codes: vimgShop, on: true });
        last = j.check ?? last;
        const before = j.before;
        toast.undo(t(`จำว่าใช้รูปร้าน ${vimgShop.length} แถว`, `Keeping shop image for ${vimgShop.length} rows`), () => {
          void postDrift({ action: "keep_rows_undo", key: "variant_images", before }).then((u) => { if (u.check) apply(u.check); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 10000 });
      }
      // ราคาที่พิมพ์เอง: Shopee/Lazada บันทึกเป็นราคาของร้านนี้ในระบบก่อน (ย้อนได้) แล้วส่ง · ร้านอื่น = ส่งอย่างเดียว
      const typedMap = Object.fromEntries(typed.map((c) => [c, plan.prices[c]]));
      if (typed.length && canPriceToSys) {
        const j = await postDrift({ action: "set_prices", prices: typedMap }) as { check?: Check | null; before?: unknown; changed?: { code: string; price: number }[] };
        last = j.check ?? last;
        const before = j.before;
        toast.undo(t(`บันทึกราคาที่พิมพ์ลงระบบแล้ว ${(j.changed ?? []).length} ตัว (ราคาร้านนี้)`, `Saved ${(j.changed ?? []).length} typed prices (this shop)`), () => {
          void postDrift({ action: "adopt_prices_undo", before }).then((u) => { if (u.check) apply(u.check); toast.success(t("ย้อนราคาแล้ว", "Prices restored")); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 12000 });
      }
      if (!keys.length) { await saveOrders(); if (last) apply(last); else clearPicks(); toast.success(t("บันทึกลงระบบแล้ว", "Saved to the system")); return; }
      // ส่งขึ้นร้าน: เรื่องที่เลือกทีละรายการ = ส่งเฉพาะรายการนั้น (only/slots) · เรื่องที่ยึดระบบทั้งเรื่อง = ส่งทั้งเรื่อง
      const only: Record<string, string[]> = Object.fromEntries(ROW_KEYS.filter((k) => keys.includes(k) && !plan.plain.includes(k)).map((k) => [k, k === "price" ? [...new Set([...codesOf(k, "sys"), ...typed])] : codesOf(k, "sys")]));
      if (attrSys.length && !plan.plain.includes("attrs")) only.attrs = attrSys;
      const slots = Object.fromEntries(SLOT_KEYS.filter((k) => keys.includes(k) && slotable[k] && !plan.plain.includes(k)).map((k) => [k, slotIdx(k, "sys")]));
      const price_override = typed.length && !canPriceToSys ? typedMap : undefined;
      // ช่องที่สลับ/แทน = ส่งรูปที่เลือก (รูปร้าน = ใช้รูปเดิมบนร้าน ไม่อัปโหลดซ้ำ)
      const slot_map = Object.fromEntries(SLOT_KEYS.filter((k) => slots[k]).map((k) => [k, Object.fromEntries(Object.entries(plan.arr[k]).filter(([i, x]) => !isKeep(x, Number(i))).map(([i, x]) => [i, [x.s, x.i]]))]));
      const b = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "build", listing_id: listingId, keys, only, slots, slot_map, price_override }) }).then((r) => r.json());
      if (b.error) throw new Error(b.error);
      const calls = (b.calls ?? []) as Call[];
      const skipped = (b.skipped ?? []) as { key: DriftKey; reason: string }[];
      if (!calls.length) { toast.info(skipped.length ? t(`ไม่มีอะไรต้องส่ง — ${skipped.map((s) => `${DRIFT_LABEL[s.key]}: ${s.reason}`).join(" · ")}`, `Nothing to send — ${skipped.map((s) => `${DRIFT_LABEL[s.key]}: ${s.reason}`).join(" · ")}`) : t("ไม่มีอะไรต้องส่ง", "Nothing to send")); await load(); return; }
      const st: Step[] = calls.map((c) => ({ label: c.label, state: "wait" }));
      setSteps([...st]);
      let failed = false;
      for (let i = 0; i < calls.length; i++) {
        st[i] = { ...st[i], state: "run" }; setSteps([...st]);
        const r = await apiFetch(calls[i].url, { method: "POST", body: JSON.stringify(calls[i].body) });
        const j = await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }));
        const err = !r.ok || j.ok === false || j.error ? (j.error || (r.status === 409 ? t("มีคนแก้บนร้านระหว่างนี้ — ปิดแล้วเปิดใหม่เพื่อดูข้อมูลล่าสุด", "Someone edited the shop meanwhile — reopen to see the latest") : `HTTP ${r.status}`)) : null;
        const warns = Array.isArray(j.warnings) ? (j.warnings as unknown[]).map(String).filter(Boolean) : [];
        st[i] = { ...st[i], state: err ? "fail" : "ok", error: err ?? undefined, warnings: warns }; setSteps([...st]);
        const urgent = warns.filter((w) => URGENT.test(w));
        if (urgent.length) toast.error(urgent.join(" · "));
        if (err) { failed = true; break; }
      }
      if (!failed && orderKeys.length) { try { await saveOrders(); } catch (e) { toast.error(t(`ส่งขึ้นร้านแล้ว แต่บันทึกลำดับรูปเข้าระบบไม่สำเร็จ: ${(e as Error).message}`, `Sent, but saving the image order failed: ${(e as Error).message}`)); } }
      const doneKeys = failed ? [] : keys.filter((k) => !SLOT_KEYS.includes(k as SlotKey) || slotFull(k as SlotKey, plan.slot, plan.arr));
      if (!failed) clearPicks();
      const m = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "mark", listing_id: listingId, keys: doneKeys }) }).then((r) => r.json()).catch(() => null);
      if (m?.check) apply(m.check as Check); else if (last) apply(last);
      if (st.some((s) => s.state === "ok")) {
        onSent?.();
        // TikTok แก้รูป/รายละเอียด/ชื่อตัวเลือก = ส่งตรวจใหม่ · ปิดขายอยู่ = ลูกค้ายังไม่เห็น
        const status = String(check.listing_status ?? "").toLowerCase();
        const review = check.platform_code === "tiktok" && keys.some((k) => k !== "price");
        session.finish([{
          code: check.platform_code, shopName: SHOP_LABEL[check.platform_code] ?? shopName, productId: check.external_product_id ?? null, label: shopName,
          state: review ? "review" : /unlist|inactive|deactivat/.test(status) ? "hidden" : "live", shopRef: check.shop_ref ?? null,
        }]);
        opened = true;
      }
      if (failed) toast.error(t("ส่งไม่ครบ — ดูรายการที่ไม่สำเร็จในหน้าต่าง", "Not everything was sent — see the failed steps in the window"));
      else toast.success(t(`ส่งขึ้น ${shopName} แล้ว${skipped.length ? ` (ข้าม ${skipped.length} เรื่อง)` : ""}`, `Sent to ${shopName}${skipped.length ? ` (${skipped.length} skipped)` : ""}`));
    } catch (e) { toast.error(t(`ทำไม่สำเร็จ: ${(e as Error).message}`, `Failed: ${(e as Error).message}`)); if (last) apply(last); }
    finally {
      if (!opened) session.finish([]);   // ไม่ได้ส่งอะไรสำเร็จ → ปิดแท็บที่เปิดรอไว้
      setSending(false);
    }
  };

  const reviewNote = check ? REVIEW_NOTE[check.platform_code] : null;
  const sorted = useMemo(() => [...items].sort((a, b) => (a.state === "diff" ? 0 : 1) - (b.state === "diff" ? 0 : 1)), [items]);
  const toggleOpen = (k: DriftKey) => setOpenKeys((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  /** สรุปที่เลือกของเรื่องแบบทีละรายการ: "ร้าน 2 · ระบบ 1 · ข้าม 3" */
  const mixOf = (it: DriftItem, per: "rows" | "slots" | "attrs") => {
    let a = 0, b = 0, n = 0;
    if (per === "rows") { const k = it.key as RowKeepKey; const v = Object.values(rowPick[k]); a = v.filter((x) => x === "shop").length; b = v.filter((x) => x === "sys").length + (k === "price" ? Object.keys(priceEdit).filter((c) => !rowPick.price[c]).length : 0); n = rowDiff(k).length; }
    else if (per === "slots") { const k = it.key as SlotKey; const v = Object.values(slotPick[k]); a = v.filter((x) => x === "shop").length; b = v.filter((x) => x === "sys").length; n = slotDiff(k).length; }
    else { const ids = new Set((it.fields ?? []).filter((f) => !f.same).map((f) => f.id)); const v = Object.entries(attrPick).filter(([id]) => ids.has(id)).map(([, x]) => x); a = v.filter((x) => x === "shop").length; b = v.filter((x) => x === "sys").length; n = ids.size; }
    const skip = Math.max(0, n - a - b);
    return a + b === 0 ? t("ยังไม่เลือก (ข้าม)", "Nothing picked (skip)") : [a ? t(`ร้าน ${a}`, `Shop ${a}`) : "", b ? t(`ระบบ ${b}`, `System ${b}`) : "", skip ? t(`ข้าม ${skip}`, `Skip ${skip}`) : ""].filter(Boolean).join(" · ");
  };
  const ctaText = D.sysN || D.shopN
    ? [D.sysN ? t(`ส่งขึ้นร้าน ${D.sysN} รายการ`, `Send ${D.sysN} to shop`) : "", D.shopN ? t(`ดึงเข้าระบบ ${D.shopN} รายการ`, `Pull ${D.shopN} into system`) : ""].filter(Boolean).join(" · ")
    : t("ยังไม่ได้เลือกเรื่องไหน", "Nothing picked yet");

  return (
    <>
    {ask && (() => {
      const d = derive(ask);
      const bans = banHitsOf(d.keys);
      const sendBits = d.keys.map((k) => {
        if (ask.plain.includes(k)) return `${DRIFT_LABEL[k]} ${t("ทั้งเรื่อง", "(all)")}`;
        if (k === "price") { const n = new Set([...d.codesOf("price", "sys"), ...d.typed]).size; return `${DRIFT_LABEL[k]} ${n} ${t("ตัว", "options")}`; }
        if (ROW_KEYS.includes(k as RowKeepKey)) return `${DRIFT_LABEL[k]} ${d.codesOf(k as RowKeepKey, "sys").length} ${t("ตัว", "options")}`;
        if (SLOT_KEYS.includes(k as SlotKey)) {
          const ix = d.slotIdx(k as SlotKey, "sys");
          const sw = Object.entries(ask.arr[k as SlotKey]).filter(([i, x]) => !isKeep(x, Number(i))).length;
          const base = slotable[k as SlotKey] && ix.length < slotN(k as SlotKey) ? `${DRIFT_LABEL[k]} ${t("ช่อง", "slot")} ${ix.map((i) => i + 1).join(", ")}` : `${DRIFT_LABEL[k]} ${t("ทั้งชุด", "whole set")}`;
          return sw ? `${base} ${t(`(สลับ/แทน ${sw} ช่อง)`, `(${sw} swapped/replaced)`)}` : base;
        }
        if (k === "attrs") return `${DRIFT_LABEL[k]} ${d.attrSys.length} ${t("ช่อง", "fields")}`;
        return DRIFT_LABEL[k];
      });
      const lines = [
        d.keys.length ? t(`ส่งขึ้น ${shopName}: ${sendBits.join(" · ")} (ย้อนจากระบบไม่ได้ — ต้องแก้บนร้านเอง)`, `Send to ${shopName}: ${sendBits.join(" · ")} (can't be undone from here)`) : "",
        ask.adopt.length ? t(`ระบบใช้ค่าของร้าน: ${ask.adopt.map((k) => DRIFT_LABEL[k]).join(", ")} (ร่างของร้านนี้)`, `Use the shop's ${ask.adopt.map((k) => DRIFT_LABEL[k]).join(", ")} (this shop's draft)`) : "",
        d.attrShop.length && !ask.adopt.includes("attrs") ? t(`ข้อมูลจำเพาะ ${d.attrShop.length} ช่อง → ใช้ค่าของร้าน (ร่างของร้านนี้)`, `${d.attrShop.length} spec fields → shop value (this shop's draft)`) : "",
        d.typed.length ? (canPriceToSys ? t(`ราคาที่พิมพ์ ${d.typed.map((c) => `${c} ฿${ask.prices[c]}`).join(", ")} → บันทึกเป็นราคาของร้านนี้ในระบบด้วย`, `Typed prices saved as this shop's price`) : t(`ราคาที่พิมพ์ ${d.typed.map((c) => `${c} ฿${ask.prices[c]}`).join(", ")} → ส่งขึ้นร้านอย่างเดียว (${shopName} ไม่มีราคาแยกร้านในระบบ)`, `Typed prices are sent only`)) : "",
        d.priceShop.length && priceToSys && canPriceToSys ? t(`ราคาร้าน ${d.priceShop.length} ตัว → ราคาของร้านนี้ในระบบ`, `${d.priceShop.length} shop prices → this shop's system price`) : d.priceShop.length ? t(`จำว่าใช้ราคาร้าน ${d.priceShop.length} ตัว`, `Keep ${d.priceShop.length} shop prices`) : "",
        d.shopCodes.length ? t(`ใช้ชื่อตัวเลือกของร้าน ${d.shopCodes.length} ชื่อ${optCentralOn ? " (SKU กลาง — ทุกร้าน)" : " (ร่างร้านนี้)"}`, `Use ${d.shopCodes.length} shop option names`) : "",
        d.orderKeys.length ? t(`บันทึกลำดับรูปที่จัดไว้เข้าระบบ: ${d.orderKeys.map((k) => DRIFT_LABEL[k]).join(", ")} (ร่างของร้านนี้ · ร้านอื่นไม่เปลี่ยน)`, `Save the arranged image order: ${d.orderKeys.map((k) => DRIFT_LABEL[k]).join(", ")} (this shop's draft)`) : "",
        d.imgShopN ? t(`ดึงรูปร้าน ${d.imgShopN} รูปเข้าระบบ${imgCentralOn ? " ทุกร้าน" : " (ร้านนี้)"}`, `Save ${d.imgShopN} shop images`) : "",
        d.vimgShop.length ? (d.vimgAdopt ? t(`ดึงรูปตัวเลือกร้าน ${d.vimgShop.length} ตัวเข้าระบบ`, `Save ${d.vimgShop.length} shop option images`) : t(`จำว่าใช้รูปร้าน ${d.vimgShop.length} ตัว`, `Keep ${d.vimgShop.length} shop images`)) : "",
        bans.length ? t(`⚠ เจอคำที่ร้านแบน ${bans.map((h) => `"${h.word}" (${h.where})`).join(", ")} — ร้านอาจซ่อน/แบนสินค้า`, `⚠ Banned words: ${bans.map((h) => h.word).join(", ")}`) : "",
        d.shopN ? t("ที่ดึงเข้าระบบย้อนได้จากแจ้งผลมุมจอ · รูปเดิมไม่ถูกลบ", "System changes can be undone from the notice · old images are kept") : "",
      ].filter(Boolean);
      return (
        <ConfirmDialog open onClose={() => setAsk(null)} variant={bans.length ? "danger" : undefined}
          onConfirm={() => { const pl = ask; setAsk(null); void send(pl); }}
          title={d.keys.length ? t(`ส่งที่เลือกขึ้น ${shopName}?`, `Send the picked items to ${shopName}?`) : t("ดึงค่าของร้านเข้าระบบ?", "Pull the shop's values into the system?")}
          message={lines.join("\n")}
          confirmText={d.keys.length ? (bans.length ? t("ส่งทั้งที่มีคำนี้", "Send anyway") : t("ส่งเลย", "Send")) : t("ดึงเข้าระบบ", "Pull in")} cancelText={t("กลับไปดู", "Go back")} />
      );
    })()}
    <ERPModal open={open} onClose={() => { if (!sending) onClose(); }} size="xl" closeOnBackdrop={!sending}
      title={t(`ทำให้ ${shopName} กับระบบตรงกัน`, `Make ${shopName} match the system`)}
      description={check
        ? t("ทุกเรื่องเริ่มที่ “ข้าม” ไว้ก่อน ตรวจแล้วค่อยเลือก · ยึดร้าน = ดึงค่าบนร้านเข้าระบบ · ยึดระบบ = ส่งค่าในระบบขึ้นร้าน", "Everything starts on “Skip” · Keep shop = pull the shop's value into the system · Keep system = send the system value to the shop")
        : t("กำลังเทียบข้อมูลบนร้านกับระบบ…", "Comparing the shop with the system…")}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} disabled={loading || sending} className="h-9 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Icon name="refresh" />{t("ตรวจใหม่", "Recheck")}</button>
          {footerExtra}
          <span className="ml-auto" />
          {canPublish && <PushOpenGearButton />}
          <button type="button" onClick={onClose} disabled={sending} className="h-9 px-3 text-sm text-slate-600 hover:underline disabled:opacity-50">{t("ปิด", "Close")}</button>
          {canPublish || canEdit ? (
            <button type="button" onClick={() => request(curPlan())} disabled={(!D.sysN && !D.shopN) || sending || loading}
              className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-black disabled:bg-slate-200 disabled:text-slate-500">
              {sending ? t("กำลังทำ…", "Working…") : ctaText}
            </button>
          ) : <span className="text-xs text-slate-500">{t("ไม่มีสิทธิ์แก้/ส่งขึ้นร้าน — ดูได้อย่างเดียว", "No permission to edit or publish — view only")}</span>}
        </div>
      }>
      {loading && !check ? (
        <div className="py-10 text-center text-sm text-slate-500">{t(`กำลังดึงข้อมูลจาก ${shopName} และสินค้าในระบบ…`, `Loading ${shopName} and the system product…`)}</div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-700">{t("ตรวจไม่สำเร็จ", "Check failed")}: {error}</div>
      ) : check ? (
        <div className="space-y-3 text-sm">
          {items.filter((i) => i.cannot?.startsWith("ห้ามส่ง")).map((i) => (
            <div key={`block-${i.key}`} className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <Icon name="warning" /><span>{DRIFT_LABEL[i.key]}: {i.cannot}</span>
            </div>
          ))}
          {reviewNote && (
            <div className="flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><Icon name="info" /><span>{t(reviewNote[0], reviewNote[1])}</span></div>
          )}
          <WordHitsBanner hits={wordHits} busy={busyKey === "words"} onReplace={canEdit ? () => void replaceWords() : undefined} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>{diffN ? t(`ไม่ตรงกับระบบ ${diffN} เรื่อง`, `${diffN} items differ`) : t("ทุกเรื่องตรงกับระบบแล้ว", "Everything matches")}</span>
            {canPublish && diffN > 0 && !sending && <button type="button" onClick={fillAllSys} className="text-slate-500 underline hover:text-slate-800">{t("เลือกยึดระบบทุกเรื่องที่ต่าง", "Pick “system” for everything that differs")}</button>}
            {(D.sysN > 0 || D.shopN > 0) && !sending && <button type="button" onClick={clearPicks} className="text-slate-500 underline hover:text-slate-800">{t("กลับเป็นข้ามทั้งหมด", "Reset everything to skip")}</button>}
          </div>

          {/* หัวตาราง (PC) */}
          <div className="hidden grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1fr)_16.5rem] gap-4 pb-1 text-xs text-slate-400 sm:grid">
            <span>{t("เรื่อง", "Item")}</span><span>{t("บนร้านตอนนี้", "On the shop now")}</span><span>{t("ในระบบ", "In the system")}</span><span>{t("ยึดฝั่งไหน", "Keep which side")}</span>
          </div>
          <div className="divide-y divide-slate-100 border-y border-slate-100">
            {sorted.map((it) => {
              const per = perOf(it);
              const isDiff = it.state === "diff";
              const isOpen = openKeys.has(it.key);
              const w = whole[it.key];
              const sysOk = canSysOf(it) && !sending, shopOk = canAdoptOf(it) && !sending;
              const choosable = !per && (isDiff || canTick(it)) && !it.ignored;
              const fade = (side: Side) => (!per && w && w !== side ? "text-slate-400 line-through" : "");
              return (
                <div key={it.key}>
                  <div className={`grid grid-cols-1 gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1fr)_16.5rem] sm:items-center ${isDiff ? "" : "text-slate-400"}`}>
                    <button type="button" onClick={() => toggleOpen(it.key)} aria-expanded={isOpen} className={`flex items-center gap-1 text-left font-medium ${isDiff && !it.ignored ? "text-orange-700" : "text-slate-800"}`}>
                      {isDiff && !it.ignored && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" aria-hidden />}
                      <span>{DRIFT_LABEL[it.key]}</span>
                      <span className="text-slate-400"><Icon name={isOpen ? "chevron-up" : "chevron-down"} /></span>
                    </button>
                    <div className={`min-w-0 break-words leading-snug ${isDiff ? "text-slate-700" : ""} ${fade("shop")}`}><span className="mr-1 text-[11px] text-slate-400 sm:hidden">{t("บนร้าน:", "Shop:")}</span>{it.before}</div>
                    <div className={`min-w-0 break-words leading-snug ${isDiff ? "text-slate-700" : ""} ${fade("sys")}`}><span className="mr-1 text-[11px] text-slate-400 sm:hidden">{t("ในระบบ:", "System:")}</span>{it.after}</div>
                    <div className="min-w-0">
                      {it.ignored ? <span className="text-xs text-slate-400">{t("จำไว้ว่าตรงแล้ว", "Marked as matching")}</span>
                        : choosable ? <SideSeg value={w ?? null} canShop={shopOk} canSys={sysOk} onPick={(v) => pickWhole(it.key, v)}
                            shopTip={shopOk ? t("ดึงค่าบนร้านเข้าระบบ (ร่างของร้านนี้ · ย้อนได้)", "Pull the shop value into the system (this shop's draft · undoable)") : t("เรื่องนี้ดึงเข้าระบบจากหน้านี้ไม่ได้", "This item can't be pulled into the system here")}
                            sysTip={sysOk ? t("ส่งค่าในระบบขึ้นร้าน (ถามยืนยันก่อน)", "Send the system value to the shop (asks first)") : (it.cannot || t("ส่งเรื่องนี้ขึ้นร้านไม่ได้", "Can't send this item"))} />
                        : per && (isDiff || canTick(it)) ? <button type="button" onClick={() => toggleOpen(it.key)} className="text-left text-xs text-slate-600">{mixOf(it, per)} <span className="text-slate-400">· {t("กางเลือกรายตัว", "open to pick")}</span></button>
                        : <span className="text-xs text-slate-400">{it.state === "same" ? t("ตรงกันแล้ว", "Matches") : it.summary}</span>}
                    </div>
                  </div>
                  {isOpen && (
                    <div className="mb-3 space-y-2 rounded-lg bg-slate-50 p-3 text-[13px] sm:ml-[10.5rem]">
                      {isDiff && <div className="text-xs text-slate-500">{it.summary}</div>}
                      {it.note && <div className={`text-[11px] ${it.note.startsWith("ตรวจก่อนส่ง") ? "inline-flex items-start gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-amber-800" : "text-slate-500"}`}>{it.note.startsWith("ตรวจก่อนส่ง") && <Icon name="warning" />}{it.note}</div>}
                      {it.cannot && it.state !== "same" && <div className="flex items-start gap-1 text-[11px] text-amber-700"><Icon name="warning" />{it.cannot}{it.key === "price" && priceOpen ? t(" — แถวอื่นเลือก/พิมพ์ราคาส่งได้ตามปกติ (แถวนี้แก้ราคาให้ผ่านก่อน)", " — other rows can still be sent") : ""}</div>}
                      {per === "rows" && (
                        <VariantTable rows={optTable} shopName={shopName} pick={rowPick} onPick={pickRow} looks={looks} lookBusy={lookBusy} disabled={sending} only={it.key as RowKeepKey}
                          canSys={{ price: priceOpen, options: !!itemOf("options")?.sendable && canPublish && !itemOf("options")?.ignored, variant_images: !!itemOf("variant_images")?.sendable && canPublish && !itemOf("variant_images")?.ignored }}
                          canShop={{ price: canEdit, variant_images: canEdit, options: canEdit && (OPT_DRAFT_SHOPS.includes(check.platform_code) || (canProd && optCentralOn)) }}
                          onUnkeep={canEdit ? (k, c) => void unkeep(k, c) : undefined} busyKey={busyKey}
                          priceEdit={priceEdit} canPriceEdit={!!priceItem && canPublish && !priceItem.ignored}
                          onPriceEdit={(code, v) => { setPriceEdit((m) => { const n = { ...m }; if (v == null) delete n[code]; else n[code] = v; return n; }); if (v != null) pickRow("price", [code], null); }}
                          extra={(aspect) => aspect === "options" && canEdit ? (
                            <label className={`flex items-start gap-1.5 text-[11px] ${canProd ? "text-slate-700" : "text-slate-400"}`}>
                              <input type="checkbox" checked={optCentralOn} disabled={sending || !canProd} onChange={(e) => setOptCentral(e.target.checked)} className="mt-0.5" />
                              <span>{t("ชื่อที่เลือก “ใช้ของร้าน” ใช้กับทุกร้าน (แก้ “Color Th” ของ SKU กลาง)", "Use the shop name for every shop (edits the central SKU “Color Th”)")}{!canProd ? t(" · ต้องมีสิทธิ์แก้สินค้า", " · needs product edit permission") : !OPT_DRAFT_SHOPS.includes(check.platform_code) ? t(` · ${shopName} ไม่มีช่องชื่อแยกร้าน ต้องติ๊กข้อนี้`, ` · ${shopName} has no per-shop name, tick this`) : t(" · ไม่ติ๊ก = จำไว้ในร่างของร้านนี้", " · unticked = this shop's draft only")}</span>
                            </label>
                          ) : aspect === "variant_images" && canEdit ? (
                            <div className="space-y-1">
                              <label className="flex items-start gap-1.5 text-[11px] text-slate-700">
                                <input type="checkbox" checked={vimgToSys} disabled={sending} onChange={(e) => setVimgToSys(e.target.checked)} className="mt-0.5" />
                                <span>{t("รูปที่เลือก “ใช้ของร้าน” ดึงเข้าคลังรูปแล้วตั้งเป็นรูปในระบบ (ถามยืนยันก่อน · ย้อนได้)", "Save shop-picked option images to the system (asks first · undoable)")}{!vimgToSys ? t(" · ไม่ติ๊ก = จำไว้เฉย ๆ ว่าตั้งใจใช้รูปร้าน", " · unticked = just remember") : ""}</span>
                              </label>
                              {vimgToSys && <label className={`flex items-start gap-1.5 text-[11px] ${canProd ? "text-slate-700" : "text-slate-400"}`}>
                                <input type="checkbox" checked={imgCentralOn || (vimgNeedCentral && canProd)} disabled={sending || !canProd || vimgNeedCentral} onChange={(e) => setImgCentral(e.target.checked)} className="mt-0.5" />
                                <span>{t("ใช้กับทุกร้าน (แก้รูปปก SKU ในระบบ)", "Use for every shop (edits the SKU cover)")}{!canProd ? t(" · ต้องมีสิทธิ์แก้สินค้า", " · needs product edit permission") : vimgNeedCentral ? t(` · ${shopName} ไม่มีรูปแยกร้าน ต้องใช้กับทุกร้าน`, ` · ${shopName} has no per-shop image`) : t(" · ไม่ติ๊ก = ร่างของร้านนี้", " · unticked = this shop's draft")}</span>
                              </label>}
                              {vimgToSys && vimgNeedCentral && !canProd && <p className="text-[11px] text-amber-700">{t("ไม่มีสิทธิ์แก้สินค้า — เลือก “ใช้ของร้าน” จะจำไว้เฉย ๆ", "No product edit permission — shop picks will only be remembered")}</p>}
                            </div>
                          ) : aspect === "price" && canPriceToSys ? (
                            <label className="flex items-start gap-1.5 text-[11px] text-slate-700">
                              <input type="checkbox" checked={priceToSys} disabled={sending} onChange={(e) => setPriceToSys(e.target.checked)} className="mt-0.5" />
                              <span>{t("ราคาที่เลือก “ใช้ของร้าน” บันทึกเป็นราคาของร้านนี้ในระบบด้วย (ถามยืนยันก่อน · ย้อนได้)", "Save shop-picked prices as this shop's system price (asks first · undoable)")}{!priceToSys ? t(" · ไม่ติ๊ก = จำไว้เฉย ๆ ว่าตั้งใจใช้ราคาร้าน", " · unticked = just remember") : ""}</span>
                            </label>
                          ) : null} />
                      )}
                      {per === "slots" && it.media && (
                        <>
                          <ImagesCompare before={it.media.before} after={it.media.after} shopName={shopName}
                            pick={slotPick[it.key as SlotKey]} onPick={(idx, v) => pickSlot(it.key as SlotKey, idx, v)} looks={slotLooks?.[it.key as SlotKey] ?? null} lookBusy={lookBusy}
                            slotable={slotable[it.key as SlotKey]} canSys={canSysOf(it) && !sending} canShop={canEdit && !sending && !it.ignored}
                            arr={slotArr[it.key as SlotKey]} onArrange={(at, src) => arrangeSlot(it.key as SlotKey, at, src)} onSwap={(a, b) => swapSlots(it.key as SlotKey, a, b)}
                            onAuto={() => void autoMatch(it.key as SlotKey)} autoBusy={matchBusy === it.key} onUndo={() => undoArr(it.key as SlotKey)} canUndo={arrHist[it.key as SlotKey].length > 0}
                            prev={slotPrev[it.key as SlotKey] ?? null} onRestore={() => restorePrev(it.key as SlotKey)}
                            onApplyOthers={onApplyOthers ? (urls) => onApplyOthers(it.key as SlotKey, urls) : undefined} />
                          {canEdit && it.key === "images" && slotable.images && Object.keys(slotArr.images).length > 0 && <label className="flex items-start gap-1.5 text-[11px] text-slate-700">
                            <input type="checkbox" checked={orderToSys} disabled={sending} onChange={(e) => setOrderToSys(e.target.checked)} className="mt-0.5" />
                            <span>{t("บันทึกลำดับนี้เข้าระบบด้วย (ร่างของร้านนี้ · ย้อนได้)", "Also save this order to the system (this shop's draft · undoable)")}{!orderToSys ? t(" · ไม่ติ๊ก = แก้แค่บนร้าน ระบบเรียงเหมือนเดิม", " · unticked = shop only, system order unchanged") : ""}</span>
                          </label>}
                          {canEdit && <label className={`flex items-start gap-1.5 text-[11px] ${canProd ? "text-slate-700" : "text-slate-400"}`}>
                            <input type="checkbox" checked={imgCentralOn} disabled={sending || !canProd} onChange={(e) => setImgCentral(e.target.checked)} className="mt-0.5" />
                            <span>{t("รูปที่เลือก “ใช้ของร้าน” ใช้กับทุกร้าน (แทนรูปเดิมทุกที่ของสินค้านี้ ร้านอื่นจะขึ้นว่าไม่ตรงให้ส่งต่อ)", "Use shop-picked images for every shop (replaces the old image everywhere for this product)")}{!canProd ? t(" · ต้องมีสิทธิ์แก้สินค้า", " · needs product edit permission") : t(" · ไม่ติ๊ก = ใช้เฉพาะร้านนี้", " · unticked = this shop only")}</span>
                          </label>}
                        </>
                      )}
                      {per === "attrs" && <AttrTable fields={it.fields ?? []} pick={attrPick} onPick={pickAttr} canShop={canAdoptOf(it) && !sending} canSys={canSysOf(it) && !sending} />}
                      {!per && it.key === "description" && it.text && <DescCompare before={it.text.before} after={it.text.after} />}
                      {it.key === "description" && (() => {
                        // เจ้าของ 2026-12-15: กางรายละเอียดแล้วเห็นรูปในรายละเอียดด้วย (ดูอย่างเดียว · เลือกส่ง/ดึงที่เรื่อง "รูปในรายละเอียด" — นับปุ่มล่างไม่ซ้ำ)
                        const di = itemOf("desc_images");
                        if (!di?.media || (!di.media.before.length && !di.media.after.length)) return null;
                        return (
                          <div className="space-y-1">
                            <div className="text-xs font-medium text-slate-700">{t("รูปในรายละเอียด", "Description images")} <span className="font-normal text-slate-400">· {t("เลือกส่ง/ดึงที่เรื่อง “รูปในรายละเอียด”", "pick send/pull under “Description images”")}</span></div>
                            <ImagesCompare before={di.media.before} after={di.media.after} shopName={shopName} looks={slotLooks?.desc_images ?? null} lookBusy={lookBusy} />
                          </div>
                        );
                      })()}
                      {!per && it.key === "title" && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div><div className="mb-0.5 text-[11px] text-slate-400">{t("บนร้าน", "On the shop")}</div><div className="break-words">{it.before}</div></div>
                          <div><div className="mb-0.5 text-[11px] text-slate-400">{t("ในระบบ", "In the system")}</div><div className="break-words">{it.after}</div></div>
                        </div>
                      )}
                      {!per && it.rows && it.rows.length > 0 && it.key !== "title" && (
                        <ul className="space-y-0.5 text-[12px] text-slate-600">
                          {it.rows.map((r) => <li key={r.label}><span className="font-mono font-semibold text-orange-700">{r.label}</span>: {r.before} → <b className="font-medium text-slate-800">{r.after}</b></li>)}
                        </ul>
                      )}
                      {/* จำว่าตรงแล้ว (ไม่ต้องเตือนจนกว่าฝั่งใดเปลี่ยน) — ไม่ส่ง ไม่แก้อะไร */}
                      {canEdit && !sending && (it.ignored || isDiff) && (
                        <button type="button" disabled={!!busyKey} onClick={() => void setIgnore(it.key, !it.ignored)} className="block text-[11px] text-slate-500 underline hover:text-slate-800 disabled:opacity-50">
                          {busyKey === `ig-${it.key}` ? t("กำลังบันทึก…", "Saving…") : it.ignored ? t("เลิกจำว่าตรงแล้ว", "Stop treating as matching") : t("ถือว่าตรงแล้ว ไม่ต้องเตือนอีก (จนกว่าบนร้านหรือในระบบจะเปลี่ยน)", "Treat as matching — don't warn again until either side changes")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {excludedAll.length > 0 && canPublish && <div className="text-[11px] text-slate-500">{t(`“เลือกยึดระบบทุกเรื่อง” ไม่รวม ${excludedAll.join(", ")} (มีคำเตือน “ตรวจก่อนส่ง” — เลือกที่แถวเองถ้าจะส่ง)`, `“Pick system for everything” skips ${excludedAll.join(", ")} (needs review)`)}</div>}
          <div className="text-[11px] text-slate-400">{t("ไม่แตะสต๊อก (BigSeller ดูแล) · ที่ดึงเข้าระบบย้อนกลับได้ · ส่งแล้วระบบดึงกลับมาเทียบให้ และลงประวัติว่าใครส่ง ก่อน → หลัง · ถ้ามีคนแก้บนร้านระหว่างนี้ ระบบจะไม่ส่งทับ", "Stock is untouched (BigSeller) · system changes can be undone · after sending we re-check and log who sent what · if someone edits the shop meanwhile we won't overwrite")}</div>
          {steps && (
            <ul className="rounded-lg border border-slate-200 p-2 space-y-1 text-xs">
              {steps.map((s, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <Icon name={s.state === "ok" ? "done" : s.state === "fail" ? "warning" : s.state === "run" ? "refresh" : "info"} />
                  <span className={s.state === "fail" ? "text-rose-700" : s.state === "ok" ? "text-emerald-700" : "text-slate-600"}>
                    {t("ส่ง", "Send ")}{s.label} — {s.state === "ok" ? t("สำเร็จ", "done") : s.state === "fail" ? t(`ไม่สำเร็จ: ${s.error}`, `failed: ${s.error}`) : s.state === "run" ? t("กำลังส่ง…", "sending…") : t("รอ", "waiting")}
                    {s.warnings?.filter((w) => !URGENT.test(w)).map((w) => <span key={w} className="block text-[11px] text-slate-500">{w}</span>)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {/* คำเตือนด่วนจากร้าน (เช่น ตัวเลือกบน Shopee ถูกสร้างใหม่ → เช็ก BigSeller) — ต้องเห็นชัด */}
          {steps?.some((s) => s.warnings?.some((w) => URGENT.test(w))) && (
            <div className="flex items-start gap-1.5 rounded-lg border-2 border-rose-300 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">
              <Icon name="warning" />
              <span>{steps.flatMap((s) => s.warnings ?? []).filter((w) => URGENT.test(w)).join(" · ")}</span>
            </div>
          )}
        </div>
      ) : null}
    </ERPModal>
    </>
  );
}

/** ปุ่ม 3 ทาง ← ยึดร้าน | ยึดระบบ → | ข้าม · กดปุ่มเดิมซ้ำ = กลับเป็นข้าม */
function SideSeg({ value, onPick, canShop, canSys, shopTip, sysTip }: { value: Side | null; onPick: (v: Side | null) => void; canShop: boolean; canSys: boolean; shopTip: string; sysTip: string }) {
  const t = useT();
  const cls = (on: boolean) => `h-9 px-2.5 text-[13px] disabled:cursor-not-allowed disabled:text-slate-300 ${on ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`;
  return (
    <span className="inline-flex overflow-hidden rounded-lg border border-slate-200">
      <button type="button" disabled={!canShop} title={shopTip} aria-pressed={value === "shop"} onClick={() => onPick("shop")} className={cls(value === "shop")}>{t("← ยึดร้าน", "← Keep shop")}</button>
      <button type="button" disabled={!canSys} title={sysTip} aria-pressed={value === "sys"} onClick={() => onPick("sys")} className={`border-l border-slate-200 ${cls(value === "sys")}`}>{t("ยึดระบบ →", "Keep system →")}</button>
      <button type="button" aria-pressed={!value} onClick={() => onPick(null)} className={`border-l border-slate-200 ${cls(!value)}`}>{t("ข้าม", "Skip")}</button>
    </span>
  );
}

/** ข้อมูลจำเพาะทีละช่อง: ช่อง | บนร้าน | ในระบบ | ใช้ของร้าน / ใช้ของระบบ · ช่องที่ตรงแล้วจาง */
function AttrTable({ fields, pick, onPick, canShop, canSys }: { fields: AttrField[]; pick: Record<string, Side>; onPick: (ids: string[], v: Side | null) => void; canShop: boolean; canSys: boolean }) {
  const t = useT();
  const diff = fields.filter((f) => !f.same);
  const on = (x: boolean) => (x ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50");
  return (
    <div>
      <div className="mb-1 text-xs text-slate-500">{t(`ต่าง ${diff.length} จาก ${fields.length} ช่อง`, `${diff.length} of ${fields.length} fields differ`)}</div>
      <div className="hidden grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_12.5rem] gap-3 pb-1 text-[11px] text-slate-400 sm:grid">
        <span>{t("ช่อง", "Field")}</span><span>{t("บนร้าน", "On the shop")}</span><span>{t("ในระบบ", "In the system")}</span><span>{t("เลือก", "Pick")}</span>
      </div>
      <div className="divide-y divide-slate-200/70">
        {fields.map((f) => {
          const p = pick[f.id];
          return (
            <div key={f.id} className={`grid grid-cols-2 gap-x-3 gap-y-1 py-2 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_12.5rem] sm:items-center ${f.same ? "text-slate-400" : ""}`}>
              <span className={`col-span-2 font-medium sm:col-span-1 ${f.same ? "" : "text-orange-700"}`}>{f.label}</span>
              <span className={`min-w-0 break-words ${p === "sys" ? "text-slate-400 line-through" : ""}`}><span className="mr-1 text-[10px] text-slate-400 sm:hidden">{t("ร้าน:", "Shop:")}</span>{f.before}</span>
              <span className={`min-w-0 break-words ${p === "shop" ? "text-slate-400 line-through" : ""}`}><span className="mr-1 text-[10px] text-slate-400 sm:hidden">{t("ระบบ:", "System:")}</span>{f.after}</span>
              <span className="col-span-2 sm:col-span-1">
                {f.same ? <span className="text-xs text-slate-400">{t("ตรงกันแล้ว", "Matches")}</span> : (
                  <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-xs">
                    <button type="button" disabled={!canShop} onClick={() => onPick([f.id], "shop")} aria-pressed={p === "shop"} className={`h-8 px-2.5 disabled:cursor-not-allowed disabled:text-slate-300 ${on(p === "shop")}`}>{t("ใช้ของร้าน", "Use shop")}</button>
                    <button type="button" disabled={!canSys} onClick={() => onPick([f.id], "sys")} aria-pressed={p === "sys"} className={`h-8 border-l border-slate-200 px-2.5 disabled:cursor-not-allowed disabled:text-slate-300 ${on(p === "sys")}`}>{t("ใช้ของระบบ", "Use system")}</button>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {diff.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-4 text-xs">
          <button type="button" disabled={!canShop} onClick={() => onPick(diff.map((f) => f.id), "shop")} className="text-slate-500 underline disabled:opacity-40">{t("ทุกช่องใช้ของร้าน", "All fields: shop")}</button>
          <button type="button" disabled={!canSys} onClick={() => onPick(diff.map((f) => f.id), "sys")} className="text-slate-500 underline disabled:opacity-40">{t("ทุกช่องใช้ของระบบ", "All fields: system")}</button>
          <button type="button" onClick={() => onPick(diff.map((f) => f.id), null)} className="text-slate-500 underline">{t("ข้ามทุกช่อง", "Skip all")}</button>
        </div>
      )}
      {!canShop && !canSys && <p className="mt-1 text-[11px] text-amber-700">{t("ร้านนี้ส่ง/ดึงข้อมูลจำเพาะทีละช่องไม่ได้ (ทำได้เฉพาะ Shopee) — แก้ในลิ้นชักสินค้าบนร้าน", "This shop can't send or pull spec fields here (Shopee only) — edit in the shop listing drawer")}</p>}
    </div>
  );
}


// ───────── รูป: 2 แถวเรียงตามลำดับ (บนร้าน / หลังส่ง) + กดดูรูปใหญ่ ─────────
// เจ้าของขอ 2026-11-21 "อยากให้โชว์รูปด้วย" (ข้อ 1) · ตัวดูรูปเต็มจอ = ImageLightbox (ของกลาง)
// รอบ 2 (2026-12-15): เทียบหน้าตาทีละช่อง (ช่อง 1 กับ 1 …) → กรอบส้ม + "ต่าง" · กดรูป = เลือกฝั่งของช่องนั้น (กดซ้ำ = ยกเลิก) · แว่นขยาย = ดูรูปใหญ่
function ImagesCompare({ before, after, shopName, pick, onPick, looks, lookBusy, slotable, canSys, canShop, onRun, onRunOne, arr, onArrange, onSwap, onAuto, autoBusy, onUndo, canUndo, prev, onRestore, onApplyOthers }: {
  /** รูปบนร้านก่อนส่งครั้งล่าสุด + ใส่กลับ (2026-12-18) */ prev?: { urls: string[]; at: string } | null; onRestore?: () => void;
  /** ใช้ชุดรูประบบนี้กับร้านอื่น (ลิงก์รูประบบตามแถว "หลังส่ง") */ onApplyOthers?: (urls: string[]) => void;
  /** ปุ่มใต้รูปที่ต่าง: ส่งรูปนี้ / ใช้รูปนี้ (เฉพาะร้านที่ส่งทีละช่องได้) */ onRunOne?: (idx: number, side: "shop" | "sys") => void;
  /** รอบ 3 ข้อ 5: ทำตามที่เลือกในแถบนี้ */ onRun?: () => void;
  before: string[]; after: string[]; shopName: string;
  pick?: Record<number, "shop" | "sys">; onPick?: (idx: number[], v: "shop" | "sys" | null) => void;
  looks?: Look[] | null; lookBusy?: boolean;
  /** false = ร้านนี้ส่งได้ทั้งชุดเท่านั้น (เลือกช่องไหน = ทุกช่อง) */ slotable?: boolean;
  canSys?: boolean; canShop?: boolean;
  /** สลับ/แทนรูปทีละช่อง (2026-12-18 แบบ B): ที่มาของแต่ละช่องในแถว "หลังส่ง" · วางรูปลงช่อง · สลับ 2 ช่อง */
  arr?: Record<number, SlotSrc>; onArrange?: (at: number, src: SlotSrc) => void; onSwap?: (a: number, b: number) => void;
  /** จับคู่ตามหน้าตา (ข้อ 1) · ย้อนการจัด (ข้อ 3) */ onAuto?: () => void; autoBusy?: boolean; onUndo?: () => void; canUndo?: boolean;
}) {
  const t = useT();
  const [idx, setIdx] = useState(-1);
  /** ช่องในแถว "หลังส่ง" ที่กดปุ่มเปลี่ยนรูปไว้ → รอกดรูปร้านมาแทน / อีกช่องเพื่อสลับ */
  const [sel, setSel] = useState<number | null>(null);
  /** ช่องที่กำลังลากรูปมาวางทับ (PC) */
  const [over, setOver] = useState<number | null>(null);
  const arranging = !!onArrange && !!onSwap && slotable !== false && !!canSys;
  useEffect(() => {
    if (sel == null) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setSel(null); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [sel]);
  // ช่องที่จัดไว้เกินท้าย (ใส่รูปเดิมกลับที่มีรูปมากกว่า) = นับรวม
  const n = Math.max(before.length, after.length, ...Object.keys(arr ?? {}).map((k) => Number(k) + 1));
  const slots = Array.from({ length: n }, (_, i) => i);
  /** แถว "หลังส่ง" ตามที่จัดไว้ (ช่องที่ไม่ได้จัด = รูประบบช่องนั้น) */
  const shown = slots.map((i) => { const x = arr?.[i]; return x ? ((x.s === "sys" ? after[x.i] : x.s === "shop" ? before[x.i] : x.s === "prev" ? prev?.urls[x.i] : "") ?? "") : after[i] ?? ""; });
  /** โชว์แค่ช่องที่ไม่ตรง (2026-12-18) — ช่องที่หน้าตาเหมือนและยังไม่ได้แตะ พับไว้ · เฉพาะตอนเลือกได้ */
  const [onlyDiff, setOnlyDiff] = useState(true);
  const shownKey = shown.join("|");
  const all: LightboxImage[] = useMemo(() => [
    ...before.map((url, i) => ({ url, group: "shop", label: `บน ${shopName} ตอนนี้ · รูป ${i + 1}/${before.length}${i === 0 ? " (ปก)" : ""}` })),
    ...shownKey.split("|").map((url, i) => ({ url, group: "sys", label: `หลังส่ง (ตามระบบ) · รูป ${i + 1}${i === 0 ? " (ปก)" : ""}` })),
  ].filter((x) => x.url), [before, shownKey, shopName]);
  const lookOf = (i: number): Look | null => (looks ? looks[i] ?? null : null);
  const diffAt = (i: number) => !isKeep(arr?.[i], i) && (!before[i] || !after[i] || lookOf(i) === "diff");
  const diffs = looks ? slots.filter(diffAt) : [];
  const picking = !!onPick;
  const nArr = Object.keys(arr ?? {}).length;
  const click = (i: number, v: "shop" | "sys") => {
    if (!onPick) return;
    if (slotable === false) { const allSame = slots.every((x) => pick?.[x] === v); onPick(slots, allSame ? null : v); return; }
    onPick([i], v);
  };
  /** ลำดับในตัวดูรูปใหญ่ (ข้ามช่องว่าง) */
  const zoomAt = (side: "shop" | "sys", i: number) => {
    const u = side === "shop" ? before[i] : shown[i];
    const at = all.findIndex((x) => x.group === side && x.url === u);
    if (at >= 0) setIdx(at);
  };
  const srcLabel = (i: number): string | null => {
    const x = arr?.[i];
    if (!x) return null;
    if (isKeep(x, i)) return x.eq != null && x.eq !== i ? t(`= ระบบ ${x.eq + 1}`, `= sys ${x.eq + 1}`) : t("คงของร้าน", "Keep shop");
    if (x.s === "prev") return t(`รูปเดิม ${x.i + 1}`, `Old ${x.i + 1}`);
    if (x.s === "none") return t("เอาออก", "Removed");
    return x.s === "shop" ? t(`ร้าน ${x.i + 1}`, `Shop ${x.i + 1}`) : t(`ระบบ ${x.i + 1}`, `Sys ${x.i + 1}`);
  };
  const drop = (at: number, data: string) => {
    const m = /^(shop|sys):(\d+)$/.exec(data);
    if (!m || !arranging) return;
    const j = Number(m[2]);
    if (m[1] === "shop") onArrange!(at, { s: "shop", i: j });
    else if (j !== at) onSwap!(j, at);
    setSel(null);
  };
  const cell = (urls: string[], i: number, side: "shop" | "sys") => {
    const u = urls[i];
    const on = pick?.[i] === side;
    const can = picking && (side === "sys" ? !!canSys && (!!u || !!before[i]) : !!canShop && !!u);
    const warn = looks != null && diffAt(i);
    const choosing = sel != null && arranging;
    const tag = side === "sys" ? srcLabel(i) : null;
    const press = () => {
      if (choosing) {
        if (side === "shop") { if (u) { onArrange!(sel!, { s: "shop", i }); setSel(null); } return; }
        if (i === sel) { setSel(null); return; }
        onSwap!(sel!, i); setSel(null); return;
      }
      if (can) click(i, side); else if (u) zoomAt(side, i);
    };
    const ring = side === "sys" && sel === i ? "ring-2 ring-slate-900" : side === "sys" && over === i ? "ring-2 ring-sky-500"
      : choosing && side === "shop" && u ? "ring-2 ring-sky-300"
      : on ? (side === "sys" ? "ring-2 ring-violet-500" : "ring-2 ring-emerald-500") : warn ? "ring-2 ring-orange-400" : "border border-slate-200";
    const dropProps = side === "sys" && arranging ? {
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== i) setOver(i); },
      onDragLeave: () => setOver((o) => (o === i ? null : o)),
      onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); drop(i, e.dataTransfer.getData("text/plain")); },
    } : {};
    const tip = choosing ? (side === "shop" ? t(`เอารูปนี้ไปใส่ช่อง ${sel! + 1}`, `Put this into slot ${sel! + 1}`) : i === sel ? t("ยกเลิก", "Cancel") : t(`สลับกับช่อง ${sel! + 1}`, `Swap with slot ${sel! + 1}`))
      : can ? t("กดเพื่อเลือกอันนี้ (กดซ้ำ = ยกเลิก)", "Click to pick (again = clear)") : t("กดเพื่อดูรูปใหญ่", "Click to enlarge");
    return (
      <div key={`${side}-${i}`} className="w-16 shrink-0 text-center" {...dropProps}>
        <div className={`relative h-16 w-16 overflow-hidden rounded-md bg-slate-50 ${ring}`}>
          {u ? (
            <button type="button" onClick={press} title={tip} draggable={arranging}
              onDragStart={(e) => { e.dataTransfer.setData("text/plain", `${side}:${i}`); e.dataTransfer.effectAllowed = "move"; }}
              className={`block h-full w-full ${can || choosing ? "cursor-pointer" : "cursor-zoom-in"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
            </button>
          ) : (
            <button type="button" disabled={!can && !(choosing && side === "sys")} onClick={press} title={tip} className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
              {side === "sys" ? t("ไม่มี (เอาออก)", "None (remove)") : t("ไม่มีรูป", "No image")}
            </button>
          )}
          <span className={`pointer-events-none absolute left-0.5 top-0.5 rounded bg-white/85 px-1 text-[10px] ${warn ? "font-semibold text-orange-700" : "text-slate-700"}`}>{i + 1}{i === 0 ? t(" ปก", " cover") : ""}</span>
          {side === "sys" && arranging && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setSel(sel === i ? null : i); }} aria-label={t("เปลี่ยนรูปช่องนี้", "Change this slot")}
              title={t("เปลี่ยนรูปช่องนี้ — แล้วกดรูปบนร้านมาแทน หรือกดอีกช่องเพื่อสลับ", "Change this slot — then click a shop image to replace, or another slot to swap")}
              className={`absolute right-0.5 top-0.5 rounded px-0.5 text-[11px] ${sel === i ? "bg-slate-900 text-white" : "bg-white/85 text-slate-600 hover:bg-white"}`}><Icon name="exchange" /></button>
          )}
          {tag && <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-violet-700/90 px-1 text-[10px] text-white">{tag}</span>}
          {u && <button type="button" onClick={(e) => { e.stopPropagation(); zoomAt(side, i); }} title={t("ดูรูปใหญ่", "Enlarge")} className="absolute bottom-0.5 right-0.5 rounded bg-white/85 px-0.5 text-[10px] text-slate-600 hover:bg-white"><Icon name="search" /></button>}
        </div>
        {onRunOne && warn && slotable !== false && (side === "sys" ? !!canSys : !!canShop && !!u) && (
          <button type="button" onClick={() => onRunOne(i, side)} className={`mt-0.5 h-5 w-16 rounded border text-[10px] ${side === "sys" ? "border-violet-500 bg-violet-600 text-white hover:bg-violet-700" : "border-emerald-400 bg-white text-emerald-800 hover:bg-emerald-50"}`}>
            {side === "sys" ? (u ? t("ส่งรูปนี้", "Send this") : t("เอาออก", "Remove")) : t("ใช้รูปนี้", "Use this")}
          </button>
        )}
        <div className="mt-0.5 min-h-[14px] text-[10px] leading-tight">
          {on ? <span className={side === "sys" ? "text-violet-700" : "text-emerald-700"}>{side === "sys" ? t("ส่งขึ้นร้าน", "Send") : t("ใช้อันนี้", "Use this")}</span>
            : side === "sys" && isKeep(arr?.[i], i) ? <span className="text-emerald-700">{t("ตรงแล้ว", "Matched")}</span>
            : warn && side === "shop" ? <span className="text-orange-700">{t("ต่าง", "Differs")}</span>
            : looks && lookOf(i) === "unknown" && side === "shop" && before[i] && after[i] ? <span className="text-slate-400">{t("เทียบไม่ได้", "Unknown")}</span> : null}
        </div>
      </div>
    );
  };
  const hideAt = (i: number) => picking && onlyDiff && !!looks && lookOf(i) === "same" && !arr?.[i] && !pick?.[i] && sel !== i;
  const visible = slots.filter((i) => !hideAt(i));
  const hiddenN = n - visible.length;
  /**
   * แถว "หลังส่ง" เป็นรูประบบล้วนไหม → ลิงก์รูประบบเรียงตามลำดับ (ใช้กับร้านอื่นได้) · มีรูปร้าน/รูปเดิมที่ไม่ใช่รูประบบ = null
   * ช่องที่คงรูปร้านแต่หน้าตาเหมือนรูประบบ = นับเป็นรูประบบนั้น
   */
  const sysOnlyUrls = ((): string[] | null => {
    const out: string[] = [];
    for (const i of slots) {
      const x = arr?.[i]; let u: string | undefined;
      if (x) {
        if (x.s === "none") continue;
        if (x.s === "sys") u = after[x.i];
        else if (isKeep(x, i) && x.eq != null) u = after[x.eq];
        else if (isKeep(x, i) && lookOf(i) === "same") u = after[i];
        else return null;
      } else if (pick?.[i] === "sys") { u = after[i]; if (!u) continue; }
      else if (!before[i]) continue;
      else if (lookOf(i) === "same") u = after[i];
      else return null;
      if (u && !out.includes(u)) out.push(u);
    }
    return out.length ? out : null;
  })();
  const lane = (urls: string[], side: "shop" | "sys", label: string, tone: string, count: number) => (
    <div>
      <div className={`mb-1 text-[11px] ${tone}`}>{label} ({count})</div>
      {n ? <div className="flex gap-1.5 overflow-x-auto pb-1">{visible.map((i) => cell(urls, i, side))}
        {hiddenN > 0 && <button type="button" onClick={() => setOnlyDiff(false)} className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-dashed border-emerald-300 px-1 text-[10px] text-emerald-700 hover:bg-emerald-50">{t(`ตรงแล้ว ${hiddenN} ช่อง · แสดง`, `${hiddenN} match · show`)}</button>}
      </div> : <div className="text-[11px] text-slate-400">{t("ไม่มีรูป", "No images")}</div>}
    </div>
  );
  const btn = "h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  const nPick = Object.keys(pick ?? {}).length;
  return (
    <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/60 p-2">
      {picking && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={diffs.length ? "font-medium text-orange-700" : "text-slate-600"}>
            {looks == null ? (lookBusy ? t("กำลังเทียบหน้าตารูปทีละช่อง…", "Comparing images slot by slot…") : t("ยังเทียบหน้าตารูปไม่ได้", "Not compared yet"))
              : diffs.length ? t(`ไม่ตรง ${diffs.length} รูป (ช่อง ${diffs.map((i) => i + 1).join(", ")})`, `${diffs.length} differ (slot ${diffs.map((i) => i + 1).join(", ")})`)
              : t("หน้าตาตรงทุกรูป", "All images look the same")}
          </span>
          <button type="button" className={btn} disabled={!canSys || !diffs.length} onClick={() => onPick!(slotable === false ? slots : diffs, "sys")}>{t("ส่งเฉพาะที่ต่าง", "Send differing")}</button>
          <button type="button" className={btn} disabled={!canShop || !diffs.filter((i) => before[i]).length} onClick={() => onPick!(diffs.filter((i) => before[i]), "shop")}>{t("ใช้ร้านที่ต่าง", "Use shop for differing")}</button>
          <button type="button" className={btn} disabled={!canSys || !n} onClick={() => onPick!(slots, "sys")}>{t("ใช้ระบบทั้งชุด", "System for all")}</button>
          {onAuto && arranging && before.length > 0 && after.length > 0 && (
            <button type="button" className={btn} disabled={autoBusy} onClick={onAuto} title={t("หารูปที่หน้าตาเหมือนกันแม้อยู่คนละช่อง แล้วจัดให้ (ไม่ส่งจนกว่าจะกดส่ง)", "Find look-alike images across slots and arrange them (nothing is sent yet)")}>
              <Icon name="new" /> {autoBusy ? t("กำลังจับคู่…", "Matching…") : t("จับคู่ตามหน้าตา", "Match by look")}
            </button>
          )}
          {onRestore && arranging && !!prev?.urls.length && (
            <button type="button" className={btn} onClick={() => { setSel(null); onRestore(); }} title={t(`รูปบน ${shopName} ก่อนส่งรูปครั้งล่าสุด (${prev.at.slice(0, 10)}) — ยังไม่ส่งจนกว่าจะกดส่ง`, `${shopName} images before the last send (${prev.at.slice(0, 10)}) — not sent until you confirm`)}>
              <Icon name="history" /> {t("ใส่รูปเดิมกลับ", "Restore old images")}
            </button>
          )}
          {onUndo && canUndo && <button type="button" className={btn} onClick={() => { setSel(null); onUndo(); }}><Icon name="back" /> {t("ย้อน", "Undo")}</button>}
          {looks && (diffs.length < n) && <label className="flex items-center gap-1 text-slate-600"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />{t("โชว์แค่ที่ไม่ตรง", "Only differing")}</label>}
          {onApplyOthers && arranging && sysOnlyUrls && (nArr > 0 || nPick > 0) && (
            <button type="button" className={`${btn} border-violet-300 text-violet-700`} onClick={() => onApplyOthers(sysOnlyUrls)} title={t("ร้านอื่นที่ไม่ตรงจะเปิดมาพร้อมชุดรูปนี้ให้ตรวจก่อนส่ง (ยังไม่ส่งเอง)", "Other shops open with this set to check before sending")}>
              {t("ใช้ชุดนี้กับร้านอื่นด้วย", "Use for other shops too")}
            </button>
          )}
          {(nPick > 0 || nArr > 0) && <button type="button" className="h-7 px-1 text-slate-500 hover:underline" onClick={() => { setSel(null); onPick!(slots, null); }}>{t("ล้างที่เลือก", "Clear")}</button>}
          {onRun && nPick > 0 && <button type="button" className="h-7 rounded-md bg-violet-600 px-2 text-white hover:bg-violet-700" onClick={onRun}>{t(`ทำตามที่เลือก (${nPick})`, `Do selected (${nPick})`)}</button>}
        </div>
      )}
      {sel != null && arranging && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-800">
          {arr?.[sel]?.s !== "none" && <button type="button" className={btn} onClick={() => { onArrange!(sel, { s: "none", i: 0 }); setSel(null); }} title={t("เอารูปช่องนี้ออกจากร้าน (ยังไม่ส่งจนกว่าจะกดส่ง)", "Remove this slot from the shop (not sent until you confirm)")}><Icon name="delete" /> {t("เอาช่องนี้ออก", "Remove slot")}</button>}
          {t(`ช่อง ${sel + 1}: กดรูปบนร้านที่จะเอามาแทน หรือกดอีกช่องในแถว “หลังส่ง” เพื่อสลับกัน · กดปุ่มเดิมซ้ำ / Esc = ยกเลิก`, `Slot ${sel + 1}: click a shop image to put here, or another slot in “After send” to swap · click again / Esc = cancel`)}
        </div>
      )}
      {lane(before, "shop", t(`บน ${shopName} ตอนนี้`, `On ${shopName} now`), "text-emerald-800", before.length)}
      {lane(shown, "sys", t("หลังส่ง (ตามระบบ)", "After send (system)"), "text-violet-800", after.length)}
      {picking && slotable === false && <p className="text-[11px] text-amber-700">{t(`${shopName} รับรูปส่วนนี้ได้ทั้งชุดเท่านั้น — เลือกช่องไหนก็ส่งทั้งชุด`, `${shopName} only takes this as a whole set`)}</p>}
      {picking && <div className="text-[11px] text-slate-500">{t("กดรูปฝั่งไหน = ใช้อันนั้น (กดซ้ำ = ยกเลิก · ไม่เลือก = คงเดิม) · ช่องที่เลือกฝั่งระบบ ส่งขึ้นร้านเฉพาะช่องนั้น · ฝั่งร้าน = ดึงเข้าระบบ · แว่นขยาย = ดูรูปใหญ่", "Click a side to use it (again = clear · no pick = unchanged) · system = send only that slot · shop = save into the system · magnifier = enlarge")}
        {arranging && t(" · ปุ่มลูกศรมุมขวาบนของรูป “หลังส่ง” = เปลี่ยนรูปช่องนั้น (เอารูปร้าน/ช่องอื่นมาแทน หรือสลับ) · บนคอมลากรูปไปวางทับช่องได้", " · arrow button on an “After send” image = change that slot (replace or swap) · on desktop you can drag an image onto a slot")}</div>}
      <ImageLightbox images={all} index={idx} onClose={() => setIdx(-1)} onIndex={setIdx} thumbnails
        groups={[{ key: "shop", label: `บน ${shopName} ตอนนี้` }, { key: "sys", label: "หลังส่ง (ตามระบบ)" }]} />
    </div>
  );
}

// ───────── รายละเอียด: เต็ม 2 ฝั่ง วางเทียบซ้าย-ขวา + ไฮไลต์บรรทัดที่ต่าง · ดูแบบที่ขึ้นบนร้าน (ข้อ 2, 3) ─────────
type DescMode = "side" | "shop" | "sys" | "diff" | "look";
const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches;
const RICH_CLS = "tiptap-content text-[13px] leading-relaxed text-slate-700 [overflow-wrap:anywhere] [&_img]:max-w-full [&_img]:rounded [&_li]:my-0 [&_p]:my-0 [&_p:empty]:h-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5";

function DescCompare({ before, after }: { before: string; after: string }) {
  const [phone] = useState(isPhoneNow);
  const [mode, setMode] = useState<DescMode>(phone ? "diff" : "side");
  const [lookSide, setLookSide] = useState<"sys" | "shop">("sys");
  const diff = useMemo(() => lineDiff(descLines(before), descLines(after)), [before, after]);
  const modes: [DescMode, string][] = phone
    ? [["diff", "เฉพาะที่ต่าง"], ["shop", "บนร้าน"], ["sys", "หลังส่ง"], ["look", "แบบบนร้าน"]]
    : [["side", "วางเทียบ"], ["diff", "เฉพาะที่ต่าง"], ["look", "แบบที่ขึ้นบนร้าน"]];
  const lines = (ls: { text: string; changed: boolean }[], tone: "del" | "add") => (
    <div className="max-h-80 overflow-auto rounded-md border border-slate-200 bg-white p-2 text-[12px] leading-relaxed">
      {ls.some((l) => l.text) ? ls.map((l, i) => (
        // บรรทัดว่าง = เว้นบรรทัดจริง (เจ้าของ 2026-11-21 "อยากให้ preview เว้นบรรทัด")
        l.text ? <div key={i} className={l.changed ? (tone === "del" ? "bg-rose-50 text-rose-800 line-through decoration-rose-300" : "bg-emerald-50 text-emerald-800") : "text-slate-700"}>{l.text}</div>
          : <div key={i} className="h-3" aria-hidden />
      )) : <div className="text-slate-400">(ว่าง)</div>}
    </div>
  );
  const look = (src: string) => {
    const imgs = looksHtml(src) ? [] : descImages(src);
    return (
      <div className="max-h-96 overflow-auto rounded-md border border-slate-200 bg-white p-3">
        {looksHtml(src)
          ? <div className={RICH_CLS} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(src) }} />
          : <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700 [overflow-wrap:anywhere]">{src.trim() || "(ว่าง)"}</div>}
        {imgs.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{imgs.map((u) => <img key={u} src={u} alt="" className="h-16 rounded border border-slate-200" />)}</div>}
      </div>
    );
  };
  return (
    <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/60 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {modes.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setMode(k)} aria-pressed={mode === k}
            className={`h-7 rounded-md border px-2 text-[11px] ${mode === k ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>{l}</button>
        ))}
        <span className="ml-auto text-[11px] text-slate-500">ต่าง {diff.changes.toLocaleString()} บรรทัด · <span className="rounded bg-rose-50 px-1 text-rose-700 line-through">จะหาย</span> <span className="rounded bg-emerald-50 px-1 text-emerald-700">จะเพิ่ม</span></span>
      </div>
      {mode === "side" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div><div className="mb-1 text-[11px] text-slate-500">บนร้านตอนนี้ · {descLines(before).join("").length.toLocaleString()} ตัวอักษร</div>{lines(diff.left, "del")}</div>
          <div><div className="mb-1 text-[11px] text-slate-500">หลังส่ง (ตามระบบ) · {descLines(after).join("").length.toLocaleString()} ตัวอักษร</div>{lines(diff.right, "add")}</div>
        </div>
      )}
      {mode === "shop" && lines(diff.left, "del")}
      {mode === "sys" && lines(diff.right, "add")}
      {mode === "diff" && (
        <div className="max-h-80 overflow-auto rounded-md border border-slate-200 bg-white p-2 text-[12px] leading-relaxed">
          {diff.changes ? (
            <>
              {diff.left.filter((l) => l.changed).map((l, i) => <div key={`d${i}`} className="bg-rose-50 text-rose-800"><span className="mr-1 font-mono">−</span><span className="line-through decoration-rose-300">{l.text}</span></div>)}
              {diff.right.filter((l) => l.changed).map((l, i) => <div key={`a${i}`} className="bg-emerald-50 text-emerald-800"><span className="mr-1 font-mono">+</span>{l.text}</div>)}
            </>
          ) : <div className="text-slate-500">ข้อความเหมือนกัน (ต่างแค่การจัดรูปแบบ/ช่องว่าง)</div>}
        </div>
      )}
      {mode === "look" && (
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            {(["sys", "shop"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setLookSide(k)} aria-pressed={lookSide === k}
                className={`h-7 rounded-md border px-2 text-[11px] ${lookSide === k ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>{k === "sys" ? "หลังส่ง (ตามระบบ)" : "บนร้านตอนนี้"}</button>
            ))}
          </div>
          {look(lookSide === "sys" ? after : before)}
        </div>
      )}
    </div>
  );
}

/** ช่องพิมพ์ราคาเอง (รอบ 3 ข้อ 3) — ช่องเงินกลาง MoneyInput · ว่าง = ไม่ใช้ */
function PriceTypeBox({ value, disabled, onChange }: { value: number | null; disabled: boolean; onChange: (v: number | null) => void }) {
  const t = useT();
  return <MoneyInput value={value} onChange={(raw) => { const n = Number(raw); onChange(raw.trim() && Number.isFinite(n) && n > 0 ? n : null); }} disabled={disabled} placeholder={t("เช่น 115", "e.g. 115")} className="h-7 w-24 text-xs" />;
}

// ───────── ตัวเลือก: ตารางรูป · สี · ราคา 2 ฝั่ง (เจ้าของเลือก 2026-11-21 ข้อ 3) ─────────
const bahtTxt = (n: number | null | undefined) => (n == null ? "—" : `฿${Number(n).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
function priceCell(x: { price: number | null; pay?: number | null; special?: number | null }) {
  const pay = x.pay ?? x.special;
  return pay != null && x.price != null && pay < x.price - 0.005
    ? <><span>{bahtTxt(pay)}</span> <span className="text-[11px] text-slate-400 line-through">{bahtTxt(x.price)}</span></>
    : <span>{bahtTxt(x.price)}</span>;
}
/**
 * ตารางตัวเลือก 2 ฝั่ง + เลือกตัวจริงทีละแถว (เจ้าของเลือก 2026-12-14 ข้อ 1, 2, 3, 5)
 *   เลือก "เรื่อง" ด้านบน (ราคา / ชื่อตัวเลือก / รูปตัวเลือก) แล้วกดช่องฝั่งร้าน = ใช้ของร้าน · ฝั่งระบบ = ส่งขึ้นร้าน (กดซ้ำ = ยกเลิก)
 *   แถวที่ต่าง: ราคา/ชื่อ = ไฮไลต์ · รูป = กรอบส้ม + ป้าย "รูปต่าง" (เทียบหน้าตารูปจริง) · "โชว์เฉพาะแถวที่ไม่ตรง" เปิดไว้ก่อน
 */
function VariantTable({ rows, shopName, pick, onPick, looks, lookBusy, disabled, canSys, canShop, onUnkeep, busyKey, extra, onRun, onRunOne, priceEdit = {}, onPriceEdit, canPriceEdit, only }: {
  /** รอบ 4: ตารางของเรื่องเดียว (ซ่อนปุ่มสลับเรื่อง) */ only?: RowKeepKey;
  /** ปุ่มท้ายแถว: ส่งขึ้นร้าน / ใช้ของร้าน เฉพาะแถวนั้น */ onRunOne?: (aspect: RowKeepKey, code: string, side: "shop" | "sys") => void;
  /** รอบ 3 ข้อ 5: ทำตามที่เลือกในกล่องนี้ · ข้อ 3: ราคาพิมพ์เอง */
  onRun?: (aspect: RowKeepKey) => void; priceEdit?: Record<string, number>; onPriceEdit?: (code: string, v: number | null) => void; canPriceEdit?: boolean;
  rows: VariantTableRow[]; shopName: string;
  pick: RowPick; onPick: (key: RowKeepKey, codes: string[], v: "shop" | "sys" | null) => void;
  looks: Record<string, Look> | null; lookBusy: boolean; disabled: boolean;
  /** เลือก "ของระบบ" (ส่งขึ้นร้าน) ได้ไหม ต่อเรื่อง */ canSys: Record<RowKeepKey, boolean>;
  /** เลือก "ของร้าน" ได้ไหม ต่อเรื่อง */ canShop: Record<RowKeepKey, boolean>;
  onUnkeep?: (key: RowKeepKey, code: string) => void; busyKey: string | null;
  /** ตัวเลือกเพิ่มใต้ตารางตามเรื่อง (เช่น ใช้ชื่อกับทุกร้าน · บันทึกราคาลงระบบ) */
  extra?: (aspect: RowKeepKey) => React.ReactNode;
}) {
  const t = useT();
  const [idx, setIdx] = useState(-1);
  const up = (c: string) => c.trim().toUpperCase();
  const lookOf = (r: VariantTableRow): Look | null => (looks ? looks[up(r.code)] ?? null : null);
  const imgDiff = (r: VariantTableRow) => r.imageMissing || (!!r.shop?.image && !r.sys.image && !r.unmatched) || lookOf(r) === "diff";
  const diffOf = (r: VariantTableRow, a: RowKeepKey) => (a === "price" ? r.priceDiff : a === "options" ? r.nameDiff : imgDiff(r));
  const keptOf = (r: VariantTableRow, a: RowKeepKey) => !!(a === "price" ? r.kept?.price : a === "options" ? r.kept?.name : r.kept?.image);
  const counts: Record<RowKeepKey, number> = { price: rows.filter((r) => r.shop && !r.unmatched && r.priceDiff).length, options: rows.filter((r) => r.shop && !r.unmatched && r.nameDiff).length, variant_images: rows.filter((r) => r.shop && !r.unmatched && imgDiff(r)).length };
  const first = (["price", "options", "variant_images"] as RowKeepKey[]).find((a) => counts[a] > 0) ?? "price";
  const [aspectSel, setAspect] = useState<RowKeepKey>(first);
  const aspect = only ?? aspectSel;
  // เจ้าของ 2026-12-15: โชว์ทุกตัวเลือกเป็นค่าเริ่ม (เทียบด้วยตา "บางทีระบบอ่านผิด")
  const [onlyDiff, setOnlyDiff] = useState(false);
  const LABEL: Record<RowKeepKey, string> = { price: t("ราคา", "Price"), options: t("ชื่อตัวเลือก", "Option name"), variant_images: t("รูปตัวเลือก", "Option image") };
  const shown = rows.filter((r) => !onlyDiff || (r.shop && (diffOf(r, aspect) || keptOf(r, aspect) || pick[aspect][r.code] || (aspect === "price" && priceEdit[r.code] != null))));
  const runN = Object.keys(pick[aspect]).length + (aspect === "price" ? Object.keys(priceEdit).length : 0);
  const pickable = shown.filter((r) => r.shop && !r.unmatched).map((r) => r.code);
  /** ปุ่มทำแถวเดียว (PC = คอลัมน์ท้าย · มือถือ = บรรทัดใต้แถว) */
  const rowBtns = (r: VariantTableRow) => {
    if (!onRunOne || !r.shop || r.unmatched || disabled) return null;
    const typed = aspect === "price" && priceEdit[r.code] != null;
    const needs = typed || (diffOf(r, aspect) && !keptOf(r, aspect));
    if (!needs) return null;
    return (
      <div className="flex flex-wrap gap-1">
        {(canSys[aspect] || (typed && canPriceEdit)) && <button type="button" onClick={() => onRunOne(aspect, r.code, "sys")} className="h-6 rounded-md border border-violet-500 bg-violet-600 px-1.5 text-[11px] text-white hover:bg-violet-700">{typed ? t(`ส่ง ฿${priceEdit[r.code]}`, `Send ฿${priceEdit[r.code]}`) : t("ส่งขึ้นร้าน", "Send")}</button>}
        {canShop[aspect] && !typed && <button type="button" onClick={() => onRunOne(aspect, r.code, "shop")} className="h-6 rounded-md border border-emerald-400 bg-white px-1.5 text-[11px] text-emerald-800 hover:bg-emerald-50">{t("ใช้ของร้าน", "Use shop")}</button>}
      </div>
    );
  };
  const pics: LightboxImage[] = useMemo(() => rows.flatMap((r) => [
    ...(r.shop?.image ? [{ url: r.shop.image, label: `${r.code} · บน ${shopName} ตอนนี้` }] : []),
    ...(r.sys.image ? [{ url: r.sys.image, label: `${r.code} · ตามระบบ` }] : []),
  ]), [rows, shopName]);
  const open = (url: string | null | undefined) => { if (url) setIdx(pics.findIndex((p) => p.url === url)); };
  const thumb = (url: string | null | undefined, warn: boolean) => url
    // eslint-disable-next-line @next/next/no-img-element
    ? <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); open(url); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); open(url); } }}
        className={`block h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-50 cursor-zoom-in ${warn ? "ring-2 ring-orange-400 ring-offset-1" : "border border-slate-200"}`}><img src={url} alt="" loading="lazy" className="h-full w-full object-cover" /></span>
    : <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded border text-[10px] ${warn ? "border-orange-300 bg-orange-50 text-orange-700" : "border-dashed border-slate-200 text-slate-400"}`}>{t("ไม่มีรูป", "No image")}</span>;
  const cellCls = (on: boolean, tone: "shop" | "sys", can: boolean) => `flex w-full min-w-0 items-center gap-2 rounded-lg border-2 px-1.5 py-1 text-left ${on ? (tone === "sys" ? "border-violet-400 bg-violet-50" : "border-emerald-400 bg-emerald-50") : "border-transparent"} ${can && !disabled ? "hover:bg-slate-100 cursor-pointer" : "cursor-default"}`;
  const nP = Object.values(pick[aspect]);
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {!only && <span className="text-slate-600">{t("เลือกทีละแถว:", "Pick per row:")}</span>}
        {only ? <span className="text-slate-600">{counts[aspect] ? t(`ต่าง ${counts[aspect]} ตัวเลือก`, `${counts[aspect]} options differ`) : t("ตรงทุกตัวเลือก", "All options match")}</span> : <span className="inline-flex overflow-hidden rounded-md border border-slate-200 bg-white">
          {(["price", "options", "variant_images"] as RowKeepKey[]).map((a) => (
            <button key={a} type="button" onClick={() => setAspect(a)} className={`h-7 px-2 ${aspect === a ? "bg-violet-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
              {LABEL[a]}{counts[a] ? ` · ${t("ต่าง", "diff")} ${counts[a]}` : ""}{Object.keys(pick[a]).length ? ` ✓${Object.keys(pick[a]).length}` : ""}
            </button>
          ))}
        </span>}
        <button type="button" disabled={disabled || !canShop[aspect] || !pickable.length} onClick={() => onPick(aspect, pickable, "shop")} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("ใช้ร้านทั้งหมด", "Use shop for all")}</button>
        <button type="button" disabled={disabled || !canSys[aspect] || !pickable.length} onClick={() => onPick(aspect, pickable, "sys")} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("ใช้ระบบทั้งหมด", "Use system for all")}</button>
        {nP.length > 0 && <button type="button" disabled={disabled} onClick={() => onPick(aspect, Object.keys(pick[aspect]), null)} className="h-7 px-1 text-slate-500 hover:underline">{t("ล้างที่เลือก", "Clear")}</button>}
        {onRun && runN > 0 && <button type="button" disabled={disabled} onClick={() => onRun(aspect)} className="h-7 rounded-md bg-violet-600 px-2 text-white hover:bg-violet-700 disabled:opacity-50">{t(`ทำตามที่เลือก (${runN})`, `Do selected (${runN})`)}</button>}
        <label className="ml-auto inline-flex items-center gap-1 text-slate-600"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />{t("โชว์เฉพาะแถวที่ไม่ตรง", "Only rows that differ")}</label>
      </div>
      {aspect === "variant_images" && (lookBusy || looks == null) && <div className="text-[11px] text-slate-500">{t("กำลังเทียบหน้าตารูปทั้ง 2 ฝั่ง…", "Comparing images on both sides…")}</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-xs">
          <thead className="text-[11px] text-slate-500">
            <tr><th className="px-1.5 py-1">SKU</th><th className="px-1.5 py-1">{t(`บน ${shopName} ตอนนี้`, `On ${shopName} now`)}</th><th className="px-1.5 py-1">{t("ในระบบ (ส่งขึ้นร้าน)", "System (send to shop)")}</th>{aspect === "price" && onPriceEdit && <th className="px-1.5 py-1">{t("หรือพิมพ์ราคาเอง", "Or type a price")}</th>}{onRunOne && <th className="hidden px-1.5 py-1 sm:table-cell">{t("ทำแถวนี้", "This row")}</th>}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => {
              const p = pick[aspect][r.code];
              const lk = lookOf(r);
              const iDiff = imgDiff(r);
              const kept = keptOf(r, aspect);
              const canS = !!r.shop && !r.unmatched && canShop[aspect] && !disabled, canY = !!r.shop && !r.unmatched && !(aspect === "price" && r.bundle) && canSys[aspect] && !disabled;
              return (
                <Fragment key={r.code}>
                <tr className="align-middle">
                  <td className={`px-1.5 py-1.5 font-mono text-[11px] ${r.shop && diffOf(r, aspect) ? "font-semibold text-orange-700" : "text-slate-600"}`}>
                    {r.code}
                    {r.bundle && <div className="font-sans text-[10px] text-slate-500" title={r.bundle}>{t("บนร้านเป็นชุดรวม", "Bundle on shop")}{aspect === "price" ? t(" · ไม่เทียบราคา", " · price not compared") : ""}</div>}
                    {kept && <div className="mt-0.5 flex items-center gap-1 font-sans text-[10px] text-emerald-700">{t("ใช้ของร้าน (จำไว้)", "Keeping shop")}{onUnkeep && <button type="button" disabled={!!busyKey} onClick={() => onUnkeep(aspect, r.code)} className="text-slate-500 underline disabled:opacity-50">{busyKey === `uk-${aspect}-${r.code}` ? "…" : t("เลิกจำ", "undo")}</button>}</div>}
                  </td>
                  <td className="px-1.5 py-1">
                    {r.shop ? (
                      <div className={cellCls(p === "shop", "shop", canS)}>
                        {thumb(r.shop.image, aspect === "variant_images" && iDiff)}
                        <button type="button" disabled={!canS} onClick={() => onPick(aspect, [r.code], "shop")} aria-pressed={p === "shop"} className="min-w-0 flex-1 text-left disabled:cursor-default">
                          <div className={r.nameDiff ? "rounded bg-rose-50 px-1 text-rose-800" : "text-slate-700"}>{r.shop.label || "—"}</div>
                          <div className={`flex flex-wrap items-center gap-1 ${r.priceDiff ? "text-rose-700" : "text-slate-500"}`}>
                            <span className={r.priceDiff ? "rounded bg-rose-50 px-1" : ""}>{priceCell(r.shop)}</span>
                            {lk === "diff" && aspect === "variant_images" && <span className="rounded bg-orange-100 px-1 text-[10px] text-orange-800">{t("รูปต่าง", "Image differs")}</span>}
                            {r.imageMissing && aspect === "variant_images" && <span className="rounded bg-orange-100 px-1 text-[10px] text-orange-800">{t("ไม่มีรูป", "No image")}</span>}
                            {lk === "unknown" && aspect === "variant_images" && <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">{t("เทียบไม่ได้", "Can't compare")}</span>}
                          </div>
                          {p === "shop" && <div className="text-[10px] font-medium text-emerald-700"><Icon name="done" /> {t("ใช้อันนี้", "Use this")}</div>}
                        </button>
                      </div>
                    ) : <span className="text-[11px] text-slate-400">{t("ไม่มีตัวเลือกนี้บนร้าน", "Not on the shop")}</span>}
                  </td>
                  <td className="px-1.5 py-1">
                    {r.unmatched ? (
                      <div className="flex items-center gap-2 px-1.5">
                        {thumb(null, false)}
                        <span className="text-[11px] text-orange-700">{t("จับคู่ SKU ไม่ได้ — รหัสบนร้านไม่ตรงกับ SKU ไหนในระบบ", "No matching SKU — the shop code matches no system SKU")}</span>
                      </div>
                    ) :
                    <div className={cellCls(p === "sys", "sys", canY)}>
                      {thumb(r.sys.image, false)}
                      <button type="button" disabled={!canY} onClick={() => onPick(aspect, [r.code], "sys")} aria-pressed={p === "sys"} className="min-w-0 flex-1 text-left disabled:cursor-default">
                        <div className={r.nameDiff ? "rounded bg-emerald-50 px-1 text-emerald-800" : "text-slate-700"}>{r.sys.label}</div>
                        <div className={r.priceDiff ? "rounded bg-emerald-50 px-1 text-emerald-800" : "text-slate-500"}>{priceCell(r.sys)}</div>
                        {p === "sys" && <div className="text-[10px] font-medium text-violet-700"><Icon name="done" /> {t("ส่งอันนี้ขึ้นร้าน", "Send this")}</div>}
                      </button>
                    </div>}
                  </td>
                  {aspect === "price" && onPriceEdit && (
                    <td className="px-1.5 py-1">
                      <PriceTypeBox value={priceEdit[r.code] ?? null} disabled={disabled || !canPriceEdit || !r.shop || !!r.bundle} onChange={(v) => onPriceEdit(r.code, v)} />
                      {priceEdit[r.code] != null && <div className="text-[10px] font-medium text-violet-700">{t("ส่งราคานี้", "Send this price")}</div>}
                    </td>
                  )}
                  {onRunOne && <td className="hidden px-1.5 py-1 sm:table-cell">{rowBtns(r)}</td>}
                </tr>
                {onRunOne && rowBtns(r) && <tr className="sm:hidden"><td colSpan={4} className="px-1.5 pb-1.5">{rowBtns(r)}</td></tr>}
                </Fragment>
              );
            })}
            {!shown.length && rows.length > 0 && <tr><td colSpan={5} className="px-2 py-3 text-center text-[11px] text-slate-500">{t(`${LABEL[aspect]}ตรงทุกแถว — เอาติ๊ก “โชว์เฉพาะแถวที่ไม่ตรง” ออกเพื่อดูทั้งหมด`, `${LABEL[aspect]} matches on every row — untick “Only rows that differ” to see all`)}</td></tr>}
            {!rows.length && <tr><td colSpan={5} className="px-2 py-3 text-center text-[11px] text-slate-500">{t("ไม่มีตัวเลือก", "No options")}</td></tr>}
          </tbody>
        </table>
      </div>
      {extra?.(aspect)}
      {!canSys[aspect] && <p className="text-[11px] text-amber-700">{t(`ร้านนี้ส่ง${LABEL[aspect]}จากระบบไม่ได้ตอนนี้ — เลือก “ใช้ของร้าน” หรือดูเหตุผลที่แถวเรื่องด้านบน`, `This shop can't take ${LABEL[aspect]} from the system now — pick “shop” or see the reason above`)}</p>}
      <div className="text-[11px] text-slate-500">{t("กดช่องฝั่งไหน = ใช้อันนั้น (กดซ้ำ = ยกเลิก · ยังไม่เลือก = ไม่ทำอะไร) · กรอบส้ม = รูปต่างกัน · กดรูปเพื่อดูใหญ่", "Click a side to use it (click again to clear · no pick = nothing happens) · orange frame = images differ · click an image to enlarge")}</div>
      <ImageLightbox images={pics} index={idx} onClose={() => setIdx(-1)} onIndex={setIdx} />
    </div>
  );
}
