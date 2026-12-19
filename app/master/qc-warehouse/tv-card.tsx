"use client";

/**
 * 📺 เซกชัน "จอทีวี QC" บนแดชบอร์ดโกดัง QC (เจ้าของเลือกแบบ A + ข้อเสนอ 1-5 · 2026-12-19)
 *   - หน้าตาเดียวกับทีวีจริง (ของกลาง TvScreenView ในกรอบ 16:9) · ข้อมูล /api/qc-warehouse/tv (สิทธิ์ qc.view → พนักงาน QC ทุกคนเห็น)
 *   - อัปเดตเองทุก 1 นาที (เฉพาะตอนกางอยู่และแท็บเปิดอยู่) · ย่อ/กางจำต่อคน · ทีวีวนหลายหน้า = ปุ่มเลื่อนดูทีละหน้า
 *   - ปุ่ม "แก้ไข" (สิทธิ์ tv.manage) = ตัวแก้ทีวีกลาง TvLayoutEditor ในป๊อป ตั้งที่แผนก QC → บันทึกร่าง/ขึ้นจอ = ทีวีจริงเปลี่ยนตาม
 *   - มีร่างที่ยังไม่ขึ้นจอ = ป้ายเตือน
 */
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useUserPref } from "@/lib/use-user-pref";
import { lookForDept, pageWidgets, tvPageCount, type TvSettings, type TvTodayCounts } from "@/lib/tv-dashboard";
import type { TvGoalFeed } from "@/lib/tv-goal";
import type { TvScreenData } from "@/lib/tv-dashboard-server";
import { TvStage, TvScreenView } from "@/components/tv-dashboard/screen";
import { TvClockEnvProvider } from "@/components/tv-dashboard/clock-faces";
import { DEFAULT_TV_SHIFT } from "@/lib/tv-clock";

// ตัวแก้ทีวีหนัก → โหลดเฉพาะตอนกดแก้ไข
const TvLayoutEditor = dynamic(() => import("@/components/tv-dashboard/editor").then((m) => m.TvLayoutEditor), { ssr: false, loading: () => <LoadingState /> });

type TvData = { screen: TvScreenData | null; settings: TvSettings; today: TvTodayCounts; goal: TvGoalFeed | null; serverTime: string; hasDraft: boolean; publishedAt: string | null };

export function QcTvCard() {
  const t = useT();
  const { can } = useAuth();
  const canEdit = can("tv.manage");
  const [open, setOpen] = useUserPref<boolean>("qc_tv_open", true, (v) => (typeof v === "boolean" ? v : null));
  const [data, setData] = useState<TvData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [pg, setPg] = useState(0);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await apiFetch("/api/qc-warehouse/tv", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "load failed");
      setData(j.data as TvData); setNow(new Date());
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, []);

  // โหลดตอนกาง + ทุก 1 นาที (แท็บซ่อน = หยุด)
  useEffect(() => {
    if (!open) return;
    void load();
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => clearInterval(id);
  }, [open, load]);
  // นาฬิกาบนจอเดินทุก 30 วิ
  useEffect(() => { if (!open) return; const id = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(id); }, [open]);

  const screen = data?.screen ?? null;
  const pages = screen ? tvPageCount(screen.layout) : 1;
  const page = Math.min(pg, pages - 1);
  const widgets = screen ? (pages > 1 ? pageWidgets(screen.layout, page) : screen.layout.widgets) : [];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon value="i:device-tv" className="text-slate-500" />
          <span className="text-sm font-semibold text-slate-800">{t("จอทีวี QC", "QC TV screen")}</span>
          <span className="hidden text-xs text-slate-500 sm:inline">{t("หน้าตาเดียวกับทีวีจริง · อัปเดตทุก 1 นาที", "Same as the real TV · updates every minute")}</span>
          {data?.hasDraft && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">{t("มีร่างที่ยังไม่ขึ้นจอ", "Draft not on screen yet")}</span>}
        </div>
        <div className="flex items-center gap-1">
          {open && pages > 1 && (
            <span className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 px-1 text-xs text-slate-600">
              <button type="button" onClick={() => setPg((p) => (p - 1 + pages) % pages)} aria-label={t("หน้าก่อน", "Previous page")} className="h-6 w-6 rounded hover:bg-slate-100"><Icon value="i:chevron-left" /></button>
              <span className="tabular-nums">{page + 1}/{pages}</span>
              <button type="button" onClick={() => setPg((p) => (p + 1) % pages)} aria-label={t("หน้าถัดไป", "Next page")} className="h-6 w-6 rounded hover:bg-slate-100"><Icon value="i:chevron-right" /></button>
            </span>
          )}
          {open && canEdit && (
            <button type="button" onClick={() => setEditing(true)} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50">
              <Icon value="✏️" />{t("แก้ไข", "Edit")}
            </button>
          )}
          {open && <button type="button" onClick={() => void load()} title={t("โหลดใหม่", "Reload")} aria-label={t("โหลดใหม่", "Reload")} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"><Icon value="🔄" /></button>}
          <button type="button" onClick={() => setOpen(!open)} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50">
            <Icon name={open ? "chevron-up" : "chevron-down"} />{open ? t("ย่อ", "Collapse") : t("ดูจอทีวี", "Show TV")}
          </button>
        </div>
      </div>
      {open && (
        <div className="mt-2">
          {loading && !data ? <LoadingState label={t("กำลังโหลดจอทีวี…", "Loading the TV screen…")} boxClassName="py-12 text-center text-slate-400" />
            : err && !data ? <ErrorState title={err} onRetry={() => void load()} />
            : !screen ? <p className="py-8 text-center text-sm text-slate-400">{t("ยังไม่ได้ตั้งจอทีวีของแผนก QC", "No QC TV screen set up yet")}</p>
            : (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <TvClockEnvProvider value={{ shift: data?.settings.shift ?? DEFAULT_TV_SHIFT, logo: null }}>
                  <TvStage>
                    <TvScreenView title={screen.label} icon={screen.icon} widgets={widgets} summary={screen.summary} now={now}
                      look={data ? lookForDept(data.settings, "qc") : undefined} today={data?.today} goal={data?.goal ?? null}
                      jobColors={data?.settings.jobColors ?? null} updatedAt={data?.serverTime ?? null}
                      page={{ key: `qc|${page}`, transition: "fade", animate: false }} />
                  </TvStage>
                </TvClockEnvProvider>
              </div>
            )}
        </div>
      )}
      <ERPModal open={editing} onClose={() => { setEditing(false); void load(); }} size="xl" title={t("แก้จอทีวี QC", "Edit QC TV screen")}>
        {editing && <TvLayoutEditor initialDept="qc" />}
      </ERPModal>
    </section>
  );
}
