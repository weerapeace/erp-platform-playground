"use client";
/** ซิปในงานแกะแบบ: เบอร์และสีโลหะ (ทุกปุ่มมีรูป · ชนิด หัว หาง ปลาย อยู่ที่ ./library-panel) + แถบรูดใต้ภาพ 3 มิติ (ใช้คีย์บอร์ดได้) */
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { type PartId, type ReverseState } from "@/lib/bag-reverse";
import { ZIP_HOW, ZIP_METAL, zipName, ZIP_SIZES_OF, metalHex, zipSize } from "@/lib/bag-reverse-look";
import type { PocketModel } from "@/lib/bag-reverse-pockets";
import { FINISH_HEX } from "@/lib/bag-look";
import type { Change } from "./panels";
import type { BagScene } from "./scene";

export const tile = (on: boolean) => `flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 py-1.5 text-center text-xs leading-tight disabled:opacity-50 ${on ? "border-blue-500 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
/** รูปซิปย่อ 56×30: ครึ่งซ้ายเปิด ครึ่งขวาปิด */
export function ZipArt({ kind, tape, metal, k = 1 }: { kind: string; tape: string; metal: string; k?: number }) {
  const tooth = kind === "metal" ? metal : "#ffffff", hid = kind === "zi" || kind === "water" || kind === "rev", step = kind === "coil" ? 3 : kind === "metal" ? 4 : 5, up = (x: number) => (x < 24 ? 6 * (1 - x / 24) : 0), teeth: ReactNode[] = [];
  for (let x = 2; x < 56; x += step) for (const s of [-1, 1]) { if (hid && x > 22) continue; const y = 15 + s * (up(x) + 0.4), a = x + (s > 0 ? step / 2 : 0); teeth.push(kind === "coil" ? <circle key={`${x}${s}`} cx={a} cy={y} r={1.3 * k} fill={tooth} fillOpacity={0.85} /> : <rect key={`${x}${s}`} x={a} y={y - 1.7 * k} width={(kind === "metal" ? 2 : 3) * k} height={3.4 * k} rx={kind === "metal" ? 0.3 : 1.2} fill={tooth} />); }
  return <svg viewBox="0 0 56 30" className="h-8 w-full" aria-hidden="true"><path d="M0 1H56V15H24L0 9ZM0 29H56V15H24L0 21Z" fill={tape} stroke="#94a3b8" strokeWidth={0.5} />{kind === "water" && <path d="M26 6H54M26 24H54" stroke="#fff" strokeOpacity={0.45} strokeWidth={2} />}{hid && <path d="M24 15H56" stroke="#00000055" strokeWidth={1} />}{teeth}<path d="M19 9.5h7l4 3v5l-4 3h-7z" fill={metal} stroke="#475569" strokeWidth={0.6} /></svg>;
}
type P = { S: ReverseState; canEdit: boolean; change: Change };
export function ZipSizeMetal({ S, canEdit, change }: P) {
  const t = useT(), { zip: kind, zf } = S.hw, size = zipSize(kind, S.hz.zipS), metal = metalHex(S), sizes = ZIP_SIZES_OF[kind] ?? [5];
  return <div className="space-y-2">
    <p className="text-xs text-slate-500">{`${t(...zipName(S))} · ${t(...ZIP_HOW[kind])}`}</p>
    <div className="flex items-end gap-1.5"><span className="w-12 shrink-0 self-center text-xs text-slate-600">{t("เบอร์", "Size")}</span>{sizes.map((n) => <button key={n} type="button" data-zip-size={n} disabled={!canEdit || sizes.length < 2} aria-pressed={size === n} onClick={() => { if (n !== size) change((s) => { s.hz.zipS = n; }); }} className={`${tile(size === n)} w-14`}><span className="block w-full" style={{ transform: `scaleY(${0.45 + n * 0.055})` }}><ZipArt kind={kind} tape={S.col.zip} metal={metal} /></span>#{n}</button>)}</div>
    <div className="flex items-center gap-1.5"><span className="w-12 shrink-0 text-xs text-slate-600">{t("โลหะ", "Metal")}</span><div className="grid flex-1 grid-cols-5 gap-1" role="group" aria-label={t("สีโลหะ", "Metal colour")}>{Object.entries(ZIP_METAL).map(([k, n]) => { const c = k === "match" ? S.col.zip : FINISH_HEX[k as keyof typeof FINISH_HEX]; return <button key={k} type="button" data-zip-metal={k} disabled={!canEdit} aria-pressed={zf === k} onClick={() => { if (k !== zf) change((s) => { s.hw.zf = k; }); }} className={tile(zf === k)}><span className="h-5 w-5 rounded-full border border-slate-300" style={{ background: `radial-gradient(circle at 32% 28%, #fff, ${c} 45%)` }} />{t(...n)}</button>; })}</div></div>
  </div>;
}
/** แถบรูดซิปทุกเส้น (ตรงกับหัวซิปในภาพเสมอ) · sig = เปลี่ยนเมื่อจำนวนซิปเปลี่ยน */
export function ZipBars({ scene, m, sig }: { scene: BagScene | null; m: PocketModel; sig: unknown }) {
  const t = useT(), [, bump] = useState(0);
  useEffect(() => scene?.zips.listen(() => bump((n) => n + 1)), [scene]); useEffect(() => { bump((n) => n + 1); }, [sig]);
  const list = scene?.zips.list() ?? []; if (!scene || !list.length) return null; const all = list.every((z) => scene.zips.get(z.key) > 0.5);
  return <div data-zip-bars className="flex basis-full flex-wrap items-center gap-x-4 gap-y-1">
    {list.map((z) => <label key={z.key} className="flex min-w-36 flex-1 items-center gap-2"><span className="max-w-28 truncate">{z.key === "main" ? t("รูดซิป", "Zip") : `${t("ซิป", "Zip")} ${t(...m.name(z.id as Exclude<PartId, "TR">))}`}</span><input type="range" data-zip-bar={z.key} min={0} max={1} step={0.01} value={scene.zips.get(z.key)} onChange={(e) => scene.zips.set(z.key, Number(e.target.value))} className="min-w-16 flex-1 accent-blue-600" /></label>)}
    {list.length > 1 && <button type="button" onClick={() => list.forEach((z) => scene.zips.set(z.key, all ? 0 : 1))} className="min-h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-700 hover:bg-slate-50">{all ? t("ปิดทุกซิป", "Close all") : t("เปิดทุกซิป", "Open all")}</button>}
    <span className="text-slate-500">{t("ลากหัวซิปในภาพเพื่อรูด หรือกดที่ซิปเพื่อเปิดปิด", "Drag the slider in the picture, or press the zip to open and close")}</span>
  </div>;
}
