"use client";

/**
 * แดชบอร์ดผลิต (ตัวใหม่ · หน้าแรกแอปผลิต) — เจ้าของเลือกจาก widget 2026-12-10
 *   ส่วนแรก: เทียบใบสั่งผลิต ↔ ใบสั่งขาย เฉพาะงานแบรนด์ลูกค้า (ต้องตรงกันเป๊ะ) + จัดการได้ในหน้านี้
 *   รอบ 4 (2026-12-11): ลำดับ ชื่อหน้า → แถบวันนี้ → เมนูลัด → ปฏิทิน → การ์ด 2 หมวด (ต้องจัดการ / ไม่ต้องจัดการ · lib/prod-home-piles) → ตาราง
 *     การ์ดรวมกองจากตัวคิดเทียบใบ (so:*) + กองไม่เรียบร้อย (iss:*) · ลูกศรเทียบวันก่อน (/api/mo/pile-daily) · คนรับผิดชอบกอง (แอดมินตั้ง ui_config admin_prod_pile_owners)
 *
 * ข้อมูล: GET/POST /api/mo/so-match (กติกา lib/mo-so-match.ts)
 * ของกลาง: StatFilterCards (การ์ดกดกรอง) · DataTable (ตาราง↔การ์ด · ติ๊กหลายแถว · แถบทำหลายรายการ) · ERPModal · ConfirmDialog
 *          · MoSoLinkSection (เลือกใบสั่งขายเดิม/สร้างใหม่ — ตัวเดียวกับป๊อปสร้างใบสั่งผลิต) · MoStatusModal · MissingBrandModal
 *          · toast.undo (ย้อนกลับ) · useT (2 ภาษา) · useViewportLayout (มือถือ = การ์ด)
 *          · SoOrderDrawer (กดเลขใบสั่งขาย = ลิ้นชักดูสถานะใบ · มือถือเต็มจอ) · การ์ด "ใบสั่งขายค้าง" (GET /api/so-orders?status=confirmed · เรียงวันส่ง)
 * แดชบอร์ดเก่า /master/production-dashboard ยังอยู่ (ซ่อนจากเมนู — กู้คืนได้)
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { ProdCalendar, TodayBar, calSummary, useProdCal, type ProdCalendarHandle } from "./prod-calendar";
import { CollapsibleSections, useSectionLayout } from "@/components/collapsible-sections";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useUserPref } from "@/lib/use-user-pref";
import { PileOwnersModal } from "./pile-owners";
import { HoverImage } from "@/components/hover-image";
import { useAuth } from "@/components/auth";
import type { IssueItem, IssuePile } from "@/lib/mo-issues";
import { JobList, type JobInput } from "./job-list";
import { ACTION_PILES, CALM_PILES, buildPileCards, mergePileCounts, parsePileOwners, pileDelta, prodPileLabel, type PileCard, type PileCounts, type PileKey, type PileOwners } from "@/lib/prod-home-piles";
import type { ShortcutItem } from "@/lib/shortcut-bar";
import { PRODUCTION_SHORTCUTS } from "@/lib/shortcut-scopes";
import { apiFetch } from "@/lib/api";
import { soLinkError } from "@/lib/mo-so-rule";
import { pileLabel, type MatchPile, type MatchRow } from "@/lib/mo-so-match";
import { useFlowInboxCount } from "@/components/flow-map/steps/inbox-count";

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
/** แถบเมนูลัด ค่าเริ่มต้น — อยู่ที่ lib/shortcut-scopes (ปุ่มกลับแดชบอร์ดในแถบหัวกลางอ่านชุดเดียวกัน) */
const SHORTCUT_DEFAULTS: ShortcutItem[] = PRODUCTION_SHORTCUTS;
/** ใบสั่งขายค้าง (ยืนยันแล้ว ยังไม่ส่งครบ) — จาก GET /api/so-orders?status=confirmed */
type PendingSo = {
  id: string; order_no: string | null; customer_name: string | null; due_date: string | null; order_date: string;
  line_count: number; merged_into_id: string | null; ship: { done: number; ordered: number; shipped: number } | null;
  due_text: string; ship_text: string;
};
const FlowStepsPopup = dynamic(() => import("@/components/flow-map/steps").then((m) => m.FlowStepsPopup), { ssr: false });
const SECTION_IDS = ["shortcuts", "cal", "status", "table"];
const SECTION_DEFAULTS = { collapsed: [] as string[] };
type StatusTab = "action" | "calm";
const parseStatusTab = (v: unknown): StatusTab | null => (v === "action" || v === "calm" ? v : null);
const TONE_HEX: Record<string, string> = { danger: "#dc2626", warning: "#d97706", neutral: "#64748b", success: "#059669", info: "#0284c7" };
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
  /** การ์ดที่เลือก: "todo" = ทุกกองเทียบใบที่ต้องจัดการ · so:* = ตารางเทียบใบ · iss:* = ตารางกองไม่เรียบร้อย · ignored */
  const [pileKey, setPileKey] = useState<PileKey | "todo">("todo");
  const pile: string = pileKey === "todo" ? "todo" : pileKey === "ignored" ? "ignored" : pileKey.startsWith("so:") ? pileKey.slice(3) : "__iss";
  const issPile: IssuePile | null = pileKey.startsWith("iss:") ? (pileKey.slice(4) as IssuePile) : null;
  const setPile = (p: string) => setPileKey(p === "todo" ? "todo" : p === "ignored" ? "ignored" : (`so:${p}` as PileKey));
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
  // ป๊อป "เส้นทางงาน" (ปุ่มในเมนูลัด · components/flow-map/steps)
  const [flowOpen, setFlowOpen] = useState(false);
  const inboxLoaded = useFlowInboxCount();
  const [inboxCount, setInboxCount] = useState<number | null>(null);
  const flowBadge = inboxCount ?? inboxLoaded;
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
  const cal = useProdCal();
  const calRef = useRef<ProdCalendarHandle>(null);
  // หมวดพับได้ (ของกลาง) — ลำดับ + หมวดที่พับ จำรายคน · ไม่ต้องจัดการ พับไว้ตั้งต้น
  const secLayout = useSectionLayout("production_home", SECTION_IDS, SECTION_DEFAULTS);
  // สถานะงาน = 2 แท็บ (ต้องจัดการ / ไม่ต้องจัดการ) · จำแท็บล่าสุดรายคน
  const [statusTabPref, setStatusTabPref] = useUserPref<StatusTab>("production_home_status_tab", "action", parseStatusTab);
  const [autoCalm, setAutoCalm] = useState(false);
  const calSum = useMemo(() => calSummary(cal.data), [cal.data]);
  const badgeTotal = useMemo(() => Object.values(badges).reduce((a, n) => a + (n || 0), 0), [badges]);
  const reload = useCallback(() => { setResetKey((k) => k + 1); void load(true); void issues.reload(); void loadPending(); void cal.load(); }, [load, issues.reload, loadPending, cal.load]); // eslint-disable-line react-hooks/exhaustive-deps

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
  // ── การ์ด 2 หมวด (รอบ 4) ─────────────────────────────
  const { user, can: canPerm, permsReady } = useAuth();
  const isAdmin = permsReady && canPerm("admin.users" as Parameters<typeof canPerm>[0]);
  const pileCounts: PileCounts | null = useMemo(() => mergePileCounts(data?.counts, issues.data?.counts, issues.data?.ignored_counts), [data, issues.data]);
  const [daily, setDaily] = useState<{ prev: { day: string; counts: PileCounts } | null; owners: PileOwners } | null>(null);
  const loadDaily = useCallback(async () => {
    try { const r = await apiFetch("/api/mo/pile-daily"); const j = await r.json(); setDaily({ prev: j.prev ?? null, owners: parsePileOwners(j.owners) }); } catch { /* ลูกศร/ชื่อคนไม่ขึ้น ไม่เป็นไร */ }
  }, []);
  useEffect(() => { const id = setTimeout(() => void loadDaily(), 900); return () => clearTimeout(id); }, [loadDaily]);
  // จดยอดของวันนี้ (ค่าล่าสุด) — ครั้งเดียวต่อการเปิดหน้า หลังตัวเลขครบ
  const recorded = useRef(false);
  useEffect(() => {
    if (!pileCounts || recorded.current) return;
    recorded.current = true;
    void apiFetch("/api/mo/pile-daily", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ counts: pileCounts }) }).catch(() => undefined);
  }, [pileCounts]);
  const [mineOnly, setMineOnly] = useState(false);
  const [ownersOpen, setOwnersOpen] = useState(false);
  const owners = daily?.owners ?? {};
  const hasMine = !!user && Object.values(owners).some((o) => o?.id === user.id);
  const groups = useMemo(() => buildPileCards(pileCounts, { owners, mineId: mineOnly && user ? user.id : null }), [pileCounts, owners, mineOnly, user]);
  const months = issues.data?.settings?.months ?? 4;
  const toCard = useCallback((c: PileCard, calm: boolean): StatFilterCard => {
    const d = pileDelta(c.count, daily?.prev?.counts?.[c.key]);
    const owner = owners[c.key]?.name;
    const arrow = d == null || d === 0 ? null : <span className={(calm ? d < 0 : d > 0) ? "text-rose-600" : "text-emerald-600"}>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</span>;
    const label = c.key === "iss:stale_none" ? t(`ค้างเกิน ${months} เดือน ยังไม่ส่ง`, `Over ${months} months, nothing delivered`) : prodPileLabel(c.key, t);
    return {
      key: c.key, label, value: pileCounts ? c.count : null, tone: c.tone, keep: true,
      hint: (arrow || owner) ? <span className="inline-flex flex-wrap items-center gap-x-1.5">{arrow}{arrow && daily?.prev ? <span className="text-slate-400">{t("จากเมื่อวาน", "vs yesterday")}</span> : null}{owner ? <span className="text-slate-500 inline-flex items-center gap-0.5"><Icon value="i:user" />{owner}</span> : null}</span> : undefined,
    };
  }, [daily, owners, pileCounts, months, t]);
  const actionCards = useMemo(() => groups.action.map((c) => toCard(c, false)), [groups, toCard]);
  const calmCards = useMemo(() => groups.calm.map((c) => toCard(c, true)), [groups, toCard]);
  // ตัวเลขสรุปตอนพับหมวด (จากข้อมูลที่หน้ามีอยู่แล้ว ไม่โหลดเพิ่ม)
  const actionTotal = groups.action.reduce((a, c) => a + c.count, 0);
  const calmTotal = groups.calm.reduce((a, c) => a + c.count, 0);
  // แท็บต้องจัดการว่าง (โหลดครั้งแรก) → เปิดแท็บไม่ต้องจัดการให้เอง (ไม่จำ · กดแท็บเอง = จำ)
  const pileLoaded = !!pileCounts;
  useEffect(() => { if (pileLoaded && actionCards.length === 0) setAutoCalm(true); }, [pileLoaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const statusTab: StatusTab = autoCalm ? "calm" : statusTabPref;
  const pickCard = (k: string) => { setPileKey((cur) => (cur === k ? "todo" : (k as PileKey))); setResetKey((x) => x + 1); };
  // ตารางกองไม่เรียบร้อย (กดการ์ด iss:*)
  type IssRow = IssueItem & { id: string; product: string; qty_text: string; age_text: string };
  const issRows: IssRow[] = useMemo(() => (issPile ? (issues.data?.items ?? []).filter((i) => i.pile === issPile && !i.ignored) : []).map((i) => ({
    ...i, id: i.key, product: [i.sku, i.name].filter(Boolean).join(" · "),
    qty_text: `${t("ผลิต", "Made")} ${fmt(i.qty)} · ${t("ขาย/ส่ง", "Sold")} ${fmt(i.sold)}`,
    age_text: t(`${i.age_days} วัน`, `${i.age_days} days`),
  })), [issPile, issues.data, t]);
  const [issFocus, setIssFocus] = useState<IssuePile | null>(null);
  // แถวแบบบอร์ดจ่ายงาน (รอบ 5) — กดแถว = ป๊อปสถานะ/เช็กลิสต์ตัวเดียวกับบอร์ด · ติ๊กหลายใบเลื่อนกำหนดส่งพร้อมกัน
  const issTone = issPile ? (ACTION_PILES.find((x) => x.key === `iss:${issPile}`) ?? CALM_PILES.find((x) => x.key === `iss:${issPile}`))?.tone : undefined;
  const issJobs: JobInput[] = useMemo(() => issRows.map((i) => ({
    row: { key: i.key, kind: "mo" as const, tag: { label: prodPileLabel(`iss:${i.pile}` as PileKey, t), color: TONE_HEX[issTone ?? "neutral"] }, sku: i.sku, name: i.name, no: i.mo_no, mo_no: i.mo_no,
      image_url: i.image_url ?? null, qty: i.qty, date: i.due_date, overdue: !!i.due_date && i.due_date < todayStr() },
    moId: i.mo_id, canSet: !!issues.data?.can?.due, onOpen: () => setStatusMoId(i.mo_id),
  })), [issRows, issues.data, issTone, t]);
  const moveIssueDates = useCallback(async (keys: string[], date: string | null) => {
    const list = issRows.filter((i) => keys.includes(i.key));
    const send = async (ids: string[], d: string | null) => {
      const r = await apiFetch("/api/mo/bulk-due-date", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, due_date: d }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.error) throw new Error(j?.error || t("เลื่อนกำหนดไม่สำเร็จ", "Couldn't move due dates"));
    };
    try {
      await send([...new Set(list.map((i) => i.mo_id))], date);
      const groups = new Map<string, string[]>();
      for (const i of list) groups.set(i.due_date ?? "", [...(groups.get(i.due_date ?? "") ?? []), i.mo_id]);
      toast.undo(date ? t(`เลื่อนกำหนด ${list.length} ใบเป็น ${date}`, `Moved ${list.length} to ${date}`) : t(`ล้างกำหนด ${list.length} ใบ`, `Cleared ${list.length}`), async () => {
        try { for (const [d, ids] of groups) await send([...new Set(ids)], d || null); } catch (e) { toast.error((e as Error).message); }
        await issues.reload(); void cal.load();
      }, { ms: 10000 });
      await issues.reload(); void cal.load();
    } catch (e) { toast.error((e as Error).message); }
  }, [issRows, t, toast, issues, cal]);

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

      {/* แถบวันนี้ 1 บรรทัด → กดแล้วไปปฏิทินวันนั้น */}
      <TodayBar data={cal.data} onGo={(target) => calRef.current?.focus(target)} />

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


      {/* หมวดพับได้ + ลากสลับลำดับ (ของกลาง components/collapsible-sections · จำรายคน) */}
      <CollapsibleSections layout={secLayout} sections={[
        { id: "shortcuts", title: t("เมนูลัด", "Shortcuts"), icon: "i:layout-grid", bare: false,
          summary: badgeTotal > 0 ? t(`งานรอ ${badgeTotal.toLocaleString("th-TH")}`, `${badgeTotal.toLocaleString()} waiting`) : null,
          children: <ShortcutBar scope="production" appKey="production" defaults={SHORTCUT_DEFAULTS} badges={badges}
            extras={[{ key: "flow", label: "เส้นทางงาน", label_en: "Work flow", icon: "i:route", onClick: () => setFlowOpen(true), ...(flowBadge ? { badge: flowBadge } : {}) }]} /> },
        // ปฏิทินงานผลิต — พับ = แถบสัปดาห์นี้ (เดิมพับในตัวเอง รวมเข้าระบบเดียวแล้ว)
        { id: "cal", title: t("ปฏิทินงานผลิต", "Production calendar"), icon: "i:calendar", keepWhenCollapsed: true,
          summary: calSum ? t(`สัปดาห์นี้ ${calSum.week.toLocaleString("th-TH")} งาน · ยังไม่มีวัน ${calSum.undated.toLocaleString("th-TH")}`, `This week ${calSum.week} · no date ${calSum.undated}`) : null,
          children: (c: boolean) => <ProdCalendar ref={calRef} data={cal.data} load={cal.load} onOpenMo={(id) => setStatusMoId(id)} onOpenSo={(id) => setSoId(id)} collapsed={c} setCollapsed={(v) => secLayout.setCollapsed("cal", v)} /> },
        { id: "status", title: t("สถานะงาน", "Job status"), icon: "i:list-check",
          summary: pileCounts ? t(`ต้องจัดการ ${actionTotal.toLocaleString("th-TH")} · เลยกำหนด ${(pileCounts["iss:overdue"] ?? 0).toLocaleString("th-TH")} · ไม่ต้องจัดการ ${calmTotal.toLocaleString("th-TH")}`, `Needs action ${actionTotal} · overdue ${pileCounts["iss:overdue"] ?? 0} · no action ${calmTotal}`) : null,
          children: <div className="space-y-2">
            <ScrollTabs activeKey={statusTab} onChange={(k) => { setAutoCalm(false); setStatusTabPref(k as StatusTab); }} ariaLabel={t("สถานะงาน", "Job status")}
              items={[
                { key: "action", label: t("ต้องจัดการ", "Needs action"), icon: "i:alert-triangle", count: pileCounts ? actionTotal.toLocaleString("th-TH") : null },
                { key: "calm", label: t("ไม่ต้องจัดการ", "No action needed"), icon: "i:circle-check", count: pileCounts ? calmTotal.toLocaleString("th-TH") : null },
              ]} />
            {statusTab === "action"
              ? <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {pileKey !== "todo" && <button type="button" onClick={() => pickCard(pileKey)} className="text-xs text-blue-700 underline">{t("ดูทั้งหมด", "Show all")}</button>}
              <div className="ml-auto flex items-center gap-2">
                {hasMine && (
                  <label className="inline-flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />{t("กองของฉัน", "My piles")}</label>
                )}
                {isAdmin && (
                  <button type="button" onClick={() => setOwnersOpen(true)} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:bg-slate-50"><Icon value="i:user" />{t("ตั้งคนรับผิดชอบ", "Set owners")}</button>
                )}
              </div>
            </div>
            {pileCounts && !actionCards.length
              ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{mineOnly ? t("กองของคุณเรียบร้อยหมดแล้ว", "Your piles are all clear") : t("เยี่ยม — ไม่มีอะไรต้องจัดการ", "All clear — nothing needs action")}</div>
              : <StatFilterCards cards={actionCards} value={pileKey} onChange={pickCard} compact={isPhone} showZero />}
          </div>
              : <StatFilterCards cards={calmCards} value={pileKey} onChange={pickCard} compact={isPhone} showZero />}
          </div> },
        { id: "table", title: issPile ? prodPileLabel(`iss:${issPile}` as PileKey, t) : t("ตารางรายการ MO↔SO", "MO↔SO list"), icon: "i:list-details", bare: false,
          summary: issPile ? t(`${issRows.length.toLocaleString("th-TH")} รายการ`, `${issRows.length} items`) : t(`${shown.length.toLocaleString("th-TH")} รายการ`, `${shown.length} items`),
          children: <>
          {issPile ? (
            <div className="space-y-2">
            <div className="flex justify-end"><button type="button" onClick={() => { setIssFocus(issPile); setIssuesOpen(true); }} className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs text-white hover:bg-slate-700">{t("จัดการกองนี้ (ปิด/ยกเลิก/เลื่อนวัน/ปิดเตือน)", "Manage this pile (close / cancel / move date / mute)")}</button></div>
            <div className="rounded-xl border bg-white">
              {!issues.data ? <div className="m-3 h-24 rounded-lg bg-slate-50 animate-pulse" />
                : issues.data.error ? <div className="px-3 py-3 text-sm text-rose-600">{issues.data.error} <button type="button" className="underline" onClick={() => void issues.reload()}>{t("ลองใหม่", "Retry")}</button></div>
                : <JobList phone={isPhone} items={issJobs} onMoveDates={moveIssueDates} emptyText={t("ไม่มีรายการในกองนี้", "Nothing in this pile")} />}
            </div>
            </div>
          ) : (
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
          )}
          </> },
      ]} />
      {flowOpen && <FlowStepsPopup inboxCount={flowBadge} onInboxCount={setInboxCount} onClose={() => setFlowOpen(false)} />}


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
      <IssuesPanel open={issuesOpen} onClose={() => { setIssuesOpen(false); setIssFocus(null); }} data={issues.data} reload={issues.reload} soCounts={data?.counts ?? null}
        onPickSoPile={(p) => { setPile(p); setResetKey((x) => x + 1); }} onOpenMo={(id) => setStatusMoId(id)} onSetBrand={() => setBrandOpen(true)} focusPile={issFocus} />
      <PileOwnersModal open={ownersOpen} onClose={() => setOwnersOpen(false)} owners={owners} onSaved={() => void loadDaily()} />
      {statusMoId && <MoStatusModal moId={statusMoId} onClose={() => setStatusMoId(null)} onChanged={reload} />}
      <MissingBrandModal open={brandOpen} onClose={() => setBrandOpen(false)} onChanged={reload} scope="mo" />
    </div>
  );
}
