"use client";

/**
 * 🎞 แถบยาวของอัลบั้ม — วาดทุกแผ่นต่อกันในผืนเดียว คนที่ล้นขอบแผ่นจึงไปโผล่แผ่นข้าง ๆ เหมือนใน Photoshop
 *   แต่ละแผ่นแยกวาด 3 ชั้น (พื้น → คน → ตัวหนังสือ) แล้วจำไว้ · แก้แผ่นไหนวาดใหม่แค่แผ่นนั้น
 *   ลำดับซ้อนของคน: แผ่นซ้ายอยู่บนแผ่นขวา (ตรงกับ isgAlbum ใน host.jsx)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import type { JobPage, TplPage, TplSize } from "@/lib/studio-psd-templates";
import { albumPage, photoId, type JobPhoto } from "@/lib/studio-psd-templates";
import type { AppliedTheme } from "@/lib/studio-themes";
import type { Rect01, Edge } from "@/lib/studio-lettering";
import type { Legibility } from "@/lib/studio-legibility";
import { lookAt, renderPreview, type CutInput } from "./preview-render";
import { loadDoc } from "./template-preview";

type Parts = { bg: HTMLCanvasElement; people: HTMLCanvasElement; text: HTMLCanvasElement; w: number; h: number; pad: number; bad: string[] };
const SCALE = 0.7, PAD = 0.6;   // ย่อชิ้นที่จำไว้ (ประหยัดหน่วยความจำมือถือ) · เผื่อข้างละ 0.6 แผ่นให้คนล้น
const shrink = (c: HTMLCanvasElement) => { const o = document.createElement("canvas"); o.width = Math.round(c.width * SCALE); o.height = Math.round(c.height * SCALE); o.getContext("2d")?.drawImage(c, 0, 0, o.width, o.height); return o; };

export function AlbumStrip({ templateId, size, pages, photos, words, color, theme, activeUid, onActive, canvasRef, height, cover = null, onLook, art = {} }: {
  /** รูปที่แต่งแล้ว (รหัสช่อง → รูป) */ art?: Record<string, string>;
  /** ตัวหนังสือแต่งบนแผ่นที่มีหัวเรื่อง (ปก) */ cover?: { uid: string; src: string; rect: Rect01; edge: Edge | null } | null; onLook?: (x: Legibility | null) => void;
  templateId: string; size: TplSize; pages: JobPage[]; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; theme: AppliedTheme | null;
  activeUid: string; onActive: (uid: string) => void; canvasRef: React.RefObject<HTMLCanvasElement | null>; height: number;
}) {
  const t = useT();
  const cache = useRef(new Map<string, Parts>());
  const run = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [bad, setBad] = useState<string[]>([]);
  const pw = (height * size.w) / size.h;
  const types = size.pages ?? [];
  const sigOf = (p: JobPage, type: TplPage) => JSON.stringify([type.preview_key, albumPage(p.uid, type, { photos, words }), color, theme, cover?.uid === p.uid ? cover : null, type.slots.map((s) => art[photoId(p.uid, s.n)] ?? null)]);
  const sig = JSON.stringify([templateId, size.key, pages.map((p) => { const type = types.find((x) => x.key === p.page); return [p.uid, type ? sigOf(p, type) : null]; })]);

  useEffect(() => {
    const me = ++run.current, alive = () => me === run.current;
    setState("loading");
    const timer = setTimeout(async () => {
      try {
        const done: Parts[] = [], used = new Set<string>();
        for (const p of pages) {
          const type = types.find((x) => x.key === p.page);
          if (!type?.preview_key) throw new Error("preview");
          const key = sigOf(p, type);
          used.add(key);
          let parts = cache.current.get(key);
          if (!parts) {
            const doc = await loadDoc(templateId, { key: size.key, preview_key: type.preview_key }, type.key), d = albumPage(p.uid, type, { photos, words });
            const urls = Object.fromEntries(Object.entries(d.photos).map(([n, x]) => [n, art[photoId(p.uid, n)] ?? r2ImageUrl(x.key, 1200) ?? ""])), cuts: Record<string, CutInput> = Object.fromEntries(Object.entries(d.photos).map(([n, x]) => [n, { blur: x.blur, zoom: x.zoom }]));
            const draw = async (z: "bg" | "people" | "text") => {
              const c = document.createElement("canvas"), pad = z === "people" ? Math.round(doc.w * PAD) : 0;
              const b = await renderPreview(c, doc, { photos: urls, words: d.words, color, defaultColor: type.color, theme, cuts, lettering: cover?.uid === p.uid ? { ...cover, front: false } : null }, alive, { z, pad });
              return { c: shrink(c), b, pad };
            };
            const bg = await draw("bg"), people = await draw("people"), text = await draw("text");
            if (!alive()) return;
            parts = { bg: bg.c, people: people.c, text: text.c, w: doc.w * SCALE, h: doc.h * SCALE, pad: people.pad * SCALE, bad: people.b };
            cache.current.set(key, parts);
          }
          done.push(parts);
        }
        const out = canvasRef.current;
        if (!alive() || !out) return;
        for (const k of [...cache.current.keys()]) if (!used.has(k)) cache.current.delete(k);
        const W = Math.round(done[0].w), H = Math.round(done[0].h);
        out.width = W * done.length; out.height = H;
        const g = out.getContext("2d");
        if (!g) throw new Error("canvas");
        done.forEach((x, i) => g.drawImage(x.bg, i * W, 0, W, H));
        for (let i = done.length - 1; i >= 0; i--) g.drawImage(done[i].people, i * W - done[i].pad, 0);
        const at = cover ? pages.findIndex((p) => p.uid === cover.uid) : -1;
        if (cover && at >= 0) {
          // พื้นใต้ตัวหนังสือ = พื้น + คน ของแผ่นปกก่อนวางคำ
          const b = document.createElement("canvas"); b.width = W; b.height = H; b.getContext("2d")?.drawImage(out, at * W, 0, W, H, 0, 0, W, H);
          onLook?.(lookAt(done[at].text, b, cover.rect));
        } else onLook?.(null);
        done.forEach((x, i) => g.drawImage(x.text, i * W, 0, W, H));
        setBad(done.flatMap((x, i) => x.bad.map((n) => `${i + 1}.${n}`)));
        setState("ok");
      } catch { if (alive()) setState("error"); }
    }, 200);
    return () => { clearTimeout(timer); run.current++; };
    // sig รวมทุกค่าที่มีผลกับภาพแล้ว
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const at = pages.findIndex((p) => p.uid === activeUid);
  useEffect(() => {
    const el = box.current;
    if (!el || at < 0) return;
    const l = at * pw, r = l + pw;
    if (l < el.scrollLeft) el.scrollTo({ left: Math.max(0, l - 24), behavior: "smooth" });
    else if (r > el.scrollLeft + el.clientWidth) el.scrollTo({ left: r - el.clientWidth + 24, behavior: "smooth" });
  }, [at, pw]);

  return (
    <div>
      <div ref={box} data-no-swipe data-dark-stage="" className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-100">
        <div className="relative" style={{ width: pw * pages.length, height }}>
          {state !== "ok" && <div className="absolute inset-0 flex">{pages.map((p) => {
            const type = types.find((x) => x.key === p.page);
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={p.uid} src={r2ImageUrl(type?.cover_key, 480) ?? ""} alt="" className="h-full object-cover" style={{ width: pw }} />;
          })}</div>}
          <canvas ref={canvasRef} data-draft-thumb="" width={1} height={1} aria-label={t("ภาพตัวอย่างทั้งอัลบั้ม", "Preview of the whole album")} className={`absolute inset-0 h-full w-full ${state === "error" ? "hidden" : ""}`} />
          {pages.map((p, i) => (
            <button key={p.uid} type="button" aria-pressed={p.uid === activeUid} aria-label={t(`แผ่น ${i + 1}`, `Page ${i + 1}`)} onClick={() => onActive(p.uid)}
              className={`absolute top-0 h-full ${p.uid === activeUid ? "ring-2 ring-inset ring-violet-600" : "border-r border-dashed border-slate-400/70 hover:bg-violet-500/5"}`} style={{ left: i * pw, width: pw }}>
              <span className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded-full px-2 text-[11px] ${p.uid === activeUid ? "bg-violet-600 text-white" : "bg-white/90 text-slate-600"}`}>{i + 1}</span>
            </button>
          ))}
          {state === "loading" && <span className="sticky left-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] text-slate-600"><Icon name="refresh" /> {t("กำลังวาดตัวอย่าง…", "Drawing preview…")}</span>}
        </div>
      </div>
      <p className="mt-1 text-center text-[11px] text-slate-400">
        {state === "error" ? t("วาดตัวอย่างไม่ได้ตอนนี้ ภาพนี้คือแบบต้นฉบับ ส่งงานได้ตามปกติ", "Can't draw the preview right now. This is the original design; you can still send the job.")
          : bad.length ? t(`โหลดรูปช่อง ${bad.join(", ")} ไม่ได้ เลือกรูปใหม่`, `Photo ${bad.join(", ")} could not be loaded. Pick another one.`)
          : t("ช่องที่ยังไม่ใส่รูปจะเห็นรูปตัวอย่าง · สีจริงดูใน Photoshop", "Empty slots show the sample photo. Final colours are in Photoshop.")}
      </p>
    </div>
  );
}

/** เช็กว่าช่องนี้มีรูปแล้วหรือยัง (ใช้ในแผ่นสรุป) */
export const filled = (p: JobPage, type: TplPage | undefined, photos: Record<string, JobPhoto>) => (type?.slots ?? []).filter((s) => photos[photoId(p.uid, s.n)]).length;
