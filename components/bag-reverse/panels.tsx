"use client";
/** แผงข้างของงานแกะแพทเทิร์น: ถ่ายรูป · ปรับแบบ · อะไหล่ · วิธีเย็บ (ข้อมูลและสูตรทั้งหมดอยู่ใน lib/bag-reverse) */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { ComponentPicker } from "@/components/material-picker";
import { ColorInput } from "@/components/color-picker";
import { ImageDropBox, useUploadResize, applyResize } from "@/components/upload-resize";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { BomComponent } from "@/app/api/bom/components/route";
import {
  EDIT_BASE, FABRIC_NAME, GROUP_NAME, GROUP_OF, HZ_LIM, MAIN, MATE,
  clamp, f1, resetPiece, reverseProgress, seamSig, seamSure, toggleGroup,
  type EditId, type Fabric, type HwSizes, type HwSlot, type L2, type MatSlot, type MoldSlot, type PartId, type PieceId, type PoseSlot, type ReverseState, type ShotKey,
} from "@/lib/bag-reverse";
import { isPocket, type PocketModel } from "@/lib/bag-reverse-pockets";
import { FinishPicker, PocketEdit } from "./pocket-panel";
import { PosePanel } from "./pose-panel";
import { SeamArt } from "./seam-art";
import { PullLibrary, RealMatch, StitchPick, StrapLibrary, ZipLibrary } from "./library-panel";

const ModelPicker = dynamic(() => import("@/components/model-library/picker").then((x) => x.ModelPicker), { ssr: false });   // โหลดเมื่อกดเลือกโมเดล

export type Change = (fn: (S: ReverseState) => void) => void;
export type PanelProps = {
  S: ReverseState; m: PocketModel; canEdit: boolean; canCost: boolean; userName: string;
  change: Change;
  /** ลากสด ๆ: เริ่ม = จดจุดย้อนกลับครั้งเดียว */ slide: Change; slideEnd: () => void;
  sel: PartId | null; seamKey: string | null; setSeam: (k: string | null) => void; clearSel: () => void;
};
const BTN = "inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border px-2.5 py-1 text-xs disabled:opacity-40";
const idle = "border-slate-200 bg-white text-slate-700 hover:bg-slate-50", picked = "border-blue-300 bg-blue-50 font-medium text-blue-800";
const r2 = (k: string) => `/api/r2-image?key=${encodeURIComponent(k)}`;

function Section({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return <section className="space-y-2"><div className="flex items-baseline justify-between gap-2"><h2 className="text-sm font-semibold text-slate-800">{title}</h2>{right}</div>{hint && <p className="text-xs text-slate-500">{hint}</p>}{children}</section>;
}
/** แถบเลื่อน + พิมพ์ตัวเลขได้ */
export function Slide({ label, value, min, max, step, unit, disabled, onSlide, onEnd, extra, dot }: { label: string; /** สีแกน */ dot?: string; value: number; min: number; max: number; step: number; unit: string; disabled?: boolean; onSlide: (v: number) => void; onEnd: () => void; extra?: ReactNode }) {
  const [txt, setTxt] = useState<string | null>(null);
  const commit = () => { if (txt == null) return; const v = Number(txt); if (txt.trim() && Number.isFinite(v)) { onSlide(clamp(v, min, max)); onEnd(); } setTxt(null); };
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2 text-xs text-slate-700">
      <span className="flex items-center gap-1.5">{dot && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} />}{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onSlide(Number(e.target.value))} onPointerUp={onEnd} onKeyUp={onEnd} onBlur={onEnd} className="w-full accent-blue-600" />
      <span className="flex items-center gap-1">
        <input inputMode="decimal" aria-label={`${label} (${unit})`} value={txt ?? String(value)} disabled={disabled} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
          className="h-8 w-14 rounded-md border border-slate-200 px-1.5 text-right tabular-nums disabled:bg-slate-50" /><span className="w-6 text-slate-500">{unit}</span>{extra}
      </span>
    </div>
  );
}

/* ───────── ถ่ายรูป ───────── */
export function PhotoPanel({ S, m, canEdit, change, overlay, setOverlay, aligning, setAligning, slide, slideEnd }: PanelProps & { overlay: ShotKey | null; setOverlay: (k: ShotKey | null) => void; aligning: boolean; setAligning: (v: boolean) => void }) {
  const t = useT(), toast = useToast(), rz = useUploadResize("image_attach"), [busy, setBusy] = useState<{ k: ShotKey; p: UploadProgressState | null } | null>(null);
  const upload = async (k: ShotKey, files: File[]) => {
    const d = await rz.resolve(); if (!d) return;
    setBusy({ k, p: null });
    try {
      const out = await uploadImagesWithDupCheck(files.slice(0, 1), { folder: "pattern-reverse", target: t("รูปกระเป๋าจริง", "Real bag photos"), prepare: (f) => applyResize(f, d, "long"), onProgress: (p) => setBusy({ k, p }), onError: (f, e) => toast.error(t(`อัปรูป ${f.name} ไม่สำเร็จ`, `Could not upload ${f.name}`), { details: e }) });
      if (out?.keys[0]) { change((s) => { s.shots[k] = { key: out.keys[0], x: 0, y: 0, s: 1, o: 0.5 }; }); setOverlay(k); }
    } catch (e) { toast.error(t("อัปรูปไม่สำเร็จ ลองใหม่", "Upload failed, try again"), { details: e }); }
    finally { setBusy(null); }
  };
  const left = m.shots.filter((s) => s.need && !S.shots[s.key]).length;
  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{left ? t(`ยังขาด ${left} มุมที่ต้องใช้ วางไม้บรรทัดไว้ข้างกระเป๋าทุกรูป`, `${left} required angles left. Keep a ruler beside the bag in every photo`) : t("ถ่ายครบทุกมุมที่ต้องใช้แล้ว กดซ้อนรูปเพื่อเทียบกับ 3 มิติ", "All required angles are in. Overlay a photo to compare with the 3D")}</p>
      {canEdit && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{t("ขนาดรูป", "Image size")}{rz.toggle}</div>}
      <ol className="space-y-2">
        {m.shots.map((d, i) => {
          const s = S.shots[d.key], on = overlay === d.key;
          return (
            <li key={d.key} className={`space-y-2 rounded-lg border p-2.5 ${on ? "border-blue-300 bg-blue-50/40" : "border-slate-200"}`}>
              <div className="flex gap-2.5">
                {s ? <ImageThumbnail url={r2(s.key)} size={56} alt={t(...d.name)} enlargeable /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-slate-100 text-lg font-semibold text-slate-400">{i + 1}</span>}
                <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-800">{t(...d.name)} {!d.need && <span className="text-xs font-normal text-slate-500">{t("ไม่บังคับ", "optional")}</span>}</p><p className="text-xs text-slate-500">{t(...d.how)}</p></div>
              </div>
              {s && (
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" aria-pressed={on} onClick={() => { setOverlay(on ? null : d.key); setAligning(false); }} className={`${BTN} ${on ? picked : idle}`}><Icon value="i:photo" />{on ? t("เลิกซ้อนรูป", "Hide overlay") : t("ซ้อนบน 3 มิติ", "Overlay on 3D")}</button>
                  {on && canEdit && <button type="button" aria-pressed={aligning} onClick={() => setAligning(!aligning)} className={`${BTN} ${aligning ? picked : idle}`}>{aligning ? t("ลากรูปอยู่ กดเมื่อตรงแล้ว", "Dragging, press when aligned") : t("จัดรูปให้ตรง", "Align photo")}</button>}
                  {canEdit && <button type="button" onClick={() => { const old = s; change((x) => { delete x.shots[d.key]; }); if (on) setOverlay(null); toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => change((x) => { x.shots[d.key] = old; })); }} className={`${BTN} ${idle}`}><Icon value="i:trash" />{t("เอารูปออก", "Remove")}</button>}
                </div>
              )}
              {on && s && <>
                <Slide label={t("ความทึบ", "Opacity")} value={Math.round(s.o * 100)} min={0} max={100} step={5} unit="%" onSlide={(v) => slide((x) => { const q = x.shots[d.key]; if (q) q.o = v / 100; })} onEnd={slideEnd} disabled={!canEdit} />
                <Slide label={t("ขนาดรูป", "Photo scale")} value={Math.round(s.s * 100)} min={20} max={400} step={1} unit="%" onSlide={(v) => slide((x) => { const q = x.shots[d.key]; if (q) q.s = v / 100; })} onEnd={slideEnd} disabled={!canEdit} />
              </>}
              {busy?.k === d.key && busy.p ? <UploadProgress {...busy.p} /> : canEdit && <ImageDropBox rz={rz} compact multiple={false} busy={!!busy} title={s ? t("เปลี่ยนรูป", "Replace photo") : undefined} onFiles={(f) => void upload(d.key, f)} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ───────── ปรับแบบ ───────── */
const STEP: Record<string, number> = { len: 0.25 };
export function FitPanel(p: PanelProps & { pick: (id: PartId) => void }) {
  const { S, m, canEdit, change, slide, slideEnd, sel } = p, t = useT(), id = sel && sel !== "TR" ? (sel as PieceId) : null, bad = m.mismatches();
  const pr = reverseProgress(S, m);
  const single = id && (isPocket(id) ? <PocketEdit {...p} Slide={Slide} /> : (() => {
    const d = m.piece(id), ed = m.isEdit(id) ? (id as EditId) : null, main = (MAIN[id] ?? id) as "F" | "B" | "G" | "FO", grp = GROUP_OF[id] && m.groups.includes(GROUP_OF[id]!) ? GROUP_OF[id]! : null, nm = m.name(id);
    return (
      <Section title={ed ? t(`เฉพาะ${nm[0]}`, `${nm[1]} only`) : t(...nm)} hint={[t(...m.hint(id)), ed ? t("ชิ้นอื่นไม่ขยับตาม", "other pieces stay as they are") : ""].filter(Boolean).join(" · ")}>
        {ed ? m.handles(id).map((h) => (
          <div key={h.k} className="grid grid-cols-[minmax(0,1fr)_2.25rem_4rem_2.25rem] items-center gap-1 text-xs text-slate-700">
            <span>{t(...h.name)}</span>
            {([-1, 1] as const).map((s) => <button key={s} type="button" disabled={!canEdit} style={{ order: s === 1 ? 3 : 1 }} aria-label={`${s < 0 ? t("ลด", "Less") : t("เพิ่ม", "More")} ${t(...h.name)}`} onClick={() => change(() => m.setEdit(ed, h.k, m.eff(ed)[h.k] + s * (h.f === 2 ? 0.5 : 1) * (STEP[h.k] ? 0.5 : 0.25)))} className={`${BTN} ${idle} text-base`}>{s < 0 ? "−" : "+"}</button>)}
            <span className="text-center tabular-nums" style={{ order: 2 }}>{f1(h.get())}</span>
          </div>
        )) : <p className="text-xs text-slate-600">{t(`ตัด ${f1(d.w + 2 * d.as)} × ${f1(d.h + 2 * d.at)} ซม.${m.count(id) > 1 ? ` ${m.count(id)} ชิ้น` : ""} ขนาดตามค่าทั้งใบและชิ้นที่ไปเย็บติด`, `Cut ${f1(d.w + 2 * d.as)} × ${f1(d.h + 2 * d.at)} cm${m.count(id) > 1 ? `, ${m.count(id)} pcs` : ""}, set by the whole-bag sizes and the pieces it joins`)}</p>}
        {ed && <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" disabled={!canEdit} checked={S.link[main]} onChange={(e) => { const on = e.target.checked; change((s) => { s.E[MATE[main]] = { ...s.E[main] }; s.link[main] = on; }); }} />{main === "FO" ? t("ฝานอกกับฝาในปรับไปด้วยกัน", "Outer and inner flap move together") : t("ผ้านอกกับซับในปรับไปด้วยกัน", "Outside and lining move together")}</label>}
        {canEdit && <div className="flex flex-wrap gap-1.5">
          {ed && <button type="button" onClick={() => change((s) => resetPiece(s, ed))} className={`${BTN} ${idle}`}>{t("คืนค่าชิ้นนี้", "Reset this piece")}</button>}
          {grp ? <button type="button" onClick={() => { p.clearSel(); change((s) => toggleGroup(s, grp)); }} className={`${BTN} ${idle}`}>{t(`เอา${GROUP_NAME[grp][0]}ออก`, `Remove ${GROUP_NAME[grp][1].toLowerCase()}`)}</button> : <span className="self-center text-xs text-slate-500">{id === "BN" ? t("เปลี่ยนวิธีเก็บขอบได้ด้านล่าง", "Change the edge finish below") : id === "SP" || id === "LP" ? t("เลือกสายแบบอื่นได้ในแท็บอะไหล่", "Pick another strap in the Hardware tab") : t("ชิ้นหลัก เอาออกไม่ได้", "Main piece, cannot be removed")}</span>}
        </div>}
      </Section>
    );
  })());
  return (
    <div className="space-y-5">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t(`วัดขนาดจริงแล้ว ${pr.sizes}/${pr.sizesAll} · ช่างยืนยันตะเข็บ ${pr.seams}/${pr.seamsAll} · รูป ${pr.shots}/${pr.shotsAll}`, `Sizes measured ${pr.sizes}/${pr.sizesAll} · seams confirmed ${pr.seams}/${pr.seamsAll} · photos ${pr.shots}/${pr.shotsAll}`)}</p>
      {single || <p className="text-xs text-slate-600">{t("กดชิ้นไหนก็ได้ในสองจอ แล้วดึงจุดสีฟ้าเพื่อดัดเฉพาะชิ้นนั้น คลิกขวา (มือถือแตะค้าง) เพื่อดูคำสั่งของชิ้น", "Click any piece on either side, then drag the blue dots to reshape just that piece. Right-click (press and hold on a phone) for its commands")}</p>}
      {bad.length ? <div className="space-y-2">{bad.map((q, i) => (
        <div key={i} data-mismatch className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p>{t(`${m.name(q.a)[0]} ${q.diff > 0 ? "ยาวกว่า" : "สั้นกว่า"} ${m.name(q.b)[0]} ${f1(Math.abs(q.diff))} ซม. เย็บแล้วจะย่น`, `${m.name(q.a)[1]} is ${f1(Math.abs(q.diff))} cm ${q.diff > 0 ? "longer" : "shorter"} than ${m.name(q.b)[1]}; the seam will pucker`)}</p>
          {canEdit && <button type="button" onClick={() => change(() => m.mismatches()[i]?.fix())} className={`${BTN} border-amber-300 bg-white text-amber-900 hover:bg-amber-100`}>{t(...q.label)}</button>}
        </div>))}</div> : <p className="flex items-center gap-1 text-xs text-emerald-700"><Icon value="i:circle-check" />{t("ขอบที่ต้องเย็บติดกันยาวเท่ากันทุกคู่", "Every pair of sewn edges matches")}</p>}
      <Section title={t("ทั้งใบ", "Whole bag")} hint={t("ทุกชิ้นรวมทั้งซับในปรับตาม ติ๊กเมื่อวัดจากใบจริงแล้ว", "Every piece follows, lining included. Tick once measured on the real bag")}>
        {m.sizes().map(({ k, name, lim, get, set }) => (
          <Slide key={k} label={t(...name)} value={get()} min={lim[0]} max={lim[1]} step={lim[2]} unit={t("ซม.", "cm")} disabled={!canEdit} onEnd={slideEnd}
            onSlide={(v) => slide(() => set(v))}
            extra={<input type="checkbox" checked={!!S.sure[k]} disabled={!canEdit} title={t("วัดจากใบจริงแล้ว", "Measured on the real bag")} aria-label={`${t(...name)} ${t("วัดจากใบจริงแล้ว", "measured on the real bag")}`} onChange={(e) => { const on = e.target.checked; change((s) => { if (on) s.sure[k] = true; else delete s.sure[k]; }); }} />} />
        ))}
      </Section>
      <FinishPicker {...p} />
      {m.groups.length > 0 && <Section title={t("ชิ้นที่มีในใบนี้", "Pieces in this bag")} hint={t("กดเพื่อเอาออกหรือเอากลับ วิธีเย็บและค่าเผื่อเปลี่ยนตาม", "Press to remove or bring back; sewing and allowance update")}>
        <div className="flex flex-wrap gap-1.5">{m.groups.map((g) => <button key={g} type="button" disabled={!canEdit} aria-pressed={m.on(g)} onClick={() => { if (sel && GROUP_OF[sel] === g) p.clearSel(); change((s) => toggleGroup(s, g)); }} className={`${BTN} ${m.on(g) ? picked : `${idle} line-through`}`}>{t(...GROUP_NAME[g])}</button>)}</div>
      </Section>}
      <Section title={t("เนื้อผ้าและสี", "Cloth and colour")} hint={t("เป็นภาพประมาณให้เห็นทรง ไม่ใช่ค่าทดสอบผ้า", "An approximation of how it hangs, not a cloth test")}>
        <div className="flex flex-wrap gap-1.5">{(Object.keys(FABRIC_NAME) as Fabric[]).map((k) => <button key={k} type="button" disabled={!canEdit} aria-pressed={S.fab === k} onClick={() => change((s) => { s.fab = k; })} className={`${BTN} ${S.fab === k ? picked : idle}`}>{t(...FABRIC_NAME[k])}</button>)}</div>
        <Slide label={t("ความนิ่ม", "Softness")} value={S.soft} min={0} max={100} step={5} unit="%" disabled={!canEdit} onSlide={(v) => slide((s) => { s.soft = v; })} onEnd={slideEnd} />
        <Slide label={t("ของข้างใน", "Filling")} value={S.fill} min={0} max={100} step={5} unit="%" disabled={!canEdit} onSlide={(v) => slide((s) => { s.fill = v; })} onEnd={slideEnd} />
        {canEdit && <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-600">{([["body", ["ผ้านอก", "Outside"]], ["lining", ["ซับใน", "Lining"]], ["bind", ["กุ๊น/สีขอบ", "Edge"]], ["zip", ["ซิป", "Zip"]], ["strap", ["สาย", "Strap"]], ["label", ["ป้าย", "Label"]]] as [keyof ReverseState["col"], L2][]).map(([k, n]) => (
          <div key={k} className="flex items-center justify-between gap-2"><span>{t(...n)}</span><ColorInput value={S.col[k]} allowText={false} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) change((s) => { s.col[k] = v.toLowerCase(); }); }} /></div>))}</div>}
      </Section>
    </div>
  );
}

/* ───────── อะไหล่ ───────── */
const SIZE_ROWS: Partial<Record<MatSlot, [keyof HwSizes, L2][]>> = {
  zip: [["zipL", ["ช่องซิปยาว", "Slot length"]]], clo: [["cloW", ["กว้าง", "Width"]], ["cloH", ["สูง", "Height"]]], lab: [["labW", ["กว้าง", "Width"]], ["labH", ["สูง", "Height"]]], pull: [["stop", ["ตัวล็อก", "Lock"]]], strap: [["strapW", ["หนา/กว้าง", "Thickness"]], ["strapL", ["ยาว", "Length"]]], ring: [["ring", ["ห่วงกว้าง", "Ring width"]]],
};
const MOLD_OF: Partial<Record<MatSlot, MoldSlot>> = { clo: "clo", lab: "lab", pull: "pull", ring: "ring" };
export function HwPanel({ S, m, canEdit, canCost, change, slide, slideEnd, moldFailed, posing, setPosing }: PanelProps & { moldFailed: (k: MoldSlot) => boolean; /** อะไหล่ที่กำลังปรับ XYZ (มีลูกศรบนภาพ) */ posing: PoseSlot | null; setPosing: (k: PoseSlot | null) => void }) {
  const t = useT(), [pick, setPick] = useState<MoldSlot | null>(null), [live, setLive] = useState<Record<string, BomComponent>>({});
  const ids = useMemo(() => [...new Set(Object.values(S.mat).map((x) => x!.id))].sort().join(","), [S.mat]);
  useEffect(() => { if (!ids || !canCost) return; let ok = true; apiFetch(`/api/bom/components?ids=${ids}`).then((r) => r.json()).then((j) => { if (ok && Array.isArray(j?.data)) setLive(Object.fromEntries((j.data as BomComponent[]).map((c) => [c.id, c]))); }).catch(() => { /* ราคาโหลดไม่ได้ = ไม่โชว์ราคา ใช้งานต่อได้ */ }); return () => { ok = false; }; }, [ids, canCost]);
  const need = m.supplies();
  const row = (slot: MatSlot, title: L2, kinds?: Record<string, L2>, gone?: L2) => {
    const got = S.mat[slot], price = got && canCost ? live[got.id] : null, mold = MOLD_OF[slot], md = mold ? S.mold[mold] : undefined, buy = need.find((n) => n.slot === slot && !n.extra?.startsWith("make")), kind = kinds ? S.hw[slot as HwSlot] : "", sizes = (SIZE_ROWS[slot] ?? []).filter(([k]) => !(slot === "clo" && k === "cloW" && kind !== "velcro") && !(slot === "pull" && kind !== "cord") && !(slot === "zip" && m.shape !== "flap") && !(slot === "strap" && !kinds));
    return (
      <Section key={slot} title={t(...title)} right={buy && <span className="text-xs tabular-nums text-slate-500">{t(...buy.amount)}</span>}>
        {gone ? <p className="text-xs text-slate-500">{t(...gone)}</p> : <>
          {slot === "zip" ? <ZipLibrary S={S} m={m} canEdit={canEdit} change={change} /> : slot === "pull" ? <PullLibrary S={S} m={m} canEdit={canEdit} change={change} /> : kinds && <div className="flex flex-wrap gap-1.5">{Object.entries(kinds).map(([k, n]) => <button key={k} type="button" disabled={!canEdit} aria-pressed={kind === k} onClick={() => change((s) => { s.hw[slot as HwSlot] = k; })} className={`${BTN} ${kind === k ? picked : idle}`}>{t(...n)}</button>)}</div>}
          {slot === "strap" && <StrapLibrary S={S} m={m} canEdit={canEdit} change={change} />}
          {kind !== "none" && !(slot === "strap" && !buy && !kinds) && <>
            {slot === "strap" && !buy ? null : canEdit ? <div className="flex items-center gap-1.5"><div className="min-w-0 flex-1"><ComponentPicker sku={got?.code ?? ""} name={got?.name ?? ""} imageKey={got?.image} placeholder={t("เลือกของจริงจากวัตถุดิบ", "Pick the real material")} onPick={(c: BomComponent) => change((s) => { s.mat[slot] = { id: c.id, code: c.code, name: c.name, image: c.image_key }; })} /></div>
              {got && <button type="button" aria-label={t(`เอาวัตถุดิบ${title[0]}ออก`, `Clear ${title[1].toLowerCase()} material`)} onClick={() => change((s) => { delete s.mat[slot]; })} className={`${BTN} ${idle}`}><Icon value="i:x" /></button>}</div>
              : <p className="text-xs text-slate-700">{got ? `${got.code} ${got.name}` : t("ยังไม่ได้เลือกของจริง", "No real material yet")}</p>}
            {(slot === "zip" || slot === "pull" || (slot === "strap" && buy)) && <RealMatch S={S} m={m} slot={slot} canEdit={canEdit} change={change} />}
            {slot === "bind" && buy && <p className="text-xs text-slate-500">{got ? t("ใช้เทปสำเร็จ ไม่ออกเป็นชิ้นตัด", "Ready-made tape, so no cut piece") : t("ตัดจากผ้าเอง ออกเป็นชิ้นตัดบนกระดาน ถ้าใช้เทปสำเร็จให้เลือกวัตถุดิบ", "Cut from cloth and sent as a cut piece. Using ready-made tape? Pick the material")}</p>}
            {price?.standard_price != null && <p className="text-xs text-slate-600">{t("ต้นทุน", "Cost")} {price.standard_price.toLocaleString("en-US", { maximumFractionDigits: 2 })} {t("บาท", "THB")}{price.uom_name ? ` / ${price.uom_name}` : ""}</p>}
            {sizes.length > 0 && <div className="flex flex-wrap gap-3">{sizes.map(([k, n]) => <Mm key={k} label={t(...n)} value={S.hz[k]} lim={HZ_LIM[k]} disabled={!canEdit} onSet={(v) => change((s) => { s.hz[k] = v; })} />)}</div>}
            {mold && <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              {canEdit && <button type="button" onClick={() => setPick(mold)} className={`${BTN} ${idle}`}><Icon value="i:box" />{md ? t("เปลี่ยนโมเดล 3 มิติ", "Change 3D model") : t("ใช้โมเดล 3 มิติของจริง", "Use a real 3D model")}</button>}
              {md && <><span className="max-w-40 truncate">{md.name}</span><Mm label={t("ใหญ่", "Size")} value={md.mm} lim={[2, 200]} disabled={!canEdit} onSet={(v) => change((s) => { const q = s.mold[mold]; if (q) q.mm = v; })} /><button type="button" disabled={!canEdit} onClick={() => change((s) => { const q = s.mold[mold]; if (q) q.rot = ((q.rot + 90 + 180) % 360) - 180; })} className={`${BTN} ${idle}`}>{t("หมุน 90°", "Turn 90°")}</button><button type="button" disabled={!canEdit} onClick={() => change((s) => { delete s.mold[mold]; })} className={`${BTN} ${idle}`}>{t("ใช้ทรงมาตรฐาน", "Use standard shape")}</button></>}
              {moldFailed(mold) && <span className="text-rose-700">{t("เปิดไฟล์โมเดลไม่ได้ ใช้ทรงมาตรฐานแทน", "Could not open the model, showing the standard shape")}</span>}
            </div>}
            {(slot === "lab" || slot === "clo" || slot === "ring") && <div className="space-y-2"><button type="button" data-pose-open={slot} aria-expanded={posing === slot} onClick={() => setPosing(posing === slot ? null : slot)} className={`${BTN} ${posing === slot ? picked : idle}`}><Icon value="i:arrows-move" />{t("เลื่อนและหมุน XYZ", "Move and rotate XYZ")}</button>{posing === slot && <PosePanel m={m} S={S} g={slot} canEdit={canEdit} change={change} slide={slide} slideEnd={slideEnd} />}</div>}
          </>}
        </>}
      </Section>
    );
  };
  return (
    <div className="space-y-5">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t("ใส่ขนาดที่วัดจากของจริง ภาพ 3 มิติและแพทเทิร์นจะเปลี่ยนตาม ดึงจุดสีฟ้าเพื่อย้ายตำแหน่ง", "Enter sizes measured on the real part; the 3D and pattern follow. Drag the blue dots to move parts")}</p>
      {m.rows().flatMap((r) => [row(r.slot, r.title, r.kinds, r.gone), r.slot === "lab" ? <div key="text">{S.hw.lab !== "none" && !S.mold.lab && <label className="flex items-center gap-2 text-xs text-slate-600">{t("ข้อความบนป้าย", "Label text")}<input defaultValue={S.text} key={S.text} maxLength={40} disabled={!canEdit} onBlur={(e) => { const v = e.target.value; if (v !== S.text) change((s) => { s.text = v; }); }} className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2" /></label>}</div> : null])}
      <p className="text-xs text-slate-500">{t("พื้นที่ผ้าคิดจากกรอบของแต่ละชิ้น ยังไม่รวมเศษตอนวางผ้า", "Cloth area is each piece's bounding box, before layout waste")}</p>
      {pick && <ModelPicker open onClose={() => setPick(null)} title={t("เลือกโมเดลอะไหล่", "Pick a hardware model")} onPick={(x) => { const slot = pick; change((s) => { s.mold[slot] = { ref: x.model_ref, name: x.name, mm: clamp(Math.round(Math.max(x.w ?? 0, x.h ?? 0, x.d ?? 0) * 10) || 20, 2, 200), rot: 0 }; }); }} />}
    </div>
  );
}
function Mm({ label, value, lim, disabled, onSet }: { label: string; value: number; lim: [number, number]; disabled?: boolean; onSet: (v: number) => void }) {
  const t = useT();
  return <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">{label}<input key={value} type="number" defaultValue={value} min={lim[0]} max={lim[1]} disabled={disabled} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value && Number.isFinite(v) && v !== value) onSet(clamp(v, ...lim)); else e.target.value = String(value); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className="h-8 w-16 rounded-md border border-slate-200 px-1.5 text-right tabular-nums disabled:bg-slate-50" />{t("มม.", "mm")}</label>;
}

/* ───────── วิธีเย็บ + ช่างยืนยัน ───────── */
export function SewPanel({ S, m, canEdit, change, seamKey, setSeam, userName }: PanelProps) {
  const t = useT(), list = m.seams(), s = list.find((q) => q.key === seamKey) ?? null, ok = s ? S.ok[s.key] : undefined, state = s ? seamSure(S, s) : null, n = list.filter((q) => seamSure(S, q) === "ok").length;
  const [note, setNote] = useState("");
  useEffect(() => { setNote(ok?.note ?? ""); }, [ok?.note, s?.key]);
  const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 border-t border-slate-100 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="text-slate-800">{children}</dd></div>;
  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t(`ช่างยืนยันแล้ว ${n} จาก ${list.length} ตะเข็บ เรียงตามลำดับเย็บจริง`, `${n} of ${list.length} seams confirmed, in sewing order`)}</p>
      <ol className="space-y-1">{list.map((q, i) => { const u = seamSure(S, q), on = q.key === seamKey; return (
        <li key={q.key}><button type="button" data-seam={q.key} aria-pressed={on} onClick={() => setSeam(on ? null : q.key)} className={`flex min-h-9 w-full items-center gap-2 rounded-lg border px-2.5 py-1 text-left text-xs ${on ? picked : idle}`}>
          <span className="w-5 shrink-0 text-center tabular-nums">{i + 1}</span><span className="min-w-0 flex-1">{t(...q.title)}</span>
          <span className={u === "ok" ? "text-emerald-700" : u === "changed" ? "text-amber-700" : "text-slate-500"}>{u === "ok" ? t("ยืนยันแล้ว", "Confirmed") : u === "changed" ? t("ต้องยืนยันใหม่", "Confirm again") : t("ค่าแนะนำ", "Suggested")}</span>
        </button></li>); })}</ol>
      {s && <section className="space-y-3">
        <div><h2 className="text-sm font-semibold text-slate-800">{t(...s.name)}</h2><p className="text-xs text-slate-700">{t(...s.how)}</p></div>
        <SeamArt seam={s} col={S.col} />
        <StitchPick key={s.key} S={S} m={m} s={s} canEdit={canEdit} change={change} />
        <dl className="text-xs">
          <Row k={t("เผื่อตอนตัด", "Allowance")}>{t(...s.cut)}
            {s.allow != null && canEdit && <span className="mt-1.5 flex flex-wrap items-center gap-1.5">{t("ช่างแก้เป็น", "Change to")}<input key={`${s.key}${s.allow}`} type="number" min={0} max={5} step={0.1} defaultValue={s.allow} aria-label={t("ค่าเผื่อที่ช่างแก้ (ซม.)", "Craftsman's allowance (cm)")} onBlur={(e) => { const v = Number(e.target.value), k = s.key; if (e.target.value && Number.isFinite(v) && v !== s.allow) change((x) => { x.cut[k] = Math.round(clamp(v, 0, 5) * 10) / 10; }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className="h-8 w-16 rounded-md border border-slate-200 px-1.5 text-right" />{t("ซม.", "cm")}{S.cut[s.key] != null && <button type="button" onClick={() => change((x) => { delete x.cut[s.key]; })} className={`${BTN} ${idle}`}>{t("ใช้ค่าแนะนำ", "Use suggested")}</button>}</span>}</Row>
          {s.len != null && <Row k={t("ความยาว", "Length")}>{f1(s.len)} {t("ซม.", "cm")}</Row>}
          <Row k={t("เครื่อง", "Machine")}>{t(...s.machine)}</Row>
          {s.type !== "set" && <Row k={t("ด้ายและเข็ม", "Thread, needle")}>{t(`ด้ายโพลีเอสเตอร์ เข็มเบอร์ ${S.fab === "nylon" ? 14 : 16} ฝีเข็มราว 3 มม.`, `Polyester thread, needle ${S.fab === "nylon" ? 14 : 16}, stitch about 3 mm`)}</Row>}
          <Row k={t("ทำไม", "Why")}>{t(...s.why)}</Row>
          <Row k={t("ที่มา", "Source")}>{state === "ok" && ok ? t(`ยืนยันโดย ${ok.by || "ช่าง"} ${new Date(ok.at).toLocaleDateString("th-TH", { dateStyle: "medium" })}`, `Confirmed by ${ok.by || "craftsman"} ${new Date(ok.at).toLocaleDateString("en-GB", { dateStyle: "medium" })}`) : state === "changed" ? t("เคยยืนยันแล้ว แต่วิธีหรือค่าเผื่อเปลี่ยนไป", "Was confirmed, but the method or allowance has changed") : s.seen ? t("แนวเย็บเห็นจากใบจริง เครื่องและค่าเผื่อเป็นค่าแนะนำ", "Stitching is visible on the bag; machine and allowance are suggestions") : t("มองไม่เห็นจากภายนอก เป็นวิธีแนะนำ ให้ช่างยืนยัน", "Not visible from outside; a suggestion for the craftsman to confirm")}</Row>
        </dl>
        {(canEdit || ok?.note) && <label className="block space-y-1 text-xs text-slate-600">{t("โน้ตจากช่าง", "Craftsman's note")}<textarea value={note} disabled={!canEdit} maxLength={300} rows={2} onChange={(e) => setNote(e.target.value)} onBlur={() => { const k = s.key; if (ok && note.trim() !== (ok.note ?? "")) change((x) => { const q = x.ok[k]; if (q) { if (note.trim()) q.note = note.trim(); else delete q.note; } }); }} className="w-full rounded-md border border-slate-200 p-2 text-slate-800 disabled:bg-slate-50" /></label>}
        {canEdit && <div className="flex flex-wrap gap-1.5">
          {state !== "ok" && <button type="button" data-confirm-seam onClick={() => change((x) => { x.ok[s.key] = { by: userName, at: new Date().toISOString(), sig: seamSig(s), ...(note.trim() ? { note: note.trim() } : {}) }; })} className={`${BTN} border-emerald-600 bg-emerald-600 px-3 text-white hover:bg-emerald-700`}><Icon value="i:circle-check" />{t("ยืนยันว่าเย็บแบบนี้", "Confirm this seam")}</button>}
          {ok && <button type="button" onClick={() => change((x) => { delete x.ok[s.key]; })} className={`${BTN} ${idle}`}>{t("ยกเลิกการยืนยัน", "Undo confirmation")}</button>}
        </div>}
      </section>}
    </div>
  );
}
