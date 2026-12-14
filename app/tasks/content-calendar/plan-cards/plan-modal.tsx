"use client";
// ============================================================
// 🧭 ป๊อปเพิ่ม/แก้แผน (ปฏิทินคอนเทนต์) — เจ้าของเลือก 2026-12-14 ข้อ 7
//   ช่อง: ชื่อ · แบรนด์ · ประเภท · วัน (ว่าง = แผนยังไม่ลงวัน) · ช่องทาง · สินค้า · บรีฟ
//   โชว์เป้าเดือนนี้ของประเภทที่เลือก (นับแผน + ของจริง) · ปุ่ม "บันทึกแล้วเปลี่ยนเป็นของจริงเลย"
//   แก้ = ทุกช่องแก้ได้ + ลบ (เก็บไว้ก่อน ย้อนกลับได้) · ออกโดยไม่บันทึก = ถามก่อน (ERPModal hasUnsavedChanges)
// บันทึกผ่าน createContent / updateContent กลาง (audit ฝั่งเซิร์ฟเวอร์) · แผน = plan_state 'plan' (lib/content-plan-cards)
// ============================================================
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { BrandSelect } from "@/components/brand-select";
import { DateInput } from "@/components/date-input";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { POST_TYPES, splitPostTypes, joinPostTypes } from "@/lib/creative-tasks";
import { tr } from "@/lib/lang";
import { todayBangkok } from "@/lib/date";
import { createContent, updateContent, getRecommendedTimes, suggestPostSlot, type BrandOption, type ContentItem } from "../../data";
import type { PlatformOpt } from "../../use-options";
import type { TargetRow } from "./use-plan-targets";

type Form = { title: string; brand_id: string; post_types: string[]; date: string; time: string; platforms: string[]; parent: ParentSkuPickerValue | null; brief: string };

const fromItem = (c: ContentItem): Form => ({
  title: c.title ?? "", brand_id: c.brand_id ?? "", post_types: splitPostTypes(c.post_type),
  date: c.scheduled_at ? c.scheduled_at.slice(0, 10) : "", time: c.scheduled_at ? c.scheduled_at.slice(11, 16) : "10:00",
  platforms: c.platforms ?? [], parent: c.parent_sku_id ? { id: c.parent_sku_id, code: c.parent_sku_code ?? "", name: c.parent_sku_name ?? "" } : null,
  brief: (c.brief ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
});

export function PlanModal({ open, onClose, item, defaultDate, defaultBrandId, brands, platforms, targets, onSaved, onDelete }: {
  open: boolean; onClose: () => void;
  /** แก้แผนเดิม · ไม่ส่ง = เพิ่มใหม่ */
  item?: ContentItem | null;
  defaultDate?: string | null; defaultBrandId?: string | null;
  brands: BrandOption[]; platforms: PlatformOpt[];
  /** เป้าเดือนของวันที่เลือก (ทุกแบรนด์ — ป๊อปกรองเอง) */
  targets: (brandId: string, ym: string) => TargetRow[];
  onSaved: (r: { id: string; real: boolean; created: boolean }) => void;
  onDelete?: (id: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const blank = useMemo<Form>(() => ({ title: "", brand_id: defaultBrandId ?? "", post_types: [], date: defaultDate ?? "", time: "10:00", platforms: [], parent: null, brief: "" }), [defaultBrandId, defaultDate]);
  const [f, setF] = useState<Form>(blank);
  const [orig, setOrig] = useState<Form>(blank);
  const [saving, setSaving] = useState<"plan" | "real" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!open) return; const v = item ? fromItem(item) : blank; setF(v); setOrig(v); setErr(null); }, [open, item, blank]);
  const dirty = JSON.stringify(f) !== JSON.stringify(orig);
  const upd = (p: Partial<Form>) => { setF((x) => ({ ...x, ...p })); setErr(null); };
  // ⏰ เวลาเริ่มต้น = เวลาแนะนำแรกที่ยังว่างของวันนั้น (ของกลาง lib/content-post-slot · นับทุกแบรนด์) — ผู้ใช้แก้เวลาเองแล้วไม่ทับ
  const [timeTouched, setTimeTouched] = useState(false);
  useEffect(() => { if (open) setTimeTouched(!!item?.scheduled_at); }, [open, item]);
  useEffect(() => {
    if (!open || timeTouched || !f.date) return;
    let off = false;
    void getRecommendedTimes().catch(() => ({})).then((rec) => suggestPostSlot(f.date, rec, { excludeId: item?.id ?? null, kind: "post", fallback: "10:00" }))
      .then((s) => {
        if (off || !s.time) return;
        setF((x) => (x.date === f.date ? { ...x, time: s.time! } : x));
        // เวลาที่ระบบเติมเอง ไม่นับเป็น "ยังไม่ได้บันทึก" (ไม่งั้นเปิดแล้วปิดเฉย ๆ ก็ถูกถาม)
        setOrig((o) => (o.date === f.date ? { ...o, time: s.time! } : o));
      }).catch(() => {});
    return () => { off = true; };
  }, [open, timeTouched, f.date, item?.id]);

  const ym = (f.date || todayBangkok()).slice(0, 7);
  // เป้าเดือนนี้ของประเภทที่เลือก (เป้าที่ไม่ระบุประเภท = นับทุกประเภท) — ยังไม่เลือกประเภท = โชว์ทุกเป้าของแบรนด์
  const hints = useMemo(() => {
    if (!f.brand_id) return [];
    return targets(f.brand_id, ym).filter((r) => !f.post_types.length || !r.target.post_type || f.post_types.includes(r.target.post_type)).slice(0, 4);
  }, [targets, f.brand_id, f.post_types, ym]);

  const save = async (asReal: boolean) => {
    if (!f.title.trim()) { setErr(t("ใส่ชื่อแผนก่อน", "Enter a title first")); return; }
    setSaving(asReal ? "real" : "plan");
    const full: Record<string, unknown> = {
      title: f.title.trim(), brand_id: f.brand_id || null, post_type: joinPostTypes(f.post_types), platforms: f.platforms,
      scheduled_at: f.date ? `${f.date}T${f.time || "10:00"}` : null,
      parent_sku_id: f.parent?.id ?? null, product_name: f.parent?.name ?? null, brief: f.brief.trim() || null,
    };
    // แก้แผนเดิม = ส่งเฉพาะช่องที่เปลี่ยน (บรีฟเดิมเป็นข้อความจัดรูปแบบ / สินค้าหลายตัว — ไม่แตะถ้าไม่ได้แก้)
    const body: Record<string, unknown> = { plan_state: asReal ? null : "plan" };
    if (!item) Object.assign(body, full);
    else {
      if (f.title !== orig.title) body.title = full.title;
      if (f.brand_id !== orig.brand_id) body.brand_id = full.brand_id;
      if (f.post_types.join() !== orig.post_types.join()) body.post_type = full.post_type;
      if (f.platforms.join() !== orig.platforms.join()) body.platforms = full.platforms;
      if (f.date !== orig.date || f.time !== orig.time) body.scheduled_at = full.scheduled_at;
      if ((f.parent?.id ?? null) !== (orig.parent?.id ?? null)) { body.parent_sku_id = full.parent_sku_id; body.product_name = full.product_name; }
      if (f.brief !== orig.brief) body.brief = full.brief;
    }
    try {
      if (item) { await updateContent(item.id, body); onSaved({ id: item.id, real: asReal, created: false }); }
      else { const r = await createContent(body); onSaved({ id: r.id, real: asReal, created: true }); }
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(null); }
  };

  const chip = (on: boolean) => `h-8 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1.5 ${on ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;
  return (
    <ERPModal open={open} onClose={onClose} hasUnsavedChanges={dirty} size="md"
      title={item ? t("แก้แผน", "Edit plan") : t("เพิ่มแผน", "Add plan")}
      footer={(
        <div className="flex flex-wrap items-center gap-2 w-full">
          {item && onDelete && (
            <button type="button" onClick={() => onDelete(item.id)} className="h-9 px-3 rounded-lg border border-rose-200 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" className="mr-1" />{t("ลบแผน", "Delete plan")}</button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={() => void save(true)} disabled={!!saving}
            className="h-9 px-3 rounded-lg border border-emerald-300 bg-emerald-50 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60">
            {saving === "real" ? t("กำลังบันทึก…", "Saving…") : t("บันทึกแล้วเปลี่ยนเป็นของจริงเลย", "Save and make real")}
          </button>
          <SaveButton onSave={() => save(false)} saving={saving === "plan"} label={t("บันทึกแผน", "Save plan")} />
        </div>
      )}>
      <div className="space-y-3">
        <label className="block">
          <span className="text-xs font-medium text-slate-600">{t("ชื่อแผน", "Title")} *</span>
          <input value={f.title} onChange={(e) => upd({ title: e.target.value })} autoFocus placeholder={t("เช่น Reels ฮาวทูมัดผ้า", "e.g. How-to Reels")}
            className={`mt-1 w-full h-10 rounded-lg border px-3 text-sm ${err ? "border-rose-400" : "border-slate-200"}`} />
          {err && <span className="text-xs text-rose-600">{err}</span>}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">{t("แบรนด์", "Brand")}</span>
            <BrandSelect brands={brands} value={f.brand_id} onChange={(v) => upd({ brand_id: v })} emptyLabel={t("— ไม่ระบุ —", "— None —")} className="mt-1 w-full" />
          </label>
          <div className="block">
            <span className="text-xs font-medium text-slate-600">{t("วันที่ (ว่าง = ยังไม่ลงวัน)", "Date (empty = not scheduled yet)")}</span>
            <div className="mt-1 flex gap-2">
              <DateInput value={f.date} onChange={(v) => upd({ date: v })} className="flex-1" />
              {f.date && <input type="time" value={f.time} onChange={(e) => { setTimeTouched(true); upd({ time: e.target.value }); }} className="h-10 w-[96px] rounded-lg border border-slate-200 px-2 text-sm" />}
            </div>
          </div>
        </div>
        <div>
          <span className="text-xs font-medium text-slate-600">{t("ประเภท", "Type")}</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {POST_TYPES.map((p) => { const on = f.post_types.includes(p.value); return (
              <button key={p.value} type="button" onClick={() => upd({ post_types: on ? f.post_types.filter((x) => x !== p.value) : [...f.post_types, p.value] })} className={chip(on)}>{tr(p.label, p.label_en)}</button>
            ); })}
          </div>
          {hints.length > 0 && (
            <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 space-y-0.5">
              {hints.map((h) => { const left = Math.max(0, h.goal - h.count); return (
                <div key={h.target.id} className="flex items-center gap-2 text-xs">
                  <Icon value="i:target" className="text-slate-400" />
                  <span className="text-slate-600 truncate">{t("เป้าเดือนนี้", "This month")} · {h.label}</span>
                  <span className={`ml-auto shrink-0 tabular-nums font-medium ${left ? "text-amber-700" : "text-emerald-700"}`}>
                    {h.count}/{h.goal} {left ? t(`· ขาด ${left}`, `· ${left} to go`) : "✓"}
                  </span>
                </div>
              ); })}
            </div>
          )}
        </div>
        <div>
          <span className="text-xs font-medium text-slate-600">{t("ช่องทาง", "Platforms")}</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {platforms.map((p) => { const on = f.platforms.includes(p.value); return (
              <button key={p.value} type="button" onClick={() => upd({ platforms: on ? f.platforms.filter((x) => x !== p.value) : [...f.platforms, p.value] })} className={chip(on)}>
                <PlatformIcon code={p.value} iconKey={p.icon_key ?? null} size={14} />{p.label}
              </button>
            ); })}
          </div>
        </div>
        <label className="block">
          <span className="text-xs font-medium text-slate-600">{t("สินค้า (ถ้ามี)", "Product (optional)")}</span>
          <div className="mt-1"><ParentSkuPicker value={f.parent} onChange={(v) => upd({ parent: v })} disableCreate placeholder={t("เลือกรุ่นสินค้า…", "Pick a model…")} /></div>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-600">{t("บรีฟ / ไอเดีย", "Brief / idea")}</span>
          <textarea value={f.brief} onChange={(e) => upd({ brief: e.target.value })} rows={3} placeholder={t("ถ่ายอะไร เล่าอะไร ใช้มุมไหน", "What to shoot, what to say")}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </label>
      </div>
    </ERPModal>
  );
}
