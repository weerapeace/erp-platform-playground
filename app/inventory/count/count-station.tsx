"use client";

/**
 * หน้านับสต๊อก — การ์ดบน + "กำลังนับ" + แถบบันทึก + ตาราง (รอบ 9 ธ.ค. · เจ้าของเลือก 2026-12-09 · สเปก B + E)
 *   การ์ดบน: สแกน+ค้นหา ช่องเดียว 70% (count-scan-box) · ช่องเก็บ 30% อ่านอย่างเดียว เลือกจาก 3D + ปุ่มกลมก่อน/ถัดไป วนรอบ (count-bin-card)
 *   สแกน = เพิ่มเข้า "กำลังนับ" แล้วเคอร์เซอร์ไปช่องนับของสินค้านั้น · สแกนซ้ำ = +1 · นับได้หลายรายการต่อช่อง แล้วบันทึกทีเดียว
 *   ใต้แต่ละรายการ: แถบข้อมูลสินค้า พับ/กางได้ (count-info-strip) · ต้องมี = กรอบแดง · ควรมี = กรอบเหลือง · ที่กรอกไม่หายตอนบันทึก
 *   ของเสีย / ตัวอย่าง: ช่องแยกข้างช่องนับ (นับจริง 100 = นับ 90 + เสีย 9 + ตัวอย่าง 1) · ปิดรอบ = ตัดออกจากสต๊อก (session ปิดรอบ)
 *   แถบบันทึก: ลอยตามจอเฉพาะตอนมีรายการรอบันทึก · อยู่ก่อนตาราง · Ctrl+S / Ctrl+Enter (ของกลาง SaveButton ctrlEnter)
 * ทางบันทึก (ของเดิม ไม่มีตารางใหม่):
 *   ผลนับ = POST /api/inventory/count put_line (client_key กันซ้ำ · damaged_qty / sample_qty)
 *   ข้อมูลสินค้า SKU เดิม = ร่างในรอบ (POST /api/inventory/count/edit save_draft) → ส่งขึ้น SKU หลักผ่านหน้ายืนยัน (อัปเดต SKU หลักที่ค้าง)
 *   สินค้าใหม่ = save_new_item (ฟอร์มสินค้าใหม่ของ session 2)
 *   รายการที่ยังไม่บันทึก จำไว้ในเครื่องต่อรอบนับ (รีเฟรชหน้าแล้วไม่หาย)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { openTempLabelPrint } from "@/components/barcode-print/open";
import { guessSlots, type PhotoSlot } from "@/lib/product-photo-read";
import { Icon } from "@/components/icon";
import { useScanInBox } from "@/components/scan-input/use-scan-in-box";
import { playTone } from "@/components/sound-slot/player";
import { apiFetch } from "@/lib/api";
import { isOverThreshold, mergeCountQty } from "@/lib/stock-count-round";
import type { SkuPickerValue } from "@/components/pickers";
import type { CountLine, CountNewItem, CountSession, CountSkuSummary } from "@/app/api/inventory/count/route";
import type { CountDraft, SkuMaster } from "@/lib/count-item-edit";
import { fillGaps, type FillPresence } from "@/lib/stock-count-fill-rules";
import { newItemSeed, normCode, EMPTY_DRAFT, cloneForNewColor, dataToDraft, draftToData, invalidNumbers, type NpDraft } from "@/lib/count-new-product";
import { loadSticky, saveSticky } from "./np-sticky";
import { binLabel, itemSummary, lineAt, newClientKey, normBin, numOrNull } from "./count-helpers";
import { getMasters, postEdit, useRoundThresholds } from "./count-edit-api";
import { CountSavedPanel } from "./count-saved-panel";
import { CountScanBox } from "./count-scan-box";
import { CountBinCard } from "./count-bin-card";
import { trialLog } from "./trial-log";
import { findBinByCode, holderBinCode, holderOf, parseBinScan, type WhHolder } from "@/lib/warehouse-layout";
import { findNextUncountedBin, layoutTreeOf, loadWarehouseLayout } from "@/components/warehouse-bin-picker/shared";
import { InfoHeader, skuPresence, stripDirty, stripDraft, stripFamChange, stripFrom, uploadCountPhotos, useFillRules, type StripValue } from "./count-info-strip";

// ป๊อปอัปข้อมูลสินค้า (session 2 · ฟอร์มเดียวทั้งเพิ่มใหม่/แก้ไข) — โหลดตอนกดเปิดเท่านั้น
// ช่องกรอกแถบข้อมูลสินค้า (ตัวเลือกร้าน/หน่วย/รูป) — โหลดตอนกางแถบ
const SkuStripFields = dynamic(() => import("./count-info-fields").then((m) => m.SkuStripFields), { ssr: false, loading: () => <div className="px-3 py-2 text-sm text-slate-400">กำลังโหลด…</div> });
const ProductFormModal = dynamic(() => import("./new-product-form"), { ssr: false });

const fmt = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const img = (key: string, w = 120) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
const post = async (body: Record<string, unknown>) => {
  const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `เซิร์ฟเวอร์ตอบผิดรูปแบบ (${res.status})` }));
  if (!res.ok || j.error) throw Object.assign(new Error(j.error || `ส่งไม่สำเร็จ (${res.status})`), { conflict: j.conflict as CountConflictInfo | undefined });
  return j;
};
/** 409 จาก put_line: มีคนอื่นบันทึกยอดช่องนี้ไปแล้วระหว่างที่เรานับ */
type CountConflictInfo = { qty: number; by: string | null; at: string | null };
type CountConflict = CountConflictInfo & { key: string; code: string; mine: number; seen: number | null };

/** ติ๊ด + สั่น (เจอ = สั้นเสียงสูง · ไม่เจอ = ยาวเสียงต่ำ) */
function feedback(ok: boolean) {
  try { if (ok) playTone(1, 1250, 0, 0.09); else { playTone(1, 320, 0, 0.18, "square", 0.18); playTone(1, 260, 0.2, 0.22, "square", 0.18); } } catch { /* ไม่มีเสียงก็ไม่เป็นไร */ }
  try { navigator.vibrate?.(ok ? 50 : [120, 60, 120]); } catch { /* */ }
}

/** รายการที่กำลังนับ (ยังไม่บันทึก) */
type Pending = {
  key: string; kind: "sku" | "new";
  skuId?: string; code: string; name: string; image: string | null; barcode?: string | null;
  item?: CountNewItem | null; scannedCode?: string;
  qty: string; damaged: string; sample: string; extraOpen: boolean; open: boolean;
  strip?: StripValue;
  np?: NpDraft; npOrig?: NpDraft; npName?: string; npImages?: { key: string; primary?: boolean; slot?: PhotoSlot }[]; npUploading?: number;
  countKey?: string; newKey?: string; savedSig?: string; error?: string;
};
const keyOf = (p: Pending) => (p.kind === "sku" ? { product_id: p.skuId } : p.item ? { new_item_id: p.item.id } : null);
const num = (s: string) => numOrNull(s);
const validQty = (s: string, allowEmpty = false) => { if (s.trim() === "") return allowEmpty; const n = num(s); return n != null && isFinite(n) && n >= 0; };
/** ช่อง "นับ" = นับได้ทั้งหมด (เจ้าของเลือก 2026-12-18) · ของดี = นับ − เสีย − ตัวอย่าง (ของดีคือค่าที่เก็บเป็น counted_qty) */
const extrasOf = (p: Pick<Pending, "damaged" | "sample">) => (num(p.damaged) ?? 0) + (num(p.sample) ?? 0);
const goodOf = (p: Pick<Pending, "qty" | "damaged" | "sample">) => Math.round(((num(p.qty) ?? 0) - extrasOf(p)) * 1000) / 1000;
type LineQty = { counted_qty: number | null; damaged_qty?: number | null; sample_qty?: number | null };
const exStr = (v: number | null | undefined) => (Number(v ?? 0) > 0 ? String(Number(v)) : "");
/** ยอดนับทั้งหมดของบรรทัดที่บันทึกแล้ว (ของดี + เสีย + ตัวอย่าง) */
const lineTotal = (l: LineQty) => (l.counted_qty == null ? null : Number(l.counted_qty) + Number(l.damaged_qty ?? 0) + Number(l.sample_qty ?? 0));
const lineExtra = (l: LineQty) => ({ damaged: exStr(l.damaged_qty), sample: exStr(l.sample_qty) });
let pSeq = 0;

export function CountStation({ session, lines, newItems, skus, reload, initialLoc, myHolders, backHref }: {
  session: CountSession; lines: CountLine[]; newItems: CountNewItem[]; skus: CountSkuSummary[];
  reload: () => Promise<void>; initialLoc?: string | null;
  /** ส่วนนับของฉัน (ที่เก็บจากผังคลัง) → ปุ่มก่อน/ถัดไป + ช่องถัดไปที่ยังไม่นับ เดินเฉพาะส่วนนี้ · ไม่ส่ง = ทุกช่องของคลัง */
  myHolders?: string[];
  /** มาจากผังคลัง 3D → การ์ดช่องมีปุ่ม "ช่องนี้เสร็จ → ช่องถัดไป" ของชั้นนั้น */
  backHref?: string | null;
}) {
  const toast = useToast();
  const t = useT();
  const locked = session.status !== "counting";
  const binStoreKey = `stock_count_bin_${session.id}`;
  const pendStoreKey = `stock_count_pending_${session.id}`;
  const [rules] = useFillRules();
  const th = useRoundThresholds(session.id);

  // ── ช่องเก็บ (อ่านอย่างเดียว · เลือกจาก 3D · จำต่อรอบนับในเครื่อง) ──
  const [bin, setBin] = useState<string>(() => {
    if (initialLoc !== undefined) return initialLoc ?? "";
    try { return localStorage.getItem(binStoreKey) ?? ""; } catch { return ""; }
  });
  const [offMap, setOffMap] = useState<boolean>(() => initialLoc === null);
  const loc = offMap ? null : normBin(bin);
  const binReady = offMap || !!loc;
  useEffect(() => { try { if (!offMap) localStorage.setItem(binStoreKey, bin); } catch { /* */ } }, [bin, offMap, binStoreKey]);
  useEffect(() => { if (binReady) trialLog(session.id, session.is_trial, "bin", { loc }); }, [loc, binReady, session.id, session.is_trial]);   // โหมดทดลอง: เวลาต่อช่อง
  const skuImageOf = useMemo(() => {
    const m = new Map(skus.filter((x) => x.cover_image_r2_key).map((x) => [x.code.toUpperCase(), img(x.cover_image_r2_key!)]));
    return (code: string) => m.get(code.toUpperCase()) ?? null;
  }, [skus]);

  // ── รายการที่กำลังนับ (จำในเครื่อง · ผูกกับช่อง) ──
  const [pending, setPending] = useState<Pending[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(pendStoreKey) ?? "null") as { loc: string | null; items: Pending[] } | null;
      const cur = initialLoc !== undefined ? initialLoc ?? null : normBin(localStorage.getItem(binStoreKey) ?? "");
      if (raw && Array.isArray(raw.items) && (raw.loc ?? null) === (cur ?? null)) {
        return raw.items.map((p) => ({ ...p, npUploading: 0, strip: p.strip ? { ...p.strip, uploading: 0 } : undefined }));
      }
    } catch { /* */ }
    return [];
  });
  useEffect(() => {
    try { if (pending.length) localStorage.setItem(pendStoreKey, JSON.stringify({ loc, items: pending })); else localStorage.removeItem(pendStoreKey); } catch { /* */ }
  }, [pending, loc, pendStoreKey]);
  const upd = useCallback((key: string, fn: (p: Pending) => Pending) => setPending((ps) => ps.map((p) => (p.key === key ? fn(p) : p))), []);

  // ข้อมูล SKU หลัก + ร่างในรอบ (แถบข้อมูลสินค้า)
  const [masters, setMasters] = useState<Map<string, SkuMaster>>(new Map());
  const [drafts, setDrafts] = useState<Map<string, CountDraft>>(new Map());
  const askedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const need = [...new Set(pending.filter((p) => p.kind === "sku" && p.skuId && !masters.has(p.skuId) && !askedRef.current.has(p.skuId)).map((p) => p.skuId as string))];
    if (!need.length) return;
    need.forEach((id) => askedRef.current.add(id));
    getMasters(session.id, need).then(({ masters: ms, drafts: ds }) => {
      setMasters((m) => { const n = new Map(m); ms.forEach((x) => n.set(x.id, x)); return n; });
      setDrafts((d) => { const n = new Map(d); ds.forEach((x) => n.set(x.product_id, x)); return n; });
      setPending((ps) => ps.map((p) => {
        if (p.kind !== "sku" || p.strip || !p.skuId) return p;
        const m = ms.find((x) => x.id === p.skuId);
        return m ? { ...p, strip: stripFrom(m, ds.find((x) => x.product_id === p.skuId)) } : p;
      }));
    }).catch(() => { need.forEach((id) => askedRef.current.delete(id)); });
  }, [pending, masters, session.id]);

  // ── โฟกัสช่องนับของรายการ (สแกนแล้วเคอร์เซอร์ไปช่องนับทันที) ──
  const qtyRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  // นับทีละรายการ (เจ้าของเลือก 2026-12-18 แบบ ก): โชว์เฉพาะตัวที่กำลังนับ · ตัวอื่นเป็นชิปรหัสให้สลับ
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const focusQty = (key: string) => { setActiveKey(key); requestAnimationFrame(() => requestAnimationFrame(() => { const el = qtyRefs.current.get(key); if (el) { el.focus({ preventScroll: false }); el.select(); } })); };
  const [recent, setRecent] = useState<{ code: string; label: string }[]>([]);
  const remember = (code: string, label: string) => setRecent((r) => [{ code, label }, ...r.filter((x) => x.code !== code)].slice(0, 5));

  const baseQty = (k: { product_id?: string; new_item_id?: string }) => lineAt(lines, k, loc)?.counted_qty ?? null;

  const addSku = (s: { id: string; code: string; name: string; image: string | null; barcode?: string | null }, opts: { plusOne?: boolean; qtyFrom?: number | null; blankQty?: boolean; extra?: { damaged: string; sample: string } } = {}) => {
    const hit = pending.find((p) => p.kind === "sku" && p.skuId === s.id);
    if (hit) {
      if (opts.plusOne) upd(hit.key, (p) => ({ ...p, qty: String(Number(num(p.qty) ?? 0) + 1), countKey: undefined }));
      focusQty(hit.key); remember(s.code, s.name); return;
    }
    // ช่องนี้เคยบันทึกไว้ → ตั้งต้นจากยอดนับทั้งหมด + เสีย/ตัวอย่างเดิม (ช่อง "นับ" = นับได้ทั้งหมด)
    const prev = opts.qtyFrom !== undefined ? undefined : lineAt(lines, { product_id: s.id }, loc);
    const base = opts.qtyFrom !== undefined ? opts.qtyFrom : prev ? lineTotal(prev) : null;
    if (!opts.extra && prev) opts = { ...opts, extra: lineExtra(prev) };
    const qty = opts.blankQty ? "" : opts.plusOne ? String(Number(base ?? 0) + 1) : base == null ? "" : String(base);
    const key = `p${++pSeq}-${Date.now()}`;
    const m = masters.get(s.id);
    setPending((ps) => [...ps, { key, kind: "sku", skuId: s.id, code: s.code, name: s.name, image: s.image, barcode: s.barcode, qty, damaged: opts.extra?.damaged ?? "", sample: opts.extra?.sample ?? "", extraOpen: !!(opts.extra?.damaged || opts.extra?.sample), open: false, strip: m ? stripFrom(m, drafts.get(s.id)) : undefined }]);
    focusQty(key); remember(s.code, s.name);
  };
  const addNew = (item: CountNewItem | null, opts: { scannedCode?: string; draft?: NpDraft; plusOne?: boolean; qtyFrom?: number | null; blankQty?: boolean; extra?: { damaged: string; sample: string } } = {}) => {
    if (item) {
      const hit = pending.find((p) => p.kind === "new" && p.item?.id === item.id);
      if (hit) { if (opts.plusOne) upd(hit.key, (p) => ({ ...p, qty: String(Number(num(p.qty) ?? 0) + 1), countKey: undefined })); focusQty(hit.key); return; }
    }
    const d = (item?.data ?? {}) as Record<string, unknown>;
    const seed = newItemSeed(item ? "" : opts.scannedCode);
    const np: NpDraft = item ? dataToDraft(d) : { ...(opts.draft ?? { ...EMPTY_DRAFT, ...loadSticky() }), ...(seed.code ? { sku_code: seed.code } : {}) };
    const prev = item && opts.qtyFrom === undefined ? lineAt(lines, { new_item_id: item.id }, loc) : undefined;
    const base = item ? (opts.qtyFrom !== undefined ? opts.qtyFrom : prev ? lineTotal(prev) : null) : null;
    if (!opts.extra && prev) opts = { ...opts, extra: lineExtra(prev) };
    const qty = opts.blankQty ? "" : opts.plusOne ? String(Number(base ?? 0) + 1) : base == null ? "" : String(base);
    const key = `p${++pSeq}-${Date.now()}`;
    setPending((ps) => [...ps, {
      key, kind: "new", item, scannedCode: (item ? opts.scannedCode : seed.code || undefined) ?? (d.scanned_code ? String(d.scanned_code) : undefined),
      code: item?.temp_code ?? "สินค้าใหม่", name: item?.name ?? "", image: item?.images?.[0]?.key ? img(item.images[0].key) : null,
      qty, damaged: opts.extra?.damaged ?? "", sample: opts.extra?.sample ?? "", extraOpen: !!(opts.extra?.damaged || opts.extra?.sample), open: true,
      np, npOrig: item ? np : EMPTY_DRAFT, npName: item?.name ?? seed.name, npImages: item?.images ?? [], npUploading: 0,
    }]);
    // เจอของไม่มีในระบบ = ใส่ชื่อชั่วคราว + จำนวน แล้วนับต่อ (ไม่เปิดฟอร์มใหญ่ · กรอกละเอียด/รูป ทีหลังได้)
    if (item) focusQty(key);
  };

  // สินค้าใหม่ที่ตั้งรหัสนี้ไว้แล้ว: กำลังนับอยู่ · บันทึกในรอบแล้ว
  const pendingNewOf = (raw: string) => { const c = newItemSeed(raw).code; return c ? pending.find((p) => p.kind === "new" && normCode(p.np?.sku_code) === c) : undefined; };
  const newItemOf = (raw: string) => { const c = newItemSeed(raw).code; return c ? newItems.find((n) => n.status === "pending" && normCode(((n.data ?? {}) as { sku_code?: string | null }).sku_code) === c) : undefined; };

  // ── สแกน: เจอ = เข้ากำลังนับ (+1) · ไม่เจอ = แจ้ง + ปุ่มเพิ่มเป็นสินค้าใหม่ ──
  const [notFound, setNotFound] = useState<string | null>(null);
  // สแกนป้ายช่อง/ป้ายชั้นวาง (QR ที่ระบบพิมพ์) หรือพิมพ์รหัสช่อง → เปลี่ยนช่องให้เอง แล้วสแกนสินค้าต่อ · true = เป็นเรื่องช่อง (จัดการแล้ว)
  const scanBin = async (code: string): Promise<boolean> => {
    const p = parseBinScan(code);
    if (!p) return false;
    let data: Awaited<ReturnType<typeof loadWarehouseLayout>>;
    try { data = await loadWarehouseLayout(); }
    catch { if (p.kind === "maybe_bin") return false; feedback(false); toast.error(t("โหลดผังคลังไม่ได้ — สแกนป้ายช่องอีกครั้ง", "Couldn't load the warehouse layout — scan the bin label again")); return true; }
    const tree = layoutTreeOf(data);
    let holder: WhHolder | null = null; let target: string | null = null;
    if (p.kind === "holder") {
      const h = holderOf(tree, p.id);
      if (h) {
        holder = h;
        // ป้ายชั้นวาง = ไปช่องแรกที่ยังไม่นับของชั้นวางนั้น (นับครบแล้ว = ช่องแรก)
        const r = await findNextUncountedBin({ warehouseId: session.warehouse_id, lines, current: null, holders: [h.id] }).catch(() => null);
        const fl = tree.floors.find((x) => x.id === h.floor_id); const bd = fl ? tree.buildings.find((x) => x.id === fl.building_id) : null;
        target = r?.code ?? (fl && bd ? holderBinCode(`${bd.code}-${fl.name}-`, h, 1, 1).toUpperCase() : null);
      }
    } else {
      // QR ป้ายกล่อง (หรือพิมพ์รหัสกล่องตรง ๆ) = ไปช่องที่กล่องนั้นวางอยู่ (ข้อ 9)
      const bx = data.boxes.find((b) => b.code.toUpperCase() === p.code.toUpperCase());
      const ref = p.kind === "box" ? null : findBinByCode(tree, p.code);
      if (ref) { holder = ref.holder; target = ref.code.toUpperCase(); }
      else if (bx) {
        const h = bx.rack_id ? holderOf(tree, bx.rack_id) : null;
        const fl = h ? tree.floors.find((x) => x.id === h.floor_id) : null; const bd = fl ? tree.buildings.find((x) => x.id === fl.building_id) : null;
        if (!h || !fl || !bd || bx.level == null || bx.bin == null) {
          const st = bx.stack_id ? tree.items.find((x) => x.id === bx.stack_id) : null;
          feedback(false);
          toast.warning(st ? t(`กล่อง ${bx.code} อยู่ในกอง ${st.label || "?"} (ไม่ใช่ช่องชั้นวาง) — สแกนป้ายช่องที่จะนับแทน`, `Box ${bx.code} is in stack ${st.label || "?"} (not a rack bin) — scan the bin label instead`)
            : t(`กล่อง ${bx.code} ยังไม่ได้วางในช่องไหน — สแกนป้ายช่องแทน`, `Box ${bx.code} isn't in any bin yet — scan the bin label instead`));
          return true;
        }
        holder = h; target = holderBinCode(`${bd.code}-${fl.name}-`, h, bx.level, bx.bin).toUpperCase();
        toast.info(t(`กล่อง ${bx.code} อยู่ช่อง ${target}`, `Box ${bx.code} is in bin ${target}`));
      }
      else if (p.kind === "box") { feedback(false); toast.warning(t(`ไม่พบกล่อง ${p.code} บนผังคลัง (อาจถูกลบแล้ว)`, `Box ${p.code} isn't on the warehouse map (it may have been deleted)`)); return true; }
      else if (p.kind === "maybe_bin") return false;   // ไม่ใช่ช่องบนผัง = อาจเป็นรหัสสินค้า → ค้นสินค้าต่อ
    }
    if (!holder || !target) { feedback(false); toast.warning(t("ไม่พบช่อง/ชั้นวางนี้บนผังคลัง (อาจถูกลบหรือย้ายแล้ว) — ยังนับช่องเดิมอยู่", "This bin/rack isn't on the layout (deleted or moved?) — still on the current bin")); return true; }
    const zc = (id: string | null | undefined) => data.stockZones.find((z) => z.id === id)?.code ?? "—";
    const hc = holder.code;
    if (session.warehouse_id && holder.warehouse_id !== session.warehouse_id) {
      feedback(false);
      toast.warning(holder.warehouse_id
        ? t(`ช่อง ${target} อยู่โซน ${zc(holder.warehouse_id)} — ไม่อยู่ในรอบนับนี้ (โซน ${zc(session.warehouse_id)}) · ยังนับช่องเดิมอยู่`, `Bin ${target} is in zone ${zc(holder.warehouse_id)}, not in this count (zone ${zc(session.warehouse_id)}) — still on the current bin`)
        : t(`${hc} ยังไม่ได้ตั้งโซนสต๊อก — ไม่อยู่ในรอบนับนี้ · ตั้งโซนในผังคลัง 3D ก่อน`, `${hc} has no stock zone — not in this count. Set its zone in the 3D layout first`));
      return true;
    }
    feedback(true); setNotFound(null);
    const outOfPart = !!myHolders?.length && !myHolders.includes(holder.id);
    const at = target;
    requestBin(at, () => {
      toast.success(t(`ตอนนี้นับช่อง ${at} — สแกนสินค้าต่อได้เลย`, `Now counting bin ${at} — scan items next`));
      if (outOfPart) toast.warning(t(`${hc} ไม่อยู่ในส่วนนับของคุณ — นับได้ แต่บอกคนที่รับส่วนนั้นด้วย`, `${hc} isn't in your part — fine to count, but tell whoever has it`));
    });
    return true;
  };
  const onScan = async (raw: string) => {
    const code = raw.trim();
    if (!code || locked) return;
    if (await scanBin(code)) return;
    if (!binReady) { feedback(false); toast.warning(t("สแกนป้ายช่อง หรือเลือกช่องเก็บจากคลัง 3D ก่อน (หรือเมนู ⋮ \"ยังไม่มีบนผัง\")", "Scan a bin label or pick a bin from the 3D layout first (or menu ⋮ \"Not on the map\")")); return; }
    setNotFound(null);
    const up = code.toUpperCase();
    const mine = pending.find((p) => p.kind === "sku" && (p.code.toUpperCase() === up || (p.barcode ?? "").toUpperCase() === up));
    const tl = (k: "scan_ok" | "scan_miss") => trialLog(session.id, session.is_trial, k, { code, loc });   // โหมดทดลอง: สแกนติด/ไม่ติด
    if (mine) { tl("scan_ok"); feedback(true); upd(mine.key, (p) => ({ ...p, qty: String(Number(num(p.qty) ?? 0) + 1), countKey: undefined })); focusQty(mine.key); return; }
    const mineNew = pendingNewOf(code);   // สินค้าใหม่ที่ใช้รหัสนี้อยู่แล้ว = +1 ไม่ขึ้น "ไม่พบ" ซ้ำ
    if (mineNew) { tl("scan_ok"); feedback(true); upd(mineNew.key, (p) => ({ ...p, qty: String(Number(num(p.qty) ?? 0) + 1), countKey: undefined })); focusQty(mineNew.key); return; }
    const ni = newItems.find((n) => n.temp_code.toUpperCase() === up) ?? newItemOf(code);
    if (ni) { tl("scan_ok"); feedback(true); addNew(ni, { plusOne: true }); return; }
    try {
      // หารหัสตรงตัว (รหัส SKU หรือบาร์โค้ด · ไม่สนตัวพิมพ์)
      const res = await apiFetch("/api/pickers/skus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes: [code] }) });
      const j = await res.json();
      const rows = (j.data ?? []) as { id: string; code: string; name?: string | null; name_th?: string | null; barcode?: string | null; image_key?: string | null; cover_image_r2_key?: string | null }[];
      const hit = rows.find((r) => r.code?.toUpperCase() === up || (r.barcode ?? "").toUpperCase() === up);
      if (!hit) { tl("scan_miss"); feedback(false); setNotFound(code); return; }
      tl("scan_ok"); feedback(true);
      const k = hit.image_key ?? hit.cover_image_r2_key;
      addSku({ id: hit.id, code: hit.code, name: String(hit.name ?? hit.name_th ?? hit.code), image: k ? img(k) : skuImageOf(hit.code), barcode: hit.barcode }, { plusOne: true });
    } catch { feedback(false); toast.error("ค้นรหัสไม่สำเร็จ — ลองอีกครั้ง"); }
  };
  // ── เพิ่มสินค้าใหม่จากข้อความที่พิมพ์/สแกนค้างไว้: ใส่เป็นรหัส (หรือชื่อ) ให้เลย · รหัสมีอยู่แล้ว = ใช้ตัวเดิม ไม่สร้างซ้ำ ──
  const [typed, setTyped] = useState("");
  const [scanClear, setScanClear] = useState(0);
  const addingRef = useRef(false);
  const addTyped = async (raw: string) => {
    if (locked || addingRef.current) return;
    if (!binReady) { toast.warning(t("เลือกช่องเก็บจากคลัง 3D ก่อน", "Pick a bin from the 3D layout first")); return; }
    const text = raw.trim();
    const { code } = newItemSeed(text);
    const finish = () => { setNotFound(null); setTyped(""); setScanClear((n) => n + 1); };
    if (code) {
      const p = pendingNewOf(code), ni = newItemOf(code);
      if (p) { finish(); focusQty(p.key); toast.info(t(`${code} อยู่ในรายการที่กำลังนับแล้ว`, `${code} is already in the list`)); return; }
      if (ni) { finish(); addNew(ni); toast.info(t(`${code} เพิ่มเป็นสินค้าใหม่ไว้แล้ว — ใช้ตัวเดิม`, `${code} was already added as a new product — using it`)); return; }
      addingRef.current = true;
      try {
        const res = await apiFetch("/api/pickers/skus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes: [text, code] }) });
        const j = await res.json();
        if (!res.ok || j.error) throw new Error();
        const hit = ((j.data ?? []) as { id: string; code: string; name?: string | null; name_th?: string | null; barcode?: string | null; image_key?: string | null; cover_image_r2_key?: string | null }[])
          .find((r) => normCode(r.code) === code || normCode(r.barcode) === code);
        if (hit) {
          const k = hit.image_key ?? hit.cover_image_r2_key;
          finish(); addSku({ id: hit.id, code: hit.code, name: String(hit.name ?? hit.name_th ?? hit.code), image: k ? img(k) : skuImageOf(hit.code), barcode: hit.barcode });
          toast.info(t(`มีรหัส ${hit.code} ในระบบแล้ว — ใช้สินค้าเดิมให้`, `${hit.code} already exists — using that product`)); return;
        }
      } catch { toast.error(t("เช็กรหัสซ้ำไม่สำเร็จ ลองอีกครั้ง", "Couldn't check for a duplicate code. Try again.")); return; }
      finally { addingRef.current = false; }
    }
    finish(); addNew(null, { scannedCode: text || undefined });
  };
  const pickSku = (v: SkuPickerValue) => {
    if (!binReady) { toast.warning("เลือกช่องเก็บจากคลัง 3D ก่อน"); return; }
    trialLog(session.id, session.is_trial, "pick", { code: v.code, loc });   // โหมดทดลอง: ต้องเลือกเอง (ไม่ได้สแกน)
    addSku({ id: v.id, code: v.code, name: v.name, image: v.image_key ? img(v.image_key) : null, barcode: v.barcode });
  };

  // ยิงบาร์โค้ดตอนเคอร์เซอร์อยู่ในช่องนับ → คืนค่าเดิมของช่องนั้น แล้วถือเป็นการสแกน
  const snap = useRef<{ key: string; val: string; t: number }>({ key: "", val: "", t: 0 });
  const qtyScan = useScanInBox((code) => { const s = snap.current; if (s.key) upd(s.key, (p) => ({ ...p, qty: s.val })); void onScan(code); });
  const onQtyKeyDown = (key: string) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = performance.now();
    if (snap.current.key !== key || now - snap.current.t > 120) snap.current = { key, val: e.currentTarget.value, t: now }; else snap.current.t = now;
    qtyScan.onKeyDown(e);
    if (e.key === "Enter" && !e.defaultPrevented && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.currentTarget.blur(); }   // Enter = กลับไปพร้อมยิง
  };

  // ── เอาออก (ย้อนกลับได้) ──
  const removeItem = (p: Pending) => {
    const at = pending.findIndex((x) => x.key === p.key);
    setPending((ps) => ps.filter((x) => x.key !== p.key));
    toast.undo(`เอา ${p.code} ออกจากที่กำลังนับแล้ว`, () => setPending((ps) => { const n = [...ps]; n.splice(Math.min(at, n.length), 0, p); return n; }));
  };

  // ── สินค้าใหม่: รูป ──
  const addNewPhotos = async (key: string, files: File[]) => {
    upd(key, (p) => ({ ...p, npUploading: (p.npUploading ?? 0) + files.length }));
    const { keys, errors } = await uploadCountPhotos(files);
    upd(key, (p) => {
      const cur = p.npImages ?? [];
      // เดาแบบรูปจากชื่อไฟล์/ลำดับ (รูปสินค้า → รายละเอียด → ขนาด) · เปลี่ยนได้ที่ป้ายใต้รูป
      const slots = guessSlots(files.slice(0, keys.length).map((f) => f.name), cur.map((x) => x.slot).filter((x): x is PhotoSlot => !!x));
      const add = keys.map((k, i) => ({ key: k, primary: !cur.some((x) => x.primary) && i === 0, slot: slots[i] }));
      return { ...p, npUploading: Math.max(0, (p.npUploading ?? 0) - files.length), npImages: [...cur, ...add] };
    });
    if (errors.length) toast.error(errors.join(" · "));
  };

  // ── ข้อมูลขาดของแต่ละรายการ ──
  const presenceOf = (p: Pending): FillPresence => {
    if (p.kind === "sku") { const m = p.skuId ? masters.get(p.skuId) : undefined; return m && p.strip ? skuPresence(m, p.strip) : {}; }
    const np = p.np ?? EMPTY_DRAFT;
    return { name: !!(p.npName ?? "").trim(), sku_code: !!np.sku_code.trim(), type: !!np.type_id, tag: np.tag_ids.length > 0, photo: (p.npImages ?? []).length > 0, supplier: !!np.supplier_id, buy_price: np.buy_price.trim() !== "", uom: !!np.uom_id };
  };

  // ── บันทึกทั้งหมด ──
  const [saving, setSaving] = useState(false);
  // สองคนนับสินค้าเดียวกันในช่องเดียวกัน → ถาม "รวม / ทับ" (ไม่ทับเงียบ ๆ)
  const [conflicts, setConflicts] = useState<CountConflict[]>([]);
  const resolveConflicts = async (how: "merge" | "mine") => {
    const list = conflicts;
    if (how === "merge") {
      // รวม = ยอดที่อีกคนบันทึก + ส่วนที่เรานับเพิ่มจากยอดที่เราเห็นตอนเริ่ม
      setPending((ps) => ps.map((p) => { const c = list.find((x) => x.key === p.key); return c ? { ...p, qty: String(mergeCountQty(c.qty, c.mine, c.seen) + extrasOf(p)), savedSig: undefined } : p; }));
    }
    setConflicts([]);
    // หลังโหลดใหม่ ยอดที่หน้าจอเห็น = ยอดของอีกคนแล้ว → บันทึกรอบนี้ไม่ชนซ้ำ
    requestAnimationFrame(() => { void saveAllRef.current(); });
  };
  const saveAllRef = useRef<() => Promise<boolean>>(async () => false);
  const saveAll = async (): Promise<boolean> => {
    if (saving || locked || !pending.length) return false;
    if (!binReady) { toast.warning("เลือกช่องเก็บจากคลัง 3D ก่อน"); return false; }
    for (const p of pending) {
      if (!validQty(p.qty)) { toast.warning(`ใส่จำนวนที่นับได้ของ ${p.code} (0 ขึ้นไป)`); focusQty(p.key); return false; }
      if (!validQty(p.damaged, true) || !validQty(p.sample, true)) { toast.warning(`ของเสีย / ตัวอย่าง ของ ${p.code} ต้องเป็นตัวเลข 0 ขึ้นไป`); upd(p.key, (x) => ({ ...x, extraOpen: true })); return false; }
      if (goodOf(p) < 0) { toast.warning(t(`${p.code}: ของเสีย + ตัวอย่าง มากกว่าที่นับได้ทั้งหมด`, `${p.code}: damaged + samples exceed the total counted`)); upd(p.key, (x) => ({ ...x, extraOpen: true })); focusQty(p.key); return false; }
      if ((p.strip?.uploading ?? 0) > 0 || (p.npUploading ?? 0) > 0) { toast.warning("รอรูปส่งเสร็จก่อน"); return false; }
      if (p.kind === "new" && !(p.npName ?? "").trim()) { toast.warning("สินค้าใหม่ต้องมีชื่อ (เลือกประเภท/สี แล้วชื่อขึ้นเอง หรือพิมพ์เอง)"); upd(p.key, (x) => ({ ...x, open: true })); return false; }
      if (p.kind === "new" && p.np && invalidNumbers(p.np).length) { toast.warning(`ขนาด/น้ำหนัก/ราคา ของ ${p.code} ต้องเป็นตัวเลข 0 ขึ้นไป`); upd(p.key, (x) => ({ ...x, open: true })); return false; }
      if (p.kind === "sku" && p.strip) {
        for (const k of ["list_price", "buy_price", "size_length_cm", "size_height_cm", "size_thickness_cm", "inner_w", "inner_h", "weight_g"] as const) {
          if (!validQty(p.strip.form[k], true)) { toast.warning(t(`${p.code}: ราคา/ขนาด/วงใน/น้ำหนัก ต้องเป็นตัวเลข 0 ขึ้นไป`, `${p.code}: price/size/inner/weight must be numbers 0 or more`)); upd(p.key, (x) => ({ ...x, open: true })); return false; }
        }
      }
    }
    setSaving(true);
    const done: string[] = [];
    const fails: { key: string; msg: string }[] = [];
    const clash: CountConflict[] = [];
    let lastNewNp: NpDraft | null = null;
    const created: { code: string; name: string; qty: number }[] = [];
    const famUndo: { code: string; run: () => Promise<unknown> }[] = [];
    try {
      for (const p0 of pending) {
        let p = p0;
        const errs: string[] = [];
        // 0) สินค้าใหม่ยังไม่มีรหัสชั่วคราว → สร้างก่อน (กดซ้ำได้ตัวเดิม)
        if (p.kind === "new" && !p.item) {
          const newKey = p.newKey ?? newClientKey();
          try {
            const j = await post({ action: "save_new_item", count_id: session.id, client_key: newKey, item: { name: (p.npName ?? "").trim(), data: newItemData(null, p.scannedCode, p.np), images: p.npImages ?? [] } });
            const item = j.item as CountNewItem;
            p = { ...p, item, newKey, code: item.temp_code, npOrig: p.np };
            upd(p.key, () => p);
            created.push({ code: item.temp_code, name: (p.npName ?? "").trim(), qty: Math.max(1, Math.floor(num(p.qty) ?? 1)) });
          } catch (e) { fails.push({ key: p.key, msg: `สร้างสินค้าใหม่ไม่สำเร็จ: ${e instanceof Error ? e.message : ""}` }); upd(p.key, (x) => ({ ...x, newKey })); continue; }
        }
        const k = keyOf(p);
        // 1) ผลนับ (สำคัญสุด) — key เดิมตอนลองใหม่ = ไม่นับซ้ำ
        const sig = `${p.qty}|${p.damaged}|${p.sample}|${loc ?? ""}`;
        if (p.savedSig !== sig && k) {
          const countKey = p.countKey ?? newClientKey();
          try {
            const body: Record<string, unknown> = { action: "put_line", count_id: session.id, ...k, location_code: loc, qty: goodOf(p), mode: "set", client_key: countKey, expect_qty: baseQty(k) };
            if (p.damaged.trim() !== "") body.damaged_qty = num(p.damaged);
            if (p.sample.trim() !== "") body.sample_qty = num(p.sample);
            await post(body);
            p = { ...p, savedSig: sig, countKey: undefined };
          } catch (e) {
            const cf = (e as { conflict?: CountConflictInfo }).conflict;
            if (cf) clash.push({ ...cf, key: p.key, code: p.code, mine: goodOf(p), seen: baseQty(k) });
            errs.push(e instanceof Error ? e.message : "บันทึกผลนับไม่สำเร็จ"); p = { ...p, countKey };
          }
        }
        // 2) ข้อมูลสินค้า SKU เดิม → ร่างในรอบ
        if (p.kind === "sku" && p.skuId && p.strip) {
          const m = masters.get(p.skuId), d = drafts.get(p.skuId);
          if (m && stripDirty(m, d, p.strip)) {
            // ร่างในรอบใช้สิทธิ์ stock.view · ส่งขึ้น SKU หลักถึงเช็ก products.edit (หน้ายืนยัน)
            try {
              const j = await postEdit({ action: "save_draft", count_id: session.id, product_id: p.skuId, data: stripDraft(m, d, p.strip) });
              const nd = j.draft as CountDraft | null;
              setDrafts((map) => { const n = new Map(map); if (nd) n.set(p.skuId as string, nd); else n.delete(p.skuId as string); return n; });
            } catch (e) { errs.push(`ข้อมูลสินค้า: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`); }
          }
          // ประเภท/แท็ก → ติดที่ SKU (ของกลาง bulkTag · ลง audit · ย้อนได้จากแจ้งผล) — ทำครั้งเดียว: สำเร็จแล้วตั้ง base ใหม่
          const fc = stripFamChange(p.strip);
          if (fc && p.strip.fams) {
            try {
              const { bulkTag, undoOption } = await import("@/components/option-manager");
              const j = await bulkTag({ sku_ids: [p.skuId], ...fc });
              const fm = p.strip.fams, code = p.code;
              p = { ...p, strip: { ...p.strip, fams: { ...fm, base: { type: fm.type, tags: fm.tags } } } };
              if (j.audit_id) famUndo.push({ code, run: () => undoOption(String(j.audit_id)) });
            } catch (e) { errs.push(t(`ประเภท/แท็ก: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`, `Type/tags: ${e instanceof Error ? e.message : "save failed"}`)); }
          }
        }
        // 3) สินค้าใหม่ที่มีรหัสแล้ว → อัปเดตข้อมูล/รูป
        if (p.kind === "new" && p.item && p0.item) {
          const changed = JSON.stringify(p.np) !== JSON.stringify(p.npOrig) || (p.npName ?? "") !== (p.item.name ?? "") || JSON.stringify(p.npImages ?? []) !== JSON.stringify(p.item.images ?? []);
          if (changed) {
            try {
              const j = await post({ action: "save_new_item", item: { id: p.item.id, name: (p.npName ?? "").trim(), data: newItemData(p.item, p.scannedCode, p.np), images: p.npImages ?? [] } });
              p = { ...p, item: j.item as CountNewItem, npOrig: p.np };
            } catch (e) { errs.push(`ข้อมูลสินค้าใหม่: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`); }
          }
        }
        if (p.kind === "new" && p.np) lastNewNp = p.np;
        if (errs.length) { fails.push({ key: p.key, msg: errs.join(" · ") }); const keep = p; upd(p.key, () => ({ ...keep, error: errs.join(" · ") })); }
        else done.push(p.key);
      }
      // บันทึกสำเร็จ = เอาออกจาก "กำลังนับ" · พลาด = ค้างไว้พร้อมข้อความ กดบันทึกอีกครั้งได้ (ส่วนที่สำเร็จไม่ส่งซ้ำ)
      setPending((ps) => ps.filter((x) => !done.includes(x.key)));
      if (lastNewNp) { saveSticky(lastNewNp); setLastNp(cloneForNewColor(lastNewNp)); }
      await reload();
      if (clash.length) setConflicts(clash);
      if (fails.length) { feedback(false); toast.warning(`บันทึกแล้ว ${done.length} · ยังไม่สำเร็จ ${fails.length} รายการ — ข้อมูลยังอยู่ กดบันทึกอีกครั้ง`); return false; }
      if (created.length) {
        toast.action(t(`บันทึก ${done.length} รายการ · ได้รหัสชั่วคราว ${created.map((c) => c.code).join(", ")} — พิมพ์ป้ายแปะของไว้ก่อน`, `Saved ${done.length} · temp code ${created.map((c) => c.code).join(", ")} — print a label to stick on it`),
          t("พิมพ์ป้าย", "Print label"), () => { openTempLabelPrint(created); });
      } else if (famUndo.length) {
        toast.undo(t(`บันทึก ${done.length} รายการ · เปลี่ยนประเภท/แท็ก ${famUndo.map((x) => x.code).join(", ")}`, `Saved ${done.length} · type/tags changed on ${famUndo.map((x) => x.code).join(", ")}`), async () => {
          for (const u of famUndo) await u.run().catch((e) => toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Undo failed")));
          toast.success(t("ย้อนประเภท/แท็กแล้ว", "Type/tags reverted"));
        });
      } else toast.success(`บันทึก ${done.length} รายการ · ${binLabel(loc)}`);
      return true;
    } finally { setSaving(false); }
  };
  saveAllRef.current = saveAll;

  // ── เปลี่ยนช่อง: มีรายการค้าง → บันทึกก่อน ──
  const [switchTo, setSwitchTo] = useState<null | { code: string | null; then?: () => void }>(null);
  const applyBin = (code: string | null) => { if (code == null) setOffMap(true); else { setOffMap(false); setBin(code); } setNotFound(null); };
  const requestBin = (code: string | null, then?: () => void) => {
    const same = code == null ? offMap : !offMap && normBin(code) === loc;
    if (same) { then?.(); return; }
    if (pending.length) { setSwitchTo({ code, then }); return; }
    applyBin(code); then?.();
  };

  // ── จากตาราง: เปิดรายการกลับมานับ (นับซ้ำ = ปุ่มในตาราง → endpoint แผงรอบ) ──
  const openLine = (l: CountLine) => requestBin(l.location_code ?? null, () => {
    const lx = l as CountLine & { damaged_qty?: number | null; sample_qty?: number | null };
    const extra = lineExtra(lx);
    const total = lineTotal(lx);
    // รอช่องเปลี่ยนก่อน แล้วค่อยเพิ่ม (baseQty อ่านช่องใหม่)
    setTimeout(() => {
      if (l.product_id) addSku({ id: l.product_id, code: l.product_sku ?? "", name: l.product_name ?? "", image: skuImageOf(l.product_sku ?? "") }, { qtyFrom: total, extra });
      else { const n = newItems.find((x) => x.id === l.new_item_id) ?? null; if (n) addNew(n, { qtyFrom: total, extra }); }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, 0);
  });

  /** สินค้าอื่นในช่องที่นับ (แหล่ง Copy ของแถบข้อมูลสินค้า) */
  const shelfAt = (selfSkuId?: string) => lines.filter((l) => (l.location_code ?? null) === loc && l.counted_qty != null && l.product_id !== selfSkuId).map((l) => {
    if (l.product_id) { const k = skus.find((x) => x.id === l.product_id); return { kind: "sku" as const, id: l.product_id, code: k?.code ?? l.product_sku ?? "", name: k?.name_th ?? l.product_name ?? null }; }
    const n = newItems.find((x) => x.id === l.new_item_id);
    return { kind: "new" as const, id: String(l.new_item_id), code: n?.temp_code ?? "", name: n?.name ?? null, data: (n?.data ?? null) as Record<string, unknown> | null };
  });
  const [lastNp, setLastNp] = useState<NpDraft | null>(null);
  const [formKey, setFormKey] = useState<string | null>(null);
  const formItem = formKey ? pending.find((p) => p.key === formKey && p.kind === "new") ?? null : null;
  const activeP = pending.find((x) => x.key === activeKey) ?? pending[pending.length - 1] ?? null;
  const pendingFills = pending.filter((p) => { const g = fillGaps(presenceOf(p), rules); return g.required.length > 0; }).length;

  return (
    <div className="space-y-3">
      {/* การ์ดบน: สแกน+ค้นหา 70% · ช่องเก็บ 30% */}
      <div className="grid gap-3 md:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
          <span className="text-xs font-medium text-slate-600">{t("สแกนบาร์โค้ด หรือค้นหา SKU", "Scan a barcode or search SKU")} <span className="font-normal text-slate-400">{t("(สแกนตัวเดิมซ้ำ = +1 · สแกนป้ายช่อง = เปลี่ยนช่อง)", "(same code again = +1 · bin label = switch bin)")}</span></span>
          <div className="mt-1 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <CountScanBox onScan={(c) => void onScan(c)} onPickSku={pickSku} onPickNew={(n) => addNew(n)} onAddNew={(s) => void addTyped(s)} onTyped={setTyped} clearKey={scanClear} newItems={newItems} paused={!!switchTo} disabled={locked} />
            </div>
            <button type="button" disabled={locked} onClick={() => void addTyped(typed.trim() || notFound || "")} title={t("ใช้รหัสที่พิมพ์/สแกนค้างไว้เป็นรหัสสินค้าใหม่ให้เลย", "Uses the typed or scanned code for the new product")}
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <Icon name="plus" /><span className="hidden sm:inline">{t("เพิ่มสินค้าใหม่", "New product")}</span>
            </button>
          </div>
          {notFound && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <span>{t("ไม่พบรหัส", "Code not found:")} <b className="font-mono">{notFound}</b></span>
              <button type="button" onClick={() => void addTyped(notFound)} className="min-h-[36px] rounded-md border border-red-300 bg-white px-3 py-0.5 text-xs font-medium hover:bg-red-100">{t("เพิ่มเป็นสินค้าใหม่ด้วยรหัสนี้", "Add as new product with this code")}</button>
            </div>
          )}
          {(recent.length > 0 || lastNp) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              {recent.length > 0 && <span className="text-slate-500">ล่าสุด:</span>}
              {recent.map((r) => (
                <button key={r.code} type="button" title={r.label} onClick={() => void onScan(r.code)} className="rounded-full border border-blue-200 bg-white px-2 py-0.5 font-mono text-blue-800 hover:bg-blue-50">{r.code}</button>
              ))}
              {lastNp && <button type="button" disabled={locked} title="ใช้ค่าชิ้นล่าสุด (ประเภท ขนาด ร้าน แท็ก…) ล้างสีและรหัสให้ใส่ใหม่" onClick={() => addNew(null, { draft: lastNp })}
                className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-slate-700 hover:bg-slate-50"><Icon name="copy" /> อีกชิ้นแบบเดิม เปลี่ยนสี</button>}
            </div>
          )}
        </div>
        <CountBinCard countId={session.id} warehouseId={session.warehouse_id} lines={lines} loc={loc} offMap={offMap} myHolders={myHolders} locked={locked}
          onPick={(c) => requestBin(c)} onOffMap={(v) => requestBin(v ? null : normBin(bin) ?? "")} suggestEmpty={pending.some((p) => p.kind === "new")} imageOf={skuImageOf} backHref={backHref} />
      </div>

      {locked && <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">รอบนี้{session.status === "applied" ? "ปรับสต๊อกแล้ว" : "ถูกยกเลิก"} — ดูผลได้อย่างเดียว</div>}

      {/* กำลังนับ */}
      {pending.length > 0 && !locked && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 text-sm font-medium text-slate-700">{t("กำลังนับ", "Counting")} · <span className="font-mono">{binLabel(loc)}</span> <span className="font-normal text-slate-400">({t(`${pending.length} รายการ`, `${pending.length} items`)})</span></div>
          {/* หลายตัวในช่องเดียว = ชิปรหัส กดสลับตัวที่กำลังนับ (ข้อ 1) · จุดแดง = ข้อมูลยังขาด / บันทึกไม่ผ่าน */}
          {pending.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {pending.map((x) => {
                const on = x.key === activeP?.key, bad = !!x.error || fillGaps(presenceOf(x), rules).required.length > 0;
                return (
                  <button key={x.key} type="button" onClick={() => focusQty(x.key)} aria-pressed={on}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                    {bad && <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden />}{x.code}<span className="font-sans text-slate-400">{num(x.qty) ?? 0}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="space-y-2">
            {pending.filter((p) => p.key === activeP?.key).map((p) => {
              const k = keyOf(p);
              const sum = k ? itemSummary(lines, k, loc) : null;
              const here = k ? lineAt(lines, k, loc) : undefined;
              const counted = num(p.qty) ?? 0;   // นับได้ทั้งหมด (รวมเสีย/ตัวอย่าง)
              const good = goodOf(p);
              const total = sum ? sum.otherTotal + counted : counted;
              const showDiff = p.kind === "sku" && !!sum?.hasLine && validQty(p.qty);
              const diff = showDiff && sum ? total - sum.systemQty : null;
              const big = diff != null && sum ? isOverThreshold(sum.systemQty, total, th) : false;
              const gaps = fillGaps(presenceOf(p), rules);
              const m = p.skuId ? masters.get(p.skuId) : undefined;
              return (
                <div key={p.key} className={`grid gap-3 rounded-lg border p-2.5 md:grid-cols-2 ${p.error ? "border-red-300 bg-red-50/30" : "border-slate-200"}`}>
                  <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-100">{p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-sm font-medium text-slate-800">{p.code}{p.kind === "new" && <span className="ml-1.5 rounded bg-amber-50 px-1.5 font-sans text-[11px] font-normal text-amber-700">สินค้าใหม่ · รอสร้าง SKU</span>}</div>
                      <div className="truncate text-xs text-slate-500">
                        {p.kind === "new" ? (p.npName || "ยังไม่มีชื่อ") : p.name}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => upd(p.key, (x) => ({ ...x, qty: String(Math.max(0, Number(num(x.qty) ?? 0) - 1)), countKey: undefined }))} className="h-9 w-8 rounded-lg border border-slate-300 text-slate-600" aria-label="ลบ 1"><Icon name="minus" /></button>
                      <input ref={(el) => { if (el) qtyRefs.current.set(p.key, el); else qtyRefs.current.delete(p.key); }}
                        inputMode="decimal" value={p.qty} onKeyDown={onQtyKeyDown(p.key)} onChange={(e) => { const v = e.target.value; upd(p.key, (x) => ({ ...x, qty: v, countKey: undefined })); }}
                        aria-label={`จำนวนที่นับได้ ${p.code}`}
                        className={`h-9 w-20 rounded-lg border px-1 text-center text-lg font-semibold tabular-nums outline-none focus:ring-2 focus:ring-blue-200 ${p.qty !== "" && !validQty(p.qty) ? "border-red-400" : "border-slate-300"}`} />
                      <button type="button" onClick={() => upd(p.key, (x) => ({ ...x, qty: String(Number(num(x.qty) ?? 0) + 1), countKey: undefined }))} className="h-9 w-8 rounded-lg border border-emerald-300 text-emerald-700" aria-label="เพิ่ม 1"><Icon name="plus" /></button>
                    </div>
                    <button type="button" onClick={() => removeItem(p)} title="เอาออกจากที่กำลังนับ (ย้อนกลับได้)" aria-label="เอาออก" className="grid h-9 w-9 place-items-center rounded-lg text-red-500 hover:bg-red-50"><Icon name="x" /></button>
                  </div>
                  {/* เสีย / ตัวอย่าง อยู่ข้างช่องนับเสมอ + สรุป 4 ช่อง (ระบบ · นับได้ · ของดี · ผลต่าง) แทนบรรทัดผลต่าง/เคยบันทึกเดิม (ข้อ 2-3) */}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="text-xs text-slate-600">{t("ของเสีย", "Damaged")}
                      <input inputMode="decimal" value={p.damaged} onChange={(e) => { const v = e.target.value; upd(p.key, (x) => ({ ...x, damaged: v })); }}
                        className={`mt-0.5 block h-9 w-full rounded-lg border px-1 text-center text-base tabular-nums ${validQty(p.damaged, true) ? "border-slate-300" : "border-red-400"}`} /></label>
                    <label className="text-xs text-slate-600">{t("ตัวอย่าง", "Samples")}
                      <input inputMode="decimal" value={p.sample} onChange={(e) => { const v = e.target.value; upd(p.key, (x) => ({ ...x, sample: v })); }}
                        className={`mt-0.5 block h-9 w-full rounded-lg border px-1 text-center text-base tabular-nums ${validQty(p.sample, true) ? "border-slate-300" : "border-red-400"}`} /></label>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
                    <div className="rounded-lg bg-slate-50 px-1 py-1.5"><div className="text-[11px] text-slate-500">{t("ระบบ", "System")}</div><div className="text-base font-semibold tabular-nums text-slate-800">{p.kind === "sku" && sum?.hasLine ? fmt(sum.systemQty) : "—"}</div></div>
                    <div className="rounded-lg bg-slate-50 px-1 py-1.5"><div className="text-[11px] text-slate-500">{t("นับได้", "Counted")}</div><div className="text-base font-semibold tabular-nums text-slate-800">{fmt(counted)}</div></div>
                    <div className="rounded-lg bg-slate-50 px-1 py-1.5"><div className="text-[11px] text-slate-500">{t("ของดี", "Good")}</div><div className={`text-base font-semibold tabular-nums ${good < 0 ? "text-red-600" : "text-slate-800"}`}>{fmt(good)}</div></div>
                    <div className={`rounded-lg px-1 py-1.5 ${big ? "bg-amber-50 ring-1 ring-amber-300" : "bg-slate-50"}`} title={big ? t(`ต่างเกินเกณฑ์ของรอบ (≥${th.pct}% หรือ ≥${th.abs} ชิ้น) — นับซ้ำได้ ไม่บังคับ`, `Over the round threshold (≥${th.pct}% or ≥${th.abs} pcs) — recount optional`) : undefined}>
                      <div className={`text-[11px] ${big ? "text-amber-800" : "text-slate-500"}`}>{t("ผลต่าง", "Diff")}</div>
                      <div className={`text-base font-semibold tabular-nums ${diff == null || diff === 0 ? "text-slate-500" : diff > 0 ? "text-emerald-600" : "text-red-600"}`}>{diff == null ? "—" : diff > 0 ? `+${fmt(diff)}` : fmt(diff)}</div>
                    </div>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {t("ของดี", "Good")} = {t("นับ", "count")} {fmt(counted)} − {t("เสีย", "damaged")} {fmt(num(p.damaged) ?? 0)} − {t("ตัวอย่าง", "samples")} {fmt(num(p.sample) ?? 0)}
                    {big && <span className="ml-1 text-amber-700">· {t(`ต่างเกินเกณฑ์ (≥${th.pct}% หรือ ≥${th.abs} ชิ้น)`, `over threshold (≥${th.pct}% or ≥${th.abs} pcs)`)}</span>}
                    {here?.counted_qty != null && <span className="ml-1">· {t(`ช่องนี้เคยบันทึก ${fmt(lineTotal(here as LineQty) ?? 0)} — บันทึกใหม่ = แทนค่าเดิม`, `saved here before: ${fmt(lineTotal(here as LineQty) ?? 0)} — saving replaces it`)}</span>}
                  </div>
                  {good < 0 && <div className="mt-1 text-xs text-red-600"><Icon name="alert-triangle" /> {t("เสีย + ตัวอย่าง มากกว่าที่นับได้ทั้งหมด", "Damaged + samples exceed the total counted")}</div>}
                  {sum && sum.others.length > 0 && (
                    <div className="mt-1.5 text-xs text-amber-700"><Icon name="alert-triangle" /> นับไว้แล้วที่ {sum.others.map((o) => `${binLabel(o.location_code)} (${fmt(Number(o.counted_qty))})`).join(" · ")} — ผลต่างคิดรวมทุกช่อง</div>
                  )}
                  {p.error && <div className="mt-1.5 text-xs text-red-600"><Icon name="alert-triangle" /> {p.error}</div>}
                  </div>
                  {/* ขวา: ข้อมูลสินค้า (กางเสมอ) · ป้ายแดง = ช่องที่ยังขาด (ข้อ 4) */}
                  <div className="min-w-0 md:border-l md:border-slate-100 md:pl-3">
                    <InfoHeader gaps={gaps} />
                    {p.kind === "sku" && (
                      m && p.strip
                        ? <SkuStripFields master={m} value={p.strip} rules={rules} disabled={locked} shelf={shelfAt(p.skuId)}
                            onChange={(fn) => upd(p.key, (x) => (x.strip ? { ...x, strip: fn(x.strip) } : x))} onUploadError={(msg) => toast.error(msg)} />
                        : <div className="px-3 py-2 text-sm text-slate-500">กำลังโหลดข้อมูลสินค้า…</div>
                    )}
                    {p.kind === "new" && (
                      <div className="flex flex-wrap items-center gap-2 px-1 pt-2">
                        <input value={p.npName ?? ""} disabled={locked} autoFocus={!p.item && !p.npName}
                          onChange={(e) => { const v = e.target.value; upd(p.key, (x) => ({ ...x, npName: v, np: { ...(x.np ?? EMPTY_DRAFT), name_auto: false } })); }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); focusQty(p.key); } }}
                          placeholder={t("ชื่อชั่วคราว เช่น ห่วงทองวงใหญ่ (Enter = ไปช่องจำนวน)", "Temporary name, e.g. big gold ring (Enter = go to qty)")}
                          aria-label={t("ชื่อสินค้าใหม่", "New product name")}
                          className="h-9 min-w-0 flex-1 rounded-lg border border-amber-300 bg-amber-50/40 px-2 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100" />
                        {p.item && (
                          <button type="button" onClick={() => openTempLabelPrint([{ code: p.item!.temp_code, name: p.npName || p.item!.name, qty: Math.max(1, Math.floor(num(p.qty) ?? 1)) }])}
                            title={t("พิมพ์ป้ายรหัสชั่วคราวแปะของ — สแกนรหัสนี้ในหน้านับก็เจอ", "Print a temp-code label — scanning it on the count page finds this item")}
                            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="printer" /> {t("พิมพ์ป้าย", "Print label")}</button>
                        )}
                      </div>
                    )}
                    {p.kind === "new" && (
                      <div className="flex flex-wrap items-center gap-2 px-1 pt-2 text-xs text-slate-600">
                        {(p.npImages ?? []).slice(0, 4).map((im) => <img key={im.key} src={img(im.key, 80)} alt="" className="h-10 w-10 rounded object-cover" />)}
                        <span className="min-w-0 flex-1">
                          <span className="font-mono">{p.np?.sku_code || p.item?.temp_code || "ยังไม่มีรหัส"}</span>{p.np?.type_name ? ` · ${p.np.type_name}` : ""}{p.np?.color ? ` · ${p.np.color}` : ""}
                          <span className="block text-[11px] text-amber-700">{t("รอตรวจสอบ · เก็บไว้กับรหัสชั่วคราวจนหัวหน้าอนุมัติ · รูป/ข้อมูลละเอียด เติมทีหลังได้ (หน้ารอรูปสินค้าใหม่)", "Pending · kept under the temp code until approved · photos/details can be added later (new-items photo page)")}</span>
                        </span>
                        <button type="button" disabled={locked} onClick={() => setFormKey(p.key)} className="h-8 rounded-lg border border-blue-200 px-3 text-xs text-blue-700 hover:bg-blue-50"><Icon name="pencil" /> กรอกข้อมูลสินค้า</button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* แถบบันทึก — ลอยตามจอเฉพาะตอนมีรายการรอบันทึก · อยู่ก่อนตาราง */}
      {pending.length > 0 && !locked && (
        <div className="sticky bottom-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
          <div className="min-w-0 flex-1 text-sm text-slate-600">
            จะบันทึก <b className="text-slate-800">{pending.length}</b> รายการ · <span className="font-mono">{binLabel(loc)}</span>
            {pendingFills > 0 && <span className="ml-2 text-xs text-red-600">ข้อมูลยังขาด {pendingFills} รายการ (บันทึกผลนับได้ เติมทีหลังได้)</span>}
          </div>
          <SaveButton onSave={() => saveAll()} saving={saving} label={pending.some((p) => p.error) ? "บันทึกส่วนที่ค้าง" : "บันทึกผลนับ"} ctrlEnter showKeys size="lg" />
        </div>
      )}

      {/* ตารางบันทึกในรอบนี้ + ต้องเติม (count-saved-panel) */}
      <CountSavedPanel session={session} lines={lines} newItems={newItems} skus={skus} reload={reload}
        onOpenInStation={(l) => openLine(l)} />

      {formItem && (
        <ProductFormModal mode={formItem.item ? "new-saved" : "new"} title={formItem.item ? `ข้อมูลสินค้า · ${formItem.item.temp_code}` : "เพิ่มสินค้าใหม่"}
          initial={{ draft: formItem.np ?? EMPTY_DRAFT, name: formItem.npName ?? "", parent: null }} lockParent parentHint="ตั้ง Parent ได้ที่ปุ่มแก้ไขในตาราง “บันทึกในรอบนี้”"
          itemId={formItem.item?.id ?? null} tempCode={formItem.item?.temp_code ?? null} qty={num(formItem.qty)} disabled={locked} saveLabel="ใช้ข้อมูลนี้"
          images={{
            list: (formItem.npImages ?? []).map((im) => ({ id: im.key, key: im.key, slot: im.slot ?? "product", url: img(im.key, 240), primary: !!im.primary, removable: true })),
            onSlot: (id, slot) => upd(formItem.key, (x) => ({ ...x, npImages: (x.npImages ?? []).map((im) => (im.key === id ? { ...im, slot } : im)) })),
            onAdd: (fs) => void addNewPhotos(formItem.key, fs),
            onRemove: (id) => upd(formItem.key, (x) => ({ ...x, npImages: (x.npImages ?? []).filter((im) => im.key !== id) })),
            onPrimary: (id) => upd(formItem.key, (x) => ({ ...x, npImages: (x.npImages ?? []).map((im) => ({ ...im, primary: im.key === id })) })),
            busy: (formItem.npUploading ?? 0) > 0, note: "รูปและข้อมูลบันทึกพร้อมผลนับ (กดบันทึกผลนับ)",
          }}
          shelf={lines.filter((l) => (l.location_code ?? null) === loc && l.counted_qty != null && (l.product_id || l.new_item_id !== formItem.item?.id)).map((l) => {
            if (l.product_id) { const k = skus.find((x) => x.id === l.product_id); return { kind: "sku" as const, id: l.product_id, code: k?.code ?? "", name: k?.name_th ?? null }; }
            const n = newItems.find((x) => x.id === l.new_item_id);
            return { kind: "new" as const, id: String(l.new_item_id), code: n?.temp_code ?? "", name: n?.name ?? null, data: (n?.data ?? null) as Record<string, unknown> | null };
          })}
          onSave={(v) => { upd(formItem.key, (x) => ({ ...x, np: v.draft, npName: v.name })); const k = formItem.key; setFormKey(null); focusQty(k); toast.info("ใส่ข้อมูลสินค้าแล้ว — กรอกจำนวนแล้วกดบันทึกผลนับ"); return true; }}
          onClose={() => { const k = formItem.key; setFormKey(null); focusQty(k); }}
          onOpenSku={(id) => { setFormKey(null); const s2 = skus.find((x) => x.id === id); addSku({ id, code: s2?.code ?? "", name: s2?.name_th ?? "", image: s2?.cover_image_r2_key ? img(s2.cover_image_r2_key) : null }); }}
          onOpenNewItem={(id) => { setFormKey(null); const n = newItems.find((x) => x.id === id); if (n) addNew(n); else toast.info("สินค้าใหม่ตัวนั้นอยู่รอบนับอื่น"); }}
          onApproved={() => { const k = formItem.key; setFormKey(null); setPending((ps) => ps.filter((x) => x.key !== k)); void reload(); }} />
      )}
      <ERPModal open={conflicts.length > 0} onClose={() => setConflicts([])} size="sm"
        title={t("มีคนนับช่องนี้แล้ว", "Someone already counted this bin")}
        footer={<div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConflicts([])} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก (ยังไม่บันทึก)", "Cancel (don't save)")}</button>
          <button type="button" onClick={() => void resolveConflicts("mine")} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm text-amber-800 hover:bg-amber-100">{t("ทับด้วยยอดของฉัน", "Replace with my count")}</button>
          <button type="button" onClick={() => void resolveConflicts("merge")} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700">{t("รวมยอด", "Add together")}</button>
        </div>}>
        <p className="mb-2 text-sm text-slate-600">{t(`ระหว่างที่คุณนับ มีคนบันทึกยอดในช่อง ${binLabel(loc)} ไปแล้ว — เลือกว่าจะรวมยอด หรือใช้ยอดของคุณแทน`, `While you were counting, someone saved a count in bin ${binLabel(loc)}. Add the counts together, or use yours instead?`)}</p>
        <ul className="space-y-1.5 text-sm">
          {conflicts.map((c) => (
            <li key={c.key} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
              <div className="font-medium">{c.code}</div>
              <div className="text-xs text-slate-600">
                {t(`${c.by ?? "คนอื่น"} นับได้ ${fmt(c.qty)} · คุณนับ ${fmt(c.mine)} → รวม = ${fmt(mergeCountQty(c.qty, c.mine, c.seen))}`, `${c.by ?? "Someone"} counted ${fmt(c.qty)} · you counted ${fmt(c.mine)} → together = ${fmt(mergeCountQty(c.qty, c.mine, c.seen))}`)}
              </div>
            </li>
          ))}
        </ul>
      </ERPModal>
      <ConfirmDialog open={!!switchTo} onClose={() => setSwitchTo(null)} loading={saving}
        onConfirm={async () => { const t = switchTo; if (!t) return; const ok = await saveAll(); if (ok) { setSwitchTo(null); applyBin(t.code); t.then?.(); } else setSwitchTo(null); }}
        title="บันทึกรายการที่กำลังนับก่อนเปลี่ยนช่อง?"
        message={`มี ${pending.length} รายการที่ยังไม่บันทึกในช่อง ${binLabel(loc)} — กดบันทึกแล้วไปช่อง ${switchTo?.code == null ? "ยังไม่มีบนผัง" : switchTo.code}`}
        confirmText="บันทึกแล้วเปลี่ยนช่อง" cancelText="อยู่ช่องเดิม" />
    </div>
  );
}

function newItemData(item: CountNewItem | null, scannedCode?: string, np?: NpDraft): Record<string, unknown> {
  return {
    ...((item?.data ?? {}) as Record<string, unknown>),   // ค่าเดิม (เช่น สีอะไหล่/รายละเอียด จากฟอร์มเก่า) ไม่หาย
    ...(scannedCode ? { scanned_code: scannedCode } : {}),
    ...(np ? draftToData(np) : {}),
  };
}

