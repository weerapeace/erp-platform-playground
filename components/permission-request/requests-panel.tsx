"use client";

/**
 * 🔑 หน้ารวมคำขอสิทธิ์ (แอดมิน) — ของกลาง · อยู่ในบอร์ดตำแหน่ง /admin/role-board แท็บ "คำขอสิทธิ์" (เจ้าของสั่ง 2026-12-17)
 *   แท็บสถานะ: รอตอบ / อนุญาตแล้ว / ไม่อนุญาต / ทั้งหมด · แต่ละแถว: ใคร ขอสิทธิ์อะไร จากหน้าไหน เหตุผล
 *   ปุ่มแค่ 2 ปุ่ม: อนุญาต (ให้สิทธิ์เฉพาะคนที่ขอ) / ไม่อนุญาต · กดแล้วมี "ย้อนกลับ" ในแจ้งมุมจอ + ในแถวที่ตอบแล้ว
 *   openId = เปิดป๊อปคำขอใบนั้นทันที (มาจากกระดิ่ง ?req=<id>)
 * สิทธิ์: admin.users (API บังคับเอง) · ข้อมูล /api/permission-requests
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { usePermission, AccessDenied, roleLabel } from "@/components/auth";
import { ERPModal } from "@/components/modal";
import { ScrollTabs, type TabItem } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { statusLabel, type PermissionDecision, type PermissionRequestRow, type PermissionRequestStatus } from "@/lib/permission-request";

type Filter = PermissionRequestStatus | "all";
const FILTERS: Filter[] = ["pending", "approved", "denied", "all"];
const STATUS_CLS: Record<PermissionRequestStatus, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  denied: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
};

const ago = (iso: string, t: (th: string, en: string) => string): string => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 1) return t("เมื่อกี้", "just now");
  if (m < 60) return t(`${m} นาทีที่แล้ว`, `${m} min ago`);
  const h = Math.round(m / 60);
  if (h < 24) return t(`${h} ชม.ที่แล้ว`, `${h} h ago`);
  return new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
};

export function PermissionRequestsPanel({ openId, onPendingCount }: { openId?: string | null; onPendingCount?: (n: number) => void }) {
  const t = useT();
  const toast = useToast();
  const canManage = usePermission("admin.users");
  const [filter, setFilter] = useState<Filter>("pending");
  const [rows, setRows] = useState<PermissionRequestRow[] | null>(null);
  const [pending, setPending] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [popup, setPopup] = useState<PermissionRequestRow | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/permission-requests?status=${filter}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดคำขอไม่สำเร็จ", "Couldn't load requests"));
      setRows(j.data as PermissionRequestRow[]);
      setPending(j.pending ?? 0);
      onPendingCount?.(j.pending ?? 0);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [filter, t, onPendingCount]);
  useEffect(() => { if (canManage) void load(); }, [canManage, load]);

  // มาจากกระดิ่ง → เปิดป๊อปคำขอใบนั้น
  useEffect(() => {
    if (!openId || !canManage) return;
    void apiFetch(`/api/permission-requests?id=${encodeURIComponent(openId)}`).then((r) => r.json()).then((j) => {
      const row = (j?.data as PermissionRequestRow[] | undefined)?.[0];
      if (row) setPopup(row); else toast.warning(t("ไม่พบคำขอนี้ (อาจถูกลบไปแล้ว)", "Request not found"));
    }).catch(() => undefined);
  }, [openId, canManage, toast, t]);

  const decide = useCallback(async (row: PermissionRequestRow, decision: PermissionDecision, quiet = false): Promise<boolean> => {
    setBusy(row.id);
    try {
      const r = await apiFetch("/api/permission-requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, decision }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) { toast.error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save")); return false; }
      const name = row.permission_label || row.permission_key;
      if (!quiet && decision !== "undo") {
        toast.undo(
          decision === "approve" ? t(`อนุญาตแล้ว — ${row.user_name} ได้สิทธิ์ "${name}"`, `Approved — ${row.user_name} now has "${name}"`)
            : t(`ไม่อนุญาต — แจ้ง ${row.user_name} แล้ว`, `Denied — ${row.user_name} was notified`),
          async () => { if (await decide(row, "undo", true)) toast.info(t("ย้อนกลับแล้ว คำขอกลับไปรอตอบ", "Undone — request is pending again")); },
        );
      }
      setPopup(null);
      await load();
      return true;
    } finally { setBusy(null); }
  }, [toast, t, load]);

  if (!canManage) return <AccessDenied permission="admin.users" message={t("ดูคำขอสิทธิ์ได้เฉพาะผู้ที่จัดการผู้ใช้ได้ (admin.users)", "Only people who manage users can see permission requests (admin.users)")} />;

  const tabs: TabItem[] = FILTERS.map((f) => ({
    key: f, label: f === "all" ? t("ทั้งหมด", "All") : statusLabel(f, t),
    count: f === "pending" && pending ? pending : null,
  }));

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">{t(
        "พนักงานกด \"ขอสิทธิ์\" ตรงข้อความไม่มีสิทธิ์ → มาที่นี่ · อนุญาต = ให้สิทธิ์นั้นเฉพาะคนที่ขอ (ไม่กระทบคนอื่นในตำแหน่งเดียวกัน)",
        "Staff press \"Request access\" on a no-access message → it lands here · Approve gives that permission to the requester only (not their whole role)")}</p>
      <ScrollTabs items={tabs} activeKey={filter} onChange={(k) => { setRows(null); setFilter(k as Filter); }} />
      {err ? <ErrorState title={err} onRetry={() => void load()} />
        : !rows ? <LoadingState rows={4} />
        : rows.length === 0 ? <EmptyState icon="i:check" title={filter === "pending" ? t("ไม่มีคำขอรอตอบ", "No pending requests") : t("ยังไม่มีคำขอ", "No requests yet")} hint={t("คำขอใหม่จะเด้งที่กระดิ่งของผู้ดูแล", "New requests show up in admins' notifications")} />
        : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                <button type="button" onClick={() => setPopup(r)} className="min-w-0 flex-1 text-left">
                  <div className="text-sm text-slate-800">
                    <span className="font-medium">{r.user_name}</span>
                    {r.user_role && <span className="ml-1 text-[11px] text-slate-400">{roleLabel(r.user_role)}</span>}
                    <span className="text-slate-500"> {t("ขอสิทธิ์", "requests")} </span>
                    <span className="font-medium">{r.permission_label || r.permission_key}</span>
                    <span className="ml-1 text-[11px] text-slate-400">({r.permission_key})</span>
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {ago(r.created_at, t)}{r.page_url ? ` · ${t("จากหน้า", "from")} ${r.page_url}` : ""}{r.reason ? ` · "${r.reason}"` : ""}
                    {r.decided_by_name ? ` · ${t("ตอบโดย", "by")} ${r.decided_by_name}` : ""}
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  {r.status === "pending" ? (
                    <>
                      <button type="button" disabled={busy === r.id} onClick={() => void decide(r, "deny")} className="h-8 flex-1 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-60 sm:flex-none">{t("ไม่อนุญาต", "Deny")}</button>
                      <button type="button" disabled={busy === r.id} onClick={() => void decide(r, "approve")} className="h-8 flex-1 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-60 sm:flex-none">{t("อนุญาต", "Approve")}</button>
                    </>
                  ) : (
                    <>
                      <span className={`rounded border px-2 py-0.5 text-[11px] ${STATUS_CLS[r.status]}`}>{statusLabel(r.status, t)}</span>
                      {(r.status === "approved" || r.status === "denied") && (
                        <button type="button" disabled={busy === r.id} onClick={() => void decide(r, "undo").then((ok) => ok && toast.info(t("ย้อนกลับแล้ว คำขอกลับไปรอตอบ", "Undone — request is pending again")))}
                          className="text-[11px] text-slate-500 underline hover:text-slate-800 disabled:opacity-60">{t("ย้อนกลับ", "Undo")}</button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

      <ERPModal open={!!popup} onClose={() => setPopup(null)} size="sm" title={t("คำขอสิทธิ์", "Permission request")}
        footer={popup?.status === "pending" ? (
          <div className="flex w-full gap-2 sm:justify-end">
            <button type="button" disabled={busy === popup.id} onClick={() => void decide(popup, "deny")} className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60 sm:flex-none">{t("ไม่อนุญาต", "Deny")}</button>
            <button type="button" disabled={busy === popup.id} onClick={() => void decide(popup, "approve")} className="h-9 flex-1 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60 sm:flex-none">{t("อนุญาต", "Approve")}</button>
          </div>
        ) : undefined}>
        {popup && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-700"><Icon value="i:key" /></span>
              <div className="min-w-0">
                <div className="text-slate-800"><span className="font-medium">{popup.user_name}</span> {t("ขอสิทธิ์", "requests")} <span className="font-medium">{popup.permission_label || popup.permission_key}</span></div>
                <div className="text-[11px] text-slate-500">{popup.user_role ? `${roleLabel(popup.user_role)} · ` : ""}{popup.permission_key} · {ago(popup.created_at, t)}</div>
              </div>
            </div>
            {popup.reason && <p className="rounded-md bg-slate-50 px-3 py-2 text-slate-700">&ldquo;{popup.reason}&rdquo;</p>}
            {popup.page_url && <p className="text-xs text-slate-500">{t("จากหน้า", "From page")}: <Link href={popup.page_url} className="text-blue-600 underline">{popup.page_url}</Link></p>}
            {popup.status === "pending"
              ? <p className="text-xs text-slate-500">{t("อนุญาต = ให้สิทธิ์นี้เฉพาะคนนี้ · ย้อนกลับได้ภายหลัง", "Approve gives this permission to this person only · you can undo later")}</p>
              : <p className="text-xs"><span className={`rounded border px-2 py-0.5 ${STATUS_CLS[popup.status]}`}>{statusLabel(popup.status, t)}</span>{popup.decided_by_name ? <span className="ml-2 text-slate-500">{t("ตอบโดย", "by")} {popup.decided_by_name}</span> : null}</p>}
          </div>
        )}
      </ERPModal>
    </div>
  );
}
