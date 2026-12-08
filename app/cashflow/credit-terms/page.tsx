"use client";

/**
 * จัดการเครดิตเทอม ลูกค้า / ร้านค้า — หน้าเดียวจบ
 * URL: /cashflow/credit-terms (ลิงก์เดิมทุกที่ใช้ต่อได้) · /purchasing/shop-terms พามาที่นี่แท็บร้านค้า
 *
 * สเปกการเงิน ข้อ 4 (เจ้าของเลือกจาก widget 2026-12-08 · ข้อเสนอ 1-5):
 *   - ตารางกลาง (DataTable) เป็นพระเอก · ตัวกรองมีเลขนับ (ทั้งหมด/ยังไม่ตั้ง/ตั้งแล้ว/เกินวงเงิน/เลยกำหนด/มีเอกสาร)
 *   - กลุ่มแบรนด์ (ลูกค้า): แบรนด์เดียวหลายสาขา = แถวกลุ่ม พับ/กางได้ · ตั้งที่กลุ่มใช้ทุกสาขา · สาขาตั้งทับได้ + "กลับไปตามกลุ่ม"
 *     แถวกลุ่มโชว์ยอดรวม/ใบรวม/เลยกำหนดรวม · กลุ่มมาจาก "ลูกค้าประจำของแบรนด์" ที่มีอยู่แล้ว (lib/credit-groups-server)
 *   - ตั้งกติกาในป๊อปกลางจอ (CreditRuleEditor: 6 ชนิด + เลื่อนเดือน + ตัวอย่างวันได้เงิน 3 ตัวอย่าง) → ยืนยัน เดิม→ใหม่ → บันทึก → ย้อนกลับได้
 *   - เทมเพลตอยู่หลังปุ่ม ⚙ (ป๊อป) + "เติมให้ทุกกลุ่มที่ยังไม่ตั้ง"
 *   - ประวัติ = ไอคอนนาฬิกา → ลิ้นชักประวัติกลาง (RecordHistoryDrawer) + ตัวกรอง ทั้งหมด/เปลี่ยนเครดิต/แก้ข้อมูล/ระบบ
 *   - ติ๊กหลายราย → เทมเพลต/วงเงิน (แก้ค้าง แล้วกดบันทึกทั้งหมด มียืนยันก่อน) — เหมือนเดิม
 *   - วันครบกำหนดทุกหน้าคิดจากตัวกลาง lib/credit-term ตัวเดียว
 * API: /api/partners/credit-terms (สิทธิ์ดู/แก้ ดูหัวไฟล์ API)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import nextDynamic from "next/dynamic";
import type { ColumnDef } from "@tanstack/react-table";
import { PlaygroundShell } from "@/components/playground-shell";
import { DataTable, type BulkAction, type DataTableView } from "@/components/data-table";
import { InfoHint } from "@/components/info-hint";
import { LoadingState } from "@/components/state-views";
import { useAuth, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { AppLogo } from "@/components/logo-picker";
import { Icon } from "@/components/icon";
import { MoneyInput } from "@/components/money-input";
import { CreditRuleEditor } from "@/components/purchase-credit-term-input";
import { PurchaseLeadTimeInput } from "@/components/purchase-lead-time-input";
import type { ActivityEntry } from "@/components/activity-feed";
import type { RecordHistoryFilter } from "@/components/activity-feed/record-history-drawer";
import { apiFetch } from "@/lib/api";
import { computeDueDate, formatCreditTerm, formatLeadTime } from "@/lib/credit-term";
import { formatDate } from "@/lib/date";
import { todayTH, type CreditTermTemplate } from "@/lib/partner-insights";
import type { CreditManageResponse, CreditManageRow } from "@/app/api/partners/credit-terms/route";

const RecordHistoryDrawer = nextDynamic(() => import("@/components/activity-feed/record-history-drawer").then((m) => m.RecordHistoryDrawer), { ssr: false });
const GroupMembersModal = nextDynamic(() => import("./group-members-modal").then((m) => m.GroupMembersModal), { ssr: false });

type Side = "customer" | "supplier";
type Edit = { term?: string | null; limit?: number | null; lead?: string | null };
type Kind = "group" | "branch" | "single";
type Row = CreditManageRow & {
  kind: Kind;
  /** แถวกลุ่ม: จำนวนสาขา / สาขาที่ตั้งทับ / ชื่อสาขาไว้ค้นหา */
  members?: number; overridden?: number; searchText?: string;
  /** แถวสาขา: ชื่อกลุ่ม */
  gName?: string;
} & Record<string, unknown>;
type PatchItem = { id: string; term?: string | null; limit?: number | null; lead?: string | null };

const baht = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
const tplLabel = (t: CreditTermTemplate) => t.label || formatCreditTerm(t.term);
const GROUP_PREFIX = "grp:";

// ตัวกรองประวัติ (ข้อมูลจาก audit_logs กลาง)
const changeFields = (e: ActivityEntry): string[] => {
  const c = (e.metadata as { changes?: { field?: string }[] } | null)?.changes;
  return Array.isArray(c) ? c.map((x) => String(x?.field ?? "")) : [];
};
const isCreditChange = (e: ActivityEntry) => changeFields(e).some((f) => /credit_term/.test(f));
const isSystem = (e: ActivityEntry) => !e.actor_name || /^(ระบบ|system)$/i.test(e.actor_name.trim());
const HISTORY_FILTERS: RecordHistoryFilter[] = [
  { label: "เปลี่ยนเครดิต", match: isCreditChange },
  { label: "แก้ข้อมูล", match: (e) => !isCreditChange(e) && !isSystem(e) },
  { label: "ระบบ", match: isSystem },
];

type EditorState = { row: Row; value: string | null; incomplete: boolean };
type Confirm = { title: string; message: React.ReactNode; run: () => Promise<void>; danger?: boolean };

export default function CreditTermsPage() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const mayView = can("cashflow.view") || can("cashflow.manage") || can("products.edit") || can("so.edit");

  const [side, setSide] = useState<Side>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("side") === "supplier" ? "supplier" : "customer");
  const [data, setData] = useState<CreditManageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [saving, setSaving] = useState(false);
  const [resetSel, setResetSel] = useState(0);
  const [history, setHistory] = useState<{ type: string; id: string; name: string } | null>(null);
  const [limitFor, setLimitFor] = useState<Row[] | null>(null);       // ป๊อปตั้งวงเงินหลายราย
  const [limitVal, setLimitVal] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplPick, setTplPick] = useState<string | null>(null);
  const [tplAdd, setTplAdd] = useState<{ term: string | null; name: string } | null>(null);
  const [membersFor, setMembersFor] = useState<string | null>(null);   // จัดสาขาเข้ากลุ่ม (brands.id หรือ "" = เลือกกลุ่มก่อน)

  const load = useCallback((s: Side) => {
    setLoading(true); setErr(null);
    apiFetch(`/api/partners/credit-terms?side=${s}`)
      .then(async (r) => { const j = (await r.json()) as CreditManageResponse & { error?: string }; if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ"); setData(j); })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (permsReady && mayView) load(side); }, [permsReady, mayView, side, load]);
  const switchSide = (s: Side) => {
    if (Object.keys(edits).length && !window.confirm("มีที่แก้ยังไม่บันทึก — เปลี่ยนแท็บแล้วที่แก้จะหาย ต่อไหม?")) return;
    setEdits({}); setSide(s);
    const u = new URL(window.location.href); u.searchParams.set("side", s); window.history.replaceState(null, "", u.toString());
  };

  const canEdit = !!data?.canEdit;
  const today = todayTH();
  const apiRows = useMemo(() => data?.rows ?? [], [data]);
  const groups = useMemo(() => (side === "customer" ? data?.groups ?? [] : []), [data, side]);

  // ── จัดแถว: กลุ่ม (+สาขาเมื่อกาง) / รายเดี่ยว — ลำดับตาม API (ซื้อขายบ่อยสุดก่อน) กลุ่มอยู่ตำแหน่งสาขาแรก ──
  const { topRows, rows } = useMemo(() => {
    const byId = new Map(apiRows.map((r) => [r.id, r]));
    const gInfo = new Map(groups.map((g) => [g.id, g]));
    const groupRow = new Map<string, Row>();
    for (const g of groups) {
      const mem = g.memberIds.map((id) => byId.get(id)).filter((x): x is CreditManageRow => !!x);
      if (!mem.length) continue;
      const due = mem.map((m) => m.nextDue).filter((d): d is string => !!d).sort()[0] ?? null;
      const last = mem.map((m) => m.lastDate).filter((d): d is string => !!d).sort().pop() ?? null;
      groupRow.set(g.id, {
        id: GROUP_PREFIX + g.id, kind: "group", name: g.name, code: null, logo: null, isChina: false,
        term: g.term, legacy: false, ownTerm: g.term, termSource: g.term ? "group" : null, groupId: g.id,
        limit: null, lead: null,
        docCount: mem.reduce((a, m) => a + m.docCount, 0), lastDate: last,
        openDocs: mem.reduce((a, m) => a + m.openDocs, 0), openAmount: mem.reduce((a, m) => a + m.openAmount, 0),
        nextDue: due, overdueDocs: mem.reduce((a, m) => a + m.overdueDocs, 0), overLimit: mem.some((m) => m.overLimit),
        members: mem.length, overridden: mem.filter((m) => m.termSource === "branch").length,
        searchText: mem.map((m) => `${m.name} ${m.code ?? ""}`).join(" "),
      });
    }
    const top: Row[] = [], all: Row[] = [];
    const placed = new Set<string>();
    for (const r of apiRows) {
      const gid = r.groupId && groupRow.has(r.groupId) ? r.groupId : null;
      if (!gid) { const row: Row = { ...r, kind: "single" }; top.push(row); all.push(row); continue; }
      if (placed.has(gid)) continue;
      placed.add(gid);
      const gr = groupRow.get(gid)!;
      top.push(gr); all.push(gr);
      if (expanded.has(gid)) {
        for (const id of gInfo.get(gid)!.memberIds) {
          const m = byId.get(id);
          if (m) all.push({ ...m, kind: "branch", gName: gr.name });
        }
      }
    }
    return { topRows: top, rows: all };
  }, [apiRows, groups, expanded]);

  // ค่าที่จะโชว์ = ที่แก้ค้าง ทับค่าจริง (แถวกลุ่มไม่มีแก้ค้าง — ตั้งผ่านป๊อปแล้วบันทึกทันที)
  const pendingTerm = (r: Row) => (edits[r.id] && "term" in edits[r.id] ? { has: true, v: edits[r.id].term ?? null } : { has: false, v: null });
  const termOf = (r: Row) => { const p = pendingTerm(r); return p.has ? p.v : r.term; };
  const limitOf = (r: Row) => (edits[r.id] && "limit" in edits[r.id] ? edits[r.id].limit ?? null : r.limit);
  const leadOf = (r: Row) => (edits[r.id] && "lead" in edits[r.id] ? edits[r.id].lead ?? null : r.lead);
  const setField = (id: string, k: keyof Edit, v: string | number | null) => setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const dropEdit = (id: string, k: keyof Edit) => setEdits((e) => {
    const n = { ...e }; if (!n[id]) return e;
    const rest = { ...n[id] }; delete rest[k];
    if (Object.keys(rest).length) n[id] = rest; else delete n[id];
    return n;
  });

  const applyTermTo = (list: Row[], term: string | null) => {
    const ok = list.filter((r) => r.kind !== "group");
    if (ok.length < list.length) toast.info("แถวกลุ่มตั้งที่ชิปเครดิตของกลุ่ม หรือปุ่ม ⚙ เทมเพลต → เติมให้ทุกกลุ่ม");
    if (!ok.length) return;
    setEdits((e) => { const n = { ...e }; for (const r of ok) n[r.id] = { ...n[r.id], term }; return n; });
    toast.info(`ใส่ "${term ? formatCreditTerm(term) : "ไม่ตั้ง"}" ให้ ${ok.length} ราย — ยังไม่บันทึก กด "บันทึกทั้งหมด" ด้านล่าง`);
  };

  // รายการที่เปลี่ยนจริง (เทียบค่าเดิม) — ส่งเฉพาะช่องที่เปลี่ยน · เครดิตเทียบกับค่าที่ตั้งเอง (ownTerm)
  const changed = useMemo(() => {
    const out: PatchItem[] = [];
    const byId = new Map(apiRows.map((r) => [r.id, r]));
    for (const [id, e] of Object.entries(edits)) {
      const r = byId.get(id); if (!r) continue;
      const item: PatchItem = { id };
      if ("term" in e && (e.term ?? null) !== (r.ownTerm ?? null)) item.term = e.term ?? null;
      if ("limit" in e && (e.limit ?? null) !== (r.limit ?? null)) item.limit = e.limit ?? null;
      if ("lead" in e && (e.lead ?? null) !== (r.lead ?? null)) item.lead = e.lead ?? null;
      if (Object.keys(item).length > 1) out.push(item);
    }
    return out;
  }, [edits, apiRows]);

  const patch = useCallback(async (items: PatchItem[]) => {
    const res = await apiFetch("/api/partners/credit-terms", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ side, items }) });
    const j = await res.json();
    if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
    return j.data as { updated: number; failed: { id: string; reason: string }[]; before: PatchItem[] };
  }, [side]);
  type GroupBefore = { groupTerm: string | null; cleared: { id: string; term: string | null }[] };
  const setGroupTerm = useCallback(async (groupId: string, term: string | null, clearSame = true) => {
    const res = await apiFetch("/api/partners/credit-terms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "group_term", groupId, term, clearSame }) });
    const j = await res.json();
    if (!res.ok || j.error) throw new Error(j.error || "บันทึกเครดิตกลุ่มไม่สำเร็จ");
    return j.data.before as GroupBefore;
  }, []);
  const undoGroups = useCallback(async (list: { groupId: string; before: GroupBefore }[]) => {
    for (const g of list) {
      await setGroupTerm(g.groupId, g.before.groupTerm, false);
      if (g.before.cleared.length) await patch(g.before.cleared.map((c) => ({ id: c.id, term: c.term })));
    }
  }, [setGroupTerm, patch]);

  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try { await confirm.run(); setConfirm(null); }
    catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const saveAll = () => {
    if (!changed.length) return;
    setConfirm({
      title: `บันทึก ${changed.length} ราย`,
      message: "บันทึกเครดิต/วงเงิน/ระยะส่งของที่แก้ไว้ทั้งหมด · บันทึกแล้วกดย้อนกลับได้ที่แจ้งผลมุมจอ",
      run: async () => {
        setSaving(true);
        try {
          const r = await patch(changed);
          setEdits({}); setResetSel((k) => k + 1); load(side);
          const msg = `บันทึกแล้ว ${r.updated} ราย${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length} ราย (${r.failed[0].reason})` : ""}`;
          if (r.before.length) toast.action(msg, "ย้อนกลับ", async () => {
            try { await patch(r.before); toast.success("ย้อนกลับเป็นค่าเดิมแล้ว"); load(side); }
            catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
          });
          else toast.error(msg);
        } finally { setSaving(false); }
      },
    });
  };

  // ── ป๊อปตั้งกติกา ──
  const openEditor = (r: Row) => { if (canEdit) setEditor({ row: r, value: termOf(r), incomplete: false }); };
  const editorSave = () => {
    if (!editor) return;
    const { row, value, incomplete } = editor;
    if (incomplete || !value) { toast.error("ใส่ตัวเลขให้ครบก่อน"); return; }
    const oldLabel = row.kind === "branch" && row.termSource !== "branch"
      ? `${formatCreditTerm(row.term)} (ตามกลุ่ม)`
      : row.term ? formatCreditTerm(row.term) : "ยังไม่ตั้ง";
    const scope = row.kind === "group" ? `ทั้งกลุ่ม ${row.name} (${row.members} สาขา)` : row.kind === "branch" ? `สาขา ${row.name} (ตั้งทับกลุ่ม)` : row.name;
    setConfirm({
      title: "ยืนยันเปลี่ยนเครดิต",
      message: (
        <div className="space-y-1.5 text-sm">
          <div className="text-slate-600">{scope}</div>
          <div><span className="line-through text-slate-400">{oldLabel}</span> <span className="mx-1">→</span> <b>{formatCreditTerm(value)}</b></div>
          {row.kind === "group" && <div className="text-xs text-slate-500">สาขาที่ตั้งทับไว้ต่างจากนี้ยังใช้ค่าของตัวเอง · สาขาที่ตั้งไว้เท่ากับค่าใหม่จะกลับเป็น &quot;ตามกลุ่ม&quot;</div>}
        </div>
      ),
      run: async () => {
        if (row.kind === "group" && row.groupId) {
          const gid = row.groupId;
          const before = await setGroupTerm(gid, value);
          toast.action(`ตั้งเครดิตกลุ่ม ${row.name} แล้ว${before.cleared.length ? ` · ${before.cleared.length} สาขากลับเป็นตามกลุ่ม` : ""}`, "ย้อนกลับ", async () => {
            try { await undoGroups([{ groupId: gid, before }]); toast.success("ย้อนกลับแล้ว"); load(side); }
            catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
          });
        } else {
          const r = await patch([{ id: row.id, term: value }]);
          if (r.failed.length) throw new Error(r.failed[0].reason);
          dropEdit(row.id, "term");
          toast.action(`บันทึกเครดิต ${row.name} แล้ว`, "ย้อนกลับ", async () => {
            try { await patch(r.before); toast.success("ย้อนกลับแล้ว"); load(side); }
            catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
          });
        }
        setEditor(null); load(side);
      },
    });
  };
  const editorBackToGroup = () => {
    if (!editor) return;
    const { row } = editor;
    const g = groups.find((x) => x.id === row.groupId);
    setConfirm({
      title: "กลับไปตามกลุ่ม",
      message: <div className="text-sm">สาขา {row.name}: <span className="line-through text-slate-400">{formatCreditTerm(row.ownTerm)}</span> → <b>{g?.term ? `${formatCreditTerm(g.term)} (ตามกลุ่ม)` : "ตามกลุ่ม (กลุ่มยังไม่ตั้ง)"}</b></div>,
      run: async () => {
        const r = await patch([{ id: row.id, term: null }]);
        if (r.failed.length) throw new Error(r.failed[0].reason);
        dropEdit(row.id, "term");
        toast.action(`${row.name} กลับไปตามกลุ่มแล้ว`, "ย้อนกลับ", async () => {
          try { await patch(r.before); toast.success("ย้อนกลับแล้ว"); load(side); }
          catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
        });
        setEditor(null); load(side);
      },
    });
  };

  // ── เทมเพลต (ป๊อปหลังปุ่ม ⚙) ──
  const templates = useMemo(() => data?.templates ?? [], [data]);
  useEffect(() => { if (tplOpen && !tplPick && templates[0]) setTplPick(templates[0].term); }, [tplOpen, tplPick, templates]);
  const saveTemplates = async (next: CreditTermTemplate[], undoFrom?: CreditTermTemplate[]) => {
    try {
      const res = await apiFetch("/api/partners/credit-terms", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templates: next }) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      setData((d) => (d ? { ...d, templates: j.data as CreditTermTemplate[] } : d));
      if (undoFrom) toast.undo("ลบเทมเพลตแล้ว", () => void saveTemplates(undoFrom));
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกเทมเพลตไม่สำเร็จ"); }
  };
  const addTemplate = () => {
    if (!tplAdd?.term) return;
    if (templates.some((t) => t.term === tplAdd.term)) { toast.error("มีเทมเพลตนี้แล้ว"); return; }
    void saveTemplates([...templates, tplAdd.name.trim() ? { term: tplAdd.term, label: tplAdd.name.trim() } : { term: tplAdd.term }]);
    setTplAdd(null);
  };
  // "ยังไม่ตั้ง" นับที่ระดับบน: กลุ่มที่ยังไม่ตั้ง + รายเดี่ยวที่ยังไม่ตั้ง (สาขาตามกลุ่มอยู่แล้ว)
  const unsetTop = topRows.filter((r) => !r.term);
  const fillAll = () => {
    const term = tplPick;
    if (!term || !unsetTop.length) return;
    const gs = unsetTop.filter((r) => r.kind === "group");
    const singles = unsetTop.filter((r) => r.kind === "single");
    setConfirm({
      title: `เติม "${formatCreditTerm(term)}"`,
      message: <div className="text-sm space-y-1"><div>ให้ทุกรายที่ยังไม่ตั้ง: {gs.length > 0 && <b>{gs.length} กลุ่ม · </b>}<b>{singles.length} ราย</b></div><div className="text-xs text-slate-500">รายที่ตั้งแล้วไม่แตะ · บันทึกแล้วกดย้อนกลับได้</div></div>,
      run: async () => {
        const doneGroups: { groupId: string; before: GroupBefore }[] = [];
        for (const g of gs) if (g.groupId) doneGroups.push({ groupId: g.groupId, before: await setGroupTerm(g.groupId, term) });
        const r = singles.length ? await patch(singles.map((x) => ({ id: x.id, term }))) : { updated: 0, failed: [], before: [] as PatchItem[] };
        setTplOpen(false); load(side);
        toast.action(`เติมแล้ว ${doneGroups.length ? `${doneGroups.length} กลุ่ม · ` : ""}${r.updated} ราย`, "ย้อนกลับ", async () => {
          try { await undoGroups(doneGroups); if (r.before.length) await patch(r.before); toast.success("ย้อนกลับแล้ว"); load(side); }
          catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
        });
      },
    });
  };

  // ── ตาราง ──
  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const toggle = (gid: string) => setExpanded((s0) => { const n = new Set(s0); if (n.has(gid)) n.delete(gid); else n.add(gid); return n; });
    const cols: ColumnDef<Row>[] = [
      {
        id: "name", accessorKey: "name", header: side === "customer" ? "ลูกค้า (กลุ่มตามแบรนด์)" : "ร้านค้า", size: 260,
        cell: ({ row: { original: r } }) => {
          if (r.kind === "group") {
            const open = expanded.has(r.groupId ?? "");
            return (
              <div className="flex items-center gap-2 min-w-0">
                <button type="button" onClick={() => r.groupId && toggle(r.groupId)} aria-label={open ? "พับสาขา" : "กางสาขา"} aria-expanded={open}
                  className="w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50">
                  <Icon value={open ? "i:chevron-down" : "i:chevron-right"} size={14} />
                </button>
                <span className="w-7 h-7 shrink-0 rounded-md bg-indigo-50 text-indigo-600 inline-flex items-center justify-center"><Icon value="i:users" size={15} /></span>
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 truncate max-w-[200px]" title={r.name}>{r.name}</div>
                  <div className="text-[11px] text-violet-700">{r.members} สาขา · ตั้งที่กลุ่มใช้ทุกสาขา{r.overridden ? ` · ตั้งทับ ${r.overridden}` : ""}</div>
                </div>
              </div>
            );
          }
          return (
            <div className={`flex items-center gap-2.5 min-w-0 ${r.kind === "branch" ? "pl-9" : ""}`}>
              <AppLogo src={r.logo} name={r.name} size={r.kind === "branch" ? 24 : 30} />
              <div className="min-w-0">
                <div className={`text-slate-800 truncate max-w-[200px] ${r.kind === "branch" ? "text-[13px]" : "font-medium"}`} title={r.name}>{r.name}</div>
                <div className="text-[11px] text-slate-400 flex gap-1.5 items-center">
                  {r.kind === "branch" && <span className="text-slate-500">สาขาของ {r.gName}</span>}
                  {r.code && <span className="font-mono">{r.code}</span>}
                  {r.isChina && <span className="px-1.5 rounded bg-rose-50 text-rose-600">จีน</span>}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        id: "docCount", accessorKey: "docCount", header: side === "customer" ? "ใบขาย" : "ใบซื้อ", size: 110,
        meta: { filterType: "number" },
        cell: ({ row: { original: r } }) => r.docCount
          ? <div className="text-[12px]"><span className="tabular-nums font-medium">{r.docCount} ใบ</span>{r.lastDate && <div className="text-[11px] text-slate-400">ล่าสุด {formatDate(r.lastDate)}</div>}</div>
          : <span className="text-slate-300">—</span>,
      },
      {
        id: "term", accessorFn: (r) => formatCreditTerm(termOf(r)), header: "เครดิต", size: 250, enableSorting: false,
        cell: ({ row: { original: r } }) => {
          const p = pendingTerm(r);
          const v = termOf(r);
          const override = r.kind === "branch" && r.termSource === "branch";
          const follow = r.kind === "branch" && !override;
          const tone = p.has ? "border-amber-300 bg-amber-50 text-amber-800"
            : !v ? "border-dashed border-amber-400 bg-white text-amber-700"
            : override ? "border-violet-300 bg-violet-50 text-violet-700"
            : follow ? "border-slate-200 bg-white text-slate-600"
            : "border-emerald-300 bg-emerald-50 text-emerald-700";
          const hint = p.has ? "แก้ค้าง — ยังไม่บันทึก"
            : r.kind === "group" ? (v ? "ใช้กับทุกสาขา" : "ยังไม่ตั้ง — กดเพื่อตั้ง")
            : override ? "ตั้งทับ (ต่างจากกลุ่ม)" : follow ? "ตามกลุ่ม" : !v ? "ยังไม่ตั้ง" : "";
          return (
            <div className="flex flex-col items-start gap-0.5">
              <button type="button" onClick={() => openEditor(r)} disabled={!canEdit}
                className={`min-h-8 px-2.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1 disabled:cursor-default ${tone}`}>
                {v ? formatCreditTerm(v) : "ยังไม่ตั้ง"}{canEdit && <Icon value="i:chevron-down" size={12} />}
              </button>
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                {hint}
                {r.legacy && !p.has && <InfoHint>ค่าเก่า (จำนวนวัน) — กดแล้วบันทึกเพื่อย้ายมาช่องใหม่</InfoHint>}
                {p.has && <button type="button" className="underline" onClick={() => dropEdit(r.id, "term")}>ยกเลิก</button>}
              </span>
            </div>
          );
        },
      },
      {
        id: "dueToday", header: "ส่งวันนี้ ครบกำหนด", size: 120, enableSorting: false,
        accessorFn: (r) => computeDueDate(today, termOf(r)) ?? "",
        cell: ({ row: { original: r } }) => { const d = computeDueDate(today, termOf(r)); return d ? <span className="text-[12px] tabular-nums">{formatDate(d)}</span> : <span className="text-slate-300">—</span>; },
      },
      {
        id: "limit", accessorFn: (r) => limitOf(r) ?? 0, header: "วงเงิน (บาท)", size: 140,
        meta: { filterType: "number" },
        cell: ({ row: { original: r } }) => r.kind === "group" ? <span className="text-[11px] text-slate-400">ตั้งรายสาขา</span>
          : canEdit
            ? <MoneyInput value={limitOf(r)} placeholder="ไม่จำกัด" className="h-8 w-[120px] text-right text-[12.5px]"
                onChange={(raw) => setField(r.id, "limit", raw === "" ? null : Number(raw))} />
            : <span className="tabular-nums">{r.limit ? baht(r.limit) : "ไม่จำกัด"}</span>,
      },
    ];
    if (side === "supplier") cols.push({
      id: "lead", accessorFn: (r) => formatLeadTime(leadOf(r)), header: "ระยะส่งของ", size: 230, enableSorting: false,
      cell: ({ row: { original: r } }) => canEdit
        ? <PurchaseLeadTimeInput value={leadOf(r)} onChange={(v) => setField(r.id, "lead", v)} />
        : <span className="text-[12px]">{formatLeadTime(r.lead)}</span>,
    });
    cols.push(
      {
        id: "openAmount", accessorKey: "openAmount", header: side === "customer" ? "ยอดค้างรับ" : "ยอดค้างจ่าย", size: 150,
        meta: { filterType: "number" },
        cell: ({ row: { original: r } }) => {
          const lim = limitOf(r); const over = r.kind === "group" ? r.overLimit : !!lim && lim > 0 && r.openAmount > lim;
          return r.openAmount > 0 ? (
            <div className="text-[12px]">
              <span className={`tabular-nums ${r.kind === "group" ? "font-semibold" : "font-medium"}`}>{baht(r.openAmount)}</span>
              <span className="text-slate-400"> · {r.openDocs} ใบ{r.kind === "group" ? " (รวม)" : ""}</span>
              <div className="flex gap-1 flex-wrap mt-0.5">
                {over && <span className="text-[10.5px] px-1.5 rounded bg-amber-50 text-amber-700">เกินวงเงิน</span>}
                {r.overdueDocs > 0 && <span className="text-[10.5px] px-1.5 rounded bg-red-50 text-red-600">เลยกำหนด {r.overdueDocs} ใบ</span>}
              </div>
            </div>
          ) : <span className="text-slate-300">—</span>;
        },
      },
      {
        id: "nextDue", accessorKey: "nextDue", header: "ครบกำหนดถัดไป", size: 120,
        cell: ({ row: { original: r } }) => r.nextDue
          ? <span className={`text-[12px] tabular-nums ${r.nextDue < today ? "text-red-600 font-medium" : ""}`}>{formatDate(r.nextDue)}</span>
          : <span className="text-slate-300">—</span>,
      },
      {
        id: "history", header: "", size: 48, enableSorting: false,
        cell: ({ row: { original: r } }) => (
          <button type="button" title="ประวัติการแก้ไข" aria-label={`ประวัติ ${r.name}`}
            onClick={() => setHistory(r.kind === "group" && r.groupId ? { type: "brands", id: r.groupId, name: r.name } : { type: "partners_v2", id: r.id, name: r.name })}
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100">
            <Icon value="i:history" size={16} />
          </button>
        ),
      },
    );
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, edits, canEdit, today, expanded]);

  // ตัวกรอง + เลขนับ (นับที่ระดับบน: กลุ่ม + รายเดี่ยว)
  const views = useMemo<DataTableView[]>(() => {
    const top = (r: Record<string, unknown>) => (r as Row).kind !== "branch";
    const defs: { id: string; label: string; f?: (r: Row) => boolean }[] = [
      { id: "all", label: "ทั้งหมด" },
      { id: "missing", label: "ยังไม่ตั้ง", f: (r) => !r.term },
      { id: "set", label: "ตั้งแล้ว", f: (r) => !!r.term },
      { id: "over", label: "เกินวงเงิน", f: (r) => !!r.overLimit },
      { id: "overdue", label: "เลยกำหนด", f: (r) => r.overdueDocs > 0 },
      { id: "active", label: "มีเอกสาร", f: (r) => r.docCount > 0 },
      ...(side === "supplier" ? [{ id: "china", label: "ร้านจีน", f: (r: Row) => r.isChina }] : []),
    ];
    return defs.map((d) => ({
      id: d.id,
      label: `${d.label} ${(d.f ? topRows.filter(d.f) : topRows).length}`,
      // สาขาที่กางอยู่: โชว์ตามกลุ่มของตัวเอง (กลุ่มผ่านตัวกรอง = สาขาโชว์ด้วย)
      filter: d.f ? (r: Record<string, unknown>) => {
        const row = r as Row;
        if (top(r)) return d.f!(row);
        const g = topRows.find((x) => x.kind === "group" && x.groupId === row.groupId);
        return !!g && d.f!(g);
      } : undefined,
    }));
  }, [side, topRows]);

  const bulkActions = useMemo<BulkAction<Row>[]>(() => canEdit ? [
    ...templates.slice(0, 6).map((t) => ({ label: tplLabel(t), keepSelection: true, onClick: (sel: Row[]) => applyTermTo(sel, t.term) })),
    { label: "ตั้งวงเงิน…", onClick: (sel: Row[]) => { const ok = sel.filter((r) => r.kind !== "group"); if (ok.length) { setLimitFor(ok); setLimitVal(""); } } },
    { label: "ล้างเครดิต (กลับตามกลุ่ม)", variant: "danger" as const, onClick: (sel: Row[]) => applyTermTo(sel, null) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ] : [], [canEdit, templates]);

  if (permsReady && !mayView) {
    return <PlaygroundShell><AccessDenied message="หน้านี้เปิดให้คนที่ดูข้อมูลการเงิน หรือคนที่ตั้งเครดิตลูกค้า/ร้านค้าได้" /></PlaygroundShell>;
  }

  const setCount = topRows.length - unsetTop.length;
  const overdueCount = topRows.filter((r) => r.overdueDocs > 0).length;
  const edRow = editor?.row;
  const edGroup = edRow?.kind === "branch" ? groups.find((g) => g.id === edRow.groupId) : null;

  return (
    <PlaygroundShell>
      <div className="bg-white border-b border-slate-200 px-4 md:px-8 py-5">
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl bg-slate-800 text-white inline-flex items-center justify-center shrink-0"><Icon value="i:credit-card" size={22} /></span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">ตั้งเครดิตเทอม</h1>
              <p className="text-slate-500 mt-0.5 text-sm">ตั้งครั้งเดียว — ใบวางบิล ปฏิทินจัดซื้อ และ <Link href="/cashflow" className="text-blue-600 underline">กระแสเงินสด</Link> คิดวันครบกำหนดให้เองทุกใบ</p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Link href="/master/partners" className="h-9 px-3.5 inline-flex items-center gap-1.5 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:users" size={14} /> Partners</Link>
            <Link href="/purchasing/calendar" className="h-9 px-3.5 inline-flex items-center gap-1.5 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:calendar" size={14} /> ปฏิทินจัดซื้อ</Link>
          </div>
        </div>
        <div className="flex items-center gap-2 mt-4 flex-wrap">
          {([["customer", "ลูกค้า (เงินเข้า)"], ["supplier", "ร้านค้า (เงินออก)"]] as [Side, string][]).map(([s, label]) => (
            <button key={s} onClick={() => side !== s && switchSide(s)}
              className={`h-9 px-4 text-sm rounded-lg border transition-colors ${side === s ? "bg-slate-800 border-slate-800 text-white" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
          ))}
          {!loading && data && (
            <div className="flex gap-2 text-[12.5px] ml-1 flex-wrap">
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">ตั้งแล้ว <b>{setCount}</b> / {topRows.length}</span>
              {overdueCount > 0 && <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-600">มีใบเลยกำหนด <b>{overdueCount}</b></span>}
            </div>
          )}
          <span className="flex-1" />
          {data && (
            <>
              {side === "customer" && canEdit && (
                <button type="button" onClick={() => setMembersFor("")}
                  className="h-9 px-3 inline-flex items-center gap-1.5 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">
                  <Icon value="i:users" size={14} /> จัดสาขาเข้ากลุ่ม
                </button>
              )}
              <button type="button" onClick={() => setTplOpen(true)} aria-label="เทมเพลตเครดิต"
                className="h-9 px-3 inline-flex items-center gap-1.5 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">
                <Icon value="i:settings" size={15} /> เทมเพลต
              </button>
            </>
          )}
        </div>
      </div>

      <div className="px-3 md:px-8 py-5 space-y-4 pb-28">
        {err && <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-600">{err} <button className="underline ml-2" onClick={() => load(side)}>ลองใหม่</button></div>}

        {loading && !data ? <LoadingState /> : (
          <DataTable<Row>
            tableId={`credit-terms-${side}`}
            data={rows}
            columns={columns}
            loading={loading}
            error={err ?? undefined}
            onRetry={() => load(side)}
            views={views}
            searchPlaceholder={side === "customer" ? "ค้นหาชื่อลูกค้า / สาขา / รหัส" : "ค้นหาชื่อ / รหัส"}
            searchableKeys={["name", "code", "searchText", "gName"]}
            selectable={canEdit}
            bulkActions={bulkActions}
            bulkUnit="ราย"
            selectionResetKey={resetSel}
            pageSize={50}
            exportFilename={`credit-terms-${side}`}
            exportEntityType="partners_v2"
            emptyMessage="ไม่มีรายการในมุมมองนี้"
          />
        )}
        {side === "customer" && groups.length > 0 && (
          <p className="text-xs text-slate-400">กลุ่มมาจาก &quot;ลูกค้าประจำของแบรนด์&quot; · ตั้งเครดิตที่กลุ่มครั้งเดียวใช้ทุกสาขา สาขาไหนต่างให้กางกลุ่มแล้วตั้งทับ</p>
        )}

        {canEdit && changed.length > 0 && (
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(680px,calc(100vw-24px))] bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap shadow-lg">
            <span className="text-sm text-slate-600">แก้ไว้ {changed.length} ราย ยังไม่บันทึก</span>
            <div className="flex gap-2">
              <button onClick={() => setEdits({})} className="h-9 px-4 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">ล้างที่แก้</button>
              <button onClick={saveAll} disabled={saving}
                className="h-9 px-5 text-sm font-medium text-white bg-slate-800 rounded-lg hover:bg-slate-900 disabled:opacity-50">
                {saving ? "กำลังบันทึก…" : `บันทึกทั้งหมด ${changed.length} ราย`}
              </button>
            </div>
          </div>
        )}
        {side === "supplier" && rows.some((r) => r.isChina && r.openAmount > 0) && (
          <p className="text-xs text-slate-400">ยอดค้างจ่ายร้านจีนเป็นตัวเลขตามสกุลในใบซื้อ (ใช้จัดอันดับ/เตือน) — ยอดบาทจริงดูที่หน้ากระแสเงินสด</p>
        )}
      </div>

      {/* ── ป๊อปตั้งกติกาเครดิต (กลางจอ) ── */}
      <ERPModal open={!!editor} onClose={() => setEditor(null)} size="md"
        title={edRow ? `ตั้งกติกาเครดิต · ${edRow.kind === "group" ? "ทั้งกลุ่ม" : edRow.kind === "branch" ? "สาขา" : side === "customer" ? "ลูกค้า" : "ร้าน"}` : "ตั้งกติกาเครดิต"}
        description={edRow ? (edRow.kind === "group" ? `${edRow.name} · ใช้กับ ${edRow.members} สาขา` : edRow.name) : undefined}
        footer={<div className="flex justify-between gap-2 flex-wrap">
          <div>{edRow?.kind === "branch" && edRow.termSource === "branch" && (
            <button onClick={editorBackToGroup} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">กลับไปตามกลุ่ม</button>
          )}</div>
          <div className="flex gap-2">
            <button onClick={() => setEditor(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ยกเลิก</button>
            <button onClick={editorSave} disabled={!editor || editor.incomplete || editor.value === null}
              className="h-9 px-5 text-sm font-medium text-white bg-slate-800 rounded-lg disabled:opacity-50">บันทึกกติกา</button>
          </div>
        </div>}>
        {editor && (
          <div className="space-y-3">
            {edRow?.kind === "branch" && (
              <div className="text-xs rounded-lg bg-violet-50 text-violet-800 px-3 py-2">
                กลุ่ม {edRow.gName}: {edGroup?.term ? formatCreditTerm(edGroup.term) : "ยังไม่ตั้ง"} · บันทึกที่นี่ = สาขานี้ตั้งทับ (ต่างจากกลุ่ม)
              </div>
            )}
            <CreditRuleEditor key={edRow?.id} value={editor.value}
              onChange={(v, info) => setEditor((e) => (e ? { ...e, value: v, incomplete: info.incomplete } : e))} />
          </div>
        )}
      </ERPModal>

      {/* ── เทมเพลต (หลังปุ่ม ⚙) ── */}
      <ERPModal open={tplOpen} onClose={() => { setTplOpen(false); setTplAdd(null); }} size="md" title="เทมเพลตเครดิต"
        description="เลือกเทมเพลต แล้วเติมให้ทุกรายที่ยังไม่ตั้งได้ในครั้งเดียว · ติ๊กหลายรายในตารางแล้วกดชื่อเทมเพลตที่แถบล่างก็ได้">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {templates.map((t) => (
              <span key={t.term} className={`inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border text-[13px] ${tplPick === t.term ? "bg-slate-800 border-slate-800 text-white" : "bg-white border-slate-200 text-slate-700"}`}>
                <button type="button" onClick={() => setTplPick(t.term)}>{tplLabel(t)}</button>
                {canEdit && <button type="button" title="ลบเทมเพลต" aria-label={`ลบเทมเพลต ${tplLabel(t)}`} className="w-6 h-6 rounded-full opacity-70 hover:opacity-100"
                  onClick={() => void saveTemplates(templates.filter((x) => x.term !== t.term), templates)}>×</button>}
              </span>
            ))}
            {canEdit && !tplAdd && <button type="button" onClick={() => setTplAdd({ term: "days:30", name: "" })} className="h-9 px-3 rounded-full border border-dashed border-slate-300 text-[13px] text-slate-500 hover:bg-slate-50">+ เพิ่ม</button>}
            {canEdit && (data?.suggested ?? []).filter((s) => !templates.some((t) => t.term === s)).map((s) => (
              <button key={s} type="button" onClick={() => void saveTemplates([...templates, { term: s }])} title="เครดิตนี้ใช้บ่อยในข้อมูลจริง — กดเพื่อเพิ่มเป็นเทมเพลต"
                className="h-9 px-3 rounded-full border border-dashed border-indigo-200 text-[13px] text-indigo-600 hover:bg-indigo-50">+ {formatCreditTerm(s)} (ใช้บ่อย)</button>
            ))}
          </div>
          {tplAdd && (
            <div className="rounded-lg border border-slate-200 p-3 space-y-3">
              <CreditRuleEditor value={tplAdd.term} onChange={(v) => setTplAdd((a) => (a ? { ...a, term: v } : a))} />
              <div className="flex gap-2 flex-wrap">
                <input value={tplAdd.name} onChange={(e) => setTplAdd((a) => (a ? { ...a, name: e.target.value } : a))} placeholder="ชื่อเรียก (ไม่ใส่ก็ได้)" className="h-9 px-3 text-sm border border-slate-200 rounded-lg flex-1 min-w-[160px]" />
                <button type="button" onClick={addTemplate} disabled={!tplAdd.term} className="h-9 px-4 text-sm font-medium text-white bg-slate-800 rounded-lg disabled:opacity-40">เพิ่มเทมเพลต</button>
                <button type="button" onClick={() => setTplAdd(null)} className="h-9 px-3 text-sm text-slate-600">ยกเลิก</button>
              </div>
            </div>
          )}
          {canEdit && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-3 space-y-2">
              <div className="text-sm text-amber-900">
                เติมให้ทุก{side === "customer" ? "กลุ่ม/ราย" : "ราย"}ที่ยังไม่ตั้ง (<b>{unsetTop.length}</b>
                {side === "customer" && unsetTop.some((r) => r.kind === "group") ? ` · กลุ่ม ${unsetTop.filter((r) => r.kind === "group").length}` : ""}) เป็น <b>{tplPick ? formatCreditTerm(tplPick) : "—"}</b>
              </div>
              <button type="button" onClick={fillAll} disabled={!tplPick || !unsetTop.length}
                className="h-9 px-4 text-sm font-medium text-white bg-slate-800 rounded-lg disabled:opacity-40">เติมให้ทั้งหมด</button>
            </div>
          )}
        </div>
      </ERPModal>

      <ERPModal open={!!limitFor} onClose={() => setLimitFor(null)} title={`ตั้งวงเงิน ${limitFor?.length ?? 0} ราย`} size="sm"
        footer={<div className="flex justify-end gap-2">
          <button onClick={() => setLimitFor(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ยกเลิก</button>
          <button onClick={() => { const v = limitVal === "" ? null : Number(limitVal); setEdits((e) => { const n = { ...e }; for (const r of limitFor ?? []) n[r.id] = { ...n[r.id], limit: v }; return n; }); setLimitFor(null); toast.info("ใส่วงเงินแล้ว — กด บันทึกทั้งหมด เพื่อบันทึก"); }}
            className="h-9 px-4 text-sm font-medium text-white bg-slate-800 rounded-lg">ใส่ให้ทุกรายที่เลือก</button>
        </div>}>
        <div className="space-y-2">
          <label className="text-[13px] text-slate-600">วงเงิน (บาท) — เว้นว่าง = ไม่จำกัด</label>
          <MoneyInput value={limitVal} onChange={setLimitVal} placeholder="ไม่จำกัด" className="h-10 w-full text-right" />
        </div>
      </ERPModal>

      <ConfirmDialog open={!!confirm} onClose={() => !busy && setConfirm(null)} onConfirm={() => void runConfirm()}
        title={confirm?.title ?? ""} message={confirm?.message ?? ""} confirmText="ยืนยันบันทึก" loading={busy} />

      {membersFor !== null && data && (
        <GroupMembersModal groups={groups} rows={apiRows} initialGroupId={membersFor || null}
          onClose={() => setMembersFor(null)} onSaved={() => load(side)} />
      )}

      {history && <RecordHistoryDrawer filters={HISTORY_FILTERS}
        target={{ entityType: history.type, entityId: history.id, title: history.name, subtitle: history.type === "brands" ? "ประวัติการแก้ไข · ทั้งกลุ่ม" : "ประวัติการแก้ไข" }}
        onClose={() => setHistory(null)} />}
    </PlaygroundShell>
  );
}
