"use client";
/**
 * CustomerGalleryView — หน้าตาลิงก์อัลบั้มตัวอย่างที่ลูกค้าเห็น (จิตรกรรมไทย แบบ A คราฟต์เบจ · เจ้าของเลือก 2026-12-24)
 * ใช้ที่: /portal/gallery/[token] (ลูกค้า) และปุ่ม "ดูแบบลูกค้า" ของพนักงาน (preview — ส่งคำตอบไม่ได้)
 *   1 ฉากเปิดเล่นเต็มเฉพาะครั้งแรก · ชมภาพทั้งผืน · เสียงระนาดกดเปิดเอง
 *   2 อัลบั้ม: 1 อัลบั้ม = 1 การ์ด (ปก AlbumCover เหมือนหน้า SAMPLE) · รูปของ SKU ที่ทีมยืนยัน = การ์ดสินค้า · กดการ์ด = ดูรูปในอัลบั้มนั้น · หัวใจ/ขอแก้เลือกรายรูปได้ + ส่งให้ทีมงาน (ร่างจำในเครื่องลูกค้า ปิดแล้วเปิดใหม่ไม่หาย)
 * โลโก้: Good Goods = ช้างกับตัวหนังสือจากโลโก้ · แบรนด์อื่น = BrandMark ของเขาเอง
 * ของกลาง: BrandMark · ImageLightbox · LangToggle · Icon — คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlbumCover } from "@/components/album-cover";
import { BrandMark, brandInitials } from "@/components/brand-mark";
import { Icon } from "@/components/icon";
import { LangToggle, useLang, useT } from "@/components/i18n";
import { ImageLightbox } from "@/components/image-lightbox";
import { r2ImageUrl } from "@/lib/r2-image";
import { GALLERY_NAME_MAX, GALLERY_NOTE_MAX, type CustomerGallery, type GalleryPhoto, type GalleryReplyInput } from "@/lib/sample-gallery";
import { GG_WORDMARK, isGoodGoods } from "./good-goods-logo";
import { createPhotoScene } from "./photo-scene";
import { createScene, type Scene, type SceneOptions, type ScenePhase } from "./scene";
import "./gallery.css";

const FONTS = <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" />;

type Draft = { liked: string[]; notes: Record<string, string>; name: string; note: string; seen: boolean };
const EMPTY: Draft = { liked: [], notes: {}, name: "", note: "", seen: false };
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
  const [view, setView] = useState<{ card: string; at: number } | null>(null);   // อัลบั้มที่เปิดดูอยู่
  const [noteFor, setNoteFor] = useState<string | null>(null);   // รูปที่กำลังเขียนขอแก้
  const [form, setForm] = useState(false);
  const [send, setSend] = useState<{ state: "idle" | "sending" | "sent" } | { state: "error"; message: string }>({ state: "idle" });
  const heroRef = useRef<HTMLDivElement>(null), stripRef = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);

  const brand = data.brand, gg = isGoodGoods(brand?.name);
  // การ์ด: ชื่อสินค้า หรือ "ชุดที่ N" (อัลบั้มที่ยังไม่มีชื่อสินค้า)
  const cards = useMemo(() => { let no = 0; return data.items.map((g) => ({ ...g, id: g.photos[0].id, no: g.name ? 0 : ++no })); }, [data]);
  const photos = useMemo(() => cards.flatMap((c) => c.photos), [cards]);
  type Card = (typeof cards)[number];
  const nameOf = (c: Card) => (c.name ? t(c.name, c.name_en || c.name) : t(`ชุดที่ ${c.no}`, `Set ${c.no}`));
  const dateOf = (iso: string) => new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
  const viewing = view && cards.find((c) => c.id === view.card);
  const liked = useMemo(() => new Set(draft.liked), [draft.liked]);
  const patch = useCallback((d: Partial<Draft>) => { setSend((s) => (s.state === "sending" ? s : { state: "idle" })); setDraft((x) => ({ ...x, ...d })); }, []);
  useEffect(() => { if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(draft)); } catch { /* โหมดส่วนตัว */ } }, [draft, storageKey]);

  // ฉาก: หน้าแรกเต็มจอ / แถบหัวของหน้าอัลบั้ม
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
    if (!sound) return;
    let stop: (() => void) | null = null, off = false;
    void import("./sound").then((m) => { if (!off) stop = m.startAmbience(); });
    return () => { off = true; stop?.(); };
  }, [sound]);
  useEffect(() => { if (noteFor) document.getElementById(`cg-note-${noteFor}`)?.focus(); }, [noteFor]);

  // หัวใจ/ขอแก้เก็บเป็นรายรูป · ปุ่มบนการ์ด = รูปปก (เอาหัวใจออก = ออกทั้งการ์ด)
  const likedIn = (c: Card) => c.photos.filter((p) => liked.has(p.id)).length;
  const toggleCard = (c: Card) => { const own = new Set(c.photos.map((p) => p.id)); patch({ liked: likedIn(c) ? draft.liked.filter((x) => !own.has(x)) : [...draft.liked, c.id] }); };
  const togglePhoto = (id: string) => patch({ liked: liked.has(id) ? draft.liked.filter((x) => x !== id) : [...draft.liked, id] });
  const setNote = (id: string, v: string) => patch({ notes: { ...draft.notes, [id]: v } });
  const askEdit = (c: Card, id: string) => { setView(null); setNoteFor(id); document.getElementById(`cg-photo-${c.id}`)?.scrollIntoView({ block: "center" }); };

  const items = photos.flatMap((p) => { const note = draft.notes[p.id]?.trim() || null; return liked.has(p.id) || note ? [{ photo_id: p.id, liked: liked.has(p.id), note }] : []; });
  const likeCount = items.filter((i) => i.liked).length, noteCount = items.filter((i) => i.note).length;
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
  const summary = t(`${cards.length} ชุด · ${photos.length} รูป`, `${cards.length} sets · ${photos.length} photos`);
  const controls = (
    <div className="flex items-center gap-2">
      <button type="button" className="cg-chip" aria-pressed={sound} onClick={() => setSound((v) => !v)}><Icon value="i:volume" />{sound ? t("ปิดเสียง", "Sound off") : t("เปิดเสียง", "Sound on")}</button>
      <LangToggle reload={false} className="!h-11 !border-[#12395b] bg-[#fdf6e6]" />
    </div>
  );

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
          {phase === "ready" && !explore && <div className="absolute right-3 top-3 sm:right-5 sm:top-5">{controls}</div>}
          <section className={`cg-label cg-title ${gg ? "low" : ""} ${phase === "ready" && !explore ? "on" : ""}`}>
            {gg ? <>
              {logo}
              <h1 className="mt-3">Good Design for Good Deeds</h1>
              <button type="button" className="cg-cta mt-5" onClick={openAlbums}>{t("ดูอัลบั้ม", "View albums")}</button>
            </> : <>
            {logo}
            <h1 className="mt-4">{data.title}</h1>
            <p className="mb-4 mt-2 whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{data.message || t("เปิดดูแต่ละชุด แตะหัวใจรูปที่ชอบ แล้วส่งกลับให้ทีมงานได้เลย", "Open a set, tap a heart on the photos you like, then send them back to us.")}</p>
            <div className="mb-4 text-[15px]">{summary}</div>
            <button type="button" className="cg-cta" onClick={openAlbums}>{t("เปิดดูตัวอย่าง", "View the samples")}</button>
            <div className="mt-2 flex flex-wrap gap-x-5">
              <button type="button" className="cg-link" onClick={() => setExplore(true)}>{t("ชมภาพทั้งผืน", "Explore the mural")}</button>
              <button type="button" className="cg-link" onClick={() => scene.current?.replay()}>{t("เล่นอีกครั้ง", "Play again")}</button>
            </div>
            </>}
          </section>
          {gg && phase === "ready" && !explore && (
            <div className="absolute right-3 top-[64px] flex gap-2 sm:left-5 sm:right-auto sm:top-5">
              <button type="button" className="cg-chip" onClick={() => setExplore(true)}>{t("ชมภาพทั้งผืน", "Explore the mural")}</button>
              <button type="button" className="cg-chip" onClick={() => scene.current?.replay()}>{t("เล่นอีกครั้ง", "Play again")}</button>
            </div>
          )}
          {explore && (
            <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-wrap items-center justify-center gap-2 px-4">
              <span className="cg-chip">{t("ลากเพื่อเลื่อนชมหมู่บ้าน", "Drag to look around the village")}</span>
              <button type="button" className="cg-chip pointer-events-auto !bg-[#f0b92c] font-semibold" onClick={() => setExplore(false)}>{t("กลับ", "Back")}</button>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="cg">
      {FONTS}
      <header>
        <div ref={stripRef} className="relative h-[200px] overflow-hidden sm:h-[240px]">
          <div className="cg-label absolute left-4 top-6 w-[46%] max-w-[260px] px-5 py-5 sm:left-8">{logo}<div className="mt-2 text-[15px]">{summary}</div></div>
        </div>
        <div className="cg-plaid" />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-8">
          <button type="button" className="cg-chip" onClick={() => { setStage("hero"); setExplore(false); }}><Icon value="i:arrow-left" />{t("กลับไปที่ฉากเปิด", "Back to the opening")}</button>
          {controls}
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-10 sm:px-8">
        <h1 className="mt-5 text-[26px] sm:text-[32px]">{data.title}</h1>
        {gg && <p className="mt-1 whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{data.message || t("เปิดดูแต่ละชุด แตะหัวใจรูปที่ชอบ แล้วส่งกลับให้ทีมงานได้เลย", "Open a set, tap a heart on the photos you like, then send them back to us.")}</p>}
        {!photos.length && <p className="py-16 text-center text-[17px]">{t("ยังไม่มีรูปในลิงก์นี้ ทีมงานกำลังเตรียมให้", "No photos here yet. Our team is preparing them.")}</p>}
        <div className="cg-grid pt-6">
          {cards.map((c) => {
            const n = likedIn(c), name = nameOf(c), noted = c.photos.filter((p) => p.id === noteFor || draft.notes[p.id]?.trim());
            return (
              <div key={c.id} id={`cg-photo-${c.id}`} className={`cg-card ${n ? "liked" : ""}`}>
                <button type="button" className="block w-full overflow-hidden rounded-[3px]" onClick={() => setView({ card: c.id, at: 0 })} aria-label={t(`เปิดดู ${name} ${c.photos.length} รูป`, `Open ${name}, ${c.photos.length} photos`)}>
                  <AlbumCover keys={c.photos.slice(0, 4).map((p) => p.key)} total={c.photos.length} className="!bg-[#fdf6e6]" />
                </button>
                <div className="line-clamp-3 px-1.5 pt-2 text-[15px] font-semibold leading-snug sm:text-[17px]" title={name}>{name}</div>
                <div className="flex items-center justify-end gap-1 pl-1.5 max-sm:flex-wrap">
                  <span className="min-w-0 flex-1 max-sm:basis-full text-[13px] leading-snug text-[var(--cg-sub)]">{t(`${c.photos.length} รูป`, `${c.photos.length} photos`)}{c.date && ` · ${dateOf(c.date)}`}</span>
                  <button type="button" className={`flex h-11 w-9 shrink-0 items-center justify-center text-xl sm:w-11 ${noted.length ? "text-[var(--cg-orange)]" : "text-[var(--cg-sub)]"}`} aria-expanded={noteFor === c.id} aria-label={t(`ขอแก้ ${name}`, `Request a change to ${name}`)} title={t("ขอแก้", "Request a change")} onClick={() => setNoteFor(noteFor === c.id ? null : c.id)}><Icon value="i:message-circle" /></button>
                  <button type="button" className={`flex h-11 min-w-9 shrink-0 items-center justify-center gap-0.5 text-2xl sm:min-w-11 ${n ? "text-[var(--cg-orange)]" : "text-[var(--cg-sub)]"}`} aria-pressed={n > 0} aria-label={t(`ถูกใจ ${name}`, `Like ${name}`)} onClick={() => toggleCard(c)}>{n ? "♥" : "♡"}{n > 1 && <span className="text-[14px] font-semibold">{n}</span>}</button>
                </div>
                {noted.map((p) => { const no = c.photos.indexOf(p) + 1; return (
                  <div key={p.id} className="mt-1.5">
                    {c.photos.length > 1 && <button type="button" className="mb-1 flex items-center gap-2 text-[13px] text-[var(--cg-sub)]" onClick={() => setView({ card: c.id, at: no - 1 })}><img src={photoUrl(p, 160)} alt="" className="h-9 w-9 rounded-[3px] object-cover" />{t(`ขอแก้รูปที่ ${no}`, `Change to photo ${no}`)}</button>}
                    <textarea id={`cg-note-${p.id}`} className="cg-field" rows={3} maxLength={GALLERY_NOTE_MAX} value={draft.notes[p.id] ?? ""} onChange={(e) => setNote(p.id, e.target.value)}
                      aria-label={t(`อยากแก้อะไรใน ${name} รูปที่ ${no}`, `What to change in ${name}, photo ${no}`)} placeholder={t("อยากแก้ตรงไหน เช่น เปลี่ยนสีหูหิ้ว", "What should change? e.g. handle colour")} />
                  </div>
                ); })}
              </div>
            );
          })}
        </div>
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
            {send.state === "error" && <p role="alert" className="pb-2 text-[15px] text-[#ffd9a8]">{send.message}</p>}
            <div className="flex items-center justify-between gap-3">
              <span aria-live="polite" className="text-[15px]">
                {send.state === "sent" ? t(`ส่งแล้ว ทีมงานได้รับคำตอบของคุณ (ถูกใจ ${likeCount} รูป)`, `Sent. Our team has your reply (${likeCount} liked).`)
                  : `${t(`ถูกใจ ${likeCount} รูป`, `${likeCount} liked`)}${noteCount ? t(` · ขอแก้ ${noteCount} รูป`, ` · ${noteCount} change requests`) : ""}`}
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
          <div className="flex justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-pressed={on} onClick={() => togglePhoto(p.id)} className="cg-chip" style={{ color: "#12395b", background: on ? "#f0b92c" : "#fdf6e6" }}>{on ? "♥" : "♡"} {on ? t("ถูกใจแล้ว", "Liked") : t("ถูกใจรูปนี้", "Like this photo")}</button>
            <button type="button" onClick={() => askEdit(viewing, p.id)} className="cg-chip" style={{ color: "#12395b", background: "#fdf6e6" }}><Icon value="i:message-circle" />{t("ขอแก้รูปนี้", "Request a change")}</button>
          </div>
        ); }} />
    </main>
  );
}
