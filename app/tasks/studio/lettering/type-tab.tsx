"use client";

/** 🔤 แท็บ "พิมพ์คำเอง": 2 บรรทัด + คลังคำโปร + สไตล์ 6 หมวด + รูปประกอบ + สี → เห็นบนแบนเนอร์ทันที → เก็บไว้ / PNG / ใส่ Photoshop / ทำให้ขยับ */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { GOLD, LETTERING_COLORS, LETTERING_STYLES, LINE_MAX, backdropFor, colorHex, letteringStyle, letteringWords, type Lettering } from "@/lib/studio-lettering";
import { ART_GROUPS, ART_STYLES, METAL_COLORS, artStyle, metalPsdUrl, type ArtGroup } from "@/lib/studio-lettering-styles";
import { studioWrite } from "../use-studio";
import { WordBank } from "../ps-templates/word-bank";
import { DecorPick } from "./decor-pick";
import { drawLettering, drawStage, fitWidth, loadLetteringFonts, pngBlob, type LetteringDraft } from "./lettering-render";
import { SavedGrid, urlOf, type LetteringApi } from "./saved-grid";
import { sendLettering, useSafeUndo } from "./use-letterings";

const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const IN = "mt-1 w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800 focus:border-violet-500 focus:outline-none";
const START: LetteringDraft = { line1: "Happy", line2: "New Year", style_key: "brush", color: GOLD, decor: null };
const draftOf = (x: Lettering): LetteringDraft => ({ line1: x.line1, line2: x.line2, style_key: artStyle(x.style_key)?.key ?? letteringStyle(x.style_key).key, color: x.color ?? GOLD, decor: x.decor });
type Group = "classic" | ArtGroup;
const groupOf = (k: string): Group => artStyle(k)?.group ?? "classic";
const stylesIn = (g: Group) => (g === "classic" ? LETTERING_STYLES : ART_STYLES.filter((x) => x.group === g));
const homeColor = (k: string) => artStyle(k)?.color ?? GOLD;
/** เปลี่ยนสไตล์: ยังใช้สีตั้งต้นของสไตล์เดิมอยู่ = ใช้สีตั้งต้นของสไตล์ใหม่ · เลือกสีเองแล้ว = คงสีนั้น */
const withStyle = (d: LetteringDraft, k: string): LetteringDraft => ({ ...d, style_key: k, color: d.color === homeColor(d.style_key) ? homeColor(k) : d.color });
const backOf = (d: LetteringDraft) => artStyle(d.style_key)?.back ?? (backdropFor(d.color) === "red" ? "#a5141b" : "#f3eadb");
/** ช่องของคลังคำ: ใช้แค่หัวเรื่องบน/ล่าง */
const BANK = [{ id: "line1", label: "หัวเรื่องบน", label_en: "Top line", text: "" }, { id: "line2", label: "หัวเรื่องล่าง", label_en: "Bottom line", text: "" }];
export const saveFile = (blob: Blob, name: string) => { const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "lettering"}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };

export function TypeTab({ api, trash, onMove }: { api: LetteringApi; trash: boolean; /** ส่งรูปตัวหนังสือที่ทำอยู่ไปแท็บขยับ */ onMove: (art: HTMLCanvasElement, name: string, back: string) => void }) {
  const t = useT(), toast = useToast(), router = useRouter();
  const [d, setD] = useState<LetteringDraft>(START);
  const undo = useSafeUndo();
  const [group, setGroup] = useState<Group>("classic");
  const [saved, setSaved] = useState<Lettering | null>(null);
  const [fonts, setFonts] = useState<"loading" | "ok" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLCanvasElement>(null), thumbs = useRef<Record<string, HTMLCanvasElement | null>>({}), run = useRef(0);
  const set = (p: Partial<LetteringDraft>) => setD((x) => ({ ...x, ...p }));
  const empty = !d.line1.trim() && !d.line2.trim(), dirty = !saved || JSON.stringify(draftOf(saved)) !== JSON.stringify({ ...d, line1: d.line1.trim(), line2: d.line2.trim() });
  const rows = api.rows.filter((x) => x.kind === "typed");

  const paint = async () => {
    const me = ++run.current;
    const ok = (await Promise.all([d, ...stylesIn(group).map((s) => withStyle(d, s.key))].map(loadLetteringFonts))).every(Boolean);
    if (me !== run.current) return;
    setFonts(ok ? "ok" : "error");
    if (stage.current) drawStage(stage.current, drawLettering(d, 900, 530), backOf(d));
    for (const s of stylesIn(group)) {
      await new Promise((r) => setTimeout(r)); if (me !== run.current) return; // พักระหว่างแบบ พิมพ์ต่อได้ไม่สะดุด
      const one = withStyle(d, s.key), c = thumbs.current[s.key], g = c?.getContext("2d"), a = c && g ? drawLettering(one, 360, 212) : null;
      if (!c || !g) continue;
      c.width = 360; c.height = 220; g.fillStyle = backOf(one); g.fillRect(0, 0, 360, 220);
      if (a) { const k = Math.min(300 / a.width, 170 / a.height, 1); g.drawImage(a, 180 - (a.width * k) / 2, 110 - (a.height * k) / 2, a.width * k, a.height * k); }
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const h = setTimeout(() => void paint(), 120); return () => clearTimeout(h); }, [d, group, trash]);

  /** รูปเต็มขนาด · ฟอนต์ยังไม่มา = ไม่ยอมออกไฟล์ (จะได้ฟอนต์ผิด) */
  const fullArt = async (): Promise<HTMLCanvasElement> => {
    if (!(await loadLetteringFonts(d))) { setFonts("error"); throw new Error(t("โหลดฟอนต์หรือรูปไม่สำเร็จ เช็กอินเทอร์เน็ตแล้วลองใหม่", "Couldn't load the fonts or picture. Check the connection and try again")); }
    const c = drawLettering(d);
    if (!c) throw new Error(t("พิมพ์คำอย่างน้อย 1 บรรทัดก่อน", "Type at least one line first"));
    return fitWidth(c);
  };
  const full = async (): Promise<Blob> => pngBlob(await fullArt());
  const fields = (x: LetteringDraft) => ({ line1: x.line1, line2: x.line2, style_key: x.style_key, color: x.color, decor: x.decor ?? "" });
  const save = async (): Promise<Lettering> => {
    const file = await full();
    const was = saved;
    const x = was ? await sendLettering<Lettering>(urlOf(was), "PATCH", file, { ...fields(d), updated_at: was.updated_at }) : (await sendLettering<Lettering[]>("/api/studio/letterings", "POST", file, { kind: "typed", ...fields(d) }))[0];
    setSaved(x); setD(draftOf(x)); await api.reload();
    return x;
  };
  const wrap = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const keep = () => wrap(async () => {
    const was = saved, before = was ? draftOf(was) : null, x = await save();
    undo(was ? t("บันทึกที่แก้แล้ว", "Changes saved") : t("เก็บไว้แล้ว", "Saved"), async () => {
      if (!was || !before) { await studioWrite(urlOf(x), "DELETE"); setSaved(null); }
      else { await loadLetteringFonts(before); const c = drawLettering(before); if (!c) return; const y = await sendLettering<Lettering>(urlOf(x), "PATCH", await pngBlob(fitWidth(c)), { ...fields(before), updated_at: x.updated_at }); setSaved(y); setD(before); setGroup(groupOf(before.style_key)); }
      await api.reload();
    });
  });
  const toPhotoshop = () => wrap(async () => { const x = dirty ? await save() : (saved as Lettering); router.push(`/tasks/studio/ps-templates?lettering=${x.id}`); });
  const open = (x: Lettering) => {
    const prev = { d, saved }, lost = dirty && !empty && JSON.stringify(d) !== JSON.stringify(START);
    setD(draftOf(x)); setSaved(x); setGroup(groupOf(draftOf(x).style_key)); stage.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (lost) undo(t("เปิดชุดที่เก็บไว้แทนคำที่พิมพ์ค้าง", "Opened the saved set instead of your unsaved words"), () => { setD(prev.d); setSaved(prev.saved); setGroup(groupOf(prev.d.style_key)); });
  };
  const metal = artStyle(d.style_key)?.group === "metal", psd = metalPsdUrl(d.style_key);
  const price = !!artStyle(d.style_key)?.price;
  const shade = d.color === GOLD || d.color === homeColor(d.style_key) || (metal ? METAL_COLORS : LETTERING_COLORS).some((c) => c.value === d.color) ? null : { color: d.color, th: "", en: "" };

  const grid = <SavedGrid api={api} rows={rows} trash={trash} activeId={saved?.id ?? null} onPick={open} onGone={(id) => { if (saved?.id === id) setSaved(null); }} empty={t("ยังไม่มีชุดที่เก็บไว้ พิมพ์คำแล้วกด \"เก็บไว้\"", "Nothing saved yet. Type some words and press \"Save\"")} />;
  if (trash) return grid;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="order-2 space-y-3 lg:order-1">
          {saved && <p className="rounded-lg bg-sky-50 p-2 text-[13px] text-sky-800">{t(`กำลังแก้ชุด "${letteringWords(saved)}"`, `Editing "${letteringWords(saved)}"`)} · <button type="button" className="underline" onClick={() => setSaved(null)}>{t("เก็บเป็นชุดใหม่แทน", "Save as a new set instead")}</button></p>}
          <div className="grid grid-cols-2 gap-2">
            {(["line1", "line2"] as const).map((k, i) => <label key={k} className="text-[12px] text-slate-500">{price ? (i ? t("ราคาใหม่", "New price") : t("ราคาเดิม (ขีดฆ่า)", "Old price (crossed out)")) : t(`บรรทัด ${i + 1}`, `Line ${i + 1}`)}<input className={IN} maxLength={LINE_MAX} placeholder={price ? (i ? "฿590" : "฿1,290") : undefined} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} /></label>)}
          </div>
          <WordBank texts={BANK} canEdit={api.can.edit} onApply={(w) => set({ line1: (w.line1 ?? "").slice(0, LINE_MAX), line2: (w.line2 ?? "").slice(0, LINE_MAX) })} />
          <Choice use="one" collapseAt={false} collapseAtMobile={false} value={group} onChange={setGroup} options={[{ key: "classic" as Group, label: "ตัวเขียน/เรียบ", label_en: "Classic" }, ...ART_GROUPS.map((g) => ({ key: g.key as Group, label: g.th, label_en: g.en }))]} />
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-3" role="group" aria-label={t("สไตล์", "Style")}>
            {stylesIn(group).map((s) => (
              <button key={s.key} type="button" aria-pressed={d.style_key === s.key} onClick={() => setD((x) => withStyle(x, s.key))} className={`overflow-hidden rounded-xl border text-left ${d.style_key === s.key ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300"}`}>
                <canvas ref={(c) => { thumbs.current[s.key] = c; }} width={360} height={220} className="block w-full" aria-hidden />
                <span className="block px-2 py-1.5 text-[13px] text-slate-700">{t(s.th, s.en)}</span>
              </button>
            ))}
          </div>
          <DecorPick value={d.decor} onChange={(decor) => set({ decor })} />
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[...(metal ? METAL_COLORS : [...(artStyle(d.style_key) ? [{ value: homeColor(d.style_key), hex: homeColor(d.style_key), th: "สีของสไตล์", en: "Style colour" }] : []), ...LETTERING_COLORS.filter((c) => !artStyle(d.style_key) || (c.value !== GOLD && c.value !== homeColor(d.style_key)))])].map((c) => (
                <button key={c.value} type="button" aria-pressed={d.color === c.value} onClick={() => set({ color: c.value })} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] ${d.color === c.value ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-300 bg-white text-slate-700"}`}>
                  <span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: colorHex(c.value) }} />{t(c.th, c.en)}
                </button>
              ))}
            </div>
            <ColorFamilyPicker set="general" value={shade} allowClear={false} onChange={(v) => { if (v) set({ color: v.color.toLowerCase() }); }} />
          </div>
        </div>
        <div className="order-1 space-y-2 lg:sticky lg:top-3 lg:order-2 lg:self-start">
          <div className="relative">
            <canvas ref={stage} width={720} height={900} role="img" aria-label={t("ตัวอย่างบนแบนเนอร์", "Preview on a banner")} className="mx-auto block max-h-[46vh] max-w-full rounded-xl lg:max-h-[68vh]" />
            {fonts === "loading" && <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] text-slate-600">{t("กำลังโหลดฟอนต์…", "Loading fonts…")}</span>}
          </div>
          {fonts === "error" && <p className="text-[12px] text-rose-600">{t("โหลดฟอนต์ไม่ครบ ตัวอย่างอาจไม่ตรง", "Some fonts didn't load, so the preview may be off")} <button type="button" className="underline" onClick={() => void paint()}>{t("ลองใหม่", "Retry")}</button></p>}
          <div className="flex flex-wrap justify-center gap-2">
            {api.can.edit && <SaveButton onSave={keep} saving={busy} disabled={empty || !dirty} label={saved ? t("บันทึกที่แก้", "Save changes") : t("เก็บไว้", "Save")} />}
            <button type="button" className={BTN} disabled={busy || empty} onClick={() => void wrap(async () => saveFile(await full(), `${d.line1} ${d.line2}`))}><Icon name="download" /> {t("PNG พื้นใส", "Transparent PNG")}</button>
            {psd && <a href={psd} target="_blank" rel="noreferrer" className={BTN} title={t("ไฟล์ต้นฉบับใน Google Drive ดับเบิลคลิกแก้คำเองใน Photoshop", "The source file on Google Drive. Double-click the layer in Photoshop to change the words")}><Icon name="download" /> {t("ไฟล์ PSD แบบนี้", "PSD of this style")}</a>}
            {api.can.edit && <button type="button" className={BTN} disabled={busy || empty} onClick={() => void toPhotoshop()}><Icon name="send" /> {t("ใส่ Photoshop", "Use in Photoshop")}</button>}
            <button type="button" className={BTN} disabled={busy || empty} onClick={() => void wrap(async () => onMove(await fullArt(), letteringWords(d), backOf(d)))}><Icon name="movie" /> {t("ทำให้ขยับ", "Animate")}</button>
          </div>
        </div>
      </div>
      <section className="space-y-2"><h2 className="text-sm font-semibold text-slate-700">{t("ชุดที่เก็บไว้", "Saved sets")}</h2>{grid}</section>
    </div>
  );
}
