"use client";
/** แท็บผิวและแสงของงานแกะแบบ: ชุดสำเร็จ · ผิวแยกชิ้น · ขนาดลาย · รูปผ้าของเรา · บรรยากาศแสง — ผิวมาจากของกลาง surface-tex / lib/surface-skins */
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ColorInput } from "@/components/color-picker";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { ImageDropBox, applyResize, useUploadResize } from "@/components/upload-resize";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { useToast } from "@/components/toast";
import { surfaceThumb, useSurfaceVersion, type AnySurface } from "@/components/fabric-lay/surface-tex";
import { MOOD } from "@/components/bag-look-3d/mood";
import { MOODS } from "@/lib/bag-look";
import { LOOK_SETS, PHOTO_CM, PLAIN_SKIN, SKIN_CHOICES, SLOT_NAME, STUFF, TEX_PU, applyLookSet, fitStuff, glossOf, roomOf, skinSlots, slotOf, type PieceSkin, type SkinSlot, type StuffKey } from "@/lib/bag-reverse-look";
import { GRAIN_STEPS, grainText, grainToSlide, skinOf, slideToGrain } from "@/lib/surface-skins";
import { r2ImageUrl } from "@/lib/r2-image";
import { clothTile } from "@/lib/bag-reverse-photo";
import { toPixels } from "./photo-start";
import { Slide, type PanelProps } from "./panels";
import { ZipArt, tile } from "./zip-panel";

const ImageEditor = dynamic(() => import("@/components/image-editor").then((x) => x.ImageEditor), { ssr: false });
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((x) => x.AssetPicker), { ssr: false });   // โหลดเมื่อกดเลือกจากคลัง
const BTN = "inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50", H = "text-sm font-semibold text-slate-800";
const pic = (tex: string, color: string, gloss: number, size = 100) => (tex ? { backgroundImage: `url("${surfaceThumb(tex as AnySurface, color, gloss)}")`, backgroundSize: `${size}% auto`, backgroundColor: color } : { background: color });

export function LookPanel({ S, m, canEdit, change, slide, slideEnd, sel }: PanelProps) {
  const t = useT(), toast = useToast(), rz = useUploadResize("image_attach"), slots = skinSlots(m), [want, setSlot] = useState<SkinSlot>("body"), slot = slots.includes(want) ? want : "body", [lib, setLib] = useState(false), [busy, setBusy] = useState(false), sizes = useRef<Record<string, number>>({}); useSurfaceVersion();
  useEffect(() => { const k = sel ? slotOf(sel) : null; if (k) setSlot(k); }, [sel]);
  const own = S.skin[slot], q: PieceSkin = own ?? S.skin.body ?? PLAIN_SKIN, colour = q.col ?? S.col.body, [group, setGroup] = useState<"leather" | "fabric">(skinOf(q.tex)?.group ?? (q.tex === TEX_PU ? "leather" : "fabric"));
  const put = (how: typeof change, fn: (k: PieceSkin) => void) => how((s) => { const k = JSON.parse(JSON.stringify(s.skin[slot] ?? s.skin.body ?? PLAIN_SKIN)) as PieceSkin; fn(k); if (slot === "body" && !k.tex && !k.photo) delete s.skin.body; else s.skin[slot] = k; });
  const takePhoto = (key: string, tile = false) => put(change, (k) => { k.photo = { key, cm: k.photo?.cm ?? 10, ...(tile ? { tile: true as const } : {}) }; k.gloss = k.tex ? k.gloss : 20; });
  const upload = async (files: File[]) => {
    const d = await rz.resolve(); if (!d) return; setBusy(true);
    try { const out = await uploadImagesWithDupCheck(files.slice(0, 1), { folder: "pattern-reverse", target: t("รูปผ้าของเรา", "Our cloth photos"), prepare: (f) => applyResize(f, d, "long"), onError: (f, e) => toast.error(t(`อัปรูป ${f.name} ไม่สำเร็จ`, `Could not upload ${f.name}`), { details: e }) }); if (out?.keys[0]) takePhoto(out.keys[0]); }
    catch (e) { toast.error(t("อัปรูปไม่สำเร็จ ลองใหม่", "Upload failed, try again"), { details: e }); } finally { setBusy(false); }
  };
  /** ตัดลายจากรูป → ปรับแสงเรียบ ต่อขอบ → เก็บเป็นรูปผ้าใหม่ (รูปเดิมไม่ถูกแก้) */
  const [cut, setCut] = useState<string | null>(null), shotKeys = [...new Set([q.photo && !q.photo.tile ? q.photo.key : "", ...Object.values(S.shots).map((x) => x?.key ?? "")])].filter(Boolean);
  const makeTile = async (blob: Blob) => {
    const url = URL.createObjectURL(blob); try {
      const c = await toPixels(url, 1000), g = c.getContext("2d")!, out = clothTile(g.getImageData(0, 0, c.width, c.height)); c.width = out.width; c.height = out.height; g.putImageData(new ImageData(out.data as Uint8ClampedArray<ArrayBuffer>, out.width, out.height), 0, 0);
      const file = await new Promise<File>((ok, no) => c.toBlob((b) => (b ? ok(new File([b], "cloth-tile.jpg", { type: "image/jpeg" })) : no(new Error("canvas"))), "image/jpeg", 0.9)), up = await uploadImagesWithDupCheck([file], { folder: "pattern-reverse", target: t("ลายผ้าจากรูป", "Cloth cut from a photo") }); if (!up?.keys[0]) throw new Error(t("อัปรูปไม่สำเร็จ", "Upload failed"));
      const old = JSON.stringify(S.skin); takePhoto(up.keys[0], true); setCut(null); toast.undo(t("ได้ลายผ้าต่อเนื่องแล้ว ปรับความกว้างให้ลายเท่าของจริง", "Seamless cloth ready. Adjust the width to match the real size"), () => change((s) => { s.skin = JSON.parse(old); }));
    } finally { URL.revokeObjectURL(url); }
  };
  const unit = grainText(q.tex, q.grain), sized = !!skinOf(q.tex) && !q.photo, setGrain = (how: typeof change, g: number) => { sizes.current[q.tex] = g; put(how, (k) => { k.grain = g; }); };
  return (
    <div className="space-y-5">
      <section className="space-y-2"><h2 className={H}>{t("ชุดสำเร็จ", "Ready-made looks")}</h2><p className="text-xs text-slate-500">{t("ได้ผิว สี และซิปที่เข้ากัน ขนาดกระเป๋าไม่เปลี่ยน", "Sets surface, colours and zip together. Bag size stays")}</p>
        <div className="grid grid-cols-3 gap-1.5">{LOOK_SETS.map((k) => <button key={k.key} type="button" data-look-set={k.key} disabled={!canEdit} onClick={() => { const old = JSON.stringify({ skin: S.skin, col: S.col, hw: S.hw, hz: S.hz }); change((s) => applyLookSet(s, k)); setSlot("body"); setGroup(skinOf(k.tex)?.group ?? "leather"); toast.undo(t(`ใช้ชุด ${k.name[0]} แล้ว`, `${k.name[1]} applied`), () => change((s) => { Object.assign(s, JSON.parse(old)); })); }} className={tile(false)}><span className="relative block h-12 w-full overflow-hidden rounded-md" style={pic(k.tex, k.body, glossOf(k.tex), 70)}><span className="absolute inset-x-0 top-1/2 -translate-y-1/2"><ZipArt kind={k.zip} tape={k.zipCol} metal={k.zf === "match" ? k.zipCol : ({ silver: "#cfd3d8", gold: "#d6ab52", rose: "#d99a86", black: "#3a3a3e" })[k.zf]} /></span></span>{t(...k.name)}</button>)}</div></section>
      <section className="space-y-2"><h2 className={H}>{t("ผิวของ", "Surface of")} {t(...SLOT_NAME[slot])}</h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("เลือกส่วนที่จะเปลี่ยนผิว", "Which part")}>{slots.map((k) => { const x = S.skin[k] ?? S.skin.body ?? PLAIN_SKIN; return <button key={k} type="button" data-skin-slot={k} aria-pressed={slot === k} onClick={() => { setSlot(k); setGroup(skinOf(x.tex)?.group ?? group); }} className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2 text-xs ${slot === k ? "border-blue-500 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><span className="h-4 w-4 rounded-sm border border-slate-300" style={x.photo ? { backgroundImage: `url("${r2ImageUrl(x.photo.key, 80)}")`, backgroundSize: "cover" } : pic(x.tex, x.col ?? S.col.body, x.gloss, 200)} />{t(...SLOT_NAME[k])}</button>; })}</div>
        {slot !== "body" && <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{own ? <>{t("ชิ้นนี้ตั้งผิวเอง", "This part has its own surface")}<button type="button" data-skin-inherit disabled={!canEdit} onClick={() => change((s) => { delete s.skin[slot]; })} className={BTN}>{t("กลับไปเหมือนทั้งใบ", "Match the whole bag")}</button></> : t("ตอนนี้เหมือนทั้งใบ เลือกผิวด้านล่างเพื่อให้ต่างกัน", "Matches the whole bag. Pick a surface below to change it")}</p>}
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label={t("กลุ่มผิว", "Surface group")}>{(["leather", "fabric"] as const).map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} className={`h-7 rounded-md px-3 text-xs ${group === g ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{g === "leather" ? t("หนัง", "Leather") : t("ผ้า", "Fabric")}</button>)}</div>
        <div className="grid grid-cols-4 gap-1.5">{SKIN_CHOICES.filter((c) => c.group === group).map((c) => { const on = !q.photo && q.tex === c.key; return <button key={c.key} type="button" data-skin={c.key || "plain"} disabled={!canEdit} aria-pressed={on} onClick={() => { if (!on) put(change, (k) => { k.tex = c.key; k.gloss = glossOf(c.key); k.grain = sizes.current[c.key] ?? 100; delete k.photo; }); }} className={tile(on)}><span className="block h-10 w-full rounded-md border border-slate-200" style={pic(c.key, colour, glossOf(c.key))} />{t(...c.name)}</button>; })}</div>
        {canEdit && !q.photo && <div className="flex items-center gap-2 text-xs text-slate-700"><span className="w-[4.5rem]">{t("สี", "Colour")}</span><ColorInput value={colour} allowText={false} onChange={(v) => { if (!/^#[0-9a-f]{6}$/i.test(v)) return; if (slot === "body") change((s) => { s.col.body = v.toLowerCase(); if (s.skin.body) delete s.skin.body.col; }); else put(change, (k) => { k.col = v.toLowerCase(); }); }} /></div>}
        {(q.tex || q.photo) && <Slide label={t("ความเงา", "Gloss")} value={q.gloss} min={0} max={100} step={1} unit="%" disabled={!canEdit} onSlide={(v) => put(slide, (k) => { k.gloss = Math.round(v); })} onEnd={slideEnd} />}
        {sized && <div data-skin-size className="space-y-1.5"><div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2 text-xs text-slate-700"><span>{t("ขนาดลาย", "Pattern size")}</span><input type="range" aria-label={t("ขนาดลาย", "Pattern size")} min={-200} max={200} step={5} value={grainToSlide(q.grain)} disabled={!canEdit} onChange={(e) => setGrain(slide, slideToGrain(Number(e.target.value)))} onPointerUp={slideEnd} onKeyUp={slideEnd} onBlur={slideEnd} className="w-full accent-blue-600" /><span className="tabular-nums">{q.grain}%</span></div>
          <div className="grid grid-cols-4 gap-1.5">{GRAIN_STEPS.map((g) => <button key={g.v} type="button" data-grain={g.v} disabled={!canEdit} aria-pressed={q.grain === g.v} onClick={() => setGrain(change, g.v)} className={tile(q.grain === g.v)}><span className="block h-8 w-full rounded-md border border-slate-200" style={pic(q.tex, colour, q.gloss, g.v)} />{t(g.th, g.en)}</button>)}</div>{unit && <p className="text-xs text-slate-500">{t(unit.th, unit.en)}</p>}</div>}
      </section>
      <section className="space-y-2"><h2 className={H}>{t("ใช้รูปผ้าของเรา", "Use our own cloth")}</h2><p className="text-xs text-slate-500">{t("ถ่ายผ้าตรง ๆ แสงเรียบ แล้วบอกว่าในรูปผ้ากว้างกี่ ซม.", "Photograph the cloth straight on in even light, then say how wide the photo is in cm")}</p>
        {q.photo && <div className="flex items-center gap-2"><ImageThumbnail url={r2ImageUrl(q.photo.key, 160) ?? ""} size={48} alt={t("รูปผ้าที่ใช้อยู่", "Cloth photo in use")} enlargeable />{canEdit && <button type="button" data-photo-off onClick={() => { const old = q.photo!; put(change, (k) => { delete k.photo; }); toast.undo(t("เลิกใช้รูปผ้าแล้ว", "Cloth photo removed"), () => put(change, (k) => { k.photo = old; })); }} className={BTN}><Icon value="i:trash" />{t("เลิกใช้รูปนี้", "Stop using it")}</button>}</div>}
        {q.photo && <Slide label={t("ผ้ากว้าง", "Cloth width")} value={q.photo.cm} min={PHOTO_CM.min} max={PHOTO_CM.max} step={0.5} unit={t("ซม.", "cm")} disabled={!canEdit} onSlide={(v) => put(slide, (k) => { if (k.photo) k.photo.cm = v; })} onEnd={slideEnd} />}
        {canEdit && <><div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{t("ขนาดรูป", "Image size")}{rz.toggle}<button type="button" data-photo-library onClick={() => setLib(true)} className={BTN}><Icon value="i:photo" />{t("เลือกจากคลังไฟล์", "From the file library")}</button></div><ImageDropBox rz={rz} compact multiple={false} busy={busy} title={q.photo ? t("เปลี่ยนรูปผ้า", "Replace cloth photo") : t("ใส่รูปผ้า", "Add a cloth photo")} onFiles={(f) => void upload(f)} /></>}
        {canEdit && shotKeys.length > 0 && <div className="space-y-1.5 rounded-lg border border-slate-200 p-2"><p className="text-xs font-medium text-slate-700">{t("ตัดลายจากรูปที่มี ระบบทำขอบให้ต่อกันเอง", "Cut cloth from these photos; edges are joined for you")}</p><div className="flex flex-wrap gap-1.5">{shotKeys.map((k) => <button key={k} type="button" data-cut-cloth onClick={() => setCut(k)} title={t("ตัดลายจากรูปนี้", "Cut cloth from this photo")} aria-label={t("ตัดลายจากรูปนี้", "Cut cloth from this photo")} className="overflow-hidden rounded-lg border border-slate-200 hover:border-blue-400"><ImageThumbnail url={r2ImageUrl(k, 160) ?? ""} size={52} alt="" /></button>)}</div></div>}
        {cut && <ImageEditor open mode="crop-rotate" src={r2ImageUrl(cut) ?? ""} title={t("ลากกรอบเฉพาะเนื้อผ้าที่เรียบ", "Frame a flat piece of cloth only")} saveLabel={t("ทำเป็นลายผ้า", "Make cloth")} outType="image/jpeg" onClose={() => setCut(null)} onSave={(r) => makeTile(r.blob)} />}
        {lib && <AssetPicker open onClose={() => setLib(false)} typeFilter="image" rememberAlbum favoriteKey="bag_reverse_cloth" title={t("เลือกรูปผ้า", "Pick a cloth photo")} onSelect={(a) => { setLib(false); if (a[0]?.r2_key) takePhoto(a[0].r2_key); }} />}</section>
      <section className="space-y-2"><h2 className={H}>{t("แสง", "Light")}</h2>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("บรรยากาศแสง", "Light mood")}>{MOODS.map((k) => <button key={k.key} type="button" data-mood={k.key} disabled={!canEdit} aria-pressed={S.light.mood === k.key} onClick={() => { if (k.key !== S.light.mood) change((s) => { s.light.mood = k.key; }); }} className={tile(S.light.mood === k.key)}><span className="grid h-10 w-full place-items-center rounded-md border border-slate-200" style={{ background: MOOD[k.key].bg }}><span className="h-7 w-7 rounded-full" style={{ background: `radial-gradient(circle at 30% 25%, ${MOOD[k.key].sun}, ${colour} ${k.key === "soft" ? 70 : 45}%, #0008 130%)`, boxShadow: k.key === "soft" ? "0 3px 6px #0002" : "3px 4px 5px #0005" }} /></span>{t(k.th, k.en)}</button>)}</div>
        <Slide label={t("ทิศแสง", "Direction")} value={S.light.dir} min={-90} max={90} step={5} unit="°" disabled={!canEdit} onSlide={(v) => slide((s) => { s.light.dir = v; })} onEnd={slideEnd} />
        <Slide label={t("ความแรง", "Power")} value={S.light.power} min={40} max={160} step={5} unit="%" disabled={!canEdit} onSlide={(v) => slide((s) => { s.light.power = v; })} onEnd={slideEnd} /></section>
    </div>
  );
}
/** ลองใส่ของขนาดจริง ดูว่าใบนี้จุอะไรได้ (ดูเฉย ๆ ไม่บันทึก) */
export function StuffPanel({ S, m, keys, setKeys }: Pick<PanelProps, "S" | "m"> & { keys: StuffKey[]; setKeys: (k: StuffKey[]) => void }) {
  const t = useT(), room = roomOf(S, m); if (!room) return null; const got = fitStuff(S, m, keys), bad = got.filter((p) => !p.ok);
  return <section data-stuff className="space-y-2"><h2 className={H}>{t("ลองใส่ของ", "Try things inside")}</h2><p className="text-xs text-slate-500">{t(`ขนาดจริง ที่ว่างข้างในราว ${room[0].toFixed(0)} × ${room[1].toFixed(0)} × ${room[2].toFixed(1)} ซม.`, `Real sizes. Space inside is about ${room[0].toFixed(0)} × ${room[1].toFixed(0)} × ${room[2].toFixed(1)} cm`)}</p>
    <div className="grid grid-cols-5 gap-1">{STUFF.map((k) => { const on = keys.includes(k.key), no = bad.some((b) => b.key === k.key); return <button key={k.key} type="button" data-stuff-key={k.key} aria-pressed={on} onClick={() => setKeys(on ? keys.filter((x) => x !== k.key) : [...keys, k.key])} className={`${tile(on)} ${no ? "!border-amber-400 !bg-amber-50 !text-amber-900" : ""}`}><svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke={k.col} strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true"><path d={k.art} /></svg>{t(...k.name)}</button>; })}</div>
    {keys.length > 0 && <p role="status" className={`text-xs ${bad.length ? "text-amber-800" : "text-emerald-700"}`}>{bad.length ? t(`ใส่ไม่พอดี: ${bad.map((b) => b.name[0]).join(" · ")}`, `Does not fit: ${bad.map((b) => b.name[1]).join(", ")}`) : t("ใส่ได้ครบทุกชิ้น", "Everything fits")}</p>}</section>;
}
