"use client";
/** สร้างใบตั้งต้นจากรูปถ่าย: วัดเงากระเป๋าในเครื่อง (ฟรี) → เลือกแม่แบบที่ใกล้สุด หรือกดให้ AI ดูผิว ช่อง อะไหล่ · สูตร lib/bag-reverse-photo */
import { useMemo, useState } from "react";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { ImageDropBox, applyResize, useUploadResize } from "@/components/upload-resize";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { cleanReverse, f1, type ReverseState } from "@/lib/bag-reverse";
import { ADDONS } from "@/lib/bag-reverse-addon-kinds";
import { SKIN_CHOICES } from "@/lib/bag-reverse-look";
import { fromAi, fromMeasure, likeTemplates, measureBag, type Measured } from "@/lib/bag-reverse-photo";
import { TEMPLATES, templateOf } from "@/lib/bag-reverse-templates";
import { r2ImageUrl } from "@/lib/r2-image";
import { templateImg } from "./template-shelf";

/** โหลดรูปลงผ้าใบย่อ (อ่านจุดสีได้) */
export async function toPixels(src: string, max: number): Promise<HTMLCanvasElement> {
  const im = new Image(); im.crossOrigin = "anonymous"; await new Promise<void>((ok, no) => { im.onload = () => ok(); im.onerror = () => no(new Error("image")); im.src = src; });
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext("2d", { willReadFrequently: true })!.drawImage(im, 0, 0, c.width, c.height); return c;
}
type Shot = { url: string; big: string; w: number; h: number; q: Measured | null; file?: File; key?: string };
export function PhotoStart({ open, onClose, S, onPick }: { open: boolean; onClose: () => void; S: ReverseState; onPick: (src: ReverseState, name: string, shotKey?: string) => void }) {
  const t = useT(), toast = useToast(), rz = useUploadResize("image_attach"), cost = useAiCostNotice("ai.bag_reverse"), [shot, setShot] = useState<Shot | null>(null), [width, setWidth] = useState(""), [busy, setBusy] = useState<"" | "read" | "ai" | "save">(""), [err, setErr] = useState(""), [tpl, setTpl] = useState(""), [ai, setAi] = useState<unknown>(null), W = Number(width), okW = W >= 6 && W <= 80;
  const load = async (src: string, o: { file?: File; key?: string }) => {
    setBusy("read"); setErr(""); setAi(null); setTpl("");
    try { const c = await toPixels(src, 1024), small = await toPixels(src, 420), q = measureBag(small.getContext("2d")!.getImageData(0, 0, small.width, small.height)); setShot({ url: src, big: c.toDataURL("image/jpeg", 0.86), w: small.width, h: small.height, q, ...o }); setTpl(q ? likeTemplates(q, 1)[0].key : ""); }
    catch { setErr(t("เปิดรูปนี้ไม่ได้ ลองรูปอื่น", "This photo could not be opened, try another")); } finally { setBusy(""); }
  };
  const near = useMemo(() => (shot?.q ? likeTemplates(shot.q, 8) : TEMPLATES.slice(0, 8)), [shot]), read = useMemo(() => (ai ? fromAi(ai, okW ? W : 20, shot?.q ?? null) : null), [ai, W, okW, shot]);
  const askAi = async () => {
    if (!shot) return; setBusy("ai"); setErr("");
    try { const r = await apiFetch("/api/pattern-projects/bag-photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: shot.big }) }), j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      const g = fromAi(j.data, okW ? W : 20, shot.q); if (!g.ok) throw new Error(t("AI ไม่เห็นว่าเป็นกระเป๋า ลองรูปที่เห็นทั้งใบชัด ๆ", "The AI could not see a bag. Try a clear photo of the whole bag")); setAi(j.data); setTpl(g.tpl.key); void cost.notify(1, t("AI ดูรูปแล้ว", "AI read the photo")); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const make = async () => {
    const d = templateOf(tpl); if (!shot || !d || !okW) return; setBusy("save"); setErr("");
    try {
      let key = shot.key; if (!key && shot.file) { const z = await rz.resolve(); if (!z) { setBusy(""); return; } const out = await uploadImagesWithDupCheck([shot.file], { folder: "pattern-reverse", target: t("รูปกระเป๋าจริง", "Real bag photos"), prepare: (f) => applyResize(f, z, "long"), onError: (f, e) => toast.error(t(`อัปรูป ${f.name} ไม่สำเร็จ สร้างใบได้ตามปกติ แต่ไม่มีรูปซ้อน`, `Could not upload ${f.name}. The bag is still made, without the overlay photo`), { details: e }) }).catch(() => null); key = out?.keys[0]; }
      const made = ai ? fromAi(ai, W, shot.q, read && read.tpl.key === tpl ? undefined : tpl).S : shot.q ? fromMeasure(shot.q, d, W) : fromAi({ template: tpl }, W, null).S; onPick(cleanReverse(made), t(...d.name), key); setShot(null); setAi(null);
    } finally { setBusy(""); }
  };
  const step = (n: number, on: boolean) => <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${on ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500"}`}>{n}</span>, H = "flex items-center gap-2 text-sm font-semibold text-slate-800", old = S.shots.front?.key, b = shot?.q?.box;
  const skin = read?.S.skin.body?.tex, facts = read ? [skin ? t(...(SKIN_CHOICES.find((c) => c.key === skin)?.name ?? ["", ""])) : "", read.S.pk.filter((p) => p.on === "F").length ? t(`ช่องหน้า ${read.found.pockets}`, `${read.found.pockets} front pockets`) : "", ...[...new Set(read.S.ad.map((a) => t(...ADDONS[a.kind].name)))]].filter(Boolean) : [];
  return (
    <ERPModal open={open} onClose={onClose} size="xl" storageKey="bag-photo-start" title={t("สร้างจากรูปถ่าย", "Build from a photo")} description={t("ใช้รูปหน้าตรงใบเดียว พื้นหลังเรียบ", "One straight front photo on a plain background")} hasUnsavedChanges={!!shot && busy !== "save"}
      footer={<div className="flex w-full flex-wrap items-center justify-end gap-2">{shot && !okW && <span className="mr-auto text-xs text-amber-700">{t("ใส่ความกว้างจริงก่อน", "Enter the real width first")}</span>}<button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-700">{t("ยกเลิก", "Cancel")}</button><button type="button" data-photo-make disabled={!shot || !okW || !tpl || !!busy} onClick={() => void make()} className="h-10 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white disabled:opacity-50">{busy === "save" ? t("กำลังสร้าง…", "Building…") : t("สร้างกระเป๋า 3 มิติ", "Build the 3D bag")}</button></div>}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" data-photo-start>
        <section className="space-y-2"><h3 className={H}>{step(1, !shot)}{t("รูปกระเป๋า", "Bag photo")}</h3>
          {shot && <div className="relative mx-auto w-fit overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.url} alt={t("รูปที่ใช้", "Photo in use")} className="block max-h-[42vh] max-w-full" />{b && <span data-photo-box className="pointer-events-none absolute rounded border-2 border-blue-500" style={{ left: `${(b.x / shot.w) * 100}%`, top: `${(b.y / shot.h) * 100}%`, width: `${(b.w / shot.w) * 100}%`, height: `${(b.h / shot.h) * 100}%` }} />}</div>}
          {shot && <p role="status" className={`rounded-lg px-3 py-2 text-xs ${shot.q ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{shot.q ? t(`เห็นตัวกระเป๋าในกรอบ สูงเป็น ${f1(shot.q.ratio * 100)}% ของความกว้าง`, `Body found in the frame, height is ${f1(shot.q.ratio * 100)}% of the width`) : t("แยกกระเป๋าจากพื้นหลังไม่ออก เลือกแม่แบบเองได้ หรือให้ AI ดู ถ้าถ่ายใหม่บนพื้นเรียบจะวัดสัดส่วนให้เอง", "Could not separate the bag from the background. Pick a template yourself or ask the AI. A plain background lets it measure for you")}</p>}
          <ImageDropBox rz={rz} compact={!!shot} multiple={false} busy={busy === "read"} title={shot ? t("เปลี่ยนรูป", "Change photo") : t("วางรูป ลากมา หรือกดเลือก", "Paste, drop or pick a photo")} onFiles={(f) => { if (f[0]) void load(URL.createObjectURL(f[0]), { file: f[0] }); }} />
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{shot && <>{t("ขนาดรูป", "Image size")}{rz.toggle}</>}{old && shot?.key !== old && <button type="button" onClick={() => void load(r2ImageUrl(old, 1200) ?? "", { key: old })} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-700"><Icon value="i:photo" />{t("ใช้รูปด้านหน้าที่ใส่ไว้แล้ว", "Use the front photo already here")}</button>}</div>
        </section>
        <div className="space-y-5">
          <section className="space-y-2"><h3 className={H}>{step(2, !!shot && !okW)}{t("กว้างจริงกี่ ซม.", "Real width in cm")}</h3><div className="flex items-center gap-2"><input inputMode="decimal" data-photo-width value={width} onChange={(e) => setWidth(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} placeholder="24" aria-label={t("ความกว้างจริง ซม.", "Real width in cm")} className="h-10 w-28 rounded-lg border border-slate-300 px-3 text-right text-base tabular-nums" /><span className="text-sm text-slate-600">{t("ซม. วัดตรงที่กว้างสุด ไม่รวมหู", "cm at the widest point, without handles")}</span></div>
            {okW && shot?.q && <p className="text-xs tabular-nums text-slate-600">{t(`จะได้ กว้าง ${f1(W)} สูง ${f1(shot.q.ratio * W)} ซม. ส่วนความหนาเป็นค่าประมาณ วัดแล้วแก้ทีหลังได้`, `Gives ${f1(W)} wide, ${f1(shot.q.ratio * W)} cm high. Depth is a guess; measure and fix it later`)}</p>}</section>
          <section className="space-y-2"><h3 className={H}>{step(3, !!shot && okW)}{t("ใบไหนใกล้ที่สุด", "Which is closest?")}</h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{[...new Set([...(read ? [read.tpl, ...read.others] : []), ...near])].slice(0, 8).map((x) => <button key={x.key} type="button" data-photo-tpl={x.key} disabled={!shot} aria-pressed={tpl === x.key} onClick={() => setTpl(x.key)} className={`relative min-w-0 overflow-hidden rounded-lg border text-left disabled:opacity-50 ${tpl === x.key ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-400"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={templateImg(x.key)} alt="" width={180} height={150} loading="lazy" className="aspect-[6/5] w-full object-cover" /><span className="block truncate px-1.5 py-1 text-xs text-slate-700">{t(...x.name)}</span>{read?.tpl.key === x.key && <span className="absolute left-1 top-1 rounded bg-violet-600 px-1.5 text-[11px] text-white">AI</span>}</button>)}</div></section>
          <section className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3"><div className="flex flex-wrap items-center gap-2"><button type="button" data-photo-ai disabled={!shot || !!busy} onClick={() => void askAi()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white disabled:opacity-50"><Icon value="i:sparkles" />{busy === "ai" ? t("AI กำลังดูรูป…", "AI is looking…") : t("ให้ AI ดูผิว ช่อง และอะไหล่", "Let AI read skin, pockets, hardware")}</button><AiPriceTag k="ai.bag_reverse" /></div>
            {read ? <p className="text-xs text-slate-700">{facts.length ? <>{t("AI เห็น", "AI saw")} {facts.join(" · ")}</> : t("AI เลือกทรงให้แล้ว ไม่เห็นช่องหรืออะไหล่เพิ่ม", "AI picked the shape and saw no extra pockets or hardware")}{read.notes && <span className="block text-slate-500">{read.notes}</span>}</p> : <p className="text-xs text-slate-600">{t("ไม่กดก็สร้างได้ จะได้ทรง สัดส่วน และสีจากรูป", "Optional. Without it you still get the shape, proportions and colour")}</p>}</section>
          {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        </div>
      </div>
    </ERPModal>
  );
}
