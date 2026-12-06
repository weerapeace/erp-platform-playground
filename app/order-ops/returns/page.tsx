"use client";

// ============================================================
// ↩️ รับคืน & ยกเลิก — /order-ops/returns (แอปขายออนไลน์ · เจ้าของเลือก 2026-11-29: สต็อกแบบ A + ข้อเสนอ 1,2,3,4,5,7)
// แท็บ: สแกนรับคืน (ค่าเริ่ม · ซ้ายสุด — สเปก 6 ธ.ค. 3.1) · ออเดอร์ยกเลิก/คืน (?tab=list) · ปัญหา ส่งผิด/สินค้ามีปัญหา (?tab=problems · &chat=<ห้อง>&order=<id> จากหน้าแชท)
//       · คำขอคืนเงินจากเมล (IG International) (?tab=refunds · เฉพาะร้านที่ยังไม่ต่อ Shopee API — 3.2) · รายงาน (?tab=report · ของคืน / ส่งผิด)
// กติกา lib/order-returns · API /api/order-ops/returns · ชิ้นส่วน components/order-returns · พิมพ์ /print/return-receipt
// ⚠️ ไม่แตะสต็อก ไม่เปลี่ยนสถานะออเดอร์ ไม่ส่งอะไรขึ้นร้าน — จดผลรับคืนลง after_sales_cases (kind return) เท่านั้น
// ============================================================

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState, ErrorState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { ReturnStation, returnClipStore } from "@/components/order-returns/station";
import { ReturnsList, type ListData } from "@/components/order-returns/list";
import { AlertDaysModal, RefundRequests, ReturnReportView } from "@/components/order-returns/extras";
import { LocalClipsPanel } from "@/components/packing-station/local-clips";
import { ProblemsTab, type EditorInit } from "@/components/order-returns/problems";
import { ProblemReportView } from "@/components/order-returns/problem-report";

type Tab = "list" | "scan" | "problems" | "refunds" | "report";
const TABS: [Tab, string][] = [["scan", "สแกนรับคืน"], ["list", "ออเดอร์ยกเลิก/คืน"], ["problems", "ปัญหา"], ["refunds", "คำขอคืนเงินจากเมล"], ["report", "รายงาน"]];

export default function ReturnsPage() {
  const { permsReady } = useAuth();
  const canView = usePermission("order_ops.view");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 py-3 sm:px-4">
        {!permsReady ? <LoadingState label="กำลังตรวจสิทธิ์…" />
          : !canView ? <AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูงานหลังขาย (order_ops.view)" />
          : <Suspense fallback={<LoadingState />}><Body /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}

function Body() {
  const { user } = useAuth();
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const canManage = usePermission("order_ops.manage");
  const router = useRouter();
  const sp = useSearchParams();
  // ลิงก์จากหน้าแชท/ปัญหาของสินค้า (?chat= ?order= ?case= ?inbox=) ไม่มี tab = เปิดแท็บปัญหาเหมือนเดิม
  const fromProblem = !!(sp.get("chat") || sp.get("order") || sp.get("case") || sp.get("inbox"));
  const tab = (TABS.some(([k]) => k === sp.get("tab")) ? sp.get("tab") : fromProblem ? "problems" : "scan") as Tab;
  const setTab = (t: Tab) => router.replace(t === "scan" ? "/order-ops/returns" : `/order-ops/returns?tab=${t}`, { scroll: false });

  const [data, setData] = useState<ListData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [pending, setPending] = useState<{ code: string; at: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clipsOpen, setClipsOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/order-ops/returns");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j as ListData);
    } catch (e) { setError((e as Error).message || "โหลดรายการไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    apiFetch("/api/order-ops/returns?options=1").then((r) => r.json()).then((j: { reasons?: string[] }) => setReasons(j.reasons ?? [])).catch(() => {});
  }, []);

  // แท็บปัญหา: ป้ายจำนวนเรื่องที่ยังไม่ปิด · มาจากหน้าแชท (?chat=…&order=…) = เปิดฟอร์มให้เอง (ข้อเสนอ 2)
  const [problemOpen, setProblemOpen] = useState(0);
  const [reportKind, setReportKind] = useState<"returns" | "problems">("returns");
  const [problemInit] = useState<EditorInit | null>(() => {
    const chat = sp.get("chat"); const order = sp.get("order"); const inbox = sp.get("inbox") ?? ""; const caseId = sp.get("case") ?? "";
    if (chat || order) return { chat, order };
    if (/^[0-9a-f-]{36}$/i.test(caseId)) return { caseId };                 // ?case=<id> = ลิงก์ "ดูเรื่อง" จากปัญหาของสินค้า
    if (/^[0-9a-f-]{36}$/i.test(inbox)) return { draftId: inbox };          // ?inbox=<ร่าง> = ปุ่ม "เปิดเรื่องเลย" บนการ์ดบอท
    return inbox ? { openInbox: true } : null;                               // ?inbox=1 = ลิงก์ "ดูทั้งหมด" → เปิดกล่อง "จากไลน์"
  });
  useEffect(() => {
    apiFetch("/api/order-ops/problems?count=1").then((r) => r.json()).then((j: { open?: number }) => setProblemOpen(j.open ?? 0)).catch(() => {});
  }, []);
  const onProblemCount = useCallback((n: number) => setProblemOpen(n), []);

  const scan = (code: string) => { setPending({ code, at: Date.now() }); setTab("scan"); };
  const waiting = data?.rows.filter((r) => r.bucket === "waiting").length ?? 0;
  const overdue = data?.rows.filter((r) => r.overdue).length ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">รับคืน & ยกเลิก</h1>
          <p className="text-sm text-slate-500">ออเดอร์ยกเลิก/คืนจากทุกร้าน · สแกนกล่องคืน อัดคลิปตอนแกะ ติ๊กของที่ได้คืน · ยังไม่แตะสต็อก (จดไว้ก่อน)</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setClipsOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"><Icon name="movie" /> คลิปในเครื่องนี้</button>
          <Link href="/order-ops/after-sales?kind=return" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"><Icon name="tool" /> ซ่อม/คืน (ถังขยะ · แก้ละเอียด)</Link>
        </div>
      </div>

      <ScrollTabs activeKey={tab}>
        {TABS.map(([k, label]) => (
          <button key={k} data-tab-key={k} type="button" onClick={() => setTab(k)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
            {k === "refunds" ? `${label} (${data?.email_shops?.length ? data.email_shops.join(", ") : "IG International"})` : label}
            {k === "list" && waiting > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${overdue ? "bg-red-500 text-white" : "bg-amber-100 text-amber-800"}`}>{waiting}</span>}
            {k === "problems" && problemOpen > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-800">{problemOpen}</span>}
            {k === "refunds" && (data?.email_unlinked ?? 0) > 0 && <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 text-[11px] text-slate-700">{data?.email_unlinked}</span>}
          </button>
        ))}
      </ScrollTabs>

      {tab === "scan" && (canEdit
        ? <ReturnStation userName={user?.name || user?.email || "ไม่ทราบชื่อ"} reasons={reasons} onSaved={() => void load()} active={tab === "scan"} pending={pending} />
        : <AccessDenied message="บันทึกรับคืนต้องมีสิทธิ์แก้งานหลังขาย (order_ops.edit)" />)}
      {tab === "list" && (error ? <ErrorState title={error} onRetry={() => void load()} /> : !data ? <LoadingState /> : (
        <ReturnsList data={data} reload={() => void load()} onScan={scan} canDelete={canDelete} canManage={canManage} onSettings={() => setSettingsOpen(true)} />
      ))}
      {tab === "problems" && <ProblemsTab canEdit={canEdit} canDelete={canDelete} initial={problemInit} onCount={onProblemCount} />}
      {tab === "refunds" && <RefundRequests onLinked={() => void load()} />}
      {tab === "report" && (
        <div className="space-y-3">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-sm">
            {([["returns", "ของคืน"], ["problems", "ส่งผิด / ปัญหา"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setReportKind(k)} className={`rounded-md px-3 py-1 ${reportKind === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{l}</button>
            ))}
          </div>
          {reportKind === "returns" ? <ReturnReportView /> : <ProblemReportView />}
        </div>
      )}

      <AlertDaysModal open={settingsOpen} current={data?.alert_days ?? 10} onClose={() => setSettingsOpen(false)} onSaved={() => void load()} />
      <ERPModal open={clipsOpen} onClose={() => setClipsOpen(false)} title="คลิปรับคืนในเครื่องนี้" size="lg">
        <LocalClipsPanel keepDays={120} store={returnClipStore} filePrefix="return" />
      </ERPModal>
    </div>
  );
}
