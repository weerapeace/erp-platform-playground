"use client";
/**
 * 📚 หน้าดูหนังสือ (book_library) — แบบที่เจ้าของเลือก 2026-12-06
 * --------------------------------------------------------------------------
 * แทนหน้าดูมาตรฐาน (แท็บ ข้อมูลหลัก/เนื้อหา/ราคา/รูป/สถานะ) ผ่านจุดเสียบกลาง components/record-detail-views
 *   - ไม่มีแท็บ: ปกใหญ่ซ้าย (มือถือ = บนสุด) · ข้อมูลเรียงเป็นหมวดทางขวา
 *   - ใต้ปก: ปุ่ม "เปลี่ยนปก" (ป๊อปเติมปกเอง) / "ลบปก" (ย้อนกลับได้ · รูปใน R2 ยังเก็บ) + แถวปกเล่มอื่นในชุด (กดข้ามไปเล่มนั้น)
 *   - คลิกช่องไหนก็แก้ได้ทันที (Enter/ออกจากช่อง = บันทึก · Esc = ยกเลิก) · แจ้งผลมีปุ่ม "ย้อนกลับ"
 *   - มือถือ: ปัดซ้าย/ขวาที่ปก = เล่มถัดไป/ก่อนหน้า (ตามลำดับชั้น)
 *   - ปุ่ม ◀ ▶ / แก้ไข / ลบ ล่าง drawer = ของกลางเหมือนเดิม (ชั้นส่ง navIds ให้)
 * บันทึกช่องผ่าน ctx.save เท่านั้น (PATCH /api/master-v2/book_library + audit ที่ API)
 * ปก = /api/book-library/set-cover (lib/book-cover-set-server · audit) · ลำดับชั้น = lib/book-nav-store
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { DetailViewCtx, FieldDef } from "@/components/master-crud";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { getStatusStyle } from "@/lib/status-config";
import { notifyBooksChanged, useBookNav } from "@/lib/book-nav-store";
import { CoverFillModal } from "@/app/book-library/cover-fill-modal";
import { SeriesFillPanel } from "./series-fill-panel";
import { BookLocationLine } from "@/components/book-library/book-location";

const s = (v: unknown) => String(v ?? "").trim();
const STATUSES = ["owned", "wishlist", "upcoming", "skipped"] as const;
const SERIES_BADGE: Record<string, { label: string; cls: string }> = {
  ended:   { label: "ชุดจบแล้ว",   cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  ongoing: { label: "ชุดยังไม่จบ", cls: "bg-amber-50 text-amber-700 border-amber-200" },
};
const volNum = (v: string) => { const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER; };
const fmtDate = (v: unknown) => {
  const d = new Date(s(v));
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
};

type Kind = "text" | "number" | "date" | "textarea" | "url";
type Spec = { key: string; label: string; kind?: Kind; wide?: boolean };

/** หมวดที่โชว์ (ชื่อช่องใช้ตามทะเบียนฟิลด์ถ้ามี — แก้ชื่อที่ 🎨 ออกแบบฟิลด์ได้) */
const SECTIONS: { title: string; fields: Spec[] }[] = [
  { title: "ข้อมูลหนังสือ", fields: [
    { key: "title", label: "ชื่อเรื่อง", wide: true },
    { key: "series", label: "ชุด / ซีรีส์" }, { key: "volume", label: "เล่มที่" },
    { key: "title_en", label: "ชื่อภาษาอังกฤษ" }, { key: "author", label: "ผู้แต่ง" },
    { key: "category", label: "หมวด" }, { key: "isbn", label: "ISBN" },
  ] },
  { title: "ซื้อและราคา", fields: [
    { key: "price", label: "ราคา", kind: "number" }, { key: "store", label: "ร้าน" },
    { key: "purchased_at", label: "วันที่ซื้อ", kind: "date" }, { key: "release_date", label: "วันวางขาย", kind: "date" },
    { key: "buy_url", label: "ลิงก์ซื้อ", kind: "url", wide: true },
  ] },
  { title: "โน้ต", fields: [{ key: "notes", label: "โน้ต", kind: "textarea", wide: true }] },
];

export function BookDetailView({ ctx }: { ctx: DetailViewCtx }) {
  const { values: v, canEdit, recordId } = ctx;
  const toast = useToast();
  const nav = useBookNav();
  const labelOf = useMemo(() => {
    const m = new Map<string, FieldDef>(); for (const f of ctx.fields) m.set(f.key, f);
    return (sp: Spec) => m.get(sp.key)?.label || sp.label;
  }, [ctx.fields]);

  // ── ปก (เก็บในหน้า — เปลี่ยน/ลบผ่าน set-cover ไม่ได้ผ่าน ctx.save)
  const [coverKey, setCoverKey] = useState<string | null>(s(v.cover_r2_key) || null);
  useEffect(() => { setCoverKey(s(v.cover_r2_key) || null); }, [recordId, v.cover_r2_key]);
  const [fillOpen, setFillOpen] = useState(false);
  const [seriesFill, setSeriesFill] = useState(false);   // เติมข้อมูลทั้งชุด (ฟรี)
  const [coverBusy, setCoverBusy] = useState(false);

  const post = async (body: unknown) => {
    const res = await apiFetch("/api/book-library/set-cover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { error?: string | null; removed?: { id: string; before: { cover_r2_key: string } }[] };
  };
  const refetchCover = async () => {
    try {
      const j = await (await apiFetch(`/api/master-v2/book_library/${recordId}`)).json();
      setCoverKey(s(j?.data?.cover_r2_key) || null);
    } catch { /* ไม่เป็นไร — เปิดใหม่ก็เห็น */ }
    notifyBooksChanged();
  };
  const removeCover = async () => {
    if (!coverKey || coverBusy) return;
    setCoverBusy(true);
    const j = await post({ op: "remove", ids: [recordId] });
    setCoverBusy(false);
    if (j.error) { toast.error(j.error); return; }
    const before = j.removed?.[0]?.before ?? { cover_r2_key: coverKey };
    setCoverKey(null); notifyBooksChanged();
    toast.undo("ลบปกเล่มนี้แล้ว", async () => {
      const u = await post({ op: "undo", id: recordId, before });
      if (u.error) { toast.error(u.error); return; }
      setCoverKey(before.cover_r2_key); notifyBooksChanged();
    }, { ms: 10000 });
  };

  // ── เล่มอื่นในชุด (จากชั้น) + ปัดที่ปก (มือถือ)
  const series = s(v.series);
  const siblings = useMemo(() => (series
    ? nav.books.filter((b) => s(b.series) === series).sort((a, b) => volNum(a.volume) - volNum(b.volume))
    : []), [nav.books, series]);
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => { stripRef.current?.querySelector<HTMLElement>("[data-cur='1']")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [recordId, siblings.length]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = (dx: number) => {
    const i = nav.order.indexOf(recordId);
    const next = i < 0 ? null : nav.order[i + (dx < 0 ? 1 : -1)];
    if (next && nav.open) nav.open(next);
  };

  // ── แก้ในที่
  const [editing, setEditing] = useState<{ key: string; draft: string } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setEditing(null); }, [recordId]);
  const commit = async (patch: Record<string, unknown>, label: string) => {
    const before: Record<string, unknown> = {}; for (const k of Object.keys(patch)) before[k] = v[k] ?? null;
    if (Object.keys(patch).every((k) => s(patch[k]) === s(before[k]))) { setEditing(null); return; }
    setSaving(true);
    const e = await ctx.save(patch);
    setSaving(false);
    if (e) { toast.error(e); return; }
    setEditing(null);
    notifyBooksChanged();
    toast.undo(`บันทึก${label}แล้ว`, async () => {
      const u = await ctx.save(before);
      if (u) toast.error(u); else notifyBooksChanged();
    }, { ms: 8000 });
  };
  const saveField = (sp: Spec, raw: string) => {
    const t = raw.trim();
    const val = sp.kind === "number" ? (t === "" ? null : Number(t.replace(/,/g, ""))) : (t === "" ? null : t);
    if (sp.kind === "number" && val !== null && !Number.isFinite(val as number)) { toast.error("ใส่เป็นตัวเลข"); return; }
    if (sp.key === "title" && !t) { toast.error("ชื่อเรื่องว่างไม่ได้"); return; }
    void commit({ [sp.key]: val }, labelOf(sp));
  };

  const st = getStatusStyle(s(v.status), "book_library");
  const rating = Number(v.rating) || 0;
  const [statusOpen, setStatusOpen] = useState(false);
  const big = r2ImageUrl(coverKey, 600);
  const vol = s(v.volume);

  const show = (sp: Spec) => {
    const raw = v[sp.key];
    if (sp.kind === "date") return fmtDate(raw);
    if (sp.kind === "number") return raw == null || raw === "" ? "" : `${Number(raw).toLocaleString("th-TH")} ${s(v.currency) || "บาท"}`;
    return s(raw);
  };

  const field = (sp: Spec) => {
    const isEdit = editing?.key === sp.key;
    const text = show(sp);
    const inputCls = "w-full px-2 py-1 text-sm border border-blue-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-200";
    return (
      <div key={sp.key} className={sp.wide ? "col-span-2" : "min-w-0"}>
        <div className="text-[11px] text-slate-400 mb-0.5">{labelOf(sp)}</div>
        {isEdit ? (
          sp.kind === "textarea" ? (
            <textarea autoFocus rows={4} value={editing.draft} disabled={saving}
              onChange={(e) => setEditing({ key: sp.key, draft: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveField(sp, editing.draft); }}
              onBlur={() => saveField(sp, editing.draft)} className={inputCls} />
          ) : (
            <input autoFocus type={sp.kind === "date" ? "date" : sp.kind === "number" ? "number" : "text"} value={editing.draft} disabled={saving}
              onChange={(e) => setEditing({ key: sp.key, draft: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); if (e.key === "Enter") saveField(sp, editing.draft); }}
              onBlur={() => saveField(sp, editing.draft)} className={inputCls} />
          )
        ) : (
          <div className="flex items-start gap-1.5 group/f">
            <button type="button" disabled={!canEdit}
              onClick={() => setEditing({ key: sp.key, draft: sp.kind === "date" ? s(v[sp.key]).slice(0, 10) : s(v[sp.key]) })}
              title={canEdit ? "คลิกเพื่อแก้" : undefined}
              className={`flex-1 min-w-0 text-left text-sm rounded px-1 -mx-1 py-0.5 ${canEdit ? "hover:bg-slate-50 cursor-text" : "cursor-default"} ${sp.kind === "textarea" ? "whitespace-pre-wrap" : "truncate"} ${text ? "text-slate-800" : "text-slate-300 italic"}`}>
              {text || (canEdit ? "คลิกเพื่อเพิ่ม" : "—")}
            </button>
            {sp.kind === "url" && /^https?:\/\//i.test(text) && (
              <a href={text} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs text-blue-600 hover:underline py-0.5">เปิด ↗</a>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col md:flex-row gap-5">
      {/* ── ซ้าย: ปกใหญ่ */}
      <div className="md:w-[240px] shrink-0 flex flex-col items-center md:items-stretch">
        <div className="relative w-[200px] md:w-[240px] aspect-[5/7] rounded-lg overflow-hidden shadow-md ring-1 ring-black/10 bg-slate-100 select-none"
          onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
          onTouchEnd={(e) => {
            const a = touch.current; touch.current = null; if (!a) return;
            const t = e.changedTouches[0]; const dx = t.clientX - a.x, dy = t.clientY - a.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) swipe(dx);
          }}>
          {big ? <img src={big} alt="" className="w-full h-full object-cover" draggable={false} />
            : <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 text-sm"><span className="text-4xl">📕</span>ยังไม่มีปก</div>}
          {vol && <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/60 text-white text-xs font-medium">เล่ม {vol}</span>}
        </div>
        {canEdit && (
          <div className="flex gap-1.5 mt-2 w-[200px] md:w-full">
            <button type="button" onClick={() => setFillOpen(true)}
              className="flex-1 h-8 text-xs rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50">🖼 {coverKey ? "เปลี่ยนปก" : "เติมปก"}</button>
            {coverKey && (
              <button type="button" onClick={() => void removeCover()} disabled={coverBusy}
                className="flex-1 h-8 text-xs rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50">ลบปก</button>
            )}
          </div>
        )}
        {recordId && <div className="mt-2 w-[200px] md:w-full"><BookLocationLine bookId={recordId} /></div>}
        {siblings.length > 1 && (
          <div className="mt-3 w-full">
            <div className="text-[11px] text-slate-400 mb-1">เล่มอื่นในชุด ({siblings.length})</div>
            <div ref={stripRef} className="flex gap-1.5 overflow-x-auto pb-1">
              {siblings.map((b) => {
                const cur = b.id === recordId;
                const src = r2ImageUrl(cur ? coverKey : b.cover_r2_key, 120);
                return (
                  <button key={b.id} type="button" data-cur={cur ? "1" : undefined} onClick={() => !cur && nav.open?.(b.id)}
                    title={b.volume ? `เล่ม ${b.volume}` : b.title}
                    className={`relative shrink-0 w-[40px] h-[56px] rounded overflow-hidden bg-slate-100 ring-1 ${cur ? "ring-2 ring-blue-500" : "ring-black/10 hover:ring-blue-300"}`}>
                    {src ? <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" />
                      : <span className="absolute inset-0 flex items-center justify-center text-[9px] text-slate-400 border border-dashed border-slate-300 rounded">ไม่มีปก</span>}
                    {b.volume && <span className="absolute bottom-0 inset-x-0 bg-black/55 text-white text-[9px] leading-tight text-center">{b.volume}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── ขวา: ข้อมูล */}
      <div className="flex-1 min-w-0">
        <div className="text-lg font-semibold text-slate-800 leading-snug">{s(v.title) || "(ไม่มีชื่อ)"}</div>
        {(series || vol) && <div className="text-sm text-slate-500 mt-0.5">{[series, vol ? `เล่ม ${vol}` : ""].filter(Boolean).join(" · ")}</div>}
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <div className="relative">
            <button type="button" disabled={!canEdit} onClick={() => setStatusOpen((o) => !o)}
              className={`h-7 px-2.5 text-xs rounded-full border inline-flex items-center gap-1.5 ${st.bg} ${st.text} ${st.border} ${canEdit ? "hover:brightness-95" : ""}`}>
              <span className={`w-2 h-2 rounded-full ${st.dot}`} />{st.label || "ไม่ระบุสถานะ"}{canEdit && <span className="opacity-60">▾</span>}
            </button>
            {statusOpen && (
              <div className="absolute z-20 mt-1 left-0 w-36 rounded-lg border border-slate-200 bg-white shadow-lg py-1">
                {STATUSES.map((code) => {
                  const o = getStatusStyle(code, "book_library");
                  return (
                    <button key={code} type="button" onClick={() => { setStatusOpen(false); void commit({ status: code }, "สถานะ"); }}
                      className={`w-full px-3 py-1.5 text-left text-xs inline-flex items-center gap-2 hover:bg-slate-50 ${code === s(v.status) ? "font-semibold" : ""}`}>
                      <span className={`w-2 h-2 rounded-full ${o.dot}`} />{o.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {SERIES_BADGE[s(v.series_status)] && (
            <span className={`h-7 px-2.5 text-xs rounded-full border inline-flex items-center ${SERIES_BADGE[s(v.series_status)].cls}`} title="แก้ที่ชื่อชุดบนชั้น (จัดการทั้งชุด)">{SERIES_BADGE[s(v.series_status)].label}</span>
          )}
          {series && canEdit && (
            <button type="button" onClick={() => setSeriesFill((o) => !o)} title="ค้นข้อมูลชุดฟรี (ลิงก์นายอินทร์ / ชื่ออังกฤษ) แล้วเติมช่องที่ยังว่างของทุกเล่ม"
              className="h-7 px-2.5 text-xs rounded-full border border-blue-200 text-blue-700 bg-blue-50/60 hover:bg-blue-50">เติมข้อมูลชุด</button>
          )}
          <span className="inline-flex items-center ml-1" title={canEdit ? "กดดาวเพื่อให้คะแนน (กดดาวเดิมซ้ำ = ล้าง)" : undefined}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" disabled={!canEdit} onClick={() => void commit({ rating: n === rating ? null : n }, "คะแนน")}
                className={`text-base leading-none px-[1px] ${n <= rating ? "text-amber-400" : "text-slate-200"} ${canEdit ? "hover:text-amber-300" : ""}`}>★</button>
            ))}
          </span>
        </div>

        {seriesFill && series && (
          <SeriesFillPanel series={series} defaultQuery={s(v.title_en).replace(/\s*(vol\.?|volume)\s*[\d.]+\s*$/i, "").trim()}
            onClose={() => setSeriesFill(false)}
            onDone={() => { notifyBooksChanged(); nav.open?.(recordId); }} />
        )}

        {ctx.loading && <div className="text-xs text-slate-400 mt-2">กำลังโหลด…</div>}

        {SECTIONS.map((sec) => (
          <div key={sec.title} className="mt-4">
            <div className="text-xs font-semibold text-slate-500 border-b border-slate-100 pb-1 mb-2">{sec.title}</div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-2.5">{sec.fields.map(field)}</div>
          </div>
        ))}
      </div>

      {fillOpen && (
        <CoverFillModal open zIndex={1300}
          queue={[{ id: recordId, title: s(v.title), series, volume: vol, cover_r2_key: coverKey }]}
          onClose={() => setFillOpen(false)} onSaved={() => void refetchCover()} />
      )}
    </div>
  );
}
