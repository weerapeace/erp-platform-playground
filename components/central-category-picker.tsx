"use client";

/**
 * CentralCategoryPicker (ของกลาง) — เลือก "หมวดกลางสำหรับลงขาย" (platform_central_categories)
 *   • dropdown ค้นหาได้ + ปุ่ม "➕ เพิ่มหมวดใหม่" ในตัว (สร้างแล้วเลือกให้เลย ไม่ต้องออกไปหน้าอื่น)
 *   • โหลดรายการหมวดเอง (แคชในตัว) · onChange คืน id (หรือ null เมื่อล้าง)
 *   • ชื่ออังกฤษ (name_en · 2026-12-03): lang="en" โชว์ชื่อ EN เป็นหลัก · ในรายการโชว์อีกภาษาเป็นบรรทัดเล็ก ค้นได้ทั้ง 2 ภาษา
 *     ✎ แก้ชื่อ EN ได้ในรายการ (สิทธิ์ products.platforms.manage_accounts · ย้อนกลับได้ · audit ฝั่ง API)
 * ใช้: แท็บแพลตฟอร์มของสินค้า + หน้าข้อมูลหลัก (คู่กับ Category Id)
 *   • webParentId (Parent SKU) → ใต้ช่องมีกล่อง "🌐 หมวดบนเว็บ" (กดแล้วโชว์ · แก้หมวด/หมวดย่อยบนเว็บแต่ละร้านได้ · components/parent-web-categories)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { tr } from "@/lib/lang";

// หน้าจับคู่หมวด (ของกลาง) — โหลดเฉพาะตอนเปิด popup กัน bundle หนัก
const PlatformCategoryMapper = dynamic(() => import("@/components/platform-category-mapper").then((m) => m.PlatformCategoryMapper), { ssr: false });
// 🌐 หมวดบนเว็บของ Parent SKU — โหลดเมื่อมี webParentId เท่านั้น
const ParentWebCategories = dynamic(() => import("@/components/parent-web-categories").then((m) => m.ParentWebCategories), { ssr: false });

type Cat = { id: string; name: string; name_en?: string | null };
type CatLang = "th" | "en" | "both";
/** ชื่อหมวดตามภาษา — EN ว่าง = ใช้ชื่อไทย */
export function centralCatLabel(c: Cat | null | undefined, lang: CatLang = "th"): string {
  if (!c) return "";
  const en = c.name_en?.trim();
  return lang === "en" ? en || c.name : lang === "both" && en ? `${c.name} · ${en}` : c.name;
}

/**
 * InlineCentralCategoryPicker — ใช้ในหน้า "ดู" (view) ของ MasterCRUD
 *   เลือกแล้วบันทึกทันที (PATCH /api/master-v2/<apiPath>/<id> field platform_category_id)
 */
export function InlineCentralCategoryPicker({
  recordId, value, apiPath = "parent-skus", field = "platform_category_id",
}: { recordId: string | null; value: string | null; apiPath?: string; field?: string }) {
  const [val, setVal] = useState<string | null>(value);
  useEffect(() => { setVal(value); }, [value]);
  const save = async (id: string | null) => {
    setVal(id);
    if (!recordId) return;
    try {
      await apiFetch(`/api/master-v2/${apiPath}/${recordId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: id }),
      });
    } catch { /* เงียบ — ผู้ใช้ลองใหม่ได้ */ }
  };
  return <CentralCategoryPicker value={val} onChange={save} className="max-w-md" webParentId={apiPath === "parent-skus" ? recordId : null} />;
}

export function CentralCategoryPicker({
  value, onChange, disabled, placeholder: placeholderProp, className = "", showMap = true, webParentId = null, lang: langProp,
}: {
  /** ภาษาที่โชว์ (ป๊อปเพิ่ม Parent SKU ส่งตามปุ่มสลับภาษา) — ไม่ส่ง = ตามภาษาแอป (อังกฤษ = ชื่อ EN ตัวใหญ่ ไทยตัวเล็ก) */
  lang?: CatLang;
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  showMap?: boolean;   // แสดงปุ่ม "จับคู่หมวด" (เปิด popup หน้าจับคู่)
  /** Parent SKU id → โชว์กล่อง "🌐 หมวดบนเว็บ" ใต้ช่อง (null = ไม่โชว์ เช่น SKU / ตอนสร้างใหม่) */
  webParentId?: string | null;
}) {
  const t = useT();
  const { lang: appLang } = useLang();
  const lang: CatLang = langProp ?? (appLang === "en" ? "en" : "th");
  const placeholder = placeholderProp ?? t("— เลือกหมวดกลาง —", "— Choose central category —");
  const [cats, setCats] = useState<Cat[]>([]);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    apiFetch("/api/platform-central-categories").then((r) => r.json())
      .then((j) => setCats((j.data ?? []) as Cat[])).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const toast = useToast();
  const canEditCat = usePermission("products.platforms.manage_accounts");
  const [editEn, setEditEn] = useState<{ id: string; v: string } | null>(null);
  const putEn = async (id: string, v: string | null) => {
    const r = await apiFetch("/api/platform-central-categories", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name_en: v }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || tr("บันทึกไม่สำเร็จ", "Save failed"));
    setCats((p) => p.map((c) => (c.id === id ? { ...c, name_en: v } : c)));
  };
  const saveEn = async () => {
    if (!editEn) return;
    const cat = cats.find((c) => c.id === editEn.id);
    const old = cat?.name_en ?? null;
    const v = editEn.v.trim() || null;
    setEditEn(null);
    if ((old ?? "") === (v ?? "")) return;
    try {
      await putEn(editEn.id, v);
      toast.undo(lang === "en" ? "English name saved" : tr("บันทึกชื่ออังกฤษแล้ว", "English name saved"), async () => {
        try { await putEn(editEn.id, old); } catch (e) { toast.error(e instanceof Error ? e.message : tr("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); }
  };
  const selected = cats.find((c) => c.id === value) ?? null;
  const qq = q.trim().toLowerCase();
  const filtered = qq ? cats.filter((c) => `${c.name} ${c.name_en ?? ""}`.toLowerCase().includes(qq)) : cats;
  const exactExists = cats.some((c) => c.name.trim().toLowerCase() === qq);

  const addNew = async () => {
    const name = q.trim();
    if (!name || adding) return;
    setAdding(true);
    try {
      const res = await apiFetch("/api/platform-central-categories", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || tr("เพิ่มไม่สำเร็จ", "Add failed"));
      const cat = j.data as Cat;
      setCats((c) => [...c, cat]);
      onChange(cat.id);
      setQ(""); setOpen(false);
    } catch { /* เงียบ — ปล่อยให้ผู้ใช้ลองใหม่ */ } finally { setAdding(false); }
  };

  const row = (
    <div className={`flex items-center gap-1.5 ${webParentId ? "" : className}`}>
    <div className="relative flex-1 min-w-0" ref={ref}>
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)}
        className="w-full h-9 px-3 text-sm text-left border border-slate-200 rounded-lg bg-white hover:border-indigo-300 flex items-center justify-between gap-2 disabled:opacity-50">
        <span className={`truncate ${selected ? "text-slate-700" : "text-slate-400"}`}>{selected ? centralCatLabel(selected, lang) : placeholder}</span>
        <span className="text-slate-400 text-xs shrink-0">▾</span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg">
          <div className="p-1.5 border-b border-slate-100">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && q.trim() && !exactExists) void addNew(); }}
              placeholder={t("ค้นหา / พิมพ์ชื่อหมวดใหม่…", "Search / type a new category name…")} className="w-full h-8 px-2 text-sm border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400" />
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {value && <button type="button" onClick={() => { onChange(null); setOpen(false); }} className="w-full text-left px-3 py-1.5 text-xs text-rose-500 hover:bg-rose-50">{t("✕ ล้างการเลือก", "✕ Clear selection")}</button>}
            {filtered.map((c) => {
              const main = lang === "en" ? c.name_en?.trim() || c.name : c.name;
              const sub = lang === "en" ? (c.name_en?.trim() ? c.name : "") : c.name_en?.trim() || "";
              if (editEn?.id === c.id) return (
                <div key={c.id} className="flex items-center gap-1 px-2 py-1" data-central-cat-edit-en>
                  <input autoFocus value={editEn.v} onChange={(e) => setEditEn({ id: c.id, v: e.target.value })} placeholder="English name"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveEn(); } if (e.key === "Escape") setEditEn(null); }}
                    className="flex-1 min-w-0 h-7 px-2 text-sm border border-sky-300 rounded bg-sky-50/40" />
                  <button type="button" onClick={() => void saveEn()} className="h-7 px-2 text-xs rounded bg-indigo-600 text-white">{lang === "en" ? "Save" : t("บันทึก", "Save")}</button>
                  <button type="button" onClick={() => setEditEn(null)} className="h-7 px-1.5 text-xs text-slate-500">✕</button>
                </div>
              );
              return (
                <div key={c.id} className="group flex items-center hover:bg-indigo-50">
                  <button type="button" onClick={() => { onChange(c.id); setOpen(false); setQ(""); }}
                    className={`flex-1 min-w-0 text-left px-3 py-1.5 text-sm ${c.id === value ? "text-indigo-600 font-medium" : "text-slate-700"}`}>
                    <span className="block truncate">{main}</span>
                    {sub ? <span className="block truncate text-[11px] text-slate-400 font-normal">{sub}</span>
                      : lang !== "th" && <span className="block text-[11px] text-amber-600 font-normal">{lang === "en" ? "No English yet" : t("ยังไม่มีชื่ออังกฤษ", "No English yet")}</span>}
                  </button>
                  {canEditCat && (
                    <button type="button" onClick={() => setEditEn({ id: c.id, v: c.name_en ?? "" })} title={lang === "en" ? "Edit English name" : t("แก้ชื่ออังกฤษ", "Edit English name")}
                      className="shrink-0 px-2 text-xs text-slate-400 hover:text-indigo-600 sm:opacity-0 sm:group-hover:opacity-100">✎</button>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && !q.trim() && <div className="px-3 py-3 text-xs text-slate-400 text-center">{t("ยังไม่มีหมวดกลาง — พิมพ์ชื่อเพื่อเพิ่ม", "No central categories yet — type a name to add")}</div>}
            {q.trim() && !exactExists && (
              <button type="button" onClick={() => void addNew()} disabled={adding}
                className="w-full text-left px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50 border-t border-slate-100 font-medium disabled:opacity-50">
                {adding ? t("กำลังเพิ่ม…", "Adding…") : t(`➕ เพิ่มหมวดใหม่ “${q.trim()}”`, `➕ Add new category “${q.trim()}”`)}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
    {showMap && (
      <button type="button" onClick={() => setMapOpen(true)} title={t("จับคู่หมวด / นำเข้าหมวดของร้าน", "Map categories / import shop categories")}
        className="shrink-0 h-9 px-2.5 text-xs font-medium text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50 whitespace-nowrap">{t("🔗 จับคู่", "🔗 Map")}</button>
    )}
    {mapOpen && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[200] bg-black/40 flex items-start justify-center p-3 sm:p-6 overflow-y-auto" onClick={() => { setMapOpen(false); load(); }}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl my-auto" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 sticky top-0 bg-white rounded-t-xl z-10">
            <h3 className="text-base font-semibold text-slate-800">{t("🗂️ จับคู่หมวดหมู่แพลตฟอร์ม", "🗂️ Map platform categories")}</h3>
            <button type="button" onClick={() => { setMapOpen(false); load(); }} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
          </div>
          <div className="max-h-[82vh] overflow-y-auto">
            <PlatformCategoryMapper />
          </div>
        </div>
      </div>,
      document.body,
    )}
    </div>
  );
  if (!webParentId) return row;
  return (
    <div className={`space-y-1 ${className}`}>
      {row}
      <ParentWebCategories parentId={webParentId} centralId={value} />
    </div>
  );
}
