"use client";

// ============================================================
// ขั้น 2 "ข้อมูลสินค้า" ของป๊อป ✨ ให้ AI ร่างรายละเอียดสินค้า (เจ้าของเลือก 2026-12-13 รอบ 6)
//   แบรนด์ (ใครก็เปลี่ยนได้ · มีประวัติ) · Collection · ชื่อรุ่น (อังกฤษช่องเดียว) · ราคาขาย/ราคาก่อนลด
//   ประกัน (บังคับช่องเดียว · AI ไม่เดา) · Size description · Special description (เลือก 1 + เพิ่มตัวเลือก)
//   ติ๊ก "ใส่จุดเด่นเอง" = กางส่วนจุดเด่นเดิม (children) · ไม่ติ๊ก = AI คิดจากรูปให้
//   มือถือ: แต่ละส่วนพับได้ · ค่าที่กรอกลงฟอร์มตอนกด "ใส่ลงฟอร์ม" เท่านั้น (ยังไม่บันทึก)
// ============================================================

import { useEffect, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { CentralCategoryPicker, centralCatLabel } from "@/components/central-category-picker";
import { RelationPicker } from "@/components/relation-picker";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { Spinner } from "@/components/spinner";
import { WarrantySelect } from "@/components/ai-product-detail/wizard-parts";
import type { DraftSetup } from "@/lib/ai-draft-setup";

export type ProductInfo = {
  brand_id: string; brand_name: string;
  collection_id: string; collection_name: string;
  model_name: string;
  sale_price: string; fake_price: string;
  warranty: string;
  size_description_id: string; special_description_id: string;
  /** หมวดกลางสำหรับลงขาย (platform_central_categories) — ว่างไว้ได้ AI เลือกให้ตอนร่าง (2026-12-14) */
  platform_category_id: string;
};

/** หมวดกลางที่ AI เสนอ (จาก /api/ai/product-detail) */
export type CatSuggest = { id: string; confident: boolean; alternatives: string[] };

/** ตัวเลือกหมวดกลางที่ AI เสนอเมื่อ "ไม่มั่นใจ" — กดเลือก 1 จาก 3 (เจ้าของเลือก 2026-12-14 ข้อ 4) */
export function CentralCategoryChoice({ suggest, value, onPick }: { suggest: CatSuggest | null; value: string; onPick: (id: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const [cats, setCats] = useState<{ id: string; name: string; name_en?: string | null }[]>([]);
  useEffect(() => {
    if (!suggest || suggest.confident) return;
    apiFetch("/api/platform-central-categories").then((r) => r.json()).then((j) => setCats((j.data ?? []) as { id: string; name: string; name_en?: string | null }[])).catch(() => setCats([]));
  }, [suggest]);
  if (!suggest || suggest.confident) return null;
  const ids = [suggest.id, ...suggest.alternatives].slice(0, 3);
  const named = ids.map((id) => cats.find((c) => c.id === id)).filter((c): c is { id: string; name: string; name_en?: string | null } => !!c);
  if (!named.length) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
      <p className="text-[12px] text-amber-800 mb-1.5">{t("AI ไม่แน่ใจหมวดกลางสำหรับลงขาย — กดเลือกหมวดที่ถูก", "AI isn't sure about the central listing category — pick the right one")}</p>
      <div className="flex flex-wrap gap-1.5">
        {named.map((c) => {
          const on = value === c.id;
          return <button key={c.id} type="button" onClick={() => onPick(c.id)}
            className={`h-7 px-2.5 text-[12px] rounded-full border ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-amber-300 text-slate-700 hover:bg-amber-100"}`}>
            {on ? "✓ " : ""}{centralCatLabel(c, lang === "en" ? "en" : "th")}
          </button>;
        })}
      </div>
    </div>
  );
}

const BRAND_CFG = { target_table: "brands", target_label_field: "name", target_module_key: "brands", target_search_fields: ["name"] };
const COLL_CFG = { target_table: "collections", target_label_field: "name", target_module_key: "collections", target_search_fields: ["name"], allow_create: true };
const NO_WARRANTY = "ไม่มีรับประกัน";
const THAI_RE = /[฀-๿]/;

/** ส่วนพับได้ (มือถือกดพับ · PC เปิดไว้) */
function Section({ title, children, defaultOpen = true, badge }: { title: string; children: React.ReactNode; defaultOpen?: boolean; badge?: React.ReactNode }) {
  return (
    <details open={defaultOpen} className="group rounded-lg border border-slate-200 bg-white">
      <summary className="flex items-center gap-2 px-3 py-2 cursor-pointer select-none list-none text-[12.5px] font-semibold text-slate-700">
        <span className="text-slate-400 group-open:rotate-90 transition-transform">▸</span>
        <span className="flex-1">{title}</span>{badge}
      </summary>
      <div className="px-3 pb-3 pt-0.5 space-y-2.5">{children}</div>
    </details>
  );
}

/** เลือก 1 รายการจากตารางกลาง (size_descriptions / special_descriptions) + เพิ่มตัวเลือกใหม่ได้ในที่
 *  ชื่ออังกฤษ (name_en · 2026-12-13): จอภาษาอังกฤษโชว์ name_en (ว่าง = ชื่อไทย) · แก้ชื่อเดิมที่หน้า คำอธิบายขนาด / คำอธิบายพิเศษ */
function RefPickNew({ entity, value, onChange }: { entity: string; value: string; onChange: (v: string) => void }) {
  const t = useT();
  const toast = useToast();
  const [opts, setOpts] = useState<{ id: string; name: string; name_en: string }[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => apiFetch(`/api/master-v2/${entity}?limit=500`).then((r) => r.json())
    .then((j) => setOpts(((j.data ?? []) as { id: string; name?: string | null; name_en?: string | null; is_active?: boolean | null }[]).filter((x) => x.is_active !== false).map((x) => ({ id: String(x.id), name: String(x.name ?? x.id), name_en: String(x.name_en ?? "").trim() }))))
    .catch(() => setOpts([]));
  useEffect(() => { void load(); }, [entity]);   // eslint-disable-line react-hooks/exhaustive-deps
  const create = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    try {
      const j = await apiFetch(`/api/master-v2/${entity}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n, name_en: nameEn.trim() || undefined }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      const id = String(j.data?.id ?? "");
      await load();
      if (id) onChange(id);
      setAdding(false); setName(""); setNameEn("");
      // ย้อนกลับ = ซ่อนตัวเลือก (is_active=false · ไม่ลบจริง) แล้วล้างที่เลือก
      toast.undo(t(`เพิ่ม “${n}” แล้ว`, `Added “${n}”`), async () => {
        if (!id) return;
        await apiFetch(`/api/master-v2/${entity}/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_active: false }) }).catch(() => null);
        onChange(""); await load();
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มไม่สำเร็จ", "Couldn't add")); }
    finally { setBusy(false); }
  };
  if (opts === null) return <p className="text-[12px] text-slate-400"><Spinner /></p>;
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 min-w-0 h-9 px-2 text-[13px] border border-slate-200 rounded-lg bg-white">
          <option value="">{t("— ไม่ระบุ —", "— none —")}</option>
          {opts.map((o) => <option key={o.id} value={o.id}>{t(o.name, o.name_en || o.name)}</option>)}
        </select>
        <button type="button" onClick={() => setAdding((v) => !v)} className="shrink-0 h-9 px-2.5 text-[12px] rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50">{t("＋ ใหม่", "＋ New")}</button>
      </div>
      {adding && (
        <div className="flex flex-wrap sm:flex-nowrap gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={t("ชื่อไทย", "Thai name")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(); } }}
            className="flex-1 min-w-0 h-8 px-2 text-[12.5px] border border-slate-200 rounded-lg" />
          <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(); } }}
            className="flex-1 min-w-0 h-8 px-2 text-[12.5px] border border-slate-200 rounded-lg" />
          <button type="button" onClick={() => void create()} disabled={busy || !name.trim()} className="h-8 px-2.5 text-[12px] font-medium rounded-lg bg-slate-700 text-white disabled:opacity-40">{busy ? <Spinner /> : t("เพิ่ม", "Add")}</button>
        </div>
      )}
    </div>
  );
}

export function ProductInfoStep({ info, setInfo, current, setup, saveSetup, canTpl, canPrice, ownHighlights, setOwnHighlights, highlights, catSuggest = null }: {
  /** หมวดกลางที่ AI เสนอรอบล่าสุด (ไม่มั่นใจ = โชว์ตัวเลือกให้กด) */
  catSuggest?: CatSuggest | null;
  info: ProductInfo;
  setInfo: (fn: (p: ProductInfo) => ProductInfo) => void;
  current: Record<string, unknown>;
  setup: DraftSetup | null;
  saveSetup: (s: DraftSetup) => Promise<void>;
  canTpl: boolean;
  /** เห็น/แก้ราคาได้ไหม (ช่องราคาเป็นข้อมูลอ่อนไหว products.cost.view) */
  canPrice: boolean;
  ownHighlights: boolean;
  setOwnHighlights: (v: boolean) => void;
  /** ส่วนจุดเด่น/หัวข้อ/วัสดุ/ช่อง ของเดิม (กางเมื่อติ๊ก "ใส่จุดเด่นเอง") */
  highlights: React.ReactNode;
}) {
  const t = useT();
  const { lang } = useLang();
  const set = <K extends keyof ProductInfo>(k: K, v: ProductInfo[K]) => setInfo((p) => ({ ...p, [k]: v }));
  const label = "block text-[12px] font-medium text-slate-600 mb-1";
  const sale = Number(info.sale_price), fake = Number(info.fake_price);
  const priceWarn = info.fake_price.trim() && info.sale_price.trim() && !(fake > sale);
  const warrantyMiss = !info.warranty.trim();
  const brandChanged = (info.brand_id || "") !== String(current.brand_id ?? "");

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2 px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-[12px] text-sky-800">
        <span>ℹ️</span>
        <span>{t("ตอน AI ร่าง จะดูรูปแล้วเติมให้: วัสดุ · ขนาด · น้ำหนัก · สาย/หูหิ้ว · กล่องไปรษณีย์ · ชิ้นในชุด · ลาย · ชื่อสีที่ขาด — ขั้นนี้กรอกเฉพาะที่ AI รู้เองไม่ได้",
          "While drafting, AI reads the photos and fills: material · size · weight · strap/handle · parcel box · pieces · pattern · missing colour names — this step is only for what AI can't know")}</span>
      </div>

      <Section title={t("แบรนด์ & รุ่น", "Brand & model")}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <span className={label}>{t("แบรนด์", "Brand")}</span>
            <RelationPicker value={info.brand_id || null} config={BRAND_CFG} placeholder={t("เลือกแบรนด์", "Pick a brand")}
              onChange={(v, o) => setInfo((p) => ({ ...p, brand_id: v ?? "", brand_name: o?.label ? String(o.label) : "" }))} />
            {brandChanged && <p className="mt-1 text-[11px] text-amber-700">{t("เปลี่ยนแบรนด์ — มีประวัติ ย้อนกลับได้ · ร่างลงร้านจะติดป้ายให้ตรวจ", "Brand changed — history kept, undoable · shop drafts get flagged for review")}</p>}
          </div>
          <div>
            <span className={label}>Collection</span>
            <RelationPicker value={info.collection_id || null} config={COLL_CFG} placeholder={t("ไม่มี Collection", "No collection")}
              onChange={(v, o) => setInfo((p) => ({ ...p, collection_id: v ?? "", collection_name: o?.label ? String(o.label) : "" }))} />
          </div>
          <div className="sm:col-span-2">
            <span className={label}>{t("ชื่อรุ่น (ภาษาอังกฤษ)", "Model name (English)")}</span>
            <input value={info.model_name} onChange={(e) => set("model_name", e.target.value.slice(0, 80))} placeholder={t("เช่น Tote The 1", "e.g. Tote The 1")}
              className={`w-full h-9 px-2.5 text-[13px] border rounded-lg ${THAI_RE.test(info.model_name) ? "border-amber-300" : "border-slate-200"}`} />
            <p className="mt-0.5 text-[11px] text-slate-400">
              {THAI_RE.test(info.model_name) ? <span className="text-amber-700">{t("ชื่อรุ่นควรเป็นภาษาอังกฤษ — ใช้เหมือนกันทั้งสองภาษา", "Model name should be English — used for both languages")}</span>
                : t("ชื่อเรียกรุ่นสั้น ๆ ใช้เหมือนกันทั้งไทย/อังกฤษ · ถ้าไม่มี Collection ระบบใช้ชื่อรุ่นแทนใน Name Platform", "Short model name, same in both languages · used in Name Platform when there's no collection")}
            </p>
          </div>
        </div>
      </Section>

      <Section title={t("หมวดกลางสำหรับลงขาย", "Central listing category")}>
        <CentralCategoryPicker value={info.platform_category_id || null} onChange={(id) => set("platform_category_id", id ?? "")}
          showMap={false} lang={lang === "en" ? "en" : "th"} placeholder={t("— ว่างไว้ได้ AI เลือกให้ตอนร่าง —", "— Leave empty, AI picks one while drafting —")} />
        <CentralCategoryChoice suggest={catSuggest} value={info.platform_category_id} onPick={(id) => set("platform_category_id", id)} />
        <p className="text-[11px] text-slate-400">{t("ใช้ตอนลงขายทุกร้าน + เช็กลิสต์รูป · AI เลือกจากรายการหมวดที่มีจริงเท่านั้น", "Used for every shop listing + the photo checklist · AI only picks from the real category list")}</p>
      </Section>

      <Section title={t("ราคา & ประกัน", "Price & warranty")} badge={warrantyMiss ? <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> : null}>
        {canPrice ? (
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block"><span className={label}>{t("ราคาขาย (บาท)", "Selling price (THB)")}</span>
              <input value={info.sale_price} inputMode="decimal" onChange={(e) => set("sale_price", e.target.value.replace(/[^\d.]/g, ""))} className="w-full h-9 px-2.5 text-[13px] border border-slate-200 rounded-lg tabular-nums" /></label>
            <label className="block"><span className={label}>{t("ราคาก่อนลด (บาท)", "Price before discount (THB)")}</span>
              <input value={info.fake_price} inputMode="decimal" placeholder="—" onChange={(e) => set("fake_price", e.target.value.replace(/[^\d.]/g, ""))}
                className={`w-full h-9 px-2.5 text-[13px] border rounded-lg tabular-nums ${priceWarn ? "border-amber-300" : "border-slate-200"}`} /></label>
            {priceWarn && <p className="col-span-2 text-[11.5px] text-amber-700">⚠️ {t("ราคาก่อนลดต้องมากกว่าราคาขาย ไม่งั้นร้านจะไม่โชว์ส่วนลด", "Price before discount must be higher than the selling price, or shops won't show a discount")}</p>}
            <p className="col-span-2 text-[11px] text-slate-400">{t("ใช้ในพรีวิวหน้าร้าน · AI ไม่เขียนราคาลงข้อความ", "Used in the shop preview · AI never writes prices into the text")}</p>
          </div>
        ) : <p className="text-[11.5px] text-slate-400">{t("ช่องราคาเห็นเฉพาะผู้มีสิทธิ์ดูราคา", "Prices are visible only to people allowed to see them")}</p>}
        <div>
          <span className={`${label} ${warrantyMiss ? "text-rose-600" : ""}`}>{t("ประกัน", "Warranty")} <span className="text-rose-500">*</span>
            <span className="ml-1 font-normal text-slate-400">{t("· AI ไม่เดาประกัน", "· AI never guesses this")}</span></span>
          <div className="flex flex-wrap gap-1.5 mb-1.5">
            {[NO_WARRANTY, ...(setup?.warranty_options ?? []).filter((w) => w !== NO_WARRANTY).slice(0, 5)].map((w) => {
              const on = info.warranty.trim() === w;
              return <button key={w} type="button" onClick={() => set("warranty", on ? "" : w)}
                className={`h-7 px-2.5 text-[12px] rounded-full border ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{on ? "✓ " : ""}{w}</button>;
            })}
          </div>
          <WarrantySelect value={info.warranty} onChange={(v) => set("warranty", v)} setup={setup} save={saveSetup} canEdit={canTpl} invalid={warrantyMiss} />
          {warrantyMiss && <p className="mt-1 text-[11.5px] text-rose-600">{t("● จำเป็น: เลือกประกัน (หรือ “ไม่มีรับประกัน”) ก่อนให้ AI ร่าง", "● Required: choose a warranty (or “no warranty”) before drafting")}</p>}
        </div>
      </Section>

      <Section title={t("คำอธิบายขนาด & พิเศษ (ไม่บังคับ)", "Size & special description (optional)")} defaultOpen={!!(info.size_description_id || info.special_description_id)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div><span className={label}>Size description</span><RefPickNew entity="size_descriptions" value={info.size_description_id} onChange={(v) => set("size_description_id", v)} /></div>
          <div><span className={label}>Special description</span><RefPickNew entity="special_descriptions" value={info.special_description_id} onChange={(v) => set("special_description_id", v)} /></div>
        </div>
      </Section>

      <div className="rounded-lg border border-slate-200 bg-white">
        <label className="flex items-center gap-2 px-3 py-2 cursor-pointer text-[12.5px] text-slate-700">
          <input type="checkbox" checked={ownHighlights} onChange={(e) => setOwnHighlights(e.target.checked)} className="h-4 w-4 accent-fuchsia-600" />
          <span className="font-semibold">{t("ใส่จุดเด่นเอง", "Enter highlights myself")}</span>
          <span className="text-[11.5px] text-slate-400">{t("(ไม่ติ๊ก = AI คิดจากรูปให้)", "(unticked = AI works them out from the photos)")}</span>
        </label>
        {ownHighlights && <div className="px-3 pb-3 space-y-3 border-t border-slate-100 pt-2.5">{highlights}</div>}
      </div>
    </div>
  );
}

/** ค่าตั้งต้นของขั้นข้อมูลสินค้า จากฟอร์ม (ราคา: ช่องของรุ่น → ราคาต่ำสุดของ SKU ลูก) */
export function initialInfo(current: Record<string, unknown>, skuPrices: { list_price: number | null; fake_price: number | null }[]): ProductInfo {
  const s = (k: string) => (current[k] === null || current[k] === undefined ? "" : String(current[k]));
  const minOf = (k: "list_price" | "fake_price") => {
    const v = skuPrices.map((x) => Number(x[k])).filter((n) => Number.isFinite(n) && n > 0);
    return v.length ? String(Math.min(...v)) : "";
  };
  return {
    brand_id: s("brand_id"), brand_name: "",
    collection_id: s("collection_id"), collection_name: "",
    model_name: s("model_name") || s("model_name_en"),
    sale_price: s("sale_price") || minOf("list_price"),
    fake_price: s("fake_price") || minOf("fake_price"),
    warranty: s("warranty"),
    size_description_id: s("size_description_id"), special_description_id: s("special_description_id"),
    platform_category_id: s("platform_category_id"),
  };
}
