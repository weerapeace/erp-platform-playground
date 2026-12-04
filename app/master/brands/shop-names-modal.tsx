"use client";
/**
 * ป๊อป "ชื่อบนร้าน" (หน้า /master/brands · ปุ่ม ⋯ ท้ายแถว) — ชื่อแบรนด์ที่ส่งขึ้น Lazada / Shopee / TikTok
 * เจ้าของเลือกแบบ A + ข้อ 1, 2, 3 (2026-12-04): ช่องว่าง = ระบบเลือกให้ (โชว์ค่าที่จะส่ง + มาจากไหน) · บันทึกแล้วมีปุ่มย้อนกลับ
 * กติกาเลือกชื่อ = lib/shop-brand-names · API = /api/brands/shop-names · แบรนด์ใน ERP ไม่เปลี่ยน
 * ของกลาง: ERPModal · SaveButton · useToast (undo) · LoadingState / ErrorState · Icon
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { LoadingState, ErrorState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { ShopBrandNameRow } from "@/app/api/brands/shop-names/route";
import type { BrandShop } from "@/lib/shop-brand-names";

const SHOP_LABEL: Record<BrandShop, string> = { lazada: "Lazada", shopee: "Shopee", tiktok: "TikTok" };
const SHOP_HINT: Partial<Record<BrandShop, string>> = {
  shopee: "Shopee ใช้แบรนด์จากสินค้าแบบบนร้าน — ชื่อนี้ใช้หาสินค้าแบบที่แบรนด์ตรงกัน",
  tiktok: "ใช้ค้นแบรนด์ในรายชื่อแบรนด์ของร้านบน TikTok",
};
type Names = Record<BrandShop, string>;
const EMPTY: Names = { lazada: "", shopee: "", tiktok: "" };

export function ShopBrandNamesModal({ brand, canEdit, onClose }: { brand: { id: string; name: string } | null; canEdit: boolean; onClose: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<ShopBrandNameRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<Names>(EMPTY);
  const [orig, setOrig] = useState<Names>(EMPTY);

  const load = useCallback(async (id: string) => {
    setErr(null); setRows(null);
    try {
      const r = await apiFetch(`/api/brands/shop-names?brand_id=${encodeURIComponent(id)}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      const list = j.rows as ShopBrandNameRow[];
      const n = { ...EMPTY }; for (const x of list) n[x.shop] = x.setting ?? "";
      setRows(list); setNames(n); setOrig(n);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { if (brand) void load(brand.id); }, [brand, load]);

  const dirty = (Object.keys(EMPTY) as BrandShop[]).some((s) => names[s].trim() !== orig[s].trim());
  const put = async (id: string, n: Partial<Record<BrandShop, string | null>>) => {
    const r = await apiFetch("/api/brands/shop-names", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: id, names: n }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
    return j as { before: Record<BrandShop, string | null>; changed: boolean };
  };
  const save = async () => {
    if (!brand) return;
    try {
      const res = await put(brand.id, names);
      const id = brand.id, label = brand.name;
      onClose();
      if (res.changed) toast.undo(`บันทึกชื่อบนร้านของ ${label} แล้ว`, async () => {
        try { await put(id, res.before); toast.success("ย้อนกลับแล้ว"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 10000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
  };

  return (
    <ERPModal
      open={!!brand} onClose={onClose} size="md" hasUnsavedChanges={dirty}
      title={`ชื่อบนร้าน · ${brand?.name ?? ""}`}
      description="ชื่อแบรนด์ที่ส่งขึ้นแต่ละร้าน — ว่าง = ระบบเลือกให้ (ชื่อแบรนด์ใน ERP ไม่เปลี่ยน)"
      footer={canEdit ? (
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">ยกเลิก</button>
          <SaveButton onSave={save} disabled={!dirty || !rows} />
        </div>
      ) : undefined}
    >
      {err ? <ErrorState title="โหลดชื่อบนร้านไม่สำเร็จ" hint={err} onRetry={() => brand && void load(brand.id)} />
        : !rows ? <LoadingState rows={3} />
        : (
          <div className="divide-y divide-slate-100">
            {rows.map((r) => {
              const auto = r.auto.noBrand ? "ไม่มีแบรนด์ (No Brand)" : r.auto.name ?? "—";
              const v = names[r.shop];
              return (
                <div key={r.shop} className="grid gap-1.5 py-3 sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-3">
                  <div className="pt-0 text-sm font-medium text-slate-700 sm:pt-2">{SHOP_LABEL[r.shop]}</div>
                  <div className="min-w-0">
                    <div className="relative">
                      <input
                        value={v} disabled={!canEdit} maxLength={120}
                        onChange={(e) => setNames((n) => ({ ...n, [r.shop]: e.target.value }))}
                        placeholder={auto}
                        aria-label={`ชื่อแบรนด์บน ${SHOP_LABEL[r.shop]}`}
                        className="h-9 w-full rounded-lg border border-slate-200 px-3 pr-8 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50"
                      />
                      {canEdit && v && (
                        <button type="button" onClick={() => setNames((n) => ({ ...n, [r.shop]: "" }))} title="ล้าง = กลับไปให้ระบบเลือก" aria-label="ล้างชื่อ"
                          className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700">×</button>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-slate-500">
                      {v.trim() ? <>ส่ง <b className="font-medium text-slate-700">{v.trim()}</b> · ตั้งเอง (ล้างช่อง = กลับไปอัตโนมัติ: {auto})</>
                        : <>อัตโนมัติ: <b className="font-medium text-slate-700">{auto}</b> · {r.auto.src}</>}
                    </div>
                    {SHOP_HINT[r.shop] && <div className="mt-0.5 flex items-start gap-1 text-[11px] text-slate-400"><Icon name="info" /> {SHOP_HINT[r.shop]}</div>}
                  </div>
                </div>
              );
            })}
            <div className="pt-3 text-[11px] text-slate-400">ตั้งเฉพาะสินค้าตัวเดียวได้ที่หน้าลงสินค้า Lazada (ช่องแบรนด์) — ค่าในร่างมาก่อนค่าที่ตั้งที่นี่</div>
          </div>
        )}
    </ERPModal>
  );
}
