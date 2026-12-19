"use client";

/**
 * นับสต๊อก (/inventory/count)
 *   เพิ่ม = เปิดรอบนับ · ลบ = "ยกเลิกรอบนับ" (ไม่ลบทิ้ง เปิดกลับได้)
 *   ในรอบ = นับหน้าเดียว (count-station.tsx · S1): ช่องเก็บ → สแกน → จำนวน → รูป → ข้อมูลขาย → บันทึกครั้งเดียว
 *   ลิงก์: ?id=<รอบ> หรือ ?count=<รอบ>&loc=<รหัสช่อง> (จากผังคลัง 3D · loc= ว่าง = "ยังไม่มีบนผัง")
 *   เปิดรอบ = เลือกขอบเขตจากผังคลัง 3D (ตึก/ชั้น/โซน/ชั้นวาง) → ส่วนนับในรอบของโซนนั้น (count-parts.tsx · lib/stock-count-parts) · ทางเดิม "นับทั้งคลังจากรายการ" ยังอยู่
 *   ขั้นตอนรอบนับ (พัก/นับต่อ · ครบทุกช่อง · ผลต่าง → นับซ้ำ → อนุมัติ → ปรับยอด → สรุป/ปรับกลับ) = round-panel.tsx
 */
import { LoadingState } from "@/components/state-views";
import { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { ConfirmDialog } from "@/components/modal";
import { WarehousePicker, type WarehousePickerValue } from "@/components/pickers/master";   // ตรงตัว ไม่ลากตัวเลือก SKU ทั้งชุดมาตอนเปิดหน้า
import { usePermission, AccessDenied, useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { CountSession, CountLine, CountNewItem, CountSkuSummary } from "@/app/api/inventory/count/route";
import { normBin } from "./count-helpers";
import { safeLayoutBack } from "@/lib/warehouse-layout";
import { markTrialRound } from "./trial-log";
import { CountPartsList } from "./count-parts";
import { activeParts, busyHolders, myPartHolders } from "@/lib/stock-count-parts";
// ป๊อปเลือกขอบเขตจากผังคลัง 3D (ของกลาง warehouse-bin-picker โหมดขอบเขต) — โหลดตอนกดเปิดเท่านั้น
// หน้าจอนับ + แผงรอบ โหลดตอนเปิดรอบ (หน้ารายการรอบไม่ต้องลากโค้ดหน้านับมาทั้งก้อน · perf 2026-12-10)
const CountStation = dynamic(() => import("./count-station").then((m) => m.CountStation), { ssr: false, loading: () => <LoadingState /> });
const RoundPanel = dynamic(() => import("./round-panel").then((m) => m.RoundPanel), { ssr: false });
const RoundResumeList = dynamic(() => import("./round-panel").then((m) => m.RoundResumeList), { ssr: false });
const TrialBar = dynamic(() => import("./trial-bar").then((m) => m.TrialBar), { ssr: false });   // โหมดทดลองนับ (lib/stock-count-trial)
const WarehouseScopePickerModal = dynamic(() => import("@/components/warehouse-bin-picker/scope").then((m) => m.WarehouseScopePickerModal), { ssr: false });

const STATUS: Record<string, { label: string; cls: string }> = {
  counting: { label: "กำลังนับ", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  applied:  { label: "ปรับแล้ว", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cancelled:{ label: "ยกเลิก",  cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

type Active = { session: CountSession; lines: CountLine[]; newItems: CountNewItem[]; skus: CountSkuSummary[] };

export default function CountPage() {
  const canView = usePermission("stock.view");
  const canAdjust = usePermission("stock.adjust");
  const toast = useToast();
  const t = useT();
  /** โหมดทดลองนับ: เปิดรอบใหม่เป็นรอบทดลอง (ปุ่ม "เปิดรอบทดลอง" / ติ๊กในทางเปิดทั้งคลัง) */
  const [trialMode, setTrialMode] = useState(false);

  const [sessions, setSessions] = useState<CountSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openWh, setOpenWh] = useState<WarehousePickerValue | null>(null);
  const [opening, setOpening] = useState(false);

  const [active, setActive] = useState<Active | null>(null);
  /** ช่องจากลิงก์ ?loc= · undefined = ไม่ได้ส่งมา · null = "ยังไม่มีบนผัง" */
  const [linkLoc, setLinkLoc] = useState<string | null | undefined>(undefined);
  /** มาจากผังคลัง 3D (แผงของในชั้น "นับช่องนี้") → ปุ่ม "← กลับผัง 3D" */
  const [backHref, setBackHref] = useState<string | null>(null);
  const [addingNeeded, setAddingNeeded] = useState(false);
  /** เปลี่ยน = เปิดหน้านับใหม่ที่ช่องที่เลือก (กดช่องจากขั้นตอนรอบนับ / ไปช่องถัดไป) */
  const [stationKey, setStationKey] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<CountSession | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const { user } = useAuth();
  const me = user?.email ?? null;
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeSaving, setScopeSaving] = useState(false);
  /** ขอบเขตที่ซ้อนกับส่วนที่มีคนนับอยู่ → ถามก่อนว่า "นับร่วม" ไหม */
  const [overlapAsk, setOverlapAsk] = useState<{ body: Record<string, unknown>; text: string } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  /** ปุ่ม "ส่วนของฉัน": ช่องถัดไปพาเดินเฉพาะที่เก็บในส่วนที่ฉันนับ */
  const [onlyMine, setOnlyMine] = useState(true);

  const loadSessions = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count");
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      setSessions(j.sessions as CountSession[]);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (canView) loadSessions(); }, [canView, loadSessions]);

  const openSession = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/inventory/count?id=${encodeURIComponent(id)}&with_sku=1`);
    const j = await res.json();
    if (j.error) { setError(j.error); return; }
    markTrialRound(j.session.id, j.session.is_trial);
    setActive({ session: j.session, lines: j.lines, newItems: j.new_items ?? [], skus: j.skus ?? [] });
  }, []);
  const reload = useCallback(async () => { if (active) await openSession(active.session.id); }, [active, openSession]);

  // ลิงก์ ?id= / ?count= (+ &loc=) → เปิดรอบนั้นทันที (ผังคลัง 3D · ซิงก์สต๊อก "ใช้เป็นยอดตั้งต้น")
  //   ไม่มีรอบเปิดของโซนนั้น → ผังส่ง ?wh=<คลัง>&loc= มา: มีรอบกำลังนับของคลังนั้น = เปิดเลย · ไม่มี = ชวนเปิดรอบ
  const [linkWh, setLinkWh] = useState<string | null>(null);
  useEffect(() => {
    if (!canView) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("count") || q.get("id");
    if (q.has("loc")) setLinkLoc(normBin(q.get("loc")));
    setBackHref(safeLayoutBack(q.get("back")));
    if (id) void openSession(id);
    else if (q.get("wh")) setLinkWh(q.get("wh"));
  }, [canView, openSession]);
  useEffect(() => {
    if (!linkWh || loading) return;
    const s = sessions.find((x) => x.status === "counting" && !x.is_trial && x.warehouse_id === linkWh);
    if (s) { setLinkWh(null); void openSession(s.id); }
  }, [linkWh, loading, sessions, openSession]);

  const openNew = async (warehouseCode?: string, warehouseId?: string) => {
    if (!openWh && !warehouseCode && !warehouseId) { setError("เลือกคลังก่อน"); return; }
    setOpening(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(warehouseCode ? { action: "open", warehouse_code: warehouseCode } : { action: "open", warehouse_id: warehouseId ?? openWh!.id }), ...(trialMode && !warehouseId ? { trial: true } : {}) }) });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(trialMode && !warehouseId ? t("เปิดรอบทดลองแล้ว — นับได้จริง แต่ไม่แตะสต๊อกจริง", "Trial round opened — counts are real, stock is untouched") : "เปิดรอบนับแล้ว — ถ่ายยอดปัจจุบันเรียบร้อย");
      await loadSessions();
      await openSession(j.id);
    } catch (e) { setError(e instanceof Error ? e.message : "เปิดรอบไม่สำเร็จ"); }
    finally { setOpening(false); }
  };

  /** ชั้นวางซ้อนกับรอบอีกชนิด (ทดลอง ↔ จริง) — ไม่ห้าม แค่เตือน */
  const warnOtherKind = (ov: unknown) => {
    if (!Array.isArray(ov) || !ov.length) return;
    const list = (ov as { code: string; count_no: string | null }[]).map((o) => `${o.code} (${o.count_no ?? ""})`).join(", ");
    toast.warning(trialMode
      ? t(`ระวัง: ${list} มีรอบนับจริงกำลังนับอยู่ — ผลรอบทดลองไม่เข้ารอบจริง`, `Heads-up: ${list} is also in a real count round — trial results don't go into it`)
      : t(`ระวัง: ${list} มีรอบทดลองนับอยู่ — นับในรอบจริงนี้ด้วย (ผลรอบทดลองไม่ปรับสต๊อก)`, `Heads-up: ${list} is also in a trial round — count it in this real round too (trial results never change stock)`));
  };
  const openScope = async (body: Record<string, unknown>) => {
    setScopeSaving(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open_scope", ...body, ...(trialMode ? { trial: true } : {}) }) });
      const j = await res.json();
      if (res.status === 409 && Array.isArray(j.overlaps)) {
        const list = (j.overlaps as { code: string; count_no: string | null; by: string | null }[]).map((o) => `${o.code} (${o.count_no ?? ""} · ${o.by ?? "ไม่ระบุคน"})`).join(", ");
        setOverlapAsk({ body, text: `${list} มีคนนับอยู่แล้ว — เปิดต่อเพื่อนับร่วมกันไหม? (หรือกลับไปเอาชั้นวางนั้นออก)` });
        return;
      }
      if (j.error) throw new Error(j.error);
      const rounds = (j.rounds ?? []) as { id: string; count_no: string | null; opened: boolean; label: string }[];
      setScopeOpen(false); setOverlapAsk(null);
      toast.success(rounds.map((r) => `${r.opened ? "เปิดรอบ" : "เพิ่มส่วนนับในรอบ"} ${r.count_no ?? ""} · ${r.label}`).join(" / ") + (j.no_zone ? ` · ข้าม ${j.no_zone} ที่เก็บที่ยังไม่ตั้งโซน` : ""));
      warnOtherKind(j.other_kind_overlaps);
      await loadSessions();
      if (rounds[0]) await openSession(rounds[0].id);
    } catch (e) { setError(e instanceof Error ? e.message : "เปิดรอบไม่สำเร็จ"); }
    finally { setScopeSaving(false); }
  };
  // รอบทดลองกับรอบจริงแยกกัน: ป๊อปเลือกขอบเขตเห็นเฉพาะชนิดเดียวกับที่จะเปิด
  const sameKind = useMemo(() => sessions.filter((x) => !!x.is_trial === trialMode), [sessions, trialMode]);
  const busy = useMemo(() => busyHolders(sameKind), [sameKind]);
  const roundOfZone = useCallback((wh: string) => sameKind.find((x) => x.status === "counting" && x.warehouse_id === wh)?.count_no ?? null, [sameKind]);

  const setSessionStatus = async (s: CountSession, action: "cancel" | "reopen") => {
    setStatusBusy(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, count_id: s.id }) });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(action === "cancel" ? `ยกเลิกรอบนับ ${s.count_no ?? ""} แล้ว` : `เปิดรอบนับ ${s.count_no ?? ""} กลับมานับต่อแล้ว`);
      setCancelTarget(null);
      await loadSessions();
      if (active?.session.id === s.id) await openSession(s.id);
    } catch (e) { setError(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); setCancelTarget(null); }
    finally { setStatusBusy(false); }
  };

  // เฟส 0: เติมวัตถุดิบที่ใบสั่งผลิตต้องใช้เข้ารอบนับทีเดียว
  const addNeeded = async () => {
    if (!active || addingNeeded) return;
    setAddingNeeded(true);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "add_needed", count_id: active.session.id }) });
      const j = await res.json();
      if (j.error) { setError(j.error); return; }
      if (j.added > 0) { await reload(); toast.success(`เพิ่ม ${j.added} รายการเข้ารอบนับแล้ว`); }
      else toast.info(j.skipped > 0 ? "อยู่ในรอบนับครบแล้ว" : "ไม่มีวัตถุดิบที่ต้องเติม");
    } catch { setError("เติมรายการไม่สำเร็จ"); }
    finally { setAddingNeeded(false); }
  };

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  const isLocked = !!active && active.session.status !== "counting";
  const isCancelled = active?.session.status === "cancelled";
  const counting = sessions.filter((s) => s.status === "counting");
  const myHolders = active ? myPartHolders(active.session.parts, me) : [];

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        {backHref && (
          <a href={backHref} className="mb-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-700 hover:bg-blue-100">
            <Icon name="arrow-left" />{t("กลับผัง 3D", "Back to 3D layout")}
          </a>
        )}
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-800 sm:text-2xl">นับสต๊อก</h1>
            <p className="mt-0.5 hidden text-sm text-slate-500 sm:block">นับจบที่ชั้นในหน้าเดียว: ช่องเก็บ → สแกน → จำนวน → รูป → ข้อมูลขาย → บันทึกครั้งเดียว</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <a href="/inventory/count/new-items" title={t("ของที่เจอตอนนับแต่ยังไม่มีในระบบ — ฝ่ายถ่ายรูปใส่รูป แล้ว AI ช่วยกรอก", "Items found while counting that are not in the system — photo team adds photos, AI helps fill")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 text-sm text-amber-800 hover:bg-amber-100"><Icon name="camera" /><span className="hidden sm:inline">{t("สินค้าใหม่รอรูป", "New items · photos")}</span></a>
            {/* ของอยู่ไหน (ค้นทุกตึก/ชั้น · components/warehouse-where) */}
            <a href="/inventory/barcode" title={t("พิมพ์บาร์โค้ด — เลือกสินค้าแล้วพิมพ์ฉลาก", "Print barcodes — pick products and print labels")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm text-emerald-800 hover:bg-emerald-100"><Icon name="barcode" /><span className="hidden sm:inline">{t("พิมพ์บาร์โค้ด", "Print barcodes")}</span></a>
            <a href="/inventory/where" title={t("ของอยู่ไหน — ค้นทุกตึกทุกชั้น", "Where is it? — search every building and floor")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-3 text-sm text-orange-800 hover:bg-orange-100"><Icon name="map-pin" /><span className="hidden sm:inline">{t("ของอยู่ไหน", "Where is it?")}</span></a>
            <a href="/inventory" className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">รายการสต๊อก</a>
          </div>
        </div>

        {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        {!active ? (
          <>
            {linkWh && !loading && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                <span className="min-w-0 flex-1">มาจากผังคลัง: ช่อง <b className="font-mono">{linkLoc ?? "ยังไม่มีบนผัง"}</b> — คลังนี้ยังไม่มีรอบที่กำลังนับ</span>
                <button onClick={() => { const w = linkWh; setLinkWh(null); void openNew(undefined, w); }} disabled={opening}
                  className="h-9 rounded-lg bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50">{opening ? "กำลังเปิด…" : "เปิดรอบนับคลังนี้"}</button>
              </div>
            )}
            <RoundResumeList refreshKey={sessions.length}
              onResume={(id, loc) => { setLinkLoc(loc ? normBin(loc) : undefined); void openSession(id); }}
              onCancel={(id) => setCancelTarget(sessions.find((x) => x.id === id) ?? null)} />
            <div className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2 text-sm font-medium text-slate-700">เปิดรอบนับใหม่</div>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => { setTrialMode(false); setScopeOpen(true); }} disabled={scopeSaving}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  <Icon name="map-pin" />{scopeSaving && !trialMode ? "กำลังเปิด…" : "เลือกขอบเขตจากคลัง 3D"}
                </button>
                <button onClick={() => { setTrialMode(true); setScopeOpen(true); }} disabled={scopeSaving} title={t("นับ/สแกนจริง แต่ไม่แตะสต๊อกจริง — ไว้ลองว่าระบบพร้อมไหม จบแล้วได้รายงานสุขภาพระบบ", "Scan and count for real without touching stock — ends with a system health report")}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border-2 border-amber-300 bg-amber-50 px-3 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50">
                  <Icon name="flask" />{scopeSaving && trialMode ? t("กำลังเปิด…", "Opening…") : t("เปิดรอบทดลอง", "Open a trial round")}
                </button>
                <span className="text-xs text-slate-500">เลือกทั้งตึก / ทั้งชั้น / ทั้งโซน / ชั้นวางที่จะนับ — ระบบรู้คลังจากชั้นวางเอง</span>
              </div>
              <button type="button" onClick={() => setListOpen((v) => !v)} aria-expanded={listOpen} className="mt-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
                <Icon name={listOpen ? "chevron-down" : "chevron-right"} />นับทั้งคลังจากรายการ (ของที่ยังไม่อยู่บนผัง เช่น กองพื้น คลังที่ยังไม่วาดผัง)
              </button>
              {listOpen && <div className="mt-2 flex flex-wrap items-end gap-2">
                <div className="w-full sm:w-64">
                  <span className="text-xs text-slate-500">เลือกคลังที่จะนับ</span>
                  <div className="mt-1"><WarehousePicker value={openWh} onChange={setOpenWh} /></div>
                </div>
                <button onClick={() => void openNew()} disabled={opening || !openWh}
                  className={`h-10 rounded-lg px-4 text-sm font-medium text-white disabled:opacity-50 ${trialMode ? "bg-amber-600 hover:bg-amber-700" : "bg-blue-600 hover:bg-blue-700"}`}>
                  {opening ? "กำลังเปิด…" : trialMode ? t("เปิดรอบทดลอง", "Open trial round") : "เปิดรอบนับ"}
                </button>
                <label className="inline-flex h-10 items-center gap-1.5 text-xs text-amber-800"><input type="checkbox" checked={trialMode} onChange={(e) => setTrialMode(e.target.checked)} />{t("เป็นรอบทดลอง", "Trial round")}</label>
                <button onClick={() => void openNew("WH-ONLINE")} disabled={opening}
                  className="h-10 rounded-lg border border-blue-300 bg-blue-50 px-3 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                  ＋ รอบนับคลังออนไลน์ (WH-ONLINE)
                </button>
              </div>}
              <p className="mt-2 text-[11px] text-slate-400">ระบบจะถ่ายยอดปัจจุบันของคลังไว้เป็นยอดอ้างอิง แล้วเดินนับทีละช่อง</p>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {loading ? <LoadingState rows={3} /> : sessions.length === 0 ? (
                <div className="px-3 py-10 text-center text-sm text-slate-400">ยังไม่มีรอบนับ — เปิดรอบใหม่ด้านบน</div>
              ) : (
                <ul className="divide-y divide-slate-50">
                  {sessions.map((s) => {
                    const st = STATUS[s.status] ?? STATUS.counting;
                    return (
                      <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                        <span className="font-mono text-xs">{s.count_no}</span>
                        <span className="min-w-0 flex-1 truncate">{s.warehouse_name ?? s.warehouse_code ?? "—"} <span className="text-xs text-slate-400">{s.created_at?.slice(0, 10)}</span></span>
                        {s.is_trial && <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800"><Icon name="flask" />{t("ทดลอง", "Trial")}</span>}
                        <span className={`rounded border px-2 py-0.5 text-[11px] ${st.cls}`}>{st.label}</span>
                        {s.status === "counting" && (
                          <button onClick={() => setCancelTarget(s)} disabled={statusBusy} className="rounded-md border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50">ยกเลิกรอบ</button>
                        )}
                        {s.status === "cancelled" && (
                          <button onClick={() => void setSessionStatus(s, "reopen")} disabled={statusBusy} className="rounded-md border border-amber-300 px-2.5 py-1 text-xs text-amber-700 hover:bg-amber-50 disabled:opacity-50">เปิดกลับ</button>
                        )}
                        <button onClick={() => void openSession(s.id)} className="rounded-md border border-blue-200 px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-50">
                          {s.status === "counting" ? "นับต่อ" : "ดู"}
                        </button>
                        {(s.parts?.length ?? 0) > 0 && (
                          <div className="w-full pl-1"><CountPartsList countId={s.id} parts={s.parts} editable={s.status === "counting"} me={me} onChanged={loadSessions} compact /></div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : (
          <>
            {/* หัวรอบนับ: สลับรอบได้ทันที */}
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <button onClick={() => { setActive(null); void loadSessions(); }} className="text-sm text-slate-500 hover:text-slate-700">← รอบทั้งหมด</button>
              <select value={active.session.id} onChange={(e) => void openSession(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm sm:flex-none">
                {[active.session, ...counting.filter((s) => s.id !== active.session.id)].map((s) => (
                  <option key={s.id} value={s.id}>{s.count_no}{s.is_trial ? ` · ${t("ทดลอง", "trial")}` : ""} · {s.warehouse_name ?? s.warehouse_code ?? "—"}{activeParts(s.parts).length ? ` · ${activeParts(s.parts).map((p) => p.label).join(" + ")}` : ""}</option>
                ))}
              </select>
              <span className={`rounded border px-2 py-0.5 text-[11px] ${(STATUS[active.session.status] ?? STATUS.counting).cls}`}>{(STATUS[active.session.status] ?? STATUS.counting).label}</span>
              <span className="flex-1" />
              {!isLocked && (
                <button onClick={() => setCancelTarget(active.session)} disabled={statusBusy} className="h-9 rounded-lg border border-red-200 px-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">ยกเลิกรอบ</button>
              )}
              {isCancelled && (
                <button onClick={() => void setSessionStatus(active.session, "reopen")} disabled={statusBusy} className="h-9 rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50">เปิดกลับมานับต่อ</button>
              )}
            </div>

            {activeParts(active.session.parts).length > 0 && (
              <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-700">ส่วนนับในรอบนี้</span>
                  {myHolders.length > 0 && (
                    <button type="button" onClick={() => setOnlyMine((v) => !v)} aria-pressed={onlyMine}
                      className={`h-7 rounded-full border px-2.5 text-xs ${onlyMine ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                      {onlyMine ? "ส่วนของฉัน: ช่องถัดไปพาเดินเฉพาะส่วนนี้" : "ส่วนของฉัน (ปิดอยู่ — เดินทุกช่องของคลัง)"}
                    </button>
                  )}
                </div>
                <CountPartsList countId={active.session.id} parts={active.session.parts} editable={!isLocked} me={me} onChanged={async () => { await reload(); await loadSessions(); }} />
                {!isLocked && <button type="button" onClick={() => { setTrialMode(!!active.session.is_trial); setScopeOpen(true); }} className="mt-1.5 text-xs text-blue-700 hover:underline">＋ เพิ่มส่วนนับจากคลัง 3D</button>}
              </div>
            )}
            {(active.session.is_trial || active.session.trial_converted_at) && (
              <TrialBar session={active.session} canAdjust={canAdjust}
                onChanged={async () => { await reload(); await loadSessions(); }}
                onDiscarded={() => { setActive(null); void loadSessions(); }} />
            )}
            <CountStation key={`${active.session.id}:${stationKey}`} session={active.session} lines={active.lines} newItems={active.newItems} skus={active.skus}
              reload={reload} initialLoc={linkLoc} myHolders={onlyMine ? myHolders : undefined} backHref={backHref} />

            <RoundPanel session={active.session} lines={active.lines} reload={reload} onStatusChange={() => void loadSessions()}
              onGoBin={(code) => { setLinkLoc(code); setStationKey((k) => k + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
              extraActions={!isLocked && (
                <button onClick={() => void addNeeded()} disabled={addingNeeded} title="เติมวัตถุดิบทุกตัวที่ใบสั่งผลิตต้องใช้ เข้ารอบนับนี้ทีเดียว — กดซ้ำได้ ไม่เพิ่มซ้ำ"
                  className="h-8 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                  {addingNeeded ? "กำลังเติม…" : "＋ เติมวัตถุดิบที่ใบสั่งผลิตใช้"}
                </button>
              )} />
          </>
        )}
      </div>

      <ConfirmDialog open={cancelTarget !== null} onClose={() => { if (!statusBusy) setCancelTarget(null); }} loading={statusBusy}
        onConfirm={() => { if (cancelTarget) void setSessionStatus(cancelTarget, "cancel"); }}
        title="ยกเลิกรอบนับนี้?"
        message={`รอบนับ ${cancelTarget?.count_no ?? ""} · คลัง ${cancelTarget?.warehouse_name ?? cancelTarget?.warehouse_code ?? "—"} จะถูกยกเลิก — ไม่กระทบยอดสต๊อก จำนวนที่นับไว้ยังเก็บอยู่ และเปิดกลับมานับต่อได้ภายหลัง`}
        confirmText="ยกเลิกรอบนับ" cancelText="ไม่ยกเลิก" variant="danger" />
      {scopeOpen && (
        <WarehouseScopePickerModal open onClose={() => { if (!scopeSaving) setScopeOpen(false); }} saving={scopeSaving} busy={busy} roundOfZone={roundOfZone}
          me={user ? { email: user.email, name: user.name } : null}
          onConfirm={({ holders, by, by_name }) => openScope({ holders, by, by_name })} />
      )}
      <ConfirmDialog open={overlapAsk !== null} onClose={() => { if (!scopeSaving) setOverlapAsk(null); }} loading={scopeSaving}
        onConfirm={() => { if (overlapAsk) void openScope({ ...overlapAsk.body, allow_overlap: true }); }}
        title="ขอบเขตซ้อนกับคนที่นับอยู่" message={overlapAsk?.text ?? ""} confirmText="นับร่วมกัน" cancelText="กลับไปแก้ขอบเขต" />
    </PlaygroundShell>
  );
}
