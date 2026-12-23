"use client";
/**
 * ✂️ โหมดลูกค้าวางผ้า — หน้าที่ลูกค้าเห็น (/lay/<slug>) · เจ้าของเลือก 2026-12-10
 *   ใส่รหัส (ใช้ครั้งเดียว) → เข้าแล้วเห็นแค่ 2 แท็บ: อัลบั้มผ้า · แผนวาง  (ไม่มีเมนู/ลิงก์ไปหน้าอื่นของ ERP)
 *   หน้าใส่รหัส / รหัสหมดอายุ / ลิงก์ปิด = customer-gate.tsx (ผ้าพลิ้ว สุ่ม 2 แบบ)
 *   ผ้า: เพิ่ม/แก้/ลบ (ถังขยะ ย้อนกลับได้) ด้วยป๊อปผ้าตัวเดียวกับพนักงาน (ถ่ายรูป + จิ้ม 4 มุมดัดตรง + ขนาดจริง)
 *   API /api/lay/<slug>/* (คุกกี้ลิงก์) · กติกา lib/fabric-lay-customer.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { LangToggle, useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ERPModal } from "@/components/modal";
import { FABRIC_TONES, fabricTone, type FabricTone } from "@/lib/fabric-lay";
import { FabricModal } from "./fabric-modal";
import { PlanEditor } from "./plan-editor";
import { avgImageColor } from "./fill-editor";
import { NewPlanModal } from "./new-plan-modal";
import { CustomerGate, type OutInfo } from "./customer-gate";
import type { TourPage } from "@/lib/fabric-lay-customer";
import { LAY_EXPIRED, api, bagImgUrl, imgUrl, sizeText, thaiDate, type Fabric, type FabricRow, type PlanRow } from "./shared";
import { getLang, tr } from "@/lib/lang";
import { layErrorText } from "@/lib/fabric-lay-errors";

// ภาพขยับ (ผ้าพลิ้ว + พื้นหลัง) โหลดทีหลัง ไม่ถ่วงการเปิดหน้า
const ClothBackdrop = dynamic(() => import("./album-motion").then((m) => m.ClothBackdrop), { ssr: false });
const HoverCloth = dynamic(() => import("./album-motion").then((m) => m.HoverCloth), { ssr: false });
/** จำในเครื่อง: on = กดเปิดเอง (ไม่วัดความช้า) · off = กดปิดเอง/เครื่องช้า · ไม่มี = เปิด เว้นแต่เครื่องตั้งลดภาพเคลื่อนไหว */
const MOTION_KEY = "lay_motion";
function useMotion() {
  const [v, setV] = useState<"on" | "off" | null>(() => { try { const s = localStorage.getItem(MOTION_KEY); return s === "on" || s === "off" ? s : null; } catch { return null; } });
  const [calm] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const set = useCallback((n: "on" | "off") => { setV(n); try { localStorage.setItem(MOTION_KEY, n); } catch { /* ไม่มีที่เก็บ */ } }, []);
  return { motion: v ? v === "on" : !calm, chosen: v === "on", set };
}

type InInfo = { state: "in"; label: string; label_en: string | null; expires_at: string; ai_quota: number; ai_used: number; pattern_count: number; tour?: TourPage[] };
type Info = OutInfo | InInfo;

export function CustomerLayPage({ slug }: { slug: string }) {
  const t = useT();
  const base = `/api/lay/${slug}`;
  const [info, setInfo] = useState<Info | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  /** ข้อมูลตอนเข้าอยู่ล่าสุด + กำลังเปิดแผนอยู่ไหม — รหัสหมดกลางคัน = หน้าใส่รหัสขึ้นทับ แผนที่ยังไม่บันทึกอยู่ครบ */
  const lastIn = useRef<InInfo | null>(null);
  const [editing, setEditing] = useState(false);
  if (info?.state === "in") lastIn.current = info;
  const load = useCallback(async () => {
    try {
      const r = await fetch(base, { credentials: "same-origin", cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMissing(j.error ? layErrorText(j.error, getLang()) : tr("ไม่พบลิงก์นี้", "Link not found")); return; }
      setMissing(null); setInfo(j.data as Info);
    } catch { if (!lastIn.current) setMissing(tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect, please try again")); }   // เน็ตสะดุดระหว่างใช้ = อยู่หน้าเดิม
  }, [base]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const on = () => void load(); window.addEventListener(LAY_EXPIRED, on); return () => window.removeEventListener(LAY_EXPIRED, on); }, [load]);

  const out = missing || (info && info.state !== "in");
  const gate = out ? <CustomerGate base={base} info={info && info.state !== "in" ? info : null} missing={missing} onIn={load} /> : null;
  if (gate && !(editing && lastIn.current)) return gate;
  return (<>
    {gate && (
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-white" role="dialog" aria-modal="true">
        {gate}
        <div role="status" className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          <span>{t("แผนที่กำลังทำยังอยู่ครบ — อย่าปิดหน้านี้ ใส่รหัสใหม่แล้วกดบันทึกต่อได้เลย", "Your open plan is still here — don't close this page. Enter a new code, then save.")}</span>
          {info?.state !== "login" && <button type="button" onClick={() => void load()} className="min-h-8 rounded-lg border border-amber-400 bg-white px-3 text-xs font-medium hover:bg-amber-50">{t("ได้รหัสใหม่แล้ว", "I have a new code")}</button>}
        </div>
      </div>
    )}
    <div className="isolate min-h-screen bg-slate-50" inert={!!gate}>
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2">
          <Icon value="i:scissors" className="text-indigo-600" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{t("วางแบบกระเป๋าบนผ้า", "Bag layout on fabric")}</div>
            {lastIn.current && <div className="truncate text-xs text-slate-500">{t(lastIn.current.label, lastIn.current.label_en || lastIn.current.label)}</div>}
          </div>
          <LangToggle reload={false} />
        </div>
      </header>
      {info?.state !== "in" && !lastIn.current ? <div className="p-8"><LoadingState /></div> : <Inside base={base} info={lastIn.current!} onOut={() => void load()} onEditing={setEditing} />}
    </div>
  </>);
}

type Tab = "fabrics" | "plans";
const TOUR_KEY = "lay_tour_v1";
function Inside({ base, info, onOut, onEditing }: { base: string; info: InInfo; onOut: () => void; onEditing: (on: boolean) => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("fabrics");
  const [open, setOpen] = useState<{ id: string; auto: boolean } | null>(null);
  const [tour, setTour] = useState(false);
  const editing = !!open;
  useEffect(() => { onEditing(editing); }, [editing, onEditing]);
  const { motion, chosen, set: setMotion } = useMotion();
  const flip = () => setMotion(motion ? "off" : "on");
  const tooSlow = useCallback(() => setMotion("off"), [setMotion]);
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
          <LangToggle reload={false} />
        </>,
      }} />
      <TourModal open={tour} onClose={closeTour} pages={info.tour ?? []} />
    </div>
  );
  return (
    <div className="mx-auto max-w-6xl space-y-3 px-3 pb-24 pt-3 md:pb-6">
      {motion && <ClothBackdrop watch={!chosen} onSlow={tooSlow} />}
      <div className="hidden items-center gap-1 border-b border-slate-200 md:flex">
        {tabs.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === x.key ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}><Icon value={x.icon} /> {t(x.th, x.en)}</button>
        ))}
        <span className="flex-1" />
        <button type="button" onClick={flip} aria-pressed={motion} title={motion ? t("ปิดภาพขยับ (ผ้าพลิ้ว + พื้นหลัง)", "Turn off moving fabrics and background") : t("เปิดภาพขยับ (ผ้าพลิ้ว + พื้นหลัง)", "Turn on moving fabrics and background")} className="h-8 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100">{motion ? t("ปิดภาพขยับ", "Stop motion") : t("เปิดภาพขยับ", "Play motion")}</button>
        <button type="button" onClick={() => setTour(true)} className="h-8 rounded-lg px-2 text-xs text-indigo-700 hover:bg-indigo-50">{t("วิธีใช้", "How it works")}</button>
        <span className="text-xs text-slate-600">{t(`ใช้ได้ถึง ${thaiDate(info.expires_at)}`, `Valid until ${thaiDate(info.expires_at)}`)}</span>
        <button type="button" onClick={() => void out()} className="ml-2 h-8 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100">{t("ออกจากระบบ", "Sign out")}</button>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 md:hidden">
        <span>{t(`ใช้ได้ถึง ${thaiDate(info.expires_at)}`, `Valid until ${thaiDate(info.expires_at)}`)}</span>
        <span className="flex shrink-0 gap-1">
          <button type="button" onClick={flip} aria-pressed={motion} title={motion ? t("ปิดภาพขยับ (ผ้าพลิ้ว + พื้นหลัง)", "Turn off moving fabrics and background") : t("เปิดภาพขยับ (ผ้าพลิ้ว + พื้นหลัง)", "Turn on moving fabrics and background")} className="h-7 rounded-lg px-2 hover:bg-slate-100">{motion ? t("ปิดภาพขยับ", "Stop motion") : t("เปิดภาพขยับ", "Play motion")}</button>
          <button type="button" onClick={() => setTour(true)} className="h-7 rounded-lg px-2 text-indigo-700">{t("วิธีใช้", "Help")}</button>
          <button type="button" onClick={() => void out()} className="h-7 rounded-lg px-2 hover:bg-slate-100">{t("ออกจากระบบ", "Sign out")}</button>
        </span>
      </div>
      {tab === "fabrics" ? <CustomerAlbum base={base} motion={motion} onOpen={(id, auto) => setOpen({ id, auto })} onPlans={() => setTab("plans")} /> : <CustomerPlans base={base} onOpen={(id, auto) => setOpen({ id, auto })} onAddFabric={() => setTab("fabrics")} />}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 border-t border-slate-200 bg-white md:hidden">
        {tabs.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)} className={`flex flex-col items-center gap-0.5 py-2 text-xs ${tab === x.key ? "font-semibold text-indigo-700" : "text-slate-500"}`}><Icon value={x.icon} size={20} /> {t(x.th, x.en)}</button>
        ))}
      </nav>
      <TourModal open={tour} onClose={closeTour} pages={info.tour ?? []} />
    </div>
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
function CustomerAlbum({ base, motion, onOpen, onPlans }: { base: string; motion: boolean; onOpen: (id: string, auto: boolean) => void; onPlans: () => void }) {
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
  const grid = useRef<HTMLDivElement>(null);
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
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await api<FabricRow[]>(`${base}/fabrics${trash ? "?trash=1" : ""}`)); }
    catch (e) { setErr(e instanceof Error ? e.message : tr("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [base, trash]);
  useEffect(() => { void load(); }, [load]);

  const openEdit = async (r: FabricRow) => { try { setEdit(await api<Fabric>(`${base}/fabrics/${r.id}`)); } catch (e) { toast.error(e instanceof Error ? e.message : t("เปิดไม่สำเร็จ", "Failed to open")); } };
  const archive = async (r: FabricRow) => {
    try {
      await api(`${base}/fabrics/${r.id}`, { method: "DELETE" });
      setRows((c) => c?.filter((x) => x.id !== r.id) ?? c);
      toast.undo(t(`ลบ “${r.name}” แล้ว`, `Deleted “${r.name}”`), async () => {
        try { await api(`${base}/fabrics/${r.id}`, { method: "PATCH", json: { is_active: true } }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
  };
  const restore = async (r: FabricRow) => {
    try { await api(`${base}/fabrics/${r.id}`, { method: "PATCH", json: { is_active: true } }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(t("กู้คืนแล้ว", "Restored")); }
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
      {!trash && (rows?.length ?? 0) > 0 && <p className="text-xs text-slate-600">{t("กดรูปผ้า = สร้างแผนวางด้วยผ้านั้นทันที", "Tap a fabric photo to start a layout plan with it")}</p>}
      {err ? <ErrorState title={err} onRetry={() => void load()} />
        : rows === null ? <LoadingState />
        : rows.length === 0 ? <EmptyState title={trash ? t("ไม่มีผ้าที่ลบไว้", "Nothing deleted") : t("ยังไม่มีผ้า — กด “เพิ่มผ้า” แล้วถ่ายรูปผ้าจากด้านบน", "No fabrics yet — press “Add fabric” and photograph it from above")} />
        : !shown.length ? <EmptyState title={t("ไม่เจอผ้าที่ตรง — ลองเปลี่ยนคำค้นหรือโทนสี", "No matching fabrics — try another search or tone")} />
        : <div ref={grid} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {motion && !trash && <HoverCloth grid={grid} />}
            {shown.map((r) => (
              <div key={r.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <button type="button" onClick={() => (trash ? undefined : startPlan(r))} title={trash ? undefined : t("สร้างแผนวางด้วยผ้านี้", "Start a plan with this fabric")} className="relative block aspect-square w-full bg-slate-100"
                  data-cloth={r.image_key ?? undefined} data-ar={r.width_cm && r.height_cm ? Number(r.width_cm) / Number(r.height_cm) : undefined}>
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
      <NewPlanModal customer open={!!wizFabric} fabric={wizFabric} base={base} onClose={() => setWizFabric(null)} onAddFabric={() => setWizFabric(null)}
        onCreated={(id) => { setWizFabric(null); onOpen(id, true); }} />
    </div>
  );
}

type PlanCard = PlanRow & { fabric: { id: string; name: string; image_key: string | null; width_cm: number | null; height_cm: number | null } | null };
function CustomerPlans({ base, onOpen, onAddFabric }: { base: string; onOpen: (id: string, auto: boolean) => void; onAddFabric: () => void }) {
  const t = useT();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<PlanCard[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(false);
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await api<PlanCard[]>(`${base}/plans${trash ? "?trash=1" : ""}`)); }
    catch (e) { setErr(e instanceof Error ? e.message : tr("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [base, trash]);
  useEffect(() => { void load(); }, [load]);
  const archive = async (r: PlanCard) => {
    try {
      await api(`${base}/plans/${r.id}`, { method: "DELETE" });
      setRows((c) => c?.filter((x) => x.id !== r.id) ?? c);
      toast.undo(t(`ลบแผน “${r.name}” แล้ว`, `Deleted plan “${r.name}”`), async () => {
        try { await api(`${base}/plans/${r.id}`, { method: "PATCH", json: { is_active: true } }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
  };
  const restore = async (r: PlanCard) => {
    try { await api(`${base}/plans/${r.id}`, { method: "PATCH", json: { is_active: true } }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Restore failed")); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-base font-semibold text-slate-900">{trash ? t("แผนที่ลบไว้", "Deleted plans") : t("แผนของฉัน", "My plans")}</h2>
        <button type="button" onClick={() => setTrash((x) => !x)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="trash" /> {trash ? t("กลับ", "Back") : t("ที่ลบไว้", "Deleted")}</button>
        {!trash && <button type="button" onClick={() => setWizard(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon value="i:plus" size={15} /> {t("สร้างแผนใหม่", "New plan")}</button>}
      </div>
      {err ? <ErrorState title={err} onRetry={() => void load()} />
        : rows === null ? <LoadingState />
        : rows.length === 0 ? <EmptyState title={trash ? t("ไม่มีแผนที่ลบไว้", "Nothing deleted") : t("ยังไม่มีแผน — กด “สร้างแผนใหม่” แล้วเลือกผ้ากับกระเป๋า", "No plans yet — press “New plan”, then pick a fabric and a bag")} />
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
      <NewPlanModal customer open={wizard} base={base} onClose={() => setWizard(false)} onAddFabric={() => { setWizard(false); onAddFabric(); }}
        onCreated={(id) => { setWizard(false); onOpen(id, true); }} />
    </div>
  );
}
