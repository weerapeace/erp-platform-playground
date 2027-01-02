"use client";

/** 🏷 สติกเกอร์กลางในแผงชิ้นส่วน: หมวด (มีจำนวน) · ค้นชื่อ · ใช้ล่าสุด · กดวางบนภาพ · เลือกสีเดิมหรือสีของธีม
 *   ข้อมูล = คลังสติกเกอร์กลาง (/api/stickers) · เปลี่ยนสี = ตัวเดิมของคลัง (materialize: เก็บสำเนา PNG เข้าคลังรูป จำไว้ไม่ทำซ้ำ) */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";
import { StickerArtView } from "@/components/sticker-library/art";
import { call, loadArt, materialize, type ColorMap } from "@/components/sticker-library/render";
import { useToast } from "@/components/toast";
import { useRecentPicks } from "@/lib/recent-picks";
import { STICKER_CATEGORIES, brandColorMap, stickerCategory, type StickerRow } from "@/lib/stickers";
import { BTN, IN } from "./detail-parts";

export type ThemeSwatch = { key: string; color: string; label: string };
const PAGE = 48;
/** ไฟล์ที่วาง → สติกเกอร์ต้นฉบับ (เปลี่ยนสีชิ้นที่วางไปแล้วได้ ระหว่างที่เปิดหน้านี้) · สำเนาสีเดียวกันใช้ซ้ำ */
const placed = new Map<string, StickerRow>(), copies = new Map<string, Promise<string>>();
export const stickerOf = (key: string) => placed.get(key) ?? null;
async function mapFor(s: StickerRow, color: string | null): Promise<ColorMap> {
  if (!color) return {};
  const art = s.has_svg ? await loadArt(s) : null, map = art?.svg ? brandColorMap(art.colors, color) : {};
  // มีแต่ PNG หรือลายเส้นสีขาวล้วน = ทาสีเดียวทั้งชิ้น
  return Object.keys(map).length ? map : { "*": color };
}
export async function stickerFile(s: StickerRow, color: string | null): Promise<string> {
  const id = `${s.id}|${color ?? ""}`;
  let p = copies.get(id);
  if (!p) { p = mapFor(s, color).then((m) => materialize(s, m)).then((a) => { if (!a.r2_key) throw new Error("file"); return a.r2_key; }); p.catch(() => copies.delete(id)); copies.set(id, p); }
  const key = await p; placed.set(key, s); return key;
}

export function StickerPanel({ swatches, disabled, onAdd }: { swatches: ThemeSwatch[]; disabled: boolean; onAdd: (key: string, label: string) => Promise<void> }) {
  const t = useT(), toast = useToast();
  const [q, setQ] = useState(""), [find, setFind] = useState(""), [cat, setCat] = useState("sale"), [rows, setRows] = useState<StickerRow[]>([]), [total, setTotal] = useState(0), [counts, setCounts] = useState<Record<string, number>>({});
  const [state, setState] = useState<"loading" | "ok" | "error">("loading"), [busy, setBusy] = useState<string | null>(null), [tint, setTint] = useState(""), [again, setAgain] = useState(0), seq = useRef(0);
  const { recent, remember } = useRecentPicks<StickerRow>("studio-tpl-stickers"), color = swatches.find((s) => s.key === tint)?.color ?? null;
  useEffect(() => { const x = setTimeout(() => setFind(q.trim()), 250); return () => clearTimeout(x); }, [q]);
  const load = async (offset: number) => {
    const my = ++seq.current; setState("loading");
    try {
      const j = await call(`/api/stickers?${new URLSearchParams({ q: find, category: find ? "" : cat, limit: String(PAGE), offset: String(offset) })}`);
      if (my !== seq.current) return;
      const got = (j.data as StickerRow[]) ?? [];
      setRows((r) => (offset ? [...r, ...got.filter((x) => !r.some((y) => y.id === x.id))] : got)); setTotal(Number(j.total) || 0); setCounts((j.categories as Record<string, number>) ?? {}); setState("ok");
    } catch { if (my === seq.current) setState("error"); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(0); }, [find, cat, again]);
  const use = async (s: StickerRow) => {
    setBusy(s.id);
    try { await onAdd(await stickerFile(s, color), t(s.asset.title, s.name_en || s.asset.title)); remember(s); }
    catch { toast.error(t("วางสติกเกอร์นี้ไม่ได้ ลองใหม่ หรือเลือกชิ้นอื่น", "Couldn't place this sticker. Try again or pick another")); }
    finally { setBusy(null); }
  };
  const cats = STICKER_CATEGORIES.filter((c) => counts[c.key]).sort((a, b) => (a.key === "sale" ? -1 : b.key === "sale" ? 1 : a.key === "other" ? 1 : b.key === "other" ? -1 : counts[b.key] - counts[a.key]));
  const tile = (s: StickerRow) => { const name = t(s.asset.title, s.name_en || s.asset.title), c = stickerCategory(s.category); return (
    <button key={s.id} type="button" disabled={disabled || !!busy} onClick={() => void use(s)} title={`${name} · ${t(c.th, c.en)}`} aria-label={t(`วาง ${name}`, `Place ${name}`)} className="min-w-0 rounded-lg border border-slate-200 bg-white p-1 hover:border-violet-400 disabled:opacity-50">
      <StickerArtView s={s} motion={false} width={160} className="rounded bg-slate-100 p-1" /><span className="block truncate pt-0.5 text-center text-[11px] text-slate-600">{busy === s.id ? t("กำลังวาง…", "Placing…") : name}</span></button>); };
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5";
  return (
    <section className="space-y-2">
      <input className={IN} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นทุกหมวด เช่น หัวใจ ดอกไม้", "Search all, such as heart or flower")} aria-label={t("ค้นสติกเกอร์", "Search stickers")} />
      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">{t("สีตอนวาง", "Colour")}
        {[{ key: "", color: "", label: t("สีเดิม", "Original") }, ...swatches].map((s) => <button key={s.key} type="button" aria-pressed={tint === s.key} onClick={() => setTint(s.key)} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${tint === s.key ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:border-violet-400"}`}>{s.color && <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: s.color }} />}{s.label}</button>)}</div>
      {!find && recent.length > 0 && <><div className="text-[12px] text-slate-500">{t("ใช้ล่าสุด", "Recently used")}</div><div className={grid}>{recent.map(tile)}</div></>}
      {!find && <ScrollTabs variant="tiles" ariaLabel={t("หมวดสติกเกอร์", "Sticker category")} activeKey={cat} onChange={setCat}
        items={(cats.length ? cats : [stickerCategory(cat)]).map((c) => ({ key: c.key, icon: c.icon, label: t(c.th, c.en).split(" / ")[0], title: `${t(c.th, c.en)}${counts[c.key] ? ` (${counts[c.key]})` : ""}`, color: "#7c3aed" }))} />}
      <div className={grid}>{rows.map(tile)}</div>
      {state === "error" ? <p className="text-[12px] text-rose-600">{t("โหลดสติกเกอร์ไม่สำเร็จ", "Couldn't load the stickers")} <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>{t("ลองใหม่", "Retry")}</button></p>
        : state === "loading" ? <p className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
        : !rows.length ? <p className="text-[12px] text-slate-500">{t("ไม่พบสติกเกอร์ ลองคำอื่นหรือเลือกหมวดอื่น", "No stickers found. Try another word or category")}</p>
        : rows.length < total && <button type="button" className={`${BTN} w-full justify-center`} onClick={() => void load(rows.length)}>{t(`ดูเพิ่ม (เหลือ ${total - rows.length})`, `Show more (${total - rows.length} left)`)}</button>}
    </section>
  );
}

/** เปลี่ยนสีสติกเกอร์ที่วางแล้วให้เข้ากับธีม */
export function StickerTint({ itemKey, swatches, onKey }: { itemKey: string; swatches: ThemeSwatch[]; onKey: (key: string) => void }) {
  const t = useT(), toast = useToast(), [busy, setBusy] = useState(false), s = stickerOf(itemKey);
  if (!s || !swatches.length) return null;
  const go = async (color: string | null) => { setBusy(true); try { onKey(await stickerFile(s, color)); } catch { toast.error(t("เปลี่ยนสีไม่สำเร็จ ลองใหม่", "Couldn't recolour it. Please try again")); } finally { setBusy(false); } };
  return (
    <div className="space-y-1.5"><div className="text-[13px] font-semibold text-slate-700">{t("สีของสติกเกอร์", "Sticker colour")}</div>
      <div className="flex flex-wrap gap-1.5"><button type="button" className={`${BTN} !px-2 !py-1 text-[12px]`} disabled={busy} onClick={() => void go(null)}><Icon value="i:arrow-back-up" /> {t("สีเดิม", "Original")}</button>
        {swatches.map((x) => <button key={x.key} type="button" disabled={busy} onClick={() => void go(x.color)} className={`${BTN} !px-2 !py-1 text-[12px]`}><span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: x.color }} />{x.label}</button>)}</div></div>
  );
}
