"use client";

/**
 * ⚠️ ลิ้นชัก "เรื่องจากไลน์" ในแท็บปัญหา (เจ้าของเลือก 2026-11-30: แบบ A เหมือนกล่องงานออกแบบ + ข้อเสนอ 1-5)
 *   รอเปิดเรื่อง → "เปิดเรื่อง" = ฟอร์มเรื่องปัญหาเดิม กรอกให้แล้ว (หน้าแม่เปิด ProblemEditor init.inbox)
 *   "รวมกับเรื่อง…" = ร่างอื่นที่รอ / เรื่องที่เปิดแล้ว (ย้อนได้) · "ไม่ใช่เรื่อง" = กู้คืนได้ · ระบบย้ายข้อความคุยเล่นให้เอง
 * API: /api/order-ops/problems/line-inbox · ของกลาง: Drawer · ERPModal · LineGroupSetup · toast ย้อนกลับ · HoverImage
 * แบบเดียวกับ components/design-dashboard/line-inbox.tsx (กล่องงานออกแบบจากไลน์)
 * แท็บ "ตั้งค่าบอท" (แอดมิน · รอบ 3) = ข้อความที่บอทตอบ + ถามรหัสสินค้า → components/order-returns/problem-bot-settings
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { Drawer, ERPModal } from "@/components/modal";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { HoverImage } from "@/components/hover-image";
import { LineGroupSetup } from "@/components/line-group-setup";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { isProblemOpen, maskPhone, problemStatusLabel, problemSummary, problemTypeLabel } from "@/lib/order-problems";
import type { ProblemInboxItem, ProblemInboxTab } from "@/lib/order-problem-line";
import type { ProblemRow } from "@/lib/order-problems-server";
import { ProblemBotSettingsPanel } from "./problem-bot-settings";

const API = "/api/order-ops/problems/line-inbox";
const patch = (body: Record<string, unknown>) => apiFetch(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const TABS: [ProblemInboxTab, string][] = [["pending", "รอเปิดเรื่อง"], ["rejected", "ไม่ใช่เรื่อง"], ["converted", "เปิดเรื่องแล้ว"]];
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "-");

/** จำนวนร่างที่รอ + ตั้งกลุ่มแล้วหรือยัง (ป้ายบนปุ่ม) */
export function useProblemInboxCount(reloadKey: number): { pending: number; ready: boolean } {
  const [s, setS] = useState({ pending: 0, ready: true });
  useEffect(() => {
    apiFetch(`${API}?count=1`).then((r) => r.json()).then((j: { pending?: number; group_ready?: boolean }) => setS({ pending: j.pending ?? 0, ready: j.group_ready !== false })).catch(() => {});
  }, [reloadKey]);
  return s;
}

export function ProblemLineInbox({ open, onClose, canEdit, isAdmin, problems, onConvert, onChanged }: {
  open: boolean; onClose: () => void; canEdit: boolean; isAdmin: boolean;
  /** เรื่องปัญหาที่มีอยู่ (ให้เลือกตอน "รวมกับเรื่อง…") */
  problems: ProblemRow[];
  onConvert: (it: ProblemInboxItem) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<ProblemInboxTab>("pending");
  const [items, setItems] = useState<ProblemInboxItem[]>([]);
  const [counts, setCounts] = useState<Record<ProblemInboxTab, number>>({ pending: 0, rejected: 0, converted: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mergeFrom, setMergeFrom] = useState<ProblemInboxItem | null>(null);
  const [setupKey, setSetupKey] = useState(0);
  const [botOpen, setBotOpen] = useState(false);   // แท็บ "ตั้งค่าบอท" (แอดมิน · ข้อความที่บอทตอบในกลุ่ม)

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`${API}?tab=${tab}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setItems(j.items ?? []); setCounts(j.counts ?? { pending: 0, rejected: 0, converted: 0 });
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [tab]);
  useEffect(() => { if (open) void load(); }, [open, load]);

  const act = async (it: ProblemInboxItem, action: "reject" | "restore") => {
    setBusy(it.id);
    try {
      const r = await patch({ id: it.id, action });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "ทำไม่สำเร็จ"); return; }
      if (action === "reject") {
        toast.action("ย้ายไป \"ไม่ใช่เรื่อง\" แล้ว", "ย้อนกลับ", async () => { const u = await patch({ id: it.id, action: "restore" }); if (u.ok) { void load(); onChanged(); } else toast.error("ย้อนกลับไม่สำเร็จ"); }, { ms: 8000 });
      } else toast.success("กู้คืนเข้ากล่องรอเปิดเรื่องแล้ว");
      void load(); onChanged();
    } finally { setBusy(null); }
  };

  return (
    <>
      <Drawer open={open} onClose={onClose} size="lg" storageKey="problem-line-inbox" title="เรื่องจากไลน์"
        description="ข้อความ + รูปที่ส่งต่อเข้ากลุ่มไลน์แจ้งปัญหาออเดอร์ — ตรวจแล้วกดเปิดเรื่อง"
        headerActions={() => (
          <button type="button" onClick={() => { void load(); setSetupKey((k) => k + 1); }} title="รีเฟรช" aria-label="รีเฟรช"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="refresh" /></button>
        )}>
        <div className="space-y-3">
          {isAdmin && (
            <LineGroupSetup slot="problem_intake" setupUrl={`${API}?setup=1`} reloadKey={setupKey}
              onOpenConsole={() => window.open("/admin/line", "_blank")} onChanged={onChanged}
              text={{
                purpose: "แจ้งปัญหาออเดอร์",
                readyNote: "ส่งต่อแชทลูกค้า (ข้อความ + รูป) ในกลุ่มนี้ ของคนเดิมภายในเวลาที่ตั้ง (เริ่มต้น 5 นาที) รวมเป็นเรื่องเดียว บอทตอบเป็นการ์ดพร้อมปุ่มเปิดเรื่อง (ไม่เสียโควตา · แก้ข้อความที่แท็บ \"ตั้งค่าบอท\") · เรื่องถัดไปพิมพ์ \"เรื่องใหม่\" นำหน้า · ข้อความคุยเล่นระบบย้ายไป \"ไม่ใช่เรื่อง\" ให้เอง",
                pickHint: "แนะนำกลุ่มที่ใช้แจ้งปัญหาออเดอร์อย่างเดียว — ทุกข้อความและรูปในกลุ่มที่เลือกจะเข้ากล่องนี้",
                busyWarn: "กลุ่มนี้ใช้กับระบบอื่นอยู่ — ข้อความ/รูปเรื่องอื่นจะเข้ากล่องเรื่องปัญหาด้วย",
              }} />
          )}
          <div className="flex flex-wrap gap-1.5">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" onClick={() => { setTab(k); setBotOpen(false); }}
                className={`h-8 rounded-full border px-3 text-xs font-medium ${tab === k && !botOpen ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                {l} <span className="ml-0.5 opacity-70">{counts[k]}</span>
              </button>
            ))}
            {isAdmin && (
              <button type="button" onClick={() => setBotOpen(true)}
                className={`h-8 rounded-full border px-3 text-xs font-medium ${botOpen ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                <Icon name="settings" /> ตั้งค่าบอท
              </button>
            )}
          </div>
          {botOpen ? <ProblemBotSettingsPanel /> : <>
          {tab !== "pending" && <p className="text-[11px] text-slate-400">แสดง 30 วันล่าสุด</p>}
          {loading && !items.length ? <LoadingState />
            : error ? <ErrorState title="โหลดกล่องไม่สำเร็จ" hint={error} onRetry={() => void load()} />
            : !items.length ? (
              <EmptyState icon={<Icon name="brand-line" />} title={tab === "pending" ? "ยังไม่มีเรื่องรอเปิด" : "ไม่มีรายการ"}
                hint={tab === "pending" ? "ส่งต่อแชทลูกค้า (ข้อความ + รูป) เข้ากลุ่มไลน์แจ้งปัญหาออเดอร์ แล้วเรื่องจะโผล่ที่นี่" : undefined} />
            ) : (
              <ul className="space-y-2">
                {items.map((it) => <InboxCard key={it.id} it={it} canEdit={canEdit} busy={busy === it.id} onConvert={() => onConvert(it)} onAct={(a) => void act(it, a)} onMerge={() => setMergeFrom(it)} />)}
              </ul>
            )}
          </>}
        </div>
      </Drawer>
      {mergeFrom && (
        <MergeModal from={mergeFrom} drafts={items.filter((x) => x.status === "pending" && x.id !== mergeFrom.id)} problems={problems}
          onClose={() => setMergeFrom(null)} onDone={() => { setMergeFrom(null); void load(); onChanged(); }} />
      )}
    </>
  );
}

function InboxCard({ it, canEdit, busy, onConvert, onAct, onMerge }: {
  it: ProblemInboxItem; canEdit: boolean; busy: boolean; onConvert: () => void; onAct: (a: "reject" | "restore") => void; onMerge: () => void;
}) {
  const [more, setMore] = useState(false);
  const p = it.parsed ?? {};
  const chip = "rounded-full px-2 py-0.5 text-[11px]";
  const long = (it.text ?? "").length > 160;
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-[11px] text-slate-400">{it.sender_name ?? "ไลน์"} · {when(it.last_message_at)}</div>
      {it.text && <p className={`mt-0.5 whitespace-pre-line text-sm text-slate-800 ${!more && long ? "line-clamp-3" : ""}`}>{it.text}</p>}
      {long && <button type="button" onClick={() => setMore((v) => !v)} className="text-[11px] text-sky-700 underline">{more ? "ย่อ" : "ดูทั้งหมด"}</button>}
      {it.image_keys.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">{it.image_keys.map((k) => <HoverImage key={k} url={r2ImageUrl(k, 160)} size={48} rounded="rounded-md" />)}</div>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1">
        {it.order_no ? <span className={`${chip} bg-emerald-50 text-emerald-800`}>ออเดอร์ {it.order_no}</span>
          : <span className={`${chip} bg-amber-50 text-amber-800`}>{p.codes ? "เจอเลข แต่ไม่พบออเดอร์ในระบบ" : "ยังไม่เจอเลขออเดอร์"}</span>}
        {p.type && <span className={`${chip} bg-slate-100 text-slate-600`}>น่าจะ: {problemTypeLabel(p.type)}</span>}
        {it.sku_code && <span className={`${chip} bg-sky-50 text-sky-800`} title={it.sku_name ?? undefined}>สินค้า {it.sku_code}</span>}
        {(p.phones ?? []).slice(0, 1).map((ph) => <span key={ph} className={`${chip} bg-slate-100 text-slate-600`}>เบอร์ {maskPhone(ph)}</span>)}
        {(p.trackings ?? []).slice(0, 1).map((t) => <span key={t} className={`${chip} bg-slate-100 text-slate-600`}>พัสดุ {t}</span>)}
        {it.dups.map((d, i) => <span key={i} className={`${chip} bg-amber-50 text-amber-800`}><Icon name="alert-triangle" /> อาจซ้ำ: {d.label}</span>)}
      </div>
      {it.status === "converted" && <p className="mt-1.5 text-xs text-emerald-700"><Icon name="check" /> เปิดเรื่องแล้ว{it.converted_by_name ? ` · ${it.converted_by_name}` : ""} · {when(it.converted_at)}</p>}
      {it.status === "rejected" && <p className="mt-1.5 text-xs text-slate-500">ไม่ใช่เรื่อง · {it.rejected_by === "ระบบ" ? "ระบบย้ายให้ (ข้อความคุยเล่น)" : it.rejected_by}{it.reject_reason && it.rejected_by !== "ระบบ" ? ` · ${it.reject_reason}` : ""}</p>}
      {canEdit && (
        <div className="mt-2 flex flex-wrap justify-end gap-1.5">
          {it.status === "pending" && <>
            <button type="button" disabled={busy} onClick={() => onAct("reject")} className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">ไม่ใช่เรื่อง</button>
            <button type="button" disabled={busy} onClick={onMerge} title="รูปที่ส่งตามมาทีหลัง / คนอื่นส่งช่วย — รวมเข้าร่างอื่นหรือเรื่องที่เปิดแล้ว"
              className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="link" /> รวมกับเรื่อง…</button>
            <button type="button" disabled={busy} onClick={onConvert} className="h-8 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"><Icon name="plus" /> เปิดเรื่อง</button>
          </>}
          {it.status === "rejected" && <button type="button" disabled={busy} onClick={() => onAct("restore")} className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">กู้คืน</button>}
        </div>
      )}
    </li>
  );
}

/** "รวมกับเรื่อง…" — ร่างอื่นที่รอ หรือเรื่องปัญหาที่เปิดแล้ว (ออเดอร์เดียวกันขึ้นก่อน · ป้ายแนะนำ) */
function MergeModal({ from, drafts, problems, onClose, onDone }: { from: ProblemInboxItem; drafts: ProblemInboxItem[]; problems: ProblemRow[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const cases = useMemo(() => {
    const s = q.trim().toLowerCase();
    return problems.filter((r) => isProblemOpen(r.status) || r.platform_order_id === from.order_id)
      .filter((r) => !s || `${r.order_no} ${r.customer_name ?? ""} ${problemSummary(r.problem_type, r.problem_items)}`.toLowerCase().includes(s))
      .sort((a, b) => Number(b.platform_order_id === from.order_id && !!from.order_id) - Number(a.platform_order_id === from.order_id && !!from.order_id))
      .slice(0, 30);
  }, [problems, q, from.order_id]);
  const go = async (target: { target_inbox_id?: string; target_case_id?: string }, label: string) => {
    setBusy(true);
    try {
      const r = await patch({ id: from.id, action: "merge", ...target });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "รวมไม่สำเร็จ"); return; }
      if (target.target_case_id) {
        toast.action(`รวมเข้าเรื่อง ${label} แล้ว · รูป ${j.images ?? 0}`, "ย้อนกลับ", async () => {
          const u = await patch({ id: from.id, action: "undo_attach", case_id: target.target_case_id, before: j.before });
          if (u.ok) { toast.success("ย้อนแล้ว"); onDone(); } else toast.error(((await u.json().catch(() => ({}))) as { error?: string }).error || "ย้อนกลับไม่สำเร็จ");
        }, { ms: 10_000 });
      } else toast.success(`รวมเข้าร่าง ${j.target_label ?? ""} แล้ว · รูป ${j.images ?? 0}`);
      onDone();
    } finally { setBusy(false); }
  };
  const row = "flex w-full items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs hover:bg-slate-50 disabled:opacity-50";
  return (
    <ERPModal open onClose={onClose} title="รวมกับเรื่อง…" size="md" defaultExpanded={false} storageKey="problem-line-inbox-merge">
      <p className="mb-2 text-xs text-slate-500">รูป {from.image_keys.length} รูป{from.text ? " + ข้อความ" : ""} จาก {from.sender_name ?? "ไลน์"} จะย้ายไปรวมกับเรื่องที่เลือก</p>
      {drafts.length > 0 && (
        <div className="mb-3">
          <p className="mb-1 text-xs font-medium text-slate-500">ร่างอื่นที่รอเปิดเรื่อง</p>
          <div className="space-y-1">{drafts.map((d) => (
            <button key={d.id} type="button" disabled={busy} onClick={() => void go({ target_inbox_id: d.id }, d.order_no ?? d.sender_name ?? "")} className={row}>
              <span className="min-w-0 flex-1 truncate">{d.order_no ? <span className="font-mono">{d.order_no}</span> : "ยังไม่รู้ออเดอร์"} · {d.sender_name ?? "ไลน์"} · {d.text?.slice(0, 40) ?? `รูป ${d.image_keys.length}`}</span>
              {from.order_id && d.order_id === from.order_id && <span className="rounded-full bg-sky-50 px-2 text-[10px] text-sky-700">แนะนำ</span>}
            </button>
          ))}</div>
        </div>
      )}
      <p className="mb-1 text-xs font-medium text-slate-500">เรื่องปัญหาที่เปิดแล้ว</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเลขออเดอร์ / ชื่อ" className="mb-1.5 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
      <div className="max-h-72 space-y-1 overflow-y-auto">
        {cases.length ? cases.map((c) => (
          <button key={c.id} type="button" disabled={busy} onClick={() => void go({ target_case_id: c.id }, c.order_no)} className={row}>
            <span className="min-w-0 flex-1 truncate"><span className="font-mono">{c.order_no}</span> · {problemTypeLabel(c.problem_type)} · {problemStatusLabel(c.status)}</span>
            {from.order_id && c.platform_order_id === from.order_id && <span className="rounded-full bg-sky-50 px-2 text-[10px] text-sky-700">แนะนำ</span>}
          </button>
        )) : <p className="text-xs text-slate-400">ไม่มีเรื่องที่ตรง</p>}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">รวมเข้าเรื่องที่เปิดแล้ว: รูปต่อท้ายรูปเดิม · ข้อความต่อท้าย &quot;ข้อมูลจากลูกค้า&quot; · กดย้อนกลับได้</p>
    </ERPModal>
  );
}
