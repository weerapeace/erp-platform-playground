"use client";
/**
 * จุดจ่ายงาน — /station (คอม/แท็บเล็ต/มือถือกลาง เปิดค้าง · ไม่ต้องล็อกอินทีละคน · เจ้าของเลือกแบบ ค 2026-12-11)
 *   4 แตะ: ① สแกนใบงาน (เครื่องยิง/กล้อง) → ② แตะหน้าตัวเอง → ③ แตะงาน (ไม่มี = พิมพ์งานใหม่) → ④ จำนวน (−10 +10 ×2 ทั้งหมด) → ส่ง → กลับหน้าสแกนเอง
 *   ส่งแล้ว = "รอหัวหน้ายืนยัน" (หน้าจ่ายงานเหมา แท็บ รอยืนยัน) · ไม่นับค่าแรงจนยืนยัน · ไม่โชว์ราคา/เงิน
 *   ความปลอดภัย: ลิงก์ /station?k=<โทเคน> จากแอดมิน (เก็บในเครื่องนี้แล้วลบออกจากแถบที่อยู่) · โทเคนบันทึกได้แค่งานรอยืนยัน · แอดมินยกเลิกเครื่องได้ทันที
 *   ส่งผิด = บอกหัวหน้าให้ปัดตก (เครื่องกลางลบเองไม่ได้ โดยตั้งใจ)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { ScanInput } from "@/components/scan-input";
import { PersonAvatar } from "@/components/seat-map";
import { parseScanned } from "@/lib/scan-code";
import type { StationJob, StationMo, StationPerson } from "@/app/api/station/route";

const KEY = "erp-station-key";
type Boot = { station: { name: string }; people: StationPerson[]; departments: { id: string; name: string }[]; jobs: StationJob[] };
type Step = "scan" | "person" | "job" | "qty" | "done";
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const uuid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16).padStart(12, "0")}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`);

export default function StationPage() {
  const t = useT(); const { lang, setLang } = useLang();
  const [token, setToken] = useState<string | null>(null);
  const [boot, setBoot] = useState<Boot | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("scan");
  const [mo, setMo] = useState<StationMo | null>(null);
  const [person, setPerson] = useState<StationPerson | null>(null);
  const [job, setJob] = useState<{ id: string | null; name: string; left: number | null } | null>(null);
  const [qty, setQty] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(""); const [dept, setDept] = useState<string>("");
  const [newJob, setNewJob] = useState("");
  const clientId = useRef(uuid());
  const backTimer = useRef<number | null>(null);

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

  const reset = useCallback(() => {
    if (backTimer.current) window.clearTimeout(backTimer.current);
    setStep("scan"); setMo(null); setPerson(null); setJob(null); setQty(0); setErr(null); setQ(""); setNewJob(""); clientId.current = uuid();
  }, []);
  // ค้างหน้าไหนนานเกิน 2 นาที = กลับหน้าสแกน (คนต่อไปไม่ต้องกดย้อน)
  useEffect(() => { if (step === "scan") return; const id = window.setTimeout(reset, 120_000); return () => window.clearTimeout(id); }, [step, person, job, qty, reset]);

  const onScan = async (raw: string) => {
    setErr(null);
    const p = parseScanned(raw);
    const code = p.kind === "mo" && !p.byId ? p.code.toUpperCase() : /^MO-/i.test(raw.trim()) ? raw.trim().toUpperCase() : null;
    if (!code) { setErr(t("อ่านใบงานไม่ออก — ยิง QR บนใบสั่งผลิต", "Couldn't read that — scan the QR on the production order")); return; }
    try { const m = await call(`/api/station?mo=${encodeURIComponent(code)}`) as StationMo;
      if (m.closed) { setErr(t("ใบนี้ปิดแล้ว", "This order is closed")); return; }
      setMo(m); setStep("person");
    } catch (e) { if ((e as Error).message !== "auth") setErr((e as Error).message); }
  };
  const pickJob = (id: string | null, name: string) => {
    const hit = mo?.jobs.find((j) => (id && j.job_id === id) || j.job_name.trim().toLowerCase() === name.trim().toLowerCase());
    const left = hit ? Math.max(0, hit.need - hit.paid) : null;
    setJob({ id, name, left }); setQty(left && left > 0 ? left : 0); setStep("qty");
  };
  const send = async () => {
    if (!mo || !person || !job || !(qty > 0)) return;
    setBusy(true); setErr(null);
    try {
      await call("/api/station", { method: "POST", body: JSON.stringify({ client_id: clientId.current, mo_no: mo.mo_no, job_id: job.id, job_name: job.name, assignee_id: person.id, qty }) });
      setStep("done"); backTimer.current = window.setTimeout(reset, 3500);
    } catch (e) { if ((e as Error).message !== "auth") setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const people = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (boot?.people ?? []).filter((p) => (!dept || p.department_id === dept) && (!s || [p.name, p.nickname, p.code].some((x) => (x ?? "").toLowerCase().includes(s))));
  }, [boot, q, dept]);
  const jobName = (j: StationJob) => (lang === "en" && j.name_en ? j.name_en : j.name);

  if (fatal) return <Shell><div className="mx-auto mt-24 max-w-lg rounded-2xl bg-white p-8 text-center shadow"><Icon value="i:alert-triangle" size={40} /><div className="mt-3 text-lg font-semibold text-slate-800">{fatal}</div></div></Shell>;
  if (!boot) return <Shell><div className="mt-32 text-center text-xl text-violet-100">{t("กำลังเปิดจุดจ่ายงาน…", "Opening the station…")}</div></Shell>;

  const head = (
    <div className="flex items-center gap-2 px-4 pt-3 text-violet-100">
      <span className="text-sm">{boot.station.name}</span>
      <div className="flex-1" />
      <button type="button" onClick={() => setLang(lang === "en" ? "th" : "en")} className="rounded-full border border-violet-300/40 px-3 py-1 text-sm">{lang === "en" ? "ไทย" : "EN"}</button>
      {step !== "scan" && step !== "done" && <button type="button" onClick={reset} className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium">{t("เริ่มใหม่", "Start over")}</button>}
    </div>
  );
  const moBar = mo && (
    <div className="mx-4 mt-3 flex items-center gap-3 rounded-2xl bg-white p-3 shadow">
      {mo.image_url ? <img src={mo.image_url} alt="" className="h-16 w-16 rounded-xl object-cover" /> : <div className="h-16 w-16 rounded-xl bg-slate-100" />}
      <div className="min-w-0 flex-1"><div className="font-mono text-lg font-bold text-slate-800">{mo.product_sku ?? mo.mo_no}</div><div className="truncate text-sm text-slate-500">{mo.product_name} · {mo.mo_no} · {t(`สั่ง ${fmt(mo.qty)} ชิ้น`, `${fmt(mo.qty)} ordered`)}</div></div>
      {person && <div className="flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2"><PersonAvatar p={person} size={36} /><span className="font-semibold text-violet-800">{person.nickname || person.name}</span></div>}
    </div>
  );
  const steps = (
    <div className="mx-4 mt-3 flex gap-1.5">{(["scan", "person", "job", "qty"] as Step[]).map((s, i) => { const idx = ["scan", "person", "job", "qty", "done"].indexOf(step); return <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= idx ? "bg-amber-300" : "bg-white/20"}`} />; })}</div>
  );

  return (
    <Shell>
      {head}{steps}
      {err && <div className="mx-4 mt-3 rounded-xl bg-rose-100 px-4 py-3 text-base font-medium text-rose-800">{err}</div>}
      {step === "scan" && (
        <div className="mx-auto mt-10 max-w-xl px-4 text-center">
          <div className="text-3xl font-bold text-white">{t("① สแกนใบงาน", "① Scan the job sheet")}</div>
          <div className="mt-2 text-violet-100">{t("ยิง QR บนใบสั่งผลิต หรือกดรูปกล้อง", "Scan the QR on the production order, or tap the camera")}</div>
          <div className="mt-6 rounded-2xl bg-white p-4 text-left shadow-lg"><ScanInput compact scanGun keepFocus onScan={(r) => void onScan(r)} placeholder={t("ยิงใบงาน / พิมพ์เลข MO แล้วกด Enter", "Scan / type the MO number, then Enter")} /></div>
        </div>
      )}
      {step === "person" && (<>{moBar}
        <div className="px-4 pt-4">
          <div className="text-2xl font-bold text-white">{t("② แตะหน้าตัวเอง", "② Tap your face")}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อ / ชื่อเล่น / รหัส", "Search name / nickname / code")} className="h-12 min-w-[14rem] flex-1 rounded-xl px-4 text-lg" />
            <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-12 rounded-xl px-3 text-base"><option value="">{t("ทุกแผนก", "All departments")}</option>{boot.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 pb-8 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {people.map((p) => <button key={p.id} type="button" onClick={() => { setPerson(p); setStep("job"); }} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 shadow active:scale-95">
              <PersonAvatar p={p} size={64} /><span className="w-full truncate text-center text-base font-semibold text-slate-800">{p.nickname || p.name}</span>{p.nickname && <span className="w-full truncate text-center text-[11px] text-slate-400">{p.name}</span>}</button>)}
            {!people.length && <div className="col-span-full py-8 text-center text-violet-100">{t("ไม่พบชื่อ", "No one found")}</div>}
          </div>
        </div></>)}
      {step === "job" && mo && (<>{moBar}
        <div className="px-4 pt-4 pb-8">
          <div className="text-2xl font-bold text-white">{t("③ แตะงานที่จะทำ", "③ Tap the job")}</div>
          {mo.jobs.length > 0 && <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{mo.jobs.map((j) => { const sj = boot.jobs.find((x) => x.id === j.job_id); const left = Math.max(0, j.need - j.paid); return (
            <button key={`${j.job_id}-${j.job_name}`} type="button" onClick={() => pickJob(j.job_id, j.job_name)} className="flex items-center gap-3 rounded-2xl bg-white p-4 text-left shadow active:scale-95">
              <Icon value={sj?.icon || "i:list-check"} size={44} animate="loop" /><span className="min-w-0"><span className="block text-lg font-bold text-slate-800">{sj ? jobName(sj) : j.job_name}</span>
              <span className={`block text-sm ${left > 0 ? "text-amber-700" : "text-emerald-700"}`}>{left > 0 ? t(`เหลือ ${fmt(left)} ชิ้น`, `${fmt(left)} left`) : t("ครบแล้ว", "Complete")}</span></span></button>); })}</div>}
          <div className="mt-4 text-sm font-medium text-violet-100">{t("งานอื่น", "Other jobs")}</div>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{boot.jobs.filter((j) => !mo.jobs.some((x) => x.job_id === j.id)).map((j) => (
            <button key={j.id} type="button" onClick={() => pickJob(j.id, j.name)} className="flex flex-col items-center gap-1 rounded-2xl bg-white/90 p-3 shadow active:scale-95"><Icon value={j.icon || "i:list-check"} size={32} /><span className="text-center text-sm font-semibold text-slate-700">{jobName(j)}</span></button>))}</div>
          <div className="mt-4 flex gap-2"><input value={newJob} onChange={(e) => setNewJob(e.target.value)} placeholder={t("ไม่มีในรายการ? พิมพ์ชื่องาน", "Not listed? Type the job name")} className="h-12 flex-1 rounded-xl px-4 text-lg" />
            <button type="button" disabled={!newJob.trim()} onClick={() => pickJob(null, newJob.trim())} className="h-12 rounded-xl bg-amber-300 px-5 text-lg font-bold text-slate-900 disabled:opacity-40">{t("ใช้งานนี้", "Use it")}</button></div>
        </div></>)}
      {step === "qty" && job && (<>{moBar}
        <div className="mx-auto max-w-xl px-4 pt-6 pb-8 text-center">
          <div className="text-2xl font-bold text-white">{t(`④ ${job.name} กี่ชิ้น?`, `④ How many for ${job.name}?`)}</div>
          {job.left != null && <div className="mt-1 text-violet-100">{t(`ยังเหลือ ${fmt(job.left)} ชิ้น`, `${fmt(job.left)} still left`)}</div>}
          <div className="mt-5 rounded-3xl bg-white p-5 shadow-lg">
            <input type="number" inputMode="decimal" min={0} value={qty || ""} onChange={(e) => setQty(Math.max(0, Number(e.target.value) || 0))} className="w-full text-center text-6xl font-extrabold tabular-nums text-slate-900 focus:outline-none" placeholder="0" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[{ l: "−10", f: (v: number) => v - 10 }, { l: "−1", f: (v: number) => v - 1 }, { l: "+1", f: (v: number) => v + 1 }, { l: "+10", f: (v: number) => v + 10 }, { l: "×2", f: (v: number) => v * 2 }].map((b) => (
                <button key={b.l} type="button" onClick={() => setQty((v) => Math.max(0, b.f(v)))} className="h-14 rounded-2xl bg-slate-100 text-xl font-bold text-slate-700 active:scale-95">{b.l}</button>))}
              <button type="button" disabled={!job.left} onClick={() => setQty(job.left ?? 0)} className="h-14 rounded-2xl bg-violet-100 text-lg font-bold text-violet-800 active:scale-95 disabled:opacity-40">{t("ทั้งหมด", "All")}</button>
            </div>
            {job.left != null && qty > job.left && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{t("เกินจำนวนที่เหลือ — หัวหน้าจะตรวจอีกครั้ง", "More than what's left — a supervisor will check")}</div>}
            <button type="button" disabled={busy || !(qty > 0)} onClick={() => void send()} className="mt-4 h-16 w-full rounded-2xl bg-violet-700 text-2xl font-bold text-white active:scale-[.98] disabled:opacity-40">{busy ? t("กำลังส่ง…", "Sending…") : t("ส่ง", "Send")}</button>
          </div>
          <button type="button" onClick={() => setStep("job")} className="mt-3 text-violet-100 underline">{t("← เปลี่ยนงาน", "← Change job")}</button>
        </div></>)}
      {step === "done" && (
        <div className="mx-auto mt-16 max-w-lg px-4 text-center">
          <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-emerald-400 text-white shadow-lg"><Icon value="i:check" size={64} /></div>
          <div className="mt-5 text-3xl font-bold text-white">{t("ส่งแล้ว", "Sent")}</div>
          <div className="mt-2 text-lg text-violet-100">{person?.nickname || person?.name} · {job?.name} · {fmt(qty)} {t("ชิ้น", "pcs")}</div>
          <div className="mt-1 text-violet-200">{t("รอหัวหน้ายืนยัน · ส่งผิดบอกหัวหน้าได้", "Waiting for supervisor · tell them if it's wrong")}</div>
          <button type="button" onClick={reset} className="mt-6 h-14 rounded-2xl bg-white px-8 text-xl font-bold text-violet-800">{t("คนต่อไป", "Next person")}</button>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-gradient-to-br from-violet-800 via-violet-700 to-fuchsia-700">{children}</div>;
}
