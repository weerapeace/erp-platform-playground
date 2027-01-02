"use client";
/**
 * ใส่รูปในดราฟต์ก่อนลงจริง — วางแผนแบบ Mass (เจ้าของเลือก 2026-12-28 ข้อเสนอ 4, 5)
 *   PostPieces  ประเภทชิ้นงานต่อช่องทาง (เปลี่ยนได้) · PostPhotos  ช่องรูปของ 1 ใบ + เตือนสัดส่วน · MassPhotoBoard  รวมทุกใบ กรอง ขาดรูป/พร้อมลง
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ImageDropBox } from "@/components/upload-resize";
import { UploadProgress } from "@/components/upload-progress";
import { useT } from "@/components/i18n";
import { usePushToast, useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import { photosNeeded, photosReady, ratioIssues, thaiDateLabel, type MassPost } from "@/lib/marketing/mass-plan";
import { activePieces, findPiece, pieceName, ratioFits, type PieceType } from "@/lib/marketing/mass-pieces";
import { getLang } from "@/lib/lang";
import { BriefRefSlots } from "../content/brief-ref-slots";
import { platformMeta } from "../use-options";
import type { useMassPhotoUpload } from "./mass-plan-review-board";

export const MASS_POST_PHOTOS_MAX = 10;
export type PhotoUp = ReturnType<typeof useMassPhotoUpload>;
type Patch = (key: string, patch: Partial<MassPost>, recheck?: boolean) => void;

export function PostPieces({ p, types, labelOf, onPiece }: { p: MassPost; types: PieceType[]; labelOf: (c: string) => string; onPiece: (key: string, platform: string, piece: string) => void }) {
  const t = useT();
  return (
    <div className="space-y-1">
      {p.captions.map((c) => {
        const cur = findPiece(types, c.piece);
        const opts = activePieces(types).filter((x) => x.platform === c.platform);
        return (
          <label key={c.platform} className="flex items-center gap-1.5 text-xs text-slate-600">
            <PlatformIcon code={c.platform} iconKey={platformMeta(c.platform)?.icon_key ?? null} size={16} />
            <select value={c.piece ?? ""} onChange={(e) => onPiece(p.key, c.platform, e.target.value)} aria-label={t(`ประเภท ${labelOf(c.platform)}`, `${labelOf(c.platform)} type`)}
              className={`h-7 min-w-0 flex-1 rounded-md border bg-white px-1 ${c.piece ? "border-slate-200" : "border-amber-300"}`}>
              <option value="">{t(`${labelOf(c.platform)} · เลือกประเภท`, `${labelOf(c.platform)} · pick a type`)}</option>
              {cur && !opts.some((x) => x.id === cur.id) && <option value={cur.id}>{pieceName(cur)}</option>}
              {opts.map((x) => <option key={x.id} value={x.id}>{pieceName(x)}{x.ratios && ` · ${x.ratios}`}</option>)}
            </select>
          </label>
        );
      })}
    </div>
  );
}

export function PostPhotos({ p, types, labelOf, up, onPatch, compact }: { compact?: boolean; p: MassPost; types: PieceType[]; labelOf: (c: string) => string; up: PhotoUp; onPatch: Patch }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const photos = p.photos ?? [], need = photosNeeded(p, types), warn = ratioIssues(p, types, labelOf);
  const want = p.captions.map((c) => findPiece(types, c.piece)).filter((x): x is PieceType => !!x && !!x.ratios);
  const add = async (files: File[]) => {
    const room = MASS_POST_PHOTOS_MAX - photos.length;
    if (room <= 0) { toast.warning(t(`แนบได้ไม่เกิน ${MASS_POST_PHOTOS_MAX} รูปต่อโพสต์`, `Max ${MASS_POST_PHOTOS_MAX} photos per post`)); return; }
    setBusy(true);
    try {
      const got = (await up.upload(files, room)).filter((x) => !photos.some((y) => y.key === x.key));
      if (got.length) onPatch(p.key, { photos: [...photos, ...got] });
    } finally { setBusy(false); }
  };
  const remove = (key: string) => {
    onPatch(p.key, { photos: photos.filter((x) => x.key !== key) });
    toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => onPatch(p.key, { photos }));
  };
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
        {need ? <span className={photos.length >= need ? "text-emerald-700" : "text-amber-700"}>{photos.length >= need && <Icon name="done" />} {t(`รูป ${photos.length}/${need}`, `Images ${photos.length}/${need}`)}</span> : <span className="text-emerald-700">{t("ไม่ต้องมีรูป", "No image needed")}</span>}
        {want.length > 0 && <span>{t("ขนาด", "Size")} {[...new Set(want.map((x) => x.ratios))].join(" / ")}</span>}
      </div>
      {photos.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {photos.map((ph) => {
            const bad = want.length > 0 && !want.some((x) => ratioFits(x.ratios, ph));
            return (
              <span key={ph.key} className="relative" title={ph.w && ph.h ? `${ph.name} · ${ph.w}×${ph.h}` : ph.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r2ImageUrl(ph.key, 160) ?? ""} alt={ph.name} className={`h-16 w-16 rounded-md border object-cover ${bad ? "border-2 border-amber-400" : "border-slate-200"}`} />
                <button type="button" onClick={() => remove(ph.key)} aria-label={t("เอาออก", "Remove")} className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs text-slate-600 shadow">×</button>
              </span>
            );
          })}
        </div>
      )}
      {photos.length < MASS_POST_PHOTOS_MAX && <ImageDropBox compact={compact} rz={up.rz} onFiles={(fs) => void add(fs)} busy={busy} camera={false} title={t("ลากรูปมาวาง / เลือกรูป", "Drop or pick photos")} />}
      {busy && up.prog && <UploadProgress {...up.prog} />}
      {warn.map((x, i) => <div key={i} className="mt-1 text-[11px] text-amber-700"><Icon name="warning" /> {x.text}</div>)}
    </div>
  );
}

/** ไอเดียและรูปอ้างอิงที่ตามมาจากรายละเอียดของวัน — แก้ได้ · ลงปฏิทินแล้วอยู่ในบรีฟ/ช่อง Ref ของการ์ด */
export function PostIdea({ p, onPatch }: { p: MassPost; onPatch: Patch }) {
  const t = useT();
  const pushToast = usePushToast();
  const [open, setOpen] = useState(false);
  const refs = (p.refImages?.length ?? 0) + (p.refLinks?.length ?? 0);
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="block w-full rounded-lg bg-slate-50 px-2 py-1.5 text-left text-[11px] text-slate-600 hover:bg-slate-100">
      {p.ideaNote?.trim() ? <span className="line-clamp-2">{t("ไอเดีย", "Idea")}: {p.ideaNote}</span> : <span className="text-slate-500">{t("ใส่ไอเดีย / รูปอ้างอิง", "Add an idea / references")}</span>}
      {refs > 0 && <span className="text-amber-800"><Icon name="image" /> {t(`อ้างอิง ${refs}`, `${refs} references`)}</span>}
    </button>
  );
  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-2">
      <div className="flex items-center text-[11px] text-slate-600">{t("ไอเดีย", "Idea")}<button type="button" onClick={() => setOpen(false)} className="ml-auto h-6 px-1 text-violet-700 hover:underline">{t("ย่อ", "Collapse")}</button></div>
      <textarea value={p.ideaNote ?? ""} onChange={(e) => onPatch(p.key, { ideaNote: e.target.value })} rows={3} aria-label={t("ไอเดีย", "Idea")} className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs" />
      <BriefRefSlots title={t("รูปและลิงก์อ้างอิง", "Reference images and links")} images={p.refImages ?? []} links={p.refLinks ?? []} onImages={(refImages) => onPatch(p.key, { refImages })} onLinks={(refLinks) => onPatch(p.key, { refLinks })} onMessage={pushToast} />
    </div>
  );
}

const PAGE = 24;
export function MassPhotoBoard({ posts, types, labelOf, up, onPatch, onPiece, onRemove }: {
  posts: MassPost[]; types: PieceType[]; labelOf: (c: string) => string; up: PhotoUp; onPatch: Patch;
  onPiece: (key: string, platform: string, piece: string) => void; onRemove: (key: string) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<"all" | "need" | "ready">("all");
  const [show, setShow] = useState(PAGE);
  const sorted = [...posts].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const ready = sorted.filter((p) => photosReady(p, types)), need = sorted.filter((p) => !photosReady(p, types));
  const list = tab === "all" ? sorted : tab === "need" ? need : ready;
  return (
    <div className="space-y-2">
      <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as typeof tab); setShow(PAGE); }}
        items={[{ key: "all", label: t("ทั้งหมด", "All"), count: sorted.length }, { key: "need", label: t("ยังขาดรูป", "Missing images"), count: need.length }, { key: "ready", label: t("รูปครบ", "Images done"), count: ready.length }]} />
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">{t("ขนาดรูปที่อัป", "Upload size")} {up.rz.toggle}</div>
      <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.slice(0, show).map((p) => (
          <div key={p.key} className={`min-w-0 space-y-2 rounded-xl border p-2.5 ${p.include && !p.blocked ? "border-slate-200 bg-white" : "border-dashed border-slate-300 bg-slate-50 opacity-70"}`}>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <input type="checkbox" checked={p.include && !p.blocked} disabled={p.blocked} onChange={(e) => onPatch(p.key, { include: e.target.checked })} className="h-4 w-4 accent-violet-600" aria-label={t("ลงโพสต์นี้", "Include")} />
              <span>{getLang() === "en" ? p.date : thaiDateLabel(p.date)} {p.time}</span>
              {p.recurring && <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800">{t("ประจำ", "Regular")}</span>}
              <button type="button" onClick={() => onRemove(p.key)} aria-label={t("ลบใบนี้", "Delete")} className="ml-auto h-7 w-7 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:trash" /></button>
            </div>
            <input value={p.title} onChange={(e) => onPatch(p.key, { title: e.target.value }, true)} className="h-8 w-full rounded-lg border border-slate-200 px-2 text-sm font-medium" aria-label={t("หัวข้อ", "Title")} />
            <PostPieces p={p} types={types} labelOf={labelOf} onPiece={onPiece} />
            {p.captions[0]?.idea && <div className="line-clamp-2 text-[11px] text-slate-500" title={p.captions[0].idea}>{t("ไอเดีย", "Idea")}: {p.captions[0].idea}</div>}
            <PostIdea p={p} onPatch={onPatch} />
            <PostPhotos compact p={p} types={types} labelOf={labelOf} up={up} onPatch={onPatch} />
            {p.issues.filter((x) => x.level !== "info").map((x, i) => <div key={i} className={`text-[11px] ${x.level === "error" ? "text-red-600" : "text-amber-700"}`}>{x.text}</div>)}
          </div>
        ))}
      </div>
      {!list.length && <div className="py-8 text-center text-sm text-slate-500">{tab === "need" ? t("รูปครบทุกใบแล้ว", "Every post has its images") : t("ยังไม่มีใบในกลุ่มนี้", "Nothing here yet")}</div>}
      {list.length > show && <button type="button" onClick={() => setShow((n) => n + PAGE)} className="h-9 w-full rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t(`ดูเพิ่ม (เหลือ ${list.length - show})`, `Show more (${list.length - show} left)`)}</button>}
    </div>
  );
}
