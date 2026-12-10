"use client";

// ============================================================
// PartnerManager (ของกลาง) — หน้า Partner: ลูกค้า + ผู้จำหน่าย (partners_v2)
//   list (ออกแบบใหม่ 2026-11-22 · เจ้าของเลือกแบบ A ตารางแน่น): การ์ดสรุป + แท็บประเภท + ตารางกลาง DataTable
//     (ค้น/กรอง/มุมมองที่บันทึก/จัดคอลัมน์/ส่งออก/การ์ดบนมือถือ) · สรุปต่อรายจาก /api/partners/summary
//     ป้าย "น่าจะเป็นผู้จำหน่าย" (lib/partner-insights) · แก้หลายรายผ่าน bulk-update + ย้อนกลับ · ถังขยะ = is_active false กู้คืนได้
//     ยอดค้าง/ครบกำหนด/วงเงิน = เฉพาะสิทธิ์ cashflow.view
//   แท็บ "⚠️ ข้อมูลไม่ครบ" (ย้ายมาจากหน้า /master/partner-data-check 2026-11-11 · ลิงก์ ?tab=incomplete)
//     → กดแถวเปิดป๊อปบนหน้านี้ มีกล่องเติมเฉพาะช่องที่ขาด + ข้ามไปรายถัดไป · กติกา lib/partner-data-check
//   drawer: ดู (view) + แก้ไข/เพิ่ม (form) · โซนร้านจีนเฉพาะผู้ขาย
//   บันทึกผ่าน master-v2 กลาง (POST/PATCH) → เคารพ field permission + audit
// ============================================================

import { useState, useEffect, useMemo, useCallback, type ReactNode } from "react";
import { createPortal } from "react-dom";
import nextDynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type DataTableView, type RowAction } from "@/components/data-table";
import type { StatFilterCard } from "@/components/stat-filter-cards";
import { StatFilterCardsCustom } from "@/components/stat-filter-cards/custom";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { AppLogo, LogoPicker } from "@/components/logo-picker";
import { formatDate } from "@/lib/date";
import { todayTH } from "@/lib/partner-insights";
import type { PartnerSummaryRow } from "@/app/api/partners/summary/route";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useOpenParam, useNewParam } from "@/lib/open-param";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { Spinner } from "@/components/spinner";
import { ConfirmDialog, DrawerShell } from "@/components/modal";
import { PurchaseCreditTermInput } from "@/components/purchase-credit-term-input";
import { PurchaseLeadTimeInput } from "@/components/purchase-lead-time-input";
import { formatCreditTerm, salesCreditTermOf } from "@/lib/credit-term";
import { useDrawerResize } from "@/lib/use-drawer-resize";
import { shopNameSimilarity } from "@/lib/partner-match";
import { checkRow, isChinaPartner, isIncomplete, partnerGaps, sortCheckRows, type PartnerCheckRow } from "@/lib/partner-data-check";
import { PartnerIncompleteTab } from "./incomplete-tab";
import { PartnerQuickFix } from "./quick-fix";
import { PartnerDetail } from "./partner-detail";

// popup สแกนร้านซ้ำ — โหลดเฉพาะตอนกดใช้
const RecordHistoryDrawer = nextDynamic(() => import("@/components/activity-feed/record-history-drawer").then((m) => m.RecordHistoryDrawer), { ssr: false });
const DuplicateScanModal = nextDynamic(() => import("./duplicate-scan").then((m) => m.DuplicateScanModal), { ssr: false });

type Partner = Record<string, unknown> & { id: string };
type Tab = "all" | "customer" | "supplier" | "china" | "suspect" | "incomplete" | "due" | "trash";
type Mode = "view" | "edit" | "create";

const s = (p: Partner | null, k: string): string => { const v = p?.[k]; return v == null ? "" : String(v); };
const b = (p: Partner | null, k: string): boolean => p?.[k] === true;
const nameOf = (p: Partner) => s(p, "display_name") || s(p, "name_th") || s(p, "name_en") || s(p, "code") || "(ไม่มีชื่อ)";
const isChina = (p: Partner) => isChinaPartner(p);   // กติกาเดียวกับแท็บข้อมูลไม่ครบ (lib/partner-data-check)

const AV = ["#4f46e5", "#0891b2", "#7c3aed", "#db2777", "#059669", "#d97706", "#2563eb", "#dc2626"];
function initials(n: string) { const m = n.replace(/[^\p{L}\p{N} ]/gu, "").trim().split(/\s+/); return ((m[0]?.[0] || "") + (m.length > 1 ? m[m.length - 1][0] : (m[0]?.[1] || ""))).toUpperCase() || "?"; }
function avColor(code: string) { let h = 0; for (const c of code) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV[h % AV.length]; }
// สัญลักษณ์เงิน — ข้อมูลจริงใช้ทั้ง RMB / YUAN / CNY (จีน), THB, USD
const CUR_SYM: Record<string, string> = { CNY: "¥", RMB: "¥", YUAN: "¥", USD: "$", THB: "฿" };
function money(v: unknown, cur: string) { const n = Number(v); return n > 0 ? (CUR_SYM[(cur || "THB").toUpperCase()] ?? "") + n.toLocaleString("th-TH") + (CUR_SYM[(cur || "").toUpperCase()] ? "" : ` ${cur}`) : ""; }

function Badges({ p }: { p: Partner }) {
  const t = useT();
  return (
    <div className="flex gap-1 flex-wrap">
      {b(p, "is_customer") && <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-sky-50 text-sky-700"><Icon name="user-heart" />{t("ลูกค้า", "Customer")}</span>}
      {b(p, "is_supplier") && <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700"><Icon name="truck" />{t("ผู้จำหน่าย", "Supplier")}</span>}
    </div>
  );
}

/** ตัวย่อวงกลม หรือโลโก้ร้าน (partners_v2.logo_url) */
function PartnerAvatar({ p, size = 36 }: { p: Partner; size?: number }) {
  if (s(p, "logo_url")) return <AppLogo src={s(p, "logo_url")} name={nameOf(p)} size={size} className="rounded-[10px] flex-none" />;
  return <div style={{ width: size, height: size, background: avColor(s(p, "code") || p.id) }}
    className="rounded-[10px] flex-none flex items-center justify-center font-bold text-[12px] text-white">{initials(nameOf(p))}</div>;
}

/** แถวที่ส่งเข้าตารางกลาง = ข้อมูลคู่ค้า + สรุป + ช่องข้อความสำเร็จรูป (ใช้ค้นหา/กรอง/โหมดการ์ดบนมือถือ) */
type Row = Partner & {
  _name: string; _type: string; _country: string; _contact: string; _last: string; _lastDate: string;
  _credit: string; _gaps: string; _gapCount: number; _open: number; _suspect: boolean;
};

const lineUrl = (id: string) => `https://line.me/R/ti/p/${id.startsWith("@") ? id : "~" + id}`;
const THB = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });

export function PartnerManager() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { can } = useAuth();
  const canEdit = can("products.edit" as Parameters<typeof can>[0]);
  const canCreate = can("products.create" as Parameters<typeof can>[0]);
  const showMoney = can("cashflow.view");

  const [all, setAll] = useState<Partner[]>([]);   // รวมรายที่อยู่ในถังขยะ (is_active=false)
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  // ลิงก์ ?tab=incomplete (หน้า /master/partner-data-check เดิมพามาที่นี่) → เปิดแท็บข้อมูลไม่ครบเลย
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "incomplete" ? "incomplete" : "all");
  const [sel, setSel] = useState<Partner | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [fix, setFix] = useState(false);   // ป๊อปเปิดจากแท็บข้อมูลไม่ครบ → โชว์กล่องเติมช่องที่ขาด
  const [dupOpen, setDupOpen] = useState(false);
  const [sum, setSum] = useState<Record<string, PartnerSummaryRow>>({});
  const [resetSel, setResetSel] = useState(0);
  const [history, setHistory] = useState<Partner | null>(null);
  const [toTrash, setToTrash] = useState<Partner[] | null>(null);
  const [busy, setBusy] = useState(false);
  // แท็บ "ข้อมูลไม่ครบ" — นับเอกสารที่เคยออกต้องใช้ฝั่ง server (ใบขาย/ใบสั่งซื้อ)
  const [inc, setInc] = useState<PartnerCheckRow[]>([]);
  const [incLoading, setIncLoading] = useState(true);
  const [incError, setIncError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(null);
    try {
      const res = await apiFetch("/api/master-v2/partners?limit=2000&sort_by=display_name&sort_dir=asc&include_inactive=true");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setAll((j.data ?? []) as Partner[]);
    } catch (e) { setLoadErr(e instanceof Error ? e.message : "โหลดรายชื่อ Partner ไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, []);
  const loadSum = useCallback(async () => {
    try {
      const res = await apiFetch("/api/partners/summary");
      const j = await res.json();
      if (res.ok && !j.error) setSum((j.data ?? {}) as Record<string, PartnerSummaryRow>);
    } catch { /* สรุปเป็นส่วนเสริม — โหลดไม่ได้ ตารางยังใช้ได้ */ }
  }, []);
  const loadInc = useCallback(async () => {
    setIncLoading(true); setIncError(null);
    try {
      const res = await apiFetch("/api/master/partner-data-check");
      const j = (await res.json()) as { data?: PartnerCheckRow[]; error?: string | null };
      if (!res.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setInc(j.data ?? []);
    } catch (e) { setIncError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setIncLoading(false); }
  }, []);
  useEffect(() => { void load(); void loadSum(); void loadInc(); }, [load, loadSum, loadInc]);

  const active = useMemo(() => all.filter((p) => p.is_active !== false), [all]);
  const trash = useMemo(() => all.filter((p) => p.is_active === false), [all]);

  const counts = useMemo(() => ({
    all: active.length,
    customer: active.filter((p) => b(p, "is_customer")).length,
    supplier: active.filter((p) => b(p, "is_supplier")).length,
    china: active.filter(isChina).length,
    suspect: active.filter((p) => sum[p.id]?.suspectSupplier).length,
    // ตัวเลขบนการ์ด = รายที่เคยออกเอกสารแล้ว และขาดช่องที่เอกสารต้องพิมพ์ (กรอกพวกนี้ก่อนคุ้มสุด)
    incomplete: inc.filter((r) => r.doc_count > 0 && r.missing_required).length,
    due: active.filter((p) => Number(sum[p.id]?.overdueDocs) > 0).length,
    trash: trash.length,
  }), [active, trash, inc, sum]);

  // แปลงเป็นแถวของตารางกลาง (ช่อง _x = ข้อความสำเร็จรูปไว้ค้น/กรอง/โชว์การ์ดมือถือ)
  const toRow = useCallback((p: Partner): Row => {
    const sm = sum[p.id];
    const gaps = partnerGaps(p).map((g) => g.label);
    const sup = b(p, "is_supplier"), cus = b(p, "is_customer");
    const terms = [
      sup && s(p, "purchase_credit_term") ? `จ่ายร้าน ${formatCreditTerm(s(p, "purchase_credit_term"))}` : "",
      cus && salesCreditTermOf(p as { sales_credit_term?: unknown }) ? `ลูกค้าจ่าย ${formatCreditTerm(salesCreditTermOf(p as { sales_credit_term?: unknown }))}` : "",
    ].filter(Boolean);
    if (!terms.length) gaps.push("เครดิต");
    const lastDate = [sm?.buyLast, sm?.sellLast].filter(Boolean).sort().pop() ?? "";
    return {
      ...p,
      _name: nameOf(p),
      _type: [cus ? "ลูกค้า" : "", sup ? "ผู้จำหน่าย" : ""].filter(Boolean).join(" + "),
      _country: isChina(p) ? "จีน" : "ไทย",
      _contact: [s(p, "mobile") || s(p, "phone"), s(p, "line_id") && `LINE ${s(p, "line_id")}`, s(p, "wechat_id") && `WeChat ${s(p, "wechat_id")}`].filter(Boolean).join(" · "),
      _last: sm ? [sm.buyCount ? `ซื้อ ${sm.buyCount} ใบ` : "", sm.sellCount ? `ขาย ${sm.sellCount} ใบ` : "", lastDate ? `ล่าสุด ${formatDate(lastDate)}` : ""].filter(Boolean).join(" · ") : "",
      _lastDate: lastDate,
      _credit: terms.join(" · "),
      _gaps: gaps.length ? `ขาด ${gaps.join(", ")}` : "",
      _gapCount: gaps.length,
      _open: (sm?.payOpen ?? 0) + (sm?.recvOpen ?? 0),
      _suspect: !!sm?.suspectSupplier,
    };
  }, [sum]);

  const tabRows = useMemo<Row[]>(() => {
    const src = tab === "trash" ? trash : active;
    return src.filter((p) => {
      if (tab === "customer") return b(p, "is_customer");
      if (tab === "supplier") return b(p, "is_supplier");
      if (tab === "china") return isChina(p);
      if (tab === "suspect") return !!sum[p.id]?.suspectSupplier;
      if (tab === "due") return Number(sum[p.id]?.overdueDocs) > 0;
      return true;
    }).map(toRow);
  }, [tab, active, trash, sum, toRow]);

  const openView = (p: Partner) => { setSel(p); setMode("view"); setFix(false); };
  // จากแท็บข้อมูลไม่ครบ: เปิดป๊อปบนหน้านี้ + กล่องเติมช่องที่ขาด
  const openFix = useCallback((r: PartnerCheckRow) => {
    const p = all.find((x) => x.id === r.id);
    if (!p) { toast.error("ยังโหลดรายชื่อคู่ค้าไม่เสร็จ ลองอีกครั้ง"); return; }
    setSel(p); setMode("view"); setFix(true);
  }, [all, toast]);
  // รายถัดไปในแท็บข้อมูลไม่ครบ (ลำดับเดียวกับตาราง: ออกเอกสารบ่อยสุดก่อน)
  const nextFix = useMemo(() => {
    if (!sel || !fix) return null;
    const i = inc.findIndex((r) => r.id === sel.id);
    return inc.find((r, j) => j > i && r.id !== sel.id) ?? null;
  }, [inc, sel, fix]);
  // ลิงก์ตรงถึงคู่ค้า `?open=<id>` (จาก Global Search / หน้าอื่น) → เปิดป๊อปให้เลยเมื่อโหลดรายชื่อเสร็จ
  useOpenParam(!loading && all.length > 0, (id) => { const p = all.find((x) => x.id === id); if (p) openView(p); });
  const openCreate = () => {
    setSel({ id: "", default_currency: "THB", is_customer: tab === "customer", is_supplier: tab === "supplier" || tab === "china", is_company: true } as Partner);
    setMode("create");
  };
  useNewParam(canCreate && !loading, openCreate);   // ลิงก์ `?new=1` (คำสั่งลัดจาก Global Search) → เปิดฟอร์มสร้างใหม่ให้เลย
  const afterSave = (saved: Partner) => {
    setAll((rows) => { const i = rows.findIndex((r) => r.id === saved.id); if (i < 0) return [saved, ...rows]; const c = [...rows]; c[i] = saved; return c; });
    // คิดแถว "ข้อมูลไม่ครบ" ใหม่ด้วยกติกาเดียวกับ server (ครบแล้ว = หายจากรายการ · คงจำนวนเอกสารเดิม)
    setInc((rows) => {
      const old = rows.find((r) => r.id === saved.id);
      const row = checkRow(saved, old?.so_count ?? 0, old?.po_count ?? 0);
      const rest = rows.filter((r) => r.id !== saved.id);
      return isIncomplete(row) ? sortCheckRows([...rest, row]) : rest;
    });
    setSel(saved); setMode("view");
  };

  /**
   * แก้หลายรายพร้อมกัน ผ่านของกลาง master-v2 bulk-update (โหมด edits ราย id · เช็กสิทธิ์ + ลงประวัติรายแถว)
   * แล้วขึ้นแจ้งผลมุมจอมีปุ่ม "ย้อนกลับ" = ส่งค่าเดิมกลับไปแบบเดียวกัน
   */
  const bulkPatch = useCallback(async (rows: Partner[], change: (p: Partner) => Record<string, unknown>, done: string) => {
    const edits = rows.map((p) => ({ id: p.id, changes: change(p) }))
      .filter((e) => Object.entries(e.changes).some(([k, v]) => (rows.find((r) => r.id === e.id)?.[k] ?? null) !== v));
    if (!edits.length) { toast.info(tr("ทุกรายเป็นแบบนี้อยู่แล้ว", "Already set")); return; }
    const before = edits.map((e) => { const p = rows.find((r) => r.id === e.id)!; return { id: e.id, changes: Object.fromEntries(Object.keys(e.changes).map((k) => [k, p[k] ?? null])) }; });
    const send = async (list: typeof edits) => {
      const res = await apiFetch("/api/master-v2/partners/bulk-update", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: list }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const map = new Map(list.map((e) => [e.id, e.changes]));
      setAll((cur) => cur.map((p) => (map.has(p.id) ? { ...p, ...map.get(p.id) } : p)));
    };
    setBusy(true);
    try {
      await send(edits);
      setResetSel((k) => k + 1);
      toast.undo(`${done} ${edits.length} ${tr("ราย", "partners")}`, async () => {
        try { await send(before); toast.success(tr("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error(e instanceof Error ? e.message : tr("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      }, { ms: 10000 });
      void loadSum(); void loadInc();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  }, [toast, loadSum, loadInc]);

  const toSupplierOnly = (rows: Partner[]) => bulkPatch(rows, () => ({ is_supplier: true, is_customer: false }), tr("เปลี่ยนเป็นผู้จำหน่ายแล้ว", "Changed to supplier"));
  const addSupplier = (rows: Partner[]) => bulkPatch(rows, () => ({ is_supplier: true }), tr("ติดป้ายผู้จำหน่ายเพิ่มแล้ว", "Supplier tag added"));
  const copy = (text: string) => { void navigator.clipboard?.writeText(text).then(() => toast.success(tr(`คัดลอก ${text} แล้ว`, `Copied ${text}`))).catch(() => toast.error(tr("คัดลอกไม่ได้", "Copy failed"))); };

  // ตารางแบบ A (เจ้าของเลือก 2026-12-10): ทุกช่องบรรทัดเดียว ตัวเล็กลง ป้ายประเภทเป็นจุดสี — รายละเอียดเต็มอยู่ใน drawer / ชี้ดู
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "_name", accessorKey: "_name", header: "Partner", size: 230,
      cell: ({ row: { original: p } }) => (
        <div className="flex items-center gap-2 min-w-0" title={`${p._name}${s(p, "code") ? ` · ${s(p, "code")}` : ""}`}>
          <PartnerAvatar p={p} size={22} />
          <span className="font-medium text-[12.5px] truncate">{p._name}</span>
        </div>
      ),
    },
    {
      id: "_type", accessorKey: "_type", header: t("ประเภท", "Type"), size: 130, meta: { filterType: "select" },
      cell: ({ row: { original: p } }) => {
        const cus = b(p, "is_customer"), sup = b(p, "is_supplier");
        const label = cus && sup ? t("ทั้งสอง", "Both") : sup ? t("ผู้จำหน่าย", "Supplier") : cus ? t("ลูกค้า", "Customer") : "—";
        const dot = cus && sup ? "bg-violet-500" : sup ? "bg-emerald-500" : cus ? "bg-sky-500" : "bg-slate-300";
        return (
          <div className="flex items-center gap-1.5 text-[12px] whitespace-nowrap min-w-0">
            <span className={`h-[7px] w-[7px] rounded-full flex-none ${dot}`} />{label}
            {p._suspect && (
              <span onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-[10.5px] px-1.5 rounded bg-amber-50 text-amber-700"
                title={t(`น่าจะเป็นผู้จำหน่าย — มีสินค้า ${sum[p.id]?.items ?? 0} รายการ · ใบสั่งซื้อ ${sum[p.id]?.buyCount ?? 0} ใบ ผูกกับร้านนี้`, `Likely a supplier — ${sum[p.id]?.items ?? 0} items · ${sum[p.id]?.buyCount ?? 0} POs linked`)}>
                <Icon name="alert-triangle" />
                {canEdit && <>
                  <button type="button" disabled={busy} className="underline hover:text-amber-900" onClick={() => void toSupplierOnly([p])}>{t("เปลี่ยน", "Switch")}</button>
                  <button type="button" disabled={busy} className="underline hover:text-amber-900" onClick={() => void addSupplier([p])}>{t("ทั้งสอง", "Both")}</button>
                </>}
              </span>
            )}
          </div>
        );
      },
    },
    { id: "_country", accessorKey: "_country", header: t("ประเทศ", "Country"), size: 70, meta: { filterType: "select" },
      cell: ({ getValue }) => <span className={`text-[12px] ${getValue() === "จีน" ? "text-rose-600" : "text-slate-500"}`}>{getValue() === "จีน" ? t("จีน", "China") : t("ไทย", "Thailand")}</span> },
    {
      id: "_contact", accessorKey: "_contact", header: t("ติดต่อ", "Contact"), size: 150, enableSorting: false,
      cell: ({ row: { original: p } }) => {
        const tel = s(p, "mobile") || s(p, "phone");
        const others = [s(p, "line_id") && "LINE", s(p, "wechat_id") && "WeChat"].filter(Boolean).length;
        if (!tel && !others) return <span className="text-slate-300">—</span>;
        return (
          <div className="flex items-center gap-1.5 text-[12px] whitespace-nowrap min-w-0" onClick={(e) => e.stopPropagation()}>
            {tel
              ? <a href={`tel:${tel.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 text-slate-700 hover:text-indigo-600 no-underline truncate"><Icon name="phone" className="text-emerald-600" />{tel}</a>
              : s(p, "line_id") ? <a href={lineUrl(s(p, "line_id"))} target="_blank" rel="noreferrer" className="text-emerald-700 hover:underline no-underline truncate">LINE {s(p, "line_id")}</a>
              : <button type="button" onClick={() => copy(s(p, "wechat_id"))} title={t("กดเพื่อคัดลอก ไปวางใน WeChat", "Click to copy for WeChat")} className="text-green-700 hover:underline truncate">WeChat {s(p, "wechat_id")}</button>}
            {tel && others > 0 && <span className="text-[10.5px] text-slate-400" title={[s(p, "line_id") && `LINE ${s(p, "line_id")}`, s(p, "wechat_id") && `WeChat ${s(p, "wechat_id")}`].filter(Boolean).join(" · ")}>+{others}</span>}
          </div>
        );
      },
    },
    { id: "province", accessorKey: "province", header: t("จังหวัด", "Province"), size: 100, meta: { filterType: "select" },
      cell: ({ getValue }) => getValue() ? <span className="text-[12px] text-slate-600">{String(getValue())}</span> : <span className="text-slate-300">—</span> },
    { id: "default_currency", accessorKey: "default_currency", header: t("สกุลเงิน", "Currency"), size: 70, meta: { filterType: "select" },
      cell: ({ getValue }) => <span className="text-[12px] text-slate-500">{String(getValue() || "—")}</span> },
    {
      id: "_lastDate", accessorKey: "_lastDate", header: t("ซื้อขายล่าสุด", "Last trade"), size: 110,
      cell: ({ row: { original: p } }) => {
        const sm = sum[p.id];
        if (!sm || !p._lastDate) return <span className="text-slate-300">—</span>;
        const detail = [sm.buyCount ? t(`ซื้อ ${sm.buyCount}`, `${sm.buyCount} buys`) : "", sm.sellCount ? t(`ขาย ${sm.sellCount}`, `${sm.sellCount} sales`) : "", sm.items ? t(`สินค้า ${sm.items}`, `${sm.items} items`) : ""].filter(Boolean).join(" · ");
        return <span className="text-[12px] tabular-nums" title={detail}>{formatDate(p._lastDate)}</span>;
      },
    },
    {
      id: "_open", accessorKey: "_open", header: t("ยอดค้าง", "Outstanding"), size: 110, meta: { permission: "cashflow.view", filterType: "number" },
      cell: ({ row: { original: p } }) => {
        const sm = sum[p.id];
        if (!sm || !p._open) return <span className="text-slate-300">—</span>;
        const tip = [sm.payOpen ? t(`ต้องจ่าย ${THB(sm.payOpen)}`, `To pay ${THB(sm.payOpen)}`) : "", sm.recvOpen ? t(`ต้องรับ ${THB(sm.recvOpen)}`, `To receive ${THB(sm.recvOpen)}`) : "", sm.overdueDocs ? t(`เลยกำหนด ${sm.overdueDocs} ใบ`, `${sm.overdueDocs} overdue`) : ""].filter(Boolean).join(" · ");
        return <span className={`text-[12px] tabular-nums ${sm.overdueDocs ? "text-red-600 font-medium" : "text-slate-700"}`} title={tip}>{sm.payOpen ? "−" : ""}{THB(p._open)}</span>;
      },
    },
    {
      id: "nextDue", accessorFn: (p) => sum[p.id]?.nextDue ?? "", header: t("ครบกำหนด", "Due"), size: 90, meta: { permission: "cashflow.view" },
      cell: ({ getValue }) => { const d = String(getValue() || ""); return d ? <span className={`text-[12px] tabular-nums ${d < todayTH() ? "text-red-600 font-medium" : ""}`}>{formatDate(d)}</span> : <span className="text-slate-300">—</span>; },
    },
    {
      id: "_credit", accessorKey: "_credit", header: t("เครดิต / วงเงิน", "Credit / limit"), size: 150, enableSorting: false,
      cell: ({ row: { original: p } }) => {
        const lim = Number(p.credit_limit);
        if (!p._credit && !(showMoney && lim > 0)) return <span className="text-slate-300">—</span>;
        const txt = [p._credit, showMoney && lim > 0 ? t(`วงเงิน ${money(lim, s(p, "default_currency") || "THB")}`, `Limit ${money(lim, s(p, "default_currency") || "THB")}`) : ""].filter(Boolean).join(" · ");
        return <span className="text-[12px] text-sky-700 truncate block" title={txt}>{txt}</span>;
      },
    },
    {
      id: "_gaps", accessorKey: "_gapCount", header: t("ข้อมูลขาด", "Missing"), size: 110, meta: { filterType: "number" },
      cell: ({ row: { original: p } }) => p._gapCount
        ? <span className="text-[12px] text-amber-700 truncate block" title={p._gaps}>{t(`ขาด ${p._gapCount}`, `${p._gapCount} missing`)}</span>
        : <span className="text-[12px] text-emerald-600">{t("ครบ", "Complete")}</span>,
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [sum, canEdit, busy, showMoney, t]);

  const views = useMemo<DataTableView[]>(() => [
    { id: "all", label: t("ทั้งหมด", "All") },
    { id: "gaps", label: t("ข้อมูลไม่ครบ", "Incomplete"), filter: (r) => Number((r as Row)._gapCount) > 0 },
    { id: "noterm", label: t("ยังไม่ตั้งเครดิต", "No credit term"), filter: (r) => !(r as Row)._credit },
    { id: "active90", label: t("ซื้อขายใน 90 วัน", "Traded in 90 days"), filter: (r) => { const d = String((r as Row)._lastDate || ""); return !!d && d >= new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10); } },
    ...(showMoney ? [
      { id: "open", label: t("มียอดค้าง", "Outstanding"), filter: (r: Record<string, unknown>) => Number((r as Row)._open) > 0 },
      { id: "overdue", label: t("เลยกำหนด", "Overdue"), filter: (r: Record<string, unknown>) => Number(sum[String(r.id)]?.overdueDocs) > 0 },
    ] : []),
  ], [showMoney, sum, t]);

  const bulkActions = useMemo<BulkAction<Row>[]>(() => {
    if (!canEdit) return [];
    if (tab === "trash") return [{ label: t("↩ กู้คืน", "↩ Restore"), onClick: (rows) => void bulkPatch(rows, () => ({ is_active: true }), t("กู้คืนแล้ว", "Restored")) }];
    return [
      { label: t("เปลี่ยนเป็นผู้จำหน่าย", "Make supplier"), onClick: (rows) => void toSupplierOnly(rows) },
      { label: t("+ ป้ายผู้จำหน่าย", "+ Supplier tag"), onClick: (rows) => void addSupplier(rows) },
      { label: t("+ ป้ายลูกค้า", "+ Customer tag"), onClick: (rows) => void bulkPatch(rows, () => ({ is_customer: true }), t("ติดป้ายลูกค้าเพิ่มแล้ว", "Customer tag added")) },
      { label: t("เปลี่ยนเป็นลูกค้า", "Make customer"), onClick: (rows) => void bulkPatch(rows, () => ({ is_customer: true, is_supplier: false }), t("เปลี่ยนเป็นลูกค้าแล้ว", "Changed to customer")) },
      { label: t("ตั้งเครดิต →", "Set credit →"), onClick: (rows) => router.push(`/cashflow/credit-terms?side=${rows.every((r) => b(r, "is_supplier")) ? "supplier" : "customer"}`) },
      { label: t("ย้ายไปถังขยะ", "Move to trash"), variant: "danger", onClick: (rows) => setToTrash(rows) },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, tab, bulkPatch, t]);

  const rowActions = useMemo<RowAction<Row>[]>(() => [
    { id: "open", label: t("เปิดดู", "Open"), onClick: (p) => openView(p), defaultPlacement: "menu" },
    { id: "history", label: t("ประวัติการแก้ไข", "Edit history"), onClick: (p) => setHistory(p), defaultPlacement: "menu" },
    ...(canEdit ? [
      tab === "trash"
        ? { id: "restore", label: t("↩ กู้คืน", "↩ Restore"), onClick: (p: Row) => void bulkPatch([p], () => ({ is_active: true }), t("กู้คืนแล้ว", "Restored")), defaultPlacement: "menu" as const }
        : { id: "trash", label: t("ย้ายไปถังขยะ", "Move to trash"), variant: "danger" as const, onClick: (p: Row) => setToTrash([p]), defaultPlacement: "menu" as const },
    ] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [canEdit, tab, bulkPatch, t]);

  // การ์ดกดกรอง = ของกลาง StatFilterCardsCustom (แต่งได้ · เจ้าของเลือก 2026-12-10) — แทนการ์ดใหญ่ + แถบชิปซ้ำเดิม · ถังขยะย้ายไปไอคอนบนหัวหน้า
  const STAT_CARDS: StatFilterCard[] = [
    { key: "all", label: t("ทั้งหมด", "All"), value: counts.all, color: "#4f46e5", icon: <Icon name="users-group" />, keep: true },
    { key: "customer", label: t("ลูกค้า", "Customers"), value: counts.customer, color: "#0284c7", icon: <Icon name="user-heart" /> },
    { key: "supplier", label: t("ผู้จำหน่าย", "Suppliers"), value: counts.supplier, color: "#059669", icon: <Icon name="truck" /> },
    { key: "china", label: t("ร้านจีน", "China shops"), value: counts.china, color: "#e11d48", icon: <Icon name="world" /> },
    { key: "suspect", label: t("ป้ายน่าสงสัย", "Suspect label"), value: counts.suspect, color: "#d97706", icon: <Icon name="alert-triangle" />,
      hint: t("ติดลูกค้า แต่มีสินค้า/ใบสั่งซื้อ", "Tagged customer but has items/POs") },
    { key: "incomplete", label: t("ข้อมูลไม่ครบ", "Incomplete"), value: incLoading ? null : counts.incomplete, color: "#ea580c", icon: <Icon name="clipboard-list" />,
      hint: t("เฉพาะรายที่ออกเอกสารแล้ว", "Only partners with documents") },
    ...(showMoney ? [{ key: "due", label: t("เลยกำหนด", "Overdue"), value: counts.due, color: "#db2777", icon: <Icon name="clock" />,
      hint: t("มีเอกสารเลยกำหนดชำระ", "Has overdue documents") }] : []),
  ];
  const headBtn = "h-9 px-3 text-[12.5px] font-medium border border-slate-200 bg-white text-slate-600 rounded-[10px] hover:bg-slate-50 inline-flex items-center gap-1.5 no-underline";

  return (
    <div className="p-3 sm:p-5 max-w-[1400px] mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold tracking-tight flex items-center gap-2">
            <Icon name="users-group" className="text-indigo-600" /> Partners <span className="text-[14px] font-semibold text-slate-400 tabular-nums">{counts.all}</span>
          </h1>
          <p className="mt-0.5 text-[12.5px] text-slate-500 hidden sm:block">{t("ลูกค้า และผู้จำหน่าย — ติดต่อ ที่อยู่ ภาษี เครดิต และธนาคาร รวมที่เดียว", "Customers and suppliers — contacts, addresses, tax, credit and bank in one place")}</p>
        </div>
        <div className="flex gap-1.5 flex-wrap items-center">
          <Link href="/cashflow/credit-terms" className={headBtn} title={t("จัดการเครดิตเทอม", "Manage credit terms")}>
            <Icon name="credit-card" className="text-sky-600" /><span className="hidden sm:inline">{t("เครดิตเทอม", "Credit terms")}</span>
          </Link>
          <button onClick={() => setDupOpen(true)} className={headBtn}
            title={t("หาคู่ค้า/ร้านที่ชื่อคล้ายกันมาก (มักเกิดจากพิมพ์ชื่อไม่เหมือนเดิมตอนสร้างใหม่)", "Find partners with very similar names (often typed differently when created)")}>
            <Icon name="copy" className="text-emerald-600" /><span className="hidden sm:inline">{t("สแกนร้านซ้ำ", "Find duplicates")}</span>
          </button>
          <button onClick={() => setTab(tab === "trash" ? "all" : "trash")} aria-pressed={tab === "trash"}
            className={`${headBtn} ${tab === "trash" ? "!border-rose-300 !bg-rose-50 !text-rose-700" : ""}`}
            title={t(`ถังขยะ — คู่ค้าที่ปิดใช้งาน ${counts.trash} ราย (กู้คืนได้)`, `Trash — ${counts.trash} deactivated partners (restorable)`)}>
            <Icon name="trash" className="text-rose-500" />
            {counts.trash > 0 && <span className="text-[11px] tabular-nums px-1.5 rounded-full bg-rose-50 text-rose-600">{counts.trash}</span>}
          </button>
          {canCreate && (
            <button onClick={openCreate} className="h-9 px-3.5 text-[13px] font-semibold bg-indigo-600 text-white rounded-[10px] hover:bg-indigo-700 inline-flex items-center gap-1.5">
              <Icon name="plus" /><span className="hidden sm:inline">{t("เพิ่ม Partner", "Add partner")}</span>
            </button>
          )}
        </div>
      </div>

      {tab === "trash" ? (
        <div className="mb-3 flex items-center gap-3 flex-wrap text-[12.5px] bg-rose-50/60 border border-rose-200 text-rose-800 rounded-[10px] px-3.5 py-2.5">
          <Icon name="trash" />
          <span className="flex-1 min-w-[200px]">{t("ถังขยะ = คู่ค้าที่ปิดใช้งานแล้ว ไม่โชว์ในตัวเลือกคู่ค้า แต่เอกสารเก่ายังอ้างถึงได้ · ติ๊กแล้วกด “กู้คืน” เพื่อนำกลับมา",
            "Trash = deactivated partners, hidden from pickers but old documents still refer to them · tick and press “Restore” to bring back")}</span>
          <button onClick={() => setTab("all")} className="h-8 px-3 rounded-lg bg-white border border-rose-200 text-rose-700 font-medium hover:bg-rose-50">{t("← กลับรายชื่อ", "← Back to list")}</button>
        </div>
      ) : (
        <StatFilterCardsCustom scope="partners" cards={STAT_CARDS} value={tab} onChange={(k) => setTab(k as Tab)} defaultHidden={["due"]} className="mb-3" />
      )}
      {tab === "suspect" && counts.suspect > 0 && (
        <div className="mb-3 text-[12.5px] bg-amber-50 border border-amber-200 text-amber-800 rounded-[10px] px-3.5 py-2.5">
          {t("รายเหล่านี้ติดป้าย “ลูกค้า” อย่างเดียว แต่มีสินค้าหรือใบสั่งซื้อผูกกับร้าน — น่าจะเป็นผู้จำหน่าย · กด “เปลี่ยน” ทีละราย หรือติ๊กหลายรายแล้วเลือกคำสั่งด้านล่าง (ย้อนกลับได้)",
            "These are tagged “customer” only but have items or POs — likely suppliers · press “Switch” per row, or tick several and pick an action below (undoable)")}
        </div>
      )}

      {tab === "incomplete" ? (
        <PartnerIncompleteTab rows={inc} loading={incLoading} error={incError} onRetry={() => void loadInc()} onOpen={openFix} />
      ) : (
        <DataTable<Row>
          tableId="master-partners"
          data={tabRows}
          columns={columns}
          loading={loading}
          error={loadErr ?? undefined}
          onRetry={() => void load()}
          views={views}
          searchPlaceholder={t("ค้นหาชื่อ / รหัส / เบอร์โทร / เลขภาษี / จังหวัด / LINE / WeChat…", "Search name / code / phone / tax ID / province / LINE / WeChat…")}
          searchableKeys={["_name", "code", "name_en", "phone", "mobile", "tax_id", "province", "line_id", "wechat_id"]}
          onRowClick={(p) => openView(p)}
          rowActions={rowActions}
          bulkActions={bulkActions}
          bulkBarPosition="bottom"
          bulkUnit={t("ราย", "partners")}
          selectionResetKey={resetSel}
          pageSize={50}
          canCheck={(perm) => can(perm as Parameters<typeof can>[0])}
          exportFilename="partners"
          exportEntityType="partners_v2"
          toolbarMore
          enableCards
          cardConfig={{ primary: "_name", subtitle: "_type", lines: ["_contact", "_last", "_credit", "_gaps"] }}
          emptyMessage={tab === "trash" ? t("ถังขยะว่าง", "Trash is empty") : t("ไม่พบ Partner ที่ตรงเงื่อนไข ลองเปลี่ยนคำค้นหรือการ์ดที่เลือก", "No partners match — try another search or card")}
        />
      )}

      {sel && <PartnerDrawer partner={sel} mode={mode} canEdit={canEdit} others={active.filter((p) => p.id !== sel.id)}
        onMode={setMode} onClose={() => setSel(null)} onSaved={afterSave}
        onRemoved={() => { setSel(null); void load(); void loadInc(); }}
        fix={fix} onNext={nextFix ? () => openFix(nextFix) : undefined} summary={sum[sel.id]} />}

      <DuplicateScanModal open={dupOpen} onClose={() => setDupOpen(false)}
        onOpenPartner={(id) => { const p = all.find((r) => r.id === id); if (p) { setDupOpen(false); openView(p); } }} />

      <ConfirmDialog open={!!toTrash} onClose={() => { if (!busy) setToTrash(null); }} loading={busy} variant="danger"
        title={t(`ย้าย ${toTrash?.length ?? 0} รายไปถังขยะ?`, `Move ${toTrash?.length ?? 0} to trash?`)} confirmText={t("ย้ายไปถังขยะ", "Move to trash")} cancelText={t("ไม่ย้าย", "Cancel")}
        message={t("จะหายจากรายชื่อและตัวเลือกคู่ค้า — เอกสารเก่าที่อ้างถึงยังดูได้ตามเดิม · กู้คืนได้ที่ไอคอนถังขยะบนหัวหน้า (หรือกด ย้อนกลับ ที่แจ้งผลมุมจอ)", "They disappear from lists and pickers — old documents still work · restore from the trash icon at the top (or press Undo on the toast)")}
        onConfirm={() => { const rows = toTrash ?? []; void bulkPatch(rows, () => ({ is_active: false }), tr("ย้ายไปถังขยะแล้ว", "Moved to trash")).then(() => setToTrash(null)); }} />

      {history && <RecordHistoryDrawer target={{ entityType: "partners_v2", entityId: history.id, title: nameOf(history), subtitle: "ประวัติการแก้ไข" }} onClose={() => setHistory(null)} />}
    </div>
  );
}

// ============================================================
// PartnerDrawer — ดู / แก้ไข / เพิ่ม
// ============================================================
const CURRENCIES = ["THB", "CNY", "USD"];


function PartnerDrawer({ partner, mode, canEdit, others, onMode, onClose, onSaved, onRemoved, fix, onNext, summary }: {
  partner: Partner; mode: Mode; canEdit: boolean; others: Partner[];
  /** สรุปต่อราย (ยอดค้าง/ครบกำหนด/ซื้อขายล่าสุด) จาก /api/partners/summary */
  summary?: PartnerSummaryRow;
  onMode: (m: Mode) => void; onClose: () => void; onSaved: (p: Partner) => void;
  /** ปิดใช้งานสำเร็จ → หน้าแม่ปิดป๊อป + โหลดรายชื่อใหม่ */
  onRemoved: () => void;
  /** เปิดจากแท็บข้อมูลไม่ครบ → โชว์กล่องเติมช่องที่ขาดบนสุด */
  fix?: boolean;
  /** ไปรายถัดไปในแท็บข้อมูลไม่ครบ */
  onNext?: () => void;
}) {
  const toast = useToast();
  // ปิดใช้งาน (ไม่ลบทิ้ง — ใบสั่งซื้อ/ใบขาย/ราคาซัพพลายเออร์ ยังอ้างถึงคู่ค้านี้) · กู้คืนได้ที่หน้า ผู้จำหน่าย / ลูกค้า
  const [confirmOff, setConfirmOff] = useState(false);
  const [removing, setRemoving] = useState(false);
  const deactivate = async () => {
    setRemoving(true);
    try {
      const res = await apiFetch(`/api/master-v2/partners/${partner.id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "ปิดใช้งานไม่สำเร็จ");
      toast.success("ปิดใช้งานแล้ว — เอกสารเก่ายังอ้างถึงได้ตามเดิม");
      setConfirmOff(false);
      onRemoved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ปิดใช้งานไม่สำเร็จ"); }
    finally { setRemoving(false); }
  };
  const { width, startResize } = useDrawerResize("partnerDrawerWidthB", 1000);   // ของกลาง: ลากขอบซ้ายปรับกว้าง + จำค่า
  const [form, setForm] = useState<Partner>(partner);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [fixDirty, setFixDirty] = useState(false);   // กล่องเติมช่องที่ขาดมีค่าที่ยังไม่บันทึก
  const [confirmClose, setConfirmClose] = useState(false);
  const editing = mode === "edit" || mode === "create";

  useEffect(() => { setForm(partner); setDirty(false); }, [partner, mode]);
  useEffect(() => { setFixDirty(false); }, [partner.id]);
  // Esc ปิด = ลิ้นชักกลาง (DrawerShell) ทำให้ — เฉพาะชั้นบนสุด ไม่ปิดตอนกำลังพิมพ์

  const set = (k: string, v: unknown) => { setForm((f) => ({ ...f, [k]: v })); setDirty(true); };
  const tryClose = () => { if ((editing && dirty) || (!editing && fixDirty)) setConfirmClose(true); else onClose(); };

  const cur = s(form, "default_currency") || "THB";
  const isSup = b(form, "is_supplier");
  const showChina = editing ? isSup : isChina(form);

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      const FIELDS = ["code", "name_th", "name_en", "display_name", "is_customer", "is_supplier", "is_company",
        "phone", "mobile", "email", "line_id", "wechat_id", "website", "address_line", "sub_district", "district", "province", "postal_code", "country",
        "tax_id", "tax_branch", "credit_limit", "purchase_credit_term", "sales_credit_term", "purchase_lead_time", "default_currency",
        "bank_name_brief", "account_number", "bank_account_name", "sale_name", "shop_country", "is_taobao", "ship_before_pay", "buy_bill", "notes", "tags", "logo_url"];
      for (const k of FIELDS) if (form[k] !== partner[k]) payload[k] = form[k] ?? null;
      if (mode === "create") for (const k of FIELDS) if (form[k] != null && form[k] !== "") payload[k] = form[k];

      if (Object.keys(payload).length === 0) { toast.error("ไม่มีข้อมูลที่เปลี่ยน"); setSaving(false); return; }
      const url = mode === "create" ? "/api/master-v2/partners" : `/api/master-v2/partners/${partner.id}`;
      const res = await apiFetch(url, { method: mode === "create" ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      toast.success(mode === "create" ? "เพิ่ม Partner แล้ว" : "บันทึกแล้ว");
      onSaved({ ...form, ...(j.data as Partner) });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  const node = (
    <>
      {/* ลิ้นชักกลาง (DrawerShell) — พื้นหลัง/Esc/โฟกัส/แอนิเมชันมาตรฐาน · ปิดผ่านด่าน "ยังไม่บันทึก" (tryClose) */}
      <DrawerShell onClose={tryClose} width={width}>
        {/* จับลากปรับความกว้าง (ของกลาง useDrawerResize) */}
        <div onMouseDown={startResize} title="ลากเพื่อปรับความกว้าง"
          className="group absolute left-0 top-0 h-full w-1.5 cursor-ew-resize z-20 hover:bg-indigo-200/50 active:bg-indigo-300/60">
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-10 rounded-r bg-slate-300 group-hover:bg-indigo-400" />
        </div>
        {!editing && <button onClick={tryClose} aria-label="ปิด" className="absolute top-2 right-3 z-20 w-8 h-8 rounded-[9px] border border-slate-200 bg-white text-slate-500 hover:bg-slate-100">✕</button>}
        {/* header (โหมดแก้ไข/เพิ่ม · โหมดดู = การ์ดซ้ายของ PartnerDetail) */}
        {editing && <div className="px-[22px] pt-5 relative border-b border-slate-100">
          <button onClick={tryClose} className="absolute top-4 right-4 w-8 h-8 rounded-[9px] border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100">✕</button>
          <div className="flex gap-3.5 items-start">
            {s(form, "logo_url")
              ? <AppLogo src={s(form, "logo_url")} name={nameOf(form)} size={56} className="rounded-[15px] flex-none" />
              : <div className="w-[56px] h-[56px] rounded-[15px] flex-none flex items-center justify-center font-bold text-[19px] text-white" style={{ background: avColor(s(form, "code") || partner.id || "P") }}>{initials(nameOf(form))}</div>}
            <div className="min-w-0 pr-8">
              <h2 className="text-[18px] font-bold tracking-tight truncate">{mode === "create" ? "เพิ่ม Partner ใหม่" : nameOf(form)}</h2>
              <div className="text-[12.5px] text-slate-500 mt-0.5">{s(form, "name_en") && <span>{s(form, "name_en")} · </span>}<span className="font-mono">{s(form, "code") || "—"}</span></div>
              {mode !== "create" && <div className="mt-2"><Badges p={form} /></div>}
            </div>
          </div>
          <div className="pb-3.5" />
        </div>}

        {!editing && (
          <PartnerDetail partner={form} canEdit={canEdit} summary={summary}
            avatar={s(form, "logo_url")
              ? <AppLogo src={s(form, "logo_url")} name={nameOf(form)} size={56} className="rounded-[15px] flex-none" />
              : <div className="w-[56px] h-[56px] rounded-[15px] flex-none flex items-center justify-center font-bold text-[19px] text-white" style={{ background: avColor(s(form, "code") || partner.id || "P") }}>{initials(nameOf(form))}</div>}
            badges={<Badges p={form} />}
            topSlot={fix ? <PartnerQuickFix partner={partner} canEdit={canEdit} onSaved={onSaved} onNext={onNext} onDirtyChange={setFixDirty} /> : undefined}
            onSaved={(p) => { setForm(p); onSaved(p); }}
            onEditAll={() => onMode("edit")} onDeactivate={() => setConfirmOff(true)} />
        )}
        {editing && (
          <div className="px-[22px] py-4.5 overflow-y-auto flex-1">
            <div className="max-w-[760px]"><EditForm form={form} set={set} isSup={isSup} showChina={showChina} cur={cur} others={others} /></div>
          </div>
        )}

        {editing && (
          <div className="border-t border-slate-100 px-[22px] py-3 flex items-center gap-2.5">
            {dirty && <span className="text-[11.5px] text-amber-600 mr-auto flex items-center gap-1.5">● มีการแก้ไขที่ยังไม่บันทึก</span>}
            <button onClick={tryClose} className={`h-[38px] px-4 text-[13px] font-semibold rounded-[10px] border border-slate-200 bg-slate-50 text-slate-600 ${!dirty ? "ml-auto" : ""}`}>ยกเลิก</button>
            <button onClick={save} disabled={saving} className="h-[38px] px-[18px] text-[13px] font-semibold bg-indigo-600 text-white rounded-[10px] hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center gap-2">{saving && <Spinner />}💾 บันทึก</button>
          </div>
        )}
      </DrawerShell>
      <ConfirmDialog open={confirmOff} onClose={() => { if (!removing) setConfirmOff(false); }} onConfirm={() => void deactivate()} loading={removing}
        variant="danger" title="ปิดใช้งานคู่ค้านี้?" confirmText="ปิดใช้งาน" cancelText="ไม่ปิด"
        message={`"${nameOf(form)}" จะหายจากรายชื่อและตัวเลือกคู่ค้า — เอกสารเก่าที่อ้างถึงยังดูได้ตามเดิม · กู้คืนได้ที่ไอคอนถังขยะบนหัวหน้านี้`} />
      <ConfirmDialog open={confirmClose} onClose={() => setConfirmClose(false)} onConfirm={() => { setConfirmClose(false); onClose(); }}
        title="ออกโดยไม่บันทึก?" message="คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกหรือไม่?" confirmText="ออกโดยไม่บันทึก" variant="danger" />
    </>
  );
  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
}

const Lab = ({ children }: { children: ReactNode }) => <div className="text-[11px] font-bold tracking-wide uppercase text-slate-400 mb-2.5 flex items-center gap-1.5">{children}</div>;

const IN = "h-[38px] w-full border border-slate-200 rounded-[9px] px-2.5 text-[13px] focus:outline-2 focus:outline-indigo-500";
function Fld({ label, k, form, set, span, ph, prefix }: { label: string; k: string; form: Partner; set: (k: string, v: unknown) => void; span?: boolean; ph?: string; prefix?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${span ? "col-span-2" : ""}`}>
      <label className="text-[11.5px] font-semibold text-slate-600">{label}</label>
      <div className="relative">{prefix && <span className="absolute left-2.5 top-2 text-slate-400 text-[13px] pointer-events-none">{prefix}</span>}
        <input value={s(form, k)} onChange={(e) => set(k, e.target.value)} placeholder={ph} className={`${IN} ${prefix ? "pl-6" : ""}`} /></div>
    </div>
  );
}
function Tog({ label, k, form, set }: { label: string; k: string; form: Partner; set: (k: string, v: unknown) => void }) {
  const on = b(form, k);
  return (
    <button type="button" onClick={() => set(k, !on)} aria-pressed={on}
      className={`inline-flex items-center gap-2 border rounded-[10px] px-3 py-[7px] text-[12.5px] font-semibold ${on ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-slate-50 text-slate-500"}`}>
      <span className={`w-[34px] h-5 rounded-full relative transition ${on ? "bg-indigo-500" : "bg-slate-300"}`}><span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${on ? "left-[16px]" : "left-0.5"}`} /></span>
      {label}
    </button>
  );
}

/**
 * เตือนตอนพิมพ์ชื่อ: ชื่อนี้คล้ายกับร้านที่มีอยู่แล้วไหม (กันสร้างร้านซ้ำตั้งแต่ต้นทาง)
 * ใช้ของกลาง lib/partner-match — เตือนอย่างเดียว ไม่บล็อกการบันทึก (บางทีชื่อคล้ายกันจริง ๆ)
 */
function SimilarNameWarn({ form, others }: { form: Partner; others: Partner[] }) {
  const hits = useMemo(() => {
    const mine = [s(form, "display_name"), s(form, "name_th"), s(form, "name_en")].filter(Boolean);
    if (!mine.length) return [];
    return others
      .map((o) => {
        const theirs = [s(o, "display_name"), s(o, "name_th"), s(o, "name_en")].filter(Boolean);
        let best = 0;
        for (const a of mine) for (const b of theirs) best = Math.max(best, shopNameSimilarity(a, b));
        return { o, score: best };
      })
      .filter((h) => h.score >= 0.82)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
  }, [form, others]);

  if (!hits.length) return null;
  return (
    <div className="mt-2.5 text-[12.5px] bg-amber-50 border border-amber-200 text-amber-800 rounded-[10px] px-3.5 py-2.5">
      ⚠️ ชื่อนี้คล้ายกับที่มีอยู่แล้ว — เช็กก่อนว่าเป็นร้านเดียวกันหรือเปล่า
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {hits.map(({ o, score }) => (
          <span key={o.id} className="text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-900">
            {nameOf(o)} <span className="text-amber-500">{Math.round(score * 100)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function EditForm({ form, set, isSup, showChina, cur, others }: { form: Partner; set: (k: string, v: unknown) => void; isSup: boolean; showChina: boolean; cur: string; others: Partner[] }) {
  const tagsStr = Array.isArray(form.tags) ? (form.tags as string[]).join(", ") : s(form, "tags");
  const { can } = useAuth();
  const showLimit = can("cashflow.view");   // วงเงิน = ข้อมูลการเงินอ่อนไหว
  return (
    <div className="space-y-5">
      <section><Lab>🔖 ประเภท Partner</Lab>
        <div className="flex gap-2 flex-wrap"><Tog label="🛍️ เป็นลูกค้า" k="is_customer" form={form} set={set} /><Tog label="🏭 เป็นผู้จำหน่าย" k="is_supplier" form={form} set={set} /><Tog label="🏢 นิติบุคคล" k="is_company" form={form} set={set} /></div>
      </section>
      <section><Lab>🪪 ข้อมูลหลัก</Lab>
        <div className="grid grid-cols-2 gap-3">
          <Fld label="รหัส" k="code" form={form} set={set} ph="เว้นว่าง = ตั้งให้อัตโนมัติ" />
          <div className="flex flex-col gap-1.5"><label className="text-[11.5px] font-semibold text-slate-600">สกุลเงินหลัก</label>
            <select value={cur} onChange={(e) => set("default_currency", e.target.value)} className={IN}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <Fld label="ชื่อ (ไทย)" k="name_th" form={form} set={set} span />
          <Fld label="ชื่อ (อังกฤษ/จีน)" k="name_en" form={form} set={set} span />
          <Fld label="ชื่อที่แสดง" k="display_name" form={form} set={set} span ph="เว้นว่าง = ใช้ชื่อไทย" />
          <div className="col-span-2 flex flex-col gap-1.5"><label className="text-[11.5px] font-semibold text-slate-600">โลโก้ / รูปหน้าร้าน <span className="font-normal text-slate-400">(ไม่ใส่ = ใช้ตัวย่อ)</span></label>
            <LogoPicker value={s(form, "logo_url")} name={nameOf(form)} url={s(form, "website") || null} folder="partner-logos" onChange={(v) => set("logo_url", v || null)} /></div>
        </div>
        <SimilarNameWarn form={form} others={others} />
      </section>
      <section><Lab>📇 ติดต่อ</Lab>
        <div className="grid grid-cols-2 gap-3">
          <Fld label="เบอร์โทร" k="phone" form={form} set={set} /><Fld label="มือถือ" k="mobile" form={form} set={set} />
          <Fld label="LINE ID" k="line_id" form={form} set={set} /><Fld label="WeChat ID" k="wechat_id" form={form} set={set} />
          <Fld label="อีเมล" k="email" form={form} set={set} span /><Fld label="เว็บไซต์" k="website" form={form} set={set} span />
        </div>
      </section>
      <section><Lab>📍 ที่อยู่</Lab>
        <div className="grid grid-cols-2 gap-3">
          <Fld label="ที่อยู่" k="address_line" form={form} set={set} span />
          <Fld label="ตำบล/แขวง" k="sub_district" form={form} set={set} /><Fld label="อำเภอ/เขต" k="district" form={form} set={set} />
          <Fld label="จังหวัด" k="province" form={form} set={set} /><Fld label="รหัสไปรษณีย์" k="postal_code" form={form} set={set} />
        </div>
      </section>
      <section><Lab>🧾 ภาษี</Lab>
        <div className="grid grid-cols-2 gap-3"><Fld label="เลขผู้เสียภาษี" k="tax_id" form={form} set={set} ph="13 หลัก" /><Fld label="สาขา" k="tax_branch" form={form} set={set} ph="สำนักงานใหญ่" /></div>
      </section>
      <section><Lab>💰 การเงิน &amp; เครดิต</Lab>
        <div className="grid grid-cols-2 gap-3 items-start">
          {showLimit ? <Fld label="วงเงินเครดิต" k="credit_limit" form={form} set={set} prefix={cur === "CNY" ? "¥" : "฿"} /> : <div />}
          <div />
          {isSup && <div className="flex flex-col gap-1.5 col-span-2"><label className="text-[11.5px] font-semibold text-slate-600">เทอมการจ่าย (เราจ่ายร้านนี้)</label>
            <PurchaseCreditTermInput value={s(form, "purchase_credit_term") || null} onChange={(v) => set("purchase_credit_term", v)} /></div>}
          {b(form, "is_customer") && <div className="flex flex-col gap-1.5 col-span-2"><label className="text-[11.5px] font-semibold text-slate-600">เทอมชำระ (ลูกค้าจ่ายเรา)</label>
            <PurchaseCreditTermInput value={s(form, "sales_credit_term") || null} onChange={(v) => set("sales_credit_term", v)} /></div>}
          <div className="flex flex-col gap-1.5 col-span-2"><label className="text-[11.5px] font-semibold text-slate-600">ระยะเวลาส่งของ</label>
            <PurchaseLeadTimeInput value={s(form, "purchase_lead_time") || null} onChange={(v) => set("purchase_lead_time", v)} /></div>
        </div>
      </section>
      <section><Lab>🏦 ธนาคาร</Lab>
        <div className="grid grid-cols-2 gap-3">
          <Fld label="ธนาคาร" k="bank_name_brief" form={form} set={set} /><Fld label="เลขบัญชี" k="account_number" form={form} set={set} />
          <Fld label="ชื่อบัญชี" k="bank_account_name" form={form} set={set} span />
        </div>
      </section>
      {showChina && (
        <section><Lab>🇨🇳 ข้อมูลร้านจีน (เฉพาะผู้ขาย)</Lab>
          <div className="grid grid-cols-2 gap-3">
            <Fld label="ผู้ติดต่อขาย (Sale)" k="sale_name" form={form} set={set} /><Fld label="ประเทศร้าน" k="shop_country" form={form} set={set} ph="เช่น จีน" />
          </div>
          <div className="flex gap-2 flex-wrap mt-3"><Tog label="🛒 ร้าน Taobao" k="is_taobao" form={form} set={set} /><Tog label="🚚 ส่งก่อนจ่ายได้" k="ship_before_pay" form={form} set={set} /><Tog label="🧾 ออกบิลซื้อได้" k="buy_bill" form={form} set={set} /></div>
        </section>
      )}
      <section><Lab>🏷️ แท็ก &amp; โน้ต</Lab>
        <div className="flex flex-col gap-1.5"><label className="text-[11.5px] font-semibold text-slate-600">แท็ก (คั่นด้วย ,)</label>
          <input value={tagsStr} onChange={(e) => set("tags", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} className={IN} /></div>
        <div className="flex flex-col gap-1.5 mt-3"><label className="text-[11.5px] font-semibold text-slate-600">โน้ต</label>
          <textarea value={s(form, "notes")} onChange={(e) => set("notes", e.target.value)} className="w-full border border-slate-200 rounded-[9px] px-2.5 py-2 text-[13px] min-h-[62px] focus:outline-2 focus:outline-indigo-500" /></div>
      </section>
    </div>
  );
}
