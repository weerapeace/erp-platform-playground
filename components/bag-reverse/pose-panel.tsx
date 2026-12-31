"use client";
/** 🧭 แถบเลื่อน X Y Z (มม.) และหมุน X Y Z (องศา) ของอะไหล่ 1 ตัว — สูตร lib/bag-reverse-pose · สีแกนตรงกับลูกศรบนภาพ 3 มิติ */
import { useT } from "@/components/i18n";
import type { BagModel, L2, ReverseState } from "@/lib/bag-reverse";
import { axisRows, flatten, isPosed, setAxis, type AxisKey, type Grip } from "@/lib/bag-reverse-pose";
import { Slide, type Change } from "./panels";

export const AXIS_COLOR = { x: "#c81e1e", y: "#15803d", z: "#1d4ed8" } as const;
const NAME: Record<AxisKey, L2> = { x: ["X ซ้ายขวา", "X across"], y: ["Y ขึ้นลง", "Y up/down"], z: ["Z ลอย/จม", "Z out/in"], rx: ["X ก้มเงย", "X tip"], ry: ["Y หันข้าง", "Y swivel"], rz: ["Z หมุน", "Z spin"] };
export function PosePanel({ m, S, g, canEdit, change, slide, slideEnd }: { m: BagModel; S: ReverseState; g: Grip; canEdit: boolean; change: Change; slide: Change; slideEnd: () => void }) {
  const t = useT(), rows = axisRows(m, S, g), part = (keys: AxisKey[], unit: string) => rows.filter((r) => keys.includes(r.k)).map((r) => <Slide key={r.k} label={t(...NAME[r.k])} dot={AXIS_COLOR[r.k.slice(-1) as "x" | "y" | "z"]} value={r.value} min={r.min} max={r.max} step={1} unit={unit} disabled={!canEdit} onEnd={slideEnd} onSlide={(v) => slide((s) => setAxis(m, s, g, r.k, v))} />);
  return <div data-pose={g} className="space-y-1.5">
    <p className="text-xs font-medium text-slate-700">{t("เลื่อน", "Move")}</p>{part(["x", "y", "z"], t("มม.", "mm"))}
    <p className="pt-1 text-xs font-medium text-slate-700">{t("หมุน", "Rotate")}</p>{part(["rx", "ry", "rz"], "°")}
    <p className="text-xs text-slate-500">{g === "ring" ? t("มีผลเฉพาะภาพ 3 มิติ จุดเย็บหูห่วงไม่เลื่อน", "3D view only; the loop's sewing point stays") : g === "clo" ? t("ตัวปิดอยู่กึ่งกลางฝาเสมอ จึงไม่มีแกน X ส่วน Z และการหมุนมีผลเฉพาะภาพ 3 มิติ", "The closure stays centred on the flap, so there is no X. Z and rotation are 3D only") : g === "lab" ? t("X Y ย้ายจุดเย็บบนแพทเทิร์นด้วย ส่วน Z และการหมุนมีผลเฉพาะภาพ 3 มิติ", "X and Y also move the sewing point. Z and rotation are 3D only") : t("X Y และหมุน Z ย้ายรอยบนแพทเทิร์นด้วย ส่วน Z และการเอียงมีผลเฉพาะภาพ 3 มิติ", "X, Y and Z spin also move the pattern mark. Z and tilt are 3D only")}</p>
    {canEdit && isPosed(S, g) && <button type="button" data-pose-flat onClick={() => change((s) => flatten(s, g))} className="inline-flex min-h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("กลับไปแนบผิว", "Lay flat again")}</button>}
  </div>;
}
