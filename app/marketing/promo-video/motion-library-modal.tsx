"use client";
/**
 * คลังท่าเคลื่อนไหว 8 หมวด (ระยะ 6 → ขยาย 2026-12-16 · เจ้าของเลือก 52 ท่า + A-D)
 *   แท็บตามหมวด (ScrollTabs) · การ์ดท่า = ชื่อไทย/อังกฤษ + คำอธิบาย + ป้าย "เหมาะกับ" · ท่าของฉันอยู่ในหมวดของท่าที่ปรับมา
 *   ขวา: ตัวอย่างขยับกับสินค้า/ข้อความจริงของฉาก + ปรับ แรง/เร็ว/ทิศทาง → "ใช้กับฉากนี้" (ปรับค่าแล้ว = บันทึกเป็นท่าของฉันให้อัตโนมัติ)
 *   บันทึกเป็นท่าใหม่ · แก้ชื่อ (ไทย/อังกฤษ) + ค่า · ลบ = ไปถังขยะก่อน (ย้อนกลับ/กู้คืนได้)
 *   ฉากที่ใช้ท่าที่ถูกลบ → ท่าเข้ากลับเป็นป๊อปเด้ง / หมวดอื่นเหมือนไม่ใส่ท่า (ไม่พัง) · กู้ท่าคืน = ฉากกลับมาใช้ท่าเดิม
 *   ทะเบียนท่า: lib/promo-video/motion-catalog.ts
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { createPromoMotion, deletePromoMotion, listPromoMotions, restorePromoMotion, updatePromoMotion } from "@/lib/promo-video/client";
import { MOTION_CATALOG, MOTION_CATS, MOTION_FITS, motionDef, type MotionCat, type MotionDef, type PromoSceneFx } from "@/lib/promo-video/motion-catalog";
import { resolveFx, resolveMotion } from "@/lib/promo-video/motions";
import type { ResolvedFx } from "@/lib/promo-video/fx";
import type { PromoScene, SceneItem } from "@/lib/promo-video/render";
import type { PromoAspect, PromoMotion, PromoMotionParams, PromoOptions, PromoTexts } from "@/lib/promo-video/types";
import { PromoStage } from "./stage";

const btnLine = "h-9 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-10 rounded-lg bg-[var(--ui-accent)] px-3 text-[14px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
type Params = Required<PromoMotionParams>;
type Sel = { id: string | null; base: string; name: string; name_en: string; params: Params };
const DEF: Params = { speed: 1, overshoot: 1, dir: "up" };
const fromBase = (base: string): Sel => ({ id: null, base, name: "", name_en: "", params: { ...DEF } });
const isDefault = (a: Params) => a.speed === 1 && a.overshoot === 1 && a.dir === "up";
const NO_FX: ResolvedFx = { out: null, loop: null, title: null, price: null, transition: null, camera: null, bg: null, deco: [] };
const firstOf = (c: MotionCat) => MOTION_CATALOG.find((d) => d.cat === c)?.key ?? "pop";

/** ท่าที่ฉากใช้อยู่ (ท่าเข้า = motion · อื่น ๆ = fx) */
export type SceneMotionValue = { motion?: string | null; fx?: PromoSceneFx };
/** ค่าในฉากของช่องที่ท่า d ไปลง (ของตกแต่ง = หลายค่า) */
export function slotValues(v: SceneMotionValue, d: MotionDef | null): string[] {
  if (!d) return [];
  if (d.slot === "motion") return [v.motion || "pop"];
  if (d.slot === "deco") return v.fx?.deco ?? [];
  const x = v.fx?.[d.slot]; return x ? [x] : [];
}

export function MotionLibraryModal({ open, onClose, items, font, aspect, canEdit, onChanged, startCat = "in", value, texts, options, onApply, onApplyAll }: {
  open: boolean; onClose: () => void; items: SceneItem[]; font: string; aspect: PromoAspect; canEdit: boolean; onChanged: (list: PromoMotion[]) => void;
  startCat?: MotionCat; value?: SceneMotionValue; texts?: PromoTexts; options?: PromoOptions;
  /** ใส่/เอาออกท่าในฉากปัจจุบัน · key = null = เอาออก (ท่าเข้า = กลับเป็นป๊อปเด้ง) · ของตกแต่ง: ส่ง key ที่มีอยู่ = สลับเอาออก */
  onApply?: (d: MotionDef, key: string | null) => void;
  /** ใช้ท่ากับทุกฉาก (ไม่ใส่ = งานมีฉากเดียว) · label = ชื่อท่าไว้แจ้งผล */
  onApplyAll?: (d: MotionDef, key: string, label: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<PromoMotion[]>([]);
  const [trash, setTrash] = useState<PromoMotion[] | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<MotionCat>(startCat);
  const [sel, setSel] = useState<Sel>(fromBase("pop"));
  const [busy, setBusy] = useState(false);
  /** การ์ดที่ชี้เมาส์/แตะอยู่ → เล่นตัวอย่างเล็กในการ์ด (ข้อเสนอข้อ 5) */
  const [hover, setHover] = useState<{ base: string; params: Params } | null>(null);
  const reload = async () => { const l = await listPromoMotions(); setList(l); onChanged(l); return l; };
  useEffect(() => {
    if (!open) return;
    void reload().catch(() => {});
    setCat(startCat); setTrash(null); setQ("");
    const cur = value ? slotValues(value, motionDef(firstOf(startCat)))[0] : null;
    setSel(fromBase(cur && motionDef(cur)?.cat === startCat ? cur : firstOf(startCat)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startCat]);

  const def = motionDef(sel.base);
  /** ตัวอย่างขยับตามหมวด (ใช้สินค้า/ข้อความจริงของฉาก) */
  const previewOf = (baseKey: string, params: Params): PromoScene[] => {
    const custom = { x: { base: baseKey, params } };
    const pd = motionDef(baseKey);
    const its = items.slice(0, 3);
    const title = texts?.title || t("ลดแรง 12.12", "12.12 big sale"), price = texts?.price || "฿990", old_price = texts?.old_price || "฿1,290";
    const base: PromoScene = { engine: "pop", items: its, texts: {}, options: { ...(options ?? {}), layout: undefined, festival: null }, font, duration: 2.6 };
    const slot = pd?.slot ?? "motion";
    const r = slot === "motion" ? null : resolveFx("c:x", slot, custom);
    const fx = (patch: Partial<ResolvedFx>): ResolvedFx => ({ ...NO_FX, ...patch });
    switch (slot) {
      case "motion": return [{ ...base, motion: resolveMotion("c:x", custom) }];
      case "out": return [{ ...base, fx: fx({ out: r }) }];
      case "loop": return [{ ...base, duration: 3.4, fx: fx({ loop: r }) }];
      case "title": return [{ ...base, items: its.slice(0, 2), texts: { title }, duration: 3, fx: fx({ title: r }) }];
      case "price": return [{ ...base, items: its.slice(0, 1), texts: { price, old_price }, duration: 2.6, fx: fx({ price: r }) }];
      case "transition": return [
        { ...base, items: its.slice(0, 1), duration: 1.3 },
        { ...base, items: its.length > 1 ? its.slice(1, 3) : its, options: { ...base.options, bg: "#DDE7FF" }, duration: 1.7, fx: fx({ transition: r }) },
      ];
      case "camera": return [{ ...base, texts: { title }, duration: 3, fx: fx({ camera: r }) }];
      case "bg": return [{ ...base, duration: 3, fx: fx({ bg: r }) }];
      case "deco": return [{ ...base, texts: { price }, duration: 3, fx: fx({ deco: r ? [r] : [] }) }];
      default: return [base];
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scenes = useMemo(() => previewOf(sel.base, sel.params), [items, font, sel.base, sel.params, texts?.title, texts?.price, texts?.old_price, options, t]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hoverScenes = useMemo(() => (hover ? previewOf(hover.base, hover.params) : null), [hover, items, font, options]);

  const tabs = MOTION_CATS.map((c) => ({ key: c.key, label: t(c.name, c.name_en), count: MOTION_CATALOG.filter((d) => d.cat === c.key).length + list.filter((m) => motionDef(m.base)?.cat === c.key).length }));
  const needle = q.trim().toLowerCase();
  const match = (s: string) => !needle || s.toLowerCase().includes(needle);
  const baseOfKey = (k: string) => (k.startsWith("c:") ? list.find((m) => `c:${m.id}` === k)?.base ?? "" : k);
  const inScene = (k: string) => (value ? slotValues(value, motionDef(baseOfKey(k))).includes(k) : false);
  const cards = [
    ...MOTION_CATALOG.filter((d) => (needle || d.cat === cat) && match(`${d.name} ${d.name_en} ${d.desc} ${d.desc_en}`)).map((d) => ({
      k: d.key, th: d.name, en: d.name_en, desc: t(d.desc, d.desc_en), fits: d.fits, mine: false, isNew: !!d.isNew, base: d.key, params: DEF,
      pick: () => { setSel(fromBase(d.key)); if (needle) setCat(d.cat); },
    })),
    ...list.filter((m) => (needle || motionDef(m.base)?.cat === cat) && match(`${m.name} ${m.name_en ?? ""}`)).map((m) => {
      const bd = motionDef(m.base);
      return {
        k: `c:${m.id}`, th: m.name, en: m.name_en || "", desc: bd ? t(`ปรับจาก ${bd.name}`, `From ${bd.name_en}`) : "", fits: bd?.fits ?? [], mine: true, isNew: false,
        base: m.base, params: { speed: m.params.speed ?? 1, overshoot: m.params.overshoot ?? 1, dir: m.params.dir ?? "up" } as Params,
        pick: () => { setSel({ id: m.id, base: m.base, name: m.name, name_en: m.name_en ?? "", params: { speed: m.params.speed ?? 1, overshoot: m.params.overshoot ?? 1, dir: m.params.dir ?? "up" } }); if (bd) setCat(bd.cat); },
      };
    }),
  ];
  const selKey = sel.id ? `c:${sel.id}` : sel.base;
  const fitName = (f: string) => { const x = MOTION_FITS.find((y) => y.key === f); return x ? t(x.name, x.name_en) : f; };

  const createFromSel = async () => {
    const name = sel.name.trim() || `${def ? t(def.name, def.name_en) : sel.base} ${t("(ปรับ)", "(custom)")}`;
    const m = await createPromoMotion({ name, name_en: sel.name_en.trim() || (def ? `${def.name_en} (custom)` : null), base: sel.base, params: sel.params });
    await reload(); setSel({ ...sel, id: m.id, name });
    return m;
  };
  const saveNew = async () => {
    setBusy(true);
    try { await createFromSel(); toast.success(t("บันทึกเป็นท่าของฉันแล้ว", "Saved as my motion")); }
    catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const saveEdit = async () => {
    if (!sel.id || !sel.name.trim()) { toast.error(t("ตั้งชื่อท่าก่อน", "Name the motion first")); return; }
    setBusy(true);
    try { await updatePromoMotion(sel.id, { name: sel.name, name_en: sel.name_en || null, params: sel.params }); await reload(); toast.success(t("บันทึกการแก้แล้ว", "Changes saved")); }
    catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!sel.id) return;
    const id = sel.id, name = sel.name;
    try {
      await deletePromoMotion(id); await reload(); setSel(fromBase(sel.base));
      toast.undo(t(`ลบท่า "${name}" ไปถังขยะแล้ว`, `Moved "${name}" to trash`), async () => { await restorePromoMotion(id); await reload(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  /** ใช้กับฉากนี้ · ปรับค่าแล้วแต่ยังไม่บันทึก → บันทึกเป็นท่าของฉันก่อน (ค่าที่ปรับจะได้ไม่หาย) */
  const apply = async (all = false) => {
    if (!onApply || !def) return;
    let key = selKey;
    if (!sel.id && !isDefault(sel.params)) {
      setBusy(true);
      try { const m = await createFromSel(); key = `c:${m.id}`; toast.success(t("บันทึกค่าที่ปรับเป็นท่าของฉันแล้ว", "Saved your adjusted values as a motion")); }
      catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: (e as Error).message }); return; }
      finally { setBusy(false); }
    }
    if (all && onApplyAll) onApplyAll(def, key, sel.id ? sel.name : t(def.name, def.name_en));
    else onApply(def, key);
  };
  const used = inScene(selKey);
  const slider = (k: "speed" | "overshoot", label: string, min: number, max: number) => (
    <label className="flex flex-col gap-1 text-[12px] text-[var(--ui-text-3)]">
      <span className="flex justify-between">{label}<span className="tabular-nums">{sel.params[k].toFixed(2)}</span></span>
      <input type="range" min={min} max={max} step={0.05} value={sel.params[k]} disabled={!canEdit} onChange={(e) => setSel({ ...sel, params: { ...sel.params, [k]: Number(e.target.value) } })} />
    </label>
  );
  const goingOut = def?.slot === "transition" || def?.cat === "out";
  const dirLabels = goingOut
    ? { down: t("ไปทางล่าง", "Downward"), right: t("ไปทางขวา", "To the right"), left: t("ไปทางซ้าย", "To the left"), up: t("ไปทางบน", "Upward") }
    : { down: t("จากบน", "From above"), right: t("จากซ้าย", "From left"), left: t("จากขวา", "From right"), up: t("จากล่าง", "From below") };
  const catInfo = MOTION_CATS.find((x) => x.key === cat);
  return (
    <ERPModal open={open} onClose={onClose} title={t("คลังท่าเคลื่อนไหว", "Motion library")} size="xl"
      description={t("เลือกหมวด → กดท่าเพื่อดูตัวอย่าง → ปรับแล้วกด “ใช้กับฉากนี้” · ท่าที่บันทึกไว้ใช้ได้ทุกงาน", "Pick a category → tap a motion to preview → adjust, then “Use in this scene” · saved motions work in every video")}
      footer={<button className={btnLine} onClick={onClose}>{t("ปิด", "Close")}</button>}>
      <div className="mb-3"><ScrollTabs items={tabs} activeKey={cat} onChange={(k) => { setCat(k as MotionCat); setQ(""); setSel(fromBase(firstOf(k as MotionCat))); }} /></div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาทุกหมวด เช่น เด้ง ราคา", "Search all, e.g. bounce, price")} className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--ui-raised)] px-3 text-[13px]" />
            <button className="text-[12px] text-[var(--ui-text-3)] underline" onClick={async () => { try { setTrash(await listPromoMotions(true)); } catch (e) { toast.error((e as Error).message); } }}>{t("ถังขยะ", "Trash")}</button>
          </div>
          {!needle && catInfo && <div className="text-[12px] text-[var(--ui-text-3)]">{t(catInfo.desc, catInfo.desc_en)}</div>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {cards.map((c) => {
              const u = inScene(c.k);
              return (
                <button key={c.k} onClick={c.pick} onPointerEnter={() => setHover({ base: c.base, params: c.params })} onPointerLeave={() => setHover(null)} className={`relative flex flex-col gap-0.5 rounded-xl border bg-[var(--ui-panel)] p-2.5 text-left ${c.k === selKey ? "border-2 border-[var(--ui-ai-fill)]" : "border-[var(--ui-raised)] hover:border-[var(--ui-border-strong)]"}`}>
                  <span className="pr-10 text-[13px] font-semibold">{t(c.th, c.en || c.th)}</span>
                  {c.en && <span className="text-[11.5px] text-[var(--ui-text-3)]">{t(c.en, c.th)}</span>}
                  {c.desc && <span className="line-clamp-2 text-[11.5px] leading-snug text-[var(--ui-text-2)]">{c.desc}</span>}
                  <span className="mt-1 flex flex-wrap gap-1">
                    {c.mine && <span className="rounded-md bg-[var(--ui-ok-bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--ui-ok-text)]">{t("ท่าของฉัน", "Mine")}</span>}
                    {c.fits.slice(0, 3).map((f) => <span key={f} className="rounded-md bg-[var(--ui-page)] px-1.5 py-0.5 text-[10.5px] text-[var(--ui-text-2)]">{fitName(f)}</span>)}
                  </span>
                  {u && <span className="absolute right-2 top-2 rounded-md bg-[var(--ui-accent-soft)] px-1.5 py-0.5 text-[10.5px] text-[var(--ui-accent-text)]">{t("ใช้อยู่", "In use")}</span>}
                  {!u && c.isNew && <span className="absolute right-2 top-2 rounded-md bg-[var(--ui-info-bg)] px-1.5 py-0.5 text-[10.5px] text-[var(--ui-info-text)]">{t("ใหม่", "New")}</span>}
                  {hoverScenes && hover?.base === c.base && hover.params === c.params && (
                    <span className="pointer-events-none absolute bottom-2 right-2 overflow-hidden rounded-md bg-[#1F1D24] shadow-md"><PromoStage scenes={hoverScenes} aspect="1:1" width={64} quality={0.35} /></span>
                  )}
                </button>
              );
            })}
          </div>
          {!cards.length && <div className="text-[12.5px] text-[var(--ui-muted)]">{t("ไม่พบท่าที่ค้น", "No motion found")}</div>}
          {trash && (
            <div className="space-y-1 rounded-lg bg-[var(--ui-page)] p-2 text-[12.5px]">
              <div className="text-[var(--ui-text-3)]">{t("ถังขยะ", "Trash")}{!trash.length ? ` — ${t("ว่าง", "empty")}` : ""}</div>
              {trash.map((m) => (
                <div key={m.id} className="flex items-center gap-2">
                  <span className="flex-1 truncate">{t(m.name, m.name_en || m.name)}</span>
                  {canEdit && <button className="text-[var(--ui-info-text)]" onClick={async () => { await restorePromoMotion(m.id); await reload(); setTrash(await listPromoMotions(true)); }}>{t("กู้คืน", "Restore")}</button>}
                </div>
              ))}
            </div>
          )}
        </div>
        <aside className="flex w-full shrink-0 flex-col gap-3 rounded-xl border border-[var(--ui-raised)] bg-[var(--ui-panel)] p-4 md:sticky md:top-0 md:w-[300px]">
          <div className="flex justify-center overflow-hidden rounded-lg bg-[#1F1D24] py-2">
            <PromoStage scenes={scenes} aspect={aspect === "16:9" ? "1:1" : aspect} width={150} quality={0.4} />
          </div>
          <div className="flex flex-col">
            <span className="text-[16px] font-semibold">{sel.id ? sel.name : def ? t(def.name, def.name_en) : sel.base}</span>
            <span className="text-[12px] text-[var(--ui-text-3)]">{def ? t(def.desc, def.desc_en) : ""}</span>
            {sel.id && <span className="text-[11.5px] text-[var(--ui-text-3)]">{t(`ท่าของฉัน · ปรับจาก ${def?.name ?? sel.base}`, `Mine · from ${def?.name_en ?? sel.base}`)}</span>}
          </div>
          {onApply && canEdit && def && (
            <div className="flex flex-col gap-1.5">
              {!used && <button className={btnMain} disabled={busy} onClick={() => void apply()}><Icon name="check" /> {def.slot === "deco" ? t("เพิ่มในฉากนี้", "Add to this scene") : t("ใช้กับฉากนี้", "Use in this scene")}</button>}
              {onApplyAll && <button className={btnLine} disabled={busy} onClick={() => void apply(true)}>{t("ใช้กับทุกฉาก", "Use in every scene")}</button>}
              {used && <div className="rounded-lg bg-[var(--ui-accent-soft)] px-2.5 py-2 text-[12px] text-[var(--ui-accent-text)]">{t("ฉากนี้ใช้ท่านี้อยู่", "This scene uses this motion")}</div>}
              {used && !(def.slot === "motion" && selKey === "pop") && <button className={btnLine} onClick={() => onApply(def, def.slot === "deco" ? selKey : null)}>{def.slot === "motion" ? t("กลับเป็นป๊อปเด้ง", "Back to Pop") : t("เอาออกจากฉากนี้", "Remove from this scene")}</button>}
              {def.slot === "motion" && <div className="text-[11.5px] text-[var(--ui-muted)]">{t("ท่าเข้าใช้กับ ป๊อป · แกะกล่อง · ราคาเด้ง · สินค้าลอย · ฉากแคมเปญ · หมวดอื่นใช้ได้ทุกเทมเพลต", "Entrance works with Pop, Unbox, Price drop, Hero and campaign scenes · other categories work with every template")}</div>}
              {def.slot === "transition" && <div className="text-[11.5px] text-[var(--ui-muted)]">{t("เป็นรอยต่อ “เข้าฉากนี้” — ฉากแรกไม่มีผล", "Plays when entering this scene — no effect on the first scene")}</div>}
            </div>
          )}
          {slider("overshoot", def?.slot === "motion" ? t("แรง (ความเด้ง)", "Strength (bounce)") : t("ความแรง", "Strength"), 0, 2.5)}
          {slider("speed", t("เร็ว", "Speed"), 0.4, 2.5)}
          {def?.dir && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--ui-text-3)]">{t("ทิศทาง", "Direction")}
              <select value={sel.params.dir} disabled={!canEdit} onChange={(e) => setSel({ ...sel, params: { ...sel.params, dir: e.target.value as Params["dir"] } })} className="h-9 rounded-lg border border-[var(--ui-raised)] bg-[var(--ui-panel)] px-2 text-[13px] text-[var(--ui-text)]">
                <option value="down">{dirLabels.down}</option><option value="right">{dirLabels.right}</option>
                <option value="left">{dirLabels.left}</option><option value="up">{dirLabels.up}</option>
              </select>
            </label>
          )}
          {canEdit && <>
            <div className="grid grid-cols-2 gap-2">
              <input value={sel.name} onChange={(e) => setSel({ ...sel, name: e.target.value })} placeholder={t("ชื่อท่า (ไทย)", "Name (Thai)")} className="h-9 min-w-0 rounded-lg border border-[var(--ui-raised)] px-2 text-[12.5px]" />
              <input value={sel.name_en} onChange={(e) => setSel({ ...sel, name_en: e.target.value })} placeholder={t("ชื่ออังกฤษ", "Name (English)")} className="h-9 min-w-0 rounded-lg border border-[var(--ui-raised)] px-2 text-[12.5px]" />
            </div>
            <button className={btnLine} disabled={busy} onClick={saveNew}>{t("บันทึกเป็นท่าของฉัน", "Save as my motion")}</button>
            {sel.id && <button className={btnLine} disabled={busy} onClick={saveEdit}>{t("บันทึกการแก้ (ชื่อ ไทย/อังกฤษ + ค่า)", "Save changes (names + values)")}</button>}
            {sel.id && <button className={btnLine + " border-[var(--ui-danger-border)] text-[var(--ui-danger-text)]"} onClick={() => void remove()}><Icon name="trash" /> {t("ลบ (ไปถังขยะก่อน)", "Delete (to trash first)")}</button>}
            {sel.id && <div className="rounded-lg bg-[var(--ui-warn-bg)] px-2.5 py-2 text-[12px] leading-relaxed text-[var(--ui-warn-text)]">{def?.slot === "motion"
              ? t("ถ้าลบ ฉากที่ใช้ท่านี้จะกลับไปใช้ท่า “ป๊อปเด้ง” แทน — กู้คืนจากถังขยะแล้วฉากกลับมาใช้ท่านี้เหมือนเดิม", "If deleted, scenes using it fall back to “Pop” — restore it from the trash and they use it again")
              : t("ถ้าลบ ฉากที่ใช้ท่านี้จะเหมือนไม่ได้ใส่ท่า — กู้คืนจากถังขยะแล้วฉากกลับมาใช้ท่านี้เหมือนเดิม", "If deleted, scenes using it act as if no motion is set — restore it from the trash and they use it again")}</div>}
          </>}
        </aside>
      </div>
    </ERPModal>
  );
}
