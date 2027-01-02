"use client";

/** 🎭 แผงตัวเปิดฉาก: เลือกชุด (เมฆ ดอกไม้ ใบไม้ ต้นไม้) วิธีเปิด จำนวน ขนาด ชิ้นที่ใช้ + เก็บเป็นแบบของฉันไว้ใช้กับงานอื่น · กติกา lib/studio-opener */
import { useCallback, useEffect, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { ERPFormField, ERPInput } from "@/components/form";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { RangeInput } from "@/components/range-input";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { OPENER_ART_MAX, OPENER_COUNT, OPENER_MOVES, OPENER_SETS, OPENER_SIZE, fallKind, isOpenerArt, liveArt, openerSet, type Opener, type OpenerArt, type OpenerRow } from "@/lib/studio-opener";
import { sceneArtUrl, type SceneDoc } from "@/lib/studio-scene";
import { studioWrite } from "../use-studio";
import { AlbumPieces } from "./album-pieces";
import { BTN } from "./detail-parts";

const API = "/api/studio/scene-openers", H = "text-sm font-semibold text-slate-700";
const src = (key: string) => (isOpenerArt(key) ? sceneArtUrl(key) : r2ImageUrl(key, 160) ?? "");
function Fan({ o, big }: { o: Opener; big?: boolean }) {
  return <span className={`flex items-center justify-center overflow-hidden rounded-md bg-[#97141a] ${big ? "h-16 w-full" : "h-11 w-16 shrink-0"}`}>{liveArt(o).slice(0, 3).map((a, i) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={a.key} src={src(a.key)} alt="" loading="lazy" draggable={false} className={`h-4/5 min-w-0 object-contain ${big ? "max-w-[50%]" : "max-w-[60%]"} ${i ? "-ml-4" : ""}`} />))}</span>;
}

function useOpeners(trash: boolean) {
  const t = useT(), [rows, setRows] = useState<OpenerRow[] | null>(null), [error, setError] = useState(""), [edit, setEdit] = useState(false), turn = useRef(0);
  const load = useCallback(async () => {
    const me = ++turn.current; setError("");
    try { const r = await apiFetch(`${API}${trash ? "?trash=1" : ""}`), j = await r.json() as { data: OpenerRow[] | null; can?: { edit: boolean }; error: string | null }; if (!r.ok || j.error) throw new Error(j.error ?? ""); if (me === turn.current) { setRows(j.data ?? []); setEdit(!!j.can?.edit); } }
    catch (e) { if (me === turn.current) setError((e as Error).message || t("เปิดรายการไม่ได้ กรุณาลองใหม่", "Couldn't open the list. Please try again")); }
  }, [trash, t]);
  useEffect(() => { setRows(null); void load(); }, [trash]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rows, error, edit, load };
}

type Naming = { /** ไม่มี = เก็บใหม่ */ row?: OpenerRow; name: string; name_en: string };
function Mine({ opener, onUse }: { opener: Opener; onUse: (r: OpenerRow) => void }) {
  const t = useT(), toast = useToast(), menu = useContextMenu(), [trash, setTrash] = useState(false), lib = useOpeners(trash), [form, setForm] = useState<Naming | null>(null), nm = (r: OpenerRow) => t(r.name, r.name_en || r.name);
  const run = async (job: () => Promise<unknown>) => { try { await job(); await lib.load(); return true; } catch (e) { toast.error((e as Error).message); return false; } };
  const patch = (id: string, body: unknown) => studioWrite(`${API}/${id}`, "PATCH", body);
  const save = async () => {
    if (!form?.name.trim()) return; const { row, name, name_en } = form;
    if (row) { if (await run(() => patch(row.id, { name, name_en }))) { setForm(null); toast.undo(t("เปลี่ยนชื่อแล้ว", "Renamed"), () => void run(() => patch(row.id, { name: row.name, name_en: row.name_en }))); } return; }
    let id = ""; if (await run(async () => { id = (await studioWrite<{ data: OpenerRow }>(API, "POST", { name, name_en, data: opener })).data.id; })) { setForm(null); toast.undo(t(`เก็บ "${name.trim()}" แล้ว ใช้กับงานอื่นได้เลย`, `Saved "${name.trim()}". You can use it in other works`), () => void run(() => studioWrite(`${API}/${id}`, "DELETE"))); }
  };
  const overwrite = async (r: OpenerRow) => { if (await run(() => patch(r.id, { data: opener }))) toast.undo(t(`บันทึกทับ "${nm(r)}" แล้ว`, `"${nm(r)}" updated`), () => void run(() => patch(r.id, { data: r.data }))); };
  const drop = async (r: OpenerRow) => { if (await run(() => studioWrite(`${API}/${r.id}`, "DELETE"))) toast.undo(t(`ย้าย "${nm(r)}" ไปถังขยะแล้ว งานที่ใช้อยู่ไม่เปลี่ยน`, `"${nm(r)}" moved to trash. Works using it keep it`), () => void run(() => patch(r.id, { restore: true }))); };
  const cmds = (r: OpenerRow): ContextMenuItem[] => [{ key: "name", label: t("เปลี่ยนชื่อ", "Rename"), icon: "i:pencil", onSelect: () => setForm({ row: r, name: r.name, name_en: r.name_en }) }, { key: "over", label: t("บันทึกทับด้วยค่าตอนนี้", "Replace with current settings"), icon: "i:device-floppy", onSelect: () => void overwrite(r) }, { key: "drop", label: t("ลบ", "Delete"), icon: "i:trash", danger: true, onSelect: () => void drop(r) }];
  return (
    <section className="space-y-2 border-t border-slate-200 pt-3">
      <div className="flex items-center gap-2"><h3 className={`${H} flex-1`}>{trash ? t("ถังขยะ", "Trash") : t("แบบของฉัน", "My openers")}</h3><button type="button" className="text-[12px] text-slate-500 underline" onClick={() => setTrash((v) => !v)}>{trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button></div>
      {!trash && lib.edit && <button type="button" className={BTN} onClick={() => setForm({ name: "", name_en: "" })}><Icon value="i:device-floppy" /> {t("เก็บตัวเปิดนี้ไว้ใช้ซ้ำ", "Save this opener")}</button>}
      {lib.error ? <p className="text-[12px] text-rose-600">{lib.error} <button type="button" className="underline" onClick={() => void lib.load()}>{t("ลองใหม่", "Retry")}</button></p> : !lib.rows ? <p className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
        : !lib.rows.length ? <p className="text-[12px] text-slate-500">{trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มี ปรับตัวเปิดให้ถูกใจแล้วกดเก็บ", "Nothing yet. Adjust the opener, then save it")}</p>
        : <ul className="space-y-1">{lib.rows.map((r) => (
          <li key={r.id} {...(!trash && lib.edit ? menu.bind(() => cmds(r), { title: nm(r) }) : {})} className="flex items-center gap-2 rounded-lg border border-slate-200 p-1">
            <button type="button" disabled={trash} onClick={() => onUse(r)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] text-slate-700"><Fan o={r.data} /><span className="min-w-0"><span className="block truncate">{nm(r)}</span>{r.created_by_name && <span className="block truncate text-[12px] text-slate-400">{r.created_by_name}</span>}</span></button>
            {lib.edit && (trash ? <button type="button" className={BTN} onClick={() => void run(() => patch(r.id, { restore: true }))}>{t("กู้คืน", "Restore")}</button>
              : <button type="button" className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100" aria-label={t(`คำสั่งของ ${nm(r)}`, `Actions for ${nm(r)}`)} onClick={(e) => menu.open(e, cmds(r), { title: nm(r) })}><Icon value="i:dots-vertical" /></button>)}
          </li>))}</ul>}
      {menu.element}
      {form && <ERPModal open size="sm" title={form.row ? t("เปลี่ยนชื่อตัวเปิดฉาก", "Rename the opener") : t("เก็บตัวเปิดฉากไว้ใช้ซ้ำ", "Save the opener")} onClose={() => setForm(null)} hasUnsavedChanges={form.name !== (form.row?.name ?? "") || form.name_en !== (form.row?.name_en ?? "")}
        footer={<div className="flex justify-end gap-2"><button type="button" className={BTN} onClick={() => setForm(null)}>{t("ยกเลิก", "Cancel")}</button><SaveButton disabled={!form.name.trim()} onSave={save} /></div>}>
        <div className="space-y-3"><ERPFormField label={t("ชื่อ", "Name")}><ERPInput value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} /></ERPFormField><ERPFormField label={t("ชื่ออังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)")}><ERPInput value={form.name_en} maxLength={80} onChange={(e) => setForm({ ...form, name_en: e.target.value })} /></ERPFormField></div>
      </ERPModal>}
    </section>
  );
}

export function OpenerPanel({ doc, onDoc, onReplay, load }: { doc: SceneDoc; /** replaced = เปลี่ยนทั้งชุด (มีปุ่มย้อนกลับ) */ onDoc: (p: Partial<SceneDoc>, replaced?: string) => void; /** เล่นตอนเปิดฉากให้ดู */ onReplay: () => void; /** ตรวจว่ารูปเปิดได้ */ load: (key: string) => Promise<void> }) {
  const t = useT(), toast = useToast(), [more, setMore] = useState(false), o = doc.opener, put = (p: Partial<Opener>, play = false) => { onDoc({ opener: { ...o, ...p } }); if (play) onReplay(); }, live = liveArt(o).length;
  const use = (next: Opener, name: string) => { onDoc({ opener: next, clouds: true }, t(`ใช้ตัวเปิด "${name}" แล้ว`, `Using the "${name}" opener`)); onReplay(); };
  const add = async (key: string, label: string) => {
    if (o.art.some((a) => a.key === key)) { toast.info(t("มีชิ้นนี้ในชุดแล้ว", "This piece is already in the set")); return; }
    await load(key); const name = label.trim().slice(0, 80); put({ art: [...o.art, { key, th: name || "ชิ้นส่วน", en: name || "Element" }] }); toast.success(t("เพิ่มในตัวเปิดแล้ว", "Added to the opener"));
  };
  const change = (key: string, f: (a: OpenerArt) => OpenerArt | null) => put({ art: o.art.flatMap((a) => (a.key === key ? f(a) ?? [] : a)) });
  return (
    <div className="space-y-4 text-[13px] text-slate-600">
      <ToggleSwitch on={doc.clouds} onChange={(clouds) => { onDoc({ clouds }); if (clouds) onReplay(); }} label={t("มีตัวเปิดฉาก", "Show an opener")} />
      <section className="space-y-2"><div className="flex items-center gap-2"><h3 className={`${H} flex-1`}>{t("เลือกชุด", "Pick a set")}</h3>{doc.clouds && <button type="button" className={BTN} onClick={onReplay}><Icon value="i:player-play" /> {t("ดูตอนเปิด", "Play it")}</button>}</div>
        <div className="grid grid-cols-2 gap-2">{OPENER_SETS.map((s) => { const on = doc.clouds && o.set === s.key; return (
          <button key={s.key} type="button" aria-pressed={on} onClick={() => use(openerSet(s.key), t(s.th, s.en))} className={`space-y-1 rounded-lg border p-1 ${on ? "border-violet-600 ring-1 ring-violet-600" : "border-slate-200 hover:border-violet-400"}`}><Fan o={openerSet(s.key)} big /><span className="block text-slate-700">{t(s.th, s.en)}</span></button>); })}</div></section>
      {doc.clouds && <>
        <Choice use="one" label={t("เปิดฉากแบบไหน", "How it opens")} value={o.move} onChange={(move) => put({ move }, true)} options={OPENER_MOVES} />
        <RangeInput label={t("จำนวนชิ้น", "Pieces")} ariaLabel={t("จำนวนชิ้น", "Pieces")} min={OPENER_COUNT[0]} max={OPENER_COUNT[1]} hardMin={OPENER_COUNT[0]} hardMax={OPENER_COUNT[1]} value={o.count} defaultValue={openerSet(o.set).count} onChange={(count) => put({ count: Math.round(count) })} />
        <RangeInput label={t("ขนาดชิ้น", "Piece size")} ariaLabel={t("ขนาดชิ้น", "Piece size")} unit="%" min={OPENER_SIZE[0]} max={OPENER_SIZE[1]} hardMin={OPENER_SIZE[0]} hardMax={OPENER_SIZE[1]} value={o.size} defaultValue={openerSet(o.set).size} onChange={(size) => put({ size: Math.round(size) })} />
        <section className="space-y-2"><h3 className={H}>{t("ชิ้นที่ใช้", "Pieces used")} <span className="font-normal text-slate-400">{live}/{o.art.length}</span></h3>
          <div className="grid grid-cols-3 gap-2">{o.art.map((a) => { const n = t(a.th, a.en), last = !a.off && live === 1; return (
            <div key={a.key} className={`relative rounded-lg border ${a.off ? "border-slate-200" : "border-violet-500"}`}>
              <button type="button" aria-pressed={!a.off} disabled={last} title={last ? t("ต้องใช้อย่างน้อย 1 ชิ้น", "At least one piece is needed") : n} onClick={() => change(a.key, ({ off, ...x }) => (off ? x : { ...x, off: true }))} className="block w-full p-1 text-[12px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(a.key)} alt="" loading="lazy" className={`h-14 w-full object-contain ${a.off ? "opacity-30" : ""}`} /><span className={`block truncate ${a.off ? "text-slate-400 line-through" : ""}`}>{n}</span></button>
              {!isOpenerArt(a.key) && !last && <button type="button" onClick={() => change(a.key, () => null)} aria-label={t(`เอา ${n} ออก`, `Remove ${n}`)} className="absolute right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-500 shadow hover:text-rose-600"><Icon name="trash" /></button>}
            </div>); })}</div>
          <button type="button" className={BTN} aria-expanded={more} disabled={!more && o.art.length >= OPENER_ART_MAX} onClick={() => setMore((v) => !v)}><Icon value={more ? "i:chevron-up" : "i:plus"} /> {more ? t("ปิดคลัง", "Close the library") : t("เพิ่มชิ้นจากคลัง Element", "Add from Elements")}</button>
          {more && <AlbumPieces disabled={o.art.length >= OPENER_ART_MAX} onAdd={add} />}
        </section>
      </>}
      <section className="space-y-3 border-t border-slate-200 pt-3">
        {doc.clouds && <ToggleSwitch on={doc.close} onChange={(close) => onDoc({ close })} label={t("กลับมาปิดฉากตอนจบ เล่นวนไม่สะดุด", "Close again at the end for a smooth loop")} />}
        <ToggleSwitch on={doc.petals} onChange={(petals) => onDoc({ petals })} label={fallKind(o) === "leaf" ? t("ใบไม้ร่วงในฉาก", "Falling leaves") : t("กลีบดอกไม้ร่วงในฉาก", "Falling petals")} />
      </section>
      {doc.clouds && <Mine opener={o} onUse={(r) => use(r.data, t(r.name, r.name_en || r.name))} />}
    </div>
  );
}
