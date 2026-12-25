"use client";
/** หลังวาดเส้นกรรไกร: เลือกว่าตัดจากชั้นไหน และชิ้นใหม่คือส่วนไหนของตัว */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { ToggleSwitch } from "@/components/toggle-switch";
import { alphaReader, type Srcs } from "@/lib/puppet2d/images";
import type { Pt, PuppetDoc } from "@/lib/puppet2d/types";
import { btnLine, btnMain, field, lab } from "./ui";

const inside = (p: Pt[], x: number, y: number) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i].y > y !== p[j].y > y && x < ((p[j].x - p[i].x) * (y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) r = !r; return r; };
export type Part = { key: string; th: string; en: string; bones: string[]; role?: "eye" | "mouth" | "brow" };
const limb = (s: "" | "2"): Part[] => { const a = s ? ["ซ้าย", "left"] : ["ขวา", "right"], w = s ? ["ฝั่งขวาของภาพ", "right side of the picture"] : ["ฝั่งซ้ายของภาพ", "left side of the picture"], p = (key: string, th: string, en: string, bones: string[]): Part => ({ key: key + s, th: `${th}${a[0]} (${w[0]})`, en: `${en}, ${a[1]} (${w[1]})`, bones: bones.map((b) => b + s) }); return [
  p("arm", "แขนทั้งข้าง", "Whole arm", ["arm", "fore", "hand"]), p("fore", "ปลายแขนและมือ", "Forearm and hand", ["fore", "hand"]), p("hand", "มือ", "Hand", ["hand"]),
  p("leg", "ขาทั้งข้าง", "Whole leg", ["thigh", "shin", "foot"]), p("shin", "หน้าแข้งและเท้า", "Shin and foot", ["shin", "foot"]), p("foot", "เท้า", "Foot", ["foot"]),
]; };
export const PARTS: Part[] = [
  ...limb(""), ...limb("2"),
  { key: "eye", th: "ตา", en: "Eye", bones: ["head"], role: "eye" }, { key: "brow", th: "คิ้ว", en: "Eyebrows", bones: ["head"], role: "brow" }, { key: "mouth", th: "ปาก", en: "Mouth", bones: ["head"], role: "mouth" },
  { key: "head", th: "หัว", en: "Head", bones: ["head"] }, { key: "hairs", th: "ผมสองข้าง", en: "Hair, both sides", bones: ["head", "hair", "hair2"] }, { key: "hair", th: "ผมซ้าย (ฝั่งขวาของภาพ)", en: "Hair, left (right side of the picture)", bones: ["head", "hair"] }, { key: "hair2", th: "ผมขวา (ฝั่งซ้ายของภาพ)", en: "Hair, right (left side of the picture)", bones: ["head", "hair2"] }, { key: "skirt", th: "กระโปรง", en: "Skirt", bones: ["body", "skirt"] },
  { key: "body", th: "ลำตัว", en: "Body", bones: ["body"] }, { key: "legs", th: "ขา", en: "Legs", bones: ["legs"] },
];

export function CutPanel({ doc, srcs, thumb, poly, selected, start, onStart, onHover, onCancel, onCut, onFill }: { doc: PuppetDoc; srcs: Srcs; thumb: (src: string) => string | null; poly: Pt[]; selected: string[]; onHover: (ids: string[]) => void; onCancel: () => void; start: string; onStart: (k: string) => void; onCut: (ids: string[], part: Part, label: string, keep: boolean) => void; onFill: (id: string) => void }) {
  const t = useT();
  /** ชั้นที่มีภาพในเส้น + สัดส่วนที่เป็นชั้นบนสุด (ชั้นที่ตาเห็นจริง = ติ๊กให้) */
  const found = useMemo(() => {
    const a = alphaReader(doc.layers, srcs), xs = poly.map((p) => p.x), ys = poly.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const ls = doc.layers.filter((l) => !l.hidden && !l.locked), any = new Map<string, number>(), top = new Map<string, number>(); let n = 0;
    for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / 32, y = y0 + ((y1 - y0) * (j + 0.5)) / 32; if (!inside(poly, x, y)) continue; n++;
      let seen = false; for (let q = ls.length - 1; q >= 0; q--) if (a(ls[q].id, x, y) > 0.2) { any.set(ls[q].id, (any.get(ls[q].id) ?? 0) + 1); if (!seen) { seen = true; top.set(ls[q].id, (top.get(ls[q].id) ?? 0) + 1); } }
    }
    const pick = selected.filter((id) => any.has(id));   // ที่เลือกค้างไว้แต่ไม่อยู่ในเส้น = ไม่นับ
    return ls.filter((l) => any.has(l.id)).reverse().map((l) => ({ l, on: pick.length ? pick.includes(l.id) : (top.get(l.id) ?? 0) / (n || 1) > 0.006 }));
  }, [doc.layers, srcs, poly, selected]);
  const [ids, setIds] = useState<Set<string>>(() => new Set(found.filter((f) => f.on).map((f) => f.l.id)));
  const parts = PARTS.filter((p) => p.bones.every((b) => doc.bones.some((x) => x.id === b)));
  const [part, setPart] = useState(parts.some((p) => p.key === start) ? start : parts[0]?.key ?? ""), [keep, setKeep] = useState(true);
  const P = parts.find((p) => p.key === part);
  return (
    <div className="flex flex-col gap-3 text-[13px] text-[var(--ui-text)]">
      <label className={lab}>{t("ชิ้นนี้คือ", "This piece is")}<select className={`${field} mt-1`} value={part} onChange={(e) => { setPart(e.target.value); onStart(e.target.value); }}>{parts.map((p) => <option key={p.key} value={p.key}>{t(p.th, p.en)}</option>)}</select></label>
      <div className={lab}>{t("ตัดจากชั้น", "Cut from layers")}</div>
      <div>
        {!found.length && <p className="text-[var(--ui-text-3)]">{t("ในเส้นนี้ไม่มีภาพ", "Nothing inside the outline")}</p>}
        {found.map(({ l }) => <label key={l.id} className="flex min-h-9 cursor-pointer items-center gap-2" onMouseEnter={() => onHover([l.id])} onMouseLeave={() => onHover([])}><input type="checkbox" checked={ids.has(l.id)} onChange={(e) => { const n = new Set(ids); if (e.target.checked) n.add(l.id); else n.delete(l.id); setIds(n); }} />{/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb(l.src) ?? ""} alt="" className="h-8 w-8 rounded border border-[var(--ui-border-soft)] object-contain" /><span className="truncate">{l.name}</span></label>)}
      </div>
      {P?.role ? <p className="text-[12px] text-[var(--ui-text-3)]">{t("เติมสีผิวข้างใต้ให้เอง วาดล้อมให้ชิดตา คิ้ว หรือปาก อย่าโดนผม ตาให้ทำทีละข้าง", "Skin colour is filled in underneath. Draw close around the eye, brow or mouth, avoid hair, and do one eye at a time.")}</p>
        : <ToggleSwitch size="sm" on={keep} onChange={setKeep} label={t("เหลือภาพซ้อนไว้ตามรอยตัด กันเห็นรู", "Leave artwork under the cut to hide gaps")} />}
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className={btnLine} disabled={ids.size !== 1} title={t("เลือกชั้นเดียว แล้วระบบเติมภาพเฉพาะตรงที่โปร่งใสในเส้น", "Pick one layer; only its transparent area inside the outline is filled")} onClick={() => onFill([...ids][0])}>{t("เติมภาพในเส้น", "Fill inside")}</button><button type="button" className={btnLine} onClick={onCancel}>{t("วาดใหม่", "Redraw")}</button><button type="button" className={btnMain} disabled={!ids.size || !P} onClick={() => P && onCut([...ids], P, t(P.th, P.en), keep)}>{t("ตัด", "Cut")}</button></div>
    </div>
  );
}
