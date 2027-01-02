"use client";

/** 🧩 ชิ้นในฉากขยับ: รายการ (หน้าสุดอยู่บน) + แผงของชิ้นที่เลือก (ขนาด หมุน ท่าเข้า ท่าขยับ เวลา ลำดับ ทำซ้ำ ลบ) */
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { r2ImageUrl } from "@/lib/r2-image";
import { SCENE_FONTS, SCENE_IDLES, SCENE_INKS, SCENE_INS, isSceneArt, maxStart, sceneArtUrl, type SceneDoc, type ScenePiece, type ScenePos, type SceneSize } from "@/lib/studio-scene";
import { BTN, IN } from "./detail-parts";

const MINI = "flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30";
export function usePieceName() { const t = useT(); return (p: Pick<ScenePiece, "kind" | "th" | "en" | "text">) => (p.kind === "text" ? p.text?.trim() || `${t(p.th, p.en)} (${t("ว่าง", "empty")})` : t(p.th, p.en)); }

export function SceneList({ list, sel, canEdit, onSel, onHide, menuOf }: { list: ScenePiece[]; sel: string | null; canEdit: boolean; onSel: (id: string) => void; onHide: (id: string, v: boolean) => void; menuOf: (id: string) => ContextMenuItem[] }) {
  const t = useT(), menu = useContextMenu(), name = usePieceName(), off = list.filter((p) => p.hide).length;
  return (
    <section className="space-y-1.5">
      <h3 className="text-sm font-semibold text-slate-700">{t("ชิ้นในฉาก", "Pieces in the scene")} <span className="font-normal text-slate-400">{list.length}{off ? t(` · ซ่อน ${off}`, ` · ${off} hidden`) : ""}</span></h3>
      <p className="text-[12px] text-slate-500">{t("บนสุด = อยู่หน้าสุด กดชิ้นแล้วลากบนภาพได้ คลิกขวาหรือกดค้างมีคำสั่งเพิ่ม", "Top of the list = in front. Pick a piece, then drag it on the picture. Right-click or press and hold for more")}</p>
      <ul className="space-y-1">
        {[...list].reverse().map((p) => { const n = name(p); return (
          <li key={p.id} {...(canEdit ? menu.bind(() => menuOf(p.id), { title: n }) : {})} className={`flex items-center gap-1 rounded-lg border p-1 ${sel === p.id ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
            <button type="button" aria-pressed={sel === p.id} onClick={() => onSel(p.id)} className={`flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] ${p.hide ? "text-slate-400 line-through" : "text-slate-700"}`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-200 text-slate-600 ${p.hide ? "opacity-40" : ""}`}>{p.kind === "text" ? <Icon name="typography" /> : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={isSceneArt(p.key) ? sceneArtUrl(p.key) : r2ImageUrl(p.key, 120) ?? ""} alt="" loading="lazy" draggable={false} className="h-full w-full object-contain p-0.5" />)}</span>
              <span className="truncate">{n}</span>
            </button>
            {canEdit && <button type="button" className={MINI} aria-pressed={!p.hide} title={p.hide ? t("โชว์", "Show") : t("ซ่อน", "Hide")} aria-label={`${p.hide ? t("โชว์", "Show") : t("ซ่อน", "Hide")} ${n}`} onClick={() => onHide(p.id, !p.hide)}><Icon value={p.hide ? "i:eye-off" : "i:eye"} /></button>}
          </li>); })}
      </ul>
      {menu.element}
    </section>
  );
}

export function ScenePieceSettings({ p, size, doc, at, first, last, full, busy, onPatch, onMove, onOrder, onCopy, onDelete, photo }: {
  p: ScenePiece; size: string; doc: SceneDoc; at: ScenePos; first: boolean; last: boolean; full: boolean; busy: boolean; onPatch: (v: Partial<ScenePiece>) => void; onMove: (v: Partial<ScenePos>) => void; onOrder: (d: 1 | -1) => void; onCopy: () => void; onDelete: () => void;
  /** คำสั่งของรูปกระเป๋า */ photo: { onSku: () => void; onLib: () => void; onImages?: () => void; onOriginal?: () => void; onCut?: () => void };
}) {
  const t = useT(), late = maxStart(doc), lab = "block space-y-1 text-[13px] text-slate-600";
  return (
    <div className="space-y-4">
      {p.kind === "text" && <div className="space-y-3">
        <label className={lab}>{t("คำ", "Words")}<input className={IN} maxLength={80} value={p.text ?? ""} onChange={(e) => onPatch({ text: e.target.value })} placeholder={t("พิมพ์คำที่จะขึ้นบนภาพ", "Type the words to show")} /></label>
        <div className={lab}><Choice use="one" label={t("แบบตัวอักษร", "Font")} value={p.font ?? "brush"} onChange={(font) => onPatch({ font })} options={SCENE_FONTS} /></div>
        <div className={lab}><Choice use="one" label={t("สีตัวอักษร", "Text colour")} value={p.ink ?? "gold"} onChange={(ink) => onPatch({ ink })} options={SCENE_INKS} /></div>
      </div>}
      {p.kind === "photo" && <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={busy} onClick={photo.onSku}><Icon name="package" /> {t("เปลี่ยนสินค้า", "Change product")}</button>
        <button type="button" className={BTN} disabled={busy} onClick={photo.onLib}><Icon name="photo" /> {t("เปลี่ยนรูป", "Change photo")}</button>
        {photo.onImages && <button type="button" className={BTN} disabled={busy} onClick={photo.onImages}>{t("รูปอื่นของสินค้านี้", "Other photos of this product")}</button>}
        {photo.onOriginal && <button type="button" className={BTN} disabled={busy} onClick={photo.onOriginal}>{t("ใช้รูปก่อนตัดพื้น", "Use the original")}</button>}
        {photo.onCut && <button type="button" className={BTN} disabled={busy} onClick={photo.onCut}><Icon name="scissors" /> {t("ตัดพื้นใหม่", "Cut out again")}</button>}
      </div>}
      <div className="space-y-3">
        <RangeInput label={t("ขนาด", "Size")} ariaLabel={t("ขนาด", "Size")} unit="%" min={4} max={100} hardMin={3} hardMax={200} value={Math.round(at.w / 10.8)} defaultValue={Math.round(at.w / 10.8)} onChange={(v) => onMove({ w: v * 10.8 })} />
        <RangeInput label={t("หมุน", "Rotate")} ariaLabel={t("หมุน", "Rotate")} unit="°" min={-180} max={180} hardMin={-180} hardMax={180} value={Math.round(at.rot)} defaultValue={0} onChange={(v) => onMove({ rot: v })} />
      </div>
      <label className={lab}>{t("เข้าฉาก", "Enters")}<select className={IN} value={p.in} onChange={(e) => onPatch({ in: e.target.value as ScenePiece["in"] })}>{SCENE_INS.map((o) => <option key={o.key} value={o.key}>{t(o.label, o.label_en)}</option>)}</select></label>
      {p.in !== "none" && <RangeInput label={t("เข้าที่วินาที", "Enters at")} ariaLabel={t("เข้าที่วินาที", "Enters at")} unit={t("วิ", "s")} min={0} max={late} hardMin={0} hardMax={late} step={0.1} value={p.t} defaultValue={2} onChange={(v) => onPatch({ t: v })} />}
      <label className={lab}>{t("ท่าขยับ", "Movement")}<select className={IN} value={p.idle} onChange={(e) => onPatch({ idle: e.target.value as ScenePiece["idle"] })}>{SCENE_IDLES.map((o) => <option key={o.key} value={o.key}>{t(o.label, o.label_en)}</option>)}</select></label>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-slate-600">
        <ToggleSwitch on={!p.hide} onChange={(v) => onPatch({ hide: !v })} label={t("โชว์ชิ้นนี้", "Show this piece")} />
        {p.kind !== "text" && <ToggleSwitch on={!!p.flip} onChange={(flip) => onPatch({ flip })} label={t("กลับซ้าย-ขวา", "Flip")} />}
        {p.kind === "art" && <ToggleSwitch on={!!p.string} onChange={(string) => onPatch({ string })} label={t("มีสายห้อยจากด้านบน", "Hangs on a string")} />}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={last} onClick={() => onOrder(1)}><Icon value="i:chevron-up" /> {t("ขึ้นหน้า", "Forward")}</button>
        <button type="button" className={BTN} disabled={first} onClick={() => onOrder(-1)}><Icon value="i:chevron-down" /> {t("ไปหลัง", "Backward")}</button>
        <button type="button" className={BTN} disabled={full} onClick={onCopy} title="Ctrl+D"><Icon value="i:copy" /> {t("ทำซ้ำ", "Duplicate")}</button>
        <button type="button" className={`${BTN} text-rose-600`} onClick={onDelete} title="Delete"><Icon name="trash" /> {t("ลบ", "Delete")}</button>
      </div>
      <p className="text-[12px] text-slate-500">{t(`ตำแหน่ง ขนาด และการหมุน ใช้เฉพาะ ${size} อย่างอื่นใช้ทุกขนาด ลูกศรบนแป้นพิมพ์ขยับทีละนิดได้`, `Position, size and rotation apply to ${size} only; everything else applies to both. Arrow keys nudge it`)}</p>
    </div>
  );
}
