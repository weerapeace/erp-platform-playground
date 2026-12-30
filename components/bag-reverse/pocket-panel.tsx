"use client";
/** เก็บขอบ และช่องที่เพิ่มเอง (อยู่ในแท็บปรับแบบ) — ปุ่มทุกตัวมีรูปให้เห็นก่อนเลือก */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { clamp, finishOf, setFinish, type PartId, type PieceId } from "@/lib/bag-reverse";
import { COUNTED, FINISH_ALLOW, FINISH_KEYS, FINISH_NAME, MAX_POCKETS, POCKET_LIM, POCKET_NAME, pocketId, type Finish, type PocketKind } from "@/lib/bag-reverse-kinds";
import { addPocket, centrePocket, duplicatePocket, pocketOf, removePocket, restorePocket, setPocketHost, setPocketKind, type PocketModel } from "@/lib/bag-reverse-pockets";
import type { PanelProps } from "./panels";

const KINDS = Object.keys(POCKET_NAME) as PocketKind[];
/** ภาพย่อ 56×30: ผ้านอก = เส้นหนา · ด้าย = ส้ม */
const FIN_ART: Record<Finish, [string, string][]> = { bind: [["M4 12H42M4 18H42", "cloth"], ["M30 7H50V23H30", "tape"], ["M36 4V26", "thread"]], turn: [["M4 8H28V26M52 8H32V26", "cloth"], ["M22 17H38", "thread"]], fold: [["M4 9H48V14H30M4 21H48V16H30", "cloth"], ["M40 4V26", "thread"]], paint: [["M4 12H46M4 18H46", "cloth"], ["M49 9V21", "tape"], ["M38 5V25", "thread"]] };
const POCKET_ART: Record<PocketKind, [string, string][]> = { zip: [["M10 11H46V17H10Z", "cloth"], ["M12 14H44", "tape"]], patch: [["M14 6V25H42V6Z", "cloth"], ["M14 10H42", "thread"]], card: [["M12 6V26H44V6Z", "cloth"], ["M12 12H44M12 18H44", "cloth"]], flap: [["M14 8V26H42V8", "cloth"], ["M12 5H44V13L28 18L12 13Z", "cloth"]], mesh: [["M14 6V25H42V6Z", "cloth"], ["M20 6V25M28 6V25M36 6V25M14 12H42M14 19H42", "tape"]], elastic: [["M14 7Q8 25 18 26H38Q48 25 42 7Z", "cloth"], ["M14 9L18 7L22 10L26 7L30 10L34 7L38 10L42 8", "thread"]], pen: [["M12 6V26H44V6Z", "cloth"], ["M22.7 6V26M33.3 6V26", "thread"]], pad: [["M12 5H44V26H12Z", "cloth"], ["M17 10H39V21H17Z", "tape"]] };
function Art({ d, body, tape }: { d: [string, string][]; body: string; tape: string }) { return <svg viewBox="0 0 56 30" className="h-8 w-full" aria-hidden="true">{d.map(([p, k], i) => <path key={i} d={p} fill="none" strokeLinejoin="round" stroke={k === "cloth" ? body : k === "tape" ? tape : "#ff7a1a"} strokeWidth={k === "thread" ? 2 : 3} strokeDasharray={k === "thread" ? "3 2" : undefined} />)}</svg>; }
const ACT = "inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const tile = (on: boolean) => `flex min-w-0 flex-col items-center rounded-lg border px-1 py-1.5 text-xs disabled:opacity-50 ${on ? "border-blue-500 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
const Head = ({ title, hint }: { title: string; hint: string }) => <div className="space-y-1"><h2 className="text-sm font-semibold text-slate-800">{title}</h2><p className="text-xs text-slate-500">{hint}</p></div>;

export function FinishPicker({ S, canEdit, change }: PanelProps) {
  const t = useT(), f = finishOf(S), body = S.col.body, tape = S.col.bind;
  return <section className="space-y-2"><Head title={t("เก็บขอบ", "Edge finish")} hint={`${t(...FINISH_NAME[f].how)} · ${t(`เผื่อ ${FINISH_ALLOW[f]} ซม.`, `${FINISH_ALLOW[f]} cm allowance`)}`} />
    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("เก็บขอบ", "Edge finish")}>{FINISH_KEYS.map((k) => <button key={k} type="button" data-finish={k} disabled={!canEdit} aria-pressed={f === k} onClick={() => { if (k !== f) change((s) => setFinish(s, k)); }} className={tile(f === k)}><Art d={FIN_ART[k]} body={body} tape={tape} />{t(...FINISH_NAME[k].name)}</button>)}</div>
    {f === "paint" && S.fab !== "pu" && <p className="text-xs text-amber-700">{t("ทาสีขอบเหมาะกับหนังหรือ PU ผ้าทอจะลุ่ย", "Edge paint suits leather or PU; woven cloth will fray")}</p>}</section>;
}
export function PocketList({ S, m, canEdit, change, sel, pick }: PanelProps & { m: PocketModel; pick: (id: PartId) => void }) {
  const t = useT(), list = m.pockets(), hidden = S.pk.length - list.length;
  return <section className="space-y-2"><Head title={t("ช่องทั้งหมด และเพิ่มตามชนิด", "All pockets, or add by type")} hint={list.length ? t("กดชื่อช่องเพื่อแก้ขนาด หรือลากย้ายในสองจอ", "Press a pocket to change its size, or drag it on either side") : t("เพิ่มช่องได้หลายช่อง ทั้งข้างนอกและในซับ", "Add several, outside or on the lining")} />
    {list.length > 0 && <div className="flex flex-wrap gap-1.5">{list.map((p) => <button key={p.k} type="button" data-pocket={p.k} aria-pressed={sel === p.id} onClick={() => { if (sel !== p.id) pick(p.id); }} className={`min-h-8 rounded-lg border px-2.5 text-xs ${sel === p.id ? "border-blue-300 bg-blue-50 font-medium text-blue-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>{t(...m.name(p.id))} <span className="text-slate-500">{t(...m.name(p.on))}</span></button>)}</div>}
    {hidden > 0 && <p className="text-xs text-slate-500">{t(`อีก ${hidden} ช่องอยู่บนซับที่เอาออกไป เอาซับกลับมาแล้วจะเห็น`, `${hidden} more sit on the removed lining; bring it back to see them`)}</p>}
    {canEdit && (S.pk.length >= MAX_POCKETS ? <p className="text-xs text-slate-500">{t(`ครบ ${MAX_POCKETS} ช่องแล้ว`, `All ${MAX_POCKETS} pockets used`)}</p> : <div className="grid grid-cols-4 gap-1.5">{KINDS.map((k) => <button key={k} type="button" data-add-pocket={k} onClick={() => { let id: PieceId | null = null; change((s) => { id = addPocket(s, k); }); if (id) pick(id); }} className={tile(false)}><Art d={POCKET_ART[k]} body={S.col.body} tape={S.col.zip} />{t(...POCKET_NAME[k])}</button>)}</div>)}
  </section>;
}
/** แก้ช่องที่เลือกอยู่ */
export function PocketEdit({ S, m, canEdit, change, slide, slideEnd, sel, clearSel, Slide, pick }: PanelProps & { pick: (id: PartId) => void; Slide: typeof import("./panels").Slide }) {
  const t = useT(), toast = useToast(), p = pocketOf(S, sel); if (!p) return null;
  const id = pocketId(p.k), d = m.piece(id), set = (k: "w" | "h" | "n", v: number) => slide((s) => { const q = pocketOf(s, id); if (q) q[k] = clamp(k === "n" ? Math.round(v) : Math.round(v * 10) / 10, POCKET_LIM[k][0], POCKET_LIM[k][1]); }), row = (k: "w" | "h" | "n", name: string, unit: string) => <Slide label={name} value={p[k]} min={POCKET_LIM[k][0]} max={k === "n" ? POCKET_LIM.n[1] : Math.min(POCKET_LIM[k][1], Math.max(p[k], Math.ceil(k === "w" ? S.P.W : S.P.H)))} step={k === "n" ? 1 : 0.1} unit={unit} disabled={!canEdit} onSlide={(v) => set(k, v)} onEnd={slideEnd} />;
  return <section data-pocket-edit className="space-y-2"><Head title={t(...m.name(id))} hint={t(`${m.hint(id)[0]} · ตัด ${(d.w + 2 * d.as).toFixed(1)} × ${(d.h + d.as + d.at).toFixed(1)} ซม.${m.count(id) > 1 ? ` ${m.count(id)} ชิ้น` : ""}`, `${m.hint(id)[1]} · cut ${(d.w + 2 * d.as).toFixed(1)} × ${(d.h + d.as + d.at).toFixed(1)} cm${m.count(id) > 1 ? `, ${m.count(id)} pcs` : ""}`)} />
    {canEdit && <><div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("ชนิดช่อง", "Pocket type")}>{KINDS.map((k) => <button key={k} type="button" aria-pressed={p.kind === k} onClick={() => { if (k !== p.kind) change((s) => setPocketKind(s, p.k, k)); }} className={tile(p.kind === k)}><Art d={POCKET_ART[k]} body={S.col.body} tape={S.col.zip} />{t(...POCKET_NAME[k])}</button>)}</div>
      <label className="flex items-center gap-2 text-xs text-slate-700">{t("อยู่บน", "Sits on")}<select value={p.on} onChange={(e) => { const on = e.target.value as PieceId; change((s) => setPocketHost(s, p.k, on)); }} className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2">{m.hosts.filter((h) => m.shown(h)).map((h) => <option key={h} value={h}>{t(...m.name(h))}</option>)}</select></label></>}
    {row("w", t("กว้าง", "Width"), t("ซม.", "cm"))}{row("h", p.kind === "zip" ? t("ถุงลึก", "Bag depth") : t("สูง", "Height"), t("ซม.", "cm"))}{COUNTED.includes(p.kind) && row("n", p.kind === "pen" ? t("แบ่งเป็น", "Split into") : t("จำนวนชั้น", "Layers"), p.kind === "pen" ? t("ช่อง", "slots") : t("ชั้น", "pcs"))}
    {p.w > d.w + 0.05 && p.kind !== "zip" && <p className="text-xs text-amber-700">{t(`กว้างเกินชิ้นที่ติด ใช้ได้ ${d.w.toFixed(1)} ซม.`, `Wider than its piece; ${d.w.toFixed(1)} cm is used`)}</p>}
    {canEdit && <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={() => change((s) => centrePocket(s, p.k))} className={ACT}>{t("จัดกึ่งกลาง", "Centre it")}</button>
      <button type="button" data-copy-pocket disabled={S.pk.length >= MAX_POCKETS} onClick={() => { let n: PieceId | null = null; change((s) => { n = duplicatePocket(s, p.k); }); if (n) pick(n); }} className={ACT}><Icon value="i:copy" />{t("ทำซ้ำ", "Duplicate")}</button>
      <button type="button" data-remove-pocket onClick={() => { const old = p, was = S; clearSel(); change((s) => removePocket(s, old.k)); toast.undo(t("เอาช่องออกแล้ว", "Pocket removed"), () => change((s) => restorePocket(s, old, was))); }} className={ACT}><Icon value="i:trash" />{t("เอาช่องนี้ออก", "Remove this pocket")}</button></div>}
  </section>;
}
