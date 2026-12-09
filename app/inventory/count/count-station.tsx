"use client";

/**
 * นับสต๊อกหน้าเดียว (S1 · เจ้าของเลือก 2026-12-07: แบบตัวอย่าง + ข้อเสนอ 1-4)
 *   ช่องเก็บ → สแกน/ค้น SKU (ไม่เจอ = เพิ่มสินค้าใหม่) → จำนวน (0 ได้ · เห็นยอดอ้างอิง/ผลต่าง) → รูป (ย่อก่อนส่ง · เลือกรูปหลัก)
 *   → ข้อมูลขาย (ดึงค่าเดิม) → ปุ่มเดียว "บันทึกผลนับและข้อมูลสินค้า" → แจ้งผลแยกส่วน · ส่วนที่พลาดลองใหม่ได้โดยไม่นับซ้ำ
 *   ข้อเสนอ 1 บันทึกครบ = ล้างแค่สินค้า (ช่องค้าง) · 2 มือถือพับข้อมูลขายได้ · 3 เสียง/สั่นตอนสแกน · 4 เตือนเมื่อนับไว้ช่องอื่นแล้ว
 * ทางบันทึก (ของเดิมทั้งหมด ไม่มีตารางใหม่):
 *   ผลนับ = POST /api/inventory/count put_line (client_key กันซ้ำ) · สินค้าใหม่ = save_new_item
 *   ข้อมูลขาย SKU เดิม = PATCH /api/master-v2/skus/[id] (สิทธิ์ระดับฟิลด์ + เวอร์ชัน + audit) · ขนาด = parent-skus (ใช้ร่วมทุกสี)
 *   รูป SKU เดิม = POST /api/attachments (skus_v2) + PATCH /api/attachments/[id] ตั้งรูปหลัก · รูปสินค้าใหม่ = uploadPreparedImage
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SkuPicker } from "@/components/pickers";
import { ScanInput } from "@/components/scan-input";
import { PhotoCapture } from "@/components/photo-capture";
import { prepareResizedImage, uploadPreparedImage } from "@/components/image-attach";
import { UomPicker } from "@/components/uom-picker";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { playTone } from "@/components/sound-slot/player";
import { apiFetch } from "@/lib/api";
import { layoutBinHref } from "@/lib/warehouse-layout";
import dynamic from "next/dynamic";
import { findNextUncountedBin, useCountDiffRule } from "@/components/warehouse-bin-picker/shared";
import type { CountLine, CountNewItem, CountSession, CountSkuSummary } from "@/app/api/inventory/count/route";
import { loadSticky, saveSticky } from "./np-sticky";
import { EMPTY_DRAFT, cloneForNewColor, dataToDraft, draftToData, invalidNumbers, type NpDraft } from "@/lib/count-new-product";
import { binLabel, changedFields, itemSummary, lineAt, newClientKey, normBin, numOrNull, type SavedRow } from "./count-helpers";
import { CountSavedPanel } from "./count-saved-panel";
// ป๊อปเลือกช่องจากคลัง 3D (ของกลาง) — โหลดตอนกดเปิดเท่านั้น หน้านับไม่หนักขึ้น
// ป๊อปอัปข้อมูลสินค้า (session 2) โหลดตอนกดเปิดเท่านั้น
const ProductFormModal = dynamic(() => import("./new-product-form"), { ssr: false });
const WarehouseBinPickerModal = dynamic(() => import("@/components/warehouse-bin-picker").then((m) => m.WarehouseBinPickerModal), { ssr: false });


const fmt = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const img = (key: string, w = 240) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
const post = async (body: Record<string, unknown>) => {
  const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `เซิร์ฟเวอร์ตอบผิดรูปแบบ (${res.status})` }));
  if (!res.ok || j.error) throw new Error(j.error || `ส่งไม่สำเร็จ (${res.status})`);
  return j;
};

/** ข้อเสนอ 3: ติ๊ด + สั่น (เจอ = สั้นเสียงสูง · ไม่เจอ = ยาวเสียงต่ำ) */
function feedback(ok: boolean) {
  try { if (ok) playTone(1, 1250, 0, 0.09); else { playTone(1, 320, 0, 0.18, "square", 0.18); playTone(1, 260, 0.2, 0.22, "square", 0.18); } } catch { /* ไม่มีเสียงก็ไม่เป็นไร */ }
  try { navigator.vibrate?.(ok ? 50 : [120, 60, 120]); } catch { /* */ }
}

type SkuDetail = {
  id: string; code: string; barcode: string | null; name_th: string | null; color: string | null; color_th: string | null;
  hardware: string | null; list_price: number | null; description: string | null; uom_id: string | null; parent_sku_id: string | null;
  cover_image_r2_key: string | null;
};
type ParentSize = { size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null };
type Form = { name: string; color: string; hardware: string; sizeL: string; sizeH: string; sizeT: string; uomId: string; price: string; description: string };
const EMPTY_FORM: Form = { name: "", color: "", hardware: "", sizeL: "", sizeH: "", sizeT: "", uomId: "", price: "", description: "" };
const s = (v: unknown) => (v == null ? "" : String(v));

type Target =
  | { kind: "sku"; sku: SkuDetail; parent: ParentSize | null }
  | { kind: "new"; item: CountNewItem | null; scannedCode?: string };

type Photo = {
  id: string; url: string; file?: File; status: "new" | "uploading" | "done" | "failed";
  key?: string; attachmentId?: string; error?: string;
};
type PartState = "idle" | "ok" | "fail" | "skip";
type Result = { count: PartState; countMsg?: string; sales: PartState; salesMsg?: string; photos: PartState; photosMsg?: string };
const NO_RESULT: Result = { count: "idle", sales: "idle", photos: "idle" };

let photoSeq = 0;

export function CountStation({ session, lines, newItems, skus, reload, initialLoc, myHolders }: {
  session: CountSession; lines: CountLine[]; newItems: CountNewItem[]; skus: CountSkuSummary[];
  reload: () => Promise<void>; initialLoc?: string | null;
  /** ส่วนนับของฉัน (ที่เก็บจากผังคลัง) → "ช่องถัดไป" พาเดินเฉพาะส่วนนี้ · ไม่ส่ง = ทุกช่องของคลัง */
  myHolders?: string[];
}) {
  const toast = useToast();
  const canEditProduct = usePermission("products.edit");
  const canUpload = usePermission("files.upload");
  const canEditPhotos = () => canUpload;
  const locked = session.status !== "counting";
  const binStoreKey = `stock_count_bin_${session.id}`;

  // ── ช่องเก็บ (ค้างไว้ข้ามรายการ · จำต่อรอบนับในเครื่อง) ──
  const [binText, setBinText] = useState<string>(() => {
    if (initialLoc !== undefined) return initialLoc ?? "";
    try { return localStorage.getItem(binStoreKey) ?? ""; } catch { return ""; }
  });
  const [offMap, setOffMap] = useState<boolean>(() => initialLoc === null);
  const loc = offMap ? null : normBin(binText);
  const binReady = offMap || !!loc;
  useEffect(() => { try { if (!offMap) localStorage.setItem(binStoreKey, binText); } catch { /* */ } }, [binText, offMap, binStoreKey]);
  // เลือกช่องจากคลัง 3D (สเปกข้อ 1) + ช่องถัดไปที่ยังไม่นับ (ข้อเสนอ 4) — ตัวรับค่าแค่ใส่รหัสลงช่องเก็บ
  const [mapOpen, setMapOpen] = useState(false);
  const [nextBusy, setNextBusy] = useState(false);
  const [diffRule] = useCountDiffRule();
  const takeBin = useCallback((code: string) => { setOffMap(false); setBinText(code); }, []);
  const skuImageOf = useMemo(() => {
    const m = new Map(skus.filter((x) => x.cover_image_r2_key).map((x) => [x.code.toUpperCase(), img(x.cover_image_r2_key!, 120)]));
    return (code: string) => m.get(code.toUpperCase()) ?? null;
  }, [skus]);
  const goNextBin = async () => {
    setNextBusy(true);
    try {
      const r = await findNextUncountedBin({ warehouseId: session.warehouse_id, lines, current: loc, rule: diffRule, holders: myHolders });
      if (!r.total) toast.warning("คลังนี้ยังไม่มีชั้นวางบนผังคลัง 3D — พิมพ์/สแกนรหัสช่องเองได้");
      else if (!r.code) toast.success(myHolders?.length ? "นับครบทุกช่องในส่วนของคุณแล้ว" : "นับครบทุกช่องของคลังนี้แล้ว");
      else { takeBin(r.code); toast.info(`ไปช่อง ${r.code} · เหลือยังไม่นับ ${r.left.toLocaleString("th-TH")} ช่อง`); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "หาช่องถัดไปไม่ได้"); }
    finally { setNextBusy(false); }
  };

  // ── สินค้าที่กำลังนับ + ฟอร์ม ──
  const [target, setTarget] = useState<Target | null>(null);
  const [loadingItem, setLoadingItem] = useState(false);
  const [qty, setQty] = useState("");
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [orig, setOrig] = useState<Form>(EMPTY_FORM);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [origPrimaryId, setOrigPrimaryId] = useState<string | null>(null);
  const [salesOpen, setSalesOpen] = useState(true);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  // ฟอร์มสินค้าใหม่ (session 2 · new-product-form.tsx) — ค่าทั้งหมดเก็บใน data ของสินค้าใหม่
  const [np, setNp] = useState<NpDraft>(EMPTY_DRAFT);
  const [npOrig, setNpOrig] = useState<NpDraft>(EMPTY_DRAFT);
  const [npOpen, setNpOpen] = useState(false);
  const [lastNp, setLastNp] = useState<NpDraft | null>(null);

  // ── บันทึก (กันส่งซ้ำ + ลองใหม่เฉพาะส่วนที่พลาด) ──
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Result>(NO_RESULT);
  const countKeyRef = useRef<string | null>(null);      // ใช้ซ้ำตอนลองใหม่ · ล้างเมื่อสำเร็จหรือแก้จำนวน
  const newItemKeyRef = useRef<string | null>(null);
  const countSavedFor = useRef<string | null>(null);    // "qty|loc" ที่บันทึกสำเร็จแล้ว → ลองใหม่ไม่ส่งซ้ำ
  const [pendingSwitch, setPendingSwitch] = useState<null | (() => void)>(null);
  const [delNewItem, setDelNewItem] = useState(false);

  const itemKey = target?.kind === "sku" ? { product_id: target.sku.id } : target?.kind === "new" && target.item ? { new_item_id: target.item.id } : null;
  const summary = itemKey ? itemSummary(lines, itemKey, loc) : null;
  const here = itemKey ? lineAt(lines, itemKey, loc) : undefined;
  const qtyNum = numOrNull(qty);
  const qtyValid = qtyNum != null && isFinite(qtyNum) && qtyNum >= 0;
  const diff = summary && qtyValid ? summary.otherTotal + (qtyNum as number) - summary.systemQty : null;

  const npDirty = target?.kind === "new" && JSON.stringify(np) !== JSON.stringify(npOrig);
  const formDirty = useMemo(() => Object.keys(changedFields(orig, form)).length > 0, [orig, form]) || npDirty;
  const photosDirty = photos.some((p) => p.status !== "done") || primaryId !== origPrimaryId;
  const qtyDirty = !!target && qty !== "" && (here?.counted_qty == null || Number(here.counted_qty) !== qtyNum);
  const unsaved = !!target && (formDirty || photosDirty || qtyDirty);

  const resetItem = useCallback(() => {
    setTarget(null); setQty(""); setForm(EMPTY_FORM); setOrig(EMPTY_FORM); setNp(EMPTY_DRAFT); setNpOrig(EMPTY_DRAFT);
    photos.forEach((p) => { if (p.file) URL.revokeObjectURL(p.url); });
    setPhotos([]); setPrimaryId(null); setOrigPrimaryId(null); setResult(NO_RESULT); setNotFound(null);
    countKeyRef.current = null; newItemKeyRef.current = null; countSavedFor.current = null;
    setPickerKey((k) => k + 1);
  }, [photos]);

  /** เปลี่ยนสินค้า — ถ้ายังไม่บันทึก ถามก่อน */
  const guard = (fn: () => void) => { if (unsaved && !saving) setPendingSwitch(() => fn); else fn(); };

  // ── โหลดสินค้า ──
  const loadSku = useCallback(async (skuId: string, opts: { plusOne?: boolean; qtyFrom?: number | null; atLoc?: string | null } = {}) => {
    setLoadingItem(true); setNotFound(null);
    try {
      const [r1, r3] = await Promise.all([
        apiFetch(`/api/master-v2/skus/${skuId}`).then((r) => r.json()),
        apiFetch(`/api/attachments?entity_type=skus_v2&entity_id=${skuId}`).then((r) => r.json()).catch(() => ({ data: [] })),
      ]);
      if (!r1?.data) throw new Error(r1?.error || "โหลดสินค้าไม่ได้");
      const sku = r1.data as SkuDetail;
      let parent: ParentSize | null = null;
      if (sku.parent_sku_id) {
        const r2 = await apiFetch(`/api/master-v2/parent-skus/${sku.parent_sku_id}`).then((r) => r.json()).catch(() => null);
        if (r2?.data) parent = { size_length_cm: r2.data.size_length_cm ?? null, size_height_cm: r2.data.size_height_cm ?? null, size_thickness_cm: r2.data.size_thickness_cm ?? null };
      }
      const f: Form = {
        name: s(sku.name_th), color: s(sku.color ?? sku.color_th), hardware: s(sku.hardware),
        sizeL: s(parent?.size_length_cm), sizeH: s(parent?.size_height_cm), sizeT: s(parent?.size_thickness_cm),
        uomId: s(sku.uom_id), price: s(sku.list_price), description: s(sku.description),
      };
      const atts = ((r3?.data ?? []) as { id: string; file_path: string; is_primary: boolean; content_type: string | null }[])
        .filter((a) => !a.content_type || a.content_type.startsWith("image/"));
      const ph: Photo[] = atts.map((a) => ({ id: `a-${a.id}`, url: img(a.file_path), status: "done", key: a.file_path, attachmentId: a.id }));
      const prim = atts.find((a) => a.is_primary);
      setTarget({ kind: "sku", sku, parent });
      setForm(f); setOrig(f); setPhotos(ph);
      setPrimaryId(prim ? `a-${prim.id}` : null); setOrigPrimaryId(prim ? `a-${prim.id}` : null);
      const at = opts.atLoc !== undefined ? opts.atLoc : loc;
      const existing = lineAt(lines, { product_id: sku.id }, at)?.counted_qty;
      const base = opts.qtyFrom !== undefined ? opts.qtyFrom : existing ?? null;
      setQty(opts.plusOne ? String(Number(base ?? 0) + 1) : base == null ? "" : String(base));
      setResult(NO_RESULT); countKeyRef.current = null; countSavedFor.current = null;
      // ข้อเสนอ 2: มือถือพับข้อมูลขายไว้ถ้าครบแล้ว
      setSalesOpen(!f.name || !f.price || ph.length === 0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "โหลดสินค้าไม่ได้");
    } finally { setLoadingItem(false); }
  }, [lines, loc, toast]);

  const loadNewItem = useCallback((item: CountNewItem | null, opts: { scannedCode?: string; qtyFrom?: number | null; atLoc?: string | null; draft?: NpDraft } = {}) => {
    const d = (item?.data ?? {}) as Record<string, unknown>;
    const f: Form = {
      name: s(item?.name), color: s(d.color), hardware: s(d.hardware), sizeL: s(d.size_l), sizeH: s(d.size_h), sizeT: s(d.size_t),
      uomId: s(d.uom_id), price: s(d.price), description: s(d.description),
    };
    const ph: Photo[] = (item?.images ?? []).map((im, i) => ({ id: `n-${i}-${im.key}`, url: img(im.key), status: "done", key: im.key }));
    const prim = (item?.images ?? []).findIndex((im) => im.primary);
    setTarget({ kind: "new", item, scannedCode: opts.scannedCode ?? s(d.scanned_code) });
    setForm(f); setOrig(item ? f : EMPTY_FORM); setPhotos(ph);
    const dr: NpDraft = item ? dataToDraft(d) : opts.draft ?? { ...EMPTY_DRAFT, ...loadSticky() };
    setNp(dr); setNpOrig(dr); setNpOpen(!item);
    const pid = prim >= 0 ? ph[prim].id : ph[0]?.id ?? null;
    setPrimaryId(pid); setOrigPrimaryId(item ? pid : null);
    const at = opts.atLoc !== undefined ? opts.atLoc : loc;
    const existing = item ? lineAt(lines, { new_item_id: item.id }, at)?.counted_qty : null;
    const base = opts.qtyFrom !== undefined ? opts.qtyFrom : existing ?? null;
    setQty(base == null ? "" : String(base));
    setResult(NO_RESULT); countKeyRef.current = null; newItemKeyRef.current = null; countSavedFor.current = null;
    setSalesOpen(true); setNotFound(null);
  }, [lines, loc]);

  // ── สแกน: สินค้าเดิมซ้ำ = +1 · ตัวใหม่ = โหลด (ยอดเดิมของช่องนี้ +1) ──
  const onScan = async (raw: string) => {
    const code = raw.trim();
    if (!code || locked) return;
    if (!binReady) { feedback(false); toast.warning("ใส่ช่องเก็บก่อน หรือกด \"ยังไม่มีบนผัง\""); return; }
    const up = code.toUpperCase();
    if (target?.kind === "sku" && (target.sku.code.toUpperCase() === up || (target.sku.barcode ?? "").toUpperCase() === up)) {
      setQty((q) => String(Number(numOrNull(q) ?? 0) + 1)); countKeyRef.current = null; feedback(true); return;
    }
    const ni = newItems.find((n) => n.temp_code.toUpperCase() === up);
    if (ni) {
      if (target?.kind === "new" && target.item?.id === ni.id) { setQty((q) => String(Number(numOrNull(q) ?? 0) + 1)); countKeyRef.current = null; feedback(true); return; }
      feedback(true); guard(() => loadNewItem(ni)); return;
    }
    try {
      // หารหัสตรงตัว (รหัส SKU หรือบาร์โค้ด · ไม่สนตัวพิมพ์ · รองรับ # / เว้นวรรค)
      const res = await apiFetch("/api/pickers/skus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes: [code] }) });
      const j = await res.json();
      const rows = (j.data ?? []) as { id: string; code: string; barcode?: string | null }[];
      const hit = rows.find((r) => r.code?.toUpperCase() === up || (r.barcode ?? "").toUpperCase() === up);
      if (!hit) { feedback(false); setNotFound(code); return; }
      feedback(true);
      guard(() => { void loadSku(hit.id, { plusOne: true }); });
    } catch { feedback(false); toast.error("ค้นรหัสไม่สำเร็จ — ลองอีกครั้ง"); }
  };

  // ── รูป ──
  const addFiles = async (files: File[]) => {
    const add: Photo[] = [];
    for (const f of files) {
      let prepared = f;
      try { prepared = await prepareResizedImage(f, 1600); } catch { /* ย่อไม่ได้ = ส่งตัวเดิม */ }
      add.push({ id: `p-${++photoSeq}`, url: URL.createObjectURL(prepared), file: prepared, status: "new" });
    }
    setPhotos((ps) => [...ps, ...add]);
    if (!primaryId && add[0]) setPrimaryId(add[0].id);
  };
  const removePhoto = (p: Photo) => {
    if (p.status === "done") { toast.info("รูปที่บันทึกแล้ว ลบได้ที่หน้าสินค้า (มีถังขยะ/ย้อนกลับ)"); return; }
    setPhotos((ps) => ps.filter((x) => x.id !== p.id));
    if (p.file) URL.revokeObjectURL(p.url);
    if (primaryId === p.id) setPrimaryId(photos.find((x) => x.id !== p.id)?.id ?? null);
  };

  // ── บันทึกครั้งเดียว ──
  const save = async () => {
    if (!target || saving || locked) return;
    if (!binReady) { toast.warning("ใส่ช่องเก็บก่อน หรือกด \"ยังไม่มีบนผัง\""); return; }
    if (!qtyValid) { toast.warning("ใส่จำนวนที่นับได้ (0 ขึ้นไป)"); return; }
    if (target.kind === "new" && !form.name.trim()) { toast.warning("สินค้าใหม่ต้องมีชื่อ (เลือกประเภท/สี แล้วชื่อขึ้นเอง หรือพิมพ์เอง)"); return; }
    if (target.kind === "new" && invalidNumbers(np).length) { toast.warning("ขนาด/น้ำหนัก/ราคา ต้องเป็นตัวเลข 0 ขึ้นไป (ช่องที่ขอบแดง)"); return; }
    for (const [k, label] of [["price", "ราคา"], ["sizeL", "ขนาด (ยาว)"], ["sizeH", "ขนาด (สูง)"], ["sizeT", "ขนาด (หนา)"]] as const) {
      const n = numOrNull(form[k]); if (n != null && (!isFinite(n) || n < 0)) { toast.warning(`${label} ต้องเป็นตัวเลข 0 ขึ้นไป`); return; }
    }
    setSaving(true);
    const r: Result = { ...NO_RESULT };
    let cur: Target = target;
    try {
      // 0) สินค้าใหม่ยังไม่มีรหัสชั่วคราว → สร้างก่อน (กดซ้ำได้ตัวเดิม)
      if (cur.kind === "new" && !cur.item) {
        newItemKeyRef.current ??= newClientKey();
        try {
          const j = await post({ action: "save_new_item", count_id: session.id, client_key: newItemKeyRef.current, item: { name: form.name.trim(), data: newItemData(form, cur.scannedCode, np), images: [] } });
          cur = { kind: "new", item: j.item as CountNewItem, scannedCode: cur.scannedCode };
          setTarget(cur);
        } catch (e) {
          setResult({ count: "fail", countMsg: `สร้างสินค้าใหม่ไม่สำเร็จ: ${e instanceof Error ? e.message : ""}`, sales: "skip", photos: "skip" });
          return;
        }
      }
      const key = cur.kind === "sku" ? { product_id: cur.sku.id } : { new_item_id: (cur.item as CountNewItem).id };

      // 1) ผลนับ (สำคัญสุด ทำก่อน) — key เดิมตอนลองใหม่ = ไม่นับซ้ำ
      const sig = `${qtyNum}|${loc ?? ""}`;
      if (countSavedFor.current === sig) r.count = "ok";
      else {
        countKeyRef.current ??= newClientKey();
        try {
          const j = await post({ action: "put_line", count_id: session.id, ...key, location_code: loc, qty: qtyNum, mode: "set", client_key: countKeyRef.current });
          r.count = "ok"; r.countMsg = `${fmt(Number(j.line?.counted_qty ?? qtyNum))} ที่ ${binLabel(loc)}`;
          countSavedFor.current = sig; countKeyRef.current = null;
        } catch (e) { r.count = "fail"; r.countMsg = e instanceof Error ? e.message : "บันทึกผลนับไม่สำเร็จ"; }
      }

      // 2) รูป — อัปเฉพาะรูปที่ยังไม่ขึ้น (รูปที่ขึ้นแล้วไม่อัปซ้ำ)
      const pend = photos.filter((p) => p.status === "new" || p.status === "failed");
      const done = new Map<string, Photo>();
      let failN = 0;
      if (pend.length && !(cur.kind === "sku" && !canEditPhotos())) {
        for (const p of pend) {
          setPhotos((ps) => ps.map((x) => (x.id === p.id ? { ...x, status: "uploading", error: undefined } : x)));
          try {
            let nx: Photo;
            if (cur.kind === "sku") {
              const fd = new FormData();
              fd.append("file", p.file as File); fd.append("entity_type", "skus_v2"); fd.append("entity_id", cur.sku.id);
              fd.append("attachment_kind", "image_gallery");
              const res = await apiFetch("/api/attachments", { method: "POST", body: fd });
              const j = await res.json().catch(() => ({ error: `ส่งรูปไม่สำเร็จ (${res.status})` }));
              if (!res.ok || j.error) throw new Error(j.error || `ส่งรูปไม่สำเร็จ (${res.status})`);
              nx = { ...p, status: "done", key: j.data?.file_path, attachmentId: j.data?.id };
            } else {
              const up = await uploadPreparedImage(p.file as File, { folder: "stock-count" });
              nx = { ...p, status: "done", key: up.r2_key };
            }
            done.set(p.id, nx);
            setPhotos((ps) => ps.map((x) => (x.id === p.id ? nx : x)));
          } catch (e) {
            failN++;
            setPhotos((ps) => ps.map((x) => (x.id === p.id ? { ...x, status: "failed", error: e instanceof Error ? e.message : "ส่งไม่สำเร็จ" } : x)));
          }
        }
      }
      const allPhotos = photos.map((p) => done.get(p.id) ?? p);

      // 3) ข้อมูลขาย + รูปหลัก
      const salesErr: string[] = [];
      let salesChanged = 0;
      if (cur.kind === "sku") {
        const sku = cur.sku;
        const ch = changedFields(orig, form);
        const skuPatch: Record<string, unknown> = {};
        if ("name" in ch) skuPatch.name_th = form.name.trim() || null;
        if ("color" in ch) { skuPatch.color = form.color.trim() || null; if (!sku.color_th || sku.color_th === sku.color) skuPatch.color_th = form.color.trim() || null; }
        if ("hardware" in ch) skuPatch.hardware = form.hardware.trim() || null;
        if ("uomId" in ch) skuPatch.uom_id = form.uomId || null;
        if ("price" in ch) skuPatch.list_price = numOrNull(form.price);
        if ("description" in ch) skuPatch.description = form.description.trim() || null;
        const parentPatch: Record<string, unknown> = {};
        if ("sizeL" in ch) parentPatch.size_length_cm = numOrNull(form.sizeL);
        if ("sizeH" in ch) parentPatch.size_height_cm = numOrNull(form.sizeH);
        if ("sizeT" in ch) parentPatch.size_thickness_cm = numOrNull(form.sizeT);
        if ((Object.keys(skuPatch).length || Object.keys(parentPatch).length) && !canEditProduct) salesErr.push("คุณไม่มีสิทธิ์แก้ข้อมูลสินค้า (ส่งผลนับได้อย่างเดียว)");
        else {
          if (Object.keys(skuPatch).length) {
            const err = await patchJson(`/api/master-v2/skus/${sku.id}`, skuPatch);
            if (err) salesErr.push(err); else salesChanged += Object.keys(skuPatch).length;
          }
          if (Object.keys(parentPatch).length) {
            if (!sku.parent_sku_id) salesErr.push("SKU นี้ยังไม่มีรุ่นแม่ — บันทึกขนาดไม่ได้");
            else { const err = await patchJson(`/api/master-v2/parent-skus/${sku.parent_sku_id}`, parentPatch); if (err) salesErr.push(`ขนาด: ${err}`); else salesChanged += Object.keys(parentPatch).length; }
          }
        }
        const prim = allPhotos.find((p) => p.id === primaryId);
        if (prim?.attachmentId && primaryId !== origPrimaryId) {
          const res = await apiFetch(`/api/attachments/${prim.attachmentId}`, { method: "PATCH" }).catch(() => null);
          if (!res?.ok) salesErr.push("ตั้งรูปหลักไม่สำเร็จ"); else setOrigPrimaryId(primaryId);
        }
      } else if (cur.item) {
        const ch = changedFields(orig, form);
        const imgs = allPhotos.filter((p) => p.status === "done" && p.key).map((p) => ({ key: p.key as string, primary: p.id === primaryId }));
        const imgsChanged = done.size > 0 || primaryId !== origPrimaryId;
        const npCh = JSON.stringify(np) !== JSON.stringify(npOrig) ? 1 : 0;
        if (Object.keys(ch).length || imgsChanged || npCh) {
          try {
            const j = await post({ action: "save_new_item", item: { id: cur.item.id, name: form.name.trim(), data: newItemData(form, cur.scannedCode, np), images: imgs } });
            setTarget({ kind: "new", item: j.item as CountNewItem, scannedCode: cur.scannedCode });
            salesChanged = Object.keys(ch).length + npCh; setOrigPrimaryId(primaryId); setNpOrig(np);
          } catch (e) { salesErr.push(e instanceof Error ? e.message : "บันทึกข้อมูลสินค้าใหม่ไม่สำเร็จ"); }
        }
      }
      if (salesErr.length) { r.sales = "fail"; r.salesMsg = salesErr.join(" · "); }
      else { r.sales = salesChanged ? "ok" : "skip"; r.salesMsg = salesChanged ? `เปลี่ยน ${salesChanged} ช่อง` : "ไม่มีช่องที่เปลี่ยน"; setOrig(form); }

      if (!pend.length) r.photos = "skip";
      else if (cur.kind === "sku" && !canEditPhotos()) { r.photos = "fail"; r.photosMsg = "คุณไม่มีสิทธิ์อัปโหลดรูป"; }
      else if (failN) { r.photos = "fail"; r.photosMsg = `${failN} จาก ${pend.length} รูปส่งไม่สำเร็จ`; }
      else { r.photos = "ok"; r.photosMsg = `ส่ง ${pend.length} รูปแล้ว`; }

      setResult(r);
      await reload();
      const allOk = r.count === "ok" && r.sales !== "fail" && r.photos !== "fail";
      if (allOk) {
        toast.success(`บันทึกแล้ว · ${cur.kind === "sku" ? cur.sku.code : cur.item?.temp_code ?? ""} = ${fmt(qtyNum as number)} ที่ ${binLabel(loc)}`);
        // ข้อเสนอ 1: ล้างแค่สินค้า · รอบ/คลัง/ช่องค้างไว้ · สแกนตัวถัดไปได้เลย
        if (cur.kind === "new") { saveSticky(np); setLastNp(cloneForNewColor(np)); }
        resetItem();
      } else {
        feedback(false);
        toast.warning("บางส่วนยังไม่สำเร็จ — ข้อมูลยังอยู่ในฟอร์ม กด \"ลองใหม่เฉพาะส่วนที่พลาด\"");
      }
    } finally { setSaving(false); }
  };
  // ── รายการที่บันทึกแล้ว (รายการ/แก้/Parent/ต้องเติม อยู่ใน count-saved-panel) — โหลดสินค้าใหม่กลับขึ้นฟอร์มนับ ──
  const openRow = (row: SavedRow) => guard(() => {
    const l = row.line;
    if (l.location_code) { setOffMap(false); setBinText(l.location_code); } else setOffMap(true);
    const at = l.location_code ?? null;
    if (row.kind === "sku" && l.product_id) void loadSku(l.product_id, { qtyFrom: l.counted_qty, atLoc: at });
    else { const n = newItems.find((x) => x.id === l.new_item_id) ?? null; loadNewItem(n, { qtyFrom: l.counted_qty, atLoc: at }); }
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  const deleteNewItem = async () => {
    if (target?.kind !== "new" || !target.item) return;
    const it = target.item;
    try {
      await post({ action: "delete_new_item", id: it.id });
      setDelNewItem(false); resetItem(); await reload();
      toast.undo(`ลบสินค้าใหม่ ${it.temp_code} แล้ว`, async () => { await post({ action: "restore_new_item", id: it.id }); await reload(); toast.success("คืนสินค้าใหม่แล้ว"); });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); setDelNewItem(false); }
  };

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const salesLocked = target?.kind === "sku" && !canEditProduct;
  const hasFail = result.count === "fail" || result.sales === "fail" || result.photos === "fail";
  const inputCls = "h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-500";

  return (
    <div className="space-y-3">
      {/* ช่องเก็บ */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[200px] flex-1">
            <span className="text-xs text-slate-500">ช่องเก็บ (รหัสจากผังคลัง 3D เช่น A-2F-A-03-2-1)</span>
            <input value={offMap ? "" : binText} disabled={offMap || locked} placeholder={offMap ? "ยังไม่มีบนผัง" : "สแกนหรือพิมพ์รหัสช่อง"}
              onChange={(e) => setBinText(e.target.value)} onBlur={() => setBinText((b) => normBin(b) ?? "")}
              className={`${inputCls} mt-1 font-mono`} />
          </label>
          <button type="button" disabled={locked} onClick={() => setOffMap((v) => !v)}
            className={`h-10 rounded-lg border px-3 text-sm ${offMap ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            {offMap ? <><Icon name="check" /> ยังไม่มีบนผัง</> : "ยังไม่มีบนผัง"}
          </button>
          <button type="button" disabled={locked} onClick={() => setMapOpen(true)}
            className="h-10 inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50">
            <Icon name="map-pin" /> เลือกจากคลัง 3D
          </button>
          <button type="button" disabled={locked || nextBusy} onClick={() => void goNextBin()} title="ไปช่องถัดไปที่ยังไม่มีใครนับ"
            className="h-10 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            <Icon name="arrow-right" /> ช่องถัดไป
          </button>
          <a href={loc ? layoutBinHref(loc, session.id) : `/inventory/layout?count=${encodeURIComponent(session.id)}`} className="h-10 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">
            <Icon name="map" /> ดูบนผัง
          </a>
        </div>
        {mapOpen && (
          <WarehouseBinPickerModal open onClose={() => setMapOpen(false)} onPick={takeBin} warehouseId={session.warehouse_id}
            countLines={lines} currentCode={loc} suggestEmpty={target?.kind === "new"} imageOf={skuImageOf} />
        )}
      </div>

      {locked && <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">รอบนี้{session.status === "applied" ? "ปรับสต๊อกแล้ว" : "ถูกยกเลิก"} — ดูผลได้อย่างเดียว</div>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {/* สแกน / ค้น */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
            <span className="text-xs font-medium text-slate-600">สแกนบาร์โค้ด หรือค้นหา SKU (สแกนตัวเดิมซ้ำ = +1)</span>
            <div className="mt-1"><ScanInput onScan={(c) => void onScan(c)} allowTypedRepeat scanGun paused={!!pendingSwitch || locked} placeholder="ยิงบาร์โค้ด หรือพิมพ์รหัสแล้วกด Enter" /></div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="min-w-[200px] flex-1"><SkuPicker key={pickerKey} value={null} disabled={locked} placeholder="หรือค้นหาจากชื่อ / รหัส…" onChange={(v) => { if (v) guard(() => { void loadSku(v.id); }); }} /></div>
              <button type="button" disabled={locked} onClick={() => guard(() => loadNewItem(null, { scannedCode: notFound ?? undefined }))}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="plus" /> เพิ่มสินค้าใหม่</button>
              {lastNp && <button type="button" disabled={locked} title="ใช้ค่าชิ้นล่าสุด (ประเภท ขนาด ร้าน แท็ก…) ล้างสีและรหัสให้ใส่ใหม่" onClick={() => guard(() => loadNewItem(null, { draft: lastNp }))}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="copy" /> อีกชิ้นแบบเดิม เปลี่ยนสี</button>}
            </div>
            {notFound && (
              <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                ไม่พบรหัส <b className="font-mono">{notFound}</b> — ตรวจรหัสอีกครั้ง ถ้าเป็นของใหม่จริงกด &ldquo;เพิ่มสินค้าใหม่&rdquo;
              </div>
            )}
            {loadingItem && <div className="mt-2 text-sm text-slate-500">กำลังโหลดสินค้า…</div>}
            {target && (
              <div className="mt-3 flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  {(() => { const p = photos.find((x) => x.id === primaryId) ?? photos[0]; return p ? <img src={p.url} alt="" className="h-full w-full object-cover" /> : null; })()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-800">{form.name || (target.kind === "new" ? "สินค้าใหม่ (ยังไม่มีชื่อ)" : "")}</div>
                  <div className="font-mono text-xs text-slate-500">
                    {target.kind === "sku" ? target.sku.code : target.item?.temp_code ?? "รหัสชั่วคราวจะได้ตอนบันทึก"}
                    {target.kind === "new" && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[11px] text-slate-600">รอสร้าง SKU</span>}
                  </div>
                </div>
                <button type="button" onClick={() => guard(resetItem)} className="text-xs text-slate-500 hover:text-slate-700">ล้าง</button>
              </div>
            )}
          </div>

          {target && (
            <>
              {/* ข้อเสนอ 4: นับไว้ช่องอื่นแล้ว */}
              {summary && summary.others.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <Icon name="alert-triangle" /> สินค้านี้นับไว้แล้วที่ {summary.others.map((o) => `${binLabel(o.location_code)} (${fmt(Number(o.counted_qty))})`).join(" · ")} — ถ้าเป็นของคนละช่องจริงก็นับต่อได้ ผลต่างคิดรวมทุกช่อง
                </div>
              )}
              {/* จำนวน */}
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="grid grid-cols-3 items-center gap-2 text-center">
                  <div><div className="text-[11px] text-slate-500">ยอดในระบบ</div><div className="text-xl font-semibold tabular-nums text-slate-700">{target.kind === "new" ? "—" : fmt(summary?.systemQty ?? 0)}</div></div>
                  <div>
                    <div className="text-[11px] text-slate-500">นับได้ (ช่องนี้)</div>
                    <div className="mt-0.5 flex items-center justify-center gap-1">
                      <button type="button" disabled={locked} onClick={() => { setQty((q) => String(Math.max(0, Number(numOrNull(q) ?? 0) - 1))); countKeyRef.current = null; }} className="h-10 w-10 rounded-lg border border-slate-300 text-lg" aria-label="ลบ 1">−</button>
                      <input inputMode="decimal" value={qty} disabled={locked} onChange={(e) => { setQty(e.target.value); countKeyRef.current = null; }}
                        className={`h-10 w-16 rounded-lg border px-1 text-center text-lg tabular-nums outline-none ${qty !== "" && !qtyValid ? "border-red-400" : "border-slate-300"}`} />
                      <button type="button" disabled={locked} onClick={() => { setQty((q) => String(Number(numOrNull(q) ?? 0) + 1)); countKeyRef.current = null; }} className="h-10 w-10 rounded-lg border border-emerald-300 text-lg text-emerald-700" aria-label="เพิ่ม 1">+</button>
                    </div>
                  </div>
                  <div><div className="text-[11px] text-slate-500">ผลต่าง</div>
                    <div className={`text-xl font-semibold tabular-nums ${diff == null || target.kind === "new" ? "text-slate-300" : diff === 0 ? "text-slate-500" : diff > 0 ? "text-emerald-600" : "text-red-600"}`}>
                      {diff == null || target.kind === "new" ? "—" : diff > 0 ? `+${fmt(diff)}` : fmt(diff)}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  ผลต่าง = นับรวมทุกช่อง − ยอดในระบบตอนเปิดรอบ · ช่องอื่นรวม {fmt(summary?.otherTotal ?? 0)}
                  {here?.counted_qty != null && <> · ช่องนี้เคยบันทึก {fmt(Number(here.counted_qty))} (บันทึกใหม่ = แทนค่าเดิม)</>}
                </p>
              </div>

              {/* รูป */}
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-2 text-xs text-slate-500">รูปสินค้า (ย่อก่อนส่ง · แตะดาวเลือกรูปหลัก · ส่งตอนกดบันทึก)</div>
                <div className="flex flex-wrap gap-2">
                  {photos.map((p) => (
                    <div key={p.id} className={`relative h-20 w-20 overflow-hidden rounded-lg border-2 ${p.id === primaryId ? "border-blue-500" : p.status === "failed" ? "border-red-400 border-dashed" : "border-transparent"}`}>
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                      <button type="button" onClick={() => setPrimaryId(p.id)} title="ตั้งเป็นรูปหลัก" className="absolute left-1 top-1 rounded bg-white/90 px-1 text-xs">
                        <Icon name="star" className={p.id === primaryId ? "text-amber-500" : "text-slate-400"} />
                      </button>
                      {p.status !== "done" && (
                        <button type="button" onClick={() => removePhoto(p)} title="เอารูปนี้ออก" className="absolute right-1 top-1 rounded bg-white/90 px-1 text-xs text-slate-600"><Icon name="x" /></button>
                      )}
                      {p.status === "uploading" && <div className="absolute inset-x-0 bottom-0 bg-blue-600/80 py-0.5 text-center text-[10px] text-white">กำลังส่ง…</div>}
                      {p.status === "new" && <div className="absolute inset-x-0 bottom-0 bg-slate-700/70 py-0.5 text-center text-[10px] text-white">รอส่ง</div>}
                      {p.status === "failed" && <div title={p.error} className="absolute inset-x-0 bottom-0 bg-red-600/85 py-0.5 text-center text-[10px] text-white">ส่งไม่สำเร็จ</div>}
                    </div>
                  ))}
                  <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500 hover:bg-slate-50">
                    <Icon name="photo-plus" size="1.4em" /> เลือกรูป
                    <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void addFiles(fs); }} />
                  </label>
                </div>
                <PhotoCapture onFiles={(fs) => addFiles(fs)} maxSide={1600} size="sm" className="mt-2" />
              </div>
            </>
          )}
        </div>

        {target?.kind === "new" && (
          <div className="space-y-3">
            {/* ข้อมูลสินค้า (สินค้าใหม่) — ป๊อปอัปกลางจอ ฟอร์มเดียวกับ "แก้ไข" (session 2 · new-product-form.tsx) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-700">{form.name || "สินค้าใหม่ (ยังไม่มีชื่อ)"}</div>
                  <div className="mt-0.5 text-[12px] text-slate-500"><span className="font-mono">{np.sku_code || target.item?.temp_code || "ยังไม่มีรหัส"}</span>{np.type_name ? ` · ${np.type_name}` : ""}{np.color ? ` · ${np.color}` : ""}</div>
                  <div className="mt-1 text-[11px] text-amber-700">รอตรวจสอบ · เก็บไว้กับรหัสชั่วคราวจนหัวหน้าอนุมัติ</div>
                </div>
                <button type="button" disabled={locked} onClick={() => setNpOpen(true)} className="h-9 shrink-0 rounded-lg border border-blue-200 px-3 text-sm text-blue-700 hover:bg-blue-50"><Icon name="pencil" /> ข้อมูลสินค้า</button>
              </div>
              {target.item && !locked && (
                <button type="button" onClick={() => setDelNewItem(true)} className="mt-3 text-xs text-red-600 hover:underline"><Icon name="trash" /> ลบสินค้าใหม่นี้ (ผลนับของมันจะถูกเอาออก · ย้อนกลับได้)</button>
              )}
            </div>
            {npOpen && (
              <ProductFormModal mode={target.item ? "new-saved" : "new"} title={target.item ? `ข้อมูลสินค้า · ${target.item.temp_code ?? ""}` : "เพิ่มสินค้าใหม่"}
                initial={{ draft: np, name: form.name, parent: null }} lockParent parentHint="ตั้ง Parent ได้ที่ปุ่มแก้ไขในรายการที่บันทึกแล้ว"
                itemId={target.item?.id ?? null} tempCode={target.item?.temp_code ?? null} qty={qtyNum} disabled={locked}
                saveLabel="ใช้ข้อมูลนี้"
                images={{
                  list: photos.map((p) => ({ id: p.id, url: p.url, primary: p.id === primaryId, removable: p.status !== "done",
                    tone: p.status === "failed" ? "fail" as const : p.status === "new" ? "new" as const : undefined,
                    badge: p.status === "uploading" ? "กำลังส่ง…" : p.status === "new" ? "รอส่ง" : p.status === "failed" ? "ส่งไม่สำเร็จ" : undefined })),
                  onAdd: (fs) => void addFiles(fs), onRemove: (id) => { const ph = photos.find((x) => x.id === id); if (ph) removePhoto(ph); }, onPrimary: setPrimaryId,
                  note: "รูปส่งตอนกดบันทึกผลนับ",
                }}
                shelf={lines.filter((l) => (l.location_code ?? null) === loc && l.counted_qty != null && (l.product_id || l.new_item_id !== target.item?.id)).map((l) => {
                  if (l.product_id) { const k = skus.find((x) => x.id === l.product_id); return { kind: "sku" as const, id: l.product_id, code: k?.code ?? "", name: k?.name_th ?? null }; }
                  const n = newItems.find((x) => x.id === l.new_item_id);
                  return { kind: "new" as const, id: String(l.new_item_id), code: n?.temp_code ?? "", name: n?.name ?? null, data: (n?.data ?? null) as Record<string, unknown> | null };
                })}
                onSave={(v) => { setNp(v.draft); setForm((f) => ({ ...f, name: v.name })); setNpOpen(false); toast.info("ใส่ข้อมูลสินค้าแล้ว — กรอกจำนวนแล้วกดบันทึกผลนับ"); }}
                onClose={() => setNpOpen(false)}
                onOpenSku={(id) => { setNpOpen(false); guard(() => { void loadSku(id); }); }}
                onOpenNewItem={(id) => { const n = newItems.find((x) => x.id === id); setNpOpen(false); if (n) guard(() => loadNewItem(n)); else toast.info("สินค้าใหม่ตัวนั้นอยู่รอบนับอื่น"); }}
                onApproved={() => { setNpOpen(false); resetItem(); void reload(); }} />
            )}
          </div>
        )}
        {target?.kind === "sku" && (
          <div className="space-y-3">
            {/* ข้อมูลสินค้า — มือถือพับได้ (ข้อเสนอ 2) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <button type="button" onClick={() => setSalesOpen((v) => !v)} className="flex w-full items-center justify-between text-left lg:pointer-events-none">
                <span className="text-sm font-medium text-slate-700">ข้อมูลสินค้า <span className="text-[11px] font-normal text-slate-400">ดึงค่าเดิมมาให้แล้ว</span></span>
                <span className="text-xs text-slate-400 lg:hidden">{salesOpen ? "พับ" : "เปิด"}</span>
              </button>
              <div className={`${salesOpen ? "" : "hidden"} mt-2 space-y-2 lg:block`}>
                {salesLocked && <div className="rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-500">คุณไม่มีสิทธิ์แก้ข้อมูลสินค้า — ดูได้อย่างเดียว ส่งผลนับได้ตามปกติ</div>}
                <label className="block"><span className="text-xs text-slate-500">ชื่อสินค้า</span>
                  <input value={form.name} onChange={set("name")} disabled={salesLocked || locked} className={`${inputCls} mt-1`} /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="text-xs text-slate-500">ตัวเลือก / สีสินค้า</span><input value={form.color} onChange={set("color")} disabled={salesLocked || locked} className={`${inputCls} mt-1`} /></label>
                  <label className="block"><span className="text-xs text-slate-500">สีอะไหล่</span><input value={form.hardware} onChange={set("hardware")} disabled={salesLocked || locked} placeholder="ทอง / เงิน / รมดำ" className={`${inputCls} mt-1`} /></label>
                </div>
                <div>
                  <span className="text-xs text-slate-500">ขนาด ยาว × สูง × หนา (ซม.) <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">ใช้ร่วมทุกสีของรุ่นนี้</span></span>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <input inputMode="decimal" value={form.sizeL} onChange={set("sizeL")} disabled={salesLocked || locked} placeholder="ยาว" className={inputCls} />
                    <input inputMode="decimal" value={form.sizeH} onChange={set("sizeH")} disabled={salesLocked || locked} placeholder="สูง" className={inputCls} />
                    <input inputMode="decimal" value={form.sizeT} onChange={set("sizeT")} disabled={salesLocked || locked} placeholder="หนา" className={inputCls} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="text-xs text-slate-500">หน่วย</span>
                    <div className="mt-1"><UomPicker value={form.uomId || null} onChange={(v) => setForm((f) => ({ ...f, uomId: v ?? "" }))} disabled={salesLocked || locked} /></div></label>
                  <label className="block"><span className="text-xs text-slate-500">ราคาขาย (บาท)</span><input inputMode="decimal" value={form.price} onChange={set("price")} disabled={salesLocked || locked} className={`${inputCls} mt-1 text-right tabular-nums`} /></label>
                </div>
                <label className="block"><span className="text-xs text-slate-500">รายละเอียด</span>
                  <textarea value={form.description} onChange={set("description")} disabled={salesLocked || locked} rows={3} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400 disabled:bg-slate-50" /></label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ปุ่มเดียว + ผลแยกส่วน */}
      {target && !locked && (
        <div className="sticky bottom-2 z-10 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <button type="button" onClick={() => void save()} disabled={saving}
            className="h-12 w-full rounded-lg bg-blue-600 text-base font-medium text-white hover:bg-blue-700 disabled:opacity-60">
            {saving ? "กำลังบันทึก…" : hasFail ? <><Icon name="refresh" /> ลองใหม่เฉพาะส่วนที่พลาด</> : <><Icon name="device-floppy" /> บันทึกผลนับและข้อมูลสินค้า</>}
          </button>
          {result.count !== "idle" && (
            <div className="mt-2 grid gap-1 text-[13px]">
              <PartLine label="ผลนับ" state={result.count} msg={result.countMsg} />
              <PartLine label="ข้อมูลสินค้า" state={result.sales} msg={result.salesMsg} />
              <PartLine label="รูป" state={result.photos} msg={result.photosMsg} />
            </div>
          )}
        </div>
      )}

      {/* รายการที่บันทึกแล้ว + ต้องเติม + แก้/อัปเดต SKU หลัก/Parent (count-saved-panel · สเปกข้อ 4-5 · ภาคผนวก D) */}
      <CountSavedPanel session={session} lines={lines} newItems={newItems} skus={skus} reload={reload}
        onOpenInStation={(l) => openRow({ line: l, kind: l.product_id ? "sku" : "new" } as SavedRow)} />

      <ConfirmDialog open={!!pendingSwitch} onClose={() => setPendingSwitch(null)}
        onConfirm={() => { const fn = pendingSwitch; setPendingSwitch(null); fn?.(); }}
        title="ยังไม่ได้บันทึกสินค้านี้"
        message="คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการเปลี่ยนไปสินค้าอื่นโดยไม่บันทึกหรือไม่?"
        confirmText="เปลี่ยนโดยไม่บันทึก" cancelText="อยู่ต่อ" variant="danger" />
      <ConfirmDialog open={delNewItem} onClose={() => setDelNewItem(false)} onConfirm={() => void deleteNewItem()}
        title="ลบสินค้าใหม่นี้?" message="สินค้าใหม่และผลนับของมันในรอบนี้จะถูกเอาออก — กดย้อนกลับได้ทันทีหลังลบ หรือให้แอดมินคืนจากประวัติ"
        confirmText="ลบ" variant="danger" />
    </div>
  );
}

function PartLine({ label, state, msg }: { label: string; state: PartState; msg?: string }) {
  if (state === "idle") return null;
  const cls = state === "ok" ? "text-emerald-700" : state === "fail" ? "text-red-600" : "text-slate-500";
  const icon = state === "ok" ? "check" : state === "fail" ? "alert-triangle" : "minus";
  const word = state === "ok" ? "บันทึกแล้ว" : state === "fail" ? "ยังไม่สำเร็จ" : "ไม่มีอะไรต้องส่ง";
  return <div className={cls}><Icon name={icon} /> {label}: {word}{msg ? ` — ${msg}` : ""}</div>;
}

function newItemData(f: Form, scannedCode?: string, np?: NpDraft): Record<string, unknown> {
  return {
    color: f.color.trim() || null, hardware: f.hardware.trim() || null,
    size_l: numOrNull(f.sizeL), size_h: numOrNull(f.sizeH), size_t: numOrNull(f.sizeT),
    uom_id: f.uomId || null, price: numOrNull(f.price), description: f.description.trim() || null,
    ...(scannedCode ? { scanned_code: scannedCode } : {}),
    ...(np ? draftToData(np) : {}),   // ฟอร์มสินค้าใหม่ (ทับช่องเดิมที่ชื่อซ้ำ: color/size_l/uom_id/price)
  };
}

async function patchJson(url: string, body: Record<string, unknown>): Promise<string | null> {
  try {
    const res = await apiFetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) return j.error || `บันทึกไม่สำเร็จ (${res.status})`;
    if (Array.isArray(j.skipped_no_permission) && j.skipped_no_permission.length) return `ไม่มีสิทธิ์แก้: ${j.skipped_no_permission.join(", ")}`;
    return null;
  } catch { return "เน็ตหลุด — ลองใหม่"; }
}
