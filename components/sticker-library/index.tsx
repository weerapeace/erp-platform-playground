"use client";
/**
 * 🎀 StickerLibrary — คลังสติกเกอร์กลาง (ของกลาง · เจ้าของเลือกแบบ A1 + ข้อเสนอ 1-9 · 2026-12-24)
 *   แถบบน = ประเภทไฟล์ (Lottie ขยับได้ · SVG · PNG) · ค้น/หมวด/ที่มา/แบรนด์ · การ์ด · แผงข้าง (มือถือ = ต่อด้านล่าง)
 *   เปลี่ยนสี → "ใช้ชิ้นนี้" ได้สำเนาสีใหม่ · "บันทึกสีนี้" เก็บเป็นชุดสี — ต้นฉบับไม่เปลี่ยน
 * ใช้ผ่าน AssetPicker แท็บ "สติกเกอร์" (ขึ้นเองทุกหน้าที่เลือกรูปได้) · เปิดตรง = StickerLibraryModal (คลังไฟล์ · Studio · สตอรี่)
 * API /api/stickers · กติกา lib/stickers · คู่มือ docs/sticker-library.md
 * ⚠️ โหลดด้วย dynamic() เสมอ (มีตัวเล่น Lottie)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { askText } from "@/components/modal/ask-dialog";
import { ColorInput } from "@/components/color-picker";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { useBrandSwatches } from "@/lib/brand-swatches";
import type { AssetRow } from "@/app/api/assets/shared";
import { STICKER_CATEGORIES, STICKER_KINDS, STICKER_ORIGINS, STICKER_PAGES, labelOf, sameMap, stickerCategory, stickerFiles, type StickerCounts, type StickerPalette, type StickerRow } from "@/lib/stickers";
import { CHECKER, StickerArtView } from "./art";
import { StickerAddPanel } from "./add-panel";
import { BrandRecolorModal } from "./brand-recolor";
import { call, downloadSticker, loadArt, materialize, send, type ColorMap } from "./render";
import { INPUT, useBrands } from "./shared";

const PAGE = 60;
const BTN = "h-9 rounded-md border border-slate-300 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const MAIN = "h-9 rounded-md bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50";

export type StickerLibraryProps = {
  /** กด "ใช้ชิ้นนี้" → ไฟล์ในคลัง (PNG · เปลี่ยนสีแล้ว = สำเนาสีใหม่) · ไม่ส่ง = หน้าจัดการ ไม่มีปุ่มใช้ */
  onUse?: (rows: AssetRow[]) => void;
  /** ช่องที่รับหลายรูป: ใช้หลายชิ้นที่ติ๊กพร้อมกันได้ */
  multiple?: boolean;
  /** เพิ่มจากหน้าไหน (STICKER_PAGES) */
  page?: string;
  /** ชั้นของป๊อปที่ครอบอยู่ (ป๊อปเปลี่ยนสีทั้งชุดจะลอยเหนือ) */
  zIndex?: number;
};

export default function StickerLibrary({ onUse, multiple = false, page = "picker", zIndex }: StickerLibraryProps) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const swatches = useBrandSwatches();
  const brands = useBrands();
  const [kind, setKind] = useState("all");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [origin, setOrigin] = useState("");
  const [brand, setBrand] = useState("");
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<StickerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<StickerCounts>({ all: 0, lottie: 0, svg: 0, png: 0 });
  const [state, setState] = useState<"loading" | "ok" | "error" | "off">("loading");
  const [more, setMore] = useState(false);
  const [motion, setMotion] = useState(false);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [focus, setFocus] = useState<StickerRow | null>(null);
  const [map, setMap] = useState<ColorMap>({});
  const [live, setLive] = useState<ColorMap | null>(null);   // สีระหว่างลาก (พรีวิวสด)
  const [colors, setColors] = useState<string[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ name: string; name_en: string; category: string; brand_id: string } | null>(null);
  const seq = useRef(0);
  const known = useRef(new Map<string, StickerRow>());   // ชิ้นที่ติ๊กไว้ก่อนเปลี่ยนตัวกรอง ยังหาเจอ
  const side = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setMotion(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch { /* นิ่งไว้ */ } }, []);
  useEffect(() => { const h = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(h); }, [text]);

  const load = useCallback(async (offset = 0) => {
    const my = ++seq.current;
    if (offset) setMore(true); else setState("loading");
    const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    for (const [k, v] of Object.entries({ q, kind: kind === "all" ? "" : kind, category, origin, brand, trash: trash ? "1" : "" })) if (v) p.set(k, v);
    try {
      const j = await call(`/api/stickers?${p}`);
      if (my !== seq.current) return;
      const got = (j.data as StickerRow[]) ?? [];
      got.forEach((s) => known.current.set(s.id, s));
      setRows((r) => (offset ? [...r, ...got.filter((x) => !r.some((y) => y.id === x.id))] : got));
      setTotal(Number(j.total) || 0);
      setCounts(j.counts as StickerCounts);
      setState(j.ready === false ? "off" : "ok");
    } catch { if (my === seq.current) { if (offset) toast.error(t("โหลดเพิ่มไม่สำเร็จ", "Couldn't load more")); else setState("error"); } }
    finally { if (my === seq.current) setMore(false); }
  }, [q, kind, category, origin, brand, trash]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const choose = (s: StickerRow, scroll = false) => {
    setFocus(s); setMap({}); setLive(null); setEdit(null); setColors([]);
    if (scroll && window.matchMedia("(max-width: 767px)").matches) requestAnimationFrame(() => side.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  // สีของชิ้นที่เลือก
  useEffect(() => {
    if (!focus?.has_svg) return;
    let on = true;
    loadArt(focus).then((a) => { if (on) setColors(a.colors); }).catch((e: Error) => { if (on) toast.error(e.message); });
    return () => { on = false; };
  }, [focus?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (s: StickerRow | null) => {
    if (!s) return;
    known.current.set(s.id, s);
    setRows((r) => r.map((x) => (x.id === s.id ? s : x)));
    setFocus((f) => (f?.id === s.id ? s : f));
  };

  const sm = useSelectMode({ order: rows.map((s) => s.id), selected: picked, onChange: setPicked, enabled: !trash });
  const pickedRows = useMemo(() => [...picked].map((id) => known.current.get(id)).filter((s): s is StickerRow => !!s), [picked, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = !sameMap(map, {});
  const active = focus?.palettes.find((p) => sameMap(p.map, map)) ?? null;

  const use = async (list: StickerRow[], m: ColorMap) => {
    if (!onUse || !list.length) return;
    setBusy(true);
    try { onUse(await Promise.all(list.map((s) => materialize(s, m)))); setPicked(new Set()); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const savePalette = async () => {
    if (!focus || !changed) return;
    const name = await askText({ title: t("ตั้งชื่อชุดสีนี้", "Name this colour set"), placeholder: t("เช่น โทนวาเลนไทน์", "e.g. Valentine tones"), required: true, confirmText: t("บันทึก", "Save") });
    if (!name?.trim()) return;
    const s = focus, before = new Set(s.palettes.map((p) => p.id));
    try {
      const next = (await send(`/api/stickers/${s.id}`, "PATCH", { palette_add: { name, map } })).data as StickerRow;
      put(next);
      const added = next.palettes.find((p) => !before.has(p.id));
      toast.undo(t("เก็บชุดสีแล้ว", "Colour set saved"), async () => { if (added) await removePalette(next, added, true); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const removePalette = async (s: StickerRow, p: StickerPalette, quiet = false) => {
    try {
      put((await send(`/api/stickers/${s.id}`, "PATCH", { palette_remove: p.id })).data as StickerRow);
      if (!quiet) toast.undo(t(`ลบชุดสี “${p.name}” แล้ว`, `Colour set “${p.name_en || p.name}” deleted`), async () => {
        try { put((await send(`/api/stickers/${s.id}`, "PATCH", { palette_add: p })).data as StickerRow); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const saveEdit = async () => {
    if (!focus || !edit) return;
    if (!edit.name.trim()) { toast.error(t("ใส่ชื่อสติกเกอร์ก่อน", "Enter a name first")); return; }
    const s = focus, old = { name: s.asset.title, name_en: s.name_en ?? "", category: s.category, brand_id: s.brand_id ?? "" };
    setBusy(true);
    try {
      put((await send(`/api/stickers/${s.id}`, "PATCH", edit)).data as StickerRow);
      setEdit(null);
      toast.undo(t("บันทึกแล้ว", "Saved"), async () => { try { put((await send(`/api/stickers/${s.id}`, "PATCH", old)).data as StickerRow); } catch (e) { toast.error((e as Error).message); } });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const restore = async (s: StickerRow) => {
    try { await send(`/api/assets/${s.id}`, "PATCH", { restore: true }); toast.success(t("กู้คืนแล้ว", "Restored")); setFocus(null); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (s: StickerRow) => {
    try {
      await send(`/api/assets/${s.id}`, "DELETE");
      setFocus(null); setPicked((p) => { const n = new Set(p); n.delete(s.id); return n; }); void load();
      toast.undo(t("ย้ายไปถังขยะแล้ว", "Moved to trash"), () => restore(s));
    } catch (e) { toast.error((e as Error).message); }
  };
  const download = async (k: string) => {
    if (!focus) return;
    setBusy(true);
    try { await downloadSticker(focus, k as "Lottie" | "SVG" | "PNG", map); } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const tabs = [
    { key: "all", label: t("ทุกประเภท", "All types"), count: counts.all },
    ...STICKER_KINDS.map((k) => ({ key: k.key, label: t(k.th, k.en), count: counts[k.key] })),
  ];
  const nameOf = (s: StickerRow) => t(s.asset.title, s.name_en || s.asset.title);
  const filtered = !!(q || category || origin || brand || kind !== "all");
  const shown = live ?? map;
  const setColor = (from: string, to: string) => { setLive(null); setMap((m) => { const n = { ...m }; if (from === to) delete n[from]; else n[from] = to; return n; }); };

  if (state === "off") return <p className="py-14 text-center text-sm text-slate-500">{t("คลังสติกเกอร์ยังไม่เปิดใช้ — รอผู้ดูแลเตรียมฐานข้อมูล", "The sticker library isn't switched on yet — waiting for the admin")}</p>;

  const panel = focus && (
    <div ref={side} className="space-y-2.5 text-[13px] md:max-h-[460px] md:overflow-y-auto md:pr-1">
      <div className={`mx-auto max-w-[150px] rounded-lg border border-slate-200 p-2 ${CHECKER}`}><StickerArtView s={focus} map={shown} motion={motion} width={480} /></div>
      {edit ? (
        <div className="space-y-1.5">
          <input value={edit.name} maxLength={120} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={t("ชื่อ", "Name")} placeholder={t("ชื่อ", "Name")} className={`${INPUT} w-full`} />
          <input value={edit.name_en} maxLength={120} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} aria-label={t("ชื่ออังกฤษ", "English name")} placeholder={t("ชื่ออังกฤษ", "English name")} className={`${INPUT} w-full`} />
          <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} aria-label={t("หมวด", "Category")} className={`${INPUT} w-full`}>{STICKER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{t(c.th, c.en)}</option>)}</select>
          <select value={edit.brand_id} onChange={(e) => setEdit({ ...edit, brand_id: e.target.value })} aria-label={t("แบรนด์", "Brand")} className={`${INPUT} w-full`}><option value="">{t("ไม่ระบุแบรนด์", "No brand")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <div className="flex gap-1.5"><button type="button" onClick={() => void saveEdit()} disabled={busy} className={MAIN}>{t("บันทึก", "Save")}</button><button type="button" onClick={() => setEdit(null)} disabled={busy} className={BTN}>{t("ยกเลิก", "Cancel")}</button></div>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-1">
            <p className="min-w-0 flex-1 break-words text-sm font-medium text-slate-800">{nameOf(focus)}</p>
            {!trash && can("assets.edit") && <button type="button" onClick={() => setEdit({ name: focus.asset.title, name_en: focus.name_en ?? "", category: focus.category, brand_id: focus.brand_id ?? "" })} title={t("แก้ชื่อ / หมวด", "Edit name / category")} aria-label={t("แก้ไข", "Edit")} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="edit" /></button>}
            {!trash && can("assets.delete") && <button type="button" onClick={() => void remove(focus)} title={t("ย้ายไปถังขยะ (กู้คืนได้)", "Move to trash (recoverable)")} aria-label={t("ลบ", "Delete")} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Icon name="delete" /></button>}
          </div>
          <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-1">
            <dt className="text-slate-500">{t("ไฟล์", "Files")}</dt>
            <dd className="flex flex-wrap gap-1">{stickerFiles(focus).map((f) => (
              <button key={f} type="button" disabled={busy} onClick={() => void download(f)} title={t(`ดาวน์โหลด ${f}`, `Download ${f}`)} className="inline-flex h-7 items-center gap-1 rounded bg-slate-100 px-2 text-[12px] text-slate-700 hover:bg-slate-200"><Icon name="download" /> {f}</button>
            ))}</dd>
            <dt className="text-slate-500">{t("หมวด", "Category")}</dt><dd>{t(stickerCategory(focus.category).th, stickerCategory(focus.category).en)}</dd>
            <dt className="text-slate-500">{t("ที่มา", "Source")}</dt><dd>{(() => { const o = labelOf(STICKER_ORIGINS, focus.origin); return o ? t(o.th, o.en) : "–"; })()}</dd>
            <dt className="text-slate-500">{t("เพิ่มจาก", "Added from")}</dt><dd>{(() => { const p = labelOf(STICKER_PAGES, focus.origin_page); return p ? t(p.th, p.en) : "–"; })()}</dd>
            <dt className="text-slate-500">{t("แบรนด์", "Brand")}</dt><dd>{brands.find((b) => b.id === focus.brand_id)?.name ?? "–"}</dd>
          </dl>
        </>
      )}
      {trash ? (
        can("assets.edit") && <button type="button" onClick={() => void restore(focus)} className={MAIN}>{t("กู้คืน", "Restore")}</button>
      ) : !edit && (
        <>
          {(focus.palettes.length > 0 || changed) && (
            <div className="flex flex-wrap gap-1">
              <button type="button" aria-pressed={!changed} onClick={() => setMap({})} className={`h-8 rounded-full border px-2.5 text-[12px] ${!changed ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>{t("สีเดิม", "Original")}</button>
              {focus.palettes.map((p) => (
                <span key={p.id} className={`inline-flex h-8 items-center rounded-full border pl-2.5 text-[12px] ${active?.id === p.id ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>
                  <button type="button" aria-pressed={active?.id === p.id} onClick={() => setMap(p.map)} className="max-w-[120px] truncate">{t(p.name, p.name_en || p.name)}</button>
                  {can("assets.edit") ? <button type="button" onClick={() => void removePalette(focus, p)} aria-label={t(`ลบชุดสี ${p.name}`, `Delete colour set ${p.name_en || p.name}`)} className="grid h-8 w-7 place-items-center text-slate-400 hover:text-rose-600"><Icon name="x" /></button> : <span className="w-2.5" />}
                </span>
              ))}
            </div>
          )}
          {focus.has_svg ? (
            <div className="grid grid-cols-2 gap-1.5">
              {colors.map((c, i) => <div key={`${focus.id}-${c}`} className="min-w-0"><span className="text-[11px] text-slate-500">{t(`สีที่ ${i + 1}`, `Colour ${i + 1}`)}</span><ColorInput value={shown[c] ?? c} allowText={false} swatches={swatches} onPreview={(v) => setLive({ ...map, [c]: v })} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) setColor(c, v.toLowerCase()); }} /></div>)}
            </div>
          ) : (
            <div><span className="text-[11px] text-slate-500">{t("ทาสีเดียวทั้งชิ้น (PNG)", "One colour for the whole piece (PNG)")}</span><ColorInput value={map["*"] ?? "#ffffff"} allowText={false} swatches={swatches} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) setMap({ "*": v.toLowerCase() }); }} /></div>
          )}
          <div className="flex flex-wrap gap-1.5 bg-white py-1.5 md:sticky md:bottom-0 md:z-10">
            {onUse && <button type="button" onClick={() => void use([focus], map)} disabled={busy} className={MAIN}>{busy ? t("กำลังเตรียม…", "Preparing…") : t("ใช้ชิ้นนี้", "Use this")}</button>}
            <button type="button" onClick={() => setMap({})} disabled={!changed} className={BTN}>{t("คืนสีเดิม", "Reset colours")}</button>
            {can("assets.edit") && <button type="button" onClick={() => void savePalette()} disabled={!changed || !!active} className={BTN}>{t("บันทึกสีนี้", "Save colours")}</button>}
          </div>
          {onUse && <p className="text-[11px] text-slate-500">{t("ช่องรูปได้เป็นภาพนิ่ง · ไฟล์ขยับกดดาวน์โหลด Lottie ด้านบน", "Image slots get a still picture · download Lottie above for the animated file")}</p>}
        </>
      )}
    </div>
  );

  return (
    <div>
      <ScrollTabs items={tabs} activeKey={kind} onChange={setKind} ariaLabel={t("ประเภทไฟล์", "File type")} className="mb-2" />
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("ค้นชื่อ", "Search names")} aria-label={t("ค้นชื่อสติกเกอร์", "Search stickers")} className={`${INPUT} min-w-[120px] flex-1 md:max-w-[200px]`} />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("หมวด", "Category")} className={INPUT}><option value="">{t("ทุกหมวด", "All categories")}</option>{STICKER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{t(c.th, c.en)}</option>)}</select>
        <select value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label={t("ที่มา", "Source")} className={INPUT}><option value="">{t("ทุกที่มา", "All sources")}</option>{STICKER_ORIGINS.map((c) => <option key={c.key} value={c.key}>{t(c.th, c.en)}</option>)}</select>
        <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label={t("แบรนด์", "Brand")} className={INPUT}><option value="">{t("ทุกแบรนด์", "All brands")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        {!trash && can("assets.upload") && <button type="button" aria-expanded={adding} onClick={() => setAdding((v) => !v)} className={BTN}><Icon name="add" /> {t("เพิ่ม", "Add")}</button>}
        <button type="button" aria-pressed={motion} onClick={() => setMotion((v) => !v)} className={BTN}>{motion ? t("หยุดขยับ", "Stop motion") : t("เล่น", "Play")}</button>
        {can("assets.delete") && <button type="button" aria-pressed={trash} onClick={() => { setTrash((v) => !v); setFocus(null); setPicked(new Set()); setAdding(false); }} className={`${BTN} ${trash ? "border-rose-300 text-rose-700" : ""}`}><Icon name="delete" /> {trash ? t("ออกจากถังขยะ", "Leave trash") : t("ถังขยะ", "Trash")}</button>}
      </div>
      {adding && !trash && (
        <StickerAddPanel page={page} brands={brands} defaultBrand={brand} onClose={() => setAdding(false)}
          onUseExisting={(s) => { known.current.set(s.id, s); choose(s, true); void load(); }}
          onAdded={(list) => {
            void load(); choose(list[0], true);
            toast.undo(t(`เพิ่มเข้าคลังกลาง ${list.length} ชิ้นแล้ว`, `Added ${list.length} to the library`), async () => {
              for (const s of list) { try { await send(`/api/assets/${s.id}`, "DELETE"); } catch (e) { toast.error((e as Error).message); } }
              setFocus(null); void load();
            });
          }} />
      )}
      {sm.mode && (
        <div className="mb-2 space-y-1.5">
          <SelectModeBar count={picked.size} total={rows.length} onAll={sm.selectAll} onClear={sm.exit} />
          <div className="flex flex-wrap gap-1.5">
            {can("assets.edit") && <button type="button" onClick={() => setBulk(true)} disabled={busy || picked.size > 200} className={BTN}><Icon name="palette" /> {t(`เปลี่ยนสีตามแบรนด์ ${picked.size} ชิ้น`, `Recolour ${picked.size} to a brand`)}</button>}
            {onUse && multiple && <button type="button" onClick={() => void use(pickedRows, {})} disabled={busy} className={MAIN}>{t(`ใช้ ${picked.size} ชิ้นที่ติ๊ก`, `Use ${picked.size} selected`)}</button>}
          </div>
        </div>
      )}
      <div className={focus ? "grid gap-3 md:grid-cols-[minmax(0,1fr)_236px]" : ""}>
        <div className="min-w-0">
          {state === "loading" && !rows.length ? <p className="py-14 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
            : state === "error" ? <p className="py-14 text-center text-sm text-slate-500">{t("โหลดสติกเกอร์ไม่สำเร็จ", "Couldn't load stickers")} <button type="button" onClick={() => void load()} className="ml-1 text-violet-700 underline">{t("ลองใหม่", "Try again")}</button></p>
            : !rows.length ? <p className="py-14 text-center text-sm text-slate-500">{trash ? t("ถังขยะว่าง", "Trash is empty") : filtered ? t("ไม่พบสติกเกอร์ ลองเปลี่ยนตัวกรอง", "No stickers found — try other filters") : t("ยังไม่มีสติกเกอร์ — กด “เพิ่ม” เพื่อใส่ชิ้นแรก", "No stickers yet — press “Add” to start")}</p>
            : (
              <div className={`grid max-h-[340px] grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2 md:max-h-[460px] md:grid-cols-[repeat(auto-fill,minmax(104px,1fr))] overflow-y-auto pr-1 ${state === "loading" ? "opacity-60" : ""}`}>
                {rows.map((s) => {
                  const on = picked.has(s.id);
                  return (
                    <div key={s.id} {...sm.pressProps(s.id)} className={`relative overflow-hidden rounded-lg border-2 bg-white ${focus?.id === s.id ? "border-violet-500" : on ? "border-blue-400" : "border-slate-200 hover:border-violet-300"}`}>
                      <button type="button" aria-pressed={focus?.id === s.id} title={nameOf(s)} className="block w-full text-left"
                        onClick={(e) => (sm.mode ? sm.pick(s.id, e) : choose(s, true))} onDoubleClick={() => { if (onUse && !trash && !sm.mode && !busy) void use([s], {}); }}>
                        <StickerArtView s={s} motion={motion} className={`p-1 ${CHECKER}`} />
                        <span className="block truncate px-1.5 pt-1 text-[12px] text-slate-700">{nameOf(s)}</span>
                        <span className="block px-1.5 pb-1 text-[10px] leading-tight text-slate-500">{stickerFiles(s).join(" · ")}</span>
                      </button>
                      {!trash && <button type="button" role="checkbox" aria-checked={on} aria-label={t(`ติ๊ก ${s.asset.title}`, `Select ${nameOf(s)}`)} onClick={(e) => { e.stopPropagation(); sm.pick(s.id, e); }}
                        className="absolute left-0 top-0 grid h-8 w-8 place-items-center"><span className={`grid h-4 w-4 place-items-center rounded border text-[10px] ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-400 bg-white/90"}`}>{on ? "✓" : ""}</span></button>}
                    </div>
                  );
                })}
                {rows.length < total && <button type="button" disabled={more} onClick={() => void load(rows.length)} className={`${BTN} col-span-full justify-self-center`}>{more ? t("กำลังโหลด…", "Loading…") : t(`โหลดเพิ่ม (${rows.length}/${total})`, `Load more (${rows.length}/${total})`)}</button>}
              </div>
            )}
        </div>
        {panel}
      </div>
      {bulk && <BrandRecolorModal rows={pickedRows} brands={brands} zIndex={zIndex ? zIndex + 5 : undefined} onClose={() => setBulk(false)} onSaved={() => { setPicked(new Set()); setFocus(null); void load(); }} />}
    </div>
  );
}

/** เปิดคลังสติกเกอร์เป็นป๊อป (คลังไฟล์ · Creative Studio · หน้าลงสตอรี่) */
export function StickerLibraryModal({ onClose, ...p }: StickerLibraryProps & { onClose: () => void }) {
  const t = useT();
  return (
    <ERPModal open onClose={onClose} size="xl" zIndex={p.zIndex} storageKey="sticker-library" title={t("คลังสติกเกอร์กลาง", "Shared sticker library")}
      description={p.onUse ? t("กดเลือก แล้วกด “ใช้ชิ้นนี้” · ดับเบิลคลิก = ใช้ทันที", "Pick one, then “Use this” · double-click uses it right away") : t("เพิ่มที่นี่ หยิบใช้ได้ทุกหน้าที่เลือกรูปจากคลัง", "Add once here, use it anywhere you pick images")}>
      <StickerLibrary {...p} />
    </ERPModal>
  );
}
