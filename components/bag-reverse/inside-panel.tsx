"use client";
/** แท็บ "ช่องและข้างใน": เลือกชิ้น → กดของที่จะใส่ → ได้ช่องขนาดพอดีตรงที่ว่าง · ชุดสำเร็จ · ช่องที่มี · ลองใส่ของ */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { toggleGroup, type PartId, type PieceId, type PlateId } from "@/lib/bag-reverse";
import { MAX_POCKETS } from "@/lib/bag-reverse-kinds";
import { PRESETS, applyInside, dropPreset, insideHosts, insideSets, isPocket, pocketOf, presetFits, type PocketModel } from "@/lib/bag-reverse-pockets";
import { PocketEdit, PocketList } from "./pocket-panel";
import { Slide, type PanelProps } from "./panels";

const H = "text-sm font-semibold text-slate-800", box = (on: boolean) => `flex min-w-0 flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 text-center text-xs disabled:opacity-50 ${on ? "border-blue-500 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
/** รูปย่อของชิ้น พร้อมช่องที่ติดอยู่จริง */
function HostArt({ m, on, fill }: { m: PocketModel; on: PieceId; fill: string }) {
  const p = m.piece(on), s = p.plate ?? m.plate(on as PlateId), W = Math.max(s.wt, s.wb), k = Math.min(52 / W, 36 / p.h), X = (v: number) => 30 + v * k, Y = (v: number) => 39 - v * k;
  return <svg viewBox="0 0 60 42" className="h-11 w-full" aria-hidden="true"><path d={`M${X(-s.wt / 2)} ${Y(p.h)}H${X(s.wt / 2)}L${X(s.wb / 2)} ${Y(0)}H${X(-s.wb / 2)}Z`} fill={fill} fillOpacity={0.35} stroke="#475569" strokeWidth={1.2} strokeLinejoin="round" />{m.pockets().filter((q) => q.on === on).map((q) => <rect key={q.k} x={X(q.cx - q.w / 2)} y={Y(q.cy + q.h / 2)} width={q.w * k} height={Math.max(1.6, q.h * k)} rx={1} fill="#fff" stroke="#2563eb" strokeWidth={1.1} />)}</svg>;
}
export function InsidePanel(p: PanelProps & { m: PocketModel; pick: (id: PartId) => void; onHost: (id: PieceId) => void }) {
  const { S, m, canEdit, change, sel, pick, onHost } = p, t = useT(), toast = useToast(), inside = insideHosts(m), all = [...inside, ...m.hosts.filter((h) => m.shown(h) && !inside.includes(h))];
  const [want, setWant] = useState<PieceId | null>(null), cur = pocketOf(S, sel), on = cur && all.includes(cur.on) ? cur.on : want && all.includes(want) ? want : all[0], full = S.pk.length >= MAX_POCKETS;
  const undo = (msg: string, old: string) => toast.undo(msg, () => change((s) => { const o = JSON.parse(old) as typeof S; s.pk = o.pk; s.cut = o.cut; s.ok = o.ok; s.ad = o.ad; }));
  const add = (key: string) => { const d = PRESETS.find((x) => x.key === key)!, old = JSON.stringify(S); let r: ReturnType<typeof dropPreset> = null; change((s) => { r = dropPreset(s, m, d, on); }); const got = r as ReturnType<typeof dropPreset>; if (!got) return; if (sel !== got.id) pick(got.id); const n = d.name; undo(got.tight ? t(`เพิ่มช่อง${n[0]}แล้ว แต่ทับช่องอื่นอยู่ ลากย้ายได้`, `${n[1]} pocket added but it overlaps another; drag it`) : got.shrunk ? t(`เพิ่มช่อง${n[0]}แล้ว ย่อให้พอดีชิ้นนี้`, `${n[1]} pocket added, shrunk to fit this piece`) : t(`เพิ่มช่อง${n[0]}แล้ว`, `${n[1]} pocket added`), old); };
  const fillSet = (key: string) => { const old = JSON.stringify(S); let r = { added: 0, skipped: [] as [string, string][] }; p.clearSel(); change((s) => { r = applyInside(s, m, key); }); if (inside[0]) onHost(inside[0]); undo(r.skipped.length ? t(`ใส่ ${r.added} ช่อง ไม่มีที่ว่างพอสำหรับ ${r.skipped.map((x) => x[0]).join(" · ")}`, `${r.added} pockets added; no room for ${r.skipped.map((x) => x[1]).join(", ")}`) : t(`จัดข้างในให้ ${r.added} ช่อง`, `${r.added} pockets placed inside`), old); };
  return <div className="space-y-5" data-inside-panel>
    {sel && isPocket(sel) && <PocketEdit {...p} Slide={Slide} />}
    {canEdit && !inside.length && m.groups.includes("lin") && !m.on("lin") && <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700"><span className="flex-1">{t("ใบนี้ยังไม่มีซับใน เลยใส่ช่องได้เฉพาะข้างนอก", "No lining yet, so pockets only go outside")}</span><button type="button" onClick={() => change((s) => toggleGroup(s, "lin"))} className="h-8 rounded-lg border border-slate-300 bg-white px-2.5">{t("ใส่ซับใน", "Add lining")}</button></div>}
    {canEdit && inside.length > 0 && <section className="space-y-2"><h2 className={H}>{t("จัดข้างในทั้งชุด", "Fill the inside at once")}</h2><div className="grid grid-cols-2 gap-1.5">{insideSets(m).map((q) => <button key={q.key} type="button" data-inside-set={q.key} onClick={() => fillSet(q.key)} className={box(false)}><span className="flex h-7 items-center gap-1.5 text-lg text-slate-500">{[...q.back, ...q.front].map((k, i) => <Icon key={i} value={`i:${PRESETS.find((x) => x.key === k)!.icon}`} />)}</span><span className="font-medium">{t(...q.name)}</span><span className="text-slate-500">{[...q.back, ...q.front].map((k) => t(...PRESETS.find((x) => x.key === k)!.name)).join(" · ")}</span></button>)}</div><p className="text-xs text-slate-500">{t("แทนช่องข้างในที่มีอยู่ กดย้อนกลับได้", "Replaces the pockets already inside. You can undo")}</p></section>}
    <section className="space-y-2"><h2 className={H}>{t("เพิ่มทีละช่อง", "Add one pocket")}</h2>
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("ติดบนชิ้นไหน", "On which piece")}>{all.map((h) => <button key={h} type="button" data-host={h} aria-pressed={on === h} onClick={() => { if (sel) p.clearSel(); setWant(h); onHost(h); }} className={box(on === h)}><HostArt m={m} on={h} fill={m.isLin(h) && h !== "IN" ? S.col.lining : S.col.body} /><span className="w-full truncate">{t(...m.name(h))}</span></button>)}</div>
      {canEdit && (full ? <p className="text-xs text-slate-500">{t(`ครบ ${MAX_POCKETS} ช่องแล้ว`, `All ${MAX_POCKETS} pockets used`)}</p> : <div className="grid grid-cols-3 gap-1.5">{PRESETS.map((d) => <button key={d.key} type="button" data-preset={d.key} disabled={!presetFits(m, d, on)} title={presetFits(m, d, on) ? undefined : t("ชิ้นนี้เล็กไป ใส่ไม่ลง", "This piece is too small for it")} onClick={() => add(d.key)} className={box(false)}><Icon value={`i:${d.icon}`} className="text-xl text-slate-500" /><span className="w-full truncate font-medium">{t(...d.name)}</span><span className="tabular-nums text-slate-500">{presetFits(m, d, on) ? `${d.w} × ${d.h}` : t("ใส่ไม่ลง", "Too big")}</span></button>)}</div>)}</section>
    <PocketList {...p} />
  </div>;
}
