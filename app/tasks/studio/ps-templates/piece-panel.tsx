"use client";

/** 🧩 ชิ้นตกแต่งที่มากับเทมเพลต (เขา แท่น ดอกไม้ …): รายการ "ชิ้นในแบบนี้" + แผงปรับชิ้นที่เลือก · เจ้าของเลือกแบบ A + ข้อ 1–3 · 2027-01-02 */
import type { CSSProperties } from "react";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import type { PreviewDoc, TplSize } from "@/lib/studio-psd-templates";
import { PIECE_SIZE, type PieceLook, type PieceRow } from "@/lib/studio-tpl-pieces";
import { BTN } from "./detail-parts";

const MINI = "flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100";
/** ภาพของชิ้นเดียว เต็มกรอบของชิ้นนั้น (ซ้อนทุกเลเยอร์ของมัน) */
export function PieceArt({ doc, size, id }: { doc: PreviewDoc; size: TplSize; id: string }) {
  const p = size.pieces?.find((x) => x.id === id); if (!p) return null;
  const [x, y, w, h] = p.box;
  return <div className="absolute inset-0 isolate">{doc.layers.map((l, i) => (l.t === "art" && l.pc === id ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={i} src={l.src} alt="" draggable={false} className="absolute max-w-none" style={{ left: `${((l.x / doc.w - x) / w) * 100}%`, top: `${((l.y / doc.h - y) / h) * 100}%`, width: `${(l.w / doc.w / w) * 100}%`, height: `${(l.h / doc.h / h) * 100}%`, opacity: l.opacity, mixBlendMode: (l.blend === "source-over" ? "normal" : l.blend) as CSSProperties["mixBlendMode"] }} />
  ) : null))}</div>;
}

export function PieceList({ rows, doc, size, active, onPick, onHide, menuOf }: { rows: PieceRow[]; doc: PreviewDoc | null; size: TplSize; active: string | null; onPick: (id: string) => void; onHide: (id: string, hide: boolean) => void; menuOf: (id: string) => ContextMenuItem[] }) {
  const t = useT(), menu = useContextMenu(), off = rows.filter((r) => r.look.hide).length;
  if (!rows.length) return null;
  return (
    <section className="space-y-1.5">
      <h3 className="text-sm font-semibold text-slate-700">{t("ชิ้นในแบบนี้", "Pieces in this design")} <span className="font-normal text-slate-400">{rows.length}{off ? t(` · ซ่อน ${off}`, ` · ${off} hidden`) : ""}</span></h3>
      <ul className="max-h-[46vh] space-y-1 overflow-y-auto">
        {rows.map((r) => { const name = t(r.th, r.en), ar = (r.box[2] * size.w) / (r.box[3] * size.h); return (
          <li key={r.id} {...menu.bind(() => menuOf(r.id), { title: name })} className={`flex items-center gap-1 rounded-lg border p-1 ${active === r.id ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
            <button type="button" aria-pressed={active === r.id} onClick={() => onPick(r.id)} className={`flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] ${r.look.hide ? "text-slate-400 line-through" : "text-slate-700"}`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-slate-200 ${r.look.hide ? "opacity-40" : ""}`}><span className="relative block" style={ar >= 1 ? { width: 32, height: 32 / ar } : { height: 32, width: 32 * ar }}>{doc && <PieceArt doc={doc} size={size} id={r.src} />}</span></span>
              <span className="truncate">{name}</span>
            </button>
            <button type="button" className={MINI} aria-pressed={!r.look.hide} title={r.look.hide ? t("โชว์", "Show") : t("ซ่อน", "Hide")} aria-label={`${r.look.hide ? t("โชว์", "Show") : t("ซ่อน", "Hide")} ${name}`} onClick={() => onHide(r.id, !r.look.hide)}><Icon value={r.look.hide ? "i:eye-off" : "i:eye"} /></button>
          </li>
        ); })}
      </ul>
      <p className="text-[12px] text-slate-500">{t("กดชิ้นแล้วลากบนภาพได้ คลิกขวาหรือกดค้างมีคำสั่งเพิ่ม", "Pick a piece, then drag it on the picture. Right-click or press and hold for more")}</p>
    </section>
  );
}

export function PieceSettings({ row, sizeLabel, many, slots, moved, onPatch, onReset, onCopy, onDrop }: { row: PieceRow; sizeLabel: string; many: boolean; /** ชื่อรูปที่วางบนชิ้นนี้ */ slots: string[]; moved: boolean; onPatch: (p: PieceLook) => void; onReset: () => void; onCopy: () => void; /** ลบสำเนา (ชิ้นของแบบลบไม่ได้ ซ่อนแทน) */ onDrop?: () => void }) {
  const t = useT(), l = row.look;
  return (
    <div className="space-y-4">
      <RangeInput label={t("ขนาด", "Size")} ariaLabel={t("ขนาด", "Size")} unit="%" min={40} max={160} hardMin={PIECE_SIZE[0]} hardMax={PIECE_SIZE[1]} value={l.size ?? 100} defaultValue={100} onChange={(v) => onPatch({ size: Math.round(v) })} />
      <ToggleSwitch on={!l.hide} onChange={(v) => onPatch({ hide: !v })} label={t("โชว์ชิ้นนี้", "Show this piece")} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} aria-pressed={l.z === 1} onClick={() => onPatch({ z: 1 })}><Icon value="i:chevron-up" /> {t("ขึ้นหน้า", "To front")}</button>
        <button type="button" className={BTN} aria-pressed={l.z === -1} onClick={() => onPatch({ z: -1 })}><Icon value="i:chevron-down" /> {t("ไปหลัง", "To back")}</button>
        <button type="button" className={BTN} onClick={onCopy} title="Ctrl+D"><Icon value="i:copy" /> {t("ทำสำเนา", "Duplicate")}</button>
        {onDrop ? <button type="button" className={`${BTN} text-rose-600`} onClick={onDrop} title="Delete"><Icon name="trash" /> {t("ลบสำเนา", "Delete copy")}</button>
          : <button type="button" className={BTN} disabled={!moved} onClick={onReset}><Icon value="i:arrow-back-up" /> {t("คืนที่เดิม", "Put back")}</button>}
      </div>
      {slots.length > 0 && <p className="text-[12px] text-slate-500">{t(`ย้ายชิ้นนี้แล้ว ${slots.join(", ")} ไปด้วย`, `Moving this also moves ${slots.join(", ")}`)}</p>}
      <p className="text-[12px] text-slate-500">{many ? t(`ตำแหน่งและขนาดใช้เฉพาะ ${sizeLabel} ส่วนซ่อน ลำดับ และสำเนา ใช้ทุกขนาด`, `Position and size apply to ${sizeLabel} only. Hiding, order and copies apply to every size`) : t("ลูกศรบนแป้นพิมพ์ขยับทีละนิดได้", "Arrow keys nudge it")}</p>
    </div>
  );
}
