"use client";
/**
 * ✂️ โหมดลูกค้าวางผ้า — หน้าที่ลูกค้าเห็น (/lay/<slug>) · เจ้าของเลือก 2026-12-10
 *   ใส่รหัส (ใช้ครั้งเดียว) → เข้าแล้วเห็นแค่ 2 แท็บ: อัลบั้มผ้า · แผนวาง  (ไม่มีเมนู/ลิงก์ไปหน้าอื่นของ ERP)
 *   รหัสหมดอายุ/ลิงก์ปิด → หน้าแจ้ง + ปุ่ม "ขอรหัสใหม่" (แจ้งพนักงานทางกระดิ่ง)
 *   ผ้า: เพิ่ม/แก้/ลบ (ถังขยะ ย้อนกลับได้) ด้วยป๊อปผ้าตัวเดียวกับพนักงาน (ถ่ายรูป + จิ้ม 4 มุมดัดตรง + ขนาดจริง)
 *   API /api/lay/<slug>/* (คุกกี้ลิงก์) · กติกา lib/fabric-lay-customer.ts
 */
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { LangToggle, useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { FabricModal } from "./fabric-modal";
import { api, imgUrl, sizeText, thaiDate, type Fabric, type FabricRow } from "./shared";

type OutInfo = { state: "off" | "expired" | "login"; label: string; renew_requested: boolean; locked_until: string | null };
type InInfo = { state: "in"; label: string; label_en: string | null; expires_at: string; ai_quota: number; ai_used: number; pattern_count: number };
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
function Inside({ base, info, onOut }: { base: string; info: InInfo; onOut: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("fabrics");
  const out = async () => { await fetch(base, { method: "DELETE", credentials: "same-origin" }).catch(() => null); onOut(); };
  const tabs: { key: Tab; th: string; en: string; icon: string }[] = [
    { key: "fabrics", th: "อัลบั้มผ้า", en: "My fabrics", icon: "i:photo" },
    { key: "plans", th: "แผนวาง", en: "Layout plans", icon: "i:layout-board" },
  ];
  return (
    <div className="mx-auto max-w-6xl space-y-3 px-3 pb-24 pt-3 md:pb-6">
      <div className="hidden items-center gap-1 border-b border-slate-200 md:flex">
        {tabs.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === x.key ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}><Icon value={x.icon} /> {t(x.th, x.en)}</button>
        ))}
        <span className="flex-1" />
        <span className="text-xs text-slate-500">{t(`ใช้ได้ถึง ${thaiDate(info.expires_at)}`, `Valid until ${thaiDate(info.expires_at)}`)}</span>
        <button type="button" onClick={() => void out()} className="ml-2 h-8 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-100">{t("ออกจากระบบ", "Sign out")}</button>
      </div>
      <div className="flex items-center justify-between text-xs text-slate-500 md:hidden">
        <span>{t(`ใช้ได้ถึง ${thaiDate(info.expires_at)}`, `Valid until ${thaiDate(info.expires_at)}`)}</span>
        <button type="button" onClick={() => void out()} className="h-7 rounded-lg px-2 hover:bg-slate-100">{t("ออกจากระบบ", "Sign out")}</button>
      </div>
      {tab === "fabrics" ? <CustomerAlbum base={base} onExpired={onOut} /> : <CustomerPlans />}
      {/* มือถือ: แถบล่าง 2 ปุ่ม */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 border-t border-slate-200 bg-white md:hidden">
        {tabs.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)} className={`flex flex-col items-center gap-0.5 py-2 text-xs ${tab === x.key ? "font-semibold text-indigo-700" : "text-slate-500"}`}><Icon value={x.icon} size={20} /> {t(x.th, x.en)}</button>
        ))}
      </nav>
    </div>
  );
}

function CustomerAlbum({ base, onExpired }: { base: string; onExpired: () => void }) {
  const t = useT();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<FabricRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<Fabric | null | "new">(null);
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
        <h2 className="flex-1 text-base font-semibold text-slate-900">{trash ? t("ผ้าที่ลบไว้", "Deleted fabrics") : t("ผ้าของฉัน", "My fabrics")}</h2>
        <button type="button" onClick={() => setTrash((x) => !x)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="trash" /> {trash ? t("กลับ", "Back") : t("ที่ลบไว้", "Deleted")}</button>
        {!trash && <button type="button" onClick={() => setEdit("new")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon value="i:camera" /> {t("เพิ่มผ้า", "Add fabric")}</button>}
      </div>
      {err ? <ErrorState title={err} onRetry={() => void load()} />
        : rows === null ? <LoadingState />
        : rows.length === 0 ? <EmptyState title={trash ? t("ไม่มีผ้าที่ลบไว้", "Nothing deleted") : t("ยังไม่มีผ้า — กด “เพิ่มผ้า” แล้วถ่ายรูปผ้าจากด้านบน", "No fabrics yet — press “Add fabric” and photograph it from above")} />
        : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {rows.map((r) => (
              <div key={r.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <button type="button" onClick={() => (trash ? undefined : void openEdit(r))} className="block aspect-square w-full bg-slate-100">
                  {r.image_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={imgUrl(r.image_key, 600) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
                    : <span className="flex h-full items-center justify-center text-slate-300"><Icon value="i:photo" size={28} /></span>}
                </button>
                <div className="space-y-1 p-2">
                  <div className="truncate text-sm font-medium text-slate-900">{r.name}</div>
                  <div className="text-xs text-slate-500">{sizeText(r.width_cm, r.height_cm)}</div>
                  {r.note && <div className="line-clamp-2 rounded-md bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">{r.note}</div>}
                  <div className="flex gap-1 pt-1">
                    {trash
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
    </div>
  );
}

/** รอบ 2 จะเปิดตัวช่วยวางแผน 4 ขั้น — ตอนนี้บอกลูกค้าตรง ๆ */
function CustomerPlans() {
  const t = useT();
  return <EmptyState title={t("ตัวช่วยวางแผนกระเป๋ากำลังจะเปิดเร็ว ๆ นี้", "The bag planner is coming soon")}
    hint={t("ระหว่างนี้เพิ่มผ้าเข้าอัลบั้มไว้ก่อนได้เลย — พนักงานช่วยวางแผนให้ได้", "Meanwhile, add your fabrics to the album — our staff can plan for you")} />;
}
