"use client";
/**
 * 🔩 คลังอะไหล่ (บนสุดของแท็บอะไหล่): ค้น/เลือกหมวด → กดรูปเพื่อวาง → ลากย้ายบน 3 มิติ · ปรับขนาด หมุน ดัด สี · ชุดสำเร็จ · รายการที่วางแล้ว
 *   สูตรและคำสั่ง lib/bag-reverse-addons · ภาพบนปุ่ม ./addon-3d (shootAddons)
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput } from "@/components/color-picker";
import { ComponentPicker } from "@/components/material-picker";
import { useToast } from "@/components/toast";
import { loadThree } from "@/lib/three-loader";
import { moodRoom } from "@/components/bag-look-3d/mood";
import type { BomComponent } from "@/app/api/bom/components/route";
import { ADD_GROUP, ADD_KINDS, ADD_LIM, ADD_METAL, ADDONS, MAX_ADDONS, addDef, type AddGroup, type AddKind, type AddMetal, type Addon } from "@/lib/bag-reverse-addon-kinds";
import { ADD_SETS, addColour, addHosts, addMetal, addNew, addonOf, addonRows, addId, cloneAddon, cornersAddon, hostAddon, isAddon, mirrorAddon, removeAddon, restoreAddon, rowAddon, sizeAddon, turnTo, type AddonModel } from "@/lib/bag-reverse-addons";
import { clamp, type PartId, type PieceId } from "@/lib/bag-reverse";
import { addonShot, shootAddons, shotKey } from "./addon-3d";
import { PosePanel } from "./pose-panel";
import { Slide, type PanelProps } from "./panels";

const ModelPicker = dynamic(() => import("@/components/model-library/picker").then((x) => x.ModelPicker), { ssr: false });
const BTN = "inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border px-2.5 py-1 text-xs disabled:opacity-40", idle = "border-slate-200 bg-white text-slate-700 hover:bg-slate-50", picked = "border-blue-300 bg-blue-50 font-medium text-blue-800";
const GROUPS = Object.keys(ADD_GROUP) as AddGroup[], METALS = Object.keys(ADD_METAL) as AddMetal[], SHELF = ADD_KINDS.filter((k) => k !== "model");

type Props = PanelProps & { m: AddonModel; pick: (id: PartId) => void; failed: (id: PartId) => boolean };
export function AddonPanel(p: Props) {
  const { S, m, canEdit, change, sel, pick } = p, t = useT(), toast = useToast(), [group, setGroup] = useState<AddGroup | "all">("all"), [q, setQ] = useState(""), [, seen] = useState(0), [model, setModel] = useState(false), [open, setOpen] = useState(true);
  const look = SHELF.map((k) => shotKey(S, k)).join(), a = addonOf(S, sel), full = S.ad.length >= MAX_ADDONS, rows = addonRows(m), live = m.addons().length, lost = S.ad.length - live;
  useEffect(() => { let stop = () => undefined as void, off = false; void loadThree().then((T) => { if (!off) stop = shootAddons(T, S, SHELF, (x) => moodRoom(x, { mood: "studio", dir: -35 }), () => seen((n) => n + 1)); }).catch(() => undefined); return () => { off = true; stop(); }; }, [look]);   // eslint-disable-line react-hooks/exhaustive-deps -- ถ่ายใหม่เฉพาะเมื่อสีเปลี่ยน
  const shelf = useMemo(() => { const w = q.trim().toLowerCase(); return SHELF.filter((k) => { const d = addDef(k); return w ? `${d.name.join(" ")} ${d.word ?? ""} ${k} ${ADD_GROUP[d.group].join(" ")}`.toLowerCase().includes(w) : group === "all" || d.group === group; }); }, [q, group]);
  const put = (k: AddKind) => { let id: PartId | null = null; change((s) => { id = addNew(s, m, k); }); if (id && sel !== id) pick(id); };
  const sets = ADD_SETS.filter((s) => !s.need || m.ids().includes(s.need));
  return <div className="space-y-5">
    {a && isAddon(sel) && <AddonEdit key={a.k} {...p} a={a} />}
    {canEdit && <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2"><h2 className="text-sm font-semibold text-slate-800">{t("คลังอะไหล่", "Hardware library")}</h2>{a && <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-xs text-blue-700 hover:underline">{open ? t("ย่อ", "Hide") : t("เปิดคลัง", "Show")}</button>}</div>
      {(open || !a) && <>
        <p className="text-xs text-slate-500">{full ? t(`วางครบ ${MAX_ADDONS} ตัวแล้ว เอาบางตัวออกก่อน`, `All ${MAX_ADDONS} used; remove some first`) : t("กดรูปเพื่อวาง แล้วลากย้ายบนกระเป๋าได้เลย ข้ามไปชิ้นอื่นก็ได้", "Press a picture to place it, then drag it anywhere on the bag, even onto another piece")}</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่ออะไหล่", "Search hardware")} aria-label={t("ค้นชื่ออะไหล่", "Search hardware")} className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />
        {!q.trim() && <div className="flex flex-wrap gap-1" role="group" aria-label={t("หมวดอะไหล่", "Hardware groups")}>{(["all", ...GROUPS] as const).map((g) => <button key={g} type="button" data-add-group={g} aria-pressed={group === g} onClick={() => setGroup(g)} className={`${BTN} px-2 ${group === g ? picked : idle}`}>{g === "all" ? t("ทั้งหมด", "All") : t(...ADD_GROUP[g])}</button>)}</div>}
        <div data-add-shelf className="grid max-h-[21rem] grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">{shelf.map((k) => { const im = addonShot(shotKey(S, k)); return <button key={k} type="button" data-add={k} disabled={full} onClick={() => put(k)} title={t(...ADDONS[k].name)} className="flex min-w-0 flex-col items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 text-center text-[11px] leading-tight text-slate-700 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50">
          {im ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={im} alt="" width={62} height={62} className="h-[62px] w-[62px]" /> : <span className="h-[62px] w-[62px] animate-pulse rounded bg-slate-100" />}<span className="line-clamp-2 min-h-[2.2em]">{t(...ADDONS[k].name)}</span></button>; })}</div>
        {!shelf.length && <p className="text-xs text-slate-500">{t("ไม่พบอะไหล่ชื่อนี้ ลองคำสั้นลง หรือใช้โมเดลจากคลัง", "Nothing by that name. Try a shorter word, or use a library model")}</p>}
        <button type="button" disabled={full} onClick={() => setModel(true)} className={`${BTN} ${idle} w-full`}><Icon value="i:box" />{t("วางโมเดล 3 มิติของจริงจากคลัง", "Place a real 3D model from the library")}</button>
      </>}
    </section>}
    {canEdit && !a && <section className="space-y-2"><h2 className="text-sm font-semibold text-slate-800">{t("ชุดสำเร็จ", "Ready-made sets")}</h2>
      <div className="grid grid-cols-2 gap-1.5">{sets.map((s) => <button key={s.key} type="button" data-add-set={s.key} disabled={full} title={t(...s.how)} onClick={() => { const before = S.ad; change((x) => s.make(x, m)); toast.undo(t(`ใส่${s.name[0]}แล้ว`, `${s.name[1]} added`), () => change((x) => { x.ad = before.map((y) => ({ ...y })); })); }} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5 text-left text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"><svg viewBox="0 0 44 44" className="h-10 w-10 shrink-0" aria-hidden="true"><path d={s.art} fill="none" stroke="#475569" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /></svg><span>{t(...s.name)}</span></button>)}</div></section>}
    {(live > 0 || lost > 0) && <section className="space-y-2"><div className="flex items-baseline justify-between gap-2"><h2 className="text-sm font-semibold text-slate-800">{t(`วางแล้ว ${live} ตัว`, `${live} placed`)}</h2>{canEdit && S.ad.length > 1 && <button type="button" onClick={() => { const before = S.ad; p.clearSel(); change((x) => { x.ad = []; }); toast.undo(t("เอาอะไหล่ที่วางออกหมดแล้ว", "All placed hardware removed"), () => change((x) => { x.ad = before.map((y) => ({ ...y })); })); }} className="text-xs text-slate-600 hover:underline">{t("เอาออกหมด", "Remove all")}</button>}</div>
      <ul className="space-y-1">{rows.map((r) => { const on = r.ks.some((k) => addId(k) === sel), next = r.ks[(r.ks.findIndex((k) => addId(k) === sel) + 1) % r.ks.length], im = addonShot(shotKey(S, r.kind)); return <li key={r.key}><button type="button" data-add-row={r.kind} aria-pressed={on} onClick={() => { if (addId(next) !== sel) pick(addId(next)); }} className={`flex min-h-9 w-full items-center gap-2 rounded-lg border px-2 py-1 text-left text-xs ${on ? picked : idle}`}>
        {im && /* eslint-disable-next-line @next/next/no-img-element */ <img src={im} alt="" width={28} height={28} className="h-7 w-7 shrink-0" />}<span className="min-w-0 flex-1"><span className="block truncate">{t(...r.name)}</span><span className="block truncate text-slate-500">{r.mat ? `${r.mat.code} ` : ""}{r.size} {t("มม.", "mm")}{r.fin ? ` · ${t(...ADD_METAL[r.fin].name)}` : ""}</span></span><span className="shrink-0 tabular-nums">{r.n} {t("ตัว", "pcs")}</span></button></li>; })}</ul>
      {lost > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900"><span className="min-w-0 flex-1">{t(`อีก ${lost} ตัวอยู่บนชิ้นที่ไม่มีในใบนี้แล้ว`, `${lost} more sit on pieces this bag no longer has`)}</span>{canEdit && <button type="button" onClick={() => change((s) => { const ok = new Set(addHosts(m)); for (const x of s.ad) if (!ok.has(x.on)) x.on = "F"; })} className={`${BTN} ${idle}`}>{t("ย้ายมาชิ้นหน้า", "Move to the front")}</button>}</div>}
    </section>}
    {model && <ModelPicker open onClose={() => setModel(false)} title={t("เลือกโมเดลอะไหล่", "Pick a hardware model")} onPick={(x) => { let id: PartId | null = null; const mm = clamp(Math.round(Math.max(x.w ?? 0, x.h ?? 0, x.d ?? 0) * 10) || 30, 3, 300); change((s) => { id = addNew(s, m, "model"); const n = addonOf(s, id); if (n) Object.assign(n, { w: mm, h: mm, mold: { ref: x.model_ref, name: x.name } }); }); if (id) pick(id); }} />}
  </div>;
}

/** แก้ตัวที่เลือก */
function AddonEdit({ S, m, canEdit, change, slide, slideEnd, clearSel, pick, a, failed }: Props & { a: Addon }) {
  const t = useT(), toast = useToast(), [n, setN] = useState(5), d = addDef(a.kind), id = addId(a.k), hosts = addHosts(m), full = S.ad.length >= MAX_ADDONS, set = (f: (x: Addon) => void) => (s: typeof S) => { const x = addonOf(s, id); if (x) f(x); };
  const row = (k: keyof typeof ADD_LIM, label: string, unit: string, min: number, max: number, step = 1) => <Slide label={label} value={a[k] ?? 0} min={min} max={max} step={step} unit={unit} disabled={!canEdit} onEnd={slideEnd} onSlide={(v) => slide(set((x) => { if (k === "w" || k === "h" || k === "t") sizeAddon(x, k, v); else x[k] = Math.round(v); }))} />;
  const made = (f: (s: typeof S) => PartId | null) => { let r: PartId | null = null; change((s) => { r = f(s); }); if (r) pick(r); }, mm = t("มม.", "mm"), metal = d.metal !== false && !a.mold, body = !!d.body && !a.mold, bends = !(d.group === "stud" && d.fix === "hole") && !d.hang;
  return <section data-addon-edit className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
    <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold text-slate-800">{t(...m.name(id))}</h2><p className="text-xs text-slate-600">{canEdit ? t("ลากบนกระเป๋าเพื่อย้าย หรือปรับตัวเลขด้านล่าง", "Drag it on the bag to move it, or use the numbers below") : t(...m.hint(id))}</p></div><button type="button" onClick={clearSel} aria-label={t("ปิดการแก้อะไหล่นี้", "Stop editing this part")} className={`${BTN} ${idle}`}><Icon value="i:x" /></button></div>
    {failed(id) && <p className="text-xs text-rose-700">{t("เปิดไฟล์โมเดลไม่ได้ ใช้กล่องแทนไปก่อน", "Could not open the model; showing a block")}</p>}
    <label className="flex items-center gap-2 text-xs text-slate-700">{t("อยู่บน", "Sits on")}<select value={a.on} disabled={!canEdit} onChange={(e) => { const on = e.target.value as PieceId; change((s) => hostAddon(s, a.k, on)); }} className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2">{hosts.map((h) => <option key={h} value={h}>{t(...m.name(h))}</option>)}</select></label>
    <div className="space-y-1.5">
      {row("w", d.free ? t("ยาว", "Length") : t("กว้าง", "Width"), mm, 3, Math.min(400, Math.max(a.w, d.free ? 300 : d.size[0] * 3)), 0.5)}
      {d.fix !== "hole" && row("h", d.free && d.fix !== "tabs" ? t("หน้ากว้าง", "Breadth") : t("สูง", "Height"), mm, 3, Math.min(300, Math.max(a.h, d.size[1] * 3)), 0.5)}
      {row("t", d.group === "ring" || d.group === "hook" ? t("เส้นหนา", "Wire") : t("หนา", "Thickness"), mm, 0.5, Math.max(a.t, Math.ceil(d.size[2] * 2.5)), 0.1)}
      {bends && row("bend", d.fix === "tabs" || d.soft ? t("นูนออก", "Bulge") : t("โค้งนูน", "Curve"), "%", d.soft ? 0 : -100, 100, 5)}
      {bends && (d.free || d.fix === "tabs") && row("side", t("โค้งข้าง", "Side bend"), "%", -100, 100, 5)}
      {d.tilt != null && row("tilt", t("ยกตั้ง", "Stand up"), "°", 0, 180, 5)}
    </div>
    <PosePanel m={m} S={S} g={id} canEdit={canEdit} change={change} slide={slide} slideEnd={slideEnd} />
    {canEdit && metal && <div className="space-y-1"><p className="text-xs text-slate-700">{t("สีโลหะ", "Metal")}</p><div className="flex flex-wrap gap-1.5" role="group" aria-label={t("สีโลหะ", "Metal")}>{([null, ...METALS] as const).map((k) => { const on = (a.fin ?? null) === k, name = k ? t(...ADD_METAL[k].name) : t("ตามหัวซิป", "Same as the zip"); return <button key={k ?? "zip"} type="button" title={name} aria-label={name} aria-pressed={on} onClick={() => change(set((x) => { if (k) x.fin = k; else delete x.fin; }))} className={`grid h-8 min-w-8 place-items-center rounded-full border-2 px-0.5 ${on ? "border-blue-600" : "border-transparent"}`}><span className="block h-6 w-6 rounded-full border border-slate-300" style={{ background: `linear-gradient(135deg,#fff,${k ? ADD_METAL[k].hex : addMetal(S, {}).hex} 38%,${k ? ADD_METAL[k].hex : addMetal(S, {}).hex} 62%,#0003)` }}>{!k && <span className="grid h-full place-items-center text-[10px] text-slate-800">Z</span>}</span></button>; })}</div>
      {a.fin && S.ad.length > 1 && <button type="button" onClick={() => { const f = a.fin; change((s) => { for (const x of s.ad) x.fin = f; }); }} className="text-xs text-blue-700 hover:underline">{t("ใช้สีนี้กับอะไหล่ที่วางทุกตัว", "Use this on every placed part")}</button>}</div>}
    {canEdit && body && <div className="flex items-center gap-2 text-xs text-slate-700"><span className="flex-1">{d.body === "plastic" ? t("สีพลาสติก", "Plastic colour") : t("สีหนัง/ผ้า", "Leather/cloth colour")}</span>{a.col && <button type="button" onClick={() => change(set((x) => { delete x.col; }))} className="text-blue-700 hover:underline">{t("ตามสีสาย", "Match the strap")}</button>}<ColorInput value={addColour(S, a)} allowText={false} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) change(set((x) => { x.col = v.toLowerCase(); })); }} /></div>}
    {canEdit ? <div className="flex items-center gap-1.5"><div className="min-w-0 flex-1"><ComponentPicker sku={a.mat?.code ?? ""} name={a.mat?.name ?? ""} imageKey={a.mat?.image} placeholder={t("เลือกของจริงจากวัตถุดิบ", "Pick the real material")} onPick={(c: BomComponent) => change((s) => { const mat = { id: c.id, code: c.code, name: c.name, image: c.image_key }; for (const x of s.ad) if (x.k === a.k || (x.kind === a.kind && x.w === a.w && !x.mat)) x.mat = mat; })} /></div>{a.mat && <button type="button" aria-label={t("เอาวัตถุดิบออก", "Clear the material")} onClick={() => change(set((x) => { delete x.mat; }))} className={`${BTN} ${idle}`}><Icon value="i:x" /></button>}</div> : a.mat && <p className="text-xs text-slate-700">{a.mat.code} {a.mat.name}</p>}
    {canEdit && <>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" data-add-copy disabled={full} onClick={() => made((s) => cloneAddon(s, a.k, { x: clamp(a.x + (a.x > 0.35 ? -0.1 : 0.1), -0.5, 0.5) }))} className={`${BTN} ${idle}`}><Icon value="i:copy" />{t("ทำซ้ำ", "Duplicate")}</button>
        <button type="button" data-add-mirror disabled={full} onClick={() => made((s) => mirrorAddon(s, a.k))} className={`${BTN} ${idle}`}><Icon value="i:arrows-exchange" />{t("อีกข้าง", "Other side")}</button>
        <button type="button" data-add-corners disabled={full} onClick={() => change((s) => { cornersAddon(s, a.k); })} className={`${BTN} ${idle}`}>{t("ครบ 4 มุม", "All 4 corners")}</button>
        <button type="button" onClick={() => change(set((x) => { x.x = 0; }))} className={`${BTN} ${idle}`}>{t("กึ่งกลาง", "Centre")}</button>
        <button type="button" onClick={() => change(set((x) => { x.rot = turnTo(x.rot + 90); }))} className={`${BTN} ${idle}`}>{t("หมุน 90°", "Turn 90°")}</button>
        {(a.bend !== 0 || a.side !== 0) && <button type="button" onClick={() => change(set((x) => { x.bend = 0; x.side = 0; }))} className={`${BTN} ${idle}`}>{t("ดัดกลับตรง", "Straighten")}</button>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">{t("เรียงเป็นแถว", "Make a row of")}<input type="number" min={2} max={20} value={n} onChange={(e) => setN(Number(e.target.value))} aria-label={t("จำนวนในแถว", "How many in the row")} className="h-8 w-14 rounded-md border border-slate-200 bg-white px-1.5 text-right" />{t("ตัว", "pcs")}{(["x", "y"] as const).map((w) => <button key={w} type="button" data-add-line={w} disabled={full || !(n >= 2)} onClick={() => change((s) => { rowAddon(s, m, a.k, clamp(Math.round(n), 2, 20), w); })} className={`${BTN} ${idle}`}>{w === "x" ? t("แนวนอน", "Across") : t("แนวตั้ง", "Down")}</button>)}</div>
      <button type="button" data-add-remove onClick={() => { const old = { ...a }; clearSel(); change((s) => removeAddon(s, old.k)); toast.undo(t("เอาอะไหล่ออกแล้ว", "Part removed"), () => change((s) => restoreAddon(s, old))); }} className={`${BTN} ${idle} text-rose-700`}><Icon value="i:trash" />{t("เอาตัวนี้ออก", "Remove this part")}</button>
    </>}
  </section>;
}
