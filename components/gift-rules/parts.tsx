"use client";

/**
 * 🎁 ชิ้นส่วนหน้า "ของแถมตามยอด" (/master/gift-rules) — ใช้เฉพาะหน้านี้ + หน้าแพ็คอ่านชนิดข้อมูล
 * ตัวเลือกสินค้า = SkuPicker / ParentSkuPicker กลาง (ห้ามทำรายการเลือกเอง) · จำนวน = StepInput กลาง
 */
import { SkuPicker, ParentSkuPicker } from "@/components/pickers";
import { StepInput } from "@/components/step-input";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { GiftItem, GiftNeed, GiftRule, GiftSettings } from "@/lib/gift-rules";

export type ApiRule = GiftRule & { created_by_name: string | null; created_at: string | null; updated_at: string | null; deleted_at: string | null };
export type GiftMeta = {
  platforms: { code: string; name: string; name_en: string | null }[];
  brands: { id: string; name: string; name_en: string | null }[];
  warehouses: { id: string; code: string; name: string }[];
  settings: GiftSettings;
  fee_hist: Record<string, number>;
  can_manage: boolean;
  can_cost: boolean;
  trash_count: number;
};
export type Draft = Omit<GiftRule, "id"> & { id: string | null };

export const baht = (n: number | null | undefined) => (n == null ? "—" : `฿${Math.round(n).toLocaleString("en-US")}`);
/** ISO → "YYYY-MM-DD" เวลาไทย */
export const thDay = (iso: string | null | undefined) => (iso ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10) : "");
export const startIso = (d: string) => (d ? `${d}T00:00:00+07:00` : null);
export const endIso = (d: string) => (d ? `${d}T23:59:59+07:00` : null);
export const shortDay = (d: string, lang: string) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", timeZone: "UTC" }) : "");

/** รายการของแถม (เพิ่มด้วย SkuPicker · แก้จำนวน · ลบ) */
export function GiftItemsEditor({ items, onChange, disabled, max = 10, placeholder }: { items: GiftItem[]; onChange: (v: GiftItem[]) => void; disabled?: boolean; max?: number; placeholder?: string }) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      {items.map((it, i) => (
        <div key={it.sku_id} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5">
          <Icon name="gift" className="shrink-0 text-rose-500" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-[12px] font-semibold text-slate-800">{it.code || "—"}</div>
            <div className="truncate text-[11.5px] text-slate-500">{it.name}</div>
          </div>
          <StepInput value={it.qty} integer min={1} max={99} compact className="h-8 w-[84px]" disabled={disabled} ariaLabel={t("จำนวน", "Qty")}
            onChange={(v) => onChange(items.map((x, k) => (k === i ? { ...x, qty: Math.max(1, Math.min(99, Math.round(v ?? 1))) } : x)))} />
          {!disabled && (
            <button type="button" onClick={() => onChange(items.filter((_, k) => k !== i))} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={t("เอาออก", "Remove")} aria-label={t("เอาออก", "Remove")}>
              <Icon name="delete" />
            </button>
          )}
        </div>
      ))}
      {!disabled && items.length < max && (
        <SkuPicker value={null} placeholder={placeholder ?? t("+ เพิ่มของแถม (ค้นรหัส/ชื่อ หรือยิงบาร์โค้ด)", "+ Add a gift (search code/name or scan)")}
          onChange={(v) => { if (v && !items.some((x) => x.sku_id === v.id)) onChange([...items, { sku_id: v.id, code: v.code, name: v.name, qty: 1 }]); }} />
      )}
    </div>
  );
}

/** สินค้าที่ต้องมีในออเดอร์ (SKU หรือรุ่น) */
export function NeedEditor({ need, onChange, disabled }: { need: GiftNeed[]; onChange: (v: GiftNeed[]) => void; disabled?: boolean }) {
  const t = useT();
  const add = (n: GiftNeed) => { if (!need.some((x) => x.kind === n.kind && x.id === n.id)) onChange([...need, n]); };
  return (
    <div className="space-y-1.5">
      {need.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {need.map((n) => (
            <span key={`${n.kind}:${n.id}`} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-1 text-[12px]">
              <span className={`rounded px-1 text-[10px] font-bold ${n.kind === "parent" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>{n.kind === "parent" ? t("รุ่น", "Model") : "SKU"}</span>
              <span className="truncate font-mono">{n.code}</span>
              {!disabled && <button type="button" onClick={() => onChange(need.filter((x) => !(x.kind === n.kind && x.id === n.id)))} className="rounded-full p-0.5 text-slate-400 hover:text-rose-600" aria-label={t("เอาออก", "Remove")}><Icon name="cancel" size={12} /></button>}
            </span>
          ))}
        </div>
      )}
      {!disabled && need.length < 50 && (
        <div className="grid gap-1.5 sm:grid-cols-2">
          <ParentSkuPicker value={null} disableCreate placeholder={t("+ รุ่น (ทุกสี/ไซซ์)", "+ Model (any colour/size)")} onChange={(v) => v && add({ kind: "parent", id: v.id, code: v.code, name: v.name })} />
          <SkuPicker value={null} placeholder={t("+ SKU ตัวเดียว", "+ Single SKU")} onChange={(v) => v && add({ kind: "sku", id: v.id, code: v.code, name: v.name })} />
        </div>
      )}
    </div>
  );
}

/** หัวข้อส่วนในตัวแก้ */
export function Section({ title, note, icon, children }: { title: string; note?: string; icon?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2">
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-bold text-slate-800">{icon && <Icon name={icon} className="text-slate-500" />}{title}</h3>
        {note && <span className="text-[11.5px] text-slate-400">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** ช่องติ๊ก + คำอธิบาย */
export function Check({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-2 rounded-md px-1 py-1 ${disabled ? "opacity-60" : "cursor-pointer hover:bg-slate-50"}`}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block text-[13px] text-slate-800">{label}</span>
        {hint && <span className="block text-[11.5px] text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}
