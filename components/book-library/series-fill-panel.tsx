"use client";

/**
 * 🔎 เติมข้อมูลชุดเดิม (ฟรี ไม่ใช้ AI) — ในหน้าดูหนังสือ
 * ค้น (ลิงก์ร้าน / ชื่ออังกฤษ) → ติ๊กช่องที่จะเติม → เติม "เฉพาะช่องที่ยังว่าง" ของทุกเล่มในชุด (ช่องที่มีค่าแล้วไม่ทับ)
 * → แจ้งผลมี "ย้อนกลับ" ทั้งรอบ · audit ทุกเล่ม · API /api/book-library/lookup-series op fill / undo
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { SeriesAutofillBox } from "./series-autofill-box";
import type { SeriesLookup } from "@/lib/book-series-lookup";

const ROWS: { key: "title_en" | "author" | "category" | "price" | "series_status"; label: string }[] = [
  { key: "title_en", label: "ชื่ออังกฤษ" }, { key: "author", label: "ผู้แต่ง" }, { key: "category", label: "หมวด" },
  { key: "price", label: "ราคาต่อเล่ม" }, { key: "series_status", label: "ชุดจบหรือยัง" },
];
const show = (k: string, v: unknown) => k === "series_status" ? (v === "ended" ? "จบแล้ว" : v === "ongoing" ? "ยังไม่จบ" : "") : v == null ? "" : String(v);

export function SeriesFillPanel({ series, defaultQuery, onDone, onClose }: {
  series: string; defaultQuery: string; onDone: () => void; onClose: () => void;
}) {
  const toast = useToast();
  const [found, setFound] = useState<SeriesLookup | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const post = async (body: unknown) => {
    const res = await apiFetch("/api/book-library/lookup-series", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { error?: string | null; changed?: number; before?: unknown[]; restored?: number };
  };

  const onFound = (r: SeriesLookup) => {
    setFound(r);
    setPick(new Set(ROWS.filter((x) => show(x.key, r.info[x.key])).map((x) => x.key)));
  };

  const fill = async () => {
    if (!found || pick.size === 0 || busy) return;
    setBusy(true);
    const j = await post({ op: "fill", series, info: found.info, fields: [...pick] });
    setBusy(false);
    if (j.error) { toast.error(j.error); return; }
    if (!j.changed) { toast.info("ทุกเล่มในชุดมีค่าในช่องที่เลือกครบแล้ว — ไม่ได้เติมเพิ่ม"); return; }
    const before = j.before ?? [];
    onDone();
    onClose();
    toast.undo(`เติมข้อมูลชุด "${series}" ให้ ${j.changed} เล่ม`, async () => {
      const u = await post({ op: "undo", items: before });
      if (u.error) toast.error(u.error); else toast.success(`คืนค่าเดิมแล้ว ${u.restored ?? 0} เล่ม`);
      onDone();
    }, { ms: 15000 });
  };

  return (
    <div className="mt-3 p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">เติมข้อมูลทั้งชุด — {series}</span>
        <button type="button" onClick={onClose} className="text-[11px] text-slate-400 hover:text-slate-600">ปิด</button>
      </div>
      <SeriesAutofillBox onFound={onFound} defaultQuery={defaultQuery} compact />
      {found && (
        <>
          <div className="space-y-1">
            {ROWS.map((x) => {
              const val = show(x.key, found.info[x.key]);
              if (!val) return null;
              return (
                <label key={x.key} className="flex items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={pick.has(x.key)}
                    onChange={(e) => setPick((p) => { const n = new Set(p); if (e.target.checked) n.add(x.key); else n.delete(x.key); return n; })} />
                  <span className="w-20 shrink-0 text-slate-500">{x.label}</span>
                  <span className="flex-1 text-slate-800">{val}
                    {x.key === "price" && found.info.price_ebook && <span className="ml-1.5 px-1 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">ราคาอีบุ๊ก — เช็กก่อน</span>}
                    <span className="ml-1.5 text-[10px] text-emerald-600">จาก {found.from[x.key] ?? "ร้าน"}</span>
                  </span>
                </label>
              );
            })}
            {found.info.total_volumes && <div className="text-[11px] text-slate-500">AniList บอกว่าชุดนี้มี {found.info.total_volumes} เล่ม</div>}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void fill()} disabled={busy || pick.size === 0}
              className="h-8 px-3 text-xs rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">
              {busy ? "กำลังเติม…" : "เติมช่องว่างทั้งชุด"}
            </button>
            <span className="text-[10px] text-slate-400">เติมเฉพาะเล่มที่ช่องนั้นยังว่าง · ช่องที่มีค่าแล้วไม่ทับ · ย้อนกลับได้</span>
          </div>
        </>
      )}
    </div>
  );
}
