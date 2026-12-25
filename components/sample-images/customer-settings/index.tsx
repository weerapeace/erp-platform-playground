"use client";
/**
 * CustomerGallerySettings — "ตั้งค่าหน้าลูกค้า" (เห็นเฉพาะทีมงาน) หน้า /tasks/samples/customer · เจ้าของเลือกแบบ A + ข้อเสนอ 1-4 (2026-12-24)
 *   เมนูซ้าย 5 ส่วน + เนื้อหา + ตัวอย่างสดด้านขวา (มือถือ: แท็บเลื่อน คอลัมน์เดียว ตัวอย่างอยู่ล่าง)
 *   ตั้งครั้งเดียวใช้ทุกลิงก์ของแบรนด์ · แก้ในร่าง กด "บันทึก" (Ctrl+S) ครั้งเดียวทั้งหน้า ย้อนกลับได้
 * ของกลาง: SettingsNavLayout · SaveButton · SortableList · ToggleSwitch · ERPModal · Choice · toast.undo + หน้าต่างเดิม ตั้งชื่อรุ่น/จับคู่ SKU/ใบงาน/ลิงก์
 * API /api/sample-gallery/settings · กติกา lib/sample-gallery-settings.ts · คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { CopyButton } from "@/components/copy-button";
import { isGoodGoods } from "@/components/customer-gallery/good-goods-logo";
import { GalleryColumnsControl, type GalleryCols } from "@/components/gallery-columns";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { SaveButton } from "@/components/save-button";
import { SettingsNavLayout } from "@/components/settings-nav";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ToneChip } from "@/components/tone-chip";
import { GALLERY_MESSAGE_MAX, GALLERY_TITLE_MAX, type CustomerGallery, type GalleryDetail, type GalleryLinkInfo } from "@/lib/sample-gallery";
import { addToCategory, cleanSettings, settingsProblem, suggestCategories, type GalleryCategory, type GallerySettings } from "@/lib/sample-gallery-settings";
import type { SampleAlbum } from "@/lib/sample-images";
import type { CustomerLinkTarget } from "../customer-link-dialog";
import { ElephantColors } from "../elephant-colors";
import type { SkuMatchTarget } from "../sku-match-dialog";
import { CategoriesSection } from "./categories";
import { OpeningSeconds, OpeningSettings } from "./opening";
import { PickSetsDialog } from "./pick-sets-dialog";
import { SettingsPreview } from "./preview";
import { SuggestDialog, type ConfirmedCat } from "./suggest-dialog";
import { btn, field, linksApi, loadBoard, storeSettings, type SettingsBoard } from "./shared";

const CustomerGalleryView = dynamic(() => import("@/components/customer-gallery").then((m) => m.CustomerGalleryView), { ssr: false });
const CustomerLinkDialog = dynamic(() => import("../customer-link-dialog").then((m) => m.CustomerLinkDialog), { ssr: false });
const SampleAlbumNamesDialog = dynamic(() => import("../album-names-dialog").then((m) => m.SampleAlbumNamesDialog), { ssr: false });
const SampleSkuMatchDialog = dynamic(() => import("../sku-match-dialog").then((m) => m.SampleSkuMatchDialog), { ssr: false });
const SampleSheetMatchDialog = dynamic(() => import("../sheet-match-dialog").then((m) => m.SampleSheetMatchDialog), { ssr: false });
type Section = "cats" | "text" | "sets" | "look" | "links";
const COLS: readonly GalleryCols[] = [2, 3, 4, 5, 6];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function CustomerGallerySettings({ brandId, brandName, albums, nameOf, canEdit, onDirty }: {
  brandId: string; brandName: string; albums: readonly SampleAlbum[]; nameOf: (a: SampleAlbum) => string; canEdit: boolean;
  /** แม่ใช้กันเปลี่ยนแบรนด์ตอนยังไม่บันทึก */
  onDirty?: (dirty: boolean) => void;
}) {
  const t = useT(), toast = useToast(), gg = isGoodGoods(brandName);
  const [board, setBoard] = useState<SettingsBoard | null>(null);
  const [draft, setDraft] = useState<GallerySettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<Section>("cats");
  const [pick, setPick] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [links, setLinks] = useState<GalleryLinkInfo[] | null>(null), [linkError, setLinkError] = useState<string | null>(null);
  const [linkFor, setLinkFor] = useState<CustomerLinkTarget | null>(null);
  const [tool, setTool] = useState<{ kind: "names" | "sku" | "sheet"; target: SkuMatchTarget } | null>(null);
  const [preview, setPreview] = useState<CustomerGallery | null>(null), [opening, setOpening] = useState(false);

  const load = useCallback(async (keepDraft = false) => {
    setError(null);
    try { const b = await loadBoard(brandId); setBoard((old) => (keepDraft && old ? { ...b, settings: old.settings, version: old.version } : b)); if (!keepDraft) setDraft(b.settings); }
    catch (e) { if (keepDraft) toast.error((e as Error).message); else setError((e as Error).message); }
  }, [brandId, toast]);
  const loadLinks = useCallback(async () => { setLinkError(null); try { setLinks(await linksApi<GalleryLinkInfo[]>("GET", `?brand=${brandId}`)); } catch (e) { setLinks([]); setLinkError((e as Error).message); } }, [brandId]);
  useEffect(() => { void load(); void loadLinks(); }, [load, loadLinks]);

  const cards = useMemo(() => (board?.cards ?? []).map((c, i) => ({ ...c, no: i + 1 })), [board]);
  const dirty = !!board && !!draft && !same(draft, board.settings);
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const suggestions = useMemo(() => (draft ? suggestCategories(cards.map((c) => ({ ref: c.ref, album_id: c.album_id, names: [c.name, c.name_en, c.customer_name], guess: c.guess })), draft.categories) : []), [cards, draft]);

  if (error) return <ErrorState title={t("โหลดหน้าตั้งค่าไม่สำเร็จ", "Could not load settings")} hint={error} onRetry={() => void load()} />;
  if (!board || !draft) return <LoadingState className="py-16" />;

  const set = (d: Partial<GallerySettings>) => setDraft((x) => x && { ...x, ...d });
  const setCats = (fn: (c: GalleryCategory[]) => GalleryCategory[]) => setDraft((x) => x && { ...x, categories: fn(x.categories) });
  const store = async (settings: GallerySettings, version: number) => { const r = await storeSettings(brandId, version, settings); setBoard((b) => b && { ...b, ...r }); setDraft(r.settings); return r; };
  const save = async () => {
    const bad = settingsProblem(draft);
    if (bad) { setAt("cats"); toast.error(bad === "name" ? t("มีหมวดที่ยังไม่ได้ตั้งชื่อ", "A category has no name") : bad === "same" ? t("มีหมวดชื่อซ้ำกัน", "Two categories share a name") : t("หมวดเยอะเกินไป ลบบางหมวดก่อน", "Too many categories. Delete some first.")); return; }
    const before = board.settings;
    try {
      const now = await store(draft, board.version);
      toast.undo(t("บันทึกแล้ว ใช้กับทุกลิงก์ของแบรนด์นี้", "Saved for every link of this brand"), async () => {
        try { await store(before, now.version); toast.success(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); }
      }, { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { toast.error((e as Error).message); }
  };
  const body = { preview: true, title: null, message: null, album_ids: board.album_ids, settings: cleanSettings(draft) };
  const openPreview = async () => { setOpening(true); try { setPreview(await linksApi<CustomerGallery>("POST", "", body)); } catch (e) { toast.error((e as Error).message); } finally { setOpening(false); } };
  const confirm = (cats: ConfirmedCat[]) => {
    const before = draft.categories;
    setCats((all) => cats.reduce((list, c) => addToCategory(list, { key: c.key ?? `own:${crypto.randomUUID()}`, name: c.name, name_en: c.name_en }, c.refs), all));
    setSuggesting(false);
    toast.undo(t("ใส่หมวดให้แล้ว กดบันทึกเพื่อใช้จริง", "Categories added. Press Save to apply."), () => set({ categories: before }), { label: t("ย้อนกลับ", "Undo") });
  };

  const target: SkuMatchTarget = { brandId, albumIds: [] };
  const box = "rounded-xl border border-slate-200 bg-white p-4";
  const line = (label: string, note: string, action: React.ReactNode) => <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 py-3 first:pt-0 last:border-0 last:pb-0"><div className="min-w-[180px] flex-1"><div className="text-sm font-medium text-slate-800">{label}</div><div className="text-[12.5px] text-slate-500">{note}</div></div>{action}</div>;
  const both = (th: "title" | "message", label: string, holder: string, max: number) => (
    <div><div className="mb-1 text-[13px] text-slate-600">{label}</div><div className="grid gap-2 sm:grid-cols-2">
      {([[th, t("ภาษาไทย", "Thai")], [`${th}_en`, t("ภาษาอังกฤษ", "English")]] as const).map(([k, lang]) => { const p = { value: draft[k] ?? "", maxLength: max, disabled: !canEdit, "aria-label": `${label} · ${lang}`, placeholder: `${lang} · ${holder}`, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value || null }) };
        return th === "title" ? <input key={k} className={field} {...p} /> : <textarea key={k} rows={3} className={`${field} !h-auto py-2`} {...p} />; })}
    </div></div>
  );
  const named = cards.filter((c) => c.name || c.customer_name).length, matched = cards.filter((c) => c.ref.startsWith("sku:")).length, sheeted = cards.filter((c) => c.stage).length;
  const catOpen = pick ? draft.categories.find((c) => c.key === pick) : undefined;

  const content = {
    cats: () => <CategoriesSection categories={draft.categories} cards={cards} canEdit={canEdit} onChange={setCats} onPick={setPick} onSuggest={() => setSuggesting(true)} suggestCount={suggestions.reduce((n, s) => n + s.items.length, 0)} />,
    text: () => <div className={`${box} space-y-4`}>{both("title", t("ชื่อที่ลูกค้าเห็น", "Title the customer sees"), t("ไม่ใส่ = มีแค่โลโก้", "blank = logo only"), GALLERY_TITLE_MAX)}{both("message", t("ข้อความทักทาย", "Greeting"), t("ไม่ใส่ก็ได้", "optional"), GALLERY_MESSAGE_MAX)}
      <p className="text-[12.5px] text-slate-500">{t("ลิงก์ไหนต้องใช้ข้อความต่างไป ใส่ข้อความของลิงก์นั้นตอนสร้างหรือแก้ลิงก์", "For a link that needs different text, set it on that link.")}</p></div>,
    sets: () => <div className={box}>
      {line(t("ชื่อรุ่นที่ลูกค้าเห็น", "Names the customer sees"), t(`มีชื่อแล้ว ${named} จาก ${cards.length} ชุด`, `${named} of ${cards.length} sets named`), <button type="button" className={btn} onClick={() => setTool({ kind: "names", target })}><Icon value="i:pencil" />{t("ตั้งชื่อรุ่น", "Name sets")}</button>)}
      {line(t("จับคู่รูปกับ SKU", "Match photos to SKUs"), t(`ยืนยันแล้ว ${matched} สินค้า`, `${matched} products confirmed`), <button type="button" className={btn} onClick={() => setTool({ kind: "sku", target })}><Icon value="i:link" />{t("จับคู่ SKU", "Match SKUs")}</button>)}
      {line(t("จับคู่ใบงาน + คุยกับลูกค้า", "Design sheets + customer talk"), t(`มีสถานะงาน ${sheeted} ชุด`, `${sheeted} sets have a status`), <button type="button" className={btn} onClick={() => setTool({ kind: "sheet", target })}><Icon value="i:link" />{t("จับคู่ใบงาน", "Match sheets")}</button>)}
      {line(t("อัลบั้มในลิงก์", "Albums in each link"), t("เลือกอัลบั้มของแต่ละลิงก์", "Choose the albums each link shows"), <button type="button" className={btn} onClick={() => setAt("links")}>{t("ไปที่ลิงก์", "Go to links")}</button>)}
    </div>,
    look: () => <div className={`${box} space-y-5`}>
      {gg && (canEdit ? <ElephantColors value={draft.elephants} onChange={(elephants) => set({ elephants })} /> : null)}
      <div className="flex flex-wrap items-center gap-3"><span className="min-w-[180px] flex-1 text-[13px] text-slate-600">{t("จำนวนชุดต่อแถวบนคอม (ลูกค้าปรับเองได้)", "Sets per row on a computer (customers can change it)")}</span><fieldset disabled={!canEdit}><GalleryColumnsControl cols={draft.cols} options={COLS} wheelHint={false} onChange={(cols) => set({ cols })} /></fieldset></div>
      {gg && <OpeningSettings motion={draft.motion} pan={draft.pan} speech={draft.speech} night={draft.night} nightAfter={draft.night_after} canEdit={canEdit} onChange={set} />}
      <div className="flex items-center gap-3"><span className="min-w-0 flex-1 text-[13px] text-slate-600">{t("เล่นฉากเปิดครั้งแรกของวันที่ลูกค้าเข้า", "Play the opening on the first visit each day")}</span><ToggleSwitch on={draft.intro} disabled={!canEdit} onChange={(intro) => set({ intro })} title={t("เล่นฉากเปิด", "Play the opening")} /></div>
      {draft.intro && <OpeningSeconds value={draft.intro_seconds} disabled={!canEdit} onChange={(intro_seconds) => set({ intro_seconds })} />}
    </div>,
    links: () => <div className="space-y-3">
      {canEdit && !linkError && <button type="button" className={btn} disabled={!board.album_ids.length} onClick={() => setLinkFor({ brandId, albumIds: board.album_ids })}><Icon value="i:plus" />{t("สร้างลิงก์ใหม่ (ทุกอัลบั้ม)", "New link (all albums)")}</button>}
      {linkError ? <ErrorState title={t("โหลดลิงก์ไม่สำเร็จ", "Could not load links")} hint={linkError} onRetry={() => void loadLinks()} /> : !links ? <LoadingState className="py-6" /> : !links.length ? <p className={`${box} text-center text-[13px] text-slate-500`}>{t("ยังไม่มีลิงก์ของแบรนด์นี้", "No links for this brand yet")}</p> : links.map((l) => (
        <div key={l.id} className={`${box} flex flex-wrap items-center gap-2`}>
          <div className="min-w-[180px] flex-1"><div className="truncate text-sm font-medium text-slate-800">{l.title ?? t("ใช้ข้อความกลาง", "Uses brand text")}</div>
            <div className="text-[12.5px] text-slate-500">{t(`${l.album_ids.length} อัลบั้ม · เปิดดู ${l.view_count} ครั้ง · หัวใจจาก ${l.replies.length} เครื่อง`, `${l.album_ids.length} albums · opened ${l.view_count} times · hearts from ${l.replies.length} devices`)}</div></div>
          <ToneChip tone={l.revoked ? "neutral" : "success"}>{l.revoked ? t("ยกเลิกแล้ว", "Cancelled") : t("ใช้ได้", "Active")}</ToneChip>
          {!l.revoked && <CopyButton value={l.short_url ?? l.url} label={t("คัดลอกลิงก์", "Copy link")} className="!h-9 max-sm:!h-11" />}
          <button type="button" className={btn} onClick={() => setLinkFor({ brandId, albumIds: [], linkId: l.id })}>{t("QR · หัวใจ · แก้ไข", "QR · hearts · edit")}</button>
        </div>
      ))}
    </div>,
  }[at];
  const old = board.settings, dot = { cats: !same(draft.categories, old.categories), text: (["title", "title_en", "message", "message_en"] as const).some((k) => draft[k] !== old[k]), look: !same([draft.elephants, draft.cols, draft.intro, draft.intro_seconds, draft.pan, draft.motion, draft.speech, draft.night, draft.night_after], [old.elephants, old.cols, old.intro, old.intro_seconds, old.pan, old.motion, old.speech, old.night, old.night_after]) };

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-4 p-3 sm:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold text-slate-800">{t(`ตั้งค่าหน้าลูกค้า · ${brandName}`, `Customer page settings · ${brandName}`)}<ToneChip tone="neutral">{t("เห็นเฉพาะทีมงาน", "Team only")}</ToneChip></h1>
        <button type="button" className={btn} disabled={opening || !board.album_ids.length} onClick={() => void openPreview()}><Icon value="i:eye" />{opening ? t("กำลังเปิด…", "Opening…") : t("ดูแบบลูกค้า", "Customer view")}</button>
        {canEdit && dirty && <button type="button" className={btn} onClick={() => { const mine = draft; setDraft(old); toast.undo(t("ทิ้งที่แก้ไว้แล้ว", "Changes discarded"), () => setDraft(mine), { label: t("ย้อนกลับ", "Undo") }); }}>{t("ทิ้งที่แก้", "Discard")}</button>}
        {canEdit && <SaveButton onSave={save} disabled={!dirty || !board.ready} label={t("บันทึก", "Save")} />}
      </header>
      {!board.ready && <p className="rounded-lg bg-amber-50 p-3 text-[13px] text-amber-800">{t("ลองปรับดูได้ แต่ยังบันทึกไม่ได้ เพราะยังไม่ได้เพิ่มที่เก็บข้อมูล", "You can try things out, but nothing can be saved until storage is added.")}</p>}
      <SettingsNavLayout<Section> active={at} onSelect={setAt} compact search={false} mobileTabs showHeader={false} groups={[{ label: "", items: [
        { key: "cats", icon: <Icon value="i:tags" />, label: t("หมวดหมู่", "Categories"), desc: t("ปุ่มที่ลูกค้าใช้เลือกดู", "Buttons customers filter with"), dot: dot.cats },
        { key: "text", icon: <Icon value="i:pencil" />, label: t("ข้อความ", "Text"), desc: t("ชื่อและคำทักทาย", "Title and greeting"), dot: dot.text },
        { key: "sets", icon: <Icon value="i:photo" />, label: t("ชุดและรุ่น", "Sets and models"), desc: t("ชื่อรุ่น SKU ใบงาน", "Names, SKUs, sheets") },
        { key: "look", icon: <Icon value="i:palette" />, label: gg ? t("ช้างและหน้าตา", "Elephants and look") : t("หน้าตา", "Look"), desc: t("จำนวนต่อแถว ฉากเปิด", "Columns, opening"), dot: dot.look },
        { key: "links", icon: <Icon value="i:link" />, label: t("ลิงก์และหัวใจ", "Links and hearts"), desc: t("คัดลอก QR ยกเลิก", "Copy, QR, cancel") },
      ] }]}>
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">{content()}</div>
          <div className="min-w-0 xl:sticky xl:top-4"><SettingsPreview settings={draft} cards={cards} brandName={brandName} goodGoods={gg} /></div>
        </div>
      </SettingsNavLayout>

      {catOpen && <PickSetsDialog key={catOpen.key} category={catOpen} categories={draft.categories} cards={cards} canEdit={canEdit} onClose={() => setPick(null)} onDone={(refs) => { setCats((all) => all.map((c) => (c.key === catOpen.key ? { ...c, refs } : c))); setPick(null); }} />}
      {suggesting && <SuggestDialog suggestions={suggestions} cards={cards} onClose={() => setSuggesting(false)} onConfirm={confirm} />}
      {tool?.kind === "names" && <SampleAlbumNamesDialog target={tool.target} brandName={brandName} canEdit={canEdit} onClose={() => { setTool(null); void load(true); }} />}
      {tool?.kind === "sku" && <SampleSkuMatchDialog target={tool.target} brandName={brandName} canEdit={canEdit} onClose={() => { setTool(null); void load(true); }} />}
      {tool?.kind === "sheet" && <SampleSheetMatchDialog target={tool.target} brandName={brandName} canEdit={canEdit} onClose={() => { setTool(null); void load(true); }} />}
      {linkFor && <CustomerLinkDialog target={linkFor} onClose={() => { setLinkFor(null); void loadLinks(); }} albums={albums} brandName={() => brandName} nameOf={nameOf} canEdit={canEdit} />}
      {preview && createPortal(
        <div className="fixed inset-0 z-[80] overflow-auto bg-white">
          <CustomerGalleryView data={preview} actions={{ open: (card) => linksApi<GalleryDetail>("POST", "", { ...body, card }) }} storageKey={null} />
          <button type="button" onClick={() => setPreview(null)} className="fixed bottom-20 right-4 z-10 inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-slate-800 shadow-lg ring-1 ring-slate-300"><Icon value="i:x" />{t("ปิดตัวอย่าง", "Close preview")}</button>
        </div>, document.body)}
    </div>
  );
}
