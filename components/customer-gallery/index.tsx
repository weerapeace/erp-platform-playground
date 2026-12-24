"use client";
/**
 * CustomerGalleryView — หน้าตาลิงก์อัลบั้มตัวอย่างที่ลูกค้าเห็น (จิตรกรรมไทย แบบ A คราฟต์เบจ · เจ้าของเลือก 2026-12-24)
 * ใช้ที่: /portal/gallery/[token] (ลูกค้า) และปุ่ม "ดูแบบลูกค้า" ของพนักงาน (preview — ส่งคำตอบไม่ได้)
 *   1 ฉากเปิดเล่นเต็มเฉพาะครั้งแรก · ชมภาพทั้งผืน · เสียงระนาดกดเปิดเอง
 *   2 อัลบั้ม: หัวใจ + เขียนขอแก้รายรูป + ส่งให้ทีมงาน (ร่างจำในเครื่องลูกค้า ปิดแล้วเปิดใหม่ไม่หาย)
 * โลโก้: Good Goods = ช้างกับตัวหนังสือจากโลโก้ · แบรนด์อื่น = BrandMark ของเขาเอง
 * ของกลาง: BrandMark · ImageLightbox · LangToggle · Icon — คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

const FONTS = <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mitr:wght@400;500&family=Sarabun:wght@400;500;600&display=swap" />;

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
  const [viewAt, setViewAt] = useState(-1);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [send, setSend] = useState<{ state: "idle" | "sending" | "sent" } | { state: "error"; message: string }>({ state: "idle" });
  const heroRef = useRef<HTMLDivElement>(null), stripRef = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);

  const brand = data.brand, gg = isGoodGoods(brand?.name);
  const photos = useMemo(() => data.albums.flatMap((a) => a.photos.map((p, i) => ({ ...p, no: i + 1, album: a.name }))), [data]);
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

  const toggleLike = (id: string) => patch({ liked: liked.has(id) ? draft.liked.filter((x) => x !== id) : [...draft.liked, id] });
  const setNote = (id: string, v: string) => patch({ notes: { ...draft.notes, [id]: v } });
  const askEdit = (id: string) => { setViewAt(-1); setNoteFor(id); document.getElementById(`cg-photo-${id}`)?.scrollIntoView({ block: "center" }); };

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
  const summary = t(`${data.albums.length} ชุด · ${photos.length} รูป`, `${data.albums.length} sets · ${photos.length} photos`);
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
            <p className="mb-4 mt-2 whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{data.message || t("แตะหัวใจแบบที่ชอบ แล้วส่งกลับให้ทีมงานได้เลย", "Tap a heart on the ones you like, then send them back to us.")}</p>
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
        {gg && <p className="mt-1 whitespace-pre-line text-[16px] leading-relaxed text-[var(--cg-sub)]">{data.message || t("แตะหัวใจแบบที่ชอบ แล้วส่งกลับให้ทีมงานได้เลย", "Tap a heart on the ones you like, then send them back to us.")}</p>}
        {!photos.length && <p className="py-16 text-center text-[17px]">{t("ยังไม่มีรูปในลิงก์นี้ ทีมงานกำลังเตรียมให้", "No photos here yet. Our team is preparing them.")}</p>}
        {data.albums.map((a) => (
          <section key={a.id} className="pt-7">
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3"><h2 className="text-[21px] sm:text-[24px]">{a.name}</h2><span className="text-[15px] text-[var(--cg-sub)]">{new Date(a.created_at).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" })}</span></div>
            <div className="cg-grid">
              {a.photos.map((p, i) => {
                const on = liked.has(p.id), name = t(`แบบที่ ${i + 1}`, `No. ${i + 1}`), hasNote = !!draft.notes[p.id]?.trim();
                return (
                  <div key={p.id} id={`cg-photo-${p.id}`} className={`cg-card ${on ? "liked" : ""}`}>
                    <button type="button" className="block w-full" onClick={() => setViewAt(photos.findIndex((x) => x.id === p.id && x.album === a.name))} aria-label={t(`ดูรูปใหญ่ ${a.name} ${name}`, `Enlarge ${a.name} ${name}`)}>
                      <img src={photoUrl(p, 640)} alt={`${a.name} ${name}`} loading="lazy" className="aspect-square w-full rounded-[3px] bg-[#efd9b3] object-cover" />
                    </button>
                    <div className="flex items-center gap-1 pl-1.5 pt-1">
                      <span className="flex-1 whitespace-nowrap text-[14px] sm:text-[15px]">{name}</span>
                      <button type="button" className={`flex h-11 w-9 items-center sm:w-11 justify-center text-xl ${hasNote ? "text-[var(--cg-orange)]" : "text-[var(--cg-sub)]"}`} aria-expanded={noteFor === p.id} aria-label={t(`ขอแก้ ${name}`, `Request a change to ${name}`)} title={t("ขอแก้", "Request a change")} onClick={() => setNoteFor(noteFor === p.id ? null : p.id)}><Icon value="i:message-circle" /></button>
                      <button type="button" className={`flex h-11 w-9 items-center sm:w-11 justify-center text-2xl ${on ? "text-[var(--cg-orange)]" : "text-[var(--cg-sub)]"}`} aria-pressed={on} aria-label={t(`ถูกใจ ${name}`, `Like ${name}`)} onClick={() => toggleLike(p.id)}>{on ? "♥" : "♡"}</button>
                    </div>
                    {(noteFor === p.id || hasNote) && (
                      <textarea id={`cg-note-${p.id}`} className="cg-field mt-1" rows={3} maxLength={GALLERY_NOTE_MAX} value={draft.notes[p.id] ?? ""} onChange={(e) => setNote(p.id, e.target.value)}
                        aria-label={t(`อยากแก้อะไรใน ${name}`, `What to change in ${name}`)} placeholder={t("อยากแก้ตรงไหน เช่น เปลี่ยนสีหูหิ้ว", "What should change? e.g. handle colour")} />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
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
                {send.state === "sent" ? t(`ส่งแล้ว ทีมงานได้รับคำตอบของคุณ (ถูกใจ ${likeCount} แบบ)`, `Sent. Our team has your reply (${likeCount} liked).`)
                  : `${t(`ถูกใจ ${likeCount} แบบ`, `${likeCount} liked`)}${noteCount ? t(` · ขอแก้ ${noteCount} แบบ`, ` · ${noteCount} change requests`) : ""}`}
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

      <ImageLightbox index={viewAt} onIndex={setViewAt} onClose={() => setViewAt(-1)} thumbnails swipe="follow"
        images={photos.map((p) => ({ url: photoUrl(p, 1800), thumbUrl: photoUrl(p, 160), label: `${p.album} · ${t(`แบบที่ ${p.no}`, `No. ${p.no}`)}` }))}
        footer={(i) => { const p = photos[i]; if (!p) return null; const on = liked.has(p.id); return (
          <div className="flex justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-pressed={on} onClick={() => toggleLike(p.id)} className="cg-chip" style={{ color: "#12395b", background: on ? "#f0b92c" : "#fdf6e6" }}>{on ? "♥" : "♡"} {on ? t("ถูกใจแล้ว", "Liked") : t("ถูกใจ", "Like")}</button>
            <button type="button" onClick={() => askEdit(p.id)} className="cg-chip" style={{ color: "#12395b", background: "#fdf6e6" }}><Icon value="i:message-circle" />{t("ขอแก้", "Request a change")}</button>
          </div>
        ); }} />
    </main>
  );
}
