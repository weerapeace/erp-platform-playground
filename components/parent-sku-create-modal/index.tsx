"use client";

/**
 * ParentSkuCreateModal (ของกลาง) — ป๊อป "＋ เพิ่ม Parent SKU"
 * บันทึกผ่าน POST /api/master-v2/parent-skus (ด่านสิทธิ์ products.create + audit log ฝั่ง server)
 * onCreated ได้ Parent ตัวที่สร้าง (id/รหัส/ชื่อ/รูป) → ผู้เรียกเอาไปผูกต่อได้ เช่น ผูกเข้างาน Creative
 * ใช้ที่: หน้า SKU (แท็บเลือกดูตามแท็ก) · กล่อง Parent SKU ใน drawer งาน
 *
 * รอบปรับใหญ่ (เจ้าของขอ 2026-11-25):
 *   • สลับภาษาทั้งป๊อป ไทย / EN / ไทย|EN (จำต่อคน · useUserPref)
 *   • รหัส: พิมพ์ตัวหน้า (CVB) → บอกเลขล่าสุด + ปุ่ม "ใช้ CVB17 (ถัดไป)" · ซ้ำ = กรอบแดง สร้างไม่ได้ · ข้ามเลข = เตือน
 *     (ตัวเช็กกลาง GET /api/design-sheets/parent-sku-check — ตัวเดียวกับใบออกแบบ/Wizard SKU)
 *   • แบรนด์: ปุ่มแบรนด์ที่ใช้ล่าสุด (จำต่อคน) + dropdown แบรนด์อื่น
 *   • หมวดกลางสำหรับลงขาย (CentralCategoryPicker) แทนหมวดสินค้าเดิม · หมวดสินค้าเดิม (product_family) เดาจากหมวดกลางให้
 *   • ช่วยตั้งชื่อ: คอลเลกชัน · ชนิด · วัสดุ (หลายข้อ) · จุดเด่น (หลายข้อ) เป็น dropdown ค้นหาได้ (SearchableSelect)
 *     → ต่อเป็นชื่อไทย + ชื่อ EN (lib/parent-name-builder) แก้ต่อเองได้ · ชิ้นที่ยังไม่มีคำ EN มีปุ่มแปลให้
 *   • ⚙ ตั้งค่ารายการจุดเด่น (คลังประโยคกลาง product_highlight_items — ตัวเดียวกับป๊อป AI/รายละเอียดติ๊ก) แก้ไทย+EN · เรียง · ลบ · ย้อนกลับได้
 *   • เอาชื่อรุ่นก่อน (ตัวหน้าเดียวกัน) มาแก้ · เตือนชื่อซ้ำ
 *   • คอลเลกชัน/วัสดุ/จุดเด่นที่เลือก บันทึกลงรุ่นด้วย (collection_id · materials · highlights)
 *
 * รอบ 2026-12-03 (เจ้าของขอ):
 *   • ตั้งชื่อ 2 โหมด สลับได้ (จำต่อคน parent_create_name_mode):
 *       "old"  = เลือกจากรุ่นเก่า — รุ่นตัวหน้าเดียวกันขึ้นก่อน + ค้นทุกรุ่น (ParentSkuPicker กลาง) → เอาชื่อไทย/EN มา
 *                เปลี่ยนแค่คอลเลกชัน (swapWordInName) + รหัส (swapCodeInName) แล้วแก้ต่อได้ · ไม่ดึงหมวด/วัสดุ/จุดเด่น
 *       "parts" = ช่วยตั้งชื่อแบบเดิม (คอลเลกชัน/ชนิด/วัสดุ/จุดเด่น)
 *   • หมวดกลาง/ชนิด มีชื่ออังกฤษ (platform_central_categories.name_en) — โหมด EN โชว์ EN · แก้ได้ในตัวเลือกหมวด
 *   • ชิปแบรนด์: ที่ฉันใช้ล่าสุด → แล้วเรียงตามจำนวนรุ่นจริงของทั้งทีม (/api/brands?usage=parents)
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { usePermission } from "@/components/auth";
import { SearchableSelect, SearchableMultiSelect } from "@/components/searchable-select";
import { useTickCatalog } from "@/components/tick-list-field";
import { findParentSkuByCode, ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { useUserPref } from "@/lib/use-user-pref";
import { suggestMaterials, type MaterialRow } from "@/lib/product-materials";
import { isPhrase } from "@/lib/detail-snippets";
import { buildParentName, guessFamily, swapCodeInName, swapWordInName, NAME_MAX } from "@/lib/parent-name-builder";
import type { ParentSkuCheck } from "@/app/api/design-sheets/parent-sku-check/route";

const CentralCategoryPicker = dynamic(() => import("@/components/central-category-picker").then((m) => m.CentralCategoryPicker), { ssr: false });

type Lang = "th" | "en" | "both";
type NameMode = "old" | "parts";
type Brand = { id: string; name: string; parent_count?: number; parent_recent?: number };
type Collection = { id: string; name: string; brand_id: string | null; is_active?: boolean | null };
type Cat = { id: string; name: string; name_en?: string | null };
type Hl = { id: string; name: string; name_en?: string | null; kind?: string | null; sort_order?: number | null; is_active?: boolean | null };
/** รุ่นเก่าที่เลือกมาเป็นต้นแบบชื่อ */
type OldRow = { id: string; code: string; name: string; name_en: string | null; image_key: string | null };
type OldSrc = { code: string; th: string; en: string; colWord: string };

const parseLang = (v: unknown): Lang | null => (v === "th" || v === "en" || v === "both" ? v : null);
const parseMode = (v: unknown): NameMode | null => (v === "old" || v === "parts" ? v : null);
const imgUrl = (key: string | null) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}` : null);
/** ชื่อที่ยังไม่ได้ตั้งจริง (เช่น ชื่อ = รหัส "KR62") — ไม่เอามาเป็นต้นแบบ */
const isRealName = (code: string, name: string) => name.replace(/\s+/g, "").toUpperCase() !== code.toUpperCase() && name.trim().length > code.length + 3;
const parseStrList = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 6) : null);

/** แปลหลายคำ ไทย → อังกฤษ ครั้งเดียว (/api/ai/translate) · แปลไม่ได้ = ค่าว่าง */
async function translateEn(texts: string[]): Promise<string[]> {
  if (!texts.length) return [];
  const j = await apiFetch("/api/ai/translate", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texts, to: "en", kind: "labels", place: "product" }) }).then((r) => r.json());
  const out = (j?.data?.translated_list ?? []) as unknown[];
  return texts.map((_, i) => String(out[i] ?? "").trim());
}

export function ParentSkuCreateModal({ onClose, onCreated, defaultBrandId, defaultCode }: {
  onClose: () => void;
  onCreated: (p: ParentSkuPickerValue) => void;
  /** เติมแบรนด์ไว้ก่อน (เช่น แบรนด์ของงาน) — เปลี่ยนได้ */
  defaultBrandId?: string | null;
  defaultCode?: string;
}) {
  const toast = useToast();
  const canEditCatalog = usePermission("products.edit");
  const [lang, setLang] = useUserPref<Lang>("parent_create_lang", "th", parseLang);
  const [recentBrands, setRecentBrands] = useUserPref<string[]>("parent_create_brands", [], parseStrList);
  const [nameMode, setNameMode] = useUserPref<NameMode>("parent_create_name_mode", "old", parseMode);
  const L = (th: string, en: string) => (lang === "en" ? en : lang === "both" ? `${th} · ${en}` : th);
  const showTh = lang !== "en";
  const showEn = lang !== "th";

  // ── ข้อมูลตั้งต้น ──
  const [brands, setBrands] = useState<Brand[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const { data: matRows, revalidate: reloadMats } = useTickCatalog("product_materials");
  const { data: hlRows, revalidate: reloadHls } = useTickCatalog("product_highlight_items");
  const mats = useMemo(() => ((matRows ?? []) as unknown as MaterialRow[]).filter((m) => m.is_active !== false), [matRows]);
  const hls = useMemo(() => ((hlRows ?? []) as unknown as Hl[]).filter((x) => x.is_active !== false && isPhrase(x)), [hlRows]);
  useEffect(() => {
    apiFetch("/api/brands?usage=parents").then((r) => r.json()).then((j) => { if (Array.isArray(j.data)) setBrands(j.data as Brand[]); }).catch(() => {});
    apiFetch("/api/master-v2/collections?limit=1000").then((r) => r.json()).then((j) => { if (Array.isArray(j.data)) setCollections((j.data as Collection[]).filter((c) => c.is_active !== false)); }).catch(() => {});
    apiFetch("/api/platform-central-categories").then((r) => r.json()).then((j) => setCats((j.data ?? []) as Cat[])).catch(() => {});
  }, []);

  // ── ค่าที่กรอก ──
  const [code, setCode] = useState(defaultCode ?? "");
  const [brandId, setBrandId] = useState(defaultBrandId ?? "");
  useEffect(() => { if (!defaultBrandId && !brandId && recentBrands[0]) setBrandId(recentBrands[0]); }, [recentBrands]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [catId, setCatId] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [typeTh, setTypeTh] = useState("");
  const [matIds, setMatIds] = useState<string[]>([]);
  const [hlIds, setHlIds] = useState<string[]>([]);
  const [enMap, setEnMap] = useState<Record<string, string>>({});   // คำ EN ที่แปลเพิ่ม { ไทย: EN }
  const [nameTh, setNameTh] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [touchedTh, setTouchedTh] = useState(false);
  const [touchedEn, setTouchedEn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyTr, setBusyTr] = useState(false);
  const [hlCfgOpen, setHlCfgOpen] = useState(false);

  const brand = brands.find((b) => b.id === brandId) ?? null;
  const cat = cats.find((c) => c.id === catId) ?? null;
  const collection = collections.find((c) => c.id === collectionId) ?? null;
  // เลือกหมวดกลาง → ชนิดตามหมวด (ถ้ายังไม่ได้เลือกชนิดเอง)
  useEffect(() => { if (cat && !typeTh) setTypeTh(cat.name); }, [cat?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── รหัส: เช็กซ้ำ/เลขถัดไป (หน่วง 350ms) ──
  const [check, setCheck] = useState<ParentSkuCheck | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const c = code.trim();
    if (!c) { setCheck(null); return; }
    let off = false;
    setChecking(true);
    const tm = setTimeout(() => {
      apiFetch(`/api/design-sheets/parent-sku-check?code=${encodeURIComponent(c)}`).then((r) => r.json())
        .then((j) => { if (!off) setCheck((j.data ?? null) as ParentSkuCheck | null); })
        .catch(() => { if (!off) setCheck(null); })
        .finally(() => { if (!off) setChecking(false); });
    }, 350);
    return () => { off = true; clearTimeout(tm); };
  }, [code]);
  const codeUp = code.trim().toUpperCase();
  const codeHasNum = /\d$/.test(codeUp);
  const codeExists = !!check?.exists && codeHasNum;

  // ── ชิ้นส่วนชื่อ → ชื่อไทย/EN ──
  const pickedMats = matIds.flatMap((id) => mats.filter((m) => m.id === id));
  const pickedHls = hlIds.flatMap((id) => hls.filter((h) => h.id === id));
  const enOf = (th: string, own?: string | null) => (own?.trim() || enMap[th] || "").trim();
  const catEnByName = useMemo(() => new Map(cats.map((c) => [c.name, c.name_en ?? ""])), [cats]);
  const typeEn = typeTh ? enOf(typeTh, catEnByName.get(typeTh)) : "";
  const missingEn = [
    ...(typeTh && !typeEn ? [typeTh] : []),
    ...pickedMats.filter((m) => !enOf(m.name, m.name_en)).map((m) => m.name),
    ...pickedHls.filter((h) => !enOf(h.name, h.name_en)).map((h) => h.name),
  ];
  const partsTh = buildParentName({ brand: brand?.name, collection: collection?.name, type: typeTh, materials: pickedMats.map((m) => m.name), highlights: pickedHls.map((h) => h.name), code: codeUp });
  const partsEn = buildParentName({
    brand: brand?.name, collection: collection?.name, type: typeEn,
    materials: pickedMats.map((m) => enOf(m.name, m.name_en)).filter(Boolean), highlights: pickedHls.map((h) => enOf(h.name, h.name_en)).filter(Boolean), code: codeUp,
  }, "en");

  // ── โหมด "เลือกจากรุ่นเก่า": ชื่อรุ่นเก่า → เปลี่ยนคอลเลกชัน + รหัส ──
  const [oldSrc, setOldSrc] = useState<OldSrc | null>(null);
  const [oldColWord, setOldColWord] = useState("");
  const [oldList, setOldList] = useState<OldRow[]>([]);
  const [oldLoading, setOldLoading] = useState(false);
  const [oldPickId, setOldPickId] = useState<string | null>(null);
  const codePrefix = codeUp.replace(/\d+$/, "");
  useEffect(() => {   // รุ่นตัวหน้าเดียวกัน (มีชื่อจริง) ล่าสุด 8 ตัว
    if (nameMode !== "old" || codePrefix.length < 1) { setOldList([]); return; }
    let off = false;
    setOldLoading(true);
    const tm = setTimeout(() => {
      apiFetch(`/api/pickers/parent-skus?${new URLSearchParams({ search: codePrefix, limit: "60" })}`).then((r) => r.json())
        .then((j) => {
          if (off) return;
          const num = (c: string) => Number(c.match(/(\d+)$/)?.[1] ?? -1);
          const rows = ((j.data ?? []) as OldRow[])
            .filter((r) => r.code.toUpperCase().startsWith(codePrefix) && /^\d+$/.test(r.code.slice(codePrefix.length)) && isRealName(r.code, r.name))
            .sort((a, b) => num(b.code) - num(a.code)).slice(0, 8);
          setOldList(rows);
        }).catch(() => { if (!off) setOldList([]); })
        .finally(() => { if (!off) setOldLoading(false); });
    }, 350);
    return () => { off = true; clearTimeout(tm); };
  }, [nameMode, codePrefix]);
  const pickOld = async (id: string) => {
    setOldPickId(id);
    try {
      const j = await apiFetch(`/api/master-v2/parent-skus/${encodeURIComponent(id)}`).then((r) => r.json());
      const row = (j.data ?? {}) as Record<string, unknown>;
      const s = (k: string) => (typeof row[k] === "string" ? (row[k] as string) : "");
      const colName = collections.find((c) => c.id === s("collection_id"))?.name ?? "";
      setOldSrc({ code: s("code"), th: s("name_th"), en: s("name_en"), colWord: colName });
      setOldColWord(colName);
      if (!codeHasNum && check?.suggested) setCode(check.suggested);
      setTouchedTh(false); setTouchedEn(false);
    } catch { toast.error(L("ดึงชื่อรุ่นนี้ไม่สำเร็จ", "Couldn't load this model")); setOldPickId(null); }
  };
  const oldTarget = codeHasNum ? codeUp : check?.suggested ?? codeUp;
  const fromOld = (src: string) => {
    if (!oldSrc || !src) return { name: "", found: true };
    const withCode = swapCodeInName(src, oldSrc.code, oldTarget);
    return collection?.name ? swapWordInName(withCode, oldColWord, collection.name) : { name: withCode, found: true };
  };
  const oldTh = fromOld(oldSrc?.th ?? "");
  const oldEn = fromOld(oldSrc?.en ?? "");
  const useOld = nameMode === "old" && !!oldSrc;
  const builtTh = useOld ? oldTh.name : partsTh;
  const builtEn = useOld ? oldEn.name : partsEn;
  useEffect(() => { if (!touchedTh) setNameTh(builtTh); }, [builtTh, touchedTh]);
  useEffect(() => { if (!touchedEn) setNameEn(builtEn); }, [builtEn, touchedEn]);
  const translateMissing = async () => {
    if (!missingEn.length) return;
    setBusyTr(true);
    try {
      const out = await translateEn(missingEn);
      setEnMap((p) => ({ ...p, ...Object.fromEntries(missingEn.map((th, i) => [th, out[i]]).filter(([, en]) => en)) }));
    } catch { toast.error(L("แปลไม่สำเร็จ", "Translate failed")); }
    finally { setBusyTr(false); }
  };

  // ── เตือนชื่อซ้ำ (หน่วง 500ms) ──
  const [dupName, setDupName] = useState<string | null>(null);
  useEffect(() => {
    const n = nameTh.trim();
    if (n.length < 6) { setDupName(null); return; }
    let off = false;
    const tm = setTimeout(() => {
      apiFetch(`/api/master-v2/parent-skus?${new URLSearchParams({ search: n.slice(0, 80), limit: "5" })}`).then((r) => r.json())
        .then((j) => {
          if (off) return;
          const hit = ((j.data ?? []) as { code?: string; name_th?: string }[]).find((x) => String(x.name_th ?? "").trim().toLowerCase() === n.toLowerCase());
          setDupName(hit ? String(hit.code ?? "") : null);
        }).catch(() => {});
    }, 500);
    return () => { off = true; clearTimeout(tm); };
  }, [nameTh]);

  // ── เอาชื่อรุ่นก่อน (ตัวหน้าเดียวกัน) มาแก้ ──
  const prevCode = check?.latest && check.latest.toUpperCase() !== codeUp ? check.latest : null;
  const copyPrev = async () => {
    if (!prevCode) return;
    try {
      const p = await findParentSkuByCode(prevCode);
      if (!p?.id) throw new Error(L("ไม่พบรุ่นก่อน", "Previous model not found"));
      const j = await apiFetch(`/api/master-v2/parent-skus/${encodeURIComponent(p.id)}`).then((r) => r.json());
      const row = (j.data ?? {}) as Record<string, unknown>;
      const s = (k: string) => (typeof row[k] === "string" ? (row[k] as string) : "");
      if (s("brand_id")) setBrandId(s("brand_id"));
      if (s("platform_category_id")) setCatId(s("platform_category_id"));
      if (s("collection_id")) setCollectionId(s("collection_id"));
      if (s("materials")) setMatIds(suggestMaterials(s("materials"), mats).map((m) => m.id));
      const hl = Array.isArray(row.highlights) ? (row.highlights as { id?: string }[]).map((x) => String(x?.id ?? "")).filter((id) => hls.some((h) => h.id === id)) : [];
      if (hl.length) setHlIds(hl);
      const target = codeHasNum ? codeUp : check?.suggested ?? codeUp;
      if (!codeHasNum && check?.suggested) setCode(check.suggested);
      if (s("name_th")) { setNameTh(swapCodeInName(s("name_th"), prevCode, target)); setTouchedTh(true); }
      if (s("name_en")) { setNameEn(swapCodeInName(s("name_en"), prevCode, target)); setTouchedEn(true); }
      toast.success(L(`ดึงชื่อ ${prevCode} มาแล้ว — แก้ต่อได้เลย`, `Copied ${prevCode} — edit as needed`));
    } catch (e) { toast.error(e instanceof Error ? e.message : L("ดึงไม่สำเร็จ", "Couldn't copy")); }
  };

  // ── เพิ่มรายการใหม่จาก dropdown ──
  const createRow = async (entity: string, body: Record<string, unknown>): Promise<string | null> => {
    try {
      const r = await apiFetch(`/api/master-v2/${entity}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok || j.error || !j.data?.id) throw new Error(j.error || L("เพิ่มไม่สำเร็จ", "Couldn't add"));
      return String(j.data.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : L("เพิ่มไม่สำเร็จ", "Couldn't add")); return null; }
  };
  const addCollection = async (q: string) => {
    const name = q.trim(); if (!name) return;
    const id = await createRow("collections", { name, brand_id: brandId || null, is_active: true });
    if (id) { setCollections((p) => [...p, { id, name, brand_id: brandId || null }]); setCollectionId(id); }
  };
  const addMaterial = async (q: string) => {
    const name = q.trim(); if (!name) return;
    const id = await createRow("product_materials", { name, sort_order: 500, is_active: true });
    if (id) { await reloadMats(true); setMatIds((p) => [...p, id]); }
  };
  const addHighlight = async (q: string) => {
    const name = q.trim(); if (!name) return;
    const id = await createRow("product_highlight_items", { name, kind: "phrase", sort_order: 500, is_active: true });
    if (id) { await reloadHls(true); setHlIds((p) => [...p, id]); }
  };

  // ── บันทึก ──
  const save = async () => {
    if (!codeUp) { toast.error(L("กรอกรหัส Parent SKU", "Enter the Parent SKU code")); return; }
    if (codeExists) { toast.error(L(`รหัส ${codeUp} มีแล้ว`, `${codeUp} already exists`)); return; }
    if (!nameTh.trim()) { toast.error(L("กรอกชื่อสินค้า (ไทย)", "Enter the Thai product name")); return; }
    if (!catId) { toast.error(L("เลือกหมวดกลางสำหรับลงขายก่อน", "Pick a central listing category first")); return; }
    setSaving(true);
    try {
      const res = await apiFetch("/api/master-v2/parent-skus", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: codeUp, name_th: nameTh.trim(), name_en: nameEn.trim() || null, brand_id: brandId || null,
          product_family: guessFamily(cat?.name || typeTh), platform_category_id: catId,
          collection_id: collectionId || null,
          materials: pickedMats.length ? pickedMats.map((m) => m.name).join(", ") : null,
          highlights: pickedHls.length ? pickedHls.map((h) => ({ id: h.id })) : null,
          is_active: true,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || L("สร้างไม่สำเร็จ", "Couldn't create"));
      const row = (j.data ?? {}) as Record<string, unknown>;
      if (brandId) setRecentBrands([brandId, ...recentBrands.filter((x) => x !== brandId)].slice(0, 4));
      toast.success(L("สร้าง Parent SKU แล้ว", "Parent SKU created"));
      onCreated({ id: String(row.id ?? ""), code: String(row.code ?? codeUp), name: String(row.name_th ?? nameTh.trim()), image_key: (row.cover_image_r2_key as string | null) ?? null });
    } catch (e) { toast.error(e instanceof Error ? e.message : L("สร้างไม่สำเร็จ", "Couldn't create")); }
    finally { setSaving(false); }
  };

  // แบรนด์ปุ่มลัด: ที่ฉันใช้ล่าสุดก่อน แล้วเติมแบรนด์ที่ทั้งทีมสร้างรุ่นบ่อยสุด (180 วัน → ทั้งหมด) ให้ครบ 5
  const byUsage = [...brands].sort((a, b) => (b.parent_recent ?? 0) - (a.parent_recent ?? 0) || (b.parent_count ?? 0) - (a.parent_count ?? 0) || a.name.localeCompare(b.name));
  const brandPills = [...recentBrands.map((id) => brands.find((b) => b.id === id)).filter((b): b is Brand => !!b), ...byUsage]
    .filter((b, i, a) => a.findIndex((x) => x.id === b.id) === i).slice(0, 5);
  const colOpts = collections.filter((c) => !brandId || !c.brand_id || c.brand_id === brandId).map((c) => ({ value: c.id, label: c.name }));
  const typeLabel = (n: string) => (lang === "en" ? catEnByName.get(n) || n : n);
  const typeOpts = [...new Set([...(typeTh ? [typeTh] : []), ...cats.map((c) => c.name)])].map((n) => ({
    value: n, label: typeLabel(n), sub: (lang === "en" ? n : catEnByName.get(n)) || undefined, searchText: `${n} ${catEnByName.get(n) ?? ""}`,
  }));
  const matOpts = mats.map((m) => ({ value: m.id, label: lang === "en" && m.name_en?.trim() ? m.name_en : m.name, sub: (lang === "en" ? m.name : m.name_en) ?? undefined, searchText: `${m.name} ${m.name_en ?? ""} ${m.aliases ?? ""}` }));
  const hlOpts = hls.map((h) => ({ value: h.id, label: lang === "en" && h.name_en?.trim() ? h.name_en : h.name, sub: (lang === "en" ? h.name : h.name_en) ?? undefined, searchText: `${h.name} ${h.name_en ?? ""}` }));

  const label = "text-xs text-slate-500";
  const counter = (s: string) => <span className={`text-[11px] ${s.length > NAME_MAX ? "text-rose-600" : "text-slate-400"}`}>{s.length}/{NAME_MAX}</span>;
  return (
    <ERPModal open onClose={() => !saving && onClose()} size="md" title={L("＋ เพิ่ม Parent SKU", "＋ Add Parent SKU")}
      footer={<div className="flex justify-end gap-2 w-full">
        <button onClick={() => !saving && onClose()} disabled={saving} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 max-sm:flex-1">{L("ยกเลิก", "Cancel")}</button>
        <button onClick={save} disabled={saving || codeExists} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 max-sm:flex-1">{saving ? L("กำลังสร้าง…", "Creating…") : L("สร้าง", "Create")}</button>
      </div>}>
      {/* สลับภาษาทั้งป๊อป (จำต่อคน) */}
      <div className="flex justify-end mb-2">
        <span className="inline-flex overflow-hidden rounded-lg border border-indigo-200 text-[12px]" data-parent-create-lang>
          {(["th", "en", "both"] as Lang[]).map((k) => (
            <button key={k} type="button" onClick={() => setLang(k)} className={`h-7 px-2.5 ${k !== "th" ? "border-l border-indigo-200" : ""} ${lang === k ? "bg-indigo-600 text-white" : "bg-white text-indigo-700 hover:bg-indigo-50"}`}>
              {k === "th" ? "ไทย" : k === "en" ? "EN" : "ไทย | EN"}
            </button>
          ))}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* รหัส */}
        <label className="block"><span className={label}>{L("รหัส Parent SKU", "Parent SKU code")} *</span>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={L("พิมพ์ตัวหน้า เช่น CVB", "Type the prefix, e.g. CVB")}
            className={`mt-0.5 w-full h-9 px-2 text-sm font-mono border rounded-lg ${codeExists ? "border-rose-400 bg-rose-50/40" : "border-slate-200"}`} data-parent-create-code />
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px]" data-parent-code-hint>
            {checking && <span className="text-slate-400">{L("กำลังเช็ก…", "Checking…")}</span>}
            {!checking && codeExists && <span className="text-rose-600">✕ {L(`${codeUp} มีแล้ว`, `${codeUp} already exists`)}</span>}
            {!checking && !codeExists && codeHasNum && check?.skipped && <span className="text-amber-600">⚠ {L(`ข้ามเลข (ล่าสุด ${check.latest})`, `Skipped numbers (latest ${check.latest})`)}</span>}
            {!checking && !codeExists && codeHasNum && check && !check.skipped && <span className="text-emerald-700">✓ {L("ใช้ได้", "Available")}{check.latest ? L(` (ล่าสุด ${check.latest})`, ` (latest ${check.latest})`) : ""}</span>}
            {!checking && !codeHasNum && check?.latest && <span className="text-slate-500">{L(`ล่าสุด ${check.latest}`, `Latest ${check.latest}`)}</span>}
            {!checking && check?.suggested && check.suggested !== codeUp && (!codeHasNum || codeExists || check.skipped) && (
              <button type="button" onClick={() => setCode(check.suggested ?? "")} className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-700 hover:bg-indigo-100">
                {L(`ใช้ ${check.suggested} (ถัดไป)`, `Use ${check.suggested} (next)`)}
              </button>
            )}
          </span>
        </label>
        {/* หมวดกลาง — บังคับตอนสร้าง (ใช้เลือกเช็กลิสต์รูปถ่าย + หมวดตอนลงร้าน · lib/create-required) */}
        <div><span className={catId ? label : `${label} !text-red-600`}>{L("หมวดกลางสำหรับลงขาย *", "Central listing category *")}</span>
          <div className="mt-0.5"><CentralCategoryPicker value={catId} onChange={setCatId} showMap={false} lang={lang} placeholder={L("— เลือกหมวดกลาง —", "— Pick a category —")} /></div>
          {cat && lang === "both" && !cat.name_en?.trim() && <p className="text-[11px] text-amber-600 mt-0.5">⚠ ยังไม่มีชื่ออังกฤษของหมวด · No English yet</p>}
          {!catId && <p className="text-[11px] text-red-500 mt-0.5">{L("เลือกก่อนบันทึก · ใช้เลือกเช็กลิสต์รูปถ่ายและหมวดตอนลงร้าน", "Pick before saving · used for the photo checklist and shop categories")}</p>}
        </div>
        {/* แบรนด์ */}
        <div className="sm:col-span-2"><span className={label}>{L("แบรนด์ (ใช้บ่อยขึ้นก่อน)", "Brand (most used first)")}</span>
          <div className="mt-1 flex flex-wrap items-center gap-1.5" data-parent-create-brands>
            {brandPills.map((b) => (
              <button key={b.id} type="button" onClick={() => setBrandId(brandId === b.id ? "" : b.id)} title={b.parent_count != null ? L(`${b.parent_count} รุ่น`, `${b.parent_count} models`) : undefined}
                className={`h-7 px-2.5 rounded-full border text-[12px] ${brandId === b.id ? "bg-indigo-600 border-indigo-600 text-white" : "bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100"}`}>
                {b.name}{b.parent_count ? <span className="ml-1 text-[10.5px] opacity-70">{b.parent_count}</span> : null}
              </button>
            ))}
            <select value={brandPills.some((b) => b.id === brandId) ? "" : brandId} onChange={(e) => setBrandId(e.target.value)} className="h-7 px-1.5 text-[12px] border border-slate-200 rounded-lg bg-white">
              <option value="">{L("แบรนด์อื่น ▾", "Other brand ▾")}</option>
              {byUsage.map((b) => <option key={b.id} value={b.id}>{b.name}{b.parent_count ? ` (${b.parent_count})` : ""}</option>)}
            </select>
          </div>
        </div>
        {/* ช่วยตั้งชื่อ */}
        <div className="sm:col-span-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/30 p-2.5 space-y-2" data-parent-name-helper>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* สลับโหมดตั้งชื่อ (จำต่อคน) */}
            <span className="inline-flex overflow-hidden rounded-lg border border-indigo-200 text-[12px] max-sm:w-full" data-parent-name-mode>
              {(["old", "parts"] as NameMode[]).map((m) => (
                <button key={m} type="button" onClick={() => setNameMode(m)}
                  className={`h-7 px-2.5 max-sm:flex-1 ${m === "parts" ? "border-l border-indigo-200" : ""} ${nameMode === m ? "bg-indigo-600 text-white" : "bg-white text-indigo-700 hover:bg-indigo-50"}`}>
                  {m === "old" ? L("เลือกจากรุ่นเก่า", "From an older model") : L("ช่วยตั้งชื่อ", "Name helper")}
                </button>
              ))}
            </span>
            {nameMode === "parts" && prevCode && (
              <button type="button" onClick={() => void copyPrev()} className="h-7 px-2.5 rounded-full border border-indigo-200 bg-white text-[12px] text-indigo-700 hover:bg-indigo-50">
                ⧉ {L(`เอาชื่อ ${prevCode} มาแก้`, `Start from ${prevCode}`)}
              </button>
            )}
          </div>
          {nameMode === "old" && (
            <div className="space-y-2" data-parent-name-from-old>
              <p className="text-[11.5px] text-slate-500">{L("เลือกรุ่นเก่าที่ชื่อคล้าย → เปลี่ยนแค่คอลเลกชันกับรหัส แล้วแก้ชื่อต่อได้", "Pick a similar older model → change only the collection and code, then edit")}</p>
              {codePrefix && (
                <div className="space-y-1">
                  <span className={label}>{L(`รุ่นล่าสุดของ ${codePrefix}`, `Latest ${codePrefix} models`)}</span>
                  {oldLoading && <p className="text-[11.5px] text-slate-400">{L("กำลังโหลด…", "Loading…")}</p>}
                  {!oldLoading && oldList.length === 0 && <p className="text-[11.5px] text-slate-400">{L(`ยังไม่มีรุ่น ${codePrefix} ที่ตั้งชื่อแล้ว — ค้นรุ่นอื่นด้านล่างได้`, `No named ${codePrefix} models yet — search others below`)}</p>}
                  <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
                    {oldList.map((r) => (
                      <button key={r.id} type="button" onClick={() => void pickOld(r.id)}
                        className={`w-full flex items-center gap-2 text-left rounded-lg border px-2 py-1.5 ${oldPickId === r.id ? "border-indigo-400 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                        {imgUrl(r.image_key)
                          ? <img src={imgUrl(r.image_key) ?? ""} alt="" className="w-9 h-9 rounded object-cover shrink-0 bg-slate-100" loading="lazy" />
                          : <span className="w-9 h-9 rounded bg-slate-100 shrink-0" />}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12px] font-mono font-medium text-slate-700">{r.code}</span>
                          <span className="block text-[11.5px] text-slate-500 truncate">{lang === "en" && r.name_en?.trim() ? r.name_en : r.name}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div><span className={label}>{L("ค้นรุ่นอื่น (ทุกรหัส)", "Search any model")}</span>
                <ParentSkuPicker value={null} disableCreate onChange={(p) => { if (p?.id) void pickOld(p.id); }} placeholder={L("พิมพ์รหัสหรือชื่อรุ่น…", "Type a code or name…")} />
              </div>
              {oldSrc && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div><span className={label}>{L(`คำคอลเลกชันเดิมในชื่อ (${oldSrc.code})`, `Old collection word (${oldSrc.code})`)}</span>
                    <input value={oldColWord} onChange={(e) => setOldColWord(e.target.value)} placeholder={L("เช่น Bloom & Smile", "e.g. Bloom & Smile")}
                      className="mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white" />
                  </div>
                  <div><span className={label}>{L("คอลเลกชันใหม่", "New collection")}</span>
                    <SearchableSelect value={collectionId} options={colOpts} onChange={setCollectionId} placeholder={L("— เลือก/พิมพ์ใหม่ —", "— Pick or type —")}
                      onCreate={(q) => void addCollection(q)} createLabel={L("เพิ่มคอลเลกชัน", "Add collection")} createPermission="products.edit" />
                  </div>
                  <p className="sm:col-span-2 text-[11.5px] text-slate-500">
                    {L(`รหัส ${oldSrc.code} → ${oldTarget || "?"}`, `Code ${oldSrc.code} → ${oldTarget || "?"}`)}
                    {collection && oldColWord.trim() && (!oldTh.found || (oldSrc.en && !oldEn.found)) && (
                      <span className="text-amber-700"> · ⚠ {L(`ไม่เจอคำ "${oldColWord}" ในชื่อ — แก้ชื่อเองด้านล่าง`, `"${oldColWord}" not found in the name — edit below`)}</span>
                    )}
                    {collection && !oldColWord.trim() && <span className="text-amber-700"> · ⚠ {L("ใส่คำคอลเลกชันเดิมก่อน ถึงจะเปลี่ยนให้ได้", "Enter the old collection word to swap it")}</span>}
                  </p>
                </div>
              )}
            </div>
          )}
          {nameMode === "parts" && <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div><span className={label}>{L("คอลเลกชัน", "Collection")}</span>
              <SearchableSelect value={collectionId} options={colOpts} onChange={setCollectionId} placeholder={L("— เลือก/พิมพ์ใหม่ —", "— Pick or type —")}
                onCreate={(q) => void addCollection(q)} createLabel={L("เพิ่มคอลเลกชัน", "Add collection")} createPermission="products.edit" />
            </div>
            <div><span className={label}>{L("ชนิด", "Type")}</span>
              <SearchableSelect value={typeTh} options={typeOpts} onChange={setTypeTh} placeholder={L("— จากหมวดกลาง —", "— From the category —")}
                onCreate={(q) => setTypeTh(q.trim())} createLabel={L("ใช้คำนี้", "Use this")} />
              {showEn && typeTh && <span className="block mt-0.5 text-[11px] text-sky-700">{typeEn || L("⚠ ยังไม่มีคำ EN", "⚠ No English yet")}</span>}
            </div>
            <div><span className={label}>{L("วัสดุ (หลายข้อ)", "Material (multi)")}</span>
              <SearchableMultiSelect values={matIds} options={matOpts} onChange={setMatIds} maxChips={3} placeholder={L("— เลือกวัสดุ —", "— Pick materials —")}
                onCreate={canEditCatalog ? (q) => void addMaterial(q) : undefined} />
            </div>
            <div><span className={`${label} flex items-center justify-between`}>{L("จุดเด่น (หลายข้อ)", "Highlights (multi)")}
                {canEditCatalog && <button type="button" onClick={() => setHlCfgOpen((v) => !v)} className="text-[11px] text-indigo-600 hover:underline">⚙ {L("ตั้งค่ารายการ", "Edit list")}</button>}
              </span>
              <SearchableMultiSelect values={hlIds} options={hlOpts} onChange={setHlIds} maxChips={3} placeholder={L("— เลือกจุดเด่น —", "— Pick highlights —")}
                onCreate={canEditCatalog ? (q) => void addHighlight(q) : undefined} />
            </div>
          </div>}
          {nameMode === "parts" && hlCfgOpen && <HighlightListEditor items={hls} L={L} onSaved={() => void reloadHls(true)} />}
          {nameMode === "parts" && showEn && missingEn.length > 0 && (
            <p className="text-[11.5px] text-amber-700 flex flex-wrap items-center gap-1.5">
              ⚠ {L("ยังไม่มีคำ EN:", "No English for:")} {missingEn.join(", ")}
              <button type="button" disabled={busyTr} onClick={() => void translateMissing()} className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-amber-800 hover:bg-amber-50 disabled:opacity-50">
                {busyTr ? L("กำลังแปล…", "Translating…") : L("แปลให้", "Translate")}
              </button>
            </p>
          )}
          {(showTh || !nameTh.trim()) && (
            <label className="block"><span className={`${label} flex items-center justify-between`}>{L("ชื่อสินค้า (ไทย)", "Product name (TH)")} *{counter(nameTh)}</span>
              <input value={nameTh} onChange={(e) => { setNameTh(e.target.value); setTouchedTh(true); }} className="mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white" data-parent-name-th />
              {touchedTh && nameTh !== builtTh && builtTh && <button type="button" onClick={() => setTouchedTh(false)} className="mt-0.5 text-[11px] text-indigo-600 hover:underline">↺ {useOld ? L(`ใช้ชื่อจาก ${oldSrc?.code ?? ""}`, `Use name from ${oldSrc?.code ?? ""}`) : L("ใช้ชื่อจากชิ้นส่วน", "Use the built name")}</button>}
            </label>
          )}
          {showEn && (
            <label className="block"><span className={`${label} flex items-center justify-between`}>{L("ชื่อสินค้า (EN)", "Product name (EN)")}{counter(nameEn)}</span>
              <input value={nameEn} onChange={(e) => { setNameEn(e.target.value); setTouchedEn(true); }} className="mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white" data-parent-name-en />
              {touchedEn && nameEn !== builtEn && builtEn && <button type="button" onClick={() => setTouchedEn(false)} className="mt-0.5 text-[11px] text-indigo-600 hover:underline">↺ {useOld ? L(`ใช้ชื่อจาก ${oldSrc?.code ?? ""}`, `Use name from ${oldSrc?.code ?? ""}`) : L("ใช้ชื่อจากชิ้นส่วน", "Use the built name")}</button>}
            </label>
          )}
          {dupName && <p className="text-[11.5px] text-amber-700">⚠ {L(`ชื่อนี้ตรงกับรุ่น ${dupName} ที่มีอยู่แล้ว`, `Same name as existing ${dupName}`)}</p>}
        </div>
      </div>
      <p className="text-[11px] text-slate-400 mt-2">{L("สร้างแล้วแก้รายละเอียดเพิ่ม (รูป/ราคา/แท็ก) ได้ที่ตัวแก้สินค้า", "Add more details (images/price/tags) in the product editor afterwards")}</p>
    </ERPModal>
  );
}

/** ⚙ ตั้งค่ารายการจุดเด่น (คลังประโยคกลาง product_highlight_items ชนิดข้อความ) — แก้ไทย/EN · เรียง · ลบ (ปิดใช้) · บันทึกแล้วย้อนกลับได้ */
function HighlightListEditor({ items, L, onSaved }: { items: Hl[]; L: (th: string, en: string) => string; onSaved: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState(() => items.map((x) => ({ id: x.id, name: x.name, name_en: x.name_en ?? "", gone: false })));
  const [busy, setBusy] = useState(false);
  const move = (i: number, d: -1 | 1) => setRows((p) => { const n = [...p]; const j = i + d; if (j < 0 || j >= n.length) return p; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const put = (i: number, patch: Partial<{ name: string; name_en: string; gone: boolean }>) => setRows((p) => p.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const patchRow = (id: string, body: Record<string, unknown>) => apiFetch(`/api/master-v2/product_highlight_items/${encodeURIComponent(id)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || "save failed"); });
  const translate = async () => {
    const need = rows.map((r, i) => ({ r, i })).filter(({ r }) => !r.gone && r.name.trim() && !r.name_en.trim());
    if (!need.length) { toast.info(L("ช่อง EN กรอกครบแล้ว", "English is already filled")); return; }
    setBusy(true);
    try { const out = await translateEn(need.map(({ r }) => r.name.trim())); need.forEach(({ i }, k) => { if (out[k]) put(i, { name_en: out[k] }); }); }
    catch { toast.error(L("แปลไม่สำเร็จ", "Translate failed")); }
    finally { setBusy(false); }
  };
  const save = async () => {
    const before = new Map(items.map((x, i) => [x.id, { name: x.name, name_en: x.name_en ?? "", sort_order: x.sort_order ?? i * 10, is_active: true }]));
    const changes = rows.map((r, i) => ({ id: r.id, body: { name: r.name.trim(), name_en: r.name_en.trim() || null, sort_order: i * 10, is_active: !r.gone } }))
      .filter(({ id, body }) => { const b = before.get(id); return !!b && (b.name !== body.name || (b.name_en || null) !== body.name_en || b.sort_order !== body.sort_order || !body.is_active); })
      .filter(({ body }) => body.name);
    if (!changes.length) { toast.info(L("ไม่มีอะไรเปลี่ยน", "Nothing changed")); return; }
    setBusy(true);
    try {
      for (const c of changes) await patchRow(c.id, c.body);
      onSaved();
      toast.undo(L(`บันทึกรายการจุดเด่นแล้ว (${changes.length} ข้อ)`, `Highlights saved (${changes.length})`), async () => {
        try {
          for (const c of changes) { const b = before.get(c.id); if (b) await patchRow(c.id, { ...b, name_en: b.name_en || null }); }
          onSaved();
        } catch (e) { toast.error(e instanceof Error ? e.message : L("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : L("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };
  return (
    <div className="rounded-lg border border-indigo-200 bg-white p-2 space-y-1" data-highlight-list-editor>
      <p className="text-[11px] text-slate-500">{L("รายการจุดเด่นกลาง — ใช้ร่วมกับป๊อป AI และ \"รายละเอียดเพิ่ม (ติ๊ก)\" ของทุกรุ่น", "Shared highlight list — also used by the AI popup and every model's tick list")}</p>
      <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
        {rows.map((r, i) => (
          <div key={r.id} className={`grid grid-cols-[16px_1fr_auto] sm:grid-cols-[16px_1fr_1fr_auto] gap-1 items-center ${r.gone ? "opacity-40" : ""}`}>
            <span className="flex flex-col">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="text-[9px] leading-none text-slate-400 disabled:opacity-30" aria-label={L("เลื่อนขึ้น", "Move up")}>▲</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="text-[9px] leading-none text-slate-400 disabled:opacity-30" aria-label={L("เลื่อนลง", "Move down")}>▼</button>
            </span>
            <input value={r.name} onChange={(e) => put(i, { name: e.target.value })} disabled={r.gone} className="h-7 px-2 text-[12px] border border-slate-200 rounded min-w-0" />
            <button type="button" onClick={() => put(i, { gone: !r.gone })} className="sm:order-last h-7 px-1.5 text-[12px] text-rose-500 hover:bg-rose-50 rounded" aria-label={L("ลบ", "Delete")}>{r.gone ? "↺" : "✕"}</button>
            <input value={r.name_en} onChange={(e) => put(i, { name_en: e.target.value })} disabled={r.gone} placeholder="EN" className="col-start-2 sm:col-start-auto h-7 px-2 text-[12px] border border-slate-200 rounded bg-sky-50/40 min-w-0" />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" onClick={() => void translate()} disabled={busy} className="h-7 px-2.5 text-[12px] rounded-md border border-sky-200 text-sky-700 hover:bg-sky-50 disabled:opacity-50">{L("แปล EN ที่ว่าง", "Fill English")}</button>
        <button type="button" onClick={() => void save()} disabled={busy} className="h-7 px-3 text-[12px] rounded-md bg-indigo-600 text-white disabled:opacity-50">{busy ? L("กำลังบันทึก…", "Saving…") : L("บันทึกรายการ", "Save list")}</button>
      </div>
    </div>
  );
}
