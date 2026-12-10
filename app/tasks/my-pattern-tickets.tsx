"use client";

/**
 * 🧵 งานช่าง Pattern ของฉัน — กล่องบนหน้า /tasks (กระดาน WIP) + ชิป "Pattern" บนมือถือ (เจ้าของเลือกแบบ A + ข้อ 2, 5 · 2026-12-10)
 *  • ตั๋วที่ยังไม่ปิดซึ่ง "ฉัน" เป็นช่างที่ถูกมอบหมาย (assignee_id) · ตั๋วไม่มีช่าง = ไม่ขึ้น
 *  • ตั๋ว "รออนุมัติ" ที่ฉันเป็นผู้สั่ง (requester_id) ขึ้นด้วย ป้าย "รอคุณตรวจ"
 *  • กด = เปิดลิ้นชักตั๋วเดิม (app/design/pattern-tickets/ticket-drawer) ทับหน้า ไม่เปลี่ยนหน้า (โหลดตอนกดครั้งแรก)
 *  • อ่านอย่างเดียว — กล่องนี้ไม่แก้ข้อมูลตั๋ว (การเปลี่ยนสถานะทำในลิ้นชักเดิมตามสิทธิ์เดิม)
 * ข้อมูลจาก GET /api/pattern-tickets?view=mine (ด่าน pattern.view เดิม · ไม่มีสิทธิ์ = ไม่โชว์กล่อง)
 * กติกาสถานะ/เลยกำหนด = lib/pattern-tickets · นับวันเกินแบบเดียวกับการ์ดงาน (dueDiffDays ใน ./task-card)
 */
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { isOverdue, patternStatus, ticketTitle, todayBangkok } from "@/lib/pattern-tickets";
import type { Me, TicketRow, TicketType } from "@/app/design/pattern-tickets/types";
import { dueDiffDays } from "./task-card";

// ⚡ ลิ้นชักตั๋ว (~500 บรรทัด + ป๊อปย่อย) โหลดตอนกดตั๋วครั้งแรก
const TicketDrawer = dynamic(() => import("@/app/design/pattern-tickets/ticket-drawer").then((m) => m.TicketDrawer), { ssr: false });

export const PATTERN_TICKETS_HREF = "/design/pattern-tickets";

export type MyPatternTickets = {
  rows: TicketRow[]; types: TicketType[]; me: Me | null;
  /** โหลดครั้งแรกยังไม่เสร็จ */
  loading: boolean;
  error: string | null;
  /** ตั๋วของฉันที่เลยกำหนด (เวลาไทย) — นับรวมในชิป "เลยกำหนด" ของแถบ "ต้องดูวันนี้" */
  overdue: number;
  reload: () => Promise<void>;
};

/** โหลดตั๋วของฉัน (enabled=false = ไม่ยิง เช่น ไม่ได้อยู่กระดาน WIP) · ไม่มีสิทธิ์ (401/403) = รายการว่างเงียบ ๆ */
export function useMyPatternTickets(enabled = true): MyPatternTickets {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<TicketRow[]>([]);
  const [types, setTypes] = useState<TicketType[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await apiFetch("/api/pattern-tickets?view=mine");
      if (res.status === 401 || res.status === 403) { setRows([]); setError(null); return; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
      setRows((j.data ?? []) as TicketRow[]); setTypes((j.types ?? []) as TicketType[]); setMe((j.me ?? null) as Me | null); setError(null);
    } catch (e) {
      const msg = e instanceof Error && e.message && !e.message.startsWith("HTTP") ? e.message : t("โหลดงานช่าง Pattern ไม่สำเร็จ", "Couldn't load pattern tickets");
      setError(msg); toast.error(msg);
    } finally { setLoading(false); }
  }, [t, toast]);

  useEffect(() => { if (enabled) void reload(); }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = todayBangkok();
  const overdue = rows.filter((r) => isOverdue(r.due_date, r.status, today)).length;
  return { rows, types, me, loading, error, overdue, reload };
}

/** ตั๋วใบนี้ "รอฉันตรวจ" ไหม (ฉันเป็นผู้สั่ง + สถานะรออนุมัติ + ไม่ใช่ช่างเอง) */
const waitsMyReview = (r: TicketRow, meId: string | null | undefined) => !!meId && r.status === "review" && r.requester_id === meId && r.assignee_id !== meId;

/** รายการตั๋ว (ใช้ทั้งกล่อง PC และมือถือ) — กด = onOpen(id) */
export function PatternTicketList({ data, onOpen, dense }: { data: MyPatternTickets; onOpen: (id: string) => void; dense?: boolean }) {
  const t = useT();
  const isEn = useLang().lang === "en";
  return (
    <ul className={dense ? "space-y-2" : "divide-y divide-slate-100"}>
      {data.rows.map((r) => {
        const st = patternStatus(r.status);
        const d = r.due_date ? dueDiffDays(r.due_date) : null;
        const review = waitsMyReview(r, data.me?.id);
        return (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.id)}
              className={`flex w-full items-center gap-3 text-left transition-colors ${dense ? "rounded-xl border border-slate-200 bg-white px-3 py-2.5 active:bg-slate-50" : "px-4 py-2.5 hover:bg-violet-50/40"}`}>
              <span className="w-[72px] shrink-0 font-mono text-[11px] text-slate-400">{r.ticket_no ?? "—"}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-800">{ticketTitle(r, isEn)}</span>
                {review && <span className="text-[11px] text-slate-400">{t("ช่าง", "Maker")}: {r.assignee_name ?? "—"}</span>}
              </span>
              {review
                ? <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700"><Icon value="i:eye" className="mr-0.5" />{t("รอคุณตรวจ", "Needs your review")}</span>
                : <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{t(st.th, st.en)}</span>}
              {d != null && (
                <span title={r.due_date ?? ""} className={`w-[64px] shrink-0 text-right text-[11px] whitespace-nowrap ${d < 0 ? "font-semibold text-red-600" : d === 0 ? "font-semibold text-amber-600" : "text-slate-400"}`}>
                  {d < 0 ? t(`เกิน ${-d} วัน`, `${-d}d late`) : d === 0 ? t("ส่งวันนี้", "Due today") : t(`อีก ${d} วัน`, `in ${d}d`)}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** ลิ้นชักตั๋วทับหน้า (id=null = ปิด) · แก้ในลิ้นชักแล้ว → โหลดกล่องใหม่ */
export function PatternTicketDrawerHost({ id, data, onClose }: { id: string | null; data: MyPatternTickets; onClose: () => void }) {
  if (!id) return null;
  return <TicketDrawer id={id} types={data.types} onClose={onClose} onChanged={() => void data.reload()} />;
}

/** กล่องใต้กระดาน WIP (PC) — ว่าง = ซ่อนทั้งกล่อง · data จาก useMyPatternTickets ของหน้าแม่ (ใช้นับ "เลยกำหนด" ด้วย) */
export function MyPatternTicketsBox({ data, accent }: { data: MyPatternTickets; accent?: string }) {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const drawer = <PatternTicketDrawerHost id={openId} data={data} onClose={() => setOpenId(null)} />;
  // ยังโหลดครั้งแรก = ไม่โชว์กล่องว่างแวบ ๆ · ไม่มีตั๋ว = ซ่อน (ลิ้นชักที่เปิดอยู่ไม่หลุด แม้ตั๋วใบสุดท้ายเพิ่งปิด)
  if (data.loading || (!data.error && data.rows.length === 0)) return drawer;
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <p className="text-sm font-semibold text-slate-700"><Icon value="i:ruler-measure" className="mr-1" />{t("งานช่าง Pattern ของฉัน", "My pattern tickets")} · {data.rows.length}
          {data.overdue > 0 && <span className="ml-2 text-xs font-medium text-red-600">{data.overdue} {t("เลยกำหนด", "overdue")}</span>}
        </p>
        <Link href={PATTERN_TICKETS_HREF} style={accent ? { color: accent } : undefined} className="text-xs font-medium text-violet-600 hover:underline">{t("ดูทั้งหมด", "See all")} →</Link>
      </div>
      {data.error ? (
        <ErrorState title={data.error} retrying={retrying} onRetry={() => { setRetrying(true); void data.reload().finally(() => setRetrying(false)); }} />
      ) : retrying ? <LoadingState rows={2} /> : (
        <PatternTicketList data={data} onOpen={setOpenId} />
      )}
      {drawer}
    </section>
  );
}
