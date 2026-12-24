"use client";
/**
 * CustomerGalleryView — หน้าตาลิงก์อัลบั้มตัวอย่างที่ลูกค้าเห็น (จิตรกรรมไทย แบบ A คราฟต์เบจ · เจ้าของเลือก 2026-12-24)
 * ใช้ที่: /portal/gallery/[token] (ลูกค้า) และปุ่ม "ดูแบบลูกค้า" ของพนักงาน (preview — ส่งคำตอบไม่ได้)
 *   1 ฉากเปิดเล่นเต็มเฉพาะครั้งแรก · ชมภาพทั้งผืน · เสียงระนาดกดเปิดเอง
 *     Good Goods: กล่องกรมท่าเส้นทอง (.cg-invite) + ปุ่มมุมจอไอคอนล้วน จางเมื่อไม่ได้ใช้ (.cg-corner) — เจ้าของเลือกแบบ B 2026-12-24
 *   2 อัลบั้ม (พื้นขาว แบบ A แม่น้ำ): 1 อัลบั้ม = 1 การ์ด · รูปของ SKU ที่ทีมยืนยัน = การ์ดสินค้า · ชื่อที่ลูกค้าตั้งเองมาก่อนชื่อรุ่น ไม่มี = "ชุดที่ N" (N = ลำดับการ์ด)
 *     แถบคลื่น + เรือท้ายจอ (wave-bar) · ภาพวาดจาง ๆ หัวหน้า (paint.webp) · ค้นหา + กรองสถานะ/เดือน · ทยอยโหลดทีละ 12 การ์ด การ์ดละรูปเดียว
 *     กดการ์ด = หน้าชุด (set-dialog: รูปทั้งหมด · ตั้งชื่อ/รหัส · คุยงาน · อนุมัติ) · หัวใจ (ทั้งการ์ด/รายรูป) + ส่งให้ทีมงาน ร่างจำในเครื่องลูกค้า
 * โลโก้: Good Goods = ช้างกับตัวหนังสือจากโลโก้ · แบรนด์อื่น = BrandMark ของเขาเอง
 * ของกลาง: ERPModal · ScrollTabRow · BrandMark · ImageLightbox · ToneChip · SaveButton · LangToggle · Icon — คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrandMark, brandInitials } from "@/components/brand-mark";
import { Icon } from "@/components/icon";
import { LangToggle, useLang, useT } from "@/components/i18n";
import { ImageLightbox } from "@/components/image-lightbox";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { r2ImageUrl } from "@/lib/r2-image";
import { isWideCard, matchCard, type CardInfo, type CardStage } from "@/lib/sample-cards";
import { GALLERY_NAME_MAX, GALLERY_NOTE_MAX, type CustomerGallery, type GalleryPhoto, type GalleryReplyInput } from "@/lib/sample-gallery";
import { Elephant, ElephantWalk, burstFlowers } from "./decor";
import { GG_WORDMARK, isGoodGoods } from "./good-goods-logo";
import { createPhotoScene } from "./photo-scene";
import { photoUrl } from "./photo-url";
import { WaveBar } from "./wave-bar";
import { GalleryColumnsControl, useCtrlWheel, type GalleryCols } from "@/components/gallery-columns";
import { stepGalleryCols } from "@/lib/gallery-cols";
import { createScene, type Scene, type SceneOptions, type ScenePhase } from "./scene";
import { SetCard } from "./set-card";
import { SetDialog, type GalleryActions } from "./set-dialog";
import "./gallery.css";

const FONTS = <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" />;

/** จำนวนต่อแถวที่ให้เลือก */
const COLS_PC: readonly GalleryCols[] = [2, 3, 4, 5, 6], COLS_PHONE: readonly GalleryCols[] = [2, 3];
const PAGE = 12;   // การ์ดต่อรอบ (ลิงก์ทั้งแบรนด์มีหลายร้อยชุด)
const monthOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }).slice(0, 7);

/** liked: รูป → การ์ดที่รูปอยู่ (รายการที่โหลดมามีแค่ 2 รูปแรกของแต่ละชุด) · mine = ข้อความที่เครื่องนี้ส่ง */
type Draft = { liked: Record<string, string>; name: string; note: string; seen: boolean; mine: string[]; cols?: { pc?: GalleryCols; phone?: GalleryCols } };
const EMPTY: Draft = { liked: {}, name: "", note: "", seen: false, mine: [] };
const readDraft = (key: string | null): Draft => {
  if (!key) return EMPTY;
  try { const d = { ...EMPTY, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Draft>) }; return Array.isArray(d.liked) ? { ...d, liked: {} } : d; } catch { return EMPTY; }
};
type Filter = "all" | "liked" | CardStage["group"] | (string & {});   // หรือเดือน "2026-12"

export function CustomerGalleryView({ data, storageKey, onSubmit, actions }: {
  data: CustomerGallery;
  /** จำร่าง + เคยดูฉากเปิดแล้ว ในเครื่องลูกค้า · null = ไม่จำ (พนักงานดูตัวอย่าง) */
  storageKey: string | null;
  /** ไม่ส่ง = โหมดดูตัวอย่าง */
  onSubmit?: (reply: GalleryReplyInput) => Promise<void>;
  /** เปิดชุด (รูปครบ+คุยงาน) และแก้ในชุด */
  actions: GalleryActions;
}) {
  const t = useT();
  const { lang } = useLang();
  const [first] = useState(() => readDraft(storageKey));
  const [draft, setDraft] = useState<Draft>(first);
  const [stage, setStage] = useState<"hero" | "gallery">("hero");
  const [phase, setPhase] = useState<ScenePhase>("intro");
  const [explore, setExplore] = useState(false);
  const [sound, setSound] = useState(false);
  const [idle, setIdle] = useState(false);   // ไม่ได้ขยับเมาส์/แตะจอสักพัก → ปุ่มมุมจอจางลง
  const [openRef, setOpenRef] = useState<string | null>(null);   // ชุดที่เปิดอยู่
  const [zoom, setZoom] = useState<{ photos: GalleryPhoto[]; at: number } | null>(null);
  const [tab, setTab] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [edits, setEdits] = useState<Record<string, { info?: CardInfo; stage?: CardStage | null }>>({});   // ที่เปลี่ยนหลังโหลดหน้า
  const gridRef = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState(false);
  useEffect(() => { const m = window.matchMedia("(max-width:699px)"), on = () => setPhone(m.matches); on(); m.addEventListener("change", on); return () => m.removeEventListener("change", on); }, []);
  const [limit, setLimit] = useState(PAGE);
  const moreRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(false);
  const [send, setSend] = useState<{ state: "idle" | "sending" | "sent" } | { state: "error"; message: string }>({ state: "idle" });
  const heroRef = useRef<HTMLDivElement>(null), stripRef = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);

  const brand = data.brand, gg = isGoodGoods(brand?.name);
  const cards = useMemo(() => data.items.map((g, i) => {
    const e = edits[g.ref], own = e?.info;
    return { ...g, no: i + 1, ...(own ? { customer_name: own.name, customer_code: own.code } : {}), ...(e?.stage !== undefined ? { stage: e.stage } : {}) };
  }), [data, edits]);
  const total = useMemo(() => cards.reduce((n, c) => n + c.total, 0), [cards]);
  type Card = (typeof cards)[number];
  const nameOf = (c: Card) => c.customer_name || (c.name ? t(c.name, c.name_en || c.name) : t(`ชุดที่ ${c.no}`, `Set ${c.no}`));
  const monthLabel = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { month: "short", year: "numeric" });
  const months = useMemo(() => [...new Set(cards.map((c) => monthOf(c.date)))].sort().reverse(), [cards]);
  const opened = openRef ? cards.find((c) => c.ref === openRef) ?? null : null;
  const liked = useMemo(() => new Set(Object.keys(draft.liked)), [draft.liked]);
  const likedByCard = useMemo(() => { const m = new Map<string, number>(); for (const r of Object.values(draft.liked)) m.set(r, (m.get(r) ?? 0) + 1); return m; }, [draft.liked]);
  const dueLabel = useCallback((d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" }), [lang]);
  const patch = useCallback((d: Partial<Draft> | ((x: Draft) => Partial<Draft>)) => { setSend((s) => (s.state === "sending" ? s : { state: "idle" })); setDraft((x) => ({ ...x, ...(typeof d === "function" ? d(x) : d) })); }, []);
  useEffect(() => { if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(draft)); } catch { /* โหมดส่วนตัว */ } }, [draft, storageKey]);

  // ฉากเปิดเต็มจอ · หน้าอัลบั้มของแบรนด์อื่น = ฉากวาดจาง ๆ ที่หัว (Good Goods ใช้ภาพนิ่ง paint.webp)
  useEffect(() => {
    const host = stage === "hero" ? heroRef.current : stripRef.current;
    if (!host) return;
    const stop = new AbortController();
    let own: Scene | null = null;
    const sceneOpts: SceneOptions = {
      mode: stage === "hero" ? "hero" : "strip", elephant: gg, initials: brandInitials(brand?.name ?? "ISG"), logoUrl: brand?.logo_url ? r2ImageUrl(brand.logo_url, 600) : null,
      intro: !first.seen, still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      onPhase: (p) => { if (stage !== "hero") return; setPhase(p); if (p === "ready") setDraft((x) => (x.seen ? x : { ...x, seen: true })); },
    };
    const start = (s: Scene) => { own = scene.current = s; };
    // Good Goods = รูปจริงของเขา · แบรนด์อื่น (หรือเครื่องที่เปิดรูปไม่ได้) = ฉากวาด
    if (gg) void createPhotoScene(host, sceneOpts, stop.signal).catch(() => null).then((s) => { if (stop.signal.aborted) s?.destroy(); else start(s ?? createScene(host, sceneOpts)); });
    else start(createScene(host, sceneOpts));
    return () => { stop.abort(); own?.destroy(); scene.current = null; };
  }, [stage, gg, brand, first.seen]);
  useEffect(() => { scene.current?.setExplore(explore); }, [explore]);
  useEffect(() => {
    if (!gg || stage !== "hero" || phase !== "ready") return;
    let timer = 0;
    const wake = () => { setIdle(false); window.clearTimeout(timer); timer = window.setTimeout(() => setIdle(true), 3500); };
    const evs = ["pointermove", "pointerdown", "keydown"] as const;
    wake();
    evs.forEach((n) => window.addEventListener(n, wake, { passive: true }));
    return () => { window.clearTimeout(timer); evs.forEach((n) => window.removeEventListener(n, wake)); };
  }, [gg, stage, phase]);
  useEffect(() => {
    if (!sound) return;
    let stop: (() => void) | null = null, off = false;
    void import("./sound").then((m) => { if (!off) stop = m.startAmbience(); });
    return () => { off = true; stop?.(); };
  }, [sound]);

  // หัวใจเก็บเป็นรายรูป · ปุ่มบนการ์ด = รูปปก (เอาหัวใจออก = ออกทั้งการ์ด)
  const likedIn = (c: Card) => likedByCard.get(c.ref) ?? 0;
  const toggleCard = useCallback((ref: string, el: Element) => {
    const off = likedByCard.has(ref), cover = data.items.find((c) => c.ref === ref)?.photos[0].id;
    patch((d) => ({ liked: off ? Object.fromEntries(Object.entries(d.liked).filter(([, r]) => r !== ref)) : cover ? { ...d.liked, [cover]: ref } : d.liked }));
    if (!off) burstFlowers(el);
  }, [likedByCard, data, patch]);
  const togglePhoto = (id: string, el: Element) => {
    const off = liked.has(id), ref = openRef;
    patch((d) => { const next = { ...d.liked }; if (off) delete next[id]; else if (ref) next[id] = ref; return { liked: next }; });
    if (!off) burstFlowers(el);
  };
  const onStage = useCallback((ref: string, stage: CardStage | null) => setEdits((e) => ({ ...e, [ref]: { ...e[ref], stage } })), []);
  const onInfo = useCallback((ref: string, info: CardInfo) => setEdits((e) => ({ ...e, [ref]: { ...e[ref], info } })), []);

  const likedCards = cards.filter((c) => likedIn(c) > 0);
  const inTab = (c: Card) => tab === "all" || (tab === "liked" ? likedIn(c) > 0 : c.stage?.group === tab || monthOf(c.date) === tab);
  const shown = cards.filter((c) => inTab(c) && matchCard(q, [nameOf(c), c.name, c.name_en, c.customer_code]));
  const more = stage === "gallery" && shown.length > limit;
  const pickTab = (k: Filter) => { setTab(k); setLimit(PAGE); };
  // เลื่อนใกล้ท้ายรายการ → โหลดการ์ดชุดถัดไป
  useEffect(() => {
    const el = moreRef.current;
    if (!more || !el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((n) => n + PAGE); }, { rootMargin: "350px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, limit]);

  const items = Object.keys(draft.liked).map((photo_id) => ({ photo_id, liked: true, note: null }));
  // จำนวนต่อแถว: ดรอปดาวน์ หรือ Ctrl + ลูกกลิ้งบนการ์ด (ของกลาง) · จำในเครื่องลูกค้า แยกมือถือ/คอม
  const colChoices = phone ? COLS_PHONE : COLS_PC, picked = draft.cols?.[phone ? "phone" : "pc"], cols = picked && colChoices.includes(picked) ? picked : phone ? 2 : 3;
  const setCols = (n: GalleryCols) => setDraft((d) => ({ ...d, cols: { ...d.cols, [phone ? "phone" : "pc"]: n } }));
  const wheelRef = useCtrlWheel((dir) => setCols(stepGalleryCols(cols, dir, colChoices) as GalleryCols), !openRef && !zoom);   // ผูกทั้งหน้า ชี้ขอบข้างการ์ดก็ไม่ไปซูมหน้าเว็บ

  const canSend = !!items.length || !!draft.note.trim();
  const submit = async () => {
    if (!onSubmit || !canSend) return;
    setSend({ state: "sending" });
    try { await onSubmit({ customer_name: draft.name.trim() || null, note: draft.note.trim() || null, items }); setSend({ state: "sent" }); setForm(false); }
    catch (e) { setSend({ state: "error", message: e instanceof Error ? e.message : t("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't send. Please try again.") }); }
  };

  const logo = gg
    ? <svg viewBox="0 0 948 216" role="img" aria-label="good goods" className="block w-[min(200px,60%)]"><path fill="currentColor" fillRule="evenodd" d={GG_WORDMARK} /></svg>
    : brand ? <div className="flex items-center gap-3">{brand.logo_url ? <img src={r2ImageUrl(brand.logo_url, 400) ?? ""} alt={brand.name} className="max-h-16 max-w-[70%] object-contain" /> : <><BrandMark brand={brand} size={40} title={false} /><span className="text-xl font-semibold">{brand.name}</span></>}</div>
    : <span className="text-xl font-semibold">ISG</span>;
  const summary = t(`${cards.length} ชุด · ${total.toLocaleString()} รูป`, `${cards.length} sets · ${total.toLocaleString()} photos`);
  const controls = (
    <div className="flex items-center gap-2">
      <button type="button" className="cg-chip" aria-pressed={sound} onClick={() => setSound((v) => !v)}><Icon value="i:volume" />{sound ? t("ปิดเสียง", "Sound off") : t("เปิดเสียง", "Sound on")}</button>
      <LangToggle reload={false} className={`!h-11 !border-[#12395b] ${stage === "hero" ? "bg-[#fdf6e6]" : "bg-white"}`} />
    </div>
  );

  const iconBtn = (icon: string, label: string, onClick: () => void, off = false) => <button type="button" className={`cg-ico ${off ? "off" : ""}`} aria-label={label} title={label} onClick={onClick}><Icon value={`i:${icon}`} /></button>;

  if (stage === "hero") {
    const openAlbums = (ev: { detail: number }) => { if (ev.detail > 1) return;   // แตะรัวตอนข้าม ไม่ให้เลยไปเปิดอัลบั้มเอง
      setStage("gallery"); window.scrollTo(0, 0); };
    const bars = phase === "intro", pair = brand ? `ISG × ${brand.name}` : "ISG";
    return (
      <main className="cg">
      {FONTS}
        {/* ระหว่างเล่น กดตรงไหนก็ข้ามได้ (ปุ่ม "ข้าม" ยังอยู่สำหรับคีย์บอร์ด) */}
        <div className={`cg-hero ${phase !== "ready" ? "cursor-pointer" : ""}`} ref={heroRef} onClick={phase !== "ready" ? () => scene.current?.skip() : undefined}>
          <div className="cg-bar" style={{ top: 0, transform: bars ? undefined : "translateY(-101%)" }} aria-hidden={!bars}>{gg ? <span className="cg-slogan">Good Design for Good Deeds</span> : <><span>{t("ห้องตัวอย่างงาน", "Sample room")}</span><span>{pair}</span></>}</div>
          <div className="cg-bar" style={{ bottom: 0, transform: bars ? undefined : "translateY(101%)" }}><span>{gg ? pair : t("เรื่องเล่าจากหมู่บ้านคนทำของดี", "Tales from a village of makers")}</span>{bars && <button type="button">{t("ข้าม", "Skip")}</button>}</div>
          {!gg && phase === "ready" && !explore && <div className="absolute right-3 top-3 sm:right-5 sm:top-5">{controls}</div>}
          <section className={`cg-title ${gg ? "cg-invite low" : "cg-label"} ${phase === "ready" && !explore ? "on" : ""}`}>
            {gg ? <>
              {logo}
              <h1>Good Design for Good Deeds</h1>
              <button type="button" className="cg-enter" onClick={openAlbums}>{t("ดูอัลบั้ม", "View albums")}<Icon value="i:arrow-left" /></button>
            </> : <>
            {logo}
            <h1 className="mt-4">{data.title}</h1>
            <p className="mb-4 mt-2 whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{data.message || t("แตะหัวใจชุดที่ชอบ แล้วส่งกลับให้ทีมงานได้เลย", "Tap a heart on the sets you like, then send them back to us.")}</p>
            <div className="mb-4 text-[15px]">{summary}</div>
            <button type="button" className="cg-cta" onClick={openAlbums}>{t("เปิดดูตัวอย่าง", "View the samples")}</button>
            <div className="mt-2 flex flex-wrap gap-x-5">
              <button type="button" className="cg-link" onClick={() => setExplore(true)}>{t("ชมภาพทั้งผืน", "Explore the mural")}</button>
              <button type="button" className="cg-link" onClick={() => scene.current?.replay()}>{t("เล่นอีกครั้ง", "Play again")}</button>
            </div>
            </>}
          </section>
          {gg && phase === "ready" && !explore && (
            <div className={`cg-corner ${idle ? "idle" : ""}`}>
              <div>
                {iconBtn("maximize", t("ชมภาพทั้งผืน", "Explore the mural"), () => setExplore(true))}
                {iconBtn("refresh", t("เล่นอีกครั้ง", "Play again"), () => scene.current?.replay())}
              </div>
              <div>
                {iconBtn("volume", sound ? t("ปิดเสียง", "Sound off") : t("เปิดเสียง", "Sound on"), () => setSound((v) => !v), !sound)}
                <LangToggle reload={false} className="cg-lang" />
              </div>
            </div>
          )}
          {explore && (
            <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-wrap items-center justify-center gap-2 px-4">
              <span className={gg ? "cg-hint" : "cg-chip"}>{t("ลากเพื่อเลื่อนชมหมู่บ้าน", "Drag to look around the village")}</span>
              <button type="button" className={`pointer-events-auto ${gg ? "cg-hint back" : "cg-chip !bg-[#f0b92c] font-semibold"}`} onClick={() => setExplore(false)}>{t("กลับ", "Back")}</button>
            </div>
          )}
        </div>
      </main>
    );
  }

  const inGroup = (g: string) => cards.filter((c) => c.stage?.group === g).length;
  const groups = ([["waiting", t("รอคุณตอบ", "Waiting for you")], ["making", t("กำลังทำ", "In progress")], ["approved", t("อนุมัติแล้ว", "Approved")]] as const).map(([key, label]) => ({ key: key as Filter, label, n: inGroup(key) })).filter((g) => g.n > 0 || g.key === tab);
  const tabs: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: t("ทั้งหมด", "All"), n: cards.length }, { key: "liked", label: t("ที่ถูกใจ", "Liked"), n: likedCards.length }, ...groups,
    ...(months.length > 1 ? months.map((m) => ({ key: m, label: monthLabel(m), n: cards.filter((c) => monthOf(c.date) === m).length })) : []),
  ];
  return (
    <main className="cg cg-white" ref={wheelRef}>
      {FONTS}
      {gg && <div className="cg-paint" aria-hidden="true" />}
      <header className="relative">
        {!gg && <div ref={stripRef} className="cg-mural" aria-hidden="true" />}
        <div className="relative mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex items-center justify-between gap-2 pt-4">
            <button type="button" className="cg-chip" onClick={() => { setStage("hero"); setExplore(false); }}><Icon value="i:arrow-left" />{t("ฉากเปิด", "Opening")}</button>
            {controls}
          </div>
          <div className="flex flex-col items-center pt-7 text-center sm:pt-10">
            {gg ? <><Elephant className="h-auto w-[92px] sm:w-[120px]" /><svg viewBox="0 0 948 216" role="img" aria-label="good goods" className="mt-3 w-[130px] sm:w-[160px]"><path fill="currentColor" fillRule="evenodd" d={GG_WORDMARK} /></svg></> : logo}
            <h1 className="sr-only">{data.title}</h1>
            {data.message && <p className="mt-4 max-w-xl whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{data.message}</p>}
          </div>
          {gg ? <ElephantWalk /> : <div className="mt-8 border-b border-[var(--cg-line)]" />}
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-8">
        {cards.length > 0 && (
          <div className="flex flex-col gap-3 pt-6 md:flex-row md:items-center">
          <div className="flex items-center gap-2 md:order-2">
          <label className="cg-search min-w-0 flex-1"><Icon value="i:search" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} aria-label={t("ค้นหาชื่อรุ่นหรือรหัส", "Search by name or code")} placeholder={t("ค้นหาชื่อรุ่น / รหัส", "Search name / code")} /></label>
          <GalleryColumnsControl as="select" cols={cols} onChange={setCols} options={colChoices} wheelHint={!phone} className="cg-cols" />
          </div>
          <div className="min-w-0 flex-1"><ScrollTabRow activeKey={tab} role="group" ariaLabel={t("เลือกดูชุด", "Filter sets")}>
            {tabs.map((x) => <button key={x.key} data-tab-key={x.key} type="button" aria-pressed={tab === x.key} className="cg-tab" onClick={() => pickTab(x.key)}>{x.label}<span className="opacity-70"> {x.n}</span></button>)}
          </ScrollTabRow></div>
          </div>
        )}
        {!cards.length && <p className="py-16 text-center text-[17px]">{t("ยังไม่มีรูปในลิงก์นี้ ทีมงานกำลังเตรียมให้", "No photos here yet. Our team is preparing them.")}</p>}
        {cards.length > 0 && !shown.length && <div className="py-16 text-center text-[16px] text-[var(--cg-sub)]"><p>{q ? t(`ไม่พบ "${q}" ลองคำอื่น`, `Nothing matches "${q}". Try another word.`) : tab === "liked" ? t("ยังไม่มีชุดที่ถูกใจ แตะหัวใจบนรูปที่ชอบได้เลย", "Nothing liked yet. Tap a heart on a photo you like.") : t("ยังไม่มีชุดในกลุ่มนี้", "No sets in this group yet.")}</p><button type="button" className="cg-link" onClick={() => { setQ(""); pickTab("all"); }}>{t("ดูทั้งหมด", "View all")}</button></div>}
        <div className="cg-show" ref={gridRef} style={{ gridTemplateColumns: `repeat(${cols},minmax(0,1fr))` }} data-many={cols > 4 || undefined}>
          {shown.slice(0, limit).map((c, i) => <SetCard key={c.ref} item={c} wide={!isWideCard(i, cols) ? null : phone && cols === 2 ? "solo" : "pair"} name={nameOf(c)} due={c.due && dueLabel(c.due)} liked={likedIn(c)} onOpen={setOpenRef} onLike={toggleCard} />)}
        </div>
        {more && <div ref={moreRef} className="pt-10 text-center"><button type="button" className="cg-chip" onClick={() => setLimit((x) => x + PAGE)}>{t(`ดูอีก ${shown.length - limit} ชุด`, `${shown.length - limit} more sets`)}</button></div>}
      </div>

      {cards.length > 0 && (
        <footer className="cg-dock">
          {shown.length > 0 && <WaveBar area={gridRef} loaded={Math.min(limit, shown.length)} total={shown.length} elephant={gg} />}
          <div className="mx-auto max-w-6xl px-4 py-3 sm:px-8">
            {form && (
              <div className="grid gap-3 pb-3 sm:grid-cols-[1fr_2fr]">
                <label className="text-[15px]">{t("ชื่อของคุณ (ไม่บังคับ)", "Your name (optional)")}<input className="cg-field mt-1" maxLength={GALLERY_NAME_MAX} autoComplete="name" value={draft.name} onChange={(e) => patch({ name: e.target.value })} /></label>
                <label className="text-[15px]">{t("ข้อความถึงทีมงาน (ไม่บังคับ)", "Message to our team (optional)")}<textarea className="cg-field mt-1" rows={2} maxLength={GALLERY_NOTE_MAX} value={draft.note} onChange={(e) => patch({ note: e.target.value })} /></label>
              </div>
            )}
            {send.state === "error" && <p role="alert" className="pb-2 text-[15px] text-[#b3261e]">{send.message}</p>}
            <div className="flex items-center justify-between gap-3">
              <span aria-live="polite" className="text-[15px]">
                {send.state === "sent" ? t(`ส่งแล้ว ทีมงานได้รับคำตอบของคุณ (ถูกใจ ${likedCards.length} ชุด)`, `Sent. Our team has your reply (${likedCards.length} liked).`)
                  : t(`ถูกใจ ${likedCards.length} ชุด`, `${likedCards.length} liked`)}
              </span>
              <div className="flex shrink-0 items-center gap-3">
                {form && <button type="button" className="min-h-[44px] text-[15px] underline underline-offset-4" onClick={() => setForm(false)}>{t("ดูรูปต่อ", "Keep browsing")}</button>}
                {!onSubmit ? <span className="text-[14px] opacity-80">{t("ตัวอย่างสำหรับทีมงาน ยังส่งไม่ได้", "Staff preview, sending is off")}</span>
                  : send.state === "sent" ? null
                  : <button type="button" className="cg-send" disabled={send.state === "sending" || (form && !canSend)} onClick={() => (form ? void submit() : setForm(true))}>{send.state === "sending" ? t("กำลังส่ง…", "Sending…") : form ? t("ยืนยันส่ง", "Confirm and send") : t("ส่งคำตอบให้ทีมงาน", "Send reply")}</button>}
              </div>
            </div>
          </div>
        </footer>
      )}

      <SetDialog item={opened} name={opened ? nameOf(opened) : ""} actions={actions} person={draft.name.trim()} onPerson={(name) => setDraft((d) => ({ ...d, name }))} mine={draft.mine} onMine={(id) => setDraft((d) => ({ ...d, mine: [...d.mine, id].slice(-100) }))}
        liked={liked} onLike={togglePhoto} onPhoto={(photos, at) => setZoom({ photos, at })} onInfo={onInfo} onStage={onStage} formatDue={dueLabel} onClose={() => setOpenRef(null)} />
      <ImageLightbox index={zoom ? zoom.at : -1} onIndex={(at) => setZoom((v) => v && { ...v, at })} onClose={() => setZoom(null)} thumbnails swipe="follow"
        images={(zoom?.photos ?? []).map((p, i) => ({ url: photoUrl(p, 1800), thumbUrl: photoUrl(p, 160), label: `${opened ? nameOf(opened) : ""} · ${t(`รูปที่ ${i + 1}`, `Photo ${i + 1}`)}` }))}
        footer={(i) => { const p = zoom?.photos[i]; if (!p) return null; const on = liked.has(p.id); return (
          <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-pressed={on} onClick={(e) => togglePhoto(p.id, e.currentTarget)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-4 text-[15px] font-medium" style={on ? { color: "#fff", background: "#12395b", borderColor: "#fff" } : { color: "#12395b", background: "#fff" }}>{on ? "♥" : "♡"} {on ? t("ถูกใจแล้ว", "Liked") : t("ถูกใจรูปนี้", "Like this photo")}</button>
          </div>
        ); }} />
    </main>
  );
}
