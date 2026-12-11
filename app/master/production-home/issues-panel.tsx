"use client";

/**
 * แผง "ไม่เรียบร้อย" ของแดชบอร์ดผลิต — ปุ่มแดง (ตัวเลขรวม) มุมขวาบน → ลิ้นชักขวา (มือถือเต็มจอ) แบ่งกอง พับ/กางได้
 *   กติกากลาง lib/mo-issues · ข้อมูล /api/mo/issues-board · กองเทียบใบสั่งขายมาจากหน้า (lib/mo-so-match) — กด "จัดการ" = กรองตารางหลัก
 *   ปุ่มจัดการใช้ API เดิม: ปิด/ยกเลิก /api/mo/bulk-status (กฎกลาง) · เลื่อนกำหนด /api/mo/bulk-due-date · ใส่แบรนด์ MissingBrandModal
 *   ทุกการกระทำ: หน้ายืนยัน + ย้อนกลับในแจ้งผล · "ไม่ต้องเตือน" ต้องใส่เหตุผล กดคืนได้ · แอดมินตั้งเกณฑ์เดือน/เปิดปิดกอง (ui_config admin_mo_issues)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Drawer, ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { ISSUE_PILES, ISSUE_SETTINGS_KEY, SO_ISSUE_PILES, issuePileLabel, whyNotAutoClosed, type IssueItem, type IssuePile, type IssueSettings } from "@/lib/mo-issues";
import type { MatchPile } from "@/lib/mo-so-match";

type Resp = {
  items: IssueItem[]; counts: Record<IssuePile, number> | null; ignored_counts?: Record<IssuePile, number>;
  settings?: IssueSettings; can?: { status: boolean; due: boolean; ignore: boolean }; error: string | null;
};
type T = (th: string, en: string) => string;

/** ข้อมูลกองไม่เรียบร้อย (โหลดทีหลัง ไม่ถ่วงหน้า) */
export function useMoIssues() {
  const [data, setData] = useState<Resp | null>(null);
  const reload = useCallback(async () => {
    try { const r = await apiFetch("/api/mo/issues-board"); setData(await r.json()); } catch { /* ปุ่มยังไม่โชว์ตัวเลข */ }
  }, []);
  useEffect(() => { const id = setTimeout(() => void reload(), 500); return () => clearTimeout(id); }, [reload]);
  const total = data?.counts ? ISSUE_PILES.reduce((s, p) => s + (data.counts?.[p] ?? 0), 0) : null;
  return { data, reload, total };
}

export function IssuesButton({ count, onClick }: { count: number | null; onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md bg-rose-600 text-white hover:bg-rose-700">
      <Icon name="warning" />{t("ไม่เรียบร้อย", "Needs attention")}
      <span className="min-w-[22px] px-1.5 rounded-full bg-white/25 text-xs font-semibold">{count == null ? "…" : count}</span>
    </button>
  );
}

const PREVIEW = 5;

export function IssuesPanel({ open, onClose, data, reload, soCounts, onPickSoPile, onOpenMo, onSetBrand, focusPile }: {
  open: boolean; onClose: () => void; data: Resp | null; reload: () => Promise<void>;
  soCounts: Partial<Record<MatchPile, number>> | null;
  /** กด "จัดการ" ที่กองเทียบใบสั่งขาย → หน้ากรองตารางหลัก */
  onPickSoPile: (p: MatchPile) => void;
  onOpenMo: (moId: string) => void;
  onSetBrand: () => void;
  /** เปิดจากการ์ดกองบนแดชบอร์ด → กางเฉพาะกองนั้น (กองอื่นพับ) */
  focusPile?: IssuePile | null;
}) {
  const t = useT();
  const toast = useToast();
  const { can, permsReady } = useAuth();
  const isAdmin = permsReady && can("admin.users" as Parameters<typeof can>[0]);
  const [showIgnored, setShowIgnored] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!open) return;
    setCollapsed(focusPile ? Object.fromEntries(ISSUE_PILES.map((p) => [p, p !== focusPile])) : {});
    if (focusPile) setExpanded((cur) => ({ ...cur, [focusPile]: true }));
  }, [open, focusPile]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "close"; items: IssueItem[] } | null>(null);
  const [reasonFor, setReasonFor] = useState<{ kind: "cancel" | "ignore"; items: IssueItem[]; reason: string } | null>(null);
  const [dueFor, setDueFor] = useState<{ items: IssueItem[]; date: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const items = useMemo(() => (data?.items ?? []).filter((i) => showIgnored || !i.ignored), [data, showIgnored]);
  const byPile = useMemo(() => {
    const m = new Map<IssuePile, IssueItem[]>();
    for (const i of items) m.set(i.pile, [...(m.get(i.pile) ?? []), i]);
    return m;
  }, [items]);
  const soTotal = SO_ISSUE_PILES.reduce((s, p) => s + (soCounts?.[p] ?? 0), 0);
  const total = (data?.counts ? ISSUE_PILES.reduce((s, p) => s + (data.counts?.[p] ?? 0), 0) : 0) + soTotal;
  const canStatus = !!data?.can?.status, canDue = !!data?.can?.due, canIgnore = !!data?.can?.ignore;
  const off = data?.settings?.off ?? [];

  const toggle = (k: string) => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const selectedIn = (pile: IssuePile) => (byPile.get(pile) ?? []).filter((i) => sel.has(i.key));
  const post = async (url: string, body: unknown, method = "POST") => {
    const r = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) throw Object.assign(new Error(j?.error || t("ทำไม่สำเร็จ", "Failed")), { details: j });
    return j;
  };
  const after = async () => { setSel(new Set()); await reload(); };

  /** ปิด / ยกเลิก ผ่านกฎกลาง → รายงานใบที่ข้าม + ย้อนกลับ */
  const runStatus = async (action: "close" | "cancel", list: IssueItem[], reason?: string) => {
    const uniq = [...new Map(list.map((i) => [i.mo_id, i])).values()];
    setBusy(true);
    try {
      const j = await post("/api/mo/bulk-status", { ids: uniq.map((i) => i.mo_id), action, reason });
      const updated = (j.updated ?? []) as { id: string; mo_no: string }[];
      const skipped = (j.skipped ?? []) as { mo_no: string | null; reason: string }[];
      if (skipped.length) toast.error(t(`ข้าม ${skipped.length} ใบ (ไม่ผ่านกฎ)`, `Skipped ${skipped.length} (rule not met)`), { details: skipped.map((s) => `${s.mo_no ?? "?"}: ${s.reason}`).join("\n") });
      if (updated.length) {
        const old = updated.map((u) => ({ id: u.id, status: uniq.find((i) => i.mo_id === u.id)?.status ?? "draft" }));
        toast.undo(action === "close" ? t(`ปิดใบแล้ว ${updated.length} ใบ`, `Closed ${updated.length}`) : t(`ยกเลิกแล้ว ${updated.length} ใบ`, `Cancelled ${updated.length}`),
          async () => { try { await post("/api/mo/issues-board", { action: "reopen", items: old }); await reload(); } catch (e) { toast.error((e as Error).message); } });
      }
      await after();
    } catch (e) { toast.error((e as Error).message, { details: (e as { details?: unknown }).details }); }
    finally { setBusy(false); setConfirm(null); setReasonFor(null); }
  };

  const runIgnore = async (list: IssueItem[], reason: string) => {
    const keys = list.map((i) => i.key);
    setBusy(true);
    try {
      await post("/api/mo/issues-board", { action: "ignore", keys, reason });
      toast.undo(t(`ไม่ต้องเตือน ${keys.length} รายการ`, `Muted ${keys.length}`), async () => { await post("/api/mo/issues-board", { action: "unignore", keys }); await reload(); });
      await after();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); setReasonFor(null); }
  };
  const runUnignore = async (list: IssueItem[]) => {
    try { await post("/api/mo/issues-board", { action: "unignore", keys: list.map((i) => i.key) }); toast.success(t("กลับมาเตือนแล้ว", "Restored")); await after(); }
    catch (e) { toast.error((e as Error).message); }
  };

  /** เลื่อนกำหนด — ย้อนกลับ = คืนวันเดิมรายใบ (จัดกลุ่มตามวันเดิม) */
  const runDue = async (list: IssueItem[], date: string) => {
    const uniq = [...new Map(list.map((i) => [i.mo_id, i])).values()];
    setBusy(true);
    try {
      await post("/api/mo/bulk-due-date", { ids: uniq.map((i) => i.mo_id), due_date: date }, "PATCH");
      const groups = new Map<string, string[]>();
      for (const i of uniq) groups.set(i.due_date ?? "", [...(groups.get(i.due_date ?? "") ?? []), i.mo_id]);
      toast.undo(t(`เลื่อนกำหนด ${uniq.length} ใบแล้ว`, `Moved ${uniq.length} due dates`), async () => {
        for (const [d, ids] of groups) await post("/api/mo/bulk-due-date", { ids, due_date: d || null }, "PATCH");
        await reload();
      });
      await after();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); setDueFor(null); }
  };

  const fmtDate = (s: string | null) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—");

  const pileActions = (pile: IssuePile, list: IssueItem[], small = false) => {
    const cls = `px-2 py-1 rounded-md border text-xs hover:bg-slate-50 disabled:opacity-40 ${small ? "" : "bg-white"}`;
    const btns: React.ReactNode[] = [];
    if (pile === "overdue" && canDue) btns.push(<button key="due" type="button" disabled={busy} className={cls} onClick={() => setDueFor({ items: list, date: "" })}>{t("เลื่อนกำหนด", "Move due date")}</button>);
    if (pile === "stale_full" && canStatus) btns.push(<button key="close" type="button" disabled={busy} className={cls} onClick={() => setConfirm({ kind: "close", items: list })}>{t("ปิดใบ", "Close")}</button>);
    if ((pile === "stale_none" || pile === "dup") && canStatus) btns.push(<button key="cancel" type="button" disabled={busy} className={`${cls} text-rose-700`} onClick={() => setReasonFor({ kind: "cancel", items: list, reason: "" })}>{t("ยกเลิกใบ", "Cancel order")}</button>);
    if (pile === "stale_none" && canIgnore) btns.push(<button key="still" type="button" disabled={busy} className={cls} onClick={() => void runIgnore(list, t("ยังทำอยู่", "Still in progress"))}>{t("ยังทำอยู่", "Still active")}</button>);
    if (canIgnore) btns.push(<button key="ign" type="button" disabled={busy} className={cls} onClick={() => setReasonFor({ kind: "ignore", items: list, reason: "" })}>{t("ไม่ต้องเตือน", "Mute")}</button>);
    return btns;
  };

  return (
    <>
      <Drawer open={open} onClose={onClose} size="lg" storageKey="production-home-issues"
        title={t(`ไม่เรียบร้อย (${total})`, `Needs attention (${total})`)}
        description={t("ใบสั่งผลิตที่ยังเปิดอยู่ แบ่งตามเรื่องที่ต้องจัดการ", "Open production orders grouped by what needs fixing")}
        headerActions={isAdmin ? () => <button type="button" onClick={() => setSettingsOpen(true)} className="px-2 py-1 text-xs border rounded-md hover:bg-slate-50 inline-flex items-center gap-1"><Icon name="settings" />{t("ตั้งค่า", "Settings")}</button> : undefined}>
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={showIgnored} onChange={(e) => setShowIgnored(e.target.checked)} />
            {t("แสดงรายการที่ตั้งไม่ต้องเตือน", "Show muted items")}
          </label>
          {!data && <div className="h-24 rounded-lg bg-slate-50 animate-pulse" />}
          {data?.error && <div className="text-sm text-rose-600">{data.error} <button type="button" className="underline" onClick={() => void reload()}>{t("ลองใหม่", "Retry")}</button></div>}

          {/* กองเทียบใบสั่งขาย (จัดการในตารางหลักของหน้า) */}
          {soTotal > 0 && (
            <section className="border rounded-lg">
              <div className="px-3 py-2 text-sm font-medium bg-slate-50 rounded-t-lg">{t("เทียบใบสั่งผลิต↔ใบสั่งขาย", "Production ↔ sales orders")} · {soTotal}</div>
              <div className="divide-y">
                {SO_ISSUE_PILES.filter((p) => (soCounts?.[p] ?? 0) > 0).map((p) => (
                  <div key={p} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="flex-1">{issuePileLabel(`so_${p}`, t)}</span>
                    <span className="font-semibold text-rose-600">{soCounts?.[p]}</span>
                    <button type="button" className="px-2 py-1 rounded-md border text-xs hover:bg-slate-50" onClick={() => { if (p === "nobrand") onSetBrand(); else onPickSoPile(p); onClose(); }}>
                      {p === "nobrand" ? t("ใส่แบรนด์", "Set brand") : t("จัดการ", "Manage")}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {ISSUE_PILES.filter((p) => !off.includes(p)).map((pile) => {
            const list = byPile.get(pile) ?? [];
            const count = data?.counts?.[pile] ?? 0;
            if (!list.length) return null;
            const isCol = !!collapsed[pile];
            const showAll = !!expanded[pile];
            const shown = showAll ? list : list.slice(0, PREVIEW);
            const picked = selectedIn(pile);
            const allPicked = picked.length === list.length;
            return (
              <section key={pile} className="border rounded-lg">
                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-t-lg">
                  <input type="checkbox" aria-label={t("เลือกทั้งกอง", "Select all")} checked={allPicked && list.length > 0}
                    onChange={() => setSel((s) => { const n = new Set(s); for (const i of list) { if (allPicked) n.delete(i.key); else n.add(i.key); } return n; })} />
                  <button type="button" className="flex-1 text-left text-sm font-medium flex items-center gap-1" onClick={() => setCollapsed((c) => ({ ...c, [pile]: !isCol }))}>
                    <Icon name={isCol ? "chevron-right" : "chevron-down"} />{issuePileLabel(pile, t)}
                    {pile.startsWith("stale") && <span className="text-xs text-slate-400 font-normal">· {t(`เกิน ${data?.settings?.months ?? 4} เดือน`, `> ${data?.settings?.months ?? 4} months`)}</span>}
                  </button>
                  <span className="text-sm font-semibold text-rose-600">{count}</span>
                </div>
                {picked.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b bg-amber-50 text-xs">
                    <span className="font-medium">{t(`เลือก ${picked.length} ใบ`, `${picked.length} selected`)}</span>
                    {pileActions(pile, picked, true)}
                    <button type="button" className="ml-auto underline text-slate-500" onClick={() => setSel(new Set())}>{t("ล้างที่เลือก", "Clear")}</button>
                  </div>
                )}
                {!isCol && (
                  <div className="divide-y">
                    {shown.map((i) => (
                      <div key={i.key} className={`px-3 py-2 text-sm ${i.ignored ? "opacity-60" : ""}`}>
                        <div className="flex items-start gap-2">
                          <input type="checkbox" className="mt-1" checked={sel.has(i.key)} onChange={() => toggle(i.key)} />
                          <HoverImage url={i.image_url ?? null} size={36} previewSize={260} caption={`${i.sku} · ${i.name}`} fallback={<Icon value="i:photo" className="text-slate-300" />} />
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <button type="button" className="font-mono text-indigo-700 hover:underline" onClick={() => onOpenMo(i.mo_id)}>{i.mo_no}</button>
                              <span className="text-slate-700 truncate">{i.sku}</span>
                            </div>
                            <div className="text-xs text-slate-500 truncate">{i.name}</div>
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-3">
                              <span>{t(`อายุ ${i.age_days} วัน`, `${i.age_days} days old`)}</span>
                              {i.due_date && <span className={pile === "overdue" ? "text-rose-600" : ""}>{t("กำหนดส่ง", "Due")} {fmtDate(i.due_date)}</span>}
                              <span>{t("ขายผูกแล้ว", "Sold")} {i.sold}/{i.qty}</span>
                              {pile === "stale_full" && <span className="text-amber-700">{t("ระบบยังไม่ปิดเพราะ", "Not auto-closed:")} {whyNotAutoClosed(i, t)}</span>}
                              {pile === "dup" && i.dup_with?.length ? <span>{t("ซ้ำกับ", "Same SKU as")} {i.dup_with.join(", ")}</span> : null}
                              {i.ignored && <span className="text-slate-400">{t("ไม่ต้องเตือน:", "Muted:")} {i.ignored.reason}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5 pl-6">
                          {pile === "nobom" && i.sku && <a href={`/master/bom?open=${encodeURIComponent(i.sku)}`} target="_blank" rel="noopener" className="px-2 py-1 rounded-md border text-xs hover:bg-slate-50">{t("สร้าง/ผูกสูตรผลิต ↗", "Create/link BOM ↗")}</a>}
                          {pile === "overdue" && <a href={`/master/work-board?q=${encodeURIComponent(i.mo_no)}`} target="_blank" rel="noopener" className="px-2 py-1 rounded-md border text-xs hover:bg-slate-50">{t("ดูบอร์ด ↗", "Work board ↗")}</a>}
                          {i.ignored
                            ? canIgnore && <button type="button" className="px-2 py-1 rounded-md border text-xs hover:bg-slate-50" onClick={() => void runUnignore([i])}>{t("กลับมาเตือน", "Unmute")}</button>
                            : pileActions(pile, [i])}
                        </div>
                      </div>
                    ))}
                    {list.length > PREVIEW && (
                      <button type="button" className="w-full px-3 py-2 text-xs text-indigo-700 hover:bg-slate-50" onClick={() => setExpanded((e) => ({ ...e, [pile]: !showAll }))}>
                        {showAll ? t("ย่อ", "Show less") : t(`ดูทั้งหมด (${list.length})`, `Show all (${list.length})`)}
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
          {data && !data.error && total === 0 && <div className="text-sm text-emerald-700 py-6 text-center">{t("เรียบร้อยทุกใบ", "All clear")}</div>}
        </div>
      </Drawer>

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={busy}
        title={t(`ปิดใบ ${confirm?.items.length ?? 0} ใบ?`, `Close ${confirm?.items.length ?? 0} orders?`)}
        message={t("ใบที่ช่างยังส่งคืนไม่ครบหรือมีใบจ่ายงานค้าง ระบบจะข้ามให้ (กฎปิดงานกลาง) · กดย้อนกลับได้ในแจ้งผล", "Orders with unreturned work or open work orders are skipped (central close rule) · undo from the notice")}
        confirmText={t("ปิดใบ", "Close")} onConfirm={() => confirm && void runStatus("close", confirm.items)} />

      <ERPModal open={!!reasonFor} onClose={() => !busy && setReasonFor(null)} size="sm"
        title={reasonFor?.kind === "cancel" ? t(`ยกเลิกใบ ${reasonFor.items.length} ใบ`, `Cancel ${reasonFor.items.length} orders`) : t(`ไม่ต้องเตือน ${reasonFor?.items.length ?? 0} รายการ`, `Mute ${reasonFor?.items.length ?? 0} items`)}
        hasUnsavedChanges={!!reasonFor?.reason}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={() => setReasonFor(null)}>{t("ยกเลิก", "Back")}</button>
          <button type="button" disabled={busy || !reasonFor?.reason.trim()}
            className={`px-3 py-1.5 rounded-md text-sm text-white disabled:opacity-40 ${reasonFor?.kind === "cancel" ? "bg-rose-600" : "bg-slate-900"}`}
            onClick={() => { if (!reasonFor) return; if (reasonFor.kind === "cancel") void runStatus("cancel", reasonFor.items, reasonFor.reason.trim()); else void runIgnore(reasonFor.items, reasonFor.reason.trim()); }}>
            {reasonFor?.kind === "cancel" ? t("ยืนยันยกเลิกใบ", "Confirm cancel") : t("บันทึก", "Save")}
          </button>
        </div>}>
        <div className="space-y-2 text-sm">
          {reasonFor?.kind === "cancel" && <p className="text-slate-600">{t("ยกเลิกได้เฉพาะใบที่ยังไม่จ่ายงาน ใบที่จ่ายงานแล้วระบบจะข้าม · ย้อนกลับได้ในแจ้งผล", "Only orders not yet dispatched can be cancelled; others are skipped · undo from the notice")}</p>}
          <div className="flex flex-wrap gap-1.5">
            {(reasonFor?.kind === "cancel" ? reasonsCancel(t) : reasonsIgnore(t)).map((r) => (
              <button key={r} type="button" className="px-2 py-1 rounded-full border text-xs hover:bg-slate-50" onClick={() => setReasonFor((x) => x && { ...x, reason: r })}>{r}</button>
            ))}
          </div>
          <textarea value={reasonFor?.reason ?? ""} onChange={(e) => setReasonFor((x) => x && { ...x, reason: e.target.value })} rows={3}
            placeholder={t("เหตุผล (จำเป็น)", "Reason (required)")} className="w-full border rounded-md px-2 py-1.5" />
        </div>
      </ERPModal>

      <ERPModal open={!!dueFor} onClose={() => !busy && setDueFor(null)} size="sm" title={t(`เลื่อนกำหนดส่ง ${dueFor?.items.length ?? 0} ใบ`, `Move due date (${dueFor?.items.length ?? 0})`)}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={() => setDueFor(null)}>{t("ยกเลิก", "Back")}</button>
          <button type="button" disabled={busy || !dueFor?.date} className="px-3 py-1.5 rounded-md text-sm bg-slate-900 text-white disabled:opacity-40" onClick={() => dueFor && void runDue(dueFor.items, dueFor.date)}>{t("บันทึก", "Save")}</button>
        </div>}>
        <label className="block text-sm">{t("วันกำหนดส่งใหม่ (นัดส่งลูกค้า)", "New due date (customer)")}
          <input type="date" value={dueFor?.date ?? ""} onChange={(e) => setDueFor((x) => x && { ...x, date: e.target.value })} className="mt-1 w-full border rounded-md px-2 py-1.5" />
        </label>
      </ERPModal>

      {settingsOpen && <SettingsModal t={t} current={data?.settings ?? { months: 4, off: [] }} onClose={() => setSettingsOpen(false)} onSaved={reload} />}
    </>
  );
}

const reasonsCancel = (t: T) => [t("ไม่ผลิตแล้ว", "No longer producing"), t("ใบซ้ำ", "Duplicate"), t("ลูกค้ายกเลิก", "Customer cancelled"), t("เปิดผิด", "Opened by mistake")];
const reasonsIgnore = (t: T) => [t("ยังทำอยู่", "Still in progress"), t("ตั้งใจเปิดไว้", "Intentional"), t("ลูกค้าตกลงแล้ว", "Agreed with customer"), t("รอข้อมูล", "Waiting for info")];

function SettingsModal({ t, current, onClose, onSaved }: { t: T; current: IssueSettings; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [months, setMonths] = useState(String(current.months));
  const [off, setOff] = useState<string[]>(current.off);
  const [saving, setSaving] = useState(false);
  const save = async (value: IssueSettings, before?: IssueSettings) => {
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: ISSUE_SETTINGS_KEY, value }) });
    if (!r.ok) throw new Error(t("บันทึกไม่สำเร็จ", "Couldn't save"));
    await onSaved();
    if (before) toast.undo(t("บันทึกตั้งค่าแล้ว", "Settings saved"), async () => { await save(before); });
  };
  const m = Number(months);
  const valid = Number.isFinite(m) && m >= 1 && m <= 36;
  const dirty = months !== String(current.months) || off.join() !== current.off.join();
  return (
    <ERPModal open onClose={onClose} size="sm" title={t("ตั้งค่ากองไม่เรียบร้อย", "Attention piles settings")} hasUnsavedChanges={dirty}
      footer={<div className="flex justify-end gap-2">
        <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!valid || saving} className="px-3 py-1.5 rounded-md text-sm bg-slate-900 text-white disabled:opacity-40"
          onClick={async () => { setSaving(true); try { await save({ months: Math.round(m), off }, current); onClose(); } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); } }}>{t("บันทึก", "Save")}</button>
      </div>}>
      <div className="space-y-3 text-sm">
        <label className="block">{t("ค้างนานเกินกี่เดือน (1–36)", "Old after how many months (1–36)")}
          <input type="number" min={1} max={36} value={months} onChange={(e) => setMonths(e.target.value)} className="mt-1 w-24 border rounded-md px-2 py-1.5 block" />
        </label>
        <div>
          <div className="mb-1">{t("กองที่แสดง", "Piles shown")}</div>
          {ISSUE_PILES.map((p) => (
            <label key={p} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" checked={!off.includes(p)} onChange={(e) => setOff((o) => e.target.checked ? o.filter((x) => x !== p) : [...o, p])} />
              {issuePileLabel(p, t)}
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-400">{t("ใช้กับทุกคน · กองเทียบใบสั่งขายแสดงเสมอ", "Applies to everyone · sales-order piles always show")}</p>
      </div>
    </ERPModal>
  );
}
