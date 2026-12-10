"use client";

/**
 * แดชบอร์ดผลิต (ตัวใหม่ · หน้าแรกแอปผลิต) — เจ้าของเลือกจาก widget 2026-12-10
 *   ส่วนแรก: เทียบใบสั่งผลิต ↔ ใบสั่งขาย เฉพาะงานแบรนด์ลูกค้า (ต้องตรงกันเป๊ะ) + จัดการได้ในหน้านี้
 *   ส่วนต่อไป (งานเลยกำหนด / กำลังผลิต / รอส่ง) = การ์ดว่างไว้ทำรอบหน้า
 *
 * ข้อมูล: GET/POST /api/mo/so-match (กติกา lib/mo-so-match.ts)
 * ของกลาง: StatFilterCards (การ์ดกดกรอง) · DataTable (ตาราง↔การ์ด · ติ๊กหลายแถว · แถบทำหลายรายการ) · ERPModal · ConfirmDialog
 *          · MoSoLinkSection (เลือกใบสั่งขายเดิม/สร้างใหม่ — ตัวเดียวกับป๊อปสร้างใบสั่งผลิต) · MoStatusModal · MissingBrandModal
 *          · toast.undo (ย้อนกลับ) · useT (2 ภาษา) · useViewportLayout (มือถือ = การ์ด)
 *          · SoOrderDrawer (กดเลขใบสั่งขาย = ลิ้นชักดูสถานะใบ · มือถือเต็มจอ) · การ์ด "ใบสั่งขายค้าง" (GET /api/so-orders?status=confirmed · เรียงวันส่ง)
 * แดชบอร์ดเก่า /master/production-dashboard ยังอยู่ (ซ่อนจากเมนู — กู้คืนได้)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { StatFilterCards, type StatFilterCard } from "@/components/stat-filter-cards";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { MoSoLinkSection, emptySoLink, soLinkInputOf, persistSoLinkExtras, type MoSoLinkValue, type SoLinkState } from "@/components/mo-so-link";
import { MoStatusModal } from "@/components/mo-status-modal";
import { MissingBrandModal } from "@/components/missing-brand-modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useViewportLayout } from "@/components/device-view";
import { ShortcutBar } from "@/components/shortcut-bar";
import { SoOrderDrawer } from "@/components/so-order-drawer";
import { IssuesButton, IssuesPanel, useMoIssues } from "./issues-panel";
import type { ShortcutItem } from "@/lib/shortcut-bar";
import { apiFetch } from "@/lib/api";
import { soLinkError } from "@/lib/mo-so-rule";
import { pileLabel, type MatchPile, type MatchRow } from "@/lib/mo-so-match";

type Resp = { rows: MatchRow[]; counts: Record<MatchPile, number> | null; can_act: boolean; error: string | null };
type Undo = { links: unknown[]; created_so_id: string | null };
/** แถวที่แต่งข้อความไว้โชว์ (การ์ดมือถือใช้ฟิลด์เหล่านี้) */
type ViewRow = MatchRow & { id: string; doc: string; product: string; who: string; qty_text: string; status_text: string };

const TODO: MatchPile[] = ["noso", "nomo", "qty", "nobrand", "broken"];
const TONE: Record<MatchPile, StatFilterCard["tone"]> = {
  noso: "danger", nomo: "danger", qty: "warning", nobrand: "neutral", broken: "danger", shipped: "info", ok: "success", ignored: "neutral",
};
const PILL: Record<string, string> = {
  danger: "bg-rose-50 text-rose-700 border-rose-200", warning: "bg-amber-50 text-amber-700 border-amber-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200", info: "bg-sky-50 text-sky-700 border-sky-200", neutral: "bg-slate-50 text-slate-600 border-slate-200",
};
/** แถบเมนูลัด ค่าเริ่มต้น (ลำดับตามที่เจ้าของลากไว้ 2026-12-10) — แอดมินตั้งชุดกลางทับได้ในหน้า · ชื่อ/ไอคอนสำรองใช้เมื่อหน้าไม่อยู่ในเมนู */
const SHORTCUT_DEFAULTS: ShortcutItem[] = [
  { href: "/master/work-board", label: "บอร์ดจ่ายงาน", label_en: "Work board", icon: "i:layout-kanban#2563eb" },
  { href: "/master/manufacturing-orders", label: "ใบสั่งผลิต", label_en: "Production orders", icon: "i:building-factory-2#7c3aed" },
  { href: "/master/bom-headers", label: "สูตรผลิต BOM", label_en: "BOM", icon: "i:hierarchy-2#0d9488" },
  { href: "/master/material-readiness", label: "เบิกวัตถุดิบ", label_en: "Materials", icon: "i:package#d97706" },
  { href: "/master/design-sheets", label: "ใบงานออกแบบ", label_en: "Design sheets", icon: "i:palette#db2777" },
  { href: "/master/piecework-dispatch", label: "เหมารายชิ้น", label_en: "Piecework", icon: "i:needle-thread#65a30d" },
  { href: "/master/work-submissions", label: "ส่งงานคืน", label_en: "Returned work", icon: "i:package-import#0284c7" },
  { href: "/master/fabric-plan", label: "ตัดผ้า", label_en: "Fabric cutting", icon: "i:scissors#dc2626" },
  { href: "/sales/orders", label: "ใบสั่งขาย", label_en: "Sales orders", icon: "i:receipt#0891b2" },
];
/** ใบสั่งขายค้าง (ยืนยันแล้ว ยังไม่ส่งครบ) — จาก GET /api/so-orders?status=confirmed */
type PendingSo = {
  id: string; order_no: string | null; customer_name: string | null; due_date: string | null; order_date: string;
  line_count: number; merged_into_id: string | null; ship: { done: number; ordered: number; shipped: number } | null;
  due_text: string; ship_text: string;
};
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const isLate = (due: string | null) => !!due && due.slice(0, 10) < todayStr();
const fmt = (v: number | null | undefined) => v == null ? "—" : (Math.round(v * 100) / 100).toLocaleString("th-TH");
const IGNORE_REASONS = (t: (a: string, b: string) => string) => [
  t("ส่งครบแล้ว ไม่สร้างย้อนหลัง", "Already delivered, no backfill"),
  t("ผลิตเผื่อ / เข้าสต๊อก", "Extra stock production"),
  t("ใบซ้ำ รอยกเลิก", "Duplicate, to be cancelled"),
  t("ลูกค้าตกลงแล้ว", "Agreed with customer"),
];

export default function ProductionHomePage() {
  const t = useT();
  const toast = useToast();
  const layout = useViewportLayout();
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [pile, setPile] = useState<string>("todo");
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  // ป๊อป
  const [linkRows, setLinkRows] = useState<ViewRow[] | null>(null);
  const [linkVal, setLinkVal] = useState<MoSoLinkValue>(emptySoLink());
  const [linkSt, setLinkSt] = useState<SoLinkState | null>(null);
  const [suggestRow, setSuggestRow] = useState<ViewRow | null>(null);
  const [openMoRows, setOpenMoRows] = useState<ViewRow[] | null>(null);
  const [ignoreRows, setIgnoreRows] = useState<ViewRow[] | null>(null);
  const [reason, setReason] = useState("");
  const [reasonErr, setReasonErr] = useState(false);
  const [statusMoId, setStatusMoId] = useState<string | null>(null);
  const [brandOpen, setBrandOpen] = useState(false);
  const [badges, setBadges] = useState<Record<string, number>>({});
  // ลิ้นชักใบสั่งขาย + การ์ดใบสั่งขายค้าง
  const [soId, setSoId] = useState<string | null>(null);
  const [pendingRaw, setPendingRaw] = useState<PendingSo[] | null>(null);
  const [pendingErr, setPendingErr] = useState<string | null>(null);
  const [showPending, setShowPending] = useState(false);
  const loadPending = useCallback(async () => {
    setPendingErr(null);
    try {
      const r = await apiFetch("/api/so-orders?status=confirmed&limit=500");
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "load");
      // ยังไม่ส่งครบ = ยืนยันแล้ว · ไม่ถูกรวมเข้าใบอื่น · รายการยังส่งไม่ครบทุกบรรทัด
      setPendingRaw(((j.data ?? []) as PendingSo[]).filter((o) => !o.merged_into_id && !(o.line_count > 0 && o.ship && o.ship.done >= o.line_count)));
    } catch { setPendingErr(t("โหลดใบสั่งขายค้างไม่สำเร็จ", "Couldn't load pending sales orders")); }
  }, [t]);
  useEffect(() => { const id = setTimeout(() => void loadPending(), 500); return () => clearTimeout(id); }, [loadPending]);
  const pending = useMemo(() => (pendingRaw ?? []).map((o) => ({
    ...o,
    due_text: o.due_date ? `${o.due_date.slice(0, 10)}${isLate(o.due_date) ? ` · ${t("เลยกำหนด", "overdue")}` : ""}` : t("ยังไม่ระบุ", "Not set"),
    ship_text: o.ship ? t(`ส่งแล้ว ${o.ship.done}/${o.line_count} รายการ`, `Shipped ${o.ship.done}/${o.line_count} lines`) : t(`${o.line_count} รายการ`, `${o.line_count} lines`),
  })).sort((a, b) => (a.due_date ? 0 : 1) - (b.due_date ? 0 : 1) || String(a.due_date ?? "").localeCompare(String(b.due_date ?? "")) || a.order_date.localeCompare(b.order_date)), [pendingRaw, t]);
  const lateCount = pending.filter((o) => isLate(o.due_date)).length;
  // ตัวเลขบนเมนูลัด — โหลดหลังข้อมูลหลัก ไม่ถ่วงหน้า
  useEffect(() => {
    const id = setTimeout(() => { apiFetch("/api/mo/shortcut-counts").then((r) => r.json()).then((j) => setBadges(j?.counts ?? {})).catch(() => undefined); }, 800);
    return () => clearTimeout(id);
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setErr(null);
    try {
      const r = await apiFetch("/api/mo/so-match");
      const j = (await r.json()) as Resp;
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load data"));
      setData(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load data"));
    } finally { setLoading(false); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);
  const issues = useMoIssues();
  const [issuesOpen, setIssuesOpen] = useState(false);
  const reload = useCallback(() => { setResetKey((k) => k + 1); void load(true); void issues.reload(); void loadPending(); }, [load, issues.reload, loadPending]);

  const rows: ViewRow[] = useMemo(() => (data?.rows ?? []).map((r) => {
    const so = r.so_order_no ? `${r.so_order_no}` : "";
    const mo = r.mo_nos.length ? r.mo_nos.join(", ") : "";
    const doc = r.kind === "mo" ? [r.mo_no, so].filter(Boolean).join(" → ") : [so, mo].filter(Boolean).join(" → ");
    const qty = r.kind === "so_line"
      ? `${t("สั่ง", "Ordered")} ${fmt(r.ordered)} · ${t("ผลิต", "Made")} ${fmt(r.opened)}${r.shipped ? ` · ${t("ส่ง", "Shipped")} ${fmt(r.shipped)}` : ""}`
      : `${t("ผลิต", "Made")} ${fmt(r.opened)}${r.shipped ? ` · ${t("ส่ง", "Shipped")} ${fmt(r.shipped)}` : ""}`;
    return {
      ...r, id: `${r.key}|${r.so_line_id ?? r.mo_id ?? ""}`, doc: doc || "—",
      product: [r.sku, r.product_name].filter(Boolean).join(" · "),
      who: [r.customer_name, r.brand_name].filter(Boolean).join(" · ") || "—",
      qty_text: qty, status_text: `${pileLabel(r.pile, t)} · ${t(r.note_th, r.note_en)}`,
    };
  }), [data, t]);

  const shown = useMemo(() => pile === "todo" ? rows.filter((r) => TODO.includes(r.pile)) : rows.filter((r) => r.pile === pile), [rows, pile]);
  const counts = data?.counts;
  const cards: StatFilterCard[] = useMemo(() => [
    { key: "todo", label: t("ต้องแก้ทั้งหมด", "Needs action"), value: counts ? TODO.reduce((s, p) => s + counts[p], 0) : null, tone: "danger", keep: true, icon: <Icon name="warning" /> },
    ...(["noso", "nomo", "qty", "nobrand", "broken", "shipped", "ok", "ignored"] as MatchPile[]).map((p) => ({
      key: p, label: pileLabel(p, t), value: counts?.[p] ?? null, tone: TONE[p], keep: p === "ok" || p === "broken",
    })),
  ], [counts, t]);

  const canAct = !!data?.can_act;

  // ── การกระทำ ───────────────────────────────────────────
  const post = useCallback(async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/mo/so-match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || t("ทำไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong. Try again."));
    return j as { so_order_no?: string; done?: string[]; undo?: Undo; count?: number };
  }, [t]);

  const undoLink = useCallback(async (undo: Undo) => {
    try { await post({ action: "unlink", undo }); toast.success(t("ย้อนกลับแล้ว", "Undone")); reload(); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  }, [post, toast, t, reload]);

  const doLink = useCallback(async (mos: ViewRow[], soLink: Record<string, unknown>) => {
    setBusy(true);
    try {
      const j = await post({ action: "link", mo_ids: mos.map((m) => m.mo_id), so_link: soLink });
      const undo = j.undo;
      const msg = t(`ผูก ${j.done?.length ?? 0} ใบเข้า ${j.so_order_no ?? "ใบสั่งขาย"} แล้ว`, `Linked ${j.done?.length ?? 0} to ${j.so_order_no ?? "sales order"}`);
      if (undo) toast.undo(msg, () => undoLink(undo), { ms: 10000 }); else toast.success(msg);
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); return false; }
    finally { setBusy(false); }
  }, [post, toast, t, undoLink]);

  const submitLinkModal = useCallback(async () => {
    if (!linkRows?.length) return;
    const input = soLinkInputOf(linkVal);
    const e = soLinkError("required", input, linkSt?.brandName);
    if (e) { toast.warning(e); return; }
    const ok = await doLink(linkRows, input as Record<string, unknown>);
    if (ok) {
      if (linkSt) await persistSoLinkExtras(linkVal, linkSt).catch(() => undefined);
      setLinkRows(null); reload();
    }
  }, [linkRows, linkVal, linkSt, doLink, toast, reload]);

  const confirmSuggest = useCallback(async () => {
    const r = suggestRow; if (!r?.suggest) return;
    const ok = await doLink([r], { so_order_id: r.suggest.so_order_id, so_line_id: r.suggest.so_line_id });
    if (ok) { setSuggestRow(null); reload(); }
  }, [suggestRow, doLink, reload]);

  const confirmOpenMo = useCallback(async () => {
    const list = openMoRows ?? []; if (!list.length) return;
    setBusy(true);
    let okN = 0; const fails: string[] = [];
    for (const r of list) {
      try {
        const res = await apiFetch(`/api/so-orders/${r.so_order_id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open_mo", line_id: r.so_line_id }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) fails.push(`${r.sku ?? ""}: ${j.error ?? res.status}`); else okN++;
      } catch (e) { fails.push(`${r.sku ?? ""}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    setBusy(false); setOpenMoRows(null);
    if (okN) toast.success(t(`เปิดใบสั่งผลิตแล้ว ${okN} รายการ`, `Opened ${okN} production order(s)`));
    if (fails.length) toast.error(t(`ไม่สำเร็จ ${fails.length} รายการ`, `${fails.length} failed`), { details: fails.join("\n") });
    reload();
  }, [openMoRows, toast, t, reload]);

  const submitIgnore = useCallback(async () => {
    const list = ignoreRows ?? []; if (!list.length) return;
    if (!reason.trim()) { setReasonErr(true); return; }
    setBusy(true);
    try {
      const keys = [...new Set(list.map((r) => r.key))];
      await post({ action: "ignore", keys, reason: reason.trim() });
      setIgnoreRows(null); setReason("");
      toast.undo(t(`ย้ายไป "ไม่ต้องตรวจ" ${keys.length} รายการ`, `Moved ${keys.length} to Ignored`), async () => {
        try { await post({ action: "unignore", keys }); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
      }, { ms: 10000 });
      reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }, [ignoreRows, reason, post, toast, t, reload]);

  const unignore = useCallback(async (list: ViewRow[]) => {
    const keys = [...new Set(list.map((r) => r.key))];
    try {
      await post({ action: "unignore", keys });
      toast.success(t(`กลับมาตรวจ ${keys.length} รายการ`, `Restored ${keys.length}`));
      reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  }, [post, toast, t, reload]);

  const openSo = (r: ViewRow) => { if (r.so_order_id) setSoId(r.so_order_id); };

  // ── ตาราง ─────────────────────────────────────────────
  const columns: ColumnDef<ViewRow>[] = useMemo(() => [
    { accessorKey: "doc", header: t("เลขใบ", "Document"), size: 190,
      cell: ({ row }) => {
        const r = row.original;
        // เลขใบสั่งขาย = ปุ่มเปิดลิ้นชักดูสถานะใบ
        if (!r.so_order_no || !r.so_order_id) return <span className="font-mono text-xs">{r.doc}</span>;
        const so = <button type="button" onClick={(e) => { e.stopPropagation(); setSoId(r.so_order_id); }} title={t("ดูใบสั่งขาย", "View sales order")}
          className="font-mono text-xs text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900">{r.so_order_no}</button>;
        const mo = r.kind === "mo" ? r.mo_no : r.mo_nos.join(", ");
        return <span className="font-mono text-xs">{r.kind === "mo" ? <>{mo} → {so}</> : <>{so}{mo ? <> → {mo}</> : null}</>}</span>;
      } },
    { accessorKey: "product", header: t("สินค้า", "Product"), size: 280,
      cell: ({ row }) => <div className="min-w-0"><div className="font-mono text-xs text-slate-500">{row.original.sku ?? "—"}</div><div className="truncate">{row.original.product_name ?? ""}</div></div> },
    { accessorKey: "who", header: t("ลูกค้า · แบรนด์", "Customer · Brand"), size: 180 },
    { accessorKey: "qty_text", header: t("จำนวน", "Quantity"), size: 190 },
    { accessorKey: "status_text", header: t("สถานะ", "Status"), size: 300,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex flex-col gap-1 items-start">
            <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] border ${PILL[TONE[r.pile] ?? "neutral"]}`}>{pileLabel(r.pile, t)}</span>
            <span className="text-xs text-slate-600">{t(r.note_th, r.note_en)}</span>
            {r.suggest && r.pile === "noso" && (
              <span className="text-[11px] text-emerald-700 inline-flex items-center gap-1"><Icon name="ai" />{t("น่าจะเป็น", "Likely")}: {r.suggest.so_order_no} · {r.suggest.customer_name ?? ""}</span>
            )}
            {r.near && <span className="text-[11px] text-amber-700">{t("รหัสใกล้เคียง (ตรวจเอง)", "Similar code (check)")}: {r.near}</span>}
            {r.ignored && <span className="text-[11px] text-slate-500">{t("เหตุผล", "Reason")}: {r.ignored.reason}{r.ignored.by ? ` · ${r.ignored.by}` : ""}</span>}
          </div>
        );
      } },
    { accessorKey: "due_date", header: t("กำหนดส่ง", "Due"), size: 110, cell: ({ row }) => row.original.due_date ?? "—" },
  ], [t]);

  const rowActions: RowAction<ViewRow>[] = useMemo(() => [
    { id: "suggest", label: t("ยืนยันคู่ที่แนะนำ", "Confirm suggestion"), variant: "success", iconKey: undefined, show: (r) => canAct && r.pile === "noso" && !!r.suggest, onClick: (r) => setSuggestRow(r), defaultPlacement: "inline", showLabel: true },
    { id: "link", label: t("ผูกใบสั่งขาย", "Link sales order"), show: (r) => canAct && r.pile === "noso", onClick: (r) => { setLinkVal(emptySoLink()); setLinkRows([r]); }, defaultPlacement: "inline", showLabel: true },
    { id: "open_mo", label: t("เปิดใบสั่งผลิต", "Open production order"), show: (r) => canAct && r.pile === "nomo", onClick: (r) => setOpenMoRows([r]), defaultPlacement: "inline", showLabel: true },
    { id: "brand", label: t("ใส่แบรนด์", "Set brand"), show: (r) => r.pile === "nobrand", onClick: () => setBrandOpen(true), defaultPlacement: "inline", showLabel: true },
    { id: "so", label: t("ดูใบสั่งขาย", "View sales order"), show: (r) => !!r.so_order_id, onClick: openSo, defaultPlacement: "menu" },
    { id: "mo", label: t("ดูใบสั่งผลิต", "View production order"), show: (r) => !!r.mo_id, onClick: (r) => setStatusMoId(r.mo_id), defaultPlacement: "menu" },
    { id: "ignore", label: t("ไม่ต้องตรวจ", "Ignore"), show: (r) => canAct && r.pile !== "ok" && r.pile !== "ignored", onClick: (r) => { setReason(""); setReasonErr(false); setIgnoreRows([r]); }, defaultPlacement: "menu" },
    { id: "unignore", label: t("กลับมาตรวจ", "Restore"), show: (r) => canAct && r.pile === "ignored", onClick: (r) => void unignore([r]), defaultPlacement: "inline", showLabel: true },
  ], [t, canAct, unignore]);

  const bulkActions: BulkAction<ViewRow>[] = useMemo(() => {
    if (!canAct) return [];
    const out: BulkAction<ViewRow>[] = [];
    if (pile === "noso" || pile === "todo") out.push({ label: t("ผูกใบสั่งขาย (ใบเดียวกัน)", "Link to one sales order"), onClick: (rs) => {
      const mos = rs.filter((r) => r.pile === "noso");
      if (!mos.length) { toast.warning(t("เลือกเฉพาะแถว \"ไม่มีใบสั่งขาย\"", "Pick 'No sales order' rows only")); return; }
      setLinkVal(emptySoLink()); setLinkRows(mos);
    } });
    if (pile === "nomo" || pile === "todo") out.push({ label: t("เปิดใบสั่งผลิต", "Open production orders"), onClick: (rs) => {
      const ls = rs.filter((r) => r.pile === "nomo");
      if (!ls.length) { toast.warning(t("เลือกเฉพาะแถว \"ยังไม่เปิดผลิต\"", "Pick 'not in production' rows only")); return; }
      setOpenMoRows(ls);
    } });
    if (pile === "ignored") out.push({ label: t("กลับมาตรวจ", "Restore"), onClick: (rs) => void unignore(rs) });
    else if (pile !== "ok") out.push({ label: t("ไม่ต้องตรวจ", "Ignore"), onClick: (rs) => { setReason(""); setReasonErr(false); setIgnoreRows(rs.filter((r) => r.pile !== "ok")); } });
    return out;
  }, [canAct, pile, t, toast, unignore]);

  const isPhone = layout === "phone";
  const pendingColumns: ColumnDef<PendingSo>[] = [
    { accessorKey: "order_no", header: t("เลขใบสั่งขาย", "Sales order"), size: 130,
      cell: ({ row }) => <button type="button" onClick={(e) => { e.stopPropagation(); setSoId(row.original.id); }} className="font-mono text-xs text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900">{row.original.order_no ?? "—"}</button> },
    { accessorKey: "customer_name", header: t("ลูกค้า", "Customer"), size: 220 },
    { accessorKey: "due_text", header: t("วันส่งลูกค้า", "Customer due date"), size: 170,
      cell: ({ row }) => { const o = row.original;
        return <span className={`text-xs ${isLate(o.due_date) ? "font-medium text-rose-600" : o.due_date ? "text-slate-700" : "text-amber-600"}`}>{o.due_text}</span>; } },
    { accessorKey: "ship_text", header: t("ส่งของ", "Shipping"), size: 160 },
  ];
  const firstLink = linkRows?.[0];
  const linkSkus = new Set((linkRows ?? []).map((r) => r.sku));

  return (
    <div className="p-3 sm:p-4 space-y-3">
      <div className="flex items-start gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{t("แดชบอร์ดผลิต", "Production dashboard")}</h1>
          <p className="text-sm text-slate-500">{t("ใบสั่งผลิต ↔ ใบสั่งขาย (งานแบรนด์ลูกค้า) — ต้องตรงกันเป๊ะ", "Production orders ↔ sales orders (customer brands) — must match exactly")}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
        <IssuesButton count={issues.total == null ? null : issues.total + TODO.reduce((s, p) => s + (data?.counts?.[p] ?? 0), 0)} onClick={() => setIssuesOpen(true)} />
        <button type="button" onClick={() => { void load(); void issues.reload(); }} className="inline-flex items-center gap-1 px-3 py-1.5 text-sm border rounded-md hover:bg-slate-50">
          <Icon name="refresh" />{t("โหลดใหม่", "Refresh")}
        </button>
        </div>
      </div>

      <ShortcutBar scope="production" appKey="production" defaults={SHORTCUT_DEFAULTS} badges={badges} />

      {/* ใบสั่งขายค้าง — กดแล้วโชว์รายการ เรียงวันส่งลูกค้า ใกล้กำหนดก่อน ไม่มีกำหนดไว้ท้าย · กดเลข = ลิ้นชักใบสั่งขาย */}
      <button type="button" onClick={() => setShowPending((v) => !v)} aria-expanded={showPending}
        className={`w-full sm:w-auto flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition ${showPending ? "border-cyan-400 ring-1 ring-cyan-400 bg-cyan-50/50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700"><Icon name="receipt" /></span>
        <span className="min-w-0">
          <span className="block text-xs text-slate-500">{t("ใบสั่งขายค้าง (ยังไม่ส่งครบ)", "Pending sales orders (not fully shipped)")}</span>
          <span className="block text-lg font-semibold tabular-nums text-slate-900">{pendingRaw ? pending.length : pendingErr ? "!" : "…"}
            {lateCount > 0 && <span className="ml-2 text-xs font-medium text-rose-600">{t(`เลยกำหนด ${lateCount}`, `${lateCount} overdue`)}</span>}
          </span>
        </span>
        <span className="ml-auto pl-2 text-xs text-slate-400">{showPending ? t("ซ่อน", "Hide") : t("ดูรายการ", "Show")}</span>
      </button>
      {showPending && (
        <DataTable<PendingSo>
          tableId="production-home-pending-so"
          data={pending}
          columns={pendingColumns}
          loading={!pendingRaw && !pendingErr}
          error={pendingErr ?? undefined}
          onRetry={() => void loadPending()}
          emptyMessage={t("ไม่มีใบสั่งขายค้าง", "No pending sales orders")}
          searchPlaceholder={t("ค้นเลขใบ / ลูกค้า", "Search order / customer")}
          searchableKeys={["order_no", "customer_name"]}
          onRowClick={(o) => setSoId(o.id)}
          enableCards
          defaultViewMode={isPhone ? "cards" : "table"}
          cardConfig={{ primary: "order_no", subtitle: "customer_name", lines: ["due_text", "ship_text"], layout: "compact", columns: isPhone ? "1" : "auto" }}
          exportFilename="pending-sales-orders"
          pageSize={20}
        />
      )}

      <StatFilterCards cards={cards} value={pile} onChange={(k) => { setPile(k); setResetKey((x) => x + 1); }} compact={isPhone} />

      <DataTable<ViewRow>
        tableId="production-home-mo-so"
        data={shown}
        columns={columns}
        loading={loading}
        error={err ?? undefined}
        onRetry={() => void load()}
        emptyMessage={pile === "todo" ? t("เยี่ยม — ไม่มีอะไรต้องแก้", "All good — nothing needs action") : t("ไม่มีรายการในกองนี้", "Nothing in this pile")}
        searchPlaceholder={t("ค้นเลขใบ / รหัส / ลูกค้า", "Search document / code / customer")}
        searchableKeys={["doc", "product", "who", "mo_no", "so_order_no", "sku"]}
        selectable={canAct}
        selectionResetKey={resetKey}
        bulkActions={bulkActions}
        bulkUnit={t("รายการ", "items")}
        rowActions={rowActions}
        rowMenuLabel={t("เพิ่มเติม", "More")}
        enableCards
        defaultViewMode={isPhone ? "cards" : "table"}
        cardConfig={{ primary: "doc", subtitle: "product", lines: ["who", "qty_text", "status_text"], layout: "compact", columns: isPhone ? "1" : "auto" }}
        exportFilename="mo-so-match"
        pageSize={50}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[t("งานเลยกำหนด", "Overdue jobs"), t("กำลังผลิต", "In production"), t("รอส่ง", "Waiting to ship")].map((x) => (
          <div key={x} className="border border-dashed border-slate-300 rounded-lg p-3 text-xs text-slate-400">{x} · {t("ทำรอบหน้า", "Coming next")}</div>
        ))}
      </div>

      {/* ผูกใบสั่งขาย (1 ใบ หรือหลายใบเข้าใบเดียวกัน) */}
      <ERPModal open={!!linkRows} onClose={() => setLinkRows(null)} title={t("ผูกใบสั่งขาย", "Link sales order")} size="lg" loading={busy}
        description={linkRows && linkRows.length > 1 ? t(`${linkRows.length} ใบสั่งผลิต จะเข้าใบสั่งขายใบเดียวกัน (รายการแยกตามรหัส)`, `${linkRows.length} production orders go into one sales order (lines by code)`) : undefined}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={() => setLinkRows(null)}>{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={busy} className="px-3 py-1.5 rounded-md text-sm bg-slate-900 text-white disabled:opacity-50" onClick={() => void submitLinkModal()}>{t("ผูก", "Link")}</button>
        </div>}>
        {linkRows && (
          <div className="space-y-3">
            <div className="text-xs text-slate-600 max-h-28 overflow-auto border rounded p-2 bg-slate-50">
              {linkRows.map((r) => <div key={r.id} className="font-mono">{r.mo_no} · {r.sku} · {fmt(r.opened)}</div>)}
            </div>
            {linkSkus.size > 1 && <div className="text-xs text-amber-700">{t("หลายรหัส — เลือกใบสั่งขายได้ แต่ไม่เลือกรายการเจาะจง ระบบจะหารายการรหัสเดียวกันให้ ไม่มีก็เพิ่มรายการใหม่", "Several codes — pick a sales order; lines are matched by code or added")}</div>}
            {firstLink?.sku && (
              <MoSoLinkSection sku={firstLink.sku} productName={firstLink.product_name} value={linkVal} onChange={setLinkVal} onState={setLinkSt}
                note={linkRows.length > 1 ? t("ใช้กับทุกใบที่เลือก", "Applies to all selected") : undefined} />
            )}
          </div>
        )}
      </ERPModal>

      {/* ยืนยันคู่ที่ระบบเดา */}
      <ConfirmDialog open={!!suggestRow} onClose={() => setSuggestRow(null)} onConfirm={() => void confirmSuggest()} loading={busy}
        title={t("ยืนยันคู่ที่แนะนำ", "Confirm suggested match")}
        confirmText={t("ผูกเลย", "Link")}
        message={suggestRow?.suggest ? t(
          `ผูก ${suggestRow.mo_no} (${suggestRow.sku} · ${fmt(suggestRow.opened)}) เข้า ${suggestRow.suggest.so_order_no} · ${suggestRow.suggest.customer_name ?? ""} (ยังขาด ${fmt(suggestRow.suggest.remaining)}) — กดย้อนกลับได้ในแจ้งผล`,
          `Link ${suggestRow.mo_no} (${suggestRow.sku} · ${fmt(suggestRow.opened)}) to ${suggestRow.suggest.so_order_no} · ${suggestRow.suggest.customer_name ?? ""} (short ${fmt(suggestRow.suggest.remaining)}) — you can undo from the notice`) : ""} />

      {/* เปิดใบสั่งผลิตจากรายการใบสั่งขาย */}
      <ConfirmDialog open={!!openMoRows} onClose={() => setOpenMoRows(null)} onConfirm={() => void confirmOpenMo()} loading={busy}
        title={t("เปิดใบสั่งผลิต", "Open production orders")}
        confirmText={t("เปิดใบ", "Open")}
        message={<div className="space-y-2 text-sm">
          <div>{t(`เปิดใบสั่งผลิตใหม่ ${openMoRows?.length ?? 0} รายการ (กางสูตรให้)`, `Open ${openMoRows?.length ?? 0} new production order(s) (BOM exploded)`)}</div>
          <div className="text-xs text-slate-600 max-h-28 overflow-auto">{(openMoRows ?? []).map((r) => <div key={r.id} className="font-mono">{r.so_order_no} · {r.sku} · {fmt(r.ordered)}</div>)}</div>
          <div className="text-xs text-amber-700">{t("ย้อนกลับในหน้านี้ไม่ได้ — ถ้าเปิดผิด ให้ยกเลิกใบที่หน้าใบสั่งผลิต", "Can't be undone here — cancel the order on the production order page if needed")}</div>
        </div>} />

      {/* ไม่ต้องตรวจ + เหตุผล */}
      <ERPModal open={!!ignoreRows} onClose={() => setIgnoreRows(null)} title={t("ไม่ต้องตรวจ", "Ignore")} size="md" loading={busy}
        hasUnsavedChanges={!!reason.trim()}
        description={t(`${ignoreRows?.length ?? 0} รายการ · ย้ายไปกอง "ไม่ต้องตรวจ" (กดกลับมาตรวจได้)`, `${ignoreRows?.length ?? 0} item(s) · moved to Ignored (can restore)`)}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={() => setIgnoreRows(null)}>{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={busy} className="px-3 py-1.5 rounded-md text-sm bg-slate-900 text-white disabled:opacity-50" onClick={() => void submitIgnore()}>{t("บันทึก", "Save")}</button>
        </div>}>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {IGNORE_REASONS(t).map((x) => (
              <button key={x} type="button" onClick={() => { setReason(x); setReasonErr(false); }}
                className={`px-2.5 py-1 rounded-full text-xs border ${reason === x ? "bg-sky-50 border-sky-300 text-sky-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{x}</button>
            ))}
          </div>
          <textarea value={reason} onChange={(e) => { setReason(e.target.value); setReasonErr(false); }} rows={3}
            className="w-full border rounded-md p-2 text-sm" placeholder={t("เหตุผลที่ไม่ต้องตรวจ", "Why this doesn't need checking")} />
          {reasonErr && <div className="text-xs text-rose-600">{t("ใส่เหตุผลก่อน", "Enter a reason first")}</div>}
        </div>
      </ERPModal>

      <SoOrderDrawer orderId={soId} onClose={() => setSoId(null)} onChanged={reload} />
      <IssuesPanel open={issuesOpen} onClose={() => setIssuesOpen(false)} data={issues.data} reload={issues.reload} soCounts={data?.counts ?? null}
        onPickSoPile={(p) => { setPile(p); setResetKey((x) => x + 1); }} onOpenMo={(id) => setStatusMoId(id)} onSetBrand={() => setBrandOpen(true)} />
      {statusMoId && <MoStatusModal moId={statusMoId} onClose={() => setStatusMoId(null)} onChanged={reload} />}
      <MissingBrandModal open={brandOpen} onClose={() => setBrandOpen(false)} onChanged={reload} scope="mo" />
    </div>
  );
}
