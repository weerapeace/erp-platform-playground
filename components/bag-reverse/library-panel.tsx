"use client";
/** หน้าเลือกจากคลังสำเร็จรูป: ชุดซิปครบเส้น · ฟัน · หัว · หาง · ปลาย · สาย · วิธีทำสาย · วิธีเย็บ · แบบของเราเอง · จับคู่ของจริงในระบบ (ข้อมูลและกติกาอยู่ที่ lib/bag-reverse-library) */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { BomComponent } from "@/app/api/bom/components/route";
import type { BagSeam, ReverseState } from "@/lib/bag-reverse";
import type { PocketModel } from "@/lib/bag-reverse-pockets";
import { applyStitch } from "@/lib/bag-reverse-shapes";
import {
  ENDS, HEADS, MAKES, PULLS, STITCHES, STRAPS, TEETH, ZIP_SETS,
  applyMake, applyOwn, applyStrap, applyTooth, applyZipSet, endFits, endOf, headFits, headOf, ownOf, rankReal, realWant, sameZip, stitchWhy, stitchesFor, strapLook,
  type L2, type OwnData, type OwnKind,
} from "@/lib/bag-reverse-library";
import { LibArt, type ArtKind } from "./library-art";
import type { Change } from "./panels";
import { ZipSizeMetal, tile } from "./zip-panel";

type P = { S: ReverseState; m: PocketModel; canEdit: boolean; change: Change };
/** ทรงนี้มีสายสะพายเดี่ยวไหม · หูเป็นชิ้นตัดไหม · เย็บสายเองได้ไหม */
const partsOf = (m: PocketModel) => ({ sling: m.shape === "flap" || !!(m as { sling?: boolean }).sling, hands: m.shape !== "flap" && m.shown("HD"), fab: m.shape !== "flap" });
const BTN = "inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";

type Cell = { k: string; name: L2; on: boolean; /** ใช้ไม่ได้ตอนนี้เพราะ */ why?: L2 | null; art?: ReactNode; onPick: () => void };
function Grid({ kind, cells, canEdit, S, label }: { kind: ArtKind; cells: Cell[]; canEdit: boolean; S: ReverseState; label: string }) {
  const t = useT();
  return <div role="group" aria-label={label} data-lib-grid={kind} className="grid max-h-80 grid-cols-3 content-start gap-1.5 overflow-y-auto pr-0.5">{cells.map((c) => (
    <button key={c.k} type="button" data-lib={`${kind}:${c.k}`} disabled={!canEdit || !!c.why} aria-pressed={c.on} title={c.why ? t(...c.why) : t(...c.name)} onClick={() => { if (!c.on) c.onPick(); }} className={tile(c.on)}>{c.art ?? <LibArt kind={kind} k={c.k} tape={S.col.zip} zf={S.hw.zf} tooth={S.hw.tooth} />}<span>{t(...c.name)}</span>{c.why && <span className="text-slate-500">{t(...c.why)}</span>}</button>
  ))}</div>;
}
const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-slate-500">{children}</p>;

/* ───────── ซิป ───────── */
export function ZipLibrary({ S, m, canEdit, change }: P) {
  const t = useT(), [tab, setTab] = useState("set"), own = useOwn("zip"), end = endOf(m.shape, S.hw), slot = m.shape === "flap" || !m.seams().some((s) => s.key === "zip" || s.key === "ends"), tooth = TEETH[S.hw.tooth];
  return <div className="space-y-2">
    <ScrollTabs activeKey={tab} onChange={setTab} ariaLabel={t("คลังซิป", "Zip library")} items={[{ key: "set", label: t("ชุดครบเส้น", "Complete sets"), count: Object.keys(ZIP_SETS).length }, { key: "tooth", label: t("ฟันซิป", "Teeth"), count: Object.keys(TEETH).length }, { key: "end", label: t("ปลายซิป", "Zip ends"), count: Object.keys(ENDS).length }, { key: "own", label: t("ของเรา", "Ours"), count: own.list.length || null, hidden: !own.ready }]} />
    {tab === "set" && <><Grid kind="set" S={S} canEdit={canEdit} label={t("ชุดซิปครบเส้น", "Complete zip sets")} cells={Object.entries(ZIP_SETS).map(([k, z]) => ({ k, name: z.name, on: sameZip(S, z), onPick: () => change((s) => applyZipSet(s, z)) }))} /><Note>{t("กดครั้งเดียวได้ฟัน หัว หาง ปลาย และสี แล้วค่อยเปลี่ยนทีละส่วน", "One press sets teeth, slider, pull, ends and colour. Change any part after")}</Note></>}
    {tab === "tooth" && <Grid kind="tooth" S={S} canEdit={canEdit} label={t("ฟันซิป", "Zip teeth")} cells={Object.entries(TEETH).map(([k, z]) => ({ k, name: z.name, on: S.hw.tooth === k && tooth?.zip === S.hw.zip, onPick: () => change((s) => applyTooth(s, k)) }))} />}
    {tab === "end" && <><Grid kind="end" S={S} canEdit={canEdit} label={t("ปลายซิป", "Zip ends")} cells={Object.entries(ENDS).map(([k, z]) => ({ k, name: z.name, on: end === k, why: endFits(m.shape, k) ? null : slot ? ["ปลายซิปไม่โชว์ในทรงนี้", "Zip ends do not show on this shape"] : ["ใช้กับซองซิปและทรงหมอน", "For pouches and barrels"], onPick: () => change((s) => { s.hw.end = k; }) }))} /><Note>{t(...ENDS[end].how)}</Note></>}
    {tab === "own" && <OwnParts kind="zip" own={own} S={S} m={m} canEdit={canEdit} change={change} />}
    <ZipSizeMetal S={S} canEdit={canEdit} change={change} />
  </div>;
}
export function PullLibrary({ S, canEdit, change }: P) {
  const t = useT(), [tab, setTab] = useState("pull"), head = headOf(S.hw);
  return <div className="space-y-2">
    <ScrollTabs activeKey={tab} onChange={setTab} ariaLabel={t("หัวและหางซิป", "Slider and pull")} items={[{ key: "pull", label: t("หางซิป", "Pulls"), count: Object.keys(PULLS).length }, { key: "head", label: t("หัวซิป", "Sliders"), count: Object.keys(HEADS).length }]} />
    {tab === "pull" ? <Grid kind="pull" S={S} canEdit={canEdit} label={t("หางซิป", "Zip pulls")} cells={Object.entries(PULLS).map(([k, n]) => ({ k, name: n, on: S.hw.pull === k, onPick: () => change((s) => { s.hw.pull = k; }) }))} />
      : <><Grid kind="head" S={S} canEdit={canEdit} label={t("หัวซิป", "Sliders")} cells={Object.entries(HEADS).map(([k, z]) => ({ k, name: z.name, on: head === k, why: headFits(S.hw.zip, k) ? null : k === "rev" ? ["ใช้กับไนลอนกลับหลัง", "For reverse coil"] : k === "pin" && S.hw.zip !== "rev" ? ["ใช้กับซิปฟันเหล็ก", "For metal teeth"] : ["ไนลอนกลับหลังใช้หัวกลับเท่านั้น", "Reverse coil needs its own slider"], onPick: () => change((s) => { s.hw.head = k; }) }))} /><Note>{t(...HEADS[head].how)}</Note></>}
  </div>;
}

/* ───────── สาย ───────── */
export function StrapLibrary({ S, m, canEdit, change }: P) {
  const t = useT(), use = partsOf(m), [tab, setTab] = useState("strap"), own = useOwn("strap"), look = strapLook(S.hw, use.sling ? "strap" : "hand"), now = use.sling && S.hw.strap === "fab" ? null : S.hw.sp && STRAPS[S.hw.sp] === look ? S.hw.sp : null, mk = MAKES[S.hw.mk];
  return <div className="space-y-2">
    <ScrollTabs activeKey={tab} onChange={setTab} ariaLabel={t("คลังสาย", "Strap library")} items={[{ key: "strap", label: t("สายสำเร็จรูป", "Ready-made"), count: Object.keys(STRAPS).length }, { key: "make", label: t("วิธีทำสาย", "How to make"), count: Object.keys(MAKES).length }, { key: "own", label: t("ของเรา", "Ours"), count: own.list.length || null, hidden: !own.ready }]} />
    {tab === "strap" && <><Grid kind="strap" S={S} canEdit={canEdit} label={t("สายสำเร็จรูป", "Ready-made straps")} cells={Object.entries(STRAPS).map(([k, z]) => ({ k, name: z.name, on: now === k, onPick: () => change((s) => applyStrap(s, k, use)) }))} />{!use.sling && <Note>{t("หูและสายของใบนี้จะเปลี่ยนเป็นของสำเร็จรูป ไม่มีชิ้นต้องตัด", "The handles become ready-made, with no pieces to cut")}</Note>}</>}
    {tab === "make" && (m.shape === "flap" ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t("ซองฝาปิดใช้สายซื้อสำเร็จ ไม่มีชิ้นสายให้ตัด ถ้าอยากเย็บสายเอง ให้เริ่มจากทรงสะพายข้าง", "Flap bags use a bought strap, so there is no strap piece. To sew your own, start from the crossbody shape")}</p> : <>
      <MakeGrid S={S} canEdit={canEdit} change={change} sling={use.sling} />
      {mk && <HowList list={mk.how} why={mk.why} />}
    </>)}
    {tab === "own" && <OwnParts kind="strap" own={own} S={S} m={m} canEdit={canEdit} change={change} />}
  </div>;
}
function MakeGrid({ S, canEdit, change, sling }: { S: ReverseState; canEdit: boolean; change: Change; sling: boolean }) {
  const t = useT(), off = sling && S.hw.strap !== "fab" && S.hw.mk !== "bought";
  return <Grid kind="make" S={S} canEdit={canEdit} label={t("วิธีทำสาย", "How to make the strap")} cells={[{ k: "", name: ["แบบเดิม พับครึ่ง", "Standard, folded in half"] as L2, on: !S.hw.mk && !off, art: <LibArt kind="make" k="centre" className="h-12 w-full opacity-50" />, onPick: () => change((s) => applyMake(s, "", sling)) }, ...Object.entries(MAKES).map(([k, z]) => ({ k, name: z.name, on: S.hw.mk === k && !off, onPick: () => change((s) => applyMake(s, k, sling)) }))]} />;
}
export function HowList({ list, why }: { list: L2[]; why?: L2 }) {
  const t = useT();
  return <div className="space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{why && <p className="font-medium">{t(...why)}</p>}<ol className="list-decimal space-y-0.5 pl-4">{list.map((x) => <li key={x[1]}>{t(...x)}</li>)}</ol></div>;
}

/* ───────── วิธีเย็บ ───────── */
export function StitchPick({ S, m, s, canEdit, change }: P & { s: BagSeam }) {
  const t = useT(), [open, setOpen] = useState(false), base = s.was ?? { name: s.name, type: s.type }, n = s.colors.length, fits = stitchesFor(s.key, base.type, n);
  if (s.key === "handle") return <div className="space-y-2">{canEdit && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={BTN}><Icon value="i:arrows-exchange" />{t("เปลี่ยนวิธีทำสาย", "Change how the strap is made")}</button>}{open && <MakeGrid S={S} canEdit={canEdit} change={change} sling={partsOf(m).sling} />}{s.list && <HowList list={s.list} why={s.why} />}</div>;
  return <div className="space-y-2">
    {canEdit && <button type="button" data-stitch-open aria-expanded={open} disabled={!fits.length} onClick={() => setOpen(!open)} className={BTN}><Icon value="i:arrows-exchange" />{fits.length ? t(`เปลี่ยนวิธีเย็บ มี ${fits.length} แบบที่ใช้ได้`, `Change the method, ${fits.length} fit here`) : t(...stitchWhy("turn", s.key, base.type, n))}</button>}
    {open && fits.length > 0 && <Grid kind="stitch" S={S} canEdit={canEdit} label={t("วิธีเย็บ", "Sewing methods")} cells={[{ k: "", name: [`แบบเดิม: ${base.name[0]}`, `Standard: ${base.name[1]}`] as L2, on: !s.alt, art: <span className="grid h-12 place-items-center text-slate-500"><Icon value="i:refresh" /></span>, onPick: () => change((x) => applyStitch(x, s, null)) }, ...Object.entries(STITCHES).sort((a, b) => Number(fits.includes(b[0])) - Number(fits.includes(a[0]))).map(([k, z]) => ({ k, name: z.name, on: s.alt === k, why: fits.includes(k) ? null : stitchWhy(k, s.key, base.type, n), onPick: () => change((x) => applyStitch(x, s, k)) }))]} />}
    {s.list && <HowList list={s.list} why={s.why} />}
  </div>;
}

/* ───────── จับคู่ของจริงในระบบ ───────── */
export function RealMatch({ S, m, slot, canEdit, change }: P & { slot: "zip" | "pull" | "strap" }) {
  const t = useT(), { sling } = partsOf(m), wide = slot === "strap" && !sling && m.shown("HD") ? m.piece("HD").h * 10 : undefined, want = useMemo(() => realWant(S, slot, wide), [S, slot, wide]), sig = JSON.stringify(want), [got, setGot] = useState<{ sig: string; list: BomComponent[] } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(false), fresh = got?.sig === sig;
  const find = async () => {
    setBusy(true); setErr(false);
    try { const r = await apiFetch(`/api/bom/components?search=${encodeURIComponent(want.q)}&limit=200`), j = await r.json(); if (!r.ok || !Array.isArray(j?.data)) throw new Error(); let list = j.data as BomComponent[]; if (!rankReal(list, want).length && want.must[0] !== want.q) { const r2 = await apiFetch(`/api/bom/components?search=${encodeURIComponent(want.must[0])}&limit=200`), k = await r2.json(); if (r2.ok && Array.isArray(k?.data)) list = k.data; } setGot({ sig, list }); }
    catch { setErr(true); } finally { setBusy(false); }
  };
  const hits = useMemo(() => (got && fresh ? rankReal(got.list, want, 8) : []), [got, fresh, want]);
  if (!canEdit) return null;
  return <div className="space-y-1.5" data-real={slot}>
    <button type="button" onClick={() => void find()} disabled={busy} className={BTN}><Icon value="i:search" />{busy ? t("กำลังหา…", "Searching…") : got && !fresh ? t("แบบเปลี่ยนแล้ว หาใหม่", "Choice changed, search again") : t("หาของจริงที่ตรงกับแบบนี้", "Find real stock that matches")}</button>
    {err && <p className="text-xs text-rose-700">{t("ค้นไม่สำเร็จ กดหาอีกครั้ง", "Search failed. Press search again")}</p>}
    {fresh && !busy && !err && <>{want.loose && hits.length > 0 && <Note>{t("ในระบบไม่ได้แยกชนิดนี้ไว้ เทียบจากซิปไนลอนให้ก่อน เช็กกับร้านอีกครั้ง", "This type is not listed separately. These are coil zips; confirm with the supplier")}</Note>}
      {hits.length ? <ul className="max-h-64 space-y-1 overflow-y-auto">{hits.map(({ item: c, tint, notes }) => { const on = S.mat[slot]?.id === c.id; return <li key={c.id}><button type="button" data-real-pick={c.code} aria-pressed={on} onClick={() => { if (!on) change((s) => { s.mat[slot] = { id: c.id, code: c.code, name: c.name, image: c.image_key }; }); }} className={`flex w-full items-center gap-2 rounded-lg border p-1.5 text-left text-xs ${on ? "border-blue-500 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
        {c.image_key ? <ImageThumbnail url={`/api/r2-image?key=${encodeURIComponent(c.image_key)}`} size={40} alt={c.name} /> : <span className="h-10 w-10 shrink-0 rounded-md border border-slate-200" style={{ background: tint ?? "#f1f5f9" }} />}
        <span className="min-w-0 flex-1"><span className="block truncate font-medium text-slate-800">{c.name}</span><span className="block truncate text-slate-500">{[c.code, ...notes.map((n) => t(...n))].join(" · ")}</span></span>{on && <Icon value="i:circle-check" />}</button></li>; })}</ul>
        : <p className="text-xs text-slate-600">{t("ไม่เจอของที่ตรงกับแบบนี้ เลือกเองได้จากช่องด้านบน", "Nothing matches. Pick one yourself in the box above")}</p>}</>}
  </div>;
}

/* ───────── แบบของเราเอง ───────── */
type OwnRow = { id: string; name: string; name_en: string; kind: OwnKind; config: OwnData };
type Own = { ready: boolean; list: OwnRow[]; reload: () => void };
const URL_OWN = "/api/pattern-projects/own-parts";
function useOwn(kind: OwnKind): Own {
  const [d, setD] = useState<{ ready: boolean; list: OwnRow[] }>({ ready: false, list: [] }), [n, bump] = useState(0);
  useEffect(() => { let ok = true; apiFetch(`${URL_OWN}?kind=${kind}`).then(async (r) => ({ ok: r.ok, j: await r.json() })).then(({ ok: fine, j }) => { if (ok && fine && Array.isArray(j?.data)) setD({ ready: j.ready !== false, list: j.data }); }).catch(() => { /* โหลดไม่ได้ = ไม่โชว์แท็บ ส่วนอื่นใช้ได้ปกติ */ }); return () => { ok = false; }; }, [kind, n]);
  return { ...d, reload: () => bump((x) => x + 1) };
}
function OwnParts({ kind, own, S, m, canEdit, change }: P & { kind: OwnKind; own: Own }) {
  const t = useT(), toast = useToast(), [name, setName] = useState(""), [en, setEn] = useState(""), [busy, setBusy] = useState(false), [edit, setEdit] = useState<OwnRow | null>(null), field = "h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs";
  const call = async (path: string, method: string, body?: object) => { setBusy(true); try { const r = await apiFetch(`${URL_OWN}${path}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => null); if (!r.ok) throw new Error(j?.error || ""); own.reload(); return true; } catch (e) { toast.error((e as Error).message || t("ทำรายการไม่สำเร็จ ลองใหม่", "That did not work. Try again")); return false; } finally { setBusy(false); } };
  const save = async () => { const n = name.trim(); if (!n) return; if (await call("", "POST", { kind, name: n, name_en: en.trim(), config: ownOf(S, kind) })) { setName(""); setEn(""); toast.success(t(`บันทึก ${n} แล้ว ใช้ได้กับทุกใบ`, `Saved ${n}. Use it on any bag`)); } };
  const rename = async () => { if (edit && edit.name.trim() && (await call(`/${edit.id}`, "PATCH", { name: edit.name, name_en: edit.name_en }))) setEdit(null); };
  const put = async (o: OwnRow) => { if (await call(`/${o.id}`, "PATCH", { config: ownOf(S, kind) })) toast.undo(t(`แก้ ${o.name} ตามใบนี้แล้ว`, `Updated ${o.name} from this bag`), () => void call(`/${o.id}`, "PATCH", { config: o.config })); };
  const drop = async (o: OwnRow) => { if (await call(`/${o.id}`, "DELETE")) toast.undo(t(`ลบ ${o.name} แล้ว`, `Deleted ${o.name}`), () => void call(`/${o.id}`, "PATCH", { restore: true })); };
  return <div className="space-y-2">
    {own.list.length ? <ul className="max-h-72 space-y-1.5 overflow-y-auto">{own.list.map((o) => { const c = o.config, h = c.hw; return <li key={o.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-1.5 text-xs">
      <span className="w-20 shrink-0">{kind === "zip" ? <LibArt kind="tooth" k={h.tooth && TEETH[h.tooth] ? h.tooth : "c_match"} tape={c.col} zf={h.zf} className="h-10 w-full" /> : h.sp && (!h.mk || h.mk === "bought") ? <LibArt kind="strap" k={h.sp} className="h-10 w-full" /> : <LibArt kind="make" k={h.mk || "centre"} className="h-10 w-full" />}</span>
      {edit?.id === o.id ? <><input aria-label={t("ชื่อ", "Name")} value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={field} /><input aria-label={t("ชื่ออังกฤษ", "English name")} value={edit.name_en} maxLength={80} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} className={field} /><SaveButton size="sm" shortcut={false} onSave={rename} saving={busy} disabled={!edit.name.trim()} /><button type="button" onClick={() => setEdit(null)} className={BTN}>{t("ยกเลิก", "Cancel")}</button></>
        : <><span className="min-w-0 flex-1 break-words font-medium text-slate-800">{t(o.name, o.name_en || o.name)}</span>{canEdit && <span className="flex w-full justify-end gap-1.5"><button type="button" data-own-use={o.id} onClick={() => change((s) => applyOwn(s, kind, c, partsOf(m)))} className={BTN}>{t("ใช้", "Use")}</button><button type="button" disabled={busy} title={t("แก้ตามใบนี้", "Update from this bag")} aria-label={t(`แก้ ${o.name} ตามใบนี้`, `Update ${o.name} from this bag`)} onClick={() => void put(o)} className={BTN}><Icon value="i:refresh" /></button><button type="button" aria-label={t(`เปลี่ยนชื่อ ${o.name}`, `Rename ${o.name}`)} onClick={() => setEdit(o)} className={BTN}><Icon value="i:pencil" /></button><button type="button" disabled={busy} aria-label={t(`ลบ ${o.name}`, `Delete ${o.name}`)} onClick={() => void drop(o)} className={BTN}><Icon value="i:trash" /></button></span>}</>}
    </li>; })}</ul> : <Note>{t("ยังไม่มีแบบของเรา ปรับให้ถูกใจแล้วตั้งชื่อเก็บไว้ ใช้ได้กับทุกใบ", "None yet. Set it up the way you like, then name it to reuse on any bag")}</Note>}
    {canEdit && <div className="flex flex-wrap items-center gap-1.5"><input data-own-name aria-label={t("ชื่อแบบใหม่", "New name")} placeholder={kind === "zip" ? t("ชื่อชุดซิป", "Zip set name") : t("ชื่อแบบสาย", "Strap name")} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} /><input aria-label={t("ชื่ออังกฤษ", "English name")} placeholder={t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)")} value={en} maxLength={80} onChange={(e) => setEn(e.target.value)} className={field} /><SaveButton size="sm" shortcut={false} onSave={save} saving={busy} disabled={!name.trim()} label={t("เก็บแบบนี้ไว้", "Keep this one")} /></div>}
  </div>;
}
