"use client";
/**
 * จ่ายงานเหมา แบบ 1 "แอดมินแจกตามสี" (2026-12-11 เจ้าของเลือก)
 *   เลือกงาน 1 อย่าง (เช่น ยัดนุ่น) + ใบสั่งผลิตหลายสีของรุ่นเดียวกัน → ตาราง แถว = คน · คอลัมน์ = สี · ช่อง = ชิ้น (คละสีได้)
 *   แถวล่าง "เหลือ" ต่อสี (เกิน = แดง) · แบ่งเท่า ๆ · คัดลอก/วางการแจก (ข้ามงาน/สินค้า จับคู่ตามชื่อสี) · ย้อนกลับได้
 *   บันทึก = แตกเป็นแถว mo_piecework ต่อใบ × คน ผ่าน POST /api/mo/piecework/batch (กติกาเดียวกับตารางการ์ด)
 *   มือถือ: การ์ดต่อคน มีช่องสีเรียง
 * กติกา: lib/piecework-dispatch (pwColorLeft / pwColorSplitEven / pwColorCopy / pwColorPaste / pwColorLines)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { MoMultiPickerModal } from "@/components/mo-picker";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ScanInput } from "@/components/scan-input";
import { SaveButton } from "@/components/save-button";
import { SeatPersonPicker, PersonAvatar } from "@/components/seat-map";
import { parseScanned } from "@/lib/scan-code";
import { apiFetch } from "@/lib/api";
import { pwColorCopy, pwColorLeft, pwColorLines, pwColorPaste, pwColorSplitEven, pwJobKey, type PwColorCol, type PwColorGrid, type PwColorPattern } from "@/lib/piecework-dispatch";
import type { PwJob, PwMoInfo } from "@/app/api/mo/piecework/batch/route";
import { PwJobPicker, PW_FALLBACK_ICON } from "./pw-job-picker";
import { pwBtn as btn, pwFmt as fmt, pwNewId as newId, pwPersonLabel, pwToday, type PwPerson, PwRateBadge } from "./pw-ui";

const PATTERN_KEY = "erp-pw-color-pattern";

export function PwColorSplit({ craftsmen, departments, jobs, canEdit, canSetupJobs, onJobsChanged, onDone }: {
  craftsmen: PwPerson[]; departments: { id: string; name: string }[]; jobs: PwJob[];
  canEdit: boolean; canSetupJobs: boolean; onJobsChanged: () => void; onDone?: () => void;
}) {
  const t = useT(); const toast = useToast();
  const [job, setJob] = useState<PwJob | null>(null);
  const [rate, setRate] = useState<number | "">("");
  const [moNos, setMoNos] = useState<string[]>([]);
  const [info, setInfo] = useState<Record<string, PwMoInfo>>({});
  const [people, setPeople] = useState<string[]>([]);
  const [grid, setGrid] = useState<PwColorGrid>({});
  const [date, setDate] = useState(pwToday());
  const [busy, setBusy] = useState(false);
  const [jobOpen, setJobOpen] = useState(false);
  const [personOpen, setPersonOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [batchId, setBatchId] = useState(newId());
  const [result, setResult] = useState<{ batch_id: string; count: number } | null>(null);
  const [hasPattern, setHasPattern] = useState(false);
  useEffect(() => { try { setHasPattern(!!localStorage.getItem(PATTERN_KEY)); } catch { /* ไม่มีที่เก็บ */ } }, []);

  // โหลดข้อมูลใบที่ยังไม่มี
  useEffect(() => {
    const need = moNos.filter((n) => !info[n]); if (!need.length) return;
    apiFetch(`/api/mo/piecework/batch?mo_nos=${encodeURIComponent(need.join(","))}`).then((r) => r.json()).then((j) => {
      const add: Record<string, PwMoInfo> = {}; for (const m of (j.data ?? []) as PwMoInfo[]) add[m.mo_no] = m;
      setInfo((p) => ({ ...p, ...add }));
    }).catch(() => toast.error(t("โหลดใบสั่งผลิตไม่สำเร็จ", "Couldn't load the orders")));
  }, [moNos]); // eslint-disable-line react-hooks/exhaustive-deps

  const qtyPerOf = useCallback((m?: PwMoInfo) => {
    if (!m || !job) return 1;
    const tp = m.tmpl.find((x) => pwJobKey(x.job_id, x.job_name) === pwJobKey(job.id, job.name));
    return tp?.qty_per ?? (job.default_multiplier || 1);
  }, [job]);
  const cols: PwColorCol[] = useMemo(() => moNos.filter((n) => info[n]).map((n) => {
    const m = info[n]; const k = job ? pwJobKey(job.id, job.name) : "";
    const before = m.existing.filter((e) => pwJobKey(e.job_id, e.job_name) === k).reduce((a, e) => a + (e.status === "done" && e.done_qty != null ? e.done_qty : e.total_qty), 0);
    return { mo_no: n, need: m.qty * qtyPerOf(m), before };
  }), [moNos, info, job, qtyPerOf]);
  const colorOf = useMemo(() => Object.fromEntries(moNos.map((n) => [n, info[n]?.color || info[n]?.product_sku || n])), [moNos, info]);
  const left = useMemo(() => pwColorLeft(cols, grid), [cols, grid]);
  // ราคามาจาก BOM ของสินค้าเท่านั้น (รอบ 4) — ใบแรกที่มีงานนี้ในสูตรผลิตพร้อมราคา · ไม่มี = ว่าง → คิวรอใส่ราคา
  const bomRate = useMemo(() => {
    if (!job) return null;
    const k = pwJobKey(job.id, job.name);
    for (const n of moNos) { const tp = info[n]?.tmpl.find((x) => pwJobKey(x.job_id, x.job_name) === k && x.rate > 0); if (tp) return tp.rate; }
    return null;
  }, [job, moNos, info]);
  const [rateTouched, setRateTouched] = useState(false);
  useEffect(() => { if (!rateTouched) setRate(bomRate ?? ""); }, [bomRate, rateTouched]);
  const personOf = (id: string) => craftsmen.find((p) => p.id === id);
  const total = Object.values(grid).reduce((a, r) => a + Object.values(r).reduce((x, q) => x + (Number(q) || 0), 0), 0);

  const addMos = useCallback(async (nos: string[], withSiblings: boolean) => {
    let all = nos;
    if (withSiblings && nos.length === 1) {
      const j = await apiFetch(`/api/mo/piecework/batch?siblings=${encodeURIComponent(nos[0])}`).then((r) => r.json()).catch(() => null);
      if (Array.isArray(j?.data)) all = j.data;
    }
    setMoNos((p) => { const next = [...p, ...all.filter((n) => !p.includes(n))]; const added = next.length - p.length;
      if (added > 1) toast.info(t(`เพิ่ม ${added} ใบ (สีอื่นของรุ่นเดียวกันที่ยังเปิด)`, `Added ${added} orders (other open colours of this model)`)); return next; });
  }, [toast, t]);
  const onScan = (raw: string) => {
    const p = parseScanned(raw);
    const code = p.kind === "mo" && !p.byId ? p.code.toUpperCase() : /^MO-/i.test(raw.trim()) ? raw.trim().toUpperCase() : null;
    if (!code) { toast.error(t("อ่านเลขใบสั่งผลิตไม่ออก", "Couldn't read a production order number")); return; }
    void addMos([code], true);
  };
  const setCell = (pid: string, mo: string, v: number) => setGrid((g) => ({ ...g, [pid]: { ...(g[pid] ?? {}), [mo]: Math.max(0, v) } }));
  const withUndo = (msg: string, fn: () => void) => { const prevG = grid, prevP = people; fn(); toast.undo(msg, () => { setGrid(prevG); setPeople(prevP); }); };
  const removePerson = (pid: string) => withUndo(t("เอาคนออกแล้ว", "Person removed"), () => { setPeople((p) => p.filter((x) => x !== pid)); setGrid((g) => { const n = { ...g }; delete n[pid]; return n; }); });
  const removeMo = (mo: string) => { const prevM = moNos, prevG = grid; setMoNos((p) => p.filter((x) => x !== mo)); setGrid((g) => Object.fromEntries(Object.entries(g).map(([k, r]) => { const n = { ...r }; delete n[mo]; return [k, n]; })));
    toast.undo(t("เอาสีนี้ออกแล้ว", "Colour removed"), () => { setMoNos(prevM); setGrid(prevG); }); };
  const splitEven = () => { if (!people.length) { toast.error(t("เพิ่มคนก่อน", "Add people first")); return; } withUndo(t("แบ่งเท่า ๆ แล้ว", "Split evenly"), () => setGrid(pwColorSplitEven(cols, grid, people))); };
  const copyPattern = () => { try { localStorage.setItem(PATTERN_KEY, JSON.stringify(pwColorCopy(grid, colorOf, people))); setHasPattern(true); toast.success(t("คัดลอกการแจกแล้ว — ไปเลือกงาน/สินค้าอื่นแล้วกดวาง", "Copied — pick another job/product, then paste")); } catch { toast.error(t("คัดลอกไม่สำเร็จ", "Copy failed")); } };
  const pastePattern = () => {
    try {
      const p = JSON.parse(localStorage.getItem(PATTERN_KEY) || "null") as PwColorPattern | null; if (!p) return;
      const { grid: g, matched } = pwColorPaste(p, cols, colorOf);
      withUndo(t(`วางแล้ว ${matched} ช่อง`, `Pasted ${matched} cells`), () => { setPeople((cur) => [...new Set([...cur, ...p.people.filter((x) => craftsmen.some((c) => c.id === x))])]); setGrid((cur) => ({ ...cur, ...g })); });
    } catch { toast.error(t("วางไม่สำเร็จ", "Paste failed")); }
  };

  const save = async () => {
    if (!job) { toast.error(t("เลือกงานก่อน", "Pick a job first")); return; }
    const rows = pwColorLines(Object.fromEntries(Object.entries(grid).filter(([p]) => people.includes(p))), { job_id: job.id.startsWith("new:") ? null : job.id, job_name: job.name, rate: Number(rate) || 0 },
      Object.fromEntries(moNos.map((n) => [n, qtyPerOf(info[n])])), Object.fromEntries(people.map((p) => [p, personOf(p)?.name ?? ""])), newId)
      .map((l) => ({ ...l, wo_id: info[l.mo_no]?.wos.length === 1 ? info[l.mo_no].wos[0].id : null, needs_rate: rate === "" }));
    if (!rows.length) { toast.error(t("ยังไม่ได้ใส่จำนวน", "No quantities entered")); return; }
    if (Object.values(left).some((v) => v < 0)) toast.info(t("มีสีที่แจกเกินจำนวนสั่ง (สีแดง) — บันทึกต่อ", "Some colours are over the ordered amount (red) — saving anyway"));
    setBusy(true);
    try {
      const r = await apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batch_id: batchId, date, save_bom: false, lines: rows }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "save");
      setResult({ batch_id: j.data.batch_id, count: j.data.count }); toast.success(t(`แจกงานแล้ว ${j.data.count} รายการ`, `Dispatched ${j.data.count} rows`)); onDone?.();
    } catch (e) { toast.error(e instanceof Error && e.message !== "save" ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };
  /** แจกงานต่อ: เก็บใบ + คนไว้ เลือกงานใหม่ (แล้วกดวางการแจกได้) */
  const nextJob = () => { setResult(null); setGrid({}); setJob(null); setRate(""); setRateTouched(false); setBatchId(newId()); setInfo({}); const keep = moNos; setMoNos([]); setTimeout(() => setMoNos(keep), 0); };

  if (result) return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center">
      <div className="text-lg font-semibold text-emerald-800">{t(`แจกงานแล้ว ${result.count} รายการ`, `Dispatched ${result.count} rows`)}</div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <a href={`/print/piecework?batch=${encodeURIComponent(result.batch_id)}`} target="_blank" rel="noreferrer" className={`${btn} border-blue-600 bg-blue-600 font-medium text-white no-underline`}><Icon name="print" /> {t("พิมพ์ใบจ่ายงานเหมา", "Print dispatch slip")}</a>
        <button type="button" onClick={nextJob} className={`${btn} border-violet-300 bg-white text-violet-700`}><Icon value="i:plus" size={14} /> {t("แจกงานอื่นของใบชุดนี้", "Next job for these orders")}</button>
        <button type="button" onClick={() => { setResult(null); setGrid({}); setPeople([]); setMoNos([]); setInfo({}); setJob(null); setBatchId(newId()); }} className={`${btn} border-slate-200 bg-white text-slate-700`}>{t("เริ่มใหม่", "Start over")}</button>
      </div>
    </div>
  );

  const jobBtn = (
    <button type="button" onClick={() => setJobOpen(true)} className="flex min-h-11 items-center gap-2 rounded-xl border border-violet-300 bg-white px-3 text-left hover:border-violet-500">
      <Icon value={job?.icon || PW_FALLBACK_ICON} size={28} animate="hoverloop" />
      <span className="font-semibold text-slate-800">{job ? t(job.name, job.name_en || job.name) : t("เลือกงานที่จะแจก", "Pick the job to split")}</span>
    </button>
  );
  const offStd = bomRate != null && rate !== "" && Math.abs(Number(rate) - bomRate) > 0.0001;
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {jobBtn}
          <label className={`flex h-11 items-center gap-1 rounded-xl border px-2 text-sm ${offStd ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
            ฿<input type="number" min={0} step="any" value={rate} placeholder={t("ราคา/ชิ้น", "Rate")} onChange={(e) => { setRateTouched(true); setRate(e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0)); }} className="w-20 bg-transparent text-right tabular-nums focus:outline-none" />
            <span className="text-[11px] text-slate-400">{t("/ชิ้น", "/pc")}</span>
          </label>
          {job && <PwRateBadge rate={Number(rate) || 0} fromBom={bomRate != null && !offStd} />}
          {rate === "" && job && <span className="text-[12px] text-amber-700">{t("งานนี้ไม่อยู่ใน BOM — เข้าคิวรอใส่ราคา", "Not in the BOM — goes to the awaiting-rate queue")}</span>}
          <label className="inline-flex items-center gap-1.5 text-sm text-slate-600">{t("วันที่", "Date")} <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-md border border-slate-200 px-2 text-sm" /></label>
        </div>
        <div className="mt-2 flex flex-wrap items-start gap-2">
          <div className="min-w-[15rem] flex-1"><ScanInput compact onScan={onScan} paused={jobOpen || personOpen || pickOpen} placeholder={t("ยิงใบสั่งผลิต 1 สี — สีอื่นของรุ่นเดียวกันจะเพิ่มให้เอง", "Scan one colour's order — other colours of the model are added")} /></div>
          <button type="button" onClick={() => setPickOpen(true)} className={`${btn} border-slate-200 bg-white text-slate-700`}><Icon value="i:list-check" size={15} /> {t("เลือกจากรายการ", "Pick from list")}</button>
        </div>
        <MoMultiPickerModal open={pickOpen} onClose={() => setPickOpen(false)} exclude={moNos} onConfirm={(rs) => void addMos(rs.map((r) => r.mo_no), rs.length === 1)} />
      </div>

      {!moNos.length ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">{t("เลือกงาน แล้วยิงใบสั่งผลิตของรุ่นที่จะแจก (สีละใบ)", "Pick a job, then scan the model's orders (one per colour)")}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setPersonOpen(true)} className={`${btn} border-violet-300 bg-white text-violet-700`}><Icon value="i:user" size={15} /> {t("+ เพิ่มคน", "+ Add person")}</button>
            <button type="button" onClick={splitEven} disabled={!people.length || !job} className={`${btn} border-slate-200 bg-white text-slate-700`}><Icon value="i:users" size={15} /> {t("แบ่งเท่า ๆ", "Split evenly")}</button>
            <button type="button" onClick={copyPattern} disabled={!total} className={`${btn} border-slate-200 bg-white text-slate-700`}><Icon value="i:copy" size={15} /> {t("คัดลอกการแจก", "Copy split")}</button>
            <button type="button" onClick={pastePattern} disabled={!hasPattern || !job} className={`${btn} border-slate-200 bg-white text-slate-700`}><Icon value="i:clipboard" size={15} /> {t("วางการแจก", "Paste split")}</button>
            <button type="button" onClick={() => withUndo(t("ล้างตัวเลขแล้ว", "Cleared"), () => setGrid({}))} disabled={!total} className={`${btn} border-slate-200 bg-white text-slate-500`}>{t("ล้าง", "Clear")}</button>
          </div>

          {/* PC: ตาราง คน × สี */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
            <table className="w-full border-collapse text-sm">
              <thead><tr className="bg-slate-50 text-[12px] text-slate-500">
                <th className="sticky left-0 z-10 min-w-[11rem] bg-slate-50 px-2 py-2 text-left font-medium">{t("คน", "Person")}</th>
                {moNos.map((n) => { const m = info[n]; const c = cols.find((x) => x.mo_no === n); return (
                  <th key={n} className="min-w-[6.5rem] px-1.5 py-1.5 font-medium">
                    <div className="flex flex-col items-center gap-0.5">
                      <HoverImage url={m?.image_url ?? null} size={34} />
                      <span className="max-w-[7rem] truncate text-[12px] font-semibold text-slate-700" title={m?.product_sku ?? n}>{colorOf[n]}</span>
                      <span className="text-[11px] text-slate-400">{c ? t(`ต้องทำ ${fmt(c.need)}`, `Need ${fmt(c.need)}`) : t("โหลด…", "Loading…")}{c?.before ? ` · ${t("จ่ายแล้ว", "paid")} ${fmt(c.before)}` : ""}</span>
                      <button type="button" onClick={() => removeMo(n)} className="text-[11px] text-slate-300 hover:text-rose-600">{t("เอาออก", "Remove")}</button>
                    </div>
                  </th>); })}
                <th className="px-2 py-2 text-right font-medium">{t("รวม", "Total")}</th>
              </tr></thead>
              <tbody>
                {people.map((pid) => { const p = personOf(pid); const row = grid[pid] ?? {}; const sum = Object.values(row).reduce((a, q) => a + (Number(q) || 0), 0); return (
                  <tr key={pid} className="border-t border-slate-100">
                    <td className="sticky left-0 z-10 bg-white px-2 py-1"><div className="flex items-center gap-2">{p && <PersonAvatar p={p} size={26} />}<span className="truncate font-medium text-slate-800">{pwPersonLabel(p)}</span>
                      <button type="button" onClick={() => removePerson(pid)} aria-label={t("เอาคนออก", "Remove person")} className="ml-auto h-7 w-7 rounded text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Icon name="cancel" /></button></div></td>
                    {moNos.map((n) => <td key={n} className="px-1 py-1"><input type="number" min={0} step="any" value={row[n] || ""} placeholder="0" onChange={(e) => setCell(pid, n, Number(e.target.value) || 0)}
                      className="h-9 w-full rounded-md border border-slate-200 px-2 text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-400" /></td>)}
                    <td className="px-2 py-1 text-right font-semibold tabular-nums text-slate-700">{fmt(sum)}{rate !== "" && <div className="text-[11px] font-normal text-slate-400">฿{fmt(sum * Number(rate))}</div>}</td>
                  </tr>); })}
                {!people.length && <tr><td colSpan={moNos.length + 2} className="px-3 py-6 text-center text-sm text-slate-400">{t("กด \"+ เพิ่มคน\" เพื่อเริ่มแจก", "Press \"+ Add person\" to start")}</td></tr>}
                <tr className="border-t-2 border-slate-200 bg-slate-50/70">
                  <td className="sticky left-0 z-10 bg-slate-50 px-2 py-1.5 text-[12px] font-semibold text-slate-600">{t("เหลือ", "Left")}</td>
                  {moNos.map((n) => { const v = left[n]; return <td key={n} className={`px-2 py-1.5 text-center font-semibold tabular-nums ${v == null ? "text-slate-300" : v < 0 ? "text-rose-600" : v === 0 ? "text-emerald-600" : "text-amber-700"}`}>{v == null ? "–" : v < 0 ? t(`เกิน ${fmt(-v)}`, `${fmt(-v)} over`) : fmt(v)}</td>; })}
                  <td className="px-2 py-1.5 text-right font-bold tabular-nums text-violet-700">{fmt(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* มือถือ: การ์ดต่อคน */}
          <div className="space-y-2 md:hidden">
            <div className="flex flex-wrap gap-1">{moNos.map((n) => { const v = left[n]; return <span key={n} className={`rounded-full px-2 py-0.5 text-[12px] ${v != null && v < 0 ? "bg-rose-50 text-rose-700" : v === 0 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{colorOf[n]} {t("เหลือ", "left")} {v == null ? "–" : fmt(v)}</span>; })}</div>
            {people.map((pid) => { const p = personOf(pid); const row = grid[pid] ?? {}; return (
              <div key={pid} className="rounded-xl border border-slate-200 bg-white p-2">
                <div className="mb-1.5 flex items-center gap-2">{p && <PersonAvatar p={p} size={26} />}<span className="font-medium text-slate-800">{pwPersonLabel(p)}</span>
                  <button type="button" onClick={() => removePerson(pid)} className="ml-auto h-8 w-8 rounded text-slate-300 hover:text-rose-600"><Icon name="cancel" /></button></div>
                <div className="grid grid-cols-3 gap-1.5">{moNos.map((n) => <label key={n} className="text-[11px] text-slate-500"><span className="block truncate">{colorOf[n]}</span>
                  <input type="number" min={0} step="any" inputMode="decimal" value={row[n] || ""} placeholder="0" onChange={(e) => setCell(pid, n, Number(e.target.value) || 0)} className="h-10 w-full rounded-md border border-slate-200 px-2 text-right text-sm tabular-nums" /></label>)}</div>
              </div>); })}
          </div>

          <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
            <span className="text-sm text-slate-500">{people.length} {t("คน", "people")} · {fmt(total)} {t("ชิ้น", "pcs")}</span>
            <div className="flex-1" />
            {rate !== "" && <span className="text-xl font-extrabold tabular-nums text-violet-700">฿{fmt(total * Number(rate))}</span>}
            <SaveButton onSave={save} saving={busy} disabled={!canEdit || !job || !total} label={t("บันทึกทั้งหมด", "Save all")} savingLabel={t("กำลังบันทึก…", "Saving…")} showKeys />
          </div>
        </>
      )}
      <PwJobPicker open={jobOpen} onClose={() => setJobOpen(false)} jobs={jobs} bomJobs={[]} canSetup={canSetupJobs} onJobsChanged={onJobsChanged}
        onPick={(id) => { const j = jobs.find((x) => x.id === id) ?? null; setJob(j); setRateTouched(false); }} />
      <SeatPersonPicker open={personOpen} onClose={() => setPersonOpen(false)} people={craftsmen} departments={departments} canArrange={canSetupJobs} title={t("เพิ่มคนเข้าตาราง", "Add a person")}
        onPick={(p) => setPeople((cur) => (cur.includes(p.id) ? cur : [...cur, p.id]))} />
    </div>
  );
}
