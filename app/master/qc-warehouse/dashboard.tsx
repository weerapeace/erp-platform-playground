"use client";

/**
 * แดชบอร์ดบนสุดของหน้าโกดัง QC (เจ้าของเลือก 2026-12-19 · ปฏิทิน A · โซน A · ข้อเสนอ 1-8)
 *   1) ผัง 3D เฉพาะโซน QC    = ของกลาง DeptZone3D (ชั้นวางที่ผูกกับชั้น QC → สีความแน่น + แตะ = กรองชั้นนั้น)
 *   2) ปฏิทินนัดส่ง           = ของกลาง BoardCalendar (ปฏิทินบอร์ดจ่ายงาน) · ดูอย่างเดียว · ทุกงานโรงงาน + ไฮไลต์งานที่อยู่ QC + แถบเลยนัด
 *   3) การ์ดตัวเลขกดกรอง     = ของกลาง StatFilterCards → สลับมุมมอง/ตัวกรองของหน้าเดิม
 *   4) การ์ดของเข้า–ออก QC = ./flow-card (12 ทาง · ตัวเลขจากประวัติจริง)
 * ข้อมูลปฏิทิน: GET /api/mo/work-board (ตัวเดียวกับบอร์ดจ่ายงาน) · แตะงาน = MoStatusModal (ป๊อปสถานะงานผลิตกลาง)
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { StatFilterCards, type StatFilterCard } from "@/components/stat-filter-cards";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import type { DeptZoneHolder } from "@/components/dept-zone-3d";
import { QcFlowCard, type QcFlowGo } from "./flow-card";
import type { QcShelf, QcItem, QcQueueCard } from "@/app/api/qc-warehouse/route";

const DeptZone3D = dynamic(() => import("@/components/dept-zone-3d").then((m) => m.DeptZone3D), { ssr: false });
const BoardCalendar = dynamic(() => import("@/app/master/work-board/board-calendar").then((m) => m.BoardCalendar), { ssr: false });
const QcTvCard = dynamic(() => import("./tv-card").then((m) => m.QcTvCard), { ssr: false });
const MoStatusModal = dynamic(() => import("@/components/mo-status-modal").then((m) => m.MoStatusModal), { ssr: false });

export type QcKpi = "all" | "queue" | "good" | "defect" | "repairing" | "stale";
const STALE_DAYS = 7;
const daysSince = (d?: string | null) => {
  if (!d) return null;
  const t = Date.parse(String(d).slice(0, 10) + "T00:00:00");
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 86400000);
};

type Board = { pending: Parameters<typeof import("@/app/master/work-board/board-calendar").BoardCalendar>[0]["pending"];
  dispatched: Parameters<typeof import("@/app/master/work-board/board-calendar").BoardCalendar>[0]["pending"];
  plans: NonNullable<Parameters<typeof import("@/app/master/work-board/board-calendar").BoardCalendar>[0]["plans"]>;
  workOrders: Parameters<typeof import("@/app/master/work-board/board-calendar").BoardCalendar>[0]["workOrders"];
  departments: { id: string; name: string }[] };

export function QcDashboard({ shelves, items, queue, activeShelf, onPickShelf, kpi, onKpi, onGo }: {
  shelves: QcShelf[];
  items: QcItem[];
  queue: QcQueueCard[];
  /** ชั้น QC ที่กรองอยู่ (จากการแตะชั้นวางในภาพ 3D) */
  activeShelf: string | null;
  onPickShelf: (shelfId: string | null) => void;
  kpi: QcKpi;
  onKpi: (k: QcKpi) => void;
  /** ปุ่มลัดจากการ์ดของเข้า–ออก QC */
  onGo: (to: QcFlowGo) => void;
}) {
  const t = useT();

  // ── 1) 3D: ชั้น QC ที่ผูกชั้นวางไว้ ──
  const holders: DeptZoneHolder[] = useMemo(() => shelves.filter((s) => s.wh_holder_id).map((s) => ({
    id: s.wh_holder_id!, label: s.name, count: items.filter((i) => i.shelf_id === s.id).length, capacity: s.capacity ?? null,
  })), [shelves, items]);
  const activeHolder = shelves.find((s) => s.id === activeShelf)?.wh_holder_id ?? null;
  const pickHolder = useCallback((hid: string | null) => onPickShelf(hid ? shelves.find((s) => s.wh_holder_id === hid)?.id ?? null : null), [shelves, onPickShelf]);

  // ── 2) ปฏิทิน ──
  const [calOpen, setCalOpen] = useUserPref<boolean>("qc_dash_cal_open", true, (v) => (typeof v === "boolean" ? v : null));
  const calToggle = (
    <button type="button" onClick={() => setCalOpen(!calOpen)} aria-expanded={calOpen} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50">
      <Icon name={calOpen ? "chevron-up" : "chevron-down"} />{calOpen ? t("ย่อ", "Collapse") : t("ดูปฏิทิน", "Show calendar")}
    </button>
  );
  const [board, setBoard] = useState<Board | null>(null);
  const [calErr, setCalErr] = useState<string | null>(null);
  const [moOpen, setMoOpen] = useState<string | null>(null);
  const loadBoard = useCallback(async () => {
    setCalErr(null);
    try {
      const r = await apiFetch("/api/mo/work-board"); const j = await r.json();
      if (!r.ok || j.error) throw new Error(r.status === 403 ? t("ไม่มีสิทธิ์ดูปฏิทินผลิต", "No permission to view the production calendar") : j.error || t("โหลดปฏิทินไม่ได้", "Couldn't load the calendar"));
      setBoard({ pending: j.pending ?? [], dispatched: j.dispatched_mos ?? [], plans: j.delivery_plans ?? [], workOrders: j.workOrders ?? [], departments: j.departments ?? [] });
    } catch (e) { setCalErr(e instanceof Error ? e.message : String(e)); }
  }, [t]);
  useEffect(() => { if (calOpen && !board) void loadBoard(); }, [calOpen, board, loadBoard]);
  // งานที่อยู่ QC แล้ว = อยู่ในคิวรอ QC หรือมีของบนชั้น
  const atQc = useMemo(() => new Set([...queue.map((q) => q.mo_no), ...items.map((i) => i.mo_no)].filter((x): x is string => !!x)), [queue, items]);
  const moIdOfNo = useCallback((no: string) => board ? [...board.pending, ...board.dispatched].find((m) => m.mo_no === no)?.id ?? null : null, [board]);

  // ── 3) การ์ดตัวเลข ──
  const stats = useMemo(() => {
    const good = items.filter((i) => i.status === "good").length;
    const defect = items.filter((i) => i.status === "defect").length;
    const repairing = items.filter((i) => i.status === "repairing").length;
    const stale = queue.filter((q) => (daysSince(q.received_at) ?? 0) >= STALE_DAYS).length;
    return { good, defect, repairing, stale };
  }, [items, queue]);
  const cards: StatFilterCard[] = [
    { key: "all", label: t("ทั้งหมด", "All"), value: queue.length + items.length, tone: "neutral", icon: <Icon name="layout-grid" /> },
    { key: "queue", label: t("รอ QC", "Waiting QC"), value: queue.length, tone: "info", icon: <Icon name="inbox" />, keep: true },
    { key: "good", label: t("ของดีบนชั้น", "Good on shelf"), value: stats.good, tone: "success", icon: <Icon name="circle-check" />, keep: true },
    { key: "defect", label: t("ของเสีย", "Defects"), value: stats.defect, tone: "danger", icon: <Icon name="alert-triangle" />, alert: stats.defect > 0, keep: true },
    { key: "repairing", label: t("กำลังซ่อม", "In repair"), value: stats.repairing, tone: "warning", icon: <Icon name="tool" />, keep: true },
    { key: "stale", label: t(`ค้างเกิน ${STALE_DAYS} วัน`, `Waiting > ${STALE_DAYS} days`), value: stats.stale, tone: "warning", icon: <Icon name="clock" />, alert: stats.stale > 0, keep: true },
  ];

  return (
    <div className="contents">{/* ลูก ๆ เข้าไปเรียงในกล่อง flex ของหน้า (order) — ดู page.tsx */}
      <div id="qc-sec-zone" className="order-4 scroll-mt-28"><DeptZone3D dept="QC" holders={holders} activeHolder={activeHolder} onPickHolder={pickHolder} /></div>

      <section id="qc-sec-cal" className="order-1 scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-3">
        {/* หัวบาง (แบบ B · เจ้าของเลือก 2026-12-20): ตอนเปิด หัวข้อ + ปุ่มย่อ ไปอยู่แถวเดียวกับเครื่องมือปฏิทิน */}
        {(!calOpen || !board || calErr) && <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Icon name="calendar" className="text-slate-500" /><span className="text-sm font-semibold text-slate-800">{t("ปฏิทินนัดส่ง", "Delivery calendar")}</span></div>
          {calToggle}
        </div>}
        {calOpen && (
          <div className={board && !calErr ? "" : "mt-2"}>
            {calErr ? <ErrorState title={calErr} onRetry={() => void loadBoard()} />
              : !board ? <LoadingState label={t("กำลังโหลดปฏิทิน…", "Loading calendar…")} boxClassName="py-10 text-center text-slate-400" />
              : <BoardCalendar pending={board.pending} extraMos={board.dispatched} plans={board.plans} workOrders={board.workOrders} departments={board.departments}
                  canEdit={false} moGroups={[]} groupOf={() => null} hideSearch slimHead dimPast greyShipped
                  slimTitle={<span className="mr-1 inline-flex items-center gap-1.5" title={t("สีเขียวน้ำทะเล = อยู่ QC แล้ว", "Teal = already at QC")}><Icon name="calendar" className="text-slate-500" /><span className="text-sm font-semibold text-slate-800">{t("นัดส่ง", "Delivery")}</span></span>}
                  slimRight={calToggle} highlightMoNos={atQc} highlightLabel={t("อยู่ QC", "At QC")}
                  onOpenMO={(id) => setMoOpen(id)} onOpenWO={(woId) => { const w = board.workOrders.find((x) => x.id === woId); const id = w ? moIdOfNo(w.mo_no) : null; if (id) setMoOpen(id); }}
                  onReload={() => loadBoard()} />}
          </div>
        )}
      </section>

      <div id="qc-sec-flow" className="order-5 scroll-mt-28"><QcFlowCard now={{ queue: queue.reduce((s, q) => s + (Number(q.remaining) || 0), 0), good: items.filter((i) => i.status === "good").reduce((s, i) => s + (Number(i.qty) || 0), 0), defect: items.filter((i) => i.status === "defect").reduce((s, i) => s + (Number(i.qty) || 0), 0), repairing: items.filter((i) => i.status === "repairing").reduce((s, i) => s + (Number(i.qty) || 0), 0) }} onGo={onGo} /></div>

      {/* จอทีวีมาก่อนตัวเลข (เจ้าของขอ 2026-12-20) · ตัวเลข = ตัวกรองของตารางข้างล่าง จึงอยู่ติดตาราง */}
      <div id="qc-sec-tv" className="order-6 scroll-mt-28"><QcTvCard /></div>
      <div id="qc-sec-kpi" className="order-2 scroll-mt-28"><StatFilterCards cards={cards} value={kpi} onChange={(k) => onKpi(k as QcKpi)} tinted /></div>
      {moOpen && <MoStatusModal moId={moOpen} onClose={() => setMoOpen(null)} onChanged={() => void loadBoard()} />}
    </div>
  );
}
