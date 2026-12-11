"use client";
/**
 * จุดจ่ายงาน — /station (คอม/แท็บเล็ต/มือถือกลาง เปิดค้าง · ไม่ต้องล็อกอินทีละคน)
 * รอบ 4 (เจ้าของเลือก 2026-12-11): สแกนใบงาน → สแกนบาร์โค้ดงาน → สแกนบัตรพนักงาน → ใส่จำนวน → ส่ง
 *   - สแกนลำดับไหนก็ได้ ระบบแยกเองจากรูปแบบ (lib/piecework-scan): ใบสั่งผลิต · งาน PJ- · ชุดงาน PJS- · บัตรพนักงาน (รหัสพนักงานเดิม)
 *   - แถบ 4 ช่องบอกว่าได้อะไรแล้ว · ไม่มีบัตร/แผ่น = แตะช่องนั้นเลือกจากหน้า/รายการแทนได้
 *   - หลายขั้น 1 คน: ยิงงานต่อกันหลายใบ หรือยิงชุดงานใบเดียว → บันทึกงานละ 1 แถว · จำนวนเดียวใช้ทุกขั้น แตะขั้นเพื่อแก้เฉพาะขั้น
 *   - ส่งแล้ว: ภายใน 1 นาที ยิงบัตรคนเดิม (หรือกด "งานต่อไป · คนเดิม") = จดงานต่อให้คนเดิม
 *   ส่งแล้ว = "รอหัวหน้ายืนยัน" · ไม่นับค่าแรงจนยืนยัน · ไม่โชว์ราคา/เงิน · ส่งผิด = บอกหัวหน้าให้ปัดตก (เครื่องกลางลบเองไม่ได้ โดยตั้งใจ)
 *   ความปลอดภัย: ลิงก์ /station?k=<โทเคน> จากแอดมิน (เก็บในเครื่องนี้แล้วลบออกจากแถบที่อยู่) · โทเคนบันทึกได้แค่งานรอยืนยัน · แอดมินยกเลิกเครื่องได้ทันที
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { ScanInput } from "@/components/scan-input";
import { PersonAvatar } from "@/components/seat-map";
import { pwClassifyScan } from "@/lib/piecework-scan";
import type { StationJob, StationJobSet, StationMo, StationPerson } from "@/app/api/station/route";

const KEY = "erp-station-key";
const SAME_PERSON_MS = 60_000;
type Boot = { station: { name: string }; people: StationPerson[]; departments: { id: string; name: string }[]; jobs: StationJob[]; sets: StationJobSet[] };
type Pick = null | "job" | "person";
type StepJob = { id: string | null; name: string; qty: number | null };   // qty null = ใช้จำนวนรวม
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const uuid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16).padStart(12, "0")}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`);
const sameJob = (a: { id: string | null; name: string }, b: { id: string | null; name: string }) => (a.id && b.id ? a.id === b.id : a.name.trim().toLowerCase() === b.name.trim().toLowerCase());

export default function StationPage() {
  const t = useT(); const { lang, setLang } = useLang();
  const [token, setToken] = useState<string | null>(null);
  const [boot, setBoot] = useState<Boot | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [mo, setMo] = useState<StationMo | null>(null);
  const [steps, setSteps] = useState<StepJob[]>([]);
  const [person, setPerson] = useState<StationPerson | null>(null);
  const [qty, setQty] = useState(0);
  const [qtyTouched, setQtyTouched] = useState(false);
  const [editStep, setEditStep] = useState<number | null>(null);
  const [pick, setPick] = useState<Pick>(null);
  const [done, setDone] = useState<{ who: StationPerson; jobs: string[]; qty: number; at: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(""); const [dept, setDept] = useState<string>("");
  const [newJob, setNewJob] = useState("");
  const clientId = useRef(uuid());

  const call = useCallback(async (path: string, init?: RequestInit) => {
    const r = await fetch(path, { ...init, headers: { ...(init?.headers ?? {}), "x-station-key": token ?? "", "Content-Type": "application/json" }, cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) { setFatal(j.error || t("ลิงก์จุดจ่ายงานใช้ไม่ได้", "This station link is not valid")); throw new Error("auth"); }
    if (!r.ok || j.error) throw new Error(j.error || t("ทำรายการไม่สำเร็จ", "Something went wrong"));
    return j.data;
  }, [token, t]);

  // โทเคน: จาก ?k= (ครั้งแรก) → เก็บในเครื่อง แล้วลบออกจากแถบที่อยู่
  useEffect(() => {
    const u = new URL(window.location.href); const k = u.searchParams.get("k");
    if (k) { try { localStorage.setItem(KEY, k); } catch { /* ไม่มีที่เก็บ */ } u.searchParams.delete("k"); window.history.replaceState(null, "", u.pathname + u.search); }
    let saved: string | null = k; try { saved = k || localStorage.getItem(KEY); } catch { /* ไม่มีที่เก็บ */ }
    if (!saved) setFatal(t("เครื่องนี้ยังไม่ได้ผูกเป็นจุดจ่ายงาน — ขอลิงก์จากแอดมิน (หน้าจ่ายงานเหมา → รอยืนยัน → เครื่องจุดจ่ายงาน)", "This device isn't a dispatch station yet — ask an admin for the link"));
    else setToken(saved);
  }, [t]);
  useEffect(() => { if (token) call("/api/station").then((d) => setBoot(d as Boot)).catch((e) => { if (e.message !== "auth") setFatal(e.message); }); }, [token, call]);

  const reset = useCallback((keep?: StationPerson | null) => {
    setMo(null); setSteps([]); setPerson(keep ?? null); setQty(0); setQtyTouched(false); setEditStep(null); setPick(null); setDone(null);
    setErr(null); setQ(""); setNewJob(""); clientId.current = uuid();
  }, []);
  // ค้างนานเกิน 2 นาที = ล้างกลับหน้าเริ่ม (คนต่อไปไม่ต้องกดย้อน) · หน้าส่งแล้วค้าง 1 นาที (รอยิงบัตรคนเดิม)
  const touched = !!(mo || steps.length || person || done);
  useEffect(() => { if (!touched) return; const id = window.setTimeout(() => reset(), done ? SAME_PERSON_MS : 120_000); return () => window.clearTimeout(id); }, [touched, done, mo, steps, person, qty, reset]);

  const leftOf = useCallback((s: { id: string | null; name: string }) => {
    const hit = mo?.jobs.find((j) => sameJob({ id: j.job_id, name: j.job_name }, s));
    return hit ? Math.max(0, hit.need - hit.paid) : null;
  }, [mo]);
  // จำนวนตั้งต้น = ที่เหลือของขั้นแรก (ยังไม่แก้เอง)
  useEffect(() => { if (qtyTouched || !steps.length) return; const l = leftOf(steps[0]); setQty(l && l > 0 ? l : 0); }, [steps, leftOf, qtyTouched]);

  const addJobs = (js: { id: string | null; name: string }[]) => setSteps((ss) => [...ss, ...js.filter((j) => !ss.some((s) => sameJob(s, j))).map((j) => ({ ...j, qty: null }))]);

  const loadMo = async (code: string) => {
    try { const m = await call(`/api/station?mo=${encodeURIComponent(code)}`) as StationMo;
      if (m.closed) { setErr(t("ใบนี้ปิดแล้ว", "This order is closed")); return; }
      setMo(m);
    } catch (e) { if ((e as Error).message !== "auth") setErr((e as Error).message || t("ไม่รู้จักรหัสนี้", "Unknown code")); }
  };

  const onScan = async (raw: string) => {
    if (!boot) return;
    setErr(null);
    const hit = pwClassifyScan(raw, { jobs: boot.jobs, sets: boot.sets, people: boot.people });
    // หน้าส่งแล้ว: ยิงบัตรคนเดิม = งานต่อให้คนเดิม · ยิงอย่างอื่น = เริ่มรอบใหม่แล้วใช้รหัสนั้นเลย
    if (done) {
      const keep = hit.kind === "person" && hit.id === done.who.id && Date.now() - done.at < SAME_PERSON_MS ? done.who : null;
      reset(keep);
      if (keep) return;
    }
    if (hit.kind === "job") { const j = boot.jobs.find((x) => x.id === hit.id)!; addJobs([{ id: j.id, name: j.name }]); return; }
    if (hit.kind === "set") {
      const s = boot.sets.find((x) => x.id === hit.id)!;
      addJobs(s.job_ids.map((id) => boot.jobs.find((x) => x.id === id)).filter((x): x is StationJob => !!x).map((j) => ({ id: j.id, name: j.name })));
      return;
    }
    if (hit.kind === "person") { setPerson(boot.people.find((p) => p.id === hit.id) ?? null); setPick(null); return; }
    if (!hit.code) { setErr(t("อ่านรหัสไม่ออก", "Couldn't read that code")); return; }
    await loadMo(hit.code);
  };

  const ready = !!(mo && steps.length && person);
  const qtyOf = (s: StepJob) => (s.qty ?? qty);
  const jobName = (j: StationJob) => (lang === "en" && j.name_en ? j.name_en : j.name);
  const jobLabel = (s: { id: string | null; name: string }) => { const j = boot?.jobs.find((x) => x.id === s.id); return j ? jobName(j) : s.name; };
  const send = async () => {
    if (!mo || !person || !steps.length || steps.some((s) => !(qtyOf(s) > 0))) return;
    setBusy(true); setErr(null);
    try {
      await call("/api/station", { method: "POST", body: JSON.stringify({ client_id: clientId.current, mo_no: mo.mo_no, assignee_id: person.id,
        items: steps.map((s) => ({ job_id: s.id, job_name: s.name, qty: qtyOf(s) })) }) });
      setDone({ who: person, jobs: steps.map((s) => jobLabel(s)), qty, at: Date.now() });
      setMo(null); setSteps([]); setPerson(null); setQty(0); setQtyTouched(false); setEditStep(null); clientId.current = uuid();
    } catch (e) { if ((e as Error).message !== "auth") setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const people = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (boot?.people ?? []).filter((p) => (!dept || p.department_id === dept) && (!s || [p.name, p.nickname, p.code].some((x) => (x ?? "").toLowerCase().includes(s))));
  }, [boot, q, dept]);

  if (fatal) return <Shell><div className="mx-auto mt-24 max-w-lg rounded-2xl bg-white p-8 text-center shadow"><Icon value="i:alert-triangle" size={40} /><div className="mt-3 text-lg font-semibold text-slate-800">{fatal}</div></div></Shell>;
  if (!boot) return <Shell><div className="mt-32 text-center text-xl text-violet-100">{t("กำลังเปิดจุดจ่ายงาน…", "Opening the station…")}</div></Shell>;

  // ── แถบ 4 ช่อง: ได้อะไรแล้ว (แตะช่องงาน/คน = เลือกเองแทนการสแกน)
  const slot = (n: number, label: string, ok: boolean, body: React.ReactNode, onTap?: () => void) => (
    <button type="button" onClick={onTap} disabled={!onTap} className={`flex min-h-[5.5rem] min-w-0 flex-col items-start gap-1 rounded-2xl p-3 text-left shadow transition active:scale-[.98] ${ok ? "bg-white" : "bg-white/15 text-violet-50 ring-2 ring-dashed ring-white/40"}`}>
      <span className={`flex items-center gap-1.5 text-xs font-semibold ${ok ? "text-emerald-700" : "text-violet-100"}`}>{ok ? <Icon value="i:check" size={14} /> : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/25 text-[11px]">{n}</span>}{label}</span>
      <span className="w-full min-w-0">{body}</span>
    </button>
  );
  const bar = (
    <div className="mx-4 mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
      {slot(1, t("ใบงาน", "Job sheet"), !!mo, mo ? <span className="flex items-center gap-2">{mo.image_url ? <img src={mo.image_url} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : null}<span className="min-w-0"><span className="block truncate font-mono text-sm font-bold text-slate-800">{mo.product_sku ?? mo.mo_no}</span><span className="block truncate text-[11px] text-slate-500">{mo.mo_no} · {t(`สั่ง ${fmt(mo.qty)}`, `${fmt(mo.qty)} ordered`)}</span></span></span>
        : <span className="text-sm">{t("สแกน QR ใบสั่งผลิต", "Scan the order QR")}</span>)}
      {slot(2, t("งาน", "Job"), steps.length > 0, steps.length ? <span className="flex flex-wrap gap-1">{steps.map((s) => <span key={`${s.id}-${s.name}`} className="rounded-lg bg-violet-50 px-2 py-0.5 text-sm font-semibold text-violet-800">{jobLabel(s)}</span>)}</span>
        : <span className="text-sm">{t("สแกนบาร์โค้ดงาน · แตะเลือก", "Scan a job barcode · tap to pick")}</span>, () => setPick("job"))}
      {slot(3, t("พนักงาน", "Staff"), !!person, person ? <span className="flex items-center gap-2"><PersonAvatar p={person} size={36} /><span className="truncate text-base font-bold text-slate-800">{person.nickname || person.name}</span></span>
        : <span className="text-sm">{t("สแกนบัตร · แตะเลือกหน้า", "Scan the card · tap your face")}</span>, () => setPick("person"))}
      {slot(4, t("จำนวน", "Quantity"), ready && qty > 0, ready ? <span className="text-2xl font-extrabold tabular-nums text-slate-800">{fmt(qty)}</span> : <span className="text-sm">{t("ใส่หลังครบ 3 ช่อง", "After the first 3")}</span>)}
    </div>
  );

  const left0 = steps.length ? leftOf(steps[0]) : null;
  return (
    <Shell>
      <div className="flex items-center gap-2 px-4 pt-3 text-violet-100">
        <span className="text-sm">{boot.station.name}</span>
        <div className="flex-1" />
        <button type="button" onClick={() => setLang(lang === "en" ? "th" : "en")} className="rounded-full border border-violet-300/40 px-3 py-1 text-sm">{lang === "en" ? "ไทย" : "EN"}</button>
        {touched && !done && <button type="button" onClick={() => reset()} className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium">{t("เริ่มใหม่", "Start over")}</button>}
      </div>
      {err && <div className="mx-4 mt-3 rounded-xl bg-rose-100 px-4 py-3 text-base font-medium text-rose-800">{err}</div>}

      {done ? (
        <div className="mx-auto mt-8 max-w-lg px-4 pb-10 text-center">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-400 text-white shadow-lg"><Icon value="i:check" size={56} /></div>
          <div className="mt-4 text-3xl font-bold text-white">{t("ส่งแล้ว", "Sent")}</div>
          <div className="mt-2 text-lg text-violet-100">{done.who.nickname || done.who.name} · {done.jobs.join(" + ")} · {fmt(done.qty)} {t("ชิ้น", "pcs")}</div>
          <div className="mt-1 text-violet-200">{t("รอหัวหน้ายืนยัน · ส่งผิดบอกหัวหน้าได้", "Waiting for supervisor · tell them if it's wrong")}</div>
          <div className="mt-4 rounded-2xl bg-white p-3 text-left shadow"><ScanInput compact scanGun keepFocus onScan={(r) => void onScan(r)} placeholder={t("ยิงบัตรคนเดิม = จดงานต่อ · ยิงใบงานใหม่ = คนต่อไป", "Scan the same card to continue · a new sheet for the next person")} /></div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => reset(done.who)} className="h-14 rounded-2xl bg-amber-300 text-lg font-bold text-slate-900">{t("งานต่อไป · คนเดิม", "Next job · same person")}</button>
            <button type="button" onClick={() => reset()} className="h-14 rounded-2xl bg-white text-lg font-bold text-violet-800">{t("คนต่อไป", "Next person")}</button>
          </div>
        </div>
      ) : pick === "person" ? (
        <div className="px-4 pt-4 pb-8">
          <div className="flex items-center gap-2"><div className="flex-1 text-2xl font-bold text-white">{t("แตะหน้าตัวเอง", "Tap your face")}</div><button type="button" onClick={() => setPick(null)} className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium text-white">{t("กลับ", "Back")}</button></div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อ / ชื่อเล่น / รหัส", "Search name / nickname / code")} className="h-12 min-w-[14rem] flex-1 rounded-xl px-4 text-lg" />
            <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-12 rounded-xl px-3 text-base"><option value="">{t("ทุกแผนก", "All departments")}</option>{boot.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {people.map((p) => <button key={p.id} type="button" onClick={() => { setPerson(p); setPick(null); }} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 shadow active:scale-95">
              <PersonAvatar p={p} size={64} /><span className="w-full truncate text-center text-base font-semibold text-slate-800">{p.nickname || p.name}</span>{p.nickname && <span className="w-full truncate text-center text-[11px] text-slate-400">{p.name}</span>}</button>)}
            {!people.length && <div className="col-span-full py-8 text-center text-violet-100">{t("ไม่พบชื่อ", "No one found")}</div>}
          </div>
        </div>
      ) : pick === "job" ? (
        <div className="px-4 pt-4 pb-8">
          <div className="flex items-center gap-2"><div className="flex-1 text-2xl font-bold text-white">{t("แตะงาน (เลือกได้หลายขั้น)", "Tap jobs (several steps OK)")}</div><button type="button" onClick={() => setPick(null)} className="rounded-full bg-amber-300 px-5 py-2 text-base font-bold text-slate-900">{t("เสร็จ", "Done")}</button></div>
          {boot.sets.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{boot.sets.map((s) => (
            <button key={s.id} type="button" onClick={() => addJobs(s.job_ids.map((id) => boot.jobs.find((x) => x.id === id)).filter((x): x is StationJob => !!x).map((j) => ({ id: j.id, name: j.name })))} className="rounded-2xl bg-amber-100 px-4 py-2 text-base font-bold text-amber-900 shadow active:scale-95">{lang === "en" && s.name_en ? s.name_en : s.name}</button>))}</div>}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{(() => {
            const inMo = mo?.jobs ?? [];
            const list = [...inMo.map((j) => ({ id: j.job_id, name: j.job_name })), ...boot.jobs.filter((j) => !inMo.some((x) => x.job_id === j.id)).map((j) => ({ id: j.id, name: j.name }))];
            return list.map((j) => { const sj = boot.jobs.find((x) => x.id === j.id); const on = steps.some((s) => sameJob(s, j)); const l = leftOf(j); return (
              <button key={`${j.id}-${j.name}`} type="button" onClick={() => setSteps((ss) => (on ? ss.filter((s) => !sameJob(s, j)) : [...ss, { ...j, qty: null }]))} className={`flex items-center gap-3 rounded-2xl p-3 text-left shadow active:scale-95 ${on ? "bg-amber-300" : "bg-white"}`}>
                <Icon value={sj?.icon || "i:list-check"} size={36} /><span className="min-w-0"><span className="block truncate text-base font-bold text-slate-800">{sj ? jobName(sj) : j.name}</span>
                {l != null && <span className={`block text-xs ${l > 0 ? "text-amber-800" : "text-emerald-700"}`}>{l > 0 ? t(`เหลือ ${fmt(l)}`, `${fmt(l)} left`) : t("ครบแล้ว", "Complete")}</span>}</span></button>); });
          })()}</div>
          <div className="mt-4 flex gap-2"><input value={newJob} onChange={(e) => setNewJob(e.target.value)} placeholder={t("ไม่มีในรายการ? พิมพ์ชื่องาน", "Not listed? Type the job name")} className="h-12 flex-1 rounded-xl px-4 text-lg" />
            <button type="button" disabled={!newJob.trim()} onClick={() => { addJobs([{ id: null, name: newJob.trim() }]); setNewJob(""); }} className="h-12 rounded-xl bg-amber-300 px-5 text-lg font-bold text-slate-900 disabled:opacity-40">{t("เพิ่ม", "Add")}</button></div>
        </div>
      ) : (
        <>
          <div className="mx-4 mt-3 rounded-2xl bg-white p-3 shadow-lg">
            <ScanInput compact scanGun keepFocus={editStep == null} onScan={(r) => void onScan(r)} placeholder={t("ยิงใบงาน / บาร์โค้ดงาน / บัตรพนักงาน — ลำดับไหนก็ได้", "Scan the sheet / job barcode / staff card — any order")} />
          </div>
          {bar}
          {ready ? (
            <div className="mx-auto max-w-xl px-4 pt-4 pb-10 text-center">
              <div className="rounded-3xl bg-white p-5 shadow-lg">
                <div className="text-lg font-bold text-slate-700">{t("กี่ชิ้น?", "How many?")}{left0 != null && <span className="ml-2 text-sm font-medium text-slate-400">{t(`เหลือ ${fmt(left0)}`, `${fmt(left0)} left`)}</span>}</div>
                <input type="number" inputMode="decimal" min={0} value={qty || ""} onChange={(e) => { setQtyTouched(true); setQty(Math.max(0, Number(e.target.value) || 0)); }} className="w-full text-center text-6xl font-extrabold tabular-nums text-slate-900 focus:outline-none" placeholder="0" />
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {[{ l: "−10", f: (v: number) => v - 10 }, { l: "+10", f: (v: number) => v + 10 }, { l: "×2", f: (v: number) => v * 2 }].map((b) => (
                    <button key={b.l} type="button" onClick={() => { setQtyTouched(true); setQty((v) => Math.max(0, b.f(v))); }} className="h-14 rounded-2xl bg-slate-100 text-xl font-bold text-slate-700 active:scale-95">{b.l}</button>))}
                  <button type="button" disabled={!left0} onClick={() => { setQtyTouched(true); setQty(left0 ?? 0); }} className="h-14 rounded-2xl bg-violet-100 text-lg font-bold text-violet-800 active:scale-95 disabled:opacity-40">{t("ทั้งหมด", "All")}</button>
                </div>
                {steps.length > 1 && (
                  <div className="mt-4 space-y-1.5 text-left">
                    <div className="text-xs text-slate-400">{t("จำนวนเดียวใช้ทุกขั้น · แตะขั้นเพื่อแก้เฉพาะขั้น", "One quantity for every step · tap a step to change just that one")}</div>
                    {steps.map((s, i) => { const l = leftOf(s); const v = qtyOf(s); return (
                      <div key={`${s.id}-${s.name}`} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                        <span className="flex-1 truncate font-semibold text-slate-700">{jobLabel(s)}</span>
                        {editStep === i ? <input autoFocus type="number" inputMode="decimal" min={0} value={v || ""} onChange={(e) => setSteps((ss) => ss.map((x, k) => (k === i ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) } : x)))} onBlur={() => setEditStep(null)} className="h-10 w-24 rounded-lg border border-violet-300 text-center text-lg font-bold tabular-nums" />
                          : <button type="button" onClick={() => setEditStep(i)} className={`h-10 min-w-[5rem] rounded-lg px-3 text-lg font-bold tabular-nums ${s.qty != null ? "bg-amber-100 text-amber-900" : "bg-white text-slate-800 ring-1 ring-slate-200"}`}>{fmt(v)}</button>}
                        {s.qty != null && <button type="button" onClick={() => setSteps((ss) => ss.map((x, k) => (k === i ? { ...x, qty: null } : x)))} aria-label={t("ใช้จำนวนรวม", "Use the shared quantity")} className="text-slate-400"><Icon value="i:arrow-back-up" size={16} /></button>}
                        <button type="button" onClick={() => setSteps((ss) => ss.filter((_, k) => k !== i))} aria-label={t("เอาขั้นนี้ออก", "Remove this step")} className="text-slate-300 hover:text-rose-600"><Icon name="delete" /></button>
                        {l != null && v > l && <span className="text-xs font-semibold text-rose-600">{t("เกิน", "Over")}</span>}
                      </div>); })}
                  </div>
                )}
                {steps.some((s) => { const l = leftOf(s); return l != null && qtyOf(s) > l; }) && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{t("เกินจำนวนที่เหลือ — หัวหน้าจะตรวจอีกครั้ง", "More than what's left — a supervisor will check")}</div>}
                <button type="button" disabled={busy || steps.some((s) => !(qtyOf(s) > 0))} onClick={() => void send()} className="mt-4 h-16 w-full rounded-2xl bg-violet-700 text-2xl font-bold text-white active:scale-[.98] disabled:opacity-40">{busy ? t("กำลังส่ง…", "Sending…") : steps.length > 1 ? t(`ส่ง ${steps.length} ขั้น`, `Send ${steps.length} steps`) : t("ส่ง", "Send")}</button>
              </div>
            </div>
          ) : (
            <div className="mx-auto mt-8 max-w-xl px-4 text-center text-violet-100">
              <div className="text-2xl font-bold text-white">{!mo ? t("สแกนใบงาน", "Scan the job sheet") : !steps.length ? t("สแกนบาร์โค้ดงาน", "Scan the job barcode") : t("สแกนบัตรพนักงาน", "Scan your staff card")}</div>
              <div className="mt-2">{t("ยิงลำดับไหนก็ได้ · งานหลายขั้นยิงต่อกันได้ · ไม่มีบัตร/แผ่น แตะช่องด้านบนเพื่อเลือกเอง", "Any order · scan several jobs for several steps · no card or sheet? tap a box above to pick")}</div>
            </div>
          )}
        </>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-gradient-to-br from-violet-800 via-violet-700 to-fuchsia-700">{children}</div>;
}
