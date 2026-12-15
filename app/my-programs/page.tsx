"use client";

// ============================================================
// โปรแกรมของฉัน (/my-programs) — ทุกคนที่ล็อกอิน · โปรแกรมที่แอดมินส่งให้ (หน้า /admin/downloads)
//   เปิดจากแจ้งเตือน (?open=<id>) หรือกดดาวน์โหลด/เปิดโฟลเดอร์/วิธีใช้ = จด "เปิดลิงก์แล้ว" ให้แอดมินเห็น
//   ข้อมูล /api/my-programs (เฉพาะของตัวเอง) · การ์ดใช้ของกลาง ProgramCard · คู่มือ docs/downloads-page.md
// ============================================================

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { ProgramCard } from "@/components/programs/program-card";
import { fmtDate } from "@/components/programs/types";
import type { Program } from "@/lib/programs";

type MyProgram = Program & { sent_at: string; opened_at: string | null; message: string | null; linked_at: string | null };

export default function MyProgramsPage() {
  return <PlaygroundShell><Suspense fallback={<LoadingState variant="cards" rows={3} />}><MyProgramsView /></Suspense></PlaygroundShell>;
}

function MyProgramsView() {
  const t = useT();
  const { lang } = useLang();
  const params = useSearchParams();
  const openId = params.get("open");
  const [rows, setRows] = useState<MyProgram[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const marked = useRef(new Set<string>());

  const markOpened = useCallback((id: string) => {
    if (marked.current.has(id)) return;
    marked.current.add(id);
    void apiFetch("/api/my-programs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ program_id: id }) }).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch("/api/my-programs");
      const j = await res.json().catch(() => null) as { data?: MyProgram[]; error?: string } | null;
      if (!res.ok || !j?.data) throw new Error(j?.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setRows(j.data);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  // เปิดจากแจ้งเตือน → นับเป็นเปิดแล้ว + เลื่อนไปการ์ดนั้น
  useEffect(() => {
    if (!openId || !rows) return;
    if (rows.some((r) => r.id === openId)) {
      markOpened(openId);
      document.getElementById(`program-${openId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [openId, rows, markOpened]);

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-5 py-5 space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-800"><Icon name="download" />{t("โปรแกรมของฉัน", "My programs")}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t("โปรแกรมที่ทีมส่งให้คุณติดตั้ง — ดาวน์โหลด / เปิดโฟลเดอร์ / ดูวิธีใช้ได้ที่นี่", "Programs your team asked you to install — download, open the folder, or read how to use")}</p>
      </div>
      {loading && !rows ? <LoadingState variant="cards" rows={3} />
        : error ? <ErrorState title={t("โหลดไม่สำเร็จ", "Could not load")} hint={error} onRetry={() => void load()} retrying={loading} />
        : !rows?.length ? <EmptyState icon={<Icon name="download" />} title={t("ยังไม่มีโปรแกรมที่ส่งถึงคุณ", "No programs sent to you yet")} hint={t("เมื่อแอดมินส่งโปรแกรมให้ จะขึ้นที่นี่และในกระดิ่งแจ้งเตือน", "When an admin sends you a program it shows here and in your notifications")} />
        : <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rows.map((p) => (
            <div key={p.id} id={`program-${p.id}`} className={`rounded-xl ${openId === p.id ? "ring-2 ring-orange-300" : ""}`}>
              <ProgramCard program={p} onOpened={() => markOpened(p.id)} extra={
                <div className="text-xs text-slate-500 space-y-1 border-t border-slate-100 pt-2">
                  {p.message && <p className="text-slate-700 whitespace-pre-line">“{p.message}”</p>}
                  <p>{t("ส่งให้เมื่อ", "Sent")} {fmtDate(p.sent_at, lang)}</p>
                  {p.desktop_app && (p.linked_at
                    ? <p className="text-emerald-700">{t("เชื่อมบัญชี ERP ในโปรแกรมแล้ว", "ERP account linked in the app")} ✓</p>
                    : <p className="text-amber-700">{t("ติดตั้งแล้วอย่าลืมกด \"เชื่อม ERP\" ในโปรแกรม", "After installing, press \"Link ERP\" in the app")}</p>)}
                </div>
              } />
            </div>
          ))}
        </div>}
    </div>
  );
}
