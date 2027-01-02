"use client";
/**
 * ป๊อป "ดึงรูปจากที่อื่นใน ERP" ของป๊อปสร้างคอนเทนต์ (เจ้าของสั่ง 2027-01-02)
 *   kind="album"    → อัลบั้มในเมนู Contents (รูปจริงที่จะโพสต์)
 *   kind="campaign" → รูปบนกระดานแคมเปญ + รูปของโพสต์ในแคมเปญนั้น (อ้างอิง)
 *   kind="trend"    → รูปในหน้าเทรนด์ แบ่งตามหมวดย่อย แล้วตามช่วง (อ้างอิง)
 * 2 จังหวะ: เลือกแหล่ง → ติ๊กรูปได้หลายใบ · คืนไฟล์เดิม ไม่อัปซ้ำ ผู้เรียกเก็บเอง
 * ห้ามใช้: หยิบจากคลังทั้งหมด (AssetPicker) · รูปที่กดดาวไว้ (RefLibraryPicker)
 * กติกา: lib/content-image-sources
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { getContentAlbum, listContentAlbums } from "@/components/asset-library/contents/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { mediaFromLibrary } from "@/lib/content-real-media";
import { filterSources, rankSources, uniqueImages, type ImageSource, type ImageSourceKind, type SourceImage } from "@/lib/content-image-sources";
import { useOptions } from "@/components/option-manager";
import { flattenTrendImages, groupByTheme } from "@/lib/trend-themes";
import { listCampaigns, listContent, listTrends, type TrendItem } from "../data";
import { loadBoardItems } from "../brief-board-items";

const img = (key: string, note?: string | null): SourceImage => ({ key, kind: "image", note: note ?? null });

export function SourceImagePicker({ kind, brandId, productCode, startId, markedKeys, onClose, onPick }: {
  kind: ImageSourceKind;
  brandId: string | null;
  /** รุ่นที่เลือกไว้ → แหล่งที่ตรงรุ่นขึ้นก่อน */
  productCode?: string | null;
  /** เปิดแหล่งนี้เลย (เช่น แคมเปญที่เลือกในฟอร์ม) */
  startId?: string | null;
  /** ใส่ไว้แล้ว = จาง กดไม่ได้ */
  markedKeys: string[];
  onClose: () => void;
  onPick: (items: SourceImage[]) => void;
}) {
  const t = useT();
  const [sources, setSources] = useState<ImageSource[] | null>(null);
  const [trends, setTrends] = useState<TrendItem[]>([]);
  const subs = useOptions("trend_theme"), types = useOptions("trend_type");
  const themes = useMemo(() => groupByTheme(flattenTrendImages(trends), subs.items.map((s) => s.id)).byTheme, [trends, subs.items]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(startId ?? null);
  const [loaded, setPics] = useState<SourceImage[] | null>(null);
  const [picErr, setPicErr] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<Map<string, SourceImage>>(new Map());

  const load = useCallback(async () => {
    setError(null); setSources(null);
    try {
      if (kind === "album") {
        const rows = await listContentAlbums();
        setSources(rows.filter((a) => a.file_count > 0).map((a) => ({ id: a.id, title: a.name, brandId: a.brand_id, brandName: a.brand_name, cover: a.cover_key ? r2ImageUrl(a.cover_key, 320) : null, count: a.file_count,
          words: [...a.parent_sku_codes, ...a.products.map((p) => p.name)] })));
      } else if (kind === "campaign") {
        const rows = await listCampaigns();
        setSources(rows.map((c) => ({ id: c.id, title: c.name, brandId: c.brand_id ?? null, brandName: c.brand_label ?? null, cover: null, count: null, words: [] })));
      } else {
        const rows = await listTrends();
        setTrends(rows);
        setSources(rows.filter((x) => x.ref_images.length > 0).map((x) => ({ id: x.id, title: x.title, brandId: x.brand_id, brandName: x.brand_name, cover: x.cover_url, count: x.ref_images.length, words: x.tags })));
      }
    } catch (e) { setError((e as Error).message); }
  }, [kind]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setPics(null); setPicErr(null);
    if (!openId || kind === "trend") return;
    let live = true;
    const run = async (): Promise<SourceImage[]> => {
      if (kind === "album") return (await getContentAlbum(openId)).files.filter((f) => f.asset_type === "image" || f.asset_type === "video").map(mediaFromLibrary);
      const [board, posts] = await Promise.all([loadBoardItems("creative_campaign", openId), listContent({ campaign_id: openId })]);
      return uniqueImages(board.images.map((x) => img(x.r2_key)), posts.flatMap((p) => [...(p.image_keys ?? []), ...(p.ref_image_keys ?? [])].map((k) => img(k, p.title))));
    };
    run().then((r) => { if (live) setPics(uniqueImages(r)); }).catch((e) => { if (live) setPicErr((e as Error).message); });
    return () => { live = false; };
  }, [openId, kind, retry]);
  // เทรนด์โหลดมาครบแล้วตั้งแต่หน้ารายการ — คิดจากที่มีอยู่ ไม่ต้องโหลดซ้ำ (ห้ามใส่ themes ใน effect: รายการหมวดเป็นชุดใหม่ทุกครั้งที่วาดจนกว่าจะโหลดเสร็จ)
  const pics = kind !== "trend" ? loaded : !openId || !sources ? null : uniqueImages((themes.get(openId)?.map((x) => x.key) ?? trends.find((x) => x.id === openId)?.ref_images ?? []).map((k) => img(k)));

  // เทรนด์: หมวดย่อยที่มีรูปขึ้นก่อน (หน้าเทรนด์แบ่งประเภท → หมวด) แล้วค่อยรายช่วง เช่น 2027 Q1
  const themeSources = useMemo<ImageSource[]>(() => (kind !== "trend" ? [] : subs.items.flatMap((s) => {
    const list = themes.get(s.id) ?? [];
    const type = types.items.find((x) => x.id === s.group_id);
    return list.length ? [{ id: s.id, title: t(s.name, s.name_en || s.name), brandId: null, brandName: type ? t(type.name, type.name_en || type.name) : null, cover: r2ImageUrl(list[0].key, 320), count: list.length, words: [] }] : [];
  })), [kind, subs.items, types.items, themes, t]);
  const shown = useMemo(() => [...filterSources(themeSources, q), ...filterSources(rankSources(sources ?? [], brandId, productCode ?? null), q)], [themeSources, sources, brandId, productCode, q]);
  const cur = [...themeSources, ...(sources ?? [])].find((s) => s.id === openId) ?? null;
  const toggle = (m: SourceImage) => setPicked((old) => { const n = new Map(old); if (n.has(m.key)) n.delete(m.key); else n.set(m.key, m); return n; });
  const have = (k: string) => markedKeys.includes(k);
  const free = (pics ?? []).filter((m) => !have(m.key));
  const allOn = free.length > 0 && free.every((m) => picked.has(m.key));

  const title = kind === "album" ? t("ดึงรูปจากคอนเทนต์", "Pull from Contents") : kind === "campaign" ? t("ดึงรูปจากแคมเปญ", "Pull from a campaign") : t("ดึงรูปจากเทรนด์", "Pull from trends");
  const emptyTitle = kind === "album" ? t("ยังไม่มีอัลบั้มที่มีรูป", "No albums with images yet") : kind === "campaign" ? t("ยังไม่มีแคมเปญ", "No campaigns yet") : t("ยังไม่มีเทรนด์ที่มีรูป", "No trends with images yet");

  return (
    <ERPModal open onClose={onClose} size="lg" zIndex={60} title={title} hasUnsavedChanges={picked.size > 0}
      footer={<>
        <span className="mr-auto text-sm text-slate-500">{picked.size ? t(`เลือก ${picked.size} รูป`, `${picked.size} selected`) : t("ยังไม่ได้เลือก", "Nothing selected")}</span>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => onPick([...picked.values()])} disabled={!picked.size} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">{t("ใส่รูปที่เลือก", "Add selected")}</button>
      </>}>
      {openId ? (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <button type="button" onClick={() => setOpenId(null)} className="h-9 shrink-0 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:chevron-left" size={14} className="mr-1" />{t("เลือกที่อื่น", "Back")}</button>
            <span className="min-w-0 truncate text-sm font-medium text-slate-900">{cur?.title ?? ""}</span>
            {free.length > 1 && <button type="button" onClick={() => setPicked((old) => { const n = new Map(old); for (const m of free) { if (allOn) n.delete(m.key); else n.set(m.key, m); } return n; })}
              className="ml-auto shrink-0 text-xs font-medium text-violet-700 hover:underline">{allOn ? t("เอาออกทั้งหมด", "Clear all") : t(`เลือกทั้งหมด ${free.length}`, `Select all ${free.length}`)}</button>}
          </div>
          {picErr ? <ErrorState hint={picErr} onRetry={() => setRetry((n) => n + 1)} /> : !pics ? <LoadingState label={t("กำลังโหลดรูป…", "Loading images…")} />
            : pics.length === 0 ? <EmptyState icon={<Icon value="i:photo" size={32} />} title={t("ที่นี่ยังไม่มีรูป", "No images here yet")} hint={t("กด เลือกที่อื่น เพื่อดูรายการอื่น", "Go back to choose another one")} /> : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {pics.map((m) => { const on = picked.has(m.key), old = have(m.key); return (
                  <button key={m.key} type="button" disabled={old} onClick={() => toggle(m)} aria-pressed={on} title={m.note || m.file_name || undefined} aria-label={m.note || m.file_name || t("รูป", "Image")}
                    className={`relative aspect-square overflow-hidden rounded-lg border bg-slate-50 ${on ? "border-violet-500 ring-2 ring-violet-300" : "border-slate-200 hover:border-violet-300"} ${old ? "cursor-not-allowed opacity-50" : ""}`}>
                    {m.kind === "video" && m.key.startsWith("drive:")
                      ? <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-800 px-1 text-white"><Icon value="i:movie" size={22} /><span className="w-full truncate text-center text-[10px]">{m.file_name}</span></span>
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={r2ImageUrl(m.key, 320) ?? ""} alt="" loading="lazy" className="h-full w-full object-cover" />}
                    <span className={`absolute left-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 ${on ? "border-violet-600 bg-violet-600 text-white" : "border-white bg-black/25 text-transparent"}`}>{on && <Icon name="check" size={14} />}</span>
                    {old && <span className="absolute right-1 top-1 rounded bg-white/90 px-1.5 text-[10px] text-slate-600">{t("ใส่แล้ว", "Added")}</span>}
                  </button>
                ); })}
              </div>
            )}
        </div>
      ) : error ? <ErrorState hint={error} onRetry={() => void load()} /> : !sources ? <LoadingState label={t("กำลังโหลด…", "Loading…")} />
        : sources.length === 0 ? <EmptyState icon={<Icon value="i:photo" size={32} />} title={emptyTitle} /> : (
          <div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อ แบรนด์ รหัสรุ่น หรือแท็ก", "Search name, brand, model code or tag")} aria-label={t("ค้นหา", "Search")}
              className="mb-3 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300" />
            {shown.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{t("ไม่เจอ ลองเปลี่ยนคำค้น", "No matches. Try another search.")}</p> : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {shown.map((s) => (
                  <button key={s.id} type="button" onClick={() => setOpenId(s.id)} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-violet-300 hover:bg-violet-50/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {s.cover ? <img src={s.cover} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-md object-cover" />
                      : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-400"><Icon value={kind === "campaign" ? "i:speakerphone" : "i:photo"} size={20} /></span>}
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm leading-snug text-slate-900">{s.title}</span>
                      <span className="block truncate text-[11px] text-slate-500">{[s.brandName ?? t("ทุกแบรนด์", "All brands"), s.count != null ? t(`${s.count} รูป`, `${s.count} images`) : null].filter(Boolean).join(" · ")}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
    </ERPModal>
  );
}
