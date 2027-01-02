"use client";

/** 🧩 ชิ้นส่วนที่วางเพิ่มบนเทมเพลต: แผงซ้าย = เลือกชิ้น + ลำดับซ้อน · แผงขวา = ขนาด หมุน ความจาง อยู่หน้า/หลังรูป */
import dynamic from "next/dynamic";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import { ELEMENT_MAX, decorOf, elementName, elementUrl, orderElement, patchElement, posIn, type DraftElement, type ElementPos } from "@/lib/studio-tpl-elements";
import { AlbumPieces } from "./album-pieces";
import { cutOut } from "./cut-photo";
import { BTN } from "./detail-parts";
import { FxSection, type FxHist } from "./fx-section";
import { StickerPanel, StickerTint, type ThemeSwatch } from "./sticker-panel";

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const MINI = "flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30";
/** กว้าง ÷ สูงของรูปในคลัง */
const ratioOf = (key: string) => new Promise<number>((ok, no) => { const i = new Image(); i.onload = () => ok(i.naturalWidth / Math.max(1, i.naturalHeight)); i.onerror = () => no(new Error("image")); i.src = r2ImageUrl(key, 600) ?? ""; });

export function ElementPanel({ list, active, onPick, onAdd, onList, onDelete, swatches }: { /** สีของธีมไว้เปลี่ยนสีสติกเกอร์ */ swatches: ThemeSwatch[]; list: DraftElement[]; active: string | null; onPick: (id: string) => void; onAdd: (x: { key: string; label: string; ratio: number }) => void; onList: (v: DraftElement[]) => void; onDelete: (id: string) => void }) {
  const t = useT(), toast = useToast(), [lib, setLib] = useState(false), [from, setFrom] = useState<"sticker" | "album">("sticker"), full = list.length >= ELEMENT_MAX;
  const place = async (key: string, label: string) => onAdd({ key, label, ratio: await ratioOf(key) });
  const fromLib = async (key: string, label: string) => { try { await place(key, label); } catch { toast.error(t("โหลดรูปนี้ไม่ได้ เลือกรูปอื่น", "Couldn't load that picture. Pick another one")); } };
  return (
    <>
      {list.length > 0 && <section className="space-y-1.5">
        <h3 className="text-sm font-semibold text-slate-700">{t(`บนภาพ ${list.length} ชิ้น`, `On the picture: ${list.length}`)}</h3>
        <ul className="space-y-1">
          {[...list].reverse().map((e) => { const i = list.indexOf(e); return (
            <li key={e.id} className={`flex items-center gap-1 rounded-lg border p-1 ${active === e.id ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
              <button type="button" aria-pressed={active === e.id} onClick={() => onPick(e.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] text-slate-700">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={elementUrl(e.key, 160) || undefined} alt="" className="h-9 w-9 shrink-0 rounded bg-slate-100 object-contain" />
                <span className="truncate">{elementName(e, t("th", "en") === "en")}{e.back && <span className="text-slate-400"> · {t("หลังรูป", "behind")}</span>}</span>
              </button>
              <button type="button" className={MINI} disabled={i === list.length - 1} title={t("ขึ้นข้างหน้า", "Bring forward")} aria-label={t("ขึ้นข้างหน้า", "Bring forward")} onClick={() => onList(orderElement(list, e.id, 1))}><Icon value="i:chevron-up" /></button>
              <button type="button" className={MINI} disabled={i === 0} title={t("ลงข้างหลัง", "Send backward")} aria-label={t("ลงข้างหลัง", "Send backward")} onClick={() => onList(orderElement(list, e.id, -1))}><Icon value="i:chevron-down" /></button>
              <button type="button" className={`${MINI} hover:text-rose-600`} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")} onClick={() => onDelete(e.id)}><Icon name="trash" /></button>
            </li>
          ); })}
        </ul>
      </section>}
      <Choice use="one" fill value={from} onChange={(k) => setFrom(k === "album" ? "album" : "sticker")} options={[{ key: "sticker", label: "สติกเกอร์กลาง", label_en: "Stickers" }, { key: "album", label: "อัลบั้มรูป", label_en: "Albums" }]} />
      {from === "sticker" ? <StickerPanel swatches={swatches} disabled={full} onAdd={place} /> : <AlbumPieces disabled={full} onAdd={place} />}
      <div className="space-y-1.5">
        <button type="button" className={BTN} disabled={full} onClick={() => setLib(true)}><Icon name="library" /> {t("เลือกรูปอื่นจากคลัง", "Another picture from the library")}</button>
        {full && <p className="text-[12px] text-slate-500">{t(`วางได้สูงสุด ${ELEMENT_MAX} ชิ้น`, `Up to ${ELEMENT_MAX} elements`)}</p>}
      </div>
      {lib && <AssetPicker open typeFilter="image" title={t("เลือกรูปเป็นชิ้นส่วน", "Pick a picture to add")} favoriteKey="studio-template" onClose={() => setLib(false)} onSelect={(a) => { setLib(false); const x = a[0]; if (x?.r2_key) void fromLib(x.r2_key, x.title ?? x.file_name ?? ""); }} />}
    </>
  );
}

export function ElementSettings({ fx, swatches, e, size, list, onList, onMove, onCopy, onDelete, onWords }: { /** ตัวหนังสือ: ไปแก้คำและสไตล์ */ onWords?: () => void; /** ย้อนกลับ + ดูต้นฉบับ ของหน้าแก้ */ fx: { hist: FxHist; onCompare: (on: boolean) => void }; swatches: ThemeSwatch[]; e: DraftElement; size: string; list: DraftElement[]; onList: (f: (cur: DraftElement[]) => DraftElement[]) => void; onMove: (p: Partial<ElementPos>) => void; onCopy: () => void; onDelete: () => void }) {
  const t = useT(), toast = useToast(), p = posIn(e, size), [busy, setBusy] = useState(false);
  const cut = async () => {
    setBusy(true);
    try { const key = await cutOut(e.key, e.label, t("บันทึกรูปที่ตัดไม่สำเร็จ", "Couldn't save the cut-out")), ratio = await ratioOf(key); onList((cur) => cur.map((x) => (x.id === e.id && x.key === e.key ? { ...x, key, ratio } : x))); }
    catch (err) { toast.error((err as Error).message || t("ตัดพื้นหลังไม่สำเร็จ", "Couldn't remove the background")); } finally { setBusy(false); }
  };
  const patch = (x: Parameters<typeof patchElement>[2]) => onList((cur) => patchElement(cur, e.id, x));
  return (
    <div className="space-y-4">
      {onWords && <button type="button" className={`${BTN} w-full justify-center`} onClick={onWords}><Icon name="typography" /> {t("แก้คำและสไตล์", "Edit words and style")}</button>}
      <div className="space-y-3">
        <RangeInput label={t("ขนาด", "Size")} ariaLabel={t("ขนาด", "Size")} unit="%" min={3} max={100} hardMin={2} hardMax={300} value={Math.round(p.w * 100)} defaultValue={25} onChange={(v) => onMove({ w: v / 100 })} />
        <RangeInput label={t("หมุน", "Rotate")} ariaLabel={t("หมุน", "Rotate")} unit="°" min={-180} max={180} hardMin={-180} hardMax={180} value={Math.round(p.rot)} defaultValue={0} onChange={(v) => onMove({ rot: v })} />
        <RangeInput label={t("ความทึบ", "Opacity")} ariaLabel={t("ความทึบ", "Opacity")} unit="%" min={5} max={100} hardMin={5} hardMax={100} value={e.opacity} defaultValue={100} onChange={(v) => patch({ opacity: Math.round(v) })} />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-slate-600">
        <ToggleSwitch on={!e.back} onChange={(v) => patch({ back: !v })} label={t("อยู่หน้ารูป", "In front of the photo")} />
        <ToggleSwitch on={e.flip} onChange={(v) => patch({ flip: v })} label={t("กลับซ้าย-ขวา", "Flip")} />
      </div>
      <StickerTint itemKey={e.key} swatches={swatches} onKey={(key) => onList((cur) => cur.map((x) => (x.id === e.id ? { ...x, key } : x)))} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={list.length >= ELEMENT_MAX} onClick={onCopy} title="Ctrl+D"><Icon value="i:copy" /> {t("ทำซ้ำ", "Duplicate")}</button>
        {!decorOf(e.key) && !onWords && <button type="button" className={BTN} disabled={busy} onClick={() => void cut()}><Icon name="scissors" /> {busy ? t("กำลังตัด…", "Cutting…") : t("ตัดพื้นหลัง", "Cut out")}</button>}
        <button type="button" className={`${BTN} text-rose-600`} onClick={onDelete} title="Delete"><Icon name="trash" /> {t("ลบ", "Delete")}</button>
      </div>
      <FxSection id={e.id} src={e.key} label={elementName(e, true)} ratio={e.ratio} look={e.look} onLook={(look) => patch({ look })} flip={e.flip} onFlip={(v) => patch({ flip: v })} {...fx}
        onAll={list.length > 1 ? (look) => { const was = new Map(list.map((x) => [x.id, x.look])); onList((cur) => cur.map((x) => ({ ...x, look }))); toast.undo(t(`แต่งเหมือนกันแล้ว ${list.length} ชิ้น`, `Same look on ${list.length} elements`), () => onList((cur) => cur.map((x) => ({ ...x, look: was.get(x.id) })))); } : undefined}
        allLabel={t("ใช้การแต่งนี้กับชิ้นส่วนทุกชิ้น", "Use this look on every element")} onEdited={onWords ? undefined : (key, ratio) => patch({ key, ratio })} />
      <p className="text-[12px] text-slate-500">{t("ขนาดและตำแหน่งจำแยกแต่ละขนาดภาพ ลูกศรบนแป้นพิมพ์ขยับทีละนิดได้", "Size and position are kept separately for each picture size. Arrow keys nudge it")}</p>
    </div>
  );
}
