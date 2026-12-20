"use client";

/**
 * แบรนด์ — กริดการ์ด + ลิ้นชักศูนย์รวมแบรนด์ (เจ้าของเลือก 2026-12-10 แทนตารางยาวแบบ A เดิม)
 * - การ์ด: โลโก้ใหญ่ · ชื่อ (ไทย/อังกฤษตามภาษา) · จุดสี · ป้ายสั้น (แบรนด์เรา / งานลูกค้า·OEM · N ร้าน · N สาขา)
 * - ตัวกรอง ทั้งหมด / แบรนด์เรา / งานลูกค้า·OEM + ค้นหา · กดค้างที่การ์ดแล้วลาก = เรียงลำดับ (ย้อนกลับได้) — ลากได้เฉพาะตอนดู "ทั้งหมด" ไม่ค้นหา
 * - กดการ์ด = ลิ้นชัก ./brand-drawer (แท็บตามชนิดแบรนด์ · ทุกอย่างที่ผูกกับแบรนด์อยู่ในนั้น)
 * - ลบ = ลบแบบเก็บไว้ (is_active=false) + ปุ่มย้อนกลับ · ถังขยะ ./brand-trash-modal กู้คืนได้
 * - ช่างเหมา: ตั้งที่หน้าพนักงาน (/payroll/employees · employees.is_subcontract)
 * ของกลาง: CardGrid/CardViewBar/useGalleryColumns · useDragReorder · Drawer (tabsFill) · useToast.undo · askConfirm · EmptyState · useT
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useToast } from "@/components/toast";
import { usePermission, AccessDenied } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState } from "@/components/state-views";
import { CardGrid, CardViewBar } from "@/components/gallery-columns/card-grid";
import { useGalleryColumns, GALLERY_LABEL } from "@/components/gallery-columns";
import { useDragReorder, moveItem } from "@/components/sortable-list";
import { r2ImageUrl } from "@/lib/r2-image";
import type { Brand } from "@/app/api/brands/route";
import { isCustomerBrand, brandInitials } from "./brand-utils";

// ลิ้นชัก/ถังขยะ โหลดตอนเปิดครั้งแรก — หน้าการ์ดเบา (ลิ้นชักดึงประวัติ/ตัวเลือกลูกค้า/ป๊อปหลายระบบ)
const BrandDrawer = dynamic(() => import("./brand-drawer").then((m) => m.BrandDrawer), { ssr: false });
const BrandTrashModal = dynamic(() => import("./brand-trash-modal").then((m) => m.BrandTrashModal), { ssr: false });

type Filter = "all" | "own" | "customer";

export default function BrandsPage() {
  const t = useT();
  const canView = usePermission("products.view");
  const toast = useToast();
  const gallery = useGalleryColumns("master-brands", 6);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [newBrand, setNewBrand] = useState<string | null>(null);   // null = ช่องเพิ่มปิดอยู่
  const [drawerUsed, setDrawerUsed] = useState(false);
  const [trashUsed, setTrashUsed] = useState(false);
  useEffect(() => { if (openId) setDrawerUsed(true); }, [openId]);
  // ลิงก์ตรง ?brand=<id>&tab=shops (เช่น จากแท็บแพลตฟอร์มของสินค้า "ตั้งที่หน้าแบรนด์") → เปิดลิ้นชักแบรนด์นั้นที่แท็บนั้น · อ่านครั้งเดียว
  const [deepTab, setDeepTab] = useState<string | null>(null);
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const b = qs.get("brand");
    if (b) { setOpenId(b); setDeepTab(qs.get("tab")); }
  }, []);
  useEffect(() => { if (trashOpen) setTrashUsed(true); }, [trashOpen]);

  const loadBrands = useCallback(async () => {
    try {
      const r = await apiFetch("/api/brands?usage=parents"); const j = await r.json();
      if (j.error) throw new Error(j.error);
      setBrands(j.data ?? []); setLoadErr(null);
    } catch (e) { setLoadErr(e instanceof Error ? e.message : t("โหลดแบรนด์ไม่สำเร็จ", "Couldn't load brands")); }
    finally { setLoaded(true); }
  }, [t]);
  useEffect(() => { void loadBrands(); }, [loadBrands]);

  const nameOf = useCallback((b: Brand) => t(b.name, b.name_en || b.name), [t]);
  const counts = useMemo(() => ({ all: brands.length, own: brands.filter((b) => !isCustomerBrand(b)).length, customer: brands.filter(isCustomerBrand).length }), [brands]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return brands.filter((b) => (filter === "all" || (filter === "customer") === isCustomerBrand(b))
      && (!s || b.name.toLowerCase().includes(s) || (b.name_en ?? "").toLowerCase().includes(s)));
  }, [brands, filter, q]);
  const canDrag = filter === "all" && !q.trim();

  /** บันทึกลำดับทั้งชุด — คืน true ถ้าผ่าน */
  const saveOrder = useCallback(async (list: Brand[]) => {
    try {
      const r = await apiFetch("/api/brands", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: list.map((b) => b.id) }) });
      const j = await r.json(); if (j.error) throw new Error(j.error); return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกลำดับไม่สำเร็จ", "Couldn't save the order")); void loadBrands(); return false; }
  }, [toast, t, loadBrands]);
  const drag = useDragReorder((from, to) => {
    const before = brands;
    const next = moveItem(brands, from, to);
    if (next === brands) return;
    setBrands(next);
    void saveOrder(next).then((ok) => {
      if (ok) toast.undo(t("ย้ายลำดับแล้ว", "Order changed"), async () => { setBrands(before); await saveOrder(before); });
    });
  });

  const addBrand = async () => {
    const name = (newBrand ?? "").trim(); if (!name) return;
    try {
      const r = await apiFetch("/api/brands", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const j = await r.json(); if (j.error) throw new Error(j.error);
      setNewBrand(null); toast.success(t("เพิ่มแบรนด์แล้ว", "Brand added")); await loadBrands();
      if (j.data?.id) setOpenId(j.data.id);   // เปิดลิ้นชักให้ตั้งโลโก้/สีต่อเลย
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มไม่สำเร็จ", "Couldn't add the brand")); }
  };

  const patchLocal = useCallback((id: string, p: Partial<Brand>) => setBrands((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b))), []);
  const removeLocal = useCallback((id: string) => { setBrands((bs) => bs.filter((b) => b.id !== id)); setOpenId(null); }, []);

  if (!canView) return <AccessDenied />;

  const openBrand = brands.find((b) => b.id === openId) ?? null;
  const FILTERS: { key: Filter; label: string }[] = [
    { key: "all", label: t("ทั้งหมด", "All") },
    { key: "own", label: t("แบรนด์เรา", "Our brands") },
    { key: "customer", label: t("งานลูกค้า·OEM", "Customer jobs·OEM") },
  ];

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-5 py-5">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-800"><Icon value="🎨" /> {t("แบรนด์", "Brands")}</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {t("กดการ์ดเพื่อจัดการทุกอย่างของแบรนด์ — โลโก้ สี ลูกค้า ร้าน คอนเทนต์ และ AI", "Click a card to manage everything about a brand — logo, colour, customers, shops, content and AI")}
          <span className="text-slate-400"> · {t("ช่างเหมาตั้งที่", "Subcontractors are set on the")} </span>
          <Link href="/payroll/employees" className="text-indigo-600 hover:underline">{t("หน้าพนักงาน", "employees page")}</Link>
        </p>
      </div>

      {/* แถบบน: ค้นหา · ตัวกรอง · เพิ่ม · ถังขยะ */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[160px] flex-1">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาแบรนด์…", "Search brands…")}
            className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <div className="flex gap-1 overflow-hidden" role="group" aria-label={t("ตัวกรองแบรนด์", "Brand filter")}>
          {FILTERS.map((f) => (
            <button key={f.key} type="button" onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}
              className={`h-9 whitespace-nowrap rounded-lg border px-2.5 text-sm ${filter === f.key ? "border-indigo-300 bg-indigo-50 text-indigo-700 font-medium" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              {f.label} <span className="text-xs opacity-70">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setNewBrand((v) => (v === null ? "" : null))}
          className="h-9 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700"><Icon name="plus" /> {t("เพิ่มแบรนด์", "Add brand")}</button>
        <button type="button" onClick={() => setTrashOpen(true)} title={t("ถังขยะ — แบรนด์ที่ลบแล้ว กู้คืนได้", "Trash — restore deleted brands")} aria-label={t("ถังขยะ", "Trash")}
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><Icon name="trash" /></button>
      </div>
      {newBrand !== null && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2">
          <input autoFocus value={newBrand} onChange={(e) => setNewBrand(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void addBrand(); if (e.key === "Escape") setNewBrand(null); }}
            placeholder={t("ชื่อแบรนด์ใหม่", "New brand name")} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <button type="button" onClick={() => void addBrand()} className="h-9 rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700">{t("เพิ่ม", "Add")}</button>
          <button type="button" onClick={() => setNewBrand(null)} className="h-9 rounded-lg px-2 text-sm text-slate-500 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
        </div>
      )}

      <CardViewBar gallery={gallery} count={t(`${shown.length} แบรนด์`, `${shown.length} brands`)}>
        {canDrag && shown.length > 1 && <span className="hidden sm:inline text-xs text-slate-400">{t("กดค้างที่การ์ดแล้วลากเพื่อเรียงลำดับ", "Press and hold a card, then drag to reorder")}</span>}
      </CardViewBar>
      <CardGrid gallery={gallery} loading={!loaded} error={loadErr} onRetry={() => void loadBrands()} isEmpty={loaded && shown.length === 0}
        empty={<EmptyState title={brands.length ? t("ไม่พบแบรนด์", "No brands found") : t("ยังไม่มีแบรนด์", "No brands yet")}
          hint={brands.length ? t("ลองเปลี่ยนคำค้นหรือตัวกรอง", "Try another search or filter") : t("กด + เพิ่มแบรนด์ ด้านบน", "Press + Add brand above")} />}>
        {shown.map((b, i) => {
          const cust = isCustomerBrand(b);
          const logo = r2ImageUrl(b.logo_url ?? null, 320);
          const nCust = b.default_customers?.length ?? 0;
          return (
            <div key={b.id} {...(canDrag ? { ...drag.rowProps(i), ...drag.holdProps(i) } : {})}
              className={`cursor-pointer overflow-hidden rounded-xl border bg-white text-left transition hover:border-slate-300 hover:shadow-sm ${openId === b.id ? "border-indigo-400 ring-2 ring-indigo-200" : "border-slate-200"} ${canDrag ? drag.rowCls(i) : ""}`}
              role="button" tabIndex={0} title={nameOf(b)} aria-label={nameOf(b)}
              onClick={() => setOpenId(b.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenId(b.id); } }}>
              <div className="flex aspect-[5/4] items-center justify-center bg-slate-50">
                {logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logo} alt="" draggable={false} loading="lazy" className="pointer-events-none h-full w-full object-contain p-3" />
                  : <span className="flex h-14 w-14 items-center justify-center rounded-full text-lg font-semibold text-white" style={{ background: b.color || "#94a3b8" }}>{brandInitials(b.name)}</span>}
              </div>
              <div className="px-2.5 pb-2.5 pt-2">
                <div className={`flex items-center gap-1.5 ${GALLERY_LABEL}`}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10" style={{ background: b.color || "transparent" }} />
                  <span className="min-w-0 truncate text-sm font-medium text-slate-800">{nameOf(b)}</span>
                </div>
                <div className={`mt-1 flex flex-wrap gap-1 ${GALLERY_LABEL}`}>
                  <span className={`rounded px-1.5 py-0.5 text-[11px] ${cust ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{cust ? t("งานลูกค้า·OEM", "Customer job·OEM") : t("แบรนด์เรา", "Our brand")}</span>
                  {!cust && (b.shop_count ?? 0) > 0 && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{t(`${b.shop_count} ร้าน`, `${b.shop_count} shops`)}</span>}
                  {cust && nCust > 0 && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{t(`${nCust} สาขา`, `${nCust} branches`)}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </CardGrid>

      {/* ยังไม่เคยเปิด = ไม่โหลดโค้ดลิ้นชัก · เปิดแล้วค้างไว้ (ปิดมีภาพเลื่อนออกตามปกติ) */}
      {(openBrand || drawerUsed) && <BrandDrawer brand={openBrand} navIds={shown.map((b) => b.id)} onClose={() => setOpenId(null)} onNavigate={setOpenId} initialTab={deepTab}
        onPatched={patchLocal} onDeleted={removeLocal} onRestored={() => void loadBrands()} />}
      {(trashOpen || trashUsed) && <BrandTrashModal open={trashOpen} onClose={() => setTrashOpen(false)} onRestored={() => void loadBrands()} />}
    </div>
  );
}
