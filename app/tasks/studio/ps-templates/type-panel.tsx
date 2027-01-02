"use client";

/**
 * 🔤 แท็บ Typography ในหมวด "คำ" ของหน้าแก้เทมเพลต (เจ้าของเลือกแบบ A + ข้อ 1–6 · 2027-01-02)
 *   พิมพ์คำ → กดสไตล์ = ขึ้นบนภาพทันที · วางแล้วแก้คำ/สไตล์/สี/รูปประกอบ ภาพเปลี่ยนตาม · "ที่เก็บไว้" = ชุดของทีม
 *   ของกลาง: StylePick · LetteringColor · DecorPick · LetteringCard · Choice · Popover
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import { Popover } from "@/components/popover";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { GOLD, LINE_MAX, isReady, type Lettering } from "@/lib/studio-lettering";
import { artStyle } from "@/lib/studio-lettering-styles";
import { psdDownloadHref } from "@/lib/studio-psd-templates";
import { METAL_PSDS, typeKey, typeLabel, type TypeSpec } from "@/lib/studio-type-art";
import { DecorPick } from "../lettering/decor-pick";
import { LetteringCard } from "../lettering/lettering-card";
import { LetteringColor, StylePick, groupOf, withStyle, type StyleGroup } from "../lettering/type-pick";
import { useLetterings } from "../lettering/use-letterings";
import { BTN, IN } from "./detail-parts";
import { drawType } from "./type-art";

/** ตัวหนังสือที่วางบนภาพ · key = ที่อยู่รูป (เสมือนหรือจริง) */
export type TypeArt = { key: string; label: string; width: number; height: number; /** ชุดในคลัง */ from?: Lettering };
export function TypePanel({ start, current, placed, name, asHead, onPut, onRemove, onAdjust }: {
  /** คำเริ่มต้น (หัวเรื่องของแบบ) */ start: [string, string]; /** คำและสไตล์ของชุดที่กำลังแก้ · null = ยังไม่ได้วาง หรือเป็นรูปที่แก้คำไม่ได้ */ current: TypeSpec | null;
  /** มีชุดวางอยู่ไหม */ placed: boolean; name: string; /** วางแทนหัวเรื่องของแบบ */ asHead: boolean; onPut: (x: TypeArt) => void; onRemove: () => void; /** เปิดแผงขนาด/ตำแหน่ง */ onAdjust: () => void;
}) {
  const t = useT(), toast = useToast(), [tab, setTab] = useState<"make" | "saved">("make");
  const [d, setD] = useState<TypeSpec>(() => current ?? { line1: start[0].slice(0, LINE_MAX), line2: start[1].slice(0, LINE_MAX), style_key: "brush", color: GOLD, decor: null });
  const [group, setGroup] = useState<StyleGroup>(groupOf(d.style_key)), [busy, setBusy] = useState(false);
  // เลือกชุดอื่น / ย้อนกลับ → ช่องพิมพ์ตามชุดนั้น · ที่เราเพิ่งวางเองไม่ต้องตาม (ไม่งั้นเคาะเว้นวรรคแล้วหาย)
  const now = current ? typeKey(current) : "", mine = useRef(now), run = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { if (now === mine.current) return; mine.current = now; run.current++; clearTimeout(timer.current); if (current) { setD(current); setGroup(groupOf(current.style_key)); } }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), []);
  const put = useRef(onPut); put.current = onPut;
  const place = async (x: TypeSpec) => {
    const key = typeKey(x), me = ++run.current;
    if (!key) return;
    setBusy(true);
    try { const z = await drawType(key); if (me !== run.current) return; mine.current = key; put.current({ key, label: typeLabel(x).trim(), ...z }); }
    catch (e) { if (me === run.current) toast.error((e as Error).message); } finally { if (me === run.current) setBusy(false); }
  };
  /** แก้ค่า: วางอยู่แล้ว = ภาพเปลี่ยนตาม (พิมพ์ = รอหยุดพิมพ์แป๊บหนึ่ง) */
  const change = (p: Partial<TypeSpec>, wait = 0) => { const x = { ...d, ...p }; setD(x); clearTimeout(timer.current); if (current) timer.current = setTimeout(() => void place(x), wait); };
  const style = (k: string) => {
    const x = withStyle(d, k); setD(x); clearTimeout(timer.current);
    if (!typeKey(x)) { toast.warning(t("พิมพ์คำก่อน แล้วค่อยเลือกสไตล์", "Type some words first, then pick a style")); return; }
    void place(x);
  };
  const price = !!artStyle(d.style_key)?.price, empty = !typeKey(d);
  return (
    <section className="space-y-3">
      {placed && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-2.5 py-2 text-[12px] text-violet-800">
        <span className="min-w-0 flex-1 basis-32 truncate" aria-live="polite">{busy ? t("กำลังวาด…", "Drawing…") : t(`บนภาพ: ${name}`, `On the picture: ${name}`)}</span>
        <button type="button" className="underline" onClick={onAdjust}>{t("ขนาด/ตำแหน่ง", "Size/position")}</button>
        <button type="button" className="text-rose-600 underline" onClick={onRemove}>{t("เอาออก", "Remove")}</button>
      </div>}
      <Choice use="one" fill value={tab} onChange={(k) => setTab(k === "saved" ? "saved" : "make")} options={[{ key: "make", label: "พิมพ์คำ", label_en: "Type words" }, { key: "saved", label: "ที่เก็บไว้", label_en: "Saved" }]} />
      {tab === "saved" ? <SavedPick onPick={(x) => { run.current++; clearTimeout(timer.current); setBusy(false); put.current({ key: x.r2_key, label: typeLabel(x), width: x.width, height: x.height, from: x }); if (x.kind === "typed") setTab("make"); }} /> : <>
        {placed && !current && <p className="text-[12px] text-amber-700">{t("ชุดที่วางอยู่เป็นรูป แก้คำไม่ได้ กดสไตล์ข้างล่างเพื่อใช้คำที่พิมพ์แทน", "The one on the picture is an image, so its words can't be edited. Pick a style below to use your typed words instead")}</p>}
        <div className="grid grid-cols-2 gap-2">{(["line1", "line2"] as const).map((k, i) => <label key={k} className="text-[12px] text-slate-500">{price ? (i ? t("ราคาใหม่", "New price") : t("ราคาเดิม", "Old price")) : t(`บรรทัด ${i + 1}`, `Line ${i + 1}`)}<input className={`${IN} mt-1`} maxLength={LINE_MAX} value={d[k]} onChange={(e) => change({ [k]: e.target.value }, 350)} /></label>)}</div>
        {!current && <p className="text-[12px] text-slate-500">{asHead ? t("กดสไตล์ที่ชอบ จะขึ้นแทนหัวเรื่องของแบบทันที", "Pick a style and it replaces the design's headline right away") : t("กดสไตล์ที่ชอบ จะวางบนภาพทันที แล้วลากย้ายได้", "Pick a style and it goes on the picture right away. Drag to move it")}</p>}
        <StylePick small d={d} group={group} onGroup={setGroup} active={current ? d.style_key : null} onPick={style} />
        <h3 className="text-[13px] font-medium text-slate-700">{t("สี", "Colour")}</h3>
        <LetteringColor d={d} onChange={(color) => change({ color })} />
        <DecorPick value={d.decor} onChange={(decor) => change({ decor })} />
        {empty && current && <p className="text-[12px] text-amber-700">{t("ยังไม่มีคำ ภาพยังเป็นคำเดิมอยู่", "No words yet, so the picture still shows the previous ones")}</p>}
      </>}
      <div className="border-t border-slate-100 pt-3">
        <Popover width={280} trigger={(toggle, open) => <button type="button" aria-expanded={open} className={`${BTN} w-full justify-center`} onClick={toggle}><Icon name="download" /> {t("ไฟล์ Photoshop ชุดโลหะ", "Metal effects for Photoshop")}</button>}>
          {() => <div className="space-y-1 p-2">
            <p className="px-2 pb-1 text-[12px] text-slate-500">{t("ผิวฟอยล์และรอยขัดละเอียดกว่าบนเว็บ เปิดใน Photoshop แล้วแก้คำได้", "Finer foil and brushed texture than on the web. Open in Photoshop and change the words")}</p>
            {METAL_PSDS.map((x) => <a key={x.id} href={psdDownloadHref(x.id, t(x.th, x.en))} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100"><span className="min-w-0 flex-1">{t(x.th, x.en)}</span><span className="text-[11px] text-slate-400">{x.mb} MB</span></a>)}
          </div>}
        </Popover>
      </div>
    </section>
  );
}

function SavedPick({ onPick }: { onPick: (x: Lettering) => void }) {
  const t = useT(), api = useLetterings(), rows = api.rows.filter(isReady);
  if (api.loading) return <LoadingState variant="cards" rows={3} />;
  if (api.error) return <ErrorState title={t("โหลดตัวหนังสือไม่สำเร็จ", "Couldn't load the lettering")} hint={api.error} onRetry={() => void api.reload()} />;
  return <>
    {rows.length ? <ul className="grid grid-cols-2 gap-2">{rows.map((x) => <LetteringCard key={x.id} x={x} onPick={() => onPick(x)} badge={x.kind === "ai" ? t("รูป แก้คำไม่ได้", "Image, words fixed") : undefined} />)}</ul>
      : <EmptyState icon={<Icon name="typography" />} title={t("ยังไม่มีชุดที่เก็บไว้", "Nothing saved yet")} hint={t("พิมพ์คำในแท็บแรก หรือทำในหน้าตัวหนังสือ", "Type words in the first tab, or make one on the Lettering page")} />}
    <Link href="/tasks/studio/lettering" className="text-[12px] text-slate-500 hover:text-violet-700">{t("จัดการชุดที่หน้าตัวหนังสือ", "Manage sets on the Lettering page")}</Link>
  </>;
}
