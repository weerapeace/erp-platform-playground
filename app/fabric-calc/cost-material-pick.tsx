"use client";

/**
 * เลือกผ้าจาก "วัตถุดิบที่ตีราคา" (design_price_items · เจ้าของขอ 2026-12-02) — แท็บคู่กับตัวเลือก SKU ในหน้าคำนวณผ้า
 *   ข้อมูล /api/design-sheets/price-items (ต้องสิทธิ์ดูต้นทุน · ไม่มีสิทธิ์ = แจ้ง) · ตัวที่มีหน้ากว้างขึ้นก่อน ที่ไม่มีซ่อนไว้กดดูได้
 *   เลือกแล้ว → หน้าคำนวณเติมหน้ากว้าง/ราคา · ผูก SKU ตัวเดียว → ดึงสต็อก SKU นั้น (buy-calc applyCostMat)
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { PriceItem } from "@/app/api/design-sheets/price-items/route";

export type CostMat = Pick<PriceItem, "id" | "name" | "code" | "face_width_cm" | "price_per_unit" | "uom" | "sku_latest_price" | "sku_latest_currency" | "last_used_price" | "sku_codes">;

let cache: { items: CostMat[]; restricted: boolean } | null = null;
/** โหลดครั้งเดียวต่อหน้า (ใช้ทั้งแท็บนี้และตอนจับคู่ชื่อวัสดุจากใบงาน) */
export async function loadCostMats(): Promise<{ items: CostMat[]; restricted: boolean }> {
  if (cache) return cache;
  const j = await apiFetch("/api/design-sheets/price-items", { cache: "no-store" }).then((r) => r.json());
  const res = { items: ((j.data ?? []) as PriceItem[]) as CostMat[], restricted: !!j.restricted };
  cache = res;
  return res;
}

/** ราคาให้เลือก: ตั้งไว้ / ซื้อจริงล่าสุด (บาท) / เคยใช้ตีราคา */
export type CostPriceKind = "set" | "latest" | "used";
export function costPriceOptions(m: CostMat): { key: CostPriceKind; label: string; value: number }[] {
  const out: { key: CostPriceKind; label: string; value: number }[] = [];
  if (Number(m.price_per_unit) > 0) out.push({ key: "set", label: "ราคาตั้ง", value: Number(m.price_per_unit) });
  if (Number(m.sku_latest_price) > 0 && (!m.sku_latest_currency || m.sku_latest_currency === "THB")) out.push({ key: "latest", label: "ซื้อจริงล่าสุด", value: Number(m.sku_latest_price) });
  if (Number(m.last_used_price) > 0) out.push({ key: "used", label: "เคยใช้ตีราคา", value: Number(m.last_used_price) });
  return out;
}

export function CostMaterialPicker({ value, onPick }: { value: CostMat | null; onPick: (m: CostMat) => void }) {
  const [data, setData] = useState<{ items: CostMat[]; restricted: boolean } | null>(cache);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { if (!data) loadCostMats().then(setData).catch(() => setErr("โหลดรายการวัตถุดิบตีราคาไม่สำเร็จ")); }, [data]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = (data?.items ?? []).filter((m) => !s || `${m.name} ${m.code ?? ""}`.toLowerCase().includes(s));
    const withFace = all.filter((m) => Number(m.face_width_cm) > 0);
    return { shown: showAll ? [...withFace, ...all.filter((m) => !(Number(m.face_width_cm) > 0))] : withFace, hidden: all.length - withFace.length };
  }, [data, q, showAll]);

  if (err) return <div className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{err}</div>;
  if (!data) return <div className="px-2 py-3 text-[12px] text-slate-400">กำลังโหลด…</div>;
  if (data.restricted) return <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">ไม่มีสิทธิ์ดูต้นทุน — รายการนี้มีราคาวัสดุ</div>;
  return (
    <div className="space-y-1.5">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อวัสดุตีราคา…" className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-indigo-400" />
      <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white">
        {list.shown.length === 0 && <div className="px-3 py-4 text-center text-[12px] text-slate-400">{q ? "ไม่พบวัสดุที่ค้น" : "ยังไม่มีวัสดุตีราคาที่ใส่หน้ากว้าง"}</div>}
        {list.shown.map((m) => {
          const on = value?.id === m.id;
          const p = costPriceOptions(m)[0];
          return (
            <button key={m.id} type="button" onClick={() => onPick(m)} className={`flex w-full items-center gap-2 border-b border-slate-100 px-2.5 py-1.5 text-left text-[12.5px] last:border-0 ${on ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{m.name}{m.code && <span className="ml-1 text-[11px] font-normal text-slate-400">{m.code}</span>}</span>
              {Number(m.face_width_cm) > 0 ? <span className="shrink-0 rounded bg-emerald-50 px-1.5 text-[11px] text-emerald-700">หน้า {m.face_width_cm}</span> : <span className="shrink-0 text-[11px] text-slate-300">ไม่มีหน้ากว้าง</span>}
              {p && <span className="shrink-0 text-[11px] tabular-nums text-slate-500">฿{p.value.toLocaleString("th-TH")}/{m.uom || "หลา"}</span>}
              {(m.sku_codes?.length ?? 0) === 1 && <span className="hidden shrink-0 text-[10.5px] text-indigo-500 sm:inline">ผูก SKU</span>}
            </button>
          );
        })}
      </div>
      {list.hidden > 0 && <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[11.5px] text-indigo-600 hover:underline">{showAll ? "ซ่อนวัสดุที่ไม่มีหน้ากว้าง" : `แสดงวัสดุที่ไม่มีหน้ากว้างด้วย (${list.hidden})`}</button>}
    </div>
  );
}
