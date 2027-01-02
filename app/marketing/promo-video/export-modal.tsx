"use client";
/**
 * หน้าต่างส่งออกวิดีโอ — อัดจากผืนภาพในเบราว์เซอร์ (ตัววาดเดียวกับจอตัวอย่าง)
 *   ระยะ 3: ติ๊กหลายขนาดพร้อมกัน · ปลายทาง = ดาวน์โหลด และ/หรือ อัลบั้มคอนเทนต์ (อัปเบื้องหลังด้วยของกลาง startAlbumUploadTask)
 *           → อัปเสร็จ "สร้างโพสต์ + ตั้งเวลา" = ป๊อปสร้างโพสต์กลาง (ContentCreateModal) แล้วเปิดลิ้นชักโพสต์ (คิวโพสต์ FB/IG + ตั้งเวลา อยู่ในนั้น)
 *   ระยะ 5: ตรวจก่อนส่งออก = ระบบตรวจเอง (ราคา/สต๊อก/พื้นที่ปลอดภัย/PNG) + ให้ AI ดูภาพ 3-4 เฟรม
 *   ระยะ 6: มีเพลง = รวมเสียงเข้าไฟล์
 *   อัดตามเวลาจริง ใช้เวลาเท่าความยาวคลิป × จำนวนขนาด · ต้องเปิดหน้านี้ไว้จนเสร็จ
 *   2026-12-16: ความคมชัด HD (×1.5 = 1080) · "ชุดสำหรับ CapCut" ZIP เดียว (คลิปเต็ม · ทีละฉาก · ไม่มีตัวหนังสือ · PNG สินค้า · ไฟล์บอกเวลา) — lib/promo-video/capcut-pack.ts
 */
import { tr } from "@/lib/lang";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { AlbumSelect } from "@/components/album-picker";
import { createContentAlbum, getContentAlbum, listContentAlbums, startAlbumUploadTask, type ContentAlbum } from "@/components/asset-library/contents/data";
import type { ContentCreatePreset, ContentCreatedResult } from "@/app/tasks/content/content-create-modal";
import { listBrands, type BrandOption } from "@/app/tasks/data";
import { ASPECT_SIZE, drawVideoFrame, sceneTiming, videoDuration, videoSpans, type PromoScene } from "@/lib/promo-video/render";
import { buildZip, type ZipEntry } from "@/lib/zip";
import { QUALITY_SCALE, packReadme, productFileName, qualityBitrate, sceneAlone, sceneFileName, scaledSize, withoutText, type ExportQuality } from "@/lib/promo-video/capcut-pack";
import { canRecordVideo, downloadBlob, loadMusic, loadPromoImage, pickVideoMime, recordCanvas } from "@/lib/promo-video/media";
import { elementImageKeys, elementLoadWidth, preloadElementImages } from "@/lib/promo-video/elements";
import { buildSoundtrack } from "@/lib/promo-video/sfx";
import { renderPromoCover, renderPromoGif } from "@/lib/promo-video/gif";
import { CheckPanel, type PromoCheck } from "./check-panel";
import { CaptionBox } from "./panels";
import { PROMO_ASPECTS, type PromoAspect, type PromoMusic, type PromoTexts } from "@/lib/promo-video/types";

const ContentCreateModal = dynamic(() => import("@/app/tasks/content/content-create-modal").then((m) => m.ContentCreateModal), { ssr: false });
const ContentDrawer = dynamic(() => import("@/app/tasks/content/content-drawer").then((m) => m.ContentDrawer), { ssr: false });

const btnLine = "h-9 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-9 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "promo-video";
const ASPECT_LABEL: Record<PromoAspect, [string, string]> = { "9:16": ["TikTok / Reels", "TikTok / Reels"], "4:5": ["ฟีด IG / FB", "IG / FB feed"], "1:1": ["สี่เหลี่ยม", "Square"], "16:9": ["แนวนอน YouTube", "Landscape"] };

export type ExportFile = { aspect: PromoAspect; file: File };
/** อัดคลิป 1 ขนาด (ใช้ร่วมกับส่งออกทีละหลายงาน) */
export async function recordPromo(canvas: HTMLCanvasElement, scenes: PromoScene[], aspect: PromoAspect, name: string, music: PromoMusic | null | undefined,
  opts: { onProgress?: (p: number) => void; signal?: AbortSignal; quality?: ExportQuality; fileName?: string } = {}): Promise<ExportFile> {
  const [W, H] = ASPECT_SIZE[aspect];
  const q = opts.quality ?? "std"; const k = QUALITY_SCALE[q];
  const [CW, CH] = scaledSize(W, H, q);
  canvas.width = CW; canvas.height = CH;
  const ctx = canvas.getContext("2d"); if (!ctx) throw new Error(tr("เบราว์เซอร์นี้วาดภาพไม่ได้", "This browser cannot draw the video"));
  await preloadElementImages(scenes.flatMap((s) => elementImageKeys(s.elements)), (k) => loadPromoImage(k, elementLoadWidth(k)));   // รูปของชิ้นอิสระ (ทำหลายคลิปยังไม่ได้โหลด)
  const buffer = music?.key ? await loadMusic(music.key).catch(() => null) : null;
  const sfx = scenes[0]?.options.sfx;
  // มีเสียงประกอบท่า → ผสมเพลง + เสียงประกอบเป็นก้อนเดียวก่อนอัด (เหมือนที่ได้ยินในจอตัวอย่าง)
  const mixed = sfx?.on ? await buildSoundtrack(scenes, buffer && music ? { buffer, offset: music.offset, volume: music.volume } : null, sfx).catch(() => null) : null;
  const audio = mixed ? { buffer: mixed, offset: 0, volume: 1 } : buffer && music ? { buffer, offset: music.offset, volume: music.volume } : null;
  // HD = วาดผังเดิม (720) แล้วขยายทั้งผืน → หน้าตาเหมือนจอตัวอย่างทุกอย่าง แต่คมขึ้น
  const out = await recordCanvas(canvas, videoDuration(scenes), (tt) => { ctx.setTransform(k, 0, 0, k, 0, 0); drawVideoFrame(ctx, W, H, tt, scenes); },
    { onProgress: opts.onProgress, signal: opts.signal, audio, bitrate: qualityBitrate(q) });
  const fname = opts.fileName ? `${opts.fileName}.${out.ext}` : `${safeName(name)}-${aspect.replace(":", "x")}${q === "hd" ? "-hd" : ""}.${out.ext}`;
  return { aspect, file: new File([out.blob], fname, { type: out.blob.type }) };
}

type Phase = "idle" | "rec" | "done";
export function ExportModal({ open, onClose, scenes, aspect, name, loading, sizes, onSizes, albumId, onAlbum, autoAlbum, onAutoAlbum, music, checks, texts, aiItems, brandId, caption, onCaption, canEdit, products = [], startPack = false }: {
  open: boolean; onClose: () => void; scenes: PromoScene[]; aspect: PromoAspect; name: string; loading: boolean;
  /** รูปสินค้าสำหรับชุด CapCut (key = รูปตัดพื้นถ้ามี) */
  products?: { code: string; key: string | null }[];
  /** เปิดมาที่ส่วน "ชุดสำหรับ CapCut" (จากโหมดด่วน) */
  startPack?: boolean;
  sizes: PromoAspect[]; onSizes: (s: PromoAspect[]) => void;
  albumId: string | null; onAlbum: (id: string | null) => void; autoAlbum: boolean; onAutoAlbum: (v: boolean) => void;
  music: PromoMusic | null | undefined; checks: PromoCheck[]; texts: PromoTexts; aiItems: { code: string; name: string; price?: number | null }[];
  brandId: string | null; caption: string; onCaption: (c: string) => void; canEdit: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canAlbum = can("assets.upload");
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState<{ i: number; n: number; p: number }>({ i: 0, n: 0, p: 0 });
  const [files, setFiles] = useState<ExportFile[]>([]);
  const [download, setDownload] = useState(true);
  const [albums, setAlbums] = useState<ContentAlbum[]>([]);
  const [uploaded, setUploaded] = useState<"no" | "uploading" | "done">("no");
  const [queue, setQueue] = useState(false);
  const [postAt, setPostAt] = useState("");
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [postPreset, setPostPreset] = useState<ContentCreatePreset | null>(null);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const queueRef = useRef(false);
  useEffect(() => { queueRef.current = queue && can("tasks.edit"); }, [queue, can]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const packRef = useRef<HTMLDivElement>(null);
  const [quality, setQuality] = useState<ExportQuality>("hd");
  const [pack, setPack] = useState({ full: true, perScene: true, noText: true, png: true, music: false });
  const [packing, setPacking] = useState<{ label: string; i: number; n: number; p: number } | null>(null);
  const duration = videoDuration(scenes);
  const hasItems = scenes.some((s) => s.items.length > 0);
  const supported = typeof window !== "undefined" && canRecordVideo();
  const willMp4 = typeof window !== "undefined" && pickVideoMime(!!music).includes("mp4");
  const pick = sizes.length ? sizes : [aspect];
  const toAlbum = canAlbum && autoAlbum && !!albumId;
  const albumName = albums.find((a) => a.id === albumId)?.name ?? "";

  useEffect(() => {
    if (!open) return;
    setPhase("idle"); setStep({ i: 0, n: 0, p: 0 }); setFiles([]); setUploaded("no");
    if (canAlbum) listContentAlbums().then(setAlbums).catch(() => {});
    if (startPack) setTimeout(() => packRef.current?.scrollIntoView({ block: "center" }), 150);
  }, [open, canAlbum, startPack]);

  const toggleSize = (a: PromoAspect) => onSizes(pick.includes(a) ? (pick.length > 1 ? pick.filter((x) => x !== a) : pick) : PROMO_ASPECTS.filter((x) => x === a || pick.includes(x)));

  const sendToAlbum = (list: ExportFile[]) => {
    if (!albumId) return;
    setUploaded("uploading");
    startAlbumUploadTask({ albumId, albumName: albumName || name, files: list.map((f) => f.file), existingKeys: [], onEnd: () => { setUploaded("done"); if (queueRef.current) void openPost(list); } });
  };

  const start = async () => {
    const c = canvasRef.current; if (!c) return;
    abort.current = new AbortController();
    setPhase("rec"); setFiles([]);
    const done: ExportFile[] = [];
    try {
      for (let i = 0; i < pick.length; i++) {
        setStep({ i, n: pick.length, p: 0 });
        const f = await recordPromo(c, scenes, pick[i], name, music, { onProgress: (p) => setStep({ i, n: pick.length, p }), signal: abort.current.signal, quality });
        done.push(f);
        if (download) downloadBlob(f.file, f.file.name);
      }
      setFiles(done); setPhase("done");
      if (toAlbum) sendToAlbum(done);
    } catch (e) {
      setFiles(done); setPhase(done.length ? "done" : "idle");
      if ((e as Error).name !== "AbortError") toast.error(t("ส่งออกไม่สำเร็จ", "Export failed"), { details: (e as Error).message });
    }
  };

  const openPost = async (made: ExportFile[] = files) => {
    if (!albumId) return;
    try {
      if (!brands.length) setBrands(await listBrands().catch(() => []));
      const al = await getContentAlbum(albumId, true);
      const names = new Set(made.map((f) => f.file.name));
      const ids = al.files.filter((f) => names.has(f.file_name)).map((f) => f.id);
      if (!ids.length) { toast.error(t("ยังไม่เห็นไฟล์ในอัลบั้ม — รออัปเสร็จสักครู่แล้วลองใหม่", "Files aren't in the album yet — wait a moment and retry")); return; }
      const vertical = made.some((f) => f.aspect === "9:16");
      setPostPreset({
        title: name, platforms: ["facebook", "instagram"], post_types: ["video"],
        platform_formats: vertical ? { facebook: "reels", instagram: "reels" } : { facebook: "video", instagram: "video" },
        album: { id: al.id, name: al.name, asset_ids: ids, caption: caption || al.caption_draft },
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  /* ชุดสำหรับ CapCut — อัดทีละไฟล์ (ตามเวลาจริง) แล้วรวมเป็น ZIP เดียว · ขนาดแรกที่ติ๊ก */
  const packJobs = () => {
    const jobs: { label: string; path: string; scenes: PromoScene[] }[] = [];
    if (pack.full) jobs.push({ label: t("คลิปเต็ม", "Full clip"), path: "full", scenes });
    if (pack.noText) jobs.push({ label: t("คลิปไม่มีตัวหนังสือ", "Clip without text"), path: "no-text/full", scenes: withoutText(scenes) });
    if (pack.perScene && scenes.length > 1) scenes.forEach((sc, i) => jobs.push({ label: t(`ฉาก ${i + 1}`, `Scene ${i + 1}`), path: `scenes/${sceneFileName(i, "x").replace(/\.x$/, "")}`, scenes: sceneAlone(sc) }));
    return jobs;
  };
  const packSeconds = packJobs().reduce((s, j) => s + videoDuration(j.scenes), 0);
  const makePack = async () => {
    const c = canvasRef.current; if (!c) return;
    abort.current = new AbortController();
    const jobs = packJobs(); const entries: ZipEntry[] = [];
    const n = jobs.length + (pack.png && products.length ? 1 : 0);
    try {
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        setPacking({ label: j.label, i, n, p: 0 });
        const f = await recordPromo(c, j.scenes, pick[0], name, pack.music ? music : null, { quality, signal: abort.current.signal, fileName: "x", onProgress: (p) => setPacking({ label: j.label, i, n, p }) });
        const ext = f.file.name.split(".").pop() || "mp4";
        entries.push({ name: `${j.path}.${ext}`, data: new Uint8Array(await f.file.arrayBuffer()) });
      }
      if (pack.png && products.length) {
        setPacking({ label: t("รูปสินค้า PNG", "Product PNGs"), i: jobs.length, n, p: 0 });
        for (let i = 0; i < products.length; i++) {
          const r = await loadPromoImage(products[i].key, 1600).catch(() => null);
          if (!r?.img) continue;
          const cv = document.createElement("canvas"); cv.width = r.img.naturalWidth; cv.height = r.img.naturalHeight;
          cv.getContext("2d")?.drawImage(r.img, 0, 0);
          const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
          if (blob) entries.push({ name: `products/${productFileName(products[i].code, i)}`, data: new Uint8Array(await blob.arrayBuffer()) });
          setPacking({ label: t("รูปสินค้า PNG", "Product PNGs"), i: jobs.length, n, p: (i + 1) / products.length });
        }
      }
      const readme = packReadme(name, scenes, videoSpans(scenes), entries.map((e) => e.name));
      entries.push({ name: "อ่านก่อน-README.txt", data: new TextEncoder().encode("﻿" + readme) });
      const zip = buildZip(entries);
      downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `${safeName(name)}-capcut-${pick[0].replace(":", "x")}.zip`);
      toast.success(t(`ได้ชุด CapCut แล้ว ${entries.length} ไฟล์ (${(zip.length / 1048576).toFixed(1)} MB)`, `CapCut pack ready: ${entries.length} files (${(zip.length / 1048576).toFixed(1)} MB)`));
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error(t("ทำชุด CapCut ไม่สำเร็จ", "Couldn't make the CapCut pack"), { details: (e as Error).message });
    } finally { setPacking(null); }
  };

  const close = () => { abort.current?.abort(); onClose(); };
  const pct = Math.round(((step.i + step.p) / Math.max(1, step.n)) * 100);
  const say = (type: string, m: string) => (type === "error" ? toast.error(m) : toast.success(m));
  const [autoPost, setAutoPost] = useState<{ platforms: string[]; at: string | null } | null>(null);

  /* GIF + รูปปก (ข้อเสนอข้อ 10) — ขนาดแรกที่ติ๊ก · ดาวน์โหลด + เข้าอัลบั้มที่ผูกไว้ (ถ้ามีสิทธิ์และผูกอัลบั้มแล้ว) */
  const [extra, setExtra] = useState<{ kind: "gif" | "cover"; p: number } | null>(null);
  const extraAbort = useRef<AbortController | null>(null);
  const extraOut = (blob: Blob, ext: "gif" | "jpg") => {
    const file = new File([blob], `${safeName(name)}-${pick[0].replace(":", "x")}${ext === "jpg" ? "-cover" : ""}.${ext}`, { type: blob.type });
    downloadBlob(file, file.name);
    if (canAlbum && albumId) startAlbumUploadTask({ albumId, albumName: albumName || name, files: [file], existingKeys: [], onEnd: () => {} });
    toast.success(canAlbum && albumId
      ? t(`ได้ ${ext.toUpperCase()} แล้ว (${(file.size / 1048576).toFixed(1)} MB) · ดาวน์โหลด + ส่งเข้าอัลบั้ม “${albumName || name}”`, `${ext.toUpperCase()} ready (${(file.size / 1048576).toFixed(1)} MB) · downloaded + sent to “${albumName || name}”`)
      : t(`ได้ ${ext.toUpperCase()} แล้ว (${(file.size / 1048576).toFixed(1)} MB) · ดาวน์โหลดแล้ว`, `${ext.toUpperCase()} ready (${(file.size / 1048576).toFixed(1)} MB) · downloaded`));
  };
  const makeGif = async () => {
    extraAbort.current = new AbortController(); setExtra({ kind: "gif", p: 0 });
    try { extraOut(await renderPromoGif(scenes, pick[0], { onProgress: (p) => setExtra({ kind: "gif", p }), signal: extraAbort.current.signal }), "gif"); }
    catch (e) { if ((e as Error).name !== "AbortError") toast.error(t("ทำ GIF ไม่สำเร็จ", "Couldn't make the GIF"), { details: (e as Error).message }); }
    finally { setExtra(null); }
  };
  const makeCover = async () => {
    setExtra({ kind: "cover", p: 0 });
    const s0 = scenes[0];
    const tm = s0 ? sceneTiming(s0.engine, s0.items.length, s0.timing, s0.duration) : null;
    const at = tm ? Math.min(tm.end - 0.1, Math.max(tm.price, ...tm.items, tm.title) + 0.9) : 1;
    try { extraOut(await renderPromoCover(scenes, pick[0], at), "jpg"); }
    catch (e) { toast.error(t("ทำรูปปกไม่สำเร็จ", "Couldn't make the cover"), { details: (e as Error).message }); }
    finally { setExtra(null); }
  };

  return (
    <>
      <ERPModal open={open && !postPreset && !drawerId} onClose={close} title={t("ส่งออกวิดีโอ", "Export video")} size="md" closeOnBackdrop={phase !== "rec" && !packing}
        footer={phase === "rec" || packing
          ? <button className={btnLine} onClick={() => abort.current?.abort()}>{t("ยกเลิก", "Cancel")}</button>
          : <><button className={btnLine} onClick={close}>{t("ปิด", "Close")}</button>
            <button className={btnMain} onClick={start} disabled={!supported || loading || !hasItems || (!download && !toAlbum) || !!packing}>
              <Icon name="download" /> {phase === "done" ? t("ส่งออกอีกครั้ง", "Export again") : t(`เริ่มส่งออก (ได้ ${pick.length} ไฟล์)`, `Export (${pick.length} file${pick.length > 1 ? "s" : ""})`)}</button></>}>
        <div className="space-y-3 text-[13px] text-[var(--ui-text)]">
          <div>
            <div className="mb-1 text-[12px] font-semibold text-[var(--ui-text-2)]">{t("ขนาดคลิป (ทำพร้อมกันได้)", "Clip sizes (made together)")}</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {PROMO_ASPECTS.map((a) => {
                const on = pick.includes(a); const [W, H] = ASPECT_SIZE[a];
                return (
                  <button key={a} disabled={phase === "rec"} onClick={() => toggleSize(a)}
                    className={`rounded-lg border p-2 text-left ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]" : "border-[var(--ui-border-soft)] bg-[var(--ui-panel)]"}`}>
                    <div className="flex items-center gap-1 font-semibold">{on && <Icon name="check" size={12} />}{a}</div>
                    <div className="text-[11px] text-[var(--ui-text-3)]">{t(...ASPECT_LABEL[a])} · {scaledSize(W, H, quality).join("×")}</div>
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="text-[var(--ui-text-2)]">{t("ความคมชัด", "Quality")}</span>
              {(["hd", "std"] as const).map((q) => (
                <button key={q} disabled={phase === "rec" || !!packing} onClick={() => setQuality(q)}
                  className={`rounded-md border px-2 py-0.5 ${quality === q ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] font-semibold" : "border-[var(--ui-border-soft)]"}`}>
                  {q === "hd" ? t("HD 1080 (แนะนำ · ใช้ต่อใน CapCut)", "HD 1080 (best for CapCut)") : t("มาตรฐาน 720 (ไฟล์เล็ก · เครื่องช้า)", "Standard 720 (smaller · slow PCs)")}
                </button>
              ))}
            </div>
            <div className="mt-1 text-[11.5px] text-[var(--ui-text-3)]">{t(`ยาว ${duration.toFixed(1)} วิ · ${scenes.length} ฉาก · ไฟล์ ${willMp4 ? "MP4" : "WebM"}${music ? " + เพลง" : ""} · ใช้เวลาประมาณ ${Math.ceil(duration * pick.length)} วิ`, `${duration.toFixed(1)} s · ${scenes.length} scenes · ${willMp4 ? "MP4" : "WebM"}${music ? " + music" : ""} · about ${Math.ceil(duration * pick.length)} s to make`)}</div>
          </div>

          <div ref={packRef} className={`space-y-1.5 rounded-lg border p-2.5 ${startPack ? "border-[var(--ui-accent)]" : "border-[var(--ui-border-soft)]"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-[12px] font-semibold text-[var(--ui-text-2)]">{t("ชุดสำหรับ CapCut (ZIP เดียว)", "CapCut pack (one ZIP)")}</div>
              <span className="text-[11.5px] text-[var(--ui-text-3)]">{t(`ขนาด ${pick[0]} · ${quality === "hd" ? "HD 1080" : "720"} · ใช้เวลาประมาณ ${Math.ceil(packSeconds)} วิ`, `${pick[0]} · ${quality === "hd" ? "HD 1080" : "720"} · about ${Math.ceil(packSeconds)} s`)}</span>
            </div>
            <div className="grid gap-1 sm:grid-cols-2">
              {([
                ["full", t("คลิปเต็ม", "Full clip")],
                ["perScene", t("แยกไฟล์ทีละฉาก", "One file per scene")],
                ["noText", t("คลิปไม่มีตัวหนังสือ (ไปพิมพ์ใน CapCut)", "Clip without text (type it in CapCut)")],
                ["png", t("รูปสินค้า PNG (พื้นใสถ้าตัดพื้นแล้ว)", "Product PNGs (transparent if cut out)")],
                ["music", t("ใส่เพลงในคลิป (ปิด = ไปใส่ใน CapCut)", "Keep music (off = add it in CapCut)")],
              ] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={pack[k]} disabled={!!packing} onChange={(e) => setPack((v) => ({ ...v, [k]: e.target.checked }))} />{label}</label>
              ))}
            </div>
            <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("ในชุดมีไฟล์ \"อ่านก่อน\" บอกเวลาแต่ละฉาก + ข้อความทั้งหมด ก๊อปไปวางใน CapCut ได้", "Includes a README with each scene's timing and all the text, ready to paste into CapCut")}</div>
            {packing
              ? <div>
                  <div className="mb-1 text-[var(--ui-text-2)]">{t(`กำลังทำ ${packing.label} (${packing.i + 1}/${packing.n}) — ห้ามปิดหน้านี้`, `Making ${packing.label} (${packing.i + 1}/${packing.n}) — keep this page open`)} {Math.round(((packing.i + packing.p) / Math.max(1, packing.n)) * 100)}%</div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--ui-raised)]"><div className="h-full bg-[var(--ui-accent)] transition-[width]" style={{ width: `${Math.round(((packing.i + packing.p) / Math.max(1, packing.n)) * 100)}%` }} /></div>
                </div>
              : <button className={startPack ? btnMain : btnLine} disabled={!supported || loading || !hasItems || phase === "rec" || (!pack.full && !pack.noText && !(pack.perScene && scenes.length > 1) && !pack.png)} onClick={() => void makePack()}>
                  <Icon name="download" /> {t("ทำชุด CapCut (ZIP)", "Make CapCut pack (ZIP)")}</button>}
          </div>

          <div className="space-y-1.5 rounded-lg border border-[var(--ui-border-soft)] p-2.5">
            <div className="text-[12px] font-semibold text-[var(--ui-text-2)]">{t("ส่งไปที่", "Send to")}</div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={download} onChange={(e) => setDownload(e.target.checked)} />{t("ดาวน์โหลดลงเครื่อง", "Download to this device")}</label>
            {canAlbum ? (
              <>
                <label className="flex items-center gap-2"><input type="checkbox" checked={autoAlbum} onChange={(e) => onAutoAlbum(e.target.checked)} />{t("เข้าอัลบั้มคอนเทนต์อัตโนมัติ (เก็บใน Google Drive ของอัลบั้ม)", "Add to a content album automatically (stored in the album's Google Drive)")}</label>
                {autoAlbum && (
                  <AlbumSelect albums={albums.map((a) => ({ id: a.id, name: a.name, group: a.brand_name }))} value={albumId ?? ""} onChange={(id) => onAlbum(id || null)}
                    noneLabel={t("— เลือกอัลบั้ม —", "— Pick an album —")} createPermission="assets.upload"
                    onCreate={async (nm) => { const a = await createContentAlbum({ name: nm }); setAlbums((l) => [a, ...l]); return a.id; }} />
                )}
                {autoAlbum && !albumId && <div className="text-[11.5px] text-[var(--ui-warn-text)]">{t("เลือกหรือสร้างอัลบั้มก่อน — งานนี้จะจำอัลบั้มไว้ ครั้งหน้าเข้าอัตโนมัติ", "Pick or create an album — this project remembers it next time")}</div>}
              </>
            ) : <div className="text-[11.5px] text-[var(--ui-muted)]">{t("ส่งเข้าอัลบั้มต้องมีสิทธิ์อัปไฟล์คลัง (assets.upload)", "Sending to an album needs the assets.upload permission")}</div>}
            {canAlbum && can("tasks.edit") && (
              <>
                <label className={`flex items-center gap-2 ${toAlbum ? "" : "opacity-50"}`}><input type="checkbox" disabled={!toAlbum} checked={queue && toAlbum} onChange={(e) => setQueue(e.target.checked)} />{t("คิวโพสต์ Facebook / Instagram (สร้างโพสต์จากไฟล์ในอัลบั้ม)", "Facebook / Instagram post queue (post from the album files)")}</label>
                {queue && toAlbum && (
                  <label className="flex flex-wrap items-center gap-2 pl-6 text-[12.5px]">{t("ตั้งเวลาโพสต์", "Post time")}
                    <input type="datetime-local" value={postAt} onChange={(e) => setPostAt(e.target.value)} className="h-8 rounded-md border border-[var(--ui-border)] px-2" />
                    <span className="text-[11.5px] text-[var(--ui-muted)]">{t("ว่าง = ตั้งในหน้าสร้างโพสต์ · ลงปฏิทินคอนเทนต์", "Empty = set it in the post form · goes to the content calendar")}</span>
                  </label>
                )}
              </>
            )}
          </div>

          <div className="rounded-lg border border-[var(--ui-border-soft)] p-2.5">
            <CaptionBox brandId={brandId} caption={caption} texts={texts} items={aiItems} canEdit={canEdit} onCaption={onCaption} />
          </div>

          <div className="space-y-1.5 rounded-lg border border-[var(--ui-border-soft)] p-2.5">
            <div className="text-[12px] font-semibold text-[var(--ui-text-2)]">{t("ตรวจก่อนส่งออก", "Check before export")}</div>
            <CheckPanel compact checks={checks} scenes={scenes} aspect={aspect} texts={texts} aiItems={aiItems} brandId={brandId} />
          </div>

          {!supported && <div className="rounded-lg bg-[var(--ui-danger-bg)] p-2 text-[var(--ui-danger-text)]">{t("เบราว์เซอร์นี้อัดวิดีโอไม่ได้ ลองเปิดด้วย Chrome หรือ Edge", "This browser can't record video. Try Chrome or Edge.")}</div>}
          {loading && <div className="text-[var(--ui-text-3)]">{t("รอรูปสินค้าโหลดให้ครบก่อน…", "Waiting for product photos to load…")}</div>}
          {phase === "rec" && (
            <div>
              <div className="mb-1 text-[var(--ui-text-2)]">{t(`กำลังอัดขนาด ${pick[step.i]} (${step.i + 1}/${step.n}) — ห้ามปิดหน้านี้`, `Recording ${pick[step.i]} (${step.i + 1}/${step.n}) — keep this page open`)} {pct}%</div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--ui-raised)]"><div className="h-full bg-[var(--ui-accent)] transition-[width]" style={{ width: `${pct}%` }} /></div>
            </div>
          )}
          {phase === "done" && files.length > 0 && (
            <div className="space-y-2 rounded-lg bg-[var(--ui-ok-bg)] p-2.5 text-[var(--ui-ok-text)]">
              <div>{t(`เสร็จ ${files.length} ไฟล์`, `${files.length} file(s) done`)} · {files.map((f) => `${f.aspect} (${(f.file.size / 1048576).toFixed(1)} MB)`).join(" · ")}</div>
              {!download && <div className="flex flex-wrap gap-1.5">{files.map((f) => <button key={f.aspect} className={btnLine + " h-8"} onClick={() => downloadBlob(f.file, f.file.name)}><Icon name="download" /> {f.aspect}</button>)}</div>}
              {toAlbum && uploaded === "uploading" && <div className="text-[var(--ui-text-2)]">{t("กำลังอัปเข้าอัลบั้ม (ดูความคืบหน้ามุมขวาล่าง · ปิดหน้าต่างนี้ได้)", "Uploading to the album (progress at bottom right · you can close this)")}</div>}
              {!toAlbum && canAlbum && albumId && uploaded === "no" && <button className={btnLine + " h-8"} onClick={() => sendToAlbum(files)}>{t("ส่งเข้าอัลบั้มที่ผูกไว้", "Send to the linked album")}</button>}
              {uploaded === "done" && can("tasks.edit") && (
                <button className={btnMain} onClick={() => void openPost()}><Icon name="plus" /> {t("สร้างโพสต์ + ตั้งเวลาโพสต์ FB/IG", "Create post + schedule FB/IG")}</button>
              )}
            </div>
          )}
          <div className="space-y-1.5 rounded-lg border border-[var(--ui-border-soft)] p-2.5">
            <div className="text-[12px] font-semibold text-[var(--ui-text-2)]">{t("ไฟล์อื่น", "Other files")} <span className="font-normal text-[var(--ui-text-3)]">· {pick[0]}{canAlbum && albumId ? t(" · เข้าอัลบั้มที่ผูกไว้ด้วย", " · also goes to the linked album") : ""}</span></div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button className={btnLine + " h-8"} disabled={!!extra || phase === "rec" || loading || !hasItems} onClick={() => void makeGif()} title={t("ภาพเคลื่อนไหวไม่มีเสียง ด้านยาว 480px · ใช้ในแชต/เว็บ", "Silent animation, 480px long side · for chat/web")}>{t("ทำ GIF", "Make GIF")}</button>
              <button className={btnLine + " h-8"} disabled={!!extra || phase === "rec" || loading || !hasItems} onClick={() => void makeCover()} title={t("ภาพนิ่งจากฉากแรกตอนของเข้าครบ", "A still from the first scene once everything is in")}>{t("บันทึกรูปปก (JPG)", "Save cover (JPG)")}</button>
              {extra?.kind === "gif" && <>
                <span className="text-[12px] text-[var(--ui-text-2)]">{t("กำลังทำ GIF…", "Making GIF…")} {Math.round(extra.p * 100)}%</span>
                <button className={btnLine + " h-8"} onClick={() => extraAbort.current?.abort()}>{t("ยกเลิก", "Cancel")}</button>
              </>}
            </div>
          </div>
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </ERPModal>
      {postPreset && (
        <ContentCreateModal open onClose={() => setPostPreset(null)} preset={postPreset} brands={brands} campaigns={[]} defaultBrandId={brandId} defaultDate={postAt || null} pushToast={say}
          onCreated={(r: ContentCreatedResult) => { setPostPreset(null); if (r.plan) return; setAutoPost(queue ? { platforms: r.platforms, at: r.scheduled_at ?? (postAt || null) } : null); setDrawerId(r.id); toast.success(t("สร้างโพสต์แล้ว — ตั้งคิวโพสต์/เวลาในลิ้นชักนี้", "Post created — set the queue/time in this drawer")); }} />
      )}
      {drawerId && <ContentDrawer contentId={drawerId} brands={brands} autoPost={autoPost} onClose={() => setDrawerId(null)} onChanged={() => {}} onDeleted={() => setDrawerId(null)} pushToast={say} />}
    </>
  );
}
