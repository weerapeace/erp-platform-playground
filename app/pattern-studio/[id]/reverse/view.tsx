"use client";
/**
 * หน้าแกะแพทเทิร์นจากใบจริง: โหลด / บันทึกอัตโนมัติ / ส่งชิ้นเข้ากระดาน
 *   บันทึกทางช่อง reverse ของ PATCH /api/pattern-projects/[id] → เซิร์ฟเวอร์รวมเข้า template เอง ไม่ทับค่าของกระดาน
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BagReverseStudio } from "@/components/bag-reverse";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { SaveBar } from "@/components/save-bar";
import { useAuth } from "@/components/auth";
import { useLang, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { cleanReverse, isReverse, type ReverseState } from "@/lib/bag-reverse";
import { sendPlan, type Board, type Picks } from "@/lib/bag-reverse-send";
import { cleanTrims } from "@/lib/pattern-trims";
import type { PatternProject } from "@/lib/pattern-project";

type Loaded = { name: string; reverse: ReverseState; fresh: boolean; canEdit: boolean; canCost: boolean };

export function ReverseView({ id }: { id: string }) {
  const t = useT(), { lang } = useLang(), router = useRouter(), toast = useToast(), { user } = useAuth();
  const [data, setData] = useState<Loaded | null>(null), [err, setErr] = useState<string | null>(null), [dirty, setDirty] = useState(false), [saving, setSaving] = useState(false), [saveErr, setSaveErr] = useState<string | null>(null), [savedAt, setSavedAt] = useState<Date | null>(null);
  const pending = useRef(false), latest = useRef<ReverseState | null>(null), seq = useRef(0), busy = useRef<Promise<boolean> | null>(null);

  const read = useCallback(async () => {
    const res = await apiFetch(`/api/pattern-projects/${id}`), j = await res.json();
    if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
    return j as { data: PatternProject; me?: { can_edit?: boolean; can_cost?: boolean } };
  }, [id]);
  const patch = useCallback(async (body: object) => {
    const res = await apiFetch(`/api/pattern-projects/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  }, [id]);
  const load = useCallback(async () => {
    setErr(null); setData(null);
    try {
      const { data: p, me } = await read(), raw = (p.template as { reverse?: unknown } | null)?.reverse, reverse = cleanReverse(raw);
      latest.current = reverse; setDirty(false); setData({ name: p.name ?? "", reverse, fresh: !isReverse(raw), canEdit: !!me?.can_edit, canCost: !!me?.can_cost });
    } catch (e) { setErr((e as Error).message); }
  }, [read]);
  useEffect(() => { void load(); }, [load]);

  const save = useCallback(async (auto = false): Promise<boolean> => {
    if (busy.current) await busy.current;   // รอบก่อนยังส่งไม่เสร็จ → รอให้จบ กันค่าเก่าไปทับค่าใหม่
    const body = latest.current, n = seq.current; if (!body) return true;
    const run = (async () => {
      setSaving(true);
      try { await patch({ reverse: body, ...(auto ? { autosave: true } : {}) }); setSaveErr(null); setSavedAt(new Date()); if (seq.current === n) { pending.current = false; setDirty(false); } return true; }
      catch (e) { setSaveErr((e as Error).message); return false; }
      finally { setSaving(false); }
    })();
    busy.current = run; const ok = await run; if (busy.current === run) busy.current = null; return ok;
  }, [patch]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ออกจากหน้าก่อนครบเวลาบันทึกอัตโนมัติ (ปุ่มย้อนของเบราว์เซอร์/เมนู) → ส่งบันทึกทันที · ปิดแท็บ → เตือนก่อน
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (timer.current) clearTimeout(timer.current); if (pending.current) void saveRef.current(true); };
  }, []);
  const onChange = useCallback((s: ReverseState) => { latest.current = s; seq.current++; pending.current = true; setDirty(true); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { void save(true); }, 2500); }, [save]);

  const boardOf = (p: PatternProject): Board => ({ pieces: p.pieces ?? [], seams: p.seams ?? [], trims: cleanTrims((p.template as { trims?: unknown } | null)?.trims) });
  const loadBoard = useCallback(async () => boardOf((await read()).data), [read]);
  /** เขียนกระดาน: ค่าอื่นใน template (มุมมอง ชุดสี ฯลฯ) คงของล่าสุดไว้ เปลี่ยนเฉพาะรายการอะไหล่ */
  const putBoard = useCallback(async (b: Board, tpl: PatternProject["template"]) => patch({ pieces: b.pieces, seams: b.seams, template: { ...(tpl ?? {}), trims: b.trims } }), [patch]);
  const onSend = useCallback(async (s: ReverseState, picks: Picks) => {
    try {
      if (!(await save())) throw new Error(t("บันทึกงานแกะไม่สำเร็จ จึงยังไม่ได้ส่งชิ้น", "The work could not be saved, so nothing was sent"));
      const { data: p } = await read(), old = boardOf(p), plan = sendPlan(s, old, picks, lang === "en" ? 1 : 0), { made } = plan, n = plan.trims.filter((x) => x.id.startsWith("rv_")).length;
      await putBoard(plan, p.template);
      if (plan.full) toast.error(t(`รายการอะไหล่บนกระดานเต็ม มี ${plan.full} รายการไม่ได้ส่ง`, `The board's hardware list is full; ${plan.full} were not sent`));
      toast.action(t(`ส่ง ${made.pieces.length} ชิ้น ${made.seams.length} ตะเข็บ${n ? ` ${n} อะไหล่` : ""} เข้ากระดานแล้ว`, `Sent ${made.pieces.length} pieces, ${made.seams.length} seams${n ? ` and ${n} hardware items` : ""} to the board`), t("เปิดกระดาน", "Open board"), () => router.push(`/pattern-studio/${id}`), {
        ms: 15000, more: [{ label: t("ย้อนกลับ", "Undo"), onClick: () => { read().then((r) => putBoard(old, r.data.template)).then(() => toast.success(t("คืนกระดานเป็นชุดก่อนส่งแล้ว", "The board is back to how it was"))).catch((e) => toast.error(t("ย้อนกลับไม่สำเร็จ", "Undo failed"), { details: e })); } }],
      });
    } catch (e) { toast.error((e as Error).message || t("ส่งชิ้นไม่สำเร็จ", "Could not send the pieces"), { details: e }); }
  }, [id, lang, putBoard, read, router, save, t, toast]);

  if (err) return <div className="p-4"><ErrorState hint={err} onRetry={() => void load()} /></div>;
  if (!data) return <LoadingState />;
  return (
    <div className="mx-auto max-w-[1900px] space-y-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => { void (dirty ? save() : Promise.resolve(true)).then((ok) => { if (ok) router.push(`/pattern-studio/${id}`); }); }} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กระดานแพทเทิร์น", "Pattern board")}</button>
        <h1 className="min-w-0 text-base font-semibold text-slate-800">{t("แกะแบบจากกระเป๋าจริง", "Pattern from a real bag")} <span className="font-normal text-slate-500">{data.name}</span></h1>
        {!data.canEdit && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{t("ดูอย่างเดียว", "View only")}</span>}
        {data.canEdit && <div className="ml-auto flex items-center gap-2"><span role="status" className={`text-xs xl:hidden ${saveErr ? "text-red-600" : "text-slate-500"}`}>{saveErr ? t("บันทึกไม่สำเร็จ", "Save failed") : saving ? t("กำลังบันทึก…", "Saving…") : dirty ? t("รอบันทึกอัตโนมัติ", "Waiting to autosave") : savedAt ? t("บันทึกแล้ว", "Saved") : ""}</span><SaveBar variant="inline" mode="auto" dirty={dirty} saving={saving} error={saveErr} savedAt={savedAt} onSave={async () => { await save(); }} /></div>}
      </header>
      <BagReverseStudio initial={data.reverse} name={data.name} fresh={data.fresh} canEdit={data.canEdit} canCost={data.canCost} userName={user?.name ?? ""} onChange={onChange} onSend={onSend} loadBoard={loadBoard} />
    </div>
  );
}
