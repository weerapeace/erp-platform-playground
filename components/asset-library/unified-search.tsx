"use client";
/**
 * คลังไฟล์: ช่องค้นหาเดียวค้นทุกแหล่ง (รอบ 4 · เจ้าของเลือกแบบ A + ข้อ 1-8 · 2026-12-06)
 *
 *   <SearchSuggest>     คำแนะนำใต้ช่องค้นหาขณะพิมพ์ (รหัส / อัลบั้ม / ไฟล์ที่ตรงที่สุด)
 *   <SearchKindBar>     ชิปกลุ่มพร้อมจำนวน + ตัวกรอง (ชนิด · แบรนด์ · วันที่ · ขนาด · แท็ก) + เรียง
 *   <SearchGroups>      โหมด "ทั้งหมด": ผลแยกกลุ่ม กลุ่มละไม่กี่ชิ้น + "ดูทั้งหมด"
 *   <SearchExtraHits>   ผลที่ไม่ใช่ไฟล์ (อัลบั้ม / โพสต์) ในโหมดเลือกกลุ่ม — ไฟล์ใช้กริดเดิมของคลัง
 *
 * ข้อมูลจาก GET /api/assets/search (ดัชนีเดียว · lib/asset-search-server) · ทะเบียนกลุ่ม lib/asset-search
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { formatBytes } from "@/lib/assets";
import { withImageWidth } from "@/lib/r2-image";
import { ASSET_SEARCH_KINDS, assetSearchKind, orderKinds, type AssetSearchFilters, type AssetSearchHit } from "@/lib/asset-search";
import type { AssetSearchResponse } from "@/app/api/assets/search/route";
import type { AssetTag } from "@/app/api/assets/tags/route";

export type SearchUiFilters = Required<Pick<AssetSearchFilters, "sort">> & Omit<AssetSearchFilters, "sort" | "kind">;
export const EMPTY_SEARCH_FILTERS: SearchUiFilters = { sort: "best" };

/** พารามิเตอร์ค้นหา (ใช้ร่วม: index.tsx โหมดเลือกกลุ่ม + SearchGroups) */
export function searchParams(q: string, f: SearchUiFilters, extra: Record<string, string | number | undefined>): URLSearchParams {
  const p = new URLSearchParams({ q: q.trim(), sort: f.sort });
  if (f.fileType) p.set("type", f.fileType);
  if (f.brandId) p.set("brand", f.brandId);
  if (f.tag) p.set("tag", f.tag);
  if (f.since) p.set("since", f.since);
  if (f.minMb) p.set("min_mb", String(f.minMb));
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p;
}

const thumbUrl = (key: string | null, w = 320) => {
  if (!key) return null;
  const raw = key.startsWith("drive:") ? `/api/drive/thumb?id=${encodeURIComponent(key.slice(6))}&w=${w}` : `/api/r2-image?key=${encodeURIComponent(key)}`;
  return key.startsWith("drive:") ? raw : withImageWidth(raw, w);
};

/** กดผลค้นหาแล้วไปถูกที่ — ไฟล์/อัลบั้มเปิดในหน้าคลัง · อื่น ๆ ไปตามลิงก์ (ภายนอก = แท็บใหม่) */
export function useOpenSearchHit(h: {
  onAsset: (id: string) => void; onAlbum: (id: string) => void; onContentAlbum: (id: string) => void;
}) {
  const router = useRouter();
  return (hit: AssetSearchHit) => {
    if (hit.ref_type === "asset") return h.onAsset(hit.ref_id);
    if (hit.ref_type === "album") return h.onAlbum(hit.ref_id);
    if (hit.ref_type === "content_album") return h.onContentAlbum(hit.ref_id);
    if (/^https?:\/\//i.test(hit.link)) window.open(hit.link, "_blank", "noopener");
    else router.push(hit.link);
  };
}

function KindBadge({ kind }: { kind: string }) {
  const t = useT();
  const k = assetSearchKind(kind);
  return <span className={`inline-flex items-center gap-1 h-[18px] px-1.5 rounded border text-[10px] font-medium ${k.tone}`}><Icon name={k.icon} />{t(k.th, k.en)}</span>;
}

/** การ์ดผลค้นหา 1 ชิ้น (โหมดแยกกลุ่ม / คำแนะนำแบบรูป) */
function HitCard({ hit, onOpen }: { hit: AssetSearchHit; onOpen: (h: AssetSearchHit) => void }) {
  const [broken, setBroken] = useState(false);
  const src = thumbUrl(hit.thumb_key);
  const k = assetSearchKind(hit.kind);
  return (
    <button onClick={() => onOpen(hit)} title={hit.title}
      className="group text-left rounded-xl border border-slate-200 bg-white overflow-hidden hover:border-indigo-400 hover:shadow-sm transition">
      <div className="aspect-square bg-slate-50 flex items-center justify-center text-3xl text-slate-300 overflow-hidden">
        {src && !broken
          ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="w-full h-full object-contain" />
          : <Icon name={hit.ref_type === "post" ? "campaign" : hit.ref_type === "asset" ? k.icon : "folder"} />}
      </div>
      <div className="p-2 space-y-1">
        <p className="text-[12px] text-slate-800 truncate">{hit.title}</p>
        <div className="flex items-center gap-1 flex-wrap">
          <KindBadge kind={hit.kind} />
          {hit.subtitle && hit.ref_type !== "asset" && <span className="text-[10px] text-slate-500 truncate">{hit.subtitle}</span>}
          {hit.size_bytes ? <span className="text-[10px] text-slate-400">{formatBytes(hit.size_bytes)}</span> : null}
        </div>
      </div>
    </button>
  );
}

/** แถบชิปกลุ่ม + ตัวกรอง */
export function SearchKindBar({ counts, kind, onKind, filters, onFilters, tags }: {
  counts: Record<string, number>; kind: string; onKind: (k: string) => void;
  filters: SearchUiFilters; onFilters: (f: SearchUiFilters) => void; tags: AssetTag[];
}) {
  const t = useT();
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [showFilters, setShowFilters] = useState(false);   // มือถือ: พับตัวกรองไว้หลังปุ่ม
  useEffect(() => {
    apiFetch("/api/brands").then((r) => r.json()).then((j) => {
      if (Array.isArray(j.data)) setBrands((j.data as { id: string; name: string; is_active?: boolean }[]).filter((b) => b.is_active !== false).map((b) => ({ id: b.id, name: b.name })));
    }).catch(() => {});
  }, []);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const keys = orderKinds([...new Set([...Object.keys(counts), ...ASSET_SEARCH_KINDS.filter((k) => k.soon).map((k) => k.key)])]);
  const active = Object.entries(filters).filter(([k, v]) => k !== "sort" && v).length;
  const set = (p: Partial<SearchUiFilters>) => onFilters({ ...filters, ...p });
  const sel = "h-8 px-2 text-[12px] border border-slate-200 rounded-lg bg-white";

  return (
    <div className="mb-3 space-y-2">
      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        <button onClick={() => onKind("")}
          className={`shrink-0 h-8 px-3 rounded-full border text-[12px] ${!kind ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600"}`}>
          {t("ทั้งหมด", "All")} {total.toLocaleString("th-TH")}
        </button>
        {keys.map((key) => {
          const k = assetSearchKind(key);
          const n = counts[key] ?? 0;
          const soon = k.soon && !n;
          return (
            <button key={key} disabled={soon} onClick={() => onKind(kind === key ? "" : key)}
              title={soon ? t("แหล่งนี้กำลังทำ — จะค้นได้เมื่อเปิดใช้", "This source is coming soon") : undefined}
              className={`shrink-0 inline-flex items-center gap-1 h-8 px-3 rounded-full border text-[12px] ${kind === key ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600"} ${soon || (!n && kind !== key) ? "opacity-50" : ""}`}>
              <Icon name={k.icon} />{t(k.th, k.en)} <span className="text-slate-400">{soon ? t("เร็ว ๆ นี้", "soon") : n.toLocaleString("th-TH")}</span>
            </button>
          );
        })}
      </div>
      <button onClick={() => setShowFilters((v) => !v)} className="md:hidden h-8 px-3 text-[12px] rounded-lg border border-slate-200 bg-white text-slate-600">
        {t("ตัวกรอง", "Filters")}{active ? ` (${active})` : ""} {showFilters ? "▴" : "▾"}
      </button>
      <div className={`${showFilters ? "flex" : "hidden"} md:flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500`}>
        <span className="hidden md:inline">{t("เรียง", "Sort")}:</span>
        <select value={filters.sort} onChange={(e) => set({ sort: e.target.value as SearchUiFilters["sort"] })} className={sel} aria-label={t("เรียง", "Sort")}>
          <option value="best">{t("ตรงที่สุดก่อน", "Best match")}</option>
          <option value="new">{t("ใหม่สุดก่อน", "Newest")}</option>
          <option value="size">{t("ใหญ่สุดก่อน", "Largest")}</option>
        </select>
        <select value={filters.fileType ?? ""} onChange={(e) => set({ fileType: e.target.value || null })} className={sel} aria-label={t("ชนิดไฟล์", "File type")}>
          <option value="">{t("ทุกชนิดไฟล์", "All file types")}</option>
          <option value="image">{t("รูปภาพ", "Images")}</option>
          <option value="video">{t("วิดีโอ", "Video")}</option>
          <option value="design">{t("ไฟล์ออกแบบ", "Design files")}</option>
          <option value="document">{t("เอกสาร", "Documents")}</option>
          <option value="album">{t("อัลบั้ม", "Albums")}</option>
          <option value="post">{t("โพสต์", "Posts")}</option>
        </select>
        <select value={filters.brandId ?? ""} onChange={(e) => set({ brandId: e.target.value || null })} className={sel} aria-label={t("แบรนด์", "Brand")}>
          <option value="">{t("ทุกแบรนด์", "All brands")}</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={filters.since ?? ""} onChange={(e) => set({ since: (e.target.value || null) as SearchUiFilters["since"] })} className={sel} aria-label={t("ช่วงวันที่", "Date")}>
          <option value="">{t("ทุกช่วงวันที่", "Any date")}</option>
          <option value="7d">{t("7 วันล่าสุด", "Last 7 days")}</option>
          <option value="30d">{t("30 วันล่าสุด", "Last 30 days")}</option>
          <option value="365d">{t("1 ปีล่าสุด", "Last year")}</option>
        </select>
        <select value={filters.minMb ?? ""} onChange={(e) => set({ minMb: Number(e.target.value) || null })} className={sel} aria-label={t("ขนาด", "Size")}>
          <option value="">{t("ทุกขนาด", "Any size")}</option>
          <option value="1">{t("ใหญ่กว่า 1 MB", "Over 1 MB")}</option>
          <option value="5">{t("ใหญ่กว่า 5 MB", "Over 5 MB")}</option>
          <option value="20">{t("ใหญ่กว่า 20 MB", "Over 20 MB")}</option>
        </select>
        <select value={filters.tag ?? ""} onChange={(e) => set({ tag: e.target.value || null })} className={`${sel} max-w-[160px]`} aria-label={t("แท็ก", "Tag")}>
          <option value="">{t("ทุกแท็ก", "All tags")}</option>
          {tags.map((tg) => <option key={tg.id} value={tg.name}>{tg.name}</option>)}
        </select>
        {active > 0 && <button onClick={() => onFilters({ sort: filters.sort })} className="text-indigo-600 hover:underline px-1">{t("ล้างตัวกรอง", "Clear filters")}</button>}
      </div>
    </div>
  );
}

/** โหมด "ทั้งหมด": ผลแยกกลุ่ม · โหลดเอง (หน่วง 250ms ตอนพิมพ์) · ส่งจำนวนต่อกลุ่มกลับให้ชิป */
export function SearchGroups({ q, filters, onKind, onOpen, onCounts, perKind = 8 }: {
  q: string; filters: SearchUiFilters; onKind: (k: string) => void; onOpen: (h: AssetSearchHit) => void;
  onCounts: (c: Record<string, number>) => void; perKind?: number;
}) {
  const t = useT();
  const [res, setRes] = useState<AssetSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);   // ปุ่มลองใหม่
  const countsRef = useRef(onCounts); countsRef.current = onCounts;
  const key = searchParams(q, filters, { per_kind: perKind }).toString();
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(null);
    const tm = setTimeout(async () => {
      try {
        const j = (await apiFetch(`/api/assets/search?${key}`).then((r) => r.json())) as AssetSearchResponse;
        if (!alive) return;
        if (j.error) throw new Error(j.error);
        setRes(j); countsRef.current(j.counts ?? {});
      } catch (e) { if (alive) setErr(e instanceof Error ? e.message : t("ค้นหาไม่สำเร็จ", "Search failed")); }
      finally { if (alive) setLoading(false); }
    }, 250);
    return () => { alive = false; clearTimeout(tm); };
  }, [key, nonce, t]);

  if (err) return <p className="text-sm text-rose-600 py-6 text-center">{err} <button className="underline" onClick={() => setNonce((n) => n + 1)}>{t("ลองใหม่", "Retry")}</button></p>;
  if (loading && !res) return <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">{Array.from({ length: 12 }, (_, i) => <div key={i} className="aspect-square rounded-xl bg-slate-100 animate-pulse" />)}</div>;
  const hits = res?.hits ?? [];
  if (!hits.length) return (
    <div className="py-10 text-center text-sm text-slate-500">
      {t("ไม่พบอะไรที่ตรงกับ", "Nothing matches")} “{q.trim()}” — {t("ลองพิมพ์รหัสสั้นลง (เช่น PIX33) หรือล้างตัวกรอง", "try a shorter code (e.g. PIX33) or clear the filters")}
    </div>
  );
  const byKind = new Map<string, AssetSearchHit[]>();
  for (const h of hits) byKind.set(h.kind, [...(byKind.get(h.kind) ?? []), h]);
  return (
    <div className={`space-y-5 ${loading ? "opacity-60" : ""}`}>
      {orderKinds([...byKind.keys()]).map((kind) => {
        const k = assetSearchKind(kind);
        const n = res?.counts[kind] ?? byKind.get(kind)!.length;
        return (
          <section key={kind}>
            <div className="flex items-center gap-2 mb-2">
              <Icon name={k.icon} />
              <h3 className="text-[13px] font-medium text-slate-800">{t(k.th, k.en)}</h3>
              <span className="text-[12px] text-slate-400">{n.toLocaleString("th-TH")}</span>
              <span className="flex-1" />
              {n > byKind.get(kind)!.length && <button onClick={() => onKind(kind)} className="text-[12px] text-indigo-600 hover:underline">{t("ดูทั้งหมด", "See all")} ›</button>}
            </div>
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
              {byKind.get(kind)!.map((h) => <HitCard key={`${h.src}:${h.ref_id}`} hit={h} onOpen={onOpen} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** ผลที่ไม่ใช่ไฟล์ (อัลบั้ม / โพสต์) ตอนเลือกกลุ่ม — แสดงเหนือกริดไฟล์ */
export function SearchExtraHits({ hits, onOpen }: { hits: AssetSearchHit[]; onOpen: (h: AssetSearchHit) => void }) {
  const rest = hits.filter((h) => h.ref_type !== "asset");
  if (!rest.length) return null;
  return (
    <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 mb-4">
      {rest.map((h) => <HitCard key={`${h.src}:${h.ref_id}`} hit={h} onOpen={onOpen} />)}
    </div>
  );
}

/** คำแนะนำขณะพิมพ์ — วางใต้ช่องค้นหา (พ่อต้องเป็น relative) */
export function SearchSuggest({ q, open, onClose, onOpen, onSeeAll }: {
  q: string; open: boolean; onClose: () => void; onOpen: (h: AssetSearchHit) => void; onSeeAll: () => void;
}) {
  const t = useT();
  const [hits, setHits] = useState<AssetSearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const query = q.trim();
  useEffect(() => {
    if (!open || query.length < 2) { setHits([]); return; }
    let alive = true;
    const tm = setTimeout(async () => {
      try {
        const j = (await apiFetch(`/api/assets/search?${new URLSearchParams({ q: query, per_kind: "2" })}`).then((r) => r.json())) as AssetSearchResponse;
        if (!alive) return;
        setHits([...(j.hits ?? [])].sort((a, b) => b.score - a.score).slice(0, 6));
        setTotal(Object.values(j.counts ?? {}).reduce((a, b) => a + b, 0));
      } catch { if (alive) setHits([]); }
    }, 200);
    return () => { alive = false; clearTimeout(tm); };
  }, [query, open]);
  if (!open || query.length < 2 || !hits.length) return null;
  return (
    <div className="absolute left-0 right-0 sm:right-auto sm:w-[420px] top-full mt-1 z-30 rounded-xl border border-slate-200 bg-white shadow-lg p-1.5"
      onMouseDown={(e) => e.preventDefault()}>
      <p className="px-2 py-1 text-[11px] text-slate-400">{t("คำแนะนำ", "Suggestions")}</p>
      {hits.map((h) => {
        const src = thumbUrl(h.thumb_key, 80);
        return (
          <button key={`${h.src}:${h.ref_id}`} onClick={() => { onOpen(h); onClose(); }}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 text-left">
            <span className="w-8 h-8 shrink-0 rounded bg-slate-50 overflow-hidden flex items-center justify-center text-slate-400">
              {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : <Icon name={assetSearchKind(h.kind).icon} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-slate-800 truncate">{h.title}</span>
              <span className="block text-[11px] text-slate-500 truncate">{h.codes.slice(0, 3).join(" · ") || h.subtitle || ""}</span>
            </span>
            <KindBadge kind={h.kind} />
          </button>
        );
      })}
      <button onClick={() => { onSeeAll(); onClose(); }} className="w-full text-left px-2 py-1.5 text-[12px] text-indigo-600 hover:bg-indigo-50 rounded-lg">
        {t("ดูผลทั้งหมด", "See all results")} {total.toLocaleString("th-TH")} {t("รายการ", "results")} ↵
      </button>
    </div>
  );
}
