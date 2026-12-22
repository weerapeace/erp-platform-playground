"use client";
/**
 * ✂️ โหมดลูกค้าวางผ้า — หน้าที่ลูกค้าเห็น (/lay/<slug>) · เจ้าของเลือก 2026-12-10
 *   ใส่รหัส (ใช้ครั้งเดียว) → เข้าแล้วเห็นแค่ 2 แท็บ: อัลบั้มผ้า · แผนวาง  (ไม่มีเมนู/ลิงก์ไปหน้าอื่นของ ERP)
 *   รหัสหมดอายุ/ลิงก์ปิด → หน้าแจ้ง + ปุ่ม "ขอรหัสใหม่" (แจ้งพนักงานทางกระดิ่ง)
 *   ผ้า: เพิ่ม/แก้/ลบ (ถังขยะ ย้อนกลับได้) ด้วยป๊อปผ้าตัวเดียวกับพนักงาน (ถ่ายรูป + จิ้ม 4 มุมดัดตรง + ขนาดจริง)
 *   API /api/lay/<slug>/* (คุกกี้ลิงก์) · กติกา lib/fabric-lay-customer.ts
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { LangToggle, useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ERPModal } from "@/components/modal";
import { BAG_COLORS, FABRIC_TONES, MAX_BAGS, fabricTone, newId, sizeTabs, type FabricTone, type LayBag, type LayHardware, type LaySize } from "@/lib/fabric-lay";
import { FabricModal } from "./fabric-modal";
import { PlanEditor } from "./plan-editor";
import { HardwareEditor, avgImageColor } from "./fill-editor";
import type { TourPage } from "@/lib/fabric-lay-customer";
import { api, bagImgUrl, imgUrl, sizeText, thaiDate, type Fabric, type FabricRow, type PlanRow } from "./shared";

type OutInfo = { state: "off" | "expired" | "login"; label: string; renew_requested: boolean; locked_until: string | null };
type InInfo = { state: "in"; label: string; label_en: string | null; expires_at: string; ai_quota: number; ai_used: number; pattern_count: number; tour?: TourPage[] };
type Info = OutInfo | InInfo;

export function CustomerLayPage({ slug }: { slug: string }) {
  const t = useT();
  const base = `/api/lay/${slug}`;
  const [info, setInfo] = useState<Info | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(base, { credentials: "same-origin", cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMissing(j.error || t("ไม่พบลิงก์นี้", "Link not found")); return; }
      setInfo(j.data as Info);
    } catch { setMissing(t("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect, please try again")); }
  }, [base, t]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2">
          <Icon value="i:scissors" className="text-indigo-600" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{t("วางแบบกระเป๋าบนผ้า", "Bag layout on fabric")}</div>
            {info && <div className="truncate text-xs text-slate-500">{info.state === "in" ? t(info.label, info.label_en || info.label) : info.label}</div>}
          </div>
          <LangToggle />
        </div>
      </header>
      {missing ? <Centered icon="i:link" title={missing} />
        : !info ? <div className="p-8"><LoadingState /></div>
        : info.state === "login" ? <CodeGate base={base} info={info} onIn={() => void load()} />
        : info.state === "in" ? <Inside base={base} info={info} onOut={() => void load()} />
        : <Expired base={base} info={info} />}
    </div>
  );
}

function Centered({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto mt-10 max-w-sm px-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600"><Icon value={icon} size={22} /></div>
        <h1 className="text-base font-semibold text-slate-900">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function CodeGate({ base, info, onIn }: { base: string; info: OutInfo; onIn: () => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(info.locked_until ? t("ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่", "Too many wrong tries — wait a moment") : "");
  const submit = async () => {
    const c = code.trim();
    if (c.length < 4) { setErr(t("ใส่รหัสที่ได้จากพนักงาน", "Enter the code you received")); return; }
    setBusy(true); setErr("");
    try {
      const r = await fetch(base, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) { setErr(j.error || t("เข้าใช้งานไม่สำเร็จ", "Sign-in failed")); setCode(""); }
      else onIn();
    } catch { setErr(t("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect, please try again")); }
    setBusy(false);
  };
  return (
    <Centered icon="i:lock" title={t("ใส่รหัสเข้าใช้งาน", "Enter your access code")}>
      <p className="mt-1 text-sm text-slate-500">{t(`สำหรับ ${info.label} · รหัสใช้ได้ครั้งเดียว เครื่องนี้จะจำไว้จนรหัสหมดอายุ`, `For ${info.label} · the code works once; this device stays signed in until it expires`)}</p>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
        inputMode="text" autoComplete="one-time-code" autoFocus placeholder="••••••"
        className="mt-4 h-14 w-full rounded-xl border border-slate-300 text-center font-mono text-2xl tracking-[0.4em] focus:border-indigo-500 focus:outline-none" />
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <button type="button" onClick={() => void submit()} disabled={busy} className="mt-4 h-11 w-full rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? t("กำลังตรวจ…", "Checking…") : t("เข้าใช้งาน", "Continue")}</button>
      <RenewButton base={base} requested={info.renew_requested} quiet />
    </Centered>
  );
}

function Expired({ base, info }: { base: string; info: OutInfo }) {
  const t = useT();
  return (
    <Centered icon={info.state === "off" ? "i:lock" : "i:clock"} title={info.state === "off" ? t("ลิงก์นี้ถูกปิดแล้ว", "This link has been closed") : t("รหัสหมดอายุแล้ว", "Your code has expired")}>
      <p className="mt-1 text-sm text-slate-500">{info.state === "off"
        ? t("ติดต่อพนักงานทาง LINE เพื่อขอลิงก์ใหม่", "Contact our staff on LINE for a new link")
        : t("ขอรหัสใหม่ได้เลย — ผ้าและแผนที่ทำไว้ยังอยู่ครบ", "Ask for a new code — your fabrics and plans are kept")}</p>
      {info.state === "expired" && <RenewButton base={base} requested={info.renew_requested} />}
    </Centered>
  );
}

function RenewButton({ base, requested, quiet }: { base: string; requested: boolean; quiet?: boolean }) {
  const t = useT();
  const [sent, setSent] = useState(requested);
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true);
    try { const r = await fetch(`${base}/renew`, { method: "POST", credentials: "same-origin" }); if (r.ok) setSent(true); } catch { /* เงียบ */ }
    setBusy(false);
  };
  if (sent) return <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{t("ส่งคำขอแล้ว — พนักงานจะส่งรหัสใหม่ให้ทาง LINE", "Request sent — staff will send a new code on LINE")}</p>;
  return quiet
    ? <button type="button" onClick={() => void ask()} disabled={busy} className="mt-3 text-sm text-indigo-700 hover:underline disabled:opacity-50">{t("รหัสใช้ไม่ได้? ขอรหัสใหม่ทาง LINE", "Code not working? Ask for a new one")}</button>
    : <button type="button" onClick={() => void ask()} disabled={busy} className="mt-4 h-11 w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{t("ขอรหัสใหม่ทาง LINE", "Ask for a new code on LINE")}</button>;
}

type Tab = "fabrics" | "plans";
const TOUR_KEY = "lay_tour_v1";
function Inside({ base, info, onOut }: { base: string; info: InInfo; onOut: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("fabrics");
  const [open, setOpen] = useState<{ id: string; auto: boolean } | null>(null);
  const [tour, setTour] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem(TOUR_KEY)) setTour(true); } catch { /* ไม่มีที่เก็บ */ } }, []);
  const closeTour = () => { setTour(false); try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* ไม่มีที่เก็บ */ } };
  const out = async () => { await fetch(base, { method: "DELETE", credentials: "same-origin" }).catch(() => null); onOut(); };
  const tabs: { key: Tab; th: string; en: string; icon: string }[] = [
    { key: "fabrics", th: "อัลบั้มผ้า", en: "My fabrics", icon: "i:photo" },
    { key: "plans", th: "แผนวาง", en: "Layout plans", icon: "i:layout-board" },
  ];
  // เจ้าของเลือก 2026-12-22 (แบบ A): เปิดแผน = เต็มจอทั้งหน้า (ทับหัวเว็บลูกค้า) · ย้อนกลับ = กลับแท็บที่กดมา (อัลบั้มผ้า/แผนวาง)
  //   แถบเขียววิธีใช้ → ปุ่ม (?) เปิดทัวร์เดิม · สลับภาษาย้ายมาไว้แถบบนของแผน
  if (open) return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-slate-50">
      <PlanEditor id={open.id} customer={{
        apiBase: base, uploadUrl: `${base}/upload`, autoPlace: open.auto, onBack: () => setOpen(null),
        backLabel: tab === "fabrics" ? t("อัลบั้มผ้า", "My fabrics") : t("แผนวาง", "Layout plans"),
        tools: <>
          <button type="button" onClick={() => setTour(true)} title={t("วิธีใช้", "How it works")} aria-label={t("วิธีใช้", "How it works")} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-indigo-600 hover:bg-indigo-50"><Icon value="i:help-circle" size={20} /></button>
          <LangToggle />
        </>,
      }} />
      <TourModal open={tour} onClose={closeTour} pages={info.tour ?? []} />
    </div>
  );
  return (
    <div className="mx-auto max-w-6xl space-y-3 px-3 pb-24 pt-3 md:pb-6">
      <div className="hidden items-center gap-1 border-b border-slate-200 md:flex">
        {tabs.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === x.key ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}><Icon value={x.icon} /> {t(x.th, x.en)}</button>
        ))}
        <span className="flex-1" />
        <button type="button" onClick={() => setTour(true)} className="h-8 rounded-lg px-2 text-xs text-indigo-700 hover:bg-indigo-50">{t("วิธีใช้", "How it works")}</button>
        <span className="text-xs text-slate-500">{t(`ใช้ได้ถึง ${thaiDate(info.expires_at)}`, `Valid until ${thaiDate(info.expires_at)}`)}</span>
        <button type="button" onClick={() => void out()} className="ml-2 h-8 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-100">{t("ออกจากระบบ", "Sign out")}</button>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 md:hidden">
        <span>{t(`ใช้ได้ถึง ${thaiDate(info.expires_at)}`, `Valid until ${thaiDate(info.expires_at)}`)}</span>
        <span className="flex gap-1">
          <button type="button" onClick={() => setTour(true)} className="h-7 rounded-lg px-2 text-indigo-700">{t("วิธีใช้", "Help")}</button>
          <button type="button" onClick={() => void out()} className="h-7 rounded-lg px-2 hover:bg-slate-100">{t("ออกจากระบบ", "Sign out")}</button>
        </span>
      </div>
      {tab === "fabrics" ? <CustomerAlbum base={base} onExpired={onOut} onOpen={(id, auto) => setOpen({ id, auto })} onPlans={() => setTab("plans")} /> : <CustomerPlans base={base} onExpired={onOut} onOpen={(id, auto) => setOpen({ id, auto })} onAddFabric={() => setTab("fabrics")} />}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 border-t border-slate-200 bg-white md:hidden">
        {tabs.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)} className={`flex flex-col items-center gap-0.5 py-2 text-xs ${tab === x.key ? "font-semibold text-indigo-700" : "text-slate-500"}`}><Icon value={x.icon} size={20} /> {t(x.th, x.en)}</button>
        ))}
      </nav>
      <TourModal open={tour} onClose={closeTour} pages={info.tour ?? []} />
    </div>
  );
}

const STEPS = [
  { th: "เลือกผ้า", en: "Fabric" }, { th: "เลือกกระเป๋า", en: "Bags" }, { th: "จัดวาง", en: "Layout" },
];
function StepDots({ at }: { at: number }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1">
      {STEPS.map((s, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <span className="h-px w-3 bg-current opacity-30" />}
          <span className={`inline-flex h-5 items-center gap-1 rounded-full px-1.5 text-[11px] ${i + 1 === at ? "bg-indigo-600 font-semibold text-white" : i + 1 < at ? "bg-emerald-100 text-emerald-800" : "bg-white text-slate-500 ring-1 ring-slate-200"}`}>{i + 1 < at ? <Icon value="i:check" size={11} /> : i + 1} <span className="hidden sm:inline">{t(s.th, s.en)}</span></span>
        </span>
      ))}
    </span>
  );
}

/** ป๊อปสอนใช้ครั้งแรก (จำในเครื่อง · เปิดใหม่ได้จากปุ่ม "วิธีใช้") — ขนาดปกติ ไม่เต็มจอ
 *  หน้า/ข้อความ/รูป ตั้งที่แท็บลิงก์ลูกค้า → รูปวิธีใช้ (ยังไม่อัปรูป = กรอบบอกว่าต้องใช้รูปอะไร) */
export function TourModal({ open, onClose, pages }: { open: boolean; onClose: () => void; pages: TourPage[] }) {
  const t = useT();
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  if (!pages.length) return null;
  const p = pages[Math.min(i, pages.length - 1)];
  const src = imgUrl(p.image, 1200);
  return (
    <ERPModal open={open} onClose={onClose} size="md" defaultExpanded={false} title={t("วิธีใช้งาน", "How it works")}
      footer={<div className="flex w-full items-center justify-between gap-2">
        <span className="flex gap-1">{pages.map((_, k) => <button key={k} type="button" aria-label={String(k + 1)} onClick={() => setI(k)} className={`h-1.5 w-5 rounded-full ${k === i ? "bg-indigo-600" : "bg-slate-200"}`} />)}</span>
        <span className="flex items-center gap-2">
          <span className="text-xs text-slate-400">{i + 1}/{pages.length}</span>
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ย้อน", "Back")}</button>}
          <button type="button" onClick={() => (i < pages.length - 1 ? setI(i + 1) : onClose())} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">{i < pages.length - 1 ? t("ถัดไป", "Next") : t("เริ่มใช้งาน", "Get started")}</button>
        </span>
      </div>}>
      <div className="space-y-3 py-1">
        {src
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={src} alt="" className="aspect-[16/10] w-full rounded-xl bg-slate-100 object-contain" />
          : <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 text-center text-slate-500">
              <Icon value="i:photo" size={28} />
              <span className="text-sm">{t("รูปประกอบกำลังมา", "Picture coming soon")}</span>
            </div>}
        <div>
          <h3 className="text-base font-semibold text-slate-900">{t(p.th, p.en || p.th)}</h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{t(p.bth, p.ben || p.bth)}</p>
        </div>
      </div>
    </ERPModal>
  );
}

/** สีเฉลี่ยของรูปผ้า (จำในหน้า) — ไว้กรองโทนสี */
const toneCache = new Map<string, FabricTone | null>();
function useFabricTones(rows: FabricRow[] | null) {
  const [, bump] = useState(0);
  useEffect(() => {
    let off = false;
    const todo = (rows ?? []).filter((r) => r.image_key && !toneCache.has(r.image_key));
    void (async () => {
      for (const r of todo) {
        if (off) return;
        const hex = await avgImageColor(imgUrl(r.image_key, 200) ?? "", undefined);
        toneCache.set(r.image_key!, fabricTone(hex));
      }
      if (!off && todo.length) bump((n) => n + 1);
    })();
    return () => { off = true; };
  }, [rows]);
  return (key: string | null) => (key ? toneCache.get(key) ?? null : null);
}

/** อัลบั้มผ้า (หน้าแรกของลูกค้า): กดรูป = สร้างแผนด้วยผ้านี้ทันที (ไปเลือกกระเป๋า) · ค้นหา + กรองโทนสี · ป้าย "ใช้แล้ว" (เจ้าของขอ 2026-12-12) */
function CustomerAlbum({ base, onExpired, onOpen, onPlans }: { base: string; onExpired: () => void; onOpen: (id: string, auto: boolean) => void; onPlans: () => void }) {
  const t = useT();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<FabricRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<Fabric | null | "new">(null);
  const [q, setQ] = useState("");
  const [tone, setTone] = useState<FabricTone | null>(null);
  const [plans, setPlans] = useState<PlanCard[]>([]);
  const [usedPick, setUsedPick] = useState<FabricRow | null>(null);
  const [wizFabric, setWizFabric] = useState<FabricRow | null>(null);
  const toneOf = useFabricTones(rows);
  useEffect(() => { void api<PlanCard[]>(`${base}/plans`).then(setPlans, () => setPlans([])); }, [base]);
  const plansOf = useMemo(() => {
    const m = new Map<string, PlanCard[]>();
    for (const p of plans) { const k = p.fabric?.id ?? p.fabric_id; if (k) m.set(k, [...(m.get(k) ?? []), p]); }
    return m;
  }, [plans]);
  const ready = (f: FabricRow) => !!f.image_key && !!f.width_cm;
  const startPlan = (r: FabricRow) => {
    if (!ready(r)) { toast.warning(t("ผ้านี้ยังไม่มีรูปหรือขนาด — กด “แก้” ใส่ขนาดก่อน", "This fabric has no photo or size yet — press “Edit” first")); return; }
    if (plansOf.get(r.id)?.length) setUsedPick(r); else setWizFabric(r);
  };
  const shown = (rows ?? []).filter((r) => {
    const s = q.trim().toLowerCase();
    if (s && !`${r.name} ${r.code ?? ""} ${r.note ?? ""}`.toLowerCase().includes(s)) return false;
    return !tone || toneOf(r.image_key) === tone;
  });
  const tonesHere = FABRIC_TONES.filter((x) => (rows ?? []).some((r) => toneOf(r.image_key) === x.key));
  const call = useCallback(async <T,>(url: string, init?: RequestInit & { json?: unknown }) => {
    try { return await api<T>(url, init); }
    catch (e) { if (e instanceof Error && /หมดเวลาใช้งาน/.test(e.message)) onExpired(); throw e; }
  }, [onExpired]);
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await call<FabricRow[]>(`${base}/fabrics${trash ? "?trash=1" : ""}`)); }
    catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [base, trash, call, t]);
  useEffect(() => { void load(); }, [load]);

  const openEdit = async (r: FabricRow) => { try { setEdit(await call<Fabric>(`${base}/fabrics/${r.id}`)); } catch (e) { toast.error(e instanceof Error ? e.message : t("เปิดไม่สำเร็จ", "Failed to open")); } };
  const archive = async (r: FabricRow) => {
    try {
      await call(`${base}/fabrics/${r.id}`, { method: "DELETE" });
      setRows((c) => c?.filter((x) => x.id !== r.id) ?? c);
      toast.undo(t(`ลบ “${r.name}” แล้ว`, `Deleted “${r.name}”`), async () => {
        try { await call(`${base}/fabrics/${r.id}`, { method: "PATCH", json: { is_active: true } }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
  };
  const restore = async (r: FabricRow) => {
    try { await call(`${base}/fabrics/${r.id}`, { method: "PATCH", json: { is_active: true } }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Restore failed")); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-base font-semibold text-slate-900">{trash ? t("ผ้าที่ลบไว้", "Deleted fabrics") : t("อัลบั้มผ้า", "My fabrics")}</h2>
        <button type="button" onClick={() => setTrash((x) => !x)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="trash" /> {trash ? t("กลับ", "Back") : t("ที่ลบไว้", "Deleted")}</button>
        {!trash && plans.length > 0 && <button type="button" onClick={onPlans} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:layout-board" /> {t(`แผนของฉัน (${plans.length})`, `My plans (${plans.length})`)}</button>}
        {!trash && <button type="button" onClick={() => setEdit("new")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon value="i:camera" /> {t("เพิ่มผ้า", "Add fabric")}</button>}
      </div>
      {!trash && (rows?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon value="i:search" size={16} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาชื่อผ้า…", "Search fabrics…")} aria-label={t("ค้นหาชื่อผ้า", "Search fabrics")} className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2 text-sm focus:border-indigo-400 focus:outline-none" />
          </label>
          {tonesHere.length > 1 && <span className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={() => setTone(null)} className={`h-8 rounded-full px-3 text-xs ${!tone ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{t("ทุกโทน", "All tones")}</button>
            {tonesHere.map((x) => (
              <button key={x.key} type="button" onClick={() => setTone(tone === x.key ? null : x.key)} aria-pressed={tone === x.key}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs ${tone === x.key ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: x.hex }} />{t(x.th, x.en)}
              </button>
            ))}
          </span>}
        </div>
      )}
      {!trash && (rows?.length ?? 0) > 0 && <p className="text-xs text-slate-500">{t("กดรูปผ้า = สร้างแผนวางด้วยผ้านั้นทันที", "Tap a fabric photo to start a layout plan with it")}</p>}
      {err ? <ErrorState title={err} onRetry={() => void load()} />
        : rows === null ? <LoadingState />
        : rows.length === 0 ? <EmptyState title={trash ? t("ไม่มีผ้าที่ลบไว้", "Nothing deleted") : t("ยังไม่มีผ้า — กด “เพิ่มผ้า” แล้วถ่ายรูปผ้าจากด้านบน", "No fabrics yet — press “Add fabric” and photograph it from above")} />
        : !shown.length ? <EmptyState title={t("ไม่เจอผ้าที่ตรง — ลองเปลี่ยนคำค้นหรือโทนสี", "No matching fabrics — try another search or tone")} />
        : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((r) => (
              <div key={r.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <button type="button" onClick={() => (trash ? undefined : startPlan(r))} title={trash ? undefined : t("สร้างแผนวางด้วยผ้านี้", "Start a plan with this fabric")} className="relative block aspect-square w-full bg-slate-100">
                  {!trash && (plansOf.get(r.id)?.length ?? 0) > 0 && <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white shadow">{t(`ใช้แล้ว ${plansOf.get(r.id)!.length} แผน`, `Used in ${plansOf.get(r.id)!.length}`)}</span>}
                  {r.image_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={imgUrl(r.image_key, 600) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
                    : <span className="flex h-full items-center justify-center text-slate-300"><Icon value="i:photo" size={28} /></span>}
                </button>
                <div className="space-y-1 p-2">
                  <div className="truncate text-sm font-medium text-slate-900">{r.name}</div>
                  <div className="text-xs text-slate-500">{sizeText(r.width_cm, r.height_cm)}</div>
                  {r.shared && <span className="inline-block rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">{t("ร้านถ่ายให้", "From the shop")}</span>}
                  {r.note && <div className="line-clamp-2 rounded-md bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">{r.note}</div>}
                  <div className="flex gap-1 pt-1">
                    {r.shared ? <span className="text-[11px] text-slate-400">{t("ใช้วางแผนได้ · แก้/ลบไม่ได้", "Use in plans · can't edit")}</span>
                      : trash
                      ? <button type="button" onClick={() => void restore(r)} className="h-8 flex-1 rounded-lg bg-emerald-50 text-xs font-medium text-emerald-700 hover:bg-emerald-100">{t("กู้คืน", "Restore")}</button>
                      : <>
                          <button type="button" onClick={() => void openEdit(r)} className="h-8 flex-1 rounded-lg border border-slate-200 text-xs hover:bg-slate-50"><Icon name="edit" /> {t("แก้", "Edit")}</button>
                          <button type="button" onClick={() => void archive(r)} aria-label={t("ลบ", "Delete")} className="h-8 w-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>
                        </>}
                  </div>
                </div>
              </div>
            ))}
          </div>}
      <FabricModal open={edit !== null} fabric={edit === "new" ? null : edit} simple endpoint={`${base}/fabrics`} uploadUrl={`${base}/upload`}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />
      <ERPModal open={!!usedPick} onClose={() => setUsedPick(null)} size="sm" title={t("ผ้านี้มีแผนอยู่แล้ว", "This fabric already has plans")}
        description={t("เปิดแผนเดิมต่อ หรือสร้างแผนใหม่ด้วยผ้านี้", "Continue an existing plan or start a new one with this fabric")}
        footer={<div className="flex w-full justify-end"><button type="button" onClick={() => { const f = usedPick; setUsedPick(null); setWizFabric(f); }} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">{t("สร้างแผนใหม่", "New plan")}</button></div>}>
        <div className="space-y-1.5">
          {(usedPick ? plansOf.get(usedPick.id) ?? [] : []).map((p) => (
            <button key={p.id} type="button" onClick={() => { setUsedPick(null); onOpen(p.id, false); }} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50">
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              <span className="text-xs text-slate-500">{(p.bags ?? []).length} {t("ใบ", "bags")}</span>
              <span className="text-xs text-indigo-700">{t("เปิด", "Open")}</span>
            </button>
          ))}
        </div>
      </ERPModal>
      <PlanWizard open={!!wizFabric} fabric0={wizFabric} base={base} onClose={() => setWizFabric(null)} onAddFabric={() => setWizFabric(null)}
        onCreated={(id) => { setWizFabric(null); onOpen(id, true); }} />
    </div>
  );
}

type PlanCard = PlanRow & { fabric: { id: string; name: string; image_key: string | null; width_cm: number | null; height_cm: number | null } | null };
function CustomerPlans({ base, onExpired, onOpen, onAddFabric }: { base: string; onExpired: () => void; onOpen: (id: string, auto: boolean) => void; onAddFabric: () => void }) {
  const t = useT();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<PlanCard[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(false);
  const call = useCallback(async <T,>(url: string, init?: RequestInit & { json?: unknown }) => {
    try { return await api<T>(url, init); }
    catch (e) { if (e instanceof Error && /หมดเวลาใช้งาน/.test(e.message)) onExpired(); throw e; }
  }, [onExpired]);
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await call<PlanCard[]>(`${base}/plans${trash ? "?trash=1" : ""}`)); }
    catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [base, trash, call, t]);
  useEffect(() => { void load(); }, [load]);
  const archive = async (r: PlanCard) => {
    try {
      await call(`${base}/plans/${r.id}`, { method: "DELETE" });
      setRows((c) => c?.filter((x) => x.id !== r.id) ?? c);
      toast.undo(t(`ลบแผน “${r.name}” แล้ว`, `Deleted plan “${r.name}”`), async () => {
        try { await call(`${base}/plans/${r.id}`, { method: "PATCH", json: { is_active: true } }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
  };
  const restore = async (r: PlanCard) => {
    try { await call(`${base}/plans/${r.id}`, { method: "PATCH", json: { is_active: true } }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Restore failed")); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-base font-semibold text-slate-900">{trash ? t("แผนที่ลบไว้", "Deleted plans") : t("แผนของฉัน", "My plans")}</h2>
        <button type="button" onClick={() => setTrash((x) => !x)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="trash" /> {trash ? t("กลับ", "Back") : t("ที่ลบไว้", "Deleted")}</button>
        {!trash && <button type="button" onClick={() => setWizard(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon name="add" /> {t("สร้างแผนใหม่", "New plan")}</button>}
      </div>
      {err ? <ErrorState title={err} onRetry={() => void load()} />
        : rows === null ? <LoadingState />
        : rows.length === 0 ? <EmptyState title={trash ? t("ไม่มีแผนที่ลบไว้", "Nothing deleted") : t("ยังไม่มีแผน — กด “สร้างแผนใหม่” แล้วทำตาม 4 ขั้น", "No plans yet — press “New plan” and follow 4 steps")} />
        : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => (
              <div key={r.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-2">
                <button type="button" onClick={() => (trash ? undefined : onOpen(r.id, false))} className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  {r.bags?.find((b) => b.snap3d)
                    // รูปกระเป๋า 3D ที่เก็บไว้ (ป๊อป 3D) มาก่อนรูปผ้า — เห็นภาพรวมก่อนเปิด
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={bagImgUrl(r.bags.find((b) => b.snap3d)!.snap3d, 300) ?? ""} alt="" className="h-full w-full object-contain" loading="lazy" />
                    : r.fabric?.image_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={imgUrl(r.fabric.image_key, 300) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
                    : <span className="flex h-full items-center justify-center text-slate-300"><Icon value="i:layout-board" size={24} /></span>}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">{r.name}</div>
                  <div className="truncate text-xs text-slate-500">{r.fabric?.name ?? "—"} · {t(`กระเป๋า ${r.bags?.length ?? 0} ใบ`, `${r.bags?.length ?? 0} bags`)}</div>
                  <div className="text-[11px] text-slate-400">{thaiDate(r.updated_at)}{r.cut_done_at ? ` · ${t("ตัดผ้าแล้ว", "Cut")}` : ""}</div>
                  <div className="mt-1.5 flex gap-1">
                    {trash
                      ? <button type="button" onClick={() => void restore(r)} className="h-8 flex-1 rounded-lg bg-emerald-50 text-xs font-medium text-emerald-700 hover:bg-emerald-100">{t("กู้คืน", "Restore")}</button>
                      : <>
                          <button type="button" onClick={() => onOpen(r.id, false)} className="h-8 flex-1 rounded-lg bg-indigo-50 text-xs font-medium text-indigo-700 hover:bg-indigo-100">{t("เปิด", "Open")}</button>
                          <button type="button" onClick={() => void archive(r)} aria-label={t("ลบ", "Delete")} className="h-8 w-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" /></button>
                        </>}
                  </div>
                </div>
              </div>
            ))}
          </div>}
      <PlanWizard open={wizard} base={base} onClose={() => setWizard(false)} onAddFabric={() => { setWizard(false); onAddFabric(); }}
        onCreated={(id) => { setWizard(false); onOpen(id, true); }} />
    </div>
  );
}

type PatternLite = { id: string; code: string; name: string; bag_image: string | null; piece_count: number; sizes: LaySize[] | null };
/** ตัวช่วยสร้างแผน: ขั้น 1 เลือกผ้า → ขั้น 2 เลือกกระเป๋า + จำนวน + สีอะไหล่ → สร้าง (ขั้น 3 จัดวางให้เองในกระดาน · ขั้น 4 ให้ AI) */
function PlanWizard({ open, base, onClose, onCreated, onAddFabric, fabric0 }: { open: boolean; base: string; onClose: () => void; onCreated: (id: string) => void; onAddFabric: () => void; /** กดรูปผ้าในอัลบั้มมา = เริ่มขั้น 2 เลย */ fabric0?: FabricRow | null }) {
  const t = useT();
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [fabrics, setFabrics] = useState<FabricRow[] | null>(null);
  const [pats, setPats] = useState<PatternLite[] | null>(null);
  const [fabric, setFabric] = useState<FabricRow | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [hw, setHw] = useState<LayHardware | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setStep(fabric0 ? 2 : 1); setFabric(fabric0 ?? null); setQty({}); setHw(null); setName(fabric0 ? `${t("แผน", "Plan")} ${fabric0.name}` : ""); setFabrics(null); setPats(null);
    void api<FabricRow[]>(`${base}/fabrics`).then(setFabrics, () => setFabrics([]));
    void api<PatternLite[]>(`${base}/patterns`).then(setPats, () => setPats([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, base]);
  const lines = (pats ?? []).flatMap((p) => sizeTabs(p.sizes).map((sz) => ({ p, size: sz.key, k: `${p.id}|${sz.key}`, label: (p.sizes?.length ?? 0) > 1 ? sz.label : null })));
  const total = Object.values(qty).reduce((a, b) => a + b, 0);
  const bump = (k: string, d: number) => setQty((m) => ({ ...m, [k]: Math.max(0, Math.min(MAX_BAGS, (m[k] ?? 0) + d)) }));
  const ready = (f: FabricRow) => !!f.image_key && !!f.width_cm;

  const create = async () => {
    if (!fabric || !total) return;
    setBusy(true);
    try {
      const bags: LayBag[] = [];
      for (const l of lines) for (let n = 0; n < (qty[l.k] ?? 0) && bags.length < MAX_BAGS; n++) {
        const b: LayBag = { key: newId("b"), pattern_id: l.p.id, label: `${t("ใบที่", "Bag")} ${bags.length + 1}${l.label ? ` · ${l.label}` : ""}`, color: BAG_COLORS[bags.length % BAG_COLORS.length] };
        if (l.size) b.size = l.size;
        if (hw) b.hardware = hw;
        bags.push(b);
      }
      const plan = await api<{ id: string }>(`${base}/plans`, { json: { name: name.trim() || `${t("แผน", "Plan")} ${fabric.name}`, fabric_id: fabric.id, bags } });
      onCreated(plan.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("สร้างแผนไม่สำเร็จ", "Failed to create the plan")); }
    setBusy(false);
  };

  return (
    <ERPModal open={open} onClose={onClose} size="lg" defaultExpanded={false} loading={busy} hasUnsavedChanges={!!fabric || total > 0} title={t("สร้างแผนใหม่", "New plan")}
      footer={<div className="flex w-full items-center justify-between gap-2">
        <StepDots at={step} />
        <span className="flex gap-2">
          {step === 2 && <button type="button" onClick={() => setStep(1)} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ย้อน", "Back")}</button>}
          {step === 1
            ? <button type="button" disabled={!fabric} onClick={() => { setStep(2); if (fabric && !name) setName(`${t("แผน", "Plan")} ${fabric.name}`); }} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">{t("ถัดไป", "Next")}</button>
            : <button type="button" disabled={!total || busy} onClick={() => void create()} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">{t(`สร้าง + จัดวางให้ (${total} ใบ)`, `Create + lay out (${total})`)}</button>}
        </span>
      </div>}>
      {step === 1 ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">{t("ขั้น 1 — เลือกผ้าที่จะใช้", "Step 1 — choose the fabric")}</p>
          {fabrics === null ? <LoadingState />
            : fabrics.length === 0 ? <EmptyState title={t("ยังไม่มีผ้าในอัลบั้ม", "No fabrics yet")} hint={t("เพิ่มผ้าก่อน แล้วค่อยกลับมาสร้างแผน", "Add a fabric first, then come back")} action={{ label: t("ไปเพิ่มผ้า", "Add fabric"), onClick: onAddFabric }} />
            : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {fabrics.map((f) => (
                  <button key={f.id} type="button" disabled={!ready(f)} onClick={() => setFabric(f)} className={`overflow-hidden rounded-xl border-2 text-left disabled:opacity-50 ${fabric?.id === f.id ? "border-indigo-600" : "border-transparent ring-1 ring-slate-200"}`}>
                    <div className="aspect-square bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {f.image_key && <img src={imgUrl(f.image_key, 400) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />}
                    </div>
                    <div className="p-1.5"><div className="truncate text-xs font-medium">{f.name}</div><div className="text-[11px] text-slate-500">{ready(f) ? sizeText(f.width_cm, f.height_cm) : t("ยังไม่ใส่ขนาด", "No size yet")}</div></div>
                  </button>
                ))}
              </div>}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">{t("ขั้น 2 — เลือกแบบกระเป๋าและจำนวนใบ (ผ้า: ", "Step 2 — choose bag styles and how many (fabric: ")}<b>{fabric?.name}</b>)</p>
          {pats === null ? <LoadingState />
            : !lines.length ? <EmptyState title={t("ยังไม่มีแบบกระเป๋าให้เลือก", "No bag styles available yet")} hint={t("ทักพนักงานทาง LINE ให้เปิดแบบกระเป๋าให้", "Ask our staff on LINE to add bag styles")} />
            : <div className="grid gap-2 sm:grid-cols-2">
                {lines.map(({ p, k, label }) => (
                  <div key={k} className={`flex items-center gap-2 rounded-xl border p-2 ${(qty[k] ?? 0) > 0 ? "border-indigo-300 bg-indigo-50/40" : "border-slate-200"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.bag_image ? <img src={bagImgUrl(p.bag_image, 160) ?? ""} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-slate-300"><Icon name="bag" /></span>}
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{p.name}</div>{label && <span className="rounded bg-indigo-50 px-1.5 text-[11px] text-indigo-700">{t("ไซส์", "Size")} {label}</span>}</div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => bump(k, -1)} className="h-8 w-8 rounded-lg border border-slate-200" aria-label={t("ลด", "Less")}>−</button>
                      <span className="w-6 text-center tabular-nums">{qty[k] ?? 0}</span>
                      <button type="button" disabled={!p.piece_count || total >= MAX_BAGS} onClick={() => bump(k, 1)} className="h-8 w-8 rounded-lg border border-slate-200 disabled:opacity-40" aria-label={t("เพิ่ม", "More")}>+</button>
                    </div>
                  </div>
                ))}
              </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่อแผน", "Plan name")}</span>
              <input value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2" /></label>
            <div className="text-sm"><span className="text-xs text-slate-500">{t("สีอะไหล่ (ไม่บังคับ · เปลี่ยนทีหลังได้)", "Hardware colour (optional · change later)")}</span>
              <HardwareEditor value={hw} onChange={setHw} /></div>
          </div>
          <p className="text-[11px] text-slate-500">{t("กดสร้างแล้ว ระบบวางชิ้นกระเป๋าบนผ้าให้ทันที (ขั้น 3) · เปลี่ยนสีชิ้น/ผ้าได้ในกระดาน", "After creating, pieces are placed on the fabric for you (step 3) · change piece colours on the board")}</p>
        </div>
      )}
    </ERPModal>
  );
}
