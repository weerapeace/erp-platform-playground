"use client";
/**
 * คลังท่าเคลื่อนไหว (ระยะ 6 · ตามบอร์ด "คลังท่าเคลื่อนไหว")
 *   ซ้าย: ค้นหา + การ์ดท่า (ท่าพื้นฐาน 8 ท่า + ท่าของฉัน) · ขวา: ตัวอย่างสดกับสินค้าจริงของงาน + ปรับ แรง/เร็ว/ทิศทาง
 *   บันทึกเป็นท่าใหม่ · แก้ชื่อ (ไทย/อังกฤษ) + ค่า · ลบ = ไปถังขยะก่อน (ย้อนกลับ/กู้คืนได้)
 *   ฉากที่ใช้ท่าที่ถูกลบ → กลับไปใช้ท่าป๊อปเด้ง (ไม่พัง) · กู้ท่าคืน = ฉากกลับมาใช้ท่าเดิม
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { createPromoMotion, deletePromoMotion, listPromoMotions, restorePromoMotion, updatePromoMotion } from "@/lib/promo-video/client";
import { BASE_MOTIONS, resolveMotion } from "@/lib/promo-video/motions";
import type { PromoScene, SceneItem } from "@/lib/promo-video/render";
import type { PromoAspect, PromoMotion, PromoMotionParams } from "@/lib/promo-video/types";
import { PromoStage } from "./stage";

const btnLine = "h-9 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-10 rounded-lg bg-[var(--ui-accent)] px-3 text-[14px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
type Sel = { id: string | null; base: string; name: string; name_en: string; params: Required<PromoMotionParams> };
const fromBase = (base: string): Sel => ({ id: null, base, name: "", name_en: "", params: { speed: 1, overshoot: 1, dir: "up" } });

export function MotionLibraryModal({ open, onClose, items, font, aspect, canEdit, onChanged }: {
  open: boolean; onClose: () => void; items: SceneItem[]; font: string; aspect: PromoAspect; canEdit: boolean; onChanged: (list: PromoMotion[]) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<PromoMotion[]>([]);
  const [trash, setTrash] = useState<PromoMotion[] | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(fromBase("pop"));
  const [busy, setBusy] = useState(false);
  const reload = async () => { const l = await listPromoMotions(); setList(l); onChanged(l); return l; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { void reload().catch(() => {}); setSel(fromBase("pop")); setTrash(null); setQ(""); } }, [open]);

  const scene: PromoScene[] = useMemo(() => [{
    engine: "pop", items: items.slice(0, 3), texts: {}, options: {}, font, duration: 2.4,
    motion: resolveMotion("c:x", { x: { base: sel.base, params: sel.params } }),
  }], [items, font, sel.base, sel.params]);

  const cards = [
    ...BASE_MOTIONS.map((b) => ({ k: `b:${b.key}`, th: b.name, en: b.name_en, tag: t("พื้นฐาน", "Base"), mine: false, pick: () => setSel(fromBase(b.key)) })),
    ...list.map((m) => ({ k: `c:${m.id}`, th: m.name, en: m.name_en || "", tag: t("ท่าของฉัน", "Mine"), mine: true,
      pick: () => setSel({ id: m.id, base: m.base, name: m.name, name_en: m.name_en ?? "", params: { speed: m.params.speed ?? 1, overshoot: m.params.overshoot ?? 1, dir: m.params.dir ?? "up" } }) })),
  ].filter((c) => !q.trim() || `${c.th} ${c.en}`.toLowerCase().includes(q.trim().toLowerCase()));
  const selKey = sel.id ? `c:${sel.id}` : `b:${sel.base}`;
  const baseDef = BASE_MOTIONS.find((b) => b.key === sel.base);

  const saveNew = async () => {
    const name = sel.name.trim() || `${baseDef ? t(baseDef.name, baseDef.name_en) : sel.base} ${t("(ปรับ)", "(custom)")}`;
    setBusy(true);
    try {
      const m = await createPromoMotion({ name, name_en: sel.name_en || null, base: sel.base, params: sel.params });
      await reload(); setSel({ ...sel, id: m.id, name });
      toast.success(t("บันทึกเป็นท่าใหม่แล้ว", "Saved as a new motion"));
    } catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: (e as Error).message }); }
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
  const slider = (k: "speed" | "overshoot", label: string, min: number, max: number) => (
    <label className="flex flex-col gap-1 text-[12px] text-[var(--ui-text-3)]">
      <span className="flex justify-between">{label}<span className="tabular-nums">{sel.params[k].toFixed(2)}</span></span>
      <input type="range" min={min} max={max} step={0.05} value={sel.params[k]} disabled={!canEdit} onChange={(e) => setSel({ ...sel, params: { ...sel.params, [k]: Number(e.target.value) } })} />
    </label>
  );
  return (
    <ERPModal open={open} onClose={onClose} title={t("คลังท่าเคลื่อนไหว", "Motion library")} size="xl"
      description={t("ท่าที่ปรับแล้วบันทึกไว้ ใช้ได้กับทุกงาน · เลือกท่าเพื่อดูตัวอย่างและปรับ", "Saved motions work in every video · pick one to preview and adjust")}
      footer={<button className={btnLine} onClick={onClose}>{t("ปิด", "Close")}</button>}>
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาท่า เช่น เด้ง", "Search, e.g. bounce")} className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--ui-raised)] px-3 text-[13px]" />
            <button className="text-[12px] text-[var(--ui-text-3)] underline" onClick={async () => { try { setTrash(await listPromoMotions(true)); } catch (e) { toast.error((e as Error).message); } }}>{t("ถังขยะ", "Trash")}</button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {cards.map((c) => (
              <button key={c.k} onClick={c.pick} className={`flex flex-col gap-0.5 rounded-xl border bg-[var(--ui-panel)] p-2.5 text-left ${c.k === selKey ? "border-2 border-[var(--ui-ai-fill)]" : "border-[var(--ui-raised)] hover:border-[var(--ui-border-strong)]"}`}>
                <span className="text-[13px] font-semibold">{t(c.th, c.en || c.th)}</span>
                {c.en && <span className="text-[11.5px] text-[var(--ui-text-3)]">{c.en}</span>}
                <span className={`mt-1 w-fit rounded-md px-2 py-0.5 text-[11px] ${c.mine ? "bg-[var(--ui-ok-bg)] text-[var(--ui-ok-text)]" : "bg-[var(--ui-page)] text-[var(--ui-text-2)]"}`}>{c.tag}</span>
              </button>
            ))}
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
        <aside className="flex w-full shrink-0 flex-col gap-3 rounded-xl border border-[var(--ui-raised)] bg-[var(--ui-panel)] p-4 md:w-[300px]">
          <div className="flex justify-center overflow-hidden rounded-lg bg-[#1F1D24] py-2">
            <PromoStage scenes={scene} aspect={aspect === "16:9" ? "1:1" : aspect} width={150} quality={0.4} />
          </div>
          <div className="flex flex-col">
            <span className="text-[16px] font-semibold">{sel.id ? sel.name : baseDef ? t(baseDef.name, baseDef.name_en) : sel.base}</span>
            <span className="text-[12px] text-[var(--ui-text-3)]">{sel.id ? t(`ท่าของฉัน · ปรับจาก ${baseDef ? baseDef.name : sel.base}`, `Mine · from ${baseDef ? baseDef.name_en : sel.base}`) : t("ท่าพื้นฐาน", "Base motion")}</span>
          </div>
          {slider("overshoot", t("แรง (ความเด้ง)", "Strength (bounce)"), 0, 2.5)}
          {slider("speed", t("เร็ว", "Speed"), 0.4, 2.5)}
          {baseDef?.dir && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--ui-text-3)]">{t("ทิศทาง", "Direction")}
              <select value={sel.params.dir} disabled={!canEdit} onChange={(e) => setSel({ ...sel, params: { ...sel.params, dir: e.target.value as Sel["params"]["dir"] } })} className="h-9 rounded-lg border border-[var(--ui-raised)] bg-[var(--ui-panel)] px-2 text-[13px] text-[var(--ui-text)]">
                <option value="down">{t("จากบน", "From above")}</option><option value="right">{t("จากซ้าย", "From left")}</option>
                <option value="left">{t("จากขวา", "From right")}</option><option value="up">{t("จากล่าง", "From below")}</option>
              </select>
            </label>
          )}
          {canEdit && <>
            <div className="grid grid-cols-2 gap-2">
              <input value={sel.name} onChange={(e) => setSel({ ...sel, name: e.target.value })} placeholder={t("ชื่อท่า (ไทย)", "Name (Thai)")} className="h-9 rounded-lg border border-[var(--ui-raised)] px-2 text-[12.5px]" />
              <input value={sel.name_en} onChange={(e) => setSel({ ...sel, name_en: e.target.value })} placeholder={t("ชื่ออังกฤษ", "Name (English)")} className="h-9 rounded-lg border border-[var(--ui-raised)] px-2 text-[12.5px]" />
            </div>
            <button className={btnMain} disabled={busy} onClick={saveNew}>{t("บันทึกเป็นท่าใหม่", "Save as new motion")}</button>
            {sel.id && <button className={btnLine} disabled={busy} onClick={saveEdit}>{t("บันทึกการแก้ (ชื่อ ไทย/อังกฤษ + ค่า)", "Save changes (names + values)")}</button>}
            {sel.id && <button className={btnLine + " border-[var(--ui-danger-border)] text-[var(--ui-danger-text)]"} onClick={() => void remove()}><Icon name="trash" /> {t("ลบ (ไปถังขยะก่อน)", "Delete (to trash first)")}</button>}
            {sel.id && <div className="rounded-lg bg-[var(--ui-warn-bg)] px-2.5 py-2 text-[12px] leading-relaxed text-[var(--ui-warn-text)]">{t("ถ้าลบ ฉากที่ใช้ท่านี้จะกลับไปใช้ท่า “ป๊อปเด้ง” แทน — กู้คืนจากถังขยะแล้วฉากกลับมาใช้ท่านี้เหมือนเดิม", "If deleted, scenes using it fall back to “Pop” — restore it from the trash and they use it again")}</div>}
          </>}
        </aside>
      </div>
    </ERPModal>
  );
}
