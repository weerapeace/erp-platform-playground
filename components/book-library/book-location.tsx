"use client";
/**
 * 📍 บอกที่เก็บหนังสือ (ข้อเสนอ 3 · ชั้นหนังสือ 3D) — เสียบในหน้าดูหนังสือ / หัวชั้นของคลังหนังสือ
 *   <BookLocationLine bookId=… />  → "อยู่ที่ ห้องนอน · ตู้ A · ชั้น 2 · ดูในชั้น 3D"
 *   useSeriesLocations()           → { [ชื่อชุด]: ["ตู้ A · ชั้น 2", …] } โหลดครั้งเดียวต่อหน้า
 * ข้อมูล: GET /api/book-library/places?book= / ?summary=series
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { onBooksChanged } from "@/lib/book-nav-store";

export function BookLocationLine({ bookId }: { bookId: string }) {
  const [loc, setLoc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () => apiFetch(`/api/book-library/places?book=${encodeURIComponent(bookId)}`).then((r) => r.json())
      .then((j) => { if (alive) setLoc(String(j?.location ?? "")); }).catch(() => { if (alive) setLoc(""); });
    void run();
    const off = onBooksChanged(() => { void run(); });
    return () => { alive = false; off(); };
  }, [bookId]);
  if (loc === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
      <Icon name="map-pin" />
      {loc ? <span>อยู่ที่ <b className="font-medium text-slate-800">{loc}</b></span> : <span className="text-slate-400">ยังไม่ได้จัดเข้าชั้น/กล่อง</span>}
      <a href={`/book-library/shelves?book=${bookId}`} className="ml-auto text-blue-600 hover:underline">{loc ? "ดูในชั้น 3D" : "จัดเข้าชั้น"} ↗</a>
    </div>
  );
}

let cache: Promise<Record<string, string[]>> | null = null;
export function useSeriesLocations(): Record<string, string[]> {
  const [m, setM] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let alive = true;
    const run = (fresh: boolean) => {
      if (fresh || !cache) cache = apiFetch("/api/book-library/places?summary=series").then((r) => r.json()).then((j) => (j?.series ?? {}) as Record<string, string[]>).catch(() => ({}));
      void cache.then((v) => { if (alive) setM(v); });
    };
    run(false);
    const off = onBooksChanged(() => run(true));
    return () => { alive = false; off(); };
  }, []);
  return m;
}

/** ป้ายเล็กบนหัวชั้น: "📍 ตู้ A · ชั้น 2 (+1)" */
export function SeriesLocationBadge({ where }: { where?: string[] }) {
  if (!where?.length) return null;
  return (
    <a href="/book-library/shelves" title={where.join("\n")} onClick={(e) => e.stopPropagation()}
      className="inline-flex max-w-[260px] items-center gap-1 truncate rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-blue-300">
      <Icon name="map-pin" />{where[0].replace(/^ห้อง [^·]+ · /, "")}{where.length > 1 ? ` (+${where.length - 1})` : ""}
    </a>
  );
}
