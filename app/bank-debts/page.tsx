"use client";

/**
 * หนี้ — ทะเบียนหนี้ทุกก้อนในหน้าเดียว (ธนาคาร + คนรู้จัก · OD · บัตร) · ดีไซน์ภาพ 1 (สเปกการเงิน 7)
 * URL: /bank-debts (หน้าแรกของแอปการเงิน)
 *
 * ลำดับบนหน้า (ตามดีไซน์): หัวหน้า → การ์ด 4 ใบ → "ต้องจัดการก่อน" (กดแล้วกรอง) → "ครบกำหนดเร็วๆ นี้" + "ตั้งค่าการเตือน"
 *   → "หนี้อยู่ที่ไหนบ้าง" (แถบสัดส่วน) → ตารางแยกหมวด: เงินกู้ธนาคารและสถาบัน · เงินกู้คนรู้จัก · OD · บัตร
 *   จัดกลุ่มแบบเดิม (ธนาคาร / บริษัท / ใครกู้) ยังเลือกได้ — ค่าเริ่ม = แยกหมวดตามดีไซน์ · จำต่อคนในเครื่อง
 *
 * เป็น "หน้าครอบ" ของเดิม: อ่านจาก /api/bank-debts ที่รวม สัญญาเงินกู้ + วงเงิน OD + บัตรเครดิต/วงเงินหมุนเวียน
 * กดบรรทัด = MasterRecordDrawer ของโมดูลนั้น + configExtra ชุดเดียวกับหน้าโมดูลจริง + ภาพรวม/ควรตรวจ/ในหน้ากระแสเงินสด (สเปก 7.6)
 * "เพิ่มหนี้ใหม่" = ป๊อปเลือกประเภท + ฟอร์มตามประเภท (AddDebtModal) บันทึกผ่าน API โมดูลเดิม แล้วเปิด drawer ก้อนนั้นต่อ
 *
 * การ์ด 4 ใบแต่งหน้าตาได้ต่อผู้ใช้ (สเปก 12.3) ด้วยของกลาง components/card-prefs (scope "bank_debts") — ปุ่ม "ตั้งค่าการ์ด"
 */
import { LoadingState } from "@/components/state-views";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import type { MasterCRUDConfig } from "@/components/master-crud";
import type { DebtItem, DebtKind } from "@/app/api/bank-debts/route";
import { LOAN_CONTRACTS_CONFIG } from "@/app/loan-contracts/config";
import { DEBT_CARDS_CONFIG } from "@/app/debt-cards/config";
import { DebtOverview } from "@/components/bank-debts/debt-overview";
import { CardPrefsModal, CardPrefsProvider, useCardPrefs, useCardLook, type CardPrefType } from "@/components/card-prefs";

/** ประเภทการ์ดบนหน้าหนี้ (สีประเภท = ป้ายด้านบนการ์ด · ปรับได้ใน "ตั้งค่าการ์ด") */
const TILE_TYPES: CardPrefType[] = [
  { key: "total", label: "หนี้รวม", color: "#1F4E79" },
  { key: "monthly", label: "ต่อเดือน", color: "#C2410C" },
  { key: "due", label: "ครบกำหนด", color: "#B26A00" },
  { key: "avail", label: "วงเงินเหลือ", color: "#15803D" },
];
import { COMPANY_COLORS } from "@/components/payconfirm/shared";
import { AddDebtModal } from "@/components/bank-debts/add-debt-modal";
import { DebtRestructurePanel, type DebtLinkOption } from "@/components/bank-debts/debt-restructure-panel";
import { DebtReminderCard } from "@/components/bank-debts/debt-reminder-card";
import {
  AttentionBox, CATEGORY, CATEGORY_ORDER, DebtSection, FOCUS_LABEL, FocusChip, THB, UpcomingCard, WhereBar,
  matchFocus, shortTHB, type Focus,
} from "@/components/bank-debts/debt-page-parts";

const MasterRecordDrawer = dynamic(
  () => import("@/components/master-crud").then((m) => m.MasterRecordDrawer),
  { ssr: false },
);

type Data = { as_of: string; companies: { id: string; name: string; code: string }[]; items: DebtItem[] };
type GroupBy = "category" | "lender" | "company" | "owner";

const GROUPS: { key: GroupBy; label: string }[] = [
  { key: "category", label: "ประเภทหนี้" }, { key: "lender", label: "ธนาคาร / ผู้ให้กู้" }, { key: "company", label: "บริษัท" }, { key: "owner", label: "ใครกู้" },
];
const GROUP_KEY = "bank-debts.group.v2";   // คีย์ใหม่ — ค่าเริ่มเป็น "ประเภทหนี้" ตามดีไซน์ (ค่าที่จำไว้จากหน้าเก่าไม่ทับ)
const KIND_LABEL: Record<DebtKind, string> = { loan: "เงินกู้", od: "วงเงิน OD", card: "บัตรเครดิต / วงเงินหมุนเวียน" };
const TONE: Record<string, string> = {
  good: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warn: "bg-amber-50 text-amber-700 border-amber-200",
  bad:  "bg-red-50 text-red-700 border-red-200",
  grey: "bg-slate-100 text-slate-600 border-slate-200",
  od:   "bg-violet-50 text-violet-700 border-violet-200",
};
const addDays = (iso: string, d: number) => { const [y, m, dd] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + d)).toISOString().slice(0, 10); };
const thFull = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
const mil = (n: number) => (n / 1_000_000).toFixed(2);

export default function BankDebtsPage() {
  const canView = usePermission("loan_contracts.view");
  const canCreate = usePermission("loan_contracts.create");
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("category");
  const [company, setCompany] = useState<string>("all");
  const [focus, setFocus] = useState<Focus | null>(null);
  const [open, setOpen] = useState<{ module: DebtItem["module"]; id: string | null; defaults?: Record<string, unknown> } | null>(null);
  const cardPrefs = useCardPrefs("bank_debts");  // การ์ด 4 ใบแต่งได้ต่อผู้ใช้ (สเปก 12.3)
  const [cardPrefsOpen, setCardPrefsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);  // ป๊อปเพิ่มหนี้ใหม่ (สเปก 7.1 · ภาพ 2)

  useEffect(() => {
    try {
      const g = localStorage.getItem(GROUP_KEY) as GroupBy | null;
      if (g && GROUPS.some((x) => x.key === g)) setGroupBy(g);
      const c = localStorage.getItem("bank-debts.company"); if (c) setCompany(c);
    } catch { /* ignore */ }
  }, []);
  const pickGroup = (g: GroupBy) => { setGroupBy(g); try { localStorage.setItem(GROUP_KEY, g); } catch { /* ignore */ } };
  const pickCompany = (c: string) => { setCompany(c); try { localStorage.setItem("bank-debts.company", c); } catch { /* ignore */ } };

  const load = useCallback(() => {
    setLoading(true); setErr("");
    apiFetch("/api/bank-debts").then((r) => r.json())
      .then((j) => { if (j?.error) setErr(String(j.error)); else setData(j.data as Data); })
      .catch(() => setErr("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่"))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (canView) load(); }, [canView, load]);

  const today = data?.as_of ?? new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const items = useMemo(() => (data?.items ?? []).filter((it) => company === "all" || it.company_id === company || (company === "none" && !it.company_id)), [data, company]);
  const shown = useMemo(() => (focus ? items.filter((i) => matchFocus(i, focus)) : items), [items, focus]);

  const summary = useMemo(() => {
    const loanOut = items.filter((i) => i.kind === "loan").reduce((s, i) => s + Math.max(0, i.outstanding), 0);
    const odOut = items.filter((i) => i.kind === "od").reduce((s, i) => s + i.outstanding, 0);
    const cardOut = items.filter((i) => i.kind === "card").reduce((s, i) => s + i.outstanding, 0);
    const monthly = items.reduce((s, i) => s + (i.kind === "card" ? 0 : i.monthly), 0);
    const in30 = items.filter((i) => i.next_due_date && i.next_due_date <= addDays(today, 30));
    const odAvail = items.filter((i) => i.kind === "od" && i.limit).reduce((s, i) => s + Math.max(0, (i.limit ?? 0) - i.outstanding), 0);
    const avail = items.filter((i) => i.kind !== "loan" && i.limit).reduce((s, i) => s + Math.max(0, (i.limit ?? 0) - i.outstanding), 0);
    const noSched = items.filter((i) => i.flags.some((f) => f.key === "no_schedule")).length;
    return { total: loanOut + odOut + cardOut, loanOut, odOut, cardOut, monthly, in30, in30Amount: in30.reduce((s, i) => s + i.next_due_amount, 0), avail, odAvail, noSched };
  }, [items, today]);

  /** ตารางแยกหมวด (ค่าเริ่ม) หรือจัดกลุ่มแบบเดิม */
  const sections = useMemo(() => {
    const sum = (rows: DebtItem[]) => rows.reduce((s, r) => s + Math.max(0, r.outstanding), 0);
    if (groupBy === "category") {
      return CATEGORY_ORDER.map((c) => {
        const rows = shown.filter((i) => i.category === c).sort((a, b) => b.outstanding - a.outstanding);
        const n = rows.length;
        const sub = c === "bank" ? `${n} ก้อน · ผ่อนรายเดือน` : c === "person" ? `${n} ก้อน · คนรู้จักและพี่น้อง` : c === "od" ? `${n} วงเงิน · จ่ายดอกตามยอดที่ใช้` : `${n} ใบ · จ่ายตามใบแจ้งยอด`;
        return { key: c, title: CATEGORY[c].title, sub, color: CATEGORY[c].color, rows, total: sum(rows), variant: c as typeof c | "mixed" };
      }).filter((s) => s.rows.length > 0);
    }
    const keyOf = (i: DebtItem) =>
      groupBy === "lender" ? i.lender : groupBy === "company" ? (i.company_name || "ยังไม่เลือกบริษัท") : (i.owner_type === "person" ? "หนี้ส่วนตัว" : "ของบริษัท");
    const map = new Map<string, DebtItem[]>();
    for (const i of shown) { const k = keyOf(i); if (!map.has(k)) map.set(k, []); map.get(k)!.push(i); }
    return [...map.entries()]
      .map(([label, rows]) => {
        const comp = groupBy === "company" ? data?.companies.find((c) => c.name === label) : undefined;
        return {
          key: label, title: label, sub: `${rows.length} ก้อน`,
          color: comp ? (COMPANY_COLORS[String(comp.code).toUpperCase()] ?? "#94A3B8") : "#94A3B8",
          rows: rows.sort((a, b) => b.outstanding - a.outstanding), total: sum(rows), variant: "mixed" as const,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [shown, groupBy, data]);

  const debtOptions = useMemo((): DebtLinkOption[] => (data?.items ?? []).map((i) => ({
    id: i.id, module: i.module, label: i.name || i.lender, sub: [i.code, KIND_LABEL[i.kind], shortTHB(i.outstanding)].filter(Boolean).join(" · "),
  })), [data]);

  // drawer ของแต่ละโมดูล = ค่าตั้งชุดเดียวกับหน้าโมดูลจริง + กล่อง "ในหน้ากระแสเงินสด" ไว้บนสุดของแผงท้าย
  const drawerExtra = useMemo((): Partial<MasterCRUDConfig> | undefined => {
    if (!open) return undefined;
    const createDefaults = open.id ? undefined : open.defaults;
    // กรอบ drawer กลาง (สเปก 0.1 · เจ้าของเลือก 2026-12-08): หัว = ชื่อหนี้ + รหัส·ประเภท + ป้ายสถานะ/บริษัท · กว้าง 540 ขยาย 860
    //   บนสุด = การ์ดยอด + ควรตรวจ + ในหน้ากระแสเงินสด + ข้อมูลสำคัญ (ป้ายต่อช่อง)
    const itemOf = (id: unknown) => data?.items.find((x) => x.id === String(id ?? ""));
    const drawerHeader: MasterCRUDConfig["drawerHeader"] = (row) => {
      const it = itemOf(row.id);
      if (!it) return null;
      const comp = data?.companies.find((c) => c.id === it.company_id);
      const color = comp ? COMPANY_COLORS[String(comp.code ?? "").toUpperCase()] : undefined;
      return {
        title: it.name,
        subtitle: [it.code, it.kind === "loan" ? (it.lump_sum ? "เงินกู้ระยะสั้น (คืนก้อนเดียว)" : it.category === "person" ? "เงินกู้คนรู้จัก" : (it.product || "เงินกู้")) : KIND_LABEL[it.kind]].filter(Boolean).join(" · "),
        badges: (
          <>
            {it.flags.filter((f) => f.key !== "od").map((f) => <span key={f.key} className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${TONE[f.tone]}`}>{f.label}</span>)}
            {it.company_name && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-slate-200 bg-white text-slate-700">
                {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}{it.company_name}
              </span>
            )}
          </>
        ),
      };
    };
    const overview: NonNullable<MasterCRUDConfig["drawerTopSections"]>[number] = {
      key: "debt-overview",
      render: ({ recordId, row, refresh }) => (
        <DebtOverview item={itemOf(recordId)} row={row} onChanged={async () => { await refresh(); load(); }} />
      ),
    };
    const frame: Partial<MasterCRUDConfig> = open.id
      ? { drawerHeader, drawerTopSections: [overview], drawerExpandWidths: [540, 860] }
      : { drawerExpandWidths: [540, 860] };
    // แผงเจรจา/ปรับโครงสร้าง ทุกประเภท (สเปก 7.3) — เงินกู้วางเหนือแผง 4 ขั้นเดิม · รูปแบบ + ผูกก้อนเดิม↔ก้อนใหม่
    const negotiate: NonNullable<MasterCRUDConfig["recordSections"]>[number] = {
      key: "debt-negotiate", title: "เจรจา / ปรับโครงสร้างหนี้",
      render: ({ recordId, row, refresh, readonly }) => (
        <DebtRestructurePanel module={open.module} debtId={recordId} row={row} readonly={readonly} debtOptions={debtOptions}
          onChanged={async () => { await refresh(); load(); }} />
      ),
    };
    const head = open.id ? [negotiate] : [];
    if (open.module === "loan-contracts") {
      const c = LOAN_CONTRACTS_CONFIG;
      return { ...frame, formLayout: c.formLayout, mediaGallery: c.mediaGallery, sectionActions: c.sectionActions, cellRenderers: c.cellRenderers, recordSections: [...head, ...(c.recordSections ?? [])], createDefaults };
    }
    if (open.module === "debt-cards") {
      const c = DEBT_CARDS_CONFIG;
      return { ...frame, formLayout: c.formLayout, mediaGallery: c.mediaGallery, cellRenderers: c.cellRenderers, recordSections: head.length ? head : undefined, createDefaults };
    }
    return {
      ...frame,
      recordSections: head.length ? head : undefined, createDefaults,
      mediaGallery: { entityType: "od_facility", title: "เอกสารวงเงิน", description: "แนบหนังสืออนุมัติวงเงิน / สัญญา / สเตทเมนต์ (PDF หรือรูป)", maxItems: 20, maxSizeBytes: 10 * 1024 * 1024, imageOnly: false, layout: "grid" },
    };
  }, [open, data, load, debtOptions]);

  if (!canView) return <PlaygroundShell><AccessDenied message="ต้องมีสิทธิ์ loan_contracts.view" /></PlaygroundShell>;

  const dash = loading && !data;
  return (
    <PlaygroundShell>
      <div className="min-h-full bg-[#F6F4EF] px-4 py-5 md:px-8 md:py-6 space-y-5">
        {/* หัวหน้า */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500">การเงิน (เงินกู้/OD) <span className="mx-0.5">›</span> กระแสเงินสด</div>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">หนี้</h1>
            <p className="mt-1 text-sm text-slate-500">ทุกก้อนที่ติดหนี้ รวมไว้ที่เดียว · ข้อมูล ณ {thFull(today)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-11 md:h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800">
              <select value={company} onChange={(e) => pickCompany(e.target.value)} aria-label="บริษัท" className="bg-transparent pr-1 text-sm font-medium focus:outline-none">
                <option value="all">ทั้งหมด</option>
                {(data?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="none">ยังไม่เลือกบริษัท</option>
              </select>
              <span>บริษัท</span>
            </label>
            <button type="button" onClick={load} className="h-11 md:h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">โหลดใหม่</button>
            {canCreate && (
              <button type="button" onClick={() => setAddOpen(true)} className="inline-flex h-11 md:h-10 items-center gap-1.5 rounded-lg bg-[#1F4E79] px-4 text-sm font-semibold text-white hover:bg-[#183f62]"><Icon name="plus" />เพิ่มหนี้ใหม่</button>
            )}
          </div>
        </div>

        {err && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span className="inline-flex items-center gap-1.5"><Icon name="alert-triangle" />{err}</span>
            <button type="button" onClick={load} className="h-9 px-3 rounded-md bg-red-600 text-white text-xs">ลองใหม่</button>
          </div>
        )}

        {/* การ์ด 4 ใบ — แต่งหน้าตาได้ต่อผู้ใช้ (ของกลาง card-prefs) */}
        <CardPrefsProvider prefs={cardPrefs.prefs} types={TILE_TYPES}>
        <div className="flex justify-end -mb-1">
          <button type="button" onClick={() => setCardPrefsOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-700"><Icon name="settings" />ตั้งค่าการ์ด</button>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile type="total" label="หนี้คงเหลือรวม" value={dash ? "…" : shortTHB(summary.total)}
            sub={dash ? "" : `เงินกู้ ${mil(summary.loanOut)} · OD ${mil(summary.odOut)} · บัตร ${mil(summary.cardOut)} (ล้าน)`} />
          <Tile type="monthly" label="ต้องจ่ายต่อเดือน (ประมาณ)" value={dash ? "…" : THB(summary.monthly)}
            sub={dash ? "" : summary.noSched > 0 ? `อาจต่ำกว่าจริง · ${summary.noSched} ก้อนยังไม่มีตารางผ่อน` : "งวดผ่อน + ดอกเบี้ย OD"} warnSub={summary.noSched > 0} />
          <Tile type="due" label="ครบกำหนดใน 30 วัน" value={dash ? "…" : THB(summary.in30Amount)} sub={dash ? "" : `${summary.in30.length} รายการ`} />
          <Tile type="avail" label="วงเงินที่ยังเบิกได้" value={dash ? "…" : THB(summary.avail)} sub={dash ? "" : `OD เหลือ ${Math.round(summary.odAvail).toLocaleString("th-TH")} + บัตร`} />
        </div>
        <CardPrefsModal open={cardPrefsOpen} onClose={() => setCardPrefsOpen(false)} types={TILE_TYPES} prefs={cardPrefs.prefs} onSave={cardPrefs.save}
          title="ตั้งค่าการ์ดหน้าหนี้"
          samples={[
            { typeKey: "total", title: "หนี้คงเหลือรวม", amount: dash ? "฿0" : shortTHB(summary.total), direction: "out" },
            { typeKey: "monthly", title: "ต้องจ่ายต่อเดือน", amount: dash ? "฿0" : THB(summary.monthly), direction: "out" },
            { typeKey: "avail", title: "วงเงินที่ยังเบิกได้", amount: dash ? "฿0" : THB(summary.avail), direction: "in" },
          ]} />
        </CardPrefsProvider>

        {dash ? (
          <LoadingState label="กำลังโหลดหนี้ทุกก้อน..." boxClassName="rounded-2xl border border-[#ECE7DA] bg-white p-10 text-center text-slate-400 text-sm" />
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            ยังไม่มีหนี้ในระบบ{company !== "all" ? "สำหรับบริษัทนี้" : ""} — กด &quot;เพิ่มหนี้ใหม่&quot; เพื่อลงเงินกู้ วงเงิน OD หรือบัตรเครดิต
          </div>
        ) : (
          <>
            <AttentionBox items={items} focus={focus} onFocus={setFocus} />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <UpcomingCard items={items} today={today} onOpen={(u) => setOpen({ module: u.module, id: u.id })} />
              <DebtReminderCard />
            </div>

            <WhereBar items={items} />

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-slate-500">จัดกลุ่มตาม</span>
              <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-slate-300 bg-white">
                {GROUPS.map((g) => (
                  <button key={g.key} type="button" onClick={() => pickGroup(g.key)}
                    className={`min-h-[40px] px-3 ${groupBy === g.key ? "bg-[#EEF4FA] font-semibold text-[#1F4E79]" : "text-slate-600 hover:bg-slate-50"}`}>{g.label}</button>
                ))}
              </div>
              <Link href="/loan-contracts" className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs text-slate-600 hover:bg-white"><Icon name="table" />มุมมองตาราง</Link>
            </div>

            {focus && <FocusChip focus={FOCUS_LABEL[focus]} count={shown.length} onClear={() => setFocus(null)} />}

            {sections.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">ไม่มีหนี้ที่ตรงกับตัวกรองนี้</div>
            ) : sections.map((s) => (
              <DebtSection key={s.key} title={s.title} sub={s.sub} total={s.total} color={s.color} rows={s.rows}
                variant={s.variant} today={today} onOpen={(it) => setOpen({ module: it.module, id: it.id })} />
            ))}

            <p className="text-[11px] text-slate-400">
              ป้ายสถานะบอกว่า &quot;ต้องทำอะไรต่อ&quot;: ขาดตารางผ่อน = กดเข้าไปสร้างตารางผ่อน · เกินกำหนด = ยังไม่ได้บันทึกจ่ายหรือค้างจริง · ร่าง = ยังไม่ยืนยันเงื่อนไข · ตัวเลขทั้งหมดมาจากโมดูลเงินกู้ / OD / บัตร แก้ที่นั่นแล้วที่นี่เปลี่ยนตาม
            </p>
          </>
        )}
      </div>

      <AddDebtModal open={addOpen} onClose={() => setAddOpen(false)} companies={data?.companies ?? []}
        onSaved={(r) => { setAddOpen(false); load(); setOpen({ module: r.module, id: r.id }); }}
        onUndone={() => { setOpen(null); load(); }} />
      {open && (
        <MasterRecordDrawer
          key={`${open.module}:${open.id ?? "new"}`}
          moduleKey={open.module}
          recordId={open.id}
          onClose={() => setOpen(null)}
          onChanged={load}
          permissions={{ view: "loan_contracts.view", create: "loan_contracts.create", edit: "loan_contracts.edit" }}
          configExtra={drawerExtra}
        />
      )}
    </PlaygroundShell>
  );
}

function Tile({ type, label, value, sub, warnSub }: { type: string; label: string; value: string; sub?: string; warnSub?: boolean }) {
  const look = useCardLook(type);
  return (
    <div className={look.className} style={{ ...look.style, padding: look.values.density === "compact" ? "10px 12px" : "16px 18px" }}>
      <div className="text-[0.95em] text-slate-500">{label}</div>
      <div className="mt-1 text-[2em] font-bold tabular-nums text-slate-900 md:text-[2.4em] leading-tight">{value}</div>
      {sub && <div className={`mt-1 truncate text-[0.9em] ${warnSub ? "text-[#B26A00]" : "text-slate-500"}`} title={sub}>{sub}</div>}
    </div>
  );
}
