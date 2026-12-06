"use client";

/**
 * 🔎 กล่อง "เติมข้อมูลให้ (ฟรี ไม่ใช้ AI)" — วางลิงก์หน้าสินค้า (นายอินทร์ ฯลฯ) หรือพิมพ์ชื่อภาษาอังกฤษ → ค้นข้อมูลชุด
 * ใช้ที่: ฟอร์มเพิ่มทั้งชุด (เติมช่องในฟอร์ม) · หน้าดูหนังสือ (เติมช่องว่างของชุดเดิม)
 * ค้นผ่าน /api/book-library/lookup-series op "lookup" (ไม่บันทึก) · ผู้เรียกเลือกว่าจะเอาค่าไปใช้ยังไง
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import type { SeriesLookup } from "@/lib/book-series-lookup";

export function SeriesAutofillBox({ onFound, defaultQuery = "", compact = false }: {
  onFound: (r: SeriesLookup) => void;
  defaultQuery?: string;
  compact?: boolean;
}) {
  const [q, setQ] = useState(defaultQuery);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    const t = q.trim();
    if (!t || busy) return;
    setBusy(true); setErr(null);
    try {
      const isUrl = /^https?:\/\//i.test(t);
      const res = await apiFetch("/api/book-library/lookup-series", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "lookup", ...(isUrl ? { url: t } : { q: t }) }),
      });
      const j = await res.json().catch(() => ({}));
      if (j.error || !j.info) { setErr(j.error ?? `ค้นไม่สำเร็จ (${res.status})`); return; }
      onFound(j as SeriesLookup);
    } catch (e) { setErr((e as Error).message ?? "ค้นไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  return (
    <div className={`rounded-lg border border-dashed border-blue-300 bg-blue-50/50 ${compact ? "p-2" : "px-3 py-2.5"}`}>
      <div className="text-xs font-medium text-blue-700 mb-1.5">เติมข้อมูลให้ (ฟรี ไม่ใช้ AI)</div>
      <div className="flex gap-1.5">
        <input value={q} onChange={(e) => { setQ(e.target.value); setErr(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void run(); } }}
          onPaste={(e) => { const t = e.clipboardData.getData("text/plain").trim(); if (/^https?:\/\//i.test(t)) { e.preventDefault(); setQ(t); setTimeout(() => void run(), 0); } }}
          placeholder="วางลิงก์หน้าสินค้านายอินทร์ 1 เล่ม หรือพิมพ์ชื่อภาษาอังกฤษ"
          className="h-8 flex-1 min-w-0 px-2 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-300" />
        <button type="button" onClick={() => void run()} disabled={!q.trim() || busy}
          className="h-8 px-3 text-xs rounded-md border border-blue-300 bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-40 shrink-0">
          {busy ? "กำลังค้น…" : "ค้นข้อมูล"}
        </button>
      </div>
      {err ? <div className="mt-1 text-[11px] text-rose-600">{err}</div>
        : <div className="mt-1 text-[10px] text-slate-400">ลิงก์ร้าน → ผู้แต่ง/ราคา/ชื่ออังกฤษ · ชื่ออังกฤษ → จำนวนเล่ม/จบหรือยัง/หมวด (AniList)</div>}
    </div>
  );
}
