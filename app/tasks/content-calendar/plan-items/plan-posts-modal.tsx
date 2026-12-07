"use client";

// ============================================================
// 📌 สร้างโพสต์ร่างจากแผน — เลือก "สัปดาห์ละกี่โพสต์ / วันไหน / กี่โมง / ลงที่ไหน" → ดูวันที่ทั้งหมดก่อน → สร้างเป็นร่างในปฏิทินคอนเทนต์
// ข้ามวันที่ผ่านมาแล้ว + วัน/แพลตฟอร์มที่แผนนี้มีโพสต์อยู่แล้ว (กดซ้ำไม่สร้างซ้ำ) · สร้างแล้วกด "ย้อนกลับ" ในแจ้งผลได้ (ย้ายชุดนั้นไปถัง)
// ของกลาง: ERPModal · ERPTime24 · useToast (undo) · ตัวสร้างโพสต์กลาง (ผ่าน API /api/content-plan-items/:id/posts)
// ============================================================
import { useEffect, useMemo, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ERPTime24 } from "@/components/form";
import { useToast } from "@/components/toast";
import { invalidateSWR } from "@/lib/swr-lite";
import { defaultWeekdays, MAX_PLAN_POSTS } from "@/lib/content-plan-items";
import { useCreativeOptions } from "../../use-options";
import { createPlanPosts, previewPlanPosts, refreshPlans, undoPlanPosts, type PlanItem, type PostSlotPreview } from "./api";

const DOW_TH = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
const DOW_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const thDay = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }); };

export function PlanPostsModal({ plan, onClose, onCreated }: { plan: PlanItem | null; onClose: () => void; onCreated?: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const { platforms: allPlatforms } = useCreativeOptions();
  const [perWeek, setPerWeek] = useState(2);
  const [days, setDays] = useState<number[]>(defaultWeekdays(2));
  const [time, setTime] = useState("19:00");
  const [share, setShare] = useState(true);
  const [plats, setPlats] = useState<string[]>([]);
  const [brief, setBrief] = useState("");
  const [preview, setPreview] = useState<{ slots: PostSlotPreview[]; skipped: number; capped: boolean } | null>(null);
  const [pvErr, setPvErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!plan) return;
    setPerWeek(2); setDays(defaultWeekdays(2)); setTime("19:00"); setShare(true); setPlats(plan.platforms); setBrief(""); setPreview(null); setPvErr(null);
  }, [plan?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const spec = useMemo(() => ({ per_week: perWeek, weekdays: days.length === perWeek ? days : undefined, time, share, platforms: plats, brief: brief.trim() || undefined }), [perWeek, days, time, share, plats, brief]);
  // ดูวันที่ก่อนสร้าง (หน่วงนิดให้กดปุ่มติดกันได้)
  useEffect(() => {
    if (!plan) return;
    if (!plats.length) { setPreview(null); setPvErr(t("เลือกแพลตฟอร์มอย่างน้อย 1 ที่", "Pick at least one platform")); return; }
    let alive = true;
    setLoading(true);
    const h = setTimeout(() => {
      previewPlanPosts(plan.id, spec).then((r) => { if (alive) { setPreview(r); setPvErr(null); } })
        .catch((e) => { if (alive) { setPreview(null); setPvErr((e as Error).message); } })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(h); };
  }, [plan, spec, plats.length, t]);

  const setPer = (n: number) => { setPerWeek(n); setDays(defaultWeekdays(n)); };
  const toggleDay = (d: number) => setDays((cur) => {
    if (cur.includes(d)) return cur.filter((x) => x !== d);
    const next = [...cur, d].sort();
    return next.length > perWeek ? next.slice(next.length - perWeek) : next;
  });
  const togglePlat = (k: string) => setPlats((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  const create = async () => {
    if (!plan || !preview?.slots.length) return;
    setSaving(true);
    try {
      const r = await createPlanPosts(plan.id, spec);
      const ids = r.created.map((c) => c.id);
      invalidateSWR("creative:content"); refreshPlans();
      if (r.failed.length) toast.warning(t(`สร้างไม่สำเร็จ ${r.failed.length} โพสต์ — ${r.failed[0].error}`, `${r.failed.length} post(s) failed — ${r.failed[0].error}`));
      if (ids.length) {
        toast.undo(t(`สร้างโพสต์ร่าง ${ids.length} โพสต์ในปฏิทินแล้ว`, `Created ${ids.length} draft post(s)`), async () => {
          try { await undoPlanPosts(plan.id, ids); invalidateSWR("creative:content"); refreshPlans(); toast.success(t("ย้อนแล้ว — ย้ายโพสต์ชุดนั้นไปถัง", "Undone — moved to the trash")); }
          catch (e) { toast.error((e as Error).message); }
        }, { ms: 10000 });
      } else if (!r.failed.length) toast.info(t("ไม่มีวันที่ต้องสร้างเพิ่ม (มีโพสต์ครบแล้ว)", "Nothing new to create"));
      onCreated?.(); onClose();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const chip = (on: boolean) => `h-8 min-w-[2.25rem] px-2.5 rounded-lg border text-sm font-medium transition ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const noDates = !!plan && (!plan.start_date || !plan.end_date);

  return (
    <ERPModal open={!!plan} onClose={onClose} size="lg" title={t("สร้างโพสต์ร่างจากแผน", "Create draft posts from plan")}
      description={plan ? `${plan.name}${plan.start_date ? ` · ${plan.start_date} – ${plan.end_date ?? "?"}` : ""}` : undefined}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <span className="text-xs text-slate-500">{t("ยังไม่โพสต์ขึ้นแพลตฟอร์ม — แค่ร่างในปฏิทิน", "Nothing is published — drafts only")}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={create} disabled={saving || loading || !preview?.slots.length}
              className="h-10 px-4 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
              {saving ? t("กำลังสร้าง…", "Creating…") : t(`สร้าง ${preview?.slots.length ?? 0} โพสต์`, `Create ${preview?.slots.length ?? 0} post(s)`)}
            </button>
          </div>
        </div>
      }>
      {noDates ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><Icon value="i:alert-triangle" className="mr-1" />{t("แผนนี้ยังไม่มีช่วงวันที่ — ใส่วันเริ่ม/วันจบในแผนก่อน แล้วค่อยสร้างโพสต์", "Set the plan's start/end dates first")}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500">{t("สัปดาห์ละกี่โพสต์", "Posts per week")}</div>
              <div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4, 5, 6, 7].map((n) => <button key={n} type="button" onClick={() => setPer(n)} className={chip(perWeek === n)}>{n}</button>)}</div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500">{t(`ลงวันไหน (เลือก ${perWeek} วัน)`, `Which days (pick ${perWeek})`)}</div>
              <div className="flex flex-wrap gap-1.5">{(lang === "en" ? DOW_EN : DOW_TH).map((d, i) => <button key={i} type="button" onClick={() => toggleDay(i)} className={chip(days.includes(i))}>{d}</button>)}</div>
              {days.length !== perWeek && <p className="mt-1 text-[11px] text-slate-400">{t("เลือกไม่ครบ = ระบบเกลี่ยวันให้เอง", "Not all picked = spread automatically")}</p>}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500">{t("เวลาโพสต์", "Time")}</div>
              <ERPTime24 value={time} onChange={(v) => setTime(v || "19:00")} className="w-28" />
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500">{t("ลงที่ไหน", "Platforms")}</div>
              <div className="flex flex-wrap gap-1.5">
                {allPlatforms.map((p) => <button key={p.value} type="button" onClick={() => togglePlat(p.value)} className={chip(plats.includes(p.value))}>{p.label}</button>)}
              </div>
              {plats.length > 1 && (
                <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={!share} onChange={(e) => setShare(!e.target.checked)} className="h-4 w-4 accent-violet-600" />
                  {t("แยก 1 โพสต์ต่อ 1 แพลตฟอร์ม (ไม่ติ๊ก = 1 โพสต์ลงทุกที่)", "One post per platform (unticked = one post for all)")}
                </label>
              )}
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500">{t("บรีฟใส่ทุกโพสต์ (ไม่บังคับ)", "Brief for every post (optional)")}</div>
              <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={3} maxLength={2000}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400" placeholder={t("เช่น เน้นรีวิวลูกค้า + โค้ดลด 12.12", "e.g. customer reviews + 12.12 code")} />
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{t("วันที่จะสร้าง", "Dates to create")} {preview ? `(${preview.slots.length})` : ""}</span>
              {loading && <span className="text-slate-400">{t("กำลังคำนวณ…", "Calculating…")}</span>}
            </div>
            {pvErr ? <p className="text-sm text-rose-600">{pvErr}</p>
              : !preview ? null
              : preview.slots.length === 0 ? <p className="text-sm text-slate-500">{t("ไม่มีวันที่ต้องสร้าง (ผ่านมาแล้ว หรือมีโพสต์ครบแล้ว)", "No dates left (past, or already have posts)")}</p>
              : (
                <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
                  {preview.slots.map((s, i) => (
                    <li key={`${s.date}-${s.platforms.join()}-${i}`} className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-sm">
                      <span className="w-24 shrink-0 font-medium text-slate-700">{thDay(s.date)}</span>
                      <span className="w-12 shrink-0 font-mono text-xs text-slate-500">{s.time}</span>
                      <span className="truncate text-xs text-slate-500">{s.platforms.join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              )}
            {preview && preview.skipped > 0 && <p className="mt-2 text-[11px] text-slate-500">{t(`ข้าม ${preview.skipped} วันที่มีโพสต์ของแผนนี้อยู่แล้ว`, `Skipped ${preview.skipped} day(s) that already have a post`)}</p>}
            {preview?.capped && <p className="mt-1 text-[11px] text-amber-700">{t(`สร้างได้ครั้งละไม่เกิน ${MAX_PLAN_POSTS} โพสต์`, `Max ${MAX_PLAN_POSTS} posts at a time`)}</p>}
          </div>
        </div>
      )}
    </ERPModal>
  );
}
