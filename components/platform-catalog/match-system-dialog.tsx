"use client";

/**
 * MatchSystemDialog — "อัปเดตร้านให้ตรงกับระบบ" (ของกลาง) · หน้าเทียบ "บนร้านตอนนี้ → หลังส่ง (ตามระบบ)" แล้วค่อยยืนยันส่ง
 * ใช้: แท็บแพลตฟอร์มของ Parent SKU (ปุ่ม "อัปเดตให้ตรง") · เช็กข้ามร้าน (ไล่แก้ทีละรุ่นตามคิว)
 *
 * ขั้นตอน:
 *   1) เปิด = GET /api/platform-catalog/drift?listing_id (ดึงสดทั้งร้าน + ระบบ) → 4 เรื่อง รูป/รายละเอียด/ชื่อตัวเลือก/ราคา
 *   2) ติ๊กเรื่องที่จะส่ง (ไม่ตรง + ร้านรองรับ ติ๊กไว้ให้ก่อน · เรื่องที่ส่งไม่ได้บอกเหตุผล)
 *   3) ยืนยัน = POST build (ประกอบคำสั่งใหม่จากข้อมูลสด) → ยิงไป API แก้สินค้าบนร้านเดิมทีละคำสั่ง (ตรวจชนกัน/สิทธิ์/ลงประวัติที่ปลายทาง)
 *   รูป = รูปย่อ 2 แถวตามลำดับ (บนร้าน / หลังส่ง) + กดดูรูปใหญ่ (ImageLightbox) · รายละเอียด = เต็ม 2 ฝั่ง วางเทียบ + ไฮไลต์บรรทัดที่ต่าง + ดูแบบที่ขึ้นบนร้าน (เจ้าของเลือก 2026-11-21 ข้อ 1-3)
 *   4) สำเร็จ = POST mark (จำชุดรูปที่ส่ง) → ตรวจใหม่ให้เห็นผล
 * การส่งขึ้นร้านย้อนอัตโนมัติไม่ได้ → หน้านี้คือหน้ายืนยันก่อนส่ง (ต้องกดยืนยันเอง) · ไม่แตะสต๊อก
 *
 * เลือกฝั่งทีละแถว (เจ้าของเลือก 2026-12-14 "อัปเดตให้ตรง เลือกฝั่งทีละแถว · ข้อเสนอ 1-6"):
 *   ตารางตัวเลือก = ที่เลือก ราคา / ชื่อตัวเลือก / รูปตัวเลือก ทีละแถว (กดฝั่งร้าน = ใช้ของร้าน · ฝั่งระบบ = ส่งขึ้นร้าน) · ค่าเริ่มไม่เลือกอะไร
 *   ข้อ 2 รูป: เทียบหน้าตารูปจริง (action image_look · ตัวเทียบรูปกลาง) → กรอบส้ม + ป้าย "รูปต่าง"
 *   ข้อ 3 ปุ่ม ทั้งหมด + "โชว์เฉพาะแถวที่ไม่ตรง" · ข้อ 4 ราคา "ใช้ของร้าน" → ราคาของร้านนี้ในระบบ (Shopee/Lazada · ถามยืนยัน · ย้อนได้)
 *   ข้อ 5 "ใช้ของร้าน" ที่ไม่ได้แก้ระบบ = จำไว้ทีละแถว (keep_rows) ไม่เตือนซ้ำจนกว่าค่าเปลี่ยน · ข้อ 6 ใช้หน้าต่างนี้ทุกร้าน
 *
 * รอบ 2 (เจ้าของเลือก 2026-12-15 "รูปทีละช่อง + สลับทาง + หัวลอย · ข้อเสนอ 1-5 · แบบ ค"):
 *   รูปหลัก/รูปในรายละเอียด เทียบหน้าตาทีละช่อง → กรอบส้มช่องที่ต่าง · เลือกทีละช่อง (ระบบ = ส่งเฉพาะช่องนั้น build slots · ร้าน = ดึงรูปเข้าระบบ adopt_images)
 *   รูปตัวเลือก "ใช้ของร้าน" = ดึงรูปเข้าระบบ (ติ๊กออก = จำไว้เฉย ๆ) · "ใช้กับทุกร้าน" ค่าเริ่มไม่ติ๊ก (ร่างของร้านนี้) · หัว ร้าน/ระบบ ลอยตามตอนเลื่อน
 *
 * รอบ 3 (เจ้าของเลือก 2026-12-15 "แบบ ก กดแล้วทำทันที · ข้อเสนอ 1, 2, 3, 5"): ไม่มีช่องติ๊กแล้ว
 *   ทุกแถว: ส่งของระบบ / ใช้ของร้าน / ข้าม (planFor(เรื่อง, เติมแถวที่ต่าง)) · ปุ่มล่าง "ส่งทุกเรื่องที่ไม่ตรง" · ในตาราง/แถบรูป "ทำตามที่เลือก"
 *   ราคาพิมพ์เองได้ทีละตัวเลือก (Shopee/Lazada set_prices ลงร่าง · ร้านอื่น price_override ส่งอย่างเดียว) · ส่งขึ้นร้าน/บันทึกลงระบบ ถามยืนยัน 1 ครั้งรวม (ask)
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
import { DRIFT_KEYS, DRIFT_LABEL, SLOT_KEYS, descImages, descLines, lineDiff, looksHtml, type DriftItem, type DriftKey, type RowKeepKey, type SlotKey, type VariantTableRow } from "@/lib/platform-listing-drift";
import { useT } from "@/components/i18n";
import { MoneyInput } from "@/components/money-input";

type Check = { listing_id: string; platform_code: string; items: DriftItem[]; issues: DriftKey[]; checked_at: string; external_product_id?: string | null; shop_ref?: string | null; listing_status?: string | null };
/** ชื่อร้านสั้น (แจ้งผลของตัวเปิดหน้าให้เช็ก) */
const SHOP_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };
type Call = { url: string; body: Record<string, unknown>; label: string };
type Step = { label: string; state: "wait" | "run" | "ok" | "fail"; error?: string; warnings?: string[] };
/** คำเตือนจากร้านที่ต้องรีบดู (โชว์กรอบแดงใหญ่ + แจ้งผลมุมจอ) */
const URGENT = /ถูกสร้างใหม่|BigSeller ด่วน|structure/i;

const REVIEW_NOTE: Record<string, string> = {
  tiktok: "TikTok: ส่งชื่อ/รูป/รายละเอียด/ชื่อตัวเลือก แล้ว TikTok ต้องตรวจใหม่ (ปกติไม่เกิน 1 วัน) ระหว่างนั้นร้านยังขายของเดิม · ราคามีผลทันที · ส่งหลายเรื่องพร้อมกัน = ตรวจรอบเดียว",
  lazada: "Lazada: แก้ชื่อ/รูป/รายละเอียดแล้วอาจต้องรอ Lazada ตรวจ (Pending QC) · ราคามีผลทันที",
};
/** เรื่องรูป: "บอกไม่ได้" ก็ติ๊กส่งครั้งแรกได้ (ระบบจำชุดที่ส่งไว้เทียบรอบหน้า) */
const FIRST_SEND: DriftKey[] = ["images", "desc_images", "variant_images"];
const canTick = (it: DriftItem) => it.sendable && (it.state === "diff" || (FIRST_SEND.includes(it.key) && it.state === "unknown"));
/** "ใช้ของร้าน" (ลงร่างของร้านนี้ · ย้อนได้) — เรื่องที่ให้ระบบใช้ตามร้านได้ (ตรงกับ ADOPT_KEYS ฝั่งเซิร์ฟเวอร์) */
const ADOPT_IN_DIALOG: DriftKey[] = ["title", "description", "attrs"];
/** ร้านที่เก็บชื่อสีแยกร้านในร่างได้ (ไม่มี = "ใช้ของร้าน" ต้องแก้ที่ SKU กลาง) */
const OPT_DRAFT_SHOPS = ["shopee", "lazada"];
/** ร้านที่มีราคาแยกร้านในระบบ (ร่าง) — "ใช้ราคาของร้าน" บันทึกลงระบบได้ (ตรงกับ PRICE_DRAFT_EXTRA ฝั่งเซิร์ฟเวอร์) */
const PRICE_DRAFT_SHOPS = ["shopee", "lazada"];
/** เรื่องที่เลือกทีละแถวในตารางตัวเลือก (ไม่มีช่องติ๊กของตัวเอง) */
const ROW_KEYS: RowKeepKey[] = ["price", "options", "variant_images"];
type RowPick = Record<RowKeepKey, Record<string, "shop" | "sys">>;
const NO_PICK: RowPick = { price: {}, options: {}, variant_images: {} };
type Look = "same" | "diff" | "unknown";
type SlotPick = Record<SlotKey, Record<number, "shop" | "sys">>;
/** สิ่งที่จะทำ 1 ครั้ง: ฝั่งที่เลือกทีละแถว/ช่อง + เรื่องที่ส่งทั้งเรื่อง + ราคาที่พิมพ์เอง */
type Plan = { row: RowPick; slot: SlotPick; plain: DriftKey[]; prices: Record<string, number>; label: string };
const NO_SLOT: SlotPick = { images: {}, desc_images: {} };
/** เรื่องที่เลือกในตาราง/แถบรูป (ไม่มีช่องติ๊กของตัวเอง) */
const PICK_KEYS: DriftKey[] = [...ROW_KEYS, ...SLOT_KEYS];
/** ร้านที่มีรูปตัวเลือกแยกร้านในร่าง (ไม่มี = ดึงรูปเข้าระบบต้องแก้ที่ระบบกลาง) */
const VIMG_DRAFT_SHOPS = ["shopee", "lazada"];

export function MatchSystemDialog({ open, listingId, shopName, canPublish, onClose, onChanged, onSent, footerExtra }: {
  open: boolean;
  listingId: string | null;
  shopName: string;
  canPublish: boolean;
  onClose: () => void;
  /** ตรวจใหม่/ส่งแล้ว → ผลล่าสุด (ให้หน้าที่เรียกอัปเดตป้าย) */
  onChanged?: (check: Check) => void;
  /** ส่งขึ้นร้านไปแล้ว (สำเร็จทั้งหมดหรือบางส่วน) */
  onSent?: () => void;
  /** ปุ่มเพิ่มท้ายหน้าต่าง (เช่น "ถัดไป" ในคิวของเช็กข้ามร้าน) */
  footerExtra?: React.ReactNode;
}) {
  const toast = useToast();
  const pushOpen = usePushOpen();
  const { can } = useAuth();
  const canEdit = can("products.platforms.edit");
  const canProd = can("products.edit");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [picked, setPicked] = useState<Set<DriftKey>>(new Set());
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [sending, setSending] = useState(false);
  const [openRows, setOpenRows] = useState<Set<DriftKey>>(new Set());
  /** ชื่อตัวเลือก: ตัวจริงของแต่ละรหัส (เจ้าของเลือก 2026-11-24 ข้อ 2) · sys = ส่งชื่อระบบขึ้นร้าน · shop = ระบบใช้ชื่อร้าน */
  const t = useT();
  /** ตัวจริงทีละแถว ของ ราคา / ชื่อตัวเลือก / รูปตัวเลือก — ค่าเริ่มไม่เลือก (เจ้าของ 2026-12-14) */
  const [rowPick, setRowPick] = useState<RowPick>(NO_PICK);
  /** ข้อ 4: ราคา "ใช้ของร้าน" → บันทึกเป็นราคาของร้านนี้ในระบบด้วย (Shopee/Lazada) */
  const [priceToSys, setPriceToSys] = useState(true);
  /** ยืนยันก่อนทำ (ส่งขึ้นร้าน/บันทึกลงระบบ) — ปุ่มเดียวรวมทุกอย่าง */
  const [ask, setAsk] = useState<Plan | null>(null);
  /** ราคาที่พิมพ์เอง { รหัส: บาท } */
  const [priceEdit, setPriceEdit] = useState<Record<string, number>>({});
  /** ข้อ 2: ผลเทียบหน้าตารูปตัวเลือก (รหัส → same/diff/unknown) · null = ยังไม่เทียบ */
  const [looks, setLooks] = useState<Record<string, Look> | null>(null);
  const [lookBusy, setLookBusy] = useState(false);
  /** รูปหลัก/รูปในรายละเอียด: ฝั่งที่เลือกทีละช่อง · ผลเทียบหน้าตาทีละช่อง · ร้านนี้ส่งทีละช่องได้ไหม */
  const [slotPick, setSlotPick] = useState<SlotPick>(NO_SLOT);
  const [slotLooks, setSlotLooks] = useState<Record<SlotKey, Look[]> | null>(null);
  const [slotable, setSlotable] = useState<Record<SlotKey, boolean>>({ images: true, desc_images: true });
  /** แบบ ค: รูปที่ดึงจากร้าน ใช้กับทุกร้าน (แทนรูปเดิมในระบบกลาง) · ค่าเริ่ม = เฉพาะร่างของร้านนี้ */
  const [imgCentral, setImgCentral] = useState(false);
  /** รูปตัวเลือก "ใช้ของร้าน" = ดึงรูปเข้าระบบ (ไม่ติ๊ก = จำไว้เฉย ๆ) */
  const [vimgToSys, setVimgToSys] = useState(true);
  /** ข้อ 5: ใช้ชื่อร้านกับทุกร้าน (แก้ Color Th ของ SKU กลาง) — ค่าเริ่มต้นเปิด (ต้องมีสิทธิ์แก้สินค้า) */
  const [optCentral, setOptCentral] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // คำต้องห้าม (2026-12-01 ข้อ 8, 10): เช็กชื่อ/รายละเอียดที่จะส่ง · คำที่ร้านแบน = ถามก่อนส่ง
  const words = useBannedWords(open);

  // 🐛 2026-11-21: เดิม apply/load ขึ้นกับ onChanged (หน้าที่เรียกส่งฟังก์ชันใหม่ทุกครั้งที่วาด) → ผลออก → หน้าที่เรียกอัปเดตป้าย → วาดใหม่
  //    → load ตัวใหม่ → useEffect โหลดซ้ำวนไม่จบ (ปุ่มยืนยันจางเพราะ "กำลังโหลด" ตลอด · ติ๊กแล้วถูกรีเซ็ต · ถามร้านซ้ำ ๆ)
  //    → เก็บ onChanged ไว้ใน ref · โหลดใหม่เฉพาะตอนเปิด/เปลี่ยนรายการ
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const apply = useCallback((c: Check) => {
    setCheck(c);
    // ราคาไม่ติ๊กไว้ให้ก่อน — ร้านมักตั้งราคาเต็มสูงไว้ทำโปร ต้องให้คนดูแล้วติ๊กเอง
    // เรื่องที่มีคำเตือน "ตรวจก่อนส่ง" (เช่น รายละเอียดมาจากร่างที่แก้ไว้) ก็ไม่ติ๊กไว้ให้
    // ข้อมูลจำเพาะ (2026-11-23) ไม่ติ๊กไว้ให้ — ค่าระบบส่วนใหญ่มาจากค่าเริ่มต้นของร้าน อาจทับค่าที่ตั้งบนร้านไว้แล้วโดยตั้งใจ
    // เจ้าของ 2026-12-14: ค่าเริ่มไม่ติ๊กอะไรเลย (ทั้งเรื่องและทีละแถว) — ดูแล้วเลือกเอง
    setPicked(new Set());
    setPriceEdit({});
    setRowPick(NO_PICK);
    setSlotPick(NO_SLOT);
    onChangedRef.current?.(c);
  }, []);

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
  useEffect(() => { if (open) void load(); else { setCheck(null); setSteps(null); setError(null); setLooks(null); setSlotLooks(null); } }, [open, load]);
  // ข้อ 2: เทียบหน้าตารูปตัวเลือก (ดึงรูปทั้ง 2 ฝั่ง · ช้ากว่าตรวจปกติ → ทำแยกหลังเปิด ไม่บังหน้า)
  const hasTable = !!check?.items.some((i) => (i.key === "options" && (i.table?.length ?? 0) > 0 && i.table!.some((r) => r.shop?.image && r.sys.image))
    || ((i.key === "images" || i.key === "desc_images") && (i.media?.before.length ?? 0) > 0 && (i.media?.after.length ?? 0) > 0));
  useEffect(() => {
    if (!open || !listingId || !hasTable) return;
    let alive = true;
    setLookBusy(true);
    apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "image_look", listing_id: listingId }) })
      .then((r) => r.json()).then((j) => {
        if (!alive) return;
        setLooks((j?.looks ?? {}) as Record<string, Look>);
        if (j?.slots) setSlotLooks(j.slots as Record<SlotKey, Look[]>);
        if (j?.slotable) setSlotable(j.slotable as Record<SlotKey, boolean>);
      })
      .catch(() => { if (alive) { setLooks({}); setSlotLooks({ images: [], desc_images: [] }); } })
      .finally(() => { if (alive) setLookBusy(false); });
    return () => { alive = false; };
  }, [open, listingId, hasTable, check?.checked_at]);

  const items = check?.items ?? [];
  const diffN = items.filter((i) => i.state === "diff").length;
  // ชื่อตัวเลือก: แถวที่เลือก "ของร้าน" = ระบบใช้ชื่อร้าน (ไม่ส่งขึ้นร้าน) · ไม่มีแถว "ของระบบ" = ไม่ส่งเรื่องชื่อตัวเลือก
  const canPriceToSys = !!check && PRICE_DRAFT_SHOPS.includes(check.platform_code) && canEdit;
  const imgCentralOn = imgCentral && canProd;
  /** รูปตัวเลือก TikTok/LINE ไม่มีรูปแยกร้าน → ดึงเข้าระบบได้เฉพาะแบบทุกร้าน */
  const vimgNeedCentral = !!check && !VIMG_DRAFT_SHOPS.includes(check.platform_code);
  /** สรุปจากฝั่งที่เลือก (ใช้ทั้งหน้าจอ และตอนทำจริงตาม Plan) */
  const derive = (rp: RowPick, sp: SlotPick, prices: Record<string, number>, plain: DriftKey[]) => {
    const codesOf = (k: RowKeepKey, v: "shop" | "sys") => Object.entries(rp[k]).filter(([, x]) => x === v).map(([c]) => c);
    const slotIdx = (k: SlotKey, v: "shop" | "sys") => Object.entries(sp[k]).filter(([, x]) => x === v).map(([i]) => Number(i)).sort((a, b) => a - b);
    const shopCodes = codesOf("options", "shop");
    const priceShop = codesOf("price", "shop"), vimgShop = codesOf("variant_images", "shop");
    const typed = Object.keys(prices);
    const imgShopN = slotIdx("images", "shop").length + slotIdx("desc_images", "shop").length;
    const vimgAdopt = vimgShop.length > 0 && vimgToSys && canEdit && (!vimgNeedCentral || imgCentralOn);
    const shopN = shopCodes.length + priceShop.length + vimgShop.length + imgShopN;
    const saveN = (priceShop.length && priceToSys && canPriceToSys ? priceShop.length : 0) + imgShopN + (vimgAdopt ? vimgShop.length : 0) + (canPriceToSys ? typed.length : 0);
    const keys = [...plain.filter((k) => !PICK_KEYS.includes(k)), ...ROW_KEYS.filter((k) => codesOf(k, "sys").length > 0 || (k === "price" && typed.length > 0)), ...SLOT_KEYS.filter((k) => slotIdx(k, "sys").length > 0)];
    return { codesOf, slotIdx, shopCodes, priceShop, vimgShop, typed, imgShopN, vimgAdopt, shopN, saveN, keys };
  };
  const D = derive(rowPick, slotPick, priceEdit, [...picked]);
  const { shopCodes, priceShop, vimgShop, imgShopN, vimgAdopt, shopN } = D;
  const sendKeys = D.keys;
  /** ส่งรูปช่องที่เลือกแล้ว บนร้านจะตรงระบบครบทุกช่องไหม (ครบ = จำว่าส่งแล้ว · ไม่ครบ = ยังเตือนต่อ) */
  const slotN = (k: SlotKey) => { const it = items.find((i) => i.key === k); return Math.max(it?.media?.before.length ?? 0, it?.media?.after.length ?? 0); };
  const slotFull = (k: SlotKey, sp: SlotPick) => {
    if (!slotable[k]) return true;
    for (let i = 0; i < slotN(k); i++) if (sp[k][i] !== "sys" && slotLooks?.[k]?.[i] !== "same") return false;
    return true;
  };
  // ───── รอบ 3: กดทำทีละเรื่อง ─────
  /** ราคา: แถวเดียวผิดกติการ้าน (เช่น ราคาปกติไม่สูงกว่าราคาลด) อย่าล็อกทั้งเรื่อง — เลือกทีละแถว/พิมพ์เองได้ ส่งจริงตรวจเฉพาะแถวที่เลือก */
  const priceItem = items.find((i) => i.key === "price");
  const priceOpen = !!priceItem && canPublish && !priceItem.ignored && (priceItem.sendable || (priceItem.state === "diff" && !!priceItem.cannot));
  const canTickX = (it: DriftItem) => canTick(it) || (it.key === "price" && priceOpen);
  const optTable = items.find((i) => i.key === "options")?.table ?? [];
  /** แถวที่ยังต่าง (ไม่นับแถวที่จำไว้ว่าใช้ของร้าน) */
  const rowDiff = (k: RowKeepKey) => optTable.filter((r) => r.shop && !(k === "price" ? r.kept?.price : k === "options" ? r.kept?.name : r.kept?.image)
    && (k === "price" ? r.priceDiff : k === "options" ? r.nameDiff : r.imageMissing || looks?.[r.code.trim().toUpperCase()] === "diff")).map((r) => r.code);
  const slotDiff = (k: SlotKey) => { const n = slotN(k); const lk = slotLooks?.[k]; return Array.from({ length: n }, (_, i) => i).filter((i) => !lk || lk[i] !== "same"); };
  /** แผน: เรื่องเดียว / ทุกเรื่อง · fill = เติมแถว/ช่องที่ต่างและยังไม่ได้เลือก ด้วยฝั่งนี้ · null = ทำเฉพาะที่เลือกไว้ */
  const planFor = (scope: DriftKey | "all", fill: "sys" | "shop" | null): Plan => {
    const inScope = (k: DriftKey) => scope === "all" || scope === k;
    const itemOf = (k: DriftKey) => items.find((i) => i.key === k);
    const sendable = (k: DriftKey) => { const it = itemOf(k); return !!it && (scope === "all" ? canTick(it) : canTickX(it)) && canPublish && !(scope === "all" && it.note?.startsWith("ตรวจก่อนส่ง")); };
    const row = { price: {}, options: {}, variant_images: {} } as RowPick;
    const slot = { images: {}, desc_images: {} } as SlotPick;
    for (const k of ROW_KEYS) if (inScope(k)) {
      row[k] = { ...rowPick[k] };
      if (fill && (fill === "sys" ? sendable(k) : canEdit)) for (const c of rowDiff(k)) if (!row[k][c] && !(k === "price" && priceEdit[c] != null)) row[k][c] = fill;
    }
    for (const k of SLOT_KEYS) if (inScope(k)) {
      slot[k] = { ...slotPick[k] };
      if (fill && (fill === "sys" ? sendable(k) : canEdit)) for (const i of slotDiff(k)) if (!slot[k][i] && (fill === "sys" || items.find((x) => x.key === k)?.media?.before[i])) slot[k][i] = fill;
    }
    const plain = scope === "all" ? items.filter((i) => !PICK_KEYS.includes(i.key) && sendable(i.key)).map((i) => i.key) : PICK_KEYS.includes(scope) || fill === "shop" ? [] : [scope];
    return { row, slot, plain, prices: inScope("price") ? { ...priceEdit } : {}, label: scope === "all" ? t("ทุกเรื่องที่ไม่ตรง", "everything that differs") : DRIFT_LABEL[scope] };
  };
  /** ปุ่มท้ายแถว/ใต้รูป (2026-12-15 "ส่งทีละ SKU / ทีละรูป"): ทำเฉพาะแถว/ช่องนั้น · ราคาที่พิมพ์ไว้ในแถวนั้น = ส่งราคาที่พิมพ์ */
  const planOne = (key: RowKeepKey | SlotKey, id: string | number, side: "shop" | "sys"): Plan => {
    const row = { price: {}, options: {}, variant_images: {} } as RowPick;
    const slot = { images: {}, desc_images: {} } as SlotPick;
    const typed = key === "price" && side === "sys" && priceEdit[String(id)] != null;
    if (SLOT_KEYS.includes(key as SlotKey)) slot[key as SlotKey] = { [Number(id)]: side };
    else if (!typed) row[key as RowKeepKey] = { [String(id)]: side };
    return { row, slot, plain: [], prices: typed ? { [String(id)]: priceEdit[String(id)] } : {}, label: SLOT_KEYS.includes(key as SlotKey) ? `${DRIFT_LABEL[key]} ${t("ช่อง", "slot")} ${Number(id) + 1}` : `${DRIFT_LABEL[key]} ${id}` };
  };
  /** กดแล้ว: ส่งขึ้นร้าน/บันทึกลงระบบ = ถามยืนยัน 1 ครั้ง · อย่างอื่น (จำไว้/ใช้ชื่อร้าน) ทำเลย */
  const request = (plan: Plan) => {
    const d = derive(plan.row, plan.slot, plan.prices, plan.plain);
    if (!d.keys.length && !d.shopN) { toast.info(t("ไม่มีอะไรให้ทำ — เลือกฝั่งในตาราง/แถบรูปก่อน", "Nothing to do — pick a side first")); return; }
    if (d.keys.length || d.saveN) { setAsk(plan); return; }
    void send(plan);
  };
  const excludedAll = items.filter((i) => canTick(i) && i.note?.startsWith("ตรวจก่อนส่ง")).map((i) => DRIFT_LABEL[i.key]);
  const allPlanN = items.filter((i) => canTick(i) && !i.note?.startsWith("ตรวจก่อนส่ง")).length;
  const pickSlot = (k: SlotKey, idx: number[], v: "shop" | "sys" | null) => setSlotPick((p) => {
    const m = { ...p[k] };
    for (const i of idx) { if (v == null || (idx.length === 1 && m[i] === v)) delete m[i]; else m[i] = v; }
    return { ...p, [k]: m };
  });
  const tickN = sendKeys.length;
  // คำที่ร้านแบน: เช็กชื่อ/รายละเอียดที่ยังไม่ตรง (จะส่งได้ทุกเมื่อจากปุ่มแถว)
  const wordHits = useMemo<WordHit[]>(() => {
    if (!check || !words.length) return [];
    const out: WordHit[] = [];
    for (const k of ["title", "description"] as const) {
      if ((check.items ?? []).find((i) => i.key === k)?.state !== "diff") continue;
      const it = (check.items ?? []).find((i) => i.key === k);
      if (!it) continue;
      out.push(...findBannedWords(k === "title" ? it.after : (it.text?.after ?? it.after), words, check.platform_code, k === "title" ? "ชื่อ" : "รายละเอียด"));
    }
    return out;
  }, [check, words]);
  const banHitsOf = (keys: DriftKey[]) => wordHits.filter((h) => h.kind === "ban" && ((h.where === "ชื่อ" && keys.includes("title")) || (h.where === "รายละเอียด" && keys.includes("description"))));
  const optCentralOn = optCentral && canProd;

  const postDrift = async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ listing_id: listingId, ...body }) });
    const j = await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    return j as { check?: Check | null; before?: unknown; changed?: { code: string; name: string }[]; warnings?: string[] };
  };
  /** ข้อ 1: ข้าม (ถือว่าตรง) / เลิกข้าม — จำไว้จนกว่าฝั่งร้านหรือระบบเปลี่ยน */
  const setIgnore = async (key: DriftKey, on: boolean) => {
    setBusyKey(`ig-${key}`);
    try {
      const j = await postDrift({ action: on ? "ignore" : "unignore", key });
      if (j.check) apply(j.check);
      if (on) toast.undo(`ข้าม “${DRIFT_LABEL[key]}” ไว้แล้ว — ถ้าบนร้านหรือในระบบเปลี่ยนอีกจะเตือนใหม่`, () => void setIgnore(key, false), { ms: 8000 });
      else toast.success(`เลิกข้าม “${DRIFT_LABEL[key]}” แล้ว`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyKey(null); }
  };
  /** ข้อ 4: ใช้ของร้าน (ชื่อ/รายละเอียด/ข้อมูลจำเพาะ → ร่างของร้านนี้ · ย้อนได้) */
  const adoptKey = async (key: DriftKey) => {
    setBusyKey(`ad-${key}`);
    try {
      const j = await postDrift({ action: "adopt", key });
      if (j.check) apply(j.check);
      const before = j.before;
      toast.undo(`ระบบใช้${DRIFT_LABEL[key]}ของร้านแล้ว (ร่างของร้านนี้ · ร้านอื่นไม่เปลี่ยน)`, () => {
        void postDrift({ action: "adopt_undo", key, before }).then((u) => { if (u.check) apply(u.check); toast.success("ย้อนกลับแล้ว"); }).catch((e) => toast.error((e as Error).message));
      }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyKey(null); }
  };
  /** เลือกฝั่งทีละแถว · v null = ไม่เลือก (กดซ้ำ = ยกเลิก) */
  const pickRow = (key: RowKeepKey, codes: string[], v: "shop" | "sys" | null) => setRowPick((p) => {
    const m = { ...p[key] };
    for (const c of codes) { if (v == null || (codes.length === 1 && m[c] === v)) delete m[c]; else m[c] = v; }
    return { ...p, [key]: m };
  });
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
        toast.undo(`แทนคำใน${DRIFT_LABEL[key]}แล้ว: ${(j.replaced ?? []).join(", ")} (ร่างของร้านนี้)`, () => {
          void postDrift({ action: "adopt_undo", key, before }).then((u) => { if (u.check) apply(u.check); toast.success("ย้อนกลับแล้ว"); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 10000 });
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyKey(null); }
  };

  /** ทำตามแผน (ยืนยันแล้ว หรือไม่ต้องยืนยัน) */
  const send = async (plan: Plan) => {
    const { codesOf, slotIdx, shopCodes, priceShop, vimgShop, imgShopN, vimgAdopt, typed, keys } = derive(plan.row, plan.slot, plan.prices, plan.plain);
    const tickN = keys.length;
    if (!listingId || (!tickN && !shopCodes.length && !priceShop.length && !vimgShop.length && !imgShopN) || !check) return;
    // เปิดหน้าให้เช็กหลังส่ง (ของกลาง push-open · ตั้งค่าต่อคน ค่าเริ่มต้นปิด) — ต้องเรียกก่อน await (ยังอยู่ในจังหวะกด)
    const session = pushOpen.prepare(tickN ? [{ code: check.platform_code }] : []);
    let opened = false;
    setSending(true); setSteps(null);
    try {
      // ชื่อตัวเลือก "ของร้าน" → ระบบใช้ชื่อร้านก่อน (ไม่แตะร้าน) · แล้วค่อยส่งเรื่องอื่น (ชื่อที่เลือก "ของระบบ" ยังต่างอยู่ = ส่งตามเดิม)
      if (shopCodes.length) {
        const j = await postDrift({ action: "adopt_options", codes: shopCodes, central: optCentralOn });
        (j.warnings ?? []).forEach((w) => toast.warning(w));
        const before = j.before;
        toast.undo(`ระบบใช้ชื่อตัวเลือกของร้านแล้ว ${(j.changed ?? []).length} ชื่อ${optCentralOn ? " (แก้ Color Th ที่ SKU กลาง — ทุกร้านเปลี่ยนตาม)" : " (ร่างของร้านนี้)"}`, () => {
          void postDrift({ action: "adopt_options_undo", before }).then((u) => { if (u.check) apply(u.check); toast.success("ย้อนชื่อตัวเลือกแล้ว"); }).catch((e) => toast.error((e as Error).message));
        }, { ms: 12000 });
        if (!keys.length && !priceShop.length && !vimgShop.length && !imgShopN) { if (j.check) apply(j.check); setRowPick((r) => ({ ...r, options: {} })); return; }
      }
      // ราคา "ใช้ของร้าน": บันทึกเป็นราคาของร้านนี้ในระบบ (ข้อ 4) หรือจำไว้เฉย ๆ (ข้อ 5)
      let last: Check | null = null;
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
      if (!keys.length) { if (last) apply(last); return; }
      const only = Object.fromEntries(ROW_KEYS.filter((k) => keys.includes(k)).map((k) => [k, k === "price" ? [...new Set([...codesOf(k, "sys"), ...typed])] : codesOf(k, "sys")]));
      const slots = Object.fromEntries(SLOT_KEYS.filter((k) => keys.includes(k) && slotable[k]).map((k) => [k, slotIdx(k, "sys")]));
      const price_override = typed.length && !canPriceToSys ? typedMap : undefined;
      const b = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "build", listing_id: listingId, keys, only, slots, price_override }) }).then((r) => r.json());
      if (b.error) throw new Error(b.error);
      const calls = (b.calls ?? []) as Call[];
      const skipped = (b.skipped ?? []) as { key: DriftKey; reason: string }[];
      if (!calls.length) { toast.info(skipped.length ? `ไม่มีอะไรต้องส่ง — ${skipped.map((s) => `${DRIFT_LABEL[s.key]}: ${s.reason}`).join(" · ")}` : "ไม่มีอะไรต้องส่ง"); await load(); return; }
      const st: Step[] = calls.map((c) => ({ label: c.label, state: "wait" }));
      setSteps([...st]);
      let failed = false;
      for (let i = 0; i < calls.length; i++) {
        st[i] = { ...st[i], state: "run" }; setSteps([...st]);
        const r = await apiFetch(calls[i].url, { method: "POST", body: JSON.stringify(calls[i].body) });
        const j = await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }));
        const err = !r.ok || j.ok === false || j.error ? (j.error || (r.status === 409 ? "มีคนแก้บนร้านระหว่างนี้ — ปิดแล้วเปิดใหม่เพื่อดูข้อมูลล่าสุด" : `HTTP ${r.status}`)) : null;
        const warns = Array.isArray(j.warnings) ? (j.warnings as unknown[]).map(String).filter(Boolean) : [];
        st[i] = { ...st[i], state: err ? "fail" : "ok", error: err ?? undefined, warnings: warns }; setSteps([...st]);
        const urgent = warns.filter((w) => URGENT.test(w));
        if (urgent.length) toast.error(urgent.join(" · "));
        if (err) { failed = true; break; }
      }
      const doneKeys = failed ? [] : keys.filter((k) => !SLOT_KEYS.includes(k as SlotKey) || slotFull(k as SlotKey, plan.slot));
      if (!failed) { setRowPick(NO_PICK); setSlotPick(NO_SLOT); setPriceEdit({}); }
      const m = await apiFetch("/api/platform-catalog/drift", { method: "POST", body: JSON.stringify({ action: "mark", listing_id: listingId, keys: doneKeys }) }).then((r) => r.json()).catch(() => null);
      if (m?.check) apply(m.check as Check);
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
      if (failed) toast.error("ส่งไม่ครบ — ดูรายการที่ไม่สำเร็จในหน้าต่าง");
      else toast.success(`ส่งขึ้น ${shopName} แล้ว${skipped.length ? ` (ข้าม ${skipped.length} เรื่อง)` : ""}`);
    } catch (e) { toast.error(`ส่งไม่สำเร็จ: ${(e as Error).message}`); }
    finally {
      if (!opened) session.finish([]);   // ไม่ได้ส่งอะไรสำเร็จ → ปิดแท็บที่เปิดรอไว้
      setSending(false);
    }
  };

  const reviewNote = check ? REVIEW_NOTE[check.platform_code] : null;
  const sorted = useMemo(() => [...items].sort((a, b) => (a.state === "diff" ? 0 : 1) - (b.state === "diff" ? 0 : 1)), [items]);

  return (
    <>
    {ask && (() => {
      const d = derive(ask.row, ask.slot, ask.prices, ask.plain);
      const bans = banHitsOf(d.keys);
      const sendBits = d.keys.map((k) => {
        if (k === "price") { const n = new Set([...d.codesOf("price", "sys"), ...d.typed]).size; return `${DRIFT_LABEL[k]} ${n} ${t("ตัว", "options")}`; }
        if (ROW_KEYS.includes(k as RowKeepKey)) return `${DRIFT_LABEL[k]} ${d.codesOf(k as RowKeepKey, "sys").length} ${t("ตัว", "options")}`;
        if (SLOT_KEYS.includes(k as SlotKey)) { const ix = d.slotIdx(k as SlotKey, "sys"); return slotable[k as SlotKey] && ix.length < slotN(k as SlotKey) ? `${DRIFT_LABEL[k]} ${t("ช่อง", "slot")} ${ix.map((i) => i + 1).join(", ")}` : `${DRIFT_LABEL[k]} ${t("ทั้งชุด", "whole set")}`; }
        return DRIFT_LABEL[k];
      });
      const lines = [
        d.keys.length ? t(`ส่งขึ้น ${shopName}: ${sendBits.join(" · ")} (ย้อนจากระบบไม่ได้ — ต้องแก้บนร้านเอง)`, `Send to ${shopName}: ${sendBits.join(" · ")} (can't be undone from here)`) : "",
        d.typed.length ? (canPriceToSys ? t(`ราคาที่พิมพ์ ${d.typed.map((c) => `${c} ฿${ask.prices[c]}`).join(", ")} → บันทึกเป็นราคาของร้านนี้ในระบบด้วย`, `Typed prices saved as this shop's price`) : t(`ราคาที่พิมพ์ ${d.typed.map((c) => `${c} ฿${ask.prices[c]}`).join(", ")} → ส่งขึ้นร้านอย่างเดียว (${shopName} ไม่มีราคาแยกร้านในระบบ)`, `Typed prices are sent only`)) : "",
        d.priceShop.length && priceToSys && canPriceToSys ? t(`ราคาร้าน ${d.priceShop.length} ตัว → ราคาของร้านนี้ในระบบ`, `${d.priceShop.length} shop prices → this shop's system price`) : d.priceShop.length ? t(`จำว่าใช้ราคาร้าน ${d.priceShop.length} ตัว`, `Keep ${d.priceShop.length} shop prices`) : "",
        d.shopCodes.length ? t(`ใช้ชื่อตัวเลือกของร้าน ${d.shopCodes.length} ชื่อ${optCentralOn ? " (SKU กลาง)" : " (ร่างร้านนี้)"}`, `Use ${d.shopCodes.length} shop option names`) : "",
        d.imgShopN ? t(`ดึงรูปร้าน ${d.imgShopN} รูปเข้าระบบ${imgCentralOn ? " ทุกร้าน" : " (ร้านนี้)"}`, `Save ${d.imgShopN} shop images`) : "",
        d.vimgShop.length ? (d.vimgAdopt ? t(`ดึงรูปตัวเลือกร้าน ${d.vimgShop.length} ตัวเข้าระบบ`, `Save ${d.vimgShop.length} shop option images`) : t(`จำว่าใช้รูปร้าน ${d.vimgShop.length} ตัว`, `Keep ${d.vimgShop.length} shop images`)) : "",
        ask.label === t("ทุกเรื่องที่ไม่ตรง", "everything that differs") && excludedAll.length ? t(`ไม่รวม ${excludedAll.join(", ")} (มีคำเตือน “ตรวจก่อนส่ง” — กดที่แถวเองถ้าจะส่ง)`, `Not included: ${excludedAll.join(", ")} (needs review)`) : "",
        bans.length ? t(`⚠ เจอคำที่ร้านแบน ${bans.map((h) => `"${h.word}" (${h.where})`).join(", ")} — ร้านอาจซ่อน/แบนสินค้า`, `⚠ Banned words: ${bans.map((h) => h.word).join(", ")}`) : "",
        d.saveN ? t("ที่บันทึกลงระบบย้อนได้จากแจ้งผลมุมจอ · รูปเดิมไม่ถูกลบ", "System changes can be undone from the notice") : "",
      ].filter(Boolean);
      return (
        <ConfirmDialog open onClose={() => setAsk(null)} variant={bans.length ? "danger" : undefined}
          onConfirm={() => { const pl = ask; setAsk(null); void send(pl); }}
          title={d.keys.length ? t(`ส่ง${ask.label}ขึ้น ${shopName}?`, `Send ${ask.label} to ${shopName}?`) : t("บันทึกของร้านลงระบบ?", "Save the shop's values to the system?")}
          message={lines.join("\n")}
          confirmText={d.keys.length ? (bans.length ? t("ส่งทั้งที่มีคำนี้", "Send anyway") : t("ส่งเลย", "Send")) : t("บันทึกลงระบบ", "Save to system")} cancelText={t("กลับไปดู", "Go back")} />
      );
    })()}
    <ERPModal open={open} onClose={() => { if (!sending) onClose(); }} size="xl" closeOnBackdrop={!sending}
      title={`อัปเดต ${shopName} ให้ตรงกับระบบ`}
      description={check ? (diffN ? t(`ไม่ตรงกับระบบ ${diffN} เรื่อง — กดปุ่มที่แต่ละเรื่องได้เลย หรือ “ส่งทุกเรื่องที่ไม่ตรง” ด้านล่าง (ถามยืนยันก่อนส่งเสมอ)`, `${diffN} items differ — use each row's buttons, or “Send everything that differs” below (always asks first)`) : t("ทุกเรื่องตรงกับระบบแล้ว", "Everything matches")) : t("กำลังเทียบข้อมูลบนร้านกับระบบ…", "Comparing the shop with the system…")}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} disabled={loading || sending} className="h-9 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Icon name="refresh" />ตรวจใหม่</button>
          {footerExtra}
          <span className="ml-auto" />
          <button type="button" onClick={onClose} disabled={sending} className="h-9 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">ปิด</button>
          {canPublish && <PushOpenGearButton />}
          {/* ปุ่มกดไม่ได้ = บอกเหตุผลเสมอ (ไม่ปล่อยปุ่มจางเฉย ๆ) */}
          {canPublish && !sending && !loading && !allPlanN && (
            <span className="text-xs text-slate-500">{diffN ? t("เรื่องที่ไม่ตรงมีคำเตือน — กดที่แถวเอง", "Remaining items need review — use the row buttons") : t("ตรงกับระบบแล้ว ไม่มีอะไรต้องส่ง", "Already matches — nothing to send")}</span>
          )}
          {canPublish ? (
            <button type="button" onClick={() => request(planFor("all", "sys"))} disabled={!allPlanN || sending || loading}
              className="h-9 px-4 text-sm text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">
              {sending ? t("กำลังส่ง…", "Sending…") : t(`ส่งทุกเรื่องที่ไม่ตรง (${allPlanN})`, `Send everything that differs (${allPlanN})`)}
            </button>
          ) : <span className="text-xs text-slate-500">{t("ไม่มีสิทธิ์ส่งขึ้นร้านจริง — ดูได้อย่างเดียว", "No permission to publish — view only")}</span>}
        </div>
      }>
      {loading && !check ? (
        <div className="py-10 text-center text-sm text-slate-500">กำลังดึงข้อมูลจาก {shopName} และสินค้าในระบบ…</div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-700">ตรวจไม่สำเร็จ: {error}</div>
      ) : check ? (
        <div className="space-y-2 text-sm">
          {/* หัวลอย (รอบ 2 ข้อ 4): ร้าน = เขียว · ระบบ = ม่วง — สีเดียวกับกรอบที่เลือกในตาราง/แถบรูป */}
          <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-white/95 px-1 py-1.5 text-[11px] backdrop-blur">
            <span className="inline-flex items-center gap-1 text-emerald-800"><span className="h-2.5 w-2.5 rounded-sm border-2 border-emerald-400 bg-emerald-50" />{t(`บน ${shopName} ตอนนี้`, `On ${shopName} now`)} <span className="text-slate-400">{t("(ซ้าย / แถวบน)", "(left / top row)")}</span></span>
            <span className="inline-flex items-center gap-1 text-violet-800"><span className="h-2.5 w-2.5 rounded-sm border-2 border-violet-400 bg-violet-50" />{t("หลังส่ง = ในระบบ", "After send = system")} <span className="text-slate-400">{t("(ขวา / แถวล่าง)", "(right / bottom row)")}</span></span>
            <span className="inline-flex items-center gap-1 text-orange-700"><span className="h-2.5 w-2.5 rounded-sm border-2 border-orange-400" />{t("ไม่ตรง", "Differs")}</span>
          </div>
          {items.filter((i) => i.cannot?.startsWith("ห้ามส่ง")).map((i) => (
            <div key={`block-${i.key}`} className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <Icon name="warning" /><span>{DRIFT_LABEL[i.key]}: {i.cannot}</span>
            </div>
          ))}
          {/* อ่านก่อนเริ่ม: ร้านนี้ต้องรอตรวจไหม + จะส่งอะไรบ้าง (เจ้าของ 2026-11-21 "เช็ค tiktok ให้หน่อยดูงงๆ") */}
          {reviewNote && (
            <div className="flex items-start gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"><Icon name="info" /><span>{reviewNote}</span></div>
          )}
          {shopN + tickN > 0 && (
            <div className="text-xs text-slate-600">{t(`เลือกไว้ในตาราง/แถบรูป ${shopN + Object.values(rowPick).reduce((n, m) => n + Object.values(m).filter((x) => x === "sys").length, 0) + Object.values(slotPick).reduce((n, m) => n + Object.values(m).filter((x) => x === "sys").length, 0) + D.typed.length} รายการ — กด “ทำตามที่เลือก” ในกล่องนั้น หรือ “ส่งทุกเรื่องที่ไม่ตรง” (รวมที่เลือกไว้)`, `Picks in the tables — use “Do selected” in that box, or “Send everything that differs”`)}</div>
          )}
          <WordHitsBanner hits={wordHits} busy={busyKey === "words"} onReplace={canEdit ? () => void replaceWords() : undefined} />
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[34rem] text-left">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr><th className="w-8 px-2 py-2" /><th className="px-2 py-2">เรื่อง</th><th className="px-2 py-2">บนร้านตอนนี้</th><th className="px-2 py-2">หลังส่ง (ตามระบบ)</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((it) => (
                  <Fragment key={it.key}>
                  <tr className={it.state === "diff" ? "" : "text-slate-500"}>
                    <td className="px-2 py-2 align-top">
                      {PICK_KEYS.includes(it.key) && (it.state === "diff" || canTick(it)) ? <span title={SLOT_KEYS.includes(it.key as SlotKey) ? t("เลือกทีละรูปในแถบรูปด้านล่าง", "Pick per image below") : t("เลือกทีละแถวในตารางตัวเลือก", "Pick per row in the options table")} className="text-slate-400"><Icon name="list" /></span> : null}
                    </td>
                    <td className="px-2 py-2 align-top">
                      <div className="font-medium text-slate-800">{DRIFT_LABEL[it.key]}</div>
                      <span className={`mt-0.5 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] ${it.state === "diff" ? "border-amber-200 bg-amber-50 text-amber-800" : it.state === "same" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-500"}`}>
                        <Icon name={it.state === "diff" ? "warning" : it.state === "same" ? "done" : "info"} />{it.summary}
                      </span>
                      {/* ข้อ 1 ข้าม (ถือว่าตรง) · ข้อ 4 ใช้ของร้าน (เจ้าของเลือก 2026-11-24) */}
                      {(canEdit || canPublish) && !sending && (it.ignored || it.state === "diff" || canTick(it)) && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {/* รอบ 3 แบบ ก: กดแล้วทำทันที (ส่งขึ้นร้านถามยืนยันก่อน) */}
                          {canTickX(it) && canPublish && !it.ignored && (
                            <button type="button" disabled={!!busyKey || loading} onClick={() => request(planFor(it.key, "sys"))} title={t("ส่งค่าของระบบเรื่องนี้ขึ้นร้าน (ถามยืนยันก่อน) — แถว/ช่องที่เลือก “ใช้ของร้าน” ไว้ทำตามที่เลือก", "Send the system value for this item (asks first)")}
                              className="h-6 rounded-md border border-violet-500 bg-violet-600 px-1.5 text-[11px] text-white hover:bg-violet-700 disabled:opacity-50">{t("ส่งของระบบ", "Send system")}</button>
                          )}
                          {it.state === "diff" && canEdit && PICK_KEYS.includes(it.key) && it.key !== "options" && (
                            <button type="button" disabled={!!busyKey || loading} onClick={() => request(planFor(it.key, "shop"))} title={t("ใช้ค่าบนร้านทุกแถว/ช่องที่ต่าง (บันทึกลงระบบถามยืนยันก่อน)", "Use the shop's value for every differing row")}
                              className="h-6 rounded-md border border-emerald-400 bg-white px-1.5 text-[11px] text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">{t("ใช้ของร้าน", "Use shop")}</button>
                          )}
                          {!canEdit ? null : it.ignored ? (
                            <button type="button" disabled={!!busyKey} onClick={() => void setIgnore(it.key, false)} className="h-6 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-50">{busyKey === `ig-${it.key}` ? "กำลังบันทึก…" : "เลิกข้าม"}</button>
                          ) : it.state !== "diff" ? null : (
                            <button type="button" disabled={!!busyKey} onClick={() => void setIgnore(it.key, true)} title="ถือว่าเรื่องนี้ตรงแล้ว — ระบบจำไว้ ถ้าบนร้านหรือในระบบเปลี่ยนอีกจะเตือนใหม่ (ไม่ส่ง ไม่แก้อะไร)"
                              className="h-6 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-50">{busyKey === `ig-${it.key}` ? "กำลังบันทึก…" : "ข้าม (ถือว่าตรง)"}</button>
                          )}
                          {canEdit && it.state === "diff" && ADOPT_IN_DIALOG.includes(it.key) && (it.key !== "attrs" || check.platform_code === "shopee") && (
                            <button type="button" disabled={!!busyKey} onClick={() => void adoptKey(it.key)} title="บันทึกค่าบนร้านเป็นค่าของระบบ — ลงร่างของร้านนี้เท่านั้น (ร้านอื่น/สินค้าหลักไม่เปลี่ยน) · ย้อนกลับได้"
                              className="h-6 rounded-md border border-violet-300 bg-white px-1.5 text-[11px] text-violet-800 hover:bg-violet-50 disabled:opacity-50">{busyKey === `ad-${it.key}` ? "กำลังบันทึก…" : "ใช้ของร้าน"}</button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2 align-top text-slate-600 break-words">{it.before}</td>
                    <td className="px-2 py-2 align-top break-words">
                      {it.after}
                      {it.note && <div className={`mt-1 text-[11px] ${it.note.startsWith("ตรวจก่อนส่ง") ? "inline-flex items-start gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-amber-800" : "text-slate-500"}`}>{it.note.startsWith("ตรวจก่อนส่ง") && <Icon name="warning" />}{it.note}</div>}
                      {it.cannot && it.state !== "same" && <div className="mt-1 inline-flex items-start gap-1 text-[11px] text-amber-700"><Icon name="warning" />{it.cannot}{it.key === "price" && priceOpen ? t(" — แถวอื่นเลือก/พิมพ์ราคาส่งได้ตามปกติ (แถวนี้แก้ราคาให้ผ่านก่อน)", " — other rows can still be sent") : ""}</div>}
                      {it.rows && it.rows.length > 0 && !(it.key === "options" && it.state === "diff") && (
                        <div className="mt-1">
                          <button type="button" className="text-[11px] text-violet-700 hover:underline" onClick={() => setOpenRows((s) => { const n = new Set(s); if (n.has(it.key)) n.delete(it.key); else n.add(it.key); return n; })}>
                            {openRows.has(it.key) ? "ซ่อนรายตัวเลือก" : `ดูรายตัวเลือก (${it.rows.length})`}
                          </button>
                          {openRows.has(it.key) && (
                            <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                              {it.rows.map((r) => <li key={r.label}><span className="font-mono">{r.label}</span>: {r.before} → <b className="font-medium text-slate-800">{r.after}</b></li>)}
                            </ul>
                          )}
                        </div>
                      )}
                      {/* รูป/รายละเอียดที่ตรงอยู่แล้ว = ซ่อนรายละเอียดไว้ กดดูได้ */}
                      {it.state !== "diff" && (((it.key === "images" || it.key === "desc_images") && (it.media?.before.length || it.media?.after.length)) || (it.key === "description" && it.text) || (it.key === "options" && it.table?.length)) ? (
                        <button type="button" className="mt-1 block text-[11px] text-violet-700 hover:underline" onClick={() => setOpenRows((s) => { const n = new Set(s); if (n.has(it.key)) n.delete(it.key); else n.add(it.key); return n; })}>
                          {openRows.has(it.key) ? "ซ่อน" : it.key === "description" ? "ดูรายละเอียดเต็ม" : it.key === "options" ? "ดูตารางตัวเลือก" : "ดูรูป"}
                        </button>
                      ) : null}
                    </td>
                  </tr>

                  {(it.state === "diff" || openRows.has(it.key) || !!slotLooks?.[it.key as SlotKey]?.includes("diff")) && (it.key === "images" || it.key === "desc_images") && it.media && (it.media.before.length > 0 || it.media.after.length > 0) && (
                    <tr><td /><td colSpan={3} className="px-2 pb-3">
                      <ImagesCompare before={it.media.before} after={it.media.after} shopName={shopName}
                        pick={slotPick[it.key as SlotKey]} onPick={(idx, v) => pickSlot(it.key as SlotKey, idx, v)} looks={slotLooks?.[it.key as SlotKey] ?? null} lookBusy={lookBusy}
                        slotable={slotable[it.key as SlotKey]} canSys={it.sendable && canPublish && !sending} canShop={canEdit && !sending}
                        onRun={() => request(planFor(it.key, null))} onRunOne={(i, side) => request(planOne(it.key as SlotKey, i, side))} />
                      {canEdit && <label className={`mt-1.5 flex items-start gap-1.5 text-[11px] ${canProd ? "text-slate-700" : "text-slate-400"}`}>
                        <input type="checkbox" checked={imgCentralOn} disabled={sending || !canProd} onChange={(e) => setImgCentral(e.target.checked)} className="mt-0.5" />
                        <span>{t("รูปที่เลือก “ใช้ของร้าน” ใช้กับทุกร้าน (แทนรูปเดิมทุกที่ของสินค้านี้ ร้านอื่นจะขึ้นว่าไม่ตรงให้ส่งต่อ)", "Use shop-picked images for every shop (replaces the old image everywhere for this product)")}{!canProd ? t(" · ต้องมีสิทธิ์แก้สินค้า", " · needs product edit permission") : t(" · ไม่ติ๊ก = ใช้เฉพาะร้านนี้", " · unticked = this shop only")}</span>
                      </label>}
                    </td></tr>
                  )}
                  {/* ตารางตัวเลือก รูป · สี · ราคา 2 ฝั่ง (เจ้าของ 2026-11-21 ข้อ 3) — โชว์เมื่อชื่อ/รูป/ราคาตัวเลือกไม่ตรง หรือกดดู */}
                  {it.key === "options" && it.table && it.table.length > 0 && (
                    <tr><td /><td colSpan={3} className="px-2 pb-3">
                      <VariantTable rows={it.table} shopName={shopName} pick={rowPick} onPick={pickRow} looks={looks} lookBusy={lookBusy} disabled={sending}
                        canSys={{ price: priceOpen, options: !!items.find((x) => x.key === "options")?.sendable && canPublish, variant_images: !!items.find((x) => x.key === "variant_images")?.sendable && canPublish }}
                        canShop={{ price: canEdit, variant_images: canEdit, options: canEdit && (OPT_DRAFT_SHOPS.includes(check.platform_code) || (canProd && optCentralOn)) }}
                        onUnkeep={canEdit ? (k, c) => void unkeep(k, c) : undefined} busyKey={busyKey}
                        onRun={(a) => request(planFor(a, null))} onRunOne={(a, code, side) => request(planOne(a, code, side))} priceEdit={priceEdit} canPriceEdit={!!priceItem && canPublish && !priceItem.ignored}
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
                            <span>{t("ราคาที่เลือก “ใช้ของร้าน” บันทึกเป็นราคาของร้านนี้ในระบบด้วย (ครั้งหน้าลงสินค้า/เทียบจะใช้ราคานี้ · ถามยืนยันก่อน · ย้อนได้)", "Save shop-picked prices as this shop's system price (asks first · undoable)")}{!priceToSys ? t(" · ไม่ติ๊ก = จำไว้เฉย ๆ ว่าตั้งใจใช้ราคาร้าน", " · unticked = just remember") : ""}</span>
                          </label>
                        ) : null} />
                    </td></tr>
                  )}
                  {(it.state === "diff" || openRows.has(it.key)) && it.key === "description" && it.text && (
                    <tr><td /><td colSpan={3} className="px-2 pb-3"><DescCompare before={it.text.before} after={it.text.after} /></td></tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[11px] text-slate-500 space-y-0.5">
            <div>ไม่แตะสต๊อก (BigSeller ดูแล) · ส่งแล้วระบบดึงกลับมาเทียบให้ และลงประวัติว่าใครส่ง ก่อน → หลัง · ถ้ามีคนแก้บนร้านระหว่างนี้ ระบบจะไม่ส่งทับ</div>
          </div>
          {steps && (
            <ul className="rounded-lg border border-slate-200 p-2 space-y-1 text-xs">
              {steps.map((s, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <Icon name={s.state === "ok" ? "done" : s.state === "fail" ? "warning" : s.state === "run" ? "refresh" : "info"} />
                  <span className={s.state === "fail" ? "text-rose-700" : s.state === "ok" ? "text-emerald-700" : "text-slate-600"}>
                    ส่ง{s.label} — {s.state === "ok" ? "สำเร็จ" : s.state === "fail" ? `ไม่สำเร็จ: ${s.error}` : s.state === "run" ? "กำลังส่ง…" : "รอ"}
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

// ───────── รูป: 2 แถวเรียงตามลำดับ (บนร้าน / หลังส่ง) + กดดูรูปใหญ่ ─────────
// เจ้าของขอ 2026-11-21 "อยากให้โชว์รูปด้วย" (ข้อ 1) · ตัวดูรูปเต็มจอ = ImageLightbox (ของกลาง)
// รอบ 2 (2026-12-15): เทียบหน้าตาทีละช่อง (ช่อง 1 กับ 1 …) → กรอบส้ม + "ต่าง" · กดรูป = เลือกฝั่งของช่องนั้น (กดซ้ำ = ยกเลิก) · แว่นขยาย = ดูรูปใหญ่
function ImagesCompare({ before, after, shopName, pick, onPick, looks, lookBusy, slotable, canSys, canShop, onRun, onRunOne }: {
  /** ปุ่มใต้รูปที่ต่าง: ส่งรูปนี้ / ใช้รูปนี้ (เฉพาะร้านที่ส่งทีละช่องได้) */ onRunOne?: (idx: number, side: "shop" | "sys") => void;
  /** รอบ 3 ข้อ 5: ทำตามที่เลือกในแถบนี้ */ onRun?: () => void;
  before: string[]; after: string[]; shopName: string;
  pick?: Record<number, "shop" | "sys">; onPick?: (idx: number[], v: "shop" | "sys" | null) => void;
  looks?: Look[] | null; lookBusy?: boolean;
  /** false = ร้านนี้ส่งได้ทั้งชุดเท่านั้น (เลือกช่องไหน = ทุกช่อง) */ slotable?: boolean;
  canSys?: boolean; canShop?: boolean;
}) {
  const t = useT();
  const [idx, setIdx] = useState(-1);
  const all: LightboxImage[] = useMemo(() => [
    ...before.map((url, i) => ({ url, group: "shop", label: `บน ${shopName} ตอนนี้ · รูป ${i + 1}/${before.length}${i === 0 ? " (ปก)" : ""}` })),
    ...after.map((url, i) => ({ url, group: "sys", label: `หลังส่ง (ตามระบบ) · รูป ${i + 1}/${after.length}${i === 0 ? " (ปก)" : ""}` })),
  ], [before, after, shopName]);
  const n = Math.max(before.length, after.length);
  const slots = Array.from({ length: n }, (_, i) => i);
  const lookOf = (i: number): Look | null => (looks ? looks[i] ?? null : null);
  const diffAt = (i: number) => !before[i] || !after[i] || lookOf(i) === "diff";
  const diffs = looks ? slots.filter(diffAt) : [];
  const picking = !!onPick;
  const click = (i: number, v: "shop" | "sys") => {
    if (!onPick) return;
    if (slotable === false) { const allSame = slots.every((x) => pick?.[x] === v); onPick(slots, allSame ? null : v); return; }
    onPick([i], v);
  };
  const cell = (urls: string[], i: number, side: "shop" | "sys", offset: number) => {
    const u = urls[i];
    const on = pick?.[i] === side;
    const can = picking && (side === "sys" ? !!canSys && (!!u || !!before[i]) : !!canShop && !!u);
    const warn = looks != null && diffAt(i);
    return (
      <div key={`${side}-${i}`} className="w-16 shrink-0 text-center">
        <div className={`relative h-16 w-16 overflow-hidden rounded-md bg-slate-50 ${on ? (side === "sys" ? "ring-2 ring-violet-500" : "ring-2 ring-emerald-500") : warn ? "ring-2 ring-orange-400" : "border border-slate-200"}`}>
          {u ? (
            <button type="button" disabled={!can} onClick={() => (can ? click(i, side) : setIdx(offset + i))} title={can ? t("กดเพื่อเลือกอันนี้ (กดซ้ำ = ยกเลิก)", "Click to pick (again = clear)") : t("กดเพื่อดูรูปใหญ่", "Click to enlarge")}
              className={`block h-full w-full ${can ? "cursor-pointer" : "cursor-zoom-in"} disabled:cursor-zoom-in`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ) : (
            <button type="button" disabled={!can} onClick={() => click(i, side)} className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
              {side === "sys" ? t("ไม่มี (เอาออก)", "None (remove)") : t("ไม่มีรูป", "No image")}
            </button>
          )}
          <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-white/85 px-1 text-[10px] text-slate-700">{i + 1}{i === 0 ? t(" ปก", " cover") : ""}</span>
          {u && <button type="button" onClick={() => setIdx(offset + i)} title={t("ดูรูปใหญ่", "Enlarge")} className="absolute bottom-0.5 right-0.5 rounded bg-white/85 px-0.5 text-[10px] text-slate-600 hover:bg-white"><Icon name="search" /></button>}
        </div>
        {onRunOne && warn && slotable !== false && (side === "sys" ? !!canSys : !!canShop && !!u) && (
          <button type="button" onClick={() => onRunOne(i, side)} className={`mt-0.5 h-5 w-16 rounded border text-[10px] ${side === "sys" ? "border-violet-500 bg-violet-600 text-white hover:bg-violet-700" : "border-emerald-400 bg-white text-emerald-800 hover:bg-emerald-50"}`}>
            {side === "sys" ? (u ? t("ส่งรูปนี้", "Send this") : t("เอาออก", "Remove")) : t("ใช้รูปนี้", "Use this")}
          </button>
        )}
        <div className="mt-0.5 min-h-[14px] text-[10px] leading-tight">
          {on ? <span className={side === "sys" ? "text-violet-700" : "text-emerald-700"}>{side === "sys" ? t("ส่งขึ้นร้าน", "Send") : t("ใช้อันนี้", "Use this")}</span>
            : warn && side === "shop" ? <span className="text-orange-700">{t("ต่าง", "Differs")}</span>
            : looks && lookOf(i) === "unknown" && side === "shop" && before[i] && after[i] ? <span className="text-slate-400">{t("เทียบไม่ได้", "Unknown")}</span> : null}
        </div>
      </div>
    );
  };
  const lane = (urls: string[], side: "shop" | "sys", offset: number, label: string, tone: string) => (
    <div>
      <div className={`mb-1 text-[11px] ${tone}`}>{label} ({urls.length})</div>
      {n ? <div className="flex gap-1.5 overflow-x-auto pb-1">{slots.map((i) => cell(urls, i, side, offset))}</div> : <div className="text-[11px] text-slate-400">{t("ไม่มีรูป", "No images")}</div>}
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
          {nPick > 0 && <button type="button" className="h-7 px-1 text-slate-500 hover:underline" onClick={() => onPick!(slots, null)}>{t("ล้างที่เลือก", "Clear")}</button>}
          {onRun && nPick > 0 && <button type="button" className="h-7 rounded-md bg-violet-600 px-2 text-white hover:bg-violet-700" onClick={onRun}>{t(`ทำตามที่เลือก (${nPick})`, `Do selected (${nPick})`)}</button>}
        </div>
      )}
      {lane(before, "shop", 0, t(`บน ${shopName} ตอนนี้`, `On ${shopName} now`), "text-emerald-800")}
      {lane(after, "sys", before.length, t("หลังส่ง (ตามระบบ)", "After send (system)"), "text-violet-800")}
      {picking && slotable === false && <p className="text-[11px] text-amber-700">{t(`${shopName} รับรูปส่วนนี้ได้ทั้งชุดเท่านั้น — เลือกช่องไหนก็ส่งทั้งชุด`, `${shopName} only takes this as a whole set`)}</p>}
      {picking && <div className="text-[11px] text-slate-500">{t("กดรูปฝั่งไหน = ใช้อันนั้น (กดซ้ำ = ยกเลิก · ไม่เลือก = คงเดิม) · ช่องที่เลือกฝั่งระบบ ส่งขึ้นร้านเฉพาะช่องนั้น · ฝั่งร้าน = ดึงเข้าระบบ · แว่นขยาย = ดูรูปใหญ่", "Click a side to use it (again = clear · no pick = unchanged) · system = send only that slot · shop = save into the system · magnifier = enlarge")}</div>}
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
function VariantTable({ rows, shopName, pick, onPick, looks, lookBusy, disabled, canSys, canShop, onUnkeep, busyKey, extra, onRun, onRunOne, priceEdit = {}, onPriceEdit, canPriceEdit }: {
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
  const imgDiff = (r: VariantTableRow) => r.imageMissing || lookOf(r) === "diff";
  const diffOf = (r: VariantTableRow, a: RowKeepKey) => (a === "price" ? r.priceDiff : a === "options" ? r.nameDiff : imgDiff(r));
  const keptOf = (r: VariantTableRow, a: RowKeepKey) => !!(a === "price" ? r.kept?.price : a === "options" ? r.kept?.name : r.kept?.image);
  const counts: Record<RowKeepKey, number> = { price: rows.filter((r) => r.shop && r.priceDiff).length, options: rows.filter((r) => r.shop && r.nameDiff).length, variant_images: rows.filter((r) => r.shop && imgDiff(r)).length };
  const first = (["price", "options", "variant_images"] as RowKeepKey[]).find((a) => counts[a] > 0) ?? "price";
  const [aspect, setAspect] = useState<RowKeepKey>(first);
  const [onlyDiff, setOnlyDiff] = useState(true);
  const LABEL: Record<RowKeepKey, string> = { price: t("ราคา", "Price"), options: t("ชื่อตัวเลือก", "Option name"), variant_images: t("รูปตัวเลือก", "Option image") };
  const shown = rows.filter((r) => !onlyDiff || (r.shop && (diffOf(r, aspect) || keptOf(r, aspect) || pick[aspect][r.code] || (aspect === "price" && priceEdit[r.code] != null))));
  const runN = Object.keys(pick[aspect]).length + (aspect === "price" ? Object.keys(priceEdit).length : 0);
  const pickable = shown.filter((r) => r.shop).map((r) => r.code);
  /** ปุ่มทำแถวเดียว (PC = คอลัมน์ท้าย · มือถือ = บรรทัดใต้แถว) */
  const rowBtns = (r: VariantTableRow) => {
    if (!onRunOne || !r.shop || disabled) return null;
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
        <span className="text-slate-600">{t("เลือกทีละแถว:", "Pick per row:")}</span>
        <span className="inline-flex overflow-hidden rounded-md border border-slate-200 bg-white">
          {(["price", "options", "variant_images"] as RowKeepKey[]).map((a) => (
            <button key={a} type="button" onClick={() => setAspect(a)} className={`h-7 px-2 ${aspect === a ? "bg-violet-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
              {LABEL[a]}{counts[a] ? ` · ${t("ต่าง", "diff")} ${counts[a]}` : ""}{Object.keys(pick[a]).length ? ` ✓${Object.keys(pick[a]).length}` : ""}
            </button>
          ))}
        </span>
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
              const canS = !!r.shop && canShop[aspect] && !disabled, canY = !!r.shop && canSys[aspect] && !disabled;
              return (
                <Fragment key={r.code}>
                <tr className="align-middle">
                  <td className="px-1.5 py-1.5 font-mono text-[11px] text-slate-600">
                    {r.code}
                    {kept && <div className="mt-0.5 flex items-center gap-1 font-sans text-[10px] text-emerald-700">{t("ใช้ของร้าน (จำไว้)", "Keeping shop")}{onUnkeep && <button type="button" disabled={!!busyKey} onClick={() => onUnkeep(aspect, r.code)} className="text-slate-500 underline disabled:opacity-50">{busyKey === `uk-${aspect}-${r.code}` ? "…" : t("เลิกจำ", "undo")}</button>}</div>}
                  </td>
                  <td className="px-1.5 py-1">
                    {r.shop ? (
                      <button type="button" disabled={!canS} onClick={() => onPick(aspect, [r.code], "shop")} className={cellCls(p === "shop", "shop", canS)} aria-pressed={p === "shop"}>
                        {thumb(r.shop.image, iDiff)}
                        <div className="min-w-0">
                          <div className={r.nameDiff ? "rounded bg-rose-50 px-1 text-rose-800" : "text-slate-700"}>{r.shop.label || "—"}</div>
                          <div className={`flex flex-wrap items-center gap-1 ${r.priceDiff ? "text-rose-700" : "text-slate-500"}`}>
                            <span className={r.priceDiff ? "rounded bg-rose-50 px-1" : ""}>{priceCell(r.shop)}</span>
                            {lk === "diff" && <span className="rounded bg-orange-100 px-1 text-[10px] text-orange-800">{t("รูปต่าง", "Image differs")}</span>}
                            {r.imageMissing && <span className="rounded bg-orange-100 px-1 text-[10px] text-orange-800">{t("ไม่มีรูป", "No image")}</span>}
                            {lk === "unknown" && aspect === "variant_images" && <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">{t("เทียบไม่ได้", "Can't compare")}</span>}
                          </div>
                          {p === "shop" && <div className="text-[10px] font-medium text-emerald-700"><Icon name="done" /> {t("ใช้อันนี้", "Use this")}</div>}
                        </div>
                      </button>
                    ) : <span className="text-[11px] text-slate-400">{t("ไม่มีตัวเลือกนี้บนร้าน", "Not on the shop")}</span>}
                  </td>
                  <td className="px-1.5 py-1">
                    <button type="button" disabled={!canY} onClick={() => onPick(aspect, [r.code], "sys")} className={cellCls(p === "sys", "sys", canY)} aria-pressed={p === "sys"}>
                      {thumb(r.sys.image, false)}
                      <div className="min-w-0">
                        <div className={r.nameDiff ? "rounded bg-emerald-50 px-1 text-emerald-800" : "text-slate-700"}>{r.sys.label}</div>
                        <div className={r.priceDiff ? "rounded bg-emerald-50 px-1 text-emerald-800" : "text-slate-500"}>{priceCell(r.sys)}</div>
                        {p === "sys" && <div className="text-[10px] font-medium text-violet-700"><Icon name="done" /> {t("ส่งอันนี้ขึ้นร้าน", "Send this")}</div>}
                      </div>
                    </button>
                  </td>
                  {aspect === "price" && onPriceEdit && (
                    <td className="px-1.5 py-1">
                      <PriceTypeBox value={priceEdit[r.code] ?? null} disabled={disabled || !canPriceEdit || !r.shop} onChange={(v) => onPriceEdit(r.code, v)} />
                      {priceEdit[r.code] != null && <div className="text-[10px] font-medium text-violet-700">{t("ส่งราคานี้", "Send this price")}</div>}
                    </td>
                  )}
                  {onRunOne && <td className="hidden px-1.5 py-1 sm:table-cell">{rowBtns(r)}</td>}
                </tr>
                {onRunOne && rowBtns(r) && <tr className="sm:hidden"><td colSpan={4} className="px-1.5 pb-1.5">{rowBtns(r)}</td></tr>}
                </Fragment>
              );
            })}
            {!shown.length && <tr><td colSpan={5} className="px-2 py-3 text-center text-[11px] text-slate-500">{t(`${LABEL[aspect]}ตรงทุกแถว — เอาติ๊ก “โชว์เฉพาะแถวที่ไม่ตรง” ออกเพื่อดูทั้งหมด`, `${LABEL[aspect]} matches on every row — untick “Only rows that differ” to see all`)}</td></tr>}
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
