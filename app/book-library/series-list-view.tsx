"use client";

/**
 * 📋 มุมมอง "รวมเป็นเรื่อง" ของชั้นหนังสือ — หนึ่งแถว = หนึ่งเรื่อง (ชุด)
 * แถว: ปก · ชื่อเรื่อง (+อังกฤษ) · จำนวนเล่ม · มี/อยากได้/ขาดเล่มไหน · สถานะชุด · ปุ่มแก้ชื่อ / จัดการชุด
 * กดแถว = กางดูเลขเล่ม (สีตามสถานะ · เล่มที่ขาดกรอบประ) · กดเลขเล่ม = เปิดหน้าดูเล่มนั้น
 * ตัวกรองด่วน: ทั้งหมด · ยังขาดเล่ม · ยังไม่จบ · มีเล่มอยากได้ (ใช้ร่วมกับช่องค้น/ตัวกรองสถานะบนหัวชั้น)
 * ข้อมูลมาจากชั้นหนังสือ (โหลดครั้งเดียว ไม่ยิงซ้ำ) · คิดทั้งเรื่องด้วย lib/book-series
 */

import { useMemo, useState } from "react";
import { r2ImageUrl } from "@/lib/r2-image";
import { getStatusStyle } from "@/lib/status-config";
import { bookVolumeNum, seriesEnOf, seriesVolumeSummary, volumeRangeText } from "@/lib/book-series";
import { SeriesRenameModal } from "./series-rename-modal";

export type SeriesListBook = {
  id: string; title: string; title_en: string; author: string; series: string; volume: string;
  category: string; status: string; series_status: string; cover_r2_key: string | null;
};

const NO_SERIES = "__no_series__";
const FILTERS = [
  { key: "all",      label: "ทั้งหมด" },
  { key: "missing",  label: "ยังขาดเล่ม" },
  { key: "ongoing",  label: "ยังไม่จบ" },
  { key: "wishlist", label: "มีเล่มอยากได้" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const SERIES_BADGE: Record<string, { label: string; cls: string }> = {
  ended:   { label: "จบแล้ว",   cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  ongoing: { label: "ยังไม่จบ", cls: "bg-amber-50 text-amber-700 border-amber-200" },
};
type FilterRow = { sum: { missing: number[] } | null; seriesStatus: string; wish: number };
const passFilter = (s: FilterRow, f: FilterKey) =>
  f === "all" ? true
  : f === "missing" ? (s.sum?.missing.length ?? 0) > 0
  : f === "ongoing" ? s.seriesStatus === "ongoing"
  : s.wish > 0;
const volOrder = (v: string) => bookVolumeNum(v) ?? Number.MAX_SAFE_INTEGER;

export function BookSeriesListView({ books, q, status, canEdit, onOpenBook, onEditSeries, onAddMissing, onChanged }: {
  /** ทุกเล่มในคลัง (สถิติทั้งเรื่องคิดจากทุกเล่ม ไม่ขึ้นกับตัวกรอง) */
  books: SeriesListBook[];
  q: string;
  status: string | null;
  canEdit: boolean;
  onOpenBook: (id: string) => void;
  onEditSeries: (series: string) => void;
  onAddMissing: (series: string, nums: number[]) => void;
  onChanged: () => void;
}) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);

  /** สรุปทุกเรื่อง (ยังไม่กรอง) */
  const all = useMemo(() => {
    const groups = new Map<string, SeriesListBook[]>();
    for (const b of books) {
      const key = (b.series ?? "").trim() || NO_SERIES;
      const g = groups.get(key); if (g) g.push(b); else groups.set(key, [b]);
    }
    return [...groups.entries()]
      .sort((a, b) => (a[0] === NO_SERIES ? 1 : 0) - (b[0] === NO_SERIES ? 1 : 0) || a[0].localeCompare(b[0], "th"))
      .map(([key, list]) => {
        const sorted = [...list].sort((x, y) => volOrder(x.volume) - volOrder(y.volume) || x.title.localeCompare(y.title, "th"));
        const sum = key === NO_SERIES ? null : seriesVolumeSummary(list.map((b) => b.volume));
        return {
          key,
          label: key === NO_SERIES ? "ไม่ได้จัดชุด" : key,
          labelEn: key === NO_SERIES ? "" : seriesEnOf(list.find((b) => (b.title_en ?? "").trim())?.title_en ?? ""),
          books: sorted,
          sum,
          seriesStatus: key === NO_SERIES ? "" : (list.find((b) => b.series_status)?.series_status ?? ""),
          owned: list.filter((b) => b.status === "owned").length,
          wish: list.filter((b) => b.status === "wishlist").length,
          cover: sorted.find((b) => b.cover_r2_key)?.cover_r2_key ?? null,
        };
      });
  }, [books]);

  /** ช่องค้น + ตัวกรองสถานะบนหัวชั้น — เรื่องที่มีอย่างน้อยหนึ่งเล่มตรง */
  const searched = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return all.filter((s) => s.books.some((b) =>
      (!status || b.status === status) &&
      (!kw || [b.title, b.title_en, b.author, b.series, b.volume, b.category].some((v) => String(v ?? "").toLowerCase().includes(kw)))));
  }, [all, q, status]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, searched.filter((s) => passFilter(s, f.key)).length])), [searched]);
  const rows = searched.filter((s) => passFilter(s, filter));
  const existingSeries = useMemo(() => all.filter((s) => s.key !== NO_SERIES).map((s) => s.key), [all]);
  const renameBooks = renaming ? (all.find((s) => s.key === renaming)?.books ?? []) : [];

  const toggle = (key: string) => setOpenKeys((cur) => { const n = new Set(cur); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  return (
    <div>
      {/* ตัวกรองด่วน */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`h-8 px-3 text-xs rounded-full border ${filter === f.key ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
            {f.label} ({counts[f.key] ?? 0})
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="py-14 text-center text-sm text-slate-400">ไม่มีเรื่องที่ตรงกับตัวกรองนี้ — ลองเลือก &quot;ทั้งหมด&quot;</div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* หัวคอลัมน์ (จอใหญ่) */}
          <div className="hidden md:grid grid-cols-[44px_minmax(0,1fr)_80px_200px_90px_150px] gap-3 px-3 py-2 text-[11px] font-medium text-slate-400 border-b border-slate-100 bg-slate-50/60">
            <div /><div>เรื่อง</div><div>จำนวน</div><div>มี / ขาด</div><div>สถานะชุด</div><div />
          </div>
          {rows.map((s) => {
            const open = openKeys.has(s.key);
            const badge = SERIES_BADGE[s.seriesStatus];
            const img = r2ImageUrl(s.cover, 120);
            const missText = s.sum && s.sum.missing.length > 0
              ? <span className="text-rose-600 font-medium">ขาด {volumeRangeText(s.sum.missing)}</span>
              : s.sum && s.sum.min !== null ? <span className="text-emerald-600">ครบ</span> : null;
            const real = s.key !== NO_SERIES;
            return (
              <div key={s.key} className="border-b border-slate-100 last:border-b-0">
                <div role="button" tabIndex={0} onClick={() => toggle(s.key)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(s.key); } }}
                  className="grid grid-cols-[44px_minmax(0,1fr)_auto] md:grid-cols-[44px_minmax(0,1fr)_80px_200px_90px_150px] gap-3 items-center px-3 py-2 cursor-pointer hover:bg-slate-50">
                  <div className="w-11 h-[60px] rounded overflow-hidden bg-slate-100 ring-1 ring-black/5 flex items-center justify-center text-[10px] text-slate-400">
                    {img ? <img src={img} alt="" loading="lazy" className="w-full h-full object-cover" /> : "ไม่มีปก"}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-800 truncate" title={s.label}>{s.label}</div>
                    {s.labelEn && <div className="text-[11px] text-slate-400 italic truncate">{s.labelEn}</div>}
                    {/* มือถือ: สรุปบรรทัดเดียว */}
                    <div className="md:hidden text-[11px] text-slate-500 mt-0.5">
                      {s.books.length} เล่ม · มี {s.owned}{s.wish ? ` · อยากได้ ${s.wish}` : ""}{missText ? <> · {missText}</> : null}
                    </div>
                    <div className="hidden md:block text-[11px] text-slate-400 mt-0.5">{open ? "▲ ซ่อนเล่ม" : "▼ ดูเล่ม"}</div>
                  </div>
                  <div className="hidden md:block text-sm text-slate-700 tabular-nums">{s.books.length} เล่ม</div>
                  <div className="hidden md:block text-xs text-slate-500">
                    มี {s.owned}{s.wish ? ` · อยากได้ ${s.wish}` : ""}
                    {missText && <div>{missText}</div>}
                  </div>
                  <div className="hidden md:block">
                    {badge ? <span className={`text-[11px] px-1.5 py-0.5 rounded border ${badge.cls}`}>{badge.label}</span>
                      : real ? <span className="text-[11px] text-slate-400">ไม่ระบุ</span> : null}
                  </div>
                  <div className="flex flex-col md:flex-row items-end md:items-center md:justify-end gap-1">
                    {badge && <span className={`md:hidden text-[10px] px-1.5 py-0.5 rounded border ${badge.cls}`}>{badge.label}</span>}
                    {canEdit && real && (
                      <div className="flex gap-1">
                        <button onClick={(e) => { e.stopPropagation(); setRenaming(s.key); }} title="แก้ชื่อเรื่อง — ทุกเล่มเปลี่ยนตาม"
                          className="h-7 px-2 text-xs rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100">✏️<span className="hidden md:inline"> ชื่อ</span></button>
                        <button onClick={(e) => { e.stopPropagation(); onEditSeries(s.key); }} title="จัดการชุด — จบหรือยัง / จำนวนเล่ม / ร้าน / รายเล่ม"
                          className="h-7 px-2 text-xs rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100">⚙<span className="hidden md:inline"> ชุด</span></button>
                      </div>
                    )}
                  </div>
                </div>

                {open && (
                  <div className="px-3 pb-3 md:pl-[68px]">
                    <div className="flex flex-wrap gap-[3px]">
                      {s.books.map((b) => {
                        const st = getStatusStyle(b.status, "book_library");
                        const num = bookVolumeNum(b.volume);
                        return (
                          <button key={b.id} onClick={() => onOpenBook(b.id)} title={`${b.title} — ${st.label} (กดเพื่อเปิด)`}
                            className={`h-6 min-w-[24px] px-1 text-[11px] leading-none rounded border tabular-nums max-w-[150px] truncate ${st.bg} ${st.text} ${st.border} hover:brightness-95`}>
                            {num ?? (b.volume.trim() || b.title)}
                          </button>
                        );
                      })}
                      {s.sum?.missing.map((n) => (
                        <button key={`m-${n}`} type="button" disabled={!canEdit} onClick={() => onAddMissing(s.key, [n])}
                          title={canEdit ? `เล่ม ${n} — ยังไม่มีในคลัง (กดเพื่อเพิ่มเป็น อยากได้)` : `เล่ม ${n} — ยังไม่มีในคลัง`}
                          className="h-6 min-w-[24px] px-1 text-[11px] leading-none rounded border border-dashed border-rose-300 text-rose-500 bg-rose-50/40 hover:bg-rose-100 tabular-nums">
                          {n}
                        </button>
                      ))}
                    </div>
                    {canEdit && s.sum && s.sum.missing.length > 1 && (
                      <button onClick={() => onAddMissing(s.key, s.sum!.missing)}
                        className="mt-2 text-[11px] px-2 py-0.5 rounded border border-rose-200 text-rose-600 bg-rose-50 hover:bg-rose-100">+ เล่มที่ขาดทั้งหมดเป็นอยากได้</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {renaming && (
        <SeriesRenameModal open seriesName={renaming} books={renameBooks} existingSeries={existingSeries}
          onClose={() => setRenaming(null)} onChanged={onChanged} />
      )}
    </div>
  );
}
