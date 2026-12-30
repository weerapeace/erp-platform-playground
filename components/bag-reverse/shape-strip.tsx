"use client";
/** แถบบนสุดของงานแกะ: เลือกทรงจากการ์ดรูป + เริ่มจากรุ่นใน ERP (พับเก็บได้หลังเลือก) · การย้อนกลับใช้ปุ่มเดียวกับทั้งหน้า */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ConfirmDialog } from "@/components/modal";
import { ParentSkuPicker } from "@/components/pickers";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { EDIT_BASE, SIZE_NAME, clamp, cleanReverse, f1, switchShape, type EditId, type ReverseState, type SizeKey } from "@/lib/bag-reverse";
import { SHAPES, SHAPE_KEYS, type ShapeKey } from "@/lib/bag-reverse-kinds";
import { rehostAddons } from "@/lib/bag-reverse-addons";
import { modelFor } from "@/lib/bag-reverse-shapes";
import { TEMPLATES, startFrom } from "@/lib/bag-reverse-templates";
import { PhotoStart } from "./photo-start";
import { TemplateShelf, templateImg } from "./template-shelf";
import type { Change } from "./panels";

type Want = { src: ReverseState; name: string; /** รูปที่ใช้สร้าง → เป็นรูปด้านหน้า */ shot?: string };
type Model = { id: string; code: string; name: string; W: number | null; H: number | null; D: number | null; image_key: string | null };
export function ShapeIcon({ k, size = 44 }: { k: ShapeKey; size?: number }) { return <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round"><path d={SHAPES[k].icon} /></svg>; }
/** มีของที่เปลี่ยนทรงแล้วต้องเริ่มใหม่ไหม (การยืนยัน · ค่าเผื่อที่แก้ · ชิ้นที่ดัดเอง) */
const hasWork = (S: ReverseState) => Object.keys(S.ok).length > 0 || Object.keys(S.cut).length > 0 || (Object.keys(EDIT_BASE) as EditId[]).some((k) => JSON.stringify(S.E[k]) !== JSON.stringify(EDIT_BASE[k]));

export function ShapeStrip({ S, canEdit, change, startOpen }: { S: ReverseState; canEdit: boolean; change: Change; startOpen: boolean }) {
  const t = useT(), toast = useToast(), [open, setOpen] = useState(startOpen && canEdit), [ask, setAsk] = useState<ShapeKey | null>(null), [busy, setBusy] = useState(false), [count, setCount] = useState<Partial<Record<ShapeKey, number | null>>>({}), def = SHAPES[S.shape];
  useEffect(() => { if (!open) return; let ok = true; apiFetch("/api/pattern-projects/bag-models").then((r) => (r.ok ? r.json() : null)).then((j) => { if (ok && j?.data) setCount(j.data); }).catch(() => { /* นับไม่ได้ = ไม่โชว์จำนวน เลือกทรงได้ตามปกติ */ }); return () => { ok = false; }; }, [open]);
  const back = (old: ReverseState) => () => change((s) => { Object.assign(s, JSON.parse(JSON.stringify(old))); });
  const apply = (k: ShapeKey) => { const old = S; setAsk(null); change((s) => { switchShape(s, k); rehostAddons(s, modelFor(() => s)); }); toast.undo(t(`เปลี่ยนเป็นทรง ${SHAPES[k].name[0]} แล้ว`, `Changed to ${SHAPES[k].name[1].toLowerCase()}`), back(old)); };
  const [shelf, setShelf] = useState(false), [want, setWant] = useState<Want | null>(null), [snap, setSnap] = useState(false), busyWork = hasWork(S) || S.ad.length > 0 || Object.keys(S.sure).length > 0;
  const begin = (w: Want) => { const old = S; setWant(null); setShelf(false); setSnap(false); setOpen(false); change((s) => { Object.assign(s, startFrom(s, w.src)); if (w.shot) s.shots.front = { key: w.shot, x: 0, y: 0, s: 1, o: 0.5 }; }); toast.undo(t(`เริ่มจากแม่แบบ ${w.name} แล้ว`, `Started from ${w.name}`), back(old), { ms: 12000 }); };
  const offer = (w: Want) => { if (busyWork) { setShelf(false); setSnap(false); setWant(w); } else begin(w); };
  const choose = (k: ShapeKey) => { if (k === S.shape || !canEdit) return; if (hasWork(S)) setAsk(k); else apply(k); };
  const fromModel = async (id: string) => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/pattern-projects/bag-models?id=${encodeURIComponent(id)}`), j = await r.json().catch(() => ({})); if (!r.ok || !j.data) throw new Error(j.error || `HTTP ${r.status}`);
      const q = j.data as Model, keys = def.sizes.filter((k): k is "W" | "H" | "D" => k !== "F"), old = S, got = keys.filter((k) => q[k]), cut = got.filter((k) => q[k]! < def.lim[k][0] || q[k]! > def.lim[k][1]), miss = keys.filter((k) => !q[k]), photo = !!q.image_key && !S.shots.front, label = (l: SizeKey[], i: 0 | 1) => l.map((k) => (def.size?.[k] ?? SIZE_NAME[k])[i]).join(" ");
      change((s) => {
        s.from = { id: q.id, code: q.code, name: q.name };
        for (const k of got) { s.P[k] = clamp(q[k]!, Math.max(def.lim[k][0], k === "D" ? 0.4 : 0), def.lim[k][1]); delete s.sure[k]; if (k === "D") delete s.off.gus; }
        if (photo) s.shots.front = { key: q.image_key!, x: 0, y: 0, s: 1, o: 0.5 };
        Object.assign(s, cleanReverse(s));
      });
      toast.undo([t(got.length ? `ใช้ขนาดจาก ${q.code}: ${got.map((k) => `${label([k], 0)} ${f1(q[k]!)}`).join(" · ")} ซม.` : `${q.code} ยังไม่ได้กรอกขนาดใน ERP`, got.length ? `Sizes from ${q.code}: ${got.map((k) => `${label([k], 1)} ${f1(q[k]!)}`).join(" · ")} cm` : `${q.code} has no sizes in the ERP`),
        ...(got.length && miss.length ? [t(`ไม่มี${label(miss, 0)}ใน ERP ใช้ค่าเดิม`, `No ${label(miss, 1).toLowerCase()} in the ERP, kept as is`)] : []), ...(cut.length ? [t(`${label(cut, 0)}เกินช่วงที่ปรับได้ ใช้ค่าใกล้สุด`, `${label(cut, 1)} out of range, nearest value used`)] : []), ...(photo ? [t("ใส่รูปปกเป็นรูปด้านหน้า", "Cover photo set as the front photo")] : [])].join(" · "), back(old), { ms: 12000 });
    } catch (e) { toast.error((e as Error).message || t("โหลดขนาดของรุ่นไม่สำเร็จ", "Could not load the model's sizes"), { details: e }); }
    finally { setBusy(false); }
  };
  const btn = "inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50";
  return (
    <section data-shape-strip aria-label={t("ทรงกระเป๋า", "Bag shape")} className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        {!open && <span className="text-slate-600"><ShapeIcon k={S.shape} size={28} /></span>}
        <h2 className="text-sm font-semibold text-slate-800">{open ? t("กระเป๋าใบนี้ทรงไหน", "Which shape is this bag?") : t(`ทรง ${def.name[0]}`, def.name[1])}</h2>
        {S.from && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{t("เริ่มจากรุ่น", "From model")} {S.from.code}{canEdit && <button type="button" aria-label={t("เลิกผูกกับรุ่นนี้ ขนาดคงเดิม", "Unlink this model, sizes stay")} title={t("เลิกผูกกับรุ่นนี้ ขนาดคงเดิม", "Unlink this model, sizes stay")} onClick={() => change((s) => { s.from = null; })} className="grid h-5 w-5 place-items-center rounded-full hover:bg-slate-200"><Icon value="i:x" /></button>}</span>}
        {canEdit && !open && <button type="button" data-open-photo onClick={() => setSnap(true)} className={`${btn} ml-auto`}><Icon value="i:camera" />{t("จากรูปถ่าย", "From a photo")}</button>}
        {canEdit && !open && <button type="button" data-open-shelf onClick={() => setShelf(true)} className={btn}><Icon value="i:layout-grid" />{t("แม่แบบ", "Templates")}</button>}
        {canEdit && <button type="button" data-shape-toggle aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${btn} ${open ? "ml-auto" : ""}`}>{open ? t("พับเก็บ", "Collapse") : t("เปลี่ยนทรงหรือรุ่น", "Change shape or model")}</button>}
      </div>
      {open && <div className="mt-3 space-y-3">
        <div className="grid gap-2 md:grid-cols-2"><button type="button" data-open-shelf onClick={() => setShelf(true)} className="flex w-full items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-2 text-left hover:border-blue-400">
          <span className="flex shrink-0 -space-x-3">{["crossbody", "tophandle", "shopper", "school"].map((k, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={k} src={templateImg(k)} alt="" width={60} height={50} className={`h-12 w-14 rounded-lg border-2 border-white object-cover ${i > 1 ? "hidden sm:block" : ""}`} />))}</span>
          <span className="min-w-0"><span className="block text-sm font-semibold text-blue-900">{t(`เริ่มจากแม่แบบสำเร็จ ${TEMPLATES.length} ใบ`, `Start from ${TEMPLATES.length} ready bags`)}</span><span className="block text-xs text-blue-800">{t("ได้ขนาด ผิว ช่อง และอะไหล่ครบ แล้วดัดต่อ", "Sizes, skin, pockets and hardware included")}</span></span></button>
        <button type="button" data-open-photo onClick={() => setSnap(true)} className="flex w-full items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 p-2 text-left hover:border-violet-400"><span className="grid h-12 w-14 shrink-0 place-items-center rounded-lg bg-white text-2xl text-violet-600"><Icon value="i:camera" /></span><span className="min-w-0"><span className="block text-sm font-semibold text-violet-900">{t("สร้างจากรูปถ่าย", "Build from a photo")}</span><span className="block text-xs text-violet-800">{t("วัดสัดส่วนกับสีจากรูปให้ แล้วเลือกใบที่ใกล้สุด", "Reads proportions and colour, then you pick the closest")}</span></span></button></div>
        <p className="text-xs text-slate-600">{t("หรือเริ่มจากทรงเปล่า", "Or start from a plain shape")}</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-7" role="group" aria-label={t("เลือกทรง", "Pick a shape")}>{SHAPE_KEYS.map((k) => { const d = SHAPES[k], on = k === S.shape, n = count[k]; return (
          <button key={k} type="button" data-shape={k} aria-pressed={on} title={t(...d.parts)} onClick={() => choose(k)} className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-1.5 py-2 text-center ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
            <ShapeIcon k={k} /><span className="text-xs font-medium">{t(...d.name)}</span><span className={`hidden text-[11px] sm:block ${on ? "text-blue-700" : "text-slate-500"}`}>{t(...d.parts)}</span>{n ? <span className={`text-[11px] tabular-nums ${on ? "text-blue-700" : "text-slate-500"}`}>{t(`มีราว ${n} รุ่น`, `about ${n} models`)}</span> : null}
          </button>); })}</div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600"><span>{t("มีรุ่นนี้ใน ERP แล้ว ดึงขนาดกับรูปมาเริ่มได้", "Already in the ERP? Start from its sizes and photo")}</span>
          <div className="min-w-[220px] max-w-md flex-1"><ParentSkuPicker value={S.from} disabled={busy} disableCreate placeholder={t("เลือกรุ่น", "Pick a model")} onChange={(v) => { if (v) void fromModel(v.id); else change((s) => { s.from = null; }); }} /></div></div>
      </div>}
      <TemplateShelf open={shelf} onClose={() => setShelf(false)} onPick={(src, name) => offer({ src, name })} />
      {snap && <PhotoStart open onClose={() => setSnap(false)} S={S} onPick={(src, name, shot) => offer({ src, name, shot })} />}
      <ConfirmDialog open={!!want} onClose={() => setWant(null)} onConfirm={() => { if (want) begin(want); }} title={want ? t(`เริ่มใหม่จาก ${want.name}`, `Start over from ${want.name}`) : ""} confirmText={t("ใช้แม่แบบนี้", "Use this template")}
        message={t("รูปอ้างอิง ข้อความบนป้าย และแสงอยู่ครบ แต่ขนาด ผิว ช่อง อะไหล่ และการยืนยันของช่างจะเปลี่ยนเป็นของแม่แบบ กดย้อนกลับได้", "Reference photos, label text and lighting stay. Sizes, skin, pockets, hardware and confirmations are replaced by the template. You can undo")} />
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} onConfirm={() => { if (ask) apply(ask); }} title={ask ? t(`เปลี่ยนเป็นทรง ${SHAPES[ask].name[0]}`, `Change to ${SHAPES[ask].name[1].toLowerCase()}`) : ""} confirmText={t("เปลี่ยนทรง", "Change shape")}
        message={t("รูป ขนาด สี อะไหล่ และช่องที่เพิ่มเองอยู่ครบ แต่ชิ้นที่ดัดไว้ ค่าเผื่อที่แก้ และการยืนยันของช่างต้องเริ่มใหม่ เพราะชิ้นไม่เหมือนกัน กดย้อนกลับได้", "Photos, sizes, colours, hardware and added pockets stay. Reshaped pieces, changed allowances and confirmations start over because the pieces differ. You can undo")} />
    </section>
  );
}
