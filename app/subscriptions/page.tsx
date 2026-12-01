"use client";

/**
 * /subscriptions — App Subscription 📝 (อยู่ในพอร์ทัล "งานอื่นๆ" /misc)
 *
 * รวมรายการบริการที่สมัคร (subscription), สรุปยอดต่อเดือน/ปี, แนบใบเสร็จ PDF
 * ใช้ข้อมูลชุดเดียวกับแอปเดิม software-subscriptions.pages.dev (ตาราง subscriptions/subscription_invoices)
 * ของกลาง: PlaygroundShell · DataTable · ERPModal/ConfirmDialog · Toast · guardApi/audit (ฝั่ง API)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { DataTable } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { peekSWR, mutateSWR } from "@/lib/swr-lite";
import { useOpenParam, useNewParam } from "@/lib/open-param";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CYCLE_LABEL, TYPE_LABEL, monthlyTHB, yearlyTHB, daysUntil, nextRenewal, fmtCost, fmtBaht, subStatusLabel,
  type SubSettings, type SubInput, type Subscription,
} from "@/lib/subscriptions";
import { SubscriptionFormModal } from "./subscription-form-modal";
import { InvoicesModal } from "./invoices-modal";
import { SubscriptionsCalendar } from "./subscriptions-calendar";
import { WishlistView } from "./wishlist-view";
import { AllInvoicesView } from "./all-invoices-view";
import { DownloadInvoiceModal } from "./download-invoice-modal";
import { SubscriptionsBoard, GROUP_OPTIONS, boardPatchFor, BOARD_PREF_DEFAULT, parseBoardPref, type BoardGroupBy } from "./subscriptions-board";
import { useUserPref } from "@/lib/use-user-pref";
import { SubNameCell } from "./sub-name-cell";
import { ChromeProfilesModal } from "./chrome-profiles-modal";
import { announceGmailConnected } from "@/lib/gmail-connect-client";
import { CHROME_PROFILES_API, type ChromeProfile } from "@/lib/chrome-profiles";

type ViewMode = "list" | "inuse" | "onetime" | "calendar" | "wishlist" | "invoices" | "board";

const DEFAULT_SETTINGS: SubSettings = { exchange_rate: 32, eur_rate: 39, display_currency: "THB" };

export default function SubscriptionsPage() {
  const canView = usePermission("subscriptions.view");
  const canEdit = usePermission("subscriptions.edit");
  const { user } = useAuth();
  const toast = useToast();

  const [rows, setRows] = useState<Subscription[]>([]);
  const [settings, setSettings] = useState<SubSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // มุมมอง: รายการ / ปฏิทิน / อยากซื้อ / บอร์ด
  const [view, setView] = useState<ViewMode>("list");
  const [testingNotify, setTestingNotify] = useState(false);
  const [boardGroupBy, setBoardGroupBy] = useState<BoardGroupBy>("status");
  const [boardType, setBoardType] = useState<"all" | "work">("all");
  // โหมดบอร์ด (จำต่อคน ทุกเครื่อง): ทุกสถานะ (เดิม) / ใช้งาน · ตามหมวด + ยอดรวม
  const [boardPref, setBoardPref] = useUserPref("subs_board_mode", BOARD_PREF_DEFAULT, parseBoardPref);
  const boardActive = boardPref.mode === "active";
  const boardGroupEff: BoardGroupBy = boardActive ? "category" : boardGroupBy;

  // ฟอร์มเพิ่ม/แก้
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [createDefaults, setCreateDefaults] = useState<Partial<SubInput> | null>(null);
  const [saving, setSaving] = useState(false);

  // ลบ
  const [delTarget, setDelTarget] = useState<Subscription | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ใบเสร็จ
  const [invTarget, setInvTarget] = useState<Subscription | null>(null);
  // ป๊อปอัปช่วยดาวน์โหลดใบเสร็จ (เปิดหน้าบิล + ดูเมล/โปรไฟล์)
  const [dlTarget, setDlTarget] = useState<Subscription | null>(null);

  // อัตราแลกเปลี่ยน (แก้ได้)
  const [usdRate, setUsdRate] = useState(DEFAULT_SETTINGS.exchange_rate);
  const [eurRate, setEurRate] = useState(DEFAULT_SETTINGS.eur_rate);
  const [savingRate, setSavingRate] = useState(false);

  const fetchList = useCallback(async () => {
    const cached = peekSWR<{ data: Subscription[]; settings: SubSettings }>("subscriptions:list");
    if (cached) { setRows(cached.data); setSettings(cached.settings); setUsdRate(cached.settings.exchange_rate); setEurRate(cached.settings.eur_rate); setLoading(false); }
    else setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/subscriptions");
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      const data = (j.data ?? []) as Subscription[];
      const st = (j.settings ?? DEFAULT_SETTINGS) as SubSettings;
      setRows(data); setSettings(st); setUsdRate(st.exchange_rate); setEurRate(st.eur_rate);
      mutateSWR("subscriptions:list", { data, settings: st });
    } catch (e) { if (!cached) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (canView) fetchList(); }, [canView, fetchList]);

  // ทะเบียนโปรไฟล์ Chrome (ฟอร์มใช้เลือกโปรไฟล์ → อีเมล/โฟลเดอร์เติมเอง)
  const [chromeProfiles, setChromeProfiles] = useState<ChromeProfile[] | null>(null); // null = ยังโหลดไม่ได้ → ฟอร์มกรอกเองแบบเดิม
  const [profilesOpen, setProfilesOpen] = useState(false);
  const [profilesHighlight, setProfilesHighlight] = useState<string | null>(null); // เปิดจากแจ้งเตือนยังไม่เชื่อม Gmail
  const openProfilesFor = useCallback((email: string) => { setProfilesHighlight(email); setProfilesOpen(true); }, []);
  const fetchChromeProfiles = useCallback(async () => {
    try {
      const res = await apiFetch(CHROME_PROFILES_API);
      const j = await res.json();
      if (!j.error) setChromeProfiles((j.data ?? []) as ChromeProfile[]);
    } catch { /* โหลดไม่ได้ = ฟอร์มยังกรอกเองได้ตามเดิม */ }
  }, []);
  useEffect(() => { if (canView) fetchChromeProfiles(); }, [canView, fetchChromeProfiles]);
  // แก้ทะเบียน = รายการที่ใช้โปรไฟล์ถูกอัปเดตด้วย → โหลดทั้งคู่
  const reloadChromeProfiles = useCallback(async () => { await Promise.all([fetchChromeProfiles(), fetchList()]); }, [fetchChromeProfiles, fetchList]);

  // กลับมาจากหน้า Google หลังกด "เชื่อม Gmail" (?gmail=connected|error) → แจ้งผล + เปิดทะเบียนโปรไฟล์ให้เห็นสถานะ แล้วล้าง URL
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const g = sp.get("gmail");
    if (!g && !sp.has("profiles")) return;
    const email = sp.get("email") ?? "";
    const requested = sp.get("requested");
    // เปิดมาเป็นแท็บใหม่จากปุ่ม "เชื่อม Gmail" (lib/gmail-connect-client) → บอกแท็บเดิม แล้วปิดตัวเอง
    // (ปิดไม่ได้ เช่น เบราว์เซอร์ไม่ยอม = แสดงผลตามปกติด้านล่าง)
    if (g === "connected" && sp.get("tab") === "1") {
      announceGmailConnected(email);
      if (!requested) window.close();
    }
    if (g === "connected") {
      toast.success(`เชื่อม Gmail ของ ${email} แล้ว${sp.get("tab") === "1" ? " — ปิดแท็บนี้แล้วกลับไปหน้าเดิมได้เลย" : ""}`);
      if (requested) toast.warning(`ตั้งใจเชื่อม ${requested} แต่ในหน้า Google เลือกบัญชี ${email} — ถ้าผิด กดเชื่อมใหม่แล้วเลือกบัญชีให้ตรง`);
    } else if (g === "error") {
      toast.error(`เชื่อม Gmail${email ? ` ของ ${email}` : ""} ไม่สำเร็จ: ${sp.get("reason") ?? "ไม่ทราบสาเหตุ"}`);
    }
    setProfilesOpen(true);
    ["gmail", "email", "requested", "reason", "profiles", "tab"].forEach((k) => sp.delete(k));
    const qs = sp.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [toast]);

  // ── summary ────────────────────────────────────────────────
  const summary = useMemo(() => {
    const active = rows.filter((r) => r.active);
    let monthly = 0, yearly = 0, renewing = 0;
    for (const s of active) {
      monthly += monthlyTHB(s, settings);
      yearly += yearlyTHB(s, settings);
      const d = daysUntil(nextRenewal(s));
      if (d !== null && d >= 0 && d <= 30) renewing++;
    }
    const wishlist = rows.filter((r) => r.want_to_buy).length;
    return { monthly, yearly, activeCount: active.length, total: rows.length, renewing, wishlist };
  }, [rows, settings]);

  const categories = useMemo(() => rows.map((r) => r.category), [rows]);
  const groups = useMemo(() => Array.from(new Set(rows.map((r) => (r.group_name || "").trim()).filter(Boolean))).sort(), [rows]);

  // รายการที่ใช้อยู่ = เปิดอยู่ (active) + จ่ายประจำ (รายเดือน/รายปี) — ตัดจ่ายครั้งเดียวออก
  // ใช้อยู่ = เปิดอยู่ + จ่ายประจำ (รายเดือน/รายปี) + ประเภท "งาน" เท่านั้น (ไม่เอาส่วนตัว)
  const inUseRows = useMemo(
    () => rows.filter((r) => r.active && r.type === "work" && (r.billing_cycle === "monthly" || r.billing_cycle === "yearly")),
    [rows],
  );
  // ซื้อขาด = จ่ายครั้งเดียว (one-time) — แยกออกจาก "ใช้อยู่" และบอร์ด (ไม่ใช่ค่าใช้จ่ายประจำ)
  const oneTimeRows = useMemo(() => rows.filter((r) => r.billing_cycle === "one-time"), [rows]);
  // บอร์ด = เฉพาะรายการที่เป็นค่าประจำ (ตัดซื้อขาดออก)
  const boardRows = useMemo(() => rows.filter((r) => r.billing_cycle !== "one-time"), [rows]);

  // ── handlers ───────────────────────────────────────────────
  const openCreate = useCallback(() => { setEditing(null); setCreateDefaults(null); setFormOpen(true); }, []);
  const openCreateWishlist = useCallback(() => { setEditing(null); setCreateDefaults({ want_to_buy: true, active: false }); setFormOpen(true); }, []);
  const openEdit = useCallback((s: Subscription) => { setEditing(s); setCreateDefaults(null); setFormOpen(true); }, []);
  // ลิงก์จากค้นหากลาง: ?open=<id> เปิดฟอร์มรายการนั้น · ?new=1 เปิดฟอร์มเพิ่ม (ของกลาง lib/open-param)
  useOpenParam(rows.length > 0, useCallback((id: string) => { const s = rows.find((r) => String(r.id) === id); if (s) openEdit(s); }, [rows, openEdit]));
  useNewParam(canEdit, openCreate);
  const openInvoices = useCallback((s: Subscription) => setInvTarget(s), []);
  const askDelete = useCallback((s: Subscription) => setDelTarget(s), []);

  // จำลองการซื้อ: ย้าย wishlist → รายการใช้งานจริง
  const purchaseItem = useCallback(async (s: Subscription) => {
    try {
      const res = await apiFetch(`/api/subscriptions/${s.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ want_to_buy: false, active: true, actor: user?.name }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(`ย้าย "${s.name}" เป็นรายการใช้งานแล้ว`);
      await fetchList();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); }
  }, [user?.name, toast, fetchList]);

  // ลากการ์ดในบอร์ดข้ามคอลัมน์ → เปลี่ยนค่า (สถานะ/หมวด/ประเภท/รอบบิล) แบบ optimistic
  const boardMove = useCallback(async (sub: Subscription, toKey: string) => {
    const patch = boardPatchFor(boardGroupEff, toKey);
    if (!Object.keys(patch).length) return;
    setRows((prev) => prev.map((r) => (r.id === sub.id ? { ...r, ...patch } : r)));
    try {
      const res = await apiFetch(`/api/subscriptions/${sub.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...patch, actor: user?.name }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ย้ายการ์ดไม่สำเร็จ");
      await fetchList();   // rollback ด้วยข้อมูลจริง
    }
  }, [boardGroupEff, user?.name, toast, fetchList]);

  // เปิด-ปิดใช้งานรายคนในการ์ดกลุ่ม (สวิตช์) — เปลี่ยนสถานะ active จริง แบบ optimistic
  const boardToggleActive = useCallback(async (sub: Subscription, active: boolean) => {
    const patch = { active, pending_cancel: false, want_to_buy: false };
    setRows((prev) => prev.map((r) => (r.id === sub.id ? { ...r, ...patch } : r)));
    try {
      const res = await apiFetch(`/api/subscriptions/${sub.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...patch, actor: user?.name }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "เปลี่ยนสถานะไม่สำเร็จ");
      await fetchList();
    }
  }, [user?.name, toast, fetchList]);

  // ทดสอบส่งแจ้งเตือนใกล้ต่ออายุเดี๋ยวนี้ (กระดิ่ง+LINE)
  const testNotify = useCallback(async () => {
    setTestingNotify(true);
    try {
      const res = await apiFetch("/api/cron/subscriptions-renewals");
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      const n = j.due?.length ?? 0;
      if (n > 0) toast.success(`ส่งแจ้งเตือน ${n} รายการแล้ว (กระดิ่ง${j.lineSent ? " + LINE" : ""})`);
      else toast.info("ตอนนี้ยังไม่มีรายการใกล้ต่ออายุ (เกณฑ์ 7/3/1/0 วัน)");
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); }
    finally { setTestingNotify(false); }
  }, [toast]);

  const handleSave = useCallback(async (input: SubInput) => {
    setSaving(true);
    try {
      const res = await apiFetch(editing ? `/api/subscriptions/${editing.id}` : "/api/subscriptions", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, actor: user?.name }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(editing ? "บันทึกการแก้ไขแล้ว" : "เพิ่มรายการแล้ว");
      setFormOpen(false);
      await fetchList();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  }, [editing, user?.name, toast, fetchList]);

  const doDelete = useCallback(async () => {
    if (!delTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/subscriptions/${delTarget.id}`, { method: "DELETE" });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success("ลบรายการแล้ว");
      setDelTarget(null);
      await fetchList();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
    finally { setDeleting(false); }
  }, [delTarget, toast, fetchList]);

  const saveRates = useCallback(async () => {
    setSavingRate(true);
    try {
      const res = await apiFetch("/api/subscriptions/settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exchange_rate: usdRate, eur_rate: eurRate }),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      const st = { ...settings, exchange_rate: usdRate, eur_rate: eurRate };
      setSettings(st); mutateSWR("subscriptions:list", { data: rows, settings: st });
      toast.success("บันทึกอัตราแลกเปลี่ยนแล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกอัตราไม่สำเร็จ"); }
    finally { setSavingRate(false); }
  }, [usdRate, eurRate, settings, rows, toast]);

  const rateDirty = usdRate !== settings.exchange_rate || eurRate !== settings.eur_rate;

  // ── columns ────────────────────────────────────────────────
  const columns = useMemo<ColumnDef<Subscription>[]>(() => [
    {
      id: "name", accessorKey: "name", header: "ชื่อรายการ", size: 250,
      cell: ({ row }) => <SubNameCell sub={row.original} />,
    },
    { id: "card_statement_name", accessorKey: "card_statement_name", header: "ชื่อในบิลบัตร", size: 180,
      cell: ({ getValue }) => { const v = getValue() as string; return v ? <span className="text-xs text-slate-600">{v}</span> : <span className="text-xs text-slate-300">—</span>; } },
    { id: "category", accessorKey: "category", header: "หมวดหมู่", size: 130,
      meta: { filterable: true, filterType: "select", filterLabel: "หมวดหมู่" },
      cell: ({ getValue }) => <span className="text-xs text-slate-600">{(getValue() as string) || "—"}</span> },
    { id: "plan_name", header: "แพ็กเกจ", size: 110,
      accessorFn: (r) => r.plan_name || "—",
      meta: { filterable: true, filterType: "select", filterLabel: "แพ็กเกจ" },
      cell: ({ getValue }) => { const v = getValue() as string; return v !== "—" ? <span className="text-xs text-indigo-700">{v}</span> : <span className="text-xs text-slate-300">—</span>; } },
    { id: "type", header: "ประเภท", size: 90,
      accessorFn: (r) => TYPE_LABEL[r.type] ?? r.type,
      meta: { filterable: true, filterType: "select", filterLabel: "ประเภท" },
      cell: ({ getValue }) => <span className="text-xs text-slate-500">{(getValue() as string) || "—"}</span> },
    { id: "billing_cycle", accessorKey: "billing_cycle", header: "รอบบิล", size: 110,
      cell: ({ getValue }) => <span className="text-xs text-slate-500">{CYCLE_LABEL[getValue() as keyof typeof CYCLE_LABEL] ?? "—"}</span> },
    {
      id: "cost", accessorKey: "cost", header: "ราคา", size: 110,
      cell: ({ row }) => <span className="text-sm font-mono tabular-nums text-slate-700">{fmtCost(Number(row.original.cost), row.original.currency)}</span>,
    },
    {
      id: "monthly_thb", header: "≈ ฿/เดือน", size: 110,
      accessorFn: (r) => monthlyTHB(r, settings),
      cell: ({ getValue }) => { const v = getValue() as number; return <span className="text-sm font-mono tabular-nums text-slate-500">{v ? fmtBaht(v) : "—"}</span>; },
    },
    {
      id: "billing_date", header: "ต่ออายุ (รอบถัดไป)", size: 150,
      accessorFn: (r) => { const d = daysUntil(nextRenewal(r)); return d ?? 999999; },
      cell: ({ row }) => {
        const s = row.original;
        const nr = nextRenewal(s);
        const d = daysUntil(nr);
        if (!nr) return <span className="text-xs text-slate-300">—</span>;
        const cls = d === null ? "bg-slate-100 text-slate-400"
          : d < 0 ? "bg-slate-100 text-slate-500"
          : d <= 7 ? "bg-red-100 text-red-600"
          : d <= 30 ? "bg-amber-100 text-amber-700"
          : "bg-slate-100 text-slate-600";
        const txt = d === null ? "—" : d < 0 ? `เลย ${-d} วัน` : d === 0 ? "วันนี้" : `อีก ${d} วัน`;
        return (
          <div className="leading-tight">
            <span className={`text-[11px] px-2 py-0.5 rounded ${cls}`}>{txt}</span>
            <div className="text-[10px] text-slate-400 mt-0.5">{nr}</div>
          </div>
        );
      },
    },
    {
      id: "status", header: "สถานะ", size: 160,
      accessorFn: (r) => subStatusLabel(r),
      meta: { filterable: true, filterType: "select", filterLabel: "สถานะ" },
      cell: ({ row }) => {
        const s = row.original;
        return (
          <div className="flex flex-wrap gap-1">
            <span className={`text-[11px] px-2 py-0.5 rounded ${s.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{s.active ? "ใช้งาน" : "ปิด"}</span>
            {s.want_to_buy && <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">🛒 อยากซื้อ</span>}
            {s.pending_cancel && <span className="text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-700">⏳ ยกเลิก</span>}
          </div>
        );
      },
    },
    {
      id: "actions", header: "", size: 160, enableSorting: false,
      cell: ({ row }) => {
        const s = row.original;
        return (
          <div className="flex items-center gap-1 justify-end" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setDlTarget(s)} title="ดาวน์โหลดใบเสร็จ (เปิดหน้าบิล + ดูเมล/โปรไฟล์)"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-indigo-200 text-xs text-indigo-600 hover:bg-indigo-50">⬇️</button>
            <button onClick={() => openInvoices(s)} title="ใบเสร็จที่แนบไว้ (PDF/รูป) — กดเพื่อดูหรือแนบเพิ่ม"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-xs hover:bg-slate-50">🧾</button>
            {canEdit && (
              <>
                <button onClick={() => openEdit(s)} title="แก้ไข"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-xs hover:bg-slate-50">✎</button>
                <button onClick={() => askDelete(s)} title="ลบ"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-xs text-slate-400 hover:bg-red-50 hover:text-red-500">🗑</button>
              </>
            )}
          </div>
        );
      },
    },
  ], [settings, canEdit, openEdit, openInvoices, askDelete]);

  const views = useMemo(() => [
    { id: "all", label: "ทั้งหมด", filter: () => true },
    { id: "active", label: "✅ ใช้งานอยู่", filter: (r: Record<string, unknown>) => r.active === true },
    { id: "inactive", label: "💤 ปิดอยู่", filter: (r: Record<string, unknown>) => r.active === false },
    { id: "renewing", label: "⏰ ใกล้ต่ออายุ", filter: (r: Record<string, unknown>) => {
        const d = daysUntil(r.billing_date as string | null);
        return r.active === true && r.billing_cycle !== "one-time" && d !== null && d >= 0 && d <= 30;
      } },
    { id: "wishlist", label: "🛒 อยากซื้อ", filter: (r: Record<string, unknown>) => r.want_to_buy === true },
    { id: "cancelling", label: "⏳ กำลังยกเลิก", filter: (r: Record<string, unknown>) => r.pending_cancel === true },
  ], []);

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="min-h-full bg-gradient-to-b from-indigo-50/50 to-white">
        <div className="max-w-[1760px] mx-auto px-4 sm:px-6 py-4 space-y-3">
          {/* หัวข้อ */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-indigo-700 flex items-center gap-2">📝 App Subscription</h1>
              <p className="text-sm text-slate-500 mt-0.5">รวมบริการที่สมัคร (subscription) · สรุปค่าใช้จ่าย · เก็บใบเสร็จ</p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-2">
                <button onClick={testNotify} disabled={testingNotify} title="เช็ครายการใกล้ต่ออายุแล้วส่งแจ้งเตือนเดี๋ยวนี้"
                  className="h-10 px-3 text-sm font-medium border border-indigo-200 text-indigo-600 bg-white rounded-lg hover:bg-indigo-50 disabled:opacity-50">
                  {testingNotify ? "กำลังส่ง…" : "🔔 ทดสอบแจ้งเตือน"}
                </button>
                <button onClick={() => setProfilesOpen(true)} title="ตั้งว่าแต่ละโปรไฟล์ Chrome ใช้อีเมล/โฟลเดอร์อะไร"
                  className="h-10 px-3 text-sm font-medium border border-indigo-200 text-indigo-600 bg-white rounded-lg hover:bg-indigo-50">
                  🖥️ โปรไฟล์ Chrome
                </button>
                <button onClick={openCreate} className="h-10 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 shadow-sm">+ เพิ่มรายการ</button>
              </div>
            )}
          </div>

          {/* แถบสรุป + อัตราแลกเปลี่ยน (แถวเดียว ให้ตารางเหลือพื้นที่มากที่สุด) */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-white border border-slate-100 rounded-xl px-4 py-2 shadow-sm">
            <Metric icon="📅" label="ต่อเดือน" value={fmtBaht(summary.monthly)} valueClass="text-indigo-700" />
            <Metric icon="📆" label="ต่อปี" value={fmtBaht(summary.yearly)} valueClass="text-violet-700" />
            <Metric icon="✅" label="ใช้งาน" value={`${summary.activeCount}/${summary.total}`} valueClass="text-emerald-700" />
            <Metric icon="⏰" label="ใกล้ต่ออายุ" value={String(summary.renewing)} valueClass="text-amber-700" />
            <div className="h-6 w-px bg-slate-200 hidden sm:block" />
            <span className="text-xs font-medium text-slate-400">อัตรา (฿)</span>
            <label className="flex items-center gap-1 text-sm text-slate-600">USD
              <input type="number" step="0.01" value={usdRate} disabled={!canEdit}
                onChange={(e) => setUsdRate(Number(e.target.value) || 0)}
                className="w-16 h-8 px-2 border border-slate-200 rounded-md text-sm tabular-nums disabled:bg-slate-50" />
            </label>
            <label className="flex items-center gap-1 text-sm text-slate-600">EUR
              <input type="number" step="0.01" value={eurRate} disabled={!canEdit}
                onChange={(e) => setEurRate(Number(e.target.value) || 0)}
                className="w-16 h-8 px-2 border border-slate-200 rounded-md text-sm tabular-nums disabled:bg-slate-50" />
            </label>
            {canEdit && rateDirty && (
              <button onClick={saveRates} disabled={savingRate}
                className="h-8 px-3 text-xs font-medium bg-slate-800 text-white rounded-md hover:bg-slate-900 disabled:opacity-50">
                {savingRate ? "กำลังบันทึก…" : "💾 บันทึก"}
              </button>
            )}
          </div>

          {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">⚠ {error}</div>}

          {/* สลับมุมมอง */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 w-fit">
              {([
                { k: "list", label: "📋 รายการ" },
                { k: "inuse", label: `🟢 ใช้อยู่${inUseRows.length ? ` (${inUseRows.length})` : ""}` },
                { k: "onetime", label: `💳 ซื้อขาด${oneTimeRows.length ? ` (${oneTimeRows.length})` : ""}` },
                { k: "calendar", label: "📅 ปฏิทิน" },
                { k: "wishlist", label: `🛒 อยากซื้อ${summary.wishlist ? ` (${summary.wishlist})` : ""}` },
                { k: "invoices", label: "🧾 ใบเสร็จ" },
                { k: "board", label: "🗂 บอร์ด" },
              ] as { k: ViewMode; label: string }[]).map((t) => (
                <button key={t.k} onClick={() => setView(t.k)}
                  className={`h-8 px-3 text-sm rounded-md transition ${view === t.k ? "bg-white shadow-sm text-indigo-700 font-medium" : "text-slate-500 hover:text-slate-700"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            {/* รายการส่วนตัวแยกเป็นหน้าเฉพาะตัว (ตาม user + แชร์ให้คนดูได้) */}
            <Link href="/subscriptions/personal"
              className="h-8 px-3 inline-flex items-center text-sm rounded-lg border border-violet-200 text-violet-700 bg-white hover:bg-violet-50">
              👤 ส่วนตัว →
            </Link>
          </div>

          {/* เนื้อหาตามมุมมอง */}
          {view === "inuse" && (
            <p className="text-xs text-slate-500 -mb-1">เฉพาะ &quot;งาน&quot; ที่เปิดใช้งานอยู่ และจ่ายประจำ (รายเดือน/รายปี) — ไม่รวมส่วนตัว/รายการปิด/จ่ายครั้งเดียว</p>
          )}
          {view === "onetime" && (
            <p className="text-xs text-slate-500 -mb-1">รายการ &quot;ซื้อขาด&quot; จ่ายครั้งเดียว (ไม่ใช่ค่าใช้จ่ายประจำ) — แยกออกจาก &quot;ใช้อยู่&quot; และบอร์ด</p>
          )}
          {(view === "list" || view === "inuse" || view === "onetime") && (
            <DataTable
              tableId={view === "inuse" ? "subscriptions-inuse" : view === "onetime" ? "subscriptions-onetime" : "subscriptions"}
              data={view === "inuse" ? inUseRows : view === "onetime" ? oneTimeRows : rows}
              columns={columns}
              views={view === "list" ? views : undefined}
              loading={loading}
              searchableKeys={["name", "card_statement_name", "category", "account_email", "notes"]}
              searchPlaceholder="ค้นหา ชื่อ / หมวดหมู่ / อีเมล…"
              exportFilename={view === "inuse" ? "subscriptions-inuse" : view === "onetime" ? "subscriptions-onetime" : "subscriptions"}
              exportEntityType="subscriptions"
              pageSize={25}
              emptyMessage={view === "inuse" ? "ยังไม่มีรายการที่ใช้อยู่ (รายเดือน/รายปี)" : view === "onetime" ? "ยังไม่มีรายการซื้อขาด (จ่ายครั้งเดียว)" : "ยังไม่มีรายการ subscription"}
              onRowClick={canEdit ? openEdit : openInvoices}
            />
          )}
          {view === "calendar" && (
            <SubscriptionsCalendar rows={rows} settings={settings} onEditSub={canEdit ? openEdit : openInvoices} />
          )}
          {view === "wishlist" && (
            <WishlistView rows={rows} settings={settings} canEdit={canEdit}
              onAdd={openCreateWishlist} onEdit={openEdit} onDelete={askDelete} onPurchase={purchaseItem} />
          )}
          {view === "invoices" && <AllInvoicesView canEdit={canEdit} settings={settings} subs={rows} onOpenProfiles={openProfilesFor} />}
          {view === "board" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex bg-slate-100 rounded-lg p-1 text-xs">
                  {([["all", "ทั้งหมด"], ["work", "งาน"]] as const).map(([k, l]) => (
                    <button key={k} onClick={() => setBoardType(k)}
                      className={`px-3 py-1.5 rounded-md transition ${boardType === k ? "bg-white shadow-sm text-indigo-700 font-medium" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
                  ))}
                </div>
                <div className="inline-flex bg-slate-100 rounded-lg p-1 text-xs" role="radiogroup" aria-label="โหมดบอร์ด">
                  {([["all", "ทุกสถานะ"], ["active", "✓ ใช้งาน · ตามหมวด"]] as const).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={boardPref.mode === k} onClick={() => setBoardPref({ ...boardPref, mode: k })}
                      className={`px-3 py-1.5 rounded-md transition ${boardPref.mode === k ? "bg-white shadow-sm text-indigo-700 font-medium" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
                  ))}
                </div>
                {boardActive ? (
                  <>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 ml-1 cursor-pointer select-none">
                      <input type="checkbox" checked={boardPref.includePending} onChange={(e) => setBoardPref({ ...boardPref, includePending: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600" />
                      รวม “กำลังยกเลิก” (ยังจ่ายอยู่)
                    </label>
                    <select value={boardPref.sort} onChange={(e) => setBoardPref({ ...boardPref, sort: e.target.value === "name" ? "name" : "cost" })}
                      aria-label="เรียงการ์ด" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700">
                      <option value="cost">เรียง: แพงสุดก่อน</option>
                      <option value="name">เรียง: ชื่อ A–Z</option>
                    </select>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 ml-1">
                    <span>จัดกลุ่มตาม:</span>
                    <select value={boardGroupBy} onChange={(e) => setBoardGroupBy(e.target.value as BoardGroupBy)}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700">
                      {GROUP_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </div>
                )}
                {canEdit && <span className="text-[11px] text-slate-400 ml-auto hidden sm:inline">ลากการ์ดข้ามคอลัมน์เพื่อเปลี่ยน{GROUP_OPTIONS.find((o) => o.key === boardGroupEff)?.label} · คลิกการ์ดเพื่อแก้</span>}
              </div>
              <SubscriptionsBoard
                rows={boardType === "all" ? boardRows : boardRows.filter((r) => r.type === boardType)}
                settings={settings}
                groupBy={boardGroupEff}
                activeOnly={boardActive ? boardPref : null}
                onEdit={canEdit ? openEdit : openInvoices}
                onMove={canEdit ? boardMove : () => {}}
                onToggleActive={canEdit ? boardToggleActive : undefined}
              />
            </div>
          )}
        </div>
      </div>

      {/* ป๊อปอัป */}
      <SubscriptionFormModal open={formOpen} editing={editing} categories={categories} groups={groups} saving={saving} defaults={createDefaults}
        chromeProfiles={chromeProfiles} onChromeProfilesChanged={reloadChromeProfiles} settings={settings}
        onClose={() => !saving && setFormOpen(false)} onSave={handleSave} />

      <ChromeProfilesModal open={profilesOpen} profiles={chromeProfiles ?? []} canEdit={canEdit} highlightEmail={profilesHighlight}
        onClose={() => { setProfilesOpen(false); setProfilesHighlight(null); }} onChanged={reloadChromeProfiles} />

      <InvoicesModal sub={invTarget} canEdit={canEdit} settings={settings} onClose={() => setInvTarget(null)} />

      <DownloadInvoiceModal sub={dlTarget} canEdit={canEdit}
        onClose={() => setDlTarget(null)}
        onEdit={(s) => { setDlTarget(null); openEdit(s); }} />

      <ConfirmDialog open={!!delTarget} variant="danger" loading={deleting}
        title="ลบรายการ subscription?"
        message={<>ต้องการลบ <b>{delTarget?.name}</b> ออกถาวรหรือไม่?<br /><span className="text-xs text-slate-400">ใบเสร็จที่แนบไว้จะถูกลบด้วย</span></>}
        confirmText="ลบรายการ" onClose={() => !deleting && setDelTarget(null)} onConfirm={doDelete} />
    </PlaygroundShell>
  );
}

function Metric({ icon, label, value, valueClass }: { icon: string; label: string; value: string; valueClass: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-base">{icon}</span>
      <span className="text-xs text-slate-400">{label}</span>
      <span className={`text-sm font-bold tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}
