"use client";
/**
 * CustomerGalleryView — หน้าตาลิงก์อัลบั้มตัวอย่างที่ลูกค้าเห็น (จิตรกรรมไทย แบบ A คราฟต์เบจ · เจ้าของเลือก 2026-12-24)
 * ใช้ที่: /portal/gallery/[token] (ลูกค้า) และปุ่ม "ดูแบบลูกค้า" ของพนักงาน (preview — ส่งคำตอบไม่ได้)
 *   1 ฉากเปิดเล่นเต็มเฉพาะครั้งแรก · ชมภาพทั้งผืน · เสียงระนาดกดเปิดเอง
 *     Good Goods: กล่องกรมท่าเส้นทอง (.cg-invite) + ปุ่มมุมจอไอคอนล้วน จางเมื่อไม่ได้ใช้ (.cg-corner) — เจ้าของเลือกแบบ B 2026-12-24
 *   2 อัลบั้ม (พื้นขาว แบบ A โชว์รูม): 1 อัลบั้ม = 1 การ์ด ใบแรกใบใหญ่ · รูปของ SKU ที่ทีมยืนยัน = การ์ดสินค้า · ชื่อรุ่น ไม่มี = "ชุดที่ N"
 *     กดการ์ด = ดูรูปในอัลบั้มนั้น · หัวใจ (ทั้งการ์ด/รายรูป) + ส่งให้ทีมงาน · กรองที่ถูกใจ/เดือน · ทยอยโหลดทีละ 24 การ์ด · ร่างจำในเครื่องลูกค้า
 *     ไม่มีปุ่มขอแก้รายรูป (เจ้าของเอาออก 2026-12-24) เหลือข้อความรวมตอนส่ง
 * โลโก้: Good Goods = ช้างกับตัวหนังสือจากโลโก้ · แบรนด์อื่น = BrandMark ของเขาเอง
 * ของกลาง: AlbumCover · ScrollTabRow · BrandMark · ImageLightbox · LangToggle · Icon — คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlbumCover } from "@/components/album-cover";
import { BrandMark, brandInitials } from "@/components/brand-mark";
import { Icon } from "@/components/icon";
import { LangToggle, useLang, useT } from "@/components/i18n";
import { ImageLightbox } from "@/components/image-lightbox";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { r2ImageUrl } from "@/lib/r2-image";
import { GALLERY_NAME_MAX, GALLERY_NOTE_MAX, type CustomerGallery, type GalleryPhoto, type GalleryReplyInput } from "@/lib/sample-gallery";
import { Elephant, ElephantWalk, FallingFlowers, burstFlowers } from "./decor";
import { GG_WORDMARK, isGoodGoods } from "./good-goods-logo";
import { createPhotoScene } from "./photo-scene";
import { createScene, type Scene, type SceneOptions, type ScenePhase } from "./scene";
import "./gallery.css";

const FONTS = <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" />;

const PAGE = 24;   // การ์ดต่อรอบ (ลิงก์ทั้งแบรนด์มีหลายร้อยชุด)
const monthOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }).slice(0, 7);

type Draft = { liked: string[]; name: string; note: string; seen: boolean };
const EMPTY: Draft = { liked: [], name: "", note: "", seen: false };
const readDraft = (key: string | null): Draft => {
  if (!key) return EMPTY;
  try { return { ...EMPTY, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Draft>) }; } catch { return EMPTY; }
};
const photoUrl = (p: GalleryPhoto, w: number) => `${r2ImageUrl(p.key, w)}${p.rev ? `&v=${encodeURIComponent(p.rev)}` : ""}`;

export function CustomerGalleryView({ data, storageKey, onSubmit }: {
  data: CustomerGallery;
  /** จำร่าง + เคยดูฉากเปิดแล้ว ในเครื่องลูกค้า · null = ไม่จำ (พนักงานดูตัวอย่าง) */
  storageKey: string | null;
  /** ไม่ส่ง = โหมดดูตัวอย่าง */
  onSubmit?: (reply: GalleryReplyInput) => Promise<void>;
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
  const [view, setView] = useState<{ card: string; at: number } | null>(null);   // อัลบั้มที่เปิดดูอยู่
  const [tab, setTab] = useState("all");   // all · liked · เดือน "2026-12"
  const [limit, setLimit] = useState(PAGE);
  const moreRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(false);
  const [send, setSend] = useState<{ state: "idle" | "sending" | "sent" } | { state: "error"; message: string }>({ state: "idle" });
  const heroRef = useRef<HTMLDivElement>(null), stripRef = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);

  const brand = data.brand, gg = isGoodGoods(brand?.name);
  // การ์ด: ชื่อสินค้า หรือ "ชุดที่ N" (อัลบั้มที่ยังไม่มีชื่อสินค้า)
  const cards = useMemo(() => { let no = 0; return data.items.map((g) => ({ ...g, id: g.photos[0].id, no: g.name ? 0 : ++no })); }, [data]);
  const photos = useMemo(() => cards.flatMap((c) => c.photos), [cards]);
  type Card = (typeof cards)[number];
  const nameOf = (c: Card) => (c.name ? t(c.name, c.name_en || c.name) : t(`ชุดที่ ${c.no}`, `Set ${c.no}`));
  const monthLabel = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { month: "short", year: "numeric" });
  const months = useMemo(() => [...new Set(cards.map((c) => monthOf(c.date)))].sort().reverse(), [cards]);
  const viewing = view && cards.find((c) => c.id === view.card);
  const liked = useMemo(() => new Set(draft.liked), [draft.liked]);
  const patch = useCallback((d: Partial<Draft> | ((x: Draft) => Partial<Draft>)) => { setSend((s) => (s.state === "sending" ? s : { state: "idle" })); setDraft((x) => ({ ...x, ...(typeof d === "function" ? d(x) : d) })); }, []);
  useEffect(() => { if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(draft)); } catch { /* โหมดส่วนตัว */ } }, [draft, storageKey]);

  // ฉากเปิดเต็มจอ · หน้าอัลบั้มของแบรนด์อื่น = ฉากวาดจาง ๆ ที่หัว (Good Goods ใช้ภาพนิ่ง header.webp)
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
  const likedIn = (c: Card) => c.photos.filter((p) => liked.has(p.id)).length;
  const toggleCard = (c: Card, el: Element) => {
    const own = new Set(c.photos.map((p) => p.id)), off = likedIn(c) > 0;
    patch((d) => ({ liked: off ? d.liked.filter((x) => !own.has(x)) : [...new Set([...d.liked, c.id])] }));
    if (!off) burstFlowers(el);
  };
  const togglePhoto = (id: string, el: Element) => { const off = liked.has(id); patch((d) => ({ liked: off ? d.liked.filter((x) => x !== id) : [...new Set([...d.liked, id])] })); if (!off) burstFlowers(el); };

  const likedCards = cards.filter((c) => likedIn(c) > 0);
  const shown = tab === "all" ? cards : tab === "liked" ? likedCards : cards.filter((c) => monthOf(c.date) === tab);
  const more = stage === "gallery" && shown.length > limit;
  const pickTab = (k: string) => { setTab(k); setLimit(PAGE); };
  // เลื่อนใกล้ท้ายรายการ → โหลดการ์ดชุดถัดไป
  useEffect(() => {
    const el = moreRef.current;
    if (!more || !el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((n) => n + PAGE); }, { rootMargin: "900px" });
    io.observe(el);
    return () => io.disconnect();
  }, [more, limit]);

  const items = photos.flatMap((p) => (liked.has(p.id) ? [{ photo_id: p.id, liked: true, note: null }] : []));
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
  const summary = t(`${cards.length} ชุด · ${photos.length.toLocaleString()} รูป`, `${cards.length} sets · ${photos.length.toLocaleString()} photos`);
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

  const hint = data.message || t("แตะหัวใจชุดที่ชอบ แล้วส่งกลับให้ทีมงานได้เลย", "Tap a heart on the sets you like, then send them back to us.");
  const tabs = [{ key: "all", label: t("ทั้งหมด", "All"), n: cards.length }, { key: "liked", label: t("ที่ถูกใจ", "Liked"), n: likedCards.length }, ...(months.length > 1 ? months.map((m) => ({ key: m, label: monthLabel(m), n: null })) : [])];
  return (
    <main className="cg cg-white">
      {FONTS}
      <FallingFlowers />
      <header className="relative">
        {gg ? <div className="cg-mural" style={{ backgroundImage: "url(/customer-gallery/good-goods/header.webp)" }} aria-hidden="true" /> : <div ref={stripRef} className="cg-mural" aria-hidden="true" />}
        <div className="relative mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex items-center justify-between gap-2 pt-4">
            <button type="button" className="cg-chip" onClick={() => { setStage("hero"); setExplore(false); }}><Icon value="i:arrow-left" />{t("ฉากเปิด", "Opening")}</button>
            {controls}
          </div>
          <div className="flex flex-col items-center pt-7 text-center sm:pt-10">
            {gg ? <><Elephant className="h-auto w-[92px] sm:w-[120px]" /><svg viewBox="0 0 948 216" role="img" aria-label="good goods" className="mt-3 w-[130px] sm:w-[160px]"><path fill="currentColor" fillRule="evenodd" d={GG_WORDMARK} /></svg></> : logo}
            <h1 className="mt-5 text-[27px] sm:text-[42px]">{data.title}</h1>
            <p className="mt-2 max-w-xl whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{hint}</p>
            <p className="mt-1 text-[14px] text-[var(--cg-sub)]">{summary}</p>
          </div>
          {gg ? <ElephantWalk /> : <div className="mt-8 border-b border-[var(--cg-line)]" />}
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-8">
        {photos.length > 0 && (
          <ScrollTabRow activeKey={tab} className="pt-5" role="group" ariaLabel={t("เลือกดูชุด", "Filter sets")}>
            {tabs.map((x) => <button key={x.key} data-tab-key={x.key} type="button" aria-pressed={tab === x.key} className="cg-tab" onClick={() => pickTab(x.key)}>{x.label}{x.n !== null && <span className="opacity-70"> {x.n}</span>}</button>)}
          </ScrollTabRow>
        )}
        {!photos.length && <p className="py-16 text-center text-[17px]">{t("ยังไม่มีรูปในลิงก์นี้ ทีมงานกำลังเตรียมให้", "No photos here yet. Our team is preparing them.")}</p>}
        {photos.length > 0 && !shown.length && <div className="py-16 text-center text-[16px] text-[var(--cg-sub)]"><p>{t("ยังไม่มีชุดที่ถูกใจ แตะหัวใจบนรูปที่ชอบได้เลย", "Nothing liked yet. Tap a heart on a photo you like.")}</p><button type="button" className="cg-link" onClick={() => pickTab("all")}>{t("ดูทั้งหมด", "View all")}</button></div>}
        <div className="cg-show">
          {shown.slice(0, limit).map((c, i) => {
            const n = likedIn(c), name = nameOf(c), big = i === 0 && tab === "all" && shown.length > 2;
            return (
              <article key={c.id} className={`cg-item ${big ? "big" : ""}`}>
                <div className="relative overflow-hidden">
                  <button type="button" className="cg-open" onClick={() => setView({ card: c.id, at: 0 })} aria-label={t(`เปิดดู ${name} ${c.photos.length} รูป`, `Open ${name}, ${c.photos.length} photos`)}>
                    <AlbumCover keys={c.photos.slice(0, 4).map((p) => p.key)} total={c.photos.length} large={big} className="!bg-white" />
                  </button>
                  <button type="button" className="cg-heart" aria-pressed={n > 0} aria-label={t(`ถูกใจ ${name}`, `Like ${name}`)} onClick={(e) => toggleCard(c, e.currentTarget)}>{n ? "♥" : "♡"}{n > 1 && <span className="text-[14px] font-semibold">{n}</span>}</button>
                </div>
                <h2 className="cg-name" title={name}>{name}</h2>
                <p className="text-[13px] text-[var(--cg-sub)]">{t(`${c.photos.length} รูป`, `${c.photos.length} photos`)}</p>
              </article>
            );
          })}
        </div>
        {more && <div ref={moreRef} className="pt-10 text-center"><button type="button" className="cg-chip" onClick={() => setLimit((x) => x + PAGE)}>{t(`ดูอีก ${shown.length - limit} ชุด`, `${shown.length - limit} more sets`)}</button></div>}
      </div>

      {photos.length > 0 && (
        <footer className="cg-dock">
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

      <ImageLightbox index={viewing ? view!.at : -1} onIndex={(at) => setView((v) => v && { ...v, at })} onClose={() => setView(null)} thumbnails swipe="follow"
        images={(viewing?.photos ?? []).map((p, i) => ({ url: photoUrl(p, 1800), thumbUrl: photoUrl(p, 160), label: `${nameOf(viewing!)} · ${t(`รูปที่ ${i + 1}`, `Photo ${i + 1}`)}` }))}
        footer={(i) => { const p = viewing?.photos[i]; if (!viewing || !p) return null; const on = liked.has(p.id); return (
          <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-pressed={on} onClick={(e) => togglePhoto(p.id, e.currentTarget)} className="cg-chip" style={on ? { color: "#fff", background: "#12395b", borderColor: "#fff" } : { color: "#12395b", background: "#fff" }}>{on ? "♥" : "♡"} {on ? t("ถูกใจแล้ว", "Liked") : t("ถูกใจรูปนี้", "Like this photo")}</button>
          </div>
        ); }} />
    </main>
  );
}
