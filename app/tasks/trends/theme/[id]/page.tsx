"use client";

// ============================================================
// เปิดหมวดย่อยของเทรนด์ 1 หมวด (เช่น ธีมดีไซน์ › Whimsy) — ผนังรูปซ้าย · รายละเอียดขวา (มือถือ = เรียงลงมา)
//   id = "none" → รูปที่ยังไม่แยกหมวด (ไม่มีแผงรายละเอียด)
//   เลือกหลายรูป → ย้าย/เพิ่มหมวดพร้อมกัน · กรองตามช่วง · เพิ่มรูปเข้าช่วงที่เลือก · ส่งทั้งหมวดขึ้นกระดานแคมเปญ
// ของกลาง: CardGrid · useSelectMode/SelectModeBar · OptionPicker · Choice · ImageAttach · ImageLightbox · CampaignBoardPicker · ERPModal
// ============================================================
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { ERPModal } from "@/components/modal";
import { StandaloneShell } from "@/components/standalone-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { CardGrid, CardViewBar, useGalleryColumns } from "@/components/gallery-columns";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { ImageAttach } from "@/components/image-attach";
import { ImageLightbox } from "@/components/image-lightbox";
import { OptionPicker } from "@/components/option-manager";
import { CampaignBoardPicker, useCanSendToBoard } from "@/components/campaign-board-send";
import { r2ImageUrl } from "@/lib/r2-image";
import { TREND_MAX_REFS, isHttpUrl } from "@/lib/creative-trends-meta";
import { THEME_CARD_PREFIX, nextThemes, withThemes, type TrendImage } from "@/lib/trend-themes";
import { getTrend, updateTrend } from "../../../data";
import { PeriodFilter } from "../../period-filter";
import { ColorSwatches, InfoRow } from "../../trend-info";
import { SearchTerms } from "../../search-terms";
import { useTrendThemes } from "../../use-trend-themes";

const ThemeEditModal = dynamic(() => import("../../theme-edit-modal").then((m) => m.ThemeEditModal), { ssr: false });

export default function TrendThemePage() {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can("tasks.edit" as never);
  const canSend = useCanSendToBoard();
  const id = String(useParams().id ?? "");
  const none = id === "none";

  const d = useTrendThemes();
  const theme = d.subs.find((x) => x.id === id) ?? null;
  const inTheme = useMemo(() => (none ? d.unsorted : d.byTheme.get(id) ?? []), [none, d.unsorted, d.byTheme, id]);
  const [period, setPeriod] = useState("all");
  useEffect(() => { const p = new URLSearchParams(window.location.search).get("period"); if (p) setPeriod(p); }, []);
  // ช่วงที่กรองอยู่ไม่มีรูปแล้ว → กลับไปทุกช่วง
  const activePeriod = inTheme.some((x) => x.trendId === period) ? period : "all";
  const shown = useMemo(() => (activePeriod === "all" ? inTheme : inTheme.filter((x) => x.trendId === activePeriod)), [inTheme, activePeriod]);

  const gallery = useGalleryColumns("trend-wall", 4, "0.5rem");
  const order = useMemo(() => shown.map((x) => x.id), [shown]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  // รูปที่ไม่อยู่บนจอแล้ว (เปลี่ยนช่วง/ย้ายออก) = ไม่นับว่าเลือก
  const selected = useMemo(() => new Set(order.filter((k) => picked.has(k))), [order, picked]);
  const sm = useSelectMode({ order, selected, onChange: setPicked, enabled: canEdit });

  const [view, setView] = useState<{ ids: string[]; index: number } | null>(null);
  const [move, setMove] = useState<TrendImage[] | null>(null);
  const [edit, setEdit] = useState(false);
  const [send, setSend] = useState(false);
  const byId = useMemo(() => new Map(d.allImages.map((x) => [x.id, x])), [d.allImages]);

  const name = none ? t("รูปที่ยังไม่แยกหมวด", "Uncategorised images") : theme ? t(theme.name, theme.name_en || theme.name) : t("เทรนด์", "Trends");
  const typeName = theme ? t(theme.group ?? "", theme.group_en || theme.group || "") : "";

  if (d.error || (!d.loading && !none && !theme)) return (
    <StandaloneShell title={t("เทรนด์", "Trends")} icon="i:flame" accent="violet">
      <div className="p-8">
        {d.error ? <ErrorState title={t("เปิดหมวดนี้ไม่ได้", "Couldn't open this category")} hint={d.error} onRetry={() => void d.reload()} />
          : <EmptyState icon={<Icon value="i:flame" />} title={t("ไม่พบหมวดนี้", "Category not found")} hint={t("อาจถูกลบไปแล้ว กู้คืนได้ที่ \"จัดการประเภท\"", "It may have been deleted. Restore it under \"Manage types\"")} />}
        <p className="mt-3 text-center"><Link href="/tasks/trends" className="text-sm text-violet-600 hover:underline">← {t("กลับหน้าเทรนด์", "Back to trends")}</Link></p>
      </div>
    </StandaloneShell>
  );

  const selectedImages = shown.filter((x) => selected.has(x.id));
  const btn = "inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50";
  return (
    <StandaloneShell title={name} icon="i:flame" accent="violet">
      <div className="border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/tasks/trends" className={btn}>← {t("เทรนด์", "Trends")}</Link>
          <h1 className="order-last w-full min-w-0 text-lg font-bold text-slate-900 sm:order-none sm:w-auto sm:flex-1 sm:truncate">{typeName && <span className="font-normal text-slate-400">{typeName} › </span>}{name}</h1>
          {theme && canSend && <button type="button" onClick={() => setSend(true)} className={btn}><Icon name="send" />{t("ส่งขึ้นกระดานแคมเปญ", "Send to campaign board")}</button>}
          {theme && canEdit && <button type="button" onClick={() => setEdit(true)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-violet-200 px-3 text-sm font-medium text-violet-700 hover:bg-violet-50"><Icon name="edit" />{t("แก้ไข", "Edit")}</button>}
        </div>
      </div>

      <div className="px-4 py-5 sm:px-8">
        {d.loading ? <LoadingState /> : (
          <div className={`grid grid-cols-1 items-start gap-4 ${theme ? "lg:grid-cols-[minmax(0,1fr)_360px]" : ""}`}>
            <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
              <div className="mb-3"><PeriodFilter images={inTheme} value={activePeriod} onChange={setPeriod} /></div>
              {sm.mode ? (
                <div className="sticky top-2 z-20 mb-3 space-y-2">
                  <SelectModeBar count={selected.size} total={order.length} onAll={sm.selectAll} onClear={sm.exit} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setMove(selectedImages)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700"><Icon name="folder" />{none ? t("จัดเข้าหมวด", "Add to category") : t("ย้าย / เพิ่มหมวด", "Move / add category")}</button>
                    {theme && <button type="button" className={btn} onClick={() => void d.assign(selectedImages, [], [id], t(`เอา ${selectedImages.length} รูปออกจาก "${name}" แล้ว`, `Took ${selectedImages.length} image(s) out of "${name}"`)).then((ok) => { if (ok) sm.exit(); })}>{t("เอาออกจากหมวดนี้", "Remove from this category")}</button>}
                  </div>
                </div>
              ) : <CardViewBar gallery={gallery} count={t(`${shown.length} รูป`, `${shown.length} image(s)`)} />}
              <CardGrid gallery={gallery} isEmpty={!shown.length} empty={<EmptyState icon={<Icon name="image" />} title={none ? t("แยกหมวดครบทุกรูปแล้ว", "Every image is sorted") : t("ยังไม่มีรูปในหมวดนี้", "No images in this category yet")}
                hint={theme && canEdit ? t("เพิ่มรูปด้านล่าง หรือจัดรูปเดิมเข้าหมวดจาก \"ยังไม่แยกหมวด\"", "Add images below, or sort existing ones from \"Uncategorised\"") : undefined} />}>
                {shown.map((x, i) => {
                  const on = selected.has(x.id);
                  return (
                    <div key={x.id} {...sm.pressProps(x.id)} className={`group relative aspect-square overflow-hidden rounded-lg border bg-slate-100 ${on ? "border-violet-500 ring-2 ring-violet-400" : "border-slate-200"}`}>
                      <button type="button" onClick={(e) => (sm.mode ? sm.pick(x.id, e) : setView({ ids: order, index: i }))} title={x.info.note || x.trendTitle} aria-label={t(`รูปที่ ${i + 1} · ${x.trendTitle}`, `Image ${i + 1} · ${x.trendTitle}`)}
                        className="block h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r2ImageUrl(x.key, gallery.thumbW(480)) ?? ""} alt={x.info.note ?? ""} loading="lazy" draggable={false} className="h-full w-full object-cover" />
                      </button>
                      {canEdit && <button type="button" role="checkbox" aria-checked={on} aria-label={t(`เลือกรูปที่ ${i + 1}`, `Select image ${i + 1}`)} onClick={(e) => { e.stopPropagation(); sm.pick(x.id, e); }}
                        className={`absolute left-1 top-1 flex h-7 w-7 items-center justify-center rounded bg-white/90 ${on ? "text-violet-600" : `text-slate-400 ${sm.mode ? "" : "sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover:opacity-100"}`}`}><Icon name={on ? "square-check" : "square"} /></button>}
                      {!gallery.compact && activePeriod === "all" && <span className="pointer-events-none absolute bottom-1 max-sm:hidden left-1 max-w-[90%] truncate rounded bg-white/90 px-1.5 py-0.5 text-[11px] text-slate-600">{x.trendTitle}</span>}
                    </div>
                  );
                })}
              </CardGrid>
              {theme && canEdit && <AddImages themeId={id} themeName={name} trends={d.trends} prefer={activePeriod} reload={d.reload} />}
            </section>

            {theme && (
              <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                <InfoRow label={t("ค้นใน Pinterest ด้วยคำนี้", "Search Pinterest for")}>
                  {theme.detail?.search_terms.length ? <SearchTerms terms={theme.detail.search_terms} />
                    : canEdit ? <button type="button" onClick={() => setEdit(true)} className="text-sm text-violet-600 hover:underline">＋ {t("เพิ่มคำค้น", "Add search terms")}</button> : <span className="text-sm text-slate-400">—</span>}
                </InfoRow>
                {([["summary", t("รายละเอียด", "Details"), t("เพิ่มรายละเอียด", "Add details")], ["how_to_use", t("เราจะใช้ยังไง", "How we use it"), t("เพิ่มวิธีใช้", "Add how we use it")]] as const).map(([k, label, add]) => (
                  <InfoRow key={k} label={label}>
                    {theme.detail?.[k] ? <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-800">{theme.detail[k]}</p>
                      : canEdit ? <button type="button" onClick={() => setEdit(true)} className="text-sm text-violet-600 hover:underline">＋ {add}</button> : <span className="text-sm text-slate-400">—</span>}
                  </InfoRow>
                ))}
                <InfoRow label={t("โทนสี", "Colour tone")}>
                  {theme.detail?.colors.length ? <ColorSwatches colors={theme.detail.colors} />
                    : canEdit ? <button type="button" onClick={() => setEdit(true)} className="text-sm text-violet-600 hover:underline">＋ {t("เพิ่มโทนสี", "Add colours")}</button> : <span className="text-sm text-slate-400">—</span>}
                </InfoRow>
              </section>
            )}
          </div>
        )}
      </div>

      <ImageLightbox swipe="follow" index={view ? view.index : -1} onClose={() => setView(null)} onIndex={(i) => setView((v) => (v ? { ...v, index: i } : v))}
        images={(view?.ids ?? []).map((k) => ({ url: r2ImageUrl(byId.get(k)?.key ?? "", 1600) ?? "", label: byId.get(k)?.trendTitle ?? null }))}
        side={(i) => {
          const x = byId.get(view?.ids[i] ?? "");
          if (!x) return null;
          const cur = x.themes.filter((k) => d.subs.some((s) => s.id === k));
          return (
            <div key={x.id} className="space-y-3 rounded-xl bg-white p-3 text-sm text-slate-700">
              <div><p className="mb-1 text-xs text-slate-500">{t("หมวดของรูปนี้ (เลือกได้หลายหมวด)", "Categories (pick several)")}</p>
                <OptionPicker kind="trend_theme" multi noManage panelZ={10050} disabled={!canEdit} value={cur} placeholder={t("เลือกหมวด", "Choose categories")}
                  onChange={(ids) => void d.assign([x], ids.filter((k) => !cur.includes(k)), cur.filter((k) => !ids.includes(k)), t("เปลี่ยนหมวดของรูปแล้ว", "Categories updated"))} /></div>
              {x.info.note && <p className="whitespace-pre-line">{x.info.note}</p>}
              {isHttpUrl(x.info.link) && <a href={x.info.link} target="_blank" rel="noopener noreferrer" className={`${btn} w-full justify-center`}><Icon name="external-link" />{t("เปิดต้นทาง", "Open source")}</a>}
              <Link href={`/tasks/trends/${x.trendId}`} className={`${btn} w-full justify-center`}>{t(`เปิดช่วง ${x.trendTitle}`, `Open ${x.trendTitle}`)}</Link>
              <p className="text-xs text-slate-400">{t("แก้โน้ต ลิงก์ หรือลบรูปได้ที่หน้าช่วง", "Edit the note, link or delete the image on the period page")}</p>
            </div>
          );
        }} />

      {move && <MoveModal images={move} fromId={none ? null : id} fromName={name} onClose={() => setMove(null)} onSave={async (add, remove, msg) => { if (await d.assign(move, add, remove, msg)) { setMove(null); sm.exit(); } }} />}
      {edit && theme && <ThemeEditModal theme={theme} imageKey={shown[0]?.key} onClose={() => setEdit(false)} onMessage={(type, m) => toast.show(m, type)} />}
      <CampaignBoardPicker open={send} onClose={() => setSend(false)} trendIds={[`${THEME_CARD_PREFIX}${id}`]} />
    </StandaloneShell>
  );
}

/** ย้าย / เพิ่มหมวดให้หลายรูปพร้อมกัน */
function MoveModal({ images, fromId, fromName, onClose, onSave }: {
  images: TrendImage[]; fromId: string | null; fromName: string; onClose: () => void; onSave: (add: string[], remove: string[], msg: string) => Promise<void>;
}) {
  const t = useT();
  const [ids, setIds] = useState<string[]>([]);
  const [mode, setMode] = useState<"move" | "add">(fromId ? "move" : "add");
  const [busy, setBusy] = useState(false);
  const n = images.length;
  const save = async () => {
    setBusy(true);
    await onSave(ids, mode === "move" && fromId ? [fromId] : [], mode === "move" ? t(`ย้าย ${n} รูปแล้ว`, `Moved ${n} image(s)`) : t(`เพิ่มหมวดให้ ${n} รูปแล้ว`, `Categorised ${n} image(s)`));
    setBusy(false);
  };
  return (
    <ERPModal open onClose={() => !busy && onClose()} size="md" defaultExpanded={false} title={fromId ? t(`ย้าย / เพิ่มหมวด ${n} รูป`, `Move / categorise ${n} image(s)`) : t(`จัด ${n} รูปเข้าหมวด`, `Categorise ${n} image(s)`)}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={busy || !ids.length} onClick={() => void save()} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">{busy ? t("กำลังบันทึก...", "Saving...") : mode === "move" ? t("ย้าย", "Move") : t("เพิ่มหมวด", "Add")}</button>
      </div>}>
      <div className="space-y-4">
        {fromId && <Choice use="one" value={mode} onChange={setMode} options={[
          { key: "move", label: `ย้ายออกจาก "${fromName}"`, label_en: `Move out of "${fromName}"` },
          { key: "add", label: "อยู่หมวดเดิมด้วย", label_en: "Keep in both" },
        ]} />}
        <div><p className="mb-1 text-xs text-slate-500">{t("หมวดปลายทาง (เลือกได้หลายหมวด)", "Target categories (pick several)")}</p>
          <OptionPicker kind="trend_theme" multi noManage value={ids} onChange={setIds} filter={(x) => x.id !== fromId} placeholder={t("เลือกหมวด", "Choose categories")} /></div>
      </div>
    </ERPModal>
  );
}

/** เพิ่มรูปเข้าหมวดนี้ — รูปถูกเก็บในช่วงที่เลือก (ค่าเริ่ม = ช่วงที่กรองอยู่ หรือช่วงล่าสุดที่ยังใช้ได้) */
function AddImages({ themeId, themeName, trends: allTrends, prefer, reload }: {
  themeId: string; themeName: string; trends: ReturnType<typeof useTrendThemes>["trends"]; prefer: string; reload: () => Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [chosen, setChosen] = useState<string | null>(null);
  // เสนอเฉพาะช่วงที่ยังใช้ได้ (+ ช่วงที่กำลังกรองอยู่) · ไม่มีเลย = ทุกช่วง
  const usable = allTrends.filter((x) => x.is_valid || x.id === prefer);
  const trends = usable.length ? usable : allTrends;
  const target = trends.find((x) => x.id === chosen) ?? trends.find((x) => x.id === prefer) ?? trends.find((x) => x.is_valid) ?? trends[0];
  // อัปหลายรูปติดกัน → โหลดหน้าใหม่ครั้งเดียวหลังรูปสุดท้าย
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!target) return <p className="mt-3 text-sm text-slate-500">{t("ต้องมีช่วงก่อนถึงเพิ่มรูปได้", "Create a period before adding images")} · <Link href="/tasks/trends?view=periods" className="text-violet-600 hover:underline">{t("ไปหน้าช่วง", "Go to periods")}</Link></p>;
  return (
    <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
      <Choice use="one" label={t("เพิ่มรูปเข้าช่วง", "Add images to period")} value={target.id} onChange={setChosen} options={trends.map((x) => ({ key: x.id, label: x.title }))} />
      <ImageAttach key={target.id} hideList images={target.ref_images.map((k) => ({ id: k, r2_key: k }))} libraryKey="creative-trend" contextLabel={`${themeName} · ${target.title}`}
        usage={{ module: "creative_trend", recordId: target.id, recordLabel: target.title, field: "ref_images" }}
        pushToast={(type, m) => toast.show(m, type)} onDelete={async () => {}}
        onAttach={async (r) => {
          const cur = await getTrend(target.id);   // อ่านค่าล่าสุดก่อนต่อท้าย กันทับรูปที่คนอื่นเพิ่งเพิ่ม
          const has = cur.ref_images.includes(r.r2_key);
          if (!has && cur.ref_images.length >= TREND_MAX_REFS) throw new Error(t(`ช่วง "${cur.title}" ครบ ${TREND_MAX_REFS} รูปแล้ว เลือกช่วงอื่น`, `"${cur.title}" already has ${TREND_MAX_REFS} images. Pick another period`));
          await updateTrend(target.id, {
            ...(has ? {} : { ref_images: [...cur.ref_images, r.r2_key] }),
            ref_meta: withThemes(cur.ref_meta, r.r2_key, nextThemes(cur.ref_meta[r.r2_key]?.themes ?? [], [themeId])),
          });
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => void reload(), 400);
        }} />
    </div>
  );
}
