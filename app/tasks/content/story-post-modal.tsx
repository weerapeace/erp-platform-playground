"use client";

// ============================================================
// 📲 ลง Story (Facebook + Instagram) — ปุ่มในลิ้นชักคอนเทนต์
//   รอบ 2 สเปกโพสต์ทุกแพลตฟอร์ม (เจ้าของเลือกแบบ A + ข้อเสนอ 1, 2, 3, 4, 6 · 2026-12-07):
//   · ข้อความ + ลิงก์สั้นบน "แถบขาวล่าง" (API ใส่สติกเกอร์ลิงก์ไม่ได้) · ลากขึ้น-ลงได้ (ข้อ 1)
//   · ลิงก์ตั้งต้น = ลิงก์ร้านของแบรนด์ ย่อเป็นลิงก์สั้นให้เอง (ข้อ 2)
//   · โหมด "กดเองในแอป" = ถึงเวลาเตือนกระดิ่ง + LINE พร้อมรูป/ลิงก์ แล้วติ๊ก "ลงแล้ว" (ข้อ 3)
//   · ตั้งเวลาผ่านคิวเดียวกับโพสต์ปกติ ยกเลิกได้ในการ์ดคิว (ข้อ 4) · หลายรูปเรียงกัน 2-5 รูป (ข้อ 6)
//   ตัวทำงาน = /api/social-publish/story → lib/social-publish/story-server (ตัวเดียวกับผู้ช่วย AI)
//   ⚠ ลงแล้วระบบดึงกลับไม่ได้ (ลบได้ในแอป FB/IG เท่านั้น) → ป๊อปนี้คือหน้ายืนยัน
// ============================================================
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPDateTime24 } from "@/components/form";
import { r2ImageUrl } from "@/lib/r2-image";
import { apiFetch } from "@/lib/api";
import { displayLink, STORY_MAX_IMAGES, STORY_TEXT_MAX, DEFAULT_STORY_SETTINGS, type StorySettings } from "@/lib/social-publish/story-overlay";
import { updateContent } from "../data";
import type { PostImage } from "./post-confirm-modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { StoryStickerControls, StoryStickerLayer } from "./story-stickers";

type Plat = "facebook" | "instagram";
const LABEL: Record<Plat, string> = { facebook: "Facebook", instagram: "Instagram" };
const linkLabel = (k: string) => k === "website" ? tr("เว็บไซต์", "Website") : LINK_LABEL[k] ?? k;
const LINK_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok Shop", line_shopping: "LINE Shopping" };
type LinkOpt = { platform: string; url: string };

async function call(method: "GET" | "PUT" | "POST", body?: unknown, contentId?: string) {
  const url = method === "GET" ? `/api/social-publish/story?content_id=${contentId}` : "/api/social-publish/story";
  const res = await apiFetch(url, method === "GET" ? undefined : { method, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { data?: Record<string, unknown>; error?: string | null };
  if (!res.ok || j.error) throw new Error(j.error || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong — please try again"));
  return j.data ?? {};
}

export function StoryPostModal({ open, contentId, media, canPost, storyStatus, onClose, onDone, pushToast, initialRunAt, initialPlats }: {
  initialRunAt?: string | null;               // เปิดจากการ์ด Story (ชิป Story FB/IG) → ตั้งเวลาตามการ์ด ("YYYY-MM-DDTHH:MM" เวลาไทย)
  initialPlats?: Plat[];                      // ชิปที่ติ๊กไว้ในการ์ด
  open: boolean;
  contentId: string;
  media: PostImage[];
  canPost: Record<Plat, boolean>;             // เชื่อมบัญชีแล้ว + ใช้ได้
  storyStatus: Record<string, string>;        // post_status ทั้งก้อน (ดู facebook_story / instagram_story)
  onClose: () => void;
  onDone: () => void;
  pushToast: (kind: "success" | "error" | "info", msg: string) => void;
}) {
  const tt = useT();
  const [activeSticker, setActiveSticker] = useState<number | null>(null);
  const [s, setS] = useState<StorySettings>(DEFAULT_STORY_SETTINGS);
  const [linkOpts, setLinkOpts] = useState<LinkOpt[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [plats, setPlats] = useState<Record<Plat, boolean>>({ facebook: true, instagram: true });
  const [when, setWhen] = useState<"now" | "later">("now");
  const [runAt, setRunAt] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Record<string, string>>(storyStatus);
  const frame = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    if (!open) return;
    setErr(null); setDirty(false); setStatus(storyStatus); setActiveSticker(null);
    const future = !!initialRunAt && Date.parse(`${initialRunAt.slice(0, 16)}:00+07:00`) > Date.now();
    setWhen(future ? "later" : "now"); setRunAt(future && initialRunAt ? initialRunAt.slice(0, 16) : "");
    setPlats(initialPlats?.length
      ? { facebook: canPost.facebook && initialPlats.includes("facebook"), instagram: canPost.instagram && initialPlats.includes("instagram") }
      : { facebook: canPost.facebook, instagram: canPost.instagram });
    setLoading(true);
    call("GET", undefined, contentId)
      .then((d) => { setS(d.settings as StorySettings); setLinkOpts((d.link_options as LinkOpt[]) ?? []); setPreviews((d.preview_urls as string[]) ?? []); })
      .catch((e) => setErr((e as Error).message))
      .finally(() => setLoading(false));
  }, [open, contentId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (p: Partial<StorySettings>) => { setS((x) => ({ ...x, ...p })); setDirty(true); };
  const chosen = (Object.keys(plats) as Plat[]).filter((p) => plats[p] && canPost[p]);
  const pickable = media;
  const first = media.find((m) => m.key === s.keys[0]) ?? null;
  const firstSrc = first ? (first.src ?? (first.key.startsWith("drive:") ? null : r2ImageUrl(first.key, 540))) : null;
  const link = s.link_url ? displayLink(s.link_url) : "";
  const manual = s.mode === "manual";

  // เปลี่ยนลิงก์ → ให้เซิร์ฟเวอร์ย่อเป็นลิงก์สั้น (บันทึกค่าตั้งไปด้วย)
  const changeLink = async (platform: string) => {
    const next = { ...s, link_platform: platform, link_url: null };
    setS(next); setBusy(true);
    try { const d = await call("PUT", { content_id: contentId, settings: next }); setS(d.settings as StorySettings); setPreviews((d.preview_urls as string[]) ?? []); setDirty(false); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const toggleKey = (k: string) => {
    if (s.keys.includes(k)) { if (s.keys.length > 1) patch({ keys: s.keys.filter((x) => x !== k) }); return; }
    if (s.keys.length >= STORY_MAX_IMAGES) { setErr(tt(`ลงได้สูงสุด ${STORY_MAX_IMAGES} รูปต่อครั้ง`, `Up to ${STORY_MAX_IMAGES} images at a time`)); return; }
    patch({ keys: [...s.keys, k] });
  };
  const move = (i: number, d: -1 | 1) => { const k = [...s.keys]; const j = i + d; if (j < 0 || j >= k.length) return; [k[i], k[j]] = [k[j], k[i]]; patch({ keys: k }); };

  const setYFromPointer = (clientY: number) => {
    const r = frame.current?.getBoundingClientRect(); if (!r) return;
    const y = Math.min(0.92, Math.max(0.08, (clientY - r.top) / r.height));
    patch({ y: Math.round(y * 1000) / 1000 });
  };

  const save = async () => {
    setBusy(true); setErr(null);
    try { const d = await call("PUT", { content_id: contentId, settings: s }); setS(d.settings as StorySettings); setPreviews((d.preview_urls as string[]) ?? []); setDirty(false); pushToast("success", tt("บันทึกค่าตั้ง Story แล้ว", "Story settings saved")); return true; }
    catch (e) { setErr((e as Error).message); return false; }
    finally { setBusy(false); }
  };

  const openRealPreview = async () => {
    if (dirty && !(await save())) return;
    const url = previews[0]; if (url) window.open(url, "_blank", "noopener");
  };

  const submit = async () => {
    if (!s.keys.length) { setErr(tt("เลือกรูปหรือคลิปที่จะลง Story ก่อน", "Pick an image or clip for the Story first")); return; }
    if (!chosen.length) { setErr(tt("ติ๊กอย่างน้อย 1 แพลตฟอร์ม", "Tick at least 1 platform")); return; }
    let runIso: string | null = null;
    if (when === "later") {
      if (runAt.length < 16) { setErr(tt("เลือกวันและเวลาที่จะลงก่อน", "Choose the date and time first")); return; }
      const t = Date.parse(`${runAt}:00+07:00`);
      if (!Number.isFinite(t) || t < Date.now() - 60_000) { setErr(tt("เวลาที่เลือกผ่านไปแล้ว", "That time has already passed")); return; }
      runIso = new Date(t).toISOString();
    }
    setBusy(true); setErr(null);
    try {
      const d = await call("POST", { content_id: contentId, settings: s, platforms: chosen, run_at: runIso });
      const jobs = (d.jobs as { platform: string; status: string; last_error: string | null }[]) ?? [];
      const failed = jobs.filter((j) => j.status === "failed");
      if (runIso) pushToast("success", manual ? tt("ตั้งเตือนแล้ว — ถึงเวลาจะเด้งกระดิ่ง + LINE พร้อมรูปและลิงก์", "Reminder set — you'll get a bell + LINE alert with the images and link") : tt(`ตั้งคิว Story แล้ว ${jobs.length} รายการ (ยกเลิกได้ในการ์ดคิวโพสต์)`, `${jobs.length} Story post(s) queued (cancel in the queue card)`));
      else if (manual) pushToast("success", tt("ส่งรูป + ลิงก์ไปที่กระดิ่ง/LINE แล้ว — ลงในแอปเสร็จกด \"ลงแล้ว\"", "Images + link sent to your bell/LINE — press \"Posted\" once it is up"));
      else if (!failed.length) pushToast("success", `${tt("ลง Story แล้ว", "Story posted")}: ${chosen.map((p) => LABEL[p]).join(" + ")}`);
      onDone();
      if (failed.length) { setErr(failed.map((j) => `${j.platform}: ${j.last_error ?? tt("ลงไม่สำเร็จ", "failed")}`).join(" · ")); return; }
      if (!manual || runIso) onClose();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const markPosted = async (p: Plat) => {
    const next = { ...status, [`${p}_story`]: status[`${p}_story`] === "posted" ? "" : "posted" };
    if (!next[`${p}_story`]) delete (next as Record<string, string>)[`${p}_story`];
    setBusy(true);
    try { await updateContent(contentId, { post_status: next }); setStatus(next); onDone(); pushToast("success", next[`${p}_story`] ? tt(`ติ๊กว่าลง ${LABEL[p]} Story แล้ว`, `Marked ${LABEL[p]} Story as posted`) : tt("ยกเลิกติ๊กแล้ว", "Mark removed")); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const submitLabel = busy ? tt("กำลังทำ…", "Working…") : when === "later" ? (manual ? tt("ตั้งเตือน", "Set reminder") : tt("ตั้งคิว Story", "Queue Story")) : manual ? tt("ส่งรูป + ลิงก์ให้ฉัน", "Send me images + link") : `${tt("ลง Story", "Post Story")} ${chosen.map((p) => LABEL[p]).join(" + ")}`;

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={tt("ลง Story", "Post Story")} closeOnBackdrop={!busy && !dirty}
      footer={<>
        <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{tt("ปิด", "Close")}</button>
        <button type="button" onClick={() => void save()} disabled={busy || loading || !dirty} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50 disabled:opacity-40">{tt("บันทึกค่าตั้ง", "Save settings")}</button>
        <button type="button" onClick={() => void submit()} disabled={busy || loading || !media.length} className="h-9 rounded-lg bg-pink-600 px-4 text-sm font-medium text-white hover:bg-pink-700 disabled:opacity-50">{submitLabel}</button>
      </>}>
      {loading ? <p className="py-10 text-center text-sm text-slate-400">{tt("กำลังโหลด…", "Loading…")}</p> : (
        <div className="grid gap-4 text-sm md:grid-cols-[220px_1fr]">
          {/* ตัวอย่าง 9:16 — ลากแถบขาวขึ้น-ลงได้ */}
          <div className="mx-auto w-[180px] md:w-full">
            <div ref={frame}
              className="relative aspect-[9/16] touch-none select-none overflow-hidden rounded-xl bg-slate-800"
              onPointerMove={(e) => { if (dragging.current) setYFromPointer(e.clientY); }}
              onPointerUp={() => { dragging.current = false; }} onPointerLeave={() => { dragging.current = false; }}>
              {firstSrc && first?.type !== "video"
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={firstSrc} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
                : <span className="absolute inset-0 flex items-center justify-center text-xs text-slate-300">{first?.type === "video" ? tt("คลิป (ไม่แปะข้อความ)", "Clip (no overlay)") : tt("ยังไม่ได้เลือกรูป", "No image selected")}</span>}
              {!manual && first?.type !== "video" && !!s.stickers?.length && <StoryStickerLayer list={s.stickers} frame={frame} active={activeSticker} onActive={setActiveSticker} onChange={(l) => patch({ stickers: l })} />}
              {!manual && (s.text || link) && first?.type !== "video" && (
                <div onPointerDown={(e) => { dragging.current = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
                  onPointerMove={(e) => { if (dragging.current) setYFromPointer(e.clientY); }}
                  onPointerUp={() => { dragging.current = false; }}
                  style={{ top: `${s.y * 100}%` }}
                  className="absolute left-[5%] right-[5%] -translate-y-1/2 cursor-ns-resize rounded-md bg-white/95 px-2 py-1.5 text-center shadow"
                  title={tt("ลากขึ้น-ลงเพื่อย้ายตำแหน่ง", "Drag up or down to move")}>
                  {s.text && <div className="text-[11px] font-medium leading-snug text-[#1f1f1f]">{s.text}</div>}
                  {link && <div className="text-[10px] font-medium text-[#185FA5]">{link}</div>}
                </div>
              )}
              {s.keys.length > 1 && <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-px text-[10px] text-white">1/{s.keys.length}</span>}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>{manual ? tt("โหมดกดเอง ไม่แปะบนภาพ", "Manual mode: nothing added") : tt("ลากแถบขาว / สติกเกอร์เพื่อย้าย", "Drag the bar or stickers")}</span>
              {!manual && previews.length > 0 && <button type="button" onClick={() => void openRealPreview()} className="text-sky-700 hover:underline">{tt("ดูภาพจริง ↗", "Real image ↗")}</button>}
            </div>
          </div>

          <div className="space-y-3">
            {/* โหมด */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              {([["auto", tt("ระบบลงให้", "Post for me")], ["manual", tt("กดเองในแอป", "I'll post in the app")]] as const).map(([v, t]) => (
                <button key={v} type="button" onClick={() => patch({ mode: v })}
                  className={`h-8 rounded-md text-sm ${s.mode === v ? "bg-white font-medium shadow-sm" : "text-slate-500"}`}>{t}</button>
              ))}
            </div>
            <p className="-mt-1 text-[11px] text-slate-500">
              {manual ? tt("ถึงเวลาระบบส่งรูป + ลิงก์ให้ทางกระดิ่งและ LINE → คุณลงในแอปเอง (ใส่สติกเกอร์ลิงก์กดได้) แล้วกลับมาติ๊ก \"ลงแล้ว\"", "At the set time you get the images + link by bell and LINE → post in the app yourself (tappable link sticker), then mark it \"Posted\"") : tt("ระบบแปะข้อความ + ลิงก์สั้นบนภาพ แล้วลงให้อัตโนมัติ (ลิงก์บนภาพกดไม่ได้ คนดูพิมพ์ตามเอง)", "Text + short link are drawn on the image and posted for you (the link on the image isn't tappable)")}
            </p>

            {/* ข้อความ + ลิงก์ */}
            <label className="block">
              <span className="mb-1 flex justify-between text-xs font-medium text-slate-600">{tt("ข้อความบนภาพ", "Text on image")} <span className="font-normal text-slate-400">{s.text.length}/{STORY_TEXT_MAX}</span></span>
              <input value={s.text} maxLength={STORY_TEXT_MAX} onChange={(e) => patch({ text: e.target.value })} placeholder={tt("เช่น ลด 20% วันนี้วันเดียว", "e.g. 20% off today only")}
                className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">{tt("ลิงก์", "Link")}</span>
              <select value={s.link_platform ?? (linkOpts[0]?.platform ?? "none")} disabled={busy} onChange={(e) => void changeLink(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm">
                {linkOpts.map((o) => <option key={o.platform} value={o.platform}>{tt("ร้าน", "Shop:")} {linkLabel(o.platform)}</option>)}
                <option value="none">{tt("ไม่ใส่ลิงก์", "No link")}</option>
              </select>
              {link && <span className="mt-0.5 block text-[11px] text-sky-700">{link}</span>}
              {!linkOpts.length && <span className="mt-0.5 block text-[11px] text-amber-700">{tt("สินค้าในโพสต์นี้ยังไม่มีลิงก์ร้าน", "The products in this post have no shop link yet")}</span>}
            </label>

            {!manual && <StoryStickerControls list={s.stickers ?? []} active={activeSticker} onActive={setActiveSticker} disabled={busy}
              onChange={(fn) => { setS((x) => ({ ...x, stickers: fn(x.stickers ?? []) })); setDirty(true); }} />}

            {/* รูป (เรียงลำดับ) */}
            <div>
              <div className="mb-1 text-xs font-medium text-slate-600">{tt("รูป / คลิป", "Images / clips")} <span className="font-normal text-slate-400">{tt(`(เลือกได้ 1-${STORY_MAX_IMAGES} · ลงเรียงตามเลข ห่างกันรูปละ 1 นาที)`, `(pick 1-${STORY_MAX_IMAGES} · posted in number order, 1 minute apart)`)}</span></div>
              {media.length === 0 ? (
                <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-4 text-center text-xs text-amber-700">{tt("ยังไม่มีรูปหรือคลิปในโพสต์นี้ — เพิ่มที่การ์ด \"รูป/วิดีโอ\" ก่อน", "No images or clips in this post yet — add them in the \"Images/Video\" card first")}</p>
              ) : (
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6">
                  {pickable.map((x) => {
                    const src = x.src ?? (x.key.startsWith("drive:") ? null : r2ImageUrl(x.key, 200));
                    const idx = s.keys.indexOf(x.key);
                    return (
                      <div key={x.key} className={`relative aspect-[9/16] overflow-hidden rounded-lg border-2 bg-slate-100 ${idx >= 0 ? "border-pink-500" : "border-transparent"}`}>
                        <button type="button" onClick={() => toggleKey(x.key)} title={x.label ?? ""} className="absolute inset-0">
                          {src && x.type !== "video"
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={src} alt="" className="h-full w-full object-cover" />
                            : <span className="flex h-full items-center justify-center text-[10px] text-slate-500">{x.type === "video" ? <><Icon value="i:movie" className="mr-0.5" />{tt("คลิป", "Clip")}</> : "Drive"}</span>}
                        </button>
                        {idx >= 0 && <span className="pointer-events-none absolute right-0.5 top-0.5 h-5 w-5 rounded-full bg-pink-600 text-center text-[11px] leading-5 text-white">{idx + 1}</span>}
                        {idx >= 0 && s.keys.length > 1 && (
                          <span className="absolute inset-x-0 bottom-0 flex justify-between bg-black/50">
                            <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} className="px-1 text-xs text-white disabled:opacity-30" aria-label={tt("เลื่อนขึ้นก่อน", "Move earlier")}>‹</button>
                            <button type="button" onClick={() => move(idx, 1)} disabled={idx === s.keys.length - 1} className="px-1 text-xs text-white disabled:opacity-30" aria-label={tt("เลื่อนไปหลัง", "Move later")}>›</button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* แพลตฟอร์ม */}
            <div className="space-y-1.5">
              {(Object.keys(LABEL) as Plat[]).map((p) => {
                const posted = status[`${p}_story`] === "posted";
                return (
                  <div key={p} className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${canPost[p] || manual ? "border-slate-200" : "border-slate-100 bg-slate-50 text-slate-400"}`}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={plats[p] && (canPost[p] || manual)} disabled={(!canPost[p] && !manual) || busy} onChange={(e) => setPlats((x) => ({ ...x, [p]: e.target.checked }))} />
                      <span className="font-medium">{LABEL[p]} Story</span>
                    </label>
                    {posted && <span className="rounded-full bg-emerald-100 px-2 py-px text-[11px] text-emerald-700">{tt("ลง Story แล้ว", "Story posted")}</span>}
                    {!canPost[p] && !manual && <span className="text-[11px]">{p === "instagram" ? tt("ยังไม่ได้เชื่อม IG กับเพจของแบรนด์นี้", "This brand's IG isn't linked to its page") : tt("ยังไม่ได้เชื่อมเพจของแบรนด์นี้", "This brand's page isn't connected")}</span>}
                    {manual && (
                      <button type="button" onClick={() => void markPosted(p)} disabled={busy}
                        className={`ml-auto h-7 rounded-md border px-2 text-xs ${posted ? "border-emerald-300 text-emerald-700" : "border-slate-200 hover:bg-slate-50"}`}>
                        {posted ? tt("✓ ลงแล้ว (กดยกเลิก)", "✓ Posted (press to undo)") : tt("ติ๊กว่าลงแล้ว", "Mark as posted")}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* เวลา */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5"><input type="radio" checked={when === "now"} onChange={() => setWhen("now")} /> {manual ? tt("ส่งให้เลย", "Send now") : tt("ลงเลย", "Post now")}</label>
              <label className="flex items-center gap-1.5"><input type="radio" checked={when === "later"} onChange={() => setWhen("later")} /> {tt("ตั้งเวลา", "Schedule")}</label>
              {when === "later" && <ERPDateTime24 value={runAt} onChange={setRunAt} />}
            </div>

            <p className="text-[11px] text-slate-400">
              {manual ? tt("โหมดกดเอง: ระบบไม่ได้ลงให้ — แค่เตือนพร้อมรูปและลิงก์", "Manual mode: nothing is posted for you — just a reminder with images and link") : tt("ลงแล้วระบบดึงกลับไม่ได้ ถ้าจะลบต้องลบในแอป Facebook / Instagram · Story อยู่ 24 ชม. · ตั้งเวลาแล้วยกเลิกได้ในการ์ดคิวโพสต์", "Once posted it can't be pulled back here — delete it in the Facebook / Instagram app · Stories last 24 h · scheduled ones can be cancelled in the queue card")}
            </p>
            {err && <p className="text-sm text-rose-600">{err}</p>}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
