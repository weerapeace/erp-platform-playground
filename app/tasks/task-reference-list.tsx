"use client";

/**
 * 🎬 แท็บ Reference ในกระดานบรีฟของงาน (เจ้าของเลือก 2026-11-30 · 2A 2B 2C)
 *  • รายการคลิป/รูปที่วางบนกระดานบรีฟ (จัดตามกรอบบนกระดาน) + ช่องติ๊กเสร็จ + นับ 2/4
 *  • กดรายการ → ดูคลิป: PC = เล่นข้าง ๆ รายการ · มือถือ = แผ่นล่าง · รูป = เต็มจอ (ของกลาง ImageLightbox)
 *  • ช่องวางลิงก์ → วางกล่องคลิปบนกระดานบรีฟให้ด้วย (ต้องมีสิทธิ์แก้งาน)
 *  • ติ๊ก/ยกเลิก มีปุ่มย้อนกลับในแจ้งผล · เก็บที่ตัวคลิปบนกระดาน (API /api/creative-tasks/[id]/references · ลงประวัติ)
 * ของกลาง: VideoSegmentPlayer · ImageLightbox · BottomSheet · state-views · toast · lib/task-references
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { VideoSegmentPlayer } from "@/components/video-segment";
import { ImageLightbox } from "@/components/image-lightbox";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useMediaQuery } from "@/lib/use-media-query";
import { parseShotLink, youtubeThumb, SHOT_PLATFORMS } from "@/lib/video-shot";
import { fetchSocialInfo } from "@/components/canvas-sketch/social-embed-frame";
import { parseSocialLink, socialEmbedSize } from "@/lib/social-embed";
import type { ShootAlbum, ShootItem } from "@/lib/campaign-shoot";
import type { RefMark } from "@/lib/task-references";

type RefData = { albums: ShootAlbum[]; marks: Record<string, RefMark>; total: number; done: number; can_edit?: boolean };

const pinCache = new Map<string, Promise<string | null>>();
const pinImage = (url: string) => {
  let p = pinCache.get(url);
  if (!p) { p = apiFetch(`/api/social-embed?url=${encodeURIComponent(url)}`).then((r) => r.json()).then((j) => (j?.data?.image as string | null) ?? null).catch(() => null); pinCache.set(url, p); }
  return p;
};
const thumbOf = (url: string) => (url.includes("?") ? `${url}&w=240` : `${url}?w=240`);

export function TaskReferenceList({ taskId, onCount }: { taskId: string; onCount?: (done: number, total: number) => void }) {
  const t = useT();
  const toast = useToast();
  const isWide = useMediaQuery("(min-width: 768px)");
  const [data, setData] = useState<RefData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<ShootItem | null>(null);
  const [imgIdx, setImgIdx] = useState(-1);
  const [link, setLink] = useState("");
  const [adding, setAdding] = useState(false);

  // onCount เก็บใน ref — ผู้เรียกส่งฟังก์ชันใหม่ทุกครั้งที่ render ถ้าผูกกับ deps จะโหลดซ้ำไม่หยุด
  const onCountRef = useRef(onCount); onCountRef.current = onCount;
  const apply = useCallback((d: RefData) => { setData((cur) => ({ ...d, can_edit: d.can_edit ?? cur?.can_edit })); onCountRef.current?.(d.done, d.total); }, []);
  const load = useCallback(() => {
    setErr(null);
    apiFetch(`/api/creative-tasks/${taskId}/references`).then((r) => r.json())
      .then((j) => { if (j.error) throw new Error(j.error); apply(j.data as RefData); })
      .catch((e) => setErr((e as Error).message || t("โหลดไม่สำเร็จ", "Couldn't load")));
  }, [taskId, apply, t]);
  useEffect(() => { setData(null); setSel(null); load(); }, [load]);

  const items = useMemo(() => (data?.albums ?? []).flatMap((a) => a.items.map((i) => ({ ...i, album: a.label }))), [data]);
  const images = useMemo(() => items.filter((i) => i.kind === "image"), [items]);
  useEffect(() => { if (isWide && !sel) { const v = items.find((i) => i.kind === "video"); if (v) setSel(v); } }, [isWide, items, sel]);

  const post = async (body: Record<string, unknown>) => {
    const r = await apiFetch(`/api/creative-tasks/${taskId}/references`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
    apply(j.data as RefData);
  };
  const toggle = async (key: string) => {
    const done = !data?.marks[key];
    try {
      await post({ item_key: key, done });
      toast.undo(done ? t("ติ๊กดูแล้ว", "Marked done") : t("ยกเลิกติ๊กแล้ว", "Unmarked"), async () => { try { await post({ item_key: key, done: !done }); } catch (e) { toast.error((e as Error).message); } });
    } catch (e) { toast.error((e as Error).message); }
  };
  const addLink = async () => {
    const url = link.trim(); if (!url || adding) return;
    const shot = parseShotLink(url);
    if (!shot) { toast.error(t("ลิงก์นี้ใช้ไม่ได้ — รองรับ TikTok / Pinterest / YouTube / Instagram", "Unsupported link — TikTok / Pinterest / YouTube / Instagram")); return; }
    setAdding(true);
    try {
      // ขนาดกล่องบนกระดาน: Pinterest/TikTok/IG ใช้ขนาดจริงจากตัวช่วยกลาง · YouTube 16:9
      const social = parseSocialLink(url);
      const info = social ? await fetchSocialInfo(social.url) : null;
      const size = info ? { width: info.width, height: info.height } : social ? socialEmbedSize(social.kind) : { width: 560, height: 315 };
      await post({ add: { link: info?.url ?? shot.url ?? url, ...size } });
      setLink("");
      toast.success(t("เพิ่มลงกระดานบรีฟแล้ว (ลบได้ที่กระดาน)", "Added to the brief board (remove it on the board)"));
    } catch (e) { toast.error((e as Error).message); }
    finally { setAdding(false); }
  };

  if (err) return <ErrorState title={t("โหลด Reference ไม่สำเร็จ", "Couldn't load references")} hint={err} onRetry={load} />;
  if (!data) return <LoadingState />;

  const addBox = data.can_edit !== false && (
    <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); void addLink(); }}>
      <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={t("วางลิงก์ TikTok / Pinterest / YouTube / Instagram", "Paste a TikTok / Pinterest / YouTube / Instagram link")}
        className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-sm" />
      <button type="submit" disabled={!link.trim() || adding} className="h-9 shrink-0 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white disabled:opacity-50">{adding ? "…" : t("＋ เพิ่ม", "＋ Add")}</button>
    </form>
  );

  if (!items.length) return (
    <div className="space-y-2">
      <EmptyState title={t("ยังไม่มีคลิป/รูปบนกระดานบรีฟ", "No clips or images on the brief board yet")} hint={t("วางลิงก์ข้างล่าง หรือ copy ลิงก์แล้วกด Ctrl+V บนกระดานบรีฟ", "Paste a link below, or copy a link and press Ctrl+V on the brief board")} />
      {addBox}
    </div>
  );

  const list = (
    <div className="space-y-3">
      {data.albums.map((a) => (
        <section key={a.key}>
          {data.albums.length > 1 && <p className="mb-1 text-[11px] font-semibold text-slate-400">{a.label} · {a.items.filter((i) => data.marks[i.key]).length}/{a.items.length}</p>}
          <div className="space-y-1.5">
            {a.items.map((it) => (
              <RefRow key={it.key} item={it} done={!!data.marks[it.key]} mark={data.marks[it.key]} active={sel?.key === it.key}
                onOpen={() => (it.kind === "image" ? setImgIdx(images.findIndex((x) => x.key === it.key)) : setSel(it))} onToggle={() => void toggle(it.key)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${data.total ? (data.done / data.total) * 100 : 0}%` }} /></div>
        <span className="font-medium">{t(`ดูแล้ว ${data.done}/${data.total}`, `Done ${data.done}/${data.total}`)}</span>
      </div>
      {isWide ? (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="max-h-[60vh] overflow-y-auto pr-1">{list}</div>
          <div className="rounded-xl bg-slate-900 p-2">
            {sel && sel.kind === "video"
              ? <VideoSegmentPlayer key={sel.key} url={sel.url} autoLoad className="w-full [&_a]:text-violet-300" />
              : <p className="py-16 text-center text-xs text-slate-400">{t("กดคลิปทางซ้ายเพื่อดู", "Pick a clip on the left to watch")}</p>}
          </div>
        </div>
      ) : list}
      {addBox}

      {/* มือถือ: ดูคลิปในแผ่นล่าง + ปุ่มติ๊ก */}
      <BottomSheet open={!isWide && !!sel} onClose={() => setSel(null)} title={sel ? (SHOT_PLATFORMS[parseShotLink(sel.url)?.platform ?? "youtube"]?.label ?? "Clip") : ""}
        footer={sel && (
          <button type="button" onClick={() => void toggle(sel.key)} className={`h-11 w-full rounded-xl text-sm font-medium ${data.marks[sel.key] ? "border border-slate-200 text-slate-600" : "bg-emerald-600 text-white"}`}>
            {data.marks[sel.key] ? t("✓ ดูแล้ว · กดเพื่อยกเลิก", "✓ Done · tap to undo") : t("ติ๊กว่าดูแล้ว", "Mark as done")}
          </button>
        )}>
        {sel && <VideoSegmentPlayer key={sel.key} url={sel.url} autoLoad className="mx-auto w-full max-w-md" />}
      </BottomSheet>

      <ImageLightbox images={images.map((i) => ({ url: i.url, thumbUrl: thumbOf(i.url), label: i.album }))} index={imgIdx} onClose={() => setImgIdx(-1)} onIndex={setImgIdx}
        footer={(i) => images[i] ? (
          <button type="button" onClick={() => void toggle(images[i].key)} className="rounded-lg bg-white/90 px-3 py-1.5 text-sm font-medium text-slate-800">
            {data.marks[images[i].key] ? t("✓ ดูแล้ว · กดเพื่อยกเลิก", "✓ Done · tap to undo") : t("ติ๊กว่าดูแล้ว", "Mark as done")}
          </button>
        ) : null} />
    </div>
  );
}

function RefRow({ item, done, mark, active, onOpen, onToggle }: { item: ShootItem; done: boolean; mark?: RefMark; active: boolean; onOpen: () => void; onToggle: () => void }) {
  const t = useT();
  const link = useMemo(() => (item.kind === "video" ? parseShotLink(item.url) : null), [item]);
  const [pin, setPin] = useState<string | null>(null);
  useEffect(() => { if (link?.platform !== "pinterest") return; let on = true; void pinImage(item.url).then((u) => { if (on) setPin(u); }); return () => { on = false; }; }, [link, item.url]);
  const poster = item.kind === "image" ? thumbOf(item.url) : link?.platform === "youtube" && link.id ? youtubeThumb(link.id) : pin;
  const label = item.kind === "image" ? t("รูป", "Image") : (link ? SHOT_PLATFORMS[link.platform].label : t("ลิงก์", "Link"));
  const color = link?.platform === "tiktok" ? "#000" : link?.platform === "pinterest" ? "#e60023" : link?.platform === "youtube" ? "#ff0000" : link?.platform === "instagram" ? "#c13584" : "#64748b";
  return (
    <div className={`flex items-center gap-2 rounded-xl border bg-white p-1.5 ${active ? "border-violet-400 ring-1 ring-violet-200" : "border-slate-200"}`}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg text-[10px] font-bold text-white" style={{ background: color }}>
          {poster && /* eslint-disable-next-line @next/next/no-img-element */ <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          {!poster && label}
          {item.kind === "video" && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[9px]">▶</span>}
        </span>
        <span className="min-w-0">
          <span className={`block truncate text-[13px] font-medium ${done ? "text-slate-400 line-through" : "text-slate-800"}`}>{label}{item.kind === "video" && link?.id ? ` · ${link.id.slice(0, 14)}` : ""}</span>
          <span className="block truncate text-[11px] text-slate-400">{done && mark ? t(`ดูแล้ว · ${mark.by ?? ""}`, `Done · ${mark.by ?? ""}`) : t("แตะเพื่อดู", "Tap to view")}</span>
        </span>
      </button>
      <button type="button" onClick={onToggle} aria-label={done ? t("ยกเลิกติ๊ก", "Unmark") : t("ติ๊กว่าดูแล้ว", "Mark done")}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 text-sm ${done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 text-transparent hover:border-emerald-400"}`}>✓</button>
    </div>
  );
}
