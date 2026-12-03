"use client";

/**
 * PlatformCategoryMapper (ของกลาง) — จับคู่หมวดหมู่แพลตฟอร์ม
 * ซ้าย = "หมวดกลาง" (platform_central_categories) · ขวา = แต่ละร้านเลือกจาก dropdown
 * ใช้ได้ทั้ง: หน้าเต็ม /master/platform-categories และ Popup (เปิดจาก CentralCategoryPicker)
 * 🌐 แถว Website แยกรายร้าน (Louis / Pixiedustie หมวดไม่เหมือนกัน) — ตัวเลือก = หมวดของร้านนั้น (หลัก/ย่อย)
 *    เก็บที่ shops.field_map.category.centralRules ผ่าน POST /api/platform-category-map { web } · ใช้กับสินค้าที่ยังไม่ได้จัดหมวดเว็บเอง
 */
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { PlatformIcon } from "@/components/platform-icon";
import { SearchableSelect, type SelectOption } from "@/components/searchable-select";
import { PlatformCategoryAutofillModal } from "@/components/platform-category-autofill-modal";

type Cat = { id: string; name: string };
type Platform = { id: string; code: string; name_th: string; icon_key: string | null };
type Mapping = { central_category_id: string; platform_id: string; platform_category_path: string | null };
type Opt = { external_id: string; name_en: string; name_th: string };
type PfRow = { id: string; code: string; name_th: string; icon_key: string | null; is_active: boolean; sort_order: number };
type WebShop = { id: string; name: string; slug: string; categories: { key: string; label: string; path: string; parent: string | null }[]; centralRules: Record<string, string> };

const key = (c: string, p: string) => `${c}:${p}`;
// แพลตฟอร์มที่ยึดหมวดของ Google (Merchant Center) → ดึงจาก Google Product Taxonomy อัตโนมัติได้
const GOOGLE_TAXONOMY_CODES = ["facebook", "instagram", "pinterest", "youtube"];

export function PlatformCategoryMapper() {
  const toast = useToast();
  const [cats, setCats] = useState<Cat[]>([]);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});   // catId:pfId → path
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});   // pfId → path
  const [saving, setSaving] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [addingCat, setAddingCat] = useState(false);
  const [importOpen, setImportOpen] = useState(false);   // โมดัลนำเข้าหมวดของร้าน
  const [importPf, setImportPf] = useState("");
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [clearAsk, setClearAsk] = useState(false);   // 🗑 ล้างหมวดที่นำเข้าของร้านที่เลือก (ถามยืนยันในหน้าต่างเดียวกัน)
  const fileRef = useRef<HTMLInputElement>(null);
  const [pfOpen, setPfOpen] = useState(false);          // โมดัลตั้งค่าร้านที่แสดง
  const [allPfs, setAllPfs] = useState<PfRow[]>([]);
  const [pfBusy, setPfBusy] = useState(false);
  const [optsByPf, setOptsByPf] = useState<Record<string, SelectOption[]>>({});   // หมวดของแต่ละร้าน (สำหรับ dropdown ของกลาง)
  const optsLoaded = useRef(false);
  // 🌐 ร้านเว็บ (แยกรายร้าน) + ค่าที่กำลังเลือก (shopId → รหัสหมวดเว็บ)
  const [webShops, setWebShops] = useState<WebShop[]>([]);
  const [webDraft, setWebDraft] = useState<Record<string, string>>({});
  const [autoOpen, setAutoOpen] = useState(false);   // ✨ ใส่ให้เอง (ไม่เสียเงิน)

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const j = await apiFetch("/api/platform-category-map").then((r) => r.json());
      setCats((j.categories ?? []) as Cat[]);
      setPlatforms((j.platforms ?? []) as Platform[]);
      setWebShops((j.webShops ?? []) as WebShop[]);
      const m: Record<string, string> = {};
      for (const row of (j.mappings ?? []) as Mapping[]) if (row.platform_category_path) m[key(row.central_category_id, row.platform_id)] = row.platform_category_path;
      setMap(m);
    } catch { toast.error("โหลดข้อมูลไม่สำเร็จ"); } finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  // โหลดหมวดของทุกร้านครั้งเดียว → ป้อนให้ dropdown ของกลาง (SearchableSelect)
  useEffect(() => {
    if (optsLoaded.current || platforms.length === 0) return;
    optsLoaded.current = true;
    (async () => {
      const entries = await Promise.all(platforms.map(async (p): Promise<[string, SelectOption[]]> => {
        const head: SelectOption = { value: "", label: "— ไม่จับคู่ร้านนี้ —" };
        try {
          // ขอทั้งหมด — บางร้านมีถึง ~3,000 หมวด · เดิมขอ 2,000 แต่ API หั่นเหลือ 100 จึงโชว์ไม่ครบ
          const j = await apiFetch(`/api/platform-category-options?platform_id=${p.id}&limit=5000`).then((r) => r.json());
          const opts: SelectOption[] = ((j.categories ?? []) as Opt[]).map((o) => ({ value: `${o.external_id} · ${o.name_th || o.name_en}`, label: o.name_th || o.name_en, sub: `#${o.external_id}`, searchText: o.external_id }));
          const total = Number(j.total ?? opts.length);
          // โปร่งใส: ถ้ายังไม่ครบจริง ๆ บอกในรายการ (ไม่เงียบเหมือนเดิม)
          if (total > opts.length) opts.push({ value: "", label: `— โหลดมา ${opts.length} จาก ${total} หมวด (พิมพ์ค้นหาเพื่อหาหมวดที่เหลือ) —` });
          return [p.id, [head, ...opts]];
        } catch { return [p.id, [head]]; }
      }));
      setOptsByPf(Object.fromEntries(entries));
    })();
  }, [platforms]);

  // แถว "Website" แตกเป็นรายร้านเมื่อมีร้านเว็บที่ตั้งหมวดเองแล้ว
  const isWebRow = useCallback((p: Platform) => p.code === "website" && webShops.length > 0, [webShops]);
  const pick = (catId: string) => {
    setSel(catId);
    const d: Record<string, string> = {};
    for (const p of platforms) d[p.id] = map[key(catId, p.id)] ?? "";
    setDraft(d);
    setWebDraft(Object.fromEntries(webShops.map((s) => [s.id, s.centralRules[catId] ?? ""])));
  };
  const totalSlots = platforms.filter((p) => !isWebRow(p)).length + (platforms.some(isWebRow) ? webShops.length : 0);
  const mappedCount = useCallback(
    (catId: string) =>
      platforms.reduce((n, p) => n + (!isWebRow(p) && map[key(catId, p.id)] ? 1 : 0), 0) +
      (platforms.some(isWebRow) ? webShops.filter((s) => s.centralRules[catId]).length : 0),
    [platforms, map, webShops, isWebRow],
  );
  const webOpts = useMemo(
    () =>
      Object.fromEntries(
        webShops.map((s) => [
          s.id,
          [{ value: "", label: "— ไม่จับคู่ร้านนี้ —" } as SelectOption, ...s.categories.map((c) => ({ value: c.key, label: c.path, searchText: c.key }) as SelectOption)],
        ]),
      ) as Record<string, SelectOption[]>,
    [webShops],
  );
  const filtered = useMemo(() => { const s = q.trim().toLowerCase(); return s ? cats.filter((c) => c.name.toLowerCase().includes(s)) : cats; }, [cats, q]);

  // ── ตั้งค่าร้านที่แสดง (erp_platforms) ────────────────────────────
  const openPfSettings = useCallback(() => {
    setPfOpen(true);
    apiFetch("/api/platforms").then((r) => r.json()).then((j) => setAllPfs((j.data ?? []) as PfRow[])).catch(() => {});
  }, []);
  const togglePf = useCallback(async (row: PfRow) => {
    setPfBusy(true);
    try {
      await apiFetch("/api/platforms", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, is_active: !row.is_active }) });
      setAllPfs((a) => a.map((x) => (x.id === row.id ? { ...x, is_active: !x.is_active } : x)));
      await load();  // อัปเดตคอลัมน์ร้านในหน้าจับคู่ (ดึงเฉพาะที่เปิด)
    } catch { toast.error("บันทึกไม่สำเร็จ"); } finally { setPfBusy(false); }
  }, [load, toast]);
  const movePf = useCallback(async (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    setAllPfs((cur) => { if (j < 0 || j >= cur.length) return cur; const n = [...cur]; [n[idx], n[j]] = [n[j], n[idx]]; void apiFetch("/api/platforms", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: n.map((p) => p.id) }) }).then(() => load()); return n; });
  }, [load]);

  const addCat = async () => {
    const name = newCat.trim(); if (!name) return;
    setAddingCat(true);
    try {
      const res = await apiFetch("/api/platform-central-categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "เพิ่มไม่สำเร็จ");
      setNewCat(""); setCats((c) => [...c, j.data as Cat]); toast.success("เพิ่มหมวดกลางแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "เพิ่มไม่สำเร็จ"); } finally { setAddingCat(false); }
  };
  // เปลี่ยนชื่อหมวดกลาง (พิมพ์ผิด) — ไม่ต้องลบแล้วสร้างใหม่ ซึ่งจะทำให้การจับคู่ของทุกร้านหาย
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const renameCat = async () => {
    const r = renaming; setRenaming(null);
    if (!r) return;
    const name = r.name.trim();
    const old = cats.find((c) => c.id === r.id)?.name ?? "";
    if (!name || name === old) return;
    try {
      const res = await apiFetch("/api/platform-central-categories", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, name }) });
      const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "เปลี่ยนชื่อไม่สำเร็จ");
      setCats((c) => c.map((x) => (x.id === r.id ? { ...x, name } : x))); toast.success("เปลี่ยนชื่อหมวดแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปลี่ยนชื่อไม่สำเร็จ"); }
  };
  // ลบหมวดกลาง: ถามด้วยป๊อปกลาง (แทนกล่องของเบราว์เซอร์) → ลบแล้วมีปุ่ม "ย้อนกลับ" ในแจ้งผล (API ส่งสำเนามาให้กู้ทั้ง id เดิม)
  const [askDel, setAskDel] = useState<{ id: string; name: string } | null>(null);
  const delCat = (id: string, name: string) => setAskDel({ id, name });
  const doDelCat = async () => {
    if (!askDel) return;
    const { id, name } = askDel;
    setAskDel(null);
    try {
      const res = await apiFetch(`/api/platform-central-categories?id=${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error);
      const before = cats;
      setCats((c) => c.filter((x) => x.id !== id)); if (sel === id) setSel(null);
      const restore = (j as { restore?: unknown }).restore;
      if (restore) toast.undo(`ลบหมวด “${name}” แล้ว`, async () => {
        const r = await apiFetch("/api/platform-central-categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restore }) });
        const k = await r.json().catch(() => ({}));
        if (!r.ok || k.error) { toast.error(k.error || "กู้หมวดไม่สำเร็จ"); return; }
        setCats(before); toast.success(`กู้หมวด “${name}” กลับมาแล้ว`);
      });
      else toast.success("ลบแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
  };

  const save = async () => {
    if (!sel) return; setSaving(true);
    try {
      const entries = platforms.filter((p) => !isWebRow(p)).map((p) => ({ platform_id: p.id, path: (draft[p.id] ?? "").trim() }));
      const web = platforms.some(isWebRow) ? webShops.map((s) => ({ shop_id: s.id, key: webDraft[s.id] ?? "" })) : [];
      const res = await apiFetch("/api/platform-category-map", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ central_category_id: sel, entries, web }) });
      const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      setMap((prev) => { const n = { ...prev }; for (const p of platforms) { if (isWebRow(p)) continue; const v = (draft[p.id] ?? "").trim(); if (v) n[key(sel, p.id)] = v; else delete n[key(sel, p.id)]; } return n; });
      if (web.length)
        setWebShops((list) => list.map((s) => {
          const rules = { ...s.centralRules };
          const v = webDraft[s.id] ?? "";
          if (v) rules[sel] = v; else delete rules[sel];
          return { ...s, centralRules: rules };
        }));
      toast.success("บันทึกการจับคู่แล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } finally { setSaving(false); }
  };

  // นำเข้ารายการหมวดของร้านจากไฟล์ — รองรับ 2 รูปแบบ:
  //  (ก) template ง่าย: คอลัมน์ id + en/th
  //  (ข) Lazada "Category Tree": Category Id + Category Level 1..N → รวมเป็น path (name_th)
  const importCats = async (file: File) => {
    if (!importPf) { setImportMsg("เลือกร้านก่อน"); return; }
    setImporting(true); setImportMsg("กำลังอ่านไฟล์…");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const cand = [...wb.SheetNames.filter((n) => /(หมวด|categ)/i.test(n)), ...wb.SheetNames];   // ชีตหมวดก่อน
      let rows: { id: unknown; en: string; th: string }[] = [];
      for (const sn of cand) {
        const a = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, defval: "" });
        const hdr = ((a[0] ?? []) as unknown[]).map((x) => String(x).trim().toLowerCase());
        const idIdx = hdr.findIndex((h) => h === "id" || h === "category id" || h === "categoryid");
        if (idIdx < 0) continue;
        const lvlIdx = hdr.map((h, i) => (/category\s*level|^level\s*\d/.test(h) ? i : -1)).filter((i) => i >= 0);
        if (lvlIdx.length > 0) {   // (ข) Lazada tree → path
          rows = (a.slice(1) as unknown[][]).map((r) => ({ id: r[idIdx], en: "", th: lvlIdx.map((i) => String(r[i] ?? "").trim()).filter(Boolean).join(" > ") })).filter((r) => String(r.id ?? "").trim() && r.th);
          break;
        }
        const enIdx = hdr.indexOf("en"), thIdx = hdr.indexOf("th");
        if (enIdx >= 0 || thIdx >= 0) {   // (ก) template id + en/th
          rows = (a.slice(1) as unknown[][]).map((r) => ({ id: r[idIdx], en: enIdx >= 0 ? String(r[enIdx] ?? "") : "", th: thIdx >= 0 ? String(r[thIdx] ?? "") : "" })).filter((r) => String(r.id ?? "").trim());
          break;
        }
      }
      if (rows.length === 0) { setImportMsg("ไม่พบชีตหมวดหมู่ (ต้องมี Category Id + ระดับ หรือ id + en/th)"); return; }
      // ส่งเป็นชุด ๆ (กันไฟล์ใหญ่ เช่น Lazada 3,000+ หมวด)
      let done = 0;
      for (let i = 0; i < rows.length; i += 1500) {
        const chunk = rows.slice(i, i + 1500);
        const res = await apiFetch("/api/platform-category-options", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform_id: importPf, rows: chunk }) });
        const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || "นำเข้าไม่สำเร็จ");
        done += (j.imported ?? chunk.length); setImportMsg(`กำลังนำเข้า… ${done}/${rows.length}`);
      }
      setImportMsg(`✅ นำเข้าแล้ว ${done} หมวด`);
      toast.success(`นำเข้าหมวด ${platforms.find((p) => p.id === importPf)?.name_th ?? ""} แล้ว`);
    } catch (e) { setImportMsg("ผิดพลาด: " + (e instanceof Error ? e.message : "")); }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  // ดึงหมวดจาก Google Product Taxonomy อัตโนมัติ (FB/IG/Pinterest/YouTube)
  const importGoogle = async () => {
    if (!importPf) { setImportMsg("เลือกร้านก่อน"); return; }
    setImporting(true); setImportMsg("กำลังดึงจาก Google… (~5,500 หมวด)");
    try {
      const res = await apiFetch("/api/platform-category-options/import-google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform_id: importPf }) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || "ดึงไม่สำเร็จ");
      setImportMsg(`✅ ดึงจาก Google แล้ว ${j.imported} หมวด (เป็นภาษาอังกฤษ)`);
      toast.success("ดึงหมวดจาก Google แล้ว");
    } catch (e) { setImportMsg("ผิดพลาด: " + (e instanceof Error ? e.message : "")); } finally { setImporting(false); }
  };
  // ดึงหมวดจาก TikTok Shop API (ต้องเชื่อมร้าน TikTok ไว้ที่บัญชีแพลตฟอร์มก่อน) — /api/tiktok-shop/categories/sync
  const importTiktok = async () => {
    setImporting(true); setImportMsg("กำลังดึงหมวดหมู่จาก TikTok…");
    try {
      const res = await apiFetch("/api/tiktok-shop/categories/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || "ดึงไม่สำเร็จ");
      setImportMsg(`ดึงจาก TikTok แล้ว ${Number(j.imported).toLocaleString("th-TH")} หมวด (หมวดใบสุด ชื่อไทย+อังกฤษ · ร้านลงได้ ${Number(j.available).toLocaleString("th-TH")} หมวด)`);
      toast.success("ดึงหมวดจาก TikTok แล้ว");
      void load();
    } catch (e) { setImportMsg("ผิดพลาด: " + (e instanceof Error ? e.message : "")); } finally { setImporting(false); }
  };
  const importPfCode = platforms.find((p) => p.id === importPf)?.code ?? "";

  // ล้างหมวดที่นำเข้าของร้าน (นำเข้าผิดไฟล์/ผิดร้าน) — การจับคู่ที่ทำไว้ไม่ถูกลบ
  const clearImported = async () => {
    if (!importPf) return;
    setImporting(true); setImportMsg("กำลังล้างหมวดที่นำเข้า…");
    try {
      const res = await apiFetch(`/api/platform-category-options?platform_id=${importPf}`, { method: "DELETE" });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || "ล้างไม่สำเร็จ");
      setImportMsg(`🗑 ล้างแล้ว ${j.deleted} หมวด — นำเข้าไฟล์ที่ถูกต้องใหม่ได้เลย`);
      toast.success(`ล้างหมวดของ ${platforms.find((p) => p.id === importPf)?.name_th ?? ""} แล้ว`);
    } catch (e) { setImportMsg("ผิดพลาด: " + (e instanceof Error ? e.message : "")); }
    finally { setImporting(false); setClearAsk(false); }
  };

  const selCat = cats.find((c) => c.id === sel) ?? null;

  return (
    <div className="max-w-6xl mx-auto px-5 py-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 flex items-center gap-2">🗂️ จับคู่หมวดหมู่แพลตฟอร์ม</h1>
          <p className="text-sm text-slate-500 mt-1">สร้าง “หมวดกลาง” ของเราเอง → จับคู่กับหมวดของแต่ละร้าน (เลือกจากรายการที่นำเข้าไว้)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={openPfSettings}
            className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 whitespace-nowrap">⚙️ ตั้งค่าร้านที่แสดง</button>
          <button type="button" onClick={() => { setImportOpen(true); setImportMsg(null); }}
            className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 whitespace-nowrap">📂 นำเข้าหมวดของร้าน</button>
          <button type="button" onClick={() => setAutoOpen(true)} title="เดาหมวดให้ช่องที่ยังว่าง จากชื่อหมวดและหมวดที่ร้านอื่นจับไว้ — ไม่ใช้ AI ดูก่อนบันทึกได้"
            className="h-9 px-3 text-sm border border-indigo-200 rounded-lg text-indigo-700 bg-indigo-50/50 hover:bg-indigo-50 whitespace-nowrap">✨ ใส่ให้เอง (ไม่เสียเงิน)</button>
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-slate-400 py-16 text-center">กำลังโหลด…</div>
      ) : (
        <div className="flex flex-col md:flex-row gap-4">
          {/* ซ้าย: หมวดกลาง (สร้างเอง) */}
          <div className="md:w-80 flex-shrink-0 border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[72vh]">
            <div className="p-2 border-b border-slate-100 space-y-1.5">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ค้นหาหมวดกลาง… (${cats.length})`}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-400" />
              <div className="flex gap-1.5">
                <input value={newCat} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void addCat(); }} placeholder="+ ชื่อหมวดกลางใหม่…"
                  className="flex-1 h-9 px-3 text-sm border border-emerald-200 rounded-lg bg-emerald-50/40 focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                <button type="button" onClick={addCat} disabled={addingCat || !newCat.trim()}
                  className="h-9 px-3 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-40">เพิ่ม</button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 && <div className="text-xs text-slate-400 text-center py-6">— ยังไม่มีหมวดกลาง — พิมพ์ด้านบนเพื่อเพิ่ม</div>}
              {filtered.map((c) => {
                const n = mappedCount(c.id);
                const active = sel === c.id;
                return (
                  <div key={c.id} className={`group flex items-center gap-2 px-3 py-2 border-b border-slate-50 cursor-pointer ${active ? "bg-indigo-50" : "hover:bg-slate-50"}`} onClick={() => pick(c.id)}>
                    {renaming?.id === c.id ? (
                      <input value={renaming.name} autoFocus aria-label="ชื่อหมวดกลาง"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                        onBlur={() => void renameCat()}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void renameCat(); } if (e.key === "Escape") setRenaming(null); }}
                        className="flex-1 min-w-0 h-7 px-1.5 text-sm border border-indigo-400 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                    ) : (
                      <span className={`flex-1 text-sm truncate ${active ? "text-indigo-700 font-medium" : "text-slate-700"}`}>{c.name}</span>
                    )}
                    {n > 0
                      ? <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 whitespace-nowrap">{n}/{totalSlots}</span>
                      : <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 whitespace-nowrap">ยังไม่จับ</span>}
                    <button type="button" onClick={(e) => { e.stopPropagation(); setRenaming({ id: c.id, name: c.name }); }} title="เปลี่ยนชื่อหมวดกลาง"
                      className="w-5 h-5 rounded text-slate-300 hover:text-indigo-600 opacity-0 group-hover:opacity-100">✎</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); void delCat(c.id, c.name); }} title="ลบหมวดกลาง"
                      className="w-5 h-5 rounded text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100">✕</button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ขวา: จับคู่ต่อร้าน (dropdown) */}
          <div className="flex-1 border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            {!selCat ? (
              <div className="text-sm text-slate-400 py-20 text-center">← เลือกหมวดกลางทางซ้าย (หรือเพิ่มใหม่) เพื่อจับคู่กับแต่ละร้าน</div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <div className="text-sm font-semibold text-slate-800">หมวดกลาง: {selCat.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">เลือกหมวดของแต่ละร้านจาก dropdown (เว้นว่าง = ไม่จับคู่ร้านนั้น)</div>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                  {platforms.map((p) => isWebRow(p) ? (
                    // 🌐 Website แยกรายร้าน — เลือกหมวดของร้านนั้น (หมวดหลักหรือหมวดย่อย)
                    <div key={p.id} className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-sm text-slate-700"><PlatformIcon code={p.code} iconKey={p.icon_key} size={16} /> {p.name_th} <span className="text-[11px] text-slate-400">· แยกรายร้าน</span></div>
                      {webShops.map((s) => (
                        <div key={s.id} className="flex items-center gap-3">
                          <span className="w-[7.25rem] flex-shrink-0 pl-5 text-sm text-slate-700 truncate" title={s.name}>{s.name}</span>
                          <SearchableSelect className="flex-1 min-w-0" value={webDraft[s.id] ?? ""} options={webOpts[s.id] ?? []} onChange={(k) => setWebDraft((d) => ({ ...d, [s.id]: k }))} placeholder="— เลือกหมวดบนเว็บร้านนี้ —" />
                        </div>
                      ))}
                      <p className="pl-5 text-[11px] text-slate-500">ใช้เติมหมวดให้สินค้าที่ยังไม่ได้จัดหมวดเว็บเอง — ตัวที่จัดเองแล้วไม่ถูกทับ (ลำดับ: จัดเอง → หมวดกลาง → หมวด ERP)</p>
                    </div>
                  ) : (
                    <div key={p.id} className="flex items-center gap-3">
                      <span className="w-32 flex-shrink-0 text-sm text-slate-700 truncate inline-flex items-center gap-1.5"><PlatformIcon code={p.code} iconKey={p.icon_key} size={16} /> {p.name_th}</span>
                      <SearchableSelect className="flex-1 min-w-0" value={draft[p.id] ?? ""} options={optsByPf[p.id] ?? []} onChange={(path) => setDraft((d) => ({ ...d, [p.id]: path }))} placeholder="— เลือกหมวดของร้านนี้ —" />
                    </div>
                  ))}
                  {platforms.length === 0 && <div className="text-xs text-slate-400 text-center py-6">ยังไม่มีแพลตฟอร์มที่เปิดใช้</div>}
                </div>
                <div className="px-4 py-3 border-t border-slate-200 flex justify-end">
                  <button type="button" onClick={save} disabled={saving}
                    className="h-9 px-5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึกการจับคู่"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* บันทึก/ย้อนกลับแล้ว → โหลดการจับคู่ใหม่ + เปิดหมวดที่เลือกอยู่ใหม่ (ช่องขวาโชว์ค่าล่าสุด) */}
      <PlatformCategoryAutofillModal open={autoOpen} onClose={() => setAutoOpen(false)} onApplied={() => { setSel(null); void load(); }} />
      <ConfirmDialog open={!!askDel} onClose={() => setAskDel(null)} onConfirm={() => void doDelCat()} variant="danger"
        title="ลบหมวดกลาง?" confirmText="ลบหมวด"
        message={askDel ? `ลบหมวด “${askDel.name}” และการจับคู่ของหมวดนี้ — กด "ย้อนกลับ" ในแจ้งผลมุมจอได้ภายในไม่กี่วินาที` : ""} />

      {importOpen && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={() => !importing && setImportOpen(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-800">📂 นำเข้าหมวดของร้าน</h3>
              <button type="button" onClick={() => setImportOpen(false)} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="text-xs text-slate-500">เลือกร้าน</label>
                <select value={importPf} onChange={(e) => { setImportPf(e.target.value); setImportMsg(null); }}
                  className="mt-1 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
                  <option value="">— เลือกร้าน —</option>
                  {platforms.map((p) => <option key={p.id} value={p.id}>{p.name_th}</option>)}
                </select>
              </div>
              <p className="text-[11px] text-slate-400">อัปไฟล์ Excel/CSV ที่มีคอลัมน์ <b>id</b> + <b>th</b>/<b>en</b> (ชีตชื่อ “หมวด…” หรือชีตแรก) — ระบบจะเพิ่ม/อัปเดตหมวดของร้านนั้น แล้วเลือกใน dropdown ได้เลย</p>
              <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCats(f); }} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={!importPf || importing}
                className="w-full h-10 text-sm font-medium border-2 border-dashed border-indigo-200 rounded-lg text-indigo-600 hover:bg-indigo-50 disabled:opacity-40">
                {importing ? "กำลังนำเข้า…" : "⬆️ เลือกไฟล์หมวดหมู่"}
              </button>
              {importPfCode === "tiktok" && (
                <>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400"><span className="flex-1 border-t border-slate-100" />หรือ<span className="flex-1 border-t border-slate-100" /></div>
                  <button type="button" onClick={importTiktok} disabled={importing}
                    className="w-full h-10 text-sm font-medium border-2 border-slate-300 rounded-lg text-slate-800 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center justify-center gap-1.5">
                    <PlatformIcon code="tiktok" size={16} />ดึงจาก TikTok อัตโนมัติ (ผ่านร้านที่เชื่อมไว้)
                  </button>
                  <p className="text-[10px] text-slate-400">ดึงหมวดหมู่ของ TikTok Shop ไทยจากร้านที่เชื่อมไว้ (อ่านอย่างเดียว) — กดซ้ำได้ หมวดเดิมจะอัปเดตชื่อ การจับคู่ที่ทำไว้ไม่หาย</p>
                </>
              )}
              {GOOGLE_TAXONOMY_CODES.includes(importPfCode) && (
                <>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400"><span className="flex-1 border-t border-slate-100" />หรือ<span className="flex-1 border-t border-slate-100" /></div>
                  <button type="button" onClick={importGoogle} disabled={importing}
                    className="w-full h-10 text-sm font-medium border-2 border-emerald-200 rounded-lg text-emerald-700 bg-emerald-50/40 hover:bg-emerald-50 disabled:opacity-40">
                    🔎 ดึงจาก Google อัตโนมัติ (~5,500 หมวด · อังกฤษ)
                  </button>
                  <p className="text-[10px] text-slate-400">ร้านนี้ใช้หมวดของ Google (Merchant Center) — ดึงจาก Google Product Taxonomy ได้เลย ไม่ต้องอัปไฟล์</p>
                </>
              )}
              {importMsg && <div className="text-xs text-slate-600">{importMsg}</div>}
              {/* นำเข้าผิดไฟล์/ผิดร้าน → ล้างแล้วนำเข้าใหม่ */}
              {importPf && (
                <div className="pt-2 border-t border-slate-100">
                  {clearAsk ? (
                    <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-2.5 space-y-1.5">
                      <p className="text-xs text-slate-700">ล้างหมวดที่นำเข้าทั้งหมดของ <b>{platforms.find((p) => p.id === importPf)?.name_th}</b>? ช่องเลือกหมวดของร้านนี้จะว่างจนกว่าจะนำเข้าใหม่ (การจับคู่ที่ทำไว้ไม่หาย)</p>
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => setClearAsk(false)} disabled={importing} className="h-7 px-2.5 text-xs border border-slate-200 bg-white rounded-md text-slate-600">ไม่ล้าง</button>
                        <button type="button" onClick={() => void clearImported()} disabled={importing} className="h-7 px-2.5 text-xs bg-rose-600 text-white rounded-md hover:bg-rose-700 disabled:opacity-50">{importing ? "กำลังล้าง…" : "ยืนยันล้าง"}</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setClearAsk(true)} disabled={importing} className="text-[11px] text-slate-400 hover:text-rose-600 hover:underline disabled:opacity-40">🗑 นำเข้าผิดไฟล์? ล้างหมวดที่นำเข้าของร้านนี้</button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {pfOpen && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={() => !pfBusy && setPfOpen(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-800">⚙️ ตั้งค่าร้านที่แสดง</h3>
              <button type="button" onClick={() => setPfOpen(false)} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
            </div>
            <div className="p-4">
              <p className="text-[11px] text-slate-400 mb-2">เปิด/ปิด และเรียงลำดับร้าน — มีผลกับทุกที่ที่แสดง “ร้านที่เปิดใช้” (เช่น แท็บแพลตฟอร์มของสินค้า)</p>
              <div className="space-y-1">
                {allPfs.map((p, i) => (
                  <div key={p.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${p.is_active ? "border-slate-200" : "border-slate-100 bg-slate-50"}`}>
                    <div className="flex flex-col leading-none">
                      <button type="button" disabled={i === 0 || pfBusy} onClick={() => void movePf(i, -1)} className="text-slate-400 hover:text-slate-700 disabled:opacity-20 text-[10px]">▲</button>
                      <button type="button" disabled={i === allPfs.length - 1 || pfBusy} onClick={() => void movePf(i, 1)} className="text-slate-400 hover:text-slate-700 disabled:opacity-20 text-[10px]">▼</button>
                    </div>
                    <PlatformIcon code={p.code} iconKey={p.icon_key} size={18} />
                    <span className={`flex-1 text-sm truncate ${p.is_active ? "text-slate-700" : "text-slate-400"}`}>{p.name_th}</span>
                    <button type="button" disabled={pfBusy} onClick={() => void togglePf(p)}
                      className={`text-xs px-2.5 py-1 rounded-full border whitespace-nowrap disabled:opacity-50 ${p.is_active ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-slate-500 bg-white border-slate-200"}`}>
                      {p.is_active ? "✓ แสดง" : "ซ่อนอยู่"}
                    </button>
                  </div>
                ))}
                {allPfs.length === 0 && <div className="text-xs text-slate-400 text-center py-6">กำลังโหลด…</div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
